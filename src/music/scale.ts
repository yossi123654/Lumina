import { type Inst, instrument } from "../instruments.ts";
import type { World } from "../worlds.ts";

/** MIDI note of the nth step of a scale; steps run on through the octaves. */
export function step(root: number, scale: readonly number[], n: number): number {
  const octave = Math.floor(n / scale.length);
  return root + 12 * octave + scale[n - octave * scale.length];
}

export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** What lies across the screen, from left to right, for each kind of drums. */
export const DRUMS = {
  drums: ["kick", "tom", "snare", "clap", "hat", "bell"],
  hands: ["doum", "conga", "slap", "tek", "riq", "shaker"],
} as const;
export type Drum = (typeof DRUMS)[keyof typeof DRUMS][number];

/** How many notes lie across the screen: fingers need the same room on any size. */
export function columnsFor(inst: Inst, width: number): number {
  const { role, most } = instrument(inst);
  return role === "melody" ? Math.min(Math.max(Math.round(width / 88), 8), most) : most;
}

export const columnAt = (x: number, cols: number) => Math.min(Math.max(Math.floor(x * cols), 0), cols - 1);

/**
 * The column a computer key plays: A to L and the key after it, then Q to P above them,
 * with a column each. They sit in the middle of a wide screen; some have none on a small one.
 */
export function keyColumn(i: number, cols: number): number | undefined {
  const col = Math.max(0, Math.floor((cols - 20) / 2)) + i;
  return col < cols ? col : undefined;
}

/** Three notes of a chord, turned over so that they stay near `low`. */
export function chord(world: World, degree: number, low: number): number[] {
  return [0, 2, 4]
    .map((n) => {
      const midi = step(world.root, world.mode, degree + n);
      return low + ((((midi - low) % 12) + 12) % 12);
    })
    .sort((a, b) => a - b);
}

/** The row of chords, each turned over so that it sits just above the one on its left. */
function chordRow(world: World, cols: number): number[][] {
  let low = 53;
  let before = 0;
  return Array.from({ length: cols }, (_, c) => {
    const degree = world.chordRow[c % world.chordRow.length];
    for (; ; low++) {
      const notes = chord(world, degree, low);
      const mean = notes.reduce((a, b) => a + b, 0) / notes.length;
      if (mean <= before) continue;
      before = mean;
      return notes;
    }
  });
}

export const bassRoot = (world: World) => world.root - (world.root >= 55 ? 24 : 12);

/** The notes a column plays. Drums have none: see DRUMS. */
export function notesFor(world: World, inst: Inst, cols: number, col: number): number[] {
  const { role, middle } = instrument(inst);
  switch (role) {
    case "melody": {
      const centre = ((middle - world.root) / 12) * world.scale.length;
      return [step(world.root, world.scale, Math.round(centre - (cols - 1) / 2) + col)];
    }
    case "chords":
      return chordRow(world, cols)[col];
    case "bass":
      return [step(bassRoot(world), world.scale, col)];
    case "drums":
      return [];
  }
}
