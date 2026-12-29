/**
 * What a member let Merlin send to Anthropic, taken back (lib/policy/yeses.ts, Settings, Privacy; owner, Dec 28, 2026), and what
 * Remove my name takes off members' drafts (lib/table.ts draftsToOff). The policy promises both.
 *
 *   npx tsx scripts/test-yeses.mts      exits 1 on any failure
 *
 * In process, on made-up people. No network, no email.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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
    aiDrafts: { ...all("m_ana"), ...all("m_bo") }, workflowAi: all("m_ana"), messageAi: all("m_ana"), evidenceAi: all("m_ana"), auditAi: all("m_ana"), money: { m_ana: { agreedAt: AT } },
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
  check("Settings lists what the member said yes to, and only theirs", (await yeses("m_ana")) === "drafts,workflows,messages,evidence,resume,sow" && (await yeses("m_bo")) === "drafts", [await yeses("m_ana"), await yeses("m_bo")]);
  for (const id of Y.YES_IDS) {
    const said = await back("m_ana", id);
    check(`${Y.YES_WORDS[id]}: gone from the list, and Merlin says so`, said === `Taken back: ${Y.YES_WORDS[id]}.${id === "resume" ? "" : " Merlin asks again first."}` && !(await yeses("m_ana")).split(",").includes(id), said);
  }
  const s = await t.loadState();
  const kept = [s.aiDrafts, s.workflowAi, s.messageAi, s.evidenceAi, s.auditAi].map((x) => x?.m_ana);
  check("nothing of a yes is kept, and the other member's stands", kept.every((x) => !x) && !s.money?.m_ana?.agreedAt && s.aiDrafts?.m_bo === AT, kept);
  const { agreedAt } = await import("../lib/proposals/draft");
  check("the part that asks reads it as never given", agreedAt(s, "m_ana") === null);
  check("with the last one gone the page is told there are none, so no row stays on screen", JSON.stringify((await t.buildView("tok-m_ana", { fresh: true })).me!.yeses) === "[]");
  check("tapped twice: nothing breaks", (await back("m_ana", "drafts"))!.startsWith("Taken back"));
  check("anything else is refused", (await back("m_ana", "constructor"))!.startsWith("refused") && (await back("m_ana", 1))!.startsWith("refused"));
  // A yes kept somewhere new must be on the list too: every record that holds one is named here.
  const src = readFileSync(path.join(ROOT, "lib/table.ts"), "utf8") + readFileSync(path.join(ROOT, "lib/messageState.ts"), "utf8");
  const held = [...new Set([...src.matchAll(/^ {2}(\w*(?:Ai|aiDrafts))\?: Record<string, string>;/gm)].map((m) => m[1]))].sort().join();
  check("every place a yes is kept has a row", held === "aiDrafts,auditAi,evidenceAi,messageAi,workflowAi", held);

  console.log("\n2. A yes from before the words named Anthropic");
  const again = async (id: string) => ((await t.buildView(`tok-${id}`, { fresh: true })).me!.yesesAgain ?? []).join();
  check("it is kept and on the list, but counts for no new request: the next use asks once more", (await yeses("m_bo")) === "drafts" && (await again("m_bo")) === "drafts" && agreedAt(s, "m_bo") === null && !Y.saysWho(AT) && !Y.saysWho(undefined));
  const D = await import("../lib/proposals/draft");
  await T.mutate((d: never) => void Object.assign(d, { evidenceAi: all("m_bo"), messageAi: all("m_bo"), auditAi: all("m_bo") }));
  const { messageAiView } = await import("../lib/messagesAi");
  check("replies ask again too. A resume has no next use to ask at, and every one still shows with its own way back", (await yeses("m_bo")) === "drafts,messages,evidence,resume" && !(await messageAiView("tok-m_bo")).agreed && (await again("m_bo")) === "drafts,messages,evidence", await again("m_bo"));
  const wf = async (id: string) => Y.workflowsYes(await t.loadState(), id);
  const { aiReadOpen, needsYes } = await import("../lib/calls/read");
  const AI = { RN_AI_DRAFTS: "1", ANTHROPIC_API_KEY: "made-up-key", RN_AI_MODEL: "made-up" };
  const asks = async (id: string) => {
    Object.assign(process.env, AI);
    try {
      return (await t.buildView(`tok-${id}`, { fresh: true })).me!.workflowsAsk;
    } finally {
      for (const k of Object.keys(AI)) delete process.env[k];
    }
  };
  check("Workflows asks once more of someone whose one yes stood for both, plainly of anyone else, and of no one while Merlin can't write", (await asks("m_bo")) === "again" && (await asks("m_ana")) === "new" && !(await t.buildView("tok-m_bo", { fresh: true })).me!.workflowsAsk);
  await D.agreeToAi("tok-m_ana");
  const own = T.closeNow;
  try {
    (T as { closeNow: unknown }).closeNow = () => true;
    Object.assign(process.env, AI);
    const st = await t.loadState();
    check("a yes on a proposal lets no workflow send a word, a call's transcript included: its steps say what is missing", !!agreedAt(st, "m_ana") && !(await wf("m_ana")) && !aiReadOpen(st, "m_ana") && needsYes(st, "m_ana"));
  } finally {
    (T as { closeNow: unknown }).closeNow = own;
    for (const k of Object.keys(AI)) delete process.env[k];
  }
  await back("m_ana", "drafts");
  check("a yes on Workflows is for workflows alone: every other use still asks", (await t.perform("tok-m_bo", { type: "settings", yesAgain: Y.ASKED.workflows } as never)).message === "Merlin writes for your workflows." && (await wf("m_bo")) && agreedAt(await t.loadState(), "m_bo") === null && (await asks("m_bo")) === null && (await again("m_bo")) === "drafts,messages,evidence" && (await yeses("m_bo")) === "drafts,workflows,messages,evidence,resume");
  check("the name of a proposal's words is no yes for workflows", /Refresh the page/.test(await t.perform("tok-m_ana", { type: "settings", yesAgain: Y.ASKED.drafts } as never).then(() => "taken", (e: Error) => e.message)) && !(await wf("m_ana")));
  const was = (await t.loadState()).workflowAi!.m_bo;
  await t.perform("tok-m_bo", { type: "settings", yesAgain: Y.ASKED.workflows } as never);
  const plain = await t.perform("tok-m_ana", { type: "settings", yesAgain: true } as never).then(() => "taken", (e: Error) => e.message);
  check("tapped twice: nothing changes. A plain yes, from a page opened before these words, is not taken, and says what to do", (await t.loadState()).workflowAi!.m_bo === was && !(await wf("m_ana")) && /Refresh the page/.test(plain), plain);
  await t.perform("tok-m_ana", { type: "settings", yesAgain: Y.ASKED.workflows } as never);
  check("taken back somewhere else while the card is on screen, then tapped: it is a yes to the words shown", await wf("m_ana"));
  await back("m_ana", "workflows");
  check("each is taken back alone: workflows, and the old one for proposals stays on the list", (await back("m_bo", "workflows")).startsWith("Taken back") && !(await wf("m_bo")) && (await yeses("m_bo")) === "drafts,messages,evidence,resume");
  const words = [D.AI_CONSENT, (await import("../lib/evidence/draft")).AI_CONSENT_CASE, (await import("../lib/messagesAi")).MESSAGE_AI_CONSENT, (await import("../lib/proposals/change")).CHANGE_CONSENT];
  check("every line a yes is given to says who gets it", words.every((x) => /\bsends?\b.* to Anthropic/.test(x)), words);
  // The same yes is given on these screens, each with its own line beside the box.
  const beside = ["app/post/ChangeIt.tsx", "app/post/ProposalStart.tsx", "app/post/Proposals.tsx", "app/post/proposalsPage/LearnTemplate.tsx", "app/post/proposals3/MerlinOk.tsx"].filter((f) => !/\bsends?\b[^"<]* to Anthropic/.test(readFileSync(path.join(ROOT, f), "utf8")));
  check("...and so does the line beside each box", !beside.length, beside);
  // Nothing may read or write one of these any other way: a yes to the old words would count again.
  const libs = (readdirSync(path.join(ROOT, "lib"), { recursive: true }) as string[]).filter((f) => f.endsWith(".ts") && f !== "policy/yeses.ts");
  const loose = libs.flatMap((f) => readFileSync(path.join(ROOT, "lib", f), "utf8").split("\n").filter((l) => /(!!|if \(!)\w+\.(aiDrafts|workflowAi|messageAi|evidenceAi|auditAi)\?\.\[|\b(aiDrafts|workflowAi|messageAi|evidenceAi|auditAi) \?\?= \{\}\)\[[^\]]*\] (\?\?=|= (?!yesNow))/.test(l)).map((l) => `${f}: ${l.trim().slice(0, 90)}`));
  check("no other code takes an old yes as given", !loose.length, loose);

  console.log("\n2a. A resume goes to nobody");
  const app = (readdirSync(ROOT + "/app", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(path.join(ROOT, "app", f), "utf8"));
  check("no address takes one, no code records that yes or counts it, and no page asks for it", !existsSync(path.join(ROOT, "app/api/onboard")) && !app.some((x) => /api\/onboard\b/.test(x)) && !("resume" in Y.ASKED) && !libs.some((f) => /\.auditAi\b/.test(readFileSync(path.join(ROOT, "lib", f), "utf8").replace(/^\s*del\(s\.auditAi\);$/m, ""))));
  check("Settings has the row only for a member who said yes: it is on the list of theirs and no one else's", Y.yesesOf({ auditAi: { a: AT } } as never, "a").join() === "resume" && !Y.yesesOf({ auditAi: { a: AT } } as never, "b").length && /\(me\.yeses \?\? \[\]\)\.map\(\(y\)/.test(readFileSync(path.join(ROOT, "app/post/settings/SettingsPage.tsx"), "utf8")));

  console.log("\n2b. Which words a page showed");
  check("only the name of the words shown now is a yes, for its own use only", (Object.keys(Y.ASKED) as (keyof typeof Y.ASKED)[]).every((id) => Y.saidYes(id, Y.ASKED[id]) && ![true, "1", "yes", undefined, null, "drafts-1", ...Object.values(Y.ASKED).filter((x) => x !== Y.ASKED[id])].some((x) => Y.saidYes(id, x))));
  const at = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
  const servers = ["lib/table.ts", "lib/proposals/draft.ts", "lib/proposals/change.ts", "lib/proposals/quick.ts", "lib/proposals/learn.ts", "lib/proposals/p3/ai.ts", "lib/proposals/p3/server.ts", "lib/messagesAi.ts", "lib/evidence/store.ts"];
  const loosely = servers.filter((f) => !/saidYes\("/.test(at(f)) || /agree\s*[!=]==\s*true/.test(at(f)));
  check("every place that records one asks saidYes, and none takes a plain true", !loosely.length, loosely);
  const pages = (readdirSync(path.join(ROOT, "app"), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
  const always = pages.filter((f) => /\bagree: true\b|yesAgain: true\b|op: "agree_ai"/.test(at(`app/${f}`)));
  check("no page sends a plain yes, and no request records one by itself", !always.length && !pages.some((f) => /case "agree_ai"|b\.op === "agree"/.test(at(`app/${f}`))), always);
  const shows: [string, RegExp][] = [
    ["app/post/ChangeIt.tsx", /end\.status === 428\) return setAsked\(true\)/],
    ["app/post/ProposalStart.tsx", /end\.status === 428\) return setAsked\(true\), setUseAi\(false\)/],
    ["app/post/Proposals.tsx", /end\.status === 428\) \{[\s\S]{0,140}setAiNow\("consent"\)/],
    ["app/post/messages/Composer.tsx", /r\.status === 428\) return setConsent\(true\)/],
    ["app/post/proposalsPage/LearnTemplate.tsx", /\.ask && !asked\) setAsked\(true\)/],
    ["app/post/proposals3/builder/Builder.tsx", /r\.status === 428\) return setAsked\(true\), setAgree\(false\)[\s\S]*r\.status === 428\) return setAsked\(true\), setOk\(false\)/],
    ["app/post/proposals3/library/Library.tsx", /r === "ask"\) return setAsked\(true\), setOk\(false\)/],
  ];
  const err = shows.filter(([f, re]) => !re.test(at(f))).map(([f]) => f);
  check("a yes taken back in another tab: each page shows its box again, unticked, not only an error", !err.length, err);
  check("the yes for SOWs goes with the files on the page when it was tapped, not with one picked later", /if \(f\.yes\) body\.append\("agree", "1"\)/.test(at("app/post/ui3/work/money/sowStore.ts")));

  console.log("\n3. Remove my name, in what nobody has sent");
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
