import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { makeWorld } from "./perf-world.mts";
import { stateWriter } from "../lib/stateWrite";
import { inSlot } from "../lib/viewQueue";
import { idleForRefresh, shareRead, useStateVersion } from "../lib/readShare";
import { noteCommit } from "../lib/fresh";

if (process.argv[2] === "reload") {
  const { loadState } = await import("../lib/table");
  assert.deepEqual((await loadState()).follows[process.argv[3]], ["c_pf12", "c_pf13"]);
  process.exit(0);
}

const write = stateWriter();
const big = "x".repeat(4 * 1024 * 1024 - 1) + "🧭東京";
const stable = JSON.stringify("é".repeat(66000));
for (const suffix of ["a", "b", "b"]) {
  const pieces = ['{"co":', stable, ',"detail":"', big + suffix, '"}'];
  const got: Buffer[] = [];
  await write({ async writev(parts) {
    let n = 0;
    for (const part of parts) {
      const bytes = part.subarray(0, 131071 - n);
      got.push(bytes);
      n += bytes.length;
      if (n === 131071) break;
    }
    return { bytesWritten: n };
  } }, pieces);
  assert.ok(Buffer.concat(got).equals(Buffer.from(pieces.join(""))));
}
await assert.rejects(write({ async writev() { return { bytesWritten: 0 }; } }, ["{}"]), /no progress/);
await assert.rejects(write({ async writev() { throw new Error("disk full"); } }, ["{}"]), /disk full/);
console.log("PASS partial and failed writes, changed content, UTF-8 split boundary");

let version = 0;
useStateVersion(() => version);
let builds = 0;
const read = (at: number) => shareRead("reader", "list", async () => ({ status: 200, value: ++builds }), at);
const start = Date.UTC(2026, 8, 17, 12);
await read(start);
noteCommit(++version, start + 10);
await inSlot(async () => {
  assert.equal(idleForRefresh(), false);
  await read(start + 1500);
  assert.equal(builds, 1);
});
assert.equal(idleForRefresh(), true);
await read(start + 1600);
assert.equal(builds, 2);
await shareRead("reader", "details", async () => {
  assert.equal(idleForRefresh(), false);
  return { status: 200, value: "done" };
});
assert.equal(idleForRefresh(), true);
console.log("PASS background refresh yields to member traffic, resumes at idle");

const w = makeWorld({ companies: 400, history: false });
try {
  Object.assign(process.env, w.env("http://127.0.0.1:6170"));
  const { tableInternals: t, saved } = await import("../lib/table");
  await t.mutate((s) => { s.follows[w.WRITER.id] = ["c_pf12", "c_pf13"]; }, { durable: true });
  await saved();
  const child = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), "reload", w.WRITER.id], { encoding: "utf8", timeout: 60000 });
  assert.equal(child.status, 0, child.stderr);
  console.log("PASS durable save loaded from disk by new server process");
} finally {
  // The daily snapshot may still be finishing after saved().
  process.once("exit", () => rmSync(w.dir, { recursive: true, force: true }));
}
