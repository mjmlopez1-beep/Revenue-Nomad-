/**
 * Keepsakes (lib/keepsakes, app/post/keepsakes, RN_KEEPSAKES; owner, Dec 2026), on made-up data, in process.
 *
 *  1. The rules, pure (lib/keepsakes/compute.ts, catalog.ts): founding (the first 100 by account creation, test members
 *     left out), quill (a first fact still live), giver (credits earned by giving, its tiers, spending never counts, a fill
 *     taken back or a confirmation credit taken back never counts), referral crystals (passes taken by another fractional,
 *     its tiers, only the highest on a shelf), years, first invite, the pod hook (false until pods exist), the seal (the
 *     tier from the score by Revenue Nomad's table, hidden under 50 and with no score), the tooltip in the past tense
 *     (naming the member on a card, "you" on your own shelf), only keepsakes earned on any shelf (nothing faint or ahead),
 *     and the first-earn overlay's list (once per keepsake, one per family, never the backfill).
 *  2. The reputation link and page: any form of the profile link keeps the operator id only; the score read from a page.
 *  3. RN_KEEPSAKES off: nothing changes (no shelf on Me or a card, the tick stores nothing, the settings refused).
 *  4. RN_KEEPSAKES on: the tick stores every shelf with its version, one bell line per keepsake earned (never twice, old
 *     ones quiet on the first run), Me's own shelf, a card as others see it, no switch to hide it (an old opt-out field
 *     still loads and is dropped), no credits or plan from keepsakes, no list of members and no totals. The first-earn
 *     overlay: the backfill pops none, a keepsake earned later pops once, seen on every device once tapped, the bell's
 *     line for it marked read, several at once one tap each.
 *  5. The seal held back: with RN_REPUTATION_SYNC unset, no seal and no profile link field anywhere, even with a score on
 *     file. The admin route: admins only, set and clear a score.
 *  6. RN_REPUTATION_SYNC on: the seal follows the score; the sync against a local fixture page: the link saved from
 *     Settings, one polite read a day with a user agent that names no person, the score and its date stored, an admin's
 *     score left alone. Nothing is fetched but the fixture.
 *  7. The copy rules on every word keepsakes show, and the overlay's reduced motion.
 *
 *   npx tsx scripts/test-keepsakes.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 700)}`}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const DAY = 86_400_000;
const NOW = Date.now();
const NOW_ISO_FUTURE = () => new Date(NOW + DAY).toISOString();
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const YEAR = 365.25 * DAY;

/* ---------- 1. the rules, pure ---------- */
const core = await import("../lib/keepsakes/compute.ts");
const cat = await import("../lib/keepsakes/catalog.ts");
const pods = await import("../lib/keepsakes/pods.ts");

{
  // 103 members: one test member among the first, so the 100th real one is the 101st by time.
  const members = Array.from({ length: 103 }, (_, i) => ({ id: `m${String(i).padStart(3, "0")}`, at: ago((400 - i) * DAY), ...(i === 5 ? { test: { plan: "free", by: "x" } } : {}) }));
  const out = core.computeAll({ members, ledger: [], values: {} }, NOW);
  const founders = [...out].filter(([, r]) => r.e.founding).map(([id]) => id);
  check("founding member: exactly the first 100 real members by account creation", founders.length === 100 && founders.includes("m000") && founders.includes("m100") && !founders.includes("m101"), founders.length);
  check("founding member: a test member is never one", !out.has("m005") && !founders.includes("m005"));
}

const AT = { dana: ago(3.2 * YEAR), lee: ago(40 * DAY), sam: ago(200 * DAY) };
const input = {
  members: [
    { id: "dana", at: AT.dana },
    { id: "lee", at: AT.lee },
    { id: "sam", at: AT.sam },
    { id: "tess", at: ago(10 * DAY), test: { plan: "free", by: "admin" } },
  ],
  ledger: [
    // Dana gives back 260 credits in fills and confirmations, and spends 400 on unlocks (never against her).
    ...Array.from({ length: 26 }, (_, i) => ({ memberId: "dana", delta: 10, reason: i % 2 ? "fill" : "verify", ref: `f${i}`, at: ago((300 - i) * DAY) })),
    { memberId: "dana", delta: -400, reason: "unlock", ref: "c1.identity", at: ago(5 * DAY) },
    // Lee: 9 given, plus a fill taken back, a confirmation credit taken back and a peer credit: still under 10.
    { memberId: "lee", delta: 9, reason: "fill", ref: "a", at: ago(20 * DAY) },
    { memberId: "lee", delta: 5, reason: "fill", ref: "b", at: ago(19 * DAY), undone: true },
    { memberId: "lee", delta: 5, reason: "verify", ref: "c", at: ago(18 * DAY), back: true },
    { memberId: "lee", delta: 5, reason: "peer", ref: "d", at: ago(17 * DAY) },
    { memberId: "lee", delta: 50, reason: "topup", ref: "e", at: ago(16 * DAY) },
  ],
  values: {
    "c1.industry": { value: "SaaS", by: "dana", at: ago(299 * DAY), status: "live" },
    "c2.industry": { value: "SaaS", by: "dana", at: ago(350 * DAY), status: "removed" },
    "c3.industry": { value: "SaaS", by: "lee", at: ago(15 * DAY), status: "reported" },
    "c4.industry": { value: "SaaS", by: "seed", at: ago(999 * DAY), status: "live" },
  },
  peers: {
    passes: [
      // 42 of Dana's referrals taken, the 40th on a known day; a declined and a new one never count; one to herself never counts.
      ...Array.from({ length: 42 }, (_, i) => ({ by: "dana", to: "lee", status: "taken", at: ago((100 - i) * DAY), answeredAt: new Date(Date.UTC(2026, 5, 1) + i * DAY).toISOString() })),
      { by: "dana", to: "sam", status: "declined", at: ago(3 * DAY) },
      { by: "lee", to: "dana", status: "new", at: ago(3 * DAY) },
      { by: "sam", to: "sam", status: "taken", at: ago(3 * DAY) },
      { by: "sam", to: "lee", status: "taken", at: ago(2 * DAY), answeredAt: ago(DAY) },
    ],
  },
  inviteJoins: [
    { by: "dana", invitee: "lee", at: AT.lee },
    // A test member joining through Sam's link is no invite of his.
    { by: "sam", invitee: "tess", at: ago(10 * DAY) },
  ],
  reputation: { dana: { score: 85, at: ago(30 * DAY), src: "sync" as const }, sam: { score: 45, at: ago(30 * DAY), src: "sync" as const } },
};
const all = core.computeAll(input, NOW, (id) => pods.podFounderAt(null, id));
const dana = all.get("dana")!;
const lee = all.get("lee")!;
const sam = all.get("sam")!;

