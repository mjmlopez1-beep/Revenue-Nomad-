/**
 * A member's own public Revenue Nomad profile page, read as plain facts: their jobs and the reviews of them. Pure: the page's
 * HTML goes in, only the fields named here come out.
 *
 * The page carries its data in pieces inside its scripts, and that data can hold more than the page shows, a reviewer's email
 * address among it. So nothing is copied whole: each field below is picked by name, and any words with an address, a phone
 * number or a link in them are dropped. A page that no longer reads this way gives no blocks, never a guess.
 */
import { parseOwn } from "../ownKeys";

export interface PageReview {
  /** The request the review answered: how it is joined to its job, never by a name. */
  request: string;
  name: string;
  title: string;
  /** YYYY-MM-DD, as stored. */
  on: string;
  again: boolean;
  stars: number | null;
  /** The reviewer's own words, a note each. */
  words: string[];
}
export interface PageJob {
  id: string;
  company: string;
  site: string;
  role: string;
  industry: string;
  revenue: string;
  start: string | null;
  end: string | null;
  current: boolean;
  before: string;
  did: string;
  results: string;
  tags: string[];
  request: string | null;
  requestedOn: string;
}
/** One list of jobs with its reviews. A page can hold several (another person's card among them): the caller picks the member's. */
export interface PageBlock {
  jobs: PageJob[];
  reviews: PageReview[];
  /** Whose jobs these are, as the page's data says beside them. Null when it names nobody. */
  owner: PageOwner | null;
  /** Jobs whose company the profile hides: counted, never read. */
  hidden: number;
}
export interface PageOwner {
  name: string;
  /** Its ids, its short name in an address, and the last part of its own address: what a link to it ends in. */
  ends: string[];
  /** Revenue Nomad's word for what they do ("revenue_operations"). */
  category: string;
}

type Obj = Record<string, unknown>;
const ROWS_MOST = 20_000;
const NODES_MOST = 400_000;
const JOBS = 60;
const MARK = "self.__next_f.push([1,";

/** A web address with nothing in front of it: "larkfield.example/renee", "linkedin.com/in/renee", "larkfield.io". Not "3.5x", "e.g." or "Node.js". */
const BARE = /(?<![\p{L}\p{N}.])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,24}\/[^\s]|(?:com|net|org|io|co|ai|app|dev|me|us|uk|ca|eu|de|fr|biz|info|xyz|link|page|site|online|tech|cloud|agency|consulting|example)(?![\p{L}\p{N}-]|\.[\p{L}\p{N}]))/iu;
/** Words with a way to reach someone in them: an address, a link, a phone number (up to three marks between digits). */
export const reaches = (t: string): boolean => /[^\s@]+@[^\s@]+/.test(t) || /https?:\/\/|www\./i.test(t) || BARE.test(t) || /(?:\+?\d[\s().-]{0,3}){9,}\d/.test(t);

/** The data pieces in the page's scripts, joined. Scanned by hand: a pattern over a page this long can run out of stack. */
function pieces(html: string): string {
  const out: string[] = [];
  for (let at = html.indexOf(MARK); at >= 0; at = html.indexOf(MARK, at)) {
    let i = at + MARK.length;
    at = i;
    if (html[i] !== '"') continue;
    const from = i++;
    while (i < html.length && html[i] !== '"') i += html[i] === "\\" ? 2 : 1;
    if (i >= html.length) break;
    try {
      const t: unknown = parseOwn(html.slice(from, i + 1));
      if (typeof t === "string") out.push(t);
    } catch {
      /* not one of the page's pieces */
    }
    at = i;
  }
  return out.join("");
}

