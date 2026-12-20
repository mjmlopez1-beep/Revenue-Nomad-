// Fixed synthetic clock for parity, real performance.now() for timings.
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { mock } from "node:test";
import { makeWorld } from "./perf-world.mts";

const db = process.env.RN_HIRING_DB === "1";
mock.timers.enable({ apis: ["Date"], now: db ? Date.now() : Date.parse("2026-12-20T12:00:00Z") });
const w = makeWorld({ companies: 7400, history: true });
const site = "http://127.0.0.1:6186";
const paged = process.env.RN_HIRING_PAGED === "1";
for (const k of Object.keys(process.env)) if (/^(RN_|STRIPE_|RESEND_|GOOGLE_|ANTHROPIC_)/.test(k)) delete process.env[k];
Object.assign(process.env, w.env(site));
if (db) process.env.RN_HIRING_DB = "1";
if (paged) process.env.RN_HIRING_PAGED = "1";
try {
  const table = await import("../lib/table");
  const { readFirstScreen } = await import("../lib/firstScreen");
  await table.warmTables();
  if (db) mock.timers.setTime(Math.floor(performance.timeOrigin + performance.now()));
  const [a,,,b] = w.ACTIVE;
  const place = "?v=hiring&t=seats&f=-&af=1";
  async function read(m: typeof a, path = place, since = "") {
    const q = new URLSearchParams({first:"1", roles:"1", place:path});
    if (since) q.set("since", since);
    const r = await readFirstScreen(m.token, q, false, () => {});
    assert(r.answer && "view" in r.answer && r.answer.first.rolePage);
    return { indexed:r.indexed, hit:r.prepared, data:r.answer };
  }
  async function parity(m: typeof a, hit = true, since = "") {
    const r = await read(m, place, since);
    assert.equal(r.hit, hit);
    process.env.RN_HIRING_PREPARED = "off";
    const fresh = await read(m, place, since);
    delete process.env.RN_HIRING_PREPARED;
    assert(!fresh.hit);
    const x = JSON.stringify(r.data), y = JSON.stringify(fresh.data);
    if (x !== y) {
      const i = [...x].findIndex((c,j) => c !== y[j]);
      throw Error("Mismatch " + i + " " + x.slice(i-55,i+60) + " vs " + y.slice(i-55,i+60));
    }
    return r.data;
  }
  async function burst(label: string, hits: number) {
    const start = performance.now();
    const times = await Promise.all(w.ACTIVE.map(async m => {
      const r = await read(m);
      return { ms:Math.round(performance.now()-start), hit:r.hit };
    }));
    times.sort((u,v)=>u.ms-v.ms);
    const n = times.filter(r=>r.hit).length;
    console.log(label, "hits", n, "p95 ms", times[Math.ceil(times.length*.95)-1].ms);
    assert.equal(n, hits);
  }
  await burst("cold", 0);
  await burst("repeat", w.ACTIVE.length);
  if (db) assert((await read(w.ACTIVE.at(-1)!)).indexed, "expected SQLite hit");
  const before = await parity(a);
  for (const m of w.ACTIVE.slice(1)) await parity(m);
  await parity(a, true, "2020-01-01T00:00:00Z");
  await parity(a, true, "2030-01-01T00:00:00Z");
  assert(!(await read(a,place+"&q=Sales")).hit);
  const locked = before.view.companies.find(c => c.hidden);
  assert(locked);
  let v = table.stateVersion();
  await table.perform(w.WRITER.token,{type:"follow",companyId:locked.id,on:true},site);
  console.log("follow",table.touchedSince(v));
  await burst("unrelated follow", w.ACTIVE.length);
  await Promise.all([
    burst("concurrent follow", w.ACTIVE.length),
    table.perform(w.WRITER.token,{type:"follow",companyId:locked.id,on:false},site),
  ]);
  await parity(a);
  v = table.stateVersion();
  await table.perform(a.token,{type:"unlock",entity:"company",id:locked.id,field:"identity"},site);
  console.log("unlock",table.touchedSince(v));
  await parity(a,false);
  const mine = await parity(a), theirs = await parity(b);
  assert.equal(mine.view.companies.find(c=>c.id===locked.id)?.hidden, false);
  assert(theirs.view.companies.find(c=>c.id===locked.id)?.hidden);
  await table.perform(a.token,{type:"follow",companyId:locked.id,on:!locked.following},site);
  await parity(a,false);
  await parity(b);
  await table.perform(a.token,{type:"addPerson",companyId:locked.id,person:{name:"Sally Example",title:"VP Sales"}},site);
  await parity(a,false);
  await parity(b,false);
  await parity(a);
  mock.timers.tick(9000);
  assert((await read(a)).hit);
  await delay(1200);
  mock.timers.tick(7000);
  await parity(a);
  mock.timers.tick(16000);
  await parity(a,false);
  console.log("PASS isolation, expiry, background refresh and byte parity");
} finally {
  mock.timers.reset();
  rmSync(w.dir,{recursive:true,force:true});
}