check("quill: the earliest fact she added that is still live (a removed one never counts)", dana.e.quill === input.values["c1.industry"].at, dana.e.quill);
check("quill: a reported fact is not one that was kept", !lee.e.quill);
check("giver: 260 credits given back earns 10, 50 and 250, not 1000", !!dana.e["giver:10"] && !!dana.e["giver:50"] && !!dana.e["giver:250"] && !dana.e["giver:1000"]);
check("giver: dated the day the running sum crossed each tier", dana.e["giver:10"] === input.ledger[0].at && dana.e["giver:250"] === input.ledger[24].at);
check("giver: credits spent never count against it (400 spent, the book stays)", !!dana.e["giver:250"]);
check("giver: a fill taken back, a confirmation credit taken back, a peer credit and a top-up never count", !lee.e["giver:10"], lee.e);
check("crystals: 42 taken earns First, Pair, Cluster and Gold orb", ["crystal:1", "crystal:5", "crystal:15", "crystal:40"].every((k) => dana.e[k]));
check("crystals: the Gold orb is dated by the 40th taken", dana.e["crystal:40"] === "2026-07-10T00:00:00.000Z", dana.e["crystal:40"]);
check("crystals: declined, new and self passes never count", dana.r === 42 && sam.r === 1 && lee.r === 0, { d: dana.r, s: sam.r, l: lee.r });
check("years: three full years on Merlin earn One to Three years", !!dana.e["years:3"] && !dana.e["years:4"] && !lee.e["years:1"]);
check("first invite: someone she invited joined", dana.e.invite === AT.lee);
check("first invite: a test member joining is not an invite", !sam.e.invite);
check("pod founder: the hook is false until pod data exists", !pods.podsLive() && pods.podFounderAt({}, "dana") === null && !dana.e.pod);
check("seal: a score of 85 on file earns the seal", !!dana.e.seal);
check("seal: a score under 50 earns no seal", !sam.e.seal);

const rec = (r: { e: Record<string, string>; r: number }, seen?: string[]) => ({ ...r, told: [], ...(seen ? { seen } : {}) });
const pub = core.publicShelf(rec(dana), input.reputation.dana)!;
check("card: only the highest crystal, book and candle show", same(pub.items.map((x) => x.k), ["founding", "crystal:40", "seal", "giver:250", "years:3", "invite", "quill"]) || same(pub.items.map((x) => x.k), ["crystal:40", "seal", "giver:250", "years:3", "invite", "quill"]), pub.items.map((x) => x.k));
check("card: only keepsakes earned, each dated", pub.items.every((x) => x.at));
check("card: the referrals count is hers alone", pub.referrals === 42);
check("card: carries her keepsakes and referrals only (no ranks, no totals)", same(Object.keys(pub).sort(), ["items", "referrals"]) && pub.items.every((x) => Object.keys(x).every((k) => ["k", "at", "score", "n"].includes(k))));
check("card: nothing earned and no referral: no shelf", core.publicShelf(rec({ e: {}, r: 0 }), undefined) === null);
const LINK = { since: undefined, rnOperator: null, link: false };
const own = core.ownShelf(rec(lee), undefined, LINK);
const ownDana = core.ownShelf(rec(dana), input.reputation.dana, { ...LINK, rnOperator: "dana-rivers", link: true });
check("own shelf: only what was earned, the same keepsakes her card shows", same(ownDana.items, pub.items));
check("own shelf: nothing faint and nothing still ahead (no tier ladder)", ![...own.items, ...ownDana.items].some((x) => "faint" in x) && !("crystals" in ownDana) && ownDana.items.filter((x) => x.k.startsWith("crystal")).length === 1);
check("own shelf: nothing earned is an empty shelf", core.ownShelf(rec({ e: {}, r: 0 }), undefined, LINK).items.length === 0);
check("own shelf: no switch to hide it", !("shown" in ownDana));
check("own shelf: no seal without a score", !core.ownShelf(rec(dana), undefined, LINK).items.some((x) => x.k === "seal"));
check("own shelf: the seal with its score when one is on file", ownDana.items.some((x) => x.k === "seal" && x.score === 85));
check("own shelf: no teapot while pods are not live", !ownDana.items.some((x) => x.k === "pod"));

