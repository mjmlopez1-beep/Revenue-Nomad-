/**
 * "Ask Claude or ChatGPT" (set-up, owner-approved mockups C1 to C3, 2026-12-21): the member copies ICP_PROMPT into their
 * own Claude or ChatGPT, pastes the answer back, and parseIcpAnswer maps that free text onto Merlin's own picker values:
 * every function on the platform, the industry list, the size buckets (RN_EMPLOYEES), Sells to (B2B, B2C), How they sell
 * (PLG, Sales), customer segment, deal size and sales cycle buckets, and "Usually hired before you" (up to BEFORE_MAX).
 *
 * Pure (no Node, no DOM), so the page and scripts/test-icp-paste.mts read the very same rules. Nothing here saves
 * anything: set-up shows each field with a "From your answer" or "Not in your answer" badge, every one stays editable,
 * and nothing is saved until "Looks right".
 *
 * The rules:
 *  - A labeled line wins ("Company size (employees): 11 to 200", "- **Where:** US", "| Deal size | $15K-$50K |"), in
 *    English, Spanish, French, German or Portuguese. A sentence with no labels is read for the plain signals only.
 *  - "Not sure", "N/A", "unknown", "-", "?" (and the same in those languages) stay blank: the field reads "Not in your answer".
 *  - A range maps onto every bucket it touches ("11 to 200" is 11 to 50 and 51 to 200; "$20K to $60K" is two deal sizes).
 *  - "Sales-led", "enterprise sales" and "outbound" are Sales; "product-led" is PLG; "both" is both.
 *  - "Anywhere", "global" and "remote" are Anywhere (no country), and count as answered.
 *  - Nothing that is not a picker value is ever invented: an industry Merlin has no chip for is left out.
 *  - Junk (no field found) returns nothing found, and the page says so.
 */
import { BEFORE_MAX } from "./tableTypes";
import { FUNCTIONS, RN_DEAL_SIZES, RN_EMPLOYEES, RN_INDUSTRIES, RN_SALES_CYCLES, functionOf } from "./tableFields";
import { SALES_LED } from "./idealClient";

/** The prompt the member copies (mockup C2, approved copy). */
export const ICP_PROMPT =
  'I am a fractional executive setting up Merlin. From what you know about my work, describe my ideal client. Answer in exactly this format, one line each: Function, Title, Industries, Company size (employees), Where, Sells to, How they sell, Customer segment, Deal size, Sales cycle, Usually hired before me. Write "Not sure" where you don\'t know.';

/** The fields the check screen shows, in its order. */
export const PASTE_FIELDS = ["fn", "title", "industries", "employees", "countries", "businessModel", "motion", "customerSize", "dealSize", "salesCycle", "before"] as const;
export type PasteField = (typeof PASTE_FIELDS)[number];

export interface PastedIcp {
  fn: string | null;
  title: string | null;
  industries: string[];
  employees: string[];
  /** ["United States"], or [] for Anywhere (found) or not said (not found). */
  countries: string[];
  businessModel: string[];
  motion: string[];
  customerSize: string[];
  dealSize: string[];
  salesCycle: string[];
  before: string[];
  /** The fields the answer gave a value for: "From your answer". Every other field reads "Not in your answer". */
  found: PasteField[];
}

export const MAX_PASTE = 20_000;

/* ---------- reading the text ---------- */

