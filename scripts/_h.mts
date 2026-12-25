import { WORLDS } from "./p4-words-world.mts";
import * as C from "../lib/proposals/p3/check.ts";import * as M from "../lib/proposals/p3/money.ts";
for(const w of WORLDS){const m=M.moneyFromCall(w.call,w.me);
 const src=C.knownTo({figures:[...M.figuresIn(w.call),...w.cases.flatMap(c=>M.figuresIn(`${c.title} ${c.story} ${c.outs}`))],lines:w.cases.map(c=>C.norm(`${c.title} ${c.story}`))},{call:w.call,texts:[...w.cases.map(c=>`${c.title}. ${c.story}\n${c.outs}\n${c.client}`),w.about,"15 days","Texas"],names:[w.company,w.signer,w.role,w.start],self:[w.me,w.firm]});
 const r=C.checkBlocks(w.blocks,src,m,[w.call,w.about]);
 console.log("==",w.name,m.rows.map(r=>`${r.label} ${r.amount} ${r.cadence}`),m.termMonths,m.noticeDays,r.flags.length);
 for(const f of r.flags)console.log("  ",f.kind,"|",f.words,"|",f.text.slice(0,60)); for(const x of r.removed)console.log("  R",x)
 // before wiring
 const p=C.checkBlocks(w.blocks,{figures:src.figures,lines:src.lines},m,[C.norm(w.call)]);for(const f of p.flags)console.log("   PRE",f.kind,"|",f.words,"|",f.text.slice(0,40));
 const p2=C.checkBlocks(w.blocks,{figures:src.figures,lines:src.lines},m);for(const f of p2.flags)console.log("   ASK",f.kind,"|",f.words,"|",f.text.slice(0,40));
}
