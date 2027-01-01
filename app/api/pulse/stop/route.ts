import { NextResponse } from "next/server";
import { LINK_PAGE_CHECK, escHtml, linkPageHtml } from "@/lib/linkPage";
import { pulseOn } from "@/lib/pulse/flags";
import { setStopped, stopKnown } from "@/lib/pulse/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * "Stop these emails" in a client's weekly email (lib/pulse/mail.ts), for a person with no account: /api/pulse/stop?t=<their key>.
 *
 * One tap on the link is all it takes: the page it opens stops the emails by itself, and offers to start them again. A GET alone
 * changes nothing (mail scanners and link previews open every link): the page asks with a POST once someone is looking at it,
 * and a browser with no scripts gets a button. The one-click unsubscribe of mail apps (List-Unsubscribe-Post) is a POST too,
 * answered with JSON.
 */
const keyOf = (req: Request) => (new URL(req.url).searchParams.get("t") ?? "").slice(0, 64);
const html = (body: string, status: number) => new NextResponse(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
const FOOT = "Merlin sends these emails for the person you work with.";
const ended = () => html(linkPageHtml("This link has ended", `<h1>This link has ended</h1>\n<p>Reply to the email to ask its sender to stop.</p>`, FOOT), 404);
const form = (t: string, go: string, label: string, big: boolean) =>
  `<form class="confirm" method="post" action="${escHtml(`/api/pulse/stop?${new URLSearchParams({ t })}`)}"><input type="hidden" name="do" value="${go}"><button type="submit" class="btn btn-big${big ? "" : " btn-ghost"}">${label}</button></form>`;
const stopped = (t: string, from: string) => html(linkPageHtml("The weekly emails are stopped", `${LINK_PAGE_CHECK}<h1>The weekly emails from ${escHtml(from)} are stopped</h1>\n${form(t, "start", "Start them again", false)}`, FOOT), 200);
const started = (t: string, from: string) => html(linkPageHtml("The weekly emails are on", `${LINK_PAGE_CHECK}<h1>The weekly emails from ${escHtml(from)} are on</h1>\n${form(t, "stop", "Stop these emails", false)}`, FOOT), 200);

export async function GET(req: Request) {
  if (!pulseOn()) return new NextResponse(null, { status: 404, headers: { "cache-control": "no-store" } });
  const t = keyOf(req);
  const x = t ? await stopKnown(t) : null;
  if (!x) return ended();
  if (x.stopped) return stopped(t, x.from);
  // Sent by the page itself once a person has it in front of them; the button is there either way.
  const self = `<script>(function(){var f=document.forms[0],n=0;function go(){if(n||navigator.webdriver||document.visibilityState!=="visible")return;n=1;f.submit()}setTimeout(go,150);document.addEventListener("visibilitychange",go)})()</script>`;
  return html(linkPageHtml("Stop the weekly emails", `<h1>Stop the weekly emails from ${escHtml(x.from)}</h1>\n${form(t, "stop", "Stop these emails", true)}${self}`, FOOT), 200);
}

export async function POST(req: Request) {
  if (!pulseOn()) return new NextResponse(null, { status: 404, headers: { "cache-control": "no-store" } });
  const t = keyOf(req);
  const b = await req.formData().catch(() => null);
  const act = b?.get("do");
  const ok = t ? await setStopped(t, act !== "start") : false;
  if (act !== "stop" && act !== "start") return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
  const x = ok ? await stopKnown(t) : null;
  if (!x) return ended();
  return x.stopped ? stopped(t, x.from) : started(t, x.from);
}
