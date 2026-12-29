import { HandLandmarker } from "@mediapipe/tasks-vision";
import loader from "@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js?url";
import binary from "@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm?url";
import model from "./hand_landmarker.task?url";
import type { Looked } from "./hand.ts";

/** To the thread that asked. */
export type Answer = { ready: true } | { looked: Looked | undefined } | { failed: string };
const say = (m: Answer) => self.postMessage(m);

// Once a minute the tracker would report to Google how it is used. Lumina keeps what
// happens at a camera to itself: the tracker gets its own files, and nothing else.
const ask = self.fetch.bind(self);
self.fetch = (what, how) => {
  const to = new URL(what instanceof Request ? what.url : what, self.location.href);
  return to.origin === self.location.origin ? ask(what, how) : Promise.reject(new TypeError(`Not allowed: ${to.origin}`));
};

const here = (path: string) => new URL(path, self.location.href).href;

/** The model, on its way from now on. The library would ask for it only once its own large file is there. */
const coming = new ReadableStream<Uint8Array>({
  async start(to) {
    const answer = await fetch(here(model));
    if (!answer.ok) throw new Error(`The model did not come: ${answer.status}`);
    to.enqueue(new Uint8Array(await answer.arrayBuffer()));
    to.close();
  },
});

/** Finds one hand and its joints, or follows it: then it is about twice as fast. */
async function begin() {
  const tracker = await HandLandmarker.createFromOptions(
    { wasmLoaderPath: here(loader), wasmBinaryPath: here(binary) },
    {
      // On the graphics chip it would hold up the light, and takes over ten seconds to start.
      baseOptions: { modelAssetBuffer: coming.getReader(), delegate: "CPU" },
      runningMode: "VIDEO",
      numHands: 1,
    },
  );
  self.onmessage = ({ data }: MessageEvent<ImageBitmap>) => {
    try {
      const { landmarks, worldLandmarks, handedness } = tracker.detectForVideo(data, performance.now());
      const side = handedness[0]?.[0];
      say({
        looked: landmarks[0] && {
          at: landmarks[0].flatMap(({ x, y }) => [x, y]),
          real: worldLandmarks[0].flatMap(({ x, y, z }) => [x, y, z]),
          side: side ? (side.categoryName === "Right" ? side.score : -side.score) : 0,
        },
      });
    } catch (e) {
      say({ failed: String(e) });
    }
    data.close();
  };
  // The first look is slow: better now than when a hand comes up.
  const blank = new OffscreenCanvas(320, 320);
  blank.getContext("2d")!.fillRect(0, 0, 320, 320);
  tracker.detectForVideo(blank, performance.now());
  say({ ready: true });
}
begin().catch((e) => say({ failed: String(e) }));