// The first-earn overlay's list.
const SINCE = ago(50 * DAY);
check("overlay: the backfill pops none (everything earned before keepsakes arrived)", core.freshOf(rec(dana), input.reputation.dana, NOW_ISO_FUTURE()).length === 0);
check("overlay: nothing before keepsakes have run once", core.freshOf(rec(dana), input.reputation.dana, undefined).length === 0);
const after = { e: { ...dana.e, "giver:1000": ago(DAY), "years:4": ago(2 * DAY) }, r: 42 };
const freshKeys = core.freshOf(rec(after), input.reputation.dana, ago(10 * DAY)).map((x) => x.k);
check("overlay: a keepsake earned after keepsakes arrived pops", same(freshKeys, ["years:4", "giver:1000"]), freshKeys);
const grown = { e: { ...dana.e, "giver:1000": ago(DAY) }, r: 42 };
check("overlay: one per family, its highest tier (two tiers crossed at once pop once)", same(core.freshOf(rec(grown), undefined, SINCE).map((x) => x.k).filter((k) => k.startsWith("giver")), ["giver:1000"]));
const st = { v: core.KEEPSAKES_VERSION, at: ago(0), since: ago(10 * DAY), m: { dana: rec(after) } };
const ids = core.seeKeepsakes(st, "dana", ["giver:1000"]);
check("overlay: tapped away, it never pops again (the whole family seen)", core.freshOf(st.m.dana, undefined, st.since).map((x) => x.k).join() === "years:4" && ids.includes("keepsake:giver:1000") && ids.includes("keepsake:giver:250"), { ids, fresh: core.freshOf(st.m.dana, undefined, st.since) });
check("overlay: a key it doesn't know marks nothing", core.seeKeepsakes(st, "dana", ["nope", 7]).length === 0 && core.seeKeepsakes(st, "nobody", ["years:4"]).length === 0);

// The seal's tiers, exactly as Revenue Nomad publishes them.
const tiers: [number, string | null][] = [[100, "Apex"], [90, "Apex"], [89, "Elite"], [80, "Elite"], [79, "Trusted"], [70, "Trusted"], [69, "Proven"], [60, "Proven"], [59, "Emerging"], [50, "Emerging"], [49, null], [0, null]];
check("seal: the tier from the score by the published table", tiers.every(([n, t]) => (cat.repTier(n)?.name ?? null) === t), tiers.map(([n]) => cat.repTier(n)?.name ?? null));
check("seal: the tier line and its source are the tooltip", cat.tooltipOf({ k: "seal", score: 85, at: "2026-09-02T00:00:00.000Z" }, { first: "Dana" })?.body === "Deep record of reviewed outcomes. Scored by Revenue Nomad. As of Sep 2026.", cat.tooltipOf({ k: "seal", score: 85, at: "2026-09-02T00:00:00.000Z" }, { first: "Dana" }));
check('seal: its label reads "Reputation Index"', cat.wordsOf("seal", 85)?.label === "Reputation Index");
check("seal: no words for a score under 50", cat.wordsOf("seal", 45) === null && cat.tooltipOf({ k: "seal", score: 12 }, "you") === null);
const orb = cat.tooltipOf({ k: "crystal:40", at: "2026-09-14T10:00:00.000Z", n: 42 }, { first: "Dana" })!;
check('tooltip: "Gold orb. Other fractionals took 42 of Dana\'s referrals. Earned Sep 2026."', `${orb.name}. ${orb.body}` === "Gold orb. Other fractionals took 42 of Dana's referrals. Earned Sep 2026.", orb);
const PAST: [string, string, string][] = [
  ["founding", "Dana joined among Merlin's first 100 members.", "You joined among Merlin's first 100 members."],
  ["quill", "Dana added a fact that stayed on Merlin's record.", "You added a fact that stayed on Merlin's record."],
  ["giver:250", "Dana gave 250 credits' worth by adding and confirming facts.", "You gave 250 credits' worth by adding and confirming facts."],
  ["crystal:1", "Another fractional took Dana's first referral.", "Another fractional took your first referral."],
  ["years:3", "Dana has been on Merlin for 3 years.", "You have been on Merlin for 3 years."],
  ["years:1", "Dana has been on Merlin for a year.", "You have been on Merlin for a year."],
  ["invite", "Dana brought a fractional onto Merlin.", "You brought a fractional onto Merlin."],
  ["pod", "Dana started a pod that grew to 3 members.", "You started a pod that grew to 3 members."],
];
check("tooltip: what she did, in the past tense, naming her on a card", PAST.every(([k, d]) => cat.didLine({ k }, { first: "Dana" }) === d), PAST.map(([k]) => cat.didLine({ k }, { first: "Dana" })));
check('tooltip: "you" on your own shelf', PAST.every(([k, , y]) => cat.didLine({ k }, "you") === y), PAST.map(([k]) => cat.didLine({ k }, "you")));
check("tooltip: a referral keepsake names the real count taken, never less than its tier", cat.didLine({ k: "crystal:5", n: 7 }, { first: "Dana" }) === "Other fractionals took 7 of Dana's referrals." && cat.didLine({ k: "crystal:5" }, "you") === "Other fractionals took 5 of your referrals.");
check("tooltip: nothing says what earns the next one", ![...PAST.map(([k]) => cat.tooltipOf({ k, at: ago(DAY) }, "you")!.body)].some((b) => /\b(earn|next|reach|until|more to)\b/i.test(b)));
check('giver: labelled with the tier earned, "Giver: 250"', cat.wordsOf("giver:250")?.name === "Giver: 250 credits given back" && cat.wordsOf("giver:250")?.label === "Giver: 250");
check('overlay words: "You earned the Founder\'s Lantern" and what they did', same(cat.overlayOf({ k: "founding" }), { headline: "You earned the Founder's Lantern", line: "You joined among Merlin's first 100 members." }), cat.overlayOf({ k: "founding" }));
check("years: One year through Five years", [1, 2, 3, 4, 5].map((n) => cat.wordsOf(`years:${n}`)?.label).join(",") === "One year,Two years,Three years,Four years,Five years");

