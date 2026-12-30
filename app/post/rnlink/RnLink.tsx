"use client";

/**
 * The Revenue Nomad link's card and review (lib/rnlink). The card is in Settings, Your profile
 * (app/post/settings/SettingsPage.tsx). Set-up's first screen (app/onboard/AutoSetup.tsx) has no card of its own: its
 * "Use your Revenue Nomad profile" tile opens the review sheet directly once the link found the member (rnFound, RnSheet). Nothing shows while the link is off (Me.rnLink absent: no
 * request at all), for a member Revenue Nomad doesn't know, or while Revenue Nomad didn't answer.
 *
 *   found     a color tab, "Bring in your Revenue Nomad profile", one line ("4 past engagements are ready to add."
 *             ), then Review and add, and Not now on set-up.
 *   review    the existing sheet (app/post/ui.tsx Sheet): every engagement as a seat of the member's own with a box, on
 *             unless ambiguous; one they already have is shown and never added; hidden companies skipped and counted;
 *             then the details about them. Add to Merlin saves only what is ticked.
 *   linked    "Linked to Revenue Nomad", their badge as a link to their own profile (only they see it), Check again
 *             (once a day, said when it applies).
 *
 * The page never sends an email: the server looks up the member's own verified addresses with its own key.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { HowThis } from "../HowThis";
import onDemand from "../onDemand";
import { useUiMaybe } from "../ui";
import { NAME_HIDDEN } from "@/lib/tableFields";
import {
  RN_FOUND_LINE,
  RN_WORDS,
  readyLine,
  rnFound,
  type RnLinkWire,
  type RowKey,
} from "@/lib/rnlink/model";
import "./rnlink.css";

/** The review sheet loads when it opens, so set-up's first screen never carries the app's sheet code. */
const RnReview = onDemand((loading) => dynamic(() => import("./RnReview"), { ssr: false, loading }), { className: "rnl-sheet" });

type Wire = RnLinkWire;
export async function call(init?: {
  op: string;
  seats?: string[];
  facts?: RowKey[];
  /** The seats on the screen, as they read there (seatSeen). */
  seen?: string[];
}): Promise<{ rnlink?: Wire; message?: string; error?: string } | null> {
  try {
    const r = await fetch(
      "/api/rnlink",
      init
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(init),
          }
        : { cache: "no-store" },
    );
    const j = await r.json().catch(() => null);
    return r.ok
      ? j
      : { error: j?.error ?? "That didn't go through. Try again." };
  } catch {
    return null;
  }
}

export { RN_FOUND_LINE, rnFound };

/**
 * The review sheet on its own (set-up's tile): what the card opens, with the same Add to Merlin. `hide`: set-up's "Hide my name
 * on my seats", saved by `beforeClaim` before a seat is added.
 */
export function RnSheet({ wire, hide, beforeClaim, onClose, onDone }: { wire: Wire; hide?: ReactNode; beforeClaim?: () => Promise<boolean>; onClose: () => void; onDone: (next: Wire, message: string) => void | Promise<void> }) {
  return (
    <RnReview
      wire={wire}
      hide={hide}
      beforeClaim={beforeClaim}
      onClose={onClose}
      onDone={async (next, message) => {
        try {
          window.dispatchEvent(new Event("merlin:table-owed"));
        } catch {}
        await onDone(next, message);
      }}
    />
  );
}

/** The member's own link, asked once when it is on. */
export function useRnLink(on: boolean) {
  const [w, setW] = useState<Wire | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void call().then((j) => live && j?.rnlink && setW(j.rnlink));
    return () => {
      live = false;
    };
  }, [on]);
  return [w, setW] as const;
}

/**
 * Settings' own "Hide my name on my seats" beside the review, as set-up's (AutoSetup.tsx): it shows how it stands on their profile until
 * they tap it, and it is saved before a seat is added. Null outside the app.
 */
function useHideBox(): { hide: ReactNode; beforeClaim: () => Promise<boolean> } | null {
  const ui = useUiMaybe();
  const [pick, setPick] = useState<boolean | null>(null);
  if (!ui) return null;
  const now = !!ui.me.nameHidden;
  const on = pick ?? now;
  return {
    hide: (
      <label className="rnl-hide">
        <input type="checkbox" checked={on} onChange={(e) => setPick(e.target.checked)} />
        <span>Hide my name on my seats. {on ? `Other members see "${NAME_HIDDEN}".` : "Otherwise members who can see a company see your name on your seat there."}</span>
      </label>
    ),
    beforeClaim: async () => on === now || (await ui.act({ type: "settings", nameHidden: on, ...(on ? {} : { tapped: true }) }, { quiet: true, silentError: true })).ok,
  };
}

