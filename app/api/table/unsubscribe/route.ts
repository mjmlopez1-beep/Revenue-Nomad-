import { NextRequest, NextResponse } from "next/server";
import { clientIp, limited } from "@/lib/rateLimit";
import { unsubscribe, unsubscribeValid } from "@/lib/table";
import { radarLinkMember, setRadarEmail } from "@/lib/radar";
import { FEATURE_NAME, RADAR_EVERY_WHEN } from "@/lib/radar/types";
import { guarded, isBusy, isDown } from "@/lib/apiGuard";
import { LINK_PAGE_CHECK as CHECK, LINK_PAGE_FOOT as FOOT, confirmPageHtml, escHtml as esc, linkPageHtml } from "@/lib/linkPage";

export const dynamic = "force-dynamic";

/**
 * Where the member sets every email: Settings, Notifications (app/post/settings, sec=notif). Signed out, that
 * address opens Sign in with a note, and the emailed sign-in link comes back to it (app/Root.tsx).
 * (It was /?p=notifications, which the new design opens as Workflows.)
 */
const NOTIFICATIONS = "/?p=settings&sec=notif";
const html = (body: string, status: number) => new NextResponse(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

/** One small page in the product's frame: what happened, in a sentence or two, and one way back (`back`, the app's home by default). */
const page = (title: string, body: string, status = 200, back: { href: string; label: string } = { href: "/", label: "Open Merlin" }, foot = FOOT) =>
  html(linkPageHtml(title, `${status === 200 ? CHECK : ""}<h1>${title}</h1>\n<p>${body}</p>\n<a class="btn" href="${back.href}">${back.label}</a>`, foot), status);

/** The link's own address, signature and all: where its confirm button posts. */
const selfAction = (q: URLSearchParams) => `/api/table/unsubscribe?${new URLSearchParams([...q.entries()].filter(([k]) => ["m", "s", "r", "a"].includes(k)))}`;

/** While Merlin cannot serve, the link answers 503 with a page, and nothing is changed. */
const paused = (e: unknown) => (isDown(e) || isBusy(e) ? page("Try this link again in a few minutes", "Merlin is paused while a problem is fixed. Your weekly email setting has not changed yet.", 503) : null);

/** A list alert's email carries r=alert and a=<the alerts>: the link turns those alerts off (lib/notify/events.ts alertOffByLink). */
const isAlert = (q: URLSearchParams) => q.get("r") === "alert";
const ALERTS = "/?p=alerts";
const alertOff = async (q: URLSearchParams) => (await import("@/lib/notify/events")).alertOffByLink(q.get("m"), q.get("a"), q.get("s"));
/** The radar email's link carries r=radar (and its own signature, lib/radar radarSig): it sets the radar's email, not the weekly email. */
const isRadar = (q: URLSearchParams) => q.get("r") === "radar";

/** The monthly "Fractionals to invite" email's link carries r=toinvite and its own signature (lib/inviteMonthly.ts): it stops that email alone. */
const isMonthly = (q: URLSearchParams) => q.get("r") === "toinvite";
const monthly = () => import("@/lib/inviteMonthly");
const MONTHLY_BAD = () => page("That link didn't work", "It may have been cut off in your email. You can turn any email off yourself in Notifications.", 400, { href: NOTIFICATIONS, label: "Open Notifications" });
const monthlyDone = () => page("Fractionals to invite is off", "Merlin won't send you that monthly email again. Turn it back on in Notifications.", 200, { href: NOTIFICATIONS, label: "Open Notifications" });

/** The weekly email on its Sunday schedule and the pod email (lib/cadence/run.ts): r=weekly and r=podpicks, each its own signature and its own switch. */
const schedOf = (q: URLSearchParams): "weekly" | "podpicks" | null => ((r) => (r === "weekly" || r === "podpicks" ? r : null))(q.get("r"));
const sched = () => import("@/lib/cadence/run");
const SCHED: Record<"weekly" | "podpicks", { ask: string; what: string; off: string; done: string }> = {
  weekly: { ask: "Stop the weekly email?", what: "It is Merlin's Sunday email: new roles in your function and what is new on your map. One tap and it stops.", off: "The weekly email is off", done: "Merlin won't send you the weekly email again. Turn it back on in Notifications." },
  podpicks: { ask: "Stop emails about pods?", what: "It is Merlin's monthly email about a pod that fits you. One tap and it stops.", off: "Emails about pods are off", done: "Merlin won't email you about pods that fit again. Turn it back on in Notifications." },
};
const schedDone = (k: "weekly" | "podpicks") => page(SCHED[k].off, SCHED[k].done, 200, { href: NOTIFICATIONS, label: "Open Notifications" });

/**
 * The radar email's unsubscribe page, before anything changes: "Send it weekly instead" first, then
 * "Turn it off". Each is a form that posts back here with do=weekly or do=off. Slack is set apart.
 */
function radarChoice(q: URLSearchParams, now: "daily" | "twice" | "weekly") {
  const action = esc(`/api/table/unsubscribe?${new URLSearchParams({ m: q.get("m") ?? "", s: q.get("s") ?? "", r: "radar" })}`);
  const form = (choice: "weekly" | "off", label: string, ghost: boolean) =>
    `<form method="post" action="${action}"><input type="hidden" name="do" value="${choice}"><button type="submit" class="btn${ghost ? " btn-ghost" : ""}">${label}</button></form>`;
  const weekly = now === "weekly";
  const title = weekly ? `Turn off ${FEATURE_NAME} emails?` : `Fewer ${FEATURE_NAME} emails?`;
  const lead = weekly
    ? `It comes once a week now. ${RADAR_EVERY_WHEN.weekly}`
    : `You can get it once a week instead. ${RADAR_EVERY_WHEN.weekly}`;
  return html(
    linkPageHtml(
      title,
      `<h1>${title}</h1>
<p>${lead}</p>
<p class="sub">Turning the email off doesn't change ${FEATURE_NAME} in Slack.</p>
<div class="acts">
${weekly ? form("off", "Turn it off", false) : `${form("weekly", "Send it weekly instead", false)}\n${form("off", "Turn it off", true)}`}
</div>`,
      `Choose how often each email comes, and what goes to Slack, in <a href="${NOTIFICATIONS}">Notifications</a>.`,
    ),
    200,
  );
}

/** After a choice: what changed, and Notifications for the rest. */
const radarDone = (choice: "weekly" | "off") =>
  choice === "weekly"
    ? page(`${FEATURE_NAME} comes once a week`, `${RADAR_EVERY_WHEN.weekly} ${FEATURE_NAME} in Slack is unchanged. Change either in Notifications.`, 200, { href: NOTIFICATIONS, label: "Open Notifications" })
    : page(`${FEATURE_NAME} emails are off`, `Merlin won't email you ${FEATURE_NAME} again. ${FEATURE_NAME} in Slack, if you connected it, is unchanged. Turn the email back on in Notifications.`, 200, { href: NOTIFICATIONS, label: "Open Notifications" });
const radarBad = () =>
  page("That link didn't work", `It may have been cut off in your email. You can choose how often ${FEATURE_NAME} emails come, or turn them off, in Notifications.`, 400, { href: NOTIFICATIONS, label: "Open Notifications" });

const ALERT_BAD = () => page("That link didn't work", "It may have been cut off in your email. You can turn any alert off yourself in Alerts and workflows.", 400, { href: ALERTS, label: "Open your alerts" });
const WEEKLY_BAD = () => page("That link didn't work", "It may have been cut off in your email. You can turn the weekly email off yourself in Notifications.", 400, { href: NOTIFICATIONS, label: "Open Notifications" });
const alertDone = (names: string[]) =>
  page(names.length === 1 ? `“${esc(names[0])}” is off` : names.length ? "Those alerts are off" : "That alert is off", "Merlin won't send it again. It stays saved, and you can turn it back on in Alerts and workflows.", 200, { href: ALERTS, label: "Open your alerts" });
const weeklyDone = () => page("You're unsubscribed", "Merlin won't send you the weekly email of new open roles again. If you change your mind, turn it back on in Notifications.", 200, { href: NOTIFICATIONS, label: "Open Notifications" });

/**
 * GET ?m=<public member id>&s=<signature>: the unsubscribe link in an email. A GET never changes
 * anything (mail scanners and link previews open every link): it checks the signature, then draws a
 * page with one big button that POSTs back here. No sign-in needed; the signature is the proof. With
 * r=alert, the same for one alert's email. With r=radar, the radar email's page (FEATURE_NAME): the
 * email once a week first, then off (radarChoice), each a POST, and never Slack.
 */
export const GET = guarded(async (req: NextRequest) => {
  if (limited(`unsub:${clientIp(req)}`, 30, 60_000)) return page("Too many tries in one minute", "Wait a minute, then open the link from your email again.", 429);
  const q = req.nextUrl.searchParams;
  if (isAlert(q)) {
    if (!(await (await import("@/lib/notify/events")).alertLinkValid(q.get("m"), q.get("a"), q.get("s")))) return ALERT_BAD();
    const many = (q.get("a") ?? "").split(",").filter(Boolean).length > 1;
    return html(
      confirmPageHtml({
        title: many ? "Turn these alerts off?" : "Turn this alert off?",
        body: `Merlin stops sending ${many ? "them" : "it"}. ${many ? "They stay" : "It stays"} saved, and you can turn ${many ? "them" : "it"} back on in Alerts and workflows.`,
        button: many ? "Turn them off" : "Turn it off",
        action: selfAction(q),
        keep: "Nothing has changed yet. To keep it on, close this page.",
      }),
      200,
    );
  }
  if (isRadar(q)) {
    const who = await radarLinkMember(q.get("m"), q.get("s"));
    if (!who) return radarBad();
    if (who.email === "off") return page(`${FEATURE_NAME} emails are off`, `Merlin won't email you ${FEATURE_NAME}. Turn it back on, or choose how often it comes, in Notifications.`, 200, { href: NOTIFICATIONS, label: "Open Notifications" });
    return radarChoice(q, who.email);
  }
  const kind = schedOf(q);
  if (kind) {
    if (!(await (await sched()).schedStopValid(q.get("m"), q.get("s"), kind))) return MONTHLY_BAD();
    return html(confirmPageHtml({ title: SCHED[kind].ask, body: SCHED[kind].what, button: "Stop this email", action: selfAction(q), keep: "Nothing has changed yet. To keep the email, close this page.", foot: `Choose every email Merlin sends you in <a href="${NOTIFICATIONS}">Notifications</a>.` }), 200);
  }
  if (isMonthly(q)) {
    if (!(await (await monthly()).monthlyStopValid(q.get("m"), q.get("s")))) return MONTHLY_BAD();
    return html(
      confirmPageHtml({
        title: "Stop Fractionals to invite?",
        body: "It is Merlin's monthly email of fractionals you know who aren't on Merlin yet. One tap and it stops.",
        button: "Stop this email",
        action: selfAction(q),
        keep: "Nothing has changed yet. To keep the email, close this page.",
        foot: `Choose every email Merlin sends you in <a href="${NOTIFICATIONS}">Notifications</a>.`,
      }),
      200,
    );
  }
  if (!(await unsubscribeValid(q.get("m"), q.get("s")))) return WEEKLY_BAD();
  return html(
    confirmPageHtml({
      title: "Stop the weekly email?",
      body: "It is Merlin's weekly email of new open roles. One tap and it stops.",
      button: "Unsubscribe",
      action: selfAction(q),
      keep: "Nothing has changed yet. To keep the email, close this page.",
      foot: `Choose every email Merlin sends you in <a href="${NOTIFICATIONS}">Notifications</a>.`,
    }),
    200,
  );
}, paused);

/**
 * POST to the same address: the only way anything changes. Three senders: the confirm button on the
 * page above (do=confirm: answers with a page), the radar page's choice (do=weekly or do=off: a page),
 * and the one-click unsubscribe a mail app sends when the member presses its own unsubscribe button
 * (the emails carry List-Unsubscribe and List-Unsubscribe-Post; no page, the mail app only reads the
 * status). The signature in the address is the proof each time. For the radar, one-click turns the
 * email off (not Slack).
 */
export const POST = guarded(async (req: NextRequest) => {
  if (limited(`unsub:${clientIp(req)}`, 30, 60_000)) return new NextResponse(null, { status: 429 });
  const q = req.nextUrl.searchParams;
  const form = await req.formData().catch(() => null);
  const picked = form?.get("do");
  if (isRadar(q) && (picked === "weekly" || picked === "off")) {
    if (!(await setRadarEmail(q.get("m"), q.get("s"), picked))) return radarBad();
    return radarDone(picked);
  }
  if (picked === "confirm" && !isRadar(q)) {
    if (isAlert(q)) {
      const names = await alertOff(q);
      return names ? alertDone(names) : ALERT_BAD();
    }
    const kind = schedOf(q);
    if (kind) return (await (await sched()).schedStop(q.get("m"), q.get("s"), kind)) ? schedDone(kind) : MONTHLY_BAD();
    if (isMonthly(q)) return (await (await monthly()).monthlyStop(q.get("m"), q.get("s"))) ? monthlyDone() : MONTHLY_BAD();
    return (await unsubscribe(q.get("m"), q.get("s"))) ? weeklyDone() : WEEKLY_BAD();
  }
  const one = schedOf(q);
  const done = one ? await (await sched()).schedStop(q.get("m"), q.get("s"), one) : isAlert(q) ? !!(await alertOff(q)) : isMonthly(q) ? await (await monthly()).monthlyStop(q.get("m"), q.get("s")) : isRadar(q) ? await setRadarEmail(q.get("m"), q.get("s"), "off") : await unsubscribe(q.get("m"), q.get("s"));
  return new NextResponse(null, { status: done ? 200 : 400, headers: { "cache-control": "no-store" } });
}, paused);
