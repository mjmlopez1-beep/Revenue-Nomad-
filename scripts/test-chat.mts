/**
 * Messages you can trust (lib/messages.ts, app/post/messages/outbox.ts): a note is never lost and never sent twice.
 * Made-up members in a temporary data dir; the email service is a fake and nothing leaves the machine.
 *
 *   npx tsx scripts/test-chat.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "rn-chat-"));
const now = new Date().toISOString();
const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const PEOPLE = ["ana", "ben", "cleo", "dov"];
writeFileSync(
  path.join(dir, "intel-seed.json"),
  JSON.stringify({
    builtAt: ago(43_200),
    members: PEOPLE.map((p) => ({ id: `mem_${p}`, name: `${p[0]!.toUpperCase()}${p.slice(1)} Example`, email: `${p}@example.com`, title: "Fractional CRO", token: `tok-${p}-0001` })),
    companies: [], engagements: [], contacts: [],
  }),
);
const LONG = 130;
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], values: {}, unlocks: {}, seen: Object.fromEntries(PEOPLE.map((p) => [`mem_${p}`, now])),
    conversations: [
      { id: "cv_ab", a: "mem_ana", b: "mem_ben", about: { companyId: "", engagementId: "" }, kind: "partners", messages: [{ id: "m1", by: "mem_ben", at: ago(60), text: "Hello Ana" }], startedAt: ago(60), updatedAt: ago(60), status: "open", readAt: {}, emailedAt: {} },
      { id: "cv_ac", a: "mem_cleo", b: "mem_ana", about: { companyId: "", engagementId: "" }, kind: "partners", messages: Array.from({ length: LONG }, (_, i) => ({ id: `l${i}`, by: i % 3 ? "mem_cleo" : "mem_ana", at: ago(5000 - i), text: `Note ${i}` })), startedAt: ago(5000), updatedAt: ago(4800), status: "open", readAt: { mem_ana: now }, emailedAt: {} },
    ],
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_LOGO_LOOKUP: "off", RN_PUBLIC_URL: "https://post.example.com", RESEND_API_KEY: "test-key", RN_EMAIL_FROM: "Merlin <post@example.com>" });
for (const k of ["RN_EMAIL_API_URL", "RN_DIGEST", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_BILLING", "RN_CHAT_LIVE"]) delete process.env[k];

const mails: string[] = [];
/** What /api/table answers in the page's part of the test. */
let page: (body: { action: Record<string, string> }) => Promise<Response> = async () => new Response("{}");
globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
  if (String(url) === "/api/table") return page(JSON.parse(String(init?.body)));
  if (String(url) === "https://api.resend.com/emails") mails.push(JSON.parse(String(init?.body)).to[0]);
  return new Response("{}", { status: 200 });
}) as typeof fetch;

