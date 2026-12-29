import type { Drawn, News, Order } from "./lights.ts";
import { type Call, canDraw, carryOut, Stage } from "./stage.ts";

let stage: Stage | undefined;
let calls: Call[] = [];
let news: News | undefined;
let told = 0;
let before = 0;
let going = false;
let count = 0;
const say = (m: Drawn) => self.postMessage(m);
/** In step with the screen, where a thread can be. */
const soon =
  "requestAnimationFrame" in self
    ? (draw: FrameRequestCallback) => requestAnimationFrame(draw)
    : (draw: FrameRequestCallback) => setTimeout(() => draw(performance.now()), 15);

/** Draws by its own clock: a page that is late with its news does not make the light stumble. */
function draw() {
  const now = performance.now();
  // A page that went quiet is hidden, or gone.
  if (!stage || !news || now - told > 400) {
    going = false;
    return;
  }
  soon(draw);
  if (news.ease && ++count % 4) return;
  if (news.spare > 1 && now - before < 28) return;
  const dt = Math.min(Math.max((now - before) / 1000, 0.001), 1);
  before = now;
  try {
    carryOut(stage, calls);
    calls = [];
    stage.frame({ ...news, dt });
    say({ quality: stage.quality });
  } catch (e) {
    // It stays dark: trying again would fail again, at every frame.
    stage = undefined;
    news = undefined;
    calls = [];
    say({ failed: String(e) });
  }
}

self.onmessage = ({ data }: MessageEvent<Order>) => {
  if ("canvas" in data) {
    try {
      stage = new Stage(data.canvas, data.setting);
    } catch (e) {
      say({ failed: String(e) });
    }
    return;
  }
  if (!stage) return;
  calls.push(...data.calls);
  news = data.news;
  told = performance.now();
  if (going) return;
  going = true;
  before = told;
  soon(draw);
};
say({ ready: canDraw(() => new OffscreenCanvas(1, 1)) });
