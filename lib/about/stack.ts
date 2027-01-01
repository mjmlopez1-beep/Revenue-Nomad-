/**
 * What a company's own homepage says about its marketing, from its HTML and script tags, read during the About read
 * (lib/about/run.ts) and nothing else: the marketing tools it loads, its ad tags, a "contact sales" call to action, and
 * the short names (acronyms) it uses. Stored with the read's day (AboutStatus.stack, .marks) and compared read to read
 * (siteDiff), which the first wave's marketing seat reads (lib/radar/wave1.ts marketingSeatNeed). Free data only: no paid
 * stack or ad dataset. Member-facing words never name the professional network's tag: it reads "an ad tracking tag". Pure.
 */

export type StackTool =
  | "hubspot" | "marketo" | "pardot" | "sf-web-to-lead" | "gohighlevel" | "hyros" | "segment" | "intercom" | "drift" | "unbounce" | "instapage" | "clickfunnels"
  | "meta-pixel" | "google-ads" | "li-insight";
const TOOLS: [StackTool, RegExp][] = [
  ["hubspot", /js\.hs-scripts\.com|js\.hsforms\.net|js\.hs-analytics\.net|hs-banner\.com|hubspot\.com\/[^"']*embed/i],
  ["marketo", /munchkin(?:\.marketo)?\.(?:net|com)|mktoForms|marketo\.(?:com|net)/i],
  ["pardot", /pi\.pardot\.com|go\.pardot\.com|piAId\b/i],
  ["sf-web-to-lead", /webto\.salesforce\.com|servlet\.WebToLead/i],
  ["gohighlevel", /leadconnectorhq\.com|msgsndr\.com|gohighlevel\.com/i],
  ["hyros", /hyros\.com|\bhyros\b/i],
  ["segment", /cdn\.segment\.com|segment\.io\/analytics/i],
  ["intercom", /widget\.intercom\.io|js\.intercomcdn\.com/i],
  ["drift", /js\.driftt\.com|js\.drift\.com/i],
  ["unbounce", /unbounce\.com|ubembed\.com/i],
  ["instapage", /instapage\.com|instapagemetrics/i],
  ["clickfunnels", /clickfunnels\.com/i],
  ["meta-pixel", /connect\.facebook\.net\/[^"']*fbevents\.js|\bfbq\(\s*['"]init/i],
  ["google-ads", /googleadservices\.com|googleads\.g\.doubleclick\.net|gtag\/js\?id=AW-|['"]AW-\d{6,}/i],
  ["li-insight", /snap\.licdn\.com|_linkedin_partner_id/i],
];
export const AD_TAGS: readonly StackTool[] = ["meta-pixel", "google-ads", "li-insight"];
/** Funnel tools: everything but the ad tags. */
export const isFunnelTool = (t: StackTool) => !AD_TAGS.includes(t);
/** How a member reads a tool. The professional network's tag is never named. */
export const TOOL_SAY: Record<StackTool, string> = {
  hubspot: "HubSpot", marketo: "Marketo", pardot: "Pardot", "sf-web-to-lead": "Salesforce forms", gohighlevel: "GoHighLevel", hyros: "Hyros", segment: "Segment",
  intercom: "Intercom", drift: "Drift", unbounce: "Unbounce", instapage: "Instapage", clickfunnels: "ClickFunnels",
  "meta-pixel": "an ad tracking tag", "google-ads": "an ad tracking tag", "li-insight": "an ad tracking tag",
};

/** The tools a homepage loads. */
export function stackOf(html: string): StackTool[] {
  const h = html.slice(0, 600_000);
  return TOOLS.filter(([, re]) => re.test(h)).map(([t]) => t);
}

const CONTACT_SALES = /\b(?:contact sales|talk to sales|talk to an? (?:expert|specialist)|speak (?:to|with) sales|request a (?:demo|quote)|book a demo|get a demo)\b/i;
/** Short names that say nothing about a product. */
const COMMON = new Set(["USA", "US", "UK", "EU", "CEO", "CFO", "COO", "CRO", "CMO", "CTO", "FAQ", "API", "AI", "ML", "SaaS", "SAAS", "B2B", "B2C", "SEO", "CRM", "ERP", "HR", "IT", "PDF", "HTML", "CSS", "JS", "LLC", "INC", "LTD", "ROI", "KPI", "SMS", "GDPR", "CCPA", "HIPAA", "SOC", "ISO", "OK", "TM", "NEW", "FREE", "PM", "AM", "ET", "PT", "CT", "NY", "CA", "TX", "FL", "RSS", "URL", "ID", "QA"]);
const visibleText = (html: string) =>
  html
    .slice(0, 400_000)
    .replace(/<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<noscript\b[\s\S]*?<\/noscript\s*>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ");

export interface SiteMarks {
  at: string;
  contactSales?: true;
  /** Up to 20 short names on the homepage, most used first. */
  acronyms: string[];
}
export function marksOf(html: string, at: string): SiteMarks {
  const text = visibleText(html);
  const n = new Map<string, number>();
  for (const m of text.matchAll(/\b[A-Z][A-Z0-9]{1,4}\b/g)) if (!COMMON.has(m[0]) && !/^\d+$/.test(m[0])) n.set(m[0], (n.get(m[0]) ?? 0) + 1);
  const acronyms = [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20).map(([k]) => k);
  return { at, ...(CONTACT_SALES.test(text) ? { contactSales: true as const } : {}), acronyms };
}

/** What changed on the site between two reads: a "contact sales" call to action appeared, new short names (2 or more), or a new host (a site move). */
export interface SiteDiff {
  at: string;
  contactSales?: true;
  newNames?: string[];
  moved?: true;
}
export function siteDiff(prev: { marks?: SiteMarks; host?: string } | undefined, next: { marks?: SiteMarks; host?: string }, at: string): SiteDiff | null {
  if (!prev?.marks || !next.marks) return null;
  const d: SiteDiff = { at };
  if (next.marks.contactSales && !prev.marks.contactSales) d.contactSales = true;
  const was = new Set(prev.marks.acronyms);
  const fresh = next.marks.acronyms.filter((x) => !was.has(x));
  if (fresh.length >= 2 && prev.marks.acronyms.length >= 2) d.newNames = fresh.slice(0, 5);
  if (prev.host && next.host && prev.host.replace(/^www\./, "") !== next.host.replace(/^www\./, "")) d.moved = true;
  return d.contactSales || d.newNames || d.moved ? d : null;
}
