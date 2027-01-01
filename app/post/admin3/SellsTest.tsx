"use client";

/**
 * The test of who companies sell to, on Admin's Data page while RN_SELLS2_TEST is on (lib/sells2): start it, see each
 * reader's answers side by side, and take them away as a file. Nothing here is written to a company.
 */
import { useEffect, useState } from "react";
import type { Sells2Report } from "@/lib/sells2/admin";
import { useToast } from "../../ui/shared";
import { Fold, Line, Tab, What } from "./Portal3";

const ADDRESS = "/api/admin/sells2";
const usd = (n: number) => `$${n.toFixed(2)}`;
type Test = NonNullable<Sells2Report["test"]>;
type Cell = Test["rows"][number]["answers"][string];

/** One reader's answer for one company, in a line. */
export function cellWords(a: Cell): string {
  if (!a) return "Not read yet";
  if (!("sellsTo" in a)) return `No answer: ${"noAnswer" in a ? a.noAnswer : "unknown"}`;
  const who = a.anyBusiness ? "any business" : a.sellsTo?.join(", ");
  return [`Industry: ${a.industry ?? "not said"}`, `Sells to: ${who || "not said"}`, a.whatItSells, a.customerSize, a.businessModel, a.buyerTeams?.join(", ")].filter(Boolean).join(" \u00b7 ");
}

export function SellsTestCard({ d, start, stop, busy }: { d: Sells2Report; start: (again: boolean) => void; stop: () => void; busy: boolean }) {
  const [ask, setAsk] = useState(false);
  const t = d.test;
  const going = d.waiting || (!!t && !t.endedAt) || d.out.some((b) => b.test);
  const cap = usd(d.testCapUsd);
  const low = d.monthLeftUsd < d.testLeftUsd;
  const none = d.testLeftUsd <= 0;
  // One line under the headline, and only when there is something to say.
  const line = ask
    ? `Start it now? It can cost up to ${usd(low ? d.monthLeftUsd : d.testLeftUsd)}.`
    : going || none
      ? null
      : d.notYet
        ? d.notYet
        : t?.brake
          ? `${usd(t.brake.leftUsd)} was left for it. The next reader needs up to ${usd(t.brake.needUsd)}.`
          : low
            ? `The month's budget leaves ${usd(d.monthLeftUsd)} for it.`
            : null;
  const head = going ? "The test is going." : !t ? "The test of 100 companies hasn't run." : t.brake ? "The month's budget stopped the test." : t.why ? `The test ended early: ${t.why}.` : `The test read ${t.rows.length - t.unread} companies.`;
  return (
    <article className="a3-card" data-a3-sells-test>
      <Tab tone="moss">Who companies sell to</Tab>
      <h2>{head}</h2>
      {line ? <p>{line}</p> : null}
      {t ? (
        <ul className="a3-list">
          <Line icon="coin" title="Spent" sub={none ? `All of the ${cap}` : `Stops at ${cap} for good`} n={usd(d.testSpentUsd)} />
          {Object.entries(t.counts).map(([m, c]) => (
            <Line key={m} icon="search" title={m} sub={`${c.ownIndustry} own industry \u00b7 ${c.anyBusiness} any business \u00b7 ${c.blank} blank \u00b7 ${c.asked - c.answered} no answer \u00b7 ${usd(c.usd)}`} n={`${c.sellsTo} of ${c.asked}`} />
          ))}
          {Object.entries(t.skipped).map(([m, why]) => (
            <Line key={m} icon="x" title={m} sub={`Not asked: ${why}`} />
          ))}
        </ul>
      ) : null}
      <div className="a3-acts">
        {going ? (
          <button type="button" className="a3-btn" disabled={busy} onClick={stop}>
            Stop the test
          </button>
        ) : ask ? (
          <>
            <button
              type="button"
              className="a3-btn a3-p"
              disabled={busy}
              onClick={() => {
                setAsk(false);
                start(!!t);
              }}
            >
              Yes, start
            </button>
            <button type="button" className="a3-btn" onClick={() => setAsk(false)}>
              Not now
            </button>
          </>
        ) : none ? null : (
          <button type="button" className={`a3-btn${t ? "" : " a3-p"}`} disabled={busy || !!d.notYet} onClick={() => setAsk(true)}>
            {t ? "Run it again" : "Start the test"}
          </button>
        )}
        <a className="a3-btn" href={`${ADDRESS}?${t ? "answers" : "list"}=1`} download>
          {t ? "Download the answers" : "Download the list"}
        </a>
      </div>
      {t?.rows.length ? (
        <Fold label="See each company">
          {t.rows.map((r) => (
            <Fold key={r.website} label={r.company}>
              <ul className="a3-list">
                {Object.entries(r.answers).filter(([m]) => !t.skipped[m]).map(([m, a]) => (
                  <Line key={m} title={m} sub={cellWords(a)} />
                ))}
              </ul>
            </Fold>
          ))}
        </Fold>
      ) : null}
      <What>{`Three readers answer for the same public pages of 100 companies: the company's own industry, and who it sells to. The number is how many companies got a named customer. Nothing is saved onto a company. The cheapest reader goes first. The most each batch can cost is checked against what is left of ${cap}, which is for every test together. Work like this also stops when the month has spent ${usd(d.monthStopsAtUsd)}. Batches can take up to a day.`}</What>
    </article>
  );
}

export function SellsTest() {
  const toast = useToast();
  const [d, setD] = useState<Sells2Report | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const failed = () => toast("The test didn't load. Refresh to try again.", true);
    void fetch(ADDRESS, { cache: "no-store" }).then(async (r) => (r.ok ? setD(await r.json()) : failed()), failed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const post = async (body: object) => {
    setBusy(true);
    const r = await fetch(ADDRESS, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as (Sells2Report & { error?: string }) | null;
    setBusy(false);
    if (r?.ok && j) setD(j);
    else toast(j?.error ?? "That didn't go through. Try again.", true);
  };
  return d ? <SellsTestCard d={d} busy={busy} start={(again) => void post({ op: "test", ...(again ? { again: true } : {}) })} stop={() => void post({ op: "stop" })} /> : null;
}
