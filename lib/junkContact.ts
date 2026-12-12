/**
 * A contact from a member's own import that reads as made up, not a person: a test or demo row, a sample from a
 * template, a placeholder. Pure, no imports, so the server and the app read the same rule.
 *
 * Merlin never refuses the member's own import: such a person stays theirs, as someone they know there. Merlin only
 * never pays for them and never offers to add them to the shared record (owner, outside test 2026-12-12: imported
 * people named Testcontact at example.com were offered "+5 credits, Add them to Merlin").
 *
 * Made up when any of these holds:
 *  - a word of the name is a placeholder word ("Test", "Demo", "Sample", "Placeholder", "Fake", "Dummy", "Example",
 *    "Lorem", "Ipsum") or one with "contact", "user", "person", "lead" or "account" after it ("Testcontact");
 *  - the email is at example.com, example.org, example.net or test.com, or under .test or .invalid;
 *  - the phone is a 555-01xx number (kept for fiction in North America: 555-0100 to 555-0199).
 */

const PLACEHOLDER_WORDS = new Set(["test", "demo", "sample", "placeholder", "fake", "dummy", "example", "lorem", "ipsum", "asdf", "qwerty"]);
const PLACEHOLDER_STEM = /^(test|demo|sample|placeholder|fake|dummy|example)(contact|user|person|lead|account|name|member)s?\d*$/;
const EXAMPLE_DOMAIN = /(^|\.)(example\.(com|org|net)|test\.com)$|\.(test|invalid)$/;

/** Why the contact reads as made up ("name", "email", "phone"), else null. */
export function junkContactWhy(c: { name?: string | null; email?: string | null; phone?: string | null }): "name" | "email" | "phone" | null {
  const words = String(c.name ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (words.some((w) => PLACEHOLDER_WORDS.has(w) || PLACEHOLDER_STEM.test(w))) return "name";
  const email = String(c.email ?? "").trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at > 0 && EXAMPLE_DOMAIN.test(email.slice(at + 1))) return "email";
  const digits = String(c.phone ?? "").replace(/\D/g, "");
  if (/55501\d\d$/.test(digits) && digits.length >= 10) return "phone";
  return null;
}

/** True when the contact reads as made up (junkContactWhy). */
export const junkContact = (c: { name?: string | null; email?: string | null; phone?: string | null }): boolean => junkContactWhy(c) !== null;
