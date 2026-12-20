// Run with node --import tsx scripts/bench-sqlite-roles.mts on Node 24.
// Fixed synthetic clock for parity, real performance.now() for timings.
import assert from "node:assert/strict";
import { mock } from "node:test";
import { readdirSync, statSync, rmSync } from "node:fs";
import { join } from "node:path";
import { makeWorld } from "./perf-world.mts";
import { RoleIndex, lab } from "./role-index-lab.mts";

mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-20T12:00:00Z") });
const w = makeWorld({ companies: 7400, history: true });
const site = "http://127.0.0.1:6186";
for (const k of Object.keys(process.env)) if (/^(RN_|STRIPE_|RESEND_|GOOGLE_|ANTHROPIC_)/.test(k)) delete process.env[k];
Object.assign(process.env, w.env(site));
process.env.RN_HIRING_PREPARED = "off";
const db = new RoleIndex(join(w.dir, "ranks.db"));
const time = () => performance.now();
const summary = (samples: number[]) => {
  const sorted = samples.slice().sort((a,b) => a-b);
  const pct = (p: number) => +sorted[Math.ceil(p*sorted.length)-1].toFixed(2);
  return { n: samples.length, median: pct(.5), p95: pct(.95), max: pct(1) };
};
try {
  const { original, materialize, indexed } = await lab();
  const table = await import("../lib/table");
  const { roleAnswer, readRoleWindow } = await import("../lib/rolePage");
  const group = w.ACTIVE;
  const [a,b] = [group[0], group[3]];
  const plan = db.plan();
  assert.match(String(plan), /SEARCH.*PRIMARY KEY/);
  console.log("SQLite plan", plan);
  const boot = time();
  await table.warmTables();
  console.log("table warm ms", Math.round(time()-boot));
  const expected = new Map<string,string>();
  const queries = new Map<string,string>();
  const prep: number[] = [], writes: number[] = [];
  let total = 0;
  for (const m of group) {
    const t = time();
    const source = await materialize(m);
    prep.push(time()-t);
    const start = time();
    const changed = db.publish(source);
    writes.push(time()-start);
    assert.equal(changed,source.order.length);
    total += changed;
    expected.set(m.id, JSON.stringify(source.answer));
    queries.set(m.id, source.answer.first.rolePage!.query);
  }
  const bytes = readdirSync(w.dir).filter(n => n.startsWith("ranks.db")).reduce((n,f)=>n+statSync(join(w.dir,f)).size,0);
  console.log("setup", { total, bytes, build: summary(prep), publish: summary(writes), totalMs: Math.round(prep.concat(writes).reduce((a,b)=>a+b,0)) });
  const query = queries.get(a.id)!;
  assert.equal(await indexed(db, {...b, token:a.token}, query, false), null);
  assert.equal(await indexed(db, {...a, token:"expired"}, query, false), null);
  assert.equal(await indexed(db, a, query+"&chips=rate", false), null);
  assert.equal(await indexed(db, a, query, false, "missing"), null);
  const methods = ["phase13", "sqlite", "memory"] as const;
  const timings: Record<string,number[]> = { phase13: [], sqlite: [], memory: [] };
  const equal = (result: unknown, id: string) => {
    const actual = JSON.stringify(result);
    assert(actual && actual !== "null", "unexpected miss");
    assert.deepEqual(JSON.parse(actual), JSON.parse(expected.get(id)!));
  };
  for (let round=0;round<3;round++) {
    for (let i=0;i<3;i++) {
      const method = methods[(round+i)%3];
      const burst = time();
      const answers = await Promise.all(group.map(async m => {
        const value = method === "phase13" ? await original(m) : await indexed(db,m,queries.get(m.id)!,method==="memory");
        const json = JSON.stringify(value);
        timings[method].push(time()-burst);
        return { m, json };
      }));
      for (const {m,json} of answers) equal(JSON.parse(json),m.id);
      console.log("burst",round,method,summary(timings[method].slice(-group.length)));
    }
  }
  for (const method of methods) console.log("first page ms",method,summary(timings[method]));
  const pageTimes: Record<string,number[]> = { phase13: [], sqlite: [] };
  for (const m of group.slice(0,3)) {
    const view = await table.buildView(m.token,{hiring:"only"});
    let after = "";
    for (let i=0;i<45;i++) {
      const q = queries.get(m.id)!;
      const ref = roleAnswer(view,q,after);
      if (after) for (const method of i%2 ? ["phase13","sqlite"] : ["sqlite","phase13"]) {
        const t = time();
        const result = method==="phase13" ? await readRoleWindow(m.token,q,after) : await indexed(db,m,q,false,after);
        pageTimes[method].push(time()-t);
        assert.deepEqual(result,ref);
      }
      if (!ref.page.more) break;
      after = ref.page.keys.at(-1)!;
    }
  }
  for (const method of Object.keys(pageTimes)) console.log("cursor ms",method,summary(pageTimes[method]));
  const before = JSON.parse(expected.get(a.id)!);
  const locked = before.view.companies.find((c:{hidden?:boolean})=>c.hidden);
  assert(locked);
  await table.perform(a.token,{type:"unlock",entity:"company",id:locked.id,field:"identity"},site);
  for (const m of group) assert.equal(await indexed(db,m,queries.get(m.id)!,false),null);
  const refresh = time();
  let updates = 0;
  for (const m of group) {
    const source = await materialize(m);
    updates += db.publish(source);
    expected.set(m.id,JSON.stringify(source.answer));
  }
  console.log("one unlock: invalidated",group.length,"rebuild ms",Math.round(time()-refresh),"changed rank rows",updates);
  for (const m of [a,b]) {
    const fresh = await indexed(db,m,queries.get(m.id)!,false);
    equal(fresh,m.id);
    assert(fresh?.view);
    assert.equal(!!fresh.view.companies.find(c=>c.id===locked.id)?.hidden,m===b);
  }
  // A different member follows one company. Count actual misses and time
  // the fail-closed path, including its fallback to Phase 13.
  const version = table.viewVersion();
  await table.perform(w.WRITER.token,{type:"follow",companyId:locked.id,on:true},site);
  assert.notEqual(table.viewVersion(),version);
  const misses: number[] = [];
  const burst = time();
  const fallback = await Promise.all(group.map(async m => {
    const hit = await indexed(db,m,queries.get(m.id)!,false);
    assert.equal(hit,null);
    const fresh = await original(m);
    const json = JSON.stringify(fresh);
    misses.push(time()-burst);
    return {m,json};
  }));
  for (const {m,json} of fallback) {
    const next = JSON.parse(json);
    const prior = JSON.parse(expected.get(m.id)!);
    assert.equal(next.view.me.id,m.id);
    assert.equal(next.view.version,table.viewVersion());
    assert.deepEqual(next.first.rolePage.keys,prior.first.rolePage.keys);
    assert.deepEqual(next.view.companies,prior.view.companies);
  }
  console.log("unrelated follow with fallback ms",summary(misses));
  const source = await materialize(a);
  db.publish(source);
  // Exercise the incremental write path independently of permissions.
  const reordered = source.order.slice();
  [reordered[0],reordered[1]] = [reordered[1],reordered[0]];
  assert.equal(db.publish({...source,order:reordered}),2);
  assert.equal(db.lookup(a.id,table.viewVersion(),query,"",false)?.page.keys[0],reordered[0].seat);
  assert.equal(db.publish(source),2);
  assert.equal(db.publish(source),0);
  assert(await indexed(db,a,query,false));
  mock.timers.tick(15000);
  assert.equal(await indexed(db,a,query,false),null);
  await table.saved();
  console.log("PASS first screens, pagination, authorization, unlock, expiry. Combined peak RSS MiB",Math.round(process.resourceUsage().maxRSS/1024));
} finally {
  db.close();
  mock.timers.reset();
  rmSync(w.dir,{recursive:true,force:true});
}
