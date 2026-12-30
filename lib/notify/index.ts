/**
 * Alerts in Slack and other tools: connecting a webhook, the member's switches, and sending.
 *
 * Kept in State.integrations (lib/notify/types.ts) through the same write queue as every action.
 * The webhook URL never leaves the server: views carry a masked form, the admin export drops it.
 *
 * Batching: at most one post of each kind per member every 15 minutes. The first event goes out
 * at once. Events inside the window wait (in the state, so a restart keeps them) and go out
 * together, with a count, when the window opens again. A weekly scan is one event.
 */
import { SLACK } from "../externalSteps";
import { publicBase } from "../links";
import { ActionError, alertKindOpen, loadSeed, loadState, memberByToken, tableInternals as T, type Member, type State } from "../table";
import { functionOf } from "../tableFields";
import { alertFor, bodyFor, testAlert, type Alert } from "./format";
import { welcomeAlert, type WelcomePick } from "./welcome";
import { logAlert } from "../inbox";
import { integrationsAllowed } from "./plan";
import { markTook } from "../radar/types";
import { freeSlackOn } from "../radar/freeSlack";
import { exchangeCode, slackAppConfigured, takeState, type SlackHook } from "./slackApp";
import { checkSlackUrl, checkWebhookUrl, maskUrl, postJson, problemWords, UrlProblem, type PostResult } from "./url";
import {
  ALERT_KINDS, BATCH_WINDOW_MS, DEFAULT_ALERTS, emptyIntegrations, type AlertItem, type AlertKind, type DestView, type IntegrationsState, type IntegrationsView,
  type MemberIntegrations, type StoredDest,
} from "./types";

export type Field = "slack" | "webhook";
const SIGNED_OUT = "You're signed out. Sign in again to set up alerts.";
const NOT_ON_PLAN = "Alerts in Slack aren't part of your plan.";
/** A destination that failed this many times in a row stops getting alerts until it's connected again. */
const MAX_FAILURES = 5;

const integ = (s: State): IntegrationsState => {
  s.integrations ??= emptyIntegrations();
  s.integrations.members ??= {};
  s.integrations.stats ??= { sent: {}, failed: 0, connects: 0, removes: 0 };
  s.integrations.stats.sent ??= {};
  return s.integrations;
};
const blank = (): MemberIntegrations => ({ alerts: { ...DEFAULT_ALERTS }, lastSent: {}, pending: {} });

/** The app's address for links: RN_PUBLIC_URL, else the one last seen by the API. */
export const baseOf = (s: State | { integrations?: IntegrationsState }) =>
  (publicBase() || s.integrations?.origin || "").replace(/\/+$/, "");

/** The member's function, as the weekly email works it out. */
export const functionFor = (s: State, m: Member): string | null => {
  const prof = s.profiles[m.id] ?? {};
  return prof.function ?? functionOf(prof.title || m.title);
};

function destView(d: StoredDest | undefined): DestView | null {
  if (!d) return null;
  return {
    kind: d.kind,
    masked: maskUrl(d.url),
    addedAt: d.addedAt,
    lastOkAt: d.lastOkAt ?? null,
    problem: d.failures ? problemWords(d.lastError, d.kind) : null,
    broken: !!d.broken,
    channel: d.channel ?? null,
    team: d.team ?? null,
    viaApp: !!d.viaApp,
  };
}

function viewOf(s: State, m: Member): IntegrationsView {
  const mine = s.integrations?.members[m.id];
  return {
    allowed: integrationsAllowed(m.id),
    slackApp: slackAppConfigured(),
    function: functionFor(s, m),
    savedViews: (s.connector?.alerts?.[m.id] ?? []).length,
    slack: destView(mine?.slack),
    slackWaiting: mine?.slackWaiting ? { channel: mine.slackWaiting.channel ?? null, team: mine.slackWaiting.team ?? null } : null,
    webhook: destView(mine?.webhook),
    alerts: { ...DEFAULT_ALERTS, ...(mine?.alerts ?? {}) },
  };
}

async function me(token: string | null): Promise<{ m: Member; s: State }> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  if (!m) throw new ActionError(SIGNED_OUT);
  return { m, s };
}

