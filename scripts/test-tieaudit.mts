/**
 * Who the member really knows, end to end on made-up people (owner, Dec 23, 2026): one person's seats at several companies,
 * the network and the ways in agreeing, an unanswered invitation, a connection never in touch, a note already sent, and one
 * number for a company's ways in. The whole-table version is scripts/audit-ties.mts.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { tiesEnv, stateOf, ME, TOK, OTHER } from "./tiesWorld.mts";
const DAY=864e5,t0=Date.now(),iso=(n:number)=>new Date(t0-n*DAY).toISOString(),d=(n:number)=>iso(n).slice(0,10);
const facts={industry:"SaaS",businessModel:"B2B",motion:"Inside sales",customerSize:"Mid-market",hq:"Denver, CO",revenue:"$5M–$10M"};
const co=(id:string,name:string,emp:string)=>({id,fields:{name,website:id.replace(/_/g,"")+".example",...facts,employees:emp}});
const seat=(id:string,c:string,fn:string,op:string,x:any={},hk?:string)=>({id,companyId:c,verified:true,...(hk?{holderKey:hk}:{}),fields:{source:"Seat scan",operator:op,role:`Fractional ${fn} lead`,function:fn,type:"Fractional",...x}});
const boss=(id:string,c:string,name:string,title:string,x:any={})=>({id,companyId:c,fields:{name,title,relationship:"Decision maker",...x}});
const on={status:"Active",start:"2025-03",end:"Ongoing"},past={status:"Ended",start:"2022-01",end:"2023-06"};
const C:any[]=[],E:any[]=[],P:any[]=[];
const mk=(id:string,name:string,emp="51–200")=>{C.push(co(id,name,emp));P.push(boss("p"+id,id,`Bossy ${name.split(" ")[0]}ton`,"CEO"));return id;};
const kinds:[string,string,any][]=[["now","Marketing",on],["undated","Marketing",{}],["past","Marketing",past],["sameNow","Sales",on],["sameUndated","Sales",{}],["samePast","Sales",past]];
for(const grouped of [true,false]) for(const [k,fn,x] of kinds){const g=grouped?"g":"u";const id=`c_${g}${k.toLowerCase()}`;mk(id,`${grouped?"Grouply":"Splitly"}${k} Works`);E.push(seat("e"+id,id,fn,fn==="Sales"?`Sal ${grouped?"Grouper":"Splitter"}`:`Mara ${grouped?"Grouper":"Splitter"}`,x,grouped?(fn==="Sales"?"p_0b0b0b0b01":"p_0b0b0b0b02"):undefined));}
mk("c_giant","Giantmart Stores","1,001+");for(const n of ["Mara Grouper","Mara Splitter","Sal Grouper","Sal Splitter"])E.push(seat("eg"+n.replace(" ",""),"c_giant","Marketing",n,{status:"Ended",start:"2019-01",end:"2020-01"},n.includes("Grouper")?(n[0]==="S"?"p_0b0b0b0b01":"p_0b0b0b0b02"):undefined));
const solo=["c_solo_a","c_solo_b","c_solo_c"].map((id,i)=>mk(id,`Solo${"abc"[i]} Works`));solo.forEach((id,i)=>E.push(seat("eso"+i,id,"RevOps","Nola Addressly",{})));
C.push(co("c_side","Sidewise Works","1,001+"));E.push(seat("eside","c_side","RevOps","Wyn Sideman",{}));
mk("c_inv","Inviteco Works");mk("c_inv2","Inviteleft Works","11–50");mk("c_li","Linkonly Works","11–50");mk("c_dm","Deciders Works");mk("c_many","Manyways Works");
const other=mk("c_bridge","Bridgeco Works","11–50");
P[P.findIndex(p=>p.id==="pc_inv")].fields.linkedin="https://www.linkedin.com/in/inv-one";
P[P.findIndex(p=>p.id==="pc_bridge")].fields.linkedin="https://www.linkedin.com/in/inv-two";
E.push(seat("ebr",other,"Marketing","Tess Middler",on,"p_0b0b0b0b03"));E.push(seat("ebr2","c_inv2","Marketing","Tess Middler",on,"p_0b0b0b0b03"));
const dir=mkdtempSync(path.join(tmpdir(),"ah-"));
const st:any=stateOf(t0);
const cal=(name:string,email:string,title:string,n:number)=>({key:email,email,name,title,meetings:2,months:2,first:d(n+40),last:d(n),src:["calendar"]});
const people=[cal("Mara Grouper","mara@g.example","Fractional CMO",60),cal("Mara Splitter","mara@s.example","Fractional CMO",60),cal("Sal Grouper","sal@g.example","Fractional CRO",60),cal("Sal Splitter","sal@s.example","Fractional CRO",60)];
people.push({key:"nola@solo.example",email:"nola@solo.example",meetings:1,months:1,first:d(70),last:d(70),src:["calendar"]} as any);
const dmP=[cal("Fern Founderly","fern@cdm.example","Founder & CEO",30),{...cal("Chip Chiefly","chip@cdm.example","",30),title:undefined},{...cal("Bossy Deciderston","bossy@cdm.example","",20),title:undefined}];
st.network[ME]={google:st.network[ME].google,found:iso(39),cal:{at:iso(0),companies:{c_side:{domain:"cside.example",meetings:1,first:d(70),last:d(70),people:[{key:"wyn@cside.example",email:"wyn@cside.example",meetings:1,months:1,first:d(70),last:d(70),src:["calendar"]}]},c_dm:{domain:"cdm.example",meetings:6,first:d(70),last:d(20),people:dmP}},unmatched:4,real:0,loose:people}};
(st.profiles??={}).mem_nola={function:"RevOps",onboarded:true,fractionals:true};
const li=(f:string,l:string,c:string,p:string)=>({f,l,c,p,d:"2018-01-02",u:`${f}-${l}`.toLowerCase()});
const many=["Ana","Ben","Cleo","Dov","Eve","Finn","Gus","Hal"].map(f=>li(f,"Manyton","Manyways Works","Account Manager"));
st.paths={[ME]:{linkedin:{at:iso(5),skipped:0,rows:[li("Strange","Giantson","Giantmart Stores","Buyer"),li("Lin","Kedonly","Linkonly Works","Account Manager"),...many]},lix:{invites:[{u:"inv-one",n:"Bossy Invitecoton",out:true},{u:"inv-two",n:"Bossy Bridgecoton",out:true}]}}};
st.pipeline={[ME]:{entries:[{id:"pl1",companyId:"c_gpast",stage:"sent",channel:"email",source:"move",to:{name:"Bossy Grouplypastton",role:"CEO",memberId:null,seatId:null},dates:{sent:iso(2)},via:{sent:"gmail"},due:d(-3),follow:0,lastOut:iso(2),seen:{},notes:[],log:[],createdAt:iso(2),updatedAt:iso(2)}],intros:[]}};
writeFileSync(path.join(dir,"intel-seed.json"),JSON.stringify({builtAt:iso(300),members:[{id:ME,name:"Avery Pagesmade",email:"avery@averysales.example",title:"Fractional CRO",token:TOK.me},{id:OTHER,name:"Blake Pagesmade",email:"blake@blakesales.example",title:"Fractional CRO",token:TOK.other},{id:"mem_nola",name:"Nola Addressly",email:"nola@solo.example",title:"Fractional RevOps",token:"tok-mem-nola-0001"}],companies:C,engagements:E,contacts:P}));
writeFileSync(path.join(dir,"intel.json"),JSON.stringify(st));
Object.assign(process.env,tiesEnv(dir));
const T:any=await import("../lib/table"),W:any=await import("../lib/paths/ways"),G:any=await import("../lib/google/index"),M:any=await import("../lib/mcp/ways"),P2:any=await import("../lib/paths/index");
const Tools:any=await import("../lib/mcp/tools");
const Rec:any=await import("../lib/company/record");
const seed=await T.loadSeed();const me=seed.members.find((m:any)=>m.id===ME)!;const ctx:any={member:me,origin:"https://post.example.com"};
const pub = T.tableInternals.pubId as (id: string) => string;
let failed = 0;
const check = (what: string, ok: boolean, saw?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `\n     saw ${JSON.stringify(saw)?.slice(0, 900)}`}`);
};
const read = async () => {
  const net: any = await G.myNetworkForClaude(me);
  const out: Record<string, any> = {};
  for (const c of C) {
    const v: any = await W.wayIn(TOK.me, pub(c.id));
    const mcp: any = await M.waysIn(ctx, { company_id: pub(c.id) });
    out[c.id] = { v, mcp, r: v.routes, net: [...net.companies, ...(net.from_your_other_sources ?? [])].find((x: any) => x.company_id === pub(c.id)) ?? null, line: (await P2.pathsLine(me, pub(c.id))).ways_in_through_people_you_know ?? "", head: Rec.routeWay(c.fields.name, v, "Sales") };
  }
  return out;
};
const mine = (x: any, name: string) => x.r.filter((r: any) => r.between === 1 && r.nodes[1].label === name);
const names = (x: any) => x.r.map((r: any) => r.nodes.map((n: any) => n.label).join(" > "));
let a = await read();

/* One person, several companies. */
const grouped = ["c_gnow", "c_gundated", "c_gpast", "c_gsamenow", "c_gsameundated", "c_gsamepast"];
const split = grouped.map((id) => id.replace("c_g", "c_u"));
const who = (id: string) => `${id.includes("same") ? "Sal" : "Mara"} ${id.startsWith("c_g") ? "Grouper" : "Splitter"}`;
check("someone they met is their own path at every company where that person holds or held a seat", grouped.every((id) => mine(a[id], who(id)).length === 1), grouped.map((id) => names(a[id])));
check("records nothing links are never joined by a name: asked about instead", split.every((id) => !mine(a[id], who(id)).length), split.map((id) => names(a[id])));
check("met by calendar, an address with no name, undated seats in another function: their own path at all three companies", solo.every((id) => mine(a[id], "Nola Addressly").length === 1 && a[id].net?.people === 1), solo.map((id) => [names(a[id]), a[id].net]));
check("while the question waits, the connector says why there is no way in through them, and names nobody", split.every((id) => /yes or no/.test(a[id].mcp.waiting_for_the_member ?? "") && !/Splitter|splitter|@/.test(a[id].mcp.waiting_for_the_member)), split.map((id) => a[id].mcp.waiting_for_the_member));
const k: any = await P2.knownView(TOK.me);
const asks = k.asks.filter((x: any) => /Splitter$/.test(x.name));
check("and asked once a person, whatever the number of seats", asks.length === 2 && k.asks.length === 3, k.asks);
const side = k.asks.find((x: any) => x.name === "Wyn Sideman");
check("not on Merlin, an address with no name, a company set aside, nobody deciding on file: asked about, never nothing", !!side && !a.c_side.r.length && /yes or no/.test(a.c_side.mcp.waiting_for_the_member ?? ""), [k.asks, names(a.c_side)]);
const Gaps: any = await import("../lib/paths/gaps");
const line = Gaps.gapsLine(Gaps.gapsOf(seed, await T.loadState(), me));
check("the log's count: everyone placed has a way in or a question, and it holds no name, address or company", / 0 with neither$/.test(line) && !/@|\.example|Works|Wyn|Splitter|Avery/.test(line), line);
if (side) await P2.setSame(TOK.me, side.seats[0], side.options[0].token, false);
for (const q of asks) await P2.setSame(TOK.me, q.seats[0], q.options[0].token, false);
a = await read();
check("one yes covers every seat of theirs", split.every((id) => mine(a[id], who(id)).length === 1), split.map((id) => names(a[id])));
check("a yes at a company set aside opens their own path", mine(a.c_side, "Wyn Sideman").length === 1, names(a.c_side));
check("and the question is gone from the connector", split.every((id) => !a[id].mcp.waiting_for_the_member), split.map((id) => a[id].mcp.waiting_for_the_member));
check("the stored records stay apart", new Set(E.filter((e) => /Splitter/.test(e.fields.operator)).map((e) => T.tableInternals.pubId(e.id))).size === 8);

