import { NextResponse } from "next/server";
import { claimStop, claimStopKnown } from "@/lib/claimPilot";
import { LINK_PAGE_CHECK, confirmPageHtml, linkPageHtml } from "@/lib/linkPage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * "Don't email me again" in a "Claim your seat" email (/api/claim-mail/stop?i=<the pilot's key>, lib/claimPilot.ts).
 * The address goes on Merlin's never-email list as a one-way hash: no pilot email and no member's emailed invite
 * reaches it again.
 *
 * A GET never changes anything (mail scanners and link previews open every link): it checks the email is on file and
 * draws a page with one big button. Only a POST acts: that button (do=confirm, answered with a page) and the one-click
 * unsubscribe mail apps send (List-Unsubscribe-Post, answered with JSON and a status).
 */
const idOf = (req: Request) => (new URL(req.url).searchParams.get("i") ?? "").slice(0, 64);
const html = (body: string, status: number) => new NextResponse(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
const ended = () =>
  html(linkPageHtml("This link has ended", `<h1>This link has ended</h1>\n<p>Nothing was changed. If an email from Merlin reaches you again, use the link in that email.</p>\n<a class="btn" href="/">Open Merlin</a>`), 404);
const done = () =>
  html(linkPageHtml("Merlin won't email you again", `${LINK_PAGE_CHECK}<h1>Merlin won't email you again</h1>\n<p>Merlin never emails this address again, and no member can invite you by email.</p>\n<a class="btn" href="/">See what Merlin is</a>`), 200);

export async function GET(req: Request) {
  const id = idOf(req);
  if (!id || !(await claimStopKnown(id))) return ended();
  return html(
    confirmPageHtml({
      title: "Stop emails from Merlin?",
      body: "One tap and Merlin never emails this address again. No member can invite you by email after that.",
      button: "Don't email me again",
      action: `/api/claim-mail/stop?${new URLSearchParams({ i: id })}`,
      keep: "Nothing has changed yet. To leave things as they are, close this page.",
    }),
    200,
  );
}

export async function POST(req: Request) {
  const id = idOf(req);
  const form = await req.formData().catch(() => null);
  const ok = id ? await claimStop(id) : false;
  if (form?.get("do") === "confirm") return ok ? done() : ended();
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
