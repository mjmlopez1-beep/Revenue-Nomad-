"use client";

/** What the pages of Community share in the look of Dec 28, 2026 (RN_COMM3): the head, a person's one button, a table's person and company, the panel at the right. */
import type { ReactNode } from "react";
import type { FractionalRec } from "@/lib/tableTypes";
import type { Pic } from "@/lib/avatar";
import { fmtMonth } from "../../../../../ui/shared";
import { CoLink } from "../../../../CoLink";
import { ConnectInvite } from "../../../../ConnectInvite";
import { sharedOf } from "../../../../Fractionals";
import { RowAction } from "../../../../fractionals/FractionalsPage";
import { ConnectButton } from "../../../../Messages";
import { shown, type CoInfo } from "../../../../model";
import { useApp } from "../../../../shell/pages";
import { WIc } from "../../icons";
import { Av, CoMark, useDialog } from "../../parts";

export const num = (n: number) => n.toLocaleString("en-US");

/** The page's ground. Its dialogs stand beside it, with their own look. */
export const Ground = ({ children, cls }: { children: ReactNode; cls?: string }) => (
  <div className={`pn bi cx3${cls ? ` ${cls}` : ""}`}>
    <div className="bi-page">{children}</div>
  </div>
);

/** The page's name and its one sentence, with the page's own buttons at the right. */
export function Head({ title, line, children }: { title: ReactNode; /** Undefined while it is worked out: its place is held. */ line?: ReactNode; children?: ReactNode }) {
  return (
    <header className="bi-hd cx3-hd">
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        <p aria-busy={line == null || undefined}>{line ?? <span className="cx3-bone cx3-bone-p" />}</p>
      </div>
      {children && <div className="bi-act">{children}</div>}
    </header>
  );
}

/** Message (on Merlin), Invite or See who (not on Merlin), else See card. Never a row with no button. */
export function PersonAct({ r, reload, onOpen }: { r: FractionalRec; reload: () => Promise<void>; onOpen: () => void }) {
  const { me } = useApp();
  const first = r.first ?? "them";
  if (r.memberId)
    return (
      <ConnectButton
        member={{ id: r.memberId, first }}
        conversationId={r.conversationId}
        label={
          <span>
            Message<span className="sr-only"> {first}</span>
          </span>
        }
        className="bi-btn low cx3-do"
        shared={sharedOf(r)}
      />
    );
  if (r.locked && !r.onMerlin) return <RowAction r={r} reload={reload} wide />;
  if (r.invite && r.name)
    return <ConnectInvite card p={{ who: `r:${r.id}`, name: r.name, fn: r.fn, path: r.invite.path, at: r.invite.at, n: r.invite.n, connected: r.invite.connected, reach: r.invite.reach }} me={me.name} onDone={() => void reload()} />;
  return (
    <button type="button" className="bi-btn low cx3-do" onClick={onOpen}>
      See card
    </button>
  );
}

export function Person({ name, title, id, pic, hid, s = 36, onOpen }: { name: string; title?: string; id?: string; pic?: Pic | null; hid?: boolean; s?: number; onOpen?: () => void }) {
  return (
    <div className="cx3-p">
      <Av name={hid ? "?" : name} s={s} id={id} pic={pic} hid={hid} />
      <span>
        {onOpen ? (
          <button type="button" className="cx3-name" onClick={onOpen} aria-haspopup="dialog">
            {name}
          </button>
        ) : (
          <b>{name}</b>
        )}
        {title && <small>{title}</small>}
      </span>
    </div>
  );
}

/** The company a row names. `line`: what is true of it there. A company the member can't see says so. */
export function Company({ i, name: typed, line, focus, green }: { i: CoInfo | null; name?: string; line?: string | null; focus?: string; green?: boolean }) {
  const hidden = i ? i.c.hidden && !i.c.shownName : !typed;
  const name = hidden ? "Locked company" : i ? (i.c.hidden ? i.c.shownName! : i.c.name) : typed!;
  return (
    <CoLink id={i?.c.id} focus={focus} className="cx3-p" label={`Open ${hidden ? "this company" : name}`}>
      <CoMark i={i} name={name} s={30} />
      <span>
        <b className={green ? "green" : undefined}>{name}</b>
        {line && <small>{line}</small>}
      </span>
    </CoLink>
  );
}

/** "Works there now"; "Until Mar 2026" when the member can see when it ended; else "Worked there". */
export function seatTime(now: boolean, i: CoInfo | null, seat?: string): string {
  if (now) return "Works there now";
  const e = seat ? i?.engs.find((x) => x.id === seat) : null;
  const end = e ? shown(e.cells.end) : null;
  return end && /^\d{4}-\d{2}/.test(end) ? `Until ${fmtMonth(end.slice(0, 7))}` : "Worked there";
}

/** Quiet rows in the place of a table on its way. */
export const RowsWait = ({ line, rows = 9 }: { line: string; rows?: number }) => (
  <div aria-busy="true" className="cx3-wait">
    <span className="sr-only" role="status">
      {line}
    </span>
    {Array.from({ length: rows }, (_, n) => (
      <div key={n} aria-hidden>
        <span className="cx3-bone" style={{ width: 36, height: 36, borderRadius: 99 }} />
        <span className="cx3-bone" style={{ width: 150, height: 16 }} />
        <span className="cx3-bone" style={{ width: 96, height: 36, marginLeft: "auto" }} />
      </div>
    ))}
  </div>
);

/** A panel from the right, the full screen on a phone: focus goes in and comes back, Tab stays inside, Esc closes. */
export function Panel({ label, head, foot, onClose, children }: { label: string; head: ReactNode; foot?: ReactNode; onClose: () => void; children: ReactNode }) {
  const ref = useDialog(onClose);
  return (
    <div className="pn bi cx3">
      <div className="cx3-scrim" onClick={onClose} />
      <div ref={ref} className="cx3-panel" role="dialog" aria-modal="true" aria-label={label}>
        <div className="cx3-panel-h">
          {head}
          <button type="button" className="bi-btn cx3-x" aria-label="Close" onClick={onClose}>
            <WIc n="x" />
          </button>
        </div>
        <div className="cx3-panel-b">{children}</div>
        {foot && <div className="cx3-panel-f">{foot}</div>}
      </div>
    </div>
  );
}
