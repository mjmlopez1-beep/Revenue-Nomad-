/**
 * What a typed name may put on the list of companies everyone sees, from every form that adds one (lib/clientNames.ts, lib/table.ts "add";
 * Dec 31, 2026): a person's name, a number or half a web address waits for the website, and a company's own name goes straight in.
 *
 *   npx tsx scripts/test-name-check.mts                                       the server: every form's add, Proposals, the connector
 *   npm run build && NAMECHECK_PORT=4933 npx tsx scripts/test-name-check.mts   and then the forms, in Chromium at 1440 and 390
 *
 * Add a deal is in scripts/test-pipestart.mts, a pod's board in scripts/test-comm3.mts. Everyone here is made up.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { WORLD_UNSET } from "./homeLoopWorld.mts";
import { findPlaywright } from "./perf-pages.mts";
import { startEnv, tokOf, writePipeStart, type Member0 } from "./pipeStartWorld.mts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     got ${JSON.stringify(got)?.slice(0, 700)}`}`);
};
const PORT = Number(process.env.NAMECHECK_PORT ?? 0);
/** Real companies a person's name or a page's word reads like: each goes in as typed with its website (Dec 31, 2026). */
const REAL: [string, string][] = [["LinkedIn", "linkedin.com"], ["1871", "1871.com"], ["Link", "link.com"], ["500", "500.co"], ["Homepage", "homepage.com"], ["Kate Spade", "katespade.com"], ["Eli Lilly", "lilly.com"], ["Charles Schwab", "schwab.com"]];
const PICS = process.env.NAMECHECK_PICS;
const dir = mkdtempSync(path.join(tmpdir(), "rn-namecheck-"));
const KEYS = ["AddR", "PropR", "AgentR", "Add", "Prop", "Agent", "Seat", "Like", "LikeM", "Warm", "WarmM", "WarmR", "WarmRM", "Win", "WinM", "Find", "FindM"];
const world = (name: string) => {
  const d = path.join(dir, name);
  mkdirSync(d);
  writePipeStart(d, KEYS.map((k): Member0 => [k, "target", "pro"]));
  return d;
};
const UNSET = [...WORLD_UNSET, "RN_HOME3", "RN_SETUP3", "RN_FIRST_REPLY", "RN_FIRSTDAY", "RN_SESSION", "DATABASE_URL", "RN_PROPOSALS"];
Object.assign(process.env, startEnv(world("a")));
for (const k of UNSET) delete process.env[k];

const T = await import("../lib/table");
const { OWN_SITE, SITE_NEEDED } = await import("../lib/siteNeeded");
const { addCompanyFor } = await import("../lib/proposals/addCompany");
const { addMySeat } = await import("../lib/mcp/tools");
const ORIGIN = "https://post.example.com";
const names = async (): Promise<string[]> => (await T.loadState()).companies.map((c) => c.name);
const said = (p: Promise<Any>): Promise<Any> => p.then((r) => ({ ok: true, ...r }), (e: Error) => ({ ok: false, message: e.message }));
const add = (k: string, a: Any) => said(T.perform(tokOf(k), { type: "add", ...a }, ORIGIN, { asMember: true }));

