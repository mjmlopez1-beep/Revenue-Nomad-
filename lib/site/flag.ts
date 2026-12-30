import { casePagesOn } from "../proof/flag";

/**
 * "Connect my website" (RN_SITE_CONNECT=1, off by default, and only with RN_CASE_PAGES): Case studies in the menu of the member's own
 * website. Off, every address of it answers "not found" and no screen offers it.
 */
export const siteConnectOn = (): boolean => casePagesOn() && /^(1|on|true)$/i.test((process.env.RN_SITE_CONNECT ?? "").trim());
/**
 * While Merlin is tried on one website: every address of that website, with commas (RN_SITE_ONLY; on Webflow its own domains and its
 * webflow.io one). Empty: any member's own. A website with an address that is not named is refused before anything on it changes; the
 * log says how many are missing, never which.
 */
export const siteLet = (hosts: readonly string[]): boolean => {
  const only = (process.env.RN_SITE_ONLY ?? "").toLowerCase().split(",").map((x) => x.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean);
  const out = only.length ? hosts.filter((h) => !only.includes(h)).length : 0;
  if (out) console.error(`website: RN_SITE_ONLY leaves out ${out} of ${hosts.length} addresses`);
  return !only.length || (hosts.length > 0 && !out);
};
