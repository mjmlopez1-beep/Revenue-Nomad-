/**
 * A member's file is read in a process of its own (lib/apart, `.next/server/fileprocess.js`): files made to hold Merlin for
 * minutes are read or stopped there, while the server answers everyone else. In process, no server, no network.
 *
 *  1. Ten made-up files, each under 100 KB, and what an app sends of its own: an answer in time, and the server's own thread never still for a second.
 *  2. The process: one at a time, stopped when late, a fresh one after, turns between members, nothing of the server's settings.
 *  3. The same answers and the same errors as reading here, for a real SOW and for files that can't be read.
 *  4. The built app has the process as one file, and it reads a file (after `npm run build`).
 *
 *   npx tsx scripts/test-apart.mts
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { apart, type Kind } from "../lib/apart/apart";
import { aside, FILE_MS, filePid, FILES_WAITING_MOST } from "../lib/apart/files";
import { firstRead, secondRead } from "../lib/moneySow/open";
import { AppProblem } from "../lib/moneySow/words";
import { amountsIn } from "../lib/moneySow/values";
import { readingOf } from "../lib/proposals/p3/secondAsk";
import { Locked, NotRead, readDoc } from "../lib/proposals/reader";
import { SAMPLES, wordOf, zipOf } from "./sow-samples.mts";

let passes = 0;
let failures = 0;
const check = (name: string, ok: unknown, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  if (!ok) console.log(`FAIL ${name}${detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 600)}`}`);
};
const by = { own: { people: ["Vera Tran"], firms: ["Tran Advisory"] }, today: "2026-12-24" } as Parameters<typeof firstRead>[1];
class Late extends Error {}
class Full extends Error {}
const no = { late: () => new Late(), full: () => new Full() };

/** The longest this thread stood still while `work` ran. */
async function still<T>(work: () => Promise<T>): Promise<{ got: T; stood: number; took: number }> {
  let [last, stood] = [performance.now(), 0];
  const from = last;
  const tick = setInterval(() => {
    const now = performance.now();
    stood = Math.max(stood, now - last - 20);
    last = now;
  }, 20);
  const got = await work();
  await new Promise((go) => setTimeout(go, 25));
  clearInterval(tick);
  return { got, stood, took: performance.now() - from };
}

const doc = (body: string) => zipOf({ "word/document.xml": `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>` });
const para = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
const SOW = ["Statement of Work", "Client: Norwood Dental", "Consultant: Vera Tran", "The Client pays a monthly retainer of $8,500.", "The term starts on January 4, 2027 and runs for six months."];
const text = (lines: string[]) => Buffer.from([...SOW, ...lines].join("\n"));
const nest = 100_000;
const FILES: [string, string, Buffer][] = [
  ["a line of 10,000 brackets", "a.txt", text(["[".repeat(10_000)])],
  ["brackets and spaces in turn", "b.txt", text(["[ ] ".repeat(20_000)])],
  ["one paragraph in 1.3 million pieces", "c.docx", doc(SOW.map(para).join("") + `<w:p>${"<w:r><w:t>a</w:t></w:r>".repeat(1_300_000)}</w:p>`)],
  ["6,000 lines that each name a client", "d.txt", text(Array.from({ length: 6_000 }, (_, i) => `Client: A${i.toString(36)} Co`))],
  ["tables nested 100,000 deep", "e.docx", doc(SOW.map(para).join("") + "<w:tbl><w:tr><w:tc>".repeat(nest) + para("a").repeat(2_000) + "</w:tc></w:tr></w:tbl>".repeat(nest))],
  ["3,500 sentences about notice", "f.docx", doc([...SOW, ...Array.from({ length: 3_500 }, (_, i) => `Either party may end this SOW with ${i % 90} days written notice.`)].map(para).join(""))],
  ["5,000 prices", "g.txt", text(Array.from({ length: 5_000 }, (_, i) => `$${i + 1},500 a month`))],
  ["one word 90,000 letters long", "h.txt", text(["a".repeat(90_000)])],
  ["90,000 dots", "i.txt", text([".".repeat(90_000)])],
  ["6,000 dates", "j.txt", text(Array.from({ length: 6_000 }, (_, i) => `May ${(i % 28) + 1}, 20${10 + (i % 60)}`))],
];

