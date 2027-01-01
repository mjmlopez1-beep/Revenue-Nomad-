/**
 * Pop-ups sit in the middle of the screen (owner, Dec 31, 2026: "Make sure any pop ups are centered on screen"). On the built app,
 * with made-up members and companies, in a real browser.
 *
 *   npx next build && npx tsx scripts/test-popups.mts      (POPUPS_PORT, 4811; SHOT=<folder> keeps a picture of each; ONLY=<words>)
 *
 * The rule: a window that opens over the page and dims it is in the middle of the whole screen, across and up and down (2 px allowed),
 * at any size, with the side menu open or folded, and after its own content grows or shrinks. Taller than the screen: 16 px above and
 * below, and it scrolls inside. Nothing of the page is drawn over it. On a phone the sheets from the bottom stay as they are.
 *
 *  1. The code: every dialog in app/ is on the list below, by kind. A new one fails here until it is added.
 *  2. The windows themselves: each is opened the way a person opens it (Pro, Free, a buyer's proposal and signing pages,
 *     set-up; the owner's admin has none of its own), and measured at 1440 by 900, 2000 by 1125 and 1440 by 600, with 2400 px more in it, and back.
 *  3. The ones a made-up member can't open: their own classes on the built style sheets, measured the same way.
 *  Not pop-ups, and not measured: menus, suggestion lists, tips, toasts, the bell's list. The side panels stay on the side, each
 *  named below (SIDE_ON_PURPOSE): a new window is in the middle, or it is named there.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { findPlaywright } from "./perf-pages.mts";
import { GROW, LOOK, ROLLS, SHRINK, SIZES, look, still, wrong, type Seen } from "./popups.mts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ROOT = path.resolve(import.meta.dirname, "..");
let ok = 0;
let bad = 0;
const check = (what: string, pass: boolean, got?: unknown) => {
  if (pass) ok++;
  else bad++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${what}${pass || got === undefined ? "" : `\n      got ${JSON.stringify(got)?.slice(0, 500)}`}`);
};

/* ---------- 1. the code ---------- */
/** Every dialog in app/, by file and a word on its line. pop: centered. side: a side panel. menu: placed at its button, or in the page. phone: a phone's sheet. full: the whole screen. */
type Kind = "pop" | "side" | "menu" | "phone" | "full";
const CODE: [string, string, Kind][] = [
  ["app/c/TalkForm.tsx", "ppt", "pop"],
  ["app/landing/SignIn.tsx", "lp-dialog", "pop"],
  ["app/onboard/FirstUnlock.tsx", "un-pop", "pop"],
  ["app/post/Activity.tsx", "ac-bell-panel", "menu"],
  ["app/post/AddModal.tsx", 'role="alertdialog"', "pop"],
  ["app/post/AddModal.tsx", "am2-modal", "pop"],
  ["app/post/Billing.tsx", "bl-tierask", "menu"],
  ["app/post/Drawer.tsx", 'role="dialog"', "side"],
  ["app/post/Fractionals.tsx", "fr-drawer", "side"],
  ["app/post/Messages.tsx", "phone ?", "phone"],
  ["app/post/PersonBubble.tsx", "Anchored", "menu"],
  ["app/post/TradingPost.tsx", "tp-side-overlay", "side"],
  ["app/post/ui3/companies/Page.tsx", "cg3-pop", "menu"],
  ["app/post/contracts/SendSheet.tsx", "c2-scrim", "pop"],
  ["app/post/evidence/CaseTile.tsx", "ev-confirm", "menu"],
  ["app/post/fractionals/FractionalsPage.tsx", "fy-sheet", "phone"],
  ["app/post/hiring/HiringNow.tsx", "hn2-abox", "pop"],
  ["app/post/hiring/HiringNow.tsx", "hn2-sheet", "pop"],
  ["app/post/hiring/HiringNow.tsx", "hn2-drawer", "pop"],
  ["app/post/keepsakes/Overlay.tsx", "ks-pop", "pop"],
  ["app/post/messages/Details.tsx", "ms2-dt-over", "side"],
  ["app/post/messages/List.tsx", "ms2-qs", "pop"],
  ["app/post/messages/Messages2.tsx", "m2-sheet", "phone"],
  ["app/post/messages/Messages2.tsx", "ms2-layer", "phone"],
  ["app/post/messages/m2/List2.tsx", "m2-qs", "pop"],
  ["app/post/messages/m2/Replies.tsx", "m2-re", "phone"],
  ["app/post/messages/m2/Say.tsx", "This message", "phone"],
  ["app/post/messages/m2/Share.tsx", "m2-pop", "menu"],
  ["app/post/network/GoogleAsk.tsx", "ga-sheet", "pop"],
  ["app/post/onDemand.tsx", "dialog ?", "pop"],
  ["app/post/pods/PodMore.tsx", "pd-modal", "pop"],
  ["app/post/pods/PodNav.tsx", "pr-sheet", "phone"],
  ["app/post/pods/PodsPage.tsx", "pd-ask", "menu"],
  ["app/post/proposals3/accept/AcceptBlock.tsx", "ab-pop", "menu"],
  ["app/post/proposals3/builder/Builder.tsx", "pb-renew", "menu"],
  ["app/post/proposals3/editor/Canvas.tsx", "pe-pop", "menu"],
  ["app/post/proposals3/editor/Editor.tsx", "pe-topmenu", "menu"],
  ["app/post/proposals3/editor/Editor.tsx", "pe-present", "full"],
  ["app/post/proposals3/editor/Editor.tsx", "pe-tpl-h", "pop"],
  ["app/post/proposals3/editor/Editor.tsx", "pe-sure-h", "pop"],
  ["app/post/proposals3/list/List.tsx", "pl3-start-h", "pop"],
  ["app/post/proposals3/list/List.tsx", "pl3-sure-h", "pop"],
  ["app/post/proposals3/quote/QuoteBlock.tsx", "q-pop", "menu"],
  ["app/post/proposals3/quote/QuoteBlock.tsx", "q-menu", "menu"],
  ["app/post/proposals3/share/Share.tsx", "ps-live-h", "pop"],
  ["app/post/proposals3/share/Share.tsx", "ps-panel", "side"],
  ["app/post/shell/Bell.tsx", "ws-bellpop", "menu"],
  ["app/post/ui.tsx", 'role="dialog"', "pop"],
  ["app/post/ui3/GrowMap.tsx", "gm-fr-h", "pop"],
  ["app/post/ui3/GrowMap.tsx", "gm-nudge-h", "pop"],
  ["app/post/ui3/ImportPicker.tsx", "u3-imp", "pop"],
  ["app/post/ui3/InviteKnown.tsx", "gw-sheet", "pop"],
  ["app/post/ui3/Market.tsx", "mkt-sheet", "pop"],
  ["app/post/ui3/Network.tsx", "relpop", "menu"],
  ["app/post/ui3/PersonCard.tsx", 'className="pc u3"', "side"],
  ["app/post/ui3/RelMap.tsx", "rm-reach", "pop"],
  ["app/post/ui3/Shell.tsx", "u3-more", "phone"],
  ["app/post/ui3/Warm.tsx", "wp-ask", "pop"],
  ["app/post/ui3/look2/Look2.tsx", "l2-sheet", "pop"],
  ["app/post/ui3/look2/SiteSteps.tsx", "l2-ask-h", "pop"],
  ["app/post/ui3/warm2/Notes.tsx", "w2-sheet", "pop"],
  ["app/post/ui3/work/community/new/pieces3.tsx", "cx3-panel", "side"],
  ["app/post/ui3/work/community/pieces.tsx", "cm3-side", "side"],
  ["app/post/ui3/work/evidence/cases/Bank.tsx", "cst-acts", "menu"],
  ["app/post/ui3/work/evidence/cases/Flow.tsx", "cst-qq", "full"],
  ["app/post/ui3/work/evidence/cases/Same.tsx", "cst-same-h", "pop"],
  ["app/post/ui3/work/evidence/proof/Leads.tsx", "cst-acts", "menu"],
  ["app/post/ui3/work/evidence/proof/Proof.tsx", "cst-acts", "menu"],
  ["app/post/ui3/work/evidence/proof/Site.tsx", "prf-list", "menu"],
  ["app/post/ui3/work/money/parts.tsx", "mo-sheet", "pop"],
  ["app/post/ui3/work/parts.tsx", "m-sheet", "pop"],
  ["app/post/ui3/work/parts.tsx", "w-drawer", "side"],
  ["app/post/ui3/work/pipeline/PipelinePage.tsx", "pl3-side", "side"],
  ["app/post/ui3/work/pipeline/new/Pipe2.tsx", "pl3-side", "side"],
  ["app/post/ui3/work/pipeline/new/kit.tsx", "pn-side", "side"],
  ["app/post/ui3/work/pipeline/new/kit.tsx", "pn-bottom", "pop"],
  ["app/sign/Client3.tsx", "c3-sheet", "pop"],
  ["app/sign/DocSign2.tsx", "s2-sheet", "pop"],
];
/**
 * The side panels, each on the side on purpose (owner, Dec 31, 2026: "The pop ups that are purposely on the side stay on the side").
 * A new window is in the middle of the screen, or it is named here: the word on its dialog's line and what it is.
 */
