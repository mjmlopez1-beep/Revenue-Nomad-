/**
 * Your first reply on the page (lib/firstReply.ts has the plan, scripts/test-first-reply.mts its rules and its server): every
 * state on a phone and a computer, and every tap, each once.
 *
 *   npm run build && FIRST_REPLY_PORT=7313 npx tsx scripts/test-first-reply-page.mts
 *   FIRST_REPLY_SHOTS=<dir>    pictures of every state (made-up data), at 390x844 and 1280x800
 *   FIRST_REPLY_ONLY=look,tap  one part of it
 *
 * Every company, person and token is made up (scripts/firstReplyWorld.mts). Each member is one state, so they are looked at side
 * by side, and a tap changes nobody else's page.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { FAULTS, FR_ID as ID, FR_TOK as TOK, ON_PAGE, firstReplyEnv, oneDay, writeFirstReplyWorld, type FrWho as Who } from "./firstReplyWorld.mts";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.FIRST_REPLY_PORT ?? 0);
const SHOTS = process.env.FIRST_REPLY_SHOTS ?? "";
const ONLY = (process.env.FIRST_REPLY_ONLY ?? "").split(",").filter(Boolean);
/** Pages open at once. */
const AT_ONCE = 3;
/** --m-action (app/post/ui3/ui3.css). */
const LIME = "rgb(201, 242, 77)";
const PHONE = 390;
const COMPUTER = 1280;
/** The longest made-up names a card is asked to hold. */
const LONG_CO = "Northumberland and Westchester Industrial Refrigeration Holdings International";
const LONG_NAME = "Maximiliana Featherstonehaugh-Cholmondeleymade";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${JSON.stringify(detail)?.slice(0, 1400)}`}`);
};
const covered = new Set<number>();
const fault = (n: number, name: string, ok: boolean, detail?: unknown) => (covered.add(n), check(`fault ${n}: ${name}`, ok, detail));
/* eslint-disable @typescript-eslint/no-explicit-any */

if (!PORT) {
  console.log("The page is not looked at here: set FIRST_REPLY_PORT with a build.");
  process.exit(1);
}
if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) {
  console.log("FAIL no build to serve (npm run build)");
  process.exit(1);
}
const dir = mkdtempSync(path.join(tmpdir(), "rn-first-reply-page-"));
const served = path.join(dir, "served");
mkdirSync(served);
await oneDay();
writeFirstReplyWorld(served);
{
  // The member who won a client set four companies aside: the note left is about one still locked, two days before the trial ends.
  const [f, back] = [path.join(served, "intel.json"), new Date(Date.now() + 5 * 86_400_000).toISOString()];
  const s = JSON.parse(readFileSync(f, "utf8"));
  ((s.moves ??= {})[ID.WIN] ??= {}).snoozed = Object.fromEntries(["c_lpnorthwind", "c_lpbrightline", "c_lpfernhill", "c_lpcobaltrob"].map((c) => [c, back]));
  writeFileSync(f, JSON.stringify(s));
}
const BASE = `http://localhost:${PORT}`;
const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", TZ: "UTC", ...firstReplyEnv(served, BASE), RN_RADAR: "0", RN_JOBS: "0" };
const srv: ChildProcess = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
srv.stdout?.on("data", (x) => (log += x));
srv.stderr?.on("data", (x) => (log += x));
process.on("exit", () => srv.kill("SIGTERM"));

/** What is saved for a member right now. */
const saved = () => JSON.parse(readFileSync(path.join(served, "intel.json"), "utf8"));
const errors: string[] = [];
let b: any;

/** A member's Home, on a phone or a computer. */
async function open(k: Who, w: number, before?: (p: any) => Promise<unknown>) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 800 ? 844 : 800 }, timezoneId: "UTC", deviceScaleFactor: SHOTS ? 2 : 1, ...(w < 500 ? { hasTouch: true, isMobile: true } : {}), permissions: ["clipboard-read", "clipboard-write"] });
  await ctx.addCookies([{ name: "rn_table", value: TOK[k], url: BASE }]);
  await ctx.addInitScript("window.__name = (f) => f;");
  const p = await ctx.newPage();
  p.setDefaultTimeout(30_000);
  p.on("pageerror", (e: Error) => errors.push(`${k} ${w}: ${e.message}`));
  p.on("response", (r: any) => r.status() >= 500 && errors.push(`${k} ${w}: ${r.status()} ${r.url()}`));
  // Nothing leaves this computer: another app a tap opens is answered with an empty page.
  await ctx.route((u: URL) => u.host !== `localhost:${PORT}` && /^https?:$/.test(u.protocol), (r: any) => (r.request().isNavigationRequest() ? r.fulfill({ contentType: "text/html", body: "<title>away</title>" }) : r.abort()));
  if (before) await before(p);
  await home(p);
  return { ctx, p };
}
async function home(p: any) {
  await p.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await p.waitForSelector("[data-day-head]", { timeout: 40_000 });
  await p.waitForLoadState("networkidle").catch(() => {});
}
/** The screen as it opens, and the whole page when there is more of it below. */
async function shot(p: any, name: string, full = true) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  const was = p.viewportSize();
  await p.waitForTimeout(700);
  await p.screenshot({ path: path.join(SHOTS, `${name}-${was.width}.png`) });
  if (!full) return;
  const h = await p.evaluate(() => Math.max(innerHeight, ...[...document.querySelectorAll<HTMLElement>("main, .m-main, body")].map((x) => x.scrollHeight + Math.max(0, x.getBoundingClientRect().top))));
  if (h <= was.height + 8) return;
  await p.setViewportSize({ width: was.width, height: Math.min(4000, Math.ceil(h) + 8) });
  await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(SHOTS, `${name}-${was.width}-whole.png`) });
  await p.setViewportSize(was);
}
/** Home as it is drawn: the plan's own words, its buttons and where they sit. */
const look = (p: any) =>
  p.evaluate((LIME: string) => {
    const box = (x: Element) => x.getBoundingClientRect();
    const seen = (x: Element) => !!(x as HTMLElement).offsetParent && !x.closest("[role=dialog], .m-sheet") && box(x).width > 0;
    const main = document.querySelector("[data-home-loop]")!;
    const fr = document.querySelector<HTMLElement>("[data-first-reply]");
    const all = (sel: string) => [...(fr?.querySelectorAll<HTMLElement>(sel) ?? [])].filter(seen);
    const say = (x: HTMLElement) => x.innerText.replace(/\s+/g, " ").trim();
    const card = fr?.querySelector<HTMLElement>(".rp-card");
    return {
      state: fr?.dataset.firstReply ?? null,
      text: fr ? say(fr) : "",
      head: fr ? say(fr.querySelector<HTMLElement>("h1")!) : "",
      /** Every lime button on Home, the plan's and anybody else's. */
      lime: [...main.querySelectorAll<HTMLElement>("button, a")].filter((x) => seen(x) && getComputedStyle(x).backgroundColor === LIME).map((x) => `${fr?.contains(x) ? "" : "not the plan: "}${x.innerText.trim()}`),
      small: all("button, a").filter((x) => box(x).height < 43.5).map((x) => `${say(x)} ${box(x).height}`),
      cut: all("button").filter((x) => x.scrollWidth > x.clientWidth + 1).map(say),
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      over: all("*").filter((x) => (box(x).right > innerWidth + 1 || box(x).left < -1) && !x.closest(".sr-only")).map((x) => x.className).slice(0, 5),
      /** The left edge of what the first card says, and of its rows. */
      left: card ? [...new Set([...card.querySelectorAll<HTMLElement>(":scope > .rp-tab, :scope > .rp-h, :scope > .rp-p, :scope > .rp-steps, :scope > .rp-rows, :scope > .rp-asks, :scope > .rp-tiles")].filter(seen).map((x) => Math.round(box(x).left)))] : [],
      /** Where the words start in the plan's cards and in every box under them. */
      edges: [...new Set([...document.querySelectorAll<HTMLElement>(".rp-card, .dl-box")].filter(seen).map((x) => Math.round(box(x).left + parseFloat(getComputedStyle(x).paddingLeft))))],
      /** "Quarry Analytics · sent yesterday" that breaks inside the day, or leaves its dot at the end of a line. */
      broken: all(".rp-when").filter((x) => {
        const [a, b] = [...x.querySelectorAll<HTMLElement>(":scope > span > span")];
        return box(b).height > parseFloat(getComputedStyle(x).lineHeight) * 1.5 || (box(b).top > box(a).top + 2 && box(b.querySelector("i")!).right > box(x).left + 1);
      }).map(say),
      /** Buttons in the rows with the same words whose left edges or sizes differ. */
      uneven: Object.entries(
        all(".rp-do button").reduce<Record<string, Set<string>>>((o, x) => (((o[`${say(x)}, ${x.closest(".under") ? "under" : "beside"}`] ??= new Set()).add([box(x).left, box(x).width, box(x).height].map((n) => Math.round(n * 2) / 2).join(" "))), o), {})
      ).flatMap(([k, v]) => (v.size > 1 ? [`${k}: ${[...v].join(" and ")}`] : [])),
      /** A company's name over two lines although it fits on one, or not kept in one piece at all. */
      torn: [
        ...all(".rp-co").filter((x) => {
          const r = document.createRange();
          r.selectNodeContents(x);
          const lines = new Set([...r.getClientRects()].map((y) => Math.round(y.top))).size;
          x.style.whiteSpace = "nowrap";
          const fits = x.scrollWidth <= x.parentElement!.clientWidth + 1;
          x.style.whiteSpace = "";
          return lines > 1 && fits;
        }),
        ...all("[data-plan-pick] .rp-t b").filter((x) => !x.querySelector(".rp-co")),
      ].map(say),
      // The dot between company and day is not drawn on a phone.
      rows: all("[data-plan-sent], [data-plan-talk]").map((x) => ({ who: say(x.querySelector<HTMLElement>("b")!), when: x.querySelector("small")!.textContent!.trim(), acts: [...x.querySelectorAll<HTMLElement>("button")].map(say), wide: [...x.querySelectorAll("button")].map((y) => Math.round(box(y).width)) })),
      /** The three steps' own widths. */
      steps: all(".rp-steps li").map((x) => Math.round(box(x).width)),
      stepsTorn: all(".rp-steps span").filter((x) => box(x).height > parseFloat(getComputedStyle(x).fontSize) * 1.9).map(say),
      /** The plan's cards from the top, and where each ends. */
      cards: all(".rp-card").map((x) => ({ head: say(x.querySelector<HTMLElement>("h1, h2, b")!), top: Math.round(box(x).top), end: Math.round(box(x).bottom) })),
      picks: all("[data-plan-pick]").map((x) => ({ id: x.dataset.planPick!, head: say(x.querySelector<HTMLElement>("b")!), sub: ((s) => (s ? say(s) : null))(x.querySelector<HTMLElement>("small")) })),
      asks: [...(card?.querySelectorAll<HTMLElement>(".rp-asks button") ?? [])].map(say),
      /** Any other guide on Home: today's picks, the journey's next step, the first-days card, the trial's own card. */
      others: ["[data-pick]", "[data-firsts]", "[data-journey]", "[data-next-step]"].filter((q) => [...main.querySelectorAll(q)].some(seen)),
      trial: [...document.querySelectorAll<HTMLElement>("[data-fold]")].map((x) => x.dataset.fold),
      h1: document.querySelectorAll("h1").length,
      /** Every line the plan says, in order. */
      lines: all("h1, h2, .rp-p, .rp-t b, .rp-t small").map(say),
      /** Words cut at the bottom: a line drawn lower than its own box. */
      low: all(".rp-open").filter((x) => x.scrollHeight > x.clientHeight || x.clientHeight < parseFloat(getComputedStyle(x).fontSize) * 1.4).map(say),
    };
  }, LIME);
