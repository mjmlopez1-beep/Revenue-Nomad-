"use client";
/**
 * Day 1 on screen (lib/day1.ts, owner 2026-12-19, approved from the Figma mockups). The path carries on across pages:
 *
 *   Day1Warm     Home, step 3: the warm ways into companies that fit, the first one opening for the member with the decision
 *                maker's email on file ("Email ready"). Explore opens its page.
 *   Steps 4 to 7 are the company page's own next step and its people (company/Top.tsx, company/People.tsx).
 *   Day1Done     after the note goes: what changed on Day 1, from real counts, and what comes tomorrow (owner call b).
 *   PodCard      Day 3 on Home: the fractionals who joined from the member's invites, Build your pod or Not now.
 *
 * Short cards (CLAUDE.md): a tab, one headline, at most one short line, then buttons. Minimal text: nothing on how it works.
 */
import { useEffect, useMemo, useState } from "react";
import { day1Note, day1Order, day1Rows, day1WarmHead, emailOnFile, podHead, replyLine, tieLine, tieOf, type Tie } from "@/lib/day1";
import { stepOf, stepWords } from "../journey";
import type { WarmRow } from "@/lib/paths/types";
import { useApp } from "../shell/pages";
import { useToast } from "../../ui/shared";
import { useUi } from "../ui";
import { usePipeline, pipelineAct } from "../pipelineStore";
import { useApprove, useSendOn, draftKey } from "../send/Send";
import { BrandLogo } from "../../ui/BrandLogo";
import { NoEmail } from "../NoEmail";
import { coPeople, reportLine, type CoPerson } from "./coIntel";
import { useTargets, warmList, warmTotal, useWarmShared } from "./data";
import { Av, Chip } from "./parts";
import { Ic } from "./icons";
import { useDialog } from "./work/parts";
import type { CoInfo } from "../model";
import "./day1.css";

/** "DAY 1 · STEP 3 OF 7" with its bar: the number and the count from the journey itself (journey.ts stepOf), never typed in. */
export function Day1Head({ n, of }: { n: number; of: number }) {
  return (
    <div className="d1-head" data-day1-step={n}>
      <span className="d1-head-t">
        Day 1 · Step {n} of {of}
      </span>
      <span className="d1-bar" role="progressbar" aria-valuemin={0} aria-valuemax={of} aria-valuenow={n} aria-label={`Step ${n} of ${of}`}>
        {Array.from({ length: of }, (_, k) => (
          <i key={k} className={k < n ? "on" : ""} />
        ))}
      </span>
    </div>
  );
}

/** Who decides at a company, from what is on file (coIntel.ts reportLine): the person the member's seat reports to, else the top. */
export function deciderOf(i: CoInfo, fn: string | null, title: string | null): CoPerson | null {
  const all = coPeople(i, undefined);
  const r = reportLine(all, fn, title, i.c.cells.employees?.s === "value" ? i.c.cells.employees.v : null);
  const p = r?.to ?? r?.top ?? null;
  return p && p.name ? p : null;
}
/** Their email cell, and whether it is open for the member now. */
function emailOf(p: CoPerson | null): { ready: boolean; open: string | null } {
  const cell = p?.p?.cells.email;
  return { ready: emailOnFile(cell), open: cell && cell.s === "value" && cell.from !== "pattern" ? cell.v : null };
}
const first = (n: string | null | undefined) => (n ?? "").trim().split(/\s+/)[0] || "";
/** "a fractional CMO" from an open role's title ("Fractional CMO"). */
const seatOf = (title: string | null | undefined) => (title ? title.replace(/^Fractional\b/i, "fractional").trim() : null);
const aOr = (w: string) => (/^[aeiou]/i.test(w) ? "an" : "a");

/* ---------- step 3, on Home ---------- */

/**
 * Home's lead while the next step is Explore: the warm ways into companies that fit, only ones that open for the member,
 * the first with the decision maker's email on file. Three show; "See N more" opens Warm Paths.
 */
