/**
 * The admin's page of today's picks (GET /api/admin/picks): their own ten best, then whole picks by function. Its one button copies the
 * count by function, with no company in it. The list is worked out when it is opened, the count once an hour (dry.ts): nothing is saved and nothing is sent. Pure.
 */
import type { HelpKind } from "../helpKind";
import { appFont, escHtml as esc } from "../linkPage";
import type { Dry, DryPick } from "./dry";
import type { PartKey, Wish } from "./types";

const PART: Record<PartKey, string> = {
  fit: "a fit with your ideal client", moment: "two recent changes that tell one story", work: "who leads that work there now", why: "proof from your own work",
  person: "the right person to contact", way: "a way to reach them",
};
const HELP: Record<HelpKind, string> = { fractional: "fractional", interim: "interim", project: "project", advisory: "advisory", assessment: "assessment", coaching: "coaching", "hands-on": "hands-on" };
const WISH: Record<Wish, string> = { asked: "Asking for part-time help now", hired: "Has hired a fractional before", long: "The seat has been open a long time", small: "Small enough to need outside help" };
const orList = (x: string[]) => (x.length < 2 ? (x[0] ?? "") : `${x.slice(0, -1).join(", ")} or ${x[x.length - 1]}`);
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const n = (x: number, one: string, more = `${one}s`) => `${x.toLocaleString("en-US")} ${x === 1 ? one : more}`;
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const link = (href: string | null, words: string) => (href && /^(?:https?:\/\/|\/)/i.test(href) ? `<a href="${esc(href)}"${href.startsWith("/") ? "" : ' target="_blank" rel="noopener noreferrer"'}>${esc(words)}</a>` : esc(words));

/** Fewer than ten: how many there are, and the part missing most often elsewhere. */
export function shortLine(y: NonNullable<Dry["yours"]>): string | null {
  if (y.whole >= 10) return null;
  const have = y.whole ? `${n(y.whole, "company has", "companies have")} everything today.` : "No company has everything today.";
  return `${have}${y.stopped[0] ? ` The part missing most often is ${PART[y.stopped[0].part]}.` : ""}`;
}
/** What Copy puts on the clipboard: counts alone. */
export const copyText = (d: Dry): string => [`Whole picks by function, ${day(d.day)}`, ...rows(d).map(([fn, x]) => `${fn}: ${n(x.whole, "whole pick")}, ${x.withPick} of ${n(x.members, "member")} with one, ${x.oneRead} almost there`)].join("\n");
const rows = (d: Dry) => Object.entries(d.byFunction ?? {}).sort((a, b) => b[1].whole - a[1].whole || a[0].localeCompare(b[0]));