/** The pieces as rows: "<id>:<json>\n", or "<id>:T<bytes>,<text>" for a long text. */
function rowsOf(text: string): Map<string, { text?: string; raw?: string; val?: unknown; read?: boolean }> {
  const buf = Buffer.from(text, "utf8");
  const rows = new Map<string, { text?: string; raw?: string; val?: unknown; read?: boolean }>();
  let p = 0;
  while (p < buf.length && rows.size < ROWS_MOST) {
    const c = buf.indexOf(58, p);
    if (c < 0) break;
    const id = c - p <= 12 ? buf.toString("utf8", p, c) : "";
    if (!/^[0-9a-f]+$/.test(id)) {
      const n = buf.indexOf(10, p);
      if (n < 0) break;
      p = n + 1;
      continue;
    }
    if (buf[c + 1] === 84) {
      const k = buf.indexOf(44, c);
      const len = k < 0 ? NaN : Number.parseInt(buf.toString("utf8", c + 2, k), 16);
      if (!Number.isFinite(len) || len < 0) break;
      rows.set(id, { text: buf.toString("utf8", k + 1, k + 1 + len) });
      p = k + 1 + len;
      continue;
    }
    const n = buf.indexOf(10, c);
    const end = n < 0 ? buf.length : n;
    rows.set(id, { raw: buf.toString("utf8", c + 1, end) });
    p = end + 1;
  }
  return rows;
}

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Every list of jobs with reviews on the page, or [] when it doesn't read as one. */
export function readRnPage(html: string): PageBlock[] {
  const rows = rowsOf(pieces(html));
  const val = (id: string): unknown => {
    const r = rows.get(id);
    if (!r) return undefined;
    if (r.text !== undefined) return r.text;
    if (!r.read) {
      r.read = true;
      try {
        r.val = parseOwn(r.raw ?? "");
      } catch {
        r.val = undefined;
      }
    }
    return r.val;
  };
  /** "$1f:props:job" points at another row: followed a few steps, then given up on. */
  const at = (v: unknown, deep = 0): unknown => {
    if (typeof v !== "string" || v[0] !== "$") return v;
    if (v.startsWith("$$")) return v.slice(1);
    if (/^\$D\d{4}-/.test(v)) return v.slice(2);
    const m = /^\$([0-9a-f]+)((?::[^:]+)*)$/.exec(v);
    if (!m) return undefined;
    if (deep > 8) return undefined;
    let x = val(m[1]);
    for (const k of m[2].split(":").filter(Boolean)) {
      x = at(x, deep + 1);
      if (Array.isArray(x)) x = k === "props" ? x[3] : /^\d+$/.test(k) ? x[Number(k)] : undefined;
      else x = isObj(x) && Object.hasOwn(x, k) ? x[k] : undefined;
    }
    return at(x, deep + 1);
  };
  const get = (o: Obj, k: string): unknown => (Object.hasOwn(o, k) ? at(o[k]) : undefined);
  const str = (v: unknown, max: number): string => {
    const x = at(v);
    if (typeof x !== "string") return "";
    // eslint-disable-next-line no-control-regex
    return x.replace(/\r/g, "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max);
  };
  /** A short label (a name, a title): one line, and nothing at all when it holds an address. */
  const label = (v: unknown, max = 120): string => {
    const t = str(v, max * 2).replace(/\s+/g, " ").trim();
    return t && !reaches(t) ? t.slice(0, max) : "";
  };
  const day = (v: unknown) => /^\d{4}-\d{2}-\d{2}/.exec(str(v, 40))?.[0] ?? "";
  const month = (v: unknown) => /^\d{4}-(?:0[1-9]|1[0-2])/.exec(str(v, 40))?.[0] ?? null;
  const id = (v: unknown) => {
    const x = at(v);
    return typeof x === "string" && /^[\w-]{1,80}$/.test(x) ? x : typeof x === "number" ? String(x) : "";
  };

  const jobOf = (e: Obj): PageJob | null => {
    // A client the profile hides, or one the page no longer says either way, is never read.
    if (get(e, "is_company_anonymous") !== false || at(e.deleted_at)) return null;
    const company = label(e.company_name);
    const jid = id(e.id);
    if (!jid || !company) return null;
    const vr = at(e.verification_request);
    const req = isObj(vr) ? vr : null;
    const site = [req ? str(req.company_website, 200) : "", str(e.company_website, 200)].find(Boolean) ?? "";
    const tags = at(e.tag_labels);
    return {
      id: jid,
      company,
      site: /^(?:https?:\/\/)?[\w.-]+\.[a-z]{2,}(?:[/?#]|$)/i.test(site) ? site : "",
      role: label(e.role_held) || label(e.role_title),
      industry: label(e.industry_label, 80) || label(e.industry_name, 80),
      revenue: str(e.company_revenue_bucket, 30),
      start: month(e.start_date),
      end: month(e.end_date),
      current: get(e, "is_currently_active") === true,
      before: str(e.context, 6000),
      did: str(e.actions_taken, 6000),
      results: str(e.outcomes, 6000),
      tags: (Array.isArray(tags) ? tags : []).map((t) => label(t, 60)).filter(Boolean).slice(0, 20),
      request: req ? id(req.id) || null : null,
      requestedOn: req ? day(req.completed_at) : "",
    };
  };
  const NOTES = ["written_note", "note_results_focus", "note_expertise", "note_ownership", "note_communication"];
  const reviewOf = (r: Obj): PageReview | null => {
    const request = id(r.review_request_id);
    const name = label(r.reviewer_name, 80);
    // Taken down, or not up yet: the page's data can hold it, its reader never sees it.
    if (!request || !name || get(r, "removed") === true || (Object.prototype.hasOwnProperty.call(r, "published_at") && !at(r.published_at))) return null;
    const stars = Number(at(r.overall_rating));
    return {
      request,
      name,
      title: label(r.reviewer_title, 80),
      on: day(r.submitted_at) || day(r.published_at) || day(r.created_at),
      again: get(r, "would_hire_again") === true,
      stars: Number.isFinite(stars) && stars > 0 ? stars : null,
      words: NOTES.map((k) => str(r[k], 4000)).filter(Boolean),
    };
  };

  const ownerOf = (o: Obj): PageOwner | null => {
    const name = [label(o.first_name, 60), label(o.last_name, 60)].filter(Boolean).join(" ");
    const last = str(o.canonical_path, 300).split(/[?#]/)[0].split("/").filter(Boolean).pop() ?? "";
    const ends = [id(o.id), id(o.operator_id), id(o.slug), id(last)].filter(Boolean).map((x) => x.toLowerCase());
    return name ? { name, ends: [...new Set(ends)], category: id(o.role_category) } : null;
  };

  const out: PageBlock[] = [];
  const seen = new Set<object>();
  const next: unknown[] = [];
  for (const [k, r] of rows) if (r.raw && /^[[{]/.test(r.raw)) next.push(val(k));
  let n = 0;
  while (next.length && n++ < NODES_MOST) {
    const v = at(next.pop());
    if (!v || typeof v !== "object" || seen.has(v)) continue;
    seen.add(v);
    if (Array.isArray(v)) {
      for (const x of v) next.push(x);
      continue;
    }
    const o = v as Obj;
    const jobs = get(o, "engagements");
    const reviews = get(o, "reviews");
    if (Array.isArray(jobs) && Array.isArray(reviews)) {
      const js: PageJob[] = [];
      const off = new Set<string>();
      for (const x of jobs.slice(0, JOBS)) {
        const e = at(x);
        if (isObj(e) && get(e, "is_company_anonymous") === true && !at(e.deleted_at)) off.add(id(e.id));
        const j = isObj(e) ? jobOf(e) : null;
        if (j && !js.some((y) => y.id === j.id)) js.push(j);
      }
      const rs: PageReview[] = [];
      for (const x of reviews.slice(0, JOBS)) {
        const e = at(x);
        const r = isObj(e) ? reviewOf(e) : null;
        if (r && !rs.some((y) => y.request === r.request)) rs.push(r);
      }
      const owner = ownerOf(o);
      // One with an owner and no job is a page that shows none. That is an answer too.
      if (js.length || owner) out.push({ jobs: js, reviews: rs, owner, hidden: off.size });
    }
    for (const x of Object.values(o)) next.push(x);
  }
  return out;
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** The words a reader sees on the page: no scripts, no styles, no tags. */
export function shownText(html: string): string {
  let out = "";
  let at = 0;
  // By hand, block by block: a pattern over a whole page can run out of stack.
  const low = html.toLowerCase();
  while (at < html.length) {
    const open = html.indexOf("<", at);
    if (open < 0) break;
    out += html.slice(at, open);
    if (low.startsWith("<!--", open)) {
      const end = html.indexOf("-->", open + 4);
      at = end < 0 ? html.length : end + 3;
      continue;
    }
    const m = /^<(script|style|template|noscript|title)\b/.exec(low.slice(open, open + 12));
    const from = m ? low.indexOf(`</${m[1]}`, open) : open;
    const end = from < 0 ? -1 : html.indexOf(">", from);
    if (end < 0) {
      at = html.length;
      break;
    }
    out += " ";
    at = end + 1;
  }
  out += html.slice(at);
  return out.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,5}));/gi, (all, d: string, x: string, n: string) => {
    if (n) return ENTITY[n.toLowerCase()] ?? all;
    const c = d ? Number(d) : Number.parseInt(x, 16);
    return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : " ";
  });
}
const plain = (t: string) => ` ${t.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** Only what the page shows anyone: a job whose company is in its text, with the months whose year is. */
export function shownOnly(blocks: PageBlock[], html: string): PageBlock[] {
  const text = plain(shownText(html));
  const year = (m: string | null) => (m && text.includes(` ${m.slice(0, 4)} `) ? m : null);
  return blocks.map((b) => ({ ...b, jobs: b.jobs.filter((j) => plain(j.company).trim() && text.includes(plain(j.company))).map((j) => ({ ...j, start: year(j.start), end: year(j.end) })) }));
}
