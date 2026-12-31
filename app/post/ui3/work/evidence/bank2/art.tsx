"use client";

/** Evidence Bank's pictures (RN_EVBANK), from the owner's approved drawings of Dec 31, 2026: the teal and the hill with the sun, the small marks, and one reader's picture. */
import type { ReactNode } from "react";
import { spark } from "../../../../session/art";
import { Logo } from "../../../warm2/bits";
import { Av } from "../../../parts";

export const Teal = ({ stars = true }: { stars?: boolean }) => (
  <svg className="evb-ld" viewBox="0 0 580 280" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="580" height="280" fill="#1d6a7a" />
    <circle cx="330" cy="150" r="240" fill="#22727f" />
    <circle cx="330" cy="150" r="165" fill="#2b7d8b" />
    <circle cx="330" cy="150" r="96" fill="#3b8d9a" />
    {stars ? [spark(52, 58, 13), spark(530, 52, 9, "#f8d27c"), spark(78, 222, 8, "#c9f24d"), spark(520, 226, 12)] : null}
  </svg>
);
export const Hill = () => (
  <svg className="evb-ld" viewBox="0 0 1080 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="1080" height="420" fill="#24503a" />
    <circle cx="960" cy="70" r="330" fill="#2b5a43" />
    <circle cx="960" cy="70" r="215" fill="#356b50" />
    <circle cx="960" cy="60" r="100" fill="#f2b63a" />
    <circle cx="960" cy="60" r="72" fill="#f8d27c" />
    {spark(690, 50, 11)}
    {spark(790, 62, 7, "#f8d27c")}
    <path d="M0 330c200-70 400-30 600 0s330-10 480-70v160H0Z" fill="#183f2e" />
    <path d="M0 390c220-34 460-14 700 0s260 0 380-20v60H0Z" fill="#0f2c21" />
  </svg>
);
/** The page joined to each company by a lime line. */
export const Lines = ({ n }: { n: number }) => {
  const ys = n === 1 ? [140] : n === 2 ? [95, 185] : [50, 140, 230];
  return (
    <svg className="evb-ld" viewBox="0 0 580 280" preserveAspectRatio="none" aria-hidden="true">
      {ys.map((y) => (
        <path key={y} d={`M240 140C300 140 310 ${y} 372 ${y}`} fill="none" stroke="#c9f24d" strokeWidth="4" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
};
const box = (kids: ReactNode, s = 52) => (
  <svg width={s} height={s} viewBox="0 0 48 48" aria-hidden="true">
    {kids}
  </svg>
);
export const DocMark = () =>
  box(
    <>
      <rect x="8" y="4" width="32" height="40" rx="6" fill="#fff" />
      <path d="M16 15h16M16 23h16M16 31h9" stroke="#0b1d18" strokeWidth="3" strokeLinecap="round" />
    </>,
  );
export const StarMark = () =>
  box(
    <>
      <rect x="4" y="8" width="40" height="28" rx="8" fill="#fff" />
      <path d="M14 36v8l9-8z" fill="#fff" />
      <path d="m24 13 2.8 6 6.6.7-5 4.4 1.5 6.5L24 27.2l-5.9 3.4 1.5-6.5-5-4.4 6.6-.7z" fill="#f2b63a" />
    </>,
  );
export const WebMark = () =>
  box(
    <>
      <rect x="4" y="8" width="40" height="32" rx="7" fill="#fff" />
      <path d="M4 18V15a7 7 0 0 1 7-7h26a7 7 0 0 1 7 7v3z" fill="#1d6a7a" />
      <rect x="11" y="24" width="11" height="10" rx="2.5" fill="#c9f24d" />
      <path d="M27 26h10M27 32h7" stroke="#0b1d18" strokeWidth="2.6" strokeLinecap="round" />
    </>,
    48,
  );
export const LinkMark = ({ s = 48 }: { s?: number }) =>
  box(
    <>
      <rect width="48" height="48" rx="13" fill="#fff" />
      <g transform="translate(12 12)" fill="none" stroke="#0b1d18" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3A4.5 4.5 0 0 0 13 4.6l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3A4.5 4.5 0 0 0 11 19.4l1-1" />
      </g>
    </>,
    s,
  );
export const PipeMark = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.5" y="4" width="4.5" height="16" rx="1.2" />
    <rect x="9.8" y="4" width="4.5" height="11" rx="1.2" />
    <rect x="16" y="4" width="4.5" height="7" rx="1.2" />
  </svg>
);
export const Tick = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="11" fill="#c9f24d" />
    <path d="m7.5 12.3 3 3 6-6.3" fill="none" stroke="#0b1d18" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export type Co = { id: string | null; name: string } | null;
export const CoPic = ({ co, s = 52 }: { co: Co; s?: number }) => <Logo co={{ id: co?.id ?? co?.name ?? "locked", name: co?.name || null, site: null }} s={s} />;
/** Someone with their company's mark on them. Without a name, the company alone. */
export function Who({ name, co, s = 52 }: { name: string | null; co: Co; s?: number }) {
  if (!name) return <CoPic co={co} s={s} />;
  return (
    <span className="evb-wh" style={{ width: s, height: s }}>
      <Av name={name} s={s} />
      {co?.name ? (
        <span className="evb-cob" aria-hidden="true">
          <CoPic co={co} s={Math.round(s * 0.5)} />
        </span>
      ) : null}
    </span>
  );
}
