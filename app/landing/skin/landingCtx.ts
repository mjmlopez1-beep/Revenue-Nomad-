"use client";

/**
 * What Root hands the landing page the server drew (ServerLanding.tsx): the view, the join and sign-in
 * callbacks and the notes. Through context, because the page itself comes from the server (app/page.tsx)
 * and a server component can't pass functions.
 */
import { createContext } from "react";
import type { LandingProps } from "../Landing";

export const LandingCtx = createContext<LandingProps | null>(null);
