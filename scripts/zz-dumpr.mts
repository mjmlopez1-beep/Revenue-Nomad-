import { readFileSync, cpSync, rmSync, existsSync, mkdirSync, writeFileSync } from "node:fs"; import { createHash } from "node:crypto"; import { gunzipSync } from "node:zlib";
// Every address the pages ask for, through the route handlers themselves, as a browser gets it.
const wd = process.argv[2]; const par = Number(process.argv[3] ?? 5); const rounds = Number(process.argv[4] ?? 3);
const meta = JSON.parse(readFileSync(wd + "/meta.json", "utf8")); const own = `${wd}-${process.pid}`; cpSync(wd + "/data", own, { recursive: true });
const C = process.env.CASE ?? "back";
{ const f = own + "/intel.json"; const st = JSON.parse(readFileSync(f, "utf8")); const day = (n: number) => new Date(meta.at + n * 864e5).toISOString();
  if (C === "cold" || C === "restart") st.seen = {}; if (C === "trials") for (const m of meta.active) delete st.billing.members[m.id]; else for (const m of meta.active) st.billing.members[m.id] ??= { trialStartedAt: day(-40), trialEndsAt: day(-26) };
  // The made-up world has the invites alone: the rest as lib/peers.ts makes them.
  const seedCo = JSON.parse(readFileSync(wd + "/seed.json", "utf8")).companies as { id: string }[];
  st.peers = { passes: [], teams: [], circles: [], mutes: {}, seen: {}, ...st.peers, invites: st.peers.invites.map((x: object, k: number) => ({ companyId: seedCo[k * 7].id, intent: k % 2 ? "team" : "refer", seat: "", nameKey: "", note: `Join me on this one ${k}`, via: ["copy"], ...x })) };
  if (C === "edge") {
    // Midnight (UTC) comes 8 minutes in. Open roles from the boards: some pass 180 days, some their 30 days unseen, at a minute of the
    // next hour and a half; the rest are younger. Of every kind of poster.
    meta.at = Math.ceil(meta.at / 864e5) * 864e5 - 8 * 6e4;
    const iso = (ms: number) => new Date(ms).toISOString(); const D = 864e5; const roles: Record<string, object> = {};
    const kinds = [{}, {}, { kind: "via", poster: "staffing", kindWhy: "a named client" }, { kind: "network", poster: "network", kindWhy: "a network" }];
    const open = (JSON.parse(readFileSync(wd + "/seed.json", "utf8")).engagements as { id: string; companyId: string; fields: { status?: string } }[]).filter((e) => e.fields.status === "Open role");
    open.forEach((e, k) => {
      const at = meta.at + (k % 90) * 6e4; const url = `https://jobs.example.com/${e.id}`;
      roles[url] = { engagementId: e.id, companyId: e.companyId, firstSeen: iso(meta.at - 260 * D), closedAt: null, url, source: "board", ...kinds[k % 4],
        lastSeen: iso(k % 3 === 0 ? meta.at - 40 * D : k % 3 === 1 ? at - 30 * D : meta.at - D), postedAt: iso(k % 3 === 0 ? at - 180 * D : k % 3 === 1 ? meta.at - 250 * D : meta.at - (k % 170) * D) };
    });
    st.scan = { lastRunAt: iso(meta.at - D), sources: [], ...(st.scan ?? {}), roles };
  }
  writeFileSync(f, JSON.stringify(st)); }
