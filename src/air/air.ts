import type { Order, Report } from "./watch.worker.ts";
import WatchWorker from "./watch.worker.ts?worker";
import type { Seen } from "./watcher.ts";

/** Why it does not work: not allowed, no camera, one that another app holds, or something else. */
export type Trouble = "refused" | "none" | "taken" | "broken";

const CAMERA: MediaStreamConstraints = {
  video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
  audio: false,
};
/** Milliseconds a look at a hand may take: below the first there is room for more light, above the second none. */
const QUICK = 70;
const SLOW = 105;

/** How often it is checked that the camera still sends pictures, in milliseconds. The rest is counted in these beats. */
const BEAT = 350;
/** Without a picture for so long, a hand may have opened unseen; and then the camera is taken to be gone. */
const STILL = 3;
const GONE = 12;
/** A camera that went away is tried again after about 1, 3, 7, 15 and 27 seconds, and given up after 30. */
const TRIES = [3, 9, 20, 43, 77];
const PATIENCE = 86;

/**
 * Playing without touching: a camera follows the hands. Its pictures go to a thread of
 * this page and no further; none is kept.
 */
export class Air {
  on = false;
  /**
   * How much the light should leave to the hands, from 0 to 2. Often both want the same
   * chip. It begins with most, and gives back what this computer turns out not to need.
   */
  needs = 2;
  private least = 0;
  private judged = 0;

  private told: (hands: readonly Seen[]) => void;
  private lost: (why: Trouble) => void;
  private waiting: (on: boolean) => void;
  private video = document.createElement("video");
  private worker?: Worker;
  /** Counts how often it was switched, so that a late answer to an old question is not taken for a new one. */
  private turn = 0;
  /** Ends a start that is still under way. */
  private end?: (why?: unknown) => void;
  /** The turn in which the browser is being asked for the camera, or 0. */
  private asking = 0;
  private heart?: ReturnType<typeof setInterval>;
  /** Beats since the last picture. */
  private still = 0;
  /** The camera went away by itself. Why, for how many beats, how often it was tried, and whether one was plugged in since. */
  private away = false;
  private why: unknown;
  private waited = 0;
  private tried = 0;
  private plugged = false;

  static readonly possible =
    isSecureContext && !!navigator.mediaDevices?.getUserMedia && "VideoFrame" in window && "OffscreenCanvas" in window &&
    "requestVideoFrameCallback" in HTMLVideoElement.prototype;

  /**
   * `told` hears where the hands are, `waiting` that the camera went away by itself and is
   * tried again, or is back, and `lost` that it stays away and all is switched off.
   */
  constructor(told: (hands: readonly Seen[]) => void, lost: (why: Trouble) => void, waiting: (on: boolean) => void) {
    this.told = told;
    this.lost = lost;
    this.waiting = waiting;
    this.video.muted = true;
    this.video.playsInline = true;
    // Nobody sees this page: the camera has no business being on.
    document.addEventListener("visibilitychange", () => {
      if (!this.on) return;
      if (document.hidden) return this.shut();
      this.waited = this.tried = 0;
      this.reopen();
    });
    navigator.mediaDevices.addEventListener("devicechange", () => (this.plugged = true));
  }

  /** Answers true when hands can be seen, and false if it was switched off before that. */
  async start(): Promise<boolean> {
    if (this.on) return true;
    this.on = true;
    this.needs = 2;
    const turn = ++this.turn;
    this.heart = setInterval(() => this.beat(), BEAT);
    try {
      const ended = new Promise<void>((over, no) => (this.end = (why) => (why ? no(why) : over())));
      await Promise.race([ended, Promise.all([this.open(turn), this.hire(turn)])]);
      return this.turn === turn;
    } catch (e) {
      if (this.turn !== turn) return false;
      this.stop();
      throw trouble(e);
    } finally {
      if (this.turn === turn) this.end = undefined;
    }
  }

  stop() {
    this.turn++;
    this.on = this.away = false;
    clearInterval(this.heart);
    this.end?.();
    this.end = undefined;
    this.shut();
    this.worker?.terminate();
    this.worker = undefined;
  }

  private fail(e: unknown) {
    if (!this.on) return;
    if (this.end) return this.end(e);
    this.stop();
    this.lost(trouble(e));
  }

