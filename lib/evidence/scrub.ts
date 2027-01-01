/**
 * A hidden client's spellings and the scrub that takes them out of words the member typed (Evidence Bank). Pure, with no
 * outside package, so lib/table.ts (the proof list) can use it without loading the drafting code.
 */
import { isWord } from "../proposals/reader/vocab";

/** Words in many companies' names: never scrubbed on their own. */
const GENERIC = new Set(
  "client clients health care healthcare clinic clinics group groups software systems system labs partners capital solutions services service learning freight global international technologies technology media digital data cloud bank banking financial finance energy foods food supply works studio studios holdings industries consulting logistics medical dental education network networks marketing sales company ventures brands home homes care center centers north south east west american national united first city county state real estate insurance legal law design creative analytics security robotics automation health systems management advisors advisory foundation school schools university college academy hospital hospitals pharma bio therapeutics energy power solar motors auto retail store stores shop market markets trade trading products product platform apps labs works".split(" "),
);
const LEGAL = /\s*,?\s+(inc|inc\.|llc|l\.l\.c\.|ltd|ltd\.|limited|co|co\.|corp|corp\.|corporation|company|gmbh|plc|pbc)$/i;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A name of two letters ("GE") counts only written as it is, so "ge" in small letters is none. */
const asIs = (x: string) => x.length < 3;
/** Two capitals everybody writes: "AI" alone is not AI Inc. */
const EVERYDAY = new Set("AI IT HR PR TV US UK EU UI UX QA PM VP ID OK".split(" "));
/** "$3M", "$1.3M" and "$2-3M" are amounts, and "31% in Q2" is when: no client called 3M or Q2. */
const AMOUNT = /(?:[$€£¥]\s?|\d[.,]|[$€£¥][\d.,]+[kmb]?\s*(?:-|–|to)\s*)$/i;
const QUARTER = /^Q[1-4]$/;
const AT = /(?:^|[^\p{L}])(?:at|with|joined|left|helped)\s+$/iu;
/** A result's typed words, all of them: what it is, before, after and when. A unit of ordinary words ("hours") is only that. */
export const outcomeAs = <O extends { k: string; before: string; after: string; unit?: string }>(o: O, t: (x: string) => string): O => ({ ...o, k: t(o.k), before: t(o.before), after: t(o.after), ...(o.unit ? { unit: o.unit === o.unit.toLowerCase() && allPlain(o.unit) ? o.unit : t(o.unit) } : {}) });
/** The spellings of a client that must not show while it is hidden: its name, without "The" or "Inc.", and its website. */
export function clientSpellings(name?: string, site?: string): string[] {
  const out = new Set<string>();
  const n = String(name ?? "").replace(/\s+/g, " ").trim();
  if (n) {
    out.add(n);
    const bare = n.replace(/^the\s+/i, "").replace(LEGAL, "").trim();
    if (bare) out.add(bare);
  }
  const host = String(site ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
  if (host) {
    out.add(host);
    // The site's own name too ("northwindclinics" in northwindclinics.example).
    const stem = host.split(".")[0];
    if (stem.length >= 5) out.add(stem);
  }
  // Each distinctive word of the name on its own ("Northwind" in Northwind Clinics), but not a word any company might use.
  for (const w of n.replace(/^the\s+/i, "").replace(LEGAL, "").split(/[\s,&/+-]+/)) if (w.length >= 4 && /^[A-Z0-9]/.test(w) && !GENERIC.has(w.toLowerCase())) out.add(w);
  return [...out].filter((x) => x.length >= 2 && !EVERYDAY.has(x)).sort((a, b) => b.length - a.length);
}
/**
 * What shows beside a hidden client. `keep`: companies. `own`: the member's name and firm. `people`: whoever the case quotes; one who has the client's name
 * as theirs ("Dana Birchwell" of Birchwell Software) is "Dana". `near: false`: only the spellings themselves.
 */
export type Shows = { near?: boolean; keep?: string[]; people?: string[]; own?: string[] };
type Said = { quote?: { by: string } | null; page?: { quote2?: { by: string } }; rn?: { review?: { by: string } } };
/** Who a case names as saying something in it. */
export const peopleOf = (c: Said): string[] => [c.quote?.by, c.page?.quote2?.by, c.rn?.review?.by].filter((x): x is string => !!x?.trim());
type Client = { clientName?: string; clientSite?: string; clientWas?: { name?: string; site?: string }[] };
/** Every spelling a case's client must not show by while it is hidden: as it is called now, and every name and website it had before. */
export const spellingsOf = (c: Client): string[] => [...new Set([{ name: c.clientName, site: c.clientSite }, ...(c.clientWas ?? [])].flatMap((x) => clientSpellings(x.name, x.site)))].sort((a, b) => b.length - a.length);
/** After any change to a case's client: the name and website it had are kept with it, so hiding it later finds them in the member's own words. */
export function keepWas(was: Client, c: Client): void {
  const key = (x: { name?: string; site?: string }) => JSON.stringify([x.name ?? "", x.site ?? ""]);
  const old = { ...(was.clientName ? { name: was.clientName } : {}), ...(was.clientSite ? { site: was.clientSite } : {}) };
  if ((!old.name && !old.site) || (was.clientName === c.clientName && was.clientSite === c.clientSite)) return;
  if (!(c.clientWas ?? []).some((x) => key(x) === key(old))) c.clientWas = [...(c.clientWas ?? []), old];
}
/** Ordinary words alone: "tools company". */
const allPlain = (x: string) => x.split(/[\s&,-]+/).every((w) => !w || GENERIC.has(w.toLowerCase()) || isWord(w));
/**
 * Whether how a hidden client reads ("A software company") says who it is: its name or website now, or a whole name or website it had before, a near spelling too.
 * Of an earlier name no single word counts, and one of ordinary words only written as a name: "Tools Company" had no part in "A tools company".
 */
export function labelNames(label: string, c: Client & Said): boolean {
  const people = peopleOf(c);
  const names = (spellings: string[], near: boolean) => scrubClient(label, spellings, "the client", { near, people }) !== scrubClient(label, []);
  if (names(clientSpellings(c.clientName, c.clientSite), true)) return true;
  return (c.clientWas ?? []).some((was) => {
    const n = String(was.name ?? "").replace(/\s+/g, " ").trim();
    const host = clientSpellings("", was.site)[0];
    return [n, n.replace(/^the\s+/i, "").replace(LEGAL, "").trim(), host ?? ""].some((x) => {
      if (x.length < 2 || EVERYDAY.has(x)) return false;
      const plain = allPlain(x);
      if (!plain && names([x], true)) return true;
      // The first word of a sentence has a capital anyway: of two words or more, the rest says whether it is a name.
      const low = (y: string) => ((z) => z === z.toLowerCase())(/\s/.test(y) ? y.slice(1) : y);
      return [...label.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${esc(x)}(?![\\p{L}\\p{N}])`, "giu"))].some((m) => !plain || !low(m[0]));
    });
  });
}
/** Before an ordinary word in small letters, these say it is only the word: "a closer". */
const A_WORD = /(?:^|[^\p{L}])(?:an?|each|every|any|no|one|more|better|good|first)\s+$/iu;
/** Ordinary words that are companies' names too ("Summit"). In small letters one is only the word ("the summit in May"), unless it opens the sentence or a word before it says somebody was there ("at summit"). */
const ORDINARY = new Set(
  "access agile alloy alpha amber anchor apex arrow atlas aurora autumn axis balance beacon bench blend block bloom boost branch bridge bright bridges canvas catalyst cedar circle clarity clear climb coast common compass complete core corner craft crest current dawn delta domain drift drive echo edge element elevate ember emerge engage epic essential evergreen evolve expert factor field finch flex flight float flow focus forge forward found frame frontier fusion gain gather gauge grain grand gravity grid ground grove grow guide harbor harvest haven hive horizon hub ideal impact indeed index insight instant journey keystone lantern launch layer leap ledger level lever lift light link local loop lumen magnet maple mark matrix meadow merit mesh method mint mission mode momentum monday mosaic motion native nest nexus noble notion oasis oak ocean olive open optimal orbit origin outline outreach pace palm parallel path peak pilot pine pinnacle pioneer pivot pixel plain planet point polar polaris portal precision prime prism progress proof pulse quarry quest radius ramp range ranger rapid reach relay remote ridge ripple rise river root sage sail scale scout segment sequence shift signal silver simple slack slate slope smart snap socket sonar source spark spectrum sphere spring sprint square stack stage steady stellar step stone stream stride stripe summit surge swift switch table tandem target team tempo tide together torch total tower track trail transfer trellis triangle trust turn unity uplift upstream valley vantage vector velocity venture verge vertex vista vital voyage wave whole willow wonder workday zenith zone".split(" "),
);
const THERE = /(?:^|[.!?:]|(?:^|[^\p{L}])(?:at|for|with|from|by|joined|left|helped)\s)\s*$/iu;
const flat = (x: string) => x.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
/** How many letters two words differ by, two swapped ones counting as one, and never more than `max` + 1. */
function apart(a: string, b: string, max: number): number {
  // "Client 12" is no typo of "Client 1".
  if (a.replace(/\D/g, "") !== b.replace(/\D/g, "") || Math.abs(a.length - b.length) > max) return max + 1;
  let [older, row] = [[] as number[], Array.from({ length: b.length + 1 }, (_x, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    const now = [i];
    for (let j = 1; j <= b.length; j++) {
      now[j] = Math.min(row[j] + 1, now[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) now[j] = Math.min(now[j], older[j - 2] + 1);
    }
    [older, row] = [row, now];
  }
  return row[b.length];
}
const WORD = /[\p{L}\p{N}]+(?:['’](?!s(?![\p{L}\p{N}]))[\p{L}\p{N}]+)*/gu;
const JOINED = /^(?: |-|\.| & | ?[-/] ?)$/;
/**
 * A near spelling of a hidden client, which the member typed once and nobody kept: a capitalized word or phrase that starts with the same letter
 * and is one letter off (two, for a name of 8 letters or more), or the same letters with other spaces or capitals ("Mc Gregor"). It takes
 * a word too many sooner than one too few, but never an ordinary English word ("Closed", with a client called Closer: the word list that reads
 * members' proposals, ../proposals/reader/vocab.ts). `shown`: whole names that show here, and `people`, every word of theirs: never taken.
 */
function scrubNear(t: string, spellings: string[], as: string, shown: (from: number, to: number, t: string) => boolean, people: string[]): string {
  const names = [...new Set(spellings.filter((x) => !x.includes(".")).map((x) => flat(x)))].filter((x) => x.length >= 4);
  if (!names.length) return t;
  const kept = new Set(people.flatMap((k) => [k, ...k.split(/\s+/)]).map(flat).filter(Boolean));
  const words = [...t.matchAll(WORD)].map((m) => ({ x: m[0], at: m.index, end: m.index + m[0].length }));
  const most = Math.min(6, Math.max(...spellings.map((x) => x.split(/[\s-]+/).length)) + 1);
  const cap = (x: string) => /^[\p{Lu}\p{N}]/u.test(x);
  let [out, from] = ["", 0];
  for (let i = 0; i < words.length; i++) {
    for (let n = Math.min(most, words.length - i); n > 0; n--) {
      const run = words.slice(i, i + n);
      if (run.some((w, j) => j > 0 && !JOINED.test(t.slice(run[j - 1].end, w.at)))) continue;
      const said = flat(run.map((w) => w.x).join(""));
      // A website or an email is in small letters: "birchwel.com".
      const web = n === 1 && /^\.[a-z]{2,}/i.test(t.slice(run[0].end));
      if (kept.has(said) || shown(run[0].at, run[n - 1].end, t) || (n === 1 && GENERIC.has(said))) continue;
      const plain = run.every((w) => isWord(w.x));
      // "In sight of the goal" is no client called Insight; "Birch Well" is one called Birchwell.
      if (plain && !(n > 1 && run.every((w) => cap(w.x)))) continue;
      const hit = names.some((name) => {
        if (said[0] !== name[0]) return false;
        if (said === name) return cap(run[0].x) || web || (n === 1 && !ORDINARY.has(said));
        const max = name.length >= 8 ? 2 : name.length >= 5 ? 1 : 0;
        return max > 0 && !plain && (web || run.every((w) => cap(w.x))) && apart(said, name, max) <= max;
      });
      if (!hit) continue;
      const end = run[n - 1].end;
      const lead = !t.slice(0, run[0].at).trim() ? t.slice(end).match(/^\s*:\s*/) : null;
      if (lead) {
        const rest = t.slice(end + lead[0].length);
        return scrubNear(rest.charAt(0).toUpperCase() + rest.slice(1), spellings, as, shown, people);
      }
      out += t.slice(from, run[0].at) + as;
      from = end;
      i += n - 1;
      break;
    }
  }
  return out + t.slice(from);
}
/**
 * A text with every spelling of the client replaced by "the client". `as`: "a client", on a page about somebody else. A near spelling goes too (`near`).
 * A company that shows keeps its whole name and nothing more: with Acme Health hidden, "Acme Wealth" stays and "at Acme" does not.
 */
export function scrubClient(text: string, spellings: string[], as: "the client" | "a client" = "the client", o: Shows = {}): string {
  let t = String(text ?? "");
  const names = (x: string[] | undefined) => (x ?? []).map((y) => y.trim()).filter(Boolean);
  const own = names(o.own);
  const people = names(o.people).filter((x) => !own.includes(x));
  const whole = (x: string) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(x)}(?![\\p{L}\\p{N}])`, "giu");
  const bad = new Set(spellings.map((x) => (asIs(x) ? x : x.toLowerCase())));
  const isBad = (x: string) => bad.has(x) || (!asIs(x) && bad.has(x.toLowerCase()));
  for (const p of people) {
    const parts = p.split(/\s+/);
    const left = parts.filter((w) => !w.split(/[^\p{L}\p{N}]+/u).some(isBad));
    if (left.length < parts.length && !isBad(p)) t = t.replace(whole(p), () => left.join(" ") || as);
  }
  const showing = [...names(o.keep), ...own].map(whole);
  const shown = (from: number, to: number, x: string) => showing.some((k) => [...x.matchAll(k)].some((m) => m.index <= from && m.index + m[0].length >= to));
  // "Northwind Clinics: sales off the founder's desk" reads "Sales off the founder's desk", not "The client: ...".
  for (const s of spellings) {
    const lead = new RegExp(`^\\s*${esc(s)}\\s*:\\s*`, asIs(s) ? "" : "i");
    if (lead.test(t)) {
      t = t.replace(lead, "");
      t = t.charAt(0).toUpperCase() + t.slice(1);
      break;
    }
  }
  for (const s of spellings) t = t.replace(new RegExp(`(^|[^A-Za-z0-9])${esc(s)}(?=$|[^A-Za-z0-9])`, asIs(s) ? "g" : "gi"), (m: string, pre: string, at: number) => {
      const said = m.slice(pre.length);
      const from = at + pre.length;
      const before = t.slice(0, from);
      const word = said === said.toLowerCase() && ((ORDINARY.has(said) && !THERE.test(before)) || (A_WORD.test(before) && allPlain(said)));
      // "Go live took a week", with a client called Go.
      const opens = asIs(s) && said !== said.toUpperCase() && (said === "Go" || isWord(said)) && /(?:^|[.!?:]\s+)$/.test(before);
      const figure = (/^\d/.test(said) && AMOUNT.test(before)) || (QUARTER.test(said) && !AT.test(before) && !/^['’]s(?![\p{L}\p{N}])/u.test(t.slice(from + said.length)));
      return word || opens || figure || shown(from, from + said.length, t) ? m : `${pre}${as}`;
    });
  if (o.near !== false && spellings.length) t = scrubNear(t, spellings, as, shown, [...own, ...people]);
  // "the client's" stays; a sentence that now starts with "the client" starts with a capital.
  return t.replace(as === "a client" ? /(^|[.!?]\s+)a client/g : /(^|[.!?]\s+)the client/g, (_m, pre: string) => `${pre}${as === "a client" ? "A client" : "The client"}`);
}

/** Every text in a value goes through `t`, however deep, but under these keys: a part added to a page later is cleaned without anyone remembering to. */
export function everyText<V>(v: V, t: (x: string) => string, but: readonly string[] = []): V {
  if (typeof v === "string") return t(v) as V;
  if (Array.isArray(v)) return v.map((x) => everyText(x, t)) as V;
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, but.includes(k) ? x : everyText(x, t)])) as V;
}
