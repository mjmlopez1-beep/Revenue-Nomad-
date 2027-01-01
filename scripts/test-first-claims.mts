/**
 * "First" is said only when the job post itself says so and nothing on file says otherwise (lib/read/careers.ts saysFirst), on
 * made-up companies: in Crystal Ball's lines, the read and its headline, who leads it, the drafted note and the picks. Pure:
 * no server, no network.   npx tsx scripts/test-first-claims.mts
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
process.env.RN_DATA_DIR = mkdtempSync(path.join(tmpdir(), "rn-first-"));
process.env.RN_ENC_KEY = "first-claims-test-key";
Object.assign(process.env, { RN_SCHEDULER: "0", RN_LOGO_LOOKUP: "off" });
for (const k of ["DATABASE_URL", "RN_INTEL_SEED", "RN_INTEL_SEED_KEY", "RN_REQUIRE_SEED", "RN_NEED"]) delete process.env[k];
globalThis.fetch = (async () => new Response("no network", { status: 599 })) as typeof fetch;

let pass = 0, fail = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || got === undefined ? "" : `: ${JSON.stringify(got).slice(0, 700)}`}`);
};
type Any = Record<string, any>;
const DAY = 86_400_000;
const NOW = Date.now();
const iso = (d: number) => new Date(NOW - d * DAY).toISOString();
const day = (d: number) => iso(d).slice(0, 10);
const FIRST = /\bfirst\b/i;

async function main() {
  const C = await import("../lib/read/careers");
  const W = await import("../lib/radar/wave1");
  const SG = await import("../lib/radar/signals");
  const PR = await import("../lib/radar/present");
  const RD = await import("../lib/read/theRead");
  const CM = await import("../app/post/crystal/crystalModel");
  const TY = await import("../lib/signals/types");
  const T = await import("../lib/table");
  const [seed0, state0] = await Promise.all([T.loadSeed(), T.loadState()]);

  const job = (t: string, d: number, text?: string): Any => ({ title: t, url: `https://jobs.example/${encodeURIComponent(t)}/${d}`, postedAt: day(d), description: text ?? "" });
  const board = (...js: Any[]) => C.noteCareerRoles(undefined, js as never, iso(0)).rec;
  const SAYS = "You will be our first sales hire and build the function.";
  const team = (fns: Any = {}) => ({ status: "found", checkedAt: iso(2), ok: true, hash: "h", hashAt: iso(30), team: true, teamAt: iso(2), readAt: iso(2), v: 9, functions: fns });
  const LEAD = { Sales: { level: "VP", kind: "full-time", how: "team page", url: "https://x.example/team", seenAt: iso(2), title: "VP of Sales" } };
  let n = 0;
  /** Every line Crystal Ball has on a company with this careers page. */
  const lines = (rec: Any, leaders?: Any) => {
    const id = `c_f${++n}`;
    const seed = JSON.parse(JSON.stringify(seed0));
    seed.companies.push({ id, fields: { name: "Alderbrook Labs", website: `${id}.example`, industry: "SaaS", employees: "11–50", revenue: "$1M–$5M", hq: "Denver, CO" } });
    const s = JSON.parse(JSON.stringify(state0)) as Any;
    s.values ??= {};
    s.careerRoles = { [id]: rec };
    if (leaders) s.leaders = { [id]: leaders };
    const found = W.waveFindings(SG.waveCtxFor(seed, s as never, NOW) as never).filter((f: Any) => f.companyId === id) as Any[];
    return found.map((f) => ({ kind: f.kind as string, title: f.title as string, first: !!f.w.say?.first, said: [f.w.what, f.w.short].join(" / ") as string, whys: Object.values(f.w.per).map((x: any) => x.why) as string[] }));
  };
  const quiet = (xs: ReturnType<typeof lines>) => xs.every((x) => !x.first && !FIRST.test(x.said) && !x.whys.some((w) => FIRST.test(w)));
  const v = (x: string) => ({ s: "value", v: x });
  const read = (rec: Any, o: { people?: [string, string][]; size?: string; leads?: Any; row?: Any } = {}) =>
    RD.readOf({
      c: { id: "c", cells: { employees: v(o.size ?? "11–50"), industry: v("SaaS") }, people: (o.people ?? []).map(([name, title], i) => ({ id: `p${i}`, cells: { name: v(name), title: v(title) } })), engagements: [], leads: o.leads ?? null, careers: rec ? C.careersView(rec as never, false, "Alderbrook Labs", NOW) : null } as never,
      name: "Alderbrook Labs", fn: "Sales", me: {}, row: o.row ?? null, way: null, now: NOW,
    })!;
  const told = (r: ReturnType<typeof read>) => [r.head, r.lines[0].text, r.leader.head, r.leader.line, RD.readDraft(r, NOW).opener ?? "", RD.readDraft(r, NOW).openerFact?.says ?? ""].join(" / ");

  console.log("\nA post that says first, over a list that says otherwise");
  const older = board(job("Enterprise Account Executive", 5, SAYS), job("Enterprise Account Executive ", 70), job("Account Executive", 20), job("Sales Development Representative", 40), job("Account Executive, West", 55), job("Sales Engineer", 75));
  check("the post's own words are kept", older.roles.filter((r) => r.c?.first).length === 1, older.roles);
  check("older open jobs like it: Crystal Ball never says first", quiet(lines(older)), lines(older));
  check("  nor do the headline, the situation, who leads it and the note", !FIRST.test(told(read(older))), told(read(older)));
  check("  nor with a leader there too", !FIRST.test(told(read(older, { people: [["Marcus Bell", "VP of Sales"]] }))) && quiet(lines(older, team(LEAD))), told(read(older, { people: [["Marcus Bell", "VP of Sales"]] })));
  const alone = board(job("Enterprise Account Executive", 5, SAYS), job("Backend Engineer", 60));
  check("a leader in place: not its first, and the job is still news", quiet(lines(alone, team(LEAD))) && lines(alone, team(LEAD)).some((x) => x.kind === "first-seats"), lines(alone, team(LEAD)));
  check("  the read says the same", !FIRST.test(told(read(alone, { people: [["Marcus Bell", "VP of Sales"]] }))));
  {
    const r = read(alone, { people: [["Renee Oduya", "Account Executive"]] });
    check("  nor with a seller on file", !FIRST.test(`${r.head} ${r.lines[0].text}`), told(r));
  }
  check("one like it posted the same day", quiet(lines(board(job("Account Executive", 5, SAYS), job("SDR", 5)))));
  check("a full list may have dropped the older ones", quiet(lines(board(job("Account Executive", 5, SAYS), ...Array.from({ length: 24 }, (_, i) => job(`Backend Engineer ${i}`, 10 + i))))));
  check("the first in one place is not the company's first", !C.postingCues("You will be our first sales hire in Europe.").first && !!C.postingCues(SAYS).first);

  console.log("\nA post that says first, and nothing says otherwise");
  const fair = lines(alone).find((x) => x.kind === "first-seats");
  check("Crystal Ball says it", !!fair?.first && /its first Sales hire/.test(fair.said), lines(alone));
  check("  the headline and the situation too", /is hiring its first Enterprise Account Executive/.test(read(alone).head) && /Hiring their first Enterprise Account Executive/.test(read(alone).lines[0].text), told(read(alone)));
  check("  a newer job like it changes nothing", lines(board(job("Enterprise Account Executive", 9, SAYS), job("SDR", 3))).some((x) => x.first));

  console.log("\nNo post says first");
  const none: [string, Any, string, RegExp][] = [
    ["a GTM engineer", board(job("GTM Engineer", 5), job("Account Executive", 30)), "gtm-ai", /^posted \{at\} role on \w+ \d+ \/ GTM engineer role posted \w+ \d+$/],
    ["a security job", board(job("Security Compliance Analyst", 5)), "trust", /^posted \{at\} role on \w+ \d+ \/ Security or compliance role posted \w+ \d+$/],
    ["a partner manager", board(job("Partner Manager, Channel", 5)), "partner-program", /^posted \{at\} role on \w+ \d+ \/ Partnerships role posted \w+ \d+$/],
    ["two managers", board(job("Engineering Manager", 5), job("Support Team Lead", 9)), "first-managers", /^posted 2 manager roles since \w+ \d+ \/ 2 manager roles posted since \w+ \d+$/],
    ["a job that reports to the founders", board(job("Account Executive", 5, "You will report to our CEO.")), "first-seats", /reporting to the founders/],
    ["a job that names the team", board(job("Account Executive", 5, "Join our growing sales team.")), "first-seats", /^posted \{at\} role on \w+ \d+ \/ Sales role posted \w+ \d+$/],
  ];
  for (const [what, rec, kind, says] of none) {
    const xs = lines(rec).filter((x) => x.kind === kind);
    check(`${what}: the job and its day, never first`, xs.length === 1 && says.test(xs[0].said) && quiet(xs), xs);
  }
  for (const [what, title, kind] of [["a GTM engineer", "GTM Engineer", "gtm-ai"], ["a partner manager", "Partner Manager, Channel", "partner-program"]] as const) {
    const rec = (d: number[]) => board(...d.map((x, i) => job(`${title}${i ? `, ${i}` : ""}`, x, i ? "" : "You will be our first GTM hire.")), job("Account Executive", 50));
    check(`${what} whose post says it: first`, lines(rec([5])).some((x) => x.kind === kind && x.first && FIRST.test(x.said)), lines(rec([5])));
    check("  with an older one open: not", quiet(lines(rec([5, 40])).filter((x) => x.kind === kind)), lines(rec([5, 40])));
  }
  check("one open sales job at a small company: the job, never first", !FIRST.test(told(read(board(job("Account Executive", 5))))), told(read(board(job("Account Executive", 5)))));
  check("a leader's job with nobody on the team page: not their first", !FIRST.test(told(read(board(job("VP of Sales", 5)), { leads: { checkedAt: iso(2), readAt: iso(2), teamAt: iso(2), fns: [] } }))));
  const built = (build?: Any) => [PR.signalWords({ kind: "sales-build", fn: "Sales", why: "", build, co: { name: "Alderbrook Labs" } } as never, "")].join();
  check("sales jobs counted from none: how many", built({ from: 0, to: 2 }) === "Posted 2 full-time sales roles" && built({ from: 0, to: 1 }) === "Posted a full-time sales role" && !FIRST.test(built()), [built({ from: 0, to: 2 }), built()]);
  const kept = { kinds: ["sales-build"], lines: ["Posted its first full-time sales roles"], sigs: [{ kind: "sales-build", line: "Posted its first full-time sales roles", at: day(5) }] };
  check("  a line kept from before is said without it", !FIRST.test(told(read(null, { row: kept }))), told(read(null, { row: kept })));

  console.log("\nLines delivered earlier, kept as text");
  {
    type Sent = Parameters<typeof PR.rowsOf>[0][number];
    const kept: [string, string, string, string, string, Any?][] = [
      // kind, the line, its reason, and both as they read now
      ["first-seats", "Posted an Enterprise Account Executive role on Dec 16, its first Sales hire · On its careers page", "a first hire usually needs a fractional leader to set it up", "Posted an Enterprise Account Executive role on Dec 16 · On its careers page", "a team hiring often needs a fractional leader", { first: 1, fn: "Sales" }],
      ["first-seats", "Posted a Marketing Manager role on Dec 3 for a new Marketing team · On its careers page", "RevOps usually follows the first sales hires", "Posted a Marketing Manager role on Dec 3 · On its careers page", "RevOps usually follows new sales hires"],
      ["first-managers", "Posted 2 first manager roles since Dec 2 · On its careers page", "a first layer of managers usually needs people help", "Posted 2 manager roles since Dec 2 · On its careers page", "new managers usually need people help"],
      ["first-managers", "Posted 3 first manager roles since Dec 2", "operations help usually follows a first management layer", "Posted 3 manager roles since Dec 2", "operations help usually follows new managers"],
      ["gtm-ai", "First GTM engineer role posted Dec 4", "a first GTM engineer usually needs an AI GTM lead to shape the work", "GTM engineer role posted Dec 4", "a GTM engineer usually needs an AI GTM lead to shape the work"],
      ["trust", "Posted a Compliance Manager role on Dec 5, its first security or compliance hire · On its careers page", "a first compliance program usually needs a security lead", "Posted a Compliance Manager role on Dec 5 · On its careers page", "compliance work usually needs a security lead"],
      ["partner-program", "Posted a Partner Manager role on Dec 5, its first partnerships hire · On its careers page", "a first partner hire usually needs a partnerships lead", "Posted a Partner Manager role on Dec 5 · On its careers page", "partner work usually needs a partnerships lead"],
      ["sales-build", "Posted its first full-time sales roles · A build like this needs a leader", "", "Posted full-time sales roles · A build like this needs a leader", ""],
      ["seat-need", "Sells product-led and posted its first account executive roles (Dec 2)", "", "Sells product-led and posted account executive roles (Dec 2)", ""],
    ];
    const sent = kept.map(([kind, l, w, , , f], i): Sent => ({ c: `c_${i}`, kind: kind as Sent["kind"], l, ...(w ? { w, b: "High" as const } : {}), ...(f ? { f: f as Sent["f"] } : {}) }));
    const now = PR.rowsOf(sent, (x) => x);
    for (const [i, x] of kept.entries()) check(`${x[0]}: "${x[3]}"`, now[i]?.lines[0] === x[3] && now[i].sigs[0].line === x[3] && (now[i].sigs[0].whyNow ?? "") === x[4], now[i]);
    check("nothing of them says first", !FIRST.test(JSON.stringify(now.map((r) => [r.lines, r.notes, r.sigs.map((g) => [g.line, g.whyNow, Object.keys(g.say ?? {})])]))), now);
    const said = PR.rowsOf(sent.slice(0, 3), (x) => x, () => ["Sales"]);
    check("where the post says it today, that line stands as it was", said[0].lines[0] === kept[0][1] && said[0].sigs[0].whyNow === kept[0][2] && !!said[0].sigs[0].say?.first, said[0]);
    check("  a count of managers is not called first even there", !FIRST.test(said[2].lines[0]), said[2].lines);
    check("  and a job in another function says nothing of it", !FIRST.test(PR.rowsOf(sent.slice(0, 1), (x) => x, () => ["Marketing"])[0].lines[0]));
    const other = "Raised $4 million in its first round on Dec 3";
    check("other words are left alone", PR.rowsOf([{ c: "c_r", kind: "funding", l: other } as Sent], (x) => x)[0].lines[0] === other);
  }

  console.log("\nNames and advice");
  check("no name of a signal says first", ["first-seats", "first-managers", "gtm-ai", "trust", "partner-program", "sales-build"].every((k) => !FIRST.test(CM.kindLabel(k as never, "Sales")) && !FIRST.test(TY.SIGNAL_NAMES[k as "trust"].name)), TY.SIGNAL_NAMES);
  console.log(`\n${fail ? "FAILED" : "passed"}: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
void main();
