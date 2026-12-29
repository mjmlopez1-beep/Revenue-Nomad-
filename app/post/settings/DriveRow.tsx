"use client";

/** Settings / Connections: Google Drive (RN_GDRIVE; nothing renders while it is off). On picks files, off asks first and forgets them. */
import { useState } from "react";
import { DRIVE_UI, OFFER } from "@/lib/gdrive/words";
import { BrandLogo } from "../../ui/BrandLogo";
import { ConnToggle } from "../../ui/ConnToggle";
import { DriveButton } from "../gdrive/parts";
import { disconnect, startDrive, useDrive } from "../gdrive/store";
import { ConnCard } from "./ConnCard";

const BACK = "/?p=pipeline";
export function DriveRow({ on: may, flash }: { on: boolean; flash: (t: string, err?: boolean) => void }) {
  const { view } = useDrive(may);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!view || (!view.ready && !view.connected && !view.files.length)) return null;
  const on = view.connected;
  const read = view.files.filter((f) => f.state !== "wait").length;
  const kept = view.files.filter((f) => f.kept).length;
  const off = async () => {
    setBusy(true);
    const r = await disconnect();
    setBusy(false);
    setAsking(false);
    setOpen(false);
    if ("error" in r) return flash(r.error, true);
    flash(r.message);
  };
  return (
    <section className="st-cgroup" aria-label="Your work">
      <div className="st-cgroup-h">
        <h2>Your work</h2>
        <span>Fills in your clients and pay.</span>
      </div>
      <div className="st-ccards">
        <ConnCard
          id="gdrive"
          tile="google"
          icon={<BrandLogo brand="google-drive" size={24} named />}
          name="Google Drive"
          gives="The client agreements you pick"
          status={on ? (view.again ? "Connect again" : "Connected") : "Not connected"}
          tone={view.again ? "warn" : on ? "on" : ""}
          since={read ? DRIVE_UI.counts(read, kept) : ""}
          toggle={<ConnToggle name="Google Drive" on={on} busy={busy} onFlip={() => (on ? (setAsking(!asking), setOpen(false)) : startDrive("settings", BACK))} />}
          open={open}
          onOpen={() => (setOpen(!open), setAsking(false))}
        >
          {asking ? (
            <div className="st-conn-ask">
              <div className="st-ask" role="group" aria-label="Please confirm">
                <span>
                  <strong>Disconnect Google Drive?</strong> The clients you kept stay on Merlin.
                </span>
                <span className="st-ask-acts">
                  <button type="button" className="btn btn-sm st-btn-red" disabled={busy} aria-busy={busy} onClick={() => void off()}>
                    {busy ? "Disconnecting" : "Disconnect"}
                  </button>
                  <button type="button" className="btn btn-sm btn-pine" autoFocus onClick={() => setAsking(false)}>
                    Keep it on
                  </button>
                </span>
              </div>
            </div>
          ) : null}
          {open ? (
            <div className="st-conn-detail">
              <div>
                <div className="st-detail">
                  <div className="st-detail-main">
                    <strong className="st-detail-h">{OFFER.title}</strong>
                    <span>Merlin reads only the files you pick.</span>
                    {view.files.length ? (
                      <ul className="gd-names">
                        {view.files.slice(0, 10).map((f) => (
                          <li key={f.id}>{f.name}</li>
                        ))}
                      </ul>
                    ) : null}
                    <span className="gd-set">
                      <DriveButton view={view} from="settings" back={BACK} cls="btn btn-pine" />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </ConnCard>
      </div>
    </section>
  );
}
