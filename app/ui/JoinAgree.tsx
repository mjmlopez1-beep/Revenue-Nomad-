"use client";

import { JOIN_AGREE } from "@/lib/policy/words";

/**
 * Beside every button that makes a new account, once names may show in pods: pressing it agrees to the Privacy Policy, and
 * what that turns on is said here in plain words. `on`: the version, sent with the join, so an account agrees to a version
 * only when its form showed this line.
 */
export function JoinAgree({ on, className }: { on: string | undefined; className?: string }) {
  if (!on) return null;
  return (
    <p className={className} data-join-agree={on}>
      <b>{JOIN_AGREE.line}</b> {JOIN_AGREE.lead}{" "}
      <a href="/privacy" target="_blank" rel="noreferrer">
        Privacy Policy
      </a>
      .
    </p>
  );
}