function way(p: DryPick): string {
  if (p.way === "know") return esc(p.through ?? "Somebody you know there");
  return p.way === "email" ? "Write to them. Their work email is on file." : "";
}
function card(p: DryPick, i: number, fn: string): string {
  const row = (h: string, v: string) => (v ? `<dt>${h}</dt><dd>${v}</dd>` : "");
  const line = (main: string, sub: string | null) => `${main}${sub ? `<span class="sub">${sub}</span>` : ""}`;
  return `<li class="pick"><span class="no">${i + 1}</span><div class="in">
<h3>${link(p.open, p.company)}${p.site ? `<span class="site">${link(`https://${p.site.replace(/^https?:\/\//i, "")}`, p.site.replace(/^https?:\/\//i, "").replace(/\/$/, ""))}</span>` : ""}</h3>
${p.missing.length ? `<p class="miss">Still missing: ${esc(p.missing.filter((k) => !(k === "way" && p.missing.includes("person")) && !(k === "work" && p.missing.includes("moment"))).map((k) => PART[k]).join(", and "))}</p>` : ""}
<dl>
${row("What changed", p.changes.length ? `<ul>${p.changes.map((c) => `<li><b>${day(c.day)}</b><span>${line(esc(c.say), link(c.link, c.from))}</span></li>`).join("")}</ul>` : "")}
${row("Likely work", p.help.length ? line(esc(`${cap(orList(p.help.map((k) => HELP[k])))} work in ${fn === "Executive" ? "the CEO's office" : fn}`), p.takesHelp.length ? esc(p.takesHelp.map((k) => WISH[k]).join(". ")) : null) : "")}
${row("Why you", p.proof ? line(esc(p.proof.line), p.proof.detail ? esc(cap(p.proof.detail)) : null) : "")}
${row("Who to contact", p.to ? line(esc(p.to.name ? `${p.to.name}, ${p.to.title}` : p.to.title), link(p.to.page, "Team page")) : "")}
${row("Way in", way(p))}
</dl></div></li>`;
}

const CSS = `:root{color-scheme:light}*{box-sizing:border-box}
body{margin:0;background:#FAFAF7;color:#28322D;font-family:"Schibsted Grotesk Variable",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:16px;line-height:24px;-webkit-font-smoothing:antialiased}
.top{display:flex;align-items:center;height:56px;padding:0 24px;background:#073F2F}.top img{display:block;height:28px;width:auto}
main{max-width:1040px;margin:0 auto;padding:40px 24px 64px}
h1{margin:0;color:#0A1A13;font-size:36px;line-height:42px;font-weight:800;letter-spacing:-.025em}h2{margin:0;color:#0A1A13;font-size:24px;line-height:30px;font-weight:800;letter-spacing:-.02em}
.when{margin:4px 0 0;color:#5B6661}.short{margin:24px 0 0;padding:16px 20px;border-radius:10px;background:#F8D27C;color:#0A1A13;font-size:18px;line-height:26px;font-weight:700}
.almost{margin-top:40px}ol{list-style:none;margin:16px 0 0;padding:0}.pick{display:flex;gap:20px;margin:0 0 16px;padding:24px;background:#fff;border:1px solid #E2E6E3;border-radius:10px}
.no{flex:none;display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;background:#2EE59D;color:#073F2F;font-size:18px;font-weight:800}.almost .no{background:#F3E6C4}
.in{flex:1;min-width:0}h3{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin:4px 0 0;font-size:22px;line-height:30px;font-weight:800;letter-spacing:-.015em}h3>a{color:#0A1A13}
.site{font-size:15px;font-weight:500;letter-spacing:0}a{color:#0E5640;text-underline-offset:3px;overflow-wrap:anywhere}.miss{margin:8px 0 0;font-weight:700;color:#8A4B12}
dl{display:grid;grid-template-columns:136px 1fr;gap:12px 16px;margin:16px 0 0}dt{color:#5B6661;font-size:15px;font-weight:600}dd{margin:0;color:#0A1A13}
dd ul{list-style:none;margin:0;padding:0;display:grid;gap:10px}dd li{display:grid;grid-template-columns:112px 1fr;gap:12px}dd b{font-weight:700;white-space:nowrap}.sub{display:block;color:#5B6661;font-size:15px;line-height:22px}
.head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-top:48px}
button{min-height:44px;min-width:120px;padding:0 20px;border:0;border-radius:8px;background:#073F2F;color:#fff;font:inherit;font-size:15px;font-weight:700;cursor:pointer}button:hover{background:#0E5640}
a:focus-visible,button:focus-visible{outline:2px solid #2EE59D;outline-offset:2px}
.tab{margin-top:16px;overflow-x:auto;background:#fff;border:1px solid #E2E6E3;border-radius:10px}table{width:100%;border-collapse:collapse}th,td{padding:12px 20px;text-align:right;white-space:nowrap}th:first-child,td:first-child{text-align:left}
th{color:#5B6661;font-size:14px;font-weight:600}td{border-top:1px solid #E2E6E3;color:#0A1A13;font-variant-numeric:tabular-nums}td:nth-child(2){font-weight:800}
.note{margin:12px 0 0;color:#5B6661;font-size:15px;line-height:22px}
@media (max-width:640px){main{padding:24px 16px 48px}h1{font-size:28px;line-height:34px}.pick{flex-direction:column;gap:8px;padding:20px 16px}dl{grid-template-columns:1fr;gap:4px}dd{margin-bottom:12px}dd li{grid-template-columns:1fr;gap:0}}`.replace(/\n/g, "");

const COPY = `(function(){var b=document.getElementById("copy"),t=document.getElementById("count");b.addEventListener("click",function(){
function done(ok){b.textContent=ok?"Copied":"Copy failed";setTimeout(function(){b.textContent="Copy"},2000)}
function old(){t.hidden=false;t.select();var ok=false;try{ok=document.execCommand("copy")}catch(e){}t.hidden=true;done(ok)}
if(navigator.clipboard)navigator.clipboard.writeText(t.value).then(function(){done(true)},old);else old()})})()`;

/** A count not ready yet: the page opens again by itself. Seldom enough for the hour's limit (the route). */
const AGAIN_S = 30;
const frame = (title: string, body: string, again = false) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">${again ? `<meta http-equiv="refresh" content="${AGAIN_S}">` : ""}<title>${esc(title)} · Merlin</title><style>${appFont()}${CSS}</style></head>
<body><header class="top"><a href="/" aria-label="Merlin, home"><img src="/brand/merlin-lockup-on-dark.png" alt="Merlin by Revenue Nomad" width="122" height="36"></a></header><main>${body}</main></body></html>`;
export const dryError = (line: string): string => frame("Today's picks", `<h1>${esc(line)}</h1><p class="note"><a href="/">Open Merlin</a></p>`);

export function dryHtml(d: Dry): string {
  const y = d.yours;
  const whole = y?.ten.filter((p) => !p.missing.length) ?? [];
  const almost = y?.ten.filter((p) => p.missing.length) ?? [];
  const list = (ps: DryPick[], from: number) => `<ol>${ps.map((p, i) => card(p, i + from, y!.function)).join("")}</ol>`;
  const short = y && shortLine(y);
  const unseen = [d.off.posts && "what job posts talk about", d.off.news && "company news", d.off.history && "changes to prices and menus"].filter((x): x is string => !!x);
  const by = rows(d);
  return frame(
    "Today's picks",
    `<h1>Your best companies today</h1><p class="when">${day(d.day)}${y ? `, for your work in ${esc(y.function)}` : ""}</p>
${y ? "" : `<p class="short">Choose your function first. Then this page can pick companies for you.</p>`}
${short ? `<p class="short">${esc(short)}</p>` : ""}
${whole.length ? list(whole, 0) : ""}
${almost.length ? `<section class="almost"><h2>Almost there</h2>${list(almost, whole.length)}</section>` : ""}
<div class="head"><h2>Whole picks by function</h2>${by.length ? `<button type="button" id="copy" aria-live="polite">Copy</button>` : ""}</div>
${by.length ? `<div class="tab"><table><thead><tr><th scope="col">Function</th><th scope="col">Whole picks</th><th scope="col">Members</th><th scope="col">Members with one</th><th scope="col">Almost there</th></tr></thead><tbody>${by.map(([fn, x]) => `<tr><td>${esc(fn)}</td><td>${x.whole.toLocaleString("en-US")}</td><td>${x.members}</td><td>${x.withPick}</td><td>${x.oneRead.toLocaleString("en-US")}</td></tr>`).join("")}</tbody></table></div>
<p class="note">Only an email on file counts as a way in here. Your own list counts people you know too. This table is counted again every hour.</p>
<textarea id="count" hidden readonly aria-label="The count by function">${esc(copyText(d))}</textarea><script>${COPY}</script>` : d.counting ? `<p class="short">Counting every member's picks: ${d.counting.done} of ${d.counting.of} done. This page opens again by itself.</p>` : `<p class="note">No member was here lately with a function chosen.</p>`}
${unseen.length ? `<p class="note">Not counted yet: ${esc(unseen.length > 1 ? `${unseen.slice(0, -1).join(", ")}, and ${unseen[unseen.length - 1]}` : unseen[0])}. Merlin isn't reading these today.</p>` : ""}`,
    !!d.counting,
  );
}
