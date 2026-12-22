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
 *   Use my profile  with RN_RN_ONE on (Me.rnOne) and their Revenue Nomad profile found: one screen before the four ways,
 *            one tap, then "Your Merlin is ready." (RnOne.tsx, useMine below). The lookup never holds the four ways up: a
 *            slow one, an error or a limit leaves them as they are.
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
import { fmtMonth, post, type Act, type View } from "../ui/shared";
import { FUNCTIONS } from "@/lib/tableFields";
import type { CompanyRec } from "@/lib/tableTypes";
import { ICP_KEYS, ICP_WORDS } from "@/lib/idealClient";
import { deriveAll, namedFn } from "@/app/post/model";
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
import { BEFORE_FULL_SAY, BEFORE_MAX, beforeOrder, tapBefore } from "./firstView";
import { localCountry, type OnboardingProps } from "./types";
import { SetupBar } from "@/app/post/ui3/PathBar";
import { PATH_OF } from "@/app/post/journey";
import { AskPaste, CheckFoot, ChooseBuild, EMPTY_IDEAL, IdealForm, type IdealValue } from "./AskApp";
import { pastedProfile, type PasteField } from "@/lib/icpPaste";
import { targetFits } from "@/lib/marketFunnel";
import { coFitFacts } from "@/app/post/model";
import { SlackStep } from "./SlackStep";
import { AccountMenu } from "./setupParts";
import { RN_FOUND_LINE, RnSheet, call, rnFound, useRnLink } from "@/app/post/rnlink/RnLink";
import { RN_ONE } from "@/lib/rnlink/model";
import { RnAsk, RnHello, RnReady, type RnAdded } from "./RnOne";
import {
  NAME_RULE, QUICK_CLIENTS, signsWords, startDraft, startFromDraft, auditPreview, previewLine, icpParts, icpOfChips, auditProposal, chipKey, cleanRoles, clientOn, coKey, confirmPlan, linkName, looksLikeSite, shownTitle, whenWords,
  oneProposal, type Proposal,
  type AuditPicks, type ClientPick, type RoleRow,
  type AuditInput,
} from "./audit";

/**
 * One path, one counter (app/post/journey.ts, Step 1 of 11 to Step 4 of 11): "start" is step 1; "ai" (Build your ideal
 * client's choice, C1), "ask" (copy the prompt and paste the answer, C2), "connect" (Connect Claude or ChatGPT), "manual"
 * (Answer the questions myself, A1b) and "quick" (three questions) are step 2; "check" (C3) and "review" are step 3; "slack"
 * (Connect Slack, S1 and S2) is step 4.
 */
type Phase = "start" | "ai" | "ask" | "connect" | "manual" | "quick" | "check" | "review" | "slack" | "rnask" | "rnready";
const STEP_OF: Record<Phase, number> = { start: 1, ai: 2, ask: 2, connect: 2, manual: 2, quick: 2, check: 3, review: 3, slack: 4, rnask: 3, rnready: 3 };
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
  /** Answer the questions myself, or the pasted answer: every field, and which ones the answer gave. */
  ideal?: IdealValue;
  found?: PasteField[] | null;
  paste?: string;
  /** The title the member gave on those screens. */
  title?: string | null;
  /** The ideal client came from Answer the questions myself: the review adds nothing to it. */
  byHand?: boolean;
  /** Set up by hand was tapped on "Your Revenue Nomad profile is here": a reload doesn't ask again (its tile still opens it). */
  rnNo?: boolean;
}
/** A profile found within this long of set-up opening takes the first screen; a later one only changes its tile, never the page under a member's finger. */
const RN_HELLO_MS = 6000;
/** How long Use my profile waits for the table to hold the seats it added, before going on without them. */
const RN_TABLE_MS = 12_000;
const KEY = "tp_auto";
/** The set-up screen a history entry holds, and how many set-up entries sit above the start's. */
const AS_PHASE = "asPhase";
const AS_DEPTH = "asDepth";
const PHASES: readonly unknown[] = ["start", "ai", "ask", "connect", "manual", "quick", "check", "review", "slack", "rnask"];
/** Back from Slack (?setupSlack=connected, denied, failed or off), or Home's step 4 (?setup=slack): set-up opens on step 4. */
function slackReturn(): string | null {
  try {
    const u = new URL(window.location.href);
    const out = u.searchParams.get("setupSlack") ?? (u.searchParams.get("setup") === "slack" ? "open" : null);
    if (!out) return null;
    u.searchParams.delete("setupSlack");
    if (u.searchParams.get("setup") === "slack") u.searchParams.delete("setup");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    return /^(connected|confirm|denied|failed|off|open)$/.test(out) ? out : "open";
  } catch {
    return null;
  }
}

