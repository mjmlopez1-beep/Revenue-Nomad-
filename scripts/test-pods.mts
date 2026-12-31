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
 * 11. The Dec 15 field test's defects (each check starts with the defect's number): only the newest search's answer
 *     shows, a failed read says so, totals from the full set, an open pod stays fresh and a stale move is not applied,
 *     the screen rides in the address, screens open at the top, one card for one need, the board archives and uses the
 *     pipeline's stages, sharing says what is true for the setting, a pitch never names a locked company, the map's
 *     plan names its company, what the pod adds, joins in one line.
 */
import { createHmac } from "node:crypto";
import { joinedWith18 } from "./policyOn.mts";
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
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
// 70 more companies Jordan knows one person at, so the pod has more than 60 targets (the totals must not come from the listed 60). Their names sort last.
const BULK = Array.from({ length: 70 }, (_, i) => ({ id: `c_zz${String(i).padStart(2, "0")}`, name: `Zeta Bulk ${String(i).padStart(2, "0")}qa` }));
const companies = [
  ...NAMES.map((name, i) => ({ id: IDS[i], fields: { name, website: `${name.toLowerCase().replace(/[^a-z]/g, "")}.example`, industry: "SaaS", employees: "51–200", hq: HQ[IDS[i]] ?? "Austin, TX" } })),
  ...BULK.map((b) => ({ id: b.id, fields: { name: b.name, website: `${b.id.replace("_", "")}.example`, industry: "SaaS", employees: "51–200", hq: "Austin, TX" } })),
];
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
  ...BULK.map((b, i) => `Zed,Bulk${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}qa,https://www.linkedin.com/in/zed-bulk-${i}-qa,,${b.name},Engineer,05 May 2022`),
].join("\r\n");
const PHONE = "+1 512 555 0199";

