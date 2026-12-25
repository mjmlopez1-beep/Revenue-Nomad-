/**
 * A deal's one next step (lib/dealNext.ts; owner's Pipeline brief, Dec 24, 2026: "one source for the next step").
 *
 *   npx tsx scripts/test-deal-next.mts      exits 1 on any failure
 *
 * Two places used to pick their own step, so one deal could say two things: "Book a meeting with Rhea" on Pipeline and
 * "Reply to Rhea" on the company's page, or "Follow up" on Pipeline where the member still had to answer (they had followed up
 * once at Sent, and the count is kept when the deal moves on). Every reader takes its words from one function now:
 *
 *   1   the words, at every stage and for everything that decides them: the line, the button, the plain step, the email's line
 *   2   the two readers of a deal, nextOf (app/post/pipeline/model.ts) and dealStep (app/post/ui3/dealState.ts), over every stage,
 *       follow-up count, answer, intro and paper: the line and the button always name one step
 *   3   one made-up deal walked through every stage on the server, and every page asked at each: the pipeline view, the board's
 *       line, the lists' button, the company's record and its top card, Home's row, the morning email and the connector
 *   4   no reader picks a step itself: the words are written in one file
 *
 * In process, on scripts/homeLoopWorld.mts. Every company and person is made up.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEALS, ID, PICKABLE, TOK, WORLD_UNSET, worldEnv, writeWorld } from "./homeLoopWorld.mts";
import type { PipelineRec, PipelineView, Stage } from "../lib/pipeline";

const ROOT = path.resolve(import.meta.dirname, "..");
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 900)}`}`);
};
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

const dir = mkdtempSync(path.join(tmpdir(), "rn-dealnext-"));
writeWorld(dir);
Object.assign(process.env, worldEnv(dir));
for (const k of WORLD_UNSET) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const N = await import("../lib/dealNext");
const P = await import("../lib/pipeline");
const MO = await import("../app/post/pipeline/model");
const DS = await import("../app/post/ui3/dealState");
const R = await import("../lib/company/record");
const { setPlanShow } = await import("../lib/soon");
type Facts = Parameters<typeof N.dealNext>[0];

/* ---------- 1. the words ---------- */
console.log("The words, at every stage");
{
  const CO = "Kestrel Bio";
  const rows: [string, Facts, string, string | null, string | null, string][] = [
    ["Target, someone known", { stage: "reach", who: "Priya", named: true }, "Write to Priya", null, "Write your note", "Follow up with Priya at Kestrel Bio"],
    ["Target, nobody known", { stage: "reach" }, "Write a note", null, "Write your note", "Follow up at Kestrel Bio"],
    ["Target, the way in known", { stage: "reach", way: "Ask Marcus" }, "Ask Marcus", "Ask Marcus", "Write your note", "Follow up at Kestrel Bio"],
    ["Target, a route chosen", { stage: "reach", route: true, way: "Ask Marcus" }, "Take the first step of your route", "Ask Marcus", "Take the first step of your route", "Follow up at Kestrel Bio"],
    ["Target, still locked", { stage: "reach", locked: true }, "Open the company, then write a note", null, "Write your note", "Follow up at Kestrel Bio"],
    ["An intro asked for", { stage: "sent", intro: { by: "Marcus", state: "asked", on: "Dec 3" } }, "Nudge Marcus, asked Dec 3", "Nudge Marcus", "Nudge your introducer", "Nudge Marcus about your intro at Kestrel Bio"],
    ["...they answered", { stage: "sent", intro: { by: "Marcus", state: "answered" } }, "Read what Marcus wrote", "Read the answer", "Read what your introducer wrote", "Read what Marcus wrote about Kestrel Bio"],
    ["...and the member wrote back", { stage: "sent", intro: { by: "Marcus", state: "back" } }, "Follow up with Marcus", "Follow up", "Follow up with your introducer", "Follow up with Marcus at Kestrel Bio"],
    ["...they said yes", { stage: "sent", intro: { by: "Marcus", state: "yes" } }, "Marcus said yes", "Follow up", "Follow up", "Marcus said yes at Kestrel Bio"],
    ["Sent", { stage: "sent", who: "Priya", named: true }, "Follow up with Priya", "Follow up", "Follow up", "Follow up with Priya at Kestrel Bio"],
    ["Sent, to a role", { stage: "sent", who: "the CEO" }, "Follow up with the CEO", "Follow up", "Follow up", "Follow up with the CEO at Kestrel Bio"],
    ["Sent, to nobody known", { stage: "sent" }, "Follow up", "Follow up", "Follow up", "Follow up at Kestrel Bio"],
    ["Sent, where Merlin can't see a reply", { stage: "sent", who: "Priya", named: true, ask: true }, "No reply seen. Did they reply?", "Follow up", "No reply seen. Did they reply?", "Follow up with Priya at Kestrel Bio"],
    ["Replied, they wrote last", { stage: "replied", who: "Priya", named: true, waits: true }, "Book a meeting with Priya when you write back", "Reply to Priya", "Book a meeting", "Book a meeting with Priya at Kestrel Bio"],
    ["...a role", { stage: "replied", who: "the CEO", waits: true }, "Book a meeting with the CEO when you write back", "Write back", "Book a meeting", "Book a meeting with the CEO at Kestrel Bio"],
    ["...nobody known", { stage: "replied", waits: true }, "Book a meeting when you write back", "Write back", "Book a meeting", "Book a meeting at Kestrel Bio"],
    ["Replied, and the member wrote back", { stage: "replied", who: "Priya", named: true }, "Follow up with Priya to book a meeting", "Follow up", "Book a meeting", "Follow up with Priya at Kestrel Bio to book a meeting"],
    ["Meeting, proposals open", { stage: "meeting", who: "Priya", named: true, sends: "proposal" }, "Send a proposal", "Follow up", "Send a proposal", "Send Kestrel Bio a proposal"],
    ["Meeting, contracts alone open", { stage: "meeting", who: "Priya", named: true, sends: "contract" }, "Send your contract", "Follow up", "Send your contract", "Send Kestrel Bio your contract"],
    ["Meeting, neither open", { stage: "meeting", who: "Priya", named: true, sends: null }, "Follow up with Priya", "Follow up", "Follow up", "Follow up with Priya at Kestrel Bio"],
    ["Meeting, a draft is there", { stage: "meeting", paper: { kind: "proposal" }, sends: null }, "Send the proposal", "Follow up", "Send the proposal", "Send Kestrel Bio a proposal"],
    ["Proposal", { stage: "proposal", who: "Priya", named: true }, "Check in on your proposal", "Follow up", "Check in", "Check in on your proposal to Kestrel Bio"],
    ["Proposal, a contract is out", { stage: "proposal", paper: { kind: "contract" } }, "Check in on your contract", "Follow up", "Check in", "Check in on your contract with Kestrel Bio"],
    ["The client signed the proposal", { stage: "proposal", paper: { kind: "proposal", mine: true } }, "Countersign the proposal", "Countersign it", "Countersign the proposal", "Countersign your proposal to Kestrel Bio"],
    ["The client signed the contract", { stage: "proposal", paper: { kind: "contract", mine: true } }, "Sign the contract: you are next", "Sign the contract", "Sign the contract: you are next", "Sign your contract with Kestrel Bio"],
    ["Won, no terms", { stage: "won" }, "Add the terms and your seat", "Open the deal", "Add it as your seat", "Follow up at Kestrel Bio"],
    ["Won, terms in", { stage: "won", terms: true }, "Add it as your seat", "Open the deal", "Add it as your seat", "Follow up at Kestrel Bio"],
    ["Won, seat confirmed", { stage: "won", terms: true, seat: true }, "Your seat here is confirmed", "Open the deal", null, "Follow up at Kestrel Bio"],
    ["Lost", { stage: "lost" }, "You can reopen this deal any time", "Open the deal", null, "Follow up at Kestrel Bio"],
    ["Not now", { stage: "notnow" }, "You can reopen this deal any time", "Open the deal", null, "Follow up at Kestrel Bio"],
    ["Went quiet", { stage: "quiet" }, "No reply after your follow-ups", "Open the deal", null, "Follow up at Kestrel Bio"],
  ];
  const off = (list: typeof rows) =>
    list.flatMap(([name, f, title, button, plain, at]) => {
      const n = N.dealNext(f);
      return n.title === title && n.button === button && n.plain === plain && N.nextAt(f, CO) === at ? [] : [{ name, got: [n.title, n.button, n.plain, N.nextAt(f, CO)] }];
    });
  // The pages a proposal and a contract are made and signed on are open here.
  setPlanShow({ soon: [] as never });
  const wrong = off(rows);
  check(`${rows.length} rows, every stage in them, word for word`, !wrong.length && new Set(rows.map((r) => r[1].stage)).size === P.STAGES.length, wrong);
  // "Coming soon", both of them: no step sends a member to a page that is closed. Signed by the client at Proposal, the line keeps saying whose turn it is.
  setPlanShow({ soon: ["proposals", "contracts"] as never });
  const shut: typeof rows = [
    ["Meeting, a draft is there", { stage: "meeting", who: "Priya", named: true, paper: { kind: "proposal" }, sends: null }, "Follow up with Priya", "Follow up", "Follow up", "Follow up with Priya at Kestrel Bio"],
    ["Sent, and the client signed", { stage: "sent", who: "Priya", named: true, paper: { kind: "contract", mine: true } }, "Follow up with Priya", "Follow up", "Follow up", "Follow up with Priya at Kestrel Bio"],
    ["Replied, and the client signed", { stage: "replied", who: "Priya", named: true, waits: true, paper: { kind: "proposal", mine: true } }, "Book a meeting with Priya when you write back", "Reply to Priya", "Book a meeting", "Book a meeting with Priya at Kestrel Bio"],
    ["The client signed the proposal", { stage: "proposal", paper: { kind: "proposal", mine: true } }, "Countersign the proposal", "Follow up", "Check in", "Check in on your proposal to Kestrel Bio"],
    ["The client signed the contract", { stage: "proposal", paper: { kind: "contract", mine: true } }, "Sign the contract: you are next", "Follow up", "Check in", "Check in on your contract with Kestrel Bio"],
  ];
  const wrongShut = off(shut);
  check("while Proposals and Contracts are coming soon, no button, email or tool sends a member to them", !wrongShut.length, wrongShut);
  setPlanShow({ soon: [] as never });
  const said = rows.flatMap(([, f]) => ((n) => [n.title, n.plain, N.nextAt(f, CO)])(N.dealNext(f)));
  check("no em dash, never \"them\", and no line opens with a bare It or This", said.every((t) => !t || (!/[\u2013\u2014]/.test(t) && !/\bwith them\b/.test(t) && !/^(It|This|That)\b/.test(t))), said);
  const buttons = rows.map(([, f]) => N.dealNext(f).button).filter((b): b is string => !!b);
  check("every button is two to four words", buttons.every((b) => b.split(" ").length >= 2 && b.split(" ").length <= 4), buttons);
  setPlanShow({ soon: ["proposals", "contracts"] as never });
}

