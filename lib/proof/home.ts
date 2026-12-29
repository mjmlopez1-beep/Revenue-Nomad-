/**
 * The Proof page: the member, and every case study they made public, each with its own before and after. The same page whatever there is
 * to show: one case study is told in full, two or three get room of their own, more become a list a reader can narrow. Pure: HTML like ./html.ts,
 * and the list narrows with styles alone, so it works where a website takes no script.
 */
import { barOf } from "./colors";
import { clip, brandOf, dayWords, esc, f2, face, fit, inkVars, ownVars, personData, seamOfDoc, type PageOut } from "./html";
import type { Own, SeamDoc } from "./seam";
import { fontFaces, scoped, sheet } from "./style";

export interface HomeItem {
  doc: SeamDoc;
  url: string;
  /** What a reader can narrow by. Never says who a hidden client is. */
  industry: string;
  problem: string;
}
/** Their Revenue Nomad profile, once they turned it on: nothing of it is here otherwise. */
export interface Nomad {
  url: string;
  count: number;
  logo: string;
  quotes: { text: string; by: string }[];
}
export interface HomeDoc extends Own {
  head: string;
  close: string;
  items: HomeItem[];
  rn: Nomad | null;
}
export interface HomeAsk {
  url: string;
  talk: string;
  updated: string;
  report?: string;
  home?: boolean;
  font: (file: string) => string;
}

