"use client";

/**
 * "Connect your network" on Warm Paths: a small picker of the three sources (Google, the LinkedIn file,
 * a contacts file), each with what it holds for the member now. Picking one starts that import in
 * place: Google goes straight to its consent screen when it can be connected, a file opens the
 * file picker inside the same panel (network/ConnectPanel.tsx, which says what Merlin reads and
 * what it never does). Settings › Connections, at that source's own row, is one link away for
 * everything else (Disconnect, Read again, Delete).
 */
import { useEffect, useState } from "react";
import { growCheck } from "../growStore";
import { ServiceIcon } from "../../ui/ServiceIcon";
import { ConnectPanel, SOURCE_TEXT, type SourceKey } from "../network/ConnectPanel";
import { startGoogle, useGoogleSaid } from "../network/Network";
import { useNetwork } from "../network/useNetwork";
import { usePaths } from "../network/usePaths";
import { openSettings } from "../settings/at";
import { useApp } from "../shell/pages";
import { Ic } from "./icons";
import { useDialog } from "./work/parts";
import { IMPORT_SOURCES, importStatus } from "./importModel";
import { WARM_OPENS } from "@/lib/paths/types";

export function ImportPicker({ onClose, title = "Connect your network", lede, assistant, backLabel = "Back to Warm Paths", start }: { onClose: () => void; title?: string; lede?: string; /** Also offer the member's own Claude or ChatGPT (the Agent access page), so their assistant helps find who they know. */ assistant?: boolean; backLabel?: string; /** Open at this source (Warm Paths' network strip named it). */ start?: SourceKey }) {
  const c = useApp();
  const ref = useDialog(onClose);
  const net = useNetwork();
  const said = useGoogleSaid();
  const { view: paths } = usePaths();
  const [pick, setPickNow] = useState<SourceKey | null>(start ?? null);
  // The source on screen: the member can switch inside the panel, and the title follows it (tester report 2026-12-12: a CSV read "LinkedIn file").
  const [shown, setShown] = useState<SourceKey | null>(start ?? null);
  const setPick = (k: SourceKey | null) => (setPickNow(k), setShown(k));
  // Closed after Google or a file came in: Invite the fractionals you know opens by itself once, when there is someone to offer (InviteKnown.tsx).
  useEffect(() => () => growCheck(), []);
  const g = net.view?.google ?? null;
  const st = {
    googleOn: !net.off && !!net.view,
    googleReady: !!net.view?.configured,
    googleConnected: !!g && g.status !== "reconnect",
    li: paths?.linkedin ?? null,
    csv: paths?.csv ?? null,
  };
  const choose = (k: SourceKey) => {
    // Google, ready and not yet connected: straight to its own consent screen (it comes back to My Network's connections).
    // Where the member's pods see names, its step opens first: the line that says so is beside its button.
    if (k === "google" && st.googleOn && st.googleReady && !st.googleConnected && !said) return startGoogle();
    setPick(k);
  };
  const toRow = (k: SourceKey) => (onClose(), openSettings(c.openPage, "conn", k));
  return (
    <div className="m-scrim u3-imp-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`m-sheet u3-imp${pick ? " picked" : ""}`} role="dialog" aria-modal="true" aria-labelledby="u3-imp-h">
        <div className="u3-imp-h">
          {pick && (
            <button type="button" className="m-iconbtn sm plain" aria-label="Back to the three sources" onClick={() => setPick(null)}>
              <Ic n="back" />
            </button>
          )}
          <h2 className="m-h3" id="u3-imp-h">
            {pick ? IMPORT_SOURCES.find((x) => x.k === (shown ?? pick))!.name : title}
          </h2>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        {!pick ? (
          <>
            <p className="m-sub">{lede ?? "Merlin shows how to use your network to get connected to companies."}</p>
            {!c.me.openAll && !c.me.proOpens && (
              <p className="m-sub" data-warm-opens>
                {WARM_OPENS.line}
              </p>
            )}
            <ul className="u3-imp-list" data-picker="import">
              {IMPORT_SOURCES.map((x) => (
                <li key={x.k}>
                  <button type="button" className="u3-imp-row" data-src={x.k} onClick={() => choose(x.k)}>
                    <ServiceIcon service={x.icon} size={22} />
                    <span>
                      <b>{x.name}</b>
                      <small>{importStatus(x.k, st)}</small>
                    </span>
                    <Ic n="right" />
                  </button>
                </li>
              ))}
              {assistant && (
                <li>
                  <button type="button" className="u3-imp-row" data-src="assistant" onClick={() => (onClose(), c.openPage("agent"))}>
                    <ServiceIcon service="claude" size={22} />
                    <span>
                      <b>Your Claude or ChatGPT</b>
                      <small>Connect it to Merlin, and ask it who you know at a company</small>
                    </span>
                    <Ic n="right" />
                  </button>
                </li>
              )}
            </ul>
            <p className="m-small u3-imp-foot">
              Everything you connected, and how to remove it, is in{" "}
              <a
                href={c.hrefOf("settings")}
                onClick={(e) => {
                  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  onClose();
                  openSettings(c.openPage, "conn");
                }}
              >
                Settings, Connections
              </a>
              .
            </p>
          </>
        ) : (
          <>
            <ConnectPanel key={pick} start={pick} variant="inline" autoPick={pick !== "google"} onSeeKnown={onClose} onNext={onClose} nextLabel={backLabel} onSource={setShown} />
            <button type="button" className="tp-flink u3-imp-row-link" onClick={() => toRow(shown ?? pick)}>
              {SOURCE_TEXT[shown ?? pick].name} in Settings
            </button>
          </>
        )}
      </div>
    </div>
  );
}
