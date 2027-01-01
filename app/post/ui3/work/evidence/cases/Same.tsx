"use client";
/**
 * "Is this the same company?": asked once, in the middle of the screen, when a new client name would end a link already sent or a public
 * page, and no website on file settles it (lib/caseShare/store.ts askSame). Closed without an answer, nothing is saved.
 */
import { createPortal } from "react-dom";
import { useState, type ReactNode } from "react";
import { SAME_ASK, type SameAsk } from "@/lib/evidence/types";
import { useDialog } from "../../parts";
import * as api from "./api";

/** What another company ends, in one line. */
export const endsLine = (a: SameAsk) => {
  const links = a.links ? (a.links === 1 ? "the link you sent" : `the ${a.links} links you sent`) : "";
  return `A different company ends ${[links, a.page ? "your public page" : ""].filter(Boolean).join(" and ")}`;
};

function Same({ ask, answer }: { ask: SameAsk; answer: (same: boolean | null) => void }) {
  const ref = useDialog(() => answer(null));
  // On the app itself: inside the check page's column, which stays in view while the page scrolls, the top bar would lie over the shade.
  return createPortal(
    <div className="m-scrim cst-same" onMouseDown={(e) => e.target === e.currentTarget && answer(null)}>
      <div ref={ref} className="m-sheet" role="dialog" aria-modal="true" aria-labelledby="cst-same-h" data-same>
        <h2 id="cst-same-h">{SAME_ASK}</h2>
        <p>{endsLine(ask)}</p>
        <div>
          <button type="button" className="m-btn m-btn-primary cst-b1" data-same-yes onClick={() => answer(true)}>
            Same company
          </button>
          <button type="button" className="m-btn m-btn-secondary cst-b1" data-same-no onClick={() => answer(false)}>
            Different company
          </button>
        </div>
      </div>
    </div>,
    document.querySelector(".tp-app.ui3") ?? document.body,
  );
}

/** Saves a case study, and asks first when Merlin must know. `dialog` goes on the page. */
export function useSave(): { save: (x: Record<string, unknown>) => Promise<api.CaseRow | api.Fail>; dialog: ReactNode } {
  const [q, setQ] = useState<{ ask: SameAsk; answer: (same: boolean | null) => void } | null>(null);
  const save = async (x: Record<string, unknown>) => {
    const r = await api.save(x);
    if (!api.failed(r) || !r.ask) return r;
    const ask = r.ask;
    const same = await new Promise<boolean | null>((done) => setQ({ ask, answer: done }));
    setQ(null);
    return same === null ? { error: "", left: true as const } : api.save({ ...x, sameClient: same });
  };
  return { save, dialog: q ? <Same ask={q.ask} answer={q.answer} /> : null };
}
