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
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
      rows: all("[data-plan-sent], [data-plan-talk]").map((x) => ({ who: say(x.querySelector<HTMLElement>("b")!), when: say(x.querySelector<HTMLElement>("small")!), acts: [...x.querySelectorAll<HTMLElement>("button")].map(say) })),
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
    const to = [...d.querySelectorAll<HTMLElement>(".mn-field, .rp-to")].find((x) => /^To\b/.test(x.innerText.trim()));
    const t = to?.getBoundingClientRect();
    const says = [...document.querySelectorAll<HTMLElement>("[role=status], .toast")].filter((x) => x.innerText.trim() && x.offsetParent && !d.contains(x)).map((x) => x.getBoundingClientRect());
    return {
      text: d.innerText.replace(/\s+/g, " ").trim(), title: d.querySelector(".tp-sheet-title")?.textContent?.trim() ?? "", plan: top?.innerText.replace(/\s+/g, " ").trim() ?? null,
      note: note?.value ?? "", shows: r ? Math.max(0, Math.min(end, r.bottom) - Math.max(0, r.top)) : 0, height: r?.height ?? 0, top: r?.top ?? 0,
      noteFirst: !!r && !!t && r.top < t.top, others: d.querySelectorAll("[data-other-ways]").length, to: to?.innerText.replace(/\s+/g, " ").trim() ?? null,
      covered: !!t && says.some((m) => m.top < t.bottom && m.bottom > t.top && m.left < t.right && m.right > t.left),
      fonts: [...new Set([...d.querySelectorAll<HTMLElement>("[data-plan-note] *, [data-plan-skip], [data-plan-marksent]")].map((x) => getComputedStyle(x).fontFamily.split(",")[0]))], own: getComputedStyle(d).fontFamily.split(",")[0],
      lime: [...d.querySelectorAll<HTMLElement>("a, button")].filter((x) => x.offsetParent && getComputedStyle(x).backgroundColor === LIME).map((x) => x.innerText.trim()),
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
  ["LONG", "5-sent-and-waiting", "waiting", "3 notes sent. Follow up with two people.", /Marisol Vega Halcyon Freight · sent 6 days ago Follow up They replied June Park Alder Systems · sent 5 days ago Follow up They replied Omar Haddad Quarry Analytics · sent yesterday They replied/],
  ["CAL", "6-did-they-reply", "ask", "Did Omar reply?", /You wrote to Omar at Quarry Analytics .*Yes, Omar replied Not yet Omar said no/],
  ["TALK", "7-they-want-to-talk", "ask", "Does Omar want to talk?", /Omar at Quarry Analytics replied today\..*Yes, Omar does Not now Omar said no/],
  ["SEEN", "8-someone-else-wrote", "ask", "Someone at Quarry Analytics wrote back.", /Do they want to talk\?.*Yes, they do Not now They said no That wasn't a reply/],
  ["MADE", "9-introduced", "waiting", "3 notes sent. Dana introduced you.", /Halcyon Freight · introduced you today See note/],
  ["AWAY", "10-win", "won", "Omar replied. That's your first one.", /Four notes, six days\..*Reply to Omar Call booked already Open Quarry Analytics/],
  ["DAY1", "11-last-days", "ending", "You have three conversations going.", /companies you opened close again on \w+\..*Keep .*a month See what stays on Free/],
  ["WIN", "12-last-days-client-won", "ending", "You won Quarry Analytics.", /companies you opened close again on \w+\..*Keep .*a month See what stays on Free/],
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
    check(`${w}: Merlin offers to spot replies, in one line and one tap`, (await card.innerText()).replace(/\s+/g, " ").trim() === "Let Merlin spot replies Reads who wrote and when. Never the words. Connect" && v.state === "ask" && v.lime.length === 1 && !v.cut.length && !v.over.length && !v.small.length && !v.low.length && v.edges.length === 1, [await card.innerText(), v.cut, v.over, v.small, v.low, v.edges]);
    await card.evaluate((e: HTMLElement) => e.scrollIntoView({ block: "center" }));
    await shot(x.p, "6b-let-merlin-spot-replies");
    await card.locator("button").click();
    const google = x.p.locator(".st-ccard.open[data-conn=google]");
    await google.waitFor({ timeout: 15_000 });
    check(`${w}: Connect lands on Google's own card, open`, await google.evaluate((c: HTMLElement) => ((r) => r.top < innerHeight && r.bottom > 0)(c.getBoundingClientRect())), x.p.url());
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
    if (v.rows.length) fault(20, `${at}: every row says who, and which company`, v.rows.every((r: any) => / · |^(Sent|Asked|Replied|Followed)/.test(r.when)), v.rows);
    fault(18, `${at}: one guide at a time`, !v.others.length, v.others);
    const who = v.rows.map((r: any) => r.who);
    fault(12, `${at}: nobody is there twice`, new Set(who).size === who.length && (state !== "ask" || !who.some((n: string) => head.includes(` ${n.split(" ")[0]} `))), [head, who]);
    if (state === "ending") {
      fault(12, `${at}: a button for each person`, v.rows.length > 0 && v.rows.every((r: any) => r.acts.length >= 1), v.rows);
      check(`${at}: the only word on the trial's end`, !v.trial.includes("trial") && !v.trial.includes("trial-started"), v.trial);
    }
    if (state === "ending") fault(3, `${at}: whoever still waits is under it, with They replied`, /Waiting for a reply Eli Novak Tidewater Apps · sent yesterday They replied/.test(v.text), v.text);
    if (k === "WIN") fault(13, `${at}: the win leads, and what closes is said`, v.head.startsWith("You won") && /close again on/.test(v.text), v.text);
    if (k === "PAID") fault(17, `${at}: the plan goes on, without the pay card`, !/a month|Trial ends|Keep /.test(v.text), v.text);
    if (k === "LONG") fault(3, `${at}: "They replied" on everyone waiting`, v.rows.length === 3 && v.rows.every((r: any) => r.acts.includes("They replied")), v.rows);
    if (k === "TRIAL") fault(18, `${at}: at three locked companies the card says once what Merlin knows, and each row when it was posted`, v.picks.length === 3 && v.picks.every((r: any) => /^Posted /.test(r.sub ?? "")) && v.text.split("Merlin knows who to write to").length === 2, v.picks);
    if (k === "SEEN") fault(8, `${at}: nobody is named who didn't write`, !/Omar (replied|does|said)|Does Omar|Reply to Omar/.test(v.text), v.text);
    if (k === "AWAY") fault(9, `${at}: the lime button answers the reply`, v.lime[0] === "Reply to Omar" && v.asks.join("|") === "Reply to Omar|Call booked already|Open Quarry Analytics", [v.lime, v.asks]);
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
    fault(3, "Yes: the introduction asked for waits, with They replied", out.state === "start" && out.rows.length === 1 && out.rows[0].acts.join() === "They replied" && out.head.startsWith("1 note sent."), [out.head, out.rows]);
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
      fault(5, `${w}: the free email is the sheet's one lime button`, n.lime.join() === "Unlock email · free", n.lime);
      fault(20, `${w}: no message covers who it goes to`, !n.covered, n.to);
      if (w === PHONE) fault(11, "and the note still shows first on a phone", n.shows >= 200 && n.noteFirst, [n.shows, n.top]);
      await shot(x.p, w === PHONE ? "3b-free-email" : "3b-free-email", false);
      await x.p.locator('[data-contact-unlock="email"][data-free]').first().click();
      const got = await x.p.waitForFunction(() => /@madeup\.example/.test(document.querySelector("[role=dialog], .m-sheet")?.textContent ?? "") || [...document.querySelectorAll("input")].some((i) => /@madeup\.example/.test(i.value)), null, { timeout: 15_000 }).then(() => true, () => false);
      const now = saved().ledger.filter((l: any) => l.memberId === ID.TRIAL);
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
    await x.ctx.close();
  },
  /** A no closes that deal, and the plan goes on. */
  async no() {
    const x = await open("TALK", PHONE);
    await x.p.click("[data-plan-notyet]");
    const v = await until(x.p, (q) => q.state === "waiting");
    fault(1, "Not now: nothing is celebrated, that deal is closed and the plan goes on", v.state === "waiting" && !v.rows.some((r: any) => /Omar/.test(r.who)) && v.rows.length === 2 && !/first one|First reply/.test(v.text), [v.state, v.head, v.rows]);
    await shot(x.p, "7b-not-now");
    await undo(x.p);
    fault(7, "Undo: Omar's question is back", (await until(x.p, (q) => q.head === "Does Omar want to talk?")).head === "Does Omar want to talk?");
    await x.p.click("[data-plan-yes]");
    const won = await until(x.p, (q) => q.state === "won" && q.lime.length > 0);
    fault(1, "a yes is the one thing celebrated", won.state === "won" && won.head === "Omar replied. That's your first one." && won.lime.join() === "Reply to Omar", [won.state, won.head, won.lime]);
    await x.ctx.close();
    const y = await open("TALK", COMPUTER);
    await shot(y.p, "10b-they-said-yes");
    await y.p.click("[data-plan-reply]");
    await y.p.waitForSelector("#fu-body", { timeout: 20_000 });
    const n = (await sheet(y.p))!;
    fault(9, "Reply to Omar opens that reply, the note first", n.title === "Reply to Omar" && n.noteFirst && n.note.length > 40, [n.title, n.noteFirst, n.note.slice(0, 200)]);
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
      fault(11, `${w}: with nobody's email on file, the way to find them is the one lime button`, n.lime.length === 1 && /^Find Marisol on LinkedIn/.test(n.lime[0]), n.lime);
      await shot(x.p, "5b-follow-up", false);
      await x.p.click("[data-other-ways]");
      await x.p.click("[data-they-replied]");
      const v = await until(x.p, (q) => q.state === "ask");
      fault(3, `${w}: "They replied" is behind Other ways on a follow-up, and asks if they want to talk`, v.head === "Does Marisol want to talk?", [v.state, v.head]);
      await undo(x.p);
      const back = await until(x.p, (q) => q.state === "waiting");
      fault(7, `${w}: Undo: Marisol waits again`, back.head === "3 notes sent. Follow up with two people." && back.rows.length === 3, [back.head, back.rows]);
      await x.ctx.close();
    }
  },
  /** Someone else there wrote. */
  async other() {
    const x = await open("SEEN", PHONE);
    await x.p.click("[data-plan-fix]");
    const v = await until(x.p, (q) => q.state !== "ask");
    fault(8, "That wasn't a reply: the note waits again", v.head === "2 notes sent. One more to go." && v.rows.some((r: any) => r.who === "Omar Haddad" && r.acts.join() === "They replied"), [v.head, v.rows]);
    await undo(x.p);
    fault(8, "Undo: the question is back", (await until(x.p, (q) => q.state === "ask")).head === "Someone at Quarry Analytics wrote back.");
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
      return { text: d?.innerText.replace(/\s+/g, " ").slice(0, 700) ?? "", top: table?.getBoundingClientRect().top ?? 9999, open: !!table && table.getBoundingClientRect().height > 100, wide: d ? d.scrollWidth - d.clientWidth : 1 };
    });
    fault(13, "See what stays on Free opens that list, at the top: what stays, then what needs Pro", free.open && free.top < 844 * 0.5 && free.wide <= 0 && /Saved lists.*What needs Pro.*Rate benchmarks/.test(free.text) && !/Compare every feature|Coming soon/.test(free.text), free);
    await shot(x.p, "14-end-of-trial", false);
    const c = await open("DAY1", COMPUTER);
    await c.p.click("[data-plan-free]");
    await c.p.waitForSelector("text=What stays on Free", { timeout: 15_000 });
    await shot(c.p, "14-end-of-trial", false);
    for (const [w, p] of [[PHONE, x.p], [COMPUTER, c.p]] as const) {
      const at = await p.evaluate(() => {
        const table = document.querySelector<HTMLElement>("[data-free-list]")!;
        const title = table.closest("[role=dialog]")!.querySelector<HTMLElement>(".tp-sheet-title")!;
        return [title, ...table.querySelectorAll<HTMLElement>("th")].map((y) => Math.round(y.getBoundingClientRect().left + parseFloat(getComputedStyle(y).paddingLeft)));
      });
      fault(20, `${w}: the Free list starts at its title's edge`, new Set(at).size === 1 && at.length > 8, at);
    }
    await x.ctx.close();
    await c.ctx.close();
  },
};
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
  const long = "Northumberland and Westchester Industrial Refrigeration Holdings International";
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
    const run = Object.entries({ ...taps, longName, elsewhere, note: async () => (await swap(), await taps.note()), late: async () => (await gmail(), await taps.late()) });
    await sideBySide(run.filter(([k]) => part("tap") || ONLY.includes(k)).map(([, f]) => f));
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
