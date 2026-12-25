import { spawn } from "node:child_process";
const once = (i: number) => new Promise<string>((ok) => { const p = spawn(process.execPath, ["--import", "tsx", "scripts/li-once.mts"], { env: { ...process.env, ...(i % 2 ? { RN_PASS_STALE_MIN_MS: "100000000" } : {}) } }); let o = ""; p.stdout.on("data", (d) => (o += d)); p.stderr.on("data", (d) => (o += d)); p.on("close", () => ok(o)); });
let bad = 0, n = 0, next = 0;
const t0 = Date.now();
await Promise.all([0, 1, 2, 3, 4].map(async () => { while (Date.now() - t0 < 13 * 60_000) { const i = next++; const o = await once(i); n++; const f = o.split("\n").filter((l) => l.startsWith("FAIL") || l.startsWith("DID") || /Error/.test(l)); if (f.length) { if (f.some((l) => !l.startsWith("DID"))) bad++; console.log("RUN", i, i % 2 ? "nostale" : "plain", f.join(" || ").slice(0, 1500)); } } }));
console.log(`FAIL repeats ${n}, with a failure ${bad}`);
console.log("1 passed, 1 failed");
process.exit(1);
