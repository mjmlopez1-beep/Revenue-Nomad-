/**
 * The new Messages (RN_MSG2, owner, Dec 29, 2026), step 1, and the plain faults fixed for everyone. Step 2: reactions, replies, names and words.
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
 *   Reactions        one of six, by somebody in the conversation, on a message they can see; nothing is unread, nobody is told,
 *                    and nothing goes to email, Slack or the connector
 *   Replies          stand under the first message; the bell and the count treat them as messages
 *   Names            only people in the pod; one line in the bell, never for a stranger, somebody blocked or a retry
 *   Find             only what the member reads, as they read it; a locked company's name finds nothing
 *   Closing          what somebody reacted, wrote and was named in goes with their messages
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
  const { closeAccount, purgeDue } = await import("../lib/account");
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

  console.log("\nReplies");
  const say2 = (tok: string, conv: string, text: string, cid: string, o: object = {}) => act(tok, { type: "message.send", conversationId: conv, text, cid, ...o });
  const at0 = north(await list(TOK.LONG));
  const one = (c: typeof mine | undefined, id: string) => c?.messages.find((m) => m.id === id);
  const ans = await say2(TOK.LONG, mine.id, "Then I'll write to them.", "reply-0001-aaaa", { re: "n2" });
  const deep = await say2(MAYA_TOKEN, mine.id, "Good luck.", "reply-0002-aaaa", { re: "r3" });
  const read = await M.readReplies(TOK.LONG, mine.id, "n2");
  check("an answer to an answer stands under the first message", ans.ok && deep.ok && !!read && read !== "gone" && read.messages.length === 6 && read.messages.slice(1).every((m) => m.re === "n2") && read.messages.at(-1)!.text === "Good luck.", read);
  check("the first message says how many, from whom and when", one(at0, "n2")?.th?.n === 3 && one(at0, "n2")!.th!.by.length === 2 && !!one(at0, "n2")!.th!.at, one(at0, "n2"));
  check("an answer to a message that isn't there is refused", !(await say2(TOK.LONG, mine.id, "Hm", "reply-0003-aaaa", { re: "zz" })).ok);
  check("somebody outside reads none of it", (await M.readReplies(TOK.CAL, mine.id, "n2")) === "gone");
  check("a reply is unread for the others, as any message is", (north(await list(TOK.FREE)).unread ?? 0) >= 2);
  const dq = (await list(TOK.LONG)).find((c) => c.id === "cvloopdana")!;
  const dr = await say2(TOK.LONG, dq.id, "About that one.", "reply-0004-aaaa", { re: dq.messages[0]!.id });
  check("the same between two people", dr.ok && dr.conversation!.messages.at(-1)!.re === dq.messages[0]!.id, dr.error);

  console.log("\nReactions");
  const raw = async () => JSON.parse(JSON.stringify(await stored())) as unknown as { inbox?: Record<string, { kind: string; line: string; id: string }[]>; pods: { list: { id: string; updatedAt?: string; talk: { readAt: object; messages: { id: string; rx?: Record<string, string[]>; men?: { id: string; w: string }[] }[] } }[] }; outbox?: unknown[] };
  const before = await raw();
  const rx = (tok: string, id: string, e: string, on = true, conv = mine.id) => act(tok, { type: "message.react", conversationId: conv, messageId: id, e, on }) as Promise<{ ok: boolean; error: string; rx?: { e: string; n: number; mine?: true; who: string[] }[] }>;
  const r1 = await rx(TOK.LONG, "n6", "👏");
  await rx(TOK.LONG, "n6", "👏");
  const r2 = await rx(MAYA_TOKEN, "n6", "👏");
  check("one person counts once, and each reader sees who", r1.ok && r2.rx?.[0]?.n === 2 && r2.rx[0].mine === true && r2.rx[0].who.includes("You") && one(north(await list(TOK.LONG)), "n6")?.rx?.[0]?.n === 2, r2);
  const mid = await raw();
  const bare = (x: typeof before) => JSON.stringify({ ...x, pods: x.pods.list.map((p) => ({ ...p, talk: { ...p.talk, messages: p.talk.messages.map((m) => ({ ...m, rx: null })) } })) });
  check("a reaction changes nothing else that is stored: no bell, no email, nothing unread, no new order", bare(before) === bare(mid));
  check("taking it back leaves the other's", (await rx(MAYA_TOKEN, "n6", "👏", false)).rx?.[0]?.n === 1 && (await rx(TOK.LONG, "n6", "👏", false)).rx?.length === 0 && !(await raw()).pods.list.find((p) => p.id === M2.north)!.talk.messages.find((m) => m.id === "n6")!.rx);
  check("only the six, only on a message that is there, only by somebody in it", !(await rx(TOK.LONG, "n6", "💣")).ok && !(await rx(TOK.LONG, "n6", "__proto__")).ok && !(await rx(TOK.LONG, "zz", "👍")).ok && !(await rx(TOK.CAL, "n6", "👍")).ok && !(await rx(TOK.CAL, dq.messages[0]!.id, "👍", true, dq.id)).ok);
  check("and between two people", (await rx(TOK.LONG, dq.messages[0]!.id, "✅", true, dq.id)).rx?.[0]?.n === 1);

  console.log("\nNames");
  const { inboxFor } = await import("../lib/inbox");
  const bell = async (tok: string) => (await inboxFor(tok))!.items.filter((x) => x.kind === "mention");
  const men0 = (await bell(TOK.FREE)).length;
  const freeName = north(await list(TOK.LONG)).pod!.people!.find((x) => pub(ID.FREE) === x.id)!.name;
  const w0 = `@${freeName.split(" ")[0]}`;
  const named = await say2(TOK.LONG, mine.id, `${w0} could you look?`, "names-0001-aaaa", { re: "n6" });
  await say2(TOK.LONG, mine.id, `${w0} could you look?`, "names-0001-aaaa", { re: "n6" });
  const heard = await bell(TOK.FREE);
  check("whoever is named hears it once in the bell, with who and where", named.ok && men0 === 0 && heard.length === 1 && heard[0]!.line === "Jordan mentioned you in Northgate pod" && heard[0]!.conversation === mine.id && !!heard[0]!.message && heard[0]!.message.re === "n6" && !heard[0]!.read, heard);
  check("the words stored for the bell name nobody", (await raw()).inbox![ID.FREE]!.filter((x) => x.kind === "mention").every((x) => x.line === "You were mentioned in a pod"));
  check("the message shows it to them", one(north(await list(TOK.FREE)), heard[0]!.message!.id)?.men?.some((x) => x.w === w0 && x.me) === true);
  await say2(TOK.LONG, mine.id, `And ${w0}, one more.`, "names-0002-aaaa");
  check("one line a pod: the newest", (await bell(TOK.FREE)).length === 1);
  await say2(TOK.LONG, mine.id, "@Theo @Nobody mail me at x@Maya.example", "names-0003-aaaa");
  check("a name that isn't in the pod, or an address, names nobody", !(await bell("tok-mem_loop_theo-01")).length && !(await bell(MAYA_TOKEN)).length && !one(north(await list(TOK.LONG)), (await talkOf(M2.north)).at(-1)!.id)?.men);
  await act(TOK.FREE, { type: "message.read", conversationId: mine.id });
  check("read in the pod is read in the bell", (await bell(TOK.FREE)).every((x) => x.read), await bell(TOK.FREE));
  const kinds = /const CHANGE_KINDS[^\n]*= (\{[^\n]*\});/.exec(readFileSync(path.join(ROOT, "lib/mcp/jobs.ts"), "utf8"))?.[1];
  check("the connector is not told", !!kinds && !kinds.includes("mention"), kinds);

  console.log("\nFind");
  const find = async (tok: string, q: string) => ((await act(tok, { type: "message.find", q })) as unknown as { said?: { conv: string; id: string; re?: string; who: string; pod?: string; text: string }[] }).said ?? [];
  const f1 = await find(TOK.LONG, "how SOON");
  check("Find reads what was said, and says which message it answers", f1.length === 1 && f1[0]!.id === "r2" && f1[0]!.re === "n2" && f1[0]!.pod === "Northgate pod" && /How soon/.test(f1[0]!.text), f1);
  check("inside a word too, and one letter finds nothing", (await find(TOK.LONG, "ricin")).length > 0 && !(await find(TOK.LONG, "a")).length);
  check("only in what the member is in", !(await find(TOK.CAL, "how soon")).length && !(await find(TOK.LONG, "how sooner")).length);
  check("a company's name finds it for who can see it, and nothing for who can't", (await find(TOK.LONG, "Larkfield")).length === 1 && !(await find(TOK.FREE, "Larkfield")).length && !JSON.stringify(await find(TOK.FREE, "locked comp")).includes("Larkfield"), await find(TOK.LONG, "Larkfield"));
  const t0 = Date.now();
  const lots = await find(TOK.LONG, "COO");
  check("the newest 20 of thousands, quickly", lots.length === 20 && Date.now() - t0 < 1500, [lots.length, Date.now() - t0]);

  console.log("\nBlocked");
  const T2 = T.tableInternals;
  await T2.mutate((s) => void ((s.blocks ??= {})[ID.FREE] = [ID.LONG]));
  const gone0 = (await bell(TOK.FREE)).length;
  await say2(TOK.LONG, mine.id, `${w0} are you there?`, "names-0004-aaaa");
  const bf = north(await list(TOK.FREE));
  check("nobody is named to, found by or seen reacting for somebody who blocked them", gone0 === 0 && !(await bell(TOK.FREE)).length && !(await find(TOK.FREE, "are you there")).length && !JSON.stringify(bf?.messages.map((m) => m.rx) ?? []).includes("Jordan"), [gone0, bf?.messages.map((m) => m.rx)]);
  await T2.mutate((s) => void delete s.blocks![ID.FREE]);

  console.log("\nLive");
  const Live = await import("../lib/chatLive");
  process.env.RN_CHAT_LIVE = "1";
  const told: { id: string; kind: string; back?: number }[] = [];
  const shut = Live.openLine(ID.LONG, { token: "t", send: (e) => void told.push(e), close: () => {} })!;
  const len = (await talkOf(M2.north)).length;
  const place = (await talkOf(M2.north)).findIndex((m) => m.id === "n6");
  await rx(TOK.FREE, "n6", "👀");
  await stored();
  check("a reaction is told once, as how far back it is, and as nothing new", told.length === 1 && told[0]!.kind === "state" && told[0]!.back === len - place && !JSON.stringify(told).includes("👀"), told);
  shut();
  delete process.env.RN_CHAT_LIVE;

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

  const site = (t: string) => W.bitsOf(t).find((b) => b.href)?.site;
  check("a lookalike address shows the site the browser opens", site("https://g\u043e\u043egle.example/login") === "xn--ggle-55da.example" && site("http://0x7f.1/") === "127.0.0.1" && site("https://good.example\u3002evil.example/") === "good.example.evil.example", [site("https://g\u043e\u043egle.example/login"), site("http://0x7f.1/"), site("https://good.example\u3002evil.example/")]);
  check("so does one whose real end is out of sight, and an ordinary one shows nothing more", site(`https://accounts.good.example.${"a".repeat(50)}.evil.example/`)!.endsWith(".evil.example") && ![ "https://a.example/x?y=1", "HTTP://A.Example:8080/x", "https://www.good.example"].some(site));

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
  await purgeDue(Date.now() + 400 * 86_400_000);
  const after = (await raw()).pods.list.find((p) => p.id === M2.north)!.talk.messages;
  check("and their reactions, replies and names are gone with their messages", !JSON.stringify(after).includes("mem_loop_maya"), after.filter((m) => JSON.stringify(m).includes("mem_loop_maya")));
  check("someone who closed their account is not named in the pod", !s2.pod!.people!.some((p) => p.name.startsWith("Maya")) && !s2.messages.some((m) => m.who?.startsWith("Maya")), s2.pod!.people);

  console.log("\nOff");
  delete process.env.RN_MSG2;
  const off = JSON.stringify(await list(TOK.LONG));
  const offNorth = north(JSON.parse(off));
  check("off: no people, no card, no short name, and a shared company in words", !/"people"|"co":|"lead":true/.test(off) && offNorth.messages.some((m) => m.text === "Shared Harborline Data.") && !off.includes("Jordan's pod"), offNorth.messages.map((m) => m.text));
  const said = await act(TOK.LONG, { type: "message.send", conversationId: mine.id, text: "", share: pub("c_cf3"), cid: "share-0007-aaaa" });
  check("off: nothing can be shared", !said.ok, said);
  check("off: no reaction, no Find, no line in the bell, and no reply apart", !(await rx(TOK.LONG, "n6", "👍")).ok && !(await find(TOK.LONG, "how soon")).length && !(await bell(TOK.LONG)).length && !/"(rx|th|men|re)":/.test(off));
  const plain = await say2(TOK.LONG, mine.id, `${w0} hello`, "off-00001-aaaa", { re: "n6" });
  const last = (await raw()).pods.list.find((p) => p.id === M2.north)!.talk.messages.at(-1)! as object;
  check("off: a message is stored as it is today", plain.ok && !("re" in last) && !("men" in last), last);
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
    check("replies the member has not seen are marked on their message", (await p.locator("[data-th=n6] i").count()) === 1 && (await p.locator("[data-th=n2] i").count()) === 0);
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

    console.log("\nReplies, reactions, names and Find");
    const t = await open(1440, 900);
    const q = t.p;
    await t.go("?p=messages", ".m2-ws [data-conv]");
    await row(q, "Northgate pod").click();
    await q.locator('[data-mid="n9"]').waitFor();
    check("a name stands out, and a reply is not among the others", (await q.locator('[data-mid="n9"] .m2-at').innerText()) === "@Jordan" && (await q.locator(".m2-sc [data-mid=r4]").count()) === 0);
    check("a message with replies says how many", /2 replies/.test(await q.locator("[data-th=n6]").innerText()));
    await q.locator('[data-mid="n9"]').hover();
    // From the end of the words straight up to the bar, over the name line, a little at a time.
    const from = (await q.locator('[data-mid="n9"]').boundingBox())!;
    const bar = (await q.locator('[data-mid="n9"] .m2-hv').boundingBox())!;
    await q.mouse.move(bar.x - 60, from.y + 14);
    await q.mouse.move(bar.x + 14, bar.y + 14, { steps: 25 });
    check("the bar stays while the mouse goes to it", (await q.locator('[data-mid="n9"] .m2-hv').evaluate((e: HTMLElement) => getComputedStyle(e).opacity)) === "1");
    await q.locator('[data-mid="n9"] .m2-hv').getByRole("button", { name: "Thumbs up" }).click();
    await q.locator('[data-mid="n9"] .m2-rx button[aria-pressed="true"]', { hasText: "3" }).waitFor({ timeout: 5_000 });
    await q.locator('[data-mid="n9"] .m2-hv').getByRole("button", { name: "React" }).click();
    check("six reactions to pick from", (await q.locator(".m2-emo button").count()) === 6);
    await q.locator(".m2-emo").getByRole("menuitemcheckbox", { name: "Celebrate" }).click();
    await q.locator('[data-mid="n9"] .m2-rx button', { hasText: "🎉" }).waitFor({ timeout: 5_000 });
    await q.locator('[data-mid="n9"] .m2-rx button', { hasText: "🎉" }).click();
    await q.locator('[data-mid="n9"] .m2-rx button', { hasText: "🎉" }).waitFor({ state: "detached", timeout: 5_000 });
    check("a tap on it again takes it back", (await q.locator('[data-mid="n9"] .m2-rx button').count()) === 1);
    await q.locator("[data-th=n6]").click();
    const side = q.locator(".m2-re");
    await side.locator("[data-mid=r5]").waitFor();
    check("the replies stand beside the conversation, in the panel's place", (await q.locator(".m2-side").count()) === 0 && /2 replies/.test(await side.innerText()) && (await q.locator("[data-th=n6] i").count()) === 0 && (await wide(q)));
    check("its box has no paperclip, no Draft it and no Share", !/draft|share/i.test(await side.locator(".m2-cp").innerText()));
    await side.locator("textarea").pressSequentially("Monday it is, @na");
    await side.locator(".m2-names [role=option]").first().waitFor();
    check("typing @ offers who is in the pod", (await side.locator(".m2-names [role=option]").count()) === 1);
    await q.keyboard.press("Enter");
    check("one key puts the name in", (await side.locator("textarea").inputValue()) === "Monday it is, @Nadia ", await side.locator("textarea").inputValue());
    await q.keyboard.press("Enter");
    await side.locator(".m2-at", { hasText: "@Nadia" }).waitFor({ timeout: 10_000 });
    await q.locator("[data-th=n6]", { hasText: "3 replies" }).waitFor({ timeout: 10_000 });
    check("a reply is counted under the first message, and is not in the conversation", !/Monday it is/.test(await q.locator(".m2-th").innerText()));
    await side.getByRole("button", { name: "Close replies" }).click();
    await q.locator(".m2-side").waitFor();
    await q.locator(".m2-th .m2-bx").getByRole("button", { name: "Name someone" }).click();
    const four = q.locator(".m2-names [role=option]");
    const words = q.locator(".m2-th .m2-bx textarea");
    const offered = (n: number) => q.waitForFunction((k: number) => document.querySelectorAll(".m2-names [role=option]").length === k, n, { timeout: 10_000 }).then(() => true, () => false);
    check("the @ button offers the other four", await offered(4), await four.count());
    await q.keyboard.press("Escape");
    check("Escape closes only the names", (await offered(0)) && (await words.inputValue()) === "@" && (await q.locator(".m2-side").count()) === 1);
    // A key right behind the tap, before the page has drawn again, on a slow machine.
    const cdp = await t.ctx.newCDPSession(q);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    const spot = (await q.locator(".m2-th .m2-bx").getByRole("button", { name: "Name someone" }).boundingBox())!;
    const mouse = (type: string) => cdp.send("Input.dispatchMouseEvent", { type, x: spot.x + spot.width / 2, y: spot.y + spot.height / 2, button: "left", clickCount: 1 } as never);
    const press = (key: string, code: number, text?: string) => cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key, windowsVirtualKeyCode: code, ...(text ? { text } : {}) } as never);
    const two = () => q.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    await words.fill("");
    await Promise.all([mouse("mousePressed"), mouse("mouseReleased"), press("Escape", 27)]);
    await two();
    check("an Escape right behind the tap closes the names too", (await offered(0)) && (await words.inputValue()) === "@", [await four.count(), await words.inputValue()]);
    await words.fill("");
    await Promise.all([mouse("mousePressed"), mouse("mouseReleased"), press("n", 78, "n"), press("a", 65, "a")]);
    await two();
    check("letters right behind the tap land after the @", (await offered(1)) && (await words.inputValue()) === "@na" && (await words.evaluate((e: HTMLTextAreaElement) => e.selectionStart)) === 3, await words.inputValue());
    // A name picked in the middle of a sentence: the names go, and the next Enter sends.
    await words.fill("Could  start on Monday?");
    await words.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(6, 6));
    await Promise.all([press("@", 50, "@"), press("n", 78, "n"), press("a", 65, "a")]);
    await offered(1);
    await q.keyboard.press("Enter");
    await two();
    check("a name picked in the middle of a sentence closes the names", (await offered(0)) && (await words.inputValue()) === "Could @Nadia start on Monday?", [await four.count(), await words.inputValue()]);
    await words.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(12, 12));
    await two();
    check("and they stay closed with the caret back at the name", await offered(0), await four.count());
    await q.keyboard.press("Enter");
    await q.locator(".m2-th", { hasText: "@Nadia start on Monday?" }).waitFor({ timeout: 10_000 });
    check("Enter then sends", (await words.inputValue()) === "");
    // The same with two Enters and no pause between them.
    await words.fill("Is  in today?");
    await words.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(3, 3));
    await Promise.all([press("@", 50, "@"), press("n", 78, "n"), press("a", 65, "a"), press("Enter", 13, "\r"), press("Enter", 13, "\r")]);
    await q.locator(".m2-th", { hasText: "@Nadia in today?" }).waitFor({ timeout: 10_000 });
    check("two quick Enters pick the name and send", (await words.inputValue()) === "", await words.inputValue());
    await words.fill("@");
    await offered(4);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await q.keyboard.press("Escape");
    await words.fill("");
    await q.keyboard.press("Control+k");
    await q.locator(".m2-qs input").fill("soon somebody");
    await q.locator(".m2-qs [role=option]", { hasText: "Northgate pod" }).first().waitFor();
    check("Find finds what was said, and marks it", /Messages/.test(await q.locator(".m2-qs").innerText()) && /soon somebody/i.test(await q.locator(".m2-qs mark").first().innerText()));
    await q.keyboard.press("Enter");
    await side.locator("[data-mid=r2]").waitFor({ timeout: 10_000 });
    check("a reply that was found opens among its replies", /3 replies/.test(await side.innerText()));
    await q.keyboard.press("Control+k");
    await q.locator(".m2-qs input").fill("(4705)");
    await q.locator(".m2-qs [role=option]", { hasText: "Full pod" }).first().click();
    await q.locator(".m2-sc [data-mid=f4704]").waitFor({ timeout: 20_000 });
    await q.waitForTimeout(500);
    check("one said long ago is brought in and shown", await q.locator(".m2-sc [data-mid=f4704]").evaluate((e: HTMLElement) => { const r = e.getBoundingClientRect(); return r.top > 60 && r.bottom < window.innerHeight; }));
    // Named by somebody else, while the member is on another page.
    const post = (token: string, body: object) => fetch(`${BASE}/api/table`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${token}`, origin: BASE }, body: JSON.stringify({ action: body }) });
    const told = await post(MAYA_TOKEN, { type: "message.send", conversationId: `pod_${M2.north}`, text: "@Jordan are you free at ten?", cid: "page-0001-aaaa", re: "n9" });
    await t.go("?p=pipeline", "[data-bell], .bell, header button");
    await q.getByRole("button", { name: /notification/i }).first().click();
    const line = q.getByText("Maya mentioned you in Northgate pod").first();
    await line.waitFor({ timeout: 15_000 });
    await line.click();
    await side.getByText("are you free at ten?").waitFor({ timeout: 15_000 });
    check("a name rings the bell, and the line opens that message", told.ok && /this one is yours/.test(await side.innerText()), told.status);
    await t.ctx.close();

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
    const hold = f.p.locator(".m2-hold");
    check("phone: holding a message shows the six reactions, Reply and Copy", (await hold.locator(".m2-hold-e button").count()) === 6 && (await hold.getByRole("button", { name: "Reply" }).count()) === 1 && (await hold.getByRole("button", { name: "Copy" }).count()) === 1);
    await hold.getByRole("button", { name: "Reply" }).click();
    await f.p.locator(".m2-re.full textarea").fill("Me too");
    await f.p.locator(".m2-re.full .m2-bx .m2-btn").click();
    await f.p.locator(".m2-re.full [data-mid]", { hasText: "Me too" }).waitFor({ timeout: 10_000 });
    check("phone: replies are a whole screen, and nothing is wider", await f.p.locator(".m2-re.full").evaluate((e: HTMLElement) => { const r = e.getBoundingClientRect(); return r.width === window.innerWidth && e.scrollWidth <= window.innerWidth; }));
    await f.p.locator(".m2-re.full header button").click();
    await f.p.locator(".m2-re").waitFor({ state: "detached" });
    check("phone: Back is back in the conversation", (await one.locator(".m2-rp").count()) === 1);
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