/* ---------- 2. the two readers of a deal ---------- */
console.log("\nThe two readers, over every stage and everything that decides the step");
const TODAY = "2026-12-24";
const rec = (stage: Stage, o: Partial<PipelineRec> = {}): PipelineRec =>
  ({ id: "e1", company: "c1", name: "Kestrel Bio", stage, channel: "email", to: { label: "Priya Raman", name: "Priya Raman", role: "COO", google: false }, source: "record", merlinDefault: false, dates: { reach: "2026-12-01T09:00:00.000Z", ...(stage === "reach" ? {} : { sent: "2026-12-05T09:00:00.000Z" }), ...(["replied", "meeting", "proposal", "won"].includes(stage) ? { replied: "2026-12-15T09:00:00.000Z" } : {}) }, via: {}, how: null, due: "2026-12-22", follow: 0, next: null, fix: [], notes: [], log: [], value: null, pitch: null, monthly: null, createdAt: "2026-12-01T09:00:00.000Z", updatedAt: "2026-12-15T09:00:00.000Z", ...o }) as unknown as PipelineRec;
{
  /** What each button may stand beside: the same step, never another one. */
  const SAME: [RegExp, RegExp][] = [
    [/^(Reply to \w+|Write back)$/, / when you write back$/],
    [/^Read the answer$/, /^Read what \w+ wrote$/],
    [/^Nudge (\w+)$/, /^Nudge \w+(, asked \w+ \d+)?$/],
    [/^(Countersign it|Sign the contract)$/, /^(Countersign the proposal|Sign the contract: you are next)$/],
    [/^Follow up$/, /^(Follow up|No reply seen\. Did they reply\?|\w+ said yes$|Check in on your|Send (a|the|your) (proposal|contract)$)/],
    [/^Open the deal$/, /^(You can reopen this deal any time$|No reply after|Add |Your seat)/],
  ];
  /** The one line that keeps its words beside "Follow up": signed by the client, at Proposal, while the page the member signs on is "Coming soon". */
  const shut = (stage: Stage, paper: { kind: string; tone: string } | undefined, soon: readonly string[]) => stage === "proposal" && paper?.tone === "you" && soon.includes(`${paper.kind}s`);
  const intros = [undefined, { status: "asked" }, { status: "asked", repliedAt: "2026-12-16T09:00:00.000Z" }, { status: "asked", repliedAt: "2026-12-16T09:00:00.000Z", back: true }, { status: "made", yes: true }, { status: "declined" }] as const;
  const papers = [undefined, ...(["proposal", "contract"] as const).flatMap((kind) => (["draft", "live", "you", "done", "closed"] as const).map((tone) => ({ kind, tone, id: "p1", title: "x", state: "x", log: [] })))];
  let n = 0;
  const bad: unknown[] = [];
  const twice: unknown[] = [];
  for (const soon of [["proposals", "contracts"], ["proposals"], []] as const) {
    setPlanShow({ soon: [...soon] as never });
    for (const stage of P.STAGES)
      for (const follow of [0, 1, 2])
        for (const waits of stage === "replied" ? [true, false] : [undefined])
          for (const i of intros)
            for (const paper of papers)
              for (const to of [{ label: "Priya Raman", name: "Priya Raman", role: "COO" }, { label: "the CEO", name: null, role: "CEO" }, { label: "them", name: null, role: null }]) {
                const d = rec(stage, { follow, ...(waits === undefined ? {} : { waits }), ...(i ? { intro: { id: "i1", by: "Marcus Bell", askedAt: "2026-12-03T09:00:00.000Z", ...i } as never } : {}), ...(paper ? { paper: { ...paper, sentAt: null, openedAt: null, opens: 0, signedAt: null } as never } : {}), to: to as never });
                n++;
                const title = MO.nextOf(d, TODAY).title;
                const button = DS.dealStep(d);
                const pair = SAME.find(([b]) => button !== null && b.test(button));
                if (shut(stage, paper, soon) ? button !== "Follow up" || !/^(Countersign the proposal|Sign the contract: you are next)$/.test(title) : button === null ? stage !== "reach" : !pair || !pair[1].test(title)) bad.push([stage, follow, waits, i, paper?.kind, paper?.tone, title, button]);
                // The company's record says the button of the same deal, whichever page asks (at Target the way in names it).
                if (P.isOpen(stage) && button) {
                  const ask = i?.status === "asked" ? { id: "i1", who: "Marcus Bell", askedAt: "2026-12-03T09:00:00.000Z", at: "2026-12-16T09:00:00.000Z", state: !("repliedAt" in i) ? ("asked" as const) : ("answered" as const), ...("repliedAt" in i && !("back" in i) ? { waiting: true as const } : {}) } : i?.status === "made" ? { id: "i1", who: "Marcus Bell", askedAt: "2026-12-03T09:00:00.000Z", at: "2026-12-16T09:00:00.000Z", state: "made" as const } : null;
                  const s = R.nextStepOf({ name: d.name, status: R.statusOf(d, ask as never, TODAY), way: { kind: "write", nodes: [], head: "", button: "Write to Priya", route: null } as never, deal: d, today: TODAY });
                  if (s.label !== button) twice.push([stage, follow, waits, i, paper?.kind, paper?.tone, s.label, button]);
                }
              }
  }
  setPlanShow({ soon: ["proposals", "contracts"] as never });
  check(`${n.toLocaleString("en-US")} deals: the line and the button always name one step`, !bad.length, bad.slice(0, 5));
  check("...and the company's record says the same button", !twice.length, twice.slice(0, 5));
  const old = rec("replied", { follow: 1, waits: true });
  check("followed up once at Sent, then they reply: write back, on both (it said Follow up on one)", DS.dealStep(old) === "Reply to Priya" && MO.nextOf(old, TODAY).title === "Book a meeting with Priya when you write back", [DS.dealStep(old), MO.nextOf(old, TODAY).title]);
  check("a view kept from before this release (no `waits`): they wrote last until a note went out after", N.waitsOnMember(rec("replied", { follow: 1 }), "2026-12-10T09:00:00.000Z") && !N.waitsOnMember(rec("replied", { follow: 1 }), "2026-12-16T09:00:00.000Z") && !N.waitsOnMember(rec("sent")));
  check("the day it is due stays with the step: 2 days late; a signature is due today; a target has nothing sent", MO.nextOf(rec("sent"), TODAY).late === 2 && MO.nextOf(rec("sent"), TODAY).due === "Due Tue Dec 22, 2 days late" && MO.nextOf(rec("proposal", { paper: { kind: "contract", tone: "you" } as never }), TODAY).due === "Due today" && MO.nextOf(rec("reach"), TODAY).due === "Nothing sent yet", [MO.nextOf(rec("sent"), TODAY), MO.nextOf(rec("reach"), TODAY)]);
}

