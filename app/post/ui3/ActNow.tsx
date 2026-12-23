"use client";

import { Failed } from "../states";
/**
 * Act now and My signals (RN_SIGNALS, lib/signals), in Crystal Ball's own tab of the new design.
 * Layer one is fit (which companies fit me); this is layer two: which of those to approach now,
 * because something is happening there, by the signals the member chose.
 *
 *   Act now      one row a company that passes the member's rules, newest signal first: who (a
 *                locked company described, never named), why it is here in one line, the fresh
 *                signals as chips with their dates in words, the best way in (a count, never a
 *                name), the fit ring, and Add to pipeline, Draft a note, Not now, Not a fit.
 *   My signals   a preset to start from, each kind on or off and how long it stays fresh, the
 *                rules (fit, how many signals at once, only where I have a way in, what is left
 *                out) and the Monday summary.
 *
 * Merlin finds and drafts; the member sends. A drafted note is shown to copy or open in their own
 * Gmail: nothing is sent from here, and the draft is not kept. Counts only: no score, no odds.
 */
import { useCallback, useEffect, useState } from "react";
import type { RadarKind } from "@/lib/radar/types";
import {
  ACT_NOW_CUT_WORDS, FIT_RULE_WORDS, FIT_RULES, FRESH_CHOICES, MIN_SIGNALS_MAX, PRESETS, SIGNAL_KINDS, SIGNAL_NAMES, daysAgo,
  type ActNowRow, type ActNowView, type FitRule, type PresetKey, type SignalPrefs,
} from "@/lib/signals/types";
import { useToast } from "../../ui/shared";
import { useApp } from "../shell/pages";
import { pipeAddedToast, useCoActs } from "./data";
import { Ic } from "./icons";
import { Chip, CoLogo, FitRing, RowMenu, Wait, type FitLike } from "./parts";
import { coLine, fit7, plural } from "./model";
import { Sheet, Switch } from "./work/parts";
import { gmailComposeUrl } from "./work/workflows/plan";
import { NoEmail } from "../NoEmail";
import { TRIAL_OPENS_DAILY } from "@/lib/tableFields";
import { cappedCount } from "@/lib/priceWords";
import { PassButton } from "../PeerSheets";
import { CO_ACT_WORDS } from "./coActs";
import { dealWord, pastTarget, useDeal } from "./dealState";

/* ---------- the list, fetched once a visit and shared ---------- */

