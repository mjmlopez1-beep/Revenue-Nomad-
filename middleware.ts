import { NextResponse, type NextRequest } from "next/server";
import { SKIN_COOKIE, skinMode } from "./lib/skin";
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
  // The new brand (RN_SKIN, lib/skin.ts): the page learns before any answer arrives which landing page to draw.
  // On: everyone. Optin: only a browser that asked for the preview (/?skin=1, dropped by /?skin=0). Off: no cookie, as before.
  const mode = skinMode();
  const ask = req.nextUrl.searchParams.get("skin");
  const has = req.cookies.get(SKIN_COOKIE)?.value === "1";
  const want = mode === "on" || (mode === "optin" && (ask === "1" || (has && ask !== "0")));
  if (want && !has) res.cookies.set(SKIN_COOKIE, "1", { sameSite: "lax", path: "/", secure: (req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "")) === "https" });
  else if (!want && req.cookies.has(SKIN_COOKIE)) res.cookies.delete(SKIN_COOKIE);
  return res;
}

/**
 * Every page (the root address, the beta link that draws the same page, the public and signing pages, the 404), so the
 * brand's cookie is there for each one's first paint (app/layout.tsx). Not the API, Next's files or the static files
 * (anything with a dot). In the Node.js server, as everything else.
 */
export const config = { matcher: ["/", "/((?!api/|_next/|.*\\.).*)"], runtime: "nodejs" };
