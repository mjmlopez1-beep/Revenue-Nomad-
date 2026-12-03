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
