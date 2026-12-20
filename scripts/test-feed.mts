import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { makeWorld } from "./perf-world.mts";
import { FeedStore } from "../lib/feedStore";
const site = "http://127.0.0.1:6170";
const w = makeWorld({companies:7400,history:true});
for (const k of Object.keys(process.env)) if (/^(RN_|STRIPE_|RESEND_|GOOGLE_|ANTHROPIC_)/.test(k)) delete process.env[k];
Object.assign(process.env,w.env(site),{ RN_HIRING_FEED:"1" });
try {
  const seats = Array.from({length:101},(_,i)=>({id:"r"+i,company:"a",day:"2026-12-20",open:true}));
  const store = new FeedStore(w.dataDir);
  assert(store.migrate(["a"],seats));
  const page = store.page("")!;
  assert.equal(page.rows.length,50);
  assert.match(store.plan().join(" "),/SEARCH e USING INDEX/);
  store.close();
  const next = new FeedStore(w.dataDir);
  assert(!next.migrate(["a"],seats));
  assert.deepEqual(next.page(""),page);
  assert.throws(()=>next.migrate(["a"],[...seats,seats[0]]));
  assert.deepEqual(next.page(""),page);
  const payloads = new Map([[page.rows[0].id,"example business"]]);
  assert(next.migrate(["a"],seats,payloads));
  next.close();
  const restart = new FeedStore(w.dataDir);
  assert(!restart.migrate(["a"],seats,payloads));
  assert.equal(restart.page("")!.rows[0].record,"example business");
  payloads.set(page.rows[0].id,"new business");
  assert(restart.migrate(["a"],seats,payloads));
  assert.equal(restart.page("")!.rows[0].record,"new business");
  assert.throws(()=>restart.migrate(["a"],[...seats,seats[0]],payloads));
  assert.equal(restart.page("")!.rows[0].record,"new business");
  restart.close();
  console.log("PASS persistent restart, index query plan and transaction rollback");
  const {feedAnswer} = await import("../lib/feedAnswer");
  const table = await import("../lib/table");
  const { roleAnswer } = await import("../lib/rolePage");
  const {roleQuery} = await import("../app/post/hiring/roleQuery");
  const {EMPTY_FILTERS} = await import("../app/post/model");
  const query = roleQuery(EMPTY_FILTERS,true,"newest");
  const original = FeedStore.prototype.migrate;
  try {
    FeedStore.prototype.migrate = () => { throw Error("synthetic index unavailable"); };
    await assert.rejects(table.warmTables(),/synthetic index unavailable/);
  } finally { FeedStore.prototype.migrate = original; }
  const boot=table.warmTables();
  assert.equal(boot,table.warmTables(),"concurrent probes share index preparation");
  await boot;
  assert.equal(boot,table.warmTables(),"completed preparation is reused");
  console.log("PASS failed startup retries and concurrent probes share one preparation");
  assert.equal(await feedAnswer("unknown",""),null);
  assert.equal(await feedAnswer(w.ME.token,"wrong"),null);
  for (const m of w.ACTIVE.slice(0,3)) {
    const first = await feedAnswer(m.token,"");
    assert(first);
    const one=first.items[0];
    assert.equal(await table.hiringCompany("unknown",one.company,one.id),null);
    assert.equal(await table.hiringCompany(m.token,one.company,"missing"),null);
    const detail=await table.hiringCompany(m.token,one.company,one.id);
    assert(detail);
    assert.equal(detail.member,m.id);
    assert.equal(detail.title,one.title);
    const ref = await table.buildView(m.token,{hiring:"only"});
    const company=ref.companies.find(c=>c.id===one.company)!;
    const opening=company.engagements.find(e=>e.id===one.id)!;
    assert.equal(detail.name,company.hidden ? company.shownName ?? null : company.name);
    assert.equal(detail.locked,!!company.hidden);
    assert.equal(detail.hires,company.friendly.fractional);
    assert.equal(detail.rate,opening.cells.rate?.s==="value" ? opening.cells.rate.v : null);
    if (company.hidden) {
      assert.deepEqual(detail.people,[]);
      assert(!detail.website && !detail.posting && !detail.about && !detail.warm);
    } else if(opening.cells.posting.s==="value") assert.equal(detail.posting,opening.cells.posting.v);
    console.log("PASS scoped company matches standard record",m.id);
    let after = "", n = 0;
    do {
      const actual = after ? await feedAnswer(m.token,after) : first;
      assert(actual);
      const expected = roleAnswer(ref,query,after);
      assert.equal(actual.member,m.id);
      assert.deepEqual(actual.items.map(i=>i.id),expected.page.keys);
      assert.equal(actual.more,expected.page.more);
      for (const item of actual.items) {
        const c = ref.companies.find(c=>c.id===item.company)!;
        const e = c.engagements.find(e=>e.id===item.id)!;
        assert.equal(item.locked,c.hidden);
        const value = (x:{s:string;v?:string}|undefined) => x?.s==="value" ? x.v : null;
        assert.deepEqual(item,{
          id:e.id,company:c.id,title:value(e.cells.role) || "Fractional role",
          label:c.hidden ? c.shownName || value(c.cells.industry) || "Company details" : c.name,
          locked:c.hidden, fn:value(e.cells.function), date:e.posted || e.opened || null,
          location:value(c.cells.hq), rate:e.cells.rate?.s==="locked" ? "Rate posted" : value(e.cells.rate)
        });
        if (!c.hidden) assert.equal(item.label,c.name);
        else if (!c.shownName) assert(!item.label.includes("Perfco "));
        if(e.cells.role?.s==="value") assert.equal(item.title,e.cells.role.v);
      }
      n+=actual.items.length;
      if(!actual.more) break;
      after=actual.items.at(-1)!.id;
    } while(n<10000);
    console.log("PASS member",m.id,n,"roles in exact order");
  }
  const a=w.ACTIVE[0],b=w.ACTIVE[3];
  const target=(await feedAnswer(a.token,""))!.items.find(i=>i.locked)!;
  assert(target);
  const {worldOf,directoryOf}=await import("../lib/paths/world");
  const seed=await table.loadSeed(), before=await table.loadState();
  const shared=worldOf(seed,before),directory=directoryOf(seed,before);
  await table.perform(a.token,{type:"unlock",entity:"company",id:target.company,field:"identity"},site);
  assert.equal((await feedAnswer(a.token,""))!.items.find(i=>i.id===target.id)?.locked,false);
  assert.equal((await feedAnswer(b.token,""))!.items.find(i=>i.id===target.id)?.locked,true);
  assert.equal((await table.hiringCompany(a.token,target.company,target.id))?.locked,false);
  assert.equal((await table.hiringCompany(b.token,target.company,target.id))?.locked,true);
  const updated=await table.loadState();
  assert.notEqual(updated,before);
  assert.equal(directoryOf(seed,updated)===directory,true);
  assert.equal(worldOf(seed,updated)===shared,true);
  await table.tableInternals.mutate(s=>{
    s.profiles[a.id]={...s.profiles[a.id],fractionals:!s.profiles[a.id]?.fractionals};
  });
  const changed=await table.loadState();
  assert.equal(worldOf(seed,changed)===shared,false);
  console.log("PASS shared directory reuse and profile invalidation");
  console.log("PASS private unlock and session isolation");
  const signals=await import("../lib/radar/signals");
  const now=Date.now(),since=now-7*86400000;
  // Compare with uncached synchronous passes on the same synthetic dataset.
  const reference=structuredClone(changed);
  const sliced=await signals.backgroundSignals(seed,changed,since,now,[]);
  assert.deepEqual(sliced.all,signals.detectSignals(seed,reference,since,now));
  assert.deepEqual(sliced.standing,signals.standingSignals(seed,reference,now));
  console.log("PASS background signal parity",sliced.all.length,sliced.standing.length);
} finally { process.once("exit",()=>rmSync(w.dir,{recursive:true,force:true})); }
