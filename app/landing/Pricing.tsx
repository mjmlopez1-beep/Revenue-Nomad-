/**
 * The landing page's pricing: Free, Pro and Close in a few rows, framed by return. The rows
 * and plans are the app's own (lib/billing/compare.ts), the prices and the trial the billing rules'
 * (lib/billing/rules.ts), so the page can't say what the plans don't. No rate is cited: the page
 * reads no rate benchmarks (they are for members), so it makes no claim about what a client pays.
 * Flat prices only: no fee on what a member wins. After the app's rows, landingMoreRows: alerts,
 * workflows (only when the server has them on), Evidence Bank, Agent access and rate benchmarks,
 * each from the rules that gate it.
 */
import { CONTACT_EARN } from "@/lib/priceWords";
import { LANDING_ROWS, landingMoreRows, plansShown, rowsShown } from "@/lib/billing/compare";
import { TRIAL_LABEL, proStory, yearSay } from "@/lib/billing/rules";
import { OPENS_RULE } from "@/lib/tableFields";

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

/** The heading: Pro framed as what one client is worth to a fractional. */
export const PRICING_H = "One client pays for years of Pro";

export default function Pricing({ starter, onJoin, workflows = false }: { starter: number; onJoin: () => void; workflows?: boolean }) {
  // What is shown now (lib/soon.ts planShow): Free and Pro while Close is hidden, and "Coming soon" said in its rows.
  const PLANS = plansShown();
  return (
    <section className="lp-sec lp-price" id="pricing" aria-labelledby="pricing-h">
      <div className="lp-wrap">
        <div className="lp-sec-head lp-sec-head-c">
          <span className="lp-pill lp-pill-pine">Pricing</span>
          <h2 className="lp-h2" id="pricing-h">
            {PRICING_H}
          </h2>
          <p className="lp-lead">{proStory()}</p>
        </div>
        <div className={`lp-price-grid${PLANS.length === 2 ? " lp-price-grid-2" : ""}`}>
          {PLANS.map((p) => (
            <div key={p.key} className={`lp-price-plan${p.key === "close" ? " lp-price-pro" : ""}`}>
              <h3 className="lp-price-name">{p.name}</h3>
              <p className="lp-price-n num">
                {usd(p.month)}
                {p.month ? <span> a month</span> : null}
              </p>
              <p className="lp-price-sub num">
                {p.key === "free" ? (
                  <>
                    <span className="num">{starter}</span> credits to start, and 1 for each fact you add, {CONTACT_EARN} for an email or phone.
                  </>
                ) : (
                  <>or {yearSay(p.year)}. {p.line}</>
                )}
              </p>
            </div>
          ))}
        </div>
        <p className="lp-price-trial num">{TRIAL_LABEL}, no card, and it ends into Free on its own.</p>
        <p className="lp-price-opens">{OPENS_RULE}</p>
        <table className="lp-price-table">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">What you get</span>
              </th>
              {PLANS.map((p) => (
                <th key={p.key} scope="col">
                  {p.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rowsShown([...LANDING_ROWS, ...landingMoreRows(workflows)]).map(([what, ...cells]) => (
              <tr key={what}>
                <th scope="row">{what}</th>
                {cells.map((c, i) => (
                  <td key={PLANS[i]?.key ?? i} data-cap={PLANS[i]?.name} className={i ? "lp-price-procell" : undefined}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="lp-price-go">
          <button type="button" className="btn btn-pine" onClick={onJoin}>
            Start free, with the {TRIAL_LABEL}
          </button>
        </div>
      </div>
    </section>
  );
}
