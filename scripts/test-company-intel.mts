/**
 * The company page's Intelligence view against its full record (owner beta feedback, branch cofix):
 * the same people on both, each person actionable, past fractionals as a way in by the name rules,
 * who decides and who the role reports to, the no-path state, and the page's words. lib/table.ts runs
 * in process on a made-up seed in a temporary data dir, with fetch replaced, so nothing leaves the
 * machine.
 *
 *   npx tsx scripts/test-company-intel.mts      exits 1 on any failure
 *
 * Covered:
 *   1. One list of people (app/post/ui3/coIntel.ts coPeople): on a real view, the Intelligence list
 *      and the full record's People (its records plus the member's own contacts there with no
 *      record) are the same people, both pages read that one function, and Who you know no longer
 *      lists people on a route who work elsewhere.
 *   2. Each person actionable on Intelligence: the card, email, phone and public profile (open, its
 *      price, Find with Clay, or Add it), Enrich for a credit, Draft a note; a contact with no record:
 *      Add them.
 *   3. Past fractionals as a way in (seatsOf, seatWays): "Talk to <name>, who was their fractional CTO
 *      until 2026", a public name only where the server sends it (a United States seat), never a
 *      Californian (a leader flagged California is never on the record), a Free member's locked
 *      company described and its holders never named; never the member's own seat or a current
 *      fractional in their function; Message on Merlin, Invite to connect, else a public profile.
 *   4. Who decides and the reporting line (reportLine): leaders already on file, the CEO for a small
 *      company or a C-level seat, else the head of the member's function; none on file says so.
 *   5. No warm path (noPathSteps, NoPath): the terraces art (or the trailhead with the brand off),
 *      three steps, each one tap, and "Add the leader you find" when no leader is on file.
 *   6. The words: Fits your ideal client, Enrich +1 with its tooltip, Not matched yet (was Not in the fit score, owner audit 2026-12-03); no em
 *      dashes; nothing sent without the member's tap.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Module, { register } from "node:module";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const dir = mkdtempSync(path.join(tmpdir(), "rn-cointel-"));
const DAY = 86_400_000;
const t0 = Date.now();
const ago = (ms: number) => new Date(t0 - ms).toISOString();
const ADMIN = "owner-cointel@example.com";
const seed = {
  builtAt: ago(30 * DAY),
  members: [
    { id: "mem_own", name: "Olive Ownerqa", email: ADMIN, title: "Fractional CTO", token: "tok-own-ci" },
    { id: "mem_free", name: "Fran Freeqa", email: "fran.ci@example.org", title: "Fractional CTO", token: "tok-free-ci" },
  ],
  companies: [
    { id: "c_tx", fields: { name: "Lattice Freightqa", website: "latticefreight.example", linkedin: "https://www.linkedin.com/company/lattice-freightqa", industry: "Logistics", employees: "11–50", revenue: "$5M–$20M", hq: "Austin, TX" } },
    { id: "c_ca", fields: { name: "Golden Bayqa Labs", website: "goldenbay.example", industry: "SaaS", employees: "51–200", hq: "San Francisco, CA" } },
    { id: "c_none", fields: { name: "Quiet Millqa", website: "quietmill.example", linkedin: "https://www.linkedin.com/company/quiet-millqa/about/", industry: "Manufacturing", employees: "201–500", hq: "Columbus, OH" } },
    { id: "c_big", fields: { name: "Tall Towerqa", website: "talltower.example", industry: "SaaS", employees: "201–500", hq: "Denver, CO" } },
  ],
  engagements: [
    // A past fractional CTO named from public profiles (a United States seat), ended 2026.
    { id: "e_tx_cto", companyId: "c_tx", verified: false, holderFrom: "public profile", fields: { source: "Seat scan", function: "Technology", role: "Fractional CTO", type: "Fractional", status: "Ended", start: "2024-02", end: "2026-03", operator: "Stefan Oldseatqa" } },
    // A current fractional CFO there (another function: a way in).
    { id: "e_tx_cfo", companyId: "c_tx", verified: false, holderFrom: "public profile", fields: { source: "Seat scan", function: "Finance", role: "Fractional CFO", type: "Fractional", status: "Active", start: "2025-06", end: "Ongoing", operator: "Fiona Ledgerqa" } },
    // A current fractional CTO elsewhere: the member's own function, their client: never a way in.
    { id: "e_big_cto", companyId: "c_big", verified: false, holderFrom: "public profile", fields: { source: "Seat scan", function: "Technology", role: "Fractional CTO", type: "Fractional", status: "Active", start: "2025-01", end: "Ongoing", operator: "Rival Nowqa" } },
    // A California company's past seat: the importer never names a Californian, so no name is on file.
    { id: "e_ca_cto", companyId: "c_ca", verified: false, fields: { source: "Seat scan", function: "Technology", role: "Fractional CTO", type: "Fractional", status: "Ended", start: "2024-01", end: "2025-06" } },
  ],
  contacts: [
    { id: "p_tx_ceo", companyId: "c_tx", engagementId: null, source: "Member", fields: { name: "Cara Chiefqa", title: "CEO", relationship: "Decision maker" } },
    { id: "p_tx_ops", companyId: "c_tx", engagementId: null, source: "Member", fields: { name: "Omar Opsqa", title: "Operations Manager", relationship: "Worked with" } },
    { id: "p_big_cto", companyId: "c_big", engagementId: null, source: "Member", fields: { name: "Tess Techqa", title: "VP Engineering", relationship: "Decision maker" } },
    { id: "p_big_ceo", companyId: "c_big", engagementId: null, source: "Member", fields: { name: "Ben Bossqa", title: "Chief Executive Officer", relationship: "Decision maker" } },
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const unlocks: Record<string, string[]> = {};
for (const c of ["c_tx", "c_ca", "c_none", "c_big"]) unlocks[`${c}.identity`] = ["mem_own"];
for (const p of ["p_tx_ceo", "p_tx_ops", "p_big_cto", "p_big_ceo"]) for (const f of ["name", "title"]) unlocks[`${p}.${f}`] = ["mem_own"];
// The dated end of the past seats: open to the owner (on Pro and Close it is open to everyone; on Free it is 1 credit).
for (const e of ["e_tx_cto", "e_ca_cto"]) unlocks[`${e}.end`] = ["mem_own"];
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks,
    seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(3_600_000)])),
    profiles: { mem_own: { function: "Technology", onboarded: true }, mem_free: { function: "Technology", onboarded: true } },
    // Leaders read from the California company's website: its CEO in California by their own location (never shown), its CFO not.
    leaders: {
      c_ca: {
        status: "found",
        checkedAt: ago(DAY),
        ok: true,
        readAt: ago(DAY),
        functions: { Finance: { level: "c", kind: "full-time", how: "team page", url: "https://goldenbay.example/team", seenAt: ago(DAY), name: "Dana Ledgerqa", title: "CFO" } },
        top: { level: "c", kind: "full-time", how: "team page", url: "https://goldenbay.example/team", seenAt: ago(DAY), name: "Cali Residentqa", title: "CEO", rank: 0, california: true },
      },
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_ADMIN_EMAILS: ADMIN,
  RN_ID_SECRET: "test-id-secret-not-real",
});
for (const k of ["RN_CLAY", "RN_BILLING", "STRIPE_SECRET_KEY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY"]) delete process.env[k];
globalThis.fetch = (async () => {
  throw new Error("no network in this test");
}) as typeof fetch;

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

async function main() {
  const T = await import("../lib/table.ts");
  const { deriveAll } = await import("../app/post/model.ts");
  const CI = await import("../app/post/ui3/coIntel.ts");
  const PM = await import("../app/post/ui3/personModel.ts");
  const pub = T.tableInternals.pubId;
  const TX = pub("c_tx");
  const CA = pub("c_ca");
  const NONE = pub("c_none");
  const BIG = pub("c_big");

  const own = await T.buildView("tok-own-ci", { asMember: true });
  const infos = deriveAll(own.companies);
  const at = (id: string) => infos.find((x) => x.c.id === id)!;
  const tx = at(TX);
  const ca = at(CA);
  const none = at(NONE);
  const big = at(BIG);
  check("the seed's companies are open for the owner", !!tx && !!ca && !!none && !!big && !tx.c.hidden && !ca.c.hidden, infos.map((x) => [x.c.id, x.c.hidden]));

  /* ---------- 1. one list of people ---------- */
  console.log("\nOne list of people");
  const k = (o: Partial<import("../lib/paths/types.ts").KnownPersonView>): import("../lib/paths/types.ts").KnownPersonView => ({
    key: "k0", name: "", title: null, company: TX, src: ["linkedin"], warmth: null, why: "LinkedIn connection", last: null, lastKind: null, email: null, profile: null, record: null, member: null, away: false, ...o,
  });
  const ceoRec = tx.people.find((x) => x.p.cells.name?.s === "value" && x.p.cells.name.v === "Cara Chiefqa")!.p;
  const known = [
    k({ key: "k_ceo", name: "Cara Chiefqa", record: ceoRec.id, warmth: "Warm" }),
    k({ key: "k_ops", name: "omar  OPSQA", title: "Ops" }),
    k({ key: "k_new", name: "Nina Newqa", title: "Head of Product" }),
    k({ key: "k_away", name: "Avery Awayqa", away: true }),
    k({ key: "k_else", name: "Elle Elsewhereqa", company: BIG }),
  ];
  const intel = CI.coPeople(tx, known);
  // The full record's People: its records, then the member's own contacts there with no record (CompanyPage's alsoKnown).
  const alsoKnown = CI.coPeople(tx, known).flatMap((x) => (!x.p && x.k ? [x.k.key] : []));
  const recordKeys = [...tx.people.map((x) => `r:${x.p.id}`), ...alsoKnown.map((x) => `k:${x}`)].sort();
  const intelKeys = intel.map((x) => x.key).sort();
  check("Intelligence people == Full record people (the same keys, the same count)", JSON.stringify(intelKeys) === JSON.stringify(recordKeys) && intel.length === tx.people.length + 1, { intelKeys, recordKeys });
  check("a contact matches a record by its id, and by name (case and spacing aside): never listed twice", intel.filter((x) => x.name && CI.nameKey(x.name) === CI.nameKey("Cara Chiefqa")).length === 1 && intel.find((x) => x.name === "Omar Opsqa")?.k?.key === "k_ops");
  check("a contact with no record shows on both, as not on Merlin yet; one set aside or at another company on neither", intel.some((x) => x.key === "k:k_new" && !x.p) && !intel.some((x) => x.k?.key === "k_away" || x.k?.key === "k_else"));
  check("every person on file shows on Intelligence (no cap of 12)", tx.people.every((x) => intel.some((y) => y.p?.id === x.p.id)));
  const company = read("app/post/ui3/Company.tsx");
  // How you get in (app/post/ui3/WayIn.tsx, owner Dec 16, 2026): the card the company page draws.
  const wayin = read("app/post/ui3/WayIn.tsx");
  const page = read("app/post/company/CompanyPage.tsx");
  const people = read("app/post/ui3/CompanyPeople.tsx");
  check("both pages read that one list: Intelligence (coPeople) and the full record (alsoKnown from coPeople, counted on People)", /coPeople\(i, known\?\.people\)/.test(company) && /coPeople\(r\.info, known\?\.people\)/.test(page) && /alsoKnown=\{alsoKnown\}/.test(page) && /i\.people\.length \+ alsoKnown\.length/.test(page) && /<AlsoKnown /.test(page));
  check("Who you know lists the people there, not people on a route who work elsewhere", !/best\?\.nodes\s*\n?\s*\.filter\(\(n\) => n\.role === "person"/.test(company) && !/slice\(0, 12\)/.test(company));
  check("a locked company: its people listed, never a contact of the member's (their names open with it)", CI.coPeople({ ...tx, c: { ...tx.c, hidden: true } }, known).every((x) => !!x.p));

  /* ---------- 2. each person actionable ---------- */
  console.log("\nEach person actionable on Intelligence");
  check("the People panel comes right after the summary, before the four panels", company.indexOf("<PeoplePanel ") > 0 && company.indexOf("<PeoplePanel ") < company.indexOf('className="cv-grid"'));
  check("each row: the card (PersonBtn), email, phone and public profile (PersonContacts profile), Enrich (GiveChips), Draft a note (DraftBtn)", /<PersonBtn r=\{r\}/.test(people) && /<PersonContacts r=\{r\} profile compact \/>/.test(people) && /<GiveChips gives=\{personGives\(/.test(people) && /<DraftBtn r=\{r\}/.test(people));
  check("a contact with no record: Add them (the confirm sheet, prefilled, for a credit)", /addThem\.words\(addIn\)/.test(people) && /addIn = \{ companyId: i\.c\.id, company: i\.c\.name/.test(people) && /addThem\.open\(addIn\)/.test(people));
  check("the public profile row is the card's own rules (LinkedIn: open, its price, or Add it)", /\{profile && \(card\.linkedin\.k === "value"[^\n]*\n\s*<dl className="pc-dl pc-li">\s*<ContactRow label="LinkedIn" field="linkedin"/.test(read("app/post/ui3/PersonCard.tsx")));
  const me = own.me;
  const co = { id: TX, words: tx.c.name, locked: false, country: "United States", region: "Texas" };
  const opsRec = tx.people.find((x) => x.p.cells.name?.s === "value" && x.p.cells.name.v === "Omar Opsqa")!.p;
  const card = PM.cardOf({ me, co, p: opsRec, clay: { on: true } });
  check("a person the owner sees: named, email and phone to add for a credit, Enrich with Clay offered for the email (never a phone), a drafted note", card.named && card.email.k === "add" && card.phone.k === "add" && card.clay.email && !card.clay.phone && card.acts.message === "draft", card);
  const gives = PM.personGives(me, co, opsRec, 2);
  check("Enrich +1 on the row: their missing facts earn a credit", gives.length > 0 && gives.every((g) => g.earn === "credit"), gives);

  /* ---------- 3. past fractionals as a way in ---------- */
  console.log("\nPast fractionals as a way in");
  const seats = CI.seatsOf(tx, "Technology");
  const cto = seats.find((x) => x.id === tx.engs.find((e) => e.cells.role?.s === "value" && e.cells.role.v === "Fractional CTO")?.id)!;
  check("the full record's seat history is on Intelligence: role, who held it, dates", !!cto && cto.name === "Stefan Oldseatqa" && !cto.active && CI.seatDates(cto) === "Feb 2024 to Mar 2026" && seats.length === 2, seats.map((x) => [x.role, x.name, x.start, x.end]));
  const ways = CI.seatWays(seats);
  const w = ways.find((x) => x.s.id === cto.id);
  check("a former fractional CTO is a way in, short (owner, Dec 16, 2026): \"Stefan was their Fractional CTO\", the dates under it", w?.line === "Stefan was their Fractional CTO" && CI.seatWayDates(w.s) === "Feb 2024 to Mar 2026", w);
  check("not on Merlin: Invite to connect where the seat has a claim link, else their public profile", w?.act === (cto.invite ? "invite" : "profile"), { act: w?.act, invite: cto.invite });
  check("a current fractional in another function is a way in too", ways.some((x) => x.s.active && x.s.name === "Fiona Ledgerqa" && x.line === "Fiona is their Fractional CFO"));
  const memberSeat = { ...cto, member: true, invite: null };
  check("a member on Merlin: Message on Merlin (the note opens first)", CI.seatWays([memberSeat])[0]?.act === "merlin" && /holderMessage/.test(people) && /DraftSheet/.test(people));
  const bigWays = CI.seatWays(CI.seatsOf(big, "Technology"));
  check("never a current fractional in the member's own function (their client)", !bigWays.some((x) => x.s.name === "Rival Nowqa") && CI.seatsOf(big, "Technology").some((x) => x.rival));
  check("never the member's own seat", CI.seatWays([{ ...cto, you: true }]).length === 0);
  // California: no name for a Californian, on the seat or as a leader.
  const caSeats = CI.seatsOf(ca, "Technology");
  check("California: the seat's holder is never named (the importer leaves a Californian out), so no named way in", caSeats.length === 1 && caSeats[0].name === null && caSeats[0].holder === "nobody" && CI.seatWays(caSeats).length === 0, caSeats);
  check("California: a leader in California by their own location is never on the record, nor on Intelligence (only the CFO read with them is)", ca.people.length === 1 && CI.coPeople(ca, []).length === 1 && !CI.coPeople(ca, []).some((x) => x.name === "Cali Residentqa"), ca.people.map((x) => x.p.cells));
  check("California: nothing anywhere in the owner's view names them", !JSON.stringify(own).includes("Cali Residentqa"));
  // Free: the company is locked, described, and its seat holders never named.
  const free = await T.buildView("tok-free-ci", { asMember: true });
  const ftx = deriveAll(free.companies).find((x) => x.c.id === TX)!;
  const fSeats = CI.seatsOf(ftx, "Technology");
  const fWays = CI.seatWays(fSeats);
  const M = await import("../app/post/ui3/model.ts");
  check("Free: the company is locked and described by its facts, never named", !!ftx.c.hidden && !M.coTitle(ftx).includes("Lattice") && /company/i.test(M.coTitle(ftx)), M.coTitle(ftx));
  check("Free: a past fractional there is a way in, described, never named, and opens with the company", fWays.length > 0 && fWays.every((x) => !x.s.name && x.act === "company") && fWays.some((x) => /^Their former Fractional (CTO|Technology lead)( \(until 2026\))? could open the door\.$/.test(x.line)), fWays.map((x) => [x.line, x.act]));
  check("Free: no holder's name anywhere in what the page reads", !JSON.stringify(fSeats.map((x) => ({ ...x, e: null }))).match(/Oldseatqa|Ledgerqa|Lattice/) && !JSON.stringify(ftx.engs).match(/Oldseatqa|Ledgerqa/));
  check("How you get in shows them (SeatWayList) beside the route, or on its own with no route", /<SeatWayList i=\{i\} ways=\{sways\} onRecord=\{onRecord\} max=\{2\}/.test(wayin) && /lead === "holder" \? \(/.test(wayin) && /<WayInCard/.test(company) && /<SeatsPanel /.test(company));

  /* ---------- 4. who decides and the reporting line ---------- */
  console.log("\nWho decides");
  const txList = CI.coPeople(tx, []);
  const txLine = CI.reportLine(txList, "Technology", "Fractional CTO", "11–50");
  check("small company: the CEO decides, and a fractional CTO would report to them", txLine?.top?.name === "Cara Chiefqa" && txLine?.to?.name === "Cara Chiefqa", txLine);
  const bigList = CI.coPeople(big, []);
  check("a C-level seat at a larger company: the CEO", CI.reportLine(bigList, "Technology", "Fractional CTO", "201–500")?.to?.name === "Ben Bossqa");
  check("a seat below C-level at a larger company: the head of the function on file", CI.reportLine(bigList, "Technology", "Fractional VP Engineering", "201–500")?.to?.name === "Tess Techqa");
  check("leaders first in the list, the top of the company first", CI.leadersFirst(bigList)[0].name === "Ben Bossqa" && CI.leadersFirst(txList)[0].name === "Cara Chiefqa");
  check("no leader on file: null (the page says Merlin has no leader on file)", CI.reportLine(CI.coPeople(none, []), "Technology", "Fractional CTO", "201–500") === null && /No leader listed here yet\./.test(people));
  check("a leader read from the website is a leader on Intelligence (the CFO at the California company, a decision maker)", CI.coPeople(ca, []).some((x) => x.leader), CI.coPeople(ca, []).map((x) => [x.rel, x.title]));

  /* ---------- 5. no warm path ---------- */
  console.log("\nNo warm path");
  const st = CI.noPathSteps(none, null);
  check("no leader on file: step 1 is Add the leader you find", st.leader === null && /earnMark\(plus, "Add the leader you find"\)/.test(people));
  check("step 2: their website and their public company page (its people), from what is on file", st.site?.href === "https://quietmill.example/" && st.page?.href === "https://www.linkedin.com/company/quiet-millqa/people/", st);
  check("step 3: a direct note, to nobody named (no name invented)", st.draftTo === null && /to=\{null\}/.test(people) && /kind: "buyer",\s*company: i\.c\.name,\s*to: null/.test(people));
  const st2 = CI.noPathSteps(tx, txLine);
  check("with a leader on file: step 1 names them, step 3 drafts to them", st2.leader?.name === "Cara Chiefqa" && st2.draftTo?.name === "Cara Chiefqa");
  check("the illustration: Merlin's crystal ball with the brand on (owner, 2026-12-11; it was the terraces' door), one look now, so no trailhead; three numbered steps, each one tap", /<BallArt size=\{200\} \/>/.test(people) && !/name="trailhead"/.test(people) && /data-step="leader"/.test(people) && /data-step="look"/.test(people) && /data-step="draft"/.test(people) && /<NoPath i=\{i\}/.test(wayin) && !/Start with a direct note\./.test(company));

  /* ---------- 6. the words ---------- */
  console.log("\nThe words");
  const modelSrc = read("app/post/ui3/model.ts");
  check("Fits your ideal client, never Fits your practice, on this page", /"Fits your ideal client"/.test(modelSrc) && /\bFITS_IDEAL\b/.test(company) && !/Fits your practice/.test(company.replace(/\/\*[\s\S]*?\*\//g, "")));
  // Owner audit 2026-12-03: "Enrich, earn 1 credit" (was "Enrich +1"); owner 2026-12-05: "Enrich" with a coin reading +1 credit.
  check("Enrich, its +1 credit coin from the amount, with the tooltip Add what you know to earn 1 credit", /earnMark\(earn === "credit" \? earnAmt\(earn\) : null, "Enrich"\)/.test(company) && /^\s*Enrich$/m.test(company) && !/Enrich, earn/.test(company) && /"Add what you know to earn 1 credit"/.test(modelSrc) && /\bENRICH_TIP\b/.test(company) && !/ADD_WHAT_YOU_KNOW/.test(company));
  // Changed (owner audit 2026-12-03): the fit counts out of every criterion asked, so a fact not on file reads "Not matched yet".
  check("Not counted says what it means: Not matched yet", /"Not matched yet"/.test(modelSrc) && /\bNOT_IN_FIT\b/.test(company) && !/>Not counted</.test(company));
  const words = [company, people, read("app/post/ui3/coIntel.ts")].join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  check("no em dashes in the page's words", !/—/.test(words));
  check("no AI words", !/\b(insights?|leverag\w*|seamless\w*|empower\w*|actionable|delve)\b/i.test(words));
  check("nothing sent by itself: Message on Merlin and Invite to connect open the note first; spends go through the record's unlock", !/startSeatMessage|message\.connect|type: "invite"/.test(people) && /ui\.unlock\(\{ entity: "engagement", id: s\.id, field: "operator" \}\)/.test(people));

  /* ---------- Phase 2 (p2nav): one source of truth for both views ---------- */
  console.log("\nOne source of truth: Intelligence and Full record agree");
  const UM = await import("../app/post/ui3/model.ts");
  // Seats: both views count seatsOf (the fractional seats on file), the open role apart.
  check("P2.4 the full record's Seats count is seatsOf, the Intelligence view's list", /const seatsN = seatsOf\(i, namedFn\(mine\)\)\.length/.test(page) && !/const seatsN = i\.engs\.length/.test(page) && /seatsOf\(i, fn\)/.test(company));
  const openRole = { ...tx.engs[0], id: "e_open_p2", source: "Demand scan", closed: undefined, opened: undefined, cells: { ...tx.engs[0].cells, status: { s: "value", v: "Open role", ver: 1 } } } as (typeof tx.engs)[number];
  const withRole = { ...tx, engs: [...tx.engs, openRole] };
  check("P2.4 an open role is never a seat: counted apart on both", CI.seatsOf(withRole, "Technology").length === CI.seatsOf(tx, "Technology").length && CI.openRolesN(withRole) === CI.openRolesN(tx) + 1, { seats: CI.seatsOf(withRole, "Technology").length, roles: CI.openRolesN(withRole) });
  check("P2.4 the words for it, the same on both", CI.openRolesApart(1) === "Plus 1 open role, counted apart in Open roles." && CI.openRolesApart(2) === "Plus 2 open roles, counted apart in Open roles." && CI.openRolesApart(0) === null && /openRolesApart\(openRolesN\(i\)\)/.test(page) && /openRolesApart\(openRolesN\(i\)\)/.test(people));
  // Your function: one set of words (yourFnWords), never "hired" for a posting.
  const fnI = (hired: string[], hiring: string[]) => ({ fnState: { hired, hiring, story: [] } });
  check("P2.4 hired in your function: the same words on both (a hire, else an open role, else none)", UM.yourFnWords(fnI(["Sales"], []), "Sales") === "Hired a fractional Sales before" && UM.yourFnWords(fnI([], ["Sales"]), "Sales") === "An open Sales role, no Sales hire on file yet" && UM.yourFnWords(fnI([], []), "Sales") === "Who leads sales: not checked yet");
  check("P2.4 the full record reads yourFnWords and the hire state, never i.fns (which counts open roles and stories as hires)", /yourFnWords\(i, fn\)/.test(page) && !/fn && i\.fns\.includes\(fn\)\) bits\.push\(`they hired in your function before`\)/.test(page) && /value: !fn \? "Set your function" : yourFnWords\(i, fn\)/.test(modelSrc));
  // Fit: the same fit on the table, the page and the record; and the words with no ideal client.
  const noIcp = UM.fitFor(tx, { icp: undefined, function: "Technology", clients: [] } as never);
  check("P2.4 no ideal client: 'Set your ideal client to see fit', on the page, the ring and the record", UM.fitCount(noIcp) === "Set your ideal client to see fit" && UM.fitSentence(noIcp) === "Set your ideal client to see fit." && /noIcp \? "Set your ideal client to see fit\."/.test(read("app/post/ui3/parts.tsx")) && /"Set your ideal client to see fit"/.test(page), { count: UM.fitCount(noIcp), asked: noIcp.asked });
  check("P2.4 the record's fit chip is the table's ring in words (fitFor, one source)", /const fit3 = fitFor\(i, ui\.me\)/.test(page) && /ui3Head \? <span className=\{`chip tp-tier tp-tier-big co-fit3/.test(page) && /f\.of \? `Fit \$\{f\.n\}\/\$\{f\.of\}`/.test(page) && /const fit = row\?\.fit;/.test(company) && /<FitRing fit=\{r\.fit\} \/>/.test(read("app/post/ui3/Targets.tsx")));
}

try {
  await main();
} catch (e) {
  failures++;
  console.log(`FAIL the checks threw: ${e instanceof Error ? e.stack : String(e)}`);
}
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
