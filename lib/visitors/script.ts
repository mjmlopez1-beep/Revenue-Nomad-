import type { SelfPage } from "./core";

/**
 * "Read your pricing" is said to a member, so a page is called that only when the first part of its address is pricing words and
 * nothing else: /our-rates is, and /interest-rates, /pricing-guide and /blog/how-this-generates-cash are not.
 */
const PRICE = "prices?|pricing|rates|packages|plans|fees";
const PRICING = new RegExp(`^/((my|our|services?|and)[-_])*(${PRICE})([-_](and|services?|list|page|${PRICE}))*(\\.html?)?(/|$)`);
const ABOUT = /^\/(about([-_](me|us))?|bio|(my|our)[-_]story)(\.html?)?(\/|$)/;

/** Nothing is asked or sent: the browser says not to be tracked, or the page is inside a frame on some other page. */
const LEAVE = (n: string, w: string): string => `${n}.globalPrivacyControl===true||${n}.doNotTrack==="1"||${w}.doNotTrack==="1"||${w}.top!==${w}.self`;

/**
 * What the line on a website loads (siteLine, below). The line asks for this file once the page has loaded, by adding
 *
 *   <script src="https://merlin.revenuenomad.com/api/visitors/script" data-site="v_..."></script>
 *
 * to it. The plain tag itself is the second choice, for a website that blocks scripts written in its pages: there the page's load
 * waits for Merlin's answer. This file sends the site's key, the browser's time zone and one word for the kind of page (or, with data-profiles="/operators/" on
 * Revenue Nomad, which profile), 3 seconds into a page someone is looking at. Never the page's address, the page before it, a
 * cookie or an id, and it stores nothing in the browser. With Global Privacy Control or Do Not Track on, it sends nothing. Nor does it
 * inside a frame: whoever is there is on another website. An error in it is never seen by the page.
 */
/** `test` (lookSiteEnv): a tab the member opened to test their website says so at once, by the one-time mark after the # of its address. */
export const visitorsScript = (origin: string, test = false): string =>
  `(function(){try{var d=document,n=navigator,s=d.currentScript,k=s&&s.getAttribute("data-site"),b=s&&s.getAttribute("data-profiles"),last="";` +
  `if(!k||${LEAVE("n", "window")}||n.webdriver)return;` +
  `var z="";try{z=Intl.DateTimeFormat().resolvedOptions().timeZone||""}catch(e){}` +
  `function send(${test ? "m" : ""}){try{var p=location.pathname.toLowerCase(),o={k:k,z:z};${test ? "if(m)o.m=m;" : ""}` +
  `if(b){if(p.indexOf(b)!==0)return;var x=p.slice(b.length).split("/")[0];if(!x)return;o.p=x}` +
  `else o.t=/^\\/?(index\\.html?)?$/.test(p)?"home":${PRICING}.test(p)?"pricing":${ABOUT}.test(p)?"about":"other";` +
  `fetch(${JSON.stringify(`${origin}/api/visitors`)},{method:"POST",body:JSON.stringify(o),credentials:"omit",referrerPolicy:"origin",keepalive:true}).catch(function(){})}catch(e){}}` +
  (test ? `if(!b){var h=/^#merlin=([A-Za-z0-9_-]{22,43})$/.exec(location.hash);if(h)send(h[1])}` : "") +
  `var at=0;setInterval(function(){try{if(location.pathname!==last){last=location.pathname;at=0}if(at<0||d.visibilityState!=="visible")return;at++;if(at>=3){at=-1;send()}}catch(e){}},1000)}catch(e){}})();`;

/** Links nobody is counted from: anything in the address but a campaign's own tags makes it someone's (a sign-in ?k=, an invite, a lead). */
const PLAIN_LINK = "^(utm_[a-z]+|src|gclid|gbraid|wbraid|fbclid|msclkid|li_fat_id)$";
/**
 * On Merlin's own public pages (app/SelfLine.tsx, RN_VISITORS_SELF), written into the page, so nothing more is loaded: 3 seconds into a
 * loaded page someone is looking at, the kind of page and the browser's time zone, once. The address is only read here, to leave out
 * personal links, and never sent. Signed in by then: nothing. Global Privacy Control or Do Not Track: "0" and nothing else.
 */
export const selfScript = (page: SelfPage): string =>
  `(function(){try{var d=document,n=navigator,ok=1,s=0;new URLSearchParams(location.search).forEach(function(v,k){if(!/${PLAIN_LINK}/.test(k))ok=0});if(!ok||n.webdriver||window.top!==window.self)return;` +
  `var t=setInterval(function(){try{if(d.readyState!=="complete"||d.visibilityState!=="visible"||++s<3)return;clearInterval(t);if(/(^|; )rn_in=/.test(d.cookie))return;` +
  `var no=n.globalPrivacyControl===true||n.doNotTrack==="1"||window.doNotTrack==="1",z="";try{z=Intl.DateTimeFormat().resolvedOptions().timeZone||""}catch(e){}` +
  `fetch("/api/visitors/self",{method:"POST",body:no?"0":JSON.stringify({t:"${page}",z:z}),credentials:"same-origin",referrerPolicy:"origin",keepalive:true}).catch(function(){})}catch(e){}},1000)}catch(e){}})();`;

/** Whose the line is. `profiles`: revenuenomad.com's, where only a fractional's own page counts. */
const lineFor = (key: string, profiles: boolean): [string, string][] => [["data-site", key], ...(profiles ? [["data-profiles", "/operators/"] as [string, string]] : [])];
/**
 * The line a website adds. It asks Merlin for the script only once the page has loaded. A plain script tag, async or not, holds up the
 * page's load event, and everything a site starts then, for as long as Merlin takes to answer. A browser that sends Do Not Track or
 * Global Privacy Control never asks Merlin for anything: the line looks first.
 */
export const siteLine = (origin: string, key: string, profiles = false): string =>
  `<script>(function(w,d,n){if(${LEAVE("n", "w")})return;function go(){setTimeout(function(){var s=d.createElement("script");s.src="${origin}/api/visitors/script";${lineFor(key, profiles).map(([k, v]) => `s.setAttribute("${k}","${v}");`).join("")}d.head.appendChild(s)},0)}d.readyState==="complete"?go():w.addEventListener("load",go)})(window,document,navigator)</script>`;
/** The second choice, for a website that runs no script written in its own pages (its content security policy wants a nonce): there the page waits for Merlin, and
 *  every browser asks for the file, one that sends Do Not Track too. The file itself then sends nothing. */
export const plainLine = (origin: string, key: string, profiles = false): string => `<script async src="${origin}/api/visitors/script" ${lineFor(key, profiles).map(([k, v]) => `${k}="${v}"`).join(" ")}></script>`;
