"use client";

/**
 * <SourceLogo src={person.src} gsrc={person.gsrc} />: the real logo of where one of the member's own contacts came from, beside
 * the words that say they know them. Two sources, both logos. Nothing at all when there is none (lib/sourceMarks.ts).
 */
import { ServiceIcon } from "@/app/ui/ServiceIcon";
import { marksSay, sourceMarks, type ContactSources, type SourceMark } from "@/lib/sourceMarks";

/** `marks`: already worked out on the server (lib/paths/marks.ts); else from the contact's own sources. */
export function SourceLogo({ size = 16, className = "", marks: ready, ...x }: ContactSources & { marks?: readonly SourceMark[]; size?: number; className?: string }) {
  const marks = ready ?? sourceMarks(x);
  if (!marks.length) return null;
  const say = marksSay(marks);
  return (
    <span className={`src-logo ${className}`.trim()} role="img" aria-label={say} title={say} style={{ display: "inline-flex", flex: "none", alignItems: "center", gap: 4, verticalAlign: "-3px" }} data-src-logo={marks.join(" ")}>
      {marks.map((k) => (
        <ServiceIcon key={k} service={k} size={size} />
      ))}
    </span>
  );
}
