/**
 * Companies looking at fractionals (lib/visitors, app/api/visitors, app/post/ui3/Looking.tsx, RN_VISITORS), against a real Postgres.
 *
 *   RN_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npx tsx scripts/test-visitors.mts
 *
 *  1. The rules by themselves: what a site may send, who is never looked up.
 *  2. Whose network it is (lib/visitors/owner.ts): two things must name a company, and when in doubt nobody is named.
 *  3. Who sees what, and the words.
 *  4. The sources: what is asked of each, what is read of their answers, and that the paid one's percentage is not.
 *  5. The line a website adds, run in a stand-in browser. Privacy 1.10.
 *  6. The screens: the list, one company, set-up, the owner's names and the scorecard.
 *  7. Off by default: 404 and no table. On: only from the site's own page, small, with no cookie, never with Global Privacy Control or Do Not Track.
 *  8. The address: in no table, no log and no file, whatever goes wrong. California is never sent to the paid source.
 *  9. The limits on paid answers, the month's brake, and one question an address in 30 days.
 * 10. The member's own page, their clients, what others see, Wrong company, 10 members at most, the switch for Slack, the bell and
 *     email, the scorecard, Off, closing, 60 days, Postgres away.
 *
 * Every person, company and answer is made up; the addresses are the ones set aside for documents, and the only real names are internet
 * providers, hosts and web filters, because the lists are made of them. Skips without RN_TEST_DATABASE_URL, except in CI.
 */
import { Resolver } from "node:dns/promises";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import pg from "pg";
import { NextRequest } from "next/server";
import * as C from "../lib/visitors/core";
import * as O from "../lib/visitors/owner";
import * as W from "../lib/visitors/words";
import { lookingOpen } from "../lib/visitors/env";
import { FUNCTIONS } from "../lib/tableFields";
import { joinedWith18 } from "./policyOn.mts";
import { firecrawl, sourcesNow, useSources, type Sources } from "../lib/visitors/sources";
import { plainLine, selfScript, siteLine, visitorsScript } from "../lib/visitors/script";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const base = process.env.RN_TEST_DATABASE_URL ?? "";
if (!base) {
  console.log("RN_TEST_DATABASE_URL is not set, so companies looking at fractionals are not tested here.");
  process.exit(process.env.CI ? 1 : 0);
}
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)?.slice(0, 1200)}`}`);
};
const DAY = 86_400_000;
const NOW = Date.now();
const A = (n: number) => `203.0.113.${n}`;
const EASTERN = "America/New_York";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0 Safari/537.36";

/* ---------- 1. the rules ---------- */
const KEY = `v_${"k".repeat(24)}`;
check("a hit is a key, a page word or a profile, and a zone: anything else is dropped", JSON.stringify(C.cleanHit({ k: KEY, t: "pricing", z: EASTERN, url: "/secret", id: "x" })) === JSON.stringify({ key: KEY, slug: "", page: "pricing", zone: EASTERN }) && C.cleanHit({ k: KEY, p: "Jo-Doe" })?.slug === "jo-doe" && C.cleanHit({ k: KEY, t: "/clients/acme" })?.page === "other" && [null, [], "x", {}, { k: "nope" }, { k: KEY, p: "../x" }].every((x) => C.cleanHit(x) === null));
check("only the site's own page, over https", C.fromHost("https://www.jo.example", "jo.example") && !["http://jo.example", "https://jo.example.evil.com", "https://jo.example:8443", "null", null].some((o) => C.fromHost(o, "jo.example")));
check("Global Privacy Control and Do Not Track are a no", C.askedNotTo((n) => (n === "sec-gpc" ? "1" : null)) && C.askedNotTo((n) => (n === "dnt" ? "1" : null)) && !C.askedNotTo(() => null));
check("bots, and the previews a chat or a social app makes, are told by their name, or by having none", ["Googlebot/2.1 (+http://www.google.com/bot.html)", "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)", "LinkedInBot/1.0 (compatible; Mozilla/5.0)", "facebookexternalhit/1.1 (+http://www.facebook.com/)", "curl/8.0", "HeadlessChrome/140.0 Safari/537.36", "", null].every((u) => C.isBot(u)) && !C.isBot(UA));
check("a browser outside the United States' time zones is never looked up, nor one that does not say", ["America/New_York", "America/Indiana/Knox", "Pacific/Honolulu", "US/Pacific"].every(C.inUsZone) && !["Europe/London", "America/Toronto", "America/Sao_Paulo", "UTC", ""].some(C.inUsZone));
check("private and made-up addresses are none", ["10.0.0.1", "192.168.1.4", "127.0.0.1", "100.64.0.9", "169.254.1.1", "999.1.1.1", "local", "::1", "fe80::1", "fd00::1"].every((a) => C.publicAddress(a) === null) && C.publicAddress("::ffff:203.0.113.7") === A(7) && C.publicAddress("2001:DB8::1") === "2001:db8::1");
check("an IPv6 browser that changes its second half is the same visitor", C.networkOf("2001:db8:1:2:aaaa::1") === C.networkOf("2001:db8:1:2:bbbb:cccc:dddd:2") && C.networkOf("2001:db8:1:2::1") !== C.networkOf("2001:db8:1:3::1") && C.networkOf(A(4)) === A(4));

/* ---------- 2. whose network it is ---------- */
const net = (org: string | null, hostname: string | null = null, region: string | null = "Ohio", country: string | null = "US"): O.Network => ({ org, hostname, country, region });
/** The companies on file: a name and its website, and what a website's company does when it is never shown. */
const files = (names: Record<string, string> = { "fernhill data": "fernhill.example" }, never: Record<string, O.Ruled> = {}, shared: Record<string, string> = {}): O.OnFile => ({ named: (k) => names[k] ?? null, has: (h) => Object.values(names).includes(h), ruled: (h) => never[h] ?? null, unsure: (h, k) => h in shared && shared[h] !== k });
interface Line {
  org: string | null;
  at?: string;
  ip?: string;
  region?: string | null;
  country?: string;
  /** What the source calls the network; null: it is away. */
  kind?: string | null;
  site?: string;
  /** The name points back to the address. */
  points?: boolean;
  /** The second source's websites; null: it is away. */
  paid?: string[] | null;
  file?: O.OnFile;
}
async function whose(x: Line) {
  const asked: string[] = [];
  const f = await O.whoseNetwork(
    x.ip ?? A(1),
    {
      network: async () => net(x.org, x.at ?? null, x.region === undefined ? "Ohio" : x.region, x.country ?? "US"),
      kind: async () => (asked.push("kind"), x.kind === null ? null : { kind: x.kind ?? "business", site: x.site ?? null }),
      pointsBack: async () => (asked.push("points"), x.points === true),
      company: async () => (asked.push("paid"), x.paid === undefined ? [] : x.paid),
    },
    x.file ?? files(),
  );
  return { said: f.s === "company" ? `${f.host} by ${f.how}` : f.s === "ruled" ? f.why : f.s, asked: asked.join() };
}
/** Each line and what must come of it. `free`: the second source, which costs money, is not asked. */
async function names(name: string, cases: readonly (readonly [Line, string, "free"?])[]) {
  const bad: unknown[] = [];
  for (const [x, want, free] of cases) {
    const got = await whose(x);
    if (got.said !== want || (free && got.asked.includes("paid"))) bad.push({ org: x.org, at: x.at, want, ...got });
  }
  check(name, cases.length > 0 && !bad.length, bad);
}
const ATT = "AS7018 AT&T Services, Inc.";
const SMALL: [string, string, string?][] = [
  ["AS64520 Prairie Hills Telecommunications", "unassigned.prairiehills.example"], ["AS64520 Prairie Hills Telecommunications", "gw.prairiehills.example"], ["AS64521 Tri-River Telephone Co", "h12a.tririver.example"],
  ["AS64521 Tri-River Telephone Co", "mail.trtel.example"], ["AS64522 Oak Ridge Fiber", "ftth-44.oakridge.example"], ["AS64523 Bluewater Wireless", "user7.bluewater.example"], ["AS64509 Valley Line Internet", "2001-db8-5-6.v6.valleyline.example", "2001:db8:5:6::1"],
];
await names(
  "a small internet provider is never the company that looked, whatever its line is called and whoever vouches for it",
  SMALL.flatMap(([org, at, ip]) => ["isp", "business"].map((kind) => [{ org, at, ip, kind, points: true, paid: [O.hostnameSite(at)!], file: files({ [O.nameKeyOf(O.orgName(org))]: O.hostnameSite(at)! }) }, "home", "free"] as const)),
);
await names("nor is a network the source itself calls a provider, a host or a school, on file or not", [["isp", "home"], ["hosting", "hosting"], ["education", "public"], ["government", "public"], ["", "home"]].map(([kind, want]) => [{ org: "AS64527 Pemberton Works LLC", kind, file: files({ "pemberton works": "pembertonworks.example" }) }, want, "free"] as const));
await names("schools and libraries under a state's .us are public, whoever carries them", [[{ org: "AS64524 Fernhill Valley Regional Network", at: "gw.fernhill.k12.oh.us", points: true }, "public", "free"], [{ org: "AS64526 Larkspur Shared Net", at: "mail.library.larkspur.oh.us", points: true }, "public", "free"], [{ org: ATT, at: "gw.larkspur.oh.us", points: true }, "public", "free"]]);
await names("an address's own name is believed when it points back and its website is on file", [
  [{ org: ATT, at: "vpn1.fernhill.example", points: true }, "fernhill.example by address", "free"],
  [{ org: ATT, at: "vpn1.fernhill.example", points: false, paid: ["fernhill.example"] }, "home", "free"],
]);
await names("or when the second source says that website too, and never by itself", [
  [{ org: ATT, at: "gw.juniperworks.example", points: true, paid: ["juniperworks.example"] }, "juniperworks.example by sources"],
  [{ org: ATT, at: "gw.juniperworks.example", points: true, paid: ["other.example"] }, "unconfirmed"],
  [{ org: ATT, at: "gw.juniperworks.example", points: true, paid: ["juniperworks.example", "other.example"] }, "unconfirmed"],
  [{ org: ATT, at: "gw.juniperworks.example", points: true, paid: [] }, "unknown"],
]);
await names("a person's own website is no company", [
  [{ org: ATT, at: "home.janedoe.example", points: true, paid: ["janedoe.example"] }, "home", "free"],
  [{ org: "AS46375 Sonic Telecom LLC", at: "mail.thedoefamily.example", points: true, paid: ["thedoefamily.example"] }, "home", "free"],
  [{ org: ATT, at: "mail.janedoe.example", points: true, paid: [] }, "unknown"],
]);
await names("nobody can make a visit up by naming an address they rent after a company", [
  [{ org: "AS64530 Tiny Rack LLC", at: "office.fernhill.example", points: true }, "hosting", "free"],
  [{ org: "AS64531 Tiny Works LLC", at: "office.fernhill.example", points: false, paid: ["tinyworks.example"] }, "tinyworks.example by sources"],
  [{ org: "AS64531 Tiny Works LLC", at: "office.fernhill.example", points: false, paid: ["fernhill.example"] }, "unconfirmed"],
  [{ org: "AS64532 Business Internet Services", at: "vpn1.fernhill.example", points: false }, "home", "free"],
]);
await names(
  "guest wifi, hotels, airports, shared offices and web filters are nobody, and nothing is paid to ask",
  ([
    ["AS64550 Deskhouse Coworking LLC", undefined, "guest"], ["AS64550 Deskhouse Coworking LLC", "wifi.deskhouse.example", "guest"], ["AS64549 Deskhouse LLC", "wifi.deskhouse.example", "guest"], ["AS64551 Larkspur Hotels Inc", "guest.larkspurhotels.example", "guest"],
    ["AS64552 Fernhill Airport Authority", "wifi.fernhillairport.example", "public"], ["AS64552 Fernhill Field LLC", "gw.fernhillairport.example", "guest"], ["AS64553 Juniper Valley Hospital", "guest.junipervalley.example", "guest"], ["AS64554 Mailguard Security Inc", "scan3.mailguard.example", "vpn"],
    ["AS64554 Mailguard Inc", "scan3.mailguard.example", "vpn"], ["AS64555 Proofpoint, Inc.", undefined, "vpn"], ["AS64556 Mimecast North America Inc", undefined, "vpn"], ["AS64557 Barracuda Networks, Inc.", undefined, "vpn"], ["AS64558 Fortinet Inc.", undefined, "vpn"],
    ["AS64559 Check Point Software Technologies", undefined, "vpn"], ["AS64560 Menlo Security, Inc.", undefined, "vpn"], ["AS64561 Cisco Systems, Inc.", undefined, "vpn"], ["AS64562 Skyhigh Security LLC", undefined, "vpn"], ["AS64563 Zscaler, Inc.", undefined, "vpn"],
  ] as [string, string | undefined, string][]).map(([org, at, want]) => [{ org, at, points: true, paid: ["deskhouse.example"] }, want, "free"] as const),
);
await names("a hotel, a phone company or a fractional's firm that Merlin has on file is not the one that looked", (["guest", "home", "peer"] as const).map((k) => [{ org: "AS64517 Harbor House Inc", file: files({ "harbor house": "harborhouse.example" }, { "harborhouse.example": k }) }, k, "free"] as const));
await names("a network owner that is one company on file is that company, by its name or its website", [
  [{ org: "AS64500 Fernhill Data, Inc." }, "fernhill.example by network", "free"],
  [{ org: "AS64500 Fernhill Data, Inc.", at: "gw.fernhill-corp.example", points: true }, "fernhill.example by network", "free"],
  [{ org: "AS64500 Fernhill Data Services", site: "fernhill.example" }, "fernhill.example by network", "free"],
]);
await names("a company of one word waits for the second source: there is more than one Summit", [
  [{ org: "AS64540 Summit LLC", file: files({ summit: "summitgroup.example" }), paid: [] }, "unknown"],
  [{ org: "AS64540 Summit LLC", file: files({ summit: "summitgroup.example" }), paid: ["summit-electric.example"] }, "unconfirmed"],
  [{ org: "AS64540 Summit LLC", file: files({ summit: "summitgroup.example" }), paid: ["summitgroup.example"] }, "summitgroup.example by sources"],
]);
await names("the second source must name the network's owner, and never by its first word alone", [
  [{ org: "AS64501 Birchwell Software LLC", paid: ["birchwellsoftware.example", "other.example"] }, "birchwellsoftware.example by sources"],
  [{ org: "AS64501 Birchwell Software LLC", paid: ["other.example"] }, "unconfirmed"],
  [{ org: "AS64541 Harbor Lane Systems LLC", paid: ["harbor.example"] }, "unconfirmed"],
  [{ org: "AS64542 Summit Electric Supply", paid: ["summit.example"] }, "unconfirmed"],
  [{ org: "AS64501 Birchwell Software LLC", paid: ["comcast.net"] }, "unknown"],
]);
const RIDGE = { org: "AS64543 Tamarack Ridge LLC", file: files({ "tamarack ridge": "tamarackridge.example" }) };
await names("a namesake is not the one that looked: a website the source gives is the one on file, or the second source says which", [
  [{ ...RIDGE }, "tamarackridge.example by network", "free"],
  [{ ...RIDGE, site: "tamarackridge.example" }, "tamarackridge.example by network", "free"],
  [{ ...RIDGE, site: "tamarackridgevets.example" }, "unknown"],
  [{ ...RIDGE, site: "tamarackridgevets.example", region: "California" }, "california", "free"],
  [{ ...RIDGE, site: "tamarackridgevets.example", paid: ["tamarackridgevets.example"] }, "tamarackridgevets.example by sources"],
  [{ ...RIDGE, site: "tamarackridgevets.example", paid: ["tamarackridge.example"] }, "tamarackridge.example by sources"],
  [{ ...RIDGE, site: "tamarackridgevets.example", paid: ["tamarackridge.example", "tamarackridgevets.example"] }, "tamarackridgevets.example by sources"],
]);
const WORKS = "AS64544 Juniper Works LLC";
await names("two sources that give two websites agree on nobody, however alike the two are", [
  [{ org: WORKS, site: "juniperworks.example", paid: ["juniper-works.example"] }, "unconfirmed"],
  [{ org: WORKS, site: "juniperworks.example", paid: ["juniper-works.example", "juniperworks.example"] }, "juniperworks.example by sources"],
  [{ org: WORKS, paid: ["juniper-works.example"] }, "juniper-works.example by sources"],
]);
await names("one word is enough when the source's own website for it is on file and is that word: nothing is paid, so California is named too", [
  ...["Ohio", "California"].map((region) => [{ org: "AS64547 Wicklow Inc", site: "wicklow.example", region, file: files({ wicklow: "wicklow.example" }) }, "wicklow.example by network", "free"] as const),
  [{ org: "AS64547 Wicklow Inc", site: "wicklow.example", file: files({ "wicklow foods": "wicklow.example" }) }, "wicklow.example by network", "free"],
  [{ org: "AS64547 Wicklow Inc", site: "wicklowtrust.example", file: files({ wicklow: "wicklow.example" }) }, "unknown"],
  [{ org: "AS64547 Wicklow Inc", site: "wicklowtrust.example", file: files({ "wicklow trust": "wicklowtrust.example" }) }, "unknown"],
]);
/** A small provider the source calls a business, and what it calls the lines of the people it connects. */
const COOP = { org: "AS64545 Quill Harbor Electric Cooperative", file: files({ "quill harbor electric cooperative": "quillharbor.example" }) };
await names("a customer's line on a small provider's network is a home, though the source calls the provider a business and it is on file", ["ftth-44.res", "pool-7-20", "ppp12", "pppoe-3", "adsl-9", "vdsl4", "cust-31", "customer-8", "residential-2", "cpe-5", "fttb7", "gpon-3", "docsis-8", "dialup-4", "hfc-2.cmts1", "catv-6", "cgnat-1", "subscriber-9", "broadband-12", "dsl_pool_12"].flatMap((line) => [false, true].map((points) => [{ ...COOP, at: `${line}.quillharbor.example`, points, paid: ["quillharbor.example"] }, "home", "free"] as const)));
await names("an office's own names for its lines are no customer's: its network is still its own", ["static-12", "host7", "ip-9", "dhcp-44", "user3", "client-2", "nat1", "ap3", "203-0-113-1", "office"].map((line) => [{ org: "AS64500 Fernhill Data, Inc.", at: `${line}.fernhill.example` }, "fernhill.example by network", "free"] as const));
await names("a website that is itself called by such a word is not thrown out for it", ["pool.example", "public-larch.example", "captive-larch.example", "scan-larch.example", "house-larch.example"].map((site) => [{ org: ATT, at: `gw.${site}`, points: true, file: files({ larch: site }) }, `${site} by address`, "free"] as const));
{
  const file = files({ "elder foods": "elder.example", "elder retail stores": "elder.example" }, {}, { "elder.example": "elder foods" });
  await names("a website two companies share on file names the one Merlin shows for it when the network's owner has that name, and else nobody", [
    [{ org: "AS64548 Elder Foods Inc", file }, "elder.example by network", "free"],
    [{ org: "AS64548 Elder Retail Stores Inc", file }, "unconfirmed", "free"],
    [{ org: "AS64548 Elder Retail Stores Inc", site: "elder.example", file }, "unconfirmed", "free"],
    [{ org: ATT, at: "gw.elder.example", points: true, file }, "unconfirmed", "free"],
  ]);
}
check("a name shorter than a name is no match", !O.nameIsSite("HP Harbor", "hp.example") && O.nameIsSite("Fernhill Data, Inc.", "fernhilldata.example") && !O.nameIsSite("Data Fernhill", "fernhill-other.example"));
const ORDINARY = ["Copperleaf Cloud Kitchens Inc", "Juniper Mobile Health Inc", "Wrenfield Communications Group", "Foxglove County Farms", "Ashgrove Public Affairs LLC", "Larkspur Fiber Arts Co", "Fernhill College Savings Co", "Driftwood Host Staffing Inc",
  "Plum Hotel Supply", "Juniper Hospitality Software Inc", "Foxglove Resort Wear Co", "Wrenfield Airport Parking LLC", "Azure Skies Travel", "Cogent Legal Partners", "Midco Plastics Inc", "Barracuda Boatworks", "Astound Bakery LLC", "Akamai Coffee Co",
  "State of Mind Labs", "Larkspur Bike Racks", "Juniper Tennis Courts LLC", "Copperleaf Carbon Fiber", "Ashgrove Wire & Cable"];
await names(
  "an ordinary company is not thrown out for one word in its name",
  ORDINARY.flatMap((x) => {
    const all = `${O.nameKeyOf(x).replace(/ /g, "")}.example`;
    const one = `${O.nameKeyOf(x).split(" ")[0]}.example`;
    return [[{ org: `AS64590 ${x}`, paid: [all] }, `${all} by sources`] as const, [{ org: `AS64590 ${x}`, at: `gw.${one}`, points: true, file: files({ [O.nameKeyOf(x)]: one }) }, `${one} by network`, "free"] as const];
  }),
);
await names("a website that only starts with such a word is no provider's, and one that is the word, or the word and its trade, is", [
  ...["fiberloomcrafts", "cablecreekdairy", "wirelessgardenlighting", "stateofmindwellness"].map((x) => [{ org: "AS64592 Larch Works LLC", site: `${x}.example`, paid: [`${x}.example`] }, `${x}.example by sources`] as const),
  ...["fiber", "fibernet", "cablelink", "isp", "telecomlarch", "larch-broadband"].map((x) => [{ org: "AS64592 Larch Works LLC", site: `${x}.example`, paid: [`${x}.example`] }, "home", "free"] as const),
  ...["stateofohio", "larchmontessori"].map((x) => [{ org: "AS64592 Larch Works LLC", site: `${x}.example`, paid: [`${x}.example`] }, "public", "free"] as const),
]);
const word = (want: string, names: string[]) => names.map((x) => [{ org: `AS64591 ${x}`, file: files({ [O.nameKeyOf(x)]: "larch.example" }), paid: ["larch.example"] }, want, "free"] as const);
await names("a place where people are guests, a provider, a host and a filter are still told by the same words", [
  ...word("guest", ["Hotel Fernhill LLC", "Larkspur Hotel Management Inc", "Fernhill Resort and Spa", "Juniper Hospitality Group", "Fernhill Airport Lounge", "Foxglove Business Centers Inc", "Larkspur Flexible Offices", "Fernhill Bed and Breakfast"]),
  ...word("home", ["Cogent Communications, LLC", "Midco", "Astound Broadband", "Level 3 Communications, Inc.", "Mediacom Communications Corp", "RCN", "Ridgeline Fiber", "Larkspur Cable", "Fernhill Wireless Internet"]),
  ...word("hosting", ["Azure Cloud Services", "Akamai Technologies, Inc.", "Tiny Rack LLC"]),
  ...word("vpn", ["Barracuda Networks Inc", "Skyhigh Security LLC", "Larkspur Secure Web Gateway"]),
  ...word("public", ["State of Ohio", "The State of New Mexico", "Larkspur Municipal Court"]),
]);
await names("a school, a sheriff or a transit agency is public, though the source calls it a business", word("public", ["Juniper Montessori LLC", "Fernhill Polytechnic", "Larkspur ISD", "Copper Valley Transit Agency", "Fernhill County Sheriff's Office", "Region 40 Education Service Center", "Larkspur Library Consortium"]));
await names("a guest's wifi and a filter are told by the address's own name, on the company's own website, and staff wifi is not one", [
  ...["guestnet", "guestnet2.hq", "public-ap3", "public-wifi", "guest-wifi"].map((x) => [{ org: "AS64500 Fernhill Data, Inc.", at: `${x}.fernhill.example`, points: true }, "guest", "free"] as const),
  [{ org: "AS64500 Fernhill Data, Inc.", at: "urlfilter2.fernhill.example", points: true }, "vpn", "free"],
  [{ org: "AS64500 Fernhill Data, Inc.", at: "ap3.fernhill.example", points: true }, "fernhill.example by network", "free"],
]);
check("a name is the same with and without its accents, and one with letters of another script is never matched by the rest of it", O.nameKeyOf("Café Lumen Roasters") === O.nameKeyOf("Cafe Lumen Roasters Inc") && O.nameKeyOf("Ñand Labs Inc") === "nand labs" && O.nameKeyOf("Straße Łódź Ørsted") === "strasse lodz orsted" && O.nameKeyOf("北京 Fernhill Data") !== O.nameKeyOf("Fernhill Data") && O.nameIsSite("Café Lumen Roasters", "cafelumenroasters.example") && !O.nameIsSite("Ñand Labs", "andlabs.example"));
await names("homes, phones, hosting, VPNs, universities, government, abroad and Revenue Nomad are never a company", [
  [{ org: "AS64502 Comcast Cable Communications, LLC", at: "c-203-0-113-1.hsd1.oh.comcast.net" }, "home", "free"], [{ org: "AS21928 T-Mobile USA, Inc." }, "home", "free"], [{ org: "AS701 Verizon Business", at: "pool-203-0-113-1.clmboh.fios.verizon.net" }, "home", "free"],
  [{ org: "AS3356 Level 3 Parent, LLC" }, "home", "free"], [{ org: "AS64503 Amazon.com, Inc.", at: "ec2.compute-1.amazonaws.com" }, "hosting", "free"], [{ org: "AS9009 M247 Europe SRL" }, "vpn", "free"], [{ org: "AS13335 Cloudflare, Inc." }, "vpn", "free"],
  [{ org: "AS36183 Akamai Technologies, Inc.", at: "a23.deploy.static.akamaitechnologies.com" }, "hosting", "free"], [{ org: "AS64505 Ohio Example University", at: "lib.example.edu" }, "public", "free"], [{ org: "AS64506 Example County" }, "public", "free"],
  [{ org: "AS64507 Harbor Ltd", region: "Leeds", country: "GB" }, "abroad", "free"], [{ org: "AS64500 Fernhill Data, Inc.", at: "gw.fernhill.example", region: "Ontario", country: "CA", points: true }, "abroad", "free"], [{ org: "AS64508 Some Org", at: "x.revenuenomad.com", points: true }, "ours", "free"], [{ org: null }, "unknown", "free"],
]);
await names("a cloud's customer is not named by what its server is called", [[{ org: "AS64503 DigitalOcean, LLC", at: "mail.fernhill.example", points: true }, "hosting", "free"], [{ org: "AS16509 Amazon.com, Inc.", at: "vdi.fernhill.example", points: true }, "hosting", "free"]]);
await names("a line named by its number is a home, in any of the ways a number is written", ["203-0-113-1.fernhill.example", "pool-12.fernhill.example", "1.113.0.203.fernhill.example", "cb007101.fernhill.example"].map((at) => [{ org: ATT, at, points: true }, "home", "free"] as const));
await names("California, a place nobody says and IPv6 are never sent to the paid source", [
  [{ org: "AS64501 Birchwell Software LLC", region: "California", paid: ["birchwellsoftware.example"] }, "california", "free"], [{ org: "AS64501 Birchwell Software LLC", region: null, paid: ["birchwellsoftware.example"] }, "unknown", "free"], [{ org: "AS64501 Birchwell Software LLC", ip: "2001:db8:5:6::1", paid: ["birchwellsoftware.example"] }, "unknown", "free"],
  [{ org: ATT, at: "gw.juniperworks.example", points: true, region: "California", paid: ["juniperworks.example"] }, "california", "free"],
]);
await names("a source that is away is no answer yet", [[{ org: "AS64501 Birchwell Software LLC", kind: null }, "later", "free"], [{ org: "AS64501 Birchwell Software LLC", paid: null }, "later"]]);
check("a provider everyone knows is told by its name, and nothing is paid to ask", (await whose({ org: "AS64502 Comcast Cable" })).asked === "" && (await whose({ org: ATT, at: "gw.fernhill.example", points: true })).asked === "points");

/* ---------- 3. who sees what, and the words ---------- */
const T0 = C.dayOf(NOW);
const back = (n: number) => C.dayOf(NOW, n);
check("a day starts at 5 am in New York: one evening in Los Angeles is one day, and one visit", C.dayOf(Date.parse("2026-12-23T04:50:00Z")) === "2026-12-22" && C.dayOf(Date.parse("2026-12-23T05:10:00Z")) === "2026-12-22" && C.dayOf(Date.parse("2026-12-23T09:59:00Z")) === "2026-12-22" && C.dayOf(Date.parse("2026-12-23T10:01:00Z")) === "2026-12-23" && C.dayOf(Date.parse("2026-12-23T10:01:00Z"), 1) === "2026-12-22");
const row = (company: string, person: string, o: Partial<C.DayRow> = {}): C.DayRow => ({ day: back(1), company, person, fn: "Finance", page: "home", counts: true, ...o });
const none = new Set<string>();
const three = (o: Partial<C.DayRow> = {}) => ["p1", "p2", "p3"].map((p) => row("a.example", p, o));
/** This many members with a place that counts, in each function and over all. */
const linkedAt = (n: number) => new Map([C.ALL, "Finance", "Sales"].map((fn) => [fn, n]));
/** What one reader is told of these visits on a day, from the list that day saves. */
const told = (rows: C.DayRow[], o: { place?: boolean; looked?: boolean; at?: number; linked?: number; fn?: string } = {}) =>
  C.dueOf(rows, linkedAt(o.linked ?? 30), o.at ?? NOW).filter((d) => d.fn === (o.fn ?? "Finance") && C.isDue(d, C.dayOf(o.at ?? NOW), { place: !!(o.place || o.looked), looked: !!o.looked })).map((d) => d.company).join();
