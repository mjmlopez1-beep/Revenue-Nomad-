/**
 * The interview's choices by function, and the fixed rules that turn taps into lines. No outside service writes anything here.
 * A "wrong" choice is a clause in the past ("Deals stalled after the quote"), a "did" choice starts with its verb ("Hired reps"),
 * and a "now" choice is a clause about today ("Two reps close their own deals").
 */
export interface Choices {
  wrong: string[];
  did: string[];
  nums: { k: string; unit: Unit }[];
  now: string[];
  owned: string[];
  still: string[];
}
export const UNITS = ["%", "$", "Number", "Days", "Hours", "Weeks", "Months"] as const;
export type Unit = (typeof UNITS)[number];
const n = (unit: Unit, ...ks: string[]) => ks.map((k) => ({ k, unit }));

const SALES: Choices = {
  wrong: ["Founders closed every deal", "There was no written sales process", "Deals stalled after the quote", "Nobody trusted the forecast", "The team missed its target", "Leads got no reply", "The sales leader had left", "The CRM was a mess"],
  did: ["Wrote the sales process", "Coached the team every week", "Set a weekly forecast", "Hired reps", "Fixed the CRM", "Set up follow-ups", "Changed the pricing", "Sold deals myself"],
  nums: [...n("%", "Win rate"), ...n("Days", "Days to close"), ...n("Number", "Quotes sent a month"), ...n("$", "Revenue"), ...n("Number", "New clients"), ...n("$", "Deal size"), ...n("Number", "Meetings a month"), ...n("%", "Clients kept")],
  now: ["The reps close their own deals", "The team follows one process", "The forecast can be trusted", "Every lead gets a reply", "A full-time leader runs sales"],
  owned: ["Sales process", "Coaching", "Forecast", "Hiring", "Pricing", "CRM", "Follow-ups", "Owner report", "Marketing", "Pay plans", "Partners"],
  still: ["The sales process", "The weekly forecast", "The reports", "The people I hired", "The follow-ups", "The pricing"],
};
const MARKETING: Choices = {
  wrong: ["Leads came from referrals only", "Nobody knew which ads worked", "The website said too little", "Sales did not use the leads", "Every campaign ran late", "The message changed on every page", "The marketing leader had left", "There was no plan for the year"],
  did: ["Rewrote the message", "Rebuilt the website", "Launched new campaigns", "Set up lead tracking", "Wrote the yearly plan", "Hired the team", "Replaced the agency", "Started a newsletter"],
  nums: [...n("Number", "Leads a month"), ...n("$", "Cost per lead", "Revenue from marketing"), ...n("%", "Leads that buy"), ...n("Number", "Website visits a month", "Demos a month"), ...n("$", "Ad spend")],
  now: ["Leads come in every week", "Sales works every lead", "One plan covers the year", "The team knows which ads work", "A full-time leader runs marketing"],
  owned: ["Message", "Website", "Campaigns", "Ads", "Events", "Newsletter", "Lead tracking", "Budget", "Agency", "Hiring", "Monthly report"],
  still: ["The website", "The campaigns", "The monthly report", "The newsletter", "The people I hired", "The message"],
};
const REVOPS: Choices = {
  wrong: ["The CRM was a mess", "Every team kept its own numbers", "Reports took days to make", "Leads went to the wrong person", "Nobody trusted the forecast", "Tools did not talk to each other", "Handoffs dropped deals", "Pay plans caused arguments"],
  did: ["Cleaned the CRM", "Built one dashboard", "Set lead routing", "Joined the tools together", "Wrote the handoff rules", "Rebuilt the forecast", "Fixed the pay plans", "Trained the team"],
  nums: [...n("Hours", "Hours to make the report", "Hours to answer a lead"), ...n("%", "Forecast accuracy", "Win rate", "Records filled in"), ...n("$", "Tool spend"), ...n("Days", "Days to close")],
  now: ["Every team reads the same numbers", "Reports make themselves", "Every lead has an owner", "The forecast can be trusted", "The tools share one record"],
  owned: ["CRM", "Dashboards", "Lead routing", "Forecast", "Tools", "Handoffs", "Pay plans", "Data", "Training", "Weekly report"],
  still: ["The CRM", "The dashboards", "The lead routing", "The forecast", "The weekly report", "The handoff rules"],
};
const CS: Choices = {
  wrong: ["Clients left without warning", "Setup took too long", "Nobody owned renewals", "Support tickets piled up", "The team only put out fires", "Clients did not use the product", "The customer leader had left", "Nobody asked clients for more work"],
  did: ["Set up client health checks", "Rewrote the setup steps", "Took over renewals", "Built the support team", "Started quarterly reviews", "Wrote the playbook", "Hired the team", "Saved clients at risk"],
  nums: [...n("%", "Clients kept", "Revenue kept"), ...n("Days", "Days to set up a client"), ...n("Hours", "Hours to answer a ticket"), ...n("$", "Revenue from current clients"), ...n("Number", "Client score", "Open tickets")],
  now: ["Every client has an owner", "Renewals start early", "New clients start on time", "The team sees trouble early", "A full-time leader runs the team"],
  owned: ["Renewals", "Setup", "Support", "Client reviews", "Health checks", "Playbook", "Hiring", "Upsells", "Monthly report"],
  still: ["The playbook", "The client reviews", "The health checks", "The setup steps", "The people I hired", "The monthly report"],
};
const FINANCE: Choices = {
  wrong: ["The books closed late", "Cash ran short", "Nobody knew the margins", "There was no budget to follow", "Invoices went unpaid", "The board had no report", "The finance leader had left", "The tools did not match"],
  did: ["Closed the books on time", "Built a cash forecast", "Set the budget", "Collected late invoices", "Wrote the board report", "Changed the pricing", "Moved the books to a new system", "Hired a controller"],
  nums: [...n("Days", "Days to close the books", "Days to get paid"), ...n("%", "Gross margin"), ...n("$", "Cash in the bank", "Unpaid invoices", "Yearly costs", "Revenue"), ...n("Months", "Months of cash")],
  now: ["The books close on time", "The owner sees cash every week", "Every department has a budget", "The board gets a report every month", "A full-time leader runs finance"],
  owned: ["Month-end close", "Cash forecast", "Budget", "Board report", "Invoicing", "Pricing", "Payroll", "Taxes", "Systems", "Hiring", "Audit"],
  still: ["The cash forecast", "The budget", "The board report", "The month-end close", "The system", "The people I hired"],
};
const TECH: Choices = {
  wrong: ["Releases kept slipping", "The product went down often", "Only one person knew the code", "Old code slowed every change", "Security was never checked", "Cloud costs kept rising", "The technical leader had left", "Nobody planned the work"],
  did: ["Planned the work every two weeks", "Moved to a new system", "Hired engineers", "Fixed the outages", "Passed the security audit", "Cut the cloud bill", "Wrote the tests", "Replaced the agency"],
  nums: [...n("Number", "Releases a month", "Outages a month"), ...n("%", "Time online"), ...n("$", "Cloud cost a month"), ...n("Days", "Days to release a change"), ...n("Number", "Open bugs"), ...n("Hours", "Hours to fix an outage")],
  now: ["The team releases every week", "The product stays online", "Any engineer can make a change", "Security is checked every year", "A full-time leader runs engineering"],
  owned: ["Roadmap", "Releases", "Hiring", "Security", "Cloud", "Architecture", "Testing", "Vendors", "Data", "Team habits"],
  still: ["The release process", "The new system", "The tests", "The security checks", "The people I hired", "The roadmap"],
};
const PRODUCT: Choices = {
  wrong: ["Nobody agreed on what to build", "Features shipped that nobody used", "Clients were never asked", "Every request became urgent", "The product leader had left", "Launches kept slipping", "New users gave up early", "Pricing did not match the product"],
  did: ["Set the roadmap", "Talked to clients every week", "Cut unused features", "Redesigned the first steps", "Ran the launches", "Changed the pricing", "Hired the team", "Wrote the plan for each release"],
  nums: [...n("%", "Users who come back", "Users who finish setup"), ...n("Number", "Weekly users", "Launches a year"), ...n("Days", "Days to first result"), ...n("$", "Revenue from the product")],
  now: ["One roadmap guides the team", "Clients test every release", "New users finish setup", "Launches come on time", "A full-time leader runs product"],
  owned: ["Roadmap", "Client interviews", "Launches", "Design", "Pricing", "Onboarding", "Hiring", "Metrics", "Backlog"],
  still: ["The roadmap", "The client interviews", "The launch steps", "The pricing", "The people I hired", "The new first steps"],
};
const PEOPLE: Choices = {
  wrong: ["Good people kept leaving", "Hiring took months", "Managers had no training", "Pay was set case by case", "Nobody had clear goals", "New hires had no first week", "The people leader had left", "The handbook was out of date"],
  did: ["Rebuilt the hiring steps", "Set the pay bands", "Trained the managers", "Wrote the handbook", "Started yearly reviews", "Planned the first week", "Hired the team", "Chose a new HR system"],
  nums: [...n("%", "People who stay"), ...n("Days", "Days to fill a job"), ...n("Number", "Team size", "Open jobs", "Team score"), ...n("$", "Cost per hire")],
  now: ["Open jobs fill on time", "Every person has clear goals", "Managers run their own reviews", "Pay follows one plan", "A full-time leader runs the people team"],
  owned: ["Hiring", "Pay bands", "Reviews", "Handbook", "Manager training", "First week", "Benefits", "HR system", "Culture"],
  still: ["The hiring steps", "The pay bands", "The reviews", "The handbook", "The training", "The HR system"],
};
const OPERATIONS: Choices = {
  wrong: ["Every decision waited for the owner", "Projects ran late", "Nobody wrote anything down", "Costs kept rising", "Teams did the same work twice", "Orders went out wrong", "The operations leader had left", "Meetings settled nothing"],
  did: ["Wrote how the work gets done", "Set weekly team meetings", "Cut the costs", "Chose a new system", "Set goals for every team", "Hired the managers", "Fixed the delivery steps", "Changed the vendors"],
  nums: [...n("%", "Work done on time", "Orders without errors"), ...n("$", "Yearly costs", "Revenue"), ...n("Days", "Days to deliver"), ...n("Hours", "Owner hours a week"), ...n("Number", "Projects a year")],
  now: ["The team runs without the owner", "Projects finish on time", "Every step is written down", "One system holds the work", "A full-time leader runs operations"],
  owned: ["Team goals", "Weekly meetings", "Budget", "Vendors", "Systems", "Hiring", "Delivery", "Projects", "Owner report"],
  still: ["The weekly meetings", "The written steps", "The system", "The team goals", "The people I hired", "The owner report"],
};
const LEGAL: Choices = {
  wrong: ["Contracts took weeks", "Nobody checked the terms", "Outside legal bills kept rising", "Contracts lived in email", "Risks came up too late", "The legal leader had left"],
  did: ["Wrote standard contracts", "Set the approval steps", "Cut outside legal work", "Built one contract library", "Trained the team", "Closed open disputes"],
  nums: [...n("Days", "Days to sign a contract"), ...n("$", "Outside legal bills"), ...n("Number", "Contracts a month", "Open disputes")],
  now: ["Contracts go out in days", "Every contract is in one place", "The team knows who approves what", "A full-time leader runs legal"],
  owned: ["Contracts", "Approvals", "Outside counsel", "Privacy", "Disputes", "Training", "Contract library"],
  still: ["The standard contracts", "The approval steps", "The contract library", "The training"],
};
const ANY: Choices = {
  wrong: ["Every decision waited for the owner", "There was no plan to follow", "The team missed its target", "Work ran late", "Nobody trusted the numbers", "The last leader had left", "The tools did not match", "Costs kept rising"],
  did: ["Set the plan", "Coached the team every week", "Hired the team", "Wrote how the work gets done", "Chose new tools", "Reported to the owner every week", "Changed the pricing", "Cut the costs"],
  nums: [...n("$", "Revenue", "Yearly costs"), ...n("%", "Work done on time", "Clients kept"), ...n("Number", "New clients", "Team size"), ...n("Days", "Days to deliver")],
  now: ["The team follows one plan", "The numbers can be trusted", "The team runs without the owner", "Work finishes on time", "A full-time leader took over"],
  owned: ["Plan", "Coaching", "Hiring", "Budget", "Tools", "Reports", "Projects", "Vendors", "Owner report"],
  still: ["The plan", "The reports", "The tools", "The people I hired", "The written steps"],
};
const BY_FN: Record<string, Choices> = { Sales: SALES, Marketing: MARKETING, RevOps: REVOPS, "Revenue Operations": REVOPS, "Customer Success": CS, Finance: FINANCE, Technology: TECH, Product: PRODUCT, People: PEOPLE, Operations: OPERATIONS, Legal: LEGAL };
export const choicesFor = (fn: string | null | undefined): Choices => BY_FN[String(fn ?? "")] ?? ANY;

