/**
 * What a member's own choice looks like on the page before the server has answered: for each action that only sets a
 * switch, a check mark or a choice of theirs, the member's view as it becomes. Root lays it over the view (instant.ts), so
 * every page that reads `me` shows it at once.
 *
 * An action that is not here waits for its answer: what costs credits, sends something, or can't be undone.
 */
import type { Action, Me, SavedViewRec, View } from "@/lib/tableTypes";
import type { InvestorRel } from "@/lib/investors/types";
import { Lane } from "./instant";

/** The member's own view: one lane for the page, held by Root. */
export const meLane = new Lane<View>("me", "A choice of yours");

/** Fields of the `settings` action that the view has under the same name. */
const SAME = ["digest", "messageEmail", "peerEmail", "inviteMonthly", "podPicks", "nameHidden", "sightShare", "leads", "sentWith", "radarEmail", "radarSlack"] as const;
const flip = (list: readonly string[] | undefined, id: string, on: boolean): string[] => (on ? [...new Set([...(list ?? []), id])] : (list ?? []).filter((x) => x !== id));
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Each in the words its switch has, for the line that says it didn't save. */
const WORDS: Record<string, string> = {
  digest: "The weekly email of open roles",
  messageEmail: `"New messages" by email`,
  peerEmail: `"From your peers" by email`,
  inviteMonthly: `"Fractionals to invite, once a month"`,
  podPicks: `"A pod that fits, once a month"`,
  nameHidden: `"Hide my name on my seats"`,
  sightShare: `"Let fractionals I'm connected with see where I can help"`,
  leads: `"Open to leads"`,
  sentWith: `"Show Sent with Merlin"`,
  radarEmail: `"Company alerts" by email`,
  radarSlack: `"Company alerts" in Slack`,
  directory: `"Show me in the Fractionals directory"`,
  names: "Showing names of people you know",
  podNames: `"Names in my pods"`,
  steps: `"Let Merlin record what I do"`,
  looking: "Whether you are looking for work",
  save: "A saved company",
  hide: "A company marked not a fit",
  investor: "Your investors",
  ideal: "Your ideal client",
  view: "A list's alert",
};
type Shown = { key: string; what?: string; show: (v: View) => View };
const onMe = (key: string, f: (m: Me) => Partial<Me>): Shown => ({ key, what: WORDS[key.split(":")[0]], show: (v) => (v.me ? { ...v, me: { ...v.me, ...f(v.me) } } : v) });
const onView = (id: string, what: string, f: (v: SavedViewRec) => SavedViewRec): Shown => onMe(`view:${id}:${what}`, (m) => ({ savedViews: (m.savedViews ?? []).map((v) => (v.id === id ? f(v) : v)) }));

export function shownNow(a: Action): Shown | null {
  switch (a.type) {
    case "follow":
      return { key: `follow:${a.companyId}`, what: "A company you follow", show: (v) => ({ ...v, companies: v.companies.map((c) => (c.id === a.companyId && c.following !== a.on ? { ...c, following: a.on } : c)) }) };
    case "settings": {
      for (const k of SAME) {
        const x = a[k];
        if (x !== undefined) return onMe(k, () => ({ [k]: x }));
      }
      const dir = a.fractionals ?? a.partners;
      if (dir !== undefined) return onMe("directory", () => ({ fractionals: dir, partners: dir }));
      if (a.names !== undefined) return onMe("names", (m) => (m.names ? { names: { on: a.names! } } : {}));
      if (a.podNames !== undefined) return onMe("podNames", (m) => (m.pods ? { pods: { ...m.pods, names: a.podNames! } } : {}));
      // Turning it off deletes what was recorded: that waits for the server.
      if (a.steps === true) return onMe("steps", (m) => (m.steps ? { steps: { ...m.steps, on: true } } : {}));
      if (a.ui3Save) return onMe(`save:${a.ui3Save.id}`, (m) => ({ ui3Saved: flip(m.ui3Saved, a.ui3Save!.id, a.ui3Save!.on) }));
      if (a.ui3Hide) return onMe(`hide:${a.ui3Hide.id}`, (m) => ({ ui3Hidden: flip(m.ui3Hidden, a.ui3Hide!.id, a.ui3Hide!.on) }));
      return null;
    }
    case "profile":
      return a.looking !== undefined && Object.keys(a).length === 2 ? onMe("looking", () => ({ looking: a.looking })) : null;
    case "investor":
      if (a.op === "add" || !a.firmId) return null;
      return onMe(`investor:${a.firmId}`, (m) => ({ investors: a.op === "remove" ? (m.investors ?? []).filter((f) => f.id !== a.firmId) : (m.investors ?? []).map((f) => (f.id === a.firmId ? { ...f, rel: a.rel as InvestorRel } : f)) }));
    case "idealDrop":
      return onMe(`ideal:${a.key}:${a.value.toLowerCase()}`, (m) => {
        if (!m.ideal) return {};
        const off = (m.ideal.dropped[a.key] ?? []).filter((x) => !same(x, a.value));
        return { ideal: { ...m.ideal, dropped: { ...m.ideal.dropped, [a.key]: a.on === false ? off : [...off, a.value] } } };
      });
    case "savedView":
      if (!a.id) return null;
      if (a.op === "email") return onView(a.id, "alert", (v) => ({ ...v, email: a.on !== false, ...(v.alert ? { alert: { ...v.alert, email: a.on !== false, on: a.on !== false || (v.alert.slack && v.alert.on) } } : {}) }));
      if (a.op === "alert") {
        const x = a.list?.alert ?? {};
        // Two parts of one alert tapped in a row are both kept: only the same part again takes the older tap's place.
        return onView(a.id, `alert:${Object.keys(x).filter((k) => k !== "on").sort().join() || "on"}`, (v) => {
          // The server sends every view's alert; one just saved here may not have it yet.
          const alert = { ...(v.alert ?? { on: v.email, every: "weekly" as const, email: v.email, slack: v.email, bell: true }), ...x };
          return { ...v, alert, email: alert.on && alert.email };
        });
      }
      return null;
    default:
      return null;
  }
}
