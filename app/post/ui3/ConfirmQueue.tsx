"use client";
/**
 * Home's "Confirm what you know" (Free only): up to 5 facts other members added, on companies the
 * member knows (GET /api/table?confirm=1, lib/table.ts confirmQueueOf). Each has big Yes and No buttons.
 * Yes is the existing confirm (the verify action: 1 credit within the confirm rules and the 25 a day).
 * No is the existing report ("This isn't right"), and the fact leaves the queue either way. A locked
 * company is described by its industry, size and region, never named. Hidden when there is nothing to
 * confirm. At the day's cap it says so then: "You've earned 25 credits today. More tomorrow."
 */
import { useCallback, useEffect, useState } from "react";
import { CONFIRM_TITLE, capWords } from "@/lib/afterTrialWords";
import type { ConfirmItem, ConfirmQueue as Queue } from "@/lib/tableTypes";
import { planKind } from "../display";
import { useApp } from "../shell/pages";

const SKIP_KEY = (id: string) => `tp_confirm_skip_${id}`;
const skipped = (memberId: string): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SKIP_KEY(memberId)) || "[]") as string[]);
  } catch {
    return new Set();
  }
};
const skip = (memberId: string, k: string) => {
  try {
    const s = skipped(memberId);
    s.add(k);
    localStorage.setItem(SKIP_KEY(memberId), JSON.stringify([...s].slice(-300)));
  } catch {}
};
const keyOf = (x: Pick<ConfirmItem, "id" | "field">) => `${x.id}.${x.field}`;

/** Where the fact is: the company's name once it is open, else what it may show ("A SaaS company, 51-200 people, TX"). */
export const placeOf = (x: ConfirmItem) => [x.company.name ?? x.company.described, x.seat ? `${x.seat} seat` : null].filter(Boolean).join(" · ");

export function ConfirmQueueCard() {
  const c = useApp();
  const me = c.me;
  const free = planKind(me) === "free";
  const [q, setQ] = useState<Queue | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [capped, setCapped] = useState(false);
  const [answered, setAnswered] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/table?confirm=1", { cache: "no-store" });
      if (r.ok) setQ((await r.json()) as Queue);
    } catch {}
  }, []);
  useEffect(() => {
    if (free) void load();
  }, [free, load]);
  if (!free || !q) return null;
  const gone = skipped(me.id);
  const items = q.items.filter((x) => !gone.has(keyOf(x)));
  const atCap = capped || (me.earned24h ?? q.earned) >= q.cap;
  // Nothing to confirm: hidden, unless the cap was just reached here (said once, at that moment).
  if (!items.length && !(atCap && answered)) return null;
  const answer = async (x: ConfirmItem, yes: boolean) => {
    const k = keyOf(x);
    setBusy(k);
    const r = yes
      ? await c.act({ type: "verify", entity: x.entity, id: x.id, field: x.field })
      : await c.act({ type: "report", entity: x.entity, id: x.id, field: x.field }, { quiet: true, silentError: true });
    skip(me.id, k);
    setBusy(null);
    setAnswered(true);
    // The day's cap reached: said now, at the moment it applies (Me.earned24h catches up with the answer too).
    if (yes && r.capped) setCapped(true);
    setQ({ ...q, items: q.items.filter((y) => keyOf(y) !== k) });
  };
  return (
    <section className="m-panel m-tabbed cq" aria-labelledby="cq-h" data-confirm-queue>
      <p className="m-eyebrow tab forest">Earn a credit</p>
      <h2 id="cq-h">{CONFIRM_TITLE}</h2>
      {atCap ? (
        <p className="cq-cap" role="status">
          {capWords(q.cap)}
        </p>
      ) : (
        <>
          <p className="cq-lead">Fellow fractionals added these. Is each one right? Yes earns you a credit.</p>
          <ul className="cq-list">
            {items.map((x) => {
              const k = keyOf(x);
              return (
                <li key={k} className="cq-item" data-locked={x.company.name ? "0" : "1"}>
                  <span className="cq-t">
                    <b>
                      {x.label}: {x.value}
                    </b>
                    <span>{placeOf(x)}</span>
                  </span>
                  <span className="cq-yn">
                    <button type="button" className="m-btn m-btn-primary" disabled={busy === k} aria-label={`Yes, ${x.label} is ${x.value}`} onClick={() => void answer(x, true)}>
                      Yes
                    </button>
                    <button type="button" className="m-btn m-btn-secondary" disabled={busy === k} aria-label={`No, ${x.label} isn't ${x.value}`} onClick={() => void answer(x, false)}>
                      No
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
