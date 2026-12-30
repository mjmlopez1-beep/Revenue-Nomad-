"use client";

/**
 * Your strongest warm paths, the body of Warm Paths (lib/grow.ts growMap; owner, 2026-12-11: "the relationship map is
 * very ugly. It's just a long scroll of companies. We need to clean that up and only show the stuff that's important").
 * My Network and Warm Paths are one page now (owner, 2026-12-11: "why are there two pages doing the same thing?"): the
 * counts and the invite moved up into the page's network strip (Network.tsx NetStrip), so this is the list alone.
 *
 *   - The top STRONG_MAX warm paths, ranked by the strength of the path first (Connected on Merlin, then You know them,
 *     then Their line of sight), then by how well the company fits the member's ideal client (lib/growCore.ts buildMap).
 *     A tie with contact this year (Strong or Warm, lib/paths/tieLabel.ts) comes first: never a tie last touched six
 *     years ago above one from this year at a company of similar fit (owner, 2026-12-14).
 *     Each row: the company's tile and name, "via <person>, <how>", the tie's one line of evidence ("3 LinkedIn
 *     messages, last October 2020"), one tie chip (Strong, Warm, Established, Dormant, Connected) and one action. The first row's
 *     action is the page's one lime button: the next thing to do. Fewer paths show what exists, never empty slots.
 *   - See all N warm paths opens every one in place, in the same order and the same rows, with a filter by strength
 *     and a sort. Under it, every company that fits, warm or not (Every way in, the old Warm Paths list).
 *   - Beside the list on a wide screen, the top few drawn small: you in the middle, the person in between, the company
 *     outside, solid for Connected on Merlin, light for You know them, dashed for Their line of sight. A phone drops it.
 *
 * Nothing sends by itself: Ask <First> opens a message the member edits and sends with their own tap; a line-of-sight
 * ask never says who. A company still locked is described (industry, size), never named. Invite <First> to make this
 * path stronger stays on the fractional's card for the companies it applies to.
 */
import { firstOrFormer } from "@/lib/formerName";
import { askedOf, dealOf, dealWord, pastTarget } from "./dealState";
import { stepWords, useNextStep } from "./NextStep";
import { usePipeline } from "../pipelineStore";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { usePlace } from "../../ui/place";
import type { MapView } from "@/lib/grow";
import { SIGHT_MAP_LINE, linkAsk, linkHow, nudgeWords, seeAllWords, sightAsk, sightWords, strongest, topWords, type MapCo, type MapFr, type MapNudge } from "@/lib/growCore";
import { peerDraft } from "@/lib/moveNote";
import { peerAct, wayPerson } from "@/lib/paths/ties";
import type { DayWay } from "@/lib/dayTypes";
import type { GrowNote } from "@/lib/grow";
import { LAYER_WORDS, type WarmLayer } from "@/lib/paths/types";
import { TIE_HINT } from "@/lib/paths/tieLabel";
import { CONNECT_WHAT, CONNECT_WHAT_FREE } from "./importModel";
import { everyWayWords } from "@/lib/countRules";
import { loadGrowMap, loadGrowNote, sendInvite } from "../growStore";
import { onPathsChanged } from "../network/usePaths";
import { FavorCard } from "./JourneyInvite";
import { takeOpenedGrow, useApp } from "../shell/pages";
import { useToast } from "../../ui/shared";
import { Ic } from "./icons";
import { Av, CoLogo } from "./parts";
import type { Pic } from "@/lib/avatar";
import { PersonCard, type PersonRef } from "./PersonCard";
import { CompanyLogo } from "../../ui/shared";
import { initialsOf } from "./model";
import { useDialog } from "./work/parts";
import { Failed, Loading } from "../states";
import { WITH_CONNECTIONS } from "@/lib/paths/tieWords";
import "./grow.css";

const LAYERS: WarmLayer[] = [2, 1, 3];
const n = (x: number) => x.toLocaleString("en-US");
const firstOf = (name: string) => firstOrFormer(name, name);

/** Your map's read, as the page that shows it holds it: the map, or what went wrong, and Try again. */
export interface GrowMapRead {
  m: MapView | null;
  err: string | null;
  retry: () => void;
}

/**
 * Your map's read, started by the page that shows the map (My Network) together with its own, so the page draws once,
 * the map in its place, when both are here: never the page without the map and then the map pushing it down.
 */
