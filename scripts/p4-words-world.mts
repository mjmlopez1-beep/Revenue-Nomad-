/** Made-up calls, cases and whole honest proposals for scripts/test-p4-words.mts. Every person and company here is invented. */
import type { P3Block, BlockKind } from "../lib/proposals/p3/types.ts";
export interface World {
  name: string;
  me: string;
  firm: string;
  about: string;
  company: string;
  signer: string;
  role: string;
  start: string;
  call: string;
  cases: { title: string; story: string; client: string; outs: string }[];
  blocks: P3Block[];
}
let n = 0;
const b = (kind: BlockKind, title: string, heading: string, body: string, quotes?: { text: string; who: string }[]): P3Block => ({ id: `w${++n}`, kind, title, heading, body, ...(quotes ? { quotes } : {}) });

const FORECAST = { title: "Forecast the board could trust", client: "A software company, $20M to $50M", story: "The forecast missed every quarter and pipeline reviews ran on instinct. I rebuilt the pipeline review and the forecast call, and coached the managers weekly. The forecast miss went from 31% to 8% in two quarters.", outs: "Forecast miss 31% 8%" };
const RAMP = { title: "New reps ramped in half the time", client: "Harborline Data", story: "Harborline Data hired account executives faster than it could ramp them. I wrote the onboarding plan and ran deal reviews. Ramp time went from 9 months to 4 months.", outs: "Ramp time 9 months 4 months" };
const CLOSE = { title: "Month end in five days", client: "A freight company", story: "The books closed on day 22 and nobody trusted the cash number. I rebuilt the close checklist and moved reconciliations to a weekly rhythm. The close went from 22 days to 5 days.", outs: "Close 22 days 5 days" };
const CHURN = { title: "Churn halved at a data company", client: "A data company", story: "Customers left at renewal without warning. I built a health score and a renewal calendar, and trained the success managers. Churn went from 18% to 9% in a year.", outs: "Churn 18% 9%" };