/** GET: what the Integrations page shows. Null when signed out. */
export async function integrationsView(token: string | null): Promise<IntegrationsView | null> {
  const [seed, s] = await Promise.all([loadSeed(), loadState()]);
  const m = memberByToken(seed, token, s);
  return m ? viewOf(s, m) : null;
}

/** Keep the app's address for links in alerts (when RN_PUBLIC_URL isn't set). Written only when it changes. */
export async function rememberOrigin(origin: string | undefined | null): Promise<void> {
  if (!origin || !/^https?:\/\/[^\s/]+$/i.test(origin) || process.env.RN_PUBLIC_URL) return;
  const s = await loadState();
  if (s.integrations?.origin === origin) return;
  await T.mutate((d) => {
    integ(d).origin = origin;
  });
}

/* ---------- connect, test, switches, remove ---------- */

const record = (d: StoredDest, r: PostResult, now: string) => {
  if (r.ok) {
    d.lastOkAt = now;
    d.failures = 0;
    delete d.lastError;
    delete d.lastErrorAt;
    delete d.broken;
    return;
  }
  d.failures = (d.failures ?? 0) + 1;
  d.lastError = r.error;
  d.lastErrorAt = now;
  if (r.gone || d.failures >= MAX_FAILURES) d.broken = true;
};

/** Words for a URL the service refused when it was pasted. */
export function refusedWords(field: Field, r: PostResult): string {
  // A network failure is not the URL's fault: say so, and don't send them back to copy it.
  if (r.error === "timeout" || r.error === "unreachable")
    return field === "slack"
      ? "Merlin couldn't reach Slack right now, so nothing was saved. Try again in a minute."
      : "Merlin couldn't reach that address right now, so nothing was saved. Check the URL, or try again in a minute.";
  if (field === "slack" && r.gone) return `Slack says this webhook doesn't exist, so nothing was saved. Copy the webhook URL again from ${SLACK.where}.`;
  const why = problemWords(r.error, field === "slack" ? "slack" : "webhook");
  return field === "slack"
    ? `Slack didn't take the test message, so nothing was saved. ${why ?? ""}`.replace(/\s+/g, " ").trim()
    : `That webhook didn't take the test message, so nothing was saved. ${why ?? ""}`.replace(/\s+/g, " ").trim();
}

/**
 * Save a webhook URL for the member, once a test message to it went through. Replaces the one
 * in that field. All three alerts are on after a first connect.
 */
export async function connect(token: string | null, field: Field, raw: unknown): Promise<{ message: string; view: IntegrationsView }> {
  const { m, s } = await me(token);
  if (!integrationsAllowed(m.id)) throw new ActionError(NOT_ON_PLAN);
  let dest: { url: string; kind: StoredDest["kind"] };
  try {
    dest = field === "slack" ? checkSlackUrl(raw) : await checkWebhookUrl(raw);
  } catch (e) {
    if (e instanceof UrlProblem) throw new ActionError(e.message);
    throw e;
  }
  const view = await saveTested(token, field, dest, testAlert(baseOf(s)));
  const where = field === "slack" ? (dest.kind === "workflow" ? "your Slack workflow" : "Slack") : "your webhook";
  return { message: `Merlin sent a test message to ${where}.`, view };
}

/** Post the test message to a checked URL and, once it went through, save it in the field. */
async function saveTested(
  token: string | null,
  field: Field,
  dest: { url: string; kind: StoredDest["kind"] },
  test: Alert,
  extra: Pick<StoredDest, "channel" | "team" | "viaApp" | "user"> = {},
): Promise<IntegrationsView> {
  const now = new Date().toISOString();
  const r = await post(dest.kind, dest.url, test, now);
  if (!r.ok) throw new ActionError(refusedWords(field, r));
  return T.mutate((d, seed) => {
    const who = memberByToken(seed, token, d);
    if (!who) throw new ActionError(SIGNED_OUT);
    const st = integ(d);
    const mine = (st.members[who.id] ??= blank());
    mine[field] = { kind: dest.kind, url: dest.url, addedAt: now, lastOkAt: now, failures: 0, ...extra };
    if (field === "slack") delete mine.slackWaiting;
    st.stats.connects++;
    st.stats.sent.test = (st.stats.sent.test ?? 0) + 1;
    return viewOf(d, who);
  });
}

