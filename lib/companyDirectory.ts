/**
 * A small, bundled directory of well-known companies and their websites, for the company field's
 * suggestions ("sale" offers Salesforce, salesforce.com). It ships with the app, so nothing a member
 * types leaves Merlin for a suggestion, and it never says which companies are on Merlin: it is a
 * public list of companies, not Merlin's data. A company that isn't here is typed in full and taken
 * as it is (CLAUDE.md: never refuse a reasonable entry).
 */

/** [name, website host]. Keep hosts bare: no scheme, no www. */
const RAW: [string, string][] = [
  // Software and SaaS
  ["Salesforce", "salesforce.com"], ["Slack", "slack.com"], ["Notion", "notion.so"], ["HubSpot", "hubspot.com"], ["Zendesk", "zendesk.com"],
  ["Atlassian", "atlassian.com"], ["Asana", "asana.com"], ["Monday.com", "monday.com"], ["Airtable", "airtable.com"], ["Figma", "figma.com"],
  ["Canva", "canva.com"], ["Dropbox", "dropbox.com"], ["Box", "box.com"], ["DocuSign", "docusign.com"], ["Zoom", "zoom.us"],
  ["Twilio", "twilio.com"], ["Okta", "okta.com"], ["Snowflake", "snowflake.com"], ["Databricks", "databricks.com"], ["MongoDB", "mongodb.com"],
  ["Datadog", "datadoghq.com"], ["Splunk", "splunk.com"], ["ServiceNow", "servicenow.com"], ["Workday", "workday.com"], ["Adobe", "adobe.com"],
  ["Autodesk", "autodesk.com"], ["Intuit", "intuit.com"], ["Shopify", "shopify.com"], ["Squarespace", "squarespace.com"], ["Wix", "wix.com"],
  ["Webflow", "webflow.com"], ["Mailchimp", "mailchimp.com"], ["Klaviyo", "klaviyo.com"], ["Braze", "braze.com"], ["Iterable", "iterable.com"],
  ["Segment", "segment.com"], ["Amplitude", "amplitude.com"], ["Mixpanel", "mixpanel.com"], ["Heap", "heap.io"], ["Pendo", "pendo.io"],
  ["Gainsight", "gainsight.com"], ["Gong", "gong.io"], ["Outreach", "outreach.io"], ["Salesloft", "salesloft.com"], ["Apollo.io", "apollo.io"],
  ["ZoomInfo", "zoominfo.com"], ["6sense", "6sense.com"], ["Demandbase", "demandbase.com"], ["Clari", "clari.com"], ["Chorus", "chorus.ai"],
  ["Highspot", "highspot.com"], ["Seismic", "seismic.com"], ["Showpad", "showpad.com"], ["Vidyard", "vidyard.com"], ["Loom", "loom.com"],
  ["Calendly", "calendly.com"], ["Chili Piper", "chilipiper.com"], ["Drift", "drift.com"], ["Intercom", "intercom.com"], ["Front", "front.com"],
  ["Freshworks", "freshworks.com"], ["Pipedrive", "pipedrive.com"], ["Close", "close.com"], ["Copper", "copper.com"], ["Zoho", "zoho.com"],
  ["Gusto", "gusto.com"], ["Rippling", "rippling.com"], ["Deel", "deel.com"], ["Remote", "remote.com"], ["BambooHR", "bamboohr.com"],
  ["Lattice", "lattice.com"], ["Culture Amp", "cultureamp.com"], ["Greenhouse", "greenhouse.com"], ["Lever", "lever.co"], ["Ashby", "ashbyhq.com"],
  ["Brex", "brex.com"], ["Ramp", "ramp.com"], ["Bill.com", "bill.com"], ["Expensify", "expensify.com"], ["Navan", "navan.com"],
  ["Stripe", "stripe.com"], ["Plaid", "plaid.com"], ["Chargebee", "chargebee.com"], ["Zuora", "zuora.com"], ["Recurly", "recurly.com"],
  ["Paddle", "paddle.com"], ["Carta", "carta.com"], ["Mercury", "mercury.com"], ["Pilot", "pilot.com"], ["Tipalti", "tipalti.com"],
  ["Coupa", "coupa.com"], ["Anaplan", "anaplan.com"], ["Pigment", "pigment.com"], ["NetSuite", "netsuite.com"], ["Sage", "sage.com"],
  ["Xero", "xero.com"], ["QuickBooks", "quickbooks.intuit.com"], ["Miro", "miro.com"], ["Lucid", "lucid.co"],
  ["ClickUp", "clickup.com"], ["Smartsheet", "smartsheet.com"], ["Wrike", "wrike.com"], ["Linear", "linear.app"], ["Jira", "atlassian.com"],
  ["GitHub", "github.com"], ["GitLab", "gitlab.com"], ["Vercel", "vercel.com"], ["Netlify", "netlify.com"], ["Postman", "postman.com"],
  ["HashiCorp", "hashicorp.com"], ["Confluent", "confluent.io"], ["Elastic", "elastic.co"], ["New Relic", "newrelic.com"], ["PagerDuty", "pagerduty.com"],
  ["Sentry", "sentry.io"], ["LaunchDarkly", "launchdarkly.com"], ["Cloudflare", "cloudflare.com"], ["Fastly", "fastly.com"], ["Akamai", "akamai.com"],
  ["CrowdStrike", "crowdstrike.com"], ["Palo Alto Networks", "paloaltonetworks.com"], ["Zscaler", "zscaler.com"], ["SentinelOne", "sentinelone.com"], ["Rapid7", "rapid7.com"],
  ["1Password", "1password.com"], ["LastPass", "lastpass.com"], ["Vanta", "vanta.com"], ["Drata", "drata.com"], ["Snyk", "snyk.io"],
  ["Wiz", "wiz.io"], ["Tanium", "tanium.com"], ["Arctic Wolf", "arcticwolf.com"], ["KnowBe4", "knowbe4.com"], ["Proofpoint", "proofpoint.com"],
  ["UiPath", "uipath.com"], ["Zapier", "zapier.com"], ["Make", "make.com"], ["Workato", "workato.com"], ["Tray.io", "tray.io"],
  ["Qualtrics", "qualtrics.com"], ["SurveyMonkey", "surveymonkey.com"], ["Typeform", "typeform.com"], ["Hootsuite", "hootsuite.com"], ["Sprout Social", "sproutsocial.com"],
  ["Hotjar", "hotjar.com"], ["FullStory", "fullstory.com"], ["Optimizely", "optimizely.com"], ["Contentful", "contentful.com"], ["Sitecore", "sitecore.com"],
  ["Semrush", "semrush.com"], ["Ahrefs", "ahrefs.com"], ["Moz", "moz.com"], ["Grammarly", "grammarly.com"], 
  ["Toast", "toasttab.com"], ["Procore", "procore.com"], ["ServiceTitan", "servicetitan.com"], ["Veeva", "veeva.com"], ["Benchling", "benchling.com"],
  ["Samsara", "samsara.com"], ["Motive", "gomotive.com"], ["Flexport", "flexport.com"], ["Project44", "project44.com"], ["FourKites", "fourkites.com"],
  ["Blackbaud", "blackbaud.com"], ["Instructure", "instructure.com"], ["Coursera", "coursera.org"], ["Udemy", "udemy.com"], ["Duolingo", "duolingo.com"],
  ["Clio", "clio.com"], ["Ironclad", "ironcladapp.com"], ["Juro", "juro.com"],
  ["Sprinklr", "sprinklr.com"], ["Medallia", "medallia.com"], ["Talkdesk", "talkdesk.com"], ["Five9", "five9.com"], ["RingCentral", "ringcentral.com"],
  ["Dialpad", "dialpad.com"], ["Aircall", "aircall.io"], ["Nextiva", "nextiva.com"], ["8x8", "8x8.com"], ["Vonage", "vonage.com"],
  ["Algolia", "algolia.com"], ["Auth0", "auth0.com"], ["Retool", "retool.com"], ["Supabase", "supabase.com"], ["Airbyte", "airbyte.com"],
  ["Fivetran", "fivetran.com"], ["dbt Labs", "getdbt.com"], ["Looker", "looker.com"], ["Tableau", "tableau.com"], ["Sisense", "sisense.com"],
  ["ThoughtSpot", "thoughtspot.com"], ["Domo", "domo.com"], ["Alteryx", "alteryx.com"], ["Dataiku", "dataiku.com"], ["Scale AI", "scale.com"],
  ["Cohere", "cohere.com"], ["Hugging Face", "huggingface.co"], ["Jasper", "jasper.ai"],
  ["Writer", "writer.com"], ["Glean", "glean.com"], ["Harvey", "harvey.ai"], ["Perplexity", "perplexity.ai"], ["Runway", "runwayml.com"],
  ["Common Room", "commonroom.io"], ["Unify", "unifygtm.com"], ["Attio", "attio.com"], ["Folk", "folk.app"],
  // Big tech, platforms and consumer
  ["Microsoft", "microsoft.com"], ["Google", "google.com"], ["Apple", "apple.com"], ["Amazon", "amazon.com"], ["Amazon Web Services", "aws.amazon.com"],
  ["Meta", "meta.com"], ["LinkedIn", "linkedin.com"], ["Oracle", "oracle.com"], ["SAP", "sap.com"], ["IBM", "ibm.com"],
  ["Cisco", "cisco.com"], ["Intel", "intel.com"], ["Nvidia", "nvidia.com"], ["AMD", "amd.com"], ["Dell", "dell.com"],
  ["HP", "hp.com"], ["VMware", "vmware.com"], ["Netflix", "netflix.com"], ["Spotify", "spotify.com"], ["Uber", "uber.com"],
  ["Lyft", "lyft.com"], ["Airbnb", "airbnb.com"], ["DoorDash", "doordash.com"], ["Instacart", "instacart.com"], ["Pinterest", "pinterest.com"],
  ["Snap", "snap.com"], ["Reddit", "reddit.com"], ["X", "x.com"], ["eBay", "ebay.com"], ["Etsy", "etsy.com"],
  ["PayPal", "paypal.com"], ["Block", "block.xyz"], ["Square", "squareup.com"], ["Robinhood", "robinhood.com"], ["Coinbase", "coinbase.com"],
  ["Chime", "chime.com"], ["SoFi", "sofi.com"], ["Affirm", "affirm.com"], ["Klarna", "klarna.com"], 
  ["Peloton", "onepeloton.com"], ["Wikimedia", "wikimedia.org"], ["Yelp", "yelp.com"],
  ["Zillow", "zillow.com"], ["Redfin", "redfin.com"], ["Compass", "compass.com"], ["Opendoor", "opendoor.com"], ["Expedia", "expedia.com"],
  ["Booking.com", "booking.com"], ["Tripadvisor", "tripadvisor.com"], ["Wayfair", "wayfair.com"], ["Chewy", "chewy.com"], ["Warby Parker", "warbyparker.com"],
  ["Allbirds", "allbirds.com"], ["Glossier", "glossier.com"], ["Casper", "casper.com"], ["Grubhub", "grubhub.com"], ["Postmates", "postmates.com"],
  ["Tesla", "tesla.com"], ["Rivian", "rivian.com"], ["SpaceX", "spacex.com"], ["Palantir", "palantir.com"], ["Anduril", "anduril.com"],
  // Services, consulting and enterprise
  ["Accenture", "accenture.com"], ["Deloitte", "deloitte.com"], ["PwC", "pwc.com"], ["EY", "ey.com"], ["KPMG", "kpmg.com"],
  ["McKinsey & Company", "mckinsey.com"], ["Boston Consulting Group", "bcg.com"], ["Bain & Company", "bain.com"], ["Gartner", "gartner.com"], ["Forrester", "forrester.com"],
  ["Skaled", "skaled.com"], ["Winning by Design", "winningbydesign.com"], ["Sandler", "sandler.com"], ["Pavilion", "joinpavilion.com"], 
  ["ADP", "adp.com"], ["Paychex", "paychex.com"], ["Ceridian", "dayforce.com"], ["UKG", "ukg.com"], ["Paylocity", "paylocity.com"],
  ["Thomson Reuters", "thomsonreuters.com"], ["Bloomberg", "bloomberg.com"], ["Dun & Bradstreet", "dnb.com"], ["Experian", "experian.com"],
  ["Equifax", "equifax.com"], ["TransUnion", "transunion.com"], ["Visa", "visa.com"], ["Mastercard", "mastercard.com"], ["American Express", "americanexpress.com"],
  ["JPMorgan Chase", "jpmorganchase.com"], ["Goldman Sachs", "goldmansachs.com"], ["Morgan Stanley", "morganstanley.com"], ["Fidelity", "fidelity.com"], ["Vanguard", "vanguard.com"],
  ["Charles Schwab", "schwab.com"], ["BlackRock", "blackrock.com"], ["State Street", "statestreet.com"], ["Capital One", "capitalone.com"], ["Wells Fargo", "wellsfargo.com"],
  ["UnitedHealth Group", "unitedhealthgroup.com"], ["CVS Health", "cvshealth.com"], ["Epic Systems", "epic.com"], ["Cerner", "cerner.com"], ["athenahealth", "athenahealth.com"],
  ["Hims & Hers", "forhims.com"], ["Teladoc", "teladochealth.com"], ["Oscar Health", "hioscar.com"], ["Ro", "ro.co"], ["Zocdoc", "zocdoc.com"],
  ["Procter & Gamble", "pg.com"], ["Unilever", "unilever.com"], ["Nike", "nike.com"], ["Coca-Cola", "coca-colacompany.com"], ["PepsiCo", "pepsico.com"],
  ["Walmart", "walmart.com"], ["Target", "target.com"], ["Home Depot", "homedepot.com"], ["Costco", "costco.com"], ["Starbucks", "starbucks.com"],
  ["General Electric", "ge.com"], ["Siemens", "siemens.com"], ["Honeywell", "honeywell.com"], ["3M", "3m.com"], ["Caterpillar", "caterpillar.com"],
  ["Ford", "ford.com"], ["General Motors", "gm.com"], ["Boeing", "boeing.com"], ["Lockheed Martin", "lockheedmartin.com"], ["FedEx", "fedex.com"],
  ["UPS", "ups.com"], ["DHL", "dhl.com"], ["Verizon", "verizon.com"], ["AT&T", "att.com"], ["T-Mobile", "t-mobile.com"],
  ["Comcast", "comcast.com"], ["Disney", "disney.com"], ["Warner Bros. Discovery", "wbd.com"], ["Paramount", "paramount.com"], ["Sony", "sony.com"],
];

