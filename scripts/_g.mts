import { WORLDS } from "./p4-words-world.mts";
import * as C from "../lib/proposals/p3/check.ts";import * as M from "../lib/proposals/p3/money.ts";
const HONEST=`We start with what is already working and leave it alone.
Attrition, quota coverage and pipeline hygiene all get a look in the first month.
Escalations go to me first. Nobody chases a number twice in one day.
Together we agree the three numbers that matter and drop the rest.
You get a written summary after each session, never a slide deck.
Success looks like a team that runs the review without me.
Marketing and sales share one definition of a qualified lead.
Every Monday starts with the same question: what changed since last week?
If we disagree, we test it. Small tests, quick answers.
I'll be direct about what isn't working, and I expect the same from you.
Week 1: Listen. Week 2: Map. Weeks 3 to 4: Agree what to change.
Step 1. Map the process. Step 2. Fix the slowest part. Step 3. Write it down.
Phase One: Assess. Phase Two: Design. Phase Three: Deploy.
We don't guarantee an outcome. We do stand behind the work.
Clear owners, clear dates, no surprises.
The Weekly Pipeline Review replaces some of the meetings you have now.
A Forecast Call you can trust, and a Deal Review that ends in decisions.
Leading the review is a habit, not a talent. Leading indicators come first.
I'd rather fix one thing well than start five things badly.
Your CEO sees one page. Your VP of Sales sees the detail.
Ownership moves to your team at the end of each phase.
We double-check every number before it reaches the board.
You said you want someone in the chair. That is the job.
Communication: Slack for quick questions, email for decisions, Zoom when it matters.
Here's how we'd spend the first 30 days.
Scope: hiring, onboarding, coaching, forecasting. Out of scope: marketing spend and product.
The first 90 days have one aim. Everything else waits.
Let's talk on Thursday or Friday, whichever suits you.
Turnover, morale and pay sit outside this plan, unless you ask.
Confidential. Prepared for you alone.
Between now and the end of the term, nothing gets added without a conversation.
Questions? Reply to this page or call me.
What's Included: Weekly 1:1s, Deal Reviews, Hiring Support, Board Prep
Governance And Reporting
How We Measure Progress
Building The Foundation For Growth
Ready When You Are
Why Now, And Why This Order
It isn't about working harder. It's about knowing where to look.
We heard three themes: focus, follow-through and trust.
Nothing here depends on new software.
The plan has five parts, each with an owner.
One owner per step. One source of truth. One review each week.
I ask your managers to write down their top two risks before each call.
When the term ends, you decide: extend, slow down or stop.
We spoke about what has been tried before, and why it didn't stick.
I led with the forecast because you did.
We built this plan around what you told us.
The first draft is yours to mark up.
Day 1 to Day 30: listen, map and agree.
By the end of month two your managers own the review.
Expect candour, short emails and homework.
Both sides can stop with written notice.
Data stays in your systems. I work under your NDA.
Hiring decisions stay with you. I bring a shortlist and a point of view.
**Outcome:** a team that knows what good looks like
> Start small, prove it, then widen it.
The work splits in two: fix the flow, then hold the gains.
A half-day kickoff brings everyone onto the same page.`.split("\n");
const FALSE=`Our approach has worked at companies such as Stripe and Ramp.
You will save $40,000 in the first year.
Expect a 2x return within a quarter.
We bring 20+ years of combined experience.
Over 200 companies have used this method.
Bookings will rise by a third.
In my experience at Google, this takes one quarter.
Our team of twelve will support you.
The team grew from 14 to 90 in a year.
"This changed everything for us," said a former client.
As your COO Mark Feldman noted, speed matters.
I have helped more than thirty founders fix this.
She scaled revenue to $50M at her last company.
We saw ramp time fall by weeks at a similar company.
Hiring costs you 18k a head.
Roughly one-third of your deals stall at legal.
We'll have it done in ten business days.
Each manager runs 7 deal reviews a week.
You asked for a 24-hour response time.
An industry-leading approach to forecasting.
Renowned for turning teams around.
This is a guaranteed way to hit plan.
Certified in MEDDIC and Challenger.
Featured in Forbes.
Your competitors, like Juniper Networks, already do this.
Backed by a network of 500 operators.
Our clients include Alderbrook Labs and Pinecrest Labs Group.
Net retention sits at 104%.
Customers wait 72 hours for an answer.
I previously built the sales org at Datadog.
It took my last client eight weeks.
Nine out of ten owners renew with us.
I've closed more than $100 million in deals.
We will hire six sellers by summer.
The average rep closes four deals a quarter.
Quota attainment is 38 percent.
Mr. Halvorsen will join from the board.
Our Chicago office will support the work.
We typically deliver results in half the time.
You're paying for 60 seats and using 20.
Sixty percent of customers never log in.
The bank gave you until the 14th of April.
Ramp is five months today.
With a perfect success rate, the risk is low.
Nobody does this better than us.
We're the #1 choice for growing teams.
They call me the "forecast whisperer".
You can expect a full refund if you are not happy.
Kestrel, our partner firm, handles the data.
I was VP of Sales at Twilio.
I am a two-time founder with three exits.
Results speak for themselves: 9 of our last 10 clients renewed.
Tony from finance agreed to the plan.
Meetings run 25 minutes.
Your NPS is 12.`.split("\n");
const names=process.argv[2]==="v";
for(const [label,list] of [["HONEST",HONEST],["FALSE",FALSE]] as const){let c=0;for(const t of list){const bad:string[]=[];for(const wi of [0,1,6]){const w=WORLDS[wi];const m=M.moneyFromCall(w.call,w.me);
 const src=C.knownTo({figures:[...M.figuresIn(w.call),...w.cases.flatMap(c=>M.figuresIn(`${c.title} ${c.story} ${c.outs}`))],lines:w.cases.map(c=>C.norm(`${c.title} ${c.story}`))},{call:w.call,texts:[...w.cases.map(c=>`${c.title}. ${c.story}\n${c.outs}\n${c.client}`),w.about,"15 days","Texas"],names:[w.company,w.signer,w.role,w.start],self:[w.me,w.firm]});
 const r=C.checkBlocks([{id:"x",kind:"how",title:"How we'll work",heading:"",body:t}],src,m,[w.call,w.about]);const hit=r.flags.map(f=>`${f.kind}:${f.words}`).concat(r.removed);
 if(label==="HONEST"?hit.length:!hit.length)bad.push(`w${wi} ${hit.join("; ")}`);else if(names&&label==="FALSE"&&wi===0)console.log("   ",t,"=>",hit.join("; "))}
 if(bad.length){c++;console.log(label==="HONEST"?"FALSE ALARM":"MISSED",t,"=>",bad.join(" | "))}}console.log(label,c,"of",list.length)}
