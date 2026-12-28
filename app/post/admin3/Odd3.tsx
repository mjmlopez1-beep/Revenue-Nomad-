"use client";

/**
 * Rows that are not companies (owner order, Dec 25, 2026), a page in Controls: how many rows of each kind a start takes off
 * the company list, or would before RN_NAMES_ASIDE=1 (lib/notCompanies.ts), and each list to look through, 50 at a time,
 * with "Keep it" for a row that is a company after all (GET and POST /api/admin/not-companies).
 *
 * `sub`: the rest of the page's address, a list and its page ("sale", "sale.2"). Without one, the numbers.
 */
import { useEffect, useState } from "react";
import type { OddList, OddShown, OddView } from "@/lib/notCompaniesAdmin";
import { useToast } from "../../ui/shared";
import type { IconName } from "../ui3/icons";
import { Line, Tab, What } from "./Portal3";

const num = (n: number) => n.toLocaleString("en-US");
const many = (n: number, one: string, more: string) => `${num(n)} ${n === 1 ? one : more}`;
const HOME = "#/c/notcompanies";
const PAGE = 50;

/** Each list: its name, what a row in it looks like, and its one fact. */
const LISTS: Record<OddList, { icon: IconName; title: string; like?: string; head: (n: number) => string }> = {
  sale: { icon: "coin", title: "Notes about a sale", like: "\u201cAcquired by\u201d and a buyer's name", head: (n) => `${many(n, "row is a note", "rows are notes")} about a sale.` },
  round: { icon: "trend", title: "Funding rounds", like: "\u201cSeries A, 1998\u201d", head: (n) => `${many(n, "row is a funding round", "rows are funding rounds")}.` },
  label: { icon: "bookmark", title: "Page labels", like: "\u201cWebsite\u201d or \u201cInvestors\u201d in front of a text", head: (n) => `${many(n, "row is a label", "rows are labels")} from a page.` },
  line: { icon: "doc", title: "What a company does", like: "\u201cPayroll for seasonal crews\u201d", head: (n) => `${many(n, "row says", "rows say")} what a company does, not its name.` },
  ticker: { icon: "target", title: "Stock tickers", like: "\u201cNYSE\u201d and some letters", head: (n) => `${many(n, "row is a stock ticker", "rows are stock tickers")}.` },
  standin: { icon: "lock", title: "Companies nobody named", like: "\u201cUnder NDA\u201d", head: (n) => `${many(n, "row stands", "rows stand")} for a company nobody named.` },
  copy: { icon: "layers", title: "On file twice", head: (n) => `${many(n, "company is", "companies are")} on file twice.` },
  words: { icon: "pencil", title: "A page's words on a name", like: "\u201cView Alder Pump company page\u201d", head: (n) => `${many(n, "name carries", "names carry")} a page's words.` },
  unsure: { icon: "search", title: "Names to look at", like: "\u201cVisit Alder Pump\u201d, with no website to tell", head: (n) => `${many(n, "name", "names")} may carry a page's word.` },
  there: { icon: "seat", title: "Stay on the list", like: "A seat or a member is there", head: (n) => `${many(n, "row stays", "rows stay")}: a seat or a member is there.` },
  kept: { icon: "check2", title: "Kept by an admin", head: (n) => `${many(n, "row stays", "rows stay")} because an admin kept ${n === 1 ? "it" : "them"}.` },
};
const ORDER = Object.keys(LISTS) as OddList[];
const countOf = (v: OddView, k: OddList) => (k === "there" ? v.there : k === "unsure" ? v.unsure : k === "kept" ? v.kept : v.counts[k]);

/** The numbers. Pure, for the checks. */
export function OddNumbers({ v }: { v: OddView }) {
  // A name that only loses a page's words stays on the list, as do the rows that stay.
  const off = ORDER.filter((k) => k !== "words" && k !== "unsure" && k !== "there" && k !== "kept").reduce((n, k) => n + countOf(v, k), 0);
  return (
    <article className="a3-card" data-a3-odd="">
      <Tab tone={!off || v.on ? "moss" : "gold"}>{v.on ? "Set aside" : "Only counted"}</Tab>
      <h2>{!off ? "Every row is a company." : v.on ? `${many(off, "row is", "rows are")} off the company list.` : `${many(off, "row", "rows")} would leave the company list.`}</h2>
      <ul className="a3-list">
        {ORDER.map((k) => {
          const n = countOf(v, k);
          return n ? <Line key={k} href={`${HOME}/${k}`} icon={LISTS[k].icon} title={LISTS[k].title} sub={LISTS[k].like} n={num(n)} /> : null;
        })}
      </ul>
      <What>Nothing is deleted. With RN_NAMES_ASIDE=1 in Railway a start takes these rows off the list and gives back what members paid for them. Without it they are back. A row with a seat, or with anything of a member&apos;s, stays.</What>
    </article>
  );
}

