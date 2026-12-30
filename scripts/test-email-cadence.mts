/**
 * The scheduled emails (lib/cadence, RN_EMAIL_CADENCE): Crystal Ball on Mondays, the weekly email on Sundays, a pod that fits
 * and fractionals to invite once a month, each in the member's own time zone.
 *
 *   npx tsx scripts/test-email-cadence.mts      exits 1 on any failure
 *
 * Home's made-up world (scripts/homeLoopWorld.mts), every email caught, no network. SHOTS=<folder> keeps their HTML.
 *
 *  1. When: each email's day and hour in 9 time zones, over daylight saving and the year's end; 4 weeks looked at every 5 minutes.
 *  2. The order under 3 emails in 7 days: a member's own alert, Monday, Sunday, the extra mornings, the monthly ones.
 *  3. Off by default, and off is today's behaviour: the old runs, the old default, no switch, nothing kept.
 *  4. Crystal Ball: Home's picks in Home's order, on Pro and on Free; names; who gets it how often.
 *  5. The weekly email: roles, the map alone, nothing; Free and Pro; a role once.
 *  6. The pod email: named fits, once a month, over for good after a first pod.
 *  7. The changeover: nobody written to twice, nobody skipped.
 *  8. Two runs at once, a refusal, no answer.
 *  9. One tap stops each one; Settings.
 * 10. The admin's tests and the 4-week count.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { joinedWith18 } from "./policyOn.mts";
import { ID, PICKABLE, TOK, WORLD_UNSET, worldEnv, writeWorld, type Who } from "./homeLoopWorld.mts";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ROOT = path.resolve(import.meta.dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const BASE = "https://post.example.com";
let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === undefined ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 1500)}`);
};

/** Yes to "Can Merlin's emails name people you know?" on the connection below (lib/policy/names.ts). */
const YES = { ok: true, at: "2027-01-04T06:00:00.000Z", v: "1.8", link: "2026-12-01T00:00:00.000Z" };
/** Monday, January 4, 2027, 7:05 AM in New York. */
const MON = Date.parse("2027-01-04T12:05:00Z");
let now = MON;
Date.now = () => now;
const dir = mkdtempSync(path.join(tmpdir(), "rn-cadence-"));
writeWorld(dir, MON);
for (const k of Object.keys(process.env)) if (/^(RN_|DATABASE_URL|GOOGLE_|RESEND_)/.test(k)) delete process.env[k];
for (const k of WORLD_UNSET) delete process.env[k];
Object.assign(process.env, worldEnv(dir), { RESEND_API_KEY: "k", RN_EMAIL_FROM: "Merlin <post@example.com>", RN_ADMIN_EMAILS: "loop-long@example.com" });
delete process.env.RN_DIGEST;

type Mail = { to: string; subject: string; text: string; html: string; headers: Any; key: string };
const mails: Mail[] = [];
let answer: () => Response | "silent" = () => new Response('{"id":"x"}', { status: 200 });
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) !== "https://api.resend.com/emails") return new Response("{}", { status: 200 });
  const b = JSON.parse(String(init?.body));
  mails.push({ to: b.to[0], subject: b.subject, text: b.text, html: b.html, headers: b.headers ?? {}, key: new Headers(init?.headers).get("idempotency-key") ?? "" });
  const r = answer();
  if (r === "silent") throw new TypeError("fetch failed");
  return r;
}) as typeof fetch;

