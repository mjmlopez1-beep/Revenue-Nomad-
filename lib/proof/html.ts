/**
 * The public pages as HTML that stands alone: its own styles, its pictures inside it and no script needed to read it. The same words
 * and layout on Merlin's address, in a page Merlin makes on the member's own website, and in the block they paste. Pure: ./seam.ts has the facts.
 *
 * On the member's own website (`home`) their menu, brand and foot are there already, so the page has none of its own.
 */
import { contrastOf, mix } from "../cases/color";
import { fontFaces, sheet } from "./style";
import { SITE_URL } from "../site";
import { LINK_WORDS } from "../site/menuScript";
import { oursAt, type MenuLink } from "./menu";
import { pitchOf, wideOf, type Own, type SeamDoc, type SeamRow, type Who } from "./seam";

export const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
/** JSON inside a script tag: nothing in it can close the tag. */
export const inScript = (x: unknown) => JSON.stringify(x).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ");
const safeHref = (x: string) => (/^(https?:\/\/|mailto:|\/)/i.test(x) ? x : "#");

export interface Talk {
  /** This reader's visit is recorded, and the form says so. */
  seen?: boolean;
  action: string;
  /** Says when the page was made, so a form sent by a program at once is told apart (./leads.ts). */
  stamp: string;
  /** Their booking link, offered once the form is sent. */
  book?: string;
}
export interface PageAsk {
  /** This page's own address and what it leads to. */
  url: string;
  /** Where the Talk form is sent. Absent on Free: the page leads to the member's own website instead. */
  talk?: Talk;
  pdf: string;
  /** The Proof page, once it is on. */
  all?: string;
  report?: string;
  /** Their website's own menu. */
  menu?: MenuLink[];
  /** Written by the member for the band, or suggested. */
  pitch: string;
  published: string;
  updated: string;
  /** In the member's own website. */
  home?: boolean;
  /** Where a font is loaded from (its data link in `home`). */
  font: (file: string) => string;
}
export interface PageOut {
  title: string;
  about: string;
  css: string;
  body: string;
  /** schema.org, for search engines. Never a rating or a review. */
  data: unknown;
}

export const face = (w: Who) => `<span class="fc">${w.photo ? `<img src="${esc(w.photo)}" alt="">` : esc(w.initials)}</span>`;
const person = (w: Who, line = w.title, more = "") => `<div class="per">${face(w)}<span><b>${esc(w.name)}</b>${line ? `<span class="s">${esc(line)}</span>` : ""}${more ? `<span class="s">${esc(more)}</span>` : ""}</span></div>`;
/** The member's company, or their own face and name without one. */
export function brandOf(o: Own, dark: boolean): string {
  if (!o.company) return `${face(o.me)}${esc(o.me.name)}`;
  const m = dark ? (o.company.dark ?? o.company.logo) : o.company.logo;
  const img = m ? `<img src="${esc(m.src)}" alt="${m.wide ? esc(o.company.name) : ""}">` : "";
  return `${m && dark && !o.company.dark ? `<span class="chip">${img}</span>` : img}${m?.wide ? "" : esc(o.company.name)}`;
}
/** The top of every page: their mark, their own website's menu with this page in it (or `link` without one), and the Talk button. */
export function barOfPage(o: Own, a: { menu?: MenuLink[]; /** The Proof page, from a case study. Absent: this is it. */ all?: string; talk?: Talk }, link: string, here: boolean): string {
  const site = o.company?.site;
  const mark = site ? `<a class="co" href="https://${esc(site)}">${brandOf(o, false)}</a>` : `<span class="co">${brandOf(o, false)}</span>`;
  const on = o.company ? (a.menu ?? []).filter((x) => x.on) : [];
  if (!on.length || (!here && !a.all)) return `<header class="bar">${mark}${link}${talkButton(o, a.talk)}</header>`;
  const all = on.map((x) => `<a class="nl" href="${esc(safeHref(x.u))}" rel="noopener">${esc(x.t)}</a>`);
  all.splice(oursAt(on), 0, `<a class="nl me" href="${here ? "#" : esc(a.all!)}"${here ? ' aria-current="page"' : ""}>${LINK_WORDS}</a>`);
  const nav = all.join("");
  return `<header class="bar hm">${mark}<nav class="mn1" aria-label="Menu">${nav}</nav>${talkButton(o, a.talk)}<details class="mn2"><summary>Menu</summary><nav aria-label="Menu">${nav}</nav></details></header>`;
}
export const ownVars = (o: Own) => `--mc:${o.colors.c};--mo:${o.colors.onC};--ma:${o.colors.a};--ao:${o.colors.onA};--mw:${o.colors.wash};--mz:${mix(o.colors.c, "#ffffff", 0.16)};--mb:${mix(o.colors.c, "#ffffff", 0.42)}`;

