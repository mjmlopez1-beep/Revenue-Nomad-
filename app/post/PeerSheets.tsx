"use client";

/**
 * Working with peers, from wherever a company is (lib/peers.ts, lib/peersCore.ts):
 *
 *  - PassSheet: "Refer it to a fractional". Pick a peer (the best fits for the function
 *    the company needs come first), say which open role when there is one, add a note. It opens free
 *    for them, lands in their Messages and on their Home, and they can take it into their pipeline.
 *  - TeamSheet: "Team up": ask a peer to pursue the company with you.
 *  - FindBox: in both sheets, "Search fractionals by name or function": members who show in Peers, and
 *    fractionals who held seats Merlin knows of and aren't on Merlin yet (Invite). At most 20 a search.
 *  - InviteStep: inviting one of those: the note, then the member sends it themselves (Copy invite,
 *    Find them on LinkedIn, Open in Gmail when the member has their address). Merlin sends nothing, and
 *    keeps the invite so the team-up or referral waits for them when they join.
 *  - PeerActions: the two buttons, and the team already there, for a record, a deal or a Crystal Ball card.
 *  - TeamSpace: a team's shared space: where each deal stands, the shared note draft, the shared
 *    thread, the proposal, and Leave.
 *
 * Everything here is the member's own view: the server decides who can be picked and what is named.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FIND_MIN, FIND_PLACEHOLDER, MORE_WORDS, PASS_DAILY, WHY_MAX, inviteText, pickLine, referWhy, type InviteIntent, type InviteTo, type PassFrom, type PeerFind, type PeerFindResult, type PeerPick, type PeerPicks, type TeamRec } from "@/lib/peersCore";
import { gmailLink } from "@/lib/moveNote";
import { noEmailWords } from "./NoEmail";
import { copyText } from "./hooks";
import { IconUsers, IconX, initials, useToast } from "../ui/shared";
import { Chip } from "../ui/system";
import { ConnectInvite } from "./ConnectInvite";
import { LinkedInInvite } from "./InviteOne";
import { linkedinGo } from "@/lib/linkedinLink";
import { Sheet, useUi } from "./ui";
import { findPeers, loadInviteTo, loadPicks, openPeersAt, peersAct, referralsPage, usePeers } from "./peersStore";
import { openConversation } from "./Messages";
import { isOpenSeat, type CoInfo } from "./model";
import { makeBlock } from "@/lib/proposals/library";
import type { ProposalBlock } from "@/lib/proposals/types";
import "./peers.css";
import { proposalsSoonNow } from "@/lib/soon";


export function Avatar({ name, initials: ini, small }: { name: string; initials?: string; small?: boolean }) {
  return (
    <span className={`pe-av${small ? " pe-av-sm" : ""}`} aria-hidden>
      {ini ?? initials(name)}
    </span>
  );
}

/** A company to work on: from a record, a deal, a Crystal Ball card, or picked from a person's card. */
function CompanyPick({ infos, onPick }: { infos: CoInfo[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const id = useId();
  const named = useMemo(() => infos.filter((i) => !i.c.hidden && i.c.name), [infos]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const hits = t ? named.filter((i) => i.c.name.toLowerCase().includes(t)) : named.filter((i) => i.engs.some(isOpenSeat));
    return hits.slice(0, 8);
  }, [q, named]);
  return (
    <div className="pe-cpick">
      <label className="pe-label" htmlFor={id}>
        Which company?
      </label>
      <input id={id} className="input" placeholder="Search the companies you can see" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      {list.length ? (
        <ul className="pe-cpick-list">
          {list.map((i) => (
            <li key={i.c.id}>
              <button type="button" className="pe-cpick-b" onClick={() => onPick(i.c.id)}>
                <b>{i.c.name}</b>
                <span>{i.teaser || i.fns.join(", ")}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pe-muted">{q.trim() ? "No company you can see by that name. Open it first, then refer it." : "Companies you've opened that are hiring show here. Search for any other."}</p>
      )}
    </div>
  );
}

function PickList({ picks, value, onPick, label }: { picks: PeerPick[]; value: string | null; onPick: (p: PeerPick) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="pe-picks">
      {picks.map((p) => (
        <button key={p.id} type="button" role="radio" aria-checked={value === p.id} className={`pe-pick${value === p.id ? " on" : ""}`} onClick={() => onPick(p)} disabled={p.teamed}>
          <Avatar name={p.name} initials={p.initials} small />
          <span className="pe-pick-t">
            <b>{p.name}</b>
            <span>{pickLine(p)}</span>
          </span>
          {p.best && (
            <Chip tone="pine" className="pe-chip">
              Best fit
            </Chip>
          )}
          {p.pod && !p.best && <Chip className="pe-chip">In your pod</Chip>}
          {p.passed && <Chip className="pe-chip">Referred before</Chip>}
          {p.teamed && <Chip className="pe-chip">On a team here</Chip>}
        </button>
      ))}
    </div>
  );
}

/**
 * "Search fractionals by name or function": members (pick them as a peer) and fractionals not on Merlin
 * yet (Invite). While the box is empty, the sheet's own suggestions (`children`) show instead.
 */
function FindBox({ company, intent, role, value, onPick, onInvite, children }: { company: string; intent: InviteIntent; role: string | null; value: string | null; onPick: (p: PeerFind) => void; onInvite: (p: PeerFind) => void; children: React.ReactNode }) {
  const ui = useUi();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<PeerFindResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const id = useId();
  const t = q.trim();
  useEffect(() => {
    if (t.length < FIND_MIN) return void (setRes(null), setErr(null));
    let live = true;
    const timer = setTimeout(() => {
      void findPeers(company, t, intent, role).then((r) => {
        if (!live) return;
        if ("error" in r) return void (setErr(r.error), setRes(null));
        setErr(null);
        setRes(r);
      });
    }, 220);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [t, company, intent, role]);
  return (
    <div className="pe-find">
      {/* The placeholder says what to type: the field's name is for screen readers only. */}
      <input id={id} className="input pe-find-in" type="search" aria-label={FIND_PLACEHOLDER} placeholder="A name, or a function like CFO" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      {!t ? (
        children
      ) : t.length < FIND_MIN ? (
        <p className="pe-muted">Type {FIND_MIN} letters or more.</p>
      ) : err ? (
        <p className="pe-err" role="alert">
          {err}
        </p>
      ) : !res ? (
        <p className="pe-muted" role="status">
          Searching…
        </p>
      ) : !res.results.length ? (
        <p className="pe-muted" role="status">
          No fractional by that name or function.
        </p>
      ) : (
        <>
          <ul className="pe-found" aria-label="Fractionals found">
            {res.results.map((p) =>
              p.onMerlin ? (
                <li key={p.id}>
                  <button type="button" role="radio" aria-checked={value === p.id} className={`pe-pick pe-found-row${value === p.id ? " on" : ""}`} onClick={() => onPick(p)} disabled={p.teamed}>
                    <Avatar name={p.name} initials={p.initials} small />
                    <span className="pe-pick-t">
                      <b>{p.name}</b>
                      <span>{pickLine(p)}</span>
                    </span>
                    {p.best && (
                      <Chip tone="pine" className="pe-chip">
                        Best fit
                      </Chip>
                    )}
                    {p.passed && <Chip className="pe-chip">Referred before</Chip>}
                    {p.teamed && <Chip className="pe-chip">On a team here</Chip>}
                  </button>
                </li>
              ) : (
                <li key={p.id} className="pe-pick pe-found-row pe-found-out" data-not-member>
                  <Avatar name={p.name} initials={p.initials} small />
                  <span className="pe-pick-t">
                    <b>{p.name}</b>
                    <span>{p.title || p.why}</span>
                  </span>
                  {/* Connect takes the place of "Not on Merlin". The invite for this company stays beside it. */}
                  {p.connect && <ConnectInvite p={{ who: p.id, name: p.name, fn: p.fn, path: p.connect.path, at: p.connect.at, n: p.connect.n, connected: p.connect.connected }} me={ui.me.name} />}
                  <button type="button" className="btn btn-sm pe-invite-b" onClick={() => onInvite(p)}>
                    {p.invited ? `Invited for ${intent === "team" ? "a team-up" : "a referral"}` : intent === "team" ? `Team up with ${p.first}` : `Refer it to ${p.first}`}
                  </button>
                </li>
              ),
            )}
          </ul>
          {res.more && <p className="pe-muted">{MORE_WORDS}</p>}
        </>
      )}
    </div>
  );
}

/**
 * Inviting a fractional who isn't on Merlin yet. The note says why (team up on the company, or a
 * referral), the member changes it, and sends it themselves. Each way they use is kept with the invite.
 */
function InviteStep({ company, who, intent, role, onBack, onDone }: { company: string; who: PeerFind; intent: InviteIntent; role: string | null; onBack: () => void; onDone: () => void }) {
  const toast = useToast();
  const [to, setTo] = useState<InviteTo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState<boolean | null>(null);
  const [saved, setSaved] = useState(false);
  const noteId = useId();
  useEffect(() => {
    let live = true;
    void loadInviteTo(company, who.id, intent, role).then((r) => {
      if (!live) return;
      if ("error" in r) return setErr(r.error);
      setTo(r);
      setNote(r.note);
    });
    return () => {
      live = false;
    };
  }, [company, who.id, intent, role]);
  const link = to ? `${window.location.origin}${to.link}` : "";
  const text = inviteText(note, link);
  // The member sent it themselves: keep the invite (and how), so it is waiting for them when they join.
  const record = async (via: "copy" | "linkedin" | "gmail") => {
    const r = await peersAct({ type: "peer.invite", companyId: company, who: who.id, intent, note: note.trim(), via, ...(role ? { roleId: role } : {}) });
    if (!r.ok) return setErr(r.message);
    if (!saved) toast(r.message);
    setSaved(true);
  };
  const co = to?.company ?? "this company";
  const subject = intent === "team" ? `Pursue ${co} together?` : `${co}: a referral for you`;
  const gmail = to?.to ? gmailLink(to.to, subject, text) : null;
  return (
    <div className="pe-invite" data-invite-step>
      <p className="pe-invite-h">Invite {who.first} to Merlin</p>
      <p className="pe-lead">
        {who.first} isn&apos;t on Merlin yet. Send this note yourself, with your own invite link. When {who.first} joins, your {intent === "team" ? "team-up" : "referral"} on <b>{co}</b> is waiting for them.
      </p>
      {err && (
        <p className="pe-err" role="alert">
          {err}
        </p>
      )}
      {!to ? (
        !err && (
          <p className="pe-muted" role="status">
            Getting your invite ready…
          </p>
        )
      ) : (
        <>
          <label className="pe-label" htmlFor={noteId}>
            Your note to {to.first}
          </label>
          <textarea id={noteId} className="input pe-note" rows={5} value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} />
          <p className="pe-muted pe-invite-link">Your invite link goes at the end: {link.replace(/^https?:\/\//, "").slice(0, 48)}…</p>
          <div className="pe-invite-acts">
            <button
              type="button"
              className="btn btn-pine pe-invite-go"
              data-copy-invite
              onClick={() =>
                void copyText(text).then((ok) => {
                  setCopied(ok);
                  if (ok) void record("copy");
                })
              }
            >
              Copy invite
            </button>
            {/* Kept as sent on "I sent it", never when the page opens. */}
            <LinkedInInvite t={{}} name={to.name} text={text} go={linkedinGo({ link: to.profile, name: to.name, company: to.company })} onSent={() => record("linkedin")} className="btn pe-invite-go" />
            {gmail && (
              <a className="btn pe-invite-go" href={gmail} target="_blank" rel="noopener noreferrer" data-open-gmail onClick={() => void record("gmail")}>
                Open in Gmail
              </a>
            )}
          </div>
          {!gmail && <p className="pe-muted">{noEmailWords(to.first)} Copy the invite, or message them on LinkedIn.</p>}
          {copied !== null && (
            <p className="pe-muted" role="status">
              {copied ? `Copied. Paste it in a message to ${to.first}.` : "It didn't copy. Select the note and copy it yourself."}
            </p>
          )}
          <p className="pe-muted">Merlin sends nothing. Only you send it.</p>
        </>
      )}
      <div className="pe-row">
        <button type="button" className="btn btn-sm btn-ghost" onClick={onBack}>
          Back to search
        </button>
        {saved && (
          <button type="button" className="btn btn-sm" onClick={onDone}>
            Done
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Refer a lead (PMF F4, the approved 3-step form): 1. who gets it (pod mates first, then members, or someone not on
 * Merlin by name and email: Merlin emails them once), 2. why them, one line, 3. what to share (the company and the reason
 * always, the member's way in only if ticked). Nothing goes out until the tap. `company` (a public id) when it comes from
 * a record, a deal, a role or a Crystal Ball card; without it, the member picks one first (from a person's card, `to`).
 * A company locked to the member is referred too, described, never named.
 */
export function PassSheet({ company: company0, role: role0, from, to, infos, onClose }: { company?: string | null; role?: string | null; from: PassFrom; to?: { id: string; first: string } | null; infos?: CoInfo[]; onClose: () => void }) {
  const toast = useToast();
  const [company, setCompany] = useState<string | null>(company0 ?? null);
  const [role, setRole] = useState<string | null>(role0 ?? null);
  const [data, setData] = useState<PeerPicks | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [peer, setPeer] = useState<string | null>(to?.id ?? null);
  /** "Someone not on Merlin": their name and email. */
  const [out, setOut] = useState(false);
  const [outName, setOutName] = useState("");
  const [outEmail, setOutEmail] = useState("");
  const [why, setWhy] = useState("");
  const [typed, setTyped] = useState(false);
  const [way, setWay] = useState(false);
  const [busy, setBusy] = useState(false);
  const whyId = useId();
  const nameId = useId();
  const mailId = useId();
  useEffect(() => {
    if (!company) return;
    let live = true;
    void loadPicks(company, role, false).then((r) => {
      if (!live) return;
      if ("error" in r) return setErr(r.error);
      setData(r);
      if (!role0 && r.role) setRole(r.role.id);
    });
    return () => {
      live = false;
    };
  }, [company, role]); // eslint-disable-line react-hooks/exhaustive-deps
  const [found, setFound] = useState<{ id: string; first: string } | null>(null);
  const [inviting, setInviting] = useState<PeerFind | null>(null);
  const picked = data?.picks.find((p) => p.id === peer) ?? (found && found.id === peer ? found : null);
  const toName = out ? outName.trim().split(/\s+/)[0] ?? "" : picked?.first ?? to?.first ?? "";
  const label = data?.label ?? data?.name ?? "This company";
  useEffect(() => {
    if (typed || !data) return;
    setWhy(referWhy({ fn: data.needs }));
  }, [data, typed]);
  const ready = !!company && !busy && !!data?.passesLeft && !!why.trim() && (out ? outName.trim().length >= 2 && /@/.test(outEmail) : !!peer);
  const send = async () => {
    if (!company || !ready) return;
    setBusy(true);
    const r = out
      ? await peersAct({ type: "peer.refer", companyId: company, name: outName.trim(), email: outEmail.trim(), why: why.trim(), way, roleId: role, from })
      : await peersAct({ type: "peer.pass", companyId: company, memberId: peer!, note: why.trim(), way, roleId: role, from });
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    toast(r.message);
    onClose();
  };
  const list = data ? (to ? data.picks.filter((p) => p.id === to.id).concat(data.picks.filter((p) => p.id !== to.id)) : data.picks) : [];
  return (
    <Sheet
      title={<span className="pe-sheet-t">{data && !data.locked && data.name ? `Refer ${data.name}` : "Refer this lead"}</span>}
      onClose={onClose}
      dialog
      className="pe-sheet"
      footer={
        company && !inviting ? (
          <div className="pe-sheet-foot">
            <span className="pe-muted num">{data && data.passesLeft <= 3 ? (data.passesLeft ? `${data.passesLeft} of ${PASS_DAILY} left today` : "No referrals left today") : "Nothing goes out until you tap."}</span>
            <button type="button" className="btn btn-pine" onClick={() => void send()} disabled={!ready} aria-busy={busy} data-refer-send>
              {toName ? `Refer ${toName}` : "Refer it"}
            </button>
          </div>
        ) : null
      }
    >
      {!company ? (
        <CompanyPick infos={infos ?? []} onPick={setCompany} />
      ) : !data ? (
        <p className="pe-muted" role="status">
          {err ?? "Finding who fits…"}
        </p>
      ) : inviting ? (
        <InviteStep company={company} who={inviting} intent="refer" role={role} onBack={() => setInviting(null)} onDone={onClose} />
      ) : (
        <>
          <h3 className="pe-step" data-step="who">
            1. Who gets it
          </h3>
          <FindBox company={company} intent="refer" role={role} value={out ? null : peer} onPick={(p) => (setOut(false), setFound({ id: p.id, first: p.first }), setPeer(p.id))} onInvite={setInviting}>
            {list.length ? <PickList picks={list} value={out ? null : peer} onPick={(p) => (setOut(false), setPeer(p.id))} label="Refer it to" /> : null}
          </FindBox>
          <button type="button" role="radio" aria-checked={out} className={`pe-pick pe-out${out ? " on" : ""}`} onClick={() => setOut(true)} data-refer-out>
            <span className="pe-av pe-av-sm" aria-hidden>
              +
            </span>
            <span className="pe-pick-t">
              <b>Someone not on Merlin</b>
            </span>
          </button>
          {out && (
            <div className="pe-outform">
              <label className="pe-label" htmlFor={nameId}>
                Their name
              </label>
              <input id={nameId} className="input" value={outName} maxLength={80} autoComplete="off" onChange={(e) => setOutName(e.target.value)} placeholder="Pat Lee" />
              <label className="pe-label" htmlFor={mailId}>
                Their email
              </label>
              <input id={mailId} className="input" type="email" inputMode="email" value={outEmail} maxLength={120} autoComplete="off" onChange={(e) => setOutEmail(e.target.value)} placeholder="pat@company.com" />
            </div>
          )}
          <h3 className="pe-step" data-step="why">
            <label htmlFor={whyId}>2. Why them</label>
          </h3>
          <input id={whyId} className="input" value={why} maxLength={WHY_MAX} onChange={(e) => (setWhy(e.target.value), setTyped(true))} placeholder="You ran finance for two companies like this." />
          <h3 className="pe-step" data-step="share">
            3. What to share
          </h3>
          <label className="pe-share pe-share-on">
            <input type="checkbox" checked disabled />
            <span>
              <b>{data.locked ? "The company and your reason" : `${label} and your reason`}</b>
            </span>
          </label>
          {data.way && (
            <label className={`pe-share${way ? " pe-share-on" : ""}`}>
              <input type="checkbox" checked={way} onChange={(e) => setWay(e.target.checked)} data-refer-way />
              <span>
                <b>Your way in</b>
                <small>{data.way}</small>
              </span>
            </label>
          )}
          {data.roles.length > 0 && (
            <label className="pe-label pe-role" data-refer-role>
              About its open role
              <select className="input" value={role ?? ""} onChange={(e) => setRole(e.target.value || null)}>
                <option value="">Leave it out</option>
                {data.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {[r.fn ? `${r.fn} role` : "Open role", r.title].filter(Boolean).join(": ")}
                  </option>
                ))}
              </select>
            </label>
          )}
          {err && (
            <p className="pe-err" role="alert">
              {err}
            </p>
          )}
        </>
      )}
    </Sheet>
  );
}

/** "Team up": ask a peer to pursue this company with you (a CMO and a VP Sales, say). */
export function TeamSheet({ company: company0, to, infos, onClose }: { company?: string | null; to?: { id: string; first: string } | null; infos?: CoInfo[]; onClose: () => void }) {
  const toast = useToast();
  const [company, setCompany] = useState<string | null>(company0 ?? null);
  const [data, setData] = useState<PeerPicks | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [peer, setPeer] = useState<string | null>(to?.id ?? null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const noteId = useId();
  useEffect(() => {
    if (!company) return;
    let live = true;
    void loadPicks(company, null, true).then((r) => live && ("error" in r ? setErr(r.error) : setData(r)));
    return () => {
      live = false;
    };
  }, [company]);
  const [found, setFound] = useState<{ id: string; first: string } | null>(null);
  const [inviting, setInviting] = useState<PeerFind | null>(null);
  const picked = data?.picks.find((p) => p.id === peer) ?? (found && found.id === peer ? found : null);
  const send = async () => {
    if (!company || !peer || busy) return;
    setBusy(true);
    const r = await peersAct({ type: "peer.team", companyId: company, memberId: peer, note: note.trim() });
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    toast(r.message);
    onClose();
  };
  const list = data ? (to ? data.picks.filter((p) => p.id === to.id).concat(data.picks.filter((p) => p.id !== to.id)) : data.picks) : [];
  return (
    <Sheet
      title={<span className="pe-sheet-t">Team up with a peer</span>}
      onClose={onClose}
      dialog
      className="pe-sheet"
      footer={
        company && !inviting ? (
          <div className="pe-sheet-foot">
            <span className="pe-muted">You share a thread, a note draft and the proposal.</span>
            <button type="button" className="btn btn-pine" onClick={() => void send()} disabled={!peer || busy} aria-busy={busy}>
              Ask {picked?.first ?? to?.first ?? "them"} to team up
            </button>
          </div>
        ) : null
      }
    >
      {!company ? (
        <CompanyPick infos={infos ?? []} onPick={setCompany} />
      ) : !data ? (
        <p className="pe-muted" role="status">
          {err ?? "Finding peers to pitch with…"}
        </p>
      ) : inviting ? (
        <InviteStep company={company} who={inviting} intent="team" role={null} onBack={() => setInviting(null)} onDone={onClose} />
      ) : (
        <>
          <p className="pe-lead">
            Pursue <b>{data.name ?? "this company"}</b> together. Peers in functions that work beside yours come first.
          </p>
          <FindBox company={company} intent="team" role={null} value={peer} onPick={(p) => (setFound({ id: p.id, first: p.first }), setPeer(p.id))} onInvite={setInviting}>
            {list.length ? <PickList picks={list} value={peer} onPick={(p) => setPeer(p.id)} label="Team up with" /> : <p className="pe-muted">No peer fits this one yet. Search for one by name above.</p>}
          </FindBox>
          <label className="pe-label" htmlFor={noteId}>
            A note (optional)
          </label>
          <textarea id={noteId} className="input pe-note" rows={3} value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} placeholder="Want to pitch this one together? I'd take the sales side." />
          {err && (
            <p className="pe-err" role="alert">
              {err}
            </p>
          )}
        </>
      )}
    </Sheet>
  );
}

/**
 * The proposal builder's Team block: at a company the member is pursuing with a teammate, one tap
 * adds "Team and rates" listing both of them, each with their function, to fill in and price. No
 * split of the fee: that is theirs to agree.
 */
export function TeamBlockOffer({ company, has, onAdd }: { company: string | null; has: boolean; onAdd: (b: ProposalBlock) => void }) {
  const ui = useUi();
  const { view } = usePeers(!!company);
  const t = company ? view?.teams.find((x) => x.company === company && x.status === "active") : undefined;
  if (!t || has) return null;
  const add = () => {
    const b = makeBlock("team_rates");
    const line = (name: string, fn: string | null) => `- ${name}${fn ? `, fractional ${fn} lead` : ""}: what you'll own, and the hours or days each month.`;
    onAdd({ ...b, title: "Your team", body: [`One proposal, one team. ${t.with.first} and I work as one, each leading our own part.`, line(ui.me.name, t.me.fn), line(t.with.name, t.with.fn), "Price: state the team's monthly fee, and each person's share of the work."].join("\n") });
  };
  return (
    <button type="button" className="btn pp-wide pe-teamblock" onClick={add}>
      <IconUsers size={14} /> Add your team: you and {t.with.first}
    </button>
  );
}

/** One small "Refer it to a fractional" button (a Crystal Ball card, a deal's row): the referral sheet for that company. */
export function PassButton({ company, role, from, className = "btn btn-sm", open: shown, onClose }: { company: string; role?: string | null; from: PassFrom; className?: string; open?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  // Opened from a row's three-dot menu: no button of its own, only the sheet.
  if (onClose) return shown ? <PassSheet company={company} role={role ?? null} from={from} onClose={onClose} /> : null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} title="Not your fit? Refer it to a fractional.">
        Refer it
      </button>
      {open && <PassSheet company={company} role={role ?? null} from={from} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The two ways to work on a company with a peer, and the team already there. */
export function PeerActions({ company, role, from, compact }: { company: string; role?: string | null; from: PassFrom; compact?: boolean }) {
  const ui = useUi();
  const { view } = usePeers();
  const [sheet, setSheet] = useState<"pass" | "team" | null>(null);
  const team = view?.teams.find((t) => t.company === company && (t.status === "active" || t.status === "invited"));
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <div className={`pe-acts${compact ? " pe-acts-compact" : ""}`}>
      <button ref={btn} type="button" className="btn btn-sm" onClick={() => setSheet("pass")}>
        Refer it
      </button>
      {team ? (
        <button type="button" className="btn btn-sm pe-teamed" onClick={() => (openPeersAt({ team: team.id }), ui.openPage(referralsPage(ui.me)))}>
          <IconUsers size={13} /> {team.status === "active" ? `Teamed with ${team.with.first}` : `Asked ${team.with.first} to team up`}
        </button>
      ) : (
        <button type="button" className="btn btn-sm" onClick={() => setSheet("team")}>
          <IconUsers size={13} /> Team up
        </button>
      )}
      {sheet === "pass" && <PassSheet company={company} role={role ?? null} from={from} onClose={() => setSheet(null)} />}
      {sheet === "team" && <TeamSheet company={company} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** A team's shared space: both deals, the shared draft, the thread, the proposal, Leave. */
export function TeamSpace({ t, onClose, openCompany }: { t: TeamRec; onClose: () => void; openCompany: (id: string) => void }) {
  const ui = useUi();
  const toast = useToast();
  const [draft, setDraft] = useState(t.draft?.text ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => setDraft(t.draft?.text ?? ""), [t.draft?.text]);
  const run = async (what: string, action: Parameters<typeof peersAct>[0]) => {
    setBusy(what);
    const r = await peersAct(action);
    setBusy(null);
    toast(r.message, !r.ok);
    return r.ok;
  };
  const company = t.name ?? (t.kind ? `A ${t.kind}` : "A locked company");
  const invitedMe = !t.invited && t.status === "invited";
  return (
    <Sheet title={<span className="pe-sheet-t">Team space</span>} onClose={onClose} dialog className="pe-sheet pe-space">
      <div className="pe-space-head">
        <div>
          <p className="pe-eyebrow">{t.status === "active" ? "Pursuing together" : t.status === "invited" ? (t.invited ? `Waiting for ${t.with.first}` : `${t.with.first} asked you to team up`) : "This team is closed"}</p>
          <h3 className="pe-space-co">
            <button type="button" className="pe-linkish" onClick={() => openCompany(t.company)}>
              {company}
            </button>
          </h3>
          {!t.name && <p className="pe-muted">Locked for you. Unlock it to see the name.</p>}
        </div>
        <div className="pe-pair" aria-label="The team">
          <span className="pe-pair-one">
            <Avatar name={ui.me.name} small />
            <span>
              <b>You</b>
              <span>{t.me.fn ?? ""}</span>
            </span>
          </span>
          <span className="pe-pair-plus" aria-hidden>
            +
          </span>
          <span className="pe-pair-one">
            <Avatar name={t.with.name} small />
            <span>
              <b>{t.with.name}</b>
              <span>{t.with.fn ?? t.with.title}</span>
            </span>
          </span>
        </div>
      </div>
      {invitedMe ? (
        <div className="pe-space-ask">
          <p>Say yes and the company goes in your pipeline, marked Teamed with {t.with.first}. You share this thread, a note draft and the proposal. Either of you can leave.</p>
          <div className="pe-row">
            <button type="button" className="btn btn-pine" aria-busy={busy === "join"} onClick={() => void run("join", { type: "peer.teamAnswer", id: t.id, join: true })}>
              Team up
            </button>
            <button type="button" className="btn" aria-busy={busy === "no"} onClick={() => void run("no", { type: "peer.teamAnswer", id: t.id, join: false }).then((ok) => ok && onClose())}>
              Not now
            </button>
          </div>
        </div>
      ) : null}
      {t.status === "active" && (
        <>
          <section className="pe-space-sec" aria-label="Your deals">
            <h4 className="pe-h4">Your deals here</h4>
            <ul className="pe-stages">
              <li>
                <span>You</span>
                <b>{t.stages.you ?? "Not in your pipeline"}</b>
              </li>
              <li>
                <span>{t.with.first}</span>
                <b>{t.stages.them ?? "Not in their pipeline"}</b>
              </li>
            </ul>
          </section>
          <section className="pe-space-sec" aria-label="Your shared note">
            <h4 className="pe-h4">Your shared note</h4>
            <p className="pe-muted">{t.draft ? `Last edited by ${t.draft.by === "you" ? "you" : t.with.first}.` : "Write the first note to them together."} Both of you can change it.</p>
            <textarea className="input pe-draft" rows={8} value={draft} maxLength={2000} onChange={(e) => setDraft(e.target.value)} aria-label="The shared note draft" />
            <div className="pe-row">
              <button type="button" className="btn btn-pine btn-sm" disabled={!draft.trim() || draft === t.draft?.text} aria-busy={busy === "draft"} onClick={() => void run("draft", { type: "peer.teamDraft", id: t.id, text: draft })}>
                Save the draft
              </button>
              <button type="button" className="btn btn-sm" onClick={() => void navigator.clipboard?.writeText(draft).then(() => toast("Copied."))}>
                Copy
              </button>
            </div>
          </section>
          <div className="pe-row pe-space-go">
            <button type="button" className="btn btn-sm" onClick={() => (onClose(), openConversation(ui.openPage, t.conversationId))}>
              Open your shared thread
            </button>
            {proposalsSoonNow() ? null : (
              <button type="button" className="btn btn-sm" onClick={() => (onClose(), ui.openPage("proposals"))}>
                Write the proposal together
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-ghost pe-leave"
              aria-busy={busy === "leave"}
              onClick={() => window.confirm(`Leave the team? ${t.with.first} keeps their own deal there.`) && void run("leave", { type: "peer.teamLeave", id: t.id }).then((ok) => ok && onClose())}
            >
              <IconX size={12} /> Leave the team
            </button>
          </div>
        </>
      )}
      {t.status === "invited" && t.invited && (
        <div className="pe-row">
          <button type="button" className="btn btn-sm" onClick={() => (onClose(), openConversation(ui.openPage, t.conversationId))}>
            Open your thread
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => void run("leave", { type: "peer.teamLeave", id: t.id }).then((ok) => ok && onClose())}>
            Take the ask back
          </button>
        </div>
      )}
    </Sheet>
  );
}