async function main() {
  const C = await import("../lib/cadence/core.ts");
  const R = await import("../lib/cadence/run.ts");
  const M = await import("../lib/cadence/mail.ts");
  const t = await import("../lib/table.ts");
  const G = await import("../lib/grow.ts");
  const { homeDay } = await import("../lib/dayList.ts");
  const { growOf } = await import("../lib/growCore.ts");
  const { radarPrefs } = await import("../lib/radar/types.ts");
  const T = t.tableInternals;
  const S = async () => (await t.loadState()) as unknown as Any;
  const mutate = (f: (s: Any) => void) => T.mutate((s) => void f(s as unknown as Any));
  const pub = T.pubId;
  const to = (k: Who) => mails.filter((m) => m.to === `loop-${k.toLowerCase()}@example.com`);
  const drop = () => mails.splice(0);
  const run = async (at: number) => ((now = at), R.scheduledEmails(BASE, at));
  /** Nobody has been written to: every scheduled mark, cap and old mark gone. */
  const clean = () => mutate((s) => ((s.grow ??= {}).cap = {}, (s.grow.sched = {}), (s.grow.monthly = {}), (s.digest.members = {}), (s.alertLog = {}), Object.values(s.radar.members as Any).forEach((x: Any) => delete x.lastMailAt)));
  const shot = (name: string, html: string) => {
    if (!process.env.SHOTS) return;
    mkdirSync(process.env.SHOTS, { recursive: true });
    writeFileSync(path.join(process.env.SHOTS, `${name}.html`), html);
  };

  /* ---------- 1. when ---------- */
  console.log("\n1. When");
  {
    const zones = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "Pacific/Honolulu", "Europe/London", "Asia/Kolkata", "Australia/Sydney"];
    const want: [Parameters<typeof C.slotAt>[0], number, number][] = [["crystal", 1, 7], ["weekly", 0, 18]];
    const bad: string[] = [];
    // Across the US clock changes (March 14, November 7, 2027), Europe's (March 28, October 31) and the year's end.
    for (const from of ["2026-12-20", "2027-03-07", "2027-03-22", "2027-10-25", "2027-11-01"])
      for (const tz of zones)
        for (const [kind, dow, hour] of want) {
          const seen = new Map<string, number>();
          const t0 = Date.parse(`${from}T00:00:00Z`);
          for (let at = t0; at < t0 + 15 * DAY; at += 5 * 60_000) {
            const slot = C.slotAt(kind, at, tz);
            if (slot && !seen.has(slot)) seen.set(slot, at);
          }
          const days = [...seen.keys()].sort();
          for (const [slot, at] of seen) {
            const l = C.localOf(at, tz);
            if (l.dow !== dow || (at !== t0 && l.h !== hour) || l.date !== slot) bad.push(`${tz} ${kind} ${slot} ${l.h}`);
          }
          if (days.length < 2 || days.some((d, k) => k > 0 && Date.parse(d) - Date.parse(days[k - 1]) !== 7 * DAY)) bad.push(`${tz} ${kind} ${from}: ${days}`);
        }
    check("Mondays 7 AM and Sundays 6 PM where the member is, once a week, over both clock changes and the year's end", !bad.length, bad.slice(0, 6));
    check("a local hour's own moment, on both sides of a clock change", new Date(C.momentOf("2027-03-15", 7, "America/New_York")).toISOString() === "2027-03-15T11:00:00.000Z" && new Date(C.momentOf("2027-03-08", 7, "America/New_York")).toISOString() === "2027-03-08T12:00:00.000Z" && new Date(C.momentOf("2027-01-04", 7, "Asia/Kolkata")).toISOString() === "2027-01-04T01:30:00.000Z");
    const slot = (k: "podpicks" | "toinvite", iso: string, tz = "America/New_York") => C.slotAt(k, Date.parse(iso), tz);
    check("pods the first Wednesday 9 AM, invites the third, and the two days after; January 2027 starts on a Friday", slot("podpicks", "2027-01-06T14:00:00Z") === "2027-01" && slot("podpicks", "2027-01-06T13:59:00Z") === null && slot("podpicks", "2027-01-08T14:30:00Z") === "2027-01" && slot("podpicks", "2027-01-09T14:30:00Z") === null && slot("podpicks", "2027-01-13T14:30:00Z") === null && slot("toinvite", "2027-01-20T14:30:00Z") === "2027-01" && slot("toinvite", "2027-01-06T14:30:00Z") === null);
    check("the member's own month: late on the last day in New York is the next month in Sydney", slot("podpicks", "2027-06-01T23:30:00Z", "Australia/Sydney") === "2027-06" && slot("podpicks", "2027-06-01T23:30:00Z") === null);
    check("twice a week is Monday and Thursday; daily is every morning", ["2027-01-04", "2027-01-07"].every((d) => C.slotAt("crystal", Date.parse(`${d}T12:30:00Z`), "America/New_York", "twice") === d) && C.slotAt("crystal", Date.parse("2027-01-05T12:30:00Z"), "America/New_York", "twice") === null && C.slotAt("crystal", Date.parse("2027-01-09T12:30:00Z"), "America/New_York", "daily") === "2027-01-09");
    check("a zone nobody has is refused, and an unknown one is US Eastern", !C.tzOk("Mars/Base") && !C.tzOk("x; drop") && C.tzOk("Asia/Kolkata") && C.DEFAULT_TZ === "America/New_York");
  }

  /* ---------- 2. the order ---------- */
  console.log("\n2. The order, when the week is full");
  {
    const tz = "America/New_York";
    /** Four weeks from Monday January 4, looked at each hour, with one alert on the given days. */
    const month = (every: "daily" | "twice" | "weekly", alerts: string[] = []) => {
      const on = new Set(C.SCHED_KINDS);
      const sent: number[] = [];
      const own: number[] = [];
      const got: string[] = [];
      const done = new Set<string>();
      for (let at = MON; at < MON + 28 * DAY; at += HOUR) {
        const l = C.localOf(at, tz);
        if (alerts.includes(l.date) && l.h === 8 && sent.filter((x) => at - x < 7 * DAY).length < 3) (sent.push(at), own.push(at), got.push(`${l.date} alert`));
        const alert = own.some((x) => at - x < 14 * DAY) && !own.some((x) => at - x < 7 * DAY);
        for (const k of C.SCHED_KINDS) {
          const s = C.slotAt(k, at, tz, every);
          if (!s || done.has(`${k}|${s}`) || !C.fits({ sent, nowMs: at, rank: C.rankOf(k, l.dow), ahead: C.aheadOf(at, tz, on, every), alert })) continue;
          done.add(`${k}|${s}`);
          sent.push(at);
          got.push(`${l.date} ${k}`);
        }
      }
      const over = sent.some((x) => sent.filter((y) => y <= x && x - y < 7 * DAY).length > 3);
      return { got, over, n: (k: string) => got.filter((x) => x.endsWith(k)).length };
    };
    const w = month("weekly");
    check("the usual month: every Monday, every Sunday, the pod and the invites", !w.over && w.n("crystal") === 4 && w.n("weekly") === 4 && w.n("podpicks") === 1 && w.n("toinvite") === 1, w.got);
    const d = month("daily");
    check("daily: never past 3 in 7 days, every Monday and every Sunday kept, one extra morning a week, no monthly ones", !d.over && ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"].every((x) => d.got.includes(`${x} crystal`)) && d.n("weekly") === 4 && d.n("crystal") === 8 && d.n("podpicks") + d.n("toinvite") === 0, d.got);
    const a = month("weekly", ["2027-01-05", "2027-01-12", "2027-01-19"]);
    check("with an alert of their own each week: the alert, Monday and Sunday go; the monthly ones give way", !a.over && a.n("alert") === 3 && a.n("crystal") === 4 && a.n("weekly") === 4 && a.n("toinvite") === 0, a.got);
    check("an email never takes a place one before it needs in the days ahead", !C.fits({ sent: [MON, MON + DAY], nowMs: MON + 2 * DAY, rank: 4, ahead: [{ at: MON + 6 * DAY, rank: 2, kind: "weekly", slot: "x" }] }) && C.fits({ sent: [MON], nowMs: MON + 2 * DAY, rank: 4, ahead: [{ at: MON + 6 * DAY, rank: 2, kind: "weekly", slot: "x" }] }) && C.fits({ sent: [MON, MON + DAY], nowMs: MON + 2 * DAY, rank: 1, ahead: [{ at: MON + 6 * DAY, rank: 2, kind: "weekly", slot: "x" }] }));
  }

  /* ---------- 3. off ---------- */
  console.log("\n3. Off by default");
  {
    check("unset, or anything but 1, is off", !C.cadenceOn({}) && !C.cadenceOn({ RN_EMAIL_CADENCE: "on" }) && C.cadenceOn({ RN_EMAIL_CADENCE: "1" }) && /^# RN_EMAIL_CADENCE=1$/m.test(read(".env.example")));
    await R.keepTz(TOK.NEW, "America/Denver");
    check("off: nothing goes, no time zone is kept", (await run(MON)) === 0 && !mails.length && !(await S()).grow?.tz && !(await S()).grow?.sched);
    check("off: Crystal Ball's default stays every morning, as today", radarPrefs({}).email === "daily" && radarPrefs({ radarEmail: "weekly" }).email === "weekly");
    const me = (await t.buildView(TOK.NEW)).me!;
    check("off: no new switch and no new words for a member", me.cadence === undefined && me.podPicks === undefined && me.inviteMonthly === undefined && me.radarEmail === "daily");
    check("off: the old weekly email still runs", /if \(!digestOn\(\) \|\| cadenceOn\(\) \|\| digestRunning\) return 0/.test(read("lib/table.ts")) && /const email = !apart && emailOn && radarEmailDue/.test(read("lib/radar/index.ts")));
  }

  process.env.RN_EMAIL_CADENCE = "1";
  // Everyone here joined with Privacy 1.8, until section 4b.
  await mutate((s) => joinedWith18(s, Object.values(ID)));
  /* ---------- 4. Crystal Ball ---------- */
  console.log("\n4. Crystal Ball");
  {
    await mutate((s) => {
      s.profiles[ID.TRIAL].radarPicked = true; // picked every morning
      s.profiles[ID.AWAY].radarEmail = "twice";
      s.profiles[ID.CAL].radarEmail = "off";
      s.profiles[ID.LONG].digestOff = true;
    });
    const home = Object.fromEntries(await Promise.all((["NEW", "FREE", "TRIAL"] as Who[]).map(async (k) => [k, (await homeDay(TOK[k], "America/New_York", MON))!] as const)));
    // NEW met someone at one of these companies, and hasn't said Merlin's emails may use their Google: their email is Home as it would be without it.
    const net = structuredClone((await S()).network[ID.NEW]);
    await mutate((s) => void delete s.network[ID.NEW]);
    const bare = (await homeDay(TOK.NEW, "America/New_York", MON))!.picks.map((p: Any) => p.head);
    await mutate((s) => void (s.network[ID.NEW] = net));
    process.env.RN_FREE_SLACK = "1";
    const n = await run(MON);
    delete process.env.RN_FREE_SLACK;
    const listed = (await S()).radar.members[ID.FREE]?.mailed;
    check("RN_FREE_SLACK: the companies the email listed are kept for that day's Slack post", listed?.c?.length === 3 && listed.c[0] === home.FREE.picks[0].co.id, listed);
    const [pro] = to("NEW");
    const [free] = to("FREE");
    check("Monday 7 AM: one each", n > 3 && to("NEW").length === 1 && to("FREE").length === 1 && new Set(mails.map((m) => m.to)).size === mails.length, mails.map((m) => [m.to, m.subject]));
    check("off stays off", !to("CAL").length);
    check("nobody to target: no email", !to("CALM").length);
    const cards = (m: Mail) => [...m.text.matchAll(/^\d\. (.+)$/gm)].map((x) => x[1]);
    check("Pro: Home's picks, the same words in the same order, ranked without the Google they gave no yes to", JSON.stringify(cards(pro)) === JSON.stringify(bare) && bare.length === 3 && !!net && JSON.stringify([...bare].sort()) === JSON.stringify(home.NEW.picks.map((p: Any) => p.head).sort()), { mail: cards(pro), bare, home: home.NEW.picks.map((p: Any) => p.head) });
    check("the subject and the headline: 3 companies to target this week", pro.subject === "3 companies to target this week" && pro.html.includes(">3 companies to target this week</h1>"), pro.subject);
    check("no made-up minutes, no moves", !/minute|\bmin\b|\bmoves?\b/i.test(pro.text + free.text));
    check("the way in under each, as the company's page says it", /can introduce you|decides there|is the decision maker|You know|works there now|held a seat there/.test(pro.text), pro.text.slice(0, 700));
    check("Free: 3 too; the first is Home's one, named, and opens free", free.subject === "3 companies to target this week" && cards(free).length === 3 && PICKABLE.some(([, x]) => cards(free)[0].includes(x)) && /Open it free: /.test(free.text), free.text);
    const firstName = PICKABLE.find(([, x]) => cards(free)[0].includes(x))!;
    check("Free: it is the very company Home opens free", home.FREE.picks[0].co.id === pub(firstName[0]));
    check("Free: the next two are described, each with Unlock, and no other company is named anywhere", cards(free).slice(1).every((x) => /^This company|this company/i.test(x)) && (free.text.match(/Unlock this company: /g) ?? []).length === 2 && !PICKABLE.some(([id, x]) => id !== firstName[0] && (free.html + free.text).includes(x)), cards(free));
    check("Free: no rate, ever", !/\$\d/.test(free.text));
    const lime = (m: Mail) => (m.html.match(/class="cb-cta"/g) ?? []).length;
    check("one lime button leads; the rest are quiet: 3 companies, one line and one button each, no second list", lime(pro) === 1 && lime(free) === 1 && (pro.html.match(/class="cb-outline"/g) ?? []).length === 2 && !/More in your Crystal Ball/.test(pro.html));
    check("the date is the member's own", pro.html.includes("Monday, January 4"));
    const trial = to("TRIAL")[0];
    check("picked every morning: it says today, and nothing explains itself (Settings says the limit)", trial.subject === "3 companies to target today" && !/up to 3 emails/.test(trial.text), trial.subject);
    check("never chosen: Mondays, said in its one line", !/Raise it/.test(pro.text) && pro.text.includes("You get this because Crystal Ball is on, every Monday."));
    check("no address, no em dash, no tool or source named", mails.every((m) => !/@[a-z0-9-]+\.[a-z]/i.test(m.text) && !/[—]/.test(m.text + m.subject) && !/linked ?in|gmail|calendar\b|granola|claude|chatgpt/i.test(m.text)), mails.map((m) => /@[a-z0-9-]+\.[a-z]|[—]|linked ?in|gmail|calendar\b/i.exec(m.text)?.[0]).filter(Boolean));
    shot("crystal-pro", pro.html);
    shot("crystal-free", free.html);
    shot("crystal-daily", trial.html);
    check("not again that morning, nor the next day for a Monday member", (await run(MON + 20 * 60_000)) === 0 && (await run(MON + DAY), to("NEW").length === 1));
    check("an extra morning with the very same companies sends nothing", to("TRIAL").length === 1);
    check("Slack is left to its own setting", (await S()).profiles[ID.TRIAL].radarSlackOff === undefined && !/deliver\(|radarSlack/.test(read("lib/cadence/run.ts")));
    // RN_FREE_SLACK: the company Slack described today is left out, and the next in line takes its place.
    const freeMail = async () => {
      const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]);
      return (await R.makeCrystal(seed, s, T.memberIndex(seed, s).byId.get(ID.FREE)!, BASE, "America/New_York", "weekly", MON))!.picks!;
    };
    process.env.RN_FREE_SLACK = "1";
    const was = await freeMail();
    const inside = PICKABLE.map(([id]) => id).find((id) => pub(id) === was[1])!;
    const kept = (await S()).radar.members[ID.FREE];
    const posted = async (at: number) => (await mutate((s) => void (s.radar.members[ID.FREE] = { ...kept, sent: kept?.sent ?? {}, one: { [inside]: new Date(at).toISOString() } })), await freeMail());
    const now = await posted(MON - HOUR);
    check("Free: the email leaves out the company Slack described today, and stays led by Home's one", !!inside && !now.includes(was[1]) && now[0] === was[0] && now.length >= 2, { was, now });
    check("one Slack described another day stays in", (await posted(MON - 2 * DAY)).includes(was[1]));
    delete process.env.RN_FREE_SLACK;
    check("switch off: nothing is left out", JSON.stringify(await posted(MON - HOUR)) === JSON.stringify(was));
    await mutate((s) => void (kept ? (s.radar.members[ID.FREE] = kept) : delete s.radar.members[ID.FREE]));
    // Someone known only from a calendar is never named; a saved Google contact is, while Google is connected.
    const names = async (net: Any | null) => {
      await mutate((s) => (net ? (((s.network ??= {})[ID.NEW] = net), ((growOf(s as never).nameOk ??= {})[ID.NEW] = { ...YES })) : (delete s.network[ID.NEW], delete s.grow.nameOk[ID.NEW])));
      const [seed, s] = await Promise.all([t.loadSeed(), t.loadState()]);
      return (await R.makeCrystal(seed, s, T.memberIndex(seed, s).byId.get(ID.NEW)!, BASE, "America/New_York", "weekly", MON))!;
    };
    const person = (saved: boolean) => ({ key: "tom@x.co", email: "tom@x.co", name: "Tom Marshmade", title: "CEO", meetings: 6, saved, src: [saved ? "contacts" : "calendar"], last: "2026-12-20" });
    const src = (saved: boolean) => ({ at: "2026-12-30T00:00:00.000Z", companies: { c_lpnorthwind: { meetings: 6, upcoming: 0, emails: 0, contacts: 1, first: "2026-01-01", last: "2026-12-20", months: [], people: [person(saved)] } }, unmatched: 0, real: 1, loose: [] });
    const google = { token: "x", email: "own@example.com", scopes: ["https://www.googleapis.com/auth/contacts.readonly", "https://www.googleapis.com/auth/calendar.events.readonly"], connectedAt: "2026-12-01T00:00:00.000Z" };
    const cal = await names({ google, cal: src(false) });
    const con = await names({ google, con: src(true) });
    const gone = await names({ google: { ...google, status: "reconnect" }, con: src(true) });
    check("a calendar guest is never named", !cal.mail.text.includes("Tom"), cal.mail.text.slice(0, 500));
    check("a saved Google contact may be, and that email asks again before it goes", !con.mail.text.includes("Tom") || con.google === true, con.mail.text.slice(0, 400));
    check("not once Google is off", !gone.mail.text.includes("Tom"));
    await names(null);
  }

  /* ---------- 5. the weekly email ---------- */
  console.log("\n5. The weekly email");
  const SUN = Date.parse("2027-01-10T23:05:00Z");
  {
    drop();
    await mutate((s) => {
      s.grow.tz = {};
      const age = [2, 3, 20, 4, 30];
      PICKABLE.forEach(([id], k) => Object.assign(s.scan.roles[id], { firstSeen: new Date(SUN - age[k] * DAY).toISOString(), postedAt: new Date(SUN - age[k] * DAY).toISOString(), lastSeen: new Date(SUN - HOUR).toISOString() }));
    });
    await run(SUN);
    const [pro] = to("NEW");
    const [free] = to("FREE");
    check("Sunday 6 PM: the roles first seen since last Sunday in their function, and no older one", pro?.subject === "3 new fractional sales roles this week" && ["Northwind Labs", "Brightline Health", "Fernhill Data"].every((x) => pro.text.includes(x)) && !/Cobalt|Mapleton/.test(pro.text), pro?.text ?? mails.map((m) => [m.to, m.subject]));
    check("each role: title, company, the day it was posted", /- Head of Sales\. Northwind Labs · Posted Friday \(Open\): /.test(pro.text), pro.text);
    check("Free: described, never named, and what opens one", !!free && !PICKABLE.some(([, x]) => (free.text + free.html).includes(x)) && /SaaS, 51.200 people · Posted/.test(free.text) && free.text.includes("(Locked)") && !/credits/.test(free.text), free?.text);
    check("no rate and no address", mails.every((m) => !/\$\d|@[a-z0-9-]+\.[a-z]/i.test(m.text)));
    check("See the roles leads", pro.html.indexOf('class="cb-cta"') > 0 && /See the roles/.test(pro.html) && (pro.html.match(/class="cb-cta"/g) ?? []).length === 1);
    check("off is off", !to("LONG").length);
    check("not twice that evening, and a Sunday later only what is new", (await run(SUN + HOUR)) === 0 && (await run(SUN + 7 * DAY), to("NEW").length === 1));
    shot("weekly-pro", pro.html);
    shot("weekly-free", free.html);
    // The words of every kind of week.
    const base = { date: "Sunday, January 10", fn: "Marketing", n: 0, roles: [], map: null, lists: [], rolesUrl: `${BASE}/r`, mapUrl: `${BASE}/m`, stopUrl: `${BASE}/x` };
    const map = { paths: 40, fractionals: 9, newPaths: 6, newFr: 1 };
    const mapOnly = M.weeklyMail({ ...base, map })!;
    check("no roles, but the map grew: a map-only email", mapOnly.subject === "6 new warm paths this week" && mapOnly.text.includes("Your map now has 40 warm paths.") && /See your map/.test(mapOnly.html) && !/See the roles/.test(mapOnly.text) && (mapOnly.html.match(/class="cb-cta"/g) ?? []).length === 1);
    check("nothing new at all: no email", M.weeklyMail(base) === null);
    check("only a saved list has something new: that", M.weeklyMail({ ...base, lists: [{ name: "SaaS sales", n: 2 }] })?.subject === "2 new on your lists this week");
    check("roles and a map: both, one lime", (() => { const x = M.weeklyMail({ ...base, n: 1, roles: [{ title: "Fractional CMO", line: "Fintech", url: `${BASE}/a`, open: false }], map })!; return x.subject === "1 new fractional marketing role this week" && x.text.includes("Fintech (Locked)") && x.text.includes("Your map: 40 warm paths, 6 new.") && !/class="cb-outline"/.test(x.html) && (x.html.match(/class="cb-cta"/g) ?? []).length === 1; })());
    shot("weekly-map-only", mapOnly.html);
    shot("weekly-roles-and-map", M.weeklyMail({ ...base, fn: "Sales", n: 2, roles: [{ title: "Fractional CRO, 20 hours a week", line: "Brightline Health · Posted Tuesday", url: `${BASE}/a`, open: true }, { title: "Head of Sales", line: "Northwind Labs · Posted Friday", url: `${BASE}/b`, open: true }], map })!.html);
  }

  /* ---------- 6. a pod that fits ---------- */
  console.log("\n6. A pod that fits");
  const WED = Date.parse("2027-01-06T14:05:00Z");
  {
    drop();
    await clean();
    const day = (await homeDay(TOK.LONG, "America/New_York", WED))!;
    await run(WED);
    const pod = mails.find((m) => /good pod$/.test(m.subject) && m.to === "loop-long@example.com");
    const want = day.network?.pod;
    check("the first Wednesday, 9 AM: the two people Home names, as Home says it", !!want && !!pod && pod.subject === `You, ${want.who.map((x) => x.first).join(" and ")} would make a good pod` && want.who.every((x) => pod.text.includes(x.name)) && pod.text.includes(want.line), { want, subjects: mails.map((m) => [m.to, m.subject]) });
    check("it never offers a pod that exists or a way to ask into one, and one button starts it", !!pod && !/ask to join|request/i.test(pod.text) && /Start this pod: /.test(pod.text) && (pod.html.match(/class="cb-(cta|outline)"/g) ?? []).length === 1);
    if (pod) shot("pod", pod.html);
    check("not again that month", (await run(WED + DAY), mails.filter((m) => /good pod$/.test(m.subject) && m.to === "loop-long@example.com").length === 1));
    drop();
    await mutate((s) => {
      s.grow.cap = {};
      (s.pods ??= { list: [], share: {} }).list.push({ id: "pod_x", name: "Old pod", members: [], invites: [], board: { cards: [] }, log: [{ kind: "left", who: ID.LONG, by: ID.LONG, at: "2026-11-01T00:00:00.000Z" }] });
    });
    await run(Date.parse("2027-02-03T14:05:00Z"));
    check("someone who has been in a pod never gets it again, left or not", R.podded((await S()) as never, ID.LONG) && !mails.some((m) => /good pod$/.test(m.subject) && m.to === "loop-long@example.com"));
    await mutate((s) => void (s.pods.list = s.pods.list.filter((p: Any) => p.id !== "pod_x")));
    now = MON;
  }

  /* ---------- 7. the changeover ---------- */
  console.log("\n7. The changeover");
  {
    const old = async (k: Who, radar: string | null, digest: string | null) => {
      drop();
      await clean();
      await mutate((s) => {
        if (radar) (s.radar.members[ID[k]] ??= { sent: {} }).lastMailAt = radar;
        if (digest) s.digest.members[ID[k]] = digest;
      });
    };
    await old("NEW", "2027-01-04T11:30:00.000Z", null);
    await run(MON);
    check("the old morning email went earlier that Monday: no second one", !to("NEW").length && to("FREE").length === 1);
    await run(MON + 7 * DAY);
    check("the next Monday comes as usual", to("NEW").length === 1, mails.map((m) => [m.to, m.subject]));
    await old("NEW", "2027-01-01T13:00:00.000Z", null);
    await run(MON);
    check("the old one went on Friday: Monday's still comes, nobody is skipped", to("NEW").length === 1);
    await old("NEW", null, "2027-01-08T13:00:00.000Z");
    await run(SUN);
    check("the old weekly email went on Friday: no second one that Sunday", !to("NEW").some((m) => /roles? this week/.test(m.subject)));
    await old("NEW", null, "2027-01-04T13:00:00.000Z");
    await run(SUN);
    check("it went on Monday: Sunday's comes, with only the roles found since", to("NEW").some((m) => /roles? this week/.test(m.subject)), mails.map((m) => [m.to, m.subject]));
    const s = await S();
    check("what goes is noted where the old runs look, so switching back doubles nothing", s.digest.members[ID.NEW] === new Date(SUN).toISOString());
    const before = mails.length;
    check("while it is on, the old weekly run sends nothing", (await t.sendDigests(new Date(SUN).toISOString(), BASE)) === 0 && mails.length === before);
    // Every morning is the one choice the old Settings kept nothing for.
    await t.perform(TOK.DAY1, { type: "settings", radarEmail: "daily" } as never);
    await t.perform(TOK.NEW, { type: "settings", radarSlack: false } as never);
    const st = await S();
    const p = st.profiles;
    const prefs = (id: string) => radarPrefs(p[id], C.cadenceOn());
    check("picking every morning is kept now; turning Slack off alone picks nothing", prefs(ID.DAY1).email === "daily" && p[ID.DAY1].radarPicked === true && prefs(ID.NEW).email === "weekly" && !p[ID.NEW].radarPicked && !p[ID.NEW].radarEmail, [p[ID.DAY1], p[ID.NEW]]);
    delete process.env.RN_EMAIL_CADENCE;
    check("and switched back off, both read every morning, as today", prefs(ID.DAY1).email === "daily" && prefs(ID.NEW).email === "daily");
    process.env.RN_EMAIL_CADENCE = "1";
  }

  /* ---------- 8. once ---------- */
  console.log("\n8. Never twice");
  {
    drop();
    await clean();
    now = MON;
    const both = await Promise.all([R.scheduledEmails(BASE, MON), R.scheduledEmails(BASE, MON), G.growTick(MON, BASE)]);
    check("three looks at once: one each", mails.length > 3 && new Set(mails.map((m) => `${m.to}|${m.subject}`)).size === mails.length && (both[0] as number) + (both[1] as number) <= mails.length, both);
    check("each carries its own key, with no id or address in it", new Set(mails.map((m) => m.key)).size === mails.length && mails.every((m) => /^sched-crystal:[0-9a-f]{24}:2027-01-04$/.test(m.key)));
    drop();
    await clean();
    answer = () => new Response("{}", { status: 422 });
    await run(MON);
    const tried = to("NEW").length;
    answer = () => new Response('{"id":"x"}', { status: 200 });
    await run(MON + 10 * 60_000);
    const soon = to("NEW").length;
    await run(MON + 70 * 60_000);
    await run(MON + 80 * 60_000);
    check("refused by the mailer: once more an hour on, then done", tried === 1 && soon === 1 && to("NEW").length === 2, [tried, soon, to("NEW").length]);
    drop();
    await clean();
    answer = () => "silent";
    await run(MON);
    answer = () => new Response('{"id":"x"}', { status: 200 });
    await run(MON + 2 * HOUR);
    check("no answer: it may have gone, so it never goes again", to("NEW").length === 1);
    check("marked on the disk before it goes, by the one sender the invites use too", /durable: true/.test(read("lib/cadence/send.ts")) && /sendOnce\(/.test(read("lib/inviteMonthly.ts")) && /sendOnce\(/.test(read("lib/cadence/run.ts")) && !/sendCapped\(/.test(read("lib/cadence/run.ts")));
    drop();
    await clean();
    await mutate((s) => void (s.grow.tz = { [ID.NEW]: "America/Los_Angeles" }));
    await run(MON);
    check("a member in Los Angeles is still asleep", !to("NEW").length && to("FREE").length === 1);
    await run(MON + 3 * HOUR);
    check("theirs comes at 7 there, and nobody else's comes again", to("NEW").length === 1 && to("FREE").length === 1);
    await R.keepTz(TOK.FREE, "Europe/London");
    await R.keepTz(TOK.FREE, "Mars/Base");
    check("the browser's own time zone is kept when Home opens, and only a real one", (await S()).grow.tz[ID.FREE] === "Europe/London" && /keepTz\(token, tz\)/.test(read("app/api/table/route.ts")));
    // FREE as a member from before Privacy 1.8, for these: the emails as everyone's, on Eastern time, with nothing 1.8 allowed.
    const was = structuredClone((await S()).grow.agreed[ID.FREE]);
    await mutate((s) => ((s.grow.tz = {}), void delete s.grow.agreed[ID.FREE]));
    await R.keepTz(TOK.FREE, "Europe/London");
    check("a member who joined before Privacy 1.8: their browser's time zone is never kept", !(await S()).grow.tz[ID.FREE]);
    drop();
    await clean();
    await run(MON);
    check("and Crystal Ball still comes, at 7 in New York", to("FREE").length === 1);
    drop();
    await clean();
    await run(Date.parse("2027-01-20T14:05:00Z"));
    check("fractionals to invite never go to them", !to("FREE").length && !(await S()).grow.monthly?.[ID.FREE]?.length);
    await mutate((s) => void (s.grow.agreed[ID.FREE] = was));
    drop();
    await clean();
    await mutate((s) => void (s.grow.tz = {}));
  }

  /* ---------- 9. stopping ---------- */
  console.log("\n9. One tap, and Settings");
  {
    const U = await import("../app/api/table/unsubscribe/route.ts");
    const { NextRequest } = await import("next/server");
    const linkOf = (m: Mail) => /<(.+)>/.exec(m.headers["List-Unsubscribe"])![1];
    const find = async (at: number, re: RegExp, k: Who) => {
      drop();
      await clean();
      await run(at);
      return mails.find((m) => re.test(m.subject) && m.to === `loop-${k.toLowerCase()}@example.com`)!;
    };
    const offOf = async (k: Who) => (({ digestOff, podPicksOff, radarEmail }) => ({ digestOff, podPicksOff, radarEmail }))((await S()).profiles[ID[k]]);
    for (const [name, at, re, k, was] of [["Crystal Ball", MON, /to target/, "FREE", { radarEmail: "off" }], ["the weekly email", SUN, /roles? this week/, "TRIAL", { digestOff: true }], ["the pod email", WED, /good pod$/, "LONG", { podPicksOff: true }]] as [string, number, RegExp, Who, Any][]) {
      const m = await find(at, re, k);
      if (!m) {
        check(`${name}: (it went)`, false, mails.map((x) => [x.to, x.subject]));
        continue;
      }
      const before = JSON.stringify(await offOf(k));
      const seen = await U.GET(new NextRequest(linkOf(m)));
      check(`${name}: opening its link changes nothing`, seen.status === 200 && JSON.stringify(await offOf(k)) === before);
      check(`${name}: a cut link changes nothing`, (await U.POST(new NextRequest(linkOf(m).replace(/&s=.{4}/, "&s=AAAA"), { method: "POST" }))).status === 400 && JSON.stringify(await offOf(k)) === before);
      const done = await U.POST(new NextRequest(linkOf(m), { method: "POST", body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }) }));
      const after: Any = await offOf(k);
      check(`${name}: one tap stops it, and it alone`, done.status === 200 && Object.entries({ ...JSON.parse(before), ...was }).every(([x, v]) => after[x] === v), after);
      drop();
      await clean();
      await run(at);
      check(`${name}: it does not come again`, !mails.some((x) => re.test(x.subject) && x.to === m.to));
    }
    const A = await import("../app/post/alerts/model.ts");
    const me = (await t.buildView(TOK.NEW)).me!;
    const rows = A.alertGroups({ me: me as never, email: true, digest: true, integ: null, close: null, alerts: null, starters: [], nowMs: MON }).flatMap((g) => g.rows);
    const row = (id: string) => rows.find((r) => r.id === id)!;
    check("Settings: a switch for each of the four, on", ["radar", "digest", "podpicks", "toinvite"].every((id) => row(id)?.on && row(id).chips[0].on));
    check("Settings says they can name people from the member's contacts", ["radar", "toinvite"].every((id) => /can name people from your contacts/.test(row(id).det)));
    check("Settings says the true limit where a pace is picked", /CAP_WORDS/.test(read("app/post/settings/SettingsPage.tsx")) && /CAP_WORDS/.test(read("app/post/Notifications.tsx")) && C.CAP_WORDS === "Merlin sends you up to 3 emails a week, all kinds together.");
    check("the pod switch saves", /^Off\./.test((await t.perform(TOK.NEW, { type: "settings", podPicks: false } as never)).message) && (await t.buildView(TOK.NEW)).me!.podPicks === false && /^On\./.test((await t.perform(TOK.NEW, { type: "settings", podPicks: true } as never)).message));
  }

  /* ---------- 10. the admin ---------- */
  console.log("\n10. The admin");
  {
    drop();
    await clean();
    now = MON;
    delete process.env.RN_EMAIL_CADENCE;
    const Api = await import("../app/api/admin/invite-monthly/route.ts");
    const { NextRequest } = await import("next/server");
    const ask = (token: string, body: Any) => Api.POST(new NextRequest(`${BASE}/api/admin/invite-monthly`, { method: "POST", headers: { "content-type": "application/json", cookie: `rn_table=${token}` }, body: JSON.stringify(body) }));
    const was = JSON.stringify([(await S()).grow, (await S()).digest]);
    const r = await ask(TOK.LONG, { op: "test", kind: "crystal" });
    check("Send me this works with the switch off, to the admin's own address only", r.status === 200 && mails.length === 1 && mails[0].to === "loop-long@example.com" && /to target/.test(mails[0].subject), [r.status, await r.json(), mails.map((m) => m.to)]);
    check("it marks nothing and counts toward nothing", JSON.stringify([(await S()).grow, (await S()).digest]) === was);
    check("not for a member", (await ask(TOK.NEW, { op: "test", kind: "crystal" })).status === 403 && (await ask(TOK.NEW, { op: "plan" })).status === 403 && mails.length === 1);
    const plan = await ask(TOK.LONG, { op: "plan" });
    const raw = await plan.text();
    const d = JSON.parse(raw).plan as import("../lib/cadence/run.ts").SchedDry;
    const mondays = d.days.filter((x) => new Date(`${x.day}T00:00:00Z`).getUTCDay() === 1);
    check("the next 4 weeks, by day: counts only, nothing sent", plan.status === 200 && mails.length === 1 && d.looked > 3 && mondays.length >= 3 && mondays.every((x) => x.crystal > 0) && !/Loopmade|made|example|mem_/.test(raw), raw.slice(0, 700));
    check("it says how many members would meet the cap", typeof d.members.capped === "number" && d.days.every((x) => typeof x.capped === "number"));
    check("a closed account's part goes with it", /g\.agreed, g\.monthly, g\.sched, g\.tz[,\]]/.test(read("lib/growCore.ts")));
  }
}

try {
  await main();
} catch (e) {
  check("the suite ran to the end", false, e instanceof Error ? `${e.message}\n${e.stack}` : String(e));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
