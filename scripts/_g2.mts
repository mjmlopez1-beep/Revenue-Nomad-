import { WORLDS } from "./p4-words-world.mts";
import * as C from "../lib/proposals/p3/check.ts";import * as M from "../lib/proposals/p3/money.ts";
const HONEST=`Most forecasts fail for simple reasons, and yours can be fixed.
Renewals, referrals and repeat orders come first.
Think of the first month as an inspection, not a renovation.
You'll know it's working when nobody asks me for the number.
A second pair of eyes on every big deal.
Managers coach. Reps sell. I keep the two apart.
Bring me the ugly version. We can fix ugly.
No jargon, no theatre.
Your team keeps the habit after I leave.
Where we'll be on day 90: calm, clear and on plan.
Priorities, in order: people, process, tools.
Decision rights: you approve hires, I run the process.
Meeting rhythm: Monday review, midweek check-in, Friday note.
Reporting line: directly to the CEO.
Not included: travel, software licences, recruiting fees.
Change requests go in writing, and we agree a price before any work starts.
Assumptions: access to your systems, time with your managers, honest answers.
How will we know? We pick the measures together in week one.
Let me earn the second month with the first.
Quota setting waits until the data is clean.
Sales Leadership That Stays Hands-On
From Guesswork To Evidence
A Calmer Month End
What Happens After You Sign
Your Questions, Answered
The Plan, Step By Step
Getting Started Is Simple
Handover starts early, so nothing depends on me.
Some of this will be uncomfortable. Good.
Compensation changes come last, once the basics hold.
My job is to make myself unnecessary.
The review has a fixed agenda: last week, this week, help needed.
Thank you for the time and the candour.
Hello Dana, thanks for the open conversation.
I would rather you hired well than fast.
We'll borrow what works from your best rep and teach it to the rest.
Everything here can be cancelled, changed or slowed down.
Pick a start date and we begin.
Trust is earned weekly.
Reps get feedback the same day.
My role ends when your next leader is settled.
Results depend on both of us.
The proven way to lose a quarter is to start late.
Dana, Vera and Marcus each see the same page.`.split("\n");
const FALSE=`Eleven of your deals are stuck in legal.
Cut onboarding from 90 to 30 days.
Your churn, at 8.5%, is above average.
The last CRO, Peter, left in May.
We rolled this out at three hospitals.
Work with a team that has sold to the Fortune 500.
Our playbook has been used by more than fifty startups.
You could recover $1.2 million.
You have twenty-two open roles.
We hold ISO 27001 certification.
A five-star rated advisor.
I have a 95 percent close rate.
In 2019 you raised a round.
Oracle and SAP both lost to you.
"Best decision we ever made" is what clients say.
Ten years at McKinsey taught me this.
Delivered on time, every time.
Your sales cycle has grown by six weeks.
Each hire costs you a quarter million.
I coached 14 managers last year.
Our methodology is backed by research from Harvard.
Bessemer says the same.
We know you can hit $10M ARR.
Your investors at Lightspeed will like this.
Two thirds of reps miss quota.
We turned around a failing sales team in Denver.
I helped Harborline Data go public.
The average tenure is 1.4 years.
My previous clients all renewed.
Work with the most experienced operator in the market.
Your head of sales, Olivia, already agreed.
Expect results within 21 days.
Rated 4.9 out of 5.
Guaranteed ROI.
The plan pays for itself twice over.
We have a waiting list of clients.
It's the same plan we used at Juniper Field.
You mentioned the Phoenix office is closing.
Nearly 80 people applied.
We reduced time to hire by weeks for a client like you.
The team has shrunk by a fifth.
Chen from product will join each week.
There were nine missed calls yesterday.
Jordan's work has been praised by CEOs.
You lost Acme to a cheaper rival.`.split("\n");
const names=process.argv[2]==="v";
for(const [label,list] of [["HONEST",HONEST],["FALSE",FALSE]] as const){let c=0;for(const t of list){const bad:string[]=[];for(const wi of [0,1,6]){const w=WORLDS[wi];const m=M.moneyFromCall(w.call,w.me);
 const src=C.knownTo({figures:[...M.figuresIn(w.call),...w.cases.flatMap(c=>M.figuresIn(`${c.title} ${c.story} ${c.outs}`))],lines:w.cases.map(c=>C.norm(`${c.title} ${c.story}`))},{call:w.call,texts:[...w.cases.map(c=>`${c.title}. ${c.story}\n${c.outs}\n${c.client}`),w.about,"15 days","Texas"],names:[w.company,w.signer,w.role,w.start],self:[w.me,w.firm]});
 const r=C.checkBlocks([{id:"x",kind:"how",title:"How we'll work",heading:"",body:t}],src,m,[w.call,w.about]);const hit=r.flags.map(f=>`${f.kind}:${f.words}`).concat(r.removed);
 if(label==="HONEST"?hit.length:!hit.length)bad.push(`w${wi} ${hit.join("; ")}`);else if(names&&label==="FALSE"&&wi===0)console.log("   ",t,"=>",hit.join("; "))}
 if(bad.length){c++;console.log(label==="HONEST"?"FALSE ALARM":"MISSED",t,"=>",bad.join(" | "))}}console.log(label,c,"of",list.length)}
