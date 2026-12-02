"use client";

/**
 * "Set it up for me": the start of first run in both looks (Onboarding.tsx), in the new design
 * system (app/post/ui3). One primary button. The member's name is known from sign-in; they may
 * paste their profile link, or pick a profile PDF, a resume or a past-seats file, and Merlin audits
 * what it already holds (audit.ts) and proposes everything on one review screen:
 *
 *   start    "Set it up for me", the optional link and file, and "Answer step by step" (the manual
 *            path: Setup.tsx or Classic.tsx, as before).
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
 * opened, sent or kept. A file is read on the device (readFile.ts); its text goes to Merlin
 * only when that is switched on and the member ticks the box (lib/onboardAudit.ts).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import "@/app/post/ui3/fonts";
import "./auto.css";
import { fmtMonth, type Act, type View } from "../ui/shared";
import { FUNCTIONS } from "@/lib/tableFields";
import type { CompanyRec } from "@/lib/tableTypes";
import { ICP_KEYS, ICP_WORDS } from "@/lib/idealClient";
import { deriveAll, namedFn } from "@/app/post/model";
import { Ic } from "@/app/post/ui3/icons";
import { Art } from "@/app/post/ui3/illustrations";
import { findCompany } from "../ui/find";
import { Logo } from "../ui/Logo";
import { radioKeys, radioTab } from "../post/radioGroup";
import { ICP_SKIPPED } from "@/app/post/getStarted";
import { NAME_HIDDEN, TRIAL_RULE, REFERRAL_BONUS } from "@/lib/tableFields";
import { TRIAL_LABEL } from "@/lib/billing/rules";
import { invitedParts } from "@/lib/notify/format";
import { BEFORE_MAX, beforeOrder, toggleBefore } from "./firstView";
import { localCountry, type OnboardingProps } from "./Classic";
import { AccountMenu } from "./setupParts";
import {
  NAME_RULE, QUICK_CLIENTS, signsWords, auditPreview, previewLine, icpParts, icpOfChips, auditProposal, chipKey, cleanRoles, clientOn, coKey, confirmPlan, linkName, looksLikeSite, shownTitle, whenWords,
  type AuditPicks, type ClientPick, type RoleRow,
} from "./audit";
import { FILE_ACCEPT, readPicked } from "./readFile";

type Phase = "start" | "quick" | "review";
interface Kept {
  id: string;
  phase: Phase;
  roles: RoleRow[];
  link: string;
  fn: string | null;
  country: string | null;
  picks: AuditPicks;
  hide: boolean;
}
const KEY = "tp_auto";
// Kept on this device (not just this tab), so Not now keeps where the member was for Finish setting up.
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
const fns = FUNCTIONS.filter((f) => f !== "Other");
/** Companies found by name for this page, at most this many lookups a run (each is one of the day's finds). */
const FIND_MAX = 8;

/** Said under the profile link when what was pasted isn't a web address at all. */
export const LINK_SHAPE = "That doesn't look like a link. Paste the address from your browser.";
/** A web address in shape (a host with a dot, an optional path), with or without https://. Empty is fine: the link is optional. */
export const linkShaped = (t: string) => !t.trim() || /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i.test(t.trim());