const RULES = `
.he{padding:clamp(30px,calc(4.2*var(--c)),66px) var(--p) clamp(34px,calc(4.4*var(--c)),70px);display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,calc(23*var(--c)));gap:calc(5*var(--c));align-items:end}.he .h1{font-size:clamp(40px,calc(6.1*var(--c)),98px);line-height:.98;color:var(--mc)}.he.lg .h1{font-size:clamp(34px,calc(4.7*var(--c)),75px)}
.he .fc{width:132px;height:132px;font-size:42px;margin-bottom:20px}.he .nm{display:block;font-size:25px;letter-spacing:-.02em;font-weight:680;line-height:1.2}.he .jt{margin-bottom:20px;font-size:19px}
.lt{padding:36px var(--p) 34px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:40px;align-items:end}.lt .h2{font-size:clamp(34px,calc(3.9*var(--c)),62px);line-height:1.01;max-width:15em}.lt .cl,.ti .cl{margin-bottom:18px;font-size:20px}
.go{display:inline-flex;gap:9px;align-items:center;font-weight:650;font-size:19px;color:var(--ink);text-decoration:none;white-space:nowrap}.go:after{content:"\\2192";font-weight:500}.go:hover{text-decoration:underline}.go:focus-visible,.ch:has(:focus-visible){outline:3px solid var(--mc);outline-offset:3px}
.sp.tb{padding:20px 0 22px}.sp.tb .r2 .a,.sp.tb .r2 .z{padding-left:20px;padding-right:20px}.sp.tb .r2.nb .a,.sp.tb .r2.nb .z{padding:0}.sp.tb .dt{font-size:17px}.sp.tb .lb{font-size:16px}.sp.tb .wd{font-size:clamp(21px,calc(1.9*var(--c)),30px)}
.tw{display:grid;grid-template-columns:1fr 1fr}.ti{padding:64px var(--p) 0;display:flex;flex-direction:column;min-width:0}.tw .ti+.ti{border-left:1px solid var(--ln)}.ti .h2{font-size:clamp(32px,calc(3.05*var(--c)),49px);line-height:1.04;margin-bottom:30px;flex:1}.ti .sp{margin:0 calc(-1*var(--p))}.ti .tq{font-size:25px;line-height:1.3;letter-spacing:-.015em;font-weight:560;margin-top:30px;min-height:4.4em}.ti .tq .wo{font-size:17px;font-weight:400;letter-spacing:0;margin-top:10px;color:var(--qt)}.ti .go{margin-top:24px}
.fi{padding:0 var(--p) 44px;display:grid;gap:14px}.fi .h2{margin-bottom:14px;color:var(--mc)}.fi .fr{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.fi .fn{width:112px;font-size:18px;font-weight:600;color:#4A5F57}.ch{position:relative;border:1.5px solid #B7C1D6;border-radius:99px;padding:9px 20px;font-size:18px;font-weight:580;color:var(--mc);line-height:1.3;cursor:pointer}.ch input{position:absolute;opacity:0;inset:0;width:100%;height:100%;cursor:pointer}.ch:has(:checked){background:var(--mc);border-color:var(--mc);color:var(--mo)}
.ls{list-style:none;margin-top:64px;border-top:1px solid #D5DDD9}.ro{position:relative;display:grid;grid-template-columns:27.8% 22.2% 22.2% minmax(0,1fr);min-height:158px;border-bottom:1px solid #D5DDD9;align-items:center}.ro .ab{padding:20px 20px 20px var(--p);min-width:0}.ro .cl{font-size:17px;margin-bottom:9px}.ro .cl img{height:24px}.ro .h3{font-size:clamp(21px,calc(1.8*var(--c)),29px);line-height:1.08;margin:0;letter-spacing:-.03em}.ro .h3 a{color:inherit;text-decoration:none}.ro .h3 a:after{content:"";position:absolute;inset:0}.ro:hover .h3 a{text-decoration:underline}
.ro .a,.ro .z{position:relative;align-self:stretch}.ro i{position:absolute;top:26px;bottom:26px;display:block;width:calc(var(--w)*94%)}.ro .a i{right:0;background:var(--rd)}.ro .z i{left:0;background:var(--rb)}.ro .nu{position:absolute;top:50%;transform:translateY(-50%);line-height:1;letter-spacing:-.055em;font-weight:720;white-space:nowrap;font-size:calc(var(--n)*var(--c))}.ro .a .nu{right:calc(var(--g)*var(--c));color:var(--dn)}.ro .z .nu{left:calc(var(--g)*var(--c));color:var(--ro)}.ro .z .nu.o{color:var(--mc)}
.ro .ws{position:absolute;top:26px;bottom:26px;display:flex;align-items:center;font-size:clamp(17px,calc(1.5*var(--c)),23px);letter-spacing:-.02em;line-height:1.18;font-weight:640;padding:0 20px;width:94%}.ro .a .ws{right:0;text-align:right;justify-content:flex-end;color:var(--dn)}.ro .z .ws{left:0;color:var(--ro)}
.kk{font-size:17px;line-height:1.4;color:#3B5048;padding:0 var(--p) 0 36px}.kk strong{display:block;font-weight:650;color:#0F2A22;font-size:19px}
.rn{margin-top:clamp(56px,calc(7*var(--c)),112px);background:var(--mw);padding:clamp(44px,calc(5*var(--c)),80px) var(--p);display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) minmax(0,1fr);gap:calc(3.9*var(--c));color:var(--mc)}.rn.o1{grid-template-columns:1fr 1fr}.rn .rl{height:52px;width:auto;display:block;border-radius:12px}.rn .h2{font-size:clamp(32px,calc(2.8*var(--c)),45px);margin:22px 0}.rn .go{color:var(--mc)}.rn .rq{border-top:4px solid var(--mc);padding-top:22px;font-size:clamp(23px,calc(1.9*var(--c)),30px);line-height:1.27;letter-spacing:-.02em;font-weight:580}.rn .wo{font-size:17px;font-weight:400;letter-spacing:0;margin-top:16px}.rn+.by{margin-top:0}
@container mpf (max-width:759px){.he{grid-template-columns:1fr;gap:26px}.he .pr{display:grid;grid-template-columns:72px 1fr;gap:0 14px;align-items:center}.he .fc{width:72px;height:72px;font-size:24px;margin:0}.he .nm{font-size:20px}.he .jt{font-size:16px;margin:0}.he .bt{grid-column:1/3;margin-top:18px;padding:15px;font-size:18px}
.lt{padding-top:24px;padding-bottom:20px;grid-template-columns:1fr;gap:18px}.tw{grid-template-columns:1fr}.tw .ti+.ti{border:0}.ti{padding-top:44px}.ti .h2{margin-bottom:20px}.ti .tq{font-size:21px;min-height:0;margin-top:20px}.fi .fn{width:100%}.ch{font-size:16px;padding:8px 15px}
.ls{margin-top:44px}.ro{grid-template-columns:1fr 1fr;padding-bottom:18px}.ro .ab,.ro .kk{grid-column:1/3;padding:20px var(--p) 12px}.ro .kk{padding:12px var(--p) 0}.ro .a,.ro .z{height:calc(21*var(--c))}.ro i,.ro .ws{top:0;bottom:0}.ro .nu{font-size:calc(var(--m)*var(--c))}.ro .a .nu{right:calc(var(--gp,3.6)*var(--c))}.ro .z .nu{left:calc(var(--gp,3.6)*var(--c));color:var(--ro)}.ro .z .nu.u{color:var(--mc)}.ro .z .nu.o:not(.u){color:var(--ro)}
.rn,.rn.o1{grid-template-columns:1fr;gap:30px}}
@media print{.fi{display:none}}`;

const logo = (d: SeamDoc) => (d.logo ? `<img src="${esc(d.logo)}" alt="">` : "");
const link = (x: HomeItem, words = "Read the case study") => `<a class="go" data-m="case" href="${esc(x.url)}">${words}</a>`;
const tags = (x: HomeItem, o: { i: string[]; p: string[] }) => [o.i.length ? `fi${o.i.indexOf(x.industry)}` : "", o.p.length ? `fp${o.p.indexOf(x.problem)}` : ""].filter(Boolean).join(" ");

