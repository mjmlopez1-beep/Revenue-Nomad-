/**
 * What a job's title, a link or a menu item keeps of the page's words (lib/past). Two nets: the company's own leaders on file are
 * looked for by name, and past that a title keeps only its role: what follows a comma, a bracket, a dash, "for" or "to" stays while it
 * is a role, a team, a way of working or a place Merlin knows, and what stands before an "'s" the same. Pure.
 */
import { cityNamed, countryNamed, regionsNamed } from "../geo";
import { pageKey } from "../leaders/types";

const letters = (s: string) => s.normalize("NFD").replace(/[^A-Za-z]/g, "").toLowerCase();
const wordsOf = (t: string) => t.split(/[^\p{L}\p{M}]+/u).map(letters).filter(Boolean);
/** Words that spell this person's name: their last name on its own, or the whole of it, apart or written together. */
export const spells = (text: string, name: string): boolean => {
  const all = name.split(/[\s.,'\u2019-]+/).map(letters).filter(Boolean);
  const own = all.filter((w) => w.length > 2);
  const words = wordsOf(text);
  if (own.length > 0 && (words.includes(own[own.length - 1]) || words.includes(`${own[own.length - 1]}s`) || (own.length > 1 && letters(text).includes(own.join(""))))) return true;
  return all.length > 1 && ` ${words.join(" ")} `.includes(` ${all.join(" ")} `);
};
export const anySpelled = (text: string, names: readonly string[]) => names.some((n) => spells(text, n));
const decoded = (p: string): string => {
  try { return decodeURIComponent(p); } catch { return p; }
};
/** A page's address without the part that is somebody's name: "x.example/team/*". */
export function plainPage(url: string | null | undefined, names: readonly string[]): string | undefined {
  const key = url ? pageKey(url) : null;
  if (!key) return undefined;
  const [host, ...path] = key.split("/");
  const at = path.findIndex((p) => anySpelled(decoded(p), names));
  return [host, ...(at < 0 ? path : [...path.slice(0, at), "*"])].join("/");
}

/* ---------- a job's title ---------- */

const KNOWN = new Set(
  `c[a-z]?o ceo cfo coo cto cmo cro cpo cio ciso chro cco cdo gm vp vps svp evp avp md chief chiefs c-suite csuite suite founder founders cofounder cofounders co-founder co-founders president presidency chair chairman chairwoman chairperson board partner partners principal principals owner owners vice head heads
  director directors manager managers management lead leads leader leaders leadership executive executives exec officer officers dean deans general counsel attorney lawyer paralegal advisor adviser consultant contractor specialist specialists coordinator administrator admin assistant assistants associate associates
  analyst analysts representative representatives rep reps agent agents engineer engineers developer developers architect designer designers scientist scientists technician technicians accountant accountants bookkeeper controller comptroller auditor recruiter recruiters planner buyer buyers clerk supervisor
  operator operators driver drivers nurse nurses physician physicians doctor doctors therapist teacher teachers trainer writer editor producer researcher intern interns internship apprentice trainee sdr sdrs bdr bdrs ae aes am csm csms se bookkeeping
  team teams office department division group staff unit units desk practice studio lab labs center centre plant warehouse store stores branch field hq headquarters
  sales selling presales pre-sales inside outside marketing brand content communications comms creative media social seo sem demand generation gen growth lifecycle email events event community product products program programs project projects portfolio engineering technology tech technical software hardware firmware web mobile
  ios android frontend backend front back end full stack fullstack platform platforms infrastructure cloud devops sre reliability security cybersecurity network networks systems system applications application integrations integration data analytics analysis insights intelligence bi ai ml machine learning automation qa quality test testing
  it operations operational ops revops revenue enablement customer customers client clients consumer consumers success support service services experience cx ux ui account accounts accounting finance financial fp&a fpa tax treasury audit billing collections payroll payments procurement purchasing sourcing supply chain logistics transportation
  distribution inventory manufacturing production maintenance facilities safety legal compliance risk regulatory privacy policy governance ethics contracts people hr human resources talent acquisition recruiting culture benefits compensation learning development training business corporate strategy strategic planning
  partnership partnerships partner-led channel channels alliances alliance reseller resellers ecosystem marketplace market markets go gtm go-to-market commercial enterprise mid mid-market midmarket smb startup startups public private sector government federal state local education healthcare health clinical medical dental care patient patients
  research science sciences innovation design construction energy retail wholesale ecommerce e-commerce commerce insurance banking lending credit investment investments investor investors relations real estate property hospitality food beverage restaurant fashion gaming sports nonprofit saas b2b b2c fintech biotech pharma
  cash pay hire retire order quote lead procure record report sell build run own the our a an all any of and or in at on with by new national international global regional region regions territory area district north south east west northeast northwest southeast southwest northern southern eastern western central midwest coast americas america
  emea apac latam amer nam anz dach nordics benelux us usa uk eu
  remote hybrid onsite on-site site home based full-time part-time full part time contract temporary temp permanent perm freelance fractional interim seasonal casual hourly salaried weekend weekends evening evenings night nights day days morning overnight shift shifts first second third 1st 2nd 3rd hours hour week weekly month months year years
  m f d w x h i ii iii iv v vi sr jr senior junior mid-level entry level staff-level principal-level english spanish french german portuguese italian dutch japanese korean mandarin bilingual speaking native
  open role roles position positions job jobs opportunity multiple locations location various relocation travel required preferred`.split(/\s+/).filter((w) => !w.includes("[")),
);
/** Who an "'s" may belong to and be nobody: "Women's Health Lead", "Driver's Mate". */
const NOBODY = /^(?:wo)?men$|^(?:children|child|kid|girl|boy|baby|veteran|senior|people|company|customer|client|patient|world|nation|today|tomorrow|master|bachelor|family|player|member|user|animal|farmer)s?$/i;
/** Join words, and never what a title ends with. */
const JOIN = /^(?:&|\+|and|or|the|our|a|an|all|any|of|in|at|on|with|by|\/)$/i;
const bare = (w: string) => w.replace(/^[^\p{L}\p{N}&+/]+|[^\p{L}\p{N}&+/]+$/gu, "").toLowerCase();
const known = (w: string): boolean => {
  const b = bare(w);
  if (!b || JOIN.test(b) || KNOWN.has(b) || /^[#$]?\d[\d.,%+]*[a-z]{0,2}$/.test(b) || /^\u0001\d+$/.test(w)) return true;
  const parts = b.split(/[-/&+]/).filter(Boolean);
  return parts.length > 1 && parts.every((p) => KNOWN.has(p) || /^\d+$/.test(p));
};
const placed = (t: string) => !!(countryNamed(t) || cityNamed(t) || regionsNamed(t).length);

/** One part of a title after its role: as much of it as is known, from its start. Null when that is nothing. */
function plainPart(part: string, gone: Set<string>): string | null {
  const ws = part.trim().split(/\s+/).filter(Boolean);
  if (!ws.length) return null;
  if (placed(ws.join(" "))) return ws.join(" ");
  let i = 0;
  let work = false;
  let place = false;
  while (i < ws.length) {
    if (known(ws[i])) {
      if (!JOIN.test(bare(ws[i]))) work = true;
      i++;
      continue;
    }
    const n = [3, 2, 1].find((k) => i + k <= ws.length && placed(ws.slice(i, i + k).join(" ")));
    if (!n) break;
    place = true;
    i += n;
  }
  // "Austin Reeves" starts with a city and is somebody.
  let keep = i === ws.length ? (work || place ? i : 0) : work ? i : 0;
  while (keep && JOIN.test(bare(ws[keep - 1]))) keep--;
  for (const w of ws.slice(keep)) if (!known(w)) gone.add(letters(w.replace(/['\u2019]s$/i, "")));
  return keep ? ws.slice(0, keep).join(" ").replace(/[\s,;:-]+$/, "") : null;
}
const PARTS = /\s*,\s*|\s*[|\u2022\u00b7;]\s*|\s*:\s+|\s+[-\u2013\u2014]+\s*|\s*[\u2013\u2014]\s*|\s+(?:for|to)\s+|\s+(?=\u0001)/gi;
function plainText(text: string, gone: Set<string>, whole: boolean): string {
  const seps = [...text.matchAll(PARTS)];
  let out = whole ? text.slice(0, seps[0]?.index ?? text.length).trim() : "";
  if (!whole) out = plainPart(text.slice(0, seps[0]?.index ?? text.length), gone) ?? "";
  seps.forEach((m, i) => {
    const kept = plainPart(text.slice(m.index! + m[0].length, seps[i + 1]?.index ?? text.length), gone);
    if (kept) out += out ? `${/^\s*[,;:]/.test(m[0]) ? `${m[0].trim()} ` : ` ${m[0].trim() ? `${m[0].trim()} ` : ""}`}${kept}` : kept;
  });
  return out;
}
/** A title as it is kept, and the words that were let go. */
export function plainTitle(title: string): { title: string; gone: Set<string> } {
  const gone = new Set<string>();
  // Whose it is, before "'s": up to 3 words that are no role, team or place.
  let t = title.replace(/\s+/g, " ").trim().replace(/^(.*?)(['\u2019]s|s['\u2019])(?=\s)/iu, (all, before: string, s: string) => {
    const ws = before.split(" ");
    const last = ws[ws.length - 1] + (s[0].toLowerCase() === "s" ? "s" : "");
    if (known(last) || NOBODY.test(bare(last)) || placed(last)) return all;
    let k = ws.length;
    while (k > 0 && ws.length - k < 3 && !/[,)(]$/.test(k < ws.length ? ws[k - 1] : "") && !known(ws[k - 1]) && !/^(?:for|to|[-\u2013\u2014|])$/i.test(ws[k - 1])) k--;
    for (const w of ws.slice(k)) gone.add(letters(w));
    if (s[0].toLowerCase() === "s") gone.add(letters(last));
    return ws.slice(0, k).join(" ");
  }).trim();
  const held: string[] = [];
  t = t.replace(/\s*[([{]([^)\]}]*)[)\]}]?/g, (_all, inside: string) => {
    const kept = plainText(inside, gone, false);
    return kept ? ` \u0001${held.push(`(${kept})`) - 1}` : " ";
  }).replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
  const out = plainText(t, gone, true).replace(/\u0001(\d+)/g, (_a, n: string) => held[Number(n)]).trim();
  gone.delete("");
  return { title: out, gone };
}
/** A link without the words its title let go: "77-assistant-to-*". */
export function plainLink(link: string, gone: ReadonlySet<string>): string {
  if (!gone.size) return link;
  const [, host, rest] = /^(https?:\/\/[^/]+)(.*)$/i.exec(link) ?? ["", "", link];
  const all = [...gone].join("");
  const cut = rest.split("/").map((p) => {
    const words = decoded(p).split(/([^\p{L}\p{M}]+)/u);
    if (words.length === 1 && all.length > 4 && letters(p).includes(all)) return "*";
    let hit = false;
    const out = words.map((w, i) => (i % 2 ? w : letters(w) && (gone.has(letters(w)) || gone.has(letters(w).replace(/s$/, ""))) ? ((hit = true), "*") : w));
    return hit ? out.join("").replace(/\*(?:[^\p{L}\p{M}/\d*]+\*)+/gu, "*") : p;
  });
  const out = `${host}${cut.join("/")}`;
  // The address may still name who had the title before ("...-to-somebody").
  return out === link ? link.replace(/([-_](?:to|for)[-_])[^/?#]+/i, "$1*") : out;
}

/** Whether a link spells one of these names. A part that other links share is the board's or the company's own ("/quillmade/jobs/12"). */
export function linkSpells(link: string, names: readonly string[], shared: ReadonlySet<string>): boolean {
  return names.length > 0 && link.replace(/^https?:\/\/[^/]+/i, "").split(/[/?#]/).some((p) => !!p && !shared.has(p) && anySpelled(decoded(p), names));
}
export function sharedParts(links: Iterable<string | undefined>): Set<string> {
  const n = new Map<string, number>();
  for (const l of new Set(links)) for (const p of new Set((l ?? "").replace(/^https?:\/\/[^/]+/i, "").split(/[/?#]/))) if (p) n.set(p, (n.get(p) ?? 0) + 1);
  return new Set([...n].filter(([, k]) => k > 1).map(([p]) => p));
}
