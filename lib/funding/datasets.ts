/**
 * SEC's Form D data sets (DERA, free): one zip a quarter of every Form D and D/A filed, as TSV
 * tables. The history backfill (lib/funding/backfill.ts) reads them, so Merlin knows each
 * company's raises of the last three years, not only those filed since the daily run began.
 *
 *   https://www.sec.gov/data-research/sec-markets-data/form-d-data-sets   (the listing: each quarter's zip)
 *   .../form-d-data-sets/2026q3_d.zip   FORMDSUBMISSION.tsv, ISSUERS.tsv, OFFERING.tsv, and others
 *
 * Only three tables are ever opened: FORMDSUBMISSION (accession, file number, filing date, form),
 * ISSUERS (the issuer's name, city, state or country, previous names, entity type) and OFFERING
 * (industry group, amendment and previous accession, first sale, security types, fund and merger
 * flags, the amounts). The zip also holds RELATEDPERSONS and SIGNATURES, which name people: they
 * are never inflated, let alone read. Pure: no Node import but zlib, no network (the backfill fetches).
 */
import { inflateRawSync } from "node:zlib";
import type { FormD } from "./sec";

/* ---------- where the zips are ---------- */

/** The page that lists each quarter's zip. Its links move between folders, so the backfill reads them from here. */
export const DATASETS_PAGE = "https://www.sec.gov/data-research/sec-markets-data/form-d-data-sets";
/** "2025q1" as SEC names its zip when the page can't be read (the older folder). */
export const datasetUrl = (q: string) => `https://www.sec.gov/files/structureddata/data/form-d-data-sets/${q}_d.zip`;

/** The quarters the listing page links to ("2026q3" -> its absolute URL). */
export function parseDatasetListing(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of String(html ?? "").matchAll(/href="([^"]*?\/(\d{4}q[1-4])_d\.zip)"/gi)) {
    const href = m[1].startsWith("http") ? m[1] : `https://www.sec.gov${m[1].startsWith("/") ? "" : "/"}${m[1]}`;
    if (/^https:\/\/www\.sec\.gov\//.test(href) && !out.has(m[2].toLowerCase())) out.set(m[2].toLowerCase(), href);
  }
  return out;
}

/** "2026q3" for a day. */
export const quarterOf = (day: string) => `${day.slice(0, 4)}q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1}`;
/** The first and last day of a quarter ("2026q3" -> 2026-07-01, 2026-09-30). */
export function quarterDays(q: string): { from: string; to: string } {
  const y = Number(q.slice(0, 4));
  const n = Number(q.slice(5));
  const from = `${y}-${String((n - 1) * 3 + 1).padStart(2, "0")}-01`;
  const to = new Date(Date.UTC(y, n * 3, 0)).toISOString().slice(0, 10);
  return { from, to };
}
/** The quarters from the one holding `fromDay` through the one holding `toDay`, oldest first. */
export function quartersBetween(fromDay: string, toDay: string): string[] {
  const out: string[] = [];
  let y = Number(fromDay.slice(0, 4));
  let n = Math.floor((Number(fromDay.slice(5, 7)) - 1) / 3) + 1;
  const end = quarterOf(toDay);
  for (let i = 0; i < 80; i++) {
    const q = `${y}q${n}`;
    out.push(q);
    if (q === end) break;
    n++;
    if (n > 4) (n = 1), y++;
  }
  return out;
}

/* ---------- the zip ---------- */

/**
 * The files of a zip whose names `want` accepts, inflated. Reads the central directory at the end
 * (no streaming, no dependency): stored and deflated entries, no Zip64 (SEC's are a few MB). A
 * file `want` refuses is never inflated. Throws on a file that isn't a zip.
 */
export function unzipSome(buf: Buffer, want: (name: string) => boolean): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  // The end of central directory record: signature 0x06054b50, within the last 64 KB + 22 bytes.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--)
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error("not a zip");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("bad zip directory");
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (!want(name)) continue;
    if (csize === 0xffffffff || local === 0xffffffff) throw new Error("zip64 is not read");
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error("bad zip entry");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + csize);
    if (method === 0) out.set(name, Buffer.from(data));
    else if (method === 8) out.set(name, inflateRawSync(data));
    else throw new Error(`zip method ${method} is not read`);
  }
  return out;
}

