/**
 * A count on screen in its short form (lib/compactCount.ts): 1.2K, 12K, 1M. Past 999 the exact count
 * is the title, so nobody loses the real number. A button or badge around it carries the exact count in
 * its own label (fullCount).
 */
import type { CSSProperties } from "react";
import { compactCount, fullCount, isCompacted } from "@/lib/compactCount";

export function Num({ n, className, style }: { n: number; className?: string; style?: CSSProperties }) {
  if (!isCompacted(n))
    return (
      <span className={className} style={style}>
        {n}
      </span>
    );
  return (
    <span className={className} style={style} title={fullCount(n)} data-full={n}>
      {compactCount(n)}
    </span>
  );
}
