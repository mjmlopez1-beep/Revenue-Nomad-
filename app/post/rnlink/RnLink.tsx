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
 * One system with Revenue Nomad (`one`, Me.rnOne, RN_RN_ONE): set-up's Use my profile is app/onboard/RnOne.tsx. Here, the
 * linked card shows their badge in Revenue Nomad's own art (RnBadge.tsx) with a switch to put it on their card, and a member
 * Revenue Nomad truly has no profile for gets one short card to create one, in a new tab. Never after an error or a limit.
 *
 * The page never sends an email: the server looks up the member's own verified addresses with its own key.
 */
import { Suspense, lazy, useEffect, useState } from "react";
import { HowThis } from "../HowThis";
import {
  RN_CREATE_URL,
  RN_FOUND_LINE,
  RN_ONE,
  RN_WORDS,
  readyLine,
  rnFound,
  type RnLinkWire,
  type RowKey,
} from "@/lib/rnlink/model";
import { RnBadge } from "./RnBadge";
import type { RnBadgeOf } from "@/lib/rnlink/badge";
import "./rnlink.css";

/** The review sheet loads when it opens, so set-up's first screen never carries the app's sheet code. */
const RnReview = lazy(() => import("./RnReview"));

type Wire = RnLinkWire;
export async function call(init?: {
  op: string;
  seats?: string[];
  facts?: RowKey[];
  on?: boolean;
  /** The member this page is open as: the server refuses when someone else is signed in by now. */
  who?: string;
}): Promise<{ rnlink?: Wire; message?: string; error?: string; used?: import("@/lib/rnlink/model").UseResult; results?: number } | null> {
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

/** The review sheet on its own (set-up's tile): what the card opens, with the same Add to Merlin. */
export function RnSheet({ wire, onClose, onDone }: { wire: Wire; onClose: () => void; onDone: (next: Wire, message: string) => void | Promise<void> }) {
  return (
    <Suspense fallback={null}>
      <RnReview
        wire={wire}
        onClose={onClose}
        onDone={async (next, message) => {
          try {
            window.dispatchEvent(new Event("merlin:table-owed"));
          } catch {}
          await onDone(next, message);
        }}
      />
    </Suspense>
  );
}

/** The member's own link, asked once when it is on. */
export function useRnLink(on: boolean, who?: string) {
  const [w, setW] = useState<Wire | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    // Another member signed in by now (a second tab): their answer is never shown here.
    void call().then((j) => live && j?.rnlink && (!who || !j.rnlink.who || j.rnlink.who === who) && setW(j.rnlink));
    return () => {
      live = false;
      setW(null);
    };
  }, [on, who]);
  return [w, setW] as const;
}

