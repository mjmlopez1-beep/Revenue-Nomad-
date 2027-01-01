/**
 * What a member types and has not saved stays in their browser for up to 30 days (the privacy policy, lib/policy/uses.ts FORM_115).
 *   1. app/ui/keptText.ts, on a made-up clock and browser: gone in 30 days from the first word, words with no day counted from the first
 *      look, set-up answers and proposal edits gone at Sign out in every tab, a screen on its way out keeps nothing more.
 *   2. Every place in app/ and lib/ that writes to the browser's storage is on the list below with what it keeps. A new one, or one that
 *      now writes something else, fails until somebody says whether a member typed it.
 *
 *   npx tsx scripts/test-kept-text.mts              the check
 *   npx tsx scripts/kept-writes.mts list            every place, ready to paste
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { allWrites, writesIn } from "./kept-writes.mts";
import { FORM_115 } from "../lib/policy/uses";

let bad = 0;
const check = (what: string, ok: boolean, got?: unknown) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || got === undefined ? "" : `\n     ${JSON.stringify(got).slice(0, 1500)}`}`);
  if (!ok) bad++;
};
const DAY = 86_400_000;

/* ---------- 1. the limit ---------- */
class Box {
  [k: string]: unknown;
  getItem(k: string) {
    return Object.hasOwn(this, k) ? (this[k] as string) : null;
  }
  setItem(k: string, v: string) {
    this[k] = String(v);
  }
  removeItem(k: string) {
    delete this[k];
  }
  clear() {
    for (const k of Object.keys(this)) delete this[k];
  }
}
let clock = Date.parse("2026-12-30T12:00:00Z");
Date.now = () => clock;
const local = new Box();
const session = new Box();
const undated = JSON.stringify({ id: "m1", phase: "quick", link: "typed before the limit" });
local.setItem("tp_auto", undated);
local.setItem("rn-proposal-unsaved:pr_1", JSON.stringify({ rev: 1, body: { title: "typed before the limit" } }));
local.setItem("rn-msg-drafts:m1", JSON.stringify({ old: { text: "a", merlin: null, at: clock - 31 * DAY }, new: { text: "b", merlin: null, at: clock - 5 * DAY } }));
local.setItem("rn-msg-outbox:m1", JSON.stringify([{ cid: "c1", conv: "x", text: "old", at: new Date(clock - 40 * DAY).toISOString() }, { cid: "c2", conv: "x", text: "new", at: new Date(clock - DAY).toISOString() }]));
local.setItem("tp_look", "u3s");
const heard: Record<string, ((e: unknown) => void)[]> = {};
const went: string[] = [];
Object.assign(globalThis, {
  document: { documentElement: { style: {} }, visibilityState: "visible", addEventListener: () => {} },
  window: { localStorage: local, sessionStorage: session, history: { state: null, pushState: () => {}, replaceState: () => {}, go: () => {}, back: () => {} }, location: { href: "https://post.example.com/", origin: "https://post.example.com", replace: (x: string) => went.push(x), reload: () => went.push("reload") }, fetch: async () => new Response("{}"), addEventListener: (k: string, f: (e: unknown) => void) => (heard[k] ??= []).push(f) },
});
const K = await import("../app/ui/keptText");
const D = await import("../app/post/messages/drafts");