export function useGrowMap(): GrowMapRead & { refresh: () => void } {
  const [s, setS] = useState<{ m: MapView | null; err: string | null }>({ m: null, err: null });
  const [ask, setAsk] = useState(0);
  useEffect(() => {
    let live = true;
    void loadGrowMap().then((r) => {
      if (!live) return;
      // A quiet read again (a source added on the page) keeps the map on screen if it fails: never a map that is there and then gone.
      setS((was) => ("error" in r ? (was.m && ask > 0 ? was : { m: null, err: r.error }) : { m: r, err: null }));
    });
    return () => {
      live = false;
    };
  }, [ask]);
  // A file brought in or removed on this page (the network strip's Connect): the warm paths are read again at once, the
  // list staying on screen until the new one is here (journey step 2: the payoff shows where the work was done).
  useEffect(() => onPathsChanged(() => setAsk((n) => n + 1)), []);
  return useMemo(() => ({ ...s, retry: () => (setS({ m: null, err: null }), setAsk((n) => n + 1)), refresh: () => setAsk((n) => n + 1) }), [s]);
}

/** Someone the member knows at a company (My Network's own list): their name and how, e.g. "decision maker there". */
export type WhoAt = (companyId: string) => { name: string; how: string | null; /** Their key in the member's own list (opens their person card). */ key?: string | null; record?: string | null } | null;

/** One row's words and its one action, worked out once for the list and the drawing. */
interface Path {
  co: MapCo;
  name: string;
  /** The person in the middle: their name (null where Merlin names nobody, a locked company's way) and initials. */
  mid: string | null;
  /** How the member knows the person in the middle ("decision maker there"), for the map's label. */
  midHow: string | null;
  /** Their card on the map: a fractional's own card, or the person card of someone the member knows. */
  midFr?: MapFr;
  midRef?: PersonRef;
  via: string;
  /** The tie's one line of evidence, or null. */
  line?: string | null;
  /** Where the deal stands, once something went out ("Sent", "Asked Dana"). */
  status?: string;
  act: { label: string; short?: string; aria: string; run: () => void; ask?: boolean; nudge?: boolean };
}

/** Filter the full list by the strength of the path; sort it strongest first (the map's own order) or by name. */
type LayerPick = WarmLayer | "all";
type SortPick = "strong" | "name";

