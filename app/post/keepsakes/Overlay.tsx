"use client";

/**
 * The first-earn overlay (lib/keepsakes, RN_KEEPSAKES): the first time a member opens Merlin after
 * earning a keepsake, it pops up over the page. The art scales in with a glow and a few sparkles,
 * "You earned the Founder's Lantern", one line on what they did, and one button. Several new at
 * once come one after another, one tap each.
 *
 * Once per keepsake per member, on any device: the list is Me.keepsakes.fresh (lib/keepsakes/compute.ts
 * freshOf), and the button sends the keepsakeSeen setting, which marks it seen on the server and marks
 * the bell's line for it read. Keepsakes earned before keepsakes arrived never pop (the backfill).
 * With prefers-reduced-motion the pop is a plain fade (shelf.css).
 */
import { useEffect, useRef, useState } from "react";
import { Fx } from "../../ui/fractions/art";
import { KEEP_BOX, SEAL_CENTER_Y, keepsakeArt, sealFaceLight } from "../../ui/fractions/keepsakes";
import { overlayOf, wordsOf } from "@/lib/keepsakes/catalog";
import { useAppMaybe } from "../shell/pages";
import "./shelf.css";

const ART_H = 150;
const box = `${KEEP_BOX.x} ${KEEP_BOX.y} ${KEEP_BOX.w} ${KEEP_BOX.h}`;
/** The sparkles around the art: where each sits (percent of the stage) and when it twinkles. */
const SPARKS: { x: number; y: number; d: number; s: number }[] = [
  { x: 14, y: 22, d: 0.35, s: 1 },
  { x: 84, y: 16, d: 0.5, s: 0.8 },
  { x: 90, y: 64, d: 0.65, s: 1.1 },
  { x: 8, y: 70, d: 0.8, s: 0.7 },
  { x: 50, y: 2, d: 0.45, s: 0.9 },
];

export function KeepsakeOverlay() {
  const c = useAppMaybe();
  const [done, setDone] = useState<Set<string>>(() => new Set());
  const btn = useRef<HTMLButtonElement>(null);
  const fresh = (c?.me.keepsakes?.fresh ?? []).filter((w) => !done.has(w.k) && wordsOf(w.k, w.score));
  const w = fresh[0];
  useEffect(() => {
    if (w) btn.current?.focus();
  }, [w?.k]);
  if (!c || !w) return null;
  const x = wordsOf(w.k, w.score)!;
  const words = overlayOf(w)!;
  const close = () => {
    setDone((d) => new Set(d).add(w.k));
    void c.act({ type: "settings", keepsakeSeen: [w.k] }, { quiet: true, silentError: true });
  };
  const left = fresh.length - 1;
  return (
    <div className="ks-pop-back" onKeyDown={(e) => e.key === "Escape" && close()}>
      <div key={w.k} className="ks-pop" role="dialog" aria-modal="true" aria-labelledby="ks-pop-h" aria-describedby="ks-pop-line">
        <div className="ks-pop-stage" aria-hidden>
          <span className="ks-pop-glow" />
          {SPARKS.map((p, i) => (
            <span key={i} className="ks-pop-spark" style={{ left: `${p.x}%`, top: `${p.y}%`, animationDelay: `${p.d}s`, transform: `scale(${p.s})` }} />
          ))}
          <span className="ks-pop-art">
            <Fx html={keepsakeArt(x.art, x.tier)} box={box} height={ART_H} width={Math.round((ART_H * KEEP_BOX.w) / KEEP_BOX.h)} />
            {x.art === "seal" && typeof w.score === "number" && (
              <span className={`ks-score ks-pop-score${sealFaceLight(x.tier) ? " ks-score-dark" : ""}`} style={{ top: `${SEAL_CENTER_Y * 100}%` }}>
                {w.score}
              </span>
            )}
          </span>
        </div>
        <h2 id="ks-pop-h" className="ks-pop-h">
          {words.headline}
        </h2>
        <p id="ks-pop-line" className="ks-pop-line">
          {words.line}
        </p>
        <button ref={btn} type="button" className="btn btn-primary ks-pop-btn" onClick={close}>
          {left > 0 ? "Nice, next one" : "Nice"}
        </button>
      </div>
    </div>
  );
}
