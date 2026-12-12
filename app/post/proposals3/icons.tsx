/** Small line icons for the proposal editor, drawn here (no icon font, nothing copied). */
const P: Record<string, string> = {
  back: "M15 5l-7 7 7 7",
  x: "M6 6l12 12M18 6L6 18",
  pencil: "M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z",
  dots: "M5 12h.01M12 12h.01M19 12h.01",
  vdots: "M12 5h.01M12 12h.01M12 19h.01",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  copy: "M9 9h10v10H9zM5 15V5h10",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  star: "M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z",
  plus: "M12 5v14M5 12h14",
  brush: "M4 20c3 0 4-1.5 4-3.5S9.5 14 11 14l7-9 2 2-9 7c0 1.5-.5 3-2.5 4",
  menu: "M4 7h16M4 12h16M4 17h16",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  spark: "M12 3l1.8 5.200L19 10l-5.2 1.800L12 17l-1.8-5.200L5 10l5.2-1.800zM19 16l.8 2.200L22 19l-2.2.8L19 22l-.8-2.200L16 19l2.2-.8z",
  check: "M5 12.500l4.5 4.500L19 7.5",
  chev: "M9 6l6 6-6 6",
  link: "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.700l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.700l1-1",
  clock: "M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4l3 2",
  lock: "M7 11V8a5 5 0 0110 0v3M5 11h14v9H5z",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  doc: "M7 3h7l4 4v14H7zM14 3v4h4",
  arrowUp: "M12 19V6M6 12l6-6 6 6",
  tpl: "M4 5h16v4H4zM4 12h7v7H4zM14 12h6M14 16h6",
  box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  panel: "M4 5h16v14H4zM9 5v14",
  pulse: "M3 12h4l3-7 4 14 3-7h4",
};
export function Ic({ n, s = 16 }: { n: keyof typeof P | string; s?: number }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      <path d={P[n] ?? ""} />
    </svg>
  );
}
