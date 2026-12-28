/**
 * The second reader at work (RN_SELLS2=1 for a run, RN_SELLS2_TEST=1 for the test). An admin starts a run or a test (app/api/admin/sells2). Each look of the job
 * timer then does one step: take in the answers of a batch that is done, or read the next companies' pages and send one.
 *
 *   pages     the same up to three pages the website reader reads (lib/about/run.ts sellPages), robots.txt asked first
 *   words     lib/sells2/text.ts: people out, lines that steer a reader out
 *   sent      one message batch: the words of the pages and their addresses. Our own numbers, never a company's id
 *   kept      only what the page's own words show (lib/sells2/ask.ts checkAnswer)
 *
 * Money. A batch is sent only when the most it could cost fits under what is left of the run's cap and of the month's
 * budget for low-priority work (lib/worker/spend.ts). That most is written to the month as it is sent, and replaced by
 * the real price once the answers are in. A batch nobody can say was taken keeps its most as spent.
 *
 * The test's $5 is for good: what every test has cost stays counted (Sells2Job.testUsd), and a new one gets what is left.
 *
 * A stop at any moment is safe: the batch is written down before it is sent, and never sent twice. A send that got no
 * answer is looked for in Anthropic's own list before its companies are read again. When Anthropic itself answered with an
 * error and its list has no such batch, nothing ran: it costs nothing and is sent again, three times at most.
 */
import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { MessageBatchIndividualResponse } from "@anthropic-ai/sdk/resources/messages/batches";
import { heavyPage } from "../about/heavy";
import { fetchHomepage, fetchRobotsTxt, robotsAllowsPath, testAllowance, type FetchOpts } from "../about/fetch";
import { loginReason, sellPages } from "../about/run";
import { parseOwn } from "../ownKeys";
import { aiTestBase } from "../proposals/aiConfig";
import { DATA_DIR, loadState } from "../table";
import { saveJobRun, spendOf } from "../worker/runs";
import { BRAKE_AT, paidAllowed, spendConfig } from "../worker/spend";
import { jobHere } from "../worker/role";
import { ANSWER_TOKENS, KEPT_LETTERS, TEST_KEPT_LETTERS, checkAnswer, pagesText, requestFor } from "./ask";
import { READERS, TEST_ORDER, sells2Any, sells2Key, sells2Model, sells2On, sells2RunUsd, sells2TestOn, sells2TestUsd } from "./config";
import { costLetters, mostUsd, usdOf, type Usage } from "./price";
import { notYet } from "./start";
import { saveSells2, sells2Targets, type Sells2Target } from "./store";
import { lettersOf, markOf, textOf, type PageText } from "./text";
import { answered, type Answer, type NoAnswer, type OpenBatch, type Sells2Job, type Sells2Rec, type TestAnswer } from "./types";

/** Companies in one batch, at most: about eight minutes of reading pages. */
const BATCH_OF = 400;
/** Fewer than this left to buy is not worth a batch. */
const BATCH_LEAST = 3;
const AT_ONCE = 4;
/** The fewest companies worth a batch of a test, unless fewer are left. */
const TEST_LEAST = 5;
/** Anthropic ends a batch within 24 hours. After this a batch that cannot be found is given up. */
const LOST_HOURS = 26;
const LETTERS_LEAST = 80;
/** How long a batch has to show in Anthropic's list before its absence counts: a list that is late is not a batch that never was. */
const LISTED_MS = 30 * 60_000;
/** How far back that list is read: our clock and Anthropic's need not agree. Its requests' names say whether a batch is ours. */
const LOOK_BACK_MS = 3_600_000;
/** Errors of their own in a row before a reader is given up. */
const ERRS_MOST = 3;

interface Item {
  id: string;
  name: string;
  h: string;
  text: PageText[];
}
export interface StepOpts {
  nowMs?: number;
  fetchOpts?: FetchOpts;
  delayMs?: number;
}

