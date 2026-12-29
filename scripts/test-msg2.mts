/**
 * The new Messages (RN_MSG2, owner, Dec 29, 2026), step 1, and the plain faults fixed for everyone.
 *
 *   npx tsx scripts/test-msg2.mts                                 the rules, in process
 *   npm run build && MSG2_PORT=7391 npx tsx scripts/test-msg2.mts  and the pages, in Chromium at 1920, 1440, 1280 and 390
 *
 *   Shared company   each reader is asked for: a Free member reads "Locked company", its industry and size, and no name anywhere
 *                    in the answer; nobody shares a company they can't name; the stored words, which emails read, name nothing
 *   People           "can introduce you to" and who fits come from seats the directory shows this member, never a hidden or
 *                    muted person, never a locked company
 *   Pods             only its members read it, share in it or read its side; leaving or closing an account treats a shared
 *                    company as it treats a message
 *   Names            a pod that named itself reads "Jordan's pod"; one a member named keeps its name
 *   Full             a pod keeps 5,000, says so before the first one goes, and a new word still counts as new at the limit
 *   Page             no paperclip, no mute, no helper line; the right pod opens; off is today's page
 *
 * Every company, person and token is made up (scripts/msg2World.mts).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { ID, TOK, WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import { LONG_NAME, M2, MAYA_TOKEN, SHARED, writeMsg2World } from "./msg2World.mts";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.MSG2_PORT ?? 0);
const NAME = "Larkfield Energy";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const refused = async (p: Promise<unknown>) => p.then(() => "", (e: Error) => e.message);

async function rules() {
  const dir = mkdtempSync(path.join(tmpdir(), "rn-msg2-"));
  writeMsg2World(dir);
  Object.assign(process.env, worldEnv(dir, "https://post.example.com"), { RN_POD_REACH: "1", RN_COMM3: "1", RN_MSG2: "1" });
  for (const k of WORLD_UNSET) delete process.env[k];
  const T = await import("../lib/table");
  const M = await import("../lib/messages");
  const P = await import("../lib/pods/index");
  const D = await import("../app/post/messages/m2/doors2");
  const L = await import("../app/post/messages/lines");
  const W = await import("../app/post/messages/m2/words");
  const { TALK_KEEP, TALK_TELL } = await import("../lib/pods/core");
  const { closeAccount } = await import("../lib/account");
  const act = (tok: string, a: object) => M.performMessage(tok, a as never).then((r) => ({ ok: true, error: "", ...r }), (e: Error) => ({ ok: false, error: e.message, conversation: undefined }));
  const list = async (tok: string) => (await M.listConversations(tok))!.conversations;
  const stored = async () => (await new Promise((r) => setTimeout(r, 900)), JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"))) as { pods: { list: { id: string; name: string; talk: { messages: { id: string; by: string; text: string; co?: string }[] } }[] }; conversations: { messages: { text: string; co?: string }[] }[] };
  const talkOf = async (id: string) => (await stored()).pods.list.find((p) => p.id === id)!.talk.messages;
  const pub = T.tableInternals.pubId;
  const north = (cs: Awaited<ReturnType<typeof list>>) => cs.find((c) => c.pod?.id === M2.north)!;

  console.log("\nA shared company, reader by reader");
  const mine = north(await list(TOK.LONG));
  const theirs = north(await list(TOK.FREE));
  const card = (c: typeof mine) => c.messages.find((m) => m.co)?.co;
  check("somebody who can see the company reads its name, industry and size", card(mine)?.name === NAME && !card(mine)?.locked && !!card(mine)?.industry && !!card(mine)?.size, card(mine));
  check("a Free member reads a locked company with its industry and size", card(theirs)?.name === "Locked company" && card(theirs)?.locked === true && !!card(theirs)?.industry && !!card(theirs)?.size, card(theirs));
  check("and its name is nowhere in what they are sent", !JSON.stringify(theirs).includes("Larkfield") && !JSON.stringify(await P.podView(TOK.FREE, M2.north)).includes("Larkfield") && !JSON.stringify(await P.podSide(TOK.FREE, M2.north)).includes("Larkfield"));
  check("their words for it name nothing either", theirs.messages.find((m) => m.co)?.text === "Shared a locked company.", theirs.messages.find((m) => m.co)?.text);
  const no = await act(TOK.FREE, { type: "message.send", conversationId: theirs.id, text: "", share: pub(SHARED), cid: "share-0001-aaaa" });
  check("nobody shares a company they can't name", !no.ok && /Unlock this company first/.test(no.error), no.error);
  const none = await act(TOK.LONG, { type: "message.send", conversationId: mine.id, text: "", share: "c_made_up_id", cid: "share-0002-aaaa" });
  check("a company that isn't on Merlin is refused", !none.ok && /isn't on Merlin/.test(none.error), none.error);
  const sent = await act(TOK.LONG, { type: "message.send", conversationId: mine.id, text: "", share: pub("c_cf3"), cid: "share-0003-aaaa" });
  const again = await act(TOK.LONG, { type: "message.send", conversationId: mine.id, text: "", share: pub("c_cf3"), cid: "share-0003-aaaa" });
  const kept = (await talkOf(M2.north)).filter((m) => m.co === "c_cf3");
  check("sharing sends one card, and a retry is the same card", sent.ok && again.ok && kept.length === 1, [sent.error, again.error, kept]);
  check("writing in a conversation marks it read", north(await list(TOK.LONG)).unread === 0);
  check("the stored words, which emails, Slack and drafts read, name no company", kept[0]?.text === "Shared a company.", kept[0]);
  const dana = (await list(TOK.LONG)).find((c) => c.id === "cvloopdana")!;
  const dm = await act(TOK.LONG, { type: "message.send", conversationId: dana.id, text: "", share: pub("c_cf3"), cid: "share-0004-aaaa" });
  const dmKept = (await stored()).conversations.flatMap((c) => c.messages).filter((m) => m.co);
  check("and one person's conversation is read by writing in it", (await list(TOK.LONG)).find((c) => c.id === "cvloopdana")!.unread === 0);
  const leah = (await list(TOK.LONG)).find((c) => c.id === "cvloopleah")!;
  await act(TOK.LONG, { type: "message.send", conversationId: leah.id, text: "Happy to.", cid: "reads-0001-aaaa" });
  check("one with a new message is read by answering it", leah.unread === 1 && (await list(TOK.LONG)).find((c) => c.id === "cvloopleah")!.unread === 0, leah.unread);
  check("the same between two people", dm.ok && dmKept.length === 1 && dmKept[0]!.text === "Shared a company.", [dm.error, dmKept]);

  console.log("\nWho reads a pod");
  check("somebody outside the pod is not given it, its side or a way to share in it", !(await list(TOK.CAL)).some((c) => c.pod?.id === M2.north) && !!(await refused(P.podSide(TOK.CAL, M2.north))) && !(await act(TOK.CAL, { type: "message.send", conversationId: mine.id, text: "", share: pub("c_cf3"), cid: "share-0005-aaaa" })).ok);
  const sideL = await P.podSide(TOK.LONG, M2.north);
  const sideM = await P.podSide(MAYA_TOKEN, M2.north);
  check("the panel has the board's newest and its count", sideL.board.length === 4 && sideL.total === 11 && sideL.on.length === 11, sideL);
  check("the invite link and who was invited are the leader's only", !!sideL.link && !("link" in sideM) && sideM.invited.length === 0, sideM);
  check("a mate's line on the panel names no Google contact as the reason", ![...sideL.board, ...sideM.board].some((b) => /google|email/i.test(b.line ?? "")), sideL.board);

  console.log("\nWhat a person opens, from seats alone");
  type Rec = import("../lib/tableTypes").FractionalRec;
  const rec = (o: Partial<Rec>): Rec => ({ id: "f1", name: "Dana Made", first: "Dana", memberId: "m1", onMerlin: true, title: "", functions: [], seats: [], ...o }) as unknown as Rec;
  const seats = (...xs: [string | undefined, boolean][]) => xs.map(([co, now]) => ({ ...(co ? { co } : {}), now })) as never;
  const me = rec({ id: "me", you: true, seats: seats(["both", false], ["gone", false]) } as never);
  const x = { targets: new Set(["t1", "both"]), hiring: new Set(["h1"]) };
  const d = rec({ seats: seats(["t1", false], ["h1", true], ["other", true], ["both", true], [undefined, true]) });
  check("their seats at the member's targets and at companies hiring now, those they hold now first", JSON.stringify(D.opensFor(d, me, x)) === JSON.stringify([{ co: "h1", now: true, tag: "hiring" }, { co: "t1", now: false, tag: "target" }]), D.opensFor(d, me, x));
  check("no company the member worked at, and none that is locked to them", !D.opensFor(d, me, x).some((o) => o.co === "both" || !o.co) && D.bothAt(d, me).join() === "both");
  check("nothing for somebody hidden, locked or muted", !D.opensFor(rec({ locked: true, seats: d.seats } as never), me, x).length && !D.opensFor(null, me, x).length && !D.opensFor(d, me, { ...x, muted: new Set(["m1"]) }).length && !D.fitsPod([d], { ...x, muted: new Set(["m1"]) }).length && !D.fitsPod([rec({ onMerlin: false, seats: d.seats } as never)], x).length);
  const fit = D.fitsPod([d], x)[0]!;
  check("a reason needs a company the member can be told", D.fitWords(fit, () => null) === null && /^(Works|Worked) at Acme Made, (your target|hiring now)$/.test(D.fitWords(fit, () => "Acme Made") ?? ""), D.fitWords(fit, () => "Acme Made"));

  console.log("\nNames, faces and groups");
  const cs = await list(TOK.LONG);
  const nameOf = (id: string) => cs.find((c) => c.pod?.id === id)?.with.name;
  check("a pod that named itself is short, one a member named keeps its name", nameOf(M2.auto) === "Jordan's pod" && nameOf(M2.north) === "Northgate pod" && (await stored()).pods.list.find((p) => p.id === M2.auto)!.name !== "Jordan's pod", [nameOf(M2.auto), nameOf(M2.north)]);
  const twelve = cs.find((c) => c.pod?.id === M2.dozen)!;
  check("a pod of 12 has 12 people, the member among them", twelve.pod!.people?.length === 12 && twelve.pod!.people.filter((p) => p.me).length === 1);
  const at = new Date().toISOString();
  const two = L.linesOf([{ id: "1", mine: false, who: "Sam", mate: "m1", at, text: "a" }, { id: "2", mine: false, who: "Sam", mate: "m2", at, text: "b" }] as never).filter((l) => !["day", "new", "card"].includes(l.is));
  check("two people with one first name are two groups", two.length === 2, two);

  console.log("\nWeb addresses");
  const links = (t: string) => W.bitsOf(t).filter((b) => b.href).map((b) => b.href);
  check("http and https become links, without the mark that ends the sentence", links("See https://a.example/x, or (http://b.example/y).").join("|") === "https://a.example/x|http://b.example/y", links("See https://a.example/x, or (http://b.example/y)."));
  const bad = ["javascript:alert(1)", "JaVaScRiPt://a.example/%0aalert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x", "file:///etc/passwd", "ftp://a.example", "//a.example", "https://", "https://name:word@a.example/", "blob:https:x", "<a href=x onclick=alert(1)>x</a>"];
  check("nothing else does, and no words are lost", bad.every((t) => !links(t).some((h) => !/^https?:/.test(h!)) && (t.startsWith("blob") || !links(t).length) && W.bitsOf(t).map((b) => b.text).join("") === t), bad.filter((t) => links(t).length));
  const trick = W.bitsOf(`https://a.example/"onmouseover="alert(1) and 'https://b.example/<img src=x onerror=alert(1)>`);
  check("a quote or a bracket ends an address", trick.filter((b) => b.href).map((b) => b.href).join("|") === "https://a.example/|https://b.example/", trick);

  console.log("\nThe filter");
  const F = await import("../app/post/messages/model");
  const tx = (pods: boolean) => ({ intros: new Map(), leads: new Map(), drafts: new Set<string>(), pods });
  const labels = (pods: boolean) => F.kindsShown(F.filterCounts(cs, tx(pods)), "all").map((f) => f.label);
  check("pods are under Pods, and today's page keeps its words", labels(true).includes("Pods") && !labels(true).includes("Teams") && labels(false).includes("Teams") && !labels(false).includes("Pods"), [labels(true), labels(false)]);

  console.log("\nA pod that is nearly full");
  const full = async () => (await list(TOK.LONG)).find((c) => c.pod?.id === M2.full)!;
  check("the limit is 5,000 and is said before the first message goes", TALK_KEEP === 5000 && TALK_TELL < TALK_KEEP && (await full()).pod!.keeps === true && !mine.pod!.keeps);
  let state = await talkOf(M2.full);
  const first = state[0]!.id;
  for (let i = 0; i < 52; i++) await act([TOK.LONG, MAYA_TOKEN, "tok-mem_loop_owen-01"][i % 3]!, { type: "message.send", conversationId: (await full()).id, text: `More ${i}`, cid: `full-${String(i).padStart(4, "0")}-aaaa` });
  state = await talkOf(M2.full);
  check("at the limit the oldest goes and the newest stays", state.length === TALK_KEEP && state[0]!.id !== first && state.at(-1)!.text === "More 51", [state.length, state.at(-1)]);

  console.log("\nTaking back, leaving, closing");
  const shared = (await talkOf(M2.north)).find((m) => m.co === "c_cf3")!;
  check("only the one who shared a company takes it back", !!(await refused(P.podAct(MAYA_TOKEN, { op: "unsend", pod: M2.north, id: shared.id } as never))) && !(await refused(P.podAct(TOK.LONG, { op: "unsend", pod: M2.north, id: shared.id } as never))) && !(await talkOf(M2.north)).some((m) => m.id === shared.id));
  // The same person's words and card, before and after: whatever happens to one happens to the other.
  const own = async (id: string) => (await talkOf(M2.north)).filter((m) => m.by === id).map((m) => (m.co ? "card" : "words"));
  await P.podAct("tok-mem_loop_owen-01", { op: "leave", pod: M2.north } as never);
  const left = await own("mem_loop_owen");
  check("someone who leaves: their card stays or goes with their words", left.includes("card") === left.includes("words"), left);
  check("and they are not given the pod anymore", !(await list("tok-mem_loop_owen-01")).some((c) => c.pod?.id === M2.north));
  await act(TOK.LONG, { type: "message.send", conversationId: mine.id, text: "", share: pub("c_cf4"), cid: "share-0006-aaaa" });
  await closeAccount(MAYA_TOKEN).catch((e: Error) => console.log("     close:", e.message));
  const s2 = north(await list(TOK.LONG));
  check("someone who closed their account is not named in the pod", !s2.pod!.people!.some((p) => p.name.startsWith("Maya")) && !s2.messages.some((m) => m.who?.startsWith("Maya")), s2.pod!.people);

  console.log("\nOff");
  delete process.env.RN_MSG2;
  const off = JSON.stringify(await list(TOK.LONG));
  const offNorth = north(JSON.parse(off));
  check("off: no people, no card, no short name, and a shared company in words", !/"people"|"co":|"lead":true/.test(off) && offNorth.messages.some((m) => m.text === "Shared Harborline Data.") && !off.includes("Jordan's pod"), offNorth.messages.map((m) => m.text));
  const said = await act(TOK.LONG, { type: "message.send", conversationId: mine.id, text: "", share: pub("c_cf3"), cid: "share-0007-aaaa" });
  check("off: nothing can be shared", !said.ok, said);
  rmSync(dir, { recursive: true, force: true });
}

async function pages() {
  console.log("\nThe pages");
  const require = createRequire(import.meta.url);
  const pw = (() => {
    try {
      return require("playwright");
    } catch {}
    try {
      return require(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
    } catch {
      return null;
    }
  })();
  if (!pw) return void console.log("SKIP the pages in Chromium: Playwright is not installed");
  const BASE = `http://localhost:${PORT}`;
  const dir = mkdtempSync(path.join(tmpdir(), "rn-msg2p-"));
  writeMsg2World(dir);
  let server: ChildProcess | null = null;
  const stop = async () => {
    if (!server || server.exitCode !== null) return;
    const gone = new Promise((r) => server!.once("exit", r));
    server.kill("SIGTERM");
    await gone;
  };
  const start = async (on: boolean) => {
    await stop();
    const env: Record<string, string | undefined> = { ...process.env, ...worldEnv(dir, BASE), RN_POD_REACH: "1" };
    for (const k of WORLD_UNSET) delete env[k];
    Object.assign(env, { RN_COMM3: "1", RN_MSG2: on ? "1" : "" });
    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env: env as NodeJS.ProcessEnv, stdio: ["ignore", "inherit", "inherit"] });
    for (let i = 0; i < 120; i++) {
      try {
        if ((await fetch(`${BASE}/api/health`)).ok) return;
      } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error("the server did not start");
  };
  await start(true);
  const browser = await pw.chromium.launch();
  try {
    const errors: string[] = [];
    const open = async (width: number, height: number, token = TOK.LONG, phone = false) => {
      const ctx = await browser.newContext({ viewport: { width, height }, permissions: ["clipboard-read", "clipboard-write"], ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      await ctx.addCookies([{ name: "rn_table", value: token, url: BASE }]);
      await ctx.addInitScript("window.__name = (f) => f;");
      const p = await ctx.newPage();
      p.on("pageerror", (e: Error) => errors.push(e.message));
      return { ctx, p, go: async (q: string, ready: string) => (await p.goto(`${BASE}/${q}`, { waitUntil: "load" }), await p.locator(ready).first().waitFor({ timeout: 30_000 })) };
    };
    type Page = Awaited<ReturnType<typeof open>>["p"];
    const row = (p: Page, name: string) => p.locator("[data-conv]", { hasText: name }).first();
    const wide = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

    const w = await open(1440, 900);
    const p = w.p;
    await w.go("?p=messages", ".m2-ws [data-conv]");
    const text = () => p.locator(".m2-ws").innerText() as Promise<string>;
    check("pods, people and past conversations are apart, past ones closed", (await p.locator(".m2-secn").allInnerTexts()).map((t: string) => t.trim().split("\n")[0]).join("|") === "Pods|People|Past conversations" && !/former member/i.test(await p.locator(".m2-rows").innerText()), await p.locator(".m2-secn").allInnerTexts());
    await p.locator(".m2-secn.past").click();
    check("and open on a tap", /former member/i.test(await p.locator(".m2-rows").innerText()));
    await row(p, "Northgate pod").click();
    await p.locator(".m2-th h2", { hasText: "Northgate pod" }).waitFor();
    await p.locator("#m2-board").waitFor();
    check("New stands over the first unread, and everybody is on the left", (await p.locator(".ms2-newline").count()) === 1 && (await p.locator(".m2-g > .m2-av").count()) > 3);
    check("the panel has the board and the five people", /See all 11/.test(await p.locator(".m2-side").innerText()) && /5 people/.test(await p.locator(".m2-side").innerText()));
    check("the name of the pod is whole beside its buttons", await p.locator(".m2-who h2").evaluate((e: HTMLElement) => e.scrollWidth <= e.clientWidth + 1));
    check("no paperclip, no mute, no file row, no helper line", (await p.locator(".m2 input[type=file]").count()) === 0 && !/attach|mute|\.pdf|Enter sends|Everyone in the pod reads/i.test((await text()) + (await p.locator(".m2").innerHTML()).replace(/data-[a-z-]+/g, "")));
    const url = p.locator(".m2-url").first();
    const link = await url.evaluate((e: HTMLAnchorElement) => ({ one: e.getBoundingClientRect().height < 30, cut: e.scrollWidth > e.clientWidth, whole: e.title === e.href, to: e.target, rel: e.rel, ref: e.referrerPolicy }));
    check("a long web address is one line, whole on hover, in a new tab with no referrer", link.one && link.cut && link.whole && link.to === "_blank" && /noopener/.test(link.rel) && /noreferrer/.test(link.rel) && link.ref === "no-referrer", link);
    // A word typed stays while a company is shared.
    const box = p.locator(".m2-bx textarea");
    await box.fill("One more thing");
    await p.locator("[data-share-co]").click();
    await p.keyboard.type("millb");
    await p.locator(".m2-pop [role=option]").first().waitFor();
    check("the sharer finds a company by the start of its name", /Millbrook AI/.test(await p.locator(".m2-pop").innerText()));
    await p.keyboard.press("Enter");
    await p.locator(".m2-cc", { hasText: "Millbrook AI" }).waitFor();
    check("one key sends the card, and the typed words stay", (await box.inputValue()) === "One more thing" && (await p.locator(".m2-pop").count()) === 0);
    const cc = p.locator(".m2-cc", { hasText: NAME });
    await cc.getByRole("button", { name: "Add to board" }).click();
    await cc.getByText("On the board").waitFor({ timeout: 10_000 });
    await p.waitForTimeout(1500);
    const st = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
    check("Add to board puts it on this pod's board", st.pods.list.find((x: { id: string }) => x.id === M2.north).board.cards.some((c: { companyId: string }) => c.companyId === SHARED));
    await p.getByRole("button", { name: "Open the board" }).click();
    await p.waitForFunction(() => /pod=pod_north/.test(location.search) && /pv=board/.test(location.search), null, { timeout: 10_000 }).catch(() => {});
    check("Open the board opens this pod's board", /pod=pod_north/.test(p.url()) && /pv=board/.test(p.url()), p.url());

    console.log("\nOne person, and a pod of one");
    await w.go("?p=messages", ".m2-ws [data-conv]");
    await row(p, "Dana Whitmade").click();
    await p.locator("#m2-opens").waitFor();
    check("what Dana opens, and where both worked", /Dana can introduce you to\s+[\s\S]*Your target/.test(await p.locator(".m2-side").innerText()) && /You both worked at[\s\S]*Birchwell Software/.test(await p.locator(".m2-side").innerText()), await p.locator(".m2-side").innerText());
    await row(p, "Jordan's pod").click();
    await p.locator("[data-solo] .m2-solo-c").waitFor();
    check("a pod of one offers people who fit, with the reason", /Add your first pod-mate\./.test(await p.locator("[data-solo]").innerText()) && /your target|hiring now|Same kind of clients/.test(await p.locator(".m2-solo-c").innerText()));
    await p.locator(".m2-solo-c .m2-btn").click();
    await p.locator(".m2-solo-c .m2-btn", { hasText: "Invited" }).waitFor({ timeout: 10_000 });
    await p.getByRole("button", { name: "Copy invite link" }).click();
    await p.waitForTimeout(800);
    check("the invite goes on the tap, and the link copies", new RegExp(`join=${M2.auto}&link=`).test(await p.evaluate(() => navigator.clipboard.readText())));

    console.log("\nFind, filters, 12 people, 500 messages");
    await p.keyboard.press("Control+k");
    await p.locator(".m2-qs input").fill("alder");
    await p.locator(".m2-qs [role=option]").first().waitFor();
    check("Find finds a company and marks what was typed", (await p.locator(".m2-qs mark").count()) > 0 && /Companies/.test(await p.locator(".m2-qs").innerText()));
    await p.keyboard.press("Escape");
    await p.locator(".m2-filter > button").click();
    check("every kind the member has is behind the filter, with its count", /All/.test(await p.locator(".m2-menu").innerText()) && /Unread/.test(await p.locator(".m2-menu").innerText()));
    await p.keyboard.press("Escape");
    await row(p, "Lakeside operators").click();
    await p.locator(".m2-th h2", { hasText: "Lakeside" }).waitFor();
    check("12 people, long names cut and nothing wider than the page", /12 people/.test(await p.locator(".m2-side").innerText()) && (await p.locator(".m2-side").innerText()).includes(LONG_NAME) && (await wide(p)));
    const n0 = await p.locator(".m2-m").count();
    for (let i = 0; i < 6; i++) {
      await p.locator(".m2-sc").evaluate((e: HTMLElement) => (e.scrollTop = 0));
      await p.waitForTimeout(700);
    }
    check("scrolling up brings earlier messages in", (await p.locator(".m2-m").count()) > n0 + 100, [n0, await p.locator(".m2-m").count()]);
    await row(p, "Full pod").click();
    await p.locator(".m2-keeps").waitFor();
    check("a nearly full pod says that its oldest go", /The oldest messages go when this pod is full\./.test(await p.locator(".m2-keeps").innerText()));
    await w.ctx.close();

    const free = await open(1440, 900, TOK.FREE);
    await free.go("?p=messages", ".m2-ws [data-conv]");
    await row(free.p, "Northgate pod").click();
    await free.p.locator(".m2-cc").first().waitFor();
    check("a Free member sees a locked company and Unlock company", /Locked company/.test(await free.p.locator(".m2-cc").first().innerText()) && (await free.p.locator(".m2-cc").first().getByRole("button", { name: "Unlock company" }).count()) === 1 && !(await free.p.content()).includes("Larkfield"), await free.p.locator(".m2-cc").first().innerText());
    await free.ctx.close();

    console.log("\nPhone, and other widths");
    const f = await open(390, 844, TOK.LONG, true);
    await f.go("?p=messages", ".m2-phone [data-conv]");
    check("phone: the list fits", await wide(f.p));
    await row(f.p, "Lakeside operators").click();
    await f.p.locator(".ms2-layer .m2-bx").waitFor();
    const small = await f.p.locator(".ms2-layer button:visible").evaluateAll((xs: HTMLElement[]) => xs.filter((x) => { const r = x.getBoundingClientRect(); return getComputedStyle(x.closest(".m2-hv") ?? x).opacity !== "0" && r.height > 0 && r.height < 43.5; }).map((x) => x.outerHTML.slice(0, 120)));
    check("phone: every button in a conversation is 44 high", small.length === 0, small);
    check("phone: nothing is wider than the screen", await f.p.locator(".ms2-layer").evaluate((e: HTMLElement) => e.scrollWidth <= window.innerWidth + 1));
    // A finger held on a message shows what can be done with it.
    const one = f.p.locator(".ms2-layer .m2-m").last();
    await one.dispatchEvent("touchstart");
    await f.p.waitForTimeout(700);
    await one.dispatchEvent("touchend");
    check("phone: holding a message shows Copy", (await one.locator(".m2-hv").evaluate((e: HTMLElement) => getComputedStyle(e).opacity)) === "1" && (await one.getByRole("button", { name: "Copy" }).count()) === 1);
    await f.ctx.route("**/api/**", (r: { request: () => { method: () => string }; abort: () => void; continue: () => void }) => (r.request().method() === "POST" ? r.abort() : r.continue()));
    await f.p.locator(".ms2-layer .m2-bx textarea").fill("This one will not go");
    await f.p.locator(".ms2-layer .m2-bx .m2-btn").click();
    await f.p.locator(".m2-notsent").waitFor({ timeout: 40_000 });
    check("a message that did not go says so, with Try again and Delete", /Not sent\./.test(await f.p.locator(".m2-notsent").innerText()) && (await f.p.locator(".m2-notsent button").count()) === 2);
    if (process.env.MSG2_SHOT) await f.p.screenshot({ path: process.env.MSG2_SHOT });
    await f.ctx.unroute("**/api/**");
    await f.p.locator(".m2-notsent").getByRole("button", { name: "Try again" }).click();
    await f.p.locator(".m2-notsent").waitFor({ state: "detached", timeout: 15_000 });
    check("and goes on Try again", /This one will not go/.test(await f.p.locator(".ms2-layer .m2-sc").innerText()));
    await f.p.locator(".m2-stk").click();
    await f.p.locator(".m2-sheet").waitFor();
    check("phone: the count opens the board and the people", /12 people/.test(await f.p.locator(".m2-sheet").innerText()));
    await f.p.locator(".m2-sheet").getByRole("button", { name: "Pod settings" }).click();
    await f.p.waitForFunction(() => /pv=settings/.test(location.search), null, { timeout: 10_000 }).catch(() => {});
    check("phone: Pod settings is at its foot, and opens this pod's", /pod=pod_dozen/.test(f.p.url()) && /pv=settings/.test(f.p.url()), f.p.url());
    await f.ctx.close();
    for (const [W, H] of [[1920, 1080], [1280, 800], [1024, 768]] as const) {
      const v = await open(W, H);
      await v.go("?p=messages", ".m2-ws [data-conv]");
      await row(v.p, "Northgate pod").click();
      await v.p.locator(".m2-bx").waitFor();
      check(`${W}: the panel ${W >= 1400 ? "stands beside" : "waits for a tap"}, and the page fits`, (await v.p.locator(".m2-side").count()) === (W >= 1400 ? 1 : 0) && (await wide(v.p)));
      await v.ctx.close();
    }
    check("no page error", errors.length === 0, errors);

    console.log("\nOff: today's page, with the faults fixed");
    await start(false);
    for (const W of [1440, 1920]) {
      const o = await open(W, 900);
      await o.go("?p=messages", ".ms2-hint");
      check(`off at ${W}: none of the new page`, (await o.p.locator(".m2").count()) === 0 && (await o.p.locator(".ms2-hint").count()) === 1);
      await o.p.getByText("Dana Whitmade").first().click();
      await o.p.locator(".ms2-context").waitFor();
      const mid = await o.p.evaluate(() => {
        const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        const [c, i, d] = [r(".ms2-context"), r(".ms2-sc-in"), r(".ms2-day")];
        return { off: Math.abs(c.x + c.width / 2 - (i.x + i.width / 2)), gap: d.y - (c.y + c.height) };
      });
      check(`off at ${W}: the first line is centred, with room before the day`, mid.off < 1.5 && mid.gap >= 16, mid);
      await o.p.getByText("Harborline Four").first().click();
      await o.p.locator(".ms2-th h2", { hasText: "Harborline Four" }).waitFor();
      await o.p.getByRole("button", { name: "Open the pod" }).click();
      await o.p.waitForFunction(() => /pod=/.test(location.search), null, { timeout: 10_000 }).catch(() => {});
      check(`off at ${W}: Open the pod opens that pod`, /pod=pod_four/.test(o.p.url()), o.p.url());
      await o.ctx.close();
    }
  } finally {
    await browser.close();
    await stop();
    rmSync(dir, { recursive: true, force: true });
  }
}

await rules();
if (PORT) await pages();
else console.log("SKIP the pages: MSG2_PORT is not set");
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
