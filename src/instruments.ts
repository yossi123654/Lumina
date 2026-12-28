import type { Sound } from "./worlds.ts";

export type Role = "melody" | "chords" | "bass" | "drums";
export type Inst =
  | "synth" | "piano" | "harp" | "guitar" | "violin" | "flute" | "choir" | "handpan"
  | "chords" | "bass" | "drums" | "hands";

/** How an instrument's light looks. Sizes are in short sides of the screen. */
export interface Look {
  /** Of the trail. */
  wide: number;
  dye: number;
  /** How far the ring of a touch runs, and how many follow each other. */
  wave: number;
  rings: number;
  /** Sparks thrown by a touch. */
  jets: number;
  /** What is thrown when the finger lifts, as a share. */
  lift: number;
  /** A string that swings from the top of the screen to the bottom. */
  string: number;
  /** How strongly dust gathers at the finger. */
  pull: number;
}

export interface Instrument {
  id: Inst;
  name: string;
  role: Role;
  /** Missing when each world has its own. */
  sound?: Sound;
  /** MIDI note at the middle of the screen, and the most notes across it. */
  middle: number;
  most: number;
  look: Look;
}

const SAMPLED = { osc: [], decay: 1, glide: 0.05 } as const;

export const INSTRUMENTS: readonly Instrument[] = [
  {
    id: "synth", name: "Synth", role: "melody", middle: 69, most: 24,
    look: { wide: 0.02, dye: 1, wave: 0.32, rings: 1, jets: 7, lift: 1, string: 0, pull: 1 },
  },
  {
    id: "piano", name: "Piano", role: "melody", middle: 66, most: 24,
    sound: {
      ...SAMPLED, sample: "piano", strike: true,
      attack: 0.001, sustain: 1, release: 0.45, cut: [900, 16000], gain: 0.53, verb: 0.3, echo: 0.04,
    },
    look: { wide: 0.014, dye: 1.1, wave: 0.24, rings: 1, jets: 12, lift: 0.3, string: 0, pull: 0.8 },
  },
  {
    id: "harp", name: "Harp", role: "melody", middle: 67, most: 24,
    sound: {
      ...SAMPLED, sample: "harp", strike: true,
      attack: 0.001, sustain: 1, release: 2.6, cut: [1100, 13000], gain: 0.27, verb: 0.48, echo: 0.1,
    },
    look: { wide: 0.011, dye: 0.8, wave: 0.14, rings: 1, jets: 4, lift: 0.15, string: 1, pull: 0.5 },
  },
  {
    id: "guitar", name: "Guitar", role: "melody", middle: 59, most: 20,
    sound: {
      ...SAMPLED, sample: "guitar", strike: true,
      attack: 0.001, sustain: 1, release: 1.1, cut: [900, 12000], gain: 0.38, verb: 0.26, echo: 0.1,
    },
    look: { wide: 0.016, dye: 0.95, wave: 0.2, rings: 1, jets: 6, lift: 0.2, string: 0.75, pull: 0.6 },
  },
  {
    id: "violin", name: "Violin", role: "melody", middle: 72, most: 18,
    sound: {
      ...SAMPLED, sample: "violin", swell: true, vibrato: { rate: 5.6, cents: 17, after: 0.35 },
      attack: 0.09, sustain: 1, release: 0.4, cut: [1300, 11000], gain: 0.48, verb: 0.42, echo: 0.08,
    },
    look: { wide: 0.012, dye: 1.2, wave: 0.12, rings: 1, jets: 3, lift: 0.6, string: 0, pull: 1.4 },
  },
  {
    id: "flute", name: "Flute", role: "melody", middle: 76, most: 16,
    sound: {
      ...SAMPLED, sample: "flute", swell: true, vibrato: { rate: 5, cents: 11, after: 0.5 },
      attack: 0.055, sustain: 1, release: 0.28, cut: [1600, 12000], gain: 0.66, verb: 0.5, echo: 0.14,
    },
    look: { wide: 0.032, dye: 0.5, wave: 0.18, rings: 1, jets: 3, lift: 0.6, string: 0, pull: 2 },
  },
  {
    id: "choir", name: "Choir", role: "melody", middle: 64, most: 14,
    sound: {
      ...SAMPLED, sample: "choir", swell: true, glide: 0.12,
      attack: 0.22, sustain: 1, release: 1.1, cut: [900, 9000], gain: 0.58, verb: 0.6, echo: 0,
    },
    look: { wide: 0.058, dye: 0.5, wave: 0.6, rings: 1, jets: 5, lift: 0.8, string: 0, pull: 1.2 },
  },
  {
    id: "handpan", name: "Handpan", role: "melody", middle: 62, most: 10,
    sound: {
      ...SAMPLED, sample: "handpan", strike: true,
      attack: 0.001, sustain: 1, release: 3, cut: [700, 9000], gain: 0.44, verb: 0.45, echo: 0.12,
    },
    look: { wide: 0.026, dye: 0.8, wave: 0.5, rings: 3, jets: 6, lift: 0.1, string: 0, pull: 0.6 },
  },
  {
    id: "chords", name: "Chords", role: "chords", middle: 60, most: 7,
    look: { wide: 0.036, dye: 0.85, wave: 0.5, rings: 1, jets: 10, lift: 1, string: 0, pull: 1 },
  },
  {
    id: "bass", name: "Bass", role: "bass", middle: 40, most: 8,
    look: { wide: 0.05, dye: 0.8, wave: 0.7, rings: 1, jets: 8, lift: 1, string: 0, pull: 1 },
  },
  {
    id: "drums", name: "Drums", role: "drums", middle: 0, most: 6,
    look: { wide: 0.03, dye: 1.15, wave: 0.85, rings: 1, jets: 14, lift: 0.5, string: 0, pull: 0.6 },
  },
  {
    id: "hands", name: "Hand drums", role: "drums", middle: 0, most: 6,
    look: { wide: 0.024, dye: 1.1, wave: 0.5, rings: 2, jets: 10, lift: 0.3, string: 0, pull: 0.6 },
  },
];

const byId = Object.fromEntries(INSTRUMENTS.map((i) => [i.id, i])) as Record<Inst, Instrument>;
export const instrument = (id: Inst) => byId[id];
