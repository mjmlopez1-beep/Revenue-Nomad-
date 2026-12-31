/**
 * What Merlin may record about a step a member takes (Privacy 1.9, "The steps you take in Merlin"), and nothing else: 14 events,
 * and for each its fields and the only values each may hold. Every value is a fixed word, a yes or no, or a band, so what a
 * member types, a name, an id, an email or an amount has no field it could be put in. A row with an unknown event, an unknown
 * field, a value off its list or a field missing is refused whole and never stored (cleanStep).
 *
 * Never added here: words of a message, note or search; a contact or company, by name or id; keystrokes; pointer movement;
 * pictures of the screen. The signing pages and the public pages record nothing: no `place` names one.
 *
 * No Node imports: the page's recorder (app/post/recorder.ts), the server (lib/steps/store.ts) and the tests read it as it is.
 */

import { PLAN_STEPS } from "../firstReplyWords";
import { CAME, RULE_IDS } from "../picks/ids";

/** Where in Merlin: the app's own pages, "company" for an open company record, "setup" for set-up, "" where a step has none. */
export const PLACES = [
  "today", "table", "company", "setup", "radar", "find", "warm", "network", "getin", "seats", "credits", "rates", "messages", "peers", "pods", "pipeline", "proposals", "contracts",
  "evidence", "alerts", "agent", "settings", "integrations", "notifications", "billing", "documents", "signals", "workflows", "admin", "other",
] as const;
/** What it was done with. */
export const APPS = ["phone", "computer", "connector"] as const;

/** A step the server finished: one word for each kind of thing a member can do. */
export const ACTIONS = [
  "open_company", "open_contact", "undo_open", "add_fact", "add_person", "confirm_fact", "report_fact", "fix_fact", "claim_seat", "share_rate", "follow_company", "save_view", "note_company", "find_company", "find_email",
  "add_deal", "move_deal", "close_deal", "remove_deal", "win_deal", "note_deal", "value_deal", "mark_sent", "send_note", "ask_intro", "follow_up",
  "invite", "message", "pass_lead", "team_up", "join_circle", "answer_peer",
  "do_move", "snooze_move", "tune_crystal", "add_suggested", "make_plan", "save_profile", "save_voice", "change_settings", "make_workflow", "agent_call",
] as const;
export const WHYS = ["refused", "signed_out", "too_many", "denied", "expired", "unavailable", "server"] as const;
/** Crystal Ball's own "Why not" choices (lib/radar/out.ts). */
export const REASONS = ["fulltime", "size", "kind", "known", "notnow"] as const;

type Kind = readonly string[] | "bool";
interface Shape {
  /** Every one of these must be there. */
  must: Record<string, Kind>;
  may?: Record<string, Kind>;
  /** Written by the server alone: refused when a page sends it. */
  server?: true;
}
export const STEPS = {
  session_start: { must: { via: ["straight", "crystal_email", "invite", "slack", "other"] } },
  page: { must: { empty: "bool" } },
  setup: { must: { step: ["start", "ai", "ask", "connect", "manual", "quick", "check", "review", "slack", "three", "done", "later"] } },
  connect: { must: { what: ["google", "linkedin", "contacts_file", "slack", "granola", "clay"], result: ["started", "done", "failed"] }, may: { why: WHYS }, server: true },
  did: { must: { action: ACTIONS, ok: "bool" }, may: { why: WHYS, count: ["1", "2to5", "over5"] }, server: true },
  search: { must: { found: ["none", "1to9", "10plus"] } },
  set_aside: { must: { from: ["crystal", "pipeline", "warm"] }, may: { reason: REASONS }, server: true },
  form_left: { must: { form: ["text", "list", "file"] } },
  press_twice: { must: { button: ["button", "link", "tab", "switch"] } },
  error_shown: { must: { code: ["message", "offline", "crash"] } },
  slow: { must: { band: ["2to5", "over5"] } },
  plan: { must: { stage: ["plans_opened", "checkout", "paid"] } },
  /** Your first reply (lib/firstReply.ts): the step reached, never with whom. */
  first_reply: { must: { step: PLAN_STEPS } },
  /** A suggestion they acted on (Privacy 1.18): which of Merlin's rules it came from, and what came of it. Never which company (lib/picks/learn.ts). */
  suggestion: { must: { rule: RULE_IDS, result: CAME }, server: true },
} as const satisfies Record<string, Shape>;
export type StepName = keyof typeof STEPS;

export interface Step {
  name: StepName;
  place: string;
  data: Record<string, string | boolean>;
}
/** Steps a page may send in one go. */
export const STEP_BATCH_MAX = 40;

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const fits = (v: unknown, k: Kind) => (k === "bool" ? typeof v === "boolean" : typeof v === "string" && k.includes(v));

/**
 * One row as it may be stored, or null. `raw` is { name, place?, data? } and nothing more: a key this file does not name refuses
 * the row, whatever its value.
 */
export function cleanStep(raw: unknown, from: "page" | "server"): Step | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(r)) if (k !== "name" && k !== "place" && k !== "data") return null;
  if (typeof r.name !== "string" || !own(STEPS, r.name)) return null;
  const shape = STEPS[r.name as StepName] as Shape;
  if (shape.server && from === "page") return null;
  const place = r.place ?? "";
  if (typeof place !== "string" || (place && !(PLACES as readonly string[]).includes(place))) return null;
  const d = r.data ?? {};
  if (typeof d !== "object" || Array.isArray(d)) return null;
  const data = d as Record<string, unknown>;
  const out: Step["data"] = {};
  for (const k of Object.keys(data)) {
    const kind = own(shape.must, k) ? shape.must[k] : shape.may && own(shape.may, k) ? shape.may[k] : null;
    if (!kind || !fits(data[k], kind)) return null;
    out[k] = data[k] as string | boolean;
  }
  for (const k of Object.keys(shape.must)) if (!own(out, k)) return null;
  return { name: r.name as StepName, place, data: out };
}
/** A visit's id: random, made by the page, gone with the tab. */
export const VISIT_RE = /^[a-z0-9]{12,24}$/;
/** A new visit after this long with nothing done. */
export const VISIT_QUIET_MS = 30 * 60_000;

export const countBand = (n: number): "1" | "2to5" | "over5" => (n <= 1 ? "1" : n <= 5 ? "2to5" : "over5");
/** The word a row's weekly total is counted under. */
export const weekWord = (s: Pick<Step, "name" | "data">): string => {
  const d = s.data;
  const w = d.rule ?? d.action ?? d.what ?? d.step ?? d.stage ?? d.form ?? d.from ?? d.found ?? d.via ?? d.button ?? d.code ?? d.band ?? "";
  const end = d.ok === false ? "failed" : typeof d.result === "string" ? d.result : d.empty === true ? "empty" : "";
  return [w, end].filter(Boolean).join(":");
};
