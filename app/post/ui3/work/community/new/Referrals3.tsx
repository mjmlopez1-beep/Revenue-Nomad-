"use client";

/** Community, Referrals in the look of Dec 28, 2026 (RN_COMM3): what waits for the member, what they referred, and the ways to work together. The actions are ReferralsView.tsx's own. */
import { useMemo, useState, type ReactNode } from "react";
import { usePlace } from "../../../../../ui/place";
import type { FractionalRec } from "@/lib/tableTypes";
import { formerLine } from "@/lib/formerName";
import { PASS_DAILY, type LeadRec, type PeersView, type TeamRec } from "@/lib/peersCore";
import { useToast } from "../../../../../ui/shared";
import { ConnectButton } from "../../../../Messages";
import { NotForMe } from "../../../../NotForMe";
import { PassSheet } from "../../../../PeerSheets";
import { CircleSection } from "../../../../Peers";
import { Teams } from "../../../../fractionals/FractionalsPage";
import { plural } from "../../../../hooks";
import { partnerGroups } from "../../../../partnersModel";
import { shown } from "../../../../model";
import { peersAct } from "../../../../peersStore";
import { useApp } from "../../../../shell/pages";
import { openRole } from "../../../model";
import { CoMark, Failed, Av } from "../../parts";
import { WIc } from "../../icons";
import { an, coOf, daysAgo, low, referralsHead, referredLine } from "../heads";
import { HowCredits } from "../pieces";
import { onePerson, partnerRows } from "./Partners3";
import { Ground, Company, Head, Person, RowsWait, num } from "./pieces3";

const FEW = 5;
/** The page's one sentence: who referred what, else what is there to do. */
export function referralsLine(x: { leads: LeadRec[]; asks: TeamRec[]; taken: LeadRec | null; none: boolean }): string {
  if (!x.taken && x.leads.length === 1) return `${x.leads[0].who.first} referred ${low(coOf(x.leads[0]))} to you.`;
  if (x.none && !x.taken && !x.leads.length && !x.asks.length) return "Send a fractional the company that isn't your fit.";
  return referralsHead({ leads: x.leads, asks: x.asks, taken: x.taken });
}

