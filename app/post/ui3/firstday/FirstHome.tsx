"use client";

/**
 * The first Home (RN_FIRSTDAY; owner, Dec 30, 2026, version A of the approved drawings), on the day set-up ends: five companies, the
 * first worked out in full with a note ready to use, the four others with one tap each, and Slack after that. Every word is what
 * GET /api/table?firstday=home says (lib/firstdayPage.ts). A tile with nothing true to say is not drawn, and the others take its place.
 *
 * "Use this note" puts the company in the pipeline and opens the note, ready to go. Until they say it went, the card stays with
 * "Your note is ready". `onNoteUsed`: told once the note was sent or copied. `onLater`: the guided session's quiet way past it. `slack={false}`: no Slack card. `children`: what stands there instead.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { memberTimeZone } from "@/lib/localDay";
import { STAGE_WORDS, type PipelineRec } from "@/lib/pipeline";
import { firstHeading, whyWords, type FirstdayHome, type FirstdayLead, type FirstdayPick } from "@/lib/firstdayTypes";
import { SlackConnect } from "../../../ui/SlackConnect";
import { calmFetch } from "../../../ui/shared";
import { openPlans } from "../../Billing";
import { addTargets, usePipeline } from "../../pipelineStore";
import { NoteCopied } from "../../SentAsk";
import { useApp } from "../../shell/pages";
import { ZeroCredits } from "../../ui";
import { PageShell } from "../frames";
import { CoTile } from "../work/CoTile";
import { NextStepSheet } from "../NextStep";
import { Arrow, initials, Scene, Shut, Tick } from "./art";
import "./firstHome.css";

const SAVE_LOST = "That didn't save. Try again.";
/** Slack put off on this page: for the day it is up. */
const slackOff = (id: string) => `tp_first_slack:${id}`;
const BG = ["o", "b", "y", "l"];
const wentOut = (e: PipelineRec | undefined) => !!e && (e.stage !== "reach" || !!e.intro?.askedAt);

