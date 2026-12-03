/**
 * The logo for a header: the new brand's mark and lowercase wordmark when the member has the new
 * brand (Me.skin, lib/skin.ts), else today's lockup. One place, so set-up and the app never disagree.
 */
import { Logo } from "./Logo";
import "./brandMark.css";

export function BrandMark({ skin, height = 28 }: { skin?: boolean; height?: number }) {
  if (!skin) return <Logo height={height} />;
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
 * The logo on the new design's dark sidebar and phone bar, for the loading frame (app/Root.tsx Skeleton),
 * so it shows the mark the app then draws (ui3/Shell.tsx): the new brand's mark and "merlin" when the
 * member has the new brand, else the new design's own mark and "Merlin". Never the old lockup on a dark
 * ground (owner audit 2026-12-03).
 */
export function NavMark({ skin, height = 28 }: { skin?: boolean; height?: number }) {
  const mark = Math.round(height * 0.86);
  return (
    <span className="bm bm-nav" aria-label="Merlin" style={{ fontSize: height }}>
      {skin ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/brand/skin/mark-on-dark.svg" alt="" width={mark} height={mark} />
      ) : (
        <svg viewBox="0 0 32 32" width={mark} height={mark} aria-hidden>
          <path fill="#f6f2e8" d="M16 3c-1.1 0-2 .9-2 2v1.3C11.9 13 8 19.2 3.5 23.6a1.6 1.6 0 1 0 2.2 2.3C10 21.7 13.6 16 16 9.8c2.4 6.2 6 11.9 10.3 16.1a1.6 1.6 0 1 0 2.2-2.3C24 19.2 20.1 13 18 6.3V5c0-1.1-.9-2-2-2z" />
          <circle cx="16" cy="25.5" r="3.3" fill="#f6f2e8" />
        </svg>
      )}
      <span className={skin ? "bm-word bm-word-dark" : "bm-word-u3"} aria-hidden>
        {skin ? "merlin" : "Merlin"}
      </span>
    </span>
  );
}
