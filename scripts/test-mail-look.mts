/**
 * The look of every email Merlin sends (scripts/mail-gallery.mts, made-up people and companies). For each: it stays
 * under Gmail's cut, has one lime button, a text part that says the same, a preview line that adds to the subject, no
 * banned words, its way to stop where it was, words that read in light and dark, nothing that needs a picture, and
 * tables only. 35 words at most (60 for a list), one line under
 * the headline, and the button on a phone's first screen. Sends nothing.
 *   npx tsx scripts/test-mail-look.mts
 */
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "mail-look-"));
process.env.RN_DATA_DIR = dir;
for (const k of ["RESEND_API_KEY", "RN_EMAIL_FROM", "RN_EMAIL_FOOTER"]) delete process.env[k];
globalThis.fetch = (async (u: unknown) => {
  throw new Error(`no network in this test: ${String(u)}`);
}) as typeof fetch;

const { mailGallery, previewOf } = await import("./mail-gallery.mts");
const art = await import("../lib/emailArt.ts");
const { MAIL, MAIL_FACES, MAIL_TILES } = await import("../lib/mailTokens.ts");

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}${detail === undefined ? "" : `\n     ${JSON.stringify(detail).slice(0, 500)}`}`);
  }
};
const plain = (h: string) =>
  h
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(style|title)>[\s\S]*?<\/\1>/g, " ")
    .replace(/<div style="display:none[\s\S]*?<\/div>/, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&#8226;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/* ---- contrast (WCAG 2) ---- */
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** Every run of words with the colour it is set in and the colour behind it, walking the tags. `dark`: with the dark rules of the <style> block. */
function worst(html: string, dark: boolean): { r: number; t: string; fg: string; bg: string } {
  const rules: { sel: string[]; bg?: string; fg?: string }[] = [];
  if (dark)
    for (const m of (/@media \(prefers-color-scheme:dark\)\{([\s\S]*?)\n\}\n/.exec(html)?.[1] ?? "").matchAll(/([^{}]+)\{([^{}]*)\}/g))
      for (const s of m[1].split(",")) rules.push({ sel: s.trim().split(/\s+/), bg: /background-color:(#[0-9a-fA-F]{6})/.exec(m[2])?.[1], fg: /(?:^|;)color:(#[0-9a-fA-F]{6})/.exec(m[2])?.[1] });
  type El = { tag: string; cls: string[]; bg: string; fg: string };
  const stack: El[] = [{ tag: "root", cls: [], bg: "#FFFFFF", fg: "#000000" }];
  const hit = (one: string, e: { tag: string; cls: string[] }) => (one.startsWith(".") ? e.cls.includes(one.slice(1)) : one === e.tag);
  const weight = (sel: string[]) => sel.filter((x) => x.startsWith(".")).length * 100 + sel.filter((x) => !x.startsWith(".")).length;
  let low = { r: 21, t: "", fg: "", bg: "" };
  const src = html.replace(/<!--[\s\S]*?-->/g, "").replace(/^[\s\S]*?<\/head>/, "").replace(/<div style="display:none[\s\S]*?<\/div>/, "");
  for (const m of src.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/g)) {
    if (m[4] !== undefined) {
      const t = m[4].replace(/&nbsp;|\s+/g, " ").trim();
      const e = stack[stack.length - 1];
      if (t && t !== "&nbsp;") {
        const r = ratio(e.fg, e.bg);
        if (r < low.r) low = { r: Math.round(r * 100) / 100, t: t.slice(0, 60), fg: e.fg, bg: e.bg };
      }
      continue;
    }
    if (m[1]) {
      const i = stack.map((e) => e.tag).lastIndexOf(m[2]);
      if (i > 0) stack.length = i;
      continue;
    }
    if (/^(img|br|hr|meta)$/.test(m[2])) continue;
    const up = stack[stack.length - 1];
    const css = /style="([^"]*)"/.exec(m[3])?.[1] ?? "";
    const el = { tag: m[2], cls: (/class="([^"]*)"/.exec(m[3])?.[1] ?? "").split(/\s+/), bg: up.bg, fg: up.fg };
    el.bg = /background(?:-color)?:(#[0-9a-fA-F]{6})/.exec(css)?.[1] ?? /bgcolor="(#[0-9a-fA-F]{6})"/.exec(m[3])?.[1] ?? el.bg;
    el.fg = /(?:^|;)color:(#[0-9a-fA-F]{6})/.exec(css)?.[1] ?? el.fg;
    if (dark) {
      let wb = -1;
      let wf = -1;
      for (const r of rules) {
        if (!hit(r.sel[r.sel.length - 1], el) || !r.sel.slice(0, -1).every((s) => stack.some((e) => hit(s, e)))) continue;
        const w = weight(r.sel);
        if (r.bg && w >= wb) [el.bg, wb] = [r.bg, w];
        if (r.fg && w >= wf) [el.fg, wf] = [r.fg, w];
      }
    }
    stack.push(el);
  }
  return low;
}

const all = await mailGallery();
check("every email is in the gallery, each once", all.length >= 55 && new Set(all.map((m) => m.key)).size === all.length, all.length);
// Crystal Ball and the weekly email are laid out by lib/radar/format.ts and renderDigest: their own suites (radar, digest) read their words.
const OWN = new Set(["crystal", "weekly"]);
/** Emails that list things: a longer word budget. */
const LISTS = new Set(["alert", "alerts", "workflow", "call-ready", "engaged", "sched-crystal", "sched-crystal-free", "sched-weekly", "sched-invites"]);
for (const m of all) {
  const { subject, text, html } = m.mail;
  const k = m.key;
  const words = plain(html);
  const said = `${subject}\n${text}\n${words}\n${previewOf(html)}`;
  check(`${k}: under 100 KB, so Gmail never cuts it`, Buffer.byteLength(html) < 100_000, Buffer.byteLength(html));
  const lime = html.match(/class="cb-cta"/g) ?? [];
  check(`${k}: ${m.noButton ? "no button (nothing to open)" : "one lime button"}`, lime.length === (m.noButton ? 0 : 1), lime.length);
  if (!m.noButton) {
    const [, href, label] = /class="cb-cta"[^>]*><a href="([^"]*)"[^>]*>([^<]*)<\/a>/.exec(html) ?? [];
    check(`${k}: the button has a link that is in the text part too, and 1 to 5 words`, !!href && text.includes(plain(href)) && plain(label).split(" ").length <= 5, [href, label]);
    check(`${k}: the button stands at least 44 high, in Outlook too`, /class="cb-cta"[^>]*mso-padding-alt:14px 24px"><a [^>]*padding:14px 24px;[^"]*line-height:20px/.test(html));
  }
  check(`${k}: a subject, one line, ${m.fixed ? "as it was" : "about 60 characters at most"}`, !!subject && !/\n/.test(subject) && (m.fixed || OWN.has(k) || k === "workflow" || subject.length <= 72), [subject, subject.length]);
  const pv = previewOf(html);
  check(`${k}: a preview line that adds to the subject`, pv.length >= 12 && pv.replace(/\.$/, "") !== subject, pv);
  const h1 = html.match(/<h1\b/g) ?? [];
  if (!OWN.has(k)) check(`${k}: one headline, before anything else but its label`, h1.length === 1 && html.indexOf("<h1") < html.indexOf('class="cb-body"') + (html.includes('class="cb-body"') ? 0 : 1e9), h1.length);
  // The text part says what the HTML says: every link, and every sentence of body copy.
  const links = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((x) => plain(x[1]));
  const lost = links.filter((l) => !text.includes(l));
  check(`${k}: every link is in the text part`, !lost.length, lost);
  const flat = text.replace(/\s+/g, " ").toLowerCase();
  const paras = [...html.matchAll(/<p class="cb-body"[^>]*>([\s\S]*?)<\/p>/g)].flatMap((x) => plain(x[1]).split(/(?<=[.?!])\s+/)).filter((x) => x.length > 24 && !/shows you as:$/.test(x));
  const unsaid = paras.filter((x) => !flat.includes(x.toLowerCase()));
  check(`${k}: the text part says the same words`, OWN.has(k) || !unsaid.length, unsaid);
  if (!m.fixed && !OWN.has(k)) {
    // The owner's budget (Dec 22, 2026): an easy read. What a member wrote themselves doesn't count.
    const sheet = html.slice(html.indexOf('class="cb-sheet"'), html.indexOf('<p class="cb-muted" style="margin:0 0 4px;')).replace(/<td class="cb-callout cb-quote"[\s\S]*?<\/td>/g, " ");
    const n = plain(sheet.replace(/^[^>]*>/, "")).split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    const list = LISTS.has(k);
    check(`${k}: ${list ? 60 : 35} words at most in the sheet`, n <= (list ? 60 : 35), n);
    const line = [...sheet.matchAll(/<p class="cb-body"[^>]*>([\s\S]*?)<\/p>/g)].map((x) => plain(x[1]));
    check(`${k}: one line of 12 words at most under the headline`, line.length <= 1 && line.every((x) => x.split(" ").length <= 12), line);
    check(`${k}: nobody is greeted by name in the sheet, the person or the fact leads`, !/\bHi [A-Z]/.test(plain(sheet)));
    const sent = plain(html.slice(html.indexOf("cb-sheet-pad"))).split(/(?<=[.?!])\s+/).map((x) => x.toLowerCase()).filter((x) => x.split(" ").length > 3);
    check(`${k}: no sentence said twice`, new Set(sent).size === sent.length, sent.filter((x, i) => sent.indexOf(x) !== i));
  }
  check(`${k}: no em dash, no LinkedIn, no tool or AI words`, !/\u2014/.test(said) && !/\b(LinkedIn|AI|artificial intelligence|GPT|ChatGPT|Claude|algorithm)\b/i.test(said), /.{0,30}(\u2014|\b(LinkedIn|AI|GPT|ChatGPT|Claude|algorithm)\b).{0,30}/i.exec(said)?.[0]);
  check(`${k}: no she or he`, !/\b(she|he|her|his|him|hers)\b/i.test(said), /.{0,30}\b(she|he|her|his|him|hers)\b.{0,30}/i.exec(said)?.[0]);
  check(`${k}: Merlin never says we`, !/\b(we'll|we're|we've|our)\b/i.test(words), /.{0,30}\b(we'll|we're|we've|our)\b.{0,30}/i.exec(words)?.[0]);
  if (m.stop) check(`${k}: a way to stop it, at the foot`, /(Don't (email|invite) me again|Unsubscribe|Stop this email|Notifications|Change your workflows)/.test(words.slice(-420)), words.slice(-300));
  check(`${k}: tables only: no flex, grid, position or script, nothing loaded from another site`, !/display:\s*(flex|grid|inline-flex)|position:|<script|<link|<svg|@import|@font-face/i.test(html) && [...html.matchAll(/(?:src="|url\(')(https?:\/\/[^"']+)/g)].every((x) => x[1].startsWith("https://merlin.example.com/")));
  const imgs = html.match(/<img [^>]*>/g) ?? [];
  check(`${k}: reads without pictures: none carries words, each has its size and alt`, imgs.every((x) => / alt="[^"]{0,2}"/.test(x) && / width="\d+"/.test(x) && / height="\d+"/.test(x)) && />merlin<\/span>/.test(html), imgs);
  check(`${k}: the mark is the header's only picture`, (html.match(/url\(/g) ?? []).length === 1 && /class="cb-mark" width="24" height="24"/.test(html));
  const light = worst(html, false);
  const dark = worst(html, true);
  check(`${k}: words read in light (4.5 to 1)`, light.r >= 4.5, light);
  check(`${k}: words read in dark (4.5 to 1)`, dark.r >= 4.5, dark);
}

