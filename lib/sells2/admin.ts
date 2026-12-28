/**
 * What an admin sees of the second reader, and what they can ask of it (app/api/admin/sells2). The test's answers stand
 * side by side here and nowhere else: a test writes nothing to a company.
 */
import { createHash, randomBytes } from "node:crypto";
import { siteKey } from "../tableFields";
import { loadSeed, loadState, tableInternals as T, type State } from "../table";
import { jobHere } from "../worker/role";
import { READER_IDS, sells2Key, sells2Model, sells2On, sells2RunUsd, sells2TestOn, sells2TestUsd } from "./config";
import { notYet } from "./start";
import { askSells2 } from "./store";
import { answered } from "./types";
import type { Answer, Sells2Test, TestAnswer } from "./types";

/** Companies in a test. */
export const TEST_OF = 100;

/** One answer in plain values, each with its sentence. */
const plain = (a: Answer | undefined) =>
  a && {
    sellsTo: a.sellsTo.map((x) => x.v),
    anyBusiness: !!a.any,
    buyerTeams: a.team.map((x) => x.v),
    customerSize: a.size?.v ?? null,
    businessModel: a.model?.v ?? null,
    whatItSells: a.what?.v ?? null,
    words: [...a.sellsTo, ...(a.any ? [a.any] : []), ...a.team, ...(a.size ? [a.size] : []), ...(a.model ? [a.model] : []), ...(a.what ? [a.what] : [])].map((x) => ({ value: x.v, sentence: x.q, page: x.page })),
  };
const cell = (t: TestAnswer | undefined) => (!t ? null : t.got ? { industry: t.industry?.v ?? null, industrySentence: t.industry?.q ?? null, ...plain(t.got), dropped: t.dropped ?? 0, usd: t.usd } : { noAnswer: t.why, usd: t.usd });

/** What one model gave, in counts. */
function countsOf(test: Sells2Test, m: string, onFile: (id: string) => string | null) {
  const all = Object.values(test.answers[m] ?? {});
  const got = all.flatMap((x) => x.got ?? []);
  const why: Record<string, number> = {};
  for (const x of all) if (x.why) why[x.why] = (why[x.why] ?? 0) + 1;
  return {
    asked: all.length,
    answered: got.length,
    ownIndustry: all.filter((x) => x.industry).length,
    /** Of those, the companies with an industry on file, and how many of them it agrees with. What is on file can be wrong too. */
    industryOnFile: Object.entries(test.answers[m] ?? {}).filter(([id, x]) => x.industry && onFile(id)).length,
    industryAgrees: Object.entries(test.answers[m] ?? {}).filter(([id, x]) => x.industry && x.industry.v === onFile(id)).length,
    sellsTo: got.filter((a) => a.sellsTo.length).length,
    anyBusiness: got.filter((a) => a.any).length,
    buyerTeams: got.filter((a) => a.team.length).length,
    customerSize: got.filter((a) => a.size).length,
    businessModel: got.filter((a) => a.model).length,
    whatItSells: got.filter((a) => a.what).length,
    blank: got.filter((a) => !answered(a)).length,
    dropped: all.reduce((n, x) => n + (x.dropped ?? 0), 0),
    noAnswer: why,
    usd: test.usd[m] ?? 0,
  };
}
export type Sells2Report = Awaited<ReturnType<typeof sells2Report>>;
export async function sells2Report() {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = await T.graphSliced(seed, s);
  const job = s.sells2Job;
  const recs = Object.values(s.sells2 ?? {});
  const test = job?.test;
  const industryOf = (id: string) => {
    const c = g.companies.get(id);
    return (c && T.live(c, s, "industry")) || null;
  };
  const { monthRoom, stopsAtUsd, testLeft, testSpent, TEST_WORTH } = await import("./run");
  const left = testLeft(job);
  return {
    on: sells2On(),
    testOn: sells2TestOn(),
    testCapUsd: sells2TestUsd(),
    /** Every test so far, all together, and what is left of the cap. Under a cent buys nothing. */
    testSpentUsd: testSpent(job),
    testLeftUsd: left < TEST_WORTH ? 0 : left,
    /** Why nothing can start yet, or null. */
    notYet: notYet(),
    /** What the month's budget still leaves this work, and where it stops it. */
    monthLeftUsd: await monthRoom(Date.now(), { open: job?.open ?? [] }),
    monthStopsAtUsd: stopsAtUsd(),
    model: sells2Model(),
    keySet: !!sells2Key(),
    capUsd: sells2RunUsd(),
    models: READER_IDS,
    companies: { read: recs.filter((r) => r.got).length, sellsTo: recs.filter((r) => r.got?.sellsTo.length).length, anyBusiness: recs.filter((r) => r.got?.any).length, noAnswer: recs.filter((r) => r.why).length },
    waiting: !!job?.asked && job.asked.id !== job.took,
    run: job?.run ?? null,
    out: (job?.open ?? []).map((b) => ({ at: b.at, model: b.model, companies: b.n, mostUsd: b.holdUsd, test: !!b.test })),
    test: test
      ? {
          startedAt: test.startedAt,
          endedAt: test.endedAt ?? null,
          why: test.why ?? null,
          brake: test.brake ?? null,
          skipped: test.skipped ?? {},
          usd: test.usd,
          counts: Object.fromEntries(test.models.filter((m) => test.answers[m]).map((m) => [m, countsOf(test, m, industryOf)])),
          unread: test.unread.length,
          rows: test.ids.flatMap((id) => {
            const c = g.companies.get(id);
            return c
              ? [
                  {
                    company: c.name,
                    website: siteKey(T.live(c, s, "website")),
                    onFile: { industry: industryOf(id), sellsTo: T.live(c, s, "sellsTo") ?? null, customerSize: T.live(c, s, "customerSize") ?? null, businessModel: T.live(c, s, "businessModel") ?? null },
                    answers: Object.fromEntries(test.models.map((m) => [m, test.unread.includes(id) ? { noAnswer: "no page" } : cell(test.answers[m]?.[id])])),
                  },
                ]
              : [];
          }),
        }
      : null,
  };
}

