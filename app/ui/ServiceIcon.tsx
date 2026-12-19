"use client";

/**
 * <ServiceIcon service="slack" />: the icon of a service Merlin connects to, wherever the page names
 * it (Settings / Connections, Agent access, Alerts, the landing page's Works with, Granola, Google
 * prompts, Warm paths' sources, the set-up's Who you know).
 *
 * A brand service's icon comes from our own GET /api/logo/svc/<key> (lib/serviceIcon.ts), which
 * reads it from that service's own website: the browser never asks a third-party icon service. Until
 * the icon has loaded, and whenever there is none (a 204, a blank or tiny image, an error), the
 * service's own glyph drawn here shows instead, so there is never a broken image. A webhook, a
 * contacts file, email and the bell have no brand: always their plain glyph, and no request.
 *
 * LinkedIn's icon is for signed-in pages only (the member's own export and connections file): public
 * pages never name LinkedIn.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import "./serviceIcon.css";
import { BrandLogo, type Brand } from "./BrandLogo";

/**
 * Brand services with a real logo kept in public/brands (owner, 2026-12-19: "Always use real favicons or logos"): drawn
 * from the static file, at once, with no request to a service's site and no glyph first. Only a service with no file
 * there yet (Cursor) still asks /api/logo/svc.
 */
const STATIC: Partial<Record<BrandService, Brand>> = { google: "google", slack: "slack", claude: "claude", "claude-code": "claude", chatgpt: "chatgpt", granola: "granola", linkedin: "linkedin", stripe: "stripe" };

/** The services with a brand icon: the keys lib/serviceIcon.ts SERVICE_SITES serves (scripts/test-service-icons.mts keeps them equal). */
export const BRAND_SERVICES = ["google", "slack", "claude", "claude-code", "chatgpt", "cursor", "granola", "linkedin", "stripe"] as const;
export type BrandService = (typeof BRAND_SERVICES)[number];
/** The plain ones: never a request. */
export type PlainService = "webhook" | "csv" | "email" | "bell";
export type Service = BrandService | PlainService;
const isBrand = (s: string): s is BrandService => (BRAND_SERVICES as readonly string[]).includes(s);

/** An icon address that answered with no icon this visit, and one that loaded: asked once a page load. */
const NONE = new Set<string>();
const LOADED = new Set<string>();

/** Google's four-color G (Google's own mark, drawn here). */
export function GoogleMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** Slack's own four-color mark, drawn here so it is always crisp and never waits on slack.com. */
export function SlackMark({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden focusable="false">
      <path fill="#E01E5A" d="M5.04 15.12a2.52 2.52 0 1 1-2.52-2.52h2.52v2.52Zm1.27 0a2.52 2.52 0 1 1 5.04 0v6.36a2.52 2.52 0 1 1-5.04 0v-6.36Z" />
      <path fill="#36C5F0" d="M8.83 5.04a2.52 2.52 0 1 1 2.52-2.52v2.52H8.83Zm0 1.27a2.52 2.52 0 1 1 0 5.04H2.52a2.52 2.52 0 1 1 0-5.04h6.31Z" />
      <path fill="#2EB67D" d="M18.96 8.83a2.52 2.52 0 1 1 2.52 2.52h-2.52V8.83Zm-1.27 0a2.52 2.52 0 1 1-5.04 0V2.52a2.52 2.52 0 1 1 5.04 0v6.31Z" />
      <path fill="#ECB22E" d="M15.17 18.96a2.52 2.52 0 1 1-2.52 2.52v-2.52h2.52Zm0-1.27a2.52 2.52 0 1 1 0-5.04h6.31a2.52 2.52 0 1 1 0 5.04h-6.31Z" />
    </svg>
  );
}
/** Brand services drawn here every time: no request, and no caller's stand-in glyph in their place. */
const DRAWN: ReadonlySet<BrandService> = new Set(["slack"]);

const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" } as const;
/** The plain glyphs: a webhook, a file, an envelope, a bell. */
const PLAIN: Record<PlainService, string> = {
  webhook: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  csv: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4",
  email: "M4 6h16v12H4zM4 7l8 6 8-6",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0",
};
/** A brand service's name, for its lettered tile when there is no icon. */
const LETTER: Record<BrandService, string> = { google: "G", slack: "S", claude: "C", "claude-code": "C", chatgpt: "G", cursor: "C", granola: "G", linkedin: "in", stripe: "S" };

function Glyph({ service, size }: { service: Service; size: number }) {
  if (service === "google") return <GoogleMark size={size} />;
  if (service === "slack") return <SlackMark size={size} />;
  if (!isBrand(service))
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
        <path d={PLAIN[service]} {...line} />
      </svg>
    );
  return (
    <span className="svc-letter" style={{ fontSize: [12, 14, 16, 20, 28, 40].reduce((a, b) => (Math.abs(b - size * 0.58) < Math.abs(a - size * 0.58) ? b : a)) }}>
      {LETTER[service]}
    </span>
  );
}

export function ServiceIcon(p: { service: Service; size?: number; /** Drawn in place of the built-in glyph while there is no icon. */ fallback?: ReactNode; className?: string }) {
  const brand = isBrand(p.service) ? STATIC[p.service] : undefined;
  if (brand)
    return (
      <span className={`svc-i svc-${p.service} svc-ok${p.className ? ` ${p.className}` : ""}`} style={{ width: p.size ?? 16, height: p.size ?? 16 }} aria-hidden>
        <BrandLogo brand={brand} size={p.size ?? 16} named />
      </span>
    );
  return <FetchedIcon {...p} />;
}

function FetchedIcon({ service, size = 16, fallback, className }: { service: Service; size?: number; fallback?: ReactNode; className?: string }) {
  const drawn = isBrand(service) && DRAWN.has(service);
  const src = isBrand(service) && !drawn ? `/api/logo/svc/${service}` : null;
  const [state, setState] = useState<"wait" | "ok" | "none">(() => (!src || NONE.has(src) ? "none" : LOADED.has(src) ? "ok" : "wait"));
  const img = useRef<HTMLImageElement>(null);
  const judge = (i: HTMLImageElement) => {
    if (!src) return;
    // A 204 (no icon), a blank or a tiny image: the glyph stays.
    if (i.naturalWidth >= 16) (LOADED.add(src), setState("ok"));
    else (NONE.add(src), setState("none"));
  };
  // An icon that loaded before the page came alive fires no load event: look once.
  useEffect(() => {
    const i = img.current;
    if (i?.complete) judge(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  return (
    <span className={`svc-i svc-${service} svc-${state}${className ? ` ${className}` : ""}`} style={{ width: size, height: size }} aria-hidden>
      {state !== "ok" && (drawn ? <Glyph service={service} size={size} /> : (fallback ?? <Glyph service={service} size={size} />))}
      {src && state !== "none" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={img} src={src} alt="" width={size} height={size} decoding="async" onLoad={(e) => judge(e.currentTarget)} onError={() => (NONE.add(src), setState("none"))} />
      )}
    </span>
  );
}
