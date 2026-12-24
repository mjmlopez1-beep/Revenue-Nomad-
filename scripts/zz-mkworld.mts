import { cpSync, writeFileSync, readFileSync, rmSync } from "node:fs"; import path from "node:path";
const { makeWorld, productionShape } = await import(process.cwd() + "/scripts/perf-world.mts");
const [out, n] = [process.argv[2], Number(process.argv[3])];
const W = makeWorld({ companies: n, history: true }); productionShape(W);
const f = path.join(W.dataDir, "intel.json"); const st = JSON.parse(readFileSync(f, "utf8")); const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
// a third had a trial, over; a third on their trial now; a third as they are
W.ACTIVE.forEach((m: { id: string }, i: number) => { if (i % 3 === 0) st.billing.members[m.id] ??= { trialStartedAt: day(-40), trialEndsAt: day(-26) }; if (i % 3 === 1) st.billing.members[m.id] ??= { trialStartedAt: day(-4), trialEndsAt: day(10) }; });
W.ACTIVE.forEach((m: { id: string }, i: number) => { const g = [null, "adjacent", "intro", "roles", "friendly"][i % 5]; if (g) (st.profiles[m.id] ??= {}).goal = g; });
const ids = W.ACTIVE.map((m: { id: string }) => m.id); st.peers = { invites: ids.slice(0, 18).map((id: string, i: number) => ({ id: `inv${i}`, by: id, at: day(-20 - i), joined: ids[(i * 5 + 2) % ids.length], joinedAt: day(-10 - i) })).filter((x: { by: string; joined: string }) => x.by !== x.joined) };
writeFileSync(f, JSON.stringify(st));
rmSync(out, { recursive: true, force: true }); cpSync(W.dir, out, { recursive: true });
const env = JSON.parse(JSON.stringify(W.env("http://127.0.0.1:5999")).split(W.dir).join(out));
writeFileSync(out + "/meta.json", JSON.stringify({ env: { ...env, RN_DATA_DIR: W.dataDir.replace(W.dir, out) }, at: Date.now(), active: W.ACTIVE, writer: W.WRITER })); W.ACTIVE.forEach((m: { id: string }, i: number) => { if (i % 4 < 3) writeFileSync(`${out}/${m.id}.csv`, W.linkedIn([40, 400, 2500][i % 3], `t${i}`)); }); rmSync(W.dir, { recursive: true, force: true });
