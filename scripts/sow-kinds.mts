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
  "p1": ["client: Norwood Dental | amount: $4,000 a month | start: January 4, 2027 | until: July 3, 2027 | then: Month to month | notice: 30 days | signed: December 16, 2026 ? early", "client: Norwood Dental | amount: $4,000 a month | start: January 4, 2027 | until: July 3, 2027 | then: Month to month | notice: 30 days | signed: December 16, 2026 ? early"],
  "p2": ["client: ? | amount: $10,000 a month | until: May 15, 2027 | early: With 30 days' notice | notice: 30 days | signed: November 10, 2026 ? name start then", "client: Pinecrest Labs | amount: $10,000 a month | start: November 16, 2026 | until: May 15, 2027 | early: With 30 days' notice | then: Renews only if you both agree | signed: November 10, 2026 ?"],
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
  "H7": ["client: Dunmere Freight | amount: $7,000 a month | steps: $5,000 a month | steps1: $7,000 a month | start: January 2027 | until: September 30, 2027 | early: No ? then signed"],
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
  "B6": ["client: Juniper Field | amount: $36,000 once | start: January 25, 2027 | until: April 23, 2027 ? signed", "client: Juniper Field | amount: $36,000 once | until: April 23, 2027 ? start signed"],
  "B7": ["client: Norwood Dental | amount: $24,000 once | start: January 11, 2027 | until: March 12, 2027 | signed: December 22, 2026 ?", "client: Norwood Dental | amount: $24,000 once | start: January 11, 2027 | until: March 12, 2027 | signed: December 22, 2026 ?"],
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
  "K2": ["client: Coppervale Health | until: December 31, 2027 ? amount start then early signed", "client: Coppervale Health | amount: $8,000 a month | steps: $8,800 a month | until: December 31, 2027 | signed: December 18, 2026 ? start then early"],
  "K3": ["client: ? | amount: $6,300 a month | start: February 1, 2027 | until: January 31, 2028 | early: With 60 days' notice | notice: 60 days ? name then signed", "client: ? | amount: $6,300 a month | start: February 1, 2027 | until: January 31, 2028 | early: With 60 days' notice | notice: 60 days ? name then signed"],
  "K4": ["client: ? | start: January 18, 2027 | early: With 14 days' notice | notice: 14 days ? name amount until signed", "client: Kestrel Bio | start: January 18, 2027 | early: With 14 days' notice | notice: 14 days ? amount until signed"],
  "K5": ["client: Millbrook AI | start: January 11, 2027 | until: January 10, 2028 | early: With 30 days' notice | then: Ends | signed: December 19, 2026 ? amount", "client: Millbrook AI | start: January 11, 2027 | until: January 10, 2028 | early: With 30 days' notice | then: Ends | signed: December 19, 2026 ? amount"],
  "K6": ["client: Pinecrest Labs | amount: $5,000 a month | steps: $6,000 a month | steps1: $7,000 a month | steps2: $8,000 a month | start: January 1, 2027 | until: December 31, 2027 | early: With 30 days' notice | then: Ends ? signed", "client: Pinecrest Labs | amount: $5,000 a month | steps: $6,000 a month | steps1: $7,000 a month | steps2: $8,000 a month | start: January 1, 2027 | until: December 31, 2027 | early: With 30 days' notice | then: Ends | signed: December 11, 2026 ?"],
  "K7": ["client: ? | amount: $6,000 a month ? name start until signed", "client: Harborline Data | amount: $6,000 a month | signed: October 28, 2026 ? start until"],
  "K8": ["client: Birchwell Software | amount: $8,250 a month | start: January 18, 2027 | until: July 16, 2027 | then: Renews only if you both agree | signed: December 21, 2026 ? early", "client: Birchwell Software | amount: $8,250 a month | start: January 18, 2027 | until: July 16, 2027 | then: Renews only if you both agree | signed: December 21, 2026 ? early"],
  "K9": ["client: Larkfield Energy Partners | start: January 11, 2027 ? amount until signed", "client: Larkfield Energy Partners | amount: $20,000 once | start: January 11, 2027 | signed: December 18, 2026 ? until"],
  "K10": ["client: ? | start: January 4, 2027 | until: Month to month | notice: 14 days ? name amount signed", "client: Juniper Field | start: January 4, 2027 | until: Month to month | notice: 14 days | signed: December 17, 2026 ? amount"],
};