/* ---------- the numbers ---------- */

/** `room`: how much of the page's width one side has. A number's size, and whether it sits past its bar: as large as asked, or as large as the bar or the room beside it holds. In hundredths of the width. */
export function fit(s: string, w: number, z: number, gap: number, room = 50): { n: number; out: boolean } {
  const u = Math.max(wideOf(s), 0.5);
  const bar = w * room * 0.84;
  const zi = Math.min(z, (bar - gap * 1.5) / u);
  const zo = Math.min(z, (room - bar - gap * 2.2) / u);
  return zi >= zo * 0.8 ? { n: zi, out: false } : { n: zo, out: true };
}
export const f2 = (n: number) => String(Math.round(n * 100) / 100);
export function half(side: "a" | "z", v: string, w: number, z: number, zp: number, room = 50): string {
  if (!v) return `<div class="${side}"></div>`;
  const near = room < 50 ? 1.4 : 2.4;
  const [d, p] = [fit(v, w, z, near, room), fit(v, w, zp, 3.6)];
  const g = (x: { out: boolean }, gap: number, r = 50) => (x.out ? w * r * 0.84 + gap * 0.6 : gap);
  const cls = [d.out ? "o" : "", p.out ? "u" : ""].filter(Boolean).join(" ");
  return `<div class="${side}"><i style="--w:${f2(w)}"></i><b${cls ? ` class="${cls}"` : ""} style="--n:${f2(d.n)};--m:${f2(p.n)};--g:${f2(g(d, near, room))}${p.out ? `;--gp:${f2(g(p, 3.6))}` : ""}">${esc(v)}</b></div>`;
}
export function bars(rows: SeamRow[], big: boolean, tile = false): string {
  const [z, zp] = tile ? [6.1, 15] : big ? [11.6, 17] : [7.4, 14];
  return rows
    .map((r) => {
      const [bw, aw] = [r.bw ?? 1, r.aw ?? 1];
      const label = r.before ? `${esc(r.k)}${r.bd ? `<i>, ${esc(r.bd)}</i>` : ""}` : "";
      return `<div class="r2 lb"><div class="a">${label}</div><div class="z">${r.before ? "" : esc(r.k)}${r.ad ? `<i>${r.before ? "" : ", "}${esc(r.ad)}</i>` : ""}</div></div><div class="r2 nb" style="--rh:${tile ? 10.5 : big ? 18 : 11};--rp:${big ? 32 : 25}">${half("a", r.before, bw, z, zp, tile ? 25 : 50)}${half("z", r.after, aw, z, zp, tile ? 25 : 50)}</div>`;
    })
    .join("");
}

/* ---------- what every page ends with ---------- */

export const talkButton = (o: Own, t?: Talk) => (t ? `<a class="bt" data-m="talk" href="#talk">Talk to ${esc(o.me.first)}</a>` : "");
export const siteButton = (o: Own, home?: boolean) => (o.company?.site && !home ? `<a class="bt" data-m="site" href="https://${esc(o.company.site)}">Visit ${esc(o.company.site)}</a>` : "");
/** On every page, on every plan. One plain link, nofollow: a link in a template's foot is not a vote (Google calls it link spam). */
export const POWERED = { text: "Powered by Merlin, a Revenue Nomad product", href: SITE_URL } as const;
export const footOf = (when: string, report?: string) =>
  `<footer class="ft"><span class="g">${esc(when)}</span><a class="fl" href="${POWERED.href}" rel="nofollow noopener">${POWERED.text}</a>${report ? `<a class="fl" href="${esc(report)}" rel="nofollow">Report this page</a>` : ""}</footer>`;
/**
 * The form behind "Talk to Vera": over the page, opened by its own address (#talk), so it needs no script. It says who gets it.
 * `web` is a field no person sees: what fills it in is a program.
 */