function lead(x: HomeItem, rows: number, cls = ""): string {
  const d = x.doc;
  return `<section class="${cls}" style="${inkVars(d)};color:var(--ink)"><div class="lt"><div><p class="cl">${logo(d)}${esc(d.client)}</p><h2 class="h h2">${esc(d.head)}</h2></div>${link(x)}</div>${seamOfDoc(d, { rows })}</section>`;
}
function tile(x: HomeItem): string {
  const d = x.doc;
  const q = d.quotes[0];
  return `<section class="ti" style="${inkVars(d)};color:var(--ink)"><p class="cl">${logo(d)}${esc(d.client)}</p><h2 class="h h2">${esc(d.head)}</h2>${seamOfDoc(d, { rows: 1, tile: true })}<blockquote class="tq">${q ? `<p>“${esc(clip(q.text, 160))}”</p>${q.by ? `<cite class="wo">${esc(q.by)}</cite>` : ""}` : ""}</blockquote>${link(x)}</section>`;
}
function num(side: "a" | "z", v: string, w: number): string {
  if (!v) return `<div class="${side}"></div>`;
  const [d, p] = [fit(v, w, 4, 1.3, 22), fit(v, w, 13, 3.6)];
  return `<div class="${side}"><i style="--w:${f2(w)}"></i><b class="nu${d.out ? " o" : ""}${p.out ? " u" : ""}" style="--n:${f2(d.n)};--m:${f2(p.n)};--g:${f2(d.out ? w * 20.9 + 0.8 : 1.3)}${p.out ? `;--gp:${f2(w * 47 + 2.2)}` : ""}">${esc(v)}</b></div>`;
}
function row(x: HomeItem, cls: string): string {
  const d = x.doc;
  const r = d.rows[0];
  const both = r
    ? `${num("a", r.before, r.bw ?? 1)}${num("z", r.after, r.aw ?? 1)}`
    : d.words
      ? `<div class="a"><i style="--w:1"></i><b class="ws">${esc(d.words[0])}</b></div><div class="z"><i style="--w:1"></i><b class="ws">${esc(d.words[1])}</b></div>`
      : `<div class="a"></div><div class="z"></div>`;
  const when = [r?.bd ?? d.from, r?.ad ?? d.to].filter((y) => !/^(Before|After)$/.test(y)).join(" to ");
  return `<li class="ro ${cls}"><div class="ab"><p class="cl">${logo(d)}${esc(x.industry || d.client)}</p><h3 class="h h3"><a data-m="case" href="${esc(x.url)}">${esc(d.head)}</a></h3></div>${both}<div class="kk">${r ? `<strong>${esc(r.k)}</strong>` : ""}${esc(when)}</div></li>`;
}

/** What there is to narrow by, or nothing: more than three case studies, and two different answers. */
export function finds(items: HomeItem[]): { i: string[]; p: string[] } {
  const of = (k: "industry" | "problem") => {
    const all = [...new Set(items.map((x) => x[k]).filter(Boolean))];
    return items.length > 3 && all.length > 1 ? all : [];
  };
  return { i: of("industry"), p: of("problem") };
}
function finder(f: { i: string[]; p: string[] }): string {
  const line = (k: "i" | "p", name: string) =>
    f[k].length ? `<div class="fr" role="radiogroup" aria-label="${name}"><span class="fn">${name}</span>${["All", ...f[k]].map((x, n) => `<label class="ch"><input type="radio" name="mpf-${k}" class="r${k}${n - 1}"${n ? "" : " checked"}>${esc(x)}</label>`).join("")}</div>` : "";
  return f.i.length || f.p.length ? `<section class="fi"><h2 class="h h2">Find a company like yours</h2>${line("i", "Industry")}${line("p", "Problem")}</section>` : "";
}

