"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { useMore } from "../../ui/place";
import { PageShell } from "./frames";
import { Count } from "../loadState";
import { useApp } from "../shell/pages";
import { useToast } from "../../ui/shared";
import { ui3Action } from "@/lib/ui3";
import { useUi3Head } from "./head";
import { pipeAddedToast, useCoActs, useTargets, type TRow } from "./data";
import { FUNNEL_WORDS, marketWords, type MarketPick } from "@/lib/marketFunnel";
import { marketList, useMarket } from "./marketData";
import { setNavList } from "../navList";
import { Ic } from "./icons";
import { Band, Wait } from "./parts";
import { Bone } from "../bones";
import { FIT_TIP } from "./model";
import { PAGE, TRowView } from "./Targets";

/**
 * One of Your market's sets (owner retest, Dec 21, 2026: every "Show all" opened the same 226 companies): exactly the
 * companies the number on Home counts, in the drill-down's order (marketData.ts marketList), worked out from the same
 * records, so the count here is the number there. A company opened here steps through this list.
 */
export function MarketList({ c, pick, onClear }: { c: ReturnType<typeof useApp>; pick: MarketPick; onClear: () => void }) {
  useUi3Head([{ label: "Explore" }, { label: "Companies", go: onClear, href: "#" }], FUNNEL_WORDS[pick.at]);
  const { funnel, failed } = useMarket();
  const all = useTargets();
  const acts = useCoActs();
  const toast = useToast();
  const fn = c.me.function && c.me.function !== "Other" ? c.me.function : null;
  const ids = useMemo(() => (funnel ? marketList(funnel, pick) : null), [funnel, pick]);
  const byId = useMemo(() => new Map(all.rows.map((r) => [r.i.c.id, r] as const)), [all.rows]);
  const rows = useMemo(() => (ids ? ids.map((id) => byId.get(id)).filter((r): r is TRow => !!r) : []), [ids, byId]);
  const [limit, setLimit] = useMore("co.market", `${pick.at}|${pick.why ?? ""}`, PAGE);
  const radar = useMemo(() => {
    const m = new Map<string, import("@/lib/radar/types").RadarRow>();
    for (const r of c.legacy.homeProps.data?.rows ?? []) m.set(r.id, r);
    for (const r of c.shell.radar.data?.rows ?? []) m.set(r.id, r);
    return m;
  }, [c.legacy.homeProps.data, c.shell.radar.data]);
  const n = ids?.length ?? null;
  const addPipe = async (r: TRow) => pipeAddedToast(toast, await acts.addPipe(r.i.c.id), { id: r.i.c.id, openCompany: c.openCompany });
  const hide = async (r: TRow) => {
    const res = await c.act(ui3Action({ ui3Hide: { id: r.i.c.id, on: true } }), { quiet: true });
    if (!res.ok) return;
    toast("Hidden from these lists.", false, { action: { label: "Undo", onClick: () => void c.act(ui3Action({ ui3Hide: { id: r.i.c.id, on: false } }), { quiet: true }) } });
  };
  const cols = "minmax(190px,1.4fr) 64px minmax(190px,1.5fr) minmax(140px,1fr) minmax(100px,.7fr) auto";
  return (
    <PageShell template="list" className="u3-tg">
      <div className="u3-wrap" data-market-list={pick.at} data-market-why={pick.why ?? undefined}>
        <Band title="Companies" lede="The companies to win as your next client." />
        <div className="m-toolbar">
          <button type="button" className="m-chip am" onClick={onClear} data-market-clear>
            Your market: {FUNNEL_WORDS[pick.at]} <Ic n="x" />
          </button>
        </div>
        <p className="m-eyebrow" style={{ marginTop: 22 }}>
          Your market{" · "}
          <span data-list-n={n ?? undefined}>{n == null ? <Count n={null} /> : n.toLocaleString("en-US")}</span>
        </p>
        <h2 className="m-h2 tg-h" data-list-head>
          {n == null ? (
            failed ? (
              "This list didn't load."
            ) : (
              <span className="bn tg-hbone" aria-busy>
                <Bone w={240} h={28} />
                <span className="sr-only">Loading this list.</span>
              </span>
            )
          ) : (
            `${marketWords(pick, n, fn)}.`
          )}
        </h2>
        {n == null ? (
          failed ? null : <Wait line="Loading this list" shape="table" />
        ) : (
          <div className="m-table tg" role="table" aria-label={FUNNEL_WORDS[pick.at]} id="tp-results" tabIndex={-1} aria-rowcount={n + 1} style={{ "--cols": cols } as CSSProperties}>
            <div className="m-thead" role="row" style={{ "--cols": cols } as CSSProperties}>
              <span role="columnheader">Company</span>
              <span role="columnheader" title={FIT_TIP}>
                Fit
                <Ic n="info" />
              </span>
              <span role="columnheader">Hiring signal</span>
              <span role="columnheader">Your warm path</span>
              <span role="columnheader" className="tg-exp">Hired fractionals for</span>
              <span role="columnheader">
                <span className="sr-only">Actions</span>
              </span>
            </div>
            {rows.length ? (
              rows.slice(0, limit).map((r) => (
                <TRowView key={r.i.c.id} r={r} cols={cols} radar={radar.get(r.i.c.id) ?? null} fn={fn} onPipe={() => void addPipe(r)} onHide={() => void hide(r)} busy={acts.busy === r.i.c.id} onOpening={() => setNavList(ids ?? [])} />
              ))
            ) : (
              <div className="empty" role="row">
                <span role="cell" className="tg-empty" data-empty="market">
                  <b>{pick.at === "moves" ? "No moves today." : "No companies here yet."}</b>
                  <button type="button" className="m-btn m-btn-secondary m-btn-sm" onClick={onClear}>
                    See all companies
                  </button>
                </span>
              </div>
            )}
          </div>
        )}
        {rows.length > limit && (
          <div className="tg-more">
            <button type="button" className="m-btn m-btn-secondary" onClick={() => setLimit((l) => l + PAGE)}>
              {`Show ${Math.min(PAGE, rows.length - limit)} more`}
            </button>
            <span className="m-small">
              {limit.toLocaleString("en-US")} of {rows.length.toLocaleString("en-US")}
            </span>
          </div>
        )}
      </div>
    </PageShell>
  );
}
