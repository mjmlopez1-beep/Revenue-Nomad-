/**
 * A member's own contacts are free, and a file of guesses learns nothing (lib/ownContacts.ts ownAsked).
 *
 *   npx tsx scripts/test-own-guess.mts      exits 1 on any failure
 *
 * In process, on a made-up seed and state in a temporary folder. Nothing leaves.
 *
 *  1. Ten forms of one person's address in a file: the usual price, with the words anyone else reads. The same through many
 *     uploads, removals, other names on the rows, and what the member's own Claude saved. 30 days later the count starts again.
 *  2. Honest files stay free: a work and a private address, an old and a new employer, two people with one name, short
 *     first names, a big file of one company's staff, one address in an odd form.
 *  3. Google's contacts are free whatever the files hold.
 *  4. A free opening covers the address it opened: a new one on file is locked at the usual price, an undo locks it again, and
 *     one that was paid for still covers a correction. The same for one proved by typing it.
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
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-ownguess-"));
// Each person, and the address another member added for them.
const P: [string, string][] = [
  ["Vera Tran", "vtran@alderbrook.example"], ["Marcus Bell", "marcus.bell@gmail.com"], ["Renee Oduya", "renee@coppervale.example"], ["Dana Whitfield", "dana.whitfield@dunmere.example"],
  ["Elizabeth Madeup", "e.madeup@harborline.example"], ["Omar Sample", "ops7@juniper.example"],
];
const COS = ["Alderbrook Labs", "Birchwell Software", "Coppervale Health", "Dunmere Freight", "Harborline Data", "Juniper Field"];
const who = ["guess", "many", "names", "claude", "honest", "google"];
const tok = (k: string) => `tok-${k}-ownguess-1`;
const add = { id: "mem_add", name: "Ada Openqa", email: "add@example.com", title: "Fractional CFO", token: tok("add") };
const seed = {
  builtAt: ago(30),
  members: [...who.map((k) => ({ id: `mem_${k}`, name: `${k[0].toUpperCase()}${k.slice(1)} Openqa`, email: `${k}@example.com`, title: "Fractional VP Sales", token: tok(k) })), add],
  companies: COS.map((name, k) => ({ id: `c_${k}`, fields: { name, website: `${name.split(" ")[0].toLowerCase()}.example`, industry: "SaaS" } })),
  engagements: COS.map((_, k) => ({ id: `e_${k}`, companyId: `c_${k}`, fields: { source: "Demand scan", function: "Sales", role: "Fractional VP Sales", status: "Open role", type: "Fractional", start: ago(9).slice(0, 7) } })),
  contacts: P.map(([name], k) => ({ id: `p_${k}`, companyId: `c_${k}`, source: "Published engagement", fields: { name, title: "CEO", relationship: "Decision maker" } })),
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const all = seed.members.map((m) => m.id);
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({
  ledger: [], names: {}, conversations: [], connector: { alerts: {}, grants: [] }, verifications: {},
  values: Object.fromEntries(P.map(([, value], k) => [`p_${k}.email`, { value, by: "mem_add", at: ago(20), status: "live" }])),
  unlocks: Object.fromEntries(COS.map((_, k) => [`c_${k}.identity`, all])),
  billing: { members: Object.fromEntries(all.map((id) => [id, { trialStartedAt: ago(40), trialEndsAt: ago(19) }])), events: [], payments: [], ended: [] },
  seen: Object.fromEntries(all.map((id) => [id, ago(1)])), profiles: Object.fromEntries(all.map((id) => [id, { function: "Sales", onboarded: true }])),
}));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "50", RN_LOGO_LOOKUP: "off", RN_ID_SECRET: "ownguess-test-not-real", RN_GOOGLE: "1", RN_DIGEST: "0", RN_BILLING: "1", STRIPE_SECRET_KEY: "sk_test_ownguess", STRIPE_WEBHOOK_SECRET: "whsec_test_ownguess", STRIPE_PRICE_MONTH: "price_month_ownguess", STRIPE_PRICE_YEAR: "price_year_ownguess" });
for (const k of ["RN_PATHS", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "RN_SCAN", "RN_SCAN_TEST"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

async function main() {
  const t = await import("../lib/table.ts");
  const N = await import("../lib/paths/index.ts");
  const Q = await import("../lib/unlockQuote.ts");
  const pub = (id: string) => t.tableInternals.pubId(id);
  const item = (k: number) => ({ entity: "contact" as const, id: pub(`p_${k}`), field: "email" });
  const price = async (m: string, k: number) => (await Q.quoteUnlock(tok(m), [item(k)]))!.cost;
  /** A file, without the day's limit on uploads. */
  const file = async (m: string, rows: [name: string, company: string, email: string][]) => {
    await t.tableInternals.mutate((s) => void ((x) => x && (x.imports = []))((s as unknown as { paths?: Record<string, { imports?: string[] }> }).paths?.[`mem_${m}`]));
    return N.importContacts(tok(m), ["Name,Company,Title,Email", ...rows.map((r) => `${r[0]},${r[1]},CEO,${r[2]}`)].join("\n"));
  };
  const forms = (f: string, l: string, d: string) => [`${f}.${l}`, f, l, `${f}${l}`, `${f[0]}${l}`, `${f}_${l}`, `${f}${l[0]}`, `${l}.${f}`, `${f[0]}.${l}`, `${l}${f[0]}`].map((x) => `${x}@${d}`);
  const free = 0;
  const usual = 3;

  const ten = forms("vera", "tran", "alderbrook.example");
  await file("guess", ten.map((e) => ["Vera Tran", COS[0], e]));
  check("ten forms of one address: the usual price", (await price("guess", 0)) === usual, await price("guess", 0));
  const said = await t.perform(tok("guess"), { type: "unlock", ...item(0) } as never);
  check("opened anyway: 3 credits, in the words of any other", said.message === "Unlocked a person's email for 3 credits.", said.message);
  const marks = JSON.stringify((await t.loadState()).proves ?? []);
  check("what is kept of a try is a mark, never an address", marks.includes("own") && !marks.includes("@"), marks.slice(0, 200));

  // One form an upload, the right one last. Then removed and tried again.
  const wrongFirst = [...ten.filter((e) => e !== P[0][1]).slice(0, 5), P[0][1]];
  const seen: number[] = [];
  for (const e of wrongFirst) {
    await file("many", [["Vera Tran", COS[0], e]]);
    seen.push(await price("many", 0));
    await N.deleteContacts(tok("many")).catch(() => undefined);
  }
  check("one form an upload, removed in between: the price never says", seen.every((x) => x === usual), seen);
  await t.tableInternals.mutate((s) => void (s.proves ?? []).forEach((r) => r.own && r.memberId === "mem_many" && (r.at = ago(31))));
  await file("many", [["Vera Tran", COS[0], P[0][1]]]);
  check("30 days later one address counts as theirs again", (await price("many", 0)) === free);

  await file("names", ten.map((e, i) => [`Zed Row${"abcdefghij"[i]}`, COS[0], e]));
  check("ten forms under made-up names: the usual price", (await price("names", 0)) === usual, await price("names", 0));

  await t.tableInternals.mutate((s) => {
    ((s as unknown as { network: Record<string, unknown> }).network ??= {}).mem_claude = { found: ago(2), claude: { at: ago(2), saves: [], named: [], companies: { c_0: { people: ten.map((e) => ({ key: e, email: e, name: "Vera Tran", src: ["claude"] })) } } } };
    ((s as unknown as { network: Record<string, unknown> }).network ??= {}).mem_google = { found: ago(2), con: { at: ago(2), companies: { c_0: { people: [{ key: P[0][1], email: P[0][1], name: "Vera Tran", src: ["con"] }] } } } };
  });
  check("ten forms saved from their own Claude: the usual price", (await price("claude", 0)) === usual, await price("claude", 0));
  await file("google", ten.map((e) => ["Vera Tran", COS[0], e]));
  check("in their Google contacts: free, whatever their files hold", (await price("google", 0)) === free, await price("google", 0));

  // One honest file: 40 colleagues at each company, and the people themselves as files really hold them.
  const first = ["Alan", "Beth", "Carl", "Dora", "Evan", "Faye", "Glen", "Hana", "Ivan", "June", "Kurt", "Lena", "Milo", "Nora", "Otis", "Page", "Quin", "Rosa", "Seth", "Vera"];
  const last = ["Placeholder", "Tran"];
  const staff = first.flatMap((f) => last.map((l) => [`${f} ${l}`, COS[0], `${f[0]}${l}@alderbrook.example`.toLowerCase()] as [string, string, string])).filter((r) => r[0] !== "Vera Tran");
  await file("honest", [
    ...staff, ["Vera Tran", COS[0], P[0][1]], ["Vera Tran", "", "vera.tran@gmail.com"],
    ["Marcus Bell", "Millbrook AI", "marcus@millbrook.example"], ["Marcus Bell", COS[1], "mbell@birchwell.example"], ["Marcus Bell", "", "Marcus.Bell@gmail.com"],
    ["Renee Oduya", COS[2], "renee@coppervale.example"], ["Renee Oduya", "Pinecrest Labs", "renee.oduya@pinecrest.example"],
    ["Dana Whitfield", COS[3], "dana.whitfield@dunmere.example"], ["Dana Whitfield", COS[3], "dana.whitfield2@dunmere.example"],
    ["Liz Madeup", COS[4], "e.madeup@harborline.example"], ["Omar S.", COS[5], "ops7@juniper.example"],
  ]);
  const what = ["a work and a private address, in a file with 39 colleagues", "two employers and a private address, the private one on Merlin", "an old and a new employer", "two people with one name at one company", "a short first name", "an odd address under half a name"];
  for (const [k, w] of what.entries()) check(`honest: ${w}: free`, (await price("honest", k)) === free, await price("honest", k));
  await file("honest", [["Vera Tran", COS[0], P[0][1]], ["Dana Whitfield", COS[3], "dana.whitfield@dunmere.example"]]);
  check("honest: the file uploaded again, shorter: still free", (await price("honest", 0)) + (await price("honest", 3)) === free);

  // The address on file changes after a free opening.
  const cell = async (m: string, k: number) => (await t.buildView(tok(m), { fresh: true })).companies.flatMap((c) => c.people).find((p) => p.id === pub(`p_${k}`))?.cells.email as { s: string; v?: string } | undefined;
  const now = (k: number, value: string) => t.tableInternals.mutate((s) => void (s.values[`p_${k}.email`] = { ...s.values[`p_${k}.email`], value, at: ago(0) }));
  const act = (m: string, a: unknown) => t.perform(tok(m), a as never, undefined, {} as never) as Promise<{ message: string; undoId?: string }>;
  await act("honest", { type: "unlock", ...item(0) });
  await act("honest", { type: "unlock", ...item(4) });
  await act("google", { type: "unlock", ...item(5) });
  await act("many", { type: "proveContact", id: pub("p_2"), field: "email", value: P[2][1] });
  check("before: the free one, the paid one and the proved one show", (await cell("honest", 0))?.v === P[0][1] && (await cell("google", 5))?.v === P[5][1] && (await cell("many", 2))?.v === P[2][1], [await cell("honest", 0), await cell("google", 5), await cell("many", 2)]);
  await now(0, "V.Tran-new@alderbrook.example");
  await now(5, "omar.new@juniper.example");
  await now(2, "renee.new@coppervale.example");
  const after = await cell("honest", 0);
  check("a new address on file: locked for who opened the old one free", after?.s !== "value" && !JSON.stringify(after).includes("new@"), after);
  check("the same for who proved the old one", (await cell("many", 2))?.s !== "value", await cell("many", 2));
  check("who paid sees the correction", (await cell("google", 5))?.v === "omar.new@juniper.example", await cell("google", 5));
  check("the new one is at the usual price", (await price("honest", 0)) === usual, await price("honest", 0));
  const buy = await act("honest", { type: "unlock", ...item(0) });
  check("bought: it shows, for 3 credits", (await cell("honest", 0))?.v === "V.Tran-new@alderbrook.example" && buy.message === "Unlocked a person's email for 3 credits.", buy.message);
  check("  and there is an undo", !!buy.undoId);
  await act("honest", { type: "undoUnlock", at: (buy as { undo?: string }).undo, undoId: buy.undoId });
  check("undone: locked again", (await cell("honest", 0))?.s !== "value", await cell("honest", 0));
  await act("honest", { type: "unlock", ...item(0) });
  await now(0, "third@alderbrook.example");
  check("bought again: a later correction shows too", (await cell("honest", 0))?.v === "third@alderbrook.example");
  await now(4, "E.Madeup@Harborline.example");
  check("the same address in other capitals stays open", (await cell("honest", 4))?.s === "value", await cell("honest", 4));
}
main()
  .catch((e) => (failed++, console.error(e)))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