check("2 other fractionals show a member nothing; 3 do, and what is saved is the company, whose list and its days, never a person", told(three().slice(1)) === "" && told(three()) === "a.example" && Object.keys(C.dueOf(three(), linkedAt(30), NOW)[0]).sort().join() === "company,fn,linked,seen,until" && !/p1|p2|p3/.test(JSON.stringify(C.dueOf(three(), linkedAt(30), NOW))));
check("the reader is left out: a company at them and 2 others is not at 3 others", told([row("a.example", "me"), ...three().slice(1)], { looked: true }) === "" && told([row("a.example", "me"), ...three()], { looked: true }) === "a.example");
check("a visit today changes nothing until the day is over, so nobody can watch it move", told([...three().slice(1), row("a.example", "p1", { day: T0 })]) === "" && told([...three().slice(1), row("a.example", "p1", { day: T0 })], { at: NOW + DAY }) === "a.example");
check("one person with several places, pages and days counts once", told([row("a.example", "p1"), row("a.example", "p1", { page: "profile" }), row("a.example", "p1", { day: back(2) }), row("a.example", "p2")]) === "");
check("3 in different functions, or over 7 days ago, are not 3 of one function; over every function they are", told([...three().slice(1), row("a.example", "p1", { fn: "Sales" })]) === "" && told([...three().slice(1), row("a.example", "p1", { fn: "Sales" })], { fn: C.ALL }) === "a.example" && told([...three().slice(1), row("a.example", "p1", { day: back(8) })], { fn: C.ALL }) === "" && told([...three().slice(1), row("a.example", "p1", { day: back(7) })]) === "a.example");
check("a place that is off, or too new, does not count for others", told([...three().slice(1), row("a.example", "p1", { counts: false })]) === "");
check("a company reading the whole directory in a day is left out that day", C.READER_DAILY === 25 && told(Array.from({ length: C.READER_DAILY + 1 }, (_, i) => row("a.example", `p${i}`))) === "" && told(Array.from({ length: C.READER_DAILY }, (_, i) => row("a.example", `p${i}`))) === "a.example");
check("a list needs 10 others with a place that counts: 9 show nothing, 10 do, and a reader with a place of their own is never one of the 10", C.POOL_FLOOR === 10 && [9, 10, 11].map((n) => `${told(three(), { linked: n })}/${told(three(), { linked: n, place: true })}`).join() === "/,a.example/,a.example/a.example" && told([row("a.example", "me"), ...three()], { linked: 10, looked: true }) === "");
check("a function with fewer reads the list over every function, and so does a member with none", C.listOf("Finance", linkedAt(10), false) === "Finance" && C.listOf("Finance", linkedAt(10), true) === C.ALL && C.listOf("Finance", linkedAt(9), false) === C.ALL && C.listOf("", linkedAt(30), false) === C.ALL && C.listOf("Legal", linkedAt(30), false) === C.ALL);
{
  const due = C.dueOf([row("a.example", "p1"), row("a.example", "p2", { day: back(3) }), row("a.example", "p3", { day: back(5) }), row("a.example", "p4", { day: back(6) })], linkedAt(11), NOW).find((d) => d.fn === "Finance")!;
  const shows = (reader: { place: boolean; looked: boolean }) => [0, 1, 2, 3].map((n) => C.isDue(due, C.dayOf(NOW + n * DAY), reader)).join();
  check("it shows until 7 days after the visit that makes the third person, and one day less for a reader it looked at too, who needs a fourth", due.until === C.dayOf(NOW + 2 * DAY) && shows({ place: false, looked: false }) === "true,true,true,false" && shows({ place: true, looked: false }) === "true,true,true,false" && shows({ place: true, looked: true }) === "true,true,false,false", due);
}
{
  const day = (n: number) => NOW + n * DAY;
  const finance = C.settleFn(null, "Finance", NOW);
  const changed = C.settleFn(finance, "Legal", NOW);
  let many = finance;
  for (let i = 0; i < 100; i++) many = C.settleFn(many, ["Legal", "Sales", "Marketing", "Finance"][i % 4], NOW + i * 4);
  check("a first function counts at once, a changed one from the 7th day, and 100 changes in half a second show one list", C.FN_SETTLE_DAYS === 7 && finance.fn === "Finance" && C.settleFn(C.settleFn(null, "", NOW), "Sales", NOW).fn === "Sales" && changed.fn === "Finance" && C.countsFrom(changed) === C.dayOf(day(7)) && C.settleFn(changed, "Legal", day(6)).fn === "Finance" && C.settleFn(changed, "Legal", day(7)).fn === "Legal" && many.fn === "Finance", [finance, changed, many]);
  check("back to the old one is no change, and another change waits its own 7 days", C.countsFrom(C.settleFn(changed, "Finance", day(3))) === null && C.settleFn(C.settleFn(changed, "Sales", day(5)), "Sales", day(8)).fn === "Finance");
}
const mineRows = [row("a.example", "me", { day: T0, page: "pricing" }), row("a.example", "me", { day: back(2), page: "about" }), row("a.example", "me", { day: back(4) }), row("b.example", "me", { page: "profile" }), row("d.example", "me", { day: back(20) })];
const own = C.ownVisitors(mineRows, none, NOW);
check("a member sees each company at their own places: its days, the pages and whether it came back", own.length === 3 && own[0].company === "a.example" && own[0].dayCount === 3 && own[0].back && own[0].days.map((d) => d.pages.join()).join("|") === "pricing|about|home" && !own[1].back, own);
check("one from before the last 7 days stays, with the day it last looked", own[2].company === "d.example" && own[2].dayCount === 0 && W.whereWords(own[2]) === `Last looked ${W.dayWord(back(20), T0)}` && !W.isNews(own[2]), [own[2], W.whereWords(own[2])]);
check("an alert is for a first visit, one that came back, or pricing, and once a day", C.deservesAlert(own[0], T0, null) === "pricing" && C.deservesAlert({ ...own[1], latest: T0 }, T0, back(1)) === "first" && C.deservesAlert(own[0], T0, T0) === null && C.deservesAlert(own[1], T0, null) === null);
const [read, first] = own;
const again = C.ownVisitors([row("a.example", "me", { day: back(2), page: "pricing" }), row("a.example", "me", { day: T0 })], none, NOW)[0];
const long = C.ownVisitors([row("a.example", "me", { day: back(40), page: "profile" }), row("a.example", "me", { day: T0, page: "profile" })], none, NOW)[0];
check("the words are about someone at the company, never the company's head", W.lookedWords("Fernhill Data", read) === "Someone at Fernhill Data read your pricing." && W.lookedWords("Larkspur", first) === "Someone at Larkspur looked at you." && W.lookedWords("Fernhill Data", again) === "Someone at Fernhill Data looked at you again.");
check("pricing is said of the day it was read, on the page and in the alert", !W.readPricing(again) && C.deservesAlert(again, T0, null) === "back" && W.trailOf(again, T0).map((x) => `${x.page} ${x.hot}`).join() === "Home page false,Pricing page true" && W.trailOf(read, T0)[0].day === "Today");
check("days are counted in the last 7, and an older visit has its date", W.whereWords(read) === "Your website, 3 days in the last 7" && W.whereWords(first) === "Your website and profile".replace("website and ", "Revenue Nomad ") && W.whereWords(long) === "Your Revenue Nomad profile" && W.visitLine(long) === `The last visit was ${W.dayWord(back(40), T0)}.` && W.visitLine(read) === "3 days in the last 7.", [W.whereWords(first), W.visitLine(long)]);
check("a week with no name is never said to be one where nobody looked", W.countWords(0) === "No company Merlin could name this week." && W.countWords(1) === "1 company looked at you in the last 7 days." && W.countWords(0, 1) === "A company you've worked with looked at you in the last 7 days.");
check("at others: 3 or more, never how many, and plain words for a member whose function is Other", W.othersWords(4, "Finance") === "4 companies each looked at 3 or more other CFOs in the last 7 days." && W.othersWords(1, "Other") === "A company looked at 3 or more other fractionals in the last 7 days." && W.othersOne("Fernhill Data", null) === "Fernhill Data looked at 3 or more other fractionals in the last 7 days.");
const way = (kind: "know" | "intro" | "write", label: string, role: "decides" | "via", head: string, linked = false) => ({ wayIn: { kind, nodes: [{ label: "You", sub: null, role: "you" }, { label, sub: null, role }], head, button: "", route: null, ...(linked ? { linked: true } : {}) } }) as unknown as Parameters<typeof W.wayTag>[0];
check(
  "a card names who they know, who can introduce them and who they are connected with, and nobody else",
  W.wayTag(way("know", "Omar Haddad", "decides", "You know the CEO directly.")) === "You know Omar" && W.wayTag(way("write", "Omar Haddad", "decides", "Omar Haddad decides there.", true)) === "You're connected with Omar" && W.wayTag(way("intro", "Lena Fischer", "via", "Lena Fischer can introduce you.")) === "Lena can introduce you" &&
    W.wayTag(way("intro", "Lena Fischer", "via", "You're connected with Lena, who holds their RevOps seat now.")) === "You're connected with Lena" && W.wayTag(way("intro", "Lena Fischer", "via", "Lena Fischer works there now.")) === null && W.wayTag(way("write", "Omar Haddad", "decides", "Omar Haddad decides there.")) === null && W.wayTag(null) === null,
);
check("why now is the record's own line, without the name twice", W.whyShort("Copperleaf Logistics is hiring a Fractional CFO.", "Copperleaf Logistics") === "Hiring a Fractional CFO" && W.whyShort("Copperleaf Logistics raised $4M in October.", "Copperleaf Logistics") === "Raised $4M in October" && W.whyShort("New CEO at Copperleaf Logistics.", "Copperleaf Logistics") === "New CEO");
/** Switched on ahead of the policy, as a suite may: with a database on this machine. */
const HERE = { RN_VISITORS: "1", DATABASE_URL: "postgres://x:y@127.0.0.1:5432/x", RN_VISITORS_POLICY: "draft" };
{
  const { visitorsOn } = await import("../lib/visitors/env");
  const { visitorsInForce } = await import("../lib/policy/visitors");
  const at = (url: string) => visitorsOn({ ...HERE, DATABASE_URL: url });
  check("the switch alone turns nothing on until the policy that names it is in force", visitorsOn({ ...HERE, RN_VISITORS_POLICY: undefined }) && visitorsInForce() && !visitorsInForce({ version: "1.9", released: "2026-12-24" }, "2027-02-01") && !visitorsInForce({ version: "1.10", released: "2027-01-05" }, "2027-01-04") && visitorsInForce({ version: "1.10", released: "2027-01-05" }, "2027-01-05"));
  check("a later version's own release day never switches it off: 1.10 is out", visitorsInForce({ version: "1.11", released: "2027-01-05" }, "2027-01-04"));
  check("a suite's way round it works with a database on the same machine and no other", at(HERE.DATABASE_URL) && at("postgresql://localhost/x") && at("postgres://x@[::1]:5432/x") && !["postgres://x:y@db.example.com:5432/x", "postgres://x:127.0.0.1@db.example.com/x", "postgres://x:y@127.0.0.1.example.com/x", "postgres://db.example.com/x?host=127.0.0.1", "postgres://x:y@127.0.0.1:5432/x?host=db.example.com", "x", ""].some((u) => at(u) !== (!!u && visitorsInForce())));
}
check("a place works, waits for its line, or is off", C.placeStatus(true, back(13), NOW) === "working" && C.placeStatus(true, null, NOW) === "waiting" && C.placeStatus(true, back(14), NOW) === "waiting" && C.placeStatus(false, T0, NOW) === "off");
{
  const on = HERE;
  const has = { found: true, imported: {} };
  check("the tab is there for a member with a profile, or who can add one, and not for one Revenue Nomad has none for", lookingOpen(has, false, on) && lookingOpen(undefined, true, on) && lookingOpen({ at: T0, found: true }, true, on) && !lookingOpen({ at: T0, found: false }, true, on) && !lookingOpen(undefined, false, on) && lookingOpen({ at: T0, found: false }, true, { ...on, RN_VISITORS_SITES: "1" }) && !lookingOpen(has, true, { ...on, RN_VISITORS: undefined }));
  check("an old answer that was let go is not a no: the tab stays", lookingOpen({ at: "", found: false }, true, on));
}

/* ---------- 4. the sources ---------- */
{
  const sent: { alexandria: { provider: string; capability: string; options: Record<string, string | number> } }[] = [];
  let next: () => Response = () => new Response("{}");
  const fake = (async (_u: unknown, init?: RequestInit) => (sent.push(JSON.parse(String(init?.body))), next())) as typeof fetch;
  const s = firecrawl("fc-test", { fetch: fake });
  const says = (data: unknown, more: object = {}) => () => Response.json({ success: true, data: { alexandria: [{ data, ...more }] } });
  next = says({ ip: A(9), org: "AS64501 Birchwell Software LLC", hostname: "gw.birchwellsoftware.example", country: "US", region: "Ohio", city: "Columbus", loc: "1,2" });
  const n = await s.network(A(9));
  check("the free source is sent the address alone, and only the owner, the name and the place are read", JSON.stringify(sent[0].alexandria) === JSON.stringify({ provider: "ipinfo-io", capability: "network-intelligence/lookup_ip", options: { ip: A(9) } }) && JSON.stringify(n) === JSON.stringify({ org: "AS64501 Birchwell Software LLC", hostname: "gw.birchwellsoftware.example", country: "US", region: "Ohio" }), [sent[0], n]);
  next = says({ status: "ok", results: { companies: [{ domain: "birchwellsoftware.example", percentage: 100 }, { domain: "other.example", percentage: 3 }] } });
  const c = await s.company(A(9));
  check("the paid source is sent the address alone; its percentage is not read", JSON.stringify(sent[1].alexandria) === JSON.stringify({ provider: "moltsets", capability: "companies/ip", options: { ip_address: A(9) } }) && c?.sites.join() === "birchwellsoftware.example,other.example" && c.credits > 0 && !JSON.stringify(c).includes("100"), c);
  next = says({ asn: "AS64501", as_name: "Birchwell Software LLC", as_type: "business", domain: "birchwellsoftware.example", ranges: ["x"] });
  const k = await s.kind("AS64501");
  check("what kind of network it is, is asked by its public number, and never with an address", JSON.stringify(sent[2].alexandria) === JSON.stringify({ provider: "ipinfo-io", capability: "network-intelligence/get_asn", options: { asn: "AS64501", max_ranges: 1 } }) && k?.kind === "business" && k.site === "birchwellsoftware.example" && k.credits === 1 && Object.keys(k).length === 3, [sent[2], k]);
  next = says({ status: "ok", results: { companies: [] } });
  check("a miss costs nothing", (await s.company(A(9)))?.credits === 0);
  next = () => new Response("no", { status: 500 });
  check("a source that fails is no answer, never an error", (await s.network(A(9))) === null && (await s.company(A(9))) === null && (await s.kind("AS64501")) === null);
  let sentOut = 0;
  next = () => new Response(new ReadableStream({ pull: (c) => (sentOut++ < 2_000 ? c.enqueue(new Uint8Array(65_536).fill(32)) : c.close()) }));
  const endless = [];
  for (const q of [() => s.company(A(9)), () => s.network(A(9)), () => s.kind("AS64501")]) (sentOut = 0), endless.push(await q(), sentOut);
  check("an answer without an end is read to 1 MB and is no answer, from each source", endless.filter((x, i) => i % 2 === 0).every((x) => x === null) && endless.filter((x, i) => i % 2).every((n) => Number(n) > 0 && Number(n) < 40), endless);
  next = () => new Response('{"data":{"alexandria":[{"data":{"__proto__":{"org":"x"},"country":"US"}}]}}');
  check("an answer's keys are its own", (await s.network(A(9)))?.org === null);
  check("with no key nothing is asked", sourcesNow({}) === null && !!sourcesNow({ FIRECRAWL_API_KEY: "fc-x" }));
  // The internet's directory of names, stood in for: nothing leaves.
  const was = [Resolver.prototype.resolve4, Resolver.prototype.resolve6] as const;
  Resolver.prototype.resolve4 = (async (h: string) => { if (h === "away.fernhill.example") throw new Error("ESERVFAIL"); return h === "gw.fernhill.example" ? [A(8), A(9)] : [A(200)]; }) as unknown as typeof was[0];
  Resolver.prototype.resolve6 = (async () => ["2001:db8::0009"]) as unknown as typeof was[1];
  check("a name points back only when the directory gives that very address; no answer is a no", (await s.pointsBack("gw.fernhill.example", A(9))) && !(await s.pointsBack("other.fernhill.example", A(9))) && !(await s.pointsBack("away.fernhill.example", A(9))) && (await s.pointsBack("gw.fernhill.example", "2001:db8:0:0:0:0:0:9")) && !(await s.pointsBack("gw.fernhill.example", "2001:db8::19")));
  [Resolver.prototype.resolve4, Resolver.prototype.resolve6] = was;
}

/* ---------- 5. the line ---------- */
/** A page's own window, or the one of a page inside a frame. */
const pageWindow = (frame?: boolean) => { const self = {}; return { self, top: frame ? {} : self }; };
{
  const run = (o: { path?: string; profiles?: string; nav?: object; seen?: string; frame?: boolean }) => {
    const posts: { url: string; init: RequestInit }[] = [];
    let tick = () => {};
    const document = { currentScript: { getAttribute: (k: string) => (k === "data-site" ? KEY : (o.profiles ?? null)) }, visibilityState: o.seen ?? "visible" };
    const location = { pathname: o.path ?? "/" };
    const ctx = vm.createContext({ document, navigator: { ...o.nav }, window: pageWindow(o.frame), location, Intl, setInterval: (f: () => void) => void (tick = f), fetch: (url: string, init: RequestInit) => (posts.push({ url, init }), Promise.resolve()) });
    vm.runInContext(visitorsScript("https://merlin.example.com"), ctx);
    return { posts, go: (n: number) => { for (let i = 0; i < n; i++) tick(); }, location };
  };
  const a = run({ path: "/pricing/enterprise-for-acme" });
  a.go(2);
  const early = a.posts.length;
  a.go(5);
  const body = JSON.parse(String(a.posts[0]?.init.body));
  check("the line sends one word for the page after 3 seconds, once, with no cookie, and never the page's address", early === 0 && a.posts.length === 1 && a.posts[0].url === "https://merlin.example.com/api/visitors" && Object.keys(body).sort().join() === "k,t,z" && body.t === "pricing" && a.posts[0].init.credentials === "omit" && !JSON.stringify(a.posts).includes("acme"), a.posts);
  a.location.pathname = "/about";
  a.go(4);
  check("another page of the same visit is another view", a.posts.length === 2 && JSON.parse(String(a.posts[1].init.body)).t === "about");
  const kindOf = (path: string) => { const r = run({ path }); r.go(4); return JSON.parse(String(r.posts[0]?.init.body)).t; };
  const kinds: Record<string, string[]> = {
    pricing: ["/pricing", "/Pricing/", "/price.html", "/our-rates/", "/plans-and-pricing", "/services_and_pricing", "/pricing-packages"],
    about: ["/about", "/about-me/", "/bio", "/my-story.html"],
    home: ["/", "/index.html"],
    other: ["/blog/how-this-generates-cash", "/corporates", "/how-she-operates", "/interest-rates", "/caprice", "/pricing-guide", "/blog/pricing", "/fractional-cfo-rates", "/business-plans", "/biotech", "/history", "/what-about-cash", "/customer-story"],
  };
  const misread = Object.entries(kinds).flatMap(([k, l]) => l.flatMap((x) => (kindOf(x) === k ? [] : [`${x}: ${kindOf(x)}`])));
  check("a page is called pricing only when its name can be nothing else, so a post on rates is never read as theirs", !misread.length, misread);
  const p = run({ path: "/operators/jo-doe/", profiles: "/operators/" });
  p.go(4);
  const q = run({ path: "/blog/hiring", profiles: "/operators/" });
  q.go(4);
  check("on Revenue Nomad only a profile's own page is sent, by its name in the address", JSON.parse(String(p.posts[0]?.init.body)).p === "jo-doe" && q.posts.length === 0);
  check("Global Privacy Control, Do Not Track, a robot and a tab nobody looks at send nothing", [run({ nav: { globalPrivacyControl: true } }), run({ nav: { doNotTrack: "1" } }), run({ nav: { webdriver: true } }), run({ seen: "hidden" })].every((r) => (r.go(9), r.posts.length === 0)));
  const framed = run({ frame: true });
  framed.go(9);
  check("inside a frame on some other website the line sends nothing, so that website's visitors are never counted as this one's", framed.posts.length === 0, framed.posts);
  // The line itself, in a page that is still loading and in one that has loaded (as a tag manager adds it).
  const inPage = (line: string, readyState: string, o: { nav?: object; win?: object; frame?: boolean } = {}) => {
    const added: string[] = [];
    const waits: (() => void)[] = [];
    const later: (() => void)[] = [];
    const doc = {
      readyState, head: { appendChild: (x: { src?: string; at: string[] }) => void added.push([x.src, ...x.at].join(" ")) },
      createElement: (tag: string) => ({ tag, at: [] as string[], setAttribute(k: string, v: string) { this.at.push(`${k}=${v}`); } }),
    };
    const code = /^<script>([^<]*)<\/script>$/.exec(line)?.[1];
    if (code === undefined) return ["asks at once, and the page's load waits"];
    vm.runInNewContext(code, { window: { ...pageWindow(o.frame), ...o.win, addEventListener: (what: string, f: () => void) => void (what === "load" && waits.push(f)) }, navigator: { ...o.nav }, document: doc, setTimeout: (f: () => void) => void later.push(f) });
    const timers = () => { while (later.length) later.shift()!(); };
    timers(); // a timer set while the page loads runs before it has loaded
    const steps = [added.length];
    if (readyState !== "complete") for (const f of waits) f(); // a page that has loaded never says so again
    steps.push(added.length); // the load event itself is over before anything is asked
    timers();
    steps.push(added.length);
    return [steps.join(), ...added];
  };
  const asks = "https://merlin.example.com/api/visitors/script data-site=v_KEY";
  check(
    "the line asks Merlin for its script only once the page has loaded, once, with whose site it is; a page that is already there is asked at once",
    [["loading", "0,0,1"], ["interactive", "0,0,1"], ["complete", "1,1,1"]].every(([state, steps]) => inPage(siteLine("https://merlin.example.com", "v_KEY"), state).join("|") === `${steps}|${asks}`) && inPage(siteLine("https://merlin.example.com", "v_KEY", true), "loading")[1] === `${asks} data-profiles=/operators/`,
    [inPage(siteLine("https://merlin.example.com", "v_KEY"), "loading"), inPage(siteLine("https://merlin.example.com", "v_KEY", true), "complete")],
  );
  const quiet = [{ nav: { globalPrivacyControl: true } }, { nav: { doNotTrack: "1" } }, { win: { doNotTrack: "1" } }, { frame: true }].flatMap((o) => [false, true].flatMap((profiles) => ["loading", "complete"].map((state) => inPage(siteLine("https://merlin.example.com", "v_KEY", profiles), state, o).join("|"))));
  check("with Do Not Track or Global Privacy Control on, or inside a frame, the line never asks Merlin for its script", quiet.length === 16 && quiet.every((x) => x === (x.startsWith("0") ? "0,0,0" : "")), quiet);
  check("the second choice, for a website that blocks scripts written in its pages, is a plain tag", plainLine("https://merlin.example.com", "v_KEY", true) === '<script async src="https://merlin.example.com/api/visitors/script" data-site="v_KEY" data-profiles="/operators/"></script>');
  check("the line keeps nothing in the browser", !/cookie|localStorage|sessionStorage|indexedDB|referrer[^P]|userAgent/.test(visitorsScript("https://merlin.example.com")));
}

