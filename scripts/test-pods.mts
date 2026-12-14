/**
 * Pods (lib/pods): the spec and the privacy rules, in process.
 *
 *   RN_PODS=1 RN_POD_REACH=1 npx tsx scripts/test-pods.mts      exits 1 on any failure
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end, billing live with
 * made-up keys so Free and Pro are both here. Every person, company and file is made up. The suite sets the two flags
 * itself where it needs them, and checks first that with RN_PODS off nothing is there.
 *
 *  1. Off by default: no pods in Me, the server refuses, Messages has no pod thread.
 *  2. Start, invite, join. The default name from the ideal client; up to 8 people; up to 3 pods; only the leader invites,
 *     removes and renames; anyone leaves.
 *  3. Sharing. Contacts reach a pod-mate only when both said yes; from the sources left on; never anyone hidden; never an
 *     opted-out person; California and outside the US stay "Name hidden"; never an email or a phone, anywhere.
 *  4. Free stays Free. A locked company stays described, never named, even when a pod-mate has a path; a pod-mate's path
 *     opens nothing for anyone else.
 *  5. Pod targets: Inside, 1 step, 2 steps, No path yet; Warmest on the top company only; never Strong, Good or Cold.
 *  6. RN_POD_REACH off: counts only, and no intro ask.
 *  7. Removing, saying no and leaving stop a member's contacts at once.
 *  8. Inside a client: "<Company> needs..." from every function but AI GTM and Other, up to 2, onto the board for those
 *     pod-mates. Board filters and hidden cards are each member's own. Plans, Talk (in Messages under Teams), the intro
 *     ask in Messages, Give and take from real counts, sorted by name.
 *  9. Account purge takes the member out of every pod.
 * 10. The words: no em dash, no AI words, smooth curves.
 */
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 900)}`);
};
const throwsWith = async (p: Promise<unknown>, re: RegExp) => {
  try {
    await p;
    return false;
  } catch (e) {
    return re.test((e as Error).message);
  }
};

const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const ym = (monthsAgo: number) => new Date(NOW - monthsAgo * 30.44 * DAY).toISOString().slice(0, 7);
const dir = mkdtempSync(path.join(tmpdir(), "rn-pods-"));

/* ---------- the made-up world ---------- */
const NAMES = ["Northwind Clinics", "Cedar and Pine", "Halcyon Freight", "Larkspur Learning", "Bluegate Systems", "Sunset Labsqa", "Maple Northqa", "Osprey Legal", "Quillmoor"];
const IDS = NAMES.map((_, i) => `c_${String.fromCharCode(97 + i)}${String.fromCharCode(97 + i)}`);
const [NORTH, CEDAR, HALCYON, LARK, BLUE, SUNSET, MAPLE, OSPREY, QUILL] = IDS;
const HQ: Record<string, string> = { [SUNSET]: "San Francisco, CA", [MAPLE]: "Toronto, Canada" };
const companies = NAMES.map((name, i) => ({ id: IDS[i], fields: { name, website: `${name.toLowerCase().replace(/[^a-z]/g, "")}.example`, industry: "SaaS", employees: "51–200", hq: HQ[IDS[i]] ?? "Austin, TX" } }));
const seat = (id: string, companyId: string, fn: string, operator: string, start: string, end: string | null) => ({
  id,
  companyId,
  fields: { source: "Published engagement", function: fn, role: `Fractional ${fn} Lead`, operator, start, ...(end ? { end, status: "Ended" } : { status: "Active" }), type: "Fractional" },
});
const engagements = [
  seat("e_lark_rita", LARK, "Marketing", "Rita Okafor", ym(8), null),
  seat("e_osprey_rita", OSPREY, "Marketing", "Rita Okafor", ym(40), ym(20)),
  seat("e_blue_nell", BLUE, "Finance", "Nell Brooks", ym(20), null),
  seat("e_quill_sam", QUILL, "Sales", "Sam Seatqa", ym(20), null),
];
const person = (id: string, companyId: string, name: string, slug: string | null) => ({ id, companyId, source: "Published engagement", fields: { name, title: "CEO", relationship: "Decision maker", ...(slug ? { linkedin: `https://www.linkedin.com/in/${slug}` } : {}) } });
const member = (id: string, name: string, title = "Fractional VP Sales") => ({ id, name, email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`, title, token: `tok-${id.slice(4)}-0001` });
const extra = ["Ann Oneqa", "Ben Twoqa", "Cy Threeqa", "Di Fourqa", "Ed Fiveqa"].map((n, i) => member(`mem_x${i}`, n));
const seed = {
  builtAt: ago(30),
  members: [member("mem_jo", "Jordan Avery"), member("mem_bo", "Bo Barely"), member("mem_pro", "Pat Proqa"), member("mem_rita", "Rita Okafor", "Fractional CMO"), member("mem_nell", "Nell Brooks", "Fractional CFO"), member("mem_sam", "Sam Seatqa"), member("mem_hugo", "Hugo Hiddenqa"), ...extra],
  companies,
  engagements,
  contacts: [person("p_north", NORTH, "Dana Whitfield", "dana-whitfield-qa"), person("p_halcyon", HALCYON, "Cora Deciderqa", "cora-decider-qa"), person("p_sunset", SUNSET, "Cali Personqa", "cali-person-qa"), person("p_maple", MAPLE, "Moe Abroadqa", "moe-abroad-qa"), person("p_cedar", CEDAR, "Otto Optoutqa", "otto-optout-qa")],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));

const freeRec = { trialStartedAt: ago(40), trialEndsAt: ago(19) };
const icp = { industries: ["SaaS", "Fintech"], employees: ["51–200"], revenue: [], countries: [] };
const state = {
  ledger: [],
  values: {},
  unlocks: {},
  seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(1)])),
  profiles: {
    ...Object.fromEntries(seed.members.map((m) => [m.id, { function: "Sales", onboarded: true, title: m.title, icp }])),
    mem_rita: { function: "Marketing", fractionals: true, onboarded: true, title: "Fractional CMO", icp },
    mem_nell: { function: "Finance", fractionals: true, onboarded: true, title: "Fractional CFO", icp },
    mem_hugo: { function: "Sales", fractionals: false, onboarded: true, icp },
  },
  names: {},
  connector: { alerts: {}, grants: [] },
  conversations: [],
  billing: {
    members: {
      ...Object.fromEntries(seed.members.map((m) => [m.id, freeRec])),
      mem_pro: { trialStartedAt: ago(60), trialEndsAt: ago(39), proUntil: new Date(NOW + 20 * DAY).toISOString(), interval: "month", paidSince: ago(39) },
    },
    events: [],
    payments: [],
    ended: [],
  },
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_DIGEST: "0",
  RN_BILLING: "1",
  STRIPE_SECRET_KEY: "sk_test_pods",
  STRIPE_WEBHOOK_SECRET: "whsec_test_pods",
  STRIPE_PRICE_MONTH: "price_month_pods",
  STRIPE_PRICE_YEAR: "price_year_pods",
});
for (const k of ["RN_PODS", "RN_POD_REACH", "RN_GOOGLE", "RN_PATHS", "RN_SUGGEST", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "RN_SCAN", "RN_EMAIL_API_URL", "RN_RADAR", "RN_INTEL_SEED_KEY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const JO = "tok-jo-0001";
const BO = "tok-bo-0001";
const PRO = "tok-pro-0001";
const RITA = "tok-rita-0001";
const NELL = "tok-nell-0001";
const SAM = "tok-sam-0001";

// Jordan's LinkedIn file: Dana (Northwind, on record), Cora (Halcyon), Cali (a California company), Moe (Canada), Otto (opted out
// at Cedar), and Sam, a member with a seat at Quillmoor (two steps for the pod). Emails in the file must never leave.
const CONNECTIONS = [
  "First Name,Last Name,URL,Email Address,Company,Position,Connected On",
  `Dana,Whitfield,https://www.linkedin.com/in/dana-whitfield-qa,dana.secret@northwind.example,${NAMES[0]},CEO,12 Mar 2021`,
  `Cora,Deciderqa,https://www.linkedin.com/in/cora-decider-qa,cora.secret@halcyon.example,${NAMES[2]},CFO,05 May 2022`,
  `Cali,Personqa,https://www.linkedin.com/in/cali-person-qa,,${NAMES[5]},CEO,05 May 2022`,
  `Moe,Abroadqa,https://www.linkedin.com/in/moe-abroad-qa,,${NAMES[6]},CEO,05 May 2022`,
  `Otto,Optoutqa,https://www.linkedin.com/in/otto-optout-qa,,${NAMES[1]},CEO,05 May 2022`,
].join("\r\n");
const PHONE = "+1 512 555 0199";

async function main() {
  const t = await import("../lib/table.ts");
  const T = t.tableInternals;
  const PA = await import("../lib/paths/index.ts");
  const C = await import("../lib/pods/core.ts");
  const P = await import("../lib/pods/index.ts");
  const M = await import("../lib/messages.ts");
  const { nameKey } = await import("../lib/personName.ts");
  const pub = (id: string) => T.pubId(id);
  const json = (v: unknown) => JSON.stringify(v);
  const noContactDetails = (v: unknown) => {
    const s = json(v);
    return !/@/.test(s.replace(/"@[a-z]/g, "")) && !s.includes("secret@") && !s.includes(PHONE) && !/"(email|phone)"/.test(s);
  };

  /* ---------- 1. off by default ---------- */
  console.log("\n1. Off by default");
  const v0 = await t.buildView(JO);
  check("with RN_PODS unset, Me carries no pods", !("pods" in (v0.me ?? {})), Object.keys(v0.me ?? {}).filter((k) => /pod/i.test(k)));
  check("the server refuses every pods read and change", (await throwsWith(P.podsList(JO), /aren't on yet/)) && (await throwsWith(P.podAct(JO, { op: "start" }), /aren't on yet/)));
  const msgs0 = await M.listConversations(JO);
  check("Messages has no pod thread", !(msgs0?.conversations ?? []).some((c) => c.id.startsWith("pod_")));
  check("RN_POD_REACH alone turns nothing on", ((process.env.RN_POD_REACH = "1"), !C.podsOn() && !C.podReachOn()));

  process.env.RN_PODS = "1";
  process.env.RN_POD_REACH = "1";
  await PA.importConnections(JO, CONNECTIONS);
  // Otto asked to be removed at Cedar (Remove my name).
  const leaderKey = (companyId: string, name: string) => createHmac("sha256", "test-id-secret-not-real").update(`leader:${companyId}:${nameKey(name)}`).digest("base64url").slice(0, 20);
  await T.mutate((s) => {
    s.leadersRemoved = { ...(s.leadersRemoved ?? {}), [CEDAR]: [leaderKey(CEDAR, "Otto Optoutqa")] };
  });

  /* ---------- 2. start, invite, join ---------- */
  console.log("\n2. Start, invite, join");
  const v1 = await t.buildView(JO);
  check("with RN_PODS on, Me says so (and whether names pass)", v1.me?.pods?.reach === true, v1.me?.pods);
  const list0 = await P.podsList(JO);
  check('the default name comes from the ideal client: "SaaS and Fintech, 51 to 200 people"', list0.defaultName === "SaaS and Fintech, 51 to 200 people", list0.defaultName);
  const started = await P.podAct(JO, { op: "start" });
  const POD = started.pod!;
  check("the starter is asked too: nothing of theirs shows until they say yes", (await P.podView(JO, POD)).myShare === null);
  await P.podAct(JO, { op: "share", pod: POD, on: true });
  check("any member can start one, and leads it", !!POD && (await P.podsList(JO)).pods[0]?.isLeader === true);
  const ids = ["mem_bo", "mem_pro", "mem_rita", "mem_nell", "mem_sam"];
  for (const id of ids) await P.podAct(JO, { op: "invite", pod: POD, member: pub(id) });
  check("only the leader invites", await throwsWith(P.podAct(BO, { op: "invite", pod: POD, member: pub("mem_x0") }), /isn't there|leads/));
  const listBo = await P.podsList(BO);
  check("an invite waits for the member, from the leader", listBo.invites.length === 1 && listBo.invites[0].from === "Jordan");
  check("someone not invited can't join without the link", await throwsWith(P.podAct("tok-x0-0001", { op: "join", pod: POD, share: true }), /link doesn't work/));
  for (const tok of [BO, PRO, RITA, NELL]) await P.podAct(tok, { op: "join", pod: POD, share: true });
  await P.podAct(SAM, { op: "join", pod: POD, share: null });
  const pv = await P.podView(JO, POD);
  check("6 of 8 people, with 2 spots left", pv.size === 6 && pv.max === 8 && pv.room === 2, { size: pv.size, room: pv.room });
  await P.podAct(JO, { op: "invite", pod: POD, member: pub("mem_x0") });
  await P.podAct(JO, { op: "invite", pod: POD, member: pub("mem_x1") });
  check('up to 8 people, said when it applies ("A pod holds up to 8 people")', await throwsWith(P.podAct(JO, { op: "invite", pod: POD, member: pub("mem_x2") }), /up to 8 people/));
  check("the link joins too, while there is room", await throwsWith(P.podAct("tok-x2-0001", { op: "join", pod: POD, link: pv.link, share: true }), /up to 8 people/));
  await P.podAct(JO, { op: "uninvite", pod: POD, member: pub("mem_x1") });
  await P.podAct("tok-x2-0001", { op: "join", pod: POD, link: pv.link, share: false });
  check("with room again, the link joins", (await P.podView("tok-x2-0001", POD)).size === 7);
  await P.podAct("tok-x2-0001", { op: "leave", pod: POD });
  await P.podAct(JO, { op: "uninvite", pod: POD, member: pub("mem_x0") });
  const p2 = (await P.podAct(JO, { op: "start", name: "Second pod" })).pod!;
  await P.podAct(JO, { op: "start", name: "Third pod" });
  check('up to 3 pods a member, said when it applies ("You can be in up to 3 pods")', await throwsWith(P.podAct(JO, { op: "start" }), /up to 3 pods/));
  check("only the leader renames", (await throwsWith(P.podAct(BO, { op: "rename", pod: POD, name: "Mine now" }), /leads this pod/)) && (await P.podAct(JO, { op: "rename", pod: p2, name: "Second pod, renamed" })).message === "Renamed.");
  await P.podAct(JO, { op: "leave", pod: p2 });
  check("anyone can leave; an empty pod goes", (await P.podsList(JO)).pods.length === 2);

  /* ---------- 3. sharing ---------- */
  console.log("\n3. Sharing");
  const proPod = await P.podView(PRO, POD);
  const north = (v: typeof proPod) => v.targets.find((x) => x.id === pub(NORTH));
  check("both said yes: Jordan's contact at Northwind is a path for Pat (1 step)", north(proPod)?.label === "1 step" && north(proPod)!.ties.some((x) => x.mate === pub("mem_jo") && x.level === "knows"), north(proPod));
  const samPod = await P.podView(SAM, POD);
  check("Sam hasn't answered: Jordan's contacts don't reach Sam", !north(samPod)?.ties.some((x) => x.mate === pub("mem_jo")), north(samPod));
  const reachPro = await P.reachView(PRO, POD, "", "");
  const reachS = json(reachPro);
  check("Our reach names Dana for Pat, with Jordan as the one who knows her", reachS.includes("Dana Whitfield") && reachPro.companies.some((c) => c.people.some((x) => x.name === "Dana Whitfield" && x.ask?.first === "Jordan")));
  check("each pod-mate who knows a person can be asked: every knower carries its own key", reachPro.companies.every((c) => c.people.every((x) => x.knowers.every((k) => typeof k.key === "string" && k.key.length > 0))));
  check("never an email or a phone through pods (reach, page, network, share)", noContactDetails(reachPro) && noContactDetails(proPod) && noContactDetails(await P.mateView(PRO, POD, pub("mem_jo"))) && noContactDetails(await P.shareView(JO)));
  const byCompany = await P.reachView(PRO, POD, "www.northwindclinics.example", "");
  const byName = await P.reachView(PRO, POD, "northwind", "");
  check("a company found by any form: its website with www, or part of its name", byCompany.companies[0]?.id === pub(NORTH) && byName.companies[0]?.id === pub(NORTH), byCompany.companies.map((c) => c.name));
  const byRole = await P.reachView(PRO, POD, "", "cfo");
  check("and by role or title", byRole.companies.length === 1 && byRole.companies[0].people.every((x) => /CFO/.test(x.title)), byRole.companies);
  const sunset = reachPro.companies.find((c) => c.id === pub(SUNSET));
  const maple = reachPro.companies.find((c) => c.id === pub(MAPLE));
  check("a person at a California company stays Name hidden", !!sunset && sunset.people.every((x) => x.name === "Name hidden") && !reachS.includes("Cali Personqa"));
  check("a person at a company outside the US stays Name hidden", !!maple && maple.people.every((x) => x.name === "Name hidden") && !reachS.includes("Moe Abroadqa"));
  check("someone who opted out never appears, not even as a count", !reachS.includes("Otto") && !proPod.targets.some((x) => x.id === pub(CEDAR) && x.ties.some((y) => y.mate === pub("mem_jo"))));
  check("up to 50 results", reachPro.companies.reduce((n, c) => n + c.people.length, 0) <= 50);
  // Hide Dana, then the file as a source.
  const danaKey = (await P.shareView(JO)).people.find((x) => x.name === "Dana Whitfield")!.key;
  await P.podAct(JO, { op: "hide", key: danaKey, on: true });
  check("a person Jordan hid no longer shows to the pod", !json(await P.reachView(PRO, POD, "", "")).includes("Dana Whitfield") && !north(await P.podView(PRO, POD))?.ties.some((x) => x.mate === pub("mem_jo")));
  check("What you share lists the hidden person, to Show again", (await P.shareView(JO)).hidden.some((x) => x.key === danaKey));
  await P.podAct(JO, { op: "hide", key: danaKey, on: false });
  await P.podAct(JO, { op: "source", source: "file", on: false });
  check("the connections file switched off: nothing from it shows", (await P.reachView(PRO, POD, "", "")).companies.length === 0);
  await P.podAct(JO, { op: "source", source: "file", on: true });
  check("switched back on: it shows again", json(await P.reachView(PRO, POD, "", "")).includes("Dana Whitfield"));

  /* ---------- 4. Free stays Free ---------- */
  console.log("\n4. Free stays Free");
  const boPod = await P.podView(BO, POD);
  const boN = north(boPod);
  check("Bo on Free sees Jordan's path at Northwind, the company described, never named", !!boN && boN.locked && boN.name === "SaaS company of 51 to 200 people" && !json(boPod).includes("Northwind Clinics"), boN);
  const boReach = await P.reachView(BO, POD, "", "");
  check("in Our reach too, and a locked company never matches a search by its name", !json(boReach).includes("Northwind Clinics") && (await P.reachView(BO, POD, "northwind", "")).companies.length === 0);
  const boView = await t.buildView(BO);
  check("a pod-mate's path opens nothing for Bo: Northwind stays locked in his table", boView.companies.find((c) => c.id === pub(NORTH))?.hidden === true);
  check("Pat on Pro sees it named", north(proPod)?.name === "Northwind Clinics");
  check("Jordan's own path opens it for Jordan (his own warm path), named", north(await P.podView(JO, POD))?.name === "Northwind Clinics");

  /* ---------- 5. Pod targets ---------- */
  console.log("\n5. Pod targets");
  const jp = await P.podView(JO, POD);
  const labels = new Set(jp.targets.map((x) => x.label));
  check("labels are Inside, 1 step, 2 steps or No path yet", [...labels].every((l) => ["Inside", "1 step", "2 steps", "No path yet"].includes(l)), [...labels]);
  check("never Strong, Good or Cold on Pod targets", !/"label":"(Strong|Good|Cold)"/.test(json(jp.targets)));
  check("closest first: Inside before 1 step before 2 steps", jp.targets.map((x) => C.LEVEL_RANK[x.level]).every((r, i, a) => i === 0 || a[i - 1] <= r));
  check("only the top company is Warmest", jp.targets.filter((x) => x.warmest).length === 1 && jp.targets[0].warmest === true);
  const lark = jp.targets.find((x) => x.id === pub(LARK));
  check("Rita holds a seat at Larkspur: Inside, and the line names her", lark?.label === "Inside" && lark.line === "Rita works there now" && lark.inside.includes(pub("mem_rita")), lark);
  const osprey = jp.targets.find((x) => x.id === pub(OSPREY));
  check("Rita's ended seat at Osprey: worked there (1 step)", osprey?.ties.find((y) => y.mate === pub("mem_rita"))?.level === "worked" && osprey.label === "1 step", osprey);
  check("the paths panel is real counts of the targets shown", jp.paths.inside + jp.paths.worked + jp.paths.knows + jp.paths.two + jp.paths.none === jp.targets.length, jp.paths);
  check("the map: Alone is within With your pod, and 3 or more counts companies with 3 or more of you", jp.map.alone.companies <= jp.map.together.companies && jp.map.three === jp.targets.filter((x) => x.ties.length >= 3).length, jp.map);
  check("who covers what: the pod's functions, and the gaps it asks for", jp.coverage.covered.some((c) => c.fn === "Marketing") && jp.coverage.gaps.includes("Product") && C.gapLine("Product") === "No Product leader yet. Invite one.");
  check("Give and take is sorted by name, with real counts", jp.members.map((m) => m.name).join("|") === [...jp.members].map((m) => m.name).sort((a, b) => a.localeCompare(b)).join("|") && jp.members.every((m) => m.give.intros === 0));

  /* ---------- 6. names off ---------- */
  console.log("\n6. RN_POD_REACH off");
  delete process.env.RN_POD_REACH;
  const countsOnly = await P.reachView(PRO, POD, "", "");
  check("counts only: no person, no name, no title", countsOnly.reach === false && countsOnly.companies.length > 0 && countsOnly.companies.every((c) => c.people.length === 0 && c.count > 0) && !json(countsOnly).includes("Dana"));
  check("the pod page carries no contact's title in its lines", !json((await P.podView(PRO, POD)).targets).includes("CEO"));
  check("no intro ask without names", await throwsWith(P.podAct(PRO, { op: "ask", pod: POD, mate: pub("mem_jo"), key: danaKey, company: pub(NORTH) }), /names show/));
  process.env.RN_POD_REACH = "1";

  /* ---------- 7. stopping ---------- */
  console.log("\n7. Removing, saying no and leaving stop it at once");
  await P.podAct(JO, { op: "share", pod: POD, on: false });
  check("Jordan says no: his contacts stop for Pat at once", !json(await P.reachView(PRO, POD, "", "")).includes("Dana") && !north(await P.podView(PRO, POD))?.ties.some((x) => x.mate === pub("mem_jo")));
  await P.podAct(JO, { op: "share", pod: POD, on: true });
  check("and come back when he says yes again", json(await P.reachView(PRO, POD, "", "")).includes("Dana Whitfield"));
  await P.podAct(PRO, { op: "share", pod: POD, on: false });
  check("Pat says no: Pat sees nobody else's contacts either", (await P.reachView(PRO, POD, "", "")).companies.length === 0);
  await P.podAct(PRO, { op: "share", pod: POD, on: true });

  /* ---------- 8. inside a client, the board, plans, Talk, the intro ask ---------- */
  console.log("\n8. Inside a client, the board, plans, Talk, the intro ask");
  check("the functions to pick: every one on the platform but AI GTM and Other", C.NEED_FUNCTIONS.length === 15 && !C.NEED_FUNCTIONS.includes("AI GTM") && !C.NEED_FUNCTIONS.includes("Other") && C.NEED_FUNCTIONS.includes("Product"));
  check("only a pod-mate with a seat there can say what it needs", await throwsWith(P.podAct(BO, { op: "need", pod: POD, company: pub(LARK), fns: ["Finance"] }), /seat there/));
  check('"Pick up to 2"', await throwsWith(P.podAct(RITA, { op: "need", pod: POD, company: pub(LARK), fns: ["Finance", "Sales", "Product"] }), /Pick up to 2/));
  const told = await P.podAct(RITA, { op: "need", pod: POD, company: pub(LARK), fns: ["Finance"], note: "Board meeting in March" });
  const nb = await P.podView(NELL, POD);
  const card = nb.board.cards.find((c) => c.fromInside);
  check("a Suggested card from inside, for Nell (Finance)", !!card && card.column === "suggested" && card.for.includes("You") && card.mine && /Nell/.test(told.message), { card, told });
  check('Nell\'s For you says "Rita says a SaaS company of 51 to 200 people needs Finance": locked for Nell on Free, so described', nb.forYou.some((f) => f.text === "Rita says a SaaS company of 51 to 200 people needs Finance") && !json(nb).includes("Larkspur"), nb.forYou);
  await P.podAct(NELL, { op: "filter", pod: POD, filter: "mine" });
  await P.podAct(NELL, { op: "hideCard", pod: POD, card: card!.id, on: true });
  const jb = await P.podView(JO, POD);
  check("the board's filter and hidden cards are each member's own", jb.board.filter === "all" && jb.board.hidden.length === 0 && (await P.podView(NELL, POD)).board.filter === "mine");
  await P.podAct(JO, { op: "move", pod: POD, card: card!.id, column: "active" });
  check("one shared board: Jordan moves it, Nell sees it in Active", (await P.podView(NELL, POD)).board.cards.find((c) => c.id === card!.id)?.column === "active");
  await P.podAct(JO, { op: "plan", pod: POD, company: pub(LARK) });
  await P.podAct(JO, { op: "step", pod: POD, company: pub(LARK), text: "Rita introduces Jordan to the CEO", owner: pub("mem_rita") });
  await P.podAct(JO, { op: "step", pod: POD, company: pub(LARK), text: "Send the joint proposal", owner: pub("mem_jo") });
  const stepId = (await P.podView(JO, POD)).plans[0].steps[0].id;
  await P.podAct(RITA, { op: "stepStatus", pod: POD, company: pub(LARK), step: stepId, status: "done" });
  const plan = (await P.podView(RITA, POD)).plans[0];
  check("a plan: the best way in, numbered steps with an owner and a status", plan.best === "You work there now" && plan.steps.length === 2 && plan.steps[0].n === 1 && plan.steps[0].status === "done" && plan.done === 1 && plan.steps[1].ownerName === "Jordan", plan);
  const fyJo = (await P.podView(JO, POD)).forYou;
  check("For you: a step that is mine", fyJo.some((f) => /^Step 2 of the plan for (Larkspur Learning|a SaaS company of 51 to 200 people) is yours$/.test(f.text)), fyJo);
  // Talk, through Messages.
  const sent = await M.performMessage(PRO, { type: "message.send", conversationId: `pod_${POD}`, text: "Hello pod" });
  const ritaMsgs = await M.listConversations(RITA);
  const thread = ritaMsgs?.conversations.find((c) => c.id === `pod_${POD}`);
  check("Talk is the pod's thread in Messages, under Teams", sent.id === `pod_${POD}` && thread?.kind === "team" && !!thread.pod && thread.messages.some((m) => m.text === "Hello pod" && m.who === "Pat" && !m.mine) && thread.unread === 1, thread);
  await M.performMessage(RITA, { type: "message.read", conversationId: `pod_${POD}` });
  check("read clears it", (await M.listConversations(RITA))?.conversations.find((c) => c.id === `pod_${POD}`)?.unread === 0);
  check("someone outside the pod can't write there", await throwsWith(M.performMessage("tok-x3-0001", { type: "message.send", conversationId: `pod_${POD}`, text: "hi" }), /isn't there/));
  // The intro ask.
  const asked = await P.podAct(PRO, { op: "ask", pod: POD, mate: pub("mem_jo"), key: danaKey, company: pub(NORTH) });
  const joMsgs = await M.listConversations(JO);
  const ask = joMsgs?.conversations.find((c) => c.podAsk);
  check('the ask lands in Messages: "Intro ask from your pod: CEO at Northwind Clinics"', /in Messages/.test(asked.message) && ask?.podAsk?.line === "Intro ask from your pod: CEO at Northwind Clinics" && ask.kind === "pod" && !ask.podAsk.mine, ask?.podAsk);
  check("nothing about the ask carries a name, an email or a phone", noContactDetails(ask) && !json(ask).includes("Dana"));
  check("only Jordan answers it", await throwsWith(P.podAct(PRO, { op: "answer", conv: ask!.id, answer: "made" }), /isn't there/));
  await P.podAct(JO, { op: "answer", conv: ask!.id, answer: "made" });
  const gt = (await P.podView(PRO, POD)).members.find((m) => m.id === pub("mem_jo"))!.give;
  check("Give and take counts the intro Jordan made", gt.intros === 1, gt);
  check("Rita passed one from inside, Nell received one", (await P.podView(JO, POD)).members.find((m) => m.id === pub("mem_rita"))!.give.passed === 1 && (await P.podView(JO, POD)).members.find((m) => m.id === pub("mem_nell"))!.give.received === 1);
  // Explore a pod-mate's network.
  const mv = await P.mateView(JO, POD, pub("mem_rita"));
  check("Rita's network: her seats, with why each is an opening", mv.rows.some((r) => r.company.id === pub(LARK) && r.tie.kind === "seat") && mv.rows.every((r) => !!r.why));
  const mvJ = await P.mateView(PRO, POD, pub("mem_jo"));
  check("Jordan's network for Pat: each tie with a single-relationship label", mvJ.rows.filter((r) => r.tie.kind === "person").every((r) => ["Strong", "Warm", "Established", "Dormant", "Connected"].includes(r.tie.label ?? "")));
  // Pitch as a pod.
  const pitch = await P.podAct(JO, { op: "pitch", pod: POD, company: pub(LARK), team: [{ id: pub("mem_rita"), seat: "CMO", hours: 10 }, { id: pub("mem_nell"), seat: "CFO", hours: 8 }] });
  check("Pitch as a pod: sent to the pod to review", /Sent to the pod to review/.test(pitch.message) && (await P.podView(NELL, POD)).pitches.length === 1);
  check('"Pick up to 4"', await throwsWith(P.podAct(JO, { op: "pitch", pod: POD, company: pub(LARK), team: ["mem_bo", "mem_pro", "mem_rita", "mem_nell", "mem_sam"].map((id) => ({ id: pub(id), seat: "x", hours: 5 })) }), /Pick up to 4/));

  // Removing a member stops their contacts, and their access, at once.
  await P.podAct(JO, { op: "remove", pod: POD, member: pub("mem_pro") });
  check("removed: Pat sees nothing of the pod", await throwsWith(P.podView(PRO, POD), /isn't there/));
  check("removed: Pat's pod thread is gone from Messages", !(await M.listConversations(PRO))?.conversations.some((c) => c.id === `pod_${POD}`));
  await P.podAct(JO, { op: "leave", pod: POD });
  const after = await P.podView(BO, POD);
  check("Jordan leaves: his contacts stop for everyone, and the pod gets a new leader", !after.targets.some((x) => x.ties.some((y) => y.mate === pub("mem_jo"))) && after.leader !== pub("mem_jo"));

  /* ---------- 9. purge ---------- */
  console.log("\n9. Account purge");
  const store: import("../lib/pods/core.ts").PodStore = { list: [C.newPod("pod_t", "T", "mem_a", null, "k", ago(1))], share: { mem_a: { google: true, file: false, hidden: ["x"] } } };
  store.list[0].members.push({ id: "mem_b", at: ago(1), share: true });
  store.list[0].talk.messages.push({ id: "m1", by: "mem_a", at: ago(1), text: "hi" });
  C.podsForget(store, "mem_a", ago(0));
  check("purge: out of every pod, their messages and share settings gone, a new leader", store.list[0].members.length === 1 && store.list[0].leader === "mem_b" && store.list[0].talk.messages.length === 0 && !store.share.mem_a);
  check("lib/table.ts's purge calls it", /podsForget\(s\.pods, id, nowIso\)/.test(readFileSync("lib/table.ts", "utf8")));
  check("pods never leave in the export", /pods: _pods, \.\.\.rest \}/.test(readFileSync("lib/table.ts", "utf8")));

  /* ---------- 10. words and lines ---------- */
  console.log("\n10. The words and the lines");
  const d = C.curve(40, 100, 400, 220);
  check("every line is a smooth cubic curve that leaves the avatar horizontally", /^M40,100 C[\d.]+,100 [\d.]+,220 400,220$/.test(d) && !/ L/.test(d), d);
  // No self-loop and no overshoot: both control points stay between the two ends on the x axis, for ends far apart, close
  // together (Inside now next to the company node on a phone) and one straight above the other.
  const ctrl = (d: string) => (d.match(/^M([\d.-]+),[\d.-]+ C([\d.-]+),[\d.-]+ ([\d.-]+),[\d.-]+ ([\d.-]+),[\d.-]+$/) ?? []).slice(1).map(Number);
  const pairs: [number, number, number, number][] = [[40, 100, 400, 220], [75, 300, 88, 288], [85, 290, 88, 288], [88, 100, 85, 300], [300, 40, 300, 300], [500, 20, 20, 500], [0, 0, 0.5, 400]];
  const overshoot = pairs.filter(([x1, y1, x2, y2]) => {
    const [a, c1, c2, b] = ctrl(C.curve(x1, y1, x2, y2));
    const lo = Math.min(a, b) - 0.05;
    const hi = Math.max(a, b) + 0.05;
    return a === undefined || c1 < lo || c1 > hi || c2 < lo || c2 > hi;
  });
  check("no line loops or overshoots its node: control points stay between the ends on the x axis", overshoot.length === 0, overshoot);
  const bent = [[300, 40, 300, 300], [100, 300, 400, 300], [300, 300, 302, 301]].every(([x1, y1, x2, y2]) => {
    const e = C.bend(x1, y1, x2, y2, 10);
    return Math.abs(e.x - x1) >= 10 && Math.abs(e.y - y1) >= 10;
  });
  check("ends lined up on one axis are moved apart, so no map line is ever straight", bent);
  check("line thickness for 1, 2, and 3 or more of you", C.strokeFor(1) < C.strokeFor(2) && C.strokeFor(2) < C.strokeFor(3) && C.strokeFor(3) === C.strokeFor(7));
  check("sizes read in words: 51 to 200, 1,001 or more", C.sizeWords("51–200") === "51 to 200" && C.sizeWords("1,001+") === "1,001 or more");
  const srcFiles = ["lib/pods/core.ts", "lib/pods/index.ts", ...readdirSync("app/post/pods").filter((f) => /\.tsx?$/.test(f)).map((f) => `app/post/pods/${f}`)];
  const strings = srcFiles.flatMap((f) => [...readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").matchAll(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`|>([^<>{}]+)</g)].map((m) => m[0]));
  check("no em dash in any pods string", !strings.some((x) => x.includes("—")), strings.filter((x) => x.includes("—")).slice(0, 5));
  check("no AI words in any pods string", !strings.some((x) => /\bAI\b(?! GTM)/.test(x)), strings.filter((x) => /\bAI\b(?! GTM)/.test(x)).slice(0, 5));
  const pageSrc = srcFiles.filter((f) => f.startsWith("app/")).map((f) => readFileSync(f, "utf8")).join("\n");
  check('"Only your pod sees this" is drawn by one footer, once per screen', (pageSrc.match(/ONLY_POD\}/g) ?? []).length === 1, (pageSrc.match(/ONLY_POD\}/g) ?? []).length);
  // Counts read in the singular for 1: "1 company", never "1 companies". A number dropped in front of a plural word must go through
  // plural() or count() (lib/pods/core.ts).
  const PLURALS = "companies|ways in|people|pod-mates|steps|cards|targets|functions|intros|referrals|contacts";
  const bare = new RegExp(`(?:\\$\\{|\\{)[a-z][\\w.]*(?:\\([\\w.]*\\))?\\}(?:</b>)?\\s(?:${PLURALS})\\b`, "g");
  const bareHits = srcFiles.flatMap((f) => [...readFileSync(f, "utf8").matchAll(bare)].map((m) => `${f}: ${m[0]}`));
  check("every count says 1 company, 1 way in, 1 person: no number in front of a fixed plural", bareHits.length === 0, bareHits);
  check("the plural helper: 1 company, 2 companies, 1 way in, 1,204 people", C.count(1, "company", "companies") === "1 company" && C.count(2, "company", "companies") === "2 companies" && C.plural(1, "way in", "ways in") === "way in" && C.count(1204, "person", "people") === "1,204 people");
  check('Reach by pod-mate lists most reach first and says so ("Most reach first"), never "Sorted by name"', /byReach = \[\.\.\.pod\.members\]\.sort\(\(a, b\) => reachOf\(b\.id\) - reachOf\(a\.id\)/.test(pageSrc) && pageSrc.includes("Most reach first") && (pageSrc.match(/Sorted by name/g) ?? []).length === 1);
  check("no straight lines on the network map or Who's closest (no <line>, no L segments)", !/<line\b/.test(pageSrc) && !/["'`]M[^"'`]* L/.test(pageSrc));
}

main()
  .catch((e) => {
    failed++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${failed ? "FAILED" : "OK"}: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
