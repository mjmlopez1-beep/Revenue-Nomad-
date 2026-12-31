/** What a page says for a company's history (lib/past), read from HTML Merlin has already opened. Pure, no network. */
import { cleanText } from "../about/extract";
import { descendants, parseHtml, textOf, type El } from "../investors/dom";
import { PAST_MENU_MAX, type JobSeen, type JobWord, type MenuItem } from "./types";

/* ---------- the homepage's menu ---------- */

/** Not what the company sells or to whom: signing in, getting in touch, a language, the page itself. */
const CHROME = /^(?:home|menu|log ?in|sign ?in|sign ?up|register|account|my account|search|contact(?: us| sales)?|talk to (?:us|sales)|(?:book|get|request|schedule|see|watch)\b.*|(?:start|try)\b.*|free trial|download|cart|checkout|support|help|status|skip to .*|open .*|close.*|toggle.*|back|next|previous|more|all|view all.*|see all.*|learn more|read more|privacy.*|terms.*|cookie.*|en|us|uk|fr|de|es|it|pt|nl|ja|english|français|deutsch|español|italiano|português)$/i;
/** A story put in a menu for a while, somebody's own page, and where the site keeps files: never an item of the menu itself. */
const STORY = /\/(?:blog|news|press|newsroom|events?|webinars?|podcasts?|stories|case-stud(?:y|ies)|customers|resources|articles|insights|reports|wp-content|team|people|leadership|founders|bios?|authors?|speakers)\/./i;
const inside = (el: El, stop: (e: El) => boolean): boolean => {
  for (let e: El | null = el; e; e = e.parent) if (stop(e)) return true;
  return false;
};
const isNav = (e: El) => e.tag === "nav" || e.tag === "header" || e.attrs.role === "navigation" || e.attrs.role === "menubar";
const isFoot = (e: El) => e.tag === "footer" || e.attrs.role === "contentinfo" || /\b(?:footer|breadcrumb|cookie)/i.test(`${e.attrs.class ?? ""} ${e.attrs.id ?? ""}`);

/** The menu's own links, in order. Undefined when the page shows no menu that can be read (drawn by script): that says nothing. */
export function menuOf(html: string, base: string, sameSite: (u: URL) => boolean): MenuItem[] | undefined {
  const out: MenuItem[] = [];
  const paths = new Set<string>();
  for (const a of descendants(parseHtml(html.slice(0, 600_000)))) {
    if (a.tag !== "a" || !a.attrs.href || !inside(a, isNav) || inside(a, isFoot)) continue;
    let u: URL;
    try {
      u = new URL(a.attrs.href, base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol) || !sameSite(u)) continue;
    const h = `${u.pathname.replace(/\/+$/, "").toLowerCase() || "/"}`;
    // A card in a wide menu: its first line is the item, the rest describes it.
    const t = cleanText(firstWords(a)).slice(0, 60);
    if (h === "/" || h.length > 120 || paths.has(h) || STORY.test(h) || !t || t.length > 40 || t.split(" ").length > 5 || CHROME.test(t)) continue;
    paths.add(h);
    out.push({ t, h });
    if (out.length >= PAST_MENU_MAX) break;
  }
  return out.length >= 2 ? out : undefined;
}
/** The words of a link's first part that has any. */
function firstWords(a: El): string {
  for (const k of a.kids) {
    const t = typeof k === "string" ? k : k.tag === "svg" || k.tag === "img" ? "" : textOf(k, 200);
    if (cleanText(t)) return typeof k === "string" ? k : firstWords(k) || t;
  }
  return "";
}

/* ---------- the pricing page ---------- */

const PLAN = /^(?:free|starter|start|basic|essentials?|standard|plus|pro|professional|team|teams|business|growth|scale|advanced|premium|ultimate|unlimited|enterprise|individual|personal|company|custom|core|lite)(?: plan)?$/i;
const PRICE = /(?:[$€£]|USD ?|EUR ?|GBP ?)\d{1,3}(?:,\d{3})*(?:\.\d{2})?(?!\d|\s?(?:k|m|b|bn|million|billion)\b)/gi;
const PRICES_MOST = 12;

