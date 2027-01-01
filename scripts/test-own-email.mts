/**
 * An email or phone the member brought themselves is theirs and free (lib/ownContacts.ts, perform "unlock").
 *
 *   npx tsx scripts/test-own-email.mts      exits 1 on any failure
 *
 * In process, on a made-up seed and state in a temporary folder, billing live with made-up settings. Nothing leaves.
 *
 *  1. No way in takes a credit for it: the page's unlock, a run over many rows, its quote, the connector, a workflow's
 *     find-email step, for Free, the trial and Pro, from a contacts file, a connections file and Google.
 *  2. A different address Merlin holds still costs what it says, and only that one is charged in a mixed run.
 *  4. Compared without capitals, spaces or Gmail's dots; a phone by its digits. The member who added it keeps their credit, nothing
 *     is confirmed, Undo of a mixed run leaves theirs open, and "wrong contact" gives nothing back for what was free.
 *  5. The start-up count: what was theirs before they paid (sure), after (not counted), or without a date (unsure). The give back
 *     is off by itself and runs once.
 *  3. The words: the member's own read "free", never a price and never "none in view". Someone else's keep their price.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => void (m.exports = {});
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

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
const dir = mkdtempSync(path.join(tmpdir(), "rn-ownemail-"));
const NAMES = ["Alderbrook Labs", "Birchwell Software", "Coppervale Health", "Dunmere Freight", "Harborline Data", "Juniper Field"];
const PEOPLE = ["Vera Tran", "Marcus Bell", "Renee Oduya", "Dana Whitfield", "Omar Madeup", "Ines Madeup"];
const ids = NAMES.map((n) => `c_${n.split(" ")[0].toLowerCase()}`);
const pid = (k: number) => `p_${ids[k].slice(2)}`;
const mail = (k: number) => `${PEOPLE[k].split(" ")[0].toLowerCase()}@${ids[k].slice(2)}.example`;
const KS = ["free", "tri", "pro"] as const;
const tok = (k: string) => `tok-${k}-ownmail-1`;
const adder = { id: "mem_add", name: "Ada Openqa", email: "add@example.com", title: "Fractional CFO", token: tok("add") };
const boss = { id: "mem_boss", name: "Bo Openqa", email: "boss@example.com", title: "Fractional COO", token: tok("boss") };
const seed = {
  builtAt: ago(30),
  members: [...KS.map((k) => ({ id: `mem_${k}`, name: `${k[0].toUpperCase()}${k.slice(1)} Openqa`, email: `${k}@example.com`, title: "Fractional VP Sales", token: tok(k) })), adder, boss],
  companies: ids.map((id, k) => ({ id, fields: { name: NAMES[k], website: `${id.slice(2)}.example`, industry: "SaaS", employees: "51–200", hq: "Austin, TX" } })),
  engagements: ids.map((id) => ({ id: `e_${id.slice(2)}`, companyId: id, fields: { source: "Demand scan", function: "Sales", role: "Fractional VP Sales", status: "Open role", type: "Fractional", start: ago(9).slice(0, 7) } })),
  contacts: ids.map((id, k) => ({ id: pid(k), companyId: id, source: "Published engagement", fields: { name: PEOPLE[k], title: "CEO", relationship: "Decision maker" } })),
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const everyone = seed.members.map((m) => m.id);
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [], names: {}, conversations: [], connector: { alerts: {}, grants: [] }, verifications: {},
    // A fellow fractional added each address: the kind that costs credits.
    values: Object.fromEntries(ids.map((_, k) => [`${pid(k)}.email`, { value: mail(k), by: "mem_add", at: ago(20), status: "live" }])),
    // Every company is open to each of them already, so only the emails are in question.
    unlocks: Object.fromEntries(ids.map((id) => [`${id}.identity`, KS.map((k) => `mem_${k}`)])),
    seen: Object.fromEntries(everyone.map((id) => [id, ago(1)])),
    profiles: Object.fromEntries(everyone.map((id) => [id, { function: "Sales", onboarded: true }])),
    billing: {
      members: {
        mem_free: { trialStartedAt: ago(40), trialEndsAt: ago(19) },
        mem_tri: { trialStartedAt: ago(2), trialEndsAt: ago(-12) },
        mem_pro: { trialStartedAt: ago(60), trialEndsAt: ago(39), proUntil: ago(-20), interval: "month", paidSince: ago(39) },
      },
      events: [], payments: [], ended: [],
    },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_PUBLIC_URL: "https://post.example.com", RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "ownmail-test-not-real", RN_GOOGLE: "1", RN_CLAY: "1", RN_ADMIN_EMAILS: "boss@example.com",
  RN_DIGEST: "0", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_ownmail", STRIPE_WEBHOOK_SECRET: "whsec_test_ownmail", STRIPE_PRICE_MONTH: "price_month_ownmail", STRIPE_PRICE_YEAR: "price_year_ownmail",
});
for (const k of ["RN_PATHS", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "RN_SCAN", "RN_SCAN_TEST"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

async function main() {
  const t = await import("../lib/table.ts");
  const P = await import("../lib/paths/index.ts");
  const Q = await import("../lib/unlockQuote.ts");
  const X = await import("../lib/mcp/tools.ts");
  const M = await import("../app/post/people/peopleModel.ts");
  const PM = await import("../app/post/ui3/personModel.ts");
  const { deriveAll, rowsFor } = await import("../app/post/model.ts");
  const pub = (id: string) => t.tableInternals.pubId(id);
  const item = (k: number) => ({ entity: "contact" as const, id: pub(pid(k)), field: "email" });
  const spent = async (k: string) => (await t.loadState()).ledger.filter((l) => l.memberId === `mem_${k}` && l.reason === "unlock").reduce((n, l) => n - l.delta, 0);
  const emailOf = async (k: string, n: number) => (await t.buildView(tok(k))).companies.flatMap((c) => c.people).find((p) => p.id === pub(pid(n)))?.cells.email;

  for (const k of KS) {
    // 0 from a contacts file, 1 from the connections file (any letter case), 2 from Google. 3, 4 and 5 are not theirs; for 3 they have another address.
    await P.importContacts(tok(k), ["Name,Company,Title,Email", `${PEOPLE[0]},${NAMES[0]},CEO,${mail(0)}`, `${PEOPLE[3]},${NAMES[3]},CEO,dana.other@home.example`].join("\n"));
    await P.importConnections(tok(k), ["First Name,Last Name,URL,Email Address,Company,Position,Connected On", `Marcus,Bell,https://www.linkedin.com/in/marcus-bell-madeup,${mail(1).toUpperCase()},${NAMES[1]},CEO,12 Mar 2024`].join("\r\n"));
    await t.tableInternals.mutate((s) => {
      ((s as unknown as { network: Record<string, unknown> }).network ??= {})[`mem_${k}`] = { found: ago(2), con: { at: ago(2), companies: { [ids[2]]: { domain: "coppervale.example", people: [{ key: mail(2), email: mail(2), name: PEOPLE[2], src: ["con"] }] } } } };
    });
    const quote = await Q.quoteUnlock(tok(k), [0, 1, 2].map(item));
    check(`${k}: the quote for three of their own is 0`, quote!.cost === 0 && quote!.fits === 3, quote);
    const connector = async () => JSON.stringify(await X.unlock({ member: (await t.memberForToken(tok(k)))!, origin: "https://post.example.com" }, { entity: "person", id: pub(pid(2)), field: "email", confirm: true } as never).catch((e: Error) => ({ error: e.message })));
    // Asked first (it says 0), then again with the member's yes.
    const asked = await connector();
    const yes = await connector();
    check(`${k}: the connector says 0 and takes none`, (await spent(k)) === 0 && /"would_spend\\*":0/.test(asked) && !/error/.test(yes), [asked, yes]);
    const one = await t.perform(tok(k), { type: "unlock", ...item(0) } as never);
    check(`${k}: their own, tapped: shown, 0 credits, said as free`, (await spent(k)) === 0 && (await emailOf(k, 0))?.s === "value" && /free/.test(one.message), one.message);
    const many = await t.perform(tok(k), { type: "unlockMany", items: [1, 2, 4].map(item) } as never);
    check(`${k}: a run over one of theirs and one that is not: 3 credits, for that one alone`, (await spent(k)) === 3 && (await emailOf(k, 1))?.s === "value" && (await emailOf(k, 4))?.s === "value", [many.message, await spent(k)]);
    const lines = (await t.loadState()).ledger.filter((l) => l.memberId === `mem_${k}`).map((l) => l.ref);
    check(`${k}: the credit history names only the one that cost`, lines.length === 1 && lines[0] === `${pid(4)}.email`, lines);
    await t.perform(tok(k), { type: "unlock", ...item(3) } as never);
    check(`${k}: another address on Merlin for someone they know still costs 3, only when asked for`, (await spent(k)) === 6, await spent(k));
  }

  // Every form of the same address, a phone from their own Clay, and the workflow's way.
  const O = await import("../lib/ownContacts.ts");
  const { seal } = await import("../lib/google/crypto.ts");
  const { clayKey } = await import("../lib/clay/types.ts");
  check("capitals, spaces and Gmail's dots make no second address", O.contactKey("email", " Vera.Tran+x@GMAIL.com ") === O.contactKey("email", "veratran@googlemail.com") && O.contactKey("email", "a.b@x.example") !== O.contactKey("email", "ab@x.example"));
  check("a phone is its digits, with or without the leading 1", O.contactKey("phone", "+1 (555) 010-0123") === O.contactKey("phone", "555.010.0123"));
  const S = await import("../lib/workflows/steps.ts");
  const at0 = ago(3);
  await t.tableInternals.mutate((s) => {
    for (const k of [0, 5]) s.values[`${pid(k)}.phone`] = { value: `(555) 010-010${k}`, by: "mem_add", at: ago(20), status: "live" } as never;
    // Their own Clay found the same person's phone, and the email of another.
    (s as unknown as { clayFound: Record<string, unknown> }).clayFound = { mem_pro: { [clayKey("p", pub(pid(0)))]: { at: at0, phone: seal("+1 555 010 0100") }, [clayKey("p", pub(pid(5)))]: { at: at0, email: seal(` ${mail(5).toUpperCase()} `) } } };
  });
  const before = await spent("pro");
  const adder = JSON.stringify([(await t.loadState()).ledger.filter((l) => l.memberId === "mem_add"), (await t.loadState()).verifications, (await t.loadState()).confirms ?? null]);
  const ph = await t.perform(tok("pro"), { type: "unlock", entity: "contact", id: pub(pid(0)), field: "phone" } as never);
  check("a phone their own Clay found: free, and it shows", (await spent("pro")) === before && ph.cells?.[0]?.cell.s === "value" && /phone number is in your own contacts/.test(ph.message), ph);
  const member = (await t.memberForToken(tok("pro")))!;
  const q = await S.quotePaid(member, { ball: false, per: [{ key: "email", items: [item(5)], note: null }] } as never);
  check("a workflow's email step quotes 0 for theirs", q.total === 0 && q.items.length === 1, q);
  // Theirs and someone else's phone in one run, then Undo.
  const mix = await t.perform(tok("pro"), { type: "unlockMany", items: [item(5), { entity: "contact", id: pub(pid(5)), field: "phone" }] } as never);
  check("mixed run: 3 credits for the phone that is not theirs", (await spent("pro")) === before + 3, mix.message);
  check("nothing says whose address Merlin holds", !/Merlin|member|added|already on/i.test(ph.message) && !/Merlin|member added|same/i.test(mix.message), [ph.message, mix.message]);
  const undoId = (mix as { undo?: { id?: string } | string; undoId?: string }).undoId ?? (typeof mix.undo === "string" ? mix.undo : (mix.undo as { id?: string } | undefined)?.id);
  await t.perform(tok("pro"), { type: "undoUnlock", undoId } as never);
  const s5 = await t.loadState();
  check("Undo gives back the 3 and leaves theirs open", (await spent("pro")) === before && !!s5.unlocks[`${pid(5)}.email`]?.includes("mem_pro") && !s5.unlocks[`${pid(5)}.phone`]?.includes("mem_pro"), [undoId, s5.unlocks[`${pid(5)}.email`]]);
  check("the member who added them: nothing earned, taken or confirmed by it", JSON.stringify([s5.ledger.filter((l) => l.memberId === "mem_add"), s5.verifications, s5.confirms ?? null]) === adder);
  // Wrong contact: the fact is taken off, and only who paid gets credits back.
  await t.perform(tok("pro"), { type: "report", entity: "contact", id: pub(pid(5)), field: "email" } as never);
  await t.perform(tok("boss"), { type: "review", entity: "contact", id: pub(pid(5)), field: "email", decision: "remove" } as never);
  check("a wrong contact taken off: nothing given back to who had it free", !(await t.loadState()).unlocks[`${pid(5)}.email`] && !(await t.loadState()).ledger.some((l) => l.memberId === "mem_pro" && l.reason === "refund"), (await t.loadState()).ledger.slice(-3));

  // The count: made-up payments from before.
  const keep = structuredClone((await t.loadState()).ledger);
  await t.tableInternals.mutate((s) => {
    const paths = (s as unknown as { paths: Record<string, { imports?: string[]; csv?: { at: string }; linkedin?: { at: string } }> }).paths;
    // Free: the files came 10 days ago. The trial: one file, 2 days ago, never another. Pro: files uploaded again since.
    paths.mem_free.csv!.at = paths.mem_free.linkedin!.at = ago(10);
    paths.mem_free.imports = [ago(10)];
    paths.mem_tri.csv!.at = paths.mem_tri.linkedin!.at = ago(2);
    paths.mem_tri.imports = [ago(2)];
    paths.mem_pro.csv!.at = paths.mem_pro.linkedin!.at = ago(2);
    paths.mem_pro.imports = [ago(9), ago(2)];
    s.ledger = KS.map((k) => ({ memberId: `mem_${k}`, delta: -3, reason: "unlock" as const, ref: `${pid(0)}.email`, at: ago(5) }));
    // One already given back, one at the old price, one that was never theirs.
    s.ledger.push(
      { memberId: "mem_free", delta: -3, reason: "unlock", ref: `${pid(1)}.email`, at: ago(5) }, { memberId: "mem_free", delta: 3, reason: "refund", ref: `${pid(1)}.email`, at: ago(4) },
      { memberId: "mem_free", delta: -1, reason: "unlock", ref: `${pid(1)}.email`, at: ago(3) }, { memberId: "mem_free", delta: -3, reason: "unlock", ref: `${pid(4)}.email`, at: ago(3) },
    );
  });
  const two = async () => [await t.loadSeed(), await t.loadState()] as const;
  const list = O.ownPaid(...(await two()));
  const of = (m: string) => list.filter((x) => x.memberId === m).map((x) => [x.credits, x.sure]);
  check("the count: theirs before they paid is sure", JSON.stringify(of("mem_free")) === "[[3,true],[1,true]]", of("mem_free"));
  check("the count: added after they paid is left out", of("mem_tri").length === 0, of("mem_tri"));
  check("the count: a file uploaded again since is unsure", JSON.stringify(of("mem_pro")) === "[[3,false]]", of("mem_pro"));
  const said: string[] = [];
  const log = console.log;
  const start = async () => {
    console.log = (x: string) => void said.push(x);
    try { return await O.ownContactsStart(false); } finally { console.log = log; }
  };
  const l0 = JSON.stringify((await t.loadState()).ledger);
  delete process.env.RN_OWN_CONTACT_BACK;
  await start();
  check("the line: one, numbers only, nothing changed", said.length === 1 && /^Own contacts paid for: sure 2 openings, 4 credits, 1 members; unsure 1 openings, 3 credits, 1 members\. You opened now also lists \d+ companies for \d+ members\. No credits given back\.$/.test(said[0]) && JSON.stringify((await t.loadState()).ledger) === l0, said);
  process.env.RN_OWN_CONTACT_BACK = "1";
  await start();
  await start();
  process.env.RN_OWN_CONTACT_BACK = "all";
  await start();
  const back = (await t.loadState()).ledger.filter((l) => l.why === "yours");
  check("switched on: the sure ones come back, once ever, and what they opened stays", back.length === 2 && back.reduce((n, l) => n + l.delta, 0) === 4 && back.every((l) => l.memberId === "mem_free") && /Credits given back .*: 4 to 1 members/.test(said.at(-1)!), [back, said.at(-1)]);
  const hist = JSON.stringify(await t.buildView(tok("free")));
  check("their credit history says why", hist.includes("Given back: already in your own contacts"));
  delete process.env.RN_OWN_CONTACT_BACK;
  await t.tableInternals.mutate((s) => void (s.ledger = keep));

  // The words, over what the page holds before anything is opened.
  await t.tableInternals.mutate((s) => void (s.unlocks = Object.fromEntries(Object.entries(s.unlocks).filter(([k]) => !k.endsWith(".email")))));
  const known = (await P.knownView(tok("free"))) as import("../lib/paths/types.ts").KnownView;
  const infos = deriveAll((await t.buildView(tok("free"))).companies);
  const byRec = new Map(known.people.filter((p) => p.record).map((p) => [p.record!, p]));
  const rows = M.withKnown(rowsFor("people", infos), byRec);
  const mine = rows.filter((r) => M.knows(r));
  check("People I know: the chip says their contacts' emails are free, with no price", /Free$/.test(M.emailChip(mine).words) && !/credit/.test(M.emailChip(mine).words) && M.emailChip(mine).open === 0 && mine.length >= 3, [mine.length, M.emailChip(mine)]);
  check("everyone: only the others are counted with the price", M.emailChip(rows).open === rows.filter((r) => !mine.includes(r) && r.p?.cells.email?.s === "locked").length && M.emailChip(rows).open > 0 && /3 credits each/.test(M.emailChip(rows).words), M.emailChip(rows));
  const off = M.ownRows(known.people.map((p) => ({ ...p, record: null })), new Map(infos.map((i) => [i.c.id, i])), new Set());
  check("someone of theirs Merlin has no record of: free too", off.length > 0 && off.filter((r) => M.yourEmail(r)).length > 0 && /Free$/.test(M.emailChip(off).words), M.emailChip(off));
  const vera = mine.find((r) => r.k?.name === PEOPLE[0])!;
  const st = PM.contactState(PM.cardOf({ me: (await t.buildView(tok("free"))).me as never, co: null, p: vera.p, known: vera.k }), "email");
  check("their card: in their own contacts, free", st.k === "have" && /free/.test(PM.contactSub(st, null)), [st, PM.contactSub(st, null)]);
  const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  check("the count runs at a start, after the first pages", /ownContactsStart\(quiet\)/.test(src("lib/table.ts")));
  check("the one unlock button draws their address instead, on every surface that has it", /const yours = useOwnEmail\(/.test(src("app/post/ui.tsx")) && /if \(yours\) return <YourEmail/.test(src("app/post/ui.tsx")));
  check("a run and Open all leave theirs out", /ownEmailNow\(/.test(src("app/post/workbench/RunConfig.tsx")) && /ownEmailNow\(/.test(src("app/post/company/sections/Unlock.tsx")));
}
main()
  .catch((e) => (failed++, console.error(e)))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
