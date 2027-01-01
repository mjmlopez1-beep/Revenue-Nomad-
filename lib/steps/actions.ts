/**
 * What a member did, as a step (lib/steps/spec.ts), from the action the server finished: the kind of thing and whether it
 * worked, never what it was done to. An action not named here is not recorded. The words of a refusal stay out: only that it was one.
 */
import { isContactDetail } from "../priceWords";
import { ACTIONS, REASONS, countBand } from "./spec";

type Did = (typeof ACTIONS)[number];
const DID: Record<string, Did> = {
  unlock: "open_company", unlockMany: "open_company", unlockFractional: "open_company", undoUnlock: "undo_open",
  add: "add_fact", fill: "add_fact", pickFix: "fix_fact", leaderReport: "add_fact", needReport: "add_fact", addPerson: "add_person", verify: "confirm_fact", proveCheck: "confirm_fact", proveContact: "confirm_fact", report: "report_fact", fix: "fix_fact",
  claimSeat: "claim_seat", confirmSeat: "claim_seat", foundSeats: "claim_seat", benchRate: "share_rate",
  follow: "follow_company", savedView: "save_view", companyNote: "note_company", find: "find_company", findEmail: "find_email",
  "pipeline.add": "add_deal", "pipeline.move": "move_deal", "pipeline.close": "close_deal", "pipeline.lose": "close_deal", "pipeline.clear": "close_deal", "pipeline.terms": "value_deal", "pipeline.signed": "win_deal", "pipeline.wrote": "mark_sent", "pipeline.remove": "remove_deal", "pipeline.won": "win_deal", "pipeline.note": "note_deal", "pipeline.value": "value_deal", "pipeline.sent": "mark_sent", "pipeline.intro": "ask_intro", "pipeline.followed": "follow_up",
  invite: "invite", "peer.invite": "invite", "grow.invite": "invite", "grow.inviteMany": "invite",
  "message.start": "message", "message.send": "message", "peer.pass": "pass_lead", "peer.refer": "pass_lead", "peer.team": "team_up", "peer.circleJoin": "join_circle", "peer.answer": "answer_peer", "peer.teamAnswer": "answer_peer",
  radarTune: "tune_crystal", suggestAdd: "add_suggested", profile: "save_profile", voice: "save_voice", settings: "change_settings", "workflow.save": "make_workflow",
};
type Raw = { name: string; data: Record<string, string | boolean> };
const many = (a: Record<string, unknown>): number | null => {
  for (const k of ["items", "companyIds", "keys", "people"]) if (Array.isArray(a[k])) return (a[k] as unknown[]).length;
  return null;
};

/** An unlock of emails and phones alone, by the kind of fact asked for: a company was open already. Which one, and whose, is not kept. */
const contactOnly = (type: string, a: Record<string, unknown>): boolean => {
  const f = (x: unknown) => isContactDetail(String((x as { field?: unknown } | null)?.field ?? ""));
  return type === "unlock" ? f(a) : type === "unlockMany" && Array.isArray(a.items) && a.items.length > 0 && a.items.every(f);
};

/** The steps one action makes: none for a kind that is not recorded. `ok`: it worked. */
export function stepsOf(action: unknown, ok: boolean, why?: string): Raw[] {
  const a = (action ?? {}) as Record<string, unknown>;
  const type = typeof a.type === "string" ? a.type : "";
  // The switch itself is not a step, nor what an old open page says of a card Home no longer has.
  if (type === "settings" && ("steps" in a || "changesShown" in a || "changesClosed" in a)) return [];
  // Asked what it would cost, or said seats are not theirs: nothing was opened, nothing claimed.
  if ((type === "unlockMany" && a.quote) || (type === "foundSeats" && a.answer !== "mine")) return [];
  const end = { ok, ...(ok || !why ? {} : { why }) };
  if (type === "move") return a.op === "snooze" ? [did("snooze_move", end)] : a.op === "done" || a.op === "sent" ? [did("do_move", end)] : [];
  if (type === "radarOut") return a.op === "out" && ok ? [{ name: "set_aside", data: { from: "crystal", ...((REASONS as readonly unknown[]).includes(a.reason) ? { reason: a.reason as string } : {}) } }] : [];
  if (!Object.prototype.hasOwnProperty.call(DID, type)) return [];
  const n = many(a);
  const out = [did(contactOnly(type, a) ? "open_contact" : DID[type], { ...end, ...(n ? { count: countBand(n) } : {}) })];
  if (type === "pipeline.remove" && ok) out.push({ name: "set_aside", data: { from: "pipeline" } });
  return out;
}
const did = (action: Did, more: Record<string, string | boolean>): Raw => ({ name: "did", data: { action, ...more } });
