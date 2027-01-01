/**
 * The one table of rules: which two changes at a company make a moment for which function (lib/picks/types.ts). Every place that
 * recommends a company reads it through lib/picks/engine.ts. There is no second copy.
 *
 * A row reads: id | function | situation | first sign | signs that may be the second | states, any one | help when led | help when
 * nobody leads. "sign:Function" names another function. "sign" alone is the row's own. "*": any change of the same function and story, or a job posted in the function.
 * A row with a state takes its second change from any row of its function and story, too.
 *
 * SIGNS says who can tell each sign today. A row that needs one nothing reads is kept for the day something does, and never fires.
 * Pure.
 */
import type { HelpKind } from "../helpKind";
import type { PickRow, Reader, Situation, Story } from "./types";

export const SIGNS: Readonly<Record<string, Reader>> = {
  // Changes, each with its day.
  gone: "today", search: "today", boss: "today", first: "today", job: "today", "leader-job": "today", surge: "today", hiring: "today", managers: "today",
  raise: "today", "raise-2": "today", owner: "today", joined: "today", sys: "today", "ai-job": "today", "sec-job": "today", plg: "today",
  "contact-sales": "today", names: "today", moved: "today", words: "today",
  news: "news", price: "history", "partner-menu": "history",
  // States: they stand beside a change and are never one.
  founder: "today", open: "today", sellers: "today", "no-ops": "today", "old-crm": "today", "partner-page": "today", "self-serve": "today", "sells-up": "today",
  regulated: "today", size50: "today", owned: "today", "stand-in": "today", worked: "news",
  // Nothing reads these.
  ...Object.fromEntries(
    ("bookings reviews traffic two-names pilot board same-tools renewals promoted churn partner-news program program-terms marketplace sells-together integration guide " +
      "upgrade-step sharing many-buyers suite new-buyer industry-page rival-ends rival method kickoff ceo-ai by-hand assistant handover audit-date agency-built end-date sso " +
      "outage bid bid-date combined-books two-books audit to-the-ceo steps-back start-date reports-new one-team-date stay-on pay-job pay-law launch-date co-build dev-program " +
      "law data-terms first-time division line-closed line-grows")
      .split(" ")
      .map((k) => [k, "none"] as const),
  ),
};

/** How long a moment stays one, in days, and the story it belongs to. */
export const SITUATIONS: Readonly<Record<Situation, { days: number; story: Story }>> = {
  GONE: { days: 180, story: "seat" }, SEARCH: { days: 90, story: "seat" }, BOSS: { days: 120, story: "seat" },
  FOUND: { days: 180, story: "build" }, FIRST: { days: 90, story: "build" }, SURGE: { days: 90, story: "build" }, MGR: { days: 90, story: "build" }, RAISE: { days: 180, story: "build" },
  JOIN: { days: 270, story: "deal" }, OWNER: { days: 270, story: "deal" },
  MARKET: { days: 150, story: "reach" }, PROD: { days: 150, story: "reach" }, PRICE: { days: 120, story: "reach" }, PART: { days: 150, story: "reach" }, SITE: { days: 180, story: "reach" }, CUST: { days: 120, story: "reach" },
  SYS: { days: 120, story: "tools" }, AI: { days: 120, story: "tools" },
  RULE: { days: 180, story: "rules" }, REPORT: { days: 120, story: "rules" },
  CUT: { days: 90, story: "squeeze" }, SLOW: { days: 120, story: "squeeze" }, WORK: { days: 120, story: "squeeze" },
};

/** Who a function answers to: who decides when nobody leads it. "Executive": the CEO or the founder. */
export const ANSWERS_TO: Record<string, readonly string[]> = {
  Sales: ["Executive"], Marketing: ["Executive", "Sales"], RevOps: ["Sales", "Finance", "Executive"], "Customer Success": ["Executive", "Sales"], Partnerships: ["Sales", "Executive"],
  Growth: ["Marketing", "Product", "Executive"], "Product Marketing": ["Marketing", "Product", "Executive"], Enablement: ["Sales", "Executive"], "AI GTM": ["RevOps", "Sales", "Executive"],
  Technology: ["Executive"], Finance: ["Executive"], Operations: ["Executive"], People: ["Executive", "Operations"], Product: ["Executive"], Legal: ["Executive", "Finance"], Executive: ["Executive"],
};

