"use client";

/**
 * The 3D story, as built for the owner's story page (merlin-home story.html): a pinned stage whose
 * canvas draws a terraced tower that scroll drives through seven chapters (anime.js v4 timeline), and
 * on phones (under 900px) the chapters stacked, each with its own drawing. The markup is the page's
 * own; the renderer is public/brand/skin/stage3d.js, as written there (only asset paths and the sample
 * company's name changed: Larkspur is made up), plus the rings that turn on their own. anime.js 4.5.0 (MIT) is vendored at
 * public/vendor/anime-4.5.0.min.js, the same bytes as the npm release bundle (not a dependency: the app
 * has no animation library; scripts/test-skin.mts pins its SHA-256).
 *
 * The scripts are loaded once the markup is in the page, and the stage runs once per mount. The
 * renderer adds its own scroll and resize listeners; those are taken off again when the page goes
 * (a visitor who signs in), with the class it sets on <html>. React never redraws this part
 * (memo, no props), so what the script moves stays where it put it.
 */
import { memo, useEffect } from "react";
import { planShow } from "@/lib/soon";
import "./story.css";

export const ANIME_SRC = "/vendor/anime-4.5.0.min.js";
export const STAGE_SRC = "/brand/skin/stage3d.js";
/**
 * The seven chapters' names, as the rail shows them. Chapter 06 is Contracts (owner audit 2026-12-03): the story
 * sells only what ships, and Contracts with e-signature is live while Proposals and Evidence Bank are "Coming soon".
 */
export const STORY_RAIL = ["The noise", "Find", "Your network", "The way in", "Workflows", "Contracts", "Signed"] as const;
/** The rail while Contracts is "Coming soon" (lib/soon.ts, owner 2026-12-15): the story sells only what ships, so 06 and 07 are the pipeline and the win. */
export const STORY_RAIL_SOON = ["The noise", "Find", "Your network", "The way in", "Workflows", "Pipeline", "Won"] as const;
/** The rail as shown now. */
export const storyRail = () => (planShow().soon.includes("contracts") ? STORY_RAIL_SOON : STORY_RAIL);

type Rec = { type: string; fn: EventListenerOrEventListenerObject; opts?: boolean | AddEventListenerOptions };

function load(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = false;
    s.dataset.story = "1";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`could not load ${src}`));
    document.body.appendChild(s);
  });
}

