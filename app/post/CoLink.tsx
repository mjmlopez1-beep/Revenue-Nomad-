"use client";

/**
 * The one way a company's logo and name open its page (owner, Dec 15, 2026: "Whenever I see a logo and a name, I should be
 * able to click it and get directly to that company page"). Every logo + name render that is not already a tap to the
 * company wraps its logo and name in this: a real link (?c=<id>, so a new tab works too) that opens the company page in
 * place with one tap. Inside a clickable row it stops the row's own click, so the tap goes to the company and nothing else.
 *
 * Locked companies follow the page's own rules: the link opens the company's locked view (openCompany), and the children
 * are whatever the caller drew (a locked logo and "Locked company"), so a link never reveals a name. It carries only the
 * company's public id. People are never linked through here.
 *
 * With no id (a client typed as a name only, a company Merlin has no record of), it is the same content, not a link.
 */
import type { ReactNode } from "react";
import { useAppMaybe } from "./shell/pages";
import { useUiMaybe } from "./ui";

const ownClick = (e: React.MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

export function CoLink({
  id,
  label,
  className,
  focus,
  children,
}: {
  /** The company's public id. Null: drawn as plain content. */
  id: string | null | undefined;
  /** The link's name for screen readers, where the children don't say it ("Open Acme"). */
  label?: string;
  className?: string;
  /** A record on the company page to open on (a seat's id). */
  focus?: string;
  children: ReactNode;
}) {
  const app = useAppMaybe();
  const ui = useUiMaybe();
  const open = app?.openCompany ?? ui?.openCompany;
  if (!id || !open) return <span className={className}>{children}</span>;
  return (
    <a
      className={`co-link${className ? ` ${className}` : ""}`}
      href={`?c=${encodeURIComponent(id)}`}
      data-co-link={id}
      draggable={false}
      aria-label={label}
      onClick={(e) => {
        // Inside a row that opens something else: the tap is the company's alone.
        e.stopPropagation();
        if (!ownClick(e)) return;
        e.preventDefault();
        open(id, focus);
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {children}
    </a>
  );
}
