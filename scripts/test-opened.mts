/**
 * "You opened" lists every company a member opened, whatever way it opened (CompanyRec.opened, lib/table.ts openedBy).
 *
 *   npx tsx scripts/test-opened.mts      exits 1 on any failure
 *
 * In process, on a made-up seed and state in a temporary folder, billing live with made-up settings. Nothing leaves.
 *
 *  1. Free: a company paid for with credits, and Today's free move. 2. The trial: three opened in one tap ("Open all 3
 *  free"): the credit history, the trial's count and "You opened" say the same number, and its seats and people too.
 *  3. Someone the member knows there. 4. Pro: a company they look at, once. 5. A company the trial opened leaves the
 *  list when the trial ends, and comes back with Pro. 6. A company they never opened, or only added, is never there.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`.slice(0, 700));
};
const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-opened-"));

const NAMES = ["Alderbrook Labs", "Birchwell Software", "Coppervale Health", "Dunmere Freight", "Harborline Data", "Juniper Field", "Kestrel Bio", "Larkfield Energy", "Millbrook AI", "Norwood Dental"];
const ids = NAMES.map((n) => `c_${n.split(" ")[0].toLowerCase()}`);
const [ALDER, BIRCH, COPPER, DUNMERE, HARBOR, JUNIPER, KESTREL, LARK, MILL] = ids;
const member = (k: string, name: string) => ({ id: `mem_${k}`, name, email: `${k}@example.com`, title: "Fractional VP Sales", token: `tok-${k}-opened-1` });
const seed = {
  builtAt: ago(30),
  members: [member("free", "Fay Openqa"), member("tri", "Tia Openqa"), member("pro", "Pia Openqa"), member("know", "Kit Openqa")],
  companies: ids.map((id, k) => ({ id, fields: { name: NAMES[k], website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", hq: "Austin, TX" } })),
  engagements: ids.map((id) => ({ id: `e_${id.slice(2)}`, companyId: id, fields: { source: "Demand scan", function: "Sales", role: "Fractional VP Sales", status: "Open role", type: "Fractional", start: ago(9).slice(0, 7), posting: `https://${id.slice(2)}.example/jobs/1` } })),
  contacts: ids.map((id, k) => ({ id: `p_${id.slice(2)}`, companyId: id, source: "Published engagement", fields: { name: `Person${String.fromCharCode(65 + k)} Madeup`, title: "CEO", relationship: "Decision maker", email: `ceo@${id.slice(2)}.example` } })),
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const state = {
  ledger: [], values: {}, unlocks: {}, names: {}, conversations: [], connector: { alerts: {}, grants: [] },
  seen: Object.fromEntries(seed.members.map((m) => [m.id, ago(1)])),
  profiles: Object.fromEntries(seed.members.map((m) => [m.id, { function: "Sales", onboarded: true, icp: { industries: ["SaaS"], employees: ["51–200"], revenue: [], countries: ["United States"] } }])),
  billing: {
    members: {
      mem_free: { trialStartedAt: ago(40), trialEndsAt: ago(19) },
      mem_know: { trialStartedAt: ago(40), trialEndsAt: ago(19) },
      mem_tri: { trialStartedAt: ago(2), trialEndsAt: ago(-12) },
      mem_pro: { trialStartedAt: ago(60), trialEndsAt: ago(39), proUntil: ago(-20), interval: "month", paidSince: ago(39) },
    },
    events: [], payments: [], ended: [],
  },
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "opened-test-not-real",
  RN_DIGEST: "0", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_opened", STRIPE_WEBHOOK_SECRET: "whsec_test_opened", STRIPE_PRICE_MONTH: "price_month_opened", STRIPE_PRICE_YEAR: "price_year_opened",
});
for (const k of ["RN_GOOGLE", "RN_PATHS", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "RN_SCAN", "RN_SCAN_TEST", "RN_FREE_COMPANY"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

async function main() {
  const t = await import("../lib/table.ts");
  const M = await import("../app/post/model.ts");
  const P = await import("../lib/paths/index.ts");
  const pub = (id: string) => t.tableInternals.pubId(id);
  const nameOf = new Map(ids.map((id, k) => [pub(id), NAMES[k]]));
  const tok = (k: string) => `tok-${k}-opened-1`;
  /** What the "You opened" view lists, for the companies, the seats and the people. */
  const opened = async (k: string) => {
    const v = await t.buildView(tok(k));
    const infos = M.deriveAll(v.companies);
    const of = (type: "companies" | "engagements" | "people") => [...new Set(M.rowsFor(type, infos).filter((r) => M.tabTest("unlocked", r)).map((r) => nameOf.get(r.i.c.id)!))].sort();
    return { cos: of("companies"), seats: of("engagements"), people: of("people"), me: v.me! };
  };
  const names = (...x: string[]) => x.map((id) => NAMES[ids.indexOf(id)]).sort();
  const same = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);
  const open = (k: string, list: string[]) => t.perform(tok(k), { type: "unlockMany", items: list.map((id) => ({ entity: "company", id: pub(id), field: "identity" })) } as never);

  for (const k of ["free", "tri", "pro"]) check(`${k}: nothing opened yet, and the list is empty`, same((await opened(k)).cos, []), await opened(k).then((x) => x.cos));

  await open("free", [ALDER]);
  let x = await opened("free");
  check("Free, 3 credits: the company is there", same(x.cos, names(ALDER)), x.cos);
  check("Free: its seats and people are there with it", same(x.seats, names(ALDER)) && same(x.people, names(ALDER)), [x.seats, x.people]);

  // Today's free move, as the unlock writes it (lib/table.ts crystalFull): the company's unlock, and one line of 0 credits.
  await t.tableInternals.mutate((s) => {
    s.ledger.push({ memberId: "mem_free", delta: 0, reason: "unlock", ref: `${LARK}.identity`, at: new Date().toISOString(), why: "crystalFull" });
    s.unlocks[`${LARK}.identity`] = ["mem_free"];
  });
  x = await opened("free");
  check("Free, today's free move: the company is there", same(x.cos, names(ALDER, LARK)), x.cos);

  await open("tri", [BIRCH, COPPER, DUNMERE]);
  x = await opened("tri");
  const lines = (await t.loadState()).ledger.filter((l) => l.memberId === "mem_tri" && l.reason === "unlock").length;
  check("trial, Open all 3 free: You opened, the credit history and the trial's count all say 3", x.cos.length === 3 && lines === 3 && x.me.proOpens!.of - x.me.proOpens!.left === 3, { list: x.cos, lines, opens: x.me.proOpens });
  check("trial: their seats and people are there too", same(x.seats, names(BIRCH, COPPER, DUNMERE)) && same(x.people, x.seats), [x.seats, x.people]);

  await P.importConnections(tok("know"), ["First Name,Last Name,URL,Email Address,Company,Position,Connected On", `PersonE,Madeup,https://www.linkedin.com/in/person-e-madeup,,${NAMES[4]},CEO,12 Mar 2024`].join("\r\n"));
  x = await opened("know");
  check("someone they know there opened it: the company is there", same(x.cos, names(HARBOR)), x.cos);
  await P.importConnections(tok("pro"), ["First Name,Last Name,URL,Email Address,Company,Position,Connected On", `PersonE,Madeup,https://www.linkedin.com/in/person-e-madeup,,${NAMES[4]},CEO,12 Mar 2024`].join("\r\n"));
  x = await opened("pro");
  check("the same on Pro, where the plan shows every company", same(x.cos, names(HARBOR)), x.cos);

  await t.perform(tok("pro"), { type: "companyOpened", companyId: pub(JUNIPER) } as never);
  await t.perform(tok("pro"), { type: "companyOpened", companyId: pub(KESTREL) } as never);
  x = await opened("pro");
  check("Pro: the companies they looked at are there, the second one too", same(x.cos, names(HARBOR, JUNIPER, KESTREL)), x.cos);
  const rev = JSON.stringify((await t.loadState()).planOpens);
  await t.perform(tok("pro"), { type: "companyOpened", companyId: pub(KESTREL) } as never);
  check("looking again writes nothing", JSON.stringify((await t.loadState()).planOpens) === rev);
  check("and nothing is written in the credit history", !(await t.loadState()).ledger.some((l) => l.memberId === "mem_pro"));

  await t.loadState();
  const saves = t.stateVersion();
  await t.perform(tok("pro"), { type: "companyOpened", companyId: pub(KESTREL), more: [pub(BIRCH), pub(COPPER), "no-such-company"] } as never);
  const after = t.stateVersion() - saves;
  x = await opened("pro");
  check("several looks sent together: all there, in one save", same(x.cos, names(HARBOR, JUNIPER, KESTREL, BIRCH, COPPER)) && after === 1, [x.cos, after]);
  {
    // The page (app/post/opened.ts): marked on the table in hand, one request for many looks, no table downloaded.
    const sent: { action: { companyId: string; more?: string[] } }[] = [];
    const events: string[] = [];
    const real = globalThis.fetch;
    const g = globalThis as unknown as Record<string, unknown>;
    g.window = { dispatchEvent: (e: Event) => events.push(e.type), addEventListener() {} };
    globalThis.fetch = (async (_: unknown, o: { body: string }) => (sent.push(JSON.parse(o.body)), new Response(JSON.stringify({ message: "" }), { status: 200 }))) as unknown as typeof fetch;
    const O = await import("../app/post/opened.ts");
    for (const id of ["a", "b", "c", "a"]) O.noteOpened(id, true);
    const v = { companies: [{ id: "a" }, { id: "c", opened: true }, { id: "z" }] } as never;
    const w = O.withLooks(v) as { companies: { id: string; opened?: boolean }[] };
    check("browsing fast on Pro: nothing sent yet, the table in hand says so at once", sent.length === 0 && w.companies.map((c) => !!c.opened).join() === "true,true,false", [sent, w]);
    check("  and the table is never read again for it", !events.includes("merlin:table-owed") && events.length === 3, events);
    O.saveLooks();
    await new Promise((r) => setTimeout(r, 20));
    check("  one request for the three", sent.length === 1 && [sent[0].action.companyId, ...sent[0].action.more!].join() === "a,b,c", sent);
    globalThis.fetch = real;
    delete g.window;
  }

  await t.perform(tok("free"), { type: "companyOpened", companyId: pub(MILL) } as never);
  await t.perform(tok("tri"), { type: "companyOpened", companyId: pub(MILL) } as never);
  check("a locked company's page never opens it (Free, trial)", !(await opened("free")).cos.includes("Millbrook AI") && !(await opened("tri")).cos.includes("Millbrook AI"));

  const plan = (rec: Record<string, unknown>) => t.tableInternals.mutate((s) => void (s.billing!.members.mem_tri = { ...s.billing!.members.mem_tri, ...rec }));
  await plan({ trialStartedAt: ago(20), trialEndsAt: ago(1) });
  x = await opened("tri");
  check("the trial over: its companies lock again and leave the list", same(x.cos, []), x.cos);
  await plan({ proUntil: ago(-20), interval: "month", paidSince: ago(1) });
  x = await opened("tri");
  check("on Pro they are back", same(x.cos, names(BIRCH, COPPER, DUNMERE)), x.cos);

  const mv = await t.perform(tok("know"), { type: "follow", companyId: pub(LARK), on: true } as never);
  check("a followed company was not opened", !!mv && !(await opened("know")).cos.includes("Larkfield Energy"));
}
main()
  .catch((e) => (failed++, console.error(e)))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