type Look = Awaited<ReturnType<typeof look>>;
/** What an answer leaves over the plan's card: its words, its lines, what it lies on, and whether it is in sight. */
const strip = (p: any) =>
  p.evaluate(() => {
    const d = document.querySelector<HTMLElement>("[data-plan-said='1']");
    if (!d) return null;
    const r = d.getBoundingClientRect();
    const words = d.querySelector<HTMLElement>("[role=status]")!;
    const at = (x: number, y: number) => d.contains(document.elementFromPoint(x, y));
    return {
      say: words.innerText.trim(), lines: Math.round(words.getBoundingClientRect().height / parseFloat(getComputedStyle(words).lineHeight)), n: document.querySelectorAll("[data-plan-said]").length,
      seen: at(r.left + 20, r.top + r.height / 2) && at(r.right - 20, r.top + r.height / 2),
      over: [...document.querySelectorAll<HTMLElement>("main button, main a")].filter((x) => x.offsetParent && !d.contains(x)).filter((x) => ((q) => q.width > 0 && q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1)(x.getBoundingClientRect())).map((x) => x.innerText.trim()),
      taps: [...d.querySelectorAll<HTMLElement>("button")].map((x) => ((q) => Math.min(q.width, q.height))(x.getBoundingClientRect())), toasts: document.querySelectorAll(".toast").length,
      on: document.activeElement?.id ?? null,
    };
  });
/** What the message at the bottom says now. */
const said = (p: any) => p.evaluate(() => [...document.querySelectorAll<HTMLElement>("[role=status], [role=alert], .toast")].map((x) => x.innerText.replace(/\s+/g, " ").trim()).filter(Boolean).join(" / "));
/** Until Home's plan reads this way, or its time is up: how it reads then. */
async function until(p: any, ok: (v: Look) => boolean, ms = 15_000): Promise<Look> {
  const end = Date.now() + ms;
  // Off whatever was tapped: the button that takes its place would show its hover color.
  await p.mouse.move(1, 1);
  let v = await look(p);
  while (!ok(v) && Date.now() < end) (await p.waitForTimeout(150), (v = await look(p)));
  return v;
}
const undo = (p: any) => p.locator("button", { hasText: /^Undo$/ }).last().click();
/** The last days' card on a phone: where its price and its other tap end, and where the bar at the bottom starts. */
const price = (p: any) =>
  p.evaluate(() => {
    const [keep, free] = ["[data-plan-keep]", "[data-plan-free]"].map((q) => document.querySelector<HTMLElement>(q)!.getBoundingClientRect());
    const bars = [...document.querySelectorAll<HTMLElement>("body *")].filter((x) => getComputedStyle(x).position === "fixed" && x.offsetHeight > 0).map((x) => x.getBoundingClientRect()).filter((r) => r.width >= innerWidth - 2 && r.top > innerHeight / 2 && r.bottom >= innerHeight - 1);
    const k = document.querySelector<HTMLElement>("[data-plan-keep]")!;
    return { keep: Math.round(keep.bottom), free: Math.round(free.bottom), bar: Math.round(Math.min(innerHeight, ...bars.map((r) => r.top))), say: k.innerText.trim(), seen: k.contains(document.elementFromPoint(keep.left + keep.width / 2, keep.bottom - 4)), scrolled: window.scrollY };
  });
const priceSays = (at: string, m: Awaited<ReturnType<typeof price>>) => console.log(`  ${at}: the price ends at ${m.keep} px, "See what stays on Free" at ${m.free} px, the bar at the bottom starts at ${m.bar} px`);
/** Home's day with its plan changed on the way to the page. */
const withPlan = (change: (reply: any) => void) => (p: any) =>
  p.route(/api\/table\?home=1/, async (r: any) => {
    try {
      const res = await r.fetch();
      const day = await res.json();
      if (day.reply) change(day.reply);
      await r.fulfill({ response: res, json: day });
    } catch {
      // The page was closed meanwhile.
    }
  });
