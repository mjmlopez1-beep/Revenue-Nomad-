"use client";

/**
 * Community, Referrals (owner, Dec 23, 2026): the referral waiting for the member, what they referred, and the ways to
 * work together (referral partners, their circle, their teams), each opened in place.
 */
import { useMemo, useState, type ReactNode } from "react";
import { PASS_DAILY, REFER_STATUS_WORDS, type LeadRec, type PeersView, type ReferredRec, type TeamRec } from "@/lib/peersCore";
import { withCommas } from "@/lib/withCommas";
import { timeAgo, useToast } from "../../../../ui/shared";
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
import { Chain, CpWait, HowCredits } from "./pieces";

const FEW = 3;
const an = (w: string) => (/^[aeiou]/i.test(w) || /^(SVP|HR|MD)\b/.test(w) ? "an" : "a");
/** A company the member can name, else described by what they may see ("A Fintech company"). */
const coOf = (l: { name: string | null; kind: string | null }) => l.name ?? (l.kind ? `${an(l.kind) === "an" ? "An" : "A"} ${l.kind}` : "A company");
const low = (t: string) => (/^An? /.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

/** The page's one headline: what is waiting, else what was just taken, else that nothing is. */
export function referralsHead(x: { leads: { who: { first: string } }[]; asks: { with: { first: string } }[]; taken: { name: string | null; kind: string | null } | null }): string {
  if (x.taken) return `${coOf(x.taken)} is in your pipeline.`;
  if (x.leads.length > 1) return `${x.leads.length} companies were referred to you.`;
  if (x.leads.length) return `${x.leads[0].who.first} referred a company to you.`;
  if (x.asks.length > 1) return `${x.asks.length} fractionals want to pitch with you.`;
  if (x.asks.length) return `${x.asks[0].with.first} wants to pitch with you.`;
  return "No referrals are waiting for you.";
}
/** Under You referred: the last one that paid, else how many went out. */
export function referredHead(sent: Pick<LeadRec, "credited" | "who" | "at" | "answeredAt">[], n: number): string {
  const paid = sent.filter((l) => (l.credited ?? 0) > 0).sort((a, b) => (b.answeredAt ?? b.at).localeCompare(a.answeredAt ?? a.at))[0];
  if (paid) return `${paid.who.first} took your referral. You earned ${plural(paid.credited!, "credit")}.`;
  return n ? `You referred ${plural(n, "company", "companies")}.` : "Refer a company that isn't your fit.";
}
/** Where a referral the member sent stands, in one line. */
export const referredLine = (l: Pick<ReferredRec, "status" | "first" | "at">, ago: (iso: string) => string = timeAgo): string =>
  l.status === "pipeline" ? `In ${l.first}'s pipeline` : l.status === "sent" ? `Sent ${ago(l.at)}` : l.status === "expired" ? "The link expired" : l.status === "off" ? "The link is turned off" : REFER_STATUS_WORDS[l.status];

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
  const isOff = !peers && !!failed;
  return (
    <>
      <ViewsAct>
        <button type="button" className="m-btn m-btn-secondary" onClick={() => setRefer(true)} data-refer>
          <WIc n="plus" /> Refer a company
        </button>
      </ViewsAct>
      <h1 className="cp-h1" tabIndex={-1}>
        {peers ? referralsHead({ leads, asks, taken }) : isOff ? "Referrals" : <span className="cp-bone cp-bone-h1"><span className="w-sr">Referrals</span></span>}
      </h1>
      {isOff ? (
        <Failed what="Your referrals" error="Merlin couldn't be reached. Check your connection and try again." retry={() => window.location.reload()} />
      ) : !peers ? (
        <CpWait line="Loading your referrals" cards="referral" rows={2} />
      ) : (
        <>
          {(taken || leads.length > 0 || asks.length > 0) && (
            <div className="cp-waiting" data-waiting>
              {taken && <LeadCard key={taken.id} l={peers.inbox.find((x) => x.id === taken.id) ?? taken} taken first busy={false} onAnswer={() => undefined} />}
              {leads.map((l, i) => (
                <LeadCard key={l.id} l={l} first={!taken && i === 0} busy={busy === l.id} onAnswer={(take, why) => void answer(l, take, why)} />
              ))}
              {asks.map((t, i) => (
                <AskCard key={t.id} t={t} first={!taken && !leads.length && i === 0} busy={busy === t.id} onAnswer={(join) => void run(t.id, { type: "peer.teamAnswer", id: t.id, join })} onOpen={() => openTeam(t.id)} />
              ))}
            </div>
          )}
          <Referred peers={peers} busy={busy} run={run} onRefer={() => setRefer(true)} />
          <Together peers={peers} openTeam={openTeam} />
          <div className="cp-foot">
            <HowCredits />
          </div>
        </>
      )}
      {refer && <PassSheet from="record" infos={c.infos} onClose={() => setRefer(false)} />}
    </>
  );
}

