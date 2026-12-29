"use client";

/**
 * Home's read alerts for shared case studies (lib/caseShare, Pro): a prospect opened the case
 * study the member sent them in the last few days. One row a prospect, at most three, with Follow
 * up now (the member's own email, addressed to the prospect when they gave an email; else Evidence
 * Bank, where the link is) and Mark done. Nothing is sent by Merlin. The prospect's name is the
 * member's own words and shows only to them. Hidden when there is nothing, and off Pro.
 */
import { useEffect, useState } from "react";
import { followUpHref, moveHead, moveLine, type ShareMove } from "@/lib/caseShare/types";
import { useApp } from "../../../../shell/pages";
import { Ic } from "../../../icons";
import * as api from "./api";

export function CaseOpens() {
  const c = useApp();
  const [moves, setMoves] = useState<ShareMove[]>([]);
  useEffect(() => {
    let live = true;
    void api.moves().then((r) => live && !api.failed(r) && setMoves(r.moves ?? []));
    return () => {
      live = false;
    };
  }, []);
  if (!moves.length) return null;
  const done = (m: ShareMove) => {
    setMoves((xs) => xs.filter((x) => x.linkId !== m.linkId));
    void api.changeLink(m.linkId, { done: true });
  };
  const tz = -new Date().getTimezoneOffset();
  return (
    <section className="m-panel m-tabbed h-deals" aria-labelledby="h-case-opens" data-case-opens>
      <p className="m-eyebrow tab forest">Read alerts</p>
      <div className="m-panel-h">
        <h2 className="m-h3" id="h-case-opens">
          {moves.length === 1 && moves[0].asked ? "A prospect wants to talk." : moves.length === 1 ? "A prospect just read your case study." : `${moves.length} prospects just read your case studies.`}
        </h2>
      </div>
      <ul className="moves">
        {moves.map((m) => {
          const href = followUpHref(m);
          return (
            <li key={m.linkId} data-case-move={m.linkId}>
              <span className="hd-ic pine">
                <Ic n="send" />
              </span>
              <div>
                <b>{moveHead(m)}</b>
                <small>{moveLine(m, Date.now(), tz)}</small>
              </div>
              <div className="cs3-move-acts">
                {href ? (
                  <a className="m-btn m-btn-primary m-btn-sm" href={href} onClick={() => done(m)}>
                    Follow up now
                  </a>
                ) : (
                  <button type="button" className="m-btn m-btn-primary m-btn-sm" onClick={() => (done(m), c.openPage("evidence"))}>
                    Follow up now
                  </button>
                )}
                <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => done(m)}>
                  Mark done
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