const g = globalThis as { __merlinSells2?: { running: boolean; job: Sells2Job | null; recs: Map<string, Sells2Rec> } };
const mem = (g.__merlinSells2 ??= { running: false, job: null, recs: new Map() });
/** A company's record as this process last saved it: the worker's copy of the state can be a minute behind. */
const recsNow = async (): Promise<(id: string) => Sells2Rec | undefined> => {
  const kept = (await loadState()).sells2 ?? {};
  return (id) => mem.recs.get(id) ?? kept[id];
};

const dir = () => path.join(DATA_DIR, "sells2");
const fileOf = (id: string) => path.join(dir(), `${id}.json`);
async function keepItems(id: string, items: Item[]): Promise<void> {
  await fs.mkdir(dir(), { recursive: true });
  const tmp = `${fileOf(id)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(items), { mode: 0o600 });
  await fs.rename(tmp, fileOf(id));
}
const itemsOf = async (id: string): Promise<Item[] | null> => fs.readFile(fileOf(id), "utf8").then((x) => parseOwn(x) as Item[], () => null);
const dropItems = (id: string) => fs.rm(fileOf(id), { force: true }).catch(() => undefined);

const newId = () => `s2${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;
/** One try to send: a second one could buy the same batch twice. */
function client(): Anthropic {
  const base = aiTestBase();
  return new Anthropic({ apiKey: sells2Key(), ...(base ? { baseURL: base } : {}), maxRetries: 0, timeout: 2 * 60_000 });
}
const statusOf = (e: unknown): number | null => (typeof (e as { status?: unknown })?.status === "number" ? (e as { status: number }).status : null);

/** An error in the shape Anthropic's API answers with, and not one from something on the way there. */
const ownError = (e: unknown): boolean => (e as { error?: { type?: unknown; error?: { type?: unknown } } })?.error?.type === "error" && typeof (e as { error: { error?: { type?: unknown } } }).error.error?.type === "string";

/* ---------- pages ---------- */

/** The words of a company's own pages, or null when they can't be read. */
export async function readText(t: Pick<Sells2Target, "domain" | "people"> & { name?: string }, o: StepOpts = {}): Promise<PageText[] | null> {
  try {
    const opts: FetchOpts = { ...o.fetchOpts, allow: o.fetchOpts?.allow ?? testAllowance() };
    const home = await fetchHomepage(t.domain, opts);
    if (!home.ok || heavyPage(home.html) || loginReason(home.url, home.html)) return null;
    const u = new URL(home.url);
    const robots = await fetchRobotsTxt(new URL(u.origin), opts).catch(() => "User-agent: *\nDisallow: /");
    if (robots && !robotsAllowsPath(robots, `${u.pathname}${u.search}`)) return null;
    const pages = await sellPages(t, home, opts, o.delayMs);
    const text = textOf((pages ?? []).filter((p) => !heavyPage(p.html)), t.people, t.name);
    return lettersOf(text) >= LETTERS_LEAST ? text : null;
  } catch {
    return null;
  }
}
async function readAll(ts: Sells2Target[], o: StepOpts): Promise<{ t: Sells2Target; text: PageText[] | null }[]> {
  const out: { t: Sells2Target; text: PageText[] | null }[] = new Array(ts.length);
  let at = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, ts.length) }, async () => {
      for (let i = at++; i < ts.length; i = at++) out[i] = { t: ts[i], text: await readText(ts[i], o) };
    }),
  );
  return out;
}

/* ---------- money ---------- */