type Snap = { data: ActNowView | null; failed: boolean; off: boolean };
let snap: Snap = { data: null, failed: false, off: false };
let loading: Promise<void> | null = null;
const subs = new Set<(s: Snap) => void>();
const tell = () => subs.forEach((f) => f(snap));
export function loadActNow(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = fetch("/api/signals", { cache: "no-store", headers: { accept: "application/json" } })
    .then(async (r) => {
      if (r.status === 404) snap = { data: null, failed: false, off: true };
      else if (!r.ok) snap = { ...snap, failed: true };
      else snap = { data: (await r.json()) as ActNowView, failed: false, off: false };
    })
    .catch(() => void (snap = { ...snap, failed: true }))
    .finally(() => {
      loading = null;
      tell();
    });
  return loading;
}
export function useActNow(on: boolean): Snap & { reload: () => Promise<void> } {
  const [s, setS] = useState(snap);
  useEffect(() => {
    if (!on) return;
    subs.add(setS);
    setS(snap);
    if (!snap.data && !snap.off && !loading) void loadActNow();
    return () => void subs.delete(setS);
  }, [on]);
  return { ...s, reload: () => loadActNow(true) };
}
async function post<T>(body: unknown): Promise<T & { error?: string }> {
  try {
    const r = await fetch("/api/signals", { method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { ...j, error: j.error || "That didn't go through. Try again." };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." } as T & { error: string };
  }
}
const setView = (v: ActNowView | undefined) => {
  if (!v) return;
  snap = { data: v, failed: false, off: false };
  tell();
};

/* ---------- the tab ---------- */

const presetName = (k: PresetKey | null) => (k ? PRESETS.find((p) => p.key === k)?.name ?? null : null);

/**
 * Act now's rows that are in Crystal Ball's list (`inBall`, the public ids All shows): Act now is a part of All, never
 * more, so its count and list always read as a subset of the tab beside it. No list given: every row.
 */
export const actNowRows = (v: ActNowView | null, inBall?: Set<string> | null): ActNowRow[] => (v ? (inBall ? v.rows.filter((r) => inBall.has(r.id)) : v.rows) : []);

export function ActNowPanel({ onSettings, inBall }: { onSettings: () => void; inBall?: Set<string> | null }) {
  const c = useApp();
  const a = useActNow(true);
  const v = a.data;
  if (!v)
    return a.failed ? (
      <Failed what="Act now" retry={() => void a.reload()} />
    ) : (
      <Wait line="Reading your signals" shape="cards" />
    );
  const pre = presetName(v.prefs.preset);
  const on = SIGNAL_KINDS.filter((k) => v.prefs.kinds[k].on).length;
  const rows = actNowRows(v, inBall);
  const sigN = rows.reduce((n, r) => n + r.chips.length, 0);
  return (
    <>
      <div className="an-head">
        <p className="m-small">
          <b>{plural(rows.length, "company", "companies")}</b> from All to approach now, with {plural(sigN, "fresh signal", "fresh signals")} between them.{" "}
          {pre ? `Signals: ${pre}.` : `${plural(on, "signal", "signals")} on.`} Fit: {(v.cut ? ACT_NOW_CUT_WORDS[v.cut] : FIT_RULE_WORDS[v.prefs.fit]).toLowerCase()}{v.cut ? ", best fit first" : ""}.
          {v.prefs.min > 1 ? ` At least ${v.prefs.min} signals at once.` : ""}
          {v.prefs.wayIn ? " Only where you have a way in." : ""}
        </p>
        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={onSettings}>
          <Ic n="sliders" />
          My signals
        </button>
      </div>
      {!v.icp && v.prefs.fit !== "any" && (
        <p className="m-small an-note">
          Fit needs your ideal client.{" "}
          <button type="button" className="u3-link" onClick={c.openProfile}>
            Set your ideal client
          </button>{" "}
          or pick Any fit in My signals.
        </p>
      )}
      {v.trialCap && (
        <p className="m-small an-note" data-trial-cap>
          {cappedCount(TRIAL_OPENS_DAILY)}
        </p>
      )}
      <div className="m-table opps an-list">
        {rows.length ? (
          rows.map((r) => <ActRow key={r.id} r={r} today={v.today} />)
        ) : (
          <div className="empty">
            <b>Nobody to approach right now.</b>
            <span className="m-sub">Merlin keeps watching. A company shows here the day it passes your rules. Turn on more signals, or keep them fresh longer, in My signals.</span>
          </div>
        )}
      </div>
      <p className="m-small an-foot">Counts and dates only. Merlin finds and drafts; you send. Nothing goes to a company without your tap.</p>
    </>
  );
}

function ActRow({ r, today }: { r: ActNowRow; today: string }) {
  const c = useApp();
  const toast = useToast();
  const acts = useCoActs();
  const i = c.byId.get(r.id);
  const [busy, setBusy] = useState<string | null>(null);
  // Added to the pipeline: shown at once, before the list reads again (owner, 2026-12-01: a click must answer right away).
  const [added, setAdded] = useState(false);
  const [draft, setDraft] = useState<{ subject: string; body: string; company: string } | null>(null);
  const [refer, setRefer] = useState(false);
  const [folded, setFolded] = useState<ActNowView | null>(null);
  const parts = r.about.split(" · ");
  const title = r.name ?? parts[0];
  const sub = r.name ? (i ? coLine(i) : r.about) : parts.slice(1).join(" · ") || "Details open with the company";
  const fit: FitLike = i ? fit7(i, c.me) : { n: r.fit.n, of: r.fit.of, traits: [], band: r.fit.band };
  const open = () => c.openCompany(r.id);
  const deal = useDeal(r.id);
  const hide = async (how: "notnow" | "nofit") => {
    setBusy(how);
    const x = await post<{ message: string; view: ActNowView }>({ op: "hide", id: r.id, r: how });
    setBusy(null);
    if (x.error) return toast(x.error, true);
    // Not a fit (PMF F4): the row folds to one line in place, "Know someone it fits?", until it is closed or referred.
    if (how === "nofit") return setFolded(x.view);
    setView(x.view);
    toast(x.message);
  };
  const pipe = async () => {
    setBusy("pipe");
    setAdded(true);
    const x = await acts.addPipe(r.id);
    setBusy(null);
    if (!x.ok) setAdded(false);
    pipeAddedToast(toast, x, { id: r.id, openCompany: c.openCompany });
    if (x.ok) void loadActNow(true);
  };
  const write = async () => {
    // Free: a locked company is described, so a note can't name it yet. Open it (Crystal Ball's own open) and say why.
    if (r.locked) {
      toast("Open the company first: a note names it.");
      return open();
    }
    setBusy("draft");
    const x = await post<{ subject: string; body: string; company: string }>({ op: "draft", id: r.id });
    setBusy(null);
    if (x.error) return toast(x.error, true);
    setDraft({ subject: x.subject, body: x.body, company: x.company });
  };
  if (folded)
    return (
      <div className="op an-row an-fold" data-refer-fold>
        <span className="an-fold-t">Off your list. Know someone it fits?</span>
        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => setRefer(true)} data-refer-fold-go>
          Refer it
        </button>
        <button type="button" className="m-btn m-btn-ghost m-btn-sm" aria-label="Close" onClick={() => setView(folded)}>
          <Ic n="x" />
        </button>
        <PassButton company={r.id} from="crystal" open={refer} onClose={() => (setRefer(false), setView(folded))} />
      </div>
    );
  return (
    <div className="op an-row">
      <div className="op-main an-main">
        <button type="button" className="m-co" onClick={open}>
          {i ? (
            <CoLogo i={i} s={48} name={r.name} />
          ) : (
            <span className="m-logo locked" style={{ "--s": "48px" } as React.CSSProperties} aria-hidden="true">
              <Ic n="lock" />
            </span>
          )}
          <div>
            <span className="m-name">
              <span>{title}</span>
              {r.locked && (
                <Chip kind="soft" sm icon="lock">
                  Locked
                </Chip>
              )}
            </span>
            <small>{sub}</small>
          </div>
        </button>
        <div className="an-opp">
          <b>{r.why}</b>
          <ul className="an-chips" aria-label="Fresh signals">
            {r.chips.slice(0, 4).map((x, k) => (
              <li key={k}>
                <Chip kind={daysAgo(x.at, today) < 7 ? "gold" : "soft"} sm dot title={SIGNAL_NAMES[x.kind].name}>
                  {x.words}
                </Chip>
              </li>
            ))}
            {r.chips.length > 4 && <li className="m-small">and {plural(r.chips.length - 4, "more", "more")}</li>}
            <li className="an-way">
              {r.way ? (
                <Chip kind="forest" sm icon="route" title={`${plural(r.way.n, "way in", "ways in")} through your contacts and connections, the best one ${r.way.strength.toLowerCase()}. Open the company to see who and how.`}>
                  {r.way.first > 0 ? "A contact or connection there" : plural(r.way.n, "way in", "ways in")}
                </Chip>
              ) : (
                <small>No way in yet</small>
              )}
            </li>
          </ul>
        </div>
        <FitRing fit={fit} />
        <div className="op-acts an-acts">
          {/* The one action set, in its one order (coActs.ts): Add to pipeline, Draft a note, Refer it; then More. */}
          {r.inPipe || added || deal ? (
            <span data-co-act="pipeline">
              <Chip kind="forest" sm icon="check">
                {busy === "pipe" ? "Adding to your pipeline" : dealWord(deal)}
              </Chip>
            </span>
          ) : (
            <button type="button" className="m-btn m-btn-primary m-btn-sm" data-co-act="pipeline" disabled={!!busy} aria-busy={busy === "pipe" || undefined} onClick={() => void pipe()}>
              {CO_ACT_WORDS.pipeline}
            </button>
          )}
          {/* One main button per row: Draft a note and Refer it open from the three-dot menu. */}
          <span data-co-act="draft">{draft && <DraftSheet d={draft} onClose={() => setDraft(null)} />}</span>
          <span data-co-act="refer">
            <PassButton company={r.id} from="crystal" open={refer} onClose={() => setRefer(false)} />
          </span>
          <RowMenu
            label={`More for ${title}`}
            items={[
              ...(pastTarget(deal) ? [] : [{ icon: "send" as const, label: busy === "draft" ? "Drafting your note" : CO_ACT_WORDS.draft, sub: r.locked ? "Open the company first" : "In your voice, sent only by you", disabled: !!busy, onClick: () => void write() }]),
              { icon: "team" as const, label: "Refer it to a fractional", sub: "Not your fit?", onClick: () => setRefer(true) },
              { icon: "building", label: "Open the company", onClick: open },
              { icon: "cal", label: "Not now", sub: "Back when something new happens there, or once its signals go stale", disabled: !!busy, onClick: () => void hide("notnow") },
              { icon: "x", label: "Not a fit", sub: "Off your Act now list until you bring it back", disabled: !!busy, onClick: () => void hide("nofit") },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

function DraftSheet({ d, onClose }: { d: { subject: string; body: string; company: string }; onClose: () => void }) {
  const toast = useToast();
  const [subject, setSubject] = useState(d.subject);
  const [body, setBody] = useState(d.body);
  // Who it goes to: an address the member types (Merlin has nobody's address for this note). Open in Gmail only with one.
  const [to, setTo] = useState("");
  const gmail = gmailComposeUrl(to, subject, body);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${body}`);
      toast("Copied. Paste it where you write to them.");
    } catch {
      toast("Your browser didn't let Merlin copy it. Select the text and copy it yourself.", true);
    }
  };
  return (
    <div className="w3">
      <Sheet
        title={`A note to ${d.company}`}
        onClose={onClose}
        foot={
          <>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void copy()}>
              <Ic n="copy" />
              Copy note
            </button>
            {gmail ? (
              <a className="m-btn m-btn-primary m-btn-sm" href={gmail} target="_blank" rel="noopener noreferrer">
                <Ic n="mail" />
                Open in Gmail
              </a>
            ) : (
              <NoEmail first="whoever decides there" look="ui3" />
            )}
          </>
        }
      >
        <p className="m-small">A draft in your voice, for you to read, change and send yourself. Merlin sends nothing and doesn&apos;t keep it.</p>
        <label className="an-f">
          <span>To</span>
          <input type="email" inputMode="email" autoComplete="off" spellCheck={false} placeholder="Their email address, if you have it" value={to} onChange={(e) => setTo(e.target.value)} maxLength={254} />
        </label>
        <label className="an-f">
          <span>Subject</span>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
        </label>
        <label className="an-f">
          <span>Note</span>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={9} />
        </label>
      </Sheet>
    </div>
  );
}

/* ---------- My signals ---------- */

const daysWords = (n: number) => (n === 365 ? "1 year" : n % 30 === 0 && n >= 60 ? `${n / 30} months` : n === 7 ? "1 week" : n === 14 ? "2 weeks" : `${n} days`);

export function MySignalsSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const a = useActNow(true);
  const [p, setP] = useState<SignalPrefs | null>(a.data?.prefs ?? null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!p && a.data) setP(a.data.prefs);
  }, [a.data, p]);
  const kind = useCallback((k: RadarKind, x: Partial<SignalPrefs["kinds"][RadarKind]>) => setP((q) => (q ? { ...q, preset: null, kinds: { ...q.kinds, [k]: { ...q.kinds[k], ...x } } } : q)), []);
  const preset = (key: PresetKey) =>
    setP((q) => (q ? { ...q, preset: key, kinds: Object.fromEntries(SIGNAL_KINDS.map((k) => [k, { ...q.kinds[k], on: PRESETS.find((x) => x.key === key)!.kinds.includes(k) }])) as SignalPrefs["kinds"] } : q));
  const save = async () => {
    if (!p) return;
    setBusy(true);
    const x = await post<{ message: string; view: ActNowView }>({ op: "prefs", prefs: p });
    setBusy(false);
    if (x.error) return toast(x.error, true);
    setView(x.view);
    toast(x.message);
    onClose();
  };
  const back = async () => {
    setBusy(true);
    const x = await post<{ message: string; view: ActNowView }>({ op: "back" });
    setBusy(false);
    if (x.error) return toast(x.error, true);
    setView(x.view);
    toast(x.message);
  };
  const notFit = a.data?.counts.notFit ?? 0;
  return (
    <div className="w3">
      <Sheet
        lg
        title="My signals"
        onClose={onClose}
        foot={
          <>
            <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="m-btn m-btn-primary m-btn-sm" disabled={!p || busy} aria-busy={busy || undefined} onClick={() => void save()}>
              Save
            </button>
          </>
        }
      >
        {!p ? (
          <Wait line="Reading your signals" shape="lines" rows={4} />
        ) : (
          <div className="an-set">
            <p className="m-small">Fit says which companies suit you. Signals say which of them to approach now. Pick the ones that count for you and how long each stays fresh.</p>
            <section>
              <h3 className="an-h">Start from</h3>
              <div className="an-presets" role="radiogroup" aria-label="Start from">
                {PRESETS.map((x) => (
                  <button key={x.key} type="button" role="radio" aria-checked={p.preset === x.key} className={`an-preset${p.preset === x.key ? " on" : ""}`} onClick={() => preset(x.key)}>
                    <b>{x.name}</b>
                    <small>{x.sub}</small>
                  </button>
                ))}
              </div>
            </section>
            <section>
              <h3 className="an-h">Signals that count</h3>
              <ul className="an-kinds">
                {SIGNAL_KINDS.map((k) => (
                  <li key={k} className={p.kinds[k].on ? "" : "off"}>
                    <Switch sm on={p.kinds[k].on} label={SIGNAL_NAMES[k].name} set={(on) => kind(k, { on })} />
                    <span className="an-k">
                      <b>{SIGNAL_NAMES[k].name}</b>
                      <small>{SIGNAL_NAMES[k].sub}</small>
                    </span>
                    <label className="an-days">
                      <span className="w-sr">Fresh for</span>
                      <select disabled={!p.kinds[k].on} value={p.kinds[k].days} onChange={(e) => kind(k, { days: Number(e.target.value) })} aria-label={`${SIGNAL_NAMES[k].name}: fresh for`}>
                        {[...new Set([...FRESH_CHOICES, p.kinds[k].days])]
                          .sort((x, y) => x - y)
                          .map((d) => (
                            <option key={d} value={d}>
                              Fresh for {daysWords(d)}
                            </option>
                          ))}
                      </select>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h3 className="an-h">Rules for Act now</h3>
              <div className="an-rule">
                <span>Fit</span>
                <span className="m-seg" role="group" aria-label="Fit">
                  {FIT_RULES.map((f: FitRule) => (
                    <button key={f} type="button" aria-pressed={p.fit === f} onClick={() => setP({ ...p, fit: f })}>
                      {FIT_RULE_WORDS[f]}
                    </button>
                  ))}
                </span>
              </div>
              <div className="an-rule">
                <span>Signals at once</span>
                <select value={p.min} onChange={(e) => setP({ ...p, min: Number(e.target.value) })} aria-label="Signals at once">
                  {Array.from({ length: MIN_SIGNALS_MAX }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      At least {n} fresh {n === 1 ? "signal" : "signals"}
                    </option>
                  ))}
                </select>
              </div>
              <ul className="an-toggles">
                <li>
                  <Switch sm on={p.wayIn} label="Only where I have a way in" set={(on) => setP({ ...p, wayIn: on })} />
                  <span>Only where I have a way in</span>
                </li>
                <li>
                  <Switch sm on={p.exclude.pipeline} label="Leave out companies in my pipeline" set={(on) => setP({ ...p, exclude: { ...p.exclude, pipeline: on } })} />
                  <span>Leave out companies in my pipeline past Target</span>
                </li>
                <li>
                  <Switch sm on={p.exclude.hidden} label="Leave out companies I hid" set={(on) => setP({ ...p, exclude: { ...p.exclude, hidden: on } })} />
                  <span>Leave out companies I hid</span>
                </li>
                <li>
                  <Switch sm on={p.weekly} label="Every Monday, tell me who entered Act now" set={(on) => setP({ ...p, weekly: on })} />
                  <span>Every Monday, tell me who entered Act now this week (the bell, and email and Slack where your alerts go)</span>
                </li>
              </ul>
              {notFit > 0 && (
                <p className="m-small">
                  {plural(notFit, "company", "companies")} marked Not a fit.{" "}
                  <button type="button" className="u3-link" disabled={busy} onClick={() => void back()}>
                    Bring them back
                  </button>
                </p>
              )}
            </section>
          </div>
        )}
      </Sheet>
    </div>
  );
}
