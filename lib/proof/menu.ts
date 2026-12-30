/**
 * The member's own website menu, on the pages Merlin hosts for them: a buyer who came from it finds the same links, and Case studies is
 * the page they are on. Read from their homepage once, checked by them, and shown only after "Save the menu". Pure.
 */
import { LINK_WORDS } from "../site/menuScript";

export interface MenuLink {
  t: string;
  u: string;
  on: boolean;
}
export const MENU_LIMITS = { links: 8, words: 24, url: 300 } as const;
/** Where Case studies goes among them: before a Contact at the end, as Merlin's own link on the website does before its button. */
export const oursAt = (on: readonly Pick<MenuLink, "t">[]): number => on.length - (/^(contact|talk|book|call|get in touch|get started|let.s talk)/i.test(on[on.length - 1]?.t ?? "") ? 1 : 0);

const line = (x: unknown, n: number) => [...String(x ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim()].slice(0, n).join("");
/** A link they typed or Merlin read, or null: words, and a web address of any website. */
export function linkOf(x: unknown): MenuLink | null {
  const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const t = line(r.t, MENU_LIMITS.words);
  const raw = line(r.u, MENU_LIMITS.url);
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    return t && /^https?:$/.test(u.protocol) && /\.[a-z]{2,}$/i.test(u.hostname) && !u.username && !u.password ? { t, u: u.href, on: r.on !== false } : null;
  } catch {
    return null;
  }
}
export const isOurs = (t: string) => t.trim().toLowerCase() === LINK_WORDS.toLowerCase();
