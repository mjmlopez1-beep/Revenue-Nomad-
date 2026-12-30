/**
 * A day written with no year (lib/nearDay.ts) is read by what it is: an end, a renewal or a start comes after something, a call
 * held comes before today. A written year always wins, and of a range the first day counts. Every start and end month pair of a
 * signed engagement is worked out here day by day, a second way, and compared. Pure, on fixed days, so it says the same whenever
 * it runs.
 *
 *   npx tsx scripts/test-near-day.mts
 */
import { dayFrom, dayUpTo, pastDay, startDay } from "../lib/nearDay";
import { dayAfter } from "../lib/proposals/operator";
import { headerDate } from "../lib/proposals/quick";
import { checklist } from "../lib/proposals/library";
import { endAfter, renewalFields, termEndOf, termOf } from "../lib/close/renewal";

let pass = 0;
let fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) return void (pass++, console.log(`PASS ${name}`));
  fail++;
  console.log(`FAIL ${name}\n      got ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
};
const at = (day: string, hour = "12:00") => Date.parse(`${day}T${hour}:00Z`);
const text = (t: number | null) => (t === null ? null : new Date(t).toISOString().slice(0, 10));
const from = (raw: string, d: string) => text(dayFrom(raw, at(d)));
const upTo = (raw: string, d: string) => text(dayUpTo(raw, at(d)));

const DAYS: [today: string, typed: string, next: string, last: string][] = [
  ["2026-12-30", "January 5", "2027-01-05", "2026-01-05"],
  ["2026-12-30", "December 15", "2027-12-15", "2026-12-15"],
  ["2026-12-30", "December 30", "2026-12-30", "2026-12-30"],
  ["2026-12-30", "February 29", "2028-02-29", "2024-02-29"],
  ["2027-01-04", "December 15", "2027-12-15", "2026-12-15"],
  ["2027-06-15", "December 20", "2027-12-20", "2026-12-20"],
  ["2027-06-15", "June 14", "2028-06-14", "2027-06-14"],
  ["2028-02-29", "February 29", "2028-02-29", "2028-02-29"],
  ["2028-02-29", "March 1", "2028-03-01", "2027-03-01"],
  ["2097-03-01", "February 29", "2104-02-29", "2096-02-29"],
];
for (const [today, typed, next, last] of DAYS) check(`on ${today}, "${typed}": the next is ${next}, the last was ${last}`, [from(typed, today), upTo(typed, today)], [next, last]);
for (const hour of ["00:05", "23:55"]) check(`the same at ${hour} UTC`, [text(dayFrom("December 31", at("2026-12-31", hour))), text(dayUpTo("December 31", at("2026-12-31", hour)))], ["2026-12-31", "2026-12-31"]);
for (const typed of ["Jan 5", "Jan. 5", "January 5th", "5 January", "Monday, January 5", "1/5", "1-5"]) check(`"${typed}" is January 5`, from(typed, "2026-12-30"), "2027-01-05");
for (const [typed, means] of [["January 5, 2026", "2026-01-05"], ["2026-01-05", "2026-01-05"], ["1/5/26", "2026-01-05"], ["1-5-2026", "2026-01-05"], ["Jan 5 '29", "2029-01-05"], ["December 15, 2024", "2024-12-15"], ["February 29, 2024", "2024-02-29"]]) check(`a written year wins: "${typed}"`, [from(typed, "2026-12-30"), upTo(typed, "2026-12-30")], [means, means]);
for (const typed of ["", "in 2 weeks", "as soon as we sign", "week 3", "January 40", "3-4 weeks", "10-15 hours", "in 2-3 months", "5-10 business days"]) check(`"${typed}" is no day`, from(typed, "2026-12-30"), null);

// A range is not a year: "Jan 5-9" read as 2009.
for (const typed of ["Jan 5-9", "Jan 5 - 9", "January 5\u20139", "January 5th to 9th", "Jan 5 and 6", "5-9 January", "January 5 to February 9", "Jan 5 - Jan 9", "Jan 5-Feb 9", "1/5 - 1/9", "1/5 to 1/9"]) check(`"${typed}": its first day`, from(typed, "2026-12-30"), "2027-01-05");
for (const [typed, means] of [["Jan 5-9, 2028", "2028-01-05"], ["5-9 January 2028", "2028-01-05"], ["Dec 30 - Jan 5, 2028", "2027-12-30"], ["Jan 5 - Feb 9, 2028", "2028-01-05"], ["1/5/28 - 1/9/28", "2028-01-05"], ["Dec 30, 2027 to Jan 5, 2028", "2027-12-30"]]) check(`"${typed}": its first day, in its own year`, from(typed, "2026-12-30"), means);

/* ---------- a start comes with the signing, a call has been ---------- */
for (const [signed, typed, means] of [["2026-12-30", "January 5", "2027-01-05"], ["2027-01-04", "December 15", "2026-12-15"], ["2026-12-30", "June 1", "2027-06-01"], ["2027-06-15", "June 1", "2027-06-01"], ["2026-12-30", "August 1", null], ["2027-06-15", "March 1", null], ["2027-06-15", "March 1, 2027", "2027-03-01"]] as [string, string, string | null][]) check(`signed ${signed}, a start on "${typed}" is ${means ?? "in no year anybody can tell"}`, text(startDay(typed, at(signed))), means);
for (const [today, typed, means] of [["2027-01-04", "December 15", "2026-12-15"], ["2027-06-15", "December 10", "2026-12-10"], ["2027-06-15", "June 15", "2027-06-15"], ["2027-01-01", "December 31", "2026-12-31"]]) check(`on ${today}, a call on "${typed}" was ${means}`, text(pastDay(typed, at(today))), means);
check("a call held today in Tokyo, while it is still yesterday in UTC", text(pastDay("June 16", at("2027-06-15", "20:00"))), "2027-06-16");

check("an agreement read on December 30: 30 days after January 5 is next year", dayAfter("January 5", 30, at("2026-12-30")), "February 4, 2027");
check("read on January 4: 30 days after December 15 is this month", dayAfter("December 15", 30, at("2027-01-04")), "January 14, 2027");
check("read on June 15: 30 days after July 1", dayAfter("July 1", 30, at("2027-06-15")), "July 31, 2027");
check("read on June 15, a start on January 5 is in no year anybody can tell: the plan says day 30, no date", dayAfter("January 5", 30, at("2027-06-15")), null);
check("read on February 29: 30 days after it", dayAfter("February 29", 30, at("2028-02-29")), "March 30, 2028");
check("a start with its year is kept", dayAfter("January 5, 2028", 90, at("2026-12-30")), "April 4, 2028");
check("a start that is no day gives no date", dayAfter("two weeks after signing", 30, at("2026-12-30")), null);

check("a pasted call's date is as written", headerDate("Date: Dec 15\nVera: hello", at("2027-01-04")), "December 15");
check("a call on February 29 is not March 1", headerDate("Date: Feb 29", at("2028-03-01")), "February 29");

const speed = (callDate: string, today: number) => checklist({ blocks: [], fields: { "discovery.callDate": callDate }, signer: null, signerOnCall: null }, today).find((x) => x.id === "speed")?.ok;
check("a call on December 31, sent on January 1: within 48 hours", speed("December 31", at("2027-01-01")), true);
check("a call on December 15, sent on January 4: late", speed("December 15", at("2027-01-04")), false);
check("a call on December 10, sent on June 15: late, not six months ahead", speed("December 10", at("2027-06-15")), false);

/* ---------- a signed engagement's end ---------- */
const DAY = 86_400_000;
const WORDS = new Map<string, string>();
const words = (d: string) => {
  let w = WORDS.get(d);
  if (!w) WORDS.set(d, (w = new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })));
  return w;
};
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** Day after day until the words match: the second way. */
const walk = (typed: string, after: string) => { let d = plus(after, 1); while (words(d) !== typed) d = plus(d, 1); return d; };
{
  // The term as it was meant, its years known here and not to Merlin. Signed any day from 180 days before its start to 180 after,
  // while it still ran: the answer is that term, or the member is asked. Never another year.
  const wrong: unknown[] = [];
  const askedAt = new Set<number>();
  let [n, asked] = [0, 0];
  for (const y of [2026, 2027]) for (let m = 0; m < 12; m++) for (const dd of [1, 5, 15, 0]) {
    const start = new Date(Date.UTC(y, dd ? m : m + 1, dd)).toISOString().slice(0, 10);
    for (let em = 0; em < 12; em++) for (const ed of [1, 4, 5, 15, 0]) {
      const typed = words(new Date(Date.UTC(2027, ed ? em : em + 1, ed)).toISOString().slice(0, 10));
      const end = walk(typed, start);
      for (let ahead = -180; ahead <= 180; ahead += 12) {
        const signed = plus(start, -ahead);
        if (end <= signed) continue;
        const got = termOf({ "term.startDate": words(start), "term.endDate": typed }, `${signed}T12:00:00Z`);
        n++;
        if (got.end === null) asked++, askedAt.add(ahead);
        else if (got.end !== end || got.start !== start) wrong.push({ signed, start, end, got });
      }
    }
  }
  check(`every start and end month, ${n} terms: never another year`, [wrong.length, wrong.slice(0, 3)], [0, []]);
  check(`  the member is asked in ${asked} of them, only when it begins more than 120 days after signing`, [asked > 0, Math.min(...askedAt) > 120], [true, true]);
}
{
  const wrong: unknown[] = [];
  for (let k = 0; k < 731; k++) {
    const start = plus("2026-06-01", k);
    const end = plus(new Date(Date.UTC(+start.slice(0, 4) + 1, +start.slice(5, 7) - 1, +start.slice(8))).toISOString().slice(0, 10), -1);
    if (words(start) === "February 29" || words(end) === "February 29") continue;
    for (const lead of [0, 6, 30]) {
      const got = termEndOf({ "start.date": words(start), "term.endDate": words(end) }, `${plus(start, -lead)}T12:00:00Z`);
      if (got !== end) wrong.push({ start, lead, got, end });
      const next = renewalFields({ "term.startDate": words(start), "term.endDate": words(end) }, end, at(end));
      const span = Math.round((Date.parse(next["term.endDate"]) - Date.parse(next["term.startDate"])) / DAY);
      if (span < 360 || span > 370) wrong.push({ start, end, next });
    }
  }
  check("a full year from every day of two years ends a year on, and renews for a year", [wrong.length, wrong.slice(0, 3)], [0, []]);
}
check("signed December 30, January 5 to January 4", termEndOf({ "term.startDate": "January 5", "term.endDate": "January 4" }, "2026-12-30T12:00:00Z"), "2028-01-04");
check("an engagement signed December 30 that starts January 5 for 3 months ends in April", termEndOf({ "term.startDate": "January 5", "term.initialMonths": "3" }, "2026-12-30T12:00:00Z"), "2027-04-05");
check("signed January 4, started December 15", termEndOf({ "term.startDate": "December 15", "term.initialMonths": "3" }, "2027-01-04T12:00:00Z"), "2027-03-15");
check("signed January 5: November 1 to April 30 is running, and ends this April", termEndOf({ "term.startDate": "November 1", "term.endDate": "April 30" }, "2027-01-05T12:00:00Z"), "2027-04-30");
check("signed January 5: a 6 month term from November 1 ends in May", termEndOf({ "term.startDate": "November 1", "term.initialMonths": "6" }, "2027-01-05T12:00:00Z"), "2027-05-01");
check("signed October 1: January 1 to December 31 is next year's", termEndOf({ "term.startDate": "January 1", "term.endDate": "December 31" }, "2027-10-01T12:00:00Z"), "2028-12-31");
check("signed August 1: January 1 to December 31 could be either year, so the member is asked", termEndOf({ "term.startDate": "January 1", "term.endDate": "December 31" }, "2027-08-01T12:00:00Z"), null);
check("signed January 5: December 1 to December 31 is over, and the next is 11 months away, so the member is asked", termEndOf({ "term.startDate": "December 1", "term.endDate": "December 31" }, "2027-01-05T12:00:00Z"), null);
check("the start's year alone is enough", termEndOf({ "term.startDate": "January 1, 2028", "term.endDate": "December 31" }, "2027-08-01T12:00:00Z"), "2028-12-31");
check("so is the end's", termOf({ "term.startDate": "January 1", "term.endDate": "December 31, 2028" }, "2027-08-01T12:00:00Z"), { start: "2028-01-01", end: "2028-12-31" });
check("no start said: the first such day after signing", termEndOf({ "term.endDate": "December 20" }, "2027-01-04T12:00:00Z"), "2027-12-20");
check("an end with its year is kept", termEndOf({ "term.startDate": "January 5", "term.endDate": "January 4, 2027" }, "2026-06-30T12:00:00Z"), "2027-01-04");
check("the end typed on June 15 as December 20 is this December", endAfter("December 20", "2027-06-14"), "2027-12-20");
check("a renewal is as long as the term before it", renewalFields({ "term.startDate": "December 1", "term.endDate": "March 1" }, "2027-03-01", at("2027-02-01"))["term.endDate"], "June 2, 2027");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