Object.assign(process.env, meta.env, { RN_DATA_DIR: own, RN_ULTRA: "on", RN_WORKFLOWS: "off", RN_WARM2: "1", RN_PODS: "1", RN_POD_REACH: "1", RN_PASS_STALE_MIN_MS: "1000000", RN_PAGE_WAIT_MS: "1000000000" });
const RD = Date; let now = meta.at; globalThis.Date = class extends RD { constructor(...a: []) { super(...((a.length ? a : [now]) as [])); } static now() { return now; } } as DateConstructor;
let rn = 7; Math.random = () => ((rn = (rn * 16807) % 2147483647), rn / 2147483647);
globalThis.fetch = (async () => { throw new Error("no network in the comparison"); }) as typeof fetch;
const root = process.cwd(); const i = (p: string) => import(root + p);
const T = await i("/lib/table.ts"), P = await i("/lib/paths/index.ts"), S = await i("/lib/schedule.ts"); const { NextRequest } = await import(root + "/node_modules/next/server.js");
// No scheduled job runs beside the answers: a look that is always under way.
S.jobsRuntime.look = { since: Infinity, on: "held", run: new Promise(() => {}) };
const mods: Record<string, { GET: (q: unknown) => Promise<Response> }> = {};
for (const r of ["table", "table/names", "paths", "signals", "hiring", "pods", "activity", "send", "evidence", "contracts", "documents", "proposals", "proposals3", "case-share", "integrations", "account", "history", "firstwin", "onboard", "rnlink"]) mods[r] = await i(`/app/api/${r}/route.ts`);
const fresh = new Map<string, string>(); const norm = (x: string) => { for (const [a, b] of fresh) x = x.split(a).join(b); return x; };
const strip = (_k: string, y: unknown) => (_k === "version" || _k === "waysAge" ? undefined : y);
const h = (v: unknown) => createHash("sha256").update(norm(JSON.stringify(v, strip) ?? "undefined")).digest("hex").slice(0, 16);
const A = (meta.active as { token: string; id: string }[]).slice(0, Number(process.env.MEMBERS ?? 99)); const lines: string[] = []; const status: Record<string, number> = {};
const get = async (r: number, m: { token: string; id: string }, at: string): Promise<any> => {
  const u = new URL("http://127.0.0.1:5999/api/" + at); const res = await mods[u.pathname.slice(5)].GET(new NextRequest(u, { headers: { cookie: `rn_table=${m.token}`, "x-forwarded-for": `10.1.${A.indexOf(m)}.7`, ...(at.includes("compact=2") ? { "accept-encoding": "gzip" } : {}) } }));
  let b = Buffer.from(await res.arrayBuffer()); if (res.headers.get("content-encoding") === "gzip") b = gunzipSync(b);
  const text = b.toString("utf8"); let v: unknown = text; try { v = JSON.parse(text); } catch { /* as text */ }
  // How long the server took over it, in the answer itself: a measured time, never the same twice.
  if (at === "firstwin") delete (v as { firstWin?: { ms?: number } })?.firstWin?.ms;
  const name = norm(at); status[`${res.status} ${at.split("&")[0].split("=")[0]}`] = (status[`${res.status} ${at.split("&")[0].split("=")[0]}`] ?? 0) + 1;
  if (process.env.KEEP_DIR && r === Number(process.env.KEEP_ROUND ?? 0)) { mkdirSync(process.env.KEEP_DIR, { recursive: true }); writeFileSync(`${process.env.KEEP_DIR}/${`${m.id} ${name}`.replace(/[^a-z0-9_]+/gi, "_").slice(0, 120)}.${h(v)}`, norm(JSON.stringify(v, strip) ?? "")); }
  lines.push(`${r} ${m.id} ${name} ${res.status}:${h(v)} ${text.length}`); return v;
};
/** One page's asks: together with a few members about, one after another when everyone comes at once (the line holds 50). */
const page = async (r: number, m: { token: string; id: string }, xs: string[]) => { if (process.env.ONLY) xs = xs.filter((x) => process.env.ONLY!.split("|").includes(x)); if (par > 10) for (const x of xs) await get(r, m, x); else await Promise.all(xs.map((x) => get(r, m, x))); };
const e = encodeURIComponent;
const one = async (r: number, m: { token: string; id: string }) => {
  // A visit starts what is due for the member (a trial), then the rest.
  await get(r, m, `table?first=1&place=${e("")}`);
  await page(r, m, ["table?home=1&tz=America%2FNew_York", "table?inbox=1", "table?unread=1", "table?alerts=1", "table?peers=home", "table?fractionals=home", "proposals?home=1", "proposals?countersign=due"]);
  await page(r, m, ["table?compact=2", "table?today=1", "table?radar=1", "paths?w2=home"]);
  const t = await get(r, m, "table?targets=1&tab=all&tile=all&from=0");
  await page(r, m, ["table?targets=1&tab=opps&tile=all&from=0", "table?targets=1&tab=saved&tile=all&from=0", "table?targets=1&tab=watching&tile=all&from=0", "table?targets=1&tab=all&tile=all&from=50", "table?targets=1&tab=all&tile=all&q=labs&from=0", "table?targets=1&tab=all&tile=hiring&from=0&n=200"]);
  await page(r, m, ["table?targets=1&tab=all&tile=ideal&qf=raised36&from=0", "table?targets=1&tab=all&tile=all&qf=hiring&from=0", `table?first=1&place=${e("?p=table")}`, `table?first=1&place=${e("?p=table&t=people")}`, `table?first=1&place=${e("?p=table")}&from=50`]);
  await page(r, m, ["paths", "paths?warm=1", "paths?known=1", "paths?map=1", "paths?plans=1", "paths?suggest=1", "paths?w2=list", "paths?w2=map"]);
  await page(r, m, [`table?first=1&place=${e("?p=radar")}`, "table?radar=1&range=auto", "table?radar=1&range=30d", "table?confirm=1", "table?known=1", "table?partners=1"]);
  await page(r, m, ["table?pipeline=1", "table?drafts=1", "table?messages=1", "table?peers=1", "table?peers=picks", "table?fractionals=1", "table?workflows=1", "history"]);
  const ids = ((t as { targets?: { rows?: { id: string }[] } })?.targets?.rows ?? []).slice(0, 3).map((x) => x.id);
  for (const id of ids) await page(r, m, [`table?record=${e(id)}&tz=UTC`, `table?about=${e(id)}`, `table?notes=${e(id)}`, `paths?company=${e(id)}`, `paths?way=${e(id)}`, `paths?layers=${e(id)}`, `paths?w2=co&id=${e(id)}`, `history?co=${e(id)}`]);
  await page(r, m, [...(ids[0] ? [`hiring?company=${e(ids[0])}`] : []), "hiring", "signals", "pods", "activity", "send", "evidence", "evidence?tags=1"]);
  await page(r, m, ["contracts", "documents", "proposals", "proposals?count=live", "proposals3", "case-share", "integrations", "account"]);
  await page(r, m, ["firstwin", "onboard", "rnlink", "pods?share=1", "table/names?q=per"]);
};
let nn = 0; for (const m of A) { const f = `${wd}/${m.id}.csv`; if (existsSync(f)) { await P.importConnections(m.token, readFileSync(f, "utf8")); nn++; } } lines.push("files " + nn);
const { forgetReads } = await i("/lib/readShare.ts");
for (let r = 0; r < rounds; r++) {
  if (C === "edge") {
    const s = await T.loadState(); const g = T.tableInternals.graph(await T.loadSeed(), s); const tr = T.tableInternals.tracksOf(await T.loadSeed(), s); let n = 0;
    for (const x of g.engagements.values()) if (T.tableInternals.liveRole(x, s, tr)) n++;
    lines.push(`live roles in round ${r}: ${n}`);
  }
  for (let k = 0; k < A.length; k += par) await Promise.all(A.slice(k, k + par).map((m) => one(r, m)));
  now += 11 * 60_000;
  const v = await T.buildView(A[r].token); const co = v.companies.filter((c: { hidden?: boolean }) => !c.hidden);
  await T.perform(A[r].token, { type: "follow", companyId: co[r].id, on: true }).catch(() => null);
  await T.perform(A[r + 1].token, { type: "addPerson", companyId: co[r + 1].id, person: { name: "Ann Benchay", title: "VP Sales" } }).catch((x: Error) => lines.push("add " + x.message));
  forgetReads(A[r].id); forgetReads(A[r + 1].id);
  now += Number(process.env.AFTER ?? 11 * 60_000);
  ((await T.loadState()).contacts as { id: string }[]).forEach((c, k) => { fresh.set(c.id, `new${k}`); fresh.set(T.tableInternals.pubId(c.id), `NEW${k}`); });
}
for (const [k, n] of Object.entries(status).sort()) lines.push(`status ${k} ${n}`);
console.log(lines.sort().join("\n")); rmSync(own, { recursive: true, force: true }); process.exit(0);
