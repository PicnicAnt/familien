import { ImageResponse } from "next/og";

/** The app's icon colour (Tailwind stone-900). */
export const ICON_BACKGROUND = "#1c1917";

/**
 * The app icon: a white house with a red heart on a dark background.
 * `padding` is the share of the size kept empty around the house: maskable icons
 * (Android) are cropped to a circle or squircle, so they need more room.
 */
export function appIconResponse(size: number, { padding = 0.18 } = {}) {
  const inner = Math.round(size * (1 - padding * 2));
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: ICON_BACKGROUND,
        }}
      >
        <svg width={inner} height={inner} viewBox="0 0 64 64">
          <path d="M32 6 L60 30 L53 30 L53 58 L11 58 L11 30 L4 30 Z" fill="#fafaf9" />
          <path
            d="M32 50 C24 44 19 40 19 34.5 C19 31 21.6 28.5 24.8 28.5 C27.6 28.5 30.2 30.2 32 32.8 C33.8 30.2 36.4 28.5 39.2 28.5 C42.4 28.5 45 31 45 34.5 C45 40 40 44 32 50 Z"
            fill="#e11d48"
          />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
