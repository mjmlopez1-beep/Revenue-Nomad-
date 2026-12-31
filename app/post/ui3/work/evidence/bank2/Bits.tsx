"use client";

/** The parts Evidence Bank's designed pages share (RN_EVBANK): the hero, one case study's card, and the example of what comes back. */
import type { ReactNode } from "react";
import { Teal, Hill, Who, CoPic } from "./art";

export function Hero({ kind, say, art }: { kind: string; say: ReactNode; art: ReactNode }) {
  return (
    <section className={`evb-hero ${kind}`} data-ev-hero={kind}>
      <div className="evb-say">{say}</div>
      <div className="evb-art">
        <Teal />
        {art}
      </div>
    </section>
  );
}
/** Made-up people at made-up companies, marked as an example. */
const EX = [
  { c: "lm", name: "Lena Ortiz", co: "Juniper Field", h: "Lena wants to talk.", p: "“Could you do this for us in the spring?”", quiet: "COO, Juniper Field", b: "Reply to Lena" },
  { c: "peach", name: "Marcus Bell", co: "Coppervale Health", h: "Marcus read your case study for 4 minutes.", p: "Opened twice, last today", b: "Follow up" },
  { c: "sky", name: null, co: "Kestrel Bio", h: "Someone at Kestrel Bio read your case study.", p: "Yesterday, on your public page", b: "Find a contact" },
];
export function Example({ h, buttons }: { h: string; buttons?: boolean }) {
  return (
    <section className="evb-ex" data-ev-example>
      <Hill />
      <div className="evb-eh">
        <span className="evb-tag">Example</span>
        <h2>{h}</h2>
      </div>
      <ul className="evb-g3">
        {EX.map((x) => (
          <li key={x.h} className={`evb-rd ${x.c}${buttons ? "" : " still"}`}>
            <div className="evb-top">{x.name ? <Who name={x.name} co={{ id: null, name: x.co }} /> : <CoPic co={{ id: null, name: x.co }} />}</div>
            <h3>{x.h}</h3>
            <p>{!buttons && x.quiet ? x.quiet : x.p}</p>
            {buttons ? (
              <span className="evb-b" aria-hidden="true">
                {x.b}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