/* A peer in the member's own seat. */
const peers = ["c_gsamenow", "c_gsameundated", "c_usamenow", "c_usameundated"];
check("a peer in the member's own function at work there is their own path, ending with them", peers.every((id) => mine(a[id], who(id)).every((r: any) => r.nodes[2].company && !r.links[1].knows)), peers.map((id) => names(a[id])));
check("met, so caught up with: never asked for an introduction or for their client", peers.every((id) => /^Catch up with Sal$/.test(a[id].head.button) && !/intro(duc|\b)|who decides|your client|replace/i.test(mine(a[id], who(id))[0].steps.map((x: any) => `${x.title} ${x.detail} ${x.note?.body ?? ""}`).join(" "))), peers.map((id) => [a[id].head.button, mine(a[id], who(id))[0]?.steps?.[0]]));
check("the note offers help first", peers.every((id) => /outside your focus/.test(mine(a[id], who(id))[0].steps[0].note?.body ?? "")), mine(a.c_gsamenow, "Sal Grouper")[0]?.steps?.[0]?.note);

/* The network and the ways in agree. */
const known = (x: any) => x.r.filter((r: any) => r.src !== "direct" && r.src !== "fellow" && !r.links[0].none).length;
check("my_network names a company only when a way in there goes through someone they know", C.every((c) => !a[c.id].net || known(a[c.id]) > 0), C.filter((c) => a[c.id].net && !known(a[c.id])).map((c) => c.id));
check("a set of people they know is in one answer, whatever source each came from", C.every((c) => !known(a[c.id]) || !!a[c.id].net), C.filter((c) => known(a[c.id]) && !a[c.id].net).map((c) => c.id));
check("and says how they know it", /held (a )?fractional seats? there/.test(a.c_giant.net?.how ?? "") && !/work/.test(a.c_giant.net?.how ?? ""), a.c_giant.net);
check("someone who decides counts by the title on file there", a.c_dm.net?.decision_makers === 2, a.c_dm.net);
check("one number for a company's ways in, on get_company and ways_in", C.every((c) => a[c.id].mcp.ways_in >= a[c.id].r.length && (a[c.id].mcp.ways_in_through_people_you_know ? a[c.id].line.includes(`You have ${a[c.id].mcp.ways_in_through_people_you_know} way`) : !/through people you know/.test(a[c.id].line))), C.map((c) => [c.id, a[c.id].line, a[c.id].mcp.ways_in]));
check("and it says how many more it does not list", a.c_many.mcp.ways_in === a.c_many.mcp.routes.length + a.c_many.mcp.more_on_merlin, a.c_many.mcp);

