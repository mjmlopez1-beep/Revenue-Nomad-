"use client";

/**
 * A company's look on a page (RN_P3_BRAND): what a finished PageBrand (lib/proposals/brand) looks like on screen. The client's
 * page wears it, and so do the editor's canvas and its Look panel, so all three show the same thing. Drawn from the page's own
 * payload alone, with no other request but the one or two font files it names.
 *
 *   lookClass, lookVars   for a page's root: the class ./look.css hangs on, and the theme's values as --k-*
 *   LookFonts             the @font-face rules of the fonts this look uses, from our own server
 *   Lockup                the logo at its size, with the company's name beside a mark, or the name alone
 */
import type { CSSProperties } from "react";
import { fontFaces } from "@/lib/proposals/brand/fonts";
import { themeVars } from "@/lib/proposals/brand/look";
import type { FontKey, PageBrand } from "@/lib/proposals/brand/types";
import "./look.css";

/** " k-look", with a leading space so it follows a class name; "" for a page with no look of its own. */
export const lookClass = (page: PageBrand | undefined): string => (page ? ` k-look${page.strip ? " k-strip" : ""}` : "");
export const lookVars = (page: PageBrand | undefined): CSSProperties => (page ? themeVars(page.theme) : {}) as CSSProperties;

/** The fonts a look uses. React puts the rules in the head once, however many places ask for them. */
export function LookFonts({ fonts }: { fonts: readonly FontKey[] }) {
  if (!fonts.length) return null;
  return (
    <style href={`k-fonts-${[...fonts].sort().join("-")}`} precedence="k-fonts">
      {fontFaces(fonts)}
    </style>
  );
}

/** The company as its page shows it. `k` draws it smaller or larger than it is on the page. */
export function Lockup({ page, k = 1 }: { page: Pick<PageBrand, "name" | "logo">; k?: number }) {
  const { logo, name } = page;
  return (
    <span className="k-lockup" style={{ "--k-w": `${logo ? logo.w * k : 0}px`, "--k-fs": `${20 * k}px` } as CSSProperties}>
      {logo ? <img src={logo.src} alt={logo.mark ? "" : name} width={logo.w} height={logo.h} /> : null}
      {!logo || logo.mark ? <b>{name}</b> : null}
    </span>
  );
}
