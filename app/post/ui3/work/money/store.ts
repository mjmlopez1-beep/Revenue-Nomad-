"use client";

/**
 * Money in the page: read once from GET /api/money, and every tap shown at once.
 *
 * A tap is worked out here by the same code the server runs (lib/moneyBook.ts applyMoney, then lib/moneyPage.ts moneyPage), so
 * the page has the new numbers before the request has left. The server's own page then takes its place. A tap it refuses, or one
 * that never arrived, is taken off again and its sentence is shown. Taps are sent one after another, so a quick second one is
 * never overtaken by the first. The member's own, from their own session only.
 */
import { loadPipeline } from "../../../pipelineStore";
import { ownChanged } from "../../../search/own";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { addsWords } from "@/lib/moneyAim";
import { applyMoney } from "@/lib/moneyBook";
import { moneyPage } from "@/lib/moneyPage";
import type { MoneyAnswer, MoneyOp, MoneyPage } from "@/lib/moneyTypes";
import { errorText, useToast } from "../../../../ui/shared";

const OFFLINE = "Merlin couldn't be reached. Check your connection and try again.";
const REFUSED = "That didn't go through. Try again.";
/** Asked again when the tab is opened after this long. */
const STALE_MS = 60_000;

/** The page as the server last sent it. */
let base: MoneyPage | null = null;
/** Taps on their way, oldest first. */
let going: { key: string; op: MoneyOp; at: string }[] = [];
/** What is shown: the base with those taps on it. */
let shown: MoneyPage | null = null;
let failed: string | null = null;
let loading: Promise<void> | null = null;
let again: Promise<void> | null = null;
let loadedAt = 0;
/** Counts the server's pages: a read asked before a tap landed is older than what is shown. */
let turn = 0;
let line: Promise<unknown> = Promise.resolve();
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

/** What only the server can do: it has the note's words, or the earlier book. */
const SERVER_ONLY = new Set<MoneyOp["op"]>(["renewalPlan", "undo"]);

/** The taps that name a client, or take a name back. */
const NAMES = new Set<MoneyOp["op"]>(["addClient", "addClients", "rename", "keepDraft", "addPayer", "removeClient", "undo"]);

function redraw() {
  let page = base;
  for (const g of going) {
    if (!page || SERVER_ONLY.has(g.op.op)) continue;
    try {
      const r = applyMoney(page.source, g.op, { id: g.key, at: g.at });
      if (r.ok) page = moneyPage(r.source);
    } catch {
      // Shown when the server answers.
    }
  }
  shown = page;
  tell();
}
function take(page: MoneyPage) {
  turn++;
  base = page;
  failed = null;
  loadedAt = Date.now();
}

/** Read Money. `force`: even when it was read a moment ago. */
export function loadMoney(force = false): Promise<void> {
  // Asked again after a change while an older read is under way: that one may not have it, so read once more after it.
  if (loading) return force ? (again ??= loading.then(() => ((again = null), loadMoney(true)))) : loading;
  if (!force && base && Date.now() - loadedAt < STALE_MS) return Promise.resolve();
  const asked = turn;
  loading = (async () => {
    try {
      const r = await fetch(`/api/money?today=${dayHere()}`, { cache: "no-store" });
      const j = (await r.json().catch(() => null)) as (MoneyPage & { error?: string }) | null;
      if (asked !== turn) return;
      if (!r.ok || !j || !j.source) failed = errorText(r.status, j?.error, "Money didn't load.");
      else take(j);
    } catch {
      if (asked === turn) failed = OFFLINE;
    } finally {
      loading = null;
      redraw();
    }
  })();
  return loading;
}
/** A page that came with another answer (a file that was read). */
export function putMoney(page: MoneyPage) {
  take(page);
  redraw();
}

