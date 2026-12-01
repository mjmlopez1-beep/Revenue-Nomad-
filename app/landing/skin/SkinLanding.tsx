"use client";

/**
 * Merlin's landing page in the "A familiar way in" brand (RN_SKIN, lib/skin.ts), ported from the
 * owner's story page (merlin-home story.html). Root draws it in place of Landing.tsx while the
 * switch says so; with the switch off nothing here loads.
 *
 * In order: the hero (evergreen ground, the garden with the gold path, the join form), Works with
 * (the tools Merlin connects to, those the server has on), the story in chapters (each with a small
 * sample card), the numbers from the exchange (the server's real counts, nothing else), plans
 * (from the billing rules: the trial, Free and Pro, Close only while it is shown, beta prices for a
 * visitor who came through the beta link), questions (faq.ts), and the join form again.
 *
 * Kept from Landing.tsx: the join form and sign-in dialog, the beta link's panel (beta.ts), the
 * inviter's note, the account note (?closed=1, ?restore=gone), and the counts filling in when the
 * view lands. One lime button in view at a time: the join form's when a form is on screen, the
 * header's when none is. The story (StoryStage) is the owner's 3D story as built, its samples marked Sample.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "@fontsource/young-serif/400.css";
import "@fontsource-variable/geist-mono/wght.css";
import "../landing.css";
import "./skin.css";
import type { View } from "../../ui/shared";
import { FUNCTIONS, REFERRAL_BONUS } from "@/lib/tableFields";
import { OPENS_RULE } from "@/lib/tableFields";
import { LANDING_ROWS, landingMoreRows, plansShown, rowsShown } from "@/lib/billing/compare";
import { TRIAL_LABEL, betaGets, betaHead, betaLine, proStory } from "@/lib/billing/rules";
import { planShow } from "@/lib/soon";
import { betaNow } from "../beta";
import JoinForm from "../JoinForm";
import SignIn from "../SignIn";
import { Questions } from "../Questions";
import WorksWith from "../WorksWith";
import { accountNoteOf, contactOf, mailto, signInFailText } from "../contact";
import type { LandingProps } from "../Landing";
import StoryStage from "./StoryStage";
import type { PublicBench } from "@/lib/tableTypes";

/** The server's default starter balance, until the view arrives. */
const STARTER_FALLBACK = 25;
const FAQ_FIRST = 6;
const fmt = (n: number) => n.toLocaleString("en-US");
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
/** Every function Merlin covers, as Landing.tsx counts them. */
const COVERED = FUNCTIONS.filter((f) => f !== "Other");

/** The wordmark: the mark, then "merlin" in Young Serif (the only place it is used). */
export function SkinLogo({ dark = true }: { dark?: boolean }) {
  return (
    <span className="mk-logo">
      <img src={dark ? "/brand/skin/mark-on-dark.svg" : "/brand/skin/mark.svg"} width={26} height={26} alt="" />
      <span className="mk-word">merlin</span>
    </span>
  );
}

/** First name of the member whose invite link brought this visitor (as Landing.tsx). */
function useInviter(): string | null {
  const [inviter, setInviter] = useState<string | null>(null);
  useEffect(() => {
    let ref: string | null = null;
    try {
      ref = localStorage.getItem("tp_ref");
    } catch {
      ref = null;
    }
    if (!ref) return;
    const ctl = new AbortController();
    fetch(`/api/table?ref=${encodeURIComponent(ref)}`, { cache: "no-store", signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { inviter?: unknown } | null) => {
        const name = typeof j?.inviter === "string" ? j.inviter.trim() : "";
        if (name) setInviter(name);
      })
      .catch(() => {});
    return () => ctl.abort();
  }, []);
  return inviter;
}

/** Which of these elements are on screen now. Before the observer reports, all of them count as in view. */
function useInView(...refs: React.RefObject<HTMLElement | null>[]): boolean[] {
  const [seen, setSeen] = useState<boolean[]>(() => refs.map(() => true));
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const els = refs.map((r) => r.current);
    const now = els.map(() => false);
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const at = els.indexOf(e.target as HTMLElement);
        if (at >= 0) now[at] = e.isIntersecting;
      }
      setSeen([...now]);
    });
    for (const el of els) if (el) io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return seen;
}