export function Day1Warm() {
  const c = useApp();
  const warm = useWarmShared().data;
  const t = useTargets();
  const fn = c.me.function && c.me.function !== "Other" ? c.me.function : null;
  const rows = useMemo(() => {
    const roleOf = new Map(t.rows.map((r) => [r.i.c.id, r.role?.title ?? null]));
    const list = warmList(warm).flatMap((w) => {
      const i = c.byId.get(w.id);
      return i && !i.c.hidden && w.name ? [{ w, i, role: roleOf.get(w.id) ?? null, mail: emailOf(deciderOf(i, fn, c.me.title ?? null)).ready }] : [];
    });
    return day1Order(list, (x) => ({ opens: !x.i.c.hidden, emailReady: x.mail }));
  }, [warm, t.rows, c.byId, fn, c.me.title]);
  if (!warm) return null;
  const n = rows.length;
  const at = stepOf(c.start.journey, "explore");
  return (
    <section className="m-panel m-tabbed d1" aria-labelledby="d1-warm-h" data-day1="explore">
      {at && <Day1Head n={at.n} of={at.of} />}
      <h2 className="d1-h" id="d1-warm-h">
        {day1WarmHead(n, warmTotal(warm))}
      </h2>
      {n ? (
        <ul className="d1-cos">
          {rows.slice(0, 3).map((x, k) => (
            <WarmCo key={x.w.id} w={x.w} role={x.role} mail={x.mail} lead={k === 0} />
          ))}
        </ul>
      ) : (
        <button type="button" className="m-btn m-btn-secondary d1-wide" onClick={() => c.openPage("warm")}>
          See Warm Paths
        </button>
      )}
      {n > 3 && (
        <button type="button" className="m-btn m-btn-ghost d1-wide" onClick={() => c.openPage("warm")} data-day1-more>
          See {n - 3} more
        </button>
      )}
    </section>
  );
}

function WarmCo({ w, role, mail, lead }: { w: WarmRow; role: string | null; mail: boolean; lead: boolean }) {
  const c = useApp();
  const tie = tieOf(w);
  const seat = seatOf(role);
  const head = seat ? `${w.name} is hiring ${aOr(seat)} ${seat}` : w.hiringNow ? `${w.name} is hiring now` : `${w.name} fits your ideal client`;
  return (
    <li className={`d1-co${lead ? " lead" : ""}`} data-day1-co={w.id} data-email-ready={mail ? "1" : "0"}>
      <div className="d1-tags">
        {mail && (
          <Chip kind="forest" sm>
            Email ready
          </Chip>
        )}
        {(seat || w.hiringNow) && (
          <Chip kind="gold" sm>
            Hiring
          </Chip>
        )}
      </div>
      <h3 className="d1-co-h">{head}</h3>
      {tie && <p className="d1-line">{tieLine(tie)}</p>}
      <button type="button" className={`m-btn ${lead ? "m-btn-primary" : "m-btn-secondary"} d1-go`} onClick={() => c.openCompany(w.id)} data-day1-explore>
        Explore
        <Ic n="arrow" />
      </button>
    </li>
  );
}

/* ---------- steps 4 to 7, on the company page ---------- */

/*
 * Steps 4 to 7 (move it to the pipeline, open the email, draft the note, send it) are the company page's own next step
 * now (company/Top.tsx) and its people (company/People.tsx): the page never shows a second card with a second button. Once
 * the first note is out, what changed on Day 1 takes the top card's place until the member has read it.
 */
export type Day1Step = "pipeline" | "unlock" | "draft" | "sent";
export const isDay1Step = (k: string | null | undefined): k is Day1Step => k === "pipeline" || k === "unlock" || k === "draft" || k === "sent";

const DONE_SEEN = (id: string) => `tp_day1_done_${id}`;
function doneSeen(id: string): boolean {
  try {
    return localStorage.getItem(DONE_SEEN(id)) === "1";
  } catch {
    return false;
  }
}

