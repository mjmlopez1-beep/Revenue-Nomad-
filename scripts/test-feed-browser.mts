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
      p.on("pageerror",e=>{console.log("Page error",e.message);errors.push(e.message);});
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
      const dialog=p.getByRole("dialog");
      const card=rows.nth(60);
      await card.scrollIntoViewIfNeeded();
      const position=await p.evaluate(()=>scrollY);
      const opening=await card.getAttribute("data-row");
      const company=new URL((await card.getAttribute("href"))!,url).searchParams.get("c");
      // Observe the browser's first render opportunity after the actual pointer,
      // click and popstate events, excluding Playwright polling and round trips.
      await p.evaluate(`(() => {
        const marks={};
        window.timings=marks;
        document.addEventListener("pointerdown",()=>{
          const start=performance.now();
          function feedback() {
            const active=document.querySelector(".opening:active");
            if ((active && getComputedStyle(active).backgroundColor==="rgb(200, 244, 220)") || document.querySelector("dialog[open]")) {
              marks.feedback=performance.now()-start;
            } else if(performance.now()-start<1000) requestAnimationFrame(feedback);
          }
          requestAnimationFrame(feedback);
        },{capture:true,once:true});
        document.addEventListener("click",()=>{
          const start=performance.now();
          function frame(){
            if (document.querySelector("dialog[open]") && !marks.drawer) marks.drawer=performance.now()-start;
            if (document.querySelector("dialog [data-opening]")) marks.detail=performance.now()-start;
            else if(performance.now()-start<10000) requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        },{capture:true,once:true});
        window.addEventListener("popstate",()=>{
          const start=performance.now();
          function frame(){
            if (!document.querySelector("dialog[open]")) marks.back=performance.now()-start;
            else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        },{once:true});
      })()`);
      await card.click();
      const record=dialog.locator("[data-company]");
      await record.waitFor({timeout:10000});
      assert.equal(await record.getAttribute("data-company"),company);
      assert.equal(await record.getAttribute("data-opening"),opening);
      assert.equal(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
      assert.equal(await p.evaluate(()=>performance.getEntriesByType("resource").some(r=>r.name.includes("/api/table?first="))),false);
      await p.waitForFunction(()=>!!(window as any).timings.detail);
      await p.goBack();
      await dialog.waitFor({state:"hidden",timeout:3000});
      await p.waitForFunction(()=>!!(window as any).timings.back);
      const marks=await p.evaluate(()=>(window as any).timings);
      console.log("CLICK",JSON.stringify({width,...marks}));
      for(const [key,limit] of Object.entries({feedback:50,drawer:100,detail:400,back:100}))
        if(!(marks[key]>=0 && marks[key]<limit)) missed.push(width+" "+key);
      assert.equal(await p.evaluate(()=>scrollY),position);
      assert.equal(await rows.count(),100);
      assert.equal(await p.getByRole("combobox").inputValue(),"function");
      await p.goForward();
      await record.waitFor({timeout:5000});
      await p.keyboard.press("Escape");
      await dialog.waitFor({state:"hidden"});
      await p.waitForFunction(()=>!location.hash);
      const pattern="**/api/table?feed=1&companyDetail=*";
      await p.route(pattern,r=>r.fulfill({status:503,body:"busy"}),{times:1});
      await card.click();
      await dialog.getByRole("alert").waitFor({timeout:4000});
      await dialog.getByText("Try again").click();
      await record.waitFor({timeout:6000});
      await dialog.getByRole("button",{name:"Close company"}).click();
      await p.waitForFunction(()=>!location.hash);
      // A request for one company must never populate the next opening.
      await p.route(pattern,async r=>{await sleep(700);await r.abort().catch(()=>{});},{times:1});
      await card.click();
      await dialog.getByRole("status").waitFor();
      await p.goBack();
      const other=await rows.nth(61).getAttribute("data-row");
      await rows.nth(61).click();
      await record.waitFor({timeout:7000});
      await sleep(740);
      assert.equal(await record.getAttribute("data-opening"),other);
      assert.notEqual(await record.getAttribute("data-opening"),opening);
      await dialog.getByRole("link",{name:/Open full company record/}).click();
      await p.waitForURL(u=>u.searchParams.has("c"));
      await p.locator(".cv-name h1, .co-name-h, .tp-drawer").first().waitFor();
      await p.goBack();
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
