"use client";

/** The words on the button that adds a company, and on the row once it is added. With RN_PIPE_START they name the pipeline, which is where it goes. */
import type { PipelineRec } from "@/lib/pipeline";
import { useAppMaybe } from "../shell/pages";
import { addWords } from "./coActs";
import { dealWord } from "./dealState";

export const useAddWords = () => addWords(useAppMaybe()?.me.pipeStart);
export const AddWord = () => <>{useAddWords().add}</>;
export const InWord = () => <>{useAddWords().in}</>;
/** Where the deal stands (dealState.ts). At Target: that it is in. */
export function DealWord({ d }: { d: Pick<PipelineRec, "stage" | "intro"> | null | undefined }) {
  const at = useAddWords();
  const said = dealWord(d);
  return <>{said === addWords().in ? at.in : said}</>;
}
