"use client";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import type {hiringCompany,readHiringFeed} from "@/lib/table";

type Listing = NonNullable<Awaited<ReturnType<typeof readHiringFeed>>>["items"][number];
type RecordView = NonNullable<Awaited<ReturnType<typeof hiringCompany>>>;
export function CompanyDrawer({row,member,close,remember}:{
  row:Listing; member:string; close:()=>void; remember:()=>void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [detail,setDetail]=useState<RecordView|null>(null);
  const [retry,setRetry]=useState(0);
  const [failure,setFailure]=useState("");
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    const ctrl=new AbortController();
    let active=true;
    const timer=setTimeout(()=>ctrl.abort(),8000);
    async function read() {
      try {
        const q=new URLSearchParams({feed:"1",companyDetail:row.company,opening:row.id});
        const r=await fetch("/api/table?"+q,{cache:"no-store",signal:ctrl.signal});
        if (!active) return;
        if (r.status===401) { location.replace("/"); return; }
        if (r.status===409) {setFailure("This opening may have changed. Refresh Hiring now to check it.");return;}
        if (!r.ok) throw Error();
        const data:RecordView=await r.json();
        if (!active) return;
        if (data.member!==member) { location.reload(); return; }
        if (data.company!==row.company || data.role!==row.id) throw Error();
        setDetail(data);
      } catch {
        if (active) setFailure("Company details couldn’t load. Your place in the list is saved.");
      } finally {clearTimeout(timer);}
    }
    void read();
    return ()=>{active=false;clearTimeout(timer);ctrl.abort();};
  },[row,member,retry]);
  const locked=detail?.locked ?? row.locked;
  const name=detail ? detail.name || detail.industry || "Company details" : row.label;
  return <dialog ref={dialog} className="role-panel" aria-labelledby="detail-name"
    onCancel={e=>{e.preventDefault();close();}}
    onClick={e=>{if(e.target===dialog.current)close();}}>
    <article>
      <div className="panel-tools"><span>HIRING NOW</span><button type="button" onClick={close} aria-label="Close company">Close ×</button></div>
      <h2 id="detail-name">{name}</h2>
      <p>{[detail?.name && detail.industry,detail ? detail.location : row.location,locked && "Locked"].filter(Boolean).join(" · ")}</p>
      <div className="role-focus">
        <small>OPEN ROLE</small>
        <h3>{detail?.title ?? row.title}</h3>
        <div>{[detail ? detail.rate : row.rate,detail?.hours,detail?.date ?? row.date].filter(Boolean).join(" · ")}</div>
        {detail?.posting && <a href={detail.posting} rel="noreferrer" target="_blank">View job posting ↗</a>}
      </div>
      {failure ? <div role="alert"><p>{failure}</p><button onClick={()=>{setFailure("");setRetry(n=>n+1);}}>Try again</button></div> :
        !detail ? <p role="status">Loading company details…</p> :
        <div data-company={detail.company} data-opening={detail.role}>
          {detail.about && <p>{detail.about}</p>}
          {detail.website && <a href={detail.website} target="_blank" rel="noreferrer">Company website ↗</a>}
          <dl>{[["Employees",detail.employees],["Revenue",detail.revenue],["Open roles",detail.open],["Fractional hires",detail.hires]].map(([label,v])=>
            v!=null && <div key={label}><dt>{label}</dt><dd>{v}</dd></div>)}</dl>
          {detail.functions.length>0 && <p>Past hires in {detail.functions.join(", ")}.</p>}
          <h3>People and connections</h3>
          {detail.warm && <p>{detail.warm==="fellow" ? "A fractional in your network held a role here." : "Someone you know is connected to this company."}</p>}
          {detail.people.map((person,i)=><p key={i}><strong>{person.name}</strong>{person.title && " · "+person.title}</p>)}
          {!detail.people.length && !detail.warm && <p>{locked ? "Open the record to review unlock options." : "Check the full record for more ways in."}</p>}
        </div>}
      <a className="record-link" href={"/?c="+encodeURIComponent(row.company)+"#hiring-feed"} onClick={event=>{
        if (event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        remember();
        // Replace the temporary drawer entry so Back lands on the list once.
        location.replace(event.currentTarget.href);
      }}>Open full company record →</a>
    </article>
  </dialog>;
}
