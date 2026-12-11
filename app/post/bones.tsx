"use client";

/**
 * The app's one way to wait (owner, 2026-12-11: "like LinkedIn"). While a page's data is on its way the shell and the
 * page's name show at once, and where the content will be the page's own shape is drawn in soft bars ("bones") with a
 * light sweep moving left to right. The content then takes the bones' place with no jump in the frame.
 *
 *   Bone     one bar, circle or pill
 *   Bones    a page's shape, made of bones: a table, a grid of cards, a list, a record (a company), Home, a board,
 *            a side panel, a form (Settings), a few lines where only a little is coming, Your strongest warm paths (ui3/GrowMap.tsx),
 *            Home's map tile (ui3/GrowTile.tsx), or My Network (the map, then its four cards, then its list)
 *
 * Every bone is decoration (aria-hidden). The region that holds them says what is loading (states.tsx Loading:
 * role="status", aria-busy and a label only a screen reader gets). The sweep stands still for reduced motion (bones.css).
 */
import type { CSSProperties, ReactNode } from "react";
import "./bones.css";

export type BoneShape = "table" | "cards" | "list" | "record" | "home" | "board" | "panel" | "form" | "lines" | "map" | "tile" | "network";

type Size = number | string;
const px = (v: Size | undefined) => (typeof v === "number" ? `${v}px` : v);

/** One bone. `w` and `h` in px (or any CSS length); `r`: "pill" or "circle"; `soft`: the lighter tone. */
export function Bone({ w, h, r, soft, className, style }: { w?: Size; h?: Size; r?: "pill" | "circle"; soft?: boolean; className?: string; style?: CSSProperties }) {
  return <span className={`bn-b${r ? ` bn-${r}` : ""}${soft ? " bn-soft" : ""}${className ? ` ${className}` : ""}`} style={{ width: px(w), height: px(h), ...style }} aria-hidden="true" />;
}

/* Widths that vary from row to row, the same on every draw (never random: the server and the browser draw the same). */
const NAME = [190, 148, 175, 125, 162, 137, 182, 114, 156, 170, 131, 186];
const SUB = [74, 94, 79, 106, 66, 88, 110, 86, 101, 70, 92, 82];
const COL = [86, 115, 72, 98, 120, 94, 110, 79, 102, 90, 108, 76];
const PILL = [90, 70, 83, 59, 77, 65, 86, 54, 74, 68, 80, 62];
const at = (xs: number[], k: number) => xs[k % xs.length];
const seq = (n: number) => Array.from({ length: Math.max(1, n) }, (_, k) => k);

/** The words of a card: a title bar and lines under it. */
const Lines = ({ k = 0, n = 3 }: { k?: number; n?: number }) => (
  <span className="bn-lines">
    {seq(n).map((j) => (
      <Bone key={j} h={j ? 10 : 14} soft={j > 0} w={`${[62, 92, 78, 54, 84][(k + j) % 5]}%`} />
    ))}
  </span>
);

/** A row of pill filters, and one wide pill at the right. */
const Pills = ({ wide = true }: { wide?: boolean }) => (
  <div className="bn-pillrow">
    {[132, 108, 148, 96].map((w, k) => (
      <Bone key={k} r="pill" w={w} h={36} />
    ))}
    {wide && <Bone r="pill" w={280} h={36} className="bn-pill-wide" />}
  </div>
);

/** A table in its white card: a header row, then rows of 60px (a logo circle, a two-line name, bars and pills). */
function Table({ rows }: { rows: number }) {
  return (
    <div className="bn-card bn-table">
      <div className="bn-tr bn-th">
        <span />
        <Bone w={90} h={8} soft />
        <Bone w={54} h={8} soft className="bn-c2" />
        <Bone w={72} h={8} soft className="bn-c3" />
        <Bone w={48} h={8} soft className="bn-c4" />
        <Bone w={42} h={8} soft className="bn-c5" />
        <Bone w={36} h={8} soft />
      </div>
      {seq(rows).map((k) => (
        <div key={k} className="bn-tr">
          <Bone r="circle" w={32} h={32} />
          <span className="bn-two">
            <Bone w={at(NAME, k)} h={12} />
            <Bone w={at(SUB, k)} h={8} soft />
          </span>
          <Bone w={at(COL, k)} h={10} className="bn-c2" />
          <span className="bn-pair bn-c3">
            <Bone r="pill" w={76} h={20} soft />
            <Bone r="pill" w={at(PILL, k)} h={20} />
          </span>
          <Bone w={at(COL, k + 5)} h={10} className="bn-c4" />
          <Bone w={at(PILL, k + 3)} h={10} className="bn-c5" />
          <Bone r="pill" w={84} h={26} />
        </div>
      ))}
    </div>
  );
}

/** Cards in a grid: an icon, a title and lines, one pill. */
function Cards({ rows }: { rows: number }) {
  return (
    <div className="bn-grid" style={{ "--bn-n": Math.min(rows, 5) } as CSSProperties}>
      {seq(rows).map((k) => (
        <div key={k} className="bn-card bn-tile">
          <Bone r="circle" w={32} h={32} />
          <Lines k={k} />
          <Bone r="pill" w={at(PILL, k) + 30} h={28} soft />
        </div>
      ))}
    </div>
  );
}

