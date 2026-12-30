"use client";

/**
 * Evidence Bank in the new design (RN_UI3; find-design/v5/work.html, Evidence Bank). Close (and the
 * trial); on Free and Pro, today's upgrade screen under the new band. The member's own page, so
 * clients show by name here, and only here. Nothing on it spends a credit, and nothing exports.
 *
 *   Relevant case study   pick a company from the pipeline; Merlin ranks the ready case studies
 *                         against it (POST /api/evidence op "match"): Same, Close or Different,
 *                         with what is the same and what differs. Words only, never a score.
 *                         Use in proposal starts one with that case (proposalWithCases).
 *   Your week             one client's week and the email to them (pulse/PulseArea.tsx, RN_PULSE).
 *   Your wins             the record of wins, a client at a time (wins/WinsCard.tsx, RN_PULSE_WINS).
 *   Seats to finish       past clients (the member's seats) with no case study yet; one tap starts
 *                         the draft from the seat (op "draftFromSeat").
 *   Check this            one short card per case the member's own Claude or ChatGPT saved
 *                         (CheckCards.tsx): the blanks as one-tap fields, Looks right marks it
 *                         ready, Ask for a quote drafts a note for the member to send.
 *   Case studies          the table: client, the story and its result, what a ready case earns
 *                         (Matches N companies · Used in N drafts this week), tags, status (Ready,
 *                         Draft, Check this), Use in proposal and "..." (Edit, Ask for a quote,
 *                         On my card, Name the client in proposals, Remove). Tag chips and a
 *                         search. A row opens today's case form in a drawer.
 *   Add a case study      today's four-step wizard (Wizard.tsx), resumable; Build this for me,
 *                         today's panel (the member's own Claude, marked for review).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePlace } from "../../../../ui/place";
import { Lane, useLane } from "../../../../ui/instant";
import { useToast } from "../../../../ui/shared";
import { tapVia } from "../../../instantStores";
import { useApp } from "../../../shell/pages";
import { usePipeline } from "../../../pipelineStore";
import { proposalWithCases } from "../../../WriteProposal";
import { ExportProof } from "../../../network/ExportPanel";
import * as api from "../../../evidence/api";
import { BuildForMePanel, useAgents } from "../../../evidence/BuildForMe";
import { CaseForm, blankStudy } from "../../../evidence/CaseTile";
import { backToProposal, evidenceHandoff, onOpenEvidence, takeEvidenceSeat } from "../../../evidence/open";
import { seatLiteOf } from "../../../evidence/seatLite";
import { EvidenceUpgrade } from "../../../evidence/Upgrade";
import { Wizard } from "../../../evidence/Wizard";
import { companyName, companyRows, evidenceOpen, isFirstVisit, readResume, resultLine, resumeAt, statusOf, titleOf, wizKey, type WizResume } from "../../../evidence/evidenceModel";
import type { Study, TagCatalogue } from "../../../evidence/types";
import type { RankedCase } from "@/lib/evidence/types";
import { Band, Chips, CoMark, Drawer, Failed, More, Skel, St, Switch, WorkMain, useCoFinder, type Tone } from "../parts";
import { WIc } from "../icons";
import { CheckCards, EarnLine, QuoteAskSheet } from "./CheckCards";
import "../../../evidence/evidence.css";
import "./evidence.css";
import { proposalsSoonNow } from "@/lib/soon";
import { CoLink } from "../../../CoLink";
import { RnCard } from "./RnCard";
import { PulseArea } from "./pulse/PulseArea";
import { WinsCard } from "./wins/WinsCard";
import { CasePageSheet } from "./wins/CasePageSheet";
import { CaseBank } from "./cases/Bank";
import { ShareButton, ShareSheet } from "./share/ShareSheet";

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const store = {
  get(k: string): string | null {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string | null) {
    try {
      if (v === null) window.localStorage.removeItem(k);
      else window.localStorage.setItem(k, v);
    } catch {
      /* a private window keeps nothing */
    }
  },
};
const TONE: Record<"ready" | "draft" | "review", Tone> = { ready: "forest", draft: "gold", review: "am" };
const BAND_CLS = { Same: "same", Close: "close", Different: "diff" } as const;

async function matchFor(companyId: string): Promise<{ cases: RankedCase[]; skipped: number } | { error: string }> {
  try {
    const r = await fetch("/api/evidence", { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ op: "match", companyId }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || "Merlin couldn't match your case studies. Try again." };
    return { cases: Array.isArray(j.cases) ? j.cases : [], skipped: Number(j.skipped) || 0 };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again." };
  }
}

