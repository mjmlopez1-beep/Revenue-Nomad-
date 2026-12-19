/**
 * Checks of Proposals and Contracts held back (owner, Dec 15, 2026, lib/soon.ts): "I don't want anyone to be able
 * to get into those pages." Both switches off (RN_PROPOSALS and RN_CONTRACTS_OPEN), as in production:
 *
 *   npx tsx scripts/test-soon.mts      exits 1 on any failure
 *
 *  1. An admin and a member both see Coming soon: soonList, soonFor, Me.soon, the rail's "Coming soon" pills.
 *  2. The Coming soon page: the pill, the product's name as the headline, one line of 12 words or fewer, at most
 *     3 tiles, the button, and "You're on the list" once asked.
 *  3. A beta request is kept once per member and product, with its time; tapping again changes nothing; the
 *     admin's Beta waitlist counts it.
 *  4. The APIs that make, change or send refuse (Proposals, rebuilt Proposals, documents, Contracts), for the
 *     admin too; the MCP tools refuse with a plain "Coming soon".
 *  5. A contract sent before stays signable: the client's link (/api/sign) and its PDF still answer.
 *  6. The plans and the trial emails don't sell proposals or contracts.
 *
 * No network and no private data: a made-up seed and state in a temporary folder, removed at the end.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import Module, { register } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 700)}`);
};

const DAY = 86_400_000;
const dir = mkdtempSync(path.join(tmpdir(), "rn-soon2-"));
const now = Date.now();
const at = (ms: number) => new Date(now + ms).toISOString();
const seed = {
  builtAt: at(-30 * DAY),
  members: [
    { id: "mem_pia", name: "Pia Prosper", email: "pia.prosper@example.com", title: "Fractional CMO", token: "tok-pia-soon2" },
    { id: "mem_ada", name: "Ada Admin", email: "ada.admin@example.com", title: "Fractional CTO", token: "tok-ada-soon2" },
  ],
  companies: [{ id: "c_lark", fields: { name: "Larkspur Freight", website: "larkspur.example", industry: "Logistics", employees: "51–200" } }],
  engagements: [],
  contacts: [],
};
writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
const paid = { paidSince: at(-40 * DAY), proUntil: at(20 * DAY), tier: "pro", interval: "month", subscriptionId: "sub_x", customerId: "cus_x", subStatus: "active" };
writeFileSync(
  path.join(dir, "intel.json"),
  JSON.stringify({
    ledger: [],
    values: {},
    unlocks: {},
    seen: { mem_pia: at(0), mem_ada: at(0) },
    profiles: { mem_pia: { function: "Marketing", onboarded: true }, mem_ada: { function: "Technology", onboarded: true } },
    billing: { members: { mem_pia: { ...paid, subscriptionId: "sub_pia" }, mem_ada: { ...paid, subscriptionId: "sub_ada" } }, events: [], payments: [], ended: [] },
  }),
);
for (const k of ["RN_DIGEST", "RN_SCAN", "RN_REQUIRE_SEED", "RN_BACKUP_S3_ENDPOINT", "RN_SOON", "RN_CLOSE_HIDDEN", "RN_ULTRA", "RN_GOOGLE", "RN_AI_DRAFTS"]) delete process.env[k];
Object.assign(process.env, {
  RN_DATA_DIR: dir,
  RN_INTEL_SEED: path.join(dir, "intel-seed.json"),
  RN_INTEL_SEED_KEY: Buffer.alloc(32, 9).toString("base64"),
  RN_ID_SECRET: "test-id-secret-soon2",
  RN_STARTER_CREDITS: "25",
  RN_PUBLIC_URL: "https://post.example.com",
  RN_LOGO_LOOKUP: "off",
  RN_FREE_COMPANY: "off",
  RN_ADMIN_EMAILS: "ada.admin@example.com",
  RN_PROPOSALS: "",
  RN_CONTRACTS_OPEN: "",
  RN_CONTRACTS2: "on",
  RESEND_API_KEY: "test-key-soon2",
  RN_EMAIL_FROM: "Merlin <post@example.com>",
  RN_EMAIL_API_URL: "http://127.0.0.1:9/fake-email",
});
globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;

const BASE = "https://post.example.com";
const PIA = "tok-pia-soon2";
const ADA = "tok-ada-soon2";
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
/** Selling words: anything that offers proposals, contracts or e-signature. */
const SELLS = /proposal|contract|e-?signature|for signature|signed online|signing/i;

