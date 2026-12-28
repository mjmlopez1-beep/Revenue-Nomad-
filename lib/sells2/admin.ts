/**
 * What an admin sees of the second reader, and what they can ask of it (app/api/admin/sells2). The test's answers stand
 * side by side here and nowhere else: a test writes nothing to a company.
 */
import { createHash, randomBytes } from "node:crypto";
import { siteKey } from "../tableFields";
import { loadSeed, loadState, tableInternals as T, type State } from "../table";
import { jobHere } from "../worker/role";
import { READER_IDS, sells2Key, sells2Model, sells2On, sells2RunUsd } from "./config";
import { askSells2 } from "./store";
import type { Answer, TestAnswer } from "./types";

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
const cell = (t: TestAnswer | undefined) => (!t ? null : t.got ? { ...plain(t.got), usd: t.usd } : { noAnswer: t.why, usd: t.usd });

export async function sells2Report() {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const g = await T.graphSliced(seed, s);
  const job = s.sells2Job;
  const recs = Object.values(s.sells2 ?? {});
  const test = job?.test;
  return {
    on: sells2On(),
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
          usd: test.usd,
          unread: test.unread.length,
          rows: test.ids.flatMap((id) => {
            const c = g.companies.get(id);
            return c
              ? [
                  {
                    company: c.name,
                    website: siteKey(T.live(c, s, "website")),
                    onFile: { sellsTo: T.live(c, s, "sellsTo") ?? null, customerSize: T.live(c, s, "customerSize") ?? null, businessModel: T.live(c, s, "businessModel") ?? null },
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

const busy = (s: State, test: boolean) => !!s.sells2Job && ((test ? !!s.sells2Job.test && !s.sells2Job.test.endedAt : !!s.sells2Job.run && !s.sells2Job.run.endedAt) || s.sells2Job.open.some((b) => !!b.test === test));

/** Ask for a run, a test or a stop. Null when it was taken, else what stands in the way. */
export async function askFor(what: "run" | "test" | "stop", sites?: readonly string[]): Promise<string | null> {
  if (!sells2On()) return "The second reader is off. Set RN_SELLS2=1 first.";
  if (what !== "stop") {
    if (!sells2Key()) return "The second reader has no key. Set ANTHROPIC_API_KEY first.";
    if (!sells2Model()) return "RN_SELLS2_MODEL names a reader with no price on file.";
    if (busy(await loadState(), what === "test")) return what === "test" ? "A test is still going." : "A run is still going.";
  }
  const ids = what === "test" ? await testIds(sites) : undefined;
  if (ids && !ids.length) return "None of those websites is on file.";
  await askSells2({ id: `ask${Date.now().toString(36)}${randomBytes(3).toString("hex")}`, at: new Date().toISOString(), what, ...(ids ? { ids } : {}) });
  // With no worker the next step starts now. Else the worker picks it up at its next look, within ten minutes.
  if (jobHere("about")) (await import("./run")).sells2Tick();
  return null;
}
