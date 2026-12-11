"use client";

/**
 * Merlin's crystal ball (owner, 2026-12-11): the drawing for the moments Merlin speaks. A load that has passed its
 * patience (states.tsx Loading), a designed empty state, Crystal Ball's own empty state. Never the everyday loading
 * look: that is the page's own shape in bones (bones.tsx).
 *
 * Inside the glass: layered hills, the door, a moon and a constellation. The gold dotted path draws from the bottom of
 * the ball up to the door and the stars blink softly (ball.css); both stand still for reduced motion. Decorative:
 * aria-hidden, the words beside it say what it means.
 */
import { useId } from "react";
import "./ball.css";

const STAR = "M0 -9Q1.6 -1.6 9 0Q1.6 1.6 0 9Q-1.6 1.6 -9 0Q-1.6 -1.6 0 -9Z";
const PATH = "M90 172C108 160 128 162 133 151S115 139 120 128";

export function BallArt({ size = 160, className, still }: { /** Its width in px (240 by 260 units). */ size?: number; className?: string; /** No motion, whatever the member's setting. */ still?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const clip = `cb-c-${id}`;
  const draw = `cb-d-${id}`;
  return (
    <svg className={`cb-ball${still ? " cb-still" : ""}${className ? ` ${className}` : ""}`} viewBox="0 0 240 260" width={size} height={Math.round((size * 260) / 240)} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clip}>
          <circle cx="120" cy="104" r="72" />
        </clipPath>
        {/* The path shows through this line as it draws itself, so the dots appear from the bottom of the ball up to the door. */}
        <mask id={draw} maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="260">
          <path className="cb-draw" d={PATH} pathLength={100} stroke="#fff" strokeWidth="8" />
        </mask>
      </defs>
      <path d="M30 247H210" stroke="#dfd9ca" strokeWidth="1.5" />
      <g transform="rotate(-16 120 104)">
        <path d="M18 104A102 24 0 0 1 222 104" stroke="#f2b63a" strokeWidth="1.5" strokeDasharray="1 6" opacity="0.7" />
      </g>
      <path d="M62 236V240A58 7 0 0 0 178 240V236Z" fill="#e7ede8" stroke="#3f6b5a" strokeWidth="1.75" />
      <ellipse cx="120" cy="236" rx="58" ry="7" fill="#fbf9f4" stroke="#3f6b5a" strokeWidth="1.75" />
      <path d="M82 224V230A38 5.5 0 0 0 158 230V224Z" fill="#e7ede8" stroke="#3f6b5a" strokeWidth="1.75" />
      <ellipse cx="120" cy="224" rx="38" ry="5.5" fill="#fbf9f4" stroke="#3f6b5a" strokeWidth="1.75" />
      <path d="M101 186C103 200 99 212 92 222A28 4 0 0 0 148 222C141 212 137 200 139 186Z" fill="#e7ede8" stroke="#3f6b5a" strokeWidth="1.75" />
      <path d="M111 190C112 202 110 213 106 224M120 190V225M129 190C128 202 130 213 134 224" stroke="#3f6b5a" strokeWidth="1.1" opacity="0.7" />
      <ellipse cx="120" cy="185" rx="24" ry="5" fill="#fbf9f4" stroke="#3f6b5a" strokeWidth="1.75" />
      <path d="M72 164C76 176 88 182 98 184M168 164C164 176 152 182 142 184" stroke="#3f6b5a" strokeWidth="1.75" />
      <path d="M72 164A48 9 0 0 1 168 164" stroke="#3f6b5a" strokeWidth="1.75" />
      <circle cx="120" cy="104" r="72" fill="#e7ede8" />
      <g clipPath={`url(#${clip})`}>
        <circle cx="120" cy="80" r="52" fill="#fbf9f4" opacity="0.55" />
        <path d="M78 72L97 57L139 52L163 84" stroke="#3f6b5a" strokeWidth="0.9" opacity="0.4" />
        <circle cx="78" cy="72" r="1.6" fill="#3f6b5a" />
        <circle cx="97" cy="57" r="1.6" fill="#3f6b5a" />
        <circle cx="139" cy="52" r="1.6" fill="#3f6b5a" />
        <circle cx="163" cy="84" r="1.6" fill="#3f6b5a" />
        <path d="M154 62A10 10 0 1 0 160 79A8 8 0 1 1 154 62Z" fill="#f2b63a" />
        <path d="M40 128C70 108 100 112 124 120S176 122 200 108V180H40Z" fill="#c9d6cf" />
        <path d="M108 124V99A12 12 0 0 1 132 99V124Z" fill="#fbf9f4" stroke="#3f6b5a" strokeWidth="1.75" />
        <path d="M113.5 124V101A6.5 6.5 0 0 1 126.5 101V124" stroke="#3f6b5a" strokeWidth="1.3" />
        <circle cx="120" cy="111" r="2.8" fill="#f2b63a" />
        <path d="M81 131C80 119 81 109 84 101C87 109 88 119 87 131Z" fill="#e7ede8" stroke="#3f6b5a" strokeWidth="1.5" />
        <path d="M155.5 127C154.5 118 155.5 110 158 104C160.5 110 161.5 118 160.5 127Z" fill="#e7ede8" stroke="#3f6b5a" strokeWidth="1.5" />
        <path d="M40 142C72 128 96 132 122 140S170 142 200 130V180H40Z" fill="#b3c6bc" />
        <path d="M40 158C76 146 104 152 126 158S172 158 200 150V180H40Z" fill="#fbf9f4" opacity="0.8" />
        <path className="cb-path" d={PATH} stroke="#f2b63a" strokeWidth="2.4" strokeDasharray="0.4 6" mask={`url(#${draw})`} />
      </g>
      <circle cx="120" cy="104" r="66.5" stroke="#fbf9f4" strokeWidth="1.5" opacity="0.8" />
      <circle cx="120" cy="104" r="72" stroke="#183329" strokeWidth="2.25" />
      <path d="M70 78A56 56 0 0 1 102 50" stroke="#fbf9f4" strokeWidth="4.5" />
      <path d="M65 92A58 58 0 0 1 66.5 85" stroke="#fbf9f4" strokeWidth="4.5" />
      <path d="M170 132A58 58 0 0 1 150 154" stroke="#fbf9f4" strokeWidth="2" opacity="0.9" />
      <path d="M72 164A48 9 0 0 0 168 164" stroke="#3f6b5a" strokeWidth="1.75" />
      <g transform="rotate(-16 120 104)">
        <path d="M18 104A102 24 0 0 0 222 104" stroke="#f2b63a" strokeWidth="1.5" />
        <circle cx="52" cy="122" r="4" fill="#f2b63a" stroke="#fbf9f4" strokeWidth="1.5" />
      </g>
      <path className="cb-star" transform="translate(206 40) scale(1.1)" d={STAR} fill="#f2b63a" />
      <path className="cb-star" style={{ animationDelay: "-1.1s" }} transform="translate(34 52) scale(0.7)" d={STAR} fill="#f2b63a" />
      <path className="cb-star" style={{ animationDelay: "-2.1s" }} transform="translate(216 150) scale(0.5)" d={STAR} fill="#f2b63a" />
      <path className="cb-star" style={{ animationDelay: "-0.6s" }} transform="translate(26 160) scale(0.45)" d={STAR} fill="#3f6b5a" />
      <circle cx="184" cy="18" r="1.6" fill="#f2b63a" />
      <circle cx="48" cy="22" r="1.3" fill="#f2b63a" />
    </svg>
  );
}
