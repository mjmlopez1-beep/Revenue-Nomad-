import type { Metadata } from "next";
import { SelfLine } from "../SelfLine";
import "../claim/claim.css";
import "../data/data.css";
import "./rates.css";
import "../legal/brand";
import { PUBLIC_BENCH_MIN, publicRates } from "@/lib/table";
import type { PublicBench } from "@/lib/tableTypes";
import { rateNoun, ratePath } from "@/lib/publicRates";
import { JoinBlock, RatesShell } from "./RatesShell";

/** Read per request: the figures move as members share rates (publicRates keeps them 10 minutes). */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: { canonical: "/rates" },
  title: "Fractional rates by function · Merlin",
  description: "What fractional leaders charge, by function: medians and ranges from rates fractionals share privately on Merlin.",
};

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

/** /rates: every function whose rates reach the public floor, each with its median and its page. A function below it is not listed. */
export default async function Page() {
  let rows: PublicBench[] = [];
  try {
    rows = await publicRates();
  } catch (e) {
    console.error("rates could not be read", e);
  }
  return (
    <RatesShell>
      <h1 className="cl-h">Fractional rates by function</h1>
      {rows.length ? (
        <ul className="rt-list" data-rates-list>
          {rows.map((b) => (
            <li key={b.function}>
              <a href={ratePath(b.function)}>
                <b>Fractional {rateNoun(b.function)}</b>
                <span className="num">
                  Half charge {usd(b.median)} a month or more. {b.n.toLocaleString("en-US")} fractionals.
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cl-p">Not enough rates shared yet to show a fair range for any function.</p>
      )}
      <JoinBlock min={PUBLIC_BENCH_MIN} />
      <SelfLine page="rates" />
    </RatesShell>
  );
}
