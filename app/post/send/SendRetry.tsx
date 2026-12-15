"use client";

/**
 * "Sending… retrying" where the person or deal shows (audit b7): Gmail was busy and Merlin tries again in a minute
 * (lib/send sendDue). Nothing at all otherwise, or while sending is off. Small on purpose: rows and cards import it
 * without the rest of Send.tsx.
 */
import { WORDS } from "@/lib/send/types";
import { retryingAt, useSendQuiet } from "./sendStore";

export function SendRetry({ company, className = "m-small" }: { company: string | null | undefined; className?: string }) {
  const s = useSendQuiet();
  if (s.status !== "on" || !retryingAt(s.view, company)) return null;
  return (
    <span className={`${className} sd-retry`} role="status" data-send-retry>
      {WORDS.retrying}
    </span>
  );
}
