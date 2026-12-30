/**
 * One line in the log as the server starts (lib/table.ts, the web process), counts only: Free members with Slack connected, how
 * many of them Crystal Ball's morning run wrote a Slack post down for that their plan never sent (until Dec 30, 2026), and how
 * many of those have the email off, so nothing reached them. The alert log it reads keeps ALERT_LOG_DAYS days.
 */
import { gated } from "../plan";
import type { State } from "../table";
import { radarPrefs } from "./types";

export function slackMarksLine(s: State, nowMs = Date.now()): string {
  let free = 0;
  let marked = 0;
  let off = 0;
  for (const [id, m] of Object.entries(s.integrations?.members ?? {})) {
    if (!m.slack || m.slack.broken || s.closures?.[id]) continue;
    const rec = s.billing?.members[id];
    if (!gated(rec, nowMs)) continue;
    free++;
    const ended = Math.max(0, ...[rec?.trialEndsAt, rec?.proUntil].map((x) => Date.parse(x ?? "") || 0));
    if (!(s.alertLog?.[id] ?? []).some((r) => r.alert === "radar" && r.channel === "slack" && Date.parse(r.at) > ended)) continue;
    marked++;
    if (radarPrefs(s.profiles[id]).email === "off") off++;
  }
  return `Crystal Ball in Slack on Free: ${free} members connected, ${marked} with a post written down that never went, ${off} of those with the email off`;
}
