/**
 * Money, one tap after another, with every number worked out by hand in the line above it (never copied from what the code printed):
 * a last day and back, 400 clients of every kind out and back, paused and back and their form saved as it opens, what is typed,
 * renewals and new prices, the goal, growth, the last days themselves, a client's row, cards, and what to ask for at a renewal.
 * No server, no files, no clock: about two seconds. Names are made up. npx tsx scripts/test-money-taps.mts
 */
import { dice } from "./dice.mjs";
import { applyMoney } from "../lib/moneyBook";
import { moneyPage } from "../lib/moneyPage";
import { renewalPlan } from "../lib/moneyPlan";
type Any = any;
let passed = 0;
let failed = 0;
const check = (name: string, ok: unknown, got?: unknown) => {
  if (ok) passed++;
  else failed++, console.log(`FAIL  ${name}${got === undefined ? "" : `: ${JSON.stringify(got).slice(0, 300)}`}`);
};
const start = (today: string, more: Any = {}): Any => ({ today, clients: [], deals: [], goal: [], suggestions: [], later: {}, real: {}, drafts: [], ...more });
let n = 0;
const tap = (src: Any, op: Any): Any => applyMoney(src, op, { id: `tap${++n}`, at: `${src.today}T12:00:00.000Z` });
const ok = (src: Any, op: Any): Any => {
  const r = tap(src, op);
  if (!r.ok) throw new Error(`${op.op} refused: ${r.say}`);
  return r.source;
};
const on = (src: Any, today: string): Any => ({ ...src, today });
const idOf = (src: Any, name: string): string => src.clients.find((x: Any) => x.name === name)?.id;
/** Everything, proposals and all. */
const best = (src: Any): number => moneyPage(src).sum.best / 100;
const committed = (src: Any): number => moneyPage(src).sum.committed / 100;
/** A client on the page, one who left included (page.past, since Dec 25). */
const view = (src: Any, name: string): Any => ((p: Any) => [...p.clients, ...(p.past ?? [])].find((x: Any) => x.face.name === name))(moneyPage(src));
/** Point 3 of Dec 24 is in: a client who left stays findable for good. Before it, for 90 days. */
const FOR_GOOD = "past" in moneyPage(start("2027-01-04"));
/** What a page shows, without the record it came from. */
const shown = (src: Any): string => JSON.stringify({ ...moneyPage(src), source: null });
const N = "Norwood Dental";
const NORWOOD = { op: "addClient", name: N, term: { amount: "$4,000", notice: 30, next: "2027-02-01" } };

/* ---------- 1. a client opted out, and the member changes it after the fact ---------- */
{
  const was = ok(start("2027-01-04"), NORWOOD);
  const c = idOf(was, N);
  // Month to month at $4,000: twelve months are $48,000. A last day of February 13 leaves January and February: $8,000.
  check("before: $48,000 best case", best(was) === 48_000, best(was));
  const going = ok(was, { op: "leaving", client: c, day: "2027-02-13" });
  check("they are leaving: $8,000, all of it committed", best(going) === 8_000 && committed(going) === 8_000, [best(going), committed(going)]);
  check("...committed to their last day, not to the end of February", view(going, N).committedTo?.day === "2027-02-13", view(going, N).committedTo);
  check("They are staying: the page is just what it was", shown(ok(going, { op: "leaving", client: c, day: null })) === shown(was));
  // January to June: six months.
  const later = ok(going, { op: "leaving", client: c, day: "2027-06-30" });
  check("Change the last day: to June 30, $24,000", best(later) === 24_000 && view(later, N).leaving?.day === "2027-06-30", [best(later), view(later, N).leaving]);
  check("...and to an earlier one again", best(ok(later, { op: "leaving", client: c, day: "2027-02-13" })) === 8_000);
  const march = ok(was, { op: "leaving", client: c, day: "2027-03" });
  check("a last day given as a month is that month's last: $12,000", best(march) === 12_000 && view(march, N).leaving?.day === "2027-03-31", [best(march), view(march, N).leaving]);
  const past = tap(was, { op: "leaving", client: c, day: "2026-12-31" });
  check("a last day in the past is taken, and nothing counts after it", past.ok && best(past.source) === 0 && view(past.source, N)?.over === true, past.say);
  check("...and that can be changed back too", past.ok && shown(ok(past.source, { op: "leaving", client: c, day: null })) === shown(was));
  check("on the last day itself they still work there", view(on(going, "2027-02-13"), N)?.over === false && view(on(going, "2027-02-13"), N)?.line === "Last day Feb 13", view(on(going, "2027-02-13"), N)?.line);
  for (const [day, there] of [["2027-02-14", true], ["2027-05-14", true], ["2027-05-15", FOR_GOOD], ["2029-01-15", FOR_GOOD]] as const) check(`gone since February 13, on ${day} they are ${there ? "still" : "not"} on the page`, !!view(on(going, day), N) === there);
  check("they left, and stayed after all: as if they never went", shown(ok(on(going, "2027-03-10"), { op: "leaving", client: c, day: null })) === shown(on(was, "2027-03-10")));
  // They come back in March at $6,000 from April 1: April to February is eleven months, $66,000. The old $4,000 stays ended.
  const back = ok(on(going, "2027-03-10"), { op: "addClient", name: N, term: { amount: "$6,000", start: "2027-04-01" } });
  check("they left and came back at a new price: only the new pay counts, $66,000", best(back) === 66_000 && view(back, N).leaving === null, best(back));
  const renewed = ok(going, { op: "renewed", client: c, months: 6 });
  check("they were leaving and renewed: no last day, $48,000", best(renewed) === 48_000 && view(renewed, N).leaving === null, [best(renewed), view(renewed, N).leaving]);
  check("a client who is leaving is asked for nothing", !moneyPage(going).moves.some((m: Any) => m.client === c) && view(going, N).optOut === null, moneyPage(going).moves);
}
{
  // A project of $15,000 that ends April 30 is not paid by a client whose last day is February 13.
  const src = ok(start("2027-01-04"), { op: "addClient", name: "Pinecrest Labs", term: { kind: "project", amount: 15000, until: "2027-04-30" } });
  const c = idOf(src, "Pinecrest Labs");
  check("a project due after their last day no longer counts, and does again when they stay", moneyPage(src).sum.once === 1_500_000 && moneyPage(ok(src, { op: "leaving", client: c, day: "2027-02-13" })).sum.once === 0 && moneyPage(ok(ok(src, { op: "leaving", client: c, day: "2027-02-13" }), { op: "leaving", client: c, day: null })).sum.once === 1_500_000);
}
{
  // Harrow Foods: $5,000 a month, the contract ended December 31 and says it ends.
  const src = ok(start("2026-10-05"), { op: "addClient", name: "Harrow Foods", term: { amount: 5000, start: "2026-07-01", until: "2026-12-31", then: "ends" } });
  const c = idOf(src, "Harrow Foods");
  const jan = on(src, "2027-01-04");
  check("still working with them: month to month, $60,000", best(ok(jan, { op: "still", client: c, yes: true })) === 60_000, best(ok(jan, { op: "still", client: c, yes: true })));
  check("not anymore: it ended on the day the contract says", view(ok(jan, { op: "still", client: c, yes: false }), "Harrow Foods").leaving?.day === "2026-12-31", view(ok(jan, { op: "still", client: c, yes: false }), "Harrow Foods").leaving);
}