/** The note's sheet, as it opened: what shows without scrolling, and in what order. */
const sheet = (p: any) =>
  p.evaluate((LIME: string) => {
    const top = document.querySelector<HTMLElement>("[data-plan-note]");
    const d = (top ?? document.querySelector("#mn-body, #fu-body, .wp-ask textarea"))?.closest<HTMLElement>("[role=dialog], .m-sheet");
    if (!d) return null;
    const note = d.querySelector<HTMLTextAreaElement>("#mn-body, #fu-body, textarea[aria-label='Message']");
    const r = note?.getBoundingClientRect();
    // What covers it: the sheet's own buttons, and a message at the bottom.
    const foot = [...d.querySelectorAll<HTMLElement>(".mn-foot, .m-sheet-foot, footer")].map((x) => x.getBoundingClientRect().top);
    const end = Math.min(innerHeight, d.getBoundingClientRect().bottom, ...foot);
    const to = [...d.querySelectorAll<HTMLElement>(".mn-field, .rp-to")].find((x) => x.offsetParent && /^To\b/.test(x.innerText.trim()));
    const t = to?.getBoundingClientRect();
    const says = [...document.querySelectorAll<HTMLElement>("[role=status], .toast")].filter((x) => x.innerText.trim() && x.offsetParent && !d.contains(x)).map((x) => x.getBoundingClientRect());
    return {
      text: d.innerText.replace(/\s+/g, " ").trim(), title: d.querySelector(".tp-sheet-title")?.textContent?.trim() ?? "", plan: top?.innerText.replace(/\s+/g, " ").trim() ?? null,
      note: note?.value ?? "", shows: r ? Math.max(0, Math.min(end, r.bottom) - Math.max(0, r.top)) : 0, height: r?.height ?? 0, top: r?.top ?? 0,
      noteFirst: !!r && (!t || r.top < t.top), others: d.querySelectorAll("[data-other-ways]").length, to: to?.innerText.replace(/\s+/g, " ").trim() ?? null,
      paste: d.querySelector<HTMLElement>("[data-plan-paste]")?.innerText.trim() ?? null, why: [...d.querySelectorAll<HTMLElement>("[data-noemail-why]")].filter((x) => x.offsetParent).map((x) => x.innerText.trim()),
      /** The note's box and the sheet's lime button: one width. */
      wides: [note?.closest<HTMLElement>(".mn-fields"), [...d.querySelectorAll<HTMLElement>("button, a")].find((x) => x.offsetParent && getComputedStyle(x).backgroundColor === LIME)].map((x) => Math.round(x?.getBoundingClientRect().width ?? 0)),
      buttons: [...d.querySelectorAll<HTMLElement>(".mn-foot button, .mn-foot a, .mn-foot input")].filter((x) => x.offsetParent).map((x) => x.innerText.trim() || (x as HTMLInputElement).id),
      covered: !!t && says.some((m) => m.top < t.bottom && m.bottom > t.top && m.left < t.right && m.right > t.left),
      fonts: [...new Set([...d.querySelectorAll<HTMLElement>("[data-plan-note] *, [data-plan-skip], [data-plan-marksent]")].map((x) => getComputedStyle(x).fontFamily.split(",")[0]))], own: getComputedStyle(d).fontFamily.split(",")[0],
      lime: [...d.querySelectorAll<HTMLElement>("a, button")].filter((x) => x.offsetParent && getComputedStyle(x).backgroundColor === LIME).map((x) => x.innerText.trim()),
      /** Dark buttons: strong beside the lime one. */
      dark: [...d.querySelectorAll<HTMLElement>("a, button")].filter((x) => x.offsetParent && ((q) => (q[3] ?? 1) > 0.5 && q[0] * 0.3 + q[1] * 0.59 + q[2] * 0.11 < 90)((getComputedStyle(x).backgroundColor.match(/[\d.]+/g) ?? []).map(Number))).map((x) => x.innerText.trim()),
      free: [...d.querySelectorAll<HTMLElement>('[data-contact-unlock="email"]')].map((x) => `${x.innerText.trim()}${"free" in x.dataset ? "|free" : ""}`),
      wide: d.scrollWidth - d.clientWidth,
    };
  }, LIME);
async function seeNote(p: any, nth = 0) {
  await p.locator("[data-plan-see]").nth(nth).click();
  await p.waitForSelector("[data-plan-note]", { timeout: 25_000 });
  await p.waitForTimeout(700);
  return (await sheet(p))!;
}

/* ---------- every state, on a phone and a computer ---------- */

