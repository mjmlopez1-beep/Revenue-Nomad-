/**
 * Public case study pages, the Proof page and the Talk form (RN_CASE_PAGES, RN_PROOF_LEADS; lib/proof; owner, Dec 29, 2026).
 *
 *   npx tsx scripts/test-proof.mts        PROOF_PORT for the served part, SHOTS_DIR for pictures
 *
 * On a made-up Merlin (scripts/pulseRig.mts): Vera Tran, on the trial, and Frankie Free, whose trial ended.
 *  1. Off: no page, no route.
 *  2. Nothing is public until Publish, and Unpublish works at the next look.
 *  3. What a page says: the client by name or nowhere, its own address, its data for search, the foot on every page.
 *  4. Plans: the pages are free, the Talk button is on Pro.
 *  5. The Proof page.
 *  6. Report this page, and an admin's take-down.
 *  7. The form: a lead is on the disk before anyone is thanked, spam asks nothing of a person, and nothing doubtful is lost.
 *  8. The deal goes to Replied, never back, with Undo. A private address waits for a company.
 *  9. Their own address (RN_PROOF_DOMAINS): two records, theirs only by the record, the same pages, dropped when the records go.
 * 10. Privacy: nothing of it in the log, the export or another member's answers, and all of it gone with the account.
 * 11. Served: from a finished case study to a public one, the Proof page and its settings, a reader who writes, and the lead.
 */
import { createServer } from "node:http";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { FULL_PAGE, LOGO } from "./caseRig.mts";
import { call, catchLog, check, count, logged, findPlaywright, newDir, noticesTwice, ownEnv, refused, say, shotsDir, startApp, tok, watchNotices, writeData } from "./pulseRig.mts";

