import React from "react";
import { AbsoluteFill } from "remotion";
import { BellMark } from "../BellMark";

/**
 * Android notification status-bar icon — 96×96 PNG, transparent background,
 * white-on-clear silhouette ONLY.
 *
 * Android ignores all colours in this icon and tints the alpha channel with
 * the per-notification accent colour (set in `app.json` → `expo-notifications`
 * plugin `color`). The icon must therefore be drawn in solid white so the
 * tint applies cleanly.
 *
 * The bell renders at ~70% of the canvas — Android applies a small padding
 * around status-bar icons, so going edge-to-edge would clip the silhouette.
 */
export const NotificationIcon: React.FC = () => {
  const ICON_PCT = 0.7;
  return (
    <AbsoluteFill
      style={{
        // No backgroundColor → fully transparent PNG.
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <BellMark size={96 * ICON_PCT} fill="#ffffff" />
    </AbsoluteFill>
  );
};