/* ---------- 2. the profile link and the page ---------- */
const rep = await import("../lib/keepsakes/reputation.ts");
const forms = [
  "https://www.revenuenomad.com/operators/dana-rivers",
  "http://revenuenomad.com/operators/dana-rivers/",
  "www.revenuenomad.com/operators/Dana-Rivers?utm=x#top",
  "revenuenomad.com/operators/dana-rivers",
  "  dana-rivers  ",
];
check("link: any form keeps the operator id only", forms.every((f) => rep.parseOperatorId(f) === "dana-rivers"), forms.map((f) => rep.parseOperatorId(f)));
check("link: a uuid is an id", rep.parseOperatorId("https://www.revenuenomad.com/operators/3f2a9c1e-5b7d-4e2a-9f10-0c1d2e3f4a5b") === "3f2a9c1e-5b7d-4e2a-9f10-0c1d2e3f4a5b");
check("link: another site or path is refused", [ "https://evil.example/operators/dana", "https://www.revenuenomad.com/blog/x", "revenuenomad.com/operators/a/b", "dana rivers", "../x"].every((f) => rep.parseOperatorId(f) === null));
const PAGE = (n: number, tier: string) => `<!doctype html><html><head><title>Dana Rivers</title><script>var x="Reputation Index 12"</script></head><body><h1>Dana Rivers</h1><div class="seal"><b>${n}</b> <span>${tier}</span>, Reputation Index <b>${n}</b></div></body></html>`;
check("page: the score read from the profile", rep.parseScore(PAGE(85, "Elite")) === 85);
check("page: a page without it reads none (a script never counts)", rep.parseScore("<html><script>Reputation Index 99</script><p>No index yet</p></html>") === null && rep.parseScore("Reputation Index 250") === null);

/* ---------- the made-up world for the server's half ---------- */
const dir = mkdtempSync(path.join(tmpdir(), "rn-keepsakes-"));
const M = (id: string, name: string, at: string) => ({ id, name, email: `${id}@example.com`, title: "Fractional CRO", token: `tok-${id}`, at });
const members = [M("mem_dana", "Dana Rivers", AT.dana), M("mem_lee", "Lee Viewer", ago(40 * DAY)), M("mem_ada", "Ada Admin", ago(500 * DAY)), M("mem_sam", "Sam Hidden", ago(200 * DAY))];
const seed = {
  builtAt: ago(30 * DAY),
  members: [],
  companies: [{ id: "c_kite", fields: { name: "Kitebright", website: "kitebright.example", industry: "SaaS", employees: "51–200", hq: "Denver, CO" } }],
  engagements: [
    { id: "e_dana", companyId: "c_kite", verified: false, fields: { source: "Member success story", operator: "Dana Rivers", role: "Fractional CRO", function: "Sales", type: "Fractional", start: "2025-03", status: "Active", end: "Ongoing" } },
    { id: "e_sam", companyId: "c_kite", verified: false, fields: { source: "Member success story", operator: "Sam Hidden", role: "Fractional CFO", function: "Finance", type: "Fractional", start: "2024-03", status: "Active", end: "Ongoing" } },
  ],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const stateIn = {
  members,
  ledger: [
    ...Array.from({ length: 4 }, (_, i) => ({ memberId: "mem_dana", delta: 10, reason: "fill", ref: `c_kite.f${i}`, at: ago((200 - i) * DAY) })),
    // One recent: the 50 tier crossed yesterday rings the bell.
    { memberId: "mem_dana", delta: 10, reason: "verify", ref: "c_kite.v", at: ago(DAY) },
    { memberId: "mem_sam", delta: 10, reason: "fill", ref: "c_kite.s", at: ago(DAY) },
  ],
  values: { "c_kite.industry": { value: "SaaS", by: "mem_dana", at: ago(200 * DAY), status: "live" } },
  unlocks: {},
  seen: Object.fromEntries(members.map((m) => [m.id, ago(DAY)])),
  profiles: {
    mem_dana: { onboarded: true, function: "Sales", title: "Fractional CRO", fractionals: true, city: "Boston" },
    mem_lee: { onboarded: true, function: "Finance", fractionals: true },
    mem_ada: { onboarded: true, function: "Sales" },
    mem_sam: { onboarded: true, function: "Finance", fractionals: true, keepsakesOff: true },
  },
  peers: { passes: Array.from({ length: 5 }, (_, i) => ({ id: `lp${i}`, by: "mem_dana", to: "mem_lee", companyId: "c_kite", from: "record", note: "", at: ago((30 - i) * DAY), status: "taken", answeredAt: ago((29 - i) * DAY) })), teams: [], invites: [], circles: [], mutes: {}, seen: {} },
  inviteJoins: [{ by: "mem_dana", invitee: "mem_lee", at: ago(40 * DAY) }],
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(stateIn));

/* A fixture profile page on 127.0.0.1, the only thing the sync may read. */
const hits: { url: string; ua: string }[] = [];
const fixture = createServer((req, res) => {
  hits.push({ url: req.url ?? "", ua: String(req.headers["user-agent"] ?? "") });
  if (req.url === "/operators/dana-rivers") {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(PAGE(92, "Apex"));
    return;
  }
  res.writeHead(404).end("no");
});
await new Promise<void>((r) => fixture.listen(0, "127.0.0.1", () => r()));
const FIX_PORT = (fixture.address() as AddressInfo).port;

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"),
  RN_STARTER_CREDITS: "25",
  RN_ADMIN_EMAILS: "mem_ada@example.com",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
  RN_DIGEST: "0",
  RN_REPUTATION_TEST_PORT: String(FIX_PORT),
  RN_ID_SECRET: "keepsakes-id-secret-made-up",
});
for (const k of ["RN_KEEPSAKES", "RN_REPUTATION_SYNC", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_FREE_COMPANY", "RN_GOOGLE", "RN_BILLING"]) delete process.env[k];
const realFetch = globalThis.fetch;
const strays: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith(`http://127.0.0.1:${FIX_PORT}/`)) return realFetch(input, init);
  strays.push(url.split("?")[0]);
  return new Response("refused by the keepsakes suite", { status: 599 });
}) as typeof fetch;