const holdOf = (model: string, items: readonly Item[], test = false) => items.reduce((n, x) => n + mostUsd(model, test ? TEST_KEPT_LETTERS : KEPT_LETTERS, costLetters(pagesText(x.text)) + 200, ANSWER_TOKENS), 0);
/** Where the month's budget stops low-priority paid work, in dollars. */
export const stopsAtUsd = () => spendConfig().budgetUsd * BRAKE_AT.low;
/** Dollars the month still allows this work: what is under the line where low-priority paid work stops. */
export async function monthRoom(nowMs: number, job: Pick<Sells2Job, "open">): Promise<number> {
  const s = await loadState();
  const sp = spendOf(s, nowMs, null);
  // What is out and not in this copy of the state yet.
  const runs = s.spend?.months[sp.month]?.runs ?? {};
  const out = job.open.reduce((n, b) => n + (`sells2-${b.id}` in runs ? 0 : b.holdUsd), 0);
  if (!paidAllowed("low", sp.level)) return 0;
  return Math.max(0, stopsAtUsd() - sp.usedUsd - out);
}
/** What every test has cost so far, and what is left of the cap with the most a batch still out can cost taken off. */
export const testSpent = (job: Pick<Sells2Job, "test" | "testUsd"> | null | undefined): number => job?.testUsd ?? Object.values(job?.test?.usd ?? {}).reduce((a, b) => a + b, 0);
export const testLeft = (job: Pick<Sells2Job, "test" | "testUsd" | "open"> | null | undefined): number =>
  Math.max(0, sells2TestUsd() - testSpent(job) - (job?.open ?? []).reduce((n, b) => n + (b.test ? b.holdUsd : 0), 0));
/** Less than this buys no answer. */
export const TEST_WORTH = 0.01;
/** The batch in the month's spend, under its own name: the most it can cost while it is out, its price once known. */
const noteSpend = (b: OpenBatch, usd: number, done: { ok: number; failed: number } | null) =>
  saveJobRun({ id: `sells2-${b.id}`, job: "sells2", where: "web", startedAt: b.at, endedAt: done ? new Date().toISOString() : null, done: done?.ok ?? 0, failed: done?.failed ?? 0, pages: 0, paidCalls: b.n, paidCredits: 0, paidUsd: Math.round(usd * 1e6) / 1e6 });

/* ---------- answers ---------- */

