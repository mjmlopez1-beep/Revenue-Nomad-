"use client";

/**
 * Invite the fractionals you know (Flow 1b, lib/grow.ts knownInvite; owner, Dec 16, 2026: "connect the dots"). It opens
 * by itself once after the member connects Google or brings in their LinkedIn file (GET ?grow=offer), from My Network,
 * and from Home's Your map card ("Build your network", with the strongest ticked).
 *
 * Everyone in the member's own sources Merlin reads as a fractional (lib/growMine.ts, lib/fractionalSignals.ts), strongest
 * first, each with why. Someone with an address (theirs, or one Merlin holds for a seat holder) gets a box; someone
 * known only from LinkedIn gets "Invite on LinkedIn" (the note copied, their profile opened). Members found in their
 * sources show as "On Merlin". "Name or email" narrows the list as the member types. Nothing is sent without their tap.
 * Never a dead end: with nobody to offer, it names the sources Merlin doesn't have yet and offers "Add by name or email".
 */
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { KnownInvite } from "@/lib/grow";
import { INVITE_CONSENT, inviteButton, notOnMerlinWords, roomWords, sentWords, type FindSource } from "@/lib/growCore";
import { matchesQuery } from "@/lib/growCandidates";
import { standingWords } from "@/lib/peersCore";
import { REFERRAL_BONUS } from "@/lib/tableFields";
import { GROW_CHECK_EVENT, INVITE_KNOWN_EVENT, loadGrowOffer, loadGrowNote, loadKnownInvite, offerSeen, sendInvite, sendInvites } from "../growStore";
import { takeOpenedGrow, useApp } from "../shell/pages";
import { WARM_OPENS } from "@/lib/paths/types";
import { Ic } from "./icons";
import { Av } from "./parts";
import { useDialog } from "./work/parts";
import { FindMore } from "./FindMore";
import "./grow.css";

export function InviteKnownHost() {
  const [open, setOpen] = useState<null | { how: "asked" | "offer"; ticked: string[] }>(null);
  const check = useCallback(() => {
    void loadGrowOffer().then((r) => {
      if ("error" in r || !r.offer) return;
      setOpen((o) => o ?? { how: "offer", ticked: [] });
      // Once only for these contacts: seen as it opens.
      void offerSeen();
    });
  }, []);
  useEffect(() => {
    if (takeOpenedGrow("invite") === "known") setOpen({ how: "asked", ticked: [] });
    else check();
    const ask = (e: Event) => {
      const t = (e as CustomEvent<{ ticked?: unknown }>).detail?.ticked;
      setOpen({ how: "asked", ticked: Array.isArray(t) ? t.filter((x): x is string => typeof x === "string") : [] });
    };
    window.addEventListener(INVITE_KNOWN_EVENT, ask);
    window.addEventListener(GROW_CHECK_EVENT, check);
    return () => {
      window.removeEventListener(INVITE_KNOWN_EVENT, ask);
      window.removeEventListener(GROW_CHECK_EVENT, check);
    };
  }, [check]);
  return open ? <InviteKnown ticked={open.ticked} onClose={() => setOpen(null)} /> : null;
}

