/**
 * Checks of finding the fractionals a member knows (lib/fractionalSignals.ts, lib/growCandidates.ts, lib/growMine.ts,
 * lib/grow.ts knownInvite and the invites, lib/growCore.ts mapCardWords):
 *
 *   npx tsx scripts/test-network-mining.mts
 *
 * No private data and no network: the made-up world of scripts/networkWorld.mts (a heavily connected member, 620
 * LinkedIn connections, 160 Google contacts, 90 people met) in a temporary folder, removed at the end, and fetch
 * replaced, so every email that would go out is caught here. Every person and company is made up.
 *
 *  1. Signals: every title in the table graded as expected, an address at a fractional firm, Merlin's record by profile
 *     link, address and firm domain plus name, the member's own Claude or ChatGPT, Granola (weak: ordering only).
 *  2. Merging: one person across sources, two people with one name kept apart.
 *  3. Who is never offered: members (offered as On Merlin, connect), California, abroad, opted out, test accounts.
 *  4. The 90-day rule: a member's invite hides them, a failed send doesn't, Merlin's starter and claim emails never do.
 *  5. Ranking: the record first, strong before likely, more in touch first.
 *  6. The heavily connected member: hundreds of fractionals, quickly, from the December 2026 file and the classic one.
 *  7. The sheet and the invites: Name or email, no address on the page, an invite through the record's held address,
 *     no address counted, the member's own LinkedIn send remembered.
 *  8. Home's Your map card: the words with real numbers, Build your network, the faces, Find more; the 2-day rotation of its
 *     targets and faces (a fresh signal first), up to 3 chips and +N matching the headline, the invite ticking the faces shown.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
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
const DAY = 86_400_000;

const dir = mkdtempSync(path.join(tmpdir(), "rn-netmine-"));
const dirDec = mkdtempSync(path.join(tmpdir(), "rn-netmine-dec-"));
const W = await import("./networkWorld.mts");
const world = W.buildWorld(dir, { export: "classic" });
const dec = W.buildWorld(dirDec, { export: "dec2026" });

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RESEND_API_KEY: "test-key",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_GOOGLE: "1",
});
for (const k of ["RN_EMAIL_API_URL", "RN_DIGEST", "RN_DIGEST_ALL", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_ADMIN_EMAILS", "RN_GRANOLA"]) delete process.env[k];

type Mail = { to: string; from: string; subject: string };
const mails: Mail[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url === "https://api.resend.com/emails") {
    const body = JSON.parse(String(init?.body ?? "{}"));
    mails.push({ to: body.to[0], from: body.from, subject: body.subject });
  }
  return new Response("{}", { status: 200 });
}) as typeof fetch;

async function main() {
  const t = await import("../lib/table.ts");
  const G = await import("../lib/grow.ts");
  const C = await import("../lib/growCore.ts");
  const K = await import("../lib/growCandidates.ts");
  const S = await import("../lib/fractionalSignals.ts");
  const F = await import("../lib/fractionalFirms.ts");
  const T = t.tableInternals;
  type St = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const mutate = (f: (s: St) => void) => T.mutate((s) => void f(s as unknown as St));
  const now = Date.now();
  const merge = (people: Parameters<typeof K.mergePeople>[0], firm?: Set<string>) => K.mergePeople(people, { nowMs: now, firmDomains: firm, self: "owen.hub@example.com" });
  const rank = (m: ReturnType<typeof merge>) => K.rankCandidates(m, { idOf: (k) => k, invited: () => false, optedOut: () => false, isTest: () => false });

  /* ---------- 1. Signals ---------- */
  console.log("\n1. Signals");
  {
    const bad = W.TITLES.filter((x) => S.gradeOf(S.titleSignals(x.t, x.c)[0]?.w ?? 0) !== x.grade).map((x) => x.t);
    check(`every title in the table graded as expected (${W.TITLES.length} titles: strong, likely, or not a fractional)`, bad.length === 0, bad);
    const g = (t: string, c?: string) => S.gradeOf(S.titleSignals(t, c)[0]?.w ?? 0);
    check("strong: fractional, interim, part-time, outsourced, on-demand, for hire, a C-level for several companies", ["Fractional CMO", "Interim CFO", "Part-time CFO", "Outsourced CFO", "On-demand CFO", "CXO for hire", "CMO for multiple B2B startups", "vCFO"].every((x) => g(x) === "strong"));
    check("likely: an advisor, a C-level consultant, a practice founder, two C-level seats at once", g("Revenue Advisor") === "likely" && g("CFO Consultant") === "likely" && g("Founder", "Northbeam Advisory") === "likely" && g("CRO at Lumen Labs | CMO at Boltworks") === "likely");
    check("never: a financial advisor, a plain C-level, a founder of a product company, a consultant at a bank", [g("Financial Advisor", "Edward Jones"), g("CFO", "Acme"), g("Founder", "Harbor Robotics"), g("Consultant", "Ironleaf Bank"), g("Chief Executive Officer")].every((x) => x === null));
    check("each reason says the title in their words", S.titleSignals("Fractional CMO")[0]?.why === "Title says Fractional CMO", S.titleSignals("Fractional CMO")[0]);
    check("the weights: record 100, Claude or ChatGPT 90, a fractional title 80, a fractional firm's address 60, a meeting title 8", S.WEIGHTS.record === 100 && S.WEIGHTS.claude === 90 && S.WEIGHTS.title === 80 && S.WEIGHTS.firmDomain === 60 && S.WEIGHTS.meetTitle === 8 && S.STRONG === 80 && S.LIKELY === 40);
    check("the firm list: known fractional firms, lowercase domains", F.FRACTIONAL_FIRM_DOMAINS.length >= 5 && F.FRACTIONAL_FIRM_DOMAINS.every((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)));
    check("an address at a fractional firm: likely, with the reason", S.domainSignal(`pat@${F.FRACTIONAL_FIRM_DOMAINS[0]}`)?.why === "Email at a fractional firm" && S.gradeOf(S.domainSignal(`pat@${F.FRACTIONAL_FIRM_DOMAINS[0]}`)!.w) === "likely");
    check("a seat holder's own firm counts the same; any other domain doesn't", !!S.domainSignal("pat@holderfirm3.example.com", new Set(["holderfirm3.example.com"])) && S.domainSignal("pat@acme.example.com", new Set(["holderfirm3.example.com"])) === null);
    // Granola, weak: a meeting about fractional work orders people, never offers anyone by itself.
    const gr = merge([{ src: "granola", name: "Gina Callpeer", email: "gina@callpeer.example.com", title: null, meetings: 3, meetTitles: ["Fractional CFO intro"] }]);
    check("Granola alone (a call about fractional work) never makes someone a fractional", gr.length === 0, gr);
    const both = merge([
      { src: "contacts", name: "Hana Twice", email: "hana@twice.example.com", title: "Interim CFO" },
      { src: "granola", name: "Hana Twice", email: "hana@twice.example.com", title: null, meetings: 6, last: new Date(now - 3 * DAY).toISOString(), meetTitles: ["Fractional intro"] },
      { src: "contacts", name: "Ivo Once", email: "ivo@once.example.com", title: "Interim CFO" },
    ]);
    const r = rank(both).people;
    check("Granola raises who they meet: 6 meetings ranks first, with the meetings as a reason", r[0]?.name === "Hana Twice" && r[0].why.includes("6 meetings since " + new Date(now - 3 * DAY).toISOString().slice(0, 4)) && r[0].src.includes("granola"), r.map((x) => [x.name, x.why]));
    const cl = merge([{ src: "claude", name: "Cleo Saved", email: null, title: null, claude: true }]);
    check("their own Claude or ChatGPT says so: strong, and says where it came from", cl[0]?.grade === "strong" && cl[0].why[0] === "Your Claude or ChatGPT says they're a fractional" && cl[0].reach === "none", cl);
    const save = read("lib/mcp/server.ts");
    check("save_my_network takes relationship fractional", /"fractional"/.test(save) && /relationship/.test(save));
  }

  /* ---------- 2. Merging ---------- */
  console.log("\n2. Merging");
  {
    const m = merge([
      { src: "linkedin", name: "Rae Across", email: null, title: "Fractional CRO", slug: "rae-across" },
      { src: "contacts", name: "Rae Across", email: "rae@across.example.com", title: null, meetings: 2 },
      { src: "calendar", name: "rae@across.example.com", email: "rae@across.example.com", title: null, meetings: 4 },
    ]);
    check("one person across LinkedIn, contacts and the calendar: one row, every source, the address kept", m.length === 1 && m[0].src.length === 3 && m[0].email === "rae@across.example.com" && m[0].reach === "email", m);
    const two = merge([
      { src: "contacts", name: "Sam Same", email: "sam1@one.example.com", title: "Fractional CFO" },
      { src: "contacts", name: "Sam Same", email: "sam2@two.example.com", title: "Interim CMO" },
    ]);
    check("two people with one name and different addresses stay two", two.length === 2, two.length);
    check("one row a person on the sheet's ids too", new Set(rank(two).people.map((x) => x.id)).size === 2);
  }

  /* ---------- 3. Who is never offered ---------- */
  console.log("\n3. Who is never offered");
  {
    await mutate((s) => {
      const net = s.network.mem_hub;
      net.con.loose.push(
        { key: "jo.joined@example.com", email: "jo.joined@example.com", name: "Jo Joined", title: "Fractional CMO", meetings: 2, src: ["contacts"], domain: "example.com" },
        { key: "ana@abroad.example.de", email: "ana@abroad.co.uk", name: "Ana Abroad", title: "Fractional CFO", meetings: 2, src: ["contacts"], domain: "abroad.co.uk" },
        { key: "otto@optout.example.com", email: "otto@optout.example.com", name: "Otto Optout", title: "Fractional CFO", meetings: 2, src: ["contacts"], domain: "optout.example.com" },
        { key: "test@tester.example.com", email: "test.account@tester.example.com", name: "Test Account", title: "Fractional CFO", src: ["contacts"], domain: "tester.example.com" },
      );
      (s.grow ??= { invites: [], noMail: [], cap: {}, offer: {} }).noMail ??= [];
      s.grow.noMail.push(G.mailKey("otto@optout.example.com"));
    });
    const k = (await G.knownInvite("tok-hub", now))!;
    const names = k.people.map((x) => x.name);
    check("a member in their sources: never an invite, offered as On Merlin, connect", !names.includes("Jo Joined") && k.members.some((x) => x.name.startsWith("Jo")), k.members.map((x) => x.name));
    check("abroad (a country's own domain): never offered", !names.includes("Ana Abroad") && k.skipped.away > 0, k.skipped);
    check("opted out: never offered", !names.includes("Otto Optout") && k.skipped.optedOut >= 1, k.skipped);
    check("a test account: never offered", !names.includes("Test Account") && k.skipped.test >= 1, k.skipped);
    // The seat holder at the California company (c_w39) is on the member's LinkedIn by profile link.
    const ca = W.nameOf(1039);
    check("a seat holder in California: never offered", !names.includes(ca));
    check("no address reaches the page", !JSON.stringify(k).includes("@"));
  }

  /* ---------- 4. The 90-day rule ---------- */
  console.log("\n4. The 90-day rule");
  {
    const k0 = (await G.knownInvite("tok-hub", now))!;
    const one = k0.people.find((x) => x.reach === "email" && !x.who)!;
    const two = k0.people.filter((x) => x.reach === "email" && !x.who)[1];
    const r = await G.performGrow("tok-hub", { type: "grow.inviteMany", ids: [one.id] }, "https://post.example.com");
    const k1 = (await G.knownInvite("tok-hub", now))!;
    check("the member's own invite hides them for 90 days", r.sent === 1 && !k1.people.some((x) => x.id === one.id), r);
    const k91 = (await G.knownInvite("tok-hub", now + 91 * DAY))!;
    check("after 90 days, and closed, they can be invited again", k91.people.some((x) => x.id === one.id));
    // Another member's invite to the same address in the last 90 days hides them too (one person, one invite a season).
    const email2 = world.gcon.find((p) => p.name === two.name)?.email;
    await mutate((s) => {
      s.grow.invites.push({ id: "inv_jo", by: "mem_jo", to: G.mailKey(email2!), src: "one", at: new Date(now - 30 * DAY).toISOString(), sent: new Date(now - 30 * DAY).toISOString(), closed: new Date(now - 22 * DAY).toISOString(), path: "/" });
    });
    check("another member's invite in the last 90 days hides them", !!email2 && !(await G.knownInvite("tok-hub", now))!.people.some((x) => x.id === two.id), email2 ? "" : "no address");
    // A send that failed doesn't count.
    await mutate((s) => {
      const x = s.grow.invites.find((i: { id: string }) => i.id === "inv_jo");
      x.failed = true;
    });
    check("a send that failed doesn't count", (await G.knownInvite("tok-hub", now))!.people.some((x) => x.id === two.id));
    // Merlin's own bulk emails (the starter emails, the Claim your seat pilot) never write State.grow.invites.
    const writers = ["lib/starter/run.ts", "lib/starter/store.ts", "lib/ownsites/run.ts", "lib/ownsites/store.ts", "scripts/claim-outreach.mjs"].filter((p) => {
      try {
        return /invites\.push|grow\.invites|growOf\(/.test(read(p));
      } catch {
        return false;
      }
    });
    check("Merlin's starter emails and the Claim your seat outreach never count as an invite", writers.length === 0, writers);
    check("only a member's invite writes one (lib/grow.ts)", (read("lib/grow.ts").match(/g\.invites\.push/g) ?? []).length >= 3);
  }

  /* ---------- 5. Ranking ---------- */
  console.log("\n5. Ranking");
  {
    const k = (await G.knownInvite("tok-hub", now))!;
    const firstLikely = k.people.findIndex((x) => x.grade === "likely");
    const lastStrong = k.people.map((x) => x.grade).lastIndexOf("strong");
    check("strong before likely", firstLikely === -1 || lastStrong < firstLikely, [lastStrong, firstLikely]);
    check("Merlin's record first", /On Merlin's record|Held a fractional seat/.test(k.people[0]?.line ?? ""), k.people[0]?.line);
    const strong = k.people.filter((x) => x.grade === "strong");
    check("scores never rise down the list", k.people.every((x, i) => i === 0 || k.people[i - 1].score >= x.score));
    check("each one keeps where Merlin saw them and why", strong.every((x) => x.src.length > 0 && x.why.length > 0 && x.why.length <= 3));
  }

  /* ---------- 6. The heavily connected member ---------- */
  console.log("\n6. The heavily connected member");
  {
    let t0 = Date.now();
    const k = (await G.knownInvite("tok-hub", now))!;
    const ms = Date.now() - t0;
    const rec = k.people.filter((x) => x.who).length;
    console.log(`  classic file: ${k.total} offered (${k.people.filter((x) => x.grade === "strong").length} strong), ${rec} on Merlin's record, ${ms} ms`);
    check("the classic LinkedIn file plus Google: hundreds offered", k.total >= 300, k.total);
    check("Merlin's record found by profile link (36 seat holders in the file)", rec === 36, rec);
    const reach = k.people.filter((x) => x.reach === "linkedin").length;
    check("a LinkedIn connection with no address is offered, to invite on LinkedIn", reach > 100, reach);
    // Without the LinkedIn file: the same seat holders found by the address on record (10) and their firm's domain (6).
    const liRows = (world.state as St).paths.mem_hub.linkedin;
    await mutate((s) => {
      delete s.paths.mem_hub.linkedin;
    });
    const kg = (await G.knownInvite("tok-hub", now))!;
    const byWay = kg.people.filter((x) => x.who).length;
    check("without LinkedIn: Merlin's record found by the address on record and by firm domain plus name", byWay === 16, byWay);
    await mutate((s) => {
      s.paths.mem_hub.linkedin = liRows;
    });
    check("in under 3 seconds", ms < 3000, ms);
    // The December 2026 file: names and profile links only.
    await mutate((s) => {
      s.paths.mem_hub.linkedin = (dec.state as St).paths.mem_hub.linkedin;
    });
    t0 = Date.now();
    const kd = (await G.knownInvite("tok-hub", now))!;
    const recD = kd.people.filter((x) => x.who).length;
    console.log(`  December 2026 file: ${kd.total} offered, ${recD} on Merlin's record, ${Date.now() - t0} ms`);
    check("the December 2026 file (names and profile links only): its seat holders found by profile link", recD >= 30, recD);
    check("and Google's titles still find the rest: more than 100 offered", kd.total > 100, kd.total);
    check("a connection with no title and no record is never offered on a guess", kd.people.every((x) => x.who || x.src.some((y) => y !== "linkedin")));
    // Google off: LinkedIn alone still finds the seat holders.
    process.env.RN_GOOGLE = "0";
    const k0 = (await G.knownInvite("tok-hub", now))!;
    check("Google off: the LinkedIn file alone still finds people", k0.total >= 30, k0.total);
    process.env.RN_GOOGLE = "1";
    // Back to the classic file for the rest.
    await mutate((s) => {
      s.paths.mem_hub.linkedin = (world.state as St).paths.mem_hub.linkedin;
    });
  }

  /* ---------- 7. The sheet and the invites ---------- */
  console.log("\n7. The sheet and the invites");
  {
    const all = (await G.knownInvite("tok-hub", now))!;
    const pick = all.people.find((x) => x.grade === "strong" && !x.who)!;
    const q = await G.knownInvite("tok-hub", now, { q: pick.name.split(" ")[1] });
    check("Name or email narrows the list by name", !!q && q.people.length >= 1 && q.people.every((x) => x.name.includes(pick.name.split(" ")[1])) && q.total === all.total, [q?.people.length, q?.total]);
    const lim = await G.knownInvite("tok-hub", now, { limit: 5 });
    check("limit: the first 5, the total still said", lim?.people.length === 5 && lim.total === all.total);
    // Someone on Merlin's record with an address on record: the invite goes there, through the seat's claim link.
    const recs = all.people.filter((x) => x.who);
    const before = mails.length;
    const r = await G.performGrow("tok-hub", { type: "grow.inviteMany", ids: recs.slice(0, 40).map((x) => x.id) }, "https://post.example.com");
    check("Merlin's record: sent where Merlin holds an address, the rest counted as no address", (r.sent ?? 0) >= 1 && (r.noAddress ?? 0) >= 1 && mails.length - before === r.sent, r);
    check("each invite reads from the member, via Merlin", mails.slice(before).every((m) => /Owen Hub via Merlin/.test(m.from)));
    const after = (await G.knownInvite("tok-hub", now))!;
    check("and they leave the list", after.people.filter((x) => x.who).length === recs.length - (r.sent ?? 0), [recs.length, r.sent, after.people.filter((x) => x.who).length]);
    // A LinkedIn connection with no address: the member sends it on LinkedIn, and the list remembers.
    const li = after.people.find((x) => x.reach === "linkedin" && !x.who)!;
    const note = await G.growNote("tok-hub", { kc: li.id });
    check("Invite on LinkedIn: the note is drafted, with no address", !!note && !!note.mail && !JSON.stringify(note).includes("@example"), note);
    await G.performGrow("tok-hub", { type: "grow.invite", kc: li.id, how: "linkedin" }, "https://post.example.com");
    check("after the member sends it themselves, they leave the list", !(await G.knownInvite("tok-hub", now))!.people.some((x) => x.id === li.id));
    const noMail = after.people.find((x) => x.reach === "linkedin" && !x.who && x.id !== li.id)!;
    const one = await G.performGrow("tok-hub", { type: "grow.inviteMany", ids: [noMail.id] }, "https://post.example.com").then(
      () => "sent",
      (e: Error) => e.message,
    );
    check("Invite with no address says what to do", one === `Merlin has no email for ${noMail.name.split(" ")[0]}. Invite them on LinkedIn.`, one);
  }

  /* ---------- 8. Home's Your map card ---------- */
  console.log("\n8. Home's Your map card");
  {
    const w = (c: Partial<Parameters<typeof C.mapCardWords>[0]>) => C.mapCardWords({ known: 0, onMerlin: 0, targets: 0, offered: 0, sources: true, ...c });
    const a = w({ known: 340, onMerlin: 28, offered: 300 });
    check("the headline states the fact with real numbers", a.head === "You know 340 fractionals. 28 are on Merlin." && a.tab === "Your map", a);
    check("the button reads Build your network, never a count", a.invite === "Build your network" && C.MAP_INVITE === "Build your network");
    const b = w({ known: 340, onMerlin: 28, offered: 300, targets: 4 });
    check("targets first: You have a way in at 4 of your targets.", b.head === "You have a way in at 4 of your targets." && b.line === "340 fractionals you know. Invite these 5 to Merlin.", b);
    check("the line names the faces as people to invite, with the faces' count", w({ known: 1172, onMerlin: 28, offered: 300, faces: 5 }).line === "Invite these 5 to Merlin. Their clients become your warm paths." && w({ known: 1172, onMerlin: 0, offered: 2, faces: 2, targets: 3 }).line === "1,172 fractionals you know. Invite these 2 to Merlin." && w({ known: 40, onMerlin: 40, offered: 0, targets: 2 }).line === "You know 40 fractionals. 40 are on Merlin." && w({ known: 9, onMerlin: 1, offered: 1, faces: 1 }).line === "Invite this one to Merlin. Their clients become your warm paths.");
    check("the on-Merlin count stays in the headline", a.head.includes("28 are on Merlin.") && w({ known: 9, onMerlin: 0, offered: 1 }).head.includes("None are on Merlin yet."));
    check("no sources: names what to add, no button", w({ sources: false }).head === "Merlin hasn't seen your network yet." && w({ sources: false }).invite === null);
    check("nobody to offer: no button", w({ known: 3, onMerlin: 3 }).invite === null);
    const lines = [a, b, w({ sources: false }), w({}), w({ known: 1, onMerlin: 1, offered: 0 }), w({ known: 1234567, onMerlin: 0, offered: 9, targets: 3 }), w({ known: 1234567, onMerlin: 999999, offered: 9, targets: 3 })];
    check("no line opens with a bare It or This", lines.every((x) => !/^(It|This)\b/.test(x.line ?? "") && !/^(It|This)\b/.test(x.head)));
    check("one line at most, 12 words or fewer, no em dash", lines.every((x) => !x.line || x.line.split(/\s+/).length <= 12) && lines.every((x) => !/—/.test(`${x.head} ${x.line ?? ""}`)), lines);
    check("one of each: singular words", w({ known: 1, onMerlin: 1, offered: 0 }).head === "You know 1 fractional. 1 is on Merlin.");
    check("the Find more buttons: 2 to 4 words", Object.values(C.FIND_WORDS).every((x) => x.add.split(" ").length >= 2 && x.add.split(" ").length <= 4));
    /* The card changes at least every 2 days (owner, Dec 19, 2026), a fresh signal first, and never a count the chips contradict. */
    const cos = Array.from({ length: 9 }, (_, i) => `co${i}`);
    const win = C.mapWindow(now);
    const pick = (w0: number, fresh?: (x: string) => boolean) => C.mapRotate(cos, C.MAP_TARGET_CHIPS, "mem_x:cos", w0, fresh);
    check("a window is 2 UTC days: the same pick all window, a new one 2 days on", C.mapWindow(now) === C.mapWindow(Math.floor(now / (2 * DAY)) * 2 * DAY) && C.mapWindow(now + 2 * DAY) === win + 1 && JSON.stringify(pick(win)) === JSON.stringify(pick(C.mapWindow(Math.floor(now / (2 * DAY)) * 2 * DAY + 2 * DAY - 1))));
    const runs = Array.from({ length: 12 }, (_, i) => pick(win + i).slice().sort().join(","));
    check("with more than 3 targets, no two windows running show the same set", runs.every((r, i) => i === 0 || r !== runs[i - 1]) && runs.every((r) => r.split(",").length === 3), runs);
    check("and every target comes round", new Set(runs.flatMap((r) => r.split(","))).size === cos.length);
    check("4 targets still change each window", Array.from({ length: 6 }, (_, i) => C.mapRotate(cos.slice(0, 4), 3, "m", win + i).sort().join(",")).every((r, i, xs) => i === 0 || r !== xs[i - 1]));
    check("3 or fewer: all of them, in order", JSON.stringify(C.mapRotate(cos.slice(0, 3), 3, "m", win)) === JSON.stringify(cos.slice(0, 3)) && C.mapRotate([], 3, "m", win).length === 0);
    const hot = (x: string) => x === "co7";
    check("a company with a new signal comes first, in every window", Array.from({ length: 6 }, (_, i) => pick(win + i, hot)[0]).every((x) => x === "co7"));
    const allHot = Array.from({ length: 6 }, (_, i) => pick(win + i, () => true).slice().sort().join(","));
    check("even when every one is fresh, one slot rotates (the set changes)", allHot.every((r, i) => i === 0 || r !== allHot[i - 1]), allHot);
    check("the faces rotate among the strongest 15, 5 at a time, a new set each window", (() => {
      const pool = Array.from({ length: 15 }, (_, i) => `f${i}`);
      const f = Array.from({ length: 6 }, (_, i) => C.mapRotate(pool, C.MAP_FACES, "mem_x:faces", win + i).sort().join(","));
      return C.MAP_FACE_POOL === 15 && f.every((r, i) => (i === 0 || r !== f[i - 1]) && r.split(",").length === 5);
    })());
    const gsrc = read("lib/grow.ts");
    check("growTile: targets by mapRotate with freshCompanies first, faces by mapRotate over the top 15, the line told the faces' count", /mapRotate\(targetCos, MAP_TARGET_CHIPS, `\$\{me\.id\}:cos`, win, \(x\) => fresh\.has\(x\.id\)\)/.test(gsrc) && /mapRotate\(c\.list\.slice\(0, MAP_FACE_POOL\), MAP_FACES, `\$\{me\.id\}:faces`, win\)/.test(gsrc) && /faces: faces\.length/.test(gsrc));
    check("the chips and +N add up to the headline's count", /more: targetCos\.length - shownCos\.length/.test(gsrc) && /targets: targetCos\.length/.test(gsrc));
    const gtx = read("app/post/ui3/GrowTile.tsx");
    check("the card draws a locked target as This company and +N opens your map", /<span>This company<\/span>/.test(gtx) && /data-map-more=\{k\.more\}/.test(gtx) && /\+\{k\.more\}/.test(gtx) && (gtx.match(/onClick=\{\(\) => c\.openPage\("warm"\)\}/g) ?? []).length >= 3);
    {
      // A fresh signal, end to end: a leader who arrived yesterday at a company makes it fresh; one 5 days ago doesn't.
      const seed = await t.loadSeed();
      const hubMe = t.memberByToken(seed, "tok-hub", await t.loadState())!;
      const [c1, c2] = seed.companies;
      await mutate((s) => {
        s.leaderArrivals = [...(s.leaderArrivals ?? []), { companyId: c1.id, fn: "Sales", kind: "arrive", level: "VP", at: new Date(now - DAY).toISOString() }, { companyId: c2.id, fn: "Sales", kind: "arrive", level: "VP", at: new Date(now - 5 * DAY).toISOString() }];
      });
      const fr = G.freshCompanies(seed, await t.loadState(), hubMe, now);
      check("freshCompanies: a leader who arrived in the last 2 days is fresh, by either id; 5 days ago is not", fr.has(c1.id) && fr.has(T.pubId(c1.id)) && !fr.has(c2.id), [...fr].slice(0, 6));
      await mutate((s) => {
        s.leaderArrivals = (s.leaderArrivals ?? []).filter((x: { companyId: string }) => x.companyId !== c1.id && x.companyId !== c2.id);
      });
    }
    const tile = (await G.growTile("tok-hub", now))!;
    const tileLater = (await G.growTile("tok-hub", now + 2 * DAY))!;
    check("the faces change 2 days on, and the invite ticks exactly the faces shown", tile.card.faces.map((f) => f.id).sort().join() !== tileLater.card.faces.map((f) => f.id).sort().join() && /openInviteKnown\(faces\.map\(\(f\) => f\.id\)\)/.test(gtx) && /const faces = k\.faces;/.test(gtx));
    check("the tile's chips never contradict its headline", (() => {
      const m = tile.card.head.match(/^You know someone at ([\d,]+) of your targets\.$/);
      const n = tile.card.targets.length + tile.card.more;
      return m ? Number(m[1].replace(/,/g, "")) === n && tile.card.targets.length <= 3 : n === 0;
    })(), { head: tile.card.head, targets: tile.card.targets.length, more: tile.card.more });
    check("the card: up to 5 faces, initials and one reason each, Build your network", tile.card.faces.length === 5 && tile.card.faces.every((f) => /^[A-Z]{1,2}$/.test(f.initials) && !!f.why) && tile.card.invite === "Build your network", tile.card);
    check("the card counts what the member knows, never the whole dataset", /^You know [\d,]+ fractionals?\./.test(tile.card.head + " " + (tile.card.line ?? "")) || /^You know someone at/.test(tile.card.head), tile.card.head);
    check("Find more: LinkedIn connected, Google connected", tile.card.find.find((x) => x.k === "linkedin")?.on === true && tile.card.find.find((x) => x.k === "google")?.on === true, tile.card.find);
    check("no address in the card", !JSON.stringify(tile.card).includes("@"));
    const gt = read("app/post/ui3/GrowTile.tsx");
    check("the card's parts: the tab, one headline, the line, the faces, Build your network opens the sheet with them ticked, See your map, Find more, How this works", /m-eyebrow tab/.test(gt) && /data-map-head/.test(gt) && /openInviteKnown\(faces\.map\(\(f\) => f\.id\)\)/.test(gt) && /See your map/.test(gt) && /<FindMore/.test(gt) && /<HowThis/.test(gt) && !/Stop cold pitching/.test(gt));
    const ik = read("app/post/ui3/InviteKnown.tsx");
    const fm = read("app/post/ui3/FindMore.tsx");
    const gr = read("lib/grow.ts");
    check("a connected Claude or ChatGPT that hasn't saved the network says Ask, never Connect, and shows the words to paste", /ask: !h\.claude && h\.claudeLinked/.test(gr) && /x\.ask \?/.test(fm) && /ASK_AGENT_PROMPT/.test(fm) && C.FIND_WORDS.claude.ask === "Ask Claude or ChatGPT");
    check("the sheet is never a dead end: the missing sources, and Add by name or email", /Add by name or email/.test(ik) && /<FindMore/.test(ik) && /Name or email/.test(ik));
  }

  console.log(`\n${passed} passed, ${failed} failed`);
}

main()
  .catch((e) => {
    failed++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    rmSync(dirDec, { recursive: true, force: true });
    process.exit(failed ? 1 : 0);
  });
