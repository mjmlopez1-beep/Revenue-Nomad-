"use client";

/**
 * What Root hands the landing page the server drew (ServerLanding.tsx): the view, the join and sign-in
 * callbacks and the notes. Through context, because the page itself comes from the server (app/page.tsx)
 * and a server component can't pass functions.
 */
import { createContext } from "react";
import type { View } from "../../ui/shared";
import type { InviteFace } from "@/lib/grow";

export interface LandingProps {
  /**
   * Signed-out view: only `stats`, `email` and `contact` are filled; companies is empty.
   * Null while it loads: the page shows at once and the counts fill in when it arrives.
   */
  view: View | null;
  /** Call after a successful join (no email provider) or sign-in, to load the signed-in view. */
  onSignedIn: () => Promise<void> | void;
  /** A personal link (?k=) that did not sign the visitor in: Sign in opens with this message. */
  signInError?: string | null;
  /** Sign in opens at once with this note (a link to a message, followed while signed out). */
  signInNote?: string | null;
  /** The page is the beta link (/beta), as the server saw the address (app/beta/page.tsx). */
  beta?: boolean;
  /**
   * /founding with the offer on (app/founding/page.tsx, lib/billing/founding.ts): the homepage in founding mode. The Pro card
   * strikes through $59 beside $29, the trial it names is 21 days, and every join on it is a founding join.
   */
  founding?: boolean;
  /** The server drew this page (lib/rootStart.ts): the first render matches its HTML, and what only this browser knows comes after. */
  hydrate?: boolean;
  /** An invite email's link opened this page (RN_LANDING): who it is from, and the email's own headline. */
  invite?: InviteFace | null;
}

export const LandingCtx = createContext<LandingProps | null>(null);
