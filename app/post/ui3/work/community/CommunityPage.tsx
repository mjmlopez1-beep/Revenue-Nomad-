"use client";

/**
 * Community in the new design (RN_UI3; find-design/v5/work.html, Community): one page, two tabs
 * (owner audit 2026-12-03: Find fractionals and Referrals, every feature of the four tabs before kept).
 * Relationships should feel human: the page leads with people and the work they pass each other.
 *
 *   Find fractionals   the views (All, Serve the same clients as you, In your contacts, Referred you a
 *                      company) and chips with counts; Ask Merlin sets them from plain words (askFx);
 *                      Cards (expertise, how they complement you, availability, shared clients, how
 *                      you know them) or the compact Directory. A card opens today's card panel
 *                      (Message, Refer a company, Team up; Seats, Evidence, Connection). Muted
 *                      fractionals at the foot. Initials only: a photo shows only where someone added
 *                      one, and the directory has none, so none is drawn. (Peers who serve your kind
 *                      of client and fellow fractionals you know are the views of those names.)
 *   Referrals          referrals for you (Take it, Not for me), team-up asks (Team up, Not now) and
 *                      the referrals you sent; your circle and your teams; referral partners: who held
 *                      seats in other functions at companies that fit your ideal client, from your
 *                      own view of the table (locks hold), Invite to connect.
 *   Messages           its own page in the sidebar (page key "messages"): today's Messages, unchanged
 *                      inside the new page, with no tabs over it.
 *
 * The credit rules sit behind one "How credits work" link, never spread over the screen.
 *
 * Free on every plan; nothing here spends a credit but a locked company's own open, which asks first.
 * Other members' networks stay private: "In your contacts" is built from the member's own sources only.
 */
import { NotForMe } from "../../../NotForMe";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLayer } from "../../../ui";
import type { FractionalRec } from "@/lib/tableTypes";
import { KNOWN_WORDS, REFER_STATUS_WORDS, type LeadRec, type PeerRec, type TeamRec } from "@/lib/peersCore";
import { INVITE_EARN_RULE } from "@/lib/tableFields";
import { PASS_CREDIT, PASS_DAILY } from "@/lib/peersCore";
import { useToast, timeAgo } from "../../../../ui/shared";
import { useApp } from "../../../shell/pages";
import { ConnectButton, MessagesPage } from "../../../Messages";
import { CircleSection } from "../../../Peers";
import { TeamSpace } from "../../../PeerSheets";
import { peersAct, takePeersWant, usePeers } from "../../../peersStore";
import { useFractionals, sharedOf, type SeatAt } from "../../../Fractionals";
import { InviteConnect } from "../../../Invite";
import { ConnectWrite } from "../../../ConnectInvite";
import { connectStage } from "@/lib/connectCore";
import { InviteSheetBody } from "./InviteSheet";
import { CardPanel, MutedList, PassButtonFor, RowAction, Teams, YourCard } from "../../../fractionals/FractionalsPage";
import { FX_CHIPS, FX_VIEWS, doneFirstCard, doneStartPlace, doneWantMember, isFirstCard, peekWantMember, startPlaceNow, commonWords, fxAny, fxChipCounts, fxDropPart, fxFlip, fxMerge, fxNone, fxRows, fxSearch, fxStateWords, fxFind, fxViewCounts, keyOf, leadTitle, leadsWord, directoryRecords, markSelf, seatsLine, type FxChip, type FxCtx, type FxFilters, type FxPart, type FxView } from "../../../fractionalsModel";
import { plural } from "../../../hooks";
import { partnerGroups, seatLead, holderIsMember } from "../../../partnersModel";
import { shown as cellShown } from "../../../model";
import { Av, Band, Chips, CoMark, Failed, Sheet, Skel, Tabs, WorkMain, useCoFinder, useDialog } from "../parts";
import { RowMenu } from "../../parts";
import { WIc } from "../icons";
import "../../../workbench/workbench.css";
import "../../../fractionals/fractionals2.css";
import "./community.css";
import { withCommas } from "@/lib/withCommas";
import { CoLink } from "../../../CoLink";

export type CommunityTab = "fractionals" | "referrals" | "messages";
const STEP = 60;
const nameOf = (r: FractionalRec) => r.name ?? "A fractional";
const firstOf = (r: FractionalRec) => r.first ?? "them";
/** The app's "Unlocked" chip reads as what it is here. */
const CHIP_WORDS: Record<string, string> = { unlocked: "Opened by you" };