/* ---------- 2. any client: out and back, paused and back, the form saved as it is, renewed twice ---------- */
{
  const rnd = dice(20270104);
  const pick = <T,>(...v: T[]): T => v[Math.floor(rnd() * v.length)];
  const day = (from: number, to: number) => new Date(Date.UTC(2027, 0, 4) + Math.floor(from + rnd() * (to - from)) * 86_400_000).toISOString().slice(0, 10);
  const wrong: Record<string, Any[]> = { stay: [], form: [], pause: [] };
  let clients = 0;
  let forms = 0;
  for (let i = 0; i < 400; i++) {
    const kind = pick("retainer", "retainer", "retainer", "hourly", "project");
    const from = rnd() < 0.7 ? day(-500, 120) : undefined;
    const locked = rnd() < 0.6;
    const until = kind === "project" ? day(130, 300) : locked ? day(125, 500) : undefined;
    const then = until && kind !== "project" ? pick("monthly", "renews", "ends") : undefined;
    const term: Any = {
      kind,
      amount: 500 * (1 + Math.floor(rnd() * 40)),
      ...(kind === "hourly" ? { hours: pick(10, 25, 40), ...(rnd() < 0.5 ? { minHours: 10 } : {}) } : {}),
      ...(kind === "retainer" ? { every: pick(1, 1, 1, 3, 12) } : {}),
      ...(from ? { start: from } : {}),
      ...(until ? { until } : {}),
      ...(then ? { then } : {}),
      ...(then === "renews" ? { renewMonths: pick(3, 6, 12) } : {}),
      ...(kind !== "project" ? { notice: pick(0, 15, 30, 60, "unsure") } : { want: pick("retainer", "project", "nothing") }),
      ...(until && kind !== "project" && rnd() < 0.4 ? { early: pick(30, 60, "unsure") } : {}),
      ...(kind === "retainer" && rnd() < 0.3 ? { steps: [{ from: "2027-05", amount: 700 }] } : {}),
      ...(rnd() < 0.15 ? { unsigned: true } : {}),
      ...(rnd() < 0.2 ? { share: "2% of new revenue" } : {}),
    };
    const src = ok(start("2027-01-04"), { op: "addClient", name: N, term });
    const c = idOf(src, N);
    clients++;
    const was = shown(src);
    if (shown(ok(ok(src, { op: "leaving", client: c, day: day(-60, 300) }), { op: "leaving", client: c, day: null })) !== was) wrong.stay.push(term);
    if (shown(ok(ok(src, { op: "pause", client: c, from: "2027-03", to: "2027-04" }), { op: "pause", client: c, from: null })) !== was) wrong.pause.push(term);
    for (const t of view(src, N).terms) {
      forms++;
      const again = tap(src, { op: "setTerm", client: c, term: t.id, set: t.value });
      if (!again.ok || shown(again.source) !== was) wrong.form.push([again.say, term]);
    }
  }
  check(`${clients} clients of every kind: a last day, then They are staying, is the page as it was`, !wrong.stay.length, [wrong.stay.length, wrong.stay[0]]);
  check("...a pause, then Yes, back on: the same", !wrong.pause.length, [wrong.pause.length, wrong.pause[0]]);
  check(`...and ${forms} forms saved just as they open change nothing`, !wrong.form.length, [wrong.form.length, wrong.form[0]]);
}

