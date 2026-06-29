import React from "react";
import { Composition } from "remotion";
import { WakeupPromo } from "./WakeupPromo";

/** 33s vertical promo at 30fps. */
export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="WakeupPromo"
      component={WakeupPromo}
      durationInFrames={990}
      fps={30}
      width={1080}
      height={1920}
    />
  );
};
