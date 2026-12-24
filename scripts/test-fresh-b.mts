/**
 * The fresh-eyes walkthrough's flow findings (docs/fresh-eyes.md, first run 2026-12-05): things a member couldn't do, or that
 * led nowhere. Source checks in process, then, with BASE set (a server with and RN_UI3=on on the journey's made-up
 * seed and state), the same in Chromium at 1440 and as an iPhone 13:
 *
 *  1. new-cmo-warm-intro-1: the company page's Draft a note opens the note, every time (the Next move and the header's
 *     Draft a note at the deal's first stage); with nobody named who decides, Ways in says so with the way to find them.
 *  2. new-cmo-warm-intro-2: Warm Paths before any of the member's own contacts says "To get introduced, connect your
 *     network. Until then you can write to who decides."; a past fractional not on Merlin is a way in only with an action:
 *     Find them on LinkedIn, and the ask for an introduction drafted to copy (nothing sent).
 *  3. invite-friend-1/2/3: the invite sheet has an email field that opens the invite in the member's own mail; a name not on
 *     file is never an error; Copy link says Copied on itself; the second copy button says what it copies.
 *  4. fix-company-fact-1/3/4: the facts in the company header (HQ included) open their fact sheet; the Full record's "⋯" is
 *     pressable; the HQ's placeholder never looks like a value; a fix waiting on the HQ is marked beside the HQ only.
 *  5. new-cmo-warm-intro-9: Home's first move is step 1's own action while step 1 is next, and today's other moves wait.
 *  6. new-cmo-warm-intro-5/6: the join buttons keep the owner's Find your way in; the line after it promises only what happens next.
 *  7. cross-onboarding-banner, cross-hover, trial-decider-email-3: the step strip stays (no Hide, owner rule), the path legend shows only
 *     with paths to compare, and the spend question's button names the thing (See email).
 *
 *   npx tsx scripts/test-fresh-b.mts
 *   BASE=http://localhost:PORT FRESH_TRIAL=tok-ci-qa63-cxre0000 FRESH_FREE=tok-ci-qa60-cffh0000 npx tsx scripts/test-fresh-b.mts
 * Every person and company is made up.
 */
import { readFileSync } from "node:fs";
import Module, { register } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The app's stylesheets are read as text below, never run.
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const BASE = (process.env.BASE || "").replace(/\/$/, "");
const TRIAL = process.env.FRESH_TRIAL || "tok-ci-qa63-cxre0000";
const FREE = process.env.FRESH_FREE || "tok-ci-qa60-cffh0000";
const COMPANY = process.env.FRESH_COMPANY || "Larkspur Freight Qaco18";
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 500)}`}`);
};

/* ---------- in process ---------- */
const model = src("app/post/company/companyModel.ts");
const page = src("app/post/company/CompanyPage.tsx");
const wayin = src("app/post/company/sections/WayIn.tsx");
const seats = src("app/post/company/sections/Seats.tsx");
const warm = src("app/post/ui3/Warm.tsx");
const people = src("app/post/ui3/CompanyPeople.tsx");
const ask = src("app/post/IntroAsk.tsx");
const inv = src("app/post/ui3/JourneyInvite.tsx");
const co3 = src("app/post/ui3/Company.tsx");
const tap = src("app/post/ui3/FactTap.tsx");
const coCss = src("app/post/company/company.css");
const home = src("app/post/ui3/Home.tsx");
const jr = src("app/post/ui3/Journey.tsx");
const sl = src("app/landing/skin/SkinLanding.tsx");
const jf = src("app/landing/JoinForm.tsx");
const ui = src("app/post/ui.tsx");
const facts = src("app/post/company/sections/Facts.tsx");
const fields = src("lib/tableFields.ts");