/** The plans a pricing page names and the prices it prints: "Pro, Team | $29, $99". Undefined when it shows neither: that says nothing. */
export function plansOf(html: string): string | undefined {
  const root = parseHtml(html.slice(0, 600_000));
  const plans: string[] = [];
  const all = descendants(root);
  for (const e of all) {
    if (!/^(?:h[1-6]|th|strong|b|p|span|div|dt)$/.test(e.tag) || inside(e, isNav) || inside(e, isFoot)) continue;
    const t = cleanText(textOf(e, 60));
    if (!PLAN.test(t)) continue;
    const name = t.replace(/ plan$/i, "").toLowerCase();
    if (!plans.includes(name)) plans.push(name);
  }
  const body = all.find((e) => e.tag === "body") ?? root;
  const words = descendants(body).flatMap((e) => (/^(?:script|style|noscript|template|textarea)$/.test(e.tag) ? [] : e.kids.filter((k): k is string => typeof k === "string"))).join(" ");
  const prices = [...new Set([...words.matchAll(PRICE)].map((m) => m[0].replace(/\s|\.00$/g, "")))].sort((a, b) => num(a) - num(b) || a.localeCompare(b)).slice(0, PRICES_MOST);
  // One plan word alone ("Custom") is as likely a heading.
  if (!prices.length && plans.length < 2) return undefined;
  return `${plans.join(", ")} | ${prices.join(", ")}`;
}
const num = (p: string) => Number(p.replace(/[^\d.]/g, "")) || 0;

/* ---------- a job ad ---------- */

const WORDS: [JobWord, RegExp, RegExp][] = [
  ["fractional", /\bfractional\b/i, /\bfractional\b/i],
  ["interim", /\binterim\b/i, /\binterim\b/i],
  ["part-time", /\bpart[\s-]?time\b/i, /\bpart[\s_-]?time\b/i],
  ["contract", /\b(?:contract(?:or)?|freelance|temporary|temp|consultant|fixed[- ]term)\b(?! (?:manager|management|specialist|administrator|negotiat|law|analyst))/i, /\b(?:contract(?:or)?|freelance|temp(?:orary)?|fixed[- _]term)\b/i],
  ["advisor", /\b(?:advisor|adviser) to\b|\badvisory (?:board|role)\b/i, /\badvisor(?:y)?\b/i],
];
/** By its title or its board's own label, never by the ad's text: "contract" in a text is as often a customer's. */
export function jobWords(j: Pick<JobSeen, "title" | "employment">): JobWord[] {
  const label = j.employment && !/\bfull[\s_-]?time\b|\bpermanent\b/i.test(j.employment) ? j.employment : "";
  return WORDS.flatMap(([w, title, field]) => (title.test(j.title) || field.test(label) ? [w] : []));
}

/** Software a job ad names, by names that mean nothing else. */
const SOFTWARE: [string, RegExp][] = [
  ["Salesforce", /\b(?:salesforce|sfdc)\b/i], ["HubSpot", /\bhubspot\b/i], ["Dynamics 365", /\bdynamics 365\b/i], ["Pipedrive", /\bpipedrive\b/i], ["Zoho", /\bzoho\b/i],
  ["Marketo", /\bmarketo\b/i], ["Pardot", /\bpardot\b/i], ["Klaviyo", /\bklaviyo\b/i], ["Braze", /\bbraze\b/], ["Iterable", /\bIterable\b/], ["Customer.io", /\bcustomer\.io\b/i],
  ["Outreach", /\bOutreach(?:\.io|,? (?:and |or )?(?:Salesloft|Gong|Apollo))/], ["Salesloft", /\bsalesloft\b/i], ["Gong", /\bGong(?:\.io)?\b/], ["Clari", /\bClari\b/], ["ZoomInfo", /\bzoominfo\b/i],
  ["Zendesk", /\bzendesk\b/i], ["Intercom", /\bIntercom\b/], ["Gainsight", /\bgainsight\b/i], ["ChurnZero", /\bchurnzero\b/i],
  ["NetSuite", /\bnetsuite\b/i], ["Sage Intacct", /\bsage intacct\b/i], ["QuickBooks", /\bquickbooks\b/i], ["Workday", /\bWorkday\b(?!s)/], ["SAP", /\bSAP\b/], ["Bill.com", /\bbill\.com\b/i], ["Ramp", /\bRamp(?:, | and | or )(?:Brex|NetSuite|QuickBooks|Bill)/],
  ["Rippling", /\brippling\b/i], ["BambooHR", /\bbamboohr\b/i], ["Gusto", /\bGusto\b/], ["Greenhouse", /\bGreenhouse(?:, | and | or )(?:Lever|Ashby|LinkedIn)|\b(?:Lever|Ashby)(?:, | and | or )Greenhouse\b/],
  ["Snowflake", /\bSnowflake\b/], ["Databricks", /\bdatabricks\b/i], ["BigQuery", /\bbigquery\b/i], ["Redshift", /\bRedshift\b/], ["dbt", /\bdbt\b/], ["Looker", /\bLooker\b/], ["Tableau", /\bTableau\b/], ["Power BI", /\bpower ?bi\b/i],
  ["Vanta", /\bVanta\b/], ["Drata", /\bDrata\b/], ["Jira", /\bJira\b/], ["Asana", /\bAsana\b/],
];
export const softwareIn = (text: string | null | undefined): string[] => {
  const t = String(text ?? "").replace(/<[^>]+>/g, " ");
  return t ? SOFTWARE.flatMap(([name, re]) => (re.test(t) ? [name] : [])) : [];
};