/* ---------- clauses into sentences ---------- */

const tidy = (x: string) => String(x ?? "").replace(/\s+/g, " ").trim().replace(/[.;,]+$/, "");
/** Lower case at the start, unless the first word is a name, an acronym or "I". `keep`: names that stay as they are. */
export function lowerStart(x: string, keep: readonly string[] = []): string {
  const t = tidy(x);
  const w = t.split(" ")[0] ?? "";
  if (/^I\b/.test(w) || /[A-Z].*[A-Z]|\d/.test(w)) return t;
  if (keep.some((k) => k && t.toLowerCase().startsWith(k.toLowerCase()))) return t;
  return t.charAt(0).toLowerCase() + t.slice(1);
}
export const upperStart = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
export const joinAnd = (xs: readonly string[]): string => (xs.length < 2 ? xs[0] ?? "" : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** Words that make a clause a sentence of its own: they can't sit in a list. */
const ownSentence = (x: string) => x.length > 70 || /[.!?;]\s/.test(x) || /, /.test(x);
/** "I hired two reps" and "We hired two reps" read "hired two reps" after a name. */
const noSelf = (x: string) => tidy(x).replace(/^(?:i|we)(?:'ve|’ve| have)?\s+/i, "");

/** "When Vera started, deals stalled after the quote and nobody trusted the forecast." `who` is "Vera" or "I". */
export function situationOf(wrong: readonly string[], who: string, keep: readonly string[] = []): string {
  const xs = wrong.map(tidy).filter(Boolean);
  const inList = xs.filter((x) => !ownSentence(x));
  const alone = xs.filter(ownSentence);
  return [inList.length ? `When ${who} started, ${joinAnd(inList.map((x) => lowerStart(x, keep)))}.` : "", ...alone.map((x) => `${upperStart(x)}.`)].filter(Boolean).join(" ");
}
/** "Vera wrote the sales process and hired two reps." In a third person's words, "myself" goes. */
export function builtOf(did: readonly string[], who: string, keep: readonly string[] = []): string {
  const other = who !== "I";
  const xs = did.map(noSelf).filter(Boolean).map((x) => (other ? x.replace(/\s+myself\b/gi, "") : x));
  const inList = xs.filter((x) => !ownSentence(x));
  const alone = xs.filter(ownSentence);
  return [inList.length ? `${who} ${joinAnd(inList.map((x) => lowerStart(x, keep)))}.` : "", ...alone.map((x) => `${who} ${lowerStart(x, keep)}.`)].filter(Boolean).join(" ");
}
/** Someone else's page: "The people I hired" reads "The people Vera hired". */
export const byName = (x: string, first: string) => tidy(x).replace(/\bI hired\b/g, `${first} hired`).replace(/\bmyself\b/gi, "").trim();

/* ---------- numbers ---------- */

/** "18" with "%" reads "18%", "2.0M" with "$" reads "$2.0M", "74" with "Days" stays a number when the label says days. */
export function withUnitOf(v: string, unit: Unit | "" | undefined, label: string): string {
  const t = tidy(v);
  if (!t) return "";
  if (unit === "%") return /%$/.test(t) ? t : `${t}%`;
  if (unit === "$") return /^[$€£]/.test(t) ? t : `$${t}`;
  if (unit && unit !== "Number" && !new RegExp(unit.replace(/s$/, ""), "i").test(`${label} ${t}`)) return `${t} ${unit.toLowerCase()}`;
  return t;
}
/** The unit a written value carries, and the value without it: for the boxes. */
export function unitOf(v: string, label = ""): { v: string; unit: Unit } {
  const t = tidy(v);
  if (/%$/.test(t)) return { v: t.slice(0, -1).trim(), unit: "%" };
  if (/^\$/.test(t)) return { v: t.slice(1).trim(), unit: "$" };
  const m = /^(.*\d\S*)\s+(days?|hours?|weeks?|months?)$/i.exec(t);
  if (m) return { v: m[1], unit: UNITS.find((u) => u.toLowerCase().startsWith(m[2].toLowerCase().replace(/s$/, "")))! };
  const said = /\b(days?|hours?|weeks?|months?) (?:to|of|a|for)\b/i.exec(label);
  return { v: t, unit: said && !/ a month\b/i.test(label) ? UNITS.find((u) => u.toLowerCase().startsWith(said[1].toLowerCase().replace(/s$/, "")))! : "Number" };
}
/**
 * A change with no two ends: "Revenue up 45%", "cut costs by 20%", "win rate +12 points", "doubled revenue". Gives what was
 * measured and the change as words, or null when it holds both ends or no change at all.
 */
export function changeOf(raw: string): { k: string; change: string } | null {
  const t = tidy(raw);
  if (!t || /\bfrom\b.+\bto\b/i.test(t) || /\d\S*\s*(?:->|→|to)\s*\S*\d/i.test(t)) return null;
  const amount = String.raw`(\+?-?[$€£]?\d[\d.,]*\s?(?:%|percent|points?|x|times|[kmb]\b)?)`;
  const word = (d: string) => (/^(?:up|grew|rose|increased?|improved?|raised?|gained|added|climbed|higher|more|\+)/i.test(d) ? "up" : "down");
  let m = new RegExp(`^(.+?)\\s+(?:was |were |is |are |went )?(up|down|grew|rose|increased|improved|climbed|fell|dropped|decreased|shrank)(?:\\s+by)?\\s+${amount}$`, "i").exec(t);
  if (m) return { k: upperStart(tidy(m[1])), change: `${word(m[2])} ${clean(m[3])}` };
  m = new RegExp(`^(grew|raised|increased|improved|cut|reduced|lowered|dropped)\\s+(.+?)\\s+by\\s+${amount}$`, "i").exec(t);
  if (m) return { k: upperStart(tidy(m[2])), change: `${word(m[1])} ${clean(m[3])}` };
  m = new RegExp(`^(.+?)[:\\s]+([+-])\\s?(\\d[\\d.,]*\\s?(?:%|points?|x)?)$`, "i").exec(t);
  if (m) return { k: upperStart(tidy(m[1])), change: `${m[2] === "+" ? "up" : "down"} ${clean(m[3])}` };
  m = /^(.+?)\s+(doubled|tripled)$/i.exec(t) ?? null;
  if (m) return { k: upperStart(tidy(m[1])), change: m[2].toLowerCase() };
  m = /^(doubled|tripled)\s+(.+)$/i.exec(t) ?? null;
  if (m) return { k: upperStart(tidy(m[2])), change: m[1].toLowerCase() };
  return null;
}
const clean = (x: string) => tidy(x).replace(/^\+/, "").replace(/\s*percent$/i, "%").replace(/\s+%$/, "%");
/** "up 45%" as a verb: "went up 45%", "doubled". */
export const changeWords = (c: string) => (/^(up|down)\b/i.test(tidy(c)) ? `went ${lowerStart(c)}` : lowerStart(c));
/** The number inside a written value ("$2.9M" is 2900000), or null. */
export function valueOf(t: string): number | null {
  const m = /(-?\d[\d,]*(?:\.\d+)?)\s*([kmb])?/i.exec(String(t ?? ""));
  if (!m) return null;
  const v = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(v) ? v * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] ?? "").toLowerCase()] ?? 1) : null;
}
