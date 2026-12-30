"use client";

import { openPeersAt } from "../peersStore";
import { HistoryFilter } from "../history/History";
import { PageShell } from "./frames";
import { CoLink } from "../CoLink";

/**
 * Warm Paths' first view (owner, 2026-12-11: "why are there two pages doing the same thing?"). My Network and Warm Paths
 * are one page, Warm Paths, with one outcome: the member picks a company they can get into and acts on it. Their
 * network is the means, not a place of its own. Top to bottom:
 *
 *   1. The network strip (NetStrip): one or two lines. How many warm paths and people they know, each source (Google,
 *      the LinkedIn connections file, a contacts file, fractionals on Merlin) connected or with its Connect, and Invite a
 *      fractional. Adding a source reads the warm paths again on this page, so the count moves where the work was done.
 *   2. Your strongest warm paths (GrowMap.tsx): the top five, ranked, one action a row, the first one lime; See all N
 *      warm paths opens every one in place; Every way in (every company that fits, warm or not) under it.
 *   3. What Warm.tsx hands in: the warm paths at locked companies (LockedWays) and, with no warm path yet, the past
 *      fractionals Merlin knows at companies that fit.
 *   4. People you know (N), closed until opened: the people list (Opportunities, People you know, Companies on Merlin,
 *      quick filters, sources, one action a person: Request an intro, Discuss opportunity, Reconnect) and the
 *      relationships worth nurturing. Every action opens the drafted note in the member's own voice (MoveNote's
 *      NoteSheet: who, why now, the shared history); nothing goes out without their tap.
 *
 * How well the member knows each person is one word from lib/paths/tieLabel.ts (Strong, Warm, Established, Dormant,
 * Connected), from the dated contact on file: the same words as the strongest warm paths' chips. Never another
 * member's network: only the member's own sources.
 */
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePlace } from "../../ui/place";
import { useLayer } from "../ui";
import dynamic from "next/dynamic";
import onDemand from "../onDemand";
import type { Me } from "@/lib/tableTypes";
import type { KnownPersonView } from "@/lib/paths/types";
import { TIE_HINT, tieRank, type TieLabel } from "@/lib/paths/tieLabel";
import type { RadarRow } from "@/lib/radar/types";
import type { Move } from "@/lib/moves";
import { useApp } from "../shell/pages";
import { useToast } from "../../ui/shared";
import { trySave } from "../../ui/tryAgain";
import { awayAct, loadKnown, useKnown, usePaths } from "../network/usePaths";
import { openInviteKnown } from "../growStore";
import { startGoogle } from "../network/Network";
import type { SourceKey } from "../network/ConnectPanel";
import { ListFailed } from "../loadState";
import { loadPipeline, markAsSent, pipelineAct } from "../pipelineStore";
import { defaultSeeds } from "../find/lookalikes";
import type { CoInfo } from "../model";
import { useUi3Head } from "./head";
import { knownCount, setWarmFocus, useTargets, useWarmShared, type TRow } from "./data";
import { knownLine, type PeopleCount } from "@/lib/countRules";
import { connectedWords } from "@/lib/growCore";
import { Ic, type IconName } from "./icons";
import { Av, Band, Chip, CoLogo, RowMenu, Wait } from "./parts";
import { agoWords, coName, initialsOf, isGoodFit, numWord, plural, predicted, relOfWarmth, tintOf, type RelBand } from "./model";
import { latestAt, sigShown } from "../crystal/crystalModel";
import { oppTitle } from "./Home";
import { leaderOfRec } from "@/lib/read/leaderStatus";
import { contactDecides, seatOfName, peerLine } from "./coIntel";
import { peerAct } from "@/lib/paths/ties";
import { peerTieOf } from "@/lib/outreachStory";
import { GiveChips, PersonBtn, cardCo, personNote, useClayBack, type PersonRef } from "./PersonCard";
import { personGives } from "./personModel";
import { signalOf, sourceLine } from "@/lib/warmNote";
import { GOOGLE_FILTER, googleAdded, knownWords, type KnownCounts } from "../network/googleAdded";
import { useNetwork } from "../network/useNetwork";
import { onePerKey, ownCompanyIds, roleKey } from "@/lib/matchRules";
// Your strongest warm paths come first (lib/grow.ts, GrowMap.tsx): the top five, a small map of them and See all. In this
// page's own code, never loaded after it: a section that arrives late pushes the page's cards and lists off the screen.
import { GrowMap, useGrowMap } from "./GrowMap";
import "./auditPages.css";
import { compactCount, fullCount } from "@/lib/compactCount";

const NoteSheet = onDemand((loading) => dynamic(() => import("../MoveNote").then((m) => m.NoteSheet), { ssr: false, loading }));
// Import contacts: the three sources, each started in place (ImportPicker.tsx), never the whole Settings table.
const ImportPicker = onDemand((loading) => dynamic(() => import("./ImportPicker").then((m) => m.ImportPicker), { ssr: false, loading }));

type Grp = "opps" | "dm" | "clients" | "fellows";
type Tab = "opps" | "all" | "cos";
type QF = "hire" | "emerge" | "strong" | "dormant";
type Src = "google" | "file" | "messages" | "member";
type Act = { k: "intro" | "discuss" | "reconnect"; l: string; ic: IconName };


interface Person {
  p: KnownPersonView;
  i: CoInfo | null;
  /** The old band, for the drafted note's warmth chip (MoveNote) alone. */
  band: RelBand | null;
  /** How the tie reads (lib/paths/tieLabel.ts): what this page shows, sorts and filters by. */
  tie: TieLabel | null;
  /** Gold: an open role there. Purple: Crystal Ball's predicted demand. Never both. */
  demand: { k: "hire"; line: string } | { k: "emerge"; line: string } | null;
  dm: boolean;
  client: boolean;
  fellow: boolean;
  t: TRow | null;
}

