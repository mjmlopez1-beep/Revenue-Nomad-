/**
 * Short SOWs for scripts/test-money-sow.mts, each with one thing said one way, and what Merlin's rules alone must make of it:
 * the check card ("= ") and the questions in their order ("? "), with the buttons in [ ] where they are not the usual ones and in
 * { } what the name's field starts with. Whatever can be read two ways is asked, never stated. Read on December 24, 2026.
 *
 * Everybody in them is made up.
 */
import type { SowDraft } from "../lib/moneyTypes";

const USUAL: Record<string, string> = {
  kind: "By the month / By the hour / For a project",
  until: "Month to month / 3 months / 6 months / 12 months",
  then: "Month to month / It renews / It ends",
  early: "No / Yes, 30 days' notice / Yes, 60 days' notice / Not sure",
  notice: "None / 30 days / 60 days / Not sure",
  signed: "Yes, signed / Said yes, not signed",
};
type Read = Pick<SowDraft, "name" | "rows" | "asks">;
/** "Earned monthly: $8,500" is $8,500 a month: the line's name is checked with its amount. */
export const paidAs = (r: { label?: string; value: string }): string => (r.label === "Earned monthly" ? `${r.value} a month` : r.value);
export const cardOf = (d: Read): string => [`client: ${d.name ?? "?"}`, ...d.rows.map((r) => `${r.k}: ${paidAs(r)}`)].join(" | ");
export const questionsOf = (d: Read): string =>
  d.asks
    .map((a) => {
      const buttons = a.choices.map((c) => c.label).join(" / ");
      return `${a.k}${buttons && buttons !== USUAL[a.k] ? ` [${buttons}]` : ""}${a.guess ? ` {${a.guess}}` : ""}`;
    })
    .join(" | ");

export interface Shape {
  id: string;
  /** What the file is called, where that matters. */
  file: string;
  text: string[];
  card: string;
  asks: string;
}
export const shapes = (all: string): Shape[] =>
  all
    .trim()
    .split(/^== /m)
    .slice(1)
    .map((one) => {
      const [id, ...lines] = one.trimEnd().split("\n");
      const of = (sign: string) => lines.find((l) => l.startsWith(`${sign} `))?.slice(2) ?? "";
      return { id, file: lines.find((l) => l.startsWith("file: "))?.slice(6) ?? "SOW.docx", text: lines.filter((l) => !/^(?:= |\? |file: )/.test(l)), card: of("="), asks: of("?") };
    });