export function InviteKnown({ onClose, preload, ticked }: { onClose: () => void; preload?: KnownInvite; ticked?: string[] }) {
  const c = useApp();
  const ref = useDialog(onClose);
  const hid = useId();
  const [data, setData] = useState<KnownInvite | null>(preload ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set(ticked ?? []));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ sent: number; waiting: number } | null>(null);
  const [q, setQ] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    if (preload) return;
    let live = true;
    void loadKnownInvite().then((r) => {
      if (!live) return;
      if ("error" in r) return setErr(r.error);
      setData(r);
    });
    return () => {
      live = false;
    };
  }, [preload]);
  const all = useMemo(() => data?.people ?? [], [data]);
  const people = useMemo(() => all.filter((p) => matchesQuery(p, null, q)), [all, q]);
  const members = useMemo(() => (data?.members ?? []).filter((m) => matchesQuery({ name: m.name, title: m.title, why: [] }, null, q)), [data, q]);
  const mailable = all.filter((p) => p.reach === "email");
  const want = picked.size || mailable.length;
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
    const r = await sendInvites(picked.size ? [...picked] : "all");
    setBusy(false);
    if (r.error) return setErr(r.error);
    setDone({ sent: r.sent ?? 0, waiting: r.waiting ?? 0 });
    c.refresh?.();
  };
  /** LinkedIn only: the note goes to the clipboard, their profile opens, and the invite is kept as the member's own. */
  const viaLinkedIn = async (id: string, profile: string | null) => {
    const win = profile ? window.open(profile, "_blank", "noopener") : null;
    const n = await loadGrowNote({ kc: id });
    if ("error" in n) return setErr(n.error);
    const r = await sendInvite({ kc: id, how: "linkedin" });
    if (r.error) return setErr(r.error);
    try {
      await navigator.clipboard.writeText(`${n.note}\n\n${n.link}`);
      setSaid("Your note is copied. Paste it in a LinkedIn message.");
    } catch {
      setSaid(`Send this link on LinkedIn: ${n.link}`);
    }
    if (!win && profile) window.location.href = profile;
  };
  const toMap = () => {
    onClose();
    c.openPage("warm");
  };
  const missing: { k: FindSource; on: boolean; ask?: boolean }[] = data
    ? [
        { k: "linkedin" as const, on: data.have.linkedin },
        ...(data.have.google === null ? [] : [{ k: "google" as const, on: data.have.google }]),
        ...(data.have.granola === null ? [] : [{ k: "granola" as const, on: data.have.granola }]),
        ...(data.have.claude === null ? [] : [{ k: "claude" as const, on: data.have.claude, ask: !data.have.claude && data.have.claudeLinked }]),
      ].filter((x) => !x.on)
    : [];
  const room = data ? roomWords(data.room, want) : null;
  const sw = done ? sentWords(done.sent, done.waiting) : null;
  return (
    <div className="m-scrim ui3 u3 gw-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet gw-sheet" role="dialog" aria-modal="true" aria-labelledby={hid} data-invite-known>
        <div className="gw-sheet-h">
          <h2 className="m-h3" id={hid}>
            {sw ? sw.head : "Invite the fractionals you know"}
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
            <p className="gw-big">
              When they join, every company they held a seat at shows on your map as a warm path.{!c.me.openAll && !c.me.proOpens ? " Each one opens for you, free." : ""}
            </p>
            {sw.more && <p className="gw-note">{sw.more}</p>}
            <p className="gw-note">Each invite is open for 7 days, with one reminder. You both get {REFERRAL_BONUS} credits when they add their first fact.</p>
            <button type="button" className="m-btn m-btn-primary gw-wide" onClick={toMap} data-see-map>
              See your map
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
                <FindMore find={missing} />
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
            <p className="gw-big" data-known-count>
              {notOnMerlinWords(data.total)}
            </p>
            {!c.me.openAll && !c.me.proOpens && (
              <p className="gw-note" data-warm-opens>
                {WARM_OPENS.invite}
              </p>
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
            <ul className="gw-people" aria-label="Fractionals you know">
              {people.map((p) => (
                <li key={p.id} data-grade={p.grade} data-reach={p.reach}>
                  {p.reach === "email" ? (
                    <label className={`gw-person${picked.has(p.id) ? " on" : ""}`}>
                      <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
                      <Av name={p.name} s={40} />
                      <span className="gw-person-t">
                        <b>{p.name}</b>
                        {p.title && <span>{p.title}</span>}
                        <small>{p.why.join(" · ")}</small>
                      </span>
                    </label>
                  ) : (
                    <div className="gw-person">
                      <Av name={p.name} s={40} />
                      <span className="gw-person-t">
                        <b>{p.name}</b>
                        {p.title && <span>{p.title}</span>}
                        <small>{p.why.join(" · ")}</small>
                      </span>
                      {p.reach === "linkedin" && (
                        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => void viaLinkedIn(p.id, p.linkedin)} data-invite-linkedin>
                          Invite on LinkedIn
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {q && !people.length && <AddByEmail typed={q} onSent={(m) => setSaid(m)} />}
            {members.length > 0 && (
              <>
                <h3 className="gw-sub">In your contacts, on Merlin</h3>
                <ul className="gw-people" aria-label="Fractionals in your contacts on Merlin">
                  {members.map((m) => (
                    <li key={m.id} data-standing={m.linked ? "connected" : "new"}>
                      <div className="gw-person">
                        <Av name={m.name} s={40} />
                        <span className="gw-person-t">
                          <b>{m.name}</b>
                          {m.title && <span>{m.title}</span>}
                          {/* As the Fractionals directory says it (lib/peersCore.ts standingWords): never Connect to someone already connected. */}
                          <small>{standingWords({ connected: m.linked }, "Not connected yet")}</small>
                        </span>
                        <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={() => (onClose(), c.openPage(m.linked ? "warm" : "fractionals"))}>
                          {m.linked ? "See your map" : "Connect"}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {mailable.length > 0 && (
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
                <p className="gw-consent" data-consent>
                  {INVITE_CONSENT}
                </p>
                <div className="gw-acts">
                  <button type="button" className="m-btn m-btn-primary gw-wide" disabled={busy || !data.canSend} onClick={() => void send()} data-invite-many>
                    {busy ? "Sending…" : inviteButton(mailable.length, picked.size)}
                  </button>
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

/** "Add by name or email": anyone the member knows, on Merlin or not. Merlin sends the invite on their tap. */
function AddByEmail({ typed = "", onSent }: { typed?: string; onSent: (m: string) => void }) {
  const [name, setName] = useState(typed.includes("@") ? "" : typed);
  const [email, setEmail] = useState(typed.includes("@") ? typed : "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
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
      <button type="submit" className="m-btn m-btn-primary gw-wide" disabled={busy || !email.trim()}>
        {busy ? "Sending…" : "Send invite"}
      </button>
    </form>
  );
}
