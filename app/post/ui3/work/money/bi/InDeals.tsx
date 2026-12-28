"use client";

/** What Deals shows out of Money (RN_BI): the gap, and where a won client stands. Its code is asked for only when Money is on. */
import { aimNumbers, standOf } from "@/lib/moneyAim";
import { usd } from "../chart";
import { useMoney } from "../store";

/** "Short from Aug, $7,500 a month": the last cell of the strip of stages. Empty while there is no goal, or no month is short. */
export function ShortCell({ open }: { open: () => void }) {
  const { page } = useMoney();
  const n = page && aimNumbers(page);
  if (!page || !n) return <div aria-hidden="true" />;
  if (n.need === null)
    return (
      <div>
        <small>You need</small>
        <b>
          <button type="button" className="bi-lk" onClick={open}>
            Set your goal
          </button>
        </b>
      </div>
    );
  if (!n.short)
    return (
      <div>
        <small>Months covered</small>
        <b>
          {n.best} of {n.of}
          <i>best case</i>
        </b>
        <div className="bi-bar" aria-hidden="true">
          <i style={{ width: "100%", background: "#4fa583" }} />
        </div>
      </div>
    );
  return (
    <div className="bad">
      <small>Short {n.short.when}</small>
      <b>
        {n.short.upTo ? "Up to " : ""}
        {usd(n.short.by)}
        <i>a month</i>
      </b>
      <div className="bi-bar" aria-hidden="true">
        <i style={{ width: `${Math.min(100, (n.short.by / n.need) * 100)}%`, background: "#b8432f" }} />
      </div>
    </div>
  );
}

/** Where a won client stands in Money, and the way there. */
export function WonStand({ deal, name, see }: { deal: string; name: string; see: (client: string) => void }) {
  const { page } = useMoney();
  if (!page) return null;
  const id = page.source.clients.find((c) => c.dealId === deal || c.terms.some((t) => t.deal === deal))?.id;
  const c = id ? [...page.clients, ...page.past].find((x) => x.id === id) : undefined;
  if (!c) return null;
  const s = standOf(c, page.today);
  return (
    <>
      <span className={s.hot ? "w" : undefined}>{s.text}</span>
      <button type="button" className="bi-lk" aria-label={`See ${name} in Money`} onClick={() => see(c.id)}>
        See in Money
      </button>
    </>
  );
}