check("the policy's sentence and the limit say the same number", FORM_115 === `What you type and have not saved can stay in your browser for up to ${K.KEEP_DAYS} days.` && K.KEEP_DAYS === 30 && K.GONE_MS < 30 * DAY && K.GONE_MS > 29 * DAY, FORM_115);
check("Merlin opens: a draft and a message past 30 days go, with no screen opened; the younger ones stay", Object.keys(JSON.parse(local.getItem("rn-msg-drafts:m1")!)).join() === "new" && JSON.parse(local.getItem("rn-msg-outbox:m1")!).length === 1);
check("words with no day beside them stay, and count from now", K.readTyped("local", "tp_auto") === undated && JSON.parse(local.getItem(K.DAYS)!)["tp_auto"] === clock && JSON.parse(local.getItem(K.DAYS)!)["rn-proposal-unsaved:pr_1"] === clock);
clock += 29 * DAY;
K.keepTyped("local", "tp_auto", JSON.stringify({ id: "m1", phase: "quick", link: "still typing" }));
K.sweepTyped();
check("on day 29 they are there", !!K.readTyped("local", "tp_auto") && !!K.readTyped("local", "rn-proposal-unsaved:pr_1"));
clock += DAY;
check("on day 30 they can't be read, though the member typed again on day 29", K.readTyped("local", "tp_auto") === null && local.getItem("tp_auto") === null);
K.sweepTyped();
check("nor are they left in the browser, screen opened or not", local.getItem("rn-proposal-unsaved:pr_1") === null && local.getItem("rn-msg-drafts:m1") === null && local.getItem("rn-msg-outbox:m1") === null && local.getItem(K.DAYS) === null, Object.keys(local));
check("a choice is none of this", local.getItem("tp_look") === "u3s");
D.setDraft("m2", "c", { text: "first word", merlin: null });
clock += 20 * DAY;
D.setDraft("m2", "c", { text: "first word and more", merlin: null });
clock += 10 * DAY;
K.sweepTyped();
check("a message draft goes 30 days from its first word, not its last", local.getItem("rn-msg-drafts:m2") === null, local.getItem("rn-msg-drafts:m2"));
K.keepTyped("local", "tp_auto", "a");
K.dropTyped("local", "tp_auto");
clock += 5 * DAY;
K.keepTyped("local", "tp_auto", "b");
check("kept again after it was let go: a new 30 days", JSON.parse(local.getItem(K.DAYS)!)["tp_auto"] === clock);
clock -= 10 * DAY;
K.sweepTyped();
check("a clock put back: counted from now, never longer", JSON.parse(local.getItem(K.DAYS)!)["tp_auto"] === clock);
K.keepTyped("local", "tp_somewhere_new", "typed");
/* The device's clock ran ten days fast while they typed, and was put right. */
const ahead = clock + 10 * DAY;
local.setItem("rn-msg-drafts:m3", JSON.stringify({ a: { text: "ahead", merlin: null, at: ahead, from: ahead }, b: { text: "gone", merlin: null, at: clock - 31 * DAY } }));
local.setItem("rn-msg-outbox:m3", JSON.stringify([{ cid: "c3", conv: "x", text: "ahead", at: new Date(ahead).toISOString(), state: "failed" }]));
local.setItem("rn-msg-drafts:m4", JSON.stringify({ a: { text: "ahead", merlin: null, at: ahead } }));
const kept3 = (k: string) => JSON.parse(local.getItem(k) ?? "null");
D.setDraft("m4", "b", { text: "another", merlin: null });
check("a draft from a clock that ran ahead stays when they write another, and counts from now", kept3("rn-msg-drafts:m4")?.a?.from === clock && kept3("rn-msg-drafts:m4")?.b?.from === clock, kept3("rn-msg-drafts:m4"));
K.sweepTyped();
check("a draft and an unsent message from a clock that ran ahead stay, and count from now", kept3("rn-msg-drafts:m3")?.a?.from === clock && !kept3("rn-msg-drafts:m3")?.b && kept3("rn-msg-outbox:m3")?.[0]?.from === clock && kept3("rn-msg-outbox:m3")[0].text === "ahead", [kept3("rn-msg-drafts:m3"), kept3("rn-msg-outbox:m3")]);
clock += DAY;
D.setDraft("m4", "a", { text: "ahead, and more", merlin: null });
check("...and typing on does not start the days again", kept3("rn-msg-drafts:m4")?.a?.from === clock - DAY);
clock += 28 * DAY;
K.sweepTyped();
check("...there on day 29", ["rn-msg-drafts:m3", "rn-msg-outbox:m3", "rn-msg-drafts:m4"].every((k) => kept3(k)));
clock += DAY;
K.sweepTyped();
check("...gone on day 30", ["rn-msg-drafts:m3", "rn-msg-outbox:m3", "rn-msg-drafts:m4"].every((k) => local.getItem(k) === null));
/* A tab left open past 30 days: what the page holds in memory is not kept again as new. */
const places = () => session.getItem("tp_place") ?? "";
const leavePage = () => heard.pagehide.forEach((f) => f({}));
session.setItem("tp_place", JSON.stringify([["e1", { w: "m1", s: "companies", v: { q: "old search" }, o: ["q"], y: 40, from: "e0" }]]));
await import("../app/ui/place");
leavePage();
check("a page's search words are kept, with a day beside them", /old search/.test(places()) && JSON.parse(session.getItem(K.DAYS)!).tp_place === clock);
clock += 30 * DAY;
leavePage();
check("30 days on, a save before anything has looked keeps none of the old words, and still knows the page they came by", !/old search/.test(places()) && /"from":"e0"/.test(places()), places());
K.dropTyped("session", "tp_place");
// The same, when the hourly look comes first: the place file read again, as a reload reads it.
heard.pagehide = [];
session.setItem("tp_place", JSON.stringify([["e1", { w: "m1", s: "companies", v: { q: "old search" }, from: "e0" }]]));
const again = "../app/ui/place?again";
await import(again);
leavePage();
const hadWords = /old search/.test(places());
clock += 30 * DAY;
K.sweepTyped();
const swept = places() === "";
leavePage();
check("...nor does a save after the hourly look took them", hadWords && swept && !/old search/.test(places()) && /"from":"e0"/.test(places()), [hadWords, swept, places()]);
K.dropTyped("session", "tp_place");
K.keepDated("tp_somewhere_new", [{ at: clock, text: "typed" }]);
check("a key that is not on the list is not kept at all", local.getItem("tp_somewhere_new") === null);
for (const t of K.TYPED) {
  const key = t.key.endsWith(":") ? `${t.key}zz` : t.key;
  for (const s of [local, session]) s.setItem(key, t.dated ? JSON.stringify([{ at: clock, text: "typed" }]) : "typed");
}
K.sweepTyped();
const had = K.TYPED.map((t) => [local, session].every((s) => s.getItem(t.key.endsWith(":") ? `${t.key}zz` : t.key) !== null));
clock += 30 * DAY;
K.sweepTyped();
check("every line of the list, in both storages: there before, gone in 30 days", had.every(Boolean) && K.TYPED.every((t) => [local, session].every((s) => s.getItem(t.key.endsWith(":") ? `${t.key}zz` : t.key) === null)));