const SIDE_ON_PURPOSE: Record<string, string> = {
  "pn-side": "a deal, from Home or Pipeline",
  "pl3-side": "Add a deal, and a deal in the older look",
  "cx3-panel": "Fractionals: All filters, and a pod's panels",
  "cm3-side": "Fractionals: a person's card, and Your card",
  'className="pc u3"': "a person's small card, beside its button",
  "ps-panel": "a proposal: Share",
  "w-drawer": "Evidence Bank: a case, its page, sharing it, a buyer, asking for a quote",
  "ms2-dt-over": "older Messages: who you are writing to, in a narrow window",
  "tp-side-overlay": "the full table's filters, in a narrow window",
  "fr-drawer": "the older Fractionals: a person",
  'role="dialog"': "the older company record",
};
/** The panels above are shared parts: who uses each, and how many times. A new use is a new side panel, so it is named here first. */
const SIDE_PARTS: [part: string, from: string, used: Record<string, number>][] = [
  ["SidePage", "app/post/ui3/work/pipeline/new/kit", { "app/post/ui3/work/pipeline/new/Pipe2.tsx": 1 }],
  ["Panel", "app/post/ui3/work/community/new/pieces3", { "app/post/ui3/work/community/new/Filters3.tsx": 1, "app/post/ui3/work/community/new/PodBoard3.tsx": 3 }],
  ["Side", "app/post/ui3/work/community/pieces", { "app/post/ui3/work/community/FractionalsView.tsx": 2 }],
  ["PopCard", "app/post/ui3/PersonCard", { "app/post/ui3/CompanyPeople.tsx": 1 }],
  ["Drawer", "app/post/ui3/work/parts", { "app/post/ui3/work/evidence/CheckCards.tsx": 1, "app/post/ui3/work/evidence/EvidencePage.tsx": 1, "app/post/ui3/work/evidence/share/ShareSheet.tsx": 2, "app/post/ui3/work/evidence/share/BuyerSheet.tsx": 3, "app/post/ui3/work/evidence/wins/CasePageSheet.tsx": 1 }],
];
console.log("1. Every dialog in the code is on the list");
{
  const files = (dir: string): string[] => readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : /\.tsx$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  const used = new Set<number>();
  const strange: string[] = [];
  for (const f of files("app"))
    for (const [n, line] of readFileSync(path.join(ROOT, f), "utf8").split("\n").entries()) {
      if (!/\brole="(alert)?dialog"|<dialog\b|\brole: "(alert)?dialog"|role=\{[^}]*"dialog"/.test(line) || /closest|querySelector|\[role=/.test(line)) continue;
      const at = CODE.findIndex(([file, word]) => file === f && line.includes(word));
      if (at < 0) strange.push(`${f}:${n + 1} ${line.trim().slice(0, 110)}`);
      else used.add(at);
    }
  check("each one is known: a pop-up, a side panel, a menu, a phone's sheet or a whole screen", !strange.length, strange);
  const gone = CODE.filter((_, k) => !used.has(k)).map(([f, w]) => `${f} ${w}`);
  check("and nothing on the list is gone from the code", !gone.length, gone);
  const unnamed = CODE.filter(([, w, kind]) => kind === "side" && !SIDE_ON_PURPOSE[w]).map(([f, w]) => `${f} ${w}`);
  check("each side panel is on the side on purpose, and named", !unnamed.length, unnamed);
  const uses: string[] = [];
  for (const f of files("app")) {
    const text = readFileSync(path.join(ROOT, f), "utf8");
    for (const [part, from, used] of SIDE_PARTS) {
      const brought = [...text.matchAll(/import\s+\{([^}]*)\}\s+from\s+"([^"]+)"/g)].some(([, names, at]) => new RegExp(`\\b${part}\\b`).test(names) && (at.startsWith("@/") ? at.slice(2) : path.join(path.dirname(f), at)) === from);
      const n = brought ? (text.match(new RegExp(`<${part}\\b`, "g")) ?? []).length : 0;
      if (n !== (used[f] ?? 0)) uses.push(`${f}: ${n} of ${part}, ${used[f] ?? 0} on the list`);
    }
  }
  check("and nothing else opens at the side: every use of a side panel's part is on the list", !uses.length, uses);
}