const order = (id: string) => createHash("sha256").update(`sells2:${id}`).digest("hex");
/** The test's companies: the ones named by their websites, else the last test's, else 100 spread over industries and sizes, the same ones each time. */
export async function testIds(sites?: readonly string[]): Promise<string[]> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = await T.graphSliced(seed, s);
  const own = [...g.companies.values()].flatMap((c) => {
    const d = siteKey(T.live(c, s, "website"));
    return d && !d.includes("/") ? [{ id: c.id, d, group: `${T.live(c, s, "industry") ?? ""}\n${T.live(c, s, "employees") ?? ""}` }] : [];
  });
  if (sites?.length) {
    const by = new Map(own.map((x) => [x.d, x.id]));
    return [...new Set(sites.flatMap((x) => by.get(siteKey(x) ?? "") ?? []))].slice(0, TEST_OF);
  }
  const last = s.sells2Job?.test?.ids.filter((id) => g.companies.has(id));
  if (last?.length) return last;
  const groups = new Map<string, string[]>();
  for (const x of own.sort((a, b) => (order(a.id) < order(b.id) ? -1 : 1))) (groups.get(x.group) ?? groups.set(x.group, []).get(x.group)!).push(x.id);
  const out: string[] = [];
  for (let i = 0; out.length < TEST_OF; i++) {
    const row = [...groups.values()].flatMap((l) => l[i] ?? []);
    if (!row.length) break;
    out.push(...row);
  }
  return out.slice(0, TEST_OF);
}

/** The test's companies before it runs, so the right answers can be read by hand first. Sends nothing. */
export async function testList() {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = await T.graphSliced(seed, s);
  return (await testIds()).flatMap((id) => {
    const c = g.companies.get(id);
    return c ? [{ company: c.name, website: siteKey(T.live(c, s, "website")), industry: T.live(c, s, "industry") ?? null, employees: T.live(c, s, "employees") ?? null }] : [];
  });
}

const busy = (s: State, test: boolean) => !!s.sells2Job && ((test ? !!s.sells2Job.test && !s.sells2Job.test.endedAt : !!s.sells2Job.run && !s.sells2Job.run.endedAt) || s.sells2Job.open.some((b) => !!b.test === test));

/** Ask for a run, a test or a stop. Null when it was taken, else what stands in the way. */
export async function askFor(what: "run" | "test" | "stop", sites?: readonly string[], again = false): Promise<string | null> {
  if (what === "run" && !sells2On()) return "The second reader is off. Set RN_SELLS2=1 first.";
  if (what === "test" && !sells2TestOn()) return "The test is off. Set RN_SELLS2_TEST=1 first.";
  if (what !== "stop") {
    const wait = notYet();
    if (wait) return wait;
    if (!sells2Key()) return "The second reader has no key. Set ANTHROPIC_API_KEY first.";
    if (!sells2Model()) return "RN_SELLS2_MODEL names a reader with no price on file.";
    const s = await loadState();
    if (what === "test" && s.sells2Job?.test && !again && !busy(s, true)) return "The test has already run. Start it again on purpose to pay for a second one.";
    if (busy(s, what === "test")) return what === "test" ? "A test is still going." : "A run is still going.";
    if (what === "test") {
      const { testLeft, TEST_WORTH } = await import("./run");
      if (testLeft(s.sells2Job) < TEST_WORTH) return `The test's $${sells2TestUsd().toFixed(2)} is spent.`;
    }
  }
  const now = (await loadState()).sells2Job;
  if (what === "test" && now?.asked?.what === "test" && now.asked.id !== now.took) return "The test is about to start.";
  const ids = what === "test" ? await testIds(sites) : undefined;
  if (ids && !ids.length) return "None of those websites is on file.";
  await askSells2({ id: `ask${Date.now().toString(36)}${randomBytes(3).toString("hex")}`, at: new Date().toISOString(), what, ...(ids ? { ids } : {}), ...(again ? { again: true as const } : {}) });
  // With no worker the next step starts now. Else the worker picks it up at its next look, within ten minutes.
  if (jobHere("about")) (await import("./run")).sells2Tick();
  return null;
}
