"use client";

/**
 * The admin portal's building blocks that read AdminStats (app/post/admin2/Portal.tsx places each in its tab): a card,
 * a sortable table with "Copy as CSV" (to the clipboard, no download), Retention signals, Data freshness, Storage and
 * Server errors. Counts only: never a name.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { AdminStats } from "@/lib/tableTypes";
import { Num } from "../ui/shared";
import { SortHeader, useSort, type SortCol } from "../ui/sortable";

type Health = NonNullable<AdminStats["health"]>;

const n0 = (n: number) => n.toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** One CSV field: quoted when it holds a comma, a quote or a line break. */
const csvField = (v: string | number) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (head: string[], rows: (string | number)[][]) => [head, ...rows].map((r) => r.map(csvField).join(",")).join("\n");

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or a page without clipboard permission: a hidden field and the copy command.
    try {
      const t = document.createElement("textarea");
      t.value = text;
      t.setAttribute("readonly", "");
      t.style.position = "fixed";
      t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      const ok = document.execCommand("copy");
      t.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function CopyCsv({ csv, what }: { csv: () => string; what: string }) {
  const [said, setSaid] = useState<string | null>(null);
  return (
    <span className="tp-hl-copy">
      <button
        type="button"
        className="btn btn-sm"
        aria-label={`Copy ${what} as CSV`}
        onClick={async () => {
          const ok = await copyText(csv());
          setSaid(ok ? "Copied" : "Couldn't copy");
          setTimeout(() => setSaid(null), 2000);
        }}
      >
        Copy as CSV
      </button>
      <span className="tp-small muted" role="status">
        {said}
      </span>
    </span>
  );
}

export function HCard({ title, span = 3, children, action }: { title: string; span?: 2 | 3 | 6; children: ReactNode; action?: ReactNode }) {
  return (
    <section className={`tp-card tp-pm-card tp-pm-span${span}`}>
      <div className="tp-pm-card-top">
        <h2 className="tp-card-h">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A table with a header row, a label column and number columns, and its Copy as CSV. */
export function HTable({ title, span = 3, head, rows: given, csv, foot }: { title: string; span?: 3 | 6; head: string[]; rows: { label: string; cells: string[] }[]; csv: (string | number)[][]; foot?: ReactNode }) {
  // Click a header to sort by it, both ways: the label column A to Z, the counts high to low ("–" last).
  const cols = useMemo((): SortCol<{ label: string; cells: string[] }>[] => head.map((h, i) => (i ? { key: `c${i - 1}`, label: h, kind: "number", get: (r) => r.cells[i - 1] } : { key: "label", label: h || "Row", get: (r) => r.label })), [head]);
  const hs = useSort(given, cols, { storageKey: `health.${title}` });
  const rows = hs.rows;
  return (
    <HCard title={title} span={span} action={<CopyCsv what={title.toLowerCase()} csv={() => toCsv(head, csv)} />}>
      <div className="tp-pm-scroll">
        <table className="tp-pm-table">
          <thead>
            <tr>
              {head.map((h, i) => (
                <SortHeader key={h} s={hs} k={i ? `c${i - 1}` : "label"} className={i ? "num" : undefined}>
                  {h}
                </SortHeader>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                {r.cells.map((c, i) => (
                  <td key={i} className="num">
                    <Num>{c}</Num>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {foot && <p className="tp-small muted tp-pm-foot">{foot}</p>}
    </HCard>
  );
}

type Signal = NonNullable<Health["retention"]>["signals"][number];
const targetWords = (t: Signal["target"]) => (t.op === "atLeast" ? `${t.pct}%` : t.op === "over" ? `Over ${t.pct}%` : `Under ${t.pct}%`);
const pctWords = (p: number) => `${p.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
const STATUS_WORDS: Record<Signal["status"], string> = { met: "On target", missed: "Below target", none: "Nobody to count yet", untracked: "Not tracked yet" };

/** Retention signals (lib/health.ts retentionSignals): each one's value now against its target. Counts only, never who. */
export function RetentionSignalsCard({ r }: { r: NonNullable<Health["retention"]> }) {
  return (
    <HCard title="Retention signals" span={6}>
      <div className="tp-pm-scroll">
        <table className="tp-pm-table tp-hl-ret">
          <thead>
            <tr>
              <th scope="col">Signal</th>
              <th scope="col" className="num">
                Now
              </th>
              <th scope="col" className="num">
                Target
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {r.signals.map((x) => (
              <tr key={x.key} data-signal={x.key} data-status={x.status}>
                <th scope="row">
                  <span className="tp-hl-ret-l">{x.label}</span>
                  <span className="tp-hl-ret-d">{x.note}</span>
                </th>
                <td className={`num${x.status === "untracked" ? " tp-pm-none" : ""}`}>
                  <Num>{x.status === "untracked" ? "Not tracked yet" : x.pct === null ? "–" : `${pctWords(x.pct)} (${n0(x.n ?? 0)} of ${n0(x.of ?? 0)})`}</Num>
                </td>
                <td className="num">
                  <Num>{targetWords(x.target)}</Num>
                </td>
                <td>
                  <span className={`tp-hl-ret-s tp-hl-ret-${x.status}`}>{STATUS_WORDS[x.status]}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tp-small muted tp-pm-foot">
        Left for a good reason (a full-time role, or enough clients): {r.leftGood.of ? `${pctWords(Math.round((r.leftGood.n / r.leftGood.of) * 1000) / 10)} (${n0(r.leftGood.n)} of ${n0(r.leftGood.of)})` : "–"}. Accounts closed without a reason:{" "}
        {n0(r.closedNoReason)}.
      </p>
    </HCard>
  );
}

/** A date as "Dec 7, 2026", or "None yet". */
const dateName = (iso: string | null) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ""} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}` : "None yet");

/** Data freshness (AdminStats.freshness, lib/funnel.ts): how new the facts on file are, and the open roles. Counts and dates only. */
export function Freshness({ x }: { x: NonNullable<AdminStats["freshness"]> }) {
  const rows: [string, string][] = [
    ["Newest fact", dateName(x.newest)],
    ["Oldest fact", dateName(x.oldest)],
    ["Facts with a date", n0(x.facts)],
    ["Companies with a fact from the last 90 days", `${pct(x.fresh90, x.companies)} (${n0(x.fresh90)} of ${n0(x.companies)})`],
    ["Open roles", n0(x.openRoles)],
    ["Newest open role posted", dateName(x.newestPosting)],
  ];
  return (
      <HCard title="Data freshness" span={3}>
        <dl className="tp-pm-rows">
          {rows.map(([l, v]) => (
            <div key={l}>
              <dt>{l}</dt>
              <dd>
                <Num>{v}</Num>
              </dd>
            </div>
          ))}
        </dl>
        <p className="tp-small muted">Facts with a date: facts members added, the weekly scan, website reads and seat scans. Records that came without a date aren&apos;t counted. An open role&apos;s date is when it was posted, else when the scan first saw it.</p>
      </HCard>
  );
}

/** Megabytes, one decimal under 10. */
const mb = (b: number) => {
  const m = b / 1_048_576;
  return `${m < 10 ? m.toFixed(1) : Math.round(m).toLocaleString("en-US")} MB`;
};
const FOLDER_NAMES: Record<string, string> = { proposals: "Signed proposals (PDFs)", documents: "Documents (PDFs)", members: "Saved signatures", icons: "Company icons" };

/**
 * Storage: what the data volume holds and how full it is (AdminStats.storage, lib/storage.ts).
 * Sizes only. Over 70% full it says so here, and the server log says so once a day.
 */
export function Storage({ s }: { s: NonNullable<AdminStats["storage"]> }) {
  const rows: [string, string][] = [
    ["State file (intel.json)", mb(s.state)],
    [`Daily backups, compressed (${n0(s.backups.files)} ${s.backups.files === 1 ? "file" : "files"})`, mb(s.backups.bytes)],
    ...s.files.map((f): [string, string] => [`${FOLDER_NAMES[f.folder] ?? f.folder} (${n0(f.files)} ${f.files === 1 ? "file" : "files"})`, mb(f.bytes)]),
    ["Other", mb(s.other)],
  ];
  return (
      <HCard title="Storage" span={3}>
        {s.volume ? (
          <p className={s.warn ? "tp-small tp-pm-disk-warn" : "tp-small muted"} role={s.warn ? "alert" : undefined}>
            The data volume is {s.volume.usedPct}% full: {mb(s.volume.used)} used of {mb(s.volume.size)}, {mb(s.volume.free)} free.
            {s.warn ? " That is over 70%. Make room or grow the volume soon (docs/RESTORE-RUNBOOK.md)." : ""}
          </p>
        ) : (
          <p className="tp-small muted">The volume&apos;s free space can&apos;t be read here.</p>
        )}
        {s.filesOffsite && (
          <p className="tp-small muted">
            Uploaded and signed files with a copy in the backup bucket: {n0(Math.min(s.filesOffsite.offsite, s.filesOffsite.onVolume))} of {n0(s.filesOffsite.onVolume)}.
          </p>
        )}
        <dl className="tp-pm-rows">
          {rows.map(([l, v]) => (
            <div key={l}>
              <dt>{l}</dt>
              <dd>
                <Num>{v}</Num>
              </dd>
            </div>
          ))}
        </dl>
      </HCard>
  );
}

type ErrorsStats = NonNullable<AdminStats["errors"]>;
/** A share as a percent with one decimal ("2.4%"). */
const pct1 = (x: number) => `${(Math.round(x * 1000) / 10).toFixed(1)}%`;
/** How often the card reads the live numbers again (GET /api/table?errors=1). */
const ERRORS_EVERY_MS = 30_000;

/**
 * Server errors (lib/errorRate.ts): the share of answers that failed in the last 5 minutes, and the last alert the
 * admins were emailed (more than 2% of at least 50 answers in a full 5 minutes, once an hour at most). Read live
 * every 30 seconds; the view's copy shows until then.
 */
export function ServerErrors({ e: first }: { e: ErrorsStats }) {
  const [e, setE] = useState(first);
  useEffect(() => setE(first), [first]);
  useEffect(() => {
    let on = true;
    const read = () =>
      void fetch("/api/table?errors=1", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { errors?: ErrorsStats } | null) => on && j?.errors && setE(j.errors))
        .catch(() => {});
    read();
    const t = setInterval(read, ERRORS_EVERY_MS);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, []);
  const n = e.now;
  const high = n.full && n.requests >= 50 && n.rate > 0.02;
  return (
      <HCard title="Server errors" span={3}>
        {!e.on ? (
          <p className="tp-small muted">Counted on the live server only.</p>
        ) : (
          <p className={high ? "tp-small tp-pm-disk-warn" : "tp-small muted"} role={high ? "alert" : undefined} data-errors-now>
            Last 5 minutes: {n0(n.errors)} of {n0(n.requests)} {n.requests === 1 ? "answer" : "answers"} failed ({pct1(n.rate)}).
            {n.full ? "" : " Counting started under 5 minutes ago."}
          </p>
        )}
        <dl className="tp-pm-rows">
          <div>
            <dt>Last alert</dt>
            <dd data-errors-last>
              {e.last ? (
                <>
                  <Num>{pct1(e.last.rate)}</Num> of <Num>{n0(e.last.requests)}</Num> answers, {new Date(e.last.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  {e.last.to ? `, emailed to ${e.last.mailed} of ${e.last.to} ${e.last.to === 1 ? "admin" : "admins"}` : ", no admin email on file"}
                </>
              ) : (
                "None since the server started"
              )}
            </dd>
          </div>
          {e.last?.top.map((x) => (
            <div key={x.path}>
              <dt>{x.path}</dt>
              <dd>
                <Num>{n0(x.n)}</Num> failed
              </dd>
            </div>
          ))}
        </dl>
        <p className="tp-small muted">Merlin emails the admins when more than 2% of at least 50 answers fail in 5 minutes, at most once an hour.</p>
      </HCard>
  );
}