export function GrowMap({ read, who, onDraft, onConnect, onEvery, every }: { read: GrowMapRead; who?: WhoAt; onDraft?: (companyId: string) => void; onConnect?: () => void; /** Every company that fits, warm or not (Every way in). */ onEvery?: () => void; /** How many that is, for its button. */ every?: number | null }) {
  const c = useApp();
  const { m, err } = read;
  const [all, setAll] = usePlace<boolean>("map.all", false);
  const [layer, setLayer] = usePlace<LayerPick>("map.layer", "all");
  const [sort, setSort] = usePlace<SortPick>("map.sort", "strong");
  const [fr, setFr] = useState<{ f: MapFr; say?: string } | null>(null);
  const [nudge, setNudge] = useState<MapNudge | null>(null);
  // The list and the map are one: a row or a node hovered or focused lights its path (hot); a company node clicked or
  // tapped stays picked (sel) with its card, until Esc, a click outside or another pick.
  const [hot, setHot] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [pc, setPc] = useState<{ at: HTMLElement; r: PersonRef } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pipe = usePipeline(true).view;
  const openIds = useMemo(() => (m?.cos ?? []).filter((x) => !x.locked).slice(0, 50).map((x) => x.id), [m]);
  const step = useNextStep(openIds);
  useEffect(() => {
    if (!sel) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setSel(null);
    const down = (e: PointerEvent) => !(e.target as Element | null)?.closest?.("[data-map-stage]") && setSel(null);
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", down);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", down);
    };
  }, [sel]);
  useEffect(() => {
    if (!m) return;
    // From a "you already know each other" email: their card opens (Say hi, or their seats).
    const hi = takeOpenedGrow("hi");
    const seats = takeOpenedGrow("seats");
    const f = m.frs.find((x) => x.id === (hi || seats));
    if (f) setFr({ f, say: hi ? `Hi ${f.name.split(" ")[0] || f.name}, good to see you on Merlin. ` : undefined });
  }, [m]);
  // A failed read says so in the map's place, with Try again (states.tsx): never a map that is there and then gone.
  if (err)
    return (
      <section className="m-panel gp-panel" data-grow-map="failed">
        <Failed what="Your warm paths" retry={read.retry} />
      </section>
    );
  // While it is on its way (Try again), the section's own shape in bones, at its size.
  if (!m)
    return (
      <div data-grow-map="loading">
        <Loading line="Finding your strongest warm paths" shape="map" retry={read.retry} />
      </div>
    );
  const k = m.counts;
  const frById = new Map(m.frs.map((x) => [x.id, x]));
  const byId = new Map(m.cos.map((x) => [x.id, x]));
  const openCo = (co: MapCo) => c.openCompany(co.id);

  // The tie's line, said of the person the row names: through a fractional when the tie is with them, else someone the
  // member knows there (layer 2's other way in).
  const lineOf = (co: MapCo, mid: MapFr | null): string | null => {
    const t = co.tie;
    if (!t?.line) return null;
    if (co.layer === 1 || (mid && t.via === mid.id)) return t.line;
    return t.via ? null : `You know someone there: ${t.line}`;
  };
  // The fractional the row names: the one the best tie is with, else the first.
  const pick = (co: MapCo, ids: string[]) => (co.tie?.via && ids.includes(co.tie.via) ? frById.get(co.tie.via) : undefined) ?? ids.map((id) => frById.get(id)).find((x): x is MapFr => !!x);
  const pathOf0 = (co: MapCo): Path => {
    const name = co.name ?? co.about;
    if (co.layer === 2) {
      const f = pick(co, co.via);
      const now = !!f && !!co.now?.includes(f.id);
      // No dates on their seat (lib/seatNow.ts): past in the words, and still a peer, never asked for an introduction.
      const undated = !!f && !now && !!co.undated?.includes(f.id);
      const peer = now || undated;
      if (f)
        return { co, name, mid: f.name, midHow: linkHow(!!co.seated?.includes(f.id), now), midFr: f, via: `via ${f.name}, ${linkHow(!!co.seated?.includes(f.id), now)}`, act: { label: peer ? peerAct(firstOf(f.name), f.met) : `Ask ${firstOf(f.name)}`, short: peer ? (f.met ? "Catch up" : "Say hello") : "Ask", aria: peer ? peerAct(f.name, f.met) : `Ask ${f.name} about ${name}`, run: () => setFr({ f, say: peer ? peerDraft({ name: f.name, company: co.name, now, undated, fn: null, tie: f.met ? "well" : "never", onMerlin: true, me: c.me }, c.me.voice ?? null).body : linkAsk(f.name, co.name, co.about) }) } };
      return { co, name, mid: null, midHow: null, via: "via a fractional you're connected with", act: { label: "Open company", aria: `Open ${name}`, run: () => openCo(co) } };
    }
    if (co.layer === 3) {
      const f = pick(co, co.sight);
      if (f)
        return { co, name, mid: f.name, midHow: "who can reach someone there", midFr: f, via: `via ${f.name}, who can reach someone there`, act: { label: `Ask ${firstOf(f.name)}`, short: "Ask", aria: sightWords(f.name).ask, run: () => setFr({ f, say: sightAsk(f.name, co.name, co.about) }), ask: true } };
      return { co, name, mid: null, midHow: null, via: "via a fractional you're connected with", act: { label: "Open company", aria: `Open ${name}`, run: () => openCo(co) } };
    }
    const p = co.locked ? null : who?.(co.id) ?? null;
    if (p)
      return { co, name, mid: p.name, midHow: p.how, midRef: p.key ? { companyId: co.id, knownKey: p.key, recordId: p.record ?? null, label: p.name, named: true, how: [`via ${p.name}${p.how ? `, ${p.how}` : ""}`] } : undefined, via: `via ${p.name}${p.how ? `, ${p.how}` : ""}`, act: { label: `Write to ${p.name.trim().split(/\s+/)[0]}`, short: "Write", aria: `Write to ${p.name}`, run: () => (onDraft ? onDraft(co.id) : openCo(co)) } };
    // Someone they know there who isn't on Merlin yet: invite them and the path gets stronger (the single invite).
    const x = m.nudges.find((y) => y.co === co.id);
    if (x) return { co, name, mid: x.first, midHow: "someone you know there", via: `via ${x.first}, someone you know there`, act: { label: `Invite ${x.first}`, short: "Invite", aria: nudgeWords(x.first), run: () => setNudge(x), nudge: true } };
    return { co, name, mid: null, midHow: null, via: co.know > 1 ? `via ${n(co.know)} contacts and connections there` : "via a contact or connection there", act: { label: "Open company", aria: `Open ${name}`, run: () => openCo(co) } };
  };
  // The row names the person its button writes to: both come from the company's own record, so "via Dana" never sits beside "Ask Rae".
  const whoOf = (co: MapCo, p: Path, w: DayWay): Partial<Path> => {
    const x = wayPerson(w);
    if (!x || x.name === p.mid) return {};
    return { mid: x.name, midHow: x.how, midRef: { companyId: co.id, label: x.name, named: true, how: [] }, midFr: undefined, via: `via ${x.name}${x.how ? `, ${x.how}` : ""}` };
  };
  const pathOf = (co: MapCo): Path => {
    const p = { ...pathOf0(co), line: lineOf(co, pathOf0(co).midFr ?? null) };
    if (co.locked) return p;
    // Something went out already, or an intro was asked for: the row says where the deal stands and its next step, never a
    // first note again. Else the one way in every page names (lib/company/record.ts), at a company the member knows someone at.
    const deal = dealOf(pipe?.entries, co.id);
    const rec = step.records.get(co.id) ?? null;
    const words = stepWords(rec, deal);
    if (words && (pastTarget(deal) || askedOf(deal))) return { ...p, status: dealWord(deal), act: { label: words, aria: `${words} at ${p.name}`, run: () => step.go(co.id) } };
    if (words && rec && co.layer === 1 && !p.act.nudge && (rec.wayIn.route || rec.wayIn.record)) return { ...p, ...whoOf(co, p, rec.wayIn), act: { label: words, aria: `${words} at ${p.name}`, run: () => step.go(co.id) } };
    return p;
  };
  const paths: Path[] = strongest(m.cos).map(pathOf);
  const more = Math.max(0, k.paths - paths.length);

  // Nothing yet: one clear next step.
  if (!k.paths)
    return (
      <section className="m-panel gp-panel gp-empty" aria-labelledby="gp-h" data-grow-map="empty">
        <h2 className="m-h2" id="gp-h">
          No warm paths yet
        </h2>
        {/* One line: what to bring in, and on Free the payoff before the work (a company you know someone at opens free). */}
        <p className="gw-note" data-warm-opens={!c.me.openAll && !c.me.proOpens ? "" : undefined}>
          {!c.me.openAll && !c.me.proOpens ? CONNECT_WHAT_FREE : CONNECT_WHAT}
        </p>
        <div className="nm-acts">
          {onConnect && (
            <button type="button" className="m-btn m-btn-primary gp-go" onClick={onConnect} data-empty-connect>
              <Ic n="plus" />
              Connect your network
            </button>
          )}
          {onEvery && (
            <button type="button" className="m-btn m-btn-ghost gp-every" onClick={onEvery}>
              <span data-every-way={every ?? undefined}>{every != null ? everyWayWords(every) : "All companies"}</span>
              <Ic n="arrow" />
            </button>
          )}
        </div>
      </section>
    );

  // Every warm path, in the map's own order (strongest path first, then fit), filtered by strength and sorted as picked.
  const layersHere = LAYERS.filter((l) => m.cos.some((x) => x.layer === l));
  const full = all
    ? m.cos
        .filter((x) => layer === "all" || x.layer === layer)
        .slice()
        .sort((a, b) => (sort === "name" ? (a.name ?? a.about).localeCompare(b.name ?? b.about) : 0))
        .map(pathOf)
    : [];
  const shown = all ? full : paths;
  const lit = hot ?? sel;
  const row = (p: Path, i: number) => (
    <li
      key={p.co.id}
      className="gp-row"
      data-path-row
      data-co={p.co.id}
      data-layer={p.co.layer}
      data-hot={lit === p.co.id || undefined}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHot(p.co.id)}
      onPointerLeave={() => setHot((x) => (x === p.co.id ? null : x))}
      onFocus={() => setHot(p.co.id)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHot((x) => (x === p.co.id ? null : x))}
    >
      <span className="gp-rank" aria-hidden="true">
        {i + 1}
      </span>
      <button type="button" className="gp-co" onClick={() => openCo(p.co)} data-co-row={p.co.locked ? "locked" : "named"}>
        <CoTile co={p.co} />
        <span className="gp-t">
          <b>
            <span className="gp-name">{p.name}</span>
            {p.co.isNew && <span className="gm-new">New</span>}
          </b>
          <span className="gp-via">{p.via}</span>
          {p.status ? (
            <span className="gp-ev" data-deal-word>
              {p.status}
            </span>
          ) : p.line && (
            <span className="gp-ev" data-tie-line>
              {p.line}
            </span>
          )}
        </span>
      </button>
      {p.co.tie ? (
        <span className={`gp-chip t-${p.co.tie.label.toLowerCase().replace(/\s+/g, "-")}`} title={TIE_HINT[p.co.tie.label]} data-tie={p.co.tie.label}>
          {p.co.tie.label}
        </span>
      ) : (
        <span className={`gp-chip l${p.co.layer}`}>{LAYER_WORDS[p.co.layer]}</span>
      )}
      {/* The first row's action is the page's one main action (lime): the strongest way in, the next thing to do. */}
      <button type="button" className={`m-btn ${i === 0 ? "m-btn-primary" : "m-btn-secondary"} gp-act`} onClick={p.act.run} aria-label={p.act.aria} {...(p.act.ask ? { "data-ask-intro": true } : {})} {...(p.act.nudge ? { "data-nudge": true } : {})}>
        <span className="gp-long">{p.act.label}</span>
        {p.act.short && <span className="gp-short">{p.act.short}</span>}
      </button>
    </li>
  );

  return (
    <section className="gp" aria-labelledby="gp-h" data-grow-map="ready">
      {step.sheet}
      <div className={`gp-grid${paths.length ? "" : " one"}`}>
        <div className="m-panel gp-panel gp-list" ref={listRef}>
          <h2 className="m-h2" id="gp-h">
            {all ? `All ${n(k.paths)} companies` : WITH_CONNECTIONS}
          </h2>
          {paths.length ? (
            <>
              {all ? (
                <div className="gp-tools" data-all-paths={full.length}>
                  <div className="m-fchips" role="group" aria-label="Show">
                    {(["all", ...layersHere] as LayerPick[]).map((l) => (
                      <button key={l} type="button" className="m-fchip" aria-pressed={layer === l} onClick={() => setLayer(l)}>
                        {l === "all" ? "All" : LAYER_WORDS[l]} ({n(l === "all" ? m.cos.length : m.cos.filter((x) => x.layer === l).length)})
                      </button>
                    ))}
                  </div>
                  <label className="m-select gp-sort">
                    Sort:
                    <select value={sort} onChange={(e) => setSort(e.target.value as SortPick)} aria-label="Sort">
                      <option value="strong">Strongest first</option>
                      <option value="name">Company name</option>
                    </select>
                  </label>
                </div>
              ) : (
                <p className="gp-why">Strongest path first, then the companies that fit you best.</p>
              )}
              <ol className="gp-rows" {...(all ? {} : { "data-strong-rows": paths.length })}>
                {shown.map(row)}
              </ol>
              {all && m.more > 0 && (
                <p className="gp-why" data-more-paths={m.more}>
                  Plus {n(m.more)} more, counted above. These are your strongest {n(m.cos.length)}.
                </p>
              )}
              {/* The rest of the count: warm paths at companies still locked for the member, never listed by name. */}
              {all && k.held > 0 && (
                <p className="gp-why" data-held-more={k.held}>
                  {k.held === 1 ? "1 more is at a company you haven't opened yet." : `${n(k.held)} more are at companies you haven't opened yet.`}
                </p>
              )}
            </>
          ) : (
            <p className="gw-note" data-held>
              {k.paths === 1 ? "Your way in is at a company you haven't opened yet." : `Your ${n(k.paths)} ways in are at companies you haven't opened yet.`}
            </p>
          )}
          {m.partial && (
            <p className="gp-why" role="status" data-map-partial>
              Merlin is still loading some of these.
            </p>
          )}
          {paths.length > 0 && k.paths > paths.length && (
            <button type="button" className="m-btn m-btn-secondary gp-all" onClick={() => (setAll(!all), setLayer("all"))} aria-expanded={all} data-see-all>
              {all ? `Show your top ${paths.length}` : seeAllWords(k.paths)}
            </button>
          )}
          {onEvery && (
            <button type="button" className="m-btn m-btn-ghost gp-every" onClick={onEvery}>
              {/* Every company that fits, warm or not: a different count from the warm paths, and the button says so (QA audit DATA-6). */}
              <span data-every-way={every ?? undefined}>{every != null ? everyWayWords(every) : "All companies"}</span>
              <Ic n="arrow" />
            </button>
          )}
        </div>

        {paths.length > 0 && (
          <div className="m-panel gp-panel gp-map" data-map>
            <h3 className="m-h3" id="gp-map-h">
              {topWords(paths.length)}
            </h3>
            <MapStage
              paths={paths}
              lit={lit}
              sel={sel}
              you={c.me}
              onHot={setHot}
              onPick={(id) => setSel((x) => (x === id ? null : id))}
              onClear={() => setSel(null)}
              onPerson={(p, at) => {
                if (p.midRef) return setPc({ at, r: p.midRef });
                if (p.midFr) return setFr({ f: p.midFr });
                setSel((x) => (x === p.co.id ? null : p.co.id));
              }}
              onOpen={openCo}
            />
            {more > 0 && (
              <button
                type="button"
                className="gp-more"
                data-more={more}
                aria-label={seeAllWords(k.paths)}
                onClick={() => {
                  setAll(true);
                  setLayer("all");
                  setSel(null);
                  listRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
                }}
              >
                +{n(more)} more
              </button>
            )}
            <ul className="gp-legend">
              {LAYERS.filter((l) => paths.some((p) => p.co.layer === l)).map((l) => (
                <li key={l}>
                  <i className={`gp-ln l${l}`} />
                  {LAYER_WORDS[l]}
                </li>
              ))}
            </ul>
            {paths.some((p) => p.co.layer === 3) && <p className="gp-why" data-sight-line>{LAYER_WORDS[3]}: {SIGHT_MAP_LINE}</p>}
          </div>
        )}
      </div>

      {fr && <FrSheet f={fr.f} say0={fr.say} cos={byId} onClose={() => setFr(null)} onCo={(co) => (setFr(null), openCo(co))} />}
      {nudge && <NudgeSheet x={nudge} room={m.inviteRoom} onClose={() => setNudge(null)} />}
      {pc && <PersonCard at={pc.at} r={pc.r} onClose={() => setPc(null)} />}
    </section>
  );
}

