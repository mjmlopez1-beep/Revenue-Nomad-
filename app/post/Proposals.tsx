"use client";

/**
 * Proposals (?p=proposals, under Yours): the member's proposals and the documents they send to
 * sign, in one list with their status (Draft, Sent, Viewed, Signed, Declined, Voided), and the
 * way to make each.
 *
 * The page opens with one action, "New proposal from a call" (ProposalStart.tsx): the company,
 * the transcript or notes, a template (theirs or ours), Draft. "Send a contract to sign" opens Contracts
 * (contracts/ContractsHome.tsx): drop a PDF, Merlin places the fields, review, send. "My templates" holds the past
 * proposals the member uploaded.
 *
 * A proposal opens as the client will read it, one document: tap a section to edit its text and
 * fill its blanks in place. What winning proposals do and the risk flags fold into one line ("3
 * things to fix"). The sections' order, adding one, who signs, what to charge and the lines kept
 * from the call are in the side menu (a sheet on phones). Changes save as they are made. A change
 * after sending makes a new version (the server voids the old link), so a sent proposal opens
 * read-only until the member says to change it.
 *
 * Building is Close (ProposalsView.canBuild; the trial is Close). After the trial, without it,
 * the page lists what they made, read only, with the Close prompt (CloseBuildPrompt): New
 * proposal and My templates' upload open the plans, and their saved templates stay listed, kept
 * for when they upgrade.
 */
import { Loading } from "./states";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import type { View } from "@/lib/tableTypes";
import type { DiscoveryNote, ProposalBlock, ProposalRec, ProposalsView, SignerInfo, TemplateChoice } from "@/lib/proposals/types";
import type { DocumentRec } from "@/lib/documents/types";
import { BLOCKS, DISCOVERY_TARGET, acceptInto, blanksOf, blockDef, blockFields, checklist, docFields, fieldLabel, fill, guidanceFor, makeBlock, riskFlags, templateDef } from "@/lib/proposals/library";
import { adviceFromView } from "@/lib/proposals/rates";
import { closeHidden, PRICES } from "@/lib/billing/rules";
import { planShow } from "@/lib/soon";
import { IconCheck, IconChevron, IconPencil, IconPlus, IconX, useToast, errorText } from "../ui/shared";
import { Prop } from "../ui/fractions/art";
import { EmptyState, PageHead } from "../ui/system";
import { Problem } from "../ui/Problem";
import { Sheet } from "./ui";
import { useMedia } from "./hooks";
import { openPlans } from "./Billing";
import { DocText, dayOf } from "../sign/doc";
import type { CoInfo } from "./model";
import { dropWantCases, peekWantCases, startDone, startProposal, peekWantCompany } from "./WriteProposal";
import { StartSheet, TEMPLATE_ACCEPT, uploadTemplate } from "./ProposalStart";
import { AddBlock, AlertGrid, AutoText, CallPanel, ProposalStatus, RatePanel, SendPanel, SendSheet, SendStatus, SignerCard, api } from "./ProposalParts";
import { DocBuilder } from "./DocBuilder";
import { ContractsHome } from "./contracts/ContractsHome";
import { ChangeItPanel, VersionsList, VersionsSheet } from "./ChangeIt";
import { withChange, type ChangeProposal } from "@/lib/proposals/changeShape";
import { LinkCompany } from "./ProposalLink";
import { ActivityPanel, itemDone, peekItem, useOpenItem } from "./Activity";
import { fixesFor } from "./proposalFixes";
import { okToLeave as leaveOk, useLeaveGuard } from "./leaveGuard";
import { PricingEditor } from "./PricingEditor";
import { GranolaCallPicker } from "./GranolaCallPicker";
import { useGranola } from "./granolaClient";
import "../sign/sign.css";
import { TeamBlockOffer } from "./PeerSheets";
import { useAppMaybe } from "./shell/pages";
import { Proposals3 } from "./proposals3/Proposals3";
import { ProposalsHome, type StartMode } from "./proposalsPage/ProposalsHome";
import { EditorFrame, type SideTab } from "./proposalsPage/EditorFrame";
import { openContract } from "./contracts/open";
import { Home2, type Home2Props, type Launch } from "./proposalsPage/Home2";
import { Rail2 } from "./proposalsPage/Rail2";
import { SendSheetHost, noteInVoice, openSend, signersOf } from "./proposalsPage/SendSheet";
import { useLive } from "./Live";
import { fieldLabel as labelOf } from "@/lib/proposals/library";
import { rateMath } from "@/lib/proposals/rates";
import { blanksWithPlaceOf, fillWords, readyWords } from "./proposalsPage/progress";
import { mergeWritten, type WrittenSection } from "@/lib/proposals/written";
import { proposalRate } from "@/lib/proposals/rates";
import { moneyOf as moneyOf0 } from "@/lib/proposals/library";
import { OPERATOR_AGREEMENT, SENIOR_OPERATOR } from "@/lib/proposals/operatorLib";
import type { BriefMiss, CallBrief } from "@/lib/proposals/brief";
import { DeckView } from "./proposalsPage/Deck";
import { openSend as openContractSend } from "./contracts/SendSheet";
import { historyStep } from "./proposalsPage/historyStep";
import { HEARD_WAIT, leftWords, problemsInWords, sendProblems } from "@/lib/proposals/sendCheck";
import { AI_TIMEOUT_MS, aiStartNow, rateMayFill } from "./proposalsPage/progress";
import "./proposals.css";

const NETWORK = "Merlin couldn't be reached. Check your connection and try again.";
/** The upgrade prompt where building is refused (lib/proposals/mine.ts CLOSE_BUILD says the same). */
export const CLOSE_BUILD_WORDS = `Building proposals in Merlin is on Ultra: $${PRICES.closeMonth} a month, or $${PRICES.closeYear} a year. Your proposals and saved templates are kept, and come back when you upgrade.`;

/** The Close prompt where building is refused: the plan tag, the words, See the Close plan. */
export function CloseBuildPrompt({ compact }: { compact?: boolean }) {
  // Close hidden (lib/soon.ts): contracts are on Pro. Proposals coming soon: the prompt is about contracts.
  const hidden = closeHidden();
  const soon = planShow().soon.includes("proposals");
  const tier = hidden ? "Pro" : "Ultra";
  const words = hidden || soon ? `Sending your own contracts for e-signature is on ${tier}: ${hidden ? `$${PRICES.month} a month, or $${PRICES.year} a year` : `$${PRICES.closeMonth} a month, or $${PRICES.closeYear} a year`}.` : CLOSE_BUILD_WORDS;
  return (
    <div className="pp-free" data-plan="free" data-close-build role="status">
      <span className="bl-tag bl-tag-lock">{tier}</span>
      <p>{compact ? words.split(". Your")[0].replace(/\.?$/, ".") : words}</p>
      <button type="button" className="btn btn-sm" onClick={() => openPlans("proposals")}>
        See the {tier} plan
      </button>
    </div>
  );
}

async function load(): Promise<ProposalsView | { error: string }> {
  try {
    const r = await fetch("/api/proposals", { headers: { accept: "application/json" } });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { error: errorText(r.status, j.error, "Proposals didn't load. Try again.") };
  } catch {
    return { error: NETWORK };
  }
}

type Row = { kind: "proposal"; p: ProposalRec; at: string } | { kind: "document"; d: DocumentRec; at: string };

/** A screen above the Proposals list, as its address says it. */
type Sub = { pr?: string; dc?: string; new?: boolean; ct?: boolean };
const SUB_KEYS = ["pr", "dc", "new", "ct"] as const;
const isSub = (x: Sub) => !!(x.pr || x.dc || x.new || x.ct);
const subNow = (): Sub => {
  const q = new URLSearchParams(window.location.search);
  if (q.get("p") !== "proposals") return {};
  return { pr: q.get("pr") ?? undefined, dc: q.get("dc") ?? undefined, new: q.get("new") === "1", ct: q.get("ct") === "1" };
};
/** This address with the screen's key in place of any other's (the rest of the address stays). */
const subUrl = (x: Sub): string => {
  if (typeof window === "undefined") return "";
  const q = new URLSearchParams(window.location.search);
  for (const k of SUB_KEYS) q.delete(k);
  q.set("p", "proposals");
  if (x.pr) q.set("pr", x.pr);
  else if (x.dc) q.set("dc", x.dc);
  else if (x.new) q.set("new", "1");
  else if (x.ct) q.set("ct", "1");
  return `${window.location.pathname}?${q.toString()}`;
};

/* ================= the page ================= */

/** A home drawn in place of Home2 (the new design's, RN_UI3), with the same props and three more. */
export type HomeSlot = ComponentType<Home2Props & { onOpenTab?: (id: string, tab: SideTab) => void; onGone?: (id: string) => void }>;