export function RnLinkCard({
  on,
  one = false,
  who,
  where,
  onChanged,
  onSeal,
}: {
  on: boolean;
  /** One system with Revenue Nomad is on (Me.rnOne). */
  one?: boolean;
  /** The member the page is open as (Me.id). */
  who?: string;
  /** Their badge while it shows on their card, for the card preview beside this one. */
  onSeal?: (b: RnBadgeOf | null) => void;
  where: "setup" | "settings";
  onChanged?: () => void | Promise<void>;
}) {
  const [w, setW] = useRnLink(on, who);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const onCard = one && w?.cardBadge && w.seal ? w.seal : null;
  useEffect(() => {
    onSeal?.(onCard);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onCard?.level, onCard?.score]);
  if (!w?.on) return null;
  const none = one && where === "settings" && w.status === "none" && !w.linked;
  if (w.status !== "found" && !none) return null;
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
        one && j?.rnlink?.status !== "found"
          ? j?.rnlink?.status === "none"
            ? RN_ONE.stillNone
            : "Merlin got no answer from Revenue Nomad. Try again later."
          : j?.rnlink?.review
          ? null
          : j?.rnlink
            ? RN_WORDS.nothing
            : "That didn't go through. Try again.",
      );
  };
  const flip = async (v: boolean) => {
    setBusy("badge");
    const j = await call({ op: "badge", on: v, who });
    setBusy(null);
    if (j?.rnlink) setW(j.rnlink);
    else setSaid(j?.error ?? "That didn't go through. Try again.");
  };
  if (none)
    return (
      <section className="ui3 u3 rnl rnl-settings" data-rnlink="none" aria-label={RN_ONE.noneHead}>
        <RnCreate said={said} extra={{ label: RN_WORDS.check, go: () => void go("check"), busy: !!busy }} />
      </section>
    );
  const line =
    said ??
    (linked
      ? null
      : review
        ? readyLine(review)
        : RN_WORDS.nothing);

  return (
    <section
      className={`ui3 u3 rnl rnl-${where}`}
      data-rnlink={linked ? "linked" : "found"}
      aria-labelledby={`rnl-h-${where}`}
    >
      <div className="m-panel m-tabbed rnl-card">
        <p className="m-eyebrow tab">{RN_WORDS.tab}</p>
        <h2 className="m-h3 rnl-h" id={`rnl-h-${where}`}>
          {linked ? RN_WORDS.linked : RN_WORDS.headline}
        </h2>
        {one && linked && w.seal ? (
          <div className="rnl-own" data-rnlink-badge>
            <RnBadge badge={w.seal.level} score={w.seal.score} words />
            {/* Settings' own switch (settings.css .st-sw): this card shows with a badge only there. */}
            <button type="button" role="switch" aria-checked={!!w.cardBadge} aria-label={RN_ONE.switch} className={`st-sw rnl-sw${w.cardBadge ? " on" : ""}`} disabled={!!busy} onClick={() => void flip(!w.cardBadge)}>
              <span>{RN_ONE.switch}</span>
              <span className="st-sw-track" aria-hidden>
                <span />
              </span>
            </button>
          </div>
        ) : null}
        {!one && linked && w.badge && !said ? (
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
          {one && linked && w.badge?.url ? (
            <a className="m-btn m-btn-secondary" href={w.badge.url} target="_blank" rel="noopener noreferrer">
              {RN_ONE.open}
            </a>
          ) : null}
          {linked || (!review && where === "settings") ? (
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
          {one ? RN_ONE.privateHow : RN_WORDS.how}
          {linked && w.kept?.rate ? ` Your rate: ${w.kept.rate}.` : ""}
        </HowThis>
      </div>
      {open && review ? (
        <Suspense fallback={null}>
          <RnReview
            wire={w}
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
        </Suspense>
      ) : null}
    </section>
  );
}

/** No Revenue Nomad profile: create one, in a new tab so they keep their place. Settings, and one row on Home (ui3/Home.tsx). */
export function RnCreate({ said = null, row = false, extra }: { said?: string | null; /** Under a row that already says the headline (Home): the line and the buttons only. */ row?: boolean; extra: { label: string; go: () => void; busy?: boolean } }) {
  return (
    <div className={row ? "rnl-card" : "m-panel m-tabbed rnl-card"}>
      {row ? null : <p className="m-eyebrow tab">{RN_WORDS.tab}</p>}
      {row ? null : <h2 className="m-h3 rnl-h">{RN_ONE.noneHead}</h2>}
      <p className="rnl-line" role={said ? "status" : undefined}>
        {said ?? RN_ONE.noneLine}
      </p>
      <div className="rnl-acts">
        <a className="m-btn m-btn-primary" href={RN_CREATE_URL} target="_blank" rel="noopener" data-rn-create>
          {RN_ONE.noneGo}
        </a>
        <button type="button" className="m-btn m-btn-secondary" onClick={extra.go} disabled={extra.busy}>
          {extra.label}
        </button>
      </div>
      <HowThis>{RN_ONE.noneHow}</HowThis>
    </div>
  );
}
