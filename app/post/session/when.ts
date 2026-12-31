/** When the guided first session leads Home. Apart from its screens, so Home reads it without their code. */
import type { Stop } from "@/lib/session";
import type { Me } from "@/lib/tableTypes";

/** What Home is for them now: a stop to ask for, the website, or null (today's Home). The LinkedIn file is asked for after the last page too, once it can be ready. */
export function sessionHome(me: Me): { ask: Stop; /** Put off on an earlier day: one card, over today's Home. */ again?: true } | { site: true } | null {
  const s = me.session;
  if (!s) return null;
  if (s.next && !s.done) return { ask: s.next };
  if (s.next === "people" && me.linkedinRequestedAt) return { ask: "people" };
  if (s.back) return { ask: s.back, again: true };
  return s.site && me.visitors ? { site: true } : null;
}
