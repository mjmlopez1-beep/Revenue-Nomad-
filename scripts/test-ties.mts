/**
 * Who really knows whom (owner, Dec 23, 2026): ways in rest on evidence, each person the member knows has their own path,
 * a contact of the same name is asked about once, and a fractional in a seat there now is caught up with, never asked for an
 * introduction. Every company, person and address is made up (scripts/tiesWorld.mts).
 *
 *   npx tsx scripts/test-ties.mts
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CO, ME, OTHER, ROWAN_MAIL, TOK, tiesEnv, writeTies } from "./tiesWorld.mts";

let fails = 0;
const check = (name: string, ok: boolean, saw?: unknown) => {
  if (!ok) fails++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || saw === undefined ? "" : `\n     saw ${JSON.stringify(saw)?.slice(0, 700)}`}`);
};
const logs: string[] = [];
for (const k of ["log", "warn", "error", "info"] as const) {
  const was = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    if (typeof a[0] !== "string" || !/^(ok  |FAIL|all )/.test(a[0])) logs.push(a.map(String).join(" "));
    was(...a);
  };
}

const dir = mkdtempSync(path.join(tmpdir(), "ties-"));
writeTies(dir);
Object.assign(process.env, tiesEnv(dir));

const P = await import("../lib/paths/index");
const W = await import("../lib/paths/ways");
const Tie = await import("../lib/paths/ties");
const Rec = await import("../lib/company/record");
const T = await import("../lib/table");
const Now = await import("../lib/seatNow");
const Note = await import("../lib/moveNote");
const Moves = await import("../lib/moves");
const Google = await import("../lib/google/index");
const RT = await import("../lib/paths/types");
const Opp = await import("../lib/opportunity");
const OppV = await import("../app/post/ui3/oppView");
const Rel = await import("../app/post/ui3/relmapModel");
const Mod = await import("../app/post/ui3/model");
const Jobs = await import("../lib/mcp/jobs");
const Tools = await import("../lib/mcp/tools");
const McpWays = await import("../lib/mcp/ways");
const Co = await import("../app/post/ui3/coIntel");
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const pub = T.tableInternals.pubId as (id: string) => string;
const known = async (t: string = TOK.me): Promise<Any> => P.knownView(t);
const way = async (id: string, t: string = TOK.me): Promise<Any> => W.wayIn(t, pub(id));
const chains = (v: Any): string[] => (v?.routes ?? []).map((r: Any) => r.nodes.map((n: Any) => n.label).join(" > "));
const head = async (id: string, name: string): Promise<Any> => Rec.routeWay(name, await way(id), "Sales");
const counts = async (): Promise<Any> => ((await P.pathsView(TOK.me)) as Any).counts;
const ctx = async (who: string): Promise<Any> => ({ member: (await T.loadSeed()).members.find((m: Any) => m.id === who), origin: "https://post.example.com" });
const CONNECTORS = /Casey|Jesse|Logan|Robin/;
const INTRO_ASK = /introduc(?:e|ing|tion)[^.?!]*\?|\bintro\b|who (?:decides|owns|hires)|decision maker/i;

/* ---------- 1. true introductions ---------- */
{
  const beam = await way(CO.beam);
  check("a very large employer in common is no way in: none of the four connections there leads to Northbeam", !chains(beam).some((c) => CONNECTORS.test(c)), chains(beam));
  check("an employer whose size nobody knows is no way in", !chains(await way(CO.fern)).some((c) => /Taylor/.test(c)), chains(await way(CO.fern)));
  const quill = chains(await way(CO.quill));
  check("two people there now at a company of 11 to 50 do know each other: that way in is kept", quill.some((c) => /^You > Emery Forgemade > Sasha Quillmade/.test(c)), quill);
  const n = await counts();
  check("the counts follow the same rule: Northbeam and Fernway count no way in, Quillstone counts one", !n[pub(CO.beam)] && !n[pub(CO.fern)] && n[pub(CO.quill)]?.n === 1, n);
  const h = await head(CO.quill, "Quillstone Media");
  check("a long shot through two people is never the headline", !/introduce|knows/i.test(h.head) && !/Emery/.test(h.head), h);
}

