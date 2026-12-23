/**
 * Someone the member blocked, or who blocked the member, is never a way in: not as "A fellow fractional on Merlin", not
 * through a client they share, not as their own contact who holds a seat, not as the person between a contact and a company,
 * and with no Message button on the seat they hold. Both directions; another member sees what they saw; lifting it brings
 * all of it back. And it is silent: what the blocked person is given is, byte for byte, what a member with no tie is given
 * about a holder who isn't on Merlin and can't be invited. Everyone and everything here is made up.
 *
 *   npx tsx scripts/test-blockfellow.mts
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`.slice(0, 900)}`);
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-blockfellow-"));
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
const people = [["mem_ann", "Ann Asksmade", "Sales"], ["mem_ivy", "Ivy Alsomade", "Sales"], ["mem_fay", "Fay Fellowmade", "Marketing"], ["mem_gus", "Gus Contactmade", "Finance"]] as const;
const mail = (n: string) => `${n.toLowerCase().replace(" ", ".")}@example.com`;
const co = (id: string, name: string) => ({ id, fields: { name, website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", hq: "Austin, TX" } });
const seat = (id: string, companyId: string, fn: string, operator: string, start: string, end?: string) => ({ id, companyId, verified: true, fields: { source: "Published engagement", function: fn, role: `Fractional ${fn} lead`, start, ...(end ? { end, status: "Ended" } : { status: "Active" }), type: "Fractional", operator } });
const boss = (id: string, companyId: string, name: string) => ({ id, companyId, fields: { name, title: "CEO", relationship: "Decision maker" } });
const seed = {
  builtAt: ago(200),
  members: people.map(([id, name, fn]) => ({ id, name, email: mail(name), title: `Fractional ${fn} lead`, token: `tok-${id}` })),
  companies: [co("c_held", "Heldmade Works"), co("c_share", "Sharedmade Foods"), co("c_client", "Clientmade Labs"), co("c_gus", "Gusmade Health"), co("c_bridge", "Bridgemade Media"), co("c_alone", "Alonemade Goods")],
  engagements: [
    // Fay left Heldmade; shares Sharedmade with Ann and Ivy now; is at Clientmade now; was at Bridgemade with Pat, Ann's contact.
    seat("e_held", "c_held", "Marketing", "Fay Fellowmade", "2024-01", "2025-01"),
    seat("e_share", "c_share", "Marketing", "Fay Fellowmade", "2025-01"),
    seat("e_ann", "c_share", "Sales", "Ann Asksmade", "2025-02"),
    seat("e_client", "c_client", "Marketing", "Fay Fellowmade", "2025-03"),
    seat("e_bridge", "c_bridge", "Marketing", "Fay Fellowmade", "2023-01", "2024-06"),
    seat("e_pat", "c_bridge", "Finance", "Pat Outsidemade", "2023-02", "2024-05"),
    // Nobody who decides on file: the company's own record has only the seat to go by.
    seat("e_alone", "c_alone", "Marketing", "Fay Fellowmade", "2023-06", "2024-02"),
    seat("e_gus", "c_gus", "Finance", "Gus Contactmade", "2025-01"),
    { id: "e_role", companyId: "c_gus", verified: true, fields: { source: "Demand scan", function: "Sales", role: "Fractional VP Sales", status: "Open", type: "Fractional", posting: "https://gus.example/jobs/1" }, posted: ago(4).slice(0, 10) },
  ],
  contacts: [boss("p_held", "c_held", "Hana Bossmade"), boss("p_client", "c_client", "Cleo Bossmade"), boss("p_gus", "c_gus", "Gita Bossmade")],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const row = (n: string, c: string, p: string) => ({ f: n.split(" ")[0], l: n.split(" ")[1], e: mail(n), c, p });
const rows = { linkedin: { at: ago(20), skipped: 0, rows: [row("Gus Contactmade", "Gusmade Health", "Fractional CFO"), row("Pat Outsidemade", "Somewhere Elsemade", "Fractional CFO")] } };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: Object.fromEntries(seed.companies.map((c) => [`${c.id}.identity`, ["mem_ann", "mem_ivy"]])),
    seen: Object.fromEntries(people.map(([id]) => [id, ago(1)])),
    profiles: Object.fromEntries(people.map(([id, , fn]) => [id, { onboarded: true, fractionals: true, title: `Fractional ${fn} lead`, function: fn }])),
    paths: { mem_ann: rows, mem_ivy: rows },
    // Ann's Google calendar knows Gus too: Home's moves of the day read it.
    network: { mem_ann: { google: { token: "made-up", email: "ann.asksmade@example.com", scopes: ["https://www.googleapis.com/auth/calendar.readonly"], connectedAt: ago(9), status: "ok" }, cal: { at: ago(0), unmatched: 0, real: 1, companies: { c_gus: { people: [{ key: mail("Gus Contactmade"), email: mail("Gus Contactmade"), name: "Gus Contactmade", meetings: 4, first: ago(60).slice(0, 10), last: ago(5).slice(0, 10), src: ["calendar"] }], meetings: 4 } } } } },
  }),
);
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_DIGEST: "0", RN_SCHEDULER: "0", RN_UI3: "on", RN_PATHS: "on", RN_BILLING: "", RN_GOOGLE: "1" });

const T = await import("../lib/table");
const W = await import("../lib/paths/ways");
const Rec = await import("../lib/company/record");
const V = await import("../lib/mcp/view");
const Tools = await import("../lib/mcp/tools");
const M = await import("../lib/movesView");
const Fw = await import("../lib/firstWinView");
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const pub = T.tableInternals.pubId as (id: string) => string;
const COS = ["c_held", "c_client", "c_gus", "c_alone"];
/** Everything Ann (or another member) is told about each company: her ways in, the one line, the connector's list. */
const said = async (who: string) => {
  const m = (await T.loadSeed()).members.find((x: Any) => x.id === who) as Any;
  const infos = (await V.memberView(m)).infos as Any[];
  const out: Record<string, Any> = {};
  for (const c of COS) {
    const v = (await W.wayIn(`tok-${who}`, pub(c))) as Any;
    const info = infos.find((i) => i.c.id === pub(c));
    out[c] = {
      via: (v?.routes ?? []).filter((r: Any) => r.between > 0 || r.nodes.at(-1).label.startsWith("Gus")).map((r: Any) => r.nodes.map((n: Any) => n.label).join(" > ")),
      // The company page's, Home's and the day's email's one way in, from the company's own record too.
      record: ((w: Any) => `${w?.head} ${w?.button}`)(Rec.wayInTo({ id: pub(c), name: "The company", rec: info.c, ways: null, me: { function: "Sales" }, today: new Date().toISOString().slice(0, 10) } as Any)),
      line: Rec.routeWay("The company", v, "Sales")?.head ?? null,
      message: (Tools.warmPaths(info) as Any[]).length > 0 && info.engs.some((e: Any) => e.cells.operator?.member && !e.cells.operator.member.you),
      reach: info.engs.map((e: Any) => Tools.reachOf(e, info, { view: { me: m } } as Any)?.next_step ?? null).join(),
    };
  }
  const day = { ready: true, day: new Date().toISOString().slice(0, 10), rows: [{ id: pub("c_gus"), kinds: ["role"], lines: ["Posted a fractional Sales role"], sigs: [{ k: "role", at: ago(4).slice(0, 10) }] }] };
  const moves = (await M.movesFor(`tok-${who}`, { rv: day as Any })) as Any;
  out.moves = JSON.stringify([moves?.moves?.map((x: Any) => x.way), moves?.wire]);
  out.first = JSON.stringify((await Fw.firstWinInput(m)).x);
  out.warm = JSON.stringify(((await W.warmView(`tok-${who}`)) as Any) ?? {});
  return out;
};
/** Everything the page and the connector hand Ann about each company, whole: her record of it, its ways in, each seat as the connector tells it. */
const given = async () => {
  const m = (await T.loadSeed()).members.find((x: Any) => x.id === "mem_ann") as Any;
  const mv = await V.memberView(m);
  const out: Record<string, Any> = {};
  for (const c of ["c_held", "c_client", "c_bridge", "c_alone", "c_share"]) {
    const info = (mv.infos as Any[]).find((i) => i.c.id === pub(c));
    out[c] = { rec: info.c, ways: await W.wayIn("tok-mem_ann", pub(c)), seats: info.c.engagements.map((e: Any) => Tools.seatOut(e, info, mv)), warm: Tools.warmPaths(info) };
  }
  return out;
};
/** Warm paths that starts with who to go after (RN_WARM2=1): every page of it, whole. With the switch off it only says so. */
const Two = await import("../lib/paths/warm2");
const pages = async (who = "mem_ann") => {
  const tok = `tok-${who}`;
  const out: Record<string, Any> = { home: await Two.w2Home(tok), map: await Two.w2Map(tok), now: await Two.w2Now(tok) };
  for (const l of ["now", "keep", "find", "meet", "wait"]) out[l] = await Two.w2List(tok, l, 0);
  for (const c of Object.values(seed.companies)) out[c.id] = await Two.w2Company(tok, pub(c.id));
  for (const q of ["Fay", "Fellowmade", "Pat", "made"]) out[`q ${q}`] = await Two.w2Search(tok, q);
  out.page = await Two.w2Person(tok, `u${pub("mem_fay")}`);
  // Her contact Gus as the page writes him: who he is and how he stands. (A way in through him goes with a block.)
  const gus = ((await Two.w2Search(tok, "Gus Contactmade")) as Any)?.people?.[0] ?? null;
  const p = gus ? ((await Two.w2Person(tok, gus.id)) as Any) : null;
  return { out: JSON.stringify(out), gus: JSON.stringify([gus && { ...gus, n: 0 }, p?.who ?? null]) };
};
const TWO = process.env.RN_WARM2 === "1";
const named = (x: Any) => /Fay|Gus C/.test(JSON.stringify([COS.map((c) => [x[c].via, x[c].line]), x.warm]));