/* The companies that write in: their websites are this machine. */
const site = createServer((req, res) => {
  if (req.url === "/robots.txt") return void res.writeHead(404).end();
  const name = /birchwell/.test(req.headers.host ?? "") ? "Birchwell Software" : /millbrook/.test(req.headers.host ?? "") ? "Millbrook AI" : /larkfield/.test(req.headers.host ?? "") ? "Larkfield Energy" : /quillfern/.test(req.headers.host ?? "") ? "Quillfern Advisory" : "";
  if (!name) return void res.writeHead(500).end();
  res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><html><head><title>${name}</title><meta property="og:site_name" content="${name}"><meta name="theme-color" content="#1f5f4a"></head><body><h1>${name}</h1></body></html>`);
});
await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
const dir = newDir("proof");
const dns = path.join(dir, "dns.cjs");
writeFileSync(dns, `const d = require("node:dns/promises"); const was = d.lookup; d.lookup = (h, o) => (/\\.example$/.test(h) ? Promise.resolve(o && o.all ? [{ address: "127.0.0.1", family: 4 }] : { address: "127.0.0.1", family: 4 }) : was(h, o));`);
createRequire(import.meta.url)(dns);
writeData(dir);
ownEnv(dir);
for (const k of ["RN_CASES", "RN_CASE_PAGES", "RN_PROOF_LEADS", "RN_PROOF_DOMAINS"]) delete process.env[k];
process.env.RN_ABOUT_TEST_PORT = String((site.address() as AddressInfo).port);
catchLog();

const T = await import("../lib/table");
const C = await import("../lib/cases/store");
const S = await import("../lib/proof/store");
const L = await import("../lib/proof/leads");
const { stampNow } = await import("../lib/proof/stamp");
const PAGE = await import("../app/proof/[...at]/route");
const API = await import("../app/api/proof/route");
const ADMIN = await import("../app/api/admin/proof/route");
const { NextRequest } = await import("next/server");
const V = tok("vera");
const F = tok("free");
const O = "https://post.example.com";
const json = (x: unknown) => JSON.stringify(x);

type Got = { status: number; text: string; res: Response };
async function open(at: string, post?: Record<string, string>, more: Record<string, string> = {}): Promise<Got> {
  const [p] = at.split("?");
  const req = new NextRequest(`${O}${at}`, post ? { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...more }, body: new URLSearchParams(post).toString() } : { headers: more });
  const ctx = { params: Promise.resolve({ at: p.replace(/^\/proof\//, "").split("/") }) };
  const res = await (post ? PAGE.POST : PAGE.GET)(req as never, ctx as never);
  return { status: res.status, text: /text\/html/.test(res.headers.get("content-type") ?? "") ? await res.text() : "", res };
}
const from = (n: number) => ({ "x-forwarded-for": `203.0.113.${n}` });
const get = async (handler: unknown, id: string, q = "") => {
  const res = await (handler as (r: unknown) => Promise<Response>)(new NextRequest(`${O}/api/x${q}`, { headers: { cookie: `rn_table=${tok(id)}` } }));
  return { status: res.status, j: (await res.json()) as Record<string, never> };
};
async function study(token: string, client: string, clientSite: string, nums: { k: string; before: string; after: string }[]): Promise<string> {
  const { id } = await C.saveStudy(token, {
    client: { name: client, site: clientSite }, role: "Fractional VP Sales", start: "2025-03", end: "2025-12", wrong: ["Founders closed every deal"], did: ["Wrote the sales process", "Hired two reps"],
    nums: nums.map((n) => ({ ...n, src: { kind: "crm" } })), quote: { text: `${client.split(" ")[0]} sells without me now.`, by: "Marcus Bell", title: "CEO", src: { kind: "member" } },
  } as never, {});
  await C.readyStudy(token, id, {});
  return id;
}
const state = () => T.loadState();
const until = async (ok: () => Promise<boolean>) => {
  for (let i = 0; i < 80 && !(await ok()); i++) await new Promise((r) => setTimeout(r, 100));
};

async function run() {
  say("\n1. Off");
  process.env.RN_CASES = "1";
  check("no page and no route", (await open("/proof/vera-tran")).status === 404 && (await call(API.POST, { op: "publish", caseId: "x" }, "vera")).status === 404 && (await get(API.GET, "vera")).status === 404 && (await get(ADMIN.GET, "admin")).status === 404);
  process.env.RN_CASE_PAGES = "1";

  const { pitchOf } = await import("../lib/proof/seam");
  const sheet = (await import("node:fs")).readFileSync(path.join(import.meta.dirname, "../lib/proof/style.ts"), "utf8");
  check("two industries read as two, and one keeps its whole name", pitchOf("Vera", "Sales", ["Health Care", "Freight & Trucking"]) === "Vera builds sales teams for health care and freight companies" && pitchOf("Vera", "Sales", ["Freight & Trucking"]) === "Vera builds sales teams for freight and trucking companies" && pitchOf("Vera", "Sales", ["Oil & Gas", "SaaS"]) === "Vera builds sales teams for oil and gas and SaaS companies");
  check("the form's red line colors nothing else on the page", sheet.split(".tb{").length === 2 && sheet.includes(".tf .tb{"));

  say("\n2. Publish and Unpublish");
  const lark = await study(V, "Larkfield Energy", "larkfield.example", [{ k: "Win rate", before: "18%", after: "31%" }]);
  check("a finished case study is not public by itself", (await open("/proof/vera-tran")).status === 404 && !Object.keys((await S.proofView(V)).pages).length);
  check("another member can't publish it", (await refused(S.publish(tok("dana"), lark, {})))?.status === 404);
  let v = await S.publish(V, lark, {}, { origin: O });
  check("its address has the member, the client and the measure", v.pages[lark].url === `${O}/proof/vera-tran/larkfield-energy-win-rate`, v.pages[lark]);
  const at = "/proof/vera-tran/larkfield-energy-win-rate";
  let p = await open(at);
  check("published: anyone can open it, and no browser keeps it", p.status === 200 && p.res.headers.get("cache-control") === "no-store");
  const no = await call(API.POST, { op: "no", what: "home" }, "vera");
  check("Not now ends an offer for good, for that member alone", no.status === 200 && json((await S.proofView(V)).no) === '["home"]' && !(await S.proofView(tok("dana"))).no.length && (await call(API.POST, { op: "no", what: "x" }, "vera")).status === 400);
  await T.tableInternals.mutate((s) => void delete s.proof!.by.mem_vera.no);
  await S.unpublish(V, lark);
  check("Unpublish: gone at the next look, with its picture and PDF", (await open(at)).status === 404 && (await open(`${at}/picture`)).status === 404 && (await open(`${at}/pdf`)).status === 404);
  v = await S.publish(V, lark, {}, { origin: O });
  check("published again at the same address", v.pages[lark].url.endsWith(at));
  await C.saveStudy(V, { id: lark, now: "The team closes deals without the founders" } as never, {});
  check("a change waits for the member's tap", !(await open(at)).text.includes("without the founders") && (await S.proofView(V)).pages[lark].changed);

  say("\n3. What the page says");
  check("no company yet: the member's own name stands for them", !p.text.includes("undefined") && p.text.includes("Vera Tran"));
  await S.saveCompany(V, { name: "Quillfern Advisory", site: "https://www.quillfern.example/about", logo: LOGO, c: "#1D2452", a: "#FF6A4D", letters: "modern" });
  check("a picture that is none is refused in words", /PNG or a JPG/.test((await refused(S.saveCompany(V, { name: "Quillfern Advisory", logo: "data:image/png;base64,AAAA" })))?.message ?? ""));
  p = await open(at);
  check("their company, its logo as a PNG of Merlin's making and its website", p.text.includes('href="https://quillfern.example"') && p.text.includes("data:image/png;base64,") && !p.text.includes("image/svg+xml"));
  check("one foot on every page: one plain link that is no vote", (p.text.match(/Powered by Merlin, a Revenue Nomad product/g) ?? []).length === 1 && /<a class="fl" href="https:\/\/merlin\.revenuenomad\.com" rel="nofollow/.test(p.text));
  check("search is told an article and a person, and never a review", /"@type":"Article"/.test(p.text) && !/"@type":"(Review|AggregateRating)"/.test(p.text) && p.text.includes(`<link rel="canonical" href="${O}${at}">`));
  const bare = p.text.replace(/data:[^"')]+/g, "");
  const bad = [bare.match(/["/](mem_|c_|e_|seat_)[a-z0-9]+/)?.[0], bare.match(/[\w.]+@[\w.]+\.(example|com)/)?.[0], bare.match(/<script[^>]+src="https?:[^"]*/)?.[0]].filter(Boolean);
  check("no internal id, no email and no script from anywhere else", !bad.length, bad);
  //!/"?(mem_|c_|e_)[a-z0-9]/.test(p.text.replace(/data:[^"')]+/g, "")) && !/[\w.]+@[\w.]+\.example/.test(p.text) && !/<script[^>]+src="https?:/.test(p.text));
  const pic = await open(`${at}/picture`);
  const pdf = await open(`${at}/pdf`);
  check("the picture a shared link shows, and the PDF", pic.res.headers.get("content-type") === "image/png" && pdf.res.headers.get("content-type") === "application/pdf");
  v = await S.publish(V, lark, { client: true }, { origin: O });
  const hid = new URL(v.pages[lark].url).pathname;
  const h = await open(hid);
  check("client hidden: a new address that doesn't name them, and the old one leads nowhere", !/larkfield/i.test(hid) && (await open(at)).status === 404, hid);
  check("...and nothing in the page or its PDF's name says who", h.status === 200 && !/larkfield/i.test(h.text) && !/larkfield/i.test((await open(`${hid}/pdf`)).res.headers.get("content-disposition") ?? ""), h.text.match(/.{60}larkfield.{60}/i)?.[0]);
  v = await S.publish(V, lark, {}, { origin: O });
  const now = new URL(v.pages[lark].url).pathname;
  check("shown again: the address given up is not used again", now !== at, now);
  await C.nameClient(V, lark, false);
  check("Hide the client's name on the case study hides it on the page at once", !/larkfield/i.test((await open(new URL((await S.proofView(V, { origin: O })).pages[lark].url).pathname)).text));
  await C.nameClient(V, lark, true);

  say("\n3b. A hidden client in every typed field");
  {
    const { seamOf } = await import("../lib/proof/seam");
    const { paperOf } = await import("../lib/cases/paper");
    const { drawPaper } = await import("../lib/cases/pdf");
    const N = "Tallowby";
    const src = { kind: "crm" as const };
    const typed = {
      clientNamed: false, clientName: `${N} Systems`, clientSite: "tallowby.example", clientLabel: `A ${N} company`, title: `${N} grew`, role: `VP Sales at ${N}`, start: "2025-03", end: "2025-12", industry: `${N} software`, revenue: "", size: "", took: N,
      answers: { problem: `${N} problem`, did: `${N} did`, numbers: N }, outcomes: [], quote: { text: `${N} sells now.`, by: "Marcus Bell", title: `CEO of ${N}` },
      page: {
        does: `${N} does`, head: `How ${N} grew`, now: `${N} now`, wrong: [`${N} wrong`], did: [`${N} built`], services: [`${N} coaching`], still: [`${N} playbook`],
        nums: [{ k: `${N} leads`, before: `4 ${N}`, after: `9 ${N}`, src }, { k: `${N} mood`, before: "", after: "", change: `up at ${N}`, src }],
        chart: { kind: "share" as const, label: `${N} mix`, keys: [`${N} owner`, `${N} team`] as [string, string], points: [{ l: `${N} before`, t: "80%", v: 80 }, { l: `${N} after`, t: "20%", v: 20 }], src },
        owned: [{ name: `${N} hiring`, detail: `${N} detail` }], steps: [{ date: "2025-04", what: `${N} kickoff` }], team: [{ name: "Dana Whitfield", title: `COO, ${N}` }, { name: `${N} Dana`, title: "Ops" }],
        quote2: { text: `${N} again.`, by: "Renee Oduya", title: `CFO, ${N}` },
      },
    };
    const says = (x: unknown) => json(x).match(/.{0,50}tallowby.{0,30}/gi) ?? [];
    const at = { me: { name: "Vera Tran" }, title: "Fractional VP Sales", company: null };
    const doc = paperOf(typed as never, at);
    check("hidden: no typed field of a case study names the client on its two pages, its PDF, a bar's label included", !says(doc).length && json(doc).includes("before"), says(doc));
    check("...nor on the public page, its data and its picture, which read this", !says(seamOf(typed as never, at)).length, says(seamOf(typed as never, at)));
    const years = { ...typed, page: { ...typed.page, chart: { kind: "year" as const, label: "Revenue", points: [{ l: `${N} 24`, t: `$1M ${N}`, v: 1 }, { l: "2025", t: "$2M", v: 2 }], src } } };
    check("...nor over and under the bars of a chart by year", !says(paperOf(years as never, at)).length, says(paperOf(years as never, at)));
    check("the PDF still draws", Buffer.from((await drawPaper(doc, { photo: null, logo: null })).slice(0, 5)).toString() === "%PDF-");
    const shown = paperOf({ ...typed, clientNamed: true } as never, at);
    check("shown: every word is as the member typed it", shown.chart?.rows[0].l === `${N} before` && shown.nums[0].before === `4 ${N}`, shown.chart);

    // On the member's real pages: a second client, hidden, named by hand in the headline, in another study's words and in a review.
    const tal = await study(V, "Tallowby Systems", "tallowby.example", [{ k: "Win rate", before: "10%", after: "20%" }]);
    await C.nameClient(V, tal, false);
    await S.publish(V, tal, {}, { origin: O });
    await T.tableInternals.mutate((s) => {
      const c = s.evidence!.mem_vera.find((x) => x.id === lark)!;
      c.page!.now = "Reps use what worked at Tallowby Systems";
      c.page!.still = ["The Tallowby playbook"];
      const h = s.evidence!.mem_vera.find((x) => x.id === tal)!;
      h.page!.chart = { kind: "share", label: "Who closes", keys: ["The owner", "The team"], points: [{ l: "Tallowby 2024", t: "80%", v: 80 }, { l: "Tallowby 2025", t: "20%", v: 20 }], src } as never;
    });
    await S.publish(V, tal, {}, { origin: O });
    await S.publish(V, lark, {}, { origin: O });
    await S.publishHome(V, { head: "Vera built the sales team at Tallowby Systems" }, { origin: O });
    const urls = Object.values((await S.proofView(V, { origin: O })).pages).map((x) => new URL(x.url).pathname);
    const all = [await open("/proof/vera-tran"), ...(await Promise.all(urls.map((u) => open(u))))];
    const leaks = all.flatMap((x) => x.text.replace(/data:[^"')]+/g, "").match(/.{0,60}tallowby.{0,30}/gi) ?? []);
    check("a hidden client named by hand in the headline or on another client's page is nobody there either", all.every((x) => x.status === 200) && !leaks.length && !urls.some((u) => /tallowby/.test(u)), leaks);
    check("...and the client who shows still does", all.some((x) => x.text.includes("Larkfield Energy")) && all[0].text.includes("a client"));
    const pv = await S.preview(V, { head: "Vera and Tallowby" }, { origin: O });
    check("...and the member sees that before Publish", !/tallowby/i.test(pv.body + json(pv.data) + pv.title + pv.about));
    // As it was, for what follows.
    await S.unpublishHome(V);
    await T.tableInternals.mutate((s) => {
      const b = s.proof!.by.mem_vera;
      delete b.home;
      b.pages = b.pages.filter((x) => x.caseId !== tal);
      s.evidence!.mem_vera = s.evidence!.mem_vera.filter((x) => x.id !== tal);
      const c = s.evidence!.mem_vera.find((x) => x.id === lark)!;
      delete c.page!.now;
      delete c.page!.still;
    });
    await S.publish(V, lark, {}, { origin: O });
  }

  say("\n4. Plans");
  p = await open(new URL((await S.proofView(V, { origin: O })).pages[lark].url).pathname);
  check("leads off: no Talk button, their website in its place", !p.text.includes('id="talk"') && p.text.includes("Visit quillfern.example"));
  process.env.RN_PROOF_LEADS = "1";
  const pageAt = new URL((await S.proofView(V, { origin: O })).pages[lark].url).pathname;
  p = await open(pageAt);
  check("on Pro and the trial: Talk to Vera, and who gets it", p.text.includes("Talk to Vera") && p.text.includes("Vera gets your name, email and message."));
  const one = await study(F, "Coppervale Health", "coppervale.example", [{ k: "Win rate", before: "10%", after: "22%" }]);
  const fv = await S.publish(F, one, {}, { origin: O });
  await S.saveCompany(F, { name: "Fernhollow Works", site: "fernhollow.example" });
  const fp = await open(new URL(fv.pages[one].url).pathname);
  check("on Free: the page is there, with their website and no form", fp.status === 200 && !fp.text.includes("Talk to Frankie") && fp.text.includes("Visit fernhollow.example") && fp.text.includes("Powered by Merlin"));

  say("\n5. The Proof page");
  check("not before a case study is published", (await refused(S.publishHome(tok("dana"), {})))?.message === "Publish a case study first.");
  check("published pages don't make one by themselves", (await open("/proof/vera-tran")).status === 404);
  await S.publishHome(V, {}, { origin: O });
  const home = await open("/proof/vera-tran");
  check("Publish my Proof page: there, with the case study", home.status === 200 && home.text.includes(pageAt) && home.text.includes("Powered by Merlin"));
  await S.unpublishHome(V);
  check("taken down: gone at once, and the case study stays", (await open("/proof/vera-tran")).status === 404 && (await open(pageAt)).status === 200);
  await S.publishHome(V, {}, { origin: O });

  say("\n6. Report this page");
  check("the form asks why", (await open(`${pageAt}/report`)).text.includes("without permission"));
  check("no reason: asked again", (await open(`${pageAt}/report`, {}, from(9))).status === 400);
  check("a reason is taken", (await open(`${pageAt}/report`, { why: "permission" }, from(9))).text.includes("Merlin will look at this page."));
  const rep = (await get(ADMIN.GET, "admin")).j.reports as { id: string; path: string }[];
  check("an admin sees the page, the reason and the time, and not who", rep.length === 1 && rep[0].path === pageAt && !json(rep).includes("203.0.113"));
  check("a member sees none of them", (await get(ADMIN.GET, "vera")).status === 403);
  await call(ADMIN.POST, { id: rep[0].id, op: "remove" }, "admin");
  check("taken down by an admin: gone, and the member can't put it back", (await open(pageAt)).status === 404 && (await refused(S.publish(V, lark, {})))?.status === 403);
  await call(ADMIN.POST, { id: rep[0].id, op: "back" }, "admin");
  check("let back", (await open(pageAt)).status === 200);

  say("\n7. The form");
  const old = () => stampNow(Date.now() - 20_000);
  const dana = { name: "Dana Whitfield", email: "dana@birchwell.example", note: "We need our first sales team by spring.", web: "" };
  let r = await open(`${pageAt}/talk`, { ...dana, email: "dana", t: old() }, from(1));
  check("an address that is none: the form again, open, with what was typed", r.status === 400 && r.text.includes("Type your email like you@company.com.") && r.text.includes('value="Dana Whitfield"') && r.text.includes("mpt on"));
  r = await open(`${pageAt}/talk`, { ...dana, name: '"><script>alert(1)</script>', email: "x", t: old() }, from(1));
  check("what was typed is only ever text", !r.text.includes("<script>alert(1)"));
  r = await open(`${pageAt}/talk`, { ...dana, t: old() }, from(1));
  check("sent: back to the page, at the thank-you", r.status === 303 && r.res.headers.get("location") === `${pageAt}#sent`, r.res.headers.get("location"));
  let ls = (await L.leadsView(V)).leads;
  check("the lead is kept already", ls.length === 1 && ls[0].name === "Dana Whitfield" && ls[0].email === "dana@birchwell.example" && ls[0].note === dana.note);
  await until(async () => !!(await L.leadsView(V)).leads[0].deal);
  ls = (await L.leadsView(V)).leads;
  check("its company is named as its own site says, and its deal is at Replied", ls[0].company?.name === "Birchwell Software" && ls[0].deal?.stage === "Replied", ls[0]);
  await open(`${pageAt}/talk`, { ...dana, t: old() }, from(1));
  check("the same words sent twice are one lead", (await L.leadsView(V)).leads.length === 1);
  await open(`${pageAt}/talk`, { ...dana, note: "buy now", web: "x", t: old() }, from(2));
  check("a program that fills in the hidden field leaves nothing", (await L.leadsView(V)).leads.length === 1);
  await open(`${pageAt}/talk`, { name: "Renee Oduya", email: "renee@mail.kestrel.example", note: "", t: stampNow(Date.now()) }, from(3));
  await open(`${pageAt}/talk`, { name: "Marcus Bell", email: "marcus.bell@gmail.com", note: "Call me", web: "", t: "" }, from(4));
  check("too fast, or without the page's mark: a lead all the same", (await L.leadsView(V)).leads.length === 3);
  let last = 0;
  for (let i = 0; i < 9; i++) last = (await open(`${pageAt}/talk`, { ...dana, note: `n${i}`, email: "bad", t: old() }, from(5))).status;
  check("one address sending again and again is told when to try again", last === 429);
  await open(`${new URL(fv.pages[one].url).pathname}/talk`, { ...dana, t: old() }, from(6));
  check("a form still open when Pro ended is taken: that lead is never lost", (await L.leadsView(F)).leads.length === 1);

  say("\n8. The deal");
  const deals = async () => (await state()).pipeline?.mem_vera?.entries ?? [];
  const birch = ls[0];
  check("a new company is added at Replied, due today, with the reason", ((e) => e?.stage === "replied" && e.via.replied === "page" && e.log.some((x) => x.text === "Dana Whitfield wrote to you from your page"))((await deals()).find((e) => e.id === birch.deal!.id)));
  const marcus = (await L.leadsView(V)).leads.find((l) => l.name === "Marcus Bell")!;
  check("a private address: a lead without a company and without a deal", !marcus.company && !marcus.deal);
  await until(async () => ((await state()).proof?.by.mem_vera.leads ?? []).every((l) => l.settled));
  const renee = (await L.leadsView(V)).leads.find((l) => l.name === "Renee Oduya")!;
  check("a website nobody answers at is not added for everyone", !!renee.company && !renee.deal && !(await state()).companies.some((c) => /kestrel/i.test(c.name)), renee);
  await L.undoLead(V, birch.id);
  check("Undo: the deal the lead made is out, and the lead stays", !(await deals()).length && (await L.leadsView(V)).leads.some((l) => l.id === birch.id && l.undone));
  const P = await import("../lib/pipeline");
  const put = async (stage: "sent" | "meeting", companyId: string) => T.tableInternals.mutate((s) => {
    const log = ((s.pipeline ??= {}).mem_vera ??= P.emptyPipeline());
    log.entries = [];
    const e = P.addEntry(log, { id: "pe_mine", companyId, nowMs: Date.now() }).entry;
    P.moveEntry(e, stage, Date.now());
  });
  await put("sent", "c_copper");
  const send = async (name: string, email: string, n: number) => {
    await open(`${pageAt}/talk`, { name, email, note: `Hello ${n}`, web: "", t: old() }, from(n));
    await until(async () => ((await state()).proof?.by.mem_vera.leads ?? []).every((l) => l.settled));
    return (await L.leadsView(V)).leads[0];
  };
  let l = await send("Renee Oduya", "renee@coppervale.example", 20);
  check("a deal at Sent moves to Replied by itself", l.deal?.id === "pe_mine" && l.deal.stage === "Replied" && l.deal.was === "Sent" && l.deal.moved, l);
  await L.undoLead(V, l.id);
  check("Undo puts it back at Sent", (await deals())[0].stage === "sent" && !(await deals())[0].markUndo);
  check("...once", (await refused(L.undoLead(V, l.id)))?.status === 409);
  await put("meeting", "c_copper");
  l = await send("Renee Oduya", "renee@coppervale.example", 21);
  check("a deal further on is never moved back", (await deals())[0].stage === "meeting" && l.deal?.stage === "Meeting" && !l.deal.moved);
  await L.nameLead(V, marcus.id, { name: "Birchwell Software" });
  check("the member names a private address's company, and its deal starts at Replied", ((x) => x?.company?.name === "Birchwell Software" && x.deal?.stage === "Replied")((await L.leadsView(V)).leads.find((x) => x.id === marcus.id)));
  l = await send("Vera Tran", "vera@quillfern.example", 22);
  check("the member trying their own form makes no deal", !l.deal && (await deals()).length === 2);
  // A made-up account (a test member, or one marked by hand): neither the form nor its own tap adds to the list every member sees.
  {
    const before = (await state()).companies.length;
    await T.tableInternals.mutate((s) => void ((s.testMarks ??= {}).mem_vera = { by: "mem_admin", at: new Date().toISOString() } as never));
    l = await send("Dana Whitfield", "dana@millbrook.example", 23);
    check("a test member's page: the lead is kept, and its company goes on no list others see", !!l.company && !l.deal && (await state()).companies.length === before, l);
    const lead = l.id;
    const a = await refused(L.nameLead(V, lead, { name: "Millbrook AI" }));
    const b = await refused(L.nameLead(V, lead, { name: "Millbrook AI", site: "millbrook.example" }));
    check("...naming it says why, and adds nothing", [a, b].every((x) => /already on Merlin/.test(String(x?.message))) && (await state()).companies.length === before, [a?.message, b?.message]);
    await L.nameLead(V, lead, { name: "Coppervale Health" });
    check("...a company on Merlin still takes the message", (await L.leadsView(V)).leads.find((x) => x.id === lead)?.company?.name === "Coppervale Health");
    await T.tableInternals.mutate((s) => { delete s.testMarks!.mem_vera; const b = s.proof!.by.mem_vera; b.leads = b.leads!.filter((x) => x.id !== lead); });
  }
  // Pro ends: the button goes, what came in stays.
  await T.tableInternals.mutate((s) => void (s.billing!.members.mem_vera.trialEndsAt = new Date(Date.now() - 86_400_000).toISOString()));
  check("Pro ends: the button leaves the page, and every lead stays readable", !(await open(pageAt)).text.includes("Talk to Vera") && (await get(API.GET, "vera", "?leads=1")).status === 200 && (await L.leadsView(V)).leads.length === 6 && json(await L.leadsView(V)).includes("dana@birchwell.example"));

  await T.tableInternals.mutate((s) => void (s.billing!.members.mem_vera.trialEndsAt = new Date(Date.now() + 9 * 86_400_000).toISOString()));

  say("\n8a. A lead opens nothing, and a flood loses nobody");
  {
    const I = T.tableInternals;
    const freeAt = new URL(fv.pages[one].url).pathname;
    const settled = (id: string) => until(async () => ((await state()).proof?.by[id].leads ?? []).every((x) => x.settled));
    const shutTo = async (co: string) => {
      const [seed, s] = [await T.loadSeed(), await state()];
      const idx = I.memberIndex(seed, s);
      return I.identityHidden(I.graph(seed, s), s, idx, I.tracksOf(seed, s), idx.byId.get("mem_free")!, co);
    };
    const opens = async () => Object.entries((await state()).unlocks).filter(([, who]) => who.includes("mem_free")).length;
    const was = await opens();
    check("the company is locked for a member on Free", await shutTo("c_dun"));
    await open(`${freeAt}/talk`, { name: "Marcus Bell", email: "marcus@dunmere.example", note: "Can we talk?", t: old() }, from(60));
    await settled("mem_free");
    const got = (await L.leadsView(F)).leads.find((x) => x.email === "marcus@dunmere.example")!;
    check("Free: a message from a locked company opens nothing there", (await shutTo("c_dun")) && (await opens()) === was, await opens());
    check("...the lead shows its sender whole, says the record is locked, and has its deal", got.name === "Marcus Bell" && got.note === "Can we talk?" && !!got.company?.name && got.company.locked && got.title === null && got.deal?.stage === "Replied", got);
    check("...and in the trial a sender's company opens, as one of the day's opens", (await (async () => {
      await open(`${pageAt}/talk`, { name: "Marcus Bell", email: "marcus@juniperfield.example", note: "Hello", t: old() }, from(61));
      await settled("mem_vera");
      return (await L.leadsView(V)).leads[0];
    })()).company?.locked === false && !!(await state()).planOpens?.mem_vera?.c_juni);
    {
      // Only what is over 30 of the day's 40: a flood never takes the member's own.
      const now = Date.now();
      const s = structuredClone(await state());
      s.planOpens = { mem_vera: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`c_x${i}`, new Date(now).toISOString()])) };
      I.trialLead(s, "mem_vera", "c_lark", now);
      const had = !!s.planOpens.mem_vera.c_lark;
      delete s.planOpens.mem_vera.c_x0;
      I.trialLead(s, "mem_vera", "c_lark", now);
      I.trialLead(s, "mem_free", "c_lark", now);
      check("...ten a day at most, and none on Free", !had && !!s.planOpens.mem_vera.c_lark && !s.planOpens.mem_free);
    }
    // Their ids are none a real lead's could be: those are random after "pl_", so one in 64 starts with any letter picked here.
    await I.mutate((s) => {
      const b = s.proof!.by.mem_free;
      for (let i = 0; i < 25; i++) b.leads!.push({ id: `made:${i}`, at: new Date().toISOString(), name: "x", email: `x${i}@x.example`, title: null, company: null, note: null, reads: [], caseId: null, settled: true, shut: new Date().toISOString() });
    });
    await open(`${freeAt}/talk`, { name: "Dana Whitfield", email: "dana@larkfield.example", note: "Hi", t: old() }, from(62));
    await settled("mem_free");
    const over = (await L.leadsView(F)).leads[0];
    check("which locked record a website is, is told only so many times a day; the lead stays", (await shutTo("c_lark")) ? over.name === "Dana Whitfield" && over.company?.id === null && over.company.website === "larkfield.example" : over.name === "Dana Whitfield", over);
    await I.mutate((s) => void (s.proof!.by.mem_free.leads = s.proof!.by.mem_free.leads!.filter((x) => !x.id.startsWith("made:"))));

    const mine = async () => (await state()).proof!.by.mem_vera.leads!;
    const keep = structuredClone(await mine());
    const codes: number[] = [];
    for (let i = 0; i < 8; i++) codes.push((await open(`${pageAt}/talk`, { name: "Dana Whitfield", email: `flood${i}@gmail.com`, note: `m${i}`, t: old() }, from(63))).status);
    const sent = (await mine()).filter((x) => x.email.startsWith("flood"));
    check("one address: three an hour as they come, the next ones kept but doubtful, then try again later", codes.join() === "303,303,303,303,303,303,429,429" && sent.length === 6 && sent.filter((x) => x.doubt).length === 3, [codes, sent.length]);
    await I.mutate((s) => {
      const b = s.proof!.by.mem_vera;
      for (let i = 0; i < 260; i++) b.leads!.push({ id: `pl_d${i}`, at: new Date().toISOString(), name: "x", email: `d${i}@x.example`, title: null, company: null, note: null, reads: [], caseId: null, settled: true, doubt: true });
    });
    let r2 = await open(`${pageAt}/talk`, { name: "Renee Oduya", email: "renee.real@gmail.com", note: "A real one", t: old() }, from(64));
    const real = (await mine()).find((x) => x.email === "renee.real@gmail.com");
    check("260 doubtful ones in a day: a person's message is taken like any other", r2.status === 303 && !!real && !real.doubt, r2.status);
    await I.mutate((s) => void s.proof!.by.mem_vera.leads!.forEach((x) => delete x.doubt));
    r2 = await open(`${pageAt}/talk`, { name: "Renee Oduya", email: "renee.late@gmail.com", note: "Past the day's limit", t: old() }, from(65));
    check("past the day's limit it is still saved and in the member's list", r2.status === 303 && (await L.leadsView(V)).leads[0].email === "renee.late@gmail.com" && !!(await mine())[0].over, r2.status);
    {
      // The list has an end: old answered ones are slimmed, doubtful ones are refused first, then everyone, and nothing kept is dropped.
      const { PROOF_LIMITS: PL } = await import("../lib/proof/types");
      const undo = { from: "sent", prev: json({ log: "p".repeat(400) }), post: json({ log: "q".repeat(300) }) };
      const fill = (n: number, more: (i: number) => object = () => ({})) =>
        I.mutate((s) => void (s.proof!.by.mem_vera.leads = Array.from({ length: n }, (_, i) => ({ id: `pl_r${i}`, at: "2026-11-01T00:00:00.000Z", name: "Dana Whitfield", email: `r${i}@x.example`, title: "COO", company: { id: null, name: "Birchwell Software", website: "birchwell.example" }, note: "Can we talk?", reads: [{ kind: "proof" as const, title: "Proof page", secs: 40 }], caseId: null, settled: true as const, told: true as const, entry: `pe_r${i}`, undo, ...more(i) }))));
      const send = (email: string, n: number, t = old()) => open(`${pageAt}/talk`, { name: "Renee Oduya", email, note: "One more", t }, from(n));
      await fill(1500, (i) => (i % 2 ? { done: "2026-11-02T00:00:00.000Z" } : {}));
      const was = await mine();
      await send("renee.full@gmail.com", 66);
      const got = await mine();
      const { undo: _u, told: _t, ...rest } = got.length ? was[1201] : was[0];
      check("past 1,000 an old answered lead gives up its Undo and nothing else", got.length === 1501 && json(got[1202]) === json(rest) && json(rest).length < json(was[1201]).length / 2, [got.length, got[1202], json(was[1201]).length, json(rest).length]);
      check("...one nobody answered stays whole, and so do the newest 1,000", json(got[1201]) === json(was[1200]) && got.slice(1, PL.leadsWhole).every((x, i) => json(x) === json(was[i])));
      await fill(PL.leadsDoubt, () => ({ doubt: true }));
      let no = await send("renee.fast@gmail.com", 67, stampNow(Date.now()));
      check("at 4,000 a doubtful one is refused, in words, and none that is kept goes", no.status === 429 && no.text.includes("Vera’s inbox is full. Try again later.") && no.text.includes("renee.fast@gmail.com") && (await mine()).length === PL.leadsDoubt, [no.status, (await mine()).length]);
      check("...a person's message is taken all the same", (await send("renee.on@gmail.com", 68)).status === 303 && (await mine())[0].email === "renee.on@gmail.com");
      const more = async (email: string, at: string, note: string) => (await open(`${pageAt}/talk`, { name: "Marcus Bell", email, note, t: old() }, { "x-forwarded-for": at })).status;
      const mails = [await more("marcus@gmail.com", "198.18.1.1", "a"), await more("marcus@gmail.com", "198.18.2.1", "b"), await more("marcus@gmail.com", "198.18.3.1", "c")];
      check("of the last places one email address gets two", mails.join() === "303,303,429", mails);
      const firm: number[] = [];
      for (let i = 0; i < 6; i++) firm.push(await more(`m${i}@tallowby.example`, `198.18.${10 + i}.1`, `f${i}`));
      check("...one company's website gets five", firm.join() === "303,303,303,303,303,429", firm);
      const net: number[] = [];
      for (let i = 0; i < 6; i++) net.push(await more(`made${i}@gmail.com`, `198.18.30.${i + 1}`, `n${i}`));
      check("...and one network gets five a day, each address and name new", net.join() === "303,303,303,303,303,429", net);
      await I.mutate((s) => s.proof!.by.mem_vera.leads!.slice(0, PL.leadsDay + 20).forEach((x) => ((x.at = new Date().toISOString()), delete x.doubt)));
      check("...200 messages today already: the next person still gets in", (await send("renee.200@gmail.com", 69)).status === 303 && (await mine())[0].email === "renee.200@gmail.com");
      const { networkOf } = await import("../lib/rateLimit");
      check("a network is a /24, or a /48 on IPv6", networkOf("198.18.30.7") === "198.18.30" && networkOf("::ffff:198.18.30.7") === "198.18.30" && networkOf("2001:db8:1::5") === "2001:db8:1" && networkOf("2001:0DB8:0001:9::5") === "2001:db8:1" && networkOf("2001:db8::5") === "2001:db8:0" && networkOf("local") === "local");
      await fill(PL.leads);
      no = await send("renee.last@gmail.com", 72);
      const list = await L.leadsView(V);
      check("at 5,000 everyone is, and the list never grows past it", no.status === 429 && list.leads.length === PL.leads && list.leads[0].id === "pl_r0", [no.status, list.leads.length]);
      check("the member sees how many were turned away, and the bell says it once a day", list.full?.turned === 5 && (await state()).inbox!.mem_vera.filter((x) => x.line === "Your lead list is full").length === 1, list.full);
      check("nothing of a refused sender is kept", !/renee\.(fast|last)/.test(json(await state())));
      const adm = async (id: string) => { const r = await ADMIN.GET(new NextRequest(`${O}/api/admin/proof?sender=1`, { headers: { cookie: `rn_table=${tok(id)}` } }) as never); return [r.status, await r.text()]; };
      check("an admin sees two counts, a member doesn't", (await adm("admin"))[1] === '{"any":true,"full":{"lists":1,"turned":5}}' && (await adm("vera"))[0] === 403, await adm("admin"));
      await I.mutate((s) => s.proof!.by.mem_vera.leads!.forEach((x, i) => void (i < 4900 && (x.doubt = true), i >= 4900 && i < 4950 && (x.over = true), i < 10 && (x.done = "2026-11-02T00:00:00.000Z"))));
      check("Not now deletes nothing", ((x) => x.leads.length === PL.leads && !x.full)(await L.roomForLeads(V, null)));
      check("...and asked again with nothing refused, it still deletes nothing", (await L.roomForLeads(V, (await L.leadsView(V)).leads.map((x) => x.id))).leads.length === PL.leads);
      await send("renee.again@gmail.com", 73);
      const spam = (await L.leadsView(V)).leads.filter((x) => x.spam);
      check("likely spam is only what is doubtful: never the 201st of a day", (await L.leadsView(V)).full?.spam === 4890 && spam.length === 4890 && !spam.some((x) => Number(x.id.slice(4)) >= 4900));
      const whole = json(await mine());
      check("without what they were shown nothing goes", (await L.roomForLeads(V, [])).leads.length === PL.leads);
      await I.mutate((s) => void (s.proof!.by.mem_vera.full = { n: 1, at: new Date().toISOString() }));
      const fifty = await L.roomForLeads(V, spam.slice(0, 50).map((x) => x.id));
      check("only the 50 they were shown go: the 4,840 below stay, unread", fifty.leads.length === PL.leads - 50 && fifty.bin === 50 && spam.slice(50).every((x) => fifty.leads.some((l) => l.id === x.id)), [fifty.leads.length, fifty.bin]);
      await L.binLeads(V, true);
      await I.mutate((s) => void (s.proof!.by.mem_vera.full = { n: 1, at: new Date().toISOString() }));
      const went = await L.roomForLeads(V, [...spam.slice(1), ...(await L.leadsView(V)).leads.filter((x) => !x.spam)].map((x) => x.id));
      check("Delete likely spam: 4,889 go, the one they kept, the answered and the rest stay", went.leads.length === 111 && !went.full && went.bin === 4889 && went.leads.some((x) => x.id === spam[0].id), [went.leads.length, went.bin]);
      {
        const V2 = await import("../lib/visitors/lead");
        const { proofNumbers } = await import("../lib/proof/numbers");
        const { tellLeadNow } = await import("../lib/visitors/tell");
        const s = await state();
        const id = spam[9].id;
        const left = s.proof!.by.mem_vera.leads!;
        const seen = json([V2.openLead(s, "mem_vera"), await L.leadsView(V), await S.proofView(V), (s.inbox?.mem_vera ?? []).filter((x) => x.id.startsWith("lead:"))]);
        check("...until they are gone for good no Home card, list or bell line has them", !V2.leadOf(s, "mem_vera", id) && !seen.includes(`"${id}"`) && !seen.includes(spam[9].email));
        check("...nor any count", V2.openLeads(s, "mem_vera") === left.filter((l) => !l.done).length && !json(await proofNumbers(V)).includes("4889"), V2.openLeads(s, "mem_vera"));
        const told = await tellLeadNow("mem_vera", id);
        check("...and no email or Slack message goes out for one", !told.email && !told.slack);
      }
      check("...and there is room again", (await send("renee.room@gmail.com", 74)).status === 303 && (await mine()).length === 112);
      await I.mutate((s) => void (s.proof!.by.mem_vera.leads = s.proof!.by.mem_vera.leads!.filter((x) => x.email !== "renee.room@gmail.com")));
      check("Undo: every one is back, whole", !(await L.binLeads(V, true)).bin && json([...(await mine())].sort((a, b) => a.id.localeCompare(b.id))) === json([...(JSON.parse(whole) as { id: string }[])].sort((a, b) => a.id.localeCompare(b.id))));
      check("...once", (await refused(L.binLeads(V, true)))?.status === 404);
      const again = async (nowMs: number) => (await I.mutate((s) => void (s.proof!.by.mem_vera.full = { n: 1, at: new Date().toISOString() })), L.roomForLeads(V, (await mine()).map((x) => x.id), nowMs));
      await again(Date.now());
      const theirs = await L.forgetSender(spam[5].email, "", false);
      await L.forgetSender(spam[5].email, "", true);
      check("a sender who asks is taken out of what waits to go too", theirs.leads === 1 && !json(await state()).includes(`"${spam[5].email}"`), theirs);
      await L.settleTick(Date.now() + 22 * 3_600_000);
      const kept = !!(await state()).proof!.by.mem_vera.bin;
      await L.settleTick(Date.now() + 23.5 * 3_600_000);
      check("within 24 hours they are gone for good", kept && !(await state()).proof!.by.mem_vera.bin);
      await fill(3, () => ({ doubt: true }));
      check("Delete now: gone at once", (await again(Date.now())).bin === 3 && !(await L.binLeads(V, false)).bin && !(await state()).proof!.by.mem_vera.bin && !(await mine()).length);
    }
    await I.mutate((s) => void ((s.proof!.by.mem_vera.leads = keep), delete s.proof!.by.mem_vera.full));
  }

  say("\n8a2. A sender asks for what they sent to go");
  {
    const I = T.tableInternals;
    const before = structuredClone({ p: (await state()).pipeline, l: (await state()).proof!.by.mem_vera.leads });
    await I.mutate((s) => void ((s.pipeline!.mem_vera.entries = []), (s.proof!.by.mem_vera.leads = [])));
    const done = async () => until(async () => ((await state()).proof?.by.mem_vera.leads ?? []).every((x) => x.settled));
    const admin = async (id: string, body: unknown) => {
      const r = await ADMIN.POST(new NextRequest(`${O}/api/admin/proof`, { method: "POST", headers: { cookie: `rn_table=${tok(id)}`, "content-type": "application/json", origin: O }, body: json(body) }) as never);
      return { status: r.status, text: await r.text() };
    };
    await put("sent", "c_copper");
    await open(`${pageAt}/talk`, { name: "Tallis Quoin", email: "tallis@coppervale.example", note: "Secret words", t: old() }, from(70));
    await done();
    await open(`${pageAt}/talk`, { name: "Dana Whitfield", email: "dana.w@coppervale.example", note: "Second", t: old() }, from(71));
    await done();
    const both = json((await state()).pipeline!.mem_vera);
    check("the deal says who wrote", both.includes("Tallis Quoin") && both.includes("Dana Whitfield"));
    check("a member can't ask", (await admin("vera", { op: "sender", email: "tallis@coppervale.example" })).status === 403);
    check("a wrong address is refused in words", (await admin("admin", { op: "sender", email: "tallis" })).status === 400);
    const NONE = '{"leads":0,"deals":0,"pages":[]}';
    const look = await admin("admin", { op: "sender", email: "Tallis@Coppervale.example" });
    check("an admin sees two counts and nothing else, and nothing changed", look.text === '{"leads":1,"deals":1,"pages":[]}' && json((await state()).pipeline!.mem_vera) === both, look.text);
    // The member deleted the lead before the sender asked: the deal is still found.
    await L.dropLead(V, (await L.leadsView(V)).leads.find((x) => x.name === "Tallis Quoin")!.id);
    const kept = json([(await state()).proof, (await state()).inbox]);
    const { mailHashOf } = await import("../lib/table");
    check("a deleted lead leaves no name and no address behind, the bell's line too", !/tallis|"went"/i.test(kept) && !json(await state()).includes(mailHashOf("tallis@coppervale.example")), kept.match(/.{60}tallis.{60}/i)?.[0]);
    const again = await admin("admin", { op: "sender", email: "tallis@coppervale.example" });
    check("...so the address alone finds nothing", again.text === NONE, again.text);
    const T1 = { op: "sender", email: "tallis@coppervale.example", name: " tallis quoin " };
    const found = JSON.parse((await admin("admin", T1)).text) as Awaited<ReturnType<typeof L.forgetSender>>;
    check("...and the name finds the page it is on and how many deals, a part of it doesn't", found.leads === 0 && found.deals === 0 && found.pages.length === 1 && found.pages[0].page === "/proof/vera-tran" && found.pages[0].deals === 1 && Object.keys(found.pages[0]).join() === "key,page,deals" && !/mem_|pe_|tallis/i.test(json(found)) && (await admin("admin", { ...T1, name: "Tallis" })).text === NONE, found);
    const same0 = json((await state()).pipeline);
    await admin("admin", { ...T1, go: true });
    check("a name alone deletes nothing until its page is ticked", json((await state()).pipeline) === same0);
    {
      // A namesake on another member's page: only the ticked page changes, and only while it is what the admin saw.
      const was2 = structuredClone((await state()).pipeline);
      await I.mutate((s) => void ((s.pipeline!.mem_free ??= structuredClone(s.pipeline!.mem_vera)).entries = [{ ...structuredClone(s.pipeline!.mem_vera.entries[0]), id: "pe_other" }]));
      const two = JSON.parse((await admin("admin", T1)).text) as typeof found;
      check("a namesake's page is listed by itself", two.pages.length === 2 && new Set(two.pages.map((x) => x.page)).size === 2, two);
      const mineKey = two.pages.find((x) => x.page === "/proof/vera-tran")!.key;
      await admin("admin", { ...T1, go: true, sure: [mineKey] });
      const after = (await state()).pipeline!;
      check("...and stays when only the other is ticked", !/tallis/i.test(json(after.mem_vera)) && json(after.mem_free).includes("Tallis Quoin"));
      await I.mutate((s) => void (s.pipeline = structuredClone(was2)));
      await I.mutate((s) => void s.pipeline!.mem_vera.entries.push({ ...structuredClone(s.pipeline!.mem_vera.entries[0]), id: "pe_new" }));
      const late = await admin("admin", { ...T1, go: true, sure: [mineKey] });
      check("another deal since they looked: refused in words, nothing deleted", late.status === 409 && late.text.includes("Find them again.") && json((await state()).pipeline!.mem_vera).split("Tallis Quoin").length > 2, late);
      await I.mutate((s) => void (s.pipeline = was2));
    }
    check("a name another address still writes under is that person's", (await admin("admin", { ...T1, name: "Dana Whitfield" })).text === NONE);
    {
      // A deal no page's message touched is the member's own words.
      const own = structuredClone(await state());
      await I.mutate((s) => void delete s.pipeline!.mem_vera.entries[0].page);
      check("a deal no page made is never touched", (await admin("admin", T1)).text === NONE && json((await state()).pipeline!.mem_vera).includes("Tallis Quoin"));
      await I.mutate((s) => void (s.pipeline = own.pipeline));
    }
    await admin("admin", { ...T1, go: true, sure: found.pages.map((x) => x.key) });
    const s1 = await state();
    const e1 = s1.pipeline!.mem_vera.entries[0];
    check("gone: no name, address or word of theirs anywhere on file", !/tallis|quoin|secret words/i.test(json(s1)), json(s1).match(/.{80}(tallis|quoin).{80}/i)?.[0]);
    check("...the deal, its stage and the other person's line stay", e1.stage === "replied" && e1.log.some((x) => x.text === "Someone wrote to you from your page") && e1.log.some((x) => x.text === "Dana Whitfield wrote to you from your page") && (await L.leadsView(V)).leads.length === 1);
    check("...and there is nothing left to delete", (await admin("admin", T1)).text === NONE);
    await admin("admin", { op: "sender", email: "dana.w@coppervale.example", go: true });
    check("a lead that is still there goes the same way", !(await L.leadsView(V)).leads.length && !json((await state()).pipeline!.mem_vera).includes("Dana Whitfield"));
    await I.mutate((s) => void ((s.pipeline = before.p), (s.proof!.by.mem_vera.leads = before.l)));
  }

  say("\n8b. What a page says of being read");
  const at2 = (fn: unknown, url: string, o: { method?: string; headers?: Record<string, string>; body?: string } = {}) =>
    (fn as (r: unknown, c: unknown) => Promise<Response>)(new NextRequest(new URL(url, "http://localhost"), o), { params: Promise.resolve({ at: new URL(url, "http://localhost").pathname.split("/").slice(2) }) });
  const VIS = "ab12".repeat(8);
  const tellSeen = (at: string, body: unknown, more: Record<string, string> = {}, origin = O) => at2(PAGE.POST, `${at}/seen`, { method: "POST", headers: { origin, "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", ...from(40), ...more }, body: typeof body === "string" ? body : json(body) });
  const say2 = async (at: string, w: string, n?: number, more: Record<string, string> = {}, origin = O) => (await tellSeen(at, { v: VIS, w, z: "America/Chicago", ...(n ? { n } : {}) }, more, origin)).status;
  const V2 = await import("../lib/visitors/proofVisits");
  const got2 = () => V2.readsOf(VIS, "mem_vera", () => "Larkfield Energy");
  check("off: the page has no script and hears nothing", !(await open(pageAt)).text.includes("getRandomValues") && (await say2(pageAt, "opened")) === 404);
  process.env.RN_PROOF_TRACK = "1";
  const seenEnv = { RN_LOOK_HOME: "1", RN_LOOK2: "1", RN_VISITORS: "1", RN_VISITORS_POLICY: "draft", DATABASE_URL: "postgres://x:y@127.0.0.1:1/x" };
  Object.assign(process.env, seenEnv);
  const on2 = await open(pageAt);
  check("on: the page's script, and the form says what goes along", on2.text.includes("getRandomValues") && on2.text.includes("Vera gets your name, email, message and what you read here."), on2.text.slice(-300));
  const gpc = await at2(PAGE.GET, pageAt, { headers: { "sec-gpc": "1", ...from(41) } });
  check("a browser that asks not to be tracked: no script, and the form promises only what it does", !(await gpc.clone().text()).includes("getRandomValues") && ((t) => t.includes("Vera gets your name, email and message.") && !t.includes("what you read here"))(await gpc.text()));
  check("from another website: refused", (await say2(pageAt, "opened", 0, {}, "https://other.example")) === 403 && !got2().length);
  check("a program, a browser that asks not to be, and the member's own visit: nothing", (await say2(pageAt, "opened", 0, { "user-agent": "Googlebot/2.1" })) === 204 && (await say2(pageAt, "opened", 0, { dnt: "1" })) === 204 && (await say2(pageAt, "opened", 0, { cookie: `rn_table=${V}` })) === 204 && !got2().length);
  check("what can't be read: refused", (await tellSeen(pageAt, "{")).status === 400 && (await tellSeen(pageAt, { v: "x", w: "opened" })).status === 400 && (await tellSeen(pageAt, { v: VIS, w: "stole" })).status === 400 && (await tellSeen(pageAt, "x".repeat(400))).status === 400);
  await say2(pageAt, "opened");
  await new Promise((r) => setTimeout(r, 1100));
  await say2(pageAt, "seconds", 900);
  check("read here, never for longer than the time that passed", ((r) => r.length === 1 && r[0].kind === "case" && r[0].secs >= 1 && r[0].secs <= 6)(got2()), got2());
  const sent2 = await at2(PAGE.POST, `${pageAt}/talk`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...from(42) }, body: new URLSearchParams({ name: "Renee Oduya", email: "renee@norwood.example", note: "After reading", t: old(), v: VIS }).toString() });
  check("the lead holds what they read, and the visit goes on", sent2.headers.get("location")?.endsWith(`?v=${VIS}#sent`) === true && ((await L.leadsView(V)).leads.find((l) => l.note === "After reading")?.reads[0]?.title ?? "") === "Larkfield Energy", sent2.headers.get("location"));
  for (const k of Object.keys(seenEnv)) delete process.env[k];
  delete process.env.RN_PROOF_TRACK;

  say("\n9. Their own address");
  const D = await import("../lib/proof/domains");
  const { middleware } = await import("../middleware");
  check("off: no route, and a strange host is Merlin's own business", (await get(API.GET, "vera", "?host=1")).status === 404);
  process.env.RN_PROOF_DOMAINS = "1";
  check("no name of Merlin's to point at yet: said in words", (await refused(D.setHost(V, "proof.quillfern.example")))?.status === 503);
  const KEY = "k".repeat(32);
  Object.assign(process.env, { RN_PROOF_TARGET: "pages.merlin-proof.example", RN_PROOF_EDGE_KEY: KEY, RN_PROOF_CF_ZONE: "a".repeat(32) });
  check("without Cloudflare's token it isn't ready either", (await refused(D.setHost(V, "proof.quillfern.example")))?.status === 503);
  const TOKEN = "cf-token-for-the-suite-only";
  process.env.RN_PROOF_CF_TOKEN = TOKEN;
  for (const [x, w] of [["quillfern", "proof.yourcompany.com"], ["quillfern.example", "proof.quillfern.example"], ["www.quillfern.example", "proof.quillfern.example"], ["proof.example.com", "your own website"]] as const) check(`"${x}" is asked again, with an example`, ((await refused(D.setHost(V, x)))?.message ?? "").includes(w));
  let hv = (await D.setHost(V, "https://Proof.Quillfern.example/")).host!;
  const [cn, tx] = hv.records;
  check("two records: one to a name of Merlin's for this member alone, one that says it is theirs", hv.records.length === 2 && cn.type === "CNAME" && cn.name === "proof" && /^m[0-9a-f]{16}\.pages\.merlin-proof\.example$/.test(cn.value) && tx.name === "_merlin.proof" && /^merlin=[0-9a-f]{16}$/.test(tx.value) && hv.state === "add", hv);
  const HP = "proof.quillfern.example";
  // The real worker, with Merlin's routes behind it.
  const worker = (await import("../docs/proof-worker.js" as string)).default as { fetch(r: Request, env: { MERLIN: string; KEY: string }): Promise<Response> };
  const behind = async (r: Request): Promise<Response> => {
    const headers = new Headers(r.headers);
    headers.set("host", new URL(r.url).host);
    const m = await middleware(new NextRequest(r.url, { headers }) as never);
    const to = new URL(m.headers.get("x-middleware-rewrite") ?? "https://none/none");
    const req = new NextRequest(r.url, r.method === "POST" ? { method: "POST", headers, body: await r.text() } : { headers });
    return (r.method === "POST" ? PAGE.POST : PAGE.GET)(req as never, { params: Promise.resolve({ at: to.pathname.replace(/^\/proof\//, "").replace(/^\//, "").split("/").map(decodeURIComponent) }) } as never);
  };
  const net = globalThis.fetch;
  const there = async (p: string, post?: Record<string, string>, more: Record<string, string> = {}, key = KEY, at = HP) => {
    globalThis.fetch = (async (u: URL | string, o?: RequestInit) => behind(new Request(u, { method: o?.method, headers: o?.headers, body: o?.body, ...(o?.body ? { duplex: "half" } : {}) } as RequestInit))) as typeof fetch;
    try {
      const res = await worker.fetch(new Request(`https://${at}${p}`, post ? { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": "203.0.113.30", ...more }, body: new URLSearchParams(post).toString() } : { headers: { "cf-connecting-ip": "203.0.113.30", ...more } }), { MERLIN: O, KEY: key });
      return { status: res.status, to: res.headers.get("location"), text: /html/.test(res.headers.get("content-type") ?? "") ? await res.text() : "" };
    } finally {
      globalThis.fetch = net;
    }
  };
  // Cloudflare as its documentation has it: one zone's custom hostnames, and only for the token.
  const { cloudflare } = await import("../lib/proof/front");
  const cf = { rows: [] as { id: string; hostname: string; status: string; ssl: { status: string } }[], calls: [] as string[], down: false, n: 0 };
  const cfAsk = (async (u: string, o: RequestInit) => {
    const url = new URL(u);
    cf.calls.push(`${o.method} ${url.pathname.split("/custom_hostnames")[1] || "/"}`);
    if (cf.down) throw new Error("down");
    const give = (status: number, result?: unknown) => new Response(JSON.stringify({ result }), { status });
    if (url.host !== "api.cloudflare.com" || !url.pathname.startsWith(`/client/v4/zones/${"a".repeat(32)}/custom_hostnames`) || new Headers(o.headers).get("authorization") !== `Bearer ${TOKEN}`) return give(403);
    const id = url.pathname.split("/custom_hostnames/")[1];
    const row = cf.rows.find((x) => x.id === id);
    if (o.method === "POST") {
      const b = JSON.parse(String(o.body)) as { hostname: string; ssl: { method: string; type: string } };
      if (b.ssl.method !== "http" || b.ssl.type !== "dv" || cf.rows.some((x) => x.hostname === b.hostname)) return give(409);
      cf.rows.push({ id: `h${++cf.n}`, hostname: b.hostname, status: "active", ssl: { status: "active" } });
      return give(201, cf.rows.at(-1));
    }
    if (!id) return give(200, cf.rows.filter((x) => x.hostname === url.searchParams.get("hostname")));
    if (!row) return give(404);
    if (o.method === "DELETE") cf.rows.splice(cf.rows.indexOf(row), 1);
    if (o.method === "PATCH") row.status = row.ssl.status = "active";
    return give(200, row);
  }) as unknown as typeof fetch;
  const front = cloudflare(cfAsk);
  check("not theirs yet: nothing stands there, and no link leads there", (await there("/")).status === 404 && (await S.proofView(V, { origin: O })).home!.url === `${O}/proof/vera-tran`);
  const say1 = (h: { txt: string[] | null; cname: string[] | null; open?: boolean }) => ({ txt: async () => h.txt, cname: async () => h.cname, open: async () => (h.open === false || !cf.rows.some((x) => x.hostname === HP) ? null : (await there("/merlin-check")).text), front });
  hv = (await D.checkHost(V, say1({ txt: [], cname: [cn.value] }))).host!;
  check("one record there: it waits, says which, and Cloudflare is asked nothing", hv.state === "wait" && hv.records[0].ok && !hv.records[1].ok && !cf.calls.length, hv);
  await D.setHost(tok("dana"), HP);
  await D.checkHost(tok("dana"), say1({ txt: [tx.value], cname: [cn.value] }));
  check("another member's word for it is not enough", (await D.hostFor(tok("dana"))).host!.state !== "live" && !cf.calls.length);
  cf.down = true;
  hv = (await D.checkHost(V, say1({ txt: [tx.value], cname: [cn.value] }))).host!;
  check("Cloudflare doesn't answer: it waits", hv.state === "wait" && hv.records.every((x) => x.ok), hv);
  cf.down = false;
  hv = (await D.checkHost(V, say1({ txt: [tx.value], cname: [cn.value] }))).host!;
  check("both there: Merlin adds it at Cloudflare, opens it, and it is live", hv.state === "live" && cf.rows.length === 1 && cf.rows[0].hostname === HP && json((await state()).proof!.by.mem_vera.host).includes(cf.rows[0].id), hv);
  const slug = pageAt.split("/").pop()!;
  const hp = await there(`/${slug}`);
  check("the page stands there, and its links are that address's own", hp.status === 200 && hp.text.includes(`<link rel="canonical" href="https://${HP}/${slug}">`) && !hp.text.includes("/proof/vera-tran") && hp.text.includes(`action="/${slug}/talk"`), hp.text.match(/.{40}\/proof\/vera-tran.{20}/)?.[0]);
  check("the Proof page is its front page", (await there("/")).text.includes(`href="/${slug}"`));
  check("Merlin's address leads there", ((r) => r.status === 302 && r.res.headers.get("location") === `https://${HP}/${slug}`)(await open(pageAt)));
  check("the form there: back to the page there", (await there(`/${slug}/talk`, { name: "Dana Whitfield", email: "dana@birchwell.example", note: "From your own address", t: old() })).to === `/${slug}#sent`);
  await until(async () => ((await state()).proof?.by.mem_vera.leads ?? []).every((x) => x.settled));
  const HK = { "x-merlin-key": KEY, "x-merlin-host": HP };
  check("nothing else of Merlin is there", (await there("/privacy")).status === 404 && (await (API.GET as unknown as (r: unknown) => Promise<Response>)(new NextRequest(`${O}/api/proof`, { headers: { ...HK, cookie: `rn_table=${V}` } }))).status === 404);
  await S.unpublish(V, lark);
  check("Unpublish: gone there at once", (await there(`/${slug}`)).status === 404 && (await there("/")).status === 404);
  await S.publish(V, lark, {});
  const H = await import("../lib/proof/host");
  const { clientAddress, clientIp } = await import("../lib/rateLimit");
  const asks = (h: Record<string, string>) => new Request(`${O}/`, { headers: h });
  const real1 = { "x-forwarded-for": "198.51.100.7" };
  check("the reader's own address comes through the worker, on every read of it", clientAddress(asks({ ...real1, ...HK, "x-merlin-ip": "203.0.113.30" })) === "203.0.113.30" && clientIp(asks({ ...real1, ...HK, "x-merlin-ip": "2001:db8::30" })) === "2001:db8::30");
  for (const [n, k] of [["no key", {}], ["a wrong key", { "x-merlin-key": "j".repeat(32) }], ["an empty key", { "x-merlin-key": "" }]] as [string, Record<string, string>][]) {
    const h = { ...real1, "x-merlin-host": HP, "x-merlin-ip": "203.0.113.99", ...k };
    check(`${n}: no other member's address, and no other visitor`, H.proofHost(asks(h)) === null && clientAddress(asks(h)) === "198.51.100.7");
  }
  check("a member's address in the usual headers says nothing", H.proofHost(asks({ host: HP, "x-forwarded-host": HP })) === null);
  check("a path that names an address opens nothing by itself", (await open(`${O}/proof/~host/${HP}/${slug}`)).status === 404);
  check("a worker with another key gets nowhere", (await there(`/${slug}`, undefined, {}, "j".repeat(32))).status === 404);
  const lied = { "x-merlin-host": "proof.other.example", "x-merlin-ip": "203.0.113.99", "x-merlin-key": "x" };
  check("a reader who sends those headers to the worker changes nothing", (await there(`/${slug}`, undefined, lied)).status === 200);
  check("an address nobody has: nothing", (await there("/", undefined, {}, KEY, "proof.other.example")).status === 404);
  const target = cn.value;
  const behindTheirs = await there(`/${slug}`, undefined, { "x-forwarded-host": target, "x-original-host": target, "cdn-loop": "cloudflare" });
  check("a member behind their own Cloudflare: the page is theirs by the request's address, whatever name the route matched", behindTheirs.status === 200 && !behindTheirs.text.includes(target));
  check("  and the name their record points at is no address of anybody", (await there("/", undefined, {}, KEY, target)).status === 404);
  check("the key with no readable address: nobody's, never the worker's own", clientAddress(asks({ ...real1, ...HK })) === "unknown");
  const DAYMS = 86_400_000;
  await D.hostTick(Date.now() + DAYMS, { txt: async () => null, cname: async () => null, open: async () => null, front });
  check("no answer from the network: nothing changes", (await D.hostFor(V)).host!.state === "live");
  await D.hostTick(Date.now() + 2 * DAYMS, say1({ txt: [], cname: [] }));
  const once = (await D.hostFor(V)).host!.state === "live";
  await D.hostTick(Date.now() + 3 * DAYMS, say1({ txt: [], cname: [] }));
  check("the records gone two days in a row: dropped, and Merlin's address serves again", once && (await D.hostFor(V)).host!.state === "wait" && (await there("/")).status === 404 && (await open(pageAt)).status === 200);
  await D.checkHost(V, say1({ txt: [tx.value], cname: [] }));
  check("behind their own Cloudflare no CNAME shows: the TXT record and the open address are enough", (await D.hostFor(V)).host!.state === "live" && (await D.hostFor(V)).host!.records.every((x) => x.ok));
  await D.hostTick(Date.now() + 5 * DAYMS, say1({ txt: [], cname: [] }));
  await D.hostTick(Date.now() + 6 * DAYMS, say1({ txt: [], cname: [] }));
  const quiet = say1({ txt: [], cname: [] });
  await D.hostTick(Date.now() + 3 * DAYMS, quiet);
  check("dropped at Cloudflare too", !cf.rows.length && !(await state()).proof!.off?.length, cf.rows);
  await D.checkHost(V, say1({ txt: [tx.value], cname: [cn.value] }));
  cf.rows[0].status = "moved";
  await D.checkHost(V, say1({ txt: [tx.value], cname: [cn.value] }));
  check("records back: live again, and an address Cloudflare gave up on is asked for once more", (await D.hostFor(V)).host!.state === "live" && cf.rows.length === 1 && cf.rows[0].status === "active");
  await D.dropHost(V);
  cf.down = true;
  await D.hostTick(Date.now(), quiet);
  const kept1 = (await state()).proof!.off?.length;
  cf.down = false;
  delete process.env.RN_PROOF_DOMAINS;
  await D.hostTick(Date.now(), quiet);
  process.env.RN_PROOF_DOMAINS = "1";
  check("taken off: tried at Cloudflare until it is gone, with the switch off too", kept1 === 1 && !cf.rows.length && !(await state()).proof!.off?.length);
  await D.setHost(V, HP);
  const mine = (await D.hostFor(V)).host!;
  await D.checkHost(V, say1({ txt: [mine.records[1].value], cname: [mine.records[0].value] }));
  check("one more, for the closed account below", cf.rows.length === 1);
  check("no log holds the token, the key or an address", ((xs) => xs.some((x) => x.includes("proof addresses:")) && !xs.some((x) => x.includes(TOKEN) || x.includes(HP) || x.includes(KEY)))(logged.filter((x) => !/^(ok|FAIL)/.test(x))));

  say("\n10. Privacy");
  {
    // Me.pageLeads is read from State.proof for the member whose table it is (test-viewparts.mts byOwnId): no one else's says a word of it.
    const book = (await state()).proof!.by.mem_vera;
    const mine = (book.leads ?? []).flatMap((l) => [l.id, l.email, ...(l.note && l.note.length > 8 ? [l.note] : [])]).concat(book.slug, book.host?.code ?? []);
    const seen = async (who: string | null) => ((v) => ({ told: "pageLeads" in (v.me ?? {}), held: mine.filter((x) => json(v).includes(x)) }))(await T.buildView(who, { fresh: true }));
    check("her own table says someone wrote", mine.length > 6 && (await seen(V)).told);
    for (const [who, t] of [["another member's", tok("dana")], ["an admin's", tok("admin")], ["Nobody's", null]] as const) {
      const got = await seen(t);
      check(`${who} table holds nothing of her public pages`, !got.told && !got.held.length, got);
    }
    const theirs = await S.proofView(tok("dana"));
    check("nor does another member's Proof page", !Object.keys(theirs.pages).length && !mine.some((x) => json(theirs).includes(x)));
  }
  check("another member gets none of them", !(await L.leadsView(tok("dana"))).leads.length && (await refused(L.dropLead(tok("dana"), birch.id)))?.status === 404);
  check("nothing of a lead or a page is in the log", !/dana@birchwell|Whitfield|first sales team/.test(logged.filter((x) => !/^(ok|FAIL)/.test(x)).join("\n")));
  await L.dropLead(V, birch.id);
  check("deleted by the member: gone", !json((await state()).proof!.by.mem_vera).includes(birch.id) && !json((await state()).proof!.by.mem_vera).includes("first sales team"));
  await T.tableInternals.mutate((s, seed) => void T.tableInternals.purgeMember(s, seed, "mem_vera", new Date().toISOString()));
  check("account closed: every page, lead and company goes", !(await state()).proof?.by.mem_vera && (await open(pageAt)).status === 404 && !json((await state()).proof).includes("Quillfern"));
  await D.hostTick(Date.now(), quiet);
  check("and its own address goes at Cloudflare", !cf.rows.length && !(await state()).proof!.off?.length);
  void FULL_PAGE;
}
const CLIENTS: [string, string, string, string, string][] = [
  ["Larkfield Energy", "larkfield.example", "Win rate", "18%", "31%"],
  ["Dunmere Freight", "dunmere.example", "Days to close", "94", "58"],
  ["Coppervale Health", "coppervale.example", "Meetings a week", "4", "17"],
];
/** The whole way in a real browser, on the built app. */
async function served() {
  say("\n11. Served");
  const pw = findPlaywright();
  if (!pw) throw new Error("Playwright isn't installed here (npm i -g playwright).");
  const shots = shotsDir();
  const port = Number(process.env.PROOF_PORT || process.env.PORT || 5897);
  for (const width of [390, 1440]) {
    const sdir = newDir(`proof-${width}`);
    writeData(sdir);
    const app = await startApp(port, sdir, 0, {
      RN_CASES: "1", RN_CASE_PAGES: "1", RN_PROOF_LEADS: "1", RN_PROOF_DOMAINS: "1", RN_PROOF_TARGET: "pages.merlin-proof.example", RN_PROOF_EDGE_KEY: "k".repeat(32), RN_PROOF_CF_ZONE: "a".repeat(32), RN_PROOF_CF_TOKEN: "cf-token-for-the-suite-only",
      RN_ABOUT_TEST_PORT: process.env.RN_ABOUT_TEST_PORT!, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require ${dns}`.trim(),
    });
    const browser = await pw.chromium.launch();
    try {
      const ids: string[] = [];
      const ask = async (at: string, body: unknown) => {
        const res = await fetch(`${app.base}${at}`, { method: "POST", headers: { "content-type": "application/json", origin: app.base, cookie: `rn_table=${V}` }, body: JSON.stringify(body) });
        return { status: res.status, j: (await res.json()) as Record<string, unknown> };
      };
      for (const [name, web, k, before, after] of CLIENTS) {
        const made = await ask("/api/cases", { op: "save", client: { name, site: web }, role: "Fractional VP Sales", start: "2025-03", end: "2025-12", wrong: ["Founders closed every deal"], did: ["Wrote the sales process", "Hired two reps"], nums: [{ k, before, after, src: { kind: "crm" } }], quote: { text: `${name.split(" ")[0]} sells without me now.`, by: "Marcus Bell", title: "CEO", src: { kind: "member" } } });
        ids.push(String(made.j.id));
        await ask("/api/cases", { op: "ready", id: made.j.id });
      }
      const phone = width === 390;
      const view = { viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: shots ? 2 : 1 };
      const c = await browser.newContext({ ...view, permissions: ["clipboard-read", "clipboard-write"] });
      await c.addCookies([{ name: "rn_table", value: V, url: app.base }]);
      const g = await c.newPage();
      await watchNotices(g);
      const errs: string[] = [];
      g.on("pageerror", (e) => errs.push(String(e)));
      const shot = async (name: string, p = g) => {
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        check(`${name} at ${width}: no sideways scroll`, wide <= 1, wide);
        if (!shots) return;
        await p.waitForTimeout(500);
        await p.screenshot({ path: path.join(shots, `${name}-${width}.png`), fullPage: true });
      };
      const look = async () => {
        await g.locator("[data-look-page] iframe").waitFor({ timeout: 20_000 });
        await g.waitForFunction(() => ((f) => !!f?.contentDocument?.querySelector(".mpf"))(document.querySelector<HTMLIFrameElement>("[data-look-page] iframe")), null, { timeout: 20_000 });
      };
      await g.goto(`${app.base}/?p=evidence`);
      await g.locator("[data-open-proof]").waitFor({ timeout: 40_000 });
      await shot("01-bank");
      await g.locator("[data-open-proof]").click();
      await g.locator("[data-company]").waitFor();
      check("their company is asked once, first", /Your company on every case study/.test(await g.locator("[data-company] h1").innerText()));
      await g.getByLabel("Your company’s website").fill("quillfern.example");
      await g.getByLabel("Name", { exact: true }).fill("Quillfern Advisory");
      await g.locator(".prf-hold").filter({ hasText: "Quillfern Advisory" }).waitFor();
      await g.locator(".cst-wait").waitFor({ state: "detached", timeout: 30_000 });
      await g.getByLabel("Your logo (PNG or JPG)").setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from(LOGO.split(",")[1], "base64") });
      await g.locator(".prf-mark img").first().waitFor();
      await g.getByLabel("Main color").fill("#1d2452");
      await g.getByLabel("Second color").fill("#ff6a4d");
      await shot("02-company");
      await g.getByRole("button", { name: "Save my company" }).click();
      await g.locator("[data-public]").waitFor();
      await look();
      check("the public page is shown before anything is public", /Only you can see this/.test(await g.locator(".prf-adr").innerText()) && (await fetch(`${app.base}/proof/vera-tran`)).status === 404);
      await shot("03-check");
      const theirName = await g.locator("[data-public]").getAttribute("data-public");
      await g.locator("[data-publish]").click();
      await g.locator("[data-start-proof]").waitFor();
      check("the first one public: the Proof page is offered", (await g.locator("[data-start-proof] h1").innerText()).includes("Start your Proof page") && (await g.locator(".prf-ok").innerText()).includes(theirName!));
      await look();
      await shot("04-first");
      await g.locator("[data-publish-home]").click();
      await g.locator("[data-proof-edit]").waitFor();
      check("the Proof page is public", (await fetch(`${app.base}/proof/vera-tran`)).status === 200);
      for (const [n, id] of ids.entries()) {
        const row = g.locator(`[data-on-proof="${CLIENTS[n][0]}"]`);
        if (await row.locator("[role=switch]").count()) continue;
        await row.getByRole("button", { name: "Check and publish" }).click();
        await g.locator("[data-publish]").click();
        await g.locator("[data-unpublish]").waitFor();
        await g.getByRole("button", { name: "Your Proof page" }).click();
        await g.locator("[data-proof-edit]").waitFor();
        void id;
      }
      check("three on the page, one leads it", (await g.locator('[data-on-proof] [role=switch][aria-checked="true"]').count()) === 3 && (await g.getByText("Leads the page").count()) === 1);
      const third = g.locator("[data-on-proof]").nth(2);
      const lead = await third.getAttribute("data-on-proof");
      await third.getByRole("button", { name: "Put first" }).click();
      await g.locator("[data-on-proof]").first().filter({ hasText: lead! }).waitFor();
      const list = await (await fetch(`${app.base}/proof/vera-tran`)).text();
      check("Put first: it leads the public page too", ((at) => at.every((x) => x > 0) && at[0] === Math.min(...at))([lead!, ...CLIENTS.map((x) => x[0]).filter((x) => x !== lead)].map((n) => list.replace(/<head>.*?<\/head>/s, "").indexOf(n))));
      await g.getByLabel("The headline").fill("Sales teams that run without their founders");
      await g.getByRole("button", { name: "Save the headline" }).click();
      await g.waitForTimeout(800);
      check("their headline is on the page", (await (await fetch(`${app.base}/proof/vera-tran`)).text()).includes("Sales teams that run without their founders"));
      await look();
      await shot("05-proof");
      if (await g.locator("[data-own-open]").count()) {
        await g.locator("[data-own-open]").click();
        await g.locator('[data-own-address="none"]').waitFor();
        await look();
        await shot("06-own");
        check("their own address, the page at it, and one way to leave it be", (await g.locator("[data-own-address]").innerText()).includes("proof.quillfern.example") && (await g.locator("[data-own-keep]").count()) === 1);
        await g.locator("[data-own-records]").click();
        await g.locator('[data-own-address="add"]').waitFor();
        check("two records to add, each with a name and a value to copy", (await g.locator(".prf-recs li").count()) === 2 && (await g.locator(".prf-recs button").count()) === 4);
        await g.context().grantPermissions(["clipboard-read", "clipboard-write"]);
        await g.locator("[data-web-note]").click();
        const note = await g.evaluate(() => navigator.clipboard.readText());
        const codes = await g.locator(".prf-recs code").allInnerTexts();
        check("one tap copies a message for their web person, with both records", codes.length === 4 && codes.every((x) => note.includes(x)) && /^Hi,/.test(note) && /DNS records/.test(note), note);
        await g.locator("[data-own-address]").scrollIntoViewIfNeeded();
        await shot("06-address");
        await g.locator("[data-own-keep]").click();
        await g.locator("[data-proof-edit]").waitFor();
        await g.locator("[data-own-open]").getByText("Use my address").waitFor();
      }

      /* A reader, signed in nowhere. */
      const r = await (await browser.newContext(view)).newPage();
      const page = `/proof/vera-tran`;
      await r.goto(`${app.base}${page}`);
      await shot("07-public-proof", r);
      const link = await r.locator('.mpf a[href*="/proof/vera-tran/"]').first().getAttribute("href");
      await r.goto(new URL(link!, app.base).href);
      await shot("08-public-case", r);
      await r.locator('a[href="#talk"]').first().click();
      await r.locator("#talk").waitFor();
      await shot("09-talk", r);
      const f = r.locator("#talk");
      // Nobody types that fast: a form sent at once is kept as doubtful, and adds no company.
      await r.waitForTimeout(5000);
      await f.locator('input[name="name"]').fill("Dana Whitfield");
      await f.locator('input[name="email"]').fill("dana@birchwell.example");
      await f.locator('input[name="note"]').fill("We just hired our first sales team. Can we talk this week?");
      await f.locator('button[type="submit"], button:not([type])').first().click();
      await r.waitForURL(/#sent/, { timeout: 15_000 });
      check("a reader writes, and is thanked in the same window", await r.locator("#sent").isVisible());
      await shot("10-sent", r);

      let leads: { id: string; deal: { id: string } | null }[] = [];
      for (let k = 0; k < 60 && !leads[0]?.deal; k++) {
        leads = ((await (await fetch(`${app.base}/api/proof?leads=1`, { headers: { cookie: `rn_table=${V}` } })).json()) as { leads: typeof leads }).leads;
        await r.waitForTimeout(500);
      }
      check("the lead is Vera's, with a deal", leads.length === 1 && !!leads[0].deal, leads);
      await g.goto(`${app.base}/?p=evidence`);
      await g.locator("[data-new-leads]").waitFor({ timeout: 40_000 });
      await shot("11-bank-lead");
      await g.locator("[data-new-leads] button").click();
      await g.locator('[data-lead="Dana Whitfield"]').waitFor();
      await shot("12-leads");
      await g.goto(`${app.base}/?p=evidence&lead=${leads[0].id}`);
      await g.locator('[data-lead-open="Dana Whitfield"]').waitFor({ timeout: 40_000 });
      check("the link in the email opens the message", /Dana Whitfield wants to talk to you\./.test(await g.locator("[data-lead-open] h1").innerText()) && (await g.locator("[data-reply]").getAttribute("href"))!.startsWith("mailto:dana@birchwell.example"));
      await shot("13-lead");
      await g.locator("[data-lead-undo]").click();
      await g.locator("[data-moved]").waitFor({ state: "detached" });
      check("Undo takes the company off again", !(await g.getByRole("button", { name: "Open the deal" }).count()));
      await g.locator(".cst-back").click();
      await g.locator(".cst-back").click();
      await g.locator("[data-open-proof]").click();
      await g.locator("[data-proof-edit]").waitFor();
      await g.locator("[data-home-off]").click();
      await g.getByRole("alertdialog").getByRole("button", { name: "Take it down" }).click();
      await g.locator("[data-proof-edit]").waitFor({ state: "detached" });
      check("Take it down works at once", (await fetch(`${app.base}/proof/vera-tran`)).status === 404);
      const said = await noticesTwice(g);
      check("every notice is one sentence", said.seen.length > 0 && !said.bad.length, said);
      check("no error in the page", !errs.length, errs);
    } finally {
      await browser.close();
      await app.stop();
    }
  }
}
await run().catch((e: Error) => check("the run came to its end", false, e.stack));
if (process.env.PROOF_SERVED !== "0") await served().catch((e: Error) => check("the served part came to its end", false, e.stack));
site.close();
say(`\n${count.passes} passed, ${count.failures} failed`);
process.exit(count.failures ? 1 : 0);