/** The day on the member's own screen. The server has only their time zone, and not always that. */
const dayHere = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const newKey = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const sendOnce = async (body: object): Promise<MoneyAnswer | null> => {
  try {
    const r = await fetch("/api/money", { method: "POST", headers: { "Content-Type": "application/json", "x-rn-answer": "soft" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => null)) as MoneyAnswer | { error?: string } | null;
    if (j && "ok" in j) return j;
    return { ok: false, say: errorText(r.status, j?.error, REFUSED) };
  } catch {
    return null;
  }
};
/** An answer that got lost on the way may still have been saved. The same tap with the same key is sent once more: the server does it once. */
const AGAIN_MS = 1200;
const send = async (body: object): Promise<MoneyAnswer> => (await sendOnce(body)) ?? (await new Promise((r) => setTimeout(r, AGAIN_MS)), await sendOnce(body)) ?? { ok: false, say: OFFLINE };

/** One tap. The page has it before this answers; the answer says whether it stayed. */
export function money(op: MoneyOp): Promise<MoneyAnswer> {
  const g = { key: newKey(), op, at: new Date().toISOString() };
  if (shown && !SERVER_ONLY.has(op.op)) {
    // Refused by the same rules the server has: said at once, and nothing is sent.
    try {
      const r = applyMoney(shown.source, op, { id: g.key, at: g.at });
      if (!r.ok) return Promise.resolve({ ok: false, say: r.say, field: r.field });
    } catch {
      // The server decides.
    }
  }
  going = [...going, g];
  redraw();
  const answer = line.then(() => send({ ...op, key: g.key, today: dayHere() }));
  line = answer.catch(() => null);
  return answer.then((a) => {
    going = going.filter((x) => x !== g);
    if (a.page) take(a.page);
    redraw();
    // The tap changed a deal too: the board is on the same screen.
    if (a.ok && a.deals) void loadPipeline(true);
    // It named a client: their own search has it at once.
    if (a.ok && NAMES.has(op.op)) ownChanged();
    return a;
  });
}
/** What the page would be after a tap, without the tap: "After they leave", "Next 12 months". Null when it can't be told here. */
export function whatIf(op: MoneyOp): MoneyPage | null {
  if (!shown) return null;
  try {
    const r = applyMoney(shown.source, op, { id: "if", at: new Date().toISOString() });
    return r.ok ? moneyPage(r.source) : null;
  } catch {
    return null;
  }
}

/** The taps that say what they did to the months ahead: a client's pay, and an agreement signed. */
const ADDS = new Set<MoneyOp["op"]>(["addClient", "setTerm", "addTerm", "keepDraft", "wonTerms", "newPrice", "renewed", "signed"]);
/** "Adds $2,500 a month from January.": worked out from this tap alone, before it is made. */
function addsOf(op: MoneyOp): string | null {
  const after = ADDS.has(op.op) ? whatIf(op) : null;
  return after && shown && addsWords(shown, after);
}

/** The sentence and the part of the form it is about, when the rules would refuse this tap. Null: it can be saved. */
export function refusal(op: MoneyOp): { say: string; field: string } | null {
  if (!shown) return null;
  try {
    const r = applyMoney(shown.source, op, { id: "if", at: new Date().toISOString() });
    return r.ok ? null : { say: r.say, field: r.field ?? "" };
  } catch {
    return null;
  }
}

/** The sentence a tap is answered with, before it is made: "Back on your list January 14." Null when only the server can say. */
export function saying(op: MoneyOp): string | null {
  if (!shown) return null;
  try {
    const r = applyMoney(shown.source, op, { id: "if", at: new Date().toISOString() });
    return r.ok ? r.say : null;
  } catch {
    return null;
  }
}
/** The client on the list already that this tap would add again. Null: a new one. */
export function onList(op: MoneyOp): string | null {
  if (!shown) return null;
  try {
    const r = applyMoney(shown.source, op, { id: "if", at: new Date().toISOString() });
    return r.ok && r.id && shown.source.clients.some((c) => c.id === r.id) ? r.id : null;
  } catch {
    return null;
  }
}

const sub = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export function useMoney(): { page: MoneyPage | null; failed: string | null } {
  const page = useSyncExternalStore(sub, () => shown, () => null);
  const bad = useSyncExternalStore(sub, () => failed, () => null);
  // The page it had shows at once; a deal may have changed since, so it is read again each time the tab opens.
  useEffect(() => void loadMoney(true), []);
  return { page, failed: bad };
}

/**
 * A tap with its toast: what was done, with Undo when there is one, or the sentence that says why not. `quiet`: the page shows
 * it by itself (`adds`: what it adds to the months ahead is said all the same). Not when a deal in Pipeline moved with it: that is on another page, so it is said, with the one Undo for both.
 */
export function useAct() {
  const toast = useToast();
  return useCallback(
    async (op: MoneyOp, o: { quiet?: boolean; adds?: boolean; own?: boolean } = {}): Promise<MoneyAnswer> => {
      const adds = addsOf(op);
      const a = await money(op);
      if (!a.ok) {
        if (!o.own) toast(a.say, true);
      } else if ((!o.quiet || a.deals || (o.adds && adds)) && a.say) {
        const undo = a.undo;
        toast(adds ? `${a.say} ${adds}` : a.say, false, undo ? { action: { label: "Undo", onClick: () => void money({ op: "undo", id: undo }).then((u) => !u.ok && toast(u.say, true)) }, ms: 9000 } : undefined);
      }
      return a;
    },
    [toast],
  );
}