export const WORLDS: World[] = [
  {
    name: "a fractional CRO for a software company",
    me: "Jordan Reyes",
    firm: "Reyes Revenue Co",
    about: "Fractional CRO. Twelve years running sales teams at software companies.",
    company: "Birchwell Software",
    signer: "Dana Whitfield",
    role: "Fractional CRO",
    start: "Monday, January 11",
    call: `[00:01:10] Vera Tran: Thanks for making time, Jordan. Dana Whitfield, our CEO, signs anything like this. She could not join today.
[00:04:18] Vera Tran: We hired eight account executives this year and bookings did not move. Only three of the eight reps hit quota last quarter.
[00:09:51] Marcus Bell: Every quarter the forecast is a guess until week ten. We missed by 27 percent in Q3.
[00:11:20] Vera Tran: Net new bookings have sat near 2.1 million a quarter for three quarters. The board meets on February 18.
[00:12:02] Marcus Bell: Everything lives in HubSpot but nobody updates it. Deal stages mean something different to each manager.
[00:12:10] Jordan Reyes: The diagnostic is nine thousand five hundred dollars up front, credited to month one.
[00:12:40] Jordan Reyes: Then it is eighteen five a month for months one to three, then fourteen thousand a month from month four.
[00:13:30] Vera Tran: That works for us. A six-month term to start, with thirty days notice either way.
[00:14:00] Jordan Reyes: I would be in two and a half days a week, starting Monday, January 11. I'd run the Monday pipeline review myself and sit in on two deal reviews a week.
[00:14:07] Vera Tran: I don't need another dashboard. I need someone who has run this before to sit in the chair.`,
    cases: [FORECAST, RAMP],
    blocks: [
      b("cover", "Cover", "Bookings growing again, and a forecast you can call", "Prepared for Dana Whitfield, CEO, Birchwell Software. What we heard, the first 90 days, and how we would work together."),
      b("heard", "What we heard", "Eight new reps, the same bookings", "Birchwell hired eight account executives this year, and bookings did not move. Three of the eight reps hit quota last quarter.\n\n- Net new bookings have sat near $2.1M a quarter for three quarters.\n- The forecast is a guess until week ten. Q3 missed by 27%.\n- HubSpot is there, but nobody updates it. Deal stages mean something different to each manager.\n\nVera put it plainly: \"I don't need another dashboard.\" You need someone who has run this before.", [{ text: "Every quarter the forecast is a guess until week ten.", who: "Marcus" }]),
      b("outcomes", "Outcomes", "What changes by day 30 and day 90", "By day 30 you have one definition of each deal stage and a pipeline review that starts on time. By day 60, managers run their own deal reviews. By day 90, the forecast call takes thirty minutes less guesswork and more evidence.\n\nThe February 18 board meeting is the first real test.".replace("takes thirty minutes less guesswork and more evidence", "rests on evidence, not instinct")),
      b("plan", "30/60/90 plan", "Diagnose, rebuild, hand over", "Days 1 to 30: Diagnose\n- Sit in on every pipeline review and listen to live calls.\n- Agree what each deal stage means, with Marcus and the managers.\n- Clean up HubSpot so the numbers can be trusted.\n\nDays 31 to 60: Rebuild\n- Run the Monday pipeline review with one agenda.\n- Coach the five reps who missed quota, starting with their open deals.\n\nDays 61 to 90: Hand over\n- Managers run the review. I sit in and give feedback after.\n- Write the hiring profile for your next sales leader.".replace("Coach the five reps who missed quota", "Coach the reps who missed quota")),
      b("how", "How we'll work", "In the chair, not on the sidelines", "I'm in the business 2.5 days a week, starting Monday, January 11. I run the Monday pipeline review and join two deal reviews a week.\n\n**Weekly:** a short written note to Dana and Vera on what moved and what's stuck.\n**Monthly:** a review of the three priorities, and what we stop doing."),
      b("operator", "Meet your operator", "Jordan Reyes, Fractional CRO", "I have spent twelve years running sales teams at software companies. In my last engagement like this one, I rebuilt the pipeline review and the forecast call, and coached the managers weekly. The forecast miss went from 31% to 8% in two quarters. The cases below show how."),
      b("terms", "Terms", "Terms", "- Initial term of 6 months.\n- Either side may end the engagement with 30 days' written notice.\n- Invoices are due within 15 days.\n- Governing law: Texas."),
    ],
  },
  {
    name: "a fractional CFO for a freight company",
    me: "Sam Okafor",
    firm: "Okafor Finance",
    about: "Fractional CFO for freight and logistics companies.",
    company: "Dunmere Freight",
    signer: "Renee Oduya",
    role: "Fractional CFO",
    start: "February 1",
    call: `Renee Oduya: We run forty trucks out of Memphis and the books close on day nineteen. By then it doesn't matter.
Sam Okafor: What do you use?
Renee Oduya: QuickBooks and a lot of spreadsheets. Our bookkeeper, Tomas, is one person doing three jobs.
Renee Oduya: The bank wants a thirteen week cash forecast by the end of March or they pull the line. That's a four million dollar line.
Sam Okafor: I'd start with the cash forecast, then the close.
Renee Oduya: What does that run?
Sam Okafor: I'd be at nine a month for a day and a half a week.
Renee Oduya: Okay, that works. Could we do four months first?
Sam Okafor: Yes, four months is fine.
Renee Oduya: I just want to sleep at night.`,
    cases: [CLOSE],
    blocks: [
      b("cover", "Cover", "A cash forecast the bank believes, and a close that matters", "For Renee Oduya, Dunmere Freight."),
      b("summary", "Summary", "Cash first, then the close", "Dunmere runs 40 trucks, and the books close on day 19. The bank wants a 13-week cash forecast by the end of March, with a $4M line behind it. This plan puts the forecast in the bank's hands first, then shortens the close."),
      b("heard", "What we heard", "“By then it doesn't matter.”", "- The close lands on day nineteen, too late to steer by.\n- Tomas is one person doing three jobs.\n- QuickBooks and spreadsheets hold it together.\n- The bank could pull the line.\n\nYou told us you want to sleep at night. So do we."),
      b("plan", "The first 90 days", "Three steps, in order", "1. Cash forecast\nBuild the 13-week view with Tomas, and update it every Friday.\n\n2. The close\nList every step, who owns it and what it waits for. Then cut the steps nobody needs.\n\n3. The rhythm\nA monthly review with Renee: cash, margin by lane, and the one decision that matters most."),
      b("how", "How we'll work", "A day and a half a week, on site when it counts", "I work 1.5 days a week for four months, starting February 1. You reach me by phone the same day. Tomas keeps his job and loses the rest of it."),
      b("custom", "What we won't do", "Clear edges", "- No new accounting system in the first 90 days.\n- No tax filings. Your CPA keeps those.\n- No surprises: anything outside this scope is agreed in writing first."),
    ],
  },
  {
    name: "a fractional CMO for a dental group, from bullets with no speakers",
    me: "Ada Lindqvist",
    firm: "Lindqvist Growth Studio",
    about: "Fractional CMO. Healthcare and consumer clinics.",
    company: "Norwood Dental",
    signer: "Dr. Helen Marsh",
    role: "Fractional CMO",
    start: "Tuesday, January 19",
    call: `Norwood Dental, six clinics around Columbus, Dr. Helen Marsh owns it
no-shows at 14%, new patients down since the summer
spending $22k a month on Google Ads through an agency, nobody knows what it brings in
wants two more clinics by the end of 2027
fee: $7,500 a month, 3 months to start
front desk answers about 6 of 10 calls
start Tuesday, January 19`,
    cases: [],
    blocks: [
      b("cover", "Cover", "More new patients from the calls you already get", "For Dr. Helen Marsh, Norwood Dental."),
      b("heard", "What We Heard", "Six Clinics, Fewer New Patients", "New patients are down since the summer, and 14% of booked visits don't show. The front desk answers about 6 of 10 calls. You spend $22,000 a month on Google Ads through an agency, and nobody can say what it brings in."),
      b("outcomes", "Outcomes", "What Good Looks Like", "- Every call answered or called back the same day\n- A cost per new patient you can see by clinic\n- Fewer no-shows, with reminders that patients read\n- A plan for the two new clinics you want by the end of 2027"),
      b("plan", "30/60/90 Plan", "Phones First, Then Ads", "Day 30\nAnswer the phones. We listen to calls at all six clinics, fix the script, and set a call-back rule.\n\nDay 60\nKnow what the ads bring in. We tie each new patient to where they came from, and pause what doesn't pay.\n\nDay 90\nPlan the next two clinics. A launch checklist, a budget range, and the first hires."),
      b("how", "How We'll Work", "One Owner, One Number", "I own the plan and report to Dr. Marsh. We meet every Tuesday. The agency keeps running Google Ads, and answers to one number: cost per new patient."),
      b("operator", "Meet Your Operator", "Ada Lindqvist", "Fractional CMO for healthcare and consumer clinics. I work inside the business, with the front desk as much as the owner."),
    ],
  },
  {
    name: "a fractional head of customer success, from a lower-case transcript",
    me: "Priya Raman",
    firm: "Raman Advisory",
    about: "",
    company: "Millbrook AI",
    signer: "Marcus Bell",
    role: "Fractional CCO",
    start: "January 25",
    call: `me: so tell me where it hurts
them: we're at about 180 customers and we lose three or four a month. renewals just surprise us
them: we have two csms, leila and tom, and they're firefighting
me: what does a lost customer cost you
them: average contract is like twenty four k a year
me: ok. i'd do twelve a month for two days a week
them: that's more than we budgeted, we had ten
me: i could do eleven if we commit to six months
them: okay deal
them: we use intercom and salesforce. the ceo, marcus bell, will sign it
me: great, let's start january 25`,
    cases: [CHURN],
    blocks: [
      b("cover", "Cover", "Renewals that stop surprising you", "For Marcus Bell, CEO, Millbrook AI"),
      b("summary", "In short", "Keep the customers you already won", "Millbrook AI has about 180 customers and loses three or four a month. At an average contract near $24,000 a year, that adds up fast. In the next six months we give every renewal an owner, a date and an early warning."),
      b("heard", "What we heard", "Two CSMs, putting out fires", "Leila and Tom are firefighting. Renewals \"just surprise us\". Intercom and Salesforce each hold half the story, and nobody has time to read either.".replace("each hold half the story, and nobody has time to read either", "are in place, but neither one warns you")),
      b("outcomes", "Outcomes", "By the end of the first quarter", "- A renewal calendar for all 180 customers\n- A health score that Leila and Tom trust\n- A save plan for each customer at risk"),
      b("plan", "Plan", "Three phases", "Phase 1: See it\nPull every renewal date out of Salesforce. Call the last few customers who left.\n\nPhase 2: Score it\nBuild a simple health score from Intercom and usage.\n\nPhase 3: Run it\nLeila and Tom run a weekly renewal review. I coach, then step back."),
      b("operator", "Meet your operator", "Priya Raman, Fractional CCO", "I built a health score and a renewal calendar at a data company, and trained the success managers. Churn went from 18% to 9% in a year."),
      b("how", "How we'll work", "Two days a week", "Two days a week, starting January 25. A shared Slack channel for the day to day. A short written update every Friday."),
    ],
  },
  {
    name: "a fractional COO for a lab, long and wordy",
    me: "Jordan Reyes",
    firm: "Reyes Revenue Co",
    about: "",
    company: "Kestrel Bio",
    signer: "Vera Tran",
    role: "Fractional COO",
    start: "March 1",
    call: `[00:02:00] Vera Tran: Kestrel Bio is thirty five people, twenty of them in the lab. We're moving into a second site in Raleigh this summer.
[00:03:10] Vera Tran: Sample turnaround is eleven days and we promise seven. Our biggest customer, Pinecrest Labs, is threatening to leave.
[00:05:00] Jordan Reyes: Who owns turnaround today?
[00:05:12] Vera Tran: Honestly, nobody. Me, at midnight.
[00:07:45] Vera Tran: We had a consultant in, they left us with a 90 page deck. I don't want that.
[00:09:30] Jordan Reyes: I'd come in three days a week. The fee would be twenty two five a month.
[00:09:50] Vera Tran: That's a lot. Could you do twenty?
[00:10:05] Jordan Reyes: I can do twenty if it's a nine month engagement, with 45 days notice.
[00:10:20] Vera Tran: Done. Can you start March 1?
[00:10:30] Jordan Reyes: Yes. And I'd want a daily fifteen minute huddle in the lab from week one.`,
    cases: [CLOSE],
    blocks: [
      b("cover", "Cover", "Seven days, every time", "A plan for Vera Tran and the Kestrel Bio team"),
      b("heard", "What we heard", "Turnaround is eleven days. You promise seven.", "Kestrel Bio has 35 people, 20 of them in the lab, and a second site opening in Raleigh this summer. Samples take 11 days against a promise of 7. Pinecrest Labs, your biggest customer, is threatening to leave.\n\nWhen we asked who owns turnaround, the answer was “Honestly, nobody. Me, at midnight.”"),
      b("outcomes", "Outcomes", "What you will be able to say", "To Pinecrest: \"your samples are on time, and here is the proof\".\nTo your team: who owns each step, and what good looks like.\nTo yourself: midnight is for sleeping.".replace("\"your samples are on time, and here is the proof\"", "your samples are on time, and here is the proof")),
      b("plan", "30/60/90 plan", "Fix the flow, then open Raleigh", "First 30 days\n- Map how a sample moves, step by step, and time each one.\n- Start a daily 15-minute huddle in the lab from week 1.\n- Call Pinecrest Labs together and agree what they need to see.\n\nBy day 60\n- Give turnaround one owner, with the authority to fix it.\n- Remove the two or three steps that add days and no quality.\n\nBy day 90\n- Hold seven days for the samples that matter most.\n- Finish the opening plan for Raleigh: people, equipment, and what moves first.".replace("Remove the two or three steps", "Remove the steps")),
      b("how", "How we'll work", "On the floor, not in a deck", "I'm with you three days a week from March 1, for nine months. You will not get a 90-page deck. You get a one-page weekly note: what moved, what's stuck, and what I need from you.\n\nWe review priorities together each month. If something isn't working, we change it."),
      b("custom", "Why not a full-time hire?", "Speed, and a clean handover", "A full-time COO is the right answer later. Hiring well takes time, and Pinecrest won't wait. I fix the flow now, write down how it runs, and help you hire the person who takes it over."),
    ],
  },
  {
    name: "a hands-on option pair, client in another field",
    me: "Sam Okafor",
    firm: "Okafor Finance",
    about: "Sam Okafor advises energy and climate companies on finance.",
    company: "Larkfield Energy",
    signer: "Marcus Bell",
    role: "Fractional CFO",
    start: "mid January",
    call: `Marcus Bell: We install solar for schools. Fifty two projects last year, and we still don't know which ones made money.
Sam Okafor: How do you track cost per project?
Marcus Bell: Badly. It's in Procore, sort of. Our controller is Leah Stone, she's great, she's drowning.
Marcus Bell: We're raising in the second half, probably eight million. Investors asked for unit economics and we had nothing.
Sam Okafor: So project margin first, then the model for the raise.
Marcus Bell: Exactly.
Sam Okafor: I'd say thirteen five a month, two days a week, six months.
Marcus Bell: Fine by me. Send it over. Start mid January?
Sam Okafor: Works.`,
    cases: [CLOSE],
    blocks: [
      b("cover", "Cover", "Know which projects make money, before you raise", "Larkfield Energy. Prepared for Marcus Bell."),
      b("heard", "What we heard", "52 projects, and no margin by project", "Larkfield installed solar at schools across 52 projects last year. Cost sits in Procore, sort of. Leah Stone, your controller, is great and she's drowning. You plan to raise about $8 million in the second half, and investors have already asked for unit economics."),
      b("outcomes", "Outcomes", "Three things you'll have", "- Margin on every project, open and closed\n- Unit economics an investor can check line by line\n- A model for the raise that ties back to the books"),
      b("plan", "Plan and timeline", "Margin first, then the model", "Month 1: Project margin\nTie every cost in Procore to a project. Leah and I do the first ten together.\n\nMonths 2 to 3: Unit economics\nAgree the few numbers that matter, and how each is worked out.\n\nMonths 4 to 6: The raise\nBuild the model, the data room and the answers to the hard questions.".replace("Leah and I do the first ten together.", "Leah and I do the first few together.")),
      b("how", "How we'll work", "Two days a week, beside Leah", "I work two days a week for six months, starting mid January. Leah stays in charge of the books. I take the investor questions off her desk."),
      b("operator", "Meet your operator", "Sam Okafor", "I advise energy and climate companies on finance. At a freight company, I rebuilt the close checklist and moved reconciliations to a weekly rhythm, and the close went from 22 days to 5 days."),
    ],
  },
  {
    name: "an advisory for a small shop, written plainly",
    me: "Lena Hart",
    firm: "Hart & Vale",
    about: "Fractional CRO. Former founder.",
    company: "Juniper Field",
    signer: "Dana Whitfield",
    role: "Sales advisor",
    start: "January 5",
    call: `Dana Whitfield: It's me and two salespeople. We sell garden sensors to parks departments. Sales cycle is nine months and it kills us.
Lena Hart: Why so long?
Dana Whitfield: Budgets reset in July. If we miss that window we wait a year.
Lena Hart: Then the job is to be in the budget by May.
Dana Whitfield: Yes! Exactly that.
Lena Hart: Is it the RFPs?
Dana Whitfield: We lose every RFP to Coppervale Health, of all people. They have a grants team.
Lena Hart: I would do an advisory at four thousand a month, one day a week, month to month.
Dana Whitfield: I like that. Let me think on it over the holidays.`,
    cases: [],
    blocks: [
      b("cover", "Cover", "Be in the budget by May", "Dana, here is how we get Juniper Field into next year's parks budgets before they lock."),
      b("heard", "What we heard", "A nine-month cycle that hangs on one window", "Parks departments reset their budgets in July. Miss that window and you wait a year. It's you and two salespeople, and Coppervale Health keeps winning the RFPs because it has a grants team."),
      b("plan", "The plan", "Work back from July", "January and February: pick the parks departments worth chasing, and find who writes each budget.\nMarch and April: get a line for sensors into those budgets.\nMay: every target has a number next to your name.\nJune: step in where a department wavers."),
      b("how", "How we'll work", "One day a week, month to month", "Hart & Vale works with you one day a week. We go month to month, so you can stop any time. Expect plain talk and a short list."),
      b("custom", "What we need from you", "Your side of it", "- The list of every department you've talked to\n- Thirty minutes with each salesperson\n- A yes or no within a day when we ask".replace("- Thirty minutes with each salesperson\n", "- Time with each salesperson\n")),
    ],
  },
];
