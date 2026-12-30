"use client";

/**
 * Home's "Your map" card (lib/grow.ts growTile, lib/growCore.ts mapCardWords; owner, Dec 16, 2026: show the payoff and
 * the next move, not stats). A short card: the color tab, one headline that states a fact with the member's own numbers
 * ("You know 340 fractionals. 28 are on Merlin.", or "You know someone at 4 of your targets." with up to 3 chips and "+N",
 * a locked one as "This company"), at most one line naming the faces as people to invite, the faces of strong fractionals
 * they know who aren't on Merlin, "Build your network" (the invite sheet with exactly those faces ticked) and "See your map",
 * then "Find more": each source that finds more, connected or one tap away. The chips and faces change every 2 days
 * (lib/growCore.ts mapRotate), a company with a new signal first.
 * How Merlin finds them sits behind "How this works". Real counts only; never a whole-dataset total.
 */
import { useEffect, useState, type CSSProperties } from "react";
import { loadGrowTile, openInviteKnown } from "../growStore";
import { useApp } from "../shell/pages";
import { openWarmMap } from "./data";
import { Failed, Loading } from "../states";
import { HowThis } from "../HowThis";
import { CoLogo, Av } from "./parts";
import { onPathsChanged } from "../network/usePaths";
import { CompanyLogo } from "../../ui/shared";
import { FindMore } from "./FindMore";
import "./grow.css";

type Tile = Exclude<Awaited<ReturnType<typeof loadGrowTile>>, { error: string }>;

export function GrowTile({ preload, onHead, onlyNew = false }: { preload?: Tile; /** Under the daily loop: no card that only says no fractional was found yet. */ onlyNew?: boolean; /** Folded under the daily loop (Fold.tsx): the row says the card's own headline. */ onHead?: (head: string) => void }) {
  const c = useApp();
  const [t, setT] = useState<Tile | null>(preload ?? null);
  const [failed, setFailed] = useState(false);
  const [ask, setAsk] = useState(0);
  useEffect(() => {
    if (preload) return;
    let live = true;
    void loadGrowTile().then((r) => {
      if (!live) return;
      if ("error" in r) setFailed(true);
      else (setT(r), onHead?.(r.card.head));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preload, ask]);
  // Who they know changed: the map's numbers and faces are read again, in place.
  useEffect(() => onPathsChanged(() => setAsk((n) => n + 1)), []);
  const retry = () => (setFailed(false), setT(null), setAsk((n) => n + 1));
  // Its place on Home is held from the first draw (owner, 2026-12-11): the tile in bones while it loads, the same size,
  // so Home never draws without it and then pushes everything under it down. A failed read says so, with Try again.
  if (failed)
    return (
      <section className="m-panel gt" data-grow-tile="failed">
        <Failed what="Your map" retry={retry} />
      </section>
    );
  if (!t)
    return (
      <div className="gt-wait" data-grow-tile="loading">
        <Loading line="Loading your map" shape="tile" retry={retry} />
      </div>
    );
  const k = t.card;
  const faces = k.faces;
  // Nothing to show is no card (owner, Dec 21, 2026): no fractional, no target with a warm path and no one to invite, so
  // no "No fractionals in your sources yet". The path's network step asks for the network instead.
  if (!faces.length && !k.targets.length && !k.invite && !t.counts.fractionals) return null;
  if (onlyNew && /^(No fractionals in|Merlin hasn't seen)/.test(k.head)) return null;
  return (
    <section className="m-panel m-tabbed gt" aria-labelledby="gt-h" data-grow-tile data-paths={t.counts.paths}>
      <p className="m-eyebrow tab" id="gt-tab">
        {k.tab}
      </p>
      <h2 className="m-h3 gt-head" id="gt-h" data-map-head>
        {k.head}
      </h2>
      {k.targets.length > 0 && (
        // Up to 3 chips, then "+N" (it opens your map): the chips and N always add up to the headline's count.
        <ul className="gt-cos" aria-label="Targets where you have connections" data-map-targets={k.targets.length + (k.more ?? 0)}>
          {k.targets.map((co) => {
            if (!co.name)
              return (
                <li key={co.id}>
                  <button type="button" className="gt-co gt-co-locked" onClick={() => openWarmMap(c)} aria-label="This company, locked. See your map" data-map-target data-locked>
                    <span className="m-logo gt-co-lock" style={{ "--s": "28px" } as CSSProperties} aria-hidden="true">
                      ?
                    </span>
                    <span>This company</span>
                  </button>
                </li>
              );
            const name = co.name;
            const i = c.byId.get(co.id);
            return (
              <li key={co.id}>
                <button type="button" className="gt-co" onClick={() => c.openCompany(co.id)} aria-label={`Open ${name}`} data-map-target>
                  {i ? (
                    <CoLogo i={i} s={28} name={name} />
                  ) : (
                    <span className="m-logo" style={{ "--s": "28px" } as CSSProperties} aria-hidden="true">
                      <CompanyLogo name={name} domain={null} seed={co.id} />
                    </span>
                  )}
                  <span>{name}</span>
                </button>
              </li>
            );
          })}
          {(k.more ?? 0) > 0 && (
            <li>
              <button type="button" className="gt-co gt-co-more" onClick={() => openWarmMap(c)} aria-label={`${k.more} more targets. See your map`} data-map-more={k.more}>
                <span>+{k.more}</span>
              </button>
            </li>
          )}
        </ul>
      )}
      {k.line && <p className="gt-line">{k.line}</p>}
      {faces.length > 0 && (
        <ul className="gt-faces" aria-label="Fractionals you know who aren't on Merlin yet" data-map-faces={faces.length}>
          {faces.map((f) => (
            <li key={f.id} title={`${f.name}: ${f.why}`}>
              <Av name={f.name} s={44} />
              <span className="gt-face-n">{f.name.split(" ")[0]}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="gt-acts">
        {k.invite && (
          <button type="button" className="m-btn m-btn-primary" onClick={() => openInviteKnown(faces.map((f) => f.id))} data-invite-more>
            {k.invite}
          </button>
        )}
        <button type="button" className={`m-btn ${k.invite ? "m-btn-secondary" : "m-btn-primary"}`} onClick={() => openWarmMap(c)} data-see-map>
          See your map
        </button>
      </div>
      <FindMore find={k.find} />
      <HowThis>
        Merlin looks through your own sources for fractionals: a title like Fractional or Interim, an advisory firm, a fractional firm&apos;s email, or a seat on Merlin&apos;s record. Only you see who. Nothing is sent until you tap Invite. When they join, the companies they held seats at become your warm paths.
      </HowThis>
    </section>
  );
}
