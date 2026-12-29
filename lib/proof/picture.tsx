/** @jsxRuntime automatic */
/** @jsxImportSource react */
/* eslint-disable @next/next/no-img-element */
/** The picture a shared link shows (1200 by 630): the headline over its first number before and after. The same facts as the page, from the same document. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import type { ReactElement } from "react";
import { wideOf, type Own, type SeamDoc } from "./seam";

const font = (f: string) => readFileSync(path.join(process.cwd(), "public", "fonts", "case", f));
let fonts: { name: string; data: Buffer; weight: 500 | 700 | 800; style: "normal" }[] | null = null;
const F = () => (fonts ??= [{ name: "J", data: font("CaseJakarta-Medium.ttf"), weight: 500, style: "normal" }, { name: "J", data: font("CaseJakarta-Bold.ttf"), weight: 700, style: "normal" }, { name: "J", data: font("CaseJakarta-ExtraBold.ttf"), weight: 800, style: "normal" }]);
const draw = async (x: ReactElement) => new Uint8Array(await new ImageResponse(x, { width: 1200, height: 630, fonts: F() }).arrayBuffer());

function Brand({ o, dark }: { o: Own; dark?: boolean }) {
  const m = o.company ? (dark ? o.company.dark : o.company.logo) : null;
  return (
    <div style={{ display: "flex", alignItems: "center", fontSize: 26, fontWeight: 700, color: dark ? o.colors.onC : o.colors.c }}>
      {m ? <img src={m.src} alt="" height={38} style={{ marginRight: m.wide ? 0 : 12 }} /> : null}
      {m?.wide ? "" : (o.company?.name ?? o.me.name)}
    </div>
  );
}
const headSize = (t: string, most: number) => (t.length > 90 ? 44 : t.length > 60 ? 54 : most);

export function drawPicture(d: SeamDoc): Promise<Uint8Array> {
  const r = d.rows[0];
  const size = (v: string) => Math.min(150, Math.floor(490 / Math.max(wideOf(v), 1.5)));
  const side = (v: string, k: string, was: boolean) => (
    <div style={{ display: "flex", flexDirection: "column", width: 600, height: 280, justifyContent: "center", padding: "0 48px", alignItems: was ? "flex-end" : "flex-start", background: was ? d.ink.dim : d.ink.bar, color: was ? d.ink.dimNum : d.ink.onBar }}>
      <div style={{ display: "flex", fontSize: size(v), fontWeight: 800, letterSpacing: "-0.05em", lineHeight: 1 }}>{v}</div>
      <div style={{ display: "flex", fontSize: 25, fontWeight: 700, marginTop: 14, textAlign: was ? "right" : "left" }}>{k}</div>
    </div>
  );
  const words = (v: string, was: boolean) => (
    <div style={{ display: "flex", width: 600, height: 280, alignItems: "center", padding: "0 48px", justifyContent: was ? "flex-end" : "flex-start", textAlign: was ? "right" : "left", background: was ? d.ink.pale : d.ink.deep, color: was ? d.ink.dimInk : "#ffffff", fontSize: 42, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.1 }}>{v}</div>
  );
  const when = (k: string, at: string) => (/^(Before|After)$/.test(at) ? `${k}, ${at.toLowerCase()}` : `${k}, ${at}`);
  return draw(
    <div style={{ display: "flex", flexDirection: "column", width: 1200, height: 630, background: "#ffffff", fontFamily: "J", color: d.ink.ink }}>
      <div style={{ display: "flex", flexDirection: "column", padding: "44px 56px 0", height: r || d.words ? 350 : 630 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 26, fontWeight: 700 }}>
            {d.logo && /^data:image\/(png|jpeg)/.test(d.logo) ? <img src={d.logo} alt="" height={36} style={{ marginRight: 12 }} /> : null}
            {d.client.length > 40 ? `${d.client.slice(0, 38).trim()}…` : d.client}
          </div>
          <Brand o={d} />
        </div>
        <div style={{ display: "flex", fontSize: headSize(d.head, 70), fontWeight: 800, letterSpacing: "-0.045em", lineHeight: 1.03, marginTop: 34, maxWidth: 1020 }}>{d.head}</div>
      </div>
      {r ? (
        <div style={{ display: "flex" }}>
          {r.before ? side(r.before, when(r.k, r.bd ?? d.from), true) : <div style={{ display: "flex", width: 600, height: 280, background: d.ink.pale }} />}
          {side(r.after, r.before ? when(r.k, r.ad ?? d.to) : r.k, false)}
        </div>
      ) : d.words ? (
        <div style={{ display: "flex" }}>
          {words(d.words[0], true)}
          {words(d.words[1], false)}
        </div>
      ) : null}
    </div>,
  );
}
export function drawHomePicture(d: Own & { head: string }): Promise<Uint8Array> {
  return draw(
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 1200, height: 630, padding: 64, background: d.colors.c, color: d.colors.onC, fontFamily: "J" }}>
      <Brand o={d} dark />
      <div style={{ display: "flex", fontSize: headSize(d.head, 84), fontWeight: 800, letterSpacing: "-0.045em", lineHeight: 1.03, maxWidth: 1000 }}>{d.head}</div>
      <div style={{ display: "flex", fontSize: 28, fontWeight: 700 }}>{[d.me.name, d.me.title].filter(Boolean).join(", ")}</div>
    </div>,
  );
}
