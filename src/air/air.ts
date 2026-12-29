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
  private video = document.createElement("video");
  private worker?: Worker;
  /** Counts how often it was switched, so that a late answer to an old question is not taken for a new one. */
  private turn = 0;
  /** Ends a start that is still under way. */
  private end?: (why?: unknown) => void;

  static readonly possible =
    isSecureContext && !!navigator.mediaDevices?.getUserMedia && "VideoFrame" in window && "OffscreenCanvas" in window &&
    "requestVideoFrameCallback" in HTMLVideoElement.prototype;

  /** `told` hears where the hands are, `lost` when the camera goes away by itself. */
  constructor(told: (hands: readonly Seen[]) => void, lost: (why: Trouble) => void) {
    this.told = told;
    this.lost = lost;
    this.video.muted = true;
    this.video.playsInline = true;
    // Nobody sees this page: the camera has no business being on.
    document.addEventListener("visibilitychange", () => {
      if (!this.on) return;
      if (document.hidden) this.shut();
      else this.open(this.turn).catch((e) => this.fail(e));
    });
  }

  /** Answers true when hands can be seen, and false if it was switched off before that. */
  async start(): Promise<boolean> {
    if (this.on) return true;
    this.on = true;
    this.needs = 2;
    const turn = ++this.turn;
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
    this.on = false;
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
          // The last of them may come when the camera is off already.
          if (this.video.srcObject) this.told(data.hands);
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
    const stream = await navigator.mediaDevices.getUserMedia(CAMERA);
    // Switched off, or away, while the browser asked.
    if (this.turn !== turn || document.hidden || this.video.srcObject) return stream.getTracks().forEach((t) => t.stop());
    const gone = () => this.video.srcObject === stream && this.fail(new DOMException("", "NotFoundError"));
    stream.getVideoTracks()[0].addEventListener("ended", gone);
    this.video.srcObject = stream;
    const next = () => {
      if (this.video.srcObject !== stream) return;
      this.video.requestVideoFrameCallback(next);
      if (!this.worker) return;
      const frame = new VideoFrame(this.video);
      this.worker.postMessage({ frame } satisfies Order, [frame]);
    };
    this.video.requestVideoFrameCallback(next);
    await this.video.play();
  }

  private shut() {
    const stream = this.video.srcObject as MediaStream | null;
    this.video.srcObject = null;
    stream?.getTracks().forEach((t) => t.stop());
    this.told([]);
  }
}

function trouble(e: unknown): Trouble {
  const { name } = e as Error;
  if (name === "NotAllowedError" || name === "SecurityError") return "refused";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "none";
  if (name === "NotReadableError") return "taken";
  console.error(e);
  return "broken";
}