function Count({ n }: { n: number | undefined }) {
  return typeof n === "number" ? <>{fmt(n)}</> : <span className="mk-skel" aria-label="Loading" />;
}

/** "What it pays": a function's word in the bench ("sales" for Sales, "RevOps" kept). */
const fnWord = (fn: string) => (/[A-Z].*[A-Z]/.test(fn) ? fn : fn.toLowerCase());
const monthName = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** The live benchmark, as story.html draws it, from the server's aggregates (View.live.bench). */
export function BenchFigure({ b }: { b: PublicBench }) {
  const top = Math.max(20000, Math.ceil((b.p75 * 1.4) / 5000) * 5000);
  const at = (x: number) => `${Math.min(100, Math.max(0, (x / top) * 100))}%`;
  const ticks = [0, 1, 2, 3, 4].map((i) => Math.round((top * i) / 4));
  const who = `fractional ${fnWord(b.function)} leaders`;
  // No spread once rounded: one price, so no band and no "$X to $X".
  const flat = b.p75 <= b.p25;
  return (
    <figure className="mk-bench" aria-labelledby="bench-cap" data-bench>
      <div className="mk-bench-top">
        <span className="mk-label mk-gold">Live benchmark</span>
        <span className="mk-label">From the exchange, {monthName(b.at)}</span>
      </div>
      <dl className="mk-bench-meta">
        <div>
          <dt className="mk-label">Function</dt>
          <dd>Fractional {fnWord(b.function)} leader</dd>
        </div>
        <div>
          <dt className="mk-label">Client size</dt>
          <dd>All client sizes</dd>
        </div>
        <div>
          <dt className="mk-label">Pricing</dt>
          <dd>{b.pricing}</dd>
        </div>
        <div>
          <dt className="mk-label">Cohort</dt>
          <dd className="num">{fmt(b.n)} operators</dd>
        </div>
      </dl>
      <div className="mk-bench-scale" aria-hidden>
        <div className="mk-bench-track">
          {flat ? null : <i className="mk-bench-band" style={{ left: at(b.p25), width: `calc(${at(b.p75)} - ${at(b.p25)})` }} />}
          <i className="mk-bench-med" style={{ left: at(b.median) }} />
        </div>
        <div className="mk-bench-ticks num">
          {ticks.map((t) => (
            <span key={t}>{usd(t)}</span>
          ))}
        </div>
        {flat ? null : (
          <span className="mk-bench-lab lo num" style={{ left: at(b.p25) }}>
            {usd(b.p25)}
          </span>
        )}
        <span className="mk-bench-lab md num" style={{ left: at(b.median) }}>
          Median {usd(b.median)}
        </span>
        {flat ? null : (
          <span className="mk-bench-lab hi num" style={{ left: at(b.p75) }}>
            {usd(b.p75)}
          </span>
        )}
      </div>
      <figcaption id="bench-cap" className="mk-bench-cap num">
        {flat
          ? `Most ${who} charge ${usd(b.median)} a month, across ${fmt(b.n)} operators.`
          : `The middle half of ${who} charge ${usd(b.p25)} to ${usd(b.p75)} a month, with a median of ${usd(b.median)}, across ${fmt(b.n)} operators.`}
        {b.hourly ? ` Hourly, the median is ${usd(b.hourly.median)} across ${fmt(b.hourly.n)} operators.` : ""}
      </figcaption>
      <p className="mk-bench-foot num">
        Ranges by client size show once {b.min} operators have added a rate.
        {b.nextBand ? ` The ${b.nextBand.revenue.replace("–", " to ")} band has ${fmt(b.nextBand.n)} so far.` : ""}
      </p>
    </figure>
  );
}

type SignInState = { open: boolean; note: string | null; tone: "info" | "error" };

