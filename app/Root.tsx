"use client";

/**
 * Decides what to show:
 *   signed out            -> the landing page (landing/skin: marketing page, join, sign in)
 *   signed in, first run  -> Onboarding (who you are, ideal clients, who comes before you, the first view, your seats, your link)
 *   signed in             -> TradingPost (the app)
 * Handles ?k=CODE sign-in links and ?ref=CODE invite links. Every other query key (the app's
 * place: ?c=, ?p=, ?v= and so on) stays in the address bar for the app to read. A link with
 * ?c= opens that company for a member and the landing page for anyone else.
 *
 * Keeping the view fresh:
 *   - An action's answer carries what it changed (the records it touched, the member's numbers,
 *     the credit history rows it wrote), so the page applies it and does not download the whole
 *     table again. The answer also says the table's version: when other members changed the table
 *     since this page downloaded it, the page downloads it again, at most once a minute.
 *   - The server can answer 503 with Retry-After (busy or paused). The view on screen stays and
 *     we try again after that many seconds. An error body never becomes the view.
 *   - A tab that comes back into view after a minute or more reloads its view.
 *   - Background refreshes that pile up run once more at the end, not once each, and a company
 *     that did not change keeps its object, so its rows don't render again.
 */
// First: the pages' stylesheets never hold the screen back (StyleLoad.tsx).
import "./StyleLoad";
import { startTransition, useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { FULL_RETRY_MS, NOT_KNOWN, fullRetryMs } from "./ui/netGuard";
import { keptLast } from "./onboard/kept";
import { ALREADY_OPEN, SIGNED_IN_LINK_USED, ToastProvider, alreadyOpen, calmRefusal, fetchFirst, fetchView, patchView, post, useToast, type Act, type ActPatch, type ActResult, type FirstResult, type View, type ViewResult } from "./ui/shared";
import type { TradingPostProps } from "./post/TradingPost";
import type { OnboardingProps } from "./onboard/types";
import type { Me } from "@/lib/tableTypes";
import { onePath, sigDayOf, yourFeature } from "@/lib/radar/types";
import { Logo } from "./ui/Logo";
import { NavMark } from "./ui/BrandMark";
import { showPlans } from "@/lib/billing/rules";
import { setPodsSee } from "@/lib/policy/words";
import { keepBeta } from "./landing/beta";
import { sentFromUrl } from "@/lib/sentWith";
import { keepSent } from "./landing/sent";
import { Problem } from "./ui/Problem";
import { SAVING, LEAVE_WAIT_MS, clearTheWay, stayHere } from "./ui/instant";
import { claimTab, leaveSignedOut, sayLeaving, sending, sinceThen, takeLost } from "./ui/whoseTab";
import { keepsTyped } from "./ui/keepForm";
import { keepsTaps } from "./ui/onceId";
import { Loading } from "./post/states";
import { addressWait } from "./post/boneOf";
import type { RootLook, RootStart } from "@/lib/rootStart";
import { LandingCtx } from "./landing/skin/landingCtx";
import { consentPath, takeConnect } from "./oauth/consent/connectReturn";
import { hasPick, takePick } from "./pickLink";
import { useSessionScreen } from "./post/session/place";
import type { SessionScreen } from "@/lib/session";
import { forgetLooks, withLooks } from "./post/opened";
import { meLane, shownNow } from "./ui/instantMe";

/* ---------- loading: the shape of what is coming, not a line of gray text ---------- */

/** Set once a view arrives: "1" for a member, "0" for a visitor. It picks the loading shape on the next visit. */
/** What this browser may keep of theirs through a reload (lib/policy/keeps.ts). */
const mayKeep = (me: Me | null | undefined) => (keepsTyped(!!me?.keepsTyped), keepsTaps(!!me?.keepsTaps));

const HINT = "tp_member";
const readHint = () => {
  try {
    return window.localStorage.getItem(HINT) === "1";
  } catch {
    return false;
  }
};
/**
 * The last view this browser loaded had no member in it, or it never loaded one: draw the
 * landing page at once, with its counts filled in when the view arrives. Blocked storage counts
 * as a member. A member whose storage was cleared sees the landing page for a moment, once.
 */
const lastSawVisitor = () => {
  try {
    return window.localStorage.getItem(HINT) !== "1";
  } catch {
    return false;
  }
};
/**
 * The page's own answer said this browser holds a sign-in cookie (middleware.ts sets rn_in=1 on
 * the page while rn_table is there): a member as far as the server can tell, even on the first
 * visit in this browser, before any view has set the hint. The sign-in cookie itself stays out of
 * the page's reach; this one only says it is there.
 */
const signedInHere = () => {
  try {
    return /(?:^|;\s*)rn_in=1(?:;|$)/.test(document.cookie);
  } catch {
    return false;
  }
};
/**
 * The look this browser last drew the app in ("u3s" the design in the brand, "-" the look before it; "u3", written
 * before the brand was the only look, reads as "u3s"): the loading frame draws the same sidebar and logo, so nothing
 * snaps from one to the other.
 */
const LOOK = "tp_look";
const readLook = (): string | null => {
  try {
    return window.localStorage.getItem(LOOK);
  } catch {
    return null;
  }
};
const writeLook = (me: Me | null | undefined) => {
  if (!me) return;
  try {
    window.localStorage.setItem(LOOK, me.ui2 && me.ui3 ? "u3s" : "-");
  } catch {}
};
/** Draw and load the member's app first: the hint says so, or the server saw the sign-in cookie. */
const likelyMember = () => readHint() || signedInHere();
const writeHint = (member: boolean) => {
  try {
    window.localStorage.setItem(HINT, member ? "1" : "0");
  } catch {}
};

/*
 * The real chrome, drawn before the app's code is here, so nothing changes colour when it lands:
 * for a member the light top bar (56px, white, a hairline under it), the sidebar from 1024px with
 * the lockup at its top (the lockup moves into the top bar under 1024px, as the app's does), and
 * gray lines where the rows will be. For anyone else the landing page's pine bar with the white lockup.
 */
const SKELETON_CSS = `
.sk{min-height:100vh;background:var(--bg)}
.sk-body{display:flex;min-height:100vh}
.sk-rail{width:232px;flex:none;border-right:1px solid var(--line);background:var(--bg);display:flex;flex-direction:column}
.sk-rail-top{height:56px;display:flex;align-items:center;padding:0 10px 0 16px;flex:none}
.sk-rail-lines{padding:16px 20px;display:grid;align-content:start;gap:18px}
.sk-col{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--surface)}
.sk-top{height:56px;flex:none;display:flex;align-items:center;gap:16px;padding:0 20px;background:var(--surface);border-bottom:1px solid var(--line)}
.sk-top-logo{display:none}
.sk-search{display:block;flex:0 1 520px;height:36px;border-radius:8px;background:var(--surface-2)}
.sk-main{flex:1;min-width:0;padding:20px 24px}
.sk-line{display:block;height:12px;border-radius:6px;background:var(--line)}
.sk-frame{margin-top:20px;border:1px solid var(--line);border-radius:10px;background:var(--surface);overflow:hidden}
.sk-row{height:44px;display:flex;align-items:center;gap:24px;padding:0 16px;border-top:1px solid var(--line)}
.sk-row:first-child{border-top:0}
.sk-row .sk-line:first-child{width:22%}
.sk-row .sk-line{width:12%}
.sk-cards{display:none}
.sk-lpbar{height:64px;background:#0b1d18}
.sk-lpbar-in{max-width:1180px;height:100%;margin:0 auto;padding:0 32px;display:flex;align-items:center}
.sk-hero{max-width:720px;margin:72px auto 0;padding:0 24px;display:grid;gap:16px}
.sk-hero .sk-line{height:20px}
@keyframes sk-fade{50%{opacity:.55}}
.sk-line{animation:sk-fade 1.6s ease-in-out infinite}
@media (prefers-reduced-motion: reduce){.sk-line{animation:none}}
@media (max-width:1023px){.sk-rail{display:none}.sk-top-logo{display:flex}}
@media (max-width:767px),(pointer:coarse) and (max-height:599px){
  .sk-col{background:var(--bg)}
  .sk-top{padding:0 14px}
  .sk-search{display:none}
  .sk-main{padding:12px 16px}
  .sk-frame{display:none}
  .sk-cards{display:grid;gap:12px;margin-top:16px}
  .sk-card{height:160px;border:1px solid var(--line);border-radius:10px;background:var(--surface);padding:16px;display:grid;align-content:start;gap:12px}
  .sk-card .sk-line:first-child{width:55%;height:16px}
  .sk-card .sk-line{width:80%}
  .sk-hero{margin-top:40px}
}
@media (max-width:640px){.sk-lpbar{height:56px}.sk-lpbar-in{padding:0 16px}.sk-lpbar .logo-svg{height:40px!important;width:auto!important}}
.sk-u3{background:#fbf9f4}
.sk-u3 .sk-rail{width:252px;border-right:0;background:#0b1d18}
@media (min-width:1101px){.sk-u3 .sk-rail{width:280px}}
@media (min-width:1600px){.sk-u3 .sk-rail{width:320px}}
.sk-u3 .sk-rail-top{height:auto;padding:22px 24px 26px}
.sk-u3 .sk-rail-lines{padding:8px 26px;gap:22px}
.sk-u3 .sk-rail .sk-line{background:rgba(245,247,246,.13)}
.sk-u3 .sk-col{background:transparent}
.sk-u3 .sk-top{height:64px;padding:0 40px;background:transparent;border-bottom:0}
.sk-u3 .sk-search{flex:0 1 340px;margin-left:auto;border-radius:99px;background:rgba(11,29,24,.07)}
.sk-u3 .sk-main{padding:12px 40px}
.sk-u3 .sk-main-u3{padding-top:0}
.sk .st-retry{min-height:44px;padding:0 16px;border:1px solid #dde2df;border-radius:12px;background:#fff;color:#0b1d18;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer}
.sk-u3 .sk-line{background:rgba(11,29,24,.1)}
.sk-u3 .sk-frame{border-color:#dde2df;border-radius:16px;background:#ffffff}
.sk-u3 .sk-row{border-top-color:rgba(11,29,24,.08)}
@media (max-width:1100px){.sk-u3 .sk-rail{width:232px}.sk-u3 .sk-top,.sk-u3 .sk-main{padding-left:28px;padding-right:28px}}
@media (max-width:1023px){.sk-u3 .sk-top{height:58px;padding:0 16px;background:#0b1d18}.sk-u3 .sk-search{display:none}.sk-u3 .sk-main{padding:12px 16px}}
`;

/**
 * The page before the view arrives: the app's frame for a member, the landing's bar for anyone
 * else. `problem` (Merlin did not load, too many requests) takes the place of the rows, in the
 * same frame, so a retry that works changes nothing around it.
 */
const noSubscribe = () => () => {};
const readSearch = () => (typeof window === "undefined" ? "" : window.location.search);
function Skeleton({ member, problem, look = null, where = "" }: { member?: boolean; problem?: React.ReactNode; look?: RootLook; /** The address's query as the server read it, so its HTML is the same page's shape. */ where?: string }) {
  // The server's HTML can't read the hint, so it draws the landing's bar; the browser corrects it as it hydrates.
  const hinted = useSyncExternalStore(noSubscribe, likelyMember, () => false);
  const app = member ?? hinted;
  // The look: this browser's memory of the last one drawn, else what the server's switches say (lib/rootStart.ts rootLook).
  const seen = useSyncExternalStore(noSubscribe, readLook, () => null);
  const u3 = seen === "u3" || seen === "u3s" ? "u3s" : seen === "-" ? null : look;
  // The page the address names: its shape and its name (the server hands over the query it read: app/page.tsx).
  const at = addressWait(useSyncExternalStore(noSubscribe, readSearch, () => where));
  const bars = (n: number, cls: string) =>
    Array.from({ length: n }, (_, k) => (
      <div key={k} className={cls}>
        <span className="sk-line" />
        <span className="sk-line" />
        <span className="sk-line" />
      </div>
    ));
  if (!app)
    return (
      <div className="sk sk-lp" role={problem ? undefined : "status"} aria-busy={!problem}>
        <style>{SKELETON_CSS}</style>
        <div className="sk-lpbar">
          <div className="sk-lpbar-in">
            {/* The public page's own logo (landing/skin SkinLogo): the new mark and "merlin", never the old lockup. */}
            <NavMark height={30} />
          </div>
        </div>
        {problem ?? (
          <div className="sk-hero">
            <span className="sr-only">Opening Merlin</span>
            <span className="sk-line" style={{ width: "80%" }} aria-hidden />
            <span className="sk-line" style={{ width: "60%" }} aria-hidden />
            <span className="sk-line" style={{ width: "40%", height: 12 }} aria-hidden />
          </div>
        )}
      </div>
    );
  // The new design: its dark sidebar with the logo it draws (app/ui/BrandMark.tsx NavMark), never the old lockup on a light one.
  const mark = (h: number) => (u3 ? <NavMark height={h} /> : <Logo height={30} label={null} />);
  return (
    <div className={`sk${u3 ? " sk-u3" : ""}`} role={problem ? undefined : "status"} aria-busy={!problem}>
      <style>{SKELETON_CSS}</style>
      <div className="sk-body">
        <div className="sk-rail" aria-hidden>
          <div className="sk-rail-top">{mark(28)}</div>
          <div className="sk-rail-lines">
            {Array.from({ length: 9 }, (_, k) => (
              <span key={k} className="sk-line" style={{ width: `${50 + ((k * 37) % 40)}%` }} />
            ))}
          </div>
        </div>
        <div className="sk-col">
          <div className="sk-top">
            <span className="sk-top-logo">{u3 ? mark(24) : <Logo height={30} />}</span>
            <span className="sk-search" aria-hidden />
          </div>
          {problem ?? (u3 ? (
            // The new design waits with one look on every page (owner audit 2026-12-10, UX-5): the bones the page itself
            // waits with next (post/states.tsx Loading), in the shape of the page the address names (post/boneOf.ts),
            // so a full load is one look, then the page.
            <div className="sk-main sk-main-u3">
              <Loading big line="Opening Merlin" shape={at.shape} head={at.head} pills={at.pills} />
            </div>
          ) : (
            <div className="sk-main">
              <span className="sr-only">Opening Merlin</span>
              <span className="sk-line" style={{ width: 280, maxWidth: "70%", height: 16 }} aria-hidden />
              <div className="sk-frame" aria-hidden>
                {bars(12, "sk-row")}
              </div>
              <div className="sk-cards" aria-hidden>
                {bars(3, "sk-card")}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A 429 on the first load (fast navigation): said calmly, tried again by itself (BUSY_RETRY_S), with one Try now. */
export const BUSY_TITLE = "Merlin is busy for a moment.";
export const BUSY_LINE = "Merlin will try again in a few seconds.";
/** After a Try now that met the same limit (button audit #26): the tap is answered, never the same screen again. */
export const BUSY_AGAIN = "Merlin is busy and will try again in a few seconds.";
/** Seconds before the page tries again by itself after a 429 (the server's Retry-After when it sends one, at most 30). */
export const BUSY_RETRY_S = 5;

/** Why the first load failed, in the words a member reads: the title says what happened, the server's own sentence says what to do. */
function loadProblem(f: { text: string; status: number; again?: boolean }, retry: () => void) {
  if (f.status === 429)
    return (
      <Problem title={BUSY_TITLE} onRetry={retry} retryLabel="Try now" reload={false}>
        {f.again ? BUSY_AGAIN : BUSY_LINE}
      </Problem>
    );
  const title = f.status === 503 ? "Merlin can't open right now" : "Merlin did not load";
  const body = f.text.replace(/^Merlin did not load\.\s*/, "");
  return (
    <Problem title={title} onRetry={retry}>
      {body}
    </Problem>
  );
}

/** Set-up opened again from Home, in this tab, by member id. */
const RESUME_KEY = "tp_resume_setup";
const appLoading = () => <Skeleton member />;
const pageLoading = () => <Skeleton member={false} />;
// Each screen is its own chunk: signed-out visitors never download the app, members never download the landing page.
/**
 * The landing page: its own chunk. For a visitor the server draws it itself (app/page.tsx hands it in as `landing`,
 * ServerLanding.tsx): its words are in the page's first HTML, and the 3D story, the counts and the forms hydrate on
 * top. This one is for the pages the server leaves to the browser (a sign-in link that failed, an account note).
 */
const SkinLanding = dynamic(() => import("./landing/skin/SkinLanding"), { ssr: false, loading: pageLoading });
/**
 * `viewReady` false: onboarding opened from the join answer alone (its `me`), with no companies
 * yet. The full table is on its way in the background, and the view is replaced when it lands.
 */
const Onboarding = dynamic<OnboardingProps & { viewReady?: boolean }>(() => import("./onboard/Onboarding"), { ssr: false, loading: pageLoading });
/**
 * Onboarding's own component, once its code is here (JoinForm starts the download while the name
 * is typed): drawn as it is, so it shows the moment the join answer lands. Through the dynamic
 * wrapper it would wait behind its loading frame, which React holds for about 300 ms.
 */
let onboardingNow: React.ComponentType<OnboardingProps & { viewReady?: boolean }> | null = null;
/**
 * `start` is where the app opens when the member has just finished onboarding: "seats" when a
 * seat on file carries their name, so the first thing they see is what they can fill in.
 * The app reads it once, when it mounts.
 */
const TradingPost = dynamic<TradingPostProps>(() => import("./post/TradingPost"), { ssr: false, loading: appLoading });
/** The guided first session (RN_SESSION, app/post/session): the whole screen, in place of the app, while the address names one of its stops. */
const Session = dynamic<{ me: Me; act: Act; screen: SessionScreen; onDrawn: () => void }>(() => import("./post/session/Session"), { ssr: false, loading: appLoading });
/** The app's own component once its code is here, drawn as it is (as onboardingNow): the first screen shows the moment it can. */
let tradingPostNow: React.ComponentType<TradingPostProps> | null = null;
const loadTradingPost = () =>
  import("./post/TradingPost").then(
    (m) => (tradingPostNow = m.default),
    () => null,
  );

/*
 * Start the view and the likely next chunk as soon as this file runs, not after the first
 * render: they download side by side. A sign-in link (?k=) signs in first, so it waits.
 *
 * A member (as far as this browser knows, or the page's answer said it holds a sign-in cookie:
 * likelyMember) gets the first screen first: GET ?first=1 (fetchFirst), a few KB, Today's answer
 * on Today's address and the list's first rows elsewhere. The app draws from it, and the full view
 * (megabytes of JSON to read and work through on a phone) is asked for once that is on screen.
 * Anyone else gets the view at once (signed out it is the counts only).
 */
/**
 * The new design's page for this address, fetched beside the app instead of after it has drawn its frame (features
 * audit #19: at 2 s a request each hop of that waterfall cost seconds). Once a page load; a company page, and pages
 * the address does not name, wait for the app as before.
 */
let ui3PageAsked = false;
function prefetchUi3Page() {
  if (ui3PageAsked || typeof window === "undefined") return;
  ui3PageAsked = true;
  const q = new URLSearchParams(window.location.search);
  const p = q.get("p");
  const page = q.has("c") || q.has("pick") ? null : p === "table" ? () => import("./post/ui3/Targets") : p === "radar" ? () => import("./post/ui3/Crystal") : !p ? () => import("./post/ui3/Home") : null;
  if (page) void page().catch(() => null);
  // Companies' first 50 rows, asked for beside the app's code (rel19, lib/targetsPage.ts): its first screen draws
  // from them, never waiting for the whole table. The list it opens on: Opportunities, or Watching for ?v=following.
  // The page takes the answer (ui3/targetsPages.ts takeEarly) when it asks for that same list.
  if (p === "table" && !q.has("c")) {
    const tab = q.get("v") === "following" ? "watching" : "opps";
    const text = (q.get("q") ?? "").trim().toLowerCase().slice(0, 200);
    const u = new URLSearchParams({ targets: "1", tab, tile: "all", from: "0" });
    if (text) u.set("q", text);
    // The new page (RN_NEED) asks with its filters: which page this browser drew last says it, and a wrong guess is only asked again.
    let f = false;
    try {
      f = window.localStorage.getItem("co_new") === "1";
    } catch {
      /* blocked storage */
    }
    if (f) u.set("f", "{}");
    (globalThis as { __merlinTargetsEarly?: { key: string; p: Promise<unknown> } }).__merlinTargetsEarly = {
      key: JSON.stringify([tab, "all", text, null, ...(f ? [null, {}] : [])]),
      p: fetch(`/api/table?${u}`, { cache: "no-store", headers: { accept: "application/json" } }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    };
  }
}
let early: Promise<ViewResult> | null = null;
let earlyFirst: Promise<FirstResult | null> | null = null;
if (typeof window !== "undefined") {
  const q = new URLSearchParams(window.location.search);
  const member = likelyMember();
  if (!q.has("k")) {
    // A card's link (?pick=) first asks what it opens (refresh): the first screen is of the address after that.
    if (member && !q.has("pick")) earlyFirst = fetchFirst(window.location.search);
    // Hiring now waits for the whole table before it lists a role (its counts are never the first screen's few).
    // Opened at its address, the whole table downloads beside the first screen instead of after it has drawn; it is
    // still read and worked through only once the first screen is on screen (refresh takes `early` then).
    const hiringNow = member && q.get("v") === "hiring" && !q.has("c");
    if (!member || hiringNow) early = fetchView();
  }
  // The new design's page for this address starts downloading now, beside the app, not after the app has drawn its
  // frame (features audit #19: at 2 s a request, each hop of that waterfall cost seconds). Only where this browser last drew it.
  if (member && /^u3s?$/.test(readLook() ?? "")) prefetchUi3Page();
  // A browser that has never drawn the app (a member's first open here) learns the look from the first screen's
  // answer: the new design's frame and page start downloading the moment it lands, side by side, instead of one after
  // the other once the app has drawn.
  else if (member && earlyFirst && readLook() === null)
    void earlyFirst
      .then((f) => {
        if (!f?.view.me?.ui2 || !f.view.me.ui3) return;
        void import("./post/ui3/Frame").catch(() => null);
        prefetchUi3Page();
      })
      .catch(() => null);
  if (member) void loadTradingPost();
  else void import("./landing/skin/SkinLanding");
}

/** The address keys that say where the app opens (a company, a page, a list and its filters). */
const PLACE_KEYS = ["c", "p", "v", "t", "s", "f", "q", "af", "sig", "tab", "sec"] as const;

/** An admin removing everything a member added changes records all over the table: wait for the full view. */
const FULL_REFRESH = new Set(["adminRemoveMember"]);
/** What an unlock opened shows on this table: the sentence that says so, or null while it is locked or not there. */
function openedNow(v: View | null, a: { entity: string; id: string; field: string }): string | null {
  for (const c of v?.companies ?? []) {
    if (a.entity === "company" && c.id === a.id) return a.field === "identity" ? (c.hidden ? null : `You opened ${c.name}.`) : c.cells[a.field]?.s === "value" ? "You can see it now." : null;
    const r = a.entity === "contact" ? c.people.find((x) => x.id === a.id) : a.entity === "engagement" ? c.engagements.find((x) => x.id === a.id) : undefined;
    if (r) return r.cells[a.field]?.s === "value" ? (a.field === "email" ? "You can see their email now." : a.field === "phone" ? "You can see their phone number now." : "You can see it now.") : null;
  }
  return null;
}

/** Other members' changes show within this long of an action (or of coming back to the tab). */
const REFRESH_EVERY = 60_000;
/**
 * Up to this much more, picked at random each time: members who all arrived together (a blast)
 * would otherwise all download the table again in the same second, a minute later.
 */
const REFRESH_SPREAD = 30_000;

/** "<boot>:<commits>" (View.version), read. */
const parseVersion = (v: string | null | undefined) => {
  const m = typeof v === "string" ? v.match(/^(.+):(\d+)$/) : null;
  return m ? { boot: m[1], n: Number(m[2]) } : null;
};
/**
 * The table changed since the page's copy beyond this one action: more than one commit later, a
 * restart, or a version the page can't read. Changes by other members in the same commit as the
 * action wait for the next download.
 */
const othersChanged = (known: string | null, answer: string | null | undefined) => {
  const a = parseVersion(answer);
  const k = parseVersion(known);
  return !a || !k || a.boot !== k.boot || a.n > k.n + 1;
};

/** Run `f` once the page has painted what was just set (a frame, then a task), or after half a second at most (a hidden tab has no frames). */
function afterPaint(f: () => void) {
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    f();
  };
  requestAnimationFrame(() => setTimeout(go, 0));
  setTimeout(go, 500);
}

/** Sign in's note for a visitor who followed a message email's link while signed out. */
const MESSAGE_NOTE = "Sign in to read your message.";
/** A link to Settings / Notifications. Signed out, Sign in opens with this; the emailed sign-in link comes back to the same place. */
const EMAILS_NOTE = "Sign in to choose which emails Merlin sends you.";
/** A link to a day of the radar (?sig=, its email and Slack). Signed out, Sign in opens with this; the emailed sign-in link comes back to the same day. */
const RADAR_NOTE = `Sign in to see the companies from ${yourFeature}.`;
const MESSAGE_LINK_USED = "That link was already used, or it's more than 7 days old. Sign in to read your message.";
/**
 * Signed in by a link another browser asked for and is waiting on (lib/signin.ts approveWait): one question, and that
 * browser signs in only on Yes. Long enough on screen to read and decide.
 */
export const HANDOFF_ASK = "Did you ask for this link on another device just now? Sign that one in too.";
export const HANDOFF_YES = "Yes, sign it in";
export const HANDOFF_DONE = "Your other device is signing in now.";
const HANDOFF_MS = 30_000;
/** A link in the Crystal Ball or weekly email that was already used, or is more than 7 days old (?in=used, lib/emailIn.ts). */
const EMAIL_LINK_USED = "That link from your email was already used, or it's more than 7 days old. Sign in to open it.";

const NETWORK = "We couldn't reach Merlin. Check your connection and try again.";

/**
 * The new view, with every company that did not change keeping its old object (and the list
 * keeping its old array when nothing changed), so the rows built from them are reused.
 */
const sigs = new WeakMap<object, string>();
const sigOf = (o: object) => {
  let s = sigs.get(o);
  if (s === undefined) {
    s = JSON.stringify(o);
    sigs.set(o, s);
  }
  return s;
};
/**
 * What reuse compares (each company as JSON), worked out a slice at a time before the view is set: a table downloaded
 * again was otherwise a few megabytes turned to text in one go, with the page frozen meanwhile.
 */
async function sigsInSlices(prev: View | null, next: View): Promise<void> {
  if (!prev?.companies?.length || !next.companies) return;
  const { inSlices } = await import("@/lib/viewWire");
  await inSlices(prev.companies, (c) => void sigOf(c));
  await inSlices(next.companies, (c) => void sigOf(c));
}
function reuse(prev: View | null, next: View): View {
  if (!prev || !prev.companies || !next.companies) return next;
  const old = new Map(prev.companies.map((c) => [c.id, c]));
  let same = prev.companies.length === next.companies.length;
  const companies = next.companies.map((c, k) => {
    const o = old.get(c.id);
    if (o && sigOf(o) === sigOf(c)) {
      if (prev.companies[k] !== o) same = false;
      return o;
    }
    same = false;
    return c;
  });
  const me = prev.me && next.me && sigOf(prev.me) === sigOf(next.me) ? prev.me : next.me;
  return { ...next, me, companies: same ? prev.companies : companies };
}

function App({ start: drawn = null, beta = false, founding = false, landing = null, look = null, where = "" }: { start?: RootStart; beta?: boolean; founding?: boolean; landing?: React.ReactNode; look?: RootLook; where?: string }) {
  /** The page's copy of the server's view. What is drawn is `view`: it, with every switch and choice tapped but not saved yet on it (app/ui/instant.ts). */
  const [held, setView] = useState<View | null>(null);
  const [tapped, drawTap] = useReducer((n: number) => n + 1, 0);
  useEffect(() => meLane.subscribe(drawTap), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => held && meLane.over(held), [held, tapped]);
  /** Why the first load failed (nothing on screen yet). */
  const [failed, setFailed] = useState<{ text: string; status: number; again?: boolean } | null>(null);
  // The first load met a 429 before: a second one says "Still busy" (BUSY_AGAIN).
  const busyOnce = useRef(false);
  /**
   * The full view failed after the first screen drew: tried again after 2, 5 and 15 seconds, then
   * the pages that wait for it say so with Try again (never "Loading all companies…" for good).
   */
  const [fullFailed, setFullFailed] = useState(false);
  const fullTries = useRef(0);
  // A ?k= sign-in link that failed: the landing page opens Sign in with this message.
  const [signInError, setSignInError] = useState<string | null>(null);
  // A link to a conversation (?p=messages, from a message email). Signed out, Sign in opens with a note.
  // Signed in by that email's one-time link, the member goes straight to it, skipping onboarding for this visit.
  const [toMessage] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("p") === "messages");
  const [toRadar] = useState(() => typeof window !== "undefined" && !!sigDayOf(new URLSearchParams(window.location.search).get("sig")));
  // Just activated a fractional profile (app/claim/Claim.tsx): their record and first conversation, skipping onboarding for this visit.
  const [toWelcome] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("welcome") === "1" && new URLSearchParams(window.location.search).get("p") === "fractionals");
  // A link to Settings / Notifications (an email's unsubscribe page: "Open Notifications"). Signed out, Sign in opens with a note,
  // and the emailed sign-in link comes back to this address (landing/SignIn.tsx sends it as `to`).
  const [toEmails] = useState(() => {
    if (typeof window === "undefined") return false;
    const q = new URLSearchParams(window.location.search);
    return q.get("p") === "notifications" || (q.get("p") === "settings" && ["notif", "notifications", "alerts"].includes((q.get("sec") ?? "").toLowerCase()));
  });
  const linkNote = toMessage ? MESSAGE_NOTE : toRadar ? RADAR_NOTE : toEmails ? EMAILS_NOTE : null;
  const fromMessageLink = useRef(false);
  // A visitor (as far as this browser knows, or the server drew the landing page for them) gets the landing page before the view arrives.
  const [guest, setGuest] = useState(drawn === "landing");
  const toast = useToast();
  // Only the newest refresh may set the view, so a slow one never undoes a later patch.
  const gen = useRef(0);
  const loaded = useRef(false);
  const lastLoad = useRef(0);
  // The member went through onboarding on this page load (it decides where the app opens).
  const firstRun = useRef(false);
  // A busy or paused server: one retry waits, and the member hears about it once.
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toldBusy = useRef(false);
  const refreshRef = useRef<() => Promise<void>>(async () => {});
  /** The table version of the view on screen (View.version), moved on by each action's answer that only carried this page's own change. */
  const version = useRef<string | null>(null);
  /** Other members changed the table since the page's copy: download it again (see markStale). */
  const stale = useRef(false);
  const staleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markStaleRef = useRef<() => void>(() => {});
  /** The view on screen is the join answer's Me with no companies (see joined): the table is still on its way. */
  const [viewReady, setViewReady] = useState(true);
  const waitingView = useRef(false);
  /** The ETag of the whole table the page holds (GET /api/table answers 304 to it while the table is unchanged). */
  const etagRef = useRef<string | null>(null);
  const syncRef = useRef<() => void>(() => {});
  /** A view with companies reached this page (deriveInSlices ran for it). */
  const hadTable = useRef(false);
  /**
   * The view on screen is the first screen only (GET ?first=1: Today's companies, or the list's
   * first rows' companies), and the full view is on its way. TradingPost draws from it, and waits
   * for the full view for anything else.
   */
  const [partial, setPartial] = useState<Pick<FirstResult, "first" | "today"> | null>(null);
  /** The view and whether it is the first screen only, as last drawn: what a download in the background compares with. */
  const viewRef = useRef<View | null>(null);
  viewRef.current = held;
  const partialRef = useRef(false);
  partialRef.current = !!partial;
  /** The app's component as first drawn (tradingPostNow or the dynamic wrapper), kept so it never mounts twice. */
  const postRef = useRef<React.ComponentType<TradingPostProps> | null>(null);
  /** What to do once TradingPost has drawn the first screen (ask for the full view). */
  const drawnThen = useRef<(() => void) | null>(null);
  const onDrawn = useCallback(() => {
    const f = drawnThen.current;
    drawnThen.current = null;
    f?.();
  }, []);

  /** A link from the member's card on Revenue Nomad (?pick=, app/pickLink.ts) became an address the app knows. False: there is none, or nobody is signed in yet. */
  const pickNote = useRef<string | null>(null);
  const pickSettled = useCallback(async () => {
    const r = hasPick() ? await takePick() : null;
    if (r) pickNote.current = r.say;
    return !!r;
  }, []);
  // Its one sentence, once the app is on screen.
  const inApp = !!view?.me?.onboarded;
  useEffect(() => {
    if (!inApp || !pickNote.current) return;
    toast(pickNote.current, false, { ms: 12_000 });
    pickNote.current = null;
  }, [inApp, toast]);

  const refresh = useCallback(async () => {
    const g = ++gen.current;
    if (await pickSettled()) {
      earlyFirst = fetchFirst(window.location.search);
      void loadTradingPost();
    }
    const firstScreen = earlyFirst;
    earlyFirst = null;
    let signedOut: View | null = null;
    if (firstScreen) {
      // With the app's code, so it draws the moment the answer is set (not behind the dynamic wrapper's loading frame).
      const [f] = await Promise.all([firstScreen.catch(() => null), tradingPostNow ?? loadTradingPost()]);
      // Another member than the one this page is, or whose things are in this browser: it loads again, and nothing is drawn.
      if (f?.view.me && !claimTab(f.view.me.id)) return new Promise<void>(() => {});
      if (f?.view.me) mayKeep(f.view.me);
      if (f?.view.me && g === gen.current && !loaded.current) {
        loaded.current = true;
        writeHint(true);
        writeLook(f.view.me);
        setFailed(null);
        version.current = f.view.version ?? null;
        // The full view is owed at once, even when an action overtakes its download (see below).
        waitingView.current = true;
        setViewReady(false);
        // Onboarding opens on Me alone, as after joining: its first view waits for the full table.
        const onboarded = !!f.view.me.onboarded;
        setView(onboarded ? f.view : { ...f.view, companies: [] });
        setPartial(onboarded ? { first: f.first, today: f.today } : null);
        // The full view once the first screen is on screen (TradingPost's onDrawn), so reading it never holds up that paint.
        // Onboarding asks for it at once, as after joining.
        if (onboarded) {
          drawnThen.current = () => afterPaint(() => syncRef.current());
          // Should it never draw (a chunk that failed to load), the full view comes all the same.
          setTimeout(onDrawn, 3000);
        } else syncRef.current();
        return;
      }
      // Signed out after all (a sign-in cookie that is nobody's): that answer is the signed-out view itself, not asked for again.
      if (f && !f.view.me) signedOut = f.view;
    }
    let r: ViewResult;
    try {
      const pending = early;
      early = null;
      // Holding the whole table already: asked as "unless it is still this one" (rel19), so an unchanged table is a 304.
      const holding = loaded.current && !waitingView.current ? etagRef.current : null;
      r = signedOut ? { view: signedOut } : await (pending ?? fetchView(holding));
    } catch {
      r = { view: null, error: NETWORK, status: 0, retryAfter: null };
    }
    if (r.notModified) {
      // The table on the page is still the member's table: only its version moved (someone else's change elsewhere), or nothing did.
      toldBusy.current = false;
      lastLoad.current = Date.now();
      fullTries.current = 0;
      setFullFailed(false);
      if (g !== gen.current) return waitingView.current ? syncRef.current() : markStaleRef.current();
      if (r.version) version.current = r.version;
      stale.current = false;
      return;
    }
    if (!r.view) {
      // An error answer has no table in it. Keep what is on screen, and try again when the server says
      // (a 429 always: a few seconds, so fast navigation never ends on an error page).
      const wait = r.status === 429 ? Math.min(r.retryAfter ?? BUSY_RETRY_S, 30) : r.retryAfter;
      const owed = loaded.current && waitingView.current;
      const k = owed ? fullTries.current++ : 0;
      const ms = fullRetryMs(wait, owed ? k : null);
      if (ms && !retry.current) {
        retry.current = setTimeout(() => {
          retry.current = null;
          void refreshRef.current();
        }, ms);
      }
      // The first screen is up and the full view is owed: tried again after 2, 5 and 15 seconds, then it says so with Try again.
      if (owed) {
        if (k >= FULL_RETRY_MS.length) setFullFailed(true);
        return;
      }
      if (!loaded.current) {
        setFailed({ text: r.error, status: r.status, again: r.status === 429 && busyOnce.current });
        if (r.status === 429) busyOnce.current = true;
      }
      else if (r.status === 503 && !toldBusy.current) {
        toldBusy.current = true;
        toast(r.error, true);
      }
      return;
    }
    if (!claimTab(r.view.me?.id ?? null)) return new Promise<void>(() => {});
    mayKeep(r.view.me);
    toldBusy.current = false;
    loaded.current = true;
    lastLoad.current = Date.now();
    fullTries.current = 0;
    setFullFailed(false);
    writeHint(!!r.view.me);
    writeLook(r.view.me);
    setFailed(null);
    const v = r.view;
    // The first table on this page: what the app works out for each company is worked out a slice at a
    // time first (deriveInSlices), so a phone never freezes on a few thousand companies at once. A later
    // download keeps the records that did not change (reuse), and their work with them.
    const firstTable = !hadTable.current && v.companies.length > 0;
    if (firstTable) {
      // Loaded with the app (TradingPost and Onboarding use it), so a visitor on the landing page never downloads it.
      // With the member: what the lists ask of every company for them (fit, open role, rows) is worked out here too.
      await import("./post/model").then((m) => m.deriveInSlices(v.companies, undefined, v.me)).catch(() => {});
      hadTable.current = true;
    } else if (v.companies.length) {
      // A table downloaded again: what did not change keeps its record (reuse). Compared a slice at a time, and what
      // changed is worked out a slice at a time too, before the page draws it.
      await sigsInSlices(viewRef.current, v).catch(() => {});
      await import("./post/model")
        .then((m) => {
          const old = new Map((viewRef.current?.companies ?? []).map((c) => [c.id, c]));
          const fresh = v.companies.filter((c) => ((o) => !o || sigOf(o) !== sigOf(c))(old.get(c.id)));
          return m.deriveInSlices(fresh, undefined, v.me);
        })
        .catch(() => {});
    }
    // A refresh an action overtook is dropped (it may predate the action), so the table is still owed:
    // at once while onboarding waits for its first table, else within the minute.
    if (g !== gen.current) return waitingView.current ? syncRef.current() : markStaleRef.current();
    version.current = newest.current = v.version ?? null;
    stale.current = false;
    // The first screen is up from GET ?first=1 and this is the table it was waiting for.
    const behindFirst = waitingView.current && firstTable && partialRef.current;
    waitingView.current = false;
    etagRef.current = r.etag ?? null;
    const land = () => {
      setViewReady(true);
      setPartial(null);
      setView((prev) => reuse(prev, withLooks(v)));
    };
    // The whole table landing behind the first screen (nobody asked for it with a tap): drawn as a transition, so React
    // gives the page back between components and the first screen stays live while the rest is worked out.
    // Any other download is drawn at once, as before: what asked for it may read the new table in its next breath.
    if (behindFirst) startTransition(land);
    else land();
  }, [toast, onDrawn, pickSettled]);
  refreshRef.current = refresh;

  /**
   * A refresh in the background. While one is on its way, more requests fold into one more
   * run when it lands: five follows in a row download the table twice, not five times.
   */
  const syncing = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const sync = useCallback(() => {
    if (syncing.current) {
      again.current = true;
      return;
    }
    syncing.current = (async () => {
      do {
        again.current = false;
        await refresh();
      } while (again.current);
      syncing.current = null;
    })();
  }, [refresh]);
  syncRef.current = sync;

  /**
   * Signed in. Joining hands over the new member's Me (the join answer's): onboarding opens on it
   * at once, with the counts the landing page already had and no companies, and the table
   * downloads in the background (viewReady false until it lands). Otherwise, the table first.
   */
  const joined = useCallback(
    async (me?: Me) => {
      sinceThen();
      if (me && !claimTab(me.id)) return;
      if (me) mayKeep(me);
      if (!me || me.onboarded) return refresh();
      await pickSettled();
      if (!onboardingNow) onboardingNow = (await import("./onboard/Onboarding").catch(() => null))?.default ?? null;
      waitingView.current = true;
      setViewReady(false);
      setView((v) => ({ demo: v?.demo ?? false, me, companies: [], stats: v?.stats ?? { companies: 0, engagements: 0, people: 0, fractionalFriendly: 0, openRoles: 0, members: 0, facts: 0, starter: me.credits }, ledger: [], reported: [], email: v?.email ?? false, contact: v?.contact }));
      sync();
    },
    [refresh, sync, pickSettled],
  );

  /**
   * Other members changed the table since this page downloaded it: download it again a minute
   * or so after the last download (at once when that was longer ago). A hidden tab waits until it
   * is back in view (see the focus handler below), so a background tab costs nothing.
   */
  const markStale = useCallback(() => {
    stale.current = true;
    if (staleTimer.current) return;
    const due = lastLoad.current + REFRESH_EVERY + Math.random() * REFRESH_SPREAD;
    staleTimer.current = setTimeout(() => {
      staleTimer.current = null;
      if (stale.current && document.visibilityState === "visible") sync();
    }, Math.max(0, due - Date.now()));
  }, [sync]);
  markStaleRef.current = markStale;

  /** After an action's answer: it carried this page's own change only (the version moved by one), or the table is owed. */
  const settle = useCallback(
    (r: ActPatch) => {
      if (r.partial || othersChanged(version.current, r.version)) return markStale();
      const a = parseVersion(r.version);
      const k = parseVersion(version.current);
      if (a && k && a.n > k.n) version.current = r.version!;
    },
    [markStale],
  );

  /** First load. If it fails there is nothing on screen yet, so say why and offer another try. */
  const load = useCallback(async () => {
    setFailed(null);
    // Try now: the retry already on its way is this one.
    if (retry.current) {
      clearTimeout(retry.current);
      retry.current = null;
    }
    await refresh();
  }, [refresh]);

  useEffect(() => {
    (async () => {
      const url = new URL(window.location.href);
      const k = url.searchParams.get("k");
      const ref = url.searchParams.get("ref");
      // "Sent with Merlin" (lib/sentWith.ts): no invite code. The visit is counted once in this browser, and a join from
      // here is counted as one from that line (keepSent).
      const sentSrc = sentFromUrl(url.search);
      if (sentSrc) {
        url.searchParams.delete("src");
        keepSent(sentSrc);
      } else if (ref) {
        try {
          localStorage.setItem("tp_ref", ref);
        } catch {}
      }
      // The beta link (/beta, ?src=): kept in this browser until the visitor joins, so joining marks them a beta member.
      if (keepBeta(url)) {
        url.searchParams.delete("src");
        window.history.replaceState(null, "", "/" + url.search + url.hash);
      }
      if (!k && lastSawVisitor() && !signedInHere()) setGuest(true);
      // An email's link that no longer signs in (lib/emailIn.ts): signed out, Sign in opens and says why.
      const spent = url.searchParams.get("in") === "used";
      if (spent && !k) setSignInError(EMAIL_LINK_USED);
      let signedInNow = false;
      if (k) {
        const r = await post<{ handoff?: string }>({ signIn: k });
        const toThread = url.searchParams.get("p") === "messages";
        // A message email's link lasts 7 days, not the 15 minutes a sign-in email's link does.
        if (r.error) setSignInError(toThread && /expired or was already used/.test(r.error) ? MESSAGE_LINK_USED : r.error);
        else {
          signedInNow = true;
          sinceThen();
          if (toThread) fromMessageLink.current = true;
          // The link was asked for in a browser elsewhere that is waiting on it (app/landing/linkWait.ts): sign that one in
          // too, only on this tap (owner audit 2026-12-03). Left alone, it keeps waiting and the code still works there.
          const handoff = r.handoff;
          if (handoff)
            toast(HANDOFF_ASK, false, {
              ms: HANDOFF_MS,
              only: true,
              flow: true,
              action: { label: HANDOFF_YES, onClick: () => void post<{ message?: string }>({ approveWait: handoff }).then((a) => toast(a.error ?? a.message ?? HANDOFF_DONE, !!a.error)) },
            });
        }
      }
      if (k || ref || spent) {
        url.searchParams.delete("k");
        url.searchParams.delete("ref");
        url.searchParams.delete("in");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
      // Just signed in by the link (often the first visit in this browser): the first screen first, as for any member.
      if (signedInNow && !earlyFirst && !early && !hasPick()) {
        earlyFirst = fetchFirst(window.location.search);
        void loadTradingPost();
      }
      await load();
    })();
  }, [load, toast]);

  // The member's own file or set-aside people changed (app/post/network/usePaths.ts tableOwed): a warm path opens or
  // locks companies, so the table is read again at once and a company the file opened never still shows locked.
  useEffect(() => {
    const owed = () => {
      if (loaded.current) sync();
    };
    window.addEventListener("merlin:paths-changed", owed);
    // The Revenue Nomad link added seats and details (app/post/rnlink): the table is read again, in set-up too.
    window.addEventListener("merlin:table-owed", owed);
    // A company looked at on Pro is one they opened: marked on the table in hand (app/post/opened.ts), nothing downloaded.
    const looked = () => setView((v) => (v ? withLooks(v) : v));
    window.addEventListener("merlin:looked-at", looked);
    return () => {
      window.removeEventListener("merlin:paths-changed", owed);
      window.removeEventListener("merlin:table-owed", owed);
      window.removeEventListener("merlin:looked-at", looked);
    };
  }, [sync]);

  // A tab that comes back after a minute away reloads, so it never shows credits or locks another tab already changed.
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== "visible" || !loaded.current) return;
      if (Date.now() - lastLoad.current > REFRESH_EVERY) sync();
      else if (stale.current) markStale(); // owed while the tab was away: due a minute after the last download
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      if (retry.current) clearTimeout(retry.current);
      if (staleTimer.current) clearTimeout(staleTimer.current);
    };
  }, [sync, markStale]);

  /** The newest answer's version: an older one that comes in after it never puts the member's old numbers and switches back. */
  const newest = useRef<string | null>(null);
  /** Sends an action. What came back goes on the page by `land`, so a tap shown already comes off in the same draw. */
  const send = useCallback(
    async (a: Parameters<Act>[0], opts: Parameters<Act>[1], leaving = false): Promise<ActResult & { land?: () => void }> => {
      gen.current++; // a refresh still in flight predates this action
      // The page's table is changed here by hand (a flip, a patch, a count kept): the next download is a whole one, never a 304.
      etagRef.current = null;
      const r = await post<{ message: string; id?: string; capped?: boolean; moves?: ActResult["moves"]; undo?: string; undoId?: string; seatCode?: ActResult["seatCode"] } & ActPatch>({ action: a }, leaving);
      gen.current++; // and one that began while it was on its way may predate it too
      if (r.error) {
        // Merlin restarted as it opened this, and can't say whether it did (netGuard.ts): the table can. Open now is what they paid for.
        if (a.type === "unlock" && r.error === NOT_KNOWN) {
          await refresh();
          for (let k = 0; k < 20; k++) {
            const open = openedNow(viewRef.current, a);
            if (open) return { ok: true, message: open };
            await new Promise((ok) => setTimeout(ok, 100));
          }
        }
        // Already unlocked for this member, from another device or tab: no mistake. A calm word, and the table as it is now.
        if (alreadyOpen(r.error)) {
          if (!opts?.silentError) toast(ALREADY_OPEN);
          await refresh();
          return { ok: false, message: ALREADY_OPEN };
        }
        // The day's unlock limit: every unlock button says "Unlocks again tomorrow" at once, before the table comes back.
        const fewer = /^You can unlock (\d+) more today/.exec(r.error);
        const left = fewer ? Number(fewer[1]) : /^You've unlocked \d+ facts today|^You've reached today's unlock limit/.test(r.error) ? 0 : null;
        if (left !== null) setView((v) => (v?.me ? { ...v, me: { ...v.me, unlocksLeft: Math.min(left, v.me.unlocksLeft ?? left) } } : v));
        sync(); // replaces any background sync this action superseded
        return { ok: false, message: r.error };
      }
      const late = parseVersion(r.version);
      const last = parseVersion(newest.current);
      if (late && last && late.boot === last.boot && late.n < last.n) (delete r.me, delete r.scan);
      else if (late) newest.current = r.version!;
      let land: (() => void) | undefined;
      if (FULL_REFRESH.has(a.type)) await refresh();
      else {
        // An unlock taken back: the credit history's lines of its time go first, and the answer brings back any that stay (another unlock's).
        const undone = a.type === "undoUnlock" ? a.at : null;
        // The answer carries what changed: show it, and download the table again only when others changed it too (settle).
        land = () => (setView((v) => (v ? withLooks(patchView(undone ? { ...v, ledger: v.ledger.filter((l) => l.at !== undone) } : v, r)) : v)), settle(r));
      }
      return { ...(land ? { land } : {}), ok: true, message: r.message, id: r.id, capped: r.capped, ...(r.moves ? { moves: r.moves } : {}), ...(r.undo ? { undo: r.undo, undoId: r.undoId } : {}), ...(r.seatCode ? { seatCode: r.seatCode } : {}) };
    },
    [refresh, settle, sync, toast],
  );
  const act: Act = useCallback(
    async (a, opts) => {
      // A switch, a check mark or a choice of theirs: on the page now, saved behind it.
      const now = shownNow(a);
      const { land, ...r } = now ? await meLane.tap({ ...now, save: (leaving) => send(a, opts, leaving) }) : await send(a, opts);
      if (!now) land?.();
      if (r.overtaken) return r;
      if (!r.ok) {
        if (!opts?.silentError && r.message !== ALREADY_OPEN) toast(r.message, !calmRefusal(r.message));
      } else if (!opts?.quiet && r.message) toast(r.message);
      return r;
    },
    [send, toast],
  );
  // Another tab of this browser saved a choice: this one reads it, so the two never disagree.
  useEffect(() => meLane.elsewhere(() => loaded.current && sync()), [sync]);

  // This tab had to leave with a switch still on its way: said once somebody looks at it.
  const onView = !!view;
  const nowId = view?.me?.id ?? null;
  useEffect(() => {
    if (!onView) return;
    const say = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", say);
      const line = takeLost(nowId);
      if (line) toast(line, true, { ms: 20_000, only: true });
    };
    document.addEventListener("visibilitychange", say);
    say();
    return () => document.removeEventListener("visibilitychange", say);
  }, [onView, nowId, toast]);

  const signOut = useCallback(async () => {
    // Save first, then clear, then leave: what they tapped in any tab is saved before this browser forgets who they are.
    const way = await clearTheWay({ slow: () => toast(SAVING, false, { ms: LEAVE_WAIT_MS, only: true }), again: "Sign out again to leave without it.", gone: () => (void post({ signOut: true }, true), sayLeaving()) });
    if (!way.ok) return toast(way.line, true, { ms: 12_000, only: true });
    const r = await sending(() => post({ signOut: true }, true));
    // Not signed out (a dropped connection): say so, never a front page that looks signed out.
    if (r.error) return stayHere(), toast(r.error, true);
    forgetLooks();
    // The page loads again at the front page: what it held in memory is the member's, and so is its address.
    writeHint(false);
    leaveSignedOut();
    // The page is going. The menu that asked must not close now: on a phone closing it steps back in the history, which calls off the way out.
    return new Promise<void>(() => {});
  }, [toast]);

  /** Skipped onboarding ("Skip to the table"): the app opens on the table, even with seats on file. */
  const skipped = useRef(false);
  /**
   * Onboarding's last step. Its profile answer already put the member's answers on screen (their
   * first view with them, which the table opens on), so the app opens at once. Anything else
   * onboarding sent on its own comes with one download in the background (skipped when one just landed).
   */
  const onboarded = useCallback((to?: string) => {
    setObHold(false);
    setResumeSetup(false);
    // The link that brought them (a company, a page) opens now that set-up is done, unless set-up chose a place itself.
    const deep = deepLink.current;
    deepLink.current = null;
    if (deep) {
      try {
        const u = new URL(window.location.href);
        if (!PLACE_KEYS.some((k) => u.searchParams.has(k))) {
          window.history.replaceState(window.history.state, "", u.pathname + deep + u.hash);
          skipped.current = true;
        }
      } catch {}
    }
    // The quiet link on set-up's last screen (Me.arrive.more). A load of its own: each page reads its address once, as the app opens.
    if (to) return window.location.assign(to);
    if (Date.now() - lastLoad.current > 1500) sync();
  }, [sync]);
  /**
   * Onboarding's last step sends the profile as it shows (the trial starts, so Crystal Ball names its
   * companies there): the member reads as onboarded from then on, and onboarding stays on screen until
   * its own button (onDone). A reload from there opens the app.
   */
  // Back from Slack's page to set-up's step 4 (?setupSlack=), or Home's step 4 (?setup=slack): set-up holds from the first draw.
  const [obHold, setObHold] = useState(() => typeof window !== "undefined" && /[?&](setupSlack=|setup=slack(&|$))/.test(window.location.search));
  /**
   * A reload on set-up's "Your first company" (setupModel.ts PROFILE_SCREEN, 6, kept in this tab's
   * history): the profile is in, so the member reads as onboarded, but set-up isn't finished. It
   * stays on screen until its own Finish (acceptance F37: the app used to open without it).
   */
  const obResumed = useRef(false);
  useEffect(() => {
    if (obResumed.current || !view?.me) return;
    obResumed.current = true;
    if (view.me.onboarded && (view.me.ui2 ?? view.ui2) && Number(window.history.state?.ob) === 6) setObHold(true);
    // The shorter set-up's last screen, closed with its tab: back to it from Home's own address, never over a link they followed.
    else if (!PLACE_KEYS.some((k) => new URLSearchParams(window.location.search).has(k)) && keptLast(view.me)) setObHold(true);
  }, [view]);
  const holdOnboarding = useCallback(() => setObHold(true), []);
  /**
   * Home's Finish set-up (?setup=1) for a member who said Not now (Me.setupLater): set-up opens again where they
   * left it. The address goes back to what it was.
   */
  // Kept for this tab, so a reload in the middle of set-up comes back to set-up, not to Home.
  const [resumeSetup, putResumeSetup] = useState(false);
  const setResumeSetup = useCallback((on: boolean, id?: string) => {
    putResumeSetup(on);
    try {
      if (on && id) sessionStorage.setItem(RESUME_KEY, id);
      else sessionStorage.removeItem(RESUME_KEY);
    } catch {}
  }, []);
  const resumeRead = useRef(false);
  useEffect(() => {
    if (resumeRead.current || !view?.me) return;
    resumeRead.current = true;
    try {
      const u = new URL(window.location.href);
      // Step 4 (Connect Slack): back from Slack's page (?setupSlack=), or Home's step 4 (?setup=slack). Set-up opens on that
      // step (AutoSetup reads the address and puts it back), though the member is set up already.
      if (view.me.onboarded && (u.searchParams.has("setupSlack") || u.searchParams.get("setup") === "slack")) return setObHold(true);
      if (u.searchParams.get("setup") !== "1") {
        if (view.me.setupLater && sessionStorage.getItem(RESUME_KEY) === view.me.id && !PLACE_KEYS.some((k) => u.searchParams.has(k))) putResumeSetup(true);
        return;
      }
      u.searchParams.delete("setup");
      window.history.replaceState(window.history.state, "", u.pathname + (u.search ? u.search : "") + u.hash);
      if (view.me.setupLater) setResumeSetup(true, view.me.id);
    } catch {}
  }, [view]);
  const onSkip = useCallback(() => {
    skipped.current = true;
  }, []);

  // A sign-in link that no longer works, opened in a browser that is signed in already: the landing page's Sign in never
  // shows here, so a small notice says what happened (the member stays signed in).
  // Read once, on the first table after the link was tried (a sign-in through the landing page later never says it).
  const linkChecked = useRef(false);
  useEffect(() => {
    if (linkChecked.current || !view) return;
    linkChecked.current = true;
    if (!view.me || !signInError) return;
    toast(SIGNED_IN_LINK_USED);
    setSignInError(null);
  }, [view, signInError, toast]);

  const session = useSessionScreen();
  /** The guided session was on screen last, and the app is not drawn yet. */
  const leftSession = useRef(false);
  const onboarding = !!view?.me && (!view.me.onboarded || obHold || view.me.firstday === "step" || (resumeSetup && !!view.me.setupLater)) && !fromMessageLink.current && !toMessage && !toWelcome;
  useEffect(() => {
    if (onboarding) firstRun.current = true;
  }, [onboarding]);
  // Joined (or finished set-up) from an assistant's connect page: once signed in and set up, back to that page to pick Allow
  // (app/oauth/consent/connectReturn.ts). The consent page asks again; nothing is allowed here.
  useEffect(() => {
    if (!view?.me?.onboarded || onboarding) return;
    const r = takeConnect();
    if (r) window.location.assign(consentPath(r));
  }, [view, onboarding]);
  /**
   * A deep link (?c=, ?p= and the rest) that arrived while set-up was still to do: kept, so the app opens
   * there once set-up is done or put off (set-up's own steps rewrite the address as they go).
   */
  const deepLink = useRef<string | null>(null);
  const deepRead = useRef(false);
  if (onboarding && !deepRead.current && typeof window !== "undefined") {
    deepRead.current = true;
    const q = new URLSearchParams(window.location.search);
    const keep = new URLSearchParams();
    for (const k of PLACE_KEYS) {
      const v = q.get(k);
      if (v !== null) keep.set(k, v);
    }
    if (keep.toString()) deepLink.current = `?${keep}`;
  }

  // Free's Slack post (app/api/radar/one) sent someone signed out here first: signed in now, back to the company it was about.
  const oneAsked = !!view?.me && !onboarding && typeof window !== "undefined" ? /[?&]one=([\w-]{22})(?:&|$)/.exec(window.location.search)?.[1] ?? null : null;
  useEffect(() => {
    if (oneAsked) window.location.replace(onePath(oneAsked));
  }, [oneAsked]);

  // What the plan words follow (lib/soon.ts planShow): Close hidden and what is "Coming soon", from Me, or signed out from View.live.
  if (view) showPlans(view.me ? { closeHidden: !!view.me.closeHidden, soon: view.me.soon?.keys ?? [], freeSlack: !!view.me.freeSlack } : { closeHidden: !!view.live?.closeHidden, soon: view.live?.soon ?? [], freeSlack: !!view.live?.freeSlack });
  if (typeof window !== "undefined") setPodsSee(!!view?.me?.pods?.names);
  const Land = SkinLanding;
  // The server saw a sign-in cookie: the app's frame from the first paint, never the landing page's bar.
  const member = drawn === "member" ? true : undefined;
  // Drawn on the server: SkinLanding's first render matches that HTML (anything only this browser knows comes after it).
  const hydrate = drawn === "landing";
  // The landing page the server drew: the same node (from app/page.tsx) before and after the view lands, never mounted twice.
  if (hydrate && landing && guest && (!view || !view.me) && !failed)
    return <LandingCtx.Provider value={{ view: view ?? null, onSignedIn: joined, signInError: view ? signInError : null, signInNote: linkNote, beta, founding, hydrate }}>{landing}</LandingCtx.Provider>;
  if (!view)
    return failed ? (
      <Skeleton member={member} look={look} where={where} problem={loadProblem(failed, load)} />
    ) : guest ? (
      <Land view={null} onSignedIn={joined} signInNote={linkNote} beta={beta} founding={founding} hydrate={hydrate} />
    ) : (
      <Skeleton member={member} look={look} where={where} />
    );
  if (!view.me) return <Land view={view} onSignedIn={joined} signInError={signInError} signInNote={linkNote} beta={beta} founding={founding} hydrate={hydrate} />;
  if (onboarding) {
    const Ob = onboardingNow ?? Onboarding;
    return <Ob view={view} act={act} onDone={onboarded} onSkip={onSkip} viewReady={viewReady} onHold={holdOnboarding} signOut={signOut} wayOut={!!deepLink.current} />;
  }
  // Done with onboarding before its first table landed: the app's frame until it does. The first screen draws without it.
  if (!viewReady && !partial) return <Skeleton member />;
  if (session && view.me.session) {
    leftSession.current = true;
    return <Session me={view.me} act={act} screen={session} onDrawn={onDrawn} />;
  }
  // "Write" in the session, before the whole table landed: the company's page waits for it, as a link to a company does.
  if (leftSession.current && partial && !fullFailed && new URLSearchParams(window.location.search).has("c")) return <Skeleton member />;
  leftSession.current = false;
  // Straight from onboarding, a member with seats under their name starts on those seats.
  const start = firstRun.current && !skipped.current && view.me.firstday !== "home" && view.companies.some((c) => c.engagements.some((e) => e.yours)) ? "seats" : undefined;
  // Picked once: switching from the dynamic wrapper to the component itself later would mount the app again.
  postRef.current ??= tradingPostNow ?? TradingPost;
  const Post = postRef.current;
  // The full view didn't come after its retries: Try again starts them over.
  const retryFull = () => {
    fullTries.current = 0;
    setFullFailed(false);
    sync();
  };
  return <Post view={view} act={act} refresh={refresh} signOut={signOut} start={start} partial={partial} onDrawn={partial ? onDrawn : undefined} fullFailed={partial && fullFailed ? retryFull : null} />;
}

/** `founding`: /founding while the offer is on (app/founding/page.tsx): the same page, in founding mode. */
export default function Root({ start = null, beta = false, founding = false, landing = null, look = null, where = "" }: { start?: RootStart; beta?: boolean; founding?: boolean; landing?: React.ReactNode; look?: RootLook; where?: string }) {
  // A first visit in this browser: the server's switches say the new design is on (rootLook), so its page starts now too.
  useEffect(() => {
    if (look && likelyMember() && readLook() == null) prefetchUi3Page();
  }, [look]);
  return (
    <ToastProvider>
      <App start={start} beta={beta} founding={founding} landing={landing} look={look} where={where} />
    </ToastProvider>
  );
}
