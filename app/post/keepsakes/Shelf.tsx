"use client";

/**
 * Keepsakes on a shelf (lib/keepsakes, RN_KEEPSAKES): a dark pine panel with wooden rails, four
 * trinkets a rail, a label under each. A tap, a hover or focus shows a dark tooltip with the name,
 * what it was for and the month it was earned; on the member's own shelf a faint one says what
 * earns it. One tooltip at a time; Escape or a tap elsewhere closes it.
 *
 *   <Shelf items={rec.keepsakes.items} />        a member's card, as others see it (Fractionals)
 *   <OwnShelf shelf={me.keepsakes} />            your own shelf, with the faint ones (Settings, Profile and card)
 */
import { useEffect, useId, useRef, useState } from "react";
import { Fx } from "../../ui/fractions/art";
import { KEEP_BOX, SEAL_CENTER_Y, keepsakeArt, sealFaceLight } from "../../ui/fractions/keepsakes";
import { tooltipOf, wordsOf, type KeepsakeWire, type OwnShelf as OwnShelfWire } from "@/lib/keepsakes/catalog";
import "./shelf.css";

const PER_ROW = 4;
const ART_H = 76;
const box = `${KEEP_BOX.x} ${KEEP_BOX.y} ${KEEP_BOX.w} ${KEEP_BOX.h}`;
const artMemo = new Map<string, string>();
const artOf = (art: Parameters<typeof keepsakeArt>[0], tier: number) => {
  const k = `${art}:${tier}`;
  let v = artMemo.get(k);
  if (v === undefined) artMemo.set(k, (v = keepsakeArt(art, tier)));
  return v;
};

export function Shelf({ items, label = "Keepsakes" }: { items: KeepsakeWire[]; label?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/[^A-Za-z0-9]/g, "");
  useEffect(() => {
    if (open === null) return;
    const away = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => (document.removeEventListener("pointerdown", away), document.removeEventListener("keydown", esc));
  }, [open]);
  const shown = items.map((w) => ({ w, x: wordsOf(w.k, w.score), t: tooltipOf(w) })).filter((r) => r.x && r.t);
  if (!shown.length) return null;
  const rows: (typeof shown)[] = [];
  for (let i = 0; i < shown.length; i += PER_ROW) rows.push(shown.slice(i, i + PER_ROW));
  return (
    <div ref={root} className="ks-panel" role="list" aria-label={label}>
      {rows.map((row, r) => (
        <div key={r} className="ks-row">
          <span className="ks-rail" aria-hidden />
          {row.map(({ w, x, t }, c) => {
            const i = r * PER_ROW + c;
            const tipId = `ks${uid}-${i}`;
            const on = open === i;
            const seal = x!.art === "seal";
            return (
              <div key={w.k} role="listitem" className={`ks-cell${w.faint ? " ks-faint" : ""}${c === 0 ? " ks-first" : c === PER_ROW - 1 ? " ks-last" : ""}`}>
                <button
                  type="button"
                  className="ks-btn"
                  aria-label={`${t!.name}. ${t!.body}`}
                  aria-expanded={on}
                  aria-describedby={on ? tipId : undefined}
                  onClick={() => setOpen(i)}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(i)}
                  onPointerLeave={(e) => e.pointerType === "mouse" && setOpen((o) => (o === i ? null : o))}
                  onFocus={() => setOpen(i)}
                  onBlur={() => setOpen((o) => (o === i ? null : o))}
                >
                  <span className="ks-art" style={{ height: ART_H }}>
                    <Fx html={artOf(x!.art, x!.tier)} box={box} height={ART_H} width={Math.round((ART_H * KEEP_BOX.w) / KEEP_BOX.h)} />
                    {seal && typeof w.score === "number" && (
                      <span className={`ks-score${sealFaceLight(x!.tier) ? " ks-score-dark" : ""}`} style={{ top: `${SEAL_CENTER_Y * 100}%` }} aria-hidden>
                        {w.score}
                      </span>
                    )}
                  </span>
                  <span className="ks-label">{w.faint ? (x!.faintName ?? x!.label) : x!.label}</span>
                </button>
                {on && (
                  <span id={tipId} role="tooltip" className="ks-tip">
                    <strong>{t!.name}</strong>
                    <span>{t!.body}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** A member's card in Fractionals: "<n> referrals" and their keepsakes. Nothing when they have none. */
export function CardShelf({ shelf }: { shelf: { items: KeepsakeWire[]; referrals: number } | undefined }) {
  if (!shelf || (!shelf.items.length && !shelf.referrals)) return null;
  return (
    <div className="ks-card">
      {shelf.referrals > 0 && <p className="ks-refs">{shelf.referrals === 1 ? "1 referral" : `${shelf.referrals} referrals`}</p>}
      {shelf.items.length > 0 && (
        <>
          <h3 className="ks-h">Keepsakes</h3>
          <Shelf items={shelf.items} />
        </>
      )}
    </div>
  );
}

/** Your own shelf: every keepsake, the faint ones still ahead, and the row of referral crystals. */
export function OwnShelf({ shelf }: { shelf: OwnShelfWire }) {
  return (
    <div className="ks-own">
      <Shelf items={shelf.items} label="Your keepsakes" />
      <h3 className="ks-h">Referral crystals</h3>
      <Shelf items={shelf.crystals} label="Referral crystals" />
    </div>
  );
}
