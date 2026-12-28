/**
 * Where a company is, read from its own words (RN_SITE_FACTS=1). In this order:
 *
 *   1. the place it calls its headquarters: "Headquartered in Denver, Colorado", "Headquarters: 12 Main St, Denver, CO
 *      80202", "Denver (HQ)", then "We are based in Denver", "Acme is a Denver-based freight broker"
 *   2. the one address its own data (JSON-LD), its footer and its contact page give, when they all give the same one
 *   3. its country alone, when it says no more than "a Norwegian shipyard"
 *
 * Two different places and none called the headquarters is none. Never the headquarters: the state a company is
 * incorporated in ("a Delaware corporation"), a registered or mailbox address, a job's city, a customer's, a person's, an
 * office list with none marked, a store, a licence, where something was "born" or "made". A city that is in two countries
 * (Cambridge, Birmingham) counts only with its state or country. Pure, no network; every pattern is bounded.
 */
import { fewKept } from "./few";
import { cityNamed, countryNamed, geoKey, regionsNamed } from "../geo";
import { ownObjects, typesOf, type Line, type ReadPage } from "./html";
import { saidThen, thenLines } from "./then";
import type { Place, PlaceHow } from "./types";

/* ---------- a place as words say it ---------- */

/** Names that are a place in more than one country, or a state and a country: never read alone. */
const TWO_LANDS = new Set(
  "cambridge,birmingham,manchester,richmond,oxford,durham,newcastle,hamilton,victoria,alexandria,athens,valencia,venice,reading,nice,perth,halifax,waterloo,georgia,jordan,jersey,lebanon,guernsey,washington,kingston,windsor,santiago,cordoba,naples,wellington,bristol,brighton,aberdeen,new brunswick,surrey,kent,essex,york,lancaster,worcester,plymouth,bath,dover".split(","),
);
/** Names that are a city in more than one US state and nowhere else to speak of: they say the country, not the state. */
const TWO_STATES = new Set("portland,arlington,kansas city,rochester,newark,springfield,columbia,bloomington,fayetteville,lakewood,pasadena,aurora,peoria,glendale,norwalk,concord".split(","));

/** Two letters that are a state and also a country's code ("Berlin, DE", "Toronto, CA", "Pune, IN"). */
const ISO: Record<string, string> = { DE: "Germany", CA: "Canada", IN: "India", IL: "Israel", CO: "Colombia", AR: "Argentina", MA: "Morocco", PA: "Panama", ID: "Indonesia", MT: "Malta", SC: "Seychelles", MD: "Moldova", NE: "Niger", AL: "Albania", GA: "Georgia", LA: "Laos", ME: "Montenegro" };
/** Larger cities of those countries that the list of known cities leaves out: with that code they are never in a US state. */
const ABROAD = new Set(
  "kochi,cochin,coimbatore,jaipur,indore,chandigarh,mohali,lucknow,nagpur,surat,vadodara,trivandrum,thiruvananthapuram,visakhapatnam,mysore,mysuru,bhubaneswar,thane,navi mumbai,leipzig,dresden,hannover,bremen,essen,dortmund,bonn,mannheim,munster,potsdam,kiel,freiburg,augsburg,mainz,wiesbaden,ramat gan,petah tikva,netanya,raanana,rehovot,beersheba,beer sheva,kfar saba,hod hasharon,bnei brak,holon,ashdod,guelph,kelowna,regina,saskatoon,surrey,vaughan,brampton,laval,gatineau,oakville,burlington on,barranquilla,cali,cartagena,rosario,mendoza,casablanca,rabat,marrakech,tangier,surabaya,bandung,denpasar,tirana,st gallen,sankt gallen,winterthur,lugano,linz,innsbruck,graz"
    .split(",")
    .map((x) => geoKey(x)),
);
/** Wide areas people name instead of a city. */
const AREAS: Record<string, [text: string, region: string]> = {
  "bay area": ["San Francisco Bay Area, California", "California"],
  "san francisco bay area": ["San Francisco Bay Area, California", "California"],
  "sf bay area": ["San Francisco Bay Area, California", "California"],
  "silicon valley": ["San Francisco Bay Area, California", "California"],
};
const SHORT: Record<string, string> = { nyc: "New York", "new york city": "New York", sf: "San Francisco", manhattan: "New York", "washington dc": "Washington", "washington d c": "Washington" };

const make = (city: string | null, region: string | null, country: string): Place => {
  if (country === "United States") {
    if (region === "District of Columbia") return { text: "Washington, DC", city: "Washington", region, country };
    if (city && region) return { text: `${city}, ${region}`, city, region, country };
    return { text: region ?? country, city: null, region, country };
  }
  // A province a reader needs to find the city by ("Guelph, Ontario, Canada"); elsewhere the city and the country say it.
  if (city && region && (country === "Canada" || country === "Australia")) return { text: `${city}, ${region}, ${country}`, city, region, country };
  if (city) return { text: geoKey(city) === geoKey(country) ? country : `${city}, ${country}`, city, region, country };
  return { text: region && (country === "Canada" || country === "Australia") ? `${region}, ${country}` : country, city: null, region: region ?? null, country };
};

/** A city's name as it is written: letters, at most five words, no digits, never a street or a floor. */
const STREETISH = /\b(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|suite|ste|floor|fl|unit|way|highway|hwy|parkway|pkwy|plaza|court|ct|building|bldg|level|room|box|tower|house|office|offices|p\.?o)\b\.?/i;
const cityLike = (s: string) => /^\p{L}[\p{L}\s.'’-]{1,39}$/u.test(s) && s.split(/\s+/).length <= 5 && /^(?:\p{Lu}|d['’]|de |la |le )/u.test(s) && !(STREETISH.test(s) && !/^(?:st\.?|saint|ft\.?|fort)\s/i.test(s));
const nice = (city: string) => {
  const k = geoKey(city);
  const known = SHORT[k];
  if (known) return known;
  const t = city.replace(/\s+/g, " ").replace(/[\s,.;:–—-]+$/g, "").trim();
  return t === t.toUpperCase() && t.length > 3 ? t.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : t;
};

/** A city with the state or country named beside it. Null when the two do not go together, or can be read two ways. */
export function pairPlace(cityRaw: string, partRaw: string, more?: string | null, zip?: string | null): Place | null {
  const city = cityRaw.replace(/^(?:the\s+)?(?:greater|downtown|central|metro)\s+/i, "").replace(/\s+(?:metro\s+)?area$/i, "").trim();
  const part = partRaw.replace(/[.\s]+$/g, "").trim();
  if (!cityLike(city) || !part) return null;
  const country = countryNamed(part) ?? (more ? countryNamed(more) : null);
  const known = cityNamed(city);
  if (countryNamed(part)) {
    // "Paris, France", "Newcastle, Australia". A city known in another country beside this one is not that city ("London, Canada"): the words stand as they are.
    const same = known && known.country === country ? known : null;
    if (geoKey(city) === geoKey(part) && !same) return make(null, null, country!);
    if (regionsNamed(city).some((r) => r.country === country) && !same) return make(null, regionsNamed(city).find((r) => r.country === country)!.region, country!);
    return make(nice(city), same?.region ?? null, country!);
  }
  const regions = regionsNamed(part).filter((r) => !country || r.country === country);
  if (!regions.length) return null;
  const code = /^[A-Z]{2}$/.test(part) ? part : null;
  // Two small letters after a comma are a word ("Remote, or", "Austin, in"), not a state.
  if (part.length <= 3 && part !== part.toUpperCase()) return null;
  const abroad = !country && code && ISO[code] ? ISO[code] : null;
  if (abroad && ((known && known.country === abroad) || ABROAD.has(geoKey(city)))) return make(nice(city), known?.region ?? null, abroad);
  let r = regions[0];
  if (regions.length > 1) {
    // "Perth, WA" and "Seattle, WA": the zip or a known city decides, else nothing does.
    const byZip = zip ? regions.find((x) => (zip.length === 4 ? x.country === "Australia" : zip.length === 5 ? x.country === "United States" : false)) : undefined;
    const byCity = known ? regions.find((x) => x.country === known.country && x.region === known.region) : undefined;
    if (!byZip && !byCity) return null;
    r = (byZip ?? byCity)!;
  }
  // A big city abroad with a US state's letters and no zip ("London, OH" is Ohio's; "Lagos, LA" is a slip): the words decide only when a zip or the state's full name stands there.
  if (known && known.country !== r.country && code && !zip && !country) return null;
  return make(nice(city), r.region, r.country);
}

/** A place named alone: a well-known city that is one place only, a state, a country. */
export function lonePlace(raw: string): Place | null {
  const t = raw.replace(/^(?:the\s+)?(?:greater|downtown|central|sunny|beautiful)\s+/i, "").replace(/\s+(?:metro(?:politan)?\s+)?area$/i, "").replace(/[\s,.;:–—-]+$/g, "").trim();
  const k = geoKey(t);
  if (!k || !/^\p{Lu}/u.test(t.replace(/^the\s+/i, ""))) return null;
  const area = AREAS[geoKey(raw)] ?? AREAS[k];
  if (area) return { text: area[0], city: null, region: area[1], country: "United States" };
  if (k === "washington dc" || k === "washington d c") return make("Washington", "District of Columbia", "United States");
  if (TWO_LANDS.has(k)) return null;
  if (TWO_STATES.has(k)) return make(null, null, "United States");
  const city = cityNamed(t);
  if (city) return make(nice(t), city.region, city.country);
  const country = countryNamed(t);
  if (country) return t.length > 3 || t === t.toUpperCase() ? make(null, null, country) : null;
  const region = regionsNamed(t);
  // Full names only: two letters alone say nothing. "Victoria", "Georgia" and "Washington" are above.
  if (region.length === 1 && t.length > 3) return make(null, region[0].region, region[0].country);
  return null;
}

