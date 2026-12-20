// Run after npm run build. Each test has its own temporary seed and volume.
import {spawnSync} from "node:child_process";
await import("./build-worker.mjs");
const failures:string[]=[];
function test(name:string,file:string,options:Record<string,string>={}) {
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(RN_|PERF_|STRIPE_|GOOGLE_|RESEND_|ANTHROPIC_|CLAY_)/.test(k)));
  console.log("Testing",name);
  const r=spawnSync(process.execPath,["--require","./scripts/loopback-only.cjs","--import","tsx","scripts/"+file+".mts"],{env:{...env,...options},stdio:"inherit"});
  if(r.status!==0) failures.push(name);
}
test("index and viewer parity","test-feed");
test("direct mobile and desktop","test-feed-browser");
test("desktop first","test-feed-browser",{DESKTOP_FIRST:"1"});
for(const n of [25,50,100]) test(n+" first visits","test-perf-load",{PERF_HIRING:"feed",PERF_WORKER:"1",PERF_MEMBERS:String(n)});
if(failures.length){
  console.error("Do not release",failures);
  process.exitCode=1;
}
