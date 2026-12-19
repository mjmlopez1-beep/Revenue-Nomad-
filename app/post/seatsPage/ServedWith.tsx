"use client";

/**
 * Fractionals you served with (PMF F4, placement 3): one card on Your seats, only when Merlin knows of fractionals not on
 * Merlin who held a seat at a company where the member held one too (FractionalRec.common.why "seat"). Each row is the
 * existing Connect (ConnectInvite), with its own cap and email. Nothing goes out without the member's tap.
 */
import { useState } from "react";
import { useFractionals } from "../Fractionals";
import { ConnectInvite } from "../ConnectInvite";
import { useUi } from "../ui";
import { plural } from "../hooks";
import "./servedWith.css";

const SHOW = 3;

export function ServedWith() {
  const ui = useUi();
  const { data } = useFractionals([]);
  const [all, setAll] = useState(false);
  const rows = (data?.records ?? []).filter((r) => !r.onMerlin && !r.you && !r.hidden && r.name && r.invite && !r.invite.connected && r.common?.why === "seat");
  if (!rows.length) return null;
  const names = [...new Set(rows.flatMap((r) => r.common?.names ?? []))];
  // Name the company only when every row shares the one the member can see by name.
  const where = names.length === 1 && rows.every((r) => r.common?.names.includes(names[0]!)) ? names[0] : "your clients";
  const shown = all ? rows : rows.slice(0, SHOW);
  return (
    <section className="sw-card" aria-label="Fractionals you served with" data-served-with>
      <span className="sw-tab">Served with you</span>
      <h3 className="sw-head">
        {plural(rows.length, "fractional")} served {where} with you
      </h3>
      <ul className="sw-list">
        {shown.map((r) => (
          <li key={r.id} className="sw-row">
            <span className="sw-name">
              <b>{r.name}</b>
              {r.title ? <small>{r.title}</small> : null}
            </span>
            <ConnectInvite p={{ who: `r:${r.id}`, name: r.name!, fn: r.fn, path: r.invite!.path, at: r.invite!.at, n: r.invite!.n, connected: r.invite!.connected, reach: r.invite!.reach }} me={ui.me.name} stop />
          </li>
        ))}
      </ul>
      {rows.length > SHOW && (
        <button type="button" className="w-link sw-more" aria-expanded={all} onClick={() => setAll((x) => !x)}>
          {all ? "Show fewer" : `See all ${rows.length}`}
        </button>
      )}
    </section>
  );
}
