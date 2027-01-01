import { SENT_WORDS, sentHref, type SentSrc } from "@/lib/sentWith";

/**
 * "Sent with Merlin": one small line with the tagged link (lib/sentWith.ts) at the foot of what a member sends a
 * client. Hidden only when the sender turned it off on Close (`on` false). The link carries where it was and nothing
 * else, and no referrer goes with it, so the page's own link never leaves it.
 */
export function SentWithLine({ src, on }: { src: SentSrc; on?: boolean }) {
  if (on === false) return null;
  return (
    <p className="sg-sentwith">
      <a href={sentHref(src)} target="_blank" rel="noopener noreferrer" data-sent-with={src}>
        {SENT_WORDS}
      </a>
    </p>
  );
}
