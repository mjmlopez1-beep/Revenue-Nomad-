import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HiringOrder } from "../lib/hiringOrder";

const dir = await mkdtemp(join(tmpdir(),"hiring-order-"));
const file = join(dir,"index");
try {
  const a = new HiringOrder(file);
  await a.load();
  const items = Array.from({length:2200}, (_,i) => ({
    key:"id"+i, when:"2026-10-" + String(i%28+1).padStart(2,"0"), privateField:"never persisted",
  }));
  const date = (r: typeof items[number]) => r.when;
  function check(index: HiringOrder, rows: typeof items, reused: number) {
    const p = index.project(rows,date)!;
    assert.equal(p.reused,reused);
    assert.deepEqual(p.rows, [...rows].sort((a,b)=>b.when.localeCompare(a.when) || (a.key < b.key ? -1 : 1)));
  }
  check(a,items,0);
  await a.flush();
  assert(!(await readFile(file,"utf8")).includes("never persisted"));
  const b = new HiringOrder(file);
  await b.load();
  check(b,items,2200);
  const changed = items.slice(1).map(r=>({...r,privateField:"new viewer"}));
  changed[0].when = "2027-01-01";
  changed.push({...changed[1],key:"new"});
  check(b,changed,2198);
  await b.flush();
  for (const broken of ["{", '[["x","1"],["x","1"]]', '[["a","1"],["b","2"]]', '[["x",null]]']) {
    await writeFile(file,broken);
    const c = new HiringOrder(file);
    await c.load();
    check(c,items,0);
    await c.flush();
  }
  console.log("PASS restart, authorized intersection, changed dates, ties, deletion, insertion, corrupt files");
} finally { await rm(dir,{recursive:true,force:true}); }
