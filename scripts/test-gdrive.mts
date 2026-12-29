/**
 * Client agreements picked from Google Drive (RN_GDRIVE, lib/gdrive). In process, with a made-up Google on this machine, a made-up
 * seed and made-up agreements. Nothing leaves the machine.
 *
 *   npx tsx scripts/test-gdrive.mts
 *
 *  1. Off: every address is 404 and nothing is kept. 2. Asking: drive.file alone, only on a tap, a no is kept. 3. The picker's page:
 *  a key for picked files only. 4. Reading, with a stand-in reader: nothing before the yes, Docs, Sheets, PDF and Word, limits, files
 *  that can't be used. 5. The same with Merlin's own reader, into a draft and a kept client. 6. Disconnect, Google's own disconnect,
 *  closing the account. 7. Records, Health, the backup, and no key or name in a log.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { growJoined, joinedWith113 } from "./policyOn.mts";
import { pdfOf, SAMPLES, wordOf } from "./sow-samples.mts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 900)}`);
};
const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-gdrive-"));
const people = [
  { id: "mem_vera", name: "Vera Tran", email: "vera.driveqa@example.com", title: "Fractional CRO", token: "tok-vera-0001" },
  { id: "mem_marcus", name: "Marcus Bell", email: "marcus.driveqa@example.com", title: "Fractional CFO", token: "tok-marcus-001" },
  { id: "mem_renee", name: "Renee Oduya", email: "renee.driveqa@example.com", title: "Fractional CMO", token: "tok-renee-0001" },
  { id: "mem_dana", name: "Dana Whitfield", email: "dana.driveqa@example.com", title: "Fractional CRO", token: "tok-dana-00001" },
];
/** They joined with Privacy 1.13: Drive is for them whatever day this runs (lib/gdrive/who.ts). */
const joined = { grow: growJoined([]) };
joinedWith113(joined, people.map((p) => p.id));
const [VERA, MARCUS, RENEE, DANA] = people.map((p) => p.token);
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(NOW - 60 * DAY), members: people, companies: [], engagements: [], contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ...joined, ledger: [], values: {}, unlocks: {}, seen: {},
    profiles: Object.fromEntries(people.map((m) => [m.id, { onboarded: true, function: "Sales", title: m.title }])),
    billing: { members: Object.fromEntries(people.map((m) => [m.id, { trialStartedAt: iso(NOW - 3 * DAY), trialEndsAt: iso(NOW + 11 * DAY) }])), events: [], payments: [], ended: [] },
  }),
);

/* ---------- the made-up Google ---------- */
const FILE = "https://www.googleapis.com/auth/drive.file";
const CODES: Record<string, { refresh: string; scope: string }> = {
  good: { refresh: "REFRESH-vera-secret", scope: FILE },
  dana: { refresh: "REFRESH-dana-secret", scope: FILE },
  marcus: { refresh: "REFRESH-marcus-secret", scope: FILE },
  wide: { refresh: "REFRESH-wide-secret", scope: `${FILE} https://www.googleapis.com/auth/calendar.events.readonly` },
  unticked: { refresh: "REFRESH-none", scope: "openid email" },
  norefresh: { refresh: "", scope: FILE },
};
const DOC = "application/vnd.google-apps.document";
const SHEET = "application/vnd.google-apps.spreadsheet";
const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const files: Record<string, { name: string; mime: string; body?: Buffer; size?: number; fail?: { status: number; why: string }; bytesFail?: { status: number; why: string }; endless?: boolean }> = {};
const calls: { method: string; path: string; q: URLSearchParams; form?: URLSearchParams }[] = [];
const revoked: string[] = [];
const dead = new Set<string>();
let during: (() => Promise<void>) | null = null;
const send = (res: ServerResponse, status: number, v: unknown) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(v));
};
const google = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const u = new URL(req.url ?? "/", "http://google.test");
  let raw = "";
  for await (const c of req) raw += c;
  const f = new URLSearchParams(raw);
  calls.push({ method: req.method ?? "", path: u.pathname, q: u.searchParams, form: f });
  if (u.pathname === "/oauth2/token") {
    if (f.get("grant_type") === "authorization_code") {
      const c = CODES[f.get("code") ?? ""];
      return c ? send(res, 200, { access_token: `ACCESS-${c.refresh}`, expires_in: 3600, ...(c.refresh ? { refresh_token: c.refresh } : {}), scope: c.scope }) : send(res, 400, { error: "invalid_grant" });
    }
    const r = f.get("refresh_token") ?? "";
    const c = Object.values(CODES).find((x) => x.refresh === r);
    return !c || dead.has(r) ? send(res, 400, { error: "invalid_grant" }) : send(res, 200, { access_token: `ACCESS-${r}`, expires_in: 3600, scope: c.scope });
  }
  if (u.pathname === "/oauth2/revoke") {
    revoked.push(f.get("token") ?? "");
    return send(res, 200, {});
  }
  const m = /^\/drive\/drive\/v3\/files\/([\w-]+)(\/export)?$/.exec(u.pathname);
  if (!m || req.method !== "GET" || !String(req.headers.authorization).startsWith("Bearer ACCESS-")) return send(res, 404, { error: { errors: [{ reason: "notFound" }] } });
  const x = files[m[1]];
  const no = (e: { status: number; why: string }) => send(res, e.status, { error: { errors: [{ reason: e.why }] } });
  if (!x) return no({ status: 404, why: "notFound" });
  if (x.fail) return no(x.fail);
  if (!m[2] && u.searchParams.get("alt") !== "media") return send(res, 200, { name: x.name, mimeType: x.mime, ...(x.mime.includes("google-apps") ? {} : { size: String(x.size ?? x.body?.length ?? 0) }) });
  if (during) await during();
  if (x.bytesFail) return no(x.bytesFail);
  if (x.endless) {
    res.writeHead(200, { "content-type": "application/pdf" });
    const bit = Buffer.alloc(1 << 20);
    const go = (): void => void (res.destroyed ? undefined : res.write(bit, () => setImmediate(go)));
    return go();
  }
  res.writeHead(200, { "content-type": "application/octet-stream" });
  res.end(x.body);
});
await new Promise<void>((r) => google.listen(0, "127.0.0.1", () => r()));
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1", RN_GOOGLE_API_TEST: `http://127.0.0.1:${(google.address() as AddressInfo).port}`, RN_ID_SECRET: "test-id-secret-drive", RN_ADMIN_EMAILS: "renee.driveqa@example.com",
  GOOGLE_CLIENT_ID: "123456789012-made-up.apps.example", GOOGLE_CLIENT_SECRET: "secret-test", RN_PIPE2: "1", RN_MONEY: "1",
});
for (const k of ["RN_GDRIVE", "GOOGLE_PICKER_KEY", "RN_MONEY_SOW", "RN_GOOGLE", "RN_SEND", "RN_AI_DRAFTS", "ANTHROPIC_API_KEY", "RN_BILLING", "RN_SCAN", "RESEND_API_KEY", "RN_BACKUP_S3_ENDPOINT"]) delete process.env[k];
const logged: string[] = [];
for (const k of ["log", "error", "warn", "info"] as const) {
  const was = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    if (k === "log" && /^(PASS|FAIL|\n)/.test(String(a[0]))) return was(...a);
    logged.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  };
}
const ORIGIN = "https://post.example.com";