export function homePage(d: HomeDoc, a: HomeAsk): PageOut {
  const e = esc;
  const n = d.items.length;
  const f = finds(d.items);
  const talk = /^(https?:\/\/|mailto:)/i.test(a.talk) ? a.talk : "#";
  const site = d.company?.site ?? "";
  const header = a.home ? "" : `<header class="bar">${site ? `<a class="co" href="https://${e(site)}">${brandOf(d, false)}</a><a class="nl" href="https://${e(site)}">${e(site)}</a>` : `<span class="co">${brandOf(d, false)}</span>`}</header>`;
  const top = `<div class="he${d.head.length > 70 ? " lg" : ""}"><h1 class="h h1">${e(d.head)}</h1><div class="pr">${face(d.me)}<div><b class="nm">${e(d.me.name)}</b>${d.me.title ? `<p class="jt">${e(d.me.title)}</p>` : '<p class="jt"></p>'}</div><a class="bt" data-m="talk" href="${e(talk)}">Talk to ${e(d.me.first)}</a></div></div>`;
  const [one, ...rest] = d.items;
  const more = !rest.length ? "" : n === 2 ? lead(rest[0], 1) : n === 3 ? `<div class="tw">${rest.map(tile).join("")}</div>` : `<ul class="ls">${rest.map((x) => row(x, tags(x, f))).join("")}</ul>`;
  const o = one?.doc;
  const alone =
    n === 1 && o
      ? `<div style="${inkVars(o)};color:var(--ink)">${o.owned.length ? `<div class="sec"><div class="did" style="--k:${Math.min(3, o.owned.length)};margin-top:0">${o.owned.map((x) => `<div><h3 class="h h3">${e(x.name)}</h3><p class="t">${e(x.detail)}</p></div>`).join("")}</div></div>` : ""}${o.quotes[0] ? `<section class="sec q one"><blockquote><p class="h qb${o.quotes[0].text.length > 220 ? " sm" : o.quotes[0].text.length > 90 ? " md" : ""}">“${e(o.quotes[0].text)}”</p>${o.quotes[0].by ? `<cite class="wo">${e(o.quotes[0].by)}</cite>` : ""}</blockquote></section>` : ""}</div>`
      : "";
  const r = d.rn;
  const rn = r ? `<section class="rn${r.quotes.length === 1 ? " o1" : ""}"><div><img class="rl" src="${e(r.logo)}" alt="Revenue Nomad"><h2 class="h h2">${r.count} client ${r.count === 1 ? "review" : "reviews"} on Revenue Nomad</h2><a class="go" href="${e(r.url)}" rel="noopener">See the profile</a></div>${r.quotes.slice(0, 2).map((q) => `<blockquote class="rq"><p>“${e(q.text)}”</p>${q.by ? `<cite class="wo">${e(q.by)}</cite>` : ""}</blockquote>`).join("")}</section>` : "";
  const band = `<section class="by"><div class="g">${a.home || !d.company ? "" : `<p class="co">${brandOf(d, true)}</p>`}<h2 class="h h2">${e(d.close)}</h2></div><div class="ac"><a class="bt" data-m="talk" href="${e(talk)}">Talk to ${e(d.me.first)}</a>${a.home || !site ? "" : `<a class="bt se" href="https://${e(site)}">Visit ${e(site)}</a>`}</div></section>`;
  const foot = a.home ? "" : `<footer class="ft"><span class="g">Updated ${e(dayWords(a.updated))}</span><span>Made with Merlin</span>${a.report ? `<a class="fl" href="${e(a.report)}" rel="nofollow">Report this page</a>` : ""}</footer>`;
  const rb = barOf(d.colors);
  const who = d.company ? `${d.me.name}, ${d.company.name}` : d.me.name;
  const about = clip(`${d.head}. ${n === 1 ? "One case study" : `${n} case studies`} by ${who}.`, 300);
  const hide = (k: "i" | "p") => f[k].map((_, x) => `.in:has(.r${k}${x}:checked) .f${k}:not(.f${k}${x}){display:none}`).join("");
  const css = `${RULES}${hide("i").replace(/\.fi:not/g, ".fc0:not")}${hide("p").replace(/\.fp:not/g, ".fc0:not")}`;
  const mine = `${a.url}#person`;
  return {
    title: `${d.head} | ${who}`,
    about,
    css: sheet(d.letters, !a.home) + scoped(css) + fontFaces(d.letters, a.font, !a.home),
    body: `<div class="mpf" data-mpf="proof" lang="en"><div class="in" style="${ownVars(d)};--ink:#10261f;--br:${d.colors.a};--qt:#3B5048;--ln:#D5DDD9;--rd:${d.colors.dim};--dn:${d.colors.dimNum};--rb:${rb.bg};--ro:${rb.fg}">${header}${top}${finder(f)}${one ? lead(one, n === 1 ? 3 : 1, f.i.length || f.p.length ? `fc0 ${tags(one, f)}` : "") : ""}${alone}${more.replace(/class="ro /g, 'class="ro fc0 ')}${rn}${band}${foot}</div></div>`,
    data: {
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "ProfilePage", "@id": `${a.url}#profile`, url: a.url, name: d.head, dateModified: a.updated, mainEntity: { "@id": mine } },
        personData(d, mine),
        { "@type": "ItemList", itemListElement: d.items.map((x, k) => ({ "@type": "ListItem", position: k + 1, url: x.url, name: x.doc.head })) },
      ],
    },
  };
}
