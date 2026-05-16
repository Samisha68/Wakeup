import React from "react";

/**
 * The Wakeup brand mark — a filled bell silhouette.
 *
 * Design choices:
 * - Solid fill, no stroke → stays legible at notification-icon size (24×24 dp)
 *   where strokes thinner than ~2px disappear.
 * - Symmetric, rounded bell body with a small clapper visible at the base —
 *   readable as an "alarm bell" without literal clock hands.
 * - One single colour (passed via `fill`) so Android's notification-icon
 *   tinting works without any layered transparency.
 *
 * `size` controls the overall canvas; the bell is drawn at ~70% of that to
 * leave breathing room for icon safe-zones.
 */
export const BellMark: React.FC<{
  size: number;
  fill: string;
}> = ({ size, fill }) => {
  // ViewBox is 200×200; everything is centred so we can render at any size.
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Bell body — a curved shape that widens at the bottom. */}
      <path
        d={[
          // top loop (the handle that hangs the bell)
          "M 100 28",
          "C 95 28, 92 32, 92 37",
          "L 92 42",
          // bell body — shoulders
          "C 70 48, 56 68, 56 92",
          "L 56 122",
          // bell skirt — flares outward
          "C 56 130, 52 138, 44 144",
          "L 44 148",
          "L 156 148",
          "L 156 144",
          "C 148 138, 144 130, 144 122",
          "L 144 92",
          "C 144 68, 130 48, 108 42",
          "L 108 37",
          "C 108 32, 105 28, 100 28",
          "Z",
        ].join(" ")}
        fill={fill}
      />

      {/* Clapper — small rounded rectangle hanging below the bell rim. */}
      <rect
        x={92}
        y={152}
        width={16}
        height={16}
        rx={6}
        ry={6}
        fill={fill}
      />
    </svg>
  );
};
