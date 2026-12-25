/**
 * The community screens against the quality bar (docs/QUALITY-BAR.md), from the screen-by-screen audit of
 * 2026-12-04: Fractionals, Messages, Invite, Warm Paths. Source checks in process, then, with BASE set (a server
 * with and RN_UI3=on on the journey's made-up seed and state), the same in Chromium at 1440 and 390:
 *
 *  1. Esc with nothing open stays on the page: the new design's pages are places, not layers over Companies.
 *     A panel on the page (Your card) takes Esc first and closes.
 *  2. How credits work opens whole, in place at the foot of the page (owner, Dec 23, 2026).
 *  3. Messages with no conversation: no row of nine zero filters, no search, one primary on a wide screen, and the
 *     page's purpose said once (the band), never again in a second box.
 *  4. Warm Paths before any import says who is missing (your own contacts) and offers Connect your network.
 *  5. The invite says what pays (finishing set-up), and the person invited sees who invited them on the first visit.
 *  6. The words: Open, not Unlock, in the new design's card panel; the referral's credits from PASS_CREDIT, on one line.
 *
 *   npx tsx scripts/test-community-bar.mts
 *   BASE=http://localhost:PORT COMMUNITY_TOKEN=tok-ci-qa60-cffh0000 npx tsx scripts/test-community-bar.mts
 * Every person and company is made up.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inviteMessage } from "../app/post/earnBack";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const BASE = (process.env.BASE || "").replace(/\/$/, "");
const TOKEN = process.env.COMMUNITY_TOKEN || "tok-ci-qa60-cffh0000";
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 500)}`}`);
};

/* ---------- in process ---------- */
const tp = src("app/post/TradingPost.tsx");
const cm = src("app/post/ui3/work/community/pieces.tsx") + src("app/post/ui3/work/community/FractionalsView.tsx");
const ms = src("app/post/messages/Messages2.tsx");
const msCards = src("app/post/messages/cards.tsx");
const msCss = src("app/post/messages.css");
const warm = src("app/post/ui3/Warm.tsx");
const fr = src("app/post/Fractionals.tsx");