const W = await import("../app/ui/whoseTab");
W.claimTab("m1");
const fill = () => {
  K.keepTyped("local", "tp_auto", "typed");
  K.keepTyped("local", "rn-proposal-unsaved:pr_2", "typed");
  K.keepTyped("session", "rn_ev_handoff", "typed");
  K.keepDated("rn-msg-drafts:m1", { c: { text: "typed", at: clock } });
};
const left = () => [local.getItem("tp_auto"), local.getItem("rn-proposal-unsaved:pr_2"), session.getItem("rn_ev_handoff")];
fill();
check("(kept before Sign out)", left().every(Boolean));
W.leaveSignedOut();
fill();
check("Sign out: set-up answers and proposal edits go, and the page on its way out can't keep them again", left().every((x) => x === null) && went.at(-1) === "/", left());
check("a message draft waits for its own member, under their name", !!local.getItem("rn-msg-drafts:m1"));
check("every other open tab lets go of them too, before it leaves", /if \(read\(NOW\)\?\.startsWith\(OUT\)\) forgetTyped\(\);/.test(readFileSync(join(import.meta.dirname, "../app/ui/whoseTab.ts"), "utf8")) && local.getItem("tp_tab") === "-");

/* A tab the browser put away hears nothing: its own storage says whose it is. Each `loaded` is the page loaded anew in that tab. */
const req = createRequire(import.meta.url);
const loaded = (): typeof K => {
  const file = req.resolve("../app/ui/keptText.ts");
  delete req.cache[file];
  return req(file) as typeof K;
};
{
  local.clear();
  session.clear();
  const words = () => JSON.stringify([{ ...session }]);
  const a = loaded();
  check("a new tab is its member's, and nothing leaves the page", a.tabIsFor("m1") === null);
  for (const t of K.TYPED.filter((x) => !x.dated)) a.keepTyped("session", t.key.endsWith(":") ? `${t.key}zz` : t.key, `typed in ${t.key}`);
  session.setItem("a_key_made_later", "typed too");
  const full = words();
  check("a reload of the same member's tab has everything", loaded().tabIsFor("m1") === null && words() === full);
  const b = loaded();
  check("opened again for another member: whose it was, and nothing of it is left, on the list or not", b.tabIsFor("m2") === "m1" && !/typed/.test(words()), words());
  check("...a mark of the first member's, or none, is not theirs", b.mine(b.markOf()) && !b.mine(a.markOf()) && !b.mine(undefined) && !b.mine(""));
  b.keepTyped("session", "rn_ev_handoff", "typed by m2");
  local.setItem("tp_tab", "m2");
  a.keepTyped("local", "tp_auto", "typed by m1");
  check("a page left open from the first member keeps nothing more", local.getItem("tp_auto") === null && a.keepsNoMore() && !b.keepsNoMore());
  b.countOut();
  const c = loaded();
  check("the same member after a Sign out: the tab is as new", c.tabIsFor("m2") === "" && !/typed/.test(words()), words());
  session.clear();
  session.setItem("tp_forms", JSON.stringify({ deal: { at: clock, v: { amount: "typed" } } }));
  session.setItem("tp_place", JSON.stringify([["e1", { w: "m2", s: "companies", v: {} }]]));
  check("words with no name on the tab go, and where they were stays under its own", loaded().tabIsFor("m2") === null && !session.getItem("tp_forms") && !!session.getItem("tp_place"), words());
}

