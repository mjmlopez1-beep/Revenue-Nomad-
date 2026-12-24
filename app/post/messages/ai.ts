"use client";

/** Whether Merlin can draft a reply here (lib/messagesAi.ts MessageAiView), and asking for a draft. */
import { useEffect, useState } from "react";
import { errorText } from "../../ui/shared";

export interface AiView {
  ai: "off" | "plan" | "on";
  agreed: boolean;
  usedUp: { words: string; link: string } | null;
  consent: string;
}
export function useMessageAi(): [AiView | null, (v: AiView) => void] {
  const [v, setV] = useState<AiView | null>(null);
  useEffect(() => {
    let live = true;
    void fetch("/api/messages", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<AiView>) : null))
      .then((j) => live && setV(j))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return [v, setV];
}
export async function aiPost(body: Record<string, unknown>): Promise<{ text?: string; ai?: AiView; error?: string; link?: string; status: number }> {
  try {
    const r = await fetch("/api/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ...j, status: r.status } : { error: errorText(r.status, j.error, "The draft didn't come back. Try again."), link: j.link, status: r.status };
  } catch {
    return { error: "Merlin couldn't be reached. Check your connection and try again.", status: 0 };
  }
}