export function Ui3Evidence() {
  const c = useApp();
  // The two-page case studies (RN_CASES, lib/cases): the whole page is theirs, and Free makes one.
  if (c.me.cases)
    return (
      <WorkMain group="Work" title="Evidence Bank" cls="w3-ev">
        <CaseBank />
      </WorkMain>
    );
  const open = evidenceOpen(c.me.plan);
  if (!open)
    return (
      <WorkMain group="Work" title="Evidence Bank" cls="w3-ev">
        <Band art="evidence" title="Evidence Bank" sub="Your case studies, private to you: every client you did great work for, what you did and what changed." />
        <div className="w3-host w3-ev-up">
          <EvidenceUpgrade tier={c.me.plan?.tier ?? "free"} />
        </div>
      </WorkMain>
    );
  return (
    <WorkMain group="Work" title="Evidence Bank" cls="w3-ev">
      <Bank />
    </WorkMain>
  );
}

const studyLane = new Lane<Study>("studies", "A case study");
function Bank() {
  const c = useApp();
  const toast = useToast();
  const find = useCoFinder();
  const seats = useMemo(() => c.shell.seats.map(seatLiteOf), [c.shell.seats]);
  const memberKey = wizKey(c.me.id);
  const [casesHeld, setCases] = useState<Study[] | null>(null);
  // The two switches of a case study show the tap at once (app/ui/instant.ts).
  useLane(studyLane);
  const cases = studyLane.waiting ? (casesHeld?.map((x) => studyLane.over(x)) ?? null) : casesHeld;
  const [catalogue, setCatalogue] = useState<TagCatalogue>({ categories: [], tags: [] });
  const [kit, setKit] = useState<api.Bank["kit"]>(undefined);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [editingHeld, setEditing] = useState<Study | null>(null);
  const editing = editingHeld && studyLane.over(editingHeld);
  const [sharing, setSharing] = useState<Study | null>(null);
  const [ask, setAsk] = useState<Study | null>(null);
  /** Just built from wins: the page a buyer would see. */
  const [built, setBuilt] = useState<Study | null>(null);
  // Sent here from a proposal ("Add one", or "Save this as a case study" once won): the add form opens with a
  // start, and saving it goes back to that proposal. Nothing is added until the member saves.
  const handoff = useMemo(() => evidenceHandoff(), []);
  const [handed, setHanded] = useState(false);
  useEffect(() => {
    if (!handoff || handed || handoff.opened || cases === null) return;
    setHanded(true);
    window.setTimeout(() => (handoff.opened = true), 1500);
    const d = blankStudy({ name: handoff.client, role: handoff.role });
    setEditing({ ...d, answers: { ...d.answers, problem: handoff.problem, did: handoff.scope }, answered: { ...d.answered, problem: !!handoff.problem, did: !!handoff.scope } });
  }, [handoff, handed, cases]);
  // The titles of the proposals a case study is used in, for its "Used in" links (the member's own; absent when the rebuilt Proposals is off).
  const [propTitles, setPropTitles] = useState<Record<string, string>>({});
  const anyUsed = !!cases?.some((x) => x.usedIn.length);
  useEffect(() => {
    if (!anyUsed) return;
    void fetch("/api/proposals3", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "list" }) }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.rows && setPropTitles(Object.fromEntries((j.rows as { id: string; title: string }[]).map((r) => [r.id, r.title])))).catch(() => null);
  }, [anyUsed]);
  const [q, setQ] = usePlace<string>("ev.q", "");
  const [tag, setTag] = usePlace<string>("ev.tag", "all");
  const [wiz, setWiz] = useState<{ start: WizResume | null } | null>(null);
  const [resume, setResume] = useState<WizResume | null>(null);
  const [bfm, setBfm] = useState(false);
  const { agents, checking, check } = useAgents();
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  const load = useCallback(async () => {
    const r = await api.bank();
    if (api.failed(r)) return setLoadErr(r.error), null;
    setLoadErr(null);
    setCases(r.cases);
    setCatalogue(r.tags);
    setKit(r.kit);
    return r.cases;
  }, []);
  const openSeat = useCallback(
    async (seatId: string, list: Study[]) => {
      const had = list.find((x) => x.seatId === seatId);
      const r = had ?? (await api.draftFromSeat(seatId));
      if (api.failed(r)) return toast(r.error, true);
      if (!had) setCases((cs) => [r, ...(cs ?? []).filter((x) => x.id !== r.id)]);
      setWiz(null);
      setEditing(r);
    },
    [toast],
  );
  // Landing: a seat asked for from Your seats, else the wizard on a first visit (where it was left).
  useEffect(() => {
    void (async () => {
      const list = await load();
      if (!list) return;
      const seat = takeEvidenceSeat();
      if (seat) return void openSeat(seat, list);
      const kept = readResume(store.get(memberKey));
      const first = isFirstVisit(list);
      const at = resumeAt(kept, list, first);
      if (first && store.get(`${memberKey}:skip`) !== "1") setWiz({ start: at });
      else if (at) setResume(at);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => onOpenEvidence((id) => id && cases && void openSeat(id, cases)), [cases, openSeat]);
  // Back from Claude (Build this for me): read the bank again.
  useEffect(() => {
    let last = 0;
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 2000) return;
      last = Date.now();
      void load();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => (document.removeEventListener("visibilitychange", back), window.removeEventListener("focus", back));
  }, [load]);

  const put = (x: Study) => {
    const wasReady = (cases ?? []).some((y) => y.status === "ready");
    setCases((cs) => [x, ...(cs ?? []).filter((y) => y.id !== x.id)]);
    if (!wasReady && x.status === "ready") void c.refresh();
  };
  const closeWiz = () => {
    setWiz(null);
    const kept = readResume(store.get(memberKey));
    setResume(cases ? resumeAt(kept, cases, false) : null);
    if (cases && isFirstVisit(cases)) store.set(`${memberKey}:skip`, "1");
  };
  const openWiz = (start: WizResume | null = null) => {
    setEditing(null);
    setResume(null);
    setWiz({ start });
    setTimeout(() => document.querySelector(".ev-wiz")?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
  };
  // FUNC-8: the button always does something the member can see. The panel opens beside the button that was pressed
  // (the page's own, or the wizard's), is scrolled into view and takes focus, also when it was already open or a draft
  // is open in the wizard (where the page's button used to open it out of sight, inside the wizard).
  const [bfmAt, setBfmAt] = useState<"head" | "wiz">("head");
  const openBfm = (at: "head" | "wiz" = "head") => {
    setBfmAt(at);
    setBfm(true);
    void check();
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-bfm-at="${at}"] .ev-bfm`);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      el?.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true });
    }, 80);
  };
  const fix = (id: string, f: (x: Study) => Study) => (setCases((cs) => cs?.map((y) => (y.id === id ? f(y) : y)) ?? null), setEditing((e) => (e?.id === id ? f(e) : e)));
  const setCard = async (x: Study, on: boolean) => {
    const r = await tapVia<Study, object>(studyLane, `${x.id}:card`, (y) => (y.id === x.id ? { ...y, showOnCard: on } : y), () => api.card(x.id, on) as Promise<object>, () => fix(x.id, (y) => ({ ...y, showOnCard: on })));
    if (r.overtaken) return;
    if (!r.ok) return toast(r.message, true);
    toast(on ? "It shows on your Fractionals card." : "Taken off your Fractionals card.");
  };
  const setNamed = async (x: Study, on: boolean) => {
    const named = (y: Study): Study => ({ ...y, client: { ...y.client, named: on } });
    const r = await tapVia<Study, Study>(studyLane, `${x.id}:named`, (y) => (y.id === x.id ? named(y) : y), () => api.save({ id: x.id, clientNamed: on }), (y) => (put(y), setEditing((e) => (e?.id === x.id ? named(e) : e))));
    if (r.overtaken) return;
    if (!r.ok) return toast(r.message, true);
    toast(on ? "Proposals name the client." : "Proposals describe the client by its industry and size.");
  };
  const remove = async (x: Study) => {
    if (!window.confirm("Remove this case study? Proposals already sent keep what they said.")) return;
    const r = await api.remove(x.id);
    if (api.failed(r)) return toast(r.error, true);
    setCases((cs) => (cs ?? []).filter((y) => y.id !== x.id));
    toast("The case study is removed.");
  };

  const bfmPanel = bfm && <BuildForMePanel agents={agents} origin={origin} onRecheck={() => void check()} checking={checking} onClose={() => setBfm(false)} onAgentAccess={() => c.openPage("agent")} agentHref={c.hrefOf("agent")} />;

  if (!cases)
    return (
      <>
        <Band art="evidence" title="Evidence Bank" sub="Your case studies, private to you." />
        {loadErr ? <Failed what="Your case studies" error={loadErr} retry={() => void load()} /> : <Skel rows={4} line="Loading your case studies" />}
      </>
    );

  const ready = cases.filter((x) => statusOf(x).tone === "ready").length;
  const toFinish = cases.length - ready;
  const rows = companyRows(cases, seats);
  const unfinished = rows.filter((r) => r.seat && !r.cases.length);
  // Tag chips: the tags on file, most used first.
  const tagCount = new Map<string, number>();
  for (const x of cases) for (const t of x.workType) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  const tags = [...tagCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
  const needle = q.trim().toLowerCase();
  const shown = cases.filter((x) => (tag === "all" || x.workType.includes(tag)) && (!needle || `${x.client.name ?? ""} ${x.client.label} ${x.title} ${x.role} ${x.answers.problem} ${x.answers.numbers} ${x.workType.join(" ")}`.toLowerCase().includes(needle)));
  const resumeCase = resume ? cases.find((x) => x.id === resume.caseId) : null;
  // The new bank says one plain sentence; the page as it is live today keeps its words.
  const sub = kit
    ? cases.length
      ? `${plural(ready, "case study", "case studies")} ready for your proposals${toFinish ? ` and ${toFinish} to finish` : ""}`
      : "Merlin puts your closest case study into each proposal"
    : cases.length ? `Private to you. ${plural(ready, "case study", "case studies")} ready for proposals${toFinish ? `, ${toFinish} to finish` : ""}.` : "Your proof, private to you. Merlin puts the closest case study into your proposals.";

  return (
    <>
      <Band art="evidence" title="Evidence Bank" sub={sub} />
      {kit ? <RnCard cases={cases} rn={kit.rn} reload={load} onEdit={(x) => (setWiz(null), setEditing(x))} onShare={setSharing} /> : null}
      {kit?.pulse ? <PulseArea view={kit.pulse} seats={seats} onView={(v) => setKit((k) => (k ? { ...k, pulse: v } : k))} onWins={() => void load()} /> : null}
      {kit?.wins ? <WinsCard wins={kit.wins} seats={seats} cases={cases} onWins={(w) => setKit((k) => (k ? { ...k, wins: w } : k))} onCase={(x) => (setWiz(null), put(x), setBuilt(x))} /> : null}
      <CheckCards cases={cases.filter((x) => x.review)} onCase={put} onEdit={(x) => (setWiz(null), setEditing(x))} onAsk={setAsk} />
      {ready > 0 && <Matcher cases={cases} />}
      {unfinished.length > 0 && !wiz && (
        <div className="ev-seats" role="note">
          <WIc n="flag" />
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>{plural(unfinished.length, "past client")}</b> {unfinished.length === 1 ? "has" : "have"} no case study yet: {unfinished.slice(0, 2).map((r) => companyName(r)).join(" and ")}
            {unfinished.length > 2 ? ` and ${unfinished.length - 2} more` : ""}.
          </span>
          <button type="button" className="w-link ev3-gold" onClick={() => void openSeat(unfinished[0].seat!.id, cases)}>
            Finish {unfinished.length === 1 ? "its case study" : "their case studies"}
          </button>
        </div>
      )}
      {resume && resumeCase && !wiz && (
        <div className="ev-seats ev3-resume" role="note">
          <WIc n="clock" />
          <span style={{ flex: 1 }}>
            <b>Pick up where you left off.</b> {resumeCase.client.name || "A client"}, step {resume.step + 1} of 4.
          </span>
          <button type="button" className="m-btn m-btn-sm m-btn-primary" onClick={() => openWiz(resume)}>
            Continue
          </button>
          <button type="button" className="w-link" onClick={() => (setResume(null), store.set(memberKey, null))}>
            Not now
          </button>
        </div>
      )}
      {wiz && (
        <div className="w3-host ev3-wiz">
          <Wizard
            key={wiz.start?.caseId ?? "new"}
            seats={seats}
            cases={cases}
            catalogue={catalogue}
            start={wiz.start}
            onCase={put}
            onStep={(at) => store.set(memberKey, at ? JSON.stringify(at) : null)}
            onClose={closeWiz}
            first={isFirstVisit(cases)}
            buildForMe={
              <>
                <span className="ev-wiz-alt-t">Rather not type it all? Merlin can look through your email and fill these in, leaving blanks for you.</span>
                <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => openBfm("wiz")} aria-expanded={!!bfm && bfmAt === "wiz"}>
                  <WIc n="spark" /> Build this for me
                </button>
                {bfmAt === "wiz" && bfmPanel ? <span data-bfm-at="wiz" style={{ display: "contents" }}>{bfmPanel}</span> : null}
              </>
            }
          />
        </div>
      )}
      <div className="w-row ev3-head">
        <h2 className="m-h2" style={{ fontSize: 28 }}>
          Case studies
        </h2>
        <span className="w-sp" />
        {cases.length > 0 && (
          <label className="w-search">
            <WIc n="search" />
            <input type="search" value={q} maxLength={120} placeholder="Search case studies" aria-label="Search case studies" onChange={(e) => setQ(e.target.value)} />
          </label>
        )}
        <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => openBfm("head")} aria-expanded={!!bfm && bfmAt === "head"} data-build-for-me>
          <WIc n="spark" /> Build this for me
        </button>
        {!wiz && (
          // One main button a page: once there is a case study, the closest match's "Use in proposal" is it.
          <button type="button" className={`m-btn m-btn-sm ${cases.length ? "m-btn-secondary" : "m-btn-primary"}`} onClick={() => openWiz()}>
            <WIc n="plus" /> Add a case study
          </button>
        )}
      </div>
      {(!wiz || bfmAt === "head") && bfmPanel && (
        <div className="w3-host ev3-bfm" data-bfm-at="head">
          {bfmPanel}
        </div>
      )}
      {tags.length > 0 && <Chips items={[{ k: "all", label: "All", n: cases.length }, ...tags.map(([t, n]) => ({ k: t, label: t, n }))]} on={tag} set={setTag} label="Tags" />}
      {!cases.length ? (
        <div className="pr3-empty ev3-empty">
          <b className="w-h4">No case study yet</b>
          <p className="w-help">Building a case study never costs credits.</p>
        </div>
      ) : (
        <div className="m-table ev-table" role="table" aria-label="Your case studies">
          <div className="m-thead" role="row">
            <span role="columnheader">Client</span>
            <span role="columnheader">The story</span>
            <span role="columnheader">Tags</span>
            <span role="columnheader">Status</span>
            <span role="columnheader">
              <span className="w-sr">Actions</span>
            </span>
          </div>
          {shown.map((x) => {
            const st = statusOf(x);
            const nm = x.client.name || x.client.label || "Client company";
            const res = resultLine(x);
            return (
              <div key={x.id} className="m-tr" role="row" tabIndex={0} data-case={x.id} onClick={() => (setWiz(null), setEditing(x))} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && setEditing(x)}>
                <div className="m-co" role="cell">
                  <CoLink id={find(x.companyId, x.client.name)?.c.id} label={`Open ${nm}`}>
                    <CoMark i={find(x.companyId, x.client.name)} name={nm} s={42} />
                  </CoLink>
                  <div style={{ minWidth: 0 }}>
                    <div className="m-name">
                      <CoLink id={find(x.companyId, x.client.name)?.c.id}>
                        <span>{nm}</span>
                      </CoLink>
                    </div>
                    <small>{[x.role, x.dates].filter(Boolean).join(" · ")}</small>
                  </div>
                </div>
                <div role="cell" style={{ minWidth: 0 }}>
                  <div className="ev-title">{titleOf(x)}</div>
                  {res && <div className="ev-result">{res}</div>}
                  {st.tone === "ready" && <EarnLine c={x} />}
                </div>
                <div className="w3-tags m-ph-hide" role="cell">
                  {x.workType.slice(0, 2).map((t) => (
                    <span key={t} className="m-chip soft">
                      {t}
                    </span>
                  ))}
                  {x.workType.length > 2 && <span className="m-small">+{x.workType.length - 2}</span>}
                </div>
                <span role="cell" className="ev3-st">
                  <St tone={TONE[st.tone]}>{st.word}</St>
                </span>
                <div className="m-rowact w-racts m-ph-z" role="cell" onClick={(e) => e.stopPropagation()}>
                  {st.tone === "ready" ? <ShareButton study={x} onOpen={setSharing} /> : null}
                  {proposalsSoonNow() ? null : (
                    <button type="button" className="m-btn m-btn-sm m-btn-secondary" disabled={st.tone !== "ready"} title={st.tone !== "ready" ? "Finish it first: a proposal uses ready case studies" : undefined} onClick={() => proposalWithCases(c, [x.id], null)}>
                      Use in proposal
                    </button>
                  )}
                  <More
                    label={`More for ${nm}`}
                    items={() => [
                      { t: "Edit", icon: "pen", go: () => setEditing(x) },
                      ...(!x.quote?.text?.trim() ? [{ t: "Ask for a quote", icon: "send" as const, go: () => setAsk(x) }] : []),
                      { t: x.showOnCard ? "Take it off my card" : "Show on my Fractionals card", icon: "user", sub: "The client stays hidden unless you name it", go: () => void setCard(x, !x.showOnCard) },
                      { t: x.client.named ? "Stop naming the client in proposals" : "Name the client in proposals", icon: "eye", sub: x.client.named ? "Proposals will say its industry and size" : "Off: proposals say its industry and size", go: () => void setNamed(x, !x.client.named) },
                      "-",
                      { t: "Remove", icon: "trash", danger: true, go: () => void remove(x) },
                    ]}
                  />
                </div>
              </div>
            );
          })}
          {!shown.length && (
            <p className="m-small" style={{ padding: 18 }}>
              Nothing matches.{" "}
              <button type="button" className="w-link" onClick={() => (setQ(""), setTag("all"))}>
                Show all
              </button>
            </p>
          )}
        </div>
      )}
      <p className="w-help ev3-foot">Private to you. Building a case study never costs credits. In a proposal the client reads as its industry and size unless you switch its name on.</p>
      <div className="w3-host ev3-proof">
        <ExportProof />
      </div>
      {sharing && <ShareSheet study={sharing} kit={!!kit} onClose={() => setSharing(null)} />}
      {built && <CasePageSheet study={built} onCase={(x) => (put(x), setBuilt(x))} onChange={() => (setEditing(built), setBuilt(null))} onShare={() => (setSharing(built), setBuilt(null))} onClose={() => setBuilt(null)} />}
      {ask && <QuoteAskSheet c={ask} me={{ name: c.me.name }} onClose={() => setAsk(null)} />}
      {editing && (
        <Drawer
          wide
          label={titleOf(editing)}
          onClose={() => setEditing(null)}
          head={
            <div className="w-row" style={{ gap: 14 }}>
              <CoLink id={find(editing.companyId, editing.client.name)?.c.id} label={`Open ${editing.client.name || editing.client.label || "the company"}`}>
                <CoMark i={find(editing.companyId, editing.client.name)} name={editing.client.name || editing.client.label} s={48} />
              </CoLink>
              <div style={{ minWidth: 0 }}>
                <h2 className="m-h3">
                  <CoLink id={find(editing.companyId, editing.client.name)?.c.id}>{editing.client.name || editing.client.label || "Client company"}</CoLink>
                </h2>
                <p className="m-small">{[editing.role, editing.dates].filter(Boolean).join(" · ")}</p>
              </div>
            </div>
          }
        >
          <div className="w-row ev3-switches">
            <span style={{ flex: 1 }}>Name the client in proposals</span>
            <Switch sm on={editing.client.named} label="Name the client in proposals" set={(v) => void setNamed(editing, v)} />
          </div>
          <div className="w-row ev3-switches">
            <span style={{ flex: 1 }}>Show on my Fractionals card</span>
            <Switch sm on={editing.showOnCard} label="Show on my Fractionals card" disabled={statusOf(editing).tone !== "ready"} set={(v) => void setCard(editing, v)} />
          </div>
          <ul className="ev-tiles w3-host ev3-form">
            {!editing.id && handoff?.back ? <p className="m-small" data-handoff>From your proposal. Fill in what happened; the results are yours to add. Saving takes you back to the proposal.</p> : null}
            {editing.usedIn.length > 0 && !proposalsSoonNow() && (
              <p className="m-small" data-used-in>
                Used in {editing.usedIn.length === 1 ? "1 proposal" : `${editing.usedIn.length} proposals`}:{" "}
                {editing.usedIn.map((pid, i) => (
                  <span key={pid}>
                    {i ? ", " : ""}
                    <a href={`/?p=proposals&pr=${pid}`} style={{ fontWeight: 600, textDecoration: "underline" }}>{propTitles[pid] ?? `Proposal ${i + 1}`}</a>
                  </span>
                ))}
                . Only you see this.
              </p>
            )}
            <CaseForm
              key={editing.id}
              c={editing}
              catalogue={catalogue}
              onCancel={() => setEditing(null)}
              onSaved={(y) => (put(y), setEditing(null), toast("Saved."), !editing.id && handoff?.back ? backToProposal(handoff.back, y) : undefined)}
              onRemoved={(id) => (setCases((cs) => (cs ?? []).filter((y) => y.id !== id)), setEditing(null), toast("The case study is removed. Proposals already sent keep what they said."))}
              onUse={proposalsSoonNow() ? null : (id) => proposalWithCases(c, [id], null)}
            />
          </ul>
        </Drawer>
      )}
    </>
  );
}

/** Relevant case study: a company from the pipeline, and the ready case studies against it, in words. */
function Matcher({ cases }: { cases: Study[] }) {
  const c = useApp();
  const find = useCoFinder();
  const pipe = usePipeline(true).view;
  const options = useMemo(() => (pipe?.entries ?? []).filter((e) => e.name && !["lost", "notnow", "quiet", "won"].includes(e.stage)).map((e) => ({ id: e.company, name: e.name! })), [pipe]);
  const [co, setCo] = useState<string | null>(null);
  const pick = co ?? options[0]?.id ?? null;
  const [res, setRes] = useState<{ id: string; cases: RankedCase[]; skipped: number } | { id: string; error: string } | null>(null);
  useEffect(() => {
    if (!pick) return;
    let live = true;
    void matchFor(pick).then((r) => live && setRes({ id: pick, ...r }));
    return () => {
      live = false;
    };
  }, [pick, cases.length]);
  const byId = new Map(cases.map((x) => [x.id, x]));
  const got = res && res.id === pick ? res : null;
  return (
    <section className="m-panel m-tabbed ev-match" aria-label="Relevant case study">
      <div className="ev-match-l">
        <span className="m-eyebrow tab am">
          <WIc n="spark" /> Relevant case study
        </span>
        <h2 className="m-h3 ev3-q">Which of your stories fits this client?</h2>
        {options.length ? (
          <label className="w-field">
            <span>For</span>
            <select className="w-sel" value={pick ?? ""} onChange={(e) => setCo(e.target.value)}>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <p className="m-small">Matched on industry, stage, size and the problem.</p>
      </div>
      <div className="ev-match-r">
        {!options.length ? (
          <div className="ev3-mnone">
            <p className="w-help">Merlin shows which of your stories fits each company in your pipeline.</p>
            <button type="button" className="w-link" onClick={() => c.openPage("pipeline")}>
              Open your pipeline <WIc n="arrow" />
            </button>
          </div>
        ) : !got ? (
          <Skel rows={2} />
        ) : "error" in got ? (
          <p className="w-help">{got.error}</p>
        ) : !got.cases.length ? (
          <p className="w-help">No ready case study to match yet{got.skipped ? `: ${plural(got.skipped, "draft")} still to finish` : ""}.</p>
        ) : (
          got.cases.slice(0, 3).map((m) => {
            const x = byId.get(m.caseId);
            const nm = x?.client.name || x?.client.label || "Client company";
            return (
              <div key={m.caseId} className="ev-mrow">
                <CoLink id={x ? find(x.companyId, x.client.name)?.c.id : null} label={`Open ${nm}`}>
                  <CoMark i={x ? find(x.companyId, x.client.name) : null} name={nm} />
                </CoLink>
                <div style={{ minWidth: 0 }}>
                  <b>
                    <CoLink id={x ? find(x.companyId, x.client.name)?.c.id : null}>{nm}</CoLink>
                  </b>{" "}
                  <span className="m-small">· {m.title}</span>
                  <p className="ev-why">
                    {m.same.length ? `Same: ${m.same.join(", ")}.` : ""}
                    {m.diff.length ? <em> Different: {m.diff.join(", ")}.</em> : null}
                  </p>
                </div>
                <span className={`ev-band ${BAND_CLS[m.label]}`}>{m.label}</span>
                {proposalsSoonNow() ? null : (
                  <button type="button" className={`m-btn m-btn-sm ${m.closest ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => proposalWithCases(c, [m.caseId], pick)}>
                    Use in proposal
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
