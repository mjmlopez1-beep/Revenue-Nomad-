/**
 * Whose network an address is on: what the lookups say goes in, a company's website or a reason comes out. Two things must name a
 * company before it is believed, and when in doubt nobody is named.
 *
 *  - The kind of network is the source's own word for it (get_asn's as_type), never a guess from its owner's name. Only a business's
 *    network is ever its owner's. A provider's is its customers', so its owner is never the visitor.
 *  - The name an address goes by is believed only when it points back to that address, and then only if that website is on file or the
 *    second source names it too: whoever rents an address can call it anything.
 *  - A name on file is believed only when the source gives no other website for the network: two firms can share a full name. A name of
 *    one word needs that website as well: there is more than one Summit. Where the first source and Merlin differ, the second decides.
 *  - A line named as a customer's ("ftth-44", "pool-7") is a home, whatever the source calls its network.
 *
 * Every question goes through `Ask`, so nothing here reaches the network (sources.ts does) or knows a limit (store.ts does).
 * scripts/test-visitors.mts drives each rule.
 */
import { REGIONS } from "../geo";
import { hostOf } from "./core";

/** Why a visit names no company. */
export const RULED = ["abroad", "pacific", "california", "home", "hosting", "vpn", "public", "guest", "ours", "peer", "unknown"] as const;
export type Ruled = (typeof RULED)[number];
export const RULED_WORDS: Record<Ruled, string> = {
  abroad: "Outside the United States", pacific: "Pacific Time, never asked about", california: "California, not asked the paid source", home: "Home, mobile and internet providers", hosting: "Hosting and cloud", vpn: "VPNs and web filters",
  public: "Schools and government", guest: "Guest wifi, hotels, airports, shared offices", ours: "Revenue Nomad and Merlin", peer: "Other fractionals", unknown: "No company found",
};
/** What named a company: its network, with the company on file; the address's own name, on file; or two sources that agree. */
export const HOW = ["network", "address", "sources"] as const;
export type How = (typeof HOW)[number];
export const HOW_WORDS: Record<How, string> = { network: "Its own network", address: "The address has its name", sources: "Two sources agree" };

/** What the free source says of an address. */
export interface Network {
  /** "AS64500 Fernhill Data, Inc.": the network's public number and its owner. */
  org: string | null;
  hostname: string | null;
  country: string | null;
  region: string | null;
}
/** What it says of a network by that number: "isp", "business", "hosting", "education" and so on, and its owner's website. */
export interface Kind {
  kind: string | null;
  site: string | null;
}
/** The questions, in the order they are asked. null: it can't be asked now (a limit, or a source that is away). */
export interface Ask {
  network(address: string): Promise<Network | null>;
  kind(asn: string): Promise<Kind | null>;
  /** The internet's own directory of names gives this address for this name. */
  pointsBack(hostname: string, address: string): Promise<boolean>;
  /** The second source's websites for an address. Paid, IPv4 alone, and never asked about California. */
  company(address: string): Promise<string[] | null>;
}
/** The companies Merlin has on file. */
export interface OnFile {
  /** The website of the one company with exactly this name (nameKeyOf). Two of one name are no answer. */
  named(key: string): string | null;
  has(host: string): boolean;
  /** Two companies of different names are on file with this website, and this name (nameKeyOf) is not the one Merlin shows for it: nobody can say which of them looked. */
  unsure(host: string, key: string): boolean;
  /** What the company on file with this website does is never shown (a phone company, a school, a hotel), or null. */
  ruled(host: string): Ruled | null;
}
export type Found = { s: "company"; host: string; how: How } | { s: "ruled"; why: Ruled } | { s: "unconfirmed" } | { s: "later" };

/* ---------- names ---------- */