/* ---- the owner's fixed words ---- */
const by = (k: string) => all.find((m) => m.key === k)!.mail;
check("a member's invite: the button is Accept Dana's invite", ["invite", "invite-bare", "remind", "connect"].every((k) => plain(by(k).html).includes("Accept Dana's invite")));
/* ---- someone who isn't a member yet: what they care about, never features ---- */
const NEW = ["invite", "invite-bare", "remind", "connect", "claim", "claim-peers", "claim-looked", "claim-control", "refer"];
for (const k of NEW) {
  const m = by(k);
  check(`${k}: never free, credits, features or a promise of clients`, !/\b(free|credits?|unlock|trial|plan)\b/i.test(plain(m.html) + m.subject) && !/\b(will|get|win|land)\b[^.]*\bclients?\b/i.test(plain(m.html)) && !/compan(y|ies)[^.]*\b(search|find|looking for) you/i.test(plain(m.html)));
}
{
  const C = await import("../lib/claimMail.ts");
  const said = (h: Parameters<typeof C.claimWords>[1]) => C.claimWords("Halden", h);
  check("a claim email's count is its one line, under the seat, and a count is never said without one", said({ k: "demand", n: 6, fn: "sales" }).line === "6 companies are hiring a fractional sales leader now." && said({ k: "demand", n: 6, fn: "sales" }).head === "Your Halden seat is on Merlin" && !/\d/.test(Object.values(said({ k: "control" })).join(" ")));
  check("the minimums: 3 companies, 2 fractionals, 5 who looked", C.CLAIM_MIN.demand === 3 && C.CLAIM_MIN.peers === 2 && C.CLAIM_MIN.looked === 5);
}

