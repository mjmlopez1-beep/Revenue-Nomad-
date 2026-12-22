/* Bench only: the server's own heap, longest garbage collection and longest hold of its thread, once a second; with METER_AT (MB), what is alive
 * at that heap, by the function that made it (sizes and function names, never a value). */
const { PerformanceObserver, monitorEventLoopDelay } = require("node:perf_hooks");
const M = 1048576;
let gc = 0, gcAll = 0;
new PerformanceObserver((l) => { for (const e of l.getEntries()) { gc = Math.max(gc, e.duration); gcAll += e.duration; } }).observe({ entryTypes: ["gc"] });
const loop = monitorEventLoopDelay({ resolution: 10 });
loop.enable();
const at = Number(process.env.METER_AT || 0);
let session = null, done = 0;
const say = (t) => process.stderr.write(`METER ${process.pid} ${t}\n`);
if (at) { const { Session } = require("node:inspector"); session = new Session(); session.connect(); session.post("HeapProfiler.startSampling", { samplingInterval: 131072 }); }
const profile = (why) => {
  const t = Date.now();
  session.post("HeapProfiler.getSamplingProfile", (e, r) => {
    if (e) return say(`PROFILE failed ${e.message}`);
    const own = new Map(), whole = new Map(); let all = 0;
    const walk = (n, path) => {
      const f = n.callFrame, name = `${f.functionName || "(no name)"} ${f.url.split("/").slice(-2).join("/")}:${f.lineNumber}`;
      const p = path.includes(name) ? path : [...path, name];
      if (n.selfSize) { all += n.selfSize; own.set(name, (own.get(name) || 0) + n.selfSize); for (const x of p) whole.set(x, (whole.get(x) || 0) + n.selfSize); }
      for (const c of n.children) walk(c, p);
    };
    walk(r.profile.head, []);
    const top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([n, b]) => `${(b / M).toFixed(0).padStart(6)} MB  ${n}`).join("\n  ");
    say(`PROFILE ${why}: ${(all / M).toFixed(0)} MB alive after a full collection, heap now ${(process.memoryUsage().heapUsed / M).toFixed(0)} MB, took ${Date.now() - t} ms\n  made in or under:\n  ${top(whole, 90)}\n  made by:\n  ${top(own, 40)}\n  END PROFILE`);
  });
};
setInterval(() => {
  const x = process.memoryUsage(), used = Math.round(x.heapUsed / M);
  say(`heap ${used} of ${Math.round(x.heapTotal / M)} external ${Math.round(x.external / M)} gc ${Math.round(gc)} hold ${Math.round(loop.max / 1e6)} gcall ${Math.round(gcAll)}`);
  gc = 0; loop.reset();
  if (session && done < 2 && used >= at * (done ? 1.08 : 1)) { done++; profile(`at ${used} MB`); }
}, 1000).unref();

/* METER_VERSIONS=1: once a minute, a full collection, the heap after it, and which versions of the state are still alive (numbers only). SIGUSR2: a heap snapshot. */
if (process.env.METER_VERSIONS) {
  const { Session } = require("node:inspector");
  const g = new Session();
  g.connect();
  const count = (why) => g.post("HeapProfiler.collectGarbage", () => {
    const l = globalThis.__versions || [];
    const alive = l.filter(([, r]) => r.deref()).map(([n]) => n);
    globalThis.__versions = l.filter(([, r]) => r.deref());
    say(`VERSIONS ${why}: heap ${Math.round(process.memoryUsage().heapUsed / M)} MB after a full collection, made so far ${globalThis.__made || 0}, alive ${alive.length}: ${alive.slice(-40).join(" ")}`);
  });
  setInterval(() => count("each minute"), 60000).unref();
  process.on("SIGUSR2", () => { count("at the end"); if (process.env.METER_SNAP) setTimeout(() => { const t = Date.now(); for (const [n, r] of globalThis.__versions || []) globalThis[`__v_${n}`] = r; require("node:v8").writeHeapSnapshot(process.env.METER_SNAP); say(`SNAPSHOT written in ${Date.now() - t} ms`); }, 1500); });
}