const LEGAL = /\b(inc|incorporated|llc|l l c|ltd|limited|corp|corporation|co|company|companies|lp|llp|plc|group|holdings?|the|usa|us|na)\b/g;
/** Letters that are more than a plain one with a mark on it, as they are written without them. */
const PLAIN: Record<string, string> = { ß: "ss", æ: "ae", œ: "oe", ø: "o", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i" };
/** A name's words, without accents. Letters of another script stay in it, so the rest of such a name is never taken for all of it. */
const bare = (name: string) =>
  name.toLowerCase().normalize("NFD").replace(/\p{M}+/gu, "").replace(/[ßæœøłđðþı]/g, (c) => PLAIN[c]).replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").replace(LEGAL, " ").trim().split(/\s+/).filter(Boolean);
/** The name two spellings of one company share, for a look on file. */
export const nameKeyOf = (name: string): string => bare(name).join(" ");
const stemOf = (host: string): string => host.split(".")[0].replace(/[^a-z0-9]/g, "");
const CORP = /(corp|inc|llc|co|group|hq|usa|us|online|global|net)$/;
/** A network's owner and a website are one company by name: every word of it, or its first two. Never its first word alone. */
export function nameIsSite(name: string, host: string): boolean {
  const w = bare(name);
  const stem = stemOf(host);
  if (!w.length || !stem) return false;
  if (stem === w.join("")) return true;
  return w.length > 1 && [w.join(""), w.slice(0, 2).join("")].some((x) => stem === x || stem.replace(CORP, "") === x);
}
/** The website is the owner's own, another of its websites included ("Fernhill Data" and fernhill-corp.example). It says whose it is, and confirms nobody. */
function ownersOwn(host: string, name: string, own: string | null): boolean {
  if (own && (host === own || stemOf(host) === stemOf(own))) return true;
  const w = bare(name);
  let rest = stemOf(host);
  if ((w[0]?.length ?? 0) < 3 || !rest.startsWith(w[0])) return nameIsSite(name, host);
  for (const x of w) if (rest.startsWith(x)) rest = rest.slice(x.length);
  return rest.replace(CORP, "") === "";
}
/** The same for a provider, where a miss would show the people it connects: any word of its name, or its letters, is enough. */
function providersOwn(host: string, name: string, own: string | null): boolean {
  const w = bare(name);
  const stem = stemOf(host);
  const letters = w.map((x) => x[0]).join("");
  return ownersOwn(host, name, own) || w.some((x) => x.length > 3 && !TRADE.test(x) && stem.includes(x)) || (letters.length > 2 && stem.startsWith(letters)) || /(tel|telco|telecom|isp|fiber|wireless|broadband)$/.test(stem);
}

const any = (list: string) => new RegExp(`\\b(?:${list})\\b`, "i");
const end = (list: string) => new RegExp(`(?:^| )(?:${list})$`);
/** Names other companies have too: only the whole name, or with the words of the trade ("Cogent Communications", never "Cogent Legal Partners"). */
const whole = (list: string, words: string) => new RegExp(`^(?:${list})(?: (?:${words}|networks?|services?|systems?|technolog(?:y|ies)|international|of|north|americas?))*$`);
/** What a name says of a trade is its last word ("Oak Ridge Fiber" is a provider, "Larkspur Fiber Arts" is not), these aside. */
const TAIL = / (services?|solutions?|systems?|cooperative|coop|association|assn|providers?|division|operations|technology|technologies|international|global|americas?|partners|enterprises?)$/;
function trade(name: string): string {
  let t = bare(name).join(" ");
  while (TAIL.test(t)) t = t.replace(TAIL, "");
  return t;
}
const TRADE = /^(telephone|telecoms?|telecommunications?|communications?|internet|wireless|broadband|fiber|fibre|cable|network|networks|mobile|cellular|online|services?|systems?|solutions?|and|of)$/;

/** VPNs, and the filters that open links before a person does. */
const FILTERS = any(
  "vpn|zscaler|netskope|forcepoint|websense|palo alto networks|prisma access|iboss|cato networks|datacamp|m247|packethub|mullvad|surfshark|proton ag|tzulo|private layer|cloudflare|opendns|cisco|proofpoint|mimecast|fortinet|check ?point software|menlo security|sophos|sonicwall|trend micro|symantec|broadcom|trellix|trustwave|webroot|dnsfilter|lightspeed systems|securly|goguardian|contentkeeper|linewize|perimeter 81|ericom|apple private relay|icloud",
);
const FILTERS_WHOLE = whole("barracuda|skyhigh|watchguard|mcafee", "security|software|cloud");
const FILTERS_END = end("security|proxy|firewall|filters?|filtering|web gateways?");
const CLOUDS = any(
  "amazon|aws|google|microsoft|digitalocean|linode|fastly|vultr|choopa|constant company|ovh|hetzner|contabo|leaseweb|rackspace|softlayer|equinix|godaddy|ionos|dreamhost|hostgator|bluehost|namecheap|hostinger|liquid web|inmotion hosting|unified layer|alibaba|tencent|scaleway|quadranet|psychz|colocrossing|hostwinds",
);
const CLOUDS_WHOLE = whole("azure|akamai", "cloud|hosting|cdn");
const CLOUDS_END = end("oracle|hosting|webhosting|datacenters?|data cent(?:er|re)s?|colocation|colo|vps|cdn|servers?|rack");
const STATES = REGIONS["United States"].map((x) => x.toLowerCase());
const PUBLIC = any(
  "universit(?:y|ies)|school district|public schools?|public library|institute of technology|community college|board of education|army|navy network|air force|dod network|national guard|national laboratory|usda|nasa|k-?12|polytechnic|montessori|education service center|sheriff.?s? (?:office|department|dept)|transit (?:agency|authority|district)|library (?:consortium|network)|(?:county|city|town|village|township|borough|commonwealth|department|dept|library|college) of|state of (?:" + STATES.join("|") + ")",
);
const PUBLIC_END = end("colleges?|schools?|isd(?: \\d+)?|academy|seminary|county|government|library|libraries|(?<!(?:tennis|pickleball|basketball|squash|sports?|food) )courts?|department|district|authority|sheriffs?");
/** Where the reader is a guest, not staff. */
const GUESTS = any("guests?|wi-?fi|hotspots?|inns|cowork(?:ing|s)?|co-working|shared offices?|executive suites|office suites|convention center|conference center|wework|regus|iwg|industrious|boingo|gogo|wayport|guest-tek|nomadix");
const GUESTS_END = end("inn|suites|lodge|workspaces?|business cent(?:er|re)s?|flexible offices?|bed and breakfast");
const HOTELS = any("hotels?|motels?|resorts?|hospitality|lodging|airports?");
/** The last word of a firm that sells to those: "Plum Hotel Supply". Any other name with one in it is taken for the place ("Larkspur Hotel Management"). */
const SELLS_END = end("software|suppl(?:y|ies|iers?)|wear|apparel|uniforms?|linens?|furniture|furnishings|equipment|staffing|recruit(?:ing|ment|ers?)|consult(?:ing|ants?)|marketing|insurance|design|construction|freight|logistics|shuttles?|parking|laundry|magazine");
/** The providers most people are on: known by name, so nothing more is asked about their networks. */
const PROVIDERS = any(
  "comcast|xfinity|verizon|at&t|t-mobile|uscellular|us cellular|cellco|centurylink|qwest|windstream|altice|cablevision|suddenlink|wideopenwest|ziply|metronet|breezeline|zayo|hurricane electric|arelion|telia|crown castle|hughes network|viasat|starlink|space exploration|google fiber|earthlink|cable one|sparklight|hawaiian telcom|cincinnati bell|altafiber",
);
const PROVIDERS_WHOLE = whole(
  "charter|spectrum|cox|frontier|optimum|sprint|lumen|sonic|grande|wow|tds|gci|ntt|tata|att|consolidated|hughes|level 3|mediacom|rcn|astound|midcontinent|midco|cogent|gtt",
  "communications?|cable|enterprises?|business|personal|telecom|telecommunications|telephony|broadband|wireless|internet|fiber|mobile|net|media|parent|operating",
);
const PROVIDERS_END = end("telephone|telecoms?|telecommunications?|telco|telcom|telephony|broadband|isp|dsl|cellular|(?<!(?:wire and|copper|steel) )cable|cablevision|cable tv|cable television|internet|wireless|(?<!(?:carbon|glass|natural|textile) )fib(?:er|re)|satellite|wisp");
const TELEPHONE = any("telephone|telecommunications");

/** A network that is no company's by its owner's name, or null. */
export function ruledName(name: string): Ruled | null {
  const t = trade(name);
  const all = bare(name).join(" ");
  if (FILTERS.test(name) || FILTERS_WHOLE.test(all) || FILTERS_END.test(t)) return "vpn";
  if (!PROVIDERS.test(name) && (CLOUDS.test(name) || CLOUDS_WHOLE.test(all) || CLOUDS_END.test(t))) return "hosting";
  if (PUBLIC.test(name) || PUBLIC_END.test(t)) return "public";
  return GUESTS.test(name) || GUESTS_END.test(t) || (HOTELS.test(name) && !SELLS_END.test(t)) ? "guest" : null;
}
/** An internet provider by its name: "known" for the large ones, "trade" for one its last word gives away. */
export function providerName(name: string): "known" | "trade" | null {
  if (PROVIDERS.test(name) || PROVIDERS_WHOLE.test(bare(name).join(" "))) return "known";
  return TELEPHONE.test(name) || PROVIDERS_END.test(trade(name)) ? "trade" : null;
}

/* ---------- websites ---------- */

/** Domains of those same networks: what an address on one is called says who carries it. */
const HOME_HOSTS = new Set("comcast.com comcast.net comcastbusiness.net xfinity.com verizon.com verizon.net verizon-gni.net verizonwireless.com myvzw.com verizonbusiness.com att.com att.net sbcglobal.net bellsouth.net ameritech.net pacbell.net swbell.net t-mobile.com tmobile.com tmodns.net sprint.com spcsdns.net uscellular.com charter.com charter.net spectrum.com spectrum.net rr.com twc.com twcbiz.com cox.com cox.net centurylink.com centurylink.net centurytel.net embarqhsd.net lumen.com level3.com level3.net qwest.net frontier.com frontiernet.net windstream.com windstream.net altice.com alticeusa.com optimum.com optimum.net optonline.net suddenlink.net mediacomcc.com mediacomcable.com mchsi.com wowway.com wowinc.com rcn.com rcn.net astound.com grandecom.net sonic.net sonic.com ziplyfiber.com tds.net consolidated.net hawaiiantel.net hawaiiantel.com gci.com gci.net earthlink.net hughesnet.com hughes.com viasat.com starlink.com starlinkisp.net spacex.com googlefiber.com gfiber.com cableone.net sparklight.com metronet.com metronetinc.com breezeline.com atlanticbb.net midco.com midco.net cogentco.com zayo.com he.net gtt.net telia.net arelion.com ntt.net crowncastle.com lightpath.com everstream.net segra.com uniti.com firstlight.net bell.ca rogers.com telus.com shaw.ca vodafone.com bt.com orange.com telekom.de".split(" "));
const HOSTING_HOSTS = new Set("amazonaws.com amazon.com google.com googleusercontent.com 1e100.net microsoft.com azure.com oracle.com oraclecloud.com ibm.com softlayer.com digitalocean.com linode.com linodeusercontent.com akamai.com akamaitechnologies.com fastly.com fastly.net vultr.com vultrusercontent.com choopa.com ovh.com ovh.net ovh.us ovhcloud.com hetzner.com hetzner.de your-server.de contabo.com contaboserver.net leaseweb.com rackspace.com equinix.com godaddy.com secureserver.net ionos.com 1and1.com dreamhost.com hostgator.com bluehost.com namecheap.com hostinger.com liquidweb.com inmotionhosting.com unifiedlayer.com alibabacloud.com alibaba.com tencent.com scaleway.com kamatera.com hostwinds.com colocrossing.com quadranet.com psychz.net servermania.com interserver.net phoenixnap.com render.com railway.app railway.com vercel.com netlify.com heroku.com fly.io gmail.com outlook.com hotmail.com yahoo.com aol.com icloud.com proton.me".split(" "));
const VPN_HOSTS = new Set("cloudflare.com zscaler.com zscaler.net zscalertwo.net zscalerthree.net netskope.com goskope.com paloaltonetworks.com prismaaccess.com forcepoint.com websense.com nordvpn.com expressvpn.com surfshark.com protonvpn.com mullvad.net privateinternetaccess.com cyberghostvpn.com tunnelbear.com torproject.org packethub.net datacamp.co.uk cdn77.com m247.com opendns.com cisco.com proofpoint.com pphosted.com mimecast.com barracuda.com barracudanetworks.com cudasvc.com fortinet.com checkpoint.com menlosecurity.com skyhighsecurity.com sophos.com sonicwall.com watchguard.com trendmicro.com symantec.com broadcom.com mcafee.com trellix.com trustwave.com webroot.com iboss.com catonetworks.com".split(" "));
const onList = (h: string, list: ReadonlySet<string>) => {
  for (let at = h; at.includes("."); at = at.slice(at.indexOf(".") + 1)) if (list.has(at)) return true;
  return false;
};
/** Schools, libraries, towns and counties live under a state's .us, whoever carries them. */
const STATE_US = /(^|\.)(a[klrz]|c[aot]|d[ce]|fl|ga|gu|hi|i[adln]|k[sy]|la|m[adeinopst]|n[cdehjmvy]|o[hkr]|p[ar]|ri|s[cd]|t[nx]|ut|v[ait]|w[aivy]|fed|nsn|isa|dni)\.us$/;
const STATE_SITE = new RegExp(`^stateof(?:${STATES.map((x) => x.replace(/ /g, "")).join("|")})`);
/** A provider by its website's name. "fiber" and the like only with a word of the trade after them: fiberloomcrafts.com makes yarn. */
const CARRIER_SITE = /(^|[.-])(?:(?:telecom|broadband)[a-z]*|(?:fiber|wireless|cable|isp)(?:net|link|works?|tel|internet|connect|online|one)?)\.[a-z.]+$/;
/** A website, or an address's whole name, that is no buyer's, and why, or null. */
export function ruledHost(host: string): Ruled | null {
  if (/(^|\.)revenuenomad\.com$/.test(host)) return "ours";
  if (onList(host, VPN_HOSTS)) return "vpn";
  if (onList(host, HOSTING_HOSTS)) return "hosting";
  if (onList(host, HOME_HOSTS)) return "home";
  if (/\.(edu|gov|mil)$/.test(host) || STATE_US.test(host)) return "public";
  const site = hostnameSite(host) ?? host;
  const stem = stemOf(site);
  if (/^(city|town|county|village)of|(schools?|isd|k12|montessori|polytechnic|library|libraries|university|college|county)$/.test(stem) || STATE_SITE.test(stem)) return "public";
  if (/(hotels?|motels?|resorts?|airports?|coworking|cowork|wifi|hotspots?)$/.test(stem)) return "guest";
  if (/(^|[.-])(vpn|proxy)[.-]/.test(site)) return "vpn";
  return /family$/.test(stem) || CARRIER_SITE.test(site) ? "home" : null;
}
/** The website an address's own name is on ("gw.office.fern.example" is fern.example's), or null when there is none to read. */
export function hostnameSite(hostname: string | null | undefined): string | null {
  const h = hostOf(hostname);
  if (!h) return null;
  const parts = h.split(".");
  return parts.slice(/^(co|com|org|net)$/.test(parts[parts.length - 2]) && parts.length > 2 && parts[parts.length - 1].length === 2 ? -3 : -2).join(".");
}

/** An address's name without its website: "gw.office." of gw.office.fern.example. A website called pool.example says nothing of a line. */
const beforeSite = (h: string): string => h.slice(0, h.length - (hostnameSite(h) ?? h).length);
/** One of the parts of that: "guest" in guest.fern.example, "scan" in scan3.fern.example. */
const part = (list: string) => new RegExp(`(^|[.-])(${list})\\d*[.-]`);
const GUEST_PART = part("guests?|guestnet|public|wi-?fi|wlan|hotspot|visitors?|byod|lobby|captive|hotel|airport");
const SCAN_PART = part("scan|scans|scanner|scanning|urlscan|filter|webfilter|urlfilter|swg|sandbox|crawl|crawler|spider|bots?|probe|preview");
/** What only a provider calls a line, a customer's: "ftth-44.res.quill.example". Never a word an office uses too (static, host, ip, dhcp, user). */
const CUSTOMER_PART = /(^|[.-])(pool|ppp|pppoe|[avs]?dsl|cust|customers?|subscribers?|res|residential|cpe|ftt[bhpx]|[eg]?pon|docsis|hfc|catv|cmts|cgn|cgnat|broadband|dialup)[\d.-]/;
/** An address whose own name rules it out, whoever owns the network: a list, a school, a guest's wifi, a filter, a customer's line. */
export function ruledAddress(hostname: string | null): Ruled | null {
  // Its words are read whatever it is written with ("ftth_44"), though a website never has an underscore.
  const h = hostOf(hostname?.replace(/_/g, "-"));
  if (!h) return null;
  const why = ruledHost(h);
  if (why && why !== "home") return why;
  const before = beforeSite(h);
  if (CUSTOMER_PART.test(before)) return "home";
  // On a provider's domain: who carries it, told by the owner's name. The visitor may still be a customer of theirs.
  if (why) return null;
  return GUEST_PART.test(before) ? "guest" : SCAN_PART.test(before) ? "vpn" : null;
}

/** An IPv6 address in full, eight groups without their leading zeros; an IPv4 one as it is. */
export function fullAddress(address: string): string {
  const t = address.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "");
  if (!t.includes(":")) return t;
  const [head, tail] = t.split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const all = t.includes("::") ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return all.map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}