/** The problem a member's case shares with a row. */
function problemOf(fn: string, sit: Situation): string | null {
  switch (sit) {
    case "GONE": return "Replace a departed leader";
    case "SEARCH": return "Cover while hiring full-time";
    case "FOUND": return fn === "Sales" ? "Move off founder-led sales" : "Build the function from scratch";
    case "FIRST": return fn === "Sales" ? "Build the first sales motion" : "Build the function from scratch";
    case "SYS": case "AI": return fn === "RevOps" || fn === "AI GTM" ? "Fix RevOps or the GTM stack" : null;
    case "JOIN": return fn === "RevOps" ? "Fix RevOps or the GTM stack" : "Scale an existing team";
    case "MARKET": case "PROD": case "PART": case "SITE": case "CUST": return "Launch a new market or product";
    case "CUT": case "SLOW": return "Turn around missed targets";
    case "BOSS": case "SURGE": case "MGR": case "RAISE": case "OWNER": return "Scale an existing team";
    default: return null;
  }
}

const HELP: Record<string, HelpKind> = { F: "fractional", I: "interim", P: "project", V: "advisory", A: "assessment", C: "coaching", H: "hands-on" };
const helpIn = (x: string): readonly HelpKind[] => [...x].map((c) => HELP[c]);
const list = (x: string) => (x === "-" || !x ? [] : x.split(","));

