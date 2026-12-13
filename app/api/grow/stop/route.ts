import { NextResponse } from "next/server";
import { stopMail, stopMailKnown } from "@/lib/grow";
import { LINK_PAGE_CHECK, confirmPageHtml, linkPageHtml } from "@/lib/linkPage";

export const dynamic = "force-dynamic";

/**
 * "Don't email me again" in an invite or its reminder (/api/grow/stop?i=<invite id>). The address
 * goes on Merlin's never-email list as a one-way hash: no member can invite it again by email, and
 * nothing already waiting is sent.
 *
 * A GET never changes anything (mail scanners and link previews open every link in an email): it
 * checks the invite is on file, then draws a page with one big button. Only a POST acts: that
 * button (do=confirm, answered with a page) and the one-click unsubscribe mail apps send (answered
 * with JSON and a status).
 */
const idOf = (req: Request) => (new URL(req.url).searchParams.get("i") ?? "").slice(0, 64);

const html = (body: string, status: number) => new NextResponse(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
const ended = () =>
  html(linkPageHtml("This link has ended", `<h1>This link has ended</h1>\n<p>Nothing was changed. If an invite from Merlin reaches you again, use the link in that email.</p>\n<a class="btn" href="/">Open Merlin</a>`), 404);
const done = (collab: boolean) =>
  collab
    ? html(linkPageHtml("Nobody will invite you again", `${LINK_PAGE_CHECK}<h1>Nobody will invite you again</h1>\n<p>No member can invite you to Merlin from now on, by email or any other way.</p>\n<a class="btn" href="/">See what Merlin is</a>`), 200)
    : html(linkPageHtml("Merlin won't email you again", `${LINK_PAGE_CHECK}<h1>Merlin won't email you again</h1>\n<p>No member can invite you by email from now on, and nothing already on its way is sent.</p>\n<a class="btn" href="/">See what Merlin is</a>`), 200);

/*
 * An Invite to collaborate's "Don't invite me again" (lib/growMail.ts collabEmail): the same one tap, and it holds for
 * the person too, so no member can invite them again in any way (lib/grow.ts stopMail, GrowState.noInvite).
 */
export async function GET(req: Request) {
  const id = idOf(req);
  const kind = id ? await stopMailKnown(id) : false;
  if (!kind) return ended();
  const collab = kind === "collab";
  return html(
    confirmPageHtml({
      title: collab ? "Stop invites from Merlin?" : "Stop emails from Merlin?",
      body: collab
        ? "One tap and no member can invite you to Merlin again, by email or any other way."
        : "One tap and Merlin never emails this address again. No member can invite you by email after that.",
      button: collab ? "Don't invite me again" : "Don't email me again",
      action: `/api/grow/stop?${new URLSearchParams({ i: id })}`,
      keep: "Nothing has changed yet. To leave things as they are, close this page.",
    }),
    200,
  );
}

export async function POST(req: Request) {
  const id = idOf(req);
  const form = await req.formData().catch(() => null);
  const kind = id ? await stopMailKnown(id) : false;
  const ok = id ? await stopMail(id) : false;
  // The page's own button answers with a page; a mail app's one-click unsubscribe reads only the status.
  if (form?.get("do") === "confirm") return ok ? done(kind === "collab") : ended();
  return NextResponse.json({ ok }, { status: ok ? 200 : 404 });
}