const WANT: [Who, string, string, string, RegExp][] = [
  ["TRIAL", "1-locked-day-one", "start", "Get your first client reply.", /Three notes are ready, and Merlin knows who to write to\..*Northwind Labs.*Posted \d+ days ago See note/],
  ["NEW", "2-day-one", "start", "Get your first client reply.", /Three notes are ready to send\..*Priya can introduce you See note.*Swap a company/],
  ["SENT", "4-did-you-send-it", "ask", "Did you send the note to Priya?", /You opened the note about Northwind Labs yesterday\..*Yes, I sent it Not yet/],
  ["LONG", "5-sent-and-waiting", "waiting", "Follow up with two people.", /Marisol Vega Halcyon Freight · sent 6 days ago Follow up They replied June Park Alder Systems · sent 5 days ago Follow up They replied Omar Haddad Quarry Analytics · sent yesterday They replied/],
  ["CAL", "6-did-they-reply", "ask", "Did Omar reply?", /You wrote to Omar at Quarry Analytics .*Yes, Omar replied Not yet Omar said no/],
  ["TALK", "7-they-want-to-talk", "ask", "Does Omar want to talk?", /Omar at Quarry Analytics replied\. .*Yes, Omar does Omar said not now Omar said no/],
  ["SEEN", "8-someone-else-wrote", "ask", "Someone at Quarry Analytics wrote back today.", /Do they want to talk\? .*Yes, they do They said not now They said no That wasn't a reply/],
  ["MADE", "9-introduced", "waiting", "Dana introduced you.", /Ana Reyesmade Halcyon Freight · introduced today See note They replied/],
  ["AWAY", "10-win", "won", "You got your first reply from Omar.", /Reply to Omar Call booked already Open Quarry Analytics.*Two more to write to today.*Waiting for a reply/],
  ["DAY1", "11-last-days", "ending", "You have three conversations going.", /\d companies you opened will lock again, these three included\..*Keep .*a month See what stays on Free/],
  ["WIN", "12-last-days-client-won", "ending", "You won Quarry Analytics.", /Your client stays open, and \d other companies will lock again\..*Keep .*a month See what stays on Free/],
  ["PAID", "13-paid", "ask", "Does Marisol want to talk?", /Marisol at Halcyon Freight replied/],
];
/** Where Gmail reading is on offer, Merlin says so under the question it could answer itself. */
async function gmail() {
  for (const w of [PHONE, COMPUTER]) {
    const x = await open("CAL", w, (p) =>
      p.route(/\/api\/table\?home=1/, async (r: any) => {
        try {
          const a = await r.fetch();
          const d = await a.json();
          await r.fulfill({ response: a, json: { ...d, reply: { ...d.reply, connect: true } } });
        } catch {
          // The page was closed meanwhile.
        }
      }),
    );
    const card = x.p.locator("[data-plan-connect]");
    const v = await look(x.p);
    check(`${w}: Merlin offers to spot replies, in one line and one tap`, (await card.innerText()).replace(/\s+/g, " ").trim() === "Let Merlin spot replies Reads who wrote and when, never the words. Connect Gmail" && v.state === "ask" && v.lime.length === 1 && !v.cut.length && !v.over.length && !v.small.length && !v.low.length && v.edges.length === 1, [await card.innerText(), v.cut, v.over, v.small, v.low, v.edges]);
    const at = await card.evaluate((e: HTMLElement) => {
      const [c, t, q] = [e, e.querySelector<HTMLElement>(".rp-t") ?? e.querySelector<HTMLElement>("b")!, e.querySelector<HTMLElement>("button")!].map((y) => y.getBoundingClientRect());
      return { under: q.top >= t.bottom - 1, wide: Math.round(q.width), room: Math.round(c.width - 2 * parseFloat(getComputedStyle(e).paddingLeft) - 2) };
    });
    check(`${w}: ${w === PHONE ? "its button has a line of its own, as wide as the card" : "its button is beside the words"}`, w === PHONE ? at.under && Math.abs(at.wide - at.room) <= 2 : !at.under, at);
    await card.evaluate((e: HTMLElement) => e.scrollIntoView({ block: "center" }));
    await shot(x.p, "6b-let-merlin-spot-replies");
    await card.locator("button").click();
    const google = x.p.locator(".st-ccard.open[data-conn=google]");
    await google.waitFor({ timeout: 15_000 });
    check(`${w}: Connect Gmail lands on Google's own card, open`, await google.evaluate((c: HTMLElement) => ((r) => r.top < innerHeight && r.bottom > 0)(c.getBoundingClientRect())), x.p.url());
    await x.ctx.close();
  }
}
/** Jobs that touch different members, a few at a time. */
async function sideBySide(jobs: (() => Promise<void>)[]) {
  const left = [...jobs];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let j = left.shift(); j; j = left.shift()) await j().catch((e: Error) => check(`a page finished: ${e.message.split("\n")[0]}`, false, e.stack?.split("\n").slice(0, 6)));
  }));
}
const looks = WANT.flatMap(([k, name, state, head, words]) =>
  [PHONE, COMPUTER].map((w) => async () => {
    const x = await open(k, w);
    const v = await look(x.p);
    const at = `${w}: ${name}`;
    check(`${at}: the state and its words`, v.state === state && v.head === head && words.test(v.text), [v.state, v.head, v.text]);
    check(`${at}: one lime button on Home, and it is the plan's`, v.lime.length === 1 && !v.lime[0].startsWith("not the plan"), v.lime);
    check(`${at}: nothing cut or off the side, every tap is big enough, one headline`, v.wide <= 0 && !v.over.length && !v.small.length && !v.cut.length && v.h1 === 1, [v.wide, v.over, v.small, v.cut, v.h1]);
    // Two roles posted on one day, or two notes sent on it, are two facts.
    const twice = v.lines.filter((x: string, i: number) => v.lines.indexOf(x) !== i && !/^Posted /.test(x));
    check(`${at}: nothing said twice, and no letters cut`, !twice.length && !v.low.length, [twice, v.low]);
    fault(20, `${at}: one left edge, the same as the boxes under it`, v.left.length === 1 && v.edges.length === 1, [v.left, v.edges]);
    check(`${at}: no line of a row breaks badly`, !v.broken.length, v.broken);
    fault(20, `${at}: a company's name is never broken over two lines`, !v.torn.length, v.torn);
    fault(20, `${at}: the rows' buttons line up, the lime one too`, !v.uneven.length, v.uneven);
    if (v.steps.length && w === PHONE) check(`${at}: three steps, one line each, of one width unless the first says "1 of 3 notes"`, !v.stepsTorn.length && (Math.max(...v.steps) - Math.min(...v.steps) <= 1) === !/ of \d notes/.test(v.text), [v.steps, v.stepsTorn]);
    if (v.rows.length) fault(20, `${at}: every row says who, and which company`, v.rows.every((r: any) => / · |^(Sent|Asked|Replied|Followed)/.test(r.when)), v.rows);
    fault(18, `${at}: one guide at a time`, !v.others.length, v.others);
    const who = v.rows.map((r: any) => r.who);
    fault(12, `${at}: nobody is there twice`, new Set(who).size === who.length && (state !== "ask" || !who.some((n: string) => head.includes(` ${n.split(" ")[0]} `))), [head, who]);
    if (state === "ending") {
      const talks = v.rows.filter((r: any) => r.acts.join() !== "They replied");
      fault(12, `${at}: one button for each person, all of one width`, talks.length > 0 && talks.length <= 3 && talks.every((r: any) => r.acts.length === 1 && /^(Write back|See deal|See note|Read it|Follow up)$/.test(r.acts[0]) && r.wide[0] === 104), v.rows);
      if (w === PHONE) {
        const m = await price(x.p);
        priceSays(at, m);
        fault(12, `${at}: the price is on the first screen, and so is what stays on Free`, m.seen && m.scrolled === 0 && m.keep <= m.bar && m.free <= m.bar && /\$\d+ a month/.test(m.say), m);
      }
      check(`${at}: the only word on the trial's end`, !v.trial.includes("trial") && !v.trial.includes("trial-started"), v.trial);
    }
    if (state === "ending") fault(3, `${at}: whoever still waits is under it, with They replied`, /Waiting for a reply Eli Novak Tidewater Apps · sent yesterday They replied/.test(v.text), v.text);
    if (k === "WIN") fault(13, `${at}: the win leads, and what locks again is said`, v.head.startsWith("You won") && /will lock again/.test(v.text), v.text);
    if (k === "MADE") fault(6, `${at}: the row after an introduction is the client's, with both buttons as wide as the rows' below`, v.rows[0].acts.join("|") === "See note|They replied" && v.lime.join() === "See note" && new Set(v.rows.filter((r: any) => r.acts.length === 2).map((r: any) => r.wide.join())).size === 1, v.rows);
    if (k === "PAID") fault(17, `${at}: the plan goes on, without the pay card`, !/a month|Trial ends|Keep /.test(v.text), v.text);
    if (k === "LONG") fault(3, `${at}: "They replied" on everyone waiting`, v.rows.length === 3 && v.rows.every((r: any) => r.acts.includes("They replied")), v.rows);
    if (k === "TRIAL") fault(18, `${at}: at three locked companies the card says once what Merlin knows, and each row when it was posted`, v.picks.length === 3 && v.picks.every((r: any) => /^Posted /.test(r.sub ?? "")) && v.text.split("Merlin knows who to write to").length === 2, v.picks);
    if (k === "SEEN") fault(8, `${at}: nobody is named who didn't write`, !/Omar (replied|does|said)|Does Omar|Reply to Omar/.test(v.text), v.text);
    if (k === "AWAY") fault(9, `${at}: the lime button answers the reply`, v.lime[0] === "Reply to Omar" && v.asks.join("|") === "Reply to Omar|Call booked already|Open Quarry Analytics", [v.lime, v.asks]);
    if (k === "AWAY") check(`${at}: the next two notes come right after the win, on a phone's first screen, and whoever waits after them`, v.cards.map((q: any) => q.head).slice(1, 3).join("|") === "Two more to write to today|Waiting for a reply" && (w !== PHONE || v.cards[1].end <= 844 - 72), v.cards);
    if (k === "AWAY") {
      // The brightest thing on the dark card is its lime button.
      const quiet = await x.p.$eval("[data-plan-booked]", (q: HTMLElement) => ((s) => [s.backgroundColor, s.borderTopColor, s.color].join("|"))(getComputedStyle(q)));
      check(`${at}: "Call booked already" is quiet on the dark card`, quiet === "rgba(0, 0, 0, 0)|rgb(94, 122, 110)|rgb(251, 249, 244)", quiet);
    }
    await shot(x.p, name);
    await x.ctx.close();
  }),
);

/* ---------- the taps ---------- */

