// Bundled alarm sound presets.
//
// Drop the MP3 files at app/assets/sounds/<id>.mp3 — the filenames must match
// the `id` field below exactly. If a file is missing, the entry is filtered
// out by `availableSounds()` so the picker only ever shows what actually
// loaded.
//
// Metro requires require() paths to be string literals at bundle time. To add
// a new preset, edit SOUND_PRESETS below — the require() must reference a
// file that actually exists.

export type SoundPreset = {
  id: string;
  label: string;
  emoji: string;
  /** Metro asset module ID, or null if the file isn't present. */
  module: number | null;
};

function tryLoad(loader: () => number): number | null {
  try {
    return loader();
  } catch {
    return null;
  }
}

export const SOUND_PRESETS: SoundPreset[] = [
  {
    id: "classic",
    label: "Classic",
    emoji: "🔔",
    module: tryLoad(() => require("../assets/sounds/classic.mp3")),
  },
  {
    id: "hensound",
    label: "Rooster",
    emoji: "🐓",
    module: tryLoad(() => require("../assets/sounds/hensound.mp3")),
  },
  {
    id: "siren",
    label: "Siren",
    emoji: "🚨",
    module: tryLoad(() => require("../assets/sounds/siren.mp3")),
  },
];

export const DEFAULT_SOUND_ID = "classic";

/** Sounds whose asset file is actually bundled. */
export function availableSounds(): SoundPreset[] {
  return SOUND_PRESETS.filter((s) => s.module != null);
}

/** Resolve a chosen-sound id to a preset, falling back to the first available one. */
export function getSoundById(id: string | null | undefined): SoundPreset | null {
  const available = availableSounds();
  if (available.length === 0) return null;
  if (!id) return available[0];
  return available.find((s) => s.id === id) ?? available[0];
}