/** One list, a page of it. Pure, for the checks. */
export function OddRows({ v, busy, keep }: { v: OddView; busy: string | null; keep: (r: OddShown) => void }) {
  const { of, page, total, rows } = v.list!;
  const x = LISTS[of];
  const from = (page - 1) * PAGE;
  const say = (r: OddShown) => (r.kept ? (r.kind === "words" ? "Keeps this name" : "Stays on the list") : of === "there" ? LISTS[r.kind].title : of === "unsure" ? (r.now ? `${r.now}, or its whole name` : "Names no company") : r.now ? `${v.on ? "Shows" : "Would show"} as ${r.now}` : r.same ? `Same as ${r.same}` : null);
  return (
    <article className="a3-card" data-a3-odd={of}>
      <Tab tone={of === "there" || of === "unsure" || of === "kept" ? "moss" : "gold"}>{x.title}</Tab>
      <h2>{!total ? "No row is left here." : of === "unsure" && rows.some((r) => !r.now) ? `${many(total, "name", "names")} may be no company's own.` : x.head(total)}</h2>
      <ul className="a3-list">
        {rows.map((r) => (
          <li key={r.id}>
            <div className="a3-row a3-flat a3-name">
              <span className="a3-g">
                <b>{r.name}</b>
                {say(r) ? <span className="a3-mut">{say(r)}</span> : null}
              </span>
              {of === "there" || of === "unsure" ? null : (
                <span className="a3-pick">
                  <button type="button" className="a3-btn" aria-pressed={!!r.kept} aria-label={`Keep it: ${r.name}`} disabled={busy === r.id} onClick={() => keep(r)}>
                    Keep it
                  </button>
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
      {total > PAGE ? <p className="a3-mut">{`Rows ${num(from + 1)} to ${num(from + rows.length)}`}</p> : null}
      <div className="a3-acts">
        {page > 1 ? (
          <a className="a3-btn" href={`${HOME}/${of}.${page - 1}`}>
            The {PAGE} before
          </a>
        ) : null}
        {from + rows.length < total ? (
          <a className="a3-btn" href={`${HOME}/${of}.${page + 1}`}>
            Next {PAGE}
          </a>
        ) : null}
        <a className="a3-btn" href={HOME}>
          Every kind
        </a>
      </div>
      {of === "there" || of === "unsure" ? null : <What>Keep it leaves a row as it is, for good, whatever the next start reads. Tap it again to take that back.</What>}
    </article>
  );
}

export function NotCompanies({ sub = "" }: { sub?: string }) {
  const toast = useToast();
  const [v, setV] = useState<OddView | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [of, page = "1"] = sub.split(".");
  const known = (ORDER as string[]).includes(of);
  useEffect(() => {
    let gone = false;
    setV(null);
    setFailed(false);
    fetch(`/api/admin/not-companies${known ? `?list=${of}&page=${encodeURIComponent(page)}` : ""}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<OddView>) : Promise.reject(new Error(String(r.status)))))
      .then((j) => gone || setV(j))
      .catch(() => gone || setFailed(true));
    return () => void (gone = true);
  }, [of, page, known]);
  const keep = async (r: OddShown) => {
    setBusy(r.id);
    const a = await fetch("/api/admin/not-companies", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: r.id, keep: !r.kept }) }).catch(() => null);
    const j = (await a?.json().catch(() => null)) as { kept?: boolean; error?: string } | null;
    setBusy(null);
    if (!a?.ok || typeof j?.kept !== "boolean") return toast(j?.error ?? "That didn't go through. Try again.", true);
    const kept = j.kept;
    setV((was) => was && { ...was, list: was.list && { ...was.list, rows: was.list.rows.map((x) => (x.id === r.id ? { ...x, kept: kept ? (true as const) : undefined } : x)) } });
  };
  if (failed) return <p className="a3-mut" role="status">The rows didn&apos;t load. Open this page again.</p>;
  if (!v) return <p className="a3-mut" role="status">Going through the company list</p>;
  return v.list ? <OddRows v={v} busy={busy} keep={(r) => void keep(r)} /> : <OddNumbers v={v} />;
}