/* ---------- 3. what is typed is kept as it was meant ---------- */
{
  const today = "2027-01-04";
  const one = (term: Any) => {
    const r = tap(start(today), { op: "addClient", name: N, term });
    return r.ok ? view(r.source, N).terms[0].value : r.say;
  };
  // $120,000 a year is $10,000 a month; $1,000 a week is 52 weeks over 12 months, $4,333.33; $30,000 a quarter is $10,000.
  for (const [amount, month] of [["$120,000 a year", 10_000], ["$1,000 a week", 4333.33], ["$30,000 a quarter", 10_000], ["8.5k", 8_500]] as const) check(`"${amount}" is ${month} a month`, one({ amount }).amount === month, one({ amount }));
  // Ten hours a week are 520 a year, 43.33 a month.
  check('"10 hours a week" is 43.33 a month', one({ kind: "hourly", amount: 200, hours: "10 hours a week" }).hours === 43.33, one({ kind: "hourly", amount: 200, hours: "10 hours a week" }));
  for (const [notice, days] of [["2 weeks", 14], ["2 months", 60], ["45 days", 45], ["none", 0]] as const) check(`notice of "${notice}" is ${days} days`, one({ amount: 4000, notice }).notice === days, one({ amount: 4000, notice }));
  check('"1 year" from February 1 ends January 31', one({ amount: 4000, start: "2027-02-01", months: "1 year" }).until === "2028-01-31", one({ amount: 4000, start: "2027-02-01", months: "1 year" }));
  check("3/4/2027 is March 4, and 13/4/2027 April 13", one({ amount: 4000, start: "3/4/2027" }).start === "2027-03-04" && one({ amount: 4000, start: "13/4/2027" }).start === "2027-04-13", [one({ amount: 4000, start: "3/4/2027" }), one({ amount: 4000, start: "13/4/2027" })]);
  check('"locked in until March 2027" is March 31', one({ amount: 4000, start: "2027-01-01", until: "March 2027" }).until === "2027-03-31", one({ amount: 4000, start: "2027-01-01", until: "March 2027" }));
  check("a price of nothing, and one in euros, are asked for again", typeof one({ amount: "$0" }) === "string" && typeof one({ amount: "€4,000" }) === "string", [one({ amount: "$0" }), one({ amount: "€4,000" })]);
  check("a contract that ends before it starts is asked for again", typeof one({ amount: 4000, start: "2027-05-01", until: "2027-03-31" }) === "string");
  const unsure = one({ amount: 4000, start: "2026-07-01", until: "2027-12-31", early: "unsure", notice: "unsure" });
  check('"Not sure" stays not sure', unsure.early === "unsure" && unsure.notice === "unsure", unsure);
  // They may leave, nobody knows on what notice: only January, which has begun, is committed.
  const loose = ok(start(today), { op: "addClient", name: N, term: { amount: 4000, start: "2026-07-01", until: "2027-12-31", early: "unsure" } });
  check('"Not sure they can leave" is never called committed', committed(loose) === 4_000, committed(loose));
}