check("1. Esc with nothing open never leaves a page of the new design", /else if \(page !== "table" && page !== "today" && !ui3\) setPage\(baseRef\.current\);/.test(tp));
check("1. Your card's panel closes on Esc itself", /function Side\([\s\S]{0,400}?useDialog\(onClose\)/.test(cm) && /e\.key === "Escape"/.test(src("app/ui/layer.tsx"))); // on the one overlay system since the QA of Dec 2026 (UX-1); in a browser: scripts/test-overlays.mts
check("2. How credits work opens in place, nothing over the page", /export const HowCredits = \(\) => \(\s*<HowThis label="How credits work">/.test(cm) && /<HowCredits \/>/.test(cm));
check("3. Messages with no conversation: the first note takes the page, with no list, filters or search", /if \(first && m === "thread"\)\s*return \(\s*<div className="ms2">\s*\{firstNote\}/.test(ms) && /\{first \? firstNote : listCol\}/.test(ms) && /\{!first && listCol\}/.test(ms));
check("3. Messages in the new design: no band and no box saying what the page is for", !/PageStrip/.test(ms) && !/<Band/.test(src("app/post/ui3/work/community/MessagesTab.tsx")));
check("4. Warm Paths' empty state says who is missing and offers Connect your network, never Import contacts", /Your own contacts aren't here yet\./.test(warm) && /Merlin doesn't know who you know yet\./.test(warm) && (warm.match(/Connect your network\n/g) ?? []).length === 1 && !/Import contacts/.test(warm));
const msg = inviteMessage("Sales", "https://merlin.example/?ref=abc");
check("5. the invite promises the credits when they finish set-up, never for joining alone", /finish set-up, and we both get 10 extra credits/.test(msg) && !/Join with my link and we both get/.test(msg), msg);
check("5. the invite sheet says the credit rule once (InvitePanel's own line)", !/<p className="w-help">[^<]*You both get/.test(cm));
for (const f of ["app/landing/skin/SkinLanding.tsx"])
  check(`5. ${path.basename(f)}: who invited them reads the link's own ?ref= first (Root saves it only after)`, /let ref: string \| null = new URLSearchParams\(window\.location\.search\)\.get\("ref"\);/.test(src(f)));
check("6. the new design's card panel says Open company (openSay), today's look Unlock", /const say = useOpenSay\(\);/.test(fr) && /\{say\("Unlock company"\)\}/.test(fr));
check("6. the referral's credits come from PASS_CREDIT and stay on one line", /\+\{PASS_CREDIT\} credits/.test(msCards) && !/\+5 credits/.test(msCards) && /\.ms2-earn \{[^}]*white-space: nowrap;/.test(msCss));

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
  for (const [dev, vp] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]] as const) {
    const phone = dev === "390";
    const ctx = await br.newContext({ viewport: vp, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
    await ctx.addCookies([{ name: "rn_table", value: TOKEN, url: BASE }]);
    const pg = await ctx.newPage();
    const errs: string[] = [];
    pg.on("pageerror", (e: Error) => errs.push(String(e).slice(0, 200)));
    pg.on("console", (m: any) => m.type() === "error" && errs.push(m.text().slice(0, 200)));
    const go = async (q: string) => {
      await pg.goto(`${BASE}/${q}`, { waitUntil: "networkidle" });
      await pg.waitForTimeout(900);
    };
    for (const p of ["peers", "messages", "warm", "rates"]) {
      await go(`?p=${p}`);
      await pg.keyboard.press("Escape");
      await pg.waitForTimeout(500);
      check(`1. ${dev}: Esc on ${p} with nothing open stays there`, new URL(pg.url()).searchParams.get("p") === p, pg.url());
    }
    await go("?p=peers");
    await pg.getByRole("button", { name: /^How credits work$/ }).first().click();
    await pg.waitForTimeout(500);
    const how = await pg.evaluate(() => {
      const p = [...document.querySelectorAll<HTMLElement>(".how-this [data-how]")].find((e) => e.offsetParent);
      if (!p) return null;
      p.scrollIntoView({ block: "center" });
      const r = p.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height - 4, 40));
      return { h: Math.round(r.height), whole: !!hit && p.contains(hit) };
    });
    check(`2. ${dev}: How credits work shows whole, nothing drawn over it`, !!how && how.whole && how.h > 60, how);
    await pg.getByRole("button", { name: /^How credits work$/ }).first().click();
    await pg.waitForTimeout(300);
    check(`2. ${dev}: a second tap closes it`, (await pg.locator(".how-this [data-how]:visible").count()) === 0 && /p=peers/.test(pg.url()));
    await pg.getByRole("button", { name: /^Your card$/ }).locator("visible=true").first().click();
    await pg.waitForTimeout(500);
    const cardOpen = await pg.locator('[role="dialog"][aria-label="Your card"]').count();
    await pg.keyboard.press("Escape");
    await pg.waitForTimeout(400);
    check(`1. ${dev}: Your card opens, and Esc closes it`, cardOpen === 1 && (await pg.locator('[role="dialog"][aria-label="Your card"]').count()) === 0 && /p=peers/.test(pg.url()), { cardOpen });

    await go("?p=messages");
    const m = await pg.evaluate(() => ({
      cards: document.querySelectorAll(".ms2-first-c .m-btn").length, list: !!document.querySelector(".ms2-list"),
      filters: document.querySelectorAll(".ms2-filter").length,
      search: document.querySelectorAll(".ms2-find").length,
      news: [...document.querySelectorAll(".ms2-new")].filter((e) => (e as HTMLElement).offsetParent).length,
      strip: /What this page is for/.test(document.querySelector("main")?.textContent ?? ""),
      examples: /Write your first note/.test(document.querySelector("main")?.textContent ?? ""),
    }));
    check(`3. ${dev}: Messages with no conversation is people to write to: no list, no filters, no search`, m.examples && m.cards > 0 && !m.list && m.filters === 0 && m.search === 0 && !m.strip, m);

    await go("?p=warm");
    const w = await pg.locator("main").innerText();
    check(`4. ${dev}: Warm Paths says who is missing and offers Connect your network`, /Your own contacts aren't here yet\.|Merlin doesn't know who you know/.test(w) && /Connect your network/.test(w) && !/Import contacts/.test(w), w.slice(0, 300));
    await pg.getByRole("button", { name: /Connect your network/ }).last().click();
    await pg.waitForTimeout(500);
    check(`4. ${dev}: Connect your network opens the three sources in place`, /LinkedIn file/.test(await pg.locator("body").innerText()) && /p=warm/.test(pg.url()));

    // The person invited, signed out, on the link's first visit.
    const code = await pg.evaluate(async () => (await (await fetch("/api/table?me=1")).json()).me.inviteCode as string);
    const c2 = await br.newContext({ viewport: vp });
    const p2 = await c2.newPage();
    await p2.goto(`${BASE}/?ref=${code}`, { waitUntil: "networkidle" });
    await p2.waitForTimeout(1200);
    const first = await p2.locator("body").innerText();
    check(`5. ${dev}: the person invited sees who invited them on the first visit`, /\w+ invited you\./.test(first), first.slice(0, 300));
    await c2.close();
    check(`${dev}: no page errors on the community screens`, !errs.some((e) => !/Failed to load resource/.test(e)), errs);
    await ctx.close();
  }
  await br.close();
}

if (BASE) await browser();
else console.log("SKIP the Chromium checks: set BASE (a server with RN_UI3=on on the journey's made-up seed and state)");
console.log(`${passes} passed, ${failures} failed`);
if (failures) process.exit(1);
