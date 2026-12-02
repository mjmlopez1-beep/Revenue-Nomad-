"use client";

/**
 * The new brand's landing page as the server draws it for a visitor (app/page.tsx, lib/rootStart.ts): placed by the
 * server component, so its words are in the page's first HTML (no loading frame before them), and its code is a
 * chunk of its own that a member's page never names. Root gives it its props through LandingCtx.
 */
import { useContext } from "react";
import SkinLanding from "./SkinLanding";
import { LandingCtx } from "./landingCtx";

export default function ServerLanding() {
  const p = useContext(LandingCtx);
  return p ? <SkinLanding {...p} /> : null;
}