/* ---------- 3. every page, on the server ---------- */
console.log("\nOne deal walked through every stage, and every page asked");
{
  const T = await import("../lib/table");
  const PA = await import("../lib/pipelineActions");
  const RS = await import("../lib/company/records");
  const DL = await import("../lib/dayList");
  const LR = await import("../app/post/ui3/company/useRecord");
  const PM = await import("../app/post/ui3/company/pageModel");
  const TOOLS = await import("../lib/mcp/tools");
  const pub = T.tableInternals.pubId;
  const tok = TOK.LONG;
  const CO = "Stonebridge Ops";
  const cid = [...PICKABLE, ...DEALS].find((x) => x[1] === CO)![0] as string;
  const act = (a: Record<string, unknown>, who = tok) => PA.performPipeline(who, a as never);
  const DAY = 86_400_000;
  const edit = (f: (e: P.PipelineEntry, s: Awaited<ReturnType<typeof T.loadState>>) => void) => T.tableInternals.mutate((s) => f(s.pipeline![ID.LONG].entries.find((e) => e.companyId === cid)!, s));
  /** What each page says about the deal, right now. */
  const ask = async () => {
    const view = (await PA.pipelineViewFor(tok))! as PipelineView;
    const d = view.entries.find((e) => e.company === pub(cid))!;
    const record = (await RS.companyRecords(tok, [pub(cid)])).get(pub(cid))!;
    const today = MO.memberToday();
    const live = LR.liveRecord({ ...record, status: { ...record.status, at: "before" } }, view, false, today);
    const home = (await DL.homeDay(tok, "UTC"))!.follow.find((f) => f.entry === d.id) ?? null;
    const mail = (await PA.dueFollowUpsFor(ID.LONG)).find((f) => f.entryId === d.id) ?? null;
    const mcp = (await TOOLS.myPipeline({ member: { id: ID.LONG, token: tok } } as never)) as unknown as { entries: { entry_id: string; next_step?: string }[]; follow_ups_due: { entry_id: string; follow_up: string }[] };
    return {
      stage: d.stage,
      line: MO.nextOf(d, today, record.wayIn.button).title,
      list: DS.stepWords(record, d),
      record: record.nextStep.label,
      live: live.nextStep.label,
      top: PM.topOf({ name: CO, locked: false, record, deal: d, daysSince: () => 1 }).button,
      home: home?.button ?? null,
      mail: mail?.title ?? null,
      view: d.next,
      tool: mcp.entries.find((e) => e.entry_id === d.id)?.next_step ?? null,
      toolDue: mcp.follow_ups_due.find((e) => e.entry_id === d.id)?.follow_up ?? null,
      d,
    };
  };
  type Asked = Awaited<ReturnType<typeof ask>>;
  const oneButton = (x: Asked, b: string) => x.list === b && x.record === b && x.live === b && x.top === b && (x.home === null || x.home === b);
  const shown = (x: Asked) => ({ ...x, d: undefined });
  const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
  const day = (ms: number) => iso(ms).slice(0, 10);

  await edit((e) => Object.assign(e, { stage: "sent", dates: { reach: iso(-20 * DAY), sent: iso(-12 * DAY) }, lastOut: iso(-6 * DAY), follow: 1, due: day(-1 * DAY) }));
  let x = await ask();
  check("Sent, a day late: Follow up everywhere", oneButton(x, "Follow up") && x.line === "No reply seen. Did they reply?" && x.mail === "Follow up with Ola at Stonebridge Ops" && x.tool === "No reply seen. Did they reply by email?", shown(x));

  await act({ type: "pipeline.move", id: x.d.id, stage: "replied" });
  await edit((e) => Object.assign(e, { due: day(0), dates: { ...e.dates, replied: iso(-2 * DAY) } }));
  x = await ask();
  check("they reply, after one follow-up at Sent: Reply to Ola everywhere", x.d.follow === 1 && x.d.waits === true && oneButton(x, "Reply to Ola") && x.home === "Reply to Ola", shown(x));
  check("...and the line, the email and the connector name the same step", x.line === "Book a meeting with Ola when you write back" && x.mail === "Book a meeting with Ola at Stonebridge Ops" && x.view === "Book a meeting" && x.tool === "Book a meeting" && x.toolDue === "Book a meeting with Ola at Stonebridge Ops", shown(x));

  await act({ type: "pipeline.followed", id: x.d.id });
  x = await ask();
  check("the member writes back: Follow up everywhere, and nobody says reply again", x.d.waits === false && oneButton(x, "Follow up") && x.line === "Follow up with Ola to book a meeting", shown(x));

  await act({ type: "pipeline.move", id: x.d.id, stage: "meeting" });
  await edit((e) => Object.assign(e, { due: day(0) }));
  for (const [soon, line, mail] of [[["proposals", "contracts"], "Follow up with Ola", "Follow up with Ola at Stonebridge Ops"], [[], "Send a proposal", "Send Stonebridge Ops a proposal"]] as const) {
    setPlanShow({ soon: [...soon] as never });
    x = await ask();
    check(`Meeting, ${soon.length ? "proposals and contracts coming soon: nobody is told to send one, the email and the connector included" : "proposals open: send one"}`, oneButton(x, "Follow up") && x.line === line && x.mail === mail && (x.tool ?? "").startsWith(soon.length ? "Follow up" : "Send a proposal"), shown(x));
  }
  setPlanShow({ soon: ["proposals", "contracts"] as never });

  await act({ type: "pipeline.move", id: x.d.id, stage: "proposal" });
  await edit((e) => Object.assign(e, { due: day(-3 * DAY) }));
  x = await ask();
  check("Proposal: check in, everywhere", oneButton(x, "Follow up") && x.line === "Check in on your proposal" && x.mail === "Check in on your proposal to Stonebridge Ops" && x.tool === "Check in, overdue", shown(x));

  // The client signed: the member's own signature is next, and no page says anything else.
  await edit((_e, s) => {
    const at = iso(-1 * DAY);
    (s.documents ??= []).push({ id: "docnext1", memberId: ID.LONG, companyId: cid, title: "Services agreement", createdAt: at, updatedAt: at, sentAt: at, signers: [{ id: "sg1", name: "Ola Berg", email: "ola@example.com", signed: { at, name: "Ola Berg" } }, { id: "sg2", name: "Jordan Loopmade", email: "loop-long@example.com", sender: true }], fields: [], events: [] } as never);
  });
  x = await ask();
  // Home's own row for a signature ("Stonebridge Ops signed your contract") is older than this rule and says its own words.
  check("the client signed while Contracts is coming soon: no list, company page, email or tool sends the member to a closed page", oneButton({ ...x, home: null }, "Follow up") && x.line === "Sign the contract: you are next" && x.mail === "Check in on your contract with Stonebridge Ops" && x.view === "Check in, overdue" && x.d.paper?.tone === "you", shown(x));
  setPlanShow({ soon: ["proposals"] as never });
  x = await ask();
  check("the client signed the contract: Sign the contract everywhere (three pages said Follow up)", oneButton(x, "Sign the contract") && x.line === "Sign the contract: you are next" && x.mail === "Sign your contract with Stonebridge Ops" && x.view === "Sign the contract: you are next" && x.d.paper?.tone === "you", shown(x));
  const top = PM.topOf({ name: CO, locked: false, record: (await RS.companyRecords(tok, [pub(cid)])).get(pub(cid))!, deal: x.d, daysSince: () => 1 });
  check("...the company's page opens the contract", top.act === "sign" && top.head === "Stonebridge Ops signed your contract." && /case "sign":\s*\n\s*return deal\?\.paper \? openDealPaper\(c, deal\.paper\)/.test(src("app/post/ui3/company/Top.tsx")), top);
  setPlanShow({ soon: ["proposals", "contracts"] as never });
  await edit((_e, s) => void (s.documents = (s.documents ?? []).filter((d) => d.id !== "docnext1")));

  // `from`: the stage the page showed, as every page sends it. Without it a deal is never taken off Won.
  for (const [stage, view] of [["won", "Add it as your seat"], ["lost", null], ["notnow", null]] as const) {
    await act({ type: "pipeline.move", id: x.d.id, stage, from: x.d.stage });
    x = await ask();
    check(`${P.STAGE_WORDS[stage]}: no page asks for another note`, x.list === "Open the deal" && x.record === "" && x.view === view && x.home === null && x.mail === null, shown(x));
  }

  await act({ type: "pipeline.move", id: x.d.id, stage: "reach" });
  x = await ask();
  check("back at Target: the company's own way in, on the line and on every button", !!x.record && oneButton(x, x.record) && x.line === x.record && x.view === "Write your note", shown(x));

  // An intro asked for by name alone, in no conversation: its answer is found by the introducer's name, and every page finds it.
  const DANA = "tok-loop-dana-0001";
  await act({ type: "pipeline.sent", companyId: pub(cid), channel: "intro", intro: true, to: { name: "Dana Whitmade" }, from: "network", mark: true });
  x = await ask();
  check("an intro asked for: Nudge Dana everywhere", oneButton(x, "Nudge Dana") && /^Nudge Dana, asked /.test(x.line) && /^Nudge your introducer/.test(x.view ?? ""), shown(x));
  await new Promise((f) => setTimeout(f, 20));
  await T.perform(DANA, { type: "message.send", conversationId: "cvloopdana", text: "Happy to help there." } as never, "https://post.example.com");
  x = await ask();
  check("Dana answers: Read the answer everywhere", oneButton(x, "Read the answer") && x.line === "Read what Dana wrote" && x.view === "Read what your introducer wrote" && x.d.intro?.conversation === "cvloopdana", shown(x));
  await new Promise((f) => setTimeout(f, 20));
  await T.perform(tok, { type: "message.send", conversationId: "cvloopdana", text: "Thank you, Dana." } as never, "https://post.example.com");
  x = await ask();
  check("the member writes back: Follow up everywhere, and nothing says there is an answer to read", x.d.intro?.back === true && oneButton(x, "Follow up") && x.line === "Follow up with Dana", shown(x));
}

/* ---------- 4. one file ---------- */
console.log("\nOne file has the words");
{
  const READERS = ["app/post/pipeline/model.ts", "app/post/ui3/dealState.ts", "lib/company/record.ts", "lib/dayList.ts", "lib/pipeline.ts"];
  const code = (f: string) => src(f).replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
  const missing = READERS.filter((f) => !/from "(@\/lib|\.\.?)\/dealNext"/.test(src(f)));
  check("every reader takes its step from lib/dealNext.ts", !missing.length, missing);
  const own = READERS.flatMap((f) => [/Book a meeting/, /Reply to \$\{/, /"Write back"/, /(title|button): .*Check in on your/, /"Send (a proposal|your contract|the)/, /Read what \$\{/, /"Take the first step/].filter((re) => re.test(code(f))).map((re) => `${f} ${re}`));
  check("...and none writes one of its own", !own.length, own);
}

rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
