import React from "react";
import {
  AbsoluteFill,
  interpolate,
  Series,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { theme } from "./theme";

// ─── Scene durations (30fps) ─────────────────────────────────────────────────
const D = {
  hook: 150,
  brand: 120,
  setup: 180,
  challenge: 210,
  stakes: 180,
  close: 150,
} as const;

// ─── Shared animation helpers ────────────────────────────────────────────────

/** Spring progress 0..1, starting at `delay`. */
const useEnter = (delay = 0, damping = 200): number => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping } });
};

/** Fades the last frames of a scene so cuts don't snap harshly. */
const useTailFade = (duration: number, fade = 12): number => {
  const frame = useCurrentFrame();
  return interpolate(frame, [duration - fade, duration - 1], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
};

const FadeUp: React.FC<{
  delay?: number;
  distance?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ delay = 0, distance = 26, style, children }) => {
  const p = useEnter(delay);
  return (
    <div
      style={{
        opacity: p,
        transform: `translateY(${interpolate(p, [0, 1], [distance, 0])}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

const Kicker: React.FC<{ delay?: number; children: React.ReactNode }> = ({
  delay = 0,
  children,
}) => (
  <FadeUp delay={delay}>
    <div
      style={{
        color: theme.muted,
        fontSize: 32,
        letterSpacing: 8,
        fontWeight: 700,
        textTransform: "uppercase",
      }}
    >
      {children}
    </div>
  </FadeUp>
);

const Scene: React.FC<{
  duration: number;
  children: React.ReactNode;
  justify?: React.CSSProperties["justifyContent"];
}> = ({ duration, children, justify = "center" }) => {
  const tail = useTailFade(duration);
  return (
    <AbsoluteFill
      style={{
        backgroundColor: theme.bg,
        fontFamily: theme.font,
        padding: 110,
        alignItems: "flex-start",
        justifyContent: justify,
        opacity: tail,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

// ─── Scene 1 — Hook: the snooze loop ─────────────────────────────────────────

const Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const stops = [0, 52, 100];
  const times = ["07:00", "07:09", "07:24"];
  const stage = frame < stops[1] ? 0 : frame < stops[2] ? 1 : 2;
  const pulse = 0.5 + 0.5 * Math.sin(frame / 6);

  const stampAge = frame - stops[stage];
  const stampScale = interpolate(stampAge, [0, 9], [1.45, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const stampOpacity = interpolate(
    stampAge,
    [0, 6, 36, 48],
    [0, 1, 1, 0.2],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <Scene duration={D.hook}>
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            background: theme.highlight,
            opacity: pulse,
          }}
        />
        <div
          style={{
            color: theme.muted,
            fontSize: 32,
            letterSpacing: 8,
            fontWeight: 700,
          }}
        >
          ALARM
        </div>
      </div>

      <div
        style={{
          color: theme.highlight,
          fontSize: 300,
          fontWeight: 800,
          letterSpacing: -10,
          lineHeight: 1,
          marginTop: 28,
        }}
      >
        {times[stage]}
      </div>

      <div style={{ height: 130, marginTop: 36 }}>
        {frame > 12 && (
          <div
            style={{
              display: "inline-block",
              color: theme.bg,
              background: theme.text,
              fontSize: 66,
              fontWeight: 800,
              padding: "12px 38px",
              borderRadius: 16,
              transform: `scale(${stampScale}) rotate(-4deg)`,
              opacity: stampOpacity,
            }}
          >
            snooze
          </div>
        )}
      </div>

      <FadeUp delay={120} style={{ marginTop: 24 }}>
        <div style={{ color: theme.muted, fontSize: 56, fontWeight: 600 }}>
          Every single morning.
        </div>
      </FadeUp>
    </Scene>
  );
};

// ─── Scene 2 — Brand reveal ──────────────────────────────────────────────────

const Brand: React.FC = () => {
  const mark = useEnter(0, 130);
  const line = useEnter(24);

  return (
    <Scene duration={D.brand} justify="center">
      <div
        style={{
          color: theme.highlight,
          fontSize: 232,
          fontWeight: 800,
          letterSpacing: -8,
          transform: `scale(${interpolate(mark, [0, 1], [0.82, 1])})`,
          opacity: mark,
        }}
      >
        Wakeup
      </div>
      <div
        style={{
          height: 5,
          background: theme.text,
          marginTop: 20,
          width: interpolate(line, [0, 1], [0, 380]),
        }}
      />
      <FadeUp delay={42} style={{ marginTop: 46 }}>
        <div style={{ color: theme.textSoft, fontSize: 62, fontWeight: 500 }}>
          An alarm you can't sleep through.
        </div>
      </FadeUp>
    </Scene>
  );
};

// ─── Scene 3 — Setup: a phone with the alarm card ────────────────────────────

const Setup: React.FC = () => {
  const frame = useCurrentFrame();
  const phone = useEnter(10, 130);
  const dollars = Math.round(
    interpolate(frame, [62, 108], [0, 5], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    })
  );

  return (
    <Scene duration={D.setup} justify="center">
      <Kicker>Step one</Kicker>
      <FadeUp delay={6} style={{ marginTop: 14 }}>
        <div
          style={{ color: theme.highlight, fontSize: 86, fontWeight: 800 }}
        >
          Set your alarm.
        </div>
      </FadeUp>

      <div
        style={{
          alignSelf: "center",
          marginTop: 48,
          opacity: phone,
          transform: `translateY(${interpolate(phone, [0, 1], [70, 0])}px)`,
        }}
      >
        <div
          style={{
            width: 540,
            height: 1010,
            borderRadius: 66,
            border: `3px solid ${theme.border}`,
            background: "#111111",
            padding: 26,
          }}
        >
          <div
            style={{
              height: "100%",
              borderRadius: 44,
              background: "#0d0d0d",
              border: `1px solid ${theme.border}`,
              padding: 40,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              style={{ display: "flex", alignItems: "center", gap: 14 }}
            >
              <div
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 7,
                  background: theme.text,
                }}
              />
              <div
                style={{
                  color: theme.text,
                  fontSize: 26,
                  fontWeight: 800,
                  letterSpacing: 3,
                }}
              >
                READY
              </div>
            </div>

            <div
              style={{
                color: theme.highlight,
                fontSize: 168,
                fontWeight: 900,
                letterSpacing: -4,
                marginTop: 64,
              }}
            >
              07:00
            </div>
            <div
              style={{ color: theme.muted, fontSize: 30, marginTop: 6 }}
            >
              Tomorrow morning
            </div>

            <div style={{ flex: 1 }} />

            <div
              style={{
                background: theme.surface,
                borderRadius: 26,
                border: `1px solid ${theme.border}`,
                padding: 30,
              }}
            >
              <div
                style={{
                  color: theme.muted,
                  fontSize: 24,
                  letterSpacing: 3,
                  fontWeight: 700,
                }}
              >
                COMMITMENT
              </div>
              <div
                style={{
                  color: theme.highlight,
                  fontSize: 104,
                  fontWeight: 900,
                  marginTop: 4,
                }}
              >
                ${dollars}
              </div>
            </div>
          </div>
        </div>
      </div>

      <FadeUp delay={74} style={{ marginTop: 40, alignSelf: "center" }}>
        <div style={{ color: theme.textSoft, fontSize: 52, fontWeight: 500 }}>
          Put a little SOL on the line.
        </div>
      </FadeUp>
    </Scene>
  );
};

// ─── Scene 4 — Challenge: photograph the object ──────────────────────────────

const Corner: React.FC<{ v: "top" | "bottom"; h: "left" | "right" }> = ({
  v,
  h,
}) => {
  const size = 78;
  const w = 7;
  return (
    <div
      style={{
        position: "absolute",
        width: size,
        height: size,
        [v]: 0,
        [h]: 0,
        borderTop: v === "top" ? `${w}px solid ${theme.text}` : undefined,
        borderBottom:
          v === "bottom" ? `${w}px solid ${theme.text}` : undefined,
        borderLeft: h === "left" ? `${w}px solid ${theme.text}` : undefined,
        borderRight: h === "right" ? `${w}px solid ${theme.text}` : undefined,
      }}
    />
  );
};

const Challenge: React.FC = () => {
  const frame = useCurrentFrame();
  const objects = ["A MUG.", "A PLANT.", "A SHOE."];
  const cycleStart = 78;
  const per = 42;
  const idx = Math.max(
    0,
    Math.min(objects.length - 1, Math.floor((frame - cycleStart) / per))
  );
  const local = frame - cycleStart - idx * per;
  const objIn = interpolate(local, [0, 9], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const recPulse = 0.4 + 0.6 * Math.abs(Math.sin(frame / 9));

  return (
    <Scene duration={D.challenge} justify="center">
      <FadeUp delay={0}>
        <div style={{ color: theme.highlight, fontSize: 78, fontWeight: 800 }}>
          It rings.
        </div>
      </FadeUp>
      <FadeUp delay={12}>
        <div style={{ color: theme.highlight, fontSize: 78, fontWeight: 800 }}>
          No snooze button.
        </div>
      </FadeUp>
      <FadeUp delay={30} style={{ marginTop: 14 }}>
        <div style={{ color: theme.muted, fontSize: 46, fontWeight: 500 }}>
          Only a challenge — photograph the object.
        </div>
      </FadeUp>

      <div
        style={{
          alignSelf: "center",
          position: "relative",
          width: 760,
          height: 720,
          marginTop: 60,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Corner v="top" h="left" />
        <Corner v="top" h="right" />
        <Corner v="bottom" h="left" />
        <Corner v="bottom" h="right" />

        <div
          style={{
            position: "absolute",
            top: 30,
            right: 30,
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div
            style={{
              width: 18,
              height: 18,
              borderRadius: 9,
              background: theme.text,
              opacity: recPulse,
            }}
          />
          <div
            style={{
              color: theme.muted,
              fontSize: 26,
              letterSpacing: 3,
              fontWeight: 700,
            }}
          >
            FIND
          </div>
        </div>

        <div
          style={{
            color: theme.highlight,
            fontSize: 132,
            fontWeight: 900,
            letterSpacing: -2,
            opacity: objIn,
            transform: `scale(${interpolate(objIn, [0, 1], [0.86, 1])})`,
          }}
        >
          {objects[idx]}
        </div>
      </div>
    </Scene>
  );
};

// ─── Scene 5 — Stakes: two outcomes ──────────────────────────────────────────

const Outcome: React.FC<{
  delay: number;
  kicker: string;
  line: string;
  dim?: boolean;
}> = ({ delay, kicker, line, dim }) => {
  const p = useEnter(delay);
  return (
    <div
      style={{
        opacity: p,
        transform: `translateY(${interpolate(p, [0, 1], [30, 0])}px)`,
      }}
    >
      <div
        style={{
          color: dim ? theme.muted : theme.text,
          fontSize: 30,
          letterSpacing: 6,
          fontWeight: 700,
        }}
      >
        {kicker}
      </div>
      <div
        style={{
          color: dim ? theme.muted : theme.highlight,
          fontSize: 72,
          fontWeight: 800,
          marginTop: 14,
          lineHeight: 1.15,
          whiteSpace: "pre-line",
        }}
      >
        {line}
      </div>
    </div>
  );
};

const Stakes: React.FC = () => {
  const divider = useEnter(40);
  return (
    <Scene duration={D.stakes} justify="center">
      <Kicker>The stakes</Kicker>
      <div style={{ height: 70 }} />
      <Outcome
        delay={10}
        kicker="Wake up in time"
        line={"Your SOL comes back —\nplus WAKE rewards."}
      />
      <div
        style={{
          height: 3,
          background: theme.border,
          width: interpolate(divider, [0, 1], [0, 860]),
          margin: "70px 0",
        }}
      />
      <Outcome
        delay={58}
        kicker="Sleep through it"
        line={"It funds everyone\nwho did wake up."}
        dim
      />
    </Scene>
  );
};

// ─── Scene 6 — Close ─────────────────────────────────────────────────────────

const Close: React.FC = () => {
  const mark = useEnter(4, 130);
  return (
    <Scene duration={D.close} justify="center">
      <div
        style={{
          color: theme.highlight,
          fontSize: 204,
          fontWeight: 800,
          letterSpacing: -8,
          opacity: mark,
          transform: `scale(${interpolate(mark, [0, 1], [0.85, 1])})`,
        }}
      >
        Wakeup
      </div>
      <FadeUp delay={30} style={{ marginTop: 40 }}>
        <div
          style={{
            color: theme.text,
            fontSize: 70,
            fontWeight: 700,
            lineHeight: 1.25,
          }}
        >
          Put something on the line.
        </div>
        <div
          style={{
            color: theme.text,
            fontSize: 70,
            fontWeight: 700,
            lineHeight: 1.25,
          }}
        >
          Actually wake up.
        </div>
      </FadeUp>
      <FadeUp delay={66} style={{ marginTop: 56 }}>
        <div
          style={{
            color: theme.muted,
            fontSize: 34,
            letterSpacing: 4,
            fontWeight: 600,
          }}
        >
          BUILT ON SOLANA MOBILE
        </div>
      </FadeUp>
    </Scene>
  );
};

// ─── Composition ─────────────────────────────────────────────────────────────

export const WakeupPromo: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg }}>
      <Series>
        <Series.Sequence durationInFrames={D.hook}>
          <Hook />
        </Series.Sequence>
        <Series.Sequence durationInFrames={D.brand}>
          <Brand />
        </Series.Sequence>
        <Series.Sequence durationInFrames={D.setup}>
          <Setup />
        </Series.Sequence>
        <Series.Sequence durationInFrames={D.challenge}>
          <Challenge />
        </Series.Sequence>
        <Series.Sequence durationInFrames={D.stakes}>
          <Stakes />
        </Series.Sequence>
        <Series.Sequence durationInFrames={D.close}>
          <Close />
        </Series.Sequence>
      </Series>
    </AbsoluteFill>
  );
};