/** Today's top pick for the welcome: the first of the member's moves (lib/movesView.ts), as their plan shows it. Null when none. */
async function topPick(token: string | null): Promise<WelcomePick | null> {
  try {
    // The guided first session (lib/session.ts): the company on their screen, so what Slack shows is the one they were just told about.
    const own = await import("../sessionPage").then((x) => x.sessionLead(token));
    if (own) return own;
    const a = await import("../movesView").then((m) => m.movesFor(token));
    const mv = a?.moves[0];
    return mv ? { id: mv.id, name: mv.hidden ? null : mv.name, hidden: mv.hidden, facts: mv.facts, signal: mv.signal ?? null, why: mv.why } : null;
  } catch (e) {
    console.error("Slack welcome: no pick", e instanceof Error ? e.message : "error");
    return null;
  }
}

/** `confirm`: a shared channel was picked. It waits for the member's yes on Merlin, and nothing was posted. */
export type SlackAppOutcome = "connected" | "confirm" | "denied" | "failed";

/** A direct message to the member ("@ana"). Anything else is a channel other people read. */
const isDm = (channel: string | null | undefined) => !!channel && channel.startsWith("@");
const helloTo = (base: string, channel: string | null | undefined): Alert => ({ ...testAlert(base), headline: channel ? `Merlin is connected to ${channel}` : "Merlin is connected" });

/**
 * GET /api/integrations/slack/callback, after the member answered Slack's "Add to Slack" page.
 * The state must check out (lib/notify/slackApp.ts takeState) before anything else happens. The
 * webhook Slack hands back goes through the same check and test message as a pasted one.
 * Nothing secret is logged or returned: only one of three words.
 */
export async function finishSlackApp(
  token: string | null,
  q: { state: string | null; code: string | null; error: string | null },
  cookieState: string | null,
  origin: string,
  /** From set-up's step 4: the first post is the welcome with today's top pick (lib/notify/welcome.ts), not the hello. */
  welcome = false,
): Promise<SlackAppOutcome> {
  if (!slackAppConfigured()) return "failed";
  const who = await takeState(q.state, cookieState, token);
  if (!who) return "failed";
  if (q.error) return q.error === "access_denied" ? "denied" : "failed";
  if (!integrationsAllowed(who.memberId)) return "failed";
  const hook: SlackHook | null = await exchangeCode(String(q.code ?? ""), origin);
  if (!hook) return "failed";
  let dest: { url: string; kind: StoredDest["kind"] };
  try {
    dest = checkSlackUrl(hook.url);
  } catch {
    console.error("Add to Slack: Slack's webhook wasn't a hooks.slack.com URL");
    return "failed";
  }
  if (dest.kind !== "slack") return "failed";
  // A shared channel: other people read it. Merlin keeps the choice and posts nothing, not even
  // the test message, until the member has seen the channel's name on Merlin and said yes.
  if (!isDm(hook.channel)) {
    const at = new Date().toISOString();
    const kept = await T.mutate((d, seed) => {
      const m = memberByToken(seed, token, d);
      if (!m || m.id !== who.memberId) return false;
      const mine = (integ(d).members[m.id] ??= blank());
      mine.slackWaiting = { url: dest.url, at, ...(hook.channel ? { channel: hook.channel } : {}), ...(hook.team ? { team: hook.team } : {}), ...(hook.user ? { user: hook.user } : {}) };
      return true;
    });
    return kept ? "confirm" : "failed";
  }
  const s = await loadState();
  const pick = welcome ? await topPick(token) : null;
  const first = welcome ? welcomeAlert(baseOf(s), pick) : helloTo(baseOf(s), hook.channel);
  try {
    await saveTested(token, "slack", dest, first, { channel: hook.channel ?? undefined, team: hook.team ?? undefined, viaApp: true, ...(hook.user ? { user: hook.user } : {}) });
  } catch (e) {
    if (e instanceof ActionError) return "failed";
    throw e;
  }
  // Slack took it: only now may the guided first session say so.
  if (pick && s.profiles[who.memberId]?.session)
    await T.mutate((d) => {
      const x = d.profiles[who.memberId]?.session;
      if (x) x.alert = new Date().toISOString();
    });
  return "connected";
}

