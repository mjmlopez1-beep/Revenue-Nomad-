"use client";

/**
 * A phone's keyboard lies over the page. While it is up, a question's button stands right above it (Dock), a sheet is only as
 * tall as what is left, and the first tap beside a sheet puts the keyboard away and nothing else.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** Less than this is a browser's own bar, never a keyboard. */
const KEYBOARD_PX = 120;
const TYPES = "input, textarea, select";
interface Room {
  /** Where the part that can be seen starts, how tall it is, and how much the keyboard covers. */
  top: number;
  height: number;
  under: number;
}
function roomNow(): Room | null {
  const v = typeof window === "undefined" ? null : window.visualViewport;
  // Zoomed in with two fingers: the part that is seen says nothing about a keyboard.
  if (!v || v.scale > 1.01 || window.innerHeight - v.height < KEYBOARD_PX || !document.activeElement?.matches(TYPES)) return null;
  return { top: Math.round(v.offsetTop), height: Math.round(v.height), under: Math.max(0, Math.round(window.innerHeight - v.offsetTop - v.height)) };
}
/** The room above the keyboard, or null while there is none. */
export function useRoom(): Room | null {
  const [room, setRoom] = useState<Room | null>(null);
  useEffect(() => {
    const look = () => setRoom((was) => ((n) => (JSON.stringify(n) === JSON.stringify(was) ? was : n))(roomNow()));
    // Focus moves from one box to the next through the page itself: looked at once it has landed.
    const soon = () => void setTimeout(look, 0);
    const v = window.visualViewport;
    look();
    v?.addEventListener("resize", look);
    v?.addEventListener("scroll", look);
    document.addEventListener("focusin", soon);
    document.addEventListener("focusout", soon);
    return () => {
      v?.removeEventListener("resize", look);
      v?.removeEventListener("scroll", look);
      document.removeEventListener("focusin", soon);
      document.removeEventListener("focusout", soon);
    };
  }, []);
  return room;
}
/** The keyboard was up and is put away now: true, and the tap has done its work. */
export function putKeyboardAway(): boolean {
  if (!roomNow()) return false;
  (document.activeElement as HTMLElement | null)?.blur();
  return true;
}

/** Where a question stands: a page of its own, the panel at the right, or a sheet that keeps clear of the keyboard itself. */
export const Place = createContext<"page" | "side" | "sheet">("page");
/** What is said about a question and the button that saves it: at its end, or right above the keyboard while that is up. */
export function Dock({ children }: { children: ReactNode }) {
  const place = useContext(Place);
  const room = useRoom();
  const ref = useRef<HTMLDivElement>(null);
  const tall = useRef(0);
  const up = !!room;
  useLayoutEffect(() => {
    if (!up) tall.current = ref.current?.offsetHeight ?? 0;
  });
  // The box being typed in stays in sight above the button.
  useEffect(() => {
    if (!up) return;
    const at = document.activeElement;
    const dock = ref.current?.getBoundingClientRect();
    const box = at?.getBoundingClientRect();
    if (at && dock && box && box.bottom > dock.top - 8) at.scrollIntoView({ block: "center" });
  }, [up]);
  return (
    <div style={up && place === "page" ? { minHeight: tall.current } : undefined}>
      <div
        ref={ref}
        className={`pn-dock is-${place}${up ? " is-up" : ""}`}
        style={room && place !== "sheet" ? { bottom: room.under } : undefined}
        // A tap on the button keeps the keyboard until the answer is in: the button never moves away under the finger.
        onMouseDown={up ? (e) => e.preventDefault() : undefined}
      >
        {children}
      </div>
    </div>
  );
}
