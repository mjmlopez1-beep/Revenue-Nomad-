"use client";

/**
 * Beside a question on a computer: the next 12 months as they would be with the answers so far, worked out by the page's own code
 * and not saved. It follows every box as it is typed in. A phone shows the question alone, and so does a computer until there is
 * a month to show.
 */
import type { ReactNode } from "react";
import type { MoneyPage } from "@/lib/moneyTypes";
import { usd } from "./chart";
import { Sky } from "./Months";
import { useMo } from "./nav";
import { Card, Pair } from "./parts";

export function Beside({ then, title = "Your next 12 months", children }: { then: MoneyPage | null; /** Said when the answers only might come true: "If they say yes". */ title?: string; children: ReactNode }) {
  const { page, wide } = useMo();
  const p = then ?? page;
  const show = wide && p.months.some((m) => m.best > 0);
  // One tree with and without the card: a box that is being typed in keeps its focus when the card appears.
  return (
    <div className={show ? "mo-beside" : undefined}>
      {children}
      {show && (
        <Card className="mo-ahead">
          <h2 className="mo-h2">{title}</h2>
          <Sky months={p.months} rows={p.rows} today={p.today} h={150} label={title} lane={false} />
          <Pair tone="c" label="Committed" value={usd(p.sum.committed)} />
          <Pair label="Best case" value={usd(p.sum.best)} />
        </Card>
      )}
    </div>
  );
}