/**
 * The member's yes to the shared channel they picked in Slack: the test message goes there, and
 * once it went through the channel is where alerts post. Until this, nothing is posted to it.
 */
export async function confirmSlack(token: string | null): Promise<{ message: string; view: IntegrationsView }> {
  const { m, s } = await me(token);
  if (!integrationsAllowed(m.id)) throw new ActionError(NOT_ON_PLAN);
  const w = s.integrations?.members[m.id]?.slackWaiting;
  if (!w) throw new ActionError("There is no Slack channel waiting. Pick Add to Slack to choose one.");
  const view = await saveTested(token, "slack", { url: w.url, kind: "slack" }, helloTo(baseOf(s), w.channel), { channel: w.channel, team: w.team, viaApp: true, ...(w.user ? { user: w.user } : {}) });
  return { message: `Merlin sent a test message to ${w.channel ?? "your Slack channel"}.`, view };
}

/** The member's no: the waiting channel is forgotten. Nothing was posted to it. */
export async function dropSlackWaiting(token: string | null): Promise<{ message: string; view: IntegrationsView }> {
  const { m } = await me(token);
  const view = await T.mutate((d) => {
    const mine = integ(d).members[m.id];
    if (mine) delete mine.slackWaiting;
    return viewOf(d, m);
  });
  return { message: "Nothing was connected, and nothing was posted to that channel.", view };
}

/** "Send a test": a short message to the URL on file. */
export async function sendTest(token: string | null, field: Field): Promise<{ message: string; view: IntegrationsView }> {
  const { m, s } = await me(token);
  if (!integrationsAllowed(m.id)) throw new ActionError(NOT_ON_PLAN);
  const d0 = s.integrations?.members[m.id]?.[field];
  if (!d0) throw new ActionError(field === "slack" ? "Connect Slack first." : "Connect a webhook first.");
  const now = new Date().toISOString();
  const r = await post(d0.kind, d0.url, testAlert(baseOf(s)), now);
  const view = await T.mutate((d) => {
    const st = integ(d);
    const cur = st.members[m.id]?.[field];
    if (cur && cur.url === d0.url) record(cur, r, now);
    if (r.ok) st.stats.sent.test = (st.stats.sent.test ?? 0) + 1;
    else st.stats.failed++;
    return viewOf(d, m);
  });
  if (!r.ok) throw new ActionError(`The test didn't go through. ${problemWords(r.error, d0.kind) ?? ""}`.trim());
  return { message: field === "slack" ? "Check Slack for the test message." : "Check your tool for the test message.", view };
}

/** Turn alerts on or off. Unknown keys are ignored. */
export async function setAlerts(token: string | null, patch: Partial<Record<AlertKind, unknown>>): Promise<{ message: string; view: IntegrationsView }> {
  const { m } = await me(token);
  const view = await T.mutate((d) => {
    const mine = (integ(d).members[m.id] ??= blank());
    for (const k of ALERT_KINDS) {
      if (typeof patch[k] !== "boolean") continue;
      mine.alerts[k] = patch[k] as boolean;
      if (!patch[k]) delete mine.pending[k];
    }
    return viewOf(d, m);
  });
  return { message: "Saved.", view };
}

/** Remove a URL. With nothing left connected, waiting alerts are dropped too. */
export async function removeDest(token: string | null, field: Field): Promise<{ message: string; view: IntegrationsView }> {
  const { m } = await me(token);
  let viaApp = false;
  const view = await T.mutate((d) => {
    const st = integ(d);
    const mine = st.members[m.id];
    viaApp = !!mine?.[field]?.viaApp;
    if (mine?.[field]) {
      delete mine[field];
      st.stats.removes++;
      if (!mine.slack && !mine.webhook) mine.pending = {};
    }
    return viewOf(d, m);
  });
  const words =
    field !== "slack"
      ? "Merlin won't post to that webhook any more."
      : viaApp
        ? "Merlin won't post to your Slack any more. You can also remove Merlin Alerts from your Slack's apps."
        : "Merlin won't post to your Slack any more.";
  return { message: words, view };
}