const before = await said("mem_ann");
const before2 = await pages();
if (TWO) check("before: Fay, Gus and Pat are on the new Warm paths", /Fay/.test(before2.out) && /Gus/.test(before2.out) && /Pat/.test(before2.out) && /"rel":"known"/.test(before2.gus), before2.gus);
const ivy = await said("mem_ivy");
check("before: Fay is a way into the company she left, and into a client of hers", /Fay/.test(before.c_held.via.join()) && /Fay/.test(before.c_client.via.join()), before);
check("before: Gus, whom Ann knows, is a way into his company", /Gus/.test(before.c_gus.via.join()), before.c_gus);
check("before: the record of a company with nobody who decides offers Fay", /Fay/.test(before.c_alone.record), before.c_alone);
check("before: Home's move of the day names Gus, from Ann's calendar", /Gus C/.test(before.moves), before.moves);
check("before: a message to each is offered on their seat", COS.every((c) => before[c].message && /Message/.test(before[c].reach)), before);

for (const [name, blocks] of [["Ann blocked them", { mem_ann: ["mem_fay", "mem_gus"] }], ["they blocked Ann", { mem_fay: ["mem_ann"], mem_gus: ["mem_ann"] }]] as const) {
  await T.tableInternals.mutate((s: Any) => void (s.blocks = structuredClone(blocks)));
  const now = await said("mem_ann");
  check(`${name}: Fay, a fellow fractional who held a seat, is no way in`, !/Fay/.test(JSON.stringify([now.c_held.via, now.c_held.line])), now.c_held);
  check(`${name}: nor through a client they share, nor through someone who worked with her`, !/Fay/.test(JSON.stringify([now.c_client.via, now.c_client.line])), now.c_client);
  check(`${name}: Gus, Ann's own contact in a seat, is no way in`, !/Gus C|Gus$/.test(JSON.stringify([now.c_gus.via, now.c_gus.line])), now.c_gus);
  check(`${name}: nor by the company's own record (Home, the company page)`, COS.every((c) => !/Fay|Gus C|Gus$/.test(now[c].record)), COS.map((c) => now[c].record));
  check(`${name}: nor by Home's move of the day or the first win`, !/Fay|Gus C/.test(now.moves + now.first), [now.moves, now.first]);
  check(`${name}: neither is anywhere on Warm Paths`, !named(now), now.warm.match(/.{60}(Fay|Gus C).{60}/g));
  check(`${name}: no message to them is offered on a seat, on the page or in the connector`, COS.every((c) => !now[c].message && !/Message|Invite/.test(now[c].reach)), COS.map((c) => now[c].reach));
  check(`${name}: Ivy, who blocked nobody, sees what Ivy saw`, JSON.stringify(COS.map((c) => (ivy[c]))) === JSON.stringify(await said("mem_ivy").then((x) => COS.map((c) => x[c]))));
}

