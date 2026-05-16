// Wakeup brand palette. Single source of truth — if these change, every asset
// (icon, splash, notification, in-app UI) should change with them.
//
// The design language is strict monochrome — no chromatic accents. Hierarchy
// comes from value (black → grey → white) and from typography weight.

export const BRAND = {
  /** Background — soft black, easier on the eyes than pure #000 at any size. */
  bg: "#0a0a0a",
  /** Elevated surface — cards, modals, banners on top of the background. */
  surface: "#161616",
  /** Subtle outline / divider colour. */
  border: "#2a2a2a",
  /** Muted helper text. */
  muted: "#888888",
  /** Default body text — slightly off pure white for a softer read. */
  text: "#f0f0f0",
  /** Reserved for the strongest moments — win state, primary CTA fill. */
  highlight: "#ffffff",
} as const;
