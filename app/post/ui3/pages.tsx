"use client";

import { PageShell } from "./frames";

/** The new design's own pages, by key (head.ts UI3_BUILT lists the ones built). Each loads on its own. */
import dynamic from "next/dynamic";
import type { Ui3PageKey } from "./head";
import { Wait } from "./parts";
import "./pages.css";
import { isUi3WorkKey } from "./work/pages";
export type { Ui3PageKey };

const wait = () => (
  <PageShell template="list">
    <Wait />
  </PageShell>
);
const Home = dynamic(() => import("./Home").then((m) => m.Ui3Home), { ssr: false, loading: wait });
const Targets = dynamic(() => import("./Targets").then((m) => m.Ui3Targets), { ssr: false, loading: wait });
const Company = dynamic(() => import("./Company").then((m) => m.Ui3Company), { ssr: false, loading: wait });
const Network = dynamic(() => import("./Network").then((m) => m.Ui3Network), { ssr: false, loading: wait });
const Warm = dynamic(() => import("./Warm").then((m) => m.Ui3Warm), { ssr: false, loading: wait });
const WorkPage = dynamic(() => import("./work/WorkPage").then((m) => m.WorkPage), { ssr: false, loading: wait });
const Crystal = dynamic(() => import("./Crystal").then((m) => m.Ui3Crystal), { ssr: false, loading: wait });

/**
 * Fetch every page's code once the whole table is here and the page is idle (TradingPost), so a sidebar
 * click draws the page at once instead of the loading drawing while its code downloads.
 */
export function preloadUi3() {
  for (const f of [
    () => import("./Home"),
    () => import("./Crystal"),
    () => import("./Targets"),
    () => import("./Company"),
    () => import("./Network"),
    () => import("./Warm"),
    () => import("./work/WorkPage"),
    () => import("./work/pipeline/PipelinePage"),
    () => import("./work/workflows/WorkflowsPage"),
    () => import("./work/contracts/ContractsPage"),
    () => import("./work/community/CommunityPage"),
  ])
    void f().catch(() => {});
}

export function Ui3Page({ k }: { k: Ui3PageKey }) {
  if (k === "home") return <Home />;
  if (k === "crystal") return <Crystal />;
  if (k === "targets") return <Targets />;
  if (k === "company") return <Company />;
  if (k === "network") return <Network />;
  if (k === "warm") return <Warm />;
  if (isUi3WorkKey(k)) return <WorkPage k={k} />;
  return null;
}
