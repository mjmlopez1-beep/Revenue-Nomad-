"use client";

/**
 * The colored company cards: logo, name, the reason, one button. The one card for every page that shows companies this way (the new
 * Home, Who's looking). A locked company is a lock: the caller says what kind it is, and its name never comes here.
 *
 *   <CoCards n={ps.length}>
 *     <CoCard co={p.co} kind="SaaS company" why="Hiring a fractional CFO"><button className="h4-b">Write a note</button></CoCard>
 *   </CoCards>
 *
 * Buttons: "h4-b", and "h4-b w" for the white one of a locked company (UnlockCoButton takes it as className, with `coin`).
 */
import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import type { DayCo } from "@/lib/dayTypes";
import { CoLink } from "../CoLink";
import { DayLogo } from "./HomeLoop";
import { Ic } from "./icons";
import "./coCards.css";

export const CoCards = ({ n, children }: { n: number; children: ReactNode }) => (
  <ul className="h4-cos" style={{ "--n": n } as CSSProperties}>
    {children}
  </ul>
);

export const Shut = () => (
  <span className="h4-shut" aria-hidden="true">
    <Ic n="lock" size={22} />
  </span>
);

export function CoCard({ co, kind, why, was = null, children, ...li }: { /** Why it is locked again. */ was?: string | null; co: DayCo; /** What a locked one is, in its name's place. */ kind: string; why: string | null; /** Its button. */ children: ReactNode } & HTMLAttributes<HTMLLIElement> & { [k: `data-${string}`]: string | undefined }) {
  return (
    <li className="h4-c" {...li}>
      <CoLink id={co.id} className="h4-c-t" label={co.name ? `Open ${co.name}` : "See this company"}>
        {co.name ? <DayLogo co={co} s={52} /> : <Shut />}
        <b>{co.name ?? kind}</b>
        {why ? <span>{why}</span> : null}
        {was ? <small className="h4-was">{was}</small> : null}
      </CoLink>
      {children}
    </li>
  );
}
