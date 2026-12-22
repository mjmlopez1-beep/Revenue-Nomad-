/*
 * For scripts/test-own-keys-doors.mts: loaded before another suite (node --require), it adds keys that are no names of ours to every JSON
 * answer that suite's stand-ins give (Google, Slack, Stripe, Revenue Nomad) and to every request it sends, at every depth. As the suite ends
 * it says how many it changed, whether anything every object shares changed, and whether the state written holds the one that is always dropped
 * ("__proto__"; the other two are ordinary words and may be kept).
 */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const parse = JSON.parse;
const write = JSON.stringify;
const shared = () => [Object.prototype, Object, Array.prototype, Array, Function.prototype, String.prototype].map((o) => Reflect.ownKeys(o).map((k) => `${String(k)}:${typeof Object.getOwnPropertyDescriptor(o, k).value}`).join()).join("|");
const before = shared();
const seen = { answers: 0, requests: 0, signed: 0 };
const odd = (v) => {
  if (Array.isArray(v)) return `[${v.map(odd).join()}]`;
  if (v === null || typeof v !== "object") return write(v);
  return `{${[`"__proto__":{"odd":{"a":1},"id":"x"}`, `"constructor":{"odd":"v"}`, `"prototype":["x"]`, ...Object.keys(v).map((k) => `${write(k)}:${odd(v[k])}`)].join()}}`;
};
const change = (text, what) => {
  if (typeof text !== "string" || !/^\s*[{[]/.test(text)) return text;
  let v;
  try {
    v = parse(text);
  } catch {
    return text;
  }
  if (!v || typeof v !== "object" || !write(v).includes("{")) return text;
  seen[what]++;
  return odd(v);
};
globalThis.oddKeys = (text) => change(text, "signed");
/** The code that called is the suite's own, not the app's. */
const fromSuite = (skip) => /[\\/]scripts[\\/]/.test((new Error().stack ?? "").split("\n")[skip] ?? "");
const RealResponse = globalThis.Response;
globalThis.Response = class Response extends RealResponse {
  constructor(body, init) {
    super(fromSuite(3) ? change(body, "answers") : body, init);
  }
  static json(x, init) {
    return fromSuite(3) ? new RealResponse(change(write(x), "answers"), { ...init, headers: { "content-type": "application/json", ...init?.headers } }) : RealResponse.json(x, init);
  }
  static [Symbol.hasInstance](x) {
    return Function.prototype[Symbol.hasInstance].call(RealResponse, x);
  }
};
const RealRequest = globalThis.Request;
globalThis.Request = class Request extends RealRequest {
  constructor(input, init) {
    const signed = init?.headers && new Headers(init.headers).has("stripe-signature");
    super(input, init && typeof init.body === "string" && !signed ? { ...init, body: change(init.body, "requests") } : init);
  }
};
const end = http.ServerResponse.prototype.end;
http.ServerResponse.prototype.end = function (chunk, ...rest) {
  return end.call(this, typeof chunk === "string" && fromSuite(3) && !this.hasHeader("content-length") ? change(chunk, "answers") : chunk, ...rest);
};
const held = (v, at = "") => (v === null || typeof v !== "object" ? [] : Object.keys(v).flatMap((k) => [...(k === "__proto__" ? [`${at}.${k}`] : []), ...held(Object.getOwnPropertyDescriptor(v, k).value, `${at}.${k}`)]));
/** Every state file this process saves is read back: the keys found in any of them, and how many were read. */
const found = new Set();
let saves = 0;
const look = (to, from) => {
  if (path.basename(String(to)) !== "intel.json") return;
  saves++;
  for (const k of held(parse(fs.readFileSync(from, "utf8")))) found.add(k);
};
const rename = fs.promises.rename;
fs.promises.rename = async (from, to) => (look(to, from), rename(from, to));
const renameSync = fs.renameSync;
fs.renameSync = (from, to) => (look(to, from), renameSync(from, to));
process.on("exit", () => {
  if (seen.answers + seen.requests + seen.signed) console.log(`ODD ${write({ ...seen, saves, shared: shared() === before, keys: [...found].slice(0, 5) })}`);
});