const pw = findPlaywright();
if (!pw || !existsSync(path.join(ROOT, ".next/BUILD_ID"))) {
  console.log(`SKIP test-popups: ${pw ? "no build here (npx next build)" : "no browser here"}`);
  process.exit(bad ? 1 : 0);
}

/* ---------- 2. the windows themselves ---------- */
const { rig } = await import("./readyRig.mts");
const { TOK, ID } = await import("./homeLoopWorld.mts");
const PORT = Number(process.env.POPUPS_PORT ?? 4811);
const SHOT = process.env.SHOT;
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY, "i") : null;
if (SHOT) mkdirSync(SHOT, { recursive: true });

/** A press: [classes of the button, or "" for any, the start of its words with every number as #]. */
type Press = [string, string];
interface Way { name: string; who: keyof typeof TOK; at: string; press: Press[]; side?: true; }
const PRESS = (cls: string, words: string, inside: boolean) => `(() => {
  const shown = (e) => { const s = getComputedStyle(e); return e.getClientRects().length > 0 && s.visibility !== "hidden" && !e.disabled; };
  const tops = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].filter(shown);
  const say = (e) => (e.getAttribute("aria-label") || e.innerText || e.title || "").trim().replace(/\\s+/g, " ").replace(/[0-9]+/g, "#");
  const find = (root) => [...root.querySelectorAll("button, [role=button], [role=menuitem], summary, [aria-haspopup]")].find((e) => shown(e) && ${cls ? `e.matches(${JSON.stringify(cls)})` : "true"} && say(e).startsWith(${JSON.stringify(words)}));
  const e = (${inside} && tops.length ? tops.reverse().map(find).find(Boolean) : null) || find(document);
  if (!e) return false;
  document.querySelectorAll("[data-pop-press]").forEach((x) => x.removeAttribute("data-pop-press"));
  e.setAttribute("data-pop-press", "1");
  return true;
})()`;
async function press(p: any, [cls, words]: Press, inside: boolean): Promise<void> {
  const at = PRESS(cls ? "." + cls.replace(/^\./, "") : "", words, inside);
  for (const end = Date.now() + 8000; ; await p.waitForTimeout(150)) {
    if (await p.evaluate(at)) break;
    if (Date.now() > end) throw new Error(`no button "${words}"`);
  }
  await p.locator("[data-pop-press]").first().click({ timeout: 5000 });
  await p.waitForTimeout(250);
}
type Found = Seen & { mark: string };
/** The window on top: dimmed, unless a side panel or a menu is what was asked for. */
const top = async (p: any, was: Set<string>, clear = false): Promise<Found | null> => {
  for (const end = Date.now() + 8000; Date.now() < end; await p.waitForTimeout(150)) {
    const s = ((await look(p)) as any[]).filter((x) => (x.dim || clear) && !was.has(x.mark)).at(-1);
    if (s) return s;
  }
  return null;
};
const marks = async (p: any) => new Set<string>(((await p.evaluate(LOOK)) as any[]).map((x) => x.mark));
const of = async (p: any, mark: string): Promise<Found | null> => ((await look(p)) as any[]).find((x) => x.mark === mark) ?? null;
/** One window at every size, grown and shrunk. Says what is wrong with it, or nothing. */
async function measure(p: any, s: Found): Promise<string[]> {
  const why: string[] = [];
  for (const [w, h] of SIZES) {
    await p.setViewportSize({ width: w, height: h });
    const at = await of(p, s.mark);
    const no = at ? wrong(at) : "it closed";
    if (no) why.push(`${w}x${h}: ${no}`);
  }
  if ((await p.evaluate(GROW(s.mark))) === null) return [...why, "nothing to grow"];
  const tall = await of(p, s.mark);
  const no = tall ? wrong(tall) : "it closed";
  if (no) why.push(`1440x600 with more in it: ${no}`);
  if (!(await p.evaluate(ROLLS))) why.push("1440x600 with more in it: its end can't be scrolled to");
  await p.evaluate(SHRINK);
  const back = await of(p, s.mark);
  const off = back ? wrong(back) : "it closed";
  if (off) why.push(`1440x600 after it shrank: ${off}`);
  await p.setViewportSize({ width: SIZES[0][0], height: SIZES[0][1] });
  return why;
}