/* ---------- 2. the words ---------- */
{
  const r = (await way(CO.quill)).routes.find((x: Any) => x.nodes[1]?.label === "Emery Forgemade");
  const line = Tie.wayLine(r);
  check('"knows" names the next person, never the one after', line === "You're connected with Emery, who knows Sasha." && !/Ines/.test(line), line);
  const base = { src: "linkedin", type: "Good path", way: "Good path", between: 1, links: [{ words: "x" }, { words: "y" }] };
  const past = { ...base, nodes: [{ label: "You" }, { label: "Kit Larchmade", at: "held", seat: "Fractional CMO", sub: "Held their fractional Marketing seat" }, { label: "Wren Oakmade" }] } as Any;
  const now = { ...past, nodes: [{ label: "You" }, { ...past.nodes[1], at: "holds" }, { label: "Wren Oakmade" }] } as Any;
  check("no evidence, no claim: a past holder is said by their seat", Tie.wayLine(past) === "You know Kit, who was their Fractional CMO." && !Tie.canIntroduce(past), Tie.wayLine(past));
  check("a holder in their seat is caught up with and never introduces", Tie.catchUpRoute(now) && !Tie.canIntroduce({ ...now, links: [{ words: "x" }, { words: "y", knows: true }] }) && Tie.wayLine(now) === "Kit is their Fractional CMO now." && Tie.wayLine({ ...now, nodes: [now.nodes[0], { ...now.nodes[1], met: true }, now.nodes[2]] }) === "You know Kit, who is their Fractional CMO now.", Tie.wayLine(now));
  // Owner, Dec 23, 2026: "Catch up with" only for someone the member has been in touch with, else "Say hello to". One answer everywhere.
  const met = { ...now, nodes: [now.nodes[0], { ...now.nodes[1], met: true }, now.nodes[2]] } as Any;
  const says = (r: Any): string[] => {
    const rt = RT.routeTextOf(r);
    const opp = Opp.nextOf({ way: OppV.wayOfRoute({ ...r, level: "warm" }, null, null), name: "Acme", c: {} as Any });
    return [Rec.routeWay("Acme", { routes: [r], locked: false } as Any, "Sales")?.button, Rel.primaryOf(r, null).label, Mod.routeLines(rt, "Acme").act, Mod.askOf({ direct: false, hiringNow: false, src: "linkedin", route: rt } as Any, "Kit").l, opp.label].map(String);
  };
  check("never in touch: Say hello to Kit on the card, the map, Warm Paths and Companies", says(now).every((x) => x === "Say hello to Kit"), says(now));
  check("in touch: Catch up with Kit on the same surfaces", says(met).every((x) => x === "Catch up with Kit"), says(met));
  const who = (tie: string | undefined): Any => ({ kind: "holder", seatId: "s", fn: "Sales", role: null, name: "Kit Larchmade", member: true, invite: null, email: null, now: true, ...(tie ? { tie } : {}) });
  check("a move's summary follows the same tie", ([["well", "Catch up with Kit"], ["quiet", "Catch up with Kit"], ["never", "Say hello to Kit"], [undefined, "Say hello to Kit"]] as const).every(([t, w]) => Opp.nextOf({ way: Opp.wayOfMove({ way: who(t) } as Any), name: "Acme", c: {} as Any }).label === w));
  const person = (x: Any): Any => ({ way: { kind: "know", person: { name: "Kit Larchmade", title: "Fractional CRO", email: null, warmth: "New", last: null, meetings: 0, emails: 0, dm: false, google: false, src: ["linkedin"], seat: { id: "s", fn: "Sales", now: true }, ...x } } });
  const opp = (x: Any) => Opp.nextOf({ way: Opp.wayOfMove(person(x)), name: "Acme", c: {} as Any }).label;
  check("someone they know in the seat now is never asked for an intro", opp({}) === "Say hello to Kit" && opp({ meetings: 2, last: "2026-12-01" }) === "Catch up with Kit", [opp({}), opp({ meetings: 2 })]);
  check("two or more in between and a long shot: no introduction, no headline", !Tie.canIntroduce({ ...past, between: 2, way: "Long shot", links: [{ words: "x" }, { words: "y", knows: true }, { words: "z" }] } as Any) && !Tie.headlineRoute({ ...past, between: 2, way: "Long shot" } as Any));
}
for (const [raw, want] of [
  ["Holds their fractional Growth seat", "Fractional Growth"],
  ["Fractional CGO", "Fractional CGO"],
  ["Co-Founder and Chief Executive Officer", "Co\u2060-\u2060Founder and CEO"],
  ["Regional Manager, Marketplace Operations", "Regional Manager"],
] as const) check(`the picture's title: "${raw}"`, Tie.picTitle(raw) === want, Tie.picTitle(raw));
{
  const long = Tie.picTitle("Senior Transformation Partnerships Director of Everything") ?? "";
  check("a long title is cut between words, never inside one", long.replace("…", "").split(" ").every((w) => "Senior Transformation Partnerships Director of Everything".split(" ").includes(w)), long);
}

