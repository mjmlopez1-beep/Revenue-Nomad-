"use client";
/** The case study as a picture: the page a buyer opens, drawn at its computer size and scaled to the box it is in. */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Paper } from "../../../../../c/Paper";
import type { PaperDoc } from "@/lib/cases/paper";

export function Shot({ d, h, only = 1, cls = "", label }: { d: PaperDoc; /** Its height next to its width: 1 is a square. Left out, the whole page. */ h?: number; only?: 1 | 2; cls?: string; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const go = () => setW(el.clientWidth);
    go();
    const o = new ResizeObserver(go);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return (
    <div ref={ref} className={`cst-shot ${cls}`} style={h ? ({ aspectRatio: `1 / ${h}` } as CSSProperties) : undefined} role="img" aria-label={label ?? `The case study: ${d.head}`}>
      <div inert style={{ width: 816, zoom: w ? w / 816 : 0.3, visibility: w ? undefined : "hidden" } as CSSProperties}>
        <Paper d={d} only={only} />
      </div>
    </div>
  );
}
