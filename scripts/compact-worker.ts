// Loopback-only worker. Keep the normal job checks, durable outbox and heartbeat,
// without a second Next server, UI routes, or a second hiring index.
import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { workerCommand, workerDue } from "../lib/worker/beat";
import { WORKER_HEADER } from "../lib/worker/remote";
import { inWorker, workerOn } from "../lib/worker/role";
if (!inWorker() || !workerOn()) throw Error("Worker configuration required");
const key = Buffer.from(process.env.RN_WORKER_SECRET!);
const ms = (v:string|undefined, fallback:number) => Number(v)>0 && Number.isFinite(Number(v)) ? Number(v) : fallback;
let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try { await workerDue(Date.now()); }
  catch { console.error("Worker due check failed"); }
  finally { busy = false; }
}
createServer(async (req,res)=>{
  res.setHeader("Cache-Control","no-store");
  res.setHeader("Content-Type","application/json");
  const got = Buffer.from(String(req.headers[WORKER_HEADER] ?? ""));
  if (req.method !== "POST" || req.url !== "/api/internal/worker" || got.length!==key.length || !timingSafeEqual(got,key)) {
    res.writeHead(404).end("{}"); return;
  }
  try {
    let body="";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body+=chunk;
      if (body.length>65536) {res.writeHead(413).end("{}");return;}
    }
    const msg=JSON.parse(body);
    if (msg?.kind!=="cmd") {res.writeHead(404).end("{}");return;}
    res.end(JSON.stringify(await workerCommand(msg)));
  } catch { res.writeHead(400).end('{"ok":false}'); }
}).listen(Number(process.env.PORT),"127.0.0.1",()=>{
  console.log("worker: running the crawl and enrichment jobs in compact mode");
  setTimeout(tick,ms(process.env.RN_WORKER_FIRST_MS,15000)).unref();
  setInterval(tick,ms(process.env.RN_WORKER_TICK_MS,60000)).unref();
});
