import { casePagesOn } from "../proof/flag";

/**
 * "Connect my website" (RN_SITE_CONNECT=1, off by default, and only with RN_CASE_PAGES): Case studies in the menu of the member's own
 * website. Off, every address of it answers "not found" and no screen offers it.
 */
export const siteConnectOn = (): boolean => casePagesOn() && /^(1|on|true)$/i.test((process.env.RN_SITE_CONNECT ?? "").trim());
/**
 * While Merlin is tried on one website: the only addresses it may connect, with commas (RN_SITE_ONLY). Empty: any member's own.
 * Another website is refused before anything on it changes.
 */
export const siteLet = (hosts: readonly string[]): boolean => {
  const only = (process.env.RN_SITE_ONLY ?? "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
  return !only.length || (hosts.length > 0 && hosts.every((h) => only.includes(h)));
};
