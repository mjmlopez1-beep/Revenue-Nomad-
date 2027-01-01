"use client";

/**
 * The companies the member typed themselves (lib/ownNames.ts), for their own top search (owner, Dec 30, 2026): a client added in
 * Money or a case study's client is found the moment it is there, and the search never offers to add it. Read when the box is
 * used, and again after a tap that names a client.
 */
import { useEffect, useSyncExternalStore } from "react";
import { fold, searchWords } from "../model";
import { forgetFound } from "../../ui/find";

export interface OwnName {
  name: string;
  site?: string;
  company?: string;
  client?: string;
  case?: string;
  deal?: string;
}
const STALE_MS = 3_000;
let list: OwnName[] | null = null;
let at = 0;
let stale = true;
let going: Promise<void> | null = null;
/** It never answered: nothing waits for it. */
let missed = false;
const subs = new Set<() => void>();
const sub = (f: () => void) => (subs.add(f), () => void subs.delete(f));

async function read(): Promise<void> {
  stale = false;
  try {
    const r = await fetch("/api/table/own", { cache: "no-store" });
    const j = (await r.json().catch(() => null)) as { names?: OwnName[] } | null;
    if (r.ok && Array.isArray(j?.names)) (list = j.names), (at = Date.now());
    missed = !r.ok;
  } catch {
    missed = true;
  }
}
export function loadOwn(force = false): Promise<void> {
  if (going) return force ? going.then(() => loadOwn(true)) : going;
  if (!force && list && !stale && Date.now() - at < STALE_MS) return Promise.resolve();
  going = read().finally(() => ((going = null), subs.forEach((f) => f())));
  return going;
}
/** A tap named a client: the search has it from here on. */
export function ownChanged(): void {
  stale = true;
  forgetFound();
  void loadOwn(true);
}

/** `on`: something is typed in the box. `waits`: the first answer is still on its way. */
export function useOwnNames(on: boolean): { own: OwnName[]; waits: boolean } {
  const now = useSyncExternalStore(sub, () => list, () => null);
  useEffect(() => {
    if (on) void loadOwn();
  }, [on]);
  return { own: now ?? NONE, waits: on && !now && !missed };
}
const NONE: OwnName[] = [];

/** Those that match what was typed: every word starts a word of the name or its website. */
export function ownMatches(own: readonly OwnName[], q: string): OwnName[] {
  const toks = searchWords(q);
  if (!toks.length) return [];
  const starts = (h: string, w: string) => h.split(/[^\p{L}\p{N}.]+|(?<=\s)/u).some((x) => x.startsWith(w)) || h.startsWith(w);
  const seen = new Set<string>();
  return own.filter((o) => {
    const h = fold(`${o.name} ${o.site ?? ""}`);
    const key = o.company ?? fold(o.name);
    return toks.every((w) => starts(h, w)) && !seen.has(key) && !!seen.add(key);
  });
}
/** Where it was typed, under its name. */
export const ownSub = (o: OwnName): string => (o.client ? "Your client in Money" : o.case ? "On your case study" : o.deal ? "In your pipeline" : "You added it");