const t = await import("../lib/table.ts");
const fr = await import("../lib/fractionals.ts");
const ks = await import("../lib/keepsakes/index.ts");
const { NextRequest } = await import("next/server");
const AR = await import("../app/api/admin/reputation/route.ts");
const meOf = async (id: string) => (await t.buildView(`tok-${id}`)).me as unknown as { keepsakes?: import("../lib/keepsakes/catalog.ts").OwnShelf } | null;
const cardOf = async (viewer: string, name: string) => (await fr.fractionalsView(`tok-${viewer}`))?.records.find((r) => r.name === name);
const act = (id: string, a: Record<string, unknown>) => t.perform(`tok-${id}`, { type: "settings", ...a } as never).then((r) => ({ ok: true, message: r.message }), (e: Error) => ({ ok: false, message: e.message }));
const admin = async (id: string, body: unknown) => {
  const req = new NextRequest("https://post.example.com/api/admin/reputation", { method: "POST", headers: { "content-type": "application/json", origin: "https://post.example.com", cookie: `rn_table=tok-${id}` }, body: JSON.stringify(body) });
  const res = await (AR.POST as (r: unknown, c: unknown) => Promise<Response>)(req, undefined);
  return { status: res.status, j: (await res.json().catch(() => ({}))) as Record<string, unknown> };
};

/* ---------- 3. RN_KEEPSAKES off: nothing changes ---------- */
console.log("\n3. Off by default");
check("off: keepsakesOn() is false with RN_KEEPSAKES unset", !core.keepsakesOn());
check("off: Me has no shelf", !("keepsakes" in ((await meOf("mem_dana")) ?? {})));
check("off: a card has no keepsakes", !!(await cardOf("mem_lee", "Dana Rivers")) && !(await cardOf("mem_lee", "Dana Rivers"))?.keepsakes);
const offTick = await ks.keepsakeTick(NOW, true);
const sOff = await t.loadState();
check("off: the tick stores nothing and rings no bell", offTick.changed === 0 && !sOff.keepsakes && !(sOff.inbox?.mem_dana ?? []).length);
check("off: the settings are refused", !(await act("mem_dana", { keepsakeSeen: ["founding"] })).ok && !(await act("mem_dana", { rnProfile: "revenuenomad.com/operators/x" })).ok);
check("off: the admin route is refused", (await admin("mem_ada", { op: "set", email: "mem_dana@example.com", score: 80 })).status === 409);

