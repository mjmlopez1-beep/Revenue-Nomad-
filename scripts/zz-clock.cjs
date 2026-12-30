// One shift for every process of a run (ZZ_OFF, ms), so a server started later agrees with its test.
const off = Number(process.env.ZZ_OFF || 0), D = globalThis.Date;
if (off && !D.__zz) {
  const real = D.now, now = () => real() + off; D.now = now;
  const F = new Proxy(D, {
    construct(t, a, n) { return Reflect.construct(t, a.length ? a : [now()], n === F ? t : n); },
    apply() { return new D(now()).toString(); },
    get(t, k, r) { return k === "__zz" ? true : Reflect.get(t, k); },
  });
  D.prototype.constructor = F;
  globalThis.Date = F;
  const f = Intl.DateTimeFormat.prototype, d = Object.getOwnPropertyDescriptor(f, "format");
  Object.defineProperty(f, "format", { ...d, get() { const g = d.get.call(this); return (x) => g(x === undefined ? now() : x); } });
  const p = f.formatToParts; f.formatToParts = function (x) { return p.call(this, x === undefined ? now() : x); };
}

// Servers a suite starts with an env of its own, and the browser's pages, on the same shifted clock.
if (off && !globalThis.__zz2) {
  globalThis.__zz2 = true;
  const cp = require("node:child_process"), req = `--require ${__filename}`;
  const more = (o) => {
    if (!o || !o.env) return o;
    const n = o.env.NODE_OPTIONS || "";
    return { ...o, env: { ...o.env, ZZ_OFF: String(off), NODE_OPTIONS: n.includes("zz-clock") ? n : `${n} ${req}`.trim() } };
  };
  for (const k of ["spawn", "spawnSync", "fork", "execFile", "execFileSync", "exec", "execSync"]) {
    const f = cp[k];
    cp[k] = Object.assign(function (...a) { return f.apply(this, a.map((x) => (x && typeof x === "object" && !Array.isArray(x) ? more(x) : x))); }, f);
  }
  require("node:module").syncBuiltinESMExports();
  const page = `(() => { const off = ${off}, D = Date; if (D.__zz) return; const now = () => real() + off, real = D.now; const F = new Proxy(D, { construct(t, a, n) { return Reflect.construct(t, a.length ? a : [now()], n === F ? t : n); }, apply() { return new D(now()).toString(); }, get(t, k, r) { return k === "__zz" ? true : k === "now" ? now : Reflect.get(t, k); } }); D.prototype.constructor = F; globalThis.Date = F; })()`;
  const M = require("node:module"), load = M._load;
  M._load = function (id, ...rest) {
    const x = load.call(this, id, ...rest);
    if (/(^|\/)playwright(-core)?$/.test(id) && x && x.chromium && !x.chromium.__zz) {
      const c = x.chromium, launch = c.launch.bind(c); c.__zz = true;
      c.launch = async (...a) => {
        const b = await launch(...a), nc = b.newContext.bind(b);
        b.newContext = async (...o) => { const ctx = await nc(...o); await ctx.addInitScript({ content: page }); return ctx; };
        b.newPage = async (...o) => (await b.newContext(...o)).newPage();
        return b;
      };
    }
    return x;
  };
}
