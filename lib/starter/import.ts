/**
 * Starter emails (lib/starter): an admin imports a results file from a run done outside the app.
 *
 *   { decisionMakers: [{ companyId, name, title, linkedin, email, provider, verified }],
 *     fractionals:    [{ key, name, email, provider, verified }],
 *     ledger }
 *
 * Every row goes through the job's own rules (store.ts), on the server, before anything is stored:
 *  - the Clay rules (lib/clay/rules.ts neverWhy): never California, the United States only, never
 *    someone who used Remove my name; never a member who keeps out of view;
 *  - acceptEmail: verified, on the company's own domain or a subdomain (decision makers) or the
 *    fractional's own firm's (fractionals), never free mail or a role mailbox;
 *  - nobody with an email on file, and nothing is ever overwritten;
 *  - a fractional only where their record can be shown: a seat holder (by person key) whose name
 *    from public profiles stands at a United States company and whose own firm's website is known.
 *    A prospect (Seed.ownSiteProspects) is outreach only, never on a record: skipped.
 *
 * A decision maker not on file is added as a person at the company (name, title, LinkedIn profile
 * link, never a Sales Navigator id), with the email by STARTER_BY. The person's id is built from the
 * company and the person's key, so importing the same file twice adds nothing.
 *
 * The answer is counts only: added, skipped by reason, duplicates. Nothing here logs.
 */
import { createHash } from "node:crypto";
import { neverWhy } from "../clay/rules";
import { nameKey } from "../personName";
import { siteKey } from "../tableFields";
import { tableInternals as T, type State } from "../table";
import { personKey } from "./store";
import { STARTER_BY, acceptEmail, emptyStarter, isFreeMail, starterPersonId, type RejectWhy } from "./types";

/** The largest results file an admin may import (characters of JSON). */
export const IMPORT_MAX_CHARS = 5 * 1024 * 1024;
/** Rows read from one file, each group. */
export const IMPORT_MAX_ROWS = 50_000;

export type SkipWhy =
  | "not a usable row"
  | "company not on file"
  | "company not in the United States"
  | "no website of its own"
  | "a fractional firm"
  | "California"
  | "outside the United States"
  | "opted out"
  | "keeps out of view"
  | RejectWhy
  | "email on file"
  | "can't be shown"
  | "no seat for that key"
  | "name doesn't match the seat"
  | "no own firm website";

export interface ImportResult {
  rows: { decisionMakers: number; fractionals: number };
  added: { decisionMakers: number; fractionals: number; newPeople: number };
  duplicates: number;
  skipped: Partial<Record<SkipWhy, number>>;
  ledgerAdded: number;
}

const str = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "");
const US = "United States";

/** A domain of the company's own: a host, never a profile or a job board page, never free mail. */
function ownDomain(raw: string | null | undefined): string | null {
  const d = siteKey(raw);
  if (!d || d.includes("/") || isFreeMail(d)) return null;
  return d;
}

