"use client";

/**
 * Warm paths as a map: You in the middle, the closest few people around you, and the companies they open on the outside.
 * Every person and company is a real button in reading order. The map never draws everyone: past its limit it says how many
 * more there are and the list has them all.
 */
import { useEffect, useMemo, useRef } from "react";
import { plural, shortCo, type W2Map, type W2Zone } from "@/lib/paths/warm2Core";
import { usePlace } from "../../../ui/place";
import { useMedia } from "../../hooks";
import { Failed } from "../../states";
import { Av, Wait } from "../parts";
import { Logo } from "./bits";
import { useW2 } from "./data";
import { WIDE, layout, nameSize, phoneShape } from "./mapLayout";

const WIDE_AT = "(min-width: 1000px)";
const ZONES: [W2Zone, string][] = [
  ["go", "Go now"],
  ["keep", "Keep warm"],
  ["find", "Find a way"],
];

/** Where Home's "Explore network" opened the map: the people to meet, or one company. */
export interface Seen {
  meet?: true;
  co?: { id: string; name: string };
}
/** People the member just added (Deeper.tsx): the map opens on them and what they opened, the rest behind, until a filter is tapped. */
export interface Fresh {
  people: string[];
  cos: string[];
  /** The page's headline on this visit, for whoever hears the map rather than sees it. */
  say: string;
  lit: boolean;
  /** A filter was tapped: everything shows as usual. */
  usual: () => void;
  /** Set when this visit should put the focus on the map, and with "top" the page at its top: taken once. */
  bring: { current: false | "top" | "keep" };
}

