"use client";

/**
 * Data accuracy, in Pilot metrics (owner, Dec 16, 2026: "How confident do we feel in our broader data?"). The owner's
 * accuracy report (GET /api/admin/accuracy, lib/table.ts accuracyReport) as plain counts: how many companies, which
 * still read as a generic tech industry before and after their own words are read again, websites that disagree with
 * the company's LinkedIn page, and logos. Each key fact's coverage is the portal's "How complete is each fact". Counts
 * only: never a name, a website or an About.
 */
import { useEffect, useState } from "react";
import type { AccuracyReport } from "@/lib/tableTypes";
import { Num } from "../ui/shared";

const n0 = (n: number) => n.toLocaleString("en-US");
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "0%");

export function DataAccuracy() {
  const [r, setR] = useState<AccuracyReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/accuracy", { cache: "no-store" })
      .then(async (res) => {
        const j = (await res.json().catch(() => ({}))) as { report?: AccuracyReport; error?: string };
        if (!live) return;
        if (res.ok && j.report) setR(j.report);
        else setErr(j.error ?? "The accuracy counts didn't load. Refresh to try again.");
      })
      .catch(() => live && setErr("The accuracy counts didn't load. Refresh to try again."));
    return () => {
      live = false;
    };
  }, []);
  if (err)
    return (
      <div className="tp-card tp-pm-card tp-pm-span3" data-accuracy>
        <h2 className="tp-card-h">Data accuracy</h2>
        <p className="tp-small muted">{err}</p>
      </div>
    );
  if (!r) return null;
  const all = r.companies;
  const rows: [string, number, string?][] = [
    ["Companies", all],
    ["Generic tech industry, as on file", r.genericIndustry.before, pct(r.genericIndustry.before, all)],
    ["Generic tech industry, now", r.genericIndustry.after, pct(r.genericIndustry.after, all)],
    ["Website disagrees with LinkedIn", r.websiteDisagrees, pct(r.websiteDisagrees, all)],
    ["Website set right from LinkedIn", r.websiteCorrected],
    ["No website, so no logo", r.logo.noWebsite, pct(r.logo.noWebsite, all)],
    ["Logo found", r.logo.found, pct(r.logo.found, all)],
    ["No logo on their site", r.logo.none, pct(r.logo.none, all)],
    ["Logo not looked up yet", r.logo.notYet, pct(r.logo.notYet, all)],
  ];
  return (
    <section className="tp-card tp-pm-card tp-pm-span3" data-accuracy>
      <div className="tp-pm-card-top">
        <h2 className="tp-card-h">Data accuracy</h2>
      </div>
      <dl className="tp-pm-rows">
        {rows.map(([l, v, p]) => (
          <div key={l}>
            <dt>{l}</dt>
            <dd>
              <Num>{n0(v)}</Num>
              {p && <span className="muted"> · {p}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
