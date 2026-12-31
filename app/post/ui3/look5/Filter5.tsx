"use client";

/** Crystal Ball's Filter (RN_LOOK5): the ideal client, when it happened, and what matters to the member, on one panel. */
import { useEffect, useRef, useState } from "react";
import { Lane, useOver } from "../../../ui/instant";
import { useToast } from "../../../ui/shared";
import { TUNE_GROUPS, TUNE_WORDS, tuneFromWords, tunedCount, type RadarTune, type TuneStep } from "@/lib/radar/tune";
import { groupCounts, movedCount, withStep } from "../../crystal/crystalModel";
import { RADAR_RANGES, type RadarRange, type RadarView } from "@/lib/radar/types";
import type { AppCtx } from "../../shell/pages";
import { openPlans } from "../../Billing";
import { radarDelivery } from "../../PartnersSwitch";
import { icpWords } from "../../Fractionals";
import { useUi } from "../../ui";
import { GROUP_WORD } from "../signalWords";
import { plural } from "../model";
import { Side5 } from "./parts";

const lane5 = new Lane<RadarTune>("tune", "Your Crystal Ball settings");
const NORMAL: RadarTune = {};
export function Filter5({ c, view, tune: served, range, ranges, n, anyCo, onSignals, onClose }: { c: AppCtx; view: RadarView | null; tune: RadarTune | undefined; range: RadarRange | null; ranges: readonly RadarRange[]; /** Null: not known yet. */ n: number | null; anyCo: boolean; onSignals: (() => void) | null; onClose: () => void }) {
  const ui = useUi();
  const toast = useToast();
  const [held, setHeld] = useState<RadarTune>(served ?? NORMAL);
  useEffect(() => setHeld(served ?? NORMAL), [served]);
  const tune = useOver(lane5, held);
  // How many moved place after a change, said once the list is back.
  const before = useRef<string[] | null>(null);
  const [moved, setMoved] = useState<number | null>(null);
  const [ask, setAsk] = useState("");
  const [miss, setMiss] = useState(false);
  useEffect(() => {
    if (before.current && view) setMoved(movedCount(before.current, view.rows.map((r) => r.id)));
    before.current = null;
  }, [view]);
  const behind = groupCounts(view?.rows ?? []);
  const save = async (next: RadarTune) => {
    setMiss(false);
    setMoved(null);
    before.current = (view?.rows ?? []).map((x) => x.id);
    const r = await lane5.tap({ key: "tune", show: () => next, save: () => ui.act({ type: "radarTune", tune: next as Record<string, number> }, { quiet: true, silentError: true }).then((x) => ({ ok: x.ok, message: x.message, land: () => x.ok && setHeld(next) })) });
    if (r.overtaken) return;
    if (r.ok) c.shell.radar.reload();
    else toast(r.message || "That didn't save. Try again.", true);
  };
  const say = () => {
    const hits = tuneFromWords(ask);
    if (!hits.length) return setMiss(true);
    setAsk("");
    void save(hits.reduce((t, h) => withStep(t, h.group, h.step), tune));
  };
  const icp = icpWords(c.me.icp);
  return (
    <Side5
      title="Filter"
      onClose={onClose}
      foot={
        <button type="button" className="l5-go" onClick={onClose} data-filter-show>
          {n === null ? "Show companies" : n ? `Show ${plural(n, "company", "companies")}` : "Close"}
        </button>
      }
    >
      <section>
        <h3>Your ideal client</h3>
        <div className="l5-bar lime" data-filter-icp>
          <b>{anyCo || !icp ? "Any company" : icp}</b>
          <button type="button" onClick={c.openProfile}>
            {anyCo || !icp ? "Set up" : "Edit"}
          </button>
        </div>
      </section>
      {ranges.length > 1 && (
        <section>
          <h3 id="l5-when">When it happened</h3>
          <div className="l5-ch" role="group" aria-labelledby="l5-when">
            {ranges.map((r) => (
              <button key={r} type="button" aria-pressed={range === r} className={range === r ? "on" : ""} onClick={() => c.shell.setRadarRange(r)} data-range={r}>
                {RADAR_RANGES.find((x) => x.range === r)!.label}
              </button>
            ))}
          </div>
        </section>
      )}
      <section>
        <h3>What matters to you</h3>
        <ul className="l5-cnt">
          {TUNE_GROUPS.map((g) => {
            const at = tune[g.key] ?? 1;
            return (
              <li key={g.key} data-tune={g.key}>
                <b id={`l5-t-${g.key}`}>
                  {GROUP_WORD[g.key]}
                  {behind[g.key] ? <small>{plural(behind[g.key], "company", "companies")}</small> : null}
                </b>
                <span role="group" aria-labelledby={`l5-t-${g.key}`}>
                  {([0, 1, 2] as TuneStep[]).map((x) => (
                    <button key={x} type="button" aria-pressed={at === x} className={at === x ? "on" : ""} onClick={() => at !== x && void save(withStep(tune, g.key, x))}>
                      {TUNE_WORDS[x]}
                    </button>
                  ))}
                </span>
              </li>
            );
          })}
        </ul>
        <form className="l5-say-t" onSubmit={(e) => (e.preventDefault(), say())}>
          <input type="text" value={ask} onChange={(e) => (setAsk(e.target.value), setMiss(false))} aria-label="Say what matters more or less" placeholder="Open roles matter more" />
          <button type="submit" className="l5-bt">
            Set
          </button>
        </form>
        {(miss || moved !== null || tunedCount(tune) > 0) && (
          <div className="l5-say-r">
            <span role="status">{miss ? "Name a signal, like open roles." : moved !== null ? `${plural(moved, "company", "companies")} moved.` : ""}</span>
            {tunedCount(tune) > 0 && (
              <button type="button" className="l5-ln" onClick={() => void save({})} data-tune-reset>
                Reset
              </button>
            )}
          </div>
        )}
      </section>
      <section>
        <h3>By email and Slack</h3>
        <div className="l5-bar sand" data-filter-send>
          <b>{!view?.on ? "Off" : view.email ? radarDelivery(c.me, view.slack) : view.slack && c.me.radarSlack !== false ? "In Slack" : "Off"}</b>
          <button type="button" onClick={() => c.openPage("notifications")}>
            Change
          </button>
        </div>
        {c.me.plan?.name === "free" && (
          <div className="l5-bar gold">
            <b>Pro sends each signal to Slack</b>
            <button type="button" onClick={() => openPlans("radar")}>
              See Pro
            </button>
          </div>
        )}
      </section>
      {onSignals && (
        <section>
          <div className="l5-bar sand">
            <b>Your own signals</b>
            <button type="button" onClick={onSignals}>
              Edit signals
            </button>
          </div>
        </section>
      )}
    </Side5>
  );
}