/* ---------- the policy ---------- */
{
  const P = await import("../lib/policy/visitors");
  const { POLICY } = await import("../lib/policy/core");
  const words = [P.visitorsPart().intro, ...P.visitorsPart().lines, P.visitorsPart().cookies, P.visitorsChange(), ...P.visitorsServices().map((x) => x.gets)].join(" ");
  check("Privacy 1.10 is what names it, and today's version still does: no earlier version does", P.visitorsInPolicy() && POLICY.version === "1.18" && P.visitorsInPolicy("1.10") && !P.visitorsInPolicy("1.9"));
  const has = (...parts: string[]) => parts.filter((x) => !words.includes(x));
  const numbers = has(
    "up to 30 days", `the kind of page, for ${C.VISITORS_KEEP_DAYS} days`, `until ${C.VISITORS_KEEP_DAYS} days after each was last shown to you`, `never which one, for ${C.COUNTS_KEEP_DAYS} days`, `a new one counts after ${C.FN_SETTLE_DAYS} days`,
    `${C.POOL_PEOPLE} or more other fractionals in ${C.POOL_DAYS} days`, `once ${C.POOL_FLOOR} or more others in it have a place here`, `once ${C.POOL_FLOOR} or more others have one`, `At most ${C.SHOWN_MAX} members are told that`, `${C.POOL_DAYS} days after the visit at the latest`,
  );
  check("its words say the code's own numbers", !numbers.length && !/\u2014|\bAI\b/.test(words), numbers);
  const facts = has(
    "never at whom", "fractionals in every function together", "a company you work with shows to you as your client.", "The day you first acted on one, by adding it to your pipeline or writing to it", "The list others are told from: once a day Merlin saves the company", "No member is in it",
    "the day it was last heard from, never the time", `The names of the companies go ${C.VISITORS_KEEP_DAYS} days after their last visit.`, "that word stays with a scrambled form of the name", P.sitesSaid() ? "so there every browser asks for it" : "every browser that opens the page asks Merlin for it", "public number", "public directory of names",
  );
  // Members' own websites: their words come and go with the switch, and without it the part is word for word what was published.
  {
    const { createHash } = await import("node:crypto");
    const print = (sites: boolean) => createHash("sha256").update(JSON.stringify([P.visitorsPart(false, sites), P.visitorsServices(sites), P.visitorsChange(sites)])).digest("hex").slice(0, 16);
    const all = (sites: boolean) => [...P.visitorsPart(false, sites).lines, P.visitorsPart(false, sites).cookies, P.visitorsChange(sites)].join(" ");
    const NEW = ["Your own website: add only one that is yours", "Merlin keeps your yes and its day until you take the website off. The website of your client or a company in your pipeline can't be added.", "If you visited a fractional's website: turn on Do Not Track or Global Privacy Control", "It never sends that address to another lookup source.", "keeps its own log of requests to it, and that log holds internet addresses", "The plain line, for websites that block scripts written in their pages, cannot check first, so there every browser asks for it.", "linked to Merlin or you add your own website"];
    check("with members' own websites off, the policy's part, its service and its change are word for word as published", print(false) === "78bd7a4cfbfac1f4" && !P.sitesSaid({ RN_VISITORS: "1" }) && !P.sitesSaid({ RN_VISITORS_SITES: "1" }) && NEW.every((x) => !all(false).includes(x)), print(false));
    check("on, they say what a website adds: whose it must be, the yes that is kept, how a visitor says no, California's one lookup, the host's log and the plain line", P.sitesSaid({ RN_VISITORS: "1", RN_VISITORS_SITES: "1" }) && NEW.every((x) => all(true).includes(x)) && !all(true).includes("so every browser that opens the page asks") && !/\u2014|\bAI\b/.test(all(true)), NEW.filter((x) => !all(true).includes(x)));
check("once Merlin counts visits, the statement says so in the owner's sentence, and not before", W.noticeWords() === W.NOTICE && !W.NOTICE.includes(W.NOTICE_COUNTS) && W.noticeWords(true) === "This website uses Merlin to see which companies visit, using your internet address to find the company, not the person. It also counts visits by day and kind of page. Turn on Do Not Track or Global Privacy Control in your browser and Merlin looks nothing up." && decodeURIComponent(W.mailWords({ website: "a.example", line: "l", plain: "p" }, true)).includes(W.noticeWords(true)));
check("the statement for a privacy page is two sentences, names companies and never people, and says how a visitor says no, as /privacy does", W.NOTICE === "This website uses Merlin to see which companies visit, using your internet address to find the company, not the person. Turn on Do Not Track or Global Privacy Control in your browser and Merlin looks nothing up." && !/people|identit|who you are|does not save/i.test(W.NOTICE) && P.visitorsPart(false, true).lines.some((x) => x.includes("turn on Do Not Track or Global Privacy Control in your browser, and Merlin looks nothing up")));
    {
      const T = await import("../lib/visitors/siteSteps");
      const site = { website: "anaasks.example", line: siteLine("https://merlin.example.com", "v_KEY"), plain: plainLine("https://merlin.example.com", "v_KEY") };
      const prompt = T.sitePrompt({ ...site, notice: W.NOTICE });
      const times = (x: string) => prompt.split(x).length - 1;
      check("the prompt for Claude or ChatGPT holds both lines exactly, once each, and the plain one second", times(site.line) === 1 && times(site.plain) === 1 && prompt.indexOf(site.line) < prompt.indexOf(site.plain));
      check("it has a part for every builder on the card and the rest, one for code and one for anything else", ["WordPress", "Webflow", "HubSpot", "Framer", "Squarespace", "Wix", "GoDaddy", "Duda", "Ghost", "Drupal", "Lovable", "Replit", "Bolt", "v0", "Base44", "Emergent", "Built with code", "Something else"].every((n) => times(`\n## ${n}`) === 1) && T.CARD_BUILDERS.every((b) => times(`\n## ${b.name}`) === 1));
      check("the steps on the card are the prompt's, word for word, and the last one, opening the website once, is said once at its end", [...T.CARD_BUILDERS, ...T.BUILDERS].every((b) => !b.steps || prompt.includes(b.steps.slice(0, -1).map((x, n) => `${n + 1}. ${x}`).join("\n"))) && times("Open your website to check it works.") === 1 && prompt.indexOf("Open your website to check it works.") > prompt.indexOf("At the end:"));
      check("a card's steps are one short statement each, 7 at most, and end with opening the website", T.CARD_BUILDERS.every((b) => (b.steps ? b.steps.length <= 7 && b.steps.every((x) => x.split(" ").length <= 12 && !/[a-z], (?:and|then|so|not)\b|: /.test(x) && !/\. [A-Z]/.test(x)) && b.steps.at(-1) === "Open your website to check it works." : !!b.cant && prompt.includes(b.cant))) && T.CARD_BUILDERS.at(-1)!.key === "else");
      check("no menu is said without that builder's own page and the day it was read; Webflow, Duda and Drupal, not read, are not on the card", T.BUILDERS.every((b) => (!b.steps && !b.tool) || (/^https:\/\//.test(b.help ?? "") && /^\d{4}-\d\d-\d\d$/.test(b.read ?? ""))) && T.CARD_BUILDERS.map((b) => b.name).join() === "WordPress,HubSpot,Framer,Squarespace,Wix,GoDaddy,Ghost,Lovable,Replit,Bolt,v0,Base44,Emergent,Built with code,Something else" && !/shopify/i.test(prompt));
      const asks = T.chatRequest(site.line);
      check("a website built by chatting has one request, for all of them: the line once, nothing else changed, shown first, and the same words in the prompt", asks.split(site.line).length === 2 && /Change nothing else\. Show me the change first, and wait for my yes\./.test(asks) && prompt.includes(asks.replace(site.line, "[the line]")));
      check("it looks first, changes nothing else, waits for a yes, gives the steps when it can't, checks the page at the end, and ends with the privacy statement", ["Look first whether either line is on the website already.", "Change nothing else but my privacy page, at the end.", "wait for my yes before you save or publish it", "give me the steps by hand", "check that the line is on the page, once", "add this statement to my privacy page", `If Merlin still waits for the line, tell me: "${T.OPEN_LONG}"`].every((x) => prompt.includes(x)) && prompt.endsWith(W.NOTICE));
      check("nothing of the member's is in it but the website and the line's own id: no email, sign-in or key", !/@|rn_table|token|[?&]k=/i.test(prompt.replace(site.line, "").replace(site.plain, "")) && !prompt.replaceAll("v_KEY", "").includes("v_"));
      check("it stays short enough to paste, and the line fits Webflow's 2,000 characters", prompt.length < 8000 && site.line.length < 2000 && !/\u2014/.test(prompt), [prompt.length, site.line.length]);
      const mail = decodeURIComponent(W.mailWords(site));
      check("the email to the web person has both lines and the same statement for the privacy page", mail.includes(`${site.line}\n\nUse this one if the website blocks scripts written in its pages:\n\n${site.plain}`) && mail.includes(`Add this statement to the website's privacy page:\n\n${W.NOTICE}`));
      const sheet = src("app/post/ui3/look2/SiteSteps.tsx");
      check("the prompt is always copied before Claude or ChatGPT can be opened, and never travels in the link", /const ask = async \(\) => setAsked\(\(await copyText\(prompt\)\) \? "yes" : "no"\);/.test(sheet) && !/window\.open|\?q=/.test(sheet) && (sheet.match(/setAsked\(/g) ?? []).length === 2);
    }
  }
  // California: the sentence and the code turn with one setting.
  const was = process.env.RN_VISITORS_PACIFIC;
  const turned = [undefined, "0", "1"].map((v) => {
    if (v === undefined) delete process.env.RN_VISITORS_PACIFIC;
    else process.env.RN_VISITORS_PACIFIC = v;
    const line = P.visitorsPart().lines.find((x) => x.startsWith("Who is left out"))!;
    return [/ or is Pacific Time, California's, and robots\./.test(line), ...["America/Los_Angeles", "US/Pacific", "America/New_York", "America/Phoenix", "Europe/London"].map((z) => C.zoneRuled(z))].join();
  });
  if (was === undefined) delete process.env.RN_VISITORS_PACIFIC;
  else process.env.RN_VISITORS_PACIFIC = was;
  check("a browser on Pacific Time is left out, and the policy says so; only RN_VISITORS_PACIFIC=1 changes both, together", turned.join("|") === ["true,pacific,pacific,,,abroad", "true,pacific,pacific,,,abroad", "false,,,,,abroad"].join("|"), turned);
  const all = Intl.supportedValuesOf("timeZone").concat("US/Pacific", "US/Pacific-New", "PST8PDT").filter((z) => C.inUsZone(z) && !C.zoneRuled(z));
  const clock = (z: string) => [0, 6].map((m) => new Intl.DateTimeFormat("en-US", { timeZone: z, hour: "numeric", minute: "numeric" }).format(new Date(Date.UTC(2026, m, 15)))).join();
  check("no zone that is looked up keeps California's time", all.length > 10 && !all.some((z) => clock(z) === clock("America/Los_Angeles")), all.filter((z) => clock(z) === clock("America/Los_Angeles")));
  check("it says that Merlin looks up who visits its own public pages, and that only the owner sees it, in the part and under Changes", [words, P.visitorsChange()].every((w) => /Merlin also looks up which company visits its own public pages/.test(w) && /only Merlin's owner sees that/i.test(w)) && /Merlin's own public pages/.test(P.visitorsServices()[0].gets));
  check("they name everything that is kept: what others are told and from which saved list, who acted and until when, and the day a place was last heard from", !facts.length && !/shows to you alone|Both are deleted/.test(words), facts);
}

/* ---------- 6. the screens ---------- */
const React = await import("react");
(globalThis as { React?: unknown }).React = React;
{
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { AppCtxProvider } = await import("../app/post/shell/pages");
  const { UiCtx } = await import("../app/post/ui");
  const L = await import("../app/post/ui3/Looking");
  const N = await import("../app/post/ui3/LookNote");
  const D = await import("../app/post/admin3/Data3");
  const el = React.createElement as (...a: unknown[]) => never;
  const noop = () => {};
  const draw = (x: unknown) => renderToStaticMarkup(el(AppCtxProvider, { value: { me: { id: "m", name: "Mira Okafor" }, byId: new Map(), infos: [], openCompany: noop, openProfile: noop, openPage: noop } }, el(UiCtx.Provider, { value: { openAdd: noop } }, x)));
  const text = (html: string) => html.replace(/<\/(b|small|span|i|p|h1|h2|li|button)>/g, "|").replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").split("|").map((x) => x.trim()).filter((x) => x && !/^[A-Z]$/.test(x)); // not a logo's letter
  const rec = (o: { why?: string; way?: object } = {}) => ({ id: "co_1", name: "Copperleaf Logistics", reason: o.why ? { line: o.why, signal: "Hiring" } : null, status: { key: "none" }, nextStep: { label: "" }, wayIn: o.way ?? null }) as never;
  const connected = { ...(way("write", "Omar Haddad", "decides", "Omar Haddad decides there.", true) as unknown as { wayIn: object }).wayIn, button: "Write to Omar" };
  const sub = { ...connected, nodes: [{ label: "You", sub: null, role: "you" }, { label: "Omar Haddad", sub: "CEO \u00b7 hired their fractional RevOps lead", role: "decides" }] };
  const facts = { kind: "Logistics", size: "200 to 500 people", place: "Texas", hiring: "Fractional CFO", know: false };
  const none = { kind: null, size: null, place: null, hiring: null, know: false };
  const r = (o: object = {}) => ({ id: "co_1", name: "Copperleaf Logistics", website: "copperleaf.example", locked: false, shut: !!(o as { locked?: boolean }).locked, client: null, key: "h_x", opens: null, about: facts, ...read, ...o }) as never;
  const cardOf = (x: unknown, c: unknown = null, today = T0) => text(draw(el(L.Card, { r: x, i: null, rec: c, today, on: false, onClick: noop })));
  const oneOf = (x: unknown, c: unknown = null, fn: string | null = "Finance", plan: unknown = null) => draw(el(L.One, { r: x, plan, rec: c, today: T0, fn, go: noop, set: noop }));
  const hiring = "Copperleaf Logistics is hiring a Fractional CFO.";
  check("a card says its size and place, that it is hiring, and the tie the member has there, each once", JSON.stringify(cardOf(r(), rec({ why: hiring, way: sub }))) === JSON.stringify(["Copperleaf Logistics", "Today", "200 to 500 people \u00b7 Texas", "Hiring a Fractional CFO", "Back again", "Read pricing", "You're connected with Omar"]), cardOf(r(), rec({ why: hiring, way: sub })));
  const titled = rec({ why: "Copperleaf Logistics is hiring a Fractional VP of Sales.", way: sub });
  const asSales = { about: { ...facts, hiring: "Fractional Sales Leader" } };
  check("an open role has one title on the card and on the page, and a locked company's never shows", [cardOf(r(asSales), titled), text(oneOf(r(asSales), titled))].every((x) => x.includes("Hiring a Fractional VP of Sales") && !x.join().includes("Sales Leader")) && cardOf(r({ ...asSales, locked: true, id: null, name: null, website: null }), titled).includes("Hiring a Fractional Sales Leader") && cardOf(r(asSales), rec({ why: "Copperleaf Logistics raised a round.", way: sub })).includes("Hiring a Fractional Sales Leader"), cardOf(r(asSales), titled));
  const page = text(oneOf(r(), rec({ why: hiring, way: sub })));
  check("the page says someone at the company, and who decides there, never that they looked", page.includes("Someone at Copperleaf Logistics read your pricing.") && page.indexOf("Who decides there") + 1 === page.indexOf("Omar Haddad, CEO") && page.includes("You're connected") && page.includes("Hiring a Fractional CFO") && page.includes("Write to Omar") && !page.some((x) => /RevOps/.test(x)), page);
  check("the company's name is said once on its page", page.filter((x) => /Copperleaf Logistics/.test(x)).length === 1, page);
  check("a note that starts there says not to mention the visit, and no other note does", text(draw(el(N.FromVisit.Provider, { value: true }, el(N.DontMention)))).join() === "Merlin can't tell who visited, so don't mention the visit." && draw(el(N.DontMention)) === "" && ["app/post/MoveNote.tsx", "app/post/FollowUpSheet.tsx", "app/post/ui3/Warm.tsx"].every((f) => src(f).includes("<DontMention />")));
  const clientPage = text(oneOf(r({ client: "now" }), rec({ why: hiring, way: sub })));
  check("a member's own client is marked, with nobody to write to and nothing to add", cardOf(r({ client: "now" })).includes("Your client") && cardOf(r({ client: "past" })).includes("Past client") && clientPage.includes("Your client") && clientPage.includes("Open the company") && !clientPage.some((x) => /Omar|Add to pipeline|Who decides/.test(x)), clientPage);
  const earlier = r({ ...own[2] });
  check("an earlier company says when it last looked, and is in a group of its own", cardOf(earlier, rec({ why: hiring })).join() === `Copperleaf Logistics,Last looked ${W.dayWord(back(20), T0)},Hiring a Fractional CFO` && JSON.stringify(L.groupsOf([r(), earlier, r({ client: "now" })] as never).map((g) => [g.name, g.rows.length])) === JSON.stringify([[null, 1], ["Earlier", 1], ["Companies you've worked with", 1]]) && L.groupsOf([]).length === 0, cardOf(earlier, rec({ why: hiring })));
  const lockedPage = text(oneOf(r({ locked: true, name: null, website: null })));
  check("a locked company is described, never named, and Wrong company needs a name to be wrong", lockedPage.includes("Someone at this company read your pricing.") && !lockedPage.some((x) => /Copperleaf|Wrong company/.test(x)) && page.includes("Wrong company?"), lockedPage);
  const hid = [{ ref: "h_1", id: "co_1", name: "Copperleaf Logistics", website: "copperleaf.example", locked: false }, { ref: "h_2", id: null, name: null, website: null, locked: true, shut: true }].map((x) => ({ key: x.ref, shut: false, opens: null, about: none, ...x })) as never;
  const hides = draw(el(L.HiddenList, { rows: hid, set: noop }));
  const after = (r: object, mine: object[], others: object[] = []) => L.againWords("Quarry Tools", { id: null, name: null, website: null, locked: false, ...r } as never, { mine, others } as never);
  check(
    "Show again says a company is back only when it is on the list: one that others hid too, or with no visit left, is only off the hidden ones",
    after({ website: "quarrytools.example" }, [{ website: "quarrytools.example" }]) === "Quarry Tools is back on your list." && after({ id: "c_1" }, [], [{ id: "c_1", website: null }]) === "Quarry Tools is back on your list." &&
      after({ id: "c_1", website: "quarrytools.example" }, [{ id: "c_2", website: "fernhill.example" }]) === "Quarry Tools is off your hidden list." && after({}, [{ id: null, website: null }]) === "Quarry Tools is off your hidden list." &&
      /toast\(againWords\(name, r, x\.view\)\);/.test(src("app/post/ui3/Looking.tsx")),
  );
  check(
    "the hidden ones stand behind one line, each with Show again, and none, no line; Undo stays when it doesn't go through",
    text(draw(el(L.Hidden, { rows: hid, set: noop }))).join() === "2 hidden" && draw(el(L.Hidden, { rows: [], set: noop })) === "" && text(hides).join() === "Copperleaf Logistics,Show again,A company,Show again" && /aria-label="Show Copperleaf Logistics again"/.test(hides) && /toast\(y\.error!, true, \{ action \}\)/.test(src("app/post/ui3/Looking.tsx")) && /onClick=\{\(\) => setOpen\(!open\)\}/.test(src("app/post/ui3/Looking.tsx")) && /\{open \? <HiddenList rows=\{rows\} set=\{set\} \/> : null\}/.test(src("app/post/ui3/Looking.tsx")) && (src("app/post/ui3/Looking.tsx").match(/<Hidden rows=\{view\.hidden\}/g) ?? []).length === 2,
    text(hides),
  );
  const other = { id: "co_1", key: "h_x", name: "Copperleaf Logistics", website: "copperleaf.example", locked: false, shut: false, opens: null, about: facts } as never;
  check("one at others says 3 or more, has Wrong company too, and no visits", (() => { const t = text(oneOf(other)); return t.includes("Copperleaf Logistics looked at 3 or more other CFOs in the last 7 days.") && t.includes("Wrong company?") && !/lk-trail/.test(oneOf(other)); })());
  check("a list over every function says fractionals, never the function, on the tab, in the headline and on a company's page", W.peersWord(null) === "fractionals" && W.othersWords(4, null) === "4 companies each looked at 3 or more other fractionals in the last 7 days." && text(oneOf(other, null, null)).includes("Copperleaf Logistics looked at 3 or more other fractionals in the last 7 days.") && !/(othersWords\([^)]*|peersWord\(|fn=\{)view\.fn/.test(src("app/post/ui3/Looking.tsx")));
  check("while a changed function waits, the line above the list says from when it counts, in 12 words or fewer", W.newFunctionWords("2027-01-01") === "Your new function counts here from Jan 1." && /at === "others" && view\.from && view\.peers \? <p className="lk-line">\{newFunctionWords\(view\.from\)\}<\/p> : null/.test(src("app/post/ui3/Looking.tsx")));
  check("a headline breaks into even lines, the one-line cards' too, so no word stands alone on a phone", [/\.lk-h1 \{[^}]*text-wrap: balance/, /\.lk-detail h2 \{[^}]*text-wrap: balance/, /\.lk-row > b \{[^}]*text-wrap: balance/].every((x) => x.test(src("app/post/ui3/looking.css"))));
  const fresh = oneOf(r({ id: null, name: null }));
  check("a company Merlin has no record of is added by its website, on the company's own form", text(fresh).includes("Add this company") && /ui\.openAdd\(\{ query: r\.website \?\? "", mode: "company" \}\)/.test(src("app/post/ui3/Looking.tsx")));
  const screen = src("app/post/ui3/Looking.tsx");
  check("once it is on file the list is read again by itself, so its card stops asking to add it", /c\.byId\.values\(\)\]\.flatMap\(\(i\) => \(i\.domain && sites\.has\(i\.domain\)/.test(screen) && /useEffect\(\(\) => void \(filed && load\(\)\), \[filed, load\]\)/.test(screen));
  check("on a phone the company is a screen of its own, and Where Merlin looks is one everywhere: Back closes it and stays in Crystal Ball", /on \? openBackEntry\(\(\) => f\.current\(\)\) : undefined/.test(screen) && /useScreen\(setup && !!row, \(\) => setSetup\(false\)\)/.test(screen) && /useScreen\(one && !setup && !!picked, \(\) => setSel\(null\)\)/.test(screen));
  check("a website in the headline stays on one line at its hyphen, and a long one never stretches the card", text(oneOf(r({ id: null, name: null, website: "fernhill-data.example" }))).includes("Someone at fernhill-\u2060data.example read your pricing.") && /\.lk-detail h2 \{[^}]*overflow-wrap: anywhere/.test(src("app/post/ui3/looking.css")));
  check("a company on file asks for its logo by its own id, one that isn't by its website", /<CompanyLogo [^>]*domain=\{r\.website\}[^>]*seed=\{r\.id \?\? undefined\}/.test(src("app/post/ui3/Looking.tsx")));
  check("two companies with no name are two cards: each row has a key of its own", /\.map\(\(r\) => \(\{ r, k: r\.key \}\)\);/.test(src("app/post/ui3/Looking.tsx")));
  check("each card has an arrow, and its tags are not the buttons' color", (() => { const css = src("app/post/ui3/looking.css"); return /class="[^"]*lk-go/.test(draw(el(L.Card, { r: r(), i: null, rec: null, today: T0, on: false, onClick: noop }))) && /\.lk-tags \.again \{ background: #f1f6df/.test(css) && !/\.lk-tags[^\n]*var\(--m-(lime|accent|cta)/.test(css); })());
  // Who the card shows, and who the button writes to.
  const intro = { wayIn: { kind: "intro", head: "Priya can introduce you.", linked: false, nodes: [{ label: "You", sub: null, role: "you" }, { label: "Priya", sub: null, role: "between" }, { label: "Omar Haddad", sub: "CEO", role: "decides" }] } };
  const deal = (o: object) => ({ id: "d", company: "co_1", stage: "sent", to: { name: "Omar Haddad", role: "CEO" }, ...o }) as never;
  const shown = (d: unknown) => { const x = L.personAt(intro as never, d as never); return x ? [x.is, x.label, x.tie].join("|") : null; };
  check("the card shows who the button writes to: the way in, then the person the deal is with, and nobody while someone was asked for an intro", shown(null) === "Your way in|Priya|Can introduce you" && shown(deal({ stage: "reach" })) === shown(null) && shown(deal({})) === "Your contact there|Omar Haddad|" && shown(deal({ to: {} })) === null && shown(deal({ intro: { status: "asked", by: "Priya" } })) === null, [shown(null), shown(deal({}))]);
  check("a tie under a person's name doesn't say the name again", [W.tieWords("Priya can introduce you."), W.tieWords("You know Omar"), W.tieWords("You're connected with Omar"), W.tieWords(null)].join() === "Can introduce you,You know them,You're connected,");
  const lk = src("app/post/ui3/Looking.tsx");
  check(
    "the page keeps its place: a company just added stays open, Back returns to where the list was, and Wrong company? closes only its own",
    /onClick=\{\(\) => \(hold\(\), ui\.openAdd\(/.test(lk) && /hold=\{\(\) => setSel\(row\.r\.key\)\}/.test(lk) && /window\.scrollTo\(0, listAt\.current\)/.test(lk) && /setSel\(\(x\) => \(isAt\(row\.r, x\) \? null : x\)\)/.test(lk),
  );
  check("Added to your pipeline stays under the note, and Choose alerts opens at its row, which is there", /behind: true \}\)\)\}/.test(lk) && /behind: go\.behind/.test(src("app/post/ui3/data.ts")) && /ALERT_ROW = "notif-looking"/.test(lk) && /id=\{`notif-\$\{r\.id\}`\} tabIndex=\{-1\}/.test(src("app/post/settings/SettingsPage.tsx")) && /openSettings\(c\.openPage, "notif", null, ALERT_ROW\)/.test(lk));
  check("a place says no company could be named only once a company looked or it has been on for a week", /p\.status === "working" && p\.settled\) \? countWords\(0\) : "See which companies look at you\."/.test(lk));
  // A company the plan doesn't name.
  const PLAN = (name: "free" | "pro" | "ultra", used = 0) => ({ name, used, most: C.NAMES_MONTH_MAX[name] });
  const bare = (o: object = {}) => r({ id: null, name: null, website: null, locked: true, opens: { person: true, way: true }, days: [{ day: T0, pages: ["profile"] }, { day: back(2), pages: ["profile"] }], dayCount: 2, back: true, ...o });
  const freePage = text(oneOf(bare(), null, "Finance", PLAN("free")).replace(/<\/(article|ul)>/g, "|"));
  check(
    "Free: what it is and did, what its name opens, one way to it, and its open role, with the days counted and never how often",
    JSON.stringify(freePage) === JSON.stringify(["Looked at you", "A logistics company read your profile on 2 of the last 7 days.", "200 to 500 people", "Texas", "Company", "Who to write to", "Your way in", "See who it is with Pro", "Open role", "This company is hiring a Fractional CFO."]) &&
      cardOf(bare()).join("|") === "Logistics company|Today|200 to 500 people \u00b7 Texas|Hiring a Fractional CFO|Back again",
    [freePage, cardOf(bare())],
  );
  const said = (o: object, d: object = {}) => W.unnamedWords({ ...facts, ...o } as never, { days: [{ day: T0, pages: ["profile"] }], dayCount: 1, latest: T0, back: false, ...d } as never);
  check(
    "its sentence reads right for every kind, and says no more than the visits do",
    [said({}), said({ kind: "Insurance" }), said({ kind: "IT" }), said({ kind: null }), said({}, { back: true }), said({}, { days: [{ day: T0, pages: ["home"] }] }), said({}, { days: [{ day: T0, pages: ["pricing", "profile"] }], back: true })].join(" ") ===
      "A logistics company read your profile. An insurance company read your profile. An IT company read your profile. A company read your profile. A logistics company read your profile again. A logistics company looked at you. A logistics company read your pricing.",
    [said({}), said({ kind: "IT" })],
  );
  const onNames = (plan: unknown, full: boolean, unnamed: number) => text(draw(el(L.Names, { plan, today: "2026-12-25", full, unnamed })));
  check(
    "over the list: Free has the way to names, Pro how many of the month are used, and a full month when the next come, with no plan nobody can buy",
    onNames(PLAN("free"), false, 3).join() === "See their names with Pro" && onNames(PLAN("free"), false, 1).join() === "See who it is with Pro" && !onNames(PLAN("free"), false, 0).length &&
      onNames(PLAN("pro", 12), false, 0).join("|") === "12 of 75 names|December" && onNames(PLAN("pro", 75), true, 2).join("|") === "75 of 75 names|75 new names on January 1." && onNames(PLAN("ultra", 200), true, 2).join("|") === "200 of 200 names|200 new names on January 1." && onNames(PLAN("pro", 120), true, 2)[0] === "75 of 75 names",
    [onNames(PLAN("pro", 12), false, 0), onNames(PLAN("pro", 75), true, 2)],
  );
  const fullPage = [oneOf(bare(), null, "Finance", PLAN("pro", 75))].map(text);
  check("one company past the month's names says when new names come, and offers no plan nobody can buy", !fullPage[0].some((x) => /Ultra|with Pro/.test(x)) && fullPage[0].includes("75 new names on January 1.".replace("January 1", W.monthWords(T0).next)), fullPage);
  check("the month and the day of the next names, over a year's end and in a short month", JSON.stringify([W.monthWords("2026-12-31"), W.monthWords("2027-02-01")]) === JSON.stringify([{ month: "December", next: "January 1" }, { month: "February", next: "March 1" }]));
  const inTrial = oneOf(r({ shut: true }), null, "Finance", PLAN("pro", 3));
  check("in the trial a company named here and not opened yet has its name, its own logo and one tap to open it", text(inTrial).includes("Someone at Copperleaf Logistics read your pricing.") && text(inTrial).includes("Open the company") && !text(inTrial).includes("Write a note") && text(inTrial).includes("Wrong company?"), text(inTrial));
  const { planCards } = await import("../lib/billing/compare");
  const lines = (looking: boolean, ultra = false) => planCards({ closeHidden: !ultra, soon: [] } as never, looking).map((x) => x.items.filter((i) => /identified a month|looked at you/.test(i)).join());
  check("each plan says what it has here in one line, and nothing of it while the switch is off", [lines(true), lines(true, true)].every((x) => x.join("|") === "What kind of company looked at you|Up to 75 companies identified a month in Visitors|Up to 200 companies identified a month in Visitors") && lines(false).join("") === "" && JSON.stringify(planCards()) === JSON.stringify(planCards(undefined, false)), lines(true));
  const place = (o: object = {}) => ({ id: "profile", kind: "profile", website: null, connected: true, linked: true, missing: false, on: true, status: "working", ...o });
  const setup = (places: object[], more: object = {}) => draw(el(L.SetUp, { view: { today: T0, fn: "Finance", peers: "Finance", from: null, mine: [], others: [], places, sites: false, ...more }, set: noop, title: "Where Merlin looks" }));
  const link0 = text(setup([place({ linked: false, connected: false, on: false, status: "waiting" })]));
  check("Where Merlin looks says where, with one button to add the profile and one for alerts", JSON.stringify(link0) === JSON.stringify(["Where Merlin looks", "Revenue Nomad profile", "Not on Merlin yet", "Add it", "Hear when a company looks.", "Choose alerts"]), link0);
  check("that button opens Settings at the Revenue Nomad card, which is there", /if \(step === "settings"\) return openSettings\(c\.openPage, "profile", null, "rn-link"\)/.test(screen) && /<div id="rn-link" tabIndex=\{-1\}>\s*<RnLinkCard/.test(src("app/post/settings/SettingsPage.tsx")));
  check("a member whose profile isn't on Merlin is told so above the companies at others too, with the same button", text(draw(el(L.AddProfile, { set: noop }))).join("|") === "See who looks at you.|Add your profile" && L.profileToAdd([place({ linked: false })] as never) && !L.profileToAdd([place()] as never) && !L.profileToAdd([place({ linked: false, missing: true })] as never) && /\{!mine\.length && profileToAdd\(view\.places\) \? <AddProfile set=\{setView\} \/> : null\}/.test(screen) && (screen.match(/ = useAddProfile\(set\);/g) ?? []).length === 2);
  const step = (o: object) => L.addStep({ on: true, ...o } as never);
  const found = { status: "found", linked: false, review: null };
  check("either button asks Revenue Nomad first, and opens Settings only when its card has something on it", step({ status: "ask" }) === "settings" && step({ ...found, review: { seats: [], facts: [], skipped: 0 } }) === "settings" && step(found) === "link" && step({ ...found, linked: true }) === "linked" && step({ status: "none" }) === "none" && step({ status: "later" }) === "later" && step({ on: false }) === "later" && /await askRn\(find \? \{ op: "find" \} : undefined\);\s*let step = /.test(screen));
  check("the card is brought into view when it is drawn, once, and not while its place is still empty", /useEffect\(\(\) => void \(shown && tell\.current\?\.\(\)\), \[shown\]\)/.test(src("app/post/rnlink/RnLink.tsx")) && /onShown=\{onRnCard\}/.test(src("app/post/settings/SettingsPage.tsx")) && /toRnCard = useRef\(land\.at === "rn-link"\);\s*const onRnCard = \(\) => \{\s*if \(toRnCard\.current\) setToSwitch\("rn-link"\);\s*toRnCard\.current = false;/.test(src("app/post/settings/SettingsPage.tsx")) && / onRnCard=\{onRnCard\} \/>/.test(src("app/post/settings/SettingsPage.tsx")));
  check("what is said when Settings has nothing to show is short, and names Revenue Nomad", (["linked", "none", "later"] as const).every((k) => /Revenue Nomad/.test(W.ADD_WORDS[k]) && W.ADD_WORDS[k].split(" ").length <= 10));
  check("with no profile on Revenue Nomad there is nothing to tap that can't work", (() => { const t = text(setup([place({ linked: false, missing: true, connected: false, on: false, status: "waiting" })])); return t.includes("No public profile under your sign-in email") && !t.includes("Add it"); })());
  const waiting = { kind: "website", website: "anaasks.example", id: "v_1", connected: false, status: "waiting", line: "<script>1</script>", plain: '<script async src="https://merlin.example.com/api/visitors/script"></script>' };
  const web = (o: object = {}) => setup([place(), place({ ...waiting, ...o })], { sites: true });
  check(
    "a website that waits for its line has the line to copy or email, the plain one behind How this works, and a way to put a mistyped one right until it was heard from",
    text(web().replace(/<\/a>/g, "|</a>")).slice(6).join("|") === "Copy the line|Email my web person|How this works|Use the plain line if your website blocks scripts written in its pages.|Allow merlin.example.com for scripts and connections if your website has a content security policy.|Copy the plain line|Change the website|Hear when a company looks.|Choose alerts" &&
      /onClick=\{\(\) => copy\(waits\.line!\)\}>\s*Copy the line/.test(src("app/post/ui3/Looking.tsx")) && /onClick=\{\(\) => copy\(waits\.plain!\)\}>\s*Copy the plain line/.test(src("app/post/ui3/Looking.tsx")) &&
      !text(web({ connected: true })).includes("Change the website") && decodeURIComponent(/mailto:[^"]+/.exec(web().replace(/&amp;/g, "&"))![0]).includes(`${waiting.line}\n\nUse this one if the website blocks scripts written in its pages:\n\n${waiting.plain}`),
    text(web()),
  );
  check("a member with no function is asked for it", text(setup([place()], { fn: null })).includes("Pick your function") && !text(setup([place()])).includes("Pick your function"));
  check("a card and the page never say one sentence twice", [page, clientPage, lockedPage, link0, freePage, ...fullPage].every((t) => new Set(t).size === t.length), [page, clientPage, lockedPage, link0].map((t) => t.filter((x, n) => t.indexOf(x) !== n)));

  const day0 = { day: T0, ruled: { home: 5, vpn: 2 }, visits: 200, companies: 2, named: 9, unconfirmed: 1, later: 3, unlinked: 40, taps: 2, lookups: 9, networks: 4, credits: 14 };
  const score = (o: object = {}) => text(draw(el(D.LookingCard, { d: { days: [day0], companies: 2, marks: { right: 0, wrong: 0 }, trial: { visits: 200, named: 1, acted: 1 }, limits: { day: 2_000, month: 10_000 }, price: { credits: 1_638, companies: 78 }, spend: { credits: 1_650, usd: 1.65, budgetUsd: 75 }, line: "<script>", plain: "<script async>", ...o } })));
  const s0 = score();
  check("the scorecard counts different companies, wrong ones, and the visits nobody could be asked about", s0.includes("2 companies looked at members in 30 days.") && [["Visits with a name", "9"], ["Couldn't be asked about", "A limit was reached, or a source was away", "3"], ["Profiles not on Merlin", "Not counted as visits", "40"], ["\u201cWrong company?\u201d taps", "2"]].every((x) => s0.join("|").includes(x.join("|"))), s0);
  check("test 1: 30 people at work, 9 in 10 names right; test 2: 90 days, the share named and who acted", s0.join("|").includes("Test 1: 30 people at work|Pass: 9 in 10 names right|None checked") && s0.join("|").includes("Test 2: 90 days|1 member acted on a name|Under 1% named") && !s0.some((x) => /20 companies|20 real/.test(x)), s0);
  const d3 = src("app/post/admin3/Data3.tsx");
  check(
    "it has both lines to copy, each on its own button, and says where the credits stop, all in",
    s0.includes("Copy the site's line") && s0.includes("Copy the plain line") && s0.join("|").includes("Firecrawl credits|Stops at 2,000 a day, 10,000 a month|14|Spent on visits this month|Not counted in the $75 monthly budget|1,650 credits, $1.65|Credits a named company|This month: 1,638 for 78 at members' own pages|21.0") && score({ price: { credits: 40, companies: 0 } }).join("|").includes("Credits a named company|No company named this month|None") && /copyText\(d\.line!\)\}>\s*Copy the site&apos;s line/.test(d3) && /copyText\(d\.plain!\)\}>\s*Copy the plain line/.test(d3),
    s0,
  );
  const verdict = (right: number, wrong: number) => score({ marks: { right, wrong } }).find((x) => / right/.test(x) && / of /.test(x) && !/Pass/.test(x));
  check("9 in 10 of 30 passes, less fails, and fewer than 30 is not said to do either", verdict(27, 3) === "27 of 30 right, passed" && verdict(26, 4) === "26 of 30 right, failed" && verdict(20, 1) === "20 of 21 right", [verdict(27, 3), verdict(26, 4), verdict(20, 1)]);
  const named = [{ website: "fernhill.example", name: "Fernhill Data", id: "co_1", how: "network", first: back(3), last: T0, taps: 1, owner: null }, { website: "birchwellsoftware.example", name: null, id: null, how: "sources", first: T0, last: T0, taps: 0, owner: "right" }];
  const nc = draw(el(D.NamesCard, { names: named, unchecked: 1, mark: async () => {} }));
  const nameHead = (list: object[], unchecked: number) => text(draw(el(D.NamesCard, { names: list, unchecked, mark: async () => {} })))[1];
  {
    // The owner's part on Merlin's own pages: totals add up, each company with its pages, last day and how, and nothing about a visitor.
    const d = { visits: 12, looked: 9, named: 2, companies: 1, credits: 11, most: { day: 20, month: 200 }, asked: 3, why: { home: 6, pacific: 3, unconfirmed: 1 }, names: [{ domain: "fernhill.example", website: "fernhill.example", name: "Fernhill Data", pages: ["home", "rates"], last: "2026-12-26", how: "network", owner: null }] };
    const page = draw(el(D.SelfCard, { d: d as never, mark: async () => {} }));
    const w = text(page).join(" | ");
    const none = text(draw(el(D.SelfCard, { d: { ...d, visits: 0, looked: 0, named: 0, companies: 0, credits: 0, asked: 0, why: {}, names: [] } as never, mark: async () => {} }))).join(" | ");
    check("Merlin's own pages: the owner sees the totals, why the rest got no name, and each company with its pages, last day and how", ["Only you see this", "Merlin named 1 company that visited Merlin in 30 days.", "Visits | 12", "Got a name | 2", "Home, mobile and internet providers | 6", "Pacific Time, never asked about | 3", "Not sure, so not named | 1", "Firecrawl credits | Stops at 20 a day, 200 a month | 11", "Fernhill Data", "Home, Rates", "Dec 26", "Its own network", "Right", "Wrong"].every((x) => w.includes(x)), w);
    const at = (x: string) => w.indexOf(x);
    check("...the companies come right under the headline, then three rows, then why the rest have no name, closed at first", at("30 days.") < at("Fernhill Data") && at("Fernhill Data") < at("Visits | 12") && at("Visits | 12") < at("Got a name | 2") && at("Got a name | 2") < at("Firecrawl credits") && at("Firecrawl credits") < at("Why the rest have no name") && at("Why the rest have no name") < at("Pacific Time") && /<details class="a3-what"><summary>Why the rest have no name<\/summary><ul[^>]*>(?:(?!<\/ul>).)*Home, mobile/.test(page), w);
    check("...and with nobody yet, it says so", none.includes("No one visited Merlin's public pages in 30 days.") && !none.includes("Right |"), none);
  }
  check("the owner's list counts every name still to check, not only those it shows", nameHead([named[1]], 30) === "Check 30 names." && nameHead([named[1], { ...named[1], website: "b.example" }], 0) === "All names are checked.");
  check("with the database away the card says so, with Try again", text(draw(el(D.LookingAway, { again: noop }))).join("|") === "Visitors|The visits couldn't be read.|Try again");
  check("the owner's list says how each name was found, with Right and Wrong", text(nc).includes("Check 1 name.") && text(nc).some((x) => /^Its own network · .+ · 1 member says wrong$/.test(x)) && text(nc).some((x) => /^Two sources agree · /.test(x)) && (nc.match(/>Right</g) ?? []).length === 2 && (nc.match(/>Wrong</g) ?? []).length === 2 && (nc.match(/aria-pressed="true"/g) ?? []).length === 1, text(nc));

  const A3 = await import("../app/post/alerts/model");
  const alertRows = (me: object) => A3.alertGroups({ me: { id: "m", name: "Mira", savedViews: [], plan: { name: "pro", tier: "pro" }, ...me } as never, email: true, digest: true, integ: null, close: null, alerts: null, starters: [], nowMs: NOW }).flatMap((g) => g.rows).filter((x) => x.id === "looking");
  const sw = alertRows({ visitors: true });
  check("A company looked at you is a switch in Notifications, for Slack, the bell and email", sw.length === 1 && sw[0].name === "A company looked at you" && sw[0].canSwitch && sw[0].on && ["email", "slack", "bell"].every((k) => sw[0].chips.some((c) => c.key === k)) && alertRows({}).length === 0, sw);
  const freeRow = alertRows({ visitors: true, plan: { name: "free", tier: null, live: true, gated: true } })[0];
  check("on Free its Slack switch is no Pro one", freeRow.chips.find((c) => c.key === "slack")!.state !== "pro" && freeRow.det === "You see what kind of company, never its name", freeRow);
  check("the number is on the tab", /\{n \? <span className="cb-n">\{n\}<\/span> : null\}/.test(src("app/post/ui3/Crystal.tsx")));
}

/* ---------- the server ---------- */
const dbName = `visitors_${process.pid}_${Math.floor(performance.now())}`;
const admin = new pg.Client({ connectionString: base });
await admin.connect();
await admin.query(`CREATE DATABASE ${dbName}`);
const url = Object.assign(new URL(base), { pathname: `/${dbName}` }).toString();
const db = new pg.Client({ connectionString: url });
await db.connect();
const dir = mkdtempSync(path.join(tmpdir(), "rn-visitors-"));
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const M = (id: string, name: string, more: object = {}) => ({ id, name, email: `${id.slice(2)}@${id.slice(2)}firm-made-up.co`, title: "Fractional CFO", token: `tok-${id}`, at: ago(60), ...more });
/** Five in Finance with a profile each, one in Marketing without, the owner (the first admin), a second admin, and one who has not said what they do. Twelve more in Finance fill the floor of 10 others. */
const FILL = Array.from({ length: 12 }, (_, i) => `m_f${i + 1}`);
const PROFILES: Record<string, string> = { m_ana: "ana-asks", m_ben: "ben-books", m_cat: "cat-counts", m_eve: "eve-evens", m_gus: "gus-gains", m_own: "olive-owner", ...Object.fromEntries(FILL.map((id) => [id, `filler-${id.slice(3)}`])) };
const PEOPLE = [...FILL.map((id) => M(id, `Filler ${"ABCDEFGHIJKL"[Number(id.slice(3)) - 1]}`)), M("m_ana", "Ana Asks"), M("m_ben", "Ben Books"), M("m_cat", "Cat Counts"), M("m_eve", "Eve Evens"), M("m_gus", "Gus Gains"), M("m_dan", "Dan Deals", { title: "Fractional CMO" }), M("m_own", "Olive Owner", { email: "owner@merlin-people-made-up.co" }), M("m_adm", "Ada Admin", { email: "second@merlin-people-made-up.co", title: "Fractional COO" }), M("m_nia", "Nia New", { title: "Advisor" })];
const co = (id: string, name: string, website: string, industry = "SaaS") => ({ id, fields: { name, website, industry } });
/** Ten more on file that no member opened, in the order of their names. */
const LOCKED = ["Alder", "Birch", "Cedar", "Dogwood", "Elm", "Fir", "Gum", "Hazel", "Ivy", "Juneberry"].map((x) => [`c_tree_${x.toLowerCase()}`, `${x.toLowerCase()}works.example`, `${x} Works`] as const);
/** Companies to describe: five alike, five alike but for the state, and four with nobody else of their kind. */
const like = (kind: string, ids: string[], industry: string, employees: string, hqs: string[]) => ids.map((id, i) => ({ id, fields: { name: `${kind} Zebrano ${"ABCDE"[i]}`, website: `zebrano-${id.slice(2)}.example`, industry, employees, hq: hqs[i % hqs.length] } }));
const five = (x: string) => [1, 2, 3, 4, 5].map((n) => `c_${x}${n}`);
const STAFF = five("staff");
const CROWD = [
  ...like("Freight", five("freight"), "Freight & Trucking", "201\u2013500", ["Dallas, TX"]), ...like("Staffing", STAFF, "Staffing & Recruiting", "11\u201350", ["Columbus, OH"]),
  ...like("Builders", five("build"), "General Contractors & Builders", "51\u2013200", ["Columbus, OH", "Dallas, TX"]), ...like("Law", five("law").slice(1), "Law Firms & Legal Departments", "11\u201350", ["Dallas, TX"]),
];
const seat = (id: string, companyId: string, more: object) => ({ id, companyId, verified: true, fields: { source: "Member", operator: "Ana Asks", role: "Fractional CFO", function: "Finance", type: "Fractional", start: "2025-06", ...more } });
writeFileSync(path.join(dir, "seed.json"), JSON.stringify({
  builtAt: ago(90),
  members: PEOPLE,
  companies: [co("c_fern", "Fernhill Data", "fernhill.example"), co("c_lark", "Larkspur Learning", "larkspur.example", "Education"), co("c_junip", "Juniper Grid", "junipergrid.example"), co("c_past", "Quarry Tools", "quarrytools.example"), co("c_inn", "Harbor House", "harborhouse.example", "Hotels & Resorts"),
    // One name twice, one website twice, and one company twice.
    co("c_birch1", "Birch Row Works", "birchrow.example"), co("c_birch2", "Birch Row Works", ""), co("c_elder1", "Elder Foods", "elder.example"), co("c_elder2", "Elder Retail Stores", "elder.example"), co("c_moss1", "Moss Landing", "mosslanding.example"), co("c_moss2", "Moss Landing Foods", "mosslanding.example"),
    ...LOCKED.map(([id, site, name]) => co(id, name, site)), ...CROWD],
  // Ana works at Juniper Grid now, and did at Quarry Tools.
  engagements: [seat("e_now", "c_junip", { status: "Active", end: "Ongoing" }), seat("e_was", "c_past", { status: "Ended", end: "2025-12" }),
    // Five staffing firms hire a CFO, and one freight company does.
    ...[...STAFF, "c_freight1"].map((id) => ({ id: `e_open_${id}`, companyId: id, verified: true, fields: { source: "Member", role: "Fractional CFO", function: "Finance", type: "Fractional", status: "Open role" } }))],
  contacts: [],
}));
const link = (slug: string) => ({ at: ago(3), found: true, imported: { at: ago(3), seats: 0, facts: 0 }, kept: { url: `https://www.revenuenomad.com/operators/${slug}` } });
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({
  ledger: [], values: {}, seen: Object.fromEntries(PEOPLE.map((m) => [m.id, ago(9)])),
  unlocks: Object.fromEntries(["c_fern", "c_past", "c_junip"].map((c) => [`${c}.identity`, ["m_ana", "m_ben", "m_cat", "m_eve", "m_gus"]])),
  profiles: Object.fromEntries(PEOPLE.map((m) => [m.id, { function: m.id === "m_nia" ? undefined : m.id === "m_dan" ? "Marketing" : m.id === "m_adm" ? "Operations" : "Finance", onboarded: true }])),
  rnlink: Object.fromEntries(Object.entries(PROFILES).map(([id, slug]) => [id, link(slug)])),
  integrations: { members: { m_ana: { slack: { kind: "slack", url: "https://hooks.slack.com/services/T000/B000/madeup", addedAt: ago(5) } } }, stats: { sent: {}, failed: 0, connects: 1, removes: 0 } },
}));
/** Most parts here have one member, and room for all it asks. The limits have parts of their own. */
const ROOM = { RN_VISITORS_CREDITS_DAY: "90000", RN_VISITORS_CREDITS_MONTH: "90000" };
for (const k of Object.keys(process.env)) if (/^(RN_(?!TEST_DATABASE_URL)|DATABASE_URL|RESEND_|FIRECRAWL|STRIPE)/.test(k)) delete process.env[k];
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_ADMIN_EMAILS: "owner@merlin-people-made-up.co, second@merlin-people-made-up.co", RN_JOBS: "0", RN_VISITORS_POLICY: "draft", RN_PUBLIC_URL: "https://merlin.example.com", RN_LOGO_LOOKUP: "off", RN_LOG_IP_HEADERS: "1", ...ROOM, RESEND_API_KEY: "made-up", RN_EMAIL_FROM: "Merlin <alerts@merlin.example>" });

const slack: { text: string; raw: string }[] = [];
const mails: { to: unknown; subject: string; text: string; html: string }[] = [];
/** What Revenue Nomad answers about a sign-in email, made up. Null: it is never asked. */
let rnSays: (() => Response) | null = null;
/** What happens as a Slack post leaves, once. */
let atSlack: (() => Promise<unknown>) | null = null;
globalThis.fetch = (async (u: unknown, init?: RequestInit) => {
  if (rnSays && String(u).includes("/integrations/operators/lookup")) return rnSays();
  const body = JSON.parse(String(init?.body ?? "{}"));
  if (String(u) === "https://api.resend.com/emails") return mails.push(body), Response.json({ id: "x" });
  if (!String(u).startsWith("https://hooks.slack.com/")) throw new Error("nothing else may leave");
  slack.push({ text: body.text, raw: String(init?.body) });
  const then = atSlack;
  atSlack = null;
  await then?.();
  return new Response("ok");
}) as typeof fetch;
const said: string[] = [];
for (const k of ["log", "warn", "error", "info"] as const) {
  const was = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    const s = a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : typeof x === "string" ? x : JSON.stringify(x))).join(" ");
    if (!/^(PASS|FAIL)  /.test(s)) said.push(s);
    else was(...a);
  };
}

try {
  const t = await import("../lib/table");
  const S = await import("../lib/visitors/store");
  const R = await import("../lib/visitors/read");
  const Tick = await import("../lib/visitors/tick");
  const Env = await import("../lib/visitors/env");
  const { settled } = await import("../lib/notify");
  const { afterWatch, alertOffByLink } = await import("../lib/notify/events");
  const hitRoute = await import("../app/api/visitors/route");
  const lineRoute = await import("../app/api/visitors/script/route");
  const mineRoute = await import("../app/api/visitors/mine/route");
  const adminRoute = await import("../app/api/admin/visitors/route");
  type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
  let nth = 0;
  const hit = (body: unknown, o: { origin?: string | null; ip?: string; headers?: Record<string, string> } = {}) =>
    hitRoute.POST(new NextRequest("https://merlin.example.com/api/visitors", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "user-agent": UA, "x-forwarded-for": o.ip ?? `198.51.100.${++nth % 250}`, ...(o.origin === null ? {} : { origin: o.origin ?? "https://www.revenuenomad.com" }), ...o.headers } })).then((r) => r.status);
  const call = async (route: { GET: Any; POST: Any }, at: string, tok: string | null, body?: object, more = "") => {
    const r: Response = await (body ? route.POST : route.GET)(new NextRequest(`https://merlin.example.com${at}`, { method: body ? "POST" : "GET", headers: { ...(tok ? { cookie: `rn_table=${tok}${more}` } : {}), "content-type": "application/json", origin: "https://merlin.example.com" }, ...(body ? { body: JSON.stringify(body) } : {}) }), undefined as never);
    return { status: r.status, j: (r.status === 404 ? null : await r.json()) as Any };
  };
  const mine = (who: string | null, body?: object, q = "") => call(mineRoute, `/api/visitors/mine${q}`, who && `tok-${who}`, body);
  const adm = (who: string, body?: object, more = "") => call(adminRoute, "/api/admin/visitors", `tok-${who}`, body, more);
  const me = async (id: string) => { const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]); return t.tableInternals.memberIndex(seed, s).byId.get(id)!; };
  const rows = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows as Any[];
  const names = (list: Any[]) => list.map((r) => r.name ?? r.website ?? (r.locked ? "locked" : "?")).sort().join();
  /** Their page as it is on another day. */
  const pageAt = async (id: string, ms: number) => (await R.lookingView(await me(id), "https://merlin.example.com", ms))!;
  /** The day's list of what others are told is made once a day. This forgets it, so the next page makes it from what is kept now. */
  const remake = () => db.query("WITH a AS (DELETE FROM visitor_pool) DELETE FROM visitor_counts WHERE what LIKE 'linked:%'");

  /* 7. off, then on */
  const offLine = await lineRoute.GET(new NextRequest("https://merlin.example.com/api/visitors/script"));
  const looking = (id: string, more: object) => t.perform(`tok-${id}`, { type: "alerts.fixed", key: "looking", ...more } as never).then((r) => (r as Any).alerts.prefs.looking as Any, (e: Error) => e.message);
  check("off by default: every address answers 404, the script is an empty one so a line left on a website is no error there, no table is made and nothing is said of it", (await hit({ k: KEY, p: "ana-asks", z: EASTERN })) === 404 && offLine.status === 200 && (await offLine.text()) === "" && offLine.headers.get("cache-control") === "no-store" && /javascript/.test(offLine.headers.get("content-type") ?? "") && (await mine("m_ana")).status === 404 && (await adm("m_own")).status === 404 && (await Tick.visitorsTick()) === 0 && (await R.visitorFacts(await me("m_ana"))) === null && (await S.namedCompanies()).length === 0);
  check("nor is there a switch for it in Notifications", (await looking("m_ana", { on: false })) === "That alert isn't one Merlin has.", await looking("m_ana", { on: false }));
  /** Whether a member's own page has the tab, and whether building a page reads anyone's Revenue Nomad link at all. */
  const tabOf = async (id: string) => (await t.buildView(`tok-${id}`)).me?.visitors ?? false;
  const readsLinks = async () => (await t.nobodyReads()).includes("rnlink");
  check("off: no page has the tab, and building one reads nobody's Revenue Nomad link", !(await tabOf("m_ana")) && !(await tabOf("m_own")) && !(await readsLinks()));
  Object.assign(process.env, { DATABASE_URL: url });
  check("a database alone does not turn it on, nor does the build or the worker", !Env.visitorsOn() && Env.visitorsOn({ ...HERE, DATABASE_URL: url }) && !Env.visitorsOn({ ...HERE, NEXT_PHASE: "phase-production-build" }) && !Env.visitorsOn({ ...HERE, RN_ROLE: "worker" }) && (await Tick.visitorsTick()) === 0 && (await rows("SELECT to_regclass('visitor_days') AS t"))[0].t === null);
  process.env.RN_VISITORS = "1";
  // On, and revenuenomad.com has no line yet: an owner's card, and nothing at all for a member.
  const meOf = async (id: string) => (await t.buildView(`tok-${id}`)).me as Any;
  const dayTick = await Tick.visitorsTick();
  const unheard = [await tabOf("m_ana"), await tabOf("m_adm"), !!(await meOf("m_ana")).visitorsAdmin, (await mine("m_ana")).status, (await mine("m_ana", undefined, "?count=1")).status, await looking("m_ana", { on: false }), dayTick].join();
  check("on, before the site is heard from: a member has no tab, no page, no switch in Notifications and is told nothing", unheard === "false,false,false,404,404,That alert isn't one Merlin has.,0", unheard);
  const card = await adm("m_adm");
  check("an admin's Data page has the card with the site's line from the start", (await meOf("m_adm")).visitorsAdmin === true && card.status === 200 && card.j.line.includes("/api/visitors/script") && /view\.me\?\.visitorsAdmin \? <Looking \/>/.test(src("app/post/admin3/Data3.tsx")));
  const firstHit = { k: (await S.profilesKey())!, p: "ana-asks", z: "Europe/London" };
  const flagged = async () => (await t.loadState()).flags.siteHeard === true;
  await hit(firstHit, { origin: "https://evil.example" });
  await hit(firstHit, { headers: { "sec-gpc": "1" } });
  await new Promise((r) => setTimeout(r, 100));
  const notYet = await flagged();
  await hit(firstHit);
  for (let i = 0; i < 100 && !(await flagged()); i++) await new Promise((r) => setTimeout(r, 20));
  check("the first view from the site itself opens it, by itself, and one from anywhere else doesn't", !notYet && (await flagged()) && (await tabOf("m_ana")) && (await mine("m_ana")).status === 200);
  check("on: the tab is there for a member with a profile and for an admin, by their own link alone", (await tabOf("m_ana")) && (await tabOf("m_adm")) && !(await tabOf("m_dan")) && (await readsLinks()) && /\blookingOpen\(s\.rnlink\?\.\[me\.id\], /.test(src("lib/table.ts")));

  /** What the made-up sources say of each address, and what they were asked. */
  const nets = new Map<string, O.Network | null>();
  const firms = new Map<string, { sites: string[]; credits: number } | null>();
  const points = new Set<string>();
  const asked = { net: [] as string[], kind: [] as string[], paid: [] as string[] };
  const fake: Sources = {
    network: async (a) => (asked.net.push(a), nets.has(a) ? nets.get(a)! : net("AS64502 Comcast Cable")),
    kind: async (asn) => (asked.kind.push(asn), { kind: "business", site: null, credits: 1 }),
    pointsBack: async (h) => points.has(h),
    company: async (a) => (asked.paid.push(a), firms.has(a) ? firms.get(a)! : { sites: [], credits: 0 }),
  };
  useSources(fake);
  nets.set(A(1), net("AS64500 Fernhill Data, Inc."));
  nets.set(A(2), net("AS64501 Birchwell Software LLC"));
  firms.set(A(2), { sites: ["birchwellsoftware.example"], credits: 5 });
  nets.set(A(3), net("AS64510 Harbor Works LLC"));
  firms.set(A(3), { sites: ["someoneelse.example"], credits: 5 });
  nets.set(A(4), net("AS64511 Coastline Tools Inc", null, "California"));
  nets.set(A(5), net(ATT, "office.benfirm-made-up.co"));
  points.add("office.benfirm-made-up.co");
  firms.set(A(5), { sites: ["benfirm-made-up.co"], credits: 5 });
  nets.set(A(6), net("AS64513 Larkspur Learning"));
  nets.set(A(7), net("AS64515 Juniper Grid LLC"));
  nets.set(A(8), net("AS64516 Quarry Tools Inc"));
  nets.set(A(9), net("AS64517 Harbor House Inc"));
  nets.set(A(10), net("AS64500 Fernhill Data, Inc."));

  const early = await mine("m_cat");
  const offEarly = await mine("m_cat", { op: "place", id: "profile", on: false });
  check("a profile linked a moment ago shows on, and can be turned off at once", early.j.places[0].on === true && early.j.places[0].status === "working" && offEarly.status === 200 && offEarly.j.places[0].status === "off", [early, offEarly]);
  await mine("m_cat", { op: "place", id: "profile", on: true });
  await db.query("UPDATE visitor_pages SET since = '2000-01-01'"); // on since long ago, for what follows
  await S.syncProfiles();
  const key = (await S.profilesKey())!;
  const site = (await S.siteByKey(key))!;
  check("the profiles that count are those members linked to Merlin themselves", (await rows("SELECT slug, fn, member FROM visitor_pages")).map((r) => `${r.slug}:${r.fn}:${r.member}`).sort().join() === Object.entries(PROFILES).map(([id, slug]) => `${slug}:Finance:${id}`).sort().join());
  const H = (slug: string, zone = EASTERN) => ({ k: key, p: slug, z: zone });
  const line = await lineRoute.GET(new NextRequest("https://merlin.example.com/api/visitors/script"));
  check("on, the line's script is served to any site", line.status === 200 && /javascript/.test(line.headers.get("content-type") ?? "") && line.headers.get("cross-origin-resource-policy") === "cross-origin");
  check("only the registered site may send: another page, no page, a made-up key are refused", (await hit(H("ana-asks"), { origin: "https://evil.example" })) === 403 && (await hit(H("ana-asks"), { origin: null })) === 403 && (await hit({ ...H("ana-asks"), k: KEY })) === 403);
  check("a big or broken body is refused", (await hit("x".repeat(C.BODY_MAX + 1))) === 413 && (await hit("{")) === 400 && (await hit("[]")) === 400);
  const before = asked.net.length;
  const quietly = [await hit(H("ana-asks"), { headers: { "sec-gpc": "1" } }), await hit(H("ana-asks"), { headers: { dnt: "1" } }), await hit(H("ana-asks"), { headers: { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" } })];
  let last = 0;
  for (let i = 0; i < 31; i++) last = await hit(H("ana-asks", "Europe/London"), { ip: "198.51.100.254" });
  check("one address is held to 30 views a minute", last === 429);
  const cors = await hitRoute.POST(new NextRequest("https://merlin.example.com/api/visitors", { method: "POST", body: JSON.stringify(H("ana-asks")), headers: { "user-agent": UA, "x-forwarded-for": A(1), origin: "https://revenuenomad.com" } }));
  check("a real view from the site's own page is taken, and the answer says nothing", cors.status === 204 && (await cors.text()) === "" && cors.headers.get("set-cookie") === null);
  for (let i = 0; i < 50 && !asked.net.includes(A(1)); i++) await new Promise((r) => setTimeout(r, 20));
  check("Global Privacy Control, Do Not Track and bots get the same quiet answer, and nothing is asked: the next real view is the only one that was", quietly.every((x) => x === 204) && asked.net.slice(before).join() === A(1), [quietly, asked.net.slice(before)]);
  await new Promise((r) => setTimeout(r, 200));
  await S.flushVisitors();
  const kept = await rows("SELECT day::text AS day, company, key, slug, fn, page FROM visitor_days");
  const columns = (await rows("SELECT string_agg(column_name, ',' ORDER BY ordinal_position) AS c FROM information_schema.columns WHERE table_name = 'visitor_days'"))[0].c;
  const times = (await rows("SELECT table_name || '.' || column_name AS c FROM information_schema.columns WHERE table_name LIKE 'visitor\\_%' AND data_type LIKE '%time%'")).map((r) => r.c);
  const KEPT = "acted,counts,days,marks,members,named,names,networks,pages,pool,self,shown,sites,spent,told,wrong";
  const tables = (await rows("SELECT table_name AS t FROM information_schema.tables WHERE table_name LIKE 'visitor\\_%'")).map((r) => r.t.slice(8)).sort().join();
  check("nothing kept anywhere is finer than the day, and every table there is stands in the documents", !times.length && tables === KEPT && new RegExp(`${["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen"][KEPT.split(",").length - 1]} (Postgres )?tables`).test(src("docs/data-flows.md")), [times, tables]);
  check("it is kept as a company, a page and a day, never how often or when", JSON.stringify(kept) === JSON.stringify([{ day: T0, company: "fernhill.example", key, slug: "ana-asks", fn: "Finance", page: "profile" }]) && columns === "day,company,key,slug,fn,page", [kept, columns]);

  /* 8. the address */
  // As ROOM does for credits: one member's part of the networks has a check of its own below.
  (globalThis as Any).__merlinVisitors.kindsFor = { get: () => 0, set: () => undefined, clear: () => undefined };
  const visit = async (a: string, slug: string, at = NOW, zone = EASTERN) => S.noteVisit(site, { key, slug, page: "profile", zone }, a, at);
  const count = async (what: string) => (await S.flushVisitors(), Number((await rows("SELECT coalesce(sum(n), 0) AS n FROM visitor_counts WHERE what = $1", [what]))[0].n));
  const zones = asked.net.length;
  await visit(A(20), "ana-asks", NOW, "Europe/Paris");
  await visit("10.1.2.3", "ana-asks");
  await visit(A(21), "nobody-here");
  await visit(A(21), "nobody-here");
  check("outside the United States, a private address and a profile Merlin does not know are never looked up", asked.net.length === zones);
  check("a view of a profile that is not on Merlin is counted, once a day, and apart from visits", (await count("unlinked")) === 1);
  await visit(A(4), "ana-asks");
  check("an address in California is never sent to the paid source", asked.net.includes(A(4)) && !asked.paid.includes(A(4)) && (await count("ruled:california")) === 1);
  await visit(A(9), "ana-asks");
  check("a hotel Merlin has on file is not the company that looked: its guests are on its network", (await count("ruled:guest")) === 1 && !asked.paid.includes(A(9)) && (await rows("SELECT 1 FROM visitor_named WHERE company = 'harborhouse.example'")).length === 0);
  await visit(A(3), "ana-asks");
  check("a paid answer on its own is counted as unconfirmed and shown to nobody", asked.paid.includes(A(3)) && (await count("unconfirmed")) === 1 && (await rows("SELECT 1 FROM visitor_days WHERE company LIKE 'someone%' UNION ALL SELECT 1 FROM visitor_named WHERE company LIKE 'someone%'")).length === 0);
  await visit(A(2), "ana-asks");
  check("both sources agreeing is a company", (await S.flushVisitors(), (await rows("SELECT 1 FROM visitor_days WHERE company = 'birchwellsoftware.example'")).length) === 1);
  const visits0 = await count("visits");
  const named0 = await count("named");
  for (let i = 0; i < 20; i++) await S.noteVisit(site, { key, slug: "ana-asks", page: "profile", zone: EASTERN }, A(2), NOW + i * 1000);
  check("one person opening a page 20 times is one visit, not 20", (await count("visits")) === visits0 && (await count("named")) === named0);
  await visit(A(5), "ana-asks");
  check("another member's firm is a peer looking, never a client", (await count("ruled:peer")) === 1 && (await rows("SELECT 1 FROM visitor_days WHERE company LIKE 'benfirm%'")).length === 0);
  const askedOf = (a: string) => asked.net.filter((x) => x === a).length;
  await visit(A(10), "ana-asks");
  check("one address is asked about once, and a network's kind once for all of its addresses", askedOf(A(2)) === 1 && asked.paid.filter((x) => x === A(2)).length === 1 && askedOf(A(10)) === 1 && asked.kind.filter((x) => x === "AS64500").length === 1);
  nets.set("2001:db8:5:6::1", net("AS64514 Office Example LLC"));
  await visit("2001:db8:5:6::1", "ana-asks");
  check("an IPv6 address is asked of the free source alone", asked.net.includes("2001:db8:5:6::1") && !asked.paid.some((a) => a.includes(":")));
  check("what kind of network it is, is asked by its number, never by an address", asked.kind.length > 0 && asked.kind.every((x) => /^AS\d+$/.test(x)));
  useSources({ ...fake, network: async (a) => { throw new Error(`no answer for ${a}`); } });
  const before30 = (min: number) => NOW - (min + (C.dayOf(NOW - 20 * 60_000) === T0 ? 0 : 25)) * 60_000; // all on one day, whatever the hour
  for (const n of [30, 32, 33]) await visit(A(n), "ana-asks", before30(20));
  useSources(fake);
  await visit(A(31), "ana-asks", before30(19));
  check("a source that breaks rests for 10 minutes, and the visits say they could not be asked about", !asked.net.includes(A(31)) && (await count("later")) === 4, await count("later"));
  await visit(A(31), "ana-asks", before30(8));
  check("then it is asked again, and that visit is no longer one of those", asked.net.includes(A(31)) && (await count("later")) === 3);
  const everything: string[] = [];
  for (const { table_name } of await rows("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")) everything.push(JSON.stringify(await rows(`SELECT * FROM "${table_name}"`)));
  const files2 = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(path.join(d, f)).isDirectory() ? files2(path.join(d, f)) : [path.join(d, f)]));
  for (const f of files2(dir)) everything.push(readFileSync(f, "latin1"));
  const leak = /203\.0\.113|198\.51\.100|2001:db8/;
  check("the address is in no table and no file", !leak.test(everything.join("\n")));
  check("and in no log line, with RN_LOG_IP_HEADERS on and a source that throws it back", !leak.test(said.join("\n")), said.filter((x) => leak.test(x)).slice(0, 2));

  /* 9. limits */
  const paid0 = asked.paid.length;
  const cost = await count("credits");
  check("a name costs 5 credits, a miss none, and a network's kind 1", cost === 15 + asked.kind.length && (await count("networks")) === asked.kind.length, [cost, asked.kind]);
  // Everyone's own limits: others used 10,000 already, so this member's fifth is far away.
  await db.query("UPDATE visitor_counts SET n = n + 10000 WHERE what = 'credits'");
  const spent = cost + 10_000;
  for (const [i, a] of [40, 41, 42].entries()) (nets.set(A(a), net(`AS6460${i} Example Maker ${i} LLC`)), firms.set(A(a), { sites: [`examplemaker${i}.example`], credits: 5 }));
  // Room for three networks, one name and 4 credits more: the second name would be past it.
  process.env.RN_VISITORS_CREDITS_DAY = `${spent + 12}`;
  await Promise.all([40, 41, 42].map((a) => visit(A(a), "ana-asks")));
  check("the day's limit on credits holds, with three asked at once", asked.paid.length === paid0 + 1 && (await count("credits")) === spent + 8, [asked.paid.length - paid0, await count("credits")]);
  // Room for two networks and nothing else: what kind a network is comes out of the same limit.
  for (const a of [45, 46, 47]) nets.set(A(a), net(`AS646${a} Example Mill ${a} LLC`));
  process.env.RN_VISITORS_CREDITS_DAY = `${spent + 10}`;
  const kindsWas = asked.kind.length;
  await Promise.all([45, 46, 47].map((a) => visit(A(a), "ana-asks")));
  check("it is all in: networks are asked about within it, never on top", asked.kind.length === kindsWas + 2 && asked.paid.length === paid0 + 1 && (await count("credits")) === spent + 10, [asked.kind.length - kindsWas, await count("credits")]);
  process.env.RN_VISITORS_CREDITS_DAY = ROOM.RN_VISITORS_CREDITS_DAY;
  process.env.RN_VISITORS_CREDITS_MONTH = `${(await rows("SELECT sum(n)::int AS n FROM visitor_counts WHERE what = 'credits' AND day >= date_trunc('month', $1::date) AND day < date_trunc('month', $1::date) + interval '1 month'", [T0]))[0].n + 4}`;
  const left = [40, 41, 42].find((a) => !asked.paid.includes(A(a)))!;
  await visit(A(left), "ana-asks");
  check("so does the month's", asked.paid.length === paid0 + 1);
  Object.assign(process.env, ROOM);
  await db.query("UPDATE visitor_counts SET n = n - 10000 WHERE what = 'credits'");
  check("unset, they are 2,000 credits a day and 10,000 a month", JSON.stringify(S.creditLimits({})) === JSON.stringify({ day: 2_000, month: 10_000 }) && S.creditLimits({ RN_VISITORS_CREDITS_DAY: "0" }).day === 0 && S.creditLimits({ RN_VISITORS_CREDITS_DAY: "lots" }).day === 2_000);
  const month = new Date(NOW).toISOString().slice(0, 7);
  await t.tableInternals.mutate((d) => void ((d as { spend?: unknown }).spend = { months: { [month]: { runs: { r1: 9_999 } } } }));
  nets.set(A(44), net("AS64604 Example Maker 4 LLC"));
  const kinds0 = asked.kind.length;
  await visit(A(left), "ana-asks");
  await visit(A(44), "ana-asks");
  check("when the month's brake on paid lookups has stopped, this stops too", asked.paid.length === paid0 + 1 && asked.kind.length === kinds0);
  await t.tableInternals.mutate((d) => void delete (d as { spend?: unknown }).spend);
  await visit(A(left), "ana-asks");
  check("and goes on when it lifts", asked.paid.length === paid0 + 2);
  // A day's and a month's questions about networks: full, whichever other day of this month took them.
  const networks = async (n: number, day = T0) => db.query("INSERT INTO visitor_counts (day, what, n) VALUES ($1::date, 'networks', $2) ON CONFLICT (day, what) DO UPDATE SET n = excluded.n", [day, n]);
  const wasN = Number((await rows("SELECT n FROM visitor_counts WHERE what = 'networks' AND day = $1", [T0]))[0].n);
  const otherDay = `${T0.slice(0, 8)}${T0.endsWith("01") ? "02" : "01"}`;
  await networks(S.networkLimits().day);
  const creditsWas = await count("credits");
  await visit(A(44), "ana-asks");
  const full = asked.kind.length;
  await networks(1);
  await networks(S.networkLimits().month - 1, otherDay);
  await visit(A(44), "ana-asks");
  check("questions about networks stop at half of a day's credits and all of a month's", JSON.stringify(S.networkLimits({})) === JSON.stringify({ day: 1_000, month: 10_000 }) && full === kinds0 && asked.kind.length === kinds0);
  check("a question that was not asked costs nothing", (await count("credits")) === creditsWas, [creditsWas, await count("credits")]);
  await db.query("DELETE FROM visitor_counts WHERE what = 'networks' AND day = $1::date", [otherDay]);
  await networks(wasN);
  // One member's visits take half of their own day's credits, and the rest is there for everyone else.
  {
    const keep = ["visitor_counts", "visitor_spent", "visitor_networks", "visitor_days", "visitor_named"];
    await S.flushVisitors();
    for (const x of keep) await db.query(`CREATE TABLE ${x}_0 AS SELECT * FROM ${x}`);
    await networks(0);
    const mem = (globalThis as Any).__merlinVisitors as { kindsFor: Map<string, number>; spent: Map<string, number> };
    const [roomy, wasSpent] = [mem.kindsFor, mem.spent];
    [mem.kindsFor, mem.spent] = [new Map(), new Map()];
    await db.query("DELETE FROM visitor_spent");
    process.env.RN_VISITORS_CREDITS_NAME = "1"; // 75 a month, 15 a day
    const n0 = asked.kind.length;
    for (let i = 0; i < 9; i++) (nets.set(A(230 + i), net(`AS6469${i} Example Maker Q${i} LLC`)), await visit(A(230 + i), "ana-asks"));
    const hers = asked.kind.length - n0;
    nets.set(A(247), net("AS64699 Example Maker Q6 LLC"));
    await visit(A(247), "ben-books");
    check("one member's visits take half of their day's credits for networks, and another member's still get theirs", hers === 7 && asked.kind.length - n0 === 8, [hers, asked.kind.length - n0]);
    [mem.kindsFor, mem.spent] = [roomy, wasSpent];
    delete process.env.RN_VISITORS_CREDITS_NAME;
    await S.flushVisitors();
    for (const x of keep) (await db.query(`DELETE FROM ${x}`), await db.query(`INSERT INTO ${x} SELECT * FROM ${x}_0`), await db.query(`DROP TABLE ${x}_0`));
  }
  const firstAsk = askedOf(A(1));
  await visit(A(1), "ana-asks", NOW + 29 * DAY);
  const at29 = askedOf(A(1));
  await visit(A(1), "ana-asks", NOW + 31 * DAY);
  check("an answer is used for 30 days, then asked anew", S.ASK_AGAIN_DAYS === 30 && at29 === firstAsk && askedOf(A(1)) === firstAsk + 1);
  for (const [a, others] of [[60, C.ADDRESS_PEOPLE_DAILY], [61, C.ADDRESS_PEOPLE_DAILY - 1]]) {
    for (let i = 0; i < others; i++) await visit(A(a), `stranger-${i}`, NOW + 31 * DAY);
    await visit(A(a), "ana-asks", NOW + 31 * DAY);
  }
  check("one address counts for 15 people in a day, and no more", C.ADDRESS_PEOPLE_DAILY === 15 && !asked.net.includes(A(60)) && asked.net.includes(A(61)));
  await S.flushVisitors();
  /** What happened on a day still to come is taken back, so each part starts from today. */
  const backToToday = async () => {
    await S.flushVisitors();
    for (const x of ["visitor_days", "visitor_counts", "visitor_told", "visitor_shown WHERE first"]) await db.query(`DELETE FROM ${x.includes(" ") ? x : `${x} WHERE day`} > $1::date`, [T0]);
    await db.query("UPDATE visitor_named SET last = $1::date WHERE last > $1::date", [T0]);
    await remake();
    await S.syncProfiles();
  };
  {
    const at = new Map(["Birch Row Works LLC", "Elder Foods Inc", "Elder Retail Stores Inc", "Moss Landing Foods LLC"].map((x, i) => [A(220 + i), x]));
    for (const [a, x] of at) nets.set(a, net(`AS${64400 + Number(a.slice(-3))} ${x}`));
    for (const a of at.keys()) await visit(a, "filler-12", NOW + 31 * DAY);
    await S.flushVisitors();
    const said = (await rows("SELECT DISTINCT company FROM visitor_days WHERE slug = 'filler-12' ORDER BY company")).map((r) => r.company).join();
    check("on file: a name two companies have names neither, a website two share names the one it is shown as, and one company on file twice is still named", said === "elder.example,mosslanding.example", said);
    await db.query("DELETE FROM visitor_days WHERE slug = 'filler-12'");
    await db.query("DELETE FROM visitor_named WHERE company IN ('elder.example', 'mosslanding.example', 'birchrow.example')");
  }
  for (const x of ["visitor_days", "visitor_named"]) await db.query(`DELETE FROM ${x} WHERE company LIKE 'examplemaker%'`);
  await backToToday();

  /* 10. who sees what */
  const Y = NOW - DAY;
  for (const a of [6, 7, 8]) await visit(A(a), "ana-asks");
  for (const who of ["ana-asks", "ben-books", "cat-counts"]) await visit(A(1), who, Y);
  for (const who of ["ben-books", "cat-counts", "eve-evens"]) for (const a of [7, 8]) await visit(A(a), who, Y);
  for (const who of ["ben-books", "cat-counts", "olive-owner"]) await visit(A(6), who, Y);
  await S.flushVisitors();
  await remake();
  const v1 = (await mine("m_ana")).j;
  const by = (v: Any, name: string) => v.mine.find((r: Any) => r.name === name);
  check("the member sees who looked at their own profile", by(v1, "Fernhill Data")?.website === "fernhill.example" && !!by(v1, "Fernhill Data")?.id && by(v1, "Fernhill Data").dayCount === 2 && v1.mine.length === 5 && v1.places[0].status === "working" && v1.places[0].linked, v1);
  const locked = v1.mine.find((r: Any) => r.locked);
  check("a company locked for them is sent with no name and no website", !!locked && locked.name === null && locked.website === null && !JSON.stringify(v1).toLowerCase().includes("larkspur"), locked);
  check("their own client shows as that, now or past, at their own profile", by(v1, "Juniper Grid")?.client === "now" && by(v1, "Quarry Tools")?.client === "past" && by(v1, "Fernhill Data")?.client === null, v1.mine.map((r: Any) => [r.name, r.client]));
  check("the number on the tab counts companies that are not their clients", (await mine("m_ana", undefined, "?count=1")).j.n === 3);
  const gus = (await mine("m_gus")).j;
  check("the third one tells every fractional of that function that it looked, and never at whom or how many", gus.peers === "Finance" && names(gus.others) === "Fernhill Data,Quarry Tools" && JSON.stringify(Object.keys(gus.others[0]).sort()) === JSON.stringify(["about", "id", "key", "locked", "name", "opens", "shut", "website"]) && !/ana|ben-|cat-|slug|m_|people|count/.test(JSON.stringify(gus.others.map((x: Any) => ({ ...x, key: "", id: "" })))), gus.others);
  check("a company where a member holds that seat is told to nobody else, at others or at their own profile", !names(gus.others).includes("Juniper") && !by((await mine("m_ben")).j, "Juniper Grid") && !!by((await mine("m_ben")).j, "Quarry Tools"), [names(gus.others), names((await mine("m_ben")).j.mine)]);
  check("a member's own client is never at others for them, now or past", names(v1.others) === "", v1.others);
  // Fernhill looked at Ana. Ben wins it in a pipeline nobody else sees, Cat has a case still going there, Eve a seat nobody confirmed.
  const eveAdds = (d: Any) => {
    d.engagements = [...(d.engagements ?? []), { id: "e_eve", companyId: "c_fern", by: "m_eve", at: ago(1) }];
    for (const [k, value] of Object.entries({ operator: "Eve Evens", role: "Fractional CFO", function: "Finance", type: "Fractional", status: "Active", start: "2025-06", end: "Ongoing" })) d.values[`e_eve.${k}`] = { value, by: "m_eve", at: ago(1), status: "live", ...(k === "operator" ? { memberId: "m_eve" } : {}) };
  };
  const eveOff = (d: Any) => { d.engagements = d.engagements.filter((e: Any) => e.id !== "e_eve"); for (const k of Object.keys(d.values)) if (k.startsWith("e_eve.")) delete d.values[k]; delete d.pendingSeats; };
  const works: [string, (d: Any) => void, (d: Any) => void][] = [
    ["a private win", (d) => (d.pipeline = { m_ben: { entries: [{ id: "d_1", companyId: "c_fern", stage: "won", channel: "email", to: {}, source: "you", dates: {}, via: {}, due: null, follow: 0 }], intros: [] } }), (d) => delete d.pipeline],
    ["a case", (d) => (d.evidence = { m_cat: [{ id: "case_1", companyId: "c_fern", company: "Fernhill Data", end: "Ongoing" }] }), (d) => delete d.evidence],
    ["a seat nobody confirmed", (d) => (eveAdds(d), (d.pendingSeats = [{ memberId: "m_eve", engagementId: "e_eve", companyId: "c_fern", at: ago(1) }])), eveOff],
    ["a seat on file", eveAdds, eveOff],
  ];
  const ownPage: string[] = [];
  for (const [what, on, off] of works) {
    await t.tableInternals.mutate((d) => void on(d));
    await remake();
    ownPage.push(`${what}: ${!!by((await mine("m_ana")).j, "Fernhill Data")}, at others ${names((await mine("m_gus")).j.others).includes("Fernhill")}`);
    await t.tableInternals.mutate((d) => void off(d));
  }
  await remake();
  check("another member's private win, case or unconfirmed seat never takes a company off a member's own page; a seat on file does; at others each of them hides it", ownPage.join("; ") === "a private win: true, at others false; a case: true, at others false; a seat nobody confirmed: true, at others false; a seat on file: false, at others false" && names((await mine("m_gus")).j.others).includes("Fernhill"), ownPage);
  await visit(A(1), "eve-evens", Y);
  await S.flushVisitors();
  check("today's list is made once: a visit written late for yesterday waits for tomorrow", names((await mine("m_ana")).j.others) === "");
  await remake();
  check("the reader is never one of the 3", names((await mine("m_ana")).j.others) === "Fernhill Data");
  check("an admin sees who looked at their own profile, and it never counts as one of the 3", names((await mine("m_own")).j.mine) === "Larkspur Learning" && !gus.others.some((r: Any) => r.locked));
  check("what happened today reaches others tomorrow, so nobody can watch it move", (await mine("m_gus")).j.others.length === 2 && (await pageAt("m_gus", NOW + DAY)).others.length === 3);
  await backToToday();
  check("signed out, nobody sees anything", (await mine(null)).status === 401);

  /* what others are told: one saved list a day, for 10 others or more */
  const others = async (id: string, ms = NOW) => { const v = await pageAt(id, ms); return `${v.peers ?? "all"}: ${names(v.others)}`; };
  /** This many of the fillers go by Marketing here, this many are off, and the day's list is made anew. */
  const fill = async (marketing: number, off = 0) => {
    await db.query("UPDATE visitor_members SET fn = CASE WHEN member = ANY($1) THEN 'Marketing' ELSE 'Finance' END WHERE member LIKE 'm\\_f%'", [FILL.slice(0, marketing)]);
    await db.query("UPDATE visitor_pages SET live = NOT (member = ANY($1)) WHERE member LIKE 'm\\_f%'", [FILL.slice(FILL.length - off)]);
    await remake();
  };
  // Ana, Ben, Cat, Eve, Gus and the fillers are linked. The owner's profile is an admin's, and no admin is one of them.
  const n = 5 + FILL.length;
  const byFloor: string[] = [];
  for (const [marketing, off] of [[n - 11, 0], [n - 10, 0], [n - 10, n - 11], [n - 10, n - 10], [n - 10, n - 9]]) {
    await fill(marketing, off);
    byFloor.push(`${await others("m_gus")} / ${await others("m_dan")}`);
  }
  const [ours, theirs] = ["Fernhill Data,Quarry Tools", "locked,locked,locked"];
  check(
    "a function's list needs 10 other members in it with a place that counts; with 9 its members read the one over every function, and with 9 over every function nobody reads any",
    byFloor.join("; ") === [`Finance: ${ours} / all: ${theirs}`, `all: ${ours} / all: ${theirs}`, `all: ${ours} / all: ${theirs}`, `all:  / all: ${theirs}`, "all:  / all: "].join("; "),
    byFloor,
  );
  await fill(0);
  // Changing what you do: a list for Marketing is there today and on the 6th and 7th day from now.
  const fnTo = (id: string, fn: string) => t.perform(`tok-${id}`, { type: "profile", function: fn } as never);
  for (const d of [0, 6, 7]) await db.query("INSERT INTO visitor_counts (day, what, n) SELECT $1::date, 'linked:' || x, 30 FROM unnest($2::text[]) AS x ON CONFLICT (day, what) DO UPDATE SET n = excluded.n", [C.dayOf(NOW + d * DAY), [C.ALL, "Finance", "Marketing"]]);
  await db.query("INSERT INTO visitor_pool (company, fn, until, linked, seen) SELECT * FROM unnest($1::text[], $2::text[], $3::date[], $3::date[], $3::date[])", [["market.example", "money.example"], ["Marketing", "Finance"], [T0, T0].map(() => C.dayOf(NOW + 9 * DAY))]);
  const before100 = await others("m_gus");
  const lists = new Set<string>();
  for (const fn of FUNCTIONS) (await fnTo("m_gus", fn), lists.add(await others("m_gus")));
  check("a member who picks every function there is, one after the other, still reads one list, their own", FUNCTIONS.length > 5 && [...lists].join("; ") === before100 && /^Finance: .*money\.example/.test(before100) && !before100.includes("market"), [before100, ...lists]);
  await fnTo("m_gus", "Marketing");
  const waits = (await pageAt("m_gus", NOW)).from;
  const later = [await others("m_gus", NOW + 6 * DAY), await others("m_gus", NOW + 7 * DAY)];
  check("a changed function counts here from the 7th day, and the page says from when", waits === C.dayOf(NOW + 7 * DAY) && /^Finance: .*money/.test(later[0]) && later[1] === "Marketing: market.example" && (await pageAt("m_gus", NOW + 7 * DAY)).from === null, [waits, later]);
  await fnTo("m_gus", "Finance");
  await db.query("DELETE FROM visitor_members WHERE member = 'm_gus'");
  await backToToday();
  // Mapleworks looked at three of the fillers yesterday, and Tin at Eve, one filler and Ben, whose place is off.
  const looked = (company: string, slugs: string[], day = C.dayOf(Y)) => db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) SELECT $1::date, $2, $3, x, 'Finance', 'profile' FROM unnest($4::text[]) AS x", [day, company, key, slugs]);
  await looked("mapleworks.example", ["filler-4", "filler-5", "filler-8"]);
  await looked("tin.example", ["eve-evens", "filler-4", "ben-books"]);
  await mine("m_ben", { op: "place", id: "profile", on: false });
  await remake();
  const morning = await others("m_gus");
  await mine("m_ben", { op: "place", id: "profile", on: true });
  await t.tableInternals.mutate((d) => void ((d as Any).pipeline = { m_ben: { entries: [{ id: "d_1", companyId: "c_fern", stage: "won", channel: "email", to: {}, source: "you", dates: {}, via: {}, due: null, follow: 0 }], intros: [] } }));
  const { closeAccount: close } = await import("../lib/account");
  await close("tok-m_f1");
  await mine("m_f2", { op: "place", id: "profile", on: false });
  await t.tableInternals.mutate((d) => void delete (d as Any).rnlink.m_f3);
  await S.syncProfiles();
  const saved = await rows("SELECT * FROM visitor_pool WHERE company = 'mapleworks.example'");
  check(
    "nothing one member does moves what others are told that day: a win nobody else knows of, a place switched on or off, a profile taken away, an account closed",
    morning === "Finance: Fernhill Data,mapleworks.example" && (await others("m_gus")) === morning, [morning, await others("m_gus")],
  );
  check("what is saved is the company, whose list, its days and the functions someone works there in, with no member in it", saved.length === 2 && saved.every((r) => Object.keys(r).sort().join() === "company,fn,held,linked,seen,until") && !/m_|filler|eve|ben/.test(JSON.stringify(await rows("SELECT * FROM visitor_pool"))), saved);
  const week: string[] = [];
  for (let d = 1; d <= 7; d++) week.push(await others("m_gus", NOW + d * DAY));
  check("a company that reached 3 shows until its day, though all three of them are gone, and then goes", week.map((x) => x.includes("mapleworks")).join() === "true,true,true,true,true,true,false", week);
  check("a win known to nobody else hides the company from that function from the next day", !week[0].includes("Fernhill") && week[0].includes("Quarry Tools"), week[0]);
  check("on again counts for others from that day on, so off and on never shows who was one of the 3", !week.some((x) => x.includes("tin.example")), week);
  // Gus is one of three at Tin now. Their own days go with their profile; the list must not tell them of the other two.
  await looked("tin.example", ["gus-gains"]);
  await db.query("DELETE FROM visitor_days WHERE company = 'tin.example' AND slug = 'ben-books'");
  await remake();
  const with3 = [await others("m_gus"), await others("m_ana")];
  const gusLink = ((await t.loadState()) as Any).rnlink.m_gus;
  await t.tableInternals.mutate((d) => void delete (d as Any).rnlink.m_gus);
  await S.syncProfiles();
  const without = [await others("m_gus"), await others("m_gus", NOW + DAY)];
  check("a member it looked at is told only at 3 others, and taking their profile away does not tell them of 2", !with3[0].includes("tin.example") && with3[1].includes("tin.example") && !without.join().includes("tin.example") && (await rows("SELECT 1 FROM visitor_days WHERE slug = 'gus-gains'")).length === 0, [with3, without]);
  await t.tableInternals.mutate((d) => { (d as Any).rnlink.m_gus = gusLink; delete (d as Any).pipeline; });
  await db.query("DELETE FROM visitor_days WHERE company IN ('tin.example', 'mapleworks.example')");
  await db.query("DELETE FROM visitor_shown WHERE company LIKE '%.example' AND company NOT IN ('fernhill.example', 'quarrytools.example', 'junipergrid.example', 'larkspur.example', 'birchwellsoftware.example')");
  await db.query("UPDATE visitor_members SET lost = NULL");
  await db.query("UPDATE visitor_pages SET live = true, since = '2000-01-01'");
  await backToToday();
  const long = NOW - 40 * DAY;
  await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) VALUES ($1::date, 'birchwellsoftware.example', $2, 'gus-gains', 'Finance', 'profile')", [C.dayOf(long), key]);
  const g40 = (await mine("m_gus")).j.mine;
  check("a company that looked 40 days ago is still on the page, with its day, and is not counted as new", g40.length === 1 && g40[0].dayCount === 0 && g40[0].latest === C.dayOf(long) && (await mine("m_gus", undefined, "?count=1")).j.n === 0, g40);
  // Nia has a profile on Merlin and has not said what they do. The same company looked at three in Finance and at three in Marketing.
  await t.tableInternals.mutate((d) => void ((d as Any).rnlink.m_nia = link("nia-new")));
  await S.syncProfiles();
  for (const slug of ["ben-books", "cat-counts", "eve-evens"]) await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) VALUES ($1::date, 'fernhill.example', $2, $3, 'Marketing', 'profile')", [C.dayOf(Y), key, slug]);
  await visit(A(1), "nia-new");
  await S.flushVisitors();
  await remake();
  const nia = await mine("m_nia");
  const twice = (await rows("SELECT DISTINCT fn FROM visitor_days WHERE company = 'fernhill.example' AND day = $1::date", [C.dayOf(Y)])).length;
  check("a member with no function has a profile that works, sees who looked at it, and sees a company at others once, whatever functions it looked at", nia.j.fn === null && nia.j.peers === null && nia.j.places[0].status === "working" && nia.j.mine.length === 1 && twice === 2 && nia.j.others.length === 2 && new Set(nia.j.others.map((r: Any) => r.id)).size === 2, nia.j);
  const niaOff = await mine("m_nia", { op: "place", id: "profile", on: false });
  check("and can turn it off", niaOff.status === 200 && niaOff.j.places[0].status === "off", niaOff);
  await db.query("DELETE FROM visitor_days WHERE fn = 'Marketing' OR slug = 'nia-new' OR day = $1::date", [C.dayOf(long)]);
  await db.query("DELETE FROM visitor_shown WHERE member = 'm_nia'");
  await remake();
  const forget = () => t.tableInternals.mutate((d) => void delete (d as Any).rnlink.m_nia);
  await forget();
  await S.syncProfiles();

  // "Add it": Nia's profile is on Revenue Nomad and not on Merlin.
  const { addStep } = await import("../app/post/ui3/Looking");
  const rnRoute = await import("../app/api/rnlink/route");
  const Rn = await import("../lib/rnlink");
  const { expireUnlinked } = await import("../lib/rnlink/expire");
  Object.assign(process.env, { RN_PLATFORM: "1", REVENUE_NOMAD_API_KEY: "0123456789abcdef".repeat(4) });
  /** One tap: what it does, and what the row says after it. */
  const tap = async (says: () => Response) => {
    rnSays = says;
    Rn.resetRetries();
    let step = addStep((await call(rnRoute, "/api/rnlink", "tok-m_nia")).j.rnlink);
    if (step === "link") step = addStep((await call(rnRoute, "/api/rnlink", "tok-m_nia", { op: "add", seats: [], facts: [] })).j.rnlink);
    const p = (await mine("m_nia")).j.places.find((x: Any) => x.kind === "profile");
    return [step, p.linked ? "linked" : p.missing ? "none to add" : "can be added", (await tabOf("m_nia")) ? "tab" : "no tab"].join(", ");
  };
  const person = (o: object = {}, engagements: object[] = []) => () => Response.json({ found: true, profile: { role_category: null, headline: null, industries: [], hourly_rate: null, availability: null, reputation_index: null, profile_url: "https://revenuenomad.com/operators/nia-new", ...o }, engagements });
  const nobody = () => new Response("", { status: 404 });
  const never = () => { throw new Error("nobody covered by an older policy is looked up by itself"); };
  const older = await tap(never);
  await t.tableInternals.mutate((d) => joinedWith18(d, ["m_nia"]));
  const away = await tap(() => new Response("", { status: 503 }));
  const seats = await tap(person({}, [{ company: "Harbor Tin Made Up", role: "Fractional CFO", start_date: "2025-01-01", end_date: null, is_current: true }]));
  check("Add it opens Settings for a member Merlin may not look up by itself, and for one with something to pick", older === "settings, can be added, tab" && seats === "settings, can be added, tab", [older, seats]);
  check("when Revenue Nomad doesn't answer Settings is not opened, and the button stays", away === "later, can be added, tab", away);
  await forget();
  const none = await tap(nobody);
  check("with no profile under the sign-in email it says so, and the button goes", none === "none, none to add, no tab", none);
  await t.tableInternals.mutate((d) => void Object.assign((d as Any).rnlink.m_nia, { at: ago(31), dismissed: ago(20) }));
  const letGo = [await expireUnlinked(NOW), (d => d.found === false && !d.at)(((await t.loadState()) as Any).rnlink.m_nia), await tabOf("m_nia"), (await mine("m_nia")).j.places[0].missing].join();
  check("30 days on, that answer is let go: the tab and the button are back, not \"no profile\"", letGo === "1,true,true,false", letGo);
  await forget();
  const bare = await tap(person());
  check("a profile with nothing left to pick is added by that tap", bare === "linked, linked, tab", bare);
  await forget();
  const hidden = await tap(person({ profile_url: null }));
  check("a profile with no public page is not offered again and again", hidden === "linked, none to add, tab", hidden);
  rnSays = null;
  for (const k of ["RN_PLATFORM", "REVENUE_NOMAD_API_KEY"]) delete process.env[k];
  await forget();
  await S.syncProfiles();

  // Free: plans are live and nobody here has one.
  const PLANS = { RN_BILLING: "1", STRIPE_SECRET_KEY: "made-up", STRIPE_WEBHOOK_SECRET: "made-up", STRIPE_PRICE_MONTH: "made-up", STRIPE_PRICE_YEAR: "made-up" };
  /** On or off for everyone; the state is saved again, so nothing worked out before is used. */
  const plans = async (on: boolean) => {
    if (on) Object.assign(process.env, PLANS);
    else for (const k of Object.keys(PLANS)) delete process.env[k];
    await looking("m_ana", { on: true });
  };
  await plans(true);
  const free = (await mine("m_ana")).j;
  await plans(false);
  check("on Free a company Merlin has no record of is not named, and one the member opened still is", names(v1.mine).includes("birchwellsoftware.example") && names(free.mine) === "Fernhill Data,Juniper Grid,Quarry Tools,locked,locked" && !/birchwell/i.test(JSON.stringify(free)), names(free.mine));

  /* what a plan shows (core.ts NAMES_MONTH_MAX), on Filler L, who knows no company here */
  {
    const L = "m_f12";
    const { forgetAbout } = await import("../lib/visitors/about");
    const { visitorPlan } = await import("../lib/visitors/plan");
    forgetAbout();
    const iso = (d: number) => new Date(NOW + d * DAY).toISOString();
    const KINDS = {
      free: {}, pro: { proUntil: iso(200), paidSince: iso(-20), interval: "month", tier: "pro" }, ultra: { proUntil: iso(200), paidSince: iso(-20), interval: "month", tier: "close" }, trial: { trialStartedAt: iso(-1), trialEndsAt: iso(13) },
    } as const;
    const onPlan = (k: keyof typeof KINDS, id = L) => t.tableInternals.mutate((d) => void (((d as Any).billing ??= { members: {}, events: [], payments: [], ended: [] }).members[id] = KINDS[k]));
    const visits = (sites: string[], day = T0) => db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) SELECT $1::date, c, $2, 'filler-12', 'Finance', 'profile' FROM unnest($3::text[]) AS c ON CONFLICT DO NOTHING", [day, key, sites]);
    const site = (id: string) => `zebrano-${id.slice(2)}.example`;
    const SITES = CROWD.map((c) => c.fields.website);
    await S.flushVisitors();
    await db.query("CREATE TEMP TABLE counts0 AS SELECT * FROM visitor_counts"); // the scorecard, below, is of the visits outside this part
    await plans(true);
    await db.query("DELETE FROM visitor_days WHERE slug = 'filler-12'");
    await visits(SITES);
    const see = async (ms = NOW) => pageAt(L, ms);
    const planned = async (k: keyof typeof KINDS) => (await onPlan(k), visitorPlan(await t.loadState(), L, NOW));
    check("the trial is Pro here, Ultra is Ultra, and while plans aren't live there is no plan and no limit", [await planned("trial"), await planned("ultra"), await planned("pro"), await planned("free")].join() === "pro,ultra,pro,free" && visitorPlan({ billing: undefined } as never, L) === "free" && (await (async () => { await plans(false); const x = visitorPlan(await t.loadState(), L); await plans(true); return x; })()) === null);

    // 1. Free: nothing of which company it is, anywhere.
    const first = await see();
    const all = JSON.stringify([first, (await mine(L)).j, await R.visitorFacts(await me(L), NOW).then(() => null)]);
    const ids = CROWD.map((c) => t.tableInternals.pubId(c.id));
    check("Free: the answer has no name, website, id or first letters of a company the member doesn't have open", first.mine.length === CROWD.length && first.mine.every((r) => r.locked && r.name === null && r.website === null && r.id === null) && !/zebrano|Freight Z|Builders Z|c_freight|c_law/i.test(all) && !ids.some((id) => all.includes(id)) && Object.keys(first.mine[0]).sort().join() === "about,back,client,dayCount,days,id,key,latest,locked,name,opens,shut,website", Object.keys(first.mine[0]));
    check("each has a key of its own, which is not the one another member gets for that company", new Set(first.mine.map((r) => r.key)).size === CROWD.length && (await (async () => { await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) VALUES ($1::date, $2, $3, 'filler-11', 'Finance', 'profile')", [T0, SITES[0], key]); const o = await pageAt("m_f11", NOW); await db.query("DELETE FROM visitor_days WHERE company = $1 AND slug = 'filler-11'", [SITES[0]]); return o.mine.length > 0 && !o.mine.some((r) => first.mine.some((x) => x.key === r.key)); })()));
    await looking(L, { on: true });
    const bells = JSON.stringify((await t.loadState()) as Any);
    await Tick.visitorsTick(NOW + 1_000);
    await settled();
    check("and nor has a notification, an email or a Slack post", !/zebrano/i.test(JSON.stringify([(await t.loadState() as Any).inbox?.[L], (await t.loadState() as Any).alertWatch?.members?.[L], slack, mails])) && bells.length > 0);
    check("no assistant tool, page or email reads who looked past this one answer", !["lib/mcp", "lib/cadence", "lib/radar"].some((d) => readdirSync(path.join(ROOT, d), { recursive: true }).some((f) => /\.tsx?$/.test(String(f)) && /visitorFacts|lookingView|visitor_(days|named|names|shown)/.test(src(path.join(d, String(f)))))));
    const guessed = await mine(L, { op: "wrong", website: SITES[0] });
    check("guessing the website of one of them gets the answer any other guess gets", guessed.status === 400 && JSON.stringify(guessed.j) === JSON.stringify((await mine(L, { op: "wrong", website: "never.example" })).j));

    // 2. What is said fits five companies or more.
    const groups = Object.entries(Object.groupBy(first.mine, (r) => JSON.stringify(r.about))).map(([k, v]) => [JSON.parse(k), v!.length] as const);
    const said = (kind: string | null) => groups.filter(([a]) => a.kind === kind).map(([a, n]) => `${a.size}/${a.place}/${a.hiring} x${n}`).join();
    check(
      "what is said of a company with no name fits 5 on Merlin or more: one freight company's open role isn't said, builders have no state, and a law firm among four is only a company",
      said("Freight") === "200 to 500 people/Texas/null x5" && said("Construction") === "50 to 200 people/null/null x5" && said("Staffing") === "10 to 50 people/Ohio/Fractional CFO x5" && said(null) === "null/null/null x4" && groups.every(([a]) => !a.know),
      groups,
    );

    // 3. The names of a month.
    await onPlan("pro");
    const pro = await see();
    const count = async (month = C.monthOf(NOW)) => Number((await rows("SELECT count(*) AS n FROM visitor_names WHERE member = $1 AND month = $2::date", [L, month]))[0].n);
    check("Pro: each is named, and said in full, and each counts once however often the page is read or the company returns", pro.mine.every((r) => !r.locked && !!r.name && !!r.id) && pro.plan?.name === "pro" && pro.plan.used === (await count()) && (await see()).plan!.used === pro.plan.used && (await visits(SITES, C.dayOf(Y)), await see()).plan!.used === pro.plan.used && pro.mine.filter((r) => r.about.hiring).length === 6, pro.plan);
    // The month is nearly full: room for two.
    const fill = (n: number, month = C.monthOf(NOW)) => db.query("INSERT INTO visitor_names (member, company, month, last) SELECT $1, 'spare' || i || '.example', $2::date, $3::date FROM generate_series(1, $4::int) AS i ON CONFLICT DO NOTHING", [L, month, T0, n]);
    const reset = async () => void (await db.query("DELETE FROM visitor_names WHERE member = $1", [L]));
    await db.query("DELETE FROM visitor_pool"); // nothing at others, so the count is their own visitors alone
    await reset();
    await fill(73);
    await db.query("DELETE FROM visitor_days WHERE slug = 'filler-12'");
    await visits([site("c_law2")], C.dayOf(NOW, 2));
    await visits([site("c_freight1"), site("c_freight2")]);
    await visits([site("c_build1")], C.dayOf(NOW, 3));
    const nearly = await see();
    check("past the month's 75, the latest visitors have the names, and the rest show as on Free", nearly.plan!.used === 75 && nearly.plan!.most === 75 && names(nearly.mine) === "Freight Zebrano A,Freight Zebrano B,locked,locked" && !/zebrano-(law|build)/.test(JSON.stringify(nearly)), [nearly.plan, names(nearly.mine)]);
    const gave = (await mine(L, { op: "wrong", website: site("c_freight1") })).j;
    check("Wrong company? never makes room for one more name: the one hidden still counts this month", gave.plan.used === 75 && names(gave.mine) === "Freight Zebrano B,locked,locked" && gave.hidden.length === 1, [gave.plan, names(gave.mine)]);
    const undone = (await mine(L, { op: "right", ref: gave.hidden[0].ref })).j;
    check("shown again, it is still named, and the month never holds more than 75 names", names(undone.mine) === "Freight Zebrano A,Freight Zebrano B,locked,locked" && undone.plan.used === 75 && (await count()) === 75, [undone.plan, names(undone.mine)]);
    // The next month.
    const nextMonth = Date.parse(`${C.monthOf(NOW + 32 * DAY - (new Date(NOW).getUTCDate() - 1) * DAY)}T18:00:00Z`);
    // What looked at others in the last 7 days is named and counts too, and how much of that is left on the 1st depends on today's date: it waits outside.
    await db.query("CREATE TEMP TABLE away AS SELECT * FROM visitor_days WHERE slug <> 'filler-12'");
    await db.query("DELETE FROM visitor_days WHERE slug <> 'filler-12'");
    const later = await see(nextMonth);
    check("the next month has 75 new ones: the two that waited are named, and what was named before still is and doesn't count until it returns", later.mine.length === 4 && later.mine.every((r) => !r.locked) && later.plan!.used === 2, [later.plan, names(later.mine)]);
    await visits([site("c_freight2")], C.dayOf(nextMonth));
    check("one that returns then counts in that month, once", (await see(nextMonth)).plan!.used === 3 && (await see(nextMonth)).plan!.used === 3);
    await looked(site("c_freight3"), ["filler-4", "filler-5", "filler-6"], C.dayOf(nextMonth));
    // Home (RN_LOOK2) asks only for their own places: a company at others is not on its card, so it takes no place and no name.
    {
      process.env.RN_LOOK2 = "1";
      const holds = async () => JSON.stringify([await rows("SELECT company, place FROM visitor_shown WHERE member = $1 ORDER BY company", [L]), await rows("SELECT company, month::text AS month FROM visitor_names WHERE member = $1 ORDER BY company, month", [L])]);
      const before = await holds();
      const card = await R.lookingHome(await me(L), "https://merlin.example.com", nextMonth + DAY);
      const route = (await mine(L, undefined, "?home=1")).status;
      const after = await holds();
      delete process.env.RN_LOOK2;
      check("opening Home takes no place and no name for a company that looked at others", !!card && route === 200 && before === after, [card?.n, route, before.length, after.length]);
    }
    const turned = [await see(nextMonth + DAY), await see(nextMonth + DAY)];
    check("so does one that looked at others, once, and nobody loses a name at the turn of the month", turned.every((x) => x.plan!.used === 4 && names(x.others) === "Freight Zebrano C" && names(x.mine) === "Builders Zebrano A,Freight Zebrano A,Freight Zebrano B,Law Zebrano A"), turned.map((x) => [x.plan, names(x.mine), names(x.others)]));
    await db.query("DELETE FROM visitor_days WHERE slug <> 'filler-12'");
    await db.query("INSERT INTO visitor_days SELECT * FROM away");
    await db.query("DROP TABLE away");
    await db.query("DELETE FROM visitor_pool");
    await db.query("DELETE FROM visitor_counts WHERE what LIKE 'linked:%' AND day > $1::date", [T0]);
    await db.query("DELETE FROM visitor_shown WHERE company = $1", [site("c_freight3")]);
    await db.query("DELETE FROM visitor_days WHERE slug = 'filler-12' AND day > $1::date", [T0]);
    await db.query("DELETE FROM visitor_names WHERE month > $1::date", [C.monthOf(NOW)]);
    // One they have open anyway.
    await reset();
    await t.tableInternals.mutate((d) => void ((d as Any).unlocks["c_build1.identity"] = [L]));
    check("one the member has open doesn't count", (await see()).plan!.used === 3 && !(await rows("SELECT 1 FROM visitor_names WHERE company = $1", [site("c_build1")])).length);
    await onPlan("free");
    const opened = await see();
    check("and keeps its name on Free, where the others lose theirs", names(opened.mine) === "Builders Zebrano A,locked,locked,locked", names(opened.mine));

    // 6. Plans that change.
    await onPlan("pro");
    const backOn = await see();
    check("back on Pro the same names show again, and none is counted twice", names(backOn.mine) === "Builders Zebrano A,Freight Zebrano A,Freight Zebrano B,Law Zebrano A" && backOn.plan!.used === 3, backOn.plan);
    await reset();
    await onPlan("ultra");
    await fill(120);
    check("Ultra has 200, and a move from it to Pro in a full month keeps what was named", (await see()).mine.every((r) => !r.locked) && (await onPlan("pro"), await see()).mine.every((r) => !r.locked) && (await see()).plan!.used === 123);
    await reset();
    await onPlan("trial");
    const tried = await see();
    check("in the trial they are named here and still to be opened everywhere else, one tap each", tried.mine.filter((r) => r.shut).length === 3 && tried.mine.every((r) => !!r.name && !!r.id && !r.locked) && tried.plan!.used === 3);
    const { namesMonth } = await import("../lib/visitors/plan");
    const most = async (k: keyof typeof KINDS) => (await onPlan(k), namesMonth(await t.loadState(), L, NOW));
    check("one place says how many names a member has in a month: none on Free, 75 on Pro and in the trial, 200 on Ultra", [await most("free"), await most("pro"), await most("trial"), await most("ultra")].join() === "0,75,75,200" && (await see()).plan!.most === 200);
    // Open to them already, and it looked at others.
    await onPlan("pro");
    await reset();
    await t.tableInternals.mutate((d) => void ((d as Any).unlocks["c_build2.identity"] = [L]));
    await looked(site("c_build2"), ["filler-4", "filler-5", "filler-6"]);
    await remake();
    const around = await see();
    check("nor does one they have open that looked at others", names(around.others).includes("Builders Zebrano B") && !(await rows("SELECT 1 FROM visitor_names WHERE company = $1", [site("c_build2")])).length, names(around.others));
    await db.query("DELETE FROM visitor_days WHERE company = $1 AND slug <> 'filler-12'", [site("c_build2")]);
    await db.query("DELETE FROM visitor_shown WHERE company = $1", [site("c_build2")]);
    await db.query("DELETE FROM visitor_pool");
    await t.tableInternals.mutate((d) => void delete (d as Any).unlocks["c_build2.identity"]);
    // A seat they picked at a locked company, which nobody confirmed.
    await onPlan("free");
    const before = (await see()).mine.length;
    await t.tableInternals.mutate((d) => {
      const x = d as Any;
      x.engagements = [...(x.engagements ?? []), { id: "e_blind", companyId: "c_law2", by: L, at: ago(1) }];
      for (const [k, value] of Object.entries({ operator: "Filler L", role: "Fractional CFO", function: "Finance", type: "Fractional", status: "Active", start: "2025-06", end: "Ongoing" })) x.values[`e_blind.${k}`] = { value, by: L, at: ago(1), status: "live", ...(k === "operator" ? { memberId: L } : {}) };
      x.pendingSeats = [{ memberId: L, engagementId: "e_blind", companyId: "c_law2", at: ago(1), blind: true }];
    });
    const blind = await see();
    check("a locked company where they have a seat nobody confirmed isn't there: Your client would say which it is", blind.mine.length === before - 1 && blind.mine.every((r) => !(r.locked && r.client)), [before, blind.mine.map((r) => [r.locked, r.client])]);
    await t.tableInternals.mutate((d) => { const x = d as Any; x.engagements = x.engagements.filter((e: Any) => e.id !== "e_blind"); for (const k of Object.keys(x.values)) if (k.startsWith("e_blind.")) delete x.values[k]; delete x.pendingSeats; });
    // Someone they know by a company's name alone.
    const { describer } = await import("../lib/visitors/about");
    const knows = async (ids: string[]) => { const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]); return (await describer(seed, s, "Finance", new Set(ids))).unnamed("c_freight2").about; };
    const [alone, amongFive] = [await knows(["c_freight2"]), await knows(five("freight"))];
    check("You know someone here is said only when 5 that fit have someone they know", !alone.know && alone.size === "200 to 500 people" && amongFive.know && amongFive.place === "Texas", [alone, amongFive]);
    await S.wipeVisitors(L);
    check("a closed account takes its names and its count with it", (await count()) === 0);

    // 4. What one member's visits may cost in a month.
    let at = 0;
    const spend = async (k: keyof typeof KINDS, had: number) => {
      await onPlan(k, "m_f11");
      await db.query("DELETE FROM visitor_spent");
      if (had) await db.query("INSERT INTO visitor_spent (member, month, n) VALUES ('m_f11', $1::date, $2)", [C.monthOf(NOW), had]);
      const a = `192.0.2.${100 + ++at}`;
      nets.set(a, net(`AS647${10 + at} Unheard Of Works LLC`));
      await db.query("INSERT INTO visitor_networks (asn, kind, site, day) VALUES ($1, 'business', NULL, $2::date) ON CONFLICT DO NOTHING", [`AS647${10 + at}`, T0]); // its kind is known: only whose it is costs
      firms.set(a, { sites: [`paid${at}.example`], credits: 5 });
      const n = asked.paid.length;
      await visit(a, "filler-11");
      return { paid: asked.paid.length - n, spent: Number((await rows("SELECT coalesce(sum(n), 0) AS n FROM visitor_spent WHERE member = 'm_f11'"))[0].n), again: async () => { await visit(a, "filler-10"); return asked.paid.length - n; } };
    };
    const one = await spend("free", 0);
    check("a paid answer counts for the member whose place was looked at, and the same answer costs nobody again", one.paid === 1 && one.spent >= 5 && one.spent <= 6 && (await one.again()) === 1 && (await rows("SELECT member FROM visitor_spent")).map((r) => r.member).join() === "m_f11", one);
    const tries = [await spend("free", 56), await spend("free", 55), await spend("pro", 60), await spend("pro", 1_946), await spend("trial", 1_945), await spend("ultra", 1_946), await spend("ultra", 5_196)];
    check("a month's paid answers for one member stop at 60 credits on Free, 1,950 on Pro and the trial, 5,200 on Ultra: past it only the free source is asked", tries.map((x) => x.paid).join() === "0,1,1,0,1,1,0" && tries.every((x) => x.spent <= 5_200), tries.map((x) => [x.paid, x.spent]));
    check("and their page stays as it was, with no error", (await mine("m_f11")).status === 200);
    // Everyone's limits as they are: one member has their own part of them, and the rest is for others.
    await db.query("UPDATE visitor_counts SET n = 0 WHERE what = 'credits'");
    for (const k of Object.keys(ROOM)) delete process.env[k];
    const day = NOW + 40 * DAY; // a day of its own, on which nobody used any
    const share = async (slug: string, n: number) => {
      const was = asked.paid.length;
      for (let i = 0; i < n; i++) {
        const a = `192.0.2.${100 + ++at}`;
        nets.set(a, net(`AS647${10 + at} Unheard Of Works LLC`));
        await db.query("INSERT INTO visitor_networks (asn, kind, site, day) VALUES ($1, 'business', NULL, $2::date) ON CONFLICT DO NOTHING", [`AS647${10 + at}`, C.dayOf(day)]);
        firms.set(a, { sites: [`paid${at}.example`], credits: 5 });
        await visit(a, slug, day);
      }
      return asked.paid.length - was;
    };
    for (const id of ["m_f11", "m_f9"]) await onPlan("free", id);
    await db.query("DELETE FROM visitor_spent");
    const [usedA, usedB] = [await share("filler-11", 6), await share("filler-9", 6)];
    check("on Free one member's places use 20 credits a day at most, and the next member still has theirs", usedA === usedB && usedA === Math.floor(20 / one.spent) && usedA > 0, [usedA, usedB, one.spent]);
    await db.query("INSERT INTO visitor_spent (member, month, n) VALUES ('m_f10', $1::date, 0)", [C.monthOf(day)]);
    await onPlan("pro", "m_f10");
    process.env.RN_VISITORS_CREDITS_NAME = "1";
    check("a member with names has a fifth of their month in a day, by the limit the owner set for each name", (await share("filler-10", 5)) === Math.floor(15 / one.spent));
    delete process.env.RN_VISITORS_CREDITS_NAME;
    const lim = (names: number, env: object = {}) => { const x = S.memberLimits(names, env as Record<string, string>); return [x.day, x.month, x.networks, x.asks, x.lookups].join(); };
    check(
      "a member's limits go by their names: Free as it was, 75 names 1,950 credits, 500 names 13,000, and never past everyone's",
      lim(0) === "20,60,4,2,500" && lim(75) === "390,1950,195,15,500" && lim(500, { RN_VISITORS_CREDITS_DAY: "5000", RN_VISITORS_CREDITS_MONTH: "25000" }) === "2600,13000,1300,104,2500" && lim(75, { RN_VISITORS_CREDITS_DAY: "0" }).startsWith("0,1950") && lim(500).startsWith("2000,10000") && lim(75, { RN_VISITORS_CREDITS_NAME: "20" }).startsWith("300,1500") && lim(0, { RN_VISITORS_CREDITS_MONTH: "200" }).startsWith("20,40"),
      [lim(0), lim(75), lim(500)],
    );

    // 5. A month on Pro, with every limit as it ships: for each name, 9 networks that are no company's, one the two sources differ on, and one they agree on.
    {
      const mem = (globalThis as Any).__merlinVisitors as { kindsFor: unknown; spent: Map<string, number>; day: string; salt: unknown; known: Map<string, unknown> };
      const roomy = mem.kindsFor;
      // The month below is the next one. Run on a month's first days, its end is over 30 days on, and a new key drops every answer: both are put back after it.
      const [salt, known] = [mem.salt, [...mem.known]];
      mem.kindsFor = new Map();
      await onPlan("pro");
      await db.query("DELETE FROM visitor_names");
      await db.query("DELETE FROM visitor_spent");
      // What looked at others takes names too, and waits outside.
      await db.query("CREATE TEMP TABLE away AS SELECT * FROM visitor_days WHERE slug <> 'filler-12'");
      await db.query("DELETE FROM visitor_days");
      await db.query("DELETE FROM visitor_pool");
      await db.query("DELETE FROM visitor_counts WHERE what IN ('credits', 'networks', 'lookups')");
      useSources({ ...fake, kind: async (asn) => ({ kind: /1$|2$/.test(asn) ? "business" : "isp", site: null, credits: 1 }) });
      await S.syncProfiles(); // their account's visits were wiped above
      await db.query("UPDATE visitor_pages SET since = '2000-01-01'");
      const first = nextMonth;
      let ip = 0;
      const come = async (org: string, tail: number, sites: string[] | null, ms: number) => {
        const a = `45.${10 + (ip >> 8)}.${ip++ & 255}.7`;
        nets.set(a, net(`AS${7_000_000 + ip * 10 + tail} ${org}`));
        if (sites) firms.set(a, { sites, credits: 5 });
        await visit(a, "filler-12", ms);
      };
      const month = C.monthOf(first);
      const days = Array.from({ length: 31 }, (_, i) => first + i * DAY).filter((ms) => C.monthOf(ms) === month);
      const BUSY = 10; // one day with 15 companies, the rest shared over the other days
      const spentOn = async (d: string) => Number((await rows("SELECT coalesce(sum(n), 0) AS n FROM visitor_counts WHERE what = 'credits' AND day = $1::date", [d]))[0].n);
      let company = 0;
      for (const [i, ms] of days.entries()) {
        const others = days.length - 1;
        const k = i > BUSY ? i - 1 : i;
        const today = i === BUSY ? 15 : Math.floor(((k + 1) * 63) / others) - Math.floor((k * 63) / others);
        for (let n = 0; n < today; n++) {
          for (let x = 0; x < 9; x++) await come(`Made Up Line ${ip} Broadband Partners Q${ip}`, 5, null, ms);
          await come(`Unsure Mill ${ip} LLC`, 2, [`someoneelse${ip}.example`], ms);
          company++;
          await come(`Visiting Maker ${company} LLC`, 1, [`visitingmaker${company}.example`], ms);
        }
        await S.flushVisitors();
        await see(ms);
      }
      const end = days.at(-1)!;
      const full = await see(end);
      const locked = full.mine.filter((r) => r.locked);
      const used = Number((await rows("SELECT n FROM visitor_spent WHERE member = $1 AND month = $2::date", [L, month]))[0].n);
      const busyDay = await spentOn(C.dayOf(days[BUSY]));
      console.log(`  a month on Pro: ${company} companies came, ${full.plan!.used} named, ${used} credits (${(used / company).toFixed(1)} a company), ${busyDay} on the busiest day`);
      check("a month on Pro with 78 companies names 75, and the busy day of 15 stops none of them", company === 78 && full.mine.length === 78 && full.plan!.used === 75 && full.mine.filter((r) => !r.locked).length === 75, [company, full.mine.length, full.plan]);
      check("number 76 and the rest are described and never named", locked.length === 3 && locked.every((r) => r.name === null && r.website === null && r.id === null && r.latest >= C.dayOf(end, 3)), locked.map((r) => r.latest));
      check("the whole month's credits stay under that member's limit, and the busy day under the day's", used === 78 * 21 && used <= S.memberLimits(75).month && busyDay === 15 * 21 && busyDay <= S.memberLimits(75).day, [used, busyDay]);
      await db.query("INSERT INTO visitor_counts (day, what, n) VALUES ($1::date, 'self:credits', 12)", [C.dayOf(end)]);
      const { price, spend: total } = await S.visitorScore(30, end);
      check("and what the whole month's visits cost, Merlin's own pages too, beside the budget that doesn't count it", total.credits === used + 12 && Math.abs(total.usd - (used + 12) / 1000) < 1e-9 && total.budgetUsd === 75, total);
      check("the owner's page says what a named company costs this month: 21 credits here", price.credits === used && price.companies === 78, price);
      // A flood of visits in one day.
      const flood = end + 5 * DAY;
      await db.query("DELETE FROM visitor_spent");
      for (let x = 0; x < 260; x++) await come(`Flood Mill ${ip} LLC`, 2, [`someoneelse${ip}.example`], flood);
      const flooded = await spentOn(C.dayOf(flood));
      check("a flood of visits in one day stops at that member's day, 390 credits, far from everyone's", flooded <= 390 && flooded > 380 && flooded < S.creditLimits({}).day / 5 + 1, flooded);
      mem.kindsFor = roomy;
      useSources(fake);
      mem.salt = salt;
      mem.known.clear();
      for (const [k, v] of known) mem.known.set(k, v);
      await db.query("INSERT INTO visitor_days SELECT * FROM away");
      await db.query("DROP TABLE away");
      for (const x of ["visitor_pool", `visitor_days WHERE day > '${T0}'`, `visitor_counts WHERE day > '${T0}'`, "visitor_named WHERE company LIKE 'visitingmaker%'", "visitor_networks WHERE asn LIKE 'AS7%'"]) await db.query(`DELETE FROM ${x}`);
    }
    Object.assign(process.env, ROOM);
    for (const x of ["visitor_days", "visitor_counts"]) await db.query(`DELETE FROM ${x} WHERE day > $1::date`, [T0]);
    await db.query("DELETE FROM visitor_spent");
    await db.query("DELETE FROM visitor_days WHERE slug IN ('filler-9', 'filler-10', 'filler-11', 'filler-12') AND (company LIKE 'zebrano%' OR company LIKE 'paid%')");
    await db.query("DELETE FROM visitor_named WHERE company LIKE 'paid%'");
    await db.query("DELETE FROM visitor_names");
    await S.flushVisitors();
    await db.query("WITH a AS (DELETE FROM visitor_counts) SELECT 1");
    await db.query("INSERT INTO visitor_counts SELECT * FROM counts0");
    await t.tableInternals.mutate((d) => void ((d as Any).billing = undefined, delete (d as Any).unlocks["c_build1.identity"]));
    await S.syncProfiles();
    await db.query("UPDATE visitor_pages SET since = '2000-01-01'");
    await backToToday();
    await plans(false);
  }

  // Ten members at most, of what looked at others.
  await Promise.all(Array.from({ length: 12 }, (_, i) => S.claimShown(`m_z${i}`, ["popular.example"], [], NOW)));
  const crowd = await Promise.all(Array.from({ length: 12 }, (_, i) => S.claimShown(`m_x${i}`, [], ["popular.example"], NOW)));
  const got = crowd.flatMap((x, i) => (x.size ? [`m_x${i}`] : []));
  check("one company is told to 10 members at most as one that looked at others, and those keep it; the 12 it looked at took none of the ten", C.SHOWN_MAX === 10 && got.length === 10 && (await S.claimShown(got[0], [], ["popular.example"], NOW)).size === 1 && (await S.claimShown("m_z1", ["popular.example"], ["popular.example"], NOW)).size === 0);
  await db.query("DELETE FROM visitor_shown WHERE company = 'popular.example'");
  // Ten companies on file that nobody opened looked at Ana today, and at three others yesterday.
  const inOrder = LOCKED.map(([id]) => t.tableInternals.pubId(id));
  await looked("aa-first.example", ["filler-4", "filler-5", "filler-6"]);
  await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) SELECT d::date, c, $3, x, 'Finance', 'profile' FROM unnest($1::text[]) AS c, unnest($2::text[], $4::text[]) AS t(x, d)", [LOCKED.map((x) => x[1]), ["ana-asks", "filler-4", "filler-5", "filler-6"], key, [T0, ...Array(3).fill(C.dayOf(Y))]]);
  await remake();
  const inList = (await mine("m_ana")).j;
  const lockedIn = (list: Any[]) => list.filter((r) => inOrder.includes(r.id)).map((r) => r.id);
  const lastNamed = (list: Any[]) => list.findLastIndex((r) => !r.locked) < list.findIndex((r) => r.locked);
  check(
    "a locked company's place in either list says nothing of its name: they come after the named ones, in no order of their names or websites",
    [inList.mine, inList.others].every((list) => lockedIn(list).length === 10 && lockedIn(list).join() !== inOrder.join() && lockedIn(list).join() !== inOrder.toReversed().join()) && lastNamed(inList.others) && lastNamed(inList.mine.filter((r: Any) => r.latest === T0 && r.dayCount === 1)) && inList.others[0].website === "aa-first.example",
    [inOrder, lockedIn(inList.mine), lockedIn(inList.others)],
  );
  await db.query("DELETE FROM visitor_days WHERE company = 'aa-first.example' OR company = ANY($1)", [LOCKED.map((x) => x[1])]);
  await db.query("DELETE FROM visitor_shown WHERE company = 'aa-first.example' OR company = ANY($1)", [LOCKED.map((x) => x[1])]);
  await remake();
  // Popular looked at three of the fillers. Nine members nobody here knows and Filler I are told; Gus is the eleventh, and Cat the one it looks at next.
  await looked("popular.example", ["filler-4", "filler-5", "filler-6"]);
  await db.query("INSERT INTO visitor_shown (company, member, first, last) SELECT 'popular.example', 'm_y' || i, $1::date, $1::date FROM generate_series(1, 9) AS i", [T0]);
  await remake();
  const tenth = (await others("m_f9")).includes("popular.example");
  const eleventh = [await others("m_gus"), await others("m_cat")].map((x) => x.includes("popular.example"));
  await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) VALUES ($1::date, 'popular.example', $2, 'cat-counts', 'Finance', 'profile')", [T0, key]);
  const atCat = (await mine("m_cat")).j;
  check("an eleventh is told of a company that looked at their own profile, always, and not of it at others", tenth && !eleventh.some(Boolean) && names(atCat.mine).includes("popular.example") && !names(atCat.others).includes("popular.example"), [tenth, eleventh, names(atCat.mine)]);
  await close("tok-m_f9");
  const taken = async () => (await rows("SELECT member FROM visitor_shown WHERE company = 'popular.example' AND place ORDER BY member")).map((r) => r.member as string);
  const places = [await taken(), (await S.sweepVisitors(NOW, -Infinity), await taken()), (await S.sweepVisitors(NOW, -Infinity), await taken())];
  check(
    "a member who closes hands their place to nobody, and nothing says whose it was",
    places[0].length === 10 && places[0].filter((x) => x.startsWith("gone:")).length === 1 && !places[0].includes("m_f9") && places[1].length === 10 && places[1].every((x) => /^gone:[0-9a-f-]{36}$/.test(x)) && places[2].join() === places[1].join() && !(await others("m_gus")).includes("popular.example"),
    places,
  );
  await db.query("DELETE FROM visitor_shown WHERE company = 'popular.example'");
  await db.query("DELETE FROM visitor_days WHERE company = 'popular.example'");
  await remake();

  /* Slack, the bell and email */
  const bellOf = async (id: string) => ((await t.loadState()) as Any).inbox?.[id]?.filter((x: Any) => x.kind === "looking") ?? [];
  // What the plans' part above posted on Free is set aside.
  check("nothing posted on Free so far named a company", slack.every((x) => !/fernhill|birchwell|juniper|quarry|larkspur|zebrano/i.test(x.raw)), slack.map((x) => x.text));
  slack.length = 0;
  await db.query("DELETE FROM visitor_told");
  await t.tableInternals.mutate((d) => void ((d as Any).inbox = {}));
  const told = await Tick.visitorsTick(NOW);
  await settled();
  const post = slack.find((x) => /Fernhill/.test(x.text));
  const buttons = (raw: string) => (JSON.parse(raw).blocks ?? JSON.parse(raw).attachments?.[0]?.blocks ?? []).flatMap((b: Any) => (b.type === "actions" ? b.elements : [])).map((b: Any) => `${b.text.text}${b.style === "primary" ? "*" : ""}`);
  check("Slack: one post for each company they can see, to the member who connected Slack", told === 2 && slack.length === 2 && !!post && /Someone at Fernhill Data looked at you again\./.test(post.text) && /look=/.test(post.raw), slack.map((x) => x.text));
  check("the note is its green button, and the visits the other one", !!post && buttons(post.raw).join() === "Write a note*,See the visits" && /write=1/.test(post.raw), slack.map((x) => buttons(x.raw)));
  check("a locked company is never named in Slack, and neither is a person", !/larkspur/i.test(JSON.stringify(slack)) && !/Ben Books|Cat Counts|ben-books/.test(JSON.stringify(slack)));
  check("a member's own client is no alert", !/Juniper|Quarry/.test(JSON.stringify(slack)));
  const save = t.tableInternals.mutate;
  let saves = 0;
  (t.tableInternals as Any).mutate = (...a: Any[]) => (saves++, (save as Any)(...a));
  check("the same company is told once a day", (await Tick.visitorsTick(NOW + 60_000)) === 0 && slack.length === 2);
  (t.tableInternals as Any).mutate = save;
  check("and a look with nothing new to tell saves nothing", saves === 0, saves);
  const bell = await bellOf("m_ana");
  check("the bell says that a company looked, once a day, and never which", bell.length === 1 && bell[0].line === "A company looked at you" && bell[0].href === "/?p=radar&look=1" && !/fernhill|birchwell|juniper/i.test(JSON.stringify((await t.loadState()) as Any)?.match(/"inbox":.*/)?.[0].slice(0, 5_000) ?? ""), bell);
  const p1 = await looking("m_ana", { slack: false });
  await visit(A(1), "ana-asks", NOW + DAY);
  const quiet = await Tick.visitorsTick(NOW + DAY);
  await settled();
  check("with Slack off in Notifications there is no post, and the bell still rings", p1.on && !p1.slack && quiet === 0 && slack.length === 2 && (await bellOf("m_ana")).length === 2, [p1, quiet, slack.length]);
  await visit(A(2), "ana-asks", NOW + DAY);
  await Tick.visitorsTick(NOW + DAY + 60_000);
  check("a second company the same day adds no second line to the bell", (await bellOf("m_ana")).length === 2);
  const p2 = await looking("m_ana", { on: false });
  await visit(A(1), "ana-asks", NOW + 2 * DAY);
  check("with the switch off there is nothing at all", !p2.on && (await Tick.visitorsTick(NOW + 2 * DAY)) === 0 && (await bellOf("m_ana")).length === 2);
  const p3 = await looking("m_ana", { on: true, slack: true, bell: false });
  await visit(A(1), "ana-asks", NOW + 3 * DAY);
  const rang = await Tick.visitorsTick(NOW + 3 * DAY);
  await settled();
  check("with the bell off there is the Slack post, and no line in the bell", p3.slack && !p3.bell && rang === 1 && slack.length === 3 && (await bellOf("m_ana")).length === 2, [p3, rang, slack.length]);
  await looking("m_ana", { bell: true });
  await plans(true);
  {
    // On Free: the list's own words for a company with no name, and nothing that gives one away, whatever they have open or had.
    const day = NOW + 4 * DAY;
    const iso = (d: number) => new Date(day + d * DAY).toISOString();
    const bill = (rec: object | null) => t.tableInternals.mutate((d) => void (((d as Any).billing ??= { members: {}, events: [], payments: [], ended: [] }).members.m_ana = rec ?? {}));
    const add = (company: string, on = day, page = "profile") => db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) VALUES ($1::date, $2, $3, 'ana-asks', 'Finance', $4) ON CONFLICT DO NOTHING", [C.dayOf(on), company, key, page]);
    const again = () => db.query("DELETE FROM visitor_told WHERE member = 'm_ana' AND day = $1::date", [C.dayOf(day)]);
    const sends = async (at = day) => { const from = slack.length; const n = await Tick.visitorsTick(at); await settled(); const got = slack.slice(from); return { n, got, texts: got.map((x) => x.text) }; };
    const pro = { proUntil: iso(200), paidSince: iso(-20), interval: "month", tier: "pro" };
    // A name, a website, a logo, the id that opens it, the note's link, or a person.
    const ids = ["c_fern", "c_freight1", "c_law2", "c_lark"].map((x) => t.tableInternals.pubId(x));
    const bare = (x: { raw: string }) => !/fernhill|zebrano|larkspur|birchwell|nowhere|\.example(?!\.com)|api\/logo|image_url|write=1|Ben Books|Someone at/i.test(x.raw) && !ids.some((id) => x.raw.includes(id)) && buttons(x.raw).join() === "See who looked*" && (x.raw.match(/look=[^"&]*/g) ?? []).every((l) => l === "look=1");
    await bill(null);
    const rung = (await bellOf("m_ana")).length;
    await visit(A(1), "ana-asks", day);
    for (const c of ["zebrano-freight1.example", "zebrano-law2.example", "nowhere.example"]) await add(c);
    const f = await sends();
    check("on Free each company that looked is a Slack post with no name, one they have open among them, and the bell rings", f.n === 4 && f.got.length === 4 && f.got.every(bare) && (await bellOf("m_ana")).length === rung + 1, f.got.map((x) => x.raw));
    check("...it says the kind, the size, the state, where it looked and the day, as the list does", f.texts.some((x) => x === "A freight company read your profile. 200 to 500 people \u00b7 Texas \u00b7 Your Revenue Nomad profile \u00b7 Today") && f.texts.some((x) => x.startsWith("A software company")), f.texts);
    check("...of a kind with fewer than 5 companies, or one not on file, only that a company looked", f.texts.filter((x) => x === "A company read your profile. Your Revenue Nomad profile \u00b7 Today").length === 2 && !/legal|law/i.test(JSON.stringify(f.got)), f.texts);
    check("...once a company a day on Free too", (await sends(day + 60_000)).n === 0);
    const offed = await looking("m_ana", { slack: false });
    await again();
    const hush = await sends();
    const onAgain = await looking("m_ana", { slack: true });
    check("...off in Notifications, and on again there without Pro", !offed.slack && hush.n === 0 && onAgain.slack, [offed, hush.texts, onAgain]);
    // Five builders in two states: Texas alone has 2 of them, so it isn't said.
    await db.query("DELETE FROM visitor_days WHERE company LIKE 'zebrano-%' OR company = 'nowhere.example'");
    await add("zebrano-build2.example");
    await again();
    const b5 = await sends();
    check("...where kind, size and state fit fewer than 5 companies the state goes", b5.got.every(bare) && b5.texts.includes("A construction company read your profile. 50 to 200 people \u00b7 Your Revenue Nomad profile \u00b7 Today") && !/Texas|Ohio/.test(JSON.stringify(b5.got)), b5.texts);
    await db.query("DELETE FROM visitor_days WHERE company LIKE 'zebrano-%'");
    await add("zebrano-freight1.example");
    await bill(pro);
    await again();
    const p = await sends();
    check("on Pro the posts are as they were: the name, its logo and the note", p.n === 2 && p.texts.some((x) => /^Someone at Fernhill Data /.test(x)) && p.texts.some((x) => /^Someone at Freight Zebrano A /.test(x)) && p.got.every((x) => buttons(x.raw)[0] === "Write a note*"), p.texts);
    await bill({ ...pro, proUntil: iso(-0.01) });
    await again();
    const down = await sends();
    check("after a move to Free nobody is named, the ones Pro had named among them", down.n === 2 && down.got.every(bare), down.got.map((x) => x.raw));
    await bill({ trialStartedAt: iso(-13), trialEndsAt: iso(0.5) });
    await again();
    const trial = await sends();
    await bill({ trialStartedAt: iso(-14), trialEndsAt: iso(-0.01) });
    await again();
    const ended = await sends();
    check("the trial names them, and the moment it ends it names nobody", trial.texts.every((x) => x.startsWith("Someone at ")) && trial.n === 2 && ended.n === 2 && ended.got.every(bare), [trial.texts, ended.texts]);
    await bill(pro);
    await again();
    atSlack = () => bill(null);
    const mid = await sends();
    check("a plan that ends between two posts: the second one names nobody", mid.n === 2 && /^Someone at /.test(mid.texts[0]) && bare(mid.got[1]), mid.texts);
    // Pro, with the month's names used up. Fernhill is theirs whatever the plan.
    await bill(pro);
    const month = C.monthOf(day);
    const kept = (await db.query("SELECT company, month::text AS month, last::text AS last FROM visitor_names WHERE member = 'm_ana'")).rows;
    await db.query("DELETE FROM visitor_names WHERE member = 'm_ana'");
    await db.query("INSERT INTO visitor_names (member, company, month, last) SELECT 'm_ana', 'used' || i || '.example', $1::date, $2::date FROM generate_series(1, 75) AS i", [month, C.dayOf(day)]);
    await again();
    const past = await sends();
    check("on Pro past the month's 75, the described words, and one they have open keeps its name", past.n === 2 && past.got.filter(bare).length === 1 && past.texts.some((x) => /^Someone at Fernhill Data /.test(x)) && past.texts.some((x) => x.startsWith("A freight company read your profile.")), past.texts);
    await db.query("DELETE FROM visitor_names WHERE member = 'm_ana'");
    for (const k of kept) await db.query("INSERT INTO visitor_names (member, company, month, last) VALUES ('m_ana', $1, $2::date, $3::date)", [k.company, k.month, k.last]);
    await db.query("DELETE FROM visitor_days WHERE company LIKE 'zebrano-%'");
    const errors: string[] = [];
    for (const k of ["follows", "known"]) await t.perform("tok-m_ana", { type: "alerts.fixed", key: k, slack: true } as never).catch((e) => errors.push(e.message));
    await bill(null);
    for (const k of ["follows", "known"]) await t.perform("tok-m_ana", { type: "alerts.fixed", key: k, slack: true } as never).catch((e) => errors.push(e.message));
    check("the other alerts stay Pro's in Slack", errors.join("|") === Array(2).fill("Slack for this alert is part of Pro.").join("|") && !t.alertKindOpen(await t.loadState(), "m_ana", "message") && !t.alertKindOpen(await t.loadState(), "m_ana", "seat"), errors);
    await t.tableInternals.mutate((d) => void ((d as Any).billing = undefined));
  }
  await plans(false);
  const crowded = NOW + 5 * DAY;
  await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) SELECT $1::date, 'crowd' || i || '.example', $2, 'ana-asks', 'Finance', 'profile' FROM generate_series(1, $3::int) AS i", [C.dayOf(crowded), key, Tick.LOOK_ALERTS_DAILY + 1]);
  const many = [await Tick.visitorsTick(crowded), await Tick.visitorsTick(crowded + 60_000)];
  await settled();
  check("a day of many companies is 10 Slack posts at most", Tick.LOOK_ALERTS_DAILY === 10 && many.join() === "10,0", many);
  for (const x of ["visitor_days", "visitor_shown"]) await db.query(`DELETE FROM ${x} WHERE company LIKE 'crowd%'`);
  // A Monday to come, at 11:00 UTC: past every day used above.
  const monday = (() => { const d = new Date(NOW + 10 * DAY); d.setUTCHours(11, 0, 0, 0); while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1); return d.getTime(); })();
  for (const who of ["ana-asks", "ben-books"]) await visit(A(1), who, monday - DAY);
  await visit(A(7), "ana-asks", monday - DAY);
  await looking("m_ben", { email: false });
  await Tick.visitorsTick(monday);
  const weekly = async (id: string) => (((await t.loadState()) as Any).alertWatch?.members?.[id]?.weekly ?? []).filter((x: Any) => x.alert === "looking");
  const wk = await weekly("m_ana");
  check("Mondays: one line in the week's email, with how many and never which, and none for a member who turned email off", wk.length === 1 && wk[0].line === "1 company looked at you in the last 7 days" && wk[0].email && (await weekly("m_ben")).length === 0, [wk, await weekly("m_ben")]);
  await afterWatch(monday + 2.2 * 3_600_000);
  await settled();
  const mail = mails.find((x) => /ana@/.test(JSON.stringify(x.to)));
  check("the email carries it, names no company, and turns off in one tap", !!mail && /1 company looked at you in the last 7 days/.test(mail.text + mail.html) && !/fernhill|juniper/i.test(JSON.stringify(mail)) && !mails.some((x) => /ben@/.test(JSON.stringify(x.to))), mails.map((x) => [x.to, x.subject, x.text]));
  const off1 = /unsubscribe\?[^"\s<>)]*a=looking[^"\s<>)]*/.exec(`${mail?.text} ${mail?.html}`)?.[0].replace(/&amp;/g, "&");
  const q = new URLSearchParams(off1?.split("?")[1] ?? "");
  const offNames = await alertOffByLink(q.get("m"), q.get("a"), q.get("s"));
  // Ana's looks were told in the bell, in Slack and by email.
  await t.tableInternals.mutate((d) => void (((d as Any).alertLog.m_ana as Any[]).push({ at: ago(0), alert: "digest", kind: "digest", channel: "email", count: 2 })));
  const logOf = (x: unknown) => ((x as Any).alertLog ?? {}) as Record<string, Any[]>;
  const toldIn = [...new Set(Object.values(logOf(await t.loadState())).flat().filter((x) => x.alert === "looking").map((x) => x.channel))].sort().join();
  const download = await t.exportState();
  check("the admin's download never says who was told that a company looked, or when; the rest of the alert log stays", toldIn === "bell,email,slack" && !Object.values(logOf(download)).flat().some((x) => x.alert === "looking") && logOf(download).m_ana?.length === 1 && !("m_ben" in logOf(download)), [toldIn, logOf(download)]);
  check("that tap turns the same switch off", offNames?.join() === "A company looked at you" && ((await t.loadState()) as Any).alertPrefs.m_ana.looking.on === false, [off1, offNames]);
  await looking("m_ana", { on: true });
  await looking("m_ben", { email: true });
  await backToToday();

  /* Wrong company */
  const never1 = await mine("m_ana", { op: "wrong", website: "never.example" });
  const guess = await mine("m_ana", { op: "wrong", website: "larkspur.example" });
  check("Wrong company is only for one that was shown", never1.status === 400);
  check("a guess at a locked company's website gets the same answer as any other, and is no vote", (await mine("m_ana")).j.mine.some((r: Any) => r.locked) && guess.status === never1.status && JSON.stringify(guess.j) === JSON.stringify(never1.j) && (await rows("SELECT 1 FROM visitor_wrong")).length === 0, [guess, never1]);
  const w = await mine("m_ana", { op: "wrong", website: "fernhill.example" });
  check("Wrong company hides it for that member, and for them alone", w.status === 200 && !by(w.j, "Fernhill Data") && !names(w.j.others).includes("Fernhill") && !!by((await mine("m_ben")).j, "Fernhill Data") && names((await mine("m_gus")).j.others).includes("Fernhill"));
  // What was hidden, and the way back: theirs alone, and never a name they may no longer see.
  const refOf = (v: Any, website: string | null) => v.hidden.find((h: Any) => h.website === website)?.ref ?? null;
  const again = async (id: string, website: string) => mine(id, { op: "right", ref: refOf((await mine(id)).j, website) });
  const ref = refOf(w.j, "fernhill.example");
  check("what a member hid is listed for them alone, with a way to show it again that nobody else can use", w.j.hidden.length === 1 && w.j.hidden[0].name === "Fernhill Data" && /^h_[\w-]{12}$/.test(ref) && (await mine("m_ben")).j.hidden.length === 0 && (await mine("m_ben", { op: "right", ref })).status === 400 && (await mine("m_ana", { op: "right", ref: "h_madeupmadeup" })).status === 400 && (await mine("m_ana", { op: "right", website: "fernhill.example" })).status === 400 && (await mine("m_ana")).j.hidden.length === 1, w.j.hidden);
  // One Merlin has no record of, which nobody on Free may see by name.
  const named2 = (await mine("m_ana", { op: "wrong", website: "birchwellsoftware.example" })).j;
  await plans(true);
  const free2 = (await mine("m_ana")).j;
  const hidden2 = free2.hidden.map((h: Any) => [h.locked, h.name, h.website].join());
  const back2 = await mine("m_ana", { op: "right", ref: refOf(free2, null) });
  await plans(false);
  check("one that is locked for them now is listed without its name or website, and still comes back", names(named2.hidden) === "Fernhill Data,birchwellsoftware.example" && hidden2.join(" ") === "false,Fernhill Data,fernhill.example true,," && back2.status === 200 && back2.j.hidden.length === 1 && names((await mine("m_ana")).j.mine).includes("birchwellsoftware.example"), [names(named2.hidden), hidden2]);
  await mine("m_ana", { op: "wrong", website: "fernhill.example" });
  check("one member is one vote, however often they tap", !(await S.settledWrong()).has("fernhill.example") && Number((await rows("SELECT count(*) AS n FROM visitor_wrong"))[0].n) === 1);
  const benHid = (await mine("m_ben", { op: "wrong", website: "fernhill.example" })).j;
  const refs = [refOf((await mine("m_ana")).j, "fernhill.example"), refOf(benHid, "fernhill.example")];
  check("two members who hid the same company hold a different key to it, so nobody can compare", !!refs[0] && !!refs[1] && refs[0] !== refs[1], refs);
  const n1 = askedOf(A(1));
  const unknown0 = await count("ruled:unknown");
  await visit(A(1), "gus-gains");
  check("two votes settle it for everyone, and a new visit is not kept", S.VOTES_SETTLE === 2 && !by((await mine("m_cat")).j, "Fernhill Data") && !names((await mine("m_gus")).j.others).includes("Fernhill") && (await count("ruled:unknown")) === unknown0 + 1 && (await rows("SELECT 1 FROM visitor_days WHERE company = 'fernhill.example' AND slug = 'gus-gains'")).length === 0);
  check("Undo brings a company back, for everyone but the other who said so", !!by((await again("m_ben", "fernhill.example")).j, "Fernhill Data") && !!by((await mine("m_cat")).j, "Fernhill Data") && !by((await mine("m_ana")).j, "Fernhill Data") && !!by((await again("m_ana", "fernhill.example")).j, "Fernhill Data"));
  await visit(A(1), "gus-gains");
  await S.flushVisitors();
  check("and the answer with it: that address is not asked about again", askedOf(A(1)) === n1 && (await rows("SELECT 1 FROM visitor_days WHERE company = 'fernhill.example' AND slug = 'gus-gains'")).length === 1);
  await visit(A(1), "olive-owner");
  await S.flushVisitors();
  await mine("m_own");
  const ownTap = (await mine("m_own", { op: "wrong", website: "fernhill.example" })).j;
  check("one member's tap alone hides a company from nobody else, the owner's tap on their own page included", !by(ownTap, "Fernhill Data") && !!by((await mine("m_cat")).j, "Fernhill Data") && names((await mine("m_gus")).j.others).includes("Fernhill") && (await rows("SELECT owner FROM visitor_named WHERE company = 'fernhill.example'"))[0].owner === null);
  await again("m_own", "fernhill.example");
  await S.markCompany("fernhill.example", "wrong");
  const alone = by((await mine("m_cat")).j, "Fernhill Data");
  await S.markCompany("fernhill.example", null);
  check("the owner's word on the admin page settles it for everyone, and can be taken back", !alone && !!by((await mine("m_cat")).j, "Fernhill Data"));
  for (const id of ["m_ana", "m_ben"]) await mine(id, { op: "wrong", website: "fernhill.example" });
  await S.markCompany("fernhill.example", "right");
  check("the owner's Right stands over two votes", !!by((await mine("m_cat")).j, "Fernhill Data") && !by((await mine("m_ana")).j, "Fernhill Data"));
  await S.markCompany("fernhill.example", null);
  await again("m_ben", "fernhill.example");

  /* the scorecard */
  await S.flushVisitors();
  const score = await S.visitorScore(30, NOW);
  const today = score.days.find((d) => d.day === T0)!;
  const all = (k: "visits" | "named" | "companies" | "later") => score.days.reduce((n, d) => n + d[k], 0);
  check("the scorecard counts different companies, not views or days", score.companies > 2 && score.companies <= all("companies") && all("companies") < all("named"), [score.companies, all("companies"), all("named")]);
  check("and wrong ones, why a visit named nobody, those not on Merlin or never asked about, and credits", today.taps === 1 && today.unconfirmed === 1 && today.ruled.california === 1 && today.ruled.peer === 1 && today.ruled.guest === 1 && today.unlinked === 1 && today.credits >= 25 + today.networks && (today.credits - today.networks) % 5 === 0 && all("later") >= 1, today);
  const marked = await adm("m_own", { website: "birchwellsoftware.example", mark: "right" });
  const seen = marked.j.names?.map((x: Any) => `${x.name ?? x.website} ${x.how} ${x.owner}`);
  check("the owner sees the names, how each was found, and says Right or Wrong", marked.status === 200 && seen.includes("Fernhill Data network null") && seen.includes("birchwellsoftware.example sources right") && marked.j.marks.right === 1 && marked.j.marks.wrong === 0, [seen, marked.j.marks]);
  const flip = (await adm("m_own", { website: "birchwellsoftware.example", mark: "wrong" })).j;
  const none0 = (await adm("m_own", { website: "birchwellsoftware.example", mark: null })).j;
  check("a mark changed or taken back is counted once", flip.marks.right === 0 && flip.marks.wrong === 1 && none0.marks.right === 0 && none0.marks.wrong === 0, [flip.marks, none0.marks]);
  const second = await adm("m_adm");
  check("another admin gets counts and the site's line, with no company, no member and no say", second.status === 200 && second.j.days.length > 0 && second.j.line.includes('s.setAttribute("data-profiles","/operators/")') && second.j.plain.includes('data-profiles="/operators/"') && !("names" in second.j) && !/fernhill|larkspur|birchwell|m_ana/.test(JSON.stringify(second.j)) && (await adm("m_adm", { website: "fernhill.example", mark: "wrong" })).status === 403 && (await adm("m_ana")).status === 403 && (await adm("m_own", undefined, "; rn_as_member=1")).status === 403, second);
  check("not even the owner sees whose page a company read", !/m_ana|ana-asks|Ana Asks|ben-books/.test(JSON.stringify(none0)));
  said.length = 0;
  await S.sayVisitorDay(NOW + DAY);
  await S.sayVisitorDay(NOW + DAY);
  check("and the day is said in one log line, once, naming no company and no member", said.length === 1 && /^visitors day=\S+ visits=\d+ companies=\d+ named=\d+ unconfirmed=1 later=\d+ unlinked=1 taps=1 /.test(said[0]) && !/example|m_/.test(said[0]), said);
  // One company, twice in a day and once the next.
  const tally = async (ms = NOW) => (await S.flushVisitors(), S.visitorScore(30, ms));
  const dayOne = (x: S.VisitorScore, ms = NOW) => ((d) => [d?.companies ?? 0, d?.named ?? 0])(x.days.find((d) => d.day === C.dayOf(ms)));
  nets.set(A(71), net("AS64571 Alder Works LLC"));
  nets.set(A(72), net("AS64572 Alder Works LLC"));
  const t0 = await tally();
  await visit(A(71), "ben-books");
  await visit(A(72), "cat-counts");
  const t1 = await tally();
  await visit(A(71), "ben-books", NOW + DAY);
  const t2 = await tally(NOW + DAY);
  const more = (a: number[], b: number[]) => a.map((x, i) => x - b[i]).join();
  check("a company is counted once a day however many came, and once in all", t1.companies === t0.companies + 1 && more(dayOne(t1), dayOne(t0)) === "1,2" && t2.companies === t1.companies && dayOne(t2, NOW + DAY).join() === "1,1", [t0.companies, t1.companies, t2.companies, dayOne(t0), dayOne(t1), dayOne(t2, NOW + DAY)]);
  await db.query("DELETE FROM visitor_days WHERE company = 'alderworks.example'");
  const t3 = await tally();
  check("a member who leaves with their days takes no company from the count", t3.companies === t1.companies && dayOne(t3).join() === dayOne(t1).join(), [t1.companies, t3.companies]);
  await S.markCompany("alderworks.example", "wrong");
  const t4 = await tally();
  await S.markCompany("alderworks.example", null);
  const t5 = await tally();
  await db.query("INSERT INTO visitor_wrong (member, company, day) SELECT m, 'alderworks.example', $1::date FROM unnest(ARRAY['m_ben', 'm_cat']) AS t(m)", [T0]);
  const t6 = await tally();
  await db.query("DELETE FROM visitor_wrong WHERE company = 'alderworks.example'");
  check("a wrong name is no company in the count: the owner's word, or two members'", t4.companies === t0.companies && t5.companies === t1.companies && t6.companies === t0.companies, [t4.companies, t5.companies, t6.companies]);
  await db.query("DELETE FROM visitor_named WHERE company = 'alderworks.example'");
  await db.query("DELETE FROM visitor_counts WHERE day > $1::date", [T0]);
  const entry = (companyId: string, day: number) => ({ entries: [{ id: `d_${companyId}`, companyId, stage: "reach", channel: "email", to: {}, source: "you", dates: { reach: ago(day) }, via: {}, due: null, follow: 0 }], intros: [] });
  await t.tableInternals.mutate((d) => void ((d as Any).pipeline = { ...(d as Any).pipeline, m_ben: entry("c_past", 0), m_cat: entry("c_past", 9) }));
  await S.noteActed(NOW + 60_000);
  check("acted on: a company added to the pipeline after it was shown, never one that was there before, and never which", (await rows("SELECT member FROM visitor_acted")).map((r) => r.member).join() === "m_ben" && (await S.visitorScore(30, NOW)).trial.acted === 1 && S.TRIAL_DAYS === 90, await rows("SELECT * FROM visitor_acted"));

  /* Off */
  const benAt = async () => (await rows("SELECT count(*)::int AS n FROM visitor_days WHERE slug = 'ben-books' AND company = 'birchwellsoftware.example'"))[0].n;
  await visit(A(2), "ben-books");
  const offNow = await mine("m_ben", { op: "place", id: "profile", on: false });
  await visit(A(2), "ben-books");
  await S.flushVisitors();
  // Fernhill was at Ana, Ben, Cat and Eve: a list made without Ben leaves 3 for Gus, and 2 for Eve.
  await remake();
  check("Off stops at once, a visit on its way included, and no longer counts for others", offNow.j.places[0].status === "off" && (await benAt()) === 0 && !names((await mine("m_eve")).j.others).includes("Fernhill") && names((await mine("m_gus")).j.others).includes("Fernhill"));
  await S.syncProfiles();
  check("the list of profiles made again leaves Off off", (await mine("m_ben")).j.places[0].status === "off");
  await mine("m_ben", { op: "place", id: "profile", on: true });
  await S.flushVisitors();
  check("on again, a visit from before Off is still not written", (await benAt()) === 0);
  await visit(A(2), "eve-evens");
  for (const on of [false, true]) await mine("m_eve", { op: "place", id: "profile", on });
  await S.flushVisitors();
  check("nor is one that waited when a place went off and on again at once", (await rows("SELECT 1 FROM visitor_days WHERE slug = 'eve-evens' AND company = 'birchwellsoftware.example'")).length === 0);
  await remake();
  check("and On counts for others from that day on: the days before it stay out", !names((await mine("m_eve")).j.others).includes("Fernhill"));
  await db.query("UPDATE visitor_pages SET since = '2000-01-01'");
  await remake();

  /* their own website */
  check("a member's own website waits for its own switch", (await mine("m_ana", { op: "site", website: "anaasks.example" })).status === 400 && !(await mine("m_ana")).j.sites);
  process.env.RN_VISITORS_SITES = "1";
  const s1 = await mine("m_ana", { op: "site", website: "https://www.AnaAsks.example/home" });
  const placeA = s1.j.places.find((p: Any) => p.kind === "website");
  check("on, any form of the website is taken, once, with its line to paste", placeA?.website === "anaasks.example" && placeA.status === "waiting" && placeA.line === siteLine("https://merlin.example.com", placeA.id) && placeA.plain === plainLine("https://merlin.example.com", placeA.id) && (await mine("m_ana", { op: "site", website: "anaasks.example" })).j.places.length === 2);
  check("Revenue Nomad's site is no member's own, and the limit of 3 is said", (await mine("m_ana", { op: "site", website: "revenuenomad.com" })).status === 400 && (await mine("m_ana", { op: "site", website: "two.example" })).status === 200 && (await mine("m_ana", { op: "site", website: "three.example" })).status === 200 && (await mine("m_ana", { op: "site", website: "four.example" })).j.error === `You can add up to ${C.SITES_MAX} websites.`);
  // Typed wrong: the line on the right website is refused, until the website is put right. The same place, the same key.
  const three = (await mine("m_ana")).j.places.find((p: Any) => p.website === "three.example");
  const fromRight = () => hit({ k: three.id, t: "home", z: "Europe/London" }, { origin: "https://thirty.example" });
  const refused = await fromRight();
  const otherId = (await mine("m_ben", { op: "site", website: "mine.example", id: three.id })).status;
  const righted = (await mine("m_ana", { op: "site", website: "thirty.example", id: three.id })).j;
  const passed = await fromRight();
  for (let i = 0; i < 100 && !(await rows("SELECT heard FROM visitor_sites WHERE key = $1", [three.id]))[0].heard; i++) await new Promise((r) => setTimeout(r, 20));
  const late = await mine("m_ana", { op: "site", website: "forty.example", id: three.id });
  const sitesOf = (v: Any) => (v.places ?? []).filter((p: Any) => p.kind === "website").map((p: Any) => p.website).sort().join();
  check("a website typed wrong can be put right by its own member, in the same place, until it was heard from", refused === 403 && passed === 204 && otherId === 400 && late.status === 400 && late.j.error === "Merlin already hears from that website." && sitesOf(righted) === "anaasks.example,thirty.example,two.example" && sitesOf((await mine("m_ana")).j) === "anaasks.example,thirty.example,two.example", [refused, passed, otherId, late, sitesOf(righted)]);
  const twoId = righted.places?.find((p: Any) => p.website === "two.example")?.id ?? "none";
  check("put right to one they have already, there is one of it", sitesOf((await mine("m_ana", { op: "site", website: "anaasks.example", id: twoId })).j) === "anaasks.example,thirty.example");
  check("nobody turns another member's website off", (await mine("m_ben", { op: "place", id: placeA.id, on: false })).status === 400);
  const own1 = (await S.siteByKey(placeA.id))!;
  const at = async (a: string, page: C.PageKind, ms: number) => S.noteVisit(own1, { key: own1.key, slug: "", page, zone: EASTERN }, a, ms);
  for (const [d, page] of [[4, "home"], [2, "about"], [0, "pricing"]] as const) await at(A(6), page, NOW - d * DAY);
  await S.flushVisitors();
  const an = (await mine("m_ana")).j.mine.find((r: Any) => r.locked);
  check("the website and the profile of one member are one trail", an.dayCount === 3 && an.back === true && an.days[0].pages.slice().sort().join() === "pricing,profile", an);
  nets.set(A(11), net("AS64518 Foxglove Energy Group LLC"));
  firms.set(A(11), { sites: ["foxgloveenergy.example"], credits: 5 });
  await at(A(11), "home", NOW);
  await at(A(11), "home", Y);
  for (const who of ["ben-books", "cat-counts"]) await visit(A(11), who, Y);
  await S.flushVisitors();
  await remake();
  const young = names((await mine("m_gus")).j.others);
  await db.query("UPDATE visitor_sites SET since = since - 8 WHERE key = $1", [own1.key]);
  await S.syncProfiles();
  await remake();
  check("a new website counts for its owner at once and for others only after a week", (await mine("m_ana")).j.mine.some((r: Any) => r.website === "foxgloveenergy.example") && !young.includes("foxglove") && names((await mine("m_gus")).j.others).includes("foxglove"), [young, names((await mine("m_gus")).j.others)]);

  /* gone */
  const { closeAccount } = await import("../lib/account");
  const ofAna = () => rows("SELECT 'days' AS at FROM visitor_days WHERE key = $1 OR slug = 'ana-asks' UNION ALL SELECT 'site' FROM visitor_sites WHERE member = 'm_ana' UNION ALL SELECT 'page' FROM visitor_pages WHERE member = 'm_ana' UNION ALL SELECT 'wrong' FROM visitor_wrong WHERE member = 'm_ana' UNION ALL SELECT 'told' FROM visitor_told WHERE member = 'm_ana' UNION ALL SELECT 'shown' FROM visitor_shown WHERE member = 'm_ana'", [own1.key]);
  const had = new Set((await ofAna()).map((r) => r.at));
  await closeAccount("tok-m_ana");
  check("closing an account takes its profile's days, its websites and all it was told, at once", had.size === 6 && (await ofAna()).length === 0, [[...had], await ofAna()]);
  await S.syncProfiles();
  check("and its profile is not looked at again", (await rows("SELECT 1 FROM visitor_pages WHERE slug = 'ana-asks'")).length === 0);
  await t.tableInternals.mutate((d) => void delete (d as Any).rnlink.m_cat);
  await S.syncProfiles();
  check("a profile no longer linked takes its days with it", (await rows("SELECT 1 FROM visitor_days WHERE slug = 'cat-counts' UNION ALL SELECT 1 FROM visitor_pages WHERE slug = 'cat-counts'")).length === 0);
  await S.markCompany("larkspur.example", "wrong");
  await S.markCompany("fernhill.example", "right");
  const marks0 = (await S.visitorScore(30, NOW)).marks;
  for (const [name, d] of [["old.example", 60], ["kept.example", 59]] as const) {
    await db.query("INSERT INTO visitor_days SELECT $1::date, $2, key, slug, fn, page FROM visitor_days WHERE slug = 'ben-books' LIMIT 1", [back(d), name]);
    await db.query("INSERT INTO visitor_named (company, how, first, last) VALUES ($2, 'network', $1::date, $1::date)", [back(d), name]);
  }
  await db.query("UPDATE visitor_named SET first = $1::date, last = $1::date WHERE company IN ('larkspur.example', 'fernhill.example')", [back(60)]);
  await db.query("INSERT INTO visitor_sites (key, kind, member, host, since) VALUES ('v_gone', 'website', 'm_nobody', 'gone.example', current_date)");
  delete process.env.RN_VISITORS;
  await S.sweepVisitors(NOW, -Infinity); // whenever it last ran
  const left60 = async (table: string) => (await rows(`SELECT DISTINCT company FROM ${table} WHERE company IN ('old.example', 'kept.example', 'larkspur.example', 'fernhill.example') ORDER BY 1`)).map((r) => r.company).join();
  check("with the switch off again, what is past 60 days or belongs to nobody still goes", (await left60("visitor_days")).includes("kept.example") && !(await left60("visitor_days")).includes("old.example") && (await rows("SELECT 1 FROM visitor_sites WHERE key = 'v_gone'")).length === 0);
  check("every name goes after 60 days, one the owner marked too", (await left60("visitor_named")) === "kept.example", await left60("visitor_named"));
  check("and the page, the line and the visits answer 404", (await mine("m_ben")).status === 404 && (await hit(H("ben-books"))) === 404);
  process.env.RN_VISITORS = "1";
  // The owner's word outlives the name, by a fingerprint that says nothing of it.
  const marksGone = (await S.visitorScore(30, NOW)).marks;
  check("the owner's Right and Wrong still count once the names are gone", marks0.right === 1 && marks0.wrong === 1 && JSON.stringify(marksGone) === JSON.stringify(marks0), [marks0, marksGone]);
  const prints = JSON.stringify(await rows("SELECT * FROM visitor_marks"));
  nets.set(A(73), net("AS64573 Larkspur Learning"));
  const unknown1 = await count("ruled:unknown");
  const daysOf = async (company: string) => (await rows("SELECT count(*)::int AS n FROM visitor_days WHERE company = $1", [company]))[0].n;
  await db.query("DELETE FROM visitor_days WHERE company = 'fernhill.example'");
  const larkDays = await daysOf("larkspur.example");
  await visit(A(73), "ben-books");
  await visit(A(1), "ben-books");
  await S.flushVisitors();
  const again1 = (await S.namedCompanies()).filter((x) => /larkspur|fernhill/.test(x.website)).map((x) => `${x.website} ${x.owner}`).sort().join();
  check("a name that comes back is wrong or right as before, on the owner's list to be changed, and counted once", !/larkspur|fernhill|example/i.test(prints) && again1 === "fernhill.example right,larkspur.example wrong" && (await count("ruled:unknown")) === unknown1 + 1 && (await daysOf("larkspur.example")) === larkDays && (await daysOf("fernhill.example")) === 1 && marks0.right === 1 && marks0.wrong === 1 && JSON.stringify((await S.visitorScore(30, NOW)).marks) === JSON.stringify(marks0), [again1, marks0, prints, larkDays, await daysOf("larkspur.example"), await daysOf("fernhill.example")]);
  await S.markCompany("larkspur.example", null);
  check("and can still be taken back", (await S.visitorScore(30, NOW)).marks.wrong === 0 && !(await S.settledWrong()).has("larkspur.example") && (await rows("SELECT 1 FROM visitor_marks")).length === 1);
  /* what the reviewers found */
  {
    const pageOf = async (slug: string) => (await rows("SELECT live, (SELECT count(*)::int FROM visitor_days d WHERE d.slug = p.slug) AS days FROM visitor_pages p WHERE slug = $1", [slug])).map((x) => `${x.live} ${x.days}`).join();
    // Off, then the account is closed and comes back.
    const { adminRestore } = await import("../lib/account");
    await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) SELECT $1::date, 'fernhill.example', $2, s, 'Finance', 'profile' FROM unnest(ARRAY['filler-6', 'filler-7']) AS s ON CONFLICT DO NOTHING", [T0, key]);
    await mine("m_f6", { op: "place", id: "profile", on: false });
    for (const id of ["m_f6", "m_f7"]) await closeAccount(`tok-${id}`);
    await S.sweepVisitors(NOW, -Infinity);
    const closed = [await pageOf("filler-6"), await pageOf("filler-7")];
    for (const id of ["m_f6", "m_f7"]) await adminRestore("tok-m_own", t.tableInternals.pubId(id));
    await S.syncProfiles();
    check("a profile that was off is still off when a closed account comes back, and one that was on is on; the days of both are gone", closed.join() === "false 0," && (await pageOf("filler-6")) === "false 0" && (await pageOf("filler-7")) === "true 0", [closed, await pageOf("filler-6"), await pageOf("filler-7")]);
    await t.tableInternals.mutate((d) => void (((d as Any).closures ??= {}).m_f6 = { at: ago(31), purgeAt: ago(1), by: "member", purgedAt: ago(1) }));
    await S.sweepVisitors(NOW, -Infinity);
    check("once the account can't come back, that row goes too", (await pageOf("filler-6")) === "");

    // A new place.
    const benNow = async () => (await mine("m_ben")).j.places[0].settled;
    await db.query("UPDATE visitor_pages SET since = $1::date WHERE slug = 'ben-books'", [T0]);
    await db.query("DELETE FROM visitor_days WHERE slug = 'ben-books'");
    const newer = await benNow();
    await db.query("UPDATE visitor_pages SET since = $1::date WHERE slug = 'ben-books'", [back(7)]);
    check("a place counts as settled after a week, and a profile starts on the day it was linked", newer === false && (await benNow()) === true && (await rows("SELECT since::text AS d FROM visitor_pages WHERE slug = 'filler-7'"))[0].d === C.dayOf(Date.now()));

    // Websites of their own.
    const sitesOf = (v: Any) => (v.places ?? []).filter((p: Any) => p.kind === "website");
    check("a mail provider is nobody's own website", (await Promise.all(["gmail.com", "https://outlook.com", "yahoo.com"].map((w) => mine("m_f3", { op: "site", website: w })))).every((x) => x.status === 400));
    // A company's website: asked about, and refused when the company is the member's client or in their pipeline.
    {
      const add = async (who: string, website: string, more: object = {}) => { const r = await mine(who, { op: "site", website, ...more }); return r.status === 200 ? "ok" : r.status === 409 ? `asked ${r.j.firm}: ${r.j.error}` : r.j.error; };
      const ASKED = "asked Fernhill Data: Is Fernhill Data your own firm?";
      const profile = (id: string, x: object) => t.tableInternals.mutate((d) => void Object.assign((d as Any).profiles[id], x));
      const drop = async (who: string) => { for (const p of sitesOf((await mine(who)).j)) await mine(who, { op: "unsite", id: p.id }); };
      const no = [await add("m_f3", "fernhill.example"), await add("m_f3", "https://www.Fernhill.example/about"), await add("m_f3", "jobs.fernhill.example")];
      const typed = sitesOf((await mine("m_f3", { op: "site", website: "ownmade.example" })).j)[0];
      const swapped = await add("m_f3", "fernhill.example", { id: typed.id });
      check("a website of a company on file is asked about by the company's name, in any form, a page inside it and a change to it too, and nothing is added before the answer", [...no, swapped].every((x) => x === ASKED) && sitesOf((await mine("m_f3")).j).map((p: Any) => p.website).join() === "ownmade.example", [no, swapped]);
      const titled: string[] = [];
      for (const title of ["CEO, Fernhill Data", "Fernhill Data, Founder", "Partner at Fernhill Data", "EA to the founder, Fernhill Data", "Founder & CEO, Fernhill Data, Inc."]) (await profile("m_f3", { title }), titled.push(await add("m_f3", "fernhill.example")));
      check("no title answers for them: each is asked the same", titled.every((x) => x === ASKED), titled);
      await profile("m_f3", { title: undefined });
      const agreed = [await add("m_f3", "fernhill.example", { id: typed.id, mine: true }), await add("m_f4", "fernhill.example", { mine: true })];
      const said = await rows("SELECT member, own::text AS own FROM visitor_sites WHERE host = 'fernhill.example' ORDER BY member");
      check("yes, it is mine: it works for each who says so, and the day they did is kept with it", agreed.join() === "ok,ok" && said.map((x) => `${x.member} ${x.own}`).join() === `m_f3 ${C.dayOf(Date.now())},m_f4 ${C.dayOf(Date.now())}` && (await add("m_f3", "fernhill.example")) === "ok" && sitesOf((await mine("m_f3")).j).every((p: Any) => !p.company && p.on), [agreed, said]);
      await add("m_f3", "plainmade.example", { mine: true });
      check("a yes nobody asked for is not kept", (await rows("SELECT own FROM visitor_sites WHERE host = 'plainmade.example'"))[0]?.own === null);
      const fern = "c_fern";
      const deal = (stage: string | null) => t.tableInternals.mutate((d) => void ((d as Any).pipeline = { ...(d as Any).pipeline, m_f3: { entries: stage ? [{ id: "p_made", companyId: fern, stage, channel: "email", to: { name: "" }, source: "you", dates: {}, via: {}, due: null, follow: 0, lastOut: T0, seen: {}, notes: [], log: [] }] : [] } }));
      const ties: string[] = [];
      for (const stage of ["reach", "proposal", "won", "lost"]) (await deal(stage), ties.push(await add("m_f3", "fernhill.example", { mine: true })));
      const held = sitesOf((await mine("m_f3")).j).find((p: Any) => p.website === "fernhill.example");
      // The same company once they have unlocked it, and locked again.
      const unlock = (on: boolean) => t.tableInternals.mutate((d) => { const u = (d as Any).unlocks; u["c_fern.identity"] = (u["c_fern.identity"] ?? []).filter((x: string) => x !== "m_f3").concat(on ? ["m_f3"] : []); });
      await deal("reach");
      const byName: string[] = [];
      for (const on of [true, false]) (await unlock(on), byName.push(await add("m_f3", "fernhill.example", { mine: true }), String(sitesOf((await mine("m_f3")).j).find((p: Any) => p.website === "fernhill.example").company)));
      check("a locked company in their pipeline is never confirmed by its name, in the answer or at its place; one they unlocked is", byName.join("|") === "Fernhill Data is your target. Add your own website.|Fernhill Data|This company is your target. Add your own website.|This company", byName);
      await deal(null);
      check("a company in their pipeline is refused whatever they answered, by what it is to them, and a website that was on stops", ties.join("|") === "This company is your target. Add your own website.|This company is your target. Add your own website.|This company is your client. Add your own website.|This company is in your pipeline. Add your own website." && held.on === false && held.tie === "in your pipeline", [ties, held]);
      const called = t.tableInternals.memberIndex(await t.loadSeed(), await t.loadState()).byId.get("m_f3")!.name;
      const seat = (type: string | null, status = "Active", end: string | null = null) => t.tableInternals.mutate((d) => {
        const x = d as Any;
        x.engagements = x.engagements.filter((e: Any) => e.id !== "e_madeseat");
        for (const k of Object.keys(x.values)) if (k.startsWith("e_madeseat.")) delete x.values[k];
        if (!type) return;
        x.engagements.push({ id: "e_madeseat", companyId: fern, fn: "Finance", by: "m_f3", at: ago(5) });
        for (const [k, v] of [["operator", called], ["type", type], ["status", status], ["start", "2024-01"], ...(end ? [["end", end]] : [])]) x.values[`e_madeseat.${k}`] = { value: v, by: "m_f3", at: ago(5), status: "live" };
      });
      const seats: string[] = [];
      for (const [type, status, end] of [["Fractional", "Active", null], ["Fractional", "Ended", "2025-02"]] as const) (await seat(type, status, end), seats.push(await add("m_f3", "fernhill.example", { mine: true })));
      const REFUSED = ["client", "past client"].map((w) => `Fernhill Data is your ${w}. Add your own website.`);
      check("so is one that is their client, now or before", seats.join("|") === REFUSED.join("|"), seats);
      // Their employer, now or before: often their own firm, so it is asked about like any other.
      for (const id of ["m_f3", "m_f4"]) await drop(id);
      const jobs: string[] = [];
      for (const [status, end] of [["Active", null], ["Ended", "2025-02"]] as const) {
        await seat("Full-time", status, end);
        jobs.push(await add("m_f3", "fernhill.example"), await add("m_f3", "fernhill.example", { mine: true }));
        const p = sitesOf((await mine("m_f3")).j)[0];
        jobs.push(`${p?.website} ${p?.on} ${p?.company ?? "-"}`);
        await drop("m_f3");
      }
      check("an employer, now or before, is asked about, never refused flat, and a yes adds the website", jobs.join("|") === [1, 2].map(() => `${ASKED}|ok|fernhill.example true -`).join("|"), jobs);
      const study = (end: string | null) => t.tableInternals.mutate((d) => void ((d as Any).evidence = { ...(d as Any).evidence, m_f3: end ? [{ id: "k_made", title: "Made-up close", companyId: fern, clientName: "Fernhill Data", clientLabel: "A data company", fn: "Finance", start: "2024-01", end, answers: { problem: "The monthly books closed twenty days late and nobody trusted them.", did: "Rebuilt the close calendar and trained the two people who run it." }, outcomes: [], status: "ready" }] : [] }));
      const both: string[] = [];
      await deal("reach");
      both.push(await add("m_f3", "fernhill.example", { mine: true }));
      await deal("won");
      both.push(await add("m_f3", "fernhill.example", { mine: true }));
      await deal(null);
      for (const end of ["Ongoing", "2025-02"]) (await study(end), both.push(await add("m_f3", "fernhill.example", { mine: true })));
      await study(null);
      // A second seat there, a client's, long over: the job goes on, the client is a past one.
      await t.tableInternals.mutate((d) => { const x = d as Any; x.engagements.push({ id: "e_madetwo", companyId: fern, fn: "Finance", by: "m_f3", at: ago(5) }); for (const [k, v] of [["operator", called], ["type", "Fractional"], ["status", "Ended"], ["start", "2023-01"], ["end", "2023-06"]]) x.values[`e_madetwo.${k}`] = { value: v, by: "m_f3", at: ago(5), status: "live" }; });
      await seat("Full-time");
      both.push(await add("m_f3", "fernhill.example", { mine: true }));
      await t.tableInternals.mutate((d) => { const x = d as Any; x.engagements = x.engagements.filter((e: Any) => e.id !== "e_madetwo"); for (const k of Object.keys(x.values)) if (k.startsWith("e_madetwo.")) delete x.values[k]; });
      check("an employer that is also in their pipeline, or their client by a deal, a case study or another seat, is refused: the client wins", both.join("|") === ["Fernhill Data is your target. Add your own website.", ...[0, 0, 1, 1].map((i) => REFUSED[i])].join("|"), both);
      await seat(null);
      for (const id of ["m_f3", "m_f4"]) await drop(id);
      // On file later: under the member's email, and under nobody's.
      await add("m_f3", "f3firm-made-up.co");
      await add("m_f3", "latecomer.example");
      await add("m_f4", "latecomer.example");
      const keyOf = async (who: string, w: string) => sitesOf((await mine(who)).j).find((p: Any) => p.website === w).id as string;
      const [k3, own3, k4] = [await keyOf("m_f3", "latecomer.example"), await keyOf("m_f3", "f3firm-made-up.co"), await keyOf("m_f4", "latecomer.example")];
      let n = 0;
      const seen = async (k: string) => { const a = `192.0.2.${230 + ++n}`; nets.set(a, net("AS64500 Fernhill Data, Inc.")); const s = (await S.siteByKey(k))!; await S.noteVisit(s, { key: k, slug: "", page: "home", zone: EASTERN }, a, NOW); await S.flushVisitors(); return asked.net.includes(a); };
      const before = await seen(k3);
      await t.tableInternals.mutate((d) => { const x = d as Any; for (const [id, name, website] of [["c_late", "Latecomer Mills", "latecomer.example"], ["c_f3", "Filler C Firm", "f3firm-made-up.co"]]) (x.companies.push({ id, name, by: "m_f9", at: ago(0) }), (x.values[`${id}.website`] = { value: website, by: "m_f9", at: ago(0), status: "live" })); });
      const four = await add("m_f4", "latecomer.example", { mine: true });
      const after = [await seen(k3), await seen(own3), await seen(k4)];
      const placed = sitesOf((await mine("m_f3")).j);
      const late = placed.find((p: Any) => p.id === k3);
      check("a website whose company comes on file later stops there: nobody is looked up, what was found stays, and the member is told which company it is", before && after[0] === false && four === "ok" && late?.company === "Latecomer Mills" && late.tie === null && late.on === false && late.status === "company" && (await rows("SELECT 1 FROM visitor_days WHERE key = $1", [k3])).length === 1, [before, after, late]);
      check("the line goes on for a member whose email is at the company, and for one who said it is theirs", after[1] && after[2] && !placed.find((p: Any) => p.id === own3)?.company, after);
      check("the same website is asked about by its company's name now", (await add("m_f5", "latecomer.example")) === "asked Latecomer Mills: Is Latecomer Mills your own firm?");
      for (const id of ["m_f3", "m_f4"]) await drop(id);
      await t.tableInternals.mutate((d) => { const x = d as Any; x.companies = x.companies.filter((c: Any) => !["c_late", "c_f3"].includes(c.id)); for (const id of ["c_late", "c_f3"]) delete x.values[`${id}.website`]; });
      // A website at a builder is one of its own; the builder's is not.
      const built = ["fillermade.carrd.co", "fillermade.squarespace.com", "fillermade.webflow.io", "fillermade.wixsite.com", "fillermade.framer.website", "fillermade.wordpress.com", "fillermade.weebly.com", "fillermade.godaddysites.com"];
      const yes: string[] = [];
      await t.tableInternals.mutate((d) => { const x = d as Any; x.companies.push({ id: "c_builder", name: "Wordpress Madeup", by: "m_f9", at: ago(0) }); x.values["c_builder.website"] = { value: "wordpress.com", by: "m_f9", at: ago(0), status: "live" }; });
      for (const w of built) (yes.push(await add("m_f5", w)), await drop("m_f5"));
      await t.tableInternals.mutate((d) => { const x = d as Any; x.companies = x.companies.filter((c: Any) => c.id !== "c_builder"); delete x.values["c_builder.website"]; });
      check("a page at a well-known website builder is a member's own website, whether or not the builder is a company on file", yes.every((x) => x === "ok"), yes);
      const never = [];
      for (const w of ["carrd.co", "www.squarespace.com", "webflow.io", "support.squarespace.com", "linkedin.com/in/someone", "sites.google.com/view/someone", "linktr.ee/someone"]) never.push(await add("m_f5", w));
      check("a builder's own pages and a page on a site many people share are still refused", never.join("|") === [...["carrd.co", "squarespace.com", "webflow.io", "support.squarespace.com"].map((x) => `${x} belongs to a website builder. Type your own website's address.`), ...["linkedin.com", "sites.google.com", "linktr.ee"].map((x) => `${x} is shared by many people. Type a website of your own.`)].join("|"), never);
    }
    const typo = sitesOf((await mine("m_f3", { op: "site", website: "madeuptypo.example" })).j)[0];
    const day1 = "INSERT INTO visitor_days (day, company, key, slug, fn, page) VALUES ($1::date, 'fernhill.example', $2, '', 'Finance', 'home')";
    await db.query(day1, [T0, typo.id]);
    const others = (await mine("m_f4", { op: "unsite", id: typo.id })).status;
    const off = (await mine("m_f3", { op: "unsite", id: typo.id })).j;
    check("a website is removed by its own member alone, with its visits, and what was saved for others isn't told apart", others === 400 && !sitesOf(off).length && !(await rows("SELECT 1 FROM visitor_days WHERE key = $1", [typo.id])).length && (await rows("SELECT lost::text AS d FROM visitor_members WHERE member = 'm_f3'"))[0].d === C.dayOf(Date.now()));

    // Revenue Nomad's own website: an admin's to add, under its plain name.
    {
      const say = async (who: string, website: string) => { const r = await mine(who, { op: "site", website }); return r.status === 200 ? "ok" : `${r.status} ${r.j.error}`; };
      const words = [];
      for (const w of ["yourname", "my name.com", "gmail.com", "me@outlook.com", "www.wix.com", "carrd.co", "https://www.linkedin.com/in/someone", "merlin.revenuenomad.com"]) words.push(await say("m_f5", w));
      check("each reason a website can't be theirs has its own sentence, about what they typed", words.join("|") === [
        "400 Your website needs its whole address, like yourname.com.", "400 Your website needs its whole address, like yourname.com.",
        "400 gmail.com is an email provider. Type your own website's address.", "400 outlook.com is an email provider. Type your own website's address.",
        "400 wix.com belongs to a website builder. Type your own website's address.", "400 carrd.co belongs to a website builder. Type your own website's address.",
        "400 linkedin.com is shared by many people. Type a website of your own.", "400 merlin.revenuenomad.com is Merlin's website. Type a website of your own.",
      ].join("|"), words);
      const theirs = [await say("m_dan", "revenuenomad.com"), await say("m_dan", "https://www.RevenueNomad.com/operators/dan"), await say("m_f5", "revenuenomad.com"), await say("m_dan", "blog.revenuenomad.com")];
      const REAL = "is Revenue Nomad's website. Type your own website's address.";
      check("revenuenomad.com is no member's to add: they hear whose it is, the same whether or not their profile is on Merlin", theirs.join("|") === [`400 revenuenomad.com ${REAL}`, `400 revenuenomad.com ${REAL}`, "400 revenuenomad.com is Revenue Nomad's website. Type your own website's address.", `400 blog.revenuenomad.com ${REAL}`].join("|"), theirs);
      const RN = "revenuenomad.com";
      const admins = [await say("m_own", "https://www.revenuenomad.com/"), await say("m_own", RN), await say("m_own", "merlin.revenuenomad.com"), await say("m_own", "blog.revenuenomad.com")];
      const place = sitesOf((await mine("m_own")).j);
      check("an admin adds it, www or not, once; Merlin's own pages and any other part of it stay refused", admins.map((x) => x.slice(0, 3)).join() === "ok,ok,400,400" && place.length === 1 && place[0].website === RN && place[0].status === "waiting" && admins[2].includes("is Merlin's website"), [admins, place]);
      // On file as a company, a client and in their pipeline: still their own, and nothing is asked.
      const pipes = (await t.loadState() as Any).pipeline;
      const onFile = [];
      let tableHas = true;
      for (const stage of ["reach", "won"]) {
        await t.tableInternals.mutate((d) => { const x = d as Any; if (!x.companies.some((c: Any) => c.id === "c_rnmade")) x.companies.push({ id: "c_rnmade", name: "Nomad Made Up", by: "m_f9", at: ago(0) }); x.values["c_rnmade.website"] = { value: RN, by: "m_f9", at: ago(0), status: "live" }; x.pipeline = { ...pipes, m_own: { entries: [{ id: "p_rn", companyId: "c_rnmade", stage, channel: "email", to: { name: "" }, source: "you", dates: {}, via: {}, due: null, follow: 0, lastOut: T0, seen: {}, notes: [], log: [] }] } }; });
        const p = sitesOf((await mine("m_own")).j)[0];
        tableHas &&= t.tableInternals.sitesAndNames(await t.loadSeed(), await t.loadState()).host.get(RN) === "c_rnmade";
        onFile.push(`${await say("m_own", RN)} ${p.on} ${p.company ?? "-"}`);
      }
      check("Revenue Nomad on file, in the admin's pipeline or their client, never stops their own website or asks about it", onFile.join() === "ok true -,ok true -" && tableHas, [onFile, tableHas]);

      const k = place[0].id as string;
      const whole = (await S.siteByKey(k))!;
      const from = (origin: string) => hit({ k, t: "home", z: "Europe/London" }, { origin });
      const origins = [await from("https://merlin.revenuenomad.com"), await from("https://www.revenuenomad.com"), await from("https://revenuenomad.com"), await from("https://revenuenomad.com.evil.example")];
      check("its line works on revenuenomad.com alone: a page of Merlin's never counts for it", origins.join() === "403,204,204,403", origins);
      check("and it is no word that the profiles' own line works", /if \(kind === "profiles"\) await siteHeard\(\);/.test(src("lib/visitors/store.ts")));

      // Both lines on one page of a fractional's: two reports at once.
      const both = (a: string, slug: string) => Promise.all([S.noteVisit(whole, { key: k, slug: "", page: "other", zone: EASTERN }, a, NOW), visit(a, slug)]);
      const kept = () => rows("SELECT company, slug, page, key = $1 AS whole FROM visitor_days WHERE company = 'bothlinesmills.example' ORDER BY slug", [k]);
      const fresh = (a: string, org: string, website: string) => (nets.set(a, net(org)), firms.set(a, { sites: [website], credits: 5 }));
      await db.query("DELETE FROM visitor_spent");
      await db.query("UPDATE visitor_counts SET n = 0 WHERE what IN ('credits', 'networks')");
      fresh("192.0.2.141", "AS64971 Bothlines Mills LLC", "bothlinesmills.example");
      const [n0, c0, p0, v0] = [asked.net.length, asked.kind.length, asked.paid.length, await count("visits")];
      await both("192.0.2.141", "ben-books");
      await both("192.0.2.141", "olive-owner");
      await S.flushVisitors();
      check("both lines on one page: the address is looked up once, and paid for once", asked.net.length - n0 === 1 && asked.kind.length - c0 === 1 && asked.paid.length - p0 === 1, [asked.net.length - n0, asked.kind.length - c0, asked.paid.length - p0]);
      check("one visit for the owner, on the website and their own profile together, and one for the other fractional", (await count("visits")) - v0 === 2, (await count("visits")) - v0);
      const seenBy = async (who: string) => (await mine(who)).j.mine.filter((r: Any) => r.website === "bothlinesmills.example" || r.name === "bothlinesmills.example");
      const [own, ben] = [await seenBy("m_own"), (await kept()).filter((r) => r.slug === "ben-books")];
      check("the owner has one row for the company, one day, and only the kinds of page: whose profile it read is nowhere in it", own.length === 1 && own[0].dayCount === 1 && own[0].days[0].pages.slice().sort().join() === "other,profile" && !JSON.stringify(own).includes("ben"), own);
      check("what is kept for the website says nothing of the profile, and the profile's own is the fractional's", (await kept()).filter((r) => r.whole).map((r) => `${r.slug}:${r.page}`).join() === ":other" && ben.length === 1, await kept());
      await S.noteVisit(whole, { key: k, slug: "ben-books", page: "profile", zone: EASTERN }, "192.0.2.141", NOW);
      await S.flushVisitors();
      check("a report that names a profile under the website's key is dropped", (await kept()).length === 3, await kept());

      // The owner's share is used up: the fractional's own is asked.
      await db.query("INSERT INTO visitor_spent (member, month, n) VALUES ('m_own', $1::date, 99999) ON CONFLICT (member, month) DO UPDATE SET n = excluded.n", [C.monthOf(NOW)]);
      fresh("192.0.2.142", "AS64972 Spentshare Mills LLC", "spentsharemills.example");
      await both("192.0.2.142", "ben-books");
      await S.flushVisitors();
      const paidBy = (await rows("SELECT member FROM visitor_spent WHERE n > 0 ORDER BY member")).map((r) => r.member).join();
      check("the owner's share used up never costs a fractional their visit: it is asked from theirs", (await rows("SELECT 1 FROM visitor_days WHERE company = 'spentsharemills.example' AND slug = 'ben-books'")).length === 1 && paidBy === "m_ben,m_own", paidBy);
      await db.query("DELETE FROM visitor_spent");

      // One address reads as many fractionals as before.
      for (let i = 0; i < C.ADDRESS_PEOPLE_DAILY - 1; i++) await visit(A(1), `stranger-${i}`, NOW - 40 * DAY);
      await S.noteVisit(whole, { key: k, slug: "", page: "home", zone: EASTERN }, A(1), NOW - 40 * DAY);
      await visit(A(1), "ben-books", NOW - 40 * DAY);
      await visit(A(1), "eve-evens", NOW - 40 * DAY);
      await S.flushVisitors();
      const old = (await rows("SELECT slug FROM visitor_days WHERE day = $1::date AND company = 'fernhill.example' ORDER BY slug", [C.dayOf(NOW - 40 * DAY)])).map((r) => r.slug).join();
      check(`the website takes none of the ${C.ADDRESS_PEOPLE_DAILY} fractionals one address may count for in a day`, old === ",ben-books", old);
      await db.query("DELETE FROM visitor_days WHERE day = $1::date", [C.dayOf(NOW - 40 * DAY)]);

      // What others are told, with it and without it. One company read as many people as a reader may.
      await db.query("UPDATE visitor_sites SET since = '2000-01-01' WHERE key = $1", [k]);
      const day = back(2);
      const three = ["filler-4", "filler-5", "filler-8"];
      await db.query("INSERT INTO visitor_sites (key, kind, member, host, since) SELECT 'v_madereader' || i, 'website', 'm_made' || i, 'made' || i || '.example', '2000-01-01' FROM generate_series(1, $1::int) AS i", [C.READER_DAILY - three.length]);
      await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) SELECT $1::date, 'manyread.example', 'v_madereader' || i, '', '', 'home' FROM generate_series(1, $2::int) AS i", [day, C.READER_DAILY - three.length]);
      await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) SELECT $1::date, c, $2, s, 'Finance', 'profile' FROM unnest($3::text[]) AS s, unnest(ARRAY['manyread.example', 'tworead.example']) AS c WHERE c <> 'tworead.example' OR s <> 'filler-8'", [day, key, three]);
      const told = async () => { await remake(); await mine("m_gus"); return JSON.stringify([await rows("SELECT company, fn, until::text, linked::text, seen::text FROM visitor_pool ORDER BY company, fn"), await rows("SELECT what, n FROM visitor_counts WHERE what LIKE 'linked:%' ORDER BY what")]); };
      const without = await told();
      await db.query("INSERT INTO visitor_days (day, company, key, slug, fn, page) SELECT $1::date, c, $2, '', 'Finance', 'other' FROM unnest(ARRAY['manyread.example', 'tworead.example']) AS c", [day, k]);
      const withIt = await told();
      check("what others are told is the same with the website as without it: its readers are nobody's third person, and make nobody a reader of too many", without === withIt && without.includes("manyread.example") && !without.includes("tworead.example"), [without, withIt]);
      await db.query("DELETE FROM visitor_days WHERE company IN ('manyread.example', 'tworead.example', 'bothlinesmills.example', 'spentsharemills.example')");
      await db.query("DELETE FROM visitor_named WHERE company IN ('bothlinesmills.example', 'spentsharemills.example')");
      await db.query("DELETE FROM visitor_sites WHERE key LIKE 'v_madereader%'");
      // Not an admin any more: the line there does nothing.
      const admins0 = process.env.RN_ADMIN_EMAILS;
      process.env.RN_ADMIN_EMAILS = "second@merlin-people-made-up.co";
      const asks = asked.net.length;
      await S.noteVisit(whole, { key: k, slug: "", page: "home", zone: EASTERN }, "192.0.2.143", NOW);
      process.env.RN_ADMIN_EMAILS = admins0;
      check("for someone who is no admin any more it looks nobody up", asked.net.length === asks);
      await mine("m_own", { op: "unsite", id: k });
      await t.tableInternals.mutate((d) => { const x = d as Any; x.companies = x.companies.filter((c: Any) => c.id !== "c_rnmade"); delete x.values["c_rnmade.website"]; x.pipeline = pipes; });
      await remake();
    }

    // One network: one question about its kind, and two a day about its addresses.
    await db.query("UPDATE visitor_counts SET n = 0 WHERE what IN ('credits', 'networks')");
    await db.query("DELETE FROM visitor_spent");
    process.env.RN_VISITORS_CREDITS_NAME = "1"; // a day of 15 credits: two paid questions for one network
    (globalThis as Any).__merlinVisitors.spent.clear();
    const busy = [201, 202, 203, 204, 205].map((n) => `192.0.2.${n}`);
    for (const a of busy) (nets.set(a, net("AS64955 Made Up Mills LLC")), firms.set(a, { sites: [`mill${a.split(".")[3]}.example`], credits: 5 }));
    const [k0, p0] = [asked.kind.length, asked.paid.length];
    await Promise.all(busy.slice(0, 3).map((a) => visit(a, "ben-books")));
    const together = asked.kind.length - k0;
    for (const a of busy.slice(3)) await visit(a, "ben-books");
    check("visitors who come from one new network at once ask about it once", together === 1, together);
    check("one network's addresses take 2 paid answers a day and no more", asked.paid.length - p0 === S.NETWORK_ASKS_DAILY && S.NETWORK_ASKS_DAILY === 2, asked.paid.length - p0);
    delete process.env.RN_VISITORS_CREDITS_NAME;

    // Two companies of different names on one website.
    const elder = async (a: string, org: string) => {
      nets.set(a, net(org));
      await visit(a, "ben-books");
      await S.flushVisitors();
      return (await rows("SELECT 1 FROM visitor_days WHERE company = 'elder.example' AND slug = 'ben-books'")).length;
    };
    const elders = [await elder("192.0.2.222", "AS64956 Elder Retail Stores Inc"), await elder("192.0.2.223", "AS64957 Elder Foods Inc")];
    check("a website two companies on file share is given for the name it is shown as, never for the other's", elders.join() === "0,1", elders);
    await db.query("DELETE FROM visitor_days WHERE company = 'elder.example'");
    await db.query("DELETE FROM visitor_named WHERE company = 'elder.example'");
    // One line that sends every network it holds, all day.
    const sprayed = Array.from({ length: 60 }, (_, i) => `2001:db8:aa:${(i + 1).toString(16)}::1`);
    for (const a of [...sprayed, "2001:db8:ab:1::1"]) nets.set(a, net("AS64958 Maple Grove Broadband LLC"));
    const asks = async (list: string[], at = NOW) => { const n = asked.net.length; for (const a of list) await visit(a, "ben-books", at); return asked.net.length - n; };
    const spray = [await asks(sprayed), await asks(["2001:db8:ab:1::1"])];
    check("one line of 65,536 networks has 50 lookups a day, and the next visitor is still looked up", S.BLOCK_LOOKUPS_DAILY === 50 && spray.join() === "50,1", spray);
    // A source that doesn't answer.
    const mute = [211, 212, 213, 214].map((n) => `192.0.2.${n}`);
    for (const a of mute) nets.set(a, null);
    const later = async (a: string) => { const n = asked.net.length; await visit(a, "ben-books"); return asked.net.length - n; };
    const oneAway = [await later(mute[0]), await later(mute[0]), await later("192.0.2.215")];
    check("one address with no answer waits alone: everyone else is still asked about", oneAway.join() === "1,0,1", oneAway);
    const threeAway = [await later(mute[1]), await later(mute[2]), await later("192.0.2.216"), await later(mute[3]), await later("192.0.2.217")];
    check("three in a row, and nobody is asked for 10 minutes", S.REST_AFTER === 3 && threeAway.join() === "1,1,1,1,1" && (nets.set("192.0.2.218", null), nets.set("192.0.2.219", null), nets.set("192.0.2.220", null), [await later("192.0.2.218"), await later("192.0.2.219"), await later("192.0.2.220"), await later("192.0.2.221")].join()) === "1,1,1,0", threeAway);
    S.forgetOld(NOW + 40 * DAY); // lets go of all of it

    // Made-up views.
    const from = "https://elsewhere.example";
    const wrongSite = [];
    for (let i = 0; i < 620; i++) wrongSite.push(await hit(H("ben-books"), { origin: from, ip: `2001:db8:${(0x1000 + i).toString(16)}::1` }));
    check("600 made-up views from elsewhere use up nothing of the website's minute", wrongSite.every((x) => x === 403) && (await hit(H("ben-books"), { ip: "2001:db8:2000::1" })) === 204);
    const six = [];
    for (let i = 1; i <= 31; i++) six.push(await hit(H("ben-books"), { ip: `2001:db8:77:1::${i.toString(16)}` }));
    check("the addresses of one IPv6 network are one visitor: 30 a minute together", six.slice(0, 30).every((x) => x === 204) && six[30] === 429 && (await hit(H("ben-books"), { ip: "2001:db8:77:2::1" })) === 204, six.slice(28));
    const home = [];
    for (let i = 0; i < 90; i++) home.push(await hit(H("ben-books"), { ip: `2001:db8:78:${(i % 9) + 1}::${i.toString(16)}` }));
    check("one home that names the right website has 60 a minute of its 600, whatever it calls itself, and the next visitor still counts", home.filter((x) => x === 204).length === 60 && home.slice(60).every((x) => x === 429) && (await hit(H("ben-books"), { ip: "2001:db8:79::1" })) === 204 && C.blockOf("203.0.113.9") === "203.0.113" && C.blockOf("2001:db8:0:5::1") === C.blockOf("2001:db8:0:9::"), home.filter((x) => x === 204).length);
    let pulled = 0;
    const flood = new ReadableStream({ pull: (c) => (pulled++ < 1_000 ? c.enqueue(new Uint8Array(65_536)) : c.close()) });
    const big = await hitRoute.POST(new NextRequest("https://merlin.example.com/api/visitors", { method: "POST", body: flood, duplex: "half", headers: { "user-agent": UA, "x-forwarded-for": "2001:db8:2001::1", origin: "https://www.revenuenomad.com" } } as never));
    check("a body of 64 MB with no length is refused after its first pieces", big.status === 413 && pulled < 10, [big.status, pulled]);

    // The owner's list.
    await db.query("INSERT INTO visitor_named (company, how, first, last, owner) SELECT 'crowd' || i || '.example', 'network', $1::date, $1::date, 'right' FROM generate_series(1, 110) AS i", [T0]);
    await db.query("INSERT INTO visitor_named (company, how, first, last) VALUES ('waiting.example', 'network', $1::date, $1::date)", [back(9)]);
    const list = (await adm("m_own")).j;
    const open = Number((await rows("SELECT count(*) AS n FROM visitor_named WHERE owner IS NULL"))[0].n);
    check("names still to check come first in the owner's 100, and all of them are counted", list.names.length === 100 && list.names.slice(0, open).some((x: Any) => x.website === "waiting.example") && list.names.slice(0, open).every((x: Any) => !x.owner) && list.unchecked === open, [open, list.unchecked]);
    await db.query("DELETE FROM visitor_named WHERE company LIKE 'crowd%' OR company = 'waiting.example'");
    await db.query("INSERT INTO visitor_shown (company, member, first, last, place) VALUES ('fernhill.example', 'm_own', $1::date, $1::date, false) ON CONFLICT DO NOTHING", [T0]);
    await S.wrongCompany("m_own", "fernhill.example");
    await S.rightCompany("m_own", S.hiddenRef("m_own", "fernhill.example"));
    check("the owner's own Wrong company? and Undo leave an earlier Right as it was", (await rows("SELECT owner FROM visitor_named WHERE company = 'fernhill.example'"))[0].owner === "right");

    // A deploy.
    const stays = () => {};
    process.on("SIGTERM", stays);
    await S.flushVisitors();
    await db.query("DELETE FROM visitor_days WHERE slug = 'filler-5'");
    await visit(A(1), "filler-5");
    process.emit("SIGTERM");
    await new Promise((r) => setTimeout(r, 1_000));
    check("a deploy writes what waits at once, not after 5 seconds", (await rows("SELECT 1 FROM visitor_days WHERE slug = 'filler-5'")).length === 1);
    process.off("SIGTERM", stays);
  }

  // What memory holds of an address goes on the scheduler's tick, with no visitor to come and make it go.
  const { limitsHeld, clientAddress } = await import("../lib/rateLimit");
  {
    const was = ["RAILWAY_ENVIRONMENT", "RN_CLIENT_IP_HEADER", "RN_TRUSTED_PROXY_HOPS"].map((k) => [k, process.env[k]] as const);
    const from = (env: Record<string, string>) => {
      for (const [k] of was) delete process.env[k];
      Object.assign(process.env, env);
      return clientAddress(new Request("https://merlin.example.com/", { headers: { "x-forwarded-for": `${A(90)}, 192.0.2.200`, "x-real-ip": A(90), "true-client-ip": "198.51.100.66" } }));
    };
    const on = { RAILWAY_ENVIRONMENT: "production" };
    const got = [from(on), from({}), from({ ...on, RN_TRUSTED_PROXY_HOPS: "2" }), from({ RN_CLIENT_IP_HEADER: "x-real-ip" }), from({ ...on, RN_CLIENT_IP_HEADER: "true-client-ip" })];
    for (const [k, v] of was) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    check("on Railway, with nothing set, the address is the visitor's and not Railway's own server; elsewhere it is read as before, and a setting wins", got.join() === [A(90), "192.0.2.200", A(90), A(90), "198.51.100.66"].join(), got.map((x) => x === A(90)));
  }
  await hit(H("ben-books"), { ip: A(1) });
  for (let i = 0; i < 100 && !S.visitorsHeld().today; i++) await new Promise((r) => setTimeout(r, 20));
  await S.flushVisitors();
  const inMemory = () => [limitsHeld("visitors:") > 0, limitsHeld("visitors-site:") > 0, S.visitorsHeld().today > 0, S.visitorsHeld().answers > 0].join();
  const memory = [inMemory()];
  // The key was last made for a visit on day 31, above.
  for (const ms of [61_000, DAY, 62 * DAY]) (await Tick.visitorsTick(Date.now() + ms), memory.push(inMemory()));
  check("the two limits by address and by site let go a minute later, who came today a day later, and every answer and its key after 30 days", memory.join("; ") === "true,true,true,true; false,false,true,true; false,false,false,true; false,false,false,false", memory);
  /* 11. Merlin's own pages, for the owner alone */
  {
    const selfRoute = await import("../app/api/visitors/self/route");
    const { SelfLine } = await import("../app/SelfLine");
    let n = 0;
    const open = (body: unknown, o: { origin?: string; ip?: string; headers?: Record<string, string> } = {}) =>
      selfRoute.POST(new NextRequest("https://merlin.example.com/api/visitors/self", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "user-agent": UA, "x-forwarded-for": o.ip ?? `198.51.100.${++n}`, origin: o.origin ?? "https://merlin.example.com", ...o.headers } })).then((r) => r.status);
    const self = async () => (await S.flushVisitors(), (await adm("m_own")).j.self as Any);
    await S.flushVisitors();
    await db.query("DELETE FROM visitor_counts");
    await db.query("DELETE FROM visitor_marks");
    await t.tableInternals.mutate((d) => void delete d.flags.siteHeard);
    const sites = process.env.RN_VISITORS_SITES;
    delete process.env.RN_VISITORS_SITES;
    useSources(fake);
    // A rest that the days ahead, above, left behind.
    Object.assign((globalThis as Any).__merlinVisitors, { restTill: 0, failed: new Map() });
    asked.net.length = 0;
    asked.paid.length = 0;
    const HOME = { t: "home", z: EASTERN };
    check("Merlin's own pages have their own switch, off by default and nothing without the first", !Env.selfOn({ ...HERE }) && Env.selfOn({ ...HERE, RN_VISITORS_SELF: "1" }) && !Env.selfOn({ ...HERE, RN_VISITORS: undefined, RN_VISITORS_SELF: "1" }) && (await open(HOME)) === 404 && (await SelfLine({ page: "home" })) === null && (await self()) === undefined);
    process.env.RN_VISITORS_SELF = "1";
    const quiet = [await open(HOME, { origin: "https://www.revenuenomad.com" }), await open(HOME, { headers: { cookie: "rn_table=tok-m_ana" } }), await open(HOME, { headers: { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" } }), await open({ t: "/c/some-token", z: EASTERN }), await open("{")];
    check("a page elsewhere, a browser that is signed in, a robot and a page that is not a public one count for nothing", quiet.join() === "403,204,204,400,400" && (await self()).visits === 0 && !asked.net.length, quiet);
    await open(HOME, { headers: { "sec-gpc": "1" } });
    await open(HOME, { headers: { dnt: "1" } });
    await open("0");
    check("one that asks not to be tracked is a number, no visit, and never looked up", (await self()).asked === 3 && (await self()).visits === 0 && !asked.net.length);
    const go = (a: string, page: C.SelfPage = "home", zone = EASTERN, at = NOW) => S.noteSelf({ page, zone }, a, at);
    await go(A(201), "home", "Europe/Paris");
    await go(A(202), "home", "America/Los_Angeles");
    check("outside the United States and on Pacific Time nobody is asked", !asked.net.length && (await self()).why.abroad === 1 && (await self()).why.pacific === 1);
    nets.set(A(203), net("AS64500 Fernhill Data, Inc."));
    nets.set(A(204), net("AS64510 Harbor Works LLC"));
    firms.set(A(204), { sites: ["someoneelse.example"], credits: 5 });
    nets.set(A(205), net(ATT, "office.benfirm-made-up.co"));
    firms.set(A(205), { sites: ["benfirm-made-up.co"], credits: 5 });
    nets.set(A(206), net("AS64501 Birchwell Software LLC"));
    firms.set(A(206), { sites: ["birchwellsoftware.example"], credits: 5 });
    const daysWere = await rows("SELECT count(*) AS n FROM visitor_days");
    await go(A(203));
    await go(A(203), "rates");
    await go(A(203), "rates");
    for (const x of [204, 205, 207]) await go(A(x));
    const spentOf = async () => Number((await rows("SELECT coalesce(sum(n), 0) AS n FROM visitor_counts WHERE what = 'credits'"))[0].n);
    const seen = await self();
    check("a company is its website, the kinds of page, the last day and what named it; one address is one visit a day", seen.companies === 1 && JSON.stringify(seen.names) === JSON.stringify([{ website: "fernhill.example", last: T0, pages: ["home", "rates"], how: "network", name: "Fernhill Data", owner: null }]), seen.names);
    check("the numbers add up: visits, looked up, named, and why the rest were not", seen.visits === 6 && seen.looked === 4 && seen.named === 1 && seen.why.abroad === 1 && seen.why.pacific === 1 && seen.why.home === 1 && seen.why.peer === 1 && seen.why.unconfirmed === 1, seen);
    check("its credits are its own: none of members', and on no member's month", seen.credits > 0 && (await spentOf()) === 0 && (await rows("SELECT 1 FROM visitor_spent WHERE member = ''")).length === 0, [seen.credits, await spentOf()]);
    process.env.RN_VISITORS_CREDITS_DAY = "25";
    check("its share is a fifth of a limit set lower", JSON.stringify(S.selfLimits()) === JSON.stringify({ day: 5, month: 200 }) && JSON.stringify(S.selfLimits({})) === JSON.stringify({ day: 20, month: 200 }));
    process.env.RN_VISITORS_CREDITS_DAY = String(seen.credits * 5);
    const paidWas = asked.paid.length;
    await go(A(206));
    check("with its own credits for the day used, nothing more is paid for and the visit waits", asked.paid.length === paidWas && (await self()).why.later === 1 && (await self()).credits === seen.credits);
    delete process.env.RN_VISITORS_CREDITS_DAY;
    await db.query(`UPDATE visitor_counts SET n = ${S.CREDITS_MONTH_MAX} WHERE what = 'credits'`);
    await db.query("INSERT INTO visitor_counts (day, what, n) VALUES ($1::date, 'credits', $2::int) ON CONFLICT (day, what) DO UPDATE SET n = excluded.n", [T0, S.CREDITS_MONTH_MAX]);
    await go(A(206), "rates");
    check("and with members' month all used, its own pages still have theirs", asked.paid.length > paidWas && (await self()).credits > seen.credits, [asked.paid.length - paidWas, (await self()).credits]);
    await db.query("DELETE FROM visitor_counts WHERE what = 'credits'");
    // What members have, and the site's own word, is as it was.
    const score = await S.visitorScore(30, NOW);
    check("members are shown none of it, their scorecard does not count it, and it is no word from revenuenomad.com", JSON.stringify(await rows("SELECT count(*) AS n FROM visitor_days")) === JSON.stringify(daysWere) && !(await rows("SELECT 1 FROM visitor_named WHERE company = 'birchwellsoftware.example' AND last >= $1::date", [T0])).length && score.days.every((d) => d.visits === 0 && d.named === 0) && !(await flagged()) && !(await tabOf("m_ben")) && (await mine("m_ben")).status === 404,
      [daysWere, await rows("SELECT count(*) AS n FROM visitor_days"), await rows("SELECT * FROM visitor_named"), score.days.map((d) => [d.day, d.visits, d.named]), await flagged(), await tabOf("m_ben"), (await mine("m_ben")).status]);
    const outside = ["lib/inbox.ts", "lib/visitors/read.ts", "lib/visitors/pool.ts", "lib/visitors/tick.ts", "lib/visitors/about.ts", "app/api/visitors/mine/route.ts"].filter((f) => /visitor_self|noteSelf|selfScore/.test(src(f)));
    check("and nothing that serves a member reads where it is kept", !outside.length, outside);
    check("another admin is not given it", (await adm("m_adm")).j.self === undefined && (await adm("m_adm")).status === 200);
    const right = (await adm("m_own", { website: "fernhill.example", mark: "right" })).j;
    check("the owner's Right holds, and is no part of the first test, which is of profiles", right.self.names.find((x: { website: string }) => x.website === "fernhill.example")?.owner === "right" && right.marks.right === 0, [right.self.names, right.marks]);
    check("and can be taken back", (await adm("m_own", { website: "fernhill.example", mark: null })).j.self.names[0].owner === null && !(await rows("SELECT 1 FROM visitor_marks")).length);
    const all = JSON.stringify([await self(), ...(await Promise.all(["visitor_self", "visitor_counts"].map((x) => rows(`SELECT * FROM ${x}`))))]) + said.join("\n");
    check("no address is in what is kept, shown or logged", ![201, 202, 203, 204, 205, 206, 207].some((x) => all.includes(A(x))));
    await S.sweepVisitors(Date.now() + 70 * DAY, 0);
    check("a day of it goes after 60", !(await rows("SELECT 1 FROM visitor_self")).length);

    // A month of 4 visits a day by new companies to members, one to each of four, with 0, 10 and 25 new companies a day at Merlin's own pages before them.
    const linkedTo = String((await rows("SELECT slug FROM visitor_pages WHERE live ORDER BY slug = 'ben-books' DESC LIMIT 1"))[0]?.slug);
    const four = (await rows("SELECT slug FROM visitor_pages WHERE live ORDER BY slug = 'ben-books' DESC, slug LIMIT 4")).map((r) => String(r.slug));
    const monthWith = async (own: number, n: number) => {
      const day1 = new Date(NOW);
      const from = Date.UTC(day1.getUTCFullYear(), day1.getUTCMonth() + 4 + n, 1, 17);
      const firm = (d: number, i: number) => {
        const a = `${20 + n}.${d}.${i}.9`;
        const x = `Made Up Works ${n} ${d} ${i}`;
        nets.set(a, net(`AS${4_200_000_000 + n * 10_000 + d * 100 + i} ${x} LLC`));
        firms.set(a, { sites: [`${x.replaceAll(" ", "").toLowerCase()}.example`], credits: 5 });
        return a;
      };
      for (let d = 0; d < 30; d++) {
        for (let i = 0; i < own; i++) await go(firm(d, i), "home", EASTERN, from + d * DAY);
        for (let i = 0; i < 4; i++) await visit(firm(d, 50 + i), four[i], from + d * DAY);
      }
      await S.flushVisitors();
      const sum = async (what: string) => Number((await rows("SELECT coalesce(sum(n), 0) AS n FROM visitor_counts WHERE what = $1 AND day >= $2::date AND day < $2::date + 31", [what, C.dayOf(from)]))[0].n);
      const most = async (what: string) => Number((await rows("SELECT coalesce(max(n), 0) AS n FROM visitor_counts WHERE what = $1 AND day >= $2::date AND day < $2::date + 31", [what, C.dayOf(from)]))[0].n);
      return { members: await sum("named"), own: await sum("self:named"), ownCredits: await sum("self:credits"), ownDay: await most("self:credits"), ownNets: await sum("self:networks"), ownNetsDay: await most("self:networks"), credits: await sum("credits") };
    };
    const months = [await monthWith(0, 0), await monthWith(10, 1), await monthWith(25, 2)];
    check("however busy Merlin's own pages are, all 120 of a month's visits to four members are named", four.length === 4 && months.every((m) => m.members === 120) && months[1].own > 0, months);
    check("its own pages stop at 20 credits and 4 new networks a day, 200 and 25 a month, a budget of their own that takes nothing from members'", months.slice(1).every((m) => m.ownCredits <= 200 && m.ownDay <= 20 && m.ownNets > 0 && m.ownNets <= 25 && m.ownNetsDay <= 4 && m.credits === months[0].credits), months);

    // The same fault and the same flood, at Merlin's own pages alone.
    {
      const st = (globalThis as Any).__merlinVisitors;
      const at = NOW + 8 * 31 * DAY;
      const one = (a: string, x: string) => (nets.set(a, net(`AS${4_200_500_000 + nets.size} ${x} LLC`)), firms.set(a, { sites: [`${x.replaceAll(" ", "").toLowerCase()}.example`], credits: 5 }), a);
      const named = async (a: string) => {
        const was = Number((await rows("SELECT coalesce(sum(n), 0) AS n FROM visitor_counts WHERE what = 'named'"))[0].n);
        await visit(a, linkedTo, at);
        await S.flushVisitors();
        return Number((await rows("SELECT coalesce(sum(n), 0) AS n FROM visitor_counts WHERE what = 'named'"))[0].n) === was + 1;
      };
      for (const i of [1, 2, 3, 4]) (nets.set(`45.1.${i}.9`, null), await go(`45.1.${i}.9`, "home", EASTERN, at));
      const rested = [st.own.restTill > at, st.restTill > at];
      check("three questions in a row with no answer, at Merlin's own pages, pause those pages and no member's visit", rested.join() === "true,false" && (await named(one("45.2.1.9", "Paused Made Up Mills"))), rested);
      for (let i = 0; i < S.LOOKUPS_WAITING_MAX; i++) st.own.asking.set(`waits ${i}`, { payer: "", q: new Promise(() => {}) });
      check("with 50 of their questions waiting a member's visit is still asked about", await named(one("45.2.2.9", "Waiting Made Up Works")));
      st.own.asking.clear();
      st.own.restTill = 0;
    }

    // The page's own script, in a stand-in browser.
    const inBrowser = (o: { search?: string; nav?: object; cookie?: string; seen?: string; ready?: string; frame?: boolean } = {}) => {
      const posts: { url: string; init: RequestInit }[] = [];
      let tick: (() => void) | null = null;
      const document = { visibilityState: o.seen ?? "visible", readyState: o.ready ?? "complete", cookie: o.cookie ?? "" };
      vm.runInNewContext(selfScript("rates"), { document, navigator: { ...o.nav }, window: pageWindow(o.frame), location: { search: o.search ?? "" }, URLSearchParams, Intl, setInterval: (f: () => void) => ((tick = f), 1), clearInterval: () => (tick = null), fetch: (u: string, init: RequestInit) => (posts.push({ url: u, init }), Promise.resolve()) });
      const go = (k: number) => { for (let i = 0; i < k; i++) tick?.(); return posts; };
      return { go };
    };
    const b = inBrowser({ search: "?utm_source=news&gclid=1" });
    const soon = b.go(2).length;
    const sent = b.go(9);
    check("the page says its kind and the browser's time zone, once, 3 seconds in, and never its address", soon === 0 && sent.length === 1 && sent[0].url === "/api/visitors/self" && Object.keys(JSON.parse(String(sent[0].init.body))).join() === "t,z" && JSON.parse(String(sent[0].init.body)).t === "rates", sent);
    check("a personal link, a robot, a browser signed in by then, a page still loading, one nobody looks at and one inside a frame send nothing", [{ frame: true }, { search: "?k=abc" }, { search: "?iv=abc" }, { search: "?ref=abc" }, { search: "?ld=abc&utm_source=x" }, { nav: { webdriver: true } }, { cookie: "a=1; rn_in=1" }, { ready: "loading" }, { seen: "hidden" }].every((o) => inBrowser(o).go(9).length === 0));
    check("one that asks not to be tracked says only that", [{ globalPrivacyControl: true }, { doNotTrack: "1" }].every((nav) => { const x = inBrowser({ nav }).go(9); return x.length === 1 && x[0].init.body === "0"; }));
    const pagesOf = (d: string): string[] => readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? pagesOf(`${d}/${f.name}`) : f.name === "page.tsx" ? [`${d}/${f.name}`] : []));
    const withLine = pagesOf("app").filter((f) => /<SelfLine /.test(src(f))).map((f) => f.slice(4, -9)).sort().join();
    check("only pages anyone can open have it: no invite, claim, proposal, case study, lead or signing page", withLine === ",beta,connector,data,founding,privacy,rates,rates/[fn],terms", withLine);
    delete process.env.RN_VISITORS_SELF;
    process.env.RN_VISITORS_SITES = sites;
  }

  process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/none";
  said.length = 0;
  check("Postgres away: a visit is dropped, the page says try again, and nothing throws", [403, 204].includes(await hit(H("ben-books"))) && (await mine("m_ben")).status === 503 && (await mine("m_ben", undefined, "?count=1")).status === 503 && (await adm("m_own")).status === 503 && (await adm("m_own", { website: "fernhill.example", mark: "right" })).status === 503 && (await Tick.visitorsTick(NOW + 2 * DAY)) === 0 && !leak.test(said.join("\n")));
} finally {
  useSources(null);
  process.env.DATABASE_URL = "";
  await (await import("../lib/db/pool")).closePool();
  await db.end().catch(() => {});
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => {});
  await admin.end();
  rmSync(dir, { recursive: true, force: true });
}
process.stdout.write(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