/* ---------- sending ---------- */

/** Sends in flight, so tests (and a clean shutdown) can wait for them. */
const inflight = new Set<Promise<unknown>>();
export const track = <P extends Promise<unknown>>(p: P): P => {
  inflight.add(p);
  void p.finally(() => inflight.delete(p)).catch(() => {});
  return p;
};
/** Resolves once every send started so far is done (tests). */
export async function settled(): Promise<void> {
  while (inflight.size) await Promise.allSettled([...inflight]);
}

const post = (kind: StoredDest["kind"], url: string, a: Alert, now: string) => postJson(url, kind, bodyFor(kind, a, now));

const live = (mine: MemberIntegrations | undefined) => [mine?.slack, mine?.webhook].filter((x): x is StoredDest => !!x && !x.broken);

/** A Crystal Ball post that waited for its window says no name only the member's Google account knows (lib/people/fromState.ts). */
async function unnamedItems(memberId: string, s: State, items: AlertItem[]): Promise<AlertItem[]> {
  if (!items.some((x) => x.kind === "radar" && x.day.cards.some((c) => c.kind === "people-move"))) return items;
  const { moveLineCleaner } = await import("../people/fromState");
  const clean = moveLineCleaner(await loadSeed(), s, memberId);
  return items.map((x) =>
    x.kind !== "radar" ? x : { ...x, day: { ...x.day, cards: x.day.cards.map((c) => (c.kind !== "people-move" ? c : { ...c, headline: clean(c.headline, c.subject ?? c.company ?? ""), ...(c.signal ? { signal: clean(c.signal) } : {}) })) } },
  );
}

/** Free's one described company a day (lib/radar/one.ts): its plan takes that post. */
const isOne = (x: AlertItem): boolean => x.kind === "radar" && !!x.one && freeSlackOn();

/** Post one alert of `kind` to every working destination of the member, and record how it went. True when one of them accepted it. */
async function sendNow(memberId: string, kind: AlertKind, items: AlertItem[]): Promise<boolean> {
  const s = await loadState();
  const mine = s.integrations?.members[memberId];
  const a = alertFor(await unnamedItems(memberId, s, items), baseOf(s));
  const dests = live(mine);
  if (!a || !dests.length) return false;
  const now = new Date().toISOString();
  const results = await Promise.all(dests.map(async (d) => ({ url: d.url, r: await post(d.kind, d.url, a, now) })));
  await T.mutate((d) => {
    const st = integ(d);
    const cur = st.members[memberId];
    for (const { url, r } of results) {
      const dest = [cur?.slack, cur?.webhook].find((x) => x?.url === url);
      if (dest) record(dest, r, now);
      if (r.ok) st.stats.sent[kind] = (st.stats.sent[kind] ?? 0) + 1;
      else st.stats.failed++;
      // The alert log (lib/inbox.ts): what went, by channel and count, for the Alerts page. Never what it said.
      if (r.ok) logAlert(d, memberId, [{ at: now, alert: kind, kind, channel: dest?.kind === "webhook" ? "webhook" : "slack", count: items.length }]);
    }
    // Crystal Ball's signals count as sent only now that a post was accepted: one refused leaves them for the next morning.
    if (results.some((x) => x.r.ok))
      for (const x of items)
        if (x.kind === "radar" && x.took) {
          markTook(d, memberId, x.took, now);
          if (x.took.live) T.addSignal(d, memberId, "radar_sent", "instant", now);
        }
  });
  for (const { r } of results) if (!r.ok) console.error(`alert not delivered (${kind}): ${r.error}`);
  return results.some((x) => x.r.ok);
}

/**
 * Post one ready alert now to the member's working destinations, and record how it went: Close's
 * proposal alerts (lib/close/server.ts), which keep their own switches and batching. False when
 * nothing is connected or nothing took it.
 */
