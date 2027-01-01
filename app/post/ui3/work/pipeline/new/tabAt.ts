"use client";

/**
 * Deals or Money, for the two lines under Pipeline in the menu (RN_BI): which one shows, and a tap on one of them. Pipeline
 * itself (Pipe2.tsx) keeps its tab and says it here; the menu asks for one, and Pipeline opens it when it is there.
 */
import { useSyncExternalStore } from "react";

export type Half = "deals" | "money";
let at: Half | null = null;
let asked: Half | null = null;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
export const onHalf = (f: () => void) => (subs.add(f), () => void subs.delete(f));

/** Pipeline says which half is open. Null: Pipeline is not open. */
export const nowAt = (k: Half | null): void => {
  if (at !== k) (at = k), tell();
};
export const askHalf = (k: Half): void => ((asked = k), tell());
/** Money at one client: a name picked in the top search. */
let client: string | null = null;
export const askClient = (id: string): void => ((client = id), askHalf("money"));
export const takeClient = (): string | null => {
  const id = client;
  client = null;
  return id;
};
/** What the menu asked for, once. */
export const takeHalf = (): Half | null => {
  const k = asked;
  asked = null;
  return k;
};
export const useHalf = (): Half | null => useSyncExternalStore(onHalf, () => at, () => null);