export function RnLinkCard({
  on,
  where,
  onChanged,
  onShown,
}: {
  on: boolean;
  where: "setup" | "settings";
  onChanged?: () => void | Promise<void>;
  /** The answer is here and the card is on the page. */
  onShown?: () => void;
}) {
  const [w, setW] = useRnLink(on);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const name = useHideBox();
  // Asked for by the member's own tap, in Settings: Merlin hasn't looked, or just did and found none.
  const ask = where === "settings" && (w?.status === "ask" || (w?.status === "none" && !!said));
  const shown = !!w?.on && (w.status === "found" || ask);
  const tell = useRef(onShown);
  tell.current = onShown;
  useEffect(() => void (shown && tell.current?.()), [shown]);
  if (!w || !shown) return null;
  const linked = !!w.linked;
  const review = w.review ?? null;
  if (where === "setup" && !linked && (w.dismissed || !review)) return null;

  const go = async (op: "check" | "later") => {
    if (op === "check" && !w.canCheck) return setSaid(RN_WORDS.checked);
    setBusy(op);
    const j = await call({ op });
    setBusy(null);
    if (j?.rnlink) setW(j.rnlink);
    if (op === "check")
      setSaid(
        j?.rnlink?.review
          ? null
          : j?.rnlink?.status === "none"
            ? RN_WORDS.noneYet
            : j?.rnlink?.status === "found"
              ? RN_WORDS.nothing
            : "That didn't go through. Try again.",
      );
  };
  const line =
    said ??
    (linked
      ? null
      : ask
        ? RN_WORDS.findLine
      : review
        ? readyLine(review)
        : RN_WORDS.nothing);

  return (
    <section
      className={`ui3 u3 rnl rnl-${where}`}
      data-rnlink={linked ? "linked" : ask ? "ask" : "found"}
      aria-labelledby={`rnl-h-${where}`}
    >
      <div className="m-panel m-tabbed rnl-card">
        <p className="m-eyebrow tab">{RN_WORDS.tab}</p>
        <h2 className="m-h3 rnl-h" id={`rnl-h-${where}`}>
          {linked ? RN_WORDS.linked : RN_WORDS.headline}
        </h2>
        {linked && w.badge && !said ? (
          <p className="rnl-line">
            <a
              className="rnl-badge"
              href={w.badge.url ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              data-rnlink-badge
            >
              {`Revenue Nomad ${w.badge.badge}`}
            </a>
          </p>
        ) : line ? (
          <p className="rnl-line" role={said ? "status" : undefined}>
            {line}
          </p>
        ) : null}
        <div className="rnl-acts">
          {review ? (
            <button
              type="button"
              className="m-btn m-btn-primary"
              onClick={() => (setSaid(null), setOpen(true))}
              disabled={!!busy}
            >
              {RN_WORDS.add}
            </button>
          ) : null}
          {ask ? (
            w.status === "ask" ? (
              <button type="button" className="m-btn m-btn-primary" onClick={() => void go("check")} disabled={!!busy} aria-busy={busy === "check"}>
                {RN_WORDS.find}
              </button>
            ) : null
          ) : linked || (!review && where === "settings") ? (
            <button
              type="button"
              className="m-btn m-btn-secondary"
              onClick={() => void go("check")}
              disabled={!!busy}
              aria-busy={busy === "check"}
            >
              {RN_WORDS.check}
            </button>
          ) : null}
          {where === "setup" && !linked ? (
            <button
              type="button"
              className="m-btn m-btn-ghost"
              onClick={() => void go("later")}
              disabled={!!busy}
            >
              {RN_WORDS.later}
            </button>
          ) : null}
        </div>
        <HowThis>
          {RN_WORDS.how}
          {linked && w.kept?.rate ? ` Your rate: ${w.kept.rate}.` : ""}
          {linked && w.kept?.availability
            ? ` Your availability: ${w.kept.availability}.`
            : ""}
        </HowThis>
      </div>
      {open && review ? (
        <RnReview
          wire={w}
          hide={name?.hide}
          beforeClaim={name?.beforeClaim}
          onClose={() => setOpen(false)}
          onDone={async (next, message) => {
            setW(next);
            setOpen(false);
            setSaid(message);
            try {
              window.dispatchEvent(new Event("merlin:table-owed"));
            } catch {}
            await onChanged?.();
          }}
        />
      ) : null}
    </section>
  );
}
