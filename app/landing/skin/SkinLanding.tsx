"use client";

/**
 * Merlin's landing page in the "A familiar way in" brand (docs/brand.md), ported from the owner's
 * story page (merlin-home story.html). The server draws it for every visitor (ServerLanding.tsx).
 *
 * In order: the hero (evergreen ground, the garden with the gold path, the join form), Works with
 * (the tools Merlin connects to, those the server has on), the story in chapters (each with a small
 * sample card), the numbers from the exchange (the server's real counts, nothing else), plans
 * (from the billing rules: the trial, Free and Pro, Close only while it is shown; the same prices for
 * a visitor who came through the beta link), questions (faq.ts), and the join form again.
 *
 * Kept from the first landing page: the join form and sign-in dialog, the beta link's panel (beta.ts), the
 * inviter's note, the account note (?closed=1, ?restore=gone), and the counts filling in when the
 * view lands. The header's button is solid lime at every scroll (owner audit 2026-12-03), and every button that
 * starts joining says the same words (JOIN_CTA). The hero fills the first screen with Works with at its foot.
 * The story (StoryStage) is the owner's 3D story as built. Nothing sits under the join button (owner, 2026-12-02: less is more);
 * Sign in stays in the header at every width and in the footer.
 *
 * Founding mode (`founding`, /founding while the offer is on, app/founding/page.tsx; owner, 2026-12-19: "Just make it a clone
 * of the homepage today and if they scroll down to pricing it shows $59/mo to $29/mo for Founding members"): this same page,
 * with the Pro card's $59 struck through beside $29 a month, FOUNDING_HOME_LINE and a Founding member tag, the trial named as
 * 21 days, and the founding mark kept in this browser (founding.ts keepFounding) so every join on the page is a founding join.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "@fontsource/young-serif/400.css";
import "../landing.css";
import "./skin.css";
import type { View } from "../../ui/shared";
import { FUNCTIONS, REFERRAL_BONUS } from "@/lib/tableFields";
import { OPENS_RULE } from "@/lib/tableFields";
import { LANDING_ROWS, PLANS, landingMoreRows, planLadder, plansShown, rowsShown, ultraLineSoon, type ShownRow } from "@/lib/billing/compare";
import { TRIAL_LABEL, betaJoin, proStory } from "@/lib/billing/rules";
import { SOON_TAG, planShow } from "@/lib/soon";
import { PUBLIC_TITLE } from "../title";
import { betaNow } from "../beta";
import { keepFounding } from "../founding";
import { FOUNDING_HOME_LINE, FOUNDING_PRICE, FOUNDING_TAG, FOUNDING_TITLE, FOUNDING_TRIAL_DAYS, FOUNDING_WAS } from "@/lib/billing/founding";
import JoinForm from "../JoinForm";
import SignIn from "../SignIn";
import { useEarlyTap } from "../../ui/earlyTap";
import { EARLY_TAP } from "../../ui/earlyTapLine";
import { Questions } from "../Questions";
import WorksWith from "../WorksWith";
import { accountNoteOf, contactOf, mailto, signInFailText } from "../contact";
import type { LandingProps } from "./landingCtx";
import { initials as initialsOf } from "@/lib/initials";
import StoryStage from "./StoryStage";
import LandingPreview from "./LandingPreview";
import type { PublicBench } from "@/lib/tableTypes";

/** The server's default starter balance, until the view arrives. */
const STARTER_FALLBACK = 25;
/**
 * Every button that starts joining says this, the header's, the join forms' and the plan cards' (owner audit 2026-12-03:
 * one label, the brand's own words). Every new account starts on the same no-card trial (lib/billing/rules.ts startTrial).
 */
export const JOIN_CTA = "Find your way in";
/** Said after the plans' rule (OPENS_RULE): the trial's daily companies are a cap that Pro doesn't have. */
export const PRO_NO_CAP = "Pro has no daily cap.";

/**
 * The plans' rows on the landing page (owner audit 2026-12-03): only the rows where the plans shown differ, and the
 * rows that are "Coming soon" on every plan named once on a line under the cards instead.
 */
