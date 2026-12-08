"use client";

/** The new design's Work and Community pages, by key (pages.ts). Each loads on its own, only while the new design is on. */
import dynamic from "next/dynamic";
import type { Ui3WorkKey } from "./pages";
import { Loading } from "../../states";

const wait = () => (
  <main className="tp-main tp-main-page u3 u3p w3 lt lt-list" data-template="list" aria-busy="true">
    <Loading />
  </main>
);
const PAGES: Partial<Record<Ui3WorkKey, React.ComponentType>> = {
  "w:proposals": dynamic(() => import("./proposals/ProposalsPage").then((m) => m.Ui3Proposals), { ssr: false, loading: wait }),
  "w:contracts": dynamic(() => import("./contracts/ContractsPage").then((m) => m.Ui3Contracts), { ssr: false, loading: wait }),
  "w:pipeline": dynamic(() => import("./pipeline/PipelinePage").then((m) => m.Ui3Pipeline), { ssr: false, loading: wait }),
  "w:workflows": dynamic(() => import("./workflows/WorkflowsPage").then((m) => m.Ui3Workflows), { ssr: false, loading: wait }),
  "w:evidence": dynamic(() => import("./evidence/EvidencePage").then((m) => m.Ui3Evidence), { ssr: false, loading: wait }),
};
const Community = dynamic(() => import("./community/CommunityPage").then((m) => m.Ui3Community), { ssr: false, loading: wait });

export function WorkPage({ k }: { k: Ui3WorkKey }) {
  if (k === "w:fractionals" || k === "w:messages") return <Community tab={k === "w:messages" ? "messages" : "fractionals"} />;
  const P = PAGES[k];
  return P ? <P /> : null;
}
