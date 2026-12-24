/** The made-up world of the moment: 7,400 companies, a state of about 24 MB, an admin on Pro with a full account. Usage (in a tree): npx tsx make.mts <out dir> */
import { cpSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { arg, heavyWorld } from "./zz-momworld.mts";
const out = process.argv[2];
const MB = arg("--mb", 24);
const N = arg("--companies", 7400);
// The admin (2) with 4,000 connections, 1,500 contacts and 60 deals; others with files of their own until the state weighs what live's does.
const W = await heavyWorld({ companies: N, li: 4000, csv: 1500, deals: 60, who: [2] });
const f = path.join(W.dataDir, "intel.json");
const st = JSON.parse(readFileSync(f, "utf8"));
const admin = W.ACTIVE[2];
const now = Date.now();
const iso = (d: number) => new Date(now - d * 86_400_000).toISOString();
const ids = W.companies.map((c: { id: string }) => c.id);
st.follows = { ...(st.follows ?? {}), [admin.id]: ids.slice(40, 90) };
st.profiles[admin.id] = { ...st.profiles[admin.id], ui3Saved: undefined, goal: "adjacent" };
st.peers = { passes: [], teams: [], circles: [], mutes: {}, seen: {}, invites: [], ...(st.peers ?? {}) };
let k = 0;
const src = st.paths[admin.id].linkedin.rows as Record<string, string>[];
while (Buffer.byteLength(JSON.stringify(st)) < MB * 1e6 && k < 200) {
  // Members 5, 6, 7 ... of all 280, each with a file of 4,000 connections of their own.
  const m = W.members[130 + k];
  st.paths[m.id] = { linkedin: { at: iso(3), skipped: 0, rows: src.map((r, i) => ({ ...r, l: `Conn${k}q${i}`, u: `perf-q${k}-${i}` })) }, imports: [iso(3)] };
  k++;
}
writeFileSync(f, JSON.stringify(st));
rmSync(out, { recursive: true, force: true });
cpSync(W.dir, out, { recursive: true });
const env = JSON.parse(JSON.stringify(W.env("http://127.0.0.1:5999")).split(W.dir).join(out));
writeFileSync(path.join(out, "meta.json"), JSON.stringify({ env: { ...env, RN_ADMIN_EMAILS: admin.email }, at: now, admin, active: W.ACTIVE, writer: W.WRITER, first: ids[5] }));
console.log(`state ${Math.round(statSync(f).size / 1e6)} MB, ${N} companies, ${k} other members with files`);
rmSync(W.dir, { recursive: true, force: true });
process.exit(0);
