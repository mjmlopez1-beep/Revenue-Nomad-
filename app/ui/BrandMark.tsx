/**
 * The logo for a header: the brand's mark and lowercase wordmark in Young Serif (docs/brand.md). One place, so set-up
 * and the app never disagree.
 */
import "./brandMark.css";

export function BrandMark({ height = 28 }: { height?: number }) {
  return (
    <span className="bm" aria-label="merlin" style={{ fontSize: Math.round(height * 0.93) }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/skin/mark.svg" alt="" width={height} height={height} />
      <span className="bm-word" aria-hidden>
        merlin
      </span>
    </span>
  );
}

/**
 * The logo on the design's dark sidebar and phone bar, for the loading frame (app/Root.tsx Skeleton), so it shows the
 * mark the app then draws (ui3/Shell.tsx): the brand's mark on dark and "merlin". Never the old lockup on a dark ground
 * (owner audit 2026-12-03).
 */
export function NavMark({ height = 28 }: { height?: number }) {
  const mark = Math.round(height * 0.86);
  return (
    <span className="bm bm-nav" aria-label="Merlin" style={{ fontSize: height }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/skin/mark-on-dark.svg" alt="" width={mark} height={mark} />
      <span className="bm-word bm-word-dark" aria-hidden>
        merlin
      </span>
    </span>
  );
}