/** Names a provider gives the lines of the people it connects ("pool-8-20", "cpe-…", "ftth-44", "home."). */
const LINE = /(^|[.-])(dyn|dynamic|dhcp|pool|ppp|pppoe|[avs]?dsl|cust|customers?|clients?|subs?|subscribers?|res|residential|cpe|static|broadband|ftth|fttp|fttx|fttb|g?pon|onu|ont|hfc|catv|docsis|modem|cgnat|cgn|users?|hosts?|homes?|house|family|nas|lte|[345]g|cell|mobile|wireless|unassigned|unallocated|unused|unknown|reserved|spare|dialup|dial|isdn|apt|unit|room|mdu|ip|ipv[46]|v6|node|rev|reverse|ptr)[\d.-]/;
/** The name holds the line's own number, in any of the ways they are written, or one of those words: it names a line, not a company. */
export function namesTheLine(hostname: string, address: string): boolean {
  const h = hostname.toLowerCase();
  if (LINE.test(beforeSite(h)) || /(^|[.-])\d{1,3}([.-])\d{1,3}\2\d{1,3}([.-]|$)/.test(h)) return true;
  if (address.includes(":")) {
    const groups = fullAddress(address).split(":");
    const said = `.${h.split(/[^0-9a-f]+/).filter(Boolean).map((x) => x.replace(/^0+(?=.)/, "")).join(".")}.`;
    const hex = h.replace(/[^0-9a-f]/g, "");
    const part64 = groups.slice(1, 4).map((x) => x.padStart(4, "0")).join("");
    return groups.slice(0, 7).some((x, i) => (x !== "0" || groups[i + 1] !== "0") && (said.includes(`.${x}.${groups[i + 1]}.`) || said.includes(`.${groups[i + 1]}.${x}.`))) || [part64, [...part64].reverse().join("")].some((x) => hex.includes(x));
  }
  const p = address.split(".");
  const digits = `.${h.split(/[^0-9]+/).filter(Boolean).map(Number).join(".")}.`;
  const has = (x: string[]) => digits.includes(`.${x.map(Number).join(".")}.`);
  return has(p) || has([...p].reverse()) || has(p.slice(1)) || has(p.slice(0, 3)) || h.includes(p.map((x) => Number(x).toString(16).padStart(2, "0")).join(""));
}

