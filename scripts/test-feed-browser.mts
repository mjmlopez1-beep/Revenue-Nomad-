import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { makeWorld } from "./perf-world.mts";
import { findPlaywright } from "./perf-pages.mts";
const pw=findPlaywright();
assert(pw);
const url="http://127.0.0.1:6188";
const w=makeWorld();
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(RN_|STRIPE_|GOOGLE_|ANTHROPIC_|RESEND_)/.test(k)));
const boot=Date.now();
const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","6188"],{
  env:{...env,...w.env(url),NODE_OPTIONS:"--require=./scripts/loopback-only.cjs",RN_HIRING_FEED:"1",RN_HIRING_PAGED:"1"},stdio:"inherit"
});
const missed:string[]=[];
try {
  for(let i=0;i<100;i++){
    if(await fetch(url+"/api/health").then(r=>r.ok,()=>false)) break;
    await sleep(400);
  }
  assert.equal((await fetch(url+"/api/health")).status,200);
  console.log("READY ms",Date.now()-boot);
  const browser=await pw.chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    assert.equal((await fetch(url+"/api/table?feed=1")).status,401);
    for(const width of process.env.DESKTOP_FIRST==="1" ? [1440,390] : [390,1440]){
      const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390});
      try {
      const me=w.ACTIVE[width===390?0:2];
      await ctx.addCookies([{name:"rn_table",value:me.token,url}]);
      await ctx.route("**/*",route=>route.request().url().startsWith(url+"/") ? route.continue() : route.abort());
      const p=await ctx.newPage();
      const errors:string[]=[];
      p.on("pageerror",e=>errors.push(e.message));
      p.on("response",r=>{if(r.url().includes("/api/table")) console.log("api",r.status(),r.url().slice(0,70));});
      const rows=p.locator(".open-feed [data-row]");
      for(const kind of ["cold","reload"]){
        const start=Date.now();
        if(kind==="cold") await p.goto(url+"/?v=hiring&t=seats&f=-&af=1",{waitUntil:"commit"});
        else await p.reload({waitUntil:"commit"});
        await rows.nth(49).waitFor({timeout:25000});
        const ms=Date.now()-start;
        const stats=await p.evaluate(()=>({
          js:(performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(r=>r.initiatorType==="script").reduce((n,r)=>n+r.decodedBodySize,0),
          wide:document.documentElement.scrollWidth>innerWidth,
          reads:performance.getEntriesByType("resource").filter(r=>r.name.includes("/api/table")).length
        }));
        console.log("BROWSER",JSON.stringify({width,kind,ms,...stats}));
        assert.equal(stats.wide,false);
        assert.equal(stats.reads,1);
        if(ms>=(width===390?800:500)||!stats.js||stats.js>=1000000) missed.push(width+" "+kind);
      }
      await p.getByRole("button",{name:"Show more roles"}).click();
      await rows.nth(99).waitFor();
      const keys = await rows.evaluateAll(els=>els.map(e=>e.getAttribute("data-row")));
      assert.equal(new Set(keys).size,100);
      const search=p.getByRole("searchbox");
      await search.fill("NoSuchRecordXYZ");
      assert.equal(await rows.count(),0);
      await search.clear();
      await p.getByRole("combobox").selectOption("function");
      await p.getByRole("button",{name:"Rate posted"}).click();
      await p.getByRole("button",{name:"Rate posted"}).click();
      assert.equal(await rows.count(),100);
      await rows.nth(60).click();
      await p.waitForURL(u=>u.searchParams.has("c"));
      await p.locator(".cv-name h1, .co-name-h, .tp-drawer").first().waitFor();
      await p.goBack();
      console.log("Back",width,p.url());
      assert.equal(new URL(p.url()).searchParams.get("v"),"hiring");
      await rows.nth(99).waitFor();
      await p.waitForFunction(()=>document.querySelector("select")?.value==="function");
      await p.getByRole("link",{name:/Full table/}).click();
      await p.locator(".hn-host [data-row]").nth(49).waitFor();
      assert.deepEqual(errors,[]);
      console.log("PASS paging, search, controls, company, back and workspace",width);
      } catch (e) {
        console.error("Failed walkthrough", width, e);
        missed.push(width+" workflow");
      } finally { await ctx.close(); }
    }
  } finally {await browser.close();}
} finally {
  server.kill();
  rmSync(w.dir,{recursive:true,force:true});
}
assert.deepEqual(missed,[],"Browser release gates");