const TABLE: readonly string[] = [
  // Sales
  "SA01|Sales|GONE|gone|job|-||IF",
  "SA02|Sales|SEARCH|search|job|-||IF",
  // A deal, a launch, a new market or a raise as the second sign was counted on past asks (January 1, 2027): at 70 companies that asked and
  // 70 like them that didn't, a new leader with one of those found 4 and 7. With an open job or new software it found 9 and 1. So they stay out.
  "SA03|Sales|BOSS|boss,boss:Executive|job,sys:crm|-|PA|F",
  "SA04|Sales|FOUND|first|job:Marketing,raise,hiring,sys:crm|founder||FC",
  "SA05|Sales|FIRST|first|raise,hiring,job:Marketing,sys:crm|open|C|F",
  "SA06|Sales|SURGE|surge|words:segment,words:cohort|-|PC|F",
  "SA07|Sales|JOIN|news:joined|*|worked|P|IF",
  "SA08|Sales|MARKET|news:market|*|worked|PV|F",
  "SA09|Sales|PROD|news:launch|*|worked|PC|F",
  "SA10|Sales|PRICE|price|contact-sales,words:usage|-|P|V",
  "SA11|Sales|CUT|news:cut|*|worked|PV|F",
  "SA12|Sales|SLOW|bookings|boss|-|AP|I",
  "SA13|Sales|WORK|reviews|job:RevOps,job:Enablement|-|ACP|F",
  // Marketing
  "MK01|Marketing|GONE|gone|job|-||IF",
  "MK02|Marketing|SEARCH|search|words:launch,job|-||IF",
  "MK03|Marketing|BOSS|boss,boss:Sales|job|-|PV|F",
  "MK04|Marketing|FOUND|first|surge:Sales,job:Sales|founder||F",
  "MK05|Marketing|FIRST|first|raise,surge:Sales,hiring|open|C|F",
  "MK06|Marketing|SURGE|surge:Sales|traffic|-|P|F",
  "MK07|Marketing|JOIN|news:joined|two-names|-|P|IF",
  "MK08|Marketing|MARKET|news:market|*|worked|P|F",
  "MK09|Marketing|PROD|news:launch|*|worked|PH|F",
  "MK10|Marketing|AI|words:ai|pilot|-|PC|V",
  "MK11|Marketing|SLOW|traffic|job|-|AP|F",
  "MK12|Marketing|OWNER|owner|job,moved|-|P|IF",
  // RevOps
  "RO01|RevOps|GONE|gone|job,sys:crm|-||IH",
  "RO02|RevOps|SEARCH|search|job:Sales|-||IF",
  "RO03|RevOps|BOSS|boss:Sales,boss:Executive|job,job:Sales|-|AP|F",
  "RO04|RevOps|FIRST|first|raise,hiring,job:Sales|sellers|C|F",
  "RO05|RevOps|SURGE|surge:Sales|job:Marketing,job:Customer Success|no-ops|P|F",
  "RO06|RevOps|JOIN|news:joined|*|worked|P|IF",
  "RO07|RevOps|SYS|sys:crm|job:Sales,boss:Sales,ai-job,sys:data|old-crm|PH|F",
  "RO08|RevOps|PRICE|price|words:billing|-|P|V",
  "RO09|RevOps|REPORT|board|words:board|-|P|F",
  "RO10|RevOps|OWNER|owner|joined,boss:Finance,boss:Operations|-|P|IF",
  "RO11|RevOps|AI|ai-job|sys:crm,sys:data|-|P|FH",
  "RO12|RevOps|CUT|news:cut|same-tools|-|HP|FH",
  // Customer Success
  "CS01|Customer Success|GONE|gone|job|-||IF",
  "CS02|Customer Success|SEARCH|search|job|-||IF",
  "CS03|Customer Success|FIRST|first|renewals|-|C|F",
  "CS04|Customer Success|SURGE|surge|job:Sales,raise,hiring|open||F",
  "CS05|Customer Success|MGR|managers|promoted|-|C|F",
  "CS06|Customer Success|JOIN|news:joined|*|worked|P|IF",
  "CS07|Customer Success|PROD|news:ending|*|worked|PH|I",
  "CS08|Customer Success|PRICE|price|renewals|-|P|V",
  "CS09|Customer Success|CUST|contact-sales|words:bigger|-|PC|F",
  "CS10|Customer Success|CUST|churn|words:retention|-|AP|F",
  // Partnerships
  "PT01|Partnerships|GONE|gone|job,job:Sales|partner-page||IF",
  "PT02|Partnerships|SEARCH|search|partner-news|-||IF",
  "PT03|Partnerships|FIRST|first|partner-menu|-|C|F",
  "PT04|Partnerships|PART|program|program-terms|-|PC|F",
  "PT05|Partnerships|PART|marketplace|sells-together|-|P|V",
  "PT06|Partnerships|MARKET|news:market|*|worked|P|F",
  "PT07|Partnerships|PROD|integration|job|-|P|F",
  "PT08|Partnerships|JOIN|news:joined|partner-news|-|P|I",
  "PT09|Partnerships|OWNER|joined|sells-together|-|PV|F",
  // Growth
  "GR01|Growth|GONE|gone|job,plg,job:Marketing|self-serve||IF",
  "GR02|Growth|SEARCH|search|price,plg|-||IF",
  "GR03|Growth|FIRST|first|plg,raise,job:Marketing|self-serve|C|F",
  "GR04|Growth|PRICE|plg|guide|-|P|F",
  "GR05|Growth|PRICE|price|upgrade-step|-|PA|V",
  "GR06|Growth|PROD|sharing|price|-|P|F",
  "GR07|Growth|FIRST|words:free|contact-sales,plg,price|self-serve|P|F",
  "GR08|Growth|RAISE|raise|job,plg|-|P|F",
  "GR09|Growth|SLOW|reviews|job|-|AP|F",
  // Product Marketing
  "PM01|Product Marketing|GONE|gone|news:launch|-||IF",
  "PM02|Product Marketing|SEARCH|search|news:launch|-||IF",
  "PM03|Product Marketing|FIRST|first|many-buyers|-|C|F",
  "PM04|Product Marketing|PROD|suite|price|-|P|F",
  "PM05|Product Marketing|PRICE|price|new-buyer|-|PA|V",
  "PM06|Product Marketing|MARKET|industry-page|words:segment|-|P|F",
  "PM07|Product Marketing|JOIN|news:joined|two-names|-|P|IF",
  "PM08|Product Marketing|PROD|rival-ends|guide|-|PH|F",
  "PM09|Product Marketing|SLOW|rival|job|-|AP|V",
  // Enablement
  "EN01|Enablement|GONE|gone|job:Sales|-||IF",
  "EN02|Enablement|SEARCH|search|job:Sales|-||IF",
  "EN03|Enablement|FIRST|first|job:Sales,raise,hiring|sellers|C|F",
  "EN04|Enablement|SURGE|words:cohort|managers|-|PC|F",
  "EN05|Enablement|MGR|managers|surge:Sales|-|C|FC",
  "EN06|Enablement|JOIN|news:joined|*|worked|PC|F",
  "EN07|Enablement|PROD|news:launch|news:launch|-|PC|F",
  "EN08|Enablement|WORK|method|kickoff|-|CP|V",
  "EN09|Enablement|PART|words:reseller|job:Partnerships|-|PC|F",
  // AI GTM
  "AI01|AI GTM|FIRST|ai-job|job:Sales,surge:Sales|-|C|F",
  "AI02|AI GTM|GONE|gone|same-tools|-||IH",
  "AI03|AI GTM|SEARCH|search|pilot|-||FI",
  "AI04|AI GTM|AI|ceo-ai|pilot|-|AC|VF",
  "AI05|AI GTM|AI|words:ai|by-hand|-|P|HF",
  "AI06|AI GTM|SYS|sys:crm|ai-job|-|P|F",
  "AI07|AI GTM|CUST|assistant|handover|-|AP|V",
  "AI08|AI GTM|CUT|news:cut|*|worked|PC|FV",
  // Technology
  "TE01|Technology|GONE|gone|job|-||IF",
  "TE02|Technology|SEARCH|search|audit-date|-||IF",
  "TE03|Technology|FOUND|managers:Technology|job,raise,hiring|founder||FV",
  "TE04|Technology|FIRST|first|agency-built|-|C|F",
  "TE05|Technology|SURGE|hiring:Technology|managers:Technology|-|CP|F",
  "TE06|Technology|JOIN|news:joined|*|worked|P|IF",
  "TE07|Technology|SYS|sys:data|end-date|-|P|F",
  "TE08|Technology|RULE|sec-job|contact-sales,job:Legal,raise|sells-up,regulated|PA|F",
  "TE09|Technology|CUST|sso|job|-|P|FV",
  "TE10|Technology|RULE|outage|guide|-|AP|FI",
  "TE11|Technology|OWNER|bid|bid-date|-||A",
  // Finance
  "FI01|Finance|GONE|gone|job,raise|-||IF",
  "FI02|Finance|SEARCH|search|job|-||IF",
  "FI03|Finance|FOUND|first|raise,hiring,sys:erp|size50||F",
  "FI04|Finance|FIRST|first|raise,hiring,sys:erp|founder|C|F",
  "FI05|Finance|RAISE|raise|job,search|-|P|F",
  "FI06|Finance|RAISE|raise-2|hiring|-|P|F",
  "FI07|Finance|JOIN|joined|combined-books|-|P|IF",
  "FI08|Finance|SYS|sys:erp|two-books|-|P|I",
  "FI09|Finance|PRICE|price|words:billing|-|P|F",
  "FI10|Finance|OWNER|owner|gone,search|open|P|IF",
  "FI11|Finance|REPORT|audit|job|-|PH|FI",
  "FI12|Finance|SITE|news:site|*|worked|P|F",
  "FI13|Finance|CUT|news:cut|*|worked|PV|IF",
  // Operations
  "OP01|Operations|GONE|gone|to-the-ceo|-||IF",
  "OP02|Operations|SEARCH|search|news:site,news:cut|-||IF",
  "OP03|Operations|FOUND|steps-back|job|-||FI",
  "OP04|Operations|FIRST|first|raise,hiring,sys:erp|size50|C|F",
  "OP05|Operations|SURGE|hiring|managers|-|P|F",
  "OP06|Operations|JOIN|news:joined|*|worked|P|I",
  "OP07|Operations|SITE|news:site|*|worked|P|F",
  "OP08|Operations|SITE|words:shift|managers|-|P|I",
  "OP09|Operations|SYS|sys:erp|start-date|-|P|I",
  "OP10|Operations|CUT|news:cut|*|worked|P|IV",
  "OP11|Operations|OWNER|owner|joined|-|P|IF",
  // People
  "PE01|People|GONE|gone|hiring|-||IF",
  "PE02|People|SEARCH|search|hiring|-||IF",
  "PE03|People|FIRST|first|raise,hiring,managers|size50|C|F",
  "PE04|People|SURGE|hiring|raise,managers,job|open||F",
  "PE05|People|MGR|managers|reports-new|-|C|F",
  "PE06|People|JOIN|news:joined|one-team-date|-|PC|IF",
  "PE07|People|MARKET|news:market|*|worked|P|VF",
  "PE08|People|CUT|news:cut|stay-on|-|PC|IV",
  "PE09|People|REPORT|pay-job|pay-law|-|P|FP",
  // Product
  "PR01|Product|GONE|gone|job|-||IF",
  "PR02|Product|SEARCH|search|launch-date|-||IF",
  "PR03|Product|FOUND|first|job:Technology,raise,hiring|founder||FC",
  "PR04|Product|FIRST|first|job:Technology|-|C|F",
  "PR05|Product|PROD|news:launch|*|worked|PV|F",
  "PR06|Product|PROD|news:ending|guide|-|P|I",
  "PR07|Product|MARKET|co-build|job|-|PA|F",
  "PR08|Product|PART|dev-program|start-date|-|P|F",
  "PR09|Product|JOIN|news:joined|*|worked|P|IF",
  // Legal
  "LE01|Legal|GONE|gone|raise,joined,owner,sec-job|-||IF",
  "LE02|Legal|SEARCH|search|job|-||IF",
  "LE03|Legal|FIRST|first|raise,contact-sales,sec-job|sells-up|C|F",
  "LE04|Legal|CUST|contact-sales|words:contracts|-|P|F",
  "LE05|Legal|RULE|law|sec-job|-|PA|FV",
  "LE06|Legal|RULE|sec-job|job,raise,contact-sales|regulated|P|F",
  "LE07|Legal|PART|program|program-terms|-|P|V",
  "LE08|Legal|JOIN|news:joined|*|worked|P|I",
  "LE09|Legal|AI|data-terms|ceo-ai|-|PA|V",
  // Executive
  "EX01|Executive|GONE|gone|gone:Finance,gone:Operations,gone:Sales|stand-in|V|I",
  "EX02|Executive|SEARCH|search|gone:Finance,gone:Operations,gone:Sales,hiring|owned||I",
  "EX03|Executive|FOUND|steps-back|leader-job:any|-|VC|IF",
  "EX04|Executive|BOSS|boss|first-time|-|CV|",
  "EX05|Executive|MARKET|division|leader-job:any|-|V|FI",
  "EX06|Executive|JOIN|news:joined|*|worked|P|I",
  "EX07|Executive|OWNER|owner|gone,boss|-|VC|IF",
  "EX08|Executive|CUT|line-closed|line-grows|-|PV|I",
  "EX09|Executive|SLOW|bookings|board|-|VA|I",
  // Product Marketing, added so it has rows that work without news
  "PM10|Product Marketing|FIRST|first|contact-sales,names,plg,job:Sales|-|C|F",
  "PM11|Product Marketing|SEARCH|search,gone|words:launch,job:Marketing,names|-||IF",
  "PM12|Product Marketing|PROD|contact-sales,names|words:segment,job:Sales|open||F",
  // Partnerships, added so it has rows that work without news
  "PT10|Partnerships|FIRST|first|boss:Sales,words:reseller,raise|-|C|F",
  "PT11|Partnerships|SEARCH|search|job,job:Sales|-||IF",
  // Executive, added so it has rows that work without news
  "EX10|Executive|BOSS|boss|leader-job:any,gone:Finance,gone:Operations,gone:Sales|-|V|",
  // AI GTM, added so it has rows that work without news
  "AI09|AI GTM|BOSS|boss:Sales,boss:RevOps|ai-job|-|PV|F",
];

