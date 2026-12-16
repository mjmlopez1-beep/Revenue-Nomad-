/**
 * Home's Late card (owner, Dec 16, 2026): every late row is answered right on the card.
 *
 *   - "Did they reply?" rows: They replied (the deal moves to Replied, its next move worked out again), Not yet (the
 *     follow-up moves SNOOZE_FOLLOW_UP_DAYS out, the deal stays as it is) and Hide this.
 *   - Other late rows: Done (the move it names, done) and Hide this.
 *   - Hide this, and Clear all on the card, are kept on the server per member, deal and move (pipeline.hideLate): still
 *     hidden after a reload, back once the deal's next move changes, and Undo puts them back.
 *   - The connector's my_pipeline leaves a hidden reminder out too (its follow-ups due and the deal's follow_up_due).
 *   - The card: the standard card's padding and headline, "N deals need a next move.", Open the deal a small text link.
 *
 *   npx tsx scripts/test-late-card.mts      exits 1 on any failure
 *
 * In process, on a made-up seed in a temporary data dir, fetch replaced. Every person and company here is made up.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 700)}`}`);
};

const DAY = 86_400_000;
const NOW = Date.now();
const iso = (ms: number) => new Date(NOW + ms).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-latecard-"));
const NAMES = ["Alderwick Tools", "Bramblecove Labs", "Corriedale Health", "Dunmore Freight", "Elmstead Software", "Foxbury Pay"];
const companies = NAMES.map((name, k) => ({ id: `c_${k}`, fields: { name, website: `${name.split(" ")[0].toLowerCase()}.example`, industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } }));
const engagements = companies.map((c) => ({ id: `e_${c.id.slice(2)}`, companyId: c.id, verified: false, fields: { type: "Fractional", status: "Active", end: "Ongoing", start: "2025-01", source: "Member success story", role: "Fractional CRO", function: "Sales" } }));
const members = [{ id: "mem_lat", name: "Lou Late", email: "lou.late@example.com", title: "Fractional VP Sales", token: "tok-lat-late" }];
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify({ builtAt: iso(-60 * DAY), members, companies, engagements, contacts: [] }));
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: Object.fromEntries(companies.map((c) => [`${c.id}.identity`, ["mem_lat"]])),
    seen: { mem_lat: iso(-3_600_000) },
    profiles: { mem_lat: { function: "Sales", onboarded: true, icp: { industries: [], employees: [], revenue: [], countries: [] } } },
  }),
);
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 5).toString("base64"),
  RN_ID_SECRET: "test-id-secret-not-real",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_SCAN_TEST: "1",
});
for (const k of ["RN_FREE_COMPANY", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_RADAR", "RESEND_API_KEY", "RN_BILLING", "RN_GOOGLE", "RN_DIGEST", "RN_ADMIN_EMAILS"]) delete process.env[k];
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

async function main() {
  const T = await import("../lib/table");
  const P = await import("../lib/pipeline");
  const PA = await import("../lib/pipelineActions");
  const M = await import("../app/post/pipeline/model");
  const TOOLS = await import("../lib/mcp/tools");
  const TOK = "tok-lat-late";
  const pub = T.tableInternals.pubId;
  const today = P.dayOf(NOW);
  const act = (a: Record<string, unknown>) => PA.performPipeline(TOK, a as never);
  const refused = async (p: Promise<unknown>) => p.then(() => null, (e: Error) => e.message);
  // A fresh read every time: what a reload of Home gets.
  const view = async () => (await PA.pipelineViewFor(TOK))!;
  const late = async () => {
    const v = await view();
    return M.lateFirst(v.entries, today).filter((r) => M.nextOf(r, today).late > 0).filter((r) => !r.lateOff);
  };
  const idOf = async (k: number) => (await view()).entries.find((e) => e.company === pub(`c_${k}`))!.id;
  const backdate = (k: number, days: number) =>
    T.tableInternals.mutate((s) => {
      const e = s.pipeline!.mem_lat.entries.find((x) => x.companyId === `c_${k}`)!;
      e.due = P.dayOf(NOW - days * DAY);
      e.lastOut = iso(-(days + 4) * DAY);
    });

  // Six deals: four at Sent (asked "Did they reply?", no Gmail here), one at Replied, one at Meeting. All late.
  for (let k = 0; k < 6; k++) await act({ type: "pipeline.sent", companyId: pub(`c_${k}`) });
  await act({ type: "pipeline.move", id: await idOf(4), stage: "replied" });
  await act({ type: "pipeline.move", id: await idOf(5), stage: "meeting" });
  for (let k = 0; k < 6; k++) await backdate(k, 3 + k);
  const L0 = await late();
  check("setup: six late deals, four asking Did they reply?", L0.length === 6 && L0.filter((r) => r.ask).length === 4, L0.map((r) => [r.stage, r.ask]));
  check("setup: an asked row's question reads No reply seen. Did they reply?", M.nextOf(L0.find((r) => r.ask)!, today).title === "No reply seen. Did they reply?");

  /* ---------- They replied ---------- */
  const a = await idOf(0);
  const m1 = await act({ type: "pipeline.move", id: a, stage: "replied" });
  const A = (await view()).entries.find((e) => e.id === a)!;
  check("They replied: the deal moves to Replied, its next move worked out again", A.stage === "replied" && M.nextOf(A, today).title.startsWith("Book a meeting"), { stage: A.stage, due: A.due, m1 });
  check("They replied: the row leaves Late", !(await late()).some((r) => r.id === a));

  /* ---------- Not yet ---------- */
  const b = await idOf(1);
  await act({ type: "pipeline.snooze", id: b });
  const B = (await view()).entries.find((e) => e.id === b)!;
  check(`Not yet: the follow-up moves ${P.SNOOZE_FOLLOW_UP_DAYS} days out and the deal stays at Sent`, B.stage === "sent" && B.due === P.addDays(today, P.SNOOZE_FOLLOW_UP_DAYS), { stage: B.stage, due: B.due });
  check("Not yet: the row leaves Late", !(await late()).some((r) => r.id === b));

  /* ---------- Hide this ---------- */
  const c = await idOf(2);
  const h = await act({ type: "pipeline.hideLate", ids: [c] });
  check("Hide this: said plainly", h.message === "Hidden until its next move changes.", h.message);
  check("Hide this: the row leaves Late, and the deal is unchanged", !(await late()).some((r) => r.id === c) && (await view()).entries.find((e) => e.id === c)!.stage === "sent");
  check("Hide this: still hidden after a reload (kept on the server, not in the browser)", (await view()).entries.find((e) => e.id === c)!.lateOff === true && !(await late()).some((r) => r.id === c));
  const kept = JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8")).pipeline?.mem_lat?.entries?.find((e: { id: string }) => e.id === c)?.lateOff;
  check("Hide this: kept per member, deal and move (stage and due day) on the server", kept === `sent|${P.dayOf(NOW - 5 * DAY)}`, kept);
  const due0 = await PA.dueFollowUpsFor("mem_lat", NOW, "merlin");
  check("Hide this: the follow-ups due leave it out (Home's Needs you today and the connector)", !due0.some((f) => f.entryId === c), due0.map((f) => f.entryId));
  const mp = (await TOOLS.myPipeline({ member: { token: TOK, id: "mem_lat" }, origin: "https://post.example.com" } as never)) as { entries: { entry_id: string; follow_up_due?: string }[]; follow_ups_due: { entry_id: string }[] };
  check("connector: my_pipeline leaves the hidden reminder out", !mp.follow_ups_due.some((f) => f.entry_id === c) && !mp.entries.find((e) => e.entry_id === c)?.follow_up_due, mp.entries.find((e) => e.entry_id === c));
  check("connector: a reminder not hidden is still there", mp.follow_ups_due.some((f) => f.entry_id === (L0.find((r) => r.id !== a && r.id !== b && r.id !== c)?.id ?? "")));
  await backdate(2, 9);
  check("Hide this: a new next move (another due day) shows again", (await late()).some((r) => r.id === c));

  /* ---------- Done (rows that aren't a reply question) ---------- */
  const d = await idOf(4);
  const dn = await act({ type: "pipeline.done", id: d });
  const D = (await view()).entries.find((e) => e.id === d)!;
  check("Done: Book a meeting, done, moves the deal to Meeting", D.stage === "meeting" && dn.message === "Moved to Meeting.", { stage: D.stage, msg: dn.message });
  check("Done: the row leaves Late", !(await late()).some((r) => r.id === d));
  const e5 = await idOf(5);
  await act({ type: "pipeline.done", id: e5 });
  check("Done: Send the proposal, done, moves the deal to Proposal", (await view()).entries.find((e) => e.id === e5)!.stage === "proposal");
  await act({ type: "pipeline.close", id: e5, stage: "lost" });
  check("Done: a closed deal has no move to mark done", (await refused(act({ type: "pipeline.done", id: e5 }))) === "That deal has no move to mark done.");

  /* ---------- Clear all, and Undo ---------- */
  const shown = (await late()).slice(0, 3).map((r) => r.id);
  check("Clear all: rows to clear", shown.length >= 2, shown);
  const ca = await act({ type: "pipeline.hideLate", ids: shown });
  check("Clear all: Late moves hidden.", ca.message === "Late moves hidden.", ca.message);
  check("Clear all: every row shown leaves the card, after a reload too", !(await late()).some((r) => shown.includes(r.id)));
  const un = await act({ type: "pipeline.hideLate", ids: shown, undo: true });
  check("Undo: they come back", un.message === "They're back." && (await late()).filter((r) => shown.includes(r.id)).length === shown.length, un.message);
  check("Hide this: refused for a deal that isn't the member's", (await refused(act({ type: "pipeline.hideLate", ids: ["pl_not_mine"] }))) !== null);

  /* ---------- the card ---------- */
  const src = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
  const HM = src("app/post/ui3/HomeMoves.tsx");
  const card = HM.slice(HM.indexOf("export function LateMoves"), HM.indexOf("/* ---------- Free's day"));
  check("card: They replied, Not yet and Hide this on a reply question; Done and Hide this otherwise", />\s*They replied\s*</.test(card) && />\s*Not yet\s*</.test(card) && />\s*Hide this\s*</.test(card) && />\s*Done\s*</.test(card));
  check("card: the buttons call the server (pipeline.move replied, pipeline.snooze, pipeline.hideLate, pipeline.done)", /type: "pipeline\.move", id: r\.id, stage: "replied"/.test(card) && /type: "pipeline\.snooze"/.test(card) && /type: "pipeline\.hideLate", ids: \[r\.id\]/.test(card) && /type: "pipeline\.done"/.test(card));
  check("card: Open the deal is a small text link, not a fourth big button", /className="hl-open"[^\n]*\n\s*Open the deal\n/.test(card) && !/m-btn[^\n]*\n\s*Open the deal\n/.test(card));
  check("card: Clear all in the footer hides every row shown, with Undo", /hl-foot/.test(card) && /Clear all/.test(card) && /ids: shown\.map/.test(card) && /label: "Undo"/.test(card) && /undo: true/.test(card));
  check("card: the headline names the deals", /"1 deal needs a next move\."/.test(card) && /deals need a next move\./.test(card));
  check("card: Home leaves hidden rows out", /\.filter\(\(r\) => !r\.lateOff\)/.test(src("app/post/ui3/Home.tsx")));
  const css = src("app/post/ui3/pages.css");
  check("card: the standard card's padding and headline (24px, 18px 16px on a phone, 20px headline)", /\.u3p \.h-late \{ padding: 24px; \}/.test(css) && /\.u3p \.h-late \{ padding: 18px 16px; \}/.test(css) && /\.u3p \.h-late h2 \{[^}]*font-size: var\(--m-fs-20\)/.test(css));
  check("card: every button is 1 to 4 words", ["They replied", "Not yet", "Hide this", "Done", "Clear all", "Open the deal"].every((w) => w.split(" ").length <= 4));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