/* ---------- 4. on ---------- */
console.log("\n4. On");
process.env.RN_KEEPSAKES = "1";
const before = await t.loadState();
const ledgerBefore = JSON.stringify(before.ledger);
const billingBefore = JSON.stringify(before.billing ?? null);
check("no hide option: an old opt-out field on a profile still loads, and is dropped", !!before.profiles.mem_sam && !("keepsakesOff" in before.profiles.mem_sam), before.profiles.mem_sam);
const tick = await ks.keepsakeTick(NOW, true);
const s1 = await t.loadState();
check("tick: every member's shelf stored with the version", s1.keepsakes?.v === core.KEEPSAKES_VERSION && !!s1.keepsakes?.m.mem_dana && !!s1.keepsakes?.m.mem_lee, s1.keepsakes);
check("tick: Dana's stored keepsakes", ["founding", "quill", "giver:10", "giver:50", "crystal:1", "crystal:5", "years:1", "years:3", "invite"].every((k) => s1.keepsakes!.m.mem_dana.e[k]), s1.keepsakes?.m.mem_dana);
const bell = (s1.inbox?.mem_dana ?? []).filter((x) => x.kind === "keepsake");
check("notice: one line for each keepsake earned lately, the newest tier only", same(bell.map((x) => x.id).sort(), ["keepsake:crystal:5", "keepsake:giver:50"]), bell.map((x) => x.id));
check("notice: old ones went on the shelf quietly on the first run", !bell.some((x) => /founding|quill|years|invite/.test(x.id)));
check("notice: a single celebratory line, opening Your shelf", bell.every((x) => x.line.split(/[.!]\s/).length === 1 && x.href === "/?p=settings&sec=profile"), bell.map((x) => x.line));
const tick2 = await ks.keepsakeTick(NOW + 60_000, true);
const s2 = await t.loadState();
check("notice: never twice (a second run changes nothing)", tick2.changed === 0 && (s2.inbox?.mem_dana ?? []).filter((x) => x.kind === "keepsake").length === bell.length);
check("tick: no heavy work on a request (Me reads the stored record)", tick.changed >= 3);
check("never credits or a plan: the ledger and billing untouched by keepsakes", JSON.stringify(s2.ledger) === ledgerBefore && JSON.stringify(s2.billing ?? null) === billingBefore);

const meD = await meOf("mem_dana");
check("own shelf on Me: only what she earned", !!meD?.keepsakes && meD.keepsakes.items.length >= 5 && meD.keepsakes.items.every((x) => x.at && !("faint" in x)) && !("crystals" in meD.keepsakes), meD?.keepsakes);
check("own shelf: one referral keepsake, the tier earned", same(meD!.keepsakes!.items.filter((x) => x.k.startsWith("crystal")).map((x) => x.k), ["crystal:5"]));
const card = await cardOf("mem_lee", "Dana Rivers");
check("card: as others see it, earned only, with her referrals", !!card?.keepsakes && card.keepsakes.referrals === 5 && card.keepsakes.items.filter((x) => x.k.startsWith("crystal")).length === 1, card?.keepsakes);
check("card: the highest crystal only, with the real count taken", same(card?.keepsakes?.items.find((x) => x.k.startsWith("crystal")), { k: "crystal:5", at: s1.keepsakes!.m.mem_dana.e["crystal:5"], n: 5 }), card?.keepsakes?.items);
const samCard = await cardOf("mem_lee", "Sam Hidden");
check("no hide option: a member who had hidden their shelf shows it now", !!samCard?.keepsakes?.items.some((x) => x.k === "giver:10"), samCard?.keepsakes);
check("no hide option: no switch on Me and the old setting does nothing", !("shown" in meD!.keepsakes!) && !(await act("mem_dana", { keepsakesShown: false } as never)).message.includes("hidden") && !!(await cardOf("mem_lee", "Dana Rivers"))?.keepsakes);
check("no leaderboard: nothing on a card ranks or totals members", !/rank|total|top|leader/i.test(JSON.stringify(card?.keepsakes)));

// The first-earn overlay.
check("overlay: the backfill pops none (every keepsake earned before keepsakes arrived is seen)", (await meOf("mem_dana"))!.keepsakes!.fresh.length === 0 && (await meOf("mem_lee"))!.keepsakes!.fresh.length === 0 && (await meOf("mem_sam"))!.keepsakes!.fresh.length === 0);
check("overlay: keepsakes arriving is written down once", !!s1.keepsakes?.since && s2.keepsakes?.since === s1.keepsakes.since);
// Later, Dana's 15th referral is taken and Lee keeps a first fact and gives 10 credits back.
const LATER = NOW + 2 * DAY;
await t.tableInternals.mutate((d) => {
  for (let i = 0; i < 10; i++) d.peers!.passes.push({ ...d.peers!.passes[0], id: `lq${i}`, at: new Date(LATER - DAY).toISOString(), answeredAt: new Date(LATER - 3_600_000).toISOString() });
  d.values["c_kite.employees"] = { value: "51–200", by: "mem_lee", at: new Date(LATER - 3_600_000).toISOString(), status: "live" } as never;
  d.ledger.push({ memberId: "mem_lee", delta: 10, reason: "fill", ref: "c_kite.employees", at: new Date(LATER - 3_600_000).toISOString() } as never);
});
await ks.keepsakeTick(LATER, true);
const freshD = (await meOf("mem_dana"))!.keepsakes!.fresh;
check("overlay: a keepsake earned later pops for her", same(freshD.map((x) => x.k), ["crystal:15"]), freshD);
const freshL = (await meOf("mem_lee"))!.keepsakes!.fresh.map((x) => x.k);
check("overlay: several new at once, each its own (one tap each)", freshL.length === 2 && freshL.includes("quill") && freshL.includes("giver:10"), freshL);
check("overlay: the bell has its line too, unread", ((await t.loadState()).inbox?.mem_dana ?? []).some((x) => x.id === "keepsake:crystal:15" && !x.read));
check("overlay: tapped away", (await act("mem_dana", { keepsakeSeen: ["crystal:15"] })).ok);
check("overlay: never again, on any device (seen on the server)", (await meOf("mem_dana"))!.keepsakes!.fresh.length === 0 && (await t.loadState()).keepsakes!.m.mem_dana.seen!.includes("crystal:15"));
check("overlay: the bell's line for it is marked read, so the two never both ask", ((await t.loadState()).inbox?.mem_dana ?? []).find((x) => x.id === "keepsake:crystal:15")?.read === true);
await ks.keepsakeTick(LATER + 3_600_000, true);
check("overlay: still never again after the next tick", (await meOf("mem_dana"))!.keepsakes!.fresh.length === 0);
check("overlay: one tapped, the next one still waits", (await act("mem_lee", { keepsakeSeen: ["quill"] })).ok && same((await meOf("mem_lee"))!.keepsakes!.fresh.map((x) => x.k), ["giver:10"]));
check("overlay: seen by one member is never seen for another", (await meOf("mem_lee"))!.keepsakes!.fresh.length === 1);

