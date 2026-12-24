/**
 * The start-up count before the claim change (lib/seatCount.ts, lib/warm.ts): right on a made-up world, counts only, and it
 * changes nothing: every member's view, the directory and the saved state are the same before and after.
 *
 *   npx tsx scripts/test-seat-count.mts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : `: ${JSON.stringify(detail)?.slice(0, 400)}`}`);
};
const dir = mkdtempSync(path.join(tmpdir(), "rn-seat-count-"));
const ago = (d: number) => new Date(Date.now() - d * 864e5).toISOString();
const MANY = 6000;
const key = (n: number) => `p_${String(n).padStart(20, "0")}`;
const seat = (id: string, companyId: string, operator: string, k: string | null, source = "Seat scan") => ({
  id, companyId, verified: false, ...(k ? { holderKey: k } : {}), ...(source === "Seat scan" ? { holderFrom: "public profile" } : {}),
  fields: { source, operator, role: "Fractional CFO", function: "Finance", type: "Fractional", start: "2024-01", status: "Active", end: "Ongoing" },
});
const letters = (n: number) => [...String(n)].map((c) => "abcdefghij"[Number(c)]).join("");
const companies = Array.from({ length: MANY / 2 }, (_, i) => ({ id: `c_${i}`, fields: { name: `Alderbrook ${letters(i)}`, website: `co${i}.example`, industry: "SaaS", hq: "Denver, CO" } }));
const engagements = [
  seat("e_noa_1", "c_1", "Noa Fennick", key(1)), seat("e_noa_2", "c_2", "Noa Fennick", key(1)),
  seat("e_ira_1", "c_3", "Ira Vantress", key(2)), seat("e_ira_2", "c_4", "Ira Vantress", key(2)), seat("e_ira_3", "c_5", "Ira Vantress", key(2)),
  seat("e_kit_1", "c_6", "Kit Marlowe", key(3)),
  seat("e_uma_1", "c_7", "Uma Castell", null, "Member success story"),
  seat("e_wes_1", "c_8", "Wes Orland", key(4)),
  ...Array.from({ length: MANY }, (_, i) => seat(`e_x${i}`, `c_${20 + (i % (companies.length - 20))}`, `Rowan Q${letters(i)}`, key(100 + i))),
];
const J = (id: string, name: string, email: string, more = {}) => ({ id, name, email, title: "", token: `tok-${id}`, at: ago(5), ipHash: id.padEnd(16, "0").slice(0, 16), proven: true, ...more });
const members = [
  J("j_noa", "Noa Fennick", "noa@fennickco.test"), // The address on file: kept.
  J("j_ira", "Ira Vantress", "ira@mailbox.test"), // The name alone: three seats asked about again.
  J("j_kit", "Kit Marlowe", "kit@marlowe.test", { proven: false }), // The address on file, never proven to be theirs: asked.
  J("j_uma", "Uma Castell", "uma@mailbox.test"), // Merlin's own records name them: kept.
  J("j_wes", "Wes Orland", "wes@mailbox.test"), // Two members with one name: the seat is on neither card today, so in neither count.
  J("j_wes2", "Wes Orland", "orland@mailbox.test"),
  J("j_new", "Tam Weller", "tam@mailbox.test"),
];
writeFileSync(path.join(dir, "seed.json"), JSON.stringify({ builtAt: ago(30), members: [], companies, engagements, contacts: [] }));
writeFileSync(path.join(dir, "intel.json"), JSON.stringify({
  ledger: [], values: {}, unlocks: {}, notMine: {}, members,
  seen: Object.fromEntries(members.map((m) => [m.id, ago(1)])),
  profiles: Object.fromEntries(members.map((m) => [m.id, { onboarded: true, fractionals: true }])),
  ownEmails: { [key(1)]: { email: "noa@fennickco.test", site: "fennickco.test", at: ago(9) }, [key(3)]: { email: "kit@marlowe.test", site: "marlowe.test", at: ago(9) } },
}));
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_INTEL_SEED_KEY: Buffer.alloc(32, 7).toString("base64"), RN_LOGO_LOOKUP: "off", RN_SCAN_TEST: "1", RN_DIGEST: "0" });
for (const k of ["RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RESEND_API_KEY"]) delete process.env[k];

async function main() {
  const t = await import("../lib/table");
  const { seatKeepCounts, seatCountLine } = await import("../lib/seatCount");
  const fr = await import("../lib/fractionals");
  const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]);
  const toks = members.map((m) => m.token);
  const strip = (v: unknown) => JSON.stringify(v, (k, x) => (/^(now|at|generatedAt|servedAt|ms)$/.test(k) ? undefined : x));
  const all = async () => {
    const out: string[] = [];
    for (const tok of toks) {
      const me = t.memberByToken(seed, tok, await t.loadState())!;
      out.push(strip(await t.buildView(tok)), strip(fr.fractionalRecords(seed, await t.loadState(), me)));
    }
    return out;
  };
  await all();
  const views = await all();
  const state = JSON.stringify(s);
  const t0 = performance.now();
  const k = seatKeepCounts(seed, s);
  const ms = performance.now() - t0;
  check("kept: the member with the address on file, and the one Merlin's records name; asked: the two the name alone matches, four seats", JSON.stringify(k) === JSON.stringify({ keep: 2, byEmail: 1, asked: 2, askedSeats: 4 }), k);
  check(`quick with ${engagements.length.toLocaleString("en-US")} seats on file (under 250 ms)`, ms < 250, ms);
  check("the state is as it was, to the letter", JSON.stringify(await t.loadState()) === state);
  const after = await all();
  check("every member's view and directory is as it was", after.length === views.length && after.every((v, i) => v === views[i]), after.map((v, i) => v === views[i]));
  const line = seatCountLine(k, ms);
  check("the line is counts only: no name, address or id", !/@|Noa|Ira|Kit|Uma|j_|e_|c_|p_/.test(line) && /2 members would keep their seats \(1 by the email on file\); 2 members would be asked again about 4 seats/.test(line), line);

  // The start: said once the start is over, and nothing waits for it.
  const warm = readFileSync(path.join(process.cwd(), "lib/warm.ts"), "utf8");
  check("counted only after the start is done", warm.indexOf("warm.done = true") < warm.indexOf('import("./seatCount")') && /await quiet\(\);\n\s*const \{ seatCountLine/.test(warm));
  const said: string[] = [];
  const log = console.log;
  console.log = (...a: unknown[]) => void said.push(a.join(" "));
  const w = await import("../lib/warm");
  w.startWarm();
  for (let i = 0; i < 600 && !said.some((x) => x.startsWith("seat claims")); i++) await new Promise((r) => setTimeout(r, 100));
  console.log = log;
  const at = (p: string) => said.findIndex((x) => x.startsWith(p));
  check("the start says it once, after its own line", said.filter((x) => x.startsWith("seat claims")).length === 1 && at("warm:") >= 0 && at("warm:") < at("seat claims"), said);
  log(`${said[at("warm:")]}\n${said[at("seat claims")]}`);
}
main()
  .catch((e) => (failures++, console.log("FAIL the suite stopped", e)))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passes} passed, ${failures} failed`);
    process.exit(failures ? 1 : 0);
  });
