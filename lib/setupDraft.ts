/**
 * A set-up draft from the member's own AI app (owner decision 2026-12-03): on the start screen a
 * member can connect Merlin to Claude or ChatGPT, and that app, which already knows their work from
 * their chats, drafts their function, their best clients, their ideal client and how they like to
 * work (the connector's set_up_my_merlin). It is a draft only. The set-up screen shows every part
 * and nothing reaches their profile until they say "Looks right" (app/onboard/AutoSetup.tsx).
 *
 * Only conclusions come in: values from Merlin's own pick lists, company names or websites, a title.
 * Anything off a list is dropped and said back, never guessed at. Pure: no state here.
 */
import { BEFORE_MAX, CLIENT_COUNTS, type IcpKey } from "./tableTypes";
import { FUNCTIONS } from "./tableFields";
import { ICP_KEYS, ICP_OPTIONS, ICP_WORDS } from "./idealClient";
import { hostOf, nameFromHost } from "./companyDirectory";

export interface SetupDraft {
  fn: string | null;
  title: string | null;
  /** Their best fractional clients, by name, with the website when the app knew it. */
  clients: { name: string; website: string | null }[];
  icp: Partial<Record<IcpKey, string[]>>;
  clientCount: string | null;
  looking: boolean | null;
  /** The functions usually hired before them. */
  before: string[];
  at: string;
}

export const DRAFT_CLIENTS_MAX = 6;
export const DRAFT_VALUES_MAX = 4;
export const DRAFT_FIELDS = ["function", "title", "best_clients", "ideal_client", "client_count", "looking", "hired_before"] as const;

export class DraftProblem extends Error {}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
/** A value spelled any way, as the list spells it, or null. */
const fold = (x: string) => x.toLowerCase().replace(/[\u2010-\u2015-]/g, "-").replace(/[\s,]+/g, "");
const onList = (v: unknown, list: readonly string[]) => {
  const t = fold(text(v, 80));
  return t ? (list.find((x) => fold(x) === t) ?? null) : null;
};

/** The draft as Merlin keeps it, and what was left out because it wasn't on a list. */
export function cleanSetupDraft(raw: unknown, nowIso = new Date().toISOString()): { draft: SetupDraft; dropped: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new DraftProblem("Send the draft as one object. Nothing was saved.");
  const r = raw as Record<string, unknown>;
  const extra = Object.keys(r).filter((k) => !(DRAFT_FIELDS as readonly string[]).includes(k));
  if (extra.length) throw new DraftProblem(`Only these fields are taken: ${DRAFT_FIELDS.join(", ")}. Nothing was saved.`);
  const dropped: string[] = [];

  let fn: string | null = null;
  if (r.function !== undefined && r.function !== null && r.function !== "") {
    fn = onList(r.function, FUNCTIONS);
    if (!fn) dropped.push(`function "${text(r.function, 40)}" (pick one of: ${FUNCTIONS.join(", ")})`);
  }

  const clients: SetupDraft["clients"] = [];
  for (const c of Array.isArray(r.best_clients) ? r.best_clients : []) {
    const o = typeof c === "string" ? { name: c } : c && typeof c === "object" ? (c as Record<string, unknown>) : {};
    const website = hostOf(text(o.website, 200)) ?? hostOf(text(o.name, 200));
    const typed = text(o.name, 80);
    // A website given as the name ("gusto.com") is named the way the company field names it.
    const name = (typed && !hostOf(typed) ? typed : website ? nameFromHost(website) : typed) || "";
    if (name.length < 2 || clients.some((x) => x.name.toLowerCase() === name.toLowerCase())) continue;
    if (clients.length >= DRAFT_CLIENTS_MAX) {
      dropped.push(`clients past the first ${DRAFT_CLIENTS_MAX}`);
      break;
    }
    clients.push({ name, website: website ?? null });
  }

  const icp: SetupDraft["icp"] = {};
  const ideal = r.ideal_client && typeof r.ideal_client === "object" && !Array.isArray(r.ideal_client) ? (r.ideal_client as Record<string, unknown>) : {};
  for (const k of Object.keys(ideal)) if (!(ICP_KEYS as readonly string[]).includes(k)) dropped.push(`ideal_client.${k} (not a criterion)`);
  for (const k of ICP_KEYS) {
    const vals = Array.isArray(ideal[k]) ? (ideal[k] as unknown[]) : ideal[k] !== undefined ? [ideal[k]] : [];
    const out: string[] = [];
    for (const v of vals) {
      const list = ICP_OPTIONS[k];
      const got = list ? onList(v, list) : text(v, 40) || null;
      if (!got) {
        if (text(v, 40)) dropped.push(`${ICP_WORDS[k].label} "${text(v, 40)}" (not on Merlin's list)`);
        continue;
      }
      if (!out.includes(got) && out.length < DRAFT_VALUES_MAX) out.push(got);
    }
    if (out.length) icp[k] = out;
  }

  let clientCount: string | null = null;
  if (r.client_count !== undefined && r.client_count !== null && r.client_count !== "") {
    const n = typeof r.client_count === "number" ? r.client_count : Number(text(r.client_count, 4).replace("+", ""));
    clientCount = Number.isFinite(n) && n >= 0 ? (n >= 4 ? "4+" : String(Math.floor(n))) : null;
    if (!clientCount || !(CLIENT_COUNTS as readonly string[]).includes(clientCount)) (dropped.push("client_count (a number)"), (clientCount = null));
  }
  const looking = typeof r.looking === "boolean" ? r.looking : null;
  const before: string[] = [];
  for (const v of Array.isArray(r.hired_before) ? r.hired_before : []) {
    const f = onList(v, FUNCTIONS);
    if (f && f !== fn && !before.includes(f) && before.length < BEFORE_MAX) before.push(f);
  }

  const draft: SetupDraft = { fn, title: text(r.title, 80) || null, clients, icp, clientCount, looking, before, at: nowIso };
  if (!fn && !clients.length && !Object.keys(icp).length) throw new DraftProblem("There is nothing to draft: send at least their function, a client or a part of their ideal client. Nothing was saved.");
  return { draft, dropped };
}

/** The draft in plain words, for the app to show the member. */
export function draftRows(d: SetupDraft): [string, string][] {
  const rows: [string, string][] = [];
  if (d.fn) rows.push(["What they do", d.fn]);
  if (d.title) rows.push(["Title", d.title]);
  if (d.clients.length) rows.push(["Best clients", d.clients.map((c) => c.name).join(", ")]);
  for (const k of ICP_KEYS) if (d.icp[k]?.length) rows.push([`Ideal client, ${ICP_WORDS[k].say}`, d.icp[k]!.join(", ")]);
  if (d.clientCount) rows.push(["Clients now", d.clientCount]);
  if (d.looking !== null) rows.push(["Looking for a new client", d.looking ? "Yes" : "No"]);
  if (d.before.length) rows.push(["Usually hired before them", d.before.join(", ")]);
  return rows;
}

/** What the member pastes into a new chat once Merlin is connected. */
export const DRAFT_PROMPT =
  "Use Merlin to set up my account. From what you know about my fractional work, draft my function, my best fractional clients, my ideal client and how many clients I take on, then save it to Merlin as a draft for me to check.";