const PRO_FLAGS = "RN_HOME4 RN_PIPE2 RN_MONEY RN_BI RN_PIPE_START RN_MSG2 RN_WARM2 RN_SETUP3 RN_FIRSTDAY RN_SESSION RN_COMM3 RN_ADMIN3 RN_CASES RN_CASE_PAGES RN_CRYSTAL_MENU RN_VISITORS RN_LOOK2 RN_LOOK_CONNECT RN_LOOK_SITE RN_KEEPSAKES RN_PULSE RN_MONEY_BUILD";
const mails: { to: string; text: string; html: string }[] = [];
const post = createServer((q, a) => {
  let t = "";
  q.on("data", (x) => (t += x));
  q.on("end", () => {
    const m = JSON.parse(t || "{}");
    mails.push({ to: String(m.to), text: String(m.text ?? ""), html: String(m.html ?? "") });
    a.setHeader("content-type", "application/json");
    a.end('{"id":"made-up"}');
  });
});
await new Promise<void>((r) => post.listen(0, "127.0.0.1", r));
const MAIL = `http://127.0.0.1:${(post.address() as any).port}/mail`;
const BASE_ENV: Record<string, string> = {
  RN_BILLING: "1", STRIPE_PRICE_CLOSE_MONTH: "p_cm", STRIPE_PRICE_CLOSE_YEAR: "p_cy", STRIPE_PRICE_TOPUP: "p_t", STRIPE_PRICE_AIPACK: "p_a", RN_ADMIN_EMAILS: "loop-cal@example.com",
  RN_WORKFLOWS: "1", RN_WORKFLOWS_V2: "on", RN_PROPOSALS: "on", RN_PROPOSALS2: "1", RN_PROPOSALS3: "on", RN_CONTRACTS2: "1", RN_CONTRACTS_OPEN: "on", RN_CLAY: "1", RN_POD_REACH: "1", RN_SEND: "1",
  GOOGLE_CLIENT_ID: "made-up", GOOGLE_CLIENT_SECRET: "made-up", RESEND_API_KEY: "re_made_up", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_EMAIL_API_URL: MAIL,
};
const READS = /"op":"(list|get|signature_get|kit|templates|preview|read|open|load|state|view|library|deals)"|\/api\/(ask|find|search|paths|logo)\b/;
interface Row { name: string; how: "opened" | "its style"; why: string[]; side?: boolean }
const rows: Row[] = [];
const wanted = (n: string) => !ONLY || ONLY.test(n);
const file = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
async function told(name: string, p: any, s: Found | null, how: Row["how"], side?: true): Promise<void> {
  if (!s && SHOT) await p.screenshot({ path: path.join(SHOT, `${file(name)}-not-open.png`) }).catch(() => {});
  if (!s) return void (rows.push({ name, how, why: ["it did not open"], side }), check(`${name}: it opens`, false));
  if (SHOT) await p.screenshot({ path: path.join(SHOT, `${file(name)}.png`) });
  if (side) return void rows.push({ name, how, why: [`${s.cls}, ${s.dim ? "the page behind is dimmed" : "the page behind is not dimmed"}`], side });
  const why = await measure(p, s);
  rows.push({ name, how, why });
  check(`${name}: in the middle at every size, tall or short`, !why.length, why);
}

