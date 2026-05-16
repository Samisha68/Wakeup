import React from "react";
import { AbsoluteFill } from "remotion";
import { BRAND } from "../palette";

/**
 * Android adaptive icon — BACKGROUND layer.
 * Solid brand-bg colour. Could also be configured directly via the
 * `backgroundColor` field in app.json, but rendering it explicitly keeps the
 * single-source-of-truth contract — every visual asset comes out of this
 * Remotion project.
 */
export const AdaptiveBackground: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: BRAND.bg }} />
);