/*
 * Silent. Fay blocks Ann, against a Fay nobody blocked, whom Ann has no tie with: she hasn't signed in and asked not to be
 * invited. Ann is given the same bytes: no mark, no missing or extra field, no other count.
 */
const [FAY, GUS] = await Promise.all(["mem_fay", "mem_gus"].map(async (id) => `r:${(T.fractionalInternals.personIndex as Any)(T.tableInternals.graph(await T.loadSeed(), await T.loadState()), await T.loadState()).groups.find((x: Any) => x.member === id).rid}`));
const quiet: string[] = [];
const quiet2: Awaited<ReturnType<typeof pages>>[] = [];
for (const blocks of [{ mem_fay: ["mem_ann"] }, { mem_ann: ["mem_fay"] }]) {
  await T.tableInternals.mutate((s: Any) => void (s.blocks = structuredClone(blocks)));
  quiet.push(JSON.stringify(await given()));
  quiet2.push(await pages());
}
const was = structuredClone({ seen: ((await T.loadState()) as Any).seen.mem_fay, prof: ((await T.loadState()) as Any).profiles.mem_fay });
await T.tableInternals.mutate((s: Any) => {
  delete s.blocks;
  delete s.seen.mem_fay;
  delete s.profiles.mem_fay;
  s.grow = { ...(s.grow ?? {}), noInvite: [FAY] };
});
const plain = JSON.stringify(await given());
const plain2 = await pages();
const apart = (a: string, b: string) => {
  const k = [...a].findIndex((ch, n) => ch !== b[n]);
  return a === b ? null : [a.slice(Math.max(0, k - 120), k + 120), b.slice(Math.max(0, k - 120), k + 120)];
};
check("silent: the payload names Fay in both, so there is something to compare", /Fay Fellowmade/.test(quiet[0]) && /Fay Fellowmade/.test(plain));
check("silent: whom Fay blocked is given exactly what a member with no tie is", quiet[0] === plain, apart(quiet[0], plain));
check("silent: and so is one who blocked Fay", quiet[1] === plain, apart(quiet[1], plain));
check("silent: nothing in it says block, or no way", !/block|noWay|apart/i.test(quiet[0] + quiet[1]), (quiet[0] + quiet[1]).match(/.{40}(block|noWay|apart).{40}/i)?.[0]);
if (TWO) {
  check("silent on the new Warm paths: whom Fay blocked is given exactly what a member with no tie is", quiet2[0].out === plain2.out, apart(quiet2[0].out, plain2.out));
  check("silent on the new Warm paths: and so is one who blocked Fay", quiet2[1].out === plain2.out, apart(quiet2[1].out, plain2.out));
  check("silent on the new Warm paths: no word of a block", !/block|noWay|quietly|apart/i.test(quiet2[0].out));
  // Gus, Ann's own contact: he blocked her, against a Gus who isn't on Merlin and asked not to be invited.
  const st = structuredClone({ seen: ((await T.loadState()) as Any).seen.mem_gus, prof: ((await T.loadState()) as Any).profiles.mem_gus });
  await T.tableInternals.mutate((s: Any) => void (s.blocks = { mem_gus: ["mem_ann"] }));
  const shutGus = await pages();
  await T.tableInternals.mutate((s: Any) => {
    delete s.blocks;
    delete s.seen.mem_gus;
    delete s.profiles.mem_gus;
    s.grow.noInvite = [FAY, GUS];
  });
  const plainGus = await pages();
  check("silent on the new Warm paths: a contact who blocked Ann reads as one who isn't on Merlin and asked not to be invited", /Gus/.test(shutGus.gus) && shutGus.gus === plainGus.gus, apart(shutGus.gus, plainGus.gus) ?? shutGus.gus);
  const count = (x: string) => /"known":(\d+)/.exec(x)?.[1];
  check("...and Ann's own count of people is the same", !!count(shutGus.out) && count(shutGus.out) === count(plainGus.out), [count(shutGus.out), count(plainGus.out)]);
  await T.tableInternals.mutate((s: Any) => {
    s.seen.mem_gus = st.seen;
    s.profiles.mem_gus = st.prof;
  });
}
await T.tableInternals.mutate((s: Any) => {
  s.seen.mem_fay = was.seen;
  s.profiles.mem_fay = was.prof;
  delete s.grow.noInvite;
});

