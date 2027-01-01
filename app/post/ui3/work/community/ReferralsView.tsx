"use client";

/**
 * Community, Referrals (owner, Dec 23, 2026): the referral waiting for the member, what they referred, and the ways to
 * work together (referral partners, their circle, their teams), each opened in place.
 */
import { formerLine } from "@/lib/formerName";
import { useMemo, useState, type ReactNode } from "react";
import { PASS_DAILY, type ConnectedPerson, type LeadRec, type PeersView, type TeamRec } from "@/lib/peersCore";
import { withCommas } from "@/lib/withCommas";
import { fmtMonth, useToast } from "../../../../ui/shared";
import { CoLink } from "../../../CoLink";
import { InviteConnect } from "../../../Invite";
import { ConnectButton } from "../../../Messages";
import { NotForMe } from "../../../NotForMe";
import { PassSheet } from "../../../PeerSheets";
import { CircleSection } from "../../../Peers";
import { Teams } from "../../../fractionals/FractionalsPage";
import { plural } from "../../../hooks";
import { shown as cellShown } from "../../../model";
import { holderIsMember, partnerGroups, seatLead } from "../../../partnersModel";
import { peersAct } from "../../../peersStore";
import { useApp } from "../../../shell/pages";
import { openRole } from "../../model";
import { ViewsAct } from "../../viewsAct";
import { CoMark, Failed } from "../parts";
import { WIc } from "../icons";
import { shortTitle } from "./doors";
import { an, coOf, daysAgo, low, referralsHead, referredHead, referredLine } from "./heads";
import { Chain, CpWait, HowCredits } from "./pieces";

const FEW = 3;
export function ReferralsView({ peers, failed, openTeam }: { peers: PeersView | null; failed: string | null; openTeam: (id: string) => void }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [taken, setTaken] = useState<LeadRec | null>(null);
  const [refer, setRefer] = useState(false);
  const leads = useMemo(() => (peers?.inbox ?? []).filter((l) => l.status === "new").sort((a, b) => b.at.localeCompare(a.at)), [peers]);
  const asks = (peers?.teams ?? []).filter((t) => !t.invited && t.status === "invited");
  const run = async (id: string, action: Parameters<typeof peersAct>[0]) => {
    setBusy(id);
    const r = await peersAct(action);
    setBusy(null);
    toast(r.message, !r.ok);
    return r.ok;
  };
  const answer = async (l: LeadRec, take: boolean, why?: string) => {
    if ((await run(l.id, { type: "peer.answer", id: l.id, take, ...(why ? { why } : {}) })) && take) setTaken(l);
  };
  const whoIs = (l: LeadRec) => peers?.connected?.find((p) => p.id === l.who.id);
  const isOff = !peers && !!failed;
  return (
    <>
      <ViewsAct>
        <button type="button" className="m-btn m-btn-secondary" onClick={() => setRefer(true)} data-refer>
          <WIc n="plus" /> Refer a company
        </button>
      </ViewsAct>
      <h1 className="cmx-h1" tabIndex={-1}>
        {peers ? referralsHead({ leads, asks, taken }) : isOff ? "Referrals" : <span className="cmx-bone cmx-bone-h1"><span className="w-sr">Referrals</span></span>}
      </h1>
      {isOff ? (
        <Failed what="Your referrals" retry={() => window.location.reload()} />
      ) : !peers ? (
        <CpWait line="Loading your referrals" cards="referral" rows={2} />
      ) : (
        <>
          {(taken || leads.length > 0 || asks.length > 0) && (
            <div className="cmx-waiting" data-waiting>
              {taken && <LeadCard key={taken.id} who={whoIs(taken)} l={peers.inbox.find((x) => x.id === taken.id) ?? taken} taken first busy={false} onAnswer={() => undefined} />}
              {leads.map((l, i) => (
                <LeadCard key={l.id} who={whoIs(l)} l={l} first={!taken && i === 0} busy={busy === l.id} onAnswer={(take, why) => void answer(l, take, why)} />
              ))}
              {asks.map((t, i) => (
                <AskCard key={t.id} t={t} first={!taken && !leads.length && i === 0} busy={busy === t.id} onAnswer={(join) => void run(t.id, { type: "peer.teamAnswer", id: t.id, join })} onOpen={() => openTeam(t.id)} />
              ))}
            </div>
          )}
          <Referred peers={peers} busy={busy} run={run} onRefer={() => setRefer(true)} />
          <Together peers={peers} openTeam={openTeam} />
          <div className="cmx-foot">
            <HowCredits />
          </div>
        </>
      )}
      {refer && <PassSheet from="record" infos={c.infos} onClose={() => setRefer(false)} />}
    </>
  );
}