/* ---------- 5. the seal, held back ---------- */
console.log("\n5. The seal held back (RN_REPUTATION_SYNC unset)");
check("admin route: a member who isn't an admin is refused", (await admin("mem_lee", { op: "set", email: "mem_dana@example.com", score: 80 })).status === 403);
const set = await admin("mem_ada", { op: "set", email: "mem_dana@example.com", score: 85 });
check("admin route: sets a score with its date", set.status === 200 && (set.j.reputation as { score?: number; src?: string })?.score === 85 && (set.j.reputation as { src?: string })?.src === "admin", set);
check("admin route: a score outside 0 to 100 is refused", (await admin("mem_ada", { op: "set", email: "mem_dana@example.com", score: 140 })).status === 400);
await ks.keepsakeTick(LATER + 2 * 3_600_000, true);
const heldMe = (await meOf("mem_dana"))!.keepsakes!;
check("held back: no seal on her card, with a score on file", !(await cardOf("mem_lee", "Dana Rivers"))?.keepsakes?.items.some((x) => x.k === "seal"));
check("held back: no seal on her own shelf, and no overlay for it", !heldMe.items.some((x) => x.k === "seal") && !heldMe.fresh.some((x) => x.k === "seal"));
check("held back: no notice for it", !((await t.loadState()).inbox?.mem_dana ?? []).some((x) => x.id === "keepsake:seal"));
check("held back: no profile link field, and saving one is refused", heldMe.link === false && heldMe.rnOperator === null && !(await act("mem_dana", { rnProfile: "revenuenomad.com/operators/dana-rivers" })).ok);
check("held back: the sync reads nothing", (await ks.reputationTick(NOW, { force: true, gapMs: 1 })).read === 0 && hits.length === 0);