export function FirstHome({ onNoteUsed, onNoteOpen, onLater, slack = true, children, onNone }: { onNoteUsed?: () => void; onNoteOpen?: (open: boolean) => void; onLater?: () => void; slack?: boolean; children?: ReactNode; /** Nothing to lead with, or the first day is over: today's Home. */ onNone: () => void }) {
  const c = useApp();
  const [d, setD] = useState<FirstdayHome | null>(null);
  const [failed, setFailed] = useState(false);
  const read = useCallback(async (): Promise<boolean> => {
    setFailed(false);
    const r = await calmFetch(`/api/table?firstday=home&tz=${encodeURIComponent(memberTimeZone())}`, { cache: "no-store" }).catch(() => null);
    const j = r?.ok ? ((await r.json().catch(() => null)) as FirstdayHome | null) : null;
    if (r?.status === 404 || (j && !j.lead)) return onNone(), false;
    if (!j) return setD((had) => (had ? had : (setFailed(true), null))), false;
    setD(j);
    return true;
  }, [onNone]);
  useEffect(() => void read(), [read]);
  const [note, setNote] = useState<string | null>(null);
  // The server opened these companies as it answered: a page still holding one as locked reads it again, so a tap never meets a lock.
  const stale = !!d && !c.waiting && [d.lead!, ...d.more].some((p) => p.name && c.byId.get(p.id)?.c.hidden !== false);
  const told = useRef(false);
  useEffect(() => {
    if (!stale || told.current) return;
    told.current = true;
    void c.act({ type: "firstday", op: "seen" }, { quiet: true, silentError: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale]);
  // The note that was open: sent or copied, it is done. Closed with neither, the card stays.
  const entries = usePipeline(true).view?.entries;
  const copied = useRef(false);
  const onCopied = useCallback(() => {
    copied.current = true;
    if (c.me.session) void c.act({ type: "session", op: "copied" }, { quiet: true, silentError: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const opened = useRef<string | null>(null);
  const open = (id: string) => ((copied.current = false), (opened.current = id), onNoteOpen?.(true), setNote(id));
  const went = !!opened.current && wentOut(entries?.find((e) => e.company === opened.current));
  useEffect(() => {
    if (!went || !opened.current) return;
    onNoteOpen?.(false);
    onNoteUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [went]);
  const closeNote = () => {
    setNote(null);
    onNoteOpen?.(false);
    if (copied.current) onNoteUsed?.();
  };
  const first = c.me.name.trim().split(/\s+/)[0] || "there";

  if (!d)
    return (
      <PageShell template="summary">
        <div className="fh" data-first-home={failed ? "lost" : "wait"} aria-busy={!failed}>
          <header className="fh-head">
            <h1>{failed ? "Your companies didn't load." : `Your first companies, ${first}.`}</h1>
            {failed ? (
              <button type="button" className="m-btn m-btn-primary" onClick={() => void read()}>
                Try again
              </button>
            ) : null}
          </header>
          {failed ? null : (
            <div className="fh-main" aria-hidden="true">
              <section className="fh-hero fh-wait">
                <div className="fh-sc">
                  <Scene at="night" />
                </div>
              </section>
              <ul className="fh-side">
                {BG.map((b) => (
                  <li key={b} className={`fh-c ${b}`} />
                ))}
              </ul>
            </div>
          )}
        </div>
      </PageShell>
    );
  const cos = 1 + d.more.length;
  // Fewer matches than the companies below: "1 company that fits you" over five of them reads wrong, so it is left out, and who worked "with them" too.
  const tiles = ([["fit", "g", ["companies", "that fit you"], ["company", "that fits you"]], ["roles", "y", ["open", `${d.fn ?? "leadership"} roles`], ["open", `${d.fn ?? "leadership"} role`]], ["people", "b", ["fractionals have", "worked with them"], ["fractional has", "worked with them"]]] as const).filter(([k]) => d.counts[k] && (k === "roles" || (d.counts.fit ?? 0) >= cos));
  return (
    <PageShell template="summary">
      <div className="fh" data-first-home="on">
        <header className="fh-head">
          <h1>{firstHeading(cos, first)}</h1>
          {tiles.length ? (
            <ul className={`fh-counts n${tiles.length}`}>
              {tiles.map(([k, cl, many, one]) => (
                <li key={k} className={cl} data-first-count={k}>
                  <b>{d.counts[k]!.toLocaleString("en-US")}</b>
                  <span>
                    {(d.counts[k] === 1 ? one : many)[0]}
                    <br />
                    {(d.counts[k] === 1 ? one : many)[1]}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </header>
        <div className={`fh-main${d.more.length ? "" : " one"}`}>
          <Hero key={d.lead!.id} l={d.lead!} d={d} read={read} onLater={onLater} onOpenNote={open} />
          {d.more.length ? (
            <ul className="fh-side">
              {d.more.map((p, k) => (
                <Side key={p.id} p={p} cl={BG[k % BG.length]} d={d} read={read} onNote={open} />
              ))}
            </ul>
          ) : null}
        </div>
        {slack && d.slack === "ask" ? <Slack fn={d.fn} /> : null}
        {children}
      </div>
      {note ? (
        <NoteCopied.Provider value={onCopied}>
          <NextStepSheet id={note} rec={null} onClose={closeNote} />
        </NoteCopied.Provider>
      ) : null}
    </PageShell>
  );
}

/** Opens a company that is still closed: the usual price, or nothing for today's free one. The page is read again either way. */
function useOpen(p: FirstdayPick, d: FirstdayHome, read: () => Promise<boolean>, /** Opened: what comes next. */ then?: () => void) {
  const c = useApp();
  const ref = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [zero, setZero] = useState(false);
  const go = async () => {
    if (busy) return;
    if (!p.free && d.credits < d.price) return setZero(true);
    setErr(null);
    setBusy(true);
    const co = { type: "unlock", entity: "company", id: p.id, field: "identity" } as const;
    const r = await c.act(p.free ? { ...co, from: "crystal", free: true } : co, { quiet: true, silentError: true });
    await read();
    setBusy(false);
    if (!r.ok) return setErr(r.message || SAVE_LOST);
    then?.();
  };
  const button = (cls: string) => (
    <>
      <button ref={ref} type="button" className={cls} onClick={() => void go()} disabled={busy} aria-busy={busy} data-first-open={p.id}>
        {busy ? "Unlocking" : p.free ? "Unlock for free" : "Unlock company"}
        {busy || p.free ? null : <small>{d.price} credits</small>}
      </button>
      {zero && ref.current ? <ZeroCredits anchor={ref.current} id={p.id} need={d.price} onClose={() => setZero(false)} /> : null}
    </>
  );
  return { button, err };
}
const Warn = ({ say }: { say: string | null }) =>
  say ? (
    <p className="fh-warn" role="alert">
      {say}
    </p>
  ) : null;
const LinkedIn = () => <img src="/brands/linkedin.svg" width={18} height={18} alt="" />;
const capital = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
/** "Birchwell Software is hiring ..." under its own name: the name once. */
const under = (p: FirstdayPick) => (p.name && p.head.startsWith(`${p.name} `) ? capital(p.head.slice(p.name.length + 1).replace(/^is (?=\w+ing\b|like\b|similar\b)/, "")).replace(/\.$/, "") : p.head.replace(/\.$/, ""));

function Side({ p, cl, d, read, onNote }: { p: FirstdayPick; cl: string; d: FirstdayHome; read: () => Promise<boolean>; onNote: (id: string) => void }) {
  const c = useApp();
  const { button, err } = useOpen(p, d, read, () => c.openCompany(p.id));
  return (
    <li className={`fh-c ${cl}`} data-first-side={p.id}>
      <div className="fh-ct">
        {p.name ? (
          <button type="button" className="fh-logo" onClick={() => c.openCompany(p.id)} aria-label={`Open ${p.name}`}>
            <CoTile id={p.id} name={p.name} s={48} />
          </button>
        ) : (
          <span className="fh-shut" aria-hidden="true">
            <Shut s={24} />
          </span>
        )}
        <div>
          <h3>
            {p.name ? (
              <button type="button" className="fh-name" onClick={() => c.openCompany(p.id)}>
                {p.name}
              </button>
            ) : (
              p.head
            )}
          </h3>
          <p>{p.name ? under(p) : p.facts}</p>
        </div>
      </div>
      <div className="fh-cb">
        {!p.name ? (
          button("fh-b2")
        ) : p.who ? (
          <>
            <span className="fh-w">
              <i className={cl} aria-hidden="true">
                {initials(p.who.name)}
              </i>
              <span>
                <b>{p.who.name}</b>
                {p.who.title ? <small>{p.who.title}</small> : null}
              </span>
            </span>
            <button type="button" className="fh-b2" onClick={() => onNote(p.id)}>
              Write to {p.who.name.split(/\s+/)[0]}
              <Arrow />
            </button>
          </>
        ) : p.find ? (
          <a className="fh-b2" href={p.find} target="_blank" rel="noopener noreferrer" aria-label={`Find who to contact at ${p.name} on LinkedIn`}>
            <LinkedIn />
            Find who to contact
          </a>
        ) : null}
      </div>
      <Warn say={err} />
    </li>
  );
}

function Hero({ l, d, read, onLater, onOpenNote }: { l: FirstdayLead; d: FirstdayHome; read: () => Promise<boolean>; onLater?: () => void; onOpenNote: (id: string) => void }) {
  const c = useApp();
  const pipe = usePipeline(true).view;
  const { button, err: lost } = useOpen(l, d, read);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const entry = pipe?.entries.find((e) => e.company === l.id);
  const here = pipe ? !!entry : !!l.deal;
  const sent = entry ? wentOut(entry) : !!l.sent;
  const copied = !!c.me.session?.stops.some((x) => x.k === "note" && x.s === "done");
  /** The company goes to the pipeline once, however often it is tapped (the server keeps one deal a company), and its note opens. */
  const use = async () => {
    if (busy || !l.name) return;
    setErr(null);
    if (!here) {
      setBusy(true);
      const r = await addTargets([l.id]);
      setBusy(false);
      if (!r.ok) return setErr(r.message || SAVE_LOST);
    }
    onOpenNote(l.id);
  };
  const to = entry?.to.name ?? l.who?.name ?? null;
  const title = sent ? `Your note to ${to ? to.split(/\s+/)[0] : l.name} is sent.` : here ? `${l.name} is in your pipeline.` : l.head;
  return (
    <section className="fh-hero" aria-labelledby="fh-lead" data-first-lead={l.id} data-first-used={sent ? "sent" : here || undefined}>
      <div className="fh-sc" aria-hidden="true">
        <Scene at="night" />
      </div>
      <div className="fh-hh">
        <span className="fh-lg">{l.name ? <button type="button" className="fh-logo" onClick={() => c.openCompany(l.id)} aria-label={`Open ${l.name}`}><CoTile id={l.id} name={l.name} s={76} /></button> : <span className="fh-shut big"><Shut s={36} /></span>}</span>
        <div>
          <span className="fh-pill">{sent ? "Sent" : here ? (copied ? "Note copied" : "Your note is ready") : l.name ? "Ready for you" : "Your best fit"}</span>
          <h2 id="fh-lead" tabIndex={-1}>
            {l.name && title.startsWith(l.name) ? (
              <>
                <button type="button" className="fh-name" onClick={() => c.openCompany(l.id)}>
                  {l.name}
                </button>
                {title.slice(l.name.length)}
              </>
            ) : (
              title
            )}
          </h2>
          <p>{[l.when, l.facts].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      {l.name ? (
        <div className="fh-g">
          <div className="fh-gl">
            <Who l={l} />
            {l.payPro || l.pay ? <Pay l={l} fn={d.fn!} /> : l.changed ? <Changed v={l.changed} /> : null}
            {l.why ? (
              <div className="fh-t you" data-first-tile="why">
                <span className="fh-lab">Why they fit</span>
                <b>{whyWords(l.why)}</b>
                <ul>
                  {l.why.ticks.map((t) => (
                    <li key={t}>
                      <Tick />
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <div className="fh-gr">
            {here ? <Stages at={entry?.stage ?? (sent ? "sent" : "reach")} /> : null}
            {l.note ? (
              <div className="fh-note" data-first-note>
                <div className="fh-nh">
                  <span className="fh-lab">Your first note</span>
                  <b>{l.note.subject}</b>
                </div>
                {l.note.body.split(/\n{2,}/).map((p, k) => (
                  <p key={k}>{p}</p>
                ))}
              </div>
            ) : null}
            {sent ? (
              <button type="button" className="m-btn m-btn-primary fh-cta wide" onClick={() => c.openPage("pipeline")} data-first-pipe>
                See your pipeline
                <Arrow />
              </button>
            ) : (
              <div className="fh-acts">
                <button type="button" className="m-btn m-btn-primary fh-cta" onClick={() => void use()} disabled={busy} aria-busy={busy} {...(here ? { "data-first-write": true } : { "data-first-use": true })}>
                  {busy ? "Saving" : here ? "Open the note" : l.note ? "Use this note" : l.who ? `Write to ${l.who.name.split(/\s+/)[0]}` : "Write a note"}
                  <Arrow />
                </button>
                {onLater ? (
                  <button type="button" className="fh-link lite" onClick={onLater} data-first-later>
                    Later
                  </button>
                ) : here ? (
                  <button type="button" className="fh-link lite" onClick={() => c.openPage("pipeline")}>
                    See your pipeline
                  </button>
                ) : null}
              </div>
            )}
            <Warn say={err} />
          </div>
        </div>
      ) : (
        <div className="fh-closed">
          <ul>
            {["Company name", "Who to contact", "Your first note"].map((x) => (
              <li key={x}>
                <Shut s={22} />
                <b>{x}</b>
                <i aria-hidden="true" />
              </li>
            ))}
          </ul>
          {button("m-btn m-btn-primary fh-cta wide")}
          <Warn say={lost} />
        </div>
      )}
    </section>
  );
}
function Who({ l }: { l: FirstdayLead }) {
  return (
    <div className="fh-t who" data-first-tile="who">
      <span className="fh-lab">Who to contact</span>
      <div className="fh-p">
        <i className={l.who ? undefined : "qq"} aria-hidden="true">
          {l.who ? initials(l.who.name) : "?"}
        </i>
        <span>
          <b>{l.who ? l.who.name : "Not found yet"}</b>
          {l.who?.title ? <small>{l.who.title}</small> : null}
        </span>
      </div>
      {l.who?.linkedin ? (
        <a className="fh-link" href={l.who.linkedin} target="_blank" rel="noopener noreferrer" aria-label={`${l.who.name} on LinkedIn`}>
          <LinkedIn />
          LinkedIn
        </a>
      ) : l.find ? (
        <a className="fh-b2" href={l.find} target="_blank" rel="noopener noreferrer" aria-label={`Find who to contact at ${l.name} on LinkedIn`}>
          <LinkedIn />
          Find who to contact
        </a>
      ) : null}
    </div>
  );
}
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
/** What their function charges: the middle of it, and the middle half when enough people are behind that. */
function Pay({ l, fn }: { l: FirstdayLead; fn: string }) {
  const p = l.pay;
  const top = p ? Math.max(p.p75 ?? 0, p.median) * 1.35 : 1;
  const x = (n: number) => 10 + Math.min(1, n / top) * 280;
  const half = p?.p25 && p.p75 ? [x(p.p25), x(p.p75)] : p ? null : [127, 220];
  return (
    <div className={`fh-t pay${p ? "" : " shut"}`} data-first-tile="pay">
      <span className="fh-lab">What {fn} fractionals charge</span>
      <b>
        {p ? (
          `${usd(p.median)} a month`
        ) : (
          <>
            <Shut s={20} /> Rates are on Pro
          </>
        )}
      </b>
      <svg viewBox={`0 0 300 ${p && half ? 62 : 46}`} aria-hidden="true">
        <rect x="10" y="16" width="280" height="14" rx="7" fill="#fff" opacity=".7" />
        {half ? <rect x={half[0]} y="16" width={half[1] - half[0]} height="14" rx="7" fill={p ? "#c0743a" : "#cfa95a"} /> : null}
        {p ? (
          <>
            <circle cx={x(p.median)} cy="23" r="12" fill="#0b1d18" />
            <circle cx={x(p.median)} cy="23" r="5" fill="#c9f24d" />
            {half ? (
              <g fontSize="17" fontWeight="600" fill="#0b1d18" textAnchor="middle">
                <text x={Math.min(half[0], half[1] - 66)} y="54">
                  {usd(p.p25!)}
                </text>
                <text x={half[1]} y="54">
                  {usd(p.p75!)}
                </text>
              </g>
            ) : null}
          </>
        ) : null}
      </svg>
      {p ? (
        <small>Half of them charge this or more.</small>
      ) : (
        <button type="button" className="fh-link" onClick={() => openPlans("bench")}>
          See Pro
        </button>
      )}
    </div>
  );
}
const Changed = ({ v }: { v: NonNullable<FirstdayLead["changed"]> }) => (
  <div className="fh-t gone" data-first-tile="changed">
    <span className="fh-lab">What&apos;s new</span>
    <b>{v.what}</b>
    <div className="fh-tl" aria-hidden="true">
      <i />
      <i className="x" />
      <i className="qq" />
    </div>
    <div className="fh-tx">
      <span>Before</span>
      <span>{v.when}</span>
      <span>Today</span>
    </div>
  </div>
);
/** Where the company is now, on the pipeline's own line. */
const Stages = ({ at }: { at: PipelineRec["stage"] }) => {
  const line = ["reach", "sent", "replied", "meeting", "proposal", "won"] as const;
  const now = Math.max(0, line.findIndex((s) => s === at));
  return (
    <ol className="fh-stages" aria-label={`Your pipeline. The company is at ${STAGE_WORDS[line[now]]}.`} data-first-stage={line[now]}>
      {line.map((s, k) => (
        <li key={s} className={k <= now ? "on" : undefined} aria-current={k === now ? "step" : undefined}>
          <i aria-hidden="true">{k <= now ? <Tick /> : null}</i>
          {STAGE_WORDS[s]}
        </li>
      ))}
    </ol>
  );
};

/* ---------- after that: Slack ---------- */

function Slack({ fn }: { fn: string | null }) {
  const c = useApp();
  const [off, setOff] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    try {
      if (localStorage.getItem(slackOff(c.me.id))) setOff(true);
    } catch {}
    // Back from Slack's page (/api/integrations/slack/start?from=home).
    const u = new URL(window.location.href);
    const out = u.searchParams.get("homeSlack");
    if (!out) return;
    if (out !== "connected") setSaid("Slack didn't connect. Try again.");
    u.searchParams.delete("homeSlack");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  }, [c.me.id]);
  if (off) return null;
  const notNow = () => {
    try {
      localStorage.setItem(slackOff(c.me.id), "1");
    } catch {}
    setOff(true);
  };
  return (
    <section className="fh-next" aria-labelledby="fh-slack" data-first-slack>
      <div className="fh-next-t">
        <span className="fh-pill">Next</span>
        <h2 id="fh-slack">Get new roles in Slack.</h2>
        <div className="fh-row">
          <a className="m-btn m-btn-primary fh-cta" href="/api/integrations/slack/start?from=home" aria-label="Connect Slack">
            <SlackConnect size={22} />
          </a>
          <button type="button" className="fh-link lite" onClick={notNow} aria-label="Not now: Slack">
            Not now
          </button>
        </div>
        <Warn say={said} />
      </div>
      <div className="fh-sl" aria-hidden="true">
        <div className="fh-sl-n">
          <i />
          <i />
          <i className="on" />
          <i />
        </div>
        <div className="fh-sl-m">
          <div className="fh-sl-h">
            <span className="fh-app">
              <img src="/brand/skin/mark.svg" width={26} height={26} alt="" />
            </span>
            <b>Merlin</b>
            <em>APP</em>
            <time>9:02 AM</time>
          </div>
          <p>1 new {fn ? `${fn} ` : ""}role today</p>
          <div className="fh-sl-c">
            <svg width="44" height="44" viewBox="0 0 48 48">
              <rect width="48" height="48" rx="12" fill="#7a3b8f" />
              <circle cx="24" cy="24" r="6" fill="#fff" />
              <path d="M24 8v8M24 32v8M8 24h8M32 24h8M13 13l5 5M30 30l5 5M35 13l-5 5M18 30l-5 5" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
            </svg>
            <div>
              <b>Juniper Field</b>
              <span>Fractional {fn ? `${fn} ` : ""}role</span>
              <small>SaaS · 51 to 200 employees · Oregon</small>
            </div>
            <span className="fh-sl-b">Open</span>
          </div>
        </div>
      </div>
    </section>
  );
}