export function MapView({ onPerson, onCo, onAll, added = null, see }: { onPerson: (id: string) => void; onCo: (id: string) => void; onAll: () => void; added?: Fresh | null; see?: Seen }) {
  const r = useW2<W2Map>(see?.co ? `map&co=${see.co.id}` : added && !see ? `map&new=${added.people.join()}&open=${added.cos.join()}` : "map");
  // The map of people just added has its own: a filter left on the usual map never hides them.
  const at = see?.co ? `warm.map.co.${see.co.id}` : see ? "warm.map.see" : added ? "warm.map.added" : "warm.map";
  const [only, setOnly] = usePlace<W2Zone | null>(`${at}.only`, null, { ok: (z) => !z || ZONES.some(([k]) => k === z) });
  const [meet, setMeet] = usePlace<boolean>(`${at}.meet`, !!see?.meet);
  const d = r.data;
  const wide = useMedia(WIDE_AT);
  const sh = wide || !d ? WIDE : phoneShape(d);
  const { W, H } = sh;
  const CX = W / 2;
  const CY = H / 2 - 8;
  const l = useMemo(() => (d ? layout(d, sh) : null), [d, sh]);
  const box = useRef<HTMLElement>(null);
  const drawn = !!l?.cos.length;
  useEffect(() => {
    const el = box.current;
    if (!drawn || !el || !added?.bring.current) return;
    // One frame later: the page's own "start at the top" (Warm2) runs after this, and would win on the way back.
    const f = requestAnimationFrame(() => {
      const top = added.bring.current === "top";
      added.bring.current = false;
      el.focus({ preventScroll: true });
      // The page from its top: the headline first, the map under it. On a computer the page's own column scrolls, on a phone the window.
      if (top) for (let e: HTMLElement | null = el; e; e = e.parentElement) e.scrollTop = 0;
    });
    return () => cancelAnimationFrame(f);
  }, [drawn, added]);
  const lit = added?.lit && !only && !meet ? d?.lit : undefined;
  if (!d || !l) return r.failed ? <Failed what="The map" line={r.failed} retry={r.reload} /> : <Wait line="Drawing your map" shape="lines" rows={6} />;
  if (!l.cos.length) return <p className="m-panel m-panel-b w2-pad">No company is on your map yet.</p>;
  const dim = (id: string, via?: string[]): boolean => {
    if (lit) return !(via ? lit.companies : lit.people).includes(id);
    if (via) return only ? d.companies.find((c) => c.id === id)?.zone !== only : meet && !via.some((v) => l.fresh.some((p) => p.id === v));
    if (only) return !d.companies.some((c) => c.zone === only && c.via.includes(id));
    return meet && !l.fresh.some((p) => p.id === id);
  };
  // Someone to meet who leads to the company the map opened on is drawn with it.
  const people = [...l.people, ...l.fresh.filter((p) => meet || (!!see?.co && !!lit?.people.includes(p.id)))];
  const alone = !!see?.co && !d.companies.some((x) => x.id === see.co!.id && x.via.length);
  // Someone with no company of their own on file opens the company they lead to: the whole way there is drawn on its page.
  const openPerson = (id: string) => {
    const at = l.cos.filter((c) => c.via.includes(id));
    return at.length && at.every((c) => c.far.includes(id)) ? onCo(at[0].id) : onPerson(id);
  };
  const pos = (id: string) => ({ left: `${(l.at.get(id)!.x / W) * 100}%`, top: `${(l.at.get(id)!.y / H) * 100}%` });
  const zoneSay = (z: W2Zone | null) => ZONES.find(([k]) => k === z)?.[1] ?? "";
  const others = d.more.people + l.left;
  const more = [others ? `${others.toLocaleString("en-US")} more ${others === 1 ? "person" : "people"}` : null, d.more.companies ? plural(d.more.companies, "more company", "more companies") : null].filter(Boolean).join(" and ");
  return (
    <section ref={box} tabIndex={-1} className="m-panel w2-map" aria-label={added ? `Your map. ${added.say}` : "Your map"} data-w2-lit={lit ? lit.companies.length : undefined}>
      <div className={`w2-map-d${sh.sides ? " full" : ""}`} role="group" aria-label="You, your people and the companies they open">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {people.map((p) => {
            const a = l.at.get(p.id)!;
            return <line key={p.id} x1={CX} y1={CY} x2={a.x} y2={a.y} className={`${p.isNew ? "new first" : "me"}${dim(p.id) ? " dim" : ""}`} />;
          })}
          {l.cos.flatMap((c) =>
            c.via.map((v) => {
              const p = people.find((x) => x.id === v);
              const a = p && l.at.get(p.id);
              const b = l.at.get(c.id)!;
              return p && a ? <line key={`${c.id}${v}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={`${c.far.includes(v) ? "far" : p.isNew ? "new" : c.zone ?? ""}${dim(c.id, c.via) || dim(p.id) ? " dim" : ""}`} /> : null;
            }),
          )}
        </svg>
        <span className="w2-node you" style={{ left: "50%", top: `${(CY / H) * 100}%` }}>
          <i>You</i>
        </span>
        {people.map((p) => (
          <button key={p.id} type="button" className={`w2-node person ${p.isNew ? "new" : p.met ? "warm" : "own"}${dim(p.id) ? " dim" : ""}`} style={pos(p.id)} onClick={() => openPerson(p.id)} aria-label={`${p.name}${p.isNew ? ", new to you" : ""}`} title={p.name}>
            <i>
              <Av name={p.name} s={30} id={p.member} />
            </i>
            <em className={nameSize(p.first, true).lines > 1 ? "two" : undefined}>{p.first}</em>
          </button>
        ))}
        {l.cos.map((c) => (
          <button key={c.id} type="button" className={`w2-node co ${c.zone ?? ""}${dim(c.id, c.via) ? " dim" : ""}`} style={pos(c.id)} onClick={() => onCo(c.id)} aria-label={`${c.name ?? "Locked company"}, ${zoneSay(c.zone)}${c.far.length && c.far.length === c.via.length ? ", through someone who knows someone there" : ""}`} title={c.name ?? undefined}>
            <i>
              <Logo co={c} s={32} />
            </i>
            <em>{c.name ? shortCo(c.name) : "Locked"}</em>
          </button>
        ))}
      </div>
      {alone ? <p className="w2-more">{`You know nobody at ${see!.co!.name} yet.`}</p> : null}
      <div className="w2-map-k" role="group" aria-label="Show on the map">
        {ZONES.filter(([z]) => d.counts[z] > 0).map(([z, t]) => (
          <button key={z} type="button" className={`m-btn m-btn-secondary ${z}`} aria-pressed={only === z} onClick={() => (added?.usual(), setMeet(false), setOnly(only === z ? null : z))}>
            <i aria-hidden="true" />
            {`${d.counts[z].toLocaleString("en-US")} ${t}`}
          </button>
        ))}
        {l.fresh.length ? (
        <button type="button" className="m-btn m-btn-secondary w2-wide" aria-pressed={meet} onClick={() => (added?.usual(), setOnly(null), setMeet(!meet))}>
          {meet ? "Hide new people" : "Show people to meet"}
        </button>
        ) : null}
      </div>
      {l.cos.some((c) => c.far.length) ? (
        <p className="m-small w2-far">
          <i aria-hidden="true" />
          Knows someone there
        </p>
      ) : null}
      {more ? (
        <p className="w2-more">
          {`And ${more}.`}
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={onAll}>
            See the list
          </button>
        </p>
      ) : null}
    </section>
  );
}
