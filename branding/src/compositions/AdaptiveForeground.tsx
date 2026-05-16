import React from "react";
import { AbsoluteFill } from "remotion";
import { BellMark } from "../BellMark";
import { BRAND } from "../palette";

/**
 * Android adaptive icon — FOREGROUND layer.
 *
 * Android's adaptive-icon spec: 108×108 dp total canvas, but only the inner
 * 66×66 dp (≈61%) is the "safe zone" that's guaranteed to be visible across
 * every launcher mask. Render the mark at 50% to stay well inside that.
 *
 * Foreground must be transparent — Android composites it over the background
 * layer at display time.
 */
export const AdaptiveForeground: React.FC = () => {
  const SAFE_PCT = 0.5;
  return (
    <AbsoluteFill
      style={{
        // No backgroundColor — leave transparent so Android composites correctly.
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <BellMark size={1080 * SAFE_PCT} fill={BRAND.text} />
    </AbsoluteFill>
  );
};
