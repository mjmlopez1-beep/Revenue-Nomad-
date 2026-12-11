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
import "./grow.css";

type Tile = Exclude<Awaited<ReturnType<typeof loadGrowTile>>, { error: string }>;

export function GrowTile({ preload }: { preload?: Tile }) {
  const c = useApp();
  const [t, setT] = useState<Tile | null>(preload ?? null);
  useEffect(() => {
    if (preload) return;
    let live = true;
    void loadGrowTile().then((r) => live && !("error" in r) && setT(r));
    return () => {
      live = false;
    };
  }, [preload]);
  if (!t) return null;
  const k = t.counts;
  return (
    <section className="m-panel gt" aria-label={t.words.line} data-grow-tile>
      <h2 className="gt-h">{t.words.head}</h2>
      {t.words.why && <p className="gt-why">{t.words.why}</p>}
      {/* The counts are a list of numbers with their units, marked as the map marks its own (GrowMap's gm-stats): not lines of the card. */}
      <div className="gt-row" role="list" data-tile-counts>
        <div role="listitem">
          <b>{k.fractionals.toLocaleString("en-US")}</b>
          <span>{t.words.fr}</span>
        </div>
        <div role="listitem">
          <b>{k.paths.toLocaleString("en-US")}</b>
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
        <button type="button" className="m-btn m-btn-primary" onClick={() => c.openPage("network")} data-see-map>
          See your map
        </button>
        <button type="button" className="m-btn m-btn-secondary" onClick={openInviteKnown} data-invite-more>
          Invite more fractionals
        </button>
      </div>
    </section>
  );
}
