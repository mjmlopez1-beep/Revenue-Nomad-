/**
 * Short SOWs with the terms real contracts have besides a price and a length, for scripts/test-money-sow.mts: how a project is paid,
 * a share or a bonus, one opt-out day, hours, another first payment, hours that can be cut, a fee for hiring the consultant away,
 * quarters, headings that are nobody, and the page a signing service adds. Under each, the check card ("= ") and the questions
 * ("? ") Merlin's rules alone must give. Read on March 2, 2027. Everybody in them is made up.
 */
import { shapes } from "./sow-shapes.mts";

export const TERMS_READ_ON = "2027-03-02";
export const TERMS = shapes(`
== payments
# Statement of Work
Client: Ginkgo Labs
Start date: March 1, 2027. End date: May 31, 2027.
The project fee is $12,000, paid as $4,000 on March 1, 2027, $5,000 on April 15, 2027 and $3,000 on May 31, 2027.
= client: Ginkgo Labs | amount: $12,000 once | start: March 1, 2027 | until: May 31, 2027 | payments: $4,000 on March 1 | payments1: $5,000 on April 15 | payments2: $3,000 on May 31
? signed
== optout
# Statement of Work
Client: Iris Health
The fee is $7,000 a month. The term runs from March 1, 2027 to August 31, 2027 and then ends.
The Client may opt out once, by April 18, 2027.
= client: Iris Health | amount: $7,000 a month | start: March 1, 2027 | until: August 31, 2027 | early: Once by April 18 | then: Ends
? signed
== firstpay
# Statement of Work
Client: Kelp Marine
The fee is $9,000 a month, starting March 10, 2027, month to month. Either party may end it with 30 days' notice.
The first payment, for March 10 to March 23, 2027, is $3,000. Full months start March 24, 2027.
= client: Kelp Marine | amount: $9,000 a month | first: $3,000 until full months start on March 24 | start: March 10, 2027 | until: Month to month | notice: 30 days
? signed
== onlyshare
# Statement of Work
Client: Larch Freight
The Client pays the Consultant a commission of 10% of revenue collected from deals the Consultant closes. There is no monthly fee.
Start date: March 1, 2027.
= client: Larch Freight | share: 10% of revenue collected from deals the Consultant closes | start: March 1, 2027
? kind [By the month / By the hour / For a project / Commission only] | amount | hours [Not sure] | until | then | early | notice | payments [At the start / Half and half / At the end] | signed
== bonus
# Statement of Work
Client: Maple Dental
The fee is $5,000 a month plus a success fee for every new clinic signed.
Start date: March 1, 2027, month to month with 30 days' notice.
= client: Maple Dental | amount: $5,000 a month | start: March 1, 2027 | until: Month to month | notice: 30 days
? share [Yes / No] | signed
== block
# Statement of Work
Client: Nettle Bio
10 hour block: $1,800 billed upfront.
Start date: March 1, 2027.
If the Client hires a consultant of the Consultant within twelve months, the Client pays a flat fee of $20,000.
= client: Nettle Bio | amount: $1,800 once | start: March 1, 2027 | payments: At the start
? until | signed
== laterstep
# Statement of Work
Client: Oakline Foods
Term: March 1, 2027 to August 31, 2027
Month 1: $6,000
Month 2 & beyond: $4,000 per month
= client: Oakline Foods | amount: $6,000 a month | steps: $4,000 a month | start: March 1, 2027 | until: August 31, 2027
? then | early | notice | signed
== quarters
# Statement of Work
Client: Juniper Field
Fee: $6,000 per month
Start date: March 1, 2027
For the first month, the monthly billing cycle ends on March 31, 2027.
Term: 6 months. After the first term the agreement continues quarter to quarter.
= client: ? | amount: $6,000 a month | start: March 1, 2027 | until: August 31, 2027 | then: Renews for 3 months
? name [Juniper Field] | early | notice | signed
== heading
# Partnership
Birchwell Software and Tran Advisory
The retainer is $6,000 a month from March 1, 2027.
Cost
Everything above is in the retainer.
= client: ? | amount: $6,000 a month | start: March 1, 2027
? name [Birchwell Software] | until | then | early | notice | signed
== capped
# Statement of Work
Client: Harborline Data
Billing Rate: $150/hr (Not to exceed 20 hours a month)
Start date: March 1, 2027, month to month with 30 days' notice.
= client: Harborline Data | amount: $150 an hour for up to 20 hours a month | start: March 1, 2027 | until: Month to month | notice: 30 days
? signed
== signline
# Statement of Work
Client: Coppervale Health
Fee: $6,000 per month
Term: March 1, 2027 to August 31, 2027
Signed
Name: ________ Date: ________
---
03 / 01 / 2027 Signed by A. Example
= client: Coppervale Health | amount: $6,000 a month | start: March 1, 2027 | until: August 31, 2027 | signed: March 1, 2027
? then | early | notice
== trail
# Statement of Work
Client: Coppervale Health
Fee: $6,000 per month
Term: March 1, 2027 to August 31, 2027
Date: ________
---
Audit trail
Sent for signature to Renee Oduya
02 / 24 / 2027
Viewed by Renee Oduya
02 / 25 / 2027
Signed by Renee Oduya
02 / 26 / 2027
The document has been completed.
= client: Coppervale Health | amount: $6,000 a month | start: March 1, 2027 | until: August 31, 2027 | signed: February 26, 2027
? then | early | notice
== waiting
# Statement of Work
Client: Coppervale Health
Fee: $6,000 per month
Term: March 1, 2027 to August 31, 2027
---
Audit trail
Sent for signature to Renee Oduya
02 / 24 / 2027
Sent for signature to Marcus Bell
02 / 24 / 2027
Signed by Renee Oduya
02 / 26 / 2027
= client: Coppervale Health | amount: $6,000 a month | start: March 1, 2027 | until: August 31, 2027
? then | early | notice | signed
== cut
# Statement of Work
Client: Millbrook AI
Fee: $8,000 per month
Start date: March 1, 2027
Term: 6 months, then month to month with 30 days' notice.
The Client may reduce the hours with 30 days' notice.
= client: Millbrook AI | amount: $8,000 a month | start: March 1, 2027 | until: August 31, 2027 | then: Month to month | cut: With 30 days' notice | notice: 30 days
? early [No / Yes, 30 days' notice / Not sure] | signed
== halves
# Statement of Work
Client: Pinecrest Labs
Fixed price: $24,000. 50% on signing, 50% on delivery.
Start date: March 1, 2027. End date: May 14, 2027.
= client: Pinecrest Labs | amount: $24,000 once | start: March 1, 2027 | until: May 14, 2027 | payments: Half and half
? signed
== monthtwo
# Statement of Work
Client: Dunmere Freight
The initial term is 7 weeks from March 1, 2027. The fee is $6,000 a month.
When we go into month 2 the term becomes month to month.
= client: Dunmere Freight | amount: $6,000 a month | start: March 1, 2027
? until [Month to month / April 18, 2027 / 1 month] | early | notice | signed
== prepaid
# Statement of Work
Client: Hazel Robotics
The project fee is $20,000, due on March 1, 2027.
Start date: March 1, 2027. End date: April 14, 2027.
Optional: $8,000 per month from April 15, 2027 for ongoing support.
= client: Hazel Robotics | amount: $20,000 once | start: March 1, 2027 | until: April 14, 2027 | payments: $20,000 on March 1
? signed
== juniper
# Statement of Work
Client: Coppervale Health
The fee is $4,000 a month from March 1, 2027 to May 31, 2027, then month to month.
The Client may opt out once, by May 31, 2027. After that either party may end it with 30 days' notice.
= client: Coppervale Health | amount: $4,000 a month | start: March 1, 2027 | until: May 31, 2027 | early: Once by May 31 | then: Month to month | notice: 30 days
? signed
== split
# Statement of Work
Client: Alderbrook Labs
Fixed fee: $16,000
$8,000 due on March 1, 2027
$8,000 due on May 3, 2027
Start date: March 1, 2027. End date: May 28, 2027.
= client: Alderbrook Labs | amount: $16,000 once | start: March 1, 2027 | until: May 28, 2027 | payments: $8,000 on March 1 | payments1: $8,000 on May 3
? signed
== weekly
# Statement of Work
Client: Kestrel Bio
Rate: $150 an hour for about 10 hours a week.
Start date: March 1, 2027, month to month with 30 days' notice.
= client: Kestrel Bio | amount: $150 an hour for about 10 hours a week | start: March 1, 2027 | until: Month to month | notice: 30 days
? signed
== nohours
# Statement of Work
Client: Nettle Bio
Rate: $150 an hour. The hours are agreed each month.
Start date: March 1, 2027, month to month with 30 days' notice.
= client: Nettle Bio | amount: $150 an hour | start: March 1, 2027 | until: Month to month | notice: 30 days
? hours [Not sure] | signed
== plain
# Statement of Work
Client: Norwood Dental
The fee is $4,000 a month. The term is 6 months from March 1, 2027, then month to month.
Either party may end it with 30 days' notice, also during the first term.
= client: Norwood Dental | amount: $4,000 a month | start: March 1, 2027 | until: August 31, 2027 | then: Month to month
? early [No / Yes, 30 days' notice / Not sure] | notice [30 days / Not sure] | signed
== renewsq
# Statement of Work
Client: Millbrook AI
The fee is $6,000 a month. The term runs from March 1, 2027 to May 31, 2027 and renews each quarter unless cancelled with 30 days' notice.
= client: Millbrook AI | amount: $6,000 a month | start: March 1, 2027 | until: May 31, 2027 | then: Renews for 3 months | notice: 30 days
? early | signed
== sprint
# Statement of Work
Client: Larkfield Energy
A 20-day sprint to map the clinics.
Month 1: $7,100. From month 2: $3,300 a month.
Work starts on March 1, 2027.
Once month 1 is over, the Client or the Consultant may end the work on 20 days' notice.
= client: Larkfield Energy | start: March 1, 2027 | notice: 20 days
? amount [$7,100 a month / $3,300 a month] | until | steps [$3,300 from April 2027 / No, the same price] | then | early [No / Yes, 20 days' notice / Not sure] | signed
== hourmonth
# Statement of Work
Client: Pinecrest Labs
Months 1-3: $90/hr = $2,700/month
Months 4-6: $70/hr = $1,400/month
Work starts on March 1, 2027 and runs for 6 months.
The work then goes on month to month unless the Client opts out on 30 days' notice.
= client: Pinecrest Labs | amount: $2,700 a month | steps: $1,400 a month | start: March 1, 2027 | until: August 31, 2027 | then: Month to month | notice: 30 days
? early [No / Yes, 30 days' notice / Not sure] | signed
`);
