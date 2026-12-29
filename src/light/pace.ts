/** Quicker than this, in seconds a frame, is always quick enough. A 50 Hz screen just passes. */
const QUICK = 1 / 47;
/** Slower than on a slow screen by this much, it is the computer that cannot keep up. */
const WORSE = 1.3;
/** Simpler light has helped if a frame takes less than this part of what it took. */
const HELPED = 0.85;
/** One gap this long, in seconds, says nothing; two in a row are a very slow computer. */
const GAP = 0.25;
/** What is measured before a decision: so many frames, or so many seconds with a few frames in them. */
const ENOUGH = { frames: 120, seconds: 2.5, least: 8 };
/** Left out while the page starts, and after each change: the frames then are always slow. */
const START = { frames: 150, seconds: 3 };
const SETTLE = { frames: 30, seconds: 0.5 };

/**
 * Decides from the time the frames take whether the light should be simpler. It counts
 * seconds as well as frames, or the slowest computers would wait the longest for help.
 */
export class Pace {
  private skip = { ...START };
  private frames = 0;
  private spent = 0;
  private gap = false;
  /** Seconds a frame took before the last step down; 0 when none is on trial. */
  private before = 0;
  /** Seconds a frame takes on a screen that is slow by itself: simpler light did not help there. */
  private floor = 0;

  /** One more frame of so many seconds. Tells how many steps better the light should be: -1, 0 or 1. */
  step(dt: number, tier: number): -1 | 0 | 1 {
    const gap = dt > GAP;
    const alone = gap && !this.gap;
    this.gap = gap;
    if (alone) return 0;
    if (this.skip.frames > 0 && this.skip.seconds > 0) {
      this.skip.frames--;
      this.skip.seconds -= dt;
      return 0;
    }
    this.frames++;
    this.spent += dt;
    if (this.frames < ENOUGH.frames && (this.spent < ENOUGH.seconds || this.frames < ENOUGH.least)) return 0;
    const mean = this.spent / this.frames;
    const { before } = this;
    this.before = 0;
    this.excuse();
    if (before && mean > before * HELPED) {
      this.floor = mean;
      return 1;
    }
    // A quicker stretch shows that the screen was not the limit.
    this.floor = Math.min(this.floor, mean);
    if (tier > 0 && mean > Math.max(QUICK, this.floor * WORSE)) {
      this.before = mean;
      return -1;
    }
    return 0;
  }

  /** What was measured does not count, nor do the next few frames. */
  excuse() {
    this.skip.frames = Math.max(this.skip.frames, SETTLE.frames);
    this.skip.seconds = Math.max(this.skip.seconds, SETTLE.seconds);
    this.frames = 0;
    this.spent = 0;
  }

  /** The light got better for another reason: the last step down is no longer on trial. */
  better() {
    this.before = 0;
    this.excuse();
  }
}
