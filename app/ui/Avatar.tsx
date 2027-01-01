"use client";
/**
 * A person's picture, the one component every person and member circle uses: their headshot or
 * their company's logo where they chose one and the viewer may see it (`pic.src`), else the Nomad
 * variant for them (lib/avatar.ts), picked from a stable id. No initials are drawn: the name is
 * shown beside it. The initials are its accessible label.
 *
 * It takes the place's own class and size (`className`, `style`), so a circle keeps the layout it
 * had. `hid`: the person's name is hidden from the viewer: a lock, never a picture, never a variant
 * tied to who they are.
 */
import { useState, type CSSProperties, type ReactNode } from "react";
import { avatarDrawing, avatarIndex, avIndexOk, type Pic } from "@/lib/avatar";
import { initials } from "@/lib/initials";

export function NomadSvg({ n, px }: { n: number; px: number }) {
  const d = avatarDrawing(n, px);
  return (
    <svg className="av-art" viewBox={d.viewBox} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" focusable="false" aria-hidden="true">
      {d.pieces.map((p, i) =>
        p.circle ? <circle key={i} cx={p.circle.cx} cy={p.circle.cy} r={p.circle.r} fill={p.fill} stroke={p.fill} strokeWidth={0.7} /> : <path key={i} d={p.d} fill={p.fill} stroke={p.fill} strokeWidth={0.7} strokeLinejoin="round" />,
      )}
    </svg>
  );
}

function Lock() {
  return (
    <svg viewBox="0 0 24 24" width="46%" height="46%" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export interface AvatarProps {
  /** The person's name: the label (as initials). */
  name: string;
  /** A stable id for the variant (a member's or person's id); the name when there is none. */
  id?: string | null;
  /** Their picture as the server gives it. Its `n` wins over `id`. */
  pic?: Pic | null;
  /** The size in pixels: it sets --s on the circle, and the crop (below 40 the face fills it and the detail is left out). Left out: the place's stylesheet sizes it, and `px` gives the crop. */
  s?: number;
  /** The drawn size for the crop when `s` is left out. */
  px?: number;
  /** The name is hidden from the viewer. */
  hid?: boolean;
  className?: string;
  style?: CSSProperties;
  /** A label other than the initials (an empty string hides it from assistive technology). */
  label?: string;
  children?: ReactNode;
}

export function Avatar({ name, id, pic, s, px = s ?? 40, hid, className = "", style, label, children }: AvatarProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const cls = `av${className ? ` ${className}` : ""}`;
  const st = (s === undefined ? style : { "--s": `${s}px`, ...style }) as CSSProperties | undefined;
  if (hid)
    return (
      <span className={`${cls} hid av-hid`} style={st} aria-hidden="true">
        <Lock />
      </span>
    );
  const n = pic && avIndexOk(pic.n) ? pic.n : avatarIndex(id || name || "?");
  const src = pic?.src && failed !== pic.src ? pic.src : null;
  const aria = label ?? initials(name || "?");
  const a11y = aria ? { role: "img" as const, "aria-label": aria } : { "aria-hidden": true as const };
  return (
    <span className={`${cls}${src ? ` av-pic${pic?.logo ? " av-logo" : ""}` : ""}`} style={st} {...a11y}>
      <NomadSvg n={n} px={px} />
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="av-img" src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} />
      ) : null}
      {children}
    </span>
  );
}
