"use client";

/**
 * The new brand's landing page as the server draws it for a visitor (app/page.tsx, lib/rootStart.ts): placed by the
 * server component, so its words are in the page's first HTML (no loading frame before them), and its code is a
 * chunk of its own that a member's page never names. Root gives it its props through LandingCtx.
 */
import { useContext } from "react";
import { showPlans } from "@/lib/billing/rules";
import type { PlanShow } from "@/lib/soon";
import type { InviteFace } from "@/lib/grow";
import SkinLanding from "./SkinLanding";
import { LandingCtx } from "./landingCtx";

/**
 * plans: the server's own switches (RN_CLOSE_HIDDEN, RN_SOON), handed over in the page so the browser's first draw of the
 * plan cards matches the server's HTML before the view arrives (the browser can't read those switches itself).
 */
export default function ServerLanding({ plans, invite = null }: { plans?: PlanShow; /** Who an invite email's link is from (lib/grow.ts inviteFace). */ invite?: InviteFace | null }) {
  const p = useContext(LandingCtx);
  if (plans && !p?.view) showPlans(plans);
  return p ? <SkinLanding {...p} invite={invite} /> : null;
}
