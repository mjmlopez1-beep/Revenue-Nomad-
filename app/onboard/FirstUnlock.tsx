"use client";

/**
 * Set-up's last screen (RN_FIRSTDAY; owner, Dec 30, 2026, the approved drawings): three companies described and not named, one button,
 * "Unlock company". Once it is open the page says what it took, and three questions about the member's own client earn the credits
 * back. Then Home, and the trial starts (lib/firstday.ts). Everything shown is what GET /api/table?firstday=step says: a closed tab,
 * a lost answer or a second browser comes back to the same place. Nobody is held here: nothing to unlock goes straight to Home,
 * nothing to earn is never offered, and "Not sure" passes any question.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { FUNCTIONS, holderNameOk } from "@/lib/tableFields";
import { FOUNDING_TRIAL_DAYS, TRIAL_DAYS } from "@/lib/billing/rules";
import { memberTimeZone } from "@/lib/localDay";
import type { Me } from "@/lib/tableTypes";
import { earnedWords, fitWords, pickedWords, type FirstdayAsk, type FirstdayCo, type FirstdayStep } from "@/lib/firstdayTypes";
import { CoTile } from "../post/ui3/work/CoTile";
import { SetupBar } from "../post/ui3/PathBar";
import { Coin, Hills, initials, Meadow, PLACES, Scene, Shut, Tick } from "../post/ui3/firstday/art";
import { CompanyField, type CompanyValue, type KnownCompany } from "../ui/CompanyField";
import { useLayer } from "../ui/layer";
import type { Act } from "../ui/shared";
import { NAME_ASK, YourName } from "./YourName";
import "./firstUnlock.css";

/** The company shows for this long before its credits are spoken of. */
const SHOW_MS = 1900;
const SAVE_LOST = "That didn't save. Try again.";
type Stage = "seen" | "used" | "ask" | "add" | "back";
const QUIET = { quiet: true, silentError: true } as const;