/* ---------- 3. one answer to "is it going now" ---------- */
{
  const g = Now.goingNow;
  check("Active, Ongoing, or a start and no end is going; an end month, a locked one, Ended or Closed is past", g("Active", null, null) && g(null, null, "Ongoing") && g(null, "2024-02", null) && !g(null, "2024-02", "2024-08") && !g(null, "2024-02", null, true) && !g("Ended", "2024-02", null) && !g("Closed", null, null));
  check("no start, no end and no status is past, and undated; nothing else is undated (owner, Dec 23, 2026)", !g(null, null, null) && Now.undatedSeat(null, null, null) && !Now.undatedSeat("Active", null, null) && !Now.undatedSeat("Ended", null, null) && !Now.undatedSeat(null, "2024-02", null) && !Now.undatedSeat(null, null, "2024-08") && !Now.undatedSeat(null, null, "Ongoing") && !Now.undatedSeat(null, null, null, true));
  check("one rule, two answers: no dates reads as past and ranks as now; a real end reads and ranks as past", Now.ranksNow(null, null, null) && !Now.goingNow(null, null, null) && Now.ranksNow("Active", null, null) && Now.ranksNow(null, "2024-02", null) && !Now.ranksNow(null, null, "2024-08") && !Now.ranksNow("Ended", null, null) && !Now.ranksNow(null, null, null, true));
  check("only a record that says so proves two people were there together", !Now.statedNow(null, null) && Now.statedNow("Active", null) && Now.statedNow(null, "Ongoing"));
  const e = (status: string | null, end: string | null) => ({ id: "e", cells: { operator: { s: "value", v: "Rowan Ellismade" }, ...(status ? { status: { s: "value", v: status } } : {}), ...(end ? { end: { s: "value", v: end } } : { end: { s: "empty" } }) }, people: [] });
  const cases = [["Active", null], [null, null], [null, "2024-08"], ["Ended", null], [null, "Ongoing"]] as const;
  check("the page and the connector read the same rule", cases.every(([s, x]) => { const l = Co.seatsOf({ c: { id: "c", people: [] }, engs: [e(s, x)] } as Any, "Sales")[0]; return l?.active === Now.seatGoing(e(s, x) as Any) && !!l?.undated === Now.seatUndated(e(s, x) as Any) && Co.peerLine(l) === Now.seatPeer(e(s, x) as Any); }));
}