export function postNow(memberId: string, a: Alert): Promise<boolean> {
  return track(
    (async () => {
      if (!integrationsAllowed(memberId)) return false;
      const s = await loadState();
      const dests = live(s.integrations?.members[memberId]);
      if (!dests.length) return false;
      const now = new Date().toISOString();
      const results = await Promise.all(dests.map(async (d) => ({ url: d.url, r: await post(d.kind, d.url, a, now) })));
      await T.mutate((d) => {
        const st = integ(d);
        const cur = st.members[memberId];
        for (const { url, r } of results) {
          const dest = [cur?.slack, cur?.webhook].find((x) => x?.url === url);
          if (dest) record(dest, r, now);
          if (r.ok) st.stats.sent.proposal = (st.stats.sent.proposal ?? 0) + 1;
          else st.stats.failed++;
          if (r.ok) logAlert(d, memberId, [{ at: now, alert: "proposal", kind: "proposal", channel: dest?.kind === "webhook" ? "webhook" : "slack", count: 1 }]);
        }
      });
      return results.some((x) => x.r.ok);
    })(),
  );
}

/**
 * Post the watch's news now (lib/notify/events.ts afterWatch: a list alert's seat, leader, fact or
 * funding, Companies you follow, Someone you know), one post for the batch, to the member's working
 * destinations. The watch keeps its own 15-minute window. `log` is the alerts the lines came from,
 * with their counts. False when nothing is connected or nothing took it.
 */
export function postWatch(memberId: string, a: Alert, log: { alert: string; count: number }[]): Promise<boolean> {
  return track(
    (async () => {
      if (!integrationsAllowed(memberId)) return false;
      const s = await loadState();
      const dests = live(s.integrations?.members[memberId]);
      if (!dests.length) return false;
      const now = new Date().toISOString();
      const results = await Promise.all(dests.map(async (d) => ({ url: d.url, r: await post(d.kind, d.url, a, now) })));
      await T.mutate((d) => {
        const st = integ(d);
        const cur = st.members[memberId];
        for (const { url, r } of results) {
          const dest = [cur?.slack, cur?.webhook].find((x) => x?.url === url);
          if (dest) record(dest, r, now);
          if (r.ok) st.stats.sent.watch = (st.stats.sent.watch ?? 0) + 1;
          else st.stats.failed++;
          if (r.ok) logAlert(d, memberId, log.map((x) => ({ at: now, alert: x.alert, kind: "watch", channel: dest?.kind === "webhook" ? ("webhook" as const) : ("slack" as const), count: x.count })));
        }
      });
      return results.some((x) => x.r.ok);
    })(),
  );
}

/**
 * A Workflows v2 notify step (RN_WORKFLOWS_V2): post one alert to the member's own working Slack, or
 * their own webhook, only that one. Null when that kind isn't connected (or integrations aren't
 * allowed on the plan); else whether it took it.
 */
export function postToKind(memberId: string, kind: "slack" | "webhook", a: Alert, log: { alert: string; count: number }[]): Promise<boolean | null> {
  return track(
    (async () => {
      if (!integrationsAllowed(memberId)) return null;
      const s = await loadState();
      const dest = live(s.integrations?.members[memberId]).find((d) => (kind === "webhook" ? d.kind === "webhook" : d.kind !== "webhook"));
      if (!dest) return null;
      const now = new Date().toISOString();
      const r = await post(dest.kind, dest.url, a, now);
      await T.mutate((d) => {
        const st = integ(d);
        const cur = st.members[memberId];
        const dd = [cur?.slack, cur?.webhook].find((x) => x?.url === dest.url);
        if (dd) record(dd, r, now);
        if (r.ok) st.stats.sent.watch = (st.stats.sent.watch ?? 0) + 1;
        else st.stats.failed++;
        if (r.ok) logAlert(d, memberId, log.map((x) => ({ at: now, alert: x.alert, kind: "watch", channel: kind, count: x.count })));
      });
      return r.ok;
    })(),
  );
}

/** The member's id in their own Slack, for a post that says their name. */
export const slackUserOf = (s: State, memberId: string): string | undefined => s.integrations?.members[memberId]?.slack?.user;
/** The member has a working Slack or webhook connected. */
export const connectedFor = (s: State, memberId: string) => live(s.integrations?.members[memberId]).length > 0;

