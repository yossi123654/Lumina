import { type Inst, instrument, type Role } from "../instruments.ts";

/** Four bars, the length of the backing's chords, so that a loop always fits them. */
export const LOOP_BEATS = 16;
/** Loops snap to sixteenths. */
const GRID = 0.25;
const MOST = 400;

export interface Point {
  /** Beats since the finger came down. */
  at: number;
  x: number;
  y: number;
}

/** One finger, from touch to lift. */
export interface Gesture {
  inst: Inst;
  cols: number;
  /** Beat within the loop, 0 to LOOP_BEATS. */
  start: number;
  /** Beat of the song when it was played: it does not echo itself at once. */
  origin: number;
  points: Point[];
  length: number;
}

type Layer = Gesture[];

export class Looper {
  layers: Layer[] = [];
  recording = false;
  private open = new Map<string, Gesture>();
  private past: Layer[][] = [];

  get count() {
    return this.layers.reduce((n, l) => n + l.length, 0);
  }
  get full() {
    return this.count >= MOST;
  }
  get canUndo() {
    return this.past.length > 0;
  }
  has(role: Role) {
    return this.layers.some((l) => l.some((g) => instrument(g.inst).role === role));
  }

  record() {
    if (this.recording || this.full) return;
    this.past.push(this.layers);
    this.layers = [...this.layers, []];
    this.recording = true;
  }

  stop(beat: number) {
    if (!this.recording) return;
    for (const key of [...this.open.keys()]) this.end(key, beat);
    this.recording = false;
    // Nothing played: as if it had not been pressed.
    if (!this.layers.at(-1)?.length) this.layers = this.past.pop() ?? [];
  }

  /** Takes back the last recording, or the last clear. */
  undo() {
    this.open.clear();
    this.recording = false;
    this.layers = this.past.pop() ?? this.layers;
  }

  clear() {
    this.open.clear();
    if (this.recording) {
      this.recording = false;
      this.layers = this.layers.filter((l) => l.length);
    }
    if (!this.layers.length) return;
    this.past.push(this.layers);
    this.layers = [];
  }

  begin(key: string, inst: Inst, cols: number, x: number, y: number, beat: number) {
    if (!this.recording || this.full) return;
    const origin = Math.round(beat / GRID) * GRID;
    const start = ((origin % LOOP_BEATS) + LOOP_BEATS) % LOOP_BEATS;
    // Beats of the later points count from the touch itself: the whole gesture moves onto the grid.
    this.open.set(key, { inst, cols, start, origin: beat, points: [{ at: 0, x, y }], length: 0 });
  }

  move(key: string, x: number, y: number, beat: number) {
    const g = this.open.get(key);
    if (!g) return;
    const at = beat - g.origin;
    const last = g.points[g.points.length - 1];
    if (at >= LOOP_BEATS || at - last.at < 0.03) return;
    g.points.push({ at, x, y });
  }

  end(key: string, beat: number) {
    const g = this.open.get(key);
    if (!g) return;
    this.open.delete(key);
    g.length = Math.min(Math.max(beat - g.origin, 0.1), LOOP_BEATS);
    this.layers.at(-1)?.push(g);
  }

  /** The gestures that begin from one beat up to, not including, another. */
  due(from: number, to: number): { gesture: Gesture; beat: number }[] {
    const out: { gesture: Gesture; beat: number }[] = [];
    for (const layer of this.layers)
      for (const gesture of layer) {
        const beat = gesture.start + Math.ceil((from - gesture.start) / LOOP_BEATS) * LOOP_BEATS;
        if (beat < to && beat > gesture.origin + 0.5) out.push({ gesture, beat });
      }
    return out;
  }
}
