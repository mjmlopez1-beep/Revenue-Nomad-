// Pure projection and scheduler checks. No network or production data.
import assert from "node:assert/strict";
import { afterScreens, firstRead } from "../lib/hiringStart.ts";
import { startRoles } from "../app/HiringStart.tsx";
import type { FirstResult } from "../app/ui/shared";

const input = {
  view: {
    me: { onboarded: true, ui2: true, ui3: true, admin: false },
    companies: [
      { id: "co1", name: "Must stay hidden", hidden: true, cells: { industry: { s: "value", v: "SaaS" } },
        engagements: [{ id: "a", cells: { role: { s: "locked", v: "Secret" }, function: { s: "value", v: "Sales" } } }] },
      { id: "co2", name: "Sample", cells: {}, engagements: [
        { id: "b", cells: { role: { s: "value", v: "CFO" } } },
        { id: "c", cells: {} },
      ] },
    ],
  },
  first: { rolePage: { keys: ["b", "a"] } },
} as unknown as FirstResult;
assert.deepEqual(startRoles(input), [
  { key: "b", title: "CFO", company: "Sample", id: "co2" },
  { key: "a", title: "Fractional Sales", company: "SaaS", id: "co1" },
]);
for (const override of [{ admin: true }, { onboarded: false }, { ui3: false }, { ui2: false }])
  assert.deepEqual(startRoles({ ...input, view: { ...input.view, me: { ...input.view.me!, ...override } } }), []);
assert.deepEqual(startRoles({ ...input, view: { ...input.view, me: null } }), []);
input.first!.rolePage!.keys.push("missing");
assert.deepEqual(startRoles(input), []);
console.log("PASS ordered role links, missing rows, locked fields and member eligibility");

const a = Promise.withResolvers<void>();
const b = Promise.withResolvers<void>();
const first = firstRead(() => a.promise);
const second = firstRead(() => b.promise);
let ran = 0;
const queued = afterScreens().then(() => ran++);
a.resolve();
await first;
assert.equal(ran, 0);
b.reject(new Error("read failed"));
await assert.rejects(second, /read failed/);
await queued;
assert.equal(ran, 1);
await afterScreens();
const slow = Promise.withResolvers<void>();
const last = firstRead(() => slow.promise);
await afterScreens();
slow.resolve();
await last;
console.log("PASS parallel reads, failure cleanup, idle bypass and bounded background wait");
