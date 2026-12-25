/**
 * Invite the fractionals you know, the pure half: people from the member's own sources, merged into one entry a person,
 * graded by lib/fractionalSignals.ts, the exclusions applied, ranked. The server (lib/growMine.ts) gathers the people and
 * says who they are on Merlin's record; lib/grow.ts keeps the addresses. No imports from the table.
 *
 * Owner, Dec 16, 2026: candidates come only from the member's own sources (never someone they don't know), each with
 * where Merlin saw them and why it thinks they work as a fractional, strongest first, then the people the member is most
 * in touch with. Nothing is sent without the member's tap.
 */
import { WEIGHTS, abroadByEmail, domainSignal, gradeOf, meetTitleSignal, titleSignals, type Grade, type Signal } from "./fractionalSignals";
import { foldLetters, spelledName } from "./likelyName";
import { profileSlugOf } from "./linkedinLink";
import { STEP_EVERY, runSync, type Steps } from "./stepping";

/** Where Merlin saw someone, in the member's own sources. */
export type SourceKey = "linkedin" | "contacts" | "calendar" | "gmail" | "granola" | "claude" | "csv";
export const SOURCE_WORDS: Record<SourceKey, string> = {
  linkedin: "LinkedIn",
  contacts: "Google contacts",
  calendar: "Calendar",
  gmail: "Gmail",
  granola: "Granola",
  claude: "Claude or ChatGPT",
  csv: "Contacts file",
};

/** One sighting of a person in one of the member's sources. Only the member's own data; never shown to anyone else. */
export interface SourcePerson {
  src: SourceKey;
  name: string | null;
  email: string | null;
  title: string | null;
  /** The company or firm beside their name in that source (LinkedIn's Company, a contact's organization). */
  company?: string | null;
  /** Their LinkedIn profile slug (the member's own file). */
  slug?: string | null;
  meetings?: number;
  emails?: number;
  /** Their last contact with the member (ISO or YYYY-MM-DD). */
  last?: string | null;
  /** The member's own Claude or ChatGPT said they work as a fractional. */
  claude?: boolean;
  /** Granola meeting titles they were on (ordering only). */
  meetTitles?: string[];
  /** Known to be in California or outside the United States. */
  away?: boolean;
  /** A row of a file the member uploaded (their connections or contacts file): what the monthly email may name them by. */
  file?: true;
  /** One of the member's own saved Google contacts: what an email to that member alone may name them by, while Google is connected. */
  saved?: true;
  /** Filled by the server: Merlin's record of them as a fractional ("r:<record id>"), and the reason in words. */
  record?: { key: string; why: string; away?: boolean } | null;
  /** Filled by the server: the member they are. */
  member?: string | null;
}

/** Someone offered on the invite screen. `id` names them for this member alone; the address never leaves the server. */
export interface Candidate {
  id: string;
  name: string;
  initials: string;
  title: string;
  /** The strongest reason, one line ("On Merlin's record as a Fractional CRO"). */
  line: string;
  /** Up to 3 reasons, strongest first, then where Merlin saw them ("12 meetings since 2023"). */
  why: string[];
  src: SourceKey[];
  grade: Grade;
  score: number;
  /** How the invite can go: Merlin emails it, the member sends it on LinkedIn, or the member adds an address. */
  reach: "email" | "linkedin" | "none";
  /** Their LinkedIn profile, from the member's own file. */
  linkedin: string | null;
  /** On Merlin's record: invite through the person's record (POST grow.invite { who }). */
  who: string | null;
  last: string | null;
  /** More than one address of theirs is in the member's own sources: how many. The most recent is used, and the member can switch. */
  mails?: number;
}

/** One of the member's own addresses for someone, with their last contact there. */
export interface OwnMail {
  email: string;
  last: string | null;
}

/** One row of the member's own that says who someone is. */
export interface OwnRow {
  name: string;
  title: string;
  company: string;
  email: string | null;
}

/** A person merged across sources, as the ranking reads them (the address kept for the server only). */
export interface Merged extends Omit<Candidate, "id" | "initials" | "mails"> {
  email: string | null;
  /** Every address of theirs in the member's own sources, the most recent contact first. */
  own: OwnMail[];
  /** Addresses that may be theirs (a first name alone, or a name two people share): asked, never used by themselves. */
  maybe: string[];
  slug: string | null;
  member: string | null;
  away: boolean;
  /** The key the exclusions and the id read: the record key, else the address, else the profile, else the name. */
  key: string;
  /** As a file the member uploaded has them (its own words, never Google's), or null when no file does. */
  file: OwnRow | null;
  /** As the member's own saved Google contacts have them, or null. For their own screens and emails to them alone. */
  saved: OwnRow | null;
}

