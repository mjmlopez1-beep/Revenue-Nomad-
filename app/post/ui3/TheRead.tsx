"use client";
/**
 * The read (lib/read/theRead.ts): one short card at the top of a company page. A color tab, the headline that states
 * the fact, then four labeled lines (Situation, Likely need, Who to approach, Your angle), each with where it came from
 * and how sure Merlin is. Buttons: Draft the note (to the person the read names) and, when nobody has checked who
 * leads the function yet, the one-tap ask that earns a credit. Everything else sits behind How this works.
 *
 * NeedTip: the Need cell's one line of facts ("Posted Enterprise Account Executive, Dec 15. Also hiring ..."), on hover
 * on a desktop and on a tap on a phone.
 */
import { useId, useState, type ReactNode } from "react";
import type { Read } from "@/lib/read/theRead";
import { dayWords, whoLeadsAsk } from "@/lib/read/leaderStatus";
import { HowThis } from "../HowThis";
import { Ic } from "./icons";
import "./theRead.css";

const CONF_CLS: Record<string, string> = { Confirmed: "ok", Likely: "maybe", "One read": "none", "Not known": "none" };

/** Behind Home's recommendation: the same four lines as the company page's read, closed until the member opens them. */
export function ReadPeek({ read }: { read: Read }) {
  return (
    <div data-read-peek={read.strategy.key}>
      <HowThis label="See the read">
        <ul className="rd-rows rd-peek">
          {read.lines.map((l) => (
            <li key={l.label}>
              <b>{l.label}</b>
              <span>{l.text}</span>
              <small>
                <i className={`rd-conf ${CONF_CLS[l.confidence] ?? "none"}`}>{l.confidence}</i>
                {l.source ? ` · ${l.source}` : ""}
              </small>
            </li>
          ))}
        </ul>
      </HowThis>
    </div>
  );
}
