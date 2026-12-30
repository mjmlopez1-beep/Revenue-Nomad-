/** A small shell with three pages, for scripts/test-place.mts only: the real app/ui/place.ts and layer.tsx, nothing else of the app. */
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useLayer } from "../app/ui/layer";
import { goBack, openFresh, ownPop, usePlace, usePlaceScroll, usePlaceShell } from "../app/ui/place";

type Go = (p: string, how?: "tap" | "link" | "close") => void;
const deals = ["d1", "d2"];
const count = (k: string) => ((window as unknown as Record<string, number>)[k] = ((window as unknown as Record<string, number>)[k] ?? 0) + 1);

function Drawer({ id, close, go }: { id: string; close: () => void; go: Go }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, { onEscape: close });
  return (
    <div ref={ref} id="drawer" style={{ position: "fixed", right: 0, top: 0, background: "#eee" }}>
      Deal {id}
      <button id="route" onClick={() => go("warm", "link")}>See the route</button>
      <button id="x" onClick={close}>Close</button>
    </div>
  );
}
function Pipeline({ go }: { go: Go }) {
  const [view, setView] = usePlace<string>("pipeline.view", "board", { ok: (v) => ["board", "table"].includes(v) });
  const [q, setQ] = usePlace<string>("pipeline.q", "");
  const [deal, setDeal] = usePlace<string | null>("pipeline.deal", null, { sheet: true, ok: (v) => !v || deals.includes(v) });
  const [picks, setPicks] = usePlace<string[]>("pipeline.stages", []);
  const [bad, setBad] = usePlace<string>("pipeline.note", "");
  const box = useRef<HTMLDivElement>(null);
  usePlaceScroll("pipeline.box", box);
  const [ready, setReady] = useState(false);
  useEffect(() => void setTimeout(() => setReady(true), 300), []);
  return (
    <div>
      <p id="where">{[view, q, picks.join("+"), bad.length].join("|")}</p>
      <button id="table" onClick={() => setView("table")}>Table</button>
      <input id="q" value={q} onChange={(e) => setQ(e.target.value)} />
      <button id="pick" onClick={() => setPicks((x) => [...x, "late"])}>Late</button>
      <button id="long" onClick={() => setBad("x".repeat(500))}>Long</button>
      <button id="open" onClick={() => (count("opens"), setDeal("d2"))}>Open</button>
      <div ref={box} id="box" style={{ height: 100, overflow: "auto" }}><div style={{ height: 900 }} /></div>
      <div style={{ height: ready ? 3000 : 10 }} />
      <button id="link" onClick={() => go("warm", "link")}>Warm paths</button>
      {deal && <Drawer id={deal} close={() => setDeal(null)} go={go} />}
    </div>
  );
}
function Warm({ go }: { go: Go }) {
  const [tab, setTab] = usePlace<string>("warm.tab", "list");
  return (
    <div>
      <p id="where">{tab}</p>
      <button id="map" onClick={() => setTab("map")}>Map</button>
      <button id="back" onClick={() => goBack(() => go("pipeline"))}>Back</button>
      <button id="close" onClick={() => go("home", "close")}>X</button>
    </div>
  );
}
const Home = () => <p id="where">home</p>;

function Shell({ who }: { who: string }) {
  const [page, setPage] = useState(() => new URLSearchParams(location.search).get("p") ?? "home");
  const skip = useRef(true);
  const mine = useRef(false);
  usePlaceShell(who, page);
  const href = page === "home" ? location.pathname : `?p=${page}`;
  useEffect(() => {
    if (skip.current) return void (skip.current = false);
    const now = new URLSearchParams(location.search).get("p") ?? "home";
    if (now === page) return;
    const d = (history.state?.tpd as number) ?? 0;
    if (page === "home" && d > 0) {
      ownPop();
      mine.current = true;
      history.go(-1);
    } else history.pushState({ tpd: page === "home" ? 0 : 1 }, "", href);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);
  useEffect(() => {
    const on = () => {
      if (mine.current) return void (mine.current = false);
      setPage(new URLSearchParams(location.search).get("p") ?? "home");
    };
    addEventListener("popstate", on);
    return () => removeEventListener("popstate", on);
  }, []);
  const go: Go = (p, how) => {
    if (how === "tap") openFresh();
    if (p !== page) scrollTo(0, 0);
    setPage(p);
  };
  return (
    <div>
      {["home", "pipeline", "warm"].map((p) => <button key={p} id={`nav-${p}`} onClick={() => go(p, "tap")}>{p}</button>)}
      {page === "pipeline" ? <Pipeline go={go} /> : page === "warm" ? <Warm go={go} /> : <Home />}
    </div>
  );
}
history.scrollRestoration = "manual";
const root = createRoot(document.getElementById("root")!);
const draw = (who: string) => root.render(<Shell who={who} />);
(window as unknown as { draw: typeof draw }).draw = draw;
draw((window as unknown as { WHO?: string }).WHO ?? "m1");
