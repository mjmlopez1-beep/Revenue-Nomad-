/**
 * Checks of Invite to collaborate (owner 2026-12-13): every place a fractional read "Not on Merlin yet" now has an
 * "Invite to collaborate" button (app/post/CollabInvite.tsx), and the rules behind it (lib/grow.ts, lib/growMail.ts,
 * lib/peers.ts inviteeFor, lib/fractionals.ts, lib/table.ts, app/api/grow/stop).
 *
 *   npx tsx scripts/test-collab.mts      exits 1 on any failure
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end, and fetch
 * replaced, so every email that would go out is caught here. Every person and address is made up.
 *
 *  1. The words: the draft the member edits, the email Merlin sends (the member's note, one link, "Don't invite me
 *     again"), no em dash, no tool words, Merlin never says "we".
 *  2. Sending: nothing without the member's tap; with an address Merlin holds, Merlin sends on the tap and the address
 *     never reaches the page; without one, the member's own email or a copied note and link.
 *  3. Limits: one Merlin-sent invite a person in 90 days, whoever taps; never to someone outside the US, someone who
 *     took their name off a seat, or anyone who tapped "Don't invite me again", which holds everywhere.
 *  4. After a tap: Invited with the date, for that member only.
 *  5. The screens: the label is gone from every look, the button takes its place, the filter reads "Not on Merlin".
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

const TEST_KEY = Buffer.alloc(32, 5).toString("base64");
const dir = mkdtempSync(path.join(tmpdir(), "rn-collab-"));
const DAY = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

const K = { sam: "p_5a5a5a5a5a5a5a5a5c01", lee: "p_1e1e1e1e1e1e1e1e1c02", nia: "p_0a1a0a1a0a1a0a1a0c03", rae: "p_2ae02ae02ae02ae02c04" };
const SAM_MAIL = "sam.brennick@fractional-mail.co";
const co = (id: string, name: string, hq: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq } });
const seat = (id: string, companyId: string, operator: string, role: string, fn: string, start: string, status: "Active" | "Ended", key: string) => ({
  id,
  companyId,
  verified: false,
  fields: { source: "Seat scan", operator, role, function: fn, type: "Fractional", start, status, end: status === "Active" ? "Ongoing" : "2025" },
  holderFrom: "public profile",
  holderKey: key,
});
const M = (id: string, name: string, title: string) => ({ id, name, email: `${id}@example.com`, title, token: `tok-${id}` });
const members = [M("mem_robin", "Robin Kearney", "Fractional CMO"), M("mem_mo", "Mo Lindqvist", "Fractional VP Sales")];
const seed = {
  builtAt: ago(30 * DAY),
  members,
  companies: [co("c_bright", "Brightloom Learning", "Raleigh, NC"), co("c_pollen", "Pollen Ledger", "Boston, MA"), co("c_lantern", "Lanternfield Data", "Pittsburgh, PA"), co("c_north", "Northwind Health", "Toronto, ON"), co("c_rae", "Sundial Metrics", "Minneapolis, MN")],
  engagements: [
    // Sam: two US seats, an address on file at one of their companies (a person record by the same name).
    seat("e_sam_bright", "c_bright", "Sam Brennick", "Fractional Head of RevOps", "RevOps", "2024-03", "Ended", K.sam),
    seat("e_sam_pollen", "c_pollen", "Sam Brennick", "Fractional Head of RevOps", "RevOps", "2026-02", "Active", K.sam),
    // Lee: one US seat, no address anywhere.
    seat("e_lee_one", "c_lantern", "Lee Single", "Fractional CFO", "Finance", "2025-06", "Active", K.lee),
    // Nia: one seat in the US and one in Canada: never invited.
    seat("e_nia_1", "c_lantern", "Nia Northward", "Fractional Head of Growth", "Growth", "2025-02", "Active", K.nia),
    seat("e_nia_2", "c_north", "Nia Northward", "Fractional Growth Lead", "Growth", "2021-02", "Ended", K.nia),
    // Rae: took their name off a seat (Remove my name): never invited.
    seat("e_rae_1", "c_rae", "Rae Removable", "Fractional VP Marketing", "Marketing", "2025-02", "Active", K.rae),
  ],
  contacts: [{ id: "p_sam", companyId: "c_pollen", engagementId: null, source: "Member", fields: { name: "Sam Brennick", title: "Fractional Head of RevOps", email: SAM_MAIL } }],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const unlocks: Record<string, string[]> = {};
for (const c of ["c_bright", "c_pollen", "c_lantern", "c_north", "c_rae"]) unlocks[`${c}.identity`] = ["mem_robin", "mem_mo"];
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks,
    seen: { mem_robin: ago(DAY), mem_mo: ago(DAY) },
    profiles: {
      mem_robin: { onboarded: true, function: "Marketing", title: "Fractional CMO" },
      mem_mo: { onboarded: true, function: "Sales", title: "Fractional VP Sales" },
    },
    names: { removed: { e_rae_1: { at: ago(5 * DAY), how: "removed" } } },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: TEST_KEY,
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RESEND_API_KEY: "test-key",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
});
for (const k of ["RN_EMAIL_API_URL", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_UNVERIFIED_NAMES_UNTIL"]) delete process.env[k];

type Mail = { to: string; from: string; subject: string; text: string; html: string };
const mails: Mail[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) === "https://api.resend.com/emails") {
    const b = JSON.parse(String(init?.body ?? "{}"));
    mails.push({ to: b.to[0], from: b.from, subject: b.subject, text: b.text, html: b.html });
  }
  return new Response("{}", { status: 200 });
}) as typeof fetch;

const EM_DASH = /—/;
const TOOL_WORDS = /\b(AI|A\.I\.|GPT|LLM|ChatGPT|Claude)\b/;
const WE = /\b(we|We|our|Our|us)\b/;

async function main() {
  const t = await import("../lib/table.ts");
  const G = await import("../lib/grow.ts");
  const Mm = await import("../lib/growMail.ts");
  const fr = await import("../lib/fractionals.ts");
  const BASE = "https://post.example.com";
  const recs = async (who: string) => {
    const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]);
    return fr.fractionalRecords(seed, s, t.memberByToken(seed, `tok-${who}`, s)!);
  };
  const seatRows = async (tok: string) => (await t.buildView(tok, { asMember: true, fresh: true })).companies.flatMap((c) => c.engagements ?? []);
  const recBy = async (who: string, name: string) => (await recs(who)).find((r) => r.name === name);

  /* ---------- 1. the words ---------- */
  console.log("\n1. The words");
  {
    const ui = read("app/post/CollabInvite.tsx");
    const draft = /I saw we both work fractional\$\{f\}\. I'm on Merlin, where fractionals share which companies hire and what they pay\. Want to compare notes there\?/.test(ui);
    check("the draft: the owner's words, with the person's function, for the member to edit", draft && /` in \$\{fn\}`/.test(ui) && /<textarea/.test(ui));
    check("the button reads Invite to collaborate, and Invited with the date after a tap", />\s*Invite to collaborate\s*</.test(ui) && /Invited \{fmtStamp\(/.test(ui));
    check("nothing is sent until the member taps: the sheet says so", /Nothing is sent until you tap\./.test(ui));
    check("with an address: Send from Merlin, and the address stays private", /Send from Merlin/.test(ui) && /email stays private, even to you/.test(ui));
    check("without one: the member's own email or the note and link copied", /Open my email/.test(ui) && /Copy note and link/.test(ui) && /mailto:\?/.test(ui));
    const strings = [...ui.matchAll(/"([^"\n]{12,})"|`([^`\n]{12,})`|>([^<>{}\n]{12,})</g)].map((m) => m[1] ?? m[2] ?? m[3]);
    check("the screen's words: no em dash, no tool words", !strings.some((x) => EM_DASH.test(x) || TOOL_WORDS.test(x)), strings.filter((x) => EM_DASH.test(x) || TOOL_WORDS.test(x)));
    const em = Mm.collabEmail({ inviter: "Robin Kearney", note: "Hi Sam,\n\nI saw we both work fractional in RevOps.\n\nRobin", link: `${BASE}/i/x1`, stopUrl: `${BASE}/api/grow/stop?i=x1` });
    check("the email: the subject names the member", em.subject === "Robin invited you to compare notes on Merlin", em.subject);
    check("the email: from <Inviter> via Merlin", em.fromName === "Robin Kearney via Merlin", em.fromName);
    check("the email: the member's note, word for word", em.text.includes("I saw we both work fractional in RevOps.") && em.html.includes("I saw we both work fractional in RevOps."));
    check("the email: one link to Merlin and a Don't invite me again link", em.text.includes(`${BASE}/i/x1`) && /Don(&#39;|'|’)t invite me again/.test(em.html) && em.text.includes(`${BASE}/api/grow/stop?i=x1`));
    const foot = em.text.slice(em.text.indexOf("asked Merlin"));
    check("the email's own words: no em dash, no tool words, Merlin never says we", ![em.subject, foot].some((x) => EM_DASH.test(x) || TOOL_WORDS.test(x) || WE.test(x)), foot);
    check("the email's own words say Merlin never shares their address", /never shares your email/.test(em.text));
    const stop = read("app/api/grow/stop/route.ts");
    check("the stop page: one tap, then nobody invites them again", /Don(&#39;|'|’|\\')t invite me again/.test(stop) && /Nobody will invite you again/.test(stop));
    check("the stop page: a plain GET changes nothing (mail scanners open links)", !/stopMail\(/.test(stop.slice(stop.indexOf("export async function GET"), stop.indexOf("export async function POST"))));
  }

  /* ---------- 2. sending ---------- */
  console.log("\n2. Sending");
  const sam = (await recBy("mem_robin", "Sam Brennick"))!;
  const lee = (await recBy("mem_robin", "Lee Single"))!;
  check("Sam and Lee can be invited (US seats, names on file)", !!sam?.invite && !!lee?.invite, { sam: sam?.invite, lee: lee?.invite });
  {
    const note = await G.growNote("tok-mem_robin", { who: `r:${sam.id}` });
    check("Sam: Merlin holds an address, so Send is offered", !!note && note.canSend && note.why === null, note);
    check("the address never reaches the page", !JSON.stringify(note).includes(SAM_MAIL) && !JSON.stringify(await fr.fractionalsView("tok-mem_robin")).includes(SAM_MAIL));
    const bySeat = await G.growNote("tok-mem_robin", { who: `s:${sam.invite!.seat}` });
    check("a seat holder's row finds the same person (s:<seat id>)", !!bySeat && bySeat.canSend && bySeat.name === "Sam Brennick", bySeat);
    check("opening the sheet sends nothing", mails.length === 0);
    const myNote = "Hi Sam,\n\nI saw we both work fractional in RevOps. I'm on Merlin, where fractionals share which companies hire and what they pay. Want to compare notes there?\n\nRobin";
    const r = await G.performGrow("tok-mem_robin", { type: "grow.invite", who: `r:${sam.id}`, how: "send", note: myNote }, BASE);
    check("the tap: one email to the address Merlin holds", mails.length === 1 && mails[0].to === SAM_MAIL, mails.map((m) => m.to));
    check("it carries the member's note and Don't invite me again", !!mails[0] && mails[0].text.includes("Want to compare notes there?") && /Don(&#39;|'|’)t invite me again/.test(mails[0].html), mails[0]?.subject);
    check("from Robin Kearney via Merlin", !!mails[0] && /Robin Kearney via Merlin/.test(mails[0].from), mails[0]?.from);
    check("the answer names nobody's address", /Sent\. Merlin emailed Sam your note\./.test(r.message) && !r.message.includes(SAM_MAIL), r.message);
    const s = await t.loadState();
    const inv = s.grow!.invites.find((x) => x.id === r.id)!;
    check("kept as an Invite to collaborate on Sam's record: no reminder", !!inv && inv.collab === true && inv.rec === `r:${sam.id}`);

    const leeNote = await G.growNote("tok-mem_robin", { who: `r:${lee.id}` });
    check("Lee: no address, so no Send; the member sends it", !!leeNote && !leeNote.canSend && leeNote.why === null, leeNote);
    let err = "";
    try {
      await G.performGrow("tok-mem_robin", { type: "grow.invite", who: `r:${lee.id}`, how: "send", note: "Hi Lee" }, BASE);
    } catch (e) {
      err = (e as Error).message;
    }
    check("a Send for Lee is refused in words the member can act on", /doesn't have Lee's email/.test(err), err);
    const c = await G.performGrow("tok-mem_robin", { type: "grow.invite", who: `r:${lee.id}`, how: "copy" }, BASE);
    check("the copied note is kept for the member, and nothing is emailed", !!c.id && mails.length === 1);
  }

  /* ---------- 3. limits ---------- */
  console.log("\n3. Limits");
  {
    const moNote = await G.growNote("tok-mem_mo", { who: `r:${sam.id}` });
    check("one Merlin-sent invite a person in 90 days, whoever taps: Mo gets no Send", !!moNote && !moNote.canSend && /in the last 90 days/.test(moNote.why ?? ""), moNote);
    let err = "";
    try {
      await G.performGrow("tok-mem_mo", { type: "grow.invite", who: `r:${sam.id}`, how: "send", note: "Hi Sam, Mo here." }, BASE);
    } catch (e) {
      err = (e as Error).message;
    }
    check("and a Send from Mo is refused", /in the last 90 days/.test(err) && mails.length === 1, err);
    const cp = await G.performGrow("tok-mem_mo", { type: "grow.invite", who: `r:${sam.id}`, how: "copy" }, BASE);
    check("Mo can still send it from his own email (a copied link)", !!cp.id);

    const nia = await recBy("mem_robin", "Nia Northward");
    const rae = await recBy("mem_robin", "Rae Removable");
    check("someone with a seat outside the US: no invite offered", !!nia && !nia.invite && !nia.onMerlin, nia?.invite);
    check("someone who used Remove my name: no invite offered", !rae || !rae.invite, rae?.invite);
    check("no note for them either", (await G.growNote("tok-mem_robin", { who: nia ? `r:${nia.id}` : "r:none" })) === null);

    // Sam taps Don't invite me again in Robin's email.
    const s0 = await t.loadState();
    const samInv = s0.grow!.invites.find((x) => x.collab && x.rec === `r:${sam.id}`)!;
    check("the stop link is known as an Invite to collaborate's", (await G.stopMailKnown(samInv.id)) === "collab");
    check("Don't invite me again acts", await G.stopMail(samInv.id));
    const s1 = await t.loadState();
    check("Sam is on the never-invite list by person, and the address on the never-email list", !!s1.grow!.noInvite?.includes(`r:${sam.id}`) && s1.grow!.noMail.includes(samInv.to));
    check("honored everywhere: no button for Robin or Mo", !(await recBy("mem_robin", "Sam Brennick"))?.invite && !(await recBy("mem_mo", "Sam Brennick"))?.invite);
    check("honored everywhere: no note by record or by seat", (await G.growNote("tok-mem_mo", { who: `r:${sam.id}` })) === null && (await G.growNote("tok-mem_mo", { who: `s:${sam.invite!.seat}` })) === null);
    let e2 = "";
    try {
      await G.performGrow("tok-mem_mo", { type: "grow.invite", who: `r:${sam.id}`, how: "copy" }, BASE);
    } catch (e) {
      e2 = (e as Error).message;
    }
    check("honored everywhere: not even a copied link is recorded", e2.length > 0, e2);
    const v = await seatRows("tok-mem_mo");
    const samSeats = new Set([t.tableInternals.pubId("e_sam_bright"), t.tableInternals.pubId("e_sam_pollen")]);
    const offered = v.filter((e) => samSeats.has(e.id) && e.invite);
    check("honored everywhere: the company pages' seat rows offer no invite", offered.length === 0, offered.length);
    const bad = v.filter((e) => [t.tableInternals.pubId("e_rae_1"), t.tableInternals.pubId("e_nia_2")].includes(e.id) && e.invite).map((e) => e.id === t.tableInternals.pubId("e_rae_1") ? "rae" : "nia");
    check("a person who used Remove my name, or is outside the US, gets no seat-row invite either", bad.length === 0, bad);
  }

  /* ---------- 4. after a tap ---------- */
  console.log("\n4. After a tap");
  {
    const leeR = await recBy("mem_robin", "Lee Single");
    check("Robin sees Invited with the date on Lee", !!leeR?.invite?.at && Date.now() - Date.parse(leeR.invite.at) < DAY, leeR?.invite);
    const leeMo = await recBy("mem_mo", "Lee Single");
    check("Mo, who didn't tap, still sees the button", !!leeMo?.invite && !leeMo.invite.at, leeMo?.invite);
    const row = (await seatRows("tok-mem_robin")).find((e) => e.id === t.tableInternals.pubId("e_lee_one"));
    check("the company page's seat row says Invited too", !!row?.invite?.at, row?.invite);
  }

  /* ---------- 5. the screens ---------- */
  console.log("\n5. The screens");
  {
    const files = [
      "app/post/fractionals/FractionalsPage.tsx",
      "app/post/Fractionals.tsx",
      "app/post/ui3/work/community/CommunityPage.tsx",
      "app/post/Invite.tsx",
      "app/post/company/sections/Seats.tsx",
      "app/post/ui3/CompanyPeople.tsx",
      "app/post/Peers.tsx",
      "app/post/PeerSheets.tsx",
      "app/post/fractionalsModel.ts",
      "app/post/find/findModel.ts",
      "app/post/Moves.tsx",
    ];
    const label = files.filter((f) => read(f).split("\n").some((l) => /Not on Merlin yet/.test(l) && !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)));
    check("no fractional reads Not on Merlin yet in any look", label.length === 0, label);
    const uses = ["app/post/fractionals/FractionalsPage.tsx", "app/post/Fractionals.tsx", "app/post/Invite.tsx", "app/post/ui3/CompanyPeople.tsx", "app/post/Peers.tsx"].filter((f) => !/<CollabButton\b/.test(read(f)));
    check("the button takes its place: Fractionals (both looks), seat holders, the person view, your network", uses.length === 0, uses);
    check("ui3's directory uses the same row action", /RowAction/.test(read("app/post/ui3/work/community/CommunityPage.tsx")) && /<CollabButton\b/.test(read("app/post/fractionals/FractionalsPage.tsx")));
    const m = await import("../app/post/fractionalsModel.ts");
    check("the filter reads Not on Merlin", m.FX_CHIPS.find((c) => c.key === "off")?.label === "Not on Merlin");
    const fp = read("app/post/fractionals/FractionalsPage.tsx");
    const cp = read("app/post/ui3/work/community/CommunityPage.tsx");
    check("no chip count unless a filter or view narrows it", /chipScoped \? <>/.test(fp) && /const chipScoped = viewNow !== "all" \|\| fxAny\(f\)/.test(fp) && /fxScoped \? ` \(\$\{chipN/.test(cp));
    check("the button is a big tap target", /min-height:\s*44px/.test(read("app/post/collab.css")));
  }

  rmSync(dir, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  rmSync(dir, { recursive: true, force: true });
  process.exit(1);
});