/**
 * A company's tile: its logo wherever Merlin has one (the one logo component, /api/logo/<public id>, read from the
 * company's own site), its initials only when there is none; a company still locked keeps its lock.
 */
function CoTile({ co, s = 44 }: { co: MapCo; s?: number }) {
  const c = useApp();
  const i = c.byId.get(co.id);
  if (i) return <CoLogo i={i} s={s} name={co.name} />;
  if (!co.locked && co.name)
    return (
      <span className="m-logo" data-initials={initialsOf(co.name).slice(0, 2)} style={{ "--s": `${s}px` } as CSSProperties} aria-hidden="true">
        <CompanyLogo name={co.name} domain={null} seed={co.id} />
      </span>
    );
  return (
    <span className={`m-logo gp-tile${co.locked ? " locked" : ""}`} style={{ "--s": `${s}px` } as CSSProperties} aria-hidden="true">
      {co.locked ? <Ic n="lock" /> : initialsOf(co.name ?? co.about).slice(0, 2)}
    </span>
  );
}

/** The member at the middle of the map: their own picture where they have one, else their initials. One place to swap it. */
function YouMark({ me, s }: { me: { name: string; id?: string | null; picture?: Pic | null }; s: number }) {
  return <Av name={me.name || "You"} id={me.id} pic={me.picture} s={s} you />;
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
/** Where a node sits on the map, as a share of its square (the drawing's own box is -190..190). */
const at = (x: number) => `${(((x + 190) / 380) * 100).toFixed(2)}%`;

/**
 * The top few paths drawn small and live: you in the middle, the person in between, the company outside, solid for
 * Connected on Merlin, light for You know them, dashed for Their line of sight. Every node is a button with its label on
 * hover and focus; a path hovered here or in the list lights up and the rest fade. A company picked shows its card
 * here, with its row's one action (never lime: the list's first row holds the view's one lime).
 */
function MapStage({ paths, lit, sel, you, onHot, onPick, onClear, onPerson, onOpen }: { paths: Path[]; lit: string | null; sel: string | null; you: { name: string; id?: string | null; picture?: Pic | null }; onHot: (id: string | null) => void; onPick: (id: string) => void; onClear: () => void; onPerson: (p: Path, at: HTMLElement) => void; onOpen: (co: MapCo) => void }) {
  const R1 = 78;
  const R2 = 150;
  const k = paths.length;
  const pt = (i: number, r: number): [number, number] => {
    const a = ((-90 + (i * 360) / Math.max(k, 1)) * Math.PI) / 180;
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  const off = (id: string) => (id === lit ? "on" : lit ? "off" : undefined);
  const leave = () => onHot(null);
  // A node's label sits toward the middle of the map (under a node in the top half, over one in the bottom half) and
  // leans inward at the sides, so it never runs off the panel.
  const tip = (x: number, y: number) => `gp-tip${y < 0 ? "" : " up"}${x < -60 ? " l" : x > 60 ? " r" : ""}`;
  const picked = paths.find((p) => p.co.id === sel) ?? null;
  return (
    <div className="gp-stage" data-map-stage data-lit={lit ?? undefined} role="group" aria-labelledby="gp-map-h">
      <svg viewBox="-190 -190 380 380" className="gm-svg gp-svg" aria-hidden="true" focusable="false">
        <circle className="gp-orbit" r={R1} />
        <circle className="gp-orbit" r={R2} />
        {paths.map((p, i) => {
          const a = pt(i, R1);
          const b = pt(i, R2);
          return (
            <g key={p.co.id} className="gp-path" data-path={p.co.id} data-on={off(p.co.id)}>
              <line className={`gp-e l${p.co.layer}`} x1={0} y1={0} x2={a[0]} y2={a[1]} />
              <line className={`gp-e l${p.co.layer}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
            </g>
          );
        })}
      </svg>
      <span className="gp-you" aria-hidden="true">
        <YouMark me={you} s={60} />
      </span>
      {paths.map((p, i) => {
        const a = pt(i, R1);
        const b = pt(i, R2);
        return (
          <div key={p.co.id} className="gp-nodes" data-on={off(p.co.id)}>
            <button
              type="button"
              className="gp-node gp-pnode"
              style={{ left: at(a[0]), top: at(a[1]) }}
              data-map-person={p.co.id}
              aria-label={p.mid ? `${p.mid}${p.midHow ? `, ${p.midHow}` : ""}` : cap(p.via)}
              aria-haspopup={p.midRef || p.midFr ? "dialog" : undefined}
              onPointerEnter={(e) => e.pointerType === "mouse" && onHot(p.co.id)}
              onPointerLeave={leave}
              onFocus={() => onHot(p.co.id)}
              onBlur={leave}
              onClick={(e) => onPerson(p, e.currentTarget)}
            >
              {p.mid ? <Av name={p.mid} s={34} /> : <span className="gp-dot" aria-hidden="true" />}
              <span className={tip(a[0], a[1])} aria-hidden="true">
                {p.mid ? (
                  <>
                    <b>{p.mid}</b>
                    {p.midHow && <span>{cap(p.midHow)}</span>}
                  </>
                ) : (
                  <span>{cap(p.via)}</span>
                )}
              </span>
            </button>
            <button
              type="button"
              className="gp-node gp-cnode"
              style={{ left: at(b[0]), top: at(b[1]) }}
              data-map-co={p.co.id}
              aria-label={`${p.name}. ${cap(p.via)}`}
              aria-expanded={sel === p.co.id}
              onPointerEnter={(e) => e.pointerType === "mouse" && onHot(p.co.id)}
              onPointerLeave={leave}
              onFocus={() => onHot(p.co.id)}
              onBlur={leave}
              onClick={() => onPick(p.co.id)}
            >
              <CoTile co={p.co} s={44} />
              {sel !== p.co.id && (
                <span className={tip(b[0], b[1])} aria-hidden="true">
                  <b>{p.name}</b>
                  <span>{cap(p.via)}</span>
                </span>
              )}
            </button>
            {picked === p && <MapCard p={p} x={b[0]} y={b[1]} onClose={onClear} onOpen={onOpen} />}
          </div>
        );
      })}
    </div>
  );
}

/** A company picked on the map: its logo and name, the way in, and its row's one action (secondary). */
function MapCard({ p, x, y, onClose, onOpen }: { p: Path; x: number; y: number; onClose: () => void; onOpen: (co: MapCo) => void }) {
  // Under the tile when the tile is in the top half, else above it; kept inside the map's square.
  const style: CSSProperties = { left: `clamp(0px, calc(${at(x)} - 130px), calc(100% - 260px))`, ...(y < 0 ? { top: `calc(${at(y)} + 30px)` } : { bottom: `calc(100% - ${at(y)} + 30px)` }) };
  return (
    <div className="gp-card" style={style} role="group" aria-label={p.name} data-map-card={p.co.id}>
      <div className="gp-card-h">
        <CoTile co={p.co} s={40} />
        <button type="button" className="gp-card-name" onClick={() => onOpen(p.co)}>
          <span>{p.name}</span>
        </button>
        <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
          <Ic n="x" />
        </button>
      </div>
      <p className="gp-card-via">{cap(p.via)}</p>
      <button
        type="button"
        className="m-btn m-btn-secondary gp-card-act"
        aria-label={p.act.aria}
        onClick={() => {
          onClose();
          p.act.run();
        }}
        data-map-act
      >
        {p.act.label}
      </button>
    </div>
  );
}

/** One fractional you know: Say hi (a message the member sends with their own tap) and the companies their seats open. */
function FrSheet({ f, say0, cos, onClose, onCo }: { f: MapFr; say0?: string; cos: Map<string, MapCo>; onClose: () => void; onCo: (co: MapCo) => void }) {
  const c = useApp();
  const toast = useToast();
  const ref = useDialog(onClose);
  const first = f.name.split(" ")[0] || f.name;
  const [say, setSay] = useState<string | null>(say0 ?? null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!say?.trim()) return;
    setBusy(true);
    // Quiet: the error, if any, is said by the action call itself; on a yes, the line below.
    const r = await c.act({ type: "message.connect", memberId: f.id, text: say.trim() } as never, { quiet: true });
    setBusy(false);
    if (!r.ok) return;
    toast(r.message || `Sent to ${first} in Messages.`);
    onClose();
    c.openPage("messages");
  };
  const list = f.cos.map((id) => cos.get(id)).filter((x): x is MapCo => !!x);
  const seen = [...cos.values()].filter((x) => x.layer === 3 && x.sight.includes(f.id));
  return (
    <div className="m-scrim ui3 u3 gw-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet gw-sheet" role="dialog" aria-modal="true" aria-labelledby="gm-fr-h" data-fr-sheet>
        <div className="gw-sheet-h">
          <Av name={f.name} s={44} />
          <h2 className="m-h3" id="gm-fr-h">
            {f.name}
          </h2>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        <p className="gw-note">{[f.title, f.why].filter(Boolean).join(" · ")}</p>
        {say === null ? (
          <button type="button" className="m-btn m-btn-primary gw-wide" onClick={() => setSay(`Hi ${first}, good to see you on Merlin. `)} data-say-hi>
            Say hi
          </button>
        ) : (
          <div className="gm-say">
            <label className="jri-l" htmlFor="gm-say">
              Your message to {first}
            </label>
            <textarea id="gm-say" className="input jri-note" rows={3} maxLength={600} value={say} onChange={(e) => setSay(e.target.value)} autoFocus />
            <button type="button" className="m-btn m-btn-primary gw-wide" disabled={busy || !say.trim()} onClick={() => void send()} data-say-send>
              {busy ? "Sending…" : `Send to ${first}`}
            </button>
          </div>
        )}
        <h3 className="gm-lh" id="gm-seats">
          {list.length ? `${first}'s seats open ${list.length === 1 ? "1 company" : `${list.length} companies`} for you` : `${first} has no seats on Merlin yet`}
        </h3>
        {list.length > 0 && (
          <ul className="gm-list">
            {list.map((co) => (
              <li key={co.id}>
                <CoRow co={co} onOpen={() => onCo(co)} />
              </li>
            ))}
          </ul>
        )}
        {seen.length > 0 && (
          <>
            <h3 className="gm-lh">
              {first} can reach someone at {seen.length === 1 ? "1 more company" : `${n(seen.length)} more companies`}
            </h3>
            <ul className="gm-list">
              {seen.map((co) => (
                <li key={co.id}>
                  <CoRow co={co} line={sightWords(first).line} onOpen={() => onCo(co)} />
                  <button type="button" className="m-btn m-btn-secondary gm-act" onClick={() => setSay(sightAsk(f.name, co.name, co.about))} data-ask-intro>
                    {sightWords(first).ask}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function CoRow({ co, line, onOpen }: { co: MapCo; line?: string; onOpen: () => void }) {
  return (
    <button type="button" className="gm-row" onClick={onOpen} data-co-row={co.locked ? "locked" : "named"} data-layer={co.layer}>
      <span className={`gm-dot l${co.layer}`} aria-hidden />
      <span className="gm-row-t">
        <b>{co.name ?? co.about}</b>
        <span>
          {co.locked ? "Locked. " : ""}
          {line ?? LAYER_WORDS[co.layer]}
          {co.ways > 1 ? ` · ${co.ways} ways in` : ""}
          {co.target ? " · On your target list" : ""}
        </span>
      </span>
      {co.isNew && <span className="gm-new">New</span>}
      <Ic n="right" />
    </button>
  );
}

/** Invite <First> to make this path stronger: the single invite (lib/grow.ts, the same note, room and caps), sent only on the member's tap. */
function NudgeSheet({ x, room, onClose }: { x: MapNudge; room: number; onClose: () => void }) {
  const ref = useDialog(onClose);
  const [note, setNote] = useState<GrowNote | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void loadGrowNote({ cand: x.id }).then((r) => live && ("error" in r ? setErr(r.error) : setNote(r)));
    return () => {
      live = false;
    };
  }, [x.id]);
  const send = async () => {
    setBusy(true);
    const r = await sendInvite({ cand: x.id, how: "send" });
    setBusy(false);
    if (r.error) return setErr(r.error);
    setSent(r.message ?? `Merlin tells you when ${x.first} joins.`);
  };
  return (
    <div className="m-scrim ui3 u3 gw-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="m-sheet gw-sheet" role="dialog" aria-modal="true" aria-labelledby="gm-nudge-h" data-nudge-sheet>
        <div className="gw-sheet-h">
          <Av name={x.first} s={44} />
          <h2 className="m-h3" id="gm-nudge-h">
            {nudgeWords(x.first)}
          </h2>
          <button type="button" className="m-iconbtn sm plain" aria-label="Close" onClick={onClose}>
            <Ic n="x" />
          </button>
        </div>
        <p className="gw-note">When {x.first} joins and you connect, this company moves up to {LAYER_WORDS[2]}.</p>
        {err && (
          <p className="jri-err" role="alert">
            {err}
          </p>
        )}
        {!note && !err && <p className="gw-note">Getting your invite ready…</p>}
        {note && <FavorCard note={note} sent={sent} />}
        {note && !sent && (note.canSend && room > 0 ? (
          <button type="button" className="m-btn m-btn-primary gw-wide" disabled={busy} onClick={() => void send()} data-nudge-send>
            {busy ? "Sending…" : `Send to ${x.first}`}
          </button>
        ) : (
          <p className="gw-room" role="status">
            {room <= 0 ? "You've sent today's invites. More tomorrow." : note.why ?? "Merlin can't email them from here."}
          </p>
        ))}
      </div>
    </div>
  );
}
