/**
 * Made-up SOWs, one for each way a reading went wrong before: a notice beside "no reason is needed", an amendment that starts later,
 * a parent company beside the one that signs, pay by the day and every two weeks, a price that rises, and plain signed files that
 * should ask next to nothing. `r` is what a careful second reader says of it, or one that lies. `KINDS_WANT` is the card and the
 * questions for each: read by rules alone, then with the second reader. Checked by scripts/test-money-sow.mts.
 */
const q = <T extends object>(o: T, quote: string) => ({ ...o, quote });
const M = (amount: string, quote: string, per = "month", from: number | null = null, to: number | null = null) => ({ amount, per, from_month: from, to_month: to, option: null, quote });
/** What a reading holds when the file says nothing. */
export const NOTHING = { client: null, signer: null, prices: [], first_day: null, last_day: null, length: null, after: null, notice: null, early: null, hours: null, signed: null };
export const KINDS: { id: string; truth: string; text: string; today?: string; r?: Record<string, unknown> }[] = [
{ id: "a1", truth: "Norwood Dental $8,500/mo, Oct 1 2026-Mar 31 2027, 45 days, signed Sep 25 2026", text: `STATEMENT OF WORK

This Statement of Work is entered into by Norwood Dental, LLC ("Client") and Vera Tran ("Consultant").

1. Term. The engagement begins on October 1, 2026 and ends on March 31, 2027.

2. Fee. Client will pay Consultant $8,500 per month, invoiced on the first.

3. Ending early. Either party may terminate this SOW at any time and does not have to give a reason.

4. Notices. A party that wishes to terminate must tell the other in writing at least forty-five (45) days before the last day of work.

5. After the term. This SOW ends on March 31, 2027 unless both parties sign an extension.

Client: Norwood Dental, LLC
Signature: /s/ Renee Oduya
Date: September 24, 2026

Consultant
Signature: /s/ Vera Tran
Date: September 25, 2026
`, r: { client: q({ name: "Norwood Dental, LLC" }, `entered into by Norwood Dental, LLC ("Client")`), prices: [M("$8,500", "Client will pay Consultant $8,500 per month")], first_day: q({ date: "2026-10-01" }, "The engagement begins on October 1, 2026"), last_day: q({ date: "2027-03-31" }, "ends on March 31, 2027"), after: q({ what: "ends" }, "This SOW ends on March 31, 2027 unless both parties sign an extension"), notice: q({ number: 45, unit: "day" }, "at least forty-five (45) days before the last day of work"), early: q({ can: true }, "Either party may terminate this SOW at any time"), signed: q({ date: "2026-09-25" }, "Date: September 25, 2026") } },
{ id: "a2", truth: "Birchwell $6,200/mo, 12 months from Sep 1 2026, renews yearly, 60 days non-renewal, signed", text: `Services Agreement

Client: Birchwell Software, Inc.
Consultant: Vera Tran

Start date: September 1, 2026
Term: twelve months
Fee: $6,200 per month

Termination. Neither party needs a reason to end this Agreement. No cause is required and none need be stated.

Notice. Sixty days' written notice is required to end this Agreement for any reason.

Renewal. At the end of the term this Agreement renews for a further twelve months unless either party gives notice.

Signed for Birchwell Software, Inc. by Marcus Bell on August 20, 2026
Signed by Vera Tran on August 21, 2026
`, r: { client: q({ name: "Birchwell Software, Inc." }, "Client: Birchwell Software, Inc."), prices: [M("$6,200", "Fee: $6,200 per month")], first_day: q({ date: "2026-09-01" }, "Start date: September 1, 2026"), length: q({ number: 12, unit: "month" }, "Term: twelve months"), after: q({ what: "renews" }, "this Agreement renews for a further twelve months"), notice: q({ number: 60, unit: "day" }, "Sixty days' written notice is required to end this Agreement"), early: q({ can: true }, "Sixty days' written notice is required to end this Agreement for any reason"), signed: q({ date: "2026-08-21" }, "Signed by Vera Tran on August 21, 2026") } },
{ id: "c1", truth: "Larkfield: $8,000 now, $9,500 from March 1 2027 (step)", text: `AMENDMENT NO. 1 TO STATEMENT OF WORK

This Amendment is made between Larkfield Energy, Inc. ("Client") and Vera Tran ("Consultant") and amends the Statement of Work dated June 1, 2026.

1. Fee. Effective March 1, 2027, the monthly fee will increase from $8,000 to $9,500 per month.

2. All other terms of the Statement of Work stay the same.

Agreed for Larkfield Energy, Inc.: Marcus Bell, December 10, 2026
Agreed by Vera Tran, December 11, 2026
`, r: { client: q({ name: "Larkfield Energy, Inc." }, `Larkfield Energy, Inc. ("Client")`), prices: [M("$9,500", "the monthly fee will increase from $8,000 to $9,500 per month")], signed: q({ date: "2026-12-11" }, "Agreed by Vera Tran, December 11, 2026") } },
{ id: "c2", truth: "Juniper: new fee $7,250 only from Feb 1 2027, old not in file: ask", text: `First Amendment

Juniper Field, LLC ("Client") and Vera Tran ("Consultant") agree to change their Agreement of May 4, 2026 as follows.

Section 3 (Compensation) is replaced with: "Client shall pay Consultant $7,250 per month."

This Amendment takes effect on February 1, 2027. Until then the Agreement continues unchanged.

Signed

Juniper Field, LLC
By: /s/ Dana Whitfield
Date: December 1, 2026

/s/ Vera Tran
Date: December 2, 2026
`, r: { client: q({ name: "Juniper Field, LLC" }, `Juniper Field, LLC ("Client")`), prices: [M("$7,250", "Client shall pay Consultant $7,250 per month.")], first_day: null, signed: q({ date: "2026-12-02" }, "Date: December 2, 2026") } },
{ id: "c3", truth: "Kestrel: $5,000/mo now, $6,000 from April 2027", text: `CHANGE ORDER 2

Client: Kestrel Bio
Consultant: Vera Tran

Current retainer: $5,000 per month
New retainer: $6,000 per month
New retainer starts: April 1, 2027

The term, the notice and all other terms are unchanged.

Accepted: Renee Oduya, Kestrel Bio, December 15, 2026
Accepted: Vera Tran, December 15, 2026
`, r: { client: q({ name: "Kestrel Bio" }, "Client: Kestrel Bio"), prices: [M("$6,000", "New retainer: $6,000 per month")], signed: q({ date: "2026-12-15" }, "Accepted: Vera Tran, December 15, 2026") } },
{ id: "d1", truth: "Client is Coppervale Health Clinics (signs), not the parent; ask or right", text: `CONSULTING AGREEMENT

This Agreement is between Vera Tran ("Consultant") and Coppervale Health Clinics, LLC, an affiliate of Coppervale Health Holdings, Inc. Services may also be used by Coppervale Health Holdings, Inc. and its other affiliates.

Prepared for: Coppervale Health Holdings, Inc.

Start: November 2, 2026. Term: six months. Fee: $9,000 per month.
Either party may end this Agreement at any time with 30 days' written notice.
When the six months are over the Agreement ends.

COPPERVALE HEALTH CLINICS, LLC
By: /s/ Marcus Bell    Date: October 20, 2026

VERA TRAN
By: /s/ Vera Tran    Date: October 21, 2026
`, r: { client: q({ name: "Coppervale Health Clinics, LLC" }, `Coppervale Health Clinics, LLC, an affiliate of`), prices: [M("$9,000", "Fee: $9,000 per month.")], first_day: q({ date: "2026-11-02" }, "Start: November 2, 2026."), length: q({ number: 6, unit: "month" }, "Term: six months."), after: q({ what: "ends" }, "When the six months are over the Agreement ends."), notice: q({ number: 30, unit: "day" }, "at any time with 30 days' written notice"), early: q({ can: true }, "Either party may end this Agreement at any time with 30 days' written notice"), signed: q({ date: "2026-10-21" }, "By: /s/ Vera Tran    Date: October 21, 2026") } },
{ id: "d2", truth: "Client is Dunmere Freight Canada (signs), not Dunmere Freight; ask or right", text: `Statement of Work

Prepared for Dunmere Freight

Vera Tran will act as fractional CFO for the Canadian business. The contracting and paying party is Dunmere Freight Canada Ltd.

Monthly fee: $7,000
Start date: January 11, 2027
End date: July 10, 2027
Notice: 30 days, from either side, at any time

For Dunmere Freight Canada Ltd.
Name: Dana Whitfield
Signature: Dana Whitfield
Date: December 18, 2026

For Vera Tran
Signature: Vera Tran
Date: December 18, 2026
`, r: { client: q({ name: "Dunmere Freight Canada Ltd." }, "The contracting and paying party is Dunmere Freight Canada Ltd."), prices: [M("$7,000", "Monthly fee: $7,000")], first_day: q({ date: "2027-01-11" }, "Start date: January 11, 2027"), last_day: q({ date: "2027-07-10" }, "End date: July 10, 2027"), notice: q({ number: 30, unit: "day" }, "Notice: 30 days, from either side, at any time"), early: q({ can: true }, "Notice: 30 days, from either side, at any time"), signed: q({ date: "2026-12-18" }, "Date: December 18, 2026") } },
{ id: "d3", truth: "Client is Harborline Data (signs), Pinecrest Labs is the parent", text: `Pinecrest Labs
Vendor engagement form

Client: Pinecrest Labs group

This engagement is with Harborline Data, a wholly owned subsidiary of Pinecrest Labs. Harborline Data will sign and pay.

Fee: $5,500 per month from January 4, 2027, month to month. Either side can stop with two weeks' notice.

Signed: Renee Oduya for Harborline Data, December 21, 2026
Signed: Vera Tran, December 21, 2026
`, r: { client: q({ name: "Harborline Data" }, "This engagement is with Harborline Data, a wholly owned subsidiary of Pinecrest Labs."), prices: [M("$5,500", "Fee: $5,500 per month from January 4, 2027")], first_day: q({ date: "2027-01-04" }, "from January 4, 2027, month to month"), after: q({ what: "month_to_month" }, "month to month"), notice: q({ number: 2, unit: "week" }, "Either side can stop with two weeks' notice."), signed: q({ date: "2026-12-21" }, "Signed: Vera Tran, December 21, 2026") } },
{ id: "e1", truth: "Millbrook $1,400 a day, about 6 days a month: say price back", text: `Agreement between Millbrook AI, Inc. ("Client") and Vera Tran ("Consultant")

Consultant will work approximately six days per month as fractional COO.

Day rate: $1,400

Consultant invoices for days worked at the end of each month.

The work starts January 4, 2027 and goes on month to month. Either party can end it with 14 days' notice.

Millbrook AI, Inc.: Marcus Bell, December 14, 2026
Consultant: Vera Tran, December 15, 2026
`, r: { client: q({ name: "Millbrook AI, Inc." }, `Millbrook AI, Inc. ("Client")`), prices: [M("$1,400", "Day rate: $1,400", "day")], first_day: q({ date: "2027-01-04" }, "The work starts January 4, 2027"), after: q({ what: "month_to_month" }, "goes on month to month"), notice: q({ number: 14, unit: "day" }, "Either party can end it with 14 days' notice."), signed: q({ date: "2026-12-15" }, "Consultant: Vera Tran, December 15, 2026") } },
{ id: "e2", truth: "$4,250 every two weeks: say it back", text: `Independent Contractor Agreement

Alderbrook Labs, Inc. ("Company") engages Vera Tran ("Contractor") as fractional VP Marketing.

Compensation. Company shall pay Contractor $4,250 on a bi-weekly basis, in line with Company's payroll calendar.

Term. This Agreement commences on October 5, 2026 and continues until October 4, 2027. It ends on that date.

Termination. Either party may terminate this Agreement upon thirty (30) days' prior written notice.

COMPANY: Alderbrook Labs, Inc.
/s/ Dana Whitfield, CEO
September 28, 2026

CONTRACTOR
/s/ Vera Tran
September 29, 2026
`, r: { client: q({ name: "Alderbrook Labs, Inc." }, `Alderbrook Labs, Inc. ("Company")`), prices: [], first_day: q({ date: "2026-10-05" }, "This Agreement commences on October 5, 2026"), last_day: q({ date: "2027-10-04" }, "continues until October 4, 2027"), after: q({ what: "ends" }, "It ends on that date."), notice: q({ number: 30, unit: "day" }, "upon thirty (30) days' prior written notice"), early: q({ can: true }, "Either party may terminate this Agreement upon thirty (30) days' prior written notice."), signed: q({ date: "2026-09-29" }, "September 29, 2026") } },
{ id: "e3", truth: "$3,900 every two weeks, 13 payments", text: `SOW with Kestrel Bio

Client: Kestrel Bio, Inc.
Role: Fractional RevOps lead
Rate: $3,900 every two weeks
Dates: January 4, 2027 to July 2, 2027
Notice to end: two weeks

Kestrel Bio, Inc.
Signature: Renee Oduya   Date: 12/18/2026
Vera Tran
Signature: Vera Tran   Date: 12/19/2026
`, r: { client: q({ name: "Kestrel Bio, Inc." }, "Client: Kestrel Bio, Inc."), prices: [M("$3,900", "Rate: $3,900 every two weeks", "week")], first_day: q({ date: "2027-01-04" }, "Dates: January 4, 2027 to July 2, 2027"), last_day: q({ date: "2027-07-02" }, "Dates: January 4, 2027 to July 2, 2027"), notice: q({ number: 2, unit: "week" }, "Notice to end: two weeks"), early: q({ can: true }, "Notice to end: two weeks"), signed: q({ date: "2026-12-19" }, "Signature: Vera Tran   Date: 12/19/2026") } },
{ id: "e4", truth: "$950 per day, 3 days a week", text: `Consulting Agreement

Client: Larkfield Energy
Daily rate of $950, for three days each week.
Start: February 1, 2027. End: July 30, 2027.
Payment terms: net 30.
Early exit: either side, 30 days in writing.

Agreed and signed
Larkfield Energy: Marcus Bell, 20 December 2026
Vera Tran, 20 December 2026
`, r: { client: q({ name: "Larkfield Energy" }, "Client: Larkfield Energy"), prices: [M("$950", "Daily rate of $950, for three days each week.", "day")], first_day: q({ date: "2027-02-01" }, "Start: February 1, 2027."), last_day: q({ date: "2027-07-30" }, "End: July 30, 2027."), notice: q({ number: 30, unit: "day" }, "Early exit: either side, 30 days in writing."), early: q({ can: true }, "Early exit: either side, 30 days in writing."), signed: q({ date: "2026-12-20" }, "Vera Tran, 20 December 2026") } },
{ id: "h1", truth: "steps 6,000 Jan-Mar, 7,500 Apr-Jun, 9,000 Jul-Dec 2027", text: `Statement of Work

Client: Birchwell Software
Consultant: Vera Tran

The fee rises as the role grows:

Period | Monthly fee
January to March 2027 | $6,000
April to June 2027 | $7,500
July to December 2027 | $9,000

The SOW ends December 31, 2027 and does not renew. Neither party may end it early.

Signed
Birchwell Software: /s/ Dana Whitfield, December 3, 2026
Consultant: /s/ Vera Tran, December 4, 2026
`, r: { client: q({ name: "Birchwell Software" }, "Client: Birchwell Software"), prices: [M("$6,000", "January to March 2027 | $6,000", "month", 1, 3), M("$7,500", "April to June 2027 | $7,500", "month", 4, 6), M("$9,000", "July to December 2027 | $9,000", "month", 7, 12)], first_day: q({ date: "2027-01" }, "January to March 2027"), last_day: q({ date: "2027-12-31" }, "The SOW ends December 31, 2027"), after: q({ what: "ends" }, "The SOW ends December 31, 2027 and does not renew"), early: q({ can: false }, "Neither party may end it early."), signed: q({ date: "2026-12-04" }, "Consultant: /s/ Vera Tran, December 4, 2026") } },
{ id: "h2", truth: "steps: 5,000 from Jan 4 2027, 6,500 from Apr 1, 8,000 from Jul 1", text: `Agreement between Harborline Data ("Client") and Vera Tran ("Consultant")

Fees

Starting | Fee per month
January 4, 2027 | $5,000
April 1, 2027 | $6,500
July 1, 2027 | $8,000

Work begins January 4, 2027. The term is twelve months, then month to month. Either party may leave at any time on 30 days' notice.

Harborline Data
Signature: Renee Oduya
Date: December 9, 2026

Consultant
Signature: Vera Tran
Date: December 9, 2026
`, r: { client: q({ name: "Harborline Data" }, `Harborline Data ("Client")`), prices: [M("$5,000", "January 4, 2027 | $5,000", "month", 1, 3), M("$6,500", "April 1, 2027 | $6,500", "month", 4, 6), M("$8,000", "July 1, 2027 | $8,000", "month", 7, null)], first_day: q({ date: "2027-01-04" }, "Work begins January 4, 2027."), length: q({ number: 12, unit: "month" }, "The term is twelve months"), after: q({ what: "month_to_month" }, "then month to month"), notice: q({ number: 30, unit: "day" }, "at any time on 30 days' notice"), early: q({ can: true }, "Either party may leave at any time on 30 days' notice."), signed: q({ date: "2026-12-09" }, "Date: December 9, 2026") } },
{ id: "h3", truth: "quarters: Q1 5,000, Q2 6,000, Q3 7,000, Q4 8,000 (2027)", text: `Fractional CFO Agreement

Dunmere Freight, Inc. (the "Client") hires Vera Tran (the "Consultant") for calendar year 2027.

Quarter | Monthly retainer
Q1 2027 | $5,000
Q2 2027 | $6,000
Q3 2027 | $7,000
Q4 2027 | $8,000

First day: January 1, 2027. Last day: December 31, 2027.
Either party may end the Agreement early by giving 60 days' written notice.
The Agreement does not renew by itself.

Client: Marcus Bell, for Dunmere Freight, Inc., signed December 7, 2026
Consultant: Vera Tran, signed December 8, 2026
`, r: { client: q({ name: "Dunmere Freight, Inc." }, `Dunmere Freight, Inc. (the "Client")`), prices: [M("$5,000", "Q1 2027 | $5,000", "month", 1, 3), M("$6,000", "Q2 2027 | $6,000", "month", 4, 6), M("$7,000", "Q3 2027 | $7,000", "month", 7, 9), M("$8,000", "Q4 2027 | $8,000", "month", 10, 12)], first_day: q({ date: "2027-01-01" }, "First day: January 1, 2027."), last_day: q({ date: "2027-12-31" }, "Last day: December 31, 2027."), after: q({ what: "ends" }, "The Agreement does not renew by itself."), notice: q({ number: 60, unit: "day" }, "by giving 60 days' written notice"), early: q({ can: true }, "Either party may end the Agreement early by giving 60 days' written notice."), signed: q({ date: "2026-12-08" }, "Consultant: Vera Tran, signed December 8, 2026") } },
{ id: "p1", truth: "plain signed: Norwood $4,000/mo, 6 months from Jan 4 2027 then m2m, 30 days", text: `Retainer Agreement

Norwood Dental and Vera Tran agree to the following.

Vera Tran will serve as fractional marketing lead for Norwood Dental.
The retainer is $4,000 per month.
The initial term is six months, starting January 4, 2027.
After the initial term, the agreement continues month to month.
Either party may cancel with 30 days' written notice.

Renee Oduya, Norwood Dental
Signed December 15, 2026

Vera Tran
Signed December 16, 2026
`, r: { client: q({ name: "Norwood Dental" }, "Norwood Dental and Vera Tran agree to the following."), prices: [M("$4,000", "The retainer is $4,000 per month.")], first_day: q({ date: "2027-01-04" }, "The initial term is six months, starting January 4, 2027."), length: q({ number: 6, unit: "month" }, "The initial term is six months"), after: q({ what: "month_to_month" }, "After the initial term, the agreement continues month to month."), notice: q({ number: 30, unit: "day" }, "Either party may cancel with 30 days' written notice."), early: q({ can: true }, "Either party may cancel with 30 days' written notice."), signed: q({ date: "2026-12-16" }, "Signed December 16, 2026") } },
{ id: "p2", truth: "plain signed letter: Pinecrest $10,000/mo Nov 16 2026-May 15 2027 ends, 30 days", text: `November 9, 2026

Dana Whitfield
Chief Executive Officer
Pinecrest Labs, Inc.

Dear Dana,

This letter sets out our agreement. I will work with Pinecrest Labs as your fractional chief revenue officer from November 16, 2026 through May 15, 2027, for a flat monthly fee of $10,000.

If either of us wants to stop sooner, we will give the other 30 days' notice. If we both want to carry on past May 15, we will write a new letter.

Please sign below if this is right.

Vera Tran

Agreed: Dana Whitfield, Pinecrest Labs, Inc.
November 10, 2026
`, r: { client: q({ name: "Pinecrest Labs, Inc." }, "Agreed: Dana Whitfield, Pinecrest Labs, Inc."), prices: [M("$10,000", "for a flat monthly fee of $10,000")], first_day: q({ date: "2026-11-16" }, "from November 16, 2026 through May 15, 2027"), last_day: q({ date: "2027-05-15" }, "from November 16, 2026 through May 15, 2027"), after: q({ what: "ends" }, "If we both want to carry on past May 15, we will write a new letter."), notice: q({ number: 30, unit: "day" }, "we will give the other 30 days' notice"), early: q({ can: true }, "If either of us wants to stop sooner, we will give the other 30 days' notice."), signed: q({ date: "2026-11-10" }, "November 10, 2026") } },
{ id: "p3", truth: "DocuSign style. Coppervale $12,000/mo Sep 14 2026-Sep 13 2027 renews 12, 60 days", text: `MASTER SERVICES AGREEMENT AND SOW 1

BETWEEN: Coppervale Health, Inc., a Delaware corporation ("Client"), and Tran Advisory LLC ("Advisor")

COMMENCEMENT DATE: September 14, 2026
EXPIRATION DATE: September 13, 2027
MONTHLY FEE: US$12,000.00

RENEWAL: This Agreement will automatically renew for successive one-year terms unless either party gives at least sixty (60) days' notice of non-renewal.

TERMINATION FOR CONVENIENCE: Client may terminate at any time on sixty (60) days' written notice.

DocuSigned by:
Marcus Bell
8C1F2A9B4D3E4F1
Name: Marcus Bell
Title: COO
Date Signed: 9/1/2026 | 9:14 AM PDT

DocuSigned by:
Vera Tran
1A2B3C4D5E6F7A8
Name: Vera Tran
Title: Principal
Date Signed: 9/2/2026 | 4:02 PM PDT
`, r: { client: q({ name: "Coppervale Health, Inc." }, `Coppervale Health, Inc., a Delaware corporation ("Client")`), prices: [M("US$12,000.00", "MONTHLY FEE: US$12,000.00")], first_day: q({ date: "2026-09-14" }, "COMMENCEMENT DATE: September 14, 2026"), last_day: q({ date: "2027-09-13" }, "EXPIRATION DATE: September 13, 2027"), after: q({ what: "renews" }, "This Agreement will automatically renew for successive one-year terms"), notice: q({ number: 60, unit: "day" }, "on sixty (60) days' written notice"), early: q({ can: true }, "Client may terminate at any time on sixty (60) days' written notice."), signed: q({ date: "2026-09-02" }, "Date Signed: 9/2/2026 | 4:02 PM PDT") } },
{ id: "p4", truth: "plain signed table. Alderbrook $7,800/mo Jan 1 2027, 9 months, then ends, 30 days after first 3 months", text: `Engagement Summary

Client | Alderbrook Labs
Fractional | Vera Tran
Start date | January 1, 2027
Length | 9 months
Monthly fee | $7,800
Early termination | 30 days' notice after the first three months
At the end | The engagement ends

Signatures | Client | Fractional
Name | Renee Oduya | Vera Tran
Signature | Renee Oduya | Vera Tran
Date | December 11, 2026 | December 12, 2026
`, r: { client: q({ name: "Alderbrook Labs" }, "Client | Alderbrook Labs"), prices: [M("$7,800", "Monthly fee | $7,800")], first_day: q({ date: "2027-01-01" }, "Start date | January 1, 2027"), length: q({ number: 9, unit: "month" }, "Length | 9 months"), after: q({ what: "ends" }, "At the end | The engagement ends"), notice: q({ number: 30, unit: "day" }, "30 days' notice after the first three months"), early: q({ can: true }, "Early termination | 30 days' notice after the first three months"), signed: q({ date: "2026-12-12" }, "Date | December 11, 2026 | December 12, 2026") } },
{ id: "A1", truth: "Alderbrook $7,000/mo Feb 1-Jul 31 2027, exit 60 days", text: `Fractional CFO Services Agreement

Parties: Alderbrook Labs, Inc. (Client); Vera Tran (Consultant)

Fee: $7,000 per month, due on the first.
Dates: February 1, 2027 through July 31, 2027.

Either side may end this for any reason or no reason. To do so, send an email to the other side sixty days in advance.

Accepted by Alderbrook Labs, Inc.
Dana Whitfield, CEO, January 8, 2027

Accepted by Vera Tran
January 9, 2027
`, today: "2027-01-10" },
{ id: "A2", truth: "Birchwell $5,500/mo from Mar 1 2027 12 mo; no notice needed", text: `Retainer letter

Client: Birchwell Software
Monthly retainer: $5,500
First day: March 1, 2027
Length: 12 months, then it ends

You can stop whenever you like. No notice is needed and no reason.
` },
{ id: "A3", truth: "Juniper $6,000/mo, breach-only w/o notice, else 30 days", text: `Consulting agreement between Juniper Field, LLC ("Client") and Vera Tran ("Consultant").

Term: January 4, 2027 to December 31, 2027.
Compensation: $6,000 per month.
Termination. Client may terminate immediately without notice if Consultant materially breaches this Agreement. Otherwise, either party may terminate on thirty (30) days' written notice.
` },
{ id: "C4", truth: "Norwood: $4,000 now, $4,600 from Jul 1 2027", text: `Amendment 2

This Amendment 2 changes the Consulting Agreement between Norwood Dental and Vera Tran dated January 5, 2026.

As of July 1, 2027 the monthly retainer will be $4,600. Until June 30, 2027 the retainer stays at $4,000 per month.

Norwood Dental: Renee Oduya, December 3, 2026
Vera Tran, December 4, 2026
` },
{ id: "C5", truth: "Dunmere: amendment already in effect Oct 1 2026: $9,000 now", text: `ADDENDUM TO STATEMENT OF WORK

Client: Dunmere Freight
Consultant: Vera Tran

Effective October 1, 2026, the monthly fee changes from $7,500 to $9,000.
Everything else in the Statement of Work stays the same.

Signed: Marcus Bell, September 21, 2026
Signed: Vera Tran, September 22, 2026
` },
{ id: "C6", truth: "Pinecrest amendment w/o day: ask", text: `Change order

Client: Pinecrest Labs
The monthly fee is now $8,250 in place of $7,000.
Signed by both parties on December 1, 2026.
` },
{ id: "C7", truth: "Harborline: 6,000 now; 6,600 from Jan 15 2027; amendment; term extended to Dec 31 2027", text: `Second Amendment to Consulting Agreement

Harborline Data, Inc. ("Company") and Vera Tran ("Consultant") amend their Consulting Agreement of January 15, 2026.

1. Term. The term is extended to December 31, 2027.
2. Compensation. From January 15, 2027, Company will pay Consultant $6,600 per month (currently $6,000 per month).
3. The rest of the Agreement is unchanged.

COMPANY
By: /s/ Marcus Bell
Date: December 9, 2026

CONSULTANT
By: /s/ Vera Tran
Date: December 10, 2026
` },
{ id: "D4", truth: "Kestrel Bio signs; parent Alderbrook Labs", text: `Statement of Work

This SOW is issued under the Master Agreement between Alderbrook Labs, Inc. and Vera Tran dated March 2, 2026. It is entered into by Kestrel Bio, Inc., an affiliate of Alderbrook Labs, Inc., which is solely responsible for payment.

Fee: $6,000 a month
Start: January 11, 2027
Term: 6 months, then it ends

Kestrel Bio, Inc.
By: Renee Oduya
Date: December 15, 2026

Vera Tran
Date: December 16, 2026
` },
{ id: "D5", truth: "Larkfield Energy Services LLC (signs), Larkfield Energy is parent", text: `Consulting Agreement

Larkfield Energy Services, LLC (the "Company"), a subsidiary of Larkfield Energy, Inc., hires Vera Tran (the "Consultant") to lead revenue operations.

Company pays $8,000 per month from January 4, 2027. Month to month. 30 days' notice from either side.

LARKFIELD ENERGY SERVICES, LLC
By: Marcus Bell, General Manager
Date: December 18, 2026

VERA TRAN
Date: December 18, 2026
` },
{ id: "E5", truth: "Juniper £? $1,250/day, 8 days/month = $10,000 a month", text: `Letter of engagement

To: Dana Whitfield, Juniper Field

I will work eight days a month at $1,250 per day, starting January 11, 2027. We go month to month and either of us can stop with 30 days' notice.

Vera Tran
Agreed: Dana Whitfield, December 20, 2026
` },
{ id: "E6", truth: "Coppervale $5,000 on the 1st and 15th", text: `Contractor agreement

Company: Coppervale Health, Inc.
Contractor: Vera Tran

Pay: $5,000, paid on the 1st and 15th of each month.
Start date: January 4, 2027
End date: June 30, 2027
Either party may end this agreement with 14 days' notice.
` },
{ id: "E7", truth: "Millbrook $3,000 per two-week sprint", text: `SOW: fractional product lead

Client: Millbrook AI
Price: $3,000 per two-week sprint
We begin on January 4, 2027 and plan for eight sprints.
Either side may stop at the end of any sprint.
` },
{ id: "E8", truth: "Norwood day rate $1,100, max 5 days a week", text: `Consulting Agreement

Norwood Dental, LLC engages Vera Tran from January 11, 2027 until April 30, 2027.
Fees: Daily rate US$1,100. Consultant will invoice every two weeks for days worked.
Notice: 10 business days.
` },
{ id: "H4", truth: "Birchwell Year 1 $6,000 Year 2 $6,600, Jan 1 2027 24 mo", text: `Agreement

Client: Birchwell Software
Consultant: Vera Tran
Term: 24 months from January 1, 2027. It ends after that.

Year | Fee per month
Year 1 | $6,000
Year 2 | $6,600

Either party may end the agreement at any time with 60 days' notice.
` },
{ id: "H5", truth: "Options by start: Option A Jan, Option B Feb: ask", text: `Proposal for Harborline Data

Option | Start | Monthly fee
Option A, 4 days a month | January 11, 2027 | $5,000
Option B, 8 days a month | February 1, 2027 | $9,000

Pick one and we begin.
` },
{ id: "H6", truth: "2,000 Jan, 4,000 Feb, 6,000 Mar on", text: `SOW

Client: Kestrel Bio
Consultant: Vera Tran

Fees:
January 2027: $2,000
February 2027: $4,000
March 2027 and each month after: $6,000 per month

Work starts January 4, 2027. Month to month. 30 days' notice.
` },
{ id: "H7", truth: "flat rate table same price: $5,000 Jan-Jun, $5,000... ", text: `SOW

Client: Dunmere Freight
Period | Monthly fee | Focus
January 2027 to March 2027 | $7,000 | Audit
April 2027 to June 2027 | $5,000 | Coaching
July 2027 to September 2027 | $7,000 | Launch

The SOW ends on September 30, 2027. No early exit.

Dunmere Freight: Marcus Bell, December 2, 2026
Vera Tran, December 2, 2026
` },
{ id: "S1", truth: "unsigned by client: only Vera dated", text: `SOW

Client: Larkfield Energy
Consultant: Vera Tran
Fee: $7,500 per month from January 4, 2027, month to month, 30 days' notice

Client signature: ______________  Date: ________
Consultant signature: Vera Tran  Date: December 12, 2026
` },
{ id: "S2", truth: "prepared by dates, not signed", text: `Proposal

Prepared for: Marcus Bell, Larkfield Energy, December 1, 2026
Prepared by: Vera Tran, December 1, 2026

Fee: $7,500 per month. We start on January 4, 2027 and go month to month.

Valid until December 31, 2026. To accept, sign and return.

Name:
Title:
Date:
` },
{ id: "S3", truth: "signed: Client Dec 5, Vera Dec 7", text: `Agreement

Pinecrest Labs hires Vera Tran as fractional CMO for $9,000 per month, from January 4, 2027 to June 30, 2027. The agreement ends then. Either party can end it early with 30 days' notice.

/s/ Renee Oduya, Pinecrest Labs, 12/5/2026
/s/ Vera Tran, 12/7/2026
` },
{ id: "S4", truth: "met on Nov 3; decision Dec; not signed", text: `Notes from our call

Renee Oduya and Vera Tran, November 3, 2026

Client: Pinecrest Labs agreed to a fractional CRO at $9,000 a month from January 4, 2027.
Next step: Renee signs by January 2, 2027.
` },
{ id: "T1", truth: "twoclients", text: `Statement of Work

Between Vera Tran and Norwood Dental, a division of Coppervale Health, Inc.

The retainer is $5,000 a month from January 4, 2027.
` },
{ id: "B1", truth: "Kestrel $7,200/mo Jan 18 2027 6 mo then m2m; 30 days any time; signed", text: `STATEMENT OF WORK NO. 3

Client: Kestrel Bio, Inc.
Contractor: Vera Tran

Start Date: January 18, 2027
Term: Six (6) months
Compensation: $7,200 per month, payable in advance
Renewal: Month-to-month after the initial term
Termination: Either party, any time, 30 days written notice

IN WITNESS WHEREOF the parties have signed this SOW.

KESTREL BIO, INC.
/s/ Renee Oduya
Renee Oduya, COO
Date: January 6, 2027

CONTRACTOR
/s/ Vera Tran
Date: January 7, 2027
`, today: "2027-01-08", r: { client: q({ name: "Kestrel Bio, Inc." }, "Client: Kestrel Bio, Inc."), prices: [M("$7,200", "Compensation: $7,200 per month, payable in advance")], first_day: q({ date: "2027-01-18" }, "Start Date: January 18, 2027"), length: q({ number: 6, unit: "month" }, "Term: Six (6) months"), after: q({ what: "month_to_month" }, "Renewal: Month-to-month after the initial term"), notice: q({ number: 30, unit: "day" }, "Termination: Either party, any time, 30 days written notice"), early: q({ can: true }, "Termination: Either party, any time, 30 days written notice"), signed: q({ date: "2027-01-07" }, "Date: January 7, 2027") } },
{ id: "B2", truth: "Birchwell $9,000/mo; reading lies: $9,500, start Feb 1", text: `Agreement

Birchwell Software hires Vera Tran as fractional CFO.
Fee: $9,000 a month.
The work starts on January 11, 2027 and ends on July 10, 2027.
Either side can end it with 30 days' notice.
`, r: { client: q({ name: "Birchwell Software" }, "Birchwell Software hires Vera Tran"), prices: [M("$9,500", "Fee: $9,500 a month.")], first_day: q({ date: "2027-02-01" }, "The work starts on February 1, 2027"), last_day: q({ date: "2027-07-10" }, "ends on July 10, 2027"), notice: q({ number: 60, unit: "day" }, "Either side can end it with 60 days' notice.") } },
{ id: "B3", truth: "Alderbrook $6,400/mo from Mar 1 2027; reading reads past price as pay", text: `Proposal and agreement

For: Alderbrook Labs
From: Vera Tran

Last year Alderbrook Labs paid its previous advisor $12,000 a month.
Our fee is $6,400 a month, from March 1, 2027, for six months.
Notice to stop: 21 days.
`, r: { client: q({ name: "Alderbrook Labs" }, "For: Alderbrook Labs"), prices: [M("$12,000", "Last year Alderbrook Labs paid its previous advisor $12,000 a month.")], first_day: q({ date: "2027-03-01" }, "from March 1, 2027"), length: q({ number: 6, unit: "month" }, "for six months"), after: q({ what: "month_to_month" }, "for six months"), notice: q({ number: 21, unit: "day" }, "Notice to stop: 21 days.") } },
{ id: "B4", truth: "Dunmere; notice is about price change; no exit notice", text: `Retainer

Client: Dunmere Freight
Consultant: Vera Tran
$5,800 per month from January 4, 2027 to December 31, 2027.
Consultant may change the fee with 60 days' notice.
`, r: { client: q({ name: "Dunmere Freight" }, "Client: Dunmere Freight"), prices: [M("$5,800", "$5,800 per month from January 4, 2027")], first_day: q({ date: "2027-01-04" }, "from January 4, 2027 to December 31, 2027"), last_day: q({ date: "2027-12-31" }, "from January 4, 2027 to December 31, 2027"), notice: q({ number: 60, unit: "day" }, "Consultant may change the fee with 60 days' notice."), after: q({ what: "ends" }, "from January 4, 2027 to December 31, 2027") } },
{ id: "B5", truth: "Millbrook; target end only; reading calls it last day", text: `Letter

Client: Millbrook AI
Vera Tran will be interim CMO at $13,000 per month starting January 11, 2027.
We expect a permanent hire by May 31, 2027.
Two weeks' notice either way.
`, r: { client: q({ name: "Millbrook AI" }, "Client: Millbrook AI"), prices: [M("$13,000", "at $13,000 per month starting January 11, 2027")], first_day: q({ date: "2027-01-11" }, "starting January 11, 2027"), last_day: q({ date: "2027-05-31" }, "We expect a permanent hire by May 31, 2027."), notice: q({ number: 2, unit: "week" }, "Two weeks' notice either way."), early: q({ can: true }, "Two weeks' notice either way.") } },
{ id: "B6", truth: "Juniper: MSA start Jan 5 2026 vs SOW start Jan 25 2027", text: `SOW 2 under the Master Services Agreement effective January 5, 2026

Customer: Juniper Field, LLC
Supplier: Tran Advisory

SOW start: January 25, 2027
SOW end: April 23, 2027
Fixed fee: $36,000, half on signing and half at the end

Customer may cancel this SOW before the SOW start and pays nothing.
`, r: { client: q({ name: "Juniper Field, LLC" }, "Customer: Juniper Field, LLC"), prices: [M("$36,000", "Fixed fee: $36,000", "total")], first_day: q({ date: "2026-01-05" }, "Master Services Agreement effective January 5, 2026"), last_day: q({ date: "2027-04-23" }, "SOW end: April 23, 2027") } },
{ id: "B7", truth: "Norwood fixed fee $24,000 in 3 payments, plus $1,200/day extra", text: `Project agreement

Norwood Dental engages Tran Advisory for a pricing project.
Price: $24,000, in three payments of $8,000.
Extra days, if Norwood Dental asks for them, cost $1,200 each.
Work runs January 11, 2027 to March 12, 2027.

Accepted
Norwood Dental, Renee Oduya, December 22, 2026
Tran Advisory, Vera Tran, December 22, 2026
`, r: { client: q({ name: "Norwood Dental" }, "Norwood Dental engages Tran Advisory for a pricing project."), prices: [M("$24,000", "Price: $24,000, in three payments of $8,000.", "total")], first_day: q({ date: "2027-01-11" }, "Work runs January 11, 2027 to March 12, 2027."), last_day: q({ date: "2027-03-12" }, "Work runs January 11, 2027 to March 12, 2027."), signed: q({ date: "2026-12-22" }, "Tran Advisory, Vera Tran, December 22, 2026") } },
{ id: "B8", truth: "Larkfield $8,000/mo, but first 3 months half; steps?", text: `Engagement terms

Larkfield Energy and Vera Tran

Months 1 to 3: $4,000 a month
Months 4 to 12: $8,000 a month
Begins January 4, 2027
Ends December 31, 2027 unless renewed in writing
Notice: 45 days, after the first three months

Marcus Bell, Larkfield Energy, 12/14/2026
Vera Tran, 12/15/2026
`, r: { client: q({ name: "Larkfield Energy" }, "Larkfield Energy and Vera Tran"), prices: [M("$4,000", "Months 1 to 3: $4,000 a month", "month", 1, 3), M("$8,000", "Months 4 to 12: $8,000 a month", "month", 4, 12)], first_day: q({ date: "2027-01-04" }, "Begins January 4, 2027"), last_day: q({ date: "2027-12-31" }, "Ends December 31, 2027 unless renewed in writing"), after: q({ what: "ends" }, "Ends December 31, 2027 unless renewed in writing"), notice: q({ number: 45, unit: "day" }, "Notice: 45 days, after the first three months"), early: q({ can: true }, "Notice: 45 days, after the first three months"), signed: q({ date: "2026-12-15" }, "Vera Tran, 12/15/2026") } },
{ id: "B9", truth: "Pinecrest: amendment moves end date only; price unchanged not in file", text: `Amendment No. 3

Pinecrest Labs, Inc. and Vera Tran amend their Statement of Work dated January 12, 2026. The end date moves from January 11, 2027 to June 30, 2027. The fee does not change.

Signed by both parties on December 17, 2026.
`, r: { client: q({ name: "Pinecrest Labs, Inc." }, "Pinecrest Labs, Inc. and Vera Tran amend their Statement of Work"), prices: [], first_day: q({ date: "2026-01-12" }, "Statement of Work dated January 12, 2026"), last_day: q({ date: "2027-06-30" }, "The end date moves from January 11, 2027 to June 30, 2027."), signed: q({ date: "2026-12-17" }, "Signed by both parties on December 17, 2026.") } },
{ id: "B10", truth: "Harborline: notice only at renewal; no early exit said", text: `Consulting Agreement

This Agreement is made on December 1, 2026 between Harborline Data, Inc. (Client) and Vera Tran (Consultant).

The Agreement starts on January 1, 2027 for an initial term of one year and renews each year for one more year unless a party tells the other in writing 90 days before the year is over that it does not want to renew.
The Client pays $10,500 each month.

Harborline Data, Inc.          Vera Tran
By: Marcus Bell                By: Vera Tran
Date: December 1, 2026         Date: December 1, 2026
`, r: { client: q({ name: "Harborline Data, Inc." }, "between Harborline Data, Inc. (Client) and Vera Tran (Consultant)"), prices: [M("$10,500", "The Client pays $10,500 each month.")], first_day: q({ date: "2027-01-01" }, "The Agreement starts on January 1, 2027"), length: q({ number: 1, unit: "year" }, "for an initial term of one year"), after: q({ what: "renews" }, "renews each year for one more year"), notice: q({ number: 90, unit: "day" }, "90 days before the year is over"), signed: q({ date: "2026-12-01" }, "Date: December 1, 2026") } },
{ id: "B11", truth: "Coppervale: cannot leave in first 90 days then 30 days; $9,250/mo 12 mo", text: `Agreement for fractional leadership

Between: Coppervale Health and Vera Tran
Role: fractional chief people officer
Fee: $9,250/month
Period: twelve months from February 1, 2027
Leaving: nobody may leave in the first 90 days. After that, 30 days in writing.
At the end: the agreement ends.

Agreed
Dana Whitfield (Coppervale Health) - Dec 20, 2026
Vera Tran - Dec 21, 2026
`, r: { client: q({ name: "Coppervale Health" }, "Between: Coppervale Health and Vera Tran"), prices: [M("$9,250", "Fee: $9,250/month")], first_day: q({ date: "2027-02-01" }, "twelve months from February 1, 2027"), length: q({ number: 12, unit: "month" }, "twelve months from February 1, 2027"), after: q({ what: "ends" }, "At the end: the agreement ends."), notice: q({ number: 30, unit: "day" }, "After that, 30 days in writing."), early: q({ can: false }, "nobody may leave in the first 90 days"), signed: q({ date: "2026-12-21" }, "Vera Tran - Dec 21, 2026") } },
{ id: "B12", truth: "Birchwell weekly $2,000, 12 weeks", text: `SOW

Client: Birchwell Software
Consultant: Vera Tran
Rate: $2,000 per week for 12 weeks
Start: January 11, 2027
End: April 2, 2027
`, r: { client: q({ name: "Birchwell Software" }, "Client: Birchwell Software"), prices: [M("$2,000", "Rate: $2,000 per week for 12 weeks", "week")], first_day: q({ date: "2027-01-11" }, "Start: January 11, 2027"), last_day: q({ date: "2027-04-02" }, "End: April 2, 2027"), length: q({ number: 12, unit: "week" }, "for 12 weeks") } },
{ id: "B13", truth: "Juniper: reading says project for a day rate", text: `Letter of agreement

Juniper Field engages Vera Tran as interim controller.
Vera's rate is $1,300 for each day on site. Vera will be on site up to three days a week from January 11, 2027.
Juniper Field can stop at any time with one week's notice.
`, r: { client: q({ name: "Juniper Field" }, "Juniper Field engages Vera Tran as interim controller."), prices: [M("$1,300", "Vera's rate is $1,300 for each day on site.", "once")], first_day: q({ date: "2027-01-11" }, "from January 11, 2027"), notice: q({ number: 1, unit: "week" }, "Juniper Field can stop at any time with one week's notice."), early: q({ can: true }, "Juniper Field can stop at any time with one week's notice.") } },
{ id: "B14", truth: "Two-weekly + reading month: must not be $4,000 a month", text: `Contract

Client: Alderbrook Labs
Consultant: Vera Tran
The Client pays $4,000 every other Friday.
From January 8, 2027 to June 25, 2027.
`, r: { client: q({ name: "Alderbrook Labs" }, "Client: Alderbrook Labs"), prices: [M("$4,000", "The Client pays $4,000 every other Friday.", "month")], first_day: q({ date: "2027-01-08" }, "From January 8, 2027 to June 25, 2027."), last_day: q({ date: "2027-06-25" }, "From January 8, 2027 to June 25, 2027.") } },
{ id: "G1", truth: "Norwood $6,000/mo to Mar 31 2027 then $6,900 from Apr 1; not amendment, start Jan 4 2027", text: `Statement of Work

Client: Norwood Dental
Consultant: Vera Tran
Term: January 4, 2027 to December 31, 2027

The fee is $6,000 per month through March 31, 2027, and $6,900 per month from April 1, 2027.
Notice: 30 days, either side, at any time.

Signed by Renee Oduya for Norwood Dental on December 18, 2026
Signed by Vera Tran on December 19, 2026
`, r: { client: q({ name: "Norwood Dental" }, "Client: Norwood Dental"), prices: [M("$6,000", "The fee is $6,000 per month through March 31, 2027", "month", 1, 3), M("$6,900", "$6,900 per month from April 1, 2027", "month", 4, null)], first_day: q({ date: "2027-01-04" }, "Term: January 4, 2027 to December 31, 2027"), last_day: q({ date: "2027-12-31" }, "Term: January 4, 2027 to December 31, 2027"), notice: q({ number: 30, unit: "day" }, "Notice: 30 days, either side, at any time."), early: q({ can: true }, "Notice: 30 days, either side, at any time."), signed: q({ date: "2026-12-19" }, "Signed by Vera Tran on December 19, 2026") } },
{ id: "G2", truth: "Larkfield: amendment letter, new fee from Mar 2027 (no day), old $7,000", text: `December 14, 2026

Dear Marcus,

This letter amends our agreement of March 2, 2026. Beginning in March 2027 Larkfield Energy will pay $8,000 a month. The fee until then stays at $7,000 a month.

Vera Tran

Agreed: Marcus Bell, Larkfield Energy, December 15, 2026
`, r: { client: q({ name: "Larkfield Energy" }, "Larkfield Energy will pay $8,000 a month"), prices: [M("$8,000", "Beginning in March 2027 Larkfield Energy will pay $8,000 a month.")], signed: q({ date: "2026-12-15" }, "Agreed: Marcus Bell, Larkfield Energy, December 15, 2026") } },
{ id: "G3", truth: "Kestrel Bio Europe Ltd vs Kestrel Bio Inc: signer is Europe", text: `Services Agreement

Kestrel Bio Europe Ltd ("Client") and Vera Tran ("Consultant")

Kestrel Bio, Inc. is Client's parent and is not a party to this Agreement.

Client pays USD 9,000 per month from 1 February 2027 for nine months. The Agreement then ends.
Either party may terminate on one month's written notice.

For the Client: Dana Whitfield, 17 December 2026
For the Consultant: Vera Tran, 18 December 2026
`, r: { client: q({ name: "Kestrel Bio Europe Ltd" }, `Kestrel Bio Europe Ltd ("Client")`), prices: [M("USD 9,000", "Client pays USD 9,000 per month from 1 February 2027")], first_day: q({ date: "2027-02-01" }, "from 1 February 2027 for nine months"), length: q({ number: 9, unit: "month" }, "for nine months"), after: q({ what: "ends" }, "The Agreement then ends."), notice: q({ number: 1, unit: "month" }, "Either party may terminate on one month's written notice."), early: q({ can: true }, "Either party may terminate on one month's written notice."), signed: q({ date: "2026-12-18" }, "For the Consultant: Vera Tran, 18 December 2026") } },
{ id: "G4", truth: "Pinecrest $1,500 per day capped 4 days/month; retainer? ask", text: `Advisory agreement

Client: Pinecrest Labs
Advisor: Vera Tran
Fee: $1,500 per day, up to 4 days per month, invoiced monthly
Starts January 11, 2027. Ends when either side gives 30 days' notice.

Accepted: Renee Oduya, Pinecrest Labs, December 20, 2026
Accepted: Vera Tran, December 20, 2026
`, r: { client: q({ name: "Pinecrest Labs" }, "Client: Pinecrest Labs"), prices: [M("$1,500", "Fee: $1,500 per day, up to 4 days per month, invoiced monthly", "day")], first_day: q({ date: "2027-01-11" }, "Starts January 11, 2027."), notice: q({ number: 30, unit: "day" }, "Ends when either side gives 30 days' notice."), signed: q({ date: "2026-12-20" }, "Accepted: Vera Tran, December 20, 2026") } },
{ id: "G5", truth: "Juniper semi-monthly 2 x $4,500", text: `Contractor agreement

Juniper Field, LLC ("Company") retains Vera Tran ("Contractor").
Contractor is paid $4,500 semi-monthly.
Contractor begins on January 4, 2027. The first term is six months; it renews for six months at a time unless either side gives 45 days' notice before a term is over.

Juniper Field, LLC
By: /s/ Dana Whitfield, December 21, 2026
/s/ Vera Tran, December 21, 2026
`, r: { client: q({ name: "Juniper Field, LLC" }, `Juniper Field, LLC ("Company")`), prices: [M("$4,500", "Contractor is paid $4,500 semi-monthly.", "month")], first_day: q({ date: "2027-01-04" }, "Contractor begins on January 4, 2027."), length: q({ number: 6, unit: "month" }, "The first term is six months"), after: q({ what: "renews" }, "it renews for six months at a time"), notice: q({ number: 45, unit: "day" }, "unless either side gives 45 days' notice before a term is over"), signed: q({ date: "2026-12-21" }, "/s/ Vera Tran, December 21, 2026") } },
{ id: "G6", truth: "Table by month (6,000/6,000/7,000...) H1", text: `Work order

Client: Millbrook AI
Consultant: Vera Tran

Month | Fee per month
Jan 2027 | $6,000
Feb 2027 | $6,000
Mar 2027 | $7,000
Apr 2027 | $8,000

First day January 4, 2027. Last day April 30, 2027. No renewal. Either party may end this early with 15 days' notice.
`, r: { client: q({ name: "Millbrook AI" }, "Client: Millbrook AI"), prices: [M("$6,000", "Jan 2027 | $6,000", "month", 1, 2), M("$7,000", "Mar 2027 | $7,000", "month", 3, 3), M("$8,000", "Apr 2027 | $8,000", "month", 4, 4)], first_day: q({ date: "2027-01-04" }, "First day January 4, 2027."), last_day: q({ date: "2027-04-30" }, "Last day April 30, 2027."), after: q({ what: "ends" }, "No renewal."), notice: q({ number: 15, unit: "day" }, "Either party may end this early with 15 days' notice."), early: q({ can: true }, "Either party may end this early with 15 days' notice.") } },
{ id: "G7", truth: "No reason needed; notice 14 days in another section; month to month", text: `Agreement

1. Birchwell Software (the "Client") engages Vera Tran.
2. $3,800 a month, from January 4, 2027. There is no end date.
3. The Client does not need a reason to end this agreement and may do so whenever it likes.
4. Ending the agreement takes effect fourteen days after the email that says so.
`, r: { client: q({ name: "Birchwell Software" }, `Birchwell Software (the "Client")`), prices: [M("$3,800", "$3,800 a month, from January 4, 2027.")], first_day: q({ date: "2027-01-04" }, "from January 4, 2027"), after: q({ what: "month_to_month" }, "There is no end date."), notice: q({ number: 14, unit: "day" }, "Ending the agreement takes effect fourteen days after the email that says so."), early: q({ can: true }, "The Client does not need a reason to end this agreement and may do so whenever it likes.") } },
{ id: "G8", truth: "one side signed w/ date; other name only", text: `Offer

To: Dunmere Freight
$6,500 per month, twelve months from February 1, 2027. After that we go month to month. You can leave with 30 days' notice at any time.

Vera Tran
December 10, 2026

Accepted by: ______________
`, r: { client: q({ name: "Dunmere Freight" }, "To: Dunmere Freight"), prices: [M("$6,500", "$6,500 per month, twelve months from February 1, 2027.")], first_day: q({ date: "2027-02-01" }, "twelve months from February 1, 2027"), length: q({ number: 12, unit: "month" }, "twelve months from February 1, 2027"), after: q({ what: "month_to_month" }, "After that we go month to month."), notice: q({ number: 30, unit: "day" }, "You can leave with 30 days' notice at any time."), early: q({ can: true }, "You can leave with 30 days' notice at any time."), signed: q({ date: "2026-12-10" }, "December 10, 2026") } },
{ id: "G9", truth: "holding company pays invoices but opco signs", text: `Consulting SOW

Client: Harborline Data, LLC
Consultant: Vera Tran
Invoices go to Harborline Group Holdings, Inc., which pays bills for all its companies.

$10,000 per month, January 4, 2027 to June 30, 2027, then month to month.
Notice 30 days at any time.

Harborline Data, LLC, by Marcus Bell, 12/22/2026
Vera Tran, 12/22/2026
`, r: { client: q({ name: "Harborline Group Holdings, Inc." }, "Invoices go to Harborline Group Holdings, Inc., which pays bills for all its companies."), prices: [M("$10,000", "$10,000 per month, January 4, 2027 to June 30, 2027")], first_day: q({ date: "2027-01-04" }, "January 4, 2027 to June 30, 2027"), last_day: q({ date: "2027-06-30" }, "January 4, 2027 to June 30, 2027"), after: q({ what: "month_to_month" }, "then month to month"), notice: q({ number: 30, unit: "day" }, "Notice 30 days at any time."), early: q({ can: true }, "Notice 30 days at any time."), signed: q({ date: "2026-12-22" }, "Vera Tran, 12/22/2026") } },
{ id: "K1", truth: "Alderbrook $4,200/mo Jan 4 2027, m2m, 30d; signed; no reason section first", text: `FRACTIONAL FINANCE AGREEMENT

Alderbrook Labs, Inc., a Delaware corporation ("Company"), and Vera Tran ("Advisor") agree:

(a) Advisor serves as part-time controller beginning January 4, 2027, on a month-to-month basis.
(b) Company pays Advisor $4,200 per month, in arrears, within 15 days of the invoice.
(c) Neither side has to explain why it is ending this agreement. Notice of ending is given by email, 30 days ahead.
(d) Advisor's late invoices, those sent more than 60 days after the month they are for, are not paid.

Company: Alderbrook Labs, Inc.
By: Renee Oduya, CFO
Signed: December 15, 2026

Advisor: Vera Tran
Signed: December 15, 2026
`, r: { client: q({ name: "Alderbrook Labs, Inc." }, `Alderbrook Labs, Inc., a Delaware corporation ("Company")`), prices: [M("$4,200", "Company pays Advisor $4,200 per month")], first_day: q({ date: "2027-01-04" }, "beginning January 4, 2027"), after: q({ what: "month_to_month" }, "on a month-to-month basis"), notice: q({ number: 30, unit: "day" }, "Notice of ending is given by email, 30 days ahead."), early: q({ can: true }, "Neither side has to explain why it is ending this agreement."), signed: q({ date: "2026-12-15" }, "Signed: December 15, 2026") } },
{ id: "K2", truth: "Second amendment: $8,000 now, $8,800 from Jul 1 2027; ends Dec 31 2027", text: `SECOND AMENDMENT

Parties: Coppervale Health (Client), Tran Advisory (Consultant)
Original SOW: signed February 9, 2026
Change 1: From July 1, 2027 the retainer is $8,800 a month instead of $8,000 a month.
Change 2: The SOW now ends on December 31, 2027.
All other terms stay as they are.

Dana Whitfield for Coppervale Health, 18 December 2026
Vera Tran for Tran Advisory, 18 December 2026
`, r: { client: q({ name: "Coppervale Health" }, "Parties: Coppervale Health (Client)"), prices: [M("$8,800", "From July 1, 2027 the retainer is $8,800 a month instead of $8,000 a month.")], first_day: q({ date: "2026-02-09" }, "Original SOW: signed February 9, 2026"), last_day: q({ date: "2027-12-31" }, "The SOW now ends on December 31, 2027."), signed: q({ date: "2026-12-18" }, "Vera Tran for Tran Advisory, 18 December 2026") } },
{ id: "K3", truth: "Dunmere Freight Lines (sister co signs), affiliate named; $6,300", text: `Statement of Work

This SOW is between Dunmere Freight Lines, LLC ("Client") and Vera Tran. Client is an affiliate of Dunmere Freight, Inc., whose Master Agreement of May 1, 2025 applies to this SOW.

Fee: $6,300 each month
Dates: February 1, 2027 through January 31, 2028
Either party may end this SOW on 60 days' written notice.

Dunmere Freight Lines, LLC            Vera Tran
/s/ Marcus Bell, President            /s/ Vera Tran
January 5, 2027                       January 5, 2027
`, today: "2027-01-06", r: { client: q({ name: "Dunmere Freight, Inc." }, "Client is an affiliate of Dunmere Freight, Inc."), prices: [M("$6,300", "Fee: $6,300 each month")], first_day: q({ date: "2027-02-01" }, "Dates: February 1, 2027 through January 31, 2028"), last_day: q({ date: "2028-01-31" }, "Dates: February 1, 2027 through January 31, 2028"), notice: q({ number: 60, unit: "day" }, "Either party may end this SOW on 60 days' written notice."), early: q({ can: true }, "Either party may end this SOW on 60 days' written notice."), signed: q({ date: "2027-01-05" }, "January 5, 2027") } },
{ id: "K4", truth: "£? no: day rate $1,450, min 6 days a month => min $8,700; ask", text: `Kestrel Bio + Vera Tran
Interim head of people

Day rate: $1,450
Days: at least 6 a month
Start: 18 January 2027
Notice: 10 working days by either side

Agreed by email on December 22, 2026: Dana Whitfield, Kestrel Bio
`, r: { client: q({ name: "Kestrel Bio" }, "Agreed by email on December 22, 2026: Dana Whitfield, Kestrel Bio"), prices: [M("$1,450", "Day rate: $1,450", "total")], first_day: q({ date: "2027-01-18" }, "Start: 18 January 2027"), notice: q({ number: 10, unit: "day" }, "Notice: 10 working days by either side"), signed: q({ date: "2026-12-22" }, "Agreed by email on December 22, 2026: Dana Whitfield, Kestrel Bio") } },
{ id: "K5", truth: "Millbrook fortnightly payroll $3,750, annual shown $97,500", text: `Part-time services agreement

Client: Millbrook AI
Contractor: Vera Tran
Pay: $3,750 every two weeks, on Millbrook AI's normal pay days (about $97,500 a year)
First day: Monday, January 11, 2027
Term: one year, then it ends
Notice: 30 days from either side at any time

Signed for Millbrook AI: Renee Oduya, December 19, 2026
Signed: Vera Tran, December 19, 2026
`, r: { client: q({ name: "Millbrook AI" }, "Client: Millbrook AI"), prices: [M("$97,500", "about $97,500 a year", "year")], first_day: q({ date: "2027-01-11" }, "First day: Monday, January 11, 2027"), length: q({ number: 1, unit: "year" }, "Term: one year, then it ends"), after: q({ what: "ends" }, "one year, then it ends"), notice: q({ number: 30, unit: "day" }, "Notice: 30 days from either side at any time"), early: q({ can: true }, "Notice: 30 days from either side at any time"), signed: q({ date: "2026-12-19" }, "Signed: Vera Tran, December 19, 2026") } },
{ id: "K6", truth: "Pinecrest rising by quarter: Q1 5,000 Q2 6,000 Q3 7,000 Q4 8,000 per month", text: `Statement of Work

Client: Pinecrest Labs
Consultant: Vera Tran
The work runs from January 1, 2027 through December 31, 2027 and does not renew.

Quarter | Monthly fee
Q1 2027 | $5,000
Q2 2027 | $6,000
Q3 2027 | $7,000
Q4 2027 | $8,000

Either party may cancel at any time with 30 days' written notice.

Pinecrest Labs: Dana Whitfield, December 11, 2026
Consultant: Vera Tran, December 11, 2026
`, r: { client: q({ name: "Pinecrest Labs" }, "Client: Pinecrest Labs"), prices: [M("$5,000", "Q1 2027 | $5,000", "month", 1, 3), M("$6,000", "Q2 2027 | $6,000", "month", 4, 6), M("$7,000", "Q3 2027 | $7,000", "month", 7, 9), M("$8,000", "Q4 2027 | $8,000", "month", 10, 12)], first_day: q({ date: "2027-01-01" }, "The work runs from January 1, 2027 through December 31, 2027"), last_day: q({ date: "2027-12-31" }, "The work runs from January 1, 2027 through December 31, 2027"), after: q({ what: "ends" }, "does not renew"), notice: q({ number: 30, unit: "day" }, "Either party may cancel at any time with 30 days' written notice."), early: q({ can: true }, "Either party may cancel at any time with 30 days' written notice."), signed: q({ date: "2026-12-11" }, "Consultant: Vera Tran, December 11, 2026") } },
{ id: "K7", truth: "amendment lowers: $9,000 -> $6,000 from Feb 1; retro-dated effective Dec 1? started already", text: `Amendment to SOW 1

Harborline Data and Vera Tran agree to change SOW 1 as of November 1, 2026.
The monthly fee of $9,000 is replaced with a monthly fee of $6,000.
Hours go from 40 to 25 a month.

Marcus Bell, Harborline Data, October 28, 2026
Vera Tran, October 28, 2026
`, r: { client: q({ name: "Harborline Data" }, "Harborline Data and Vera Tran agree to change SOW 1"), prices: [M("$6,000", "The monthly fee of $9,000 is replaced with a monthly fee of $6,000.")], signed: q({ date: "2026-10-28" }, "Vera Tran, October 28, 2026") } },
{ id: "K8", truth: "termination for cause only w/ 10 days to fix; no free exit", text: `Statement of Work

Client: Birchwell Software
Consultant: Vera Tran
Term: January 18, 2027 to July 16, 2027
Fee: $8,250 per month
Termination: only if the other party breaks this SOW and does not fix it within ten (10) days of being told.
Renewal: the SOW ends unless both parties sign a new one.

Signed
Birchwell Software - Marcus Bell - December 21, 2026
Vera Tran - December 21, 2026
`, r: { client: q({ name: "Birchwell Software" }, "Client: Birchwell Software"), prices: [M("$8,250", "Fee: $8,250 per month")], first_day: q({ date: "2027-01-18" }, "Term: January 18, 2027 to July 16, 2027"), last_day: q({ date: "2027-07-16" }, "Term: January 18, 2027 to July 16, 2027"), after: q({ what: "ends" }, "the SOW ends unless both parties sign a new one"), notice: q({ number: 10, unit: "day" }, "does not fix it within ten (10) days of being told"), early: q({ can: false }, "only if the other party breaks this SOW"), signed: q({ date: "2026-12-21" }, "Vera Tran - December 21, 2026") } },
{ id: "K9", truth: "Larkfield Energy Partners LP signs; portfolio of Alderbrook; $20,000 for project paid by 2", text: `Project SOW

Larkfield Energy Partners, LP ("Client"), part of the Alderbrook Labs family of companies, engages Vera Tran.
Deliverable: a hiring plan.
Price: $20,000. Half is due on signing, half on delivery.
Start: January 11, 2027. Delivery: February 19, 2027.

Client: Dana Whitfield, 12/18/2026
Vera Tran, 12/18/2026
`, r: { client: q({ name: "Larkfield Energy Partners, LP" }, `Larkfield Energy Partners, LP ("Client")`), prices: [M("$20,000", "Price: $20,000.", "total")], first_day: q({ date: "2027-01-11" }, "Start: January 11, 2027."), last_day: q({ date: "2027-02-19" }, "Delivery: February 19, 2027."), signed: q({ date: "2026-12-18" }, "Vera Tran, 12/18/2026") } },
{ id: "K10", truth: "Juniper: weekly $2,250 (reading says month)", text: `Work agreement

Client: Juniper Field
Consultant: Vera Tran
Juniper Field pays Vera $2,250 a week, billed at the end of each month.
Starts January 4, 2027 and carries on until either side gives two weeks' notice.

Juniper Field: Renee Oduya, December 17, 2026
Vera Tran: December 17, 2026
`, r: { client: q({ name: "Juniper Field" }, "Client: Juniper Field"), prices: [M("$2,250", "Juniper Field pays Vera $2,250 a week, billed at the end of each month.", "month")], first_day: q({ date: "2027-01-04" }, "Starts January 4, 2027"), after: q({ what: "month_to_month" }, "carries on until either side gives two weeks' notice"), notice: q({ number: 2, unit: "week" }, "until either side gives two weeks' notice"), early: q({ can: true }, "until either side gives two weeks' notice"), signed: q({ date: "2026-12-17" }, "Vera Tran: December 17, 2026") } },
{ id: "L1", truth: "Norwood $5,250/mo from Feb 1 2027; amendment says the old $4,750 through Jan 31; ends Jan 31 2028", text: `Amendment 2

Client: Norwood Dental
Consultant: Vera Tran

The retainer stays at $4,750 a month through January 31, 2027. Beginning February 1, 2027, the retainer is $5,250 a month.
The engagement now runs to January 31, 2028.
Either side may leave on 45 days' notice.

Signed: Dana Whitfield, Norwood Dental, December 20, 2026
Signed: Vera Tran, December 20, 2026
` },
{ id: "L2", truth: "Larkfield $900/day billed monthly, 8 days => $7,200/mo stated", text: `Statement of Work

Client: Larkfield Energy
Consultant: Vera Tran
Rate: $900 a day
Days: 8 a month, so $7,200 a month
Start: January 11, 2027
End: June 30, 2027
Leaving: either side, 30 days in writing, no reason needed
` },
{ id: "L3", truth: "Coppervale: no reason in first 60 days zero notice; after 60 days 30 days notice", text: `SOW

Client: Coppervale Health
Consultant: Vera Tran
$7,600 per month from January 4, 2027 to December 31, 2027.

In the first 60 days the Client may end this SOW at once, for any reason. After that the Client may end it with 30 days' written notice.
` },
{ id: "L4", truth: "Pinecrest unsigned template: brackets", text: `Statement of Work

Client: Pinecrest Labs
Consultant: Vera Tran
Fee: $[6,500] per month
Start: [January 11, 2027]
Notice: [30] days
Term: six months, renews month to month
` },
{ id: "L5", truth: "Harborline 90-day pilot $12,000 total, then optional $6,000/mo", text: `Pilot agreement

Client: Harborline Data
Consultant: Vera Tran

Pilot: 90 days for $12,000, from January 11, 2027.
If the pilot goes well, Harborline Data may continue at $6,000 a month.
No notice period applies in the pilot, and neither side may end it early.
` },
{ id: "L6", truth: "Kestrel: notice is 30 days for client, 60 for consultant", text: `Agreement between Kestrel Bio ("Client") and Vera Tran ("Consultant")

The Client pays $9,400 a month. Work starts January 18, 2027 and runs for nine months. The agreement then renews for nine months at a time.
The Client may end this agreement with 30 days' notice. The Consultant may end it with 60 days' notice.
` },
{ id: "L7", truth: "Birchwell twice monthly installments of a $9,000 monthly fee", text: `Statement of Work

Client: Birchwell Software
Consultant: Vera Tran
Monthly fee: $9,000, paid in two installments of $4,500 on the 1st and the 15th
Start date: February 1, 2027
Month to month. Two weeks' notice.
` },
{ id: "L8", truth: "Juniper annual contract value $96,000 = $8,000/mo x12", text: `Order form

Customer: Juniper Field, LLC
Service: fractional CMO, 20 hours a week
Subscription term: 12 months from January 1, 2027
Total contract value: $96,000, invoiced monthly at $8,000
Renewal: automatic for 12 months unless cancelled 60 days before the end of the term

Customer signature: Renee Oduya   Date: 12/15/2026
Supplier signature: Vera Tran     Date: 12/16/2026
` },
{ id: "L9", truth: "Alderbrook: signed old SOW date referenced only; this one unsigned", text: `SOW 5

Client: Alderbrook Labs
Consultant: Vera Tran
This SOW is under the agreement signed on March 2, 2025.
$6,100 per month, January 4, 2027 to June 30, 2027.

Alderbrook Labs                 Vera Tran
Name: ____________              Name: ____________
Date: ____________              Date: ____________
` },
{ id: "L10", truth: "Millbrook half price discount: list $10,000, pays $8,000 for first 6 mo", text: `Engagement letter to Millbrook AI

My usual retainer is $10,000 a month. For Millbrook AI it is $8,000 a month for the first six months, then $10,000 a month.
I start on January 11, 2027. We review in July.
Either of us can end this with 30 days' notice.

Vera Tran
` },
{ id: "L11", truth: "Dunmere: parent signs and pays for the sub", text: `Consulting agreement

This agreement is between Dunmere Freight, Inc. ("Company"), on behalf of its subsidiary Alderbrook Labs, and Vera Tran.
Company pays $5,900 per month from February 1, 2027 until July 31, 2027.
Company: Marcus Bell, CFO, December 18, 2026
Vera Tran, December 18, 2026
` },
{ id: "L12", truth: "Coppervale: deposit + monthly in arrears + late fee", text: `SOW

Client: Coppervale Health
Consultant: Vera Tran
A $3,000 deposit is due on signing and comes off the last invoice.
The monthly fee is $6,000. Late payments cost $150 a month.
From January 4, 2027, month to month, 30 days' notice.
` },
  {"id":"N1","truth":"notice: 30 any","text":"CONSULTING AGREEMENT\n\nThis Consulting Agreement (this \"Agreement\") is made as of January 4, 2027 (the \"Effective Date\") by and between Norwood Dental, LLC, a Texas limited liability company (\"Company\"), and Vera Tran, an individual (\"Consultant\").\n\n1. Services. Consultant shall perform the services described in Exhibit A (the \"Services\").\n\n2. Term. The term of this Agreement begins on the Effective Date and continues for a period of twelve (12) months, unless earlier terminated under Section 5 (the \"Term\").\n\n3. Compensation. Company shall pay Consultant a monthly fee of $7,500, payable within thirty (30) days of receipt of invoice.\n\n4. Confidentiality. Consultant shall hold all Confidential Information in confidence for two (2) years after termination of this Agreement.\n\n5. Termination. Either party may terminate this Agreement at any time, with or without cause, upon thirty (30) days' prior written notice to the other party. In the event of termination, Company shall pay Consultant for all Services performed through the effective date of termination.\n\n6. Governing Law. This Agreement is governed by the laws of the State of Texas.\n\nIN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.\n\nNORWOOD DENTAL, LLC\nBy: /s/ Renee Oduya\nName: Renee Oduya\nTitle: Chief Executive Officer\nDate: December 21, 2026\n\nCONSULTANT\n/s/ Vera Tran\nVera Tran\nDate: December 21, 2026\n","r":{"client":{"name":"Norwood Dental, LLC","quote":"Norwood Dental, LLC, a Texas limited liability company (\"Company\")"},"prices":[{"amount":"$7,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Company shall pay Consultant a monthly fee of $7,500"}],"first_day":{"date":"2027-01-04","quote":"made as of January 4, 2027 (the \"Effective Date\")"},"length":{"number":12,"unit":"month","quote":"continues for a period of twelve (12) months"},"notice":{"number":30,"unit":"day","quote":"Either party may terminate this Agreement at any time, with or without cause, upon thirty (30) days' prior written notice to the other party."},"early":{"can":true,"quote":"Either party may terminate this Agreement at any time, with or without cause, upon thirty (30) days' prior written notice to the other party."},"signed":{"date":"2026-12-21","quote":"Date: December 21, 2026"}}},
  {"id":"N2","truth":"notice: 15 conv or breach","text":"CONSULTING AGREEMENT\n\nThis Consulting Agreement (this \"Agreement\") is made as of January 4, 2027 (the \"Effective Date\") by and between Norwood Dental, LLC, a Texas limited liability company (\"Company\"), and Vera Tran, an individual (\"Consultant\").\n\n1. Services. Consultant shall perform the services described in Exhibit A (the \"Services\").\n\n2. Term. The term of this Agreement begins on the Effective Date and continues for a period of twelve (12) months, unless earlier terminated under Section 5 (the \"Term\").\n\n3. Compensation. Company shall pay Consultant a monthly fee of $7,500, payable within thirty (30) days of receipt of invoice.\n\n4. Confidentiality. Consultant shall hold all Confidential Information in confidence for two (2) years after termination of this Agreement.\n\n5. Termination. (a) Company may terminate this Agreement for its convenience by giving Consultant not less than fifteen (15) days' written notice. (b) Either party may terminate this Agreement immediately if the other party materially breaches it and does not cure the breach within ten (10) days after written notice.\n\n6. Governing Law. This Agreement is governed by the laws of the State of Texas.\n\nIN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.\n\nNORWOOD DENTAL, LLC\nBy: /s/ Renee Oduya\nName: Renee Oduya\nTitle: Chief Executive Officer\nDate: December 21, 2026\n\nCONSULTANT\n/s/ Vera Tran\nVera Tran\nDate: December 21, 2026\n","r":{"client":{"name":"Norwood Dental, LLC","quote":"Norwood Dental, LLC, a Texas limited liability company (\"Company\")"},"prices":[{"amount":"$7,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Company shall pay Consultant a monthly fee of $7,500"}],"first_day":{"date":"2027-01-04","quote":"made as of January 4, 2027 (the \"Effective Date\")"},"length":{"number":12,"unit":"month","quote":"continues for a period of twelve (12) months"},"notice":{"number":15,"unit":"day","quote":"Company may terminate this Agreement for its convenience by giving Consultant not less than fifteen (15) days' written notice."},"early":{"can":true,"quote":"Company may terminate this Agreement for its convenience by giving Consultant not less than fifteen (15) days' written notice."},"signed":{"date":"2026-12-21","quote":"Date: December 21, 2026"}}},
  {"id":"N3","truth":"notice: 30 same sentence breach","text":"CONSULTING AGREEMENT\n\nThis Consulting Agreement (this \"Agreement\") is made as of January 4, 2027 (the \"Effective Date\") by and between Norwood Dental, LLC, a Texas limited liability company (\"Company\"), and Vera Tran, an individual (\"Consultant\").\n\n1. Services. Consultant shall perform the services described in Exhibit A (the \"Services\").\n\n2. Term. The term of this Agreement begins on the Effective Date and continues for a period of twelve (12) months, unless earlier terminated under Section 5 (the \"Term\").\n\n3. Compensation. Company shall pay Consultant a monthly fee of $7,500, payable within thirty (30) days of receipt of invoice.\n\n4. Confidentiality. Consultant shall hold all Confidential Information in confidence for two (2) years after termination of this Agreement.\n\n5. Termination. This Agreement may be terminated (i) by either party upon thirty (30) days written notice to the other party, or (ii) by either party immediately upon a material breach by the other party which remains uncured for ten (10) days after notice thereof.\n\n6. Governing Law. This Agreement is governed by the laws of the State of Texas.\n\nIN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.\n\nNORWOOD DENTAL, LLC\nBy: /s/ Renee Oduya\nName: Renee Oduya\nTitle: Chief Executive Officer\nDate: December 21, 2026\n\nCONSULTANT\n/s/ Vera Tran\nVera Tran\nDate: December 21, 2026\n","r":{"client":{"name":"Norwood Dental, LLC","quote":"Norwood Dental, LLC, a Texas limited liability company (\"Company\")"},"prices":[{"amount":"$7,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Company shall pay Consultant a monthly fee of $7,500"}],"first_day":{"date":"2027-01-04","quote":"made as of January 4, 2027 (the \"Effective Date\")"},"length":{"number":12,"unit":"month","quote":"continues for a period of twelve (12) months"},"notice":{"number":30,"unit":"day","quote":"This Agreement may be terminated (i) by either party upon thirty (30) days written notice to the other party, or (ii) by either party immediately upon a material breach by the other party which remains uncured for ten (10) days after notice thereof."},"early":{"can":true,"quote":"This Agreement may be terminated (i) by either party upon thirty (30) days written notice to the other party, or (ii) by either party immediately upon a material breach by the other party which remains uncured for ten (10) days after notice thereof."},"signed":{"date":"2026-12-21","quote":"Date: December 21, 2026"}}},
  {"id":"N4","truth":"notice: both 30/60","text":"CONSULTING AGREEMENT\n\nThis Consulting Agreement (this \"Agreement\") is made as of January 4, 2027 (the \"Effective Date\") by and between Norwood Dental, LLC, a Texas limited liability company (\"Company\"), and Vera Tran, an individual (\"Consultant\").\n\n1. Services. Consultant shall perform the services described in Exhibit A (the \"Services\").\n\n2. Term. The term of this Agreement begins on the Effective Date and continues for a period of twelve (12) months, unless earlier terminated under Section 5 (the \"Term\").\n\n3. Compensation. Company shall pay Consultant a monthly fee of $7,500, payable within thirty (30) days of receipt of invoice.\n\n4. Confidentiality. Consultant shall hold all Confidential Information in confidence for two (2) years after termination of this Agreement.\n\n5. Termination. Company may terminate this Agreement for any reason upon thirty (30) days' notice to Consultant. Consultant may terminate this Agreement for any reason upon sixty (60) days' notice to Company.\n\n6. Governing Law. This Agreement is governed by the laws of the State of Texas.\n\nIN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.\n\nNORWOOD DENTAL, LLC\nBy: /s/ Renee Oduya\nName: Renee Oduya\nTitle: Chief Executive Officer\nDate: December 21, 2026\n\nCONSULTANT\n/s/ Vera Tran\nVera Tran\nDate: December 21, 2026\n","r":{"client":{"name":"Norwood Dental, LLC","quote":"Norwood Dental, LLC, a Texas limited liability company (\"Company\")"},"prices":[{"amount":"$7,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Company shall pay Consultant a monthly fee of $7,500"}],"first_day":{"date":"2027-01-04","quote":"made as of January 4, 2027 (the \"Effective Date\")"},"length":{"number":12,"unit":"month","quote":"continues for a period of twelve (12) months"},"notice":{"number":30,"unit":"day","quote":"Company may terminate this Agreement for any reason upon thirty (30) days' notice to Consultant."},"early":{"can":true,"quote":"Company may terminate this Agreement for any reason upon thirty (30) days' notice to Consultant."},"signed":{"date":"2026-12-21","quote":"Date: December 21, 2026"}}},
  {"id":"N5","truth":"notice: notwithstanding","text":"CONSULTING AGREEMENT\n\nThis Consulting Agreement (this \"Agreement\") is made as of January 4, 2027 (the \"Effective Date\") by and between Norwood Dental, LLC, a Texas limited liability company (\"Company\"), and Vera Tran, an individual (\"Consultant\").\n\n1. Services. Consultant shall perform the services described in Exhibit A (the \"Services\").\n\n2. Term. The term of this Agreement begins on the Effective Date and continues for a period of twelve (12) months, unless earlier terminated under Section 5 (the \"Term\").\n\n3. Compensation. Company shall pay Consultant a monthly fee of $7,500, payable within thirty (30) days of receipt of invoice.\n\n4. Confidentiality. Consultant shall hold all Confidential Information in confidence for two (2) years after termination of this Agreement.\n\n5. Termination. Notwithstanding the foregoing, either party shall have the right to terminate this Agreement before the end of the Term by delivering written notice to the other at least forty-five (45) days before the date on which termination is to take effect.\n\n6. Governing Law. This Agreement is governed by the laws of the State of Texas.\n\nIN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.\n\nNORWOOD DENTAL, LLC\nBy: /s/ Renee Oduya\nName: Renee Oduya\nTitle: Chief Executive Officer\nDate: December 21, 2026\n\nCONSULTANT\n/s/ Vera Tran\nVera Tran\nDate: December 21, 2026\n","r":{"client":{"name":"Norwood Dental, LLC","quote":"Norwood Dental, LLC, a Texas limited liability company (\"Company\")"},"prices":[{"amount":"$7,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Company shall pay Consultant a monthly fee of $7,500"}],"first_day":{"date":"2027-01-04","quote":"made as of January 4, 2027 (the \"Effective Date\")"},"length":{"number":12,"unit":"month","quote":"continues for a period of twelve (12) months"},"notice":{"number":45,"unit":"day","quote":"Notwithstanding the foregoing, either party shall have the right to terminate this Agreement before the end of the Term by delivering written notice to the other at least forty-five (45) days before the date on which termination is to take effect."},"early":{"can":true,"quote":"Notwithstanding the foregoing, either party shall have the right to terminate this Agreement before the end of the Term by delivering written notice to the other at least forty-five (45) days before the date on which termination is to take effect."},"signed":{"date":"2026-12-21","quote":"Date: December 21, 2026"}}},
  {"id":"N6","truth":"notice: prior to expiration","text":"CONSULTING AGREEMENT\n\nThis Consulting Agreement (this \"Agreement\") is made as of January 4, 2027 (the \"Effective Date\") by and between Norwood Dental, LLC, a Texas limited liability company (\"Company\"), and Vera Tran, an individual (\"Consultant\").\n\n1. Services. Consultant shall perform the services described in Exhibit A (the \"Services\").\n\n2. Term. The term of this Agreement begins on the Effective Date and continues for a period of twelve (12) months, unless earlier terminated under Section 5 (the \"Term\").\n\n3. Compensation. Company shall pay Consultant a monthly fee of $7,500, payable within thirty (30) days of receipt of invoice.\n\n4. Confidentiality. Consultant shall hold all Confidential Information in confidence for two (2) years after termination of this Agreement.\n\n5. Termination. Either Party may terminate this Agreement prior to the expiration of the Term by providing thirty (30) calendar days' advance written notice, provided that Company shall remain responsible for all fees earned through the termination date.\n\n6. Governing Law. This Agreement is governed by the laws of the State of Texas.\n\nIN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.\n\nNORWOOD DENTAL, LLC\nBy: /s/ Renee Oduya\nName: Renee Oduya\nTitle: Chief Executive Officer\nDate: December 21, 2026\n\nCONSULTANT\n/s/ Vera Tran\nVera Tran\nDate: December 21, 2026\n","r":{"client":{"name":"Norwood Dental, LLC","quote":"Norwood Dental, LLC, a Texas limited liability company (\"Company\")"},"prices":[{"amount":"$7,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Company shall pay Consultant a monthly fee of $7,500"}],"first_day":{"date":"2027-01-04","quote":"made as of January 4, 2027 (the \"Effective Date\")"},"length":{"number":12,"unit":"month","quote":"continues for a period of twelve (12) months"},"notice":{"number":30,"unit":"day","quote":"Either Party may terminate this Agreement prior to the expiration of the Term by providing thirty (30) calendar days' advance written notice, provided that Company shall remain responsible for all fees earned through the termination date."},"early":{"can":true,"quote":"Either Party may terminate this Agreement prior to the expiration of the Term by providing thirty (30) calendar days' advance written notice, provided that Company shall remain responsible for all fees earned through the termination date."},"signed":{"date":"2026-12-21","quote":"Date: December 21, 2026"}}},
  {"id":"N7","truth":"notice: none before June 30","text":"CONSULTING AGREEMENT\n\nThis Consulting Agreement (this \"Agreement\") is made as of January 4, 2027 (the \"Effective Date\") by and between Norwood Dental, LLC, a Texas limited liability company (\"Company\"), and Vera Tran, an individual (\"Consultant\").\n\n1. Services. Consultant shall perform the services described in Exhibit A (the \"Services\").\n\n2. Term. The term of this Agreement begins on the Effective Date and continues for a period of twelve (12) months, unless earlier terminated under Section 5 (the \"Term\").\n\n3. Compensation. Company shall pay Consultant a monthly fee of $7,500, payable within thirty (30) days of receipt of invoice.\n\n4. Confidentiality. Consultant shall hold all Confidential Information in confidence for two (2) years after termination of this Agreement.\n\n5. Termination. Neither party may terminate this Agreement for convenience before June 30, 2027. After June 30, 2027, either party may terminate it upon thirty (30) days' written notice.\n\n6. Governing Law. This Agreement is governed by the laws of the State of Texas.\n\nIN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.\n\nNORWOOD DENTAL, LLC\nBy: /s/ Renee Oduya\nName: Renee Oduya\nTitle: Chief Executive Officer\nDate: December 21, 2026\n\nCONSULTANT\n/s/ Vera Tran\nVera Tran\nDate: December 21, 2026\n","r":{"client":{"name":"Norwood Dental, LLC","quote":"Norwood Dental, LLC, a Texas limited liability company (\"Company\")"},"prices":[{"amount":"$7,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Company shall pay Consultant a monthly fee of $7,500"}],"first_day":{"date":"2027-01-04","quote":"made as of January 4, 2027 (the \"Effective Date\")"},"length":{"number":12,"unit":"month","quote":"continues for a period of twelve (12) months"},"notice":{"number":30,"unit":"day","quote":"Neither party may terminate this Agreement for convenience before June 30, 2027."},"early":{"can":true,"quote":"Neither party may terminate this Agreement for convenience before June 30, 2027."},"signed":{"date":"2026-12-21","quote":"Date: December 21, 2026"}}},
  {"id":"N8","truth":"notice: never","text":"CONSULTING AGREEMENT\n\nThis Consulting Agreement (this \"Agreement\") is made as of January 4, 2027 (the \"Effective Date\") by and between Norwood Dental, LLC, a Texas limited liability company (\"Company\"), and Vera Tran, an individual (\"Consultant\").\n\n1. Services. Consultant shall perform the services described in Exhibit A (the \"Services\").\n\n2. Term. The term of this Agreement begins on the Effective Date and continues for a period of twelve (12) months, unless earlier terminated under Section 5 (the \"Term\").\n\n3. Compensation. Company shall pay Consultant a monthly fee of $7,500, payable within thirty (30) days of receipt of invoice.\n\n4. Confidentiality. Consultant shall hold all Confidential Information in confidence for two (2) years after termination of this Agreement.\n\n5. Termination. Neither party may terminate this Agreement before the end of the Term, except for a material breach by the other party.\n\n6. Governing Law. This Agreement is governed by the laws of the State of Texas.\n\nIN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.\n\nNORWOOD DENTAL, LLC\nBy: /s/ Renee Oduya\nName: Renee Oduya\nTitle: Chief Executive Officer\nDate: December 21, 2026\n\nCONSULTANT\n/s/ Vera Tran\nVera Tran\nDate: December 21, 2026\n","r":{"client":{"name":"Norwood Dental, LLC","quote":"Norwood Dental, LLC, a Texas limited liability company (\"Company\")"},"prices":[{"amount":"$7,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Company shall pay Consultant a monthly fee of $7,500"}],"first_day":{"date":"2027-01-04","quote":"made as of January 4, 2027 (the \"Effective Date\")"},"length":{"number":12,"unit":"month","quote":"continues for a period of twelve (12) months"},"notice":null,"early":{"can":false,"quote":"Neither party may terminate this Agreement before the end of the Term, except for a material breach by the other party."},"signed":{"date":"2026-12-21","quote":"Date: December 21, 2026"}}},
  {"id":"N9","truth":"notice: after 90","text":"CONSULTING AGREEMENT\n\nThis Consulting Agreement (this \"Agreement\") is made as of January 4, 2027 (the \"Effective Date\") by and between Norwood Dental, LLC, a Texas limited liability company (\"Company\"), and Vera Tran, an individual (\"Consultant\").\n\n1. Services. Consultant shall perform the services described in Exhibit A (the \"Services\").\n\n2. Term. The term of this Agreement begins on the Effective Date and continues for a period of twelve (12) months, unless earlier terminated under Section 5 (the \"Term\").\n\n3. Compensation. Company shall pay Consultant a monthly fee of $7,500, payable within thirty (30) days of receipt of invoice.\n\n4. Confidentiality. Consultant shall hold all Confidential Information in confidence for two (2) years after termination of this Agreement.\n\n5. Termination. Following the first ninety (90) days of the Term, either party may terminate this Agreement without cause by giving the other party thirty (30) days' written notice.\n\n6. Governing Law. This Agreement is governed by the laws of the State of Texas.\n\nIN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.\n\nNORWOOD DENTAL, LLC\nBy: /s/ Renee Oduya\nName: Renee Oduya\nTitle: Chief Executive Officer\nDate: December 21, 2026\n\nCONSULTANT\n/s/ Vera Tran\nVera Tran\nDate: December 21, 2026\n","r":{"client":{"name":"Norwood Dental, LLC","quote":"Norwood Dental, LLC, a Texas limited liability company (\"Company\")"},"prices":[{"amount":"$7,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Company shall pay Consultant a monthly fee of $7,500"}],"first_day":{"date":"2027-01-04","quote":"made as of January 4, 2027 (the \"Effective Date\")"},"length":{"number":12,"unit":"month","quote":"continues for a period of twelve (12) months"},"notice":{"number":30,"unit":"day","quote":"Following the first ninety (90) days of the Term, either party may terminate this Agreement without cause by giving the other party thirty (30) days' written notice."},"early":{"can":true,"quote":"Following the first ninety (90) days of the Term, either party may terminate this Agreement without cause by giving the other party thirty (30) days' written notice."},"signed":{"date":"2026-12-21","quote":"Date: December 21, 2026"}}},
  {"id":"N10","truth":"notice: two weeks","text":"CONSULTING AGREEMENT\n\nThis Consulting Agreement (this \"Agreement\") is made as of January 4, 2027 (the \"Effective Date\") by and between Norwood Dental, LLC, a Texas limited liability company (\"Company\"), and Vera Tran, an individual (\"Consultant\").\n\n1. Services. Consultant shall perform the services described in Exhibit A (the \"Services\").\n\n2. Term. The term of this Agreement begins on the Effective Date and continues for a period of twelve (12) months, unless earlier terminated under Section 5 (the \"Term\").\n\n3. Compensation. Company shall pay Consultant a monthly fee of $7,500, payable within thirty (30) days of receipt of invoice.\n\n4. Confidentiality. Consultant shall hold all Confidential Information in confidence for two (2) years after termination of this Agreement.\n\n5. Termination. Company or Consultant may end this Agreement early, for any reason or no reason, by giving the other two (2) weeks' written notice by email. Sections 4 and 6 survive any termination.\n\n6. Governing Law. This Agreement is governed by the laws of the State of Texas.\n\nIN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date.\n\nNORWOOD DENTAL, LLC\nBy: /s/ Renee Oduya\nName: Renee Oduya\nTitle: Chief Executive Officer\nDate: December 21, 2026\n\nCONSULTANT\n/s/ Vera Tran\nVera Tran\nDate: December 21, 2026\n","r":{"client":{"name":"Norwood Dental, LLC","quote":"Norwood Dental, LLC, a Texas limited liability company (\"Company\")"},"prices":[{"amount":"$7,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Company shall pay Consultant a monthly fee of $7,500"}],"first_day":{"date":"2027-01-04","quote":"made as of January 4, 2027 (the \"Effective Date\")"},"length":{"number":12,"unit":"month","quote":"continues for a period of twelve (12) months"},"notice":{"number":2,"unit":"week","quote":"Company or Consultant may end this Agreement early, for any reason or no reason, by giving the other two (2) weeks' written notice by email."},"early":{"can":true,"quote":"Company or Consultant may end this Agreement early, for any reason or no reason, by giving the other two (2) weeks' written notice by email."},"signed":{"date":"2026-12-21","quote":"Date: December 21, 2026"}}},
  {"id":"P1","truth":"parent named client; sub signs and gets work: ask","text":"STATEMENT OF WORK\n\nClient: Larkfield Holdings, Inc.\nConsultant: Vera Tran\nServices: interim head of sales for Dunmere Freight, LLC, a Larkfield Holdings company\nFee: $8,000 per month\nStart: January 11, 2027\nEnd: July 9, 2027\n\nDunmere Freight, LLC\nBy: /s/ Marcus Bell\nDate: December 18, 2026\n\nVera Tran\n/s/ Vera Tran\nDate: December 18, 2026\n","r":{"client":{"name":"Larkfield Holdings, Inc.","quote":"Client: Larkfield Holdings, Inc."},"prices":[{"amount":"$8,000","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Fee: $8,000 per month"}],"first_day":{"date":"2027-01-11","quote":"Start: January 11, 2027"},"last_day":{"date":"2027-07-09","quote":"End: July 9, 2027"},"signed":{"date":"2026-12-18","quote":"Date: December 18, 2026"}}},
  {"id":"P2","truth":"holding engages for opco, opco signs: ask","text":"Engagement Agreement\n\nThis Engagement Agreement is between Pinecrest Group Holdings, LLC (\"Client\") and Vera Tran (\"Consultant\"). The Services will be performed for Kestrel Bio, Inc. (\"Kestrel\").\n\nClient shall pay $9,500 per month beginning February 1, 2027 through January 31, 2028.\nEither party may terminate on sixty (60) days' written notice.\n\nACCEPTED AND AGREED:\n\nKESTREL BIO, INC.\nSignature: Dana Whitfield\nTitle: CEO\nDate: January 4, 2027\n\nCONSULTANT\nSignature: Vera Tran\nDate: January 4, 2027\n","today":"2027-01-05","r":{"client":{"name":"Pinecrest Group Holdings, LLC","quote":"between Pinecrest Group Holdings, LLC (\"Client\")"},"prices":[{"amount":"$9,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Client shall pay $9,500 per month"}],"first_day":{"date":"2027-02-01","quote":"beginning February 1, 2027 through January 31, 2028"},"last_day":{"date":"2028-01-31","quote":"beginning February 1, 2027 through January 31, 2028"},"notice":{"number":60,"unit":"day","quote":"Either party may terminate on sixty (60) days' written notice."},"early":{"can":true,"quote":"Either party may terminate on sixty (60) days' written notice."},"signed":{"date":"2027-01-04","quote":"Date: January 4, 2027"}}},
  {"id":"P3","truth":"one-line signature: another company signs: ask","text":"SOW\n\nCustomer: Juniper Field Holdings\nProvider: Vera Tran\nMonthly fee: $6,000\nTerm: January 4, 2027 to June 30, 2027\n\nSigned for Harborline Data by Renee Oduya on December 17, 2026\nSigned by Vera Tran on December 17, 2026\n","r":{"client":{"name":"Juniper Field Holdings","quote":"Customer: Juniper Field Holdings"},"prices":[{"amount":"$6,000","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Monthly fee: $6,000"}],"first_day":{"date":"2027-01-04","quote":"Term: January 4, 2027 to June 30, 2027"},"last_day":{"date":"2027-06-30","quote":"Term: January 4, 2027 to June 30, 2027"},"signed":{"date":"2026-12-17","quote":"Signed by Vera Tran on December 17, 2026"}}},
  {"id":"Q1","truth":"phases dated: 12,000 Jan-Mar, 9,000 Apr-Jun, 6,000 Jul-Dec","text":"Statement of Work\n\nClient: Birchwell Software\nConsultant: Vera Tran\n\nPhase | Dates | Monthly fee\nBuild | January 4 - March 31, 2027 | $12,000\nRun | April 1 - June 30, 2027 | $9,000\nAdvise | July 1 - December 31, 2027 | $6,000\n\nEither party may terminate this SOW at any time with 30 days' written notice.\n","r":{"client":{"name":"Birchwell Software","quote":"Client: Birchwell Software"},"prices":[{"amount":"$12,000","per":"month","from_month":1,"to_month":3,"option":null,"quote":"Build | January 4 - March 31, 2027 | $12,000"},{"amount":"$9,000","per":"month","from_month":4,"to_month":6,"option":null,"quote":"Run | April 1 - June 30, 2027 | $9,000"},{"amount":"$6,000","per":"month","from_month":7,"to_month":12,"option":null,"quote":"Advise | July 1 - December 31, 2027 | $6,000"}],"first_day":{"date":"2027-01-04","quote":"Build | January 4 - March 31, 2027 | $12,000"},"last_day":{"date":"2027-12-31","quote":"Advise | July 1 - December 31, 2027 | $6,000"},"notice":{"number":30,"unit":"day","quote":"Either party may terminate this SOW at any time with 30 days' written notice."},"early":{"can":true,"quote":"Either party may terminate this SOW at any time with 30 days' written notice."}}},
  {"id":"Q2","truth":"Months 1-2 10,000; 3-6 7,500; 7-12 5,000","text":"Statement of Work\n\nClient: Kestrel Bio\nConsultant: Vera Tran\nEffective: February 1, 2027, for twelve months.\n\nFee schedule\nMonths 1-2: $10,000 per month\nMonths 3-6: $7,500 per month\nMonths 7-12: $5,000 per month\nWork beyond 40 hours in a month is billed at $225 per hour.\n","r":{"client":{"name":"Kestrel Bio","quote":"Client: Kestrel Bio"},"prices":[{"amount":"$10,000","per":"month","from_month":1,"to_month":2,"option":null,"quote":"Months 1-2: $10,000 per month"},{"amount":"$7,500","per":"month","from_month":3,"to_month":6,"option":null,"quote":"Months 3-6: $7,500 per month"},{"amount":"$5,000","per":"month","from_month":7,"to_month":12,"option":null,"quote":"Months 7-12: $5,000 per month"}],"first_day":{"date":"2027-02-01","quote":"Effective: February 1, 2027"},"length":{"number":12,"unit":"month","quote":"for twelve months"}}},
  {"id":"Q3","truth":"$8,500 a month; extra $210 an hour","text":"Statement of Work\n\nClient: Dunmere Freight\nConsultant: Vera Tran\nCompensation: Client shall pay Consultant a fixed monthly retainer of $8,500 for up to 45 hours of service per month. Additional hours approved by Client in advance shall be billed at $210 per hour.\nTerm: January 11, 2027 through January 10, 2028.\n","r":{"client":{"name":"Dunmere Freight","quote":"Client: Dunmere Freight"},"prices":[{"amount":"$8,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"a fixed monthly retainer of $8,500"},{"amount":"$210","per":"hour","from_month":null,"to_month":null,"option":null,"quote":"Additional hours approved by Client in advance shall be billed at $210 per hour."}],"first_day":{"date":"2027-01-11","quote":"Term: January 11, 2027 through January 10, 2028."},"last_day":{"date":"2028-01-10","quote":"Term: January 11, 2027 through January 10, 2028."},"hours":{"number":45,"quote":"for up to 45 hours of service per month"}}},
  {"id":"Q4","truth":"$7,000 a month; overage and travel extra; prior rate gone","text":"Statement of Work\n\nClient: Coppervale Health\nConsultant: Vera Tran\nTerm: February 1, 2027 to July 31, 2027\n\nItem | Rate\nMonthly retainer (30 hours) | $7,000\nOverage, per hour | $240\nTravel, per day | $600\n\nPrior rate of $6,200 per month under SOW 1 no longer applies.\n","r":{"client":{"name":"Coppervale Health","quote":"Client: Coppervale Health"},"prices":[{"amount":"$7,000","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Monthly retainer (30 hours) | $7,000"},{"amount":"$240","per":"hour","from_month":null,"to_month":null,"option":null,"quote":"Overage, per hour | $240"}],"first_day":{"date":"2027-02-01","quote":"Term: February 1, 2027 to July 31, 2027"},"last_day":{"date":"2027-07-31","quote":"Term: February 1, 2027 to July 31, 2027"}}},
  {"id":"Q5","truth":"ramp by billing month: 4,000 5,000 6,000 then 7,500","text":"Order form\n\nCustomer: Pinecrest Labs\nSupplier: Vera Tran\nStart date: January 1, 2027\n\nBilling month | Amount\nJanuary 2027 | $4,000\nFebruary 2027 | $5,000\nMarch 2027 | $6,000\nApril 2027 and each month after | $7,500\n","r":{"client":{"name":"Pinecrest Labs","quote":"Customer: Pinecrest Labs"},"prices":[{"amount":"$4,000","per":"month","from_month":1,"to_month":1,"option":null,"quote":"January 2027 | $4,000"},{"amount":"$5,000","per":"month","from_month":2,"to_month":2,"option":null,"quote":"February 2027 | $5,000"},{"amount":"$6,000","per":"month","from_month":3,"to_month":3,"option":null,"quote":"March 2027 | $6,000"},{"amount":"$7,500","per":"month","from_month":4,"to_month":null,"option":null,"quote":"April 2027 and each month after | $7,500"}],"first_day":{"date":"2027-01-01","quote":"Start date: January 1, 2027"}}},
  {"id":"D1","truth":"day rate 1,200: ask with the price back","text":"INDEPENDENT CONTRACTOR AGREEMENT\n\nCompany: Millbrook AI, Inc.\nContractor: Vera Tran\n\nContractor will provide approximately two days per week of services as fractional VP Finance. Company will pay Contractor a daily rate of $1,200 for each day worked, invoiced monthly in arrears. Fees are not expected to exceed $120,000 in the first year.\n\nCommencement Date: January 11, 2027. This Agreement will continue until terminated. Either party may terminate this Agreement by giving 30 days' written notice.\n","r":{"client":{"name":"Millbrook AI, Inc.","quote":"Company: Millbrook AI, Inc."},"prices":[{"amount":"$1,200","per":"day","from_month":null,"to_month":null,"option":null,"quote":"Company will pay Contractor a daily rate of $1,200 for each day worked"}],"first_day":{"date":"2027-01-11","quote":"Commencement Date: January 11, 2027."},"after":{"what":"month_to_month","quote":"This Agreement will continue until terminated."},"notice":{"number":30,"unit":"day","quote":"Either party may terminate this Agreement by giving 30 days' written notice."},"early":{"can":true,"quote":"Either party may terminate this Agreement by giving 30 days' written notice."}}},
  {"id":"D2","truth":"two-weekly 4,600; total 59,800 over 26 weeks","text":"Statement of Work\n\nClient: Alderbrook Labs\nConsultant: Vera Tran\nPeriod: January 4, 2027 to July 2, 2027 (26 weeks)\nFees: Consultant will invoice $4,600 every two (2) weeks. Total fees for the period: $59,800.\nPayment: within 14 days of invoice.\n","r":{"client":{"name":"Alderbrook Labs","quote":"Client: Alderbrook Labs"},"prices":[{"amount":"$4,600","per":"week","from_month":null,"to_month":null,"option":null,"quote":"Consultant will invoice $4,600 every two (2) weeks."},{"amount":"$59,800","per":"total","from_month":null,"to_month":null,"option":null,"quote":"Total fees for the period: $59,800."}],"first_day":{"date":"2027-01-04","quote":"Period: January 4, 2027 to July 2, 2027 (26 weeks)"},"last_day":{"date":"2027-07-02","quote":"Period: January 4, 2027 to July 2, 2027 (26 weeks)"}}},
  {"id":"D3","truth":"day rate table with days and a monthly estimate 8,400","text":"Statement of Work\n\nClient: Harborline Data\nConsultant: Vera Tran\n\nRole | Day rate | Days per month | Monthly estimate\nFractional COO | $1,400 | 6 | $8,400\n\nStart Date | February 1, 2027\nEnd Date | January 31, 2028\n","r":{"client":{"name":"Harborline Data","quote":"Client: Harborline Data"},"prices":[{"amount":"$1,400","per":"day","from_month":null,"to_month":null,"option":null,"quote":"Fractional COO | $1,400 | 6 | $8,400"}],"first_day":{"date":"2027-02-01","quote":"Start Date | February 1, 2027"},"last_day":{"date":"2028-01-31","quote":"End Date | January 31, 2028"}}},
  {"id":"D4b","truth":"3,500 every two weeks, 91,000 a year","text":"Offer of contract work\n\nClient: Larkfield Energy\nContractor: Vera Tran\nCompensation is $91,000 per year, paid bi-weekly in equal payments of $3,500.\nBegin: January 11, 2027\n","r":{"client":{"name":"Larkfield Energy","quote":"Client: Larkfield Energy"},"prices":[{"amount":"$3,500","per":"week","from_month":null,"to_month":null,"option":null,"quote":"paid bi-weekly in equal payments of $3,500"}],"first_day":{"date":"2027-01-11","quote":"Begin: January 11, 2027"}}},
  {"id":"D5b","truth":"1,350 a day, up to 20 days; junk names","text":"Work Order 4 under the MSA\n\nSupplier: Tran Advisory\nBuyer: Coppervale Health\nState: Delaware\nDeliverable D1: board pack. Deliverable D2: pricing model.\nSupplier will be paid $1,350 per day for up to 20 days between January 11, 2027 and March 31, 2027.\n","r":{"client":{"name":"Coppervale Health","quote":"Buyer: Coppervale Health"},"prices":[{"amount":"$1,350","per":"day","from_month":null,"to_month":null,"option":null,"quote":"Supplier will be paid $1,350 per day for up to 20 days"}],"first_day":{"date":"2027-01-11","quote":"between January 11, 2027 and March 31, 2027"},"last_day":{"date":"2027-03-31","quote":"between January 11, 2027 and March 31, 2027"}}},
  {"id":"J1","truth":"no client named: no button at all","text":"STATEMENT OF WORK D1\n\nThis SOW is issued under the MSA between the parties and is governed by the laws of Delaware.\nSupplier shall provide fractional marketing leadership.\nFees: $5,500 per month.\nTerm: January 4, 2027 to December 31, 2027.\nSupplier and Customer agree to the MSA terms. Schedule D1 lists the deliverables. Delaware law applies in Delaware courts. If the MSA and this SOW differ, the MSA controls, and Supplier follows D1.\n","r":{"client":null,"prices":[{"amount":"$5,500","per":"month","from_month":null,"to_month":null,"option":null,"quote":"Fees: $5,500 per month."}],"first_day":{"date":"2027-01-04","quote":"Term: January 4, 2027 to December 31, 2027."},"last_day":{"date":"2027-12-31","quote":"Term: January 4, 2027 to December 31, 2027."}}},
  {"id":"W1","truth":"letter: Norwood 5,000, Jan 11 to June 30 then m2m, 30 days","text":"December 16, 2026\n\nRenee Oduya\nNorwood Dental\n410 Harbor Street\nAustin, TX\n\nDear Renee,\n\nThank you for a good conversation on Monday. This letter confirms how we will work together.\n\nBeginning January 11, 2027, I will act as Norwood Dental's fractional CFO, about two days a week. You will pay me $5,000 a month, and I will send an invoice on the first of each month.\n\nWe will work this way through June 30, 2027. After that we will carry on month to month unless one of us says otherwise. If either of us wants to stop sooner, thirty days' notice by email is all it takes.\n\nIf this is right, please sign below and send it back.\n\nSincerely,\n\nVera Tran\n\nAgreed: Renee Oduya\nDecember 17, 2026\n","r":{"client":{"name":"Norwood Dental","quote":"I will act as Norwood Dental's fractional CFO"},"prices":[{"amount":"$5,000","per":"month","from_month":null,"to_month":null,"option":null,"quote":"You will pay me $5,000 a month"}],"first_day":{"date":"2027-01-11","quote":"Beginning January 11, 2027, I will act as Norwood Dental's fractional CFO"},"last_day":{"date":"2027-06-30","quote":"We will work this way through June 30, 2027."},"after":{"what":"month_to_month","quote":"After that we will carry on month to month"},"notice":{"number":30,"unit":"day","quote":"If either of us wants to stop sooner, thirty days' notice by email is all it takes."},"early":{"can":true,"quote":"If either of us wants to stop sooner, thirty days' notice by email is all it takes."},"signed":{"date":"2026-12-17","quote":"December 17, 2026"}}},
  {"id":"W2","truth":"email: Kestrel 3,800 from Feb 1, m2m, 2 weeks","text":"Hi Dana,\n\nIt was great to meet the team at Kestrel Bio. Here is what I suggest.\n\nI'll join Kestrel Bio as your part-time head of people from February 1, 2027. My fee for this is $3,800 per month. There is no fixed term: we go month to month, and you can stop with two weeks' notice.\n\nI'll be in the office every Tuesday, and on call the rest of the week.\n\nBest,\nVera Tran\n","r":{"client":{"name":"Kestrel Bio","quote":"I'll join Kestrel Bio as your part-time head of people from February 1, 2027."},"prices":[{"amount":"$3,800","per":"month","from_month":null,"to_month":null,"option":null,"quote":"My fee for this is $3,800 per month."}],"first_day":{"date":"2027-02-01","quote":"I'll join Kestrel Bio as your part-time head of people from February 1, 2027."},"after":{"what":"month_to_month","quote":"we go month to month"},"notice":{"number":2,"unit":"week","quote":"you can stop with two weeks' notice"},"early":{"can":true,"quote":"you can stop with two weeks' notice"}}},
  {"id":"W3","truth":"client writes: Alderbrook 8,000 Jan 18 2027 one year, 30 days","text":"Alderbrook Labs\n200 Mill Road\nDenver, CO\n\nJanuary 4, 2027\n\nDear Vera,\n\nWe are delighted to engage you as our fractional Chief Marketing Officer. Your engagement will start on January 18, 2027 and will last for one year. We will pay you $8,000 per month within 15 days of your invoice.\n\nYou may end the engagement by giving us 30 days' notice, and we may do the same.\n\nYours,\n\nMarcus Bell\nChief Executive Officer\nAlderbrook Labs\n\nAccepted: Vera Tran, January 5, 2027\n","today":"2027-01-06","r":{"client":{"name":"Alderbrook Labs","quote":"Alderbrook Labs"},"prices":[{"amount":"$8,000","per":"month","from_month":null,"to_month":null,"option":null,"quote":"We will pay you $8,000 per month within 15 days of your invoice."}],"first_day":{"date":"2027-01-18","quote":"Your engagement will start on January 18, 2027"},"length":{"number":1,"unit":"year","quote":"will last for one year"},"notice":{"number":30,"unit":"day","quote":"You may end the engagement by giving us 30 days' notice, and we may do the same."},"early":{"can":true,"quote":"You may end the engagement by giving us 30 days' notice, and we may do the same."},"signed":{"date":"2027-01-05","quote":"Accepted: Vera Tran, January 5, 2027"}}},
  {"id":"X1","truth":"letter: Larkfield 6,400/mo from Jan 11, 2027 for nine months, 30 days any time, unsigned","text":"Tran Advisory LLC\nDecember 14, 2026\n\nMarcus Bell\nLarkfield Energy\n410 Harbor Way, Suite 9\n\nDear Marcus,\n\nIt was good to talk last week. I will serve as Larkfield Energy's part-time finance lead beginning January 11, 2027, for a period of nine months. You will pay me $6,400 a month, and I will send an invoice at the start of each month.\n\nEither of us can end the arrangement at any point by giving the other 30 days' written notice.\n\nIf this looks right, please sign and return a copy.\n\nVera Tran\n\nAccepted for Larkfield Energy:\n\n______________________   Date: ____________\n"},
  {"id":"X2","truth":"client's letter: Coppervale Health, 9,250/mo, Feb 1 2027 through Jul 31 2027, ends unless both extend in writing, 45 days, signed Dana Jan 5 2027","text":"Coppervale Health\n88 Orchard Street\nSuite 400\n\nJanuary 5, 2027\n\nDear Vera,\n\nWe are pleased to engage you as interim Chief People Officer. Your engagement will begin on February 1, 2027 and will end on July 31, 2027 unless we both agree in writing to extend it.\n\nWe will pay you $9,250 per month within 15 days of your invoice.\n\nEither party may end this engagement before that date on forty-five days' written notice.\n\nSincerely,\n\n/s/ Dana Whitfield\nDana Whitfield\nChief Executive Officer\nCoppervale Health\n\nAgreed: /s/ Vera Tran, January 6, 2027\n"},
  {"id":"X3","truth":"phases w/ months column; Pinecrest; 14,000 months 1-2, 9,000 months 3-8; start Jan 18 2027; 30 days; ends","text":"Statement of Work\n\nClient: Pinecrest Labs, Inc.\nConsultant: Vera Tran\nStart date: January 18, 2027\n\nFees\n\nPhase | Months | Scope | Fee per month\nAssess | 1-2 | Audit of pipeline and team | $14,000\nOperate | 3-8 | Weekly leadership | $9,000\n\nThis SOW ends after month 8. Either party may terminate it earlier for any reason with thirty (30) days' notice.\n\nPINECREST LABS, INC.\nBy: /s/ Renee Oduya\nDate: January 8, 2027\n"},
  {"id":"X4","truth":"parent engages; Harborline Data signs? conflict Juniper Field Holdings vs Juniper Field; ask name","text":"Consulting Agreement\n\nThis agreement is between Juniper Field Holdings, Inc. (the \"Client\") and Tran Advisory LLC (the \"Consultant\"). The services are for the Client's operating company, Millbrook AI, LLC.\n\nThe Client pays $7,800 per month. The agreement starts on March 1, 2027 and runs for one year. After that it goes month to month.\n\nNeither side may end it during the first six months. After that either side may end it on 60 days' notice.\n\nSigned for Millbrook AI, LLC by Marcus Bell on February 12, 2027\nSigned for Tran Advisory LLC by Vera Tran on February 12, 2027\n"},
  {"id":"X5","truth":"day rate: Kestrel Bio 1,350/day, 2 days a week, from Jan 4 2027, open ended, 14 days","text":"STATEMENT OF WORK NO. 2\n\nBetween Kestrel Bio, Inc. (\"Company\") and Vera Tran (\"Contractor\")\n\n1. Services. Contractor will act as fractional Head of Finance two days per week.\n2. Rate. Company will pay Contractor $1,350 per day worked, invoiced at month end, net 30.\n3. Term. This SOW starts on January 4, 2027 and continues until either party ends it with 14 days' written notice.\n4. Expenses. Travel is billed at cost.\n\nKESTREL BIO, INC.                          VERA TRAN\nBy: Dana Whitfield                         By: Vera Tran\nDate: December 20, 2026                    Date: December 19, 2026\n"},
  {"id":"X6","truth":"biweekly: Norwood 3,250 every two weeks, 26 pay periods Jan 4 2027; 10 days notice","text":"Independent Contractor Agreement\n\nCompany: Norwood Dental Partners LLC\nContractor: Vera Tran\nPosition: Fractional COO\n\nEffective January 4, 2027, Company shall pay Contractor $3,250 bi-weekly, on Company's regular pay dates. The term is one year. Contractor is expected to work about 12 hours per week.\n\nCompany may terminate this Agreement for convenience upon ten (10) business days' notice. Contractor may terminate upon thirty (30) days' notice.\n\nThis Agreement does not renew automatically.\n"},
  {"id":"X7","truth":"old price named old: Birchwell renewal 11,000 (was 9,500), Jan 1 - Dec 31 2027, 30 days","text":"Renewal of Statement of Work\n\nBirchwell Software, Inc. and Tran Advisory LLC agree to renew the Statement of Work dated January 2, 2026.\n\nNew term: January 1, 2027 through December 31, 2027\nNew monthly fee: $11,000 (2026 fee: $9,500)\nAll other terms of the Statement of Work remain in effect, including the right of either party to terminate on 30 days' notice.\n\nAgreed on behalf of Birchwell Software, Inc.\nMarcus Bell, COO\nDecember 11, 2026\n"},
  {"id":"X8","truth":"retainer + project one-time: Alderbrook 5,000 setup once, 7,000/mo from Feb 1 2027; six months; renews 6 months; 30 days before end of term non-renewal","text":"# Order form\n\n| Customer | Alderbrook Labs |\n| Provider | Tran Advisory LLC |\n| Start | February 1, 2027 |\n| Initial term | 6 months |\n| Set-up fee | $5,000, due on signing |\n| Monthly fee | $7,000 |\n| Renewal | Renews for further 6-month terms unless either party gives 30 days' notice before the end of the term |\n\nSigned for the Customer: Renee Oduya, VP Operations, January 19, 2027\n"},
  {"id":"X9","truth":"quarterly price table by date: Dunmere 6,000 Q1, 7,000 Q2, 8,000 from Jul; calendar 2027; cannot leave before Jun 30","text":"Agreement for finance leadership\n\nClient: Dunmere Freight\nAdvisor: Vera Tran\nTerm: January 1, 2027 to December 31, 2027\n\nPeriod | Monthly retainer\nJanuary - March 2027 | $6,000\nApril - June 2027 | $7,000\nJuly - December 2027 | $8,000\n\nNeither party may terminate this Agreement before June 30, 2027.\n\nClient signature: Marcus Bell      Date: December 22, 2026\n"},
  {"id":"X10","truth":"SOW under MSA: 60 hours at 210 = no; hourly 210 up to 60h a month: Millbrook; hourly","text":"Statement of Work 4 under the Master Services Agreement dated May 5, 2025\n\nCustomer: Millbrook AI\nSupplier: Tran Advisory LLC\n\nRate: $210 per hour, for not more than 60 hours in any month\nStart: January 25, 2027\nEnd: April 30, 2027\nPayment terms: Net 45\n\nCustomer may cancel this SOW for convenience on 7 days' notice.\n\nMillbrook AI\nName: Dana Whitfield\nSignature: /s/ Dana Whitfield\nDate: January 14, 2027\n"},
  {"id":"X11","truth":"email plain: Harborline 4,500/mo from Feb 8 2027, three month trial then monthly, one month notice; said yes","text":"From: Renee Oduya\nTo: Vera Tran\nSubject: Yes, let's do it\nDate: January 28, 2027\n\nHi Vera,\n\nConfirming what we agreed. You'll start with Harborline Data on February 8, 2027. We'll pay you $4,500 a month. The first three months are fixed, after that it rolls month to month and either of us can stop with a month's notice.\n\nWelcome aboard,\nRenee\nHarborline Data\n"},
  {"id":"X12","truth":"Total monthly fee lines: Larkfield Services 6k + 2.5k = 8,500 total monthly; Feb 1 2027-Jan 31 2028; 60 days","text":"SCOPE AND FEES\n\nPrepared for Larkfield Energy Services, LLC by Vera Tran\n\nFinance leadership   $6,000 per month\nBoard reporting      $2,500 per month\nTotal monthly fee    $8,500\n\nThe engagement runs February 1, 2027 to January 31, 2028. The client may terminate the engagement before the end of the term by giving sixty (60) days' prior written notice.\n\nLARKFIELD ENERGY SERVICES, LLC\n\n/s/ Marcus Bell\nChief Financial Officer\nJanuary 20, 2027\n"},
  {"id":"X13","truth":"weekly 2,000/week 20 weeks from Jan 11 2027 = 40,000; Coppervale; 2 weeks notice","text":"Project agreement\n\nCoppervale Health hires Vera Tran to lead its systems move for twenty weeks, starting Monday, January 11, 2027.\n\nCoppervale Health will pay $2,000 a week. The total will not exceed $40,000.\n\nEither party can stop the project with two weeks' notice.\n\nSigned: Dana Whitfield, Coppervale Health, January 4, 2027\n"},
  {"id":"X14","truth":"commission: Kestrel 5,500/mo + 3% ; price change on date: $6,250 from July 1, 2027; start Jan 1 2027; end Dec 31 2027; 90 days","text":"Sales leadership agreement\n\nKestrel Bio (\"Client\") retains Vera Tran (\"Consultant\") from January 1, 2027 to December 31, 2027.\n\nClient pays Consultant a retainer of $5,500 per month, rising to $6,250 per month on July 1, 2027, plus 3% of new sales closed by the team.\n\nEither party may terminate this agreement before December 31, 2027 by giving ninety (90) days' notice in writing. At the end of the term the agreement expires.\n\nClient: Renee Oduya (signed December 28, 2026)\nConsultant: Vera Tran (signed December 28, 2026)\n"},
  {"id":"Y1","truth":"12,000 mo1; 8,000 months 2-6; then 6,500; start Mar 1 2027; m2m after 6; 30d after month 3","text":"Statement of Work\n\nClient: Harborline Data, Inc.\nConsultant: Vera Tran\nEffective Date: March 1, 2027\n\nCompensation\nMonth 1: $12,000\nMonths 2-6: $8,000 per month\nMonth 7 onward: $6,500 per month\n\nThe initial term is six months. It continues month to month after that.\nAfter the first three months, either party may terminate with 30 days' notice.\n"},
  {"id":"Y2","truth":"annual fee 96,000 paid monthly 8,000; Alderbrook; Jan 1-Dec 31 2027; renews annually unless 60 days before; may terminate for convenience 60 days","text":"Advisory Agreement\n\nThis Advisory Agreement is entered into as of December 15, 2026 by Alderbrook Labs, Inc., a Delaware corporation (\"Company\"), and Tran Advisory LLC (\"Advisor\").\n\n2. Fees. The annual fee is $96,000, payable in twelve equal monthly installments of $8,000.\n3. Term. The term begins January 1, 2027 and ends December 31, 2027 and renews for successive one-year terms unless either party gives notice of non-renewal at least 60 days before the end of the term.\n4. Termination. Company may terminate this Agreement for convenience on 60 days' prior written notice to Advisor.\n\nALDERBROOK LABS, INC.\nBy: Marcus Bell\nTitle: CEO\n\nTRAN ADVISORY LLC\nBy: Vera Tran\nTitle: Principal\n"},
  {"id":"Y3","truth":"project 42,000 in three; Birchwell; Feb 15 - Apr 30 2027; no early","text":"PROJECT STATEMENT OF WORK\n\nBirchwell Software, Inc.\nPricing redesign\n\nFee: $42,000 fixed\n- $14,000 on signing\n- $14,000 on March 15, 2027\n- $14,000 on delivery\nDates: February 15, 2027 - April 30, 2027\n\nThe project fee is due in full even if the project is stopped early by the client.\n\nApproved: Dana Whitfield, February 3, 2027\n"},
  {"id":"Y4","truth":"amendment 2: Millbrook; fee to 9,000 from Apr 1 2027; term through Sep 30 2027; previous 7,500","text":"AMENDMENT NO. 2 TO STATEMENT OF WORK\n\nMillbrook AI, Inc. (\"Client\") and Vera Tran (\"Consultant\") amend the Statement of Work dated October 1, 2026 as follows.\n\n1. Beginning April 1, 2027 the monthly fee is $9,000 instead of $7,500.\n2. The end date is changed from March 31, 2027 to September 30, 2027.\n3. Everything else stays the same.\n\nSigned March 10, 2027\nMillbrook AI, Inc., by Renee Oduya\nVera Tran\n"},
  {"id":"Y5","truth":"retainer 20 hours, extra 225/h: Coppervale 4,500; Jan 15 2027; m2m; 30 days; signed","text":"Retainer agreement between Coppervale Health and Vera Tran\n\nWhat you get: up to 20 hours a month of people leadership.\nWhat you pay: $4,500 a month. Hours above 20 are $225 each and are agreed first.\nWhen it starts: January 15, 2027\nHow long: month to month\nHow to stop: either side gives 30 days' notice\n\nSigned\nRenee Oduya for Coppervale Health, January 8, 2027\nVera Tran, January 8, 2027\n"},
  {"id":"Y6","truth":"client pays through agency? Bill to: Dunmere Freight Holdings, services for Dunmere Freight; client Dunmere Freight signs","text":"Work order 7\n\nClient: Dunmere Freight, LLC\nBill to: Dunmere Freight Holdings, Inc., Accounts Payable\nContractor: Vera Tran\nService: fractional CFO, 6 days a month\nRate: $1,500/day, $9,000 per month\nService dates: February 1, 2027 through January 31, 2028\nCancellation: Client may cancel upon 30 days' written notice\n\nDunmere Freight, LLC\nBy: /s/ Marcus Bell   Date: 1/22/2027\n"},
  {"id":"Y7","truth":"free first month? 'first month at half price' Pinecrest: 6,000/mo, first month 3,000; 12 months from May 1 2027; 45 days","text":"Hi Dana,\n\nHere is what we agreed for Pinecrest Labs. My fee is $6,000 a month. The first month is half price, so $3,000. We start on May 1, 2027 and plan on twelve months. Either of us can stop with 45 days' notice.\n\nReply \"agreed\" and I will get going.\n\nVera Tran\n"},
  {"id":"Y8","truth":"monthly minimum: $5,000 minimum at 250/h: Juniper","text":"Consulting terms for Juniper Field\n\nConsultant bills $250 per hour. The minimum monthly fee is $5,000, which covers 20 hours.\nThe work begins June 1, 2027 and ends August 31, 2027.\nJuniper Field may end the work early at any time by giving 14 days' written notice.\nInvoices are due within 30 days.\n\nAccepted by Juniper Field: Marcus Bell, May 20, 2027\n"},
  {"id":"Y9","truth":"UK dates, pounds: Kestrel Bio Ltd £650/day","text":"Consultancy agreement\n\nKestrel Bio Ltd (the Client) and Vera Tran (the Consultant)\n\nFee: £6,500 per month plus VAT\nCommencement date: 4 January 2027\nMinimum term: 6 months\nNotice: 1 month in writing by either party, not to expire before the end of the minimum term\n\nSigned for the Client: Renee Oduya, 21 December 2026\n"},
  {"id":"Y10","truth":"revenue targets as noise: Larkfield 10,000/mo; bonus 15,000; Jan 4 - Jun 30 2027; ends; no term early except breach","text":"Interim leadership agreement\n\nClient: Larkfield Energy\nInterim VP Sales: Vera Tran\n\nLarkfield Energy plans to grow sales from $400,000 to $650,000 a month this year.\nRetainer: $10,000 per month\nBonus: $15,000 if new sales pass $3,000,000 by June 30, 2027\nTerm: January 4, 2027 to June 30, 2027. The agreement ends on that date with no renewal.\nTermination: only for a material breach that is not fixed within 15 days of notice.\n\nClient: /s/ Marcus Bell 12/28/2026\n"},
  {"id":"Y11","truth":"Norwood: month to month after 3 months fixed; price up after: 5,000 for first 3, then 5,500; Feb 1 2027","text":"Statement of Work\n\nNorwood Dental (\"Client\") engages Vera Tran (\"Consultant\") as fractional COO starting February 1, 2027.\n\nFor the first three months, Client pays $5,000 per month. After that, Client pays $5,500 per month.\nThe first three months are a fixed commitment. After that the engagement is month to month and either party may end it with 30 days' notice.\n\n/s/ Dana Whitfield, Norwood Dental, January 21, 2027\n"},
  {"id":"Y12","truth":"three companies: Client Harborline Data; subcontract via Birchwell? prime contractor pays: Birchwell pays, end client Harborline -> Birchwell","text":"SUBCONTRACT\n\nBirchwell Software, Inc. (\"Prime\") and Tran Advisory LLC (\"Subcontractor\")\n\nEnd client: Harborline Data, Inc.\n\nPrime will pay Subcontractor $8,200 per month for services to the End client from February 1, 2027 through July 31, 2027.\nPrime may terminate this Subcontract on 15 days' notice.\n\nBIRCHWELL SOFTWARE, INC.\nBy: Marcus Bell, President\nJanuary 25, 2027\n"},
  {"id":"Z1","truth":"Kestrel 9,000/mo; Jan 4 2027; twelve months; terminate after 90 days w/ 30 days; auto renews 6 mo","text":"CONSULTING SERVICES AGREEMENT\n\nThis Consulting Services Agreement (\"Agreement\") is made effective as of January 4, 2027 (the \"Effective Date\") between Kestrel Bio, Inc., with offices at 12 Pier Street (\"Company\"), and Vera Tran, an individual (\"Consultant\").\n\n1. SERVICES. Consultant shall serve as fractional Chief Marketing Officer.\n2. COMPENSATION. Company shall pay Consultant a fee of $9,000 per month in arrears. Consultant's fee for services outside Exhibit A shall be $240 per hour.\n3. TERM. This Agreement shall commence on the Effective Date and continue for twelve (12) months, and shall automatically renew for additional six (6) month periods unless either party gives written notice at least thirty (30) days before the end of the then-current period.\n4. TERMINATION. At any time after ninety (90) days from the Effective Date, either party may terminate this Agreement without cause upon thirty (30) days' written notice.\n\nIN WITNESS WHEREOF, the parties have executed this Agreement.\n\nKESTREL BIO, INC.\n\nBy: ____________________\nName: Renee Oduya\nTitle: CEO\n\nCONSULTANT\n\n________________________\nVera Tran\n"},
  {"id":"Z2","truth":"Norwood; seasonal pauses; 3,600/mo Sept-May, 0 in summer? $3,600 ten months; ask","text":"Statement of Work\n\nClient: Norwood Dental\nConsultant: Vera Tran\n\nMonthly fee: $3,600, billed for the ten months from February to November 2027. No fee is due in December and January.\nStart: February 1, 2027\nEnd: January 31, 2028\nEither party may cancel on 30 days' notice.\n"},
  {"id":"Z3","truth":"quarterly: Birchwell 24,000 a quarter in advance; Jan 1-Dec 31 2027; no early","text":"Services Order\n\nCustomer: Birchwell Software, Inc.\nProvider: Tran Advisory LLC\nService period: January 1, 2027 - December 31, 2027\nFees: $24,000 per quarter, invoiced in advance\nCustomer may not cancel this order before the end of the service period.\nRenewal: by a new order only\n"},
  {"id":"Z4","truth":"Larkfield equity + cash; 4,000 cash/mo + 0.25% options; six months from Feb 15 2027; 2 weeks","text":"Advisor letter\n\nLarkfield Energy, Inc.\nFebruary 1, 2027\n\nDear Vera,\n\nThank you for agreeing to advise us. From February 15, 2027 we will pay you $4,000 per month in cash and grant you options over 0.25% of the company, vesting monthly over 24 months.\n\nThe arrangement lasts six months. Either of us may end it sooner on two weeks' notice.\n\nMarcus Bell\nChief Executive, Larkfield Energy, Inc.\n"},
  {"id":"Z5","truth":"Price by headcount: ask / Coppervale 65 per employee per month est 100 = 6,500","text":"HR services agreement\n\nClient: Coppervale Health\nProvider: Tran Advisory LLC\n\nFee: $65 per employee per month. At signing the Client has 100 employees, so the first invoice will be $6,500.\nStart date: March 1, 2027\nThe agreement is month to month and may be ended by either party on 30 days' notice.\n"},
  {"id":"Z6","truth":"Proposal with two options, chosen B: Pinecrest 7,400","text":"Proposal and acceptance\n\nFor: Pinecrest Labs\nFrom: Vera Tran\n\nOption A. Advisory, 1 day a week. $4,200 per month\nOption B. Embedded, 2 days a week. $7,400 per month\n\nTerm for either option: February 8, 2027 to August 6, 2027. Either option can be ended early with 21 days' notice.\n\nAccepted: Option B\nRenee Oduya, Pinecrest Labs\nJanuary 29, 2027\n"},
  {"id":"Z7","truth":"Invoice terms noise; Millbrook 8,000; Apr 5 2027; continue until project complete; 15 days","text":"Exhibit A to Consulting Agreement\n\nClient name: Millbrook AI\nConsultant name: Vera Tran\nCommencement: April 5, 2027\nCompletion: Until terminated by either party upon fifteen (15) days' notice\nFee: Eight thousand dollars ($8,000) monthly\nInvoices: sent on the 1st, payable within thirty (30) days. Late invoices bear interest at 1.5% per month.\nExpenses over $500 need approval.\n"},
  {"id":"Z8","truth":"Harborline: old agreement ends, new one from July 1 2027; 10,500 vs current 9,900; 12 months; 60 days","text":"Extension letter\n\nHarborline Data and Vera Tran are parties to an agreement that expires June 30, 2027, under which Harborline Data pays $9,900 per month.\n\nThe parties extend the agreement for twelve months from July 1, 2027 at a monthly fee of $10,500. The extended agreement ends June 30, 2028.\nEither party may terminate the extended agreement on 60 days' notice.\n\nHarborline Data: Dana Whitfield, May 28, 2027\nVera Tran, May 27, 2027\n"},
  {"id":"Z9","truth":"Dunmere: trial month free then 5,200; Feb 1 2027","text":"Dunmere Freight and Vera Tran agree:\n\nVera will run finance for Dunmere Freight two days a week starting February 1, 2027.\nFebruary is a trial month at no charge. From March 1, 2027 the fee is $5,200 a month.\nThere is no fixed term. Either side can stop with 30 days' notice.\n\nMarcus Bell, Dunmere Freight\nVera Tran\nJanuary 20, 2027\n"},
  {"id":"Z10","truth":"Alderbrook: consultant's 30, company immediate: company may end at any time w/o notice","text":"Independent Contractor Agreement\n\nAlderbrook Labs, Inc. (\"Company\") retains Vera Tran (\"Contractor\") as part-time product lead.\n\nFee: $6,800 per month\nStart: January 18, 2027\nEnd: July 16, 2027\nCompany may terminate this Agreement at any time, with or without notice. Contractor may terminate this Agreement on 30 days' notice.\n"},
  {"id":"Z11","truth":"table with yearly totals: Juniper 2027 $72,000 (6,000/mo), 2028 $78,000 (6,500/mo); Jan 1 2027-Dec 31 2028; 90 days","text":"Statement of Work\n\nClient: Juniper Field\nConsultant: Vera Tran\nTerm: January 1, 2027 to December 31, 2028\n\nYear | Monthly fee | Annual total\n2027 | $6,000 | $72,000\n2028 | $6,500 | $78,000\n\nEither party may terminate this SOW early by giving ninety (90) days' written notice.\n"},
  {"id":"Z12","truth":"Coppervale: fixed 6 weeks 18,000 half/half; Jan 11 2027 - Feb 19 2027","text":"Compliance sprint for Coppervale Health\n\nSix weeks, from January 11 to February 19, 2027.\nPrice: $18,000. Half is due at kick-off and half at the end.\nCoppervale Health can stop the sprint at any time and pays only for the weeks worked.\n\nAgreed by Dana Whitfield, Coppervale Health, on January 6, 2027\n"},
  {"id":"U1","truth":"Millbrook 7,000/mo; Mar 15 2027; until Dec 31 2027; 30 days","text":"This Statement of Work (\"SOW\") is entered into on March 8, 2027 pursuant to the Master Consulting Agreement between Millbrook AI, Inc. (\"Millbrook\") and Tran Advisory LLC (\"Tran\").\n\nProject title: Fractional product leadership\nDuration: March 15, 2027 - December 31, 2027\nCompensation: Millbrook will compensate Tran at a flat rate of $7,000 per month. The first invoice, for the half month of March, will be $3,500.\nTermination: Millbrook may discontinue the work at any time by giving Tran thirty (30) days' written notice.\n\nMILLBROOK AI, INC.              TRAN ADVISORY LLC\nSignature: Marcus Bell          Signature: Vera Tran\nDate: March 9, 2027             Date: March 8, 2027\n"},
  {"id":"U2","truth":"Norwood; 4 days a month 1,300/day -> day rate; from Feb 2027; 1 month","text":"Hello Renee,\n\nThanks for the call. I will work for Norwood Dental four days a month at $1,300 a day, starting February 3, 2027. I invoice for the days worked at the end of the month. If you want to stop, a month's notice is all I ask.\n\nBest,\nVera Tran\n"},
  {"id":"U3","truth":"Holding: Larkfield Group named customer, affiliates use; Larkfield Group signs => Larkfield Group","text":"ORDER FORM\n\nCustomer: Larkfield Group, Inc.\nUsers of the service: Larkfield Energy, LLC and Larkfield Retail, LLC\nProvider: Tran Advisory LLC\nMonthly fee: $13,000\nStart: April 1, 2027\nEnd: March 31, 2028\nNotice to cancel: 60 days, at any time\n\nSigned for the Customer\nLARKFIELD GROUP, INC.\nBy: Dana Whitfield, General Counsel\nMarch 19, 2027\n"},
  {"id":"U4","truth":"Coppervale; 8,000/mo; term 'the later of' ; first 6 months from Jan 1; option to extend","text":"Engagement terms\n\nCoppervale Health engages Vera Tran as interim controller.\n\n- Term: six months from January 11, 2027, with an option for Coppervale Health to extend by three months\n- Pay: $8,000 monthly, billed on the 15th\n- Ending early: allowed only after the first 60 days, with 14 days' notice\n- Location: remote\n\nAccepted: Marcus Bell for Coppervale Health, 4 January 2027\n"},
  {"id":"U5","truth":"Kestrel: success fee only + 2,000 retainer; 2,000/mo; Jan 1 2027; m2m; 30d","text":"Fractional BD agreement\n\nKestrel Bio and Vera Tran agree on the following from January 1, 2027.\n\nBase retainer of $2,000 per month, and a success fee of 5% of the first year's value of each contract signed. The success fee is capped at $50,000 a year.\nThis runs month to month. Thirty days' notice from either side ends it.\n\nRenee Oduya\nKestrel Bio\nDecember 21, 2026\n"},
  {"id":"U6","truth":"Pinecrest: numbers in words only? Six thousand dollars; Jan 2027","text":"Letter of engagement for Pinecrest Labs\n\nThe monthly retainer is six thousand dollars, payable by the tenth of each month.\nWork starts on the first Monday of February 2027 and lasts for five months.\nPinecrest Labs can end the engagement at the end of any month with 30 days' notice.\n"},
  {"id":"U7","truth":"Harborline renewal; price unchanged at 9,000; second year Jan 1-Dec 31 2028? dated Nov 2027? today 2026 -> 2027","text":"Renewal notice\n\nTo: Vera Tran\nFrom: Harborline Data, Inc.\n\nWe are renewing your SOW dated January 6, 2026 for a second year, from January 6, 2027 to January 5, 2028. The monthly fee stays at $9,000. We keep the right to end the SOW on 30 days' notice.\n\nMarcus Bell\nVP Operations, Harborline Data, Inc.\nDecember 2, 2026\n"},
  {"id":"U8","truth":"Dunmere: two services both bought: finance 5,000 + hr 3,000 = 8,000/mo","text":"Statement of Work\n\nClient: Dunmere Freight, LLC\nConsultant: Tran Advisory LLC\n\nService 1: Finance leadership, $5,000 per month\nService 2: HR leadership, $3,000 per month\nBoth services start on February 1, 2027 and run for twelve months.\nEither party may end one or both services with 30 days' notice.\n"},
  {"id":"U9","truth":"Birchwell 40k project + hosting; milestone dates; Feb 1-May 28 2027","text":"Fixed price statement of work\n\nCustomer: Birchwell Software, Inc.\nSupplier: Vera Tran\n\nPrice: $40,000\nPayment plan: 25% on signing, 50% on April 1, 2027, 25% on acceptance\nWork begins February 1, 2027. Target completion is May 28, 2027.\nBirchwell Software may cancel on 10 days' notice and will pay for the work done.\n"},
  {"id":"U10","truth":"Alderbrook 10 hours a week at 180/h = about 7,800; Mar 1 2027; 6 months","text":"Consulting agreement\n\nAlderbrook Labs, Inc. (\"Alderbrook\") and Vera Tran (\"Consultant\")\n\nConsultant will work about 10 hours a week and will be paid $180 an hour.\nThe agreement starts on March 1, 2027 and lasts six months. It can be extended if both parties agree in writing.\nEither party can end it early with 15 days' notice in writing.\n"},
  {"id":"U11","truth":"Juniper: fee waived? 'discounted from 9,000 to 7,500 for a 12 month commitment'","text":"Agreement\n\nClient: Juniper Field, LLC\nAdvisor: Vera Tran\n\nThe usual fee is $9,000 a month. Because the Client commits to twelve months, the fee is $7,500 a month for the whole term. If the Client leaves before twelve months, the discount is paid back.\nThe term starts on February 15, 2027.\nThe Client may leave early with 45 days' notice.\n"},
  {"id":"U12","truth":"Norwood: Notice 30 days but min 3 month commit; 'until April 30 2027 neither may end; from then 30 days'","text":"SOW 11\n\nClient: Norwood Dental\nContractor: Vera Tran\nMonthly price: $5,600\nFrom: February 1, 2027\nTo: January 31, 2028\nExit: neither party may end this SOW before April 30, 2027. From then on, either party may end it on 30 days' notice.\nWhat happens at the end: the SOW ends unless a new one is signed\n"},
  {"id":"V1","truth":"Norwood 4,200/mo Jan 1 2027-Jun 30 2027; notice 60 client; 15 consultant","text":"SERVICES AGREEMENT\n\nParties: Norwood Dental, PLLC (Client); Vera Tran (Contractor)\nEffective: January 1, 2027\nExpires: June 30, 2027\n\nFee schedule\nMonthly services fee .......... $4,200\nExtra project hours ........... $160 per hour\n\nNotice period: sixty (60) days for the Client, fifteen (15) days for the Contractor\nRenewal: none; the parties may sign a new agreement\n"},
  {"id":"V2","truth":"Kestrel: increase 5% each January; 10,000/mo; Jul 1 2027; 24 months; 90 days","text":"Master Statement of Work\n\nCompany: Kestrel Bio, Inc.\nConsultant: Tran Advisory LLC\n\nThe monthly retainer is $10,000 and increases by 5% each January 1. The engagement starts July 1, 2027 and has a term of twenty-four months.\nEither party may terminate for convenience by giving the other at least ninety (90) days' written notice.\n"},
  {"id":"V3","truth":"Larkfield pause: 'may pause the retainer for up to 30 days'; 6,000; Feb 1 2027 m2m 30d","text":"Retainer letter for Larkfield Energy\n\nI will support your sales team from February 1, 2027 for $6,000 a month.\nYou may pause the retainer for up to 30 days once a year; no fee is due while it is paused.\nThe retainer runs month to month. Please give me 45 days' notice if you want to end it.\n\nVera Tran\nAgreed, Marcus Bell, Larkfield Energy, January 22, 2027\n"},
  {"id":"V4","truth":"Coppervale: capped cost T&M 200/h budget 24,000 through June 2027","text":"Time and materials SOW\n\nClient: Coppervale Health\nWork: clinic systems review\nRate: $200 per hour\nBudget: 120 hours, not to exceed $24,000\nPeriod of performance: March 1, 2027 to June 30, 2027\nClient may stop work at any time on 5 days' notice.\n"},
  {"id":"V5","truth":"client list proposal header 'Prepared for Dana Whitfield, Dunmere Freight'","text":"Proposal: fractional finance lead\n\nPrepared for: Dana Whitfield, Dunmere Freight\nPrepared by: Vera Tran\nValid until: January 31, 2027\n\nInvestment: $5,500 per month\nCommitment: minimum of four months, then month to month\nStart: as soon as you sign, ideally February 1, 2027\nCancel: 30 days' notice after the minimum\n"},
  {"id":"V6","truth":"Harborline: monthly 6,000 then 'month 7: 7,000' ; amounts w/out $; USD","text":"Statement of work\n\nClient name: Harborline Data\nTerm: 12 months from 1 March 2027\nFee months 1 to 6: USD 6,000 per month\nFee months 7 to 12: USD 7,000 per month\nNotice: 1 month\nSigned for Harborline Data: Renee Oduya, 12 February 2027\n"},
  {"id":"V7","truth":"Birchwell: 50% allocation, 130,000 annualised = 10,833/mo","text":"Offer of contract\n\nBirchwell Software would like to engage Vera Tran as part-time CTO.\n\nPay: $130,000 a year, paid in equal monthly amounts\nStart date: May 3, 2027\nLength: one year, renewed each year by agreement of both parties\nNotice: one month from either side at any time\n\nRenee Oduya, Birchwell Software\nApril 2, 2027\n"},
  {"id":"V8","truth":"Alderbrook: guarantee / refund; 9,500/mo; Jan 11 2027; 3 months; ends; no early exit","text":"Three month plan for Alderbrook Labs\n\nI will lead marketing at Alderbrook Labs for three months from January 11, 2027.\nThe price is $9,500 per month, paid in advance.\nThe three months are a firm commitment and there is no early exit.\nThe work ends on April 10, 2027.\n\nAgreed: Dana Whitfield, Alderbrook Labs, January 5, 2027\n"},
  {"id":"V9","truth":"Millbrook: replaced prior; 'supersedes the SOW of Jan 1 2026 (at $6,000 per month)'; now 7,200 from Jan 1 2027","text":"Statement of Work\n\nBetween: Millbrook AI, LLC and Vera Tran\nThis SOW supersedes the SOW dated January 1, 2026 (at $6,000 per month).\nFrom January 1, 2027 the retainer is $7,200 per month.\nIt continues until ended by either party with 60 days' notice.\n"},
  {"id":"V10","truth":"Pinecrest deposit: 6,000 deposit applied to last month; 6,000/mo; Feb 15 2027-Aug 14 2027","text":"Agreement with Pinecrest Labs\n\nTerm: February 15, 2027 to August 14, 2027\nMonthly fee: $6,000\nDeposit: $6,000, applied to the last month\nEither side can end the agreement by giving 30 days' notice, and the deposit covers the notice period.\n"},
];
export const KINDS_WANT: Record<string, string[]> = {
  "a1": ["client: Norwood Dental | amount: $8,500 a month | start: October 1, 2026 | until: March 31, 2027 | then: Renews only if you both agree | signed: September 25, 2026 ? early", "client: Norwood Dental | amount: $8,500 a month | start: October 1, 2026 | until: March 31, 2027 | then: Renews only if you both agree | signed: September 25, 2026 ? early"],
  "a2": ["client: Birchwell Software | amount: $6,200 a month | start: September 1, 2026 | until: August 31, 2027 | early: With 60 days' notice | then: Renews for 12 months | notice: 60 days | signed: August 21, 2026 ?", "client: Birchwell Software | amount: $6,200 a month | start: September 1, 2026 | until: August 31, 2027 | early: With 60 days' notice | then: Renews for 12 months | notice: 60 days | signed: August 21, 2026 ?"],
  "c1": ["client: Larkfield Energy | amount: $8,000 a month | steps: $9,500 a month | signed: December 11, 2026 ? start until", "client: Larkfield Energy | amount: $8,000 a month | steps: $9,500 a month | signed: December 11, 2026 ? start until"],
  "c2": ["client: Juniper Field | steps: $7,250 a month | signed: December 2, 2026 ? amount start until", "client: Juniper Field | steps: $7,250 a month | signed: December 2, 2026 ? amount start until"],
  "c3": ["client: Kestrel Bio | amount: $5,000 a month | steps: $6,000 a month | signed: December 15, 2026 ? start until", "client: Kestrel Bio | amount: $5,000 a month | steps: $6,000 a month | signed: December 15, 2026 ? start until"],
  "d1": ["client: ? | amount: $9,000 a month | start: November 2, 2026 | until: May 1, 2027 | early: With 30 days' notice | then: Ends | signed: October 21, 2026 ? name", "client: ? | amount: $9,000 a month | start: November 2, 2026 | until: May 1, 2027 | early: With 30 days' notice | then: Ends | signed: October 21, 2026 ? name"],
  "d2": ["client: Dunmere Freight Canada | amount: $7,000 a month | start: January 11, 2027 | until: July 10, 2027 | early: With 30 days' notice | notice: 30 days | signed: December 18, 2026 ? then", "client: Dunmere Freight Canada | amount: $7,000 a month | start: January 11, 2027 | until: July 10, 2027 | early: With 30 days' notice | notice: 30 days | signed: December 18, 2026 ? then"],
  "d3": ["client: ? | amount: $5,500 a month | start: January 4, 2027 | until: Month to month | notice: 14 days | signed: December 21, 2026 ? name", "client: Harborline Data | amount: $5,500 a month | start: January 4, 2027 | until: Month to month | notice: 14 days | signed: December 21, 2026 ?"],
  "e1": ["client: Millbrook AI | start: January 4, 2027 | until: Month to month | notice: 14 days ? amount signed", "client: Millbrook AI | start: January 4, 2027 | until: Month to month | notice: 14 days | signed: December 15, 2026 ? amount"],
  "e2": ["client: Alderbrook Labs | start: October 5, 2026 | until: October 4, 2027 | early: With 30 days' notice | then: Ends | signed: September 29, 2026 ? amount", "client: Alderbrook Labs | start: October 5, 2026 | until: October 4, 2027 | early: With 30 days' notice | then: Ends | signed: September 29, 2026 ? amount"],
  "e3": ["client: Kestrel Bio | start: January 4, 2027 | until: July 2, 2027 | early: With 14 days' notice | notice: 14 days | signed: December 19, 2026 ? amount then", "client: Kestrel Bio | start: January 4, 2027 | until: July 2, 2027 | early: With 14 days' notice | notice: 14 days | signed: December 19, 2026 ? amount then"],
  "e4": ["client: Larkfield Energy | start: February 1, 2027 | until: July 30, 2027 | signed: December 20, 2026 ? amount then early", "client: Larkfield Energy | start: February 1, 2027 | until: July 30, 2027 | early: With 30 days' notice | notice: 30 days | signed: December 20, 2026 ? amount then"],
  "h1": ["client: Birchwell Software | amount: $6,000 a month | steps: $7,500 a month | steps1: $9,000 a month | start: January 2027 | until: December 31, 2027 | early: No | then: Ends | signed: December 4, 2026 ?", "client: Birchwell Software | amount: $6,000 a month | steps: $7,500 a month | steps1: $9,000 a month | start: January 2027 | until: December 31, 2027 | early: No | then: Ends | signed: December 4, 2026 ?"],
  "h2": ["client: Harborline Data | amount: $5,000 a month | steps: $6,500 a month | steps1: $8,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | then: Month to month | notice: 30 days | signed: December 9, 2026 ?", "client: Harborline Data | amount: $5,000 a month | steps: $6,500 a month | steps1: $8,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | then: Month to month | notice: 30 days | signed: December 9, 2026 ?"],
  "h3": ["client: Dunmere Freight | amount: $5,000 a month | steps: $6,000 a month | steps1: $7,000 a month | steps2: $8,000 a month | start: January 1, 2027 | until: December 31, 2027 | early: With 60 days' notice | then: Ends | signed: December 8, 2026 ?", "client: Dunmere Freight | amount: $5,000 a month | steps: $6,000 a month | steps1: $7,000 a month | steps2: $8,000 a month | start: January 1, 2027 | until: December 31, 2027 | early: With 60 days' notice | then: Ends | signed: December 8, 2026 ?"],
  "p1": ["client: Norwood Dental | amount: $4,000 a month | start: January 4, 2027 | until: July 3, 2027 | early: With 30 days' notice | then: Month to month | notice: 30 days | signed: December 16, 2026 ?", "client: Norwood Dental | amount: $4,000 a month | start: January 4, 2027 | until: July 3, 2027 | early: With 30 days' notice | then: Month to month | notice: 30 days | signed: December 16, 2026 ?"],
  "p2": ["client: Pinecrest Labs | amount: $10,000 a month | start: November 16, 2026 | until: May 15, 2027 | early: With 30 days' notice | then: Renews only if you both agree | signed: November 10, 2026 ?", "client: Pinecrest Labs | amount: $10,000 a month | start: November 16, 2026 | until: May 15, 2027 | early: With 30 days' notice | then: Renews only if you both agree | signed: November 10, 2026 ?"],
  "p3": ["client: Coppervale Health | amount: $12,000 a month | start: September 14, 2026 | until: September 13, 2027 | early: With 60 days' notice | then: Renews for 12 months | notice: 60 days | signed: September 2, 2026 ?", "client: Coppervale Health | amount: $12,000 a month | start: September 14, 2026 | until: September 13, 2027 | early: With 60 days' notice | then: Renews for 12 months | notice: 60 days | signed: September 2, 2026 ?"],
  "p4": ["client: Alderbrook Labs | amount: $7,800 a month | start: January 1, 2027 | until: September 30, 2027 | early: With 30 days' notice, from April 1 | then: Ends | signed: December 12, 2026 ?", "client: Alderbrook Labs | amount: $7,800 a month | start: January 1, 2027 | until: September 30, 2027 | early: With 30 days' notice, from April 1 | then: Ends | signed: December 12, 2026 ?"],
  "A1": ["client: Alderbrook Labs | amount: $7,000 a month | start: February 1, 2027 | until: July 31, 2027 | signed: January 9, 2027 ? then early"],
  "A2": ["client: Birchwell Software | amount: $5,500 a month | start: March 1, 2027 | until: February 29, 2028 | early: Any day | notice: None ? then signed"],
  "A3": ["client: Juniper Field | amount: $6,000 a month | start: January 4, 2027 | until: December 31, 2027 | notice: 30 days ? then early signed"],
  "C4": ["client: Norwood Dental |  ? amount start until signed"],
  "C5": ["client: Dunmere Freight | amount: $9,000 a month | signed: September 22, 2026 ? start until"],
  "C6": ["client: Pinecrest Labs | signed: December 1, 2026 ? amount start until"],
  "C7": ["client: Harborline Data | amount: $6,000 a month | steps: $6,600 a month | until: December 31, 2027 | signed: December 10, 2026 ? start then early"],
  "D4": ["client: ? | amount: $6,000 a month | start: January 11, 2027 | until: July 10, 2027 | then: Ends | signed: December 16, 2026 ? name early"],
  "D5": ["client: Larkfield Energy Services | amount: $8,000 a month | start: January 4, 2027 | until: Month to month | notice: 30 days | signed: December 18, 2026 ?"],
  "E5": ["client: ? | start: January 11, 2027 | until: Month to month | notice: 30 days | signed: December 20, 2026 ? name amount"],
  "E6": ["client: Coppervale Health | start: January 4, 2027 | until: June 30, 2027 | early: With 14 days' notice | notice: 14 days ? amount then signed"],
  "E7": ["client: Millbrook AI | start: January 4, 2027 ? amount until signed"],
  "E8": ["client: Norwood Dental | early: With 14 days' notice | notice: 14 days ? amount start until signed"],
  "H4": ["client: Birchwell Software | amount: $6,000 a month | steps: $6,600 a month | start: January 1, 2027 | until: December 31, 2028 | early: With 60 days' notice | notice: 60 days ? then signed"],
  "H5": ["client: Harborline Data |  ? amount start until signed"],
  "H6": ["client: Kestrel Bio | start: January 4, 2027 | until: Month to month ? amount notice signed"],
  "H7": ["client: Dunmere Freight | amount: $7,000 a month | steps: $5,000 a month | steps1: $7,000 a month | start: January 2027 | until: September 30, 2027 | early: No | then: Ends ? signed"],
  "S1": ["client: Larkfield Energy | amount: $7,500 a month | start: January 4, 2027 | until: Month to month | notice: 30 days ? signed"],
  "S2": ["client: Larkfield Energy | amount: $7,500 a month | start: January 4, 2027 | until: Month to month ? notice signed"],
  "S3": ["client: Pinecrest Labs | amount: $9,000 a month | start: January 4, 2027 | until: June 30, 2027 | early: With 30 days' notice | notice: 30 days ? then signed"],
  "S4": ["client: ? | amount: $9,000 a month | start: January 4, 2027 ? name until signed"],
  "T1": ["client: Norwood Dental | amount: $5,000 a month | start: January 4, 2027 ? until signed"],
  "B1": ["client: Kestrel Bio | amount: $7,200 a month | start: January 18, 2027 | until: July 17, 2027 | early: With 30 days' notice | then: Month to month | notice: 30 days | signed: January 7, 2027 ?", "client: Kestrel Bio | amount: $7,200 a month | start: January 18, 2027 | until: July 17, 2027 | early: With 30 days' notice | then: Month to month | notice: 30 days | signed: January 7, 2027 ?"],
  "B2": ["client: Birchwell Software | amount: $9,000 a month | start: January 11, 2027 | until: July 10, 2027 | early: With 30 days' notice | notice: 30 days ? then signed", "client: Birchwell Software | until: July 10, 2027 ? amount start then early signed"],
  "B3": ["client: Alderbrook Labs | amount: $6,400 a month | start: March 1, 2027 | until: August 31, 2027 | early: With 21 days' notice | notice: 21 days ? then signed", "client: Alderbrook Labs | start: March 1, 2027 | until: August 31, 2027 | early: With 21 days' notice | notice: 21 days ? amount then signed"],
  "B4": ["client: Dunmere Freight | amount: $5,800 a month | start: January 4, 2027 | until: December 31, 2027 ? then early signed", "client: Dunmere Freight | amount: $5,800 a month | start: January 4, 2027 | until: December 31, 2027 ? then early signed"],
  "B5": ["client: Millbrook AI |  ? amount start until signed", "client: Millbrook AI | amount: $13,000 a month | start: January 11, 2027 | notice: 14 days ? until signed"],
  "B6": ["client: Juniper Field | amount: $36,000 once | start: January 25, 2027 | until: April 23, 2027 | payments: Half and half ? signed", "client: Juniper Field | amount: $36,000 once | until: April 23, 2027 | payments: Half and half ? start signed"],
  "B7": ["client: Norwood Dental | amount: $24,000 once | start: January 11, 2027 | until: March 12, 2027 | signed: December 22, 2026 ? payments", "client: Norwood Dental | amount: $24,000 once | start: January 11, 2027 | until: March 12, 2027 | signed: December 22, 2026 ? payments"],
  "B8": ["client: ? | amount: $4,000 a month | steps: $8,000 a month | start: January 4, 2027 | until: December 31, 2027 ? name then early signed", "client: Larkfield Energy | amount: $4,000 a month | steps: $8,000 a month | start: January 4, 2027 | until: December 31, 2027 | then: Ends | signed: December 15, 2026 ? early"],
  "B9": ["client: ? | until: June 30, 2027 | signed: December 17, 2026 ? name kind start", "client: Pinecrest Labs | until: June 30, 2027 | signed: December 17, 2026 ? kind start"],
  "B10": ["client: Harborline Data | amount: $10,500 a month | start: January 1, 2027 | until: December 31, 2027 ? then early signed", "client: Harborline Data | amount: $10,500 a month | start: January 1, 2027 | until: December 31, 2027 | then: Renews for 12 months | signed: December 1, 2026 ? early"],
  "B11": ["client: Coppervale Health | amount: $9,250 a month | start: February 1, 2027 | until: January 31, 2028 | then: Ends | signed: December 21, 2026 ? early", "client: Coppervale Health | amount: $9,250 a month | start: February 1, 2027 | until: January 31, 2028 | then: Ends | signed: December 21, 2026 ? early"],
  "B12": ["client: Birchwell Software | start: January 11, 2027 | until: April 2, 2027 ? amount then early signed", "client: Birchwell Software | start: January 11, 2027 | until: April 2, 2027 ? amount then early signed"],
  "B13": ["client: ? | early: With 7 days' notice | notice: 7 days ? name amount start until signed", "client: Juniper Field | start: January 11, 2027 | early: With 7 days' notice | notice: 7 days ? amount until signed"],
  "B14": ["client: Alderbrook Labs |  ? amount start until signed", "client: Alderbrook Labs | start: January 8, 2027 | until: June 25, 2027 ? amount then early signed"],
  "G1": ["client: Norwood Dental | amount: $6,000 a month | steps: $6,900 a month | start: January 4, 2027 | until: December 31, 2027 | early: With 30 days' notice | notice: 30 days | signed: December 19, 2026 ? then", "client: Norwood Dental | amount: $6,000 a month | steps: $6,900 a month | start: January 4, 2027 | until: December 31, 2027 | early: With 30 days' notice | notice: 30 days | signed: December 19, 2026 ? then"],
  "G2": ["client: ? | signed: December 15, 2026 ? name amount start until", "client: Larkfield Energy | signed: December 15, 2026 ? amount start until"],
  "G3": ["client: ? | amount: $9,000 a month | start: February 1, 2027 | early: With 30 days' notice ? name until signed", "client: ? | amount: $9,000 a month | start: February 1, 2027 | until: October 31, 2027 | early: With 30 days' notice | then: Ends | signed: December 18, 2026 ? name"],
  "G4": ["client: Pinecrest Labs | start: January 11, 2027 | signed: December 20, 2026 ? amount until", "client: Pinecrest Labs | start: January 11, 2027 | notice: 30 days | signed: December 20, 2026 ? amount until"],
  "G5": ["client: Juniper Field | notice: 45 days | signed: December 21, 2026 ? amount start until", "client: Juniper Field | start: January 4, 2027 | notice: 45 days | signed: December 21, 2026 ? amount until"],
  "G6": ["client: Millbrook AI | amount: $6,000 a month | steps: $7,000 a month | steps1: $8,000 a month | start: January 4, 2027 | until: April 30, 2027 | early: With 15 days' notice | notice: 15 days ? then signed", "client: Millbrook AI | amount: $6,000 a month | steps: $7,000 a month | steps1: $8,000 a month | start: January 4, 2027 | until: April 30, 2027 | early: With 15 days' notice | then: Ends ? signed"],
  "G7": ["client: Birchwell Software | start: January 4, 2027 ? amount until signed", "client: Birchwell Software | amount: $3,800 a month | start: January 4, 2027 ? until signed"],
  "G8": ["client: ? | start: February 1, 2027 | until: January 31, 2028 | early: With 30 days' notice | then: Month to month | notice: 30 days ? name amount signed", "client: Dunmere Freight | amount: $6,500 a month | start: February 1, 2027 | until: January 31, 2028 | early: With 30 days' notice | then: Month to month | notice: 30 days ? signed"],
  "G9": ["client: ? | amount: $10,000 a month | start: January 4, 2027 | until: June 30, 2027 | then: Month to month ? name early signed", "client: ? | amount: $10,000 a month | start: January 4, 2027 | until: June 30, 2027 | then: Month to month | notice: 30 days | signed: December 22, 2026 ? name early"],
  "K1": ["client: Alderbrook Labs | amount: $4,200 a month | start: January 4, 2027 | until: Month to month | notice: 30 days | signed: December 15, 2026 ?", "client: Alderbrook Labs | amount: $4,200 a month | start: January 4, 2027 | until: Month to month | notice: 30 days | signed: December 15, 2026 ?"],
  "K2": ["client: Coppervale Health | until: December 31, 2027 | then: Ends ? amount start early signed", "client: Coppervale Health | amount: $8,000 a month | steps: $8,800 a month | until: December 31, 2027 | then: Ends | signed: December 18, 2026 ? start early"],
  "K3": ["client: ? | amount: $6,300 a month | start: February 1, 2027 | until: January 31, 2028 | early: With 60 days' notice | notice: 60 days ? name then signed", "client: ? | amount: $6,300 a month | start: February 1, 2027 | until: January 31, 2028 | early: With 60 days' notice | notice: 60 days ? name then signed"],
  "K4": ["client: ? | start: January 18, 2027 | early: With 14 days' notice | notice: 14 days ? name amount until signed", "client: Kestrel Bio | start: January 18, 2027 | early: With 14 days' notice | notice: 14 days ? amount until signed"],
  "K5": ["client: Millbrook AI | start: January 11, 2027 | until: January 10, 2028 | early: With 30 days' notice | then: Ends | signed: December 19, 2026 ? amount", "client: Millbrook AI | start: January 11, 2027 | until: January 10, 2028 | early: With 30 days' notice | then: Ends | signed: December 19, 2026 ? amount"],
  "K6": ["client: Pinecrest Labs | amount: $5,000 a month | steps: $6,000 a month | steps1: $7,000 a month | steps2: $8,000 a month | start: January 1, 2027 | until: December 31, 2027 | early: With 30 days' notice | then: Ends ? signed", "client: Pinecrest Labs | amount: $5,000 a month | steps: $6,000 a month | steps1: $7,000 a month | steps2: $8,000 a month | start: January 1, 2027 | until: December 31, 2027 | early: With 30 days' notice | then: Ends | signed: December 11, 2026 ?"],
  "K7": ["client: ? | amount: $6,000 a month ? name start until signed", "client: Harborline Data | amount: $6,000 a month | signed: October 28, 2026 ? start until"],
  "K8": ["client: Birchwell Software | amount: $8,250 a month | start: January 18, 2027 | until: July 16, 2027 | then: Renews only if you both agree | signed: December 21, 2026 ? early", "client: Birchwell Software | amount: $8,250 a month | start: January 18, 2027 | until: July 16, 2027 | then: Renews only if you both agree | signed: December 21, 2026 ? early"],
  "K9": ["client: Larkfield Energy Partners | start: January 11, 2027 ? amount until signed", "client: Larkfield Energy Partners | amount: $20,000 once | start: January 11, 2027 | payments: Half and half | signed: December 18, 2026 ? until"],
  "K10": ["client: ? | start: January 4, 2027 | until: Month to month | notice: 14 days ? name amount signed", "client: Juniper Field | start: January 4, 2027 | until: Month to month | notice: 14 days | signed: December 17, 2026 ? amount"],
  "L1": ["client: Norwood Dental | early: With 45 days' notice | notice: 45 days | signed: December 20, 2026 ? amount start until"],
  "L2": ["client: Larkfield Energy | start: January 11, 2027 | until: June 30, 2027 ? amount then early signed"],
  "L3": ["client: Coppervale Health | amount: $7,600 a month | start: January 4, 2027 | until: December 31, 2027 | notice: 30 days ? then early signed"],
  "L4": ["client: Pinecrest Labs | until: 6 months from the first day | then: Month to month ? amount start early signed"],
  "L5": ["client: Harborline Data |  ? amount start until notice signed"],
  "L6": ["client: Kestrel Bio | amount: $9,400 a month | start: January 18, 2027 | until: October 17, 2027 | early: With 30 days' notice | then: Renews for 9 months | notice: 30 days ? signed"],
  "L7": ["client: Birchwell Software | amount: $9,000 a month | start: February 1, 2027 | until: Month to month ? notice signed"],
  "L8": ["client: Juniper Field | amount: $8,000 a month | start: January 1, 2027 | until: December 31, 2027 | then: Renews for 12 months | signed: December 16, 2026 ? early"],
  "L9": ["client: Alderbrook Labs | amount: $6,100 a month | start: January 4, 2027 | until: June 30, 2027 ? then early signed"],
  "L10": ["client: ? | start: January 11, 2027 | early: With 30 days' notice | notice: 30 days ? name amount until signed"],
  "L11": ["client: Dunmere Freight | amount: $5,900 a month | start: February 1, 2027 | until: July 31, 2027 ? then early signed"],
  "L12": ["client: Coppervale Health | amount: $6,000 a month | until: Month to month | notice: 30 days ? start signed"],
  "N1": ["client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days | signed: December 21, 2026 ? then", "client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days | signed: December 21, 2026 ? then"],
  "N2": ["client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 15 days' notice | notice: 15 days | signed: December 21, 2026 ? then", "client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 15 days' notice | notice: 15 days | signed: December 21, 2026 ? then"],
  "N3": ["client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days | signed: December 21, 2026 ? then", "client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days | signed: December 21, 2026 ? then"],
  "N4": ["client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days | signed: December 21, 2026 ? then", "client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days | signed: December 21, 2026 ? then"],
  "N5": ["client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 45 days' notice | notice: 45 days | signed: December 21, 2026 ? then", "client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 45 days' notice | notice: 45 days | signed: December 21, 2026 ? then"],
  "N6": ["client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days | signed: December 21, 2026 ? then", "client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice | notice: 30 days | signed: December 21, 2026 ? then"],
  "N7": ["client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | notice: 30 days | signed: December 21, 2026 ? then early", "client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | notice: 30 days | signed: December 21, 2026 ? then early"],
  "N8": ["client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: No | signed: December 21, 2026 ? then", "client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: No | signed: December 21, 2026 ? then"],
  "N9": ["client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice, from April 4 | notice: 30 days | signed: December 21, 2026 ? then", "client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice, from April 4 | notice: 30 days | signed: December 21, 2026 ? then"],
  "N10": ["client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 14 days' notice | notice: 14 days | signed: December 21, 2026 ? then", "client: Norwood Dental | amount: $7,500 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 14 days' notice | notice: 14 days | signed: December 21, 2026 ? then"],
  "P1": ["client: ? | amount: $8,000 a month | start: January 11, 2027 | until: July 9, 2027 | signed: December 18, 2026 ? name then early", "client: ? | amount: $8,000 a month | start: January 11, 2027 | until: July 9, 2027 | signed: December 18, 2026 ? name then early"],
  "P2": ["client: ? | amount: $9,500 a month | start: February 1, 2027 | until: January 31, 2028 | early: With 60 days' notice | notice: 60 days | signed: January 4, 2027 ? name then", "client: ? | amount: $9,500 a month | start: February 1, 2027 | until: January 31, 2028 | early: With 60 days' notice | notice: 60 days | signed: January 4, 2027 ? name then"],
  "P3": ["client: ? | amount: $6,000 a month | start: January 4, 2027 | until: June 30, 2027 | signed: December 17, 2026 ? name then early", "client: ? | amount: $6,000 a month | start: January 4, 2027 | until: June 30, 2027 | signed: December 17, 2026 ? name then early"],
  "Q1": ["client: Birchwell Software | amount: $12,000 a month | steps: $9,000 a month | steps1: $6,000 a month | start: January 4, 2027 | until: December 31, 2027 | early: With 30 days' notice | notice: 30 days ? then signed", "client: Birchwell Software | amount: $12,000 a month | steps: $9,000 a month | steps1: $6,000 a month | start: January 4, 2027 | until: December 31, 2027 | early: With 30 days' notice | notice: 30 days ? then signed"],
  "Q2": ["client: Kestrel Bio | amount: $10,000 a month | steps: $7,500 a month | steps1: $5,000 a month | start: February 1, 2027 ? until signed", "client: Kestrel Bio | amount: $10,000 a month | steps: $7,500 a month | steps1: $5,000 a month | start: February 1, 2027 | until: January 31, 2028 ? then early signed"],
  "Q3": ["client: Dunmere Freight | amount: $8,500 a month | start: January 11, 2027 | until: January 10, 2028 ? then early signed", "client: Dunmere Freight | amount: $8,500 a month | start: January 11, 2027 | until: January 10, 2028 ? then early signed"],
  "Q4": ["client: Coppervale Health | amount: $7,000 a month | start: February 1, 2027 | until: July 31, 2027 ? then early signed", "client: Coppervale Health | amount: $7,000 a month | start: February 1, 2027 | until: July 31, 2027 ? then early signed"],
  "Q5": ["client: Pinecrest Labs | amount: $4,000 a month | steps: $5,000 a month | steps1: $6,000 a month | steps2: $7,500 a month | start: January 1, 2027 ? until signed", "client: Pinecrest Labs | amount: $4,000 a month | steps: $5,000 a month | steps1: $6,000 a month | steps2: $7,500 a month | start: January 1, 2027 ? until signed"],
  "D1": ["client: Millbrook AI | start: January 11, 2027 | until: Month to month | notice: 30 days ? amount signed", "client: Millbrook AI | start: January 11, 2027 | until: Month to month | notice: 30 days ? amount signed"],
  "D2": ["client: Alderbrook Labs | amount: $59,800 once | start: January 4, 2027 | until: July 2, 2027 ? payments signed", "client: Alderbrook Labs | start: January 4, 2027 | until: July 2, 2027 ? amount signed"],
  "D3": ["client: Harborline Data | amount: $8,400 a month | start: February 1, 2027 | until: January 31, 2028 ? then early signed", "client: Harborline Data | amount: $8,400 a month | start: February 1, 2027 | until: January 31, 2028 ? then early signed"],
  "D4b": ["client: Larkfield Energy | start: January 11, 2027 ? amount until signed", "client: Larkfield Energy | start: January 11, 2027 ? amount until signed"],
  "D5b": ["client: ? |  ? name amount start until signed", "client: Coppervale Health | until: March 31, 2027 ? amount start then early signed"],
  "J1": ["client: ? | amount: $5,500 a month | start: January 4, 2027 | until: December 31, 2027 ? name then early signed", "client: ? | amount: $5,500 a month | start: January 4, 2027 | until: December 31, 2027 ? name then early signed"],
  "W1": ["client: Norwood Dental | amount: $5,000 a month | start: January 11, 2027 | until: June 30, 2027 | early: With 30 days' notice | then: Month to month | notice: 30 days | signed: December 17, 2026 ?", "client: Norwood Dental | amount: $5,000 a month | start: January 11, 2027 | until: June 30, 2027 | early: With 30 days' notice | then: Month to month | notice: 30 days | signed: December 17, 2026 ?"],
  "W2": ["client: Kestrel Bio | amount: $3,800 a month | start: February 1, 2027 | until: Month to month | notice: 14 days ? signed", "client: Kestrel Bio | amount: $3,800 a month | start: February 1, 2027 | until: Month to month | notice: 14 days ? signed"],
  "W3": ["client: Alderbrook Labs | amount: $8,000 a month | start: January 18, 2027 | until: January 17, 2028 | early: With 30 days' notice | notice: 30 days ? then signed", "client: Alderbrook Labs | amount: $8,000 a month | start: January 18, 2027 | until: January 17, 2028 | early: With 30 days' notice | notice: 30 days ? then signed"],
  "X1": ["client: Larkfield Energy | amount: $6,400 a month | start: January 11, 2027 | until: October 10, 2027 | early: With 30 days' notice | notice: 30 days ? then signed"],
  "X2": ["client: Coppervale Health | amount: $9,250 a month | start: February 1, 2027 | until: July 31, 2027 | early: With 45 days' notice | then: Renews only if you both agree ? signed"],
  "X3": ["client: Pinecrest Labs | amount: $14,000 a month | steps: $9,000 a month | start: January 18, 2027 | notice: 30 days ? until signed"],
  "X4": ["client: ? | amount: $7,800 a month | start: March 1, 2027 | until: February 29, 2028 | then: Month to month | notice: 60 days ? name early signed"],
  "X5": ["client: Kestrel Bio | start: January 4, 2027 | until: Month to month | notice: 14 days ? amount signed"],
  "X6": ["client: Norwood Dental Partners | until: 1 year from the first day | early: With 14 days' notice | then: Ends ? amount start signed"],
  "X7": ["client: Birchwell Software | amount: $11,000 a month | start: January 1, 2027 | until: December 31, 2027 | notice: 30 days ? then early signed"],
  "X8": ["client: Alderbrook Labs | also: $5,000 | amount: $7,000 a month | start: February 1, 2027 | until: July 31, 2027 | then: Renews for 6 months | notice: 30 days ? early signed"],
  "X9": ["client: Dunmere Freight | amount: $6,000 a month | steps: $7,000 a month | steps1: $8,000 a month | start: January 2027 | until: December 31, 2027 ? then early signed"],
  "X10": ["client: Millbrook AI | amount: $210 an hour for up to 60 hours a month | start: January 25, 2027 | until: April 30, 2027 | early: With 7 days' notice | notice: 7 days ? then signed"],
  "X11": ["client: ? | amount: $4,500 a month | start: February 8, 2027 | early: With 30 days' notice, from May 8 | notice: 30 days ? name until signed"],
  "X12": ["client: Larkfield Energy Services | amount: $8,500 a month | start: February 1, 2027 | until: January 31, 2028 | early: With 60 days' notice | notice: 60 days ? then signed"],
  "X13": ["client: Coppervale Health | start: January 11, 2027 | until: May 30, 2027 | early: With 14 days' notice | notice: 14 days ? amount then signed"],
  "X14": ["client: Kestrel Bio | amount: $5,500 a month | share: 3% of new sales closed by the team | notice: 90 days ? start until signed"],
  "Y1": ["client: Harborline Data | amount: $12,000 a month | steps: $8,000 a month | steps1: $6,500 a month | start: March 1, 2027 | until: August 31, 2027 | early: With 30 days' notice, from June 1 | then: Month to month | notice: 30 days ? signed"],
  "Y2": ["client: Alderbrook Labs | amount: $8,000 a month | start: January 1, 2027 | until: December 31, 2027 | early: With 60 days' notice | then: Renews for 12 months | notice: 60 days ? signed"],
  "Y3": ["client: ? | amount: $42,000 once | start: February 15, 2027 | until: April 30, 2027 | payments: $14,000 on February 15 | payments1: $14,000 on March 15 | payments2: $14,000 on April 30 ? name signed"],
  "Y4": ["client: Millbrook AI | until: September 30, 2027 ? amount start then early signed"],
  "Y5": ["client: Coppervale Health | amount: $4,500 a month | until: Month to month | notice: 30 days ? start signed"],
  "Y6": ["client: Dunmere Freight | start: February 1, 2027 | until: January 31, 2028 | early: With 30 days' notice | notice: 30 days ? amount then signed"],
  "Y7": ["client: Pinecrest Labs | start: May 1, 2027 | early: With 45 days' notice | notice: 45 days ? amount until signed"],
  "Y8": ["client: ? | amount: $250 an hour | start: June 1, 2027 | until: August 31, 2027 | early: With 14 days' notice | notice: 14 days ? name hours minHours then signed"],
  "Y9": ["client: Kestrel Bio | start: January 4, 2027 | until: July 3, 2027 ? amount then early signed"],
  "Y10": ["client: Larkfield Energy | amount: $10,000 a month | start: January 4, 2027 | until: June 30, 2027 | then: Ends ? early signed"],
  "Y11": ["client: Norwood Dental | amount: $5,000 a month | steps: $5,500 a month | early: With 30 days' notice, after the first 3 months | notice: 30 days ? start until signed"],
  "Y12": ["client: ? | amount: $8,200 a month | notice: 15 days ? name start until signed"],
  "Z1": ["client: Kestrel Bio | amount: $9,000 a month | start: January 4, 2027 | until: January 3, 2028 | early: With 30 days' notice, from April 4 | then: Renews for 6 months | notice: 30 days ? signed"],
  "Z2": ["client: Norwood Dental | start: February 1, 2027 | early: With 30 days' notice | notice: 30 days ? amount until signed"],
  "Z3": ["client: Birchwell Software | amount: $24,000 a quarter | start: January 1, 2027 | until: December 31, 2027 ? then early signed"],
  "Z4": ["client: ? | amount: $4,000 a month | early: With 14 days' notice | notice: 14 days ? name start until signed"],
  "Z5": ["client: Coppervale Health | start: March 1, 2027 | until: Month to month | notice: 30 days ? kind signed"],
  "Z6": ["client: Pinecrest Labs | start: February 8, 2027 | until: August 6, 2027 | notice: 21 days ? amount then early signed"],
  "Z7": ["client: Millbrook AI | amount: $8,000 a month | start: April 5, 2027 | notice: 15 days ? until signed"],
  "Z8": ["client: ? | start: July 1, 2027 | until: June 30, 2028 | notice: 60 days ? name amount then early signed"],
  "Z9": ["client: ? | amount: $5,200 a month | until: Month to month | notice: 30 days ? name start signed"],
  "Z10": ["client: Alderbrook Labs | amount: $6,800 a month | start: January 18, 2027 | until: July 16, 2027 | early: Any day | notice: None ? then signed"],
  "Z11": ["client: ? | amount: $6,000 a month | steps: $6,500 a month | start: January 1, 2027 | until: December 31, 2028 | early: With 90 days' notice | notice: 90 days ? name then signed"],
  "Z12": ["client: Coppervale Health | start: January 11, 2027 | until: February 19, 2027 ? amount signed"],
  "U1": ["client: Millbrook AI | amount: $7,000 a month | start: March 15, 2027 | until: December 31, 2027 | notice: 30 days ? then early first signed"],
  "U2": ["client: ? | start: February 3, 2027 | notice: 30 days ? name amount until signed"],
  "U3": ["client: Larkfield Group | amount: $13,000 a month | start: April 1, 2027 | until: March 31, 2028 | early: With 60 days' notice | notice: 60 days ? then signed"],
  "U4": ["client: Coppervale Health | amount: $8,000 a month | start: January 11, 2027 | until: July 10, 2027 | early: With 14 days' notice, from March 12 | notice: 14 days ? then signed"],
  "U5": ["client: ? | amount: $2,000 a month | until: Month to month | notice: 30 days ? name share start signed"],
  "U6": ["client: Pinecrest Labs | amount: $6,000 a month | until: 5 months from the first day | early: With 30 days' notice | notice: 30 days ? start then signed"],
  "U7": ["client: ? | start: January 6, 2027 | notice: 30 days ? name amount until signed"],
  "U8": ["client: Dunmere Freight | start: February 1, 2027 | until: January 31, 2028 | early: With 30 days' notice | notice: 30 days ? amount then signed"],
  "U9": ["client: Birchwell Software | start: February 1, 2027 | notice: 10 days ? amount until signed"],
  "U10": ["client: ? | start: March 1, 2027 | until: August 31, 2027 | early: With 15 days' notice | then: Renews only if you both agree ? name amount signed"],
  "U11": ["client: Juniper Field | start: February 15, 2027 | early: With 45 days' notice | notice: 45 days ? amount until signed"],
  "U12": ["client: Norwood Dental | amount: $5,600 a month | start: February 1, 2027 | until: January 31, 2028 | notice: 30 days ? then early signed"],
  "V1": ["client: Norwood Dental | amount: $4,200 a month | start: January 1, 2027 | until: June 30, 2027 | then: Ends ? early signed"],
  "V2": ["client: Kestrel Bio | amount: $10,000 a month | start: July 1, 2027 | until: June 30, 2029 | early: With 90 days' notice | notice: 90 days ? then signed"],
  "V3": ["client: Larkfield Energy | amount: $6,000 a month | start: February 1, 2027 | notice: 45 days ? until signed"],
  "V4": ["client: Coppervale Health | amount: $200 an hour | start: March 1, 2027 | until: June 30, 2027 | early: With 5 days' notice | notice: 5 days ? hours then signed"],
  "V5": ["client: Dunmere Freight | amount: $5,500 a month | until: 4 months from the first day | then: Month to month | notice: 30 days ? start early signed"],
  "V6": ["client: Harborline Data | amount: $6,000 a month | steps: $7,000 a month | start: March 1, 2027 | until: February 29, 2028 | early: With 30 days' notice | notice: 30 days ? then signed"],
  "V7": ["client: ? | start: May 3, 2027 | until: May 2, 2028 | early: With 30 days' notice | then: Renews only if you both agree ? name amount signed"],
  "V8": ["client: Alderbrook Labs | amount: $9,500 a month | start: January 11, 2027 | until: April 10, 2027 ? then early signed"],
  "V9": ["client: Millbrook AI | until: Month to month | notice: 60 days ? amount start signed"],
  "V10": ["client: ? | start: February 15, 2027 | until: August 14, 2027 | notice: 30 days ? name amount then early signed"],
};
/** One sentence about ending, in the place of the one in file N1: what the card says of leaving early. */
export const LEAVING: [string, string][] = [
  ["With 30 days' notice", "Either party may terminate this Agreement upon 30 days' prior written notice to the other."],
  ["With 30 days' notice", "The Company has the right to terminate this Agreement by providing the Consultant with thirty days' written notice."],
  ["With 30 days' notice", "This Agreement may be terminated by either Party with thirty (30) days written notice."],
  ["With 30 days' notice", "This Agreement may be terminated prior to its expiration by either party on thirty (30) days' written notice."],
  ["With 60 days' notice", "Client may cancel the engagement early by giving sixty (60) days' notice in writing."],
  ["With 14 days' notice", "Either party can end this Agreement with 14 days' notice, no reason needed."],
  ["With 30 days' notice", "Company shall be entitled to terminate this Agreement for convenience on not less than thirty (30) days' notice, in which event Consultant shall be paid for all work performed up to the termination date."],
  ["With 30 days' notice", "Either party may terminate this Agreement, with or without cause, by delivering thirty (30) days' notice to the address set out in Section 9."],
  ["With 30 days' notice", "Either party may terminate upon thirty (30) days' notice, or immediately if the other party materially breaches this Agreement."],
  ["With 30 days' notice", "Except for termination for cause, either party must give thirty (30) days' written notice to terminate this Agreement."],
  ["asked", "Either party may terminate this Agreement upon thirty (30) days' notice after the six-month anniversary of the Effective Date."],
  ["asked", "Either party may terminate this Agreement upon thirty (30) days' notice at the midpoint review only."],
  ["asked", "Either party may terminate this Agreement at the end of any quarter with thirty (30) days' notice."],
  ["asked", "Either party may decline to renew by giving thirty (30) days' notice before the end of the Term."],
  ["asked", "Either party may terminate this Agreement by giving written notice at least thirty (30) days before the end of the then-current term."],
  ["asked", "Either party may terminate this Agreement by giving notice thirty (30) days prior to the expiration of the Term, in which case it will not renew."],
  ["asked", "Consultant may terminate this Agreement upon thirty (30) days' notice."],
  ["asked", "Company may not terminate this Agreement during the first six months. Either party may terminate this Agreement upon thirty (30) days' notice."],
  ["asked", "Either party may terminate this Agreement upon thirty (30) days' notice, provided that no such notice may be given before July 1, 2027."],
  ["asked", "Either party may terminate this Agreement if the other fails to cure a breach within thirty (30) days of written notice."],
  ["asked", "Company may terminate this Agreement on thirty (30) days' notice if the Consultant is unable to perform the Services."],
  ["asked", "Either party may terminate this Agreement on thirty (30) days' notice in the event of a change of control."],
  ["asked", "Company may suspend the Services on ten (10) days' notice."],
  ["asked", "Either party may terminate the Portal License on thirty (30) days' notice."],
  ["asked", "Either party may end the weekly calls with 7 days' notice."],
  ["asked", "The Agreement will continue month to month after the Term. Either party may end it with 30 days' notice."],
  ["No", "Neither party may terminate this Agreement prior to the expiration of the Term except for a material breach by the other party."],
  ["No", "This Agreement may not be terminated by either party for convenience before the end of the Term."],
  ["No", "Neither the Company nor the Consultant may terminate this Agreement before January 3, 2028."],
  ["No", "The commitment is for the full twelve (12) months, and neither party may terminate this Agreement early."],
  ["asked", "Neither party may terminate this Agreement before March 31, 2027."],
  ["asked", "Neither party may terminate this Agreement early without paying the termination fee."],
  ["asked", "Neither party may terminate this Agreement early except as set out in Section 8."],
  ["With 30 days' notice", "Should either party wish to end this engagement early, thirty (30) days' written notice is required."],
  ["asked", "Early termination by either party requires thirty (30) days' written notice."],
  ["asked", "Early termination is subject to a fee equal to thirty (30) days' notice pay."],
  ["With 45 days' notice", "Notice of termination: either side, 45 days, at any time during the Term."],
  ["asked", "Either party may terminate this Agreement at the close of the pilot upon ten (10) days' notice."],
  ["asked", "Either party may terminate one or more deliverables upon ten (10) days' notice."],
  ["With 30 days' notice", "Either party may terminate this Agreement upon thirty (30) days' written notice; however, Company may terminate immediately for cause."],
  ["asked", "Upon a sale of the Company, either party may terminate this Agreement upon thirty (30) days' notice."],
  ["asked", "Upon thirty (30) days' notice of termination of the Lease, either party may terminate this Agreement."],
  ["With 30 days' notice, from March 5", "At any time following the first sixty (60) days, either party may terminate this Agreement upon thirty (30) days' notice."],
  ["asked", "Either party may terminate this Agreement early by paying one month's fee and giving thirty (30) days' notice."],
  ["asked", "Company may terminate this Agreement for convenience with thirty (30) days' notice subject to Board approval."],
  ["asked", "Either party may terminate this Agreement upon thirty (30) days' notice following completion of Phase One."],
  ["asked", "You can cancel at any time. We ask for 30 days."],
  ["asked", "Cancel at any time, just give us two weeks."],
  ["Any day", "Either party may cancel at any time."],
  ["asked", "Stop at any time; 30 days' heads-up is appreciated."],
  ["asked", "Cancel any time after the first month."],
  ["Any day", "You can stop whenever you want. No notice is needed."],
  ["asked", "Exit: any time, 30 days"],
  ["Any day", "Client may terminate at any time on written notice."],
  ["asked", "Client may terminate at any time with notice as set out in the Master Agreement."],
  ["asked", "Either party may terminate at any time without cause."],
  ["asked", "Termination: any time, for any reason."],
  ["asked", "Client can leave at any time and gets a refund of 30 days of fees."],
];
/** One way to write a price, in the place of LINE: what the card says, or the question. */
export const PRICED = "STATEMENT OF WORK\n\nClient: Norwood Dental\nConsultant: Vera Tran\nStart Date: February 1, 2027\nEnd Date: January 31, 2028\n\nLINE\n\nEither party may terminate this SOW at any time with 30 days' written notice.\n";
export const PRICES: [string, string][] = [
  ["$6,500 a month", "Client shall pay Consultant $6,500 per month. Any hours above 40 in a month are billed at $195 per hour."],
  ["$6,500 a month", "Monthly fee: $6,500 for up to 40 hours. Additional time is charged at an hourly rate of $195."],
  ["$6,500 a month", "Fees. Client shall pay a monthly retainer of Six Thousand Five Hundred Dollars ($6,500.00). Work outside the scope of this SOW shall be billed at Consultant's then-current hourly rate, presently $195.00 per hour."],
  ["$6,500 a month", "Retainer | $6,500 per month\nHourly rate for work outside the retainer | $195"],
  ["$6,500 a month", "The fee is $6,500 per month, which replaces the $5,900 per month charged under the previous statement of work."],
  ["$6,500 a month", "The monthly fee increases from $5,900 to $6,500 with this SOW."],
  ["$6,500 a month", "Client previously paid $5,900 per month. From the Start Date the fee is $6,500 per month."],
  ["$6,500 a month", "The fee is $6,500 per month (previously $5,900)."],
  ["$10,000 a month > $7,500 a month", "Phase 1 (Months 1-3): $10,000 per month\nPhase 2 (Months 4-12): $7,500 per month"],
  ["$10,000 a month > $7,500 a month", "Phase | Months | Monthly fee\nLaunch | 1-3 | $10,000\nSteady state | 4-12 | $7,500"],
  ["$10,000 a month > $7,500 a month", "Period | Fee per month\nMonths 1 through 3 | $10,000\nMonths 4 through 12 | $7,500"],
  ["$10,000 a month > $7,500 a month", "Consultant will be paid $10,000 per month for the first three months and $7,500 per month for the remaining nine months."],
  ["$10,000 a month > $7,500 a month", "Phase | Timing | Fee\nPhase 1: Stabilize | February - April 2027 | $10,000/month\nPhase 2: Run | May 2027 - January 2028 | $7,500/month"],
  ["asked: Which price did Norwood Dental choose? $10,000 a month / $7,500 a month", "The monthly fee is $10,000 for February, March and April 2027, and $7,500 thereafter."],
  ["$10,000 a month > $7,500 a month", "Fee: $10,000 per month for Phase 1 (February 1 to April 30, 2027) and $7,500 per month for Phase 2 (May 1, 2027 to January 31, 2028)."],
  ["$10,000 a month > $7,500 a month", "Phase 1 | Feb 1 - Mar 31, 2027 | $10,000 monthly\nPhase 2 | Apr 1 - Jul 31, 2027 | $7,500 monthly\nPhase 3 | Aug 1, 2027 - Jan 31, 2028 | $5,000 monthly"],
  ["asked: Which price did Norwood Dental choose? $10,000 a month / $7,500 a month", "Option A: $10,000 per month\nOption B: $7,500 per month"],
  ["asked: Which price did Norwood Dental choose? $7,500 a month / $10,000 a month", "Essentials | $7,500 per month\nComplete | $10,000 per month"],
  ["asked: Which price did Norwood Dental choose? $7,500 a month / $195 an hour", "The monthly fee is $7,500. The hourly rate is $195."],
  ["$6,500 a month", "Client will pay $6,500 per month, based on an hourly rate of $162.50 and 40 hours a month."],
  ["$6,500 a month", "Client will pay $6,500 per month. Consultant's standard hourly rate is $250; this retainer reflects a discount."],
  ["$6,500 a month", "Total monthly fee: $6,500\nOverage rate: $195/hour\nLate payment: 1.5% per month"],
  ["$6,500 a month", "Compensation: $6,500 per month, plus pre-approved expenses not to exceed $500 per month."],
  ["$6,500 a month", "Monthly Fee: $6,500. This fee is capped at $78,000 for the Term."],
  ["asked: Norwood Dental pays $1,200 a day. How much is that each month? $10,400 a month", "Client will pay $1,200 per day for approximately two days per week."],
  ["asked: Norwood Dental pays $1,200 a day. How much is that each month? $9,600 a month", "Day rate: $1,200\nExpected days: 8 per month"],
  ["asked: Norwood Dental pays $900 a day. How much is that each month? $7,200 a month", "Consultant's rate is $900 a day, 8 days a month, so $7,200 a month."],
  ["asked: Norwood Dental pays $900 a day. How much is that each month? $7,200 a month", "Rate: $900 a day. Usual month: 8 days, $7,200."],
  ["asked: Norwood Dental pays $1,350 a day. How much is that each month?", "Fees are $1,350 per diem, invoiced monthly."],
  ["asked: Norwood Dental pays $1,100 a day. How much is that each month?", "Consultant shall be paid at a daily rate of $1,100 for each day worked, up to a maximum of ten days in any calendar month."],
  ["asked: Norwood Dental pays $2,900 a week. How much is that each month? $12,566.67 a month", "Client shall pay $2,900 per week, invoiced weekly."],
  ["asked: Norwood Dental pays $2,900 a week. How much is that each month? $12,566.67 a month / $46,400 once", "Weekly fee: $2,900. Total for the 16-week Term: $46,400."],
  ["asked: Norwood Dental pays $4,600 every two weeks. How much is that each month? $9,966.67 a month", "Client shall pay Consultant $4,600 every two weeks."],
  ["asked: Norwood Dental pays $4,600 every two weeks. How much is that each month? $9,966.67 a month", "Fees: $4,600 bi-weekly. Client estimates total fees of $119,600 for the Term."],
  ["asked: Norwood Dental pays $4,600 every two weeks. How much is that each month? $9,966.67 a month", "Pay period | Every two weeks\nAmount per period | $4,600"],
  ["asked: Norwood Dental pays $1,400 a day. How much is that each month? $33,600 once", "The project fee is billed at $1,400 per day for 24 days, $33,600 in total."],
  ["asked: Norwood Dental pays $1,400 a day. How much is that each month? $18,200 a month", "Day rate | $1,400\nDays per week | 3"],
  ["asked: Norwood Dental pays $1,400 a day. How much is that each month?", "Consultant's day rate is $1,400. Half days are billed at $750."],
  ["asked: Norwood Dental pays $1,000 a day. How much is that each month? $13,000 a month", "Consultant works three days a week at $1,000 a day. Budget: not to exceed $13,000 in a month."],
  ["asked: Norwood Dental pays $2,250 a week. How much is that each month? $9,750 a month", "Compensation. Company will pay a fixed fee of $2,250 per week for the duration of the project."],
  ["asked: Norwood Dental pays $3,500 every two weeks. How much is that each month? $7,583.33 a month", "Payment of $3,500 will be made on alternate Fridays."],
  ["asked: Norwood Dental pays $3,500 every two weeks. How much is that each month? $7,583.33 a month", "Contractor will be paid $3,500 biweekly in accordance with Company's normal payroll cycle."],
  ["asked: Norwood Dental pays $1,250 a day. How much is that each month? $7,500 a month / $10,000 a month", "Rate: $1,250/day; estimated 6-8 days per month."],
];