const taps: Record<string, () => Promise<void>> = {
  /** Day one, the companies open: the note, its sheet, what is kept, and the question after. */
  async note() {
    const x = await open("NEW", PHONE);
    const before = await look(x.p);
    const n = await seeNote(x.p);
    fault(11, "on a phone the note shows the moment its sheet opens", n.shows >= 200 && n.top < 844 * 0.45, [n.shows, n.height, n.top]);
    fault(11, "the note comes before who it goes to, with one way to send it and the rest behind Other ways", n.noteFirst && n.others === 1 && n.lime.length === 1 && n.wide <= 0, [n.noteFirst, n.others, n.lime, n.wide]);
    check("the sheet says which note it is and why now, on one line", /^Note 1 of 3 .+/.test(n.plan ?? ""), n.plan);
    fault(20, "the plan's lines use the sheet's own type", n.fonts.length > 0 && n.fonts.every((f: string) => f === n.own), [n.fonts, n.own]);
    fault(19, "the introduction asks for a person by name, or the right person, never whoever leads an empty seat", /introducing me to (\w+, your|[A-Z]\w+ \w+, the|the right person at)/.test(n.note) && !/whoever leads|the person who leads/.test(n.note), n.note);
    await shot(x.p, "3-the-note", false);
    // Copied: who and how is kept, never a word of it.
    await x.p.click("[data-other-ways]");
    await x.p.locator("[role=dialog], .m-sheet").locator("button", { hasText: /^Copy( note)?$/ }).first().click();
    await x.p.waitForTimeout(1_200);
    const kept = saved().pipeline[ID.NEW]?.opened ?? [];
    fault(4, "a note copied is kept: to whom and how, never its words", kept.length === 1 && Object.keys(kept[0]).every((f) => ["at", "companyId", "to", "channel", "intro", "route", "follow"].includes(f)) && !JSON.stringify(saved().pipeline[ID.NEW]).includes(n.note.slice(0, 40)), kept);
    await x.ctx.close();
    // Another device, the same member: Home asks.
    const y = await open("NEW", COMPUTER);
    const asked = await until(y.p, (v) => v.state === "ask");
    fault(4, "on any device Home then asks whether it went out", /^Did you send the note to \w+\?$/.test(asked.head) && asked.asks.join("|") === "Yes, I sent it|Not yet", [asked.head, asked.asks]);
    await y.p.click("[data-plan-notyet]");
    const later = await until(y.p, (v) => v.state !== "ask");
    check("Not yet: the plan goes on, and the same three are there", later.state === "start" && later.picks.length === 3, [later.state, later.picks]);
    await undo(y.p);
    check("Undo: the question is back", (await until(y.p, (v) => v.state === "ask")).head === asked.head);
    await y.p.click("[data-plan-yes]");
    const out = await until(y.p, (v) => v.state === "start" && v.rows.length === 1);
    fault(3, "Yes: the introduction asked for waits, with They replied", out.state === "start" && out.rows.length === 1 && out.rows[0].acts.join() === "They replied" && out.head === "1 note sent, 2 to go.", [out.head, out.rows]);
    await y.p.click("[data-plan-replied]");
    const intro = await until(y.p, (v) => v.state === "ask");
    fault(3, "They replied, on an introduction, first asks if it was made", /^Did \w+ introduce you\?$/.test(intro.head), intro.head);
    await y.p.click("[data-plan-yes]");
    const made = await until(y.p, (v) => /introduced you/.test(v.head));
    check("Yes: the introduction leads, with its note", /introduced you\.$/.test(made.head) && made.rows[0].acts[0] === "See note", [made.head, made.rows]);
    check("the picks left are still three to go", before.picks.length === 3 && made.state === "waiting");
    await y.ctx.close();
  },
  /** A locked company on a phone, its page looked at first: the email is free, and says so. */
  async free() {
    for (const w of [PHONE, COMPUTER]) {
      const x = await open("TRIAL", w);
      const c0 = saved().ledger.filter((l: any) => l.memberId === ID.TRIAL).reduce((n: number, l: any) => n + l.delta, 0);
      const v0 = await look(x.p);
      const at = w === PHONE ? 0 : 1;
      if (w === PHONE) {
        // The company's own page first: the record the browser holds then still has everyone locked.
        await x.p.locator("[data-plan-pick] a, [data-plan-pick] .dl-logo").first().click();
        await x.p.waitForSelector("h1.cop-name", { timeout: 25_000 });
        await x.p.goBack();
        await x.p.waitForSelector("[data-plan-see]", { timeout: 25_000 });
        await x.p.waitForLoadState("networkidle").catch(() => {});
      }
      const n = await seeNote(x.p, at);
      fault(5, `${w}: at a company that was locked a second ago, the To line and the button say free`, /free/i.test(n.to ?? "") && n.free.length >= 1 && n.free.every((t: string) => /^Unlock email · free\|free$/.test(t)), [v0.picks[at], n.to, n.free, n.text.slice(0, 500)]);
      const first = /^To ?:? ?(\w+)/.exec(n.to ?? "")?.[1] ?? "";
      fault(5, `${w}: it is said once: on the To line, then the button`, (n.to ?? "").endsWith(": free to see.") && !n.why.length && !/Or copy the note|is on Merlin/.test(n.text), [first, n.to, n.why]);
      fault(5, `${w}: the free email is the sheet's one lime button`, n.lime.join() === "Unlock email · free", n.lime);
      fault(20, `${w}: no message covers who it goes to`, !n.covered, n.to);
      if (w === PHONE) fault(11, "and the note still shows first on a phone", n.shows >= 200 && n.noteFirst, [n.shows, n.top]);
      await shot(x.p, "3b-free-email", false);
      await x.p.click("[data-other-ways]");
      await x.p.waitForTimeout(700);
      const more = (await sheet(x.p))!;
      fault(11, `${w}: every other way waits behind Other ways, none as strong as the lime button`, more.lime.join() === "Unlock email · free" && !more.dark.length && ["Copy note", `Find ${first} on LinkedIn`, "Mark as sent"].every((q) => more.buttons.includes(q)) && more.wide <= 0, [more.lime, more.dark, more.buttons, more.wide]);
      await shot(x.p, "3c-other-ways", false);
      await x.p.click("[data-other-ways]");
      await x.p.locator('[data-contact-unlock="email"][data-free]').first().click();
      const got = await x.p.waitForFunction(() => /@madeup\.example/.test(document.querySelector("[role=dialog], .m-sheet")?.textContent ?? "") || [...document.querySelectorAll("input")].some((i) => /@madeup\.example/.test(i.value)), null, { timeout: 15_000 }).then(() => true, () => false);
      const now = saved().ledger.filter((l: any) => l.memberId === ID.TRIAL);
      if (w === COMPUTER) {
        // A fractional is in a seat there now, so the company's own page says hello to them. The tap still finds the plan's note, and the plan stays.
        const co = v0.picks[at].head;
        await x.p.keyboard.press("Escape");
        await x.p.waitForFunction(() => !document.querySelector("[data-plan-note]"), null, { timeout: 15_000 }).catch(() => {});
        const v = await until(x.p, (q) => q.picks.some((r: any) => /Write to Ivo/.test(r.sub ?? "")));
        check("where a fractional works now the note is to who decides, and closing it leaves the company on the card", first === "Ivo" && /Brightline Health/.test(co) && v.state === "start" && v.picks.length === 3 && v.picks.some((r: any) => /Brightline Health/.test(r.head) && r.sub === "Write to Ivo, the CEO"), [first, co, v.picks]);
      }
      fault(5, `${w}: one tap opens it, no price asked, no credit spent`, got && now.filter((l: any) => l.why === "reply").length === at + 1 && now.reduce((s: number, l: any) => s + l.delta, 0) === c0, [got, now.slice(-3), await said(x.p)]);
      await x.ctx.close();
    }
  },
  /** An answer on a card that is no longer true is refused, and shows how it is now. */
  async late() {
    const [x, y] = [await open("CAL", PHONE), await open("CAL", COMPUTER)];
    await x.p.click("[data-plan-yes]");
    const talk = await until(x.p, (v) => v.head === "Does Omar want to talk?");
    fault(1, "Yes, Omar replied: it asks whether they want to talk, and celebrates nothing yet", talk.state === "ask" && talk.head === "Does Omar want to talk?", talk.head);
    await y.p.click("[data-plan-yes]");
    const fresh = await until(y.p, (v) => v.head === "Does Omar want to talk?");
    fault(7, "the same card on another screen, answered late: refused, and it shows how it is now", fresh.head === "Does Omar want to talk?" && /Quarry Analytics is already at Replied/.test(await said(y.p)), [fresh.head, await said(y.p)]);
    await y.ctx.close();
    await undo(x.p);
    fault(7, "Undo: the question is back", (await until(x.p, (v) => v.head === "Did Omar reply?")).head === "Did Omar reply?");
    await x.p.click("[data-plan-notyet]");
    const wait = await until(x.p, (v) => v.state === "waiting");
    check("Not yet: the notes wait, and it is not asked again today", wait.state === "waiting" && wait.rows.length === 3, [wait.head, wait.rows]);
    const kept = await strip(x.p);
    await x.p.click("[data-plan-said] .toast-x");
    fault(7, "its message goes with its X, and the answer stays", !!kept && (await strip(x.p)) === null && (await look(x.p)).state === "waiting", kept);
    await x.ctx.close();
  },
  /** A no closes that deal, and the plan goes on. What was answered stands over the card with its Undo, for as long as it works. */
  async no() {
    const x = await open("TALK", PHONE, (p) => p.clock.install());
    await x.p.click("[data-plan-notyet]");
    const v = await until(x.p, (q) => q.state === "waiting");
    fault(1, "Omar said not now: nothing is celebrated, that deal is closed and the plan goes on", v.state === "waiting" && !v.rows.some((r: any) => /Omar/.test(r.who)) && v.rows.length === 2 && !/first reply from|First reply/.test(v.text), [v.state, v.head, v.rows]);
    const s = await strip(x.p);
    fault(7, "what was answered stands over the card with its Undo, on one line, and covers nothing", s?.say === "Saved that Omar said not now." && s.lines === 1 && s.n === 1 && s.seen && !s.over.length && !s.toasts && s.taps.every((q: number) => q >= 43.5), s);
    await shot(x.p, "7b-not-now");
    await x.p.clock.fastForward("05:00");
    fault(7, "five minutes later it is still there", (await strip(x.p))?.say === s?.say, await strip(x.p));
    await undo(x.p);
    fault(7, "Undo: Omar's question is back", (await until(x.p, (q) => q.head === "Does Omar want to talk?")).head === "Does Omar want to talk?");
    await x.p.click("[data-plan-yes]");
    const won = await until(x.p, (q) => q.state === "won" && q.lime.length > 0);
    fault(1, "a yes is the one thing celebrated", won.state === "won" && won.head === "You got your first reply from Omar." && won.lime.join() === "Reply to Omar", [won.state, won.head, won.lime]);
    const next = await strip(x.p);
    await x.p.clock.fastForward("10:00");
    fault(7, "the next answer takes its place, and it goes when it can't be taken back anymore", next?.n === 1 && next.say !== s?.say && next.on === "rp-h" && (await strip(x.p)) === null, [next, await strip(x.p)]);
    await x.ctx.close();
    const y = await open("TALK", COMPUTER);
    await shot(y.p, "10b-they-said-yes");
    await y.p.click("[data-plan-reply]");
    await y.p.waitForSelector("#fu-body", { timeout: 20_000 });
    const n = (await sheet(y.p))!;
    fault(9, "Reply to Omar opens that reply, the note first, and says where it goes", n.title === "Reply to Omar" && n.noteFirst && n.note.length > 40 && n.paste === "Paste the note where Omar wrote to you." && n.lime.join() === "Copy note", [n.title, n.noteFirst, n.paste, n.lime, n.note.slice(0, 200)]);
    await shot(y.p, "10c-reply", false);
    await y.ctx.close();
  },
  /** A follow-up from the plan: its note first, and "They replied" is on its sheet too. */
  async followUp() {
    for (const w of [PHONE, COMPUTER]) {
      const x = await open("LONG", w);
      await x.p.locator("[data-plan-go=follow]").first().click();
      await x.p.waitForSelector("#fu-body", { timeout: 20_000 });
      const n = (await sheet(x.p))!;
      fault(11, `${w}: a follow-up shows its note first too`, n.title === "Follow up with Marisol" && n.noteFirst && n.shows >= Math.min(200, n.height - 1) && n.note.length > 40 && n.wide <= 0, [n.title, n.noteFirst, n.shows, n.height, n.wide, n.note.slice(0, 200)]);
      fault(11, `${w}: someone already written to, with no email on file: where to paste the note, and Copy note as wide as it is`, n.paste === "Paste the note where you wrote to Marisol." && n.lime.join() === "Copy note" && Math.abs(n.wides[0] - n.wides[1]) <= 2 && n.to === null && n.buttons.join("|") === "Copy note|Other ways" && !/No email yet/.test(n.text), [n.paste, n.lime, n.wides, n.to, n.buttons]);
      await shot(x.p, "5b-follow-up", false);
      await x.p.click("[data-other-ways]");
      await x.p.waitForTimeout(700);
      const m = (await sheet(x.p))!;
      fault(11, `${w}: who it goes to, its subject and every other way to them wait behind Other ways`, /^To/.test(m.to ?? "") && /Subject/.test(m.text) && ["Find Marisol on LinkedIn", "Not now", "They replied", "Mark as sent"].every((q) => m.buttons.some((y: string) => y.startsWith(q))) && m.lime.join() === "Copy note" && !m.dark.length && m.wide <= 0, [m.to, m.buttons, m.lime, m.dark, m.wide]);
      await shot(x.p, "5c-other-ways", false);
      await x.p.fill("#fu-to", "marisol@madeup.example");
      const typed = (await sheet(x.p))!;
      check(`${w}: an address typed there adds Open in Gmail, and nothing else moves`, typed.paste === n.paste && typed.lime.join() === "Copy note" && typed.buttons.includes("Open in Gmail") && (await x.p.$eval("#fu-to", (q: HTMLElement) => q === document.activeElement)), [typed.paste, typed.lime, typed.buttons]);
      await x.p.click("[data-they-replied]");
      const v = await until(x.p, (q) => q.state === "ask");
      fault(3, `${w}: "They replied" is behind Other ways on a follow-up, and asks if they want to talk`, v.head === "Does Marisol want to talk?", [v.state, v.head]);
      await undo(x.p);
      const back = await until(x.p, (q) => q.state === "waiting");
      fault(7, `${w}: Undo: Marisol waits again`, back.head === "Follow up with two people." && back.rows.length === 3, [back.head, back.rows]);
      await x.ctx.close();
    }
  },
  /** Someone else there wrote. */
  async other() {
    const x = await open("SEEN", PHONE);
    const day = /api\/table\?home=1/;
    await x.p.route(day, (r: any) => r.abort());
    await x.p.click("[data-plan-fix]");
    await x.p.waitForFunction(() => /Reload the page/.test([...document.querySelectorAll<HTMLElement>(".toast")].map((q) => q.innerText).join(" ")), null, { timeout: 15_000 }).catch(() => {});
    const lost = await said(x.p);
    check("the answer went in and what comes next didn't load: it says so, and how to go on", /Your answer is saved\. Reload the page to see what's next\./.test(lost), lost);
    const line = (await strip(x.p))?.say;
    await x.p.unroute(day);
    await home(x.p);
    const v = await until(x.p, (q) => q.state !== "ask");
    fault(8, "That wasn't a reply: the note waits again", v.head === "2 notes sent, 1 to go." && v.rows.some((r: any) => r.who === "Omar Haddad" && r.acts.join() === "They replied"), [v.head, v.rows]);
    fault(7, "over a reload of the page the line and its Undo are still there", !!line && (await strip(x.p))?.say === line, [line, await strip(x.p)]);
    await x.ctx.setOffline(true);
    await undo(x.p);
    await x.p.waitForTimeout(2_000);
    fault(7, "an Undo that didn't go through, the connection gone: it says so, and the Undo is still there", (await strip(x.p))?.say === line && /[Tt]ry again\./.test(await said(x.p)), [await strip(x.p), await said(x.p)]);
    await x.ctx.setOffline(false);
    await undo(x.p);
    await x.p.waitForFunction(() => !document.querySelector("[data-plan-said='1']"), null, { timeout: 15_000 }).catch(() => {});
    fault(7, "once it went through, the line goes", (await strip(x.p)) === null);
    fault(8, "Undo: the question is back", (await until(x.p, (q) => q.state === "ask")).head === "Someone at Quarry Analytics wrote back today.");
    await x.ctx.close();
  },
  /** Set aside, and the last days' Free list. */
  async aside() {
    const x = await open("DAY1", PHONE);
    await x.p.click("[data-plan-free]");
    await x.p.waitForSelector("text=What stays on Free", { timeout: 15_000 });
    await x.p.waitForTimeout(600);
    const free = await x.p.evaluate(() => {
      const d = [...document.querySelectorAll<HTMLElement>("[role=dialog], .m-sheet, .sheet")].find((y) => /What stays on Free/.test(y.innerText));
      const table = d?.querySelector<HTMLElement>("[data-free-list]");
      const pro = table?.querySelectorAll<HTMLElement>("tbody")[1];
      return { locks: pro?.querySelectorAll('[aria-label="Needs Pro"]').length ?? 0, checks: pro?.querySelectorAll('[aria-label="Included"], .pc-yes').length ?? -1, rows: [...(table?.querySelectorAll<HTMLElement>("tr") ?? [])].map((q) => q.innerText.replace(/\s+/g, " ").trim()), text: d?.innerText.replace(/\s+/g, " ").slice(0, 700) ?? "", top: table?.getBoundingClientRect().top ?? 9999, open: !!table && table.getBoundingClientRect().height > 100, wide: d ? d.scrollWidth - d.clientWidth : 1 };
    });
    fault(13, "See what stays on Free opens that list, at the top: what stays, then what needs Pro", free.open && free.top < 844 * 0.5 && free.wide <= 0 && /Saved lists.*What needs Pro.*Rate benchmarks/.test(free.text) && !/Compare every feature|Coming soon/.test(free.text), free);
    fault(13, "what needs Pro starts with every company, wears a lock and never a check, and the credits keep their number", free.rows[free.rows.indexOf("What needs Pro") + 1] === "All companies, seats and people" && free.checks === 0 && free.locks >= 5 && free.rows.some((q: string) => /^Credits each month 100$/.test(q)), free);
    fault(13, "what stays is said short", free.rows.includes("Email and phone numbers 3 credits each, on Pro too") && free.rows.includes("Earn credits for facts you add"), free.rows);
    await shot(x.p, "14-end-of-trial", false);
    const c = await open("DAY1", COMPUTER);
    await c.p.click("[data-plan-free]");
    await c.p.waitForSelector("text=What stays on Free", { timeout: 15_000 });
    await shot(c.p, "14-end-of-trial", false);
    for (const [w, p] of [[PHONE, x.p], [COMPUTER, c.p]] as const) {
      const at = await p.evaluate(() => {
        const table = document.querySelector<HTMLElement>("[data-free-list]")!;
        const title = table.closest("[role=dialog]")!.querySelector<HTMLElement>(".tp-sheet-title")!;
        return { left: [title, ...table.querySelectorAll<HTMLElement>("th")].map((y) => Math.round(y.getBoundingClientRect().left + parseFloat(getComputedStyle(y).paddingLeft))), wide: Math.round(table.getBoundingClientRect().width) };
      });
      fault(20, `${w}: the Free list starts at its title's edge, and a value stays near its name`, new Set(at.left).size === 1 && at.left.length > 8 && at.wide <= 680, at);
    }
    await x.ctx.close();
    await c.ctx.close();
  },
};
/** The connection drops: a tap keeps the page, says what didn't load, and works again after. */
async function offline() {
  const x = await open("NEW", PHONE);
  await x.p.waitForTimeout(3_000);
  await x.ctx.setOffline(true);
  const see = x.p.locator("[data-plan-see]").nth(2);
  await see.click();
  const busy = await see.evaluate((q: HTMLButtonElement) => [q.innerText.trim(), q.disabled]);
  check("the button says Opening until its note is drawn", busy[0] === "Opening" && busy[1] === true, busy);
  await x.p.waitForFunction(() => !!document.querySelector("[data-plan-note]") || /note didn't load/.test([...document.querySelectorAll<HTMLElement>(".toast")].map((q) => q.innerText).join(" ")), null, { timeout: 25_000 }).catch(() => {});
  const [note, words, v] = [await x.p.locator("[data-plan-note]").count(), await said(x.p), await look(x.p)];
  check("offline, See note keeps Home and says the note didn't load", v.state === "start" && v.h1 === 1 && !/hit a problem/.test(await x.p.evaluate(() => document.body.innerText)) && (note === 1 || /The note didn't load\. Try again\./.test(words)), [note, words, v.head]);
  await shot(x.p, "3d-no-connection", false);
  await x.ctx.setOffline(false);
  await x.p.keyboard.press("Escape");
  await x.p.waitForFunction(() => document.querySelectorAll("[data-plan-see]:not(:disabled)").length === 3, null, { timeout: 10_000 }).catch(() => {});
  const n = await seeNote(x.p, 2);
  check("back online the same tap opens it", !!n.plan && n.note.length > 40, [n.title, n.plan]);
  // Closed: a keyboard goes on from the row it came from.
  await x.p.keyboard.press("Escape");
  await x.p.waitForSelector("[data-plan-note]", { state: "detached", timeout: 10_000 });
  await x.p.waitForTimeout(1_500);
  const on = await x.p.evaluate(() => [document.activeElement?.getAttribute("data-plan-for") ?? document.activeElement?.tagName, document.querySelectorAll<HTMLElement>("[data-plan-see]")[2]?.dataset.planFor]);
  check("a note closed puts the focus back on its own row", !!on[1] && on[0] === on[1], on);
  await x.ctx.close();
}
/** Two days before the trial ends, a client won: the note about a company still locked opens, and the week it adds is said. */
async function lastNote() {
  const x = await open("WIN", PHONE);
  const v = await look(x.p);
  await x.p.locator("[data-plan-see]").first().click();
  await x.p.waitForSelector("[data-plan-note], h1.cop-name", { timeout: 25_000 }).catch(() => {});
  await x.p.waitForTimeout(700);
  const n = await sheet(x.p);
  const words = await said(x.p);
  check("in the last days a locked company opens its note, not its page", v.state === "ending" && !!n?.plan && /Mapleton Cloud/.test(n.plan) && n.note.length > 40, [v.state, v.picks, n?.title, n?.plan, x.p.url()]);
  check("and the week the tap added is said", /Your trial is a week longer\./.test(words), words);
  await shot(x.p, "12d-the-last-note", false);
  await x.p.keyboard.press("Escape");
  await x.p.waitForSelector("[data-plan-note]", { state: "detached", timeout: 10_000 }).catch(() => {});
  const after = await until(x.p, (q) => q.state !== "ending");
  check("closed, Home is the day's own again", after.state !== "ending" && after.h1 === 1, [after.state, after.h1]);
  await x.ctx.close();
}
async function swap() {
  const x = await open("NEW", COMPUTER);
  const was = await look(x.p);
  await x.p.click("[data-plan-swap-on]");
  await x.p.locator("[data-plan-swap]").nth(1).click();
  const now = await until(x.p, (v) => !v.picks.some((q: any) => q.id === was.picks[1].id) && v.picks.length === 3);
  const ids = (v: Look) => v.picks.map((q: any) => q.id);
  check("Swap a company: that one goes, the next comes, the others stay", now.picks.length === 3 && !ids(now).includes(was.picks[1].id) && ids(now).includes(was.picks[0].id) && ids(now).includes(was.picks[2].id), [was.picks, now.picks]);
  fault(14, "it is called what it is, and for how long", /is set aside for 7 days\./.test(await said(x.p)), await said(x.p));
  await undo(x.p);
  check("Undo: it is back where it was", ids(await until(x.p, (v) => ids(v).join() === ids(was).join())).join() === ids(was).join());
  await x.ctx.close();
}
/** The company's own page shows its whole name, however long; the plan's button keeps to its card. */
async function longName() {
  const long = LONG_CO;
  for (const w of [PHONE, COMPUTER]) {
    const x = await open("AWAY", w, (p) =>
      p.route(/api\/table\?home=1/, async (r: any) => {
        const res = await r.fetch();
        const day = await res.json();
        const reply = day.reply ?? day.day?.reply;
        if (reply?.won) reply.won.co.name = long;
        for (const v of reply?.sent ?? []) (v.co.name = long), (v.when = `${long} · sent yesterday`);
        await r.fulfill({ response: res, json: day });
      }),
    );
    const v = await look(x.p);
    const bt = await x.p.$eval("[data-plan-open]", (q: HTMLElement) => ((r, c) => ({ text: q.innerText.trim(), h: r.height, in: r.left >= c.left && r.right <= c.right }))(q.getBoundingClientRect(), q.closest("article")!.getBoundingClientRect()));
    check(`${w}: a long company name stays inside the card, on one line`, bt.text === `Open ${long}` && bt.in && bt.h < 50 && v.wide <= 0 && !v.over.length, [bt, v.wide, v.over]);
    await x.p.click("[data-plan-open]");
    const on = await x.p.waitForSelector("h1.cop-name", { timeout: 20_000 }).then((h: any) => h.innerText(), () => "no company page");
    check(`${w}: Open goes to that company's own page`, /^Quarry Analytics/.test(on.trim()), [on, x.p.url()]);
    await x.ctx.close();
  }
}
/** The last days on a phone, whatever the names: four conversations, the longest of everything, and the price on the first screen. */
async function longPrice() {
  // The longest name each line still says, and a longer one: the headline then says "a client", the line "one of these".
  for (const [k, name, pic] of [["DAY1", LONG_CO, "11b-longest-names"], ["DAY1", "Birchwell Software Group", ""], ["WIN", LONG_CO, "12b-longest-names-client-won"], ["WIN", "Westchester Industrial Refrigeration", "12c-a-long-name-client-won"]] as const) {
    const x = await open(k, PHONE, withPlan((r) => {
      while (r.talks.length < 4) r.talks.push({ ...r.talks[r.talks.length - 1], entry: `more${r.talks.length}` });
      for (const v of r.talks) (v.co.name = LONG_CO), (v.who = LONG_NAME), (v.when = v.when.replace(/^.* · /, `${LONG_CO} · `));
      if (r.win) r.win.name = name;
      r.closes.here = [name];
    }));
    const v = await look(x.p);
    const m = await price(x.p);
    const long = name === LONG_CO;
    priceSays(`${k}, four conversations, ${long ? "the longest names" : name}`, m);
    fault(12, `${k}: four conversations and ${long ? "the longest names" : `"${name}"`}: the price is still on a phone's first screen`, m.seen && m.scrolled === 0 && m.keep <= m.bar, [m, v.head, v.rows]);
    check(`${k}: its headline and its line say ${long ? "it without the name" : "the name in full"}`, (k === "WIN" ? v.head === `You won ${long ? "a client" : name}.` : v.text.includes(long ? ", one of these included." : `, ${name} included.`)) && v.text.includes(LONG_CO), [v.head, v.text.slice(0, 260)]);
    check(`${k}: and nothing is cut off the side`, v.wide <= 0 && !v.over.length && !v.cut.length && !v.small.length && /See all 4/.test(v.text), [v.wide, v.over, v.cut, v.small]);
    if (pic) await shot(x.p, pic, false);
    await x.ctx.close();
  }
}
/** An answer in the last days: what it did stands with its Undo under the card that asks for money, and the price keeps its place. */
async function lateAnswer() {
  const x = await open("DAY1", PHONE);
  const was = await price(x.p);
  await x.p.locator("[data-plan-sent] [data-plan-replied]").first().click();
  const v = await until(x.p, (q) => q.head === "You have four conversations going.");
  await x.p.waitForTimeout(300);
  const s = await strip(x.p);
  const at = await x.p.evaluate(() => ["[data-first-reply] .rp-card", "[data-plan-said='1']"].map((q) => document.querySelector(q)!.getBoundingClientRect()).map((r) => [Math.round(r.top), Math.round(r.bottom)]));
  fault(7, "an answer in the last days: what it did stands in sight with its Undo, under the card that asks for money", v.state === "ending" && !!s && /^Saved\. |replied/.test(s.say) && s.n === 1 && s.seen && !s.over.length && !s.toasts && at[1][0] >= at[0][1], [v.head, s, at]);
  await shot(x.p, "11c-an-answer", false);
  await x.p.evaluate(() => window.scrollTo(0, 0));
  const now = await price(x.p);
  priceSays("DAY1, right after an answer", now);
  fault(12, "and the price is still on a phone's first screen, one line lower at most", now.seen && now.scrolled === 0 && now.keep <= now.bar && now.keep - was.keep <= 48, [was, now]);
  await undo(x.p);
  fault(7, "Undo: three conversations again", (await until(x.p, (q) => q.head === "You have three conversations going.")).state === "ending");
  await x.ctx.close();
}
/** After an introduction: the first note goes to the one its row names, and a client who answers the introduction itself is one tap. */
async function introduced() {
  const x = await open("MADE", PHONE);
  const v = await look(x.p);
  await x.p.click("[data-plan-go=write]");
  await x.p.waitForSelector("[data-plan-note]", { timeout: 25_000 });
  await x.p.waitForTimeout(700);
  const n = (await sheet(x.p))!;
  fault(6, "See note after an introduction opens the note to the one the row names", v.rows[0].who === "Ana Reyesmade" && /^A note to Ana/.test(n.title) && /Halcyon Freight · Dana introduced you/.test(n.plan ?? "") && /^Hi Ana\b/.test(n.note) && n.noteFirst, [v.rows[0], n.title, n.plan, n.note.slice(0, 200)]);
  check("and the note opens with who made the introduction", /^Hi Ana,\s+Dana Whitmade suggested I reach out\. /.test(n.note) && (n.note.match(/introduce myself/g) ?? []).length <= 1, n.note.slice(0, 260));
  await shot(x.p, "9b-the-note-after", false);
  await x.p.keyboard.press("Escape");
  await x.p.waitForSelector("[data-plan-note]", { state: "detached", timeout: 10_000 });
  await x.p.locator("[data-plan-sent=write] [data-plan-replied]").click();
  const asks = await until(x.p, (q) => q.state === "ask");
  fault(3, "They replied, on that row, asks if they want to talk", /want to talk\?$|wrote back\.$/.test(asks.head) && /Halcyon Freight/.test(asks.text), [asks.head, asks.text.slice(0, 200)]);
  await undo(x.p);
  fault(7, "Undo: the introduction leads again", (await until(x.p, (q) => q.state === "waiting")).rows[0]?.who === "Ana Reyesmade");
  await x.ctx.close();
}
/** Opened anywhere else, the note's sheet is as it was: nothing of the plan's on it. */
async function elsewhere() {
  const x = await open("CALM", PHONE);
  check("nothing real to say: today's Home", (await look(x.p)).state === null);
  await x.ctx.close();
  // The same company's own page, for a member whose Home has the plan: its next note, and a follow-up.
  const y = await open("MADE", COMPUTER);
  const plan = await y.p.evaluate(() => fetch("/api/table?home=1").then((r) => r.json()).then((d) => d.reply ?? d.day?.reply));
  const page = async (id: string, body: string) => {
    await y.p.goto(`${BASE}/?c=${id}`, { waitUntil: "domcontentloaded" });
    const go = y.p.locator("[data-co-go]").first();
    await go.waitFor({ timeout: 25_000 });
    // A company is a target before its card has the note.
    if ((await go.getAttribute("data-co-go")) === "add") (await go.click(), await y.p.waitForSelector("[data-co-go=way]", { timeout: 15_000 }));
    await go.click();
    await y.p.waitForSelector(body, { timeout: 20_000 });
    const n = (await sheet(y.p))!;
    return [n.plan === null && !n.noteFirst && n.note.length > 40 && !/Note \d of \d|Not this one/.test(n.text), [n.title, n.plan, n.noteFirst, n.text.slice(0, 300)]] as const;
  };
  const note = await page(plan.picks[0].co.id, "#mn-body, .wp-ask textarea");
  fault(11, "the same note opened from the company's own page has nothing of the plan's, and who it goes to comes first", ...note);
  const follow = await page(plan.sent.find((r: any) => r.act === "follow").co.id, "#fu-body");
  fault(11, "so does a follow-up", ...follow);
  await y.ctx.close();
}

const t0 = Date.now();
try {
  let up = false;
  for (let i = 0; i < 80 && !up; i++) (await new Promise((r) => setTimeout(r, 500)), (up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)));
  if (!up) check(`the server started on ${PORT}`, false, log.slice(-900));
  else {
    const req = createRequire(import.meta.url);
    const { chromium } = ((): any => {
      try {
        return req("playwright");
      } catch {
        return req(path.join(spawnSync("npm", ["root", "-g"], { encoding: "utf8" }).stdout.trim(), "playwright"));
      }
    })();
    b = await chromium.launch();
    const part = (k: string) => !ONLY.length || ONLY.includes(k);
    if (part("look")) await sideBySide(looks);
    console.log(`  looked at in ${Math.round((Date.now() - t0) / 1000)} s`);
    // Members the taps change were looked at first. "note" changes the picks' member last, so swap goes before it; so does "late".
    const run = Object.entries({ ...taps, longName, longPrice: async () => (await longPrice(), await lateAnswer()), elsewhere: async () => (await introduced(), await elsewhere()), note: async () => (await offline(), await swap(), await taps.note()), late: async () => (await gmail(), await taps.late()) });
    await sideBySide(run.filter(([k]) => part("tap") || ONLY.includes(k)).map(([, f]) => f));
    // It adds a week to that member's trial, so it comes after everything else.
    if (part("tap") || ONLY.includes("lastNote")) await sideBySide([lastNote]);
    check("no page broke", !errors.length, errors);
    check("no line of the server's log says a cold pass or an error", !/COLD PASS|Unhandled|TypeError/.test(log), log.split("\n").filter((l) => /COLD PASS|Unhandled|TypeError/.test(l)).slice(0, 5));
    if (!ONLY.length) check("every fault a page can show has its own checks", ON_PAGE.every((n) => covered.has(n)), ON_PAGE.filter((n) => !covered.has(n)).map((n) => `${n}: ${FAULTS[n]}`));
    await b.close();
  }
} finally {
  srv.kill("SIGTERM");
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed, ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(failed ? 1 : 0);