/* ---------------- waiting for the member ---------------- */

function LeadCard({ l, who, taken, first, busy, onAnswer }: { l: LeadRec; /** Them on the Connected list (a referral ties the two): their title and picture. */ who?: ConnectedPerson; taken?: boolean; first: boolean; busy: boolean; onAnswer: (take: boolean, why?: string) => void }) {
  const c = useApp();
  const i = c.byId.get(l.company) ?? null;
  const co = coOf(l);
  const role = i ? openRole(i, c.me.function ?? null) : null;
  // "Fractional RevOps role" reads as a title here; a posting's own title is said as it is.
  const title = role?.title.replace(/ role$/i, " leader") ?? null;
  const line = l.note ? `"${l.note}"` : l.opened ? `${co} opened free for you.` : null;
  return (
    <section className="cmx-card warm cmx-ref" data-lead={l.id}>
      <div className="cmx-ref-t">
        <span className="cmx-tab gold">Referral for you</span>
        <h2 className="cmx-h2">{title ? `${co} is hiring ${an(title)} ${title}.` : `${co} is yours if you want it.`}</h2>
        {line && <p className="cmx-note">{line}</p>}
        <div className="cmx-acts">
          {taken ? (
            <>
              <button type="button" className={`m-btn ${first ? "m-btn-primary" : "m-btn-secondary"}`} onClick={() => c.openPage("pipeline")}>
                Open pipeline
              </button>
              <ConnectButton member={{ id: l.who.id, first: l.who.first }} conversationId={l.conversationId} label={`Thank ${l.who.first}`} className="m-btn m-btn-ghost" />
            </>
          ) : (
            <>
              <button type="button" className={`m-btn ${first ? "m-btn-primary" : "m-btn-secondary"}`} disabled={busy} onClick={() => onAnswer(true)}>
                Take it
              </button>
              <NotForMe className="m-btn m-btn-ghost" disabled={busy} onPick={(why) => onAnswer(false, why)} />
            </>
          )}
        </div>
      </div>
      <Chain who={{ ...l.who, pic: who?.pic }} title={who ? shortTitle(who.title) : undefined} company={l.name ?? "Locked company"} i={i} id={l.company} />
    </section>
  );
}

function AskCard({ t, first, busy, onAnswer, onOpen }: { t: TeamRec; first: boolean; busy: boolean; onAnswer: (join: boolean) => void; onOpen: () => void }) {
  const c = useApp();
  const co = coOf(t);
  return (
    <section className="cmx-card warm cmx-ref" data-ask={t.id}>
      <div className="cmx-ref-t">
        <span className="cmx-tab moss">Team-up ask</span>
        <h2 className="cmx-h2">
          {t.with.first} asks to team up on {low(co)}.
        </h2>
        {t.me.fn && t.with.fn && t.me.fn !== t.with.fn && (
          <p className="cmx-note">
            {t.with.fn} and {t.me.fn}, one pitch.
          </p>
        )}
        <div className="cmx-acts">
          <button type="button" className={`m-btn ${first ? "m-btn-primary" : "m-btn-secondary"}`} disabled={busy} onClick={() => onAnswer(true)}>
            Team up
          </button>
          <button type="button" className="m-btn m-btn-ghost" disabled={busy} onClick={() => onAnswer(false)}>
            Not now
          </button>
          <button type="button" className="m-btn m-btn-ghost" onClick={onOpen}>
            See team space
          </button>
        </div>
      </div>
      <Chain who={t.with} title={shortTitle(t.with.title)} company={t.name ?? "Locked company"} i={c.byId.get(t.company) ?? null} id={t.company} />
    </section>
  );
}

