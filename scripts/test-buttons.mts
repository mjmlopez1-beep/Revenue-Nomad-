/**
 * Buttons that say one thing and do another (button audit of production, Dec 21 2026).
 *
 *   npm run build && BUTTONS_PORT=5921 npx tsx scripts/test-buttons.mts      exits 1 on any failure
 *   BUTTONS_BROWSER=0 npx tsx scripts/test-buttons.mts                       the source checks alone, no build
 *
 * Part 1, the source: one check per fix, so a fix cannot quietly come undone.
 * Part 2, the pages: a made-up world (scripts/buttons-world.mts) on a server of its own, and Chromium at 390 (a phone)
 * and 1440 (a desk). Each touched button is tapped as a member would tap it, and the check reads what happened.
 * Every person and company is made up; the folder is removed at the end.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import Module, { createRequire, register } from "node:module";
import path from "node:path";
import { startButtonsWorld } from "./buttons-world.mts";

// The pages import stylesheets; in process they read as empty.
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
register(`data:text/javascript,${encodeURIComponent('export async function load(url, ctx, next) { return /\\.css(\\?|$)/.test(url) ? { format: "module", source: "", shortCircuit: true } : next(url, ctx); }')}`);
const { findEmailSay } = await import("../app/post/clay/Clay");
const { CLAY_WORDS } = await import("../lib/clay/types");

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.BUTTONS_PORT ?? process.env.PORT ?? 5921);
const BROWSER = process.env.BUTTONS_BROWSER !== "0";
const require = createRequire(import.meta.url);

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
};
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const count = (s: string, re: RegExp) => (s.match(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g")) ?? []).length;

/* ---------- Part 1, the source ---------- */
console.log("1. The source, one check per fix");
{
  const people = src("app/post/people/People.tsx");
  check("#3 #4 People: the note, save and pass sheets are one block", /const sheets = \(/.test(people));
  check("#3 #4 People: the phone layout and the desk layout both render the sheets", count(people, /\{sheets\}/) >= 2, count(people, /\{sheets\}/));

  const wb = src("app/post/workbench/CompaniesWorkbench.tsx");
  check("#5 Companies: the sheets render on the phone and the desk", /const sheets = \(/.test(wb) && count(wb, /\{sheets\}/) >= 2);
  check("#41 Companies on a phone: Save as alert is in the phone bar and opens the save sheet", /wb-phone-alert[^>]*onClick=\{\(\) => setSaveOpen\(true\)\}>\s*\{alertText\}/.test(wb));
  check("#41 Companies: one label for the alert, on both layouts", /const alertText = [^;]*"Alert on · new roles" : "Save as alert"/.test(wb) && /alertText=\{alertText\}/.test(wb));

  const agent = src("app/post/agent/AgentAccess.tsx");
  const hashLinks = agent.match(/<a href="#ag-[a-z]+"[^>]*>/g) ?? [];
  check("#8 Agent: every in-page link scrolls on the page instead of leaving it", hashLinks.length >= 3 && hashLinks.every((a) => /onClick=\{jumpTo\(/.test(a)), hashLinks);

  const fm = src("app/post/ui3/FindMore.tsx");
  check("#10 Connect Granola opens the Granola row in Connections", /openSettings\(c\.openPage, "conn", "granola"\)/.test(fm));
  check("#10 Leaving for Settings closes the sheet behind it", /onLeave\?\.\(\)/.test(fm) && /<FindMore find=\{missing\} onLeave=\{onClose\}/.test(src("app/post/ui3/InviteKnown.tsx")));

  const co = src("app/post/ui3/Company.tsx");
  check("#11 Company: the top button and the menu's Draft a note open the same note, here", /setNote\(\{ route: null \}\)/.test(src("app/post/ui3/company/Top.tsx")) && /act: "draft", onClick: \(\) => setNote\(\{ route: null \}\)/.test(co) && /<NextStepSheet /.test(src("app/post/ui3/company/Top.tsx")));
  check("#11 Company: a person's Ask opens the same sheet for their route", /onAsk=\{\(route\) => setNote\(\{ route \}\)\}/.test(co));
  check("#13 Company: a locked company offers nothing it can't do (no Add in its menu), and a tap on a locked person says why", /\.\.\.\(!locked \? \[\{ icon: "layers"[^\n]*Add what you know/.test(co) && /Open the company first\. Then its people and links show\./.test(co));

  const unl = src("app/post/ui3/UnlockCoButton.tsx");
  check("#14 Open a company: the button uses the one word, Open", /openSay\(/.test(unl) && !/"You've unlocked/.test(unl));
  check("#14 Locked pair: opens again tomorrow, not unlocks", /Opens again tomorrow/.test(src("app/post/LockedPair.tsx")) && !/Unlocks again/.test(src("app/post/LockedPair.tsx")));

  const pc = src("app/post/ui3/PersonCard.tsx");
  check("#15 Person card: a locked email or phone is the one ContactUnlock", /<ContactUnlock id=\{fact\.id\} field=\{s\.field\}/.test(pc) && !/>\s*Unlock (email|phone)/.test(pc));
  check("#15 Person card: Open name and title", /Open name and title/.test(pc));
  check("#33 Person card: the call link says Call, the email link says Email", /Call \{first \?\? "them"\}/.test(pc) && /Email \{who \|\| "them"\}/.test(pc) && /Email \{firstName \|\| "them"\}/.test(src("app/post/ui3/CompanyPeople.tsx")));
  check("#15 Way in: the same button, never Their email", /<ContactUnlock id=\{b\.p\.id\} field="email"/.test(src("app/post/company/sections/WayIn.tsx")) && !/Their email · </.test(src("app/post/company/sections/WayIn.tsx")));
  check("#15 No email and Moves: the same button", /<ContactUnlock id=\{personId\}/.test(src("app/post/NoEmail.tsx")) && /<ContactUnlock id=\{way\.personId\}/.test(src("app/post/Moves.tsx")));

  check("#16 One label for finding an email: Find Owen's email", findEmailSay("Owen") === "Find Owen's email" && findEmailSay("") === "Find their email" && findEmailSay(undefined) === "Find their email", [findEmailSay("Owen"), findEmailSay("")]);
  check("#16 Clay's own words use the same label", CLAY_WORDS.tip === "Find their email" && /Find their email/.test(CLAY_WORDS.connected), CLAY_WORDS);
  check("#16 The Clay button's visible text and its label agree", !/aria-label=\{`Find email/.test(src("app/post/clay/Clay.tsx")));

  const d1 = src("app/post/ui3/Day1.tsx");
  check("#17 out of credits at the email step: the row's unlock goes through the one unlock, which says how to get credits when short", /<ContactUnlock id=\{p\.id\}/.test(src("app/post/ui3/company/People.tsx")) && /The wall: out of credits at a locked fact/.test(readFileSync("app/post/ui.tsx", "utf8")));
  // The one onboarding (agent-onboard) kept the rule in its own words: the email and the note each say they copied, or what to do.
  check("#18 Copy says it copied, or says what to do", /record\("Note copied\."\)/.test(src("app/post/MoveNote.tsx")) && /Select the note and copy it yourself\./.test(src("app/post/MoveNote.tsx")));

  const tg = src("app/post/ui3/Targets.tsx");
  check("#20 Quick filters: a filter with none says so at the tap", /None of these companies \$\{QF_WORDS\[x\.k\]\.are\} yet\./.test(tg));
  check("#20 Quick filters: a filter with none still answers a tap", /aria-disabled/.test(tg) && !/disabled=\{[^}]*n === 0/.test(tg));

  check("#23 Home's free card opens the plans for its own state, not More credits", /plans: trial \? "trial" : "locked"/.test(src("app/post/display.ts")) && /openPlans\(w\.plans\)/.test(src("app/post/ui3/HomeMoves.tsx")));

  const root = src("app/Root.tsx");
  check("#26 Busy: the second refusal says still busy", /BUSY_AGAIN = "Merlin is still busy and will try again in a few seconds\."/.test(root) && /busyOnce/.test(root));

  const rates = src("app/post/rates/RatesPage.tsx");
  check("#28 Rates: Add your rate goes to the form and an empty Ask says why", /Type a question first\./.test(rates) && /getElementById\("rt-add"\)/.test(rates));
  check("#30 Benchmarks: an empty field takes focus with the note", /\$\{idp\}-fn`\)\?\.focus\(\)/.test(src("app/post/Benchmarks.tsx")) && /\$\{idp\}-rate`\)\?\.focus\(\)/.test(src("app/post/Benchmarks.tsx")));
  check("#32 Person bubble: the profile link names what it opens", /Their LinkedIn profile/.test(src("app/post/PersonBubble.tsx")));
  check("#34 Add: a step that cannot be gone back to is not a button", /data-step-text/.test(src("app/post/AddModal.tsx")));
  check("#36 Invite by email: an empty email says why", /Add their email first\./.test(src("app/post/ui3/InviteKnown.tsx")));
  check("#37 Note: copying marks nothing and asks Did you send it? (owner audit, Dec 22, 2026)", !/Marked as contacted/.test(src("app/post/MoveNote.tsx")) && /sentAsk\.ask\(before\)/.test(src("app/post/MoveNote.tsx")));
  check("#39 Fit with no ideal client says what to do", /NO_FIT_SAY = "Set your ideal client to see fit"/.test(src("app/post/ui3/parts.tsx")));
  check("#40 Journey: See the email", /See the email/.test(src("app/post/journey.ts")));

  // Copy rules on every new line: no em dashes in the touched files' new strings.
  const diff = spawnSync("git", ["diff", "origin/ccr-c72509c6-b35kzu", "--", "app", "lib"], { cwd: ROOT, encoding: "utf8" }).stdout ?? "";
  const added = diff.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++"));
  if (!diff && spawnSync("git", ["rev-parse", "--verify", "-q", "origin/ccr-c72509c6-b35kzu"], { cwd: ROOT }).status !== 0) console.log("SKIP Copy: the release branch is not in this checkout");
  if (added.length) check("Copy: no em dash in a line these fixes add", !added.some((l) => l.includes("\u2014")), added.filter((l) => l.includes("\u2014")));
}

/* ---------- Part 2, the pages ---------- */
type Loc = {
  count(): Promise<number>;
  first(): Loc;
  last(): Loc;
  filter(o: object): Loc;
  or(l: Loc): Loc;
  click(o?: object): Promise<void>;
  fill(v: string): Promise<void>;
  innerText(): Promise<string>;
  allInnerTexts(): Promise<string[]>;
  evaluate<T>(f: (e: HTMLInputElement) => T): Promise<T>;
  scrollIntoViewIfNeeded(): Promise<void>;
};
type Page = {
  url(): string;
  goto(u: string, o?: object): Promise<unknown>;
  locator(s: string): Loc;
  getByRole(r: string, o: object): Loc;
  getByText(t: string, o?: object): Loc;
  waitForTimeout(ms: number): Promise<void>;
  waitForLoadState(s: string, o?: object): Promise<void>;
  on(e: string, f: (x: never) => void): void;
  route(p: string, f: (r: never) => unknown): Promise<void>;
  mainFrame(): unknown;
};

if (BROWSER) {
  console.log("\n2. The pages, as a member taps them, at 390 and 1440");
  const findPlaywright = () => {
    const tries = ["playwright"];
    try {
      const g = spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim();
      if (g) tries.push(path.join(g, "playwright"));
    } catch {}
    for (const p of tries) {
      try {
        return require(p);
      } catch {}
    }
    throw new Error("Playwright isn't installed here.");
  };
  const pw = findPlaywright();
  const W = await startButtonsWorld(PORT);
  const browser = await pw.chromium.launch({ args: ["--no-proxy-server"] });
  try {
    for (const width of [390, 1440]) {
      const phone = width < 700;
      const tag = `[${width}]`;
      const open = async (who: string, url: string) => {
        const ctx = await browser.newContext(phone ? { viewport: { width, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width, height: 900 } });
        await ctx.addCookies([{ name: "rn_table", value: W.TOK[who], url: W.BASE }]);
        const page: Page = await ctx.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e: Error) => errors.push(e.message));
        // Never leave the machine: a navigation away from the test server is stopped.
        await page.route("**/*", (r: { request(): { isNavigationRequest(): boolean; frame(): unknown; url(): string }; abort(): unknown; continue(): unknown }) =>
          r.request().isNavigationRequest() && r.request().frame() === page.mainFrame() && !r.request().url().startsWith(W.BASE) ? r.abort() : r.continue(),
        );
        await page.goto(W.BASE + url, { waitUntil: "domcontentloaded" });
        await settle(page, 2500);
        // After an import, Invite the fractionals you know opens by itself once (InviteKnown.tsx); close it first.
        const auto = page.locator("[data-invite-known] button[aria-label=Close]").filter({ visible: true }).first();
        if (await auto.count()) {
          await auto.click();
          await page.waitForTimeout(400);
        }
        return { ctx, page, errors };
      };
      const settle = async (page: Page, ms = 1500) => {
        try {
          await page.waitForLoadState("networkidle", { timeout: 6000 });
        } catch {}
        await page.waitForTimeout(ms);
      };
      const btn = (page: Page, name: RegExp | string) => page.getByRole("button", { name }).or(page.getByRole("link", { name })).filter({ visible: true });
      const dialogs = (page: Page) => page.locator("[role=dialog]:visible").count();
      const toastText = (page: Page) => page.locator("[role=status], [role=alert], .toast, .tp-toast").allInnerTexts().then((x) => x.join(" | ")).catch(() => "");
      const scene = async (name: string, fn: () => Promise<void>) => {
        try {
          await fn();
        } catch (e) {
          check(`${tag} ${name} ran`, false, (e as Error).message.split("\n")[0]);
        }
      };

      await scene("#3 People", async () => {
        const { ctx, page } = await open("m_pro", "/?t=people");
        await page.locator(".tp-pcard-open, .ppl-name, button.wb-name, td button").filter({ visible: true }).first().click();
        await settle(page);
        const draft = btn(page, /^(Write a note|Write to )/).first();
        const has = (await draft.count()) > 0;
        if (has) {
          await draft.click();
          await settle(page);
        }
        check(`${tag} #3 People: Draft a note opens the note`, has && (await dialogs(page)) > 0, has ? "no dialog" : "no Draft a note button");
        await ctx.close();
      });

      await scene("#5 #41 Companies", async () => {
        const { ctx, page } = await open("m_pro", "/?p=companies");
        const full = btn(page, /^Full table$/).first();
        if (await full.count()) {
          await full.click();
          await settle(page, 2000);
        }
        const save = btn(page, /^(Save as alert|Alert on · new roles)$/).first();
        const has = (await save.count()) > 0;
        if (has) {
          await save.click();
          await settle(page);
        }
        const txt = has && (await dialogs(page)) ? await page.locator("[role=dialog]:visible").last().innerText() : "";
        check(`${tag} #41 Companies: Save as alert is there and opens the save sheet`, has && /alert|Save/i.test(txt), has ? txt.slice(0, 80) : "no Save as alert");
        await ctx.close();
      });

      await scene("#20 quick filters", async () => {
        const { ctx, page } = await open("m_pro", "/?p=companies");
        const zero = page.locator('.tg-qf .m-fchip[data-count="0"]').filter({ visible: true }).first();
        if (!(await zero.count())) {
          console.log(`SKIP ${tag} #20 every quick filter has companies in this world`);
          await ctx.close();
          return;
        }
        const dis = await zero.evaluate((e) => e.disabled);
        if (!dis) await zero.click({ force: true });
        await page.waitForTimeout(700);
        const t = await toastText(page);
        check(`${tag} #20 A quick filter with none says why at the tap`, !dis && /None of these companies/.test(t), `disabled=${dis} toast=${t}`);
        await ctx.close();
      });

      await scene("#8 agent links", async () => {
        const { ctx, page } = await open("m_pro", "/?p=agent");
        let tried = 0;
        for (const l of ["See what each one did", /^(No limit \(default\)|\d+ credits a day)$/]) {
          const a = page.getByRole("link", { name: l }).filter({ visible: true }).first();
          if (!(await a.count())) continue;
          tried++;
          await a.click();
          await page.waitForTimeout(1200);
          check(`${tag} #8 Agent: "${typeof l === "string" ? l : "the limit"}" stays on the agent page`, /p=agent/.test(page.url()), page.url());
        }
        check(`${tag} #8 Agent: an in-page link is there to tap`, tried > 0);
        await ctx.close();
      });

      await scene("#11 company", async () => {
        const { ctx, page } = await open("m_pro", "/?p=companies");
        await page.getByText("Acmewidget Robotics", { exact: true }).filter({ visible: true }).first().click();
        await settle(page, 2500);
        const add = btn(page, /^Add to targets$/).first();
        if (await add.count()) {
          await add.click();
          await settle(page);
        }
        const head = page.locator("[data-draft-note]").filter({ visible: true }).first();
        const label = (await head.count()) ? (await head.innerText()).trim() : "";
        if (label) {
          await head.click();
          await settle(page);
        }
        check(`${tag} #11 Company: "${label}" opens the note here, not Warm Paths`, !!label && (await dialogs(page)) > 0 && !/p=warm/.test(page.url()), `label=${label} url=${page.url().replace(W.BASE, "")}`);
        await ctx.close();
      });

      await scene("#10 Granola", async () => {
        const { ctx, page } = await open("m_pro", "/");
        const g = btn(page, /^Connect Granola$/).first();
        if (!(await g.count())) {
          console.log(`SKIP ${tag} #10 Connect Granola is not on Home for this member`);
          await ctx.close();
          return;
        }
        await g.scrollIntoViewIfNeeded();
        await g.click();
        await settle(page, 2500);
        check(`${tag} #10 Connect Granola opens Settings at the Granola row`, /p=settings/.test(page.url()) && /open=granola/.test(page.url()), page.url().replace(W.BASE, ""));
        await ctx.close();
      });

      await scene("#14 locked company", async () => {
        const { ctx, page } = await open("m_free", "/?p=companies");
        await page.locator("a.m-co").filter({ hasText: /^A [\s\S]*company/ }).filter({ visible: true }).first().click();
        await settle(page, 2500);
        const u = page.locator("[data-co-unlock]").filter({ visible: true }).first();
        const t = (await u.count()) ? (await u.innerText()).trim() : "";
        check(`${tag} #14 A locked company's button says Open, never Unlock`, /^Open/.test(t) && !/Unlock/.test(t), t || "no button");
        await ctx.close();
      });

      await scene("#36 invite", async () => {
        const { ctx, page } = await open("m_pro", "/");
        const b = btn(page, /^Build your network$/).first();
        if (!(await b.count())) {
          console.log(`SKIP ${tag} #36 Build your network is not on Home for this member`);
          await ctx.close();
          return;
        }
        await b.click();
        await settle(page);
        await page.locator("[role=dialog] input").filter({ visible: true }).first().fill("Zed Nobodyhere");
        await page.waitForTimeout(600);
        const send = page.locator("[data-add-by-email] button[type=submit]").filter({ visible: true }).first();
        const has = (await send.count()) > 0;
        const dis = has ? await send.evaluate((e) => e.disabled) : true;
        if (has && !dis) await send.click();
        await page.waitForTimeout(600);
        const why = has ? await page.locator("[data-add-by-email]").innerText() : "";
        const native = has ? await page.locator("[data-add-by-email] input[type=email]").evaluate((e) => e.validationMessage) : "";
        check(`${tag} #36 Send invite with no email says why`, has && !dis && (/Add their email first/.test(why) || !!native), `has=${has} disabled=${dis}`);
        await ctx.close();
      });
    }
  } finally {
    await browser.close();
    W.stop();
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
