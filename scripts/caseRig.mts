/** Made-up case studies for the suites and pictures of lib/cases (RN_CASES). Every company, person and number here is made up. */
import type { PaperIn } from "../lib/cases/paper";
import type { CaseStudy } from "../lib/cases/types";

export const LOGO = "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#fff"/><path d="M12 44 L32 12 L52 44 Z" fill="#1f5f4a"/><circle cx="32" cy="46" r="8" fill="#f2b64c"/></svg>`).toString("base64");
const base: PaperIn = {
  clientNamed: true, clientName: "Larkfield Energy", clientSite: "larkfield.example", clientLabel: "An energy company", title: "", role: "Fractional VP Sales", start: "2025-03", end: "2025-09",
  industry: "Energy", revenue: "$5M–$20M", size: "51–200", answers: { problem: "", did: "", client: "", why: "" }, outcomes: [], took: "",
};
export const FULL_PAGE: CaseStudy = {
  does: "Solar and storage for schools and town buildings",
  wrong: ["The founder ran every deal", "The forecast was a guess", "New reps took months to sell"],
  did: ["Ran the weekly deal review", "Wrote the sales playbook", "Hired two account executives", "Rebuilt the forecast"],
  nums: [
    { k: "Win rate", before: "18%", after: "31%", src: { kind: "crm" } },
    { k: "Average deal size", before: "$42K", after: "$61K", src: { kind: "crm" } },
    { k: "Days to close", before: "94", after: "58", src: { kind: "crm" } },
  ],
  chart: { kind: "year", label: "New-client revenue", points: [{ l: "2022", t: "$1.1M", v: 1.1 }, { l: "2023", t: "$1.3M", v: 1.3 }, { l: "2024", t: "$1.4M", v: 1.4 }, { l: "2025", t: "$2.6M", v: 2.6 }], src: { kind: "books" } },
  owned: [{ name: "Deal review", detail: "Every Tuesday with the whole sales team" }, { name: "Sales playbook", detail: "Discovery, pricing and handover in one place" }, { name: "Hiring", detail: "Two account executives, both still there" }, { name: "Forecast", detail: "One number a week for the board" }, { name: "Pricing", detail: "" }],
  steps: [{ date: "2025-03", what: "Listened to 20 calls and met every customer over $100K" }, { date: "2025-05", what: "Moved the team to one playbook" }, { date: "2025-07", what: "Two account executives started" }, { date: "2025-09", what: "Handed the deal review to the new sales lead" }],
  quote2: { text: "The board trusts our forecast now.", by: "Renee Oduya", title: "CFO" },
  still: ["The Tuesday deal review", "The sales playbook", "The weekly forecast"],
  brand: { domain: "larkfield.example", c: "#1f5f4a", a: "#f2d08a", logo: LOGO, at: "2026-01-01T00:00:00.000Z" },
  asked: true,
};
export const made = (page: Partial<CaseStudy> = {}, more: Partial<PaperIn> = {}): PaperIn => ({ ...base, quote: { text: "Vera gave us a sales team that runs without me.", by: "Marcus Bell", title: "CEO", where: "" }, ...more, page: { ...FULL_PAGE, ...page } });
export const ME = { name: "Vera Tran", email: "vera@example.com" };
/** Every shape a page can take: the drawing must hold for all of them. */
export const SHAPES: Record<string, PaperIn> = {
  full: made(),
  hidden: made({}, { clientNamed: false }),
  light: made({ look: "light" }),
  classic: made({ look: "classic" }),
  one: made({ nums: [FULL_PAGE.nums![0]], chart: undefined, owned: undefined, steps: undefined, quote2: undefined, still: undefined }),
  two: made({ nums: FULL_PAGE.nums!.slice(0, 2), chart: undefined, owned: undefined, steps: undefined, quote2: undefined, still: undefined }),
  none: made({ nums: undefined, chart: undefined, now: "The team sells without the founder", owned: undefined, steps: undefined, quote2: undefined, still: undefined }, { quote: undefined }),
  share: made({ chart: { kind: "share", label: "Who closed the deals", keys: ["The founder", "The team"], points: [{ l: "Before", t: "90%", v: 90 }, { l: "After", t: "25%", v: 25 }], src: { kind: "crm" } } }),
  months: made({ chart: { kind: "month", label: "Demos booked", points: Array.from({ length: 12 }, (_, i) => ({ l: `2025-${String(i + 1).padStart(2, "0")}`, t: String(9 + i * 3), v: 9 + i * 3 })), src: { kind: "report" } } }),
  long: made(
    {
      does: "Commercial solar, storage and demand response programs for school districts, town buildings and public hospitals in nine states",
      nums: [{ k: "Average time from the first meeting to a signed contract", before: "$1,240,000", after: "$12,880,000", src: { kind: "estimate" } }, { k: "Win rate on competitive deals over $100K", before: "", after: "", change: "up 45%", src: { kind: "crm" } }, { k: "Days to close", before: "", after: "58", noBefore: true, src: { kind: "crm" } }],
      owned: Array.from({ length: 8 }, (_, i) => ({ name: `Regional partner program ${i + 1}`, detail: "Named owners, a shared plan and one review with every partner each month" })),
      steps: Array.from({ length: 8 }, (_, i) => ({ date: `2025-0${i + 1}`, what: "Moved every open deal, contract and renewal into one shared place the team reads daily" })),
      still: ["The Tuesday deal review with everyone", "The sales playbook for new hires", "The weekly forecast for the board", "The partner program review", "The renewal calendar"],
    },
    { clientName: "Larkfield Energy and Municipal Storage Partners", role: "Fractional Chief Revenue Officer and Head of Partnerships", quote: { text: "Vera sat in on our calls for the first two weeks, found the three places deals were stuck, and gave every person on the team one clear thing to do each week, so by the summer nobody was waiting for me to approve a price or join a call.", by: "Marcus Bell", title: "Chief Executive Officer and Co-founder", where: "" } },
  ),
};

/** Cases made before the two-page look, as they are saved: no page, the client hidden or named, their words in one field. */
const oldCase = (id: string, more: Record<string, unknown>) => ({
  id, status: "ready", clientNamed: true, clientName: "Larkfield Energy", clientLabel: "An energy company", title: "", role: "Fractional VP Sales", fn: "Sales", start: "2025-03", end: "2025-09", hours: "", size: "51–200",
  revenue: "$5M–$20M", motion: "", industry: "Energy", soldTo: "", problems: [], workType: [], outcomes: [], workedWith: [], text: "", textBy: "rules", showOnCard: false, usedIn: [], createdAt: "2026-06-01T10:00:00.000Z", updatedAt: "2026-06-01T10:00:00.000Z",
  ...more, answers: { problem: "The founder ran every deal and nobody trusted the forecast.", did: "Wrote the sales process. Hired two account executives and trained them. Ran the Tuesday deal review for a year.", client: "", why: "", numbers: "", ...((more.answers as object) ?? {}) },
});
const said = { text: "Vera gave us a sales team that runs without me.", by: "Marcus Bell", title: "CEO", where: "" };
export const LABELS = ["Weekly L10. Run on the EOS format every Monday.", "Coaching. One-to-ones with every rep each week.", "Forecast. One number the board reads.", "Deal review. Every open deal over $50K on Tuesdays.", "Playbook. One place for pricing and objections.", "Hiring. Two account executives, both still there.", "Handover. The new sales lead runs it now.", "Reporting. A one-page scorecard for the board."];
export const OLD_CASES = [
  oldCase("ec_one0000000000001", { clientNamed: false, title: "Quarterly sales value up", role: "Placed the Fractional Sales Director (seat held by Dana Whitfield)", quote: said, outcomes: [{ k: "Quarterly sales value up 33.5%", before: "Q1", after: "Q3 2026" }], answers: { did: LABELS.join(" "), numbers: "Quarterly sales value up 33.5% from Q1 to Q3 2026" } }),
  oldCase("ec_dated00000000002", { clientName: "Coppervale Health", industry: "Health Care", title: "A sales team with a plan", quote: said, outcomes: [{ k: "2022 closed won", before: "$8.28M in late June", after: "$11.93M by Nov 28, 2022" }, { k: "Pipeline", before: "$12.1M in May", after: "a $34.0M peak in late August" }], answers: { numbers: "2022 closed won went from $8.28M in late June to $11.93M by Nov 28, 2022" } }),
  oldCase("ec_none00000000003", { clientName: "Dunmere Freight", industry: "Logistics", title: "Fractional VP Sales at a logistics company", quote: said }),
  oldCase("ec_blank0000000004", { clientName: "Juniper Field", industry: "SaaS", title: "Win rate up", quote: said, outcomes: [{ k: "Win rate", before: "12%", after: "31%" }], answers: { did: "Wrote the sales process. [add your own part] Ran the Tuesday deal review." } }),
  oldCase("ec_long00000000005", { clientName: "Larkfield Energy", title: "Win rate up", quote: said, outcomes: [{ k: "Win rate", before: "12%", after: "31%" }], answers: { problem: "The founder ran every deal from the first call to the signature, and the team waited on them for each price. ".repeat(8).trim(), did: "Moved every open deal, contract and renewal into one shared place that the whole team reads every day before the first call. ".repeat(8).trim() } }),
  oldCase("ec_quiet0000000006", { clientName: "Alderbrook Labs", industry: "SaaS", title: "Bookings up", outcomes: [{ k: "Monthly bookings", before: "$40K", after: "$95K" }] }),
];
