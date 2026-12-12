"use client";

/**
 * Home's map tile (lib/grow.ts growTile): "Your map: X fractionals you know, Y warm paths, +N this week", and the
 * warm paths by layer ("12 through someone you know, 5 through a fractional on Merlin": lib/growCore.ts layerLine),
 * with See your map (My Network, where the map comes first) and Invite more fractionals. Real counts only:
 * they go down when a fractional leaves.
 */
import { useEffect, useState } from "react";
import { loadGrowTile, openInviteKnown } from "../growStore";
import { useApp } from "../shell/pages";
import { Failed, Loading } from "../states";
import "./grow.css";
import { Num } from "../../ui/Num";

type Tile = Exclude<Awaited<ReturnType<typeof loadGrowTile>>, { error: string }>;

export function GrowTile({ preload }: { preload?: Tile }) {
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
      else setT(r);
    });
    return () => {
      live = false;
    };
  }, [preload, ask]);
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
  const k = t.counts;
  return (
    <section className="m-panel gt" aria-label={t.words.line} data-grow-tile>
      <h2 className="gt-h">{t.words.head}</h2>
      {t.words.why && <p className="gt-why">{t.words.why}</p>}
      {/* The counts are a list of numbers with their units, marked as the map marks its own (GrowMap's gm-stats): not lines of the card. */}
      <div className="gt-row" role="list" data-tile-counts>
        <div role="listitem">
          <b>
            <Num n={k.fractionals} />
          </b>
          <span>{t.words.fr}</span>
        </div>
        <div role="listitem">
          <b>
            <Num n={k.paths} />
          </b>
          <span>{t.words.paths}</span>
        </div>
        {t.words.week && (
          <span className="gt-up" role="listitem">
            {t.words.week}
          </span>
        )}
      </div>
      {t.words.layers && (
        <p className="gt-layers" data-tile-layers>
          {t.words.layers}
        </p>
      )}
      <div className="gt-acts">
        <button type="button" className="m-btn m-btn-primary" onClick={() => c.openPage("warm")} data-see-map>
          See your map
        </button>
        <button type="button" className="m-btn m-btn-secondary" onClick={openInviteKnown} data-invite-more>
          Invite more fractionals
        </button>
      </div>
    </section>
  );
}
