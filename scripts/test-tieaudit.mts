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
const priv=["hid","pub","blk","blkd","dirno"];for(const k of priv){for(const n of ["a","b"]){const id=`c_${k}_${n}`;C.push(co(id,`Priv${k}${n} Works`,"51–200"));if(k==="pub")C[C.length-1].fields.hq=n==="a"?"Los Angeles, CA":"London, United Kingdom";E.push(seat(`e_${k}_${n}`,id,"RevOps",k==="pub"?"Pubby Namesmade":`Priva ${k}holder`,n==="a"?on:{}));}}
for(const n of ["a","b"])E.find(x=>x.id===`e_pub_${n}`).holderFrom="public profile";
// An open Sales leader's role at three of them, so Home has a reason to name a way in there.
for(const id of ["c_solo_a","c_blk_a","c_blkd_a"])E.push({id:`ro_${id}`,companyId:id,verified:true,fields:{source:"Demand scan",function:"Sales",type:"Fractional",role:"Fractional VP Sales",status:"Open role",start:iso(6).slice(0,7),posting:`https://jobs.example.com/${id}`}});
mk("c_inv","Inviteco Works");mk("c_inv2","Inviteleft Works","11–50");mk("c_li","Linkonly Works","11–50");mk("c_dm","Deciders Works");mk("c_many","Manyways Works");
const other=mk("c_bridge","Bridgeco Works","11–50");
P[P.findIndex(p=>p.id==="pc_inv")].fields.linkedin="https://www.linkedin.com/in/inv-one";
P[P.findIndex(p=>p.id==="pc_bridge")].fields.linkedin="https://www.linkedin.com/in/inv-two";
E.push(seat("ebr",other,"Marketing","Tess Middler",on,"p_0b0b0b0b03"));E.push(seat("ebr2","c_inv2","Marketing","Tess Middler",on,"p_0b0b0b0b03"));
const dir=mkdtempSync(path.join(tmpdir(),"ah-"));
const st:any=stateOf(t0);
const cal=(name:string,email:string,title:string,n:number)=>({key:email,email,name,title,meetings:2,months:2,first:d(n+40),last:d(n),src:["calendar"]});
const people=[cal("Mara Grouper","mara@g.example","Fractional CMO",60),cal("Mara Splitter","mara@s.example","Fractional CMO",60),cal("Sal Grouper","sal@g.example","Fractional CRO",60),cal("Sal Splitter","sal@s.example","Fractional CRO",60)];
for(const k of priv)if(k!=="pub")people.push({key:`${k}@priv.example`,email:`${k}@priv.example`,...(k==="blk"?{name:"Priva blkholder"}:{}),meetings:1,months:1,first:d(70),last:d(70),src:["calendar"]} as any);
people.push({key:"nola@solo.example",email:"nola@solo.example",meetings:1,months:1,first:d(70),last:d(70),src:["calendar"]} as any);
const dmP=[{key:"quill@cdm.example",email:"quill@cdm.example",meetings:1,months:1,first:d(70),last:d(70),src:["calendar"]},cal("Fern Founderly","fern@cdm.example","Founder & CEO",30),{...cal("Chip Chiefly","chip@cdm.example","",30),title:undefined},{...cal("Bossy Deciderston","bossy@cdm.example","",20),title:undefined}];
st.network[ME]={google:st.network[ME].google,found:iso(39),cal:{at:iso(0),companies:{...Object.fromEntries(["a","b"].map(x=>[`c_pub_${x}`,{domain:`cpub${x}.example`,meetings:1,first:d(70),last:d(70),people:[{key:`pubby@cpub${x}.example`,email:`pubby@cpub${x}.example`,meetings:1,months:1,first:d(70),last:d(70),src:["calendar"]}]}])),c_side:{domain:"cside.example",meetings:1,first:d(70),last:d(70),people:[{key:"wyn@cside.example",email:"wyn@cside.example",meetings:1,months:1,first:d(70),last:d(70),src:["calendar"]}]},c_dm:{domain:"cdm.example",meetings:6,first:d(70),last:d(20),people:dmP}},unmatched:4,real:0,loose:people}};
// On file as a member, never signed in: "not on Merlin yet" on every page.
st.profiles??={};
const li=(f:string,l:string,c:string,p:string)=>({f,l,c,p,d:"2018-01-02",u:`${f}-${l}`.toLowerCase()});
const many=["Ana","Ben","Cleo","Dov","Eve","Finn","Gus","Hal"].map(f=>li(f,"Manyton","Manyways Works","Account Manager"));
st.paths={[ME]:{linkedin:{at:iso(5),skipped:0,rows:[li("Strange","Giantson","Giantmart Stores","Buyer"),li("Lin","Kedonly","Linkonly Works","Account Manager"),...many]},lix:{invites:[{u:"inv-one",n:"Bossy Invitecoton",out:true},{u:"inv-two",n:"Bossy Bridgecoton",out:true}]}}};
st.profiles.mem_hid={function:"RevOps",onboarded:true,nameHidden:true};st.namesHidden=["mem_hid"];st.profiles.mem_dirno={function:"RevOps",fractionals:false};
// Blake is on Free, with the same meetings: every company is locked.
st.billing.members[OTHER]={trialStartedAt:iso(40),trialEndsAt:iso(26),notices:{trialEndedSeen:iso(1)}};
st.network[OTHER]={google:{...st.network[ME].google,email:"blake@blakesales.example"},found:iso(39),cal:{...st.network[ME].cal}};
st.blocks={...(st.blocks??{}),[ME]:["mem_blk"],mem_blkd:[ME]};
st.pipeline={[ME]:{entries:[{id:"pl1",companyId:"c_gpast",stage:"sent",channel:"email",source:"move",to:{name:"Bossy Grouplypastton",role:"CEO",memberId:null,seatId:null},dates:{sent:iso(2)},via:{sent:"gmail"},due:d(-3),follow:0,lastOut:iso(2),seen:{},notes:[],log:[],createdAt:iso(2),updatedAt:iso(2)}],intros:[]}};
writeFileSync(path.join(dir,"intel-seed.json"),JSON.stringify({builtAt:iso(300),members:[{id:ME,name:"Avery Pagesmade",email:"avery@averysales.example",title:"Fractional CRO",token:TOK.me},{id:OTHER,name:"Blake Pagesmade",email:"blake@blakesales.example",title:"Fractional CRO",token:TOK.other},{id:"mem_nola",name:"Nola Addressly",email:"nola@solo.example",title:"Fractional RevOps",token:"tok-mem-nola-0001"},...priv.filter(k=>k!=="pub").map(k=>({id:`mem_${k}`,name:`Priva ${k}holder`,email:`${k}@priv.example`,title:"Fractional RevOps",token:`tok-mem-${k}-000001`}))],companies:C,engagements:E,contacts:P}));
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
check("the log's count: only an address that spells no name is left with neither, and it holds no name, address or company", / 3 with neither\. /.test(line) && /company address, no name: 4 placed, 0 with a way in, 1 asked/.test(line) && /seat by a member's address, never signed in, no name: 3 placed, 3 with a way in/.test(line) && !/@|\.example|Works|Wyn|Splitter|Avery/.test(line), line);
if (side) await P2.setSame(TOK.me, side.seats[0], side.options[0].token, false);
for (const q of asks) await P2.setSame(TOK.me, q.seats[0], q.options[0].token, false);
a = await read();
check("one yes covers every seat of theirs", split.every((id) => mine(a[id], who(id)).length === 1), split.map((id) => names(a[id])));
check("a yes at a company set aside opens their own path", mine(a.c_side, "Wyn Sideman").length === 1, names(a.c_side));
check("and the question is gone from the connector", split.every((id) => !a[id].mcp.waiting_for_the_member), split.map((id) => a[id].mcp.waiting_for_the_member));
check("the stored records stay apart", new Set(E.filter((e) => /Splitter/.test(e.fields.operator)).map((e) => T.tableInternals.pubId(e.id))).size === 8);

/* Who stays out. Each check reads everything the member and the connector get about that company, the questions and the network. */
const said = async (k: string) => { const out: string[] = []; for (const n of ["a", "b"]) { const x = a[`c_${k}_${n}`]; out.push(JSON.stringify([x.v, x.mcp, x.line, x.head, x.net, await Tools.getCompany(ctx, { company: pub(`c_${k}_${n}`) })])); } out.push(JSON.stringify((await P2.knownView(TOK.me)).asks)); return out.join(" "); };
const hid = await said("hid"), pubS = await said("pub"), dirno = await said("dirno");
check("a holder who hides their name is named nowhere, though the member met them: no path, no question, not in my_network", !/Priva hid|hidholder/.test(hid) && ["a", "b"].every((n) => !a[`c_hid_${n}`].net && !a[`c_hid_${n}`].r.some((r: any) => r.between > 0)), hid.match(/.{80}hidholder.{40}/)?.[0]);
check("their seat reads as it does for everyone: A fractional (name hidden)", /A fractional \(name hidden\)/.test(hid));
check("a name from public profiles in California or outside the United States is in no way in and no question", !/Pubby Namesmade/.test(JSON.stringify([a.c_pub_a.v, a.c_pub_b.v, a.c_pub_a.mcp, a.c_pub_b.mcp, a.c_pub_a.net, a.c_pub_b.net, k.asks])), names(a.c_pub_a));
check("a member on either side of a block is in no way in, no question and not in my_network, and nothing says why", ["blk", "blkd"].every((x) => ["a", "b"].every((n) => { const y = a[`c_${x}_${n}`]; return !y.net && !y.r.some((r: any) => r.between > 0) && !y.mcp.waiting_for_the_member && !/block/i.test(JSON.stringify([y.v, y.mcp])); })) && !k.asks.some((x: any) => /blk/.test(x.name)), [a.c_blk_a.net, names(a.c_blk_a), names(a.c_blkd_a)]);
{
  const V: any = await import("../lib/mcp/view"), CI: any = await import("../app/post/ui3/coIntel");
  const recs = (await V.memberView(me)).infos as any[];
  const of = (id: string) => recs.find((r: any) => r.c.id === pub(id));
  const ways = (id: string) => CI.seatWays(CI.seatsOf(of(id), "Sales"), true);
  check("and no Connect, Say hello or card for them on the seat, though they never signed in", ["c_blk_a", "c_blkd_a"].every((id) => of(id) && of(id).c.engagements.every((e: any) => !e.invite && !e.askable) && ways(id).length === 0) && ways("c_solo_a").length === 1, ["c_blk_a", "c_blkd_a", "c_solo_a"].map((id) => [id, !!of(id), ways(id).length]));
}
/* Someone across a block who never signed in, on every other surface: Warm Paths, Home, the first win, the weekly email, the connector and the directory. */
{
  const Mv: any = await import("../lib/movesView"), Fw: any = await import("../lib/firstWinView"), Jobs: any = await import("../lib/mcp/jobs"), Fr: any = await import("../lib/fractionals"), Pe: any = await import("../lib/peers"), Dg: any = await import("../lib/digest");
  const same = ["c_gnow", "c_gundated", "c_gpast"];
  const ids = ["c_blk_a", "c_blkd_a", "c_solo_a", ...same], who = { c_blk_a: /blkholder/i, c_blkd_a: /blkdholder/i, c_solo_a: /Nola/ } as Record<string, RegExp>;
  const day = (id: string) => ({ ready: true, day: iso(0).slice(0, 10), rows: [{ id: pub(id), kinds: ["role"], lines: ["Posted a fractional Sales role"], sigs: [{ k: "role", kind: "role", line: "Posted a fractional Sales role", at: iso(3).slice(0, 10) }] }] });
  const s0: any = await T.loadState();
  const kept = s0.pipeline[ME].entries.slice();
  const got: Record<string, Record<string, string>> = {};
  for (const id of ids) {
    // The member's one target, so Home, the email and the connector have every reason to name a way in there.
    s0.pipeline[ME].entries = [{ ...kept[0], id: "pt", companyId: id, stage: "reach", to: null, dates: {}, via: {}, due: null, lastOut: null, log: [] }];
    const dir = JSON.stringify(((await Fr.fractionalsView(TOK.me)).records ?? []).filter((r: any) => r.invite || r.team).map((r: any) => r.name));
    const mail = (await T.digestList(iso(0), "https://post.example.com")).filter((x: any) => x.memberId === ME).map((x: any) => Dg.renderDigest(x.data).text).join("\n");
    const target = s0.pipeline[ME].entries;
    // Home's moves are for companies not in the pipeline yet.
    s0.pipeline[ME].entries = [];
    const mv: any = await Mv.movesFor(TOK.me, { rv: day(id) });
    s0.pipeline[ME].entries = target;
    got[id] = {
      warm: JSON.stringify(await W.warmView(TOK.me)), home: JSON.stringify([mv?.moves?.map((m: any) => m.way), mv?.wire]), first: JSON.stringify((await Fw.firstWinInput(me)).x), mail, directory: dir,
      peers: JSON.stringify(await Pe.homeNetwork(TOK.me, { cos: [{ id: pub(id), target: true }] })), ways_in: JSON.stringify(await M.waysIn(ctx, { company_id: pub(id) })),
      todays_moves: JSON.stringify(await Tools.todaysMoves(ctx)), draft_outreach: JSON.stringify(await Jobs.draftOutreach(ctx, { company: pub(id) })),
    };
  }
  s0.pipeline[ME].entries = kept;
  const named = (id: string) => Object.entries(got[id]).filter(([, t]) => who[id].test(t)).map(([k, t]) => [k, t.match(new RegExp(`.{0,120}(${who[id].source}).{0,80}`, "i"))?.[0]]);
  check("someone across a block who never signed in is offered nowhere: Warm Paths, Home, the first win, the email, the directory, ways_in, today's moves or a drafted note", !named("c_blk_a").length && !named("c_blkd_a").length, [named("c_blk_a"), named("c_blkd_a")]);
  /* One person, three seats: now, no dates, ended. Every surface that names them says the same time of the seat, and only the ended one is asked for an introduction. */
  const wv: any = await W.warmView(TOK.me);
  const rows = (id: string) => (wv.rows ?? wv.companies ?? []).filter((r: any) => (r.id ?? r.company ?? r.companyId) === pub(id));
  const said = async (id: string) => ({
    page: JSON.stringify(a[id].head), route: JSON.stringify(mine(a[id], "Mara Grouper")[0]), warm: JSON.stringify(rows(id)), ways_in: got[id].ways_in, draft: got[id].draft_outreach,
    get_company: JSON.stringify(((c: any) => [c.warm_paths, c.way_in, c.ways_in, c.your_ways_in])(await Tools.getCompany(ctx, { company: pub(id) }))),
  }) as Record<string, string>;
  const five: Record<string, Record<string, string>> = {};
  for (const id of same) five[id] = await said(id);
  /* One person, three seats (now, no dates, ended): every surface says the same time of the seat, and only the ended one is asked for an introduction. */
  const NOWISH = /works there now|seat there now|holds (a|their|the)\b|you hold the|"there_now":true|going now/i, PASTISH = /\bheld\b|"there_now":false/i;
  const wrong = same.flatMap((id) => Object.entries(five[id]).filter(([, t]) => (id === "c_gnow" ? PASTISH : NOWISH).test(t)).map(([k, t]) => [id, k, t.match(id === "c_gnow" ? PASTISH : NOWISH)?.[0]]));
  const told = same.map((id) => Object.values(five[id]).filter((t) => (id === "c_gnow" ? NOWISH : PASTISH).test(t)).length);
  check("one person, one time of the seat: the page, the path, Warm Paths, ways_in and get_company", !wrong.length && told[0] === 5 && told[1] === 5 && told[2] >= 4, [wrong, told]);
  check("and only one with a real end date is asked", ["c_gnow", "c_gundated"].every((id) => rows(id)[0]?.route.catchUp && !/Ask someone|Ask Mara|who to talk to/.test(Object.values(five[id]).join(" "))) && !rows("c_gpast")[0]?.route.catchUp && /Ask someone you know/.test(five.c_gpast.ways_in), same.map((id) => rows(id)[0]?.route));
  check("while the same person without a block is", ["warm", "home", "ways_in"].every((k) => named("c_solo_a").some(([x]) => x === k)) && /Wyn Sideman/.test(got.c_blk_a.directory), named("c_solo_a").map(([k]) => k));
}
{
  const free = seed.members.find((m: any) => m.id === OTHER)!, fctx: any = { member: free, origin: "https://post.example.com" };
  const ids = ["c_solo_a", "c_gnow", "c_unow", "c_dirno_a"];
  const all = JSON.stringify([await G.myNetworkForClaude(free), (await P2.knownView(TOK.other)).asks, await W.warmView(TOK.other), ...(await Promise.all(ids.map(async (id) => [await W.wayIn(TOK.other, pub(id)), await M.waysIn(fctx, { company_id: pub(id) }), await Tools.getCompany(fctx, { company: pub(id) })])))]);
  check("on Free, a locked company is never named, nor who holds a seat there, though the member met them", !/Soloa Works|Grouplynow Works|Splitlynow Works|Privdirnoa Works|Nola|Addressly|Priva dirno|Mara S|Mara G/.test(all), all.match(/.{120}(Soloa Works|Grouplynow Works|Splitlynow Works|Privdirnoa Works|Nola|Addressly|Priva dirno|Mara S|Mara G).{60}/)?.[0]);
}
check("nothing says an address has a record on Merlin", ["c_solo_a", "c_dirno_a"].every((id) => !/has an account|address (is|matches)|record on Merlin|matched (by|to)/i.test(JSON.stringify([a[id].v, a[id].mcp, a[id].net]))), dirno.slice(0, 200));

/* What a note says of their seat follows the record. */
const Pa: any = await import("../lib/partners");
const cell = (x: any) => ({ cells: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, { s: "value", v }])) });
const Now: any = await import("../lib/seatNow");
check("a note says they hold the seat only where the record says so", Now.seatGoing(cell(on)) && Now.seatGoing(cell({ start: "2026-04" })) && !Now.seatGoing(cell(past)) && !Now.seatGoing(cell({})) && !Now.seatGoing(cell({ start: "2022-01", end: "2023-06" })));
const words = { first: "Mara", role: "Fractional CMO", fn: "Marketing", company: "Acme", myTitle: "Fractional CRO", myFn: "Sales" };
check("the opener and the invite say hold or held to match", /you hold the/.test(Pa.seatOpener({ ...words, now: true })) && /you held the/.test(Pa.seatOpener(words)) && /you hold the/.test(Pa.inviteNote({ ...words, now: true, link: "x" })) && /you held the/.test(Pa.inviteNote({ ...words, link: "x" })));
const sug = async (id: string) => JSON.stringify(await Tools.getCompany(ctx, { company: pub(id) })).match(/you h(?:old|eld) the[^"]{0,40}/g) ?? [];
const sNow = await sug("c_gnow"), sPast = await sug("c_gpast");
check("and so does the note the connector drafts", sNow.length > 0 && sNow.every((x) => /hold/.test(x)) && sPast.length > 0 && sPast.every((x) => /held/.test(x)), [sNow, sPast]);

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

/* A catch-up or a hello is kept as a note written to them, never as an ask for an introduction, so its follow-up asks for none. */
const kept = async (id: string, r: any) => {
  await W.wayAct(TOK.me, pub(id), { do: "go", route: r.id });
  await W.wayAct(TOK.me, pub(id), { do: "step", step: 1, answer: "sent" });
  const log = (await T.loadState()).pipeline[ME];
  const e = log.entries.find((x: any) => x.companyId === id);
  return { asked: (log.intros ?? []).some((x: any) => x.companyId === id), channel: e?.channel, to: e?.to?.name };
};
const up = await kept("c_gsamenow", mine(a.c_gsamenow, "Sal Grouper")[0]), hey = await kept("c_li", lin), ask = await kept("c_giant", mine(a.c_giant, "Mara Grouper")[0]);
check("a catch-up sent is no ask for an introduction", !up.asked && up.to === "Sal Grouper" && up.channel !== "intro", up);
check("nor is a hello to someone never in touch", !hey.asked && hey.to === "Lin Kedonly" && hey.channel !== "intro", hey);
check("someone who left, asked for an introduction, still is one", ask.asked && ask.channel === "intro", ask);
a = await read();
check("and the follow-up to the catch-up asks for no introduction", !/intro(duc|\b)/i.test(JSON.stringify([a.c_gsamenow.r[0].steps.map((x: any) => [x.title, x.detail, x.primary, x.note, x.nudge]), a.c_gsamenow.head.head, a.c_gsamenow.head.button])) && /Sal/.test(a.c_gsamenow.head.button), [a.c_gsamenow.head, a.c_gsamenow.r[0].steps]);

/* A seat with no dates (owner, Dec 23, 2026): past in every word, and its holder is still a peer, never asked for an introduction. */
{
  const ids = ["c_gundated", "c_uundated", "c_gsameundated", "c_usameundated"];
  const full = (id: string) => (/same/.test(id) ? "Sal " : "Mara ") + (id.startsWith("c_g") ? "Grouper" : "Splitter");
  const rt = (id: string) => mine(a[id], full(id))[0];
  const all = (id: string) => JSON.stringify([rt(id), a[id].head, a[id].mcp.routes.filter((r: any) => /held a|Mara|Sal/.test(JSON.stringify(r)))]);
  if (process.env.SHOW) for (const id of ids) console.log(id, JSON.stringify([a[id].head, rt(id)], null, 1));
  check("undated: they held a seat there, never works or holds one now", ids.every((id) => rt(id).nodes[1].at === "held" && rt(id).nodes[1].undated && /held a seat there/.test(a[id].head.head) && !/there now|holds (a|their)|is their|works there/i.test(all(id))), ids.map((id) => [a[id].head, all(id).match(/.{40}(there now|holds (a|their)|is their|works there).{20}/i)?.[0]]));
  check("undated: caught up with, by the note the owner approved", ids.every((id) => /^Catch up with /.test(a[id].head.button) && /I saw you held a fractional \w+ seat at .+\. How was it working with them\?/.test(rt(id).steps[0].note?.body ?? "") && /outside your focus/.test(rt(id).steps[0].note?.body ?? "")), ids.map((id) => [a[id].head.button, rt(id).steps[0].note]));
  check("undated: nothing asks them for an introduction, or who decides", ids.every((id) => !/intro(duc|\b)|who decides|hiring there/i.test(JSON.stringify([rt(id).title, rt(id).how, rt(id).steps.map((x: any) => [x.title, x.detail, x.note, x.primary])]))), ids.map((id) => [rt(id).title, rt(id).how, rt(id).steps]));
  check("undated: the button is the one a fractional there now gets", rt("c_gundated").steps[0].primary === mine(a.c_gnow, "Mara Grouper")[0].steps[0].primary, [rt("c_gundated").steps[0].primary, mine(a.c_gnow, "Mara Grouper")[0].steps[0]]);
  /* It keeps the place of a seat going now; where two tie, the one going comes first; a real end ranks as past. */
  const order = (await W.warmView(TOK.me)).rows as any[], at = (id: string) => order.findIndex((r) => r.id === pub(id)), row = (id: string) => order[at(id)];
  check("undated: the place in Warm Paths stays, after a seat that is going, ahead of one that ended", row("c_uundated").best === row("c_unow").best && at("c_unow") < at("c_uundated") && at("c_uundated") < at("c_upast") && row("c_upast").best < row("c_uundated").best, ["c_unow", "c_uundated", "c_upast"].map((id) => [at(id), row(id)?.best, row(id)?.route]));
  check("undated: the place claims nothing: no path to who decides, nothing going now", rt("c_uundated").nodes[2].company && !rt("c_uundated").decides && !rt("c_uundated").links[1].knows && !/going now|there now/.test(JSON.stringify([rt("c_uundated"), row("c_uundated")])), [rt("c_uundated").nodes, row("c_uundated")]);
  const u = await kept("c_gundated", rt("c_gundated"));
  a = await read();
  check("undated: a note sent is no ask, and its follow-up asks for no introduction", !u.asked && u.channel !== "intro" && !/intro(duc|\b)/i.test(JSON.stringify([rt("c_gundated").steps.map((x: any) => [x.title, x.detail, x.note, x.nudge, x.primary]), a.c_gundated.head.head, a.c_gundated.head.button])), [u, rt("c_gundated").steps, a.c_gundated.head]);
  const gone = mine(a.c_upast, "Mara Splitter")[0];
  check("a real end date: they can still be asked, as before", !!gone && gone.nodes[1].at === "held" && !gone.nodes[1].undated && /^Ask /.test(gone.steps[0].title) && /introduc/i.test(JSON.stringify(gone.steps[0])), gone?.steps?.[0]);
  const co = await Tools.getCompany(ctx, { company: pub("c_gundated") });
  const wp = (co.ways_in_there ?? co.warm_paths ?? co.ways_in ?? co.your_way_in ?? []) as any;
  check("undated: the connector says held, not there now", JSON.stringify(co).includes('"there_now":false') && !/"there_now":true|holds the/.test(JSON.stringify(co)), JSON.stringify(wp).slice(0, 600));
  const dr = await (await import("../lib/mcp/jobs") as any).draftOutreach(ctx, { company: pub("c_gundated"), person_id: T.tableInternals.pubId("ec_gundated") }).catch((e: any) => ({ error: String(e) }));
  check("undated: the connector's note is the same, and says not to ask", /How was it working with them/.test(JSON.stringify(dr)) && /never add a request for an introduction/.test(JSON.stringify(dr)) && !/open to (an )?intro|introducing me/i.test(JSON.stringify(dr.draft)), dr);
}

console.log(failed ? `${failed} FAILED` : "all tieaudit checks passed");
process.exit(failed ? 1 : 0);
