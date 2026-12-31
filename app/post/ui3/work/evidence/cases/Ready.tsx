"use client";
/** The page is ready: use it, change a line, add page 2, and pick a look, a logo and a color. */
import { useOver } from "../../../../../ui/instant";
import { useToast } from "../../../../../ui/shared";
import { Paper } from "../../../../../c/Paper";
import { PALETTE } from "@/lib/cases/color";
import { LOOKS } from "@/lib/cases/types";
import { WIc } from "../../icons";
import * as api from "./api";
import { HideSwitch } from "./Check";
import { docOf, nameOf, theirs } from "./model";
import { Shot } from "./Shot";

const ADDS = [
  ["chart", "Yearly chart"],
  ["owned", "What you owned"],
  ["steps", "Dates"],
  ["quote2", "Second quote"],
  ["still", "Still running"],
] as const;

export function Ready({ row: held, view, onRow, onUse, onChange, onDetail }: { row: api.CaseRow; view: api.CasesView; onRow: (r: api.CaseRow) => void; onUse: () => void; onChange: () => void; onDetail: () => void }) {
  const toast = useToast();
  const row = useOver(api.rowLane, held);
  const c = row.c;
  const d = docOf(c, view.me);
  const left = ADDS.filter(([k]) => !row.c.page[k] || (row.c.page[k] as unknown[]).length === 0);
  const put = async (f: Record<string, unknown>) => {
    const r = await api.tapRow(row.id, Object.keys(f).join(), (x) => ({ ...x, page: { ...x.page, ...f } }), () => api.save({ id: row.id, ...f }), onRow);
    if (!r.ok && !r.overtaken) toast(r.message, true);
  };
  const brand = row.c.clientNamed ? row.c.page.brand : undefined;
  return (
    <div className="cst-rd" data-ready>
      <div>
        <h1>{`${theirs(nameOf(row.c))} case study is ready`}</h1>
        <div className="cst-acts">
          <button type="button" className="m-btn m-btn-primary cst-b1" onClick={onUse} data-use>
            Use it
          </button>
          <button type="button" className="m-btn m-btn-secondary cst-b1" onClick={onChange}>
            Change a line
          </button>
        </div>
        {left.length && !row.c.page.later ? (
          <section className="cst-card" data-detail>
            <span className="cst-tab">About 3 minutes</span>
            <div>
              <h2>{d.pages === 2 ? "Add the rest of the detail" : "Add a second page with the detail"}</h2>
              <div className="cst-adds">
                {left.map(([k, t]) => (
                  <span key={k}>
                    <WIc n="plus" /> {t}
                  </span>
                ))}
              </div>
              <div className="cst-acts">
                <button type="button" className="m-btn m-btn-primary" onClick={onDetail}>
                  Add the detail
                </button>
                <button type="button" className="m-btn m-btn-secondary" onClick={() => void put({ later: true })}>
                  Not now
                </button>
              </div>
            </div>
          </section>
        ) : left.length ? (
          <button type="button" className="cst-lk gr cst-more" onClick={onDetail}>
            Add the detail
          </button>
        ) : null}
        <h3 className="cst-h3">Look</h3>
        <div className="cst-looks" role="radiogroup" aria-label="Look">
          {LOOKS.map((x) => (
            <button key={x.k} type="button" role="radio" aria-checked={d.look === x.k} className={d.look === x.k ? "on" : ""} data-look={x.k} onClick={() => void put({ look: x.k })}>
              <Shot d={{ ...d, look: x.k }} h={1.2} label={`The ${x.t.toLowerCase()} look`} />
              <b>{x.t}</b>
            </button>
          ))}
        </div>
        <h3 className="cst-h3">{d.logo ? "Logo and color" : "Color"}</h3>
        <div className="cst-brand">
          {d.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.logo} alt={`${nameOf(row.c)} logo`} />
          ) : null}
          <div className="cst-sws" role="radiogroup" aria-label="Color">
            {brand?.c ? <button type="button" role="radio" aria-checked={!c.page.color} aria-label={`${theirs(nameOf(row.c))} color`} className={c.page.color ? "" : "on"} style={{ background: brand.c }} onClick={() => void put({ color: "" })} /> : null}
            {PALETTE.map((x, i) => {
              const on = c.page.color ? c.page.color === x.k : !brand?.c && i === 0;
              return <button key={x.k} type="button" role="radio" aria-checked={on} aria-label={x.t} className={on ? "on" : ""} style={{ background: x.c }} onClick={() => void put({ color: x.k })} />;
            })}
          </div>
        </div>
        <HideSwitch row={row} onRow={onRow} />
      </div>
      <div className="cst-page">
        <Paper d={d} />
      </div>
    </div>
  );
}