/** A process of the check's own, that does as it is told. */
const PLAIN = `process.on("disconnect", () => process.kill(process.pid, "SIGKILL")); process.on("message", (m) => { if (m.spin) for (;;); if (m.eat) { const a = []; for (;;) a.push(new Array(1e6).fill(a.length)); } if (m.bad) return process.send({ failed: true }); setTimeout(() => process.send({ out: { n: m.n, pid: process.pid, env: Object.keys(process.env) } }), m.wait || 0); }); process.send({ ready: true });`;
const plain = (name: string, more: Partial<Kind> = {}) => apart<Record<string, unknown>, { n: number; pid: number; env: string[] }>({ name, start: () => ["--max-old-space-size=64", "-e", PLAIN], ms: 1_500, waiting: 5, ...more });

async function main() {
  console.log("1. Files made to be slow");
  for (const [what, name, buf] of FILES) {
    check(`${what}: under 100 KB`, buf.length < 100_000, buf.length);
    const r = await still(() => aside("firstRead", [{ name, buf }, by], no).then((x) => (x.no ? x.no.code : "read"), (e: Error) => (e instanceof Late ? "stopped" : `threw ${e.message}`)));
    check(`${what}: read, refused or stopped, in 10 seconds and the start of a process`, /^(?:read|long|slow|none|broken|stopped)$/.test(r.got) && r.took < FILE_MS + 8_000, r);
    check(`  and the server's own thread never stood still for a second`, r.stood < 1_000, r);
    console.log(`   ${what}: ${r.got}, ${Math.round(r.took)} ms, still ${Math.round(r.stood)} ms`);
  }

  // The same rules read what the member's Claude or ChatGPT sends: ten clients, every sentence as long as it may be.
  for (const x of ["[", "[ ] ", "$8,500 a month ", "End on 9 days notice. "]) {
    const quote = (k: number) => k + x.repeat(600).slice(0, 590);
    const clients = Array.from({ length: 10 }, (_, i) => ({ client: `Norwood ${i}`, prices: Array.from({ length: 8 }, (_, k) => ({ amount: "$8,500", per: "month", quote: quote(k) })), notice: { number: 30, unit: "day", quote: quote(8) }, length: { number: 6, unit: "month", quote: quote(9) } }));
    const r = await still(() => aside("readClients", [{ clients }, by], no).then((g) => g.drafts.length + g.left.length > 0, () => false));
    check(`an app's ten clients in sentences of ${JSON.stringify(x)}: read in seconds, off the server's thread`, r.got && r.took < 9_000 && r.stood < 1_000, r);
  }
  const odd = await aside("readClients", [{ clients: [], who: "someone else" }, by], no).then(() => null, (e: Error) => e);
  check("  and what can't be used is said back in the same words", odd instanceof AppProblem && /Nothing was saved\.$/.test(odd.message), String(odd));

  // A won proposal's lines are numbered for the closer reader there as well (lib/proposals/p3/secondLook.ts).
  for (const [what, name, buf] of FILES.filter(([w]) => /million|dots|one word/.test(w))) {
    const doc = await aside("readDoc", [name, buf], no);
    const rules = { old: ["Norwood Dental"] } as Parameters<typeof readingOf>[1];
    const r = await still(() => aside("readingOf", [{ doc }, rules], no));
    check(`${what}, as a won proposal: its lines are numbered off the server's thread`, r.got.units.length > 0 && r.stood < 1_000, [r.got.units.length, r.stood]);
    check("  and come out the same", JSON.stringify(r.got) === JSON.stringify(readingOf({ doc }, rules)));
  }

  console.log("2. The process");
  {
    process.env.RN_APART_SECRET = "not-for-the-process";
    const p = plain("check");
    const a = await p.ask({ n: 1 });
    const b = await p.ask({ n: 2 });
    check("answers one after the other come from one process", a.out?.n === 1 && b.out?.n === 2 && a.out.pid === b.out.pid && p.pid() === a.out.pid, [a, b]);
    check("  that has none of the server's settings", a.out!.env.every((k) => /^(?:PATH|NODE_ENV|NODE_CHANNEL|__CF|PWD|SHLVL|_$)/.test(k)), a.out!.env);
    const from = performance.now();
    const spin = await still(() => p.ask({ spin: true }));
    check("one that never ends is stopped in time", spin.got.why === "late" && performance.now() - from < 4_000 && spin.stood < 1_000, spin);
    const c = await p.ask({ n: 3 });
    check("  and the next has a process of its own", c.out?.n === 3 && c.out.pid !== a.out!.pid, c);
    let gone = false;
    try {
      process.kill(a.out!.pid, 0);
    } catch {
      gone = true;
    }
    check("  the first is gone", gone);
    check("one that takes all of its memory is stopped, and the server is still here", (await p.ask({ eat: true })).why === "late");
    check("one that can't be done says so", (await p.ask({ bad: true })).why === "failed" && (await p.ask({ n: 4 })).out?.n === 4);
    const order: string[] = [];
    await Promise.all(["Vera", "Vera", "Vera", "Marcus"].map((who, i) => p.ask({ n: i, wait: 30 }, who).then(() => order.push(who))));
    check("members take turns: one with many files does not hold up another", order.join() === "Vera,Marcus,Vera,Vera", order);
    const many = await Promise.all(Array.from({ length: 8 }, (_, n) => p.ask({ n, wait: 5 })));
    check("past the most that may wait, the rest go without", many.filter((x) => x.why === "full").length === 2 && many.filter((x) => x.out).length === 6, many.map((x) => x.why));
    check("a process that will not start is said, not thrown", (await plain("none", { start: () => ["-e", "process.exit(1)"] }).ask({ n: 1 })).why === "down");
    check("only so many files wait", FILES_WAITING_MOST <= 100);
  }

  console.log("3. The same answers");
  {
    const s = SAMPLES.find((x) => x.said)!;
    const file = { name: "sow.docx", buf: wordOf(s.text) };
    const here = await firstRead(file, by);
    const there = await aside("firstRead", [file, by], no);
    check("a real SOW is read the same there as here", !here.no && JSON.stringify(there) === JSON.stringify(here));
    if (!here.no && !there.no) {
      const none = { client: null, signer: null, prices: [], first_day: null, last_day: null, length: null, after: null, notice: null, hours: null, signed: null } as unknown as Parameters<typeof secondRead>[3];
      check("  and so is the second time through it", JSON.stringify(await aside("secondRead", [there.f, file.name, by, none], no)) === JSON.stringify(secondRead(here.f, file.name, by, none)));
    }
    check("the template reader's file comes out the same", JSON.stringify(await aside("readDoc", [file.name, file.buf], no)) === JSON.stringify(await readDoc(file.name, file.buf)));
    const told = await aside("readDoc", ["notes.xlsx", Buffer.from("PK\u0003\u0004nothing")], no).then(() => null, (e: Error) => e);
    check("a file that can't be read is the same error, with its sentence", told instanceof NotRead && !(told instanceof Locked) && /\.$/.test(told.message), String(told));
    const reading = aside("firstRead", [{ name: "x.docx", buf: FILES[2][2] }, by], no).then(() => "read", (e) => (e instanceof Late ? "stopped" : String(e)));
    await new Promise((go) => setTimeout(go, 60));
    process.kill(filePid()!, "SIGKILL");
    check("a process that goes in the middle is a file that was stopped", (await reading) === "stopped");
    check("  and the next file is read", !(await aside("firstRead", [file, by], no)).no);
    check('"$8,5000 per month" is never stated: a digit follows the number', amountsIn("$8,5000 per month")[0]?.odd === true && !amountsIn("$8,500 per month")[0].odd && !amountsIn("$85,000 per month")[0].odd);
  }

  console.log("4. The built app");
  const built = path.join(process.cwd(), ".next", "server", "fileprocess.js");
  if (!existsSync(built)) console.log("SKIP the built app: no build here (npm run build)");
  else {
    const p = apart<object, { got: { no?: unknown; draft: { name: string } } }>({ name: "built", start: () => [built], ms: FILE_MS, waiting: 5 });
    const r = await p.ask({ job: "firstRead", args: [{ name: "sow.txt", buf: text([]) }, by], ms: FILE_MS });
    check("the one file the build makes reads an SOW", r.out?.got.draft?.name === "Norwood Dental", r);
    check("  and holds nothing of the server's state", !/intel-seed|RN_INTEL_SEED_KEY/.test(spawnSync("cat", [built], { encoding: "utf8", maxBuffer: 1e8 }).stdout));
  }
}
main()
  .catch((e) => {
    failures++;
    console.log(`FAIL stopped: ${(e as Error)?.stack ?? e}`);
  })
  .finally(() => {
    console.log(`\napart: ${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