/** A list of row cards: a mark, two lines, and a pill at the right. */
function List({ rows }: { rows: number }) {
  return (
    <div className="bn-stack">
      {seq(rows).map((k) => (
        <div key={k} className="bn-card bn-row">
          <Bone r="circle" w={40} h={40} />
          <span className="bn-two">
            <Bone w={at(NAME, k) + 40} h={14} />
            <Bone w={at(SUB, k) + 120} h={10} soft />
          </span>
          <Bone r="pill" w={at(PILL, k) + 30} h={32} className="bn-end" />
        </div>
      ))}
    </div>
  );
}

/** One thing in full (a company, a person, a deal): its head, then panels in two columns. */
function Record() {
  return (
    <div className="bn-record">
      <div className="bn-rec-head">
        <Bone w={56} h={56} className="bn-logo" />
        <span className="bn-two">
          <Bone w={260} h={24} />
          <Bone w={340} h={12} soft />
        </span>
        <Bone r="pill" w={150} h={44} className="bn-end" />
      </div>
      <div className="bn-cols">
        <div className="bn-stack">
          <div className="bn-card bn-pad">
            <Lines n={4} />
            <span className="bn-pair">
              <Bone r="pill" w={120} h={32} />
              <Bone r="pill" w={96} h={32} soft />
            </span>
          </div>
          <div className="bn-card bn-pad">
            <Lines k={2} n={5} />
          </div>
          <div className="bn-card bn-pad">
            <Lines k={1} n={4} />
          </div>
        </div>
        <div className="bn-stack">
          <div className="bn-card bn-pad">
            <Lines k={3} n={4} />
          </div>
          <div className="bn-card bn-pad">
            <Lines k={4} n={3} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Home's map tile (ui3/GrowTile.tsx): its name, its line, two numbers, the layers line and its two buttons. */
function TileCard() {
  return (
    <div className="bn-card bn-pad bn-tilecard">
      <Bone w={84} h={10} soft />
      <Bone w={380} h={14} />
      <span className="bn-nums">
        {[0, 1].map((k) => (
          <span key={k} className="bn-two">
            <Bone w={k ? 92 : 40} h={36} />
            <Bone w={k ? 78 : 190} h={10} soft />
          </span>
        ))}
      </span>
      <Bone w={120} h={12} soft />
      <span className="bn-pair">
        <Bone r="pill" w={150} h={44} />
        <Bone r="pill" w={220} h={44} soft />
      </span>
    </div>
  );
}

/**
 * Your strongest warm paths (ui3/GrowMap.tsx): the line of counts, the list of the top five (a tile, a name and its way
 * in, a chip and a button each) with See all under it, the small map beside it on a wide screen, then the invite strip.
 */
function MapShape() {
  return (
    <div className="bn-map">
      <span className="bn-mapsum">
        {seq(2).map((k) => (
          <Bone key={k} w={at([150, 230], k)} h={16} />
        ))}
      </span>
      <div className="bn-mapgrid">
        <div className="bn-card bn-pad bn-maplist">
          <Bone w={260} h={24} />
          <Bone w={300} h={10} soft />
          {seq(5).map((k) => (
            <span key={k} className="bn-rowhead bn-maprow">
              <Bone w={44} h={44} />
              <span className="bn-two">
                <Bone w={at(NAME, k)} h={14} />
                <Bone w={at(SUB, k) + 150} h={10} soft />
              </span>
              <Bone r="pill" w={at(PILL, k) + 40} h={26} soft className="bn-end" />
              <Bone r="pill" w={96} h={44} />
            </span>
          ))}
          <Bone r="pill" w="100%" h={48} />
        </div>
        <div className="bn-card bn-pad bn-mapside">
          <Bone w={220} h={20} />
          <div className="bn-mapdraw">
            <span className="bn-orbit bn-o2" />
            <span className="bn-orbit bn-o1" />
            <Bone r="circle" w={64} h={64} />
          </div>
          {seq(3).map((k) => (
            <Bone key={k} w={at(COL, k) + 60} h={10} soft />
          ))}
        </div>
      </div>
      <div className="bn-card bn-mapstrip">
        <Bone r="circle" w={36} h={36} />
        <span className="bn-two">
          <Bone w={260} h={14} />
          <Bone w={340} h={10} soft />
        </span>
        <Bone r="pill" w={150} h={44} className="bn-end" />
      </div>
    </div>
  );
}

/** My Network's four cards (the filters): an icon, a name and a line, and the number at the right. */
function Kpis() {
  return (
    <div className="bn-kpis">
      {seq(4).map((k) => (
        <div key={k} className="bn-card bn-kpi">
          <Bone r="circle" w={36} h={36} soft />
          <span className="bn-two">
            <Bone w={at(NAME, k)} h={14} />
            <Bone w={at(SUB, k) + 100} h={10} soft />
          </span>
          <Bone w={32} h={36} className="bn-end" />
        </div>
      ))}
    </div>
  );
}

/** Home: the day's numbers in one panel, then the next steps. */
function HomeShape() {
  return (
    <div className="bn-stack bn-home">
      <TileCard />
      <div className="bn-card bn-pad">
        <span className="bn-split">
          <span className="bn-two">
            <Bone w={250} h={18} />
            <Bone w={380} h={10} soft />
          </span>
          <Bone w={240} h={8} r="pill" className="bn-end" />
        </span>
        {seq(3).map((k) => (
          <div key={k} className="bn-step">
            <Bone r="circle" w={32} h={32} />
            <Lines k={k} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A board: the totals, then columns of cards. */
function Board({ rows }: { rows: number }) {
  return (
    <div className="bn-stack">
      <div className="bn-card bn-totals">
        {seq(3).map((k) => (
          <span key={k} className="bn-two">
            <Bone w={at(SUB, k) - 20} h={10} soft />
            <Bone w={64} h={18} />
          </span>
        ))}
      </div>
      <Pills wide={false} />
      <div className="bn-board">
        {seq(5).map((c) => (
          <div key={c} className="bn-lane">
            <Bone w={at(SUB, c)} h={12} />
            {seq(Math.max(1, rows - (c % 3))).map((k) => (
              <div key={k} className="bn-card bn-deal">
                <Lines k={c + k} n={2} />
                <Bone r="pill" w={at(PILL, c + k)} h={20} soft />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** A side panel or a sheet: its title, what it says, and its buttons. */
function Panel({ rows }: { rows: number }) {
  return (
    <div className="bn-panel">
      <span className="bn-rowhead">
        <Bone r="circle" w={40} h={40} />
        <span className="bn-two">
          <Bone w={180} h={14} />
          <Bone w={120} h={10} soft />
        </span>
      </span>
      {seq(rows).map((k) => (
        <Lines key={k} k={k} n={3} />
      ))}
      <span className="bn-pair">
        <Bone r="pill" w={140} h={40} />
        <Bone r="pill" w={100} h={40} soft />
      </span>
    </div>
  );
}

/** A form (Settings): the sections at the left, the rows with their switches at the right. */
function Form({ rows }: { rows: number }) {
  return (
    <div className="bn-form">
      <div className="bn-form-nav">
        {seq(8).map((k) => (
          <span key={k} className="bn-rowhead">
            <Bone r="circle" w={20} h={20} soft />
            <span className="bn-two">
              <Bone w={at(COL, k)} h={12} />
              <Bone w={at(SUB, k)} h={8} soft />
            </span>
          </span>
        ))}
      </div>
      <div className="bn-stack">
        <span className="bn-two bn-form-head">
          <Bone w={220} h={28} />
          <Bone w={420} h={12} soft />
        </span>
        {seq(rows).map((k) => (
          <div key={k} className="bn-card bn-row bn-field">
            <Bone w={52} h={52} className="bn-logo" />
            <span className="bn-two">
              <Bone w={at(NAME, k) + 30} h={16} />
              <Bone w={at(SUB, k) + 180} h={10} soft />
              <Bone r="pill" w={at(PILL, k)} h={20} soft />
            </span>
            <Bone r="pill" w={44} h={24} className="bn-end" />
          </div>
        ))}
      </div>
    </div>
  );
}

const ROWS: Record<BoneShape, number> = { table: 9, cards: 3, list: 5, record: 1, home: 1, board: 3, panel: 2, form: 5, lines: 3, map: 1, tile: 1, network: 3 };

/**
 * A page's shape in bones. `head`: the page's own name above them when the page that draws it is not here yet (its
 * words, so the name shows at once), or true for a bar where the name is not known. `pills`: the row of filters a list has.
 */
export function Bones({ shape = "list", rows, head, pills }: { shape?: BoneShape; rows?: number; head?: string | boolean; pills?: boolean }) {
  const n = rows ?? ROWS[shape];
  let body: ReactNode;
  if (shape === "table") body = <Table rows={n} />;
  else if (shape === "cards") body = <Cards rows={n} />;
  else if (shape === "record") body = <Record />;
  else if (shape === "home") body = <HomeShape />;
  else if (shape === "board") body = <Board rows={n} />;
  else if (shape === "panel") body = <Panel rows={n} />;
  else if (shape === "form") body = <Form rows={n} />;
  else if (shape === "lines") body = <Lines n={n} />;
  else if (shape === "map") body = <MapShape />;
  else if (shape === "tile") body = <TileCard />;
  else if (shape === "network")
    body = (
      <>
        <MapShape />
        <Kpis />
        <List rows={n} />
      </>
    );
  else body = <List rows={n} />;
  return (
    <>
      {head ? (
        <div className={`bn-head${shape === "home" ? " bn-head-home" : ""}`}>
          {typeof head === "string" ? <p className="bn-title">{head}</p> : <Bone w={shape === "home" ? 300 : 240} h={shape === "home" ? 36 : 28} />}
          <Bone w={shape === "home" ? 520 : 360} h={12} soft />
        </div>
      ) : null}
      <div className={`bn-shape bn-${shape}-shape`} aria-hidden="true">
        {pills && <Pills />}
        {body}
      </div>
    </>
  );
}
