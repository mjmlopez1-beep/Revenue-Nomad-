"use client";

/** What Deals shows out of Money (RN_BI): the gap, and where a won client stands. Its code is asked for only when Money is on. */
import { aimNumbers, standOf } from "@/lib/moneyAim";
import { usd } from "../chart";
import { useMoney } from "../store";

/** "Gap to goal, $108,000, 12 months short": the last cell of the strip of stages, as on Money. */
export function ShortCell({ open }: { open: () => void }) {
  const { page } = useMoney();
  const n = page && aimNumbers(page);
  if (!n) return <div aria-hidden="true" />;
  if (!n.gap)
    return (
      <div>
        <small>
        Gap to goal <i>next 12 months</i>
      </small>
        <b>
          <button type="button" className="bi-lk" onClick={open}>
            Set your goal
          </button>
        </b>
      </div>
    );
  return (
    <div className={n.gap.cents ? "bad" : undefined}>
      <small>
        Gap to goal <i>next 12 months</i>
      </small>
      <b>
        {usd(n.gap.cents)}
        {n.gap.months > 0 && <i>{n.gap.months === 1 ? "1 month short" : `${n.gap.months} months short`}</i>}
      </b>
      <div className="bi-bar" aria-hidden="true">
        <i style={{ width: `${n.goal ? Math.min(100, (n.gap.cents / n.goal) * 100) : 0}%`, background: "#b8432f" }} />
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