type App = Awaited<ReturnType<typeof rig>>;
/** A page of a member's where nothing they press is saved, so one window never changes the next. */
async function pageOf(r: App, who: keyof typeof TOK | null, at: string, { saves = false } = {}): Promise<any> {
  const p: any = await r.open(who ? TOK[who] : "nobody", "/api/health");
  p.setDefaultTimeout(12_000);
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.context().route("**/*", (route: any) => {
    const q = route.request();
    if (!q.url().startsWith(r.BASE)) return /^(data|blob):/.test(q.url()) ? route.continue() : route.abort();
    if (saves || q.method() === "GET" || q.method() === "HEAD" || READS.test(`${q.url()} ${q.postData() || ""}`)) return route.continue();
    return route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"Nothing is saved here."}' });
  });
  await go(p, r, at);
  return p;
}
async function go(p: any, r: App, at: string): Promise<void> {
  // A window that closed may still be taking its step back in the browser's history, which stops a page on its way.
  await p.goto(r.BASE + at, { waitUntil: "load" }).catch(async () => (await p.waitForTimeout(500), p.goto(r.BASE + at, { waitUntil: "load" })));
  await p.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
}
async function walk(r: App, ways: Way[]): Promise<void> {
  const pages = new Map<string, any>();
  for (const w of ways.filter((x) => wanted(x.name))) {
    const p = pages.get(w.who) ?? (await pageOf(r, w.who, w.at));
    try {
      if (pages.has(w.who)) {
        await p.evaluate("localStorage.clear(), sessionStorage.clear()").catch(() => {});
        await go(p, r, w.at);
      }
      pages.set(w.who, p);
      let was = await marks(p);
      for (const [n, x] of w.press.entries()) {
        was = await marks(p);
        await press(p, x, n > 0);
      }
      const s = await top(p, was, w.side);
      await told(w.name, p, s, "opened", w.side);
      if (!s || w.side) continue;
      await p.keyboard.press("Escape");
      const shut = await r.until(async () => !(await p.evaluate(`!!document.querySelector('[data-pop="${s.mark}"]')`)), 3000);
      check(`${w.name}: Escape closes it`, shut);
    } catch (e) {
      if (SHOT) await p.screenshot({ path: path.join(SHOT, `${file(w.name)}-not-open.png`) }).catch(() => {});
      rows.push({ name: w.name, how: "opened", why: [String(e).split("\n")[0].slice(0, 160)] });
      check(`${w.name}: it opens`, false, String(e).split("\n")[0].slice(0, 200));
    }
  }
  for (const p of pages.values()) await p.context().close();
}

const PRO: Way[] = [
  { name: "Questions and feedback", who: "LONG", at: "/", press: [["m-user", "Your account"], ["tp-menu-item", "Questions and feedback"]] },
  { name: "Add what you know", who: "LONG", at: "/", press: [["ws-add", "Earn credits"]] },
  { name: "A follow-up note", who: "LONG", at: "/", press: [["h4-go", "Reply to"]] },
  { name: "More for today", who: "LONG", at: "/", press: [["h4-more", "See #"]] },
  { name: "Side panel: a deal from Home", who: "LONG", at: "/", press: [["h4-more", "See #"], ["dl-f-t", "Marisol"]], side: true },
  { name: "A deal's role", who: "LONG", at: "/", press: [["h4-more", "See #"], ["dl-f-t", "Marisol"], ["pn-seat", "+ Add your role"]] },
  { name: "A deal's stage", who: "LONG", at: "/", press: [["h4-more", "See #"], ["dl-f-t", "Marisol"], ["pn-stage", "Sent."]] },
  { name: "Edit ideal client", who: "LONG", at: "/?p=radar", press: [["m-chip", "Edit ideal client"]] },
  { name: "Find a work email", who: "LONG", at: "/?p=radar", press: [["pc-btn", "Ivo Brandmade"], ["cy-btn", "Find Ivo's email with Clay"]] },
  { name: "Refer a company", who: "LONG", at: "/?p=radar", press: [["m-more", "More for Northwind Labs"], ["", "Refer it to a fractional"]] },
  { name: "A note from a person's card", who: "LONG", at: "/?p=radar", press: [["pc-btn", "Priya"], ["m-btn-sm", "Email Priya"]] },
  { name: "Your writing voice", who: "LONG", at: "/?p=radar", press: [["pc-btn", "Priya"], ["m-btn-sm", "Email Priya"], ["mv-link", "Edit your writing voice"]] },
  { name: "A fact on a company", who: "LONG", at: "/?p=table", press: [["m-facttap", "Industry:"]] },
  { name: "Warm Paths: connect with someone", who: "LONG", at: "/?p=warm", press: [["m-btn", "Connect"]] },
  { name: "Connect Google", who: "LONG", at: "/?p=warm", press: [["m-btn-secondary", "Connect Google"]] },
  { name: "Side panel: Add a deal", who: "LONG", at: "/?p=pipeline", press: [["bi-btn", "+ Add a deal"]], side: true },
  { name: "Messages: New message", who: "LONG", at: "/?p=messages", press: [["m2-btn", "New message"]] },
  { name: "Messages: Find", who: "LONG", at: "/?p=messages", press: [["", "Find Ctrl K"]] },
  { name: "Proposals: Blank page", who: "LONG", at: "/?p=proposals", press: [["m-btn-primary", "Create new"], ["", "Blank page"]] },
  { name: "A workflow's steps", who: "LONG", at: "/?p=workflows", press: [["m-btn-ghost", "Preview every step of"]] },
  { name: "Invite a fractional", who: "LONG", at: "/?p=fractionals", press: [["bi-btn", "Invite a fractional"]] },
  { name: "Side panel: All filters", who: "LONG", at: "/?p=fractionals", press: [["cx3-ch", "All filters"]], side: true },
  { name: "Side panel: a fractional's card", who: "LONG", at: "/?p=fractionals", press: [["cx3-name", "Dana Whitmade"]], side: true },
  { name: "Team up with a peer", who: "LONG", at: "/?p=fractionals", press: [["cx3-name", "Dana Whitmade"], ["fy-link", "Team up on a company"]] },
  { name: "Fractional seats at a company", who: "LONG", at: "/?p=fractionals", press: [["cx3-name", "Dana Whitmade"], ["fr-seat-main", "Open"]] },
  { name: "Invite the fractionals you know", who: "FREE", at: "/", press: [["h4-net", ""], ["m-btn-secondary", "Invite someone you know"]] },
  { name: "Free: your steps", who: "FREE", at: "/", press: [["h4-all", "See the steps"]] },
  { name: "Free: the plans", who: "FREE", at: "/", press: [["h4-pro", ""]] },
  { name: "Hiring now: a role", who: "LONG", at: "/?v=hiring", press: [["hn2-title", "Head of Sales"]] },
  { name: "Hiring now: Save as alert", who: "LONG", at: "/?v=hiring", press: [["hn2-alert-b", "Save as alert"]] },
  { name: "Free: Save as alert", who: "FREE", at: "/?t=people", press: [["wb-tb", "Save as alert"]] },
  { name: "Side panel: a person's card", who: "LONG", at: "/?p=radar", press: [["pc-btn", "Priya"]], side: true },
  { name: "Message a partner", who: "LONG", at: "/?p=partners", press: [["cx3-do", "Message Sofia"]] },
];

