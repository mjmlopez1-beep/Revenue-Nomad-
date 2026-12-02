/**
 * What the root page's server HTML draws before any script runs (app/page.tsx, app/beta/page.tsx, app/Root.tsx):
 *
 *   "member"   the browser holds a sign-in cookie: the app's frame (no flash of the landing page).
 *   "landing"  a visitor without one, with the new brand's landing page on (RN_SKIN, as middleware.ts decides):
 *              the landing page itself, its words in the HTML (hero, story chapters, rates, plans, questions,
 *              footer), so the first paint, crawlers and link previews have them. The 3D story and the
 *              counts hydrate on top.
 *   null       anything else: the loading frame, as before (today's landing page, and links that do
 *              something first: a sign-in link ?k=, a used email link ?in=, a message ?p=messages, a radar
 *              day ?sig=, a claimed profile ?welcome=, the account notes ?closed= and ?restore=).
 *
 * The cookie only says one is there; who the member is stays the API's to decide (lib/table.ts).
 */
import { skinMode, SKIN_COOKIE } from "./skin";

export type RootStart = "member" | "landing" | null;
export type SearchParams = Record<string, string | string[] | undefined>;

/** Query keys that make the page do something before it can show the landing page. */
export const ACTS_FIRST = ["k", "in", "sig", "welcome", "closed", "restore"] as const;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function rootStart(q: SearchParams, cookie: (name: string) => string | undefined): RootStart {
  if (cookie("rn_table")) return "member";
  const mode = skinMode();
  const ask = one(q.skin);
  const skin = mode === "on" || (mode === "optin" && (ask === "1" || (cookie(SKIN_COOKIE) === "1" && ask !== "0")));
  if (!skin) return null;
  if (ACTS_FIRST.some((k) => q[k] !== undefined) || one(q.p) === "messages") return null;
  return "landing";
}
