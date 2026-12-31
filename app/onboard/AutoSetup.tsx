"use client";

/**
 * The start of first run in both looks (Onboarding.tsx), in the new design system (app/post/ui3).
 * The member's name is known from sign-in. They pick one of four ways to start (owner decision
 * 2026-12-03: no resume or file), and Merlin audits what it already holds (audit.ts) and proposes
 * everything on one review screen:
 *
 *   start    four ways: "Add your best fractional clients" (up to three companies, by name or
 *            website, each registered to its website), "Use your LinkedIn profile" and "Use your
 *            Revenue Nomad profile" (a link; Merlin reads the name in it and matches the seats and
 *            engagements already on file; once the Revenue Nomad link found the member, lib/rnlink, that
 *            tile opens the review sheet itself, with nothing to paste), and "Build your ideal client by hand" (the manual path:
 *            Setup.tsx or Classic.tsx, as before).
 *   quick    only when nothing is on file for them and their file named no role: three questions
 *            (the function, one to three past clients by name or website, the country).
 *   review   their function, their past and current clients (each one tap to take off, a missing
 *            one added by name or website), the ideal client learned from those clients (each value
 *            says where it came from), who is usually hired before them, and what they get: the
 *            companies that match and their first saved view. "Looks right" sends it (audit.ts
 *            confirmPlan, every action one the app already has) and opens Home.
 *
 * Nothing is saved until "Looks right": the proposal lives in the tab (sessionStorage, so a reload
 * comes back to the review). A profile link is read on the device for the name in it and never
 * opened, sent or kept.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { HowThis } from "@/app/post/HowThis";
import "@/app/post/ui3/fonts";
import "./auto.css";
import { CHATGPT, CLAUDE } from "@/lib/externalSteps";
import { SERVER_PROBLEM, fmtMonth, post, type Act, type View } from "../ui/shared";
import { FUNCTIONS, holderNameOk } from "@/lib/tableFields";
import type { CompanyRec } from "@/lib/tableTypes";
import { ICP_KEYS, ICP_WORDS } from "@/lib/idealClient";
import { deriveAll, icpEmpty, namedFn } from "@/app/post/model";
import { Ic } from "@/app/post/ui3/icons";
import { BrandLogo } from "@/app/ui/BrandLogo";
import { Art } from "@/app/post/ui3/illustrations";
import { findCompany } from "../ui/find";
import { BrandMark } from "../ui/BrandMark";
import { CompanyField, lockedWords, settleOnFile, type CompanyValue } from "../ui/CompanyField";
import { typedCompany } from "../ui/companyMatch";
import { DRAFT_PROMPT, type SetupDraft } from "@/lib/setupDraft";
import { CONNECT_PAGE, CONNECT_POLL_MS, NEW_CHAT, appName, type App } from "./connectApps";
import { SKIN_ATTR } from "@/lib/skin";
import { radioKeys, radioTab } from "../post/radioGroup";
import { ICP_SKIPPED } from "@/app/post/getStarted";
import { NAME_HIDDEN, TRIAL_RULE, REFERRAL_BONUS, trialWords } from "@/lib/tableFields";
import { FOUNDING_TRIAL_DAYS, TRIAL_DAYS } from "@/lib/billing/rules";
import { invitedParts } from "@/lib/notify/inviteWords";
import { BEFORE_FULL_SAY, BEFORE_MAX, andList, beforeOrder, tapBefore } from "./firstView";
import { localCountry, type OnboardingProps } from "./types";
import { SetupBar } from "@/app/post/ui3/PathBar";
import { PATH_OF } from "@/app/post/journey";
import { KEPT_KEY, keepPaid } from "./kept";
import { dropTyped, keepTyped, readTyped } from "../ui/keptText";
import { AskPaste, CheckFoot, ChooseBuild, IdealForm, idealFrom, type IdealValue } from "./AskApp";
import { keepAnswers, pastedOver, readAnswers } from "./ideal";
import { pastedProfile, type PasteField } from "@/lib/icpPaste";
import { icpFitCount } from "@/app/post/model";
import { SlackStep } from "./SlackStep";
import { FirstUnlock, Questions } from "./firstLazy";
import { Bars, ClientStep, DoStep, FirstThree, FnGrid, OtherWays, SideCos, WhoStep, sideCos } from "./Setup3";
import { AccountMenu } from "./setupParts";
import { NAME_ASK, YourName } from "./YourName";
import { ClaimedSeats } from "./ClaimedSeats";
import { FoundSeats } from "../post/FoundSeats";
import { DriveClients } from "./DriveSteps";
import { SignedBars, signedWithout } from "../post/gdrive/parts";
import { useDrive, type FoundClient, type SignedPay } from "../post/gdrive/store";
import { DRIVE_UI } from "@/lib/gdrive/words";
import { CoTile } from "../post/ui3/work/CoTile";
import { RN_FOUND_LINE, RnSheet, rnFound, useRnLink } from "@/app/post/rnlink/RnLink";
import {
  NAME_RULE, QUICK_CLIENTS, signsWords, startDraft, startFromDraft, auditPreview, previewLines, icpParts, icpOfChips, auditProposal, chipKey, cleanRoles, clientOn, coKey, confirmPlan, clientLine, looksLikeSite, pageRoles, shownTitle, claimedFn, prefWords, ANSWER_WHY, DRAFT_WHY,
  type AuditPicks, type ClientPick, type RoleRow,
  type AuditInput,
} from "./audit";

/**
 * One path, one counter (app/post/journey.ts, Step 1 of 11 to Step 4 of 11): "start" is step 1; "ai" (Build your ideal
 * client's choice, C1), "ask" (copy the prompt and paste the answer, C2), "connect" (Connect Claude or ChatGPT), "manual"
 * (Answer the questions myself, A1b) and "quick" (three questions) are step 2; "check" (C3) and "review" are step 3; "slack"
 * (Connect Slack, S1 and S2) is step 4.
 */
type Phase = "start" | "ai" | "ask" | "connect" | "manual" | "quick" | "check" | "review" | "slack" | "three" | "first";
/** "three" is the shorter set-up's last screen, Your first 3 companies (Me.setup3, Setup3.tsx). */
const STEP_OF: Record<Phase, number> = { start: 1, ai: 2, ask: 2, connect: 2, manual: 2, quick: 2, check: 3, review: 3, slack: 4, three: 3, first: 4 };
interface Kept {
  id: string;
  phase: Phase;
  roles: RoleRow[];
  link: string;
  fn: string | null;
  country: string | null;
  picks: AuditPicks;
  hide: boolean;
  drafted?: AuditInput["drafted"];
  /** "Three quick questions": the companies picked, and the words still in each box, so a reload keeps them. */
  quick?: (CompanyValue | null)[];
  quickText?: string[];
  /** Which of the three is on screen (Questions.tsx). */
  asked?: number;
  /** Answer the questions myself, or the pasted answer: every field, and which ones the answer gave. */
  ideal?: IdealValue;
  found?: PasteField[] | null;
  paste?: string;
  /** The title the member gave on those screens. */
  title?: string | null;
  /** The ideal client came from Answer the questions myself: the review adds nothing to it. */
  byHand?: boolean;
  /** Whether "Usually hired before you" was answered (ideal.ts keepAnswers). */
  beforeSaid?: { ideal: boolean; picks: boolean };
  /** Google Drive (RN_GDRIVE): the clients read from their agreements, each with the draft it is in Money. */
  drafts?: FromFile[];
}
const omitOwn = ({ own: _own, ...r }: RoleRow): RoleRow => r;
/** POST /api/rnlink { op: "page" } (lib/rnlink/pasted.ts PastedRead). */
type PastedPage = { read: "clients"; clients: Parameters<typeof pageRoles>[0]; hidden: number } | { read: "none"; hidden: number } | { read: "ask"; name: string; does: string | null } | { read: "other" | "closed" | "limit" | "off" };
interface FromFile {
  id: string;
  row: RoleRow;
  pays?: string;
  /** Nothing is left to ask: "Looks right" counts it in Money. */
  whole: boolean;
}
/** Clients typed beside the files. */
const DRIVE_TYPED = 8;
/** Merlin's companies are not here after this long: the shorter set-up shows a way out. */
const SLOW_MS = 12_000;
const KEY = KEPT_KEY;
/** The set-up screen a history entry holds, and how many set-up entries sit above the start's. */
const AS_PHASE = "asPhase";
const AS_DEPTH = "asDepth";
/** Which of the three questions it holds (Questions.tsx). */
const AS_Q = "asQ";
const PHASES: readonly unknown[] = ["start", "ai", "ask", "connect", "manual", "quick", "check", "review", "slack", "three", "first"];
/**
 * Back from Slack (?setupSlack=connected, denied, failed or off), or Home's step 4 (?setup=slack): set-up opens on step 4. The address is put back as it is read, and React may
 * throw a first draw away and draw again: what it said is kept until set-up is done, else the second draw opens on step 1.
 */
let slackSaid: string | null = null;
function slackReturn(): string | null {
  try {
    const u = new URL(window.location.href);
    const out = u.searchParams.get("setupSlack") ?? (u.searchParams.get("setup") === "slack" ? "open" : null);
    if (!out) return slackSaid;
    u.searchParams.delete("setupSlack");
    if (u.searchParams.get("setup") === "slack") u.searchParams.delete("setup");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    return (slackSaid = /^(connected|confirm|denied|failed|off|open)$/.test(out) ? out : "open");
  } catch {
    return slackSaid;
  }
}