/* ---------- the rule ---------- */

/** "AS64500 Fernhill Data, Inc." is Fernhill Data, Inc. */
export const orgName = (org: string | null | undefined): string => String(org ?? "").replace(/^AS\d+\s*/i, "").trim().slice(0, 200);
const LATER: Found = { s: "later" };

/** Whose network it is, asking as little as it can: the free question first, a paid one only when its answer could name a company. */
export async function whoseNetwork(address: string, ask: Ask, file: OnFile): Promise<Found> {
  const ruled = (why: Ruled): Found => ({ s: "ruled", why });
  const believe = (host: string, how: How): Found => {
    const why = ruledHost(host) ?? file.ruled(host);
    if (why) return ruled(why);
    return file.unsure(host, nameKeyOf(name)) ? { s: "unconfirmed" } : { s: "company", host, how };
  };
  const n = await ask.network(address);
  if (!n) return LATER;
  if (n.country?.toUpperCase() !== "US") return ruled(n.country ? "abroad" : "unknown");
  const name = orgName(n.org);
  const why = (name && ruledName(name)) || ruledAddress(n.hostname);
  if (why) return ruled(why);

  const at = hostnameSite(n.hostname);
  /** The website the address is called by, or null: none, a provider's own, or a line's number. */
  const called = at && !ruledHost(at) && !namesTheLine(n.hostname!, address) ? at : null;
  const provider = providerName(name);
  const points = async (): Promise<boolean> => !!called && (await ask.pointsBack(n.hostname!, address).catch(() => false));
  let site = provider && (await points()) ? called : null;
  // A provider's own name is on everyone it connects: what is on it is never a company, and is not paid for.
  if (provider && (!site || providersOwn(site, name, null))) return ruled("home");
  let own: string | null = null;
  let business = false;
  if (provider !== "known") {
    const asn = /^AS\d+(?=\s|$)/i.exec(n.org ?? "")?.[0].toUpperCase();
    if (!asn) return ruled("unknown");
    const k = await ask.kind(asn);
    if (!k) return LATER;
    const kind = k.kind?.toLowerCase() ?? "";
    own = hostOf(k.site);
    const its = own ? ruledHost(own) : null;
    if (kind === "hosting") return ruled("hosting");
    if (kind === "education" || kind === "government") return ruled("public");
    if (its && its !== "home") return ruled(its);
    // Anything but a business connects other people, or can't be told.
    business = kind === "business" && !provider && !its;
    if (!business && !called) return ruled("home");
    site ??= (await points()) ? called : null;
  }

  /** The second source, asked only for an address it can know and may be sent. */
  const second = async (agreed: (sites: string[]) => string | null | undefined): Promise<Found> => {
    if (address.includes(":") || !n.region) return ruled("unknown");
    if (/^(california|ca)$/i.test(n.region)) return ruled("california");
    const said = await ask.company(address);
    if (!said) return LATER;
    const sites = [...new Set(said.map((x) => hostOf(x)).filter((h): h is string => !!h && !ruledHost(h)))];
    if (!sites.length) return ruled("unknown");
    const host = agreed(sites);
    return host ? believe(host, "sources") : { s: "unconfirmed" };
  };

  if (!business) {
    // A customer of the provider's, by its own website on its line. Never the provider.
    if (!site || providersOwn(site, name, own)) return ruled("home");
    if (file.has(site)) return believe(site, "address");
    if (site.endsWith(".net")) return ruled("home");
    return second((sites) => (sites.length === 1 && sites[0] === site ? site : null));
  }
  // A tenant on a business's network: the tenant, or nobody. Never the owner.
  if (site && !ownersOwn(site, name, own)) return file.has(site) ? believe(site, "address") : second((sites) => sites.find((x) => x === site));
  const known = file.named(nameKeyOf(name));
  // The one on file under this name, when the source says that website too, or gives none and the name is more than one word.
  if (known && (own ? own === known : bare(name).length > 1)) return believe(known, "network");
  if (own && file.has(own) && ownersOwn(own, name, null)) return believe(own, "network");
  if (site && file.has(site)) return believe(site, "address");
  return second((sites) => {
    const both = [own, known, site].find((x) => x && sites.includes(x));
    // A website that only looks like the name is enough when the first source gave none to differ from.
    const named = own ? [] : sites.filter((x) => nameIsSite(name, x));
    return both ?? (named.length === 1 ? named[0] : null);
  });
}
