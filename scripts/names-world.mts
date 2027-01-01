/**
 * A made-up list with rows that are no company, for scripts/test-names-aside.mts: at scale 1 it has 26,000 companies, 2,100
 * of them wrong (1,000 name no company, 1,100 carry a page's words), as a count of the real list found on Dec 25, 2026.
 * Every name is made of invented syllables. `want` is what the pass must find, counted while the list is made.
 */
import { dice } from "./dice.mjs";

const A = ["Ald", "Brin", "Cov", "Dren", "Elv", "Fosk", "Grel", "Harb", "Isk", "Jorv", "Kelm", "Lund", "Morv", "Nesk", "Orm", "Pell", "Quor", "Rusk", "Selv", "Tarn", "Ulv", "Vosk", "Wend", "Yarl", "Zelm"];
const B = ["amer", "bick", "coth", "dure", "eston", "fell", "garth", "holm", "ingby", "kirk", "lowe", "mere", "nock", "oake", "pike", "quist", "ridge", "stow", "thwaite", "umber", "vale", "wick", "yard", "zand", "alder", "borne"];
const KIND = ["Foods", "Labs", "Rail", "Pumps", "Kites", "Toys", "Tea", "Optics", "Valves", "Dental", "Textiles", "Ferries", "Clocks", "Cider", "Boats", "Tiles", "Ceramics", "Orchards", "Paper", "Bikes", "Lamps", "Looms", "Maps", "Mills", "Nets", "Ovens", "Pens", "Quilts", "Ropes", "Sails", "Tools", "Wool", "Yarn", "Bricks", "Bells", "Drums", "Flutes", "Gears", "Hinges", "Kilns", "Locks", "Mirrors"];
const word = (i: number) => A[i % A.length] + B[Math.floor(i / A.length) % B.length];
/** The i-th made-up company. No two are the same. */
export const madeName = (i: number) => `${word(i)} ${KIND[Math.floor(i / (A.length * B.length)) % KIND.length]}`;
const host = (name: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "")}.example`;
const SAYS = ["Software for dental clinics", "Robots that pick soft fruit", "Payroll for seasonal crews", "Harbour signage software", "Cloud cost management", "Timetables for small ferries"];
const PEOPLE = ["Jo Roe", "Kim Poe", "Lee Noe", "Pat Moe"];

export interface Want { sale: number; round: number; label: number; line: number; ticker: number; words: number; copy: number; standin: number; byOthers: number }
export interface NamesWorld {
  seed: { builtAt: string; members: { id: string; name: string; email: string; title: string; token: string }[]; companies: { id: string; fields: Record<string, string> }[]; engagements: { id: string; companyId: string; verified: boolean; fields: Record<string, string> }[]; contacts: never[] };
  /** The state file, as a start reads it. */
  state: Record<string, unknown>;
  want: Want;
  /** Ids by what they are, for the checks. */
  at: { sale: string[]; round: string[]; label: string[]; ticker: string[]; line: string[]; unread: string[]; words: string[]; copy: string[]; plain: string[]; others: string[]; standin: string[] };
  /** The clean name each row with a page's words must show by. */
  clean: Record<string, string>;
}

export function namesWorld(scale = 1): NamesWorld {
  const rnd = dice(20261225);
  const n = (x: number) => Math.max(1, Math.round(x * scale));
  const size = { seed: n(12_000), scan: n(5_500), good: n(6_400), sale: n(300), round: n(250), label: n(150), ticker: n(50), line: n(250), words: n(1_100) - n(120), copy: n(120) };
  const at: NamesWorld["at"] = { sale: [], round: [], label: [], ticker: [], line: [], unread: [], words: [], copy: [], plain: [], others: [], standin: [] };
  const clean: Record<string, string> = {};
  let i = 0;
  const next = () => madeName(i++);
  const days = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

  const members = [
    { id: "mem_free", name: "Vera Tran", email: "vera@example.com", title: "Fractional CMO", token: "tok-names-free-0001" },
    { id: "mem_trial", name: "Marcus Bell", email: "marcus@example.com", title: "Fractional CFO", token: "tok-names-trial-0001" },
    { id: "mem_pro", name: "Renee Oduya", email: "renee@example.com", title: "Fractional COO", token: "tok-names-pro-0001" },
    { id: "mem_admin", name: "Dana Whitfield", email: "dana@example.com", title: "Fractional CTO", token: "tok-names-admin-0001" },
  ];

  /* ---------- what an import gave: companies with a seat each ---------- */
  const companies: NamesWorld["seed"]["companies"] = [];
  const engagements: NamesWorld["seed"]["engagements"] = [];
  const seedNames: string[] = [];
  for (let k = 0; k < size.seed; k++) {
    const name = next();
    seedNames.push(name);
    companies.push({ id: `c_seed${k}x0001`, fields: { name, ...(k % 3 ? { website: host(name) } : {}), ...(k % 2 ? { industry: "SaaS", employees: "51–200" } : {}) } });
    engagements.push({ id: `e_seed${k}x0001`, companyId: `c_seed${k}x0001`, verified: false, fields: { source: "Seat scan", role: "Fractional CMO", function: "Marketing", type: "Fractional", status: "Active", start: "2026-02" } });
  }
  // Companies an import could not name: each with the seat filed under it.
  for (const [k, name] of ["Under NDA", "Mon propre compte", "NDA (fintech)", "Travailleur autonome"].entries()) {
    const id = `c_nobody${k}x0001`;
    companies.push({ id, fields: { name } });
    engagements.push({ id: `e_nobody${k}x0001`, companyId: id, verified: false, fields: { source: "Seat scan", role: "Fractional CFO", function: "Finance", type: "Fractional", status: "Active", start: "2026-03" } });
    at.standin.push(id);
  }

  /* ---------- what the scan and the portfolio reader added ---------- */
  const rows: { id: string; name: string; by: string; at: string }[] = [];
  const values: Record<string, unknown> = {};
  const holdings: { companyId: string; name: string; site?: string; firstSeen: string; source: { kind: "portfolio"; url: string }; base: true; scrap?: { kind: string; at: string } }[] = [];
  let r = 0;
  const row = (name: string, by: string) => {
    const id = `c_row${r++}x0001`;
    rows.push({ id, name, by, at: days(20) });
    return id;
  };
  const site = (id: string, name: string, by = "portfolio") => void (values[`${id}.website`] = { value: host(name), by, at: days(20), status: "live" });
  const holding = (id: string, name: string, scrap?: string) => void holdings.push({ companyId: id, name, firstSeen: days(20), source: { kind: "portfolio", url: "https://example.com/portfolio" }, base: true, ...(scrap ? { scrap: { kind: scrap, at: days(1) } } : {}) });
  const scanNames: string[] = [];
  for (let k = 0; k < size.scan; k++) {
    const name = next();
    scanNames.push(name);
    const id = row(name, "scan");
    if (k % 2) site(id, name, "scan");
    if (k % 3) values[`${id}.industry`] = { value: "SaaS", by: "scan", at: days(20), status: "live" };
  }
  // A page's words from anyone but the portfolio reader: counted, and left where they are.
  for (const name of ["Series B, 2015", "Acquired by Grelgarth Holdings"].slice(0, 2)) at.others.push(row(name, "scan"));

  const bad: [keyof NamesWorld["at"], string, string?][] = [];
  for (let k = 0; k < size.sale; k++) bad.push(["sale", k % 5 ? `Acquired by ${word(k)} Holdings` : `${word(k)} ${word(k)} ${word(k)} ACQ. BY ${word(k + 7).toUpperCase()}`]);
  for (let k = 0; k < size.round; k++) bad.push(["round", `${["Series A", "Series B", "Series C", "Series D", "Series E", "Series F", "Series G", "Series H", "Seed", "Growth"][k % 10]}, ${1999 + Math.floor(k / 10)}`]);
  for (let k = 0; k < size.label; k++) bad.push(["label", k % 2 ? `Website Investors ${PEOPLE[k % 4]} ${word(k)}` : `DESCRIPTION ${SAYS[k % 6]} in ${word(k)} Company page`]);
  for (let k = 0; k < size.ticker; k++) bad.push(["ticker", `${["NYSE", "NASDAQ", "IPO"][k % 3]}: ${word(k).toUpperCase().slice(0, 5)}${"ABCDEFGHIJ"[k % 10]}${"KLMNOPQRST"[Math.floor(k / 10) % 10]}`]);
  // What a firm does: only the reader's next read of the page can tell, and it leaves its mark on the holding.
  for (let k = 0; k < size.line; k++) bad.push(["line", `${SAYS[k % 6]} in ${word(k)}`, "line"]);
  for (let k = 0; k < Math.max(1, Math.round(size.line / 5)); k++) bad.push(["unread", `${SAYS[k % 6]} near ${word(k)}`]);
  for (let k = 0; k < size.words; k++) {
    const name = next();
    const said = [`View ${name} company page`, `${name} Image Thumbnail`, `of ${name} with blue text`, `${name} * Website`, `${name} ${name} 2024`, `${name} (ACQUIRED)`, `${name} was acquired by ${word(k)} Holdings`, `${name}, formerly ${word(k + 3)}`][k % 8];
    clean[said] = name;
    bad.push(["words", said]);
  }
  // The same company on file already: by its name, or by its website.
  for (let k = 0; k < size.copy; k++) {
    const twin = k % 2 ? seedNames[k] : scanNames[k];
    bad.push(["copy", `View ${twin} company page`]);
  }
  for (let k = 0; k < size.good; k++) bad.push(["plain", next()]);
  // In no order, as a page a day adds them.
  for (let k = bad.length - 1; k > 0; k--) {
    const j = Math.floor(rnd() * (k + 1));
    [bad[k], bad[j]] = [bad[j], bad[k]];
  }
  const shown: Record<string, string> = {};
  for (const [kind, name, scrap] of bad) {
    const id = row(name, "portfolio");
    at[kind].push(id);
    if (clean[name]) shown[id] = clean[name];
    // Every other company has its website, as the reader takes it from the card.
    if (kind === "plain" ? id.charCodeAt(5) % 2 : kind === "words" && at.words.length % 2) site(id, clean[name] ?? name);
    holding(id, name, scrap);
  }

  /* ---------- the firms whose pages they came from ---------- */
  const firms: Record<string, unknown> = {};
  const per = 42;
  for (let k = 0; k * per < holdings.length; k++) {
    const id = `inv_firm${k}x0001`;
    firms[id] = { id, name: `${word(k)} Capital`, website: `${word(k).toLowerCase()}capital.example`, by: "seed", at: days(30), companies: holdings.slice(k * per, (k + 1) * per), lastRead: { at: days(1), ok: true, v: 2 }, readBy: 2 };
  }
  const want: Want = { sale: size.sale, round: size.round, label: size.label, line: size.line, ticker: size.ticker, words: size.words, copy: size.copy, standin: at.standin.length, byOthers: at.others.length };
  return {
    seed: { builtAt: "2026-10-01T00:00:00.000Z", members, companies, engagements, contacts: [] },
    state: { companies: rows, values, investors: { firms } },
    want, at, clean: shown,
  };
}