async function main() {
  const So = await import("../lib/soon.ts");
  const t = await import("../lib/table.ts");
  const { NextRequest } = await import("next/server");

  /* ================= 1. everyone sees Coming soon ================= */
  console.log("\n1. Coming soon for everyone");
  check("both switches off: Proposals and Contracts are soon for all", So.soonForAll("proposals") && So.soonForAll("contracts") && !So.soonForAll("evidence"));
  for (const [who, email] of [["a member", "pia.prosper@example.com"], ["an admin", "ada.admin@example.com"]] as const) {
    check(`${who}: soonFor proposals and contracts`, So.soonFor("proposals", email) && So.soonFor("contracts", email));
  }
  const pia = (await t.buildView(PIA)).me!;
  const ada = (await t.buildView(ADA)).me!;
  check("Me.soon for the member lists both", !!pia.soon && pia.soon.keys.includes("proposals") && pia.soon.keys.includes("contracts"), pia.soon);
  check("Me.soon for the admin lists both too", !!ada.soon && ada.soon.keys.includes("proposals") && ada.soon.keys.includes("contracts"), ada.soon);
  const nm = await import("../app/post/navModel.ts");
  type In2 = Parameters<typeof nm.navItems2>[0];
  const in2 = (soon: In2["soon"], admin: boolean): In2 =>
    ({
      page: "today",
      recordType: "companies",
      tab: "all",
      hrefs: { today: "/", companies: "/?p=table", engagements: "/?t=seats", people: "/?t=people", hiring: "/?v=hiring&t=seats", find: "/?p=find", contracts: "/?p=contracts", page: (p: string) => (p === "today" ? "/" : `/?p=${p}`) },
      admin,
      close: true,
      network: true,
      totals: { companies: 1, engagements: 0, people: 0 },
      hiringN: 0,
      unread: 0,
      credits: 25,
      soon,
    }) as unknown as In2;
  for (const [who, me, admin] of [["member", pia, false], ["admin", ada, true]] as const) {
    const items = nm.navItems2(in2(me.soon?.keys, admin));
    const p = items.find((i) => i.key === "proposals");
    const c = items.find((i) => i.key === "contracts");
    check(`the rail (${who}): Proposals and Contracts keep their names, tagged Coming soon, opening their page`, p?.label === "Proposals" && c?.label === "Contracts" && p?.pill?.text === "Coming soon" && c?.pill?.text === "Coming soon" && !p?.count && p.href.includes("p=proposals") && c.href.includes("p=contracts"), [p, c]);
  }
  const navOld = nm.navItems({ page: "today", soon: pia.soon?.keys, recordType: "companies", tab: "all", currentView: null, hrefs: { today: "/", companies: "/", engagements: "/", people: "/", hiring: "/", following: "/", page: (p) => `/?p=${p}` }, admin: false, network: false, unread: 0, radarNew: 0, totals: null, hiringN: null, followingN: null, seatsMissing: null, credits: 0, views: [], inviteBonus: 10 } as never);
  check("the older rail: Proposals tagged Coming soon", navOld.find((i) => i.key === "proposals")?.hint === "Coming soon");

  /* ================= 2. the page ================= */
  console.log("\n2. The Coming soon page");
  const React = (await import("react")).default;
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { ComingSoon } = await import("../app/post/ComingSoon.tsx");
  for (const k of ["proposals", "contracts"] as const) {
    const pg = So.SOON_PAGE[k];
    check(`${pg.name}: one line of 12 words or fewer, at most 3 tiles, no em dash, no "we"`, words(pg.does) <= 12 && pg.tiles.length <= 3 && pg.tiles.length > 0 && !/—/.test(JSON.stringify(pg)) && !/\bwe\b|\bAI\b/i.test(JSON.stringify(pg)), pg);
    const html = renderToStaticMarkup(React.createElement(ComingSoon, { k, me: pia }));
    check(`${pg.name}: the gold pill, the name as the headline, the tiles and the button`, html.includes("data-soon-tag") && html.includes(`<em>${pg.name}</em>`) && (html.match(/<li[ >]/g) ?? []).length === pg.tiles.length && html.includes("data-soon-ask") && html.includes(So.SOON_ASK) && !html.includes("data-soon-on-list"), html.slice(0, 400));
    const asked = { ...pia, soon: { ...pia.soon!, beta: [k] } };
    const html2 = renderToStaticMarkup(React.createElement(ComingSoon, { k, me: asked }));
    check(`${pg.name}: once asked, the button's place says the member is on the list`, html2.includes("data-soon-on-list") && html2.includes("You&#x27;re on the list") && !html2.includes("data-soon-ask"));
  }
  const tp = readFileSync(path.join(process.cwd(), "app/post/TradingPost.tsx"), "utf8");
  check("a direct link to either page draws its Coming soon page (TradingPost)", /<ComingSoon key=\{soonKey\} k=\{soonKey\}/.test(tp));

  /* ================= 3. the beta list ================= */
  console.log("\n3. Request beta access");
  const r1 = (await t.perform(PIA, { type: "betaRequest", product: "proposals" }, BASE)) as { message?: string };
  check("asking answers that the member is on the list", r1?.message === So.SOON_ON_LIST, r1);
  const first = (await t.loadState()).betaWaitlist?.mem_pia?.proposals;
  await new Promise((r) => setTimeout(r, 15));
  await t.perform(PIA, { type: "betaRequest", product: "proposals" }, BASE);
  const s2 = await t.loadState();
  check("asking again keeps the first time, once", !!first && s2.betaWaitlist?.mem_pia?.proposals === first && Object.keys(s2.betaWaitlist?.mem_pia ?? {}).length === 1, s2.betaWaitlist);
  await t.perform(PIA, { type: "betaRequest", product: "contracts" }, BASE);
  await t.perform(ADA, { type: "betaRequest", product: "contracts" }, BASE);
  check("an unknown product is refused", await t.perform(PIA, { type: "betaRequest", product: "rockets" } as never, BASE).then(() => false, () => true));
  const pia2 = (await t.buildView(PIA)).me!;
  check("Me.soon.beta remembers it for the page", JSON.stringify([...(pia2.soon?.beta ?? [])].sort()) === JSON.stringify(["contracts", "proposals"]), pia2.soon);
  const counts = t.betaCounts(await t.loadState());
  check("the admin's Beta waitlist counts: Proposals 1, Contracts 2", counts.proposals === 1 && counts.contracts === 2 && counts.evidence === 0, counts);
  const who = t.betaRequesters(await t.loadState(), (id) => ({ mem_pia: { name: "Pia Prosper", email: "pia.prosper@example.com" }, mem_ada: { name: "Ada Admin", email: "ada.admin@example.com" } })[id]);
  check("the admin sees who asked: Contracts lists Ada and Pia with emails and when", who.contracts.length === 2 && who.contracts.every((w) => /@example\.com$/.test(w.email) && !!Date.parse(w.at)) && who.proposals[0]?.name === "Pia Prosper", who);
  const adaView = await t.buildView(ADA);
  const piaView = await t.buildView(PIA);
  const adminOf = (v: unknown) => (v as { admin?: { beta?: Record<string, number>; betaWho?: Record<string, unknown[]> } }).admin;
  // Ada is the admin, a test account (lib/table.ts testAccountsOf): her own request is left out of the admin's counts.
  check("the admin's view carries the counts and the requesters (the admin's own left out)", adminOf(adaView)?.beta?.contracts === 1 && adminOf(adaView)?.beta?.proposals === 1 && (adminOf(adaView)?.betaWho?.contracts ?? []).length === 1, adminOf(adaView)?.beta);
  check("a member's view never carries the waitlist", !adminOf(piaView) && !JSON.stringify(piaView).includes("ada.admin@example.com"));
  check("the admin's stats carry them, live (adminBlock beta: betaCounts)", ((src) => /beta: betaCounts\(metricsState\(s, seed\.members\)\)/.test(src) || (/const ms = metricsState\(s, seed\.members\)/.test(src) && /beta: betaCounts\(ms\)/.test(src)))(readFileSync(path.join(process.cwd(), "lib/table.ts"), "utf8")));
  check("Admin shows a Beta waitlist card with a row per product", /Beta waitlist/.test(readFileSync(path.join(process.cwd(), "app/post/admin2/Portal.tsx"), "utf8")) && /SOON_KEYS\.map\(\(k\) => \[SOON_PAGE\[k\]\.name, n0\(a\.beta/.test(readFileSync(path.join(process.cwd(), "app/post/admin2/Portal.tsx"), "utf8")));
  const tableRoute = readFileSync(path.join(process.cwd(), "app/api/table/route.ts"), "utf8");
  check("the action goes through the signed-in table route", /betaRequest/.test(tableRoute));

  /* ================= 5 (setup). a contract sent before the hold ================= */
  // Sent while Contracts was open (the switch on for a moment), then held back again.
  process.env.RN_CONTRACTS_OPEN = "on";
  const D = await import("../lib/documents/store.ts");
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const src = await PDFDocument.create();
  const f = await src.embedFont(StandardFonts.Helvetica);
  src.addPage([612, 792]).drawText("Made-up agreement between Pia Prosper and Larkspur Freight", { x: 54, y: 730, size: 12, font: f });
  const original = await src.save();
  let doc = await D.uploadDocument(PIA, "Larkspur agreement.pdf", original, BASE);
  doc = await D.updateDocument(
    PIA,
    doc.id,
    {
      signers: [{ id: "new_dana", name: "Dana Whitfield", email: "dana@larkspur.example" }],
      fields: [{ id: "sig1", page: 0, x: 0.1, y: 0.7, w: 0.3, h: 0.05, kind: "signature", signer: "new_dana" }],
    },
    BASE,
  );
  const sentDoc = (await D.sendDocument(PIA, doc.id, {}, BASE)).document;
  const stored = (await t.loadState()).documents!.find((d) => d.id === sentDoc.id)!;
  const signLink = D.documentInternals.signLinkOf(BASE, stored, stored.signers[0]);
  process.env.RN_CONTRACTS_OPEN = "";
  const draftDoc = await (async () => {
    process.env.RN_CONTRACTS_OPEN = "on";
    const d2 = await D.uploadDocument(PIA, "Draft.pdf", original, BASE);
    process.env.RN_CONTRACTS_OPEN = "";
    return d2;
  })();

  /* ================= 4. the APIs refuse ================= */
  console.log("\n4. The APIs and the tools refuse");
  const req = (p: string, method: "GET" | "POST", token: string, body?: unknown, raw?: Uint8Array) =>
    new NextRequest(`${BASE}${p}`, {
      method,
      ...(raw ? { body: raw } : body ? { body: JSON.stringify(body) } : {}),
      headers: { "content-type": raw ? "application/pdf" : "application/json", cookie: `rn_table=${token}`, "x-forwarded-for": "198.51.100.9" },
    });
  const json = async (r: Response) => ({ status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> });
  const props = await import("../app/api/proposals/route.ts");
  const live = await import("../app/api/proposals/live/route.ts");
  const p3 = await import("../app/api/proposals3/route.ts");
  const docs = await import("../app/api/documents/route.ts");
  const ct = await import("../app/api/contracts/route.ts");
  for (const [who, tok] of [["member", PIA], ["admin", ADA]] as const) {
    const create = await json(await props.POST(req("/api/proposals", "POST", tok, { op: "create", companyName: "Larkspur Freight" })));
    check(`${who}: a proposal can't be made (403, in words)`, create.status === 403 && /coming soon/i.test(String(create.body.error)), create);
    check(`${who}: nor drafted from a call`, (await live.POST(req("/api/proposals/live", "POST", tok, { op: "draft", transcript: "made up" }))).status === 403);
    check(`${who}: nor the rebuilt Proposals opened`, (await p3.POST(req("/api/proposals3", "POST", tok, { op: "list" }))).status === 403);
    check(`${who}: no contract uploaded`, (await docs.POST(req("/api/documents?op=upload&name=x.pdf", "POST", tok, undefined, original))).status === 403);
    for (const op of ["update", "send", "void", "copy", "delete"]) {
      const r = await json(await docs.POST(req("/api/documents", "POST", tok, { op, id: draftDoc.id, title: "Changed" })));
      check(`${who}: documents "${op}" refused`, r.status === 403 && /Contracts is coming soon/.test(String(r.body.error)), r);
    }
    check(`${who}: documents not listed or opened`, (await docs.GET(req(`/api/documents?id=${draftDoc.id}`, "GET", tok))).status === 403);
    check(`${who}: Contracts' list refused`, (await ct.GET(req("/api/contracts", "GET", tok))).status === 403);
    check(`${who}: Contracts' remind, link and cancel refused`, (await Promise.all(["remind", "link", "cancel"].map(async (op) => (await ct.POST(req("/api/contracts", "POST", tok, { op, id: sentDoc.id }))).status))).every((s) => s === 403));
    check(`${who}: Contracts' probe says off`, (await json(await ct.GET(req("/api/contracts?probe=1", "GET", tok)))).body.on === false);
    const list = await json(await props.GET(req("/api/proposals", "GET", tok)));
    check(`${who}: the proposals list answers empty (no documents either)`, list.status === 200 && (list.body.proposals as unknown[]).length === 0 && (list.body.documents as unknown[]).length === 0, list.body);
  }
  check("what Pia made is kept: her draft and her sent contract are still on file", (await t.loadState()).documents?.filter((d) => d.memberId === "mem_pia").length === 2);
  check("Me says her contracts are kept", (await t.buildView(PIA)).me!.soon?.kept.contracts === 2);

  const S = await import("../lib/mcp/server.ts");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  for (const [who, id] of [["member", "mem_pia"], ["admin", "mem_ada"]] as const) {
    const server = S.makeServer({ member: (await t.memberById(id))!, origin: BASE, app: "qa-agent" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(b);
    const client = new Client({ name: "qa-agent", version: "1" });
    await client.connect(a);
    const listed = (await client.listTools()).tools;
    const held = ["create_or_update_proposal", "draft_proposal_from_call", "send_proposal_for_signature", "send_document_for_signature", "get_proposal", "change_proposal"];
    check(`${who}: the held tools are listed, described only as Coming soon`, held.every((n) => /^Coming soon: (Proposals|Contracts) isn't open on Merlin yet\./.test(listed.find((t) => t.name === n)?.description ?? "")), listed.filter((t) => held.includes(t.name)).map((t) => [t.name, t.description?.slice(0, 50)]));
    for (const name of ["create_or_update_proposal", "draft_proposal_from_call", "send_proposal_for_signature", "send_document_for_signature"]) {
      const r = (await client.callTool({ name, arguments: name === "send_proposal_for_signature" ? { proposal_id: "pr_madeup" } : {} })) as { content: { text: string }[]; isError?: boolean };
      const raw = r.content?.[0]?.text ?? "";
      let text = raw;
      try {
        text = String((JSON.parse(raw) as { error?: string }).error ?? raw);
      } catch {
        /* words */
      }
      check(`${who}: the ${name} tool says Coming soon`, !!r.isError && /^Coming soon: (Proposals|Contracts) isn't open on Merlin yet\./.test(text) && !/—/.test(text), raw);
    }
    await client.close();
  }

  /* ================= 5. the client's link still works ================= */
  console.log("\n5. A contract already sent");
  const sign = await import("../app/api/sign/route.ts");
  const file = await import("../app/api/documents/file/route.ts");
  const viaState = signLink.match(/\/sign\/(ds_[^\s"?]+)/)?.[1] ?? "";
  check("a sent contract's signer token is at hand", /^ds_/.test(viaState), signLink);
  const v = await json(await sign.POST(new NextRequest(`${BASE}/api/sign`, { method: "POST", body: JSON.stringify({ token: viaState, op: "view" }), headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" } })));
  check("the client's signing link still opens it (/api/sign)", v.status === 200 && v.body.status === "open", v);
  const pdfR = await file.GET(new NextRequest(`${BASE}/api/documents/file?s=${encodeURIComponent(viaState)}`, { headers: { "x-forwarded-for": "203.0.113.7" } }));
  check("and its PDF (/api/documents/file?s=)", pdfR.status === 200 && (pdfR.headers.get("content-type") ?? "").includes("pdf"), pdfR.status);

  /* ================= 6. the plans don't sell them ================= */
  console.log("\n6. The plans and emails");
  So.setPlanShow({ closeHidden: true, soon: ["proposals", "contracts"] });
  const C = await import("../lib/billing/compare.ts");
  const R = await import("../lib/billing/rules.ts");
  const E = await import("../lib/billing/emails.ts");
  const sellRow = (r: { what?: string; pro?: string; close?: string } | string[]) => {
    const [what, , pro, close] = Array.isArray(r) ? r : [r.what, "", r.pro, r.close];
    return SELLS.test(String(what)) && ![pro, close].every((x) => x === So.SOON_TAG || x === C.FREE_NO || x === "Not included");
  };
  const rows = C.rowsShown(C.PLAN_ROWS) as unknown as { what: string; pro: string; close: string; soon?: boolean }[];
  const selling = rows.filter((r) => SELLS.test(r.what) && !r.soon && !/coming soon/i.test(`${r.pro} ${r.close}`));
  check("the plan table: a row about proposals or contracts only says Coming soon", selling.length === 0, selling);
  const cards = C.planCards();
  // Owner, 2026-12-19: Ultra's Coming soon card SHOWS proposals and contracts (no price, no button); a card on sale sells neither.
  check("the plan cards on sale sell neither", !SELLS.test(JSON.stringify(cards.filter((x) => !x.soon))), cards);
  check("Ultra, Coming soon, shows proposals and contracts as Ultra's", cards.find((x) => x.key === "close")?.soon === true && /proposals and contracts/.test(cards.find((x) => x.key === "close")!.allowance), cards.find((x) => x.key === "close"));
  const shown = C.plansShown();
  check("the plans' lines sell neither", !SELLS.test(JSON.stringify(shown)), shown);
  const feats = C.featureRows();
  check("the feature rows sell no contract: on no plan, Coming soon on Ultra", feats.filter((r) => /contract/i.test(String(r[0]))).every((r) => r[1] === false && r[2] === false && r[3] === So.SOON_TAG), feats.filter((r) => /contract/i.test(String(r[0]))));
  check("Pro's story sells neither", !SELLS.test(R.proStory()), R.proStory());
  check("what Pro leaves out names neither", !SELLS.test(JSON.stringify(C.proLeavesOut())), C.proLeavesOut());
  const pw = { soon: true, contractsSoon: true };
  const counts0 = { opened: 3, rates: 1, holders: 2, people: 4, roles: 1 } as never;
  const mails = [
    E.trialEndingEmail({ first: "Pia", days: 3, notLooking: false, rateLine: null, link: BASE, ...pw }),
    E.trialEndingEmail({ first: "Pia", days: 1, notLooking: false, rateLine: null, link: BASE, keep: "close", ...pw }),
    E.trialEndedEmail({ first: "Pia", counts: counts0, notLooking: false, rateLine: null, link: BASE, ...pw }),
  ];
  for (const [i, m] of mails.entries()) check(`trial email ${i + 1} sells neither`, !SELLS.test(`${m.subject} ${m.text}`), m.text);
  const landing = ["app/landing/faq.ts", "app/landing/skin/StoryStage.tsx"].map((p) => readFileSync(path.join(process.cwd(), p), "utf8")).join("\n");
  check("the landing page and FAQ take the hold into account (planShow)", /cts/.test(landing));

}

main()
  .catch((e) => {
    failed++;
    console.error(e);
  })
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