let passes = 0, failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 400)}`}`);
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const T = await import("../lib/table");
const M = await import("../lib/messages");
const pub = T.tableInternals.pubId;
const [ANA, BEN, CLEO] = PEOPLE.map((p) => `tok-${p}-0001`) as [string, string, string];
type Ans = { ok: boolean; error?: string; conversation?: import("../lib/tableTypes").ConversationRec; unread?: number };
const act = async (token: string, a: Record<string, unknown>): Promise<Ans> => {
  try {
    return { ok: true, ...(await T.perform(token, a as never, "https://post.example.com")) } as Ans;
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
};
const convs = async () => (await T.loadState()).conversations!;
const stored = async (id: string) => (await convs()).find((c) => c.id === id)!;

console.log("\n1. The same note again is one note");
const AB = "cv_ab";
const CID = "note-0001-aaaa";
const one = await act(ANA, { type: "message.send", conversationId: AB, text: "First", cid: CID });
await wait(30);
const mailed = mails.length;
const two = await act(ANA, { type: "message.send", conversationId: AB, text: "First", cid: CID });
await wait(30);
check("sent again with the same id: success, and one message", one.ok && two.ok && (await stored("cv_ab")).messages.length === 2, two);
check("and no second email", mailed === 1 && mails.length === 1, mails);
check("the sender's page sees its id; the other side never does", one.conversation?.messages.at(-1)?.cid === CID && !JSON.stringify(await M.listConversations(BEN)).includes(CID));
await act(ANA, { type: "message.send", conversationId: AB, text: "First", cid: "note-0002-aaaa" });
check("the same words with a new id are a new message (people do say OK twice)", (await stored("cv_ab")).messages.length === 3);
await act(BEN, { type: "message.send", conversationId: AB, text: "Mine", cid: CID });
check("another member's note with the same id is theirs, not a repeat", (await stored("cv_ab")).messages.at(-1)!.by === "mem_ben");
for (const bad of ["short", "x".repeat(41), "has spaces in it", 7]) await act(ANA, { type: "message.send", conversationId: AB, text: "Odd id", cid: bad });
check("an id that is no id is left out, and the note still goes", (await stored("cv_ab")).messages.filter((m) => m.text === "Odd id" && !m.cid).length === 4);
const twice = await Promise.all([1, 2, 3].map(() => act(ANA, { type: "message.send", conversationId: AB, text: "At once", cid: "note-0003-aaaa" })));
check("three at the same moment: one message, three yeses", twice.every((r) => r.ok) && (await stored("cv_ab")).messages.filter((m) => m.text === "At once").length === 1);
const s1 = await act(ANA, { type: "message.connect", memberId: pub("mem_dov"), text: "Hi Dov", cid: "note-0004-aaaa" });
const s2 = await act(ANA, { type: "message.connect", memberId: pub("mem_dov"), text: "Hi Dov", cid: "note-0004-aaaa" });
check("a first note sent again opens no second conversation and writes no second message", s1.ok && s2.ok && s1.conversation?.id === s2.conversation?.id && s2.conversation?.messages.length === 1, s2);
let n = 0;
while (n < 80 && (await act(ANA, { type: "message.send", conversationId: AB, text: `Fill ${n}`, cid: `fill-${String(n).padStart(6, "0")}` })).ok) n++;
const over = await act(ANA, { type: "message.send", conversationId: AB, text: "Over", cid: "note-0005-aaaa" });
const again = await act(ANA, { type: "message.send", conversationId: AB, text: "First", cid: CID });
check("at the day's limit a new note is refused, and one that landed before still answers yes", !over.ok && /60 messages today/.test(over.error ?? "") && again.ok, { over, again });

console.log("\n2. The page's notes on their way");
const store = new Map<string, string>();
const heard: Record<string, ((e: unknown) => void)[]> = {};
Object.assign(globalThis, {
  window: {
    location: { search: "", pathname: "/", href: "https://post.example.com/" },
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    addEventListener: (k: string, f: (e: unknown) => void) => (heard[k] ??= []).push(f),
    removeEventListener: () => {},
  },
});
const O = await import("../app/post/messages/outbox");
O.TRIES_MS.splice(0, 9, 0, 5, 5);
const box = () => JSON.parse(store.get("rn-msg-outbox:me") ?? "[]") as import("../app/post/messages/outbox").Note[];
const asked: string[] = [];
const ok = () => new Response(JSON.stringify({ unread: 0 }), { status: 200 });
page = async (b) => (asked.push(b.action.text!), await wait(b.action.text === "slow" ? 25 : 1), ok());
O.sendNote("me", "c1", "slow");
O.sendNote("me", "c1", "quick");
check("both show at once, kept in this browser, before any answer", box().map((x) => `${x.text}:${x.state}`).join() === "slow:sending,quick:sending", box());
await wait(60);
check("they land in the order they were written, then leave", asked.join() === "slow,quick" && !box().length, { asked, box: box() });
let tries: string[] = [];
page = async (b) => { tries.push(b.action.cid!); throw new TypeError("offline"); };
const lost = O.sendNote("me", "c1", "On a train");
await wait(80);
check("no connection: tried three times with one id, then Not sent with why, the words kept", tries.length === 3 && new Set(tries).size === 1 && box()[0]?.state === "failed" && box()[0]?.text === "On a train" && /connection/.test(box()[0]?.why ?? ""), box());
page = async (b) => (tries.push(b.action.cid!), ok());
O.resumeNotes("me", true);
await wait(30);
check("the connection is back: it goes by itself, with the same id", !box().length && tries.at(-1) === lost.cid);
tries = [];
page = async (b) => (tries.push(b.action.cid!), new Response(JSON.stringify({ ok: false, error: "That's 60 messages today.", status: 400 }), { status: 200 }));
const no = O.sendNote("me", "c1", "Too many");
await wait(30);
check("Merlin says no: asked once, and its reason is shown", tries.length === 1 && box()[0]?.why === "That's 60 messages today." && !box()[0]?.net, box());
O.resumeNotes("me", true);
await wait(20);
check("a refusal never goes again by itself", tries.length === 1);
O.dropNote("me", no.cid);
check("Delete takes it away", !box().length);
const kept = (text: string, at: string) => ({ cid: `kept-${text}-0001`, conv: "c1", text, at, state: "sending" });
store.set("rn-msg-outbox:you", JSON.stringify([kept("fresh", ago(1)), kept("old", ago(60))]));
page = async (b) => (tries.push(b.action.text!), ok());
O.resumeNotes("you");
await wait(30);
const left = JSON.parse(store.get("rn-msg-outbox:you") ?? "[]");
check("after a reload a note a minute old goes again; an hour old waits for the member", tries.at(-1) === "fresh" && left.length === 1 && left[0].text === "old" && left[0].state === "failed", left);
page = async () => new Response("<html>", { status: 502 });
O.sendNote("me", "c9", "While Merlin restarts");
await wait(60);
check("Merlin restarting counts as no answer: Not sent, and it goes again later", box()[0]?.net === true && /didn't answer/.test(box()[0]?.why ?? ""), box());
O.dropNote("me", box()[0]!.cid);

console.log("\n3. The typing box");
const C = readFileSync("app/post/messages/Composer.tsx", "utf8");
check("Enter sends, Shift and Enter makes a line, and Enter that picks a word does neither", /e\.key !== "Enter" \|\| e\.shiftKey \|\| e\.altKey \|\| e\.nativeEvent\.isComposing/.test(C));
check("on a phone the return key makes a line", /if \(touch && !e\.metaKey && !e\.ctrlKey\) return;/.test(C) && /enterKeyHint=\{touch \? "enter" : "send"\}/.test(C));
check("Enter never spends: a send that opens something first only moves to its button", /if \(sendText && ok\) button\.current\?\.focus\(\);/.test(C));
check("the box is emptied before the send, and nothing ever puts old words back", /clear\(\);\s*setErr\(null\);[\s\S]{0,120}void onSend\(words\);\s*return;/.test(C) && !/setDraft\([^)]*was/.test(C));
console.log("\n4. Reading a conversation");
const L = await import("../app/post/messages/lines");
const at = (d: string) => new Date(`${d}Z`).toISOString();
const say = (id: string, when: string, mine = false, who?: string) => ({ id, mine, text: id, at: at(when), ...(who ? { who } : {}) }) as import("../lib/tableTypes").MessageRec;
const talk = [say("a", "2026-12-20T09:00"), say("b", "2026-12-20T09:03"), say("c", "2026-12-20T09:20"), say("d", "2026-12-21T10:00", true), say("e", "2026-12-21T10:01")];
const drawn = L.linesOf(talk, { newAt: "e", now: new Date(at("2026-12-21T12:00")) });
const kinds = drawn.map((l) => l.is).join();
check("a day line for each day, and notes within five minutes of each other sit together", kinds === "day,group,group,day,group,new,group", kinds);
check("the New line sits right above the first note not read yet", drawn.findIndex((l) => l.is === "new") === drawn.length - 2);
check("the list says how many people wrote, in words", L.wroteLine(0) === "You are all caught up." && L.wroteLine(1) === "One person wrote to you." && L.wroteLine(3) === "Three people wrote to you.", L.wroteLine(3));
const Th = readFileSync("app/post/messages/Thread.tsx", "utf8");
check("a note coming in never moves a member who is reading further up: it says how many are new", /if \(atEnd\.current\) return toEnd\(\);\s*if \(came\.length\) setFresh/.test(Th));
check("older notes come in above and what is on the screen stays where it is", /el\.scrollTop \+= now\.h - p\.h;/.test(Th));
check("a conversation is read only while its page is in front", (Th.match(/document\.visibilityState === "visible"/g) ?? []).length >= 2);
check("a key press in the box never draws the conversation again", /const Lines = memo\(/.test(Th) && !/useDraft/.test(Th));

console.log("\n5. Kept in memory");
const S = await import("../app/post/messages/store");
type Conv = import("../lib/tableTypes").ConversationRec;
const conv = (id: string, texts: string[], o: Partial<Conv> = {}): Conv => ({ id, started: true, with: { name: id, first: id, title: "" }, about: { companyId: "", engagementId: "", company: "", seat: null, years: null }, messages: texts.map((t, i) => ({ id: `${id}${i}`, mine: false, text: t, at: ago(100 - i) })), unread: 0, status: "open", canSend: true, updatedAt: ago(100 - texts.length), ...o }) as Conv;
const copyOf = <V,>(v: V): V => JSON.parse(JSON.stringify(v));
S.keepOne(conv("x", ["one"]));
check("a conversation a record put there is not the whole list", !S.getKept().loaded && S.getKept().list!.length === 1);
S.keepList([conv("x", ["one"]), conv("y", ["hi", "there"])], S.startCheck());
const l1 = S.getKept().list!;
S.keepList(copyOf([conv("x", ["one"]), conv("y", ["hi", "there"])]).map((c, i) => ({ ...c, updatedAt: l1.find((z) => z.id === c.id)!.updatedAt, messages: l1.find((z) => z.id === c.id)!.messages.map((m) => ({ ...m })), i }) as unknown as Conv).map(({ ...c }) => (delete (c as { i?: number }).i, c)), S.startCheck());
check("a check with nothing new changes nothing, so nothing is drawn again", S.getKept().list === l1);
const before = S.startCheck();
const y = l1.find((c) => c.id === "y")!;
S.keepOne({ ...y, messages: [...y.messages, { id: "mine", mine: true, text: "Sent now", at: now } as Conv["messages"][0]], updatedAt: now });
S.keepList([conv("x", ["one"]), y], before);
check("a check that left before the member's note never takes the note away", S.getKept().list![0]!.messages.at(-1)!.text === "Sent now");
check("a conversation keeps its own note objects when one more arrives", S.getKept().list![0]!.messages[0] === y.messages[0]);
S.forget("You're signed out.");
check("signed out: nothing is kept", S.getKept().list === null && !S.getKept().loaded);
const D5 = readFileSync("app/post/messages/data.ts", "utf8");
check("a signed-out answer forgets them, and coming back to the tab checks at once", /r\.status === 401\) return forget\(/.test(D5) && (D5.match(/addEventListener\("visibilitychange"/g) ?? []).length === 2);

console.log("\n6. Long conversations in parts");
type Full = { conversations: Conv[]; unread: number; tag?: string };
const wholeList = (await M.listConversations(ANA)) as Full;
// Ana reads it first: one with something unread comes with its last 40.
await act(ANA, { type: "message.read", conversationId: "cv_ac" });
const fewList = (await M.listConversations(ANA, { tail: 3, warm: 0 })) as Full;
const long = (l: Full) => l.conversations.find((c) => c.id === "cv_ac")!;
check("the connector, the emails and the old look still read every message", long(wholeList).messages.length === LONG && !("earlier" in long(wholeList)) && !("tag" in wholeList));
check("the page asks for the last three, and hears how many came before", long(fewList).messages.map((m) => m.id).join() === "l127,l128,l129" && long(fewList).earlier === LONG - 3, [long(fewList).messages.length, long(fewList).unread]);
check("the newest conversations come with their last 40", long((await M.listConversations(ANA, { tail: 3, warm: 5 })) as Full).messages.length === 40);
const unchanged = await M.listConversations(ANA, { tail: 3, warm: 0, tag: fewList.tag });
check("nothing changed: Merlin only says so", "same" in unchanged! && JSON.stringify(unchanged).length < 40, unchanged);
await act(BEN, { type: "message.send", conversationId: "cv_ab", text: "Something new", cid: "ben-new-note-01" });
check("something changed: the list comes again", !("same" in (await M.listConversations(ANA, { tail: 3, warm: 0, tag: fewList.tag }))!));
const last40 = (await M.readThread(ANA, "cv_ac", 40)) as { conversation: Conv };
const older = (await M.readThread(ANA, "cv_ac", 60, last40.conversation.messages[0]!.id)) as { conversation: Conv };
check("one page and the one before it meet with nothing missing or twice", [...older.conversation.messages, ...last40.conversation.messages].map((m) => m.id).join() === Array.from({ length: 100 }, (_, i) => `l${i + 30}`).join() && older.conversation.earlier === 30);
const first30 = (await M.readThread(ANA, "cv_ac", 60, older.conversation.messages[0]!.id)) as { conversation: Conv };
check("the first page says there is nothing earlier", first30.conversation.messages.length === 30 && !first30.conversation.earlier);
check("a page is 200 messages at most, whatever is asked", M.partOf({ ...conv("z", []), messages: Array.from({ length: 900 }, (_, i) => ({ id: `z${i}`, mine: true, text: "", at: now })) } as Conv, 5000).messages.length === 200);
check("nobody reads a conversation that isn't theirs, and signed out reads nothing", (await M.readThread(BEN, "cv_ac", 40)) === "gone" && (await M.readThread("nobody", "cv_ac", 40)) === null);
S.keepList([copyOf(long(fewList))], S.startCheck());
S.keepOne(copyOf(last40.conversation));
check("opened: the last 40 take the place of the last three", S.oneOf("cv_ac")!.messages.length === 40 && S.oneOf("cv_ac")!.earlier === 90);
S.keepOlder("cv_ac", copyOf(older.conversation), last40.conversation.messages[0]!.id);
const held = S.oneOf("cv_ac")!;
check("scrolled up: the older ones go in front", held.messages.length === 100 && held.earlier === 30);
S.keepList([copyOf(long(fewList))], S.startCheck());
check("a check with the last three keeps everything already read", S.oneOf("cv_ac") === held);
const far = { ...copyOf(long(fewList)), earlier: 300, messages: [{ id: "n1", mine: false, text: "Much later", at: now }] } as Conv;
const k = S.keepList([far], S.startCheck());
check("too much was missed to join: nothing moves, and Merlin is asked for the rest", k.holes.join() === "cv_ac" && !k.whole && S.oneOf("cv_ac")!.messages.length === 100);
S.forget();
const api = readFileSync("app/api/table/route.ts", "utf8");
check("a note's answer brings back the last messages only, when the page asks for that", /if \(Number\(body\.tail\) > 0 && out\.conversation\) out\.conversation = partOf\(/.test(api) && /post<ActAnswer>\(\{ action, tail: 40 \}\)/.test(readFileSync("app/post/messages/data.ts", "utf8")));
console.log("\n7. New messages arrive by themselves (RN_CHAT_LIVE)");
const Live = await import("../lib/chatLive");
const R = await import("../app/api/table/live/route");
const { NextRequest } = await import("next/server");
const wire = (token: string | null, stop?: AbortSignal) => R.GET(new NextRequest("https://post.example.com/api/table/live", { headers: token ? { cookie: `rn_table=${token}` } : {}, ...(stop ? { signal: stop } : {}) }));
/** One open line: every event as it came, and whether it ended. */
const listen = async (token: string) => {
  const stop = new AbortController();
  const res = await wire(token, stop.signal);
  const got = { status: res.status, type: res.headers.get("content-type"), raw: "", ended: false, stop: () => stop.abort(), events: () => [...got.raw.matchAll(/^data: (\{"id.*)$/gm)].map((m) => JSON.parse(m[1]!) as { id: string; kind: string }) };
  if (res.status === 200)
    void (async () => {
      const rd = res.body!.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        got.raw += dec.decode(value);
      }
      got.ended = true;
    })();
  await wait(20);
  return got;
};
check("off by default: no line, and the page is not told of one", (await wire(ANA)).status === 404 && !("chatLive" in (await T.buildView(ANA))));
process.env.RN_CHAT_LIVE = "1";
check("on: the page is told, and a signed-out one is not", (await T.buildView(ANA)).chatLive === true && !("chatLive" in (await T.buildView(null))));
check("no sign-in, or one nobody has: no line", (await wire(null)).status === 401 && (await wire("nobody")).status === 401);
const [la, lb, lc] = [await listen(ANA), await listen(BEN), await listen(CLEO)];
check("signed in: the line opens and says it is ready", la.status === 200 && /^text\/event-stream/.test(la.type ?? "") && /^event: ready/.test(la.raw), la);
await act(BEN, { type: "message.send", conversationId: "cv_ab", text: "Secret plans for Tuesday", cid: "live-note-0001" });
await wait(30);
check("Ben writes: Ana hears which conversation, at once", JSON.stringify(la.events()) === JSON.stringify([{ id: "cv_ab", kind: "new" }]), la.events());
check("...Ben's own tabs hear it as their own", JSON.stringify(lb.events()) === JSON.stringify([{ id: "cv_ab", kind: "sent" }]), lb.events());
check("...Cleo, who is in neither, hears nothing", lc.events().length === 0, lc.events());
check("...and no line carries a word or a name", ![la, lb, lc].some((l) => /Secret|Tuesday|Ben|mem_/.test(l.raw)));
await act(ANA, { type: "message.read", conversationId: "cv_ab" });
await wait(30);
check("Ana reads it: only Ana's tabs hear so", la.events().at(-1)?.kind === "read" && lb.events().length === 1, [la.events(), lb.events()]);
const benHeard = lb.events().length;
const mine0 = la.events().length;
await act(ANA, { type: "message.block", conversationId: "cv_ab" });
await wait(30);
check("Ana blocks Ben: Ben hears nothing, then or after", lb.events().length === benHeard && la.events().length > mine0, [la.events(), lb.events()]);
await act(ANA, { type: "message.unblock", conversationId: "cv_ab" });
await wait(30);
const extra = [];
for (let i = 1; i < Live.LINES_EACH; i++) extra.push(await listen(ANA));
check(`${Live.LINES_EACH} lines for one member, then the next is refused and nobody else's is touched`, extra.every((l) => l.status === 200) && (await wire(ANA)).status === 429 && Live.linesOpen("mem_ana") === Live.LINES_EACH && (await listen(BEN)).status === 200);
extra.forEach((l) => l.stop());
await wait(30);
check("a closed tab gives its line back", Live.linesOpen("mem_ana") === 1, Live.linesOpen("mem_ana"));
const table = await import("../app/api/table/route");
await table.POST(new NextRequest("https://post.example.com/api/table", { method: "POST", headers: { cookie: `rn_table=${ANA}`, "content-type": "application/json" }, body: JSON.stringify({ signOut: true }) }));
await wait(30);
check("signing out ends the line, and only that member's", la.ended && Live.linesOpen("mem_ana") === 0 && !lc.ended);
const route = readFileSync("app/api/table/live/route.ts", "utf8");
check("the sign-in is checked again at every beat", /setInterval\(\(\) => \{\s*void memberForToken\(token\)\.then\(\s*\(m\) => \(m\?\.id === me\.id \? write\(": keep/.test(route) && Live.BEAT_MS <= 30_000);
const { closeAccount } = await import("../lib/account");
const ld = await listen("tok-dov-0001");
await closeAccount("tok-dov-0001");
await wait(30);
check("closing an account ends its lines at once, and it can open no other", ld.status === 200 && ld.ended && Live.linesOpen("mem_dov") === 0 && (await wire("tok-dov-0001")).status === 401);
Live.closeAllLines();
await wait(30);
check("a deploy ends every line, so the process can finish", lb.ended && lc.ended && Live.linesOpen() === 0 && /onStopping\(closeAllLines\)/.test(route));
await act(BEN, { type: "message.send", conversationId: "cv_ab", text: "Nobody is listening", cid: "live-note-0002" });
const Lp = await import("../app/post/messages/live");
const back = Array.from({ length: 500 }, () => Lp.waitFor(0));
const second = Math.max(...Array.from({ length: 21 }, (_, n) => back.filter((ms) => Math.floor(ms / 1000) === n).length));
check("after a deploy 500 pages come back over 20 seconds, never all in one", second < 60 && Math.max(...back) > 15_000 && Math.max(...back) <= 20_500, { second });
check("...and wait longer when it fails again, about a minute at most", Lp.waitFor(1, 1) === 40_500 && Lp.waitFor(40, 1) === 60_500);
const { liveUp, setLiveUp } = await import("../app/post/messages/liveUp");
const dataTs = readFileSync("app/post/messages/data.ts", "utf8");
check("no line: the page checks every 15 seconds as before", !liveUp() && /const CHECK_MS = 15_000/.test(dataTs) && /setInterval\(\(\) => \(!liveUp\(\) \|\| /.test(dataTs));
setLiveUp(true);
check("a line: only a safety net", liveUp());
setLiveUp(false);
delete process.env.RN_CHAT_LIVE;

console.log("\n8. The approved look");
const th = readFileSync("app/post/messages/Thread.tsx", "utf8");
const css2 = readFileSync("app/post/messages/messages2.css", "utf8");
check("people's pictures are round", /\.ms2 \.ms2-av \{[^}]*border-radius: 50%/.test(css2));
check("the intro ask is in the More menu, never a strip over the thread", /useIntro\(c\)/.test(th) && !/IntroLine c=/.test(th) && /label: "Log an intro ask"/.test(readFileSync("app/post/IntroLine.tsx", "utf8")));
check("\"at\" a company only where they are now and the member can see it", /filter\(\(s\) => s\.now && named\(s\.co\)\)/.test(readFileSync("app/post/messages/Messages2.tsx", "utf8")));
check("the Ctrl+K list closes on Escape", /e\.key === "Escape"\) \{\s*e\.preventDefault\(\);\s*e\.stopPropagation\(\);\s*return onClose\(\)/.test(readFileSync("app/post/messages/List.tsx", "utf8")));
void CLEO;

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