export default function AutoSetup({ view, act, onDone, onSkip, viewReady = true, onManual, signOut }: OnboardingProps & { onManual: () => void }) {
  const me = view.me!;
  const first = (me.name || "").trim().split(/\s+/)[0] || "there";
  const [init] = useState(() => readKept(me.id));
  const [phase, setPhase] = useState<Phase>(init?.phase ?? "start");
  const [roles, setRoles] = useState<RoleRow[]>(init?.roles ?? []);
  const [named, setNamed] = useState<CompanyRec[]>([]);
  const [link, setLink] = useState(init?.link ?? "");
  /** The link field was left (or Set it up was asked) with a link that isn't a web address: said under it. */
  const [linkChecked, setLinkChecked] = useState(false);
  const linkBad = !linkShaped(link);
  const [fn, setFn] = useState<string | null>(init?.fn ?? null);
  const [country, setCountry] = useState<string | null>(init ? init.country : null);
  const [picks, setPicks] = useState<AuditPicks>(init?.picks ?? {});
  const [hide, setHide] = useState(init?.hide ?? !!me.nameHidden);
  const [file, setFile] = useState<File | null>(null);
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [ai, setAi] = useState<{ on: boolean; agreed: boolean; consent: string } | null>(null);
  const [aiYes, setAiYes] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [fnOpen, setFnOpen] = useState(false);
  const [moreBefore, setMoreBefore] = useState(false);
  const [addQ, setAddQ] = useState("");
  const [quick, setQuick] = useState<string[]>(["", "", ""]);
  const [notes, setNotes] = useState<string[]>([]);
  const headRef = useRef<HTMLHeadingElement>(null);

  const infos = useMemo(() => deriveAll(view.companies), [view.companies]);
  const ready = viewReady && view.companies.length > 0;
  const here = useMemo(() => localCountry(), []);
  const input = useMemo(() => ({ fn, roles, named, link, country: country ?? here }), [fn, roles, named, link, country, here]);
  const pr = useMemo(() => auditProposal(infos, me, input, picks), [infos, me, input, picks]);
  const pv = useMemo(() => (ready && phase === "review" ? auditPreview(infos, me, pr, picks) : null), [ready, phase, infos, me, pr, picks]);
  const order = useMemo(() => beforeOrder(infos, pr.fn), [infos, pr.fn]);

  useEffect(() => {
    writeKept({ id: me.id, phase, roles, link, fn, country, picks, hide });
  }, [me.id, phase, roles, link, fn, country, picks, hide]);
  useEffect(() => {
    void fetch("/api/onboard", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && typeof j.on === "boolean" && setAi(j))
      .catch(() => {});
  }, []);
  useEffect(() => {
    headRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [phase]);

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

  /** "Set it up for me": read the file if there is one, then look at what is on file. */
  /**
   * Not now, at any step: the app opens and set-up waits (Home's Finish setting up brings it back where they left it).
   * Nothing is answered or assumed for them: what they gave so far stays here, on this device, until they finish.
   */
  const notNow = async () => {
    if (busy) return;
    setBusy("Opening Merlin");
    onSkip?.();
    const done = await act({ type: "profile", setupLater: true }, { quiet: true });
    if (!done.ok) {
      setBusy(null);
      setErr(done.message || "That didn't save. Try again.");
      return;
    }
    await onDone();
  };
  const run = async () => {
    if (!linkShaped(link)) {
      setLinkChecked(true);
      document.querySelector<HTMLInputElement>(".as-one input[type=url]")?.focus();
      return;
    }
    setErr(null);
    setBusy("Reading what Merlin has on file");
    let found: RoleRow[] = [];
    if (file) {
      setBusy(`Reading ${file.name}`);
      const r = await readPicked(file);
      found = r.roles;
      if (r.problem && !r.roles.length) setFileNote(r.problem);
      // Merlin, only when it is on, the file has text and the member ticked the box.
      if (r.text && ai?.on && (ai.agreed || aiYes)) {
        setBusy("Merlin is reading your file");
        try {
          const res = await fetch("/api/onboard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "extract", text: r.text.slice(0, 24_000), agree: aiYes || ai.agreed }) });
          const j = await res.json().catch(() => ({}));
          if (res.ok && Array.isArray(j.roles) && j.roles.length) found = cleanRoles([...j.roles, ...found]);
          else if (!res.ok && j.error) setFileNote(String(j.error));
        } catch {}
      } else if (r.roles.length) setFileNote(null);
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
    setPhase(p.empty ? "quick" : "review");
  };
  // The table landed after the button: go on from there.
  useEffect(() => {
    if (waiting && ready) void land(roles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, ready]);

  /** The three questions answered: find the clients typed, then the review. */
  const quickGo = async () => {
    setErr(null);
    const typed = quick.map((q) => q.trim()).filter(Boolean).slice(0, QUICK_CLIENTS);
    setBusy("Looking up your clients");
    const cs: CompanyRec[] = [];
    const rs: RoleRow[] = [];
    const missed: string[] = [];
    for (const q of typed) {
      const local = infos.find((i) => !i.c.hidden && coKey(i.c.name) === coKey(q));
      const f = local ? null : await findCompany(q);
      const rec = f?.recs.find((c) => c.found && !c.hidden) ?? null;
      if (rec) cs.push(rec);
      if (rec || local) rs.push({ company: rec?.name ?? local!.c.name, title: "" });
      else if (looksLikeSite(q)) missed.push(q);
      else rs.push({ company: q, title: "" });
    }
    setBusy(null);
    if (missed.length) {
      setErr(`Merlin has no company with the website ${missed.join(", ")}. Type the company's name instead.`);
      return;
    }
    again.current = true;
    setNamed((x) => [...x, ...cs]);
    setRoles(cleanRoles(rs));
    setPhase("review");
  };

  /** A client Merlin missed, added on the review by name or website. */
  const addClient = async () => {
    const q = addQ.trim();
    if (q.length < 2) return;
    setErr(null);
    setBusy("Looking up that client");
    const local = infos.find((i) => !i.c.hidden && coKey(i.c.name) === coKey(q));
    const f = local ? null : await findCompany(q);
    const rec = f?.recs.find((c) => c.found && !c.hidden) ?? null;
    setBusy(null);
    if (!rec && !local && looksLikeSite(q)) {
      setErr(`Merlin has no company with the website ${q}. Type the company's name instead.`);
      return;
    }
    if (rec) setNamed((x) => [...x, rec]);
    const company = rec?.name ?? local?.c.name ?? q;
    setRoles((rs) => cleanRoles([...rs, { company, title: "" }]));
    setPicks((p) => ({ ...p, sel: { ...p.sel, [`a:${coKey(company)}`]: true } }));
    setAddQ("");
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

  /** "Looks right": the seats by the rules they already have, the lists, then the profile, which ends set-up. */
  const confirm = async () => {
    if (busy || !pr.fn) return;
    setErr(null);
    setBusy("Setting you up");
    const plan = confirmPlan(infos, me, pr, picks);
    const said: string[] = [];
    for (const a of plan.seats) {
      const r = await act(a as Parameters<Act>[0], { quiet: true, silentError: true });
      if (!r.ok && r.message) said.push(r.message);
      else if (a.type === "claimSeat" && /check|wait|confirm/i.test(r.message ?? "")) said.push(r.message!);
    }
    if (plan.like) await act(plan.like as Parameters<Act>[0], { quiet: true, silentError: true });
    const fv = plan.firstView ? await act(plan.firstView as Parameters<Act>[0], { quiet: true, silentError: true }) : null;
    onSkip?.();
    // Set-up finished: a Not now before it is over (Me.setupLater), and its kept answers go.
    const done = await act({ ...plan.profile(fv?.ok && fv.id ? fv.id : null), setupLater: false } as Parameters<Act>[0], { quiet: true });
    if (!done.ok) {
      setBusy(null);
      setErr(done.message || "That didn't save. Try again.");
      setNotes(said);
      return;
    }
    if (hide !== !!me.nameHidden) await act({ type: "settings", nameHidden: hide }, { quiet: true, silentError: true });
    await act({ type: "settings", stripOff: "whatsnew" }, { quiet: true, silentError: true });
    writeKept(null);
    if (!pr.chips.length)
      try {
        sessionStorage.setItem(ICP_SKIPPED, "1");
      } catch {}
    await onDone();
  };

  const linkWho = linkName(link);
  const plan = me.plan;
  /** The trial starts when set-up ends (billing live, no trial yet): said before they confirm. */
  const trialAhead = !!plan && (plan.name === "trial" || (plan.name === "free" && !plan.hadTrial));
  const invited = me.invitedBy ? invitedParts(me.invitedBy.first, me.invitedBy.both, REFERRAL_BONUS) : null;
  const fileIsText = !!file && /\.(pdf|txt)$/i.test(file.name);

  return (
    <div className="ui3 u3 as">
      <header className="as-top">
        <Logo height={28} />
        <span className="as-top-r">
          <button type="button" className="as-later" onClick={() => void notNow()} disabled={!!busy} title="Look around first. Your answers so far are kept, and Home has Finish setting up.">
            Not now
          </button>
          <AccountMenu name={me.name} email={me.email} signOut={signOut} />
        </span>
      </header>

      {phase === "start" ? (
        <main className="as-start">
          <div className="as-hero">
            <span className="m-eyebrow forest">Welcome, {first}</span>
            <h1 className="m-display as-h1" tabIndex={-1} ref={headRef}>
              Let Merlin set you up.
            </h1>
            <p className="m-lede">Merlin looks at what it already has on file under your name, proposes your clients and your ideal client, and you confirm it on one screen.</p>
            <button type="button" className="m-btn m-btn-primary as-go" onClick={() => void run()} disabled={!!busy || waiting} aria-busy={!!busy || waiting}>
              <Ic n="sparkle" />
              {busy ?? (waiting ? "Reading what Merlin has on file" : "Set it up for me")}
            </button>
            <p className="m-small as-fine">Nothing is saved until you say it looks right. Everything stays editable in Settings.</p>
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
          <section className="as-one" aria-label="Optional: help Merlin find you">
            <h2 className="as-h2">Optional: one thing that helps Merlin find you</h2>
            <label className="as-field">
              <span>Your professional profile link</span>
              <input
                type="url"
                inputMode="url"
                autoComplete="url"
                placeholder="Paste the link to your public profile"
                value={link}
                maxLength={300}
                aria-invalid={linkChecked && linkBad}
                aria-describedby="as-link-say"
                onChange={(e) => {
                  setLink(e.target.value);
                  if (linkShaped(e.target.value)) setLinkChecked(false);
                }}
                onBlur={() => setLinkChecked(true)}
              />
              <span className={`m-small${linkChecked && linkBad ? " as-bad" : ""}`} id="as-link-say" role={linkChecked && linkBad ? "alert" : undefined}>
                {linkChecked && linkBad
                  ? LINK_SHAPE
                  : link.trim()
                    ? linkWho
                      ? "Merlin reads the name in this link to check the seats it has under your name. It never opens the link or keeps it."
                      : "That does not read as a profile link. You can leave it empty."
                    : "Used only to match the seats Merlin already has on file for you."}
              </span>
            </label>
            <div className="as-field">
              <span>Or your profile PDF, resume or past-seats file</span>
              <label className="m-btn m-btn-secondary as-file">
                <Ic n="doc" />
                {file ? file.name : "Choose a file"}
                <input
                  type="file"
                  accept={FILE_ACCEPT}
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    setFileNote(null);
                  }}
                />
              </label>
              <span className="m-small">Read on this device. The file is never uploaded.</span>
              {fileIsText && ai?.on && !ai.agreed ? (
                <label className="as-check">
                  <input type="checkbox" checked={aiYes} onChange={(e) => setAiYes(e.target.checked)} />
                  <span>{ai.consent}</span>
                </label>
              ) : null}
              {fileNote ? (
                <span className="as-warn" role="status">
                  {fileNote}
                </span>
              ) : null}
            </div>
          </section>
          <button type="button" className="as-manual" onClick={onManual} disabled={!!busy}>
            Answer step by step instead
          </button>
        </main>
      ) : phase === "quick" ? (
        <main className="as-quick">
          <span className="m-eyebrow forest">Three questions</span>
          <h1 className="m-display as-h1 sm" tabIndex={-1} ref={headRef}>
            Merlin has nothing on file for you yet.
          </h1>
          <p className="m-lede">Three answers and Merlin works out the rest.</p>
          {fileNote ? <p className="as-warn">{fileNote}</p> : null}
          <fieldset className="as-q">
            <legend>1. Which function do you sell?</legend>
            <div className="m-chips" role="radiogroup" aria-label="The function you sell" onKeyDown={radioKeys}>
              {fns.map((f, i) => (
                <button key={f} type="button" role="radio" aria-checked={fn === f} tabIndex={radioTab(i, fns.indexOf(fn as (typeof fns)[number]))} className={`as-pick${fn === f ? " on" : ""}`} onClick={() => setFn(f)}>
                  {f}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="as-q">
            <legend>2. One to three past clients, by name or website</legend>
            {quick.map((q, k) => (
              <input key={k} type="text" className="as-input" value={q} maxLength={80} aria-label={`Past client ${k + 1}`} placeholder={k === 0 ? "A client you worked with" : "Another one (optional)"} onChange={(e) => setQuick((x) => x.map((v, j) => (j === k ? e.target.value : v)))} />
            ))}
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
            <button type="button" className="m-btn m-btn-primary" onClick={() => void quickGo()} disabled={!fn || !quick.some((q) => q.trim()) || !!busy || !ready} aria-busy={!!busy} aria-describedby={!busy && ready && (!fn || !quick.some((q) => q.trim())) ? "as-quick-why" : undefined}>
              {busy ?? (ready ? "Show me what Merlin worked out" : "Loading Merlin's companies")}
            </button>
          </div>
          {!busy && ready && (!fn || !quick.some((q) => q.trim())) ? (
            <p className="m-small as-fine" id="as-quick-why">
              {!fn && !quick.some((q) => q.trim()) ? "Pick your function and at least one past client." : !fn ? "Pick your function." : "Add at least one past client."}
            </p>
          ) : null}
        </main>
      ) : (
        <main className="as-review">
          <div className="as-rhead">
            <span className="m-eyebrow forest">Your setup</span>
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
                <form
                  className="as-add"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void addClient();
                  }}
                >
                  <input type="text" className="as-input" value={addQ} maxLength={80} placeholder="Missing one? Its name or website" aria-label="Add a client by name or website" onChange={(e) => setAddQ(e.target.value)} />
                  <button type="submit" className="m-btn m-btn-secondary m-btn-sm" disabled={addQ.trim().length < 2 || !!busy}>
                    Add
                  </button>
                </form>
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
                    <span className="m-small">{pr.before.why}. Tap to change. These help Merlin spot companies about to need you.</span>
                  </div>
                  <div className="m-chips">
                    {[...new Set([...pr.before.picks, ...order.suggested, ...(moreBefore ? order.order : [])])].map((f) => {
                      const on = pr.before.picks.includes(f);
                      return (
                        <button key={f} type="button" aria-pressed={on} className={`as-pick${on ? " on" : ""}`} onClick={() => (!on && pr.before.picks.length >= BEFORE_MAX ? undefined : setPicks((p) => ({ ...p, before: toggleBefore(pr.before.picks, f) })))}>
                          {f}
                        </button>
                      );
                    })}
                    {moreBefore ? null : (
                      <button type="button" className="as-link" onClick={() => setMoreBefore(true)}>
                        Other functions
                      </button>
                    )}
                  </div>
                </section>
              ) : null}
            </div>

            <aside className="as-side" aria-label="What you get">
              <section className="as-preview" aria-live="polite">
                <span className="m-eyebrow">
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
                <p className="as-warn" role="alert">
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
                    Your {TRIAL_LABEL} starts when you confirm, no card. {TRIAL_RULE}
                  </p>
                ) : null}
                <p className="m-small">Next: Home. You can change any of this later in Settings.</p>
                <button type="button" className="as-manual" onClick={onManual} disabled={!!busy}>
                  Answer step by step instead
                </button>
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
