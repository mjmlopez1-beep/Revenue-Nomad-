"use client";

/**
 * Until a visit could be named, the companies on the live page are the member's own: the ones their Home picks from the companies on file
 * (lib/dayList.ts), each with its real reason and one button to write, the note signed with their website. A company the member can't name yet
 * is described by its facts, as on Home, and its button opens its page.
 */
import { useState } from "react";
import type { DayPick } from "@/lib/dayTypes";
import { useApp } from "../../../shell/pages";
import { useUi } from "../../../ui";
import { CoLink } from "../../../CoLink";
import { DayLogo } from "../../HomeLoop";
import { loadDay, useDay } from "../../homeDayStore";
import { NoteSite } from "../../LookNote";
import { NextStepSheet, stepAhead } from "../../NextStep";
import { sendPicks } from "./model";
import "./sendto.css";

export function SendTo({ site }: { site: string }) {
  const c = useApp();
  const ui = useUi();
  const { day } = useDay(true);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const picks = day ? sendPicks(day.picks) : [];
  const open = async (p: DayPick, write: boolean) => {
    setBusy(p.co.id);
    const ok = (await ui.unlock({ entity: "company", id: p.co.id, field: "identity" }, { from: "crystal", quiet: true })) === true;
    if (ok && write) setNote(p.co.id);
    if (ok) await loadDay();
    setBusy(null);
  };
  const button = (p: DayPick) => {
    const id = p.co.id;
    const name = p.co.name ?? "this company";
    if (p.can === "open-free")
      return (
        <button type="button" className="m-btn m-btn-primary" disabled={!!busy} aria-busy={busy === id} onClick={() => void open(p, false)}>
          Open it free
        </button>
      );
    // No name yet: its own page says how it opens. Nothing here asks for a credit or a plan.
    if (!p.co.name || (p.co.locked && p.can !== "open-add"))
      return (
        <button type="button" className="m-btn m-btn-primary" data-send-see={id} onClick={() => c.openCompany(id)}>
          See the company
        </button>
      );
    return (
      <button type="button" className="m-btn m-btn-primary" disabled={!!busy} aria-busy={busy === id} aria-label={`Write to ${name}`} data-send-write={id} onPointerEnter={() => void stepAhead()} onClick={() => (p.can === "open-add" ? void open(p, true) : setNote(id))}>
        Write a note
      </button>
    );
  };
  return (
    <section className="sl-c sl-send" aria-labelledby="sl-send-h" aria-busy={!day} data-site-send>
      <h2 id="sl-send-h">{picks.length && !picks.every((p) => p.fits) ? "Send your website to one of these companies." : "Send your website to a company that fits."}</h2>
      {picks.length ? (
        <ul>
          {picks.map((p) => (
            <li key={p.co.id} data-send-co={p.co.id} data-send-can={p.can}>
              <CoLink id={p.co.id} className="sl-send-co" label={p.co.name ? `Open ${p.co.name}` : "See this company"}>
                <DayLogo co={p.co} s={44} />
              </CoLink>
              <div>
                <b>{p.head}</b>
                {p.facts ?? p.why ? <small>{p.facts ?? p.why}</small> : null}
              </div>
              {button(p)}
            </li>
          ))}
        </ul>
      ) : (
        <button type="button" className="m-btn m-btn-primary" onClick={() => c.openPage("find")}>
          Find companies
        </button>
      )}
      <NoteSite.Provider value={site}>{note ? <NextStepSheet key={note} id={note} rec={null} onClose={() => (setNote(null), void loadDay())} /> : null}</NoteSite.Provider>
    </section>
  );
}