const flat = (v: unknown) =>
  String(v ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const EMAIL_RE = /^[^\s@<>,]+@[^\s@<>,]+\.[a-z]{2,}$/i;
const cleanMail = (v: unknown) => {
  const e = flat(v).toLowerCase();
  return EMAIL_RE.test(e) ? e : null;
};
/** A full name as Merlin compares names: lowercase letters and spaces, two words at least, else null. */
export const fullNameKey = (v: unknown) => {
  const k = flat(v)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\([^)]*\)|,.*$/g, " ")
    .replace(/[^a-z0-9' -]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return k.includes(" ") ? k : null;
};
const dayOf = (v: string | null | undefined) => (v && /^\d{4}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const yearOf = (v: string | null) => (v ? v.slice(0, 4) : null);

/** Where Merlin saw them, as one reason: "12 meetings since 2023", "In your LinkedIn connections". */
function touchWhy(src: Set<SourceKey>, meetings: number, emails: number, first: string | null): string {
  if (meetings >= 2) return `${meetings} meetings${first ? ` since ${yearOf(first)}` : ""}`;
  if (meetings === 1) return "Met once";
  if (emails >= 2) return `${emails} emails back and forth`;
  if (src.has("linkedin")) return "In your LinkedIn connections";
  if (src.has("contacts")) return "In your Google contacts";
  if (src.has("claude")) return "From your Claude or ChatGPT";
  if (src.has("csv")) return "In your contacts file";
  return `In your ${SOURCE_WORDS[[...src][0] ?? "contacts"]}`;
}

/** A name's first and last word, letters only ("Søren O'Neil, CPA" is soren, oneil). Null for a one-word name. */
function firstLast(name: unknown): [string, string] | null {
  const w = foldLetters(flat(name).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase())
    .replace(/\([^)]*\)|,.*$/g, " ")
    .split(/\s+/)
    .map((x) => x.replace(/[^a-z]/g, ""))
    .filter(Boolean);
  return w.length >= 2 && w[0].length >= 2 && w[w.length - 1].length >= 2 && !flat(name).includes("@") ? [w[0], w[w.length - 1]] : null;
}
/** At most this many people share a first name before an address with only that name says nothing about any of them. */
const FIRST_ONLY_MAX = 3;
const MAYBE_MAX = 3;

/**
 * Merge sightings into people: the same record, address or profile link, then the same full name where the two hold
 * no different address or profile link (a name alone never matches anyone on Merlin's record). Then grade
 * each: the strongest signal, the record's first. People with no signal at LIKELY or more are dropped here.
 */
export const mergePeople = (people: readonly SourcePerson[], o: MergeOpts): Merged[] => runSync(mergeSteps(people, o));
interface MergeOpts { firmDomains?: ReadonlySet<string>; self?: string | null; nowMs: number }
/** mergePeople in steps, for the server: a member's 40,000 rows are never merged in one piece. */
export function* mergeSteps(people: readonly SourcePerson[], o: MergeOpts): Steps<Merged[]> {
  let at = 0;
  const parent: number[] = people.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (a: number, b: number) => void (parent[find(a)] = find(b));
  const firstBy = new Map<string, number>();
  const keyed = (k: string | null, i: number) => {
    if (!k) return;
    const had = firstBy.get(k);
    if (had === undefined) firstBy.set(k, i);
    else join(i, had);
  };
  const self = cleanMail(o.self);
  for (const [i, p] of people.entries()) {
    if ((++at & STEP_EVERY) === 0) yield;
    keyed(p.record ? `r|${p.record.key}` : null, i);
    keyed(p.member ? `m|${p.member}` : null, i);
    keyed(cleanMail(p.email) ? `e|${cleanMail(p.email)}` : null, i);
    keyed(p.slug ? `u|${p.slug.toLowerCase()}` : null, i);
  }
  // Then the same full name, only where the two hold no different address or profile link (two people, one name).
  const marks = new Map<number, { e: Set<string>; u: Set<string> }>();
  const markOf = (r: number) => {
    let m = marks.get(r);
    if (!m) marks.set(r, (m = { e: new Set(), u: new Set() }));
    return m;
  };
  for (const [i, p] of people.entries()) {
    if ((++at & STEP_EVERY) === 0) yield;
    const m = markOf(find(i));
    const e = cleanMail(p.email);
    if (e) m.e.add(e);
    if (p.slug) m.u.add(p.slug.toLowerCase());
  }
  const clash = (a: Set<string>, b: Set<string>) => a.size > 0 && b.size > 0 && ![...a].some((x) => b.has(x));
  const byName = new Map<string, number[]>();
  for (const [i, p] of people.entries()) {
    if ((++at & STEP_EVERY) === 0) yield;
    const k = fullNameKey(p.name);
    if (!k) continue;
    const l = byName.get(k);
    if (l) l.push(i);
    else byName.set(k, [i]);
  }
  for (const idx of byName.values()) {
    for (let a = 1; a < idx.length; a++) {
      if ((++at & STEP_EVERY) === 0) yield;
      for (let b = 0; b < a; b++) {
        const ra = find(idx[a]);
        const rb = find(idx[b]);
        if (ra === rb) break;
        const ma = markOf(ra);
        const mb = markOf(rb);
        if (clash(ma.e, mb.e) || clash(ma.u, mb.u)) continue;
        join(idx[a], idx[b]);
        const r = find(idx[a]);
        const mr = markOf(r);
        for (const x of [...ma.e, ...mb.e]) mr.e.add(x);
        for (const x of [...ma.u, ...mb.u]) mr.u.add(x);
        break;
      }
    }
  }
  // Then an address with no name beside it (a calendar guest, someone they email): "pat.lee@" or "patlee@" joins Pat Lee
  // when exactly one person in the member's sources has that full name. A name two people share, or a first name alone,
  // is asked, never joined (the rule of the member's own ties, lib/likelyName.ts).
  const maybe = yield* askNameless(people, find, join, self);
  const groups = new Map<number, SourcePerson[]>();
  for (const [i, p] of people.entries()) {
    if ((++at & STEP_EVERY) === 0) yield;
    const r = find(i);
    const l = groups.get(r);
    if (l) l.push(p);
    else groups.set(r, [p]);
  }
  const out: Merged[] = [];
  for (const [root, g] of groups) {
    if ((++at & 31) === 0) yield;
    const name = flat(g.map((p) => p.name).find((n) => flat(n).includes(" ") && !flat(n).includes("@")) ?? g.find((p) => p.name)?.name ?? "").slice(0, 80);
    if (!name || name.includes("@")) continue;
    // The address: the member's own sources first (contacts, Gmail, calendar, files), never their own.
    // Several: the one with the most recent contact.
    const own = ownMails(g, self);
    const emails = own.map((x) => x.email);
    if (self && g.some((p) => cleanMail(p.email) === self)) continue;
    const email = emails[0] ?? null;
    const slug = g.find((p) => p.slug)?.slug ?? null;
    const titles = g.map((p) => flat(p.title)).filter(Boolean);
    const title = [...titles].sort((a, b) => (titleSignals(b)[0]?.w ?? 0) - (titleSignals(a)[0]?.w ?? 0))[0] ?? "";
    const signals: Signal[] = [];
    const rec = g.find((p) => p.record)?.record ?? null;
    if (rec) signals.push({ kind: "record", w: WEIGHTS.record, why: rec.why });
    if (g.some((p) => p.claude)) signals.push({ kind: "claude", w: WEIGHTS.claude, why: "Your Claude or ChatGPT says they're a fractional" });
    for (const p of g) signals.push(...titleSignals(p.title, p.company));
    for (const e of emails) {
      const d = domainSignal(e, o.firmDomains);
      if (d) signals.push(d);
    }
    for (const p of g) for (const t of p.meetTitles ?? []) {
      const m = meetTitleSignal(t);
      if (m) signals.push(m);
    }
    // One reason a kind, strongest first.
    const byKind = new Map<string, Signal>();
    for (const s of signals.sort((a, b) => b.w - a.w)) if (!byKind.has(s.kind)) byKind.set(s.kind, s);
    const sig = [...byKind.values()];
    const top = sig[0]?.w ?? 0;
    const grade = gradeOf(top);
    if (!grade) continue;
    const src = new Set(g.map((p) => p.src));
    const meetings = Math.max(0, ...g.map((p) => Math.floor(Number(p.meetings) || 0)));
    const mails = Math.max(0, ...g.map((p) => Math.floor(Number(p.emails) || 0)));
    // The member's own row whose title says the most, in their files and in their saved contacts.
    const rowOf = (is: (p: SourcePerson) => unknown): OwnRow | null => {
      const r = g.filter((p) => is(p) && p.name).sort((a, b) => (titleSignals(b.title, b.company)[0]?.w ?? 0) - (titleSignals(a.title, a.company)[0]?.w ?? 0))[0];
      return r ? { name: flat(r.name), title: flat(r.title), company: flat(r.company), email: cleanMail(r.email) } : null;
    };
    const days = g.map((p) => dayOf(p.last)).filter((x): x is string => !!x).sort();
    const last = days[days.length - 1] ?? null;
    const first = days[0] ?? null;
    const touch = touchWhy(src, meetings, mails, meetings >= 2 ? first : null);
    const why = [...new Set([...sig.filter((s) => s.w >= 40).map((s) => s.why), touch])].slice(0, 3);
    // Strength first, then how much they are in touch, then how recently.
    const age = last ? (o.nowMs - Date.parse(`${last}T12:00:00Z`)) / 86_400_000 : Infinity;
    const score =
      top +
      Math.min(2, sig.filter((s) => s.w >= 40).length - 1) * 6 +
      Math.min(24, meetings * 2) +
      Math.min(10, Math.floor(mails / 3)) +
      (age <= 90 ? 10 : age <= 365 ? 5 : 0) +
      Math.min(3, src.size - 1) * 3;
    out.push({
      key: rec?.key ?? (email ? `e:${email}` : slug ? `u:${slug.toLowerCase()}` : `n:${fullNameKey(name) ?? name.toLowerCase()}`),
      name,
      title: title.slice(0, 80),
      line: why[0],
      why,
      src: [...src],
      grade,
      score,
      reach: rec || email ? "email" : slug ? "linkedin" : "none",
      linkedin: profileSlugOf(slug) ? `https://www.linkedin.com/in/${encodeURIComponent(profileSlugOf(slug)!)}/` : null,
      who: rec?.key ?? null,
      last,
      email,
      own,
      maybe: (maybe.get(root) ?? []).filter((e) => !emails.includes(e)).slice(0, MAYBE_MAX),
      slug,
      file: rowOf((p) => p.file),
      saved: rowOf((p) => p.saved),
      member: g.find((p) => p.member)?.member ?? null,
      away: g.some((p) => p.away) || !!rec?.away || emails.some(abroadByEmail),
    });
  }
  return out;
}

/** One person's addresses, the most recent contact first; with no date, the one they meet and write to most, then as found. */
function ownMails(g: readonly SourcePerson[], self: string | null): OwnMail[] {
  const by = new Map<string, OwnMail & { n: number }>();
  for (const p of g) {
    const e = cleanMail(p.email);
    if (!e || e === self) continue;
    const last = dayOf(p.last);
    const n = Math.floor(Number(p.meetings) || 0) + Math.floor(Number(p.emails) || 0);
    const had = by.get(e);
    if (!had) by.set(e, { email: e, last, n });
    else {
      if (last && (!had.last || last > had.last)) had.last = last;
      had.n = Math.max(had.n, n);
    }
  }
  return [...by.values()].sort((a, b) => (b.last ?? "").localeCompare(a.last ?? "") || b.n - a.n).map(({ email, last }) => ({ email, last }));
}

/**
 * Addresses with no full name beside them, against the people who have one. Joins in place (the caller's union), and
 * answers the addresses to ask about, by person, the most recent first.
 */
function* askNameless(people: readonly SourcePerson[], find: (i: number) => number, join: (a: number, b: number) => void, self: string | null): Steps<Map<number, string[]>> {
  let at = 0;
  const byFull = new Map<string, Set<number>>();
  const byFirst = new Map<string, Set<number>>();
  const named = new Set<number>();
  /** Known to Merlin by their own address, link or record: never joined to anyone by the look of an address. */
  const known = new Set<number>();
  const put = (m: Map<string, Set<number>>, k: string, r: number) => void (m.get(k) ?? m.set(k, new Set()).get(k)!).add(r);
  for (const [i, p] of people.entries()) {
    if ((++at & STEP_EVERY) === 0) yield;
    const r = find(i);
    if (p.record || p.member) known.add(r);
    const n = firstLast(p.name);
    if (!n) continue;
    named.add(r);
    put(byFull, `${n[0]} ${n[1]}`, r);
    put(byFull, `${n[0]}${n[1]}`, r);
    put(byFirst, n[0], r);
  }
  const joins: [number, number][] = [];
  const asks: { r: number; e: string; last: string }[] = [];
  const seen = new Set<string>();
  for (const [i, p] of people.entries()) {
    if ((++at & STEP_EVERY) === 0) yield;
    const e = cleanMail(p.email);
    const r = find(i);
    if (!e || e === self || named.has(r) || known.has(r) || seen.has(e)) continue;
    seen.add(e);
    const local = e.split("@")[0].replace(/\+.*$/, "");
    // The name beside it, when there is one word of it, has to be their first name too.
    const one = flat(p.name).includes("@") ? "" : foldLetters(flat(p.name).toLowerCase()).replace(/[^a-z]/g, "");
    const spelled = spelledName(`${local}@x`)?.toLowerCase() ?? (/^[a-z]{5,}$/.test(local) ? local : null);
    const full = [...((spelled && byFull.get(spelled)) || [])].filter((x) => !one || (byFirst.get(one)?.has(x) ?? false));
    if (full.length === 1) {
      joins.push([i, full[0]]);
      continue;
    }
    const last = dayOf(p.last) ?? "";
    if (full.length) {
      full.forEach((x) => asks.push({ r: x, e, last }));
      continue;
    }
    const first = /^[a-z]{2,}$/.test(local) ? byFirst.get(local) : undefined;
    if (first && first.size <= FIRST_ONLY_MAX) first.forEach((x) => asks.push({ r: x, e, last }));
  }
  for (const [a, b] of joins) join(a, b);
  const out = new Map<number, string[]>();
  for (const x of asks.sort((a, b) => b.last.localeCompare(a.last))) {
    const r = find(x.r);
    const l = out.get(r) ?? out.set(r, []).get(r)!;
    if (!l.includes(x.e)) l.push(x.e);
  }
  return out;
}

/** Why someone found is not offered (counts only, for the empty state and Health). */
export type Skip = "member" | "away" | "invited" | "optedOut" | "test";

/**
 * The people offered, ranked: fractionals found in the member's own sources, minus members (offered as "On Merlin,
 * connect" instead), people known to be in California or outside the US, people a member invited in the last
 * REINVITE_DAYS (members' invites only: Merlin's starter emails and the claim-your-seat outreach are not a member's
 * invite and never hide anyone), anyone who opted out, and test accounts.
 */
export function rankCandidates(
  merged: readonly Merged[],
  o: { idOf: (key: string) => string; invited: (m: Merged) => boolean; optedOut: (m: Merged) => boolean; isTest: (name: string, email: string | null) => boolean },
): { people: Candidate[]; skipped: Record<Skip, number> } {
  const skipped: Record<Skip, number> = { member: 0, away: 0, invited: 0, optedOut: 0, test: 0 };
  const people: Candidate[] = [];
  for (const m of merged) {
    const why: Skip | null = m.member ? "member" : m.away ? "away" : o.isTest(m.name, m.email) ? "test" : o.optedOut(m) ? "optedOut" : o.invited(m) ? "invited" : null;
    if (why) {
      skipped[why]++;
      continue;
    }
    const { email: _e, own, maybe: _y, slug: _s, member: _m, away: _a, file: _f, saved: _v, key, ...c } = m; // eslint-disable-line @typescript-eslint/no-unused-vars
    people.push({ id: o.idOf(key), initials: initialsOf(m.name), ...c, ...(own.length > 1 ? { mails: own.length } : {}) });
  }
  people.sort((a, b) => b.score - a.score || (b.last ?? "").localeCompare(a.last ?? "") || a.name.localeCompare(b.name));
  return { people, skipped };
}

export function initialsOf(name: string): string {
  const w = flat(name)
    .replace(/[^\p{L}\s'-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w.length > 1 ? (w[w.length - 1][0] ?? "") : "")).toUpperCase() || "?";
}

/** The member's typed "Name or email" narrows the list: every word in the name, title or reason, or the address's start. */
export function matchesQuery(c: Pick<Candidate, "name" | "title" | "why">, email: string | null, q: string): boolean {
  const words = flat(q).toLowerCase().split(" ").filter(Boolean);
  if (!words.length) return true;
  const hay = `${c.name} ${c.title} ${c.why.join(" ")}`.toLowerCase();
  const e = (email ?? "").toLowerCase();
  return words.every((w) => hay.includes(w) || (w.includes("@") ? e === w || e.startsWith(w) : e.startsWith(w)));
}