export interface DirectoryCompany {
  name: string;
  domain: string;
}

/** The directory, one entry per name (the list above keeps a few spellings people type). */
export const DIRECTORY: DirectoryCompany[] = (() => {
  const seen = new Set<string>();
  const out: DirectoryCompany[] = [];
  for (const [name, domain] of RAW) {
    const k = name.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ name, domain });
  }
  return out;
})();

/** "https://www.Salesforce.com/products" → "salesforce.com"; null when it doesn't read as a website. */
export function hostOf(raw: string): string | null {
  const t = raw.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^www\./, "").split(/[/?#\s]/)[0].replace(/:\d+$/, "");
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(t) ? t : null;
}

/** Folds case, spacing and punctuation, so "Monday.com", "monday com" and "MONDAY" meet. */
const fold = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Directory companies for what a member is typing: by the start of the name or any word in it,
 * or by the website. "sale" → Salesforce; "www.salesforce.com" → Salesforce; "force" → Salesforce.
 */
export function suggestCompanies(typed: string, limit = 6): DirectoryCompany[] {
  const host = hostOf(typed);
  if (host) {
    const exact = DIRECTORY.filter((c) => c.domain === host || host.endsWith(`.${c.domain}`));
    return exact.slice(0, limit);
  }
  const q = fold(typed);
  if (q.length < 2) return [];
  const scored: [number, DirectoryCompany][] = [];
  // Ties go to the better-known company: the list runs roughly most-known first ("sale": Salesforce before Salesloft).
  for (const [rank, c] of DIRECTORY.entries()) {
    const n = fold(c.name);
    const d = c.domain.split(".")[0];
    let s = -1;
    if (n === q) s = 0;
    else if (n.startsWith(q)) s = 1;
    else if (d.startsWith(q.replace(/ /g, ""))) s = 2;
    else if (n.split(" ").some((w) => w.startsWith(q))) s = 3;
    else if (q.length >= 4 && n.replace(/ /g, "").includes(q.replace(/ /g, ""))) s = 4;
    if (s >= 0) scored.push([s * 10000 + rank, c]);
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, c]) => c);
}

/** The website a company typed by name alone may have: the directory's one that starts with the same words. Offered, never taken. */
export function likelySite(name: string): string | null {
  const key = fold(name);
  if (key.length < 3) return null;
  const hit = suggestCompanies(name, 3).find((c) => ((k) => k === key || k.startsWith(`${key} `) || key.startsWith(`${k} `))(fold(c.name)));
  return hit?.domain ?? null;
}

/** A name for a website no directory entry knows: "acme-widgets.io" → "Acme Widgets". The member can change it. */
export function nameFromHost(host: string): string {
  const label = host.split(".").slice(-2, -1)[0] ?? host;
  return label.split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}
