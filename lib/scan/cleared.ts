/**
 * Which open roles may be shown again in ChatGPT (owner, Dec 28, 2026: "only show the cleared jobs in ChatGPT").
 *
 * A role is cleared only when it came from a source that lets others show its listings:
 *   - the company's own public job feed (Greenhouse, Lever, Ashby and the other applicant tracking systems) or its own website;
 *   - We Work Remotely and Remote OK, which ask for their name and a link back (boardCredit).
 * Every other board is not, and neither is a role whose source Merlin can't tell. When unsure: not cleared.
 *
 * Claude, and Merlin itself, show every role. Pure: no I/O. Which roles on file are left out is lib/scan/clearedOnFile.ts.
 */

/** What Merlin holds about where a role came from. */
export interface RoleSource {
  /** The scan's name for the source that listed it ("remoteok", "careers:greenhouse"). "seed", or nothing: not said. */
  source?: string | null;
  /** Every other source that ever listed it. */
  sources?: readonly string[] | null;
  /** The posting's link, and every other link the role was listed under. */
  url?: string | null;
  urls?: readonly (string | null | undefined)[] | null;
  /** Where it was found, when Merlin has no link to share for it (lib/noLink.ts). */
  hiddenUrl?: string | null;
  /** The company's own website. */
  site?: string | null;
}

/** Boards that let others show their listings, by the scan's name, with the name they ask to be credited by. */
const BOARDS: readonly { source: string; hosts: readonly string[]; name: string }[] = [
  { source: "weworkremotely", hosts: ["weworkremotely.com"], name: "We Work Remotely" },
  { source: "remoteok", hosts: ["remoteok.com", "remoteok.io"], name: "Remote OK" },
];
/** Applicant tracking systems a company publishes its own jobs on, by the scan's name (a "careers:" before it or not) and where the jobs are. */
const FEEDS: Readonly<Record<string, readonly string[]>> = {
  greenhouse: ["greenhouse.io", "grnh.se"],
  lever: ["lever.co"],
  ashby: ["ashbyhq.com"],
  workable: ["workable.com"],
  smartrecruiters: ["smartrecruiters.com"],
  recruitee: ["recruitee.com"],
  personio: ["personio.de", "personio.com"],
  breezy: ["breezy.hr"],
  teamtailor: ["teamtailor.com"],
  jazzhr: ["applytojob.com", "jazzhr.com"],
  bamboohr: ["bamboohr.com"],
  pinpoint: ["pinpointhq.com"],
  rippling: ["rippling.com"],
};
/** Sites that list many companies' jobs: never a company's own site, whatever is on file as its website. */
const NOT_CLEARED_HOSTS: readonly string[] = [
  "fractionaljobs.io", "findfractionaljobs.com", "remotive.com", "remotive.io", "freehire.me", "hirebase.org", "linkedin.com", "indeed.com", "glassdoor.com", "ziprecruiter.com", "wellfound.com", "angel.co",
  "reddit.com", "ycombinator.com", "workatastartup.com", "upwork.com", "toptal.com", "google.com",
];
const FEED_HOSTS = Object.values(FEEDS).flat();
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "ac", "gov", "edu"]);

function hostOf(raw: string | null | undefined): string | null {
  const t = String(raw ?? "").trim();
  if (!t) return null;
  try {
    const h = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`).hostname.toLowerCase().replace(/\.$/, "");
    return h.includes(".") ? h : null;
  } catch {
    return null;
  }
}
const at = (host: string, hosts: readonly string[]) => hosts.some((h) => host === h || host.endsWith(`.${h}`));
/** "careers.acme.co.uk" -> "acme.co.uk". */
function registrable(host: string): string {
  const p = host.split(".");
  return p.slice(p.length >= 3 && p[p.length - 1].length === 2 && SECOND_LEVEL.has(p[p.length - 2]) ? -3 : -2).join(".");
}

/** The link is on a cleared board, a company's own job feed, or the company's own website. */
function linkCleared(url: string, site: string | null | undefined): boolean {
  const host = hostOf(url);
  if (!host || at(host, NOT_CLEARED_HOSTS)) return false;
  if (at(host, FEED_HOSTS) || BOARDS.some((b) => at(host, b.hosts))) return true;
  const own = hostOf(site);
  return !!own && !at(own, NOT_CLEARED_HOSTS) && registrable(own) === registrable(host);
}

/**
 * The role may be shown in ChatGPT. Every source that ever listed it has to be a cleared one, and so does every link it was
 * listed under: a role also listed on a board that is not cleared may hold that board's title, rate or hours. With no source said, the links decide.
 */
export function sourceCleared(role: RoleSource): boolean {
  // No link to share: never cleared, whichever source or supplier listed it (owner, Dec 28, 2026).
  if (String(role.hiddenUrl ?? "").trim() && !String(role.url ?? "").trim()) return false;
  const links = [role.url, role.hiddenUrl, ...(role.urls ?? [])].map((u) => String(u ?? "").trim()).filter(Boolean);
  const said = [role.source, ...(role.sources ?? [])].map((x) => String(x ?? "").trim().toLowerCase().replace(/^careers:/, "")).filter((x) => x && x !== "seed");
  if (said.some((name) => !BOARDS.some((b) => b.source === name) && !Object.hasOwn(FEEDS, name))) return false;
  if (!said.length && !links.length) return false;
  return links.every((u) => linkCleared(u, role.site));
}

/** The name to give beside a posting's link, for the two boards that ask for it. Null for any other link. */
export function boardCredit(url: string | null | undefined): string | null {
  const host = hostOf(url);
  return (host && BOARDS.find((b) => at(host, b.hosts))?.name) || null;
}
