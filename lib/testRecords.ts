/**
 * Records someone made to try Merlin, kept away from real members. A conversation shows to a real
 * member only when nothing about it is a test: not the other side (a test member, or an account
 * named or addressed like one), not the company it is about ("Northwind Test Company"), and not
 * every message in it ("Hi Sam, this is a test"). A test member still sees its own.
 * Pure, relative imports only, so lib/table.ts and lib/messages.ts can both use it.
 */
import { isTestRecordName } from "./scan/clean";
import { looksLikeTestAccount } from "./peersCore";

/** "test", "Testing 123", "Hi Sam, this is a test", "Hey Sam! Just testing". */
const TEST_MESSAGE = /^\s*(?:(?:hi|hey|hello)\b[^.!?\n]{0,30}[,.!]?\s*)?(?:(?:this is|just)\s+(?:only\s+)?(?:a\s+|an\s+)?)?(?:test|testing)\b(?:\s+(?:message|msg|note|\d+))?[\s.!?]*$/i;

export const isTestMessage = (text: string): boolean => TEST_MESSAGE.test(text);

/** The seed is made up (the checks' seeds: every member at example.com), so example.com is no sign of a test account. */
export const madeUpMembers = (members: { email?: string | null }[]): boolean => members.length > 0 && members.every((m) => /@example\.com$/i.test(m.email ?? ""));

export interface ConversationTestFacts {
  /** The viewer is a test member: they see everything of their own. */
  viewerIsTest: boolean;
  viewer?: { name?: string | null; email?: string | null } | null;
  /** madeUpMembers of the seed. */
  madeUpSeed?: boolean;
  /** The other side is a test member (State.members[].test). */
  otherIsTest: boolean;
  other?: { name?: string | null; email?: string | null } | null;
  /** The company the conversation is about, by its stored name. */
  companyName?: string | null;
  messages: { text: string; removed?: boolean }[];
}

/** A conversation a real member never sees (see the file's note). */
export function isTestConversation(f: ConversationTestFacts): boolean {
  const madeUp = !!f.madeUpSeed;
  if (f.viewerIsTest || (f.viewer && looksLikeTestAccount(f.viewer, madeUp))) return false;
  if (f.otherIsTest) return true;
  if (f.other && looksLikeTestAccount(f.other, madeUp)) return true;
  if (f.companyName && isTestRecordName(f.companyName)) return true;
  const said = f.messages.filter((m) => !m.removed && m.text.trim());
  return said.length > 0 && said.every((m) => isTestMessage(m.text));
}