/** How the member knows them, as evidence lines: only facts Merlin has. */
function evidence(x: Person, clientCos: Set<string>, byId: Map<string, CoInfo>): { ic: IconName; t: string }[] {
  const p = x.p;
  const out: { ic: IconName; t: string }[] = [];
  if (p.member) out.push({ ic: "team", t: "Fellow member on Merlin" });
  if (p.company && clientCos.has(p.company)) {
    const co = byId.get(p.company);
    out.push({ ic: "star", t: `At ${co && !co.c.hidden ? co.c.name : "a company"} where you held a seat` });
  }
  if (p.src.includes("google")) out.push({ ic: "mail", t: p.why });
  else if (p.src.includes("messages")) out.push({ ic: "chat", t: p.why });
  // The exact file they came from, in the member's own words (lib/warmNote.ts sourceLine): never a vague "imported contacts".
  else if (p.src.includes("linkedin") || p.src.includes("csv")) out.push({ ic: "doc", t: sourceLine(p.src.filter((s) => s === "linkedin" || s === "csv")) ?? "From your contacts file" });
  if (p.last && p.lastKind) out.push({ ic: "cal", t: `${p.lastKind === "Meeting" ? "Last met" : p.lastKind === "Email" ? "Last emailed" : "Last message on Merlin"} ${(agoWords(p.last) ?? "").toLowerCase()}` });
  return out;
}

/** The person card's ref for someone the member knows: their own key, the record they are, and how they know them. */
const refOf = (x: Person, how: string[] = []): PersonRef => ({ companyId: x.p.company, knownKey: x.p.key, recordId: x.p.record, label: x.p.name, named: true, how });

/** Real history and no contact this year: worth a reconnect. */
const quiet = (x: Person) => x.tie === "Established" || x.tie === "Dormant";

/**
 * One action a person, by the situation. Someone who decides there is never asked for an intro to
 * themself. The one set of words: "Ask Dana" for an intro, "Write to Ana" for a note.
 */
function actionOf(x: Person): Act {
  const who = x.p.name.trim().split(/\s+/)[0] || "them";
  const write: Act = { k: "reconnect", l: `Write to ${who}`, ic: "send" };
  // A fractional in a seat there now: a peer to catch up with (lib/paths/ties.ts), the note personNote writes them.
  if (x.i && peerLine(seatOfName(x.i, x.p.name))) return { ...write, l: peerAct(who, peerTieOf(x.p) !== "never") };
  if (x.dm) return x.demand ? { ...write, k: "discuss" } : write;
  if (quiet(x)) return write;
  return x.demand ? { k: "intro", l: `Ask ${who}`, ic: "send" } : write;
}

/**
 * The drafted note for an action: the same note the company page, Warm Paths and Companies write to this
 * person (PersonCard personNote): a first touch when the member hasn't met them, To any address they can see.
 */
function noteFor(x: Person, a: Act, me: Me, recent: string | null = null): { m: Move; row: RadarRow } | null {
  const rec = x.i && x.p.record ? x.i.people.find((q) => q.p.id === x.p.record)?.p ?? null : null;
  // Never the reply note: it says "I applied", and the member may not have. The card's own signal and the member's recent
  // work go into the warm note (lib/warmNote.ts): an open role reaches it as the company's role, emerging demand as a clause.
  return personNote(me, x.i, rec, x.p, null, { intro: a.k === "intro", why: x.demand?.line ?? null, signal: x.demand?.k === "emerge" ? signalOf(x.demand.line) : null, recent });
}

/**
 * My Network's counts, each named exactly (owner beta 2026-12-04), in the same words as Home, Settings and Warm Paths
 * (network/googleAdded.ts knownWords). With Google the only source, its counts are what Google added, so the four
 * screens agree (fresh-eyes google-what-changed-1); with files too, the people and companies here, and no fit count
 * that only Google's companies could give.
 */
export function netSummaryOf(people: { p: { src: string[] } }[], cos: number, google: KnownCounts | null, count: PeopleCount | null = null): string {
  const googleOnly = !!google && people.every((x) => x.p.src.every((s) => s === "google"));
  if (googleOnly) return knownWords(google!);
  // People you know is one count (lib/countRules.ts): those at companies still locked are in it, said apart, never left out.
  const locked = count?.atLocked ?? 0;
  if (!locked) return knownWords({ people: people.length, companies: cos, fit: null });
  // 1.2K past 999 (lib/compactCount.ts), the exact count in the title.
  const num = (x: number) => compactCount(x);
  const full = (x: number) => (x >= 1000 ? fullCount(x) : undefined);
  return `${knownLine(count!.known)}: ${num(people.length)} at ${num(cos)} ${cos === 1 ? "company" : "companies"} you can see, and ${num(locked)} at companies you haven't opened yet.`;
}
/** What an opportunity is here, and with none, what would make one (owner beta 2026-12-04). */
export function oppLine(n: number, fn: string | null): string {
  if (n) return `${n.toLocaleString("en-US")} ${n === 1 ? "contact or connection is" : "contacts and connections are"} at a company hiring${fn ? ` in ${fn}` : ""} now or showing demand.`;
  return `No opportunities yet: none of your contacts and connections is at a company hiring${fn ? ` in ${fn}` : ""} now or showing demand. One shows here when a company they work at posts a fractional role or starts to show demand.`;
}

/** What Warm Paths hands its first view: the way to every company that fits, and its own parts for this page. */
export interface WarmHomeProps {
  /** Every way in: every company that fits, warm or not (the old Warm Paths list), and how many. */
  onEvery: () => void;
  every: number | null;
  /** The warm paths at locked companies (Warm.tsx LockedWays); `lime` says whether its open button is the page's one lime. */
  locked?: (lime: boolean) => ReactNode;
  /** With no warm path yet: the past fractionals Merlin knows at companies that fit (Warm.tsx). */
  past?: ReactNode;
  lede?: ReactNode;
  /**
   * With no warm path yet (Warm.tsx): who is missing and Connect your network, in place of the map's own empty state.
   * `connect` opens the picker; null keeps the map's.
   */
  empty?: (connect: () => void, google: (() => void) | null) => ReactNode;
}

