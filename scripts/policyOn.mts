/** Members who joined with Privacy 1.8 (lib/policy/agree.ts covered), for a suite's made-up world: `s` is a draft state. Everyone else in it joined before. */
export function joinedWith18(s: unknown, ids: Iterable<string>, at = "2026-12-23T15:00:00.000Z", v = "1.8"): void {
  const g = ((s as { grow?: Record<string, unknown> }).grow ??= { cap: {}, invites: [], pairs: [], noMail: [], noInvite: [], offer: {}, swept: {}, mapSeen: {} });
  const agreed = (g.agreed ??= {}) as Record<string, unknown>;
  const net = (s as { network?: Record<string, { google?: { connectedAt?: string }; gmail?: { connectedAt?: string } }> }).network ?? {};
  for (const id of ids) agreed[id] = { v, at, how: "join", google: [net[id]?.google?.connectedAt, net[id]?.gmail?.connectedAt].filter(Boolean).map((link) => ({ link, at })) };
}
/** Every member of a seed and a state. */
export const everyone = (seed: { members: { id: string }[] }, s: unknown): string[] => [...seed.members, ...((s as { members?: { id: string }[] }).members ?? [])].map((m) => m.id);
/** `grow` for a suite that writes its state to disk: these members joined with Privacy 1.8. */
export function growJoined(ids: Iterable<string>, more: Record<string, unknown> = {}): Record<string, unknown> {
  const s = { ...more } as { grow?: Record<string, unknown> };
  joinedWith18(s, ids);
  return s.grow!;
}
/** The day Privacy 1.13 was released, and members who joined with it: Google Drive is for them before January 1, 2027 (lib/gdrive/who.ts). */
export const joinedWith113 = (s: unknown, ids: Iterable<string>): void => joinedWith18(s, ids, "2026-12-29T15:00:00.000Z", "1.13");