export function Referrals3({ peers, records, failed, openTeam, openPartners }: { peers: PeersView | null; /** Everyone in Fractionals, once they are in: a partner is counted once. */ records: FractionalRec[]; failed: string | null; openTeam: (id: string) => void; openPartners: () => void }) {
  const c = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [taken, setTaken] = useState<LeadRec | null>(null);
  const [refer, setRefer] = useState(false);
  const [all, setAll] = usePlace<boolean>("ref.all", false);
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
  if (!peers)
    return (
      <Ground>
        <Head title="Referrals" line={failed ? "Your referrals didn't load." : undefined} />
        {failed ? <Failed what="Your referrals" retry={() => window.location.reload()} /> : <div className="bi-card cx3-tab"><RowsWait line="Loading your referrals" rows={5} /></div>}
      </Ground>
    );
  const sentBy = new Map(peers.sent.map((l) => [l.id, l]));
  const picOf = (id?: string) => peers.connected?.find((p) => p.id === id)?.pic;
  const paid = (id: string) => ((sentBy.get(id)?.credited ?? 0) > 0 ? 1 : 0);
  const list = [...(peers.referred ?? [])].sort((a, b) => paid(b.id) - paid(a.id));
  const rows = all ? list : list.slice(0, FEW);
  const first = !!taken || leads.length > 0;
  return (
    <>
      <Ground>
        <Head title="Referrals" line={referralsLine({ leads, asks, taken, none: !list.length })}>
          {list.length > 0 && (
            <button type="button" className="bi-btn" onClick={() => setRefer(true)} data-refer>
              <WIc n="plus" /> Refer a company
            </button>
          )}
        </Head>
        {(taken || leads.length > 0 || asks.length > 0) && (
          <div className="cx3-leads" data-waiting>
            {taken && <Lead key={taken.id} l={peers.inbox.find((x) => x.id === taken.id) ?? taken} pic={picOf(taken.who.id)} taken first busy={false} onAnswer={() => undefined} />}
            {leads.map((l, i) => (
              <Lead key={l.id} l={l} pic={picOf(l.who.id)} first={!taken && !i} busy={busy === l.id} onAnswer={(take, why) => void answer(l, take, why)} />
            ))}
            {asks.map((t, i) => (
              <Ask key={t.id} t={t} pic={picOf(t.with.id)} first={!first && !i} busy={busy === t.id} onAnswer={(join) => void run(t.id, { type: "peer.teamAnswer", id: t.id, join })} onOpen={() => openTeam(t.id)} />
            ))}
          </div>
        )}
        {list.length ? (
          <section data-referred aria-labelledby="cx3-referred">
            <h2 className="cx3-h2" id="cx3-referred">
              Companies you referred
            </h2>
            <div className="bi-card cx3-tab">
              <table className="cx3-t cx3-rf">
                <thead>
                  <tr>
                    <th scope="col">Company</th>
                    <th scope="col">Referred to</th>
                    <th scope="col" className="cx3-said">
                      What happened
                    </th>
                    <th scope="col">
                      <span className="sr-only">What you can do</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l) => {
                    const s = sentBy.get(l.id);
                    const got = s?.credited ?? 0;
                    const i = l.company ? c.byId.get(l.company) ?? null : null;
                    return (
                      <tr key={l.id} data-refd={l.status}>
                        <td className="cx3-co">
                          <Company i={i} name={l.name ?? l.label} line={i ? shown(i.c.cells.industry) : null} />
                        </td>
                        <td className="cx3-to">
                          <Person name={formerLine(s?.who.name ?? l.first)} id={s?.who.id ?? l.id} pic={picOf(s?.who.id)} s={30} />
                        </td>
                        <td className="cx3-said">{l.status === "pipeline" && s?.answeredAt ? formerLine(`${l.first} took it ${daysAgo(s.answeredAt)}`) : referredLine(l, daysAgo)}</td>
                        <td className="cx3-act">
                          {got ? <span className="cx3-tag g">+{plural(got, "credit")}</span> : l.status === "sent" ? <span className="cx3-tag">Waiting</span> : null}
                          {l.kind === "member" && s ? (
                            <ConnectButton member={{ id: s.who.id, first: s.who.first }} conversationId={l.conversationId ?? s.conversationId} label={<span>Message<span className="sr-only"> {s.who.first}</span></span>} className="bi-btn low cx3-do" />
                          ) : l.kind === "link" && l.status === "sent" ? (
                            <button type="button" className="bi-btn low cx3-do" disabled={busy === l.id} onClick={() => void run(l.id, { type: "peer.linkOff", id: l.id })}>
                              Turn off
                            </button>
                          ) : l.kind === "link" && l.status === "expired" ? (
                            <button type="button" className="bi-btn low cx3-do" disabled={busy === l.id} onClick={() => void run(l.id, { type: "peer.linkAgain", id: l.id })}>
                              Send new link
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {list.length > FEW && (
                <button type="button" className="bi-more" aria-expanded={all} onClick={() => setAll(!all)}>
                  {all ? "Show fewer" : `See ${num(list.length - FEW)} more`}
                </button>
              )}
            </div>
          </section>
        ) : (
          <section className="bi-card cx3-first" data-referred>
            <div aria-hidden="true">
              <Av name={c.me.name} s={56} pic={c.me.picture} />
              <i />
              <span className="cx3-co-ph">
                <WIc n="building" />
              </span>
              <i />
              <Av name="A fractional" s={56} />
            </div>
            <h2>You have not referred a company yet.</h2>
            <button type="button" className={`bi-btn${first || asks.length ? "" : " lime"}`} onClick={() => setRefer(true)} data-refer>
              <WIc n="plus" /> Refer a company
            </button>
          </section>
        )}
        {peers.passesLeft <= 3 && <p className="cx3-say">{peers.passesLeft === 0 ? "You can refer again tomorrow." : `${peers.passesLeft} of ${PASS_DAILY} referrals left today.`}</p>}
        <Together peers={peers} records={records} openTeam={openTeam} openPartners={openPartners} />
        <div className="cx3-foot cmx">
          <HowCredits />
        </div>
      </Ground>
      {refer && <PassSheet from="record" infos={c.infos} onClose={() => setRefer(false)} />}
    </>
  );
}

type Pic = Parameters<typeof Person>[0]["pic"];
/** Who and the company at the left, what is asked in one line, the answers at the right. */
const Wait = ({ who, pic, co, tag, title, line, children, ...p }: { who: { id: string; name: string }; pic?: Pic; co: ReactNode; tag: string; title: string; line?: string | null; children: ReactNode }) => (
  <section className="bi-card cx3-lead" {...p}>
    <span className="cx3-duo" aria-hidden="true">
      <Av name={who.name} s={50} id={who.id} pic={pic} />
      <i>{co}</i>
    </span>
    <div>
      <span className="cx3-tag g">{tag}</span>
      <h2>{title}</h2>
      {line && <small>{line}</small>}
    </div>
    <div className="bi-act">{children}</div>
  </section>
);

function Lead({ l, pic, taken, first, busy, onAnswer }: { l: LeadRec; pic?: Pic; taken?: boolean; first: boolean; busy: boolean; onAnswer: (take: boolean, why?: string) => void }) {
  const c = useApp();
  const i = c.byId.get(l.company) ?? null;
  const co = coOf(l);
  const role = i ? openRole(i, c.me.function ?? null)?.title.replace(/ role$/i, " leader") ?? null : null;
  const lime = `bi-btn${first ? " lime" : ""}`;
  return (
    <Wait data-lead={l.id} who={l.who} pic={pic} co={<CoMark i={i} name={l.name ?? "Locked company"} s={48} />} tag={taken ? "In your pipeline" : "Referral for you"} title={role ? `${co} is hiring ${an(role)} ${role.replace(/^Fractional/, "fractional")}.` : `${co} is yours if you want it.`} line={l.note ? `${l.who.first} says "${l.note}"` : l.opened ? `${co} opened free for you.` : null}>
      {taken ? (
        <>
          <ConnectButton member={{ id: l.who.id, first: l.who.first }} conversationId={l.conversationId} label={`Thank ${l.who.first}`} className="bi-btn" />
          <button type="button" className={lime} onClick={() => c.openPage("pipeline")}>
            Open pipeline
          </button>
        </>
      ) : (
        <>
          <NotForMe className="bi-btn" disabled={busy} onPick={(why) => onAnswer(false, why)} />
          <button type="button" className={lime} disabled={busy} onClick={() => onAnswer(true)}>
            Take it
          </button>
        </>
      )}
    </Wait>
  );
}

function Ask({ t, pic, first, busy, onAnswer, onOpen }: { t: TeamRec; pic?: Pic; first: boolean; busy: boolean; onAnswer: (join: boolean) => void; onOpen: () => void }) {
  const c = useApp();
  return (
    <Wait data-ask={t.id} who={t.with} pic={pic} co={<CoMark i={c.byId.get(t.company) ?? null} name={t.name ?? "Locked company"} s={48} />} tag="Team-up ask" title={`${t.with.first} asks to team up on ${low(coOf(t))}.`} line={t.me.fn && t.with.fn && t.me.fn !== t.with.fn ? `${t.with.fn} and ${t.me.fn}, one pitch.` : null}>
      <button type="button" className="bi-lk" onClick={onOpen}>
        See team space
      </button>
      <button type="button" className="bi-btn" disabled={busy} onClick={() => onAnswer(false)}>
        Not now
      </button>
      <button type="button" className={`bi-btn${first ? " lime" : ""}`} disabled={busy} onClick={() => onAnswer(true)}>
        Team up
      </button>
    </Wait>
  );
}

function Together({ peers, records, openTeam, openPartners }: { peers: PeersView; records: FractionalRec[]; openTeam: (id: string) => void; openPartners: () => void }) {
  const c = useApp();
  const [on, setOn] = usePlace<string | null>("ref.way", null);
  const { groups } = useMemo(() => partnerGroups(c.infos, c.me), [c.infos, c.me]);
  const n = useMemo(() => onePerson(partnerRows(groups, records), null).length, [groups, records]);
  const live = peers.teams.filter((t) => t.status !== "ended" && t.status !== "declined");
  const one = live.length === 1 && live[0].status === "active" ? live[0] : null;
  const row = (k: string, icon: "users" | "msg" | "flag", title: string, line: string, label: string, go: (() => void) | null, body?: ReactNode) => (
    <li key={k} data-way={k}>
      <div>
        <span className="cx3-ic" aria-hidden="true">
          <WIc n={icon} />
        </span>
        <span>
          <b>{title}</b>
          <small>{line}</small>
        </span>
        <button type="button" className="bi-btn" {...(go ? {} : { "aria-expanded": on === k })} onClick={go ?? (() => setOn(on === k ? null : k))}>
          {on === k ? "Close" : label}
        </button>
      </div>
      {on === k && <div className="cx3-in w3-host">{body}</div>}
    </li>
  );
  return (
    <section aria-labelledby="cx3-together">
      <h2 className="cx3-h2" id="cx3-together">
        Work together
      </h2>
      <ul className="bi-card cx3-ways">
        {!c.me.icp
          ? row("partners", "users", "Referral partners", "Say who your clients are first", "Set ideal client", c.openProfile)
          : row("partners", "users", "Referral partners", c.waiting || !records.length ? "Finding people who worked with companies like your clients" : n ? `${plural(n, "fractional")} worked at companies like your clients` : "Nobody at companies like your clients yet", "See partners", openPartners)}
        {row("circle", "msg", "Your circle", peers.circle ? (peers.circle.unread ? `${plural(peers.circle.unread, "new post")} in ${peers.circle.name}` : peers.circle.name) : "A circle is 6 to 8 fractionals who meet once a month", peers.circle ? "See circle" : peers.offer?.id ? "Join a circle" : "Start a circle", null, <CircleSection circle={peers.circle ?? null} offer={peers.offer ?? null} heading={false} />)}
        {row("teams", "flag", "Pitch together", one ? `You and ${one.with.first} are pitching ${low(coOf(one))}` : live.length ? `You have ${plural(live.length, "team")}` : "Pair up with one fractional to win one company", live.length ? "See teams" : "Find a partner", live.length ? null : () => c.openPage("peers"), <Teams teams={peers.teams} onOpen={openTeam} />)}
      </ul>
    </section>
  );
}