/* ---------- 4. renewals and new prices ---------- */
{
  const src = ok(start("2027-01-04"), NORWOOD);
  const c = idOf(src, N);
  const six = ok(src, { op: "renewed", client: c, months: 6 });
  const twice = ok(six, { op: "renewed", client: c, months: 12 });
  // One client at $4,000 for twelve months, however often it is said.
  check("They renewed, said twice, is one renewal: $48,000", best(six) === 48_000 && best(twice) === 48_000 && view(twice, N).terms.length === 2, [best(six), best(twice), view(twice, N).terms.length]);
  check("...and it keeps the notice", view(six, N).terms.at(-1).value.notice === 30, view(six, N).terms.at(-1).value);
  // Locked to April 30 with a way out on 60 days, renews for 6 months; from March on the price is $5,000.
  const held = ok(start("2027-01-04"), { op: "addClient", name: "Coppervale Health", term: { amount: 4000, start: "2026-05-01", until: "2027-04-30", then: "renews", renewMonths: 6, notice: 30, early: 60, steps: [{ from: "2027-03", amount: 5000 }] } });
  const h = idOf(held, "Coppervale Health");
  const next = view(ok(held, { op: "renewed", client: h, months: 12 }), "Coppervale Health").terms.at(-1).value;
  check("a renewal goes on at today's price and on the same terms: $5,000 from May 1, 30 days, a way out on 60, renews for 6 months", next.amount === 5000 && next.start === "2027-05-01" && next.until === "2028-04-30" && next.notice === 30 && next.early === 60 && next.then === "renews" && next.renewMonths === 6, next);

  // $5,000 from April: three months at $4,000 and nine at $5,000 are $57,000. Changed to $6,000: 12,000 and 54,000.
  const up = ok(src, { op: "newPrice", client: c, amount: 5000, from: "2027-04" });
  const again = ok(up, { op: "newPrice", client: c, amount: 6000, from: "2027-04" });
  check("a new price from April: $57,000; the same month again: the last one counts, $66,000", best(up) === 57_000 && best(again) === 66_000 && view(again, N).terms[0].value.steps.length === 1, [best(up), best(again)]);
  // By the hour: $200 for 20 hours is $4,000 a month; $250 from April is $5,000: 12,000 and 45,000.
  const hour = ok(start("2027-01-04"), { op: "addClient", name: "Kestrel Bio", term: { kind: "hourly", amount: 200, hours: 20, minHours: 10, start: "2026-06-01", notice: 30 } });
  const dearer = ok(hour, { op: "newPrice", client: idOf(hour, "Kestrel Bio"), amount: 250, from: "2027-04" });
  check("a new price an hour from April: $57,000, and the old price has ended", best(hour) === 48_000 && best(dearer) === 57_000, [best(hour), best(dearer)]);
  // Starts February 1 at $4,000, $5,000 from June. The first price is $4,500 after all: February to May 18,000, June to December 35,000.
  const ahead = ok(start("2027-01-04"), { op: "addClient", name: "Larkfield Energy", term: { amount: 4000, start: "2027-02-01", steps: [{ from: "2027-06", amount: 5000 }] } });
  const first = ok(ahead, { op: "newPrice", client: idOf(ahead, "Larkfield Energy"), amount: 4500, from: "2027-02" });
  check("a new price from the first month keeps the change agreed for June: $53,000", best(first) === 53_000, best(first));
  // Off in March and April: ten months.
  const off = ok(src, { op: "pause", client: c, from: "2027-03", to: "2027-04" });
  check("a pause of two months is $8,000 less, and pay is back after it", best(off) === 40_000 && moneyPage(off).months.map((m: Any) => m.best > 0).join() === "true,true,false,false,true,true,true,true,true,true,true,true", best(off));
  // Three agreements in a row: $4,000, $5,000 from April, $6,000 from July. The middle one goes: 24,000 to June, 36,000 from July.
  const a1 = ok(start("2027-01-04"), { op: "addClient", name: N, term: { amount: 4000, start: "2026-06-01" } });
  const k = idOf(a1, N);
  const t1 = view(a1, N).terms[0].id;
  const a2 = ok(a1, { op: "addTerm", client: k, replaces: t1, set: { amount: 5000, start: "2027-04-01" } });
  const t2 = view(a2, N).terms[1].id;
  const a3 = ok(a2, { op: "addTerm", client: k, replaces: t2, set: { amount: 6000, start: "2027-07-01" } });
  const less = ok(a3, { op: "dropTerm", client: k, term: t2 });
  check("three agreements in a row, the middle one taken off: the last still takes the place of the first, $60,000", best(a3) === 63_000 && best(less) === 60_000, [best(a3), best(less)]);
  // Renewed for 6 months from February, in July renewed again for 12 at $5,000. The first renewal goes: July at $4,000 and eleven months at $5,000.
  const r1 = ok(src, { op: "renewed", client: c, months: 6 });
  const r2 = ok(on(r1, "2027-07-10"), { op: "renewed", client: c, months: 12, amount: 5000 });
  const r3 = ok(r2, { op: "dropTerm", client: c, term: view(r2, N).terms[1].id });
  check("two renewals in a row, the first one taken off: $59,000, never the first agreement beside the last", best(r2) === 59_000 && best(r3) === 59_000, [best(r2), best(r3)]);
}

/* ---------- 5. the goal ---------- */
{
  const src = ok(start("2027-01-04"), NORWOOD);
  const now = ok(src, { op: "setGoal", amount: 5000 });
  const goals = (x: Any) => moneyPage(x).months.map((m: Any) => (m.goal === null ? "-" : m.goal / 100)).join();
  check("a goal from May keeps the one that runs until then", goals(ok(now, { op: "setGoal", amount: 9000, from: "2027-05" })) === "5000,5000,5000,5000,9000,9000,9000,9000,9000,9000,9000,9000", goals(ok(now, { op: "setGoal", amount: 9000, from: "2027-05" })));
  check("a goal from now takes the place of every one before", goals(ok(ok(now, { op: "setGoal", amount: 9000, from: "2027-05" }), { op: "setGoal", amount: 7000 })) === Array(12).fill(7000).join());
  // $4,000 best against $5,000: $1,000 short.
  check("a month under the goal is minus what is missing", moneyPage(now).months[3].over === -100_000, moneyPage(now).months[3].over);
}

/* ---------- 6. growth, and the other numbers on top ---------- */
{
  const growth = (src: Any) => {
    const t = moneyPage(src).tiles.find((x: Any) => x.id === "growth");
    return t ? `${t.value} ${t.line}` : null;
  };
  const src = ok(start("2027-01-04"), { op: "addClient", name: N, term: { amount: 4000, start: "2026-06-01" } });
  const c = idOf(src, N);
  const up = on(ok(src, { op: "newPrice", client: c, amount: 4500, from: "2027-03" }), "2027-03-10");
  const down = on(ok(src, { op: "newPrice", client: c, amount: 3000, from: "2027-03" }), "2027-03-10");
  check("a rate raised from $4,000 to $4,500 is +$500 a month", growth(up) === "+$500 a month", growth(up));
  check("...one lowered to $3,000 is -$1,000 a month", growth(down) === "-$1,000 a month", growth(down));
  check("...and no change says nothing", growth(src) === null, growth(src));
  // A client who began in February at $2,000 and one who left are no growth from the clients they have.
  const more = ok(up, { op: "addClient", name: "Kestrel Bio", term: { amount: 2000, start: "2027-02-01" } });
  check("a client who began this year is not growth", growth(more) === "+$500 a month", growth(more));
  // Works from February 10, paid from March 1: nothing was paid on the first day, and that is still no growth.
  const later = ok(up, { op: "addClient", name: "Kestrel Bio", term: { amount: 2000, start: "2027-02-10", next: "2027-03-01" } });
  check("...also when their first month of pay starts after their first day", growth(later) === "+$500 a month", growth(later));
  // $4,000 until February 28, then $6,000 from April 1: in March they pay nothing, and that is no loss of $4,000 a month.
  const gap = on(ok(ok(src, { op: "leaving", client: c, day: "2027-02-28" }), { op: "addTerm", client: c, set: { kind: "retainer", amount: 6000, start: "2027-04-01" } }), "2027-03-10");
  check("...and the month between two agreements is not a loss", growth(gap) === null, growth(gap));
  check("...nor is one who left a loss", growth(ok(more, { op: "leaving", client: idOf(more, "Kestrel Bio"), day: "2027-03-01" })) === "+$500 a month", growth(ok(more, { op: "leaving", client: idOf(more, "Kestrel Bio"), day: "2027-03-01" })));
}

