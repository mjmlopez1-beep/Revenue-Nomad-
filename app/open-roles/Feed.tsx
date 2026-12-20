"use client";
import { useEffect, useRef, useState } from "react";
import type { feedAnswer } from "@/lib/feedAnswer";
import "./feed.css";
import {CompanyDrawer} from "./CompanyDrawer";
type Page = NonNullable<Awaited<ReturnType<typeof feedAnswer>>>;
const table = "/?v=hiring&t=seats&f=-&af=1&advanced=1";
export default function Feed() {
  const [page,setPage] = useState<Page|null>(null);
  const [error,setError] = useState(false);
  const [loading,setLoading] = useState(true);
  const [search,setSearch] = useState("");
  const [sort,setSort] = useState("newest");
  const [rate,setRate] = useState(false);
  const [selected,setSelected]=useState<string|null>(null);
  const trigger=useRef<HTMLAnchorElement|null>(null);
  const current=page?.items.find(r=>r.id===selected);
  useEffect(()=>{
    function sync() {
      const id=history.state?.hiringOpening;
      if (typeof id==="string" && location.hash==="#opening-"+id) setSelected(id);
      else {
        setSelected(null);
        trigger.current?.focus({preventScroll:true});
      }
    }
    window.addEventListener("popstate",sync);
    return ()=>window.removeEventListener("popstate",sync);
  },[]);
  function close() {
    setSelected(null);
    if (history.state?.hiringOpening===selected) history.back();
  }
  const busy = useRef(false);
  const back = useRef<{member:string; sort:string; rate:boolean; search:string; target:string; n:number}|null>(null);
  function remember(target:string) {
    if (!page) return;
    // Keep the user's controls and place in this history entry, never the results.
    const roleBack={member:page.member,sort,rate,search,target,n:page.items.length};
    history.replaceState({...history.state, roleBack},"");
    try { sessionStorage.setItem("rn_hiring_back", JSON.stringify(roleBack)); } catch {}
  }
  async function load(prev:Page|null, early?:Promise<Response|null>) {
    if (busy.current) return;
    busy.current=true;
    setLoading(true);
    setError(false);
    const ctrl = new AbortController();
    const timeout = setTimeout(()=>ctrl.abort(),12000);
    try {
      const after = prev?.items.at(-1)?.id;
      const r = await (early ?? fetch("/api/table?feed=1"+(after ? "&after="+encodeURIComponent(after) : ""),{cache:"no-store",signal:ctrl.signal}));
      if (r?.status === 409 || r?.status === 401) { location.replace(table); return; }
      if (!r?.ok) throw Error();
      const result:Page = await r.json();
      if (prev && result.member !== prev.member) { location.reload(); return; }
      const seen = new Set(prev?.items.map(r=>r.id));
      if (result.items.some(r=>seen.has(r.id))) { location.replace(table); return; }
      setPage({...result,items:[...(prev?.items ?? []),...result.items]});
    } catch { setError(true); }
    finally { clearTimeout(timeout);setLoading(false);busy.current=false; }
  }
  useEffect(()=>{
    const host = window as Window & {__roleFeed?:Promise<Response|null>};
    let saved = history.state?.roleBack;
    try {
      const raw = sessionStorage.getItem("rn_hiring_back");
      sessionStorage.removeItem("rn_hiring_back");
      if (!saved && raw && (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming)?.type === "back_forward") saved = JSON.parse(raw);
    } catch {}
    if (saved && typeof saved.target === "string" && typeof saved.search === "string" &&
        typeof saved.rate === "boolean" && Number.isInteger(saved.n) &&
        ["company","function","newest"].includes(saved.sort)) back.current = saved;
    void load(null,host.__roleFeed);
    delete host.__roleFeed;
    const restore = (e:PageTransitionEvent) => { if (e.persisted) location.reload(); };
    window.addEventListener("pageshow",restore);
    return ()=>window.removeEventListener("pageshow",restore);
  },[]);
  useEffect(()=>{
    const restore=back.current;
    if (!restore || !page || loading || error) return;
    if (restore.member!==page.member) {back.current=null;return;}
    if (page.more && page.items.length < Math.min(restore.n,500)) {void load(page);return;}
    back.current=null;
    setSearch(restore.search);
    setRate(restore.rate);
    setSort(restore.sort);
    requestAnimationFrame(()=>document.querySelector('[data-row="'+CSS.escape(restore.target)+'"]')?.scrollIntoView({block:"center"}));
  },[page,loading,error]);
  const q = search.toLowerCase().trim();
  const items = (page?.items ?? []).filter(r=>(!rate || r.rate) && (!q || [r.label,r.title,r.location,r.fn].join(" ").toLowerCase().includes(q)));
  if (sort==="company") items.sort((a,b)=>a.label.localeCompare(b.label));
  if (sort==="function") items.sort((a,b)=>(a.fn||"").localeCompare(b.fn||""));
  return <main className="open-feed">
    <nav aria-label="Workspace"><a href="/">Merlin</a><a href="/">Home</a><a href="/?p=pipeline">Pipeline</a><a href={table}>Full table &amp; alerts ↗</a></nav>
    <header><div>OPPORTUNITIES &nbsp; / &nbsp; ALL FUNCTIONS</div>
      <h1>Hiring now</h1><p>Explore open fractional roles. Open a company to see its hiring history and your connections.</p></header>
    <section aria-label="Filter loaded roles">
      <input type="search" placeholder="Search loaded roles" aria-label="Search loaded roles" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select aria-label="Sort loaded roles" value={sort} onChange={e=>setSort(e.target.value)}>
        <option value="newest">Newest first</option><option value="function">Function</option><option value="company">Company</option>
      </select>
      <button type="button" aria-pressed={rate} onClick={()=>setRate(!rate)}>Rate posted</button>
    </section>
    {page && <aside aria-live="polite">{items.length} of {page.items.length} loaded roles · <a href={table}>Filter all roles</a></aside>}
    <div aria-busy={loading}>{items.map(r=><a className="opening" aria-haspopup="dialog" onClick={e=>{
      if (e.button!==0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      e.preventDefault();
      trigger.current=e.currentTarget;
      // Store the list position on the list entry before pushing the drawer.
      remember(r.id);
      history.pushState({hiringOpening:r.id},"","#opening-"+r.id);
      setSelected(r.id);
    }} data-row={r.id} key={r.id} href={"/?c="+encodeURIComponent(r.company)+"#hiring-feed"}>
      <div><strong>{r.title}</strong><small>{r.label}{r.locked ? " · Locked" : ""}{r.location ? " · "+r.location : ""}</small></div>
      <span>{r.rate || r.fn}</span><time>{r.date}</time><b aria-hidden>→</b>
    </a>)}</div>
    {error && <p role="alert">These roles couldn’t load. Try again or <a href={table}>open the full table</a>.</p>}
    {loading ? <p role="status">Loading open roles…</p> : (error || page?.more) ?
      <button className="more" type="button" onClick={()=>void load(page)}>{error?"Try again":"Show more roles"}</button> : null}
    {page && !items.length && <p>No matches in these roles. <a href={table}>Search the full table</a></p>}
    {current && page && <CompanyDrawer key={current.id} row={current} member={page.member} close={close} remember={()=>remember(current.id)}/>}
  </main>;
}