/** The older look, and the pages that only it has. */
const OLDER: Way[] = [
  { name: "Older look: a contacts file", who: "LONG", at: "/?p=warm", press: [["m-btn-secondary", "Add a contacts file"]] },
  { name: "Older look: you won a deal", who: "LONG", at: "/?p=pipeline", press: [["pl3-terms", "Add the terms of your win"]] },
  { name: "Side panel: older look, a deal from Home", who: "LONG", at: "/", press: [["dl-f-t", "Marisol"]], side: true },
];

/** Changes the made-up members for the windows that need it: one new one at the start of set-up. */
const world = (s: any) => {
  for (const part of ["profiles", "pipeline", "paths", "network"]) delete s[part]?.[ID.DAY1];
  delete s.billing.members[ID.DAY1];
};
const flagsOn = Object.fromEntries(PRO_FLAGS.split(" ").map((k) => [k, "1"]));

console.log("\n2. Each window, opened the way a person opens it");
{
  const r = await rig("popups", PORT, { env: { ...BASE_ENV, ...flagsOn }, world });
  const tried = async (name: string, f: () => Promise<void>) => {
    if (!wanted(name)) return;
    await f().catch((e) => (rows.push({ name, how: "opened", why: [String(e).split("\n")[0].slice(0, 160)] }), check(`${name}: it opens`, false, String(e).slice(0, 400))));
  };
  await walk(r, PRO);

  await tried("Proposals: what was typed", async () => {
    const p = await pageOf(r, "LONG", "/?p=proposals");
    const open = async () => (await press(p, ["m-btn-primary", "Create new"], false), await press(p, ["", "Blank page"], true));
    const typed = () => p.evaluate(`[...document.querySelectorAll(".ps-modal .p3-input")].map((e) => e.value).join(" | ")`);
    const shown = () => p.evaluate(`!!document.querySelector(".ps-modal")`);
    await open();
    await p.locator(".ps-modal .pb-site input").fill("alderbrooklabs.example");
    await p.locator("#pb-co").fill("Alderbrook Labs");
    const was = await typed();
    await p.keyboard.press("Escape");
    check("Proposals: Blank page: Escape from a field closes it", await r.until(async () => !(await shown()), 3000));
    check("  and the focus is back on Create new", await r.until(async () => (await p.evaluate(`document.activeElement?.textContent || ""`)).startsWith("Create new"), 3000));
    await open();
    check("  and what was typed is still there, as after Cancel", was === "Alderbrook Labs | alderbrooklabs.example" && (await typed()) === was, [was, await typed()]);
    await press(p, ["ps-btn", "Cancel"], true);
    await open();
    check("  the same after Cancel", (await typed()) === was);
    // The deals it suggests close first, then the window.
    await p.locator("#pb-co").fill("");
    await p.locator(".pb-deals").waitFor();
    await p.keyboard.press("Escape");
    check("  with its suggestions open, Escape closes those first", await r.until(async () => !(await p.evaluate(`!!document.querySelector(".pb-deals")`)), 3000) && (await shown()));
    await p.keyboard.press("Escape");
    check("  and then the window", await r.until(async () => !(await shown()), 3000));
    await p.context().close();
  });

  await tried("Sign in", async () => {
    const p = await pageOf(r, null, "/");
    await press(p, ["", "Sign in"], false);
    await told("Sign in", p, await top(p, new Set()), "opened");
    await p.context().close();
  });

  await tried("Discard this", async () => {
    const p = await pageOf(r, "LONG", "/");
    await press(p, ["ws-add", "Earn credits"], false);
    const was = await marks(p);
    const s = await top(p, new Set());
    await press(p, ["", "Add details"], true);
    await press(p, ["", "A person"], true);
    await p.locator('[role="dialog"] input:visible').first().fill("Dana Whitfield");
    await p.keyboard.press("Tab");
    await p.waitForTimeout(300);
    await p.keyboard.press("Escape");
    if (!s) return;
    await told("Discard this", p, await top(p, was), "opened");
    await p.context().close();
  });

  await tried("With the side menu folded", async () => {
    const p = await pageOf(r, "LONG", "/?p=messages");
    await press(p, ["", "Collapse the sidebar"], false);
    await press(p, ["m2-btn", "New message"], false);
    await told("With the side menu folded: New message", p, await top(p, new Set()), "opened");
    await p.mouse.click(720, 4);
    check("  and a press on the dimmed page closes it", await r.until(async () => !((await p.evaluate(LOOK)) as any[]).some((x) => x.dim), 3000));
    await press(p, ["ws-add", "Earn credits"], false);
    await told("With the side menu folded: Add what you know", p, await top(p, new Set()), "opened");
    await p.context().close();
  });

  await tried("Set-up: Unlock company", async () => {
    await r.call(TOK.DAY1, "POST", "/api/table", { action: { type: "profile", function: "Sales", icp: { industries: ["SaaS"], employees: ["11–50", "51–200"], countries: ["United States"], businessModel: ["B2B"] }, setupLater: false, firstday: true } });
    const p = await pageOf(r, "DAY1", "/", { saves: true });
    await p.locator("[data-first-unlock]").click({ timeout: 25_000 });
    for (const [pop, name, next] of [["used", "Set-up: credits used", "Earn them back"], ["add", "Set-up: earn them back", null]] as const) {
      await p.locator(`[data-first-pop=${pop}]`).waitFor({ timeout: 25_000 });
      await told(name, p, await top(p, new Set()), "opened");
      if (next) await press(p, ["", next], true);
    }
    const field = p.locator("[data-first-pop=add] input").first();
    await field.fill("Pinecrest Labs");
    await p.waitForTimeout(900);
    await field.press("Enter");
    await p.locator(".un-opts button").first().click();
    await p.locator("[data-first-pop=ask]").waitFor();
    await told("Set-up: a question", p, await top(p, new Set()), "opened");
    await p.context().close();
  });

  await tried("A buyer's proposal", async () => {
    const say = async (b: unknown) => {
      const x = await r.call(TOK.LONG, "POST", "/api/proposals3", b);
      if (x.status !== 200) throw new Error(`${x.status} ${JSON.stringify(x.j).slice(0, 300)}`);
      return x.j;
    };
    let v = await say({ op: "blank", companyName: "Alderbrook Labs" });
    const id = v.proposal.id;
    v = await say({ op: "patch", id, start: "Monday, February 1", signer: { name: "Dana Whitfield", email: "dana@alderbrooklabs.example", title: "CEO" } });
    for (const b of v.p3.blocks) if (!["investment", "proof", "accept"].includes(b.kind)) v = await say({ op: "patch", id, block: { id: b.id, heading: "Sales help for Alderbrook Labs", body: "Two days a week with your sales team." } });
    v = await say({ op: "patch", id, money: { ...v.p3.money, termMonths: 6, noticeDays: 30, rows: [{ id: "r1", label: "Fractional VP Sales", amount: 6000, cadence: "monthly", source: "member" }] } });
    const p = await pageOf(r, "LONG", `/?p=proposals&pr=${id}`);
    await press(p, ["pe-ghost", "Save as template"], false);
    await told("Proposal: Save as template", p, await top(p, new Set()), "opened");
    await p.keyboard.press("Escape");
    await press(p, ["pe-icon", "Page options"], false);
    await press(p, ["danger", "Delete"], false);
    await told("Proposal: Delete this page?", p, await top(p, new Set()), "opened");
    await p.context().close();
    if (!v.canShare) throw new Error(`not ready to share: ${JSON.stringify(v.ready)} ${JSON.stringify(v.p3.money).slice(0, 600)}`);
    const q = await pageOf(r, "LONG", `/?p=proposals&pr=${id}`);
    await press(q, ["", "Share"], false);
    await press(q, ["ps-btn", "Set to Live"], false).catch(() => press(q, ["ps-btn", "Set live"], false));
    await told("Proposal: Set page to live?", q, await top(q, new Set()), "opened");
    await q.context().close();
    v = await say({ op: "publish", id });
    const c = await pageOf(r, null, new URL(v.link).pathname);
    await press(c, ["c3-link", "Decline"], false);
    await told("A buyer declines a proposal", c, await top(c, new Set()), "opened");
    await c.context().close();
  });

  await tried("A buyer's signing page", async () => {
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await PDFDocument.create();
    pdf.addPage([612, 792]).drawText("Agreement with Alderbrook Labs", { x: 60, y: 700, size: 18 });
    const up = await fetch(`${r.BASE}/api/documents?op=upload&name=agreement.pdf`, { method: "POST", headers: { cookie: `rn_table=${TOK.LONG}`, "content-type": "application/pdf", origin: r.BASE }, body: Buffer.from(await pdf.save()) });
    const d = await up.json();
    if (!d.id) throw new Error(`upload ${up.status} ${JSON.stringify(d).slice(0, 300)}`);
    const say = async (b: unknown) => {
      const x = await r.call(TOK.LONG, "POST", "/api/documents", b);
      if (x.status !== 200) throw new Error(`${x.status} ${JSON.stringify(x.j).slice(0, 300)}`);
      return x.j;
    };
    await say({ op: "update", id: d.id, title: "Agreement", signers: [{ id: "new_dana", name: "Dana Whitfield", email: "dana@alderbrooklabs.example", title: "CEO" }], fields: [{ id: "f1", page: 0, x: 0.1, y: 0.5, w: 0.3, h: 0.06, kind: "signature", signer: "new_dana" }] });
    await say({ op: "send", id: d.id }).catch((e) => Promise.reject(new Error(`${e.message} ${r.log().slice(-600)}`)));
    await r.until(() => mails.some((m) => /\/sign\/ds_/.test(m.text + m.html)));
    const link = mails.map((m) => /\/sign\/ds_[A-Za-z0-9_.-]+/.exec(m.text + m.html)?.[0]).find(Boolean);
    if (!link) throw new Error("no signing link was emailed");
    const c = await pageOf(r, null, link);
    await press(c, ["", "Start"], false);
    await told("A buyer starts to sign", c, await top(c, new Set()), "opened");
    await c.context().close();
  });
  check("no error on any page", !r.errors.length, r.errors.slice(0, 5));
  await r.end();
}