/* ---------------- what the member referred ---------------- */

function Referred({ peers, busy, run, onRefer }: { peers: PeersView; busy: string | null; run: (id: string, a: Parameters<typeof peersAct>[0]) => Promise<boolean>; onRefer: () => void }) {
  const c = useApp();
  const [all, setAll] = useState(false);
  const sentBy = new Map(peers.sent.map((l) => [l.id, l]));
  // The ones that paid first (the headline says the last of them), then newest first as the server lists them.
  const paidOf = (id: string) => ((sentBy.get(id)?.credited ?? 0) > 0 ? 1 : 0);
  const list = [...(peers.referred ?? [])].sort((a, b) => paidOf(b.id) - paidOf(a.id));
  return (
    <section className="cmx-sec" data-referred aria-labelledby="cmx-referred-h">
      <span className="cmx-tab moss">You referred</span>
      <h2 className="cmx-h2" id="cmx-referred-h">
        {referredHead(peers.sent, list.length)}
      </h2>
      {/* The daily limit at the moment it applies, never as a standing rule. */}
      {peers.passesLeft <= 3 && <p className="cmx-mut">{peers.passesLeft === 0 ? "You can refer again tomorrow." : `${peers.passesLeft} of ${PASS_DAILY} referrals left today.`}</p>}
      {list.length > 0 && (
        <ul className="cmx-list">
          {(all ? list : list.slice(0, FEW)).map((l) => {
            const paid = sentBy.get(l.id)?.credited ?? 0;
            const who = sentBy.get(l.id)?.who;
            const pill = paid ? `+${plural(paid, "credit")}` : l.status === "sent" ? "Waiting" : null;
            return (
              <li key={l.id} data-refd={l.status}>
                <CoMark i={l.company ? c.byId.get(l.company) ?? null : null} name={l.name ?? l.label} s={44} />
                <div className="cmx-who">
                  <b>
                    {formerLine(`${l.label} to ${l.first}`)}
                  </b>
                  <span>{referredLine(l, daysAgo)}</span>
                </div>
                {pill ? <span className={`cmx-pill${paid ? "" : " off"}`}>{pill}</span> : <span className="cmx-nopill" />}
                <div className="cmx-go">
                  {l.kind === "member" && who ? (
                    <ConnectButton member={{ id: who.id, first: who.first }} conversationId={l.conversationId ?? sentBy.get(l.id)?.conversationId} label={<span>Message<span className="cmx-wide"> {who.first}</span></span>} className="m-btn m-btn-secondary" />
                  ) : l.kind === "link" && l.status === "sent" ? (
                    <button type="button" className="m-btn m-btn-secondary" disabled={busy === l.id} onClick={() => void run(l.id, { type: "peer.linkOff", id: l.id })}>
                      Turn off
                    </button>
                  ) : l.kind === "link" && l.status === "expired" ? (
                    <button type="button" className="m-btn m-btn-secondary" disabled={busy === l.id} onClick={() => void run(l.id, { type: "peer.linkAgain", id: l.id })}>
                      Send new link
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="cmx-acts">
        {list.length > FEW && (
          <button type="button" className="m-btn m-btn-secondary" aria-expanded={all} onClick={() => setAll((x) => !x)}>
            {all ? "Show fewer" : `See all ${withCommas(list.length)}`}
          </button>
        )}
        <button type="button" className="m-btn m-btn-secondary cmx-phone" onClick={onRefer}>
          <WIc n="plus" /> Refer a company
        </button>
      </div>
    </section>
  );
}

/* ---------------- work together ---------------- */

type Way = "partners" | "circle" | "teams";
function Together({ peers, openTeam }: { peers: PeersView; openTeam: (id: string) => void }) {
  const c = useApp();
  const [on, setOn] = useState<Way | null>(null);
  const partners = useMemo(() => partnerGroups(c.infos, c.me), [c.infos, c.me]);
  const n = partners.groups.reduce((s, g) => s + g.seats.length, 0);
  const row = (k: Way, icon: "people" | "users" | "flag", title: string, sub: string, label: string, body: ReactNode, go?: () => void) => (
    <li key={k} data-way={k} className={on === k ? "on" : undefined}>
      <span className="cmx-ic" aria-hidden>
        <WIc n={icon} />
      </span>
      <div className="cmx-who">
        <b>{title}</b>
        <span>{sub}</span>
      </div>
      <span className="cmx-nopill" />
      <div className="cmx-go">
        <button type="button" className="m-btn m-btn-secondary" {...(go ? {} : { "aria-expanded": on === k })} onClick={go ?? (() => setOn(on === k ? null : k))}>
          {on === k ? "Close" : label}
        </button>
      </div>
      {on === k && <div className="cmx-in w3-host">{body}</div>}
    </li>
  );
  const live = peers.teams.length;
  return (
    <section className="cmx-sec" aria-labelledby="cmx-together-h">
      <span className="cmx-tab">Work together</span>
      <h2 className="cmx-h2" id="cmx-together-h">
        Find people to refer to and pitch with.
      </h2>
      <ul className="cmx-list">
        {!c.me.icp
          ? row("partners", "people", "Say who your clients are", "Referral partners", "Set ideal client", null, c.openProfile)
          : row("partners", "people", c.waiting ? "Finding seats at your kind of company" : n ? `${plural(n, "seat")} at companies that fit your ideal client` : "No seats at your kind of company yet", "Referral partners", "See partners", <Partners groups={partners.groups} fits={partners.fits} />)}
        {row("circle", "users", peers.circle ? peers.circle.name : "No circle yet", peers.circle?.unread ? `${plural(peers.circle.unread, "new post")}` : "6 to 8 fractionals, once a month", peers.circle ? "See your circle" : peers.offer?.id ? "Join a circle" : "Start a circle", <CircleSection circle={peers.circle ?? null} offer={peers.offer ?? null} heading={false} />)}
        {row("teams", "flag", live ? `You have ${plural(live, "team")}` : "No teams yet", "Pitch one company together", live ? "See teams" : "Find a partner", <Teams teams={peers.teams} onOpen={openTeam} />, live ? undefined : () => c.openPage("peers"))}
      </ul>
    </section>
  );
}

/** "Sep 2026", from the month on file ("2026-09"). Anything else shows as it is. */
const monthOf = (v: string | null | undefined) => (v && /^\d{4}(-\d{2})?$/.test(v) ? fmtMonth(v) : v);

/** Who held seats in other functions at companies that fit the member's ideal client. Names they haven't opened stay locked. */
function Partners({ groups, fits }: { groups: ReturnType<typeof partnerGroups>["groups"]; fits: number }) {
  const c = useApp();
  if (!groups.length) return <p className="cmx-mut">{fits ? `${plural(fits, "company fits", "companies fit")} your ideal client. Their seats aren't on file yet.` : "No company on file fits your ideal client yet."}</p>;
  return (
    <>
      {groups.map((g) => (
        <section key={g.fn} className="cm3-pgroup" aria-label={g.fn}>
          <h3 className="cmx-h3">
            {g.fn} ({withCommas(g.seats.length + g.unnamed)})
          </h3>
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
                        {[cellShown(i.c.cells.industry), monthOf(cellShown(e.cells.start))].filter(Boolean).join(" · ")}
                      </small>
                    </div>
                  </CoLink>
                  <div className="role">{seatLead(e)}</div>
                  <p className="m-small">{who ? `${who}${holderIsMember(e) ? " · on Merlin" : ""}` : "Name locked: open it on the company"}</p>
                  <div className="cm-pacts">
                    {who && e.invite ? <InviteConnect e={e} name={who} company={i.c.name} card /> : null}
                    <button type="button" className="m-btn m-btn-secondary" onClick={() => c.openCompany(i.c.id, e.id)}>
                      Open company
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {g.unnamed > 0 && <p className="cmx-mut">{withCommas(g.unnamed)} more with nobody named yet.</p>}
        </section>
      ))}
    </>
  );
}