let timer: ReturnType<typeof setTimeout> | null = null;
let timerAt = Infinity;
function wakeAt(ms: number) {
  if (ms >= timerAt && timer) return;
  if (timer) clearTimeout(timer);
  timerAt = ms;
  timer = setTimeout(() => {
    timer = null;
    timerAt = Infinity;
    void flushDue().catch((e) => console.error("alert batch failed", e));
  }, Math.max(1000, ms - Date.now()));
  timer.unref?.();
}

/**
 * An event for one member. Goes out now if no post of its kind went out in the last 15
 * minutes, else waits and goes out with the rest when the window opens. Dropped when the member
 * has nothing connected, turned this alert off, or isn't allowed integrations. Says what came of
 * it: "sent" only when a destination accepted the post, "later" while it waits, "no" otherwise.
 */
export function deliver(memberId: string, item: AlertItem): Promise<"sent" | "later" | "no"> {
  return track(
    (async () => {
      if (!integrationsAllowed(memberId)) return "no";
      const s0 = await loadState();
      // Free (while billing is live) gets the weekly roles post only: message and seat alerts are Pro's.
      if (!alertKindOpen(s0, memberId, item.kind) && !isOne(item)) return "no";
      const m0 = s0.integrations?.members[memberId];
      if (!live(m0).length || m0?.alerts[item.kind] === false) return "no";
      const nowMs = Date.now();
      const due = await T.mutate((d): { send: AlertItem[] } | { wait: number } | null => {
        const mine = integ(d).members[memberId];
        if (!mine || !live(mine).length || mine.alerts[item.kind] === false) return null;
        const last = Date.parse(mine.lastSent[item.kind] ?? "");
        const waiting = mine.pending[item.kind];
        if (waiting?.length || (Number.isFinite(last) && nowMs - last < BATCH_WINDOW_MS)) {
          mine.pending[item.kind] = [...(waiting ?? []), item].slice(-50);
          return { wait: (Number.isFinite(last) ? last : nowMs) + BATCH_WINDOW_MS };
        }
        mine.lastSent[item.kind] = new Date(nowMs).toISOString();
        return { send: [item] };
      });
      if (!due) return "no";
      if ("wait" in due) return wakeAt(due.wait), "later";
      return (await sendNow(memberId, item.kind, due.send)) ? "sent" : "no";
    })(),
  );
}

/** Send every batch whose window has opened. Runs on a timer, and once after a restart. */
export function flushDue(): Promise<number> {
  return track(
    (async () => {
      const nowMs = Date.now();
      const s0 = await loadState();
      const any = Object.values(s0.integrations?.members ?? {}).some((m) => Object.values(m.pending ?? {}).some((x) => x?.length));
      if (!any) return 0;
      let next = Infinity;
      const ready = await T.mutate((d) => {
        const out: { memberId: string; kind: AlertKind; items: AlertItem[] }[] = [];
        for (const [memberId, mine] of Object.entries(integ(d).members)) {
          for (const kind of ALERT_KINDS) {
            const items = mine.pending?.[kind];
            if (!items?.length) continue;
            const last = Date.parse(mine.lastSent[kind] ?? "");
            const opens = Number.isFinite(last) ? last + BATCH_WINDOW_MS : 0;
            if (opens > nowMs) {
              next = Math.min(next, opens);
              continue;
            }
            delete mine.pending[kind];
            if (!live(mine).length || mine.alerts[kind] === false || !integrationsAllowed(memberId) || (!alertKindOpen(d, memberId, kind) && !items.every(isOne))) continue;
            mine.lastSent[kind] = new Date(nowMs).toISOString();
            out.push({ memberId, kind, items });
          }
        }
        return out;
      });
      if (Number.isFinite(next)) wakeAt(next);
      await Promise.all(ready.map((x) => sendNow(x.memberId, x.kind, x.items)));
      return ready.length;
    })(),
  );
}

// After a restart, batches that were waiting go out once their window opens.
if (process.env.NEXT_PHASE !== "phase-production-build") {
  const t = setTimeout(() => void flushDue().catch(() => {}), 5000);
  t.unref?.();
}
