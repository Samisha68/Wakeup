// Wakeup design system — single source of truth for visual tokens.
//
// Inspired by benji.org/family-values: a clean, high-contrast LIGHT aesthetic
// built on Simplicity, Fluidity, and Delight. Near-white surfaces, near-black
// text, hairline borders, monochrome primary actions, generous whitespace, and
// fluid motion. Every screen imports from here so the look never drifts.

export const COLOR = {
  /** Page background — near-white. */
  bg: "#ffffff",
  /** Elevated cards / panels. */
  surface: "#f6f6f6",
  /** Subtle alternate fill. */
  surfaceAlt: "#fafafa",
  /** Hairline dividers / outlines. */
  border: "#e6e6e6",
  /** Primary text — near-black. */
  text: "#0a0a0a",
  /** Secondary text. */
  textSoft: "#3f3f46",
  /** Tertiary / metadata. */
  muted: "#6b7280",
  /** Text/icons on dark or primary fills. */
  inverse: "#ffffff",
  /** Primary action fill — monochrome by design. */
  primary: "#0a0a0a",
  /** Pressed/hover state for the primary fill. */
  primaryPressed: "#262626",
  /** Reserved single accent — links only. */
  link: "#1a56ff",
  /** Success — conveyed mostly via glyph + weight, minimal color. */
  success: "#15803d",
  /** Danger — restrained. */
  danger: "#b42318",
} as const;

/** 4-pt spacing scale. */
export const SPACE = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  x2: 32,
  x3: 48,
} as const;

/** Corner radii. */
export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

/** Typography tokens. Weights are RN-compatible string literals. */
export const FONT = {
  size: {
    xs: 11,
    sm: 13,
    md: 15,
    lg: 18,
    xl: 22,
    x2: 28,
    x3: 36,
    x4: 48,
    x5: 64,
  },
  weight: {
    regular: "400",
    medium: "600",
    bold: "700",
    heavy: "800",
    black: "900",
  },
  lineHeight: {
    tight: 1.1,
    normal: 1.4,
    relaxed: 1.6,
  },
} as const;

/**
 * Elevation / depth tokens — Delight through subtle dimensionality.
 *
 * Soft, low-opacity black shadows on the near-white surfaces let cards, the
 * primary action, and the keypad keys *float* off the page instead of sitting
 * flat behind a hairline border. Cross-platform: iOS reads shadow*, Android
 * reads elevation. Spread these onto a View's style.
 */
export const SHADOW = {
  /** Resting cards / chips. */
  sm: {
    shadowColor: "#0a0a0a",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  /** Primary surfaces — the hero alarm card, the win panel. */
  md: {
    shadowColor: "#0a0a0a",
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  /** Floating focal elements — the primary CTA, the active expression. */
  lg: {
    shadowColor: "#0a0a0a",
    shadowOpacity: 0.12,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 16 },
    elevation: 12,
  },
} as const;

/** Motion tokens — Fluidity. Durations in ms; spring for reanimated. */
export const MOTION = {
  fast: 150,
  base: 250,
  slow: 400,
  spring: { damping: 16, stiffness: 180, mass: 1 },
} as const;

/** Convenience: a constrained reading column width for centered content. */
export const LAYOUT = {
  maxContentWidth: 520,
  screenPadding: SPACE.xl,
} as const;
