"use client";

/**
 * Invite the fractionals you know (Flow 1b, lib/grow.ts knownInvite; owner, Dec 16, 2026: "connect the dots"). It opens
 * by itself once after the member connects Google or brings in their LinkedIn file (GET ?grow=offer), from My Network,
 * and from Home's Your map card ("Build your network", with the strongest ticked).
 *
 * Everyone in the member's own sources Merlin reads as a fractional (lib/growMine.ts, lib/fractionalSignals.ts), strongest
 * first, each with why. Someone with an address (theirs, or one Merlin holds for a seat holder) gets a box, and the
 * member's pick when their own sources have several. Someone with none gets Invite: their name or the button opens one
 * field in the row, "Pat's email", and Merlin sends it, with a quiet Message on LinkedIn under it (../InviteOne.tsx).
 * "Name or email" narrows the list as the member types, and then every row is one person with one button, Invite: no
 * boxes, no count of ticks. Members found in their sources show as "On Merlin". Nothing is sent without their tap.
 * Never a dead end: with nobody to offer, it names the sources Merlin doesn't have yet and offers "Add by name or email".
 *
 * From the monthly email ("Pick who to invite", lib/inviteMonthly.ts): the people it showed come first and nobody is ticked.
 *
 * Day 1's step 2 (lib/day1.ts, owner 2026-12-19): "23 fractionals in your network", the best 20 ticked for them, the green
 * tag with the credit rule (5 or more earns 10 credits, once), Select all, and "Invite 20 fractionals". After the send:
 * "20 invites sent", "+10 credits" and the balance now. Minimal text (owner): no box on how any of it works.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { KnownInvite } from "@/lib/grow";
import { roomWords, sentWords, type FindSource } from "@/lib/growCore";
import { INVITE_BONUS_MIN, INVITE_BONUS_TAG, INVITE_SHOWN, creditsNowWords, inviteManyButton, membersHead, networkHead, personLine, preTicked, tickedWords } from "@/lib/day1";
import { matchesQuery } from "@/lib/growCandidates";
import { standingOf, standingWords } from "@/lib/peersCore";
import type { MemberSeen } from "@/lib/growMine";
import type { Candidate } from "@/lib/growCandidates";
import { INVITE_KNOWN_EVENT, loadGrowOffer, loadKnownInvite, offerSeen, sendInvite, sendInvites } from "../growStore";
import { EmailInvite, LinkedInInvite, MailPick, MemberConnect, WrongEmail, doneOf, firstOf, useInviteNote, type InviteDone } from "../InviteOne";
import { takeOpenedGrow, useApp } from "../shell/pages";
import { Ic } from "./icons";
import { Av, Chip } from "./parts";
import { useDialog } from "./work/parts";
import { FindMore } from "./FindMore";
import "./grow.css";

/** The monthly email's button: the people it showed, and whether it counts (an admin's test doesn't). */
type FromMail = { pick: string; monthly: boolean };

export function InviteKnownHost() {
  const c = useApp();
  const [open, setOpen] = useState<null | { how: "asked" | "offer"; ticked: string[]; mail?: FromMail }>(null);
  // While Invite is a step of the member's path, Home asks for it with its own button: this window never opens over it by itself.
  const onPath = useRef(c.start.journey.steps.some((x) => x.key === "invite" && !x.done));
  const check = useCallback(() => {
    if (onPath.current) return;
    void loadGrowOffer().then((r) => {
      if ("error" in r || !r.offer) return;
      setOpen((o) => o ?? { how: "offer", ticked: [] });
      // Once only for these contacts: seen as it opens.
      void offerSeen();
    });
  }, []);
  useEffect(() => {
    if (takeOpenedGrow("invite") === "known") {
      const pick = takeOpenedGrow("pick");
      const monthly = takeOpenedGrow("via") === "monthly";
      setOpen({ how: "asked", ticked: [], ...(pick ? { mail: { pick, monthly } } : {}) });
    }
    else check();
    const ask = (e: Event) => {
      const t = (e as CustomEvent<{ ticked?: unknown }>).detail?.ticked;
      setOpen({ how: "asked", ticked: Array.isArray(t) ? t.filter((x): x is string => typeof x === "string") : [] });
    };
    window.addEventListener(INVITE_KNOWN_EVENT, ask);
    return () => window.removeEventListener(INVITE_KNOWN_EVENT, ask);
  }, [check]);
  return open ? <InviteKnown ticked={open.ticked} mail={open.mail} onClose={() => setOpen(null)} /> : null;
}

