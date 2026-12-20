import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { CompanyRec } from "../lib/tableTypes";
import { stageCompanies, readCompanies } from "../lib/hiringRead";

Object.assign(process.env,{ RN_HIRING_DB:"1", RN_HIRING_PAGED:"1" });
const rows = (name:string) => Array.from({length:50},(_,i)=>({
  id:"id"+i, name, engagements:[{id:"e"+i},{id:"z"+i}],
})) as unknown as CompanyRec[];
const write = (key:string, companies:CompanyRec[], ms = 14000) => stageCompanies(key,companies,Date.now()+ms);
assert.equal(await write("a",rows("Alpha")),true);
assert.equal(await write("b",rows("Beta")),true);
assert.deepEqual(await readCompanies("a"),rows("Alpha"));
assert.deepEqual(await readCompanies("b"),rows("Beta"));
assert.equal(await readCompanies("unknown"),null);
const bad = rows("broken");
bad[1].id = bad[0].id;
assert.equal(await write("a",bad),null);
assert.deepEqual(await readCompanies("a"),rows("Alpha"));
assert.equal(await write("large",rows("x".repeat(12000))),null);
assert.equal(await write("expired",rows("x"),-1),null);
assert.equal(await write("soon",rows("temp"),250),true);
await delay(300);
assert.equal(await readCompanies("soon"),null);
process.env.RN_HIRING_DB="0";
assert.equal(await readCompanies("a"),null);
console.log("PASS SQLite worker isolation, ordered engagements, rollback, size limit, expiry, disable switch");
