import { NextResponse, type NextRequest } from "next/server";
import { movedTo } from "./lib/oldAddress";
import { OLD_SKIN_COOKIE } from "./lib/skin";
import { HOSTED, proofHost } from "./lib/proof/host";
import { countVisit, isPublicPageView } from "./lib/visits";

/**
 * The page itself (the root address) says whether this browser holds a sign-in cookie, so the app
 * knows on a first visit what a returning member's browser remembers (tp_member, app/Root.tsx):
 * a member gets Home's small first screen (GET ?first=1) before the whole table, not the table
 * first. The sign-in cookie (rn_table) can't be read by the page, so a second one says only that it
 * is there: SIGNED_IN_COOKIE=1, set while rn_table is there and taken off when it is not. It names
 * nobody and opens nothing; the server still decides who the member is from rn_table alone.
 *
 * A browser without the sign-in cookie, and without this one, gets the page exactly as before.
 * The page stays built ahead of time: only this header changes.
 */
export const SIGNED_IN_COOKIE = "rn_in";

export function middleware(req: NextRequest) {
  // A member's own address (lib/proof/host.ts, RN_PROOF_DOMAINS): their public pages and nothing else of Merlin.
  const own = proofHost(req);
  if (own) return NextResponse.rewrite(new URL(`/proof/${HOSTED}/${own}${req.nextUrl.pathname.replace(/\/+$/, "")}${req.nextUrl.search}`, req.url));
  // A page opened on the host's own address goes to Merlin's, whole: the path and everything after it (sign-in, case and signing links).
  const moved = req.method === "GET" || req.method === "HEAD" ? movedTo(req) : null;
  if (moved) return NextResponse.redirect(`${moved.origin}${req.nextUrl.pathname}${req.nextUrl.search}`, { status: 308, headers: { "cache-control": "no-store" } });
  const res = NextResponse.next();
  const signedIn = !!req.cookies.get("rn_table")?.value;
  // Pilot metrics' visits (lib/visits.ts): a public page viewed by a browser that isn't signed in adds 1 to today's total. Nothing else is kept.
  if (isPublicPageView({ method: req.method, header: (n) => req.headers.get(n), signedIn, rsc: req.nextUrl.searchParams.has("_rsc") })) countVisit();
  const said = req.cookies.get(SIGNED_IN_COOKIE)?.value === "1";
  if (signedIn && !said)
    res.cookies.set(SIGNED_IN_COOKIE, "1", {
      sameSite: "lax",
      path: "/",
      secure: (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")) === "https",
    });
  else if (!signedIn && req.cookies.has(SIGNED_IN_COOKIE)) res.cookies.delete(SIGNED_IN_COOKIE);
  // The brand's old switch (RN_SKIN) kept a cookie for the first paint; the brand is the only look now, so it goes.
  if (req.cookies.has(OLD_SKIN_COOKIE)) res.cookies.delete(OLD_SKIN_COOKIE);
  return res;
}

/**
 * Every page (the root address, the beta link that draws the same page, the public and signing pages, the 404). Not the API, Next's files or the static files
 * (anything with a dot). In the Node.js server, as everything else.
 */
export const config = { matcher: ["/", "/((?!api/|_next/|.*\\.).*)"], runtime: "nodejs" };