check("1. the Next move's Draft a note to who decides opens the note (go: draft), never a tab switch", /go: "draft", draftId: buyer\.p\.id, btn: `Draft a note to/.test(model) && !/go: "ways", btn: `Draft a note to/.test(model));
check("1. the deal's first stage (Draft a note) opens the note to who decides when one is named", /deal\.stage === "reach" && p\.go === "ways" && !c\.hidden\) \{\s*const to = noteBuyerOf\(i, o\.fn \?\? null\);/.test(model) && /runGo\(prim\.go === "ways" && deal\?\.stage === "reach" \? "draft" : prim\.go\)/.test(page));
check("1. runGo('draft') opens the buyer's note on the page, else says why in place with the one action (NoteWhy)", /if \(g === "draft"\) \{[\s\S]{0,400}to \? \(setNoteWhy\(false\), setNoteFor\(to\)\) : setNoteWhy\(true\)/.test(page) && /\{noteFor && <BuyerNoteSheet i=\{i\} buyerId=\{noteFor\}/.test(page) && /\{noteWhy && <NoteWhy /.test(page) && /#co-panel"\)\?\.scrollIntoView/.test(page));
check("1. the why names the reason and carries the fix: open the decider's name, or find who decides", /export function NoteWhy[\s\S]{0,900}<PairLock entity="contact"[\s\S]{0,600}Find the decision maker/.test(wayin));
check("1. one buyer note sheet for Your way in and the Next move (BuyerNoteSheet)", /export function BuyerNoteSheet/.test(wayin) && /\{draftId && <BuyerNoteSheet i=\{i\} buyerId=\{draftId\}/.test(wayin));
check("2. Warm Paths with none of the member's own contacts: the title and lede as the finding said", /NO_OWN_TITLE = "To get introduced, connect your network\."/.test(warm) && /NO_OWN_LEDE = "Until then you can write to who decides\."/.test(warm) && /noOwn && \(!route \|\| cold\) \? NO_OWN_TITLE/.test(warm));
check("2. the past fractionals list never promises N ways in before an import", !/ways in already, before you import anything/.test(warm) && / with a past fractional`/.test(warm));
check("2. a locked past fractional's row leads with the seat and when, said once that who it is opens with the company", !/" Who it is opens with the company\."/.test(warm) && /Who held each seat opens with the company\./.test(warm));
check("2. a past fractional not on Merlin: Find them on LinkedIn and the drafted ask (record page and new look)", /<IntroAsk name=\{name\}/.test(seats) && /<IntroAsk ui3 name=\{name\}/.test(people) && !/can't message them here/.test(seats));
check("2. the ask: the one engine writes it (a past holder is asked, a current one is caught up with), copied by the member", /peerDraft\(/.test(ask) && /Find \{first\} on LinkedIn/.test(ask) && !/fetch\(|post\(/.test(ask) && /would you be open to introducing me\?/.test(src("lib/outreachStory.ts")));
check("3. the invite sheet: Their email, opened in the member's own mail (Gmail or another app)", /Their email/.test(inv) && /type="email"/.test(inv) && /gmailLink\(mail\.trim\(\), "Join me on Merlin", message\)/.test(inv) && /href=\{`mailto:\$\{encodeURIComponent\(mail\.trim\(\)\)\}/.test(inv));
check("3. a name not on file is not an error: it offers the email field and the link", /isn&apos;t on Merlin&apos;s list yet\. Invite them by email above, or copy your link below\./.test(inv) && !/No fractional by that name on file/.test(inv));
check("3. Copy link says Copied on itself; the other copy says what it copies", /copied === "link" \? "Copied" : "Copy link"/.test(inv) && /Copy a ready message with the link/.test(inv));
const facts3 = readFileSync("app/post/ui3/company/Cards.tsx", "utf8");
check("4. industry, HQ, size and revenue each open their fact sheet, in Company facts", /PAGE_FACTS = \["industry", "hq", "employees", "revenue"/.test(facts3) && /<FactTap companyId=\{i\.c\.id\} field=\{k\}/.test(facts3));
check("4. the Full record's ⋯ is always there and pressable on the company page", /\.co-page \.tp-frow \.tp-meta-acts \{[^}]*position: static;[^}]*opacity: 1;[^}]*pointer-events: auto;/.test(coCss));
check("4. a fix waiting on the HQ is marked on the Headquarters row itself", /k === "hq" \? "Headquarters"/.test(facts3) && /const chip = fixChip\(cell, of\);/.test(tap));
check("4. the HQ's placeholder and question", /placeholder: "City and state, like Denver, CO"/.test(fields) && /What's the right \$\{factWord\(label\)\}\?/.test(facts));
// Changed (the daily loop, owner Dec 21, 2026): from the pipeline step on Home is the loop, one next action a company, so the path no longer holds a first move.
check("5. Home: before the pipeline step the path is the one next step; after it, the loop leads and the path is quiet under it", /<HomeLoop since=/.test(home) && !/firstInStep|<FirstMove/.test(home) && !/data-journey-first/.test(jr) && /\.dl-under :is\(\.m-btn-primary/.test(src("app/post/ui3/homeLoop.css")));
check("6. every join button keeps the owner's Find your way in (owner audit 2026-12-03)", /JOIN_CTA = "Find your way in"/.test(sl) && !/JOIN_FORM_CTA/.test(sl));
check("6. after the join form: one minute of set-up, then the first company", /LAND_LINE = "New to Merlin\? One minute of set-up, then your first company\."/.test(jf));
check("7. the journey has no Hide (owner: a skipped step comes back)", !/data-strip-hide|tp_jstrip_hide_/.test(jr));
// The relationship map (RelMap.tsx, owner 2026-12-13) draws the legend: "Other paths" only with paths to compare.
const relmap = src("app/post/ui3/RelMap.tsx");
check("7. the path legend only with paths to compare, and no pointing words", /shown\.length > 1 && \(/.test(relmap) && /Other paths/.test(relmap) && /<RelMap/.test(warm) && !/Point at or tap/.test(warm) && !/Point at or tap/.test(relmap));
// The question reads "Unlock Dana's email for 3 credits?" and its button "Unlock email" (owner, Dec 23, 2026).
{
  const U = await import("../app/post/ui");
  const what = (field: string) => U.spendWhat({ entity: "contact", id: "p", field } as never);
  const named = (field: string) => what(field).replace(/^their/, "Dana's");
  check("7. the spend question names the thing, email or phone: its words and its button", what("email") === "their email" && what("phone") === "their phone number" && U.spendGo(what("email"), "Open") === "Unlock email" && U.spendGo(what("phone"), "Open") === "Unlock phone" && U.spendGo("this company's name", "Open") === "Open" && />\s*Unlock \{x\.what\} for \{plural\(x\.cost, "credit"\)\}\?/.test(ui));
  check("7. and whose it is, once their name shows", named("email") === "Dana's email" && U.spendGo(named("email"), "Open") === "Unlock email" && U.spendGo(named("phone"), "Open") === "Unlock phone" && /const first = firstNameOf\(t\.id\);\s*return first \? what\.replace\(\/\^their\/, `\$\{first\}'s`\) : what;/.test(src("app/post/TradingPost.tsx")) && /confirmSpend\(costOf\(t, opts\?\.from\), whatOf\(t\)\)/.test(src("app/post/TradingPost.tsx")));
}
for (const [f, s] of [["IntroAsk.tsx", ask], ["JourneyInvite.tsx", inv], ["Warm.tsx", warm]] as const) check(`copy: no em dash in ${f}`, !s.includes("—"));

/* ---------- in Chromium ---------- */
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

async function browser() {
  const pw = await playwright();
  const br = await pw.chromium.launch();
  // The company's address, found the way a member does (the top bar's search) on a wide screen, then used on both.
  let coUrl = "";
  {
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([{ name: "rn_table", value: TRIAL, url: BASE }]);
    const pg = await ctx.newPage();
    await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await pg.getByPlaceholder(/Search/i).first().fill(COMPANY);
    // The company itself, once the look-up by name has answered: until then the one option is "Add <name> to Merlin".
    await pg.getByRole("option", { name: new RegExp(COMPANY) }).filter({ hasNotText: /^Add / }).first().click();
    await pg.waitForURL(/[?&]c=/, { timeout: 20_000 }).catch(() => {});
    coUrl = pg.url();
    await ctx.close();
  }
  check("the company is found by name", /[?&]c=/.test(coUrl), coUrl);
  for (const dev of ["1440", "iPhone 13"] as const) {
    const phone = dev !== "1440";
    const ctx = await br.newContext(phone ? { ...pw.devices["iPhone 13"] } : { viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([{ name: "rn_table", value: TRIAL, url: BASE }]);
    const pg = await ctx.newPage();
    const errs: string[] = [];
    pg.on("pageerror", (e: Error) => errs.push(String(e).slice(0, 200)));
    const go = async (u: string) => {
      const to = u.startsWith("http") ? u : `${BASE}/${u}`;
      // A navigation the page started itself (a sheet closing) can abort the first goto: once more.
      await pg.goto(to, { waitUntil: "networkidle" }).catch(() => pg.goto(to, { waitUntil: "networkidle" }));
      await pg.waitForTimeout(1200);
    };

    /* 4. the header's HQ opens its sheet (the company opened first, as a member would: free on the plan, or its credits) */
    await go(coUrl);
    // A locked company's one button (owner 2026-12-14): "Unlock · 2 credits", or "Unlock free · N left today" on the trial.
    const open = pg.getByRole("button", { name: /^((Open|Unlock) (free|· \d+ credits?)|See who decides)/i }).first();
    if (await open.count()) {
      await open.click();
      await pg.waitForTimeout(1500);
      const yes = pg.locator(".tp-spend .btn-pine");
      if (await yes.count()) await yes.click();
      await pg.waitForTimeout(2000);
      await go(coUrl);
    }
    const hq = pg.locator('[data-co-fact="hq"] button[data-fact-tap="hq"]').first();
    const hqN = await hq.count();
    if (hqN) {
      await hq.click();
      await pg.waitForTimeout(700);
    }
    const sheet = await pg.locator('[role="dialog"]').filter({ hasText: /HQ|headquarters/i }).count();
    check(`4. ${dev}: the headquarters in Company facts is a button that opens its fact sheet`, hqN === 1 && sheet >= 1, { hqN, sheet });
    await pg.keyboard.press("Escape");
    await pg.waitForTimeout(400);

    /* 4. the Full record's ⋯ */
    // One company page (layout audit 2026-12-07): the full record is under the rest, no tab to switch.
    await pg.locator("[data-co-facts]").first().scrollIntoViewIfNeeded().catch(() => null);
    await pg.waitForTimeout(1500);
    await pg.waitForTimeout(800);
    /* On a touch screen the whole row is the button (tp-frow-btn): one big tap opens Confirm, Fix it and Report. */
    const rowLabel = /^HQ: .*Open to confirm, fix or report it\.$/;
    const dots = pg.getByRole("button", { name: rowLabel }).first();
    let hit: string | null = null;
    if (await dots.count()) {
      await dots.scrollIntoViewIfNeeded();
      const bb = await dots.boundingBox();
      hit = bb ? await pg.evaluate(({ x, y }: { x: number; y: number }) => document.elementFromPoint(x, y)?.closest("button")?.getAttribute("aria-label") ?? null, { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 }) : null;
    }
    check(`4. ${dev}: the headquarters is on top where it is drawn (nothing takes its tap)`, !!hit && rowLabel.test(hit), hit);
    if (hit) {
      await dots.click();
      await pg.waitForTimeout(700);
      const opened = await pg.locator('[role="dialog"]').filter({ hasText: /HQ|headquarters/i }).count();
      check(`4. ${dev}: pressing it opens Confirm, Fix it and Report`, opened >= 1, opened);
      await pg.keyboard.press("Escape");
    }

    /* 1. the Next move's Draft a note opens the note */
    if (!phone) {
      const nm = pg.locator("[data-co-top] [data-co-go]").first();
      let label = (await nm.innerText().catch(() => "")).trim();
      if (/^Add to targets$/.test(label)) {
        await nm.click();
        await pg.waitForTimeout(2500);
        label = (await pg.locator("[data-co-top] [data-co-go]").first().innerText().catch(() => "")).trim();
      }
      // The top card's own step, by name (owner, Dec 22, 2026).
      if (/^(Draft a note|Write to|Ask|Message|See who decides|Find who decides)/.test(label)) {
        await pg.locator("[data-co-top] [data-co-go]").first().click();
        await pg.waitForTimeout(2000);
        let dlg = await pg.locator('[role="dialog"]').filter({ hasText: /note/i }).count();
        const why = pg.locator("[data-note-why]");
        const whyN = await why.count();
        const whyAct = whyN ? await why.locator("button").count() : 0;
        check(`1. ${dev}: the Next move's "${label}" opens the note, or says why in place with the one action that fixes it`, dlg >= 1 || (whyN === 1 && whyAct >= 1), { label, dlg, whyN, whyAct });
        if (!dlg && whyN) {
          /* The decider's name is locked: open it (the price asked first), then Draft a note opens the note. */
          await why.locator("button").first().click();
          await pg.waitForTimeout(900);
          const ok = pg.locator(".tp-spend button", { hasText: /^(Unlock|Open|See|Yes)/ }).first();
          if (await ok.count()) await ok.click();
          await pg.waitForTimeout(2500);
          await pg.locator("[data-co-top] [data-co-go]").first().click();
          await pg.waitForTimeout(2000);
          dlg = await pg.locator('[role="dialog"]').filter({ hasText: /note/i }).count();
          check(`1. ${dev}: after the one action, Draft a note opens the note`, dlg >= 1, { whyText: (await why.innerText().catch(() => "")).slice(0, 120) });
        }
        await pg.keyboard.press("Escape");
      } else check(`1. ${dev}: the Next move reached Draft a note`, false, label);
    }

    /* 3. the invite sheet */
    await go("");
    // Changed (owner, Dec 22, 2026): on the daily loop the button is Your Fractional Network's "Invite someone you know", or the invite step under "See all steps" while there is nobody to show.
    // Changed (no gate after set-up, owner, Dec 22, 2026): with one target added today Home is that company alone (HomeLoop.tsx FirstTarget).
    // The rest of Home, the invite with it, comes back with a second target, added here as from Companies.
    await pg.locator("[data-day-head]").first().waitFor({ timeout: 20_000 });
    if (await pg.locator("[data-day-first]").count()) {
      const H = { cookie: `rn_table=${TRIAL}`, "content-type": "application/json", origin: BASE };
      const act = async (action: object) => (await (await fetch(`${BASE}/api/table`, { method: "POST", headers: H, body: JSON.stringify({ action }) })).json()) as { error?: string };
      const v = (await (await fetch(`${BASE}/api/table`, { headers: H })).json()) as { companies: { id: string; name: string | null; hidden?: boolean }[] };
      const co = v.companies.find((c) => c.name !== COMPANY)!;
      // The trial opens it free (up to 40 a day).
      if (co.hidden) await act({ type: "unlock", entity: "company", id: co.id, field: "identity" });
      const added = (await act({ type: "pipeline.add", companyIds: [co.id], from: "companies" })).error ?? "added";
      check(`3. ${dev}: a second target is added`, added === "added", added);
      await go("");
      await pg.locator("[data-day-head]").first().waitFor({ timeout: 20_000 });
      check(`3. ${dev}: with two targets Home is the whole loop again`, (await pg.locator("[data-day-first]").count()) === 0);
    }
    if (!(await pg.getByRole("button", { name: /^Invite (a fractional|fractionals|someone you know)/ }).count())) await pg.locator('[data-fold="path"] [data-fold-more]').click();
    const invBtn = pg.getByRole("button", { name: /^Invite (a fractional|fractionals|someone you know)/ }).first();
    await invBtn.scrollIntoViewIfNeeded().catch(() => null);
    await invBtn.click();
    await pg.waitForTimeout(800);
    const email = pg.getByLabel("Their email");
    check(`3. ${dev}: the invite sheet has Their email`, (await email.count()) === 1 && (await email.getAttribute("type")) === "email");
    const nameBox = pg.getByLabel("Their name");
    await nameBox.fill("Zzyzx Nobodyqa");
    await pg.waitForTimeout(1500);
    const none = (await pg.locator("[data-find-none]").innerText().catch(() => "")).trim();
    check(`3. ${dev}: a name not on file offers email and the link, never an alert`, /Invite them by email above/.test(none) && (await pg.locator("[data-journey-invite] [role=alert]").count()) === 0, none);
    await email.fill("pat@example.com");
    const gm = await pg.locator("[data-invite-gmail]").getAttribute("href").catch(() => null);
    check(`3. ${dev}: a typed email opens the invite in Gmail, addressed, nothing sent`, !!gm && /mail\.google\.com/.test(gm) && /to=pat%40example\.com/.test(gm), gm);
    await pg.keyboard.press("Escape");

    /* 7. the strip stays: there is no Hide on the journey (a skipped step comes back, test-activation) */
    await go("?p=radar");
    check(`7. ${dev}: the step strip stays on every page until the step is done (no Hide)`, (await pg.locator("[data-strip-hide]").count()) === 0);
    check(`${dev}: no page errors`, !errs.length, errs);
    await ctx.close();
  }

  /* 2. Warm Paths before any of the member's own contacts (Free member, nothing imported) */
  for (const dev of ["1440", "iPhone 13"] as const) {
    const phone = dev !== "1440";
    const ctx = await br.newContext(phone ? { ...pw.devices["iPhone 13"] } : { viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([{ name: "rn_table", value: FREE, url: BASE }]);
    const pg = await ctx.newPage();
    await pg.goto(`${BASE}/?p=warm`, { waitUntil: "networkidle" });
    await pg.waitForTimeout(1500);
    const h1 = (await pg.locator("main h1").first().innerText().catch(() => "")).trim();
    const main = await pg.locator("main").innerText();
    check(`2. ${dev}: Warm Paths says how to get introduced, and what to do until then`, h1 === "Warm Paths" && /To get introduced, connect your network\./.test(main) && /Until then you can write to/.test(main), { h1 }); // the page's name heads it (layout audit 2026-12-07), the ask is its line
    check(`2. ${dev}: no promise of ways in before an import`, !/ways in already/.test(main));
    await ctx.close();
  }

  /* 6. the homepage join button */
  {
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
    const pg = await ctx.newPage();
    await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
    const n = await pg.locator("form").getByRole("button", { name: /^Find your way in$/ }).count();
    check("6. the homepage's buttons beside the email say Find your way in", n >= 1, n);
    await ctx.close();
  }
  await br.close();
}

if (BASE) await browser();
else console.log("SKIP the Chromium checks: set BASE (a server with RN_UI3=on on the journey's made-up seed and state)");
console.log(`${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
