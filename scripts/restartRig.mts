/**
 * The built server behind a small proxy that can lose a save's connection before or after Merlin took it, and say 502 while it is away, as
 * in production during an update (scripts/test-restart-saves.mts, scripts/test-restart-unlocks.mts).
 */
import { spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import { ROOT } from "./pulseRig.mts";
import { gone, stopServer, untilUp } from "./testServer.mjs";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const AWAY_LEAST = 3000;
export type Cut = { how: "before" | "after"; match: RegExp; then?: () => void };

/** The page asks `port`; the server is on `port + 1`. */
export function restartRig(port: number, env: () => NodeJS.ProcessEnv) {
  const app = port + 1;
  const rig = {
    base: `http://127.0.0.1:${port}`,
    log: "",
    server: null as ChildProcess | null,
    cut: null as Cut | null,
    /** Every save with an id: sent (`ask` false) or asked about. */
    posts: [] as { id: string; ask: boolean; body: string }[],
    away: () => gone(rig.server),
    /** How long it took to stop, each time (ms). */
    stops: [] as number[],
    async start(more: Record<string, string> = {}) {
      const p = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(app)], { cwd: ROOT, env: { ...env(), ...more } as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"] });
      rig.server = p;
      p.stdout!.on("data", (x) => (rig.log += x));
      p.stderr!.on("data", (x) => (rig.log += x));
      await untilUp(p, `http://127.0.0.1:${app}/api/health`, () => rig.log);
    },
    stop: () => stopServer(rig.server, 20_000),
    /** An update: asked to stop, away for a while, and back. */
    async update(awayMs: number) {
      const t0 = Date.now();
      await rig.stop();
      rig.stops.push(Date.now() - t0);
      // Away for a moment that a page and a check can see, however long it took to stop on a busy machine.
      await sleep(Math.max(AWAY_LEAST, awayMs - (Date.now() - t0)));
      await rig.start();
    },
    async kill() {
      rig.server!.kill("SIGKILL");
      while (!rig.away()) await sleep(20);
    },
    async end() {
      await stopServer(rig.server);
      proxy.close();
    },
  };
  const proxy = http
    .createServer((q, a) => {
      const parts: Buffer[] = [];
      q.on("data", (x: Buffer) => parts.push(x));
      q.on("end", () => {
        const body = Buffer.concat(parts);
        const text = body.toString();
        if (q.method === "POST" && q.headers["x-rn-once"]) rig.posts.push({ id: String(q.headers["x-rn-once"]), ask: q.headers["x-rn-ask"] === "1", body: text });
        const c = rig.cut && q.method === "POST" && !q.headers["x-rn-ask"] && rig.cut.match.test(text) ? rig.cut : null;
        // A browser sends it again by itself over a new connection: that one is cut too, until Merlin is down. The answer is cut the same way.
        if (c?.how === "before" && !rig.away()) {
          c.then?.();
          c.then = undefined;
          return void q.socket.destroy();
        }
        if (c && (c.how === "before" || rig.away())) rig.cut = null;
        const up = http.request({ host: "127.0.0.1", port: app, method: q.method, path: q.url, headers: q.headers }, (r) => {
          if (c?.how === "after") return r.resume(), void r.on("end", () => (c.then?.(), (c.then = undefined), q.socket.destroy()));
          a.writeHead(r.statusCode ?? 502, r.headers);
          r.pipe(a);
        });
        up.on("error", () => (a.headersSent ? a.destroy() : a.writeHead(502, { "content-type": "text/html" }).end("<h1>Application failed to respond</h1>")));
        up.end(body);
      });
    })
    .listen(port, "127.0.0.1");
  return rig;
}