export interface Had {
  name?: string;
  email?: string;
  note?: string;
  /** What is wrong, in one sentence. The form stands open. */
  bad?: string;
}
export function talkForm(o: Own, t: Talk, had: Had = {}): string {
  const e = esc;
  const to = o.company ? `${o.me.name}, ${o.company.name}` : o.me.name;
  return `<div class="mpf mpt${had.bad ? " on" : ""}" id="talk" role="dialog" aria-modal="true" aria-labelledby="mpt-h" lang="en"><a class="tx" href="#" tabindex="-1" aria-label="Close"></a><form class="tf" method="post" action="${e(t.action)}" style="${ownVars(o)}"><a class="tc" href="#" aria-label="Close">×</a><h2 class="h h2" id="mpt-h">Talk to ${e(o.me.first)}</h2>${had.bad ? `<p class="tb" role="alert">${e(had.bad)}</p>` : ""}<label class="tl1">Your name<input class="ti1" name="name" autocomplete="name" required maxlength="80" value="${e(had.name ?? "")}"></label><label class="tl1">Your work email<input class="ti1" type="email" name="email" autocomplete="email" required maxlength="160" value="${e(had.email ?? "")}"></label><label class="tl1">What you need help with (optional)<input class="ti1" name="note" maxlength="300" value="${e(had.note ?? "")}"></label><input class="tw1" name="web" tabindex="-1" autocomplete="off" aria-hidden="true"><input type="hidden" name="t" value="${e(t.stamp)}">${t.seen ? '<input type="hidden" name="v">' : ""}<button class="bt" type="submit">Send</button><div class="tg">${face(o.me)}<p>${t.seen ? `${e(o.me.first)} gets your name, your email and what you read here.` : `This goes to ${e(to)}.`}</p></div></form></div>${sentCard(o, t)}`;
}

/** The same small window once it is sent: the form's answer leads back to the page at #sent, so this needs no script either. */
const sentCard = (o: Own, t: Talk) =>
  `<div class="mpf mpt" id="sent" role="dialog" aria-modal="true" aria-labelledby="mps-h" lang="en"><a class="tx" href="#" tabindex="-1" aria-label="Close"></a><div class="tf ts" style="${ownVars(o)}"><a class="tc" href="#" aria-label="Close">×</a>${face(o.me)}<h2 class="h h2" id="mps-h">${esc(o.me.first)} has your message</h2>${t.book ? `<a class="bt" data-m="book" href="${esc(safeHref(t.book))}" rel="noopener">Pick a time</a>` : ""}<a class="${t.book ? "nl" : "bt"}" href="#">Back to the page</a></div></div>`;

/* ---------- the page ---------- */

const quoteCls = (t: string) => (t.length > 220 ? " sm" : t.length > 90 ? " md" : "");
const cols = (n: number, max: number) => Math.max(1, Math.min(n, max));

function chartHtml(c: NonNullable<SeamDoc["chart"]>, sm = c.rows.length > 7): string {
  if (c.kind === "share")
    return `<div class="sh"><div class="ky">${(c.keys ?? []).map((k, i) => `<span><i class="k${i}"></i>${esc(k)}</span>`).join("")}</div>${c.rows
      .map((r) => `<div class="sr"><span>${esc(r.l)}</span><div class="sb" role="img" aria-label="${esc(`${r.l}: ${c.keys?.[0]} ${r.p}%, ${c.keys?.[1]} ${Math.round((100 - r.p) * 10) / 10}%`)}">${r.p > 0 ? `<i class="k0" style="--w:${f2(r.p / 100)}">${r.p >= 12 ? `${r.p}%` : ""}</i>` : ""}${r.p < 100 ? `<i class="k1" style="--w:${f2(1 - r.p / 100)}">${r.p <= 88 ? `${Math.round((100 - r.p) * 10) / 10}%` : ""}</i>` : ""}</div></div>`)
      .join("")}</div>`;
  const last = c.rows.length - 1;
  return `<div class="ch${sm ? " mn" : ""}" style="--k:${c.rows.length}">${c.rows.map((r, i) => `<div class="cb${r.on ? " on" : ""}${sm && i && i !== last && i !== c.at ? " q0" : ""}"><b>${esc(r.t)}</b><i style="--h:${r.p.toFixed(3)}"></i><small>${esc(r.l)}</small></div>`).join("")}</div>${c.mark ? `<p class="src">${esc(c.mark)}</p>` : ""}`;
}

