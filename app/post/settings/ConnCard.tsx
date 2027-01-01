import type { ReactNode } from "react";

/**
 * One connection as a big card: its icon, its name, what it gives you in one line, its status, and
 * the one action (its switch). Details opens what is below. Clay's and Fathom's cards use it too.
 */
export function ConnCard({ id, tile, icon, name, gives, status, tone, since, toggle, open, onOpen, children }: { id: string; tile: string; icon: ReactNode; name: string; gives: string; status: string; tone: "on" | "warn" | ""; since: string; toggle: ReactNode; /** Details is open (null: no Details link). */ open: boolean | null; onOpen?: () => void; children?: ReactNode }) {
  return (
    <div className={`st-ccard${open ? " open" : ""}`} data-conn={id} id={`conn-${id}`}>
      <div className="st-ccard-top">
        <span className={`st-tile st-tile-${tile}`} aria-hidden>
          {icon}
        </span>
        <span className="st-ccard-t">
          <strong className="st-ccard-name">{name}</strong>
          <span className="st-ccard-gives">{gives}</span>
          <span className="st-ccard-st">
            <span className={`st-pill${tone ? ` ${tone}` : ""}`}>{status}</span>
            {since ? <span className="st-faint">{since}</span> : null}
          </span>
        </span>
        <span className="st-ccard-act">
          {toggle}
          {open !== null && (
            <button type="button" className="st-manage" aria-expanded={open} aria-label={`${open ? "Close" : "Details of"} ${name}`} onClick={onOpen}>
              {open ? "Close" : "Details"}
            </button>
          )}
        </span>
      </div>
      {children}
    </div>
  );
}