/** The three tables the backfill reads, by their base name. RELATEDPERSONS and SIGNATURES never match. */
export const DATASET_TABLES = ["FORMDSUBMISSION", "ISSUERS", "OFFERING"] as const;
const tableName = (path: string) => (path.split("/").pop() ?? "").replace(/\.tsv$/i, "").toUpperCase();
export const wantTable = (path: string) => (DATASET_TABLES as readonly string[]).includes(tableName(path));

/* ---------- the tables ---------- */

/** A TSV table as rows of the named columns only (any other column is never read). */
export function readTsv(text: string, cols: readonly string[]): Record<string, string>[] {
  const lines = String(text ?? "").split(/\r?\n/);
  const head = (lines.shift() ?? "").split("\t").map((h) => h.trim().toUpperCase());
  const at = cols.map((c) => head.indexOf(c));
  const out: Record<string, string>[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const f = line.split("\t");
    const row: Record<string, string> = {};
    cols.forEach((c, i) => (row[c] = at[i] >= 0 ? (f[at[i]] ?? "").trim() : ""));
    out.push(row);
  }
  return out;
}

const SUB_COLS = ["ACCESSIONNUMBER", "FILE_NUM", "FILING_DATE", "SUBMISSIONTYPE", "TESTORLIVE"] as const;
const ISSUER_COLS = [
  "ACCESSIONNUMBER", "IS_PRIMARYISSUER_FLAG", "CIK", "ENTITYNAME", "CITY", "STATEORCOUNTRY", "STATEORCOUNTRYDESCRIPTION", "ENTITYTYPE",
  "ISSUER_PREVIOUSNAME_1", "ISSUER_PREVIOUSNAME_2", "ISSUER_PREVIOUSNAME_3", "EDGAR_PREVIOUSNAME_1", "EDGAR_PREVIOUSNAME_2", "EDGAR_PREVIOUSNAME_3",
] as const;
const OFFER_COLS = [
  "ACCESSIONNUMBER", "INDUSTRYGROUPTYPE", "INVESTMENTFUNDTYPE", "ISAMENDMENT", "PREVIOUSACCESSIONNUMBER", "SALE_DATE", "YETTOOCCUR",
  "ISEQUITYTYPE", "ISDEBTTYPE", "ISOPTIONTOACQUIRETYPE", "ISSECURITYTOBEACQUIREDTYPE", "ISPOOLEDINVESTMENTFUNDTYPE", "ISOTHERTYPE", "DESCRIPTIONOFOTHERTYPE",
  "ISBUSINESSCOMBINATIONTRANS", "TOTALOFFERINGAMOUNT", "TOTALAMOUNTSOLD",
] as const;

/** One Form D or D/A from a data set: the issuer and the offering, never a person. */
export interface DataFiling extends FormD {
  accession: string;
  /** "021-512345": an issuer's offerings and their amendments share it. Empty when SEC gives none. */
  fileNum: string;
  cik: string;
  /** YYYY-MM-DD */
  filed: string;
  form: "D" | "D/A";
  city: string | null;
  /** The issuer's earlier names as the filing gives them (and EDGAR's). */
  previousNames: string[];
  entityType: string | null;
  previousAccession: string | null;
}