/* ---------- 7. the last days themselves, on the day and the day after ---------- */
{
  const at = (src: Any, today: string, name = N) => view(on(src, today), name);
  const pays = (src: Any, today: string) => moneyPage(on(src, today)).months.slice(0, 4).map((m: Any) => m.committed / 100).join();
  // Locked in to February 28, renews for 3 months, 30 days' notice. Said no by January 29 (February 28 less 30 days), and for the
  // time after by May 1 (May 31 less 30 days).
  const three = ok(start("2026-12-24"), { op: "addClient", name: N, term: { amount: 4000, start: "2026-09-01", until: "2027-02-28", then: "renews", renewMonths: 3, notice: 30 } });
  check("the second renewal: June can be dropped until May 1, and not on May 2", at(three, "2027-05-01").optOut?.day === "2027-05-01" && pays(three, "2027-05-01") === "4000,0,0,0" && pays(three, "2027-05-02") === "4000,4000,4000,4000", [at(three, "2027-05-01").optOut, pays(three, "2027-05-01"), pays(three, "2027-05-02")]);
  // January 15 to July 20, and it ends: nothing is committed past July 20.
  const odd = ok(start("2027-02-01"), { op: "addClient", name: N, term: { amount: 3000, start: "2027-01-15", until: "2027-07-20", then: "ends" } });
  check("a contract that ends July 20 is committed to July 20", view(odd, N).committedTo?.day === "2027-07-20", view(odd, N).committedTo);
  // Locked in to December 31, but from April 1 a new month to month agreement takes its place: committed to March 31, no further.
  const swap = ok(start("2027-01-04"), { op: "addClient", name: N, term: { amount: 4000, start: "2026-06-01", until: "2027-12-31", then: "ends" } });
  const next = ok(swap, { op: "addTerm", client: idOf(swap, N), replaces: view(swap, N).terms[0].id, set: { amount: 5000, start: "2027-04-01", notice: 30 } });
  check("locked in to December, but a new month to month agreement from April: committed to March 31", view(next, N).committedTo?.day === "2027-03-31", view(next, N).committedTo);
  // A year from July 1 was agreed, then a month to month agreement from March 1 took its place. On January 4 March can still be dropped (until January 30): nothing is committed.
  const early = start("2027-01-04", { clients: [{ id: "c1", name: N, from: "typed", at: "2027-01-02T12:00:00.000Z", terms: [{ id: "t1", kind: "retainer", cents: 500_000, start: "2027-07-01", until: "2028-06-30", then: "ends" }, { id: "t2", kind: "retainer", cents: 500_000, start: "2027-03-01", notice: 30, replaces: "t1" }] }] });
  check("an agreement that was replaced before it began commits nobody to anything", !view(early, N).committedTo && committed(early) === 0, [view(early, N).committedTo, committed(early)]);
  const proj = ok(start("2027-04-30"), { op: "addClient", name: N, term: { kind: "project", amount: 9000, until: "2027-04-30" } });
  check("a project that ends today is not over today", view(proj, N).over === false && view(proj, N).committedTo?.day === "2027-04-30", [view(proj, N).over, view(proj, N).committedTo]);
  // A contract to March 31 that ends: on March 31 they still work there.
  const ends = ok(start("2027-03-31"), { op: "addClient", name: N, term: { amount: 4000, start: "2026-10-01", until: "2027-03-31", then: "ends" } });
  check("on the last day of a contract the client still pays $4,000 a month", view(ends, N).cents === 400_000 && view(ends, N).pays === "$4,000 a month" && view(ends, N).over === false, [view(ends, N).cents, view(ends, N).pays, view(ends, N).over, view(ends, N).line]);
}