/* ---------- 6. the seal on, and the sync ---------- */
console.log("\n6. RN_REPUTATION_SYNC on");
process.env.RN_REPUTATION_SYNC = "1";
await ks.keepsakeTick(LATER + 3 * 3_600_000, true);
const sealCard = (await cardOf("mem_lee", "Dana Rivers"))?.keepsakes?.items.find((x) => x.k === "seal");
check("seal: shows on the card with its score once on", sealCard?.score === 85, sealCard);
check("seal: the notice names its tier", ((await t.loadState()).inbox?.mem_dana ?? []).some((x) => x.id === "keepsake:seal" && /Elite reputation, 85/.test(x.line)));
check("seal: the profile link field is there", (await meOf("mem_dana"))!.keepsakes!.link === true);
check("admin route: clear takes the seal off", (await admin("mem_ada", { op: "clear", email: "mem_dana@example.com" })).status === 200 && !(await cardOf("mem_lee", "Dana Rivers"))?.keepsakes?.items.some((x) => x.k === "seal") && !(await meOf("mem_dana"))!.keepsakes!.items.some((x) => x.k === "seal"));
check("link: a link elsewhere is refused in Settings", !(await act("mem_dana", { rnProfile: "https://evil.example/operators/dana" })).ok);
check("link: saved from Settings as the operator id only", (await act("mem_dana", { rnProfile: "https://www.revenuenomad.com/operators/dana-rivers/?ref=card" })).ok && (await t.loadState()).profiles.mem_dana.rnOperator === "dana-rivers");
check("link: Me reads it back", (await meOf("mem_dana"))!.keepsakes!.rnOperator === "dana-rivers");
const r1 = await ks.reputationTick(NOW, { force: true, gapMs: 1 });
const s3 = await t.loadState();
check("sync: reads the linked profile and stores the score with its date", r1.read === 1 && s3.reputation?.mem_dana?.score === 92 && s3.reputation.mem_dana.src === "sync" && !!s3.reputation.mem_dana.at, { r1, rep: s3.reputation });
check("sync: one polite GET with a user agent that names no person", hits.length === 1 && hits[0].url === "/operators/dana-rivers" && /^MerlinReputationSync\//.test(hits[0].ua) && !/dana|ada|@/i.test(hits[0].ua), hits);
await ks.reputationTick(NOW + 3_600_000, { force: true, gapMs: 1 });
check("sync: at most once a day per profile", hits.length === 1);
await ks.keepsakeTick(LATER + 4 * 3_600_000, true);
check("seal: the tier label comes from the score (92 is Apex)", (await cardOf("mem_lee", "Dana Rivers"))?.keepsakes?.items.find((x) => x.k === "seal")?.score === 92 && cat.wordsOf("seal", 92)?.name === "Apex reputation, 92");
await admin("mem_ada", { op: "set", email: "mem_dana@example.com", score: 71 });
await ks.reputationTick(NOW + 2 * DAY, { force: true, gapMs: 1 });
check("sync: an admin's score is an override the sync leaves alone", (await t.loadState()).reputation?.mem_dana?.score === 71 && hits.length === 1);
check("sync: nothing fetched but the fixture", strays.length === 0, strays);
delete process.env.RN_REPUTATION_SYNC;
check("held back again: the seal goes once the integration is off", (await ks.keepsakeTick(LATER + 5 * 3_600_000, true), !(await cardOf("mem_lee", "Dana Rivers"))?.keepsakes?.items.some((x) => x.k === "seal")) && (await meOf("mem_dana"))!.keepsakes!.link === false);

/* ---------- 7. the copy rules and the screens ---------- */
console.log("\n7. Copy and screens");
const words: string[] = [];
const keys = ["founding", "quill", ...cat.GIVER_TIERS.map((n) => `giver:${n}`), ...cat.CRYSTAL_TIERS.map((n) => `crystal:${n}`), ...[1, 2, 3, 4, 5].map((n) => `years:${n}`), "invite", "pod"];
for (const k of keys) {
  const w = cat.wordsOf(k)!;
  const o = cat.overlayOf({ k, n: 42 })!;
  words.push(w.label, w.name, cat.didLine({ k, n: 42 }, { first: "Dana" }), cat.didLine({ k, n: 42 }, "you"), o.headline, o.line, cat.noticeLine(k));
}
for (const n of [50, 65, 75, 85, 95]) words.push(cat.wordsOf("seal", n)!.name, cat.didLine({ k: "seal", score: n }, "you"), cat.overlayOf({ k: "seal", score: n })!.headline, cat.noticeLine("seal", n));
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (f: string) => readFileSync(path.join(root, f), "utf8");
const ui = ["app/post/keepsakes/Shelf.tsx", "app/post/keepsakes/Overlay.tsx", "app/post/settings/SettingsPage.tsx"].map(src).join("\n");
check("copy: no em dash", !words.some((w) => w.includes("\u2014")) && !/\u2014/.test(src("app/post/keepsakes/Shelf.tsx") + src("app/post/keepsakes/Overlay.tsx")));
check("copy: no AI words", !words.some((w) => /\bAI\b|artificial/i.test(w)));
check("copy: never opens with a bare It or This", !words.some((w) => /^(It|This)\b/.test(w)));
check("copy: Merlin speaks, never we", !words.some((w) => /\bwe\b|\bour\b/i.test(w)));
check("copy: every supporting line is 12 words or fewer", words.every((w) => w.split(/\s+/).length <= 12), words.filter((w) => w.split(/\s+/).length > 12));
check("no toggle: no switch, setting or words to hide keepsakes anywhere", !/keepsakesShown|keepsakesOff|Show my keepsakes|hidden from other members/.test(ui + src("lib/table.ts").split("\n").filter((l) => !/the old "Show my keepsakes|"keepsakesOff" in p/.test(l)).join("\n") + src("lib/fractionals.ts")));
const ksUi = src("app/post/keepsakes/Shelf.tsx") + src("app/post/keepsakes/Overlay.tsx") + src("app/post/keepsakes/shelf.css") + src("app/post/settings/SettingsPage.tsx").split("/* ---------- Your shelf")[1].split("/* ---------- Ideal client")[0];
check("no faint items: no faint, ahead or ladder words on any screen", !/faint|Faint ones|still ahead|Referral crystals|\bahead\b/i.test(ksUi) && !/faint|ahead:/.test(src("lib/keepsakes/catalog.ts")));
check("no empty-state explainer: Settings shows the section only with something earned or the link on", /me\.keepsakes\.items\.length > 0 \|\| me\.keepsakes\.link/.test(src("app/post/settings/SettingsPage.tsx")) && /\{shelf\.link && \(/.test(src("app/post/settings/SettingsPage.tsx")));
const css = src("app/post/keepsakes/shelf.css");
const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
check("overlay: reduced motion is a plain fade (no pop, glow or sparkle)", reduced.length > 30 && [".ks-pop-art", ".ks-pop-glow", ".ks-pop-spark"].every((c) => reduced.includes(c)) && /animation: ks-fade/.test(reduced));
check("overlay: one button of 1 to 4 words, a dialog, and it marks the keepsake seen", /role="dialog"/.test(src("app/post/keepsakes/Overlay.tsx")) && /keepsakeSeen: \[w\.k\]/.test(src("app/post/keepsakes/Overlay.tsx")) && /"Nice, next one" : "Nice"/.test(src("app/post/keepsakes/Overlay.tsx")));
check("overlay: on every page of the app", /<KeepsakeOverlay \/>/.test(src("app/post/TradingPost.tsx")));

fixture.close();
rmSync(dir, { recursive: true, force: true });
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