export function Ui3Community({ tab: tab0 }: { tab: CommunityTab }) {
  const c = useApp();
  const [tab, setTab] = useState<CommunityTab>(tab0);
  useEffect(() => setTab(tab0), [tab0]);
  const { view: peers } = usePeers();
  const { data, failed, load } = useFractionals([c.me.icp, c.me.function, c.me.fractionals, c.me.nameHidden, c.me.headline, c.me.city, c.me.leads]);
  const [you, setYou] = useState(false);
  const [invite, setInvite] = useState(false);
  const [space, setSpace] = useState<string | null>(null);
  useEffect(() => {
    const w = takePeersWant();
    if (w?.team) setSpace(w.team);
  }, []);
  // The one list every count of fractionals reads (fractionalsModel.ts directoryRecords), Messages' "See all N" too.
  const records = useMemo(() => markSelf(directoryRecords(data?.records ?? [], data ? (peers ?? null) : null), { name: c.me.name, fn: c.me.function }), [data, peers, c.me.name, c.me.function]);
  const partners = useMemo(() => partnerGroups(c.infos, c.me), [c.infos, c.me]);
  const partnerN = partners.groups.reduce((n, g) => n + g.seats.length, 0);
  // Waiting for the member on Referrals: a referral to take or leave, a team-up to answer.
  const waitingN = peers ? peers.inbox.filter((l) => l.status === "new").length + peers.teams.filter((t) => !t.invited && t.status === "invited").length : 0;
  const go = (t: CommunityTab) => {
    setTab(t);
    // Back from Messages (its own page) lands on Find fractionals.
    if (c.page === "messages" && t !== "messages") c.openPage("fractionals" as never);
  };
  const titles: Record<CommunityTab, string> = { fractionals: "Find fractionals", referrals: "Referrals", messages: "Messages" };
  const mine = (data?.records ?? []).find((r) => r.you) ?? null;
  const openTeam = (peers?.teams ?? []).find((t) => t.id === space) ?? null;

  return (
    <WorkMain group="Community" title={titles[tab]} cls={`w3-cm w3-cm-${tab}`}>
      {(
        <Band
          art="community"
          title={tab === "messages" ? "Messages" : "Fractionals"}
          sub={tab === "messages" ? "Intros, referrals and questions with other fractionals. Their email and phone never show here." : "Meet, message and refer fellow fractionals. Free on every plan."}
          extra={
            <div className="w-row" style={{ marginTop: 6, flexWrap: "wrap" }}>
              <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={() => setInvite(true)} title={INVITE_EARN_RULE}>
                <WIc n="plus" /> Invite a fractional
              </button>
              <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => setYou(true)}>
                <WIc n="user" /> Your card
              </button>
              {tab !== "messages" && <HowCredits />}
            </div>
          }
        />
      )}
      {/* Fractionals' own two views (owner audit 2026-12-03). Messages, Fractionals and Pods are Community's three tabs, over the page (ui3/ViewBar.tsx). */}
      {tab !== "messages" && (
        <Tabs
          label="Community"
          on={tab}
          set={go}
          items={[
            { k: "fractionals", label: "Find fractionals" },
            { k: "referrals", label: "Referrals", n: waitingN || undefined },
          ]}
        />
      )}
      <div className="cm3-body">
        {tab === "fractionals" ? (
          <>
            <Fractionals records={records} data={data} failed={failed} load={load} peers={peers} openTeam={setSpace} />
            {peers && peers.muted.length > 0 && (
              <section className="m-panel cm3-pan cm3-muted">
                <div className="m-panel-h">
                  <h2 className="m-h3">Muted</h2>
                </div>
                <div className="m-panel-b w3-host">
                  <MutedList list={peers.muted} />
                </div>
              </section>
            )}
          </>
        ) : tab === "referrals" ? (
          <>
            <Referrals peers={peers} openTeam={setSpace} />
            <Circle peers={peers} openTeam={setSpace} />
            <section className="cm3-partners" aria-labelledby="cm3-partners-h">
              <h2 className="m-h2" id="cm3-partners-h">
                Referral partners {partnerN > 0 && <span className="m-small">{partnerN}</span>}
              </h2>
              <Partners groups={partners.groups} fits={partners.fits} />
            </section>
          </>
        ) : (
          <div className="w3-host cm3-msgs">
            <MessagesPage onBack={() => go("fractionals")} openCompany={(id) => c.openCompany(id)} />
          </div>
        )}
      </div>
      {you && (
        <Side onClose={() => setYou(false)} label="Your card">
          <YourCard me={c.me} mine={mine} first={false} peers={peers} onClose={() => setYou(false)} onKnow={() => setYou(false)} phone={c.phone} />
        </Side>
      )}
      {invite && (
        <Sheet title="Invite a fractional" onClose={() => setInvite(false)} lg>
          <InviteSheetBody />
        </Sheet>
      )}
      {openTeam && <TeamSpace t={openTeam} onClose={() => setSpace(null)} openCompany={c.openCompany} />}
    </WorkMain>
  );
}

/** Today's card panels (a fractional's card, Your card) in a panel from the right. */
function Side({ onClose, label, foot, children }: { onClose: () => void; label: string; /** A button that stays in view under the panel. */ foot?: ReactNode; children: ReactNode }) {
  // On the one overlay system: focus goes in, Tab stays inside, Esc closes the panel (the page stays), focus goes back.
  const ref = useDialog(onClose);
  return (
    <>
      <div className="w-drawer-scrim" onClick={onClose} />
      <div ref={ref} className="w-drawer wide cm3-side w3-host" role="dialog" aria-modal="true" aria-label={label}>
        {children}
        {foot ? <div className="cm3-foot">{foot}</div> : null}
      </div>
    </>
  );
}

/* ---------------- Fractionals ---------------- */

/**
 * One search box (owner, Dec 16: "Why doesn't this Ask button do anything?"). The old box only knew filter words: a
 * name, or any word it didn't know, was dropped and the list never moved. Now every keystroke narrows the cards: the
 * words it understands set the view and filters (shown as chips you can remove), and every other word must start a
 * word on the card (name, title, function, industry, a client the member can see, where they are). Enter keeps what it
 * understood as the page's own filters.
 */
