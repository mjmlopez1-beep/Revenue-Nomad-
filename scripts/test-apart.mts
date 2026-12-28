/**
 * A member's file is read in a process of its own (lib/apart, `.next/server/fileprocess.js`): files made to hold Merlin for
 * minutes are read or stopped there, while the server answers everyone else. In process, no server, no network.
 *
 *  1. Ten made-up files, each under 100 KB, and what an app sends of its own: an answer in time, and the server's own thread never still for a second.
 *  2. The process: one at a time, stopped when late, a fresh one after, turns for whoever was served longest ago, ten waiting for one member, nothing of the server's settings.
 *  3. Room for files: 100 MB of them together, taken before one is read in, and never all of it by two members.
 *  4. The same answers and the same errors as reading here, for a real SOW and for files that can't be read.
 *  5. The built app has the process as one file, and it reads a file (after `npm run build`).
 *
 *   npx tsx scripts/test-apart.mts
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import v8 from "node:v8";
import vm from "node:vm";
import { apart, type Kind } from "../lib/apart/apart";
import { aside, FILE_MS, filePid, FILES_EACH_MOST, FILES_WAITING_MOST } from "../lib/apart/files";
import { bodyOf, ROOM_BESIDE, ROOM_BYTES, roomFor, roomHeld, wholeMs } from "../lib/apart/room";
import { firstRead, secondRead } from "../lib/moneySow/open";
import { AppProblem } from "../lib/moneySow/words";
import { amountsIn } from "../lib/moneySow/values";
import { Locked, NotRead, READ_MAX_BYTES, readDoc } from "../lib/proposals/reader";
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
    // Two members who keep sending: a third is next but one at the most, whenever their file comes.
    const t = plain("three", { waiting: 60, each: 10 });
    const served: string[] = [];
    const send = (who: string, wait = 15) => t.ask({ n: 1, wait }, who).then((r) => (served.push(r.why ?? who), r.why));
    let open = true;
    const keeps = async (who: string) => {
      while (open) await send(who);
    };
    const busy = ["Vera", "Marcus"].flatMap((who) => Array.from({ length: 8 }, () => keeps(who)));
    const waited: number[] = [];
    for (let i = 0; i < 4; i++) {
      await new Promise((go) => setTimeout(go, 120));
      const from = served.length;
      await send("Renee");
      waited.push(served.length - from - 1);
    }
    open = false;
    await Promise.all(busy);
    check("two members with eight files each, always: a third waits for three at the most, every time", waited.every((n) => n <= 3) && !served.includes("yours"), waited);
    served.length = 0;
    await Promise.all([...Array(3).fill("Vera"), ...Array(3).fill("Marcus"), ...Array(3).fill("Renee")].map((who) => send(who)));
    const rounds = [served.slice(0, 3), served.slice(3, 6), served.slice(6)].map((r) => new Set(r).size);
    check("three members with three files each: one of each in every round", rounds.join() === "3,3,3", served);
    served.length = 0;
    const flood = await Promise.all([...Array(40).fill("Vera"), ...Array(40).fill("Marcus"), "Renee"].map((who) => send(who, 2)));
    check("a member may have ten waiting: more of theirs go without, and a third member is read all the same", flood.filter((x) => x === "yours").length === 80 - 21 && served.filter((x) => x === "Renee").length === 1 && flood[80] === undefined, served.join());
    check("  work of no member's has no such limit", (await Promise.all(Array.from({ length: 30 }, () => t.ask({ n: 1 })))).every((x) => x.out));
    check("a member's files, and everyone's", FILES_EACH_MOST === 10 && FILES_WAITING_MOST >= 5 * FILES_EACH_MOST);
    const many = await Promise.all(Array.from({ length: 8 }, (_, n) => p.ask({ n, wait: 5 })));
    check("past the most that may wait, the rest go without", many.filter((x) => x.why === "full").length === 2 && many.filter((x) => x.out).length === 6, many.map((x) => x.why));
    check("a process that will not start is said, not thrown", (await plain("none", { start: () => ["-e", "process.exit(1)"] }).ask({ n: 1 })).why === "down");
    check("only so many files wait", FILES_WAITING_MOST <= 100);
  }

  console.log("3. Room for files");
  {
    const MB = 1024 * 1024;
    const most = READ_MAX_BYTES + 64 * 1024;
    check("all the files together: 100 MB", ROOM_BYTES === 100 * MB && roomHeld() === 0);
    check("  and two members at their most leave room for a third's largest file", ROOM_BESIDE + 2 * most <= ROOM_BYTES);
    // Pieces of 16 bytes, each an object of its own, half a million of them: what is held is the file's size, not theirs.
    const [bytes, piece] = [8 * MB, 16];
    let at = 0;
    v8.setFlagsFromString("--expose-gc");
    const gc = vm.runInNewContext("gc") as () => void;
    // What is still held, after what was let go is cleared.
    const memory = () => (gc(), ((m) => m.heapUsed + m.external)(process.memoryUsage()));
    // What the checks before this one let go of leaves over a few turns.
    for (let i = 0; i < 5; i++) memory(), await new Promise((go) => setTimeout(go, 50));
    const was = memory();
    let peak = 0;
    const tiny = new ReadableStream<Uint8Array>(
      {
        pull(c) {
          if (at >= bytes) return c.close();
          c.enqueue(new Uint8Array(piece).fill((at / piece) % 251));
          at += piece;
          if (at % MB === 0) peak = Math.max(peak, memory() - was);
        },
      },
      { highWaterMark: 0 }
    );
    const crumbs = await bodyOf(new Request("https://post.example.com/", { method: "POST", body: tiny, duplex: "half", headers: { "content-length": String(bytes) } } as RequestInit), "Vera", most);
    const same = typeof crumbs === "object" && crumbs.body.length === bytes && crumbs.body.every((b, i) => b === Math.floor(i / piece) % 251);
    check("a file of 8 MB in pieces of 16 bytes comes out whole", same);
    check("  and holds under four times its size", peak > bytes / 2 && peak < 4 * bytes, Math.round(peak / MB));
    if (typeof crumbs === "object") crumbs.done();
    /** A body in pieces of 1 MB, as many as are asked for, that tells how much of it was taken. `stop`: it stops coming there. */
    const upload = (size: number, o: { said?: number | null; stop?: number } = {}) => {
      const seen = { taken: 0, left: false };
      const body = new ReadableStream<Uint8Array>(
        {
          pull(c) {
            if (o.stop !== undefined && seen.taken >= o.stop) return new Promise<void>(() => undefined);
            if (seen.taken >= size) return c.close();
            const n = Math.min(MB, size - seen.taken);
            seen.taken += n;
            c.enqueue(new Uint8Array(n));
          },
          cancel: () => void (seen.left = true),
        },
        { highWaterMark: 0 }
      );
      const said = o.said === undefined ? size : o.said;
      return { seen, req: new Request("https://post.example.com/", { method: "POST", body, duplex: "half", headers: said === null ? {} : { "content-length": String(said) } } as RequestInit) };
    };
    const files = ["Vera", "Marcus"].flatMap((who) => Array.from({ length: 12 }, () => ({ who, ...upload(24 * MB) })));
    const got = await Promise.all(files.map((f) => bodyOf(f.req, f.who, most)));
    const inside = files.filter((_, i) => typeof got[i] === "object");
    check("24 files of 24 MB from two members: no more than 100 MB of them is let in", roomHeld() <= ROOM_BYTES && roomHeld() === inside.length * 24 * MB && inside.length >= 2, [inside.length, roomHeld() / MB]);
    check("  the rest hear that Merlin is busy, and not a byte of theirs was read", got.filter((x) => x === "busy").length === 24 - inside.length && files.every((f, i) => got[i] !== "busy" || f.seen.taken === 0), got.map((x) => (typeof x === "string" ? x : "in")));
    const third = await bodyOf(upload(24 * MB).req, "Renee", most);
    check("  a third member's file of 24 MB is let in", typeof third === "object" && third.body.length === 24 * MB);
    for (const x of [...got, third]) if (typeof x === "object") x.done(), x.done();
    check("  and all the room is back once they are read, given back once each", roomHeld() === 0, roomHeld());
    const small = await Promise.all(Array.from({ length: 30 }, (_, i) => bodyOf(upload(MB).req, ["Vera", "Marcus", "Renee"][i % 3], most)));
    check("thirty files of 1 MB from three members are all let in", small.every((x) => typeof x === "object"));
    for (const x of small) if (typeof x === "object") x.done();
    const big = upload(most + 1);
    check("a file that says it is too large is not read", (await bodyOf(big.req, "Vera", most)) === "big" && big.seen.taken === 0);
    check("  nor one that says nothing or something else past what it may be", (await bodyOf(upload(most + MB, { said: null }).req, "Vera", most)) === "big" && (await bodyOf(upload(3 * MB, { said: MB }).req, "Vera", most)) === "big" && roomHeld() === 0, roomHeld());
    const none = roomFor("Vera", ROOM_BYTES - 30 * MB)!;
    const quiet = upload(MB, { said: null });
    check("one that does not say how large it is takes the room of the largest", (await Promise.all([bodyOf(quiet.req, "Marcus", most), bodyOf(upload(6 * MB).req, "Renee", most)])).map((x) => (typeof x === "object" ? (x.done(), "in") : x)).join() === "in,busy");
    none();
    const stopped = upload(5 * MB, { stop: 2 * MB });
    check("a file that stops coming gives its room back", (await bodyOf(stopped.req, "Vera", most, { still: 200 })) === "gone" && roomHeld() === 0 && stopped.seen.left);

    const odd = Buffer.from(Array.from({ length: 300_001 }, (_, i) => i % 256));
    for (const said of [String(odd.length), null]) {
      const r = await bodyOf(new Request("https://post.example.com/", { method: "POST", body: odd, headers: said ? { "content-length": said } : {} }), "Vera", most);
      check(`a body ${said ? "with" : "without"} its size is the same byte for byte`, typeof r === "object" && r.body.equals(odd));
      if (typeof r === "object") r.done();
    }

    // Never still for long, and never done: four of them had all the room for minutes.
    const drip = () => {
      const seen = { left: false };
      const body = new ReadableStream<Uint8Array>({ pull: (c) => new Promise<void>((go) => setTimeout(() => (seen.left || c.enqueue(new Uint8Array(1)), go()), 20)), cancel: () => void (seen.left = true) }, { highWaterMark: 0 });
      return { seen, req: new Request("https://post.example.com/", { method: "POST", body, duplex: "half", headers: { "content-length": String(24 * MB) } } as RequestInit) };
    };
    const slow = Array.from({ length: 4 }, drip);
    const from = performance.now();
    const four = slow.map((x, i) => bodyOf(x.req, `mem_${i}`, most, { still: 500, whole: () => 700 }));
    check("four slow files hold the room, and a fifth hears that Merlin is busy", (await bodyOf(upload(24 * MB).req, "Vera", most)) === "busy");
    const ends = await Promise.all(four);
    const took = performance.now() - from;
    check("  each is stopped at its limit, though it never stood still, and the room is back", ends.every((x) => x === "gone") && slow.every((x) => x.seen.left) && took > 600 && took < 3_000 && roomHeld() === 0, [ends, took]);
    check("  the limit: a minute, and three seconds a MB", wholeMs(0) === 60_000 && wholeMs(25 * MB) === 135_000);
  }

  console.log("4. The same answers");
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

  console.log("5. The built app");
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
