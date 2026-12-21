/**
 * A note with no email: the button that opens its sheet and the sheet agree (owner, Dec 21, 2026: Home's "Find Melissa's
 * email" opened a sheet with only Copy note and LinkedIn, though Clay was connected).
 *
 *   npx tsx scripts/test-noemail-ways.mts      exits 1 on any failure
 *
 * For each kind of person a note can be to (on Merlin with the email locked, a seat holder not on Merlin with Clay
 * connected and not, in California, outside the US, a seat holder with a record the email finder can look at, a buyer
 * with an empty email), the ways (app/post/recipientModel.ts emailWaysOf), Home's button words
 * (app/post/ui3/homeMovesModel.ts noEmailButton) and the sheet as drawn (app/post/NoEmail.tsx, look "sheet") say the same:
 * "Find <first>'s email" only over a sheet with the email finder or Enrich with Clay; never Clay for California or
 * outside the US (one line why instead); nothing sent without a tap. In process, made-up people only.
 *
 * Then, with a build (.next/BUILD_ID; NOEMAIL_BROWSER=0 skips it), in Chromium at 390 wide on its own server
 * (NOEMAIL_PORT, default 5730) and a made-up seed: Home's best move for a seat holder not on Merlin, Clay connected and
 * not (the page's Clay status answered by the browser), and the note sheet its button opens.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import Module, { register } from "node:module";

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
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const text = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

(globalThis as { __realFetch?: typeof fetch }).__realFetch = globalThis.fetch;
globalThis.fetch = (async () => new Response("{}", { status: 404 })) as typeof fetch;

const cell = (c: Record<string, unknown>) => c as never;
const rec = (id: string, name: string, email: Record<string, unknown>) => ({ p: { id, cells: { name: { s: "value", v: name, ver: 0 }, email: cell(email) } } as never });

async function main() {
  const React = await import("react");
  (globalThis as { React?: unknown }).React = React;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const RM = await import("../app/post/recipientModel.ts");
  const HM = await import("../app/post/ui3/homeMovesModel.ts");
  const NE = await import("../app/post/NoEmail.tsx");
  const CC = await import("../app/post/clayClient.ts");
  const PM = await import("../app/post/ui3/personModel.ts");
  const { UiCtx } = await import("../app/post/ui.tsx");
  const realFetch = globalThis.fetch;
  const clayAs = async (status: Record<string, unknown>) => {
    globalThis.fetch = (async () => new Response(JSON.stringify({ status, mine: {} }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
    await CC.loadClay(true);
    globalThis.fetch = realFetch;
  };
  const sent: unknown[] = [];
  const ui = {
    me: { credits: 5, earned24h: 0, earnCap: 25, plan: "free" },
    unlock: (x: unknown) => void sent.push(["unlock", x]),
    act: (x: unknown) => void sent.push(["act", x]),
    edit: (_el: unknown, x: unknown) => void sent.push(["edit", x]),
  };

  /* ---------- who Clay looks up ---------- */
  console.log("\nWho Enrich with Clay looks up for a seat holder");
  const people = [rec("p_rae", "Rae Holder", { s: "empty", find: true })];
  check("a seat holder with no record: Clay's seat lookup (kind s, by the seat)", JSON.stringify(RM.clayTargetOf({ companyId: "c1", name: "Melissa Vance", seatId: "e1", people: [] })) === JSON.stringify({ kind: "s", id: "e1", at: "c1" }));
  check("a seat holder whose record is there by full name: their record (kind p)", RM.clayTargetOf({ companyId: "c1", name: "Rae Holder", seatId: "e1", people })?.kind === "p");
  check("no seat and no record: nobody (unchanged)", RM.clayTargetOf({ companyId: "c1", name: "Melissa Vance", people: [] }) === null);

  /* ---------- the cases ---------- */
  type Case = {
    name: string;
    first: string;
    reach: "none" | "locked";
    clay: Record<string, unknown>;
    ways: Parameters<typeof RM.emailWaysOf>[0];
    want: { label: RegExp; opts: string[]; not: string[]; line?: string };
  };
  const on = { on: true, connected: true, connectedAt: new Date().toISOString() };
  const off = { on: true, connected: false };
  const seatT = (never?: string) => ({ kind: "s" as const, id: "e1", at: "c1", ...(never ? { never: never as never } : {}) });
  const cases: Case[] = [
    {
      name: "a person on Merlin, their email locked",
      first: "Dana",
      reach: "locked",
      clay: on,
      ways: { companyId: "c1", hidden: false, personId: "p_dana", lockedByMove: true, people: [rec("p_dana", "Dana Reyes", { s: "locked", ver: 1 })], clayAt: { kind: "p", id: "p_dana", at: "c1" } },
      want: { label: /^See Dana's email$/, opts: ["see"], not: ["clay", "find", "add"] },
    },
    {
      name: "a seat holder not on Merlin, Clay connected",
      first: "Melissa",
      reach: "none",
      clay: on,
      ways: { companyId: "c1", hidden: false, personId: null, people: [], clayAt: seatT() },
      want: { label: /^Find Melissa's email$/, opts: ["clay", "copy", "linkedin"], not: ["find", "see"] },
    },
    {
      name: "a seat holder not on Merlin, Clay not connected",
      first: "Melissa",
      reach: "none",
      clay: off,
      ways: { companyId: "c1", hidden: false, personId: null, people: [], clayAt: seatT() },
      want: { label: /^Find Melissa on LinkedIn$/, opts: ["copy", "linkedin"], not: ["clay", "find", "see"] },
    },
    {
      name: "a seat holder at a California company, Clay connected",
      first: "Cara",
      reach: "none",
      clay: on,
      ways: { companyId: "c1", hidden: false, personId: null, people: [], clayAt: seatT("california") },
      want: { label: /^Find Cara on LinkedIn$/, opts: ["copy", "linkedin"], not: ["clay", "find"], line: PM.CLAY_NEVER_WORDS.california },
    },
    {
      name: "a seat holder outside the US, Clay connected",
      first: "Ines",
      reach: "none",
      clay: on,
      ways: { companyId: "c1", hidden: false, personId: null, people: [], clayAt: seatT("abroad") },
      want: { label: /^Find Ines on LinkedIn$/, opts: ["copy", "linkedin"], not: ["clay", "find"], line: PM.CLAY_NEVER_WORDS.abroad },
    },
    {
      name: "a seat holder with a record the email finder can look at, Clay not connected",
      first: "Rae",
      reach: "none",
      clay: off,
      ways: { companyId: "c1", hidden: false, personId: null, people, clayAt: { kind: "p", id: "p_rae", at: "c1" } },
      want: { label: /^Find Rae's email$/, opts: ["find", "add", "copy", "linkedin"], not: ["clay", "see"] },
    },
    {
      name: "a buyer with an empty email, nothing to look with",
      first: "Bo",
      reach: "none",
      clay: off,
      ways: { companyId: "c1", hidden: false, personId: "p_bo", emptyByMove: true, people: [rec("p_bo", "Bo Park", { s: "empty" })], clayAt: { kind: "p", id: "p_bo", at: "c1" } },
      want: { label: /^Find Bo on LinkedIn$/, opts: ["add", "copy", "linkedin"], not: ["clay", "find"] },
    },
    {
      name: "a locked company: nothing offered, no Find email",
      first: "Lee",
      reach: "none",
      clay: on,
      ways: { companyId: "c1", hidden: true, personId: null, people: [], clayAt: seatT() },
      want: { label: /^Find Lee on LinkedIn$/, opts: ["copy", "linkedin"], not: ["clay", "find", "add"] },
    },
  ];
  for (const c of cases) {
    console.log(`\n${c.name}`);
    await clayAs(c.clay);
    const connected = !!c.clay.connected;
    const w = RM.emailWaysOf(c.ways);
    const finds = RM.findsEmail(w, connected);
    const btn = HM.noEmailButton(c.first, c.reach, { locked: w.locked, finds }, "find");
    check("Home's button words", !!btn && c.want.label.test(btn.label), btn);
    const html = renderToStaticMarkup(
      React.createElement(
        UiCtx.Provider,
        { value: ui as never },
        React.createElement(NE.NoEmail, {
          look: "sheet",
          first: c.first,
          personId: w.personId,
          locked: w.locked,
          clayAt: w.clayAt,
          addAt: w.addAt,
          findFree: w.findFree,
          find: { name: `${c.first} Vance`, company: c.ways.hidden ? null : "Acme Works", note: "Hi" },
          copy: () => {},
        } as never),
      ),
    );
    const opts = [...html.matchAll(/data-ne-opt="([a-z-]+)"/g)].map((x) => x[1]);
    check("the sheet offers what the button promises", c.want.opts.every((o) => opts.includes(o)) && c.want.not.every((o) => !opts.includes(o)), opts);
    const looks = opts.includes("find") || opts.includes("clay");
    check("\"Find <first>'s email\" exactly when the sheet can look for it", /email$/.test(btn?.label ?? "") === (looks || opts.includes("see")), { label: btn?.label, opts });
    if (c.want.line) check("the one line saying Merlin never sends them to Clay, and no Clay button", text(html).includes(c.want.line) && !/data-clay="email"/.test(html), text(html));
    const strong = (html.match(/ne-primary/g) ?? []).length;
    check("one strong button at most", strong <= 1, strong);
    check("nothing was sent by drawing it", sent.length === 0, sent);
  }

  /* ---------- the code paths ---------- */
  console.log("\nEvery note sheet and Home read the same answer");
  const mn = src("app/post/MoveNote.tsx");
  const hm = src("app/post/ui3/HomeMoves.tsx");
  check("the note sheet (every caller: Home, Warm paths, the company page, Crystal Ball, pipeline) takes its ways from useEmailWays", /const ways = useEmailWays\(m, facts\?\.to\?\.name \?\? null\);/.test(mn) && /findFree=\{ways\.findFree\}/.test(mn) && /addAt=\{ways\.addAt\}/.test(mn) && /clayAt=\{clayAt\}/.test(mn));
  check("Home's first move reads the same hook and builds its words with noEmailButton", /useEmailWays\(lead\?\.m \?\? null, nf\?\.to\?\.name \?\? null\)/.test(hm) && /noEmailButton\(/.test(hm));
  check("a seat holder not on Merlin is looked up by the seat (never a member on Merlin)", /way\.kind === "holder" && !!way\.name && !way\.member/.test(src("app/post/recipient.ts")));
  check("words: no em dash in the new labels", !/—/.test(HM.findEmailWords("Ana", "none", { finds: false, linkedin: null }).label + HM.findEmailWords("Ana", "none", { finds: false, linkedin: "open" }).label));
  check("no name to search: Copy your note", HM.findEmailWords("", "none", { finds: false, linkedin: null }).label === "Copy your note");
  check("a known LinkedIn profile: Open <first>'s LinkedIn, as the sheet's button reads", HM.findEmailWords("Ana", "none", { finds: false, linkedin: "open" }).label === "Open Ana's LinkedIn");

  await browserPass();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

/* ---------- in the browser, at 390 ---------- */
async function browserPass() {
  console.log("\nIn the browser at 390: Home's best move and the sheet it opens");
  if (process.env.NOEMAIL_BROWSER === "0") return console.log("SKIP NOEMAIL_BROWSER=0");
  if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) return check("there is a build to open the pages on (run `npm run build` first, or NOEMAIL_BROWSER=0)", false);
  const req = createRequire(import.meta.url);
  let pw: typeof import("playwright");
  try {
    pw = req("playwright");
  } catch {
    pw = req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
  const dir = mkdtempSync(path.join(tmpdir(), "rn-noemail-"));
  const now = Date.now();
  const iso = (ms: number) => new Date(now + ms).toISOString();
  const mon = (n: number) => {
    const d = new Date(now);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - n);
    return d.toISOString().slice(0, 7);
  };
  const TOKEN = "tok-ana-noemail-0001";
  writeFileSync(
    path.join(dir, "seed.json"),
    JSON.stringify({
      builtAt: iso(-60 * 86_400_000),
      members: [{ id: "mem_ana", name: "Ana Okafor", email: "ana.okafor@example.com", title: "Fractional Head of Sales", token: TOKEN }],
      companies: [{ id: "c_kes", fields: { name: "Kestrel Works", website: "kestrelworks.example", industry: "SaaS", employees: "51–200", revenue: "$5M–$20M", hq: "Austin, TX" } }],
      engagements: [
        { id: "e_kes_hr", companyId: "c_kes", verified: false, fields: { source: "Seat scan", operator: "Melissa Vance", role: "Fractional Head of HR", function: "Finance", type: "Fractional", start: mon(14), status: "Ended", end: mon(3) } },
        // A fractional Sales seat that ended with no replacement on file: a Strong need in the member's function, so Kestrel
        // clears Home's best-move floor (lib/firstThree.ts: Strong on 2 of 5, Fit or Need among them). No holder named, so
        // Melissa's seat stays the way in.
        { id: "e_kes_sales", companyId: "c_kes", verified: false, fields: { source: "Seat scan", role: "Fractional Head of Sales", function: "Sales", type: "Fractional", start: mon(12), status: "Ended", end: mon(1) } },
      ],
      contacts: [],
    }),
  );
  const today = iso(0).slice(0, 10);
  writeFileSync(
    path.join(dir, "intel.json"),
    JSON.stringify({
      ledger: [], values: {}, unlocks: { "c_kes.identity": ["mem_ana"], "e_kes_hr.operator": ["mem_ana"] }, companies: [],
      seen: { mem_ana: iso(-3_600_000) },
      // Ana is past the unified onboarding's early steps (app/post/ui3/homePlan.ts): Slack by email, her network (a LinkedIn
      // file with nobody at Kestrel, so Melissa's seat stays the way in), an invite and a warm path explored. Her next step is
      // Move it to your target pipeline (step 8), where Home's first move opens; before it Home shows only the path.
      profiles: { mem_ana: { function: "Sales", onboarded: true, icp: { industries: ["SaaS"], employees: ["51–200"], revenue: ["$5M–$20M"], countries: ["United States"] }, journey: { slackEmail: iso(-2 * 86_400_000), invite: iso(-2 * 86_400_000), explore: iso(-86_400_000), exploreCo: "c_kes" } } }, // Fit: Strong (inside every limit)
      paths: { mem_ana: { linkedin: { at: iso(-2 * 86_400_000), skipped: 0, rows: [] } } },
      radar: { lastRunAt: null, lastRunDay: null, members: { mem_ana: { sent: {}, days: { [today]: [{ k: "t:mem_ana:c_kes", c: "c_kes", kind: "adjacent", l: "Hired a fractional Head of HR last year", b: "High", w: "People first, sales next" }] } } }, stats: { runs: 0, sent: 0, emails: 0, slack: 0, instant: 0 } },
    }),
  );
  const port = Number(process.env.NOEMAIL_PORT || 5730);
  const base = `http://localhost:${port}`;
  const env: Record<string, string> = { ...(process.env as Record<string, string>), RN_UI3: "on", RN_CLAY: "1", RN_INTEL_SEED: path.join(dir, "seed.json"), RN_DATA_DIR: dir, RN_STARTER_CREDITS: "25", RN_SCAN_TEST: "1", RN_LOGO_LOOKUP: "off", RN_FREE_COMPANY: "off" };
  for (const k of ["RN_INTEL_SEED_KEY", "RN_BILLING", "RN_REQUIRE_SEED"]) delete env[k];
  const server = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(port)], { cwd: ROOT, env, stdio: "ignore" });
  const browser = await pw.chromium.launch();
  try {
    for (let i = 0; i < 120; i++) {
      if (await realFetch0(`${base}/api/health`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    for (const clay of ["on", "off"] as const) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await ctx.addInitScript("window.__name = (f) => f;");
      await ctx.addCookies([{ name: "rn_table", value: TOKEN, url: base }]);
      const p = await ctx.newPage();
      const status = clay === "on" ? { on: true, connected: true, ready: true, connectedAt: new Date().toISOString() } : { on: true, connected: false, ready: true };
      await p.route("**/api/integrations/clay/status*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status, mine: {} }) }));
      await p.goto(`${base}/`, { waitUntil: "networkidle" }).catch(() => {});
      await p.waitForSelector("[data-find-email]", { timeout: 30_000 }).catch(() => {});
      const label = ((await p.locator("[data-find-email]").first().innerText().catch(() => "")) || "").trim();
      check(`Clay ${clay}: Home's button for Melissa (a seat holder not on Merlin)`, clay === "on" ? label === "Find Melissa's email" : label === "Find Melissa on LinkedIn", label);
      await p.locator("[data-find-email]").first().click().catch(() => {});
      await p.waitForSelector("[data-noemail]", { timeout: 20_000 }).catch(() => {});
      await p.waitForTimeout(500);
      const sh = await p.evaluate(() => ({
        opts: [...document.querySelectorAll("[data-noemail] [data-ne-opt]")].map((x) => x.getAttribute("data-ne-opt")),
        clayBtn: (document.querySelector('[data-noemail] [data-ne-opt="clay"] button') as HTMLElement | null)?.innerText.trim() ?? null,
        wide: document.documentElement.scrollWidth > window.innerWidth,
        small: [...document.querySelectorAll("[data-noemail] button, [data-noemail] a")].filter((b) => (b as HTMLElement).getBoundingClientRect().height < 44).length,
      }));
      if (clay === "on") check("  the sheet leads with Find Melissa's email (one label, button audit #16), then Copy note and LinkedIn", sh.opts[0] === "clay" && /^Find (Melissa's|their) email$/.test(sh.clayBtn ?? "") && sh.opts.includes("copy") && sh.opts.includes("linkedin"), sh);
      else check("  the sheet: Copy note and Find Melissa on LinkedIn, no find-email it can't do", !sh.opts.includes("clay") && !sh.opts.includes("find") && sh.opts.includes("linkedin"), sh);
      check("  no sideways scroll at 390, every button 44 px or more", !sh.wide && sh.small === 0, sh);
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}
const realFetch0 = (u: string) => (globalThis as { __realFetch?: typeof fetch }).__realFetch!(u);

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