function Fractionals({ records, data, failed, load, peers, openTeam }: { records: FractionalRec[]; data: ReturnType<typeof useFractionals>["data"]; failed: ReturnType<typeof useFractionals>["failed"]; load: () => Promise<void>; peers: ReturnType<typeof usePeers>["view"]; openTeam: (id: string) => void }) {
  const c = useApp();
  const find = useCoFinder();
  const me = c.me;
  const hasIcp = !!me.icp && !!(me.icp.industries.length || me.icp.employees.length || me.icp.revenue.length || me.icp.countries.length);
  const [view, setView] = useState<FxView>("all");
  const [f, setF] = useState<FxFilters>(fxNone());
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [layout, setLayout] = useState<"cards" | "dir">("cards");
  const [n, setN] = useState(STEP);
  const [open, setOpen] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  void openTeam;
  // Debounced: the list follows the box within a breath of the last key, never on every half-typed letter of a long list.
  useEffect(() => {
    const t = setTimeout(() => setQ(text), text.length < q.length ? 0 : 90);
    return () => clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  // FUNC-10: a Messages thread's Profile asks for that member's card (fractionalsModel.ts openFractionalFor).
  const toast = useToast();
  const [wantMember] = useState(() => peekWantMember());
  useEffect(() => {
    if (!wantMember || !data || !peers) return;
    doneWantMember();
    const r = records.find((x) => x.memberId === wantMember);
    if (r) setOpen(r.id);
    else toast("Their card isn't listed in Fractionals.");
  }, [wantMember, data, peers, records]); // eslint-disable-line react-hooks/exhaustive-deps
  // An old link to a record (?fr=) or to the record a seat is on (?fs=): its card, once.
  const [addr] = useState(() => startPlaceNow());
  useEffect(() => {
    if (!data || !peers) return;
    doneStartPlace();
    const r = addr.rec || addr.seat ? records.find((x) => x.id === addr.rec || x.seats.some((s) => s.id === addr.seat)) : null;
    if (r) setOpen(r.id);
  }, [addr, data, peers]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctx: FxCtx = useMemo(() => {
    const know = new Map<string, { from: string; why: string }>();
    for (const k of peers?.know ?? []) if (k.known) know.set(k.memberId ?? k.id, { from: k.known.from.map((x) => KNOWN_WORDS[x]).join(", "), why: k.known.why });
    const passed = new Set((peers?.inbox ?? []).map((l) => l.who.id));
    return { myFn: data?.fn ?? me.function ?? null, hasIcp, know, passed };
  }, [peers, data, me.function, hasIcp]);
  const peerBy = useMemo(() => {
    const m = new Map<string, PeerRec>();
    for (const p of [...(peers?.serve ?? []), ...(peers?.know ?? [])]) m.set(p.memberId ?? p.id, p);
    return m;
  }, [peers]);
  const muted = useMemo(() => new Set((peers?.muted ?? []).map((m) => m.id)), [peers]);
  const seatIndex = useMemo(() => {
    const m = new Map<string, SeatAt>();
    for (const i of c.infos) for (const e of i.engs) m.set(e.id, { i, e });
    return m;
  }, [c.infos]);
  const vocab = useMemo(() => {
    const ind = new Set<string>();
    const fns = new Set<string>();
    for (const r of records) {
      for (const i of r.clients?.industries ?? []) ind.add(i);
      for (const x of r.fns ?? []) fns.add(x);
    }
    return { ind: [...ind], fns: [...fns] };
  }, [records]);
  const s = useMemo(() => fxSearch(q, vocab.ind, vocab.fns), [q, vocab]);
  const viewNow: FxView = s.view ?? view;
  const fNow = useMemo(() => fxMerge(f, s.f), [f, s.f]);
  const textRecs = useMemo(() => fxFind(records, s.words), [records, s.words]);
  const rows = useMemo(() => fxRows(textRecs, viewNow, fNow, ctx), [textRecs, viewNow, fNow, ctx]);
  // The views' counts follow the search: "eric c" counts only the cards it shows.
  const counts = useMemo(() => fxViewCounts(textRecs, ctx), [textRecs, ctx]);
  const chipN = useMemo(() => fxChipCounts(textRecs, viewNow, fNow, ctx), [textRecs, viewNow, fNow, ctx]);
  useEffect(() => setN(STEP), [viewNow, fNow, s.words.join(" ")]); // eslint-disable-line react-hooks/exhaustive-deps
  const searching = !!q.trim();
  /** Enter: what the box understood becomes the page's own view and filters; the rest of the words stay in the box. */
  const keep = () => {
    const now = fxSearch(text, vocab.ind, vocab.fns);
    if (!now.parts.length) return;
    if (now.view) setView(now.view);
    setF((x) => fxMerge(x, now.f));
    const rest = now.words.join(" ");
    setText(rest);
    setQ(rest);
  };
  const clearSearch = () => (setText(""), setQ(""), box.current?.focus());
  const clearAll = () => (clearSearch(), setF(fxNone()), setView("all"));
  const dropPart = (p: FxPart) => {
    const t = fxDropPart(text, p);
    setText(t);
    setQ(t);
  };
  const onChip = (k: FxChip) => {
    const fromBox = s.parts.find((p) => p.kind === "chip" && p.key === k);
    if (fromBox) return dropPart(fromBox);
    setF(fxFlip(f, k));
  };
  const onView = (k: FxView) => {
    const fromBox = s.parts.find((p) => p.kind === "view");
    let t = text;
    if (fromBox) (t = fxDropPart(text, fromBox)), setText(t), setQ(t);
    setView(k);
  };
  const openRec = open ? records.find((r) => r.id === open) ?? null : null;
  const at = openRec ? rows.findIndex((r) => r.id === openRec.id) : -1;
  const shownRows = rows.slice(0, n);
  /** The list is scoped (a view other than All, a filter or a search): only then does it say how many it holds. */
  const fxScoped = viewNow !== "all" || fxAny(fNow) || s.words.length > 0;
  const state = fxStateWords(viewNow, fNow, s.words, CHIP_WORDS);
  // A picked function, industry, level or region shows as its own chip, so it can be taken off.
  const picked: { k: "fn" | "industry" | "level" | "region"; v: string }[] = (["fn", "industry", "level", "region"] as const).filter((k) => !!f[k] && !s.f[k]).map((k) => ({ k, v: f[k] }));
  // A scroll sentinel: the next cards load as the member reaches the end, with Show more kept for keyboards.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    if (!el || rows.length <= n || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setN((x) => x + STEP), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [rows.length, n]);

  return (
    <>
      <form
        className="cm-find"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          keep();
        }}
      >
        <WIc n="search" />
        <input
          ref={box}
          data-fx-search
          type="search"
          enterKeyHint="search"
          value={text}
          maxLength={160}
          aria-label="Search fractionals by name, function, industry or client"
          placeholder="Search fractionals by name, function, industry or client"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && text && (e.stopPropagation(), clearSearch())}
        />
        {text && (
          <button type="button" className="cm-find-x" aria-label="Clear search" onClick={clearSearch}>
            <WIc n="x" />
          </button>
        )}
      </form>
      {s.parts.length > 0 && (
        <div className="cm-heard" role="group" aria-label="Understood from your search" data-fx-understood>
          <span className="m-small">Understood</span>
          {s.parts.map((p) => (
            <button key={p.kind + p.key} type="button" className="m-chip sm cm-heard-chip" aria-label={`Remove ${p.label}`} onClick={() => dropPart(p)}>
              {p.label} <WIc n="x" />
            </button>
          ))}
          <span className="m-small cm-heard-tip">Enter keeps them</span>
        </div>
      )}
      <Chips items={FX_VIEWS.map((v) => ({ k: v.key, label: v.label, n: data && v.key !== "all" ? counts[v.key] : undefined }))} on={viewNow} set={onView} label="Views" cls="cm3-views" />
      <div className="w-chiprow cm3-chips" role="group" aria-label="Narrow the list">
        {FX_CHIPS.filter((x) => ((x.key !== "same" && x.key !== "diff") || ctx.myFn) && (chipN[x.key] > 0 || fNow.chips.includes(x.key))).map((x) => (
          <button key={x.key} type="button" className="m-chip sm" data-fx-chip={x.key} aria-pressed={fNow.chips.includes(x.key)} onClick={() => onChip(x.key)}>
            {CHIP_WORDS[x.key] ?? x.label}
            {fxScoped ? ` (${chipN[x.key].toLocaleString("en-US")})` : ""}
          </button>
        ))}
        {picked.map((p) => (
          <button key={p.k} type="button" className="m-chip sm" aria-pressed="true" aria-label={`Remove ${p.v}`} onClick={() => (setF({ ...f, [p.k]: "" }))}>
            {p.v} <WIc n="x" />
          </button>
        ))}
        {(fxAny(f) || view !== "all") && (
          <button type="button" className="w-link" onClick={clearAll}>
            Clear
          </button>
        )}
      </div>
      <div className="w-row cm3-count">
        <span className="m-small" role="status" data-fx-state>
          {!data ? (failed ? "Fellow fractionals didn't load." : "Finding fractionals") : fxScoped ? `${plural(rows.length, "fractional")} · ${state}` : state}
        </span>
        <span className="w-sp" />
        <span className="m-seg" role="group" aria-label="Layout">
          <button type="button" aria-pressed={layout === "cards"} onClick={() => setLayout("cards")}>
            Cards
          </button>
          <button type="button" aria-pressed={layout === "dir"} onClick={() => setLayout("dir")}>
            Directory
          </button>
        </span>
      </div>
      {!data ? (
        failed ? (
          <Failed what="Fellow fractionals" error="Merlin couldn't be reached. Check your connection and try again." retry={() => void load()} />
        ) : (
          <Skel rows={3} line="Loading fellow fractionals" />
        )
      ) : !rows.length ? (
        <div className="pr3-empty" data-fx-empty>
          <b className="w-h4">
            {s.words.length
              ? `No fractional matches "${s.words.join(" ")}".`
              : searching || fxAny(fNow)
                ? "Nobody matches these filters."
                : viewNow === "know"
                  ? "Nobody in your contacts is here yet."
                  : viewNow === "passed"
                    ? "No fractional has referred you a company yet."
                    : viewNow === "same" && !hasIcp
                      ? "Say who your clients are first."
                      : "Nobody matches."}
          </b>
          {searching || fxAny(fNow) ? (
            <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={searching ? clearSearch : clearAll}>
              {searching ? "Clear search" : "Clear filters"}
            </button>
          ) : viewNow === "same" && !hasIcp ? (
            <button type="button" className="m-btn m-btn-sm m-btn-secondary" onClick={c.openProfile}>
              Set your ideal client
            </button>
          ) : null}
        </div>
      ) : layout === "cards" ? (
        <div className="cm-cards" data-fx-cards>
          {shownRows.map((r) => (
            <FrCard key={r.id} r={r} myFn={ctx.myFn} know={ctx.know.get(keyOf(r))} muted={!!r.memberId && muted.has(r.memberId)} onOpen={() => setOpen(r.id)} reload={load} find={find} />
          ))}
        </div>
      ) : (
        <div className="m-table cm-dir" role="table" aria-label="Fellow fractionals" data-fx-dir>
          <div className="m-thead" role="row">
            <span role="columnheader">Name</span>
            <span role="columnheader">Function</span>
            <span role="columnheader">Shared clients</span>
            <span role="columnheader">Industries</span>
            <span role="columnheader">Leads</span>
            <span role="columnheader">
              <span className="w-sr">Actions</span>
            </span>
          </div>
          {shownRows.map((r) => {
            const cw = commonWords(r);
            const lw = leadsWord(r);
            return (
              <div key={r.id} className="m-tr" role="row" tabIndex={0} onClick={() => setOpen(r.id)} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && setOpen(r.id)}>
                <div className="m-co" role="cell">
                  <Av name={r.locked ? "?" : nameOf(r)} s={40} id={r.id} pic={r.pic} hid={r.locked} />
                  <div style={{ minWidth: 0 }}>
                    <div className="m-name">
                      <span>{nameOf(r)}</span>
                    </div>
                    <small>{r.onMerlin ? (r.memberId && muted.has(r.memberId) ? "Muted" : r.connected ? "Connected" : ctx.know.get(keyOf(r))?.from ?? "On Merlin") : leadTitle(r)}</small>
                  </div>
                </div>
                <span className="m-ph-hide" role="cell">
                  {leadTitle(r)}
                  {r.seats.length > 0 && (
                    <small className="cm3-sub">
                      {r.now} now, {r.past} past
                    </small>
                  )}
                </span>
                <span className="m-ph-hide cm-common" role="cell">
                  {cw ? <b title={cw.b}>{cw.a}</b> : <span className="m-small">None yet</span>}
                </span>
                <span className="m-ph-hide m-small" role="cell">
                  {r.clients?.industries.slice(0, 2).join(", ") || "Not on file"}
                </span>
                <span className="m-ph-hide" role="cell">
                  {lw === "Open" ? <span className="cm-open">Open to leads</span> : <span className="m-small">{lw || "Not said"}</span>}
                </span>
                <div className="m-rowact w-racts m-ph-z" onClick={(e) => e.stopPropagation()}>
                  <CardAction r={r} reload={load} onOpen={() => setOpen(r.id)} small />
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div ref={end} aria-hidden />
      {rows.length > n && (
        <button type="button" className="m-btn m-btn-sm m-btn-secondary cm3-more" onClick={() => setN((x) => x + STEP)}>
          Show {Math.min(STEP, rows.length - n)} more
        </button>
      )}
      {openRec && (
        <Side
          onClose={() => (doneFirstCard(), setOpen(null))}
          label={`Card of ${nameOf(openRec)}`}
          foot={
            isFirstCard(openRec.memberId) ? (
              <button type="button" className="m-btn m-btn-primary cm3-on" data-first-on onClick={() => (doneFirstCard(), setOpen(null), c.openPage("today"))}>
                Show me companies
              </button>
            ) : null
          }
        >
          <CardPanel
            key={openRec.id}
            r={openRec}
            peer={peerBy.get(keyOf(openRec))}
            know={ctx.know.get(keyOf(openRec))}
            leadsWith={[...(peers?.inbox ?? []), ...(peers?.sent ?? [])].filter((l) => !!openRec.memberId && l.who.id === openRec.memberId)}
            muted={!!openRec.memberId && muted.has(openRec.memberId)}
            myFn={ctx.myFn}
            pos={at >= 0 ? (fxScoped ? `${at + 1} of ${rows.length.toLocaleString("en-US")}` : `Number ${at + 1} in this list`) : "Not in this view"}
            onMove={(d: number) => {
              const next = rows[at < 0 ? 0 : at + d];
              if (next) setOpen(next.id);
            }}
            onClose={() => setOpen(null)}
            seatIndex={seatIndex}
            waiting={c.waiting}
            reload={load}
            phone={c.phone}
          />
        </Side>
      )}
    </>
  );
}

/** "6 seats on file · 1 now": one card a person, with every seat of theirs counted on it. */
export const seatsOnFile = (r: Pick<FractionalRec, "seats">) => seatsLine(r);

/**
 * A card's one main button, the same size on every card: Message (on Merlin), Connect or See who (not on Merlin),
 * else See card. Never a card with no button.
 */
function CardAction({ r, reload, onOpen, small }: { r: FractionalRec; reload: () => Promise<void>; onOpen: () => void; small?: boolean }) {
  const cls = `m-btn ${small ? "m-btn-sm " : ""}m-btn-secondary`;
  if (r.memberId) return <ConnectButton member={{ id: r.memberId, first: firstOf(r) }} conversationId={r.conversationId} label="Message" className={cls} shared={sharedOf(r)} />;
  if ((r.locked && !r.onMerlin) || (r.invite && r.name)) return <RowAction r={r} reload={reload} wide />;
  return (
    <button type="button" className={cls} onClick={onOpen}>
      See card
    </button>
  );
}

/**
 * One fractional as a card, the same five parts on every card in the same order (owner, Dec 16: rows line up, buttons
 * line up): who they are, up to three tags, how they work beside you, two facts, then one button and the "..." menu.
 * A part with nothing to say keeps its place, so a row of cards lines up (subgrid).
 */
function FrCard({ r, myFn, know, muted, onOpen, reload, find }: { r: FractionalRec; myFn: string | null; know?: { from: string; why: string }; muted: boolean; onOpen: () => void; reload: () => Promise<void>; find: ReturnType<typeof useCoFinder> }) {
  const lw = leadsWord(r);
  const [refer, setRefer] = useState(false);
  const expertise = [...new Set([...(r.fns ?? []), ...(r.clients?.industries ?? [])])].slice(0, 3);
  const complement = !r.fn || !myFn ? null : r.fn !== myFn ? `Works beside your ${myFn} work: ${r.fn}` : `Same function: someone to pass the clients you can't take`;
  const cw = r.common;
  const status = r.onMerlin ? (muted ? "Muted" : r.connected ? "Connected" : lw === "Open" ? "Open to leads" : lw === "Not now" ? "Not taking leads now" : "On Merlin") : null;
  // The second fact: what you share, else how you know them, else the evidence they show, else nothing in common yet.
  const second: { k: string; v: ReactNode } =
    cw && (cw.names.length > 0 || cw.locked > 0)
      ? {
          k: cw.why === "seat" ? "Shared clients" : cw.why === "pipeline" ? "In your pipeline" : "In your Crystal Ball",
          v: (
            <>
              {cw.names[0] && <CoMark i={find(null, cw.names[0])} name={cw.names[0]} s={20} />}
              <b>{cw.names[0] ?? `${cw.locked} locked`}</b>
              {cw.names.length + cw.locked > 1 && <span className="m-chip sm">+{cw.names.length + cw.locked - 1}</span>}
            </>
          ),
        }
      : know
        ? { k: "How you know them", v: know.from }
        : r.cases?.length
          ? { k: "Evidence", v: r.cases.length === 1 ? "1 case study shown" : `${r.cases.length} case studies shown` }
          : { k: "In common", v: <span className="m-small">None yet</span> };
  const [write, setWrite] = useState(false);
  const me = useApp().me;
  // Connect sends on one tap (ConnectInvite); writing your own note first is here, out of its way.
  const canWrite = !r.memberId && !!r.invite && !!r.name && ["new", "again"].includes(connectStage(r.invite, Date.now()));
  const menu = [
    { icon: "user" as const, label: "Open their card", onClick: onOpen },
    ...(canWrite ? [{ icon: "pencil" as const, label: "Write your own note", onClick: () => setWrite(true) }] : []),
    ...(r.memberId ? [{ icon: "team" as const, label: "Refer it to a fractional", sub: r.leads === "off" ? `${firstOf(r)} is not taking leads right now` : "Pick a company that fits them", disabled: r.leads === "off", onClick: () => setRefer(true) }] : []),
  ];
  return (
    <section className="cm-card" data-fx-card={r.id} onClick={onOpen} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && onOpen()} aria-label={`${nameOf(r)}, ${leadTitle(r)}`}>
      <div className="cm-card-h">
        <Av name={r.locked ? "?" : nameOf(r)} s={56} id={r.id} pic={r.pic} hid={r.locked} />
        <div style={{ minWidth: 0 }}>
          <b>{nameOf(r)}</b>
          <small>{leadTitle(r)}</small>
          {status ? <span className={`cm3-avail${lw === "Open" && !muted ? " on" : ""}`}>{status}</span> : <span className="cm3-avail" aria-hidden />}
        </div>
      </div>
      <div className="w3-tags cm-card-tags">
        {expertise.map((t) => (
          <span key={t} className="m-chip soft">
            {t}
          </span>
        ))}
      </div>
      <p className="cm-comp">{complement ? <><WIc n="people" /> {complement}</> : null}</p>
      <dl className="cm-facts">
        <div>
          <dt>Seats held</dt>
          <dd>{seatsOnFile(r) ?? <span className="m-small">Not on file</span>}</dd>
        </div>
        <div>
          <dt>{second.k}</dt>
          <dd className="cm-common">{second.v}</dd>
        </div>
      </dl>
      <div className="cm-card-f" onClick={(e) => e.stopPropagation()}>
        <div className="cm-act">
          <div className="cm-act-main">
            <CardAction r={r} reload={reload} onOpen={onOpen} />
          </div>
          {r.memberId && <PassButtonFor r={r} open={refer} onClose={() => setRefer(false)} />}
          <RowMenu label={`More for ${nameOf(r)}`} items={menu} />
        </div>
        {write && r.invite && r.name && <ConnectWrite p={{ who: `r:${r.id}`, name: r.name, fn: r.fn, path: r.invite.path, at: r.invite.at, n: r.invite.n, connected: r.invite.connected, reach: r.invite.reach }} me={me.name} onClose={() => setWrite(false)} onDone={() => void reload()} />}
      </div>
    </section>
  );
}

/** Referrals and team-up asks, on top: the work fractionals pass each other. */
function Referrals({ peers, openTeam }: { peers: ReturnType<typeof usePeers>["view"]; openTeam: (id: string) => void }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [allSent, setAllSent] = useState(false);
  if (!peers) return <Skel rows={2} />;
  const lead = [...peers.inbox].filter((l) => l.status === "new").sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
  const ask = peers.teams.filter((t) => !t.invited && t.status === "invited")[0] ?? null;
  // Leads you referred (PMF F4): members and people not on Merlin, with the one status the sender sees.
  const referred = peers.referred ?? [];
  const sent = allSent ? referred : referred.slice(0, 2);
  const linkAct = async (id: string, type: "peer.linkOff" | "peer.linkAgain") => {
    setBusy(id);
    const r = await peersAct({ type, id });
    setBusy(null);
    toast(r.message, !r.ok);
  };
  const answer = async (l: LeadRec, take: boolean, why?: string) => {
    setBusy(l.id);
    const r = await peersAct({ type: "peer.answer", id: l.id, take, ...(why ? { why } : {}) });
    setBusy(null);
    toast(r.message, !r.ok);
  };
  const teamAnswer = async (t: TeamRec, join: boolean) => {
    setBusy(t.id);
    const r = await peersAct({ type: "peer.teamAnswer", id: t.id, join });
    setBusy(null);
    toast(r.message, !r.ok);
  };
  return (
    // It scrolls sideways on a phone: focusable, so the keyboard can scroll it too.
    <section className="cm-refs" aria-label="Referrals" tabIndex={0}>
      {lead ? (
        <div className="cm-ref gold">
          <div className="w-row">
            <Av name={lead.who.name} s={32} />
            <span className="w-kicker cm3-k gold">
              <WIc n="send" /> Referral for you
            </span>
          </div>
          <p>
            <b>
              {lead.who.first} referred {lead.name ?? (lead.kind ? `a ${lead.kind}` : "a company")} to you.
            </b>{" "}
            {lead.line}
            {lead.note ? ` "${lead.note.slice(0, 90)}"` : ""}
            {lead.opened ? " It opened free for you." : ""}
          </p>
          <div className="w-row" style={{ marginTop: "auto" }}>
            <button type="button" className="w-link" onClick={() => c.openCompany(lead.company)}>
              Open the company
            </button>
            <span className="w-sp" />
            <NotForMe className="m-btn m-btn-sm m-btn-ghost" disabled={busy === lead.id} onPick={(why) => void answer(lead, false, why)} />
            <button type="button" className="m-btn m-btn-sm m-btn-primary" disabled={busy === lead.id} onClick={() => void answer(lead, true)}>
              Take it
            </button>
          </div>
        </div>
      ) : (
        <div className="cm-ref">
          <span className="w-kicker cm3-k">Referrals for you</span>
          <p>None waiting. While you are open to leads, a fractional can refer you a company.</p>
        </div>
      )}
      {ask ? (
        <div className="cm-ref am">
          <div className="w-row">
            <Av name={ask.with.name} s={32} />
            <span className="w-kicker cm3-k am">
              <WIc n="people" /> Team-up ask
            </span>
          </div>
          <p>
            <b>
              {ask.with.first} asks to team up on {ask.name ?? (ask.kind ? `a ${ask.kind}` : "a company")}.
            </b>{" "}
            {ask.me.fn && ask.with.fn ? `A ${ask.with.fn} and ${ask.me.fn} pitch, together.` : ""} {timeAgo(ask.at)}
          </p>
          <div className="w-row" style={{ marginTop: "auto" }}>
            <button type="button" className="w-link" onClick={() => openTeam(ask.id)}>
              See the team space
            </button>
            <span className="w-sp" />
            <button type="button" className="m-btn m-btn-sm m-btn-ghost" disabled={busy === ask.id} onClick={() => void teamAnswer(ask, false)}>
              Not now
            </button>
            <button type="button" className="m-btn m-btn-sm m-btn-primary" disabled={busy === ask.id} onClick={() => void teamAnswer(ask, true)}>
              Team up
            </button>
          </div>
        </div>
      ) : (
        <div className="cm-ref">
          <span className="w-kicker cm3-k">Team-up asks</span>
          <p>None yet. Open a card and choose Team up to pitch a client together, each in your own function.</p>
        </div>
      )}
      <div className="cm-ref" data-referred>
        <span className="w-kicker cm3-k forest">
          <WIc n="check" /> Leads you referred
        </span>
        {sent.length ? (
          sent.map((l) => (
            <div key={l.id} className="cm-refd">
              <p>
                <b>
                  {l.label} to {l.first}:
                </b>{" "}
                {REFER_STATUS_WORDS[l.status]}
              </p>
              {l.kind === "link" && l.status === "sent" && (
                <button type="button" className="w-link" disabled={busy === l.id} onClick={() => void linkAct(l.id, "peer.linkOff")}>
                  Turn off
                </button>
              )}
              {l.kind === "link" && l.status === "expired" && (
                <button type="button" className="w-link" disabled={busy === l.id} onClick={() => void linkAct(l.id, "peer.linkAgain")}>
                  Send a new link
                </button>
              )}
            </div>
          ))
        ) : (
          <p>None yet. Refer a company that isn&apos;t your fit.</p>
        )}
        {/* The daily limit at the moment it applies, never as a standing rule. */}
        {peers.passesLeft <= 3 && <span className="m-small">{peers.passesLeft === 0 ? "No referrals left today. More tomorrow." : `${peers.passesLeft} of ${PASS_DAILY} referrals left today`}</span>}
        {referred.length > 2 && (
          <button type="button" className="w-link" aria-expanded={allSent} onClick={() => setAllSent((x) => !x)}>
            {allSent ? "Show fewer" : `See all ${referred.length}`} <WIc n="arrow" />
          </button>
        )}
      </div>
    </section>
  );
}

/* ---------------- Your circle and your teams (on Referrals) ---------------- */

function Circle({ peers, openTeam }: { peers: ReturnType<typeof usePeers>["view"]; openTeam: (id: string) => void }) {
  if (!peers) return <Skel rows={2} />;
  return (
    <div className="cm-peer-grid cm3-circle">
      <section className="m-panel cm3-pan">
        <div className="m-panel-h">
          <h2 className="m-h3">Your circle</h2>
        </div>
        <div className="m-panel-b w3-host">
          <CircleSection circle={peers.circle ?? null} offer={peers.offer ?? null} heading={false} />
        </div>
      </section>
      <section className="m-panel cm3-pan">
        <div className="m-panel-h">
          <h2 className="m-h3">Your teams</h2>
        </div>
        <div className="m-panel-b w3-host">{peers.teams.length ? <Teams teams={peers.teams} onOpen={openTeam} /> : <p className="w-help">No teams yet. Open a fractional&apos;s card and choose Team up: a shared space for one company, its note and its thread.</p>}</div>
      </section>
    </div>
  );
}

/* ---------------- How credits work ---------------- */

/**
 * Every credit rule on this page in one place, behind one link (owner audit 2026-12-03), from the same
 * constants the server uses. A local disclosure until the shared How credits work lands.
 */
function HowCredits() {
  const [open, setOpen] = useState(false);
  // On the one overlay system: focus goes in, Esc closes the panel (and nothing else), focus goes back to its link.
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, { on: open, onEscape: () => setOpen(false), tab: "free" });
  return (
    <span className="cm3-how">
      <button type="button" className="w-link" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        How credits work
      </button>
      {open && (
        <div ref={ref} className="m-panel cm3-how-p" role="region" aria-label="How credits work">
          <ul>
            <li>Seeing fellow fractionals and messaging them never costs a credit.</li>
            <li>Invite a fractional. {INVITE_EARN_RULE}</li>
            <li>
              Refer a company that isn&apos;t your fit to a fractional. You earn {PASS_CREDIT} credits when they take it. Up to {PASS_DAILY} referrals a day.
            </li>
          </ul>
          <button type="button" className="m-btn m-btn-sm m-btn-ghost" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      )}
    </span>
  );
}

/* ---------------- Referral partners ---------------- */

function Partners({ groups, fits }: { groups: ReturnType<typeof partnerGroups>["groups"]; fits: number }) {
  const c = useApp();
  if (!c.me.icp)
    return (
      <div className="pr3-empty">
        <b className="w-h4">Say who your clients are</b>
        <p className="w-help">Referral partners are the fractionals in other functions at companies that fit your ideal client. Set it and they show here.</p>
        <button type="button" className="w-link" onClick={c.openProfile}>
          Set your ideal client
        </button>
      </div>
    );
  if (!groups.length)
    return (
      <div className="pr3-empty">
        <b className="w-h4">No referral partners yet</b>
        <p className="w-help">{fits ? `${withCommas(fits)} companies fit your ideal client, and none has a seat in another function on file yet.` : "No company on file fits your ideal client yet."}</p>
      </div>
    );
  return (
    <>
      <p className="m-small cm3-count">
        Who held seats in other functions at {fits} {fits === 1 ? "company" : "companies"} that fit your ideal client. Names you haven&apos;t opened stay locked.
      </p>
      {groups.map((g) => (
        <section key={g.fn} className="cm3-pgroup">
          <h2 className="m-h3">
            {g.fn} <span className="m-small">{g.seats.length + g.unnamed} {g.seats.length + g.unnamed === 1 ? "seat" : "seats"}</span>
          </h2>
          <div className="cm-partners">
            {g.seats.slice(0, 6).map(({ i, e }) => {
              const op = e.cells.operator;
              const who = op && op.s === "value" ? String(op.v) : null;
              return (
                <div key={e.id} className="cm-pcard">
                  <CoLink id={i.c.id} focus={e.id} className="w-row" label={i.c.hidden ? "Open this company" : `Open ${i.c.name}`}>
                    <CoMark i={i} s={36} />
                    <div style={{ minWidth: 0 }}>
                      <b className="cm3-pco">{i.c.hidden ? "Locked company" : i.c.name}</b>
                      <small className="m-small" style={{ display: "block" }}>
                        {[cellShown(i.c.cells.industry), cellShown(e.cells.start)].filter(Boolean).join(" · ")}
                      </small>
                    </div>
                  </CoLink>
                  <div className="role">{seatLead(e)}</div>
                  <p className="m-small">{who ? `${who}${holderIsMember(e) ? " · on Merlin" : ""}` : "Name locked: open it on the company"}</p>
                  <div className="w-row" style={{ marginTop: "auto", flexWrap: "wrap" }}>
                    {who && e.invite ? <InviteConnect e={e} name={who} company={i.c.name} /> : null}
                    <button type="button" className="w-link" onClick={() => c.openCompany(i.c.id, e.id)}>
                      Open the company <WIc n="arrow" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {g.unnamed > 0 && <p className="m-small">And {g.unnamed} more with nobody named yet.</p>}
        </section>
      ))}
    </>
  );
}