export function WarmHome({ onEvery, every, locked, past, lede, empty }: WarmHomeProps) {
  const c = useApp();
  const me = c.me;
  useUi3Head([{ label: "Explore" }], "Warm Paths");
  useClayBack();
  const toast = useToast();
  const k = useKnown();
  const netS = useNetwork();
  const net = netS.view;
  const t = useTargets();
  const warmS = useWarmShared();
  const warm = warmS.data;
  const pathsNow = usePaths();
  // Your map's read starts with the page's own and the page waits for both (see the loading below).
  const map = useGrowMap();
  const [grp, setGrp] = usePlace<Grp | null>("net.group", null);
  const [tabSet, setTab] = usePlace<Tab | null>("net.tab", null);
  const [qf, setQf] = usePlace<QF | null>("net.quick", null);
  const [src, setSrc] = usePlace<Src | null>("net.source", null);
  // Connect your network, at one source when the strip named it (Google goes straight to its consent screen where it can).
  const [importing, setImporting] = useState<SourceKey | true | false>(false);
  const [sort, setSort] = usePlace<"due" | "recent" | "name">("net.sort", "due");
  const [sel, setSel] = usePlace<string | null>("net.sel", null);
  // The people list and the nurture list start closed under Your strongest warm paths (owner, 2026-12-11).
  const [folded, setFolded] = usePlace<boolean>("net.folded", true);
  const [draft, setDraft] = useState<{ m: Move; row: RadarRow; intro: boolean; first: string; strength: string | null } | null>(null);
  const [pop, setPop] = useState<{ key: string; x: number; y: number } | null>(null);

  const byT = useMemo(() => new Map(t.rows.map((r) => [r.i.c.id, r])), [t.rows]);
  const radarOf = useMemo(() => {
    const m = new Map<string, RadarRow>();
    // Crystal Ball's predicted demand only: a posted role is Hiring now (gold), from the company's own open role.
    for (const r of predicted([...(c.legacy.homeProps.data?.rows ?? []), ...(c.shell.radar.data?.rows ?? [])])) m.set(r.id, r);
    return m;
  }, [c.legacy.homeProps.data, c.shell.radar.data]);
  // The member's own companies (a seat held now or before, a former employer, a won deal): a person there is never an
  // opportunity or a decision maker to win over (lib/matchRules.ts ownCompanyIds), only someone they know.
  const clientCos = useMemo(() => ownCompanyIds({ clients: me.clients, yours: defaultSeeds(c.infos, me) }), [c.infos, me]);
  const fn = me.function && me.function !== "Other" ? me.function : null;

  const people: Person[] = useMemo(
    () =>
      (k.known?.people ?? [])
        .filter((p) => !p.away)
        .map((p) => {
          const i = p.company ? c.byId.get(p.company) ?? null : null;
          const tr = p.company ? byT.get(p.company) ?? null : null;
          const rr = p.company ? radarOf.get(p.company) : undefined;
          const own = !!p.company && clientCos.has(p.company);
          const demand = own ? null : tr?.role && tr.hire ? { k: "hire" as const, line: tr.role.title } : rr ? ((lead) => ({ k: "emerge" as const, line: rr.lines[0] ? sigShown({ kind: rr.kinds[0], line: rr.lines[0] }, fn, lead).split(" · ")[0] : oppTitle(rr, fn, lead) }))(leaderOfRec(i?.c, fn)) : null;
          // A fellow fractional is a fellow member on Merlin: the one count on the card, the chip and the line below (acceptance F32).
          return { p, i, band: relOfWarmth(p.warmth), tie: p.tie ?? null, demand, dm: contactDecides(p.title, i, me.function), client: own, fellow: !!p.member, t: tr };
        }),
    [k.known, c.byId, byT, radarOf, clientCos, fn],
  );
  const GRP: { k: Grp; l: string; s: string; ic: IconName; f: (x: Person) => boolean }[] = [
    { k: "opps", l: "Business opportunities", s: "Contacts connected to active demand", ic: "bolt", f: (x) => isOpp(x) },
    { k: "dm", l: "Decision makers", s: "Titles that decide", ic: "network", f: (x) => x.dm && !x.client },
    { k: "clients", l: "Former clients", s: "Where you held a seat", ic: "layers", f: (x) => x.client },
    { k: "fellows", l: "Fellow fractionals", s: "Members of Merlin who can open doors", ic: "team", f: (x) => x.fellow },
  ];
  const QFS: { k: QF; l: string; ic: IconName; f: (x: Person) => boolean }[] = [
    { k: "hire", l: "Hiring now", ic: "brief", f: (x) => x.demand?.k === "hire" },
    { k: "emerge", l: "Emerging demand", ic: "sparkle", f: (x) => x.demand?.k === "emerge" },
    { k: "strong", l: "Strong", ic: "network", f: (x) => x.tie === "Strong" },
    { k: "dormant", l: "Dormant", ic: "trend", f: (x) => x.tie === "Dormant" },
  ];
  const SRC: { k: Src; l: string; f: (x: Person) => boolean }[] = [
    { k: "google", l: GOOGLE_FILTER, f: (x) => x.p.src.includes("google") },
    { k: "file", l: "Imported contacts", f: (x) => x.p.src.includes("linkedin") || x.p.src.includes("csv") },
    { k: "messages", l: "Messages on Merlin", f: (x) => x.p.src.includes("messages") },
    { k: "member", l: "Fellow fractionals", f: (x) => x.fellow },
  ];
  const due = (x: Person) => (x.demand ? (x.demand.k === "hire" ? 0 : 1) : quiet(x) ? 2 : 3);
  const lastMs = (x: Person) => (x.p.last ? Date.parse(`${x.p.last}T12:00:00Z`) : 0);
  // Opportunities: one row per company and role, never one per person there (owner audit 2026-12-07). The person on the
  // row is the best way to it: someone who decides first, then the strongest relationship, then the latest touch.
  const opps = useMemo(() => {
    const rank = (x: Person) => (x.dm ? 0 : 10) + tieRank(x.tie);
    const xs = people.filter((x) => !!x.demand && !!x.i).sort((a, b) => rank(a) - rank(b) || lastMs(b) - lastMs(a));
    return new Set(onePerKey(xs, (x) => roleKey(x.i!.c.id, x.demand!.line, x.demand!.k)));
  }, [people]); // eslint-disable-line react-hooks/exhaustive-deps
  const isOpp = (x: Person) => opps.has(x);
  const oppN = opps.size;
  // The first list with something in it (owner beta 2026-12-04): never an empty Opportunities while people are here.
  const tab: Tab = tabSet ?? (oppN ? "opps" : people.length ? "all" : "cos");
  let base = tab === "opps" ? people.filter(isOpp) : people;
  const g = GRP.find((x) => x.k === grp);
  if (g) base = base.filter(g.f);
  const sf = SRC.find((x) => x.k === src);
  if (sf) base = base.filter(sf.f);
  const q = QFS.find((x) => x.k === qf);
  /** A filter the member set: a card, a quick filter or a source. The Opportunities tab alone is not one. */
  const filtered = !!(g || sf || q);
  const list = (q ? base.filter(q.f) : base).slice().sort((a, b) => (sort === "name" ? a.p.name.localeCompare(b.p.name) : sort === "recent" ? lastMs(b) - lastMs(a) : due(a) - due(b) || lastMs(b) - lastMs(a)));
  const cos = useMemo(() => {
    const m = new Map<string, Person[]>();
    for (const x of people) if (x.i) m.set(x.i.c.id, [...(m.get(x.i.c.id) ?? []), x]);
    // DATA-9: by fit first (a company outside the ideal client's size last), then the strongest relationship there,
    // then demand, and only then how many people the member knows there (which put the biggest companies first).
    const fitOf = (ps: Person[]) => ps[0].t?.fit ?? null;
    const miss = (ps: Person[]) => Number(!!fitOf(ps)?.traits.some((x) => x.key === "employees" && !x.on && !x.unknown));
    const order = (ps: Person[]) => fitOf(ps)?.order ?? -1;
    const strength = (ps: Person[]) => -Math.min(...ps.map((x) => tieRank(x.tie)));
    return [...m.entries()]
      .map(([id, ps]) => ({ i: ps[0].i!, ps, demand: ps[0].demand }))
      .sort((a, b) => miss(a.ps) - miss(b.ps) || order(b.ps) - order(a.ps) || strength(b.ps) - strength(a.ps) || Number(!!b.demand) - Number(!!a.demand) || b.ps.length - a.ps.length);
  }, [people]);

  const act = (x: Person, a: Act) => {
    const n = noteFor(x, a, me, k.known?.recent ?? null);
    if (!n) {
      if (x.i) c.openCompany(x.i.c.id);
      return;
    }
    setDraft({ ...n, intro: a.k === "intro", first: x.p.name.split(" ")[0], strength: x.band });
  };
  const nurture = people.filter((x) => quiet(x) && x.i && !x.i.c.hidden && (!!x.demand || (!!x.t && isGoodFit(x.t.fit)) || !!x.t?.saved)).sort((a, b) => Number(!!b.demand) - Number(!!a.demand) || lastMs(b) - lastMs(a)).slice(0, 4);
  // New this week: a role posted, or a signal that happened, in the last seven days (its own day, never the day Merlin saw it).
  const hot = people.filter((x) => (x.demand?.k === "hire" && !!x.t?.role?.fresh) || (x.demand?.k === "emerge" && !!x.i && ((at) => !!at && Date.now() - Date.parse(`${at}T12:00:00Z`) < 7 * 86_400_000)(latestAt(radarOf.get(x.i.c.id)?.sigs ?? [])))).length;
  // The person on a strongest warm path at each company (GrowMap's rows): the one the map's best tie is with (its key,
  // lib/grow.ts mapFor), so the row's line of evidence is theirs; else someone who decides first, then the strongest
  // tie, then the latest touch. "via Priya Raman, decision maker there".
  const bestAt = useMemo(() => {
    const beats = (a: Person, b: Person) => Number(a.dm) - Number(b.dm) || tieRank(b.tie) - tieRank(a.tie) || lastMs(a) - lastMs(b);
    const tieKey = new Map((map.m?.cos ?? []).filter((x) => x.tie?.key).map((x) => [x.id, x.tie!.key!]));
    const out = new Map<string, Person>();
    for (const x of people) {
      if (!x.i || x.client) continue;
      const was = out.get(x.i.c.id);
      const key = tieKey.get(x.i.c.id);
      if (was && key && was.p.key === key) continue;
      if (!was || (key && x.p.key === key) || beats(x, was) > 0) out.set(x.i.c.id, x);
    }
    return out;
  }, [people, map.m]); // eslint-disable-line react-hooks/exhaustive-deps
  const whoAt = (id: string) => {
    const x = bestAt.get(id);
    return x ? { name: x.p.name, how: x.dm ? "decision maker there" : x.p.title, key: x.p.key, record: x.p.record } : null;
  };
  const draftAt = (id: string) => {
    const x = bestAt.get(id);
    if (x) act(x, actionOf(x));
    else c.openCompany(id);
  };
  const popP = pop ? people.find((x) => x.p.key === pop.key) ?? null : null;

  const importer = importing ? <ImportPicker onClose={() => setImporting(false)} start={importing === true ? undefined : importing} backLabel="Back to Warm Paths" /> : null;
  // Loading, error, empty and ready kept apart (trust audit, 2026-12-04): its counts match people to the whole table, so
  // they wait for it too; a failed read says so with Try again, never "Your contacts aren't here yet".
  // Your map waits with them (owner, 2026-12-11: "the page loads, there's like 4 tiles with numbers and a bunch of text, and
  // then it disappears and turns into a relationship map"): the page draws once, the map first, in the shape the bones drew.
  // Nobody brought in and no warm path either: Your strongest warm paths says the one next step (Connect your network).
  const noPaths = !!map.m && !map.m.counts.paths;
  const knownWait = (!k.known && !k.off && !k.failed) || c.waiting;
  const mapWait = !map.m && !map.err;
  // Warm Paths' own list (the locked companies, the past fractionals) and the warm-path count wait with them: the page
  // draws once, in the shape the bones drew, never a strip that fills in or a panel that pushes the list down.
  const warmWait = (!warm && !warmS.off && !warmS.failed) || !pathsNow.ready;
  if (knownWait || mapWait || warmWait)
    return (
      <PageShell template="list">
        {c.waiting && c.fullFailed ? <ListFailed what="Your warm paths" retry={c.fullFailed} /> : <Wait big line="Finding your warm paths" shape="network" head="Warm Paths" retry={knownWait || warmWait ? null : map.retry} />}
      </PageShell>
    );
  if (k.failed && !k.known)
    return (
      <PageShell template="list">
        <ListFailed what="Who you know" retry={() => void loadKnown(true)} />
      </PageShell>
    );
  // The one lime on the page: the strongest path's own action while there is one to act on, else the locked companies' Open.
  const rowLime = !!map.m && map.m.cos.length > 0;
  const peopleN = knownCount(k.known) ?? people.length;
  const goo = net?.google ?? null;
  // Who is missing and Connect your network (Warm.tsx), in place of the map's empty state; none while a path waits at a locked company.
  // `google`: the fastest real way in, when Google is on for Merlin and not connected yet (its first read starts on connect).
  const emptyNode = noPaths ? empty?.(() => setImporting(true), net?.configured && !goo ? () => (net.podLine ? setImporting("google") : startGoogle()) : null) ?? null : null;
  const openFold = () => {
    setFolded(false);
    setTimeout(() => document.getElementById("nw-fold")?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
  };

  return (
    <PageShell template="list" className="u3-nw" onClick={() => pop && setPop(null)}>
      {importer}
      <div className="u3-wrap">
        <Band title="Warm Paths" lede={lede ?? (noPaths ? "See which companies you can get into through your contacts and connections." : "Pick a company you can get into, then ask for the intro.")} />

        <NetStrip
          paths={pathsNow.view?.warm?.paths ?? map.m?.counts.paths ?? 0}
          week={map.m?.counts.newWeek ?? 0}
          people={peopleN}
          fractionals={map.m?.counts.fractionals ?? 0}
          google={netS.off || !net ? null : !goo ? "off" : goo.status === "reconnect" ? "reconnect" : "on"}
          googleReady={!!net?.configured}
          linkedin={!!pathsNow.view?.linkedin}
          csv={!!pathsNow.view?.csv}
          onPeople={peopleN > 0 && people.length > 0 ? openFold : undefined}
          onConnected={() => (openPeersAt({ view: "connected" }), c.openPage("peers"))}
          onConnect={(x) => (x === "google" && net?.configured && !net.podLine && (!goo || goo.status === "reconnect") ? startGoogle() : setImporting(x))}
        />

        {/* Warm paths from your history (app/post/history): a "From your history" chip beside All, only when there is one. */}
        <HistoryFilter>
          {emptyNode ? (
            // No warm path yet: the real ways in Merlin already knows first (the payoff), the invitation to connect below.
            <>
              {past}
              {emptyNode}
            </>
          ) : (
            <>
              <GrowMap read={map} who={whoAt} onDraft={draftAt} onConnect={() => setImporting(true)} onEvery={onEvery} every={every} />
              {locked?.(!rowLime)}
              {noPaths && past}
            </>
          )}
        </HistoryFilter>

        {people.length > 0 && (
          <section className="nw-fold" id="nw-fold" data-nw-fold={folded ? "closed" : "open"}>
            <button type="button" className="m-btn m-btn-secondary nw-fold-t" aria-expanded={!folded} aria-controls="nw-fold-b" onClick={() => setFolded(!folded)} data-nw-fold-toggle>
              Contacts and connections ({(knownCount(k.known) ?? people.length).toLocaleString("en-US")})
              <Ic n="down" />
            </button>
            {!folded && (
            <div className="nw-grid" id="nw-fold-b">
              <section className="nw-main">
                <p className="m-sub nw-sum" data-nw-summary>
                  {netSummaryOf(people, cos.length, googleAdded(net), k.known?.count ?? null)}
                </p>
                <div className="tg-bar">
                  <div className="m-tabs" role="tablist" aria-label="Lists">
                    {(
                      [
                        ["opps", "Opportunities", oppN],
                        ["all", "Contacts and connections", knownCount(k.known) ?? people.length],
                        ["cos", "Companies on Merlin", cos.length],
                      ] as const
                    ).map(([key, l, n]) => (
                      <button key={key} type="button" className="m-tab" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
                        {l} <span className="m-tc">{n}</span>
                      </button>
                    ))}
                  </div>
                  <label className="m-select nw-sort">
                    Sort:
                    <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort">
                      <option value="due">Next move due</option>
                      <option value="recent">Last in touch</option>
                      <option value="name">Name</option>
                    </select>
                  </label>
                </div>
                {tab !== "cos" && (
                  <div className="m-fchips" role="group" aria-label="Quick filters">
                    {QFS.map((x) => {
                      const n = base.filter(x.f).length;
                      return (
                        <button key={x.k} type="button" className="m-fchip" aria-pressed={qf === x.k} disabled={!n && qf !== x.k} onClick={() => setQf(qf === x.k ? null : x.k)}>
                          <Ic n={x.ic} />
                          {x.l} ({n})
                        </button>
                      );
                    })}
                    <label className={`m-fchip nw-src${src ? " on" : ""}`}>
                      <select value={src ?? ""} onChange={(e) => setSrc((e.target.value || null) as Src | null)} aria-label="My relationships">
                        <option value="">My relationships</option>
                        {SRC.map((x) => (
                          <option key={x.k} value={x.k}>
                            {x.l} ({people.filter(x.f).length})
                          </option>
                        ))}
                      </select>
                      <Ic n="down" />
                    </label>
                  </div>
                )}
                {tab === "opps" || !oppN ? (
                  <p className="m-sub nw-oppline" data-opp-line>
                    {oppLine(oppN, fn)}
                  </p>
                ) : null}
                <div className="m-panel nw-panel">
                  {tab === "cos" ? (
                    <ul className="m-list nw-list nw-cos">
                      {cos.map((co) => (
                        <li key={co.i.c.id} className="nw-corow">
                          <button type="button" className="m-co" onClick={() => c.openCompany(co.i.c.id)}>
                            <CoLogo i={co.i} s={40} />
                            <div>
                              <span className="m-name">
                                <span>{coName(co.i)}</span>
                              </span>
                              <small>{co.demand ? co.demand.line : co.i.c.hidden ? co.i.teaser : ""}</small>
                            </div>
                          </button>
                          <span className="nw-dm">{co.demand && <DemandChip d={co.demand} />}</span>
                          <span className="nw-who">
                            <span className="m-stack">
                              {co.ps.slice(0, 4).map((x) => (
                                <PersonBtn key={x.p.key} r={refOf(x)} title={`${x.p.name}: contact details and what you can do`}>
                                  <Av name={x.p.name} s={30} />
                                </PersonBtn>
                              ))}
                            </span>
                            {co.ps.length} you know
                          </span>
                          <div className="m-rowact">
                            <button type="button" className="m-btn m-btn-secondary" onClick={() => c.openCompany(co.i.c.id)}>
                              Open company
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : list.length ? (
                    <ul className="m-list nw-list">
                      {list.map((x, n) => {
                        const a = actionOf(x);
                        const rec = n === 0 && sort === "due";
                        const ev = evidence(x, clientCos, c.byId);
                        return (
                          <li key={x.p.key} className={`nw-row${sel === x.p.key || (rec && !sel) ? " hl" : ""}`} onClick={() => setSel(x.p.key)}>
                            <div className="m-person nw-p">
                              <PersonBtn r={refOf(x, ev.map((e) => e.t))} quiet>
                                <Av name={x.p.name} s={48} />
                              </PersonBtn>
                              <div>
                                {rec && <span className="nw-rec">Recommended next move</span>}
                                <PersonBtn r={refOf(x, ev.map((e) => e.t))} className="nw-name">
                                  <b title={x.p.name}>{x.p.name}</b>
                                </PersonBtn>
                                {x.p.title && <small>{x.p.title}</small>}
                                {x.tie && (
                                  <button
                                    type="button"
                                    className={`m-rel ${x.tie.toLowerCase()}`}
                                    data-tie={x.tie}
                                    aria-haspopup="dialog"
                                    aria-label={`${x.tie}. Why?`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                      setPop({ key: x.p.key, x: r.left, y: r.bottom + 6 });
                                    }}
                                  >
                                    {x.tie}
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="nw-ev">
                              {ev.map((e) => (
                                <p key={e.t}>
                                  <Ic n={e.ic} />
                                  <span>{e.t}</span>
                                </p>
                              ))}
                              {/* Give to get: their missing details, where adding earns now (at most two). */}
                              <GiveChips gives={x.i ? personGives(me, cardCo(x.i), x.i.people.find((y) => y.p.id === x.p.record)?.p ?? null) : []} />
                            </div>
                            {x.i ? (
                              <button type="button" className="m-co nw-co" onClick={(e) => (e.stopPropagation(), c.openCompany(x.i!.c.id))}>
                                <div>
                                  <span className="m-name">
                                    <CoLogo i={x.i} s={26} />
                                    <span>{coName(x.i)}</span>
                                  </span>
                                  {x.demand && (
                                    <span className="nw-dm">
                                      <DemandChip d={x.demand} />
                                    </span>
                                  )}
                                  <small>{x.demand ? x.demand.line : x.i.c.hidden ? x.i.teaser : ""}</small>
                                </div>
                              </button>
                            ) : (
                              <span className="nw-co m-small">{x.p.member ? "A member of Merlin" : "No company on Merlin"}</span>
                            )}
                            <div className="m-rowact" onClick={(e) => e.stopPropagation()}>
                              <button type="button" className="m-btn m-btn-secondary" onClick={() => act(x, a)} title={x.i && !x.i.c.hidden ? "Opens a drafted note in your voice. Nothing goes out until you send it." : "The company is locked: open it first"}>
                                <Ic n={a.ic} />
                                {a.l}
                              </button>
                              <RowMenu
                                label={`More for ${x.p.name}`}
                                title={x.p.name}
                                items={[
                                  ...(a.k !== "reconnect" ? [{ icon: "cal" as IconName, label: `Write to ${x.p.name.trim().split(/\s+/)[0]}`, sub: "A drafted catch-up note", disabled: !x.i || x.i.c.hidden, onClick: () => act(x, { k: "reconnect", l: "Write", ic: "send" }) }] : []),
                                  ...(a.k !== "intro" && !(x.i && peerLine(seatOfName(x.i, x.p.name))) && x.demand && !x.dm ? [{ icon: "send" as IconName, label: `Ask ${x.p.name.trim().split(/\s+/)[0]}`, sub: "A drafted ask in your voice", disabled: !x.i || x.i.c.hidden, onClick: () => act(x, { k: "intro", l: "Ask", ic: "send" }) }] : []),
                                  ...(x.i ? [{ icon: "building" as IconName, label: "Open company", sub: "Fit, need, who you know", onClick: () => c.openCompany(x.i!.c.id) }] : []),
                                  ...(x.i && !x.i.c.hidden ? [{ icon: "route" as IconName, label: "Find my warmest introduction", sub: "Your connections there", onClick: () => (setWarmFocus(x.i!.c.id), c.openPage("warm")) }] : []),
                                  {
                                    icon: "hide",
                                    label: "Not a relationship",
                                    sub: "Don't suggest them for intros",
                                    onClick: async () => {
                                      const r = await awayAct(x.p.key, true);
                                      toast(r.error ?? r.message ?? `${x.p.name} is set aside.`, !!r.error, r.error ? undefined : { action: { label: "Undo", onClick: () => void trySave(toast, () => awayAct(x.p.key, false)) } });
                                    },
                                  },
                                ]}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : filtered ? (
                    <div className="empty">
                      <b>Nobody here with these filters.</b>
                      <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => (setGrp(null), setQf(null), setSrc(null), setTab("all"))}>
                        Clear filters
                      </button>
                    </div>
                  ) : (
                    // No filter on (owner audit 2026-12-03): never "these filters". Bring in more of who they know.
                    <div className="empty nw-none">
                      {/* Why it is empty is said once, above the list (oppLine). */}
                      <b>{tab === "opps" && people.length ? "No opportunities yet." : "Your contacts aren't here yet."}</b>
                      <div className="nm-acts">
                        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => setImporting(true)}>
                          <Ic n="plus" />
                          Connect your network
                        </button>
                        {tab === "opps" && (
                          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => setTab("all")}>
                            Contacts and connections ({(knownCount(k.known) ?? people.length).toLocaleString("en-US")})
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <div className="nw-side">
                <section className="m-panel nw-nurture">
                  <div className="m-panel-h">
                    <div>
                      <h2 className="m-h2">Relationships worth nurturing</h2>
                      <p className="m-sub" style={{ marginTop: 6 }}>
                        No contact in the last year, at companies you want to work with.
                      </p>
                    </div>
                  </div>
                  {nurture.length ? (
                    <ul className="nw-nl">
                      {nurture.map((x) => (
                        <li key={x.p.key} className={sel === x.p.key ? "hl" : ""}>
                          <div className="m-person">
                            <PersonBtn r={refOf(x)}>
                              <Av name={x.p.name} s={40} />
                              <span>
                                <b>{x.p.name}</b>
                                {x.tie && (
                                  <span className={`m-rel ${x.tie.toLowerCase()}`} data-tie={x.tie} title={TIE_HINT[x.tie]}>
                                    {x.tie}
                                  </span>
                                )}
                              </span>
                            </PersonBtn>
                          </div>
                          <p className="m-small nw-nwhy">
                            {x.i && (
                              <CoLink id={x.i.c.id} label={`Open ${coName(x.i)}`}>
                                <CoLogo i={x.i} s={18} />
                              </CoLink>
                            )}
                            <span>
                              {x.i ? <CoLink id={x.i.c.id}>{coName(x.i)}</CoLink> : "Their company"} {x.demand ? (x.demand.k === "hire" ? `is hiring: ${x.demand.line}` : `shows emerging demand: ${x.demand.line}`) : "is one of your target companies"}.
                              {x.p.last && x.p.lastKind ? ` ${x.p.lastKind === "Meeting" ? "Last met" : x.p.lastKind === "Email" ? "Last emailed" : "Last message"} ${(agoWords(x.p.last) ?? "").toLowerCase()}.` : ""}
                            </span>
                          </p>
                          <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => act(x, { k: "reconnect", l: "Write", ic: "send" })}>
                            <Ic n="cal" />
                            Reconnect
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="m-panel-b">
                      <p className="m-sub">Nothing fading at your target companies.</p>
                    </div>
                  )}
                  {hot > 0 && (
                    <div className="m-panel-b">
                      <div className="nw-call">
                        <Ic n="sparkle" />
                        <div>
                          <p>{plural(hot, "contact")} {hot === 1 ? "has" : "have"} new demand at their company this week.</p>
                          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => (setTab("opps"), setGrp(null), setQf(null))}>
                            Review opportunities
                            <Ic n="arrow" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  {warm && warm.directory > 0 && (
                    <p className="m-small fellows">
                      <Ic n="info" />
                      <span>
                        More fellow fractionals are in the{" "}
                        <button type="button" className="u3-link" onClick={() => c.openPage("fractionals")}>
                          Fractionals directory
                        </button>
                        . Only members who opted in are listed, and you see only what each allows.
                      </span>
                    </p>
                  )}
                </section>
              </div>
            </div>
            )}
          </section>
        )}
      </div>

      {pop && popP && <RelPop x={popP} at={pop} clientCos={clientCos} byId={c.byId} onClose={() => setPop(null)} />}

      {draft && (
        <NoteSheet
          key={draft.m.id + draft.first}
          m={draft.m}
          row={draft.row}
          me={me}
          intro={draft.intro ? { plan: null, first: draft.first, strength: draft.strength } : null}
          hideWarmth={!draft.strength}
          sentLabel="Mark as sent"
          onClose={() => setDraft(null)}
          sendAs={{
            effect: { type: "pipeline.sent", companyId: draft.m.id, from: "network", intro: draft.intro, channel: draft.intro ? "intro" : "email", ...(draft.m.way.kind === "know" ? { to: { name: draft.m.way.person.name, role: draft.m.way.person.title, google: draft.m.way.person.google } } : {}) },
            kind: draft.intro ? "intro" : "network",
            onGmailSent: () => void loadPipeline(true),
          }}
          // Mark as sent: the deal to Sent (made there when there is none), the touch logged, "Moved to Sent." with Undo.
          onSent={(ch, help) => {
            const pw = draft.m.way.kind === "know" ? draft.m.way.person : null;
            if (ch !== "merlin") void markAsSent(toast, { type: "pipeline.sent", companyId: draft.m.id, from: "network", intro: draft.intro || !!help, ...(pw ? { to: { name: pw.name, role: pw.title, google: pw.google } } : {}) });
            setDraft(null);
          }}
          onClaude={() => (setDraft(null), c.openPage("agent"))}
        />
      )}
    </PageShell>
  );
}

function DemandChip({ d }: { d: { k: "hire" | "emerge" } }) {
  return d.k === "hire" ? (
    <Chip kind="gold" sm dot>
      Hiring now
    </Chip>
  ) : (
    <Chip kind="am" sm icon="sparkle">
      Emerging demand
    </Chip>
  );
}

/** Why a tie reads as it does: the evidence behind it, only what Merlin has. */
function RelPop({ x, at, clientCos, byId, onClose }: { x: Person; at: { x: number; y: number }; clientCos: Set<string>; byId: Map<string, CoInfo>; onClose: () => void }) {
  const p = x.p;
  const rows: [IconName, string, ReactNode][] = [];
  if (p.last) rows.push(["cal", p.lastKind === "Meeting" ? "Last met" : p.lastKind === "Email" ? "Last emailed" : "Last in touch", `${agoWords(p.last)}`]);
  if (p.tieLine && p.tieLine !== p.why) rows.push(["chat", "Last contact", p.tieLine]);
  rows.push(["trend", "How often", p.why]);
  const how = evidence(x, clientCos, byId).filter((e) => e.ic !== "cal" && e.t !== p.why)[0];
  if (how) rows.push(["network", "How you know them", how.t]);
  const from = [p.src.includes("google") ? "your Google contacts and calendar (dates only, never what was said)" : null, p.src.includes("messages") ? "your messages on Merlin" : null, p.src.includes("linkedin") ? "your LinkedIn files (counts and dates only)" : null].filter(Boolean).join(", ");
  const left = Math.max(12, Math.min(at.x, (typeof window !== "undefined" ? window.innerWidth : 1200) - 312));
  // On the one overlay system, and kept whole on the screen: it opens above its chip when there is no room below.
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, { onEscape: onClose, tab: "trap" });
  const [top, setTop] = useState(at.y);
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight ?? 0;
    setTop(Math.max(8, Math.min(at.y, window.innerHeight - h - 8)));
  }, [at.y]);
  return (
    <div ref={ref} className="m-menu relpop" role="dialog" aria-modal="true" aria-label={`Why ${x.tie}`} style={{ position: "fixed", left, top }} onClick={(e) => e.stopPropagation()}>
      <p className="m-eyebrow muted">{x.tie}</p>
      <dl>
        {rows.map(([ic, k, v]) => (
          <div key={k}>
            <dt>
              <Ic n={ic} />
              {k}
            </dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="m-small">{x.tie ? `${TIE_HINT[x.tie]}. ` : ""}Strong is both ways in the last 3 months, Warm within 12 months, Established is real history since, Dormant is over 2 years ago, Connected is no contact on record. From {from || "your own sources"}.</p>
      <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onClose}>
        Close
      </button>
    </div>
  );
}


/**
 * The network strip: the means to more warm paths, in one or two lines, never a panel of numbers. The counts (the one
 * warm-path number the sidebar shows, the people the member knows, new this week), each source connected or with its
 * Connect, and Invite a fractional. Nothing here is lime: the page's one main action is the strongest path's.
 */
export function NetStrip({
  paths,
  week,
  people,
  fractionals,
  google,
  googleReady,
  linkedin,
  csv,
  onPeople,
  onConnect,
  onConnected,
}: {
  paths: number;
  week: number;
  people: number;
  fractionals: number;
  /** Google on this Merlin: connected, needs a reconnect, not connected; null where Google is not on for Merlin. */
  google: "on" | "reconnect" | "off" | null;
  googleReady: boolean;
  linkedin: boolean;
  csv: boolean;
  onPeople?: () => void;
  onConnect: (k: SourceKey) => void;
  /** Opens the list of them: Fractionals, Connected. */
  onConnected?: () => void;
}) {
  // 1.2K past 999 (lib/compactCount.ts), the exact count in the title.
  const num = (x: number) => compactCount(x);
  const full = (x: number) => (x >= 1000 ? fullCount(x) : undefined);
  const src: { k: SourceKey; name: string; on: boolean; add: string }[] = [
    // Google only where it can be connected on this Merlin (or already is).
    ...(google && (google !== "off" || googleReady) ? [{ k: "google" as const, name: "Google", on: google === "on", add: google === "reconnect" ? "Reconnect Google" : "Connect Google" }] : []),
    { k: "linkedin", name: "LinkedIn connections", on: linkedin, add: "Add your LinkedIn connections" },
    { k: "csv", name: "Contacts file", on: csv, add: "Add a contacts file" },
  ];
  return (
    <section className="m-panel ws-strip" aria-label="Your network" data-net-strip data-map-counts data-warm-count={paths}>
      {!paths && !people && !fractionals && !week ? (
        // Nothing yet: the three zeros on one line, never three lines of nothing (short cards).
        <p className="ws-l1">
          <span>
            <b data-n="paths">0</b> companies through your connections, <b data-n="people">0</b> contacts and connections, <b data-n="fractionals">0</b> {connectedWords(0)}
          </span>
        </p>
      ) : (
      <p className="ws-l1">
        <span>
          <b data-n="paths" title={full(paths)}>{num(paths)}</b> {paths === 1 ? "company" : "companies"} through your connections
        </span>
        {onPeople ? (
          <button type="button" className="ws-link" onClick={onPeople} data-strip-people>
            <b data-n="people" title={full(people)}>{num(people)}</b> {people === 1 ? "contact or connection" : "contacts and connections"}
          </button>
        ) : (
          <span>
            <b data-n="people" title={full(people)}>{num(people)}</b> {people === 1 ? "contact or connection" : "contacts and connections"}
          </span>
        )}
        {onConnected && fractionals > 0 ? (
          <button type="button" className="ws-link" onClick={onConnected} data-strip-connected>
            <b data-n="fractionals" title={full(fractionals)}>{num(fractionals)}</b> {connectedWords(fractionals)}
          </button>
        ) : (
          <span>
            <b data-n="fractionals" title={full(fractionals)}>{num(fractionals)}</b> {connectedWords(fractionals)}
          </span>
        )}
        {week > 0 && (
          <span className="gp-up">
            <b data-n="week" title={full(week)}>+{num(week)}</b> this week
          </span>
        )}
      </p>
      )}
      <ul className="ws-src" aria-label="Where Merlin finds who you know">
        {src.map((x) => (
          <li key={x.k} data-src={x.k} data-on={x.on ? "1" : "0"}>
            {x.on ? (
              <span className="ws-on">
                <Ic n="check" />
                {x.name}
              </span>
            ) : (
              <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => onConnect(x.k)}>
                <Ic n="plus" />
                {x.add}
              </button>
            )}
          </li>
        ))}
        <li data-src="fractionals">
          <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={openInviteKnown} data-invite-more>
            <Ic n="team" />
            Invite a fractional
          </button>
        </li>
      </ul>
    </section>
  );
}