try {
  console.log("\n1. The server, whichever form it comes from");
  const list0 = await names();
  for (const n of ["Marcus Bell", "Dana Whitfield", "Renee", "123", "https://", "Client 1"]) {
    const r = await add("Add", { company: n });
    check(`"${n}" waits for the website`, !r.ok && r.message === SITE_NEEDED, r);
  }
  const li = await add("Add", { company: "Marcus Bell", companyFields: { linkedin: "https://www.linkedin.com/company/marcus-bell" } });
  check("a LinkedIn page alone doesn't say which company", !li.ok && li.message === SITE_NEEDED, li);
  check("nothing went on the list", (await names()).join() === list0.join());
  const by = await add("Add", { company: "Marcus Bell", website: "tarnhollow.example" });
  check("with the website it goes in by the website's name", by.ok && /^tarn ?hollow$/i.test((await names()).at(-1)!), [by, (await names()).at(-1)]);
  for (const n of ["Quillmarsh", "Quillmarsh Foods", "Grant Harbor Partners", "Bell & Whitfield LLP", "3Ridge", "Morgan Quarry", "Marcus Bell Consulting", "7 Pines Dental", "Vera Labs"]) {
    const r = await add("Add", { company: n });
    check(`"${n}" goes straight in, with no website`, r.ok && (await names()).at(-1) === n, [r.message, (await names()).at(-1)]);
  }
  const again = await add("Prop", { company: "quillmarsh foods inc" });
  check("a company on file is that company", again.ok && (await names()).filter((n) => /quillmarsh foods/i.test(n)).length === 1, again);

  for (const [n, site] of REAL) {
    const r = await add("AddR", { company: n, website: site });
    check(`"${n}" with ${site} goes in as "${n}"`, r.ok && (await names()).at(-1) === n, [r.message, (await names()).at(-1)]);
  }
  /** None of them on the list again, for the next way in. */
  const off = () =>
    T.tableInternals.mutate((d: Any) => {
      const ids = d.companies.filter((c: Any) => REAL.some(([n]) => n === c.name)).map((c: Any) => c.id);
      d.companies = d.companies.filter((c: Any) => !ids.includes(c.id));
      d.engagements = d.engagements.filter((e: Any) => !ids.includes(e.companyId));
      for (const id of ids) delete d.values[`${id}.website`];
    });
  await off();
  for (const x of ["gmail.com", "outlook.com", "linkedin.com"]) {
    const r = await add("Add", { company: "John Smith", website: x });
    check(`John Smith with ${x} is asked for the company's own website`, !r.ok && r.message === OWN_SITE, r);
  }

  console.log("\n2. A seat the member held");
  const seat = { newEngagement: true, engagementFields: { operator: "Vera Tran", function: "Sales", status: "Ended" }, operatorMemberId: "me" };
  const own = await add("Seat", { company: "Kendra Whitlock", ...seat });
  check("in set-up a place they worked at goes in as they name it", own.ok && (await names()).at(-1) === "Kendra Whitlock", own);

  console.log("\n3. Proposals");
  const pr = await said(addCompanyFor(tokOf("Prop"), { name: "Renee Oduya", website: "fallowmere.example" }, ORIGIN));
  check("a person's name with a website: the website's name, on the list and in the answer", pr.ok && /^fallow ?mere$/i.test(pr.name) && (await names()).at(-1) === pr.name, pr);
  const pr2 = await said(addCompanyFor(tokOf("Prop"), { name: "Renee Oduya", website: "linkedin.com" }, ORIGIN));
  check("a page on somebody else's website: their own is asked for", !pr2.ok && /website/i.test(pr2.message), pr2);
  const pr3 = await said(addCompanyFor(tokOf("Prop"), { name: "Brackenfold Health", website: "brackenfold.example" }, ORIGIN));
  check("a company's own name stands", pr3.ok && pr3.name === "Brackenfold Health" && (await names()).at(-1) === "Brackenfold Health", pr3);

  for (const [n, site] of REAL) {
    const r = await said(addCompanyFor(tokOf("PropR"), { name: n, website: site }, ORIGIN));
    check(`"${n}" goes in as "${n}"`, r.ok && r.name === n && (await names()).at(-1) === n, [r, (await names()).at(-1)]);
  }
  await off();

  console.log("\n4. The connector");
  const member = T.memberByToken(await T.loadSeed(), tokOf("Agent"), await T.loadState());
  const tool = (a: Any) => said(addMySeat({ member, origin: ORIGIN } as Any, { function: "Sales", status: "Ended", ...a }));
  const n0 = (await names()).length;
  const c1 = await tool({ company: "Dana Whitfield" });
  check("a person's name: the app is told to ask the member for the website", !c1.ok && c1.message === `${SITE_NEEDED} Ask the member for it, then send it in website.` && (await names()).length === n0, c1);
  const c2 = await tool({ company: "Dana Whitfield", website: "ostrelle.example" });
  check("with the website it goes in by the website's name", c2.ok && (await names()).at(-1) === "Ostrelle", [c2, (await names()).at(-1)]);
  const c3 = await tool({ company: "Pinecrest Labs Two" });
  check("a company's own name goes straight in", c3.ok && (await names()).at(-1) === "Pinecrest Labs Two", c3);

  const agent = T.memberByToken(await T.loadSeed(), tokOf("AgentR"), await T.loadState());
  for (const [n, site] of REAL) {
    const r = await said(addMySeat({ member: agent, origin: ORIGIN } as Any, { function: "Sales", status: "Ended", company: n, website: site }));
    check(`"${n}" goes in as "${n}"`, r.ok && (await names()).at(-1) === n, [r.message, (await names()).at(-1)]);
  }
  const c4 = await tool({ company: "John Smith", website: "gmail.com" });
  check("gmail.com is nobody's website, and the app is told so", !c4.ok && c4.message === `${OWN_SITE} Ask the member for it, then send it in website.`, c4);

  const pw = PORT ? findPlaywright() : null;
  if (!pw) console.log("\nSKIP the forms: NAMECHECK_PORT is not set, or no browser");
  else {
    const base = `http://localhost:${PORT}`;
    const file = world("b");
    const env: Any = { ...process.env, ...startEnv(file, base) };
    for (const k of UNSET) delete env[k];
    const sv = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: path.join(import.meta.dirname, ".."), env, stdio: "ignore" });
    const br = await pw.chromium.launch();
    const errors: string[] = [];
    try {
      for (let i = 0; i < 150; i++) {
        await new Promise((r) => setTimeout(r, 400));
        if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break;
      }
      /** The company with this name or website on the server's own list, once it is saved. */
      const onFile = async (q: string, wait = true): Promise<string | null> => {
        for (let i = 0; i < (wait ? 40 : 1); i++) {
          const s = JSON.parse(readFileSync(path.join(file, "intel.json"), "utf8"));
          const c = s.companies.find((x: Any) => x.name === q || JSON.stringify(s.values?.[`${x.id}.website`] ?? "").includes(q));
          if (c) return c.name;
          if (wait) await new Promise((r) => setTimeout(r, 200));
        }
        return null;
      };
      for (const w of [1440, 390]) {
        const M = w < 600 ? "M" : "";
        console.log(`\n5. The forms at ${w}`);
        const open = async (k: string, q: string): Promise<Any> => {
          const ctx = await br.newContext({ viewport: { width: w, height: w < 600 ? 844 : 900 }, reducedMotion: "reduce" });
          await ctx.addCookies([{ name: "rn_table", value: tokOf(k + M), url: base }]);
          await ctx.route((x: URL) => !x.href.startsWith(base) && !/^(data|blob):/.test(x.href), (r: Any) => r.abort());
          await ctx.addInitScript("globalThis.__name = (f) => f");
          const p = await ctx.newPage();
          p.setDefaultTimeout(20_000);
          p.on("pageerror", (e: Any) => errors.push(`${k}: ${String(e).slice(0, 200)}`));
          await p.goto(`${base}/${q}`, { waitUntil: "domcontentloaded" });
          return p;
        };
        const pic = async (p: Any, name: string) => PICS && (await p.waitForTimeout(500), await p.screenshot({ path: path.join(PICS, `${name}-${w}.png`) }));
        const fits = (p: Any) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

        {
          const p = await open("Like", "?p=radar");
          await p.locator("button, a").filter({ hasText: /^Lookalikes/ }).filter({ visible: true }).first().click();
          const box = p.locator("[data-like-search] input").first();
          await box.fill("Dana Whitfield");
          await p.waitForTimeout(700);
          await box.press("Enter");
          await p.locator("[data-like-search] .site-ask").waitFor();
          await pic(p, "like");
          check("Find similar: a person's name asks for the website, in place", /What's their website\?/.test(await p.locator("[data-like-search]").innerText()) && (await fits(p)) && !(await onFile("Dana Whitfield", false)), await p.locator("[data-like-search]").innerText());
          await p.locator("[data-like-search] .site-ask input").fill(`corrowdale${w}.example`);
          await p.locator("[data-like-search] .site-ask .go").click();
          await p.locator("[data-like-search] .site-ask").waitFor({ state: "detached" });
          check("...and then finds companies like that one", /^corrow/i.test((await onFile(`corrowdale${w}.example`)) ?? ""), await onFile(`corrowdale${w}.example`));
          const [n, site] = M ? ["500", "500.co"] : ["1871", "1871.com"];
          await box.fill(n);
          await p.waitForTimeout(700);
          await box.press("Enter");
          await p.locator("[data-like-search] .site-ask input").fill("gmail.com");
          await p.locator("[data-like-search] .site-ask .go").click();
          await p.locator("[data-like-search] .site-ask [role=alert]").waitFor();
          check("...gmail.com is not their website", (await p.locator("[data-like-search] .site-ask [role=alert]").innerText()) === OWN_SITE);
          await p.locator("[data-like-search] .site-ask input").fill(site);
          await p.locator("[data-like-search] .site-ask .go").click();
          await p.locator("[data-like-search] .site-ask").waitFor({ state: "detached" });
          check(`...and "${n}" with ${site} goes in as "${n}"`, (await onFile(site)) === n, await onFile(site));
          await p.context().close();
        }
        {
          const p = await open("Warm", "?p=warm");
          const typed = async (t: string, p: Any) => {
            await p.locator(".w2-search input, [data-w2-search] input").first().fill(t);
            await p.locator(".w2-hits button").last().click();
            await p.locator("[data-w2-watch]").waitFor();
          };
          await typed("Dana Whitfield", p);
          await p.locator("[data-w2-watch] .m-btn-primary").click();
          await p.locator("[data-w2-watch] .site-ask").waitFor();
          await pic(p, "warm");
          check("Warm Paths: Watch on a person's name asks for the website", (await p.locator("[data-w2-watch=off]").count()) === 1 && (await fits(p)), await p.locator("[data-w2-watch]").innerText());
          await p.locator(".site-ask input").fill("linkedin.com");
          await p.locator(".site-ask .go").click();
          await p.locator(".site-ask [role=alert]").waitFor();
          check("...a page on LinkedIn is not theirs", (await p.locator(".site-ask [role=alert]").innerText()) === OWN_SITE, await p.locator(".site-ask").innerText());
          await p.locator(".site-ask input").fill(`merrowgate${w}.example`);
          await p.locator(".site-ask .go").click();
          await p.locator("[data-w2-watch=on]").waitFor();
          check("...and with theirs the company is watched", /^merrow/i.test((await onFile(`merrowgate${w}.example`)) ?? "") && !(await p.locator(".site-ask").count()));
          const [n, site] = M ? ["Homepage", "homepage.com"] : ["Link", "link.com"];
          const p2 = await open("WarmR", "?p=warm");
          await typed(n, p2);
          await p2.locator("[data-w2-watch=off] .m-btn-primary").click();
          await p2.locator(".site-ask input").fill(site);
          await p2.locator(".site-ask .go").click();
          await p2.locator("[data-w2-watch=on]").waitFor();
          check(`..."${n}" with ${site} goes in as "${n}"`, (await onFile(site)) === n, await onFile(site));
          await p2.context().close();
          await p.context().close();
        }
        {
          // The search box: a company's name in one tap, a person's name opens the Add window with it typed.
          const p = await open("Find", "?p=home");
          const search = async (t: string) => {
            await p.locator("main h1").first().waitFor();
            const btn = p.locator(".u3-msbtn");
            if (await btn.count()) await btn.first().click();
            await p.getByRole("combobox", { name: "Search companies, seats and people" }).first().fill(t);
            await p.locator(".gs-add").first().click();
          };
          await search("Marcus Bell");
          await p.locator("#tp-nc-website").waitFor();
          check("Search: a person's name opens the Add window, their name typed and the website asked for", (await p.locator("#tp-nc-name").inputValue()) === "Marcus Bell" && !(await onFile("Marcus Bell", false)));
          await p.locator("#tp-nc-website").fill("https://www.linkedin.com/company/marcus-bell");
          await p.locator(".tp-newco button[type=submit]").click();
          await p.locator("#tp-nc-website-err, .tp-newco [role=alert]").first().waitFor();
          await pic(p, "win");
          check("The Add window: a LinkedIn page alone is told what is needed, at the website", (await p.locator(".tp-newco").innerText()).includes(SITE_NEEDED) && (await p.evaluate(() => document.activeElement?.id)) === "tp-nc-website", await p.locator(".tp-newco").innerText());
          await p.locator("#tp-nc-website").fill(`stennwick${w}.example`);
          await p.locator(".tp-newco button[type=submit]").click();
          await p.locator(".tp-newco").waitFor({ state: "detached" });
          check("...and with the website it goes in by the website's name", /^stennwick/i.test((await onFile(`stennwick${w}.example`)) ?? ""), await onFile(`stennwick${w}.example`));
          await p.context().close();
          for (const [n, site] of M ? [["Eli Lilly", "lilly.com"]] : [["Kate Spade", "katespade.com"], ["LinkedIn", "linkedin.com"]]) {
            const p2 = await open("Find", "?p=home");
            await p2.locator("main h1").first().waitFor();
            const b2 = p2.locator(".u3-msbtn");
            if (await b2.count()) await b2.first().click();
            await p2.getByRole("combobox", { name: "Search companies, seats and people" }).first().fill(n);
            await p2.locator(".gs-add").first().click();
            // A person's name asks for the website first. A company Merlin suggests goes straight in.
            if (n !== "LinkedIn") {
              await p2.locator("#tp-nc-website").fill(site);
              await p2.locator(".tp-newco button[type=submit]").click();
              await p2.locator(".tp-newco").waitFor({ state: "detached" });
            }
            check(`...and "${n}" goes in as "${n}"`, (await onFile(n)) === n, await onFile(site));
            await p2.context().close();
          }
          const q = await open("Win", "?p=home");
          await q.locator("main h1").first().waitFor();
          const btn = q.locator(".u3-msbtn");
          if (await btn.count()) await btn.first().click();
          await q.getByRole("combobox", { name: "Search companies, seats and people" }).first().fill(`Quillmarsh Foods ${w}`);
          await q.locator(".gs-add").first().click();
          await q.getByText("Did you work with them?").first().waitFor();
          check("Search: a company's own name goes straight in", (await onFile(`Quillmarsh Foods ${w}`)) === `Quillmarsh Foods ${w}`);
          await q.context().close();
        }
      }
      check("no page broke", errors.length === 0, errors);
    } finally {
      await br.close();
      const gone = new Promise((r) => sv.once("exit", r));
      sv.kill("SIGTERM");
      await gone;
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