export function InviteKnown({ onClose, preload, ticked, mail }: { onClose: () => void; preload?: KnownInvite; ticked?: string[]; mail?: FromMail }) {
  const c = useApp();
  const ref = useDialog(onClose);
  const hid = useId();
  const [data, setData] = useState<KnownInvite | null>(preload ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set(ticked ?? []));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ sent: number; waiting: number; bonus: number; credits: number; members: MemberSeen[] } | null>(null);
  const [allShown, setAllShown] = useState(false);
  const [q, setQ] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  /** The row whose field is open, the ones invited here, and the address picked for someone with several. */
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<Record<string, InviteDone>>({});
  const [mails, setMails] = useState<Record<string, string>>({});
  useEffect(() => {
    if (preload) return;
    let live = true;
    void loadKnownInvite(mail ?? {}).then((r) => {
      if (!live) return;
      if ("error" in r) return setErr(r.error);
      setData(r);
      // From the monthly email: the people it showed are first, and the member picks.
      if (mail) return;
      // Day 1: the best of their own network list ticked for them, unless a card asked for certain people.
      if (!ticked?.length) setPicked(new Set(preTicked(r.people)));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preload]);
  const all = useMemo(() => data?.people ?? [], [data]);
  const people = useMemo(() => all.filter((p) => matchesQuery(p, null, q)), [all, q]);
  const members = useMemo(() => (data?.members ?? []).filter((m) => matchesQuery({ name: m.name, title: m.title, why: [] }, null, q)), [data, q]);
  const mailable = all.filter((p) => p.reach === "email" && !sentTo[p.id]);
  /** Looking for someone: one person a row, one button each. */
  const finding = !!q.trim();
  const want = picked.size;
  const shownPeople = allShown || q ? people : people.slice(0, INVITE_SHOWN);
  const allOn = mailable.length > 0 && mailable.every((p) => picked.has(p.id));
  const selectAll = () => setPicked(allOn ? new Set() : new Set(mailable.map((p) => p.id)));
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const send = async () => {
    setBusy(true);
    setErr(null);
    if (!picked.size) return setBusy(false);
    const before = c.me.credits;
    const ids = [...picked].filter((id) => !sentTo[id]);
    const r = await sendInvites(ids, Object.fromEntries(Object.entries(mails).filter(([id]) => ids.includes(id))), mail?.monthly);
    setBusy(false);
    if (r.error) return setErr(r.error);
    setDone({ sent: r.sent ?? 0, waiting: r.waiting ?? 0, bonus: r.bonus ?? 0, credits: before + (r.bonus ?? 0), members: r.members ?? [] });
    c.refresh?.();
  };
  const rowDone = (id: string, d: InviteDone) => {
    setSentTo((x) => ({ ...x, [id]: d }));
    setOpenRow(null);
    setPicked((x) => (x.has(id) ? new Set([...x].filter((y) => y !== id)) : x));
    if (d.earned || d.bonus) c.refresh?.();
  };
  // Day 1 goes on: the warm ways in Merlin found (step 3).
  const toWarm = () => {
    onClose();
    c.start.runJourney("explore");
  };
  const missing: { k: FindSource; on: boolean; ask?: boolean }[] = data
    ? [
        { k: "linkedin" as const, on: data.have.linkedin },
        ...(data.have.google === null ? [] : [{ k: "google" as const, on: data.have.google }]),
        ...(data.have.granola === null ? [] : [{ k: "granola" as const, on: data.have.granola }]),
        ...(data.have.claude === null ? [] : [{ k: "claude" as const, on: data.have.claude, ask: !data.have.claude && data.have.claudeLinked }]),
      ].filter((x) => !x.on)
    : [];
  // On Merlin already: Connect, with no box, no email field and no LinkedIn, and never counted as an invite.
  const memberRows = members.length > 0 && (
    <>
      <h3 className="gw-sub">In your contacts, on Merlin</h3>
      <ul className="gw-people" aria-label="Fractionals in your contacts on Merlin">
        {members.map((m) => (
          <MemberRow key={m.id} m={{ id: m.id, name: m.name, first: m.first, ...(m.linked ? { connected: true as const } : {}), ...(m.asked ? { asked: true as const } : {}), ...(m.thread ? { thread: m.thread } : {}) }} title={m.title} lone={finding && members.length === 1 && !people.length} />
        ))}
      </ul>
    </>
  );
  const room = data ? roomWords(data.room, want) : null;
  const sw = done ? (done.members.length && !done.sent && !done.waiting ? { head: "On Merlin already", more: null } : sentWords(done.sent, done.waiting)) : null;
  return (
    <div className="m-scrim ui3 u3 gw-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet gw-sheet" role="dialog" aria-modal="true" aria-labelledby={hid} data-invite-known>
        <div className="gw-sheet-h">
          <h2 className="m-h3" id={hid}>
            {sw ? sw.head : data && (all.length || members.length) ? (data.total ? networkHead(data.total) : membersHead(members.length)) : "Invite the fractionals you know"}
          </h2>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>

        {sw ? (
          <div className="gw-done" data-invites-sent>
            <span className="gw-done-mark" aria-hidden>
              <Ic n="check" />
            </span>
            {done && done.bonus > 0 ? (
              <>
                <p className="gw-bonus" data-invite-bonus>
                  +{done.bonus} credits
                </p>
                <p className="gw-big" data-credits-now>
                  {creditsNowWords(done.credits)}
                </p>
              </>
            ) : null}
            {sw.more && <p className="gw-note">{sw.more}</p>}
            {done && done.members.length > 0 && (
              <ul className="gw-people" aria-label="On Merlin already">
                {done.members.map((m) => (
                  <MemberRow key={m.id} m={m} />
                ))}
              </ul>
            )}
            <button type="button" className="m-btn m-btn-primary gw-wide" onClick={toWarm} data-see-warm>
              See who you know
            </button>
          </div>
        ) : err && !data ? (
          <p className="jri-err" role="alert">
            {err}
          </p>
        ) : !data ? (
          <p className="gw-note" role="status">
            Looking through your contacts…
          </p>
        ) : !all.length && !members.length ? (
          <div className="gw-empty" data-invite-none>
            <p className="gw-big">{data.found ? "Everyone you know is invited or on Merlin." : "Merlin found no fractionals in your sources yet."}</p>
            {missing.length > 0 && (
              <>
                <p className="gw-note">Add a source and Merlin looks again.</p>
                <FindMore find={missing} onLeave={onClose} />
              </>
            )}
            <AddByEmail onSent={(m) => setSaid(m)} />
            {said && (
              <p className="gw-note" role="status">
                {said}
              </p>
            )}
          </div>
        ) : (
          <>
            {!c.me.day1?.bonus && mailable.length >= INVITE_BONUS_MIN && (
              <span className="gw-tag" data-invite-bonus-tag>
                <Chip kind="forest" sm>
                  {INVITE_BONUS_TAG}
                </Chip>
              </span>
            )}
            {!finding && mailable.length > 0 && (
              <div className="gw-selall">
                <label>
                  <input type="checkbox" checked={allOn} onChange={selectAll} data-select-all />
                  Select all
                </label>
                <span role="status" data-ticked>
                  {tickedWords(picked.size, mailable.length)}
                </span>
              </div>
            )}
            <label className="gw-q">
              <span className="m-sr">Name or email</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or email" autoComplete="off" data-invite-q />
            </label>
            {said && (
              <p className="gw-note" role="status">
                {said}
              </p>
            )}
            {finding && memberRows}
            <ul className="gw-people" aria-label="Fractionals you know">
              {shownPeople.map((p) => (
                <PersonRow
                  key={p.id}
                  p={p}
                  say={data.said?.[p.id]}
                  monthly={mail?.monthly}
                  finding={finding}
                  lone={finding && people.length === 1 && !members.length}
                  on={picked.has(p.id)}
                  toggle={() => toggle(p.id)}
                  open={openRow === p.id}
                  setOpen={(o) => setOpenRow(o ? p.id : null)}
                  mail={mails[p.id]}
                  setMail={(e) => {
                    setMails((m) => ({ ...m, [p.id]: e }));
                    if (!finding) setPicked((x) => new Set([...x, p.id]));
                  }}
                  done={sentTo[p.id]}
                  onDone={(d) => rowDone(p.id, d)}
                />
              ))}
            </ul>
            {!allShown && !q && people.length > INVITE_SHOWN && (
              <button type="button" className="m-btn m-btn-ghost gw-wide" onClick={() => setAllShown(true)} data-show-all>
                Show all {people.length}
              </button>
            )}
            {!finding && memberRows}
            {q && !people.length && !members.length && <AddByEmail typed={q} onSent={(m) => setSaid(m)} />}
            {!finding && missing.length > 0 && <FindMore find={missing} onLeave={onClose} />}
            {!finding && mailable.length > 0 && (
              <div className="gw-foot">
                {room && (
                  <p className="gw-room" role="status" data-more-tomorrow>
                    {room}
                  </p>
                )}
                {err && (
                  <p className="jri-err" role="alert">
                    {err}
                  </p>
                )}
                <div className="gw-acts">
                  {/* Nobody ticked: the button ticks them, never a grey one that says to. */}
                  {picked.size ? (
                    <button type="button" className="m-btn m-btn-primary gw-wide" disabled={busy || !data.canSend} onClick={() => void send()} data-invite-many>
                      {busy ? "Sending…" : inviteManyButton(picked.size)}
                    </button>
                  ) : (
                    <button type="button" className="m-btn m-btn-primary gw-wide" onClick={() => setPicked(new Set(mailable.map((p) => p.id)))} data-tick-all>
                      {mailable.length === 1 ? `Tick ${firstOf(mailable[0].name)}` : `Tick all ${mailable.length.toLocaleString("en-US")}`}
                    </button>
                  )}
                  <button type="button" className="m-btn m-btn-ghost gw-wide" onClick={onClose} data-skip>
                    Skip for now
                  </button>
                </div>
                {!data.canSend && <p className="gw-note">Merlin can&apos;t send email right now. Try again later.</p>}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * One fractional on the list. A box for someone an email can go to; while the member is looking for someone, Invite in its
 * place, one tap. With no address on file, Invite (or their name) opens the field for one.
 */
function PersonRow({ p, say, monthly, finding, lone, on, toggle, open, setOpen, mail, setMail, done, onDone }: { p: Candidate; /** The monthly email's own line for them. */ say?: string; monthly?: boolean; finding: boolean; /** The only one found: Invite is the green button. */ lone: boolean; on: boolean; toggle: () => void; open: boolean; setOpen: (o: boolean) => void; mail?: string; setMail: (e: string) => void; done?: InviteDone; onDone: (d: InviteDone) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /** Joined since the list was drawn: the send says so, and Connect takes the row. */
  const [member, setMember] = useState<MemberSeen | null>(null);
  const has = p.reach === "email";
  const first = firstOf(p.name);
  const who = (
    <>
      <Av name={p.name} s={40} />
      <span className="gw-person-t">
        <b>{p.name}</b>
        <span>{say ?? personLine(p.title, p.why[0])}</span>
      </span>
    </>
  );
  /** Found by name, with an address: one tap sends it. */
  const go = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    const r = await sendInvite({ kc: p.id, how: "send", ...(mail ? { email: mail } : {}), ...(monthly ? { monthly } : {}) });
    setBusy(false);
    if (r.member) return setMember(r.member);
    if (r.error) return setErr(r.error);
    onDone(doneOf(r));
  };
  if (member) return <MemberRow m={member} />;
  const several = has && !done && (p.mails ?? 0) > 1;
  return (
    <li data-grade={p.grade} data-reach={p.reach} data-open={open ? "1" : undefined}>
      <div className={`gw-row${on && !finding && !done ? " on" : ""}${open ? " open" : ""}`}>
        {done ? (
          <div className="gw-person" data-row-invited>
            {who}
            <span className="gw-got" role="status">
              <Chip kind="forest" sm>
                <Ic n="check" /> {done.words}
              </Chip>
              {done.earned > 0 && (
                <b data-row-earned>
                  +{done.earned} {done.earned === 1 ? "credit" : "credits"}
                </b>
              )}
            </span>
          </div>
        ) : has && !finding ? (
          <label className="gw-person">
            <input type="checkbox" checked={on} onChange={toggle} />
            {who}
          </label>
        ) : (
          <div className="gw-person">
            {has ? (
              who
            ) : (
              <button type="button" className="gw-who" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Invite ${p.name}`}>
                {who}
              </button>
            )}
            {!open || has ? (
              <button type="button" className={`m-btn ${lone || open ? "m-btn-primary" : "m-btn-secondary"} m-btn-sm`} disabled={busy} onClick={() => (has ? void go() : setOpen(true))} aria-label={`Invite ${p.name}`} data-row-invite>
                {busy ? "Sending…" : "Invite"}
              </button>
            ) : (
              <button type="button" className="m-iconbtn sm plain" onClick={() => setOpen(false)} aria-label={`Close ${first}'s invite`}>
                <Ic n="x" />
              </button>
            )}
          </div>
        )}
        {several && !open && (
          <button type="button" className="iv1-li gw-several" onClick={() => setOpen(true)} data-several>
            {mail ? `To ${mail}` : `${p.mails} emails for ${first}`}
          </button>
        )}
        {err && (
          <p className="iv1-err" role="alert">
            {err}
          </p>
        )}
        {open && !done && <RowMore p={p} monthly={monthly} mail={mail} setMail={(e) => (setMail(e), setOpen(false))} onDone={onDone} />}
        {done?.fix && (
          <div className="gw-more">
            <WrongEmail id={done.fix} name={p.name} />
          </div>
        )}
      </div>
    </li>
  );
}

/** A member the member knows: where the two stand, as the Fractionals directory says it, and Connect. */
function MemberRow({ m, title, lone }: { lone?: boolean; m: MemberSeen; title?: string }) {
  return (
    <li data-standing={standingOf(m)} data-known-member>
      <div className="gw-person">
        <Av name={m.name} s={40} />
        <span className="gw-person-t">
          <b>{m.name}</b>
          {title && <span>{title}</span>}
          {!m.connected && !m.asked && <small>{standingWords(m, "On Merlin already")}</small>}
        </span>
        <MemberConnect m={m} className={`m-btn ${lone ? "m-btn-primary" : "m-btn-secondary"} m-btn-sm`} />
      </div>
    </li>
  );
}

/** Under an open row: the field for their email, or the member's own addresses for them to pick from; then LinkedIn. */
function RowMore({ p, monthly, mail, setMail, onDone }: { p: Candidate; monthly?: boolean; mail?: string; setMail: (e: string) => void; onDone: (d: InviteDone) => void }) {
  const t = { kc: p.id, ...(monthly ? { monthly: true as const } : {}) };
  const note = useInviteNote(t);
  const n = note && !("error" in note) ? note : null;
  if (p.reach === "email") return <div className="gw-more">{n?.mails ? <MailPick name={p.name} mails={n.mails} value={mail ?? n.mails[0].email} onPick={setMail} /> : <p className="gw-note">{note ? "Their emails didn't load. Try again." : "Getting their emails…"}</p>}</div>;
  return (
    <div className="gw-more">
      <EmailInvite t={t} name={p.name} note={note} onDone={onDone}>
        <LinkedInInvite t={t} name={p.name} note={note} onSent={() => onDone(doneOf({}))} />
      </EmailInvite>
    </div>
  );
}

/** "Add by name or email": anyone the member knows, on Merlin or not. Merlin sends the invite on their tap. */
function AddByEmail({ typed = "", onSent }: { typed?: string; onSent: (m: string) => void }) {
  const [name, setName] = useState(typed.includes("@") ? "" : typed);
  const [email, setEmail] = useState(typed.includes("@") ? typed : "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    // An empty email says so at the tap, never a grey button with no reason (button audit #36).
    if (!email.trim()) return setErr("Add their email first.");
    setBusy(true);
    setErr(null);
    const r = await sendInvite({ email: email.trim(), ...(name.trim() ? { name: name.trim() } : {}), how: "send" });
    setBusy(false);
    if (r.error) return setErr(r.error);
    setEmail("");
    setName("");
    onSent(r.message || "Sent.");
  };
  return (
    <form className="gw-add" onSubmit={(e) => (e.preventDefault(), void go())} data-add-by-email>
      <span className="gw-add-h">Add by name or email</span>
      <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Their name" autoComplete="off" aria-label="Their name" />
      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Their email, like pat@firm.com" autoComplete="off" aria-label="Their email" required />
      {err && (
        <p className="jri-err" role="alert">
          {err}
        </p>
      )}
      <button type="submit" className="m-btn m-btn-primary gw-wide" disabled={busy}>
        {busy ? "Sending…" : "Send invite"}
      </button>
    </form>
  );
}