const SMALL = new Set(["of", "de", "del", "la", "le", "upon", "am", "on", "the", "and"]);
const ABBR = /^(?:st|ft|mt|d\.?c|u\.?s|u\.?k|u\.?s\.?a|n|s|e|w)\.$/i;
/** The run of words written like a name at the start of a text ("New York with offices" gives "New York"). At most five. */
function run(s: string): string {
  const out: string[] = [];
  for (const w of s.trim().split(/\s+/).slice(0, 6)) {
    const bare = w.replace(/[,;:!?)\]”"]+$/, "");
    const small = SMALL.has(bare.toLowerCase());
    if (!small && !/^[\p{Lu}(]/u.test(bare)) break;
    if (small && (!out.length ? bare.toLowerCase() !== "the" : bare.toLowerCase() === "and" || bare.toLowerCase() === "the")) break;
    out.push(ABBR.test(bare) ? bare : bare.replace(/\.$/, ""));
    if (bare !== w || (/\.$/.test(bare) && !ABBR.test(bare)) || out.length === 5) break;
  }
  while (out.length && SMALL.has(out[out.length - 1].toLowerCase())) out.pop();
  return out.join(" ");
}

export interface PlaceRead {
  place: Place;
  /** What stands after it. */
  rest: string;
}
/** The place a text opens with, the longest reading first: "Austin, Texas, USA and we", "Austin TX", "London", "the UK". */
export function placeAt(text: string): PlaceRead | null {
  const s = text.slice(0, 160).replace(/^\s+/, "").replace(/^(?:sunny|beautiful|downtown|historic|lovely)\s+/i, "");
  const first = run(s);
  if (!first) return null;
  const after = s.slice(s.indexOf(first) + first.length);
  const comma = /^\s*,\s*/.exec(after);
  if (comma) {
    const tail = after.slice(comma[0].length);
    const next = run(tail);
    if (next) {
      // "Austin, TX 78701", "Austin, Texas, United States", "Vancouver, BC, Canada".
      for (const words of [next, next.split(" ").slice(0, 3).join(" "), next.split(" ").slice(0, 2).join(" "), next.split(" ")[0]]) {
        const rest = tail.slice(tail.indexOf(words) + words.length);
        const zip = /^\s*,?\s*(\d{4,5})(?:-\d{4})?\b/.exec(rest)?.[1] ?? null;
        const third = /^\s*,\s*/.exec(rest);
        const land = third ? run(rest.slice(third[0].length)) : "";
        const p = pairPlace(first, words, land && countryNamed(land) ? land : null, zip);
        if (p) {
          let left = rest;
          if (zip) left = left.replace(/^\s*,?\s*\d{4,5}(?:-\d{4})?\b/, "");
          if (land && countryNamed(land)) left = left.slice(left.indexOf(land) + land.length);
          return { place: p, rest: left };
        }
      }
    }
  }
  // No comma between them: "Austin TX", "Melbourne Australia".
  const ws = first.split(" ");
  for (let k = ws.length - 1; k >= 1; k--) {
    const tail = ws.slice(k).join(" ");
    if (!countryNamed(tail) && !regionsNamed(tail).length) continue;
    if (cityNamed(first)) break; // "New York", "Salt Lake City": the whole is a city.
    const p = pairPlace(ws.slice(0, k).join(" "), tail, null, /^\s*(\d{4,5})\b/.exec(after)?.[1] ?? null);
    if (p) return { place: p, rest: after };
  }
  for (let k = ws.length; k >= 1; k--) {
    const p = lonePlace(ws.slice(0, k).join(" "));
    // "Austin Center for ..." is not Austin: a name that goes on after a lone city is something else.
    if (p) return k === ws.length ? { place: p, rest: after } : null;
  }
  return null;
}

/** Another place right behind the first: "London and New York", "Austin, Dallas and Houston", "Boston/London". */
function another(rest: string): boolean {
  const m = /^\s*(?:,?\s*(?:and|&|or|\+)\s+(?:in\s+)?|[/|•·]\s*|,\s*)/i.exec(rest);
  if (!m) return false;
  return !!placeAt(rest.slice(m[0].length));
}
/** The one place a text opens with, or null when it opens with several or none. "at the Harbour Works in Brisbane" gives Brisbane. */
export function onePlace(text: string): Place | null {
  const p = placeAt(text);
  if (p) return another(p.rest) ? null : p.place;
  const at = /^(?:the\s+)?(?:\p{Lu}[\p{L}'’.&-]*\s+){1,5}in\s+/u.exec(text);
  if (!at) return null;
  const q = placeAt(text.slice(at[0].length));
  return q && !another(q.rest) ? q.place : null;
}

/* ---------- a postal address ---------- */

/** Addresses thousands of companies register at or have their mail sent to: where a form is filed, not where anyone works. */
const MAILDROPS =
  /\b(?:30 n(?:orth)?\.? gould|1309 coffeen|8 the green|16192 coastal|251 little falls|1209 (?:n(?:orth)?\.? )?orange|2810 n(?:orth)?\.? church|919 n(?:orth)?\.? market|1007 n(?:orth)?\.? orange|1201 n(?:orth)?\.? (?:orange|market)|651 n(?:orth)?\.? broad|131 continental|2035 sunset lake|3500 s(?:outh)?\.? dupont|1111b? s(?:outh)?\.? governors|2140 s(?:outh)?\.? dupont|838 walker|113 barksdale|548 market|2261 market|340 s(?:outh)?\.? lemon|7901 4th|1621 central|1712 pioneer|2232 dell range|5830 e(?:ast)?\.? 2nd|5900 balcones|2055 limestone|1000 n(?:orth)?\.? west|1521 concord|4023 kennett|3411 silverside|71-75 shelton|20-22 wenlock|128 city r|85 great portland|167-169 great portland|27 old gloucester|124 city r|152-160 city r|86-90 paul)/i;
/** Words that say an address is not where the company is run from. */
const NOT_MAIN = /\b(?:registered (?:office|address|agent)|registration|incorporated|mailing address|mail to|postal address|p\.?\s?o\.?\s?box|pmb\s?\d|returns?|warehouse|fulfil?ment|distribution cent(?:er|re)|showrooms?|stores?|shops?|pick-?up|factory|venue|event|conference|billing|remit(?:tance)?|payments? to|licen[cs]ed? (?:in|office|by)|branch|agent for service|data protection officer|representative)\b/i;
const MAILBOX = /#\s?\d{4,}\b|\bpmb\b|\bp\.?\s?o\.?\s?box\b/i;

/** The first three figures of the zip codes of each state. */
const ZIPS: Record<string, string> = {
  Alabama: "350-369", Alaska: "995-999", Arizona: "850-865", Arkansas: "716-729 755", California: "900-961", Colorado: "800-816", Connecticut: "060-069", Delaware: "197-199", "District of Columbia": "200-205 569",
  Florida: "320-349", Georgia: "300-319 398-399", Hawaii: "967-968", Idaho: "832-838", Illinois: "600-629", Indiana: "460-479", Iowa: "500-528", Kansas: "660-679", Kentucky: "400-427", Louisiana: "700-714", Maine: "039-049",
  Maryland: "206-219", Massachusetts: "010-027 055", Michigan: "480-499", Minnesota: "550-567", Mississippi: "386-397", Missouri: "630-658", Montana: "590-599", Nebraska: "680-693", Nevada: "889-898", "New Hampshire": "030-038",
  "New Jersey": "070-089", "New Mexico": "870-884", "New York": "005 063 100-149", "North Carolina": "270-289", "North Dakota": "580-588", Ohio: "430-459", Oklahoma: "730-749", Oregon: "970-979", Pennsylvania: "150-196",
  "Rhode Island": "028-029", "South Carolina": "290-299", "South Dakota": "570-577", Tennessee: "370-385", Texas: "733 750-799 885", Utah: "840-847", Vermont: "050-059", Virginia: "201 220-246", Washington: "980-994",
  "West Virginia": "247-268", Wisconsin: "530-549", Wyoming: "820-831 834",
};
/** Whether a zip code is one of that state's: "Shiloh, Hawaii 81063" is a slip or a theme's own example, and no address. */
export function zipFits(region: string | null, zip: string): boolean {
  const own = region && Object.hasOwn(ZIPS, region) ? ZIPS[region] : null;
  if (!own) return true;
  const n = Number(zip.slice(0, 3));
  return own.split(" ").some((x) => {
    const [a, b] = x.split("-").map(Number);
    return n >= a && n <= (b ?? a);
  });
}
/** Addresses that come with a theme or a site builder ("123 Main Street, Anytown"). */
const EXAMPLE =
  /\b(?:123|1234|12345)\s+(?:[nsew]\.?\s+|north\s+|south\s+|east\s+|west\s+)?(?:main|demo|example|sample|any|anywhere|your|fake|fifth|5th|street|business|company|test|first|1st|some|elm|address)\b|\bstreet name\b|\banytown\b|\bany city\b|\b500 terry fran(?:cois|cine) st|\b(?:demo|divi|example|dummy|test) (?:street|st|road|rd|ave|avenue)\b|\bsample (?:street|st)\b|\b[a-z]{2},?\s+12345\b/i;

const US_ZIP = /(?:^|[\s,])((?:[A-Z]{2})|(?:\p{Lu}\p{Ll}+(?:\s\p{Lu}\p{Ll}+){0,2}))\.?,?\s+(\d{5})(?:-\d{4})?(?![\d-])/gu;
const CA_POST = /(?:^|[\s,])([A-Z]{2}|\p{Lu}\p{Ll}+(?:\s\p{Lu}\p{Ll}+){0,2}),?\s+[ABCEGHJ-NPRSTVXY]\d[A-Z][\s-]?\d[A-Z]\d\b/u;
const AU_POST = /(?:^|[\s,])(NSW|VIC|QLD|WA|SA|TAS|ACT|NT|New South Wales|Victoria|Queensland|Western Australia|South Australia|Tasmania),?\s+(\d{4})(?!\d)/i;
const UK_POST = /\b(?:GIR 0AA|[A-PR-UWYZ][A-HK-Y]?\d[A-Z\d]?\s?\d[ABD-HJLNP-UW-Z]{2})\b/;
const EIRCODE = /\b[AC-FHKNPRTV-Y]\d[\dW]\s?[\dAC-FHKNPRTV-Y]{4}\b/;

/** The city at the end of an address's text, before its state: "12 N Oak St. Dayton" gives Dayton, "Suite 9, Santa Fe" Santa Fe. */
function cityBefore(text: string): string | null {
  const part = text.replace(/[\s,]+$/, "").split(/[,|•·]\s*|\s[–—-]\s/).pop()!.trim();
  if (cityLike(part) && !/\d/.test(part)) return part;
  const m = /(?:\b(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|way|highway|hwy|parkway|pkwy|plaza|court|ct|circle|cir|square|sq|place|pl|terrace|trail|broadway)\b\.?(?:\s+(?:n|s|e|w|ne|nw|se|sw)\b\.?)?|(?:suite|ste|floor|fl|unit|apt|#|level|room|rm)\.?\s?#?\s?[\w-]+|\d(?:st|nd|rd|th)\s+floor)\s+(\p{Lu}[\p{L}.'’\s-]{2,38})$/iu.exec(part);
  return m && cityLike(m[1].trim()) && /^\p{Lu}/u.test(m[1].trim()) ? m[1].trim() : null;
}

export interface Address {
  place: Place;
  /** A mailbox or a registration address: it names no place the company works at. */
  mail: boolean;
  /** Another place the same text names: an office list, and which of them is the company's is not said. Neither is taken. */
  other?: Place;
}
/** A second place whose name is not known: like no other. */
const SOMEWHERE: Place = { text: "", city: null, region: null, country: "" };
/** Behind a place's name, words that make it a street or a legal form: "Houston Street", "New York Ave", "Boston Post Road", "a Delaware corporation". */
const NAMES_STREET =
  /^\s(?:\p{Lu}[\p{L}.'’-]*\s)?(?:street|str?|avenue|ave?|road|rd|boulevard|blvd|lane|ln|drive|dr|way|highway|hwy|parkway|pkwy|plaza|court|ct|square|sq|place|pl|terrace|ter|circle|cir|row|wharf|quay|gate|mews|close|trail|trl|turnpike|tpke|pike|bridge|wall|broadway|expressway|loop|alley)\b(?!\s*:)|^\s(?:corporation|corp|company|llc|l\.l\.c|limited|lp|llp|public benefit)\b/iu;
/** Cities whose name is also a word of an address block ("Mobile: 555 0100"). */
const ALSO_WORDS = new Set(["mobile", "nice", "reading", "bath", "split", "orange", "of", "most", "sale"]);
/** The places a text names anywhere, each a city, a state or a country, never a street's name. */
function placesNamed(raw: string): Place[] {
  // Two parts of a line that touch: "Boise, ID 83702, USALondon: 1 Mill Lane".
  const t = raw.replace(/(USA|UK|\d)(?=\p{Lu}\p{Ll}{2})/gu, "$1 ");
  const out: Place[] = [];
  const ws = [...t.matchAll(/\p{L}[\p{L}'’-]*\.?/gu)];
  for (let i = 0; i < ws.length; i++) {
    if (!/^\p{Lu}/u.test(ws[i][0])) continue;
    for (let n = Math.min(4, ws.length - i); n >= 1; n--) {
      const last = ws[i + n - 1];
      const end = last.index + last[0].length;
      const words = t.slice(ws[i].index, end).replace(/\.$/, "");
      if (/[^\p{L}\s.'’-]|\s{2}/u.test(words)) continue;
      const k = geoKey(words);
      const p = placeOfName(words, k);
      if (!p) continue;
      const rest = t.slice(end);
      i += n - 1;
      if (!NAMES_STREET.test(rest) && !ALSO_WORDS.has(k)) out.push(p);
      break;
    }
  }
  // "Smallton, ID": a town nobody listed, by its state's letters. "NE" is as often a side of town.
  for (const m of t.matchAll(/\p{L},\s*([A-Z]{2})\b(?!\.)/gu)) {
    const r = m[1] === "NE" ? [] : regionsNamed(m[1]);
    if (r.length === 1) out.push(make(null, r[0].region, r[0].country));
  }
  return out;
}
function placeOfName(words: string, k: string): Place | null {
  if (SHORT[k]) return lonePlace(SHORT[k]) ?? make(SHORT[k], "District of Columbia", "United States");
  if (words.length <= 3 && !/^(?:USA?|UK|UAE)$/.test(words)) return null;
  const city = cityNamed(words);
  if (city) return make(nice(words), city.region, city.country);
  if (ABROAD.has(k)) return { text: nice(words), city: nice(words), region: null, country: "" };
  const land = countryNamed(words);
  if (land && !regionsNamed(words).length) return make(null, null, land);
  const r = regionsNamed(words);
  return r.length ? make(null, r[0].region, r[0].country) : null;
}
/** "U.K." as "UK", so that it reads as the place it is. */
const plainUk = (t: string) => (/U\.\s?K/.test(t) ? t.replace(/(?<![\p{L}.])U\.\s?K(?:\.|(?!\p{L}))/gu, "UK") : t);
/** Another place than the address's own that a text names. Its own town goes first: "West Hartford" is not Hartford too. */
const otherNamed = (t: string, own: readonly Place[]): Place | undefined => {
  let rest = plainUk(t);
  for (const a of own) if (a.city) rest = rest.replace(new RegExp(`(?<![\\p{L}])${a.city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}(?![\\p{L}])`, "giu"), "0");
  return placesNamed(rest).find((p) => own.every((a) => elsewhere(a, p)));
};
/** Whether a place named beside an address is somewhere else than the address. A city's name alone is matched as a name: "Paris, TX 75460" names no other place. */
function elsewhere(a: Place, p: Place): boolean {
  const ka = a.city ? geoKey(a.city) : "", kp = p.city ? geoKey(p.city) : "";
  if (kp && kp === ka) return false;
  // "New York" and "Washington" are a city and a state, "Georgia" a state and a country.
  const said = geoKey(p.city ?? p.region ?? p.country);
  if ([a.region, a.country, a.city].some((x) => x && geoKey(x) === said)) return false;
  if (!kp && !p.region) return p.country !== a.country;
  if (p.country !== a.country) return true;
  if (kp && ka) return true;
  return !!a.region && !!p.region && a.region !== p.region;
}
const WAY = String.raw`(?:street|str?|avenue|ave?|road|rd|boulevard|blvd|lane|ln|drive|dr|way|highway|hwy|parkway|pkwy|plaza|court|ct|square|sq|place|pl|terrace|circle|cir|row|trail|pike|broadway|loop|alley|building|tower|center|centre)`;
/** "Hauptstr. 5, 99999 Kleinstadt": a code before its town, as much of Europe writes it, whether or not the town is known. Never "Suite 4, 1200 Lamar Blvd". */
const CODE_FIRST = new RegExp(String.raw`[,|•·;:]\s*(?:[A-Z]{1,2}-)?\d{4,5}\s+(?!(?:(?:[\p{L}.'’-]+|\d+(?:st|nd|rd|th))\s+){0,4}${WAY}\b)\p{Lu}[\p{L}-]{2,}`, "iu");
/** A street as it is written abroad, with its number, in a town no list may know: "Kleinstadt, ul. Mokra 5", "Torstr. 5", "4 Rue Basse". */
const STREET_ABROAD = /(?<![\p{L}])(?:ul\.|ulica|al\.|\p{Lu}[\p{L}-]*\s?(?:stra(?:ß|ss)e|str\.|straat|gatan|gata|vägen|vej|veien|gade|platz|allee|weg|laan|gracht|plein|kade|katu|tie|utca))\s[^,;|•·]{0,40}?\d{1,4}(?!\d)|(?<!\p{L})\d{1,4}(?:\s?bis)?,?\s(?:rue|quai|chemin|place\s(?:de|du|des)|boulevard\s(?:de|du|des))\s\p{Lu}/u;
/** An address where English is written: beside it, a street or a code in another country's way is another office. */
const ENGLISH = new Set(["United States", "United Kingdom", "Canada", "Australia"]);
const writtenAbroad = (a: Place, t: string): boolean => ENGLISH.has(a.country) && (CODE_FIRST.test(t) || (a.country !== "Canada" && STREET_ABROAD.test(t)));
/** A part of a line that is a street with its number: "12 Oak St, ...", "Berlin: Torstrasse 5, ...". */
const STREET_PART = /^(?:[^:\d]{2,40}:\s*){0,2}(?:\d{1,5}[a-z]?\s+(?:[nsew]\.?\s+)?\p{Lu}[\p{L}.'’-]+|\p{Lu}[\p{L}.'’ -]{2,40}\s\d{1,4}[a-z]?\s*(?:,|$))/iu;
const NO_STREET = /\b(?:tel|telephone|phone|fax|call|text|mobile|cell|copyright|suite|ste|floor|level|unit|room|licen[cs]e|lic|no|ein|abn|acn|vat|reg|est|since|hours?|mon|tues?|wed|thurs?|fri|sat|sun|box|days?|years?|am|pm)\b|©|\b(?:19|20)\d\d\b/i;
/** Two parts of one line that are each a street with its number, or a code before a town beside another address. */
const twoStreets = (t: string): boolean =>
  new Set(
    t
      .split(/\s*[|│•·▪●*~+;/]\s*|\s[–—-]\s|(?<=\d{4})\.\s+/)
      .filter((x) => STREET_PART.test(x))
      .map((x) => x.replace(/^(?:[^:\d]{2,40}:\s*){0,2}/, "").replace(/,.*$/, ""))
      .filter((x) => !NO_STREET.test(x))
      .map((x) => geoKey(x)),
  ).size > 1;

/** Where each post code of a text ends, with the letters or figures that say its district. */
function codesIn(t: string): { end: number; area: string }[] {
  const out: { end: number; area: string }[] = [];
  const all = (re: RegExp, area: (m: RegExpExecArray) => string | null) => {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
    for (let m = g.exec(t); m; m = g.exec(t)) {
      const x = area(m);
      if (x) out.push({ end: m.index + m[0].length, area: x });
    }
  };
  // Any five figures behind a state's name or letters, as one address may end where the next one starts.
  all(US_ZIP, (m) => (m[1].split(" ").some((_, k, ws) => regionsNamed(ws.slice(k).join(" ")).some((r) => r.country === "United States")) ? `us ${m[2].slice(0, 3)}` : null));
  if (/[A-Z]\d/.test(t)) {
    all(CA_POST, (m) => `ca ${/[A-Z]\d[A-Z][\s-]?\d[A-Z]\d$/.exec(m[0])?.[0][0] ?? ""}`);
    all(new RegExp(UK_POST.source.replace(/\\b$/, "(?![A-Z](?![a-z]))")), (m) => `uk ${/^[A-Z]+/.exec(m[0])?.[0] ?? ""}`);
  }
  all(AU_POST, (m) => `au ${m[2].slice(0, 2)}`);
  return out.sort((x, y) => x.end - y.end);
}
/**
 * The postal address in a short text (a line, or a few joined with commas), or null. When the text holds a second address or
 * names a second place, `other` says so ("London: 1 Mill Lane, London EC1A 1BB • Austin: 12 Oak St, Austin, TX 78701").
 */
export function addressIn(raw: string): Address | null {
  const a = firstAddress(raw);
  if (!a) return null;
  const t = raw.replace(/\s+/g, " ").slice(0, 400);
  const codes = codesIn(t);
  if (codes.length > 1) {
    let from = 0;
    const each = codes.map((c) => {
      const x = firstAddress(t.slice(from, c.end));
      from = c.end;
      return { place: x?.place ?? null, area: c.area };
    });
    for (const x of each)
      for (const y of each) {
        if (x === y) continue;
        const known = !!x.place?.city && !!y.place?.city;
        if (known ? !samePlace(x.place!, y.place!) : x.area !== y.area) return { ...a, other: [x.place, y.place].find((p) => p && p.text !== a.place.text) ?? SOMEWHERE };
      }
  }
  const other = otherNamed(t, [a.place]) ?? (twoStreets(t) || writtenAbroad(a.place, t) ? SOMEWHERE : undefined);
  // What stands behind the first 400 letters was not looked at: an address is never that long.
  return other || raw.length > 400 ? { ...a, other: other ?? SOMEWHERE } : a;
}
function firstAddress(raw: string): Address | null {
  // Every address there is has a number in it: most lines of a page have none, and are done here.
  if (!/\d/.test(raw)) return null;
  const t = raw.replace(/\s+/g, " ").slice(0, 400);
  const mailed = () => MAILDROPS.test(t) || MAILBOX.test(t) || EXAMPLE.test(t);
  US_ZIP.lastIndex = 0;
  if (/\d{5}/.test(t)) for (let m = US_ZIP.exec(t); m; m = US_ZIP.exec(t)) {
    // "Santa Fe New Mexico 87501": the state is the last words before the zip.
    const ws = m[1].split(" ");
    for (let k = 0; k < ws.length; k++) {
      const st = ws.slice(k).join(" ");
      const r = regionsNamed(st).find((x) => x.country === "United States");
      if (!r || (st.length === 2 && st !== st.toUpperCase())) continue;
      const city = cityBefore(t.slice(0, m.index) + (k ? ` ${ws.slice(0, k).join(" ")}` : ""));
      const p = city ? pairPlace(city, st, "United States", m[2]) : null;
      return { place: p ?? make(null, r.region, "United States"), mail: mailed() || !zipFits(r.region, m[2]) };
    }
    US_ZIP.lastIndex = m.index + 1;
  }
  const coded = /[A-Z]\d/.test(t);
  const ca = coded ? CA_POST.exec(t) : null;
  if (ca) {
    const r = regionsNamed(ca[1]).find((x) => x.country === "Canada");
    if (r) {
      const city = cityBefore(t.slice(0, ca.index));
      return { place: (city && pairPlace(city, ca[1], "Canada")) || make(null, r.region, "Canada"), mail: mailed() };
    }
  }
  const au = /\d{4}/.test(t) ? AU_POST.exec(t) : null;
  if (au) {
    const r = regionsNamed(au[1]).find((x) => x.country === "Australia");
    if (r) {
      const city = cityBefore(t.slice(0, au.index));
      return { place: (city && pairPlace(city, au[1], "Australia", au[2])) || make(null, r.region, "Australia"), mail: mailed() };
    }
  }
  const uk = coded ? UK_POST.exec(t) : null;
  if (uk) {
    // The post town: the known city named last before the code ("9 Mill Lane, Leeds LS1 4AB").
    let town: string | null = null;
    for (const w of t.slice(0, uk.index).split(/[,|]\s*|\s+/).filter(Boolean)) if (cityNamed(w)?.country === "United Kingdom") town = w;
    return { place: make(town ? nice(town) : null, town ? cityNamed(town)!.region : null, "United Kingdom"), mail: mailed() };
  }
  const ie = coded ? EIRCODE.exec(t) : null;
  if (ie && /\bireland\b|\bdublin\b|\bcork\b|\bgalway\b|\blimerick\b|\bco\.? /i.test(t)) {
    const town = ["Dublin", "Cork", "Galway", "Limerick"].find((x) => new RegExp(`\\b${x}\\b`, "i").test(t));
    return { place: make(town ?? null, null, "Ireland"), mail: mailed() };
  }
  // Elsewhere: a street or a post code (a number) and the country named last, "Keizersgracht 12, 1015 CN Amsterdam, Netherlands".
  const land = /[,\s]\s*(\p{Lu}[\p{L}\s.]{2,24})\.?$/u.exec(t);
  const country = land ? countryNamed(land[1].trim()) ?? countryNamed(land[1].trim().split(" ").pop()!) : null;
  if (country && /\d/.test(t) && country !== "United States") {
    let town: string | null = null;
    for (const w of t.slice(0, land!.index).split(/[,|]\s*|\s+/).filter(Boolean)) if (cityNamed(w)?.country === country) town = w;
    return { place: make(town ? nice(town) : null, town ? cityNamed(town)!.region : null, country), mail: mailed() };
  }
  return null;
}

/* ---------- the company as the subject ---------- */

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SUFFIX = /[\s,]+(?:inc|llc|ltd|limited|corp|corporation|co|company|plc|gmbh|pty(?: ltd)?|pbc|llp|lp|s\.?a|b\.?v)\.?$/i;
/** The company's name as a pattern: the name without its legal ending, a trademark sign and an owner's s allowed behind it. "" when the name says nothing. */
export function namePattern(name: string | null | undefined): string {
  let n = String(name ?? "").replace(/\s*\([^)]*\)\s*/g, " ").replace(/[®™©]/g, "").trim();
  for (let i = 0; i < 2; i++) n = n.replace(SUFFIX, "").trim();
  n = n.replace(/^the\s+/i, "");
  if (n.replace(/[^\p{L}\p{N}]/gu, "").length < 2) return "";
  return `(?:the\\s+)?${n.split(/\s+/).slice(0, 8).map(esc).join("[\\s-]+")}[®™]?(?:,?\\s+(?:inc|llc|ltd|corp|co|pbc)\\.?)?`;
}

const HQ_WORD = String.raw`(?:head\s?quarters|hq|head office|home office|main office|corporate offices?)`;
const WIDE = String.raw`(?:corporate|company|global|world|worldwide|main|international|new|brand[- ]new|official|own)`;
const OURS = "our (?:company|firm|team|agency|studio|business|organi[sz]ation|non-?profit|charity|practice|start-?up)|the company";

/**
 * Before the company's name, a word that makes somebody else the subject: "the founder of Acme is based in Austin", "VP Sales at
 * Acme, based in Austin", "Norwood Dental and Acme have 4,000 employees". Nothing before that word ("At Acme, we ...") is fine.
 */
export const NOT_SUBJECT =
  String.raw`(?<!\S\s{1,3}(?:of|by|at|and|or|with|to|for|from|in|into|on|behind|inside|like|than|through|via|versus|vs\.?|between|under|alongside|including|plus|&|\+|joins?|joined|joining|leaves?|left|leaving|owns?|owned|acquires?|acquired|acquiring|buys?|bought|buying|leads?|led|leading|runs?|ran|running|(?:co-?)?found(?:s|ed|ing)|start(?:s|ed|ing)|buil(?:t|ds?|ding)|advis(?:es|ed|ing)|back(?:s|ed|ing)?|help(?:s|ed|ing)?|serv(?:es?|ed|ing))\s{1,3}(?:the\s{1,3})?)` +
  String.raw`(?<!\b(?:before|joining|leaving)\s{1,3}(?:the\s{1,3})?)`;
/** A question, or a case put: "If we are based in Denver, how do we meet?" says nothing. */
export const supposes = (sentence: string): boolean => /\?["”')\s]*$/.test(sentence) || /\b(?:if|whether|unless)\s+(?:we|our|the)\b/i.test(sentence);

/** "We are", "Acme is": the company as the subject of a sentence, its name as one, and its name anywhere (`plain`). Empty when the name says nothing. */
export function subjectOf(names: Names): { subj: string; name: string; plain: string } {
  const each = [...new Set(names.map(namePattern).filter(Boolean))].sort((a, b) => b.length - a.length).slice(0, 4);
  const name = each.length > 1 ? `(?:${each.join("|")})` : each[0] ?? "";
  return { subj: `(?:we|${NOT_SUBJECT}(?:${OURS}${name ? `|${name}` : ""}))`, name: name ? `(?:${NOT_SUBJECT}${name})` : "", plain: name };
}
/** The names a company goes by: Merlin's own, and the one its site gives itself (og:site_name, its data). */
export type Names = readonly (string | null | undefined)[];

interface Patterns {
  called: RegExp[];
  based: RegExp[];
  /** Each gives the words before "-based". */
  dash: RegExp[];
  nation: RegExp[];
  name: string;
  /** The company's name in what was matched. */
  own: RegExp | null;
}
const kept = fewKept<Patterns>();
const patternsFor = (names: Names): Patterns => kept.of(names.join("|"), () => makePatterns(names));
function makePatterns(names: Names): Patterns {
  const { subj, name } = subjectOf(names);
  const own = `(?:our${name ? `|${name}['’]s?` : ""}|the company['’]s)`;
  const L = String.raw`(?<![\p{L}\p{N}'’])`;
  // Today: "was headquartered in" is where it no longer is.
  const is = String.raw`(?:\s+(?:is|are|has been|have been|remains?)|['’]re)`;
  // What may stand between "we are" and "based": "a small, remote-first team". Never another name ("a partner of Foo based in").
  const kind = String.raw`(?:\s+(?:a|an|the)\s(?:(?!\b(?:of|for|with|to|by|from|at|and|that|which|who)\s)[^.,;:!?"“”]){1,70}?)?`;
  const now = String.raw`(?:\s+(?:proudly|currently|now|also|still|and))?`;
  const u = "iu";
  const p: Patterns = {
    name,
    own: name ? new RegExp(name, u) : null,
    called: [
      new RegExp(`${L}${subj}${is}${kind}${now}\\s+headquartered\\s+(?:in|at|near|out of)\\s+(.{2,120})`, u),
      new RegExp(`^(?:proudly\\s+)?headquartered\\s+(?:in|at|near)\\s+(.{2,60}?),\\s+(?:${subj})${"(?![\\p{L}\\p{N}])"}`, u),
      new RegExp(`(?<!\\b(?:clos(?:e|es|ed|ing)|left|leav(?:e|es|ing)|vacat(?:es?|ed|ing)|sold|shut|outgr[eo]w|lost)\\s{1,3}(?:down\\s{1,3})?)${L}${own}\\s+(?:${WIDE}\\s+)*${HQ_WORD}\\s*(?:is|are|,)?\\s*(?:located\\s+|based\\s+)?(?:in|at)\\s+(.{2,120})`, u),
      ...(name ? [new RegExp(`${L}${name}\\s*,?\\s*(?:\\([^)]{1,40}\\)\\s*)?(?:,\\s*(?:a|an)\\s[^.,;:]{1,60}?)?,?\\s+(?:is\\s+)?headquartered\\s+(?:in|at|near)\\s+(.{2,120})`, u)] : []),
      // "We are a design studio with headquarters in Denver", never "We work with Larkfield, a company with headquarters in Houston".
      new RegExp(`^${subj}(?:${is}\\s+(?:a|an|the)\\s(?:(?!\\b(?:of|for|with|to|by|from|at|and|that|which|who)\\s)[^.,;:!?"“”]){1,70}?|(?![\\p{L}\\p{N}]))?,?\\s+with\\s+(?:(?:its|our)\\s+)?(?:${WIDE}\\s+)*(?:headquarters|hq|head office)\\s+(?:based\\s+)?in\\s+(.{2,120})`, u),
      new RegExp(`^${subj}(?![\\p{L}\\p{N}])[^.;:!?"“”]{0,90}?\\s+with\\s+our\\s+(?:${WIDE}\\s+)*(?:headquarters|hq|head office)\\s+(?:based\\s+)?in\\s+(.{2,120})`, u),
    ],
    based: [
      new RegExp(`${L}${subj}${is}${kind}${now}\\s+(?:based|located)\\s+(?:in|out of|near|at)\\s+(.{2,120})`, u),
      new RegExp(`^(?:proudly\\s+)?(?:based|located)\\s+(?:in|out of)\\s+(.{2,60}?),\\s+(?:${subj})${"(?![\\p{L}\\p{N}])"}`, u),
      ...(name ? [new RegExp(`${L}${name}\\s*,\\s*(?:(?:a|an)\\s[^.,;:]{1,60}?,?\\s+)?(?:based|located)\\s+(?:in|out of)\\s+(.{2,120})`, u)] : []),
      // A plant, a lab or a campus may be one of several places.
      new RegExp(`${L}our\\s+(?:office|studio|workshop)\\s+is\\s+(?:located\\s+)?in\\s+(.{2,120})`, u),
    ],
    dash: [
      new RegExp(`${L}${subj}(?:${is}|\\s*[,–—-]|\\s*\\()\\s+(?:proud to be\\s+)?(?:a|an|the)\\s+((?:[\\p{L}\\p{N}-]+,?\\s+){0,7}?[\\p{L}.'’]+)-based\\s+(\\p{L}+)`, u),
    ],
    nation: [
      new RegExp(`${L}${subj}(?:${is}|\\s*,|\\s*[–—-]|\\s+as)\\s+(?:proud to be\\s+|proudly\\s+)?(?:a|an|the)\\s+((?:[\\p{L}\\p{N}-]+,?\\s+){1,9}?)(?:compan(?:y|ies)|charit(?:y|ies)|start-?up|business|brand|agency|firm|non-?profit|not-for-profit|organi[sz]ation|manufacturer|studio|social enterprise|consultancy|publisher|retailer|maker)(?![\\p{L}\\p{N}])`, u),
    ],
  };
  return p;
}

const NATIONS: Record<string, string> = {
  american: "United States", us: "United States", "u.s.": "United States", usa: "United States", british: "United Kingdom", uk: "United Kingdom", english: "United Kingdom", scottish: "United Kingdom", welsh: "United Kingdom",
  canadian: "Canada", australian: "Australia", "new zealand": "New Zealand", kiwi: "New Zealand", irish: "Ireland", german: "Germany", french: "France", spanish: "Spain", italian: "Italy", dutch: "Netherlands", belgian: "Belgium", swiss: "Switzerland",
  austrian: "Austria", swedish: "Sweden", norwegian: "Norway", danish: "Denmark", finnish: "Finland", icelandic: "Iceland", portuguese: "Portugal", polish: "Poland", czech: "Czech Republic", romanian: "Romania", hungarian: "Hungary", greek: "Greece",
  estonian: "Estonia", latvian: "Latvia", lithuanian: "Lithuania", ukrainian: "Ukraine", israeli: "Israel", indian: "India", singaporean: "Singapore", japanese: "Japan", korean: "South Korea", mexican: "Mexico", brazilian: "Brazil", "south african": "South Africa",
};
/** Words behind a nationality that make it a taste, a language or a market, not a home ("an American football club", "a French food brand"). */
const NOT_HOME = /\b(?:football|food|restaurant|cuisine|cooking|kitchen|language|wine|cheese|history|studies|style|inspired|market|markets|customers|consumers|focused|speaking|listed|traded|registered|owned|backed|funded|accredited|certified|made)\b/i;
/** The nouns a "-based" may stand before when it speaks of something else than the company. */
const NOT_US = /^(?:support|customers?|clients?|staff|employees?|agents?|teams?|talent|users?|investors?|partners?|suppliers?|data|servers?|hosting|approach|pricing|learning|care|solution|solutions|evidence)$/i;

/** A line that quotes someone: "we" in it is not the company. */
export const QUOTED = /^[\s]*["“”«']|[“”]/;
/** Under a quote stands who said it. */
const SAID = /\b(?:ceo|coo|cfo|cto|cmo|founder|owner|president|director|manager|head|vp|lead|partner)\b.{0,60}(?:,|\bat\b|@|\||[–—-])/i;
/** First words of a sentence about the job, never of who said something ("You will report to our CEO, ...", "Partner with the founder, ..."), when a small letter follows. */
const JOB_LINE = new Set(
  ("you your we our the this these as it its they there if and or in to for with on report reports reporting work working works join joining leading manage managing help helping build building act acting " +
    "serve serving support supporting drive driving develop create own oversee collaborate coordinate ensure provide define set establish").split(" "),
);
const JOB_VERB = /^(?:lead|partner|direct)\s+(?:with|the|our|a|an|and|all|on|to)\b/i;
/** Whether a line says who said the words above it: "Vera Tran, VP Sales at Birchwell". */
export function saysWho(line: string): boolean {
  if (line.length >= 90 || !SAID.test(line) || JOB_VERB.test(line)) return false;
  const m = /^(\p{L}+)\s+(\p{L})/u.exec(line);
  return !(m && JOB_LINE.has(m[1].toLowerCase()) && m[2] !== m[2].toUpperCase());
}

export const sentencesOf = (text: string): string[] =>
  text
    .slice(0, 6_000)
    .split(/(?<=[.!?])\s+(?=[\p{Lu}\d“"(])/u)
    // "St. Louis", "U.S. company", "Inc. is": the full stop of a short word ends nothing.
    .reduce<string[]>((out, s) => {
      const last = out[out.length - 1];
      if (last && /(?:\b(?:st|ft|mt|inc|ltd|llc|corp|co|dr|mr|ms|mrs|jr|sr|vs|no)|\b[a-z]\.[a-z])\.$/i.test(last)) out[out.length - 1] = `${last} ${s}`;
      else out.push(s);
      return out;
    }, [])
    .slice(0, 80);

export interface Said {
  place: Place;
  how: "called" | "based" | "nation";
  /** The words name the company itself, or stand in the page's own footer or contact block. */
  own?: true;
  /** A label alone ("Headquarters: Denver"), in a part of the page that may be about somebody else. */
  bare?: true;
}
/** "Larkfield Energy, a division of Kestrel Bio, headquartered in Reno": whose headquarters it is can be read two ways. */
const INSIDE_ANOTHER = /\b(?:part|division|subsidiary|member|customer|client|partner|arm|unit|affiliate|brand|spin-?off)\s+of\b[^,]*,\s*(?:headquartered|based|located)\b/iu;
/** Where it was, not where it is: "was headquartered in Leeds until 2015", "formerly based in Reno". */
const WAS = /\b(?:was|were|had\s+been|used\s+to\s+be|formerly|previously|once|originally|initially)\s+(?:[\p{L}]+\s+)?(?:headquartered|based|located)\b|\b(?:headquarter(?:s|ed)|based|located|office)\b[^.;!?]{0,120}\b(?:until|till|up\s+to|before)\s+(?:[\p{L}]+\s+)?(?:19|20)\d\d\b/iu;
/**
 * What one sentence says of where the company is. `quoted`: the sentence is someone's words (a testimonial), so only the
 * company's own name counts as its subject. Null when it names none, or several.
 */
export function placeSaid(sentence: string, names: Names, quoted = false): Said | null {
  if (sentence.length < 8 || sentence.length > 700) return null;
  if (!/headquarter|\bhq\b|based|located|head office|main office|home office|corporate office/i.test(sentence) && !NATION_HINT.test(sentence)) return null;
  if (supposes(sentence) || WAS.test(sentence)) return null;
  const p = patternsFor(names);
  const named = (m: RegExpExecArray): { own?: true } => (p.own?.test(m[0]) ? { own: true } : {});
  const mine = (m: RegExpExecArray) => !quoted || (!!p.name && new RegExp(p.name, "iu").test(m[0]) && !/^\W*(?:we|our)\b/i.test(m[0]));
  for (const re of p.called) {
    const m = re.exec(sentence);
    if (!m || !mine(m) || INSIDE_ANOTHER.test(m[0])) continue;
    const at = onePlace(m[1]);
    if (at) return { place: at, how: "called", ...named(m) };
  }
  for (const re of p.based) {
    const m = re.exec(sentence);
    if (!m || !mine(m)) continue;
    const at = onePlace(m[1]);
    if (at) return { place: at, how: "based", ...named(m) };
  }
  for (const re of p.dash) {
    const m = re.exec(sentence);
    if (!m || !mine(m) || NOT_US.test(m[2])) continue;
    // The place is the end of the words before "-based": "fast-growing, New York City" gives New York.
    const ws = m[1].split(/\s+/);
    for (let k = Math.max(0, ws.length - 6); k < ws.length; k++) {
      const words = ws.slice(k).join(" ");
      if (!/^\p{Lu}/u.test(words)) continue;
      const at = placeAt(words);
      if (at && !at.rest.trim()) return { place: at.place, how: at.place.city || at.place.region ? "based" : "nation", ...named(m) };
    }
  }
  for (const re of p.nation) {
    const m = re.exec(sentence);
    if (!m || !mine(m) || NOT_HOME.test(m[1])) continue;
    const words = m[1].toLowerCase().replace(/,/g, " ").split(/\s+/).filter(Boolean);
    const found = new Set<string>();
    words.forEach((w, i) => {
      const two = `${w} ${words[i + 1] ?? ""}`.trim();
      const c = NATIONS[two] ?? (w === "us" && !/\bUS\b/.test(m[1]) ? undefined : NATIONS[w]);
      if (c) found.add(c);
    });
    if (found.size === 1) return { place: make(null, null, [...found][0]), how: "nation", ...named(m) };
  }
  return null;
}
/** "In 2021 we moved our headquarters to Austin, Texas": where the company went. A move still to come is none. */
export function movedTo(sentence: string, names: Names): Place | null {
  if (sentence.length > 700 || supposes(sentence) || /\b(?:will|plan(?:s|ned|ning)?|going\s+to|want|hope|soon|next\s+(?:year|month|spring|summer|fall|autumn|winter))\b/i.test(sentence)) return null;
  const m = new RegExp(`(?:^|(?<![\\p{L}\\p{N}'’])(?:${subjectOf(names).subj}|(?:our|its)\\s+(?:${WIDE}\\s+)*(?:${HQ_WORD}|offices?|team|home))(?:\\s+(?:has|have|also|then|later|recently|officially|finally|soon))*\\s+)(?:mov|relocat)(?:e|es|ed|ing)(?![\\p{L}])([^.;:!?]{0,90})`, "iu").exec(sentence);
  if (!m) return null;
  for (const to of m[1].matchAll(/\s(?:to|into|in)\s+/g)) {
    const at = onePlace(m[1].slice(to.index + to[0].length));
    if (at) return at;
  }
  return null;
}
const NATION_HINT = new RegExp(`(?<![\\p{L}])(?:${Object.keys(NATIONS).map(esc).join("|")})(?![\\p{L}])`, "iu");

/* ---------- a page ---------- */

/** What one page gives. `several`: it lists more than one address or office, so only a place called the headquarters can stand. */
export interface PagePlaces {
  said: Said[];
  data: Place[];
  footer: Place[];
  contact: Place[];
  several: boolean;
  /** Where it says it moved to, whenever that was. */
  moved: Place[];
  /** What a "Headquarters" label gives when that is no place known here: the address beside it may be another office's. */
  unread?: string[];
}

const LABEL = new RegExp(`^(?:(?:our|${WIDE})\\s+)*${HQ_WORD}\\s*(?:address|location)?\\s*(?:is\\s+(?:located\\s+)?(?:at|in))?\\s*:?$`, "i");
const LABELLED = new RegExp(`^(?:(?:our|${WIDE})\\s+)*${HQ_WORD}\\s*(?:address|location)?\\s*(?:[:|–—-]|\\s(?:is|are)\\s+(?:located\\s+)?(?:at|in)\\s)\\s*(.{3,200})$`, "i");
const MARKED = new RegExp(`^(.{3,90}?)\\s*(?:[([|,:–—-]\\s*)?(?:${WIDE}\\s+)*(?:headquarters|hq|head office)\\s*[)\\]]?$`, "i");
/** "US headquarters", "European HQ": one of several, never the main one. */
const REGIONAL = /\b(?:u\.?s\.?a?|us|uk|u\.?k\.?|american?|north american?|latin american?|european?|emea|apac|asian?|asia[- ]pacific|australian?|canadian?|indian?|regional|eu|nordic|dach|middle east(?:ern)?|west coast|east coast)\s+(?:headquarters|hq|head office)/i;

/* What says that a company has another place, beside a place's own name. */
const AMERICA = String.raw`(?:usa?|u\.s\.(?:a\.?)?|united states(?: of america)?|america)`;
const REGIONS = String.raw`(?:u\.?k\.?|eu|e\.u\.|europe(?:an)?|emea|apac|latam|mena|dach|benelux|nordics?|asian?|asia[- ]pacific|middle east(?:ern)?|africa|oceania|(?:north|south|latin|central) america[ns]?|(?:the )?americas|american|international|overseas)`;
/** (Alone, "English" and "German" are languages to pick.) */
const NATIONAL = Object.keys(NATIONS).map(esc).join("|");
const REGION_START = String.raw`(?:^|[|•·,;:/–—-]\s*|\b(?:our|the)\s+)`;
/** "US office", "EU office", "North American headquarters": one of several. */
const REGION_OFFICE = new RegExp(String.raw`${REGION_START}(?:${AMERICA}|${REGIONS}|${NATIONAL})\s+(?:(?:main|sales|corporate|regional|head)\s+)?(?:offices?|headquarters|hq|address|location|branch|hub)(?![\p{L}])`, "iu");
/** "EMEA: ...", "US: 12 Oak St": a region as a label. */
const REGION_COLON = new RegExp(String.raw`(?:^|[|•·;]\s*)(?:${AMERICA}|${REGIONS})\s*:`, "iu");
const REGION_ALONE = new RegExp(String.raw`^${REGIONS}$`, "iu");
/** Right above or in front of an address. */
const REGION_HEAD = new RegExp(String.raw`^(?:${AMERICA}|${REGIONS})\s*(?:[:,|–—-]|$)`, "iu");
/** "Contact us" names no country. */
const noUs = (t: string) => t.replace(/\b(?:us|Us)\b/g, "we").trim();
const regional = (raw: string): boolean => ((t) => REGION_OFFICE.test(t) || REGION_COLON.test(t))(noUs(raw));

/** The phone codes of countries whose addresses are read here. */
const DIAL: Record<string, string> = {
  "United States": "1", Canada: "1", "United Kingdom": "44", Ireland: "353", Germany: "49", France: "33", Spain: "34", Italy: "39", Netherlands: "31", Belgium: "32", Switzerland: "41", Austria: "43", Sweden: "46", Norway: "47", Denmark: "45", Finland: "358",
  Portugal: "351", Poland: "48", "Czech Republic": "420", Estonia: "372", Israel: "972", India: "91", Singapore: "65", Japan: "81", Australia: "61", "New Zealand": "64", Mexico: "52", Brazil: "55",
};
/** A phone number with another country's code than the address's. "+500 clients" is no number, and +1 beside an address abroad says nothing. */
function phoneElsewhere(t: string, found: readonly Place[]): boolean {
  for (const m of t.matchAll(/(?<![\d\p{L}])(?:\+|00(?=[2-9]))\s?\(?(\d[\d\s().\/-]{7,20})/gu)) {
    const n = m[1].replace(/\D/g, "");
    if (n.length < 8 || n.length > 15 || n[0] === "1") continue;
    if (found.every((a) => Object.hasOwn(DIAL, a.country) && !n.startsWith(DIAL[a.country]))) return true;
  }
  return false;
}
const OTHER_ALPHABET = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Greek}\p{Script=Thai}\p{Script=Devanagari}\p{Script=Armenian}\p{Script=Georgian}]/gu;
/** An address in another alphabet beside one in a country that writes in this one. A language to pick ("日本語") has no number. */
const alphabetElsewhere = (t: string, found: readonly Place[]): boolean =>
  /\d/.test(t.replace(/(?<!\d)(?:19|20)\d\d(?!\d)/g, "")) && (t.match(OTHER_ALPHABET)?.length ?? 0) >= 3 && found.every((a) => Object.hasOwn(DIAL, a.country) && !/^(?:Japan|Israel|India|Singapore)$/.test(a.country));

/** Words before "office" that make it a kind of office, and words under "Headquarters" that are no town. */
const NO_TOWN =
  /\b(?:our|the|an?|main|head|home|corporate|company|post|back|front|box|business|leasing|sales|admin\w*|executive|registered|principal|medical|dental|law|legal|regional|field|local|new|visit|contact|find|call|e-?mail|phone|tel|telephone|fax|general|central|support|press|media|billing|program|project|management|hr|finance|it|microsoft|google|open|opening|oval|virtual|remote|remotely|your|by|in|at|to|about|learn|more|view|see|get|map|maps|directions|team|careers|jobs|hours|monday|tuesday|wednesday|thursday|friday|saturday|sunday|worldwide|global|globally|distributed|anywhere|everywhere|founded|founders?|employees|industry|industries|website|size|type|revenue|ceo|products?|services|follow|read|address|locations?|offices?|headquarters|hq|private|public|status|year|key|people|investors?|funding|stage|sector|markets?|customers?|partners?|online|inquiries|enquiries|human|resources|property|patient|student|city|county|state|union|ticket|principal's|president's|and|or|of all)\b/i;
/** A town by its look alone: one to three words that each open with a capital, none of them a kind of thing. */
const townLike = (s: string): boolean => cityLike(s) && !NO_TOWN.test(s) && s.split(/\s+/).length <= 3 && s.split(/\s+/).every((w) => /^\p{Lu}/u.test(w) || SMALL.has(w.toLowerCase()));
/** "Smallville office": a town nobody listed, with the word that makes it one of the company's. */
function officeElsewhere(t: string, found: readonly Place[]): boolean {
  const own = found.flatMap((a) => [a.city, a.region, a.country]).filter((x): x is string => !!x).map(geoKey);
  return t.split(/\s*[|•·;,/]\s*/).some((x) => {
    const m = /^(.{3,40}?)\s+office\s*(?::.*)?$/iu.exec(x.trim());
    return !!m && townLike(m[1]) && !own.some((o) => geoKey(m[1]).includes(o));
  });
}
/** The town a "Headquarters" label gives in words no list here has: "Smallham", "5 Mill Lane, Smallham". */
const unreadTown = (text: string): string | null => text.split(/\s*[,|•·]\s*/).map((x) => x.replace(/^\(|[.)]$/g, "").trim()).find((x) => townLike(x) && !countryNamed(x)) ?? null;

const samePlace = (a: Place, b: Place) => a.country === b.country && (!a.region || !b.region || a.region === b.region) && (!a.city || !b.city || geoKey(a.city) === geoKey(b.city));
/** Of two readings of one place, the one that says more. */
const fuller = (a: Place, b: Place) => ((b.city ? 2 : 0) + (b.region ? 1 : 0) > (a.city ? 2 : 0) + (a.region ? 1 : 0) ? b : a);
/** Addresses read of one page: with more, it is a list of shops or offices, and none of them is the company's. */
const PLACES_READ = 50;
/** All one place: that place, in its fullest words. Two different ones: null. */
export function allOne(ps: readonly Place[]): Place | null {
  const seen = new Map<string, Place>();
  for (const p of ps) {
    seen.set(`${p.city ?? ""}|${p.region ?? ""}|${p.country}`, p);
    // So many different ones are a list of shops, not one place.
    if (seen.size > PLACES_READ) return null;
  }
  const each = [...seen.values()];
  if (!each.length) return null;
  let best = each[0];
  for (const p of each) {
    if (!each.every((q) => samePlace(p, q))) return null;
    best = fuller(best, p);
  }
  return best;
}

/** Who made the website, or runs it: their address may stand right under. */
const MADE_BY = /\b(?:web\s?site|site|web|page|theme|template)?\s*(?:design(?:ed)?|develop(?:ed|ment)|buil[dt]|made|created|crafted|maintained|managed|hosted|powered)(?:\s+(?:and|&)\s+(?:develop(?:ed|ment)|buil[dt]|maintained|hosted|design(?:ed)?|managed))?\s+(?:with\s+\S{1,12}\s+)?by\b|\b(?:web\s?site|site|web\s?design)\s*(?:by|:)\s|\bregistered\s+agent\b/i;
/** (Most lines have none of these words, and are done at once.) */
const madeBy = (t: string) => /\bby\b|\bagent\b|\b(?:site|website|design)\b/i.test(t) && MADE_BY.test(t);
interface Found {
  place: Place;
  mail: boolean;
  main: boolean;
  /** Its line names another place too: none of them is taken. */
  several?: true;
}
/** A company's own name is no place, whatever city stands in it ("Boston Software, 12 Oak St, Boise, ID 83702"). */
const unnamed = (t: string, ownName: RegExp | null) => (ownName ? t.replace(ownName, " ") : t);
/** Lines with a number or a list looked at for a second place: a page with more is no contact block, and says none. */
const LINES_READ = 300;
/** The other places the lines around an address name: "Berlin: Mill Lane 5" with a number in it, "Austin | Berlin | Tokyo", "London office". */
function otherLines(lines: readonly Line[], found: readonly Place[], ownName: RegExp | null): boolean {
  if (!found.length) return false;
  let looked = 0;
  return lines.some((l) => {
    if (l.text.length > 160) return false;
    if (++looked > LINES_READ && /\d/.test(l.text)) return true;
    const t = plainUk(unnamed(l.text, ownName));
    if (regional(t) || REGION_ALONE.test(t.trim()) || phoneElsewhere(t, found) || alphabetElsewhere(t, found) || officeElsewhere(t, found)) return true;
    // "Offices: Kraków, Poland": the word before the colon is a label.
    const parts = t.replace(/^[\p{L}\s]{2,30}:\s+/u, (x) => (placesNamed(x).length ? x : "")).split(/\s*(?:[|│•·▪●*~+/&,;:]|\s[–—-]\s|\band\b)\s*/).map((x) => x.replace(/\s+(?:office|studio|hub|hq|branch|headquarters)$/i, "").trim()).filter(Boolean);
    const list = parts.length > 0 && parts.every((x) => !!placeOfName(x, geoKey(x)) || /^[A-Z]{2}$/.test(x));
    return ((list || /\d/.test(t)) && !!otherNamed(t, found)) || found.some((a) => writtenAbroad(a, t));
  });
}
/** The addresses in a run of lines: a line that holds one, or up to four short ones in a row that make one. */
function addressesIn(lines: readonly Line[], ownName: RegExp | null): Found[] {
  const out: Found[] = [];
  let used = -1;
  let credit = -1;
  for (let i = 0; i < lines.length && out.length < PLACES_READ; i++) {
    // "Website by Birchwell Studio, 4 Mill St, Reno": the address there is theirs.
    if (lines[i].text.length < 200 && madeBy(lines[i].text)) credit = i;
    if (lines[i].text.length > 260 || i <= used || (credit >= 0 && i - credit < 4)) continue;
    for (let n = 1; n <= 5 && i + n <= lines.length; n++) {
      const part = lines.slice(i, i + n);
      if (part.some((l, k) => l.text.length > 260 || (k > 0 && madeBy(l.text)))) break;
      const text = part.map((l) => l.text).join(", ");
      if (text.length > 400) break;
      const a = addressIn(unnamed(text, ownName));
      if (!a) continue;
      // The line above is no part of the address when the other place stands in it and it has no number: the next line is read alone.
      if (a.other && n > 1 && !/\d/.test(lines[i].text)) break;
      // A street, a suite or a city must stand there: a state and a zip in a sentence is no address.
      const head = lines[i - 1]?.text ?? "";
      const label = NOT_MAIN.test(text) || (head.length < 60 && NOT_MAIN.test(head));
      const region = REGION_HEAD.test(noUs(text)) || regional(text) || (head.length < 60 && (REGION_HEAD.test(noUs(head)) || regional(head)));
      out.push({ place: a.place, mail: a.mail || label, main: !label, ...(a.other || region ? { several: true as const } : {}) });
      used = i + n - 1;
      break;
    }
  }
  return out;
}

/** The types that name a company or an organization ("Service" alone is something it sells). */
const ORG_LIKE = /(?:Organization|Corporation|Company|Business|NGO|Institution|Store|Agency|Brand|(?:Financial|Professional|Legal|Medical|Insurance|Accounting|Employment|Emergency)Service|Clinic|Dentist|Physician|Hospital|Attorney|Notary|Restaurant|Bakery|Brewery|Winery|School|University|Library|Hotel|Resort|Salon|Spa|Gym|Contractor|Electrician|Plumber|Studio)$/i;
const typed = (o: Record<string, unknown>) => typesOf(o).some((t) => ORG_LIKE.test(t));
const hostOf = (u: unknown): string => {
  try {
    return new URL(String(u)).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};
/** The site's own organization in the page's data: the one with the site's address or the company's name. One only. */
export function ownOrg(page: ReadPage, names: Names, site: string): Record<string, unknown> | null {
  const orgs = ownObjects(page.ld).filter(typed);
  const known = new Set([...names.map(squash), squash(site.split(".")[0])].filter((x) => x.length > 1));
  const mine = orgs.filter((o) => (site && (hostOf(o.url) === site || hostOf(o["@id"]) === site)) || known.has(squash(o.name)));
  return mine.find((o) => o.address) ?? mine[0] ?? null;
}
/** A name down to its letters: "Alderbrook Labs, Inc." and "alderbrooklabs" are one. */
const squash = (x: unknown) => {
  let n = String(x ?? "").replace(/[®™©]/g, "").trim();
  for (let i = 0; i < 2; i++) n = n.replace(SUFFIX, "").trim();
  return geoKey(n).replace(/\s+/g, "");
};
/** What the site calls its owner: og:site_name and its own organization's name, when they read like a name (at most five words) and not like a slogan. */
export function siteNames(page: ReadPage, site: string): string[] {
  const org = ownOrg(page, [], site);
  return [page.meta["og:site_name"], str(org?.name)].filter((n): n is string => !!n && n.length <= 50 && n.split(/\s+/).length <= 5 && !/[|:!?]/.test(n));
}
const str = (x: unknown) => (typeof x === "string" ? x.trim() : x && typeof x === "object" && typeof (x as { name?: unknown }).name === "string" ? String((x as { name: string }).name).trim() : "");
/** The places an organization's data gives as its address. */
export function dataPlaces(org: Record<string, unknown> | null): Place[] {
  if (!org) return [];
  const out: Place[] = [];
  for (const a of ([] as unknown[]).concat(org.address ?? []).slice(0, 12)) {
    if (typeof a === "string") {
      const r: Address | null = addressIn(a) ?? (placeAt(a) ? { place: placeAt(a)!.place, mail: false } : null);
      const more = r ? r.other ?? otherNamed(a, [r.place]) : undefined;
      if (r && !r.mail && !(MAILDROPS.test(a) || MAILBOX.test(a) || EXAMPLE.test(a))) out.push(r.place, ...(more ? [more] : []));
      continue;
    }
    if (!a || typeof a !== "object") continue;
    const o = a as Record<string, unknown>;
    const street = str(o.streetAddress), city = str(o.addressLocality), region = str(o.addressRegion), zip = str(o.postalCode), land = str(o.addressCountry);
    if (MAILDROPS.test(street) || MAILBOX.test(street) || str(o.postOfficeBoxNumber) || EXAMPLE.test(`${street}, ${city} ${zip}`)) continue;
    const country = countryNamed(land) ?? (/^[A-Z]{2}$/.test(land) ? ISO_LAND[land] ?? null : null);
    const p =
      (city && region && pairPlace(city, region, country, /^\d{4,5}$/.test(zip) ? zip : null)) ||
      (city && country && pairPlace(city, country)) ||
      (region && country && regionsNamed(region).some((r) => r.country === country) ? make(null, regionsNamed(region).find((r) => r.country === country)!.region, country) : null) ||
      (country && !city && !region ? make(null, null, country) : null) ||
      (city && !region && !country ? placeAt(city)?.place ?? null : null);
    if (p && !(p.country === "United States" && /^\d{5}/.test(zip) && !zipFits(p.region, zip))) {
      const more = otherNamed(street, [p]);
      out.push(p, ...(more ? [more] : []));
    }
  }
  return out;
}
const ISO_LAND: Record<string, string> = {
  US: "United States", GB: "United Kingdom", UK: "United Kingdom", CA: "Canada", AU: "Australia", NZ: "New Zealand", IE: "Ireland", DE: "Germany", FR: "France", ES: "Spain", IT: "Italy", NL: "Netherlands", BE: "Belgium", CH: "Switzerland", AT: "Austria",
  SE: "Sweden", NO: "Norway", DK: "Denmark", FI: "Finland", PT: "Portugal", PL: "Poland", CZ: "Czech Republic", RO: "Romania", HU: "Hungary", GR: "Greece", EE: "Estonia", LV: "Latvia", LT: "Lithuania", UA: "Ukraine", IL: "Israel", AE: "United Arab Emirates",
  SA: "Saudi Arabia", IN: "India", SG: "Singapore", JP: "Japan", KR: "South Korea", HK: "Hong Kong", CN: "China", MX: "Mexico", BR: "Brazil", AR: "Argentina", CL: "Chile", CO: "Colombia", ZA: "South Africa", NG: "Nigeria", KE: "Kenya", PH: "Philippines", MY: "Malaysia", ID: "Indonesia", TH: "Thailand", VN: "Vietnam",
};

/** The descriptions a page's data gives of the page or the site itself. */
export const pageSays = (page: ReadPage): string[] =>
  ownObjects(page.ld)
    .filter((o) => typesOf(o).some((t) => /^(?:WebSite|WebPage|AboutPage|ContactPage)$/.test(t)))
    .map((o) => (typeof o.description === "string" ? o.description.slice(0, 1_500) : ""))
    .filter(Boolean)
    .slice(0, 4);

/** What a page is, for the readers here. */
export type FactPage = "home" | "about" | "people" | "contact" | "posting" | "other";

/** Every place a page gives for the company. */
export function placesOn(page: ReadPage, company: Names, site: string, kind: FactPage, now: string): PagePlaces {
  const out: PagePlaces = { said: [], data: [], footer: [], contact: [], several: false, moved: [] };
  const all = page.lines.filter((l) => l.zone !== "hidden" && l.zone !== "nav");
  for (const l of all)
    if (/\b(?:mov|relocat)/i.test(l.text))
      for (const s of sentencesOf(l.text)) {
        const to = movedTo(s, company);
        if (to) out.moved.push(to);
      }
  const np = subjectOf(company).name;
  const nameRe = np ? new RegExp(np, "iu") : null;
  const then = thenLines(all, now);
  const seen = then.size ? all.filter((l) => !then.has(l)) : all;
  // 1. What it calls its headquarters: a label with a place, a place marked HQ, a sentence.
  for (let i = 0; i < seen.length; i++) {
    const t = seen[i].text;
    if (t.length <= 220 && /head\s?quarters|\bhq\b|head office|home office|main office|corporate office/i.test(t) && !REGIONAL.test(t)) {
      let at: Place | null = null;
      let unread: string | null = null;
      if (LABEL.test(t)) {
        // The next lines, as far as an address goes, and no further than the next heading.
        const next: Line[] = [];
        for (const l of seen.slice(i + 1, i + 6)) {
          if (next.length && l.heading) break;
          if (l.text.length > 160) break;
          next.push(l);
        }
        for (let n = 1; n <= next.length && !at; n++) {
          const text = next.slice(0, n).map((l) => l.text).join(", ");
          const a = addressIn(text);
          if (a) at = a.mail || a.other ? null : a.place;
          else if (n === 1 || !/\d/.test(text)) at = onePlace(next[n - 1].text);
          // Another city right under it, with no heading between: a list, and which one the word is for is not said.
          const after = at?.city && next[n] ? onePlace(next[n].text) : null;
          if (after?.city && after.city !== at!.city) {
            at = null;
            break;
          }
          if (a) break;
        }
        // The first line under it, or the one under its street.
        if (!at) unread = next.slice(0, /\d/.test(next[0]?.text ?? "") ? 2 : 1).map((l) => unreadTown(l.text)).find(Boolean) ?? null;
      } else {
        const m = LABELLED.exec(t);
        if (m) {
          const a = addressIn(m[1]);
          at = a ? (a.mail || a.other ? null : a.place) : onePlace(m[1]);
          if (!at) unread = unreadTown(m[1]);
        } else {
          const k = MARKED.exec(t);
          const p = k ? placeAt(k[1]) : null;
          if (p && !p.rest.trim()) at = p.place;
          else if (k && !p && /[([|,:–—-]\s*(?:\p{L}+\s+)*\p{L}+\s*[)\]]?$/u.test(t.slice(k[1].length)) && !nameRe?.test(k[1])) unread = unreadTown(k[1]);
        }
      }
      if (unread) (out.unread ??= []).push(unread);
      if (at) {
        // Its own footer or contact page, or the company's name in the label: "Larkfield Headquarters: Denver".
        const ours = seen[i].zone === "footer" || kind === "contact" || (!!nameRe && nameRe.test(t.replace(at.city ?? "\0", "")));
        out.said.push({ place: at, how: "called", ...(ours ? { own: true as const } : { bare: true as const }) });
        continue;
      }
    }
    if (t.length < 12) continue;
    const quoted = QUOTED.test(t) || seen.slice(i + 1, i + 4).some((l) => !l.heading && saysWho(l.text));
    for (const s of sentencesOf(t)) {
      const x = saidThen(s, now) ? null : placeSaid(s, company, quoted);
      if (x) out.said.push(x);
    }
    // "Offices in Denver, Leeds and Toronto": a list with none marked.
    if (/\boffices?\s+(?:in|across|located in)\b/i.test(t)) {
      const m = /\boffices?\s+(?:in|across|located in)\s+(.{4,160})/i.exec(t);
      const p = m ? placeAt(m[1]) : null;
      if (p && another(p.rest)) out.several = true;
    }
  }
  // The page's own words about itself, where the company is the subject without being named.
  if (kind === "home" || kind === "about")
    for (const d of new Set([page.meta.description, page.meta["og:description"], page.meta["twitter:description"], ...pageSays(page)].filter(Boolean)))
      for (const s of sentencesOf(d)) {
        const x = placeSaid(s, company);
        if (x) {
          out.said.push(x);
          continue;
        }
        const m = /^(?:proudly\s+)?(headquartered|based|located)\s+in\s+(.{2,120})/i.exec(s);
        const p = m ? onePlace(m[2]) : null;
        if (p) out.said.push({ place: p, how: /^head/i.test(m![1]) ? "called" : "based" });
      }
  // 2. Its own data, its footer, its contact page.
  const org = ownOrg(page, company, site);
  if (org && typeof org.description === "string")
    for (const s of sentencesOf(org.description)) {
      const x = placeSaid(s, company);
      if (x) out.said.push(x);
    }
  out.data = dataPlaces(org);
  const foot = seen.filter((l) => l.zone === "footer");
  const plain = subjectOf(company.filter((n) => n && !lonePlace(n))).plain;
  const ownName = plain ? new RegExp(`(?<![\\p{L}\\p{N}])${plain}(?![\\p{L}\\p{N}])`, "giu") : null;
  const inFoot = addressesIn(foot, ownName).filter((a) => !a.mail);
  out.footer = inFoot.map((a) => a.place);
  if (inFoot.some((a) => a.several) || otherLines(foot, out.footer, ownName)) out.several = true;
  // A place on a line of its own in the footer: the only one there, "Denver, Colorado"; more than one is an office list, and a link to one of its places' own page ("Reno, Nevada") says where that page is, not where the company is.
  const named = foot.filter((l) => l.text.length < 60 && /,/.test(l.text)).map((l) => ({ l, p: placeAt(l.text) })).filter((x) => x.p && !x.p.rest.trim() && x.p.place.city && !/\d/.test(x.l.text));
  const lone = named.map((x) => x.p!.place);
  const cities = foot.filter((l) => l.text.length < 40 && !/[,\d]/.test(l.text)).map((l) => lonePlace(l.text)).filter((p): p is Place => !!p?.city);
  if (!out.footer.length && lone.length && !named.some((x) => x.l.link)) out.footer = lone;
  if (new Set([...out.footer, ...lone, ...cities].map((p) => p.text)).size > 1 && !allOne([...out.footer, ...lone, ...cities])) out.several = true;
  const main = seen.filter((l) => l.zone !== "footer");
  const inMain = addressesIn(main, ownName).filter((a) => !a.mail);
  if (kind === "contact") {
    out.contact = inMain.map((a) => a.place);
    if (otherLines(main, out.contact, ownName)) out.several = true;
  }
  if (inMain.some((a) => a.several)) out.several = true;
  if (inMain.length > 1 && !allOne(inMain.map((a) => a.place))) out.several = true;
  if (out.data.length > 1 && !allOne(out.data)) out.several = true;
  // On a homepage, "Headquarters: Lyon, France" alone is as often a customer's card: its own address has to say the same.
  if (kind === "home") out.said = out.said.filter((s) => !s.bare || [...out.data, ...out.footer].some((p) => samePlace(p, s.place)));
  return out;
}

/** One place out of everything the pages gave, and how it was said. Null when they give two, or none. `from` is the index of the page it was read on. */
export function headquarters(pages: readonly PagePlaces[]): { place: Place; how: PlaceHow; from: number; own?: true } | null {
  const said = pages.flatMap((p, from) => p.said.map((s) => ({ ...s, from })));
  const nations = said.filter((s) => s.how === "nation").map((s) => s.place);
  const fits = (p: Place) => nations.every((n) => n.country === p.country);
  // It moved, and not to the place found: which of the two is today's is not said.
  const moved = pages.flatMap((p) => p.moved);
  const pick = (all: { place: Place; from: number }[], how: PlaceHow) => {
    if (!all.length) return undefined;
    const one = allOne(all.map((x) => x.place));
    if (!one || !fits(one) || (moved.length && !moved.some((m) => samePlace(m, one)))) return null;
    return { place: one, how, from: all.find((x) => x.place.text === one.text)!.from };
  };
  // What the pages' own data, footer and contact block say: a place called the headquarters that none of them has is in doubt.
  const own = pages.flatMap((p) => [...p.data, ...p.footer, ...p.contact]);
  const doubted = (p: Place) => own.length > 0 && !own.some((q) => samePlace(p, q));
  const told = (x: ReturnType<typeof pick>, from: Said[]) => {
    if (!x) return x;
    const named = from.some((s) => s.own);
    if (doubted(x.place) && !named) return null;
    return { ...x, ...(named && !doubted(x.place) ? { own: true as const } : {}) };
  };
  // Its headquarters are said to be somewhere that could not be read, and nothing of its own stands there: whatever address was found may be another office's.
  const unread = pages.flatMap((p) => p.unread ?? []);
  if (unread.some((x) => ![...own, ...said.map((s) => s.place)].some((p) => p.city && geoKey(x).includes(geoKey(p.city))))) return null;
  // A label alone may stand on a customer's card: it needs the company's own words or address beside it.
  const calls = said.filter((s) => s.how === "called" && (!s.bare || !own.length || own.some((q) => samePlace(s.place, q))));
  const called = told(pick(calls, "called"), calls);
  if (called !== undefined) return called;
  const bases = said.filter((s) => s.how === "based");
  const based = told(pick(bases, "based"), bases);
  if (based !== undefined) return based;
  const rest = [
    ...pages.flatMap((p, from) => p.data.map((place) => ({ place, from, how: "data" as const }))),
    ...pages.flatMap((p, from) => p.footer.map((place) => ({ place, from, how: "footer" as const }))),
    ...pages.flatMap((p, from) => p.contact.map((place) => ({ place, from, how: "contact" as const }))),
  ];
  if (rest.length && !pages.some((p) => p.several)) {
    const one = pick(rest, "data");
    if (one) {
      const first = rest.find((x) => x.place.text === one.place.text)!;
      return { place: one.place, how: first.how, from: first.from, own: true };
    }
    if (one === null) return null;
  }
  const nation = pick(said.filter((s) => s.how === "nation"), "nation");
  // Its country alone, and only when no office list says otherwise.
  return nation && !(rest.length && !rest.every((x) => x.place.country === nation.place.country)) ? nation : null;
}
