"use client";

/** Home's one card (RN_LOOK_HOME), as slot.ts picked it: what looked at them, a question, or the next thing to do. See all steps opens under a step. */
import { useState } from "react";
import { NameAsk } from "../../network/NameAsk";
import { useApp } from "../../shell/pages";
import { JourneyPanel } from "../Journey";
import { DriveCard } from "./DriveCard";
import { HomeCard } from "./HomeCard";
import type { HomeNews } from "./homeNew";
import type { Slot } from "./slot";
import { StepCard } from "./StepCard";
import { useNotNow } from "./useSlot";

export function HomeSlot({ slot, news }: { slot: Slot; news: HomeNews | null | undefined }) {
  const c = useApp();
  const notNow = useNotNow();
  const [all, setAll] = useState(false);
  if (!slot) return null;
  if (slot.is === "names") return <NameAsk at="home" c={c} />;
  if (slot.is === "drive") return <DriveCard notNow={notNow} />;
  if (slot.is !== "step") return news ? <HomeCard v={news} card={slot.card} notNow={notNow} /> : null;
  return (
    <>
      <StepCard key={slot.step.key} step={slot.step} notNow={notNow} all={all} onAll={() => setAll(!all)} />
      {all ? (
        <div id="hc-steps">
          <JourneyPanel all />
        </div>
      ) : null}
    </>
  );
}
