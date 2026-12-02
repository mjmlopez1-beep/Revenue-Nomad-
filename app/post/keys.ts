/**
 * Page keyboard shortcuts ("/", "a", "f", "j", "k", "?") never act on a key typed into a field:
 * an input, a textarea, a select, or anything editable (contenteditable in any of its forms),
 * whether the key's target is the field or the field still has the focus (a key delivered to the
 * page while the cursor sits in a search box). A key held with Ctrl, Cmd or Alt, or one typed
 * while an input method composes a word, is never a single-letter shortcut either.
 */
const FIELD = "input:not([type='checkbox']):not([type='radio']):not([type='button']):not([type='submit']):not([type='reset']), textarea, select, [contenteditable]:not([contenteditable='false']), [role='combobox'], [role='textbox']";

/** The element is a field someone types in, or sits inside one. */
export function isTypingIn(el: EventTarget | Element | null | undefined): boolean {
  if (!el || typeof (el as Element).closest !== "function") return false;
  const h = el as HTMLElement;
  return !!h.isContentEditable || !!h.closest(FIELD);
}

/** This key event came from typing in a field (its target, or the element that has the focus). */
export function typingKey(e: KeyboardEvent): boolean {
  if (e.isComposing) return true;
  if (isTypingIn(e.target)) return true;
  return typeof document !== "undefined" && isTypingIn(document.activeElement);
}

/** A single-key shortcut may act on this event: not typed in a field, no Ctrl, Cmd or Alt held. */
export function shortcutKey(e: KeyboardEvent): boolean {
  return !typingKey(e) && !e.metaKey && !e.ctrlKey && !e.altKey && !e.defaultPrevented;
}
