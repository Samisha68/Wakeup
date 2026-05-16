import React from "react";
import { Composition } from "remotion";
import { AppIcon } from "./compositions/AppIcon";
import { AdaptiveForeground } from "./compositions/AdaptiveForeground";
import { AdaptiveBackground } from "./compositions/AdaptiveBackground";
import { NotificationIcon } from "./compositions/NotificationIcon";
import { Splash } from "./compositions/Splash";

/**
 * Every visual asset Wakeup ships is registered below. To add a new asset,
 * create a composition under src/compositions/ and add a <Composition /> entry.
 *
 * Render with:
 *   npm run render:all
 * Or individually:
 *   npx remotion still <CompositionId> out/<filename>.png
 *
 * `durationInFrames` and `fps` are required by Remotion but are irrelevant
 * for stills — set to 1 frame so the still renderer doesn't waste work.
 */
export const RemotionRoot: React.FC = () => {
  return (
    <>
      {/* Square app icon — 1024×1024 PNG, full bleed. */}
      <Composition
        id="AppIcon"
        component={AppIcon}
        durationInFrames={1}
        fps={1}
        width={1024}
        height={1024}
      />

      {/* Android adaptive icon — foreground layer, transparent, 1080×1080. */}
      <Composition
        id="AdaptiveForeground"
        component={AdaptiveForeground}
        durationInFrames={1}
        fps={1}
        width={1080}
        height={1080}
      />

      {/* Android adaptive icon — background layer, solid bg colour. */}
      <Composition
        id="AdaptiveBackground"
        component={AdaptiveBackground}
        durationInFrames={1}
        fps={1}
        width={1080}
        height={1080}
      />

      {/* Android status-bar notification icon — 96×96, white-on-transparent. */}
      <Composition
        id="NotificationIcon"
        component={NotificationIcon}
        durationInFrames={1}
        fps={1}
        width={96}
        height={96}
      />

      {/* Splash screen — 1242×2436 portrait, Expo resizes to per-density buckets. */}
      <Composition
        id="Splash"
        component={Splash}
        durationInFrames={1}
        fps={1}
        width={1242}
        height={2436}
      />
    </>
  );
};