/* ---------------- waiting for the member ---------------- */

function LeadCard({ l, taken, first, busy, onAnswer }: { l: LeadRec; taken?: boolean; first: boolean; busy: boolean; onAnswer: (take: boolean, why?: string) => void }) {
  const c = useApp();
  const i = c.byId.get(l.company) ?? null;
  const co = coOf(l);
  const role = i ? openRole(i, c.me.function ?? null) : null;
  // "Fractional RevOps role" reads as a title here; a posting's own title is said as it is.
  const title = role?.title.replace(/ role$/i, " leader") ?? null;
  const line = l.note ? `"${l.note}"` : l.opened ? `${co} opened free for you.` : null;
  return (
    <section className="cp-card warm cp-ref" data-lead={l.id}>
      <div className="cp-ref-t">
        <span className="cp-tab gold">Referral for you</span>
        <h2 className="cp-h2">{title ? `${co} is hiring ${an(title)} ${title}.` : `${co} is yours if you want it.`}</h2>
        {line && <p className="cp-note">{line}</p>}
        <div className="cp-acts">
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
      <Chain who={l.who} title={undefined} company={l.name ?? "Locked company"} i={i} id={l.company} />
    </section>
  );
}

function AskCard({ t, first, busy, onAnswer, onOpen }: { t: TeamRec; first: boolean; busy: boolean; onAnswer: (join: boolean) => void; onOpen: () => void }) {
  const c = useApp();
  const co = coOf(t);
  return (
    <section className="cp-card warm cp-ref" data-ask={t.id}>
      <div className="cp-ref-t">
        <span className="cp-tab moss">Team-up ask</span>
        <h2 className="cp-h2">
          {t.with.first} asks to team up on {low(co)}.
        </h2>
        {t.me.fn && t.with.fn && t.me.fn !== t.with.fn && (
          <p className="cp-note">
            {t.with.fn} and {t.me.fn}, one pitch.
          </p>
        )}
        <div className="cp-acts">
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
  const list = peers.referred ?? [];
  const sentBy = new Map(peers.sent.map((l) => [l.id, l]));
  return (
    <section className="cp-sec" data-referred aria-labelledby="cp-referred-h">
      <span className="cp-tab moss">You referred</span>
      <h2 className="cp-h2" id="cp-referred-h">
        {referredHead(peers.sent, list.length)}
      </h2>
      {/* The daily limit at the moment it applies, never as a standing rule. */}
      {peers.passesLeft <= 3 && <p className="cp-mut">{peers.passesLeft === 0 ? "No referrals left today. More tomorrow." : `${peers.passesLeft} of ${PASS_DAILY} referrals left today.`}</p>}
      {list.length > 0 && (
        <ul className="cp-list">
          {(all ? list : list.slice(0, FEW)).map((l) => {
            const paid = sentBy.get(l.id)?.credited ?? 0;
            const who = sentBy.get(l.id)?.who;
            const pill = paid ? `+${plural(paid, "credit")}` : l.status === "sent" ? "Waiting" : null;
            return (
              <li key={l.id} data-refd={l.status}>
                <CoMark i={l.company ? c.byId.get(l.company) ?? null : null} name={l.name ?? l.label} s={44} />
                <div className="cp-who">
                  <b>
                    {l.label} to {l.first}
                  </b>
                  <span>{referredLine(l)}</span>
                </div>
                {pill ? <span className={`cp-pill${paid ? "" : " off"}`}>{pill}</span> : <span className="cp-nopill" />}
                <div className="cp-go">
                  {l.kind === "member" && who ? (
                    <ConnectButton member={{ id: who.id, first: who.first }} conversationId={l.conversationId ?? sentBy.get(l.id)?.conversationId} label={<>Message<span className="cp-wide"> {who.first}</span></>} className="m-btn m-btn-secondary" />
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
      <div className="cp-acts">
        {list.length > FEW && (
          <button type="button" className="m-btn m-btn-secondary" aria-expanded={all} onClick={() => setAll((x) => !x)}>
            {all ? "Show fewer" : `See all ${withCommas(list.length)}`}
          </button>
        )}
        <button type="button" className="m-btn m-btn-secondary cp-phone" onClick={onRefer}>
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
      <span className="cp-ic" aria-hidden>
        <WIc n={icon} />
      </span>
      <div className="cp-who">
        <b>{title}</b>
        <span>{sub}</span>
      </div>
      <span className="cp-nopill" />
      <div className="cp-go">
        <button type="button" className="m-btn m-btn-secondary" {...(go ? {} : { "aria-expanded": on === k })} onClick={go ?? (() => setOn(on === k ? null : k))}>
          {on === k ? "Close" : label}
        </button>
      </div>
      {on === k && <div className="cp-in w3-host">{body}</div>}
    </li>
  );
  const live = peers.teams.length;
  return (
    <section className="cp-sec" aria-labelledby="cp-together-h">
      <span className="cp-tab">Work together</span>
      <h2 className="cp-h2" id="cp-together-h">
        Find people to refer to and pitch with.
      </h2>
      <ul className="cp-list">
        {!c.me.icp
          ? row("partners", "people", "Say who your clients are", "Referral partners", "Set ideal client", null, c.openProfile)
          : row("partners", "people", c.waiting ? "Finding seats at your kind of company" : n ? `${plural(n, "seat")} at companies that fit your ideal client` : "No seats at your kind of company yet", "Referral partners", "See partners", <Partners groups={partners.groups} fits={partners.fits} />)}
        {row("circle", "users", peers.circle ? peers.circle.name : "No circle yet", peers.circle?.unread ? `${plural(peers.circle.unread, "new post")}` : "6 to 8 fractionals, once a month", peers.circle ? "See your circle" : peers.offer?.id ? "Join a circle" : "Start a circle", <CircleSection circle={peers.circle ?? null} offer={peers.offer ?? null} heading={false} />)}
        {row("teams", "flag", live ? `You have ${plural(live, "team")}` : "No teams yet", "Pitch one company together", live ? "See teams" : "Find a partner", <Teams teams={peers.teams} onOpen={openTeam} />, live ? undefined : () => c.openPage("peers"))}
      </ul>
    </section>
  );
}

/** Who held seats in other functions at companies that fit the member's ideal client. Names they haven't opened stay locked. */
function Partners({ groups, fits }: { groups: ReturnType<typeof partnerGroups>["groups"]; fits: number }) {
  const c = useApp();
  if (!groups.length) return <p className="cp-mut">{fits ? `${plural(fits, "company fits", "companies fit")} your ideal client. Their seats aren't on file yet.` : "No company on file fits your ideal client yet."}</p>;
  return (
    <>
      {groups.map((g) => (
        <section key={g.fn} className="cm3-pgroup" aria-label={g.fn}>
          <h3 className="cp-h3">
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
                        {[cellShown(i.c.cells.industry), cellShown(e.cells.start)].filter(Boolean).join(" · ")}
                      </small>
                    </div>
                  </CoLink>
                  <div className="role">{seatLead(e)}</div>
                  <p className="m-small">{who ? `${who}${holderIsMember(e) ? " · on Merlin" : ""}` : "Name locked: open it on the company"}</p>
                  <div className="w-row" style={{ marginTop: "auto", flexWrap: "wrap" }}>
                    {who && e.invite ? <InviteConnect e={e} name={who} company={i.c.name} /> : null}
                    <button type="button" className="m-btn m-btn-secondary" onClick={() => c.openCompany(i.c.id, e.id)}>
                      Open company
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {g.unnamed > 0 && <p className="cp-mut">{withCommas(g.unnamed)} more with nobody named yet.</p>}
        </section>
      ))}
    </>
  );
}
