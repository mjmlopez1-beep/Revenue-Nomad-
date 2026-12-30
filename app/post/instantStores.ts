/**
 * The switches kept outside the member's own view, on the shared way (app/ui/instant.ts): what each looks like the moment
 * it is tapped, and the one call that saves it. Settings, Alerts and workflows, Proposals and Who's looking all use these,
 * so a switch shown on two pages is saved in one line, in the order it was tapped.
 *
 * `put` is the page's own copy of that data: the server's answer goes there as the tap comes off.
 */
import type { Dispatch, SetStateAction } from "react";
import type { ActivityView, CloseAlertKind, CloseInboxView } from "@/lib/close/types";
import type { AlertsView } from "@/lib/inbox";
import type { AlertKind, IntegrationsView } from "@/lib/notify/types";
import type { LookingView } from "@/lib/visitors/read";
import { Lane, UNREACHED, useOver, type Saved } from "../ui/instant";
import { errorText, type Act } from "../ui/shared";

type Put<T> = Dispatch<SetStateAction<T | null>>;

export const integLane = new Lane<IntegrationsView>("integrations", "Your Slack alerts");
export const closeLane = new Lane<CloseInboxView>("close", "Your proposal alerts");
export const alertsLane = new Lane<AlertsView>("alerts", "Your alerts");
export const lookLane = new Lane<LookingView>("looking", "Where Merlin looks");
/** What a client did with a proposal, by the proposal: its reminders are switches. */
export const remindLane = new Lane<ActivityView>("reminders", "A proposal's reminders");

/** One POST, with the app's plain words when it is refused or never got there. `leaving`: it goes through even as the page is put away. */
export async function save<T extends object>(url: string, body: unknown, leaving: boolean, land: (j: T) => void): Promise<Saved> {
  try {
    const r = await fetch(url, { method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify(body), ...(leaving ? { keepalive: true } : {}) });
    const j = (await r.json().catch(() => ({}))) as T & { message?: string; error?: string };
    return r.ok && !j.error ? { ok: true, message: j.message ?? "", land: () => land(j) } : { ok: false, message: errorText(r.status, j.error, "That didn't go through. Try again.") };
  } catch {
    return { ok: false, message: UNREACHED };
  }
}

/** A tap saved by a page's own client, whose answers come back as the data or as { error }. `land`: puts that data in the page's copy. */
export const tapVia = <S, A extends object>(lane: Lane<S>, key: string, show: (s: S) => S, send: () => Promise<A | { error?: string }>, land: (a: A) => void) =>
  lane.tap({
    key,
    show,
    save: async (): Promise<Saved> => {
      const r = await send();
      const why = (r as { error?: string }).error;
      return why ? { ok: false, message: why } : { ok: true, message: "", land: () => land(r as A) };
    },
  });

/** Slack's kinds of post: new roles, messages, seats. */
export const tapSlackKind = (kind: Exclude<AlertKind, "radar">, on: boolean, put: Put<IntegrationsView>) =>
  integLane.tap({
    key: kind,
    show: (v) => ({ ...v, alerts: { ...v.alerts, [kind]: on } }),
    save: (leaving) => save<{ view?: IntegrationsView }>("/api/integrations", { op: "alerts", [kind]: on }, leaving, (j) => j.view && put(j.view)),
  });

/** A proposal alert on one channel. */
export const tapClosePref = (kind: string, channel: "email" | "slack" | "app", on: boolean, put: Put<CloseInboxView>) =>
  closeLane.tap({
    key: `${kind}:${channel}`,
    show: (v) => ({ ...v, prefs: { ...v.prefs, [kind]: { ...v.prefs[kind as CloseAlertKind], [channel]: on } } }),
    save: (leaving) => save<CloseInboxView["prefs"]>("/api/activity", { op: "pref", kind, channel, on }, leaving, (prefs) => put((v) => (v ? { ...v, prefs } : v))),
  });

/** One reminder to the signer of a proposal, on or off. */
export const tapReminder = (id: string, key: string, on: boolean, put: (v: ActivityView) => void) =>
  remindLane.tap({
    key: `${id}:${key}`,
    show: (v) => (v.id === id ? { ...v, reminders: v.reminders.map((r) => (r.key === key ? { ...r, on } : r)) } : v),
    save: (leaving) => save<ActivityView>("/api/activity", { op: "reminders", id, [key]: on }, leaving, put),
  });

/** Before the alerts are read: nothing on file, so each switch is as lib/inbox.ts starts it, and a tap already shows. */
const NO_ALERTS = { prefs: {}, sent: 0, since: null, countingSince: null, last: {}, sources: false } as unknown as AlertsView;
export function useAlerts(held: AlertsView | null): AlertsView | null {
  const v = useOver(alertsLane, held ?? NO_ALERTS);
  return held || alertsLane.waiting ? v : null;
}

const ALERT = { follows: `"Companies you follow"`, known: `"Someone you know changed jobs"`, looking: `"A company looked at you"` };
type FixedPatch = Partial<Record<"on" | "email" | "slack" | "bell", boolean>>;
/** Companies you follow, Someone you know changed jobs, A company looked at you: one part of one of them. */
export function tapFixed(act: Act, key: "follows" | "known" | "looking", patch: FixedPatch, put: Put<AlertsView>) {
  const show = (v: AlertsView): AlertsView => {
    const next = { ...(v.prefs[key] ?? { on: true, email: true, slack: key === "looking", bell: true }), ...patch };
    // As the server has it (lib/inbox.ts): on with nowhere to go means the bell.
    if (next.on && !next.email && !next.slack && !next.bell) next.bell = true;
    return { ...v, prefs: { ...v.prefs, [key]: next } };
  };
  return alertsLane.tap({
    what: ALERT[key],
    key: `${key}:${Object.keys(patch).find((k) => k !== "on") ?? "on"}`,
    show,
    save: async () => {
      const r = await act({ type: "alerts.fixed", key, ...patch }, { quiet: true, silentError: true });
      return { ok: r.ok, message: r.message, land: () => r.ok && put((v) => show(v ?? NO_ALERTS)) };
    },
  });
}

/** One of the member's places, on or off, on Who's looking. */
export const tapPlace = (id: string, on: boolean, put: (v: LookingView) => void) =>
  lookLane.tap({
    key: id,
    show: (v) => ({ ...v, places: v.places.map((p) => (p.id === id ? { ...p, on, status: on ? (p.status === "off" ? "waiting" : p.status) : "off" } : p)) }),
    save: (leaving) => save<LookingView>("/api/visitors/mine", { op: "place", id, on }, leaving, put),
  });