/** Day 1 is done at this company and not read yet: who the note went to, and marking it read. Null otherwise. */
export function day1DoneFor(c: ReturnType<typeof useApp>, companyId: string, deal: { stage: string; to: { name: string | null } } | null): { to: string | null; seen: () => void } | null {
  if (c.start.journey.next || c.me.day1?.company !== companyId || deal?.stage !== "sent" || typeof window === "undefined" || doneSeen(c.me.id)) return null;
  return {
    to: deal.to.name,
    seen: () => {
      try {
        localStorage.setItem(DONE_SEEN(c.me.id), "1");
      } catch {}
    },
  };
}

/* ---------- Day 1 done ---------- */

export function Day1Done({ to, company, onHome }: { to: string | null; company: string; onHome: () => void }) {
  const c = useApp();
  const warm = useWarmShared().data;
  const pipe = usePipeline(false).view;
  const d = c.me.day1;
  const rows = day1Rows(d?.start, {
    warm: warm ? warmTotal(warm) : null,
    invited: d?.invites ?? 0,
    credits: c.me.credits,
    pipeline: pipe?.entries.length ?? 0,
    sent: pipe?.entries.filter((e) => !!e.dates.sent).length ?? 0,
  });
  return (
    <section className="d1-co-wrap" aria-label="Day 1 done" data-day1="done">
      <div className="m-panel d1-sent">
        <span className="d1-check" aria-hidden>
          <Ic n="check" />
        </span>
        <h2 className="d1-h">{to ? `Email sent to ${to}` : "Your note is out"}</h2>
        <p className="d1-line">{company} moved to Reached out.</p>
      </div>
      <div className="d1-step d1-done" data-day1-done>
        <span className="d1-step-n">Day 1 done</span>
        <h3 className="d1-step-h">You reached a decision maker on Day 1</h3>
        <ul className="d1-rows">
          {rows.map((r) => (
            <li key={r.label}>
              <span>{r.label}</span>
              <b>{r.from != null && r.from !== r.to ? `${r.from} → ${r.to}` : r.to}</b>
            </li>
          ))}
        </ul>
        <p className="d1-tomorrow" data-day1-tomorrow>
          <span>Tomorrow</span>
          {replyLine(!!d?.replyWatch, to)}
        </p>
        <button type="button" className="m-btn m-btn-primary d1-wide" onClick={onHome} data-day1-home>
          Go to Home
        </button>
      </div>
    </section>
  );
}

/* ---------- Day 3: your first pod ---------- */

export function PodCard({ unless = false }: { unless?: boolean } = {}) {
  const c = useApp();
  const pod = c.me.day1?.pod;
  const [gone, setGone] = useState(false);
  if (!pod || gone || unless) return null;
  const faces = pod.joined.length ? pod.joined : pod.shared;
  const no = () => {
    setGone(true);
    void c.act({ type: "journeyMark", what: "podNo" }, { quiet: true, silentError: true });
  };
  const sharedLine = pod.shared.length && pod.joined.length ? `${pod.shared.length} ${pod.shared.length === 1 ? "shares" : "share"} your targets.` : null;
  return (
    <section className="m-panel m-tabbed d1" aria-labelledby="d1-pod-h" data-day1="pod">
      <p className="m-eyebrow tab forest">Your first pod</p>
      <h2 className="d1-h" id="d1-pod-h">
        {podHead(pod)}
      </h2>
      <div className="d1-faces" aria-hidden>
        {faces.slice(0, 5).map((p) => (
          <Av key={p.name} name={p.name} s={36} />
        ))}
      </div>
      {sharedLine && <p className="d1-line">{sharedLine}</p>}
      <div className="d1-acts row">
        <button type="button" className="m-btn m-btn-primary" onClick={() => c.openPage("pods")} data-pod-build>
          Build your pod
        </button>
        <button type="button" className="m-btn m-btn-ghost" onClick={no} data-pod-no>
          Not now
        </button>
      </div>
    </section>
  );
}
