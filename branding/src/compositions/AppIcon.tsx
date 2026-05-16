import React from "react";
import { AbsoluteFill } from "remotion";
import { BellMark } from "../BellMark";
import { BRAND } from "../palette";

/**
 * Square app icon — 1024×1024 PNG.
 *
 * Apple/Android both auto-mask the icon (rounded square / circle / squircle
 * depending on launcher), so we draw FULL-BLEED with the mark centred at
 * ~60% so the safe-zone always contains the bell even after masking.
 */
export const AppIcon: React.FC = () => {
  const ICON_PCT = 0.6;
  return (
    <AbsoluteFill
      style={{
        backgroundColor: BRAND.bg,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <BellMark size={1024 * ICON_PCT} fill={BRAND.text} />
    </AbsoluteFill>
  );
};
