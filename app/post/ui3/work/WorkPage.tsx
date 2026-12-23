"use client";

/** The new design's Work and Community pages, by key (pages.ts). Each loads on its own, only while the new design is on. */
import dynamic from "next/dynamic";
import type { Ui3WorkKey } from "./pages";
import type { BoneShape } from "../../bones";
import { Loading } from "../../states";

/** A page whose code is on its way: its name at once, and its own shape in bones (../../bones.tsx). */
const waitOf = (title: string, shape: BoneShape = "list") => {
  const W = () => (
    <main className="tp-main tp-main-page u3 u3p w3 lt lt-list" data-template="list" aria-busy="true">
      <Loading big line={`Loading ${title}`} shape={shape} head={title} />
    </main>
  );
  return W;
};
const PAGES: Partial<Record<Ui3WorkKey, React.ComponentType>> = {
  "w:proposals": dynamic(() => import("./proposals/ProposalsPage").then((m) => m.Ui3Proposals), { ssr: false, loading: waitOf("Proposals") }),
  "w:contracts": dynamic(() => import("./contracts/ContractsPage").then((m) => m.Ui3Contracts), { ssr: false, loading: waitOf("Contracts") }),
  "w:pipeline": dynamic(() => import("./pipeline/PipelinePage").then((m) => m.Ui3Pipeline), { ssr: false, loading: waitOf("Pipeline", "board") }),
  "w:workflows": dynamic(() => import("./workflows/WorkflowsPage").then((m) => m.Ui3Workflows), { ssr: false, loading: waitOf("Workflows") }),
  "w:evidence": dynamic(() => import("./evidence/EvidencePage").then((m) => m.Ui3Evidence), { ssr: false, loading: waitOf("Evidence Bank") }),
};
const Community = dynamic(() => import("./community/CommunityPage").then((m) => m.Ui3Community), { ssr: false, loading: waitOf("Fractionals") });
const Messages = dynamic(() => import("./community/MessagesTab").then((m) => m.MessagesTab), { ssr: false, loading: waitOf("Messages") });

export function WorkPage({ k }: { k: Ui3WorkKey }) {
  if (k === "w:messages") return <Messages />;
  if (k === "w:fractionals" || k === "w:referrals") return <Community tab={k === "w:referrals" ? "referrals" : "fractionals"} />;
  const P = PAGES[k];
  return P ? <P /> : null;
}