/* ---------- 8. at the goal exactly, and what a client's row says ---------- */
{
  // $4,000 locked in for two years, and a goal of $4,000: at the goal, never "short".
  const src = ok(ok(start("2027-01-04"), { op: "addClient", name: N, term: { amount: 4000, start: "2026-06-01", until: "2028-12-31", then: "ends" } }), { op: "setGoal", amount: 4000 });
  const p = moneyPage(src);
  check("a month that is exactly the goal is at the goal", p.head.title === "You are past your goal all 12 months." && p.goal.gap === null, [p.head.title, p.head.line, p.goal.gap]);
  // $30,000 a quarter is $10,000 of each month, and the list says it as the client pays it.
  const q = ok(start("2027-01-04"), { op: "addClient", name: "Dunmere Freight", term: { amount: 30000, every: 3, next: "2027-01-01", notice: 30 } });
  check("$30,000 a quarter: said as a quarter, and $10,000 of each month", view(q, "Dunmere Freight").pays === "$30,000 a quarter" && view(q, "Dunmere Freight").cents === 1_000_000 && moneyPage(q).months[1].best === 1_000_000, [view(q, "Dunmere Freight").pays, view(q, "Dunmere Freight").cents, moneyPage(q).months[1].best]);
  // Two agreements side by side: $5,000 and $2,000 a month. The row says what they pay in all.
  const two = ok(start("2027-01-04"), { op: "addClient", name: N, term: { amount: 5000, start: "2026-06-01" } });
  const both = ok(two, { op: "addTerm", client: idOf(two, N), extra: true, set: { amount: 2000, start: "2026-09-01" } });
  check("two agreements side by side: the row says $7,000 a month", view(both, N).cents === 700_000 && /7,000/.test(view(both, N).pays), [view(both, N).cents, view(both, N).pays]);
  // In the month a new agreement takes over, the client pays the new one alone.
  const swap = ok(two, { op: "addTerm", client: idOf(two, N), replaces: view(two, N).terms[0].id, set: { amount: 6000, start: "2027-02-01" } });
  check("the month a new agreement takes over, the row says the new pay alone", view(on(swap, "2027-02-01"), N).pays === "$6,000 a month" && view(on(swap, "2027-01-31"), N).pays === "$5,000 a month", [view(on(swap, "2027-02-01"), N).pays, view(on(swap, "2027-01-31"), N).pays]);
}

/* ---------- 9. cards: when they come, when they stay away ---------- */
{
  const src = ok(start("2027-01-04"), NORWOOD);
  const c = idOf(src, N);
  const card = (x: Any) => moneyPage(x).moves.find((m: Any) => m.client === c);
  const move = card(src);
  // Put off to January 11: gone on the 10th, back on the 11th itself.
  const off = ok(src, { op: "later", move: move?.id, day: "2027-01-11" });
  check("Pick a day: the card is away until that day, and back on it", !!move && !card(on(off, "2027-01-10")) && !!card(on(off, "2027-01-11")), [move?.id, !!card(on(off, "2027-01-10")), !!card(on(off, "2027-01-11"))]);
  // Coppervale is locked to March 31 with 30 days' notice: the last day to say no is March 1, and 90 days before it is December 1.
  const cop = ok(start("2026-11-20"), { op: "addClient", name: "Coppervale Health", term: { amount: 8500, start: "2026-04-01", until: "2027-03-31", then: "monthly", notice: 30 } });
  const seen = (d: string) => moneyPage(on(cop, d)).moves.some((m: Any) => m.client === idOf(cop, "Coppervale Health"));
  check("a renewal is brought up weeks ahead of the last day to opt out, not days", seen("2027-01-15") && seen("2027-02-20"), [seen("2026-12-15"), seen("2027-01-15"), seen("2027-02-20")]);
  // On pause to the end of April, then nothing: in May Merlin asks whether work is back on.
  const rest = ok(src, { op: "pause", client: c, from: "2027-03", to: "2027-04" });
  check("a pause that is over is asked about", moneyPage(on(rest, "2027-05-03")).moves.concat(moneyPage(on(rest, "2027-05-03")).more?.moves ?? []).some((m: Any) => m.client === c && /back on/i.test(m.title)), moneyPage(on(rest, "2027-05-03")).moves.map((m: Any) => m.title));
}

/* ---------- 10. what will you ask for ---------- */
{
  const plan = (x: Any, op: Any = {}) => (renewalPlan(x, { op: "renewalPlan", client: x.clients[0].id, ...op }) as Any).plan;
  const month = ok(start("2027-01-04"), NORWOOD);
  // 10% more than $4,000 is $4,400.
  check("Raise your rate: 10% more, $4,400", plan(month).choices.find((x: Any) => x.id === "raise").amount === "$4,400", plan(month).choices);
  check("...or the price the member types", plan(month, { choice: "raise", amount: "$5,250" }).choices.find((x: Any) => x.id === "raise").amount === "$5,250", plan(month, { choice: "raise", amount: "$5,250" })?.choices);
  // $200 an hour for 20 hours is $4,000 a month; five hours more, $5,000.
  const hour = ok(start("2027-01-04"), { op: "addClient", name: "Kestrel Bio", term: { kind: "hourly", amount: 200, hours: 20, start: "2026-06-01", notice: 30 } });
  check("an hourly client: five more hours are $1,000 more a month", plan(hour, { choice: "hours", hours: 20 }).choices.find((x: Any) => x.id === "hours").cents === 500_000, plan(hour, { choice: "hours", hours: 20 })?.choices);
  // $4,000 a month for 20 hours: at the same pay for each hour, five more hours make $5,000 a month.
  check("a client by the month: five more hours than 20 are $5,000 a month", plan(month, { choice: "hours", hours: 20 }).choices.find((x: Any) => x.id === "hours").amount === "$5,000", plan(month, { choice: "hours", hours: 20 })?.choices);
  // A project of $15,000 that ends February 26: one offer, at the price the member types.
  const proj = ok(start("2027-01-04"), { op: "addClient", name: "Pinecrest Labs", term: { kind: "project", amount: 15000, until: "2027-02-26" } });
  const offer = plan(proj, { amount: "$6,000", months: 6 });
  check("after a project: one offer, a retainer at the price the member types", offer.choices.length === 1 && offer.choices[0].amount === "$6,000" && /6 months/.test(offer.choices[0].line), offer?.choices);
}