/** A person's own LinkedIn profile link, as https://www.linkedin.com/in/<slug>. A Sales Navigator link or id is never kept. */
export function profileLink(raw: unknown): string | null {
  const v = str(raw, 300);
  if (!v || /\/sales\//i.test(v) || /sales_?nav|lead\//i.test(v)) return null;
  const m = /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([A-Za-z0-9%_-]{2,100})\/?(?:[?#].*)?$/i.exec(v);
  return m ? `https://www.linkedin.com/in/${m[1]}` : null;
}

/** A person's id at a company from Merlin's starter set: from the company and the person's key, so it holds no name and a second import finds it. */
const importedId = (companyId: string, name: string) => `p_st_${createHash("sha256").update(`starter-person:${companyId}:${nameKey(name)}`).digest("base64url").slice(0, 20)}`;

/** Read a results file's text: the parsed object, or why not. */
export function parseResults(text: string): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
  if (text.length > IMPORT_MAX_CHARS) return { ok: false, error: "That file is over 5 MB. Split it and import each part." };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't JSON. Pick the results file the email run wrote." };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, error: "That file has no decisionMakers or fractionals list." };
  const d = data as Record<string, unknown>;
  if (!Array.isArray(d.decisionMakers) && !Array.isArray(d.fractionals)) return { ok: false, error: "That file has no decisionMakers or fractionals list." };
  return { ok: true, data: d };
}

/** Import a parsed results file. Every write goes through the table's own mutate. */
export function importResults(data: Record<string, unknown>, nowIso?: string): Promise<ImportResult> {
  return T.mutate((s: State, seed) => {
    const now = nowIso ?? new Date().toISOString();
    const out: ImportResult = { rows: { decisionMakers: 0, fractionals: 0 }, added: { decisionMakers: 0, fractionals: 0, newPeople: 0 }, duplicates: 0, skipped: {}, ledgerAdded: 0 };
    const skip = (why: SkipWhy) => void (out.skipped[why] = (out.skipped[why] ?? 0) + 1);
    const g = T.graph(seed, s);
    const priv = T.privateMemberKeys(seed, s);
    const job = (s.starterJob ??= emptyStarter());
    const seenRows = new Set<string>();
    const pubToId = new Map<string, string>();
    for (const id of g.companies.keys()) pubToId.set(T.pubId(id), id);
    const atCompany = new Map<string, (typeof g.contacts extends Map<string, infer V> ? V : never)[]>();
    for (const p of g.contacts.values()) {
      const l = atCompany.get(p.companyId);
      if (l) l.push(p);
      else atCompany.set(p.companyId, [p]);
    }
    const neverWords = { opted_out: "opted out", california: "California", abroad: "outside the United States" } as const;

    /* ---------- decision makers ---------- */
    const dms = Array.isArray(data.decisionMakers) ? data.decisionMakers.slice(0, IMPORT_MAX_ROWS) : [];
    for (const raw of dms) {
      out.rows.decisionMakers++;
      const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const name = str(r.name, 80);
      const cidRaw = str(r.companyId, 80);
      if (!cidRaw || name.split(" ").length < 2 || !nameKey(name)) {
        skip("not a usable row");
        continue;
      }
      const companyId = g.companies.has(cidRaw) ? cidRaw : pubToId.get(cidRaw);
      const c = companyId ? g.companies.get(companyId) : undefined;
      if (!c || !companyId) {
        skip("company not on file");
        continue;
      }
      const geo = T.geoOf(c, s);
      if (geo.country !== US) {
        skip("company not in the United States");
        continue;
      }
      const domain = ownDomain(T.live(c, s, "website"));
      if (!domain) {
        skip("no website of its own");
        continue;
      }
      if (T.isFirmNode(c, s)) {
        skip("a fractional firm");
        continue;
      }
      if (priv.has(nameKey(name))) {
        skip("keeps out of view");
        continue;
      }
      const never = neverWhy({ companyCountry: geo.country ?? null, companyRegion: geo.region ?? null, optedOut: T.leaderOff(s, companyId, name) });
      // The person on file under that name, if any: their own place decides when the record has one.
      const onFile = (atCompany.get(companyId) ?? []).find((p) => !p.own && nameKey(T.valueOf(p, s, "name")?.value ?? "") === nameKey(name));
      const place = onFile ? (T.live(onFile, s, "location") ?? onFile.seedFields.location ?? onFile.seedFields.person_location ?? null) : null;
      const why = place ? neverWhy({ location: place, companyCountry: geo.country ?? null, companyRegion: geo.region ?? null, optedOut: T.leaderOff(s, companyId, name) }) : never;
      if (why) {
        skip(neverWords[why]);
        continue;
      }
      const ok = acceptEmail(r.email, domain, r.verified === true);
      if (!ok.ok) {
        skip(ok.why);
        continue;
      }
      const rowKey = `dm:${companyId}:${nameKey(name)}`;
      if (seenRows.has(rowKey)) {
        out.duplicates++;
        continue;
      }
      seenRows.add(rowKey);
      const id = onFile?.id ?? importedId(companyId, name);
      const cur = s.values[`${id}.email`] ?? (onFile && onFile.seedFields.email && !onFile.likely ? { value: onFile.seedFields.email, by: "seed" } : null);
      if (cur) {
        if (cur.by === STARTER_BY && cur.value.toLowerCase() === ok.email) out.duplicates++;
        else skip("email on file");
        continue;
      }
      if (!onFile) {
        if (!s.contacts.some((p) => p.id === id)) s.contacts.push({ id, engagementId: null, companyId, by: STARTER_BY, at: now });
        const put = (field: string, value: string | null) => {
          if (value && !s.values[`${id}.${field}`]) s.values[`${id}.${field}`] = { value, by: STARTER_BY, at: now, status: "live" };
        };
        put("name", name);
        put("title", str(r.title, 120) || null);
        put("relationship", "Decision maker");
        put("linkedin", profileLink(r.linkedin));
        out.added.newPeople++;
      }
      s.values[`${id}.email`] = { value: ok.email, by: STARTER_BY, at: now, status: "live" };
      if (!(s.starterPeople ??= []).includes(id)) s.starterPeople.push(id);
      const k = personKey(name, domain);
      if (!job.people[k]) job.people[k] = { s: "hit", at: now, g: "dm", c: 0 };
      out.added.decisionMakers++;
    }

    /* ---------- fractionals ---------- */
    const frs = Array.isArray(data.fractionals) ? data.fractionals.slice(0, IMPORT_MAX_ROWS) : [];
    const bySeat = T.seedHolderKeys(seed);
    const seatsOf = new Map<string, string[]>();
    for (const [seatId, k] of bySeat) {
      const l = seatsOf.get(k);
      if (l) l.push(seatId);
      else seatsOf.set(k, [seatId]);
    }
    const prospects = seed.ownSiteProspects ?? {};
    for (const raw of frs) {
      out.rows.fractionals++;
      const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const key = str(r.key, 80);
      const name = str(r.name, 80);
      if (!key || name.split(" ").length < 2 || !nameKey(name)) {
        skip("not a usable row");
        continue;
      }
      const seats = seatsOf.get(key);
      if (!seats?.length) {
        // A prospect is outreach only: never on any record, so there is nowhere to show the email.
        skip(prospects[key] ? "can't be shown" : "no seat for that key");
        continue;
      }
      if (priv.has(nameKey(name))) {
        skip("keeps out of view");
        continue;
      }
      const own = s.ownSitesJob?.people[key];
      if (own && (own.s === "removed" || own.s === "undone")) {
        skip("opted out");
        continue;
      }
      // The seat their record is built on: the name from public profiles stands there and may show, at a United States company.
      let pick: { seatId: string; now: number } | null = null;
      let nameSeen = false;
      let why: SkipWhy | null = null;
      for (const seatId of seats) {
        const e = g.engagements.get(seatId);
        const v = T.valueOf(e, s, "operator");
        if (!e || !v?.pub || v.status !== "live") continue;
        if (nameKey(v.value) !== nameKey(name)) continue;
        nameSeen = true;
        const geo = T.geoOf(g.companies.get(e.companyId), s);
        const never = neverWhy({ companyCountry: geo.country ?? null, companyRegion: geo.region ?? null, optedOut: T.leaderOff(s, e.companyId, v.value) });
        if (never) {
          why ??= neverWords[never];
          continue;
        }
        const st = T.valueOf(e, s, "status");
        const nowSeat = st?.status === "live" && st.value === "Active" ? 1 : 0;
        if (!pick || nowSeat > pick.now) pick = { seatId, now: nowSeat };
      }
      if (!pick) {
        skip(why ?? (nameSeen ? "can't be shown" : seats.some((id) => T.valueOf(g.engagements.get(id), s, "operator")?.pub) ? "name doesn't match the seat" : "can't be shown"));
        continue;
      }
      const link = seed.ownSites?.[key];
      const domain = ownDomain(link?.site || (own && !own.dry ? own.site : undefined));
      if (!domain) {
        skip("no own firm website");
        continue;
      }
      const ok = acceptEmail(r.email, domain, r.verified === true);
      if (!ok.ok) {
        skip(ok.why);
        continue;
      }
      if (seenRows.has(`fr:${key}`)) {
        out.duplicates++;
        continue;
      }
      seenRows.add(`fr:${key}`);
      const already = seats.map((id) => s.values[`${starterPersonId(id)}.email`]).find(Boolean);
      if (already) {
        if (already.by === STARTER_BY && already.value.toLowerCase() === ok.email) out.duplicates++;
        else skip("email on file");
        continue;
      }
      if (s.ownEmails?.[key] && !s.ownEmails[key].pending) {
        skip("email on file");
        continue;
      }
      s.values[`${starterPersonId(pick.seatId)}.email`] = { value: ok.email, by: STARTER_BY, at: now, status: "live" };
      if (!(s.starterSeats ??= []).includes(pick.seatId)) s.starterSeats.push(pick.seatId);
      const k = personKey(name, domain);
      if (!job.people[k]) job.people[k] = { s: "hit", at: now, g: "fr", c: 0 };
      out.added.fractionals++;
    }

    /* ---------- the ledger: who the outside run tried, so the job never asks for them again ---------- */
    const ledger = data.ledger && typeof data.ledger === "object" && !Array.isArray(data.ledger) ? (data.ledger as Record<string, unknown>) : {};
    let n = 0;
    for (const [k, v] of Object.entries(ledger)) {
      if (++n > IMPORT_MAX_ROWS) break;
      const a = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
      if (!/^[A-Za-z0-9_-]{24}$/.test(k) || job.people[k]) continue;
      const st = a.s ?? a.status;
      const gr = a.g ?? a.group;
      if (!["hit", "miss", "rejected", "error"].includes(String(st)) || !["dm", "fr"].includes(String(gr))) continue;
      job.people[k] = { s: st as "hit", at: now, g: gr as "dm", c: typeof a.c === "number" && a.c >= 0 ? a.c : 0 };
      out.ledgerAdded++;
    }
    return out;
  });
}
