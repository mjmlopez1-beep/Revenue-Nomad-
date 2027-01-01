"use client";

/** Home's one card for Google Drive (RN_GDRIVE): only while nothing was picked and the member never said no. "Not now" is for good. */
import { useState } from "react";
import { OFFER } from "@/lib/gdrive/words";
import { useToast } from "../../ui/shared";
import { DriveButton, exampleSigned, SignedBars } from "./parts";
import { later, useDrive } from "./store";

export function HomeDrive({ on }: { on: boolean }) {
  const { view } = useDrive(on);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!view?.ask || !view.ready) return null;
  const no = async () => {
    setBusy(true);
    const e = await later();
    setBusy(false);
    if (e) toast(e, true);
  };
  return (
    <section className="gd-c gd-home" data-drive-home aria-label={OFFER.title}>
      <div>
        <span className="gd-tag go">Money</span>
        <h2 className="gd-h">{OFFER.title}</h2>
        <p className="gd-l">{OFFER.home}</p>
        <div className="gd-a">
          <DriveButton view={view} from="home" back="/?p=pipeline" cls="gd-b" />
          <button type="button" className="gd-b" disabled={busy} onClick={() => void no()}>
            Not now
          </button>
        </div>
      </div>
      <div className="gd-exside">
        <span className="gd-tag">Example</span>
        <SignedBars s={exampleSigned()} h={120} head={false} />
      </div>
    </section>
  );
}
