// Synthetic cold first screen, then five cursor pages from fresh member views.
import { makeWorld } from "./perf-world.mts";
import { rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { mock } from "node:test";
mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-19T20:00:00Z") });
const w = makeWorld();
try {
  Object.assign(process.env, w.env("http://127.0.0.1:6186"));
  const { firstPage } = await import("../lib/firstPage");
  const { roleAnswer } = await import("../lib/rolePage");
  const { buildView } = await import("../lib/table");
  for (const member of w.ACTIVE.slice(0, 3)) {
    const start = performance.now();
    let assembled = 0;
    const answer = await firstPage(member.token, "?v=hiring&t=seats&af=1&f=-", {
      hiring: true,
      built: () => {
        assembled = performance.now();
      },
    });
    if (!answer || !("view" in answer) || !answer.first.rolePage) throw Error("No first page");
    const { keys, query } = answer.first.rolePage;
    let cursor = keys.at(-1)!;
    console.log("first", member.id, Math.round(assembled - start), Math.round(performance.now() - assembled));
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      const view = await buildView(member.token, { hiring: "only" });
      const v = performance.now();
      const part = roleAnswer(view, query, cursor);
      cursor = part.page.keys.at(-1)!;
      console.log(
        "page",
        Math.round(v - t),
        Math.round(performance.now() - v),
        createHash("sha256").update(JSON.stringify(part)).digest("hex"),
      );
    }
  }
} finally {
  mock.timers.reset();
  rmSync(w.dir, { recursive: true, force: true });
}
