/**
 * The beta link in this browser: merlin.revenuenomad.com/beta (and ?src=<tag>, where it was shared).
 * Root keeps it (keepBeta) until the visitor joins; the join form sends it (betaNow) and then forgets
 * it (dropBeta), so a later join in the same browser without the link is a normal one. It lasts
 * BETA_KEEP_DAYS. Kept in memory too, for a browser that blocks storage. Never a name or an email.
 */
const KEY = "tp_beta";
const BETA_KEEP_DAYS = 30;
const DAY = 86_400_000;
type Beta = { src?: string };
let mem: (Beta & { at: number }) | null = null;

const cleanSrc = (v: string | null) => (v ?? "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);

/** The address is the beta link (/beta): keep it, with its ?src= tag. True when it was. */
export function keepBeta(url: URL): boolean {
  if (url.pathname.replace(/\/+$/, "") !== "/beta") return false;
  const src = cleanSrc(url.searchParams.get("src"));
  mem = { ...(src ? { src } : {}), at: Date.now() };
  try {
    localStorage.setItem(KEY, JSON.stringify(mem));
  } catch {}
  return true;
}

/** The beta mark for a join, or null: this browser came through the beta link in the last BETA_KEEP_DAYS. */
export function betaNow(): Beta | null {
  let x = mem;
  if (!x)
    try {
      const raw = localStorage.getItem(KEY);
      x = raw ? (JSON.parse(raw) as Beta & { at: number }) : null;
    } catch {
      x = null;
    }
  if (!x || typeof x.at !== "number" || Date.now() - x.at > BETA_KEEP_DAYS * DAY) return null;
  return x.src ? { src: cleanSrc(x.src) } : {};
}

/** Joined: the mark has done its job. */
export function dropBeta(): void {
  mem = null;
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