export function FirstUnlock({ me, act, headRef, known = [], onDone }: { me: Me; act: Act; headRef: RefObject<HTMLHeadingElement | null>; known?: KnownCompany[]; /** The step is closed, and the server knows. `to`: the page they came for (Me.arrive), in place of Home. */ onDone: (to?: string) => void | Promise<void> }) {
  const [d, setD] = useState<FirstdayStep | null>(null);
  const [failed, setFailed] = useState(false);
  const [stage, setStage] = useState<Stage>("seen");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  /** The three questions, as they were when the first was asked, and how many are behind the member. */
  const [asks, setAsks] = useState<FirstdayAsk[]>([]);
  const [at, setAt] = useState(0);
  const [won, setWon] = useState<string[]>([]);
  /** An answer earned one just now: "+1" beside the coins. */
  const [plus, setPlus] = useState(false);
  const leaving = useRef(false);

  const read = useCallback(async (): Promise<FirstdayStep | null> => {
    return fetch(`/api/table?firstday=step&tz=${encodeURIComponent(memberTimeZone())}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<FirstdayStep>) : null))
      .catch(() => null);
  }, []);
  /** Over: the trial starts there, once, whoever says it and however often. */
  const done = useCallback(
    async (to?: string) => {
      if (leaving.current) return;
      leaving.current = true;
      setErr(null);
      setBusy("Opening Home");
      const r = await act({ type: "firstday", op: "done" }, QUIET);
      if (!r.ok) {
        leaving.current = false;
        setBusy(null);
        return setErr(SAVE_LOST);
      }
      await onDone(to);
    },
    [act, onDone],
  );
  const start = useCallback(async () => {
    setFailed(false);
    const got = await read();
    if (!got) return setFailed(true);
    if (got.skip) return void done();
    setD(got);
    if (!got.opened) return;
    // Back after a closed tab: where they were.
    setAsks(got.asks);
    setStage(got.earned > 0 ? (got.asks.length ? "ask" : "back") : "used");
  }, [read, done]);
  // Once: `done` changes with the app under it.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);
  useEffect(() => {
    if (!d?.opened || stage !== "seen") return;
    const t = setTimeout(() => setStage("used"), SHOW_MS);
    return () => clearTimeout(t);
  }, [d?.opened, stage]);

  const unlock = async (id: string) => {
    if (busy) return;
    setErr(null);
    setBusy("Unlocking");
    const r = await act({ type: "unlock", entity: "company", id, field: "identity", setup: "firstday" }, QUIET);
    // Read again either way: an answer lost on the way still shows the company it opened.
    const got = await read();
    setBusy(null);
    if (got?.skip) return void done();
    if (!got?.opened) return setErr(r.ok || !r.message ? SAVE_LOST : r.message);
    setAsks(got.asks);
    setStage("seen");
    setD(got);
    requestAnimationFrame(() => headRef.current?.focus());
  };
  const next = async (k: number) => {
    setPlus(false);
    if (k < asks.length) return setAt(k);
    // What they earned is what their credit history says, not what was tapped.
    setBusy("Counting");
    const got = await read();
    setBusy(null);
    if (got && !got.skip) setD(got);
    if (got && !got.skip && got.earned > 0) return setStage("back");
    if (!got && won.length) return setErr("Something went wrong. Try again.");
    void done();
  };
  const answer = async (q: FirstdayAsk, value: string) => {
    if (busy) return;
    setErr(null);
    setBusy(value);
    const r = await act({ type: "fill", entity: q.entity, id: q.id, field: q.field, value, first: true }, QUIET);
    if (!r.ok) {
      // Said on another device already, or lost on the way: the server knows which.
      const got = await read();
      if (!got || got.asks.some((x) => x.id === q.id && x.field === q.field)) {
        setBusy(null);
        return setErr(r.message || SAVE_LOST);
      }
    }
    const got = await read();
    setBusy(null);
    if (got && !got.skip) {
      setPlus(got.earned > (d?.earned ?? 0));
      setD(got);
    }
    setWon((w) => [...w, `${q.id}.${q.field}`]);
    setTimeout(() => void next(at + 1), 650);
  };
  /** Their first client, from the credit card: added as set-up adds one, then its questions. */
  const addClient = async (v: CompanyValue, now: boolean, name: string) => {
    if (busy) return;
    setErr(null);
    setBusy("Adding");
    if (name !== me.name.trim()) {
      const r = await act({ type: "displayName", name }, QUIET);
      if (!r.ok) return setBusy(null), setErr(r.message || SAVE_LOST);
    }
    const fn: Record<string, string> = me.function && (FUNCTIONS as readonly string[]).includes(me.function) ? { function: me.function } : {};
    const r = await act({ type: "add", company: v.name, ...(v.id ? { companyId: v.id } : v.website ? { website: v.website } : {}), newEngagement: true, engagementFields: { operator: name, status: now ? "Active" : "Ended", ...fn }, operatorMemberId: "me" }, QUIET);
    const got = await read();
    setBusy(null);
    if (!r.ok && !got?.asks.length) return setErr(r.message || SAVE_LOST);
    if (got?.asks.length) {
      setD(got);
      setAsks(got.asks);
      setAt(0);
      return setStage("ask");
    }
    void done();
  };

  const close = () => (busy ? undefined : void done());
  const say = err ? (
    <p className="as-warn" role="alert">
      {err}
    </p>
  ) : null;
  const head = (tab: string, title: string) => (
    <>
      <SetupBar step={4} own />
      <span className="m-eyebrow forest">{tab}</span>
      <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
        {title}
      </h1>
    </>
  );

  if (failed || (!d && err))
    return (
      <main className="as-ai as-step un" data-first="lost">
        {head("Picked for you", failed ? "Your companies didn't load." : SAVE_LOST)}
        <div className="un-lost">
          <button type="button" className="m-btn m-btn-primary" onClick={() => void (failed ? start() : done())} disabled={!!busy}>
            Try again
          </button>
          <button type="button" className="m-btn m-btn-secondary" onClick={() => void done()} disabled={!!busy}>
            Go to Home
          </button>
        </div>
      </main>
    );
  if (!d)
    return (
      <main className="as-ai as-step un" data-first="wait" aria-busy="true">
        {head("Picked for you", me.setupLater ? "Finding companies hiring now." : "Finding companies that fit you.")}
        <ul className="un-cos wait" aria-hidden="true">
          {PLACES.map((p, k) => (
            <li key={p} className={`un-co ${p}${k ? "" : " first"}`}>
              <div className="un-top">
                <Scene at={p} />
              </div>
              <div className="un-body">
                <Hidden first={!k} />
              </div>
            </li>
          ))}
        </ul>
      </main>
    );

  const o = d.opened;
  if (!o)
    return (
      <main className="as-ai as-step un" data-first="pick">
        {head("Picked for you", d.plain ? pickedWords(d.picks.length) : fitWords(d.picks.length))}
        <ul className={`un-cos n${d.picks.length}`}>
          {d.picks.map((p, k) => (
            <Card key={p.id} p={p} k={k} plain={d.plain}>
              {k ? null : (
                <>
                  <button type="button" className="m-btn m-btn-primary un-go" onClick={() => void unlock(p.id)} disabled={!!busy} aria-busy={!!busy} data-first-unlock>
                    <Shut s={20} />
                    <span>{busy ?? "Unlock company"}</span>
                    {busy ? null : <small>{d.price} credits</small>}
                  </button>
                  {say}
                </>
              )}
            </Card>
          ))}
        </ul>
        {err ? (
          <button type="button" className="un-skip" onClick={() => void done()} disabled={!!busy}>
            Go to Home
          </button>
        ) : null}
      </main>
    );

  const total = d.credits + o.spent - d.earned;
  const q = asks[at];
  const can = asks.length > 0 || !!d.addClient;
  const more = me.arrive?.more ?? null;
  return (
    <main className="as-ai as-step un" data-first="opened">
      <SetupBar step={4} own />
      <section className="un-open">
        <Meadow />
        <div className="un-meet">
          <span className="un-logo">
            <CoTile id={o.id} name={o.name} s={104} />
          </span>
          <div>
            <span className="un-eb">Unlocked</span>
            <h1 className="m-display as-h1" tabIndex={-1} ref={headRef}>
              Meet {o.name}.
            </h1>
            <p>{o.facts}</p>
          </div>
        </div>
        <div className={`un-two${o.who ? "" : " one"}`}>
          {o.role ? (
            <div className="un-t role">
              <span className="un-lab">Open role</span>
              <b>{o.role}</b>
              {o.when ? <small>{o.when}</small> : null}
            </div>
          ) : (
            <div className="un-t role">
              <span className="un-lab">Why now</span>
              <b>{o.head}</b>
            </div>
          )}
          {o.who ? (
            <div className="un-t who">
              <span className="un-face" aria-hidden="true">
                {initials(o.who.name)}
              </span>
              <div>
                <span className="un-lab">Who to contact</span>
                <b>{o.who.name}</b>
                {o.who.title ? <small>{o.who.title}</small> : null}
              </div>
            </div>
          ) : null}
        </div>
      </section>
      {stage === "used" ? (
        <Pop key="used" id="used" onClose={close} label={`You used ${o.spent} of your ${total} credits.`}>
          <div className="un-ptop">
            <Hills />
            <div className="un-gone">
              {["c1", "c2", "c3"].slice(0, Math.min(3, o.spent)).map((c) => (
                <Coin key={c} s={52} cls={c} />
              ))}
            </div>
          </div>
          <div className="un-pb">
            <h2>
              You used {o.spent} of your {total} credits.
            </h2>
            <button type="button" className="m-btn m-btn-primary un-wide" onClick={() => void (asks.length ? setStage("ask") : d.addClient ? setStage("add") : done())} disabled={!!busy}>
              {!can ? (busy ?? "See your companies") : asks.length && asks.length < o.spent ? `Earn ${asks.length} back` : "Earn them back"}
            </button>
            {say}
          </div>
        </Pop>
      ) : stage === "add" ? (
        <AddClient name={me.name.trim()} known={known} busy={busy} say={say} onAdd={addClient} onHome={() => void done()} />
      ) : stage === "ask" && q ? (
        <Pop key={`ask-${at}`} id={`ask-${at}`} onClose={close} label={q.ask} q>
          <div className="un-qh">
            <div className="un-cl">
              <CoTile id={q.co.id} name={q.co.name} s={40} />
              <span>
                <small>Your client</small>
                <b>{q.co.name}</b>
              </span>
            </div>
            <span className="un-count" role="status" aria-label={`${d.credits} credits`}>
              <Coin s={24} />
              <b>{d.credits}</b>
              {plus ? <em>+1</em> : null}
            </span>
          </div>
          <div className="un-pb">
            {asks.length > 1 ? (
              <div className="un-dots" role="img" aria-label={`Question ${at + 1} of ${asks.length}`}>
                {asks.map((x, k) => (
                  <i key={x.field + x.id} className={k < at ? "on" : k === at ? "nx" : undefined}>
                    {k < at ? <Tick /> : k + 1}
                  </i>
                ))}
              </div>
            ) : null}
            <h2>{q.ask}</h2>
            <div className="un-opts">
              {q.options.map((x) => {
                const on = won.includes(`${q.id}.${q.field}`) ? false : busy === x;
                return (
                  <button key={x} type="button" className={on ? "on" : undefined} aria-pressed={on} onClick={() => void answer(q, x)} disabled={(!!busy && !on) || won.includes(`${q.id}.${q.field}`)}>
                    {x}
                  </button>
                );
              })}
            </div>
            <button type="button" className="un-skip" onClick={() => (setErr(null), void next(at + 1))} disabled={!!busy || won.includes(`${q.id}.${q.field}`)}>
              Not sure
            </button>
            {say}
          </div>
        </Pop>
      ) : stage === "back" ? (
        <Pop key="back" id="back" onClose={close} label={earnedWords(d.earned)}>
          <div className="un-ptop win">
            <Hills />
            <div className="un-big">
              <Coin s={76} />
              <b>{d.credits}</b>
            </div>
          </div>
          <div className="un-pb">
            <h2>{earnedWords(d.earned)}</h2>
            {d.trial ? <p>Your {me.plan?.founding ? FOUNDING_TRIAL_DAYS : TRIAL_DAYS}-day trial starts now.</p> : null}
            <button type="button" className="m-btn m-btn-primary un-wide" onClick={() => void done()} disabled={!!busy} aria-busy={!!busy}>
              {busy ?? "See your companies"}
            </button>
            {more ? (
              <button type="button" className="un-skip" onClick={() => void done(more.href)} disabled={!!busy} data-arrive>
                {more.label}
              </button>
            ) : null}
            {say}
          </div>
        </Pop>
      ) : null}
    </main>
  );
}

const Hidden = ({ first }: { first: boolean }) => (
  <div className="un-id">
    <span className="un-hid" aria-hidden="true">
      <Shut s={first ? 28 : 24} />
    </span>
    <span className="un-bars" aria-hidden="true">
      <i />
      <i />
    </span>
  </div>
);
function Card({ p, k, plain, children }: { p: FirstdayCo; k: number; /** They answered nothing: no company is a fit yet. */ plain?: boolean; children: ReactNode }) {
  return (
    <li className={`un-co ${PLACES[k % PLACES.length]}${k ? "" : " first"}`} data-first-co={p.id}>
      {k || plain ? null : <span className="un-tag">Your best fit</span>}
      <div className="un-top">
        <Scene at={PLACES[k % PLACES.length]} />
      </div>
      <div className="un-body">
        <Hidden first={!k} />
        <h2>{p.head}</h2>
        <p>{p.facts}</p>
        {p.when ? <span className="un-when">{p.when}</span> : null}
        {children}
      </div>
    </li>
  );
}
/** One of the step's cards over the page. The close button and Escape go to Home: nothing is earned, and it isn't asked again. */
function Pop({ id, label, q, onClose, children }: { id: string; label: string; q?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayer(ref, { onEscape: onClose, back: false, id });
  // One card follows another, and the button that was tapped goes with the first: the next one takes the focus.
  useEffect(() => {
    const t = setTimeout(() => {
      if (!ref.current?.contains(document.activeElement)) ref.current?.querySelector<HTMLElement>("input,.un-opts button,button:not(.un-x)")?.focus();
    }, 60);
    return () => clearTimeout(t);
  }, []);
  return (
    <>
      <div className="un-dim" aria-hidden="true" />
      <section ref={ref} className={`un-pop${q ? " q" : ""}`} role="dialog" aria-modal="true" aria-label={label} data-first-pop={id.replace(/-\d+$/, "")}>
        {children}
        {/* Last, so the card's own button has the focus as it opens. */}
        <button type="button" className="un-x" aria-label="Close" onClick={onClose} data-first-close>
          <span aria-hidden="true">×</span>
        </button>
      </section>
    </>
  );
}
function AddClient({ name, known, busy, say, onAdd, onHome }: { name: string; known: KnownCompany[]; busy: string | null; say: ReactNode; onAdd: (v: CompanyValue, now: boolean, name: string) => Promise<void>; onHome: () => void }) {
  const [v, setV] = useState<CompanyValue | null>(null);
  const ask = !holderNameOk(name);
  const [typed, setTyped] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const add = (now: boolean) => {
    const n = ask ? typed.trim().replace(/\s+/g, " ") : name;
    if (!holderNameOk(n)) return setBad(n ? "Use your first and last name, like Vera Tran." : NAME_ASK);
    if (v) void onAdd(v, now, n);
  };
  return (
    <Pop id="add" onClose={onHome} label="Add a client you've worked with" q>
      <div className="un-pb">
        <h2>{v ? "Are you still working with them?" : "Add a client you've worked with."}</h2>
        <div className="un-field">
          <CompanyField value={v} known={known} label="Your client's name or website" placeholder="Like Salesforce or salesforce.com" onChange={setV} />
        </div>
        {v && ask ? <YourName value={typed} onChange={(x) => (setTyped(x), setBad(null))} bad={bad} /> : null}
        {v ? (
          <div className="un-opts">
            <button type="button" onClick={() => add(true)} disabled={!!busy}>
              Yes
            </button>
            <button type="button" onClick={() => add(false)} disabled={!!busy}>
              Not anymore
            </button>
          </div>
        ) : null}
        <button type="button" className="un-skip" onClick={onHome} disabled={!!busy}>
          {busy ?? "See your companies"}
        </button>
        {say}
      </div>
    </Pop>
  );
}