/** One case study's colors. */
export const inkVars = ({ ink: i }: Pick<SeamDoc, "ink">) =>
  `--ink:${i.ink};--dp:${i.deep};--br:${i.bar};--ob:${i.onBar};--on:${contrastOf(i.bar, i.deep) >= 4.5 ? i.bar : "#ffffff"};--pl:${i.pale};--dm:${i.dim};--di:${i.dimInk};--dn:${i.dimNum};--qt:${mix(i.ink, "#ffffff", 0.24)};--ln:${mix(i.ink, "#ffffff", 0.72)}`;
export function seamOfDoc(d: SeamDoc, o: { rows?: number; tile?: boolean; src?: boolean } = {}): string {
  const rows = d.rows.slice(0, o.rows ?? 9);
  if (!rows.length && !d.words) return "";
  const words = d.words && !(o.tile && rows.length) ? `<div class="r2 wd"><div class="a"><p>${esc(d.words[0])}</p></div><div class="z"><p>${esc(d.words[1])}</p></div></div>` : "";
  return `<section class="sp${o.tile ? " tb" : ""}" aria-label="Before and after"><div class="r2 dt"><p class="a">${esc(d.from)}</p><p class="z">${esc(d.to)}</p></div>${words}${bars(rows, rows.length === 1, o.tile)}${d.src && o.src ? `<div class="r2 src"><p class="a">${esc(d.src)}</p><p class="z"></p></div>` : ""}</section>`;
}