interface Read {
  got?: Answer;
  industry?: TestAnswer["industry"];
  why?: NoAnswer;
  usd: number;
  dropped?: number;
}
/** One result: what stands of its answer, or why there is none. */
export function readResult(model: string, r: MessageBatchIndividualResponse["result"], item: Pick<Item, "text" | "name"> | undefined): Read {
  if (r.type === "expired" || r.type === "canceled") return { why: "expired", usd: 0 };
  if (r.type !== "succeeded") return { why: "errored", usd: 0 };
  const m = r.message;
  const usd = usdOf(model, m.usage as Usage);
  const stop = m.stop_reason as string | null;
  if (stop === "refusal") return { why: "refused", usd };
  if (stop === "max_tokens" || stop === "model_context_window_exceeded") return { why: "cut off", usd };
  if (stop !== "end_turn") return { why: "not the asked shape", usd };
  if (!item) return { why: "lost", usd };
  const text = [...(m.content ?? [])].reverse().find((b) => b.type === "text");
  let raw: unknown;
  try {
    raw = parseOwn(text?.type === "text" ? text.text : "");
  } catch {
    return { why: "not the asked shape", usd };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { why: "not the asked shape", usd };
  return { ...checkAnswer(raw, item.text, item.name), usd };
}

/** Anthropic's batch behind one of ours that got no id: the one whose requests carry our name. "not yet": it may still be running. */
async function findBatch(c: Anthropic, b: OpenBatch, known: ReadonlySet<string>): Promise<string | "not yet" | null> {
  let maybe = false;
  const from = Date.parse(b.at) - LOOK_BACK_MS;
  for await (const x of c.messages.batches.list({ limit: 100 })) {
    if (Date.parse(x.created_at) < from) break;
    const n = Object.values(x.request_counts).reduce((p, q) => p + q, 0);
    if (known.has(x.id) || n !== b.n) continue;
    if (x.processing_status !== "ended") {
      maybe = true;
      continue;
    }
    for await (const r of await c.messages.batches.results(x.id)) {
      if (r.custom_id.startsWith(`${b.id}-`)) return x.id;
      break;
    }
  }
  return maybe ? "not yet" : null;
}

/** Take in one batch when it is done. True when it is closed. */
async function collect(job: Sells2Job, b: OpenBatch, nowMs: number): Promise<boolean> {
  const c = client();
  const old = nowMs - Date.parse(b.at) > LOST_HOURS * 3_600_000;
  const close = async (recs: { id: string; rec: Sells2Rec }[], usd: number, n: { ok: number; failed: number }, answers?: Record<string, TestAnswer>) => {
    if (b.test) job.testUsd = testSpent(job) + usd;
    if (b.test && job.test) {
      job.test.usd[b.model] = (job.test.usd[b.model] ?? 0) + usd;
      job.test.answers[b.model] = { ...job.test.answers[b.model], ...answers };
    } else if (job.run) {
      job.run.usd += usd;
      job.run.answered += n.ok;
      job.run.failed += n.failed;
      job.run.blank += recs.filter((r) => !r.rec.why && !answered(r.rec.got)).length;
    }
    job.open = job.open.filter((x) => x.id !== b.id);
    // The price first, under the batch's own name: stopped here, the next look counts the same price again in the same place.
    await noteSpend(b, usd, n);
    await save(job, recs);
    if (!b.test) await dropItems(b.id);
    return true;
  };
  if (!b.batch) {
    const id = await findBatch(c, b, new Set(job.open.flatMap((x) => x.batch ?? [])));
    if (id === "not yet" && !old) return false;
    // Anthropic itself said no, and its own list has no such batch: nothing ran, so nothing is owed.
    if (!id && b.refused) {
      if (nowMs - Date.parse(b.at) < LISTED_MS) return false;
      job.errs = { n: (job.errs?.n ?? 0) + 1, status: b.refused };
      await undo(job, b);
      return true;
    }
    // Not in the list an hour on: it was never taken in, or can't be known. Its most stays counted as spent.
    if (!id || id === "not yet") return old || (!id && nowMs - Date.parse(b.at) > 3_600_000) ? close([], b.holdUsd, { ok: 0, failed: b.n }) : false;
    b.batch = id;
    await save(job, []);
  }
  try {
    const at = await c.messages.batches.retrieve(b.batch);
    if (at.processing_status !== "ended" && !old) return false;
    if (at.processing_status !== "ended") return close([], b.holdUsd, { ok: 0, failed: b.n });
  } catch (e) {
    if (statusOf(e) === 404 && old) return close([], b.holdUsd, { ok: 0, failed: b.n });
    throw e;
  }
  const items = (await itemsOf(b.test && job.test ? job.test.id : b.id)) ?? [];
  const now = new Date(nowMs).toISOString();
  const before = await recsNow();
  const recs: { id: string; rec: Sells2Rec }[] = [];
  const answers: Record<string, TestAnswer> = {};
  const seen = new Set<string>();
  let usd = 0;
  let ok = 0;
  for await (const r of await c.messages.batches.results(b.batch)) {
    const m = /^(.+)-(\d+)$/.exec(r.custom_id);
    if (!m || m[1] !== b.id || seen.has(r.custom_id)) continue;
    seen.add(r.custom_id);
    const item = items[(b.from ?? 0) + Number(m[2])];
    const x = readResult(b.model, r.result, item);
    usd += x.usd;
    if (x.got) ok++;
    if (!item) continue;
    if (b.test) answers[item.id] = { usd: x.usd, ...(x.dropped ? { dropped: x.dropped } : {}), ...(x.got ? { got: x.got } : { why: x.why }), ...(x.industry ? { industry: x.industry } : {}) };
    else recs.push({ id: item.id, rec: x.got ? { at: now, h: item.h, got: x.got } : { at: now, why: x.why, tries: triesOf(before(item.id)) } });
  }
  return close(recs, usd, { ok, failed: b.n - ok }, answers);
}

/* ---------- sending ---------- */

async function save(job: Sells2Job, recs: { id: string; rec: Sells2Rec }[]): Promise<void> {
  job.n = (job.n ?? 0) + 1;
  mem.job = structuredClone(job);
  for (const { id, rec } of recs) {
    const had = mem.recs.get(id) ?? (await loadState()).sells2?.[id];
    mem.recs.set(id, rec.why && had?.got ? { ...rec, got: had.got, ...(had.h ? { h: had.h } : {}) } : rec);
  }
  await saveSells2(job, recs);
}

/** A batch that was never taken: as if it had not been sent. */
async function undo(job: Sells2Job, b: OpenBatch): Promise<void> {
  job.open = job.open.filter((x) => x.id !== b.id);
  if (!b.test && job.run) job.run.asked -= b.n;
  if (b.test && job.test) job.test.sent = { ...job.test.sent, [b.model]: b.from ?? 0 };
  await noteSpend(b, 0, { ok: 0, failed: 0 });
  await save(job, []);
  if (!b.test) await dropItems(b.id);
}

const triesOf = (r: Sells2Rec | undefined) => (r?.why ? (r.tries ?? 1) : 0) + 1;

/** Send one batch. "sent", "wait" (try at the next look) or why the run ends. */
async function send(job: Sells2Job, items: Item[], model: string, nowMs: number, test: boolean): Promise<"sent" | "wait" | { stop: string; key?: true }> {
  const from = test ? (job.test?.sent?.[model] ?? 0) : 0;
  const b: OpenBatch = { id: newId(), at: new Date(nowMs).toISOString(), model, n: items.length, holdUsd: holdOf(model, items, test), ...(test ? { test: true as const, from } : {}) };
  if (test && job.test) job.test.sent = { ...job.test.sent, [model]: from + items.length };
  if (!test) await keepItems(b.id, items);
  job.open.push(b);
  if (!test && job.run) job.run.asked += items.length;
  await noteSpend(b, b.holdUsd, null);
  await save(job, []);
  try {
    const made = await client().messages.batches.create({ requests: items.map((x, i) => ({ custom_id: `${b.id}-${i}`, params: requestFor(model, x.text, test) })) });
    b.batch = made.id;
    delete job.errs;
    await save(job, []);
    return "sent";
  } catch (e) {
    const status = statusOf(e);
    // The status alone: never the request, never the key.
    console.error("sells2: the batch was not taken", status ?? "no answer");
    if (status === 429) {
      await undo(job, b);
      return "wait";
    }
    if (status && status >= 400 && status < 500 && status !== 408 && status !== 409) {
      await undo(job, b);
      return status === 401 ? { stop: "the key was refused", key: true } : { stop: status === 403 ? "the key was refused" : `Anthropic answered ${status}` };
    }
    // An error in Anthropic's own words: the next look asks its list, and a batch that is not on it cost nothing. A timeout says nothing of what ran.
    if (status && status >= 500 && status !== 504 && ownError(e)) {
      b.refused = status;
      await save(job, []);
    }
    // No answer, or an error on their side: it may have been taken. It stays written down, and is looked for next time.
    return "wait";
  }
}

async function nextOfRun(job: Sells2Job, o: StepOpts, nowMs: number): Promise<boolean> {
  const run = job.run;
  if (!sells2On() || !run || run.endedAt || job.open.some((b) => !b.test)) return false;
  const end = async (why: string) => {
    run.endedAt = new Date(nowMs).toISOString();
    run.why = why;
    await save(job, []);
    return false;
  };
  if (!READERS[run.model]) return end("the reader has no price here");
  if ((job.errs?.n ?? 0) >= ERRS_MOST) {
    const { status } = job.errs!;
    delete job.errs;
    return end(`Anthropic kept answering ${status}`);
  }
  const left = run.capUsd - run.usd;
  const month = await monthRoom(nowMs, job);
  const room = Math.min(left, month);
  const over = left <= month ? "the run's cap is reached" : "the month's budget holds it back";
  // What a company costs at most, with pages of a middling length: only how many to read. The real words decide below.
  const each = mostUsd(run.model, KEPT_LETTERS, 5000, ANSWER_TOKENS);
  const fits = Math.min(BATCH_OF, Math.floor(room / each));
  if (fits < BATCH_LEAST) return end(over);
  const targets = await sells2Targets(fits, nowMs, undefined, mem.recs);
  if (!targets.length) return end("every company due was read");
  const now = new Date(nowMs).toISOString();
  const kept = await recsNow();
  const recs: { id: string; rec: Sells2Rec }[] = [];
  const items: Item[] = [];
  for (const { t, text } of await readAll(targets, o)) {
    if (!text) {
      run.unread++;
      recs.push({ id: t.id, rec: { at: now, why: "no page", tries: triesOf(kept(t.id)) } });
      continue;
    }
    const h = markOf(text);
    const had = kept(t.id)?.got;
    if (t.h === h && had) {
      run.same++;
      recs.push({ id: t.id, rec: { at: now, h, got: had } });
    } else items.push({ id: t.id, name: t.name, h, text });
  }
  while (items.length && holdOf(run.model, items) > room) items.pop();
  // Read and settled without asking: kept first, so a stop does not read them again.
  if (recs.length) await save(job, recs);
  if (!items.length) return recs.length ? true : end(over);
  const did = await send(job, items, run.model, nowMs, false);
  if (typeof did === "object") return end(did.stop);
  return false;
}

async function nextOfTest(job: Sells2Job, o: StepOpts, nowMs: number): Promise<boolean> {
  const test = job.test;
  if (!sells2TestOn() || !test || test.endedAt || job.open.some((b) => b.test)) return false;
  const end = async (why?: string) => {
    test.endedAt = new Date(nowMs).toISOString();
    if (why) test.why = why;
    await save(job, []);
    await dropItems(test.id);
    return false;
  };
  // The pages are read once: every model answers for the same words.
  let items = await itemsOf(test.id);
  if (!items) {
    const by = new Map((await sells2Targets(test.ids.length, nowMs, new Set(test.ids))).map((t) => [t.id, t]));
    const read = await readAll(test.ids.flatMap((id) => by.get(id) ?? []), o);
    items = read.flatMap(({ t, text }) => (text ? [{ id: t.id, name: t.name, h: markOf(text), text }] : []));
    const got = new Set(items.map((x) => x.id));
    test.unread = test.ids.filter((id) => !got.has(id));
    await keepItems(test.id, items);
  }
  if (!items.length) return end("no page could be read");
  const all = items;
  const model = test.models.find((m) => !test.skipped?.[m] && (test.sent?.[m] ?? 0) < all.length);
  // Nobody could be asked: the last reason stands for all.
  if (!model) return end(Object.keys(test.answers).length ? undefined : Object.values(test.skipped ?? {}).pop());
  if ((job.errs?.n ?? 0) >= ERRS_MOST) {
    test.skipped = { ...test.skipped, [model]: `Anthropic kept answering ${job.errs!.status}` };
    delete job.errs;
    await save(job, []);
    return true;
  }
  const rest = all.slice(test.sent?.[model] ?? 0);
  const least = holdOf(model, rest.slice(0, TEST_LEAST), true);
  const left = testLeft(job);
  const month = await monthRoom(nowMs, job);
  // Counted from what every answer of every test really cost (a batch nobody can account for counts as its most), against the most this one can.
  if (least > left) return end("the cap is reached");
  if (least > month) {
    test.brake = { leftUsd: month, needUsd: Math.min(holdOf(model, rest, true), left), stopsAtUsd: stopsAtUsd(), budgetUsd: spendConfig().budgetUsd };
    return end("the month's budget holds it back");
  }
  // As many as fit at their most. Long pages make a batch smaller, and the others go once its real price is known.
  const batch = [...rest];
  while (holdOf(model, batch, true) > Math.min(left, month)) batch.pop();
  const did = await send(job, batch, model, nowMs, true);
  if (typeof did !== "object") return false;
  if (did.key) return end(did.stop);
  // This reader can't be asked (not open to the account, say). The others still can.
  test.skipped = { ...test.skipped, [model]: did.stop };
  await save(job, []);
  return true;
}

/** What an admin asked for since the last look. */
function take(job: Sells2Job, nowMs: number): boolean {
  const a = job.asked;
  if (!a || a.id === job.took) return false;
  job.took = a.id;
  const startedAt = new Date(nowMs).toISOString();
  if (a.what === "stop") {
    if (job.run && !job.run.endedAt) Object.assign(job.run, { endedAt: startedAt, why: "stopped by an admin" });
    if (job.test && !job.test.endedAt) Object.assign(job.test, { endedAt: startedAt, why: "stopped by an admin" });
  } else if (a.what === "run" && sells2On() && !(job.run && !job.run.endedAt) && !job.open.some((b) => !b.test)) {
    job.run = { id: a.id, startedAt, capUsd: sells2RunUsd(), model: sells2Model()!, usd: 0, asked: 0, answered: 0, blank: 0, failed: 0, same: 0, unread: 0 };
  } else if (a.what === "test" && sells2TestOn() && (!job.test || a.again) && a.ids?.length && !(job.test && !job.test.endedAt) && !job.open.some((b) => b.test)) {
    job.testUsd = testSpent(job);
    job.test = { id: a.id, startedAt, models: [...TEST_ORDER], ids: a.ids, usd: {}, answers: {}, unread: [] };
  }
  return true;
}

/** One look: take in what is done, then send what comes next. Batches still out are taken in after a stop too. Never runs twice at once. */
export async function sells2Step(o: StepOpts = {}): Promise<boolean> {
  if (!sells2Any() || !sells2Key() || !sells2Model() || mem.running) return false;
  mem.running = true;
  try {
    const nowMs = o.nowMs ?? Date.now();
    const stored = (await loadState()).sells2Job;
    const newer = mem.job && (mem.job.n ?? 0) > (stored?.n ?? 0) ? { ...mem.job, asked: stored?.asked } : stored;
    if (!newer) return false;
    const job: Sells2Job = structuredClone(newer);
    if (take(job, nowMs)) await save(job, []);
    // A run's answers go onto companies: taken in only while the full reader is on.
    for (const b of job.open.filter((x) => (x.test ? sells2TestOn() : sells2On())))
      await collect(job, b, nowMs).catch((e) => {
        console.error("sells2: a batch could not be read yet", statusOf(e) ?? "no answer");
        return false;
      });
    // Nothing goes out before the policy that says so has started for everyone.
    const waits = !!notYet(nowMs);
    // Companies settled without asking anybody leave room for the next ones in the same look.
    for (let i = 0; !waits && i < 20 && (await nextOfRun(job, o, nowMs)); i++);
    for (let i = 0; !waits && i <= 2 * TEST_ORDER.length && (await nextOfTest(job, o, nowMs)); i++);
    // Stopped by an admin: the pages' words go once its last batch is in.
    if (job.test?.endedAt && !job.open.some((b) => b.test)) await dropItems(job.test.id);
    return true;
  } finally {
    mem.running = false;
  }
}

/** From the job timer, in the process that reads websites. Goes on by itself: a look never waits for it. */
export function sells2Tick(nowMs = Date.now()): void {
  if (!sells2Any() || !jobHere("about") || mem.running) return;
  void sells2Step({ nowMs }).catch((e) => console.error("sells2 step failed", e instanceof Error ? e.name : "error"));
}
