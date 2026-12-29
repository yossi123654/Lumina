/** What a player reaches without stretching, in metres. */
const WIDE = 0.95;
const HIGH = 0.56;

export interface Point {
  x: number;
  y: number;
  /** Pixels a metre takes there. */
  metre: number;
}

/**
 * The part of the camera's picture that stands for the screen. It is as large as the
 * player can reach, near or far, and hands that leave it pull it along: nothing to set up.
 */
export class Reach {
  private wide: number;
  private high: number;
  private x = 0;
  private y = 0;
  private w = 0;
  private h = 0;

  /** The size of the camera's picture. */
  constructor(wide: number, high: number) {
    this.wide = wide;
    this.high = high;
  }

  private size(metre: number): [number, number] {
    // Not to the edges: a hand there is cut off, and cannot be seen.
    return [Math.min(WIDE * metre, this.wide * 0.84), Math.min(HIGH * metre, this.high * 0.68)];
  }

  /** Lays it around a player's first hand. `side` is above zero for the right one. */
  begin({ x, y, metre }: Point, side: number) {
    [this.w, this.h] = this.size(metre);
    // In the camera's picture, the player's right is on the left.
    this.x = x - this.w * (0.5 - 0.14 * Math.min(Math.max(side, -1), 1));
    this.y = y - this.h * 0.52;
    this.hold([{ x, y, metre }], 0);
  }

  /** Follows the hands. */
  hold(hands: readonly Point[], dt: number) {
    if (!hands.length || !this.w) return;
    const mean = (of: (p: Point) => number) => hands.reduce((sum, p) => sum + of(p), 0) / hands.length;
    const [w, h] = this.size(mean((p) => p.metre));
    // It grows and shrinks around the hands, so that they stay where they are on the screen,
    // and only for a player who comes closer or steps back: a hand that turns seems to do both.
    const ease = 1 - Math.exp(-dt / 1.5);
    const by = (is: number, want: number) => 1 + (Math.abs(Math.log(want / is)) > 0.25 ? (want / is - 1) * ease : 0);
    const [bw, bh] = [by(this.w, w), by(this.h, h)];
    this.x = mean((p) => p.x) + (this.x - mean((p) => p.x)) * bw;
    this.y = mean((p) => p.y) + (this.y - mean((p) => p.y)) * bh;
    this.w *= bw;
    this.h *= bh;
    const pull = (from: number, long: number, at: number[], end: number, edge: number): [number, number] => {
      const [low, high] = [Math.min(...at), Math.max(...at)];
      long = Math.max(long, high - low);
      from = Math.min(Math.max(from, high - long), low);
      return [Math.min(Math.max(from, end * edge), Math.max(end * (1 - edge) - long, end * edge)), long];
    };
    [this.x, this.w] = pull(this.x, this.w, hands.map((p) => p.x), this.wide, 0.03);
    [this.y, this.h] = pull(this.y, this.h, hands.map((p) => p.y), this.high, 0.08);
  }

  /** Where a point of the picture is on the screen: from 0 to 1, mirrored, and upwards. */
  place(x: number, y: number): [number, number] {
    return [1 - (x - this.x) / this.w, 1 - (y - this.y) / this.h];
  }
}
