import { createHash } from "crypto";

/**
 * Whose words they are: the same file sent twice is one draft. "a": Anthropic read it too, "r": Merlin's rules alone, "c": sent
 * by Claude or ChatGPT. Only the words count, never the file's name, and they can't be read back from it.
 */
export const keyOf = (by: "a" | "r" | "c", words: string): string => by + createHash("sha256").update(words.replace(/[^\S\n]+/g, " ").trim()).digest("hex").slice(0, 24);
