/**
 * The menu link on a website whose builder has no way to add one from outside (lib/site/webflow.ts): this script adds it when a page
 * opens. It copies the menu's own last plain link, look and all, and puts the copy after it, so before a button at the end. Written into
 * the website by its builder, so it asks Merlin for nothing and tells Merlin nothing about who is there.
 *
 * It leaves the page as it is when:
 *   there   the link is in the menu
 *   same    the menu has a Case studies of its own
 *   none    no menu, or two that could each be the main one
 *   full    the menu has no room on its line
 * Two menus with the same links (one for phones) both get it. A link inside a dropdown is never the one it copies.
 *
 * Only the member's own check says what it did: they open their website from Merlin with a code after the #, used once (./check.ts).
 */
export const LINK_WORDS = "Case studies";
/** Webflow takes no more for a script written into the page. */
export const SCRIPT_MAX = 2000;
export const OUTCOMES = ["added", "there", "same", "none", "full", "error"] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** A value in a script that may sit inside a page. */
const js = (s: string) => JSON.stringify(s).replace(/</g, "\\u003c");

export const menuScript = (o: { url: string; origin: string; words?: string }): string =>
  `(()=>{let d=document,U=${js(o.url)},T=${js(o.words ?? LINK_WORDS)},R="none",V=0,` +
  `q=(e,s)=>[...e.querySelectorAll(s)],t=e=>e.textContent.trim().toLowerCase(),y=e=>e.getBoundingClientRect().top|0,` +
  // A button: its name says so, or it has a ground of its own.
  `B=a=>/(^|[\\s_-])(button|btn|cta)/i.test(a.className)||!/^t|^rgba.*, 0\\)$/.test(getComputedStyle(a).backgroundColor),` +
  `go=()=>{try{let G=[];q(d,"header,nav,[role=navigation],[role=banner]").map(c=>q(c,"a[href]").map(a=>{` +
  `let x=t(a),i=a,p,g;if(!x||x[24]||a.closest("footer,main nav,li li,.w-dropdown"))return;` +
  `while((p=i.parentElement)!=c&&(!p.children[1]||p.tagName=="LI"))i=p;` +
  `g=G.find(g=>g.p==p)||(G.push(g={p,l:[],n:[]}),g);B(a)||g.l.includes(i)||(g.l.push(i),g.n.push(x))}));` +
  `G=G.filter(g=>g.l[1]).sort((a,b)=>b.l.length-a.l.length);let M=G[0],` +
  // The same menu again: two thirds of its words.
  `twin=g=>g.n.filter(x=>M.n.includes(x)).length*3>=M.n.length*2;` +
  `if(!M||G.some(g=>!g.l[M.l.length]&&g.l[M.l.length-1]&&!twin(g)))return;` +
  `G.filter(twin).map(g=>{let L=g.l,A=q(g.p,"a"),z=L[L.length-1],r=d.documentElement,h=g.p.offsetHeight,W=r.scrollWidth,n,a;` +
  `if(A.some(a=>a.href==U))return R="there";if(A.some(a=>t(a)==T.toLowerCase()))return R="same";` +
  `n=(L.filter(i=>!/w--current|aria-current/.test(i.outerHTML)).pop()||z).cloneNode(true);a=n.href?n:n.querySelector("a");` +
  `q(n,"ul").map(u=>u.remove());[n,...q(n,"*")].map(e=>{["id","data-w-id","aria-current","target"].map(k=>e.removeAttribute(k));e.classList.remove("w--current")});` +
  `a.href=U;while(a.children.length==1)a=a.children[0];a.textContent=T;z.after(n);` +
  `if(y(L[0])==y(z)&&(y(n)-y(z)>9||g.p.offsetHeight>h+9||r.scrollWidth>W))n.remove(),R=="added"||(R="full");else R="added",V=V||!!a.offsetWidth})}catch(e){R="error"}` +
  `finally{let c=/^#merlin=([\\w-]{20,})$/.exec(location.hash);c&&fetch(${js(`${o.origin}/api/integrations/site/seen`)},{method:"POST",credentials:"omit",body:JSON.stringify({c:c[1],r:R,v:V})}).catch(()=>{})}};` +
  `d.readyState=="loading"?d.addEventListener("DOMContentLoaded",go):go()})()`;
