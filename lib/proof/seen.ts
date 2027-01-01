/**
 * What a public page tells Merlin about being read (RN_PROOF_TRACK, with RN_LOOK_HOME; the rest is lib/visitors/proofVisits.ts): that it
 * was opened, for how many seconds it was on the screen, a press on Talk or on the PDF, and that it was left.
 *
 * The visit has an id made here and kept only in the page. It goes along on the page's own links (?v=, taken off the address bar at
 * once) and in the form, so one visit stays one over a few pages. Nothing is stored in the browser. A browser that asks not to be
 * tracked runs none of this: the server leaves the script out too.
 */
import { parseOwn } from "../ownKeys";
import { lookHomeOn } from "../visitors/env";
import { proofTrackOn } from "./flag";

export const recordsOn = (): boolean => proofTrackOn() && lookHomeOn();
export const VISIT = /^[A-Za-z0-9_-]{16,40}$/;
export const SEEN_MAX = 300;
export const WHAT = ["opened", "seconds", "pressed", "pdf", "left"] as const;
export interface Seen {
  visit: string;
  what: (typeof WHAT)[number];
  n?: number;
  zone: string;
}
export function seenOf(text: string | null): Seen | null {
  let x: Record<string, unknown>;
  try {
    x = parseOwn(text ?? "");
  } catch {
    return null;
  }
  if (!x || typeof x !== "object" || typeof x.v !== "string" || !VISIT.test(x.v) || !WHAT.includes(x.w as Seen["what"])) return null;
  const n = Number(x.n);
  return { visit: x.v, what: x.w as Seen["what"], ...(x.w === "seconds" && n > 0 && n <= 1800 ? { n } : {}), zone: typeof x.z === "string" ? x.z.slice(0, 60) : "" };
}

/** `to`: this page's own path with /seen. */
export const seenScript = (to: string): string =>
  `<script>${SCRIPT.replace("$TO", () => JSON.stringify(to).replace(/</g, "\\u003c"))}</script>`;
const SCRIPT = `(function(){var d=document,n=navigator;if(n.doNotTrack=="1"||n.globalPrivacyControl)return;
var u=new URL(location.href),v=u.searchParams.get("v")||"";
if(u.searchParams.has("v")){u.searchParams.delete("v");history.replaceState(null,"",u.pathname+u.search+u.hash)}
if(!/^[A-Za-z0-9_-]{16,40}$/.test(v)){var r=crypto.getRandomValues(new Uint8Array(16));v="";for(var i=0;i<16;i++)v+=(r[i]+256).toString(16).slice(1)}
var z="";try{z=Intl.DateTimeFormat().resolvedOptions().timeZone||""}catch(e){}
function say(w,k){try{fetch($TO,{method:"POST",keepalive:true,credentials:"same-origin",body:JSON.stringify({v:v,w:w,n:k,z:z})}).catch(function(){})}catch(e){}}
var on=0;function start(){if(!on&&d.visibilityState=="visible")on=Date.now()}
function count(){if(!on)return;var s=Math.round((Date.now()-on)/1000);if(s>0){say("seconds",Math.min(s,1800));on+=s*1000}}
function stop(){count();on=0}
say("opened");start();setInterval(count,15000);
d.addEventListener("visibilitychange",function(){d.visibilityState=="visible"?start():stop()});
addEventListener("pagehide",function(){stop();say("left")});
addEventListener("pageshow",function(e){if(e.persisted){say("opened");start()}});
d.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a");if(!a)return;var m=a.getAttribute("data-m");
if(m=="talk"){count();say("pressed");return}
if(m=="pdf"){say("pdf");return}
if(a.origin==location.origin&&a.getAttribute("href").charAt(0)!="#"&&!/\\/report$/.test(a.pathname)){var h=new URL(a.href);h.searchParams.set("v",v);a.href=h.href}},true);
d.addEventListener("submit",function(e){var f=e.target.elements&&e.target.elements.v;if(f){count();f.value=v}},true)})()`;
