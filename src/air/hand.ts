/** What one look tells of a hand: 21 joints, first the wrist, then four a finger from the thumb on. */
export interface Looked {
  /** x and y of every joint in the picture that was looked at, from 0 to 1. */
  at: ArrayLike<number>;
  /** x, y and z of every joint in metres, around the hand's own middle. */
  real: ArrayLike<number>;
  /** How surely it is a right hand, or below zero a left one. */
  side: number;
}

const KNUCKLES = [5, 9, 13, 17];

/**
 * 0 for an open hand, 1 for a fist: by how close the fingertips are to the wrist, or by how
 * bent the fingers are, which shows first. What the thumb does tells nothing: on a hand at
 * ease it lies as close to the index finger as in a pinch.
 */
export function closed(real: ArrayLike<number>): number {
  const far = (a: number, b: number) =>
    Math.hypot(real[a * 3] - real[b * 3], real[a * 3 + 1] - real[b * 3 + 1], real[a * 3 + 2] - real[b * 3 + 2]);
  let [reach, straight] = [0, 0];
  for (const k of KNUCKLES) {
    reach += far(k + 3, 0) / far(k, 0) / 4;
    straight += far(k, k + 3) / (far(k, k + 1) + far(k + 1, k + 2) + far(k + 2, k + 3)) / 4;
  }
  return Math.min(Math.max((1.62 - reach) / 0.5, (0.93 - straight) / 0.28, 0), 1);
}

/** The middle of the palm: it stays where it is while the fingers close. */
export function palm(at: ArrayLike<number>): [number, number] {
  const mean = (i: number) => 0.36 * at[i] + 0.16 * KNUCKLES.reduce((sum, k) => sum + at[k * 2 + i], 0);
  return [mean(0), mean(1)];
}

/**
 * How many pixels a metre takes where the hand is. A palm seen from the side is narrow,
 * and one that tips towards the camera is short: the larger of the two answers is right.
 */
export function metre(at: ArrayLike<number>): number {
  const [wide, long] = span(at);
  return Math.max(long / 0.094, wide / 0.066);
}

/** How wide and how long a palm looks, whichever way it points. */
export function span(at: ArrayLike<number>): [wide: number, long: number] {
  const far = (a: number, b: number) => Math.hypot(at[a * 2] - at[b * 2], at[a * 2 + 1] - at[b * 2 + 1]);
  return [far(5, 17), far(0, 9)];
}

/** From the wrist to the middle knuckle, as a direction. */
function up(at: ArrayLike<number>): [number, number] {
  const [x, y] = [at[18] - at[0], at[19] - at[1]];
  const long = Math.hypot(x, y) || 1;
  return [x / long, y / long];
}
/** How far the index finger's knuckle is to the right of the little finger's, for a hand that points up. */
export function across(at: ArrayLike<number>): number {
  const [x, y] = up(at);
  return (at[10] - at[34]) * y - (at[11] - at[35]) * x;
}

/** Metres that a palm is at least shown wide. */
const THIN = 0.05;
/**
 * Fans out a hand that is seen from its edge, finger by finger: that thin it would not look
 * like one, and the tracker often takes a fist for it. `side` is above zero when its index
 * finger belongs on the right, and below when on the left.
 */
export function broad(at: Float32Array, side: number): Float32Array {
  const is = across(at);
  const by = (side < 0 ? Math.min(is, -THIN) : Math.max(is, THIN)) - is;
  const [x, y] = up(at);
  return at.map((v, i) => {
    const k = i >> 1;
    const share = !k ? 0 : k < 5 ? 0.1 + 0.1 * k : 0.5 - Math.floor((k - 5) / 4) / 3;
    return v + by * share * (i % 2 ? -x : y);
  });
}

/** How closed a hand must be to land, and below what it lifts again. */
const LAND = 0.5;
const LIFT = 0.35;

/** Turns how closed a hand is, look after look, into a finger that lands and lifts. */
export class Grip {
  on = false;
  /** A hand that comes in closed only rests, or holds something. */
  private open = false;
  private last = 0;
  private at = 0;

  /** `taken` is when the picture was made, `now` when the look at it was done. */
  feel(shut: number, taken: number, now: number): boolean {
    // By now the hand is further on its way.
    const rate = this.at ? (shut - this.last) / Math.max(taken - this.at, 16) : 0;
    const by = shut + Math.min(Math.max(rate * (now - taken), -0.5), 0.5);
    this.last = shut;
    this.at = taken;
    if (shut < 0.3) this.open = true;
    // Where it is going does not count alone: one odd look would play a note, or end it.
    this.on = this.open && (this.on ? by > LIFT || shut > LAND : by > LAND && shut > LIFT);
    return this.on;
  }
}
