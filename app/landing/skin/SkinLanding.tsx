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
 * header's when none is. Sample cards are marked as samples and carry no figures.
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
import { storyChapters, type Chapter } from "./story";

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

/* ---------- the chapters' pictures: drawn here, no figures in them ---------- */

/** A field of dots: the noise (none lit), the companies about to hire (gold), or your network (joined to you). */
function DotField({ kind }: { kind: "noise" | "find" | "network" }) {
  const cols = 11;
  const rows = 6;
  const lit = new Set(kind === "noise" ? [] : [14, 26, 37, 51]);
  const dots: { x: number; y: number; i: number }[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) dots.push({ x: 24 + c * 36 + (r % 2 ? 18 : 0), y: 24 + r * 36, i: r * cols + c });
  const you = dots[34];
  return (
    <svg className="mk-field" viewBox="0 0 420 228" role="img" aria-label={kind === "noise" ? "Many companies, none of them marked" : kind === "find" ? "A few companies marked in gold" : "Marked companies joined to you"}>
      {kind === "network"
        ? dots
            .filter((d) => lit.has(d.i))
            .map((d) => <path key={`l${d.i}`} d={`M${you.x} ${you.y} L${d.x} ${d.y}`} className="mk-field-line" />)
        : null}
      {dots.map((d) =>
        kind === "network" && d.i === you.i ? null : <circle key={d.i} cx={d.x} cy={d.y} r={lit.has(d.i) ? 7 : 4} className={lit.has(d.i) ? "mk-dot-gold" : "mk-dot"} />,
      )}
      {kind === "network" ? (
        <g>
          <circle cx={you.x} cy={you.y} r={10} className="mk-dot-you" />
          <text x={you.x} y={you.y + 30} textAnchor="middle" className="mk-field-label">
            You
          </text>
        </g>
      ) : null}
    </svg>
  );
}

function ChapterArt({ c }: { c: Chapter }) {
  if (c.art === "noise" || c.art === "find" || c.art === "network") return <DotField kind={c.art} />;
  if (c.art === "note")
    return (
      <div className="mk-card mk-card-note">
        <span className="mk-label">Sample · Drafted for you</span>
        <p>{c.sample}</p>
        <span className="mk-tag-gold">Introduced</span>
      </div>
    );
  if (c.art === "workflow")
    return (
      <div className="mk-card">
        <span className="mk-label">Workflow · Sample · Beta</span>
        <ul className="mk-steps">
          {(c.steps ?? []).map(([when, what]) => (
            <li key={what}>
              <em>{when}</em>
              {what}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className="mk-card">
      <span className="mk-label">{c.art === "proposal" ? "Proposal · Sample" : "Contract · Sample"}</span>
      <ul className="mk-checks">
        {(c.checks ?? []).map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      {c.art === "signed" ? (
        <div className="mk-sigrow">
          <svg className="mk-sig" viewBox="0 0 200 56" width="160" height="45" aria-hidden>
            <path d="M6 44 c 14 -30, 26 -30, 22 -6 c -3 16, 14 -22, 26 -18 c 10 3, -6 22, 8 16 c 12 -5, 16 -22, 26 -20 c 9 2, -2 20, 10 18 c 14 -3, 30 -14, 62 -12" />
          </svg>
          <span className="mk-signed">Signed by both</span>
        </div>
      ) : null}
    </div>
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
  const chapters = storyChapters({ workflows: live.workflows, soon: show.soon });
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
            <a href="#numbers">The exchange</a>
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

        <section className="mk-story mk-light" id="story" aria-labelledby="story-h">
          <div className="mk-wrap">
            <div className="mk-head">
              <div>
                <p className="mk-label">How Merlin gets you to your next client</p>
                <h2 className="mk-h1" id="story-h">
                  A familiar way in.
                </h2>
              </div>
              <p className="mk-lead">Each step below is a sample. Your own companies, people and notes come from the exchange once you join.</p>
            </div>
            <ol className="mk-chapters">
              {chapters.map((c, i) => (
                <li key={c.key} className="mk-chapter" id={`ch-${c.key}`}>
                  <div className="mk-chapter-copy">
                    <p className="mk-label">
                      <span className="mk-num">{String(i + 1).padStart(2, "0")}</span>
                      {"  "}
                      {c.label}
                    </p>
                    <h3 className="mk-h2">{c.title}</h3>
                    <p className="mk-body">{c.lead}</p>
                  </div>
                  <div className="mk-chapter-art">
                    <ChapterArt c={c} />
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mk-numbers mk-dark" id="numbers" aria-labelledby="numbers-h" aria-busy={!s}>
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