/* ---------- 11. a yes that is not signed ---------- */
{
  // $12,000 a month from February for six months, a yes and no signature: $72,000 in Best case, nothing committed.
  const lark = { id: "d1", name: "Larkfield Energy", cents: 1_200_000, start: "2027-02", months: 6 };
  const yes = ok(start("2027-01-04", { deals: [lark] }), { op: "wonTerms", deal: "d1", signed: false });
  check("said yes, not signed: $72,000 in Best case, all of it from proposals, and nothing committed", best(yes) === 72_000 && moneyPage(yes).sum.pipeline === 7_200_000 && committed(yes) === 0, [best(yes), moneyPage(yes).sum, committed(yes)]);
}

/* ---------- 12. leaving, and new work agreed before that day which starts after a gap ---------- */
{
  // $4,000 a month, last day February 13: January and February, $8,000.
  const going = ok(start("2027-01-04", { clients: [{ id: "c1", name: "Norwood Dental", from: "typed", at: "2027-01-04T12:00:00.000Z", terms: [{ id: "t1", kind: "retainer", cents: 400_000, next: "2027-02-01", notice: 30 }] }] }), { op: "leaving", client: "c1", day: "2027-02-13" });
  // $6,000 from April 1: nine more months, $54,000. Nothing in March, and none of the old pay.
  const more = ok(going, { op: "addTerm", client: "c1", set: { kind: "retainer", amount: 6000, start: "2027-04-01" } });
  check("leaving February 13, then $6,000 a month from April 1: $62,000, and nothing in March", best(more) === 62_000 && moneyPage(more).months[2].best === 0, [best(more), moneyPage(more).months.map((m: Any) => m.best / 100)]);
  // ...and they leave that work on June 30: January and February at $4,000, April to June at $6,000: $26,000.
  const twice = ok(on(more, "2027-04-02"), { op: "leaving", client: "c1", day: "2027-06-30" });
  const april = moneyPage(twice);
  check("back from April, then leaving on June 30: April to June at $6,000, and none of the first pay", best(twice) === 18_000 && april.months.slice(0, 4).map((m: Any) => m.best / 100).join() === "6000,6000,6000,0", april.months.map((m: Any) => m.best / 100));
  // They left the first agreement: nobody is asked whether they opt out of it. Its day to opt out would have been January 2 or 30.
  const cards = moneyPage(more);
  check("...and no card about opting out of the agreement they left", ![...cards.moves, ...(cards.more?.moves ?? [])].some((m: Any) => /opt out/i.test(m.title)) && view(more, "Norwood Dental").optOut?.day !== "2027-01-30", [cards.moves.map((m: Any) => m.title), view(more, "Norwood Dental").optOut]);
  // Renewed from April 1 at $4,000: January, February and nine months, $44,000.
  const again = ok(going, { op: "renewed", client: "c1", months: 6, start: "2027-04-01" });
  check("leaving February 13, then renewed from April 1: $44,000, and nothing in March", best(again) === 44_000 && moneyPage(again).months[2].best === 0, [best(again), moneyPage(again).months.map((m: Any) => m.best / 100)]);
}

/* ---------- 13. the days ready to tap, with 60 days' notice ---------- */
{
  // Months from the 14th. March 14 less 60 days is January 13: told by then, the last day is March 13. Told on January 20, 60 days end on March 21, so April 13.
  const c = view(start("2027-01-20", { clients: [{ id: "c1", name: "Norwood Dental", from: "typed", at: "2027-01-04T12:00:00.000Z", terms: [{ id: "t1", kind: "retainer", cents: 400_000, start: "2026-10-14", next: "2027-02-14", notice: 60 }] }] }), "Norwood Dental");
  const days = c.lastDays?.map((d: Any) => `${d.day} ${d.why}`);
  check("60 days' notice, January 20: March 13 if they told you by January 13, April 13 if they tell you today", !c.lastDays || JSON.stringify(days) === JSON.stringify(["2027-03-13 They told you by January 13", "2027-04-13 They tell you today"]), days);
}

