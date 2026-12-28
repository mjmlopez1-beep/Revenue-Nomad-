/**
 * What a member let Merlin send to Anthropic, taken back (lib/policy/yeses.ts, Settings, Privacy; owner, Dec 28, 2026), and what
 * Remove my name takes off members' drafts (lib/table.ts draftsToOff). The policy promises both.
 *
 *   npx tsx scripts/test-yeses.mts      exits 1 on any failure
 *
 * In process, on made-up people. No network, no email.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const dir = mkdtempSync(path.join(tmpdir(), "rn-yeses-"));
const AT = "2026-12-01T10:00:00Z";
const M = (id: string, name: string) => ({ id, name, email: `${id}@merlin-people.co`, title: "Fractional CMO", token: `tok-${id}` });
writeFileSync(
  path.join(dir, "seed.json"),
  JSON.stringify({
    builtAt: "2026-10-01T00:00:00Z", members: [M("m_ana", "Ana Ruiz"), M("m_bo", "Bo Lane")], engagements: [],
    companies: [{ id: "c_fern", fields: { name: "Fernhill Data", website: "fernhill.test", hq: "Austin, TX" } }, { id: "c_oak", fields: { name: "Oakline Works", website: "oakline.test", hq: "Austin, TX" } }],
    contacts: [{ id: "p_dana", companyId: "c_fern", engagementId: null, source: "Member", fields: { name: "Dana Moss", title: "CEO" } }],
  }),
);
const all = (id: string) => ({ [id]: AT });
const item = (id: string, status: string, companyId: string, toName: string) => ({ id, key: id, status, to: "x@fernhill.test", toName, subject: "Hello", body: "Hi", kind: "intro", companyId, pipelineId: null, effect: null, createdAt: AT, approvedAt: null, sendAt: null, sentAt: status === "sent" ? new Date().toISOString() : null });
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    companies: [], engagements: [], contacts: [], values: {}, unlocks: {}, verifications: {}, follows: {}, ledger: [], signals: [], referralPaid: [], reportLog: [], held: [], benchRates: [], notMine: {}, profiles: {}, seen: {}, members: [],
    aiDrafts: { ...all("m_ana"), ...all("m_bo") }, messageAi: all("m_ana"), evidenceAi: all("m_ana"), auditAi: all("m_ana"), money: { m_ana: { agreedAt: AT } },
    outbox: { m_ana: { sent: [], items: [item("a", "draft", "c_fern", "Dana Moss"), item("b", "grant", "c_fern", "Dana Moss"), item("c", "sent", "c_fern", "Dana Moss"), item("d", "scheduled", "c_fern", "Dana Moss"), item("e", "draft", "c_oak", "Dana Moss"), item("f", "draft", "c_fern", "Rae Quill")] } },
  }),
);
for (const k of Object.keys(process.env)) if (/^(RN_|DATABASE_URL|RESEND_|ANTHROPIC)/.test(k)) delete process.env[k];
Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "seed.json"), RN_JOBS: "0", RN_PUBLIC_URL: "https://merlin.example.com", RN_ID_SECRET: "test-id-secret-not-real" });
globalThis.fetch = (async () => {
  throw new Error("no network in this suite");
}) as typeof fetch;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || got === undefined ? "" : `\n      got ${JSON.stringify(got)?.slice(0, 700)}`}`);
};

try {
  const t = await import("../lib/table");
  const Y = await import("../lib/policy/yeses");
  const T = t.tableInternals;
  const yeses = async (id: string) => ((await t.buildView(`tok-${id}`, { fresh: true })).me!.yeses ?? []).join();
  const back = (id: string, y: unknown) => t.perform(`tok-${id}`, { type: "settings", yesBack: y } as never).then((r) => r.message, (e: Error) => `refused: ${e.message}`);

  console.log("\n1. Each yes, taken back");
  check("Settings lists what the member said yes to, and only theirs", (await yeses("m_ana")) === "drafts,messages,evidence,resume,sow" && (await yeses("m_bo")) === "drafts", [await yeses("m_ana"), await yeses("m_bo")]);
  for (const id of Y.YES_IDS) {
    const said = await back("m_ana", id);
    check(`${Y.YES_WORDS[id]}: gone from the list, and Merlin says so`, said === `Taken back: ${Y.YES_WORDS[id]}. Merlin asks again first.` && !(await yeses("m_ana")).split(",").includes(id), said);
  }
  const s = await t.loadState();
  const kept = [s.aiDrafts, s.messageAi, s.evidenceAi, s.auditAi].map((x) => x?.m_ana);
  check("nothing of a yes is kept, and the other member's stands", kept.every((x) => !x) && !s.money?.m_ana?.agreedAt && s.aiDrafts?.m_bo === AT, kept);
  const { agreedAt } = await import("../lib/proposals/draft");
  check("the part that asks reads it as never given", agreedAt(s, "m_ana") === null && agreedAt(s, "m_bo") === AT);
  check("tapped twice: nothing breaks", (await back("m_ana", "drafts"))!.startsWith("Taken back"));
  check("anything else is refused", (await back("m_ana", "constructor"))!.startsWith("refused") && (await back("m_ana", 1))!.startsWith("refused"));
  // A yes kept somewhere new must be on the list too: every record that holds one is named here.
  const src = readFileSync(path.join(ROOT, "lib/table.ts"), "utf8") + readFileSync(path.join(ROOT, "lib/messageState.ts"), "utf8");
  const held = [...new Set([...src.matchAll(/^ {2}(\w*(?:Ai|aiDrafts))\?: Record<string, string>;/gm)].map((m) => m[1]))].sort().join();
  check("every place a yes is kept has a row", held === "aiDrafts,auditAi,evidenceAi,messageAi", held);

  console.log("\n2. Remove my name, in what nobody has sent");
  const key = (co: string, n: string) => `${T.pubId(co)}|${n}`;
  await T.mutate((d: { personDrafts?: unknown }) => {
    d.personDrafts = { m_ana: { [key("c_fern", "dana moss")]: { subject: "a", body: "b", at: AT }, [key("c_fern", "rae quill")]: { subject: "a", body: "b", at: AT }, [key("c_oak", "dana moss")]: { subject: "a", body: "b", at: AT } } };
  });
  await t.nameOffByName("Dana Moss", "Fernhill Data");
  const after = (await t.loadState()) as unknown as { personDrafts: Record<string, Record<string, unknown>>; outbox: Record<string, { items: { id: string }[] }> };
  check("a draft of a note to them is gone; one to someone else, or to that name elsewhere, stays", Object.keys(after.personDrafts.m_ana).sort().join() === [key("c_fern", "rae quill"), key("c_oak", "dana moss")].sort().join(), Object.keys(after.personDrafts.m_ana));
  check("a note nobody approved is gone from the outbox; one approved or sent stays the member's", after.outbox.m_ana.items.map((x) => x.id).join() === "c,d,e,f", after.outbox.m_ana.items.map((x) => x.id));
} catch (e) {
  failed++;
  console.error(e);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