/* ---------- 4. "Is this your contact?" ---------- */
{
  const k = await known();
  const ask = (n: string) => k.asks?.find((a: Any) => a.name === n);
  const rowan = ask("Rowan Ellismade");
  check("a titleless Other contact with the holder's full name is asked about, with the address", rowan?.options.length === 1 && rowan.options[0].email === ROWAN_MAIL, k.asks);
  check("two contacts of that name: which one, never a guess", ask("Jules Harpmade")?.options.length === 2, ask("Jules Harpmade"));
  check("until the member answers, nobody is matched by the name alone", !k.holders?.some((h: Any) => /Rowan|Jules/.test(h.name)) && !JSON.stringify(k.people).includes(ROWAN_MAIL));
  const seat = rowan.seats[0];
  const tok = rowan.options[0].token;
  check("the token is no address and no name", !/@|rowan/i.test(tok));

  await P.setSame(TOK.me, seat, null, false);
  check('"No" is remembered', !(await known()).asks?.some((a: Any) => a.name === "Rowan Ellismade"));
  await P.setSame(TOK.me, seat, null, true);
  check("Undo brings the question back", (await known()).asks?.some((a: Any) => a.name === "Rowan Ellismade"));

  const yes = (await P.setSame(TOK.me, seat, tok, false)) as Any;
  const holder = yes.holders?.find((h: Any) => /Rowan/.test(h.name));
  check('"Yes": the address and the last contact are theirs', holder?.email === ROWAN_MAIL && !!holder.last, yes.holders);
  check('"Yes" is remembered and never asked again', !(await known()).asks?.some((a: Any) => a.name === "Rowan Ellismade"));
  const v = await way(CO.beam);
  check("now the direct tie is the way in, first: You, the holder, who decides", chains(v)[0] === "You > Rowan Ellismade > Marlow Fennmade", chains(v));
  const h = await head(CO.beam, "Northbeam Labs");
  check("the card catches up with them", h.catchUp === true && h.button === "Catch up with Rowan" && h.head === "You know Rowan Ellismade, who works there now." && !/introduce/i.test(JSON.stringify(h)), h);
  // The button and the note read one tie, on every route to someone in their seat now.
  const all = (await Promise.all([CO.beam, CO.quill, CO.fern].map((c) => way(c)))).flatMap((x: Any) => x.routes).filter((r: Any) => Tie.catchUpRoute(r) && r.steps[0]?.note);
  check("the button and the note agree: only Say hello introduces the member", all.length > 0 && all.every((r: Any) => /\b(?:I'm|I am) [A-Z]\w+, a/.test(r.steps[0].note.body) === r.steps[0].title.startsWith("Say hello to ")), all.map((r: Any) => [r.steps[0].title, r.steps[0].note.body]));
  check("their seat has the title the People list has", h.nodes[1].sub === "Fractional CGO", h.nodes);
  const n = await counts();
  check("the count follows: one way in at Northbeam", n[pub(CO.beam)]?.n === 1, n[pub(CO.beam)]);
  check("nothing on any route to a holder in their seat asks for an introduction", v.routes.filter((r: Any) => Tie.catchUpRoute(r)).every((r: Any) => r.steps.every((s: Any) => !INTRO_ASK.test(`${s.title} ${s.detail} ${s.note?.body ?? ""}`)) && r.how.every((x: string) => !INTRO_ASK.test(x))), v.routes[0]);

  /* the answer is the member's alone */
  const other = JSON.stringify([await known(TOK.other), await way(CO.beam, TOK.other), await P.pathsView(TOK.other)]);
  check("another member sees nothing of it", !other.includes(ROWAN_MAIL) && !other.includes(tok) && !/"asks":\[\{/.test(other));
  const s = (await T.loadState()) as Any;
  check("Merlin's shared record is untouched", !JSON.stringify([s.values, s.ledger, s.unlocks]).includes(ROWAN_MAIL) && !JSON.stringify([s.values, s.ledger]).includes(tok));
  check("it is kept only under the member", !!s.network?.[ME]?.same?.length && !s.network?.[OTHER]?.same, Object.keys(s.network ?? {}));
  const out = JSON.stringify(await T.exportState());
  check("an export of Merlin has neither the address nor the answer", !out.includes(ROWAN_MAIL) && !out.includes(tok));
  const c = await ctx(ME);
  const tools = JSON.stringify([await McpWays.waysIn(c, { company_id: pub(CO.beam) }), await Tools.myAccount(c), await Jobs.prepMeeting(c, { company: pub(CO.beam) }), await Jobs.findClients(c, {} as Any), await Tools.getCompany(c, { company: pub(CO.beam) }), await Tools.todaysMoves(c)]);
  check("the connector never says the address, or that a Google contact is known", !tools.includes(ROWAN_MAIL) && !/You know Rowan/.test(tools));

  /* two of the name */
  const jules = (await known()).asks.find((a: Any) => a.name === "Jules Harpmade");
  const pick = jules.options.find((o: Any) => o.email.startsWith("jules@"));
  const after = (await P.setSame(TOK.me, jules.seats[0], pick.token, false)) as Any;
  check("the one the member picks is the one used", after.holders.find((x: Any) => /Jules/.test(x.name))?.email === "jules@harpgrowth.example", after.holders);
}

/* ---------- 5. two people the member knows, two paths ---------- */
{
  // A contacts file of the member's own: someone at Northbeam, beside Rowan in the seat there.
  await P.importContacts(TOK.me, "First Name,Last Name,Email,Company,Title\nPerry,Lanemade,perry@northbeamlabs.example,Northbeam Labs,Head of Operations\n");
  const v = await way(CO.beam);
  const c = chains(v);
  check("each person the member knows has a path of their own", c.some((x) => x.startsWith("You > Rowan Ellismade")) && c.some((x) => x.startsWith("You > Perry Lanemade")), c);
  check("two people the member knows are never chained", !c.some((x) => /Rowan/.test(x) && /Perry/.test(x)), c);
  check("their own people come before any other way in", c.slice(0, 2).every((x) => /^You > (Rowan|Perry)/.test(x)), c);
  await P.deleteContacts(TOK.me);
}

/* ---------- 6. a seat that ended ---------- */
{
  const kit = (await known()).asks.find((a: Any) => a.name === "Kit Larchmade");
  check("a past holder of the same name is asked about too", !!kit);
  await P.setSame(TOK.me, kit.seats[0], kit.options[0].token, false);
  const h = await head(CO.oak, "Oakmere Supply");
  check("the picture never draws a line from someone who left to who decides now", h.nodes.map((n: Any) => n.label).join(" > ") === "You > Kit Larchmade" && h.nodes[1].sub === "Past CMO", h.nodes);
  check("a past holder can be asked, and nothing says they work there now", h.button === "Ask Kit" && !/\bnow\b/.test(h.head) && !h.catchUp, h);
  const note = (await way(CO.oak)).routes[0].steps[0].note.body as string;
  check("the note asks what it was like there and, politely, for an introduction", /what (?:was it|it was) like/i.test(note) && /introduc/i.test(note), note);
}

/* ---------- 7. the message ---------- */
{
  const me = { name: "Avery Pagesmade", title: "Fractional CRO", function: "Sales" };
  const say = (x: Any) => Note.peerDraft({ name: "Rowan Ellismade", company: "Northbeam Labs", now: true, fn: "Growth", tie: "well", me, ...x });
  const versions = { "known well": say({}), "gone quiet": say({ tie: "quiet" }), "never met": say({ tie: "never" }), "on Merlin": say({ onMerlin: true }) };
  for (const [k, d] of Object.entries(versions)) {
    check(`${k}: never asks for an introduction or who decides`, !INTRO_ASK.test(d.body) && !/seat (?:is|be) open|replace|hiring/i.test(d.body), d.body);
    check(`${k}: asks how it is going, offers support outside their focus, to bring them in, and a call`, /how is it going/i.test(d.body) && /support you/i.test(d.body) && /outside your focus/i.test(d.body) && /bring you in/i.test(d.body) && /call/i.test(d.body), d.body);
    check(`${k}: no dashes, no tool words`, !/[—–]|\bAI\b/.test(d.body + d.subject));
  }
  check("on Merlin already: no connect line", !/connect on Merlin/i.test(versions["on Merlin"].body) && /connect on Merlin/i.test(versions["known well"].body));
  check("never met: says who the member is first", /I'm Avery/.test(versions["never met"].body) && !/I'm Avery/.test(versions["known well"].body));
  check("no history is made up", !/again|last time|enjoyed|great to/i.test(Object.values(versions).map((d) => d.body).join(" ")));
  for (const fn of ["Sales", "Growth", "Marketing", "RevOps", "Finance", "Customer Success"]) for (const tie of ["well", "quiet", "never"]) if (INTRO_ASK.test(say({ fn, tie, me: { ...me, function: fn } }).body)) check(`${fn}, ${tie}`, false);
  check("whatever the function or the tie, no message to a holder in their seat asks for an introduction", true);

  const { draftMessage } = await import("../lib/messagesDraft");
  const dm = (now: boolean) => draftMessage({ reason: "intro", to: "Rowan", me: { first: "Avery", name: "Avery Pagesmade", title: "Fractional CRO", clients: null }, seat: "the fractional CGO seat", fn: "Growth", company: "Northbeam Labs", now });
  check("Messages: \"Ask for an intro\" to a holder in their seat writes the catch-up; to one who left, the ask", /How is it going with them\?/.test(dm(true)) && !INTRO_ASK.test(dm(true)) && !/connect on Merlin/i.test(dm(true)) && /introducing me/.test(dm(false)), dm(true));

  /* the connector writes the same one */
  const c = await ctx(ME);
  const d = (await Jobs.draftOutreach(c, { person_id: pub("e_tiesrowan") })) as Any;
  const got = d.draft?.body ?? "";
  check("the connector's draft to a holder in their seat is the catch-up", /how is it going/i.test(got) && !INTRO_ASK.test(got) && /Fractional CGO now/.test(d.about_them), d);
  const p = (await Jobs.draftOutreach(c, { person_id: pub("e_tieskit") })) as Any;
  check("and to one who left, the question about their time there", /introduc/i.test(p.draft?.body ?? "") && /was their Fractional CMO/.test(p.about_them), p);
  const paths = Tools.warmPaths((await (await import("../lib/mcp/view")).memberView(c.member)).infos.find((i: Any) => i.c.id === pub(CO.beam)) as Any);
  check("get_company says they hold the seat now, never held", (paths[0] as Any).there_now === true && /holds the Growth seat now/.test(String((paths[0] as Any).who)), paths[0]);
  const gc = (await Tools.getCompany(c, { company: pub(CO.beam) })) as Any;
  check("get_company never calls the seat a past one either", !/past/i.test(`${gc.fit} ${gc.fit_reason}`), [gc.fit, gc.fit_reason]);
  // What counts as small (someone working there now at a small company, on the page: scripts/test-pages.mts).
  const Ev = await import("../lib/paths/evidence");
  check("200 people or fewer is the edge, and unknown or open ended is not small", Ev.isSmall("51–200") && Ev.isSmall("200") && !Ev.isSmall("201") && !Ev.isSmall("201–500") && !Ev.isSmall("1,001+") && !Ev.isSmall(null));
  // Warm Paths' rows: the person named is the one the button writes to, at every company.
  for (const [k, id] of Object.entries(CO)) {
    const h = await head(id, k);
    const p = Tie.wayPerson(h);
    if (p) check(`the row at ${k} names the person its button writes to`, h.button.endsWith(p.name.split(" ")[0]), [p.name, h.button]);
  }
  /* Home's move */
  const w = Moves.seatIsCurrent({ cells: { status: { s: "value", v: "Active" } } } as Any);
  check("a move's own check still reads the status", w);
}

/* ---------- 8. one rule, every count ---------- */
{
  const n = await counts();
  const all = await Promise.all(Object.values(CO).map(async (id) => ({ id, n: n[pub(id)]?.n ?? 0, warm: ((await way(id))?.routes ?? []).filter((r: Any) => r.between > 0 && r.src !== "fellow").length })));
  check("a company counts a way in exactly when its page shows one through a contact or connection of the member's", all.every((x) => x.n > 0 === x.warm > 0), all);
  const a = (await Tools.myAccount(await ctx(ME))) as Any;
  const line = String(a.smart_ways_in ?? "");
  const cos = ((await W.warmView(TOK.me)) as Any).warmCount.companies as number;
  check("Warm Paths never counts a company the shared rule gives no way into", cos >= 1 && cos <= Object.values(n).filter((x: Any) => x.n > 0).length, { cos, n });
  check("the connector's smart_ways_in counts what Warm Paths counts", new RegExp(`\\b${cos}\\b`).test(line), { line, cos });
}

/* ---------- 8b. a path never contradicts itself: its type and its band ---------- */
{
  const R = await import("../lib/paths/rank");
  const bad: unknown[] = [];
  let quiet = 0;
  for (const id of Object.values(CO) as string[]) {
    const v = (await W.wayIn(TOK.me, pub(id))) as Any;
    for (const r of v?.routes ?? []) {
      if (!r.links[0]?.none || r.src === "direct") continue;
      quiet++;
      if (r.way === "Warm intro" || (r.between > 0 && (r.type !== "Long shot" || r.way !== "Long shot"))) bad.push({ id, chain: r.chain, type: r.type, way: r.way });
    }
  }
  check("someone never in touch: no path through them is a Long shot by its type and a Warm intro by its band", quiet > 0 && bad.length === 0, { quiet, bad });
  // The best case there is: the strongest link after them, an open role, a recent hire, the best fit.
  const top = R.roundEst(R.estRaw({ links: [R.askStrength(R.evidenceStrength({ kind: "linkedin", since: "2026-01-01" }, Date.parse("2026-12-23")), true), 1], handoffs: 1, decides: true, openRole: true, recentHire: true, fit: 3 }));
  check("even with everything else in its favour, that path's band is Long shot", R.wayBandOf(top) === "Long shot", top);
}

/* ---------- 9. it goes with its source ---------- */
{
  // The LinkedIn file goes: only answers about its people go with it.
  await P.deleteConnections(TOK.me);
  check("an answer about a Google contact outlives the LinkedIn file", ((await T.loadState()) as Any).network?.[ME]?.same?.length > 0);
  await Google.disconnectAll(TOK.me);
  const s = (await T.loadState()) as Any;
  check("with their Google data, the answers go: nothing of it is left", !s.network?.[ME]?.same && !s.paths?.[ME]?.same && !JSON.stringify(s).includes(ROWAN_MAIL), s.network?.[ME]);
  const k = await known();
  check("and the pages know nobody by it any more", !k.holders?.length && !k.asks?.length && !(await counts())[pub(CO.beam)], k.holders);
}
check("no name, address or answer in the logs", !logs.some((l) => /Rowan|Jules|Kit Larch|ellisgrowth|harpgrowth/i.test(l)), logs.filter((l) => /Rowan|Jules|ellisgrowth/i.test(l)));

console.log(fails ? `${fails} failed` : "all ties checks passed");
process.exit(fails ? 1 : 0);
