"use client";
/** A public page as its readers will see it on a computer, drawn by the server and scaled to the box it is in. A picture: nothing in it can be pressed, and no script runs. */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import * as api from "./api";

const WIDE = 1280;
export function Look({ ask, h, label }: { ask: Parameters<typeof api.preview>[0]; /** Its height next to its width. Left out, the whole page. */ h?: number; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [w, setW] = useState(0);
  const [tall, setTall] = useState(0);
  const [p, setP] = useState<{ css: string; body: string } | null>(null);
  const [err, setErr] = useState("");
  const key = JSON.stringify(ask);
  useEffect(() => {
    let on = true;
    const t = window.setTimeout(async () => {
      const r = await api.preview(JSON.parse(key));
      if (!on) return;
      if (api.failed(r)) return setErr(r.error);
      setErr("");
      setP(r);
    }, 120);
    return () => ((on = false), window.clearTimeout(t));
  }, [key]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setW(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const k = w / WIDE;
  const size = () => setTall(frame.current?.contentDocument?.documentElement.scrollHeight ?? 0);
  const loaded = () => {
    size();
    void frame.current?.contentDocument?.fonts?.ready.then(size);
  };
  return (
    <div ref={box} className="prf-look" role="img" aria-label={label} aria-busy={!p && !err} style={{ height: h ? w * h : tall ? tall * k : w * 1.3 } as CSSProperties} data-look-page>
      {err ? <p className="cst-err">{err}</p> : null}
      {p && w ? (
        <iframe ref={frame} inert tabIndex={-1} title={label} sandbox="allow-same-origin" onLoad={loaded} srcDoc={`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><style>html,body{margin:0;overflow:hidden}${p.css}</style></head><body>${p.body}</body></html>`} style={{ width: WIDE, height: Math.max(tall, h ? (w * h) / k : 900), transform: `scale(${k})` }} />
      ) : null}
    </div>
  );
}