export const signName = (x: string) => x.split(":")[0];
/** A sign as a row means it, with its function (or the kind of news, or the word group). A state is about the row's own function. */
const FREE: ReadonlySet<string> = new Set(["hiring", "managers", "raise", "raise-2", "owner", "joined", "plg", "contact-sales", "names", "moved", "ai-job", "sec-job", "price", "partner-menu"]);
export const signKey = (x: string, fn: string) => (x.includes(":") || FREE.has(x) ? x : `${x}:${fn}`);

function rowOf(line: string): PickRow {
  const [id, fn, sit, first, second, state, led, open] = line.split("|") as [string, string, Situation, string, string, string, string, string];
  const { days, story } = SITUATIONS[sit];
  return { id, fn, sit, story, first: list(first).map((x) => signKey(x, fn)), second: list(second), state: list(state), led: helpIn(led), open: helpIn(open), days, who: ANSWERS_TO[fn], problem: problemOf(fn, sit) };
}
export const PICK_ROWS: readonly PickRow[] = TABLE.map(rowOf);

/** Every change the rows of one function and story name. */
const storyKept = new Map<string, readonly string[]>();
export function storySigns(fn: string, story: Story): readonly string[] {
  const k = `${fn}|${story}`;
  let v = storyKept.get(k);
  if (!v) storyKept.set(k, (v = [...new Set(PICK_ROWS.filter((r) => r.fn === fn && r.story === story).flatMap((r) => [...r.first, ...r.second.filter((x) => x !== "*")]).map((x) => signKey(x, fn)))]));
  return v;
}
/** The signs that may be this row's second change. */
export function secondSigns(r: PickRow): readonly string[] {
  const own = r.second.filter((x) => x !== "*").map((x) => signKey(x, r.fn));
  if (!r.state.length) return own;
  return [...new Set([...own, ...(r.second.includes("*") ? [`job:${r.fn}`, `leader-job:${r.fn}`] : []), ...storySigns(r.fn, r.story)])];
}

/** What a row waits for: "today" fires on what is read now. */
export function rowReader(r: PickRow): Reader {
  const best = (xs: readonly string[]): Reader => (["today", "news", "history"] as const).find((k) => xs.some((x) => SIGNS[signName(x)] === k)) ?? "none";
  const all = [best(r.first), best(secondSigns(r)), r.state.length ? best(r.state) : "today"];
  return (["none", "history", "news"] as const).find((k) => all.includes(k)) ?? "today";
}
/** The rows that can fire with these readers on. */
export const rowsFor = (on: { news: boolean; history: boolean }): readonly PickRow[] => PICK_ROWS.filter((r) => ({ today: true, news: on.news, history: on.history, none: false })[rowReader(r)]);
