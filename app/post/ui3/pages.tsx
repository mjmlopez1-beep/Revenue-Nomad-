"use client";

import type { BoneShape } from "../bones";
import { PageShell, type Template } from "./frames";

/** The new design's own pages, by key (head.ts UI3_BUILT lists the ones built). Each loads on its own. */
import dynamic from "next/dynamic";
import type { Ui3PageKey } from "./head";
import { Wait } from "./parts";
import "./pages.css";
import { isUi3WorkKey } from "./work/pages";
export type { Ui3PageKey };

/** A page whose code is on its way: its name (the menu's) at once, and its own shape in bones (../bones.tsx). */
const waitOf = (template: Template, shape: BoneShape, head: string | boolean, line: string, pills = false) => {
  const W = () => (
    <PageShell template={template}>
      <Wait big line={line} shape={shape} head={head} pills={pills} />
    </PageShell>
  );
  return W;
};
const Home = dynamic(() => import("./Home").then((m) => m.Ui3Home), { ssr: false, loading: waitOf("summary", "home", true, "Loading Home") });
const Targets = dynamic(() => import("./Targets").then((m) => m.Ui3Targets), { ssr: false, loading: waitOf("list", "table", "Target Companies", "Loading your companies", true) });
const Company = dynamic(() => import("./Company").then((m) => m.Ui3Company), { ssr: false, loading: waitOf("record", "record", false, "Loading the company") });
const Network = dynamic(() => import("./Network").then((m) => m.Ui3Network), { ssr: false, loading: waitOf("list", "network", "My Network", "Loading your network") });
const Warm = dynamic(() => import("./Warm").then((m) => m.Ui3Warm), { ssr: false, loading: waitOf("list", "list", "Warm Paths", "Loading your warm paths") });
const WorkPage = dynamic(() => import("./work/WorkPage").then((m) => m.WorkPage), { ssr: false, loading: waitOf("list", "list", true, "Loading the page") });
const Crystal = dynamic(() => import("./Crystal").then((m) => m.Ui3Crystal), { ssr: false, loading: waitOf("list", "list", "Crystal Ball", "Reading your Crystal Ball") });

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
