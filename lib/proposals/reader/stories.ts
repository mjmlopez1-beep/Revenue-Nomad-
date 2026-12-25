/**
 * The work a member says they have done, out of an uploaded proposal: one story for each client, titled
 * by the client's name or what the file calls the work, with the words that client said of it. A story
 * opens with whose work it was, however it is set: a heading over a paragraph, "Pinecrest Labs, 40 people.
 * They were ...", "Pinecrest Labs (software, 40 reps)" over a list, or "Before that, Pinecrest, who sell
 * paint". A form, a list of references to call, a figure alone, or the results of someone put forward
 * for the job is no story. Word for word: nothing is added. Pure.
 */
import { words } from "./doc";
import type { Part } from "./kinds";
import { isTitled, TITLE } from "./names";
import { isDay, isFirstName, isState, isStateName, isTool, isWord } from "./vocab";

export interface Story {
  title: string;
  body: string;
  /** What that client said, with who said it. */
  quote?: string;
  said?: string;
  /** Whose work it was, when the title names them. */
  client?: string;
}
const QUOTE = /^[“"]([^”"]{12,600})[”"]?\.?\s*(?:[-–—~|]\s*)?(.{0,140})$/;
const isQuote = (t: string) => /^[“"]/.test(t) && words(t).length >= 4;
/** Words of praise at the end of a line, and who said them: “We should have asked sooner.” Renee Oduya, COO */
const QUOTE_AFTER = /^(.{12,}?)\s+[“"]([^”"]{20,600})[”"]\s*(?:[-–—~|]\s*)?(\p{Lu}[^.!?]{2,80})?\.?$/u;
/** "5x", "$6.4M", "3 hires": a figure set large, not the name of anyone's work. */
const FIGURE = /^[$€£]?\s?\d[\d,.]*\s?(?:%|x|k|m|\+|percent)?(?:\s+\S+){0,2}$/i;
/** "Lucinda Harrow, partner, Fenn & Harrow": who said the words above. */
const SAYER = (t: string) => words(t).length <= 14 && !/[.!?]$/.test(t.replace(/\b(?:Inc|Co|Ltd|Corp|Jr|Sr)\.$/, "")) && (TITLE.test(t) || /,/.test(t) || /^[-–—~]/.test(t)) && /^[-–—~\s]*(?:Dr\. |Managing |Senior |Former )?\p{Lu}/u.test(t);
const FORM = /\b(?:policy number|certificate|insured|insurer|holder|coverage|liability limit|naic|w-?9|taxpayer|ein\b|duns|references? available|contact person|phone|telephone|email)\b/i;
const DID = /\b(?:went|grew|rose|fell|dropped|cut|moved|improved|increased|reduced|saved|raised|doubled|tripled|brought|closed|hired|built|rebuilt|helped|won|launched|led|ran|prepared|made|killed|took|takes|stopped|put|gave|turned|opened|designed|set up|worked|trained|created|delivered|replaced|now)\b/i;
/** Told as something that happened, or that is so now and was not. */
const PAST = /\b(?:was|were|had|did|came|got|quit|left|lost|found|shut|fixed|used to|promoted|walked|covered|signed|started|kept|asked|\p{L}{3,}ed)\b/iu;
/** A sentence about its own subject, not a line that only says what a company is. */
const VERBED = /\b(?:is|are|was|were|am|be|been|has|have|had|does|do|did|will|would|can|could|should|may|might|shall|went|came|quit|got|took|let|lets|i|we|you|it|they|he|she|this|that|there|who|which|if|when)\b|\b\p{L}{3,}ed\b|n(?:'|’)t\b/iu;
const tidyTitle = (s: string) => s.replace(/^[-–—~•\s]+|[\s.:,;–—-]+$/g, "").slice(0, 120).trim();
const nameOf = (s: string) => tidyTitle(s.replace(/\s*[(:].*$/, "").replace(/,.*$/, "")).toLowerCase();

/** What makes a description a company's: how many they are, what they make, where they sit. */
const SIZE = /\b(?:\d[\d,]*\+?|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozens? of|a dozen|hundreds of)[ -](?:\p{L}+[ -]){0,2}(?:people|persons?|staff|employees|heads|shops|stores|sites|rigs|trucks|offices|schools|preschools|homes|bakeries|restaurants|practices|clinics|reps|engineers|locations|gyms|plants|branches|units|beds|seats|labs|drivers|teachers|customers|members|teams)\b/iu;
const MADE = /\b(?:works|labs?|foods?|group|partners|freight|dental|software|health|systems?|schools?|homes|logistics|supply|industries|studios?|media|energy|medical|pharmacy|bank|capital|holdings|brands?|co|inc|llc|ltd|plc|gmbh|clinics?|theatre|theater|museum|dairy|farms?|brewery|bakery|butchers|cycles|coatings|packaging|storage|services|tutoring|payroll|ambulance|cabinets?|robotics|scales|cases|company|corporation|association|foundation|university|college|hotels?|airlines?|motors|marine|textiles?|laundry|linen)\b\.?$/i;
const NAME = /^((?:The\s+)?(?:\p{Lu}[\p{L}\d'’&-]*|\d+\p{Lu}\p{L}*)(?:\s+(?:\p{Lu}[\p{L}\d'’&-]*|&|and|of|the)(?=[\s,.(:;–—-]|$)){0,6})/u;
const SMALL_END = /\s+(?:&|and|of|the)$/i;
const NOT_A_NAME = /^(?:I|We|You|He|She|They|It|A|An|If|When|What|Who|How|Why|Where|This|That|These|Those|There|Then|My|Our|Your|Their|His|Her|No|Not|Yes|One|Two|Three|Four|Five|Six|All|Both|Each|Every|Some|Most|In|On|At|By|For|From|To|With|Until|Since|After|Before|Because|So|And|But|Or|First|Second|Third|Next|Last|Same|New|Week|Weeks|Month|Months|Day|Days|Phase|Step|Monthly|Weekly|Total|Payment|Notice|Yep|Yes|Yeah|Nope|Sure|Well|OK|Okay|Short|Thanks|Hi|Hello|Hey|Dear)$/;
export interface Opener {
  /** Whose work it was, and what the file says they are. */
  title: string;
  name: string;
  /** What the line goes on to say. */
  rest: string;
  /** Said in running words ("Pinecrest make software"), not set apart. */
  prose?: true;
}
/** Could these be a company's name? `told`: the line also says what they are, or how many. */
function nameLike(raw: string, told: boolean): boolean {
  const w = raw.replace(/^The\s+/, "").split(/\s+/).filter((x) => /^\p{Lu}|^\d+\p{Lu}/u.test(x));
  if (!w.length || raw.length < 3 || /^I['’]/.test(w[0]) || NOT_A_NAME.test(w[0]) || w.some((x) => isDay(x)) || TITLE.test(raw)) return false;
  if (isTool(raw) || (w.length === 1 && isTool(w[0]))) return false;
  const odd = w.some((x) => !isWord(x.replace(/['’]s$/, "")) && !isFirstName(x) && !/^\p{Lu}{2,4}$/u.test(x));
  // "Marcus Bell" is a person.
  if (isFirstName(w[0]) && w.length <= 3 && !MADE.test(raw) && !/[&]|\band\b/.test(raw)) return false;
  return odd || MADE.test(raw) ? w.length > 1 || told || !isWord(w[0]) : w.length > 1 && told;
}
/** What a line says of a company, right after its name: what it is, not who someone is, where a city lies or whom a thing is for. */
const describes = (s: string) => !VERBED.test(s) && !TITLE.test(s) && !/\bv?C\p{Lu}{1,2}O\b/u.test(s) && !/^(?:for|with|from|by|to|and|or|but|as|at|on|per|plus|including|not)\b/i.test(s) && !/^\p{Lu}[\p{L}\d]*$/u.test(s.trim()) && !isState(s.split(/[\s,]/)[0]) && !isStateName(s.split(/,|\s+(?:and|-|–)\s/)[0]);
/** Whose work a line opens with, or null. `next`: the sentence after it. */
export function openerOf(raw: string, next = ""): Opener | null {
  const t = raw.replace(/^(?:\(?\d{1,3}[.)]\s+|\d[\d.,]*\s?(?:x|%|\+)\s+(?=\p{Lu}))/iu, "").trim();
  const m = t.match(NAME);
  if (m) {
    const name = m[1].replace(SMALL_END, "").trim();
    const after = t.slice(m[1].length);
    const title = (s: string) => tidyTitle(s);
    // "Pinecrest Labs (software, 40 reps)", then maybe what happened.
    const p = after.match(/^\s*\(([^)]{3,80})\)\s*(?:[.:,–—-]\s*)?(.*)$/u);
    if (p && describes(p[1]) && nameLike(name, true)) return { name, title: title(`${name} (${p[1]})`), rest: p[2].trim() };
    // "Pinecrest Labs, billing software, 40 people."
    const c = after.match(/^,\s+([^.!?:]{3,90}?)(?:[.:]\s*|\s+[–—]\s+|$)(.*)$/u);
    if (c && (describes(c[1]) || (/^\p{Lu}\p{Ll}+$/u.test(c[1]) && !isState(c[1]) && !isStateName(c[1]) && MADE.test(name))) && words(c[1]).length <= 12 && nameLike(name, SIZE.test(c[1]) || PAST.test(c[2]) || (!c[2] && PAST.test(next)))) return { name, title: title(`${name}, ${c[1]}`), rest: c[2].trim() };
    // "Pinecrest Labs. Billing software, 40 people." and "Pinecrest Labs." over what happened there.
    if (/^\.?$/.test(after.trim()) && words(name).length <= 6) {
      const what = next.replace(/[.!]$/, "");
      if (what && describes(what) && words(what).length <= 10 && nameLike(name, SIZE.test(what))) return { name, title: title(`${name}, ${what.charAt(0).toLowerCase()}${what.slice(1)}`), rest: "\u0000" };
      if (nameLike(name, false) && (PAST.test(next) || DID.test(next))) return { name, title: name, rest: "" };
      return null;
    }
    // "Pinecrest Labs: what changed" and "Pinecrest Labs — Cut the plan in half."
    const d = after.match(/^\s*(?::|\s[–—-])\s+(\S.*)$/u);
    if (d && words(name).length <= 6 && nameLike(name, false) && (PAST.test(d[1]) || DID.test(d[1]))) return { name, title: name, rest: d[1].trim() };
  }
  // "Before that, Pinecrest, who sell paint to schools." and "Pinecrest build tills for bakeries, 90 shops so far."
  const v = t.match(/^(?:(?:[Yy]ep|[Yy]es|[Ss]ure|[Ww]ell|[Bb]efore that|[Aa]fter that|[Tt]hen|[Ee]arlier|[Ll]ater|[Mm]ost recently|[Ll]ast year|[Nn]ext|[Aa]lso|[Aa]nd)[,.:]?\s+)?((?:[Tt]he\s+)?\p{Lu}[\p{L}\d'’&-]*(?:\s+(?:&|and|of|\p{Lu}[\p{L}\d'’&-]*)){0,4}),?\s+(?:(?:who|which)\s+)?(?:make|makes|sell|sells|do|does|run|runs|build|builds|design|designs|ship|ships|provide|provides|teach|teaches|is an?|are an?|was an?|were an?)\s+(?!not\b)\S/u);
  if (v) {
    const name = v[1].replace(SMALL_END, "");
    const w = name.split(/\s+/);
    if (!NOT_A_NAME.test(w[0]) && !/^I['’]/.test(w[0]) && !(w.length === 1 && isWord(w[0]) && isWord(w[0].toLowerCase()) && s2(t)) && !isDay(w[0]) && !isTool(name) && !TITLE.test(name) && !(isFirstName(w[0]) && w.length <= 3 && !MADE.test(name)) && !/^(?:Marketing|Sales|Finance|Operations|Leadership|Support|Pricing|Work|Everything|Nothing|Nobody|Everyone|People|Quality|Success)$/i.test(name)) return { name, title: name, rest: t, prose: true };
  }
  // No name, only what they are: "A 40 person software company: ..."
  const a = t.match(/^((?:an?|one)\s+[^.:;!?]{6,90}?\b(?:company|firm|group|shop|practice|manufacturer|agency|start-?up|nonprofit|charity|school|clinic|brand|distributor|broker|retailer|wholesaler|hospital|studio|chain|contractor|builder|lender|bank|marketplace)(?:\s+(?:in|with|of|near)\s+[^.:;!?]{2,50}?)?)\s*[.:–—-]\s+(\S.*)$/iu);
  if (a && !VERBED.test(a[1]) && (PAST.test(a[2]) || DID.test(a[2]))) return { name: "", title: tidyTitle(a[1]), rest: a[2].trim() };
  return null;
}
/** One plain word opens many a sentence ("Everything is a draft"): a company only when the line says "who" or "which" of it, or how many they are. */
const s2 = (t: string) => !/^\S+(?: \S+){0,3},? (?:who|which) /.test(t) && !SIZE.test(t);
const splitUp = (t: string): string[] => {
  const out: string[] = [];
  for (const b of t.split(/(?<=[.!?]["”’)\]]?)\s+(?=["“‘(\[]?[\p{Lu}\d$£€])/u)) {
    if (out.length && /(?:^|\s)(?:Inc|Co|Corp|Ltd|Dr|Mr|Mrs|Ms|St|No|vs|approx|\p{Lu})\.$/u.test(out.at(-1)!)) out[out.length - 1] += ` ${b}`;
    else out.push(b);
  }
  return out;
};
const plainLine = (l: string) => l.replace(/^(?:## |- )/, "").replace(/^\(?\d{1,3}[.)]\s+(?=\p{Lu})/u, "").trim();

/** How many clients' stories open in these words: two, or one with what they said of it, is past work whatever its title. */
export function casesIn(body: string): number {
  const L = body.split("\n").filter((l) => l.trim());
  const names = new Set<string>();
  L.forEach((l, i) => {
    if (l.includes(" | ")) return;
    const s = splitUp(plainLine(l));
    const under = L[i + 1] && !L[i + 1].startsWith("## ") ? plainLine(L[i + 1]) : "";
    // Set apart at the head of a line: or, in running words, in its first two sentences.
    const o = openerOf(s[0], s[1] ?? under) ?? (s[1] && words(s[0]).length <= 3 ? openerOf(s[1], s[2] ?? under) : null);
    if (!o) return;
    const told = `${o.rest} ${s.slice(1).join(" ")} ${s.length < 2 ? under : ""}`;
    if (words(told).length >= 6 && (PAST.test(told) || DID.test(told))) names.add((o.name || o.title).toLowerCase());
  });
  return names.size;
}

/** The member's own years, seats and free places: about them, not about the client before. */
const OF_ME = /^(?:I(?:'|’)?(?:m| am| was| have| ran| started| look| work| hold| live| keep| take)\b|On my own\b|I(?:'|’)ve (?:been|worked|spent|run)\b)/i;
interface Row {
  text: string;
  head: boolean;
  item: boolean;
}
export interface StoryPart {
  title: string;
  part: Part;
  body: string;
  label?: string;
  forThem?: boolean;
}
/**
 * Every story in the parts that prove the work. `parts` come in order, each as it was read. `theirs` says
 * whether a sentence names the old client: it never goes into a story about someone else. `rest` gets the
 * words of a part that are no story, by its place, so none of the member's words go in silence.
 */
export function storiesOf(parts: StoryPart[], theirs: (s: string) => boolean = () => false, rest: Map<number, string[]> = new Map()): Story[] {
  const out: Story[] = [];
  parts.forEach((p, at) => {
    if (p.part !== "proof" || p.forThem) return;
    const rows: Row[] = p.body.split("\n").filter((l) => l.trim()).map((l) => ({ text: plainLine(l), head: l.startsWith("## "), item: l.startsWith("- ") }));
    const aside: string[] = [];
    rest.set(at, aside);
    // A form, or people to ring: rows of details with no sentence of work in them.
    const forms = rows.filter((r) => FORM.test(r.text)).length;
    if ((forms >= 2 && forms >= rows.length * 0.2) || (/\breferences?\b/i.test(p.title) && !rows.some((r) => words(r.text).length >= 25))) return void aside.push(...rows.map((r) => r.text));
    const from = out.length;
    let name = p.label && !/^(?:results?|proof|clients?|case stud(?:y|ies)|past work|work|before)$/i.test(p.label) && isTitled(p.label) ? p.label : "";
    let fresh = !!name;
    let cur: Story | null = null;
    const quotes: { quote: string; said: string; after: Story | null }[] = [];
    const open = (title: string, body: string, client?: string) => (out.push((cur = { title: tidyTitle(title), body, ...(client ? { client } : {}) })), (fresh = false));
    /** "Renee runs Pinecrest and takes calls about it": the one story of this part whose client the line names. */
    const whose = (t: string): Story | null => {
      const all = out.slice(from).filter((s) => {
        const f = (s.client ?? "").replace(/^The\s+/, "").split(/[\s,(]/)[0];
        return f.length > 3 && new RegExp(`(?<![\\p{L}\\d])${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "u").test(t);
      });
      return all.length === 1 ? all[0] : null;
    };
    const add = (t: string) => (cur ? void (cur.body = cur.body ? `${cur.body}\n${t}` : t) : void aside.push(t));
    rows.forEach((r, i) => {
      let t = r.text;
      if (!t) return;
      if (isQuote(t)) {
        const m = t.match(QUOTE);
        const q = (m?.[1] ?? t.replace(/^[“"]|[”"]$/g, "")).trim();
        let said = tidyTitle(m?.[2] ?? "");
        const next = rows[i + 1];
        if (!said && next && SAYER(next.text)) {
          said = tidyTitle(next.text);
          next.text = "";
        }
        quotes.push({ quote: q, said, after: cur });
        return;
      }
      // “…” at the end of what happened, with who said it.
      const tail = t.match(QUOTE_AFTER);
      const praise = tail && /[.!?”"%)\d\p{L}]$/u.test(tail[1]) ? { quote: tail[2].trim(), said: tidyTitle(tail[3] ?? "") } : null;
      if (praise) t = tail![1].trim();
      const said = splitUp(t);
      const n = words(t).length;
      const under = rows[i + 1]?.text ?? "";
      // Whose work it was, at the head of the line, or after a word or two ("Sure. Pinecrest build ...").
      const k = r.head ? -1 : openerOf(said[0], said[1] ?? (rows[i + 1]?.head ? "" : under)) ? 0 : said[1] && words(said[0]).length <= 3 && openerOf(said[1], said[2]) ? 1 : -1;
      const o = k >= 0 ? openerOf(said[k], said[k + 1] ?? (rows[i + 1]?.head ? "" : under)) : null;
      if (o && !theirs(o.name || o.title)) {
        const body = [...(o.rest === "\u0000" ? said.slice(k + 2) : [o.rest, ...said.slice(k + 1)])].filter(Boolean);
        open(o.title, body.filter((s) => !theirs(s)).join(" "), o.name || undefined);
      } else if (r.head || (n <= 9 && !/[.!?]$/.test(t) && isTitled(t))) {
        if (FIGURE.test(t) || (FIGURE.test(t.replace(/,.*$/, "")) && !/^\d+x\s/i.test(t))) return;
        // "5x Alderbrook Labs, warehouse software": the figure set beside the name is not part of it.
        name = t.replace(/^\d[\d.,]*\s?(?:x|%|\+)\s+(?=\p{Lu})/iu, "");
        fresh = true;
        cur = null;
      } else if (cur && whose(t) && whose(t) !== cur) {
        const s = whose(t)!;
        s.body = [s.body, said.filter((x) => !theirs(x)).join(" ")].filter(Boolean).join("\n");
        if (praise) quotes.push({ ...praise, after: s });
        return;
      } else {
        const own = said.filter((s) => !theirs(s));
        const mine = own.findIndex((s) => OF_ME.test(s));
        // What a line says of the member's own life ends the story before it. Within a line, only from there on.
        const story = !cur && !fresh ? own : mine < 0 ? own : own.length !== said.length || mine === 0 ? [] : own.slice(0, mine);
        const me = own.slice(story.length);
        if (me.length) aside.push(me.join(" "));
        const x = story.join(" ");
        if (x) {
          if (words(x).length < 9 || !(DID.test(x) || PAST.test(x))) {
            if (cur && words(x).length >= 3) add(x);
            // "Marcus ran a pool company": words of what they do, under its name.
            else if (fresh && words(x).length >= 6) open(name, x);
            else if (!cur) aside.push(x);
          } else {
            // "Alderbrook Labs, garden tools. Orders went from ..." opens with whose work it was.
            const lead = x.match(/^((?:\p{Lu}|\d)[^.!?:]{2,80}?)(?:\s+[–—-]\s+|:\s+|\.\s+)(?=\S)/u);
            const its = lead && words(lead[1]).length <= 9 && /^\p{Lu}/u.test(lead[1]) && (isTitled(lead[1].replace(/\s*[(,].*$/, "")) || /[(,]/.test(lead[1])) && !DID.test(lead[1]);
            if (its) open(lead![1], x.slice(lead![0].length).trim());
            else if (fresh) open(name, x);
            else if (cur) add(x);
            else {
              // No name over it: the client it opens with, or what the part is called.
              const who = x.match(/^((?:\p{Lu}[\p{L}'’&.-]*|&|and|of|the)(?:\s+(?:\p{Lu}[\p{L}'’&.-]*|&|and|of|the))*)\s+(?=\p{Ll})/u)?.[1];
              open(who && words(who).length >= 2 ? who : p.title || "Client story", x);
            }
          }
          if (me.length) (cur = null), (fresh = false);
        }
      }
      if (praise) quotes.push({ ...praise, after: cur });
    });
    // A quote goes with the client it names, else with the story it follows.
    for (const q of quotes) {
      const mine = out.slice(from);
      const to = mine.find((s) => nameOf(s.title).length > 3 && q.said.toLowerCase().includes(nameOf(s.title))) ?? whose(q.said) ?? q.after ?? (mine.length === 1 ? mine[0] : null);
      if (to && !to.quote) {
        to.quote = q.quote;
        if (q.said) to.said = q.said;
      } else if (!mine.length && /\b(?:testimonials?|clients? say|said|kind words|reviews?|what (?:they|people|clients) say)\b/i.test(p.title) && words(q.quote).length >= 8) out.push({ title: q.said || "Client quote", body: `“${q.quote}”`, quote: q.quote, ...(q.said ? { said: q.said } : {}) });
      else aside.push(`“${q.quote}”${q.said ? ` ${q.said}` : ""}`);
    }
    // Too thin to stand alone: its words go back with the rest of the part.
    for (let k = out.length - 1; k >= from; k--) if (!out[k].title || words(out[k].body).length < 6) aside.unshift([out[k].title, out[k].body].filter(Boolean).join(". ")), out.splice(k, 1);
  });
  return out.map((s) => ({ ...s, body: s.body.slice(0, 2_000) })).slice(0, 12);
}
