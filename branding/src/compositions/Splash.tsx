import React from "react";
import { AbsoluteFill } from "remotion";
import { BellMark } from "../BellMark";
import { BRAND } from "../palette";

/**
 * App splash screen — 1242×2436 PNG (iPhone-X-era resolution; Expo's splash
 * pipeline scales this down to every density bucket).
 *
 * Composition: brand background, bell mark centred, wordmark below.
 * Deliberately minimal — splash flashes for a moment, so detail is wasted.
 */
export const Splash: React.FC = () => {
  return (
    <AbsoluteFill
      style={{
        backgroundColor: BRAND.bg,
        justifyContent: "center",
        alignItems: "center",
        gap: 40,
      }}
    >
      <BellMark size={360} fill={BRAND.text} />
      <div
        style={{
          color: BRAND.text,
          fontFamily: "-apple-system, BlinkMacSystemFont, Helvetica, sans-serif",
          fontSize: 72,
          fontWeight: 700,
          letterSpacing: -2,
        }}
      >
        Wakeup
      </div>
    </AbsoluteFill>
  );
};
