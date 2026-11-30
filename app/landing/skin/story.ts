/**
 * The landing page's story in chapters (RN_SKIN), from the owner's story page (merlin-home
 * story.html), with the plan rules applied: Workflows only while the server has them on
 * (View.live.workflows), the proposal chapter only while Proposals is not "Coming soon" (lib/soon.ts),
 * and Evidence Bank named only while it is not. The samples are made up, say so, and carry no
 * figures. Pure, so scripts/test-skin.mts reads it as the page does.
 */
import type { SoonKey } from "@/lib/soon";

export type ChapterArt = "noise" | "find" | "network" | "note" | "workflow" | "proposal" | "signed";

export interface Chapter {
  key: string;
  label: string;
  title: string;
  lead: string;
  art: ChapterArt;
  /** The sample note (art "note"). */
  sample?: string;
  /** The sample workflow's steps (art "workflow"): [when or then, what]. */
  steps?: [string, string][];
  /** The sample document's checks (art "proposal" and "signed"). */
  checks?: string[];
}

export function storyChapters({ workflows, soon }: { workflows: boolean; soon: SoonKey[] }): Chapter[] {
  const proposals = !soon.includes("proposals");
  const evidence = !soon.includes("evidence");
  const all: (Chapter | null)[] = [
    {
      key: "noise",
      label: "The noise",
      title: "The work is out there and you can't see it.",
      lead: "More operators move into fractional work every year. The few roles that get posted draw a crowd of replies.",
      art: "noise",
    },
    {
      key: "find",
      label: "Find",
      title: "See who is about to hire.",
      lead: "Merlin maps the companies that hire fractional operators and flags the ones showing signs they will hire again.",
      art: "find",
    },
    {
      key: "network",
      label: "Your network",
      title: "Build your fractional network.",
      lead: "Connect with the operators who hold seats at the companies you want. Every operator you know is a way in to somewhere.",
      art: "network",
    },
    {
      key: "wayin",
      label: "The way in",
      title: "Ask the operator who can walk you in.",
      lead: "Tess holds the marketing seat at Larkspur, a made-up company. Merlin drafts the note from the facts on file, ready for you to send.",
      art: "note",
      sample:
        "Hi Tess. I saw you hold the fractional Marketing Lead seat at Larkspur. I'm a fractional VP Sales and I work with software companies that sell to restaurants. Open to connecting as referral partners and swapping notes?",
    },
    workflows
      ? {
          key: "workflows",
          label: "Workflows",
          title: "Let it run like clockwork.",
          lead: "Set a workflow once and Merlin runs the steps each time something changes. You stay on client work while your pipeline keeps moving.",
          art: "workflow",
          steps: [
            ["When", "A company on your list shows a hiring signal"],
            ["Then", "Find the operator who can walk you in"],
            ["Then", "Draft the note and tell you it is ready"],
          ],
        }
      : null,
    proposals
      ? {
          key: "propose",
          label: "Propose",
          title: "Send a proposal that earns the yes.",
          lead: `Merlin builds it from your discovery call${evidence ? ", adds proof from your past work" : ""} and recommends a price from what operators like you were paid.`,
          art: "proposal",
          checks: [...(evidence ? ["Proof from your Evidence Bank"] : []), "Price set against the rates members added", "Addressed to the person who signs"],
        }
      : null,
    {
      key: "sign",
      label: "Sign",
      title: "Get it signed.",
      lead: "Send your contract for e-signature from Merlin and see when they open it.",
      art: "signed",
      checks: ["Your own agreement, sent for e-signature", "Everyone who signs, in order", "Told when they open it"],
    },
  ];
  return all.filter((c): c is Chapter => !!c);
}
