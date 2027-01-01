"use client";

/**
 * A company's mark on the new Pipeline page, Money included: its own logo, or one white letter on a color of its own. The color
 * is picked by the name, so a client is the same tile on a card, in a table and on the board. A company the member can't name
 * yet keeps its lock.
 *
 *   s         how wide it is, in px (26 in a row of small ones, 42 on a card)
 *   --ring    set on the box around tiles that overlap ("0 0 0 2px #fff"), so each one stands by itself
 */
import type { CSSProperties } from "react";
import { LOCKED } from "@/lib/moneyWords";
import type { CoInfo } from "../../model";
import { CompanyLogo } from "../../../ui/shared";
import { tileColor } from "./tileColor";
import "./coTile.css";

export { tileColor };

const letterSize = (s: number) => (s < 28 ? 12 : s < 36 ? 14 : s < 42 ? 16 : s < 56 ? 18 : 20);

/** `i`: the company on Merlin. Without one, its `name`, with its `site` (or its `id`) for the logo. `bySite`: the member named it themselves. */
export function CoTile({ i, id, name, site, s = 42, bySite }: { bySite?: boolean; i?: CoInfo | null; id?: string | null; name?: string | null; site?: string | null; s?: number }) {
  const locked = i ? !!i.c.hidden && !i.c.shownName : name === LOCKED;
  const who = locked ? LOCKED : ((i?.c.hidden ? i.c.shownName : i?.c.name) ?? name)?.trim() || "?";
  const tint = { background: tileColor(who, s), color: "#fff" };
  const letter = who === "?" ? "?" : (who.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase();
  return (
    <span
      className={`m-logo co-tile${locked ? " locked" : ""}`}
      data-initials={locked ? undefined : letter}
      style={{ "--s": `${s}px`, "--fs": `var(--m-fs-${letterSize(s)})`, "--mt-bg": tint.background, "--mt-fg": tint.color, borderRadius: Math.round(s * 0.26) } as CSSProperties}
      aria-hidden="true"
    >
      {who === "?" ? (
        <span className="logo" style={{ ...tint, borderColor: "transparent" }}>
          ?
        </span>
      ) : (
        <CompanyLogo name={who} domain={i ? i.domain : (site ?? null)} hidden={locked} seed={i?.c.id ?? id ?? who} letters={1} tint={tint} bySite={bySite} />
      )}
    </span>
  );
}