export function ProposalsPage({ view, infos, home2, onSub }: { view: View; infos: CoInfo[]; /** The new design's home (RN_UI3); absent, Home2. */ home2?: HomeSlot; /** The new design's breadcrumb: the proposal open, or null on the list. */ onSub?: (title: string | null) => void }) {
  const toast = useToast();
  const [data, setData] = useState<ProposalsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A proposal the address named (the connector's edit link), or the company "Write a proposal" was pressed on.
  const [openId, setOpenId] = useState<string | null>(() => peekItem("pr") ?? startProposal());
  const [openDoc, setOpenDoc] = useState<string | null>(() => peekItem("dc"));
  // The bell or Home opened one while Proposals was already open.
  useOpenItem(useCallback((x: { pr?: string; dc?: string }) => (x.pr ? (setOpenDoc(null), setOpenId(x.pr)) : (setOpenId(null), setOpenDoc(x.dc ?? null))), []));
  const [starting, setStarting] = useState<{ companyId: string | null; mode?: StartMode; templateId?: string } | null>(() => {
    const c = peekWantCompany();
    // Evidence Bank's Use in a new proposal opens the start too, with the cases for Proof.
    return c ? { companyId: c } : typeof window !== "undefined" && (subNow().new || peekWantCases()) ? { companyId: null } : null;
  });
  // The new look (RN_UI2): the list page of Proposals.dc.html, the start as a panel on it, and the editor in three columns.
  const app = useAppMaybe();
  const ui2 = !!app?.ui2;
  // The one-screen Proposals (RN_PROPOSALS2): the server says so in ProposalsView.v2; only with the new look.
  const v2 = ui2 && !!data?.v2;
  // A proposal opened by a tap on the home: when the tap was, and what Merlin does next.
  const [launch, setLaunch] = useState<(Launch & { id: string }) | null>(null);
  // The editor's right panel opens at this tab (the list's Countersign opens Send).
  const [openTab, setOpenTab] = useState<SideTab | null>(null);
  // The new look: a contract (a document sent to sign) opens on Contracts, its own page (contracts/open.ts), from
  // an old address (?p=proposals&dc=<id>), the bell or Home. This entry becomes Contracts', so Back skips it.
  const toContracts = useCallback(
    (id?: string | null) => {
      if (!app) return;
      if (id)
        try {
          const u = new URL(window.location.href);
          for (const k of SUB_KEYS) u.searchParams.delete(k);
          u.searchParams.set("p", "contracts");
          u.searchParams.set("dc", id);
          window.history.replaceState(window.history.state, "", u.pathname + u.search);
        } catch {}
      openContract(app, id);
    },
    [app],
  );
  useEffect(() => {
    if (!ui2 || !openDoc) return;
    const id = openDoc;
    setOpenDoc(null);
    toContracts(id);
  }, [ui2, openDoc, toContracts]);
  const [fixFirst, setFixFirst] = useState<string[]>([]);
  const [templates, setTemplates] = useState(false);
  // "Send a document to sign": Contracts (contracts/ContractsHome.tsx), and a line for the field placer when it opens from there.
  const [contract, setContract] = useState(() => typeof window !== "undefined" && subNow().ct === true);
  const [docNotice, setDocNotice] = useState<string | null>(null);
  // Granola's status (granolaClient.ts), read once a page load: the start sheet's "From Granola" shows only while it is on.
  const granola = useGranola();
  const reload = useCallback(async () => {
    const r = await load();
    if ("error" in r) setError(r.error);
    else setData(r), setError(null);
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  const put = useCallback((p: ProposalRec) => setData((d) => (d ? { ...d, proposals: [p, ...d.proposals.filter((x) => x.id !== p.id)] } : d)), []);
  const putDoc = useCallback((x: DocumentRec) => setData((d) => (d ? { ...d, documents: [x, ...d.documents.filter((y) => y.id !== x.id)] } : d)), []);
  const open = data?.proposals.find((p) => p.id === openId) ?? null;
  const doc = data?.documents.find((x) => x.id === openDoc) ?? null;
  useEffect(() => {
    if (data) startDone(), itemDone();
  }, [data]);
  // A link to a proposal or document that isn't there (deleted, or not this member's): said, and the list instead.
  useEffect(() => {
    if (!data) return;
    if (openId && !open) toast("That proposal isn't there anymore. Here are your proposals.", true), setOpenId(null);
    if (openDoc && !doc) toast("That document isn't there anymore. Here are your proposals.", true), setOpenDoc(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, openId, openDoc]);

  /*
   * Each screen here has its own address (?p=proposals&pr=<id>, &dc=<id>, &new=1 for a proposal
   * from a call, &ct=1 for Contracts), so a reload reopens it and Back returns to the list. Leaving
   * one with work not saved asks first (leaveGuard.ts).
   */
  const sub: Sub = open ? { pr: open.id } : doc ? { dc: doc.id } : starting && data?.canBuild ? { new: true } : contract ? { ct: true } : {};
  const subKey = subUrl(sub);
  const wasSub = useRef(false);
  useEffect(() => {
    if (!data) return;
    const here = `${window.location.pathname}${window.location.search}`;
    const deeper = isSub(sub);
    try {
      const st = window.history.state ?? {};
      if (subKey !== here) {
        // A sheet closing with this change (the start sheet, on the old look) has its own entry on top and takes it off
        // while the state still names it: this screen takes that entry's place instead, so the sheet's Back can't undo the open.
        const step = historyStep(st, deeper);
        if (step.op === "push") window.history.pushState(step.state, "", subKey);
        else if (step.op === "back") window.history.back();
        else window.history.replaceState(step.state, "", subKey);
      } else if (deeper && !st.prSub) {
        // Opened straight from a link or a reload: the list goes under it, so Back returns to the list.
        window.setTimeout(() => {
          try {
            const now = window.history.state ?? {};
            if (now.prSub || subUrl(subNow()) !== subKey) return;
            window.history.replaceState(now, "", subUrl({}));
            window.history.pushState({ ...now, tpSheet: undefined, prSub: true }, "", subKey);
          } catch {}
        }, 0);
      }
    } catch {}
    // Back on the list from a screen above it: keyboard focus on the list's heading.
    if (!deeper && wasSub.current)
      window.requestAnimationFrame(() => {
        const h = document.querySelector<HTMLElement>(".pp-page h1, .pz > h1");
        if (h) (h.tabIndex = -1), h.focus({ preventScroll: true });
      });
    wasSub.current = deeper;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subKey, !!data]);
  // Back and Forward: the address says which screen. Leaving one with work not saved asks first, and stays when they say no.
  useEffect(() => {
    const onPop = () => {
      const want = subNow();
      if (subUrl(want) === subUrl(subRef.current)) return;
      if (!leaveOk()) {
        try {
          window.history.pushState({ ...(window.history.state ?? {}), prSub: true, tpSheet: undefined }, "", subUrl(subRef.current));
        } catch {}
        return;
      }
      setOpenId(want.pr ?? null);
      setOpenDoc(want.pr ? null : want.dc ?? null);
      setStarting(want.new ? { companyId: null } : null);
      setContract(!!want.ct);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const subRef = useRef(sub);
  subRef.current = sub;
  // Esc on a screen here: never while typing in a field; else one step up, to the list (asking first when there is work to lose).
  // Never out of the editor (UX-16): with a proposal open Esc closes a menu and nothing else. Leaving is "Back to Proposals".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || !isSub(subRef.current)) return;
      if (subRef.current.pr) return;
      e.preventDefault();
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (!leaveOk()) return;
      setOpenId(null), setOpenDoc(null), setStarting(null), setContract(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);


  // The new design's breadcrumb follows the screen (RN_UI3 only: onSub is absent otherwise).
  useEffect(() => onSub?.(open ? open.company.name || open.title : starting && data?.canBuild ? "New proposal" : contract ? "Send a contract" : null), [onSub, open, starting, contract, data?.canBuild]);
  // Proposals, rebuilt (RN_PROPOSALS3, on for this member): its own intake, outline, editor and states. A proposal made the earlier way still opens in the editor below.
  // A new proposal asked for elsewhere (Today, Pipeline, a company, the Evidence Bank) opens its builder on that company or those cases.
  if (data?.v3 && !openDoc && !(openId && data.proposals.some((p) => p.id === openId && !p.p3))) {
    const co = starting?.companyId ? infos.find((i) => i.c.id === starting.companyId) : undefined;
    return (
      <>
        {starting && !data.canBuild && <CloseBuildPrompt />}
        <Proposals3
          list={data}
          initial={openId}
          start={starting && data.canBuild ? { companyId: starting.companyId, companyName: co && !co.c.hidden ? co.c.name : "", caseIds: peekWantCases() ?? [] } : null}
          onStarted={() => (dropWantCases(), setStarting(null))}
          onLegacy={setOpenId}
          onSub={onSub}
          reload={() => void reload()}
        />
      </>
    );
  }
  if (open && data)
    return (
      <Editor
        key={open.id}
        initial={open}
        data={data}
        view={view}
        toFix={fixFirst}
        onSaved={put}
        onBack={() => (setOpenId(null), setFixFirst([]))}
        onGone={(id) => (setData((d) => (d ? { ...d, proposals: d.proposals.filter((x) => x.id !== id) } : d)), setOpenId(null))}
        onOpen={(p) => (put(p), setOpenId(p.id))}
        ui2={ui2}
        tab={openTab}
        v2={v2}
        launch={launch?.id === open.id ? launch : null}
      />
    );
  if (doc && data && !ui2)
    return (
      <DocBuilder
        key={doc.id}
        notice={docNotice}
        initial={doc}
        data={data}
        infos={infos}
        onSaved={putDoc}
        onBack={() => (setOpenDoc(null), setDocNotice(null))}
        onGone={(id) => (setData((d) => (d ? { ...d, documents: d.documents.filter((x) => x.id !== id) } : d)), setOpenDoc(null))}
        onOpen={(x) => (putDoc(x), setOpenDoc(x.id))}
      />
    );
  /** The start: today's full screen, or the new look's panel on the list (from a call, a template or blank). */
  const startSheet = (layout: "page" | "panel", mode: StartMode = "call", templateId?: string) =>
    data && (
      <StartSheet
        key={layout === "panel" ? `${mode}:${templateId ?? ""}:${starting?.companyId ?? ""}` : "page"}
        layout={layout}
        mode={mode}
        templateId={templateId}
        onDrafted={put}
        view={view}
        data={data}
        infos={infos}
        companyId={starting?.companyId ?? null}
        onClose={() => (dropWantCases(), setStarting(null))}
        onTemplate={(t) => setData((d) => (d ? { ...d, templates: [t, ...d.templates] } : d))}
        onMade={(p, toFix) => (put(p), setStarting(null), setFixFirst(toFix ?? []), setOpenTab(null), setOpenId(p.id))}
        // From Granola (GranolaCallPicker.tsx): only while Granola is switched on for Merlin (RN_GRANOLA). Off, there is no Granola card and paste or drop works as before.
        granolaFirst={!!granola.status?.connected}
        granolaSlot={
          granola.status?.on
            ? (o) => (
                <GranolaCallPicker
                  companyId={o.companyId}
                  companyName={o.companyName}
                  pickedId={o.pickedId}
                  onPick={(c) => o.onPick({ transcript: c.text, attendees: c.attendees.map((a) => ({ name: a.name || undefined, email: a.email || undefined })), noteId: c.noteId, when: c.when })}
                  onPaste={o.onPaste}
                />
              )
            : undefined
        }
      />
    );
  if (starting && data && data.canBuild && !ui2) return startSheet("page");
  if (contract && data)
    return (
      <ContractsHome
        data={data}
        onBack={() => setContract(false)}
        onSaved={putDoc}
        onManual={(x, notice) => (putDoc(x), setDocNotice(notice ?? null), setContract(false), setOpenDoc(x.id))}
        onOpenDoc={(x) => (putDoc(x), setDocNotice(null), setContract(false), setOpenDoc(x.id))}
      />
    );

  if (ui2 && !data)
    return error ? (
      <Problem title="Proposals didn't load" onRetry={() => void reload()} reload={false} on="bg">
        {error}
      </Problem>
    ) : (
      <div className="pz">
        <Loading line="Loading your proposals" shape="cards" rows={4} />
      </div>
    );
  const HomeNow = home2 ?? Home2;
  /** A template from My templates (or Merlin's), opened as a new proposal; the sheet says why if it can't. */
  const startFromTemplate = async (templateId: string): Promise<string | null> => {
    const r = await api<ProposalRec & { proposal?: ProposalRec }>(v2 ? { op: "quick", templateId } : { op: "create", templateId });
    if (r.error) return r.error;
    const pr = v2 ? r.proposal : r;
    if (!pr?.id) return "That template didn't open. Try again.";
    put(pr);
    setTemplates(false);
    setLaunch(null);
    setOpenTab(null);
    setFixFirst([]);
    setOpenId(pr.id);
    return null;
  };
  if (v2 && data)
    return (
      <>
        <HomeNow
          data={data}
          view={view}
          infos={infos}
          onOpen={(id, l) => (setLaunch(l ? { ...l, id } : null), setOpenTab(null), setFixFirst([]), setOpenId(id))}
          onPut={put}
          onContracts={() => toContracts()}
          onTemplates={() => setTemplates(true)}
          onLearned={(ts) => (setData((d) => (d ? { ...d, templates: [...ts.map((t) => ({ id: t.id, title: t.title, about: t.fileName, mine: true, open: true, sections: t.blocks.length })), ...d.templates] } : d)), toast(ts.length ? `Saved ${ts[0].title} to your templates.${ts.length > 1 ? " Its agreement is saved as a template too." : ""} Open it from Templates.` : "Saved to your templates."))}
          closePrompt={<CloseBuildPrompt />}
          {...(home2 ? { onOpenTab: (id: string, tab: SideTab) => (setLaunch(null), setOpenTab(tab), setFixFirst([]), setOpenId(id)), onGone: (id: string) => setData((d) => (d ? { ...d, proposals: d.proposals.filter((x) => x.id !== id) } : d)) } : {})}
        />
        {templates && <TemplatesSheet data={data} onClose={() => setTemplates(false)} onChange={(t) => setData((d) => (d ? { ...d, templates: t } : d))} onUse={startFromTemplate} />}
      </>
    );
  if (ui2 && data)
    return (
      <ProposalsHome
        data={data}
        start={starting && data.canBuild ? { mode: starting.mode ?? "call", templateId: starting.templateId } : null}
        onStart={(x) => setStarting(x ? { companyId: starting?.companyId ?? null, mode: x.mode, templateId: x.templateId } : null)}
        startPanel={(mode, templateId) => startSheet("panel", mode, templateId)}
        onOpen={(id, tab) => (setOpenTab(tab ?? null), setFixFirst([]), setOpenId(id))}
        onContracts={() => toContracts()}
        onTemplates={(t) => setData((d) => (d ? { ...d, templates: t } : d))}
        onPut={put}
        onGone={(id) => setData((d) => (d ? { ...d, proposals: d.proposals.filter((x) => x.id !== id) } : d))}
        closePrompt={<CloseBuildPrompt />}
        granola={{ on: !!granola.status?.on, connected: !!granola.status?.connected }}
        pageHead={!!home2}
      />
    );

  const rows: Row[] = data
    ? [...data.proposals.map((p) => ({ kind: "proposal" as const, p, at: p.updatedAt })), ...data.documents.map((d) => ({ kind: "document" as const, d, at: d.updatedAt }))].sort((a, b) => b.at.localeCompare(a.at))
    : [];
  const mine = data?.templates.filter((t) => t.mine) ?? [];

  return (
    <div className="page-wide pp-page">
      <PageHead
        title="Proposals"
        lead="Drop in the call, pick a template, and Merlin drafts it in your words with the price and the next 90 days. Send it for signature, and your pipeline moves."
        art={<Prop name="ledger" height={72} on="bg" />}
        actions={
          <button type="button" className="btn btn-pine btn-lg pp-hero-go" onClick={() => (data && !data.canBuild ? openPlans("proposals") : setStarting({ companyId: null }))} disabled={!data}>
            <IconPlus /> New proposal from a call
          </button>
        }
      />
      <div className="pp-hero">
        <div className="pp-hero-more">
          <button type="button" className="tp-flink" disabled={!data} onClick={() => setContract(true)}>
            Send a contract to sign
          </button>
          <span aria-hidden>·</span>
          <button type="button" className="tp-flink" disabled={!data} onClick={() => setTemplates(true)}>
            My templates{mine.length ? ` (${mine.length})` : ""}
          </button>
        </div>
      </div>
      {data && !data.canBuild && <CloseBuildPrompt />}
      {/* Nothing here yet: the page says it didn't load, in plain words, with Try again. Later errors keep the list and say so above it. */}
      {error && !data && (
        <Problem title="Proposals didn't load" onRetry={() => void reload()} reload={false} on="bg">
          {error}
        </Problem>
      )}
      {error && data && (
        <p className="pp-err" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <Loading line="Loading your proposals" shape="cards" rows={4} />}
      {data && rows.length === 0 && (
        <EmptyState spot="noMessages" title="Nothing sent yet">
          Proposals sent within 48 hours of the call win more often. Start from the call while it&#39;s fresh.
        </EmptyState>
      )}
      {rows.length > 0 && (
        <ul className="pp-list" aria-label="Proposals and documents">
          {rows.map((r) =>
            r.kind === "proposal" ? (
              <li key={r.p.id}>
                <button type="button" className="pp-row" onClick={() => setOpenId(r.p.id)}>
                  <span className="pp-row-main">
                    <span className="pp-row-t">{r.p.title}</span>
                    <span className="pp-row-s">
                      Proposal · {r.p.company.name || "No company yet"} · {r.p.send?.signer ? `${r.p.send.signer.name} · ` : ""}
                      {r.p.status === "draft" ? `Edited ${dayOf(r.p.updatedAt)}` : r.p.status === "signed" ? `Signed ${dayOf(r.p.send?.memberMode === "after" ? r.p.send?.memberSignedAt : r.p.send?.signedAt)}` : r.p.status === "client_signed" ? `Client signed ${dayOf(r.p.send?.signedAt)}` : `Sent ${dayOf(r.p.send?.sentAt)}`}
                    </span>
                  </span>
                  <ProposalStatus status={r.p.status} />
                </button>
              </li>
            ) : (
              <li key={r.d.id}>
                <button type="button" className="pp-row" onClick={() => setOpenDoc(r.d.id)}>
                  <span className="pp-row-main">
                    <span className="pp-row-t">{r.d.title}</span>
                    <span className="pp-row-s">
                      Document · {r.d.company.name || r.d.fileName}
                      {r.d.signers.length ? ` · ${r.d.signers.filter((x) => x.status === "signed").length} of ${r.d.signers.length} signed` : ""} ·{" "}
                      {r.d.status === "draft" ? `Edited ${dayOf(r.d.updatedAt)}` : r.d.status === "signed" ? `Signed ${dayOf(r.d.completedAt)}` : `Sent ${dayOf(r.d.sentAt)}`}
                    </span>
                  </span>
                  <ProposalStatus status={r.d.status} />
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      {templates && data && <TemplatesSheet data={data} onClose={() => setTemplates(false)} onChange={(t) => setData((d) => (d ? { ...d, templates: t } : d))} onUse={startFromTemplate} />}
    </div>
  );
}

/* ================= My templates ================= */

function TemplatesSheet({ data, onClose, onChange, onUse }: { data: ProposalsView; onClose: () => void; onChange: (t: TemplateChoice[]) => void; /** Open a new proposal from this template; the error words, or null when it opened. */ onUse?: (templateId: string) => Promise<string | null> }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [using, setUsing] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const mine = data.templates.filter((t) => t.mine);
  const ours = data.templates.filter((t) => !t.mine && t.open);
  const use = async (t: TemplateChoice) => {
    if (!onUse || using) return;
    setUsing(t.id);
    const e = await onUse(t.id);
    setUsing(null);
    if (e) toast(e, true);
  };
  const useBtn = (t: TemplateChoice) =>
    onUse && data.canBuild ? (
      <button type="button" className="btn btn-sm" data-use={t.id} aria-label={`Start a proposal from ${t.title}`} aria-busy={using === t.id} disabled={!!using} onClick={() => void use(t)}>
        {using === t.id ? "Opening" : "Use"}
      </button>
    ) : null;
  const add = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    const r = await uploadTemplate(f);
    setBusy(false);
    if (r.error || !r.id) return toast(r.error ?? "That file didn't read.", true);
    onChange([{ id: r.id, title: r.title ?? f.name, about: f.name, mine: true, open: true, sections: r.blocks?.length ?? 0 }, ...data.templates]);
    toast(`Added ${r.title}.`);
  };
  const remove = async (t: TemplateChoice) => {
    if (!window.confirm(`Delete ${t.title}? Proposals you made from it stay.`)) return;
    const r = await api<{ ok: boolean }>({ op: "template_delete", id: t.id });
    if (r.error) return toast(r.error, true);
    onChange(data.templates.filter((x) => x.id !== t.id));
  };
  return (
    <Sheet
      title="My templates"
      onClose={onClose}
      dialog
      className="pp-start"
      footer={
        data.canBuild ? (
          <button type="button" className="btn btn-pine btn-lg pp-wide" aria-busy={busy} disabled={busy} onClick={() => ref.current?.click()}>
            {busy ? "Reading it" : "Upload a past proposal or SOW"}
          </button>
        ) : (
          <button type="button" className="btn btn-pine btn-lg pp-wide" onClick={() => openPlans("proposals")}>
            See the Ultra plan
          </button>
        )
      }
    >
      <div className="pp-start-body">
        {!data.canBuild && <CloseBuildPrompt compact />}
        <p className="pp-help">A .docx, .pdf, .md or .txt you wrote before. Merlin reads its headings and text into sections, and drafts new ones in its structure and your words. Only you see it. The file itself isn&#39;t kept.</p>
        <input ref={ref} type="file" accept={TEMPLATE_ACCEPT} hidden onChange={(e) => (void add(e.target.files?.[0]), (e.target.value = ""))} />
        {mine.length === 0 ? (
          <p className="pp-muted">None yet. Merlin&#39;s own templates, from proposals that won, are always there.</p>
        ) : (
          <ul className="pp-mine">
            {mine.map((t) => (
              <li key={t.id}>
                <span>
                  <b>{t.title}</b>
                  <span className="pp-muted">
                    {t.about} · {t.sections} sections
                  </span>
                </span>
                <span className="pp-mine-act">
                  {useBtn(t)}
                  <button type="button" className="tp-iconbtn tp-iconbtn-sm" aria-label={`Delete ${t.title}`} onClick={() => void remove(t)}>
                    <IconX size={14} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {onUse && ours.length > 0 && (
          <>
            <p className="pp-help">Merlin&#39;s templates</p>
            <ul className="pp-mine">
              {ours.map((t) => (
                <li key={t.id}>
                  <span>
                    <b>{t.title}</b>
                    <span className="pp-muted">{t.about}</span>
                  </span>
                  {useBtn(t)}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Sheet>
  );
}

/* ================= the editor: the document as the client reads it ================= */

type Save = "saved" | "saving" | "retrying" | "error";

/** An edit that didn't reach the server yet, kept on this device until it does (the editor saves it when the proposal opens again). */
const stashKey = (id: string) => `rn-proposal-unsaved:${id}`;
/**
 * Proof the server filled from Evidence Bank as the proposal was linked to its company (store.ts
 * linkProposal): taken into the editor while its own Proof is still empty, so the next save of the
 * fields keeps it.
 */
const proofFromServer = (cur: ProposalRec, r: ProposalRec): Partial<ProposalRec> =>
  r.proofCases?.length && r.fields?.caseStudies && !cur.fields.caseStudies?.trim()
    ? { fields: { ...cur.fields, caseStudies: r.fields.caseStudies }, sources: { ...cur.sources, caseStudies: "evidence" }, proofCases: r.proofCases }
    : {};
const readStash = (id: string): { rev: number; body: Record<string, unknown> } | null => {
  try {
    const j = JSON.parse(window.localStorage.getItem(stashKey(id)) ?? "null");
    return j && typeof j.rev === "number" && j.body && typeof j.body === "object" ? j : null;
  } catch {
    return null;
  }
};
const writeStash = (id: string, v: { rev: number; body: Record<string, unknown> } | null) => {
  try {
    if (v && Object.keys(v.body).length) window.localStorage.setItem(stashKey(id), JSON.stringify(v));
    else window.localStorage.removeItem(stashKey(id));
  } catch {}
};
/** The proposal as the server has it now, or null. */
async function latestOf(id: string): Promise<ProposalRec | null> {
  try {
    const r = await fetch(`/api/proposals?id=${encodeURIComponent(id)}`, { headers: { accept: "application/json" } });
    return r.ok ? ((await r.json()) as ProposalRec) : null;
  } catch {
    return null;
  }
}
/**
 * What a change the server refused said, as text the member can copy and add again. Only what this
 * tab changed from the version it was editing (`base`) and that differs from the latest (`now`):
 * sections it never touched are left out, so copying back can't undo another tab's edit.
 */
function unsavedText(body: Record<string, unknown>, now: ProposalRec, base: ProposalRec): string {
  const out: string[] = [];
  if (typeof body.title === "string" && body.title !== now.title && body.title !== base.title) out.push(`Title: ${body.title}`);
  if (Array.isArray(body.blocks))
    for (const b of body.blocks as ProposalBlock[]) {
      const had = base.blocks.find((x) => x.id === b.id);
      if (had && had.body === b.body && had.title === b.title) continue;
      const was = now.blocks.find((x) => x.id === b.id);
      if (!was || was.body !== b.body || was.title !== b.title) out.push(`${b.title}\n${b.body}`);
    }
  if (body.fields && typeof body.fields === "object")
    for (const [k, v] of Object.entries(body.fields as Record<string, string>)) if (now.fields[k] !== v && base.fields[k] !== v && v) out.push(`${fieldLabel(k)}: ${v}`);
  return out.join("\n\n");
}

/** Why Merlin won't read the call for this member, in their words (the editor's progress line). */
const AI_STATE_WORDS = {
  off: "Merlin is off for drafting today. Paste your notes and fill in each section yourself.",
  plan: "Merlin reads calls on Ultra.",
  usedup: "No new proposals are left for now. Add more on Plan and billing.",
} as const;

function Editor({
  initial,
  data,
  view,
  toFix,
  onSaved,
  onBack,
  onGone,
  onOpen,
  ui2 = false,
  tab = null,
  v2 = false,
  launch = null,
}: {
  initial: ProposalRec;
  data: ProposalsView;
  view: View;
  toFix: string[];
  onSaved: (p: ProposalRec) => void;
  onBack: () => void;
  onGone: (id: string) => void;
  onOpen: (p: ProposalRec) => void;
  /** The new look: three columns, the right panel's tabs (EditorFrame.tsx). The saving below is the same. */
  ui2?: boolean;
  tab?: SideTab | null;
  /** The one-screen Proposals (RN_PROPOSALS2): the rail, the progress line, the Send sheet, and Merlin's two sections written live. */
  v2?: boolean;
  launch?: Launch | null;
}) {
  const toast = useToast();
  const phone = useMedia("(max-width: 1023px)");
  const [p, setP] = useState(initial);
  const [save, setSave] = useState<Save>("saved");
  const [changing, setChanging] = useState(false);
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  // Change it by talking (ChangeIt.tsx): a change shown before it's accepted, the one just saved, and Compare versions.
  const [preview, setPreview] = useState<ChangeProposal | null>(null);
  const [savedChange, setSavedChange] = useState<{ version: number; previous: number; changed: number } | null>(null);
  const [compare, setCompare] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(p);
  latest.current = p;
  const pending = useRef<Record<string, unknown>>({});
  // The revision the next save is made on: a save from a tab that is behind is refused (409), never written over another tab's edit.
  const rev = useRef(initial.rev);
  // The proposal as the server last had it (loaded or saved), without edits still on their way: what a conflict compares against.
  const saved = useRef(initial);
  const inflight = useRef(false);
  const tries = useRef(0);
  const retryAt = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Changed in another tab or window: the latest is loaded, and what didn't save is offered to copy.
  const [conflict, setConflict] = useState<{ text: string } | null>(null);
  const conflicts = useRef(0);
  /** A whole proposal from the server: shown, and its revision is the one the next save is made on. */
  const take = useCallback((r: ProposalRec) => {
    rev.current = r.rev;
    saved.current = r;
    setP(r);
  }, []);

  const signed = p.status === "signed" || p.status === "client_signed";
  const out = p.status === "sent" || p.status === "viewed";
  // Without Close (after the trial) a proposal opens read only, with the prompt.
  const locked = !data.canBuild;
  const readOnly = signed || (out && !changing) || locked;
  const fields = useMemo(() => docFields(p), [p]);
  // With a change shown, the document reads as it would after it (the changed sections marked) and can't be edited until it's accepted or undone.
  const shown = useMemo(() => (preview ? withChange(p, preview.changes, preview.fields) : null), [p, preview]);
  const shownFields = useMemo(() => (shown ? docFields({ ...p, fields: shown.fields }) : fields), [shown, p, fields]);
  const marked = useMemo(() => new Set(preview ? [...preview.changes.map((c) => c.id), ...(shown ? shown.blocks.filter((b) => b.id.startsWith("nw")).map((b) => b.id) : [])] : []), [preview, shown]);
  const changeIt = (
    <ChangeItPanel
      p={p}
      data={data}
      readOnly={readOnly}
      preview={preview}
      saved={savedChange}
      onPreview={(c) => (void flush(), setPreview(c), setSavedChange(null))}
      onAccepted={(r, sv) => (take(r), onSaved(r), setPreview(null), setSavedChange(sv))}
    />
  );
  const checks = useMemo(() => checklist({ ...p, fields }), [p, fields]);
  const advice = useMemo(() => adviceFromView(view, p), [view, p]);
  const flags = useMemo(() => riskFlags(p, advice.suggestion?.high ?? null), [p, advice]);
  const blanks = useMemo(() => blanksOf(p.blocks, fields), [p.blocks, fields]);
  // The one line: what's missing from the patterns that won (musts first), the risk flags, and what the draft said to check.
  // The same list, counted the same way, as the draft's "Draft ready" screen (proposalFixes.ts).
  const fixes = useMemo(() => fixesFor(p, view, toFix), [p, view, toFix]);

  /**
   * Save what changed. The change stays pending until the server has it: on a dropped connection
   * (or a server that didn't answer) it is put back and tried again, sooner then later, and kept on
   * this device in case the member leaves first. Changed elsewhere since (409): the latest loads,
   * and what didn't save is offered to copy.
   */
  const flush = useCallback(async (): Promise<void> => {
    if (timer.current) clearTimeout(timer.current), (timer.current = null);
    if (retryAt.current) clearTimeout(retryAt.current), (retryAt.current = null);
    if (inflight.current) return;
    const body = pending.current;
    if (!Object.keys(body).length) return;
    pending.current = {};
    inflight.current = true;
    setSave("saving");
    const id = latest.current.id;
    const r = await api<ProposalRec>({ op: "update", id, rev: rev.current, ...body });
    inflight.current = false;
    if (r.error) {
      if (r.httpStatus === 409) {
        const fresh = await latestOf(id);
        if (!fresh) {
          // The latest didn't load either: keep the change and try again.
          pending.current = { ...body, ...pending.current };
          return void (setSave("retrying"), (retryAt.current = setTimeout(() => void flush(), 4000)));
        }
        const text = unsavedText(body, fresh, saved.current);
        pending.current = {};
        writeStash(id, null);
        take(fresh);
        onSaved(fresh);
        setEditing(null);
        conflicts.current++;
        setConflict({ text });
        return void setSave("saved");
      }
      if (r.httpStatus === 0 || r.httpStatus === 429 || (r.httpStatus ?? 0) >= 500) {
        // Not reached the server: put back (newer edits on top), kept on this device, tried again with a growing wait.
        pending.current = { ...body, ...pending.current };
        writeStash(id, { rev: rev.current, body: pending.current });
        tries.current++;
        setSave("retrying");
        retryAt.current = setTimeout(() => void flush(), Math.min(30_000, 1000 * 2 ** Math.min(tries.current, 5)));
        return;
      }
      setSave("error");
      return void toast(r.error, true);
    }
    tries.current = 0;
    rev.current = r.rev;
    saved.current = { ...saved.current, ...(body as Partial<ProposalRec>), rev: r.rev };
    writeStash(id, Object.keys(pending.current).length ? { rev: r.rev, body: pending.current } : null);
    setSave(Object.keys(pending.current).length ? "saving" : "saved");
    setP((cur) => ({ ...cur, version: r.version, status: r.status, send: r.send, history: r.history, updatedAt: r.updatedAt, rev: r.rev, ...proofFromServer(cur, r) }));
    if (r.version !== latest.current.version) setChanging(false);
    onSaved(r);
    // Typed while that save was on its way: saved next.
    if (Object.keys(pending.current).length) void flush();
  }, [onSaved, toast, take]);
  // Leaving the editor: one last save, and what is still unsaved stays on this device for next time.
  useEffect(
    () => () => {
      const id = latest.current.id;
      if (Object.keys(pending.current).length) writeStash(id, { rev: rev.current, body: pending.current });
      void flush();
    },
    [flush],
  );
  // Back online: what waits is sent at once. Closing the tab with something unsaved: the browser asks first.
  useEffect(() => {
    const online = () => void flush();
    const leave = (e: BeforeUnloadEvent) => {
      if (previewRef.current) return void (e.preventDefault(), (e.returnValue = ""));
      if (!Object.keys(pending.current).length && !inflight.current) return;
      writeStash(latest.current.id, { rev: rev.current, body: pending.current });
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("online", online);
    window.addEventListener("beforeunload", leave);
    return () => (window.removeEventListener("online", online), window.removeEventListener("beforeunload", leave));
  }, [flush]);
  // Opened again with an edit that never reached the server (a dropped connection, a closed tab): shown, and saved now.
  useEffect(() => {
    const st = readStash(initial.id);
    if (!st || initial.status !== "draft") return void writeStash(initial.id, null);
    const keep = Object.fromEntries(Object.entries(st.body).filter(([k]) => ["title", "blocks", "fields", "notes", "signer", "signerOnCall", "pricing", "proofCases"].includes(k)));
    if (!Object.keys(keep).length) return;
    setP((cur) => ({ ...cur, ...(keep as Partial<ProposalRec>) }));
    rev.current = st.rev;
    pending.current = keep;
    toast("Merlin is saving the edit you made before the connection dropped.");
    void flush();
    // Once, as the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Something still unsaved, in words, before the member leaves the proposal; true to go on. */
  const previewRef = useRef(preview);
  previewRef.current = preview;
  const okToLeave = () =>
    (!Object.keys(pending.current).length || window.confirm("Your last edit isn't saved yet. Merlin keeps it on this device and saves it when you open the proposal again. Leave now?")) &&
    // A change from Change it that wasn't accepted isn't kept: said before it goes.
    (!previewRef.current || window.confirm("The change Merlin suggested isn't saved. Leave without it?"));
  useLeaveGuard(okToLeave);
  /** Before it is sent: the save on its way lands, then what is pending is saved. True when all of it reached the server. */
  const settle = async (): Promise<boolean> => {
    const was = conflicts.current;
    const wait = async () => {
      for (let i = 0; i < 80 && inflight.current; i++) await new Promise((r) => setTimeout(r, 100));
    };
    await wait();
    await flush();
    await wait();
    return !inflight.current && !Object.keys(pending.current).length && conflicts.current === was;
  };
  const change = (patch: Partial<ProposalRec>, send: Record<string, unknown>) => {
    if (readOnly) return;
    setP((cur) => ({ ...cur, ...patch }));
    pending.current = { ...pending.current, ...send };
    if (save !== "retrying") setSave("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 800);
  };
  const setBlocks = (blocks: ProposalBlock[]) => change({ blocks }, { blocks });
  const setField = (k: string, v: string) => {
    const f = { ...p.fields };
    if (v.trim()) f[k] = v;
    else delete f[k];
    change({ fields: f, sources: { ...p.sources, [k]: "manual" } }, { fields: f });
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= p.blocks.length || from === to) return;
    const b = [...p.blocks];
    const [x] = b.splice(from, 1);
    b.splice(to, 0, x);
    setBlocks(b);
  };
  const accept = (s: { key: string; text: string }) => {
    const r = acceptInto(p.fields, p.notes, s.key, s.text, new Date().toISOString());
    const target = DISCOVERY_TARGET[s.key];
    change({ fields: r.fields, notes: r.notes, sources: target ? { ...p.sources, [target]: "discovery" } : p.sources }, { fields: r.fields, notes: r.notes });
  };
  const setNotes = (notes: DiscoveryNote[]) => change({ notes }, { notes });
  const setSignerOnCall = (v: boolean | null) => change({ signerOnCall: v }, { signerOnCall: v });
  const setSigner = (s: SignerInfo | null) => change({ signer: s }, { signer: s });
  // Proof's cases from Evidence Bank (ProofPanel): their lines fill {{caseStudies}}; the server works them out again from its own copy.
  const setProof = (ids: string[], text: string) => {
    const f = { ...p.fields };
    if (text.trim()) f.caseStudies = text;
    else delete f.caseStudies;
    change({ fields: f, sources: { ...p.sources, caseStudies: "evidence" }, proofCases: ids.length ? ids : undefined }, { fields: f, proofCases: ids });
  };

  /* ----- the one-screen Proposals (RN_PROPOSALS2): Merlin's two sections written live, the rail, the Send sheet ----- */
  const live = useLive();
  /** Send for signature: one sheet, called with the shared sheet's arguments (client first, the member's row last: they countersign). */
  const sendIt = async () => {
    void flush();
    // What would stop it at the server, said first and shown (the server checks again, and also the template's text).
    // A blank left is never sent (QA audit FUNC-7): said here and shown, before the sheet opens. The server refuses it too (store.ts sendProposal).
    if (leftNow) return leftNow.go(), toast(`${leftNow.words}. Fill ${blanks.length === 1 || (!blanks.length && stops.length === 1) ? "it" : "them"} first, then send.`, true);
    const stop = sendProblems(p).filter((x) => x.kind !== "signer");
    if (stop.length) {
      if (stop[0].block) goBlank(stop[0].block);
      return toast(problemsInWords(stop), true);
    }
    const signers = signersOf(p, fields, { name: data.me.name, email: data.me.email });
    // The agreement goes through the Contracts flow (Review and send), signers in order: the client first, the member last.
    if (p.templateId === OPERATOR_AGREEMENT) {
      if (!(await settle())) return toast("Your last edit isn't saved yet. Try again in a moment.", true);
      const sent = await openContractSend({ kind: "proposal", id: p.id, signers, message: noteInVoice(signers[0].name.split(/\s+/)[0] ?? "", view.me?.voice), title: p.title, linkDays: p.linkDays || 30, canClose: data.canSend });
      if (sent) {
        const fresh = await latestOf(p.id);
        if (fresh) take(fresh), onSaved(fresh);
        toast(sent.message);
      }
      return;
    }
    const r = await openSend({ kind: "proposal", id: p.id, signers, message: noteInVoice(signers[0].name.split(/\s+/)[0] ?? "", view.me?.voice), title: p.title, linkDays: p.linkDays || 30, canClose: data.canSend });
    if (r) take(r.proposal), onSaved(r.proposal), setChanging(false), toast(r.message);
  };
  const [readyMs, setReadyMs] = useState<number | null>(null);
  /** The deck view (a view of the document; the editor stays the source of truth). */
  const [deck, setDeck] = useState(false);
  const [agreeing, setAgreeing] = useState(false);
  /** The agreement that goes with this proposal, from the same call brief: a new draft, opened. */
  const draftAgreementNow = async () => {
    if (!(await settle())) return toast("Your last edit isn't saved yet. Try again in a moment.", true);
    setAgreeing(true);
    const r = await api<ProposalRec>({ op: "agreement", id: p.id });
    setAgreeing(false);
    if (r.error) return toast(r.error, true);
    toast("The agreement is drafted from the same call. Check it, then send it for signature.");
    onOpen(r);
  };
  const [aiNow, setAiNow] = useState(launch?.ai.state ?? "none");
  const aiBlocks = launch?.ai.blocks ?? [];
  const changeRef = useRef(change);
  changeRef.current = change;
  const flushRef = useRef(flush);
  flushRef.current = flush;
  const aiStarted = useRef(false);
  /** Why Merlin didn't read the call (said plainly, with Try again when that can help). */
  const [miss, setMiss] = useState<(BriefMiss & { retry: boolean }) | null>(null);
  /**
   * Merlin reads the call into its brief and writes the sections from it; each goes in where the
   * member hasn't changed it meanwhile, new ones in the template's order. The days a week the call
   * gave set the rate through the one calculation (never a silent 40 hours).
   */
  const runSections = async (agree?: boolean) => {
    aiStarted.current = true;
    setAiNow("ready");
    setMiss(null);
    // Too slow: said plainly with Retry (the job is stopped, so nothing is charged for it; the call is read once either way).
    let late = false;
    const slow = window.setTimeout(() => {
      late = true;
      void live.cancel();
      live.reset();
      setMiss({ code: "busy", message: "Merlin is taking too long to read the call.", retry: true });
    }, AI_TIMEOUT_MS);
    const end = await live.start({ op: "sections", id: initial.id, ...(agree ? { agree: true } : {}) });
    window.clearTimeout(slow);
    if (late) return;
    if (end.ok) {
      const r = end.result as { sections: WrittenSection[]; before: Record<string, string>; fields: Record<string, string>; notes: DiscoveryNote[]; brief: CallBrief; ai: { ran: boolean; miss: BriefMiss | null; retry: boolean } };
      const cur = latest.current;
      const m = mergeWritten(cur.blocks, r.sections, r.before);
      const f: Record<string, string> = { ...cur.fields };
      for (const [k, v] of Object.entries(r.fields ?? {})) if (!f[k]) f[k] = v;
      // The days a week now known: their hours, for the fee the call or the member gave. Merlin's own rate never
      // fills the fee of a proposal from a call (it stays a suggestion in the rail).
      if (r.fields?.["pricing.allocation"]) {
        const hm = rateMath(moneyOf0(f["pricing.monthlyFee"]), f["pricing.allocation"]);
        if (hm.hoursMonth) f["pricing.hoursMonth"] = String(hm.hoursMonth);
      }
      const patch: Partial<ProposalRec> = { blocks: m.blocks, fields: f, notes: r.notes, brief: r.brief };
      changeRef.current(patch, { blocks: m.blocks, fields: f, notes: r.notes });
      void flushRef.current();
      if (!r.ai.ran && r.ai.miss) setMiss({ ...r.ai.miss, retry: r.ai.retry });
    } else if (end.status === 428) {
      // Not agreed yet after all: ask, as on a first use.
      aiStarted.current = false;
      setAiNow("consent");
    } else if (end.status !== 499) setMiss({ code: end.status === 403 ? "plan" : "failed", message: end.message, retry: end.status !== 403 });
    if (launch) setReadyMs(performance.now() - launch.at);
  };
  // Merlin reads the call as the document opens, for a member who already said yes (and for a document still
  // showing "Merlin is reading the call" from an earlier open). Once: the server reads a call once and charges once.
  useEffect(() => {
    if (!aiStartNow({ v2, readOnly, started: aiStarted.current, launchState: launch?.ai.state ?? null, blocks: initial.blocks })) {
      if (launch && launch.ai.state !== "ready") setReadyMs(performance.now() - launch.at);
      return;
    }
    void runSections();
    // Once, as the document opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const money0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
  /** A fee from the rail: the fee, and what follows from it when Merlin set it (from month 4, past the hours). */
  const setFee = (n: number) => {
    const f: Record<string, string> = { ...p.fields, "pricing.monthlyFee": money0(n) };
    const ours = (k: string) => !p.fields[k] || p.sources[k] === "quick" || p.sources[k] === "rate";
    if (ours("pricing.stepDownFee")) f["pricing.stepDownFee"] = money0(Math.round((n * 2) / 3 / 250) * 250);
    const m = rateMath(n, f["pricing.allocation"]);
    if (m.hourly && ours("pricing.overageRate")) f["pricing.overageRate"] = money0(Math.round(m.hourly / 5) * 5);
    if (m.hoursMonth) f["pricing.hoursMonth"] = String(m.hoursMonth);
    change({ fields: f, sources: { ...p.sources, "pricing.monthlyFee": "manual" } }, { fields: f });
  };
  /** Days a week from the rail: the allocation, its hours, and the fee from the one calculation (unless the member or the call set the fee). */
  const setDays = (allocation: string) => {
    const f: Record<string, string> = { ...p.fields, "pricing.allocation": allocation };
    // Merlin's rate follows the days only on a proposal it priced itself (no call, no fee the member or a deal gave).
    if (rateMayFill(p)) {
      const r = proposalRate(view, { company: p.company, fields: f });
      if (r.fee) f["pricing.monthlyFee"] = money0(r.fee);
    }
    const m = rateMath(moneyOf0(f["pricing.monthlyFee"]), allocation);
    if (m.hoursMonth) f["pricing.hoursMonth"] = String(m.hoursMonth);
    if (m.hourly && (!p.fields["pricing.overageRate"] || p.sources["pricing.overageRate"] !== "manual")) f["pricing.overageRate"] = money0(Math.round(m.hourly / 5) * 5);
    change({ fields: f, sources: { ...p.sources, "pricing.allocation": "manual" } }, { fields: f });
  };
  const switchTemplate = async (templateId: string) => {
    if (!(await settle())) return toast("Your last edit isn't saved yet. Try again in a moment.", true);
    const r = await api<ProposalRec>({ op: "retemplate", id: p.id, templateId, rev: rev.current });
    if (r.error) return toast(r.error, true);
    take(r);
    onSaved(r);
    toast("Template switched. What you filled in stayed.");
  };
  const writingNow = v2 && live.state.status === "running";
  const writtenText = new Map(live.state.items.filter((i) => i.kind === "section").map((i) => [i.key, i.text ?? ""]));
  const chips = v2 ? blanksWithPlaceOf({ ...p, blocks: shown?.blocks ?? p.blocks }) : [];
  // What else stops it going out (the server's send gate, sendCheck.ts): each a chip to the section. Who signs is asked in the Send sheet.
  const stops = v2 && !readOnly ? sendProblems({ ...p, blocks: shown?.blocks ?? p.blocks }).filter((x) => x.kind !== "signer") : [];
  const goBlank = (block: string) => {
    if (!block) return;
    if (!readOnly) setEditing(block);
    window.requestAnimationFrame(() => document.getElementById(`sec-${block}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };
  // What still stops Send for signature and Download PDF: the blanks first, else what the send gate stops. Its button says how many and goes to the first.
  const firstLeft = chips[0]?.block || stops.find((x) => x.block)?.block || "";
  const leftNow = !readOnly && (blanks.length || stops.length) ? { words: leftWords(blanks.length, stops.length), go: () => (setDeck(false), goBlank(firstLeft || (p.blocks.find((b) => blanksOf([b], fields).length)?.id ?? ""))) } : undefined;
  const progressLine = v2 && (
    <div className="p2-progress" role="status" aria-live="polite" data-ready-ms={readyMs !== null ? Math.round(readyMs) : undefined} data-writing={writingNow || undefined}>
      {writingNow ? (
        <p>
          <strong>Merlin is reading the call and writing the proposal from it.</strong> Your rate, case studies and terms are in.
        </p>
      ) : aiNow === "consent" && !aiStarted.current && !readOnly ? (
        <p>
          Merlin can read the call and write the proposal from it. It keeps the brief, not the transcript.{" "}
          <button type="button" className="btn btn-sm btn-pine" onClick={() => void runSections(true)}>
            Read the call
          </button>
        </p>
      ) : (miss || (["off", "plan", "usedup"].includes(aiNow) && launch?.ai.state !== "none")) && !readOnly ? (
        <p data-miss={miss?.code ?? aiNow}>
          <strong>Merlin didn&#39;t read the call.</strong> {miss?.message ?? AI_STATE_WORDS[aiNow as keyof typeof AI_STATE_WORDS]} Only what is certain is filled in.{" "}
          {miss?.retry && (
            <button type="button" className="btn btn-sm btn-pine" onClick={() => void runSections()}>
              Try again
            </button>
          )}
        </p>
      ) : readOnly ? null : (
        <p>
          {readyMs !== null && <strong>{readyWords(readyMs)} </strong>}
          {chips.length || !stops.length ? fillWords(chips.length) : `${stops.length} ${stops.length === 1 ? "thing" : "things"} to fix before it can go:`}
          {chips.map((c) => (
            <button key={c.key} type="button" className="p2-chip" data-blank={c.key} onClick={() => goBlank(c.block)}>
              {/* A chip names the part, never its sub-fields ("Workstreams", not "Workstreams (title, weeks, ...)"). */}
              {labelOf(c.key).replace(/\s*\([^)]*\)$/, "")}
            </button>
          ))}
          {stops.map((x, i) => (
            <button key={`${x.kind}-${x.block ?? ""}-${i}`} type="button" className="p2-chip" data-fix={x.kind} title={x.message} onClick={() => goBlank(x.block ?? "")}>
              {x.label}
            </button>
          ))}
        </p>
      )}
      {writingNow && <span className="p2-bar" aria-hidden />}
      <div className="p2-viewbar" role="group" aria-label="View">
        <button type="button" className="p2-filter" aria-pressed={!deck} onClick={() => setDeck(false)}>
          Document
        </button>
        <button type="button" className="p2-filter" aria-pressed={deck} onClick={() => (void flush(), setDeck(true))}>
          Deck
        </button>
        {p.templateId === SENIOR_OPERATOR && !readOnly && (
          <button type="button" className="tp-flink" disabled={agreeing} onClick={() => void draftAgreementNow()}>
            {agreeing ? "Drafting the agreement" : "Draft the agreement"}
          </button>
        )}
      </div>
    </div>
  );
  const deckEl = v2 && deck && (
    <div className="page-wide pp-page pp-editing p2-deckpage">
      <button type="button" className="page-back" onClick={() => setDeck(false)}>
        <IconChevron dir="left" /> Back to the document
      </button>
      {progressLine}
      <DeckView blocks={p.blocks} fields={fields} from={data.me.name} to={p.company.name} left={leftNow} />
    </div>
  );

  const act = async (op: "void" | "duplicate" | "delete") => {
    if (op === "delete" && !window.confirm("Delete this proposal? It can't be undone.")) return;
    if (op === "void" && !window.confirm(`Void it? The link ${p.send?.signer.name ?? "they"} has stops working.`)) return;
    await flush();
    const r = await api<ProposalRec & { ok?: boolean }>({ op, id: p.id });
    if (r.error) return toast(r.error, true);
    if (op === "delete") return toast("Deleted."), onGone(p.id);
    if (op === "duplicate") return toast("A copy to work on."), onOpen(r);
    take(r), onSaved(r), toast("Voided. The link stopped working.");
  };

  const t = templateDef(p.templateId);
  const addable = BLOCKS.filter((b) => !p.blocks.some((x) => x.blockId === b.id));
  const focused = p.blocks.find((b) => b.id === editing) ?? null;

  const side = (
    <aside className="pp-side" aria-label="Sections and tools">
      {!phone && changeIt}
      <section className="pp-card pp-outline" aria-labelledby="pp-ol-h">
        <h2 className="pp-h2" id="pp-ol-h">
          Sections
        </h2>
        <ol className="pp-ol">
          {p.blocks.map((b, i) => (
            <li key={b.id} data-on={editing === b.id}>
              <button type="button" className="pp-ol-go" onClick={() => (setEditing(readOnly ? null : b.id), setMenu(false), document.getElementById(`sec-${b.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }))}>
                {b.title}
              </button>
              {!readOnly && (
                <span className="pp-block-act">
                  <button type="button" className="tp-iconbtn tp-iconbtn-sm" aria-label={`Move ${b.title} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                    <IconChevron dir="up" />
                  </button>
                  <button type="button" className="tp-iconbtn tp-iconbtn-sm" aria-label={`Move ${b.title} down`} disabled={i === p.blocks.length - 1} onClick={() => move(i, i + 1)}>
                    <IconChevron dir="down" />
                  </button>
                  <button type="button" className="tp-iconbtn tp-iconbtn-sm" aria-label={`Remove ${b.title}`} onClick={() => setBlocks(p.blocks.filter((x) => x.id !== b.id))}>
                    <IconX size={14} />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ol>
        {!readOnly && (
          <AddBlock
            addable={addable}
            onAdd={(id) => {
              const nb = makeBlock(id);
              setBlocks([...p.blocks, nb]);
              setEditing(nb.id);
              setMenu(false);
            }}
          />
        )}
      </section>
      {focused && <Guide b={focused} templateId={p.templateId} />}
      <SignerCard p={p} readOnly={readOnly} onSigner={setSigner} onOnCall={setSignerOnCall} />
      <section className="pp-card">
        <RatePanel advice={advice} fn={advice.suggestion?.fn ?? null} />
      </section>
      <CallPanel memberName={data.me.name} readOnly={readOnly} notes={p.notes} onAccept={accept} onNotes={setNotes} onOnCall={(v) => p.signerOnCall === null && setSignerOnCall(v)} />
    </aside>
  );

  if (ui2) {
    const leave = () => okToLeave() && (void flush(), onBack());
    const banners = (
      <>
        {conflict && (
          <div className="pp-banner pp-conflict" role="alert">
            <p>
              <strong>This proposal changed in another tab or window.</strong> Merlin loaded the latest.{conflict.text ? " Your last edit didn't save. Copy it, then add it where it goes." : ""}
            </p>
            {conflict.text && (
              <>
                <textarea className="input pp-conflict-text" readOnly rows={Math.min(8, conflict.text.split("\n").length + 1)} value={conflict.text} aria-label="Your edit that didn't save" />
                <button type="button" className="btn btn-sm" onClick={() => void navigator.clipboard?.writeText(conflict.text).then(() => toast("Copied."), () => toast("Select the text and copy it.", true))}>
                  Copy my edit
                </button>
              </>
            )}
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConflict(null)}>
              Done
            </button>
          </div>
        )}
        {!p.company.id && !v2 && <LinkCompany p={p} onLinked={(r) => ((rev.current = r.rev), setP((cur) => ({ ...cur, company: r.company, rev: r.rev, ...proofFromServer(cur, r) })), onSaved(r))} />}
        {locked && <CloseBuildPrompt />}
        {signed && (
          <div className="pp-banner pp-banner-won" role="status">
            <p>{p.status === "client_signed" ? "They signed. It's finished once you countersign, under Signing." : "Signed, so it's kept as it was signed. Duplicate it to start the next one, an addendum or a new term."}</p>
          </div>
        )}
        {savedChange && (
          <div className="pp-banner" role="status">
            <p>
              <strong>
                {savedChange.changed} {savedChange.changed === 1 ? "change" : "changes"} saved as version {savedChange.version}.
              </strong>{" "}
              Version {savedChange.previous} is kept if you want it back, under Versions.
            </p>
          </div>
        )}
      </>
    );
    // Once sent: its status and who read it (the Send tab, or the rail's first card with RN_PROPOSALS2).
    const sentEl = p.send && (
      <>
        <SendStatus p={p} onChange={(r) => (take(r), onSaved(r))} />
        <ActivityPanel kind="proposal" id={p.id} version={`${p.version}:${p.rev}:${p.status}`} onOpen={onOpen} quiet />
      </>
    );
    if (deckEl) return deckEl;
    return (
      <>
      <EditorFrame
        p={p}
        data={data}
        complete={!fixes.length && !blanks.length}
        left={leftNow}
        readOnly={readOnly}
        locked={locked}
        signed={signed}
        out={out}
        changing={changing}
        save={save}
        blocks={shown?.blocks ?? p.blocks}
        fields={shownFields}
        marked={marked}
        previewing={!!preview}
        editing={editing}
        setEditing={setEditing}
        onTitle={(v) => change({ title: v }, { title: v })}
        move={move}
        removeBlock={(id) => (setBlocks(p.blocks.filter((x) => x.id !== id)), editing === id && setEditing(null))}
        section={(b) =>
          writingNow && aiBlocks.includes(b.id) ? (
            <section id={`sec-${b.id}`} className="sg-block pp-sec p2-writing" data-writing>
              <h2 className="sg-block-h">
                {b.title} <span className="p2-pill">Merlin is writing</span>
              </h2>
              <div className="sg-text">
                <DocText text={writtenText.get(b.id) || fill(b.body, shownFields)} blanks label={fieldLabel} />
              </div>
            </section>
          ) : (
            <Section
              b={b}
              fields={shownFields}
              p={p}
              readOnly={readOnly || !!preview}
              mark={marked.has(b.id)}
              editing={editing === b.id}
              onEdit={() => setEditing(b.id)}
              onDone={() => setEditing(null)}
              onBlock={(nb) => setBlocks(p.blocks.map((x) => (x.id === b.id ? nb : x)))}
              onField={setField}
              onRemove={v2 ? () => (setBlocks(p.blocks.filter((x) => x.id !== b.id)), setEditing(null)) : undefined}
            />
          )
        }
        guide={(b) => <Guide b={b} templateId={p.templateId} />}
        addBlock={
          <AddBlock
            addable={addable}
            onAdd={(id) => {
              const nb = makeBlock(id);
              setBlocks([...p.blocks, nb]);
              setEditing(nb.id);
            }}
          />
        }
        teamOffer={!readOnly && <TeamBlockOffer company={p.company.id} has={p.blocks.some((b) => b.title === "Your team")} onAdd={(b) => setBlocks([...p.blocks, b])} />}
        onAddSection={() => {
          const nb = makeBlock("custom");
          setBlocks([...p.blocks, nb]);
          setEditing(nb.id);
        }}
        banners={banners}
        fixLine={!signed && (!out || changing) ? <FixLine fixes={fixes} blanks={blanks.length} /> : null}
        changeIt={changeIt}
        versions={<VersionsList p={p} onRestored={(r) => (take(r), onSaved(r), setSavedChange(null), toast(`Brought back as version ${r.version}.`))} />}
        callPanel={<CallPanel memberName={data.me.name} readOnly={readOnly} notes={p.notes} onAccept={accept} onNotes={setNotes} onOnCall={(v) => p.signerOnCall === null && setSignerOnCall(v)} />}
        rates={<RatePanel advice={advice} fn={advice.suggestion?.fn ?? null} />}
        pricing={(data.canBuild || p.pricing) && <PricingEditor compact value={p.pricing} readOnly={readOnly} onChange={(pricing) => change({ pricing }, { pricing })} />}
        sendPanel={
          <SendPanel
            key={`${p.id}:${p.version}`}
            p={p}
            canSend={data.canSend}
            email={data.email}
            blanks={blanks}
            missing={checks.filter((c) => !c.ok && !c.soft).map((c) => c.label)}
            flags={flags.map((f) => f.message)}
            onSigner={setSigner}
            onOnCall={setSignerOnCall}
            before={settle}
            onSent={(r, message) => (take(r), onSaved(r), setChanging(false), toast(message))}
            alerts={<AlertGrid alertsHref="/?p=alerts" />}
          />
        }
        sentPanel={sentEl}
        tab={tab}
        onBack={leave}
        act={(op) => void act(op)}
        onChangeIt={() => setChanging(true)}
        onProof={setProof}
        v2={
          v2
            ? {
                phone,
                progress: progressLine,
                onSend: () => void sendIt(),
                rail: (
                  <Rail2
                    p={p}
                    view={view}
                    templates={data.templates}
                    readOnly={readOnly}
                    onFee={setFee}
                    onDays={setDays}
                    onProof={setProof}
                    onTemplate={(id) => void switchTemplate(id)}
                    signing={sentEl}
                    more={
                      <>
                        {!(out && !changing) && changeIt}
                        <VersionsList p={p} onRestored={(r) => (take(r), onSaved(r), setSavedChange(null), toast(`Brought back as version ${r.version}.`))} />
                        {(data.canBuild || p.pricing) && <PricingEditor compact value={p.pricing} readOnly={readOnly} onChange={(pricing) => change({ pricing }, { pricing })} />}
                      </>
                    }
                  />
                ),
              }
            : undefined
        }
      />
      {/* openSend's sheet (proposalsPage/SendSheet.tsx); goes when the shared one (contracts2) takes over openSend. */}
      {v2 && <SendSheetHost memberName={data.me.name} canSend={data.canSend} email={data.email} blanks={blanks} before={settle} />}
      </>
    );
  }

  return (
    <div className="page-wide pp-page pp-editing">
      <button type="button" className="page-back" onClick={() => okToLeave() && (void flush(), onBack())}>
        <IconChevron dir="left" /> All proposals
      </button>
      <header className="pp-top">
        <div className="pp-top-main">
          <textarea
            className="pp-title"
            rows={1}
            aria-label="Proposal title"
            value={p.title}
            readOnly={readOnly}
            maxLength={160}
            onChange={(e) => {
              const v = e.target.value.replace(/\s*\n\s*/g, " ");
              change({ title: v }, { title: v });
            }}
          />
          <p className="pp-top-s">
            <ProposalStatus status={p.status} />
            <span>
              {p.company.name || "No company yet"} · Version {p.version}
              {t ? ` · ${t.title.split(":")[0]}` : ""}
            </span>
            {!!p.versions?.length && (
              <button type="button" className="tp-flink" onClick={() => setCompare(true)}>
                Compare versions
              </button>
            )}
            <span className="pp-save" aria-live="polite">
              {save === "saving" ? "Saving" : save === "retrying" ? "Not saved, retrying" : save === "error" ? "Not saved" : readOnly ? "" : "Saved"}
            </span>
          </p>
        </div>
        <div className="pp-top-act">
          {phone && (
            <button type="button" className="btn" onClick={() => setMenu(true)}>
              Sections
            </button>
          )}
          {!signed && !out && !locked && (
            <button type="button" className={leftNow ? "btn" : "btn btn-pine"} data-send-blocked={leftNow ? "" : undefined} onClick={() => (leftNow ? leftNow.go() : (void flush(), setSending(true)))}>
              {leftNow ? `${leftNow.words} · Go to the first` : "Send for signature"}
            </button>
          )}
          {out && (
            <button type="button" className="btn" onClick={() => act("void")}>
              Void
            </button>
          )}
          <details className="pp-more">
            <summary className="btn btn-ghost" aria-label="More">
              More
            </summary>
            <div className="pp-more-menu">
              {!locked && (
                <button type="button" onClick={() => act("duplicate")}>
                  Duplicate
                </button>
              )}
              {!signed && (
                <button type="button" onClick={() => act("delete")}>
                  Delete
                </button>
              )}
            </div>
          </details>
        </div>
      </header>

      {conflict && (
        <div className="pp-banner pp-conflict" role="alert">
          <p>
            <strong>This proposal changed in another tab or window.</strong> Merlin loaded the latest.{conflict.text ? " Your last edit didn't save. Copy it, then add it where it goes." : ""}
          </p>
          {conflict.text && (
            <>
              <textarea className="input pp-conflict-text" readOnly rows={Math.min(8, conflict.text.split("\n").length + 1)} value={conflict.text} aria-label="Your edit that didn't save" />
              <button type="button" className="btn btn-sm" onClick={() => void navigator.clipboard?.writeText(conflict.text).then(() => toast("Copied."), () => toast("Select the text and copy it.", true))}>
                Copy my edit
              </button>
            </>
          )}
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConflict(null)}>
            Done
          </button>
        </div>
      )}
      {p.send && <SendStatus p={p} onChange={(r) => (take(r), onSaved(r))} />}
      {/* Who opened it, what they read, when to follow up, the reminders and the renewal (Activity.tsx, lib/close). It reloads whenever the proposal changes: a countersignature, a void. */}
      {p.send && <ActivityPanel kind="proposal" id={p.id} version={`${p.version}:${p.rev}:${p.status}`} onOpen={onOpen} />}
      {/* Not linked to a company on Merlin: the pipeline can't move when they sign, so the member picks it (ProposalLink.tsx). */}
      {!p.company.id && <LinkCompany p={p} onLinked={(r) => ((rev.current = r.rev), setP((cur) => ({ ...cur, company: r.company, rev: r.rev, ...proofFromServer(cur, r) })), onSaved(r))} />}
      {locked && <CloseBuildPrompt />}
      {out && !changing && !locked && (
        <div className="pp-banner" role="status">
          <p>
            This version is out for signature, so it&#39;s read-only. Changing it makes version {p.version + 1}, and the link {p.send?.signer.name} has stops working.
          </p>
          <button type="button" className="btn btn-sm" onClick={() => setChanging(true)}>
            Change it
          </button>
        </div>
      )}
      {signed && (
        <div className="pp-banner pp-banner-won" role="status">
          <p>Signed, so it&#39;s kept as it was signed. Duplicate it to start the next one, an addendum or a new term.</p>
        </div>
      )}
      {savedChange && (
        <div className="pp-banner" role="status">
          <p>
            <strong>
              {savedChange.changed} {savedChange.changed === 1 ? "change" : "changes"} saved as version {savedChange.version}.
            </strong>{" "}
            Version {savedChange.previous} is kept if you want it back.
          </p>
          <button type="button" className="btn btn-sm" onClick={() => setCompare(true)}>
            Compare versions
          </button>
        </div>
      )}
      {/* Before it goes out only: once sent (and not being changed) there is nothing to fix before sending. */}
      {!signed && (!out || changing) && <FixLine fixes={fixes} blanks={blanks.length} />}
      {phone && changeIt}

      <div className="pp-edit">
        <article className="pp-card pp-docview sg-doc" aria-label="The proposal as the client reads it">
          {(shown?.blocks ?? p.blocks).map((b) => (
            <Section key={b.id} b={b} fields={shownFields} p={p} readOnly={readOnly || !!preview} mark={marked.has(b.id)} editing={editing === b.id} onEdit={() => setEditing(b.id)} onDone={() => setEditing(null)} onBlock={(nb) => setBlocks(p.blocks.map((x) => (x.id === b.id ? nb : x)))} onField={setField} />
          ))}
          {/* Close: options and add-ons the client picks from (PricingEditor.tsx). */}
          {(data.canBuild || p.pricing) && <PricingEditor value={p.pricing} readOnly={readOnly} onChange={(pricing) => change({ pricing }, { pricing })} />}
          {/* Peers: a team pursuing this company together can add its "Your team" section (PeerSheets.tsx). */}
          {!readOnly && <TeamBlockOffer company={p.company.id} has={p.blocks.some((b) => b.title === "Your team")} onAdd={(b) => setBlocks([...p.blocks, b])} />}
          {!readOnly && (
            <button
              type="button"
              className="pp-addsec"
              onClick={() => {
                const nb = makeBlock("custom");
                setBlocks([...p.blocks, nb]);
                setEditing(nb.id);
              }}
            >
              <IconPlus /> Add a section
            </button>
          )}
        </article>
        {!phone && side}
      </div>
      {phone && menu && (
        <Sheet title="Sections and tools" onClose={() => setMenu(false)} full className="pp-menu-sheet">
          {side}
        </Sheet>
      )}

      {compare && <VersionsSheet p={p} onClose={() => setCompare(false)} onRestored={(r) => (take(r), onSaved(r), setCompare(false), setSavedChange(null), toast(`Brought back as version ${r.version}.`))} />}
      {sending && (
        <SendSheet
          p={p}
          canSend={data.canSend}
          email={data.email}
          blanks={blanks}
          missing={checks.filter((c) => !c.ok && !c.soft).map((c) => c.label)}
          flags={flags.map((f) => f.message)}
          onClose={() => setSending(false)}
          onSent={(r, message) => (take(r), onSaved(r), setSending(false), setChanging(false), toast(message))}
        />
      )}
    </div>
  );
}

/** "3 things to fix": one line that opens into the list. */
export function FixLine({ fixes, blanks }: { fixes: string[]; blanks: number }) {
  // The blanks are one item of the list ("15 blanks left to fill."): said first, by their own count, then the rest.
  const others = fixes.length - (blanks ? 1 : 0);
  const [open, setOpen] = useState(false);
  if (!fixes.length)
    return (
      <p className="pp-fixline" data-ok="true">
        <span className="pp-mark" aria-hidden>
          <IconCheck size={12} />
        </span>
        Ready to send. It does what winning proposals do.
      </p>
    );
  return (
    <div className="pp-fixline" data-open={open}>
      <button type="button" className="pp-fix-go" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        <span className="pp-fix-n">{blanks || fixes.length}</span>
        <span>
          {blanks
            ? `${blanks === 1 ? "blank" : "blanks"} to fill${others > 0 ? `, and ${others} more ${others === 1 ? "thing" : "things"} to fix` : ""} before you send`
            : `${fixes.length === 1 ? "thing" : "things"} to fix before you send`}
        </span>
        <IconChevron dir={open ? "up" : "down"} />
      </button>
      {open && (
        <ol className="pp-fixes">
          {fixes.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** One section of the document: as it reads, or open to edit in place. */
function Section({
  b,
  p,
  fields,
  readOnly,
  mark = false,
  editing,
  onEdit,
  onDone,
  onBlock,
  onField,
  onRemove,
}: {
  b: ProposalBlock;
  p: ProposalRec;
  fields: Record<string, string>;
  readOnly: boolean;
  /** Changed by a change shown before it's accepted (ChangeIt.tsx): sand, with a "Changed" tag. */
  mark?: boolean;
  editing: boolean;
  onEdit: () => void;
  onDone: () => void;
  onBlock: (b: ProposalBlock) => void;
  onField: (k: string, v: string) => void;
  /** The one-screen Proposals: take this section out (there is no outline column there). */
  onRemove?: () => void;
}) {
  const text = fill(b.body, fields);
  if (!editing || readOnly)
    return (
      <section id={`sec-${b.id}`} className="sg-block pp-sec" data-ro={readOnly} data-changed={mark || undefined}>
        {!readOnly ? (
          <button type="button" className="pp-sec-hit" aria-label={`Edit ${b.title}`} onClick={onEdit}>
            <h2 className="sg-block-h">
              {b.title}
              <span className="pp-sec-pen" aria-hidden>
                <IconPencil size={12} /> Edit
              </span>
            </h2>
            <div className="sg-text">
              <DocText text={text} blanks label={fieldLabel} />
            </div>
          </button>
        ) : (
          <>
            <h2 className="sg-block-h">
              {b.title}
              {mark && <span className="pp-changed">Changed</span>}
            </h2>
            <div className="sg-text">
              <DocText text={text} blanks label={fieldLabel} />
            </div>
          </>
        )}
      </section>
    );
  const fl = blockFields(b).filter((f) => f.key !== "proposal.version");
  const [wording, setWording] = useState(false);
  return (
    <section id={`sec-${b.id}`} className="sg-block pp-sec pp-sec-on" aria-label={`Editing ${b.title}`}>
      <input className="pp-sec-t" aria-label="Section title" value={b.title} maxLength={120} onChange={(e) => onBlock({ ...b, title: e.target.value })} autoFocus={b.blockId === "custom"} />
      {/* The wording itself, with its {{fields}}, only when asked for: the fields below are what most edits need. */}
      {(fl.length === 0 || wording) && <AutoText className="pp-body" label={`${b.title} text`} value={b.body} readOnly={false} onChange={(v) => onBlock({ ...b, body: v })} />}
      {fl.length > 0 && (
        <div className="pp-fields">
          <p className="pp-muted pp-fields-h">
            Fill in this section.{" "}
            <button type="button" className="tp-flink" aria-expanded={wording} onClick={() => setWording((x) => !x)}>
              {wording ? "Hide the wording" : "Edit the wording"}
            </button>
          </p>
          {fl.map((f) => {
            const multi = f.type === "list" || f.type === "table" || (fields[f.key] ?? "").includes("\n");
            return (
              <label key={f.key} className="pp-field" data-empty={!fields[f.key]?.trim()}>
                <span className="pp-field-l">
                  {f.label}
                  {multi && <span className="pp-muted"> · one a line</span>}
                </span>
                {multi ? (
                  <AutoText className="pp-field-in" label={f.label} value={p.fields[f.key] ?? ""} readOnly={false} onChange={(v) => onField(f.key, v)} small />
                ) : (
                  <input className="input pp-field-in" value={p.fields[f.key] ?? ""} placeholder={fields[f.key] && !p.fields[f.key] ? fields[f.key] : ""} onChange={(e) => onField(f.key, e.target.value)} />
                )}
              </label>
            );
          })}
        </div>
      )}
      <div className="pp-sec-foot">
        <button type="button" className="btn btn-sm" onClick={onDone}>
          Done
        </button>
        {onRemove && (
          <button type="button" className="tp-flink" onClick={onRemove}>
            Remove this section
          </button>
        )}
      </div>
    </section>
  );
}

/** The template's guidance for the section open: what it's for, what good looks like, mistakes, examples. */
function Guide({ b, templateId }: { b: ProposalBlock; templateId: string | null }) {
  const def = blockDef(b.blockId);
  const g = guidanceFor(b.blockId, templateId);
  if (!def && !g) return null;
  return (
    <section className="pp-card pp-guide" aria-label={`Guidance for ${b.title}`}>
      <h2 className="pp-h2">{b.title}: what good looks like</h2>
      {def?.purpose && <p className="pp-purpose">{def.purpose}</p>}
      {g?.guidance && <p>{g.guidance}</p>}
      {def && def.goodLooksLike.length > 0 && (
        <ul className="pp-good">
          {def.goodLooksLike.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
      {def && def.commonMistakes.length > 0 && (
        <>
          <h4>Common mistakes</h4>
          <ul className="pp-bad">
            {def.commonMistakes.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
