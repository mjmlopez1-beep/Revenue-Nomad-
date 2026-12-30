/**
 * Reads one page: the signed-in member's own public Revenue Nomad profile. Its address is the one Revenue Nomad itself gave for
 * their sign-in email (State.rnlink data.profileUrl), or the one they pasted in set-up (./pasted.ts, which adds nothing from a
 * page that names someone else). Never a search.
 *
 * One request behind robots.txt, by lib/about/fetch.ts's own rules (public addresses only, every hop checked, 8 seconds, html
 * only), at most PAGE_BYTES, and it has to end on revenuenomad.com. The page's text is held while it is read, and goes
 * nowhere: the log says one word about how it went.
 *
 * Tests only: with RN_SCAN_TEST=1 and RN_PLATFORM_BASE on this machine, the same path is read there instead.
 */
import { fetchPageAt, fetchRobotsTxt, robotsAllowsPath, testAllowance, type FetchOpts } from "../about/fetch";
import { rnBase } from "./client";
import { rnProfileUrl } from "./model";
import { readRnPage, shownOnly, type PageBlock } from "./page";

const PAGE_BYTES = 2 * 1024 * 1024;

export type PageRead = { outcome: "read"; blocks: PageBlock[] } | { outcome: "nothing" } | { outcome: "later" };
const say = (o: PageRead): PageRead => (console.log(`rnpage outcome=${o.outcome}`), o);

/** `shown`: only what the page shows anyone (./page.ts shownOnly), for a page nothing but its link vouches for. */
export async function readProfilePage(profileUrl: string | null | undefined, how: { shown?: boolean } = {}): Promise<PageRead> {
  const own = rnProfileUrl(profileUrl);
  if (!own) return say({ outcome: "nothing" });
  const url = new URL(own);
  url.search = "";
  url.hash = "";
  let allow: FetchOpts["allow"] = undefined;
  const local = process.env.RN_SCAN_TEST === "1" ? new URL(rnBase()) : null;
  if (local?.protocol === "http:") {
    url.protocol = "http:";
    url.host = local.host;
    allow = { loopback: true, port: Number(local.port) };
  } else if (testAllowance()) return say({ outcome: "later" });
  const o: FetchOpts = { allow, sameSite: true, maxBytes: PAGE_BYTES };
  const robotsCheck = async (u: URL) => {
    const txt = await fetchRobotsTxt(u, o);
    return txt === null || robotsAllowsPath(txt, u.pathname);
  };
  const p = await fetchPageAt(url.href, { ...o, robotsCheck });
  if (!p.ok) return say({ outcome: p.kind === "failed" && !/^http 4/.test(p.reason) ? "later" : "nothing" });
  if (p.truncated || (!local && !rnProfileUrl(p.url))) return say({ outcome: "nothing" });
  let blocks: PageBlock[] = [];
  try {
    blocks = readRnPage(p.html);
    blocks = how.shown ? shownOnly(blocks, p.html) : blocks.filter((b) => b.jobs.length);
  } catch {
    /* a page that can't be read is nothing found */
  }
  return say(blocks.length ? { outcome: "read", blocks } : { outcome: "nothing" });
}
