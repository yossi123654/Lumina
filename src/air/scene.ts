// Pictures for the tests: a room that stays where it is, and palms in front of it.
import type { Grey } from "./flow.ts";

const noise = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const smooth = (x: number, y: number) => {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [f, g] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
  const top = noise(i, j) * (1 - f) + noise(i + 1, j) * f;
  return top * (1 - g) + (noise(i, j + 1) * (1 - f) + noise(i + 1, j + 1) * f) * g;
};

const rooms = new Map<string, Float32Array>();
function room(w: number, h: number): Float32Array {
  const key = `${w} ${h}`;
  let px = rooms.get(key);
  if (!px) {
    px = new Float32Array(w * h).map((_, i) => {
      const [u, v] = [i % w, Math.floor(i / w)];
      return 60 + 70 * smooth(u / 17, v / 17) + 20 * smooth(u / 4, v / 4);
    });
    rooms.set(key, px);
  }
  return px;
}

export interface Look {
  /** More light than before. */
  light?: number;
  /** How far the hands move while the picture is taken. */
  blur?: number;
}

export interface Palm {
  x: number;
  y: number;
  /** Half its width. */
  r: number;
  /** From 0, with the fingers out, to 1, a fist. Without it there are no fingers. */
  shut?: number;
}

export function scene(palms: readonly Palm[], w: number, h: number, { light = 0, blur = 0 }: Look = {}): Grey {
  const back = room(w, h);
  const at = palms.reduce((s, p) => s + p.x * 7 + p.y * 3, 0);
  const px = new Uint8Array(w * h);
  // The camera's own grain, new in every picture.
  for (let i = 0; i < px.length; i++) px[i] = back[i] + light + 4 * noise((i % w) + at, i / w);
  for (const { x, y, r, shut = 1 } of palms) {
    const long = 2.1 * r * (1 - shut);
    /** How far a place is from the palm, or from the nearest finger. */
    const away = (u: number, v: number) => {
      let least = Math.hypot(u, v) - r;
      if (long)
        for (const f of [-0.75, -0.25, 0.25, 0.75]) {
          const up = Math.min(Math.max(-v - r * 0.6, 0), long);
          least = Math.min(least, Math.hypot(u - f * (r + up * 0.25), v + r * 0.6 + up) - r * 0.2);
        }
      return least;
    };
    for (let v = Math.max(Math.floor(y - r - long - 1), 0); v < Math.min(y + r + 2, h); v++)
      for (let u = Math.max(Math.floor(x - r * 1.6 - blur), 0); u < Math.min(x + r * 1.6 + blur + 1, w); u++) {
        let hand = 0;
        const n = blur ? 9 : 1;
        for (let k = 0; k < n; k++)
          hand += Math.min(Math.max(0.5 - away(u - x - (n > 1 ? (k / (n - 1) - 0.5) * blur : 0), v - y), 0), 1) / n;
        if (!hand) continue;
        const mark = r / 3.2;
        const skin = 165 + 18 * smooth((u - x) / mark + 9, (v - y) / mark + 9) + 4 * noise(u + at, v);
        px[v * w + u] = px[v * w + u] * (1 - hand) + (skin + light) * hand;
      }
  }
  return { w, h, px };
}