/* ---------- 2. every place that keeps something ---------- */
/**
 * file, what it writes, what that is. `days` and `says`: words a member typed, let go by a limit of the file's own, the longest it can be and
 * the line that sets it. Words a member typed belong in app/ui/keptText.ts, which has the limit; everything else here is no such words.
 */
type Place = [file: string, what: string, is: string, own?: { days: number; says: string }];
const PLACES: Place[] = [
  ["app/Root.tsx", "LOOK, me.ui2 && me.ui3 ? \"u3s\" : \"-\"", "which look the app has"],
  ["app/Root.tsx", "RESUME_KEY, id", "set-up was open again in this tab, by the member's id"],
  ["app/Root.tsx", "HINT, member ? \"1\" : \"0\"", "whether a member was signed in here"],
  ["app/Root.tsx", "\"tp_ref\", ref", "the code of the invite they came by"],
  ["app/claim/Claim.tsx", "\"tp_ref\", refCode", "the code of the invite they came by"],
  ["app/landing/Finder.tsx", "TRY_FN_KEY, f", "the function picked on the front page"],
  ["app/landing/beta.ts", "KEY, JSON.stringify(mem)", "the beta link they came by, and when"],
  ["app/landing/founding.ts", "KEY, String(mem)", "the day they opened the founding page"],
  ["app/landing/sent.ts", "KEY, JSON.stringify(mem)", "which kind of page they came from, and when"],
  ["app/onboard/AutoSetup.tsx", "ICP_SKIPPED, \"1\"", "a step was skipped"],
  ["app/onboard/kept.ts", "PAID_KEY, id", "the member's own id: set-up's last screen was still up"],
  ["app/post/Billing.tsx", "BANNER_KEY, end", "the day of a banner they closed"],
  ["app/post/Moves.tsx", "POSTING_SEEN, JSON.stringify([...readSeen().filter((x) => x !== seatId), seatId].slice(-50))", "ids of postings they opened"],
  ["app/post/NextMove.tsx", "store offKey(k), String(Date.now())", "when a card was put off"],
  ["app/post/ProOffer.tsx", "key, \"1\"", "an offer was shown"],
  ["app/post/Seats.tsx", "store fnKey, \"1\"", "a hint was closed"],
  ["app/post/TopBar.tsx", "RADAR_LATEST, JSON.stringify({ who, day: latest.day, n: latest.n })", "a day and a count"],
  ["app/post/TopBar.tsx", "RADAR_SEEN, day.day", "a day"],
  ["app/post/TradingPost.tsx", "store \"tp_last_visit\", new Date().toISOString()", "the time of the last visit"],
  ["app/post/TradingPost.tsx", "store \"tp_nav_collapsed\", on ? \"1\" : \"0\"", "the menu is narrow"],
  ["app/post/TradingPost.tsx", "store presetOffKey(me), [...new Set([...presetsOff(me), ...dropped])].join(\",\")", "names of filters switched off"],
  ["app/post/TradingPost.tsx", "store doneKey, [...new Set([...had, ...done])].join(\",\")", "names of steps done"],
  ["app/post/TradingPost.tsx", "store openedKey, JSON.stringify(next)", "ids of lists, and when they were opened"],
  ["app/post/TradingPost.tsx", "store \"tp_keys_off\", off ? \"1\" : \"0\"", "shortcuts are off"],
  ["app/post/TradingPost.tsx", "document.cookie = on ? \"rn_as_member=1", "See what members see, for a day"],
  ["app/post/clayClient.ts", "document.cookie = \"rn_clay_back=", "lets a cookie go"],
  ["app/post/hooks.ts", "key, value", "the shared writer: each use of it is a line of its own here"],
  ["app/post/hooks.ts", "store key, \"1\"", "a card was closed"],
  ["app/post/journey.ts", "KEY(memberId), JSON.stringify([...s])", "names of steps seen"],
  ["app/post/lastCounts.ts", "KEY(member), JSON.stringify(k)", "counts"],
  ["app/post/ui.tsx", "SPENT_KEY, \"1\"", "a note was shown"],
  ["app/post/session/Session.tsx", "FRESH, \"1\"", "Google was just connected, and who it found is not shown yet"],
  ["app/post/ui3/firstday/FirstHome.tsx", "slackOff(c.me.id), \"1\"", "Not now, on the first Home's Slack card"],
  ["app/ui/keptText.ts", "DAYS, JSON.stringify(d)", "the day each kept text began"],
  ["app/ui/keptText.ts", "key, value", "typed words, under the limit in that file"],
  ["app/ui/keptText.ts", "key, JSON.stringify(keep)", "typed words, under the limit in that file"],
  ["app/ui/keepForm.ts", "FORMS_KEY, JSON.stringify(j)", "words typed in a form, never pasted ones, gone 5 minutes before 12 hours", { days: 0.5, says: "const KEEP_MS = 12 * 3_600_000;" }],
  ["app/ui/onceId.ts", "KEY, JSON.stringify({ w: markOf(), open: open ?? {} })", "whose they are, ids of taps and a number for each, never the words"],
  ["app/ui/keptText.ts", "TAB, me.mark", "whose tab it is: the member's id and how many times someone signed out"],
  ["app/ui/keptText.ts", "OUTS, String((Number(said(OUTS)) || 0) + 1)", "how many times someone signed out"],
  ["app/ui/sortCore.ts", "store { key, dir: live && live.key === key ? (live.dir === \"asc\" ? \"desc\" : \"asc\") : firstDir(c.kind) }", "the column a table is sorted by"],
  ["app/ui/sortCore.ts", "store null", "the column a table is sorted by"],
  ["app/ui/sortable.tsx", "STORE + storageKey, JSON.stringify(s)", "the column a table is sorted by"],
  ["app/ui/whoseTab.ts", "LOST, JSON.stringify({ who: owner, line: lost })", "the name of a switch that may not have saved, in Merlin's words, until the tab is looked at"],
  ["app/ui/whoseTab.ts", "k, v", "the member's id, and who is signed in"],
  ["app/landing/skin/LandingPreview.tsx", "TRY_FN_KEY, f", "the function picked on the front page"],
  ["app/oauth/consent/connectReturn.ts", "KEY, JSON.stringify({ r, at: Date.now() })", "an app's sign-in request, for 30 minutes"],
  ["app/post/admin2/Portal.tsx", "TAB_KEY, to", "the admin page's section"],
  ["app/post/evidence/Evidence.tsx", "k, v", "the page's own writer: each use of it is a line of its own here"],
  ["app/post/evidence/Evidence.tsx", "store memberKey, at ? JSON.stringify(at) : null", "a case study's id and the step it is on"],
  ["app/post/evidence/Evidence.tsx", "store `${memberKey}:skip`, \"1\"", "the first look is over"],
  ["app/post/evidence/Evidence.tsx", "store memberKey, null", "lets the step go"],
  ["app/post/find/lists.ts", "FAV_KEY, JSON.stringify(ids.slice(0, 50))", "ids of lists"],
  ["app/post/network/googleStart.ts", "WENT, String(Date.now())", "when they went to Google's page, until they are back"],
  ["app/post/network/googleStart.ts", "PODS_NO, markOf()", "whose no it is to names from Google in their pods, and no words"],
  ["app/post/pipeline/Board.tsx", "store MODE_KEY, mode", "list or board"],
  ["app/post/pods/PodsPage.tsx", "MEMORY_KEY, JSON.stringify(remember(loadMemory(), s, new Date().toISOString()))", "ids of pods, and when they were opened"],
  ["app/post/seatsPage/SeatsData.tsx", "store colsKey(me.id), JSON.stringify(next)", "names of columns shown"],
  ["app/post/seatsPage/SeatsPage.tsx", "landedKey(id), \"1\"", "the page was opened"],
  ["app/post/send/Send.tsx", "document.cookie = \"rn_send_back=", "lets a cookie go"],
  ["app/post/shell/Bell.tsx", "SEEN_KEY, JSON.stringify(v)", "what the bell last said, in Merlin's words"],
  ["app/post/ui3/ConfirmQueue.tsx", "SKIP_KEY(memberId), JSON.stringify([...s].slice(-300))", "ids of facts skipped"],
  ["app/post/ui3/Day1.tsx", "DONE_SEEN(c.me.id), \"1\"", "a card was seen"],
  ["app/post/ui3/HomeLoop.tsx", "\"tp_first_target\", entry", "id of the first target, once Home has named it"],
  ["app/post/ui3/HomeMoves.tsx", "key, \"1\"", "a card was shown"],
  ["app/post/ui3/HomeMoves.tsx", "FREE_OFF_KEY, today()", "a day"],
  ["app/post/ui3/Journey.tsx", "SEEN(id), JSON.stringify(keys)", "names of steps seen"],
  ["app/post/ui3/Journey.tsx", "CLOSED(c.me.id), k", "the name of a card they closed"],
  ["app/post/ui3/Shell.tsx", "store RAIL_KEY, v", "the menu is narrow"],
  ["app/post/ui3/planSaid.tsx", "KEPT, JSON.stringify(v)", "Merlin's own line with its Undo, for minutes"],
  ["app/post/ui3/skinArt.tsx", "ART_KEY, v", "which drawings are shown"],
  ["app/post/workbench/CompaniesWorkbench.tsx", "store colsKey(me.id, type), JSON.stringify(next)", "names of columns shown"],
  ["app/post/ui3/look2/SiteSteps.tsx", "BUILT(c.me.id), key", "the step a card was on"],
  ["app/post/ui3/look2/site/model.ts", "KEY(id), JSON.stringify(at)", "the screen a website's steps were on"],
  ["app/post/ui3/companies/Page.tsx", "store \"co_new\", \"1\"", "the member has the new Companies page"],
  ["app/post/ui3/companies/Page.tsx", "store `co_face_${me.id}`, x", "cards or table"],
  ["app/post/ui3/companies/Page.tsx", "store `co_cols_${me.id}`, JSON.stringify(x)", "names of columns shown"],
  ["app/post/ui3/work/community/FractionalsView.tsx", "CARDS_KEY, String(n)", "how many cards are shown"],
  ["app/post/ui3/work/evidence/EvidencePage.tsx", "k, v", "the page's own writer: each use of it is a line of its own here"],
  ["app/post/ui3/work/evidence/EvidencePage.tsx", "store `${memberKey}:skip`, \"1\"", "the first look is over"],
  ["app/post/ui3/work/evidence/EvidencePage.tsx", "store memberKey, null", "lets the step go"],
  ["app/post/ui3/work/evidence/EvidencePage.tsx", "store memberKey, at ? JSON.stringify(at) : null", "a case study's id and the step it is on"],
  ["app/post/ui3/work/pipeline/PipelinePage.tsx", "VIEW_KEY, v", "list or board"],
  ["app/post/ui3/work/evidence/cases/BuildWith.tsx", "KEY, JSON.stringify(x)", "which app they opened, and when"],
];
const now = allWrites();
const name = (f: string, w: string) => `${f}  ${w}`;
const listed = new Set(PLACES.map(([f, w]) => name(f, w)));
const fresh = [...new Set(now.map((x) => name(x.file, x.what)))].filter((x) => !listed.has(x));
check("every place that keeps something in the browser is on the list. If a member typed it, keep it with app/ui/keptText.ts; if not, say here what it is", !fresh.length, fresh);
const seen = new Set(now.map((x) => name(x.file, x.what)));
const gone = PLACES.map(([f, w]) => name(f, w)).filter((x) => !seen.has(x));
check("and nothing on the list is gone", !gone.length, gone);
check("each says what it keeps", PLACES.every((p) => p[2].length > 3), PLACES.filter((p) => p[2].length <= 3));
check("a limit of a file's own is 30 days or less, and is in the file", PLACES.every((p) => !p[3] || (p[3].days <= 30 && readFileSync(join(import.meta.dirname, "..", p[0]), "utf8").includes(p[3].says))));
check(
  "the search finds a write however it is written",
  ["window.localStorage.setItem(\n  K, text)", "s?.setItem('a', b)", "localStorage.words = text;", 'sessionStorage["words"] = text;', "const d = indexedDB.open('x');", "document.cookie = `w=${text}`;", "store.set('w', text)", 'window.localStorage["setItem"]("w", text)', "caches.open('w')"].every((x) => writesIn(x).length === 1) && !writesIn("// localStorage.setItem(a, b)\n/* sessionStorage.setItem(c, d) */ localStorage.getItem('a'); if (localStorage.x === 1) go();").length,
);

console.log(bad ? `\n${bad} failed` : "\nAll good");
process.exit(bad ? 1 : 0);