function StoryStage() {
  useEffect(() => {
    let gone = false;
    const added: Rec[] = [];
    let stageEl: HTMLScriptElement | null = null;
    (async () => {
      try {
        const w = window as unknown as { anime?: unknown };
        if (!w.anime) await load(ANIME_SRC);
        if (gone) return;
        // Note the listeners the stage adds on window while it runs (scroll, resize), so they can go with the page.
        const orig = window.addEventListener;
        window.addEventListener = function (this: Window, type: string, fn: EventListenerOrEventListenerObject, opts?: boolean | AddEventListenerOptions) {
          if (type === "scroll" || type === "resize") added.push({ type, fn, opts });
          return orig.call(this, type, fn, opts);
        } as typeof window.addEventListener;
        try {
          await load(`${STAGE_SRC}?v=2`);
        } finally {
          window.addEventListener = orig;
          stageEl = document.querySelector(`script[src^="${STAGE_SRC}"]`);
        }
      } catch {
        /* the chapters still read without the drawing */
      }
    })();
    return () => {
      gone = true;
      for (const r of added) window.removeEventListener(r.type, r.fn, r.opts);
      document.documentElement.classList.remove("story-stacked");
      delete (window as unknown as { __story?: unknown }).__story;
      stageEl?.remove();
    };
  }, []);

  // Contracts "Coming soon" (lib/soon.ts): chapters 06 and 07 tell the pipeline and the win, not the contract.
  const cts = planShow().soon.includes("contracts");
  return (
    <section className="story-wrap" id="story" aria-label="How Merlin gets you to your next client">
      <div className="story-pin">
        <nav className="story-skip" aria-label="Jump ahead">
          <a className="mk-btn mk-btn-sm mk-btn-quiet" href="#ch-4">
            See the way in
          </a>
          <a className="mk-btn mk-btn-sm mk-btn-primary" href="#plans">
            View plans
          </a>
        </nav>
        <canvas className="stage" aria-hidden="true" />
        <div className="chapters">
          <article className="chapter" id="ch-1">
            <p className="label">
              <span>01</span>&nbsp;&nbsp;The noise
            </p>
            <h2 className="h1">Your next Fractional client is looking for you.</h2>
            <p className="lead">More operators move into fractional work every year. Cut through noise and stand out.</p>
          </article>
          <article className="chapter" id="ch-2">
            <p className="label">
              <span>02</span>&nbsp;&nbsp;Find
            </p>
            <h2 className="h1">See who is about to hire.</h2>
            <p className="lead">Merlin maps the companies that hire fractional operators and flags the ones showing signs they will hire again.</p>
          </article>
          <article className="chapter" id="ch-3">
            <p className="label">
              <span>03</span>&nbsp;&nbsp;Your network
            </p>
            <h2 className="h1">Build your fractional network.</h2>
            <p className="lead">Connect with the operators who hold seats at the companies you want. Every operator you know is a way in to somewhere.</p>
          </article>
          <article className="chapter" id="ch-4">
            <p className="label">
              <span>04</span>&nbsp;&nbsp;The way in
            </p>
            <h2 className="h1">Ask the operator who can walk you in.</h2>
            <p className="lead">Tess holds the marketing seat at Larkspur. Merlin drafts the note from the facts on file, ready the moment you ask.</p>
          </article>
          <article className="chapter" id="ch-5">
            <p className="label">
              <span>05</span>&nbsp;&nbsp;Workflows
            </p>
            <h2 className="h1">Let it run like clockwork.</h2>
            <p className="lead">Set a workflow once and Merlin runs the steps each time something changes. You stay on client work while your pipeline keeps moving.</p>
          </article>
          {cts ? (
            <>
              <article className="chapter" id="ch-6">
                <p className="label">
                  <span>06</span>&nbsp;&nbsp;Pipeline
                </p>
                <h2 className="h1">Keep every deal moving.</h2>
                <p className="lead">Your pipeline moves as Merlin sees the reply, the meeting and the next step. Nothing slips.</p>
              </article>
              <article className="chapter" id="ch-7">
                <p className="label">
                  <span>07</span>&nbsp;&nbsp;Won
                </p>
                <h2 className="h1">Win the client and know when to follow up.</h2>
                <p className="lead">Merlin tells you when a deal goes quiet and drafts the follow-up in your voice.</p>
              </article>
            </>
          ) : (
            <>
              <article className="chapter" id="ch-6">
                <p className="label">
                  <span>06</span>&nbsp;&nbsp;Contracts
                </p>
                <h2 className="h1">Send your contract for signature.</h2>
                <p className="lead">Drop in your own agreement. Merlin finds where everyone signs, places the fields and drafts the note that goes with it.</p>
              </article>
              <article className="chapter" id="ch-7">
                <p className="label">
                  <span>07</span>&nbsp;&nbsp;Signed
                </p>
                <h2 className="h1">Get it signed and know when to follow up.</h2>
                <p className="lead">Merlin tells you when the client opens it and when to follow up. The signed copy is sealed and emailed to both sides.</p>
              </article>
            </>
          )}
        </div>
        <div className="card-note" aria-hidden="true">
          <span className="label">Drafted for you</span>
          <p>
            <span>Hi Tess. I saw you hold the fractional </span>
            <span>Marketing Lead seat at Larkspur. I’m a </span>
            <span>fractional VP Sales and I work with SaaS </span>
            <span>companies of 50 to 150 people that sell to </span>
            <span>restaurants. Open to connecting as referral </span>
            <span>partners and swapping notes?</span>
          </p>
        </div>
        <div className="tag-intro" aria-hidden="true">
          Introduced
        </div>
        <div className="card-wf" aria-hidden="true">
          <span className="label">Workflow</span>
          <ul>
            <li>
              <em>When</em> A company on your list shows a hiring signal
            </li>
            <li>
              <em>Then</em> Find the operator who can walk you in
            </li>
            <li>
              <em>Then</em> Draft the note and tell you it is ready
            </li>
          </ul>
        </div>
        <div className="card-doc" aria-hidden="true">
          <span className="label">{cts ? "Deal · Larkspur" : "Contract · Larkspur"}</span>
          <ul>
            {(cts ? ["Replied to your note", "Meeting booked", "Moved to Won"] : ["Your own agreement, dropped in", "Signature fields placed for you", "Sent to the person who signs"]).map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <div className="sigrow">
            <svg className="sig" viewBox="0 0 200 56" width="200" height="56">
              <path
                d="M6 44 c 14 -30, 26 -30, 22 -6 c -3 16, 14 -22, 26 -18 c 10 3, -6 22, 8 16 c 12 -5, 16 -22, 26 -20 c 9 2, -2 20, 10 18 c 14 -3, 30 -14, 62 -12"
                fill="none"
                stroke="#0B1D18"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
            <span className="signed">{cts ? "Client won" : "Signed by both"}</span>
          </div>
          <p className="insight">{cts ? "Merlin says when to follow up." : "Opened by the client. Merlin says when to follow up."}</p>
        </div>
        <div className="rail" aria-hidden="true">
          <div className="count">
            <b>01</b> / 07
          </div>
          <div className="rail-track">
            <i className="rail-fill" />
          </div>
          <ol>
            {storyRail().map((x, i) => (
              <li key={x} className={i === 0 ? "on" : undefined}>
                <span>{x}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

export default memo(StoryStage);
