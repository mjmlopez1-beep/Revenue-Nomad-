/**
 * For suites run a second time with RENEWED=1 (scripts/test-renewed-link.mts): every seed member has a new sign-in link
 * (State.tokens, "Sign out on other devices"), and the seed's own opens nothing. What Merlin does for them on its own (an
 * alert, a workflow, a call that ended) must work the same, and every link it sends them must sign them in.
 */
export const RENEWED = process.env.RENEWED === "1";
/** The token a member signs in with. */
export const tokNow = (seedToken: string): string => (RENEWED ? `${seedToken}-renewed` : seedToken);
/** State.tokens for these members: nothing when no link was renewed. */
export const renewedTokens = (members: { id: string; token: string }[]): { tokens?: Record<string, string> } =>
  RENEWED ? { tokens: Object.fromEntries(members.map((m) => [m.id, tokNow(m.token)])) } : {};

/** What the suite sent, as its fake network saw it. */
export const sent: string[] = [];
/** Every signed link (/api/go) in what was sent. */
export const signedLinks = (sent: string): string[] => [...new Set((sent.replace(/&amp;/g, "&").match(/https?:\/\/[^\s"'<>)\\]+\/api\/go\?[^\s"'<>)\\]+/g) ?? []))];

/** Opens each link in a browser that is signed out: those that don't sign in the member they were made for. */
export async function deadLinks(links: string[]): Promise<string[]> {
  const T = await import("../lib/table");
  const { emailLanding } = await import("../lib/emailIn");
  const { redeemLink } = await import("../lib/signin");
  const bad: string[] = [];
  for (const u of links) {
    const q = new URL(u).searchParams;
    const land = await emailLanding({ m: q.get("m"), x: q.get("x"), t: q.get("t"), to: q.get("to") }, null);
    const k = land ? new URL(land, "https://post.example.com").searchParams.get("k") : null;
    const who = k ? await redeemLink(k) : null;
    const opens = who ? await T.memberForToken(who.token) : null;
    if (!opens || T.tableInternals.pubId(opens.id) !== q.get("m")) bad.push(`${q.get("to")}: ${land}`);
  }
  return bad;
}
