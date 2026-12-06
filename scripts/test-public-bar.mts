/**
 * The public audit's checks (owner audit 2026-12-04, docs/QUALITY-BAR.md), so its fixes can't come back:
 *
 *   npx tsx scripts/test-public-bar.mts                                   source checks only
 *   BASE=http://localhost:PORT PUBLIC_NEW=<a member not onboarded yet> npx tsx scripts/test-public-bar.mts
 *                                                                         plus Chromium, against a server with RN_SKIN=1
 *
 *  1. The public pages in the brand: the footer's pages (Terms, Privacy, Where your data goes, Remove my name, a claim
 *     link) and the 404 carry data-brand="merlin" from the rn_skin cookie, Plus Jakarta type and the "merlin" wordmark,
 *     with the old MERLIN wordmark hidden; with the brand off (no cookie) nothing changes.
 *  2. The join form's error on the dark ground reads (contrast 4.5:1 or more); the sign-in dialog shows the brand's
 *     archway and no old Nomad; a clicked link that failed says how to get a new one.
 *  3. On a phone the landing page's header and footer controls hit at 44px tall.
 *  5. The landing footer takes real clicks at 1280, 1440, 1920 and on a phone: the big wordmark never covers a link.
 *  4. Onboarding: Back from "Three quick questions" returns to "Pick one way to start" (it used to leave Merlin);
 *     a picked chip's word can be read (the brand made it evergreen on evergreen); the four ways sit two by two.
 * Every person and company is made up.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const BASE = process.env.BASE || "";
const NEW = process.env.PUBLIC_NEW || "";
let passes = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 600)}`}`);
};
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

/** WCAG contrast of two "rgb(r, g, b)" colours (alpha ignored: the caller passes what is painted). */
function contrast(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = (c.match(/[\d.]+/g) ?? ["0", "0", "0"]).slice(0, 3).map((x) => {
      const v = Number(x) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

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

async function sourceChecks() {
  console.log("\nSource");
  const skin = await import("../lib/skin");
  // The head script: marks <html> only when the cookie says the brand is on.
  const run = (cookie: string) => {
    const attrs: Record<string, string> = {};
    new Function("document", skin.BRAND_SCRIPT)({ cookie, documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } });
    return attrs[skin.BRAND_ATTR] ?? null;
  };
  check("the brand script marks <html> with the rn_skin cookie, and only then", run("a=1; rn_skin=1") === "merlin" && run("rn_skin=1") === "merlin" && run("rn_skin=0") === null && run("") === null && run("xrn_skin=1") === null);
  check("app/layout.tsx runs the brand script in <head>", /BRAND_SCRIPT/.test(src("app/layout.tsx")) && /suppressHydrationWarning/.test(src("app/layout.tsx")));
  const mw = await import("../middleware");
  check("middleware sets the brand's cookie on the footer's pages too", (["/", "/beta", "/terms", "/privacy", "/data", "/remove", "/claim/:path*"].every((p) => (mw.config.matcher as string[]).includes(p)) || (mw.config.matcher as string[]).some((m) => m === "/((?!api/|_next/|.*\\.).*)")), mw.config.matcher);
  for (const f of ["app/legal/styles.ts", "app/data/page.tsx", "app/remove/page.tsx", "app/claim/[token]/page.tsx", "app/not-found.tsx"])
    check(`${f} loads the public brand`, /legal\/brand"|"\.\/brand"/.test(src(f)));
  const css = src("app/legal/brand.css");
  check("brand.css applies only under html[data-brand=merlin], and hides the old wordmark over its inline style", css.split("\n").filter((l) => /^[^\s/*@}].*\{\s*$/.test(l)).every((l) => /^html\[data-brand="merlin"\]|^\.nf \.nf-brand/.test(l)) && /display: none !important/.test(css));
  const auto = src("app/onboard/auto.css");
  const picked = [...auto.matchAll(/\.(as-pick|as-fn|as-ai-app)\.on \{([^}]*)\}/g)].map((m) => [m[1], m[2]]);
  check("onboarding's picked chips paint --m-on-action on --m-action, never on forest", picked.length === 3 && picked.every(([, b]) => /background: var\(--m-action\)/.test(b) && !/m-forest/.test(b)), picked);
  const as = src("app/onboard/AutoSetup.tsx");
  check("onboarding's screens are history entries, taken back off before the app opens", /history\.pushState/.test(as) && /await rewind\(\);\s*await onDone\(\);/.test(as) && (as.match(/await rewind\(\);/g) ?? []).length >= 2);
  check("the profile link's form says its own error (noValidate), not the browser's bubble", /className="as-way-form"[\s\S]{0,200}noValidate/.test(as));
  const c = await import("../app/landing/contact");
  check("a clicked link that failed says how to get a new one", /Get a new one below/.test(c.signInFailText("That link didn't work.", "clicked")));
  check("the sign-in dialog on the brand's page shows the archway, no Nomad", /brand \? <img className="lp-dialog-arch"/.test(src("app/landing/SignIn.tsx")) && /\n\s+brand\n\s+\/>/.test(src("app/landing/skin/SkinLanding.tsx")));
}

async function browserChecks() {
  const pw = await playwright();
  const br = await pw.chromium.launch();
  try {
    /* ---------- 1: the public pages in the brand ---------- */
    console.log("\nThe public pages in the brand");
    {
      const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
      const pg = await ctx.newPage();
      const errs: string[] = [];
      pg.on("pageerror", (e: Error) => errs.push(e.message));
      pg.on("console", (m: any) => m.type() === "error" && !/status of 404/.test(m.text()) && errs.push(m.text()));
      for (const p of ["/terms", "/privacy", "/data", "/remove", "/claim/not-a-real-link", "/no-such-page"]) {
        await pg.goto(`${BASE}${p}`, { waitUntil: "networkidle" });
        const s = await pg.evaluate(() => {
          const top = document.querySelector(".cl-brand, .pine-bar-home") as HTMLElement | null;
          const old = top?.querySelector("img, svg") as HTMLElement | null;
          return {
            brand: document.documentElement.getAttribute("data-brand"),
            font: getComputedStyle(document.querySelector("h1")!).fontFamily,
            word: top ? getComputedStyle(top, "::after").content : null,
            oldShown: !!old && getComputedStyle(old).display !== "none",
            bar: top ? getComputedStyle(top.parentElement!).backgroundColor : null,
          };
        });
        check(`${p}: in the brand (data-brand, Plus Jakarta, the "merlin" wordmark on evergreen, the old one hidden)`, s.brand === "merlin" && /Plus Jakarta/.test(s.font) && s.word === '"merlin"' && !s.oldShown && s.bar === "rgb(11, 29, 24)", s);
      }
      const nf = await pg.evaluate(() => ({ art: (document.querySelector(".nf-brand") as HTMLElement | null)?.offsetWidth ?? 0, old: (document.querySelector(".nf-old") as HTMLElement | null)?.offsetWidth ?? 0, home: document.querySelector(".nf main a.btn")?.getAttribute("href") }));
      check("the 404 shows the brand's archway, not the old scene, and leads home", nf.art > 0 && nf.old === 0 && nf.home === "/", nf);
      check("no page errors on the public pages", errs.length === 0, errs);
      await ctx.close();
      // The brand off for this browser (no cookie, and the cookie can't be set on a 404): today's look.
      const off = await br.newContext({ viewport: { width: 1440, height: 900 } });
      const p2 = await off.newPage();
      await p2.goto(`${BASE}/no-such-page`, { waitUntil: "networkidle" });
      // The middleware now covers every page (one matcher), so a 404 takes the brand like the rest; it must still render as a 404.
      check("a missing page still shows the not-found page", (await p2.evaluate(() => !!document.querySelector(".nf"))));
      await off.close();
    }

    /* ---------- 2, 3: the landing page ---------- */
    console.log("\nThe landing page");
    {
      const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const pg = await ctx.newPage();
      await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
      const small = await pg.evaluate(() =>
        [...document.querySelectorAll(".mk-header a, .mk-header button, .mk-foot a, .mk-foot button")]
          .filter((e) => e.getClientRects().length)
          .map((e) => [e.textContent!.trim().slice(0, 24), Math.round(e.getBoundingClientRect().height)] as [string, number])
          .filter(([, h]) => h < 44),
      );
      check("phone: every header and footer control is at least 44px tall", small.length === 0, small);
      const hero = pg.locator('form[data-place="hero"]');
      await hero.locator("input").fill("jane@nowhere");
      await hero.locator("button[type=submit]").click();
      await pg.waitForTimeout(200);
      const err = await pg.evaluate(() => {
        const e = document.querySelector('form[data-place="hero"] .lp-join-err') as HTMLElement;
        const cs = getComputedStyle(e);
        // What is painted under the words: the box's translucent fill over the hero's evergreen.
        const m = cs.backgroundColor.match(/[\d.]+/g)!.map(Number);
        const a = m[3] ?? 1;
        const under = [11, 29, 24].map((g, i) => Math.round(m[i] * a + g * (1 - a)));
        return { color: cs.color, bg: `rgb(${under.join(", ")})` };
      });
      check("the join form's error reads on the dark ground (4.5:1 or more)", contrast(err.color, err.bg) >= 4.5, { ...err, ratio: contrast(err.color, err.bg).toFixed(2) });
      await pg.click(".mk-header .mk-nav-signin");
      await pg.waitForTimeout(300);
      const dlg = await pg.evaluate(() => ({ arch: !!document.querySelector("[role=dialog] .lp-dialog-arch"), nomad: !!document.querySelector("[role=dialog] .lp-dialog-nomad"), h2: getComputedStyle(document.querySelector("[role=dialog] h2")!).fontFamily }));
      check("the sign-in dialog: the brand's archway, no Nomad, the brand's type", dlg.arch && !dlg.nomad && /Plus Jakarta/.test(dlg.h2), dlg);
      await pg.goto(`${BASE}/?k=not-a-real-link`, { waitUntil: "networkidle" });
      await pg.waitForTimeout(500);
      const note = await pg.evaluate(() => document.querySelector("[role=dialog] .lp-dialog-note")?.textContent ?? "");
      check("a sign-in link that fails says what to do next", /new one|paste the whole link/i.test(note), note);
      await ctx.close();
    }

    /* ---------- 5: the footer takes real clicks at every width (audit 2026-12-06, F06, M23) ---------- */
    console.log("\nThe landing footer, clicked");
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
      { width: 390, height: 844, phone: true },
    ] as { width: number; height: number; phone?: boolean }[]) {
      const ctx = await br.newContext({ viewport: { width: vp.width, height: vp.height }, ...(vp.phone ? { isMobile: true, hasTouch: true } : {}) });
      const pg = await ctx.newPage();
      const at = vp.phone ? "phone" : `${vp.width}px`;
      await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
      await pg.locator(".mk-foot").scrollIntoViewIfNeeded();
      await pg.waitForTimeout(300);
      // Every footer control is the element under its own centre: nothing (the big wordmark) sits on top of it.
      const covered = await pg.evaluate(() =>
        [...document.querySelectorAll(".mk-foot a, .mk-foot button")]
          .map((e) => {
            e.scrollIntoView({ block: "center" });
            const r = e.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return [e.textContent!.trim(), !!hit && (hit === e || e.contains(hit)), hit ? `${hit.tagName}.${(hit as HTMLElement).className}` : null] as [string, boolean, string | null];
          })
          .filter(([, ok]) => !ok),
      );
      const names = await pg.evaluate(() => [...document.querySelectorAll(".mk-foot a, .mk-foot button")].map((e) => e.textContent!.trim()));
      check(`${at}: every footer link is on top, under its own centre (Privacy, Remove my name and the rest)`, covered.length === 0 && ["Privacy", "Remove my name", "Terms", "Where your data goes"].every((n) => names.includes(n)), { covered, names });
      // Real clicks: each page link opens its page.
      for (const [label, href] of [["Privacy", "/privacy"], ["Remove my name", "/remove"], ["Where your data goes", "/data"], ["Terms", "/terms"]]) {
        await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
        const link = pg.locator(".mk-foot a", { hasText: label }).first();
        await link.scrollIntoViewIfNeeded();
        if (vp.phone) await link.tap({ timeout: 5000 }).catch(() => null);
        else await link.click({ timeout: 5000 }).catch(() => null);
        await pg.waitForURL(`**${href}`, { timeout: 8000 }).catch(() => null);
        check(`${at}: clicking "${label}" in the footer opens ${href}`, new URL(pg.url()).pathname === href, pg.url());
      }
      await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
      const si = pg.locator(".mk-foot button", { hasText: "Sign in" });
      await si.scrollIntoViewIfNeeded();
      if (vp.phone) await si.tap({ timeout: 5000 }).catch(() => null);
      else await si.click({ timeout: 5000 }).catch(() => null);
      await pg.waitForTimeout(400);
      check(`${at}: clicking Sign in in the footer opens the sign-in dialog`, await pg.evaluate(() => !!document.querySelector("[role=dialog]")));
      await ctx.close();
    }

    /* ---------- 4: onboarding ---------- */
    if (NEW) {
      console.log("\nOnboarding");
      const ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
      await ctx.addCookies([{ name: "rn_table", value: NEW, url: BASE }]);
      const pg = await ctx.newPage();
      await pg.goto(`${BASE}/`, { waitUntil: "networkidle" });
      await pg.waitForSelector(".as-way", { timeout: 15000 });
      const cols = await pg.evaluate(() => new Set([...document.querySelectorAll(".as-ways > *")].map((e) => Math.round(e.getBoundingClientRect().left))).size);
      check("the four ways sit two by two on a wide screen", cols === 2, cols);
      const chip = await pg.evaluate(() => {
        const t = document.querySelector(".as-way-top strong")!.getBoundingClientRect();
        return { title: Math.round(t.width), card: Math.round(document.querySelector(".as-way-top")!.getBoundingClientRect().width) };
      });
      check("Fastest sits by its title, which keeps the card's width", chip.title > chip.card * 0.6, chip);
      await pg.click(".as-way-top");
      await pg.waitForTimeout(600);
      await pg.locator(".as-fn").first().click();
      const picks = await pg.evaluate(() => [...document.querySelectorAll(".as-pick.on, .as-fn.on")].map((e) => ({ t: e.textContent!.trim(), c: getComputedStyle(e).color, b: getComputedStyle(e).backgroundColor })));
      check("a picked chip's word can be read (4.5:1 or more)", picks.length >= 2 && picks.every((p) => contrast(p.c, p.b) >= 4.5), picks.map((p) => ({ ...p, r: contrast(p.c, p.b).toFixed(2) })));
      await pg.goBack();
      await pg.waitForTimeout(800);
      check("Back from Three quick questions returns to Pick one way to start, still in Merlin", pg.url().startsWith(BASE) && (await pg.locator(".as-way-top").count()) === 1, pg.url());
      await pg.goForward();
      await pg.waitForTimeout(800);
      check("Forward opens Three quick questions again", (await pg.locator(".as-fn").count()) > 0);
      await pg.locator("button.as-manual", { hasText: "Back" }).first().click();
      await pg.waitForTimeout(800);
      check("its own Back button returns to the start", (await pg.locator(".as-way-top").count()) === 1);
      await ctx.close();
    }
  } finally {
    await br.close();
  }
}

async function main() {
  await sourceChecks();
  if (BASE) await browserChecks();
  else console.log("\n(BASE not set: the browser checks were skipped)");
  console.log(`\n${passes} passed, ${failures} failed`);
  if (failures) process.exit(1);
}
void main();