// In Messages and over the API: a block reads and refuses as Not now does, in the same words and with the same status.
const Msg = await import("../lib/messages");
await Msg.performMessage("tok-mem_ann", { type: "message.start", engagementId: pub("e_held"), text: "Hello, how did you find the work there?" } as Any);
const conv = structuredClone(((await T.loadState()) as Any).conversations[0]);
const shut = async (type: string) => {
  await T.tableInternals.mutate((s: Any) => void ((s.conversations = [structuredClone(conv)]), delete s.blocks));
  await Msg.performMessage("tok-mem_fay", { type, conversationId: conv.id } as Any);
  const no = async (a: Any) => Msg.performMessage("tok-mem_ann", { ...a, text: "Hello again" } as Any).then(() => "sent", (e: Any) => [e.name, e.status ?? null, e.message]);
  return JSON.stringify([await Msg.listConversations("tok-mem_ann"), await no({ type: "message.send", conversationId: conv.id }), await no({ type: "message.start", engagementId: pub("e_held") })]);
};
const [notNow, blocked] = [await shut("message.close"), await shut("message.block")];
check("silent: a blocked conversation, and the refusal in it, are those of any conversation the other side closed", notNow === blocked && /not taking intros/.test(blocked), apart(notNow, blocked) ?? blocked);
// The deal that first message opened goes with it: with a note out, her page rightly leads with its follow-up.
await T.tableInternals.mutate((s: Any) => void ((s.conversations = []), delete s.blocks, delete s.pipeline));
const after = await said("mem_ann");
if (TWO) check("lifted: the new Warm paths is what it was", (await pages()).out === before2.out, apart((await pages()).out, before2.out));
check("lifted: every way in and every message is back", JSON.stringify(COS.map((c) => after[c])) === JSON.stringify(COS.map((c) => before[c])), after);

console.log(`\n${passed} passed, ${failed} failed`);
rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