/* One row a person. */
const twice = C.filter((c) => { const l = a[c.id].r.filter((r: any) => r.between === 0).map((r: any) => r.nodes[1].label); return new Set(l).size !== l.length; });
check("nobody is listed twice, once met and once never met", !twice.length && a.c_dm.r[0].nodes[1].label === "Bossy Deciderston" && /meetings/.test(a.c_dm.r[0].links[0].words), names(a.c_dm));

/* An unanswered invitation. */
check("an unanswered invitation is no tie: no path through them, not in the network", a.c_inv.r.every((r: any) => r.src === "direct") && !a.c_inv.net && !a.c_inv2.r.some((r: any) => r.between > 0), [names(a.c_inv), names(a.c_inv2)]);
check("the invitation is said as a plain fact", a.c_inv.r[0].links[0].words === "You invited them on LinkedIn" && a.c_inv.r[0].type === "Direct outreach", a.c_inv.r[0]?.links);

/* Connected, never in touch. */
const lin = mine(a.c_li, "Lin Kedonly")[0];
check("a LinkedIn connection never in touch says so, rated lowest, after who decides", lin?.links[0].words === "Connected since 2018, never in touch" && lin.type === "Long shot" && a.c_li.r[0].between === 0, names(a.c_li));
check("greeted, never asked to introduce, never someone they know", lin?.title === "Say hello to Lin Kedonly" && lin.steps[0].title === "Say hello to Lin" && !/you know|can introduce/i.test(JSON.stringify([lin.why, lin.how, a.c_li.head.head])), [lin?.title, lin?.steps?.[0]?.title, lin?.why, lin?.how, a.c_li.head]);
check("someone they met there always comes first", ((l) => l.indexOf(true) < 0 || l.slice(l.indexOf(true)).every(Boolean))(a.c_giant.r.map((r: any) => !!r.links[0].none)) && /meetings/.test(a.c_giant.r[0].links[0].words), names(a.c_giant));

/* A note already sent. */
const sent = a.c_gpast.r[0];
check("after a note went out the route is its follow-up, on the deal's day", sent.wrote && sent.steps[0].title === "Follow up with Bossy" && /You wrote to Bossy .*Your follow-up is /.test(sent.steps[0].detail) && a.c_gpast.head.button === "Follow up with Bossy", [sent.steps[0], a.c_gpast.head]);
check("and never says they never met", !/never met|short note/i.test(JSON.stringify([sent.links, sent.why, sent.how, a.c_gpast.mcp.routes[0]])), [sent.links, sent.why, sent.how, a.c_gpast.mcp.routes[0]]);

console.log(failed ? `${failed} FAILED` : "all tieaudit checks passed");
process.exit(failed ? 1 : 0);
