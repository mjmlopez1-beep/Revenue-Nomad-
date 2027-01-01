/**
 * Hiring now's placeholders: the list's own shape while its rows are on their way, and the whole page's while its code
 * loads (shell/pages.tsx). Never a word of waiting, never a turning wheel.
 */
import { useContext } from "react";
import { CodeMissed, Failed } from "../states";
import "./hiring.css";

export function HireBones({ rows = 6 }: { rows?: number }) {
  return (
    <ul className="hn2-list hn2-bones" aria-busy="true" aria-label="Open roles" data-hire-bones>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="hn2-card hn2-bone-card" aria-hidden="true">
          <span className="hn2-card-top">
            <span className="hn2-bone sq" />
            <span className="hn2-card-t">
              <span className="hn2-bone" style={{ width: "40%" }} />
              <span className="hn2-bone lg" style={{ width: `${62 + ((i * 13) % 25)}%` }} />
            </span>
          </span>
          <span className="hn2-facts">
            <span className="hn2-bone pill" />
            <span className="hn2-bone" style={{ width: "28%" }} />
          </span>
          <span className="hn2-card-foot">
            <span className="hn2-bone" style={{ width: "36%" }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The whole page's placeholder while its code is on its way. */
export function HiringWait() {
  const again = useContext(CodeMissed);
  if (again)
    return (
      <div className="u3 u3p hn2">
        <div className="hn2-wrap">
          <Failed what="Hiring now" retry={again} />
        </div>
      </div>
    );
  return (
    <div className="u3 u3p hn2 hn2-wait" aria-busy="true" data-hire-wait>
      <div className="hn2-wrap">
        <p className="hn2-eyebrow">Hiring now</p>
        <span className="hn2-bone xl" />
        <span className="hn2-bone search" />
        <HireBones />
      </div>
    </div>
  );
}