const asDepth = () => Math.max(0, Number(window.history.state?.[AS_DEPTH]) || 0);
// Kept on this device (not just this tab), so Not now keeps where the member was for Finish set-up. For 30 days at most (ui/keptText.ts).
function readKept(id: string): Kept | null {
  try {
    const s = JSON.parse(readTyped("local", KEY) || readTyped("session", KEY) || "null");
    // "Unlock company" (RN_FIRSTDAY) is opened by the server's word alone (Me.firstday): kept from before, it is the check again.
    if (s?.phase === "first") s.phase = "review";
    return s && s.id === id ? readAnswers(s as Kept) : null;
  } catch {
    return null;
  }
}
function writeKept(k: Kept | null) {
  if (k) keepTyped("local", KEY, JSON.stringify(keepAnswers(k)));
  else (dropTyped("local", KEY), dropTyped("session", KEY));
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** Every function on the platform, each with its own button (CLAUDE.md: show every choice that exists). */
const fns = FUNCTIONS;
/** Companies found by name for this page, at most this many lookups a run (each is one of the day's finds). */
const FIND_MAX = 8;

export { LINK_SHAPE, LINK_NOT_LINKEDIN, LINK_NOT_RN, linkShaped, linkSay } from "./profileLink";
import { LINK_ASK, LINK_LIKE, LINK_SAID, linkRead, linkSay, type LinkRead } from "./profileLink";
import { leaveRecording, setRecording, step, stepPlace } from "@/app/post/recorder";

export default function AutoSetup({ view, act, onDone, onSkip, viewReady = true, signOut, onHold, wayOut = false }: OnboardingProps) {
  const me = view.me!;
  /** The seat they claimed on the way in (Me.claimed, RN_LANDING): done already, and it says what they do. */
  const claimed = me.claimed?.length ? me.claimed : null;
  const seatFn = claimedFn(me);
  const first = (me.name || "").trim().split(/\s+/)[0] || "there";
  /** Back from Slack's page, or Home's step 4: set-up opens there, the rest of set-up already saved. */
  const [slackBack] = useState<string | null>(() => (typeof window === "undefined" ? null : slackReturn()));
  const [init] = useState<Kept | null>(() => {
    // Set-up is saved and its last screen still open (RN_FIRSTDAY): back to it, in any browser and before anything else.
    if (me.firstday === "step") return { ...(readKept(me.id) ?? { id: me.id, roles: [], link: "", fn: null, country: null, picks: {}, hide: !!me.nameHidden }), phase: "first" };
    if (slackBack) return { id: me.id, phase: "slack", roles: [], link: "", fn: null, country: null, picks: {}, hide: !!me.nameHidden };
    const kept = readKept(me.id);
    // The shorter set-up was switched off while they were on its last screen: the rest is saved, so step 4 is next.
    if (kept) return kept.phase === "three" && !me.setup3 ? { ...kept, phase: "slack" } : kept;
    // Nothing kept in this browser (another device, or its storage was cleared): what they told Merlin before Not now.
    const d = startFromDraft(me.draft);
    return d ? { id: me.id, phase: "quick", roles: [], link: "", fn: d.fn, country: d.country, picks: {}, hide: !!me.nameHidden, quick: [0, 1, 2].map((k) => typedCompany(d.companies[k] ?? "")), quickText: ["", "", ""] } : null;
  });
  /** The shorter set-up (Me.setup3, RN_SETUP3; owner, Dec 30, 2026): the same answers, saved the same way, on three screens. */
  const [short] = useState(() => !slackBack && !!me.setup3 && (me.setup3 === "new" || init?.phase === "three"));
  /** The old three questions, half answered: their companies become the clients on "Name your best client". */
  const [carry, setCarry] = useState(() => short && init?.phase === "quick" && !me.gdrive);
  const phase0: Phase = carry ? (init?.fn ? "review" : "start") : (init?.phase ?? "start");
  const [phase, setScreen] = useState<Phase>(phase0);
  /** The first day's three questions, one at a time (Questions.tsx): which one. */
  const [asked, setAsked] = useState(() => (phase0 === "quick" && me.firstday && !me.gdrive ? Math.max(0, Math.min(2, Number(init?.asked) || 0)) : 0));
  // Set-up's own screens, by name (app/post/recorder.ts): only while the server records for this member (Me.steps.rec).
  useEffect(() => {
    setRecording(!!me.steps?.rec);
    stepPlace("setup");
    return leaveRecording;
  }, [me.steps?.rec]);
  useEffect(() => step("setup", { step: phase }), [phase, me.steps?.rec]);
  /*
   * History (owner audit 2026-12-04): each screen past "Pick one way to start" is a history entry, so the phone's back
   * gesture and the browser's Back step back to the start instead of leaving Merlin. A reload that resumes past the
   * start gets the start's entry under it. The entries come back off before the app opens (rewind), so Back in the
   * app never lands on a set-up screen.
   */
  const rewinding = useRef(false);
  /** "Unlock company" is up (RN_FIRSTDAY): the answers before it are saved, so Back and Forward lead to none of them. */
  const ended = useRef(phase0 === "first");
  useEffect(() => {
    // `ob` 6 (Root.tsx): set-up saved, its last screen still up. Only that screen's own entry holds it.
    const { ob: _ob, ...st } = window.history.state ?? {};
    const p0 = phase0;
    window.history.replaceState({ ...st, [AS_PHASE]: "start", [AS_DEPTH]: 0 }, "");
    if (p0 !== "start" && p0 !== "first") window.history.pushState({ ...st, [AS_PHASE]: p0, [AS_DEPTH]: 1, ...(p0 === "three" ? { ob: 6 } : {}) }, "");
    // Back on the second or third question after a reload: the ones before it are a Back away, as they were.
    if (p0 === "quick") for (let k = 1; k <= asked; k++) window.history.pushState({ ...st, [AS_PHASE]: p0, [AS_DEPTH]: 1 + k, [AS_Q]: k }, "");
    const onPop = (e: PopStateEvent) => {
      if (rewinding.current || ended.current) return;
      const p = e.state?.[AS_PHASE];
      setAsked(Math.max(0, Math.min(2, Number(e.state?.[AS_Q]) || 0)));
      setScreen(PHASES.includes(p) ? (p as Phase) : "start");
    };
    // Its last screen, come back to: it stays up until its own button (Root).
    if (p0 === "first") onHold?.();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Go to a screen: forward pushes an entry; back to the start takes this set-up's entries off. */
  const setPhase = (next: Phase) => {
    const depth = asDepth();
    if (next === "start" && depth > 0) {
      window.history.go(-depth);
      setScreen("start");
      return;
    }
    const { ob: _ob, [AS_Q]: _q, ...st } = window.history.state ?? {};
    if (next === "quick") setAsked(0);
    if (next !== "start") window.history.pushState({ ...st, [AS_PHASE]: next, [AS_DEPTH]: depth + 1, ...(next === "three" ? { ob: 6 } : {}) }, "");
    setScreen(next);
  };
  /** To another of the three questions. Back is one history entry, like every screen of set-up. */
  const toQuestion = (k: number) => {
    const st = window.history.state ?? {};
    if (k > asked) window.history.pushState({ ...st, [AS_PHASE]: "quick", [AS_DEPTH]: asDepth() + 1, [AS_Q]: k }, "");
    else if (Number(st[AS_Q]) === asked) return window.history.back();
    setAsked(k);
  };
  /** Back from the Claude or ChatGPT steps to Build your ideal client's choice: one history entry back when there is one. */
  const backToChoice = () => {
    const depth = asDepth();
    if (depth > 1 && window.history.state?.[AS_PHASE] === "connect") return window.history.back();
    window.history.replaceState({ ...(window.history.state ?? {}), [AS_PHASE]: "ai", [AS_DEPTH]: Math.max(1, depth) }, "");
    setScreen("ai");
  };
  /** Take this set-up's entries back off history before the app opens. */
  const rewind = () =>
    new Promise<void>((done) => {
      const k = asDepth();
      if (k <= 0) return done();
      rewinding.current = true;
      const end = () => {
        window.removeEventListener("popstate", end);
        clearTimeout(t);
        rewinding.current = false;
        done();
      };
      const t = setTimeout(end, 600);
      window.addEventListener("popstate", end);
      window.history.go(-k);
    });
  const [roles, setRoles] = useState<RoleRow[]>(init?.roles ?? []);
  const [named, setNamed] = useState<CompanyRec[]>([]);
  const [link, setLink] = useState(init?.link ?? "");
  /** The profile way the member opened on the start screen (owner, 2026-12-03: four ways in, no file). */
  const [way, setWay] = useState<"linkedin" | "rn" | null>(null);
  // The Revenue Nomad link (lib/rnlink, owner 2026-12-19): once it found the member, the "Use your Revenue Nomad profile"
  // tile opens the review sheet directly. No request at all while the link is off (Me.rnLink absent).
  const [rnw, setRnw] = useRnLink(!!me.rnLink);
  const [rnOpen, setRnOpen] = useState(false);
  const [rnSaid, setRnSaid] = useState<string | null>(null);
  const rnHere = rnFound(rnw);
  /** What the link they pasted gave, on the screen it leads to (profileLink.ts LINK_SAID). */
  const [linkSaid, setLinkSaid] = useState<string | null>(null);
  /** The name on the page only fits theirs: asked in place of the link's box, before anything is listed. */
  const [isYou, setIsYou] = useState<{ name: string; does: string | null } | null>(null);
  /** The shorter set-up: their seats are in, so the list of clients is next, once the sheet has taken its own entry off history (app/ui/layer.tsx). */
  const [rnNext, setRnNext] = useState(false);
  useEffect(() => {
    if (!rnNext || rnOpen) return;
    let n = 0;
    const t = setInterval(() => {
      if (window.history.state?.tpSheet && ++n < 40) return;
      clearInterval(t);
      setRnNext(false);
      setPhase("review");
    }, 50);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rnNext, rnOpen]);
  /** The link field was left (or Set it up was asked) with a link that isn't a web address: said under it. */
  const [linkChecked, setLinkChecked] = useState(false);
  const linkProblem = linkSay(way, link);
  const linkBad = !!linkProblem;
  const [fn, setFn] = useState<string | null>(init?.fn ?? null);
  const [country, setCountry] = useState<string | null>(init ? init.country : null);
  const [picks, setPicks] = useState<AuditPicks>(init?.picks ?? {});
  /*
   * "Hide my name on my seats": on when it is on anywhere, on their profile or ticked here. Set-up turns it off only when the member
   * unticks it here while it is on. The untick is not kept with the draft: after a reload the box shows how it stands.
   */
  const [hideOn, setHideOn] = useState(!!init?.hide);
  const [hideOff, setHideOff] = useState(false);
  useEffect(() => {
    if (!me.nameHidden) setHideOff(false);
  }, [me.nameHidden]);
  const hide = hideOn || (!!me.nameHidden && !hideOff);
  const setHide = (on: boolean) => {
    setHideOn(on);
    setHideOff(!on && !!me.nameHidden);
  };
  /** Beside every list of seats set-up can make theirs, before they are. */
  const hideBox = (
    <label className="as-check">
      <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
      <span>
        {me.gdrive ? "Hide my name on these seats" : <>Hide my name on my seats. {hide ? `Other members see "${NAME_HIDDEN}".` : "Otherwise members who can see a company see your name on your seat there."}</>}
      </span>
    </label>
  );
  /** Saved before any seat is theirs. False when it did not save. */
  const saveHide = async (): Promise<boolean> =>
    hide === !!me.nameHidden || (await act({ type: "settings", nameHidden: hide, ...(hide ? {} : { tapped: true }) }, { quiet: true, silentError: true })).ok;
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [fnOpen, setFnOpen] = useState(false);
  /** A tap past the limit on "Usually hired before you": said at once, in words. */
  const [beforeFull, setBeforeFull] = useState(false);
  const [quick, setQuick] = useState<(CompanyValue | null)[]>(() => Array.from({ length: Math.max(3, Math.min(init?.quick?.length ?? 0, DRIVE_TYPED)) }, (_, k) => init?.quick?.[k] ?? null));
  /** The words in each company box that are not a pick yet: kept with the picks, and taken as typed on Continue. */
  const [quickText, setQuickText] = useState<string[]>(() => [0, 1, 2].map((k) => (typeof init?.quickText?.[k] === "string" ? init.quickText[k] : "")));
  /** What the member's own AI app drafted (set_up_my_merlin): its ideal client and preferences, shown on the review. */
  const [drafted, setDrafted] = useState<AuditInput["drafted"]>(init?.drafted ?? null);
  /** Answer the questions myself (A1b) and the pasted answer's check (C3): every field, nothing saved until Looks right. */
  const [ideal, setIdeal] = useState<IdealValue>(init?.ideal ?? idealFrom(me, seatFn));
  const [found, setFound] = useState<PasteField[] | null>(init?.found ?? null);
  const [paste, setPaste] = useState(init?.paste ?? "");
  const [title, setTitle] = useState<string | null>(init?.title ?? null);
  const gd = !!me.gdrive;
  const [drafts, setDrafts] = useState<FromFile[]>(init?.drafts ?? []);
  const [icpOpen, setIcpOpen] = useState(false);
  const files = useDrive(gd && drafts.length > 0).view;
  /** The member stated the whole ideal client by hand: the review adds nothing to it (audit.ts AuditInput.stated). */
  const [byHand, setByHand] = useState(!!init?.byHand);
  /** Which app the member connects on the AI screen. */
  const [aiApp, setAiApp] = useState<App>("claude");
  /**
   * Whether Merlin is connected in the member's Claude or ChatGPT (GET /api/table?setupConnected=1), null until known.
   * `already` is true when it was connected the first time this screen asked: then the connect step isn't shown at all.
   */
  const [conn, setConn] = useState<{ connected: boolean; app: App | null; already: boolean } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [addCo, setAddCo] = useState<CompanyValue | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  /** Question 2 already asked about seats under their name alone: the review doesn't ask again, unless a code is on its way. */
  const [askedSeats, setAskedSeats] = useState(false);
  useEffect(() => {
    if (phase === "quick") setAskedSeats(true);
  }, [phase]);
  const headRef = useRef<HTMLHeadingElement>(null);

  const infos = useMemo(() => deriveAll(view.companies), [view.companies]);
  /** The companies the member can see, for the company fields' suggestions. */
  const known = useMemo(() => infos.filter((i) => !i.c.hidden && i.c.name).map((i) => ({ name: i.c.name, domain: i.domain })), [infos]);
  const ready = viewReady && view.companies.length > 0;
  const here = useMemo(() => localCountry(), []);
  const input = useMemo<AuditInput>(
    () => ({ fn, roles, named, link, country: country ?? here, drafted, title, ...(byHand ? { stated: true, draftWhy: found ? ANSWER_WHY : "You chose", ...(found ? { answered: found } : {}) } : {}) }),
    [fn, roles, named, link, country, here, drafted, title, byHand, found],
  );
  /** "926 companies fit your ideal client" on A1b and C3: the count Companies and Home give under the same words (icpFitCount). */
  const idealFit = useMemo(() => {
    if (!ready || (phase !== "manual" && phase !== "check")) return null;
    const icp = pastedProfile(ideal).icp;
    return icpFitCount(infos, icp);
  }, [ready, phase, ideal, infos]);
  const pr = useMemo(() => auditProposal(infos, me, input, picks), [infos, me, input, picks]);
  const pv = useMemo(() => (ready && phase === "review" ? auditPreview(infos, me, pr, picks) : null), [ready, phase, infos, me, pr, picks]);
  const order = useMemo(() => beforeOrder(infos, pr.fn), [infos, pr.fn]);

  useEffect(() => {
    // "Unlock company" is the server's to open: the screen they were on before it stays kept, for Finish set-up.
    if (phase === "first") return;
    writeKept({ id: me.id, phase, roles, link, fn, country, picks, hide, drafted, quick, quickText, asked, ideal, found, paste, title, byHand, drafts: drafts.length ? drafts : undefined });
  }, [me.id, phase, roles, link, fn, country, picks, hide, drafted, quick, quickText, asked, ideal, found, paste, title, byHand, drafts]);
  useEffect(() => {
    // The first day's questions put it themselves (Questions.tsx).
    if (!(phase === "quick" && me.firstday && !me.gdrive)) headRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, asked]);

  /** The companies the roles name that the table doesn't name for them yet: found by exact name, for this page only. */
  const resolve = async (rs: RoleRow[]): Promise<CompanyRec[]> => {
    const have = new Set([...infos.filter((i) => !i.c.hidden).map((i) => coKey(i.c.name)), ...named.map((c) => coKey(c.name))]);
    const out: CompanyRec[] = [];
    let n = 0;
    for (const r of rs) {
      const k = coKey(r.company);
      if (!k || have.has(k) || n >= FIND_MAX) continue;
      have.add(k);
      n++;
      const f = await findCompany(r.company);
      for (const c of f?.recs ?? []) if (c.found && !c.hidden) out.push(c);
    }
    return out;
  };
  // A reload on the review: the companies named for the page are found again (a repeat the same day costs nothing).
  const again = useRef(false);
  useEffect(() => {
    if (again.current || !ready || phase !== "review" || !roles.length) return;
    again.current = true;
    void resolve(roles).then((cs) => cs.length && setNamed((x) => [...x, ...cs]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, phase]);

  /**
   * Not now, at any step: the app opens and set-up waits (Home's Finish set-up brings it back where they left it).
   * Nothing is answered or assumed for them: what they gave so far stays here, on this device, until they finish.
   */
  const notNow = async () => {
    if (busy) return;
    setBusy("Opening Merlin");
    step("setup", { step: "later" });
    onSkip?.();
    // What they gave so far goes to the server too, so Finish set-up shows it in any browser (this one keeps the whole screen).
    const draft = startDraft({ fn, country, companies: [...quick.map((q, k) => q?.name ?? quickText[k] ?? ""), ...roles.filter((r) => !r.own && !r.page).map((r) => r.company)] });
    const kept = draft ? await post({ action: { type: "onboardDraft", draft } }) : null;
    if (kept?.error) {
      setBusy(null);
      setErr(kept.error);
      return;
    }
    // The questions wait, never the unlock step: Merlin still opens a company with them, and the trial starts after it (RN_FIRSTDAY).
    const first3 = !short && !!me.firstday;
    if (first3) onHold?.();
    const done = await act({ type: "profile", setupLater: true, ...(first3 ? { firstday: true } : {}) }, { quiet: true });
    if (!done.ok) {
      setBusy(null);
      setErr(done.message || "That didn't save. Try again.");
      return;
    }
    if (first3) {
      ended.current = true;
      await rewind();
      setBusy(null);
      return setScreen("first");
    }
    await rewind();
    await onDone();
  };
  /** A profile link: look at what is on file under the name in it. */
  const run = async (you?: boolean) => {
    if (linkSay(way, link)) {
      setLinkChecked(true);
      document.querySelector<HTMLInputElement>(".as-way-form input[type=url]")?.focus();
      return;
    }
    setErr(null);
    setLinkSaid(null);
    setBusy("Reading what Merlin has on file");
    let found: RoleRow[] = [];
    if (way === "rn" && me.rnPaste) {
      setBusy("Opening your Revenue Nomad profile");
      const page: PastedPage =
        you === false
          ? { read: "other" }
          : await fetch("/api/rnlink", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "page", link, ...(you ? { yes: true } : {}) }) })
              .then(async (r) => (r.ok ? ((await r.json()) as { page?: PastedPage }).page ?? { read: "closed" as const } : { read: "closed" as const }))
              .catch(() => ({ read: "closed" as const }));
      if (page.read === "ask") {
        setBusy(null);
        setIsYou({ name: page.name, does: page.does });
        return;
      }
      setIsYou(null);
      const got = page.read === "clients" ? pageRoles(page.clients) : [];
      // Clients they typed here before stay. A page read before gives way to this one.
      found = cleanRoles([...roles.filter((x) => !x.page && !got.some((y) => coKey(y.company) === coKey(x.company))), ...got]);
      setLinkSaid(linkRead(page as LinkRead));
    }
    if (!ready) {
      setRoles(found);
      setWaiting(true);
      return;
    }
    await land(found);
  };
  const land = async (found: RoleRow[]) => {
    setBusy("Matching your clients");
    const cs = found.length ? await resolve(found) : [];
    again.current = true;
    setNamed((x) => [...x, ...cs]);
    setRoles(found);
    const p = auditProposal(infos, me, { ...input, roles: found, named: [...named, ...cs] });
    setBusy(null);
    setWaiting(false);
    // A link that matched nothing says so on the next screen.
    if (p.empty) setLinkSaid((x) => x ?? LINK_SAID.nothing);
    setPhase(p.empty && !short ? "quick" : "review");
  };
  // The table landed after the button: go on from there.
  useEffect(() => {
    if (waiting && ready) void land(roles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, ready]);

  /**
   * The three questions answered, then the review. Every company the member gives is taken: one
   * Merlin can name is matched, and one it has never seen is added as theirs (CLAUDE.md).
   */
  const clientRow = async (v: CompanyValue): Promise<{ rec: CompanyRec | null; row: RoleRow }> => {
    // A company on file the member picked: that company, named where they can see it, else described (never a second one).
    if (v.id) {
      const on = infos.find((i) => i.c.id === v.id);
      return { rec: null, row: { company: on && !on.c.hidden ? on.c.name : v.name, title: "", companyId: v.id } };
    }
    const local = infos.find((i) => !i.c.hidden && (coKey(i.c.name) === coKey(v.name) || (!!v.website && i.domain === v.website)));
    if (local) return { rec: null, row: { company: local.c.name, title: "" } };
    // A part of a name ("quill"): the one company on file it starts, by id, so set-up never makes a second copy of it.
    if (!v.website && v.name.trim().length >= 3) {
      const j = await fetch(`/api/table/lookup?name=${encodeURIComponent(v.name.trim())}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      const on = settleOnFile(Array.isArray(j?.matches) ? j.matches : []);
      if (on && "pick" in on) {
        if (on.pick.name) return { rec: null, row: { company: on.pick.name, title: "", companyId: on.pick.id } };
        // Their client's whole name, typed, at a company still locked for them: the lookup by exact name names it
        // (within its daily limit). Past the limit it is still that company, described until they name it on the review.
        const byName = (await findCompany(v.name))?.recs.find((c) => c.found && !c.hidden && c.id === on.pick.id) ?? null;
        return { rec: byName, row: { company: byName?.name ?? lockedWords(on.pick), title: "", companyId: on.pick.id } };
      }
    }
    const f = await findCompany(v.website ?? v.name);
    const rec = f?.recs.find((c) => c.found && !c.hidden) ?? null;
    return { rec, row: { company: rec?.name ?? v.name, title: "", ...(rec || !v.website ? {} : { website: v.website }) } };
  };
  /** A company is given: one picked, or words in a box that Continue takes as typed. */
  const fnNow = fn ?? seatFn;
  const anyCo = !!claimed || quick.some(Boolean) || quickText.some((t) => t.trim().length > 1);
  const quickGo = async () => {
    setErr(null);
    setLinkSaid(null);
    // A box with words in it and no pick yet (Continue pressed straight after typing) is taken as typed, never dropped.
    const typed = quick
      .map((q, k) => q ?? typedCompany(quickText[k] ?? ""))
      .filter((q): q is CompanyValue => !!q && q.name.trim().length > 1)
      .slice(0, QUICK_CLIENTS);
    setBusy("Looking up your companies");
    const cs: CompanyRec[] = [];
    const rs: RoleRow[] = [];
    for (const v of typed) {
      const { rec, row } = await clientRow(v);
      if (rec) cs.push(rec);
      rs.push(row);
    }
    setBusy(null);
    again.current = true;
    setNamed((x) => [...x, ...cs]);
    setRoles(cleanRoles(rs));
    setPhase("review");
  };

  /** Step 2 with Google Drive: the clients read from the files, those of an earlier pick, and the ones typed in. */
  const driveGo = async (found: FoundClient[], typed: CompanyValue[]) => {
    setErr(null);
    setLinkSaid(null);
    setBusy("Looking up your companies");
    const cs: CompanyRec[] = [];
    const lookUp = async (v: CompanyValue) => {
      const { rec, row } = await clientRow(v);
      if (rec) cs.push(rec);
      return row;
    };
    const news: FromFile[] = [];
    const monthNow = new Date().toISOString().slice(0, 7);
    for (const f of found) {
      if (!f.name || drafts.some((d) => d.id === f.id)) continue;
      const row = await lookUp({ name: f.name, website: f.site ?? null });
      news.push({ id: f.id, whole: !f.left, ...(f.pays ? { pays: f.pays } : {}), row: { ...row, ...(f.drive ? { own: true as const } : {}), title: f.role ?? "", ...(f.start ? { start: f.start } : {}), /* A month still to come is when the contract ends, not the seat: they work there now. */ ...(f.end && f.end < monthNow ? { end: f.end } : {}) } });
    }
    const rs: RoleRow[] = [];
    for (const v of typed) rs.push(await lookUp(v));
    // One they typed in as well is theirs to add, by their own word.
    const said = (d: RoleRow) => rs.some((r) => (r.companyId && r.companyId === d.companyId) || coKey(r.company) === coKey(d.company));
    const all = [...drafts, ...news].map((d) => (d.row.own && said(d.row) ? { ...d, row: omitOwn(d.row) } : d));
    const same = (r: RoleRow) => all.some((d) => (r.companyId && r.companyId === d.row.companyId) || coKey(r.company) === coKey(d.row.company));
    setBusy(null);
    again.current = true;
    setDrafts(all);
    setNamed((x) => [...x, ...cs]);
    setRoles(cleanRoles([...all.map((d) => d.row), ...rs.filter((r) => !same(r))]));
    setPhase("review");
  };
  // The old three questions, carried over: nothing they typed is lost.
  useEffect(() => {
    if (!carry || !ready || busy) return;
    setCarry(false);
    void (async () => {
      setBusy("Looking up your companies");
      const cs: CompanyRec[] = [];
      const rs: RoleRow[] = [];
      for (const v of quick.map((q, k) => q ?? typedCompany(quickText[k] ?? ""))) {
        if (!v || v.name.trim().length < 2) continue;
        const { rec, row } = await clientRow(v);
        if (rec) cs.push(rec);
        rs.push(row);
      }
      setBusy(null);
      again.current = true;
      setNamed((x) => [...x, ...cs]);
      setRoles((x) => cleanRoles([...x, ...rs]));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carry, ready, busy]);
  const typedNow = quick.filter((q): q is CompanyValue => !!q);

  /**
   * The AI screen (owner decision 2026-12-03): the member connects Merlin to the AI app they use, and it drafts
   * their set-up (lib/setupDraft.ts). This page asks for the draft every few seconds and opens the review with it.
   * Nothing is saved until "Looks right", the same as every other way in.
   */
  const applyDraft = async (d: SetupDraft) => {
    setErr(null);
    setBusy("Opening your draft");
    // A function they picked here, or already have on their profile, stays theirs. The draft fills what they left open.
    if (d.fn && !me.function) setFn((f) => f ?? d.fn);
    setDrafted({ icp: d.icp, clientCount: d.clientCount, looking: d.looking, before: d.before });
    const cs: CompanyRec[] = [];
    const rs: RoleRow[] = [];
    for (const v of d.clients) {
      const { rec, row } = await clientRow(v);
      if (rec) cs.push(rec);
      rs.push(row);
    }
    setBusy(null);
    again.current = true;
    setNamed((x) => [...x, ...cs]);
    setRoles(cleanRoles(rs));
    setPhase("review");
  };
  useEffect(() => {
    if ((phase !== "ai" && phase !== "connect") || !ready) return;
    let live = true;
    const look = async () => {
      const j = await fetch("/api/table?setupDraft=1", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (live && j?.draft) {
        live = false;
        await applyDraft(j.draft as SetupDraft);
      }
    };
    void look();
    const t = setInterval(() => void (live && look()), 4000);
    return () => ((live = false), clearInterval(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, ready]);
  /*
   * Fix 1 and 2 (owner, 2026-12-04): on the connect screen, ask whether Merlin is connected yet. Asked at once, then
   * every CONNECT_POLL_MS while the page is in view (paused while hidden, asked again the moment it shows), and no
   * more once it is connected.
   */
  useEffect(() => {
    if (phase !== "ai" && phase !== "connect") return;
    if (conn?.connected) return;
    let live = true;
    let t: ReturnType<typeof setInterval> | null = null;
    const ask = async () => {
      const j = await fetch("/api/table?setupConnected=1", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (!live || !j || typeof j.connected !== "boolean") return;
      const app: App | null = j.app === "claude" || j.app === "chatgpt" ? j.app : null;
      setConn((c) => ({ connected: j.connected, app, already: c ? c.already : j.connected }));
      if (j.connected && app) setAiApp(app);
    };
    const stop = () => {
      if (t) clearInterval(t);
      t = null;
    };
    const start = () => {
      stop();
      if (phase !== "connect" || document.hidden) return;
      t = setInterval(() => void ask(), CONNECT_POLL_MS);
    };
    const onShow = () => {
      if (document.hidden) return stop();
      void ask();
      start();
    };
    void ask();
    start();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      live = false;
      stop();
      document.removeEventListener("visibilitychange", onShow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, conn?.connected]);
  /** Copy, with the text selected for the member when the browser says no. */
  const copyIt = async (text: string, what: string, el?: HTMLElement | null) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied((c) => (c === what ? null : c)), 2500);
    } catch {
      if (el) {
        const r = document.createRange();
        r.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(r);
      }
    }
  };

  /** A company the member adds on the review: taken as they gave it, the same way. */
  const addClient = async (v: CompanyValue) => {
    setErr(null);
    setLinkSaid(null);
    setBusy("Adding that company");
    const { rec, row } = await clientRow(v);
    setBusy(null);
    if (rec) setNamed((x) => [...x, rec]);
    setRoles((rs) => cleanRoles([...rs, row]));
    setPicks((p) => ({ ...p, sel: { ...p.sel, [`a:${row.companyId ? `id:${row.companyId}` : coKey(row.company)}`]: true } }));
    setAddCo(null);
  };

  /** A locked client named by the member typing its exact name or website: the lookup Find your seats uses. Only that company's own name opens it. */
  const [nameQ, setNameQ] = useState<Record<string, string>>({});
  const [nameErr, setNameErr] = useState<Record<string, string>>({});
  const reveal = async (c: ClientPick) => {
    const q = (nameQ[c.key] ?? "").trim();
    if (q.length < 2 || !c.companyId) return;
    setBusy("Checking that name");
    const f = await findCompany(q);
    setBusy(null);
    const rec = f?.recs.find((r) => r.found && !r.hidden && r.id === c.companyId) ?? null;
    if (rec) {
      setNamed((x) => [...x, rec]);
      setNameErr((e) => ({ ...e, [c.key]: "" }));
    } else setNameErr((e) => ({ ...e, [c.key]: f?.error ?? "That is not this client's name or website, so it stays locked. You can still confirm the seat." }));
  };
  /** The shorter set-up: a client typed here comes off the list. One on file keeps its row, so it can go back. */
  const typedRow = (c: ClientPick) => (c.kind === "add" || c.kind === "claim") && !c.page && !fileOf(c);
  const offClient = (c: ClientPick) => {
    if (!typedRow(c)) return toggleClient(c);
    setRoles((rs) => rs.filter((x) => !((x.companyId && x.companyId === c.companyId) || coKey(x.company) === coKey(c.company))));
  };
  const toggleClient = (c: ClientPick) => setPicks((p) => ({ ...p, sel: { ...p.sel, [c.key]: !clientOn(c, p) } }));
  const dropChip = (k: string) => setPicks((p) => ({ ...p, chipsOff: [...(p.chipsOff ?? []), k] }));
  const kept = pr.clients.filter((c) => clientOn(c, picks));
  /** A client's own file on the review, and what becomes of its draft: kept in Money, or dropped with the client. */
  const fileOf = (c: ClientPick) => drafts.find((d) => (d.row.companyId ? d.row.companyId === c.companyId : coKey(d.row.company) === coKey(c.company)));
  /** Merlin brought something to this page itself: a seat on file, a page it read, an agreement or their own app's draft. Else it is all what they typed. */
  const foundAny = !!drafts.length || !!drafted || roles.some((r) => r.page) || pr.clients.some((c) => c.kind === "found" || c.kind === "yours");
  /** What the clients still on the list have signed. */
  const offNow = drafts.filter((d) => pr.clients.some((c) => fileOf(c)?.id === d.id && !clientOn(c, picks))).map((d) => d.id);
  const signed: SignedPay | null = signedWithout(files?.signed ?? null, files?.found ?? [], offNow);
  /** Null once every file has its answer, else why not. Each tap has its own key, so asked again it is the same answer. */
  const settleDrafts = async (): Promise<string | null> => {
    for (const d of drafts) {
      const at = pr.clients.filter((c) => fileOf(c)?.id === d.id);
      const op = at.length && !at.some((c) => clientOn(c, picks)) ? "dropDraft" : d.whole ? "keepDraft" : null;
      // One with a question left waits in Money, where it is asked. So does one whose answer got lost.
      if (!op) continue;
      const r = await fetch("/api/money", { method: "POST", headers: { "Content-Type": "application/json", "x-rn-answer": "soft" }, body: JSON.stringify({ op, id: d.id, key: `setup-${d.id}` }) }).catch(() => null);
      if (!r) return "Merlin couldn't be reached. Check your connection and try again.";
      if (r.status >= 500) return SERVER_PROBLEM;
    }
    return null;
  };

  /**
   * Answer the questions myself, or a pasted answer checked, then "Next: check and save": the review (step 3) with every answer,
   * nothing added to it. The seats found under their name and "Hide my name on my seats" are there, before anything is saved.
   */
  const toReview = () => {
    const p = pastedProfile(short && phase === "manual" ? { ...ideal, fn: pr.fn } : ideal);
    setFn(p.function || null);
    setTitle(p.title || null);
    setDrafted({ icp: p.icp, clientCount: null, looking: null });
    // The shorter set-up doesn't ask who is hired first on "Who do you sell to", so nothing is answered for them.
    setPicks((x) => ({ ...x, ...(short && phase === "manual" ? {} : { before: p.before }), chipsOff: [] }));
    setByHand(true);
    if (phase === "manual") setFound(null);
    // "Show my companies" (the shorter set-up): saved from here, once this answer is in the proposal.
    if (short && phase === "manual") return setGo(true);
    setPhase("review");
  };
  const [go, setGo] = useState(false);
  useEffect(() => {
    if (!go) return;
    setGo(false);
    void confirm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go]);
  /** The shorter set-up saved once: a second pass changes who they sell to and adds nothing twice. */
  const [saved, setSaved] = useState(false);
  /** "Finance hired first": Merlin's one suggestion, on screen beside "Use these" with its own way off. */
  const beforeSay = short && phase === "review" && pr.fn && !pr.before.answered ? (pr.before.suggested[0] ?? null) : null;
  /**
   * "Looks right": the seats by the rules they already have, the lists, then the profile, which ends set-up. Then step 4,
   * Connect Slack, on the same counter (Root holds set-up on screen through onHold).
   */
  const [nameNow, setNameNow] = useState("");
  const [nameBad, setNameBad] = useState<string | null>(null);
  /** The name they joined with can't go on a seat ("Vera", "Test Member 2"): asked beside "You". */
  const needName = !holderNameOk(me.name.trim());
  /** Clients that did not save, by their row, and the ones that did: a second try adds nothing twice. */
  const [rowErr, setRowErr] = useState<Record<string, string>>({});
  const seatsIn = useRef(new Set<string>());
  const confirm = async () => {
    if (busy || !pr.fn) return;
    setErr(null);
    setRowErr({});
    const named1 = needName ? nameNow.trim().replace(/\s+/g, " ") : me.name.trim();
    const toView = (sel: string) => requestAnimationFrame(() => document.querySelector(sel)?.scrollIntoView({ block: "center" }));
    if (needName && !short && pr.clients.some((c) => clientOn(c, picks))) {
      const bad = named1 ? (holderNameOk(named1) ? null : "Use your first and last name, like Vera Tran.") : NAME_ASK;
      setNameBad(bad);
      if (bad) return void (toView("[data-your-name]"), document.querySelector<HTMLInputElement>("[data-your-name] input")?.focus());
      setBusy("Setting you up");
      const r = await act({ type: "displayName", name: named1 }, { quiet: true, silentError: true });
      if (!r.ok) {
        setBusy(null);
        setNameBad(r.message || "That didn't save. Try again.");
        return toView("[data-your-name]");
      }
    }
    setBusy("Setting you up");
    // "Finance hired first" was on screen when they said "Use these": it is their answer now.
    const px: AuditPicks = { ...picks, before: beforeSay ? [beforeSay] : picks.before };
    const named = { ...me, name: named1 };
    const plan = beforeSay ? confirmPlan(infos, named, auditProposal(infos, me, input, px), px) : confirmPlan(infos, named, pr, picks);
    // "Who do you sell to" lists no seats, so none found under their name is answered from there.
    const seats = short && phase === "manual" ? plan.seats.filter((a) => a.type !== "foundSeats") : plan.seats;
    const said: string[] = [];
    // "Hide my name on my seats" goes first, before any seat is theirs, and set-up stops here until it is saved: no seat ever shows a name they hid.
    if (!(await saveHide())) {
      setBusy(null);
      setErr("That didn't save. Try again.");
      requestAnimationFrame(() => document.querySelector(".as-warn")?.scrollIntoView({ block: "center" }));
      return;
    }
    const lostRows: Record<string, string> = {};
    let lostAny: string | null = null;
    for (const a of seats) {
      const k = JSON.stringify([a.type, "company" in a ? coKey(String(a.company)) : "engagementId" in a ? a.engagementId : ""]);
      if (seatsIn.current.has(k)) continue;
      const r = await act(a as Parameters<Act>[0], { quiet: true, silentError: true });
      if (r.ok) seatsIn.current.add(k);
      else if (!short) {
        // A client they named never goes missing without a word: said on its own row, and nothing after it is saved yet.
        const why = r.message || "That didn't save. Try again.";
        const row = pr.clients.find((c) => ("company" in a ? c.kind === "add" && coKey(c.company) === coKey(String(a.company)) : "engagementId" in a && c.seatId === a.engagementId));
        if (row) lostRows[row.key] = why;
        else lostAny = why;
      }
      if (!r.ok && r.message) said.push(r.message);
      else if (a.type === "claimSeat" && /check|wait|confirm/i.test(r.message ?? "")) said.push(r.message!);
    }
    if (Object.keys(lostRows).length || lostAny) {
      setBusy(null);
      setRowErr(lostRows);
      setErr(lostAny ?? (Object.keys(lostRows).length > 1 ? "Some clients didn't save. Fix them or take them off." : "One client didn't save. Fix it or take it off."));
      return toView(lostAny ? "[data-finish-error]" : "[data-client-error]");
    }
    if (plan.like && !saved) {
      const r = await act(plan.like as Parameters<Act>[0], { quiet: true, silentError: true });
      if (!r.ok && r.message) said.push(r.message);
    }
    const fv = plan.firstView && !saved ? await act(plan.firstView as Parameters<Act>[0], { quiet: true, silentError: true }) : null;
    if (fv && !fv.ok && fv.message) said.push(fv.message);
    onSkip?.();
    // Step 4 is still set-up's screen: the member reads as onboarded once the profile is in, and set-up stays up (Root).
    onHold?.();
    // RN_FIRSTDAY: "Unlock company" comes next, and Slack waits for Home. Not "new" any more: pressed again after the profile was saved and a file's answer was not.
    const first1 = !short && !!me.firstday;
    const last = { ...(short ? { setup3: true as const } : {}), ...(first1 ? { firstday: true as const } : {}) };
    // Set-up finished: a Not now before it is over (Me.setupLater), and its kept answers go.
    const fvId = fv?.ok && fv.id ? fv.id : null;
    let done = await act({ ...plan.profile(fvId), setupLater: false, ...last } as Parameters<Act>[0], { quiet: true, silentError: true });
    // The first saved view is a nicety, never a gate: a refusal over it finishes without it.
    if (!done.ok && fvId) done = await act({ ...plan.profile(null), setupLater: false, ...last } as Parameters<Act>[0], { quiet: true, silentError: true });
    if (!done.ok) {
      setBusy(null);
      setErr(done.message || "Merlin couldn't save your answers, so Home didn't open. Check your connection and try again.");
      setNotes(said);
      // Said where the member is looking: the words sit just above Looks right.
      requestAnimationFrame(() => document.querySelector(".as-warn")?.scrollIntoView({ block: "center" }));
      return;
    }
    const lost = drafts.length ? await settleDrafts() : null;
    if (lost) {
      setBusy(null);
      setErr(lost);
      requestAnimationFrame(() => document.querySelector(".as-warn")?.scrollIntoView({ block: "center" }));
      return;
    }
    await act({ type: "settings", stripOff: "whatsnew" }, { quiet: true, silentError: true });
    if (!pr.chips.length)
      try {
        sessionStorage.setItem(ICP_SKIPPED, "1");
      } catch {}
    setBusy(null);
    setNotes(said);
    if (short) {
      setSaved(true);
      setRoles([]);
      setDrafts([]);
      setPicks({});
      return setPhase("three");
    }
    if (first1) {
      // Set-up's own entries go first: Back never leads into answers that are saved.
      ended.current = true;
      await rewind();
      return setScreen("first");
    }
    setPhase("slack");
  };
  /** Step 4 done (Slack connected, the email chosen) or put off: set-up's entries come off history and Home opens. */
  const finish = async (to?: string) => {
    step("setup", { step: "done" });
    if (!me.setupLater) writeKept(null);
    keepPaid(null);
    await rewind();
    await onDone(to);
    slackSaid = null;
  };

  const address = `${typeof window === "undefined" ? "" : window.location.origin}/api/mcp`;
  const plan = me.plan;
  /** The trial starts when set-up ends (billing live, no trial yet): said before they confirm. */
  const trialAhead = !!plan && (plan.name === "trial" || (plan.name === "free" && !plan.hadTrial));
  const invited = me.invitedBy ? invitedParts(me.invitedBy.first, me.invitedBy.both, REFERRAL_BONUS) : null;

  const linkLine = linkSaid ? (
    <p className="as-said" role="status" data-link-said>
      {linkSaid}
    </p>
  ) : null;
  const linkForm = (w: "linkedin" | "rn") => (w === "rn" && isYou ? (
    <div className="as-way-form as-you" data-link-ask>
      <h3 ref={(h) => h?.focus()} tabIndex={-1}>
        {LINK_ASK.title}
      </h3>
      <p>
        <strong>{isYou.name}</strong>
        {isYou.does ? <span>{isYou.does}</span> : null}
      </p>
      <div>
        <button type="button" className="m-btn m-btn-primary" disabled={!!busy || waiting} onClick={() => void run(true)}>
          {busy ?? LINK_ASK.yes}
        </button>
        <button type="button" className="m-btn m-btn-secondary" disabled={!!busy || waiting} onClick={() => void run(false)}>
          {LINK_ASK.no}
        </button>
      </div>
    </div>
  ) : (
    <form
      className="as-way-form"
      // Merlin says what's wrong with the link under the box (linkChecked), not the browser's own bubble.
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <label className="as-field">
        <span>{w === "linkedin" ? "Your LinkedIn profile link" : "Your Revenue Nomad profile link"}</span>
        <input
          type="url"
          inputMode="url"
          autoComplete="url"
          autoFocus
          placeholder={LINK_LIKE[w]}
          value={link}
          maxLength={300}
          aria-invalid={linkChecked && linkBad}
          aria-describedby="as-link-say"
          onChange={(e) => {
            setLink(e.target.value);
            if (!linkSay(way, e.target.value)) setLinkChecked(false);
          }}
          onBlur={() => setLinkChecked(true)}
        />
        <span className={`m-small${linkChecked && linkBad ? " as-bad" : ""}`} id="as-link-say" role={linkChecked && linkBad ? "alert" : undefined}>
          {linkChecked && linkProblem ? linkProblem : ""}
        </span>
      </label>
      <button type="submit" className="m-btn m-btn-primary as-go" disabled={!link.trim() || !!busy || waiting} aria-busy={!!busy || waiting}>
        {busy ?? (waiting ? "Reading what Merlin has on file" : "Find my clients")}
      </button>
    </form>
  ));
  const rnSheet = rnOpen && rnHere ? (
  <RnSheet
    hide={hideBox}
    beforeClaim={saveHide}
    wire={rnw}
    onClose={() => setRnOpen(false)}
    onDone={(next, message) => {
      setRnw(next);
      setRnOpen(false);
      setRnSaid(message || null);
      if (short) setRnNext(true);
    }}
  />
) : null;
  const bar = (p: Phase) => (short ? <Bars n={STEP_OF[p] === 1 ? 1 : 2} /> : <SetupBar step={STEP_OF[p]} own={!!me.firstday} />);
  const trialLine = trialAhead ? <p className="s3-line">Starts your {plan?.founding ? FOUNDING_TRIAL_DAYS : TRIAL_DAYS}-day trial. No card.</p> : null;
  const ownIds = useMemo(() => new Set([...pr.clients.flatMap((c) => c.companyId ?? []), ...(me.clients ?? []).map((c) => c.id)]), [pr.clients, me.clients]);
  const side = useMemo(() => {
    if (!short || (phase !== "review" && phase !== "manual")) return null;
    const mine = phase === "manual" ? pastedProfile(ideal).icp : null;
    // Nothing picked yet leaves nobody out: the companies hiring for what they do.
    const icp = phase === "manual" ? (icpEmpty(mine) ? null : mine) : pr.clients.length || drafted ? icpOfChips(pr.chips) : null;
    return { icp, rows: sideCos(infos, pr.fn, icp, ownIds, phase === "manual") };
  }, [short, phase, infos, ideal, pr, drafted, ownIds]);
  /** What they do, on step 2: asked when nobody said, shown with Change when it was read from their title or their seats. */
  const fnTop = fn && !fnOpen ? null : pr.fn && !fnOpen ? (
  <p className="s3-line s3-fnline">
    What you do: <b>{pr.fn}</b>{" "}
    <button type="button" className="s3-q" onClick={() => setFnOpen(true)}>
      Change
    </button>
  </p>
) : (
  <section className="s3-pn">
    <h2>What do you do?</h2>
    <FnGrid on={pr.fn} onPick={(f) => (setFn(f), setIdeal((v) => ({ ...v, fn: f })), setFnOpen(false))} busy={!!busy} />
  </section>
);
  /** Everything is saved: the way out is Home, with nothing left to put off. */
  const home = phase === "three" || phase === "first" || saved;
  /**
   * The shorter set-up has no way past it (owner, Dec 30, 2026). "Not now" shows for a member who put set-up off before or came
   * for a link, and for anyone when it can't go on: a refusal, or Merlin's companies never arrived.
   */
  const [free] = useState(() => wayOut || !!me.setupLater);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (ready) return setSlow(false);
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [ready]);
  const leave = phase !== "slack" && phase !== "first" && (!short || free || (phase !== "three" && (!!err || slow)));
  // What they gave so far is kept on Merlin too, so set-up goes on from there in any browser.
  const names = roles.filter((r) => !r.own && !r.page).map((r) => r.company).join("\n");
  useEffect(() => {
    if (!short || saved || me.setup3 !== "new") return;
    const draft = startDraft({ fn, country, companies: names.split("\n") });
    if (!draft) return;
    const t = setTimeout(() => void post({ action: { type: "onboardDraft", draft } }).catch(() => null), 1000);
    return () => clearTimeout(t);
  }, [short, saved, me.setup3, fn, country, names]);
  const hiringTitle = namedFn(pr.fn) ? `Companies hiring ${namedFn(pr.fn)} leaders now` : "Companies hiring now";
  const bestName = kept.find((c) => !c.locked)?.company ?? null;

  return (
    <div className={`ui3 u3 as${short ? " s3-on" : ""}`} data-skin={SKIN_ATTR}>
      <header className="as-top">
        <BrandMark height={28} />
        <span className="as-top-r">
          {/* Step 4 (Connect Slack) comes after set-up is saved: no Not now there, only Slack or the email (mockup S1). */}
          {!leave ? null : (
            <button type="button" className="as-later" onClick={() => void (home ? finish() : notNow())} disabled={!!busy} title={home ? undefined : "Your answers so far are kept, and Home has Finish set-up."}>
              {home ? "Go to Home" : "Not now"}
            </button>
          )}
          <AccountMenu name={me.name} email={me.email} signOut={signOut} id={me.id} pic={me.picture} />
        </span>
      </header>

      {phase === "first" ? (
        <FirstUnlock me={me} act={act} headRef={headRef} known={known} onDone={finish} />
      ) : phase === "three" ? (
        <FirstThree headRef={headRef} act={act} onPaid={() => keepPaid(me.id)} notes={notes} onDone={() => finish()} onWho={() => (setNotes([]), setIdeal(idealFrom(me, pr.fn)), setPhase("manual"))} />
      ) : short && phase === "start" ? (
        <DoStep
          headRef={headRef}
          fn={fnNow ?? me.function ?? null}
          infos={infos}
          ready={ready}
          busy={!!busy}
          onPick={(f) => (setFn(f), setIdeal((v) => ({ ...v, fn: f })), setWay(null), setLink(""), setPhase("review"))}
          top={
            invited || claimed ? (
              <>
                {invited ? (
                  <p className="as-invite">
                    <span className="m-chip gold sm">+{REFERRAL_BONUS} credits</span>
                    <span>
                      <strong>{invited[0]}</strong> {invited[1]}
                    </span>
                  </p>
                ) : null}
                {invited ? <HowThis>No bonus is paid when you and {me.invitedBy!.first} join from the same internet connection.</HowThis> : null}
                {claimed ? <ClaimedSeats seats={claimed} /> : null}
              </>
            ) : null
          }
          ways={
            <>
              <OtherWays
                way={way}
                busy={!!busy}
                rnFound={rnHere}
                drive={gd}
                onWay={(w) => (w === "rn" && rnHere ? (setWay(null), setRnSaid(null), setRnOpen(true)) : (setWay(way === w ? null : w), setLinkSaid(null), setIsYou(null), setLink(w === "rn" ? (me.rnTold ?? "") : ""), setLinkChecked(false)))}
                onAi={() => (setWay(null), setPhase("ai"))}
                onDrive={() => (setWay(null), setPhase("quick"))}
              />
              {way ? <div className="s3-link">{linkForm(way)}</div> : null}
              {rnSheet}
            </>
          }
        />
      ) : short && phase === "review" ? (
        <ClientStep
          headRef={headRef}
          title={pr.clients.some((c) => c.kind === "yours" || c.kind === "found" || c.page || !!fileOf(c)) || (drafted && pr.clients.length) ? "Check your clients." : "Name your best client."}
          said={rnSaid ?? linkSaid ?? (link && !busy && !pr.clients.length ? LINK_SAID.nothing : null)}
          top={
            <>
              {!askedSeats || me.seatAsk?.step === "code" ? <FoundSeats me={{ seatAsk: me.seatAsk }} act={act} quiet listed="Your seats are in the list. Take off any that aren't yours." onAdd={() => document.querySelector<HTMLInputElement>(".s3-add input")?.focus()} /> : null}
              {fnTop}
            </>
          }
          clients={pr.clients.map((c) => ({
            c,
            on: clientOn(c, picks),
            typed: typedRow(c),
            line: clientLine(c, fmtMonth),
            site: c.website ?? fileOf(c)?.row.website,
            pays: fileOf(c)?.pays,
          }))}
          onOff={offClient}
          reveal={{ q: nameQ, err: nameErr, set: (k, t) => setNameQ((x) => ({ ...x, [k]: t })), go: (c) => void reveal(c) }}
          field={<CompanyField value={addCo} known={known} label="Your client's name or website" placeholder="Like Salesforce or salesforce.com" onChange={(v) => (v ? void addClient(v) : setAddCo(null))} />}
          hide={pr.clients.length && !pr.clients.every((c) => c.own) ? hideBox : null}
          chips={pr.clients.length || drafted || byHand ? pr.chips : null}
          onChip={(c) => dropChip(chipKey(c))}
          extra={[
            ...(beforeSay ? [{ k: "before", t: `${beforeSay} hired first`, off: () => setPicks((p) => ({ ...p, before: [] })) }] : pr.before.picks.map((f) => ({ k: `before-${f}`, t: `${f} hired first`, off: () => setPicks((p) => ({ ...p, before: pr.before.picks.filter((x) => x !== f) })) }))),
            ...prefWords(pr.prefs).map((x) => ({ k: x.k, t: x.t, off: () => setPicks((p) => ({ ...p, prefsOff: [...(p.prefsOff ?? []), x.k] })) })),
          ]}
          onUndo={picks.chipsOff?.length ? () => setPicks((p) => ({ ...p, chipsOff: [] })) : null}
          busy={busy ?? (ready ? null : "Loading Merlin's companies")}
          can={!!pr.fn && ready}
          err={err}
          trial={saved ? null : trialLine}
          onUse={() => void confirm()}
          onOwn={() => (setErr(null), setIdeal((v) => ({ ...v, fn: pr.fn })), setPhase("manual"))}
          side={
            <>
              <SideCos title={side?.icp ? (bestName ? `Companies like ${bestName}` : "Companies that fit") : hiringTitle} rows={side?.rows ?? []} none="No company fits all of this yet." ready={ready} />
              {signed && drafts.length ? (
                <section className="gd-c">
                  <SignedBars s={signed} />
                  {signed.drop ? <p className="gd-drop">{DRIVE_UI.drop(signed.drop)}</p> : null}
                </section>
              ) : null}
            </>
          }
        />
      ) : short && phase === "manual" ? (
        <WhoStep
          headRef={headRef}
          value={ideal}
          onChange={setIdeal}
          here={here}
          top={fnTop}
          side={<SideCos title={!side?.icp ? hiringTitle : idealFit === null ? "Companies that fit" : idealFit === 1 ? "1 company fits" : `${idealFit.toLocaleString("en-US")} companies fit`} rows={side?.rows ?? []} none="No company fits all of this yet." ready={ready} />}
          err={err}
          busy={busy ?? (ready ? null : "Loading Merlin's companies")}
          can={!!pr.fn && ready}
          trial={saved ? null : trialLine}
          onGo={toReview}
          onClient={saved ? null : () => setPhase("review")}
        />
      ) : phase === "start" ? (
        <main className="as-start">
          <div className="as-hero">
            <div className="as-hero-t">
              <SetupBar step={1} own={!!me.firstday} />
              <span className="m-eyebrow forest">Welcome, {first}</span>
              <h1 className="m-display as-h1" tabIndex={-1} ref={headRef}>
                Let&apos;s set up your Merlin.
              </h1>
              <p className="m-lede">Pick one way to start. It takes about a minute.</p>
              {invited ? (
                <p className="as-invite">
                  <span className="m-chip gold sm">+{REFERRAL_BONUS} credits</span>
                  <span>
                    <strong>{invited[0]}</strong> {invited[1]}
                  </span>
                </p>
              ) : null}
              {invited ? <HowThis>No bonus is paid when you and {me.invitedBy!.first} join from the same internet connection.</HowThis> : null}
            </div>
            <Art name="trailhead" className="as-art" />
          </div>
          {claimed ? <ClaimedSeats seats={claimed} /> : null}
          {/* Four ways in (owner, 2026-12-03): the clients, a profile link Merlin reads the name from, or by hand. No file.
              Four tiles of one size (owner, 2026-12-18): same padding, the icon in one place, a one-line title, one short line. A profile
              way opens its link box in a panel under its own row (a phone: right under the tile), so the tiles never change size. */}
          <section className="as-ways" aria-label="How to start">
            <button type="button" className="as-way as-way-top" onClick={() => (setWay(null), setPhase("quick"))} disabled={!!busy}>
              <span className="as-way-ic" aria-hidden>
                {gd ? <BrandLogo brand="google-drive" size={24} named /> : <Ic n="orb" />}
              </span>
              <span className="as-way-t">
                {/* "Fastest" is a tag on the tile's top edge (auto.css position: absolute), so it never changes the tile's height.
                    It comes after the title in the page, so the button's name starts with what it does: "Add your best fractional clients". */}
                <strong>{gd ? (claimed ? "Add your other clients" : "Add your clients") : claimed ? "Add your other fractional clients" : "Add your best fractional clients"}</strong>
                <span className="m-chip soft sm as-way-chip">Fastest</span>
                {gd ? <span>Pick your client agreements or type names.</span> : <span>Type up to {QUICK_CLIENTS} companies, by name or website.</span>}
              </span>
            </button>
            {(["linkedin", "rn"] as const).map((w) => (
              <Fragment key={w}>
                <button
                  type="button"
                  className={`as-way${way === w ? " on" : ""}`}
                  aria-expanded={w === "rn" && rnHere ? undefined : way === w}
                  aria-haspopup={w === "rn" && rnHere ? "dialog" : undefined}
                  data-rn-found={w === "rn" && rnHere ? "" : undefined}
                  aria-controls={way === w ? "as-way-panel" : undefined}
                  // The Revenue Nomad link found them: the tile opens the review sheet, no link to paste (rnFound).
                  onClick={() => (w === "rn" && rnHere ? (setWay(null), setRnSaid(null), setRnOpen(true)) : (setWay(way === w ? null : w), setLinkSaid(null), setIsYou(null), setLink(w === "rn" ? (me.rnTold ?? "") : ""), setLinkChecked(false)))}
                  disabled={!!busy}
                >
                  <span className="as-way-ic" aria-hidden>
                    <BrandLogo brand={w === "linkedin" ? "linkedin" : "revenue-nomad"} size={24} named />
                  </span>
                  <span className="as-way-t">
                    <strong>{w === "linkedin" ? "Use your LinkedIn profile" : "Use your Revenue Nomad profile"}</strong>
                    <span>{w === "linkedin" ? "Paste your LinkedIn profile link. Merlin finds your past roles." : rnHere ? RN_FOUND_LINE : me.rnPaste ? "Paste your Revenue Nomad profile link. Merlin finds your past clients." : "Paste your Revenue Nomad profile link. Merlin matches your seats."}</span>
                  </span>
                </button>
                {way === w ? (
                  <div className="as-way-panel" id="as-way-panel" data-way={w}>
                    {linkForm(w)}
                  </div>
                ) : null}
              </Fragment>
            ))}
            <button type="button" className="as-way" onClick={() => (setWay(null), setPhase("ai"))} disabled={!!busy}>
              <span className="as-way-ic as-way-pair" aria-hidden>
                <BrandLogo brand="claude" size={20} named />
                <BrandLogo brand="chatgpt" size={20} named />
              </span>
              <span className="as-way-t">
                <strong>Build your ideal client</strong>
                <span>Answer a few questions, or let Claude or ChatGPT draft it.</span>
              </span>
            </button>
          </section>
          {rnSaid ? (
            <p className="m-small as-fine" role="status" data-rn-said>
              {rnSaid}
            </p>
          ) : null}
          <p className="m-small as-fine">Nothing is saved until you say it looks right.</p>
          {rnSheet}
        </main>
      ) : phase === "ai" ? (
        /* C1 (owner, Dec 21, 2026): Ask Claude or ChatGPT first, Connect Claude or ChatGPT second, by hand third. */
        <main className="as-ai as-step">
          {short ? bar("ai") : <SetupBar step={STEP_OF.ai} own={!!me.firstday} />}
          <span className="m-eyebrow forest">{short ? "Claude or ChatGPT" : "Build your ideal client"}</span>
          <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
            {short ? "How do you want to start?" : "How do you want to build it?"}
          </h1>
          <p className="m-lede">You check every part before anything is saved.</p>
          <ChooseBuild busy={!!busy} onAsk={() => setPhase("ask")} onConnect={() => setPhase("connect")} onManual={() => setPhase("manual")} onBack={() => setPhase("start")} />
          {busy ? (
            <p className="as-ai-wait" role="status" aria-live="polite">
              <span className="as-ai-dot" aria-hidden />
              {busy}
            </p>
          ) : null}
        </main>
      ) : phase === "ask" ? (
        /* C2: copy the prompt, paste the answer. The answer is read on this device; nothing is sent or saved. */
        <main className="as-ai as-step">
          {short ? bar("ask") : <SetupBar step={STEP_OF.ask} own={!!me.firstday} />}
          <span className="m-eyebrow forest">{short ? "Claude or ChatGPT" : "Build your ideal client"}</span>
          <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
            Ask Claude or ChatGPT
          </h1>
          <AskPaste
            text={paste}
            plain={short}
            onText={setPaste}
            onBack={() => setPhase("ai")}
            onFill={(p) => {
              setIdeal(pastedOver(idealFrom(me, seatFn), p));
              setFound(p.found);
              setPhase("check");
            }}
          />
        </main>
      ) : phase === "check" || phase === "manual" ? (
        /* C3 (the pasted answer, with its badges) and A1b (by hand): every field, each editable. */
        <main className="as-ai as-step as-ideal">
          {short ? bar(phase) : <SetupBar step={STEP_OF[phase]} own={!!me.firstday} />}
          <span className="m-eyebrow forest">{phase === "check" ? "Check what Merlin found" : "Tell Merlin about your work"}</span>
          <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
            {short ? "Check who you sell to" : phase === "check" ? "Check your ideal client" : "Who is your ideal client?"}
          </h1>
          <p className="m-lede">{phase === "check" ? "Change anything that is wrong. Nothing is saved yet." : "Pick the function you sell, then who you sell to."}</p>
          <IdealForm value={ideal} onChange={setIdeal} found={phase === "check" ? (found ?? []) : undefined} full={phase === "check"} here={here} fit={idealFit} plain={short} />
          {err ? (
            <p className="as-warn" role="alert">
              {err}
            </p>
          ) : null}
          {phase === "check" ? (
            <CheckFoot can={!!ideal.fn && ready} busy={busy} onPasteAgain={() => setPhase("ask")} onNext={toReview} />
          ) : (
            <div className="as-foot as-stick">
              <button type="button" className="as-manual" onClick={() => setPhase("ai")} disabled={!!busy}>
                Back
              </button>
              <button type="button" className="m-btn m-btn-primary" onClick={toReview} disabled={!ideal.fn || !!busy}>
                Next: check and save
              </button>
            </div>
          )}
          {!ideal.fn ? <p className="m-small as-fine">Pick the function you sell to continue.</p> : null}
        </main>
      ) : phase === "slack" ? (
        <SlackStep me={me} act={act} back={slackBack} headRef={headRef} onDone={(to) => void finish(to)} />
      ) : phase === "connect" ? (
        <main className="as-ai as-step">
          {short ? bar("connect") : <SetupBar step={STEP_OF.connect} own={!!me.firstday} />}
          <span className="m-eyebrow forest">{short ? "Claude or ChatGPT" : "Build your ideal client"}</span>
          <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
            {conn?.connected ? `Ask ${conn.app ? appName(conn.app) : "Claude or ChatGPT"} for your draft.` : "Let Claude or ChatGPT draft it."}
          </h1>
          {conn?.connected && conn.already ? (
            <p className="as-ai-done" data-connected="already">
              <Ic n="check" /> Merlin is already connected{conn.app ? ` to ${appName(conn.app)}` : ""}.
            </p>
          ) : null}
          {conn?.connected && conn.app ? null : (
            <div className="as-ai-apps" role="radiogroup" aria-label="The app you use" onKeyDown={radioKeys}>
              {(["claude", "chatgpt"] as const).map((k, i) => (
                <button key={k} type="button" role="radio" aria-checked={aiApp === k} tabIndex={radioTab(i, aiApp === "claude" ? 0 : 1)} className={`as-ai-app${aiApp === k ? " on" : ""}`} onClick={() => setAiApp(k)}>
                  {appName(k)}
                </button>
              ))}
            </div>
          )}
          <ol className="as-ai-steps">
            {conn?.connected && conn.already ? null : conn?.connected ? (
              <li className="as-ai-step done" data-step="connect">
                <strong>
                  <Ic n="check" /> Connected
                </strong>
                <span>Merlin is connected to {appName(conn.app ?? aiApp)}.</span>
              </li>
            ) : (
              <li className="as-ai-step" data-step="connect">
                <strong>Add Merlin to {appName(aiApp)}</strong>
                <code id="as-ai-addr" className="as-ai-addr">
                  {address}
                </code>
                <div className="as-ai-acts">
                  <button type="button" className="m-btn m-btn-primary as-ai-btn" data-copy="address" onClick={() => void copyIt(address, "address", document.getElementById("as-ai-addr"))}>
                    <Ic n={copied === "address" ? "check" : "copy"} /> {copied === "address" ? "Copied" : "Copy address"}
                  </button>
                  <a className="m-btn m-btn-secondary as-ai-btn as-ai-open" data-open="connectors" href={CONNECT_PAGE[aiApp]} target="_blank" rel="noreferrer">
                    Open {appName(aiApp)} <Ic n="arrow" />
                  </a>
                </div>
                <span className="as-ai-how">
                  {aiApp === "claude" ? CLAUDE.oneLine : CHATGPT.oneLine}
                </span>
              </li>
            )}
            <li className={`as-ai-step${conn?.connected ? "" : " later"}`} data-step="prompt" aria-disabled={conn?.connected ? undefined : true}>
              <strong>Ask for your draft</strong>
              {conn?.connected ? (
                <>
                  <p id="as-ai-ask" className="as-ai-ask">
                    {DRAFT_PROMPT}
                  </p>
                  <div className="as-ai-acts">
                    <button type="button" className="m-btn m-btn-primary as-ai-btn" data-copy="prompt" onClick={() => void copyIt(DRAFT_PROMPT, "ask", document.getElementById("as-ai-ask"))}>
                      <Ic n={copied === "ask" ? "check" : "copy"} /> {copied === "ask" ? "Copied" : "Copy message"}
                    </button>
                    <a className="m-btn m-btn-secondary as-ai-btn as-ai-open" data-open="chat" href={NEW_CHAT[conn.app ?? aiApp]} target="_blank" rel="noreferrer">
                      Open a new chat <Ic n="arrow" />
                    </a>
                  </div>
                  <span className="as-ai-how">Paste the message into the new chat and send it.</span>
                </>
              ) : (
                <span className="as-ai-how">Opens here once Merlin is connected.</span>
              )}
            </li>
          </ol>
          <p className="as-ai-wait" role="status" aria-live="polite">
            <span className="as-ai-dot" aria-hidden />
            {busy ??
              (!ready
                ? "Loading Merlin's companies"
                : conn?.connected
                  ? "Waiting for your draft. This page fills in on its own when it arrives."
                  : "Waiting for Merlin to connect. This page moves on by itself.")}
          </p>
          {err ? (
            <p className="as-warn" role="alert">
              {err}
            </p>
          ) : null}
          <div className="as-foot">
            <button type="button" className="as-manual" onClick={backToChoice} disabled={!!busy}>
              Back
            </button>
            <button type="button" className="as-manual" onClick={() => setPhase("manual")} disabled={!!busy}>
              Answer the questions myself
            </button>
          </div>
        </main>
      ) : phase === "quick" && gd ? (
        <DriveClients
          headRef={headRef}
          step={STEP_OF.quick}
          bar={short ? bar("quick") : undefined}
          known={known}
          typed={typedNow}
          text={quickText[0] ?? ""}
          onTyped={(v) => setQuick(v)}
          onText={(t) => setQuickText((x) => (x[0] === t ? x : [t, "", ""]))}
          fn={fnNow}
          onFn={setFn}
          has={!!claimed}
          extra={
            <>
              {linkLine}
              <FoundSeats me={me} act={act} hide={hideBox} beforeClaim={saveHide} onAdd={() => document.querySelector<HTMLInputElement>(".gd-type input")?.focus()} />
              {claimed ? <ClaimedSeats seats={claimed} /> : null}
            </>
          }
          busy={busy}
          ready={ready}
          err={err}
          onBack={() => setPhase("start")}
          onSkip={() => void driveGo([], [])}
          onNext={(found) => {
            const last = typedCompany(quickText[0] ?? "");
            void driveGo(found, [...typedNow, ...(last && last.name.trim().length > 1 ? [last] : [])].slice(0, DRIVE_TYPED));
          }}
        />
      ) : phase === "quick" && me.firstday ? (
        <Questions
          q={asked}
          onQ={toQuestion}
          onBack={() => (asked ? toQuestion(asked - 1) : setPhase("start"))}
          headRef={headRef}
          quick={quick}
          onQuick={(k, v) => setQuick((x) => x.map((old, j) => (j === k ? v : old)))}
          text={quickText}
          onText={(k, t) => setQuickText((x) => (x[k] === t ? x : x.map((old, j) => (j === k ? t : old))))}
          known={known}
          claimed={!!claimed}
          above={
            <>
              {linkLine}
              <FoundSeats me={me} act={act} hide={hideBox} beforeClaim={saveHide} onAdd={() => document.querySelector<HTMLInputElement>(".qs input")?.focus()} />
              {claimed ? <ClaimedSeats seats={claimed} /> : null}
            </>
          }
          fn={fnNow}
          onFn={setFn}
          here={here}
          country={country}
          onCountry={(c) => (setCountry(c), void quickGo())}
          ready={ready}
          busy={busy}
          err={err}
        />
      ) : phase === "quick" ? (
        <main className="as-quick as-step">
          <SetupBar step={STEP_OF.quick} own={!!me.firstday} />
          <span className="m-eyebrow forest">Three quick questions</span>
          <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
            Tell Merlin about your work.
          </h1>
          <p className="m-lede">Merlin finds the companies that fit you.</p>
          {linkLine}
          <fieldset className="as-q">
            <legend>1. What do you do as a fractional?</legend>
            <p className="m-small as-q-help">{seatFn && !fn ? "From the seat you claimed. Change it if it's wrong." : "Pick one."}</p>
            <div className="as-fn-grid" role="radiogroup" aria-label="What you do as a fractional" onKeyDown={radioKeys}>
              {fns.map((f, i) => (
                <button key={f} type="button" role="radio" aria-checked={fnNow === f} tabIndex={radioTab(i, fns.indexOf(fnNow as (typeof fns)[number]))} className={`as-fn${fnNow === f ? " on" : ""}`} onClick={() => setFn(f)}>
                  {f}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="as-q">
            <legend>{claimed ? "2. Your other fractional clients" : "2. Your best fractional clients"}</legend>
            {/* Seats on file under their name: claimed here, or added below. */}
            <FoundSeats me={me} act={act} hide={hideBox} beforeClaim={saveHide} onAdd={() => document.querySelector<HTMLInputElement>(".as-cos input")?.focus()} />
            {claimed ? <ClaimedSeats seats={claimed} /> : null}
            <p className="m-small as-q-help">{claimed ? <>Add up to {QUICK_CLIENTS} more, or leave these empty.</> : <>Add up to {QUICK_CLIENTS}. Start typing a name, or paste a website.</>}</p>
            <div className="as-cos">
              {quick.map((q, k) => (
                <CompanyField
                  key={k}
                  value={q}
                  known={known}
                  label={`Company ${k + 1}`}
                  placeholder={k === 0 && !claimed ? "Like Salesforce or salesforce.com" : "Another company (optional)"}
                  onChange={(v) => setQuick((x) => x.map((old, j) => (j === k ? v : old)))}
                  draft={quickText[k]}
                  onDraft={(t) => setQuickText((x) => (x[k] === t ? x : x.map((old, j) => (j === k ? t : old))))}
                />
              ))}
            </div>
          </fieldset>
          <fieldset className="as-q">
            <legend>3. Where are your clients?</legend>
            <div className="m-chips" role="radiogroup" aria-label="Country" onKeyDown={radioKeys}>
              {[...(here ? [here] : []), ...(here === "United States" ? [] : ["United States"]), ""].map((c, i) => {
                const on = (country ?? here ?? "") === c;
                return (
                  <button key={c || "any"} type="button" role="radio" aria-checked={on} tabIndex={on || (i === 0 && country === null && !here) ? 0 : -1} className={`as-pick${on ? " on" : ""}`} onClick={() => setCountry(c)}>
                    {c || "Anywhere"}
                  </button>
                );
              })}
            </div>
          </fieldset>
          {err ? (
            <p className="as-warn" role="alert">
              {err}
            </p>
          ) : null}
          <div className="as-foot">
            <button type="button" className="as-manual" onClick={() => setPhase("start")} disabled={!!busy}>
              Back
            </button>
            <button type="button" className="m-btn m-btn-primary" onClick={() => void quickGo()} disabled={!fnNow || !anyCo || !!busy || !ready} aria-busy={!!busy} aria-describedby={!busy && ready && (!fnNow || !anyCo) ? "as-quick-why" : undefined}>
              {busy ?? (ready ? "Show me my matches" : "Loading Merlin's companies")}
            </button>
          </div>
          {!busy && ready && (!fnNow || !anyCo) ? (
            <p className="m-small as-fine" id="as-quick-why">
              {!fnNow && !anyCo ? "Pick what you do and add one company to continue." : !fnNow ? "Pick what you do to continue." : "Add one company you have worked with to continue."}
            </p>
          ) : null}
        </main>
      ) : (
        <main className="as-review" data-gd={gd || undefined}>
          <div className="as-rhead">
            <SetupBar step={STEP_OF.review} own={!!me.firstday} />
            <span className="m-eyebrow forest">{foundAny ? "Check what Merlin found" : "Check your details"}</span>
            <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
              {drafts.length ? DRIVE_UI.found(kept.length) : foundAny ? <>Here is what Merlin found, {first}.</> : <>Check your details, {first}.</>}
            </h1>
            <p className="m-lede">{gd ? "Take off anything that is wrong." : "Take off anything that is wrong. Nothing is saved until you say it looks right."}</p>
            {linkLine}
          </div>

          <div className="as-cols">
            <div className="as-main">
              <section className="as-sec" aria-label="Your function">
                <div className="as-sec-h">
                  <h2 className="as-h2">You</h2>
                  {pr.fn && !fnOpen ? (
                    <button type="button" className="as-link" onClick={() => setFnOpen(true)}>
                      Change
                    </button>
                  ) : null}
                </div>
                {pr.fn && !fnOpen ? (
                  <p className="as-you">
                    <strong>{shownTitle(pr)}</strong>
                    {shownTitle(pr).toLowerCase().includes((namedFn(pr.fn) ?? pr.fn).toLowerCase()) ? null : <span className="m-chip forest sm">{pr.fn}</span>}
                    <span className="m-small">{pr.fnFrom === "titles" ? (drafts.some((d) => d.row.title) ? "From your agreements" : "From the titles on file") : pr.fnFrom === "profile" ? "From your profile" : "You chose"}</span>
                  </p>
                ) : (
                  <>
                  <p className="m-small as-q-help">Pick one.</p>
                  <div className="m-chips" role="radiogroup" aria-label="The function you sell" onKeyDown={radioKeys}>
                    {fns.map((f, i) => (
                      <button
                        key={f}
                        type="button"
                        role="radio"
                        aria-checked={pr.fn === f}
                        tabIndex={radioTab(i, fns.indexOf(pr.fn as (typeof fns)[number]))}
                        className={`as-pick${pr.fn === f ? " on" : ""}`}
                        onClick={() => {
                          setFn(f);
                          setFnOpen(false);
                        }}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  </>
                )}
                {/* What their Claude or ChatGPT said about their clients is saved with the rest, so it is checked here too. */}
                {prefWords(pr.prefs).length ? (
                  <span className="m-chips" data-drafted-prefs>
                    {prefWords(pr.prefs).map((x) => (
                      <span key={x.k} className="as-chip">
                        <span className="as-chip-t">
                          <strong>{x.t}</strong>
                          <span>{DRAFT_WHY}</span>
                        </span>
                        <button type="button" aria-label={`Take off: ${x.t}`} onClick={() => setPicks((p) => ({ ...p, prefsOff: [...(p.prefsOff ?? []), x.k] }))}>
                          <Ic n="x" />
                        </button>
                      </span>
                    ))}
                  </span>
                ) : null}
                {needName && kept.length ? <YourName value={nameNow} onChange={(v) => (setNameNow(v), setNameBad(null))} bad={nameBad} /> : null}
                {!pr.fn ? <p className="as-warn">Pick the function you sell. Merlin could not read it from what is on file.</p> : null}
              </section>

              <section className="as-sec" aria-label="Past and current clients">
                <div className="as-sec-h">
                  <h2 className="as-h2">Past and current clients</h2>
                  <span className="m-small">{plural(new Set(kept.map((c) => c.company)).size, "client", "clients")}</span>
                </div>
                {/* Only the name matches seats on file: asked here too. Once proven, the seats join the list below, checked. */}
                {!askedSeats || me.seatAsk?.step === "code" ? (
                  <FoundSeats me={{ seatAsk: me.seatAsk }} act={act} quiet listed="Your seats are in the list. Take off any that aren't yours." onAdd={() => document.querySelector<HTMLInputElement>(".as-review .as-add input")?.focus()} />
                ) : null}
                <ul className="as-clients">
                  {pr.clients.map((c) => {
                    const on = clientOn(c, picks);
                    return (
                      <li key={c.key} className={`as-client${on ? "" : " off"}`}>
                        {gd && !c.locked ? (
                          <CoTile id={c.companyId} name={c.company} site={fileOf(c)?.row.website} s={40} />
                        ) : (
                          <span className="as-tile" aria-hidden>
                            {c.locked ? <Ic n="lock" /> : c.company.replace(/^(A|An) /, "").slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <span className="as-client-t">
                          <strong>{c.locked ? "A locked company" : c.company}</strong>
                          <span>{clientLine(c, fmtMonth)}</span>
                          <span className="m-small">
                            {on ? (fileOf(c) ? null : c.note) : c.kind === "found" || c.kind === "yours" ? "Not yours: your name comes off it." : "Left out."}
                            {c.checking ? <span className="m-chip gold sm as-wait">Being checked</span> : null}
                            {on && c.mayWait ? <span className="m-chip gold sm as-wait">Waits for a check</span> : null}
                          </span>
                          {on && rowErr[c.key] ? (
                            <span className="as-warn" role="alert" data-client-error>
                              {rowErr[c.key]}
                            </span>
                          ) : null}
                          {c.locked ? (
                            <>
                              {c.facts ? <span className="m-small">{c.facts}</span> : null}
                              <form
                                className="as-name"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  void reveal(c);
                                }}
                              >
                                <input type="text" className="as-input" value={nameQ[c.key] ?? ""} maxLength={80} placeholder="Type its name or website to show it" aria-label={`Type the name or website of ${c.company} to show it`} onChange={(e) => setNameQ((x) => ({ ...x, [c.key]: e.target.value }))} />
                                <button type="submit" className="m-btn m-btn-secondary m-btn-sm" disabled={(nameQ[c.key] ?? "").trim().length < 2 || !!busy}>
                                  Show
                                </button>
                              </form>
                              {nameErr[c.key] ? (
                                <span className="as-warn" role="alert">
                                  {nameErr[c.key]}
                                </span>
                              ) : null}
                            </>
                          ) : null}
                        </span>
                        {gd ? <span className="as-client-pay">{on ? fileOf(c)?.pays : null}</span> : null}
                        {c.checking ? null : (
                          <button type="button" className="as-x" aria-pressed={!on} aria-label={on ? `Take off ${c.company}` : `Put back ${c.company}`} onClick={() => toggleClient(c)}>
                            {on ? <Ic n="x" /> : "Put back"}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {pr.clients.some((c) => c.locked) ? <p className="m-small">{NAME_RULE}</p> : null}
                <div className="as-add">
                  <span className="m-small">Missing one? Add it here.</span>
                  <CompanyField value={addCo} known={known} label="Add a company you worked with" placeholder="Start typing a company or its website" onChange={(v) => (v ? void addClient(v) : setAddCo(null))} />
                </div>
                {pr.clients.length && pr.clients.every((c) => c.own) ? null : hideBox}
              </section>

              <section className="as-sec" aria-label="Your ideal client">
                <div className="as-sec-h">
                  <h2 className="as-h2">Your ideal client</h2>
                  {gd && pr.chips.length && !icpOpen ? (
                    <button type="button" className="as-link" onClick={() => setIcpOpen(true)} aria-label="Change your ideal client">
                      Change
                    </button>
                  ) : (
                    <span className="m-small">{pr.chips.some((c) => c.from.length) ? "Learned from your clients" : "A starting point"}</span>
                  )}
                </div>
                {gd && pr.chips.length && !icpOpen ? (
                  <p className="gd-one">{pr.chips.map((c, i) => <Fragment key={c.v}>{i ? " · " : ""}<span>{c.v}</span></Fragment>)}</p>
                ) : pr.chips.length ? (
                  <div className="as-crit">
                    {ICP_KEYS.filter((k) => pr.chips.some((c) => c.k === k)).map((k) => (
                      <div key={k} className="as-crit-row">
                        <span className="as-crit-k">{ICP_WORDS[k].label}</span>
                        <span className="m-chips">
                          {pr.chips
                            .filter((c) => c.k === k)
                            .map((c) => (
                              <span key={chipKey(c)} className="as-chip">
                                <span className="as-chip-t">
                                  <strong>{c.v}</strong>
                                  <span>{c.why}</span>
                                </span>
                                <button type="button" aria-label={`Take off ${ICP_WORDS[k].label}: ${c.v}`} onClick={() => dropChip(chipKey(c))}>
                                  <Ic n="x" />
                                </button>
                              </span>
                            ))}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="m-small">Nothing on file to learn from yet, so every company counts. Add it any time in Settings.</p>
                )}
                {picks.chipsOff?.length ? (
                  <button type="button" className="as-link" onClick={() => setPicks((p) => ({ ...p, chipsOff: [] }))}>
                    Put back what I took off
                  </button>
                ) : null}
              </section>

              {pr.fn && (!gd || icpOpen || pr.before.answered) ? (
                <section className="as-sec" aria-label="Who is usually hired before you">
                  <div className="as-sec-h">
                    <h2 className="as-h2">Usually hired before you</h2>
                    <span className="m-small">
                      {pr.before.answered || !pr.before.suggested.length ? pr.before.why || "Not answered" : `Merlin suggests ${andList(pr.before.suggested)}`}. Pick up to {BEFORE_MAX}.
                    </span>
                  </div>
                  <div className="m-chips">
                    {[...new Set([...pr.before.picks, ...pr.before.suggested, ...order.order])].map((f) => {
                      const on = pr.before.picks.includes(f);
                      return (
                        <button
                          key={f}
                          type="button"
                          aria-pressed={on}
                          className={`as-pick${on ? " on" : ""}`}
                          onClick={() => {
                            const t = tapBefore(pr.before.picks, f);
                            setBeforeFull(t.full);
                            if (!t.full) setPicks((p) => ({ ...p, before: t.next }));
                          }}
                        >
                          {f}
                        </button>
                      );
                    })}
                    <button type="button" aria-pressed={pr.before.answered && !pr.before.picks.length} className={`as-pick${pr.before.answered && !pr.before.picks.length ? " on" : ""}`} onClick={() => (setBeforeFull(false), setPicks((p) => ({ ...p, before: [] })))}>
                      Not sure
                    </button>
                  </div>
                  {beforeFull ? (
                    <p className="m-small as-full" role="status">
                      {BEFORE_FULL_SAY}
                    </p>
                  ) : null}
                  <HowThis>Merlin watches for these hires, because a company that just made one often needs you next.</HowThis>
                </section>
              ) : null}
            </div>

            <aside className="as-side" aria-label="What you get">
              <section className="as-preview m-tabbed" aria-live="polite">
                <span className="m-eyebrow tab gold">
                  <Ic n="orb" />
                  Crystal Ball preview
                </span>
                <p className="as-big">
                  {(pv ? previewLines(pv, icpParts(icpOfChips(pr.chips))) : ["Counting the companies that fit"]).map((line) => (
                    <span key={line} className="as-line">
                      {line}{" "}
                    </span>
                  ))}
                </p>
                {pv ? (
                  <ul className="as-gets">
                    {pv.outside && !pv.hiring && pv.match > 0 ? (
                      <li>
                        <strong className="m-num">{pv.outside.toLocaleString("en-US")}</strong> {pv.outside === 1 ? "company outside your ideal client is" : "companies outside your ideal client are"} hiring
                      </li>
                    ) : null}
                    {pv.view && pv.view.n && (pv.hiring > 0 || pv.match > 0) ? (
                      <li>
                        Your first saved view: {signsWords(pr.fn)} (<span className="m-num">{pv.view.n.toLocaleString("en-US")}</span>)
                      </li>
                    ) : null}
                    {pv.like ? (
                      <li>
                        <strong className="m-num">{pv.like.toLocaleString("en-US")}</strong> like your past clients, saved as a list
                      </li>
                    ) : null}
                  </ul>
                ) : null}
              </section>
              {signed && drafts.length ? (
                <section className="gd-c">
                  <SignedBars s={signed} />
                  {signed.drop ? <p className="gd-drop">{DRIVE_UI.drop(signed.drop)}</p> : null}
                </section>
              ) : null}
              {err ? (
                <p className="as-warn" role="alert" data-finish-error>
                  {err}
                </p>
              ) : null}
              {notes.map((n) => (
                <p key={n} className="m-small">
                  {n}
                </p>
              ))}
              <div className="as-fineprint">
                {trialAhead && me.firstday ? (
                  <p className="m-small">Your {plan?.founding ? FOUNDING_TRIAL_DAYS : TRIAL_DAYS}-day trial starts after your first unlock.</p>
                ) : gd && trialAhead ? (
                  <p className="m-small">Starts your {plan?.founding ? FOUNDING_TRIAL_DAYS : TRIAL_DAYS}-day trial. No card.</p>
                ) : trialAhead ? (
                  <p className="m-small">
                    {trialWords(plan?.founding ? FOUNDING_TRIAL_DAYS : TRIAL_DAYS)} starts when you confirm, no card. {TRIAL_RULE}
                  </p>
                ) : null}
                {gd ? null : <p className="m-small">{me.firstday ? null : `Next: Connect Slack, step ${STEP_OF.slack} of ${PATH_OF}. `}Change any of this later in Settings.</p>}
              </div>
              <div className="as-act">
                <button type="button" className="m-btn m-btn-primary as-go" onClick={() => void confirm()} disabled={!!busy || !pr.fn || !ready} aria-busy={!!busy}>
                  {busy ?? "Looks right"}
                </button>
              </div>
            </aside>
          </div>
        </main>
      )}
    </div>
  );
}