export const SHAPES: Shape[] = shapes(`
== firm
Client: Norwood Dental
The retainer is $4,200 a month, and I lead sales for it two days a week.
We start on January 11, 2027 and the term is nine months.
The first 60 days are fixed. From then on each side may leave with 45 days' notice.
= client: Norwood Dental | amount: $4,200 a month | start: January 11, 2027 | until: October 10, 2027 | early: With 45 days' notice, from March 12 | notice: 45 days
? then | signed
== dmy
Client: Norwood Dental
The fee is $5,200 per month for the services in this agreement.
The work begins on 4 January 2027 and ends on 30 June 2027.
= client: Norwood Dental | amount: $5,200 a month | start: January 4, 2027 | until: June 30, 2027
? then | early | notice | signed
== ifrow
# Proposal for Kestrel Bio
The fee is $6,400 a month. The engagement runs from January 4, 2027 to June 30, 2027.
## If plans change
| If this happens | What we do
| You need me for longer | We carry on month to month, at the same fee
| Your board says no | You owe nothing for the month after
= client: Kestrel Bio | amount: $6,400 a month | start: January 4, 2027 | until: June 30, 2027
? then | early | notice | signed
== monthbymonth
# Proposal for Kestrel Bio
## The plan, month by month
| January | Numbers everybody trusts
| February | A forecast that holds
The fee is $6,400 a month. The engagement runs from January 4, 2027 to June 30, 2027.
= client: Kestrel Bio | amount: $6,400 a month | start: January 4, 2027 | until: June 30, 2027
? then | early | notice | signed
== openenroll
# Proposal for Coppervale Health
I run the people team while your chief people officer is away. My fee is $11,000 a month.
Open enrollment runs from January 18 to January 29, and I lead it.
The engagement starts on January 11, 2027 and ends on May 28, 2027.
= client: Coppervale Health | amount: $11,000 a month | start: January 11, 2027 | until: May 28, 2027 | then: Ends
? early | signed
== vesting
# Advisory agreement
Client: Millbrook AI
The retainer is $5,000 a month, plus 0.25% in stock options, vesting over 24 months with a six month cliff.
The term is twelve months from February 1, 2027.
= client: Millbrook AI | amount: $5,000 a month | start: February 1, 2027 | until: January 31, 2028
? then | early | notice | signed
== setup
# Proposal for Norwood Dental
There is a one-time set-up fee of $3,500, and the retainer is $6,200 a month.
The engagement starts on February 1, 2027 and runs for twelve months.
= client: Norwood Dental | also: $3,500 | amount: $6,200 a month | start: February 1, 2027 | until: January 31, 2028
? then | early | notice | signed
== costs
# A pricing project for Alderbrook Labs
It costs $18,000, all in, travel included.
Work starts on January 4, 2027 and ends on March 26, 2027.
= client: ? | amount: $18,000 once | start: January 4, 2027 | until: March 26, 2027
? name [Alderbrook Labs] | payments [At the start / Half and half / At the end] | signed
== dayrate
# Interim COO for Dunmere Freight
My rate is $1,400 a day, plus expenses. I expect it to take 30 days, so $42,000 before expenses.
I start on January 4, 2027.
= client: ? | start: January 4, 2027
? name [Dunmere Freight] | amount [$42,000 once] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== packages
# Proposal for Pinecrest Labs
## What it costs
One price for the whole project. Pick one.
## The essentials
$12,000
The plan, and a call every week.
## The full job
$21,000
All of the above, and I lead it day to day.
= client: Pinecrest Labs
? amount [$12,000 once / $21,000 once] | start | until | payments [At the start / Half and half / At the end] | signed
== paytable
# Project for Birchwell Software
The project fee is $18,000.
| Payment | When
| $9,000 | On signing
| $9,000 | On completion
Work starts on January 4, 2027 and is complete by February 26, 2027.
= client: ? | amount: $18,000 once | start: January 4, 2027 | until: February 26, 2027 | payments: Half and half
? name [Birchwell Software] | signed
== hoursrate
# Year two for Kestrel Bio
Ten hours a month at $300 an hour, so $3,000 a month.
The engagement runs from January 1, 2027 to December 31, 2027.
= client: ? | amount: $3,000 a month | start: January 1, 2027 | until: December 31, 2027
? name [Kestrel Bio] | then | early | notice | signed
== trial
# Engagement letter
Dear Marcus,
I would serve as fractional general counsel to Larkfield Energy at $7,000 a month, beginning January 4, 2027.
Let's try this for five months. Afterwards the work rolls on monthly, and each of us may stop it by giving thirty days' notice.
Agreed for Larkfield Energy: ______________
= client: Larkfield Energy | amount: $7,000 a month | start: January 4, 2027 | until: June 3, 2027 | then: Month to month | notice: 30 days
? early [No / Yes, 30 days' notice / Not sure] | signed
== covered
# Proposal for Larkfield Energy
The retainer is $9,000 a month. I start on January 4, 2027.
## Where I have done this
Pinecrest Labs. I covered for their CFO for five months while she was away.
Alderbrook Labs. A six month retainer that turned into two years.
= client: Larkfield Energy | amount: $9,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== auditretainer
# RevOps audit, then a retainer, for Harborline Data
| What | When | How much
| Audit | January 4 to January 29 | $9,500, paid once
| Retainer | February 1 to July 31 | $5,500 a month
The retainer can be stopped by you or me with 45 days' notice.
= client: ? | also: $9,500 | amount: $5,500 a month | early: With 45 days' notice | notice: 45 days
? name [Harborline Data] | start [January 4, 2027 / February 1, 2027] | until | then | signed
== leave
# Cover for your head of finance
Client: Coppervale Health
Dana goes on leave on January 11 and comes back May 17.
My fee is $12,500 a month.
You or I can stop with 30 days' notice. If Dana comes back early, ten days' notice will do.
= client: Coppervale Health | amount: $12,500 a month | early: With 30 days' notice | notice: 30 days
? start [January 11, 2027] | until [Month to month / May 17, 2027] | then | signed
== between
# Terms
This is between Tran Advisory LLC and Kestrel Bio, Inc.
The retainer is $6,000 a month from January 4, 2027.
= client: Kestrel Bio | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== threefirm
# Advisory seat for Millbrook AI
| Fee | $3,600 at the start of each month, $21,600 over the six months
| Stopping | Fixed for the first three months, then you or I can stop with 14 days' notice
I start on January 4, 2027.
= client: ? | amount: $3,600 a month | start: January 4, 2027 | early: With 14 days' notice, from April 4 | notice: 14 days
? name [Millbrook AI] | until | then | signed
== fourweeks
# Finance cover for Dunmere Freight
The fee is $8,800 a month.
My first day is Tuesday 2 March 2027 and my last day is Friday 26 November 2027.
Notice. Three weeks from either side, by email.
= client: ? | amount: $8,800 a month | start: March 2, 2027 | until: November 26, 2027 | early: With 21 days' notice | notice: 21 days
? name [Dunmere Freight] | then | signed
== sprint
# A 12 week pricing sprint for Kestrel Bio
$24,000 covers the whole sprint: half when we begin, half when we finish.
We start on Monday, January 11, 2027.
= client: ? | start: January 11, 2027 | until: April 4, 2027
? name [Kestrel Bio] | amount [$24,000 once] | then | early | notice | payments [At the start / Half and half / At the end] | signed
== program
# Proposal for Norwood Dental
I will build a 12 week onboarding program for new front desk staff, and an eight week sprint on pricing.
The retainer is $6,500 a month. The term is six months from January 4, 2027.
= client: Norwood Dental | amount: $6,500 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== wordsonly
# Letter
Dear Marcus, I would be glad to help Larkfield Energy as fractional CFO.
My fee is eight thousand dollars a month, and I can start on January 4, 2027.
= client: ? | amount: $8,000 a month | start: January 4, 2027
? name [Larkfield Energy] | until | then | early | notice | signed
== twopeople
# A plan for spring
For Marcus Bell and Renee Oduya
From Vera Tran, fractional Chief Product Officer
The project costs $20,000 and starts on January 4, 2027.
= client: ? | amount: $20,000 once | start: January 4, 2027
? name [Marcus Bell and Renee Oduya] | until | payments [At the start / Half and half / At the end] | signed
== cover
# Filling in as head of sales
Vera Tran for Norwood Dental
My fee is $205 an hour. Never more than 60 hours a month.
We start on Monday, January 4, 2027.
= client: Norwood Dental | amount: $205 an hour for up to 60 hours a month | start: January 4, 2027
? until | then | early | notice | signed
== title
# Statement of work
Prepared for Dana Whitfield, Managing Director Norwood Dental
The retainer is $4,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $4,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== xname
Norwood Dental x Vera: RevOps proposal
The retainer is $4,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $4,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== address
file: SOW final v2.pdf
# Statement of work
The Consultant leads sales two days a week for $6,000 a month, starting January 4, 2027.
Send invoices to accounts@birchwellsoftware.com by the first of the month.
= client: ? | amount: $6,000 a month | start: January 4, 2027
? name {birchwellsoftware.com} | until | then | early | notice | signed
== filename
file: Birchwell Software - SOW v2 (signed).pdf
# Statement of work
The Consultant leads sales two days a week for $6,000 a month, starting January 4, 2027.
= client: ? | amount: $6,000 a month | start: January 4, 2027
? name {Birchwell Software} | until | then | early | notice | signed
== filelower
file: birchwell-software_sow_final.docx
# Statement of work
The Consultant leads sales two days a week for $6,000 a month, starting January 4, 2027.
= client: ? | amount: $6,000 a month | start: January 4, 2027
? name {Birchwell Software} | until | then | early | notice | signed
== filetext
file: birchwell_sow.docx
# Statement of work
The Consultant leads sales two days a week for $6,000 a month, starting January 4, 2027.
Birchwell Software buys its own tools. The work product belongs to Birchwell Software once it is paid for.
= client: ? | amount: $6,000 a month | start: January 4, 2027
? name [Birchwell Software] | until | then | early | notice | signed
== capitals
# STATEMENT OF WORK
CLIENT: BIRCHWELL SOFTWARE, INC.
The Consultant leads sales for Birchwell Software for $6,000 a month, starting January 4, 2027.
= client: Birchwell Software | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== onlycapitals
# STATEMENT OF WORK
CLIENT: BIRCHWELL SOFTWARE, INC.
The fee is $6,000 a month, starting January 4, 2027.
= client: Birchwell Software | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== capsinitials
CLIENT: MILLBROOK AI LLC
The fee is $6,000 a month, starting January 4, 2027.
= client: MILLBROOK AI | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== dba
This SOW is between Birchwell Holdings, LLC, a Delaware company, d/b/a Birchwell Software ("Client") and Vera Tran ("Consultant").
The fee is $6,000 a month, starting January 4, 2027.
= client: Birchwell Software | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== dba2
Client: Birchwell Holdings, Inc. (dba Birchwell Software)
The fee is $6,000 a month, starting January 4, 2027.
= client: Birchwell Software | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== legal
This SOW is between Birchwell Software, L.L.C. (the "Client") and Tran Advisory LLC (the "Consultant").
The fee is $6,000 a month, starting January 4, 2027.
= client: Birchwell Software | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== ampersand
Client: Bell & Oduya Freight, Inc.
The fee is $6,000 a month, starting January 4, 2027.
= client: Bell & Oduya Freight | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== ampersandcaps
CLIENT: BELL & ODUYA FREIGHT CO.
The fee is $6,000 a month, starting January 4, 2027.
= client: Bell & Oduya Freight Co | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== story
# Proposal for Norwood Dental
Dear Marcus,
Last year I wrote the growth plan for Pinecrest Labs, and their sales doubled in nine months. I would like to do the same for you.
My fee is $7,000 a month, starting January 4, 2027.
= client: Norwood Dental | amount: $7,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== story2
# A better first quarter
Dear Marcus,
Last year I wrote the growth plan for Pinecrest Labs, and their sales doubled in nine months. I would like to do the same for Norwood.
The board pack I prepared for Kestrel Bio is attached.
My fee is $7,000 a month, starting January 4, 2027.
= client: ? | amount: $7,000 a month | start: January 4, 2027
? name [Kestrel Bio] | until | then | early | notice | signed
== capped
Client: Norwood Dental
My fee is $6,000 a month, capped at 25 hours, plus a commission of 5% of new revenue.
The engagement starts on January 4, 2027 and runs for six months.
= client: Norwood Dental | amount: $6,000 a month | share: 5% of new revenue | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== capped2
Client: Norwood Dental
The rate is $200 an hour for up to 30 hours a month.
The engagement starts on January 4, 2027 and runs for six months.
= client: Norwood Dental | amount: $200 an hour for up to 30 hours a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== recent
# Proposal for Norwood Dental
The retainer is $7,000 a month from January 4, 2027.
## Recent work
Kestrel Bio. A six month retainer at $9,500 a month. Ended June 30, 2026.
Pinecrest Labs. Fractional CFO, 14 months.
## Next steps
Reply to this and I will send the agreement.
= client: Norwood Dental | amount: $7,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== recentodd
# Proposal for Norwood Dental
My price is seven thousand dollars monthly.
## People I have helped this way
Kestrel Bio. A six month retainer. The fee was $9,500 a month.
Pinecrest Labs. The term is 14 months, at a retainer of $8,000 a month.
= client: Norwood Dental | amount: $7,000 a month
? start | until | then | early | notice | signed
== nomention
# SOW
Client: Norwood Dental
Kestrel Bio pays a retainer of $9,000 a month for the same work.
= client: Norwood Dental
? amount [$9,000 a month] | start | until | then | early | notice | signed
== monthly2
Client: Norwood Dental
Months 1 to 3: $6,000 a month. Months 4 onward: $8,000 a month.
Start date: 1/4/2027. End date: 1/3/2028.
= client: Norwood Dental | amount: $6,000 a month | steps: $8,000 a month
? start [January 4, 2027 / April 1, 2027] | until | then | early | notice | signed
== eom
Client: Norwood Dental
Fees: $8,000 due on the first day of each month.
Term: Jan 4, 2027 through Jun 30, 2027, then month-to-month on 30 days written notice from either party.
= client: Norwood Dental | amount: $8,000 a month | start: January 4, 2027 | until: June 30, 2027 | then: Month to month | notice: 30 days
? early [No / Yes, 30 days' notice / Not sure] | signed
== perweek
Client: Norwood Dental
I will work two days a week at $1,500 per day, billed monthly.
Start January 4, 2027. You or I may stop with two weeks notice.
= client: Norwood Dental | start: January 4, 2027 | early: With 14 days' notice | notice: 14 days
? amount [$13,000 a month] | until | then | signed
== emails
Client: Norwood Dental
We agreed on 7k a month from the 4th of January 2027, with a three month minimum. After that you or I may stop with 30 days notice.
= client: Norwood Dental | early: With 30 days' notice, after the first 3 months | notice: 30 days
? amount [$7,000 a month] | start | until | then | signed
== deposit
Client: Norwood Dental
The project fee is $20,000. A deposit of $10,000 is due on signing and the balance of $10,000 on completion.
Work starts January 4, 2027 and should take about eight weeks.
= client: Norwood Dental | amount: $20,000 once | start: January 4, 2027 | payments: Half and half
? until [February 28, 2027] | signed
== optout
Client: Norwood Dental
Retainer: $9,000/month
Term: 12 months from January 4, 2027
Either party may opt out at the end of month 3, 6 or 9 with 15 days' notice.
= client: Norwood Dental | amount: $9,000 a month | start: January 4, 2027 | until: January 3, 2028 | notice: 15 days
? then | early [No / Yes, 15 days' notice / Yes, once by April 3 / Not sure] | signed
== discount
Client: Norwood Dental
My normal rate is $10,000 a month. For Norwood Dental I will do it for $8,000 a month for the first six months.
Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$10,000 a month / $8,000 a month] | until | then | early | notice | signed
== oldnew
Client: Norwood Dental
Our current retainer of $6,000 a month goes up to $7,500 a month on February 1, 2027.
All other terms stay the same.
= client: Norwood Dental
? amount [$6,000 a month / $7,500 a month] | start | until | then | early | notice | signed
== paused
Client: Norwood Dental
Retainer $5,000 a month. Starts January 4, 2027. You can pause any month with 10 days' notice.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early [No / Yes, 10 days' notice / Not sure] | notice [10 days / Not sure] | signed
== twoclients
# Statement of Work
Between Vera Tran and Norwood Dental, a division of Coppervale Health, Inc.
The retainer is $5,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== guarantor
# Statement of Work
This SOW is under the Master Services Agreement between Coppervale Health, Inc. and Tran Advisory LLC dated March 3, 2026.
The work is for Norwood Dental, which Coppervale Health owns.
The retainer is $5,000 a month from January 4, 2027.
= client: Coppervale Health | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== fourth
Client: Norwood Dental
The fee is $7,000 a month from the 4th of January 2027 to the 30th of June 2027.
= client: Norwood Dental | amount: $7,000 a month | start: January 4, 2027 | until: June 30, 2027
? then | early | notice | signed
== dash
Client: Norwood Dental
Fee: $7,000 per month
Start: 04-Jan-2027
End: 30-Jun-2027
= client: Norwood Dental | amount: $7,000 a month | start: January 4, 2027 | until: June 30, 2027
? then | early | notice | signed
== quarterend
Client: Norwood Dental
Retainer: $9,000/month from January 4, 2027.
Each side may stop with 30 days' notice before the end of any month.
= client: Norwood Dental | amount: $9,000 a month | start: January 4, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== paper
Statement of Work prepared for Norwood Dental
The retainer is $7,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $7,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== paper2
Thank you for your time last week. I am pleased to submit this proposal for fractional finance leadership to Norwood Dental.
The retainer is $7,000 a month from January 4, 2027.
= client: ? | amount: $7,000 a month | start: January 4, 2027
? name [Norwood Dental] | until | then | early | notice | signed
== past
# Proposal
Client: Norwood Dental
I was the fractional CFO for Kestrel Bio from March 2, 2024 to June 30, 2025.
In 2025 I worked with Pinecrest Labs for nine months at $9,000 a month.
Fee: $7,000 a month
Start: January 4, 2027
= client: Norwood Dental | amount: $7,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== teamdates
# Statement of Work
Client: Norwood Dental
Fee: $7,000 a month
Your new office opens on March 1, 2027, and the lease for the old one ends April 30, 2027.
The board meets on January 20. The budget is due by February 12, 2027.
Your school year runs from August 16, 2027 to May 26, 2028.
= client: Norwood Dental | amount: $7,000 a month
? start | until | then | early | notice | signed
== hoursmonth
Client: Norwood Dental
10 hours/week @ $250/hr, invoiced monthly. Start 1/4/27. No minimum.
= client: Norwood Dental | minHours: None
? amount [$250 an hour] | start [January 4, 2027 / April 1, 2027] | until | then | early | notice | signed
== weekly
Client: Norwood Dental
Fee: $2,500/week for 12 weeks. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027 | until: March 28, 2027
? amount [$10,833.33 a month] | then | early | notice | signed
== feeschedule
Client: Norwood Dental
| Milestone | Date | Amount
| Kickoff | January 4, 2027 | $8,000
| Draft plan | February 1, 2027 | $8,000
| Final plan | March 1, 2027 | $8,000
| Total | | $24,000
= client: Norwood Dental | amount: $24,000 once | start: January 4, 2027 | payments: $8,000 on January 4 | payments1: $8,000 on February 1 | payments2: $8,000 on March 1
? until | signed
== annual
Client: Norwood Dental
Annual fee: $96,000, paid in twelve equal monthly payments of $8,000.
Term: January 1, 2027 to December 31, 2027. Renews each year unless either side gives 60 days' notice.
= client: Norwood Dental | amount: $8,000 a month | start: January 1, 2027 | until: December 31, 2027 | then: Renews for 12 months | notice: 60 days
? early | signed
== guaranteed
Client: Norwood Dental
My rate is $225 an hour. You will be billed for at least 20 hours every month, used or not.
The engagement starts January 4, 2027.
= client: Norwood Dental | amount: $225 an hour | minHours: 20 hours | start: January 4, 2027
? hours [Not sure] | until | then | early | notice | signed
== retro
# Statement of Work
Client: Norwood Dental
This SOW is dated January 11, 2027 but covers work from December 1, 2026.
Fee: $7,000 a month. Term: six months.
= client: Norwood Dental | amount: $7,000 a month | until: 6 months from the first day
? start [December 1, 2026] | then | early | notice | signed
== escalate
Client: Norwood Dental
The fee is $8,000 a month in year one and $8,400 a month in year two.
Term: January 1, 2027 to December 31, 2028.
= client: Norwood Dental | start: January 1, 2027 | until: December 31, 2028
? amount [$8,000 a month / $8,400 a month] | then | early | notice | signed
== convert
# Statement of Work
Client: Norwood Dental
The fee is $8,000 a month for a six month term starting January 4, 2027.
If Norwood Dental hires Vera Tran full time during the term, a conversion fee of $25,000 is due.
Either party may terminate on 30 days written notice after the first 60 days.
= client: Norwood Dental | amount: $8,000 a month | start: January 4, 2027 | until: July 3, 2027 | early: With 30 days' notice, from March 5 | notice: 30 days
? then | signed
== openended
Client: Norwood Dental
The retainer is $5,000 a month from January 4, 2027. No set-up fee, no minimum. You or I may stop with 30 days' notice.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: Month to month | notice: 30 days
? signed
== sevenk
Client: Norwood Dental
Fee: 7k per month. Start: January 4, 2027. Your site gets 9k a month in visits.
= client: Norwood Dental | start: January 4, 2027
? amount [$7,000 a month] | until | then | early | notice | signed
== breach
Client: Norwood Dental
The retainer is $5,000 a month from January 4, 2027. The term is twelve months.
Either party may terminate for material breach on 30 days' written notice if the breach is not cured. Either party may terminate this agreement for convenience on 60 days' written notice.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 60 days' notice | notice: 60 days
? then | signed
== twonotices
Client: Norwood Dental
The retainer is $5,000 a month from January 4, 2027. The term is twelve months.
The Client may end this SOW on 30 days' notice. The Consultant may end this SOW on 60 days' notice.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== twonotices2
Client: Norwood Dental
The retainer is $5,000 a month from January 4, 2027. The term is twelve months.
The Client may end this SOW with 30 days' written notice, and the Consultant with 60 days' written notice.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early | notice [30 days / 60 days / Not sure] | signed
== twonotices3
Client: Norwood Dental
The retainer is $5,000 a month from January 4, 2027. The term is twelve months.
The Consultant may terminate on sixty (60) days' notice and the Client may terminate on fifteen (15) days' notice.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early [No / Yes, 60 days' notice / Yes, 15 days' notice / Not sure] | notice [60 days / 15 days / Not sure] | signed
== successive
Client: Norwood Dental
The retainer is $5,000 a month.
Term: The initial term is three months from January 4, 2027, with automatic renewal for successive one-month periods unless either party gives 15 days' notice.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: April 3, 2027 | then: Renews for 1 month | notice: 15 days
? early | signed
== overage
Client: Norwood Dental
The fee is $5,000 per month for up to 20 hours a month. Additional hours are $250 per hour.
Start date: January 4, 2027. Term: 6 months.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== biweekly
Client: Norwood Dental
The fee is $4,000 every two weeks, starting January 4, 2027.
= client: Norwood Dental
? amount [$8,666.67 a month] | start [January 4, 2027] | until | then | early | notice | signed
== biweekly2
Client: Norwood Dental
Fee: $4,000 bi-weekly
Start: January 4, 2027
= client: Norwood Dental | start: January 4, 2027
? amount [$8,666.67 a month] | until | then | early | notice | signed
== semimonthly
Client: Norwood Dental
Fee: $4,000 paid twice a month
Start: January 4, 2027
= client: Norwood Dental | start: January 4, 2027
? amount [$8,000 a month] | until | then | early | notice | signed
== semimonthly2
Client: Norwood Dental
The monthly retainer is $8,000, paid in two halves of $4,000 on the 1st and the 15th.
Start: January 4, 2027
= client: Norwood Dental | amount: $8,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== tcv
Client: Norwood Dental
The total contract value is $72,000, payable in 12 monthly installments of $6,000.
The term is January 1, 2027 through December 31, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 1, 2027 | until: December 31, 2027
? then | early | notice | signed
== entered
# Statement of Work
This SOW is entered into as of December 15, 2026 by and between Norwood Dental, LLC ("Client") and Vera Tran ("Consultant").
Services will commence on January 4, 2027. The fee is $6,000 per month.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== slashes
Client: Norwood Dental
Term: 01/04/2027 - 06/30/2027
Fee: $6,000/month
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: June 30, 2027
? then | early | notice | signed
== slashes2
Client: Norwood Dental
Start date: 02/03/2027
End date: 08/31/2027
Fee: $6,000/month
= client: Norwood Dental | amount: $6,000 a month | start: February 3, 2027 | until: August 31, 2027
? then | early | notice | signed
== weekof
Client: Norwood Dental
Kickoff is the week of January 11, 2027. The fee is $6,000 a month for four months.
= client: Norwood Dental | amount: $6,000 a month | until: 4 months from the first day
? start [January 11, 2027] | then | early | notice | signed
== contact
| Client Name | Norwood Dental
| Client Contact | Dana Whitfield, COO
| Client Address | 12 Elm Street, Denver, CO 80202
| Start Date | January 4, 2027
| Monthly Fee | $6,000
| Overage Rate | $225 per hour
| Initial Term | 6 months
| Notice Period | 30 days
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== person
Client: Dana Whitfield, Norwood Dental
The fee is $6,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== msa
# Statement of Work No. 3
This Statement of Work No. 3 is issued under the Master Services Agreement dated June 1, 2025 between Norwood Dental, Inc. ("Client") and Tran Advisory LLC ("Consultant").
This SOW replaces the Statement of Work dated March 1, 2026.
Fee: $6,000 per month. The term of this SOW begins on January 4, 2027 and ends on December 31, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: December 31, 2027 | then: Ends
? early | signed
== cappedhours
Client: Norwood Dental
Services are billed at $200 per hour, not to exceed $50,000 in total without written approval.
Work starts on January 4, 2027.
= client: Norwood Dental | amount: $200 an hour | start: January 4, 2027
? hours [Not sure] | until | then | early | notice | signed
== quarterbilled
Client: Norwood Dental
The fee is $15,000 per quarter, billed monthly at $5,000.
Start date: January 4, 2027
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== half
Client: Norwood Dental
The fee for January is $3,000, as the work starts mid-month on January 18, 2027. From February 1, 2027 the fee is $6,000 per month.
= client: Norwood Dental | amount: $6,000 a month
? start | until | then | early | notice | signed
== tools
Client: Norwood Dental
The retainer is $6,000 a month plus $1,000 a month for software tools. It starts January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month
? start [January 4, 2027] | until | then | early | notice | signed
== raise
Client: Norwood Dental
The retainer is $6,000 a month. It goes up by 5% on January 1, 2028. The engagement starts January 4, 2027 and runs for two years.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2029
? steps [$6,300 from January 2028 / No, the same price] | then | early | notice | signed
== minterm
Client: Norwood Dental
There is a minimum commitment of three months. The fee is $6,000 a month from January 4, 2027. After the first three months this continues month to month until either side gives 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: April 3, 2027 | early: No | then: Month to month | notice: 30 days
? signed
== noend
Client: Norwood Dental
Fee: $6,000/month
Start: January 4, 2027
Term: Ongoing
Notice: 30 days
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: Month to month | notice: 30 days
? signed
== tbd
Client: Norwood Dental
Fee: $6,000/month
Start: TBD
Term: 6 months
= client: Norwood Dental | amount: $6,000 a month | until: 6 months from the first day
? start | then | early | notice | signed
== signedclient
Client: Norwood Dental
Fee: $6,000/month from January 4, 2027.
Signature: ______________ Date: ________
Signature: Vera Tran Date: December 20, 2026
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== bothsigned
Client: Norwood Dental
Fee: $6,000/month from January 4, 2027.
Norwood Dental
By: /s/ Dana Whitfield
Date: December 21, 2026
Consultant
By: /s/ Vera Tran
Date: December 20, 2026
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | signed: December 21, 2026
? until | then | early | notice
== prorata
Client: Norwood Dental
$6,000 per month. January is prorated to $5,400 because work starts January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | first [$5,400 until full months start on February 1 / $5,400 / No, the same] | signed
== freeweek
Client: Norwood Dental
Your first two weeks are free. After that the fee is $6,000 a month. We start on January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month] | until | then | early | notice | signed
== vacation
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027.
I will give 30 days' notice before I take any time off. I am away August 2 to August 13, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== valid
Client: Norwood Dental
This proposal is valid until January 31, 2027. Fee: $6,000 a month. We can start as soon as January 11, 2027.
= client: Norwood Dental | amount: $6,000 a month
? start [January 11, 2027] | until | then | early | notice | signed
== options3
Client: Norwood Dental
| | Light | Standard | Full
| Days a month | 4 | 8 | 12
| Price a month | $4,000 | $7,500 | $10,500
Start: January 4, 2027
= client: Norwood Dental | start: January 4, 2027
? amount [$4,000 a month / $7,500 a month / $10,500 a month] | until | then | early | notice | signed
== chosen
Client: Norwood Dental
Option A: $4,000 a month for four days. Option B: $7,500 a month for eight days.
Norwood Dental has chosen Option B. Start: January 4, 2027
= client: Norwood Dental
? amount [$4,000 a month / $7,500 a month] | start [January 4, 2027] | until | then | early | notice | signed
== renewalof
# Renewal
Client: Norwood Dental
The current term ends December 31, 2026. This renewal runs from January 1, 2027 to December 31, 2027 at $6,500 a month, up from $6,000 a month.
= client: Norwood Dental | amount: $6,500 a month | start: January 1, 2027 | until: December 31, 2027
? then | early | notice | signed
== extension
# Extension
Client: Norwood Dental
The agreement that ends on January 31, 2027 is extended by six months, to July 31, 2027. The fee stays $6,000 a month.
= client: Norwood Dental | amount: $6,000 a month | until: July 31, 2027
? start | then | early | notice | signed
== pilot
# Proposal for Norwood Dental
We begin with a 90-day pilot at $4,000 a month from January 11, 2027. If we both like it, we move to $7,500 a month for nine months.
= client: Norwood Dental | start: January 11, 2027
? amount [$4,000 a month / $7,500 a month] | until | then | early | notice | signed
== phases
Client: Norwood Dental
Phase 1 (January 2027): $12,000 fixed. Phase 2 (February to June 2027): $7,000 a month.
= client: Norwood Dental
? amount [$12,000 once / $7,000 a month] | start | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== days2
Client: Norwood Dental
I will work Tuesdays and Thursdays at $1,800 a day, about $14,400 a month. Start: January 5, 2027.
= client: Norwood Dental | start: January 5, 2027
? amount [$14,400 a month] | until | then | early | notice | signed
== net15
Client: Norwood Dental
Retainer: $7,500/mo, billed on the 1st, net 15
Start: January 4, 2027
Cancellation: either party, 30 days' notice, after the initial 90 days
= client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | early: With 30 days' notice, from April 4 | notice: 30 days
? until | then | signed
== cancel2
Client: Norwood Dental
Retainer: $7,500/mo from January 4, 2027
Cancel at any time on two weeks' notice.
= client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | early: With 14 days' notice | notice: 14 days
? until | then | signed
== noyear
# Proposal
December 18, 2026
Client: Norwood Dental
Start: Monday, Jan 11
Fee: $7,500/mo
Duration: 6 months
= client: Norwood Dental | amount: $7,500 a month | start: January 11, 2027 | until: July 10, 2027
? then | early | notice | signed
== janjun
Client: Norwood Dental
Duration: Jan - Jun 2027
Fee: $10k/month
= client: Norwood Dental | amount: $10,000 a month | start: January 2027 | until: June 30, 2027
? then | early | notice | signed
== quarter1
Client: Norwood Dental
Engagement: Q1 2027
Fee: 10K USD per month
= client: Norwood Dental | amount: $10,000 a month
? start | until | then | early | notice | signed
== usd
Client: Norwood Dental
Fee: USD 10,000 monthly
Period of performance: 1/4/27 - 12/31/27
= client: Norwood Dental | amount: $10,000 a month | start: January 4, 2027 | until: December 31, 2027
? then | early | notice | signed
== words
This Agreement is made between Norwood Dental, LLC (the "Company") and Vera Tran (the "Consultant").
The Company shall pay Consultant a monthly fee equal to Ten Thousand Dollars ($10,000.00).
The Agreement shall commence on the Effective Date and continue for six (6) months. The Effective Date is the date of the last signature.
= client: Norwood Dental | amount: $10,000 a month | until: 6 months from the first day
? start | then | early | notice | signed
== semis
Client: Norwood Dental
Compensation. $10,000 per month, payable semi-monthly in installments of $5,000. Start: January 4, 2027.
= client: Norwood Dental | amount: $10,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== option
Client: Norwood Dental
Fee: $10,000 per month. Initial term of 6 months from January 4, 2027 with an option to extend for 6 more months.
= client: Norwood Dental | amount: $10,000 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== automonth
Client: Norwood Dental
Fee: $10,000 per month. Initial term of 6 months from January 4, 2027. This agreement will automatically renew on a month-to-month basis unless cancelled with 30 days' notice.
= client: Norwood Dental | amount: $10,000 a month | start: January 4, 2027 | until: July 3, 2027 | then: Month to month | notice: 30 days
? early [No / Yes, 30 days' notice / Not sure] | signed
== services
# Statement of Work for Fractional CMO Services
I will lead marketing two days a week.
Fee: $10,000 per month from January 4, 2027.
= client: ? | amount: $10,000 a month | start: January 4, 2027
? name | until | then | early | notice | signed
== services2
# Proposal for Sales Leadership
December 18, 2026
Dear Marcus,
I will lead sales two days a week for $10,000 per month from January 4, 2027.
= client: ? | amount: $10,000 a month | start: January 4, 2027
? name | until | then | early | notice | signed
== services3
# Agreement for Consulting Services
The fee is $10,000 per month from January 4, 2027.
= client: ? | amount: $10,000 a month | start: January 4, 2027
? name | until | then | early | notice | signed
== services4
# SOW for Phase 2
The fee is $10,000 per month from January 4, 2027. Phase 2 follows Phase 1.
= client: ? | amount: $10,000 a month | start: January 4, 2027
? name | until | then | early | notice | signed
== board
# Proposal for the Board of Directors
The fee is $10,000 per month from January 4, 2027.
= client: ? | amount: $10,000 a month | start: January 4, 2027
? name | until | then | early | notice | signed
== growth
# Growth Plan for Spring 2027
The fee is $10,000 per month from January 4, 2027.
= client: ? | amount: $10,000 a month | start: January 4, 2027
? name | until | then | early | notice | signed
== dear
Dear Norwood Dental team,
Thank you for the time on Tuesday. I would lead finance there two days a week, at $8,000 a month, from January 4, 2027.
Vera Tran
= client: ? | amount: $8,000 a month | start: January 4, 2027
? name [Norwood Dental] | until | then | early | notice | signed
== parent
This Agreement is between Coppervale Health, Inc. on behalf of its subsidiary Norwood Dental ("Client") and Vera Tran ("Consultant").
Fee: $8,000 a month from January 4, 2027.
= client: ? | amount: $8,000 a month | start: January 4, 2027
? name [Coppervale Health / Norwood Dental] | until | then | early | notice | signed
== recruiter
This Agreement is between Harborline Data, LLC ("Agency") and Vera Tran ("Contractor"). The Agency has placed the Contractor with its client, Norwood Dental.
The Agency will pay the Contractor $150 per hour. The assignment runs from January 4, 2027 to June 30, 2027.
= client: Harborline Data | amount: $150 an hour | start: January 4, 2027 | until: June 30, 2027
? hours [Not sure] | then | early | notice | signed
== lateday
Client: Norwood Dental
Fee: $8,000 a month from January 4, 2027.
A late fee of 1.5% a month applies after 30 days. Reports are due by January 31, 2027 and every month after.
= client: Norwood Dental | amount: $8,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== partial
Client: Norwood Dental
Fee: $8,000 a month. The first invoice is $4,000 for the half month from January 18, 2027. The engagement ends July 31, 2027.
= client: Norwood Dental | amount: $8,000 a month | start: January 18, 2027 | until: July 31, 2027
? then | early | notice | first [$4,000 until full months start on February 1 / $4,000 / No, the same] | signed
== equity
Client: Norwood Dental
Fee: $5,000 a month in cash and $3,000 a month in stock. Start: January 4, 2027. Term: 12 months.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early | notice | signed
== deferred
Client: Norwood Dental
Fee: $8,000 a month, of which $3,000 a month is deferred until the company closes its Series A.
Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$8,000 a month / $3,000 a month] | until | then | early | notice | signed
== seasonal
Client: Norwood Dental
Fee: $8,000 a month from January to June and $4,000 a month from July to December 2027.
= client: Norwood Dental
? amount [$8,000 a month / $4,000 a month] | start | until | then | early | notice | signed
== guarantee
Client: Norwood Dental
Fee: $8,000 a month from January 4, 2027. Not happy within 30 days? I will refund your first month. No notice is needed in the first 30 days.
= client: Norwood Dental | amount: $8,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== threeend
Client: Norwood Dental
Term: This SOW starts on January 4, 2027 and ends on the earlier of June 30, 2027 or when the new CFO starts.
Fee: $8,000 a month.
= client: Norwood Dental | amount: $8,000 a month | start: January 4, 2027
? until [Month to month / June 30, 2027] | then | early | notice | signed
== budget
Client: Norwood Dental
You asked me to work within $8,000 a month. I propose $7,200 a month from January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$8,000 a month / $7,200 a month] | until | then | early | notice | signed
== compare
Client: Norwood Dental
A full time CFO costs $25,000 a month. I cost $8,000 a month. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$25,000 a month / $8,000 a month] | until | then | early | notice | signed
== noticeother
Client: Norwood Dental
Fee: $8,000 a month from January 4, 2027.
Either party must give 10 days' notice to move a meeting. Rates may change with 60 days' notice.
= client: Norwood Dental | amount: $8,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== endyear
Client: Norwood Dental
Fee: $8,000 a month. We start on February 1 and go to the end of the year.
= client: Norwood Dental | amount: $8,000 a month
? start [February 1, 2027] | until | then | early | notice | signed
== twostart
Client: Norwood Dental
Discovery starts January 4, 2027. The retainer of $8,000 a month starts February 1, 2027.
= client: Norwood Dental | amount: $8,000 a month
? start [February 1, 2027 / January 4, 2027] | until | then | early | notice | signed
== raise1
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. The fee goes up by 5% on January 1, 2028. Term: 24 months.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2029
? steps [$6,300 from January 2028 / No, the same price] | then | early | notice | signed
== raise2
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months, then renews for 12 months at a time. The fee will increase by 3% each year.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | then: Renews for 12 months
? steps [$6,180 from January 2028 / No, the same price] | early | notice | signed
== raise3
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. We may raise the fee by up to 5% a year. Term: month to month.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: Month to month
? notice | signed
== raise4
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. In May 2028 the retainer rises 4%. Term: month to month.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: Month to month
? steps [$6,240 from May 2028 / No, the same price] | notice | signed
== raise5
Client: Norwood Dental
I will help you increase revenue by 20% this year. Fee: $6,000 a month from January 4, 2027. Annual increase: 3%.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | steps [$6,180 from January 2028 / No, the same price] | then | early | notice | signed
== raise6
Client: Norwood Dental
Fee: $6,000 a month. The fee rises by 3% on each anniversary.
= client: Norwood Dental | amount: $6,000 a month
? start | until | then | early | notice | signed
== free1
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months. After the first three months you may leave whenever you want.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== free2
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. You may leave whenever you want. No lock-in.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | early: Any day | notice: None
? until | then | signed
== free3
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Month to month. No notice needed.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: Month to month | notice: None
? signed
== jan
Client: Norwood Dental
$8,000/month from Jan through June 2027
= client: Norwood Dental | amount: $8,000 a month | start: January 2027 | until: June 30, 2027
? then | early | notice | signed
== janmar
Client: Norwood Dental
Term: Mar-Nov 2027
Fee: $8,000/month
= client: Norwood Dental | amount: $8,000 a month | start: March 2027 | until: November 30, 2027
? then | early | notice | signed
== decfeb
Client: Norwood Dental
Term: Nov 2026 - Feb 2027
Fee: $8,000/month
= client: Norwood Dental | amount: $8,000 a month | start: November 2026 | until: February 28, 2027
? then | early | notice | signed
== nov2
Client: Norwood Dental
Term: November to February 2027
Fee: $8,000/month
= client: Norwood Dental | amount: $8,000 a month | start: November 2026 | until: February 28, 2027
? then | early | notice | signed
== mayname
Client: Norwood Dental
May to June 2027 is our busy season. Fee: $8,000/month from January 4, 2027.
= client: Norwood Dental | amount: $8,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== afternotice
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
Either party may terminate this Agreement after 30 days' written notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | early: With 30 days' notice | notice: 30 days
? then | signed
== afterthose
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
The first three months are set. After those, you or I can stop with two weeks' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | early: With 14 days' notice, from April 4 | notice: 14 days
? then | signed
== aftersprint
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
Once the pricing sprint is over, each side may stop with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== afternotice2
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
This SOW ends 30 days after either side gives written notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== starting
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
Starting in month four, each side may stop with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== notbefore
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
Each side may stop with 30 days' notice, but not before March 31, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Yes, once by March 31 / Not sure] | signed
== notbefore2
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
Each side may stop with 30 days' notice at any time after March 31, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== atend
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
Either side may end this at the end of the term with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== billing30
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
Either side may stop with 30 days' notice. Work done after the notice is billed by the day.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | early: With 30 days' notice | notice: 30 days
? then | signed
== onlyclient
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
Norwood Dental can leave with 30 days' notice. I will give you 60.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | early: With 30 days' notice | notice: 30 days
? then | signed
== feelater
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. If you stop before June 30, 2027, one more month is due. Either side may stop with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== firstfree
Client: Norwood Dental
Retainer: $6,000 a month from January 4, 2027. The first month is free.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month] | until | then | early | notice | signed
== halfoff
Client: Norwood Dental
Retainer: $6,000 a month from January 4, 2027, with 50% off the first month.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month] | until | then | early | notice | signed
== intro
Client: Norwood Dental
Introductory rate: $4,000 a month for the first three months, starting January 4, 2027. Standard rate after that: $6,000 a month.
= client: Norwood Dental | amount: $4,000 a month | steps: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== discounted
Client: Norwood Dental
My normal fee is $8,000 a month. For Norwood Dental it is $6,500 a month, starting January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$8,000 a month / $6,500 a month] | until | then | early | notice | signed
== normally
Client: Norwood Dental
Retainer: $6,500 a month (normally $8,000), starting January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,500 a month] | until | then | early | notice | signed
== depositthen
Client: Norwood Dental
A deposit of $3,000 is due on signing. The fee is $6,000 a month, starting January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== setupplus
Client: Norwood Dental
One-time set-up: $2,500. Then $6,000 a month, starting January 4, 2027.
= client: Norwood Dental | also: $2,500 | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== budget2
Client: Norwood Dental
You will own a marketing budget of $40,000 a month. My fee is $7,000 a month, starting January 4, 2027.
= client: Norwood Dental | amount: $7,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== arr
Client: Norwood Dental
Norwood Dental sells $120,000 a month today. The goal is $200,000 a month. The fee is $7,000 a month, starting January 4, 2027.
= client: Norwood Dental | amount: $7,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== replaces
Client: Norwood Dental
A full-time CFO costs about $25,000 a month. I cost $7,000 a month, starting January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$25,000 a month / $7,000 a month] | until | then | early | notice | signed
== perperson
Client: Norwood Dental
Coaching is $1,500 a month per manager, for four managers, starting January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? kind | amount | hours [Not sure] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== tiers3
Client: Norwood Dental
Light $4,000 a month. Standard $7,000 a month. Full $11,000 a month. Norwood Dental chose Standard, from January 4, 2027.
= client: Norwood Dental
? amount [$4,000 a month / $7,000 a month / $11,000 a month] | start | until | then | early | notice | signed
== signedplan
Client: Norwood Dental
Option A: $4,000 a month. Option B: $7,000 a month. We agreed on Option B on the call, from January 4, 2027.
= client: Norwood Dental
? amount [$4,000 a month / $7,000 a month] | start | until | then | early | notice | signed
== weeklyrate
Client: Norwood Dental
$2,000 a week from January 4, 2027 for 26 weeks.
= client: Norwood Dental | start: January 4, 2027 | until: July 4, 2027
? amount [$8,666.67 a month] | then | early | notice | signed
== monthlycap
Client: Norwood Dental
$200 an hour, capped at $8,000 a month, from January 4, 2027.
= client: Norwood Dental | amount: $200 an hour | start: January 4, 2027
? hours [Not sure] | until | then | early | notice | signed
== hourslabel
Client: Norwood Dental
Rate: $200/hour. Minimum 20 hours a month. From January 4, 2027.
= client: Norwood Dental | amount: $200 an hour | minHours: 20 hours
? hours [Not sure] | start | until | then | early | notice | signed
== overage2
Client: Norwood Dental
$6,000 a month for 30 hours, from January 4, 2027. Extra hours at $220.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== equity2
Client: Norwood Dental
$5,000 a month from January 4, 2027, plus 0.25% of the company's shares over two years.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== bonusdate
Client: Norwood Dental
$5,000 a month from January 4, 2027, plus a $10,000 bonus if the round closes by June 30, 2027.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== expensescap
Client: Norwood Dental
$5,000 a month from January 4, 2027. Travel is billed at cost, up to $1,000 a month.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== taxes
Client: Norwood Dental
$5,000 a month plus 8% sales tax, from January 4, 2027.
= client: Norwood Dental
? kind | amount | hours [Not sure] | start | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== latefee
Client: Norwood Dental
$5,000 a month from January 4, 2027. Late payments carry 1.5% a month.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== subclient
Prepared for Harborline Data
The work is for Harborline Data's customer Norwood Dental.
$5,000 a month from January 4, 2027.
= client: Harborline Data | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== viaagency
Client: Norwood Dental (billed through Harborline Data)
$5,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== parentco
This SOW is between Vera Tran and Norwood Dental, a division of Larkfield Energy.
$5,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== billto
Bill to: Larkfield Energy, attention Renee Oduya
Client: Norwood Dental
$5,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== personclient
Prepared for Dana Whitfield, CEO, Norwood Dental
$5,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== persononly
Prepared for Dana Whitfield
$5,000 a month from January 4, 2027.
= client: ? | amount: $5,000 a month | start: January 4, 2027
? name [Dana Whitfield] | until | then | early | notice | signed
== toline
To: Dana Whitfield
From: Vera Tran
Re: Fractional CFO for Norwood Dental
$5,000 a month from January 4, 2027.
= client: ? | amount: $5,000 a month | start: January 4, 2027
? name [Norwood Dental] | until | then | early | notice | signed
== references
# Proposal for Norwood Dental
I have done this for Kestrel Bio and Juniper Field.
$5,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== casestudy
# Proposal
Case study: Kestrel Bio grew 40% in six months.
Prepared for Norwood Dental
$5,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== kickoffdate
Client: Norwood Dental
Kickoff call: December 28, 2026. Work starts January 11, 2027. $5,000 a month.
= client: Norwood Dental | start: January 11, 2027
? amount [$5,000 a month] | until | then | early | notice | signed
== signingstarts
Client: Norwood Dental
Work begins the Monday after signing. $5,000 a month.
= client: Norwood Dental
? amount [$5,000 a month] | start | until | then | early | notice | signed
== withinweeks
Client: Norwood Dental
Work begins within two weeks of signing. $5,000 a month for six months.
= client: Norwood Dental | amount: $5,000 a month | until: 6 months from the first day
? start | then | early | notice | signed
== proposaldate
Client: Norwood Dental
Date: December 14, 2026
Valid until: January 31, 2027
$5,000 a month for six months.
= client: Norwood Dental | amount: $5,000 a month | until: 6 months from the first day
? start | then | early | notice | signed
== issued
Client: Norwood Dental
Issued December 14, 2026. This offer is good through January 15, 2027. $5,000 a month.
= client: Norwood Dental
? amount [$5,000 a month] | start | until | then | early | notice | signed
== firstinvoice
Client: Norwood Dental
$5,000 a month. The first invoice goes out on January 1, 2027.
= client: Norwood Dental
? amount [$5,000 a month] | start | until | then | early | notice | signed
== reviewdate
Client: Norwood Dental
$5,000 a month from January 4, 2027. We review the scope on April 1, 2027.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== goalby
Client: Norwood Dental
$5,000 a month from January 4, 2027. The goal is a new pricing page by March 31, 2027.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== phaseend
Client: Norwood Dental
$5,000 a month from January 4, 2027. Phase 1 ends February 12, 2027.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== twolengths
Client: Norwood Dental
$5,000 a month from January 4, 2027. The plan covers the first 90 days. The term is 12 months.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early | notice | signed
== roadmap
Client: Norwood Dental
$5,000 a month from January 4, 2027. A 12-month roadmap is ready by February.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== projectthen
Client: Norwood Dental
A 6-week audit for $12,000, starting January 4, 2027. If it goes well, we talk about a monthly retainer.
= client: Norwood Dental
? amount [$12,000 once] | start | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== projectoption
Client: Norwood Dental
A 6-week audit for $12,000, starting January 4, 2027. After that you may continue at $5,000 a month.
= client: Norwood Dental
? amount [$12,000 once / $5,000 a month] | start | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== extendmay
Client: Norwood Dental
$5,000 a month from January 4, 2027 for six months. It may be extended if both sides agree in writing.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: July 3, 2027 | then: Renews only if you both agree
? early | signed
== evergreen
Client: Norwood Dental
$5,000 a month from January 4, 2027 for six months. It keeps going after that unless one of us stops it.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== rollsyear
Client: Norwood Dental
$5,000 a month from January 4, 2027 to December 31, 2027. It rolls over each January unless cancelled by December 1.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: December 31, 2027
? then | early | notice | signed
== noticebydate
Client: Norwood Dental
$5,000 a month from January 4, 2027 to December 31, 2027. Tell me by November 30 if you do not want to renew.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: December 31, 2027
? then | early | notice | signed
== latepaynotice
Client: Norwood Dental
$5,000 a month from January 4, 2027. I may stop work on 10 days' notice if an invoice is late.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== pricenotice
Client: Norwood Dental
$5,000 a month from January 4, 2027. The fee may change with 60 days' notice.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== leavenotice
Client: Norwood Dental
$5,000 a month from January 4, 2027. I take two weeks off in August and give 30 days' notice of it.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== breach2
Client: Norwood Dental
$5,000 a month from January 4, 2027. Either party may terminate for material breach on 15 days' notice if it is not cured.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== breachplain
Client: Norwood Dental
$5,000 a month from January 4, 2027. Either party may terminate for convenience on 60 days' notice, or for material breach on 15 days' notice.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early [No / Yes, 60 days' notice / Yes, 15 days' notice / Not sure] | notice [60 days / 15 days / Not sure] | signed
== killfee
Client: Norwood Dental
$5,000 a month from January 4, 2027 for 12 months. If you leave early, you pay a fee of two months.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early | notice | signed
== norefund
Client: Norwood Dental
$5,000 a month from January 4, 2027 for 12 months. No early termination.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: No
? then | notice | signed
== firm2
Client: Norwood Dental
$5,000 a month from January 4, 2027 for 12 months. This is a firm 12-month commitment.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early | notice | signed
== signedby
Client: Norwood Dental
$5,000 a month from January 4, 2027.
Please sign by December 31, 2026.
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== signednames
Client: Norwood Dental
$5,000 a month from January 4, 2027.
Signed: Dana Whitfield, December 21, 2026
Signed: Vera Tran, December 22, 2026
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 | signed: December 22, 2026
? until | then | early | notice
== signedone
Client: Norwood Dental
$5,000 a month from January 4, 2027.
Signature: Vera Tran Date: December 22, 2026
Signature: ____________ Date: ____________
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== accepted
Client: Norwood Dental
$5,000 a month from January 4, 2027.
Accepted by Dana Whitfield on December 22, 2026
= client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== automonth2
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
This agreement will automatically renew on a month-to-month basis unless cancelled with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | then: Month to month | notice: 30 days
? early [No / Yes, 30 days' notice / Not sure] | signed
== canmonth
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
After six months we can move to month to month.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== maymonth
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months.
The parties may continue on a month-to-month basis after that.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== introrate
Client: Norwood Dental
Intro rate: $4,000 a month for the first two months, from January 4, 2027. Then $6,000 a month.
= client: Norwood Dental | amount: $4,000 a month | steps: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== setupthen
Client: Norwood Dental
Set-up fee: $2,500, one time.
Monthly fee: $6,000, starting January 4, 2027.
= client: Norwood Dental | also: $2,500 | amount: $6,000 a month
? start [January 4, 2027] | until | then | early | notice | signed
== onetime
Client: Norwood Dental
One-time set-up: $2,500
Monthly retainer: $6,000
Start date: January 4, 2027
= client: Norwood Dental | also: $2,500 | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== setupin
Client: Norwood Dental
One-time set-up: $2,500. Then $6,000 a month, starting January 4, 2027.
= client: Norwood Dental | also: $2,500 | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== aftermonth3
Client: Norwood Dental
From month four the fee is $6,000 a month. Work starts January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month] | until | then | early | notice | signed
== prepaid
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. 5% off if you pay the year up front.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== waived
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. I will waive the fee for the first two weeks.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month] | until | then | early | notice | signed
== credit
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. The $2,000 audit fee is credited to the first month.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month] | until | then | early | notice | signed
== myfirst
Client: Norwood Dental
Fee: $6,000 a month. My first day is Monday, January 11, 2027. My last day is Friday, July 9, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 11, 2027 | until: July 9, 2027
? then | early | notice | signed
== yourfirst
Client: Norwood Dental
Fee: $6,000 a month. The first day of work is January 11, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 11, 2027
? until | then | early | notice | signed
== anyafter
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either party may terminate at any time after the initial term with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== anycause
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either party may terminate at any time with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== roleifs
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Norwood Dental may end this early with 30 days' notice if a full-time CFO is hired.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early [No / Yes, 30 days' notice / Not sure] | notice [30 days / Not sure] | signed
== wants
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
If either of us wants to stop, 30 days' notice in writing is all it takes.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== quarterend2
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either side may stop at the end of a quarter, on 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== within30
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
You may cancel within the first 30 days with 7 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early [No / Yes, 7 days' notice / Not sure] | notice [7 days / Not sure] | signed
== priorto
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either party may terminate by giving written notice at least 30 days prior to the intended end date.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== before30
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
To end this early, write to me at least 30 days before you want to stop.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early | notice | signed
== paydone
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either party may terminate this SOW upon thirty (30) days' written notice, and the Client will pay for work done up to the last day.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== writing
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either party may terminate this SOW for any reason by giving the other party 30 days' prior written notice by email.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== effectiveon
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Termination: either party, on 30 days' written notice to the other. Termination is effective at the end of the notice period.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== setmonths
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Ending it: set for the first four months, then either of us can stop with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice, from May 4 | notice: 30 days
? then | signed
== clientonly
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
The Client may terminate on 14 days' notice. The Consultant may terminate on 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 14 days' notice | notice: 14 days
? then | signed
== bothlater
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Neither side can end this in the first 90 days. Later, 30 days' notice is enough.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== norenew
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027 to June 30, 2027.
This SOW does not renew by itself.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: June 30, 2027 | then: Ends
? early | signed
== talkrenew
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027 to June 30, 2027.
In May we will talk about renewing.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: June 30, 2027
? then | early | notice | signed
== trialmonth
Client: Norwood Dental
A paid trial month at $4,000, starting January 4, 2027. If we both like it, $6,000 a month from February.
= client: Norwood Dental
? amount [$6,000 a month] | start [January 4, 2027] | until | then | early | notice | signed
== pilot3
Client: Norwood Dental
Pilot: three months at $4,000 a month, from January 4, 2027. After the pilot: $6,000 a month.
= client: Norwood Dental | start: January 4, 2027
? amount [$4,000 a month / $6,000 a month] | until | then | early | notice | signed
== weekfree
Client: Norwood Dental
Fee: $6,000 a month from January 11, 2027. The week before that is on me.
= client: Norwood Dental | amount: $6,000 a month | start: January 11, 2027
? until | then | early | notice | signed
== minany
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. There is a three-month minimum. You can cancel anytime with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | notice: 30 days
? until | then | early [No / Yes, 30 days' notice / Not sure] | signed
== minlabel
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027.
Minimum term: 3 months
Notice: 30 days
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: April 3, 2027 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== nomin
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. No minimum commitment. You can cancel anytime with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | early: With 30 days' notice | notice: 30 days
? until | signed
== minhours
Client: Norwood Dental
Rate: $200 an hour, 20 hours a month minimum, from January 4, 2027. You can cancel anytime with 30 days' notice.
= client: Norwood Dental | amount: $200 an hour | minHours: 20 hours | early: With 30 days' notice | notice: 30 days
? hours [Not sure] | start | until | then | signed
== inwhich
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either party may end this SOW with 30 days' written notice, in which case the Client pays for all work through the last day.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== seteup
Client: Norwood Dental
Onboarding | $4,000
Monthly retainer | $6,000
Start date | January 4, 2027
= client: Norwood Dental | also: $4,000 | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== auditmenu
Client: Norwood Dental
Audit: $4,000
Monthly retainer: $6,000
Start date: January 4, 2027
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== monthend
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either side may stop at the end of any month with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== month3end
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either side may stop at the end of month three with 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== quarterclose
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Each side may leave at the close of a quarter on 30 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== renewbefore
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
It renews for a further 12 months unless one side gives 60 days' notice before the end of the term.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | then: Renews for 12 months | notice: 60 days
? early | signed
== onsign
Client: Norwood Dental
Fee: $6,000 a month. Start date: on signature, expected January 11, 2027.
= client: Norwood Dental | amount: $6,000 a month
? start [January 11, 2027] | until | then | early | notice | signed
== whichlater
Client: Norwood Dental
Fee: $6,000 a month.
Start date: January 11, 2027 or when the NDA is signed, whichever is later
= client: Norwood Dental | amount: $6,000 a month
? start [January 11, 2027] | until | then | early | notice | signed
== ifsigned
Client: Norwood Dental
Fee: $6,000 a month. We start on January 11, 2027 if this is signed by January 4.
= client: Norwood Dental | amount: $6,000 a month
? start [January 11, 2027] | until | then | early | notice | signed
== newstart
Client: Norwood Dental
Fee: $6,000 a month. The original start date was November 2, 2026. The new start date is January 11, 2027.
= client: Norwood Dental | amount: $6,000 a month
? start [January 11, 2027] | until | then | early | notice | signed
== q1
Client: Norwood Dental
Fee: $6,000 a month. Start: Q1 2027. Term: 6 months.
= client: Norwood Dental | amount: $6,000 a month | until: 6 months from the first day
? start | then | early | notice | signed
== noyear2
Client: Norwood Dental
Date: December 14, 2026
Fee: $6,000 a month.
Start: Monday, January 11
End: Friday, June 25
= client: Norwood Dental | amount: $6,000 a month | start: January 11, 2027 | until: June 25, 2027
? then | early | notice | signed
== tbd2
Client: Norwood Dental
Fee: $6,000 a month.
Start date: TBD
Term: 6 months
= client: Norwood Dental | amount: $6,000 a month | until: 6 months from the first day
? start | then | early | notice | signed
== orhired
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027.
End date: June 30, 2027 or when the new CFO starts, whichever is first
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until [Month to month / June 30, 2027] | then | early | notice | signed
== orhired2
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. The term is six months, or until a CFO is hired.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== extendable
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027.
Term: 6 months, can be extended by 3 months
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== sixtonine
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027.
Term: six to nine months
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== six12
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027.
Term: 6-12 months
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== quarters2
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027.
Term: 2 quarters
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== throughjune
Client: Norwood Dental
Fee: $6,000 a month.
Duration: January through June 2027
= client: Norwood Dental | amount: $6,000 a month | start: January 2027 | until: June 30, 2027
? then | early | notice | signed
== seriesb
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. The term runs until the Series B closes.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== planmonth
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. This SOW covers a 12-month plan. The term is month to month.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: Month to month
? notice | signed
== hoursweek
Client: Norwood Dental
Rate: $200 an hour for about 10 hours a week, from January 4, 2027.
= client: Norwood Dental | amount: $200 an hour for about 10 hours a week | start: January 4, 2027
? until | then | early | notice | signed
== hoursrange
Client: Norwood Dental
Rate: $200 an hour, 10 to 15 hours a week, from January 4, 2027.
= client: Norwood Dental | amount: $200 an hour | start: January 4, 2027
? hours [10 hours a week / Not sure] | until | then | early | notice | signed
== hoursupto
Client: Norwood Dental
Rate: $200 an hour for up to 40 hours a month, from January 4, 2027.
= client: Norwood Dental | amount: $200 an hour for up to 40 hours a month | start: January 4, 2027
? until | then | early | notice | signed
== minweek
Client: Norwood Dental
Rate: $200 an hour with a minimum of 10 hours a week, from January 4, 2027.
= client: Norwood Dental | amount: $200 an hour | start: January 4, 2027
? hours [Not sure] | minHours [None] | until | then | early | notice | signed
== docusign
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027.
DocuSign completed: December 21, 2026
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== slashs
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027.
By: /s/ Dana Whitfield Date: 12/21/2026
By: /s/ Vera Tran Date: 12/22/2026
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | signed: December 22, 2026
? until | then | early | notice
== dated
Client: Norwood Dental
Dated December 21, 2026
Fee: $6,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== onemore
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months. It renews automatically for one more six-month term.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | then: Renews for 6 months
? early | notice | signed
== needsnew
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months. At the end of the term this SOW ends. Any extension needs a new SOW.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | then: Renews only if you both agree
? early | signed
== renegotiate
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 6 months. After six months we can renegotiate.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== yearmonthly
Client: Norwood Dental
Fee: $72,000 for twelve months, billed monthly at $6,000. Start: January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early | notice | signed
== yearpaidmonthly
Client: Norwood Dental
Fee: $72,000 a year, paid monthly. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month / $72,000 a year] | until | then | early | notice | signed
== range
Client: Norwood Dental
Fee: $6,000 to $8,000 a month, depending on scope. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month / $8,000 a month] | until | then | early | notice | signed
== sixk
Client: Norwood Dental
Fee: $6K/month. Start: January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== twoworks
Client: Norwood Dental
Fees: $6,000 a month for the CFO work and $2,000 a month for the bookkeeping. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month / $2,000 a month] | until | then | early | notice | signed
== plussoft
Client: Norwood Dental
Fee: $6,000 a month plus $500 a month for software. Start: January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== twicemonth
Client: Norwood Dental
Fee: $3,000 twice a month. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month] | until | then | early | notice | signed
== biweekly3
Client: Norwood Dental
Fee: $3,000 every two weeks. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,500 a month] | until | then | early | notice | signed
== daysmonth
Client: Norwood Dental
Day rate: $1,500, four days a month. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month] | until | then | early | notice | signed
== feepaid
Client: Norwood Dental
Fee: $6,000. Paid monthly. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month / $6,000 once] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== feeterm
Client: Norwood Dental
Fee: $6,000. Term: 6 months. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027 | until: July 3, 2027
? amount [$6,000 a month / $6,000 once] | then | early | notice | payments [At the start / Half and half / At the end] | signed
== retainerterm
Client: Norwood Dental
Retainer: $6,000. Term: 6 months. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027 | until: July 3, 2027
? amount [$6,000 a month / $6,000 once] | then | early | notice | payments [At the start / Half and half / At the end] | signed
== feeperseat
Client: Norwood Dental
Fee: $600 per seat per month, for ten seats. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? kind | amount | hours [Not sure] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== lastinvoice
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. The last invoice is sent on June 30, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== threeparties
This SOW is between Vera Tran, Norwood Dental and Kestrel Bio.
Fee: $6,000 a month from January 4, 2027.
= client: ? | amount: $6,000 a month | start: January 4, 2027
? name [Norwood Dental / Kestrel Bio] | until | then | early | notice | signed
== joint
Clients: Norwood Dental and Kestrel Bio
Fee: $6,000 a month from January 4, 2027.
= client: ? | amount: $6,000 a month | start: January 4, 2027
? name [Norwood Dental and Kestrel Bio] | until | then | early | notice | signed
== formerly
Client: Norwood Dental (formerly Larkfield Energy)
Fee: $6,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== assigned
Client: Norwood Dental
This SOW replaces the SOW between Vera Tran and Larkfield Energy dated June 1, 2026.
Fee: $6,000 a month from January 4, 2027.
= client: ? | amount: $6,000 a month | start: January 4, 2027
? name [Norwood Dental / Larkfield Energy] | until | then | early | notice | signed
== projectname
Project: Kestrel Bio launch
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== hundreds
Client: Norwood Dental
Fee: $6000/mo from Jan 4 2027
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== nodollar
Client: Norwood Dental
Fee: 6,000 a month from January 4, 2027
= client: Norwood Dental | start: January 4, 2027
? kind | amount | hours [Not sure] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== usd2
Client: Norwood Dental
Fee: USD 6,000 per month, from January 4, 2027
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== canadian
Client: Norwood Dental
Fee: CAD $6,000 per month, from January 4, 2027
= client: Norwood Dental | start: January 4, 2027
? amount | until | then | early | notice | signed
== perdeliver
Client: Norwood Dental
Fee: $2,500 per board pack, one pack a month. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? kind | amount | hours [Not sure] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== success
Client: Norwood Dental
Fee: $6,000 a month, plus 2% of the money raised. Start: January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== minretainer
Client: Norwood Dental
A minimum retainer of $6,000 a month applies. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month] | until | then | early | notice | signed
== hoursbank
Client: Norwood Dental
A block of 40 hours for $8,000. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$8,000 a month / $8,000 once] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== equalpay
Client: Norwood Dental
$36,000 in six equal monthly payments. Start: January 4, 2027. End: June 30, 2027.
= client: Norwood Dental | start: January 4, 2027 | until: June 30, 2027
? kind | amount | hours [Not sure] | then | early | notice | payments [At the start / Half and half / At the end] | signed
== exhibit
STATEMENT OF WORK NO. 3
Under the Consulting Agreement dated March 2, 2026 between Tran Advisory and Norwood Dental, Inc.
Services: fractional CFO.
Fees: $6,000 per month.
Term: January 4, 2027 through June 30, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: June 30, 2027
? then | early | notice | signed
== msafee
Client: Norwood Dental
This SOW is under the MSA dated March 2, 2026.
Fee under this SOW: $6,000 a month from January 4, 2027. Fee under SOW 2: $4,000 a month.
= client: Norwood Dental | start: January 4, 2027
? amount [$6,000 a month / $4,000 a month] | until | then | early | notice | signed
== oldsow
Client: Norwood Dental
SOW 1 ended on December 18, 2026. SOW 2 starts January 4, 2027. Fee: $6,000 a month.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== amount3
Client: Norwood Dental
Deposit: $2,000
Monthly fee: $6,000
Late fee: $150
Start: January 4, 2027
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== table1
Client: Norwood Dental
| Item | Detail
| Fee | $6,000 per month
| Term | 6 months
| Start | January 4, 2027
| Notice | 30 days
| Renewal | Automatic, for 6 months
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027 | then: Renews for 6 months | notice: 30 days
? early [No / Yes, 30 days' notice / Not sure] | signed
== table2
Client: Norwood Dental
| Service | Price
| Fractional CFO, two days a week | $6,000 / month
| Board pack (optional) | $1,200 / quarter
Start date: January 4, 2027
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== table3
Client: Norwood Dental
| | Year 1 | Year 2
| Monthly fee | $6,000 | $6,600
| Start | January 4, 2027 | January 4, 2028
= client: Norwood Dental
? amount [$6,000 a month / $6,600 a month] | start [January 4, 2027 / January 4, 2028] | until | then | early | notice | signed
== table4
Client: Norwood Dental
| Month | Fee
| January 2027 | $4,000
| February 2027 | $6,000
| March 2027 | $6,000
= client: Norwood Dental
? amount [$16,000 once] | start | until | payments [On 3 set dates / At the start / Half and half / At the end] | signed
== table5
Client: Norwood Dental
| Month | Fee
| January 2027 | $6,000
| February 2027 | $6,000
| March 2027 | $6,000
| Total | $18,000
= client: Norwood Dental
? amount [$18,000 once] | start | until | then | early | notice | payments [On 3 set dates / At the start / Half and half / At the end] | signed
== table6
Client: Norwood Dental
| Phase | When | Fee
| Diagnose | January 2027 | $8,000
| Fix | February to June 2027 | $6,000 a month
= client: Norwood Dental | also: $8,000 | amount: $6,000 a month | start: February 2027 | until: June 30, 2027
? then | early | notice | signed
== table7
Client: Norwood Dental
| Plan | Lite | Core | Full
| Per month | $4,000 | $6,000 | $9,000
We agreed on Core. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$4,000 a month / $6,000 a month / $9,000 a month] | until | then | early | notice | signed
== twodates
Client: Norwood Dental
Effective date: December 21, 2026
Start date: January 4, 2027
Fee: $6,000 a month
Term: 6 months
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until [Month to month / June 20, 2027 / July 3, 2027] | then | early | notice | signed
== effonly
This Statement of Work is effective as of January 4, 2027 (the "Effective Date") between Norwood Dental, Inc. ("Client") and Vera Tran ("Consultant").
The term begins on the Effective Date and continues for six (6) months.
Client will pay Consultant $6,000 per month.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027
? then | early | notice | signed
== defterm
Client: Norwood Dental
Fee: $6,000 a month.
The "Term" is the period from January 4, 2027 until December 31, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: December 31, 2027
? then | early | notice | signed
== initial
Client: Norwood Dental
Fee: $6,000 a month.
Initial Term: January 4, 2027 to June 30, 2027. Renewal Term: July 1, 2027 to December 31, 2027.
= client: Norwood Dental | amount: $6,000 a month
? start [January 4, 2027 / July 1, 2027] | until [Month to month / June 30, 2027 / December 31, 2027] | then | early | notice | signed
== pastdates
Client: Norwood Dental
Fee: $6,000 a month. Term: March 2, 2026 to August 31, 2026.
= client: Norwood Dental | amount: $6,000 a month | start: March 2, 2026 | until: August 31, 2026
? then [Yes / No] | notice | signed
== nonrenew
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months, renewing yearly unless either party gives 60 days' written notice of non-renewal.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | then: Renews for 12 months | notice: 60 days
? early | signed
== convenience
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Client may terminate for convenience on 45 days' prior written notice. Consultant may terminate only for non-payment.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 45 days' notice | notice: 45 days
? then | signed
== cause
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
This SOW may be terminated only for cause.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early | notice | signed
== noterm
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Neither party may terminate this SOW before the end of the term.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: No
? then | notice | signed
== feeonexit
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
You can leave early by paying the next month's fee.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early | notice | signed
== notice1m
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Notice: one month from either side.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== notice1cal
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either side may end this with one calendar month's notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== noticerange
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either side may end this with 30 to 60 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early [No / Yes, 60 days' notice / Not sure] | notice [60 days / Not sure] | signed
== noticefirm
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027. Term: 12 months.
Either side may end this with thirty (60) days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027 | until: January 3, 2028
? then | early [No / Yes, 30 days' notice / Not sure] | notice [30 days / Not sure] | signed
== payterms
Client: Norwood Dental
Fee: $6,000 a month from January 4, 2027, due within 15 days of the invoice. Unpaid invoices may stop the work on 10 days' notice.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== hourscap
Client: Norwood Dental
Fee: $6,000 a month for up to 25 hours, from January 4, 2027. Hours over 25 are $240 each.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== hourlyplus
Client: Norwood Dental
$240 an hour, billed monthly. We expect 25 hours a month. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$240 an hour] | until | then | early | notice | signed
== hourlyexpect
Client: Norwood Dental
Rate: $240 an hour. Expected hours: 25 a month. Start: January 4, 2027.
= client: Norwood Dental | amount: $240 an hour | start: January 4, 2027
? hours [Not sure] | until | then | early | notice | signed
== hourlymin
Client: Norwood Dental
Rate: $240 an hour, with at least 15 hours billed each month. Start: January 4, 2027.
= client: Norwood Dental | amount: $240 an hour | start: January 4, 2027
? hours [Not sure] | minHours [None] | until | then | early | notice | signed
== dayweek
Client: Norwood Dental
$1,400 a day, two days a week. Start: January 4, 2027. End: June 30, 2027.
= client: Norwood Dental | start: January 4, 2027 | until: June 30, 2027
? amount [$12,133.33 a month] | then | early | notice | signed
== projectdates
Client: Norwood Dental
Project fee: $24,000. Work runs January 4 to March 26, 2027.
= client: Norwood Dental | amount: $24,000 once | start: January 4, 2027 | until: March 26, 2027
? payments [At the start / Half and half / At the end] | signed
== projecthalf
Client: Norwood Dental
Fixed price: $24,000. 50% on signing, 50% on delivery. Delivery: March 26, 2027.
= client: Norwood Dental | amount: $24,000 once | payments: Half and half
? start | until | signed
== projectnotice
Client: Norwood Dental
Fixed price: $24,000 for the project, which starts January 4, 2027 and is done by March 26, 2027. Either side may stop with 10 days' notice.
= client: Norwood Dental | amount: $24,000 once
? start [January 4, 2027] | until | payments [At the start / Half and half / At the end] | signed
== projectretainer
Client: Norwood Dental
Phase 1: pricing audit, $12,000 fixed, January 4 to January 29, 2027. Phase 2: retainer, $6,000 a month, February 1 to July 31, 2027.
= client: Norwood Dental | also: $12,000 | amount: $6,000 a month | start: February 1, 2027 | until: July 31, 2027
? then | early | notice | signed
== quarterly
Client: Norwood Dental
Fee: $18,000 a quarter, paid at the start of each quarter, from January 1, 2027.
= client: Norwood Dental | amount: $18,000 a quarter | start: January 1, 2027
? until | then | early | notice | signed
== annualup
Client: Norwood Dental
Fee: $72,000 a year, paid up front on January 4, 2027.
= client: Norwood Dental
? amount [$6,000 a month / $72,000 a year] | start | until | then | early | notice | signed
== weekfee
Client: Norwood Dental
$1,500 a week for 12 weeks, from January 4, 2027.
= client: Norwood Dental | start: January 4, 2027 | until: March 28, 2027
? amount [$6,500 a month] | then | early | notice | signed
== sowtitle
# Norwood Dental: fractional CFO
Vera Tran, December 14, 2026
$6,000 a month, starting January 4, 2027, for six months.
= client: ? | amount: $6,000 a month | start: January 4, 2027 | until: July 3, 2027
? name [Norwood Dental] | then | early | notice | signed
== mailbody
Hi Dana,
Great to talk today. Here is what we said: I start on January 4, 2027, two days a week, for $6,000 a month. Either of us can stop with 30 days' notice.
Vera
= client: ? | start: January 4, 2027 | early: With 30 days' notice | notice: 30 days
? name | amount [$6,000 a month] | until | then | signed
== mailsig
Hi Dana,
$6,000 a month from January 4, 2027.
Best,
Vera Tran
Tran Advisory
vera@tranadvisory.example
Dana Whitfield, CEO, Norwood Dental, dana@norwooddental.example
= client: ? | amount: $6,000 a month | start: January 4, 2027
? name [Norwood Dental] | until | then | early | notice | signed
== quotes
Client: Norwood Dental
"Vera saved us $40,000 a month." Marcus Bell, Larkfield Energy
Fee: $6,000 a month from January 4, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 4, 2027
? until | then | early | notice | signed
== options2
Client: Norwood Dental
Choose one: 3 months at $7,000 a month, or 12 months at $6,000 a month. Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$7,000 a month / $6,000 a month] | until | then | early | notice | signed
== optionsrec
Client: Norwood Dental
Core: $6,000 a month. Plus: $9,000 a month (recommended). Start: January 4, 2027.
= client: Norwood Dental | start: January 4, 2027
? amount [$9,000 a month / $6,000 a month] | until | then | early | notice | signed
== letter1
December 3, 2026
Dana Whitfield
Chief Executive Officer
Norwood Dental
410 Harbor Street, Suite 300
Dear Dana,
Thank you for asking me to help with revenue operations. This letter says what we agreed.
I will be with your team two days each week beginning Monday, January 11, 2027, and we plan to work together through July 9, 2027. My fee is $7,800 each month, invoiced on the 1st and due in fifteen days. Travel is extra, at cost, and I ask before I book.
If things change, either of us may end this arrangement by writing to the other thirty days ahead.
If this is right, please sign below and send me a copy.
Sincerely,
Vera Tran
Agreed: Dana Whitfield ____________ Date ____________
= client: Norwood Dental | amount: $7,800 a month | start: January 11, 2027 | until: July 9, 2027 | early: With 30 days' notice | notice: 30 days
? then | signed
== msa2
STATEMENT OF WORK #2
This Statement of Work is entered into by Kestrel Bio, Inc. ("Company") and Tran Advisory LLC ("Contractor") under their Master Services Agreement dated June 1, 2026 ("MSA").
1. Services. Contractor will act as interim Chief Financial Officer.
2. Period of performance. January 18, 2027 through January 17, 2028, unless ended sooner under the MSA.
3. Compensation. Company will pay Contractor a flat monthly fee of $14,500 for up to 60 hours of Services in a month. Hours beyond 60 are billed at $275.
4. Invoicing. Contractor invoices on the last business day of each month. Company pays net 45.
5. Termination. The termination provisions of the MSA apply, except that Company may terminate this SOW on sixty (60) days' written notice.
= client: Kestrel Bio | amount: $14,500 a month | start: January 18, 2027 | until: January 17, 2028
? then | early [No / Yes, 60 days' notice / Not sure] | notice [60 days / Not sure] | signed
== slides1
# Fractional CMO for Coppervale Health
Vera Tran, January 2027
# What I heard
Pipeline is down 30% since June. Paid search costs $45,000 a month with no clear return.
# What we will do
Days 1 to 30: audit. Days 31 to 60: new plan. Days 61 to 90: first campaigns.
# Investment
$9,250 / month
Two days a week. Month to month after the first 90 days.
# Next steps
Sign by January 15. Kickoff on January 25, 2027.
= client: ? | amount: $9,250 a month
? name [Coppervale Health] | start [January 25, 2027] | until | early | notice | signed
== sheet1
| Client | Dunmere Freight Ltd
| Consultant | Vera Tran
| Role | Fractional COO
| Commencement | 1 February 2027
| Duration | 9 months
| Fee | $10,000 per calendar month
| Payment | 14 days from invoice
| Notice period | 1 month
| Working pattern | 2 days per week
= client: Dunmere Freight | amount: $10,000 a month | start: February 1, 2027 | until: October 31, 2027 | early: With 30 days' notice | notice: 30 days
? then | signed
== thread1
From: Vera Tran
To: Renee Oduya
Subject: Re: SOW for the first half
Renee, as discussed we can do $8,000 a month instead of $9,500. We start February 1, 2027 and run for six months. Either of us can call it off with a month's notice.
Larkfield Energy pays by bank transfer, 15 days after each invoice.
= client: ? | start: February 1, 2027 | until: July 31, 2027 | early: With 30 days' notice | notice: 30 days
? name [Larkfield Energy] | amount [$8,000 a month] | then | signed
== extend1
Dear Marcus,
This letter extends our agreement of January 5, 2026. The current term ends on January 4, 2027. The new term runs from January 5, 2027 to January 4, 2028. The monthly fee goes from $6,500 to $7,150 as of January 5, 2027. Everything else stays the same, including the 30 days' notice.
Vera Tran
For Larkfield Energy: Marcus Bell
= client: Larkfield Energy | amount: $7,150 a month | start: January 5, 2027 | until: January 4, 2028
? then | early | notice | signed
== parts1
Project: CRM clean-up for Larkfield Energy
Price: $36,000, paid in three parts: $12,000 when we start, $12,000 at the halfway review, $12,000 when we finish.
Dates: February 8 to April 30, 2027
= client: ? | amount: $36,000 once | start: February 8, 2027 | until: April 30, 2027
? name [Larkfield Energy] | payments [On 3 set dates / At the start / Half and half / At the end] | signed
== advisory1
Advisory agreement with Millbrook AI, Inc.
Cash: $2,500 per month.
Equity: 0.25%, vesting monthly over 24 months.
Term: 24 months from February 1, 2027. Either side can end this with 14 days' notice.
= client: ? | start: February 1, 2027 | until: January 31, 2029 | early: With 14 days' notice | notice: 14 days
? name [Millbrook AI] | amount [$2,500 a month] | then | signed
== hourly1
Juniper Field will pay $225 per hour for time worked, up to 40 hours a month unless both sides agree to more in writing. Work begins February 1, 2027 and goes on until either party gives 14 days' notice.
= client: ? | amount: $225 an hour for up to 40 hours a month | start: February 1, 2027 | until: Month to month | notice: 14 days
? name [Juniper Field] | signed
== advance1
Client: Harborline Data
The fee is $27,000 per quarter in advance, which is $9,000 a month. Year one runs from January 1 to December 31, 2027.
= client: Harborline Data | amount: $27,000 a quarter
? start [January 1, 2027] | until | then | early | notice | signed
== weekhours
Client: Birchwell Software
Ten hours a week at $200 an hour, starting February 1, 2027 and ending July 30, 2027. Invoiced every two weeks.
= client: Birchwell Software | amount: $200 an hour for about 10 hours a week | start: February 1, 2027 | until: July 30, 2027
? then | early | notice | signed
== ramp1
Client: Alderbrook Labs
Month one is a ramp-up at half days: $4,000. From month two the fee is $8,000 a month. Start: February 1, 2027. The first commitment is six months.
= client: Alderbrook Labs | start: February 1, 2027 | until: July 31, 2027
? amount [$8,000 a month] | then | early | notice | signed
== change1
Change order 1 to the SOW between Vera Tran and Pinecrest Labs.
Added work: weekly board reporting, $1,500 a month, from March 1, 2027. The original fee of $8,000 a month and all other terms do not change.
= client: Pinecrest Labs
? amount [$1,500 a month / $8,000 a month] | start [March 1, 2027] | until | then | early | notice | signed
== kickoff
Client: Alderbrook Labs
We kick off the week of February 8, 2027. The monthly retainer is $6,200, payable on receipt. This is a month-to-month agreement with 15 days' notice.
= client: Alderbrook Labs | amount: $6,200 a month | until: Month to month | notice: 15 days
? start [February 8, 2027] | signed
== minterm2
Client: Alderbrook Labs
Retainer: $6,200/month. Minimum term of three months from February 1, 2027, rolling monthly after that. Notice: 30 days.
= client: Alderbrook Labs | amount: $6,200 a month | start: February 1, 2027 | until: April 30, 2027 | then: Month to month
? early | notice | signed
== twooptionsign
Client: Alderbrook Labs
[ ] Option A: $6,000 a month, one day a week
[x] Option B: $9,000 a month, two days a week
Start: February 1, 2027
= client: Alderbrook Labs | start: February 1, 2027
? amount [$9,000 a month] | until | then | early | notice | signed
== discounted2
Client: Alderbrook Labs
My standard rate is $10,000 a month. For Alderbrook I am offering $8,500 a month. Start: February 1, 2027.
= client: Alderbrook Labs | amount: $8,500 a month | start: February 1, 2027
? until | then | early | notice | signed
== commission
Client: Alderbrook Labs
$4,000 a month plus 5% of new annual contract value closed in the term. Start: February 1, 2027. Term: 6 months.
= client: Alderbrook Labs | amount: $4,000 a month | start: February 1, 2027 | until: July 31, 2027
? then | early | notice | signed
== bonus
Client: Alderbrook Labs
$7,000 a month. A $10,000 bonus is paid if new sales pass $1,000,000 by June 30, 2027. Start: February 1, 2027.
= client: Alderbrook Labs | amount: $7,000 a month | start: February 1, 2027
? until | then | early | notice | signed
== expenses
Client: Alderbrook Labs
Retainer $7,000 a month. Expenses up to $500 a month without approval. Software budget $1,200 a month, paid by the client. Start: February 1, 2027.
= client: Alderbrook Labs | amount: $7,000 a month | start: February 1, 2027
? until | then | early | notice | signed
== teamrates
Client: Alderbrook Labs
| Person | Role | Rate
| Vera Tran | Lead | $250 an hour
| Marcus Bell | Analyst | $140 an hour
Start: February 1, 2027
= client: Alderbrook Labs | start: February 1, 2027
? amount [$250 an hour / $140 an hour] | hours [Not sure] | until | then | early | notice | signed
== estimate
Client: Alderbrook Labs
Estimated hours: 120. Rate: $210 an hour. Estimated total: $25,200. Start: February 1, 2027. Target finish: April 30, 2027.
= client: Alderbrook Labs | amount: $210 an hour | start: February 1, 2027
? hours [120 hours in all / Not sure] | until | then | early | notice | signed
== tobegin
Client: Alderbrook Labs
Work begins once this is signed and the deposit of $3,000 is paid. The fee is $6,000 a month.
= client: Alderbrook Labs | amount: $6,000 a month
? start | until | then | early | notice | signed
== signoff
Client: Alderbrook Labs
Fee: $6,000 a month. Start: February 1, 2027.
Signed for Alderbrook Labs by Renee Oduya on January 14, 2027
Signed by Vera Tran on January 12, 2027
= client: Alderbrook Labs | amount: $6,000 a month | start: February 1, 2027
? until | then | early | notice | signed
== prose1
# Working together: Vera Tran and Pinecrest Labs
Pinecrest Labs is hiring me to run finance part time while it looks for a full-time CFO.
I will put in about eight days a month. For that you pay me $11,500 a month. I send the invoice on the 25th and you pay within ten days.
We start on February 1, 2027. This is meant to last until the new CFO is in the chair, which we think is August 2027.
You can end it with three weeks' notice, and so can I.
= client: ? | amount: $11,500 a month | start: February 1, 2027 | early: With 21 days' notice | notice: 21 days
? name [Pinecrest Labs] | until | then | signed
== prose2
Proposal for Larkfield Energy
The work takes 14 weeks and costs $42,000, one third up front and the rest in two payments. I can begin on February 8, 2027.
If you like how it goes, we can talk about a monthly retainer of $6,000 afterwards.
= client: Larkfield Energy | start: February 8, 2027
? amount [$42,000 once / $6,000 a month] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== prose3
Alderbrook Labs, meet your part-time head of sales.
What it costs: $8,400 a month. What it covers: two days a week with the team and one board call a month. When: from February 15, 2027. For how long: six months, and then we decide together.
= client: ? | amount: $8,400 a month | start: February 15, 2027 | until: August 14, 2027
? name [Alderbrook Labs] | then | early | notice | signed
== legal2
CONSULTING AGREEMENT
THIS AGREEMENT is made as of January 20, 2027, by and between HARBORLINE DATA, INC., a Delaware corporation (the "Company"), and VERA TRAN, an individual (the "Consultant").
1. Term. The term of this Agreement shall commence on February 1, 2027 and shall continue for a period of one (1) year unless earlier terminated as provided herein.
2. Fees. The Company shall pay the Consultant a monthly fee of Nine Thousand Dollars ($9,000), payable in arrears.
3. Termination. Either party may terminate this Agreement at any time upon forty-five (45) days' prior written notice to the other party.
4. Renewal. This Agreement shall automatically renew for successive one (1) year periods unless either party gives notice of non-renewal at least sixty (60) days before the end of the then-current term.
= client: Harborline Data | amount: $9,000 a month | start: February 1, 2027 | until: January 31, 2028 | early: With 45 days' notice | then: Renews for 12 months | notice: 60 days
? signed
== form1
Client name: Coppervale Health
Client contact: Renee Oduya
Start date: 02/01/2027
End date: 07/31/2027
Rate type: Monthly
Rate: $7,250
Billing: 1st of month
Notice: 30 days
= client: Coppervale Health | amount: $7,250 a month | start: February 1, 2027 | until: July 31, 2027 | early: With 30 days' notice | notice: 30 days
? then | signed
== form2
CLIENT | Birchwell Software
ENGAGEMENT TYPE | Hourly
HOURLY RATE | $230
MINIMUM HOURS PER MONTH | 20
START DATE | February 1, 2027
END DATE | Open
= client: Birchwell Software | amount: $230 an hour | minHours: 20 hours | start: February 1, 2027 | until: Month to month
? hours [Not sure] | notice | signed
== minhours2
Client: Birchwell Software
$230 an hour with a 20-hour monthly minimum. Start: February 1, 2027. No end date.
= client: Birchwell Software | amount: $230 an hour | minHours: 20 hours | start: February 1, 2027
? hours [Not sure] | until | then | early | notice | signed
== prepaid2
Client: Birchwell Software
A block of 60 hours for $12,600, used within six months of February 1, 2027.
= client: Birchwell Software
? amount [$12,600 a month / $12,600 once] | start | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== paidnet
Client: Dunmere Freight
Fee: $5,500 per month. Payment terms: net 30. Start: February 1, 2027. Cancel any time.
= client: Dunmere Freight | amount: $5,500 a month | start: February 1, 2027 | early: Any day | notice: None
? until | then | signed
== noticetable
| Client | Dunmere Freight
| Monthly fee | $5,500
| Start | February 1, 2027
| End | January 31, 2028
| Early exit | Either side, 60 days in writing
= client: Dunmere Freight | amount: $5,500 a month | start: February 1, 2027 | until: January 31, 2028
? then | early [No / Yes, 60 days' notice / Not sure] | notice [60 days / Not sure] | signed
== renewtable
| Client | Dunmere Freight
| Monthly fee | $5,500
| Start | February 1, 2027
| End | January 31, 2028
| Renews | Yes, yearly
| Notice to stop renewal | 60 days
= client: Dunmere Freight | amount: $5,500 a month | start: February 1, 2027 | until: January 31, 2028 | then: Renews for 12 months | notice: 60 days
? early | signed
== backfill
Client: Dunmere Freight
I am covering for Dana Whitfield, who is out from February 1 to June 11, 2027. The fee is $13,000 a month.
= client: Dunmere Freight | amount: $13,000 a month
? start [February 1, 2027] | until | then | early | notice | signed
== stopearly
Client: Dunmere Freight
$13,000 a month, February 1 to June 30, 2027. If Dana comes back sooner, the last month is charged by the day.
= client: Dunmere Freight | amount: $13,000 a month | start: February 1, 2027 | until: June 30, 2027
? then | early | notice | signed
== yearprice
Client: Kestrel Bio
Annual contract: $96,000, billed monthly. Start: February 1, 2027.
= client: Kestrel Bio | start: February 1, 2027
? amount [$96,000 a year] | until | then | early | notice | signed
== yearprice2
Client: Kestrel Bio
$96,000 for the year, billed in twelve equal invoices of $8,000. February 1, 2027 to January 31, 2028.
= client: Kestrel Bio
? amount [$96,000 a year] | start [February 1, 2027] | until | then | early | notice | signed
== quarterprice
Client: Kestrel Bio
$24,000 a quarter for four quarters, starting February 1, 2027. Billed at the start of each quarter.
= client: Kestrel Bio | start: February 1, 2027 | until: January 31, 2028
? amount [$24,000 a quarter] | then | early | notice | signed
== weekprice
Client: Kestrel Bio
$2,400 a week, invoiced monthly. February 1 to May 28, 2027.
= client: Kestrel Bio
? amount [$10,400 a month] | start [February 1, 2027] | until | then | early | notice | signed
== depositlast
Client: Kestrel Bio
A deposit of $5,000 is due on signing and is taken off the last invoice. The fee is $8,000 a month from February 1, 2027.
= client: Kestrel Bio | amount: $8,000 a month | start: February 1, 2027
? until | then | early | notice | signed
== latestart
Client: Kestrel Bio
Fee: $8,000 a month. Start: February 1, 2027, or the Monday after signing if later.
= client: Kestrel Bio | amount: $8,000 a month
? start [February 1, 2027] | until | then | early | notice | signed
== termends
Client: Kestrel Bio
Fee: $8,000 a month. The engagement begins February 1, 2027 and ends when the new CFO starts.
= client: Kestrel Bio | amount: $8,000 a month | start: February 1, 2027
? until | then | early | notice | signed
== termbudget
Client: Kestrel Bio
Fee: $8,000 a month, up to a total of $48,000. Start: February 1, 2027.
= client: Kestrel Bio | amount: $8,000 a month | start: February 1, 2027
? until | then | early | notice | signed
== hourscover
Client: Kestrel Bio
Fee: $8,000 a month for the first 40 hours, then $210 for each hour after that. Start: February 1, 2027.
= client: Kestrel Bio | start: February 1, 2027
? amount [$8,000 a month / $210 an hour] | hours [Not sure] | until | then | early | notice | signed
== paidby
Kestrel Bio will be invoiced by Tran Advisory for $8,000 on the first of every month, February through July 2027.
= client: ? | amount: $8,000 a month
? name [Kestrel Bio] | start | until | then | early | notice | signed
== twoseats
Client: Kestrel Bio
Vera as CFO: $8,000 a month. Marcus as controller: $5,000 a month. Start: February 1, 2027.
= client: Kestrel Bio | start: February 1, 2027
? amount [$8,000 a month / $5,000 a month] | until | then | early | notice | signed
== combined
Client: Kestrel Bio
CFO work $8,000 and board support $1,500, for a combined $9,500 a month. Start: February 1, 2027.
= client: Kestrel Bio | start: February 1, 2027
? amount [$9,500 a month] | until | then | early | notice | signed
== long1
# Statement of Work
Between Tran Advisory and Harborline Data
December 14, 2026
## Background
Harborline Data sells reporting tools to 340 warehouses and wants to raise prices without losing accounts. Its last price change was in June 2024.
## Scope
Vera will rework the price list, train the six account managers and sit in on the twenty largest renewals.
## Out of scope
Contract drafting and changes to the billing system.
## Schedule
The work starts on February 1, 2027. The new price list goes live on April 5, 2027. The last renewal call is on June 25, 2027.
## Fees
$9,400 per month, invoiced on the first business day of the month and due on receipt. Travel to the Reno office is billed at cost.
## Ending the work
Either side may end this SOW with 30 days' written notice.
## Signatures
Harborline Data: ______________ Date: ________
Tran Advisory: ______________ Date: ________
= client: Harborline Data | amount: $9,400 a month | start: February 1, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== long2
# Fractional CTO agreement
| Client | Millbrook AI, Inc.
| Advisor | Vera Tran
| Start | March 1, 2027
| Initial term | Three months
| After the initial term | Month to month, 30 days' notice
| Fee | $12,000 per month
| Days | Tuesdays and Thursdays
| Expenses | At cost, over $250 with approval
## What Vera does
Leads the eight engineers, owns the roadmap for the next two quarters, and hires a head of platform by the end of May.
## Confidentiality
Both sides keep what they learn private for two years after this agreement ends.
= client: Millbrook AI | amount: $12,000 a month | start: March 1, 2027 | until: May 31, 2027 | then: Month to month | notice: 30 days
? early [No / Yes, 30 days' notice / Not sure] | signed
== long3
Hi Renee,
Here is what we agreed on Friday, so it is all in one place.
Job: part-time head of people for Larkfield Energy
Days: Mondays and Wednesdays
Pay: $6,800 a month, paid on the 15th
From: February 1, 2027
To: the end of July 2027
If you want me to stay longer, tell me by the end of June and we will write a new one of these.
Best,
Vera
= client: ? | amount: $6,800 a month | start: February 1, 2027 | until: July 31, 2027
? name [Larkfield Energy] | then | early | notice | signed
== long4
# Proposal
For: Juniper Field
By: Vera Tran, Tran Advisory
## The short version
Your team sends 1,200 quotes a year and wins 14% of them. I think 20% is within reach by the fall.
## Two ways to do it
| | Advice | Hands-on
| What you get | A call each week | Two days a week with your team
| Price | $3,500 a month | $8,900 a month
| Minimum | 3 months | 6 months
## Next step
Tell me which you want and we begin on February 15, 2027.
= client: ? | start: February 15, 2027
? name [Juniper Field] | amount [$3,500 a month / $8,900 a month] | until | then | early | notice | signed
== long5
# Addendum to the consulting agreement
Birchwell Software and Vera Tran signed a consulting agreement on April 6, 2026. This addendum changes two things from January 1, 2027.
The monthly fee becomes $7,500 instead of $6,000.
The agreement now runs until December 31, 2027.
All other parts of the agreement stay as they are.
= client: ? | until: December 31, 2027
? name [Birchwell Software] | amount [$7,500 a month / $6,000 a month] | start | then | early | notice | signed
== long6
# Engagement letter
Client: Dunmere Freight
Dear Marcus,
You have asked me to act as your finance lead while you look for a buyer for the yard in Tulsa.
Fee. I charge $10,500 each month plus a success fee of 1% of the sale price if the yard is sold before the end of 2027.
Time. We start on January 11, 2027. The engagement continues until the sale closes or either of us ends it with 30 days' notice.
Sincerely,
Vera Tran
= client: Dunmere Freight | amount: $10,500 a month | start: January 11, 2027 | notice: 30 days
? share [Yes / No] | until | then | early [No / Yes, 30 days' notice / Not sure] | signed
== long7
INVOICE 1042
Tran Advisory
Bill to: Norwood Dental
Services for December 2026: fractional CFO
Amount due: $6,000
Due: January 15, 2027
= refused: invoice
== long8
# Work order 7
Customer: Kestrel Bio
Under: Services agreement of May 4, 2026
Description: help with the board deck and the audit
Dates of service: January 11, 2027 to March 12, 2027
Rate: $260/hour
Estimated hours: 80
Not to exceed: $22,000
= client: Kestrel Bio | amount: $260 an hour | start: January 11, 2027 | until: March 12, 2027
? hours [80 hours in all / Not sure] | then | early | notice | signed
== long9
# Fractional CRO: offer
Pinecrest Labs would like Vera Tran to join two days a week from February 1, 2027.
Pinecrest Labs will pay $11,000 a month plus a bonus of $5,000 for each new hospital group signed.
Either of us may end this with four weeks' notice. Before May 1, 2027 neither of us will.
= client: ? | amount: $11,000 a month | start: February 1, 2027 | notice: 28 days
? name [Pinecrest Labs] | share [Yes / No] | until | then | early [No / Yes, 28 days' notice / Not sure] | signed
== long10
# Terms
- Client: Coppervale Health
- Fee: $5,900 a month, first invoice on February 1, 2027
- Length: open
- Leaving: 30 days' notice from the client, 60 days' from Vera
= client: Coppervale Health | amount: $5,900 a month | until: Month to month | notice: 30 days
? start | signed
== long11
# Retainer
Client: Coppervale Health
Your retainer buys 24 hours a month at $225 an hour, so $5,400 a month. Hours you do not use do not roll over.
The retainer starts February 1, 2027 and renews by itself each month. Tell me by the 20th to stop the next one.
= client: Coppervale Health | amount: $5,400 a month | start: February 1, 2027
? until | then | early | notice | signed
== long12
# Sprint
Client: Alderbrook Labs
Six weeks, $18,000. Half before we start and half when we are done. Starts on Monday, February 1, 2027.
If the work goes past six weeks because of us, there is no extra charge. If it is because of you, extra weeks are $3,000 each.
= client: Alderbrook Labs
? amount [$18,000 a month / $18,000 once] | start [February 1, 2027] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== real1
# Services agreement
This agreement is between Coppervale Health, LLC ("Coppervale") and Vera Tran ("Vera").
Vera will be Coppervale's fractional CMO from February 1, 2027. The first three months are fixed: neither side leaves early. After April 30, 2027 the agreement goes on by the month until one side gives 30 days' notice.
Coppervale pays Vera $9,600 a month, on the 1st. If Vera works more than 70 hours in a month, the extra hours are $150 each, agreed first by email.
= client: Coppervale Health | amount: $9,600 a month | notice: 30 days
? start [February 1, 2027] | until | then | early [No / Yes, 30 days' notice / Not sure] | signed
== real2
# Statement of work 2
Client: Larkfield Energy (Marcus Bell)
Consultant: Vera Tran
This SOW replaces SOW 1, dated July 6, 2026, which paid $5,000 a month.
Fee: $6,250 a month from January 1, 2027
Term: through December 31, 2027
Out: 45 days in writing, either side
= client: Larkfield Energy | amount: $6,250 a month | start: January 1, 2027 | until: December 31, 2027
? then | early | notice | signed
== real3
# Your quote
Prepared for: Juniper Field
Prepared by: Vera Tran
Date: December 18, 2026. Good for 30 days.
| Item | Qty | Price | Total
| Pricing workshop (one day) | 1 | $4,500 | $4,500
| Follow-up month | 2 | $3,000 | $6,000
| Total | | | $10,500
= client: ? | amount: $10,500 once
? name [Juniper Field] | start | until | payments [At the start / Half and half / At the end] | signed
== real4
Agreement for part-time finance help
Who: Alderbrook Labs and Vera Tran
What: closing the books each month, a cash forecast, and board numbers
When: the first two weeks of every month, starting January 2027
Cost: $4,750 a month, paid by the 20th
Ending it: either of us, with a month's warning
= client: ? | amount: $4,750 a month | early: With 30 days' notice | notice: 30 days
? name | start | until | then | signed
== real5
# Consulting proposal
Dana, you told me Norwood Dental has three offices, $6.2 million in revenue and a front desk that loses one call in five.
I will fix the front desk in ten weeks. The price is $27,500. You pay $9,500 when we begin, $9,000 at week five and $9,000 at the end.
I can begin the week of January 18, 2027.
= client: ? | amount: $27,500 once
? name [Norwood Dental] | start [January 18, 2027] | until | payments [At the start / Half and half / At the end] | signed
== real6
MEMORANDUM OF AGREEMENT
Kestrel Bio engages Tran Advisory for interim HR leadership.
Effective: 11 January 2027
Expires: 10 July 2027
Compensation: USD 15,000 per month (all inclusive)
Cancellation: thirty (30) calendar days, written, by either party
= client: Kestrel Bio | amount: $15,000 a month | start: January 11, 2027 | until: July 10, 2027
? then | early [No / Yes, 30 days' notice / Not sure] | notice [30 days / Not sure] | signed
== real7
# Offer
We want you to stay on after your current SOW ends on January 31, 2027. The new one would be $10,000 a month, up from $8,500, for another twelve months. Same notice, 30 days.
Renee Oduya, Larkfield Energy
= client: ?
? name [Larkfield Energy] | amount [$10,000 a month] | start | until | then | early | notice | signed
== real8
# Fractional CISO services
Customer: Harborline Data
Provider: Tran Advisory
Subscription: Standard, $4,200 per month, billed quarterly in advance ($12,600)
Service start: January 15, 2027
Initial subscription term: 12 months. Renews yearly unless either party cancels 60 days before renewal.
= client: Harborline Data | start: January 15, 2027
? kind | amount | hours [Not sure] | until | early | notice | payments [At the start / Half and half / At the end] | signed
== real9
# Agreement
1. The Client is Dunmere Freight Company.
2. The Consultant is Vera Tran.
3. The Consultant will work ten days a month as Chief Operating Officer.
4. The Client pays $1,350 for each day worked.
5. The work begins on February 1, 2027 and ends on August 31, 2027.
6. The Client can cancel with two weeks' notice.
= client: Dunmere Freight Company | start: February 1, 2027 | until: August 31, 2027 | early: With 14 days' notice | notice: 14 days
? amount [$13,500 a month] | then | signed
== real10
Pinecrest Labs / Vera Tran
Retainer for February to June 2027
February: $5,000. March to June: $7,500 a month.
Notice: 30 days, not before April.
= client: ? | start: February 2027 | until: June 30, 2027
? name [Pinecrest Labs] | amount [$7,500 a month] | then | early | notice | signed
== real11
# Fractional finance lead
Client: Birchwell Software
Monthly investment: $7,000
Commitment: 6 months, then month-to-month
Start: as soon as January 18, 2027
Cancellation: 30 days' notice after the first 6 months
= client: Birchwell Software | amount: $7,000 a month | until: 6 months from the first day | early: No | then: Month to month | notice: 30 days
? start [January 18, 2027] | signed
== real12
# Extension
Millbrook AI and Vera Tran extend their agreement by three months, from January 1, 2027 to March 31, 2027, on the same terms and at the same fee of $6,000 a month.
= client: ? | start: January 1, 2027 | until: March 31, 2027
? name [Millbrook AI] | amount [$6,000 a month] | then | early | notice | signed
== live1
# Fractional VP of Sales: working agreement
Prepared by Vera Tran for Alderbrook Labs, December 16, 2026
How we work: two days a week, one of them in your office
How long: six months from January 18, 2027
What you pay: $9,000 a month, sent on the 1st, due in 14 days
How we stop: either of us writes to the other 30 days before
What happens after: we talk in June
= client: Alderbrook Labs | amount: $9,000 a month | start: January 18, 2027 | until: July 17, 2027
? then | early | notice | signed
== live2
# Scope and fees
Dunmere Freight asked for help with three things: a new pay plan, a sales forecast that holds, and hiring two reps.
| Piece | Weeks | Fee
| Pay plan | 3 | $7,500
| Forecast | 4 | $9,000
| Hiring | 8 | $16,000
All three together: $30,000. Work begins on January 25, 2027.
= client: ? | start: January 25, 2027
? name [Dunmere Freight] | amount [$30,000 once / $7,500 once / $9,000 once] | until | payments [At the start / Half and half / At the end] | signed
== live3
Retainer agreement
Coppervale Health ("you") and Tran Advisory ("I")
1. I give you 30 hours a month of finance leadership.
2. You pay $7,200 a month in advance.
3. Unused hours carry over for one month only.
4. We begin on February 1, 2027.
5. You can stop with one full month's notice. I ask for two.
= client: ? | amount: $7,200 a month | start: February 1, 2027 | early: With 30 days' notice | notice: 30 days
? name [Coppervale Health] | until | then | signed
== live4
# SOW
**Parties**: Millbrook AI and Vera Tran
**Role**: Interim COO
**Dates**: January 11, 2027 - April 9, 2027
**Rate**: $1,800/day, 4 days/week
**Cap**: $90,000
**Notice**: 10 business days
= client: ? | early: With 14 days' notice | notice: 14 days
? name | amount [$31,200 a month] | start [January 11, 2027] | until | then | signed
== live5
Vera,
Confirming the renewal. Same scope, same day, new price: $7,800 a month starting March 1, 2027, up from $7,200. We will sign for a year this time. Usual 60 days if either of us wants out.
Dana Whitfield
Norwood Dental
= client: ? | amount: $7,200 a month | steps: $7,800 a month
? name [Norwood Dental] | start | until | then | early | notice | signed
== live6
# Interim CFO assignment
Client: Pinecrest Labs
Assignment starts on January 18, 2027 and will last between four and six months, depending on the search.
Monthly fee $16,000. In a month that is not worked in full, the fee is shared out by the day.
Either party can end the assignment by giving 15 days' notice in writing.
= client: Pinecrest Labs | amount: $16,000 a month | start: January 18, 2027
? until | then | early | notice | signed
== live7
# Pricing project for Larkfield Energy
Fixed fee: $38,000
Invoices: 40% on February 1, 2027, 30% on March 15, 2027, 30% on delivery
Delivery: April 30, 2027
Support after delivery: $2,000 a month for three months, if you want it
= client: ?
? name [Larkfield Energy] | amount [$38,000 once / $2,000 a month] | start | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== live8
# Agreement of services
Harborline Data, Inc. (Customer)
Vera Tran (Supplier)
Period: 1 February 2027 to 31 January 2028, extended by a year at a time unless the Customer says no by 30 November
Charges: $6,500 monthly in arrears, reviewed each February
Termination without cause: 90 days
= client: Harborline Data | amount: $6,500 a month | start: February 1, 2027 | until: January 31, 2028
? then | early | notice | signed
== live9
Juniper Field: part-time marketing lead
Trial: January 11 to February 26, 2027, $5,000 in all
If it works: $6,400 a month from March 1, 2027, no end date, 30 days' notice
= client: ?
? name | amount [$6,400 a month] | start [January 11, 2027 / March 1, 2027] | until | then | early [No / Yes, 30 days' notice / Not sure] | notice [30 days / Not sure] | signed
== live10
# Statement of work
Client: Kestrel Bio
Consultant: Vera Tran
Monthly fee: $10,000 (January and February 2027), $12,000 (from March 2027)
Term: January 4, 2027 to December 31, 2027
Termination: 30 days' notice at any time
= client: Kestrel Bio | start: January 4, 2027 | until: December 31, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$10,000 a month / $12,000 a month] | then | signed
== work1
# Letter of engagement
January 5, 2027
Dear Marcus,
Thank you for asking me to help Larkfield Energy with its finances. This letter sets out what we agreed on the phone.
I will act as your part-time CFO from January 18, 2027. I expect to give you about six days a month.
My fee is $9,500 a month plus any travel at cost. I send an invoice on the last day of the month and ask that it is paid within ten days.
We agreed to try this for four months and then decide together whether to carry on. If either of us changes our mind before then, a month's written notice is enough.
Yours sincerely,
Vera Tran
= client: ? | amount: $9,500 a month | start: January 18, 2027
? name [Larkfield Energy] | until | then | early | notice | signed
== work2
# Statement of Work No. 3
to the Master Services Agreement dated April 1, 2026
Client: Coppervale Health, Inc.
Contractor: Tran Advisory LLC
1. Services. Contractor will provide interim VP Finance services.
2. Term. This SOW begins on February 1, 2027 and continues until completed or ended under Section 5.
3. Fees. $12,500 per month. SOW 1 was $10,000 per month and SOW 2 was $11,000 per month.
4. Invoices. Monthly, net 45.
5. Ending. Client may end this SOW for any reason on 30 days' notice. Contractor may end it on 60 days' notice.
= client: Coppervale Health | amount: $12,500 a month | start: February 1, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== work3
# Fractional CMO proposal for Pinecrest Labs
Phase 1, Find out (4 weeks): $9,000
Phase 2, Fix (12 weeks): $7,500 a month
Phase 3, Keep going (open): $4,000 a month
Start: the first Monday in February 2027
You can stop after any phase.
= client: Pinecrest Labs | start: February 2027
? amount [$7,500 a month / $4,000 a month] | until | then | early | notice | signed
== work4
Consulting agreement
This agreement is made on December 21, 2026 between Alderbrook Labs, Inc. ("Company") and Vera Tran ("Consultant").
The Company will pay the Consultant a retainer of $3,000 on the first of each month for up to 15 hours, and $200 for each hour after that.
The agreement starts on the date above and ends on June 30, 2027 unless the parties agree in writing to go on.
Either party can end the agreement with ten days' notice.
= client: Alderbrook Labs | amount: $3,000 a month | until: June 30, 2027 | early: With 10 days' notice | then: Renews only if you both agree
? start | signed
== work5
# Your options
Birchwell Software: help with sales
| | Light | Regular | Full
| Days a month | 2 | 4 | 8
| Price a month | $3,200 | $6,000 | $11,000
| Shortest time | 3 months | 3 months | 6 months
Marcus picked Regular on December 17. We start on January 11, 2027.
= client: ? | start: January 11, 2027
? name [Birchwell Software] | amount [$3,200 a month / $6,000 a month / $11,000 a month] | until | then | early | notice | signed
== work6
# Interim Head of People
Client: Harborline Data
Start: Monday, January 18
End: Friday, July 16
Rate: $1,100 a day, three days a week
Notice: two weeks from either side
Signed: Dana Whitfield, December 22, 2026
= client: Harborline Data | start: January 18, 2027 | until: July 16, 2027 | early: With 14 days' notice | notice: 14 days
? amount [$14,300 a month] | then | signed
== work7
Retainer letter
Norwood Dental wants to keep me on for 2027. We talked about $4,500 a month and I said yes.
What stays the same: Tuesdays, the board pack, the hiring calls.
What changes: I stop doing payroll on March 31, 2027.
Either of us can call time with 30 days' notice.
= client: ?
? name [Norwood Dental] | amount [$4,500 a month] | start | until | then | early | notice | signed
== work8
# SOW: board reporting
Customer: Juniper Field LLC
Supplier: Vera Tran
Effective: upon signature by both parties
Duration: 90 days
Price: $15,000, of which $5,000 is due at signature
Early termination by customer: work done to date is payable
= client: Juniper Field | until: 90 days from the first day
? amount [$15,000 a month / $15,000 once] | start | then | early | notice | payments [At the start / Half and half / At the end] | signed
== work9
Millbrook AI
Fractional RevOps
Hours: 40 a month
Price: $7,600 a month ($190 an hour)
Extra hours: $210
Contract: 6 months, then monthly
Notice: 30 days after month 6
First day: March 1, 2027
= client: ? | amount: $7,600 a month | start: March 1, 2027
? name | until | early | notice | signed
== work10
# Agreement for services
Between Dunmere Freight ("we") and Vera Tran ("you").
You will run our dispatch team from February 15, 2027.
We pay you $2,250 a week.
We expect this to last until our new manager starts, which we hope is June.
You or we can stop at any time by saying so a week before.
= client: Dunmere Freight
? amount [$9,750 a month] | start [February 15, 2027] | until | then | early | notice | signed
== turn1
# Kestrel Bio: finance cover while Renee is out
Renee Oduya is on leave from February 8 until May 28, 2027. Vera Tran covers from February 1 so there is a week together.
Fee: $13,000 a month, billed at month end
Vera hands back during the first week of June.
If Renee comes back later than planned, Vera stays at the same fee, a month at a time.
Notice: 14 days once Renee has given her date
= client: ? | amount: $13,000 a month
? name [Kestrel Bio] | start [February 8, 2027 / February 1, 2027] | until | then | early | notice | signed
== turn2
# Consulting services agreement
Client name: Birchwell Software, Inc.
Consultant name: Vera Tran
Effective date: December 28, 2026
Services start: January 11, 2027
Initial term: 6 months from the services start date
Renewal: month-to-month
Monthly fee: $8,800
Payment terms: due on receipt
Termination: 30 days written notice, not effective before the end of the initial term
= client: Birchwell Software | amount: $8,800 a month | start: January 11, 2027
? until [Month to month / June 27, 2027 / July 10, 2027] | early | notice | signed
== turn3
# Growth plan and price
For Dana at Norwood Dental
What I'd do in the first quarter: fix the phones, fix the recalls, fix the reviews.
What it costs: $5,500 per month for January, February and March 2027. If you keep me after that, $4,500 per month.
How to stop: tell me by the 15th and I finish at the end of that month.
= client: Norwood Dental
? amount [$5,500 a month / $4,500 a month] | start | until | then | early | notice | signed
== turn4
# Statement of Work
Larkfield Energy has asked Tran Advisory to provide a fractional Chief Revenue Officer.
Commencement: 1 February 2027
Minimum term: 6 months
Thereafter: rolling, 60 days' notice
Fee: $14,000 per month
Expenses: up to $500 per month without approval
= client: ? | amount: $14,000 a month | start: February 1, 2027 | until: July 31, 2027
? name [Larkfield Energy] | then | early | notice | signed
== turn5
Hi Vera, here is what we agreed.
Role: fractional controller, Pinecrest Labs
Days: every Tuesday and Thursday
Pay: $900 a day
From: January 12, 2027
Until: we hire someone full time
Marcus Bell
= client: ? | start: January 12, 2027
? name [Pinecrest Labs] | amount | until | then | early | notice | signed
== turn6
# Fixed price proposal
Harborline Data: pricing and packaging review
Price: $24,000 + travel
Timeline: 6 weeks from kickoff
Kickoff: within two weeks of signing
Payment: $12,000 on signing, $12,000 on the final readout
Cancellation: if you cancel after kickoff, the first payment is kept
= client: ? | amount: $24,000 once | payments: Half and half
? name [Harborline Data] | start | until [6 weeks] | signed
== turn7
# Addendum A
This addendum changes the agreement between Coppervale Health and Vera Tran dated May 4, 2026.
1. The monthly retainer goes up from $7,000 to $8,250 on February 1, 2027.
2. The end date moves from January 31, 2027 to July 31, 2027.
3. Everything else stays the same.
= client: Coppervale Health | amount: $7,000 a month | steps: $8,250 a month | until: July 31, 2027
? start | then | early | notice | signed
== turn8
# Services
Customer: Alderbrook Labs
Start date: 02/01/2027
End date: 07/31/2027
Monthly rate: $9,000.00
Total: $54,000.00
Termination notice: 15 days
Address: 400 Pine Street, Denver, CO 80202
= client: Alderbrook Labs | amount: $9,000 a month | start: February 1, 2027 | until: July 31, 2027 | early: With 15 days' notice | notice: 15 days
? then | signed
== turn9
# Fractional COO, Millbrook AI
Three days a week for the first two months, then one day a week
$15,000 a month for the first two months, then $6,000 a month
Starts January 18, 2027. No end date. 30 days to leave, for you or for me.
= client: ? | amount: $15,000 a month | steps: $6,000 a month | start: January 18, 2027
? name | until | then | early | notice | signed
== turn10
# Statement of work
Between: Juniper Field, LLC (Client) and Tran Advisory, LLC (Consultant)
Retainer: Six Thousand Dollars ($6,000) each month
Included: twenty hours. More hours at $275.
Beginning: January 4, 2027
Ending: this SOW has no end date
Either party may end this SOW at any time with thirty days' written notice.
= client: Juniper Field | amount: $6,000 a month | start: January 4, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== end1
# Working agreement for Norwood Dental and Vera Tran
We work together from January 11, 2027. The fee is $5,000 a month.
Either of us can end this with 30 days' notice.
= client: Norwood Dental | amount: $5,000 a month | early: With 30 days' notice | notice: 30 days
? start [January 11, 2027] | until | then | signed
== end2
For Marcus at Larkfield
Retainer: $5,000 a month from February 1, 2027
= client: Larkfield | amount: $5,000 a month | start: February 1, 2027
? until | then | early | notice | signed
== end3
# Help for Kestrel Bio
Prepared for: Renee from Kestrel Bio
Retainer: $5,000 a month
Contract: 6 months, then monthly
First day: March 1, 2027
Notice: 30 days
= client: Kestrel Bio | amount: $5,000 a month | start: March 1, 2027 | notice: 30 days
? until | early [No / Yes, 30 days' notice / Not sure] | signed
== end4
# Statement of Work
Prepared for the board of Pinecrest Labs
Pinecrest Labs hires Vera Tran as interim CFO. The start date moves from January 4 to February 1, 2027. The fee stays at $11,000 a month.
= client: Pinecrest Labs | start: February 1, 2027
? amount [$11,000 a month] | until | then | early | notice | signed
== end5
Norwood Dental
Retainer: $4,000 (January), $4,000 (February), $6,000 (March and on), 2027
Notice: 30 days
= client: ? | early: With 30 days' notice | notice: 30 days
? name [Norwood Dental] | amount [$4,000 a month / $4,000 once] | start | until | then | payments [At the start / Half and half / At the end] | signed
== end6
Client: Juniper Field
You pay $6,000 in January 2027 and $4,000 a month from February 2027.
No fixed end. 14 days' notice, either way.
= client: ? | early: With 14 days' notice | notice: 14 days
? name [Juniper Field] | amount [$4,000 a month] | start | until | then | signed
== end7
Client: Millbrook AI
Monthly: $8,000
Setup: $4,000
Yearly: $96,000 (paid monthly)
Start: April 1, 2027
Commitment: 1 year
Notice period: 60 days
= client: Millbrook AI | also: $4,000 | amount: $8,000 a month | start: April 1, 2027 | until: March 31, 2028 | early: With 60 days' notice | notice: 60 days
? then | signed
== end8
Client: Coppervale Health
$9,000 a month. In months when I work fewer than ten days, $6,000.
Start: April 1, 2027
= client: Coppervale Health | start: April 1, 2027
? amount [$9,000 a month / $6,000 a month] | until | then | early | notice | signed
== end9
Client: Coppervale Health
$9,000 a month, dropping to $6,000 once the new controller has started.
Start: April 1, 2027. 30 days' notice, any time.
= client: Coppervale Health | start: April 1, 2027
? amount [$9,000 a month / $6,000 a month] | until | then | early | notice | signed
== end10
Client: Dunmere Freight
Rate: $9,000 a month
Discount: 10% if paid by the quarter
Start: April 1, 2027. End: March 31, 2028.
= client: Dunmere Freight | amount: $9,000 a month | start: April 1, 2027 | until: March 31, 2028
? then | early | notice | signed
== end11
Client: Dunmere Freight
The first invoice is $4,500 for the half month from February 15, 2027. After that it is $9,000 on the 1st of every month.
The contract is for one year and then renews by the quarter.
= client: Dunmere Freight | start: February 15, 2027 | until: February 14, 2028
? amount [$9,000 a month] | then | early | notice | signed
== end12
Client: Birchwell Software
Work started on December 1, 2026. This paper covers it from that day.
Fee: $3,500 a month. We look at it again in June 2027.
Either side can say stop, 30 days ahead.
= client: Birchwell Software | amount: $3,500 a month | start: December 1, 2026 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== last1
# Fractional marketing leadership
A proposal for Coppervale Health
December 18, 2026
The short version
You need a marketing leader two days a week. I can start on January 19, 2027. It costs $8,400 a month and we agree on six months to begin with.
What happens in six months
Month one is listening. Months two to five are the campaign. In month six I help you hire.
The fine print
Invoices go out on the 1st. Late invoices pause the work. Either of us may stop on four weeks' notice.
Vera Tran
= client: Coppervale Health | amount: $8,400 a month | start: January 19, 2027 | early: With 28 days' notice | notice: 28 days
? until | then | signed
== last2
# Scope of Work
Project: Billing system clean-up
Client: Larkfield Energy LLC, 200 Harbor Street, Portland, ME 04101
Consultant: Vera Tran
Period of performance: January 25, 2027 through April 23, 2027
Total price: $33,000, invoiced in three equal amounts at the end of January, February and March
Change requests are billed at $175 per hour.
= client: Larkfield Energy | amount: $33,000 once | start: January 25, 2027 | until: April 23, 2027
? signed
== last3
Engagement letter
Dear Renee,
I'm glad to be joining Larkfield Energy as fractional CRO. Here is the deal in plain words.
I work every Monday and Wednesday, starting on February 8, 2027.
You pay $10,500 at the start of each month. You also pay 3% of new contracts I bring in, once the customer has paid.
Nobody is locked in. If you want to stop, or I do, two weeks' notice does it.
Vera Tran
= client: ? | amount: $10,500 a month | early: With 14 days' notice | notice: 14 days
? name [Larkfield Energy] | start [February 8, 2027] | until | then | signed
== last4
# SOW 7
Client: Harborline Data, Inc.
Type: Time and materials
Rate: $195.00/hour
Estimated hours: 30-35 per month
Not to exceed: $6,825 per month
Dates: 01/18/2027 - 07/16/2027
Cancellation: 14 days notice
Invoicing: monthly, net 30
= client: Harborline Data | amount: $195 an hour | start: January 18, 2027 | until: July 16, 2027 | early: With 14 days' notice | notice: 14 days
? hours [Not sure] | then | signed
== last5
# Renewal letter
Dana, our agreement runs out on January 31, 2027. I'd like to keep going.
The next one: February 1, 2027 to January 31, 2028. The price goes from $5,000 to $5,400 a month, my first raise in two years.
Same 30 days' notice as before.
Vera Tran
For Norwood Dental: ______________ Date: __________
= client: Norwood Dental | amount: $5,400 a month | start: February 1, 2027 | until: January 31, 2028
? then | early | notice | signed
== last6
# Interim COO contract
1. PARTIES. Dunmere Freight, Inc. ("Company") and Tran Advisory LLC ("Advisor").
2. ROLE. Advisor supplies Vera Tran as interim Chief Operating Officer, four days per week.
3. TERM. Three (3) months starting January 4, 2027, extendable by one month at a time if both agree.
4. PRICE. Company pays Advisor Eighteen Thousand Dollars ($18,000) per month, in two halves, on the 1st and the 15th.
5. ENDING EARLY. Company may end this contract after the first month with fifteen (15) days' written notice.
6. CONFIDENTIALITY. Lasts two (2) years after this contract ends.
= client: Dunmere Freight | amount: $18,000 a month | start: January 4, 2027 | until: April 3, 2027 | early: With 15 days' notice, from February 4 | then: Renews only if you both agree
? signed
== last7
Millbrook AI
Board advisor
$2,500 a quarter, and 0.2% in options over two years
One meeting a month and one call a week
From the first of March 2027 for a year
Either side can end it with 30 days' notice
= client: ? | early: With 30 days' notice | notice: 30 days
? name | amount [$2,500 a quarter] | start | until | then | signed
== last8
# Two ways to work together, Pinecrest Labs
A. Project: fix the forecast in six weeks, $14,000
B. Retainer: own the forecast, $5,500 a month, three months at least
Pick one and I start on February 1, 2027.
= client: ? | start: February 1, 2027
? name [Pinecrest Labs] | amount [$14,000 once / $5,500 a month] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== last9
# Statement of Work
This Statement of Work is effective January 1, 2027 between Alderbrook Labs ("Client") and Tran Advisory ("Contractor").
Services: Contractor will provide fractional product leadership, approximately 25 hours per month.
Compensation: Client will pay a flat monthly fee of $6,750. Hours above 30 in a month are billed at $225/hour with prior approval.
Duration: This SOW remains in effect for twelve (12) months and may be renewed by written agreement.
Termination: Either party may terminate this SOW without cause upon thirty (30) days' prior written notice. Client may terminate immediately for cause.
Signed: /s/ Marcus Bell, 12/21/2026
Signed: /s/ Vera Tran, 12/22/2026
= client: Alderbrook Labs | amount: $6,750 a month | start: January 1, 2027 | until: December 31, 2027 | early: With 30 days' notice | then: Renews only if you both agree | signed: December 22, 2026
? 
== last10
# Work order 3
Customer: Birchwell Software
Work: RevOps support while the team hires
Fee per month: USD 5,900
First month: February 2027
Last month: July 2027
Either party may cancel with one month of notice.
= client: Birchwell Software | amount: $5,900 a month | start: February 2027 | until: July 31, 2027 | early: With 30 days' notice | notice: 30 days
? then | signed
== next1
# Statement of Work
Client: Norwood Dental
Fee type: [x] Monthly retainer [ ] Hourly [ ] Fixed
Amount: $6,300
Start: 01/11/2027
End: 07/10/2027
Notice: 30 days
= client: Norwood Dental | amount: $6,300 a month | early: With 30 days' notice | notice: 30 days
? start [January 11, 2027 / November 1, 2027] | until | then | signed
== next2
# Team and price
Client: Larkfield Energy
Fractional CFO: $6,000 a month
Bookkeeper: $2,000 a month
Total: $8,000 a month
Start date: February 1, 2027. The term is six months.
= client: Larkfield Energy | start: February 1, 2027 | until: July 31, 2027
? amount [$8,000 a month / $6,000 a month] | then | early | notice | signed
== next3
Client: Alderbrook Labs
Retainer: $7,000/mo (was $6,200)
Term: Jan - Jun 2027
Notice: 1 month
= client: Alderbrook Labs | amount: $7,000 a month | start: January 2027 | until: June 30, 2027 | early: With 30 days' notice | notice: 30 days
? then | signed
== next4
Client: Coppervale Health
The fee is $9,000 a month. December 2026 is not charged. Work starts December 21, 2026.
The term is one year.
= client: Coppervale Health | start: December 21, 2026 | until: December 20, 2027
? amount [$9,000 a month] | then | early | notice | signed
== next5
Client: Harborline Data
Term: evergreen
Fee: $5,250 per month, reviewed every January
Effective: 01/01/2027
Termination: either party, 90 days
= client: Harborline Data | amount: $5,250 a month | start: January 1, 2027
? until | then | early [No / Yes, 90 days' notice / Not sure] | notice [90 days / Not sure] | signed
== next6
This Agreement is entered into as of January 6, 2027 (the "Effective Date") by and between Birchwell Software, Inc. (the "Client") and Vera Tran (the "Consultant").
The term of this Agreement is one (1) year commencing on the Effective Date.
As full compensation, Client shall pay Consultant $7,750 per month.
Either party may terminate this Agreement at any time upon sixty (60) days' written notice.
= client: Birchwell Software | amount: $7,750 a month | start: January 6, 2027 | until: January 5, 2028 | early: With 60 days' notice | notice: 60 days
? then | signed
== next7
Re: Re: CFO help
Works for me. To confirm: $4,200 a month, two mornings a week, from the first week of February until the end of June. If it goes well we talk about the fall.
Dana Whitfield
Norwood Dental
> On December 17, 2026 Vera Tran wrote:
> I can do two mornings a week for $4,500 a month.
= client: ?
? name [Norwood Dental] | amount [$4,200 a month / $4,500 a month] | start | until | then | early | notice | signed
== next8
Client: Millbrook AI
Success-based: $3,000 a month base, plus $10,000 when the round closes
Start: January 25, 2027
Either side can end it with 30 days' notice
= client: Millbrook AI | start: January 25, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$3,000 a month] | until | then | signed
== next9
Client: Dunmere Freight
Weeks 1 to 4: $4,000 a week. From week 5: $2,500 a week.
Start: January 25, 2027
= client: Dunmere Freight | start: January 25, 2027
? amount | until | then | early | notice | signed
== next10
Client: Pinecrest Labs
Fee: $6,000/month for 3 months, renewable
Start: 25 January 2027
Cancel: 2 weeks
= client: Pinecrest Labs | amount: $6,000 a month | start: January 25, 2027 | until: April 24, 2027
? then | early [No / Yes, 14 days' notice / Not sure] | notice [14 days / Not sure] | signed
== next11
# Statement of Work
Client: Kestrel Bio
Fee: Eight thousand five hundred dollars per month
Start: January 25, 2027
Length: ten months
Notice: forty-five days
= client: Kestrel Bio | amount: $8,500 a month | start: January 25, 2027 | until: November 24, 2027 | early: With 45 days' notice | notice: 45 days
? then | signed
== next12
Client: Coppervale Health
Fee: $7,000 a month
Billing starts: February 1, 2027
Work starts: January 18, 2027
Term ends: July 31, 2027
Either party may end the SOW with 30 days' notice after April 30, 2027.
= client: Coppervale Health | amount: $7,000 a month | start: January 18, 2027 | until: July 31, 2027 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== box1
# Statement of Work
Client: Norwood Dental
Fee: [ ] $9,000 a month [x] $6,300 a month
Start date: January 11, 2027
Renewal: ☐ Ends on the last day ☒ Month to month after the first six months
Term: 6 months
Notice: 30 days
= client: Norwood Dental | amount: $6,300 a month | start: January 11, 2027 | until: July 10, 2027 | then: Month to month | notice: 30 days
? early [No / Yes, 30 days' notice / Not sure] | signed
== box2
# Order form
Client: Kestrel Bio
Choose one:
☐ Two days a week, $8,000 a month
☐ Three days a week, $11,000 a month
Start: February 1, 2027
Either side can end it with 30 days' notice.
= client: Kestrel Bio | start: February 1, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$8,000 a month / $11,000 a month] | until | then | signed
== box3
# Order form
Client: Kestrel Bio
Choose one:
☐ Two days a week, $8,000 a month
☑ Three days a week, $11,000 a month
Start: February 1, 2027
Either side can end it with 30 days' notice.
= client: Kestrel Bio | start: February 1, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$11,000 a month] | until | then | signed
== box4
Client: Harborline Data
Billing: Hourly ☐ Monthly ☒ Fixed ☐
Rate: $7,200
Start: January 18, 2027
Can be ended early: Yes ☒ No ☐
Notice: 45 days
= client: Harborline Data | amount: $7,200 a month | start: January 18, 2027 | early: With 45 days' notice | notice: 45 days
? until | then | signed
== box5
Client: Pinecrest Labs
Monthly fee: $[X]
Start: February 1, 2027
Notice: [ ] days
Term: [6] months
= client: Pinecrest Labs | start: February 1, 2027
? kind | amount | hours [Not sure] | until [Month to month / 6 months] | then | early | notice | payments [At the start / Half and half / At the end] | signed
== full1
# Statement of Work No. 1
This Statement of Work ("SOW") is issued under the Master Services Agreement dated November 30, 2026 (the "MSA") between Harborline Data, Inc. ("Customer") and Tran Advisory LLC ("Provider").
## 1. Services
Provider will act as Customer's fractional Chief Revenue Officer. Provider will spend an average of twelve (12) hours per week on the Services.
## 2. Deliverables
Week 2: pipeline review. Week 6: new forecast. Week 10: hiring plan for two account executives with a budget of $280,000.
## 3. Term
The SOW starts on January 12, 2027 and has an initial term of four (4) months. After the initial term it continues month to month until either party ends it.
## 4. Fees and payment
Customer will pay Provider a monthly fee of $11,500, invoiced on the first business day of each month and due within fifteen (15) days. A late charge of 1.5% per month applies to overdue amounts. Travel is billed at cost and needs approval above $500.
## 5. Ending the SOW
After the initial term either party may end this SOW by giving the other thirty (30) days' written notice. During the initial term this SOW can only be ended for material breach that is not cured within ten (10) days.
## 6. Order of precedence
If this SOW and the MSA conflict, the MSA controls.
= client: Harborline Data | amount: $11,500 a month | start: January 12, 2027 | until: May 11, 2027 | then: Month to month | notice: 30 days
? early [No / Yes, 30 days' notice / Not sure] | signed
== full2
# Exhibit A
Services Schedule to the Consulting Agreement between Larkfield Energy and Vera Tran
Role | Fractional VP Finance
Days | Tuesdays and Thursdays
Commencement date | February 2, 2027
Initial period | 6 months
Renewal | Successive periods of 3 months unless either party gives 45 days' notice before the end of a period
Fees | Months 1-2: $7,000 per month
 | Months 3-6: $9,500 per month
Invoices | Monthly in arrears, net 15
Expenses | Pre-approved only
= client: Larkfield Energy | amount: $7,000 a month | steps: $9,500 a month | start: February 2, 2027 | until: August 1, 2027 | then: Renews for 3 months | notice: 45 days
? early | signed
== full3
# Scope of Work: Finance clean-up
For Dunmere Freight, prepared by Vera Tran, December 19, 2026
What I will do: close the 2026 books, rebuild the chart of accounts and hand over a 13-week cash forecast.
Milestones
1. Books closed: $6,000, due January 29, 2027
2. Chart of accounts live: $5,000, due February 19, 2027
3. Cash forecast handed over: $4,000, due March 12, 2027
Project total: $15,000
I begin on January 6, 2027. Extra work is $190 an hour and only with your OK.
= client: Dunmere Freight | amount: $15,000 once | start: January 6, 2027 | payments: $6,000 on January 29 | payments1: $5,000 on February 19 | payments2: $4,000 on March 12
? until | signed
== full4
# First amendment to the Statement of Work
This First Amendment, effective February 1, 2027, changes the Statement of Work dated August 1, 2026 between Coppervale Health ("Client") and Vera Tran ("Consultant").
1. Section 3 (Fees) is replaced: the monthly fee is $9,250 in place of $8,000.
2. Section 4 (Term) is replaced: the term now ends on July 31, 2027.
3. All other terms stay the same.
= client: Coppervale Health | amount: $8,000 a month | steps: $9,250 a month | until: July 31, 2027 | then: Ends
? start | early | signed
== full5
# Fractional CMO agreement
Client: Pinecrest Labs
Consultant: Vera Tran
Base retainer: $8,000 per month
Performance bonus: $1,500 for each month in which qualified pipeline is above $500,000
Equity: options for 0.15% of fully diluted shares, vesting over 24 months
Expenses: up to $750 a month without asking
Start date: January 25, 2027
Minimum commitment: three months
Notice after that: 30 days
= client: Pinecrest Labs | amount: $8,000 a month | start: January 25, 2027 | until: April 24, 2027 | notice: 30 days
? share [Yes / No] | then | early [No / Yes, 30 days' notice / Not sure] | signed
== full6
# Consultancy Agreement
Dated 14 December 2026
Between Alderbrook Labs Limited (company number 01234567) ("the Company") and Vera Tran ("the Consultant")
1. The Consultant will provide the Services from 11 January 2027 (the "Start Date") for a fixed period of 26 weeks.
2. The Company will pay the Consultant £850 plus VAT for each day worked. The parties expect the Consultant to work two days a week.
3. Either party may end this agreement by giving not less than 14 days' written notice.
4. The Consultant will invoice monthly in arrears. Invoices are payable within 30 days.
= client: Alderbrook Labs | until: 26 weeks from the first day | early: With 14 days' notice | notice: 14 days
? amount | start [January 11, 2027] | then | signed
== full7
Retainer letter
December 22, 2026
Millbrook AI
Attn: Renee Oduya
Dear Renee,
This letter sets out our arrangement. I will serve as your part-time Chief Operating Officer, about 40 hours a month.
Fees. My fee is $10,000 per month. A deposit equal to one month's fee ($10,000) is due on signing and is applied to the last invoice.
Timing. We begin on Monday, January 11, 2027. Either of us may end the arrangement at any time with 30 days' written notice.
Please sign below if you agree.
Vera Tran
Agreed: Renee Oduya, Millbrook AI
Date: December 23, 2026
= client: Millbrook AI | amount: $10,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days | signed: December 23, 2026
? until | then
== full8
# Growth partner plan
Prepared for Birchwell Software
Starter: $4,500 / month. One channel, one call a week.
Growth: $7,500 / month. Three channels, two calls a week.
Scale: $12,000 / month. A full team lead.
We talked about Growth, and that is what this plan is written for.
Kick-off is on February 9, 2027. Plans run for at least 90 days, then month to month.
= client: Birchwell Software | start: February 9, 2027
? amount [$4,500 a month / $7,500 a month / $12,000 a month] | until | early | notice | signed
== full9
SOW between Kestrel Bio and Tran Advisory LLC
Fee schedule
January 2027 | $3,000
February 2027 | $6,000
March 2027 | $6,000
April 2027 | $6,000
Total | $21,000
Work begins January 18, 2027 and ends April 30, 2027.
Notice to stop early: 10 business days.
= client: Kestrel Bio | start: January 18, 2027 | until: April 30, 2027 | early: With 14 days' notice | notice: 14 days
? amount [$21,000 once] | then | payments [On 4 set dates / At the start / Half and half / At the end] | signed
== full10
# Interim CFO, terms in one page
Company: Juniper Field Co.
Start: as soon as you sign, no later than January 15, 2027
Pay: $3,250 per week, invoiced every two weeks
Length: until the new CFO starts, expected in May 2027
Way out: one week's notice, either side
Vera Tran, December 18, 2026
= client: ?
? name [Juniper Field Co] | amount [$14,083.33 a month] | start [January 15, 2027] | until | then | early | notice | signed
== real1
# STATEMENT OF WORK
SOW Number: 004
Effective Date: January 4, 2027
Client: Dunmere Freight, Inc.
Service Provider: Tran Advisory LLC
Project Name: Fractional Operations Leadership
1.0 BACKGROUND
Client's operations team has grown from 40 to 95 people in 18 months.
2.0 SCOPE
Provider will run the weekly operating review, own the hiring plan for up to 12 roles and rebuild the carrier scorecard.
3.0 TIME COMMITMENT
Up to 10 hours per week. Unused hours do not carry over.
4.0 COMPENSATION
$2,250 per week, billed every four weeks ($9,000).
5.0 TERM AND TERMINATION
Twelve weeks from the Effective Date. Either party may terminate with one (1) week's written notice.
= client: Dunmere Freight | start: January 4, 2027 | until: March 28, 2027 | early: With 7 days' notice | notice: 7 days
? amount [$9,750 a month / $9,000 once] | then | payments [At the start / Half and half / At the end] | signed
== real2
# Proposal and agreement
To: Dana Whitfield, Norwood Dental
From: Vera Tran
Date: December 20, 2026
What you asked for: someone senior in finance before the bank meeting in March.
What you get: a fractional CFO, one day a week, from January 11.
What it costs: $5,500 a month. The first invoice is prorated.
How long: through the end of June, and then we decide together.
How to stop: tell me a month before.
= client: Norwood Dental | amount: $5,500 a month | start: January 11, 2027
? until | then | early | notice | first [$3,726 until full months start on February 1 / No, the same] | signed
== real3
# Agreement
between
Vera Tran
and
Coppervale Health
Scope: interim head of people while Coppervale Health hires
Dates: 1 February 2027 to 30 April 2027
Fee: $12,000 per month plus expenses
Hours: 3 days a week
Notice: two weeks
Governing law: Colorado
= client: Coppervale Health | amount: $12,000 a month | start: February 1, 2027 | until: April 30, 2027 | early: With 14 days' notice | notice: 14 days
? then | signed
== real4
# Consulting services order
Customer | Kestrel Bio
Order date | 12/18/2026
Service | Fractional CPO, 32 hours a month
Unit price | $8,960.00
Quantity | 6
Total | $53,760.00
Service period | 01/01/2027 - 06/30/2027
Payment | Monthly, in advance
= client: Kestrel Bio
? amount [$8,960 a month / $53,760 once] | start [January 1, 2027] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== real5
Advisory agreement
Between Pinecrest Labs and Vera Tran, dated January 2, 2027
Vera will advise the founders on pricing and sales for a flat $2,000 each month. There is no end date. Either side can stop at the end of any month by email.
Vera also gets 0.1% of the company in options that vest over 12 months.
= client: Pinecrest Labs
? kind | amount | hours [Not sure] | start | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== real6
# SOW: Demand generation reset
Client: Birchwell Software
Phase 1, Diagnose. January 11 to February 5, 2027. $7,500.
Phase 2, Rebuild. February 8 to April 2, 2027. $16,000.
Phase 3, Run. From April 5, 2027. $6,000 a month, month to month, 30 days' notice.
Phases 1 and 2 are agreed with this SOW. Phase 3 starts only if Birchwell Software says so in writing.
= client: Birchwell Software | notice: 30 days
? amount [$6,000 a month] | start [January 11, 2027 / February 8, 2027] | until | then | early [No / Yes, 30 days' notice / Not sure] | signed
== real7
# Letter agreement
Larkfield Energy, attention Marcus Bell
Marcus, as discussed:
Role: fractional CRO
Start: the week of February 1, 2027
Fee: $9,000/month for February and March, $11,000/month from April
Term: 9 months
Out: 45 days, any time after June 30, 2027
Vera
= client: ? | until: 9 months from the first day
? name [Larkfield Energy] | amount [$9,000 a month / $11,000 a month] | start [February 1, 2027] | then | early | notice | signed
== real8
# Extension
SOW 2 between Harborline Data and Vera Tran is extended by three months.
New end date: March 31, 2027. The rate stays at $6,400 a month. Everything else is as before.
Signed December 21, 2026
Harborline Data: Marcus Bell
Vera Tran
= client: Harborline Data | until: March 31, 2027
? amount [$6,400 a month] | start | then | early | notice | signed
== real9
# Fractional CTO retainer
For: Juniper Field Company
Included: 20 hours a month
Price: $5,000 a month. Pay for the year up front and it is $54,000.
Begins: February 15, 2027
Ends: February 14, 2028
Notice: none, it is a fixed term
= client: Juniper Field Company | amount: $5,000 a month | start: February 15, 2027 | until: February 14, 2028
? then | early | notice | signed
== real10
# Work agreement
Alderbrook Labs hires Vera Tran to lead marketing part time.
The retainer is six thousand five hundred dollars ($6,500) monthly, due on the 1st.
We start January 4th, 2027 and review on April 1st, 2027.
Alderbrook Labs can cancel with 30 days' notice after the review.
= client: Alderbrook Labs | amount: $6,500 a month | start: January 4, 2027 | notice: 30 days
? until | then | early [No / Yes, 30 days' notice / Not sure] | signed
== real11
# SOW
Millbrook AI and Tran Advisory
Engagement: pricing project
Fee: 50% ($9,000) at the start and 50% ($9,000) at the end
Start: January 18, 2027
Finish: March 12, 2027
= client: ? | start: January 18, 2027
? name [Millbrook AI] | kind | amount | hours [Not sure] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== real12
# Scope and fees
Client: Norwood Dental
Monthly advisory: $3,500
Quarterly board deck: $1,500 per quarter
Annual budget: $4,000, one time each year in October
Start date: January 1, 2027. End date: December 31, 2027.
Cancel any time with 60 days' notice.
= client: Norwood Dental | start: January 1, 2027 | until: December 31, 2027 | early: With 60 days' notice | notice: 60 days
? amount [$3,500 a month / $1,500 a quarter] | then | signed
== norm1
# STATEMENT OF WORK
This Statement of Work is made on December 15, 2026 by and between Norwood Dental, PLLC, a Colorado professional limited liability company ("Client"), and Vera Tran, an individual ("Contractor").
WHEREAS, Client wishes to engage Contractor for part-time marketing leadership;
1. Services. Contractor shall lead Client's marketing for approximately two (2) days per week.
2. Compensation. Client shall pay Contractor $7,400 per month, payable in advance on the first day of each month. The fee for any partial month shall be prorated.
3. Term. This SOW shall commence on January 18, 2027 and continue for a period of twelve (12) months, unless terminated earlier in accordance with Section 4.
4. Termination. Either party may terminate this SOW for any reason upon sixty (60) days' prior written notice to the other party.
5. Independent contractor. Contractor is not an employee of Client.
IN WITNESS WHEREOF, the parties have executed this SOW.
Norwood Dental, PLLC
By: ______________________
Name: Dana Whitfield
Title: Managing Partner
Date: ____________________
Contractor
By: ______________________
Vera Tran
Date: ____________________
= client: Norwood Dental | amount: $7,400 a month | start: January 18, 2027 | until: January 17, 2028 | early: With 60 days' notice | notice: 60 days
? then | first [$3,342 until full months start on February 1 / No, the same] | signed
== norm2
# Fractional CFO services for Juniper Field
Vera Tran, December 19, 2026
## Where you are
You closed the seed round in October. The board wants a budget by the end of January and you have no finance lead.
## What I will do
Own the budget, the board pack and cash. Hire a controller by June 2027.
## How we work
One and a half days a week, mostly remote.
## Price and terms
$6,900 a month, billed on the 1st.
We start January 11, 2027.
We commit to four months. After that it is month to month.
Either of us can end it with 30 days' notice.
## Next step
Reply "yes" and I will send an agreement to sign.
= client: ? | amount: $6,900 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? name [Juniper Field] | until | signed
== norm3
# Contract for services
Client name: Harborline Data, Inc.
Client contact: Marcus Bell, CEO
Contractor name: Tran Advisory LLC
Contractor contact: Vera Tran
Start of contract: February 1, 2027
End of contract: January 31, 2028
Fee: $9,800 monthly
Payment terms: Net 30 from receipt of invoice
Termination: Either party on 30 days' written notice after the first 90 days
Renewal: By mutual agreement
Signed for the client: Marcus Bell, December 21, 2026
Signed for the contractor: Vera Tran, December 21, 2026
= client: Harborline Data | amount: $9,800 a month | start: February 1, 2027 | until: January 31, 2028 | early: With 30 days' notice, from May 2 | then: Renews only if you both agree | signed: December 21, 2026
? 
== norm4
# Scope: pricing and packaging sprint
For Kestrel Bio | By Vera Tran | December 2026
Six weeks, starting January 19, 2027
Week 1-2 | Interviews with ten customers
Week 3-4 | New price list
Week 5-6 | Sales training and launch
Fixed price | $24,000
Half now, half when the price list goes live
Travel at cost
= client: Kestrel Bio | amount: $24,000 once | start: January 19, 2027 | until: March 1, 2027
? payments [At the start / Half and half / At the end] | signed
== norm5
Dear Dana,
Thank you for asking me to step in while Marcus is on leave.
I'll cover the COO seat at Coppervale Health three days a week from January 11 through April 9, 2027, at $13,000 a month.
If Marcus is back sooner, just give me two weeks' notice.
If you need me longer, we can extend by the month at the same rate.
Warmly,
Vera Tran
= client: ? | until: April 9, 2027
? name [Coppervale Health] | amount [$13,000 a month] | start [January 11, 2027] | then | early | notice | signed
== norm6
# Service agreement 2027
Client: Larkfield Energy
1. Vera Tran will provide 24 hours of sales leadership per month.
2. The price is $5,040 per month ($210 per hour). Hours above 24 are billed at $210.
3. This agreement runs from January 1 to December 31, 2027 and renews each January for one year unless either side says no by November 30.
4. Either side can end it early with 90 days' notice.
= client: Larkfield Energy | amount: $5,040 a month | start: January 1, 2027 | until: December 31, 2027 | early: With 90 days' notice | then: Renews for 12 months | notice: 90 days
? signed
== norm7
# Proposal: rebuild the sales engine
Prepared for Birchwell Software by Vera Tran on December 17, 2026
Investment
Diagnose (January): $8,000
Build (February and March): $18,000
Coach (April onward): $4,500 per month, cancel any month
Total for the first quarter: $26,000
Start date: January 6, 2027
= client: Birchwell Software | start: January 6, 2027
? amount [$26,000 once / $4,500 a month] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== norm8
# Agreement
Millbrook AI, Inc. ("Company") engages Vera Tran ("Advisor").
Advisor will be available for up to 10 hours each month.
Company will pay Advisor $1,000 per month and grant options on 5,000 shares that vest monthly over two years.
The agreement starts on January 1, 2027. Either party may end it at any time by written notice.
= client: Millbrook AI | amount: $1,000 a month | start: January 1, 2027 | early: Any day | notice: None
? until | then | signed
== norm9
# Statement of Work for Fractional People Leader
Between Dunmere Freight and Vera Tran
Period: Q1 and Q2 2027
Days: 2 per week
Fee: $1,100 per day, billed monthly for days worked
Budget: about $9,500 a month, not to exceed $57,000 in total
Notice: either side, two weeks
= client: Dunmere Freight | early: With 14 days' notice | notice: 14 days
? amount [$9,533.33 a month] | start | until | then | signed
== norm10
# Retainer
Client: Alderbrook Labs
Retainer: $6,000/month
Term: 6 months, auto-renews for 6 months
Start: 1/4/2027
Cancellation: must be received 30 days before renewal
Rush work: $250/hour
= client: Alderbrook Labs | amount: $6,000 a month | until: 6 months from the first day | then: Renews for 6 months
? start [January 4, 2027 / April 1, 2027] | early | notice | signed
== trap1
# Statement of Work
Client: Norwood Dental
The fee is $6,000 a month. From July it is $6,500.
Start: January 4, 2027
Term: one year
Notice: 30 days
= client: Norwood Dental | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days
? amount [$6,000 a month / $6,500 a month] | then | signed
== trap2
# Statement of Work
Client: Kestrel Bio
Vera Tran will be paid $4,000 on the 1st and $4,000 on the 15th of each month.
Start: February 1, 2027
Either side can end it with two weeks' notice.
= client: Kestrel Bio | start: February 1, 2027 | early: With 14 days' notice | notice: 14 days
? amount [$4,000 a month] | until | then | signed
== trap3
# SOW
Client: Larkfield Energy
Fee: $9,000 a month, half in cash and half in shares
Start: February 1, 2027
Term: 12 months
= client: Larkfield Energy | start: February 1, 2027 | until: January 31, 2028
? amount [$9,000 a month] | then | early | notice | signed
== trap4
# Fractional CFO, shared
Client: Pinecrest Labs and Juniper Field (one owner, two companies)
Fee: $8,000 a month, split evenly between them
Start: January 11, 2027
Notice: 30 days
= client: Pinecrest Labs and Juniper Field | amount: $8,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== trap5
# Statement of Work
Client: Harborline Data
Fee: $7,500 a month for up to 25 hours; if fewer than 15 hours are used the fee is $4,500
Start: January 11, 2027
Notice: 30 days
= client: Harborline Data | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$7,500 a month / $4,500 a month] | until | then | signed
== trap6
# Statement of Work
Client: Birchwell Software
Term: January 11, 2027 to July 10, 2027, paused for the month of April
Fee: $5,500 a month
Notice: 30 days
= client: Birchwell Software | start: January 11, 2027 | until: July 10, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$5,500 a month] | then | signed
== trap7
# Statement of Work
Client: Coppervale Health
The rate is $10,000 a month for full weeks in the month; a four-week month counts as one.
Dates: every Tuesday from January 12, 2027
Notice: 30 days
= client: Coppervale Health | amount: $10,000 a month | early: With 30 days' notice | notice: 30 days
? start | until | then | signed
== trap8
# Statement of Work
Client: Millbrook AI
Fee: $6,000 a month, reduced to $5,000 a month if both sides sign before January 8, 2027
Start: January 18, 2027
Notice: 30 days
= client: Millbrook AI | start: January 18, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$6,000 a month / $5,000 a month] | until | then | signed
== trap9
# Statement of Work
Client: Alderbrook Labs
Fee: $84,000 a year, paid monthly
Start: January 18, 2027
Term: 12 months, then the client decides
Notice: 30 days
= client: Alderbrook Labs | start: January 18, 2027 | until: January 17, 2028 | early: With 30 days' notice | notice: 30 days
? amount [$7,000 a month / $84,000 a year] | then | signed
== trap10
# Statement of Work
Client: Dunmere Freight
Your current agreement ends on January 31, 2027. The new one starts the next day and runs for a year.
Fee: $6,800 a month
Notice: 60 days
= client: Dunmere Freight | amount: $6,800 a month | until: 1 year from the first day | early: With 60 days' notice | notice: 60 days
? start | then | signed
== trap11
# Statement of Work
Client: Norwood Dental
We agreed on $6,000 a month and 12 months in October. Since then the scope has halved, so this SOW is for $3,000 a month and 6 months.
Start: January 18, 2027
= client: Norwood Dental | start: January 18, 2027 | until: July 17, 2027
? amount [$6,000 a month / $3,000 a month] | then | early | notice | signed
== trap12
# Statement of Work
Client: Kestrel Bio
Fee: $5,000 per month per brand. Two brands to begin with.
Start: January 18, 2027
Notice: 30 days
= client: Kestrel Bio | start: January 18, 2027 | early: With 30 days' notice | notice: 30 days
? kind | amount | hours [Not sure] | until | then | payments [At the start / Half and half / At the end] | signed
== last21
# Statement of Work
Client: Norwood Dental
Fee: $6,000 a month
Kickoff call: January 5, 2027. First invoice: February 1, 2027. Work begins the Monday after the kickoff call.
Notice: 30 days
= client: Norwood Dental | amount: $6,000 a month | early: With 30 days' notice | notice: 30 days
? start | until | then | signed
== last22
# Statement of Work
Client: Kestrel Bio
Fee: $6,000 a month
Start: January 11, 2027
Ends: when the Series A closes, or June 30, 2027 if that comes first
= client: Kestrel Bio | amount: $6,000 a month | start: January 11, 2027
? until [Month to month / June 30, 2027] | then | early | notice | signed
== last23
# Statement of Work
Client: Larkfield Energy
Fee: $6,000 a month
Start: January 11, 2027
Term: 3 months, renewable twice for 3 months each
Notice: 15 days before the end of each 3 months
= client: Larkfield Energy | amount: $6,000 a month | start: January 11, 2027 | until: April 10, 2027 | notice: 15 days
? then | early [No / Yes, 15 days' notice / Not sure] | signed
== last24
# Statement of Work
Prepared for the board of Coppervale Health by Vera Tran
On behalf of: Coppervale Health Foundation
Fee: $6,000 a month from January 11, 2027
Notice: 30 days
= client: ? | amount: $6,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? name [Coppervale Health] | until | then | signed
== last25
# Statement of Work
Client: Harborline Data
Fee: $6,000 a month
Start: January 11, 2027
Harborline Data must give 60 days' notice. Vera Tran must give 30 days' notice.
= client: Harborline Data | amount: $6,000 a month | start: January 11, 2027
? until | then | early | notice | signed
== last26
# Statement of Work
Client: Pinecrest Labs
Fee: $6,000 a month
Start: January 11, 2027
First three months: no notice needed. After that: 45 days.
= client: Pinecrest Labs | amount: $6,000 a month | start: January 11, 2027
? until | then | early | notice | signed
== last27
# Statement of Work
Client: Dunmere Freight
Fee: $6,000 a month
January 11, 2027 to January 10, 2028, with a break clause at six months
= client: Dunmere Freight | amount: $6,000 a month
? start | until | then | early | notice | signed
== last28
# Statement of Work
Client: Alderbrook Labs
Fee: $6,000 a month
Start: January 11, 2027
Term: 12 months. Either side may leave at the six month mark with 30 days' notice, and not otherwise.
= client: Alderbrook Labs | amount: $6,000 a month | start: January 11, 2027 | notice: 30 days
? until [Month to month / 12 months / 6 months] | then | early [No / Yes, 30 days' notice / Not sure] | signed
== last29
# Statement of Work
Client: Millbrook AI
Fee: $6,000 a month
Start: January 11, 2027
This agreement replaces the one that ends on March 31, 2027.
Notice: 30 days
= client: Millbrook AI | amount: $6,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== last30
# Statement of Work
Client: Birchwell Software
Fee: $6,000 a month
Your fiscal year starts on February 1, 2027, and that is when I begin.
Ends with your fiscal year.
= client: Birchwell Software | amount: $6,000 a month
? start | until | then | early | notice | signed
== last31
# Statement of Work
Client: Juniper Field Company (formerly Juniper Field Farms)
Fee: $6,000 a month
Start date: January 11, 2027 (moved from January 4, 2027)
End date: June 30, 2027 (or the day the new CFO starts, if earlier)
Notice: 30 days
= client: Juniper Field Company | amount: $6,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until [Month to month / June 30, 2027] | then | signed
== last32
# Statement of Work
Client: Norwood Dental
Fee: $6,000 a month
Start: January 11, 2027
Cooling off: either side can cancel within 14 days of signing.
Cancellation after that: 60 days' notice
= client: Norwood Dental | amount: $6,000 a month | start: January 11, 2027 | notice: 60 days
? until | then | early [No / Yes, 60 days' notice / Not sure] | signed
== odd1
# Statement of Work
Client: Norwood Dental
Fee: $6,000 a month
Start: January 11, 2027
Length: one school year
Notice: a month
= client: Norwood Dental | amount: $6,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== odd2
# Statement of Work
Client: Kestrel Bio
Fee: $6,000 a month
Start: January 11, 2027
You are free to go whenever you like. I ask for 30 days so I can hand over well.
= client: Kestrel Bio | amount: $6,000 a month | start: January 11, 2027
? until | then | early | notice | signed
== odd3
# Statement of Work
Client: Larkfield Energy
Fee: $6,000 a month
Start: January 11, 2027
Term: until the next fundraise, likely six to nine months
Notice: 30 days
= client: Larkfield Energy | amount: $6,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== odd4
# Statement of Work
Client: Coppervale Health
Fee: $6,000 a month
Start: January 11, 2027
The first twelve months are at this price. We talk about the price again in January 2028.
Notice: 60 days
= client: Coppervale Health | amount: $6,000 a month | start: January 11, 2027 | early: With 60 days' notice | notice: 60 days
? until | then | signed
== odd5
# Statement of Work
Client: Harborline Data
Fee: $6,000 a month
Start: January 11, 2027
Six months, with an option for Harborline Data to extend for six more at $6,500 a month.
= client: Harborline Data | start: January 11, 2027
? amount [$6,000 a month / $6,500 a month] | until | then | early | notice | signed
== odd6
# Statement of Work
Client: Pinecrest Labs
Fee: $6,000 a month
We have worked together since March 2, 2025. This SOW starts January 11, 2027 and covers one more year.
Notice: 30 days
= client: Pinecrest Labs | amount: $6,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== odd7
# Statement of Work
Client: Dunmere Freight
Fee: $6,000 a month
Start: January 11, 2027
End: open
Exit: 30 days, but not in peak season (October to December)
= client: Dunmere Freight | amount: $6,000 a month | start: January 11, 2027
? until | then | early [No / Yes, 30 days' notice / Not sure] | notice [30 days / Not sure] | signed
== odd8
# Statement of Work
Client: Alderbrook Labs
Fee: $6,000 a month
Start: January 11, 2027
Term: 12 months. It can be ended after 6 months with 30 days' notice, and after 9 months with 14 days' notice.
= client: Alderbrook Labs | amount: $6,000 a month | start: January 11, 2027 | until: January 10, 2028
? then | early [No / Yes, 30 days' notice / Yes, 14 days' notice / Not sure] | notice [30 days / 14 days / Not sure] | signed
== odd9
# Statement of Work
Client: Millbrook AI
Fee: $6,000 a month
Start: January 11, 2027
Commitment: quarter by quarter. Each quarter is renewed by email in its last month.
= client: Millbrook AI | amount: $6,000 a month | start: January 11, 2027
? until | early | notice | signed
== odd10
# Statement of Work
Client: Birchwell Software
Fee: $6,000 a month
Start: January 11, 2027
The plan covers 90 days. After 90 days we look at the numbers and decide whether to go on.
Notice: 30 days
= client: Birchwell Software | amount: $6,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== odd11
# Statement of Work
Client: Juniper Field Company
Billing contact: Harbor Street Holdings, LLC
Fee: $6,000 a month
Start: January 11, 2027
Notice: 30 days (60 days in the fourth quarter)
= client: Juniper Field Company | amount: $6,000 a month | start: January 11, 2027
? until | then | early | notice | signed
== odd12
# Statement of Work
Client: Norwood Dental
Fee: $6,000 a month
Start: January 11, 2027
Either side can end this with 30 days' notice. If Norwood Dental ends it before July 1, 2027, one extra month is due.
= client: Norwood Dental | amount: $6,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== sum1
# Statement of Work
Client: Norwood Dental
Start: January 11, 2027
You pay a deposit of $3,000 now, then $5,000 each month. The deposit comes off the last invoice.
Notice: 30 days
= client: Norwood Dental | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$5,000 a month] | until | then | signed
== sum2
# Statement of Work
Client: Kestrel Bio
Start: January 11, 2027
Fee: $5,000 monthly retainer, less $500 a month while the pilot runs
Notice: 30 days
= client: Kestrel Bio | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$5,000 a month / $500 a month] | until | then | signed
== sum3
# Statement of Work
Client: Larkfield Energy
Start: January 11, 2027
Fee: $5,000 per month for Vera Tran and $2,500 per month for an analyst
Notice: 30 days
= client: Larkfield Energy | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$5,000 a month / $2,500 a month] | until | then | signed
== sum4
# Statement of Work
Client: Coppervale Health
Start: January 11, 2027
Fee: $5,000 per four-week period
Notice: 30 days
= client: Coppervale Health | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? kind | amount | hours [Not sure] | until | then | payments [At the start / Half and half / At the end] | signed
== sum5
# Statement of Work
Client: Harborline Data
Start: January 11, 2027
Fee: $5,000 per month, of which $1,000 is for tools
Notice: 30 days
= client: Harborline Data | amount: $5,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== sum6
# Statement of Work
Client: Pinecrest Labs
Start: January 11, 2027
Year 1: $5,000 a month. Year 2: $5,500 a month.
Term: 2 years
= client: Pinecrest Labs | start: January 11, 2027 | until: January 10, 2029
? amount [$5,000 a month / $5,500 a month] | steps [$5,500 from January 2028 / No, the same price] | then | early | notice | signed
== sum7
# Statement of Work
Client: Dunmere Freight
Start: January 11, 2027
Fee: $5.000 per month
Notice: 30 days
= client: Dunmere Freight | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$5,000 a month] | until | then | signed
== sum8
# Statement of Work
Client: Alderbrook Labs
Start: January 11, 2027
Fee: $5,000 per month plus 7% tax
Notice: 30 days
= client: Alderbrook Labs | amount: $5,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== sum9
# Statement of Work
Client: Millbrook AI
Start: January 11, 2027
Fee: $5,000 per month from the parent company and $2,000 per month from the subsidiary
Notice: 30 days
= client: Millbrook AI | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$5,000 a month / $2,000 a month] | until | then | signed
== sum10
# Statement of Work
Client: Birchwell Software
Start: January 11, 2027
Fee: $60,000 for the year, invoiced quarterly
Notice: 30 days
= client: Birchwell Software | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$5,000 a month / $60,000 a year] | until | then | signed
== sum11
# Statement of Work
Client: Juniper Field Company
Start: January 11, 2027
The first invoice is $7,500 (set-up and January). Every invoice after that is $5,000.
Notice: 30 days
= client: Juniper Field Company | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$7,500 once] | until | then | payments [At the start / Half and half / At the end] | signed
== sum12
# Statement of Work
Client: Norwood Dental
Start: January 11, 2027
Fee: $5,000 a month when Dana is in the office and $7,500 a month when Dana is on leave (February 1 to April 30, 2027)
Notice: 30 days
= client: Norwood Dental | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$5,000 a month / $7,500 a month] | until | then | signed
== sum13
# Statement of Work
Client: Kestrel Bio
Start: January 11, 2027
Fee: a monthly amount equal to one twelfth of $90,000
Notice: 30 days
= client: Kestrel Bio | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$90,000 a month] | until | then | signed
== sum14
# Statement of Work
Client: Larkfield Energy
Start: January 11, 2027
Fee: $5,000 a month, billed at $2,500 on the 1st and the 15th
Notice: 30 days
= client: Larkfield Energy | amount: $5,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== who1
# Statement of Work
Prepared for Marcus Bell, Larkfield Energy, by Vera Tran of Tran Advisory
Fee: $5,000 a month
Start: January 11, 2027
= client: Larkfield Energy | amount: $5,000 a month | start: January 11, 2027
? until | then | early | notice | signed
== who2
# Statement of Work
Tran Advisory LLC ("we") and Dunmere Freight, Inc. ("you")
Fee: $5,000 a month
Start: January 11, 2027
= client: ? | amount: $5,000 a month | start: January 11, 2027
? name [Dunmere Freight] | until | then | early | notice | signed
== who3
# Statement of Work
Customer name and address: Kestrel Bio, 12 Dock Road, Boston, MA 02110
Fee: $5,000 a month
Start: January 11, 2027
= client: ? | amount: $5,000 a month | start: January 11, 2027
? name [Kestrel Bio] | until | then | early | notice | signed
== who4
# Fractional CMO for the Pinecrest Labs portfolio
Client: Pinecrest Labs (for its companies Juniper Field and Kestrel Bio)
Fee: $5,000 a month
Start: January 11, 2027
= client: Pinecrest Labs | amount: $5,000 a month | start: January 11, 2027
? until | then | early | notice | signed
== who5
# Statement of Work
Hired by: Norwood Dental
Work done at: Coppervale Health
Fee: $5,000 a month
Start: January 11, 2027
= client: ? | amount: $5,000 a month | start: January 11, 2027
? name [Norwood Dental / Coppervale Health] | until | then | early | notice | signed
== who6
# Statement of Work
Agency: Harbor Street Studio
End client: Millbrook AI
Harbor Street Studio pays Vera Tran $5,000 a month.
Start: January 11, 2027
= client: ? | amount: $5,000 a month | start: January 11, 2027
? name [Millbrook AI / Harbor Street Studio] | until | then | early | notice | signed
== who7
Statement of Work | Alderbrook Labs | January 2027
Vera Tran will act as fractional CFO for $5,000 a month from January 11, 2027.
= client: ? | amount: $5,000 a month | start: January 11, 2027
? name [Alderbrook Labs] | until | then | early | notice | signed
== who8
# STATEMENT OF WORK
CLIENT: BIRCHWELL SOFTWARE, INC.
FEE: $5,000 A MONTH
START: JANUARY 11, 2027
NOTICE: 30 DAYS
= client: Birchwell Software | amount: $5,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== who9
# Statement of Work
Client: Norwood Dental Group / Norwood Dental Labs
Fee: $5,000 a month
Start: January 11, 2027
= client: ? | amount: $5,000 a month | start: January 11, 2027
? name [Norwood Dental Group] | until | then | early | notice | signed
== who10
# Statement of Work
To: Accounts payable, Harborline Data
From: Vera Tran
Fee: $5,000 a month
Start: January 11, 2027
= client: ? | amount: $5,000 a month | start: January 11, 2027
? name [Harborline Data] | until | then | early | notice | signed
== who11
# Statement of Work
Between: Vera Tran (consultant) and Dana Whitfield (client), owner of Norwood Dental
Fee: $5,000 a month
Start: January 11, 2027
= client: ? | amount: $5,000 a month | start: January 11, 2027
? name [Dana Whitfield] | until | then | early | notice | signed
== who12
# Statement of Work
Client: TBD (Larkfield Energy or its new holding company)
Fee: $5,000 a month
Start: January 11, 2027
= client: ? | amount: $5,000 a month | start: January 11, 2027
? name [Larkfield Energy] | until | then | early | notice | signed
== mix1
# Statement of Work
Client: Norwood Dental
1. Vera Tran serves as fractional CFO from February 1, 2027 until a full-time CFO is in the seat, and for thirty days after that.
2. The fee is $8,250 per month.
3. Norwood Dental may end this SOW with thirty days' notice once the full-time CFO has started.
= client: Norwood Dental | amount: $8,250 a month | notice: 30 days
? start [February 1, 2027] | until | then | early [No / Yes, 30 days' notice / Not sure] | signed
== mix2
# Fractional CRO, first quarter
Client: Kestrel Bio
January | hiring plan | $7,000
February | first two hires | $7,000
March | first team forecast | $7,000
From April we decide together.
Start: January 4, 2027
= client: Kestrel Bio | start: January 4, 2027
? amount [$7,000 a month] | until | then | early | notice | signed
== mix3
# Statement of Work
Client: Larkfield Energy
Price per month: $9,600 for three days a week, or $6,600 for two days a week
Larkfield Energy starts with two days a week.
Start: February 1, 2027
= client: Larkfield Energy | start: February 1, 2027
? amount [$9,600 a month / $6,600 a month] | until | then | early | notice | signed
== mix4
# Memo of terms
Date: December 21, 2026
Dunmere Freight (client) and Vera Tran (advisor)
Retainer $4,800 pm
From 4 January 2027
Rolling, one month's notice each way
= client: Dunmere Freight
? amount [$4,800 a month / $4,800 once] | start | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== mix5
# Statement of Work
Client: Coppervale Health
Fees: the client pays $96,000 over the first year in twelve equal parts, then $9,000 a month
Start: January 18, 2027
= client: Coppervale Health | start: January 18, 2027
? amount [$9,000 a month] | until | then | early | notice | signed
== mix6
# Statement of Work
Client: Pinecrest Labs
This SOW was drafted on December 1, 2026 with a start of January 4, 2027. Both sides then agreed to begin on January 25, 2027.
Fee: $5,500 a month
Notice: 30 days
= client: Pinecrest Labs | amount: $5,500 a month | early: With 30 days' notice | notice: 30 days
? start [January 4, 2027 / January 25, 2027] | until | then | signed
== mix7
# Renewal for 2027
Harborline Data and Vera Tran renew their SOW of January 1, 2026 for the calendar year 2027.
Fee: $7,200 a month (2026: $6,800)
Everything else stays as it was.
= client: ?
? name [Harborline Data] | amount [$7,200 a month / $6,800 a month] | start | until | then | early | notice | signed
== mix8
# Statement of Work
Client: Alderbrook Labs
Fractional COO, 3 days a week during the move (January 11 to March 31, 2027), then 1 day a week
$12,000 a month during the move, then $4,500 a month
Notice: 30 days
= client: Alderbrook Labs | early: With 30 days' notice | notice: 30 days
? amount [$12,000 a month / $4,500 a month] | start | until | then | signed
== mix9
# Statement of Work
Client: Millbrook AI
The fee is $6,000 a month and will be reviewed after 90 days.
Start: January 11, 2027
The SOW ends if funding is not in place by March 31, 2027.
= client: Millbrook AI | amount: $6,000 a month | start: January 11, 2027
? until | then | early | notice | signed
== mix10
# Statement of Work
Client: Birchwell Software
Hours: 30 a month at $180, minimum bill $3,600 a month
Start: January 11, 2027
Notice: 15 days
= client: Birchwell Software | start: January 11, 2027 | early: With 15 days' notice | notice: 15 days
? amount [$3,600 a month] | until | then | signed
== mix11
# Statement of Work
Client: Juniper Field Company
The monthly fee of $5,000 starts with the February 2027 invoice. January 2027 is unpaid discovery.
Work begins January 11, 2027.
Notice: 30 days
= client: Juniper Field Company | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? amount [$5,000 a month] | until | then | signed
== mix12
# Statement of Work
Client: Norwood Dental
Fee: $6,000 a month
Start: January 11, 2027
Term: 6 months. Norwood Dental may extend it once, for up to 6 more months, by telling Vera Tran before June 11, 2027.
= client: Norwood Dental | amount: $6,000 a month | start: January 11, 2027 | until: July 10, 2027
? then | early | notice | signed
== doc1
# Statement of Work No. 4
under the Master Services Agreement dated March 3, 2025 (the "MSA")
| Client | Norwood Dental, LLC |
| Consultant | Vera Tran, Tran Advisory |
| SOW effective date | January 11, 2027 |
| SOW end date | July 9, 2027 |
| Fees | $8,400 per month, invoiced on the first business day of each month |
| Expenses | Pre-approved travel, at cost, not more than $1,500 a month |
| Termination | Either party, 21 days' written notice |
## Services
Interim head of revenue operations. Pipeline reviews each Monday, a weekly forecast, and one board update a quarter.
## Assumptions
The Client gives the Consultant access to HubSpot within five days of the SOW effective date.
## Signatures
Norwood Dental, LLC: Dana Whitfield, CEO, December 18, 2026
Tran Advisory: Vera Tran, December 17, 2026
= client: Norwood Dental | amount: $8,400 a month | start: January 11, 2027 | until: July 9, 2027 | early: With 21 days' notice | notice: 21 days | signed: December 18, 2026
? then
== doc2
Subject: Re: terms for the CFO work
From: Vera Tran
To: Marcus Bell
Hi Marcus,
Good to talk today. Here is what we said, so you have it in writing.
You get two days a week of my time from Monday, February 1. That is $9,200 a month, billed at the end of each month and due in 15 days.
We try it until the end of July. If it works we go on month to month, and either of us can stop with a month's notice.
Anything over two days a week is $1,150 a day, and I ask you first.
If you reply "agreed", that is enough for me.
Vera
= client: ?
? name | amount [$9,966.67 a month / $9,200 a month] | start | until | then | early [No / Yes, 30 days' notice / Not sure] | notice [30 days / Not sure] | signed
== doc3
# Engagement letter
January 6, 2027
Coppervale Health
Attention: Renee Oduya, Chief Operating Officer
Dear Renee,
This letter confirms that Coppervale Health has engaged Tran Advisory to provide the services of Vera Tran as part-time chief people officer.
Term. The engagement begins on January 18, 2027 and continues for an initial period of six (6) months. It will renew automatically for further periods of three (3) months unless either party gives the other at least thirty (30) days' written notice before the end of the then-current period.
Fees. Coppervale Health will pay a monthly retainer of $10,500, payable in advance on the first day of each month. The first invoice, for the part month from January 18 to January 31, will be $4,742.
Early termination. After the initial period, either party may terminate for convenience on thirty (30) days' written notice.
Kindly sign and return one copy.
Yours sincerely,
Vera Tran
Accepted for Coppervale Health: Renee Oduya, January 8, 2027
= client: Coppervale Health | amount: $10,500 a month | first: $4,742 until full months start on February 1 | start: January 18, 2027 | until: July 17, 2027 | then: Renews for 3 months | notice: 30 days
? early [No / Yes, 30 days' notice / Not sure] | signed
== doc4
# Proposal and SOW: sales leadership for Larkfield Energy
Prepared by Vera Tran | December 9, 2026
## What you asked for
A sales leader for two to three days a week while you look for a full-time VP.
## Options
| | Light | Standard | Full |
| Days a week | 1 | 2 | 3 |
| Monthly fee | $4,900 | $8,900 | $12,400 |
| Forecast and pipeline review | Yes | Yes | Yes |
| Hiring | No | Yes | Yes |
## Selected option: Standard
Start: January 4, 2027. First term: 90 days, then month to month with 30 days' notice.
Signed: Marcus Bell, Larkfield Energy, December 14, 2026
= client: Larkfield Energy | start: January 4, 2027 | until: April 3, 2027 | then: Month to month | notice: 30 days
? amount [$4,900 a month / $8,900 a month / $12,400 a month] | early [No / Yes, 30 days' notice / Not sure] | signed
== doc5
# AMENDMENT NO. 2 TO STATEMENT OF WORK
This Amendment No. 2 is made as of December 15, 2026 between Harborline Data, Inc. ("Client") and Tran Advisory ("Consultant") and amends the Statement of Work dated January 5, 2026, as amended June 1, 2026.
1. Extension. The end date of the SOW is changed from December 31, 2026 to June 30, 2027.
2. Fees. Starting January 1, 2027, the monthly fee is changed from $6,800 to $7,400.
3. No other changes. All other terms remain in full force.
Harborline Data, Inc. By: ____________ Tran Advisory By: ____________
= client: Harborline Data | amount: $6,800 a month | steps: $7,400 a month | until: June 30, 2027
? start | then | early | notice | signed
== doc6
# Statement of Work
**Client:** Pinecrest Labs
**Project:** Pricing study and roll-out
| Milestone | Due | Payment |
| Interviews done | January 29, 2027 | $9,000 |
| New price list | February 26, 2027 | $12,000 |
| Roll-out finished | April 16, 2027 | $9,000 |
| Total | | $30,000 |
Work starts on January 11, 2027. Pinecrest Labs may cancel at any milestone and pays only for the milestones done.
= client: ? | amount: $30,000 once | start: January 11, 2027 | payments: $9,000 on January 29 | payments1: $12,000 on February 26 | payments2: $9,000 on April 16
? name [Pinecrest Labs] | until | signed
== doc7
# Fractional CTO, terms
Alderbrook Labs and Vera Tran
- $185 an hour, 20 to 30 hours a month
- Invoice at month end with a time sheet, net 30
- Starts January 11, 2027
- No fixed end. Two weeks' notice from either side.
- Alderbrook Labs owns the work once it is paid for
= client: ? | start: January 11, 2027 | early: With 14 days' notice | notice: 14 days
? name [Alderbrook Labs] | amount [$185 an hour] | hours [Not sure] | until | then | signed
== doc8
# Statement of Work
Client: Millbrook AI
Consultant: Vera Tran
Vera Tran will be fractional CMO of Millbrook AI at 25 hours a month.
The retainer is $6,250 a month (25 hours at $250). Unused hours do not roll over. Hours above 25 are $275 each.
The SOW runs from January 11, 2027 to January 10, 2028. Millbrook AI can end it at the six-month point, on July 10, 2027, by giving notice by June 10, 2027.
The price is fixed for the twelve months.
= client: Millbrook AI | amount: $6,250 a month | start: January 11, 2027 | until: January 10, 2028
? then | early | notice | signed
== new1
# STATEMENT OF WORK
Kestrel Bio, Inc.
Consultant: Vera Tran
Effective as of: 02/01/2027
1. Services. Consultant will act as Kestrel Bio's fractional Chief Revenue Officer.
2. Term. This SOW is effective for three (3) months from the date above and will thereafter continue on a month-to-month basis.
3. Compensation. Kestrel Bio will pay Consultant $11,500.00 per month. Consultant will also be eligible for a commission of 5% of net new ARR closed during the Term.
4. Termination. During the initial three months neither party may terminate except for cause. After that either party may terminate on 30 days' notice.
= client: ? | amount: $11,500 a month | share: 5% of net new ARR closed during the Term | start: February 1, 2027 | until: April 30, 2027 | early: No | then: Month to month | notice: 30 days
? name [Kestrel Bio] | signed
== new2
# Consulting agreement
This agreement is between Birchwell Software Corp. and Vera Tran.
Birchwell Software retains Vera Tran for ten hours a week as its fractional head of finance.
Pay: $165 an hour, billed every two weeks.
First day: Tuesday, January 12, 2027.
Last day: Friday, June 25, 2027, unless we both agree to more.
Leaving early: one week's notice, either side.
= client: Birchwell Software | amount: $165 an hour for about 10 hours a week | start: January 12, 2027 | until: June 25, 2027 | early: With 7 days' notice | then: Renews only if you both agree
? minHours [None] | signed
== new3
# Marketing leadership for Norwood Dental
Three months to rebuild the plan, then a lighter hand.
| Months | What you get | Price |
| 1 to 3 | Three days a week. New plan, new site, new agency. | $13,500 a month |
| 4 to 9 | One day a week. Reviews and coaching. | $5,500 a month |
Starts February 8, 2027
You can stop after month 3 with 30 days' notice.
Signed for Norwood Dental by Dana Whitfield on January 20, 2027
= client: Norwood Dental | amount: $13,500 a month | steps: $5,500 a month | start: February 8, 2027 | early: With 30 days' notice, from May 8 | notice: 30 days
? until | then | signed
== new4
# Work order
Client: Dunmere Freight
Work order date: January 5, 2027
Role: Interim COO
Dates: January 18, 2027 to April 16, 2027
Rate: $1,300 per day, 4 days per week
Estimated total: 13 weeks x 4 days x $1,300 = $67,600
Extension: by email, a month at a time
= client: Dunmere Freight | start: January 18, 2027 | until: April 16, 2027
? amount [$22,533.33 a month] | then | early | notice | signed
== new5
# Statement of work: customer success
Client: Harborline Data
Consultant: Tran Advisory
Fee schedule
- Setup, January 2027: $5,000
- Monthly service, February 2027 onward: $4,250
Minimum commitment: 6 months of monthly service
Cancel: 60 days before the end of the minimum commitment or any month after it
= client: Harborline Data | until: 6 months from the first day
? amount [$5,000 once / $4,250 a month] | start | then | early | notice | payments [At the start / Half and half / At the end] | signed
== new6
# SOW
between Larkfield Energy (Customer) and Vera Tran (Contractor)
Contractor will spend up to 40 hours per month advising the board.
Customer will pay Contractor $7,000 per month plus reasonable travel.
Contractor will invoice monthly. Payment is due within thirty (30) days of the invoice date.
This SOW starts on the date of the last signature below and stays in place until either side ends it by giving 45 days' notice in writing.
Customer: Marcus Bell, CEO. Signed January 14, 2027
Contractor: Vera Tran. Signed January 12, 2027
= client: Larkfield Energy | amount: $7,000 a month | notice: 45 days
? start | until | then | early [No / Yes, 45 days' notice / Not sure] | signed
== new7
# Letter of agreement
Dana,
This is to confirm I will join Coppervale Health as part-time CTO for a year starting March 1, 2027.
You will pay me $90,000 for the year in equal monthly payments of $7,500.
In the first 60 days either of us may walk away without notice. From then on it takes 60 days.
Vera Tran
= client: Coppervale Health | start: March 1, 2027 | until: February 29, 2028
? amount [$7,500 a month / $90,000 a year] | then | early | notice | signed
== new8
# Juniper Field Company: board advisor terms
- Four board meetings a year, a call each month
- $2,000 a month, or shares worth $30,000 a year, at the company's choice each January
- From January 1, 2027, for two years
- Either side may end it at any time
= client: ? | early: Any day | notice: None
? name [Juniper Field Company] | amount [$2,000 a month] | start | until | then | signed
== new9
# Statement of Work
For: Pinecrest Labs
Term of work: twelve weeks, February 1 to April 23, 2027
Fee: $36,000, a third on signing, a third at week six, a third at the end
If Pinecrest Labs wants Vera Tran to stay on after April 23, the rate is $6,000 a month.
= client: Pinecrest Labs | amount: $36,000 once | start: February 1, 2027 | until: April 23, 2027
? payments [On 3 set dates / At the start / Half and half / At the end] | signed
== new10
# Statement of Work
Client: Alderbrook Labs
Fee: $4,000/mo
Period of performance: 1/4/2027 - 1/3/2028
Renewal: annual, automatic, 3% increase
Termination for convenience: 90 days
= client: Alderbrook Labs | amount: $4,000 a month
? start [January 4, 2027 / April 1, 2027] | until | renewMonths [3 months / 6 months / 12 months] | early | notice | signed
== inv1
INVOICE 1042
Vera Tran
Bill to: Norwood Dental, ap@norwooddental.example
Fractional CFO, December 2026: $8,000
Total due: $8,000
Payment terms: net 30
= refused: invoice
== inv2
Vera Tran Advisory
Invoice number: 2027-003
Invoice date: January 31, 2027
To: Kestrel Bio
January retainer under SOW 2: $6,500
Amount due: $6,500 by March 2, 2027
= refused: invoice
== inv3
# SOW 3
Customer: Larkfield Energy
Invoices go to ap@larkfieldenergy.example with the SOW number. Invoice date is the first of the month.
Any balance due after 30 days carries 1% a month.
Monthly retainer: $7,000
Start: January 11, 2027
Notice: 30 days
= client: Larkfield Energy | amount: $7,000 a month | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== ser1
# Statement of Work
This Statement of Work is entered into on December 20, 2026 by Coppervale Health ("Company") and Vera Tran ("Advisor").
1. Role: Advisor will act as Company's fractional Chief Product Officer.
2. Start date: January 5, 2027.
3. Duration: until the new Chief Product Officer starts, expected in the third quarter of 2027.
4. Fees: Company will pay Advisor $12,000 per month for up to 10 days per month. Extra days are billed at $1,200.
5. Ending early: Company may end this Statement of Work at any time by giving 15 days' notice. Advisor may do so with 30 days' notice.
= client: Coppervale Health | amount: $12,000 a month | start: January 5, 2027
? until | then | early [No / Yes, 15 days' notice / Yes, 30 days' notice / Not sure] | notice [15 days / 30 days / Not sure] | signed
== ser2
# Services agreement
Client: Harborline Data
Vendor: Vera Tran
Effective Date: January 15, 2027
Initial Term: From the Effective Date to January 14, 2028
Renewal Term: One year each, unless either party gives notice 60 days before the Initial Term or Renewal Term ends
Fee: $108,000 per year, invoiced in twelve equal monthly amounts
= client: Harborline Data | start: January 15, 2027
? amount [$9,000 a month / $108,000 a year] | until | then | early | notice | signed
== ser3
# SOW: interim VP Sales
Client: Pinecrest Labs
Weeks 1 to 4: $4,000 a week, full time
From week 5: $7,500 a month, two days a week
Start: Monday, January 11, 2027
Notice: 14 days
= client: Pinecrest Labs | start: January 11, 2027 | early: With 14 days' notice | notice: 14 days
? amount [$7,500 a month] | until | then | signed
== ser4
# Terms
Dunmere Freight hires Vera Tran as fractional CMO.
Pay: $8,000 on the 1st of each month.
Bonus: $10,000 if leads double by July 31, 2027.
Dates: January 1, 2027 to December 31, 2027.
Exit: either side, end of any month, 30 days' notice.
= client: Dunmere Freight | amount: $8,000 a month | start: January 1, 2027 | until: December 31, 2027 | notice: 30 days
? then | early [No / Yes, 30 days' notice / Not sure] | signed
== ser5
# Agreement for advisory services
Parties: Alderbrook Labs ("the Company"); Vera Tran ("the Advisor")
The Advisor's fee is five thousand dollars ($5,000) per month for the first six (6) months and six thousand dollars ($6,000) per month for the following six (6) months.
The Advisor starts on February 1, 2027.
The Company may cancel with thirty (30) days' prior written notice.
= client: Alderbrook Labs | early: With 30 days' notice | notice: 30 days
? amount [$5,000 a month / $6,000 a month] | start [February 1, 2027] | until | then | signed
== ser6
# SOW summary
| Item | Detail |
| Customer | Millbrook AI |
| Scope | Fractional RevOps lead |
| Start / end | Feb 1, 2027 / Jul 31, 2027 |
| Price | $6,900/month |
| Auto-renew | No |
| Out clause | 30 days, either side |
| Signed | Yes, Dec 22, 2026 |
= client: Millbrook AI | amount: $6,900 a month
? start [February 1, 2027 / July 31, 2027] | until | early | signed
== ser7
# Statement of Work
Birchwell Software and Vera Tran agree:
Vera Tran works as fractional CRO for $9,500 a month.
The first month is a trial. If Birchwell Software is not happy it pays nothing for that month and this ends.
After the trial the term is six months.
Start: January 11, 2027
= client: ? | amount: $9,500 a month | start: January 11, 2027
? name [Birchwell Software] | until | then | early | notice | signed
== ser8
# Statement of Work
Client: Norwood Dental
Retainer: $4,500 per month through June 2027 and $5,000 per month from July 2027
First day: February 1, 2027
Ends January 31, 2028
Either party may terminate on 30 days' written notice.
= client: Norwood Dental | until: January 31, 2028 | early: With 30 days' notice | notice: 30 days
? amount [$4,500 a month / $5,000 a month] | start [July 1, 2027 / February 1, 2027] | then | signed
== real1
# STATEMENT OF WORK
SOW No.: 2027-01
Client: Coppervale Health, Inc., 88 River Street, Portland, ME 04101
Consultant: Vera Tran, sole proprietor
Date: January 4, 2027
## 1. Background
Coppervale Health opened two clinics in 2026 and plans a third in the fall of 2027. It needs a finance lead for about 20 hours a week.
## 2. Work
Consultant will close the books by the 10th business day of each month, prepare a 13-week cash forecast, and present to the board each quarter.
## 3. Term
Work begins January 18, 2027 and ends December 31, 2027. The parties will talk about 2028 by November 15, 2027.
## 4. Fees
Coppervale Health will pay Consultant $9,750 per month. January 2027 is prorated. Invoices are sent on the last day of the month and due in 30 days.
## 5. Leaving early
Either party may end this SOW on 45 days' written notice.
Signed: Renee Oduya, CFO, Coppervale Health, January 5, 2027. Vera Tran, January 4, 2027.
= client: Coppervale Health | amount: $9,750 a month | start: January 18, 2027 | until: December 31, 2027 | early: With 45 days' notice | notice: 45 days
? then | first [$4,403 until full months start on February 1 / No, the same] | signed
== real2
# Fractional CMO: terms for Kestrel Bio
Thanks for the call last week. Here is the short version.
What I do: plan, budget, agency, hiring. About eight days a month.
What it costs: $10,000 a month. No other fees. Travel at cost.
When: from February 1, 2027. We look at it together every quarter.
How it ends: tell me 30 days ahead. No hard feelings.
To say yes, sign below.
______________ Marcus Bell, Kestrel Bio
= client: Kestrel Bio | amount: $10,000 a month | start: February 1, 2027 | early: With 30 days' notice | notice: 30 days
? until | then | signed
== real3
# Agreement
Made January 7, 2027 between Dunmere Freight Company, a Maine corporation, and Vera Tran.
Dunmere Freight Company hires Vera Tran as interim controller for ninety days beginning January 11, 2027.
It pays $3,100 a week, every Friday.
It can extend the ninety days once by thirty days if it says so by March 26, 2027.
Neither side can end this during the ninety days except for a material breach.
= client: Dunmere Freight Company | start: January 11, 2027 | until: April 10, 2027
? amount [$13,433.33 a month] | then | early | notice | signed
== real4
# Retainer agreement
Harborline Data (you) and Tran Advisory (me)
Your retainer buys 16 hours a month.
You pay $4,000 on the first of the month. Hours you do not use are gone at month end. Hours over 16 are $280.
This starts February 1, 2027 and rolls month to month. Either of us can stop at the end of a month by saying so two weeks before.
= client: ? | amount: $4,000 a month
? name [Harborline Data] | start [February 1, 2027] | until | early | notice | signed
== real5
# Scope and fees
Prepared for Pinecrest Labs on December 11, 2026. Good until January 15, 2027.
| Phase | Weeks | Fee |
| 1. Find | 1 to 3 | $7,500 |
| 2. Fix | 4 to 9 | $15,000 |
| 3. Hand over | 10 to 12 | $7,500 |
Total $30,000. A third at the start of each phase... 25% / 50% / 25%.
We would start January 25, 2027.
= client: Pinecrest Labs | amount: $30,000 once | start: January 25, 2027
? until | payments [At the start / Half and half / At the end] | signed
== real6
# Master services agreement
This Master Services Agreement is between Norwood Dental Group, LLC and Tran Advisory, LLC, effective January 1, 2027.
1. Each project is described in a statement of work signed by both sides.
2. The rates in each statement of work apply to that statement of work only.
3. Either party may terminate this Agreement on 60 days' written notice. That does not end a statement of work that is under way.
4. Confidential information is protected for three years after this Agreement ends.
5. Invoices are due within 45 days.
= client: Norwood Dental Group | start: January 1, 2027 | early: With 60 days' notice | notice: 60 days
? kind | amount | hours [Not sure] | until | then | payments [At the start / Half and half / At the end] | signed
== real7b
# Renewal of SOW 1
Client: Millbrook AI
Consultant: Vera Tran
SOW 1 ran from February 1, 2026 to January 31, 2027 at $7,000 a month.
The parties renew it for another twelve months, February 1, 2027 to January 31, 2028, at $7,350 a month.
Notice stays at 30 days.
= client: Millbrook AI | start: February 1, 2027 | until: January 31, 2028
? amount [$7,000 a month / $7,350 a month] | then | early | notice | signed
== real8
# Fractional COO, Larkfield Energy
- Fee: $8,000 a month for two days a week. If you need three days it is $11,500.
- Begins: January 18, 2027
- For: six months, then we both decide
- Either side can call it off with two weeks' warning
- Larkfield Energy pays for flights
= client: ? | start: January 18, 2027 | early: With 14 days' notice | notice: 14 days
? name [Larkfield Energy] | amount [$8,000 a month / $11,500 a month] | until | then | signed
== ord1
# Statement of Work
This Statement of Work ("SOW") is between Larkfield Energy Corp. ("Client") and Vera Tran ("Consultant") and is effective on the date of the last signature.
1. Services. Consultant will serve as interim Chief Human Resources Officer, up to 24 hours per week.
2. Schedule. Consultant will be on site in Bangor on Tuesdays and Wednesdays and available by phone on other days.
3. Term. This SOW starts on February 8, 2027 and continues through August 6, 2027, unless ended sooner under Section 6.
4. Fees. $13,200 per month, payable within 15 days of invoice. The fee for a partial month is prorated by working days.
5. Expenses. Mileage at the IRS rate. Hotel up to $180 a night.
6. Ending this SOW. Client may end this SOW for any reason with 30 days' written notice. Consultant may end it with 60 days' written notice.
7. Extension. The parties may extend this SOW by a signed amendment.
= client: Larkfield Energy | amount: $13,200 a month | start: February 8, 2027 | until: August 6, 2027 | early: With 30 days' notice | notice: 30 days
? then | first [$9,900 until full months start on March 1 / No, the same] | signed
== ord2
# Terms for a fractional VP Marketing
Company: Juniper Field Company
Name: Vera Tran
Time: 2 days a week
Pay: $1,900 a week, paid every other Friday
Start: February 1, 2027
Ends: when the company hires a full-time VP, or by either side with 2 weeks' notice
= client: ? | start: February 1, 2027
? name [Juniper Field Company] | amount [$8,233.33 a month] | until | then | early [No / Yes, 14 days' notice / Not sure] | notice [14 days / Not sure] | signed
== ord3
# Work agreement
Pinecrest Labs asked Vera Tran to run its finance team while its CFO is on leave.
The leave is from February 15 to June 11, 2027.
Vera Tran's fee is $11,000 a month. The last month is prorated.
If the CFO comes back early, Pinecrest Labs gives two weeks' notice.
= client: ?
? name [Pinecrest Labs] | amount [$11,000 a month] | start | until | then | early | notice | signed
== ord4
# Fee letter
January 11, 2027
Dear Dana,
Our fee for the 2027 year-end work for Norwood Dental is fixed at $18,500. We bill $6,000 on signing, $6,500 on March 15 and $6,000 on delivery.
Our work begins on January 25, 2027 and we expect to deliver by April 9, 2027.
Vera Tran, Tran Advisory
= client: ? | amount: $18,500 once | start: January 25, 2027 | payments: $6,000 at the start, $6,500 on March 15, $6,000 at the end
? name [Norwood Dental] | until | signed
== ord5
# SOW #12: Coppervale Health
PO 88213
Fractional CISO services
Period: Q1 and Q2 2027
Monthly charge: $8,250.00
Billing contact: Accounts Payable
Approver: Renee Oduya
Terms: Net 45
= client: ? | amount: $8,250 a month
? name [Coppervale Health] | start | until | then | early | notice | signed
== ord6
# Independent contractor agreement
Between Alderbrook Labs, Inc. (Company) and Vera Tran (Contractor)
Contractor's hourly rate is $225.00. Contractor will work no more than 60 hours in any month without written approval.
The agreement begins January 19, 2027 and runs for one year.
Company may terminate at any time. Contractor may terminate on 14 days' notice.
Contractor will send an invoice every two weeks.
= client: Alderbrook Labs | start: January 19, 2027 | until: January 18, 2028 | early: Any day | notice: None
? amount [$225 an hour] | then | signed
== ord7
# Board advisor agreement
Kestrel Bio grants Vera Tran 0.25% of its shares, vesting monthly over 24 months.
It also pays a cash retainer of $1,500 per month.
Term: two years from January 15, 2027.
Either party may end the agreement on 30 days' notice. Unvested shares are then forfeited.
= client: ? | amount: $1,500 a month | until: 2 years from the first day | early: With 30 days' notice | notice: 30 days
? name [Kestrel Bio] | start [January 15, 2027] | then | signed
== ord8
# Fractional CRO SOW
For Harborline Data
## Money
Base: $9,000/month
Upside: 3% of new ARR above $2M, paid quarterly
## Time
Start Mon Jan 11 2027
Six-month minimum, then 30 days either way
## Scope
Own the number, run the forecast, hire two reps
= client: Harborline Data
? amount [$9,000 a month] | start [January 11, 2027] | until | then | early | notice | signed
== pub1
# PROFESSIONAL SERVICES AGREEMENT
THIS AGREEMENT is made this 6th day of January, 2027, by and between DUNMERE FREIGHT, INC. (hereinafter "Company") and VERA TRAN (hereinafter "Consultant").
WITNESSETH:
WHEREAS, Company wishes to retain Consultant as its part-time Chief Information Officer;
NOW, THEREFORE, the parties agree as follows:
1. TERM. This Agreement shall commence on February 1, 2027 and shall remain in effect for a period of eighteen (18) months, unless sooner terminated as provided herein.
2. COMPENSATION. Company shall pay Consultant the sum of Nine Thousand Dollars ($9,000.00) per month, payable on or before the tenth (10th) day of the following month.
3. TERMINATION. Either party may terminate this Agreement, with or without cause, upon sixty (60) days prior written notice to the other party.
4. INSURANCE. Consultant shall maintain general liability insurance of not less than $1,000,000 per occurrence.
IN WITNESS WHEREOF, the parties have executed this Agreement as of the date first written above.
= client: Dunmere Freight | amount: $9,000 a month | start: February 1, 2027 | until: July 31, 2028 | early: With 60 days' notice | notice: 60 days
? then | signed
== pub2
# Statement of Work
Customer: Harborline Data, Inc.
Supplier: Tran Advisory LLC
Term start: 15 February 2027
Term end: 14 February 2028
Charges: USD 7,750 per month (exclusive of taxes)
Payment terms: 30 days from receipt of a valid invoice
Notice period: 1 month
Governing law: State of Vermont
= client: Harborline Data | amount: $7,750 a month | start: February 15, 2027 | until: February 14, 2028 | early: With 30 days' notice | notice: 30 days
? then | signed
== pub3
# Quote for fractional HR lead
Quote date: January 8, 2027. Valid until: February 8, 2027.
Prepared for: Norwood Dental
| Service | Hours a month | Rate | Monthly |
| HR lead | 30 | $150 | $4,500 |
| Recruiting support | 10 | $95 | $950 |
| Total | 40 | | $5,450 |
Minimum term of 3 months. Cancel after that with 30 days' notice.
= client: Norwood Dental | amount: $5,450 a month | until: 3 months from the first day | early: No | notice: 30 days
? start | then | signed
== pub4
# SOW between Millbrook AI and Vera Tran
Start 2027-02-01. End 2027-07-31.
6,000 USD / month
Notice 30 days (either party)
Signed 2027-01-20 (Millbrook AI), 2027-01-19 (Vera Tran)
= client: Millbrook AI | start: February 1, 2027 | until: July 31, 2027
? amount [$6,000 a month] | then | early | notice | signed
== pub5
# Consulting services: Pinecrest Labs
Vera Tran will provide 10 days of consulting between January 18 and March 31, 2027 at $1,600 per day, for a total of $16,000.
Pinecrest Labs pays half on January 18 and half on March 31.
Either party may stop the work with five business days' notice and pays only for days worked.
= client: ? | amount: $16,000 once | payments: $8,000 on January 18 | payments1: $8,000 on March 31
? name [Pinecrest Labs] | start | until | signed
== pub6
# Letter of engagement
To the board of Coppervale Health
We are pleased to act as your interim CFO from Monday, January 25, 2027.
Our fees are $14,000 per month for January to March and $10,000 per month after that.
We expect the assignment to last until you appoint a permanent CFO, which you hope to do by September 2027.
Either of us may end it by giving four weeks' notice.
= client: ? | early: With 28 days' notice | notice: 28 days
? name [Coppervale Health] | amount [$14,000 a month / $10,000 a month] | start [January 25, 2027] | until | then | signed
== o1
# Statement of Work No. 4
between Norwood Dental Partners, LLC and Tran Advisory LLC
Effective date: January 18, 2027
Role: Fractional Chief Marketing Officer
Commitment: approximately 12 hours per week
Fee: $7,250 per month, invoiced on the first of each month, payable within 14 days
Initial term: four months
After the initial term this SOW renews automatically for successive one month terms
Either party may end this SOW with fifteen (15) days' notice
= client: Norwood Dental Partners | amount: $7,250 a month | start: January 18, 2027 | until: May 17, 2027 | early: With 15 days' notice | then: Renews for 1 month | notice: 15 days
? signed
== o2
# Agreement for fractional finance services
Kestrel Bio, Inc. ("Company") engages Vera Tran ("Advisor").
1. The Advisor starts on March 1, 2027.
2. The Company pays the Advisor $5,500 on the first business day of each month.
3. The Company also reimburses software costs of up to $300 a month with receipts.
4. The first three months may not be cancelled. After that, either side may cancel with 30 days' written notice.
5. This agreement has no end date.
= client: Kestrel Bio | amount: $5,500 a month | notice: 30 days
? start [March 1, 2027] | until | then | early [No / Yes, 30 days' notice / Not sure] | signed
== o3
# Proposal: fractional RevOps for Birchwell Software
Hi Dana, here is what we discussed.
What I'll do: clean up HubSpot, build a forecast, and train your two managers.
What it costs: $6,400 a month.
When: February 1 through July 31, 2027.
How we stop: 30 days' notice from either of us, any time after April.
Vera
= client: ? | amount: $6,400 a month | notice: 30 days
? name [Birchwell Software] | start [February 1, 2027] | until | then | early [No / Yes, 30 days' notice / Not sure] | signed
== o4
# Master Services Agreement and Statement of Work
Client: Millbrook AI Inc.
Contractor: Vera Tran
Section 1: The Contractor will act as Chief Financial Officer, part time.
Section 2: The Client will pay $165 per hour. The Client guarantees 40 hours each month.
Section 3: This agreement starts on February 15, 2027 and stays in force until ended by either party on 30 days' written notice.
Section 4: Invoices are sent monthly and are due in 30 days.
= client: Millbrook AI | amount: $165 an hour for about 40 hours a month | start: February 15, 2027 | until: Month to month | notice: 30 days
? minHours [None / 40 hours] | signed
== o5
# Interim COO engagement
Client: Dunmere Freight Company
Weekly fee: $4,200
Weeks: 14, from January 11, 2027
Total: $58,800
Either party can stop with 2 weeks' notice.
= client: Dunmere Freight Company | early: With 14 days' notice | notice: 14 days
? amount [$18,200 a month / $58,800 once] | start | until | then | payments [At the start / Half and half / At the end] | signed
== o6
# SOW: pricing project
For: Juniper Field Company
Price: $24,000 fixed fee
50% on signing ($12,000), 50% on delivery ($12,000)
Start: February 8, 2027
Delivery: April 30, 2027
Change orders are billed at $175 an hour.
= client: Juniper Field Company | amount: $24,000 once | start: February 8, 2027 | payments: Half and half
? until | signed
== o7
# Engagement summary
Pinecrest Labs will pay Vera Tran a retainer of $8,000 per month plus 5% of net new revenue closed by Vera Tran.
The retainer runs for six months from January 4, 2027. We review it in month five.
Notice: 30 days, both ways.
= client: ? | amount: $8,000 a month | share: 5% of net new revenue closed by Vera Tran | start: January 4, 2027 | until: July 3, 2027
? name [Pinecrest Labs] | then | early | notice | signed
== o8
# SOW between Alderbrook Labs and Tran Advisory
Phase 1 (January 11 to February 26, 2027): diagnosis, $15,000 flat.
Phase 2 (from March 1, 2027): retainer of $6,000 per month, month to month, 30 days' notice.
= client: Alderbrook Labs | notice: 30 days
? amount [$6,000 a month / $15,000 once] | start [January 11, 2027] | until | then | early [No / Yes, 30 days' notice / Not sure] | payments [At the start / Half and half / At the end] | signed
`);
