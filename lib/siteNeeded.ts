/** Said when a new company was typed as a person's name, a number or half a web address (lib/clientNames.ts): in Money and in every form that adds one. */
export const SITE_NEEDED = "Add their website so Merlin knows the company.";
/** Said when what was typed for its website is nobody's: gmail.com, or linkedin.com alone. */
export const OWN_SITE = "Add the company's own website, like company.com.";
/** An add came back asking for the website. */
export const asksForSite = (say: string | undefined): boolean => say === SITE_NEEDED || say === OWN_SITE;
