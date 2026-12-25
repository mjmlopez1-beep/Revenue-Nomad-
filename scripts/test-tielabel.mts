/**
 * Checks of how a tie reads (lib/paths/tieLabel.ts, owner 2026-12-14: a company sat at the top of Your strongest warm
 * paths on 3 LinkedIn messages, the last in October 2020):
 *
 *   npx tsx scripts/test-tielabel.mts
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end, and fetch
 * replaced. Every person and company is made up.
 *
 *  1. The labels at each threshold: Strong (two-way, 90 days), Warm (any real contact, 12 months), Established (real
 *     history, no recent contact), Dormant (over 2 years), Connected (no real contact). Through your pod is reserved.
 *  2. The one line: "3 LinkedIn messages, last October 2020", month and year, never a day.
 *  3. The order: a six-year-old tie never outranks a tie with contact this year at a company of similar fit, on the
 *     pure list (buildMap) and through the member's own map (growMap) and their people (knownView).
 *  4. The screens: the strongest warm paths and the people list show the label and the line, never the old words.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 900)}`);
};
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const TEST_KEY = Buffer.alloc(32, 7).toString("base64");
const dir = mkdtempSync(path.join(tmpdir(), "rn-tielabel-"));
const DAY = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const dayAgo = (d: number) => ago(d * DAY).slice(0, 10);

const mail = (name: string) => `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`;
const co = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", hq: "Austin, TX" } });
const seat = (id: string, companyId: string, operator: string) => ({ id, companyId, fields: { source: "Published engagement", function: "Sales", role: "Fractional CRO", start: "2024-03", status: "Active", type: "Fractional", operator } });
const seed = {
  builtAt: ago(60 * DAY),
  members: [{ id: "mem_tia", name: "Tia Ties", email: mail("Tia Ties"), title: "Fractional VP Sales", token: "tok-mem_tia" }],
  // Two companies alike in every fact the fit reads. The old tie's company comes first by name, so only recency can move it.
  companies: [co("c_alder", "Alder Robotics"), co("c_zephyr", "Zephyr Robotics")],
  engagements: [seat("e_alder", "c_alder", "Olive Oldtie"), seat("e_zephyr", "c_zephyr", "Nina Newtie")],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const at0 = ago(40 * DAY);
const row = (name: string, company: string, slug: string) => ({ f: name.split(" ")[0], l: name.split(" ")[1], e: mail(name), c: company, p: "Fractional CRO", u: slug });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: { "c_alder.identity": ["mem_tia"], "c_zephyr.identity": ["mem_tia"] },
    seen: { mem_tia: at0 },
    profiles: { mem_tia: { onboarded: true, fractionals: true, title: "Fractional VP Sales", function: "Sales" } },
    paths: {
      mem_tia: {
        linkedin: { at: at0, skipped: 0, rows: [row("Olive Oldtie", "Alder Robotics", "olive-oldtie"), row("Nina Newtie", "Zephyr Robotics", "nina-newtie")] },
        // Olive: 3 LinkedIn messages both ways, the last in October 2020. Nina: one message out, 100 days ago.
        lix: { at: at0, warm: [
          { profileSlug: "olive-oldtie", sent: 2, received: 1, first: "2020-09-02", last: "2020-10-14" },
          { profileSlug: "nina-newtie", sent: 1, received: 0, first: dayAgo(100), last: dayAgo(100) },
        ] },
      },
    },
    grow: { cap: {}, invites: [], pairs: [], noMail: [], offer: {}, swept: {}, mapSeen: {} },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SIGHT_BUDGET_MS: "60000",
});
for (const k of ["RN_EMAIL_API_URL", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_UNVERIFIED_NAMES_UNTIL", "RN_PATHS", "RN_LOCKED_MATCHES", "RESEND_API_KEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

async function main() {
  const TL = await import("../lib/paths/tieLabel.ts");
  const C = await import("../lib/growCore.ts");
  type Ev = import("../lib/paths/rank.ts").Evidence;
  const NOW = Date.parse("2026-12-14T12:00:00Z");
  const d = (n: number) => new Date(NOW - n * DAY).toISOString().slice(0, 10);
  const L = (ev: Ev[]) => TL.tieLabelOf(ev, NOW);

  /* ---------- 1. the labels ---------- */
  console.log("\n1. The labels at each threshold");
  {
    check("the thresholds: 90 days, 12 months, 2 years", TL.STRONG_DAYS === 90 && TL.WARM_DAYS === 365 && TL.DORMANT_DAYS === 730);
    check("a meeting 89 days ago is Strong (a meeting goes both ways)", L([{ kind: "met", meetings: 1, emails: 0, last: d(89) }]) === "Strong");
    check("a meeting 91 days ago is Warm", L([{ kind: "met", meetings: 1, emails: 0, last: d(91) }]) === "Warm");
    check("emails both ways 10 days ago: Strong; one way: Warm", L([{ kind: "met", meetings: 0, emails: 4, both: true, last: d(10) }]) === "Strong" && L([{ kind: "met", meetings: 0, emails: 4, both: false, last: d(10) }]) === "Warm");
    check("LinkedIn messages both ways 90 days ago: Strong; one way: Warm", L([{ kind: "limsg", count: 3, both: true, last: d(90) }]) === "Strong" && L([{ kind: "limsg", count: 3, both: false, last: d(30) }]) === "Warm");
    check("messages on Merlin both ways 30 days ago: Strong; one way: Warm", L([{ kind: "messages", count: 2, both: true, last: d(30) }]) === "Strong" && L([{ kind: "messages", count: 1, last: d(30) }]) === "Warm");
    check("real contact 365 days ago is Warm, 366 days ago Established", L([{ kind: "limsg", count: 3, both: true, last: d(365) }]) === "Warm" && L([{ kind: "limsg", count: 3, both: true, last: d(366) }]) === "Established");
    check("730 days ago is Established, 731 days ago Dormant", L([{ kind: "met", meetings: 2, emails: 0, last: d(730) }]) === "Established" && L([{ kind: "met", meetings: 2, emails: 0, last: d(731) }]) === "Dormant");
    check("six years ago is Dormant", L([{ kind: "limsg", count: 3, both: true, last: "2020-10-14" }]) === "Dormant");
    check("worked together, still going or ended within 2 years: Established", L([{ kind: "together", active: true, endYear: null }]) === "Established" && L([{ kind: "together", active: false, endYear: 2025 }]) === "Established" && L([{ kind: "client", active: false, endYear: 2025 }]) === "Established");
    check("worked together, ended over 2 years ago: Dormant", L([{ kind: "together", active: false, endYear: 2021 }]) === "Dormant" && L([{ kind: "client", active: false, endYear: 2019 }]) === "Dormant");
    check("a recommendation is real history: Established; an endorsement alone is not", L([{ kind: "vouch", rec: true, theirs: true }]) === "Established" && L([{ kind: "vouch", rec: false, theirs: true }, { kind: "linkedin", since: "2019-01-01" }]) === "Connected");
    check("meetings with no date on file: Established", L([{ kind: "met", meetings: 2, emails: 0, last: null }]) === "Established");
    check("old contact, but working together now: Established, never Dormant", L([{ kind: "limsg", count: 3, both: true, last: "2020-10-14" }, { kind: "together", active: true, endYear: null }]) === "Established");
    check("connected with no contact on record: Connected (LinkedIn, a contacts file, linked on Merlin, an invitation)", (
      [[{ kind: "linkedin", since: "2018-05-01" }], [{ kind: "contact" }], [{ kind: "linked" }], [{ kind: "invited", out: true }], []] as Ev[][]
    ).every((ev) => L(ev) === "Connected"));
    check("the latest contact decides: an old meeting and a fresh two-way message is Strong", L([{ kind: "met", meetings: 9, emails: 0, last: "2019-01-01" }, { kind: "limsg", count: 2, both: true, last: d(5) }]) === "Strong");
    check("Through your pod is reserved: never given, not in the order", TL.POD_LABEL === "Through your pod" && !TL.TIE_LABELS.includes(TL.POD_LABEL) && TL.isTieLabel(TL.POD_LABEL));
    check("the order: Strong, Warm, Established, Dormant, Connected", TL.TIE_LABELS.join(",") === "Strong,Warm,Established,Dormant,Connected" && TL.isFresh("Strong") && TL.isFresh("Warm") && !TL.isFresh("Established") && !TL.isFresh("Dormant"));
    check("the order inside a label is Your way in's decay (rank.ts evidenceStrength)", read("lib/paths/tieLabel.ts").includes('import { evidenceStrength, type Evidence } from "./rank"'));
    const fromContact = TL.contactEvidence({ liMsg: { sent: 2, received: 1, first: "2020-09-02", last: "2020-10-14" }, src: ["linkedin"], connected: "2018-05-01" });
    check("a contact's own sources become evidence the way Your way in reads them", fromContact.some((e) => e.kind === "limsg" && e.count === 3 && e.both) && fromContact.some((e) => e.kind === "linkedin"), fromContact);
  }

  /* ---------- 2. the line ---------- */
  console.log("\n2. The one line");
  {
    const line = (ev: Ev[]) => TL.tieLine(ev, NOW);
    check('"3 LinkedIn messages, last October 2020"', line([{ kind: "limsg", count: 3, both: true, last: "2020-10-14" }, { kind: "linkedin", since: "2018-01-01" }]) === "3 LinkedIn messages, last October 2020", line([{ kind: "limsg", count: 3, both: true, last: "2020-10-14" }]));
    check('"4 meetings and 12 emails, last March 2026"', line([{ kind: "met", meetings: 4, emails: 12, both: true, last: "2026-03-09" }]) === "4 meetings and 12 emails, last March 2026");
    check("the latest contact is the one said", line([{ kind: "met", meetings: 1, emails: 0, last: "2019-02-02" }, { kind: "messages", count: 6, both: true, last: "2026-11-20" }]) === "6 messages on Merlin, last November 2026");
    check("no contact: what it rests on", line([{ kind: "together", active: false, endYear: 2019 }, { kind: "linkedin", since: "2018-01-01" }]) === "Worked together until 2019" && line([{ kind: "linkedin", since: "2018-05-01" }]) === "Connected on LinkedIn since 2018");
    check("nothing to say: no line", line([]) === null);
    check("month and year, never a day", TL.monthYear("2020-10-14") === "October 2020" && TL.monthYear(null) === null);
  }

  /* ---------- 3. the order ---------- */
  console.log("\n3. A six-year-old tie never outranks one from this year");
  {
    const old = TL.tieView([{ kind: "limsg", count: 3, both: true, last: "2020-10-14" }], NOW);
    const fresh = TL.tieView([{ kind: "limsg", count: 1, both: false, last: d(100) }], NOW);
    const base = { about: "SaaS, 51–200 people", target: false, via: [] as string[], sight: [] as string[], know: 1, since: null };
    const list = (o: Partial<import("../lib/growCore.ts").MapCoIn>, f: Partial<import("../lib/growCore.ts").MapCoIn>) =>
      C.buildMap([], [{ ...base, id: "co_old", name: "Alder Robotics", layer: 1, tie: old, ...o }, { ...base, id: "co_new", name: "Zephyr Robotics", layer: 1, tie: fresh, ...f }], new Set(), 0, NOW).cos.map((c) => c.id);
    check("same layer, same fit: this year's tie first", list({}, {})[0] === "co_new", list({}, {}));
    check("the old tie at a slightly better fit: still second", list({ fit: 9 }, { fit: 8 })[0] === "co_new", list({ fit: 9 }, { fit: 8 }));
    check("the old tie through a stronger kind of path (Connected on Merlin): still second", list({ layer: 2, via: ["f1"] }, {})[0] === "co_new", list({ layer: 2, via: ["f1"] }, {}));
    check("the old tie with more ways in: still second", list({ know: 9 }, {})[0] === "co_new");
    check("between two ties of this year, fit decides as before", list({ tie: fresh, fit: 9 }, { fit: 3 })[0] === "co_old");
    check("Dormant still shows, below", list({}, {}).includes("co_old") && C.strongest(list({}, {})).includes("co_old"));
    const m = C.buildMap([], [{ ...base, id: "co_old", name: "Alder Robotics", layer: 1, tie: old }], new Set(), 0, NOW);
    check("the list carries the label, the last contact and the line", m.cos[0].tie?.label === "Dormant" && m.cos[0].tie?.last === "2020-10-14" && m.cos[0].tie?.line === "3 LinkedIn messages, last October 2020", m.cos[0].tie);

    // Through the member's own map: Tia knows Olive (Alder, 3 messages in 2020) and Nina (Zephyr, one this year).
    const G = await import("../lib/grow.ts");
    const P = await import("../lib/paths/index.ts");
    const t = await import("../lib/table.ts");
    const pub = t.tableInternals.pubId;
    const map = await G.growMap("tok-mem_tia");
    const ids = (map?.cos ?? []).map((c) => c.id);
    const alder = map?.cos.find((c) => c.id === pub("c_alder"));
    const zephyr = map?.cos.find((c) => c.id === pub("c_zephyr"));
    check("Tia's map: both companies are warm paths", !!alder && !!zephyr, ids);
    check("Zephyr (contact this year) ranks above Alder (October 2020), though Alder comes first by name", ids.indexOf(pub("c_zephyr")) >= 0 && ids.indexOf(pub("c_zephyr")) < ids.indexOf(pub("c_alder")), ids);
    check("the strongest warm paths start with Zephyr", C.strongest(map?.cos ?? [])[0]?.id === pub("c_zephyr"));
    check("Alder's tie: Dormant, last contact October 2020, its line", alder?.tie?.label === "Dormant" && alder?.tie?.last === "2020-10-14" && alder?.tie?.line === "3 LinkedIn messages, last October 2020", alder?.tie);
    check("Zephyr's tie: Warm, its line said in month and year", zephyr?.tie?.label === "Warm" && /^1 LinkedIn message, last [A-Z][a-z]+ \d{4}$/.test(zephyr?.tie?.line ?? ""), zephyr?.tie);
    check("the tie names the member's own contact by key only, never a name", !!alder?.tie?.key && !JSON.stringify(alder?.tie).includes("Olive"), alder?.tie);
    const known = await P.knownView("tok-mem_tia");
    const people = known && "people" in known ? known.people : [];
    const olive = people.find((p) => p.name.startsWith("Olive"));
    const nina = people.find((p) => p.name.startsWith("Nina"));
    check("her people carry the same labels and lines", olive?.tie === "Dormant" && olive?.tieLine === "3 LinkedIn messages, last October 2020" && nina?.tie === "Warm", { olive: [olive?.tie, olive?.tieLine], nina: [nina?.tie, nina?.tieLine] });
    check("and the map's tie points at that person", alder?.tie?.key === olive?.key && zephyr?.tie?.key === nina?.key);
  }

  /* ---------- 4. the screens ---------- */
  console.log("\n4. The screens");
  {
    const gm = read("app/post/ui3/GrowMap.tsx");
    const nw = read("app/post/ui3/Network.tsx");
    check("the strongest warm paths: the tie's chip and its one line on every row", /data-tie=\{p\.co\.tie\.label\}/.test(gm) && /data-tie-line/.test(gm) && /TIE_HINT\[p\.co\.tie\.label\]/.test(gm));
    check("the people list: the tie's word, its filter and the reconnect list, never Strong/Good/Fading/Cold", /data-tie=\{x\.tie\}/.test(nw) && /l: "Dormant"/.test(nw) && !/x\.band === "(Fading|Cold|Good|Strong)"/.test(nw) && !/>\s*\{x\.band\}\s*</.test(nw) && !nw.includes("Fading or cold"));
    check("the row's person is the one the tie is with (the map's key)", /tieKey\.get\(x\.i\.c\.id\)/.test(nw));
    const words = [...Object.values(TL.TIE_HINT), ...TL.TIE_LABELS, "You know someone there: ", "No contact in the last year, at companies you want to work with."];
    check("the words: no em dash, no tool words", words.every((w) => !/—/.test(w) && !/\bAI\b|\bClaude\b/.test(w)), words);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
}

main()
  .catch((e) => {
    console.error(e);
    failed++;
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    process.exit(failed ? 1 : 0);
  });
