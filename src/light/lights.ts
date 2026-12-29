import LightsWorker from "./lights.worker.ts?worker&inline";
import { type Call, carryOut, type Frame, type Setting, Stage } from "./stage.ts";
import { letters } from "./title.ts";

/** What the light should know now. */
export interface News extends Omit<Frame, "dt"> {
  /** Draw less for a moment: the sound is starting, and both want the same computer. */
  ease: boolean;
}
/** To the thread that draws, and back. */
export type Order = { canvas: OffscreenCanvas; setting: Setting } | { calls: Call[]; news: News };
export type Drawn = { ready: boolean } | { quality: string } | { failed: string };

/**
 * The light, as the fingers see it. It is drawn on a thread of its own, because a page
 * that waits for the graphics chip also keeps the next note waiting. Where the browser
 * cannot do that, it is drawn here.
 */
export class Lights {
  /** 1 while the dust spells the title. */
  form = 1;
  /** Shows the columns to play in. */
  guide = 0;
  cols = 12;
  /** Leaves the computer to something else: 1 for simple light, 2 for fewer pictures too. */
  spare = 0;
  quality = "";
  private calls: Call[] = [];
  private waited = 0;
  private count = 0;
  private worker?: Worker;
  private stage?: Stage;
  private failed?: (why: unknown) => void;

  /** Calls `failed` once, if the light goes out for good. */
  static async on(canvas: HTMLCanvasElement, failed: (why: unknown) => void): Promise<Lights> {
    const lights = new Lights();
    lights.failed = failed;
    const less = matchMedia("(prefers-reduced-motion: reduce)");
    const setting: Setting = {
      size: [canvas.clientWidth, canvas.clientHeight, devicePixelRatio],
      calm: less.matches,
      wide: matchMedia("(color-gamut: p3)").matches,
      light: new URLSearchParams(location.search).get("light"),
    };
    const worker = await helper();
    if (worker) {
      lights.worker = worker;
      worker.onerror = (e) => lights.stop(e);
      worker.onmessage = ({ data }: MessageEvent<Drawn>) => {
        if ("failed" in data) lights.stop(data.failed);
        else if ("quality" in data) lights.quality = data.quality;
      };
      const order: Order = { canvas: canvas.transferControlToOffscreen(), setting };
      worker.postMessage(order, [order.canvas]);
    } else lights.stage = new Stage(canvas, setting);

    less.addEventListener("change", () => lights.calls.push(["soften", less.matches]));
    const fit = () => {
      const [w, h] = [canvas.clientWidth, canvas.clientHeight];
      lights.calls.push(["resize", w, h, devicePixelRatio], ["spell", letters(w, h)]);
    };
    addEventListener("resize", fit);
    fit();
    void document.fonts?.load("400 100px 'Jost Variable'", "Lumina").then(fit);
    return lights;
  }

  down = (...a: Parameters<Stage["down"]>) => void this.calls.push(["down", ...a]);
  move = (...a: Parameters<Stage["move"]>) => void this.calls.push(["move", ...a]);
  up = (...a: Parameters<Stage["up"]>) => void this.calls.push(["up", ...a]);
  hand = (...a: Parameters<Stage["hand"]>) => void this.calls.push(["hand", ...a]);
  twinkle = (...a: Parameters<Stage["twinkle"]>) => void this.calls.push(["twinkle", ...a]);
  beat = (...a: Parameters<Stage["beat"]>) => void this.calls.push(["beat", ...a]);
  setWorld = (...a: Parameters<Stage["setWorld"]>) => void this.calls.push(["setWorld", ...a]);
  excuse = () => void this.calls.push(["excuse"]);

  private stop(why: unknown) {
    const { failed } = this;
    this.failed = this.worker = this.stage = undefined;
    failed?.(why);
  }

  /** Tells what happened since the last time. */
  frame(dt: number, level: number, bands: Float32Array, ease: boolean) {
    const { form, guide, cols, spare, calls } = this;
    const news: News = { level, bands, form, guide, cols, spare, ease };
    this.waited += dt;
    if (this.worker) this.worker.postMessage({ calls, news } satisfies Order);
    else if (this.stage) {
      if ((ease && ++this.count % 4) || (spare > 1 && this.waited < 0.028)) return;
      try {
        carryOut(this.stage, calls);
        this.stage.frame({ ...news, dt: this.waited });
        this.quality = this.stage.quality;
      } catch (e) {
        this.stop(e);
      }
    }
    this.calls = [];
    this.waited = 0;
  }
}

/** The thread that draws, if this browser has one that can. */
async function helper(): Promise<Worker | undefined> {
  if (!("transferControlToOffscreen" in HTMLCanvasElement.prototype)) return;
  try {
    const worker = new LightsWorker();
    // Asked before the canvas is handed over: it cannot be taken back.
    const ready = await new Promise<boolean>((tell) => {
      worker.onmessage = ({ data }: MessageEvent<Drawn>) => tell("ready" in data && data.ready);
      worker.onerror = () => tell(false);
      setTimeout(() => tell(false), 2500);
    });
    if (ready) return worker;
    worker.terminate();
  } catch {
    // Not allowed here.
  }
}