export function landingPlanRows(all: ShownRow[]): { rows: ShownRow[]; soon: string[] } {
  const soonRow = (r: ShownRow) => r.slice(1).every((c) => c === SOON_TAG);
  return { rows: all.filter((r) => !soonRow(r) && new Set(r.slice(1)).size > 1), soon: all.filter(soonRow).map((r) => r[0]) };
}
/** The line under the cards that names what is coming: "Coming soon. Proposals and Evidence Bank." */
export const soonLine = (names: string[]) =>
  names.length ? `${SOON_TAG}. ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]}.` : null;
const FAQ_FIRST = 6;
const fmt = (n: number) => n.toLocaleString("en-US");
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
/** Every function Merlin covers. */
const COVERED = FUNCTIONS.filter((f) => f !== "Other");

/**
 * The hero garden's stops, bottom to top, in the picture's own units (1386 by 1024). The rings are part
 * of the picture (scripts/make-garden-hero.mts, which keeps the new ones in step with these); the
 * words and their thin lime leader lines are drawn over it here, so they stay crisp and readable at
 * phone width. `at` is where the label's underline ends (for You, where its line starts) and the
 * leader runs from there to the ring.
 */
const GARDEN_W = 1386;
const GARDEN_H = 1024;
const GARDEN_RING = 17;
type GardenStop = { lines: string[]; ring: [number, number]; at: [number, number]; via?: [number, number][]; you?: boolean };
const GARDEN_STOPS: GardenStop[] = [
  { lines: ["You"], ring: [518, 980], at: [430, 938], via: [[480, 938]], you: true },
  { lines: ["Fractional need", "signal"], ring: [553, 604], at: [553, 480] },
  { lines: ["Mutual", "contact"], ring: [655, 565], at: [655, 345] },
  { lines: ["Introduction"], ring: [1080, 326], at: [1080, 232] },
  { lines: ["Contract signed"], ring: [1145, 293], at: [1062, 72] },
];
const pctOf = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;
/** A stop's leader: from the end of its underline, through any bend, to the edge of its ring. */
function gardenLeader({ ring, at, via = [] }: GardenStop) {
  const pts = [at, ...via];
  const [px, py] = pts[pts.length - 1];
  const len = Math.hypot(px - ring[0], py - ring[1]);
  pts.push([ring[0] + ((px - ring[0]) / len) * GARDEN_RING, ring[1] + ((py - ring[1]) / len) * GARDEN_RING]);
  return pts.map(([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`).join(" ");
}

function GardenArt() {
  return (
    <div className="mk-hero-art">
      <img
        src="/brand/skin/garden.webp"
        width={GARDEN_W}
        height={GARDEN_H}
        alt="A terraced garden. A golden path climbs from a point marked You, past a fractional need signal and a mutual contact, up the stairs to an introduction, and on to an archway marked Contract signed."
        fetchPriority="high"
      />
      <svg className="mk-garden-leads" viewBox={`0 0 ${GARDEN_W} ${GARDEN_H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
        {GARDEN_STOPS.map((s) => (
          <polyline key={s.lines.join(" ")} points={gardenLeader(s)} />
        ))}
      </svg>
      {GARDEN_STOPS.map((s) => (
        <span
          key={s.lines.join(" ")}
          className={s.you ? "mk-garden-stop mk-garden-you" : "mk-garden-stop"}
          aria-hidden="true"
          style={s.you ? { right: pctOf(GARDEN_W - s.at[0], GARDEN_W), top: pctOf(s.at[1], GARDEN_H) } : { right: pctOf(GARDEN_W - s.at[0], GARDEN_W), bottom: pctOf(GARDEN_H - s.at[1], GARDEN_H) }}
        >
          {s.lines.map((l, i) => (
            <span key={l}>
              {i > 0 ? <br /> : null}
              {l}
            </span>
          ))}
        </span>
      ))}
    </div>
  );
}

/** The wordmark: the mark, then "merlin" in Young Serif (the only place it is used). */
export function SkinLogo({ dark = true }: { dark?: boolean }) {
  return (
    <span className="mk-logo">
      <img src={dark ? "/brand/skin/mark-on-dark.svg" : "/brand/skin/mark.svg"} width={26} height={26} alt="" />
      <span className="mk-word">merlin</span>
    </span>
  );
}

/** First name of the member whose invite link brought this visitor . */
function useInviter(): string | null {
  const [inviter, setInviter] = useState<string | null>(null);
  useEffect(() => {
    // The link's own ?ref= first: on the first visit this runs before Root has saved it (a child's effect runs before its parent's).
    let ref: string | null = new URLSearchParams(window.location.search).get("ref");
    if (!ref)
      try {
        ref = localStorage.getItem("tp_ref");
      } catch {
        ref = null;
      }
    // "Sent with Merlin" (?ref=sent, lib/sentWith.ts) is no invite: nobody to name.
    if (!ref || ref === "sent") return;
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

function Count({ n }: { n: number | undefined }) {
  return typeof n === "number" ? <>{fmt(n)}</> : <span className="mk-skel" aria-label="Loading" />;
}

/** "What it pays": a function's word in the bench ("sales" for Sales, "RevOps" kept). */
const fnWord = (fn: string) => (/[A-Z].*[A-Z]/.test(fn) ? fn : fn.toLowerCase());
const monthName = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** The one line under the benchmark and under the counts (owner, 2026-12-02: about three words, no paragraphs). */
export const BENCH_LINE = "Real rates, shared.";
export const COUNTS_LINE = "Free to join.";

/** The benchmark in words, shown under the scale (messaging audit M20): the middle half and the median, as the server computes them. Never an invented number. */
export const benchSay = (b: PublicBench) =>
  `${b.p25 < b.p75 ? `Middle half: ${usd(b.p25)} to ${usd(b.p75)}. ` : ""}Half charge ${usd(b.median)} a month or more.`;

/** The live benchmark, as story.html draws it, from the server's aggregates (View.live.bench). */
export function BenchFigure({ b }: { b: PublicBench }) {
  const top = Math.max(20000, Math.ceil((b.p75 * 1.4) / 5000) * 5000);
  const at = (x: number) => `${Math.min(100, Math.max(0, (x / top) * 100))}%`;
  const ticks = [0, 1, 2, 3, 4].map((i) => Math.round((top * i) / 4));
  // No spread once rounded: one price, so no band and no "$X to $X".
  const flat = b.p75 <= b.p25;
  return (
    <figure className="mk-bench" aria-labelledby="bench-cap" data-bench>
      <div className="mk-bench-top">
        <span className="mk-label mk-gold">Live benchmark</span>
        <span className="mk-label">Shared by members, {monthName(b.at)}</span>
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
          <dt className="mk-label">Based on</dt>
          <dd className="num">{fmt(b.n)} {b.n === 1 ? "fractional" : "fractionals"}</dd>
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
      <figcaption id="bench-cap" className="mk-bench-cap">
        <span className="mk-bench-say" data-bench-say>
          {benchSay(b)}
        </span>{" "}
        {BENCH_LINE}
      </figcaption>
    </figure>
  );
}

/**
 * Keep the address's #part in view while the page settles (see SkinLanding). Returns the clean-up.
 * Stops on the visitor's own scroll (wheel, touch, keys) or after KEEP_HASH_MS.
 */
const KEEP_HASH_MS = 5000;
export function keepHashInView(): (() => void) | undefined {
  const id = decodeURIComponent(window.location.hash.slice(1));
  if (!id || typeof ResizeObserver === "undefined") return;
  const el = document.getElementById(id);
  if (!el) return;
  let done = false;
  // Where the part sits once scrolled to (below the sticky header, as the page's scroll padding says).
  let want: number | null = null;
  const put = () => {
    if (done) return;
    if (want !== null && Math.abs(el.getBoundingClientRect().top - want) <= 2) return;
    el.scrollIntoView({ block: "start", behavior: "instant" });
    want = el.getBoundingClientRect().top;
  };
  const ro = new ResizeObserver(put);
  ro.observe(document.body);
  const stop = () => {
    if (done) return;
    done = true;
    ro.disconnect();
    for (const t of ["wheel", "touchstart", "keydown", "pointerdown"]) window.removeEventListener(t, stop);
    clearTimeout(timer);
  };
  for (const t of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(t, stop, { passive: true });
  const timer = setTimeout(stop, KEEP_HASH_MS);
  put();
  return stop;
}

type SignInState = { open: boolean; note: string | null; tone: "info" | "error" };

/** Came through the beta link: kept in this browser (beta.ts), or on /beta now. */
const betaHere = () => typeof window !== "undefined" && (!!betaNow() || window.location.pathname.replace(/\/+$/, "") === "/beta");

export default function SkinLanding({ view, onSignedIn, signInError = null, signInNote = null, beta: betaPage = false, founding = false, hydrate = false, invite = null }: LandingProps) {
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
  // Came through the beta link (/beta): a line over the join form saying they are joining the beta, with the normal trial.
  // Drawn on the server (hydrate): the address the server saw first, then this browser's own mark (beta.ts) once it is up.
  const [beta, setBeta] = useState(() => (hydrate ? betaPage : betaPage || betaHere()));
  useEffect(() => {
    if (hydrate && betaHere()) setBeta(true);
  }, [hydrate]);
  const live = { workflows: !!view?.live?.workflows, google: !!view?.live?.google, granola: !!view?.live?.granola, send: !!view?.live?.send };
  const show = planShow();
  const allRows = [...LANDING_ROWS, ...landingMoreRows(live.workflows)];
  const plans = plansShown(show);
  const rows = rowsShown(allRows, show);
  // While Close is hidden, the homepage still shows Close as a third card, "Coming soon", with no price or button.
  // Each card lists only what its plan has, never the trial's: Free's own, then "Everything in <the one before>, plus" (planLadder).
  const soonClose0 = show.closeHidden ? PLANS.find((p) => p.key === "close") ?? null : null;
  // Proposals and Contracts coming soon (owner, 2026-12-19): Ultra's Coming soon card shows them as Ultra's, each marked Coming
  // soon, and sells neither (no price, no button).
  const soonClose = soonClose0 && (show.soon.includes("contracts") || show.soon.includes("proposals")) ? { ...soonClose0, line: ultraLineSoon(show) } : soonClose0;
  const ladder = planLadder(plans, rows, !!soonClose);
  // One title for the public page, the site's own (app/layout.tsx): a member who signs out leaves the app's "Home · Merlin" behind.
  // Founding mode only (/founding while the offer is on): the offer's own title, the one its page's metadata gives.
  useEffect(() => {
    if (founding) {
      document.title = FOUNDING_TITLE;
      return;
    }
    document.title = PUBLIC_TITLE;
  }, [founding]);
  // Founding mode: the mark kept in this browser, so the join forms (JoinForm foundingNow) make a founding account.
  useEffect(() => {
    if (founding) keepFounding();
  }, [founding]);
  // The trial the page names: 21 days in founding mode (lib/billing/rules.ts startTrial gives a founding account that).
  const trialLabel = founding ? TRIAL_LABEL.replace(/^\d+-day/, `${FOUNDING_TRIAL_DAYS}-day`) : TRIAL_LABEL;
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

  // A link to a part of the page (/#plans, /#faq): the browser scrolls there as the HTML arrives, but the story's
  // height changes once its script runs (stacked on phones), so the part is brought back into view each time the page
  // grows or shrinks, until the visitor scrolls themselves or a few seconds pass.
  useEffect(() => keepHashInView(), []);

  useEffect(() => {
    if (signInError) setSignIn({ open: true, note: signInFailText(signInError, "clicked"), tone: "error" });
  }, [signInError]);

  // Someone's own invite: every button that joins says the email's words.
  const cta = invite?.cta ?? JOIN_CTA;
  const toJoin = useCallback(() => {
    setSignIn({ open: false, note: null, tone: "info" });
    const mid = window.innerHeight / 2;
    const dist = (el: HTMLElement | null) => (el ? Math.abs(el.getBoundingClientRect().top + el.offsetHeight / 2 - mid) : Infinity);
    const target = dist(finalForm.current) < dist(heroForm.current) ? finalForm.current : heroForm.current;
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => target?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true }), 350);
  }, []);
  const openSignIn = useCallback((note: string | null = null) => setSignIn({ open: true, note, tone: "info" }), []);
  // Sign in tapped before this page's code was up: it opens now.
  useEarlyTap();
  const closeSignIn = useCallback(() => setSignIn({ open: false, note: null, tone: "info" }), []);
  const supportHref = support ? mailto(support, "Merlin question") : null;

  // Never how big Merlin is (owner decision 2026-12-13, lib/countRules.ts scopedCount): no count of companies, seats or
  // open roles on file, here or in what the server sends signed out. Only numbers about how membership works.
  const figures: [number | undefined, string][] = [
    [COVERED.length, "functions covered"],
    [starter, "credits to start"],
    [1, "credit for each fact you add"],
  ];

  return (
    <div className="lp mk" data-skin="merlin">
      {hydrate ? <script dangerouslySetInnerHTML={{ __html: EARLY_TAP }} /> : null}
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
            <button type="button" className="mk-nav-signin" data-early onClick={() => openSignIn()}>
              Sign in
            </button>
          </nav>
          <button type="button" className={`mk-btn mk-btn-sm mk-btn-primary${invite ? " mk-from-top" : ""}`} data-early onClick={toJoin}>
            {cta}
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
                {invite ? (
                  <div className="mk-from" data-invite-face>
                    <span className="mk-from-av" aria-hidden="true">
                      {initialsOf(invite.name)}
                    </span>
                    <span>
                      <strong>{invite.name}</strong>
                      {invite.title ? <span>{invite.title}</span> : null}
                    </span>
                  </div>
                ) : null}
                {/* One hero for everyone, an invite's or a lead's link too (owner, Dec 22, 2026). */}
                <h1 className="mk-display">The fractional world. Connected.</h1>
                <p className="mk-lead">Know who is likely to hire, what they pay and who can open the door.</p>
                {inviter && !invite ? (
                  <div className="mk-panel">
                    <p>
                      {inviter} invited you. You both get <span className="num">{REFERRAL_BONUS}</span> credits when you finish set-up.
                    </p>
                    <p className="mk-small">The bonus doesn&apos;t apply when you join from the same internet connection as {inviter}.</p>
                  </div>
                ) : null}
                {beta ? (
                  <div className="mk-panel" data-beta>
                    <p>
                      <strong>You&apos;re joining the Merlin beta.</strong> <span className="num">{betaJoin()}</span>
                    </p>
                  </div>
                ) : null}
                <div className="mk-join" ref={heroForm}>
                  <JoinForm emailOn={emailOn} starter={starter} onSignedIn={onSignedIn} onMember={openSignIn} place="hero" cta={cta} agree={view?.live?.agree} stack={!!invite} />
                </div>
              </div>
              <GardenArt />
            </div>
          </div>
          {/* Works with sits at the foot of the hero, so the first screen ends on it (owner audit 2026-12-03). */}
          <WorksWith live={{ google: live.google, granola: live.granola }} />
        </section>

        <StoryStage />
        <LandingPreview onJoin={toJoin} cta={cta} />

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
                  <span className="mk-label mk-gold">On Merlin</span>
                  <span className="mk-label">How membership works</span>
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
                <figcaption className="mk-bench-cap">{COUNTS_LINE}</figcaption>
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
                  Every new member gets the {trialLabel} with no card, and it ends into Free on its own.
                </p>
                <p className="mk-body">{proStory()}</p>
              </div>
            </div>
            <div className={`mk-plan-grid${plans.length + (soonClose ? 1 : 0) === 2 ? " mk-plan-grid-2" : ""}`}>
              {plans.map((p, i) => {
                const best = p.key !== "free" && i === plans.length - 1;
                // Founding mode: Pro monthly's founding price beside the normal one, struck through (lib/billing/founding.ts).
                const fd = founding && p.key === "pro";
                return (
                <article key={p.key} className={`mk-plan${best ? " mk-plan-best" : ""}`} data-plan={p.key} {...(fd ? { "data-founding": "" } : {})}>
                  {best ? <p className="mk-plan-tag">Recommended</p> : null}
                  <h3>
                    {p.name}
                    {fd ? <span className="mk-plan-founding">{FOUNDING_TAG}</span> : null}
                  </h3>
                  {fd ? (
                    <p className="mk-price num" data-founding-price>
                      <s className="mk-was" aria-label={FOUNDING_WAS}>
                        {usd(p.month)}
                      </s>
                      <b>{usd(FOUNDING_PRICE)}</b>a month
                    </p>
                  ) : (
                    <p className="mk-price num">
                      <b>{usd(p.month)}</b>
                      {p.month ? (
                        <>
                          a month, or {usd(p.year)} a year
                        </>
                      ) : null}
                    </p>
                  )}
                  {fd ? (
                    <p className="mk-sum mk-founding-line num" data-founding-line>
                      {FOUNDING_HOME_LINE}
                    </p>
                  ) : null}
                  <p className="mk-sum num">{p.key === "free" ? `${starter} credits to start, and 1 for each fact you add.` : p.line}</p>
                  <PlanItems step={ladder[i]} />
                  {/* Dark text on the light cards, light text only on the dark (best) card. Every account starts on the same trial, so the paid cards say only that. */}
                  <button type="button" className={`mk-btn ${best ? "mk-btn-primary" : "mk-btn-quiet"}`} data-early onClick={toJoin} data-plan-cta={p.key}>
                    {cta}
                  </button>
                </article>
                );
              })}
              {soonClose ? (
                <article className="mk-plan mk-plan-soon" data-plan="close" data-soon>
                  <h3>{soonClose.name}</h3>
                  <p className="mk-price">
                    <b>Coming soon</b>
                  </p>
                  <p className="mk-sum num">{soonClose.line}</p>
                  <PlanItems step={ladder[ladder.length - 1]} soon />
                </article>
              ) : null}
            </div>
            <p className="mk-body mk-opens num">
              {OPENS_RULE} {PRO_NO_CAP}
            </p>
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
            <Questions starter={starter} support={support} intro={!!intro} first={FAQ_FIRST} live={{ ...live, founding }} />
          </div>
        </section>

        <section className="mk-final mk-dark" id="join" aria-labelledby="join-h">
          <div className="mk-wrap">
            <div className="mk-join-grid">
              <h2 className="mk-display" id="join-h">
                Find your way in.
              </h2>
              <div>
                <p className="mk-lead">Happily booked solid with your perfect clients.</p>
                <div className="mk-join" ref={finalForm}>
                  <JoinForm emailOn={emailOn} starter={starter} onSignedIn={onSignedIn} onMember={openSignIn} place="final" cta={cta} agree={view?.live?.agree} stack={!!invite} />
                </div>
              </div>
            </div>
            <footer className="mk-foot">
              <span className="mk-label">Merlin by Revenue Nomad</span>
              <nav aria-label="Footer">
                {support && supportHref ? <a href={supportHref}>{support}</a> : null}
                <a href="https://revenuenomad.com" target="_blank" rel="noopener noreferrer">
                  revenuenomad.com
                </a>
                <a href="/rates">Fractional rates</a>
                <a href="/remove">Remove my name</a>
                <a href="/data">Where your data goes</a>
                <a href="/privacy">Privacy</a>
                <a href="/terms">Terms</a>
                <button type="button" className="mk-linkbtn" data-early onClick={() => openSignIn()}>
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

/** One card's list: "Everything in <the plan before>, plus" first, then only what this plan adds. */
/** A plan's items. `soon`: Ultra's Coming soon card, where each item is marked Coming soon. */
function PlanItems({ step, soon = false }: { step: { plus: string | null; items: [string, string][] } | undefined; soon?: boolean }) {
  if (!step) return null;
  return (
    <>
      {step.plus && step.items.length ? <p className="mk-plus">Everything in {step.plus}, plus</p> : null}
      <ul>
        {step.items.map(([what, cell]) => (
          <li key={what}>
            <strong>
              {what}
              {soon ? <span className="mk-plan-soon-tag">{SOON_TAG}</span> : null}
            </strong>
            {cell}
          </li>
        ))}
      </ul>
    </>
  );
}