const asDepth = () => Math.max(0, Number(window.history.state?.[AS_DEPTH]) || 0);
// Kept on this device (not just this tab), so Not now keeps where the member was for Finish set-up.
function readKept(id: string): Kept | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || sessionStorage.getItem(KEY) || "null");
    return s && s.id === id ? s : null;
  } catch {
    return null;
  }
}
function writeKept(k: Kept | null) {
  try {
    if (k) localStorage.setItem(KEY, JSON.stringify(k));
    else (localStorage.removeItem(KEY), sessionStorage.removeItem(KEY));
  } catch {}
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** Every function on the platform, each with its own button (CLAUDE.md: show every choice that exists). */
const fns = FUNCTIONS;
/** Companies found by name for this page, at most this many lookups a run (each is one of the day's finds). */
const FIND_MAX = 8;

export { LINK_SHAPE, LINK_NOT_LINKEDIN, LINK_NOT_RN, linkShaped, linkSay } from "./profileLink";
import { linkSay } from "./profileLink";

export default function AutoSetup({ view, act, onDone, onSkip, viewReady = true, signOut, onHold }: OnboardingProps) {
  const me = view.me!;
  const first = (me.name || "").trim().split(/\s+/)[0] || "there";
  /** Back from Slack's page, or Home's step 4: set-up opens there, the rest of set-up already saved. */
  const [slackBack] = useState<string | null>(() => (typeof window === "undefined" ? null : slackReturn()));
  const [init] = useState<Kept | null>(() => {
    if (slackBack) return { id: me.id, phase: "slack", roles: [], link: "", fn: null, country: null, picks: {}, hide: !!me.nameHidden };
    const kept = readKept(me.id);
    if (kept) return kept;
    // Nothing kept in this browser (another device, or its storage was cleared): what they told Merlin before Not now.
    const d = startFromDraft(me.draft);
    return d ? { id: me.id, phase: "quick", roles: [], link: "", fn: d.fn, country: d.country, picks: {}, hide: !!me.nameHidden, quick: [0, 1, 2].map((k) => typedCompany(d.companies[k] ?? "")), quickText: ["", "", ""] } : null;
  });
  const [phase, setScreen] = useState<Phase>(init?.phase ?? "start");
  /*
   * History (owner audit 2026-12-04): each screen past "Pick one way to start" is a history entry, so the phone's back
   * gesture and the browser's Back step back to the start instead of leaving Merlin. A reload that resumes past the
   * start gets the start's entry under it. The entries come back off before the app opens (rewind), so Back in the
   * app never lands on a set-up screen.
   */
  const rewinding = useRef(false);
  useEffect(() => {
    const st = window.history.state ?? {};
    const p0 = init?.phase ?? "start";
    window.history.replaceState({ ...st, [AS_PHASE]: "start", [AS_DEPTH]: 0 }, "");
    if (p0 !== "start") window.history.pushState({ ...st, [AS_PHASE]: p0, [AS_DEPTH]: 1 }, "");
    const onPop = (e: PopStateEvent) => {
      if (rewinding.current) return;
      const p = e.state?.[AS_PHASE];
      setScreen(PHASES.includes(p) ? (p as Phase) : "start");
    };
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
    if (next !== "start") window.history.pushState({ ...(window.history.state ?? {}), [AS_PHASE]: next, [AS_DEPTH]: depth + 1 }, "");
    setScreen(next);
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
  const [rnw, setRnw] = useRnLink(!!me.rnLink, me.id);
  const [rnOpen, setRnOpen] = useState(false);
  const [rnSaid, setRnSaid] = useState<string | null>(null);
  const rnHere = rnFound(rnw);
  // One system with Revenue Nomad (Me.rnOne): the found profile takes the first screen, unless the member has begun.
  const one = me.rnOne && rnw?.status === "found" ? (rnw.one ?? null) : null;
  const [opened] = useState(() => Date.now());
  const [hi, setHi] = useState<boolean | null>(init?.rnNo ? false : null);
  const hello = phase === "start" && !!one && hi === true;
  const [added, setAdded] = useState<RnAdded | null>(null);
  /** The link field was left (or Set it up was asked) with a link that isn't a web address: said under it. */
  const [linkChecked, setLinkChecked] = useState(false);
  const linkProblem = linkSay(way, link);
  const linkBad = !!linkProblem;
  const [fn, setFn] = useState<string | null>(init?.fn ?? null);
  const [country, setCountry] = useState<string | null>(init ? init.country : null);
  const [picks, setPicks] = useState<AuditPicks>(init?.picks ?? {});
  const [hide, setHide] = useState(init?.hide ?? !!me.nameHidden);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [fnOpen, setFnOpen] = useState(false);
  /** A tap past the limit on "Usually hired before you": said at once, in words. */
  const [beforeFull, setBeforeFull] = useState(false);
  const [quick, setQuick] = useState<(CompanyValue | null)[]>(() => [0, 1, 2].map((k) => init?.quick?.[k] ?? null));
  /** The words in each company box that are not a pick yet: kept with the picks, and taken as typed on Continue. */
  const [quickText, setQuickText] = useState<string[]>(() => [0, 1, 2].map((k) => (typeof init?.quickText?.[k] === "string" ? init.quickText[k] : "")));
  /** What the member's own AI app drafted (set_up_my_merlin): its ideal client and preferences, shown on the review. */
  const [drafted, setDrafted] = useState<AuditInput["drafted"]>(init?.drafted ?? null);
  /** Answer the questions myself (A1b) and the pasted answer's check (C3): every field, nothing saved until Looks right. */
  const [ideal, setIdeal] = useState<IdealValue>(init?.ideal ?? EMPTY_IDEAL);
  const [found, setFound] = useState<PasteField[] | null>(init?.found ?? null);
  const [paste, setPaste] = useState(init?.paste ?? "");
  const [title, setTitle] = useState<string | null>(init?.title ?? null);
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
  const headRef = useRef<HTMLHeadingElement>(null);

  const infos = useMemo(() => deriveAll(view.companies), [view.companies]);
  /** The companies the member can see, for the company fields' suggestions. */
  const known = useMemo(() => infos.filter((i) => !i.c.hidden && i.c.name).map((i) => ({ name: i.c.name, domain: i.domain })), [infos]);
  const ready = viewReady && view.companies.length > 0;
  const here = useMemo(() => localCountry(), []);
  const input = useMemo<AuditInput>(
    () => ({ fn, roles, named, link, country: country ?? here, drafted, title, ...(byHand ? { stated: true, draftWhy: "You chose" } : {}) }),
    [fn, roles, named, link, country, here, drafted, title, byHand],
  );
  /** "926 companies fit your ideal client" on A1b and C3: the funnel's own first number (lib/marketFunnel.ts). */
  const idealFit = useMemo(() => {
    if (!ready || (phase !== "manual" && phase !== "check")) return null;
    const icp = pastedProfile(ideal).icp;
    return infos.filter((i) => targetFits(icp, coFitFacts(i.c))).length;
  }, [ready, phase, ideal, infos]);
  const pr = useMemo(() => auditProposal(infos, me, input, picks), [infos, me, input, picks]);
  const pv = useMemo(() => (ready && phase === "review" ? auditPreview(infos, me, pr, picks) : null), [ready, phase, infos, me, pr, picks]);
  const order = useMemo(() => beforeOrder(infos, pr.fn), [infos, pr.fn]);

  useEffect(() => {
    // Revenue Nomad's screens are never kept: a reload asks again, unless they chose Set up by hand.
    const rn = { ...(phase === "rnask" || phase === "rnready" ? { phase: "start" as const } : {}), rnNo: hi === false && !!one ? true : init?.rnNo && hi !== true };
    writeKept({ id: me.id, phase, roles, link, fn, country, picks, hide, drafted, quick, quickText, ideal, found, paste, title, byHand, ...rn });
  }, [me.id, phase, roles, link, fn, country, picks, hide, drafted, quick, quickText, ideal, found, paste, title, byHand, hi, one, init]);
  useEffect(() => {
    headRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [phase, hello]);
  useEffect(() => {
    if (one && hi === null) setHi(phase === "start" && !way && !busy && Date.now() - opened < RN_HELLO_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!one, hi]);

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
    onSkip?.();
    // What they gave so far goes to the server too, so Finish set-up shows it in any browser (this one keeps the whole screen).
    const draft = startDraft({ fn, country, companies: [...quick.map((q, k) => q?.name ?? quickText[k] ?? ""), ...roles.map((r) => r.company)] });
    if (draft) await post({ action: { type: "onboardDraft", draft } });
    const done = await act({ type: "profile", setupLater: true }, { quiet: true });
    if (!done.ok) {
      setBusy(null);
      setErr(done.message || "That didn't save. Try again.");
      return;
    }
    await rewind();
    await onDone();
  };
  /** A profile link: look at what is on file under the name in it. */
  const run = async () => {
    if (linkSay(way, link)) {
      setLinkChecked(true);
      document.querySelector<HTMLInputElement>(".as-way-form input[type=url]")?.focus();
      return;
    }
    setErr(null);
    setBusy("Reading what Merlin has on file");
    const found: RoleRow[] = [];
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
    setPhase(p.empty ? "quick" : "review");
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
  const anyCo = quick.some(Boolean) || quickText.some((t) => t.trim().length > 1);
  const quickGo = async () => {
    setErr(null);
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

  /**
   * The AI screen (owner decision 2026-12-03): the member connects Merlin to the AI app they use, and it drafts
   * their set-up (lib/setupDraft.ts). This page asks for the draft every few seconds and opens the review with it.
   * Nothing is saved until "Looks right", the same as every other way in.
   */
  const applyDraft = async (d: SetupDraft) => {
    setErr(null);
    setBusy("Your draft is here. Opening it");
    if (d.fn) setFn(d.fn);
    setDrafted({ icp: d.icp, clientCount: d.clientCount, looking: d.looking });
    if (d.before.length) setPicks((p) => ({ ...p, before: d.before }));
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
  const toggleClient = (c: ClientPick) => setPicks((p) => ({ ...p, sel: { ...p.sel, [c.key]: !clientOn(c, p) } }));
  const dropChip = (k: string) => setPicks((p) => ({ ...p, chipsOff: [...(p.chipsOff ?? []), k] }));
  const kept = pr.clients.filter((c) => clientOn(c, picks));

  /** Answer the questions myself, then "Next: check and save": the review (step 3) with every answer, nothing added to it. */
  const toReview = () => {
    const p = pastedProfile(ideal);
    setFn(p.function || null);
    setTitle(p.title || null);
    setDrafted({ icp: p.icp, clientCount: null, looking: null });
    setPicks((x) => ({ ...x, before: p.before, chipsOff: [] }));
    setByHand(true);
    setPhase("review");
  };
  /** The pasted answer checked (C3): the same answers as the review would send, saved on "Looks right". */
  const pastedInput = (): { input: AuditInput; picks: AuditPicks } => {
    const p = pastedProfile(ideal);
    return { input: { ...input, fn: p.function || null, title: p.title || null, drafted: { icp: p.icp, clientCount: null, looking: null }, stated: true, draftWhy: "From your answer" }, picks: { before: p.before } };
  };

  /**
   * "Looks right": the seats by the rules they already have, the lists, then the profile, which ends set-up. Then step 4,
   * Connect Slack, on the same counter (Root holds set-up on screen through onHold). `over`: the pasted answer's check (C3).
   */
  const confirm = async (over?: { input: AuditInput; picks: AuditPicks } | { one: Proposal; picks: AuditPicks; infos: typeof infos; me: typeof me }) => {
    // Use my profile (`one`): the proposal is worked out on the table as it is after the tap, and its seats are in already.
    const viaOne = !!over && "one" in over;
    const p0 = over ? (viaOne ? over.one : auditProposal(infos, me, over.input, over.picks)) : pr;
    const pk = over?.picks ?? picks;
    if (busy || !p0.fn) return false;
    setErr(null);
    setBusy(RN_ONE.using);
    const plan = viaOne ? confirmPlan(over.infos, over.me, p0, pk) : confirmPlan(infos, me, p0, pk);
    const said: string[] = [];
    for (const a of viaOne ? [] : plan.seats) {
      const r = await act(a as Parameters<Act>[0], { quiet: true, silentError: true });
      if (!r.ok && r.message) said.push(r.message);
      else if (a.type === "claimSeat" && /check|wait|confirm/i.test(r.message ?? "")) said.push(r.message!);
    }
    if (plan.like) await act(plan.like as Parameters<Act>[0], { quiet: true, silentError: true });
    const fv = plan.firstView ? await act(plan.firstView as Parameters<Act>[0], { quiet: true, silentError: true }) : null;
    onSkip?.();
    // Step 4 is still set-up's screen: the member reads as onboarded once the profile is in, and set-up stays up (Root).
    onHold?.();
    // Set-up finished: a Not now before it is over (Me.setupLater), and its kept answers go.
    const fvId = fv?.ok && fv.id ? fv.id : null;
    let done = await act({ ...plan.profile(fvId), setupLater: false } as Parameters<Act>[0], { quiet: true, silentError: true });
    // The first saved view is a nicety, never a gate: a refusal over it finishes without it.
    if (!done.ok && fvId) done = await act({ ...plan.profile(null), setupLater: false } as Parameters<Act>[0], { quiet: true, silentError: true });
    if (!done.ok) {
      setBusy(null);
      setErr(done.message || "Merlin couldn't save your answers, so Home didn't open. Check your connection and try again.");
      setNotes(said);
      // Said where the member is looking: the words sit just above Looks right.
      requestAnimationFrame(() => document.querySelector(".as-warn")?.scrollIntoView({ block: "center" }));
      return false;
    }
    if (hide !== !!me.nameHidden) await act({ type: "settings", nameHidden: hide }, { quiet: true, silentError: true });
    await act({ type: "settings", stripOff: "whatsnew" }, { quiet: true, silentError: true });
    if (!p0.chips.length)
      try {
        sessionStorage.setItem(ICP_SKIPPED, "1");
      } catch {}
    if (viaOne) return true;
    setBusy(null);
    setNotes(said);
    setPhase("slack");
    return true;
  };
  /** The table and the member as they are now, for the steps of one tap (a re-render lands between them). */
  const live = useRef({ infos, me, ready });
  live.current = { infos, me, ready };
  /** What the tap brought in, kept for a second try after a dropped connection. */
  const used = useRef<{ r: NonNullable<NonNullable<Awaited<ReturnType<typeof call>>>["used"]>; had: string | null } | null>(null);
  /**
   * Use my profile: the seats, the function, the line, the rate and the badge on the server (lib/rnlink rnUse), then the rest
   * of set-up by its own steps (the ideal client, the first view, the profile, which starts the trial), then the results as
   * drafts in Evidence Bank. Only the function is ever asked for, and only when nothing says it.
   */
  const useMine = async (picked?: string) => {
    if (busy) return;
    setErr(null);
    setBusy(RN_ONE.using);
    if (!used.current) {
      const had = me.function ?? null;
      const j = await call({ op: "use", who: me.id });
      if (!j?.used) {
        setBusy(null);
        return setErr(j?.error ?? "That didn't go through. Try again.");
      }
      used.current = { r: j.used, had };
      const want = j.used.ids;
      const t0 = Date.now();
      for (let asked = 0; Date.now() - t0 < RN_TABLE_MS; ) {
        const have = new Set(live.current.infos.flatMap((i) => i.c.engagements.filter((e) => e.yours).map((e) => e.id)));
        if (live.current.ready && want.every((id) => have.has(id))) break;
        if (Date.now() - asked > 4000) {
          asked = Date.now();
          window.dispatchEvent(new Event("merlin:table-owed"));
        }
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    const { r, had } = used.current;
    const now = live.current;
    const { pr: p, picks: pk } = oneProposal(now.infos, now.me, { fn: picked ?? r.fn, country: here, icp: r.icp });
    if (!p.fn) {
      setBusy(null);
      return setPhase("rnask");
    }
    if (!(await confirm({ one: p, picks: pk, infos: now.infos, me: now.me }))) return;
    const res = await call({ op: "results", who: me.id });
    setAdded({ clients: r.clients, icp: icpOfChips(p.chips), rate: r.rate, badge: r.badge, results: res?.results ?? 0, fn: had ? null : p.fn, line: r.line, notes: r.notes });
    setBusy(null);
    setScreen("rnready");
  };
  /** Step 4 done (Slack connected, the email chosen) or put off: set-up's entries come off history and Home opens. */
  const finish = async (to?: string) => {
    writeKept(null);
    await rewind();
    if (to) window.history.replaceState(window.history.state, "", to);
    await onDone();
  };

  // Who invited them, once Me.arrive is here (RN_LANDING, agent-landing): the second link on the last screen.
  const more = (me as typeof me & { arrive?: { more?: { href: string; label: string } } }).arrive?.more ?? null;

  const address = `${typeof window === "undefined" ? "" : window.location.origin}/api/mcp`;
  const linkWho = linkName(link);
  const plan = me.plan;
  /** The trial starts when set-up ends (billing live, no trial yet): said before they confirm. */
  const trialAhead = !!plan && (plan.name === "trial" || (plan.name === "free" && !plan.hadTrial));
  const invited = me.invitedBy ? invitedParts(me.invitedBy.first, me.invitedBy.both, REFERRAL_BONUS) : null;

  return (
    <div className="ui3 u3 as" data-skin={SKIN_ATTR}>
      <header className="as-top">
        <BrandMark height={28} />
        <span className="as-top-r">
          {/* Step 4 (Connect Slack) comes after set-up is saved: no Not now there, only Slack or the email (mockup S1). */}
          {phase === "slack" || phase === "rnready" || hello ? null : (
            <button type="button" className="as-later" onClick={() => void notNow()} disabled={!!busy} title="Look around first. Your answers so far are kept, and Home has Finish set-up.">
              Not now
            </button>
          )}
          <AccountMenu name={me.name} email={me.email} signOut={signOut} id={me.id} pic={me.picture} />
        </span>
      </header>

      {hello ? (
        <RnHello
          first={first}
          name={me.name}
          one={one!}
          trial={trialAhead ? `${trialWords(plan?.founding ? FOUNDING_TRIAL_DAYS : TRIAL_DAYS)} starts when you tap Use my profile, no card. ${TRIAL_RULE}` : null}
          busy={busy}
          err={err}
          headRef={headRef}
          onUse={() => void useMine()}
          onHand={() => (setErr(null), setHi(false))}
        />
      ) : phase === "rnask" ? (
        <RnAsk busy={busy} err={err} headRef={headRef} onPick={(f) => void useMine(f)} onBack={() => setPhase("start")} />
      ) : phase === "rnready" && added ? (
        <RnReady added={added} busy={!!busy} headRef={headRef} onGo={() => void finish()} onChange={() => void finish("/?p=settings&sec=profile")} more={more ? { label: more.label, go: () => void finish(more.href) } : null} />
      ) : phase === "start" || phase === "rnready" ? (
        <main className="as-start">
          <div className="as-hero">
            <div className="as-hero-t">
              <SetupBar step={1} />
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
            </div>
            <Art name="trailhead" className="as-art" />
          </div>
          {/* Four ways in (owner, 2026-12-03): the clients, a profile link Merlin reads the name from, or by hand. No file.
              Four tiles of one size (owner, 2026-12-18): same padding, the icon in one place, a one-line title, one short line. A profile
              way opens its link box in a panel under its own row (a phone: right under the tile), so the tiles never change size. */}
          <section className="as-ways" aria-label="How to start">
            <button type="button" className="as-way as-way-top" onClick={() => (setWay(null), setPhase("quick"))} disabled={!!busy}>
              <span className="as-way-ic" aria-hidden>
                <Ic n="building" />
              </span>
              <span className="as-way-t">
                {/* "Fastest" is a tag on the tile's top edge (auto.css position: absolute), so it never changes the tile's height.
                    It comes after the title in the page, so the button's name starts with what it does: "Add your best fractional clients". */}
                <strong>Add your best fractional clients</strong>
                <span className="m-chip soft sm as-way-chip">Fastest</span>
                <span>Type up to {QUICK_CLIENTS} companies, by name or website.</span>
              </span>
            </button>
            {(["linkedin", "rn"] as const).map((w) => (
              <Fragment key={w}>
                <button
                  type="button"
                  className={`as-way${way === w ? " on" : ""}`}
                  aria-expanded={w === "rn" && (rnHere || one) ? undefined : way === w}
                  aria-haspopup={w === "rn" && rnHere && !one ? "dialog" : undefined}
                  data-rn-found={w === "rn" && (rnHere || one) ? "" : undefined}
                  aria-controls={way === w ? "as-way-panel" : undefined}
                  // The Revenue Nomad link found them: the tile opens the review sheet, no link to paste (rnFound).
                  onClick={() => (w === "rn" && one ? (setWay(null), setHi(true)) : w === "rn" && rnHere ? (setWay(null), setRnSaid(null), setRnOpen(true)) : (setWay(way === w ? null : w), setLink(""), setLinkChecked(false)))}
                  disabled={!!busy}
                >
                  <span className="as-way-ic" aria-hidden>
                    <BrandLogo brand={w === "linkedin" ? "linkedin" : "revenue-nomad"} size={24} named />
                  </span>
                  <span className="as-way-t">
                    <strong>{w === "linkedin" ? "Use your LinkedIn profile" : "Use your Revenue Nomad profile"}</strong>
                    <span>{w === "linkedin" ? "Paste your LinkedIn profile link. Merlin finds your seats on file." : one ? RN_ONE.tile : rnHere ? RN_FOUND_LINE : "Paste your Revenue Nomad profile link. Merlin matches your seats."}</span>
                  </span>
                </button>
                {way === w ? (
                  <div className="as-way-panel" id="as-way-panel" data-way={w}>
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
                          placeholder={w === "linkedin" ? "linkedin.com/in/your-name" : "revenuenomad.com/your-name"}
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
          {rnOpen && rnHere ? (
            <RnSheet
              wire={rnw}
              onClose={() => setRnOpen(false)}
              onDone={(next, message) => {
                setRnw(next);
                setRnOpen(false);
                setRnSaid(message || null);
              }}
            />
          ) : null}
        </main>
      ) : phase === "ai" ? (
        /* C1 (owner, Dec 21, 2026): Ask Claude or ChatGPT first, Connect Claude or ChatGPT second, by hand third. */
        <main className="as-ai as-step">
          <SetupBar step={STEP_OF.ai} />
          <span className="m-eyebrow forest">Build your ideal client</span>
          <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
            How do you want to build it?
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
          <SetupBar step={STEP_OF.ask} />
          <span className="m-eyebrow forest">Build your ideal client</span>
          <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
            Ask Claude or ChatGPT
          </h1>
          <AskPaste
            text={paste}
            onText={setPaste}
            onBack={() => setPhase("ai")}
            onFill={(p) => {
              const { found: f, ...v } = p;
              setIdeal({ ...v, countries: v.countries.length || f.includes("countries") ? v.countries : here ? [here] : [] });
              setFound(f);
              setPhase("check");
            }}
          />
        </main>
      ) : phase === "check" || phase === "manual" ? (
        /* C3 (the pasted answer, with its badges) and A1b (by hand): every field, each editable. */
        <main className="as-ai as-step as-ideal">
          <SetupBar step={STEP_OF[phase]} />
          <span className="m-eyebrow forest">{phase === "check" ? "Check what Merlin found" : "Tell Merlin about your work"}</span>
          <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
            {phase === "check" ? "Check your ideal client" : "Who is your ideal client?"}
          </h1>
          <p className="m-lede">{phase === "check" ? "Change anything that is wrong. Nothing is saved yet." : "Pick the function you sell, then who you sell to."}</p>
          <IdealForm value={ideal} onChange={setIdeal} found={phase === "check" ? (found ?? []) : undefined} full={phase === "check"} here={here} fit={idealFit} />
          {err ? (
            <p className="as-warn" role="alert">
              {err}
            </p>
          ) : null}
          {phase === "check" ? (
            <CheckFoot can={!!ideal.fn && ready} busy={busy} onPasteAgain={() => setPhase("ask")} onLooksRight={() => void confirm(pastedInput())} />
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
        <SlackStep me={me} act={act} back={slackBack} headRef={headRef} onDone={() => void finish()} />
      ) : phase === "connect" ? (
        <main className="as-ai as-step">
          <SetupBar step={STEP_OF.connect} />
          <span className="m-eyebrow forest">Build your ideal client</span>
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
      ) : phase === "quick" ? (
        <main className="as-quick as-step">
          <SetupBar step={STEP_OF.quick} />
          <span className="m-eyebrow forest">Three quick questions</span>
          <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
            Tell Merlin about your work.
          </h1>
          <p className="m-lede">Merlin finds the companies that fit you.</p>
          <fieldset className="as-q">
            <legend>1. What do you do as a fractional?</legend>
            <p className="m-small as-q-help">Pick one.</p>
            <div className="as-fn-grid" role="radiogroup" aria-label="What you do as a fractional" onKeyDown={radioKeys}>
              {fns.map((f, i) => (
                <button key={f} type="button" role="radio" aria-checked={fn === f} tabIndex={radioTab(i, fns.indexOf(fn as (typeof fns)[number]))} className={`as-fn${fn === f ? " on" : ""}`} onClick={() => setFn(f)}>
                  {f}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="as-q">
            <legend>2. Your best fractional clients</legend>
            <p className="m-small as-q-help">Add up to {QUICK_CLIENTS}. Start typing a name, or paste a website.</p>
            <div className="as-cos">
              {quick.map((q, k) => (
                <CompanyField
                  key={k}
                  value={q}
                  known={known}
                  label={`Company ${k + 1}`}
                  placeholder={k === 0 ? "Like Salesforce or salesforce.com" : "Another company (optional)"}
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
            <button type="button" className="m-btn m-btn-primary" onClick={() => void quickGo()} disabled={!fn || !anyCo || !!busy || !ready} aria-busy={!!busy} aria-describedby={!busy && ready && (!fn || !anyCo) ? "as-quick-why" : undefined}>
              {busy ?? (ready ? "Show me my matches" : "Loading Merlin's companies")}
            </button>
          </div>
          {!busy && ready && (!fn || !anyCo) ? (
            <p className="m-small as-fine" id="as-quick-why">
              {!fn && !anyCo ? "Pick what you do and add one company to continue." : !fn ? "Pick what you do to continue." : "Add one company you have worked with to continue."}
            </p>
          ) : null}
        </main>
      ) : (
        <main className="as-review">
          <div className="as-rhead">
            <SetupBar step={STEP_OF.review} />
            <span className="m-eyebrow forest">Check what Merlin found</span>
            <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
              Here is what Merlin found, {first}.
            </h1>
            <p className="m-lede">Take off anything that is wrong. Nothing is saved until you say it looks right.</p>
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
                    <span className="m-chip forest sm">{pr.fn}</span>
                    <span className="m-small">{pr.fnFrom === "titles" ? "From the titles on file" : pr.fnFrom === "profile" ? "From your profile" : "You chose"}</span>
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
                          setPicks((p) => ({ ...p, before: null }));
                        }}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  </>
                )}
                {!pr.fn ? <p className="as-warn">Pick the function you sell. Merlin could not read it from what is on file.</p> : null}
              </section>

              <section className="as-sec" aria-label="Past and current clients">
                <div className="as-sec-h">
                  <h2 className="as-h2">Past and current clients</h2>
                  <span className="m-small">{plural(kept.length, "client", "clients")}</span>
                </div>
                <ul className="as-clients">
                  {pr.clients.map((c) => {
                    const on = clientOn(c, picks);
                    const when = whenWords(c, fmtMonth);
                    return (
                      <li key={c.key} className={`as-client${on ? "" : " off"}`}>
                        <span className="as-tile" aria-hidden>
                          {c.locked ? <Ic n="lock" /> : c.company.replace(/^(A|An) /, "").slice(0, 2)}
                        </span>
                        <span className="as-client-t">
                          <strong>{c.locked ? "A locked company" : c.company}</strong>
                          <span>{[c.role || (c.fn ? `Fractional ${c.fn}` : ""), when].filter(Boolean).join(" · ") || c.facts}</span>
                          <span className="m-small">
                            {on ? c.note : c.kind === "found" || c.kind === "yours" ? "Not yours: your name comes off it." : "Left out."}
                            {on && c.mayWait ? <span className="m-chip gold sm as-wait">Waits for a check</span> : null}
                          </span>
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
                        <button type="button" className="as-x" aria-pressed={!on} aria-label={on ? `Take off ${c.company}` : `Put back ${c.company}`} onClick={() => toggleClient(c)}>
                          {on ? <Ic n="x" /> : "Put back"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {pr.clients.some((c) => c.locked) ? <p className="m-small">{NAME_RULE}</p> : null}
                <div className="as-add">
                  <span className="m-small">Missing one? Add it here.</span>
                  <CompanyField value={addCo} known={known} label="Add a company you worked with" placeholder="Start typing a company or its website" onChange={(v) => (v ? void addClient(v) : setAddCo(null))} />
                </div>
                <label className="as-check">
                  <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
                  <span>
                    Hide my name on my seats. {hide ? `Other members see "${NAME_HIDDEN}".` : "Otherwise members who can see a company see your name on your seat there."}
                  </span>
                </label>
              </section>

              <section className="as-sec" aria-label="Your ideal client">
                <div className="as-sec-h">
                  <h2 className="as-h2">Your ideal client</h2>
                  <span className="m-small">{pr.chips.some((c) => c.from.length) ? "Learned from your clients" : "A starting point"}</span>
                </div>
                {pr.chips.length ? (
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

              {pr.fn ? (
                <section className="as-sec" aria-label="Who is usually hired before you">
                  <div className="as-sec-h">
                    <h2 className="as-h2">Usually hired before you</h2>
                    <span className="m-small">
                      {pr.before.why}. Pick up to {BEFORE_MAX}.
                    </span>
                  </div>
                  <div className="m-chips">
                    {[...new Set([...pr.before.picks, ...order.order])].map((f) => {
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
                  <span>{pv ? previewLine(pv, icpParts(icpOfChips(pr.chips))) : "Counting the companies that fit"}</span>
                </p>
                {pv ? (
                  <ul className="as-gets">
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
                {trialAhead ? (
                  <p className="m-small">
                    {trialWords(plan?.founding ? FOUNDING_TRIAL_DAYS : TRIAL_DAYS)} starts when you confirm, no card. {TRIAL_RULE}
                  </p>
                ) : null}
                <p className="m-small">Next: your daily picks, step {STEP_OF.slack} of {PATH_OF}. Change any of this later in Settings.</p>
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