export function seamPage(d: SeamDoc, a: PageAsk): PageOut {
  const i = d.ink;
  const vars = `${ownVars(d)};${inkVars(d)}`;
  const e = esc;
  const line = [d.role, d.span].filter(Boolean);
  const header = a.home ? "" : barOfPage(d, a, a.all ? `<a class="nl" href="${e(a.all)}">All case studies</a>` : "", false);
  // Without a company the member's face and name are at the top already.
  const beside = !d.company && !a.home ? `<div class="per"><span>${line.map((x, k) => (k ? `<span class="s">${e(x)}</span>` : `<b>${e(x)}</b>`)).join("")}</span></div>` : person(d.me, line[0] ?? "", line[1] ?? "");
  const top = `<div class="top"><div><p class="cl">${d.logo ? `<img src="${e(d.logo)}" alt="">` : ""}${e(d.client)}</p><h1 class="h h1${d.head.length > 60 ? " lg" : ""}">${e(d.head)}</h1></div>${line.length || d.company || a.home ? beside : ""}</div>`;
  const seam = seamOfDoc(d, { src: true });
  const sit = d.sit ? `<section class="sec two"><h2 class="h h2">The situation</h2><p class="ld">${e(d.sit)}</p></section>` : "";
  const did = d.steps.length || d.owned.length || d.built
    ? `<section class="sec">${d.built ? `<div class="two"><h2 class="h h2">What ${e(d.me.first)} did</h2><p class="ld">${e(d.built)}</p></div>` : `<h2 class="h h2">What ${e(d.me.first)} did</h2>`}${
        d.steps.length ? `<ol class="tl${d.steps.length > 5 ? " mx" : ""}" style="--k:${cols(d.steps.length, 5)}">${d.steps.map((s, k) => `<li class="st" style="background:${i.steps[k].bg};color:${i.steps[k].fg}"><b>${e(s.d)}</b><span>${e(s.what)}</span></li>`).join("")}</ol>` : ""
      }${d.owned.length ? `<div class="did" style="--k:${d.owned.length === 4 ? 2 : cols(d.owned.length, 3)}">${d.owned.map((o) => `<div><h3 class="h h3">${e(o.name)}</h3>${o.detail ? `<p class="t">${e(o.detail)}</p>` : ""}</div>`).join("")}</div>` : ""}</section>`
    : "";
  const chart = d.chart ? `<section class="pic"><h2 class="h h2">${e(d.chart.title)}</h2><div>${chartHtml(d.chart)}</div></section>` : "";
  const still = d.still.length ? `<section class="sec two"><h2 class="h h2">Still in use</h2><ul class="kp">${d.still.map((x) => `<li class="it">${e(x)}</li>`).join("")}</ul></section>` : "";
  const by = (q: { by: string }) => (q.by ? `<cite class="wo">${e(q.by)}</cite>` : "");
  const quotes = d.quotes.length ? `<section class="sec q${d.quotes.length > 1 ? "" : " one"}"><blockquote><p class="h qb${quoteCls(d.quotes[0].text)}">“${e(d.quotes[0].text)}”</p>${by(d.quotes[0])}</blockquote>${d.quotes[1] ? `<blockquote class="q2"><p>“${e(d.quotes[1].text)}”</p>${by(d.quotes[1])}</blockquote>` : ""}</section>` : "";
  const facts = d.facts.length ? `<div class="fx" style="--k:${cols(d.facts.length, 4)}">${d.facts.map((f) => `<div><b>${e(f.k)}</b>${f.href ? `<a class="v" href="${e(f.href)}" rel="noopener">${e(f.v)}</a>` : `<span class="v">${e(f.v)}</span>`}</div>`).join("")}</div>` : "";
  const band = `<section class="by"><div class="g">${a.home || !d.company ? "" : `<p class="co">${brandOf(d, true)}</p>`}<h2 class="h h2">${e(a.pitch)}</h2><div class="pp">${[d.me, ...d.team].map((w) => person(w)).join("")}</div></div><div class="ac">${talkButton(d, a.talk) || siteButton(d, a.home)}<a class="bt se" data-m="pdf" href="${e(safeHref(a.pdf))}">Download the PDF</a></div></section>`;
  const foot = footOf(`Published ${dayWords(a.published)}`, a.report);
  const who = d.company ? `${d.me.name}, ${d.company.name}` : d.me.name;
  const about = clip([d.words ? `${d.words[0]}. ${d.words[1]}.` : "", ...d.rows.slice(0, 2).map((r) => (r.before ? `${r.k} from ${r.before} to ${r.after}.` : `${r.k} ${r.after}.`)), `By ${who}.`].filter(Boolean).join(" "), 300);
  return {
    title: `${d.head} | ${who}`,
    about,
    css: sheet(d.letters, !a.home) + fontFaces(d.letters, a.font, !a.home),
    body: `<div class="mpf" data-mpf="case" lang="en"><article class="in" style="${vars}">${header}${top}${seam}${sit}${did}${chart}${still}${quotes}${facts}${band}${foot}</article></div>${a.talk ? talkForm(d, a.talk) : ""}`,
    data: articleData(d, a, about),
  };
}
export const clip = (x: string, n: number) => (x.length <= n ? x : `${x.slice(0, x.lastIndexOf(" ", n - 1))}…`);
export const dayWords = (at: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(Date.parse(at));

/** The member as schema.org has a person. No email: the page's own link is how to reach them. */
export const personData = (o: Own, id: string) => ({
  "@type": "Person",
  "@id": id,
  name: o.me.name,
  ...(o.me.title ? { jobTitle: o.me.title } : {}),
  ...(o.company ? { worksFor: { "@type": "Organization", name: o.company.name, ...(o.company.site ? { url: `https://${o.company.site}` } : {}) } } : {}),
});
function articleData(d: SeamDoc, a: PageAsk, about: string) {
  const root = a.all ?? a.url;
  const me = `${root}#person`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Article", "@id": `${a.url}#article`, headline: d.head, description: about, url: a.url, mainEntityOfPage: a.url, datePublished: a.published, dateModified: a.updated, author: { "@id": me }, ...(d.company ? { publisher: { "@type": "Organization", name: d.company.name, ...(d.company.site ? { url: `https://${d.company.site}` } : {}) } } : {}), about: { "@type": "Organization", name: d.client, ...(d.named ? (d.facts.find((f) => f.href) ? { url: d.facts.find((f) => f.href)!.href } : {}) : {}) } },
      { "@type": "ProfilePage", "@id": `${root}#profile`, url: root, mainEntity: { "@id": me } },
      personData(d, me),
    ],
  };
}

export { pitchOf };

/** A whole document, for Merlin's own address. */
export function wholePage(p: PageOut, o: { url: string; picture: string; icon?: string; index: boolean; script?: string }): string {
  const e = esc;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(p.title)}</title><meta name="description" content="${e(p.about)}">${o.index ? `<link rel="canonical" href="${e(o.url)}">` : '<meta name="robots" content="noindex">'}<meta property="og:type" content="article"><meta property="og:title" content="${e(p.title)}"><meta property="og:description" content="${e(p.about)}"><meta property="og:url" content="${e(o.url)}"><meta property="og:image" content="${e(o.picture)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><style>body{margin:0;background:#fff}${p.css}</style><script type="application/ld+json">${inScript(p.data)}</script></head><body>${p.body}${o.script ?? ""}</body></html>`;
}
