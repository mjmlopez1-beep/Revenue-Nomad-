/**
 * Evidence Bank's results in a real browser (RN_EVBANK, app/post/ui3/work/evidence/bank2), for scripts/test-evbank.mts: the three pages, the
 * Share panel, Home's cards and the bell's address, on the made-up members of scripts/evbankWorld.mts, at 1440 and 390. It taps what a
 * member taps and reads back what was kept. SHOTS=<dir> keeps a picture of each, and of the results at 2000.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { WORLD_UNSET, worldEnv } from "./homeLoopWorld.mts";
import { EC, EID, ETOK, writeEvbankWorld, type EWho } from "./evbankWorld.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Check = (name: string, ok: unknown, detail?: unknown) => void;
export async function pages({ check, BASE, PORT, ROOT, FLAGS, SHOTS }: { check: Check; web?: unknown; BASE: string; PORT: number; ROOT: string; FLAGS: Record<string, string>; SHOTS?: string }) {
  if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) return console.log("SKIP the pages: run npm run build first");
  const { execSync } = await import("node:child_process");
  const req = createRequire(import.meta.url);
  let pw: any;
  try {
    pw = req("playwright");
  } catch {
    pw = req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
  }
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const br = await pw.chromium.launch();
  try {
    for (const w of SHOTS ? [1440, 390, 2000] : [1440, 390]) await walk(br, w, true);
    await walk(br, 1440, false);
  } finally {
    await br.close();
  }

  async function walk(b: any, w: number, on: boolean) {
    const ph = w < 600;
    const dir = mkdtempSync(path.join(tmpdir(), "rn-evbank-web-"));
    writeEvbankWorld(dir);
    const env = { ...process.env, ...worldEnv(dir, BASE), ...FLAGS, RN_EVBANK: on ? "1" : "", RN_HOME4: "1", TZ: "UTC" } as NodeJS.ProcessEnv;
    for (const k of WORLD_UNSET) delete env[k];
    let log = "";
    const server: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env });
    server.stdout?.on("data", (d) => (log += d));
    server.stderr?.on("data", (d) => (log += d));
    const errors: string[] = [];
    const T = (s: string) => `${w}${on ? "" : ", switch off"}: ${s}`;
    const kept = () => JSON.parse(readFileSync(path.join(dir, "intel.json"), "utf8"));
    const open = async (who: EWho, at: string, sel: string) => {
      const ctx = await b.newContext({ viewport: { width: w, height: ph ? 844 : 900 }, deviceScaleFactor: SHOTS ? 1.5 : 1, timezoneId: "UTC", permissions: ["clipboard-read", "clipboard-write"], ...(ph ? { isMobile: true, hasTouch: true } : {}) });
      await ctx.addCookies([{ name: "rn_table", value: ETOK[who], url: BASE }]);
      // Nothing leaves this machine.
      await ctx.route((u: URL) => !u.href.startsWith(BASE) && !/^(data|blob):/.test(u.href), (r: any) => (r.request().isNavigationRequest() ? r.fulfill({ status: 200, contentType: "text/html", body: "<p>stopped here</p>" }) : r.abort()));
      await ctx.addInitScript("globalThis.__name = (f) => f;");
      const p = await ctx.newPage();
      p.setDefaultTimeout(15_000);
      p.on("pageerror", (e: Error) => errors.push(`${who}: ${e.message}`));
      p.on("response", (r: any) => r.status() >= 500 && errors.push(`${who}: ${r.status()} ${r.url()}`));
      await p.goto(`${BASE}${at}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await p.waitForSelector(sel, { timeout: 40_000, state: "attached" });
      await p.waitForTimeout(500);
      return p;
    };
    const shot = async (p: any, name: string, full = true) => {
      if (!SHOTS) return;
      // The page scrolls inside the app, so the window is made as tall as it for the picture.
      const was = p.viewportSize();
      if (full) {
        const h = await p.evaluate(() => Math.max(innerHeight, ...[...document.querySelectorAll<HTMLElement>("main, main *")].filter((e) => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => innerHeight + e.scrollHeight - e.clientHeight), document.documentElement.scrollHeight));
        await p.setViewportSize({ width: w, height: Math.min(h, 6000) });
        await p.waitForTimeout(500);
      }
      await p.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`) });
      if (full) await p.setViewportSize(was);
    };
    const text = async (p: any, sel: string) => ((await p.locator(sel).first().innerText()) as string).replace(/\s+/g, " ").trim();
    const n = async (p: any, sel: string) => Number(await text(p, sel));
    /** Nothing wider than the page, no words cut, big taps on a phone, no long dash. */
    // Owner: "Make sure any pop ups are centered on screen". The whole screen, side menu included.
    const middle = async (p: any, name: string) => {
      if (ph) return;
      await p.waitForTimeout(400);
      const r = await p.evaluate(() => {
        const b = document.querySelector(".evb-pan")!.getBoundingClientRect();
        return { left: b.left, right: innerWidth - b.right, top: b.top, bottom: innerHeight - b.bottom };
      });
      check(T(`${name} is in the middle of the screen`), Math.abs(r.left - r.right) <= 1 && Math.abs(r.top - r.bottom) <= 1 && r.top >= 0, r);
    };
    const fits = async (p: any, name: string) => {
      const bad = await p.evaluate((phone: boolean) => {
        const seen = (e: Element) => (e as HTMLElement).getClientRects().length > 0;
        const all = [...document.querySelectorAll<HTMLElement>(".evb-page *, .evb-homes *")].filter((e) => seen(e) && !e.closest(".cst-shot, svg, .w-sr"));
        return {
          wide: document.documentElement.scrollWidth > innerWidth + 1 ? document.documentElement.scrollWidth : 0,
          cut: all.filter((e) => /^(BUTTON|H1|H2|H3|P|B|SMALL|DD|DT|SPAN|A)$/.test(e.tagName) && !e.classList.contains("evb-cut") && !e.closest(".evb-bub") && getComputedStyle(e).display !== "inline" && e.scrollWidth > e.clientWidth + 2 && !e.querySelector("svg, img")).map((e) => e.textContent!.slice(0, 40)),
          small: phone ? all.filter((e) => e.matches("button, a") && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent!.slice(0, 40)) : [],
          dash: /[\u2014]/.test(document.querySelector(".evb-page, .evb-homes")?.textContent ?? ""),
        };
      }, ph);
      check(T(`${name}: nothing is cut or wider than the page`), !bad.wide && !bad.cut.length && !bad.small.length && !bad.dash, bad);
    };
    try {
      for (let i = 0; i < 120; i++) {
        if (await fetch(`${BASE}/api/health`).then((r) => r.status < 500, () => false)) break;
        await new Promise((r) => setTimeout(r, 500));
      }
      if (!on) {
        const p = await open("VERA", "/?p=evidence", "[data-bank]");
        check(T("Evidence Bank is the page it was"), !(await p.locator(".evb-page").count()) && (await text(p, "h1")) !== "", null);
        const r = await p.evaluate(async () => (await fetch("/api/evbank")).status);
        check(T("its address answers 404"), r === 404, r);
        await p.context().close();
        return;
      }

      /* 1. Results. */
      let p = await open("VERA", "/?p=evidence", ".evb-page[data-evbank=results]");
      const top = { opens: await n(p, "[data-ev-nums] [data-n=opens] b"), ends: await n(p, "[data-ev-nums] [data-n=ends] b"), asks: await n(p, "[data-ev-nums] [data-n=asks] b") };
      const below = await p.evaluate(() => [...document.querySelectorAll(".evb-ks dl")].map((d) => [...d.querySelectorAll("dd")].map((x) => Number(x.textContent))).reduce((a, x) => a.map((y, i) => y + x[i]), [0, 0, 0]));
      check(T("the three numbers say Last 30 days and are the sum of the cards under them"), (await text(p, "[data-ev-nums] .when")) === "Last 30 days" && top.opens > 0 && JSON.stringify([top.opens, top.ends, top.asks]) === JSON.stringify(below), { top, below });
      check(T("the first card is who wants to talk, in their own words"), (await text(p, "[data-ev-hero] h2")) === "Renee wants to talk." && (await p.locator(".evb-bub").count()) === 1 && (await p.locator("[data-ev-hero] [data-reply]").getAttribute("href"))?.startsWith("mailto:renee@"), await text(p, "[data-ev-hero]"));
      check(T("no example once there are readers"), !(await p.locator("[data-ev-example]").count()));
      const heads = (await p.locator("[data-ev-readers] h3").allInnerTexts()) as string[];
      check(T("the readers, by what is known of each"), heads.some((x) => x.startsWith("Dana read the Dunmere Freight case study for 4 minutes")) && heads.some((x) => /^Someone new opened Priya’s link/.test(x)), heads);
      check(T("a link for many people never has a name or a guess"), !heads.some((x) => /LinkedIn post/.test(x) && /forward|someone/i.test(x)), heads);
      await fits(p, "results");
      const covered = await p.evaluate(() => {
        const t = document.querySelector(".evb-best")!.getBoundingClientRect();
        return [...document.querySelectorAll(".evb-best")[0].closest("li")!.querySelectorAll(".evb-win h1, .evb-win h2, .evb-win .pp-nc b, .evb-kb dd, .evb-kb dt")].flatMap((h) => {
          const r = document.createRange();
          r.selectNodeContents(h);
          return [...r.getClientRects()].filter((b) => b.width && b.bottom > t.top && b.top < t.bottom && b.right > t.left && b.left < t.right).map(() => h.textContent);
        });
      });
      check(T("the tag on a case study never covers its headline or a number"), !covered.length, covered);
      await shot(p, "a-results");
      const [all] = [p.locator("[data-ev-readers] [aria-expanded]")];
      if (await all.count()) {
        const want = Number(await p.locator("[data-ev-readers]").getAttribute("data-ev-readers"));
        await all.click();
        check(T("See all shows every reader in place"), (await p.locator("[data-ev-readers] li").count()) === want, want);
      }
      await p.locator("[data-reader-go=follow]").first().click();
      await p.waitForSelector("[data-note]");
      check(T("Follow up opens the note to them, and Back is Evidence Bank"), /Your follow-up to Dana is drafted/.test(await text(p, "[data-note] h1")) && /Evidence Bank/.test(await text(p, ".cst-back")), await text(p, "[data-note] h1"));
      await p.locator(".cst-back").click();
      await p.waitForSelector(".evb-page[data-evbank=results]");
      if (await p.locator("[data-ev-hero] [data-deal]").count()) {
        await p.locator("[data-ev-hero] [data-deal]").click();
        await p.waitForSelector("[data-ev-hero]", { state: "detached" });
        check(T("Open the deal goes to Pipeline"), /p=pipeline|pipeline/.test(p.url()), p.url());
      } else check(T("the first card has a way to the Pipeline"), await p.locator("[data-ev-hero] [data-add]").count());
      await p.context().close();

      /* 2. The Share panel. */
      p = await open("SENT", "/?p=evidence", ".evb-page[data-evbank=quiet]");
      check(T("nothing opened: the companies that match, and no numbers"), /companies in your Pipeline match your .+ case study\./.test(await text(p, "[data-ev-hero] h1")) && !(await p.locator("[data-ev-nums]").count()), await text(p, "[data-ev-hero]"));
      check(T("the example is marked as one"), (await text(p, "[data-ev-example] .evb-tag")) === "Example");
      const gaps = await p.evaluate(() => [...document.querySelectorAll(".evb-to li")].map((x) => x.getBoundingClientRect()).flatMap((r, i, all) => (i ? [Math.round(r.top - all[i - 1].bottom)] : [])));
      check(T("the companies in the first card never touch"), gaps.length === 2 && gaps.every((g) => g >= 6), gaps);
      await fits(p, "no opens");
      await shot(p, "b-no-opens");
      const links = () => (kept().caseShare?.[EID.SENT] ?? []).length;
      await p.locator("[data-share-lead]").click();
      await p.waitForSelector("[data-share-send]");
      await p.waitForTimeout(400);
      check(T("the panel opens on the best match with its note, and no link is made yet"), (await p.locator("[data-fit]").count()) >= 2 && links() === 0 && /^Hi /.test(await p.locator("[data-share-note] textarea").first().inputValue()), links());
      const note = await p.evaluate(() => [...document.querySelectorAll<HTMLTextAreaElement>("[data-share-note] textarea")].map((x) => x.value).join("\n"));
      check(T("the note has no day, no date and no long dash"), !/\b(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b|\u2014|\{link\}/.test(note) && /Do you have 20 minutes this week\?/.test(note), note);
      await fits(p, "share");
      await middle(p, "the Share panel");
      await shot(p, "d-share", false);
      if (SHOTS && ph) {
        await p.locator("[data-share-web]").scrollIntoViewIfNeeded();
        await shot(p, "d-share-end", false);
      }
      await p.locator("[data-share-link] form button[type=submit]").click();
      check(T("Create a link with nobody typed puts the cursor in the box"), (await p.evaluate(() => document.activeElement?.id)) === "evb-who" && links() === 0);
      const face = await p.locator(".evb-pan [data-fit] .m-av").first().boundingBox();
      check(T("each person in the panel has a face"), Math.round(face?.width ?? 0) === 48 && Math.round(face?.height ?? 0) === 48, face);
      check(T("their website is Coming soon while public pages are off"), /Coming soon/.test(await text(p, "[data-share-web]")));
      await p.locator("[data-share-note] textarea").first().fill("Hi Dana,\n\nMy own words.");
      await p.locator("[data-copy-note]").click();
      let copied = "";
      for (let i = 0; i < 40 && !/My own words/.test(copied); i++) {
        await p.waitForTimeout(150);
        copied = await p.evaluate(() => navigator.clipboard.readText());
      }
      check(T("Copy the note makes that person's link and copies the member's words around it"), links() === 1 && /My own words\.\n\nSee how we did it: https?:\/\/\S+\/c\/\S+\n\n/.test(copied), copied);
      await p.locator("[data-copy-note]").click();
      await p.waitForFunction(() => document.querySelector("[data-copy-note]")?.textContent === "Copied");
      check(T("Copied is said on the button, with nothing over the panel"), !(await p.locator(".toasts .toast").count()));
      await p.waitForTimeout(600);
      check(T("a second tap uses the same link"), links() === 1, links());
      const [mail] = await Promise.all([p.context().waitForEvent("page"), p.locator("[data-gmail]").click()]);
      await mail.waitForURL(/mail\.google\.com/, { timeout: 15_000 });
      const draft = new URL(mail.url()).searchParams;
      const body = new URL(draft.get("continue") ?? mail.url()).searchParams;
      check(T("Open in Gmail opens the member's own draft to them, with the note and the same link"), body.get("to") === "dana@birchwellsoftware.example" && /My own words\.[\s\S]*\/c\//.test(body.get("body") ?? "") && links() === 1, mail.url());
      await mail.close();
      await p.locator("[data-fit]").nth(2).click();
      check(T("a company with nobody on file still gets the note to copy"), !(await p.locator("[data-gmail]").count()) && (await p.locator("[data-copy-note]").count()) === 1 && /^Hi,/.test(await p.locator("[data-share-note] textarea").first().inputValue()), await p.locator("[data-share-note] textarea").first().inputValue());
      await middle(p, "the panel for somebody with no email");
      await shot(p, "d-share-no-email", false);
      const says = () => text(p, "[data-share-link] .evb-t p");
      await p.locator("#evb-who").fill("Dana Whitfield");
      check(T("a link for one person: Merlin tells the member"), (await says()) === "Merlin tells you when someone opens the link.", await says());
      await p.locator("#evb-who").fill("LinkedIn post");
      check(T("a link for a post says it only counts, before it is made"), (await says()) === "Merlin counts how many times people open the link.", await says());
      await shot(p, "d-share-post", false);
      check(T("a post is taken as many people, and the member can change it"), (await text(p, ".evb-seg [aria-checked=true]")) === "Many people");
      await p.locator("[data-share-link] form button[type=submit]").click();
      await p.waitForSelector("[data-link-made=many]");
      const many = (kept().caseShare[EID.SENT] as any[]).find((l) => l.many);
      check(T("its link is its own kind and names nobody"), !!many && many.to.name === "LinkedIn post" && !/linkedin/i.test(await p.locator("#evb-url").inputValue()), many);
      await middle(p, "the panel once a link is made");
      await shot(p, "d-share-made", false);
      await p.keyboard.press("Escape");
      await p.waitForSelector("[data-evb-share]", { state: "detached" });
      // Closing the panel takes its step out of the browser's history: that lands first, or it stops the reload.
      await p.waitForTimeout(500);
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.waitForSelector(".evb-page[data-evbank]");
      check(T("the example is gone for good once something was shared"), !(await p.locator("[data-ev-example]").count()) && !!kept().profiles[EID.SENT].evBegun);
      await p.context().close();

      /* 3. No match, none yet, Free. */
      p = await open("ALONE", "/?p=evidence", ".evb-page[data-evbank=quiet]");
      check(T("a case study that fits nobody has no match card"), !(await p.locator("[data-ev-hero=match]").count()) && (await p.locator("[data-ev-hero=another]").count()) === 1, await text(p, "[data-ev-hero]"));
      await shot(p, "b-no-match");
      const card = p.locator(".evb-ks").first();
      check(T("a case study nobody approved asks for that first"), !(await card.locator("[data-share]").count()), await card.innerText());
      await card.locator("[data-approve]").click();
      await card.locator("[data-share]").waitFor();
      check(T("one tap approves it, and Share takes its place"), !!kept().evidence[EID.ALONE][0].approved);
      await p.locator("[data-share-lead]").click();
      await p.waitForSelector("[data-share-link]");
      check(T("and its panel starts at the link"), !(await p.locator("[data-share-send]").count()));
      await p.context().close();
      p = await open("NONE", "/?p=evidence", ".evb-page[data-evbank=none]");
      check(T("no case study: one of their own clients, named"), /^Turn your work at (Harborline Data|Norwood Dental) into a case study\.$/.test(await text(p, "h1")), await text(p, "h1"));
      await fits(p, "none yet");
      await shot(p, "c-none-yet");
      await p.locator("[data-questions]").click();
      await p.waitForSelector("[role=dialog], .cst-flow");
      await p.context().close();
      p = await open("FREE", "/?p=evidence", ".evb-page[data-evbank]");
      const free = await text(p, ".evb-page");
      check(T("Free: a company it can't see is never named"), !free.includes(EC.juniper[1]), free);
      await fits(p, "Free");
      await shot(p, "f-free");
      await p.locator("[data-share]").first().click();
      await p.waitForSelector("[data-share-link]");
      check(T("Free: the link is asked for on Pro, the note and the PDF work"), (await p.locator("[data-link-plans]").count()) === 1 && (await p.locator("[data-share-pdf]").count()) === (await p.locator("[data-share-send]").count()));
      await middle(p, "the panel on Free");
      await shot(p, "f-free-share", false);
      await p.context().close();

      /* 4. Home, and the address the bell and Slack open. */
      p = await open("VERA", "/", "[data-ev-home]");
      check(T("Home says who wants to talk and who read, once each"), (await p.locator("[data-ev-home=want]").count()) === 1 && (await p.locator("[data-ev-home=reader]").count()) === 1 && !(await p.locator("[data-case-opens]").count()), await p.locator("[data-ev-home]").allInnerTexts());
      const home = await p.evaluate(() => {
        const main = document.querySelector("main") as HTMLElement;
        const lime = [...main.querySelectorAll("a, button")].filter((e) => (e as HTMLElement).offsetParent && getComputedStyle(e).backgroundColor === "rgb(201, 242, 77)");
        const top = (s: string) => document.querySelector(s)?.getBoundingClientRect().top ?? -1;
        const says = (n: string) => main.innerText.split(new RegExp(`\\b${n}\\b(?= (?:wants|read|opened))`)).length - 1;
        return { new4: !!document.querySelector("[data-home4]"), lime: lime.map((e) => (e as HTMLElement).innerText), want: top("[data-ev-home=want]"), reader: top("[data-ev-home=reader]"), cos: top(".h4-hero"), renee: says("Renee"), dana: says("Dana") };
      });
      check(T("Home as the owner sees it: Renee and Dana once each, above the companies"), home.new4 && home.renee === 1 && home.dana === 1 && home.want > 0 && home.cos > home.want && home.cos > home.reader, home);
      check(T("one lime button on Home, and it is the reply"), home.lime.length === 1 && home.lime[0] === "Reply to Renee", home.lime);
      check(T("the bar about Larkfield's first reply waits while Renee's card is up"), !/first reply/i.test(await text(p, "main")) && !(await p.locator(".h-firsts").count()));
      check(T("  and it is not marked as seen"), !kept().profiles?.[EID.VERA]?.milestones?.replied, kept().profiles?.[EID.VERA]?.milestones);
      check(T("Home never says Renee twice"), ((await p.locator("main").innerText()) as string).split("Reply to Renee").length === 2);
      await fits(p, "Home");
      if (ph) check(T("Home's first card stands clear of the header"), await p.evaluate(() => document.querySelector(".evb-homes .evb-hm")!.getBoundingClientRect().top + scrollY - document.querySelector(".evb-homes")!.getBoundingClientRect().top - scrollY) >= 12);
      await shot(p, "e-home");
      await p.locator("[data-not-now]").click();
      await p.waitForFunction(() => !/Dana/.test(document.querySelector("[data-ev-home=reader]")?.textContent ?? ""));
      for (let i = 0; i < 40 && !kept().caseShare[EID.VERA].find((l: any) => l.to.name === "Dana Whitfield").doneAt; i++) await p.waitForTimeout(150);
      const dana = kept().caseShare[EID.VERA].find((l: any) => l.to.name === "Dana Whitfield");
      check(T("Not now is kept, so it stays away"), !!dana.doneAt);
      await p.context().close();
      p = await open("VERA", `/?p=evidence&ev=${dana.id}&do=follow`, "[data-note]");
      check(T("the alert's address opens the note to that reader"), /Dana/.test(await text(p, "[data-note] h1")));
      await p.context().close();
      check(T("no errors on any page"), !errors.length, errors);
    } catch (e) {
      check(T("the walk finished"), false, `${(e as Error).message.slice(0, 500)} ${errors.join("; ")} ${log.slice(-600)}`);
    } finally {
      server.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 800));
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
