import { type Grey, half, smaller } from "./flow.ts";
import type { Answer } from "./look.worker.ts";
import LookWorker from "./look.worker.ts?worker";
import { type Seen, type Tile, Watcher } from "./watcher.ts";

/** From the page, and back. At `rest` it forgets the hands and the pictures it has. */
export type Order = { trackers: number } | { rest: true } | { frame: VideoFrame };
/** `pace` is how long a look at a hand takes here, in milliseconds. */
export type Report = { ready: true } | { hands: Seen[]; pace: number } | { failed: string };
const say = (m: Report) => self.postMessage(m);

/** Pixels a side of what a tracker gets to see. */
const SIDE = 320;

interface Tracker {
  worker: Worker;
  ready: boolean;
  /** Who asked it to look. */
  asker?: Watcher;
}
const trackers: Tracker[] = [];
/** How many there will be. */
let wanted = 0;
let watcher: Watcher | undefined;
/** The picture that trackers look at, and one that came while the last was worked on. */
let newest: VideoFrame | undefined;
let waiting: VideoFrame | undefined;
let busy = false;
let empty = true;
/** How often it was told to rest, so that a picture from before is not taken for a new one. */
let rests = 0;

self.onmessage = ({ data }: MessageEvent<Order>) => {
  if ("trackers" in data) {
    wanted = data.trackers;
    hire();
  } else if ("rest" in data) {
    rest();
  } else {
    waiting?.close();
    waiting = data.frame;
    if (!busy) void work();
  }
};

/** The camera is off: a hand that comes back later is a new one, and may be anywhere. */
function rest() {
  rests++;
  newest?.close();
  waiting?.close();
  newest = waiting = watcher = undefined;
  // Hands may still be on their way to the page: this is the last it hears of them.
  if (!empty) say({ hands: [], pace: 0 });
  empty = true;
}

function hire() {
  const worker = new LookWorker();
  const t: Tracker = { worker, ready: false };
  const i = trackers.push(t) - 1;
  const fail = (failed: string) => {
    if (!i) return say({ failed });
    // The first tracker does without the others: one hand less is better than none.
    console.warn("A tracker stopped:", failed);
    worker.terminate();
    t.ready = false;
    t.asker = undefined;
    if (!watcher) return;
    watcher.drop(i, performance.now());
    tell(watcher);
  };
  worker.onerror = (e) => {
    // Or the page would hear of it too, and end everything.
    e.preventDefault();
    fail(e.message || "tracker");
  };
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    if ("failed" in data) return fail(data.failed);
    if ("ready" in data) {
      // One is enough to begin. The next finds the files at hand that this one had to fetch.
      if (!trackers.some((t) => t.ready)) say({ ready: true });
      t.ready = true;
      if (trackers.length < wanted) hire();
    } else {
      const { asker } = t;
      t.asker = undefined;
      if (asker && asker === watcher) {
        asker.found(i, data.looked, performance.now());
        tell(asker);
      }
    }
    next(i);
  };
}

async function work() {
  busy = true;
  while (waiting) {
    const frame = waiting;
    waiting = undefined;
    try {
      await take(frame);
    } catch (e) {
      frame.close();
      say({ failed: String(e) });
    }
  }
  busy = false;
}

async function take(frame: VideoFrame) {
  const { displayWidth: w, displayHeight: h } = frame;
  const turn = rests;
  const levels = smaller(await grey(frame), 4);
  if (turn !== rests) return frame.close();
  // A phone that is turned has another picture.
  if (watcher?.wide !== w || watcher.high !== h) watcher = new Watcher(w, h, wanted);
  watcher.see(levels, performance.now());
  newest?.close();
  newest = frame;
  tell(watcher);
  trackers.forEach((_, i) => next(i));
}

function tell(w: Watcher) {
  const hands = w.show();
  if (!hands.length && empty) return;
  empty = !hands.length;
  say({ hands, pace: w.pace });
}

function next(i: number) {
  const t = trackers[i];
  if (!t.ready || t.asker || !watcher || !newest) return;
  const tile = watcher.ask(i, performance.now());
  if (!tile) return;
  t.asker = watcher;
  const picture = cut(newest, tile);
  t.worker.postMessage(picture, [picture]);
}

const canvas = new OffscreenCanvas(SIDE, SIDE);
const ctx = canvas.getContext("2d", { alpha: false })!;
function cut(frame: VideoFrame, { x, y, side, hide }: Tile): ImageBitmap {
  const k = SIDE / side;
  ctx.fillStyle = "#222";
  ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.drawImage(frame, -x * k, -y * k, frame.displayWidth * k, frame.displayHeight * k);
  if (hide) {
    const [u, v, r] = hide;
    ctx.fillRect((u - r - x) * k, (v - r - y) * k, 2 * r * k, 2 * r * k);
  }
  return canvas.transferToImageBitmap();
}

let store = new Uint8Array(0);
/** The picture in grey, at half its size. */
async function grey(frame: VideoFrame): Promise<Grey> {
  const { format, displayWidth: w, displayHeight: h, visibleRect } = frame;
  if (format && visibleRect?.width === w && visibleRect.height === h) {
    const size = frame.allocationSize();
    if (store.length < size) store = new Uint8Array(size);
    const [{ offset, stride }] = await frame.copyTo(store);
    // Cameras give their light apart from their colours. In the other kinds, green comes closest.
    if (/^(I4|NV)/.test(format)) return half(store.subarray(offset), w, h, stride);
    return green(store.subarray(offset), w >> 1, h >> 1, stride * 2, 8);
  }
  small ??= new OffscreenCanvas(w >> 1, h >> 1).getContext("2d", { willReadFrequently: true })!;
  const { canvas: c } = small;
  if (c.width !== w >> 1 || c.height !== h >> 1) [c.width, c.height] = [w >> 1, h >> 1];
  small.drawImage(frame, 0, 0, c.width, c.height);
  return green(small.getImageData(0, 0, c.width, c.height).data, c.width, c.height, c.width * 4, 4);
}
let small: OffscreenCanvasRenderingContext2D | undefined;
function green(from: ArrayLike<number>, w: number, h: number, row: number, step: number): Grey {
  const px = new Uint8Array(w * h);
  for (let y = 0, o = 0; y < h; y++) for (let x = 0, i = y * row + 1; x < w; x++, i += step) px[o++] = from[i];
  return { w, h, px };
}