const MONTHS: Record<string, string> = { JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06", JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12" };
/** "30-SEP-2026" or "2026-09-30" as YYYY-MM-DD, else "". */
export function dataDay(raw: string): string {
  const s = String(raw ?? "").trim();
  const a = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (a && MONTHS[a[2].toUpperCase()]) return `${a[3]}-${MONTHS[a[2].toUpperCase()]}-${a[1].padStart(2, "0")}`;
  const b = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return b ? `${b[1]}-${b[2]}-${b[3]}` : "";
}
const yes = (v: string) => /^(?:true|y|yes|1)$/i.test(v);
const usd = (v: string): number | null => {
  const n = Number(String(v ?? "").replace(/[$,\s]/g, ""));
  return /\d/.test(v ?? "") && Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * A quarter's filings from its three tables (live filings only, the primary issuer of each). A
 * filing missing from OFFERING or ISSUERS is left out. Never throws.
 */
export function parseDataset(tables: { submissions: string; issuers: string; offerings: string }): DataFiling[] {
  const issuers = new Map<string, Record<string, string>>();
  for (const r of readTsv(tables.issuers, ISSUER_COLS)) if (yes(r.IS_PRIMARYISSUER_FLAG) && !issuers.has(r.ACCESSIONNUMBER)) issuers.set(r.ACCESSIONNUMBER, r);
  const offers = new Map<string, Record<string, string>>();
  for (const r of readTsv(tables.offerings, OFFER_COLS)) if (!offers.has(r.ACCESSIONNUMBER)) offers.set(r.ACCESSIONNUMBER, r);
  const out: DataFiling[] = [];
  for (const s of readTsv(tables.submissions, SUB_COLS)) {
    if (s.TESTORLIVE && !/^live$/i.test(s.TESTORLIVE)) continue;
    const form = s.SUBMISSIONTYPE === "D" || s.SUBMISSIONTYPE === "D/A" ? s.SUBMISSIONTYPE : null;
    const i = issuers.get(s.ACCESSIONNUMBER);
    const o = offers.get(s.ACCESSIONNUMBER);
    const filed = dataDay(s.FILING_DATE);
    if (!form || !i || !o || !filed || !i.ENTITYNAME) continue;
    const other = yes(o.ISOTHERTYPE) ? o.DESCRIPTIONOFOTHERTYPE || "other" : null;
    const types = { equity: yes(o.ISEQUITYTYPE), debt: yes(o.ISDEBTTYPE), option: yes(o.ISOPTIONTOACQUIRETYPE), acquired: yes(o.ISSECURITYTOBEACQUIREDTYPE), fund: yes(o.ISPOOLEDINVESTMENTFUNDTYPE), other };
    const sale = dataDay(o.SALE_DATE);
    const prev = [i.ISSUER_PREVIOUSNAME_1, i.ISSUER_PREVIOUSNAME_2, i.ISSUER_PREVIOUSNAME_3, i.EDGAR_PREVIOUSNAME_1, i.EDGAR_PREVIOUSNAME_2, i.EDGAR_PREVIOUSNAME_3]
      .map((x) => (x ?? "").trim())
      .filter((x) => x && !/^(?:none|n\/a|-)$/i.test(x));
    out.push({
      accession: s.ACCESSIONNUMBER,
      fileNum: s.FILE_NUM.trim(),
      cik: i.CIK.replace(/^0+(?=\d)/, ""),
      filed,
      form,
      name: i.ENTITYNAME,
      city: i.CITY || null,
      stateCode: i.STATEORCOUNTRY || null,
      stateName: i.STATEORCOUNTRYDESCRIPTION || null,
      previousNames: [...new Set(prev)],
      entityType: i.ENTITYTYPE || null,
      industry: o.INDUSTRYGROUPTYPE || null,
      amendment: form === "D/A" || yes(o.ISAMENDMENT),
      previousAccession: o.PREVIOUSACCESSIONNUMBER || null,
      firstSale: sale && !yes(o.YETTOOCCUR) ? sale : null,
      offered: usd(o.TOTALOFFERINGAMOUNT),
      sold: usd(o.TOTALAMOUNTSOLD),
      types,
      isFund: types.fund || /pooled investment fund/i.test(o.INDUSTRYGROUPTYPE ?? "") || !!o.INVESTMENTFUNDTYPE,
      combination: yes(o.ISBUSINESSCOMBINATIONTRANS),
    });
  }
  return out;
}

/** A quarter's zip read into its filings: only the three tables are inflated. */
export function readDatasetZip(buf: Buffer): DataFiling[] {
  const files = unzipSome(buf, wantTable);
  const get = (t: string) => {
    for (const [k, v] of files) if (tableName(k) === t) return v.toString("utf8");
    return "";
  };
  return parseDataset({ submissions: get("FORMDSUBMISSION"), issuers: get("ISSUERS"), offerings: get("OFFERING") });
}
