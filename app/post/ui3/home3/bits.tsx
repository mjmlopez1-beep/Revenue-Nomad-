"use client";

/** The new Home's pieces (home3.css): the way in drawn as a line of people, a row, and the panel a picture sits in. */
import { Fragment, type ReactNode } from "react";
import type { DayCo, DayWay } from "@/lib/dayTypes";
import { picTitle } from "@/lib/paths/ties";
import { DayLogo } from "../HomeLoop";
import { Av } from "../parts";

export interface Dot {
  key: string;
  pic: ReactNode;
  name: string;
  sub?: string | null;
  /** The line to it is not there yet. */
  open?: boolean;
}
export const YOU: Dot = { key: "you", pic: <span className="h3-o">You</span>, name: "You" };
export const SOMEONE: Dot = { key: "who", pic: <span className="h3-o none">?</span>, name: "Who you know there", open: true };
export function Chain({ dots, label }: { dots: Dot[]; label?: string }) {
  return (
    <ol className="h3-chain" aria-label={label} data-n={dots.length}>
      {dots.map((d, k) => (
        <Fragment key={d.key}>
          {k ? <li className={`h3-w${d.open || dots[k - 1].open ? " open" : ""}`} aria-hidden="true" /> : null}
          <li>
            {d.pic}
            <b>{d.name}</b>
            {d.sub ? <small>{d.sub}</small> : null}
          </li>
        </Fragment>
      ))}
    </ol>
  );
}
export const coDot = (co: DayCo): Dot => ({ key: co.id, pic: <span className="h3-co"><DayLogo co={co} s={56} /></span>, name: co.name ?? "This company" });
const UNNAMED = /^(Who decides$|Whoever |Their )/;
export const wayDots = (w: DayWay): Dot[] => w.nodes.map((n, k) => (n.role === "you" ? YOU : { key: `${k}`, pic: <Av name={n.label} s={56} hid={UNNAMED.test(n.label)} />, name: n.label, sub: n.sub ? picTitle(n.sub) : null }));

export const Soft = ({ title, children }: { title: string; children: ReactNode }) => (
  <aside className="h3-soft">
    <h3>{title}</h3>
    {children}
  </aside>
);

export function Row({ pic, title, sub, children, ...rest }: { pic: ReactNode; title: ReactNode; sub?: string | null; children?: ReactNode } & { [k: `data-${string}`]: string | undefined }) {
  return (
    <li className="h3-row" {...rest}>
      {pic}
      <span className="h3-row-t">
        <b>{title}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      {children ? <span className="h3-row-go">{children}</span> : null}
    </li>
  );
}