console.log("\n3. The older look, and the ones a made-up member can't open: their own classes on the built style sheets");
{
  const r = await rig("popups-older", PORT + 1, { env: BASE_ENV });
  await walk(r, OLDER);
  if (wanted("Older look: find in Messages")) {
    const p = await pageOf(r, "LONG", "/?p=messages");
    await p.waitForTimeout(500);
    await p.keyboard.press("Control+k");
    await told("Older look: find in Messages", p, await top(p, new Set()), "opened");
    await p.context().close();
  }
  if (wanted("Hiring now: functions")) {
    // Between a phone and a full window (761 to 899 px) Hiring now has the function picker as a window.
    const p = await pageOf(r, "LONG", "/?v=hiring");
    await p.setViewportSize({ width: 820, height: 900 });
    await press(p, ["hn2-select", "Function"], false);
    const s = await top(p, new Set());
    const no = s ? wrong(s) : "it did not open";
    if (SHOT) await p.screenshot({ path: path.join(SHOT, "hiring-now-functions.png") });
    rows.push({ name: "Hiring now: functions, in a window 820 px wide", how: "opened", why: no ? [no] : [] });
    check("Hiring now: functions, in the middle of a window 820 px wide", !no, no);
    await p.setViewportSize({ width: 390, height: 844 });
    const low = (await look(p)).at(-1);
    check("  and from the bottom on a phone, as before", !!low && Math.abs(low.bottom) <= 1, low && { bottom: low.bottom });
    await p.context().close();
  }
  /** [name, the shade's classes, the window's, where it stands: the app, a page of the app's, or a page of its own] */
  const STYLES: [string, string, string, string][] = [
    ["Grow map: a fractional", "m-scrim ui3 u3 gw-scrim", "m-sheet gw-sheet", ""],
    ["Market: companies on the map", "m-scrim ui3 u3", "m-sheet mkt-sheet", ""],
    ["Warm Paths map: who to reach", "m-scrim", "m-sheet rm-reach", ""],
    ["Warm Paths: ask for an intro", "m-scrim", "m-sheet wp-ask", ""],
    ["Who's looking: a company", "m-scrim", "m-sheet l2-sheet", ""],
    ["Who's looking: the prompt, copied", "m-scrim", "m-sheet", ""],
    ["Money: a question", "m-scrim mo-scrim", "m-sheet mo-sheet", ""],
    ["Evidence Bank: the same company?", "m-scrim cst-same", "m-sheet", ""],
    ["Pods: what a company needs", "pd-modal", "pd-modal-in", ""],
    ["Contracts: Review and send", "c2-scrim", "c2-sheet", "body"],
    ["Proposals: delete one in the list", "ps-modal", "ps-sheet left", ""],
    ["A prize", "ks-pop-back", "ks-pop", "body"],
    ["A window on its way", "tp-sheet-wrap tp-sheet-dialog", "tp-sheet", ""],
  ];
  const p = await pageOf(r, "LONG", "/?p=table");
  const loaded: string[] = await p.evaluate(`[...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.href.split("/").pop().split("?")[0])`);
  const css = path.join(ROOT, ".next/static/css");
  for (const f of readdirSync(css).filter((x) => x.endsWith(".css") && !loaded.includes(x))) await p.addStyleTag({ content: readFileSync(path.join(css, f), "utf8") });
  for (const [name, shade, win, at] of STYLES.filter(([n]) => wanted(n))) {
    await p.evaluate(`(() => {
      document.querySelector("[data-pop-made]")?.remove();
      const s = document.createElement("div"); s.className = ${JSON.stringify(shade)}; s.dataset.popMade = "1";
      const w = document.createElement("div"); w.className = ${JSON.stringify(win)}; w.setAttribute("role", "dialog"); w.setAttribute("aria-label", ${JSON.stringify(name)});
      w.innerHTML = "<h2>Alderbrook Labs</h2><div class='tp-sheet-body'><p>Made-up words, to give the window some height.</p></div>";
      s.append(w); (${at === "body"} ? document.body : document.querySelector(".tp-app.ui3") || document.body).append(s);
    })()`);
    await told(name, p, await top(p, new Set()), "its style");
  }
  await p.context().close();
  check("no error on any page of the older look", !r.errors.length, r.errors.slice(0, 5));
  await r.end();
}

for (const x of rows) console.log(`  ${x.side ? "SIDE" : x.why.length ? "OFF " : "ok  "} ${x.name} (${x.how})${x.why.length ? `: ${x.why.join("; ")}` : ""}`);
post.close();
console.log(`\ntest-popups: ${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