  /** Looks after the camera while somebody sees the page. */
  private beat() {
    if (!this.on || document.hidden) return;
    this.still++;
    if (this.away && ++this.waited > PATIENCE) return this.fail(this.why);
    if (this.video.srcObject) {
      if (this.still === STILL) this.rest();
      // While it starts, the page says so already.
      if (this.still >= GONE && !this.end) this.lose(new Error("The camera sends no pictures"));
    } else if (this.away && !this.asking && (this.plugged || this.waited >= TRIES[this.tried])) {
      if (!this.plugged) this.tried++;
      this.plugged = false;
      this.reopen();
    }
  }

  /** The camera went away by itself. It often comes back: after a sleep, or when a plug was loose. */
  private lose(e: unknown) {
    // Nobody waits for one that is not allowed, or that never came.
    if (this.end || denied(e)) return this.fail(e);
    this.shut();
    this.why = e;
    if (this.away) return;
    this.away = true;
    this.plugged = false;
    this.waited = this.tried = 0;
    this.waiting(true);
  }

  private reopen() {
    const { turn } = this;
    // A page that is hidden by now asks again when it is back.
    this.open(turn).catch((e) => this.turn === turn && !document.hidden && this.lose(e));
  }

  /** Starts the thread that watches. */
  private hire(turn: number): Promise<void> {
    const worker = (this.worker = new WatchWorker());
    // Each tracker keeps a processor busy: a small device follows one hand.
    worker.postMessage({ trackers: (navigator.hardwareConcurrency ?? 4) >= 4 ? 2 : 1 } satisfies Order);
    return new Promise((ready) => {
      worker.onerror = (e) => this.turn === turn && this.fail(new Error(e.message || "worker"));
      worker.onmessage = ({ data }: MessageEvent<Report>) => {
        if (this.turn !== turn) return;
        if ("hands" in data) {
          this.judge(data.hands.length ? data.pace : 0);
          // The last of them may come when the camera is off already, or has stopped.
          if (this.video.srcObject && this.still < STILL) this.told(data.hands);
        } else if ("ready" in data) ready();
        else this.fail(new Error(data.failed));
      };
    });
  }

  private judge(pace: number) {
    const now = performance.now();
    if (!pace) this.judged = now;
    if (now - this.judged < 3000) return;
    this.judged = now;
    // Where less was not enough once, it is not tried again.
    if (pace > SLOW && this.needs < 2) this.least = ++this.needs;
    else if (pace < QUICK && this.needs > this.least) this.needs--;
  }

  private async open(turn: number) {
    // One question at a time: its answer will do.
    if (this.asking === turn) return;
    this.asking = turn;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(CAMERA);
    } finally {
      if (this.asking === turn) this.asking = 0;
    }
    // Switched off, or away, while the browser asked.
    if (this.turn !== turn || document.hidden || this.video.srcObject) return stream.getTracks().forEach((t) => t.stop());
    const gone = () => this.video.srcObject === stream && this.lose(new DOMException("", "NotFoundError"));
    stream.getVideoTracks()[0].addEventListener("ended", gone);
    this.video.srcObject = stream;
    this.still = 0;
    const next = () => {
      if (this.video.srcObject !== stream) return;
      this.still = 0;
      if (this.away) {
        this.away = false;
        this.waiting(false);
      }
      this.video.requestVideoFrameCallback(next);
      if (!this.worker) return;
      const frame = new VideoFrame(this.video);
      this.worker.postMessage({ frame } satisfies Order, [frame]);
    };
    this.video.requestVideoFrameCallback(next);
    try {
      await this.video.play();
    } catch (e) {
      // Shut before it could begin: that is no failure.
      if (this.video.srcObject === stream) throw e;
    }
  }

  private shut() {
    const stream = this.video.srcObject as MediaStream | null;
    this.video.srcObject = null;
    stream?.getTracks().forEach((t) => t.stop());
    this.rest();
  }

  /** Lets go of all hands, here and in the thread: nobody knows what they do now. */
  private rest() {
    this.worker?.postMessage({ rest: true } satisfies Order);
    this.told([]);
  }
}

function denied(e: unknown): boolean {
  const { name } = e as Error;
  return name === "NotAllowedError" || name === "SecurityError";
}

function trouble(e: unknown): Trouble {
  const { name } = e as Error;
  if (denied(e)) return "refused";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "none";
  if (name === "NotReadableError") return "taken";
  console.error(e);
  return "broken";
}
