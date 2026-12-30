/**
 * Click through to the thing you see, and edit your own past work (owner, Dec 15, 2026: "Whenever I see a logo and a name,
 * I should be able to click it and get directly to that company page or that seat view"; "a pretty big function is
 * missing: editing the companies I've worked at previously, and the seats"; "'Everything on file' is buried all the way
 * at the bottom"; "Industry says 'Under review' and shows no industry").
 *
 *  1. source    one shared company link (app/post/CoLink.tsx) in every place that shows a company's logo and name; the
 *               seat editor lists every fact of a seat with its button; Your seats, the seat cards, All seats, the
 *               company record and Lookalikes open the seat editor for the member's own seat; Key facts under the
 *               company header; no em dashes in what this adds.
 *  2. review    in process on a made-up seed: a fact a member added that two members reported shows to its adder
 *               plainly, to everyone else with Verify (and a confirmation earns 1 credit), and stays hidden for its
 *               reporters; a fact from our own records two members reported stays hidden; the adder and a reporter
 *               can't verify it; a locked company on Free shows its free facts with Verify, never its name.
 *  3. browser   on the journey's made-up seed and state (BASE): the Pro member's past seats; Lookalikes' former client is a
 *               link to its company; every Your seats row has Edit seat, which opens the editor; Change title saves;
 *               Remove takes the seat off; a company page has Key facts near the top, and a reported fact shows its
 *               value with Verify, which confirms it.
 *
 *   npx tsx scripts/test-edit.mts
 *   BASE=http://localhost:PORT npx tsx scripts/test-edit.mts   (a server on the journey's made-up seed and state, RN_UI3=on)
 *   SHOTS=<dir> also saves screenshots at 390 and 1280, deviceScaleFactor 2.
 * Every person and company is made up.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const BASE = (process.env.BASE || "").replace(/\/$/, "");
const SHOTS = process.env.SHOTS || "";

let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 500)}`}`);
};

/* =====================================================================================
 * 1. source
 * ===================================================================================== */
{
  const co = src("app/post/CoLink.tsx");
  check("1. CoLink is a real link to the company (?c=) that opens it in place", /href=\{`\?c=\$\{encodeURIComponent\(id\)\}`\}/.test(co) || /href=\{`\?c=\$\{id\}`\}/.test(co));
  check("1. CoLink opens through openCompany, which keeps the locked view for a locked company", /openCompany/.test(co) && /stopPropagation/.test(co));
  const uses: [string, string][] = [
    ["Lookalikes", "app/post/ui3/Lookalikes.tsx"],
    ["Your seats", "app/post/seatsPage/YourSeats.tsx"],
    ["All seats", "app/post/seatsPage/SeatsData.tsx"],
    ["the seat cards", "app/post/Seats.tsx"],
    ["the seat editor", "app/post/seatsPage/SeatEditor.tsx"],
    ["Home", "app/post/ui3/HomeLoop.tsx"],
    ["Home's moves", "app/post/ui3/HomeMoves.tsx"],
    ["Warm Paths", "app/post/ui3/Warm.tsx"],
    ["the pipeline", "app/post/ui3/work/pipeline/PipelinePage.tsx"],
    ["the Evidence Bank", "app/post/ui3/work/evidence/EvidencePage.tsx"],
    ["Proposals", "app/post/ui3/work/proposals/ProposalsHome.tsx"],
    ["Contracts", "app/post/ui3/work/contracts/ContractsPage.tsx"],
    ["Community", "app/post/ui3/work/community/pieces.tsx"],
  ];
  for (const [what, f] of uses) check(`1. ${what} links each company with CoLink`, /import \{ CoLink \} from "[./]+CoLink"/.test(src(f)) && /<CoLink\b/.test(src(f)));
  const lk = src("app/post/ui3/Lookalikes.tsx");
  check("1. Lookalikes: the former client card's head is a CoLink", /<CoLink[^>]*className="fc-top"/.test(lk));
  check("1. Lookalikes: the former client card's seat has Edit seat", /openSeatView\(/.test(lk) && />\s*Edit seat\s*</.test(lk));
  const ys = src("app/post/seatsPage/YourSeats.tsx");
  check("1. Your seats: each row has Edit seat and opens the editor", /data-edit-seat/.test(ys) && /<SeatEditor\b/.test(ys) && /Edit seat/.test(ys));
  const seats = src("app/post/Seats.tsx");
  check("1. the seat card has Edit seat and the editor", /data-edit-seat/.test(seats) && /<SeatEditor\b/.test(seats));
  const sd = src("app/post/seatsPage/SeatsData.tsx");
  check("1. All seats: the member's own seat opens its seat view, any other its company", /r\.yours[\s\S]{0,80}openSeatView\(c\.openSeats/.test(sd) || /openSeatView\(c\.openSeats/.test(sd));
  check("1. the company record's seats: your seat has Edit your seat", /openSeatView\(ui\.openSeats, e\.id\)/.test(src("app/post/company/sections/Seats.tsx")));
  check("1. the company page's seats: See the seats in full opens the seats, where your seat has Edit your seat", /<SeatsSection/.test(src("app/post/ui3/company/People.tsx")) || /<SeatsSection/.test(src("app/post/ui3/Company.tsx")));
  const se = src("app/post/seatsPage/SeatEditor.tsx");
  const seKeys = src("app/post/seatsPage/seatEdit.ts");
  for (const k of ["role", "function", "type", "status", "start", "end", "hours", "rate", "reason"]) check(`1. the seat editor lists ${k}`, new RegExp(`key: "${k}"`).test(seKeys) && /EDIT_FIELDS\.map/.test(se));
  check("1. the seat editor removes a seat with the existing notMine, behind a confirm", /type: "notMine"/.test(se) && /data-seat-remove/.test(se) && /setConfirm\("remove"\)/.test(se));
  const company = src("app/post/ui3/Company.tsx");
  check("1. Company facts are on the page once, and a locked company's are never taps", (company.match(/<Facts /g) ?? []).length === 1 && /v !== null && !hidden \? \(/.test(src("app/post/ui3/company/Cards.tsx")));
  const kf = src("app/post/ui3/company/Cards.tsx");
  check("1. Key facts: industry, size, revenue and HQ first", /\["industry", "hq", "employees", "revenue"/.test(kf));
  check("1. Key facts: a fact in review shows its value with Verify", /cell\.review \? <ReviewMark/.test(kf));
  const ui = src("app/post/ui.tsx");
  check("1. no fact cell says Under review with no value beside it", !/>\s*Under review\s*<\/span>\s*\)\s*;\s*\n\s*\}\s*\n\s*\}\s*\n\}/.test(ui) && /data-review="hidden"/.test(ui));
  for (const f of ["app/post/CoLink.tsx", "app/post/seatsPage/SeatEditor.tsx", "app/post/seatsPage/seatEdit.ts", "app/post/ui3/company/Cards.tsx"]) check(`1. no em dash in ${f}`, !src(f).includes("—"));
  // The editor's buttons are 2 to 4 words.
  const SeatEd = await import("../app/post/seatsPage/seatEdit.ts").catch((e) => (console.log(String(e)), null));
  if (SeatEd) {
    const words = SeatEd.EDIT_FIELDS.flatMap((x: { word: string }) => [`Change ${x.word}`, `Add ${x.word}`]);
    check("1. every editor button is 2 to 4 words", words.every((w: string) => w.split(/\s+/).length >= 2 && w.split(/\s+/).length <= 4), words);
    const k = SeatEd.editKind;
    check(
      "1. editKind: add when empty, change your own, the function or what our records said, report another member's",
      k("rate", { s: "empty" }) === "add" &&
        k("rate", { s: "value", v: "$1", ver: 0, mine: true }) === "change" &&
        k("function", { s: "value", v: "Sales", ver: 0 }) === "change" &&
        k("start", { s: "value", v: "2024-01", ver: 0, from: "records" }) === "change" &&
        k("reason", { s: "value", v: "Growth", ver: 0 }) === "report" &&
        k("role", { s: "locked", ver: 0 }) === null,
    );
  } else check("1. the seat editor loads in process", false);
}

/* =====================================================================================
 * 2. review (in process, on a made-up seed in a temporary folder)
 * ===================================================================================== */
{
  const dir = mkdtempSync(path.join(tmpdir(), "rn-edit-"));
  const DAY = 86_400_000;
  const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
  const member = (id: string, name: string, title: string) => ({ id, name, email: `${id}@example.com`, title, token: `tok-${id}` });
  const seed = {
    builtAt: ago(2),
    members: [
      { id: "m0", name: "Ari Admin", email: "admin-qa@example.com", title: "Founder", token: "tok-m0" },
      member("m1", "Ada Adder", "Fractional CRO"),
      member("m2", "Rex Reporter", "Fractional VP Sales"),
      member("m3", "Rita Reporter", "Fractional CMO"),
      member("m4", "Otto Other", "Fractional CFO"),
      member("m5", "Fran Free", "Fractional CTO"),
    ],
    companies: [
      { id: "c_acme", fields: { name: "Acmewidget Health Software", website: "acmewidget.example", employees: "51-200", hq: "Austin, TX" } },
      { id: "c_keep", fields: { name: "Keepwell Labs", website: "keepwell.example", industry: "Freight & Trucking" } },
      { id: "c_side", fields: { name: "Sideyard Goods", website: "sideyard.example" } },
    ],
    engagements: [],
    contacts: [],
  };
  writeFileSync(path.join(dir, "intel-seed.json"), JSON.stringify(seed));
  Object.assign(process.env, { RN_DATA_DIR: dir, RN_INTEL_SEED: path.join(dir, "intel-seed.json"), RN_STARTER_CREDITS: "25", RN_ADMIN_EMAILS: "admin-qa@example.com", RN_LOGO_LOOKUP: "off" });
  for (const k of ["RN_ABOUT", "RN_SCAN_TEST", "RESEND_API_KEY", "RN_EMAIL_FROM", "RN_SCAN", "RN_BILLING", "STRIPE_SECRET_KEY"]) delete process.env[k];
  const table = await import("../lib/table");
  const refused = async (tok: string, a: Parameters<typeof table.perform>[1]): Promise<string> => {
    try {
      await table.perform(tok, a);
      return "";
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  };
  const view = (id: string) => table.buildView(`tok-${id}`);
  const idByName = new Map<string, string>();
  {
    const v = await view("m0");
    for (const c of seed.companies) {
      const rec = v.companies.find((x) => x.name === c.fields.name);
      if (rec) idByName.set(c.id, rec.id);
    }
  }
  const id = (k: string) => idByName.get(k)!;
  const cell = async (who: string, co: string, field: string) => (await view(who)).companies.find((c) => c.id === id(co))?.cells[field] as Record<string, unknown> | undefined;
  const T = (co: string, field: string) => ({ entity: "company" as const, id: id(co), field });
  // m1 to m4 open the companies (2 credits each); m5 stays on a locked company.
  for (const who of ["m1", "m2", "m3", "m4"]) for (const co of ["c_acme", "c_keep", "c_side"]) await refused(`tok-${who}`, { type: "unlock", ...T(co, "identity") });
  const add = await refused("tok-m1", { type: "fill", ...T("c_acme", "industry"), value: "Software" });
  check("2. a member adds Software as the industry", add === "", add);
  // Reporting opens once a member added a fact of their own.
  await refused("tok-m2", { type: "fill", ...T("c_side", "employees"), value: "11-50" });
  await refused("tok-m3", { type: "fill", ...T("c_side", "revenue"), value: "$1M–$5M" });
  const r2 = await refused("tok-m2", { type: "report", ...T("c_acme", "industry") });
  const r3 = await refused("tok-m3", { type: "report", ...T("c_acme", "industry") });
  check("2. two members report it", r2 === "" && r3 === "", [r2, r3]);
  const adder = await cell("m1", "c_acme", "industry");
  // (The industry list files "Software" under its own name for it, the same for everyone.)
  check("2. its adder sees their industry plainly, with no review mark", adder?.s === "value" && !!adder.v && !adder.review, adder);
  const other = await cell("m4", "c_acme", "industry");
  check("2. another member sees the same industry with Verify", other?.s === "value" && other.v === adder?.v && other.review === "verify", other);
  const rep = await cell("m2", "c_acme", "industry");
  check("2. its reporter doesn't see it (they reported it)", rep?.s === "reported" && rep.byMe === true, rep);
  const locked = (await view("m5")).companies.find((c) => c.id === id("c_acme"));
  check("2. on Free a locked company shows its free industry with Verify, never its name", !!locked?.hidden && locked.name !== seed.companies[0].fields.name && locked.cells.industry?.s === "value" && (locked.cells.industry as { review?: string }).review === "verify", locked && { hidden: locked.hidden, cell: locked.cells.industry });
  check("2. the adder can't verify their own fact", /another member has to confirm it/.test(await refused("tok-m1", { type: "verify", ...T("c_acme", "industry") })));
  check("2. a reporter can't verify what they reported", /nothing here to confirm/.test(await refused("tok-m2", { type: "verify", ...T("c_acme", "industry") })));
  const before = (await view("m4")).me!.credits;
  const ok = await refused("tok-m4", { type: "verify", ...T("c_acme", "industry") });
  const after = (await view("m4")).me!.credits;
  check("2. Verify confirms it and earns 1 credit, as a confirmation does", ok === "" && after === before + 1, { ok, before, after });
  const again = await cell("m4", "c_acme", "industry");
  check("2. once confirmed it reads as confirmed by them", again?.s === "value" && again.iv === true, again);
  // A fact from our own records that two members reported stays hidden until an admin looks.
  await refused("tok-m2", { type: "report", ...T("c_keep", "industry") });
  await refused("tok-m3", { type: "report", ...T("c_keep", "industry") });
  const sys = await cell("m4", "c_keep", "industry");
  check("2. a fact from our own records two members reported stays out of sight", sys?.s === "reported" && !("v" in (sys ?? {})), sys);
  // One report hides it for its reporter alone.
  await refused("tok-m2", { type: "report", ...T("c_side", "revenue") });
  const one = await cell("m4", "c_side", "revenue");
  check("2. a single report leaves it as it was for everyone else", one?.s === "value" && !one.review, one);
}

/* =====================================================================================
 * 3. browser (BASE)
 * ===================================================================================== */
/* eslint-disable @typescript-eslint/no-explicit-any */
async function playwright(): Promise<any> {
  const { createRequire } = await import("node:module");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  try {
    return req("playwright");
  } catch {
    return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
}
const tokenOf = (i: number) => `tok-ci-qa${String(i).padStart(2, "0")}-${(i * 7919 + 104729).toString(36)}0000`;
const PRO = tokenOf(61);
const CLOSE = tokenOf(62);
const TRIAL = tokenOf(63);
const FREE = tokenOf(60);
/** The member's own seats, read from their table (seats sit under their company). */
const yoursOf = (v: any): any[] => (v?.companies ?? []).flatMap((c: any) => (c.engagements ?? []).filter((e: any) => e.yours));
const api = async (tok: string, action?: unknown) => {
  const r = await fetch(`${BASE}/api/table`, action ? { method: "POST", headers: { cookie: `rn_table=${tok}`, "content-type": "application/json", origin: BASE }, body: JSON.stringify({ action }) } : { headers: { cookie: `rn_table=${tok}` } });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};

if (!BASE) console.log("SKIP 3. browser: set BASE (a server on the journey's made-up seed and state, RN_UI3=on)");
else {
  // The Pro member's past seats, at two made-up companies of the seed (the first two a Pro member sees and holds no seat at).
  const pv = (await api(PRO)).json;
  const me = pv?.me;
  const picks = (pv?.companies ?? []).filter((c: any) => !c.hidden && c.name && !(c.engagements ?? []).some((e: any) => e.yours)).slice(0, 2);
  check("3. the Pro member can see two companies to add past seats at", picks.length === 2, picks.length);
  const holder = me?.name ?? "";
  const seats: [string, string, string, string][] = [
    ["Fractional VP Sales", "Sales", "2024-02", "2024-11"],
    ["Fractional CRO", "Sales", "2025-01", "Ongoing"],
  ];
  for (const [k, c] of picks.entries()) {
    const [role, fn, start, end] = seats[k];
    const r = await api(PRO, { type: "add", company: c.name, newEngagement: true, operatorMemberId: "me", engagementFields: { operator: holder, role, function: fn, type: "Fractional", start, end, status: end === "Ongoing" ? "Active" : "Ended" } });
    check(`3. a past seat is added (${k + 1})`, r.status === 200, r.json?.error);
  }
  // A fact a member added, reported by two others: the Pro member sees it with Verify. The Close member adds an industry
  // where none is on file; the trial and Free members each add a fact first (reporting opens then) and report it.
  const cv = (await api(CLOSE)).json;
  const target = (cv?.companies ?? []).find((c: any) => !c.hidden && c.cells?.industry?.s === "empty" && !picks.some((p: any) => p.id === c.id));
  let verifyCo = "";
  let verifyV = "";
  if (!target) check("3. a company with no industry on file for the review check", false);
  else {
    const fill = await api(CLOSE, { type: "fill", entity: "company", id: target.id, field: "industry", value: "Software" });
    check("3. the Close member adds Software as an industry", fill.status === 200, fill.json?.error);
    for (const tok of [TRIAL, FREE]) {
      // Reporting opens once a member added a fact of their own: each opens a company (free in the trial, 2 credits on Free) and adds one.
      const v = (await api(tok)).json;
      const FILLS: [string, string][] = [["hq", "Austin, TX"], ["employees", "11-50"], ["revenue", "$1M–$5M"]];
      const co = (v?.companies ?? []).find((c: any) => c.id !== target.id && FILLS.some(([f]) => c.cells?.[f]?.s === "empty"));
      if (co) {
        const [f, value] = FILLS.find(([x]) => co.cells?.[x]?.s === "empty")!;
        await api(tok, { type: "unlock", entity: "company", id: co.id, field: "identity" });
        const add = await api(tok, { type: "fill", entity: "company", id: co.id, field: f, value });
        check(`3. ${tok === TRIAL ? "the trial" : "the Free"} member adds a fact first`, add.status === 200, add.json?.error);
      }
      const rr = await api(tok, { type: "report", entity: "company", id: target.id, field: "industry" });
      check(`3. ${tok === TRIAL ? "the trial" : "the Free"} member reports it`, rr.status === 200, rr.json?.error);
    }
    const mine = (await api(CLOSE)).json?.companies?.find((c: any) => c.id === target.id)?.cells?.industry;
    check("3. its adder sees their industry plainly", mine?.s === "value" && !!mine.v && !mine.review, mine);
    const pro = (await api(PRO)).json?.companies?.find((c: any) => c.id === target.id)?.cells?.industry;
    check("3. the Pro member sees the same industry with Verify", pro?.s === "value" && pro.v === mine?.v && pro.review === "verify", pro);
    verifyV = String(mine?.v ?? "");
    verifyCo = target.id;
  }

  const pw = await playwright();
  const br = await pw.chromium.launch();
  const page = async (w: number, tok = PRO) => {
    const ctx = await br.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, deviceScaleFactor: 2, ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) });
    await ctx.addCookies([{ name: "rn_table", value: tok, url: BASE }]);
    const p = await ctx.newPage();
    const errors: string[] = [];
    p.on("pageerror", (e: Error) => errors.push(e.message));
    return { p, ctx, errors };
  };
  const shot = async (p: any, name: string) => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    await p.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  };
  try {
    for (const w of [390, 1280]) {
      /* ---- Lookalikes: the former client is a link to its company ---- */
      {
        const { p, ctx, errors } = await page(w);
        await p.goto(`${BASE}/?p=companies`, { waitUntil: "networkidle" });
        const like = p.getByRole("button", { name: /Find clients like my past clients/ }).first();
        // It is drawn once the list is worked out, seconds after the last request on a slow machine.
        await like.waitFor({ timeout: 60_000 }).catch(() => {});
        if (await like.count()) {
          await like.click();
          await p.locator(".fc-top").first().waitFor({ timeout: 15_000 }).catch(() => {});
          const top = p.locator(".fc-top").first();
          const tag = (await top.count()) ? await top.evaluate((el: Element) => `${el.tagName}:${el.hasAttribute("data-co-link")}`) : "none";
          check(`3. ${w}: Lookalikes' former client is a company link`, tag === "A:true", tag);
          const co = (await top.getAttribute("data-co-link").catch(() => null)) ?? "";
          const edit = p.locator(".fc-edit").first();
          check(`3. ${w}: Lookalikes' former client has Edit seat`, (await edit.count()) > 0 && /Edit seat/.test((await edit.textContent()) ?? ""));
          await top.scrollIntoViewIfNeeded().catch(() => {});
          await shot(p, `edit-lookalikes-${w}`);
          await top.click();
          await p.waitForTimeout(1200);
          const url = new URL(p.url());
          check(`3. ${w}: tapping it opens that company's page`, url.searchParams.get("c") === co || (await p.locator(`[data-co-facts], .cv-h`).count()) > 0, url.search);
        } else check(`3. ${w}: Lookalikes opens from Companies`, false);
        check(`3. ${w}: no page errors on Lookalikes`, errors.length === 0, errors);
        await ctx.close();
      }
      /* ---- Your seats: every row has Edit seat, which opens the editor ---- */
      {
        const { p, ctx, errors } = await page(w);
        await p.goto(`${BASE}/?p=seats`, { waitUntil: "networkidle" });
        await p.locator("[data-edit-seat]").first().waitFor({ timeout: 15_000 }).catch(() => {});
        if (w >= 1000) {
          const rows = await p.locator(".sp-table tbody tr:not(.sp-edit-tr):not(.sp-detail-tr)").evaluateAll((trs: Element[]) => trs.filter((tr) => tr.querySelector("[data-edit-seat]") || tr.querySelector(".sp-co")).map((tr) => !!tr.querySelector("[data-edit-seat]")));
          check(`3. ${w}: every seat row has Edit seat`, rows.length >= 2 && rows.every(Boolean), rows);
          const coLinks = await p.locator(".sp-table a.sp-co[data-co-link]").count();
          check(`3. ${w}: every seat row's company is a link`, coLinks >= 2, coLinks);
        } else check(`3. ${w}: the seat cards have Edit seat`, (await p.locator("[data-edit-seat]").count()) >= 2);
        await shot(p, `edit-yourseats-${w}`);
        await p.locator("[data-edit-seat]").first().click();
        const ed = p.locator("[data-seat-editor]").first();
        await ed.waitFor({ timeout: 10_000 }).catch(() => {});
        check(`3. ${w}: Edit seat opens the seat editor`, (await ed.count()) > 0);
        const fields = await ed.locator("[data-edit-field]").evaluateAll((els: Element[]) => els.map((e) => e.getAttribute("data-edit-field")));
        check(`3. ${w}: the editor lists every fact of the seat`, ["role", "function", "type", "status", "start", "end", "hours", "rate", "reason"].every((k) => fields.includes(k)), fields);
        await ed.scrollIntoViewIfNeeded().catch(() => {});
        await shot(p, `edit-seateditor-${w}`);
        if (w === 1280) {
          // Change title saves.
          const btn = ed.locator('[data-edit-field="role"] button').first();
          await btn.click();
          const input = ed.locator('[data-edit-field="role"] input').first();
          await input.fill("Fractional Head of Sales");
          await ed.locator('[data-edit-field="role"] button[type="submit"]').first().click();
          await p.waitForTimeout(1500);
          const saved = (await p.locator("[data-seat-editor]").first().locator('[data-edit-field="role"]').textContent().catch(() => "")) ?? "";
          const onServer = yoursOf((await api(PRO)).json).some((e: any) => e.cells?.role?.v === "Fractional Head of Sales");
          check("3. Change title saves", /Fractional Head of Sales/.test(saved) && onServer, { saved, onServer });
          // Remove takes the seat off.
          const n0 = yoursOf((await api(PRO)).json).length;
          await p.locator("[data-seat-editor] [data-seat-remove]").first().click();
          await p.locator("[data-seat-editor] .se-confirm .btn-danger").first().click();
          await p.waitForTimeout(1500);
          const n1 = yoursOf((await api(PRO)).json).length;
          check("3. Remove takes the seat off", n1 === n0 - 1, { n0, n1 });
        }
        check(`3. ${w}: no page errors on Your seats`, errors.length === 0, errors);
        await ctx.close();
      }
      /* ---- A company page: Key facts near the top, and Verify on a reported fact ---- */
      if (verifyCo) {
        const { p, ctx, errors } = await page(w);
        await p.goto(`${BASE}/?c=${encodeURIComponent(verifyCo)}`, { waitUntil: "networkidle" });
        const kf = p.locator("[data-co-facts]").first();
        await kf.waitFor({ timeout: 15_000 }).catch(() => {});
        check(`3. ${w}: the company page has Key facts`, (await kf.count()) > 0);
        const order = await p.evaluate(() => [...document.querySelectorAll("[data-co-fact]")].map((x) => x.getAttribute("data-co-fact")));
        check(`3. ${w}: each fact once, the industry first`, order[0] === "industry" && new Set(order).size === order.length, order);
        const ind = kf.locator('[data-co-fact="industry"]');
        const text = ((await ind.textContent().catch(() => "")) ?? "").replace(/\s+/g, " ");
        check(`3. ${w}: the reported industry shows its value with Verify, never Under review alone`, !!verifyV && text.includes(verifyV) && /Verify/.test(text) && !/Under review/.test(text), { text, verifyV });
        await kf.scrollIntoViewIfNeeded().catch(() => {});
        await shot(p, `edit-company-after-${w}`);
        if (w === 390) {
          const b = ind.locator('[data-review="verify"]');
          const box = await b.boundingBox();
          check("3. 390: Verify is a big enough tap (44px)", !!box && box.height >= 44, box);
        }
        if (w === 1280) {
          const before = (await api(PRO)).json?.me?.credits;
          await ind.locator('[data-review="verify"]').click();
          await p.locator('[data-co-fact="industry"] [data-review="verified"]').waitFor({ timeout: 10_000 }).catch(() => {});
          const after = (await api(PRO)).json?.me?.credits;
          check("3. Verify confirms it and earns 1 credit", (await p.locator('[data-co-fact="industry"] [data-review="verified"]').count()) > 0 && after === before + 1, { before, after });
        }
        check(`3. ${w}: no page errors on the company page`, errors.length === 0, errors);
        await ctx.close();
      }
    }
  } finally {
    await br.close();
  }
}

console.log(`\nSUMMARY ${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
