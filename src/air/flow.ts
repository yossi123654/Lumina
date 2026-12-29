// Follows a patch of the camera's picture from one frame to the next. The hand tracker takes
// longer than a frame, so in between, this tells how far each hand has moved.

/** A grey picture, one byte a pixel. */
export interface Grey {
  w: number;
  h: number;
  px: Uint8Array;
}

/** A picture at half the size. Rows of the one it is made from may be longer than its width. */
export function half(px: Uint8Array, w: number, h: number, row = w): Grey {
  const [nw, nh] = [w >> 1, h >> 1];
  const out = new Uint8Array(nw * nh);
  for (let y = 0, o = 0; y < nh; y++)
    for (let i = 2 * y * row, end = i + 2 * nw; i < end; i += 2)
      out[o++] = (px[i] + px[i + 1] + px[i + row] + px[i + row + 1] + 2) >> 2;
  return { w: nw, h: nh, px: out };
}

/** The picture itself, then ever smaller ones. */
export function smaller(first: Grey, levels: number): Grey[] {
  const all = [first];
  while (all.length < levels) {
    const { px, w, h } = all[all.length - 1];
    all.push(half(px, w, h));
  }
  return all;
}

/** Whole pixels around a middle. */
export interface Patch {
  x: Int16Array;
  y: Int16Array;
}

/** The pixels within reach of some lines, each `[x1, y1, x2, y2, reach]`. At most about `most` of them, evenly spread. */
export function covered(lines: readonly (readonly number[])[], most = 420): Patch {
  const side = (i: number, sign: number) =>
    Math.max(...lines.map((l) => Math.max(sign * l[i], sign * l[i + 2]) + l[4]));
  const [right, left, low, high] = [side(0, 1), -side(0, -1), side(1, 1), -side(1, -1)];
  const x: number[] = [];
  const y: number[] = [];
  for (let v = Math.floor(high); v <= low; v++)
    for (let u = Math.floor(left); u <= right; u++)
      if (
        lines.some(([ax, ay, bx, by, reach]) => {
          const [dx, dy] = [bx - ax, by - ay];
          const t = Math.min(Math.max(((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy || 1), 0), 1);
          return (u - ax - t * dx) ** 2 + (v - ay - t * dy) ** 2 <= reach * reach;
        })
      ) {
        x.push(u);
        y.push(v);
      }
  const every = Math.max(1, x.length / most);
  const n = Math.floor(x.length / every);
  const pick = (from: number[]) => Int16Array.from({ length: n }, (_, i) => from[Math.floor(i * every)]);
  return { x: pick(x), y: pick(y) };
}

export interface Moved {
  dx: number;
  dy: number;
  /** 0 when the patch looks just as before, about 1 when it is something else. */
  doubt: number;
}

/** Tries every whole step around a guess. */
export function search(a: Grey, b: Grey, patch: Patch, x: number, y: number, guess: readonly [number, number], far: number): Moved {
  const [cx, cy, gx, gy] = [Math.round(x), Math.round(y), Math.round(guess[0]), Math.round(guess[1])];
  // Only what stays inside the picture, wherever it goes.
  const from: number[] = [];
  const to: number[] = [];
  for (let i = 0; i < patch.x.length; i++) {
    const [u, v] = [cx + patch.x[i], cy + patch.y[i]];
    const [p, q] = [u + gx, v + gy];
    if (u < 0 || v < 0 || u >= a.w || v >= a.h || p < far || q < far || p >= b.w - far || q >= b.h - far) continue;
    from.push(a.px[v * a.w + u]);
    to.push(q * b.w + p);
  }
  const n = from.length;
  if (n < 24) return { dx: guess[0], dy: guess[1], doubt: 1 };
  let best = Infinity;
  let [dx, dy] = [0, 0];
  for (let v = -far; v <= far; v++)
    for (let u = -far; u <= far; u++) {
      const at = v * b.w + u;
      let [sum, squares] = [0, 0];
      for (let i = 0; i < n; i++) {
        const d = b.px[to[i] + at] - from[i];
        sum += d;
        squares += d * d;
      }
      // Without the mean, a cloud or the camera's own correction changes nothing.
      const off = (squares - (sum * sum) / n) * (1 + 0.004 * (u * u + v * v));
      if (off < best) [best, dx, dy] = [off, u, v];
    }
  const mean = from.reduce((s, v) => s + v, 0) / n;
  const range = from.reduce((s, v) => s + (v - mean) ** 2, 0);
  return { dx: gx + dx, dy: gy + dy, doubt: best / (range + n * 4) };
}

function sample({ w, h, px }: Grey, x: number, y: number): number {
  x = Math.min(Math.max(x, 0), w - 1.001);
  y = Math.min(Math.max(y, 0), h - 1.001);
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [f, g] = [x - i, y - j];
  const o = j * w + i;
  return (px[o] * (1 - f) + px[o + 1] * f) * (1 - g) + (px[o + w] * (1 - f) + px[o + w + 1] * f) * g;
}

/** Slides a patch down to where it fits best, to a fraction of a pixel (Lucas and Kanade's way). */
export function settle(a: Grey, b: Grey, patch: Patch, x: number, y: number, start: readonly [number, number]): Moved {
  const n = patch.x.length;
  const was = new Float32Array(n);
  const gx = new Float32Array(n);
  const gy = new Float32Array(n);
  let [mean, mx, my] = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const [u, v] = [x + patch.x[i], y + patch.y[i]];
    was[i] = sample(a, u, v);
    gx[i] = (sample(a, u + 1, v) - sample(a, u - 1, v)) / 2;
    gy[i] = (sample(a, u, v + 1) - sample(a, u, v - 1)) / 2;
    mean += was[i] / n;
    mx += gx[i] / n;
    my += gy[i] / n;
  }
  let [xx, xy, yy, range] = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    xx += (gx[i] - mx) ** 2;
    xy += (gx[i] - mx) * (gy[i] - my);
    yy += (gy[i] - my) ** 2;
    range += (was[i] - mean) ** 2;
  }
  const det = xx * yy - xy * xy;
  let [dx, dy] = start;
  let doubt = 1;
  // Too plain to tell how it moved.
  if (det < 1e-3 * (xx + yy) ** 2 || range < n * 2) return { dx, dy, doubt };
  for (let step = 0; step < 6; step++) {
    let [sum, sx, sy, squares] = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const d = sample(b, x + patch.x[i] + dx, y + patch.y[i] + dy) - was[i];
      sum += d;
      squares += d * d;
      sx += d * (gx[i] - mx);
      sy += d * (gy[i] - my);
    }
    doubt = (squares - (sum * sum) / n) / (range + n * 4);
    const [u, v] = [(yy * sx - xy * sy) / det, (xx * sy - xy * sx) / det];
    // Never far: the search was already within a pixel or two.
    dx -= Math.min(Math.max(u, -1.5), 1.5);
    dy -= Math.min(Math.max(v, -1.5), 1.5);
    if (Math.abs(u) + Math.abs(v) < 0.02) break;
  }
  if (Math.hypot(dx - start[0], dy - start[1]) > 3) return { dx: start[0], dy: start[1], doubt: 1 };
  return { dx, dy, doubt };
}