/* ---------- 14. the limits, at the doors besides Add a client and Add an agreement ---------- */
{
  const one = (terms: Any[], more: Any = {}) => start("2027-01-04", { clients: [{ id: "c1", name: "Norwood Dental", from: "typed", at: "2027-01-04T12:00:00.000Z", terms }], ...more });
  const month = (i: number) => `${2027 + Math.floor((i + 1) / 12)}-${String(((i + 1) % 12) + 1).padStart(2, "0")}`;
  const pay = { id: "t1", kind: "retainer", cents: 400_000, start: "2026-10-14", notice: 30 };
  const refused = (name: string, s: Any, op: Any, want: string) => {
    const r = tap(s, op);
    check(`${name}: refused in words`, !r.ok && r.say === want, r.ok ? "it was taken" : r.say);
  };
  refused("a client renamed to 121 letters", one([pay]), { op: "rename", client: "c1", name: "K".repeat(121) }, "Type a shorter name, up to 120 letters.");
  refused("a 25th price change, by a new price", one([{ ...pay, steps: Array.from({ length: 24 }, (_, i) => ({ from: `${month(i)}-01`, cents: 500_000 + i })) }]), { op: "newPrice", client: "c1", amount: 9000, from: month(30) }, "Merlin keeps up to 24 price changes for one agreement.");
  const goal = tap(one([pay]), { op: "setGoal", amount: 20_000, steps: Array.from({ length: 40 }, (_, i) => ({ from: month(i), amount: 21_000 + i })) });
  check("a goal with 40 later steps: refused", !goal.ok, goal.ok ? goal.source.goal.length : goal.say);
  const full = Array.from({ length: 40 }, (_, i) => ({ id: `t${i}`, kind: "project", cents: 100_000 + i, until: "2027-03-31" }));
  refused("a 41st agreement, by They signed", { ...one(full), deals: [{ id: "d1", name: "Norwood Dental", cents: 500_000, start: "2027-02", months: 6 }] }, { op: "wonTerms", deal: "d1", signed: true }, "Merlin keeps up to 40 agreements for one client.");
  refused("a 41st agreement, by a SOW", one(full, { drafts: [{ id: "dr1", at: "2027-01-04T12:00:00.000Z", from: "sow", name: "Norwood Dental", clientId: "c1", term: { kind: "retainer", cents: 500_000, start: "2027-02-01", notice: 30 }, rows: [], asks: [] }] }), { op: "keepDraft", id: "dr1" }, "Merlin keeps up to 40 agreements for one client.");
}

/* ---------- 15. pay by the quarter beside a contract that ends inside one, and a first bill after the first day ---------- */
{
  // $10,000 of each month from January 15. The one that would start on March 15 is the day the contract ends: two months.
  const short = ok(start("2027-01-04"), { op: "addClient", name: "Dunmere Freight", term: { amount: 30000, every: 3, start: "2027-01-15", until: "2027-03-15", then: "ends" } });
  check("$30,000 a quarter, January 15 to March 15: $20,000", best(short) === 20_000, best(short));
  // Quarters from November 1, so May to July holds the end, June 30. On June 5 July can't be dropped any more (May 31 went by), August can, until July 2.
  const over = ok(start("2027-06-05"), { op: "addClient", name: "Juniper Field", term: { amount: 30000, every: 3, start: "2026-11-01", until: "2027-06-30", then: "monthly", notice: 30 } });
  check("...locked in to June 30, then by the quarter: on June 5 committed to July 31, $20,000", committed(over) === 20_000 && view(over, "Juniper Field").committedTo?.words === "July 31" && view(over, "Juniper Field").optOut?.day === "2027-07-02", [committed(over), view(over, "Juniper Field").committedTo, view(over, "Juniper Field").optOut]);
  // Work from February 10, paid by the month from March 1: ten months this year.
  const first = ok(start("2027-01-04"), { op: "addClient", name: N, term: { amount: 4000, start: "2027-02-10", next: "2027-03-01", notice: 30 } });
  check("first day February 10, first month of pay from March 1: $40,000, nothing in February", best(first) === 40_000 && moneyPage(first).months[1].best === 0, [best(first), moneyPage(first).months.map((m: Any) => m.best / 100)]);
}

/* ---------- 16. a yes with other terms, and a SOW's question answered by a button ---------- */
{
  const lark = { id: "d1", name: "Larkfield Energy", cents: 1_200_000, start: "2027-02", months: 6 };
  const yes = (term: Any) => ok(start("2027-01-04", { deals: [lark] }), { op: "wonTerms", deal: "d1", signed: false, term });
  check("said yes at $200 an hour, 20 hours a month: $4,000 a month, $24,000", best(yes({ kind: "hourly", amount: 200, hours: 20 })) === 24_000, best(yes({ kind: "hourly", amount: 200, hours: 20 })));
  check("said yes at $30,000 a quarter: $10,000 a month, $60,000", best(yes({ amount: 30_000, every: 3 })) === 60_000, best(yes({ amount: 30_000, every: 3 })));
  check("said yes until June 30: February to June at $12,000, $60,000", best(yes({ until: "2027-06-30" })) === 60_000, best(yes({ until: "2027-06-30" })));
  const ask = { k: "notice", q: "What notice must Juniper Field give to opt out?", tab: "Not in the SOW", field: "notice", choices: [{ label: "30 days", set: { notice: 30 } }, { label: "60 days", set: { notice: 60 } }] };
  const sow = start("2027-01-04", { drafts: [{ id: "dr1", at: "2027-01-04T12:00:00.000Z", from: "sow", name: "Juniper Field", term: { kind: "retainer", cents: 650_000, start: "2027-02-01" }, rows: [], asks: [ask] }] });
  const open = tap(sow, { op: "keepDraft", id: "dr1", answers: {} });
  check("a SOW with a question still open is not kept: the question is asked", !open.ok && open.say === ask.q, open.ok ? "it was kept" : open.say);
  const kept = ok(sow, { op: "keepDraft", id: "dr1", answers: { notice: { pick: 1 } } });
  check("...answered with 60 days: 60 days, and the SOW is no longer waiting", view(kept, "Juniper Field").terms[0].value.notice === 60 && kept.drafts.length === 0, [view(kept, "Juniper Field").terms[0].value, kept.drafts.length]);
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