async function main() {
  const D = await import("../lib/gdrive/index.ts");
  const Rd = await import("../lib/gdrive/reader.ts");
  const Ty = await import("../lib/gdrive/types.ts");
  const Ro = await import("../lib/gdrive/role.ts");
  const Wo = await import("../lib/moneySow/words.ts");
  const { READ_ASK } = await import("../lib/gdrive/words.ts");
  const t = await import("../lib/table.ts");
  const { filesHeld } = (await import("../lib/apart/room.ts").then((r) => ({ filesHeld: r.roomHeld }))) as { filesHeld: () => number };
  const { NextRequest } = await import("next/server");
  const R = { start: await import("../app/api/integrations/google/drive/start/route.ts"), page: await import("../app/api/integrations/google/drive/page/route.ts"), script: await import("../app/api/integrations/google/drive/script/route.ts"), api: await import("../app/api/integrations/google/drive/route.ts"), cb: await import("../app/api/integrations/google/callback/route.ts") };
  const req = (url: string, token: string | null, o: { cookie?: string; body?: unknown; origin?: string } = {}) =>
    new NextRequest(`${ORIGIN}${url}`, {
      method: o.body === undefined ? "GET" : "POST",
      headers: { cookie: [token ? `rn_table=${token}` : "", o.cookie ?? ""].filter(Boolean).join("; "), ...(o.body === undefined ? {} : { "content-type": "application/json", origin: o.origin ?? ORIGIN }) },
      ...(o.body === undefined ? {} : { body: JSON.stringify(o.body) }),
    });
  const call = (h: unknown, r: unknown) => (h as (a: unknown, b: unknown) => Promise<Response>)(r, undefined);
  const post = async (token: string | null, body: unknown, o: { cookie?: string; origin?: string } = {}) => {
    const r = await call(R.api.POST, req("/api/integrations/google/drive", token, { body, ...o }));
    return { status: r.status, j: (await r.json()) as Record<string, any> };
  };
  const view = async (token: string | null) => ((await (await call(R.api.GET, req("/api/integrations/google/drive", token))).json()) as { view: any }).view;
  const start = (token: string | null, back = "/onboard?s=2", from = "onboard", cookie?: string) => call(R.start.GET, req(`/api/integrations/google/drive/start?back=${encodeURIComponent(back)}&from=${from}`, token, { cookie }));
  const to = (r: Response) => String(r.headers.get("location"));
  const stateFile = () => readFileSync(path.join(dir, "intel.json"), "utf8");
  const book = (id: string) => JSON.parse(stateFile()).gdrive?.[id];
  /** The tap, Google's page, and back. The last address. */
  const connect = async (token: string, q: Record<string, string>, back?: string, cookie?: string) => {
    const s = await start(token, back);
    const state = new URL(to(s)).searchParams.get("state")!;
    const r = await call(R.cb.GET, req(`/api/integrations/google/callback?${new URLSearchParams({ state, ...q })}`, token, { cookie: cookie ?? `rn_drive_state=${state}` }));
    return to(r);
  };
  const keyOf = (url: string) => new URL(url).searchParams.get("k")!;
  const pick = async (token: string, ids: string[]) => post(token, { op: "picked", k: keyOf(`${ORIGIN}${((await D.startDrive(token, ORIGIN, { back: "/onboard?s=2", from: "onboard" })) as { url: string }).url}`), ids });

  console.log("\n1. Off");
  const gone = await Promise.all([start(VERA), call(R.page.GET, req("/api/integrations/google/drive/page?k=x", VERA)), call(R.script.GET, null), call(R.api.GET, req("/api/integrations/google/drive", VERA)), call(R.api.POST, req("/api/integrations/google/drive", VERA, { body: { op: "later" } }))]);
  check("every address is 404", gone.every((r) => r.status === 404), gone.map((r) => r.status));
  check("nothing is kept", !("gdrive" in JSON.parse(stateFile())) && !calls.length);
  process.env.RN_GDRIVE = "1";
  check("without the picker's key a tap goes back, and the view says it isn't ready", to(await start(VERA)).endsWith("/onboard?s=2#rn-drive=failed") && (await view(VERA)).ready === false && !calls.length);
  process.env.GOOGLE_PICKER_KEY = "PICKER-KEY-test";

  // The stand-in reader: it asks once, then "finds" the client the file's name says.
  const agreed = new Set<string>();
  const seen: { name: string; bytes: number; rules: boolean }[] = [];
  let answer: ((name: string) => Awaited<ReturnType<import("../lib/gdrive/reader.ts").AgreementReader["read"]>>) | null = null;
  Rd.useReader({
    on: () => true,
    ask: async (tk) => (agreed.has(tk!) ? null : { q: "ask" }),
    read: async (tk, f, o) => {
      if (o.agree) agreed.add(tk!);
      seen.push({ name: f.name, bytes: f.buf.length, rules: !!o.rules });
      return answer ? answer(f.name) : { ok: true, id: `d_${seen.length}`, name: f.name.split(" ").slice(0, 2).join(" ") };
    },
    no: (c, n) => Wo.notUsed(c, n),
  });

  console.log("\nWhose it is");
  {
    const W = await import("../lib/gdrive/who.ts");
    const { POLICY } = await import("../lib/policy/core.ts");
    check("its day and version are the policy's", POLICY.version !== W.DRIVE_SINCE || POLICY.starts === W.DRIVE_DAY, [POLICY.version, POLICY.starts]);
    const money = await import("../app/api/money/sow/route.ts");
    const upload = async (token: string) => {
      const f = new FormData();
      f.set("file", new File([new Uint8Array(wordOf(SAMPLES.find((x) => x.id === "retainer")!.text))], "Mine.docx"));
      f.set("way", "rules");
      await call(money.POST, new NextRequest(`${ORIGIN}/api/money/sow`, { method: "POST", headers: { cookie: `rn_table=${token}`, origin: ORIGIN }, body: f }));
      const id = people.find((p) => p.token === token)!.id;
      const d = JSON.parse(stateFile()).money?.[id]?.drafts?.at(-1);
      await t.tableInternals.mutate((s) => void delete s.money?.[id]);
      return d ? !!d.role : "no draft";
    };
    /** The pages' word, the four addresses and an upload's role, and the way back from Google with a state of their own. */
    const has = async (token: string, cookie = "") => {
      const [v, a, b, c, e] = await Promise.all([t.buildView(token, { asMember: !!cookie }), start(token, "/", "home", cookie), call(R.page.GET, req("/api/integrations/google/drive/page?k=x", token, { cookie })), call(R.script.GET, req("/api/integrations/google/drive/script", token, { cookie })), call(R.api.GET, req("/api/integrations/google/drive", token, { cookie }))]);
      return [!!v.me?.gdrive, a.status, b.status, c.status, e.status, (await post(token, { op: "later" }, { cookie })).status].join();
    };
    const YES = "true,303,303,200,200,200";
    const NO = "false,404,404,404,404,404";
    const agreement = (id: string, a: unknown) => t.tableInternals.mutate((s: any) => void (a ? (s.grow.agreed[id] = a) : delete s.grow.agreed[id]));
    const was = JSON.parse(stateFile()).grow.agreed;
    process.env.RN_MONEY_SOW = "1";
    const real = Date.now;
    const at = async <V,>(ms: number, f: () => Promise<V>): Promise<V> => {
      Date.now = () => ms;
      try {
        return await f();
      } finally {
        Date.now = real;
      }
    };
    const before = Date.parse("2027-01-01T11:59:00Z");
    // Renee joined long before, Dana with 1.12, Marcus turned names on in a pod under 1.13, Vera with 1.13.
    await agreement("mem_renee", null);
    await agreement("mem_dana", { ...was.mem_dana, v: "1.12" });
    await agreement("mem_marcus", { ...was.mem_marcus, how: "switch" });
    const NOT = NO.replace(",404,404,404", ",404,404,200");
    check("before January 1, 2027: a member who joined with 1.13 has it", (await at(before, () => has(VERA))) === YES, await at(before, () => has(VERA)));
    for (const [who, tk] of [["who joined before the policies", RENEE], ["who joined with 1.12", DANA], ["who only turned names on in a pod", MARCUS]] as const)
      check(`...a member ${who} has nothing of it: no offer, no address, no role from an upload`, (await at(before, () => has(tk))) === NOT && (await at(before, () => upload(tk))) === false, await at(before, () => has(tk)));
    check("...and nothing of Drive is on file for them", !JSON.parse(stateFile()).gdrive?.mem_renee && !JSON.parse(stateFile()).gdrive?.mem_dana && !JSON.parse(stateFile()).gdrive?.mem_marcus);
    check("from January 1, 2027, everyone has it", (await at(before + 60_000, async () => [await has(RENEE), await has(DANA), await has(MARCUS), await upload(DANA)].join(" "))) === `${YES} ${YES} ${YES} true`);
    process.env.GOOGLE_PICKER_KEY = "PICKER-KEY-test";
    const st = await at(before, async () => new URL(to(await start(VERA))).searchParams.get("state")!);
    await agreement("mem_vera", { ...was.mem_vera, v: "1.12" });
    check("Google's answer for a member it is not for keeps nothing", to(await at(before, () => call(R.cb.GET, req(`/api/integrations/google/callback?state=${st}&code=good`, VERA, { cookie: `rn_drive_state=${st}` })))).endsWith("#rn-drive=failed") && !book("mem_vera")?.key);
    // The owner first: Renee is the first address in RN_ADMIN_EMAILS.
    await agreement("mem_vera", was.mem_vera);
    process.env.RN_GDRIVE = "owner";
    const day1 = before + 60_000;
    check("RN_GDRIVE=owner: the owner has it from January 1", (await at(day1, () => has(RENEE))) === YES && (await at(day1, () => upload(RENEE))) === true, await at(day1, () => has(RENEE)));
    check("...and not before it", (await at(before, () => has(RENEE))) === NOT);
    check("...a member who joined with 1.13 has nothing of it", (await at(day1, () => has(VERA))) === NO && (await at(day1, () => upload(VERA))) === false, await at(day1, () => has(VERA)));
    check("...nor the owner while they see Merlin as a member", (await at(day1, () => has(RENEE, "rn_as_member=1"))) === NO, await at(day1, () => has(RENEE, "rn_as_member=1")));
    const so = await at(day1, async () => new URL(to(await start(RENEE, "/", "home"))).searchParams.get("state")!);
    const back = await at(day1, () => call(R.cb.GET, req(`/api/integrations/google/callback?state=${so}&code=good`, RENEE, { cookie: `rn_drive_state=${so}` })));
    check("...the owner's way through Google ends at the picker, and opens it", to(back).includes("/drive/page?k=") && (await at(day1, () => call(R.page.GET, req(new URL(to(back)).pathname + new URL(to(back)).search, RENEE)))).status === 200, to(back));
    process.env.RN_GDRIVE = "Owner";
    check("any other word is off", (await at(day1, () => has(RENEE))) === NO);
    process.env.RN_GDRIVE = "1";
    delete process.env.RN_MONEY_SOW;
    await t.tableInternals.mutate((s: any) => ((s.grow.agreed = was), void delete s.gdrive));
    await D.checkDrive("mem_renee");
    calls.length = 0;
  }

  console.log("\n2. Asking Google");
  const v0 = await view(VERA);
  check("a member who has not picked: not connected, Home may ask", !v0.connected && v0.ask && v0.ready && v0.most === 10 && !v0.files.length && !!v0.agree, v0);
  const s1 = await start(VERA);
  const q1 = new URL(to(s1)).searchParams;
  check("Google is asked for drive.file and nothing else", q1.get("scope") === FILE && !q1.has("include_granted_scopes") && q1.get("access_type") === "offline" && q1.get("redirect_uri") === `${ORIGIN}/api/integrations/google/callback`, to(s1));
  check("the state is an httpOnly cookie for that path", /rn_drive_state=.*Path=\/api\/integrations\/google.*HttpOnly/i.test(s1.headers.get("set-cookie") ?? ""), s1.headers.get("set-cookie"));
  check("signed out: the front page", to(await start(null)) === `${ORIGIN}/`);
  check("an admin looking as a member connects nothing", to(await start(RENEE, "/", "home", "rn_as_member=1")).endsWith("#rn-drive=failed") && (await post(RENEE, { op: "later" }, { cookie: "rn_as_member=1" })).status === 403);
  check("the way back is a Merlin page only", ["//evil.example", "https://evil.example", "/api/table", "/\\evil"].every((b) => D.cleanBack(b) === "/") && D.cleanBack("/?p=pipeline#x") === "/?p=pipeline");
  check("another browser's state is refused", (await connect(VERA, { code: "good" }, undefined, "rn_drive_state=other")).endsWith("#rn-drive=failed") && !book("mem_vera")?.key);
  const stolen = new URL(to(await start(VERA))).searchParams.get("state")!;
  check("another member's state is refused", to(await call(R.cb.GET, req(`/api/integrations/google/callback?state=${stolen}&code=good`, MARCUS, { cookie: `rn_drive_state=${stolen}` }))).endsWith("#rn-drive=failed") && !book("mem_marcus"));
  check("a no at Google goes back to the page and is kept", (await connect(RENEE, { error: "access_denied" })) === `${ORIGIN}/onboard?s=2#rn-drive=denied` && !!book("mem_renee").no && !(await view(RENEE)).ask);
  check("the box unticked is a no", (await connect(RENEE, { code: "unticked" })).endsWith("#rn-drive=denied") && !book("mem_renee").key);
  check("no lasting key: nothing is kept", (await connect(MARCUS, { code: "norefresh" })).endsWith("#rn-drive=failed") && !book("mem_marcus")?.key);
  const p1 = await connect(VERA, { code: "good" });
  check("yes: straight to the picker's page", p1.startsWith(`${ORIGIN}/api/integrations/google/drive/page?k=`), p1);
  check("the key is kept sealed", !!book("mem_vera").key.token && !stateFile().includes("REFRESH-vera") && book("mem_vera").key.scopes.join() === FILE);
  check("the next tap skips Google's page", to(await start(VERA)).includes("/drive/page?k="));

  console.log("\n3. The picker's page");
  const page = await call(R.page.GET, req(new URL(p1).pathname + new URL(p1).search, VERA));
  const html = await page.text();
  const d = Object.fromEntries([...html.matchAll(/ data-(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]])) as Record<string, unknown>;
  check("it holds the short key, the picker's key and the project's number", d.token === "ACCESS-REFRESH-vera-secret" && d.key === "PICKER-KEY-test" && d.app === "123456789012" && d.most === "10" && d.back === "/onboard?s=2", d);
  check("never the lasting key, never stored by the browser", !html.replace("ACCESS-REFRESH-vera-secret", "").includes("REFRESH") && page.headers.get("cache-control") === "no-store");
  check("the short key was asked for drive.file alone", calls.filter((c) => c.form?.get("grant_type") === "refresh_token").every((c) => c.form!.get("scope") === FILE));
  check("no script stands in the page", !/<script(?![^>]*src=)/.test(html) && !/ on\w+=/.test(html));
  check("another member can't open it", to(await call(R.page.GET, req(new URL(p1).pathname + new URL(p1).search, MARCUS))) === `${ORIGIN}/`);
  const js = await (await call(R.script.GET, null)).text();
  check("the script uses Google's picker as documented", ["setAppId", "setOAuthToken", "setDeveloperKey", "MULTISELECT_ENABLED", "setMaxItems", "https://apis.google.com/js/api.js"].every((x) => js.includes(x)) && !!new Function(js));
  const { default: cfg } = await import("../next.config.ts");
  const heads = (await cfg.headers!()).filter((h) => h.headers.some((x) => x.key === "Content-Security-Policy"));
  const csp = (i: number) => heads[i].headers.find((x) => x.key === "Content-Security-Policy")!.value;
  check("only the picker's page may load Google's script, set after the policy of every page", heads.length === 2 && heads[1].source === "/api/integrations/google/drive/page" && !csp(0).includes("apis.google.com") && csp(1).includes("script-src 'self' https://apis.google.com;") && !/script-src[^;]*unsafe/.test(csp(1)), heads);
  await connect(MARCUS, { code: "wide" });
  const wide = to(await start(MARCUS));
  check("a key that opens more than picked files never reaches a page", to(await call(R.page.GET, req(new URL(wide).pathname + new URL(wide).search, MARCUS))).endsWith("#rn-drive=failed"));

  console.log("\n4. Picking and reading");
  const word = wordOf(["# Statement of Work", "| Client | Coppervale Health, Inc.", "| Consultant | Vera Tran", "The Consultant will act as the Client's fractional Chief Revenue Officer.", "The Client pays a monthly retainer of $6,500."]);
  const pdf = await pdfOf(["# Agreement", "| Client | Norwood Dental", "Vera Tran is Fractional CRO and Interim CFO.", "The Client pays $4,000 a month."]);
  Object.assign(files, {
    doc_0000000001: { name: "Coppervale Health agreement", mime: DOC, body: word },
    sheet_000000001: { name: "Norwood Dental terms", mime: SHEET, body: pdf },
    pdf_0000000001: { name: "Larkfield Energy.pdf", mime: "application/pdf", body: pdf },
    word_000000001: { name: "Millbrook AI SOW.docx", mime: WORD, body: word },
    pic_0000000001: { name: "Photo.png", mime: "image/png", body: Buffer.from("x") },
    big_0000000001: { name: "Huge.pdf", mime: "application/pdf", size: 26 * 1024 * 1024 },
    lies_000000001: { name: "Endless.pdf", mime: "application/pdf", size: 1000, endless: true },
    long_000000001: { name: "Long doc", mime: DOC, bytesFail: { status: 403, why: "exportSizeLimitExceeded" } },
    lock_000000001: { name: "Locked.pdf", mime: "application/pdf", body: pdf, bytesFail: { status: 403, why: "cannotDownloadFile" } },
    lost_000000001: { name: "Lost.pdf", mime: "application/pdf", body: pdf, bytesFail: { status: 404, why: "notFound" } },
    slow_000000001: { name: "Slow.pdf", mime: "application/pdf", body: pdf, bytesFail: { status: 403, why: "userRateLimitExceeded" } },
  });
  check("the picker closed with nothing: back to the page", (await pick(VERA, [])).j.back === "/onboard?s=2#rn-drive=none" && !book("mem_vera").files);
  check("eleven files are refused with the limit", /up to 10/.test((await pick(VERA, Array.from({ length: 11 }, (_, i) => `file_00000000${10 + i}`))).j.error));
  const k = keyOf(to(await start(VERA)));
  const four = ["doc_0000000001", "sheet_000000001", "pdf_0000000001", "word_000000001"];
  const got = await post(VERA, { op: "picked", k, ids: [...four, "doc_0000000001", "../x", 7] });
  check("four files picked", got.j.back === "/onboard?s=2#rn-drive=picked" && book("mem_vera").tally.picked === 4, got);
  check("a pick is used once", (await post(VERA, { op: "picked", k, ids: four })).status === 400);
  check("another site can't post one", (await post(VERA, { op: "picked", k, ids: four }, { origin: "https://evil.example" })).status === 403);
  const v1 = await view(VERA);
  check("each file by name and kind, all waiting, no id of Google's", v1.files.map((f: any) => `${f.kind} ${f.state}`).join() === "doc wait,sheet wait,pdf wait,word wait" && !four.some((x) => JSON.stringify(v1).includes(x)), v1.files);
  const bytesAsked = () => calls.filter((c) => c.path.endsWith("/export") || c.q.get("alt") === "media").length;
  const first = await post(VERA, { op: "read", file: v1.files[0].id });
  check("before the yes: the one question, and no file is fetched", first.j.ok === false && first.j.agree?.q === "ask" && bytesAsked() === 0 && !seen.length, first);
  const plain = await post(VERA, { op: "read", file: v1.files[0].id, agree: true });
  check("a plain yes, with no name of the words that were on screen, is not taken", plain.j.ok === false && plain.j.agree?.q === "ask" && bytesAsked() === 0 && !seen.length, plain);
  const r1 = await post(VERA, { op: "read", file: v1.files[0].id, agree: READ_ASK.id });
  check("a Google Doc leaves as Word and is read", r1.j.ok && seen[0].name === "Coppervale Health agreement.docx" && seen[0].bytes === word.length && calls.at(-1)!.q.get("mimeType") === WORD, [r1, seen[0]]);
  check("its client and the member's role there", r1.j.file.client === "Coppervale Health" && r1.j.file.role === "Fractional CRO" && r1.j.file.fn === "Sales" && r1.j.file.draft === "d_1", r1.j.file);
  const r2 = await post(VERA, { op: "read", file: v1.files[1].id });
  check("the yes is asked once; a Sheet leaves as PDF, every tab", r2.j.ok && seen[1].name === "Norwood Dental terms.pdf" && calls.at(-1)!.q.get("mimeType") === "application/pdf");
  check("two different roles in one file: none is shown", r2.j.ok && !("role" in r2.j.file), r2.j.file);
  const r34 = [await post(VERA, { op: "read", file: v1.files[2].id, way: "rules" }), await post(VERA, { op: "read", file: v1.files[3].id })];
  check("PDF and Word as they are", r34.every((r) => r.j.ok) && seen[2].name === "Larkfield Energy.pdf" && seen[2].rules && seen[3].name === "Millbrook AI SOW.docx");
  const n = bytesAsked();
  check("read again: the same answer, nothing fetched", (await post(VERA, { op: "read", file: v1.files[0].id })).j.file.draft === "d_1" && bytesAsked() === n);
  check("another member's file is not theirs", (await post(MARCUS, { op: "read", file: v1.files[0].id })).status === 400);
  check("no words of a file are kept", !/Chief Revenue|retainer|6,500/.test(stateFile()) && filesHeld() === 0);

  const bad = ["pic_0000000001", "big_0000000001", "lies_000000001", "long_000000001", "lock_000000001", "lost_000000001", "slow_000000001", "nope_000000001"];
  await pick(VERA, bad);
  const why: Record<string, string> = {};
  for (const f of (await view(VERA)).files.slice(0, bad.length)) {
    const r = await post(VERA, { op: "read", file: f.id });
    why[f.name] = `${r.j.ok} ${r.j.code} ${r.j.title}`;
  }
  check("each file that can't be used says why", /type/.test(why["Photo.png"]) && /big/.test(why["Huge.pdf"]) && /big/.test(why["Endless.pdf"]) && /big/.test(why["Long doc"]) && /can't be downloaded/.test(why["Locked.pdf"]) && /no longer in your Drive/.test(why["Lost.pdf"]) && /did not answer/.test(why["Slow.pdf"]) && /no longer in your Drive/.test(why["This file"]), why);
  check("none of them reached the reader, and no room is held", seen.length === 4 && filesHeld() === 0);
  files.slow_000000001.bytesFail = undefined;
  const slow = (await view(VERA)).files.find((f: any) => f.name === "Slow.pdf");
  const asked0 = bytesAsked();
  const quiet = await post(VERA, { op: "read", file: slow.id });
  check("one that failed is not fetched again by itself, and says it can be", quiet.j.ok === false && quiet.j.code === "slow_drive" && slow.again === true && bytesAsked() === asked0, quiet);
  check("it is read when the member presses try again, once", (await post(VERA, { op: "read", file: slow.id, again: true })).j.ok === true && bytesAsked() === asked0 + 1);
  answer = (name) => ({ ok: false, ...Wo.notUsed("invoice", name) });
  files.inv_0000000001 = { name: "Invoice 14.pdf", mime: "application/pdf", body: pdf };
  await pick(VERA, ["inv_0000000001"]);
  const inv = await post(VERA, { op: "read", file: (await view(VERA)).files[0].id });
  check("the reader's no is the file's", inv.j.code === "invoice" && inv.j.file.state === "no" && inv.j.file.why.title === inv.j.title, inv);
  answer = (name) => ({ ok: false, ...Wo.notUsed("wait", name) });
  await pick(VERA, ["inv_0000000001"]);
  const wait = await post(VERA, { op: "read", file: (await view(VERA)).files[0].id });
  const asked1 = bytesAsked();
  await post(VERA, { op: "read", file: (await view(VERA)).files[0].id });
  check("the reader's \"wait\", after the file was fetched: not fetched again without a tap", wait.j.code === "wait" && bytesAsked() === asked1 && (await view(VERA)).files[0].state === "no" && (await view(VERA)).files[0].again === true && (await view(VERA)).files.filter((f: any) => f.name === "Invoice 14.pdf").length === 1);
  answer = null;
  // A server that stopped half way: the file was asked for, and nothing says what came of it.
  await pick(VERA, ["inv_0000000001"]);
  await t.tableInternals.mutate((s) => void (Ty.driveOf(s, "mem_vera")!.files![0].opened = iso(NOW)));
  const half = (await view(VERA)).files[0];
  const asked2 = bytesAsked();
  await post(VERA, { op: "read", file: half.id });
  check("a reading cut off half way is not started again by itself", half.state === "no" && half.again === true && bytesAsked() === asked2, half);
  await pick(VERA, ["inv_0000000001"]);
  check("picked again, it waits to be read as a new one", (await view(VERA)).files[0].state === "wait" && !book("mem_vera").files[0].opened);
  const tally0 = book("mem_vera").tally;
  await D.picked(VERA, keyOf(to(await start(VERA))), ["word_000000001"], NOW + 2 * DAY);
  check("counts only: picked, found, and who came back another day", tally0.found === 5 && tally0.back === 0 && book("mem_vera").tally.back === 1 && JSON.stringify(Object.keys(tally0).sort()) === '["back","found","kept","picked"]', [tally0, book("mem_vera").tally]);

  console.log("\nRoles");
  const role = Ro.roleIn;
  check("a role as it is written", role("as the Client's fractional Chief Marketing Officer") === "Fractional CMO" && role("an interim CFO") === "Interim CFO" && role("Fractional VP of Sales") === "Fractional VP of Sales" && role("part-time Head of Marketing") === "Part-time Head of Marketing", [role("Fractional VP of Sales"), role("part-time Head of Marketing")]);
  check("none, or two, is not a guess", role("Reports to the Chief Executive Officer") === null && role("Fractional CRO. Fractional CMO.") === null && role("Fractional CRO, the fractional Chief Revenue Officer") === "Fractional CRO");

  console.log("\n5. With Merlin's own reader");
  Rd.useReader(null);
  check("its switch off: nothing is ready", (await view(VERA)).ready === false);
  process.env.RN_MONEY_SOW = "1";
  check("the wide key from before is replaced by a narrow one", (await t.tableInternals.mutate((s) => void delete Ty.driveOf(s, "mem_marcus")!.key), (await connect(MARCUS, { code: "marcus" })).includes("/drive/page")));
  const own = SAMPLES.find((x) => x.id === "retainer")!;
  files.real_000000001 = { name: "Coppervale SOW", mime: DOC, body: wordOf(own.text) };
  files.real_000000002 = { name: "Coppervale SOW 2.pdf", mime: "application/pdf", body: await pdfOf(own.text.map((x) => x.replace("Coppervale Health", "Norwood Dental"))) };
  await pick(MARCUS, ["real_000000001", "real_000000002"]);
  const mine = (await view(MARCUS)).files;
  const w1 = await post(MARCUS, { op: "read", file: mine[0].id, way: "rules" });
  const w2 = await post(MARCUS, { op: "read", file: mine[1].id, way: "rules" });
  const drafts = () => (JSON.parse(stateFile()).money?.mem_marcus?.drafts ?? []) as { id: string; name: string }[];
  check("a real agreement becomes a draft in Money", w1.j.ok && w2.j.ok && /Coppervale/.test(w1.j.file.client) && w1.j.file.role === "Fractional CRO" && drafts().length === 2, [w1, w2]);
  const { moneyTap } = (await import("../lib/moneyStore.ts")) as any;
  check("the money store has its tap", typeof moneyTap === "function");
  if (typeof moneyTap === "function") {
    const again = (await pick(MARCUS, ["real_000000001"]), book("mem_marcus"));
    check("a file whose client waits to be checked is not read twice", again.files.length === 2 && again.tally.picked === 2, again);
    const Dr = await import("../lib/moneySow/draft.ts");
    const dr = drafts().find((x) => x.id === w1.j.file.draft) as any;
    const answers: Record<string, { pick: number }> = {};
    for (let a = Dr.nextAsk(dr, answers); a; a = Dr.nextAsk(dr, answers)) answers[a.k] = { pick: Math.max(0, a.choices.findIndex((c) => c.label === Wo.CHOICE.no)) };
    const kept = await moneyTap(MARCUS, { op: "keepDraft", id: w1.j.file.draft, answers });
    const M = (id: string) => JSON.parse(stateFile()).money?.[id];
    const shared = () => (JSON.parse(stateFile()).companies ?? []).map((c: any) => c.name).join();
    check("a client kept from Drive is on their own list and in nobody else's Merlin", M("mem_marcus").clients[0].name === "Coppervale Health" && M("mem_marcus").clients[0].drive === true && shared() === "", [shared(), M("mem_marcus").clients]);
    await moneyTap(MARCUS, { op: "rename", client: kept.id, name: "Coppervale Health Group", site: "coppervalehealth.example" });
    check("nor after its name is changed", M("mem_marcus").clients[0].name === "Coppervale Health Group" && shared() === "" && !JSON.parse(stateFile()).profiles.mem_marcus.named, [shared(), M("mem_marcus").clients]);
    await moneyTap(MARCUS, { op: "rename", client: kept.id, name: "Coppervale Health" });
    const typed = await moneyTap(DANA, { op: "addClient", name: "Juniper Field" });
    check("one a member types still is added", shared() === "Juniper Field", [shared(), typed?.ok, typed?.say]);
    check("a kept client is counted once", kept.ok && book("mem_marcus").tally.kept === 1 && (await view(MARCUS)).files[0].kept === true, kept);
    // Privacy 1.13: a client nobody kept is not on file, in the list of files either.
    const { moneyTick } = await import("../lib/moneyStore.ts");
    const two = () => book("mem_marcus").files.find((f: any) => f.name === "Coppervale SOW 2.pdf");
    const nobody = () => !/Norwood/.test(JSON.stringify(JSON.parse(stateFile()).gdrive.mem_marcus)) && !two().role && two().state === "found";
    const had = two();
    const off1 = await moneyTap(MARCUS, { op: "dropDraft", id: had.draft });
    check("a client removed: the list of files has neither its name nor the member's role there", /Norwood/.test(had.client) && had.role === "Fractional CRO" && off1.ok && nobody(), two());
    check("...and the kept one's file still says both", ((f) => /Coppervale/.test(f.client) && f.role === "Fractional CRO" && f.kept === true)(book("mem_marcus").files.find((f: any) => f.name === "Coppervale SOW")), book("mem_marcus").files);
    const on1 = await moneyTap(MARCUS, { op: "undo", id: off1.undo });
    check("Undo: the client is back to be checked, with the role", on1.ok && two().client === had.client && two().role === had.role && (await view(MARCUS)).found.some((f: any) => f.id === had.draft && f.role === "Fractional CRO"), [on1, two()]);
    await moneyTick(NOW + 13 * DAY);
    check("on its 13th day it still waits", drafts().length === 1 && two().client === had.client, two());
    await moneyTick(NOW + 14 * DAY + 60 * 60_000);
    check("after 14 days the draft goes, and its name and role go from the list of files", drafts().length === 0 && nobody(), two());
    await t.tableInternals.mutate((s) => void Object.assign(Ty.driveOf(s, "mem_marcus")!.files!.find((f) => f.draft === had.draft)!, { client: had.client, role: had.role }));
    await moneyTick(NOW + 15 * DAY);
    check("one left there by an earlier release goes at the next look", nobody(), two());
    await pick(MARCUS, ["real_000000002"]);
    const w3 = await post(MARCUS, { op: "read", file: (await view(MARCUS)).files[0].id, way: "rules" });
    check("picked again, it is read again", w3.j.ok && /Norwood/.test(w3.j.file.client) && drafts().length === 1, w3);
  }

  console.log("\n6. Letting go");
  /** The whole record, before Drive and after it: the only things left are the counts, the no, and what Money counts of its readings. */
  const whole = async () => {
    const S = await import("../lib/cases/store.ts");
    const { moneyTap: tap } = (await import("../lib/moneyStore.ts")) as any;
    const E = { cases: process.env.RN_CASES, evidence: process.env.RN_EVIDENCE };
    Object.assign(process.env, { RN_CASES: "1", RN_EVIDENCE: "1" });
    Rd.useReader(null);
    const rec = () => JSON.parse(stateFile());
    const diff = (a: any, b: any, at = ""): string[] =>
      JSON.stringify(a) === JSON.stringify(b) ? [] : a && b && typeof a === "object" && typeof b === "object" ? [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => diff(a[k], b[k], `${at}/${k}`)) : [at];
    const text = own.text;
    const name = (n: number) => `Harbor${"abcdefghijklmnopqrstuvwxyz"[n % 26]}${"abcdefghijklmnopqrstuvwxyz"[Math.floor(n / 26)]} Works`;
    for (let i = 0; i < 65; i++) files[`many_${String(i).padStart(9, "0")}`] = { name: `File ${i}`, mime: DOC, body: wordOf(text.map((x) => x.replaceAll("Coppervale Health", name(i)))) };
    const ids = (from: number, n: number) => Array.from({ length: n }, (_, i) => `many_${String(from + i).padStart(9, "0")}`);
    const run = async (leave: () => Promise<unknown>, more: boolean) => {
      const before = rec();
      await connect(DANA, { code: "dana" });
      await pick(DANA, ids(0, 3));
      for (const f of (await view(DANA)).files) await post(DANA, { op: "read", file: f.id, way: "rules" });
      const made = rec().money.mem_dana.drafts as any[];
      const Dr = await import("../lib/moneySow/draft.ts");
      const answers: Record<string, { pick: number }> = {};
      for (let a = Dr.nextAsk(made[0], answers); a; a = Dr.nextAsk(made[0], answers)) answers[a.k] = { pick: Math.max(0, a.choices.findIndex((c) => c.label === Wo.CHOICE.no)) };
      const kept = await tap(DANA, { op: "keepDraft", id: made[0].id, answers, key: `whole-${more}` });
      const back = await tap(DANA, { op: "undo", id: kept.undo });
      check("kept, then undone: it waits to be checked and counts as not kept", kept.ok && back.ok && rec().money.mem_dana.drafts.length === 3 && !book("mem_dana").files.some((f: any) => f.kept) && book("mem_dana").tally.kept === 0, [kept.say, back.say, book("mem_dana")]);
      await tap(DANA, { op: "dropDraft", id: made[2].id });
      const row = await S.saveStudy(DANA, { client: { name: made[1].name }, role: "Fractional CRO", fn: "Sales", draft: made[1].id, at: 2 });
      check("a case study started from it is marked as theirs alone", rec().evidence.mem_dana.find((c: any) => c.id === row.id)?.drive === true);
      if (more) for (let n = 3; n < 63; n += 10) await D.picked(DANA, keyOf(to(await start(DANA))), ids(n, 10));
      check(more ? "sixty files on, the first ones are off the list and their clients still wait" : "the clients wait", (more ? !book("mem_dana").files.some((f: any) => f.draft) : true) && rec().money.mem_dana.drafts.length === 2, book("mem_dana").files.length);
      await leave();
      const after = rec();
      const left = diff(before, after).filter((x) => !/^\/(gdrive\/mem_dana(\/(tally|no|gone).*)?|money\/mem_dana\/(agreedAt|sowReads))$/.test(x));
      return { left, after };
    };
    const a = await run(() => post(DANA, { op: "disconnect" }), true);
    check("disconnecting deletes everything: the member's whole record is as it was before connecting", !a.left.length, a.left);
    check("what is left of Drive is counts and the day", Object.keys(a.after.gdrive.mem_dana).sort().join() === "no,tally", a.after.gdrive.mem_dana);
    const G2 = await import("../lib/google/index.ts");
    process.env.RN_GOOGLE = "1";
    const b = await run(() => G2.disconnectAll(DANA), false);
    check("so does Disconnect and delete everything", !b.left.length, b.left);
    const c = await run(async () => {
      dead.add("REFRESH-dana-secret");
      await D.checkDrive("mem_dana");
      dead.clear();
    }, false);
    check("so does taking Merlin off at Google, once Google says so", !c.left.length && c.after.gdrive.mem_dana.gone === true, c.left);
    check("none of those names is anywhere on file", !/Harbor[a-z]{2} Works/.test(stateFile()));
    for (const [k, v] of [["RN_CASES", E.cases], ["RN_EVIDENCE", E.evidence]] as const) v === undefined ? delete process.env[k] : (process.env[k] = v);
  };
  const s0 = (await t.loadState()) as any;
  const rows = Ty.driveRows(s0);
  check("Health has counts and no names", rows.length === 5 && rows.every((r) => Number.isInteger(r.n)) && !/Coppervale|Vera|Marcus/.test(JSON.stringify(rows)), rows);
  check("the metrics copy holds none of it", !JSON.stringify((t.tableInternals as any).metricsCopy ? (t.tableInternals as any).metricsCopy(s0, new Set()) : {}).includes("REFRESH"));
  const off = await post(MARCUS, { op: "disconnect" });
  const b1 = book("mem_marcus");
  check("disconnect: the key, the list and the unchecked draft go, the kept client stays", off.status === 200 && !b1.key && !b1.files && !!b1.no && drafts().length === 0 && JSON.parse(stateFile()).money.mem_marcus.clients.length === 1, [b1, drafts()]);
  check("and Google is told", off.j.revoked === true && revoked.includes("REFRESH-marcus-secret"), revoked);
  check("Home does not ask again", !(await view(MARCUS)).ask && !(await view(MARCUS)).connected);
  const { seal } = await import("../lib/google/crypto.ts");
  const cal = () => t.tableInternals.mutate((s) => void ((((s as any).network ??= {}) as any).mem_vera = { google: { token: seal("REFRESH-calendar"), email: "vera.driveqa@example.com", scopes: [], connectedAt: iso(NOW), status: "ok" } }));
  await cal();
  const at = revoked.length;
  const both = await post(VERA, { op: "disconnect" });
  check("with a calendar connected, Google's grant stands and the calendar stays", both.j.revoked === false && revoked.length === at && !!JSON.parse(stateFile()).network.mem_vera.google && !book("mem_vera").key);
  await connect(VERA, { code: "good" });
  const G = await import("../lib/google/index.ts");
  process.env.RN_GOOGLE = "1";
  await G.disconnectAll(VERA);
  check("Disconnect and delete everything takes the Drive key and the list of files too", !book("mem_vera")?.key && !book("mem_vera")?.files && !!book("mem_vera")?.tally && !(await view(VERA)).again && revoked.includes("REFRESH-vera-secret") && revoked.includes("REFRESH-calendar"), [book("mem_vera"), revoked]);
  await connect(VERA, { code: "good" });
  const left = to(await start(VERA));
  dead.add("REFRESH-vera-secret");
  files.late_000000001 = { name: "Late.pdf", mime: "application/pdf", body: pdf };
  check("the page still opens with a key an hour old at most", !!left);
  await t.tableInternals.mutate((s) => void (Ty.driveOf(s, "mem_vera")!.key!.token = seal("REFRESH-vera-secret")));
  const dropped = await post(VERA, { op: "picked", k: keyOf(left), ids: ["late_000000001"] });
  const v9 = await view(VERA);
  check("and what came from Drive went with it", !book("mem_vera").key && !book("mem_vera").files && book("mem_vera").gone === true, book("mem_vera"));
  check("taken back at Google: said, and the next tap asks Google again", dropped.j.back.endsWith("#rn-drive=failed") && v9.again && !v9.connected && to(await start(VERA)).includes("/o/oauth2/v2/auth"), [dropped, v9]);
  dead.clear();
  await whole();
  await connect(DANA, { code: "dana" });
  await pick(DANA, ["many_000000001"]);
  await t.tableInternals.mutate((s) => void (((s as any).network ??= {}).mem_dana = { google: { token: seal("REFRESH-dana-cal"), email: "", scopes: ["https://www.googleapis.com/auth/contacts.readonly"], connectedAt: iso(NOW), status: "ok" } }));
  dead.add("REFRESH-dana-cal"), dead.add("REFRESH-dana-secret");
  await G.syncMember("mem_dana");
  check("the nightly read of the calendar hears it was taken back: Drive goes then, with no visit", !book("mem_dana").key && !book("mem_dana").files && book("mem_dana").gone === true, book("mem_dana"));
  dead.clear();
  // A finished case study that names its client: one typed goes on Merlin, one from a Drive file does not.
  const Na = await import("../lib/cases/named.ts");
  process.env.RN_CASES = "1";
  await t.tableInternals.mutate((s, sd) => {
    const c = { status: "ready", clientNamed: true, clientName: "Alderbrook Labs", drive: true } as const;
    Na.nameTyped(sd, s, "mem_dana", null, c, NOW);
    Na.nameTyped(sd, s, "mem_dana", null, { ...c, drive: undefined, clientName: "Millbrook AI" }, NOW);
  });
  delete process.env.RN_CASES;
  const co = JSON.parse(stateFile()).companies.map((c: any) => c.name);
  check("a finished case study from a Drive file names nobody to Merlin; a typed one does", !co.includes("Alderbrook Labs") && co.includes("Millbrook AI"), co);
  // Disconnected while a file is read: nothing of it is left.
  Rd.useReader({ on: () => true, ask: async () => null, read: async () => ({ ok: true, id: "d_late", name: "Late Client" }), no: (c, nm) => Wo.notUsed(c, nm) });
  await connect(VERA, { code: "good" });
  const again9 = await pick(VERA, ["late_000000001"]);
  check("connected again, a file can be picked", again9.status === 200 && again9.j.back.endsWith("=picked"), again9);
  during = async () => {
    during = null;
    await D.disconnectDrive(VERA);
  };
  const late = await post(VERA, { op: "read", file: (await view(VERA)).files[0].id });
  check("disconnected while it was read: no draft and no name are left", late.j.ok === false && !stateFile().includes("Late"), late);
  await connect(VERA, { code: "good" });
  await pick(VERA, ["late_000000001"]);
  const A = (await import("../lib/account.ts")) as any;
  const close = A.closeAccount;
  check("there is a way to close an account", typeof close === "function", Object.keys(A));
  if (typeof close === "function") {
    await close(VERA).catch((e: Error) => check("closing", false, e.message));
    check("closing the account deletes the key and the list at once", !book("mem_vera")?.key && !book("mem_vera")?.files && !stateFile().includes("Late.pdf"), book("mem_vera"));
  }

  console.log("\n7. Never");
  check("Google was only ever read from", calls.every((c) => c.path.startsWith("/oauth2/") || c.method === "GET"));
  check("no key, file name or client in a log", !logged.some((l) => /REFRESH|ACCESS-|PICKER-KEY|Coppervale|Norwood|Larkfield|Late\.pdf/.test(l)), logged.filter((l) => /REFRESH|ACCESS-|PICKER|Coppervale/.test(l)));
}

try {
  await main();
} catch (e) {
  failed++;
  console.log(`FAIL stopped: ${(e as Error).stack}`);
}
google.closeAllConnections();
google.close();
rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