export default function SkinLanding({ view, onSignedIn, signInError = null, signInNote = null }: LandingProps) {
  const [signIn, setSignIn] = useState<SignInState>(() =>
    signInError
      ? { open: true, note: signInFailText(signInError, "clicked"), tone: "error" }
      : signInNote
        ? { open: true, note: signInNote, tone: "info" }
        : { open: false, note: null, tone: "info" },
  );
  const [accountNote] = useState(() => (typeof window === "undefined" ? null : accountNoteOf(window.location.search)));
  const heroForm = useRef<HTMLDivElement>(null);
  const finalForm = useRef<HTMLDivElement>(null);
  const s = view?.stats ?? null;
  const emailOn = !!view?.email;
  const { support, intro } = contactOf(view);
  const starter = s?.starter ?? STARTER_FALLBACK;
  const inviter = useInviter();
  const [heroIn, finalIn] = useInView(heroForm, finalForm);
  const formInView = heroIn || finalIn;
  // Came through the beta link (/beta): what beta members get, over the join form, and the beta price on the plans.
  // Read at once: this page is only ever drawn in the browser (Root loads it with ssr off).
  const [beta] = useState(() => typeof window !== "undefined" && (!!betaNow() || window.location.pathname.replace(/\/+$/, "") === "/beta"));
  const live = { workflows: !!view?.live?.workflows, google: !!view?.live?.google, granola: !!view?.live?.granola, send: !!view?.live?.send };
  const show = planShow();
  const plans = plansShown(show);
  const rows = rowsShown([...LANDING_ROWS, ...landingMoreRows(live.workflows)], show);
  // The browser tab's icon: the mark alone (brand guideline 27), only while this page is up.
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "icon";
    link.type = "image/svg+xml";
    link.href = "/brand/skin/mark.svg";
    link.dataset.skin = "1";
    document.head.appendChild(link);
    return () => link.remove();
  }, []);

  useEffect(() => {
    if (signInError) setSignIn({ open: true, note: signInFailText(signInError, "clicked"), tone: "error" });
  }, [signInError]);

  const toJoin = useCallback(() => {
    setSignIn({ open: false, note: null, tone: "info" });
    const mid = window.innerHeight / 2;
    const dist = (el: HTMLElement | null) => (el ? Math.abs(el.getBoundingClientRect().top + el.offsetHeight / 2 - mid) : Infinity);
    const target = dist(finalForm.current) < dist(heroForm.current) ? finalForm.current : heroForm.current;
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => target?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true }), 350);
  }, []);
  const openSignIn = useCallback((note: string | null = null) => setSignIn({ open: true, note, tone: "info" }), []);
  const closeSignIn = useCallback(() => setSignIn({ open: false, note: null, tone: "info" }), []);
  const supportHref = support ? mailto(support, "Merlin question") : null;

  const figures: [number | undefined, string][] = [
    [s?.companies, "companies on file"],
    [s?.engagements, "fractional seats on file"],
    [s?.openRoles, s?.openRoles === 1 ? "open role now" : "open roles now"],
    [COVERED.length, "functions covered"],
  ];

  return (
    <div className="lp mk" data-skin="merlin">
      <a className="mk-skip" href="#mk-main">
        Skip to content
      </a>
      <header className="mk-header">
        <div className="mk-wrap mk-header-row">
          <a className="mk-logo-link" href="#top" aria-label="Merlin home">
            <SkinLogo />
          </a>
          <nav className="mk-nav" aria-label="Sections">
            <a href="#story">How it works</a>
            <a href="#rates">Rates</a>
            <a href="#plans">Plans</a>
            <a href="#faq">Questions</a>
            <button type="button" className="mk-nav-signin" onClick={() => openSignIn()}>
              Sign in
            </button>
          </nav>
          <button type="button" className={`mk-btn mk-btn-sm ${formInView ? "mk-btn-ghost" : "mk-btn-primary"}`} onClick={toJoin}>
            Find your way in
          </button>
        </div>
      </header>

      <main id="mk-main">
        <section className="mk-hero mk-dark" id="top">
          <div className="mk-wrap">
            <p className="mk-label">The data exchange for fractional operators</p>
            <div className="mk-hero-grid">
              <div className="mk-hero-copy">
                {accountNote ? (
                  <p className="mk-note" role="status">
                    {accountNote}
                  </p>
                ) : null}
                <h1 className="mk-display">The fractional world. Connected.</h1>
                <p className="mk-lead">Know who is likely to hire, what they pay and who can open the door.</p>
                {inviter ? (
                  <div className="mk-panel">
                    <p>
                      {inviter} invited you. Add one fact to a company on Merlin and you both get <span className="num">{REFERRAL_BONUS}</span> credits.
                    </p>
                    <p className="mk-small">The bonus doesn&apos;t apply when you join from the same internet connection as {inviter}.</p>
                  </div>
                ) : null}
                {beta ? (
                  <div className="mk-panel" data-beta>
                    <p>
                      <strong>You&apos;re joining the Merlin beta.</strong> {betaHead()}
                    </p>
                    {betaGets().map((x) => (
                      <p key={x} className="mk-small num">
                        {x}
                      </p>
                    ))}
                  </div>
                ) : null}
                <div className="mk-join" ref={heroForm}>
                  <JoinForm emailOn={emailOn} starter={starter} onSignedIn={onSignedIn} onMember={openSignIn} place="hero" />
                </div>
                <p className="mk-small num">
                  Free plan, {starter} credits to start. {TRIAL_LABEL}, no card.
                </p>
                <p className="mk-small">
                  Already a member?{" "}
                  <button type="button" className="mk-linkbtn" onClick={() => openSignIn()}>
                    Sign in
                  </button>
                </p>
                <p className="mk-label mk-quiet">A familiar way in · Run by Revenue Nomad</p>
              </div>
              <div className="mk-hero-art">
                <img
                  src="/brand/skin/garden.webp"
                  width={1386}
                  height={1024}
                  alt="A terraced garden. A golden path winds from a point marked You, past a mutual contact, up to an archway marked Introduction."
                  fetchPriority="high"
                />
              </div>
            </div>
          </div>
        </section>

        <div className="mk-works">
          <WorksWith live={{ google: live.google, granola: live.granola }} />
        </div>

        <StoryStage />

        <section className="mk-numbers mk-dark" id="rates" aria-labelledby="numbers-h" aria-busy={!s}>
          <div className="mk-wrap">
            <div className="mk-head">
              <div>
                <p className="mk-label">The data exchange</p>
                <h2 className="mk-h1" id="numbers-h">
                  Know what the seat pays before you price it.
                </h2>
              </div>
              <p className="mk-lead">
                Members add the seats they have held and what each one paid, and earn a credit for every fact. Members can open those facts, rates included, and
                Merlin rolls them into ranges by function.
              </p>
            </div>
            {view?.live?.bench ? (
              <BenchFigure b={view.live.bench} />
            ) : (
            <figure className="mk-bench">
                <div className="mk-bench-top">
                  <span className="mk-label mk-gold">From the exchange, live</span>
                  <span className="mk-label">Counted across every function</span>
                </div>
                <dl className="mk-figures">
                  {figures.map(([n, label]) => (
                    <div key={label}>
                      <dd className="mk-figure num">
                        <Count n={n} />
                      </dd>
                      <dt className="mk-label">{label}</dt>
                    </div>
                  ))}
                </dl>
                <figcaption className="mk-bench-cap">
                  It starts from fractional work members published on Revenue Nomad, member success stories and a weekly check for open roles. Members add the rest.
                </figcaption>
              </figure>
            )}
          </div>
        </section>

        <section className="mk-plans mk-light" id="plans" aria-labelledby="plans-h">
          <div className="mk-wrap">
            <div className="mk-head">
              <div>
                <p className="mk-label">Plans</p>
                <h2 className="mk-h1" id="plans-h">
                  Start free and upgrade when it pays for itself.
                </h2>
              </div>
              <div>
                <p className="mk-lead num">
                  Every new member gets the {TRIAL_LABEL} with no card. It ends into Free on its own.
                </p>
                <p className="mk-body">{proStory()}</p>
              </div>
            </div>
            <div className={`mk-plan-grid${plans.length === 2 ? " mk-plan-grid-2" : ""}`}>
              {plans.map((p, i) => (
                <article key={p.key} className={`mk-plan${p.key !== "free" && i === plans.length - 1 ? " mk-plan-best" : ""}`} data-plan={p.key}>
                  <h3>{p.name}</h3>
                  <p className="mk-price num">
                    <b>{usd(p.month)}</b>
                    {p.month ? (
                      <>
                        a month, or {usd(p.year)} a year
                      </>
                    ) : null}
                  </p>
                  {beta && p.key !== "free" ? <p className="mk-beta num" data-beta-line>{betaLine(p.key, "month")}. {betaLine(p.key, "year")}.</p> : null}
                  <p className="mk-sum num">{p.key === "free" ? `${starter} credits to start, and 1 for each fact you add.` : p.line}</p>
                  <ul>
                    {rows.map(([what, ...cells]) => (
                      <li key={what}>
                        <strong>{what}</strong>
                        {cells[i]}
                      </li>
                    ))}
                  </ul>
                  <button type="button" className={`mk-btn ${p.key === "free" ? "mk-btn-quiet" : "mk-btn-ondark"}`} onClick={toJoin}>
                    {p.key === "free" ? "Start free" : `Start the ${TRIAL_LABEL}`}
                  </button>
                </article>
              ))}
            </div>
            <p className="mk-body mk-opens">{OPENS_RULE}</p>
          </div>
        </section>

        <section className="mk-faq mk-bone" id="faq" aria-labelledby="faq-h">
          <div className="mk-wrap mk-faq-grid">
            <div>
              <p className="mk-label">Questions</p>
              <h2 className="mk-h1" id="faq-h">
                What members ask first.
              </h2>
            </div>
            <Questions starter={starter} support={support} intro={!!intro} first={FAQ_FIRST} live={live} />
          </div>
        </section>

        <section className="mk-final mk-dark" id="join" aria-labelledby="join-h">
          <div className="mk-wrap">
            <div className="mk-join-grid">
              <h2 className="mk-display" id="join-h">
                Find your way in.
              </h2>
              <div>
                <p className="mk-lead">The champagne problem every operator wants: choosing which client to let go.</p>
                <div className="mk-join" ref={finalForm}>
                  <JoinForm emailOn={emailOn} starter={starter} onSignedIn={onSignedIn} onMember={openSignIn} place="final" />
                </div>
                <p className="mk-small num">
                  Free plan, {starter} credits to start. {TRIAL_LABEL}, no card.
                </p>
              </div>
            </div>
            <footer className="mk-foot">
              <span className="mk-label">Merlin by Revenue Nomad</span>
              <nav aria-label="Footer">
                {support && supportHref ? <a href={supportHref}>{support}</a> : null}
                <a href="https://revenuenomad.com" target="_blank" rel="noopener noreferrer">
                  revenuenomad.com
                </a>
                <a href="/remove">Remove my name</a>
                <a href="/data">Where your data goes</a>
                <a href="/privacy">Privacy</a>
                <a href="/terms">Terms</a>
                <button type="button" className="mk-linkbtn" onClick={() => openSignIn()}>
                  Sign in
                </button>
              </nav>
            </footer>
          </div>
          <div className="mk-wordmark" aria-hidden>
            merlin
          </div>
        </section>
      </main>

      <SignIn
        open={signIn.open}
        note={signIn.note}
        noteTone={signIn.tone}
        support={support}
        onClose={closeSignIn}
        emailOn={emailOn}
        starter={starter}
        onSignedIn={onSignedIn}
        onJoin={toJoin}
      />
    </div>
  );
}
