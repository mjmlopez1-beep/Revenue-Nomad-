/**
 * A Revenue Nomad badge: the level and the score, always both as their Operator Lookup API gave them, together (its guide:
 * use the returned score and badge together). The level is never worked out from the score, and with either one missing, or
 * a level not named here, there is no badge. Drawn by app/post/rnlink/RnBadge.tsx, Revenue Nomad's own seal.
 */
export const BADGE_LEVELS = ["Verified", "Proven", "Trusted", "Elite", "Apex"] as const;
export type BadgeLevel = (typeof BADGE_LEVELS)[number];
export interface RnBadgeOf {
  level: BadgeLevel;
  score: number;
}
export function badgeOf(badge: string | null | undefined, score: number | null | undefined): RnBadgeOf | null {
  const level = BADGE_LEVELS.find((l) => l.toLowerCase() === (badge ?? "").trim().toLowerCase());
  if (!level || typeof score !== "number" || !Number.isFinite(score) || score <= 0) return null;
  // Rounded for show as Revenue Nomad's own seal rounds it.
  return { level, score: Math.min(100, Math.round(score)) };
}
