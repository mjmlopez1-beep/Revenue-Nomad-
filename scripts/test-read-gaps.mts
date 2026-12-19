/**
 * Checks that every note Merlin drafts on the server follows the read (lib/read/theRead.ts), the same way the company
 * page does: lib/paths' company story (lib/table.ts storyCompanyFor) and its route notes, a workflow's draft step
 * (lib/workflows/steps.ts stepDraft) and the connector's draft_outreach with only a company.
 *
 *   npx tsx scripts/test-read-gaps.mts      exits 1 on any failure
 *
 * No private data and no network: a made-up seed and state in a temporary folder, removed at the end. Every person and
 * company here is made up. "Lumenfold" has a Head of Sales and a CEO on file, and posted its first Enterprise Account
 * Executive on its careers page, reporting to the Head of Sales. The read says to approach the Head of Sales.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { noteCareerRoles } from "../lib/read/careers";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1400)}`);
};

const DAY = 86_400_000;
const NOW = Date.now();
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const dir = mkdtempSync(path.join(tmpdir(), "rn-readgaps-"));

const seed = {
  builtAt: ago(30),
  members: [
    { id: "mem_sam", name: "Sam Rivers", email: "sam.rivers@riversco.example", title: "Fractional Sales lead", token: "tok-sam-0001" },
    { id: "mem_bo", name: "Bo Other", email: "bo.other@example.org", title: "Fractional CMO", token: "tok-bo-0001" },
  ],
  companies: [
    { id: "c_lumen", fields: { name: "Lumenfold", website: "lumenfold.example", industry: "SaaS", employees: "11–50", hq: "Austin, TX" } },
    ...Array.from({ length: 6 }, (_, i) => ({ id: `c_fill${i}`, fields: { name: `Filler Works ${i}`, website: `fill${i}.example`, industry: "Retail", employees: "11–50", hq: "Austin, TX" } })),
  ],
  engagements: [{ id: "e_sam_own", companyId: "c_fill0", fields: { source: "Published engagement", function: "Enablement", role: "Fractional Enablement Lead", operator: "Sam Rivers", start: "2024-01", status: "Active", type: "Fractional" } }],
  contacts: [
    { id: "p_lumen_ceo", companyId: "c_lumen", source: "Published engagement", fields: { name: "Rowan Vale", title: "Co-founder & CEO", relationship: "Decision maker" } },
    { id: "p_lumen_hos", companyId: "c_lumen", source: "Published engagement", fields: { name: "Ivo Marsh", title: "Head of Sales", relationship: "Decision maker" } },
  ],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const day = (d: number) => ago(d).slice(0, 10);
const careers = noteCareerRoles(undefined, [{ title: "Enterprise Account Executive", url: "https://boards.example.test/ae", postedAt: day(1), description: "You will report to our Head of Sales and own a territory." }], ago(0)).rec;
const state = {
  ledger: [],
  values: {},
  unlocks: { "c_lumen.identity": ["mem_sam"], "p_lumen_ceo.name": ["mem_sam"], "p_lumen_hos.name": ["mem_sam"], "p_lumen_ceo.title": ["mem_sam"], "p_lumen_hos.title": ["mem_sam"] },
  seen: { mem_sam: ago(1), mem_bo: ago(1) },
  profiles: { mem_sam: { function: "Sales", title: "Fractional Sales lead", onboarded: true }, mem_bo: { function: "Marketing", onboarded: true } },
  names: {},
  careerRoles: { c_lumen: careers },
};
writeFileSync(path.join(dir, "intel.json"), JSON.stringify(state));

Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_ID_SECRET: "test-id-secret-not-real",
});
for (const k of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "RN_SCAN", "RN_BILLING", "RN_BACKUP_S3_ENDPOINT", "RN_SCAN_TEST", "RN_MCP_TEST", "RN_EMAIL_API_URL"]) delete process.env[k];

async function main() {
  const t = await import("../lib/table.ts");
  const seedL = await t.loadSeed();
  const s = await t.loadState();
  const proof = t.storyProofOf(seedL, s, "mem_sam", NOW);

  /* ---------- 1. lib/paths' company story carries the read ---------- */
  console.log("\nThe server's company story (storyCompanyFor) carries the read");
  const seeAll = (id: string) => {
    const p = seed.contacts.find((x) => x.id === id);
    return { name: p?.fields.name ?? null, title: p?.fields.title ?? null };
  };
  const st = t.storyCompanyFor(seedL, s, "c_lumen", "Sales", true, NOW, { see: seeAll, proof, viewer: "mem_sam" });
  const rd = st?.read ?? null;
  check("the story carries the read", !!rd, st);
  check("the read names the Head of Sales, as the company page does", rd?.approach === "leader" && rd.toName === "Ivo Marsh" && rd.leaderName === "Ivo Marsh" && rd.leaderTitle === "Head of Sales", rd);
  check("the read opens with the careers page's posting and takes the note", !!rd?.opener && /Enterprise Account Executive/.test(rd.opener) && rd.takes, rd?.opener);
  check("the read's offer is the matrix's need (a playbook before the rep starts)", /playbook/.test(rd?.offer ?? ""), rd?.offer);
  const old = t.storyCompanyFor(seedL, s, "c_lumen", "Sales", true, NOW);
  check("without the member's eyes and proof, no read (as before)", !!old && !old.read);
  // Names as the member may see them: a viewer who can't see the names gets the seat, never the person.
  const hid = t.storyCompanyFor(seedL, s, "c_lumen", "Sales", true, NOW, { see: () => ({ name: null, title: "Head of Sales" }), proof: null });
  check("a name the member can't see stays out of the read", !!hid?.read && hid.read.toName === null && hid.read.leaderName === null && hid.read.leaderTitle === "Head of Sales" && !/Ivo|Rowan/.test(JSON.stringify(hid)), hid?.read);
  const locked = t.storyCompanyFor(seedL, s, "c_lumen", "Sales", false, NOW, { see: () => ({ name: null, title: null }), proof: null });
  check("a locked company's story never names it", !!locked && !/Lumenfold/.test(JSON.stringify(locked)), locked);

  /* ---------- 2. the route notes on Your way in follow it ---------- */
  console.log("\nThe route notes (lib/paths) follow the read");
  const W = await import("../lib/paths/ways.ts");
  const pub = (id: string) => t.tableInternals.pubId(id);
  const way = (await W.wayIn("tok-sam-0001", pub("c_lumen"))) as import("../lib/paths/types.ts").WayInView;
  const notes = (way.routes ?? []).flatMap((r) => r.steps.map((x) => x.note).filter((n): n is NonNullable<typeof n> => !!n));
  if (process.env.SHOW) for (const n of notes) console.log(`--- to ${n.to}: ${n.subject}\n${n.body}`);
  check("a route note is drafted", notes.length > 0, way.routes?.map((r) => [r.short, r.steps.map((x) => x.title)]));
  const direct = notes.find((n) => /I saw you posted/.test(n.body)) ?? null;
  check("the note opens with the read's signal and offers what the read says they need", !!direct && /Enterprise Account Executive/.test(direct.body) && /playbook/.test(direct.body), notes.map((n) => n.body));
  check("a note to someone else asks to be pointed to the Head of Sales", notes.filter((n) => /^Rowan/.test(n.to)).every((n) => /If Ivo owns this/.test(n.body)), notes.map((n) => [n.to, n.body]));
  check("no note has an em dash or names a professional network", notes.every((n) => !/\u2014/.test(n.body) && !/linkedin/i.test(n.body)));

  /* ---------- 3. a workflow's draft step follows it ---------- */
  console.log("\nA workflow's draft step follows the read");
  const steps = await import("../lib/workflows/steps.ts");
  const sam = s.members.find((m: { id: string }) => m.id === "mem_sam") ?? seedL.members.find((m: { id: string }) => m.id === "mem_sam");
  const d1 = await steps.stepDraft(s, sam as never, "role", "Lumenfold", "Sales", null, "c_lumen");
  if (process.env.SHOW) console.log(d1.body);
  check("with nobody named, the step writes to the read's person", /^Hi Ivo,/.test(d1.body), d1);
  check("the step's note follows the read (its signal and its need)", /Enterprise Account Executive/.test(d1.body) && /playbook/.test(d1.body), d1.body);
  const d2 = await steps.stepDraft(s, sam as never, "role", "Lumenfold", "Sales", "Rowan Vale", "c_lumen");
  check("a decider passed in gives way to the read's person, as the page's note does", /^Hi Ivo,/.test(d2.body), d2.body);

  /* ---------- 4. the connector's draft_outreach with only a company ---------- */
  console.log("\nThe connector's draft_outreach follows the read");
  const J = await import("../lib/mcp/jobs.ts");
  const out = (await J.draftOutreach({ member: sam as never, origin: "https://post.example.com" } as never, { company: pub("c_lumen") })) as { draft?: { body?: string } | null; to?: unknown };
  const body = JSON.stringify(out);
  check("draft_outreach with only a company writes to the read's person", /Hi Ivo/.test(body), body.slice(0, 600));

  /* ---------- 5. the code paths ---------- */
  const ways = readFileSync(new URL("../lib/paths/ways.ts", import.meta.url), "utf8");
  check("lib/paths builds its story with the read", /storyCompanyFor\(cx\.seed, cx\.s, companyId, cx\.fn, !!companyName, cx\.nowMs, \{ see: \(id\) => personOf\(cx, id\), proof/.test(ways));
}

try {
  await main();
} catch (e) {
  failed++;
  console.log(`FAIL the suite stopped: ${(e as Error).stack ?? e}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${failed ? "FAILED" : "ok"} read-gaps: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
