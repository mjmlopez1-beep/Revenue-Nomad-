/**
 * Made-up members for Money's screens (RN_MONEY): each one is a whole MoneySource, so the page, the pictures and the suite
 * (scripts/test-money-ui.mts) all work from the same records. Every name is made up, and every number on a screen is worked
 * out from these by lib/moneyPage.ts, never written here. The day is fixed: January 4, 2027.
 */
import { plusDays, sameDay } from "../lib/money";
import { readTerm } from "../lib/moneyBook";
import { joined } from "../lib/moneyLook";
import { NOBODY } from "../lib/moneySow/draft";
import { CHOICE, FIELD, Q, TAB } from "../lib/moneySow/words";
import type { BookTerm, MoneySource, SourceClient, SourceDeal, SowDraft, Suggestion } from "../lib/moneyTypes";

export const DAY = "2027-01-04";
const usd = (n: number) => Math.round(n * 100);
const site = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`;
let ids = 0;
export const client = (name: string, ...terms: Partial<BookTerm>[]): SourceClient => {
  const id = `c${++ids}`;
  return { id, name, from: "typed", at: "2026-12-20T09:00:00.000Z", terms: terms.map((t, k) => ({ id: `${id}t${k + 1}`, kind: "retainer", cents: 0, ...t, ...(t.replaces ? { replaces: `${id}${t.replaces}` } : {}) }) as BookTerm) };
};
export const deal = (name: string, more: Partial<SourceDeal>): SourceDeal => ({ id: `d-${name.split(" ")[0].toLowerCase()}`, name, cents: 0, start: "2027-02", ...more });
const base = (more: Partial<MoneySource>): MoneySource => ({ today: DAY, clients: [], deals: [], goal: [], suggestions: [], later: {}, real: {}, drafts: [], ...more });

/* the approved drawings' own case */
const now: Partial<BookTerm> = { cents: usd(8500), start: "2026-10-01", until: "2027-03-31", then: "monthly", notice: 30, signed: "2026-09-22" };
const coppervale = () => client("Coppervale Health", { cents: usd(6000), start: "2026-04-01", until: "2026-09-30", notice: 30 }, { ...now, replaces: "t1" });
const norwood = () => client("Norwood Dental", { cents: usd(4000), next: "2027-01-14", notice: 30, signed: "2026-10-14", start: "2026-10-14" });
const pinecrest = () => client("Pinecrest Labs", { kind: "project", cents: usd(15000), until: "2027-02-26", want: "retainer" });
/** Left before the year did. */
const gone = (): SourceClient => ({ ...client("Juniper Field", { cents: usd(5500), next: "2026-06-20", start: "2026-06-20", notice: 30 }), leaving: "2026-11-19" });
const larkfield = () => deal("Larkfield Energy", { cents: usd(12000), start: "2027-02", months: 6 });
const goal = (n: number, from = "2027-01") => [{ from, cents: usd(n) }];

/* forty clients: ten with names, thirty small ones, one proposal */
const named = () => [
  client("Alderbrook Labs", { cents: usd(9500), start: "2026-10-01", until: "2027-09-30", then: "monthly", notice: 30 }),
  coppervale(),
  client("Harborline Data", { cents: usd(8000), start: "2026-07-01", until: "2027-06-30", then: "ends", notice: 30 }),
  client("Birchwell Software", { cents: usd(7500), next: "2027-01-01", start: "2026-05-01", notice: 30 }),
  client("Dunmere Freight", { cents: usd(6000), start: "2026-09-01", until: "2027-02-28", then: "monthly", notice: 30 }),
  client("Juniper Field", { cents: usd(5500), next: "2027-01-20", start: "2026-06-20", notice: 30 }),
  client("Kestrel Bio", { cents: usd(5000), start: "2026-12-01", until: "2027-05-31", then: "monthly", notice: 30 }),
  norwood(),
  client("Millbrook AI", { cents: usd(3800), next: "2027-01-01", start: "2026-03-01", notice: 60 }),
  client("Harrow Foods", { cents: usd(3500), start: "2026-08-01", until: "2027-07-31", then: "monthly", notice: 30 }),
];
const FIRST = ["Aspen", "Briar", "Cedar", "Dover", "Ember", "Fenway", "Glade", "Heron", "Iris", "Jasper"];
const LAST = ["Clinics", "Robotics", "Foods"];
const small = () =>
  Array.from({ length: 30 }, (_, i) => {
    const cents = usd(800 + ((i * 37) % 25) * 100);
    const name = `${FIRST[i % 10]} ${LAST[Math.floor(i / 10)]}`;
    const day = String((i % 28) + 1).padStart(2, "0");
    if (i % 3) return client(name, { cents, next: `2027-01-${day}`, start: `2026-04-${day}`, notice: 30 });
    return client(name, { cents, start: "2026-06-01", until: plusDays(sameDay("2027-02-01", i % 10), -1), then: i % 2 ? "ends" : "monthly", notice: 30 });
  });

const seat = (name: string, line: string, term: Suggestion["term"] = null): Suggestion => ({ id: `seat:${name.split(" ")[0].toLowerCase()}`, client: false, from: "seat", face: { name, short: name.split(" ")[0], company: null, site: site(name) }, line, term, shared: !!term });
const locked = (name: string, n: number) => client(name, { cents: usd(n), start: "2027-01-01", until: "2027-12-31", then: "monthly", notice: 30 });

/** A deal won with everything on it, as the server hands it over (lib/moneyWins.ts): one agreement with its client, signed, that nobody has looked at in Money yet. */
const fresh = (d: SourceDeal, on?: SourceClient): SourceClient => {
  const r = readTerm(null, { kind: d.once ? "project" : "retainer", amount: d.cents / 100, start: d.start, months: d.months ?? null }, { id: `mt_${d.id}`, name: d.name, today: DAY });
  if (!r.ok) throw new Error(r.say);
  const c = on ?? { id: `mc_${d.id}`, name: d.name, from: "won" as const, dealId: d.id, at: "2027-01-03T14:00:00.000Z", terms: [] };
  return { ...c, terms: [...c.terms, joined(c.terms, { ...r.term, deal: d.id, fresh: true }, DAY)] };
};
/** A deal won with something missing. */
const won = (name: string, term: Suggestion["term"]): Suggestion => ({ id: deal(name, {}).id, client: false, from: "won", face: { name, short: name.split(" ")[0], company: null, site: null }, line: "You won this in January", term, shared: false });

const draft = (id: string, name: string, file: string, term: Partial<BookTerm>, rows: SowDraft["rows"], asks: SowDraft["asks"] = []): SowDraft => ({ id, at: "2027-01-04T15:00:00.000Z", from: "sow", file, name, site: site(name), term, rows, asks });
export const DRAFTS: SowDraft[] = [
  draft("s1", "Coppervale Health", "Coppervale SOW.pdf", { kind: "retainer", ...now }, [
    { k: "amount", label: "Pays you", value: "$8,500 a month", page: 2, words: "Client will pay Consultant a fixed monthly retainer of $8,500." },
    { k: "until", label: "Locked in until", value: "March 31, 2027", page: 1, words: "The initial term runs through March 31, 2027." },
    { k: "then", label: "After that", value: "Month to month", page: 1, words: "After the initial term this SOW continues month to month." },
    { k: "notice", label: "Notice to opt out", value: "30 days", page: 4, words: "Either party may end this SOW with thirty (30) days' written notice." },
    { k: "signed", label: "Signed", value: "September 22, 2026", page: 6, words: "Date: September 22, 2026" },
  ]),
  draft("s2", "Norwood Dental", "Norwood agreement.pdf", { kind: "retainer", cents: usd(4000), next: "2027-01-14", start: "2026-10-14", signed: "2026-10-14" }, [
    { k: "amount", label: "Pays you", value: "$4,000 a month", page: 1, words: "The fee is $4,000 per month." },
    { k: "until", label: "Locked in until", value: "Month to month", page: 1, words: "This agreement is month to month, beginning October 14, 2026." },
    { k: "next", label: "Next month starts", value: "January 14", page: 1, words: "This agreement is month to month, beginning October 14, 2026." },
    { k: "signed", label: "Signed", value: "October 14, 2026", page: 3, words: "Signed October 14, 2026" },
  ], [
    { k: "notice", q: Q.notice("Norwood Dental"), tab: TAB.none, choices: [...[0, 30, 60].map((n) => ({ label: n ? CHOICE.days(n) : CHOICE.none, set: { notice: n } })), { label: CHOICE.notSure, set: { unsure: ["notice"] } }], type: "days", field: FIELD.days },
  ]),
  draft("s3", "Pinecrest Labs", "Pinecrest project.pdf", { kind: "project", cents: usd(15000), until: "2027-02-26" }, [
    { k: "amount", label: "Pays you", value: "$15,000 for the project", page: 1, words: "The total project fee is $15,000." },
    { k: "until", label: "Project ends", value: "February 26, 2027", page: 2, words: "Work will be complete by February 26, 2027." },
  ]),
];

/** The questions are the reader's own (lib/moneySow/words.ts, as lib/moneySow/build.ts asks them). A file that leaves things out or says them twice: who, which price, when. And one that Claude sent. */
export const HARD: SowDraft[] = [
  { ...draft("h1", "", "Signed agreement final v3.pdf", { kind: "retainer", until: "2027-06-30", then: "monthly", notice: 30 }, [
    { k: "until", label: "Locked in until", value: "June 30, 2027", page: 2, words: "The term ends on June 30, 2027." },
    { k: "then", label: "After that", value: "Month to month", page: 2, words: "It then renews month to month." },
    { k: "notice", label: "Notice to opt out", value: "30 days", page: 3, words: "Either side may end this with 30 days' notice." },
  ], [
    { k: "name", q: Q.name, tab: TAB.none, choices: [], type: "name", field: FIELD.name },
    { k: "amount", q: Q.which(NOBODY), tab: TAB.prices, choices: [{ label: "$6,500 a month", set: { cents: usd(6500) }, page: 1 }, { label: "$9,000 a month", set: { cents: usd(9000) }, page: 4 }], type: "money", field: FIELD.other },
    { k: "start", q: Q.start(NOBODY), tab: TAB.dates, choices: [{ label: "January 1, 2027", set: { start: "2027-01-01" }, page: 1 }, { label: "February 1, 2027", set: { start: "2027-02-01" }, page: 3 }], type: "date", field: FIELD.date },
  ]), name: null, site: undefined },
  { id: "h2", at: "2027-01-04T15:00:00.000Z", from: "app", app: "Claude", name: "Kestrel Bio", site: site("Kestrel Bio"), term: { kind: "hourly", cents: usd(250), hours: 25, minHours: 10 }, rows: [{ k: "amount", label: "Pays you", value: "$250 an hour for about 25 hours a month" }, { k: "minHours", label: "Fewest hours they pay for", value: "10 hours" }], asks: [] },
];

/** Only an address in the file points at who it is with: the box starts with it, to check. */
export const GUESS: SowDraft[] = [
  { ...HARD[0], id: "g1", file: "SOW signed.pdf", asks: [{ ...HARD[0].asks[0], guess: "birchwellsoftware.com" }], term: { ...HARD[0].term, cents: usd(6500), start: "2027-01-01" }, rows: [{ k: "amount", label: "Pays you", value: "$6,500 a month", page: 1 }, { k: "start", label: "Starts", value: "January 1, 2027", page: 1 }, ...HARD[0].rows] },
];

/** New terms with clients on the list already. */
export const NEWER: SowDraft[] = [
  draft("n1", "Norwood Dental", "Norwood new terms.pdf", { kind: "retainer", cents: usd(5500), start: "2027-03-01", until: "2027-08-31", then: "monthly" }, [
    { k: "amount", label: "Pays you", value: "$5,500 a month", page: 1, words: "The new fee is $5,500 per month." },
    { k: "start", label: "Starts", value: "March 1, 2027", page: 1, words: "These terms start on March 1, 2027." },
    { k: "until", label: "Locked in until", value: "August 31, 2027", page: 1, words: "They run until August 31, 2027." },
    { k: "then", label: "After that", value: "Month to month", page: 2, words: "It then renews month to month." },
  ], DRAFTS[1].asks),
  { ...HARD[0], id: "n2", file: "New agreement.pdf", asks: [HARD[0].asks[0]], term: { ...HARD[0].term, cents: usd(9350), start: "2027-04-01", until: "2027-09-30" }, rows: [{ k: "amount", label: "Pays you", value: "$9,350 a month", page: 1 }, { k: "start", label: "Starts", value: "April 1, 2027", page: 1 }, { k: "until", label: "Locked in until", value: "September 30, 2027", page: 2 }, ...HARD[0].rows.slice(1)] },
];

/** Each member, made fresh every time so a test can change one without touching the next. */
export const WORLDS: Record<string, () => MoneySource> = {
  /** December: today's month under the goal, January just under it, then four months from August. What is missing belongs to the four. */
  added: () =>
    base({
      today: "2026-12-25",
      clients: [
        client("Coppervale Health", { cents: usd(8500), start: "2026-10-01", until: "2027-03-31", then: "monthly", notice: 30 }),
        client("Norwood Dental", { cents: usd(4000), next: "2027-01-14", start: "2026-10-14", notice: 30 }),
        client("Birchwell Software", { cents: usd(6000), start: "2027-01-04", until: "2027-04-03", then: "ends", notice: 30 }),
        pinecrest(),
      ],
      deals: [larkfield()],
      goal: goal(20000, "2026-12"),
    }),
  /** The drawings: two retainers, a project and a proposal, before a goal is set. */
  golden: () => base({ clients: [coppervale(), norwood(), pinecrest()], deals: [larkfield()] }),
  goal: () => base({ clients: [coppervale(), norwood(), pinecrest()], deals: [larkfield()], goal: goal(20000) }),
  empty: () => base({ suggestions: [seat("Coppervale Health", "Fractional CRO"), seat("Norwood Dental", "Fractional Sales Advisor"), seat("Pinecrest Labs", "Fractional Head of Sales")], sow: { agreed: false, left: 20, of: 20, resets: "January 1" } }),
  bare: () => base({}),
  one: () => base({ clients: [coppervale()] }),
  many: () => base({ clients: [...named(), ...small()], deals: [larkfield()], goal: goal(125000) }),
  bigsmall: () => base({ clients: [client("Coppervale Health", { ...now, cents: usd(250000) }), client("Norwood Dental", { cents: usd(500), next: "2027-01-14", start: "2026-10-14", notice: 30 })], goal: goal(250000) }),
  /** Every month of the year is signed. */
  committed: () => base({ clients: [locked("Coppervale Health", 12000), locked("Norwood Dental", 9500)], goal: goal(20000) }),
  /** Everything is over. */
  ended: () => base({ clients: [client("Coppervale Health", { ...now, until: "2026-12-31", then: "ends" }), client("Pinecrest Labs", { kind: "project", cents: usd(15000), until: "2026-12-18", want: "nothing" })] }),
  /** Proposals only, one of them with no price yet. */
  deals: () => base({ deals: [larkfield(), deal("Kestrel Bio", { cents: usd(9000), start: "2027-03", months: 6 }), deal("Birchwell Software", { start: "2027-01", noStart: true })] }),
  long: () => base({ clients: [client("Harborline Data and Analytics International Holdings", { ...now, cents: usd(18750) }), client("Dunmere Freight Forwarding and Customs Brokerage of North America", { cents: usd(12250), next: "2027-01-14", start: "2026-10-14", notice: 30 }), client("Kestrel Bio Therapeutics", { kind: "hourly", cents: usd(187.5), hours: 25, minHours: 10, next: "2027-01-01", start: "2026-11-01", notice: 30 })], deals: [deal("Larkfield Energy Storage and Transmission Partners", { cents: usd(12000), start: "2027-02", months: 6 })], goal: goal(40000) }),
  /** A deal passed its month, and one client has no pay yet. */
  moved: () => base({ today: "2027-03-02", clients: [coppervale(), norwood(), client("Juniper Field")], deals: [larkfield()], goal: goal(20000) }),
  moved4: () => base({ today: "2027-03-02", clients: [coppervale()], deals: [larkfield(), deal("Kestrel Bio", { cents: usd(9000), months: 6 }), deal("Juniper Field", { cents: usd(8000), months: 6 }), deal("Harborline Data", { cents: usd(7000), months: 6 })] }),
  /** The same deal passed its month a second time: out of Best case until it is answered. */
  leftOut: () => base({ today: "2027-04-02", clients: [coppervale(), norwood()], deals: [larkfield()], goal: goal(20000) }),
  /** January 20: Norwood Dental's day to opt out (January 15) has passed, so one more month is committed. */
  after: () => base({ today: "2027-01-20", clients: [coppervale(), norwood(), pinecrest()], deals: [larkfield()], goal: goal(20000) }),
  /** The same day, and they did tell Vera in time: their last day is February 13. */
  told: () => base({ today: "2027-01-20", clients: [coppervale(), { ...norwood(), leaving: "2027-02-13" }, pinecrest()], deals: [larkfield()], goal: goal(20000) }),
  /** Two left, one work ended as agreed. */
  past: () => base({ today: "2027-03-02", clients: [coppervale(), { ...norwood(), leaving: "2027-02-13" }, gone(), pinecrest()], deals: [{ ...larkfield(), start: "2027-04" }], goal: goal(20000) }),
/** Won on the board with its price, start and length: counted at once, and new to the member. */
  won: () => base({ clients: [coppervale(), norwood(), pinecrest(), fresh(larkfield())], goal: goal(20000) }),
  /** A client they had signed new terms: $9,350 a month in place of $8,500, from April. */
  again: () => base({ clients: [fresh(deal("Coppervale Health", { cents: usd(9350), start: "2027-04", months: 6 }), coppervale()), norwood()] }),
  /** Won, and each one misses something: its price, the month work starts, the day a project ends. */
  missing: () =>
    base({
      clients: [coppervale()],
      deals: [{ ...deal("Dunmere Freight", { cents: usd(4500), once: true, start: "2027-02" }), won: true, term: { kind: "project", amount: 4500, start: "2027-02" } }],
      suggestions: [won("Larkfield Energy", { kind: "retainer", start: "2027-02", months: 6 }), won("Kestrel Bio", { kind: "retainer", amount: 9000 }), won("Dunmere Freight", { kind: "project", amount: 4500, start: "2027-02" })],
    }),
  /** Five deals won in one good week: one card. */
  wins: () => base({ clients: [coppervale(), ...["Larkfield Energy", "Kestrel Bio", "Dunmere Freight", "Harborline Data", "Alderbrook Labs"].map((n, k) => fresh(deal(n, { cents: usd(4000 + k * 1000), start: "2027-02", months: 6 })))] }),
  /** New terms on file with a client who pays today, not signed: what they add is on top until then. */
  waits: () => base({ clients: [client("Coppervale Health", now, { ...now, cents: usd(9350), start: "2027-04-01", until: "2027-09-30", signed: undefined, unsigned: true, replaces: "t1" }), norwood()] }),
  /** Two said yes and have not signed: a deal, and a client who pays nothing yet. */
  yes: () => base({ clients: [coppervale(), client("Kestrel Bio", { cents: usd(9000), start: "2027-03-01", until: "2027-08-31", then: "monthly", notice: 30, unsigned: true })], deals: [{ ...larkfield(), saidYes: "2027-01-02" }] }),
  /** A client who pays today said yes to new terms: what they pay stays until they sign, and only the difference is on top. */
  offer: () => base({ clients: [coppervale(), norwood()].map((c, k) => (k ? c : { ...c, id: "c-copper" })), deals: [{ ...deal("Coppervale Health", { cents: usd(9350), start: "2027-04", months: 6 }), saidYes: "2027-01-02", client: "c-copper", replaces: "c-copper" }] }),
  /** A contract that ended in September, and nobody said yet that they renewed. */
  late: () => base({ clients: [client("Harborline Data", { cents: usd(8000), start: "2026-04-01", until: "2026-09-30", then: "ends", notice: 30 }), coppervale()] }),
  /** One is off until March, the other was off until last month. */
  paused: () => base({ clients: [{ ...coppervale(), pauses: [{ from: "2027-01", to: "2027-02" }] }, { ...norwood(), pauses: [{ from: "2026-11", to: "2026-12" }] }] }),
  /** Today is the last day they can opt out of their next month. */
  lastDay: () => base({ clients: [client("Harborline Data", { cents: usd(8000), next: "2027-02-03", start: "2026-07-03", notice: 30 }), coppervale()] }),
  /** SOWs were read and wait to be checked. */
  hard: () => base({ clients: [coppervale()], drafts: HARD, sow: { agreed: true, left: 0, of: 30, resets: "February 1" } }),
  guess: () => base({ clients: [coppervale()], drafts: GUESS, sow: { agreed: true, left: 12, of: 30, resets: "February 1" } }),
  /** One project and nothing else: no monthly pay to draw. */
  once: () => base({ clients: [pinecrest()] }),
  drafts: () => base({ drafts: DRAFTS, sow: { agreed: true, left: 17, of: 20, resets: "January 1" } }),
  /** New SOWs with two clients who pay today. One leaves a question open, the other doesn't say who it is with. */
  joins: () => base({ clients: [coppervale(), norwood()], drafts: NEWER, sow: { agreed: true, left: 15, of: 20, resets: "January 1" } }),
};
