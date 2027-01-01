/**
 * Fractional firms and collectives: website domains whose people work as fractional, interim or part-time leaders.
 * An address at one of these says the person is likely a fractional (lib/fractionalSignals.ts domainSignal). Public
 * firms only, never a person. Add a firm here by its website's domain, lowercase, without "www.".
 *
 * At run time the list is joined by the firms Merlin's own record holds for seat holders (Seed.ownSites: the firm
 * website a seat holder's record links to, lib/grow.ts firmDomainsOf). Those stay on the server and are never listed.
 *
 * Not here: talent marketplaces and staffing agencies (their own staff write from the domain, not the fractionals).
 */
export const FRACTIONAL_FIRM_DOMAINS: readonly string[] = [
  "chiefoutsiders.com",
  "salesxceleration.com",
  "preferredcfo.com",
  "gofractional.com",
  "cfoshare.org",
  "vcfo.com",
  "pivotcfo.com",
  "marketri.com",
];

/** Words in a firm's name that say it is an advisory practice (a fractional's own firm, most often). */
export const PRACTICE_WORDS = ["advisory", "advisors", "advisers", "partners", "consulting", "consultants", "collective", "group", "strategies", "strategy", "solutions", "ventures", "growth", "cfo", "cmo", "cro", "coo", "cto", "gtm", "revops"] as const;
