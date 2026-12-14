import { useId } from "react";

/** A 12-point sale burst, as SVG points around (50, 50). */
const POINTS = Array.from({ length: 24 }, (_, index) => {
  const angle = (index * Math.PI) / 12 - Math.PI / 2;
  const radius = index % 2 === 0 ? 48 : 40;
  return `${(50 + radius * Math.cos(angle)).toFixed(1)},${(50 + radius * Math.sin(angle)).toFixed(1)}`;
}).join(" ");

/**
 * The discount in a yellow sale star; with a rainbow edge when Claude estimated it (the app's
 * mark for AI estimates) rather than the store giving its normal price.
 */
export function DiscountStar({ percent, estimated, label }: { percent: number; estimated: boolean; label: string }) {
  const gradient = useId();
  return (
    <span title={label} className="block size-12 drop-shadow-md">
      <svg viewBox="0 0 100 100" aria-hidden className="size-full">
        {estimated && (
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ff6b8a" />
              <stop offset="0.2" stopColor="#ffb86b" />
              <stop offset="0.4" stopColor="#ffe66b" />
              <stop offset="0.6" stopColor="#7ee0c3" />
              <stop offset="0.8" stopColor="#6bb8ff" />
              <stop offset="1" stopColor="#b48cff" />
            </linearGradient>
          </defs>
        )}
        <polygon
          points={POINTS}
          fill="#ffd21f"
          stroke={estimated ? `url(#${gradient})` : "#ffffff"}
          strokeWidth={estimated ? 2.5 : 2}
          strokeLinejoin="round"
        />
        <text
          x="50"
          y="51"
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#1a1f3a"
          fontSize="26"
          fontWeight="800"
          letterSpacing="-1"
        >
          {percent}%
        </text>
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  );
}
