/**
 * A day written with no year (lib/nearDay.ts) is the one nearest to today, and a written year always wins. Then the four places
 * that read one: a drafted agreement's day 30 and day 90, a pasted call's date, "Sent within 48 hours of the call", and the end of
 * a signed engagement. Pure, on fixed days, so it says the same whenever it runs.
 *
 *   npx tsx scripts/test-near-day.mts
 */
import { nearDay } from "../lib/nearDay";
import { dayAfter } from "../lib/proposals/operator";
import { headerDate } from "../lib/proposals/quick";
import { checklist } from "../lib/proposals/library";
import { dayOfText, renewalFields, termEndOf } from "../lib/close/renewal";

let pass = 0;
let fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) return void (pass++, console.log(`PASS ${name}`));
  fail++;
  console.log(`FAIL ${name}\n      got ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
};
const at = (day: string, hour = "12:00") => Date.parse(`${day}T${hour}:00Z`);
const day = (raw: string, today: number) => ((t) => (t === null ? null : new Date(t).toISOString().slice(0, 10)))(nearDay(raw, today));

const DAYS: [today: string, typed: string, means: string][] = [
  ["2026-12-30", "January 5", "2027-01-05"],
  ["2026-12-30", "December 15", "2026-12-15"],
  ["2026-12-30", "June 15", "2027-06-15"],
  ["2026-12-30", "February 29", "2028-02-29"],
  ["2027-01-04", "December 15", "2026-12-15"],
  ["2027-01-04", "January 5", "2027-01-05"],
  ["2027-01-04", "February 29", "2028-02-29"],
  ["2027-06-15", "January 5", "2027-01-05"],
  ["2027-06-15", "June 15", "2027-06-15"],
  ["2027-06-15", "December 10", "2027-12-10"],
  ["2027-06-15", "December 20", "2026-12-20"],
  ["2028-02-29", "February 29", "2028-02-29"],
  ["2028-02-29", "December 15", "2027-12-15"],
  ["2028-02-29", "March 1", "2028-03-01"],
];
for (const [today, typed, means] of DAYS) check(`on ${today}, "${typed}" is ${means}`, day(typed, at(today)), means);
for (const hour of ["00:05", "23:55"]) check(`the same at ${hour} UTC`, day("January 5", at("2026-12-31", hour)), "2027-01-05");
for (const typed of ["Jan 5", "January 5th", "5 January", "Monday, January 5", "1/5", "1-5"]) check(`"${typed}" is January 5`, day(typed, at("2026-12-30")), "2027-01-05");
for (const [typed, means] of [["January 5, 2026", "2026-01-05"], ["2026-01-05", "2026-01-05"], ["1/5/26", "2026-01-05"], ["Jan 5 '29", "2029-01-05"], ["December 15, 2024", "2024-12-15"], ["February 29, 2024", "2024-02-29"]]) check(`a written year wins: "${typed}"`, day(typed, at("2026-12-30")), means);
for (const typed of ["", "in 2 weeks", "as soon as we sign", "week 3", "January 40"]) check(`"${typed}" is no day`, day(typed, at("2026-12-30")), null);

check("an agreement read on December 30: 30 days after January 5 is next year", dayAfter("January 5", 30, at("2026-12-30")), "February 4, 2027");
check("read on January 4: 30 days after December 15 is this month", dayAfter("December 15", 30, at("2027-01-04")), "January 14, 2027");
check("read on June 15: 30 days after July 1", dayAfter("July 1", 30, at("2027-06-15")), "July 31, 2027");
check("read on February 29: 30 days after it", dayAfter("February 29", 30, at("2028-02-29")), "March 30, 2028");
check("a start with its year is kept", dayAfter("January 5, 2028", 90, at("2026-12-30")), "April 4, 2028");
check("a start that is no day gives no date", dayAfter("two weeks after signing", 30, at("2026-12-30")), null);

check("a pasted call's date is as written", headerDate("Date: Dec 15\nVera: hello", at("2027-01-04")), "December 15");
check("a call on February 29 is not March 1", headerDate("Date: Feb 29", at("2028-03-01")), "February 29");

const speed = (callDate: string, today: number) => checklist({ blocks: [], fields: { "discovery.callDate": callDate }, signer: null, signerOnCall: null }, today).find((x) => x.id === "speed")?.ok;
check("a call on December 31, sent on January 1: within 48 hours", speed("December 31", at("2027-01-01")), true);
check("a call on December 15, sent on January 4: late", speed("December 15", at("2027-01-04")), false);

check("an engagement signed December 30 that starts January 5 for 3 months ends in April", termEndOf({ "term.startDate": "January 5", "term.initialMonths": "3" }, "2026-12-30T12:00:00Z"), "2027-04-05");
check("signed January 4, started December 15", termEndOf({ "term.startDate": "December 15", "term.initialMonths": "3" }, "2027-01-04T12:00:00Z"), "2027-03-15");
check("an end is after the signing: signed January 4, ends November 30", termEndOf({ "term.endDate": "November 30" }, "2027-01-04T12:00:00Z"), "2027-11-30");
check("the end typed on December 30", dayOfText("January 31", at("2026-12-30")), "2027-01-31");
check("a renewal is as long as the term before it", renewalFields({ "term.startDate": "December 1", "term.endDate": "March 1" }, "2027-03-01", at("2027-02-01"))["term.endDate"], "June 2, 2027");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