/* ---- the parts ---- */
check("every face and tile colour reads with its letters", MAIL_FACES.every((c) => ratio(c, MAIL.pine) >= 11) && MAIL_TILES.every((c) => ratio(c, "#FFFFFF") >= 5), MAIL_TILES.map((c) => ratio(c, "#FFFFFF")));
check("the same name always has the same colour", art.mailAvatar("Dana Whit") === art.mailAvatar("Dana Whit") && art.mailTile("Halden Robotics") === art.mailTile("Halden Robotics"));
const evil = '<b>"Eve"</b> & <img src=x>';
check("names, lines and labels are escaped", ![art.mailPerson({ name: evil, line: evil }), art.mailCompany({ name: evil, title: evil, line: evil, logo: 'https://x.example/"><i>' }), art.mailLabel(evil), art.mailChain([{ name: evil, line: evil }, { name: evil }])].some((x) => /<b>|<i>|<img src=x/.test(x)));
const tile = art.mailTile("Halden Robotics", { logo: "https://merlin.example.com/api/logo/x?mail=1" });
check("a company's logo falls back to its letters when images are blocked or it has none", /alt="HR"/.test(tile) && /bgcolor="#/.test(tile) && !/<img/.test(art.mailTile("Halden Robotics")) && !/<img/.test(art.mailTile("Halden Robotics", { logo: "javascript:x" })));
const { noLogoFor } = await import("../lib/logo.ts");
const asImg = { headers: { "sec-fetch-dest": "image" } };
check("no logo: an email's picture gets nothing (its letters show), the app's still gets the blank one", noLogoFor(new Request("https://x.example/api/logo/a?mail=1", asImg), true).status === 204 && noLogoFor(new Request("https://x.example/api/logo/a", asImg), true).status === 200);
const chain = art.mailChain([{ name: "You", you: true }, { name: "Dana Whit", line: "Fractional CMO" }, { name: "Rhea Stone", line: "CEO" }]);
check("the chain reads You, the person, the decision maker, and draws nothing with one", plain(chain) === "You DW RS You Dana Whit Fractional CMO Rhea Stone CEO" && art.mailChain([{ name: "You", you: true }]) === "", plain(chain));

/* ---- on a phone: every email with an action shows its button without scrolling (390 by 700) ---- */
const { connectEmail } = await import("../lib/growMail.ts");
const longNote = `Hi Sam,\n\n${"I keep meeting companies that need finance help and I would like to send them your way. ".repeat(6).trim()}\n\nDana`;
const first: [string, string][] = [
  ...all.filter((m) => !m.noButton && !OWN.has(m.key)).map((m): [string, string] => [m.key, m.mail.html]),
  ["connect, a long note", connectEmail({ inviter: "Dana Whit", note: longNote, reason: null, link: "https://merlin.example.com/i/x", stopUrl: "https://merlin.example.com/s" }).html],
];
const req = createRequire(import.meta.url);
const pw = (() => {
  try {
    return req("playwright");
  } catch {
    try {
      return req(path.join(execSync("npm root -g", { encoding: "utf8" }).trim(), "playwright"));
    } catch {
      return null;
    }
  }
})();
if (!pw) {
  console.log("SKIP the first screen: Playwright isn't installed here (npm i -g playwright).");
  check("the first screen is measured in CI", !process.env.CI);
} else {
  const br = await pw.chromium.launch();
  const page = await br.newPage({ viewport: { width: 390, height: 700 } });
  await page.route(/^https:/, (r: { abort: () => Promise<void> }) => r.abort());
  for (const [k, html] of first) {
    await page.setContent(html);
    const at = await page.evaluate(() => ({ end: Math.round(document.querySelector(".cb-cta")!.getBoundingClientRect().bottom), wide: document.documentElement.scrollWidth }));
    check(`${k}: the button is on a phone's first screen (390 by 700), and nothing scrolls sideways`, at.end <= 700 && at.wide <= 390, at);
  }
  await br.close();
}

rmSync(dir, { recursive: true, force: true });
console.log(`${passed} passed, ${failed} failed (${all.length} emails)`);
process.exit(failed ? 1 : 0);