const tick2 = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
  const PodMoreSrc = () => readFileSync("app/post/pods/PodMore.tsx", "utf8");
  const pagesSrc = () => readdirSync("app/post/pods").filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(`app/post/pods/${f}`, "utf8")).join("\n");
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
  check("RN_POD_REACH on: a member from before Privacy 1.8 has names off, and nothing asks", (await t.buildView(JO)).me?.pods?.names === false && !("agree" in (await t.buildView(JO)).me!));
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
  await T.mutate((s) => joinedWith18(s, ["mem_jo", "mem_bo", "mem_pro", "mem_rita", "mem_nell"]));
  await P.podAct(JO, { op: "share", pod: POD, on: true, names: true });
  check("any member can start one, and leads it", !!POD && (await P.podsList(JO)).pods[0]?.isLeader === true);
  const ids = ["mem_bo", "mem_pro", "mem_rita", "mem_nell", "mem_sam"];
  for (const id of ids) await P.podAct(JO, { op: "invite", pod: POD, member: pub(id) });
  check("only the leader invites", await throwsWith(P.podAct(BO, { op: "invite", pod: POD, member: pub("mem_x0") }), /isn't there|leads/));
  const listBo = await P.podsList(BO);
  check("an invite waits for the member, from the leader", listBo.invites.length === 1 && listBo.invites[0].from === "Jordan");
  check("someone not invited can't join without the link", await throwsWith(P.podAct("tok-x0-0001", { op: "join", pod: POD, share: true }), /link doesn't work/));
  for (const tok of [BO, PRO, RITA, NELL]) await P.podAct(tok, { op: "join", pod: POD, share: true });
  await P.podAct(SAM, { op: "join", pod: POD, share: null });
  // They joined while the question was a count, and said yes to names on the pod's own card since.
  for (const tok of [BO, PRO, RITA, NELL]) {
    const was = await P.podView(tok, POD);
    check("a yes to a count stays a count with names on, and the pod asks once", was.askNames && !was.myNames && was.myShare === true);
    await P.podAct(tok, { op: "share", pod: POD, on: true, names: true, google: true });
    const is = await P.podView(tok, POD);
    check("yes on that card: names, and it is not asked again", !is.askNames && is.myNames);
  }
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

  /* ---------- 2b. someone a member blocked ---------- */
  console.log("\n2b. Someone a member blocked, from both sides");
  {
    const blocks = (list: Record<string, string[]>) => T.mutate((s) => void (s.blocks = list));
    const errOf = (x: Promise<unknown>) => x.then(() => "", (e: Error) => e.message);
    const start = (await P.podAct(NELL, { op: "start", name: "Nell's pod" })).pod!;
    await P.podAct(NELL, { op: "invite", pod: start, member: pub("mem_x3") });
    const X3 = "tok-x3-0001";
    check("before a block: found by name, and the invite waits", (await P.memberSearch(NELL, start, "di")).members.length === 1 && (await P.podsList(X3)).invites.length === 1, { found: (await P.memberSearch(NELL, start, "di")).members, waits: (await P.podsList(X3)).invites });
    await blocks({ mem_x3: ["mem_nell"], mem_x4: ["mem_nell"] });
    check("  blocked after the invite: it is gone for the member who blocked", (await P.podsList(X3)).invites.length === 0);
    const refused = await errOf(P.podAct(NELL, { op: "invite", pod: start, member: pub("mem_x4") }));
    const any = await errOf(P.podAct(NELL, { op: "invite", pod: start, member: pub("mem_hugo") }));
    check("someone they blocked can't invite them, in the same words as any refused invite", !!refused && refused === any, { refused, any });
    check("  nothing is stored, and a search by name doesn't find them", !(await t.loadState()).pods!.list.find((p) => p.id === start)!.invites.some((i) => i.to === "mem_x4") && (await P.memberSearch(NELL, start, "ed")).members.length === 0);
    check("  another leader still can", (await P.podAct(JO, { op: "invite", pod: POD, member: pub("mem_x4") })).message.startsWith("Invite sent"));
    await P.podAct(JO, { op: "uninvite", pod: POD, member: pub("mem_x4") });
    await blocks({});
    check("  lifted: the waiting invite is there again, and the leader can invite the other too", (await P.podsList(X3)).invites.length === 1 && (await P.podAct(NELL, { op: "invite", pod: start, member: pub("mem_x4") })).message.startsWith("Invite sent"));
    await P.podAct(NELL, { op: "leave", pod: start });
    // In a pod they share: Bo blocked Rita.
    await blocks({ mem_bo: ["mem_rita"] });
    await P.podAct(BO, { op: "read", pod: POD });
    await tick2(5);
    await P.podAct(RITA, { op: "talk", pod: POD, text: "Words from Rita" });
    await P.podAct(PRO, { op: "talk", pod: POD, text: "Words from Pat" });
    const thread = async (tok: string) => (await M.listConversations(tok))!.conversations.find((c) => c.id === `pod_${POD}`)!;
    const [bo, jo, rita] = await Promise.all([BO, JO, RITA].map((k) => P.podView(k, POD)));
    const has = (v: typeof bo) => v.talk.some((m) => m.text === "Words from Rita");
    check("the member who blocked doesn't get their messages; everyone else, the writer too, does", !has(bo) && bo.talk.some((m) => m.text === "Words from Pat") && has(jo) && has(rita), bo.talk);
    check("  nor are they counted as new, or in what changed", bo.talkNew === 1 && (await P.podsList(BO)).pods.find((p) => p.id === POD)!.talkNew === 1 && !bo.changed.some((c) => /^Rita wrote/.test(c.text)) && jo.changed.some((c) => /^Rita wrote/.test(c.text)), { n: bo.talkNew, changed: bo.changed });
    const [tb, tj] = [await thread(BO), await thread(JO)];
    check("  the same in Messages", !tb.messages.some((m) => m.text === "Words from Rita") && tb.unread === 1 && tj.messages.some((m) => m.text === "Words from Rita"));
    check("  the pod is the same otherwise: the same people, and the writer still reads the other's words", bo.members.length === jo.members.length && (await P.podAct(BO, { op: "talk", pod: POD, text: "Words from Bo" })) !== null && (await P.podView(RITA, POD)).talk.some((m) => m.text === "Words from Bo"));
    await blocks({});
    check("  unblocked, the messages are there again", has(await P.podView(BO, POD)));
    await T.mutate((s) => {
      s.pods!.list.find((p) => p.id === POD)!.talk = { messages: [], readAt: {} };
    });
  }

  /* ---------- 3. sharing ---------- */
  console.log("\n3. Sharing");
  const proPod = await P.podView(PRO, POD);
  const north = (v: typeof proPod) => v.targets.find((x) => x.id === pub(NORTH));
  check("Jordan agreed: Jordan's contact at Northwind is a path for Pat (1 step)", north(proPod)?.label === "1 step" && north(proPod)!.ties.some((x) => x.mate === pub("mem_jo") && x.level === "knows"), north(proPod));
  const samPod = await P.podView(SAM, POD);
  check("Sam hasn't agreed: Jordan's own agreement decides, so Jordan's contacts reach Sam", !!north(samPod)?.ties.some((x) => x.mate === pub("mem_jo")), north(samPod));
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

  /* ---------- 3b. names on by their own agreement ---------- */
  console.log("\n3b. Joined with 1.8 (agreed), from before (the rest), and what stays off");
  {
    type Say = "turned on" | "unasked" | "no" | "count" | "agreed" | "agreed, said yes to a count" | "agreed, count then names" | "agreed, no to this pod" | "agreed, names off, count";
    const SAYS: Say[] = ["turned on", "unasked", "no", "count", "agreed", "agreed, said yes to a count", "agreed, count then names", "agreed, no to this pod", "agreed, names off, count"];
    const say = (id: string, v: Say) =>
      T.mutate((s) => {
        const p = s.pods!.list.find((x) => x.id === POD)!;
        const m = p.members.find((x) => x.id === id)!;
        delete m.named;
        if (v === "agreed, count then names") m.named = true;
        m.share = v === "unasked" || v === "agreed" || v === "turned on" ? null : !/^no$|no to/.test(v);
        const g = (s.grow ??= {} as never) as { agreed?: Record<string, unknown> };
        g.agreed ??= {};
        if (/^agreed/.test(v)) g.agreed[id] = { v: "1.8", at: ago(1), how: "join", google: [] };
        else if (v === "turned on") g.agreed[id] = { v: "1.8", at: ago(1), how: "switch", google: [] };
        else delete g.agreed[id];
        const sh = { ...C.shareOf(s.pods, id) };
        delete sh.names;
        s.pods!.share[id] = /names off/.test(v) ? { ...sh, names: false } : sh;
        p.version++;
      });
    const WHO = /Dana|Whitfield|Cora|Deciderqa|"CEO"|\bCEO\b|"CFO"|\bCFO\b|Name hidden|"(Strong|Warm|Established|Dormant|Connected)"/;
    /** What Pat reads of Jordan's people: named, counted or nothing. */
    const level = async () => {
      const [pod, mate, reach, role] = [await P.podView(PRO, POD), await P.mateView(PRO, POD, pub("mem_jo")), await P.reachView(PRO, POD, "", ""), await P.reachView(PRO, POD, "", "cfo")];
      const tie = !!pod.targets.find((x) => x.id === pub(NORTH))?.ties.some((x) => x.mate === pub("mem_jo") && x.level === "knows");
      // Pat's own ways in are in Pat's own view: only lines about Jordan are read here.
      const all = json({ lines: [...pod.targets, ...pod.opened].map((x) => x.line).filter((l) => /^Jordan/.test(l)), mate, reach, role });
      const asked = await P.podAct(PRO, { op: "ask", pod: POD, mate: pub("mem_jo"), key: danaKey, company: pub(NORTH) }).then(() => "asked", (e: Error) => e.message);
      await T.mutate((s) => {
        const p = s.pods!.list.find((x) => x.id === POD)!;
        s.conversations = (s.conversations ?? []).filter((c) => !p.asks.some((a) => a.conv === c.id));
        p.asks = [];
      });
      const got = WHO.test(all) ? "names" : tie || mate.rows.some((r) => r.tie.kind === "person") || reach.companies.length ? "count" : "nothing";
      return { got, asked, role: role.companies.length, bare: noContactDetails([pod, mate, reach]) };
    };
    for (const jo of SAYS)
      for (const pro of SAYS) {
        await say("mem_jo", jo);
        await say("mem_pro", pro);
        const shows = (v: Say) => v === "turned on" || v === "agreed" || v === "agreed, count then names";
        const counts = (v: Say) => v === "count" || v === "agreed, said yes to a count" || v === "agreed, names off, count";
        // Names rest on Jordan's own agreement alone. A count still takes a yes from both (showing names is more).
        const want = shows(jo) ? "names" : counts(jo) && (counts(pro) || shows(pro)) ? "count" : "nothing";
        const l = await level();
        check(`Jordan: ${jo}. Pat: ${pro}. Pat reads ${want}`, l.got === want && l.bare && (want === "names" ? l.asked === "asked" && l.role > 0 : l.asked !== "asked" && l.role === 0), l);
      }
    // Three in one pod: one shares names with Pat, one a count. Nobody counted is named, or told apart.
    await say("mem_jo", "count");
    await say("mem_pro", "agreed");
    await PA.importConnections(NELL, CONNECTIONS.split("\r\n").slice(0, 2).join("\r\n"));
    await say("mem_nell", "agreed");
    const mixed = await P.reachView(PRO, POD, "", "");
    const mn = mixed.companies.find((c) => c.id === pub(NORTH));
    check("one pod-mate by name, one as a count, both knowing Dana: only Nell is said to know her, and Jordan's stays a count", mixed.reach && mn?.people.length === 1 && mn.people[0].name === "Dana Whitfield" && mn.people[0].knowers.map((k) => k.first).join() === "Nell" && mn.count === 1 && !json(mixed).includes("Cora"), mn);
    await T.mutate((s) => void delete (s as unknown as { paths: Record<string, unknown> }).paths.mem_nell);
    // The questions, by their own taps.
    await say("mem_jo", "count");
    const v = await P.podView(JO, POD);
    check("someone who said yes to a count keeps a count until they turn names on", v.reach && v.myShare === true && v.myNames === false && (await level()).got === "count");
    const yes = await P.podAct(JO, { op: "names", on: true });
    check("the one switch on: names show, and the date and version are kept", yes.message === "Your pods see names of people you know." && (await level()).got === "names" && ((await t.loadState()).grow as unknown as { agreed: Record<string, { v: string; how: string }> }).agreed.mem_jo.v === "1.17");
    await P.podAct(PRO, { op: "ask", pod: POD, mate: pub("mem_jo"), key: danaKey, company: pub(NORTH) });
    const line = async (tok: string) => (await M.listConversations(tok))!.conversations.find((c) => c.podAsk)?.podAsk?.line ?? "";
    check("an intro ask says the title while names pass", /CEO/.test(await line(PRO)) && /CEO/.test(await line(JO)), [await line(PRO), await line(JO)]);
    {
      // Pat's plan ends and Northwind locks again for them: the ask they sent stops saying the title too.
      const was = structuredClone((await t.loadState()).billing.members.mem_pro);
      await T.mutate((s) => void Object.assign(s.billing.members.mem_pro, { proUntil: new Date(Date.now() - DAY).toISOString() }));
      const shut = [await line(PRO), await line(JO)];
      await T.mutate((s) => void (s.billing.members.mem_pro = was));
      check("the company locked again for Pat: the ask says Someone to them, the title to Jordan", /: Someone at This company/.test(shut[0]) && /CEO/.test(shut[1]), shut);
    }
    await P.podAct(JO, { op: "hide", key: danaKey, on: true });
    check("Dana hidden since: the ask says Someone to Pat, and Jordan still reads who", /: Someone at/.test(await line(PRO)) && /CEO/.test(await line(JO)));
    await P.podAct(JO, { op: "hide", key: danaKey, on: false });
    {
      // Dana asks to be taken off after the ask went out (Remove my name): Pat's ask says Someone, Jordan knows Dana anyway.
      const had = structuredClone((await t.loadState()).leadersRemoved ?? {});
      await T.mutate((s) => void ((s.leadersRemoved ??= {})[NORTH] = [leaderKey(NORTH, "Dana Whitfield")]));
      const gone = [await line(PRO), await line(JO)];
      await T.mutate((s) => void (s.leadersRemoved = { ...had, [NORTH]: [leaderKey(NORTH, "Otto Optoutqa")] }));
      const other = await line(PRO);
      await T.mutate((s) => void (s.leadersRemoved = had));
      check("Dana asked to be taken off since: an ask already sent says Someone to Pat, the title to Jordan; somebody else's asking changes nothing", /: Someone at Northwind Clinics/.test(gone[0]) && /CEO/.test(gone[1]) && /CEO/.test(other), { gone, other });
      // Dana joins and keeps their name off their seats.
      await T.mutate((s) => {
        (s as Any).members.push({ id: "mem_dana", name: "Dana Whitfield", email: "dana.member@example.com", title: "Fractional CEO", token: "tok-dana-0001" });
        (s as Any).namesHidden = [...((s as Any).namesHidden ?? []), "mem_dana"];
      });
      const hid = await line(PRO);
      await T.mutate((s) => {
        (s as Any).members = (s as Any).members.filter((m: Any) => m.id !== "mem_dana");
        (s as Any).namesHidden = (s as Any).namesHidden.filter((x: string) => x !== "mem_dana");
      });
      check("the same once Dana is a member who hides their name", /: Someone at/.test(hid) && /CEO/.test(await line(PRO)), hid);
    }
    const off = await P.podAct(JO, { op: "names", on: false });
    check("names switched off: a count at once, in the ask too", off.message === "Your pods see no names." && /: Someone at/.test(await line(PRO)) && (await level()).got === "count");
    await P.podAct(JO, { op: "names", on: true });
    await P.podAct(JO, { op: "share", pod: POD, on: false });
    const none = (await level()).got;
    await P.podAct(JO, { op: "names", on: false });
    await P.podAct(JO, { op: "names", on: true });
    check("a no to one pod stays a no, with names off and on again", none === "nothing" && (await level()).got === "nothing");
    // Turned on and off by a member from before: exactly as they were, and the yes is gone whole.
    await say("mem_jo", "count");
    const held = () => t.loadState().then((s) => (s.grow as unknown as { agreed: Record<string, unknown> }).agreed.mem_jo);
    const was = await level();
    await t.perform(JO, { type: "settings", podNames: true } as never);
    const on = [(await level()).got, !!(await held())];
    await t.perform(JO, { type: "settings", podNames: false } as never);
    check("from before, on in Settings and off again: names, then the same count as before", on[0] === "names" && on[1] === true && json(await level()) === json(was) && was.got === "count" && !(await held()), { on, was });
    // What isn't in the pod itself moves the pod's stamp too, so a page left open reads it again (podPoll).
    {
      await say("mem_jo", "agreed");
      const stamp = async () => (await P.podView(PRO, POD)).stamp;
      const moved: Record<string, boolean> = {};
      const step = async (what: string, f: (s: Any) => void) => {
        const was = await stamp();
        await T.mutate((s) => f(s as never));
        moved[what] = (await stamp()) !== was;
      };
      let google: unknown;
      await step("Google brought in", (s) => void ((s.network ??= {}).mem_jo = { ...(s.network?.mem_jo ?? {}), google: (google = { token: "x", email: "x@example.com", scopes: [], connectedAt: ago(1) }) }));
      await step("Google gone", (s) => void delete s.network.mem_jo);
      await step("someone asked to be taken off", (s) => void ((s.leadersRemoved ??= {})[HALCYON] = ["qa-mark"]));
      await step("undone", (s) => void delete s.leadersRemoved[HALCYON]);
      await step("a member hides their name", (s) => void (s.namesHidden = [...(s.namesHidden ?? []), "mem_x0"]));
      await step("undone too", (s) => void (s.namesHidden = s.namesHidden.filter((x: string) => x !== "mem_x0")));
      check("Google gone, an opt-out and a hidden name each move the pod's stamp", !!google && Object.values(moved).every(Boolean), moved);
      const kept = structuredClone((await t.loadState()).closures ?? {});
      await T.mutate((s) => void (((s as Any).closures ??= {}).mem_jo = { at: ago(0) }));
      const shut = [await P.podView(PRO, POD), await P.reachView(PRO, POD, "", "")];
      check("Jordan's account closed: nobody Jordan knows shows", !/Dana|Cora/.test(json(shut)));
      await T.mutate((s) => void ((s as Any).closures = kept));
      // A contact who is a member hiding their own name on seats is not named by someone else either.
      const seen = async () => json([await P.reachView(PRO, POD, "", ""), await P.mateView(PRO, POD, pub("mem_jo"))]);
      const before = await seen();
      await T.mutate((s) => void (s as Any).members.push({ id: "mem_cora", name: "Cora Deciderqa", email: "cora.member@example.com", title: "Fractional CFO", token: "tok-cora-0001" }));
      const joined = await seen();
      await T.mutate((s) => void ((s as Any).namesHidden = [...((s as Any).namesHidden ?? []), "mem_cora"]));
      const hid = await seen();
      check("a contact who is a member and hides their name: not named", /Cora/.test(before) && /Cora/.test(joined) && !/Cora/.test(hid), hid.match(/.{80}Cora.{80}/)?.[0]);
      await T.mutate((s) => {
        const d = s as Any;
        d.members = d.members.filter((m: { id: string }) => m.id !== "mem_cora");
        d.namesHidden = d.namesHidden.filter((x: string) => x !== "mem_cora");
      });
      // "Just show how many": the pod stops asking, and nobody is named.
      await say("mem_jo", "agreed, said yes to a count");
      const asks = (await P.podView(JO, POD)).askNames;
      const kc = await P.podAct(JO, { op: "keepCount", pod: POD });
      check("Just show how many: said so, not asked again, still a count", asks && kc.message === C.NAMES_HERE.kept && !(await P.podView(JO, POD)).askNames && (await level()).got === "count");
      // The same question still open in another tab, after a yes to names in this one: the tap for fewer holds.
      await P.podAct(JO, { op: "share", pod: POD, on: true, names: true, google: true });
      const yes = (await level()).got;
      await P.podAct(JO, { op: "keepCount", pod: POD });
      check("Just show how many, from names: names stop, the count stays", yes === "names" && (await level()).got === "count", [yes, (await level()).got]);
    }
    // RN_POD_REACH off: an agreement shows a count, and names can't be turned on.
    for (const id of ["mem_jo", "mem_pro"]) await say(id, "agreed, count then names");
    delete process.env.RN_POD_REACH;
    const early = await level();
    check("names off for the server: an agreement shows a count, and the switch can't go on", early.got === "count" && early.asked !== "asked" && (await throwsWith(P.podAct(JO, { op: "names", on: true }), /yet/)), early);
    process.env.RN_POD_REACH = "1";
    for (const id of ["mem_jo", "mem_pro"]) await say(id, "agreed, count then names");
  }

  /* ---------- 4. Free stays Free ---------- */
  console.log("\n4. Free stays Free");
  const boPod = await P.podView(BO, POD);
  const boN = north(boPod);
  check("Bo on Free sees Jordan's path at Northwind, the company described, never named", !!boN && boN.locked && boN.name === "SaaS company of 51 to 200 people" && !json(boPod).includes("Northwind Clinics"), boN);
  const boReach = await P.reachView(BO, POD, "", "");
  check("in Our reach too, and a locked company never matches a search by its name", !json(boReach).includes("Northwind Clinics") && (await P.reachView(BO, POD, "northwind", "")).companies.length === 0);
  {
    // Every answer the server gives a pod-mate the company is locked for, read as it leaves (a name or a title gives the company away).
    const GIVES = /Dana|Whitfield|Cora|Deciderqa|\bCEO\b|\bCFO\b|Name hidden|"label":"(Strong|Warm|Established|Dormant|Connected)"/;
    const { NextRequest } = await import("next/server");
    const R = await import("../app/api/pods/route.ts");
    const wire = async (tok: string, q: string) => (await R.GET(new NextRequest(`http://localhost/api/pods${q}`, { headers: { cookie: `rn_table=${tok}` } }))).text();
    const jo = pub("mem_jo");
    const askable = JSON.parse(await wire(PRO, `?reach=${POD}`)).reach.companies.find((c: { id: string }) => c.id === pub(NORTH));
    check("Pat, on Pro, reads Dana and the title there over the wire", askable.people.some((x: { name: string; title: string }) => x.name === "Dana Whitfield" && x.title === "CEO") && !askable.knows, askable);
    const both = (await P.podView(JO, POD)).myNames && (await P.podView(BO, POD)).myNames;
    const [pod, reach, mate, byRole, list] = [await wire(BO, `?pod=${POD}`), await wire(BO, `?reach=${POD}`), await wire(BO, `?mate=${jo}&pod=${POD}`), await wire(BO, `?reach=${POD}&role=ceo`), await wire(BO, "")];
    const at = JSON.parse(reach).reach.companies.find((c: { id: string }) => c.id === pub(NORTH));
    const rows = JSON.parse(mate).mate.rows.filter((r: { company: { id: string } }) => r.company.id === pub(NORTH));
    const none = (x: string) => {
      // Only what is said of companies locked for Bo: a company open to Bo names its people.
      const j = JSON.parse(x);
      const cos = [...(j.pod?.targets ?? []), ...(j.pod?.opened ?? []), ...(j.pod?.top ?? []), ...(j.pod?.plans ?? []), ...(j.reach?.companies ?? []), ...(j.mate?.rows ?? [])].filter((c) => c.locked ?? c.company?.locked);
      return !GIVES.test(json(cos));
    };
    check("Bo and Jordan both agreed, and Northwind is locked for Bo: no name, title or tie in any pod answer", both && [pod, reach, mate, byRole, list].every(none), { both, at, rows });
    check('Bo reads that Jordan knows someone there, and nobody to ask by', at?.people.length === 0 && at.knows.map((k: { first: string }) => k.first).join() === "Jordan" && !json(at).includes('"key"'), at);
    check("Jordan's network says it once, with no key", rows.filter((r: { tie: { kind: string } }) => r.tie.kind === "person").length === 1 && rows.some((r: { tie: { title: string }; key: unknown }) => r.tie.title === "Someone" && r.key === null), rows);
    check("a search by title finds no locked company", !JSON.parse(byRole).reach.companies.some((c: { locked: boolean }) => c.locked), byRole);
    check("an intro can't be asked for with Pat's key until the company is open", await throwsWith(P.podAct(BO, { op: "ask", pod: POD, mate: jo, key: danaKey, company: pub(NORTH) }), /Open this company first/));
  }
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
  check("the paths panel is real counts of every target", jp.paths.inside + jp.paths.worked + jp.paths.knows + jp.paths.two + jp.paths.none === jp.listed.total, jp.paths);
  check("the map: Alone is within With your pod, and 3 or more counts companies with 3 or more of you", jp.map.alone.companies <= jp.map.together.companies && jp.map.three === (await P.podView(JO, POD, { show: 10_000 })).targets.filter((x) => x.ties.length >= 3).length, jp.map);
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
  await P.podAct(JO, { op: "share", pod: POD, on: true, names: true });
  check("and come back when he says yes again", json(await P.reachView(PRO, POD, "", "")).includes("Dana Whitfield"));
  await P.podAct(PRO, { op: "share", pod: POD, on: false });
  check("Pat says no: Jordan's own agreement still decides what Pat reads", json(await P.reachView(PRO, POD, "", "")).includes("Dana Whitfield"));
  await P.podAct(PRO, { op: "share", pod: POD, on: true, names: true });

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
  await P.podAct(JO, { op: "move", pod: POD, card: card!.id, column: "sent" });
  check("one shared board: Jordan moves it, Nell sees it in Sent", (await P.podView(NELL, POD)).board.cards.find((c) => c.id === card!.id)?.column === "sent");
  await P.podAct(JO, { op: "plan", pod: POD, company: pub(LARK) });
  await P.podAct(JO, { op: "step", pod: POD, company: pub(LARK), text: "Rita introduces Jordan to the CEO", owner: pub("mem_rita") });
  await P.podAct(JO, { op: "step", pod: POD, company: pub(LARK), text: "Send the joint proposal", owner: pub("mem_jo") });
  const stepId = (await P.podView(JO, POD)).plans[0].steps[0].id;
  await P.podAct(RITA, { op: "stepStatus", pod: POD, company: pub(LARK), step: stepId, status: "done" });
  const plan = (await P.podView(RITA, POD)).plans[0];
  check("a plan: the best way in, numbered steps with an owner and a status", plan.best === "You work there now" && plan.steps.length === 2 && plan.steps[0].n === 1 && plan.steps[0].status === "done" && plan.done === 1 && plan.steps[1].ownerName === "Jordan", plan);
  // Opening a plan again (the map's Plan button tapped twice, a retry, a plan link) reuses the one plan: no second record, no empty one, steps kept.
  const planState = () => T.mutate((s) => {
    const p = s.pods!.list.find((x) => x.id === POD)!;
    return { n: Object.keys(p.plans).length, version: p.version };
  });
  const planBefore = await planState();
  await Promise.all([P.podAct(JO, { op: "plan", pod: POD, company: pub(LARK) }), P.podAct(RITA, { op: "plan", pod: POD, company: pub(LARK) })]);
  await P.podAct(JO, { op: "plan", pod: POD, company: pub(LARK) });
  const planAfter = await planState();
  const again = (await P.podView(JO, POD)).plans.filter((x) => x.company.id === pub(LARK));
  check("opening a plan again reuses it: one plan for the company, its steps kept, nothing changed", planAfter.n === planBefore.n && planAfter.version === planBefore.version && again.length === 1 && again[0].steps.length === 2, { planBefore, planAfter, again });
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
  {
    // Jordan blocked Pat: an intro ask opens no conversation with Jordan, in the words any closed conversation gets.
    await T.mutate((s) => void (s.blocks = { mem_jo: ["mem_pro"] }));
    const n = ((await t.loadState()).conversations ?? []).length;
    const no = await P.podAct(PRO, { op: "ask", pod: POD, mate: pub("mem_jo"), key: danaKey, company: pub(NORTH) }).then(() => "", (e: Error) => e.message);
    const st = await t.loadState();
    check("someone a pod-mate blocked can't ask them for an intro: neutral words, nothing kept", no === "They're not taking intros right now." && (st.conversations ?? []).length === n && !st.pods!.list.find((p) => p.id === POD)!.asks.some((x) => x.to === "mem_jo" && x.by === "mem_pro"), no);
    await T.mutate((s) => void (s.blocks = {}));
  }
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

  /* ---------- 11. The Dec 15 field test's defects ---------- */
  console.log("\n11. Field-test fixes");
  const L = await import("../app/post/pods/live.ts");
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  // 1. Only the newest search's answer shows.
  {
    const states: import("../app/post/pods/live.ts").Loaded<string, string>[] = [];
    const s1 = L.latestOnly((q: string) => new Promise<string>((res) => setTimeout(() => res(`rows for ${q}`), q === "cfo" ? 60 : 5)), (s) => states.push(s));
    void s1.run("cfo");
    void s1.run("nobody");
    await tick(120);
    const last = states[states.length - 1];
    check("1. a slow old search never replaces a newer one: only the latest request's answer shows", last.status === "ok" && last.data === "rows for nobody" && !states.some((s) => s.status === "ok" && s.data === "rows for cfo"), states);
    // 2. A failure is a failure.
    const st2: import("../app/post/pods/live.ts").Loaded<string[], string>[] = [];
    let fail = true;
    const s2 = L.latestOnly((_q: string) => (fail ? Promise.reject(new Error("503")) : Promise.resolve(["x"])), (s) => st2.push(s), L.FAILED_SEARCH);
    await s2.run("cfo");
    const f = st2[st2.length - 1];
    check("2. a failed search says it failed and keeps what was asked: never an empty result", f.status === "failed" && f.asked === "cfo" && f.error === "That search didn't go through." && !st2.some((s) => s.status === "ok"), st2);
    fail = false;
    await s2.run(f.status === "failed" ? f.asked : "");
    check("2. Try again asks the same search again", st2[st2.length - 1].status === "ok");
    const more = PodMoreSrc();
    check("2. Our reach draws the failure with Try again, and no pods read turns a failure into an empty list", /res\.status === "failed" \? <Failed text=\{res\.error\} onRetry/.test(more) && !/\.then\(set\w+, \(\) => set\w+\(/.test(pagesSrc()) && !/companies: \[\], showing/.test(more) && /Try again/.test(pagesSrc()));
    check("2. the empty line only shows for an answer that came back empty", /data && !data\.companies\.length/.test(more) && /const data = res\.status === "ok" \? res\.data : null/.test(more));
  }
  // 3. Totals come from the full set.
  const big = await P.podView(PRO, POD);
  const full = await P.podView(PRO, POD, { show: 10_000 });
  const joPub = pub("mem_jo");
  const joFull = full.targets.filter((x) => x.ties.some((y) => y.mate === joPub)).length;
  check("3. more than 60 targets have a path, and 60 are listed", big.withPath > 60 && big.targets.length === 60 && big.listed.shown === 60 && big.listed.total === full.targets.length && full.targets.length > 60, { withPath: big.withPath, listed: big.listed });
  check("3. the map's totals are the full set's: every company with a path, each pod-mate's reach across all of them", big.map.together.companies === big.withPath && big.map.byMate.find((m) => m.mate === joPub)?.companies === joFull && joFull > big.targets.filter((x) => x.ties.some((y) => y.mate === joPub)).length, { byMate: big.map.byMate, joFull });
  check("3. the paths panel counts every target, not the listed page", big.paths.inside + big.paths.worked + big.paths.knows + big.paths.two + big.paths.none === big.listed.total, big.paths);
  check("3. Show more lists the rest, and the totals stay the same", (await P.podView(PRO, POD, { show: 120 })).targets.length === Math.min(120, full.targets.length) && json(full.map) === json(big.map));
  const far = full.targets[full.targets.length - 8];
  check("3. a company past the listed page still opens (Who's closest by its address)", !big.targets.some((x) => x.id === far.id) && (await P.podView(PRO, POD, { co: far.id })).targets.some((x) => x.id === far.id));
  const mapSrc = readFileSync("app/post/pods/PodsPage.tsx", "utf8");
  check("3. the map reads the server's totals and says what it shows", /pod\.map\.byMate/.test(mapSrc) && /of \$\{pod\.withPath/.test(mapSrc) && !/withPath\.filter\(\(t\) => t\.ties\.some/.test(mapSrc) && /Showing \$\{l\.shown/.test(mapSrc));
  const reachCut = await P.reachView(PRO, POD, "", "");
  check("3. Our reach says how many matched when the list is cut", reachCut.total.people > reachCut.shown.people && reachCut.shown.people === 50, { total: reachCut.total, shown: reachCut.shown });
  // 12. What the pod adds.
  check("12. the pod adds: its reach minus the member's own, from real counts", big.map.adds === big.map.together.companies - big.map.alone.companies && big.map.adds > 0, big.map);
  const adds = await P.podView(PRO, POD, { only: "adds", show: 10_000 });
  check("12. and it opens that exact list: every company the pod reaches that the member doesn't alone", adds.listed.only === "adds" && adds.listed.total === big.map.adds && adds.targets.length === big.map.adds && adds.targets.every((x) => !x.ties.some((y) => y.mate === pub("mem_pro"))));
  const joBig = await P.podView(JO, POD);
  check("12. nothing to add reads 0 (the line hides)", joBig.map.adds === joBig.map.together.companies - joBig.map.alone.companies && /pod\.map\.adds <= 0\) return null/.test(readFileSync("app/post/pods/parts.tsx", "utf8")));
  // 13. Joins in one line.
  const joins = big.forYou.filter((f) => /joined the pod/.test(f.text));
  check("13. several joins read as one line", joins.length === 1 && /^\w+, \w+ and \d+ others joined the pod$/.test(joins[0].text), big.forYou);
  check("13. the line for one, two and many", C.joinedLine(["Rita"]) === "Rita joined the pod" && C.joinedLine(["Rita", "Nell"]) === "Rita and Nell joined the pod" && C.joinedLine(["Rita", "Nell", "Bo"]) === "Rita, Nell and 1 other joined the pod" && C.joinedLine(["Rita", "Nell", "Bo", "Sam"]) === "Rita, Nell and 2 others joined the pod" && C.joinedLine([]) === "");
  // 7. The same need twice is one card.
  const before7 = (await P.podView(JO, POD)).board.cards.filter((c) => c.fromInside).length;
  const again7 = await P.podAct(RITA, { op: "need", pod: POD, company: pub(LARK), fns: ["Finance"], note: "Board meeting in March" });
  const after7 = await P.podView(JO, POD);
  check("7. the same member, function and company again: the card that is there, no second one, no second referral", after7.board.cards.filter((c) => c.fromInside).length === before7 && /already/.test(again7.message) && after7.members.find((m) => m.id === pub("mem_rita"))!.give.passed === 1, { again7, n: after7.board.cards.filter((c) => c.fromInside).length });
  await P.podAct(RITA, { op: "need", pod: POD, company: pub(LARK), fns: ["Finance", "Sales"] });
  const two7 = (await P.podView(JO, POD)).board.cards.filter((c) => c.fromInside);
  check("7. a different function at the same company is its own card, for that function only", two7.length === before7 + 1 && two7.some((c) => c.fns.join() === "Sales"), two7.map((c) => c.fns));
  // 14. The board's stages are the pipeline's.
  const PL = await import("../lib/pipeline.ts");
  check("14. the board's columns: Suggested, then the pipeline's own line in its own words", C.BOARD_COLUMNS.map((c) => c.key).join() === ["suggested", ...PL.LINE].join() && C.BOARD_COLUMNS.slice(1).every((c) => c.label === PL.STAGE_WORDS[c.key as import("../lib/pipeline.ts").Stage]) && C.BOARD_COLUMNS.map((c) => c.label).join() === "Suggested,Target,Sent,Replied,Meeting,Proposal,Won");
  check("14. the labels are imported, never copied", !/"(Target|Sent|Replied|Meeting|Proposal|Won|Lost|Not now|Targets|Active)"/.test(readFileSync("lib/pods/core.ts", "utf8") + readFileSync("app/post/pods/PodMore.tsx", "utf8")));
  const old = { board: { cards: [{ column: "suggested" }, { column: "targets" }, { column: "active" }, { column: "in" }, { column: "meeting" }] } };
  check("14. old stages map on read: Suggested stays, Targets is Target, Active is Sent, In is Won", old.board.cards.map((c) => C.columnOf(c)).join() === "suggested,reach,sent,won,meeting");
  check("14. and are rewritten in place with nothing lost", C.migrateBoard(old) === 3 && old.board.cards.map((c) => c.column).join() === "suggested,reach,sent,won,meeting" && C.migrateBoard(old) === 0);
  const cardId = after7.board.cards.find((c) => c.fromInside && c.fns.join() === "Finance")!.id;
  const rawCards = async () => (await t.loadState()).pods!.list.find((p) => p.id === POD)!.board.cards;
  await T.mutate((s) => {
    const cs = s.pods!.list.find((p) => p.id === POD)!.board.cards as { id: string; column: string }[];
    cs.find((c) => c.id === cardId)!.column = "active";
  });
  P.podCacheReset();
  const nOld = (await rawCards()).length;
  check("14. a stored card in Active shows in Sent before anything is rewritten", (await P.podView(NELL, POD)).board.cards.find((c) => c.id === cardId)?.column === "sent" && ((await rawCards()).find((c) => c.id === cardId)!.column as string) === "active");
  await P.podAct(NELL, { op: "help", pod: POD, card: cardId, on: true });
  check("14. the next change to the pod rewrites it, every card kept", (await rawCards()).find((c) => c.id === cardId)!.column === "sent" && (await rawCards()).length === nOld);
  // The owner's own pipeline is shown in the same words and never changed by the board.
  await T.mutate((s) => {
    (s.pipeline ??= {}).mem_nell = { entries: [{ id: "pe_qa", companyId: LARK, stage: "proposal", updatedAt: ago(1) } as never], intros: [] };
  });
  await P.podAct(JO, { op: "move", pod: POD, card: cardId, column: "meeting", from: "sent" });
  const nellCard = (await P.podView(NELL, POD)).board.cards.find((c) => c.id === cardId)!;
  check("14. the card's owner sees their own pipeline's stage in the same words; moving the card never changes their pipeline", nellCard.column === "meeting" && nellCard.own === "Proposal" && (await t.loadState()).pipeline!.mem_nell.entries[0].stage === "proposal" && (await P.podView(JO, POD)).board.cards.find((c) => c.id === cardId)!.own === null, nellCard);
  // 4. A card that changed under the member.
  const stale = await P.podAct(NELL, { op: "move", pod: POD, card: cardId, column: "won", from: "sent" });
  check("4. a move from a stage the card already left is not applied: the member is told who moved it and gets the pod as it stands", stale.stale === true && /Jordan moved this card to Meeting first\. Nothing changed\./.test(stale.message) && stale.fresh?.board.cards.find((c) => c.id === cardId)?.column === "meeting" && (await P.podView(JO, POD)).board.cards.find((c) => c.id === cardId)?.column === "meeting", stale.message);
  const okMove = await P.podAct(NELL, { op: "move", pod: POD, card: cardId, column: "proposal", from: "meeting" });
  check("4. from the stage it is in, the move goes through", !okMove.stale && okMove.message === "Moved to Proposal." && (await P.podView(JO, POD)).board.cards.find((c) => c.id === cardId)?.column === "proposal");
  const stampA = (await P.podView(NELL, POD)).stamp;
  const pollSame = await P.podPoll(NELL, POD, stampA);
  await P.podAct(JO, { op: "move", pod: POD, card: cardId, column: "sent", from: "proposal" });
  const pollNew = await P.podPoll(NELL, POD, stampA);
  check("4. the gentle poll: nothing while nothing changed, the fresh pod once a pod-mate moves a card", "same" in pollSame && "pod" in pollNew && pollNew.pod.board.cards.find((c) => c.id === cardId)?.column === "sent" && pollNew.pod.stamp !== stampA);
  {
    const calls: string[] = [];
    const hs: Record<string, () => void> = {};
    let tickFn: () => void = () => undefined;
    let cleared = false;
    const doc = { visibilityState: "visible", addEventListener: (k: string, f: () => void) => void (hs[`doc:${k}`] = f), removeEventListener: (k: string) => void delete hs[`doc:${k}`] };
    const stop = L.keepFresh(() => calls.push("full"), () => calls.push("poll"), { win: { addEventListener: (k, f) => void (hs[`win:${k}`] = f), removeEventListener: (k) => void delete hs[`win:${k}`] }, doc, setInterval: (f, ms) => ((tickFn = f), calls.push(`every ${ms}`), 1), clearInterval: () => void (cleared = true) });
    hs["win:focus"]();
    tickFn();
    doc.visibilityState = "hidden";
    tickFn();
    hs["doc:visibilitychange"]();
    doc.visibilityState = "visible";
    hs["doc:visibilitychange"]();
    const got = calls.join();
    stop();
    check("4. an open pod stays fresh: on focus, when the tab shows again, and a poll every 25 seconds that waits while the tab is hidden", got === "every 25000,full,poll,full" && cleared && !Object.keys(hs).length && L.POLL_MS >= 20_000 && L.POLL_MS <= 30_000, got);
    check("4. the page wires it up while a pod is open, and sends the stage the card was in", /keepFresh\(\(\) => void load\(false\), \(\) => void load\(true\)/.test(mapSrc) && /op: "move", pod: pod\.id, card: c\.id, column: to, from: c\.column/.test(PodMoreSrc()));
  }
  // 8. The board clears.
  const liveNow = (await P.podView(JO, POD)).board.live;
  await T.mutate((s) => {
    const p = s.pods!.list.find((x) => x.id === POD)!;
    for (let i = 0; p.board.cards.filter((c) => !c.archived).length < C.CARDS_MAX; i++) p.board.cards.push({ id: `bc_fill${i}`, companyId: `c_fill${i}`, column: "reach", by: "mem_jo", at: ago(1), for: [], helping: [] });
    p.version++;
  });
  const fullBoard = await P.podView(JO, POD);
  const addMore = () => P.podAct(JO, { op: "card", pod: POD, company: pub(HALCYON) });
  check("8. at 200 live cards adding is blocked, and the message names the action that frees room", fullBoard.board.live === 200 && liveNow < 200 && (await throwsWith(addMore(), /up to 200 cards\. Archive a card to make room\./)));
  await P.podAct(JO, { op: "hideCard", pod: POD, card: "bc_fill0", on: true });
  check("8. hiding a card is the member's own view: it frees nothing", await throwsWith(addMore(), /Archive a card/));
  const arch = await P.podAct(JO, { op: "archive", pod: POD, card: "bc_fill0", on: true, from: "reach" });
  const afterArch = await P.podView(NELL, POD);
  check("8. Archive takes a card off the board and out of the count, for the whole pod", /Archived/.test(arch.message) && afterArch.board.live === 199 && !afterArch.board.cards.some((c) => c.id === "bc_fill0") && afterArch.board.archived.some((c) => c.id === "bc_fill0" && c.archived?.why === "Archived" && c.archived.by === "Jordan"));
  check("8. and that frees room to add", (await addMore()).message === "Added to the board." && (await P.podView(JO, POD)).board.live === 200);
  check("8. bringing one back needs room too, and says how to make it", await throwsWith(P.podAct(NELL, { op: "archive", pod: POD, card: "bc_fill0", on: false }), /Archive a card to make room/));
  const lost = await P.podAct(NELL, { op: "move", pod: POD, card: "bc_fill1", column: "lost", from: "reach" });
  const afterLost = await P.podView(JO, POD);
  check("14. Lost takes a card off the columns into Archived, with that reason", /Marked lost/.test(lost.message) && afterLost.board.live === 199 && afterLost.board.archived.find((c) => c.id === "bc_fill1")?.archived?.why === "Lost");
  await P.podAct(JO, { op: "move", pod: POD, card: "bc_fill2", column: "notnow", from: "reach" });
  check("14. Not now does too", (await P.podView(JO, POD)).board.archived.find((c) => c.id === "bc_fill2")?.archived?.why === "Not now");
  const back = await P.podAct(NELL, { op: "archive", pod: POD, card: "bc_fill1", on: false });
  check("8. any pod-mate brings an archived card back, to the stage it was in", back.message === "Back on the board, in Target." && (await P.podView(JO, POD)).board.cards.some((c) => c.id === "bc_fill1" && c.column === "reach"));
  const staleArch = await P.podAct(NELL, { op: "move", pod: POD, card: "bc_fill0", column: "sent", from: "reach" });
  check("4. acting on a card a pod-mate archived is not applied either", staleArch.stale === true && /Jordan archived this card first/.test(staleArch.message));
  await T.mutate((s) => {
    const p = s.pods!.list.find((x) => x.id === POD)!;
    p.board.cards = p.board.cards.filter((c) => !c.id.startsWith("bc_fill"));
    p.version++;
  });
  check("8. the board has Archive on each card and an Archived list to bring one back", />Archive</.test(PodMoreSrc()) && /Bring back/.test(PodMoreSrc()) && /pd-stagepick/.test(PodMoreSrc()));
  // 10. A pitch names a company only to the pod-mates who can see it.
  const nellTalk = await P.podView(NELL, POD);
  const pitchLine = nellTalk.talk.find((m) => /pod proposal/.test(m.text))?.text ?? "";
  check("10. Nell (the company is locked for her) reads the pitch with the company described: its industry and size, never its name", pitchLine === "I started a pod proposal for a SaaS company of 51 to 200 people: Rita as CMO, 10 hours a week; You as CFO, 8 hours a week. Please review." && !json(nellTalk).includes("Larkspur") && !pitchLine.includes("This company"), pitchLine);
  check("10. Rita, who works there, reads it named", (await P.podView(RITA, POD)).talk.some((m) => /pod proposal for Larkspur Learning: You as CMO/.test(m.text)));
  const nellThread = (await M.listConversations(NELL))?.conversations.find((c) => c.id === `pod_${POD}`);
  check("10. in Messages too", !json(nellThread).includes("Larkspur") && json(nellThread).includes("a SaaS company of 51 to 200 people"));
  await T.mutate((s) => {
    const p = s.pods!.list.find((x) => x.id === POD)!;
    const m = p.talk.messages.find((x) => x.pitch)!;
    delete m.pitch;
    m.text = "I started a pod proposal for Larkspur Learning: Rita as CMO, 10 hours a week. Please review.";
  });
  check("10. a notice stored the old way, with the name in it, is rebuilt for each reader as well", !json((await P.podView(NELL, POD)).talk).includes("Larkspur") && !json((await M.listConversations(NELL))?.conversations.find((c) => c.id === `pod_${POD}`)).includes("Larkspur"));
  // 9. Sharing says what is true for the setting in force.
  const off = C.shareCopy(false);
  const on = C.shareCopy(true);
  check("9. the count's words: no line says pod-mates see names, titles or who", [off.ask, off.line, off.sampleLead!, off.sampleRest!, off.yes, off.switchLabel, off.saidYes, off.reachNote].every((x) => !/\bnames?\b|\btitles?\b|see who you know|show them/i.test(x)) && /a number at each company/i.test(off.line), off);
  check("9. names on: joining says it in plain words beside its button", on.ask === "This pod will see names of people you know" && on.line === "Turn it off any time." && on.yes === "Join the pod" && on.no === "Join without sharing", on);
  check("9. the count question names Google before the tap, in one line", off.line === "Pod-mates see a number at each company, Google contacts included. They don't see who." && (pagesSrc().match(/<h2 className="pd-h2">\{say\.ask\}<\/h2>\s*<p className="pd-line(?: pd-need-line)?">\{say\.line\}<\/p>/g) ?? []).length === 2);
  check("9. the pages read the words for the setting, never fixed ones", !/Pod-mates see a name/.test(pagesSrc()) && !/Let your pod see who you know/.test(pagesSrc()) && !/both said yes/.test(pagesSrc()) && (pagesSrc().match(/shareCopy\(/g) ?? []).length >= 5);
  check("9. the join screen and the list know the setting", (await P.joinPreview(NELL, POD, (await P.podView(JO, POD)).link)).reach === true && (await P.podsList(NELL)).reach === true);
  const shOn = await P.shareView(JO);
  check("9. names on and sharing on: the preview is people from the sources left on", shOn.reach && shOn.sharing && shOn.preview.length > 0 && shOn.previewCounts.length === 0);
  await P.podAct(JO, { op: "source", source: "file", on: false });
  check("9. a source switched off leaves the preview", (await P.shareView(JO)).preview.length === 0);
  await P.podAct(JO, { op: "source", source: "file", on: true });
  delete process.env.RN_POD_REACH;
  const shOff = await P.shareView(JO);
  check("9. names off: the preview is counts at companies, no person", shOff.reach === false && shOff.preview.length === 0 && shOff.previewCounts.length > 0 && shOff.previewCounts.every((c) => c.n > 0) && !/Dana|Cora/.test(json({ p: shOff.preview, c: shOff.previewCounts })), shOff.previewCounts);
  check("9. names off: saying yes is confirmed as counts", (await P.podAct(JO, { op: "share", pod: POD, on: true })).message === "Your pod sees how many people you know at each company, but not who." && (await P.joinPreview(NELL, POD, (await P.podView(JO, POD)).link)).reach === false);
  const mvOff = await P.mateView(PRO, POD, pub("mem_jo"));
  check("9. names off: a pod-mate's network is a count a company, with no title and nothing to ask with", mvOff.rows.filter((r) => r.tie.kind === "person").every((r) => /^\d+ (person|people)$/.test(r.tie.title) && r.key === null) && !/CEO|CFO|Dana|Engineer/.test(json(mvOff)), mvOff.rows.slice(0, 3));
  const jPods = (await P.podsList(JO)).pods.map((p) => p.id);
  for (const id of jPods) await P.podAct(JO, { op: "share", pod: id, on: false });
  const shNone = await P.shareView(JO);
  process.env.RN_POD_REACH = "1";
  const shNoneOn = await P.shareView(JO);
  check("9. sharing off for every pod: the preview shows nobody, with names off and with names on", !shNone.sharing && shNone.preview.length + shNone.previewCounts.length === 0 && !shNoneOn.sharing && shNoneOn.preview.length + shNoneOn.previewCounts.length === 0 && C.PREVIEW_OFF === "Nothing. Your pod sharing is off.");
  check("9. saying no is confirmed truthfully", (await P.podAct(JO, { op: "share", pod: POD, on: false })).message === "This pod sees nobody you know.");
  await P.podAct(JO, { op: "share", pod: POD, on: true, names: true });
  // 11. The map's plan names its company.
  check("11. the map plans the company the member picked, named on the card: nothing by position", !/Turn this into a plan/.test(mapSrc) && /Plan your way into/.test(mapSrc) && /Pick a company to plan/.test(mapSrc) && /disabled=\{!picked\}/.test(mapSrc) && /Opening the plan/.test(mapSrc) && /The plan didn't open\./.test(mapSrc) && !/company: top\.id/.test(mapSrc));
  // 5. The open pod, tab and screen ride in the address.
  const screens: import("../app/post/pods/parts.tsx").Screen[] = [{ k: "list" }, { k: "start" }, { k: "share" }, { k: "join", id: "pod_a", link: "k1" }, { k: "pod", id: "pod_a", tab: "overview" }, { k: "pod", id: "pod_a", tab: "companies" }, { k: "pod", id: "pod_a", tab: "companies", only: "adds" }, { k: "pod", id: "pod_a", tab: "companies", view: "reach" }, { k: "pod", id: "pod_a", tab: "board" }, { k: "pod", id: "pod_a", tab: "talk" }, { k: "settings", id: "pod_a" }, { k: "home" }, { k: "closest", id: "pod_a", co: "co_1" }, { k: "map", id: "pod_a" }, { k: "plan", id: "pod_a", co: "co_1" }, { k: "pitch", id: "pod_a", co: "co_1" }, { k: "pitch", id: "pod_a", co: null }, { k: "give", id: "pod_a" }, { k: "invite", id: "pod_a" }, { k: "mate", id: "pod_a", mate: "m_1" }];
  const trip = screens.filter((s) => json(L.screenFromQuery(new URLSearchParams(L.searchFor("?p=pods&cols=a,b", s)))) !== json(s));
  check("5. every screen written to the address reads back as the same pod, tab and screen", trip.length === 0, trip);
  check("5. the address is the app's own ?p=pods (no hash), other keys kept, a left screen's keys cleared", L.searchFor("?p=today&pod=old&pv=map&co=x&v=hiring", { k: "pod", id: "pod_a", tab: "board" }) === "?p=pods&pod=pod_a&pv=board&v=hiring" && L.searchFor("?p=pods&pod=a&pv=map", { k: "list" }) === "?p=pods&pv=all" && L.searchFor("?p=pods&pod=a&pv=map", { k: "home" }) === "?p=pods");
  const shell = readFileSync("app/post/TradingPost.tsx", "utf8");
  check("5. the shell keeps Pods' keys while the page is Pods, and the page writes and reads them", /x\.p === "pods"[\s\S]{0,200}for \(const k of POD_KEYS\) if \(cur\.get\(k\)\) q\.set\(k, cur\.get\(k\)!\)/.test(shell) && /writeScreen\(s, how\)/.test(mapSrc) && /screenFromQuery\(q\)/.test(mapSrc) && /new URLSearchParams\(window\.location\.search\)/.test(mapSrc));
  // 6. Every screen opens at its top.
  {
    const frame = { scrollTop: 900, parentElement: null as null };
    const page = { scrollTop: 0, parentElement: { scrollTop: 40, parentElement: frame } };
    let win = "";
    L.toTop(page, { scrollTo: (x, y) => void (win = `${x},${y}`) });
    check("6. a new screen puts the window and every scrolling box around the page at the top", frame.scrollTop === 0 && page.parentElement.scrollTop === 0 && win === "0,0");
    check("6. the page does it after the new screen is drawn", /useLayoutEffect\(\(\) => \{[\s\S]{0,120}toTop\(rootRef\.current, window\)/.test(mapSrc));
  }

  /* ---------- 12. phase two: the home, a shared deal, a private rate ---------- */
  console.log("\n12. The pod's home, a deal shared with the pod, a private rate");
  // 17. A member's rate on a pitch is theirs alone.
  const pitchId = (await P.podView(RITA, POD)).talk.find((m) => m.pitch)!.pitch!.id;
  const rateSet = await P.podAct(RITA, { op: "rate", pod: POD, pitch: pitchId, amount: 7313, unit: "day" });
  const ritaPitch = (await P.podView(RITA, POD)).talk.find((m) => m.pitch)!.pitch!;
  check("17. a member adds their own rate to their own role in a pitch, and reads it back", rateSet.message === "Only you see your rate." && ritaPitch.rate?.amount === 7313 && ritaPitch.rate.unit === "day" && ritaPitch.role?.seat === "CMO" && C.rateSay(ritaPitch.rate) === "$7,313 a day", ritaPitch);
  const stored = (await t.loadState()).pods!.list.find((p) => p.id === POD)!.pitches.find((p) => p.id === pitchId)!;
  check("17. the rate is stored against that member alone", json(stored.rates) === json({ mem_rita: { amount: 7313, unit: "day" } }));
  // Everything /api/pods answers another member with, and their Messages, through the route itself.
  const { NextRequest } = await import("next/server");
  const route = await import("../app/api/pods/route.ts");
  const api = async (token: string, qs: string) => {
    const res = await route.GET(new NextRequest(`http://localhost/api/pods${qs}`, { headers: { cookie: `rn_table=${token}` } }), {} as never);
    return `${res.status} ${await res.text()}`;
  };
  const post = async (token: string, body: unknown) => {
    const res = await route.POST(new NextRequest("http://localhost/api/pods", { method: "POST", headers: { cookie: `rn_table=${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }), {} as never);
    return `${res.status} ${await res.text()}`;
  };
  const everything = async (token: string) => {
    const out: string[] = [];
    for (const qs of ["", `?pod=${POD}`, `?pod=${POD}&show=500`, `?pod=${POD}&only=adds`, `?pod=${POD}&since=x`, `?reach=${POD}&q=`, `?reach=${POD}&q=lark`, `?reach=${POD}&role=cmo`, `?pod=${POD}&mate=${pub("mem_rita")}`, "?share=1", `?pod=${POD}&find=rita`]) out.push(await api(token, qs));
    out.push(await post(token, { op: "read", pod: POD }));
    out.push(await post(token, { op: "talk", pod: POD, text: "Rate check" }));
    out.push(json(await M.listConversations(token)));
    return out.join("\n");
  };
  const leaks = (text: string) => /7313|7,313|"rates"/.test(text) || [...text.matchAll(/"rate":(\{[^}]*\}|null)/g)].some((m) => m[1] !== "null");
  const ritaAll = await everything(RITA);
  check("17. through the route, the member's own answers carry their rate (so the check below can see one)", /^200 /.test(ritaAll) && /"rate":\{"amount":7313,"unit":"day"\}/.test(ritaAll));
  for (const [who, tok] of [["the pitch's author", JO], ["a pod-mate on the same pitch", NELL], ["a pod-mate off the pitch", SAM], ["a Free pod-mate", BO], ["a Pro pod-mate", PRO]] as const) {
    const all = await everything(tok);
    check(`17. ${who} never gets that rate: not in any /api/pods answer, the pod thread or Messages`, /^200 /.test(all) && all.length > 2000 && !leaks(all), all.match(/.{0,60}7313.{0,60}/)?.[0]);
  }
  check("17. a pod-mate off the pitch has no role to put a rate on", /400 .*isn't yours/.test(await post(SAM, { op: "rate", pod: POD, pitch: pitchId, amount: 100, unit: "hour" })) && !(await P.podView(SAM, POD)).talk.some((m) => m.pitch));
  await P.podAct(NELL, { op: "rate", pod: POD, pitch: pitchId, amount: 9461, unit: "hour" });
  const nellAll = await everything(NELL);
  const ritaAgain = await everything(RITA);
  check("17. two members on one pitch each see their own rate only, and no sum of them", /"amount":9461/.test(nellAll) && !/7313/.test(nellAll) && /"amount":7313/.test(ritaAgain) && !/9461/.test(ritaAgain) && !/16774|16,774/.test(nellAll + ritaAgain));
  check("17. a rate is a number of dollars, at most the limit", (await throwsWith(P.podAct(NELL, { op: "rate", pod: POD, pitch: pitchId, amount: "lots" }), /number of dollars/)) && (await throwsWith(P.podAct(NELL, { op: "rate", pod: POD, pitch: pitchId, amount: C.RATE_MAX + 1 }), /number of dollars/)));
  check("17. a member takes their rate off again", (await P.podAct(NELL, { op: "rate", pod: POD, pitch: pitchId, amount: null })).message === "Your rate is off this pitch." && (await P.podView(NELL, POD)).talk.find((m) => m.pitch)!.pitch!.rate === null);
  {
    const lone = C.newPod("pod_r", "R", "mem_a", null, "k", ago(1));
    lone.members.push({ id: "mem_b", at: ago(1), share: true });
    lone.pitches.push({ id: "pt_1", companyId: "c_1", by: "mem_a", at: ago(1), team: [{ id: "mem_b", seat: "CFO", hours: 5 }], rates: { mem_a: { amount: 1, unit: "hour" }, mem_b: { amount: 2, unit: "hour" } } } as never);
    C.leavePod(lone, "mem_b", ago(0));
    check("17. a member who leaves takes their rate with them", json(lone.pitches[0].rates) === json({ mem_a: { amount: 1, unit: "hour" } }));
  }
  const more2Src = PodMoreSrc();
  check("17. the rate box sits under the pitch notice, says who sees it, and adds nothing up", /function PitchMine\(/.test(more2Src) && /\{ONLY_YOU_RATE\}/.test(more2Src) && C.ONLY_YOU_RATE === "Only you see your rate" && /Save my rate/.test(more2Src) && !/total|combined|sum\(/i.test(more2Src.slice(more2Src.indexOf("function PitchMine("), more2Src.indexOf("/* ---------- an account plan")))); 

  // 16. Share a deal with the pod.
  const boardCos = () => t.loadState().then((s) => s.pods!.list.find((p) => p.id === POD)!.board.cards.filter((c) => !c.archived).map((c) => c.companyId));
  const before16 = await boardCos();
  const dupe = await P.podAct(NELL, { op: "shareDeal", pod: POD, company: pub(LARK) });
  check("16. a deal whose company is on the board already is not added twice, and the answer says where it is", /^On .+'s board already, in (Sent|Meeting)\.$/.test(dupe.message) && json(await boardCos()) === json(before16), dupe.message);
  await T.mutate((s) => {
    (s.pipeline ??= {}).mem_sam = { entries: [{ id: "pe_s1", companyId: NORTH, stage: "meeting", updatedAt: ago(1) }, { id: "pe_s2", companyId: OSPREY, stage: "lost", updatedAt: ago(1) }, { id: "pe_s3", companyId: HALCYON, stage: "quiet", updatedAt: ago(1) }] as never, intros: [] };
    const p = s.pods!.list.find((x) => x.id === POD)!;
    p.board.cards = p.board.cards.filter((c) => c.companyId !== NORTH && c.companyId !== HALCYON);
    p.board.cards.push({ id: "bc_quiet", companyId: HALCYON, column: "reach", by: "mem_jo", at: ago(2), for: [], helping: [], archived: { by: "mem_jo", at: ago(1) } });
  });
  const n16 = (await boardCos()).length;
  const sharedDeal = await P.podAct(SAM, { op: "shareDeal", pod: POD, company: pub(NORTH) });
  const northCard = (await t.loadState()).pods!.list.find((p) => p.id === POD)!.board.cards.find((c) => c.companyId === NORTH && !c.archived)!;
  const samCard = (await P.podView(SAM, POD)).board.cards.find((c) => c.id === northCard.id);
  check("16. Share with pod puts the deal's company on the pod's board at the deal's stage, the member as owner", / can see it on the board, in Meeting\.$/.test(sharedDeal.message) && northCard.by === "mem_sam" && json(northCard.for) === json(["mem_sam"]) && samCard?.column === "meeting" && samCard.mine && (await boardCos()).length === n16 + 1, samCard);
  check("16. sharing it again adds nothing", /board already, in Meeting/.test((await P.podAct(SAM, { op: "shareDeal", pod: POD, company: pub(NORTH) })).message) && (await boardCos()).filter((c) => c === NORTH).length === 1);
  const boCard = (await P.podView(BO, POD)).board.cards.find((c) => c.id === samCard!.id)!;
  check("16. a pod-mate the company is locked for sees the shared deal described, never named", boCard.company.locked && boCard.company.name === "SaaS company of 51 to 200 people" && !/Northwind/.test(await api(BO, `?pod=${POD}`)) && !/Northwind/.test(json(await M.listConversations(BO))), boCard);
  check("16. a deal that went quiet is shared as Sent, and its archived card comes back instead of a second one", / can see it on the board, in Sent\./.test((await P.podAct(SAM, { op: "shareDeal", pod: POD, company: pub(HALCYON) })).message) && (await boardCos()).filter((c) => c === HALCYON).length === 1 && (await P.podView(SAM, POD)).board.cards.find((c) => c.id === "bc_quiet")?.column === "sent");
  check("16. only a deal in the member's own pipeline, and only an open one", (await throwsWith(P.podAct(SAM, { op: "shareDeal", pod: POD, company: pub(CEDAR) }), /isn't in your pipeline/)) && (await throwsWith(P.podAct(SAM, { op: "shareDeal", pod: POD, company: pub(OSPREY) }), /deal is closed/)) && (await throwsWith(P.podAct(BO, { op: "shareDeal", pod: POD, company: pub(NORTH) }), /isn't in your pipeline/)));
  check("16. sharing never changes the member's own pipeline", json((await t.loadState()).pipeline!.mem_sam.entries.map((e) => e.stage)) === json(["meeting", "lost", "quiet"]));
  const drawer = readFileSync("app/post/pipeline/DealDrawer.tsx", "utf8");
  const shareSrc = readFileSync("app/post/pods/SharePod.tsx", "utf8");
  check("16. the deal carries one Share with pod button, for members with Pods, and nothing is shared without that tap", (drawer.match(/<SharePodButton/g) ?? []).length === 1 && /c\.me\.pods && LINE\.includes\(r\.stage\) && <SharePodButton/.test(drawer) && />\s*Share with pod\s*</.test(shareSrc) && (shareSrc.match(/op: "shareDeal"/g) ?? []).length === 1 && /onClick=\{\(\) => void (tap\(\)|share\(p\.id\))\}/.test(shareSrc) && !/useEffect/.test(shareSrc));
  check("16. in several pods the member picks which", /l\.pods\.length === 1\) return await share\(l\.pods\[0\]\.id\)/.test(shareSrc) && /Pick the pod/.test(shareSrc));

  // 15. The pod's home is built around the companies.
  const home = await P.podView(JO, POD);
  check("15. the home's top opportunities: up to 3 targets the pod can reach, strongest first, each with how many pod-mates have a way in", home.top.length > 0 && home.top.length <= 3 && json(home.top.map((x) => x.id)) === json(home.targets.slice(0, home.top.length).map((x) => x.id)) && home.top.every((x) => x.together >= 1 && !!x.label), home.top);
  const boHome = await P.podView(BO, POD);
  check("15. a locked company among them stays described", boHome.top.every((x) => !x.locked || !NAMES.includes(x.name)) && !NAMES.filter((n) => boHome.targets.some((x) => x.locked) && n === "Northwind Clinics").some((n) => json(boHome.top).includes(n)));
  const pg2Src = readFileSync("app/post/pods/PodsPage.tsx", "utf8");
  const fnSrc = (name: string) => pg2Src.slice(pg2Src.indexOf(`function ${name}(`), pg2Src.indexOf("\nfunction ", pg2Src.indexOf(`function ${name}(`) + 10));
  const ovSrc = fnSrc("Overview");
  const navSrc = readFileSync("app/post/pods/PodNav.tsx", "utf8");
  const at = (re: RegExp) => ovSrc.search(re);
  check("15. Overview's order: the headline, Needs you, what the pod unlocked, then What changed", at(/pd-ov-h1/) > 0 && at(/pd-ov-h1/) < at(/Needs you/) && at(/Needs you/) < at(/Pod unlocked/) && at(/Pod unlocked/) < at(/What changed/));
  check("15. no section tabs under the cards: the sections live in the rail and the pod bar", !/pd-tabs/.test(pg2Src) && !/pd-tabs/.test(more2Src) && /data-sec=/.test(navSrc) && /<PodBar /.test(pg2Src));
  check("15. opportunity cards only in Overview and Companies, never above Board or Talk", (pg2Src.match(/<TopTargets /g) ?? []).length === 1 && /<TopTargets /.test(fnSrc("Companies")) && !/<TopTargets |<Targets /.test(fnSrc("PodSection").replace(/<Companies [^>]*>/, "")));
  check("15. every admin control in Pod settings, reachable from the rail and the sheet", ["Invite, link and activity", "Rename", "What you share", "Leave the pod"].every((w) => fnSrc("Settings").includes(w)) && (navSrc.match(/Pod settings/g) ?? []).length >= 2 && /Back to Merlin/.test(navSrc) && /Invite a fractional/.test(navSrc));
  check("15. the members show with their function in the rail", /pr-mate-f/.test(navSrc) && /m\.fn/.test(navSrc));
  check("15. each opportunity: logo, name, who has a way in, one button of 2 to 4 words", /<Logo /.test(fnSrc("TopTargets")) && /wayInSay\(t\.ties, pod\.me\)/.test(fnSrc("TopTargets")) && [...fnSrc("TopTargets").matchAll(/>([A-Z][a-z ]+)<\/button>/g)].every((m) => m[1].split(" ").length >= 2 && m[1].split(" ").length <= 4));
  check("15. the opened count is said once on a screen: the headline says it, plain, never a multiplier", (pg2Src.match(/you couldn't reach alone/g) ?? []).length === 1 && !/you couldn't reach alone/.test(more2Src) && !/[0-9]x\b|×/.test(ovSrc));

  // 17. Overview's numbers: what another member opens, never the member's own; what's new in Companies and Talk.
  {
    const own = (v: Awaited<ReturnType<typeof P.podView>>) => {
      const me = v.members.find((m) => m.me)!.id;
      return { me, ids: v.targets.filter((t) => t.ties.some((y) => y.mate === me)).map((t) => t.id) };
    };
    for (const [who, tok] of [["JO", JO], ["BO", BO]] as const) {
      const v = await P.podView(tok, POD);
      const o = own(v);
      check(`17. ${who}: opened never holds the member's own companies`, !v.opened.some((t) => o.ids.includes(t.id)) && v.opened.every((t) => t.together > 0 && t.ties.every((y) => y.mate !== o.me)), { own: o.ids, opened: v.opened.map((t) => t.id) });
      check(`17. ${who}: the headline count is the pod's adds, and opened lists up to 6 of them`, v.opened.length <= 6 && v.opened.length <= v.map.adds);
    }
    const before = await P.podView(JO, POD);
    check("17. what the pod opened starts as new", before.companiesNew >= before.opened.length);
    await P.podSeen(JO, POD);
    const after = await P.podView(JO, POD);
    check("17. looking at Companies clears the new count, for that member only", after.companiesNew === 0 && ((await P.podView(BO, POD)).companiesNew > 0 || (await P.podView(BO, POD)).opened.length === 0));
    await P.podAct(JO, { op: "read", pod: POD });
    const t0 = (await P.podView(JO, POD)).talkNew;
    await P.podAct(BO, { op: "talk", pod: POD, text: "A note for the pod." });
    const t1 = (await P.podView(JO, POD)).talkNew;
    await P.podAct(JO, { op: "read", pod: POD });
    const t2 = (await P.podView(JO, POD)).talkNew;
    check("17. Talk counts what came in since the member last read, never their own", t0 === 0 && t1 === 1 && t2 === 0 && (await P.podView(BO, POD)).talkNew === 0, { t0, t1, t2 });
    const ch = (await P.podView(JO, POD)).changed;
    check("17. What changed: newest first, up to 8, each a plain line", ch.length > 0 && ch.length <= 8 && ch.every((x, i) => i === 0 || ch[i - 1].at >= x.at) && ch.every((x) => !/\u2014/.test(x.text) && x.text.length > 0));
    const list = await P.podsList(JO);
    // Double send, and unsend.
    const cnt = async (t: string) => (await P.podView(BO, POD)).talk.filter((m) => m.text === t && m.mine).length;
    await Promise.all([1, 2, 3, 4, 5, 6].map(() => P.podAct(BO, { op: "talk", pod: POD, text: "Dup check" })));
    check("17. the same words sent six times at once are stored once", (await cnt("Dup check")) === 1);
    await P.podAct(BO, { op: "talk", pod: POD, text: "Dup check" });
    check("17. and again a moment later: still once", (await cnt("Dup check")) === 1);
    await P.podAct(JO, { op: "talk", pod: POD, text: "Dup check" });
    check("17. a pod-mate saying the same words is their own message", (await P.podView(JO, POD)).talk.filter((m) => m.text === "Dup check").length === 2);
    const dupId = (await P.podView(BO, POD)).talk.find((m) => m.text === "Dup check" && m.mine)!.id;
    const joDup = (await P.podView(JO, POD)).talk.find((m) => m.text === "Dup check" && m.mine)!.id;
    const joNew0 = (await P.podView(JO, POD)).talkNew;
    const refused = await P.podAct(BO, { op: "unsend", pod: POD, id: joDup }).then(() => "ok", (e: Error) => e.message);
    check("17. a member cannot delete a pod-mate's message", /own messages/.test(refused) && (await P.podView(JO, POD)).talk.some((m) => m.id === joDup), refused);
    const pitchMsg = (await P.podView(JO, POD)).talk.find((m) => m.pitch && m.mine);
    if (pitchMsg) check("17. a pitch notice cannot be deleted", /pitch notice/.test(await P.podAct(JO, { op: "unsend", pod: POD, id: pitchMsg.id }).then(() => "ok", (e: Error) => e.message)));
    const outsider = await P.podAct(PRO, { op: "unsend", pod: POD, id: dupId }).then(() => "ok", (e: Error) => e.message);
    check("17. only the author deletes: a pod-mate's try leaves it", (await cnt("Dup check")) === 1 && outsider !== "x");
    await P.podAct(BO, { op: "unsend", pod: POD, id: dupId });
    check("17. the author deletes their own message, for everyone", (await cnt("Dup check")) === 0 && !(await P.podView(JO, POD)).talk.some((m) => m.id === dupId));
    check("17. deleting it again is harmless", (await P.podAct(BO, { op: "unsend", pod: POD, id: dupId })).message === "");
    check("17. unread counts stay right after a delete", (await P.podView(JO, POD)).talkNew <= joNew0);
    check("17. the switcher's list carries unread Talk and the last activity", list.pods.every((p) => typeof p.talkNew === "number" && typeof p.lastAt === "string" && p.lastAt.length > 0));
  }

  // 18. Where Pods lands, and what it remembers.
  {
    const pods = [{ id: "a", lastAt: "2026-12-01T00:00:00Z" }, { id: "b", lastAt: "2026-12-05T00:00:00Z" }];
    check("18. no pods: the list, to start one or accept an invite", L.landing([], L.emptyMemory()).k === "list");
    check("18. one pod: straight into it", json(L.landing([pods[0]], L.emptyMemory())) === json({ k: "pod", id: "a", tab: "overview" }));
    check("18. several: the most recently active", json(L.landing(pods, L.emptyMemory())) === json({ k: "pod", id: "b", tab: "overview" }));
    const m = L.remember(L.emptyMemory(), { k: "pod", id: "a", tab: "talk" }, "2026-12-09T00:00:00Z");
    check("18. Pods opens on the last pod, on its Overview", json(L.landing(pods, m)) === json({ k: "pod", id: "a", tab: "overview" }));
    const nav = await import("../app/post/ui3/navGroups.ts");
    check("18. on a phone, Pods is a tab of Community, two taps from the bar (Pipeline has its place in it: owner, Dec 22, 2026)", nav.PHONE_TABS.join() === "today,radar,companies,pipeline" && nav.PARENT.pods === "community" && nav.PHONE_MORE.some((g: { keys: readonly string[] }) => g.keys.includes("pods")));
  }

  // Pods is for working together: no pay for an intro, no split, no price for the pod.
  const podWords = [pg2Src, more2Src, shareSrc, readFileSync("app/post/pods/parts.tsx", "utf8"), readFileSync("app/post/pods/PodViz.tsx", "utf8"), readFileSync("lib/pods/core.ts", "utf8"), readFileSync("lib/pods/index.ts", "utf8")].join("\n").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  const money = podWords.match(/[^\n]{0,40}\b(referral fee|finder'?s? fee|commission|rev(enue)? ?share|revenue split|split the|payout|kickback|combined (price|rate)|total (price|rate)|Referrals? (passed|received))\b[^\n]{0,40}/i);
  check("no pod screen or message speaks of a fee for an intro, a split of the money, or one price for the pod", !money, money?.[0]);

  // Removing a member stops their contacts, and their access, at once.
  const linkBefore = (await P.podView(JO, POD)).link;
  check("the leader has a working link before the removal", linkBefore.length > 10);
  await P.podAct(JO, { op: "remove", pod: POD, member: pub("mem_pro") });
  check("removed: Pat sees nothing of the pod", await throwsWith(P.podView(PRO, POD), /isn't there/));
  check("removed: Pat's pod thread is gone from Messages", !(await M.listConversations(PRO))?.conversations.some((c) => c.id === `pod_${POD}`));

  /* ---------- 7b. a removed member stays out ---------- */
  console.log("\n7b. A removed member stays out: no old link, no old invite, 403 on every pod route");
  const EXPIRED_JO = /^This invite has expired\. Ask Jordan for a new one\.$/;
  check("removed then the old link: the Join screen says the invite has expired, naming the leader", await throwsWith(P.joinPreview(PRO, POD, linkBefore), EXPIRED_JO));
  check("removed then the old link: joining is refused", await throwsWith(P.podAct(PRO, { op: "join", pod: POD, link: linkBefore, share: true }), EXPIRED_JO));
  check("removed then the old invite (no link): refused", await throwsWith(P.podAct(PRO, { op: "join", pod: POD, share: true }), /link doesn't work/));
  check("removed: still out after every try", (await throwsWith(P.podView(PRO, POD), /isn't there/)) && !(await P.podsList(PRO)).pods.some((p) => p.id === POD) && !(await P.podsList(PRO)).invites.some((p) => p.id === POD));
  check("removed: Talk can't be written from Messages either", await throwsWith(M.performMessage(PRO, { type: "message.send", conversationId: `pod_${POD}`, text: "Still here?" } as never), /isn't there/));
  {
    const { NextRequest } = await import("next/server");
    const route = await import("../app/api/pods/route.ts");
    const hdr = (tok: string) => ({ "x-forwarded-for": "203.0.113.7", cookie: `rn_table=${tok}` });
    const gets = [`pod=${POD}`, `pod=${POD}&since=abc`, `pod=${POD}&show=120&only=adds`, `reach=${POD}&q=&role=`, `pod=${POD}&mate=${pub("mem_jo")}`, `pod=${POD}&find=jo`, `join=${POD}&link=${encodeURIComponent(linkBefore)}`];
    const ops: Record<string, unknown>[] = [
      { op: "talk", pod: POD, text: "hello" }, { op: "read", pod: POD }, { op: "share", pod: POD, on: true }, { op: "card", pod: POD, company: pub(NORTH) },
      { op: "plan", pod: POD, company: pub(LARK) }, { op: "step", pod: POD, company: pub(LARK), text: "x", owner: pub("mem_pro") }, { op: "pitch", pod: POD, company: pub(LARK), team: [] },
      { op: "rate", pod: POD, pitch: "x", amount: 100 }, { op: "move", pod: POD, card: "x", column: "sent" }, { op: "archive", pod: POD, card: "x", on: true }, { op: "help", pod: POD, card: "x", on: true },
      { op: "filter", pod: POD, filter: "mine" }, { op: "hideCard", pod: POD, card: "x", on: true }, { op: "need", pod: POD, company: pub(LARK), fns: ["Sales"] }, { op: "shareDeal", pod: POD, company: pub(NORTH) },
      { op: "ask", pod: POD, mate: pub("mem_jo"), key: "k", company: pub(NORTH) }, { op: "leave", pod: POD }, { op: "invite", pod: POD, member: pub("mem_x4") }, { op: "uninvite", pod: POD, member: pub("mem_x4") },
      { op: "remove", pod: POD, member: pub("mem_bo") }, { op: "rename", pod: POD, name: "Mine" }, { op: "newLink", pod: POD }, { op: "linkOff", pod: POD }, { op: "join", pod: POD, link: linkBefore, share: true },
    ];
    const bad: string[] = [];
    const leaks: string[] = [];
    for (const tok of [PRO, "tok-x4-0001"]) {
      for (const q of gets) {
        if (tok !== PRO && q.startsWith("join=")) continue;
        const r = await route.GET(new NextRequest(`https://post.example.com/api/pods?${q}`, { headers: hdr(tok) }));
        const body = await r.text();
        if (r.status !== 403) bad.push(`${tok} GET ${q} ${r.status}`);
        if (/Larkspur|Northwind|Dana|proposal|pitch/i.test(body)) leaks.push(`${tok} GET ${q}`);
      }
      for (const o of ops) {
        if (tok !== PRO && o.op === "join") continue;
        const r = await route.POST(new NextRequest("https://post.example.com/api/pods", { method: "POST", headers: { ...hdr(tok), "content-type": "application/json" }, body: JSON.stringify(o) }));
        const body = await r.text();
        if (r.status !== 403) bad.push(`${tok} POST ${o.op} ${r.status} ${body.slice(0, 80)}`);
        if (/Larkspur|Northwind|Dana|pitch/i.test(body)) leaks.push(`${tok} POST ${o.op}`);
      }
    }
    check(`removed (and never a member): 403 on every pod route, ${gets.length} reads and ${ops.length} changes`, bad.length === 0, bad);
    check("and no 403 carries talk, board, plans, proposals or network", leaks.length === 0, leaks);
    const still = await route.GET(new NextRequest(`https://post.example.com/api/pods?pod=${POD}`, { headers: hdr(JO) }));
    check("a member in the pod still reads it (200)", still.status === 200);
    const pl = (await P.podView(JO, POD)).talk.length;
    check("the 403s changed nothing: Talk is as it was", pl === (await P.podView(BO, POD)).talk.length);
  }

  /* ---------- 7c. links: expire, turned off, removal, a new invite ---------- */
  console.log("\n7c. Links expire and turn off; a removed member comes back only by a new invite");
  const DI = "tok-x3-0001";
  const ED = "tok-x4-0001";
  const ANN = "tok-x0-0001";
  const BEN = "tok-x1-0001";
  const LP = (await P.podAct(NELL, { op: "start", name: "Link pod" })).pod!;
  const l1v = await P.podView(NELL, LP);
  const L1 = l1v.link;
  check(`a new pod's link works for ${C.LINK_DAYS} days`, C.LINK_DAYS === 14 && !!L1 && !!l1v.linkUntil && Math.abs(Date.parse(l1v.linkUntil) - Date.now() - 14 * DAY) < 60_000, l1v.linkUntil);
  await P.podAct(DI, { op: "join", pod: LP, link: L1, share: true });
  await P.podAct(ED, { op: "join", pod: LP, link: L1, share: true });
  const edView = await P.podView(ED, LP);
  check("only the leader is served the link and the activity log", edView.link === "" && edView.linkUntil === null && edView.log.length === 0 && l1v.log.length === 0);
  await P.podAct(DI, { op: "talk", pod: LP, text: "Di's first note" });
  await P.podAct(NELL, { op: "remove", pod: LP, member: pub("mem_x3") });
  const afterRm = await P.podView(NELL, LP);
  check("removing Di turns off the link Di joined with", afterRm.link === "" && afterRm.linkUntil === null);
  check("Ed, who joined with the same link, is still in", afterRm.members.some((m) => m.id === pub("mem_x4")));
  const EXPIRED_NELL = /^This invite has expired\. Ask Nell for a new one\.$/;
  check("remove then rejoin with the old link: refused", (await throwsWith(P.podAct(DI, { op: "join", pod: LP, link: L1, share: true }), EXPIRED_NELL)) && (await throwsWith(P.podView(DI, LP), /isn't there/)));
  check("someone new with that link: refused too, the invite has expired", await throwsWith(P.joinPreview(ANN, LP, L1), EXPIRED_NELL));
  await P.podAct(NELL, { op: "newLink", pod: LP });
  const L2 = (await P.podView(NELL, LP)).link;
  check("the leader makes a new link", !!L2 && L2 !== L1);
  check("a new link still doesn't let a removed member back", await throwsWith(P.podAct(DI, { op: "join", pod: LP, link: L2, share: true }), EXPIRED_NELL));
  check("the new link works for someone else", (await P.joinPreview(BEN, LP, L2)).name === "Link pod");
  await P.podAct(NELL, { op: "invite", pod: LP, member: pub("mem_x3") });
  check("a new invite the leader sends after the removal: Di sees it", (await P.podsList(DI)).invites.some((i) => i.id === LP) && (await P.joinPreview(DI, LP, "")).name === "Link pod");
  await P.podAct(DI, { op: "join", pod: LP, share: true });
  const diBack = await P.podView(DI, LP);
  check("rejoin with the new invite works", diBack.members.some((m) => m.me) && diBack.talk.some((m) => m.text === "Di's first note"));
  await P.podAct(NELL, { op: "linkOff", pod: LP });
  check("the leader turns the link off: refused, with the expired words", (await P.podView(NELL, LP)).link === "" && (await throwsWith(P.podAct(BEN, { op: "join", pod: LP, link: L2, share: true }), EXPIRED_NELL)) && (await throwsWith(P.joinPreview(BEN, LP, L2), EXPIRED_NELL)));
  check("only the leader turns a link off or makes one", (await throwsWith(P.podAct(ED, { op: "linkOff", pod: LP }), /Nell leads this pod/)) && (await throwsWith(P.podAct(ED, { op: "newLink", pod: LP }), /Nell leads this pod/)));
  await P.podAct(NELL, { op: "newLink", pod: LP });
  const L3 = (await P.podView(NELL, LP)).link;
  await T.mutate((s) => {
    const p = s.pods!.list.find((x) => x.id === LP)!;
    p.links!.find((l) => l.key === L3)!.exp = ago(1);
  });
  check("a link past its 14 days: refused, with the expired words, on the Join screen and on Join", (await throwsWith(P.joinPreview(BEN, LP, L3), EXPIRED_NELL)) && (await throwsWith(P.podAct(BEN, { op: "join", pod: LP, link: L3, share: true }), EXPIRED_NELL)));
  check("and the leader sees it as off", (await P.podView(NELL, LP)).link === "");
  check("a made-up link: refused", await throwsWith(P.podAct(BEN, { op: "join", pod: LP, link: "made-up", share: true }), /link doesn't work/));
  await P.podAct(ED, { op: "leave", pod: LP });
  const log = (await P.podView(NELL, LP)).log;
  const texts = log.map((e) => e.text);
  const want = ["Di joined with the link", "Ed joined with the link", "You removed Di", "The invite link Di used is off", "You made a new invite link", "You invited Di", "Di joined", "You turned off the invite link", "Ed left"];
  check("the leader's log: joined, left, removed, invite made, invite turned off", want.every((w) => texts.includes(w)), texts);
  check("the log is newest first, each with its date", log.every((e) => Number.isFinite(Date.parse(e.at))) && log.every((e, i) => i === 0 || log[i - 1].at >= e.at) && texts[0] === "Ed left");
  check("the log is the leader's only: a pod-mate gets none", (await P.podView(DI, LP)).log.length === 0);
  check("the log names its subject and has no em dash", texts.every((x) => !/—/.test(x) && !/^(It|This)\b/.test(x)));
  // A pod stored before links were kept: its one link reads as made when the pod started.
  await T.mutate((s) => {
    const old = (id: string, at: string) => ({ ...C.newPod(id, "Old pod", "mem_rita", null, `oldkey_${id}`, at), links: undefined, removed: undefined, log: undefined });
    s.pods!.list.push(old("pod_oldA", ago(20)) as never, old("pod_oldB", ago(2)) as never);
    s.pods!.list.find((x) => x.id === "pod_oldB")!.members.push({ id: "mem_x1", at: ago(1), share: true });
  });
  check("an old pod's link past 14 days from its start: expired", await throwsWith(P.joinPreview(ANN, "pod_oldA", "oldkey_pod_oldA"), /^This invite has expired\. Ask Rita for a new one\.$/));
  check("an old pod's link inside 14 days: works", (await P.joinPreview(ANN, "pod_oldB", "oldkey_pod_oldB")).name === "Old pod");
  await P.podAct(RITA, { op: "remove", pod: "pod_oldB", member: pub("mem_x1") });
  check("removing from an old pod turns its link off (who used it can't be told)", (await throwsWith(P.joinPreview(ANN, "pod_oldB", "oldkey_pod_oldB"), /expired/)) && (await P.podView(RITA, "pod_oldB")).link === "");
  await T.mutate((s) => {
    s.pods!.list = s.pods!.list.filter((x) => !x.id.startsWith("pod_old") && x.id !== LP);
  });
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
  const store2: import("../lib/pods/core.ts").PodStore = { list: [C.newPod("pod_u", "U", "mem_a", null, "k", ago(1))], share: {} };
  store2.list[0].members.push({ id: "mem_b", at: ago(1), share: true }, { id: "mem_c", at: ago(1), share: true });
  C.removeFromPod(store2.list[0], "mem_c", "mem_a", ago(0));
  C.podsForget(store2, "mem_c", ago(0));
  check("purge: a removed member's entry and their lines in the leader's log go too", !store2.list[0].removed?.mem_c && !(store2.list[0].log ?? []).some((e) => e.who === "mem_c"));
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
  // QA retest, Dec 17, 2026: alone in a pod the map read "One of you reach 80 companies".
  check(
    "the map's headline: alone it reads You reach, never One of you; together it counts who",
    C.reachHead(1, 80, 80) === "You reach 80 companies" &&
      C.reachHead(1, 1, 1) === "You reach 1 company" &&
      C.reachHead(0, 0, 0) === "You reach 0 companies" &&
      C.reachHead(3, 40, 90) === "Three of you reach 2 times more companies" &&
      C.reachHead(2, 50, 80) === "Two of you reach 80 companies" &&
      C.reachHead(2, 0, 12) === "Two of you reach 12 companies" &&
      !/One of you/.test(C.reachHead(1, 5, 5)),
    [C.reachHead(1, 80, 80), C.reachHead(3, 40, 90), C.reachHead(2, 50, 80)],
  );
  check("the map's headline comes from reachHead alone, no other 'of you reach' in Pods", /reachHead\(n, pod\.map\.alone\.companies, pod\.map\.together\.companies\)/.test(readFileSync("app/post/pods/PodsPage.tsx", "utf8")) && !/of you reach/.test(readFileSync("app/post/pods/PodsPage.tsx", "utf8")));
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
  // Chart audit, Dec 24, 2026: a long first name and its words ran behind the company's logo; "Worked there" was one green on the ring and another on the line.
  check("Who's closest: a long name and its words take two lines, an ordinary one takes one", C.closestLine("Maximiliana-Josephine", "knows") > C.CLOSEST_ROOM && C.closestLine("Bartholomew", "knows") > C.CLOSEST_ROOM && (["inside", "worked", "two", "none"] as const).every((l) => C.closestLine("Frieda", l) <= C.CLOSEST_ROOM) && C.closestLine("You", "knows") <= C.CLOSEST_ROOM);
  const viz = readFileSync("app/post/pods/PodViz.tsx", "utf8");
  const podsCss = readFileSync("app/post/pods/pods.css", "utf8");
  check("  each line is its ring's own color", (["inside", "worked"] as const).every((l) => { const line = new RegExp(`${l}: "(#[0-9a-f]{6})"`).exec(viz)?.[1]; return !!line && new RegExp(`\\.pd-ring-${l} \\{ border-color: (#[0-9a-f]{6}|var\\(--pd-[a-z]+\\))`).exec(podsCss)?.[1] !== undefined && (l !== "worked" || podsCss.includes(`.pd-ring-worked { border-color: ${line}`)); }));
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