const fold = (v: string) =>
  v
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Markdown, bullets, numbering, smart quotes and odd spaces out; dashes made plain. */
function clean(raw: string): string {
  return String(raw ?? "")
    .slice(0, MAX_PASTE)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00a0\u2007\u202f\u200b\ufeff]/g, " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\*\*|__|`+/g, "")
    .replace(/^\s*(?:#{1,6}\s+|[-*•·>]+\s+|\d{1,2}[.)]\s+)/gm, "");
}

/** Each label as members' tools write it, in five languages. Folded (no accents, lower case). */
const LABELS: Record<PasteField, string[]> = {
  fn: ["function", "the function you sell", "my function", "functional area", "area", "funcion", "fonction", "funktion", "funcao", "bereich", "departamento"],
  title: ["title", "your title", "my title", "job title", "role", "titulo", "cargo", "titre", "poste", "titel", "rolle", "position"],
  industries: ["industries", "industry", "vertical", "verticals", "sector", "sectors", "industrias", "industria", "secteur", "secteurs", "industrie", "industrien", "branche", "branchen", "setor", "setores"],
  employees: ["company size", "company size (employees)", "size", "employees", "headcount", "company size by people", "tamano", "tamano de la empresa", "empleados", "taille", "taille de l'entreprise", "employes", "salaries", "unternehmensgrosse", "grosse", "mitarbeiter", "mitarbeitende", "porte", "tamanho", "funcionarios", "colaboradores"],
  countries: ["where", "location", "geography", "geo", "region", "country", "countries", "market", "donde", "ubicacion", "pais", "ou", "pays", "localisation", "wo", "land", "standort", "onde", "localizacao"],
  businessModel: ["sells to", "who they sell to", "business model", "customers", "vende a", "modelo de negocio", "vend a", "vend aux", "modele", "verkauft an", "geschaftsmodell", "vende para", "modelo de negocio"],
  motion: ["how they sell", "sales motion", "go-to-market", "go to market", "gtm motion", "motion", "como venden", "comment ils vendent", "wie sie verkaufen", "vertriebsmodell", "como vendem"],
  customerSize: ["customer segment", "segment", "customer size", "segmento", "segmento de clientes", "segment client", "kundensegment", "segmento de cliente"],
  dealSize: ["deal size", "average deal size", "acv", "contract value", "tamano del trato", "ticket", "taille des contrats", "dealgrosse", "auftragsgrosse", "tamanho do negocio"],
  salesCycle: ["sales cycle", "cycle", "ciclo de ventas", "ciclo de venta", "cycle de vente", "verkaufszyklus", "vertriebszyklus", "ciclo de vendas"],
  before: ["usually hired before me", "usually hired before you", "hired before me", "hired before", "who comes before me", "contratado antes que yo", "embauche avant moi", "vor mir eingestellt", "contratado antes de mim"],
};

const UNSURE = /^(?:not sure|unsure|n\/?a|na|none|unknown|tbd|\?+|-+|no idea|don'?t know|i don'?t know|not specified|unspecified|varies|no se|no estoy segur[oa]|desconocido|pas sur|je ne sais pas|inconnu|nicht sicher|unbekannt|keine ahnung|nao sei|nao tenho certeza|desconhecido)\.?$/;

/** label: value pairs, by field. The first value for a field wins. */
function labeled(text: string): Map<PasteField, string> {
  const out = new Map<PasteField, string>();
  const byLabel = new Map<string, PasteField>();
  for (const f of PASTE_FIELDS) for (const l of LABELS[f]) byLabel.set(l, f);
  for (const line0 of text.split("\n")) {
    let line = line0.trim();
    if (!line) continue;
    // A markdown table row: | Label | value |
    const cells = line.startsWith("|") ? line.split("|").map((c) => c.trim()).filter(Boolean) : null;
    let label: string | null = null;
    let value = "";
    if (cells && cells.length >= 2 && !/^:?-{2,}/.test(cells[0])) [label, value] = [cells[0], cells.slice(1).join(", ")];
    else {
      const m = /^([^:=\n]{2,60}?)\s*(?::|=|\s-\s|\s–\s)\s*(.*)$/.exec(line);
      if (!m) continue;
      [label, value] = [m[1], m[2]];
    }
    const key = fold(label).replace(/[*_"]/g, "").replace(/\s+/g, " ").trim();
    const f = byLabel.get(key) ?? byLabel.get(key.replace(/\s*\(.*\)$/, "")) ?? null;
    if (!f || out.has(f)) continue;
    line = value.trim().replace(/^["']|["']$/g, "").trim();
    out.set(f, line);
  }
  return out;
}

const isUnsure = (v: string) => !v.trim() || UNSURE.test(fold(v.trim()).replace(/\s+/g, " "));

/** A list value split on commas, semicolons, slashes, "and", "&" (inside a known name like "Health Care" it stays whole). */
function parts(v: string): string[] {
  return v
    .split(/\s*[,;/+]\s*|\s+(?:and|y|et|und|e|or|o|ou|oder)\s+/i)
    .map((x) => x.trim().replace(/\.$/, ""))
    .filter(Boolean);
}

/* ---------- functions ---------- */

const FN_WORDS: [RegExp, string][] = [
  [/\b(?:revops|rev ops|revenue operations|sales ops|sales operations|gtm ops)\b/, "RevOps"],
  [/\b(?:product marketing|pmm)\b/, "Product Marketing"],
  [/\b(?:customer success|cs|client success|exito del cliente|succes client|kundenerfolg|sucesso do cliente)\b/, "Customer Success"],
  [/\b(?:partnerships?|alliances|channel partners?|alianzas|partenariats|partnerschaften|parcerias)\b/, "Partnerships"],
  [/\b(?:enablement|sales enablement)\b/, "Enablement"],
  [/\b(?:ai gtm|ai go-to-market)\b/, "AI GTM"],
  [/\b(?:growth|crecimiento|croissance|wachstum|crescimento)\b/, "Growth"],
  [/\b(?:marketing|cmo|mercadeo|mercadotecnia)\b/, "Marketing"],
  [/\b(?:sales|cro|vp sales|business development|ventas|ventes|vertrieb|verkauf|vendas|comercial)\b/, "Sales"],
  [/\b(?:technology|tech|cto|engineering|it|tecnologia|technologie|ingenieria)\b/, "Technology"],
  [/\b(?:finance|cfo|accounting|finanzas|finances|finanzen|financas)\b/, "Finance"],
  [/\b(?:operations|coo|ops|operaciones|operationen|operacoes)\b/, "Operations"],
  [/\b(?:people|hr|human resources|talent|chro|recursos humanos|rh|ressources humaines|personal)\b/, "People"],
  [/\b(?:product|cpo|producto|produit|produkt|produto)\b/, "Product"],
  [/\b(?:legal|general counsel|gc|juridico|juridique|recht)\b/, "Legal"],
  [/\b(?:executive|ceo|general management|direccion general|direction generale|geschaftsfuhrung)\b/, "Executive"],
];

/** One function from words, or null. An exact function name first, then the words above in their order. */
function fnOf(v: string): string | null {
  const f = fold(v).trim();
  const exact = FUNCTIONS.find((x) => fold(x) === f);
  if (exact) return exact;
  for (const [re, fn] of FN_WORDS) if (re.test(f)) return fn;
  return null;
}

/* ---------- industries ---------- */

const IND_WORDS: [RegExp, string][] = [
  [/\b(?:b2b saas|saas|software as a service|cloud software|logiciel|software b2b)\b/, "SaaS"],
  [/\b(?:enterprise software)\b/, "Enterprise Software"],
  [/\b(?:fintech|financial technology|tecnologia financiera)\b/, "Fintech"],
  [/\b(?:health ?care|healthcare|healthtech|digital health|salud|sante|gesundheit|saude)\b/, "Health Care"],
  [/\b(?:e-?commerce|ecommerce|online retail|comercio electronico)\b/, "E-Commerce"],
  [/\b(?:artificial intelligence|ai|machine learning|ml|deep tech|ia|ki)\b/, "Deep Tech / AI"],
  [/\b(?:cyber ?security|infosec|security software|ciberseguridad|cybersecurite)\b/, "Cybersecurity"],
  [/\b(?:edtech|education technology)\b/, "EdTech"],
  [/\b(?:dev ?tools|developer tools|devtools)\b/, "Developer Tools"],
  [/\b(?:martech|marketing technology)\b/, "Marketing Teams & CMOs"],
  [/\b(?:biotech|pharma|life sciences)\b/, "Pharma & Biotech"],
  [/\b(?:climate|clean ?tech|cleantech)\b/, "Climate / Clean Tech"],
  [/\b(?:data|analytics|data and analytics)\b/, "Data & Analytics"],
  [/\b(?:professional services|services firms?)\b/, "Professional Services"],
  [/\b(?:manufacturing|fabricacion|industrie manufacturiere)\b/, "Industrial Manufacturing"],
  [/\b(?:real estate|proptech)\b/, "Commercial Real Estate"],
  [/\b(?:insurance|insurtech)\b/, "Insurance & Health Plans"],
  [/\b(?:media|publishing)\b/, "Media & Content"],
  [/\b(?:marketplaces?)\b/, "Marketplace"],
  [/\b(?:hardware|iot)\b/, "Hardware / IoT"],
  [/\b(?:logistics|supply chain|logistica)\b/, "Warehousing & Fulfillment"],
  [/\b(?:education|educacion|enseignement|bildung|educacao)\b/, "Education"],
];

function industriesOf(v: string): string[] {
  const out: string[] = [];
  const add = (x: string) => !out.includes(x) && out.push(x);
  const whole = RN_INDUSTRIES.find((x) => fold(x) === fold(v).trim());
  if (whole) return [whole];
  // In the order the answer lists them: a chip's own name, else the words for it.
  for (const p of parts(v)) {
    const f = fold(p);
    const exact = RN_INDUSTRIES.find((x) => fold(x) === f.trim());
    if (exact) add(exact);
    else for (const [re, ind] of IND_WORDS) if (re.test(f)) add(ind);
  }
  return out;
}

/* ---------- numbers ---------- */

/** "1,000", "1.000", "2k", "1.5M" as a number. */
function num(raw: string): number {
  const m = /^([\d][\d.,]*)\s*([km])?$/i.exec(raw.trim());
  if (!m) return NaN;
  let s = m[1];
  // "1.000" and "1,000" are a thousand; "1.5" is one and a half.
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, "");
  else s = s.replace(/,/g, ".");
  const n = parseFloat(s);
  const mult = m[2]?.toLowerCase() === "k" ? 1e3 : m[2]?.toLowerCase() === "m" ? 1e6 : 1;
  return n * mult;
}

/** The [low, high] a phrase says: "11 to 200", "11-200", "under 50", "over 1,000", "1000+", "about 150". */
function rangeOf(v: string, unitMult = 1): [number, number] | null {
  const f = fold(v).replace(/\$|usd|eur|€|£/g, "").replace(/\s+/g, " ");
  const n = String.raw`(\d[\d.,]*\s*[km]?)`;
  const between = new RegExp(`${n}\\s*(?:-|to|a|bis|ate|until|through|and)\\s*${n}`).exec(f);
  if (between) {
    let [lo, hi] = [num(between[1]), num(between[2])];
    // "15-50K": the unit on the second number counts for the first.
    if (/[km]\s*$/i.test(between[2]) && !/[km]\s*$/i.test(between[1])) lo *= /k\s*$/i.test(between[2]) ? 1e3 : 1e6;
    if (Number.isFinite(lo) && Number.isFinite(hi)) return [Math.min(lo, hi) * unitMult, Math.max(lo, hi) * unitMult];
  }
  const under = new RegExp(`(?:under|below|less than|fewer than|up to|<|menos de|moins de|unter|weniger als|abaixo de)\\s*${n}`).exec(f);
  if (under) return [0, num(under[1]) * unitMult - 1];
  const over = new RegExp(`(?:over|above|more than|>|mas de|plus de|uber|mehr als|acima de)\\s*${n}`).exec(f) ?? new RegExp(`${n}\\s*\\+`).exec(f);
  if (over) return [num(over[1]) * unitMult + (/\+/.test(over[0]) ? 0 : 1), Infinity];
  const one = new RegExp(`${n}`).exec(f);
  if (one) {
    const x = num(one[1]) * unitMult;
    return Number.isFinite(x) ? [x, x] : null;
  }
  return null;
}

/**
 * The buckets a range really overlaps, given each bucket's [low, high]. Counts (people) are whole numbers, so 50 to 500
 * touches 11 to 50; amounts and days are not, so 30 to 90 days does not touch 5 to 30 days. A single value is in the
 * bucket that holds it.
 */
function touching(r: [number, number], buckets: readonly (readonly [string, number, number])[], whole = false): string[] {
  const point = r[0] === r[1];
  return buckets
    .filter(([, lo, hi]) => {
      if (point) return r[0] >= lo && r[0] <= hi;
      const over = Math.min(r[1], hi) - Math.max(r[0], lo);
      return whole ? over >= 0 : over > 0;
    })
    .map(([b]) => b);
}

const EMP_B: readonly (readonly [string, number, number])[] = [
  [RN_EMPLOYEES[0], 1, 10],
  [RN_EMPLOYEES[1], 11, 50],
  [RN_EMPLOYEES[2], 51, 200],
  [RN_EMPLOYEES[3], 201, 500],
  [RN_EMPLOYEES[4], 501, 1000],
  [RN_EMPLOYEES[5], 1001, Infinity],
];
function employeesOf(v: string): string[] {
  const f = fold(v);
  const r = rangeOf(f);
  if (r) return touching(r, EMP_B, true);
  if (/\bstartups?\b|\bearly stage\b|\bseed\b/.test(f)) return [RN_EMPLOYEES[0], RN_EMPLOYEES[1]];
  if (/\bsmall\b|\bsmb\b|\bpequen|\bpetite/.test(f)) return [RN_EMPLOYEES[1], RN_EMPLOYEES[2]];
  if (/\bmid-?\s?size|\bmid-?\s?market|\bmedian/.test(f)) return [RN_EMPLOYEES[2], RN_EMPLOYEES[3]];
  if (/\benterprise\b|\blarge\b|\bgrand/.test(f)) return [RN_EMPLOYEES[4], RN_EMPLOYEES[5]];
  return [];
}

const DEAL_B: readonly (readonly [string, number, number])[] = [
  [RN_DEAL_SIZES[0], 0, 14_999],
  [RN_DEAL_SIZES[1], 15_000, 50_000],
  [RN_DEAL_SIZES[2], 50_001, 150_000],
  [RN_DEAL_SIZES[3], 150_001, Infinity],
];
function dealOf(v: string): string[] {
  const r = rangeOf(v);
  if (!r) return [];
  // "15 to 50" with no unit, in deal size, is thousands.
  const k = r[1] !== Infinity && r[1] < 1000 && !/\d\s*[km]/i.test(v) ? 1000 : 1;
  return touching([r[0] * k, r[1] * k], DEAL_B);
}

const DAY = 1;
const MONTH = 365 / 12;
const CYCLE_B: readonly (readonly [string, number, number])[] = [
  [RN_SALES_CYCLES[0], 0, 5],
  [RN_SALES_CYCLES[1], 5, 30],
  [RN_SALES_CYCLES[2], 30, 3 * MONTH],
  [RN_SALES_CYCLES[3], 3 * MONTH, 6 * MONTH],
  [RN_SALES_CYCLES[4], 6 * MONTH, 365],
  [RN_SALES_CYCLES[5], 365, Infinity],
];
function cycleOf(v: string): string[] {
  const f = fold(v);
  const unit = /\b(?:years?|anos?|annees?|ans?|jahre?n?)\b/.test(f)
    ? 365
    : /\b(?:months?|meses|mois|monate?n?|mes)\b/.test(f)
      ? MONTH
      : /\b(?:weeks?|semanas?|semaines?|wochen?)\b/.test(f)
        ? 7
        : /\b(?:days?|dias?|jours?|tage?n?)\b/.test(f)
          ? DAY
          : 0;
  if (!unit) return [];
  const r = rangeOf(f.replace(/\b(?:years?|anos?|annees?|ans?|jahre?n?|months?|meses|mois|monate?n?|mes|weeks?|semanas?|semaines?|wochen?|days?|dias?|jours?|tage?n?)\b/g, " "), unit);
  return r ? touching(r, CYCLE_B) : [];
}

/* ---------- the short lists ---------- */

function countriesOf(v: string): { countries: string[]; any: boolean } {
  const f = fold(v);
  if (/\b(?:united states|us|u\.s\.?|usa|u\.s\.a\.?|america|north america|estados unidos|eeuu|etats-unis|etats unis|vereinigte staaten|eua)\b/.test(f)) return { countries: ["United States"], any: false };
  if (/\b(?:anywhere|global(?:ly)?|worldwide|world|remote|any|international|cualquier|partout|weltweit|qualquer|monde|mundial)\b/.test(f)) return { countries: [], any: true };
  return { countries: [], any: false };
}

function modelOf(v: string): string[] {
  const f = fold(v);
  const b2b = /\bb2b\b|\bbusiness(?:es)?\b|\bempresas\b|\bentreprises\b|\bunternehmen\b|\bcompanies\b/.test(f);
  const b2c = /\bb2c\b|\bd2c\b|\bconsumers?\b|\bconsumidores\b|\bconsommateurs\b|\bverbraucher\b|\bkonsumenten\b/.test(f);
  if (/\b(?:both|either|ambos|les deux|beides|ambas)\b/.test(f) || /\bb2b2c\b/.test(f)) return ["B2B", "B2C"];
  return [...(b2b ? ["B2B"] : []), ...(b2c ? ["B2C"] : [])];
}

function motionOf(v: string): string[] {
  const f = fold(v);
  const plg = /\bplg\b|product[- ]led|self[- ]serve|freemium|liderado por producto/.test(f);
  const sales = /sales[- ]led|\bsales\b|\boutbound\b|\binside sales\b|\benterprise sales\b|\bdirect sales\b|\bventas\b|\bventes?\b|\bvertrieb\b|\bvendas\b|\bcomercial\b|\bslg\b|\babm\b/.test(f);
  const channel = /\bchannel\b|\bpartners?\b|\bresellers?\b|\bcanal\b/.test(f);
  if (/\b(?:hybrid|both|ambos|les deux|beides)\b/.test(f) && !plg && !sales) return ["PLG", SALES_LED];
  return [...(plg ? ["PLG"] : []), ...(sales ? [SALES_LED] : []), ...(channel ? ["Channel"] : [])];
}

function segmentOf(v: string): string[] {
  const f = fold(v);
  return [
    ...(/\bsmb\b|\bsmall\b|\bsme\b|\bpyme|\bpme\b|\bkmu\b|\bsmall business/.test(f) ? ["SMB"] : []),
    ...(/mid-?\s?market|\bmid\b|\bmidsize|mercado medio|mittelstand|medianas/.test(f) ? ["Mid-market"] : []),
    ...(/\benterprise|\bgrandes? (?:empresas|entreprises)|\bkonzern|\blarge/.test(f) ? ["Enterprise"] : []),
  ];
}

function beforeOf(v: string, fn: string | null): string[] {
  const out: string[] = [];
  for (const p of parts(v)) {
    if (isUnsure(p)) continue;
    const x = fnOf(p);
    if (x && x !== fn && x !== "Other" && !out.includes(x)) out.push(x);
  }
  return out.slice(0, BEFORE_MAX);
}

/* ---------- the answer ---------- */

const blank = (): PastedIcp => ({ fn: null, title: null, industries: [], employees: [], countries: [], businessModel: [], motion: [], customerSize: [], dealSize: [], salesCycle: [], before: [], found: [] });

/**
 * The member's pasted answer, read onto Merlin's own picker values. Labeled lines first; any field still missing is
 * looked for in the whole text, only where the signal is plain (an industry by name, "50 to 200 employees", "B2B",
 * "product-led", "mid-market", "fractional CMO").
 */
export function parseIcpAnswer(raw: string): PastedIcp {
  const out = blank();
  const text = clean(raw);
  if (!text.trim()) return out;
  const got = labeled(text);
  const found = new Set<PasteField>();
  const take = (f: PasteField, v0: string | null | undefined) => {
    if (v0 == null || isUnsure(v0)) return;
    // One field's answer is a line, not a book: a long one is cut, so no pattern below can be made slow.
    const v = v0.slice(0, 300);
    switch (f) {
      case "fn": {
        const x = fnOf(v);
        if (x) (out.fn = x), found.add(f);
        break;
      }
      case "title": {
        const t = v.replace(/\s+/g, " ").trim().slice(0, 80);
        if (t && /[a-z]/i.test(t)) (out.title = t), found.add(f);
        break;
      }
      case "industries":
        if ((out.industries = industriesOf(v)).length) found.add(f);
        break;
      case "employees":
        if ((out.employees = employeesOf(v)).length) found.add(f);
        break;
      case "countries": {
        const c = countriesOf(v);
        if (c.any || c.countries.length) (out.countries = c.countries), found.add(f);
        break;
      }
      case "businessModel":
        if ((out.businessModel = modelOf(v)).length) found.add(f);
        break;
      case "motion":
        if ((out.motion = motionOf(v)).length) found.add(f);
        break;
      case "customerSize":
        if ((out.customerSize = segmentOf(v)).length) found.add(f);
        break;
      case "dealSize":
        if ((out.dealSize = dealOf(v)).length) found.add(f);
        break;
      case "salesCycle":
        if ((out.salesCycle = cycleOf(v)).length) found.add(f);
        break;
      case "before":
        break;
    }
  };
  for (const f of PASTE_FIELDS) if (f !== "before") take(f, got.get(f));
  // The function from the title when the answer named no function ("Title: Fractional CMO").
  if (!out.fn && out.title) {
    const x = functionOf(out.title);
    if (x) (out.fn = x), found.add("fn");
  }
  const b = got.get("before")?.slice(0, 300);
  if (b != null && !isUnsure(b)) {
    out.before = beforeOf(b, out.fn);
    if (out.before.length) found.add("before");
  }
  // No labels for a field: the whole text, for the plain signals only.
  if (got.size < 3) {
    // A sentence, not a book: only the start is read for plain signals, so no pattern can be made slow.
    const flat = text.slice(0, 2000).replace(/\n/g, " ");
    const f = fold(flat);
    if (!found.has("title")) {
      const t = /\b(fractional|interim|part-time)\s+((?:vp|head|chief|director)\b[\w\s]{0,30}?|c[a-z]o\b)(?=[,.;]|\s(?:for|at|who|with|and|in)\b|$)/i.exec(flat);
      if (t) take("title", `${t[1][0].toUpperCase()}${t[1].slice(1).toLowerCase()} ${t[2].trim().replace(/\b(c[a-z]o)\b/i, (m) => m.toUpperCase())}`);
    }
    if (!found.has("fn") && out.title) {
      const x = functionOf(out.title);
      if (x) (out.fn = x), found.add("fn");
    }
    if (!found.has("industries")) {
      const ind = RN_INDUSTRIES.filter((x) => x.length > 3 && new RegExp(`\\b${fold(x).replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\b`).test(f));
      const more = IND_WORDS.filter(([re]) => re.test(f)).map(([, x]) => x);
      out.industries = [...new Set([...ind, ...more])].slice(0, 6);
      if (out.industries.length) found.add("industries");
    }
    if (!found.has("employees")) {
      const m = /(\d[\d.,]*\s*(?:-|to)\s*\d[\d.,]*|\d[\d.,]*\s*\+?)\s*(?:employees|people|staff|empleados|employes|mitarbeiter|funcionarios)/.exec(f);
      if (m) take("employees", m[1]);
    }
    if (!found.has("countries")) take("countries", /\b(?:united states|usa|u\.s\.|us-based|in the us\b|north america|global|worldwide|anywhere)\b/i.exec(flat)?.[0]);
    if (!found.has("businessModel") && /\bb2b\b|\bb2c\b/.test(f)) take("businessModel", flat);
    if (!found.has("motion") && /\bplg\b|product[- ]led|sales[- ]led/.test(f)) take("motion", flat);
    if (!found.has("customerSize") && /mid-?\s?market|\bsmb\b/.test(f)) take("customerSize", flat);
  }
  out.found = PASTE_FIELDS.filter((f) => found.has(f));
  return out;
}

/** The answer as Merlin's profile action takes it (function, title, icp, before), for "Looks right". */
export function pastedProfile(p: Omit<PastedIcp, "found" | "before"> & { before: string[] | null }) {
  return {
    function: p.fn ?? "",
    title: p.title ?? "",
    icp: { industries: p.industries, employees: p.employees, revenue: [], countries: p.countries, businessModel: p.businessModel, motion: p.motion, customerSize: p.customerSize, dealSize: p.dealSize, salesCycle: p.salesCycle },
    before: p.before,
  };
}
