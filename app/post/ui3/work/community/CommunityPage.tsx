"use client";

/**
 * Community in the new design (RN_UI3; find-design/v5/work.html, Community): one page, two tabs
 * (owner audit 2026-12-03: Find fractionals and Referrals, every feature of the four tabs before kept).
 * Relationships should feel human: the page leads with people and the work they pass each other.
 *
 *   Find fractionals   the views (All, Serve the same clients as you, You know, Referred you a
 *                      company) and chips with counts; Ask Merlin sets them from plain words (askFx);
 *                      Cards (expertise, how they complement you, availability, shared clients, how
 *                      you know them) or the compact Directory. A card opens today's card panel
 *                      (Message, Refer a company, Team up, Mute; Seats, Evidence, Connection). Muted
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
 * Other members' networks stay private: "You know" is built from the member's own sources only.
 */
import { NotForMe } from "../../../NotForMe";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLayer } from "../../../ui";
import type { FractionalRec } from "@/lib/tableTypes";
import { KNOWN_WORDS, type LeadRec, type PeerRec, type TeamRec } from "@/lib/peersCore";
import { INVITE_EARN_RULE } from "@/lib/tableFields";
import { PASS_CREDIT, PASS_DAILY } from "@/lib/peersCore";
import { useToast, timeAgo } from "../../../../ui/shared";
import { useApp } from "../../../shell/pages";
import { ConnectButton, MessagesPage } from "../../../Messages";
import { CircleSection } from "../../../Peers";
import { TeamSpace } from "../../../PeerSheets";
import { peersAct, takePeersWant, usePeers } from "../../../peersStore";
import { useFractionals, sharedOf, type SeatAt } from "../../../Fractionals";
import { InvitePanel, InviteConnect } from "../../../Invite";
import { CardPanel, MutedList, PassButtonFor, RowAction, Teams, YourCard } from "../../../fractionals/FractionalsPage";
import { FX_CHIPS, FX_VIEWS, askFx, doneWantMember, peekWantMember, commonWords, fxAny, fxChipCounts, fxFlip, fxNone, fxPickers, fxRows, fxViewCounts, keyOf, leadTitle, leadsWord, directoryRecords, seatsLine, type FxCtx, type FxFilters, type FxView } from "../../../fractionalsModel";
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
  const records = useMemo(() => directoryRecords(data?.records ?? [], data ? (peers ?? null) : null), [data, peers]);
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
  const mine = records.find((r) => r.you) ?? null;
  const openTeam = (peers?.teams ?? []).find((t) => t.id === space) ?? null;

  return (
    <WorkMain group="Community" title={titles[tab]} cls={`w3-cm w3-cm-${tab}`}>
      {(
        <Band
          art="community"
          title={tab === "messages" ? "Messages" : "Fractionals"}
          sub={tab === "messages" ? "Intros, referrals and questions with other fractionals. Their email and phone never show here." : "Fractionals who serve your kind of client, the ones you know, and the work you pass each other. Free on every plan."}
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
      {/* Two tabs (owner audit 2026-12-03). Messages is its own sidebar item, so it is never a tab here. */}
      {tab !== "messages" && (
        <Tabs
          label="Community"
          on={tab}
          set={go}
          items={[
            { k: "fractionals", label: "Find fractionals", n: data ? records.filter((r) => !r.you).length : undefined },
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
        <Sheet title="Invite a fractional" onClose={() => setInvite(false)}>
          <p className="w-help">A fractional you trust, to swap the clients that aren&apos;t your fit.</p>
          <div className="w3-host">
            <InvitePanel fn={c.me.function ?? null} code={c.me.inviteCode} />
          </div>
        </Sheet>
      )}
      {openTeam && <TeamSpace t={openTeam} onClose={() => setSpace(null)} openCompany={c.openCompany} />}
    </WorkMain>
  );
}

/** Today's card panels (a fractional's card, Your card) in a panel from the right. */
function Side({ onClose, label, children }: { onClose: () => void; label: string; children: ReactNode }) {
  // On the one overlay system: focus goes in, Tab stays inside, Esc closes the panel (the page stays), focus goes back.
  const ref = useDialog(onClose);
  return (
    <>
      <div className="w-drawer-scrim" onClick={onClose} />
      <div ref={ref} className="w-drawer wide cm3-side w3-host" role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </>
  );
}

/* ---------------- Fractionals ---------------- */

function Fractionals({ records, data, failed, load, peers, openTeam }: { records: FractionalRec[]; data: ReturnType<typeof useFractionals>["data"]; failed: ReturnType<typeof useFractionals>["failed"]; load: () => Promise<void>; peers: ReturnType<typeof usePeers>["view"]; openTeam: (id: string) => void }) {
  const c = useApp();
  const find = useCoFinder();
  const me = c.me;
  const hasIcp = !!me.icp && !!(me.icp.industries.length || me.icp.employees.length || me.icp.revenue.length || me.icp.countries.length);
  const [view, setView] = useState<FxView>("all");
  const [f, setF] = useState<FxFilters>(fxNone());
  const [askText, setAskText] = useState("");
  const [asked, setAsked] = useState<{ said: string[]; unknown: string[] } | null>(null);
  const [layout, setLayout] = useState<"cards" | "dir">("cards");
  const [n, setN] = useState(STEP);
  const [open, setOpen] = useState<string | null>(null);
  // FUNC-10: a Messages thread's Profile asks for that member's card (fractionalsModel.ts openFractionalFor). This page
  // never read it, so Profile opened the bare directory. Their card opens once the directory and Peers are in.
  const toast = useToast();
  const [wantMember] = useState(() => peekWantMember());
  useEffect(() => {
    if (!wantMember || !data || !peers) return;
    doneWantMember();
    const r = records.find((x) => x.memberId === wantMember);
    if (r) setOpen(r.id);
    else toast("Their card isn't listed in Fractionals.");
  }, [wantMember, data, peers, records]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const rows = useMemo(() => fxRows(records, view, f, ctx), [records, view, f, ctx]);
  const counts = useMemo(() => fxViewCounts(records, ctx), [records, ctx]);
  const chipN = useMemo(() => fxChipCounts(records, view, f, ctx), [records, view, f, ctx]);
  const pick = useMemo(() => fxPickers(records, view, ctx), [records, view, ctx]);
  useEffect(() => setN(STEP), [view, f]);
  const ask = (text: string) => {
    const all = new Set<string>();
    for (const r of records) for (const i of r.clients?.industries ?? []) all.add(i);
    const a = askFx(text, [...all], pick.fn.map(([x]) => x));
    setF(a.f);
    if (a.view) setView(a.view);
    setAsked({ said: a.said, unknown: a.unknown });
  };
  const openRec = open ? records.find((r) => r.id === open) ?? null : null;
  const at = openRec ? rows.findIndex((r) => r.id === openRec.id) : -1;
  const shownRows = rows.slice(0, n);
  /** The list is scoped (a view other than All, or a filter on): only then does it say how many it holds. */
  const fxScoped = view !== "all" || fxAny(f);

  return (
    <>
      <div className="w-toolbar cm3-tools">
        {/* All is every fractional on file: never counted (owner decision 2026-12-13, lib/countRules.ts scopedCount). */}
        <Chips items={FX_VIEWS.map((v) => ({ k: v.key, label: v.label, n: data && v.key !== "all" ? counts[v.key] : undefined }))} on={view} set={(k) => (setView(k), setAsked(null))} label="Views" cls="cm3-views" />
        <form
          className="cm-ask"
          onSubmit={(e) => {
            e.preventDefault();
            if (askText.trim()) ask(askText);
          }}
        >
          <WIc n="spark" />
          <input value={askText} maxLength={160} aria-label="Ask Merlin to narrow this list" placeholder="Ask Merlin: a fintech CFO open to leads" onChange={(e) => setAskText(e.target.value)} />
          <button type="submit" className="m-btn m-btn-sm m-btn-primary">
            Ask
          </button>
        </form>
      </div>
      <div className="w-chiprow cm3-chips" role="group" aria-label="Narrow the list">
        {FX_CHIPS.filter((x) => ((x.key !== "same" && x.key !== "diff") || ctx.myFn) && (chipN[x.key] > 0 || f.chips.includes(x.key))).map((x) => (
          <button key={x.key} type="button" className="m-chip sm" aria-pressed={f.chips.includes(x.key)} onClick={() => (setF(fxFlip(f, x.key)), setAsked(null))}>
            {CHIP_WORDS[x.key] ?? x.label}{fxScoped ? ` (${chipN[x.key].toLocaleString("en-US")})` : ""}
          </button>
        ))}
        {fxAny(f) && (
          <button type="button" className="w-link" onClick={() => (setF(fxNone()), setAsked(null), setAskText(""))}>
            Clear
          </button>
        )}
      </div>
      <div className="w-row cm3-count">
        <span className="m-small" role="status">
          {!data ? (failed ? "Fellow fractionals didn't load." : "Finding fractionals") : asked && fxAny(f) ? `Merlin set ${asked.said.join(", ") || "these filters"}. ${rows.length.toLocaleString("en-US")} ${rows.length === 1 ? "fractional matches" : "fractionals match"}.` : fxScoped ? `${rows.length.toLocaleString("en-US")} ${rows.length === 1 ? "fractional" : "fractionals"}` : "Every fractional on file"}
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
        <div className="pr3-empty">
          <b className="w-h4">{view === "know" ? "Nobody you know is here yet" : view === "passed" ? "No fractional has referred you a company yet" : view === "same" && !hasIcp ? "Say who your clients are" : "Nobody matches"}</b>
          <p className="w-help">
            {view === "know" ? "Connect your network and the fellow fractionals you've met show here. Only you see it." : view === "same" && !hasIcp ? "Set your ideal client and this view fills with the fractionals who serve the same kind." : "Try fewer chips."}
          </p>
          {fxAny(f) && (
            <button type="button" className="w-link" onClick={() => (setF(fxNone()), setAsked(null))}>
              Clear the filters
            </button>
          )}
        </div>
      ) : layout === "cards" ? (
        <div className="cm-cards">
          {shownRows.map((r) => (
            <FrCard key={r.id} r={r} myFn={ctx.myFn} know={ctx.know.get(keyOf(r))} muted={!!r.memberId && muted.has(r.memberId)} onOpen={() => setOpen(r.id)} reload={load} find={find} />
          ))}
        </div>
      ) : (
        <div className="m-table cm-dir" role="table" aria-label="Fellow fractionals">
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
                    {/* Not on Merlin: the row's own button is Connect (RowAction), or nothing where nobody can connect with them. */}
                    {r.onMerlin && <small>{r.memberId && muted.has(r.memberId) ? "Muted" : r.connected ? "Connected" : ctx.know.get(keyOf(r))?.from ?? "On Merlin"}</small>}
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
                  {r.memberId ? <ConnectButton member={{ id: r.memberId, first: firstOf(r) }} conversationId={r.conversationId} label="Message" className="m-btn m-btn-sm m-btn-secondary" shared={sharedOf(r)} /> : <RowAction r={r} reload={load} wide />}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {rows.length > n && (
        <button type="button" className="m-btn m-btn-sm m-btn-secondary cm3-more" onClick={() => setN((x) => x + STEP)}>
          Show {fxScoped ? Math.min(STEP, rows.length - n) : STEP} more
        </button>
      )}
      {openRec && (
        <Side onClose={() => setOpen(null)} label={`Card of ${nameOf(openRec)}`}>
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

/** One fractional as a card: who they are, what they bring, how you would work together. Only facts on file. */
/** "6 seats on file · 1 now": one card a person, with every seat of theirs counted on it. */
export const seatsOnFile = (r: Pick<FractionalRec, "seats">) => seatsLine(r);

function FrCard({ r, myFn, know, muted, onOpen, reload, find }: { r: FractionalRec; myFn: string | null; know?: { from: string; why: string }; muted: boolean; onOpen: () => void; reload: () => Promise<void>; find: ReturnType<typeof useCoFinder> }) {
  const lw = leadsWord(r);
  const [refer, setRefer] = useState(false);
  const expertise = [...new Set([...(r.fns ?? []), ...(r.clients?.industries ?? [])])].slice(0, 3);
  const complement = !r.fn || !myFn ? null : r.fn !== myFn ? `Works beside your ${myFn} work: ${r.fn}` : `Same function: someone to pass the clients you can't take`;
  const cw = r.common;
  return (
    <section className="cm-card" onClick={onOpen} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && onOpen()} aria-label={`${nameOf(r)}, ${leadTitle(r)}`}>
      <div className="cm-card-h">
        <Av name={r.locked ? "?" : nameOf(r)} s={56} id={r.id} pic={r.pic} hid={r.locked} />
        <div style={{ minWidth: 0 }}>
          <b>{nameOf(r)}</b>
          <small>{r.title ?? leadTitle(r)}</small>
          {/* Not on Merlin: the card's own button is Connect (RowAction, below), or nothing where nobody can connect with them. */}
          {r.onMerlin && (
            <span className={`cm3-avail${lw === "Open" ? " on" : ""}`}>{muted ? "Muted" : r.connected ? "Connected" : lw === "Open" ? "Open to leads" : lw === "Not now" ? "Not taking leads now" : "On Merlin"}</span>
          )}
        </div>
      </div>
      {expertise.length > 0 && (
        <div className="w3-tags">
          {expertise.map((t) => (
            <span key={t} className="m-chip soft">
              {t}
            </span>
          ))}
        </div>
      )}
      {complement && (
        <p className="cm-comp">
          <WIc n="people" /> {complement}
        </p>
      )}
      {r.headline && <p className="cm3-line">{r.headline}</p>}
      <dl className="cm-facts">
        {cw && (cw.names.length > 0 || cw.locked > 0) && (
          <div>
            <dt>{cw.why === "seat" ? "Shared clients" : cw.why === "pipeline" ? "In your pipeline" : "In your Crystal Ball"}</dt>
            <dd className="cm-common">
              {cw.names[0] && <CoMark i={find(null, cw.names[0])} name={cw.names[0]} s={20} />}
              <b>{cw.names[0] ?? `${cw.locked} locked`}</b>
              {cw.names.length + cw.locked > 1 && <span className="m-chip sm">+{cw.names.length + cw.locked - 1}</span>}
            </dd>
          </div>
        )}
        {seatsOnFile(r) && (
          <div>
            <dt>Seats held</dt>
            <dd>{seatsOnFile(r)}</dd>
          </div>
        )}
        {know && (
          <div>
            <dt>How you know them</dt>
            <dd>{know.from}</dd>
          </div>
        )}
        {r.cases?.length ? (
          <div>
            <dt>Evidence</dt>
            <dd>{r.cases.length === 1 ? "1 case study shown" : `${r.cases.length} case studies shown`}</dd>
          </div>
        ) : null}
      </dl>
      <div className="cm-card-f" onClick={(e) => e.stopPropagation()}>
        <div className="m-rowact">
          {r.memberId ? (
            <>
              <ConnectButton member={{ id: r.memberId, first: firstOf(r) }} conversationId={r.conversationId} label="Message" className="m-btn m-btn-sm m-btn-primary" shared={sharedOf(r)} />
              {/* One main button: Refer it to a fractional is in the three-dot menu. */}
              <PassButtonFor r={r} open={refer} onClose={() => setRefer(false)} />
              <RowMenu label={`More for ${nameOf(r)}`} items={[{ icon: "team", label: "Refer it to a fractional", sub: r.leads === "off" ? `${firstOf(r)} is not taking leads right now` : "Free for them", disabled: r.leads === "off", onClick: () => setRefer(true) }]} />
            </>
          ) : (
            <RowAction r={r} reload={reload} wide />
          )}
        </div>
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
  const sent = allSent ? peers.sent : peers.sent.slice(0, 2);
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
            {lead.note ? ` "${lead.note.slice(0, 90)}"` : ""} It opened free for you.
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
          <p>None waiting. While you are open to leads, a company a fractional refers to you opens free for you.</p>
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
      <div className="cm-ref">
        <span className="w-kicker cm3-k forest">
          <WIc n="check" /> Referrals you sent
        </span>
        {sent.length ? (
          sent.map((l) => (
            <p key={l.id}>
              <b>
                {l.name ?? "A company"} to {l.who.first}:
              </b>{" "}
              {l.won ? "they won it." : l.status === "taken" ? "they took it." : l.status === "declined" ? (l.why ? `not a fit: ${l.why.toLowerCase()}.` : "not a fit.") : "waiting."}
            </p>
          ))
        ) : (
          <p>None yet. Refer a company that isn&apos;t your fit from a fractional&apos;s card.</p>
        )}
        {/* The daily limit at the moment it applies, never as a standing rule (the rule is in How credits work). */}
        {peers.passesLeft <= 3 && <span className="m-small">{peers.passesLeft === 0 ? "No referrals left today. More tomorrow." : `${peers.passesLeft} of ${PASS_DAILY} referrals left today`}</span>}
        {peers.sent.length > 2 && (
          <button type="button" className="w-link" aria-expanded={allSent} onClick={() => setAllSent((x) => !x)}>
            {allSent ? "Show fewer" : `See all ${peers.sent.length}`} <WIc n="arrow" />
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

