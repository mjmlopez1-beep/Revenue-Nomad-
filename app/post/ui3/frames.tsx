"use client";

/**
 * The app's three page templates (owner, production audit 2026-12-07: five layouts became three).
 *
 *   summary   Home: the member's day at a glance
 *   list      every page that is a list: Crystal Ball, Target Companies, My Network, Warm Paths, People, Seats,
 *             Hiring now, Rate benchmarks, Pipeline, Your seats, Workflows, Proposals, Contracts, Evidence Bank,
 *             Fractionals, Messages, Find, Credits and usage
 *   record    one thing in full: a company, a person, a deal, and the member's own account (Settings, Plan and billing)
 *
 * Every template has the same edges (40px at the side on a laptop, 32px on a tablet, 16px on a phone, the top bar's
 * own), the same one-line heading (PageHead: 28px, one line, the page's name as the menu says it), and tables that
 * scroll inside their own box (TableScroll), so the page itself never scrolls sideways. The three states are
 * ../states.tsx. data-template on <main> says which template a page uses; scripts/test-layout.mts checks it.
 */
import type { ReactNode } from "react";
import "./frames.css";

import type { Template } from "./templates";
export type { Template };

/** A page's <main> in one of the three templates. */
export function PageShell({ template, className, id = "tp-page", children, onClick, busy, legacy }: { template: Template; className?: string; id?: string; children: ReactNode; onClick?: () => void; busy?: boolean; legacy?: boolean }) {
  // `legacy`: one of today's pages drawn in the new shell keeps its own element styles (no u3 resets), in the template's frame.
  return (
    <main className={`tp-main tp-main-page${legacy ? "" : " u3 u3p"} lt lt-${template}${className ? ` ${className}` : ""}`} data-template={template} id={id} onClick={onClick} aria-busy={busy || undefined}>
      {children}
    </main>
  );
}

/**
 * The heading every page has: its name on one line (28px), at most one line under it, and the page's actions at the
 * right (they wrap under the name on a phone). Nothing else: no scene, no tagline banner, so the list starts on the
 * first screen.
 */
export function PageHead({ title, line, actions, below, eyebrow }: { title: ReactNode; line?: ReactNode; actions?: ReactNode; below?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="lt-head">
      <div className="lt-head-row">
        <div className="lt-head-t">
          {eyebrow}
          <h1 className="lt-title" tabIndex={-1}>
            {title}
          </h1>
          {line && <p className="lt-line">{line}</p>}
        </div>
        {actions && <div className="lt-acts">{actions}</div>}
      </div>
      {below}
    </header>
  );
}

/** A table, or anything wide: it scrolls sideways inside its own box, never the page. */
export function TableScroll({ children, label, className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <div className={`lt-scroll${className ? ` ${className}` : ""}`} role={label ? "region" : undefined} aria-label={label} tabIndex={label ? 0 : undefined}>
      {children}
    </div>
  );
}

/**
 * A record's head (company, person, deal): the logo or face, the name on one line, the facts on one line, one main
 * action and the three-dot menu for the rest.
 */
export function RecordHead({ media, title, facts, main, menu, below }: { media?: ReactNode; title: ReactNode; facts?: ReactNode; main?: ReactNode; menu?: ReactNode; below?: ReactNode }) {
  return (
    <header className="lt-rec-head">
      <div className="lt-rec-row">
        {media && <span className="lt-rec-media">{media}</span>}
        <div className="lt-rec-t">
          <h1 className="lt-title" tabIndex={-1}>
            {title}
          </h1>
          {facts && <div className="lt-line lt-facts">{facts}</div>}
        </div>
        {(main || menu) && (
          <div className="lt-acts">
            {main}
            {menu}
          </div>
        )}
      </div>
      {below}
    </header>
  );
}

export { TEMPLATE_OF, templateOf } from "./templates";
