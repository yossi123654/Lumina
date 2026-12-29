import { type Inst, instrument } from "../instruments.ts";
import { colourAt, type RGB, type World, WORLDS } from "../worlds.ts";
import { free, type GL, type Program, program, type Swap, swap, type Target, target } from "./gl.ts";
import { Pace } from "./pace.ts";
import * as glsl from "./shaders.ts";
import { BEND, CALM, DRIFT } from "./strengths.ts";
import type { Letters } from "./title.ts";

interface Tier {
  /** Short side, in pixels, of the fluid's movement, of its colour, and of the picture. */
  flow: number;
  dye: number;
  picture: number;
  dust: number;
  steps: number;
}
const TIERS: readonly Tier[] = [
  { flow: 96, dye: 320, picture: 640, dust: 14000, steps: 10 },
  { flow: 128, dye: 480, picture: 860, dust: 32000, steps: 12 },
  { flow: 160, dye: 640, picture: 1200, dust: 60000, steps: 14 },
];

interface Touch {
  x: number;
  y: number;
  /** Where its light was last laid. */
  px: number;
  py: number;
  vx: number;
  vy: number;
  inst: Inst;
  cols: number;
  col: number;
  strength: number;
  turn: number;
  age: number;
}
/** A hand in front of the camera. */
interface Palm {
  x: number;
  y: number;
  /** Its joints, in metres around the palm. */
  shape: Float32Array;
  /** The same as last heard, for the shown ones to follow. */
  to: { x: number; y: number; shape: Float32Array };
  closed: boolean;
  /** The same from 0 to 1, for the light to follow. */
  shut: number;
  /** How much of it is to be seen, from 0 to 1, and seconds since it was last heard of. */
  light: number;
  age: number;
}
interface Wave {
  x: number;
  y: number;
  age: number;
  life: number;
  size: number;
  strength: number;
  colour: RGB;
}
/** A string that swings after it was plucked at a height. */
interface Swing {
  x: number;
  y: number;
  far: number;
  age: number;
  strength: number;
  colour: RGB;
}
interface Beam {
  x: number;
  y: number;
  wide: number;
  age: number;
  strength: number;
  colour: RGB;
}

/** Seconds a beam lasts. */
const BEAM_LIFE = 0.7;
/** What is left of a beam's strength after its age. */
const waning = (b: Beam) => b.strength * (1 - b.age / BEAM_LIFE) ** 2;

/** Of the extension that times the graphics chip, where the browser has it. */
const TIME_ELAPSED = 0x88bf;
const GPU_DISJOINT = 0x8fbb;
/** A frame this quick leaves room for the next better light, which costs about twice. */
const ROOMY_MS = 4;

/** Short sides that a metre of a hand in the air takes: large enough to be seen from the sofa. */
const HAND_SIZE = 1.15;
/** Metres around its joints where there is still light. */
const HAND_EDGE = 0.045;

const BANDS = 16;
const DUST_FLOATS = 5;

/** Width and height on the page, and how fine its pixels are. */
export type Size = [w: number, h: number, dpr: number];
export interface Setting {
  size: Size;
  /** Asked for less movement. */
  calm: boolean;
  /** The screen shows deeper colours than most. */
  wide: boolean;
  /** "low", "mid" or "high" to stay at one quality. */
  light: string | null;
}
export interface Frame {
  dt: number;
  level: number;
  bands: Float32Array;
  form: number;
  guide: number;
  cols: number;
  /** Leaves the computer to something else: 1 for simple light, 2 for fewer pictures too. */
  spare: number;
}

type Canvas = HTMLCanvasElement | OffscreenCanvas;
const open = (canvas: Canvas) =>
  (canvas as HTMLCanvasElement).getContext("webgl2", {
    alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance",
  });
const hasLight = (gl: GL) =>
  !!(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"));
export function canDraw(canvas: () => Canvas): boolean {
  try {
    const gl = open(canvas());
    const can = !!gl && hasLight(gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return can;
  } catch {
    return false;
  }
}

type Verb = "down" | "move" | "up" | "hand" | "twinkle" | "beat" | "setWorld" | "soften" | "excuse" | "resize" | "spell";
/** Something to do before the next frame. */
export type Call = { [V in Verb]: [V, ...Parameters<Stage[V]>] }[Verb];
export function carryOut(stage: Stage, calls: readonly Call[]) {
  for (const [verb, ...rest] of calls) Reflect.apply(stage[verb], stage, rest);
}

export class Stage {
  private form = 1;
  private guide = 0;
  private cols = 12;
  private size: Size;
  private title?: Letters;

  private canvas: Canvas;
  private gl!: GL;
  /** The graphics chip forgot everything: to be built again before the next frame. */
  private gone = false;
  private calm: boolean;
  private wide: boolean;
  private tier: number;
  /** Stays at one quality, as the address asked. */
  private pinned: boolean;
  private p!: Record<
    | "splat" | "advect" | "curl" | "force" | "divergence" | "pressure" | "gradient" | "copy"
    | "dustMove" | "dust" | "backdrop" | "scene" | "sprite" | "hand" | "bright" | "down" | "up" | "develop",
    Program
  >;
  private velocity!: Swap;
  private dye!: Swap;
  private press!: Swap;
  private curl!: Target;
  private div!: Target;
  private back!: Target;
  private scene!: Target;
  private glow: Target[] = [];
  private empty!: WebGLVertexArrayObject;
  private splatVao!: WebGLVertexArrayObject;
  private splatBuffer!: WebGLBuffer;
  private spriteVao!: WebGLVertexArrayObject;
  private spriteBuffer!: WebGLBuffer;
  private dustVaos: WebGLVertexArrayObject[] = [];
  private dustBuffers: WebGLBuffer[] = [];
  private feedback!: WebGLTransformFeedback;
  private seedBuffer!: WebGLBuffer;
  private letterBuffer!: WebGLBuffer;
  private dustNow = 0;
  /** How many grains the buffers hold. */
  private grains = 0;

  private timer = false;
  private query: WebGLQuery | null = null;
  private times: number[] = [];
  private drawn = 0;
  /** How often better light was tried. */
  private rises = 0;

  private touches = new Map<string, Touch>();
  private palms = new Map<string, Palm>();
  private waves: Wave[] = [];
  private beams: Beam[] = [];
  private swings: Swing[] = [];
  private colour: number[] = [];
  private motion: number[] = [];
  private scale: [number, number] = [1, 1];
  private time = Math.random() * 100;
  private pulse = 0;
  private formed = 1;
  private from = 0;
  private to = 0;
  private turn = 1;
  private palette: RGB[] = [...WORLDS[0].palette];
  private light = { ...WORLDS[0].light };
  private pace = new Pace();
  /** The quality to go back to once nothing has to be spared. */
  private usual = -1;

  constructor(canvas: Canvas, { size, calm, wide, light }: Setting) {
    this.canvas = canvas;
    this.size = size;
    this.calm = calm;
    this.wide = wide;
    const named = light ? ["low", "mid", "high"].indexOf(light) : -1;
    this.pinned = named >= 0;
    this.tier = named >= 0 ? named : 1;
    this.build();
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => void (this.gone = true));
  }

  // ---- What the music and the fingers do to the light

  private tint(x: number, inst: Inst): RGB {
    const c = colourAt(this.palette, x);
    const { role } = instrument(inst);
    if (role === "drums") return [c[0] * 0.9 + 0.1, c[1] * 0.9 + 0.1, c[2] * 0.9 + 0.1];
    if (role === "bass") return colourAt(this.palette, x * 0.45);
    return c;
  }

  down(key: string, x: number, y: number, inst: Inst, cols: number, strength = 1) {
    const col = Math.floor(x * cols);
    this.touches.set(key, {
      x, y, px: x, py: y, vx: 0, vy: 0, inst, cols, col, strength, turn: Math.random() * 7, age: 0,
    });
    this.burst(x, y, inst, strength * 0.7, instrument(inst).look.rings);
    this.beam(x, y, cols, inst, strength);
  }

  move(key: string, x: number, y: number) {
    const t = this.touches.get(key);
    if (!t) return;
    t.x = x;
    t.y = y;
    const col = Math.floor(x * t.cols);
    if (col === t.col) return;
    t.col = col;
    this.beam(x, y, t.cols, t.inst, t.strength * 0.8);
    const { role, sound } = instrument(t.inst);
    if (role === "drums") this.burst(x, y, t.inst, t.strength * 0.6);
    else if (sound?.strike) this.burst(x, y, t.inst, t.strength * 0.4);
    else this.wave(x, y, 0.1, t.strength * 0.35, this.tint(x, t.inst));
  }

  up(key: string) {
    const t = this.touches.get(key);
    if (!t) return;
    this.touches.delete(key);
    // A long hold lets go of more.
    this.burst(t.x, t.y, t.inst, t.strength * Math.min(0.6 + t.age * 0.35, 1.3) * instrument(t.inst).look.lift);
  }

  /** Where a hand in the air is. It fades when nothing more is heard of it. */
  hand(key: string, x: number, y: number, shape: Float32Array, closed: boolean) {
    const to = { x, y, shape };
    const h = this.palms.get(key);
    if (h) Object.assign(h, { to, closed, age: 0 });
    else this.palms.set(key, { x, y, shape, to, closed, shut: +closed, light: 0, age: 0 });
  }

  twinkle(x: number, y: number) {
    const c = colourAt(this.palette, x);
    this.drop(x, y, 0.014, c, 0.7);
    this.wave(x, y, 0.09, 0.22, c);
    for (let i = 0; i < 3; i++) this.jet(x, y, 0.012, Math.random() * 6.3, 0.35);
  }

  beat(strength: number) {
    this.pulse = Math.max(this.pulse, strength);
  }

  setWorld(id: string) {
    const i = WORLDS.findIndex((w) => w.id === id);
    if (i < 0 || i === this.to) return;
    this.from = this.to;
    this.to = i;
    this.turn = 0;
  }

  /** Less movement, or all of it again. */
  soften(calm: boolean) {
    this.calm = calm;
  }

  private drop(x: number, y: number, wide: number, c: RGB, k: number) {
    this.colour.push(x, y, wide, c[0] * k, c[1] * k, c[2] * k);
  }
  private jet(x: number, y: number, off: number, angle: number, speed: number, wide = 0.014) {
    const [cx, cy] = [Math.cos(angle), Math.sin(angle)];
    this.motion.push(x + (cx * off) / this.scale[0], y + (cy * off) / this.scale[1], wide, cx * speed, cy * speed, 0);
  }
  private wave(x: number, y: number, size: number, strength: number, colour: RGB, wait = 0) {
    if (this.waves.length >= 40) this.waves.shift();
    this.waves.push({ x, y, age: -wait, life: 0.45 + size * 1.1, size, strength, colour });
  }
  private beam(x: number, y: number, cols: number, inst: Inst, strength: number) {
    const col = Math.min(Math.max(Math.floor(x * cols), 0), cols - 1);
    const at = (col + 0.5) / cols;
    const b: Beam = { x: at, y, wide: 0.5 / cols, age: 0, strength: strength * (this.calm ? CALM : 1), colour: this.tint(at, inst) };
    // A roll keeps its column lit. Added up, its beams would flash.
    const old = this.beams.find((o) => o.x === b.x && o.wide === b.wide);
    if (old) Object.assign(old, b, { strength: Math.max(b.strength, waning(old)) });
    else this.beams.push(b);
    if (this.beams.length > 24) this.beams.shift();
    const { string } = instrument(inst).look;
    if (!string) return;
    this.swings.push({ x: at, y, far: string, age: 0, strength, colour: this.tint(at, inst) });
    if (this.swings.length > 30) this.swings.shift();
  }
  private burst(x: number, y: number, inst: Inst, strength: number, rings = 1) {
    const { look } = instrument(inst);
    if (this.calm) [strength, rings] = [strength * CALM, Math.min(rings, 1)];
    const c = this.tint(x, inst);
    this.drop(x, y, look.wide * 1.5, c, 0.6 * strength);
    for (let i = 0; i < rings; i++)
      this.wave(x, y, look.wave * (0.6 + 0.4 * strength) * (1 - i * 0.16), strength * 0.72 ** i, c, i * 0.13);
    const n = this.calm ? Math.ceil(look.jets / 2) : look.jets;
    const start = Math.random() * 6.3;
    for (let i = 0; i < n; i++) {
      const a = start + (i / n) * 6.283 + (Math.random() - 0.5) * 0.4;
      const speed = (0.9 + Math.random() * 0.9) * strength;
      this.jet(x, y, look.wide * 1.2, a, speed, look.wide * 0.55);
      // Each spark takes a neighbour's colour, so that a burst is never flat.
      const near = colourAt(this.palette, x + (Math.random() - 0.5) * 0.5);
      const d = look.wide * 1.3;
      this.drop(x + (Math.cos(a) * d) / this.scale[0], y + (Math.sin(a) * d) / this.scale[1], look.wide * 0.5, near, 0.6 * strength);
    }
  }

  /** The light a finger lays as it goes, or stirs while it rests. */
  private lay(t: Touch, dt: number) {
    const { look } = instrument(t.inst);
    const [sx, sy] = this.scale;
    const dx = (t.x - t.px) * sx;
    const dy = (t.y - t.py) * sy;
    const far = Math.hypot(dx, dy);
    t.age += dt;
    t.vx += (dx / dt - t.vx) * Math.min(1, dt * 30);
    t.vy += (dy / dt - t.vy) * Math.min(1, dt * 30);
    const fast = Math.hypot(t.vx, t.vy);
    const cap = Math.min(1, 3.2 / (fast + 1e-3));
    const c = this.tint(t.x, t.inst);
    const n = Math.min(Math.max(Math.ceil(far / (look.wide * 0.7)), 1), 14);
    if (far > 0.0008)
      for (let i = 1; i <= n; i++) {
        const f = i / n;
        const x = t.px + (t.x - t.px) * f;
        const y = t.py + (t.y - t.py) * f;
        this.drop(x, y, look.wide, c, look.dye * t.strength * Math.min(0.1 + far * 6, 0.42));
        const push = (Math.min(1, dt * 26) / Math.sqrt(n)) * cap;
        this.motion.push(x, y, look.wide * 1.25, t.vx * push, t.vy * push, 0);
      }
    // At rest it glows, and turns the light around itself.
    t.turn += dt * 2.4;
    const breathe = 0.8 + 0.2 * Math.sin(t.age * 5);
    this.drop(t.x, t.y, look.wide * 0.9, c, dt * 2.6 * t.strength * breathe);
    for (const side of [0, Math.PI]) {
      const a = t.turn + side;
      const r = look.wide * 1.5;
      const spin = dt * 9 * t.strength;
      this.motion.push(
        t.x + (Math.cos(a) * r) / sx, t.y + (Math.sin(a) * r) / sy, look.wide * 0.8,
        -Math.sin(a) * spin, Math.cos(a) * spin, 0,
      );
    }
    t.px = t.x;
    t.py = t.y;
  }

  /** An open hand stirs what it passes through. */
  private hover(dt: number) {
    const near = 1 - Math.exp(-dt * 32);
    const form = 1 - Math.exp(-dt * 15);
    for (const [key, h] of this.palms) {
      h.age += dt;
      h.light += ((h.age < 0.3 ? 1 : 0) - h.light) * (1 - Math.exp(-dt * 9));
      if (h.age > 0.3 && h.light < 0.02) {
        this.palms.delete(key);
        continue;
      }
      const [dx, dy] = [(h.to.x - h.x) * near, (h.to.y - h.y) * near];
      h.x += dx;
      h.y += dy;
      h.shape = h.shape.map((v, i) => v + (h.to.shape[i] - v) * form);
      h.shut += (+h.closed - h.shut) * form;
      if (h.closed) continue;
      const [vx, vy] = [(dx * this.scale[0]) / dt, (dy * this.scale[1]) / dt];
      const fast = Math.min(Math.hypot(vx, vy), 2);
      const push = Math.min(1, dt * 7) * h.light;
      this.motion.push(h.x, h.y, 0.05, vx * push, vy * push, 0);
      this.drop(h.x, h.y, 0.032, colourAt(this.palette, h.x), dt * h.light * (0.22 + fast * 0.9));
    }
  }

  /** While nobody plays, two slow lights wander so that the screen is never dead. They push nothing: a front would show. */
  private wander(dt: number, level: number) {
    for (const i of [0, 1]) {
      const t = this.time * 0.11 + i * 9.4;
      const x = 0.5 + 0.4 * Math.sin(t * 1.3 + i) * Math.cos(t * 0.37);
      const y = 0.5 + 0.36 * Math.sin(t * 1.7 + 1 + i * 2);
      this.drop(x, y, 0.11, colourAt(this.palette, x), dt * (0.085 + level * 0.3));
    }
  }

  // ---- Drawing

  frame({ dt, level, bands, form, guide, cols, spare }: Frame) {
    [this.form, this.guide, this.cols] = [form, guide, cols];
    const gl = this.gl;
    if (gl.isContextLost()) return;
    if (this.gone) {
      this.build();
      this.excuse();
    }
    if (spare ? this.usual < 0 : this.usual >= 0) this.save(!!spare);
    this.watch(dt);
    // Slow pictures must not mean slow light. Only the fluid cannot take long steps.
    const step = Math.min(dt, 1 / 30);
    dt = Math.min(dt, 0.12);
    this.time += dt;
    this.pulse *= Math.exp(-dt * 5);
    this.formed += (this.form - this.formed) * (1 - Math.exp(-dt * (this.form ? 1.5 : 12)));
    if (this.turn < 1) {
      this.turn = Math.min(1, this.turn + dt / 1.6);
      const k = 1 - Math.exp(-dt * 4);
      const world = WORLDS[this.to];
      const last = this.turn === 1;
      this.palette = this.palette.map((c, i) => {
        const w = world.palette[i];
        return last ? w : [c[0] + (w[0] - c[0]) * k, c[1] + (w[1] - c[1]) * k, c[2] + (w[2] - c[2]) * k];
      });
      for (const key of Object.keys(this.light) as (keyof World["light"])[])
        this.light[key] = last ? world.light[key] : this.light[key] + (world.light[key] - this.light[key]) * k;
    }
    for (const t of this.touches.values()) this.lay(t, dt);
    this.hover(dt);
    if (!this.touches.size) this.wander(dt, level);
    const timed = this.clock();
    for (const w of this.waves) w.age += dt;
    this.waves = this.waves.filter((w) => w.age < w.life);
    for (const b of this.beams) b.age += dt;
    this.beams = this.beams.filter((b) => b.age < BEAM_LIFE);
    for (const s of this.swings) s.age += dt;
    this.swings = this.swings.filter((s) => s.age < 1.8);

    gl.disable(gl.BLEND);
    this.flow(step, dt);
    this.moveDust(Math.min(dt, 1 / 15));
    this.paint(level, bands);
    if (timed) gl.endQuery(TIME_ELAPSED);
  }

  private aim(t: Target | null) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t?.fbo ?? null);
    gl.viewport(0, 0, t?.w ?? this.canvas.width, t?.h ?? this.canvas.height);
  }
  private tex(p: Program, name: string, t: Target, unit: number) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.uniform1i(p.u(name), unit);
  }
  private fill(t: Target | null) {
    this.aim(t);
    this.gl.bindVertexArray(this.empty);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  private splat(into: Target, drops: number[]) {
    if (!drops.length) return;
    const { gl, p } = this;
    p.splat.use();
    gl.uniform2fv(p.splat.u("u_scale"), this.scale);
    gl.bindVertexArray(this.splatVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.splatBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(drops), gl.STREAM_DRAW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.aim(into);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drops.length / 6);
    gl.disable(gl.BLEND);
    drops.length = 0;
  }

  /** Moves the fluid by a step it can take, and fades it by the time that really went by. */
  private flow(dt: number, real: number) {
    const { gl, p, velocity: v, dye, press } = this;
    const texel: [number, number] = [1 / v.read.w, 1 / v.read.h];
    this.splat(v.read, this.motion);
    this.splat(dye.read, this.colour);

    p.curl.use();
    this.tex(p.curl, "u_velocity", v.read, 0);
    gl.uniform2fv(p.curl.u("u_texel"), texel);
    this.fill(this.curl);

    p.force.use();
    this.tex(p.force, "u_velocity", v.read, 0);
    this.tex(p.force, "u_curl", this.curl, 1);
    this.tex(p.force, "u_dye", dye.read, 2);
    gl.uniform2fv(p.force.u("u_texel"), texel);
    gl.uniform2fv(p.force.u("u_scale"), this.scale);
    gl.uniform1f(p.force.u("u_dt"), dt);
    gl.uniform1f(p.force.u("u_curling"), this.light.curl);
    gl.uniform1f(p.force.u("u_rise"), this.light.rise);
    gl.uniform1f(p.force.u("u_swirl"), this.light.swirl);
    gl.uniform1f(p.force.u("u_time"), this.time);
    this.fill(v.write);
    v.swap();

    p.divergence.use();
    this.tex(p.divergence, "u_velocity", v.read, 0);
    gl.uniform2fv(p.divergence.u("u_texel"), texel);
    this.fill(this.div);

    p.copy.use();
    this.tex(p.copy, "u_source", press.read, 0);
    gl.uniform1f(p.copy.u("u_keep"), 0.8);
    this.fill(press.write);
    press.swap();

    p.pressure.use();
    this.tex(p.pressure, "u_divergence", this.div, 1);
    gl.uniform2fv(p.pressure.u("u_texel"), texel);
    for (let i = 0; i < TIERS[this.tier].steps; i++) {
      this.tex(p.pressure, "u_pressure", press.read, 0);
      this.fill(press.write);
      press.swap();
    }

    p.gradient.use();
    this.tex(p.gradient, "u_pressure", press.read, 0);
    this.tex(p.gradient, "u_velocity", v.read, 1);
    gl.uniform2fv(p.gradient.u("u_texel"), texel);
    this.fill(v.write);
    v.swap();

    p.advect.use();
    gl.uniform2fv(p.advect.u("u_scale"), this.scale);
    gl.uniform1f(p.advect.u("u_dt"), dt);
    gl.uniform1f(p.advect.u("u_keep"), Math.exp(-real * 0.55));
    gl.uniform1f(p.advect.u("u_most"), 4);
    this.tex(p.advect, "u_velocity", v.read, 0);
    this.tex(p.advect, "u_source", v.read, 1);
    this.fill(v.write);
    v.swap();
    gl.uniform1f(p.advect.u("u_keep"), Math.exp(-real * this.light.fade));
    gl.uniform1f(p.advect.u("u_most"), 1.35);
    this.tex(p.advect, "u_velocity", v.read, 0);
    this.tex(p.advect, "u_source", dye.read, 1);
    this.fill(dye.write);
    dye.swap();
  }

  /** How far a wave has run: fast at first, then easing out. */
  private reach(w: Wave) {
    const f = w.age / w.life;
    return w.size * (1 - (1 - f) ** 2.6);
  }

  /** The strongest waves, for the picture to bend at. None under the title, which is to be read. */
  private bends(): number[] {
    if (this.calm || this.form) return [];
    return this.waves
      .filter((w) => w.age >= 0)
      .map((w) => [w.x, w.y, this.reach(w), BEND * w.strength * (1 - w.age / w.life) * (1 - this.formed)])
      .sort((a, b) => b[3] - a[3])
      .slice(0, 8)
      .flat();
  }

  private moveDust(dt: number) {
    const { gl, p } = this;
    const m = p.dustMove;
    m.use();
    this.tex(m, "u_velocity", this.velocity.read, 0);
    gl.uniform2fv(m.u("u_scale"), this.scale);
    gl.uniform1f(m.u("u_dt"), dt);
    gl.uniform1f(m.u("u_time"), this.time);
    gl.uniform1f(m.u("u_form"), this.formed);
    gl.uniform1f(m.u("u_swirl"), this.light.swirl);
    gl.uniform1f(m.u("u_drift"), this.light.drift);
    gl.uniform1f(m.u("u_low"), this.light.low);
    // Too slow to be noticed.
    gl.uniform2f(m.u("u_shift"), DRIFT * Math.sin(this.time * 0.021), DRIFT * Math.cos(this.time * 0.017));
    const near = [
      ...[...this.palms.values()].filter((h) => !h.closed).map((h) => [h.x, h.y, 1.1 * h.light]),
      ...[...this.touches.values()].map((t) => [t.x, t.y, 2.6 * t.strength * instrument(t.inst).look.pull]),
    ].slice(-12);
    gl.uniform1i(m.u("u_touches"), near.length);
    if (near.length) gl.uniform3fv(m.u("u_touch[0]"), near.flat());
    const waves = this.waves.filter((w) => w.age >= 0 && w.strength > 0.3).slice(-10);
    gl.uniform1i(m.u("u_waves"), waves.length);
    if (waves.length)
      gl.uniform4fv(
        m.u("u_wave[0]"),
        waves.flatMap((w) => [w.x, w.y, this.reach(w), 15 * w.strength * (1 - w.age / w.life)]),
      );
    const next = 1 - this.dustNow;
    gl.bindVertexArray(this.dustVaos[this.dustNow]);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.feedback);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, this.dustBuffers[next]);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, TIERS[this.tier].dust);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    this.dustNow = next;
  }

  private paint(level: number, bands: Float32Array) {
    const { gl, p } = this;
    const palette = this.palette.flat();
    const pulse = this.calm ? 0 : this.pulse;

    p.backdrop.use();
    gl.uniform2fv(p.backdrop.u("u_scale"), this.scale);
    gl.uniform1f(p.backdrop.u("u_time"), this.time);
    gl.uniform1f(p.backdrop.u("u_level"), level + pulse * 0.12);
    gl.uniform1f(p.backdrop.u("u_pulse"), pulse);
    gl.uniform1fv(p.backdrop.u("u_band[0]"), bands.subarray(0, BANDS));
    gl.uniform3fv(p.backdrop.u("u_palette[0]"), palette);
    gl.uniform1i(p.backdrop.u("u_from"), this.from);
    gl.uniform1i(p.backdrop.u("u_to"), this.to);
    gl.uniform1f(p.backdrop.u("u_turn"), this.turn);
    this.fill(this.back);

    p.scene.use();
    this.tex(p.scene, "u_backdrop", this.back, 0);
    this.tex(p.scene, "u_dye", this.dye.read, 1);
    gl.uniform2f(p.scene.u("u_dyeTexel"), 1 / this.dye.read.w, 1 / this.dye.read.h);
    gl.uniform2fv(p.scene.u("u_scale"), this.scale);
    gl.uniform1f(p.scene.u("u_cols"), this.cols);
    gl.uniform1f(p.scene.u("u_guide"), this.guide);
    this.fill(this.scene);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.sprites();
    this.hands();
    p.dust.use();
    this.tex(p.dust, "u_dye", this.dye.read, 0);
    gl.uniform3fv(p.dust.u("u_palette[0]"), palette);
    gl.uniform1f(p.dust.u("u_size"), Math.max(Math.min(this.scene.w, this.scene.h) / 330, 1.7));
    gl.uniform1f(p.dust.u("u_time"), this.time);
    gl.uniform1f(p.dust.u("u_form"), this.formed);
    gl.uniform1f(p.dust.u("u_level"), level + pulse * 0.25);
    gl.uniform1f(p.dust.u("u_bright"), this.light.dust);
    gl.bindVertexArray(this.dustVaos[this.dustNow]);
    gl.drawArrays(gl.POINTS, 0, TIERS[this.tier].dust);
    gl.disable(gl.BLEND);

    p.bright.use();
    this.tex(p.bright, "u_source", this.scene, 0);
    this.fill(this.glow[0]);
    p.down.use();
    for (let i = 1; i < this.glow.length; i++) {
      const s = this.glow[i - 1];
      this.tex(p.down, "u_source", s, 0);
      gl.uniform2f(p.down.u("u_texel"), 1 / s.w, 1 / s.h);
      this.fill(this.glow[i]);
    }
    p.up.use();
    gl.uniform1f(p.up.u("u_keep"), 0.85);
    gl.enable(gl.BLEND);
    for (let i = this.glow.length - 1; i > 0; i--) {
      const s = this.glow[i];
      this.tex(p.up, "u_source", s, 0);
      gl.uniform2f(p.up.u("u_texel"), 0.5 / s.w, 0.5 / s.h);
      this.fill(this.glow[i - 1]);
    }
    gl.disable(gl.BLEND);

    p.develop.use();
    this.tex(p.develop, "u_scene", this.scene, 0);
    this.tex(p.develop, "u_glow", this.glow[0], 1);
    gl.uniform1f(p.develop.u("u_bloom"), 0.3 + pulse * 0.05);
    gl.uniform1f(p.develop.u("u_time"), this.time % 10);
    gl.uniform2fv(p.develop.u("u_scale"), this.scale);
    const bends = this.bends();
    gl.uniform1i(p.develop.u("u_waves"), bends.length / 4);
    if (bends.length) gl.uniform4fv(p.develop.u("u_wave[0]"), bends);
    gl.uniform1i(p.develop.u("u_split"), this.tier ? 1 : 0);
    this.fill(null);
  }

  private sprites() {
    const { gl, p } = this;
    const s: number[] = [];
    for (const b of this.beams) {
      const k = waning(b) * 0.11;
      s.push(b.x, 0.5, b.wide * this.scale[0], this.scale[1] / 2, ...b.colour.map((c) => c * k), 2, b.y * 2 - 1, 0);
    }
    for (const w of this.swings) {
      const k = Math.exp(-w.age * 2.6) * 1.5 * w.strength * Math.min((1.8 - w.age) * 4, 1);
      const aside = this.calm ? 0 : 0.75 * w.far * Math.exp(-w.age * 2.2) * Math.cos(w.age * 80);
      s.push(w.x, 0.5, 0.036, this.scale[1] / 2, ...w.colour.map((c) => (c + 0.12) * k), 3, aside, w.y);
    }
    for (const w of this.waves) {
      if (w.age < 0) continue;
      const r = this.reach(w) + 0.004;
      const k = (1 - w.age / w.life) ** 1.6 * 1.1 * w.strength;
      s.push(w.x, w.y, r * 1.14, r * 1.14, ...w.colour.map((c) => (c + 0.05) * k), 1, 0.002 + r * 0.0075, 0);
    }
    for (const h of this.palms.values()) {
      if (h.closed) continue;
      // The note it would play.
      const col = Math.min(Math.max(Math.floor(h.x * this.cols), 0), this.cols - 1);
      const c = colourAt(this.palette, h.x).map((v) => v * 0.03 * h.light);
      s.push((col + 0.5) / this.cols, 0.5, (0.5 / this.cols) * this.scale[0], this.scale[1] / 2, ...c, 2, h.y * 2 - 1, 0);
    }
    for (const t of this.touches.values()) {
      const r = instrument(t.inst).look.wide * (3 + 0.25 * Math.sin(t.age * 6));
      const c = this.tint(t.x, t.inst);
      s.push(t.x, t.y, r, r, ...c.map((v) => (v * 0.8 + 0.3) * t.strength), 0, 0, 0);
    }
    if (!s.length) return;
    p.sprite.use();
    gl.uniform2fv(p.sprite.u("u_scale"), this.scale);
    gl.bindVertexArray(this.spriteVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.length / 10);
  }

  /** Hands in the air. */
  private hands() {
    if (!this.palms.size) return;
    const { gl, p } = this;
    p.hand.use();
    gl.bindVertexArray(this.empty);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2fv(p.hand.u("u_scale"), this.scale);
    gl.uniform1f(p.hand.u("u_size"), HAND_SIZE);
    for (const h of this.palms.values()) {
      const [xs, ys] = [0, 1].map((i) => h.shape.filter((_, k) => k % 2 === i));
      gl.uniform2f(p.hand.u("u_at"), h.x, h.y);
      gl.uniform4f(
        p.hand.u("u_box"),
        Math.min(...xs) - HAND_EDGE, Math.min(...ys) - HAND_EDGE, Math.max(...xs) + HAND_EDGE, Math.max(...ys) + HAND_EDGE,
      );
      gl.uniform2fv(p.hand.u("u_joint[0]"), h.shape);
      gl.uniform3fv(p.hand.u("u_colour"), colourAt(this.palette, h.x));
      gl.uniform1f(p.hand.u("u_light"), h.light);
      gl.uniform1f(p.hand.u("u_shut"), h.shut);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.blendFunc(gl.ONE, gl.ONE);
  }

  // ---- Setting up

  /** A screen that cannot keep up gets simpler light, never late sound. */
  private watch(dt: number) {
    if (this.pinned || this.usual >= 0) return;
    const by = this.pace.step(dt, this.tier);
    if (by) this.change(this.tier + by);
  }

  /**
   * Now and then, asks the graphics chip how long a frame takes it. One with room to
   * spare gets better light; a busy one would also hold up the sound.
   */
  private clock(): boolean {
    const gl = this.gl;
    if (!this.timer || this.pinned || this.usual >= 0 || this.tier > 1 || this.rises > 2 || this.formed > 0.5) return false;
    if (this.query) {
      if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return false;
      if (!gl.getParameter(GPU_DISJOINT)) this.times.push(gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(this.query);
      this.query = null;
      if (this.times.length === 40) {
        const middle = this.times.sort((a, b) => a - b)[20];
        this.times = [];
        if (middle < ROOMY_MS) {
          this.rises++;
          this.pace.better();
          this.change(this.tier + 1);
          return false;
        }
      }
    }
    if (++this.drawn % 8) return false;
    this.query = gl.createQuery();
    gl.beginQuery(TIME_ELAPSED, this.query);
    return true;
  }

  /** Frames are being left out on purpose: they say nothing of the screen. */
  excuse() {
    this.pace.excuse();
  }

  private save(on: boolean) {
    const tier = on ? 0 : this.usual;
    this.usual = on ? this.tier : -1;
    if (tier === this.tier) this.excuse();
    else this.change(tier);
  }

  private change(tier: number) {
    this.tier = tier;
    this.excuse();
    // Nor does the time the old light took say anything of the new.
    this.times = [];
    this.gl.deleteQuery(this.query);
    this.query = null;
    this.fit(true);
    this.scatter();
  }

  get quality() {
    return ["low", "mid", "high"][this.tier];
  }

  private build() {
    const gl = open(this.canvas);
    if (!gl) throw new Error("no WebGL 2");
    this.gl = gl;
    if (gl.isContextLost()) return;
    this.gone = false;
    // The same numbers, read as deeper colours.
    if (this.wide && "drawingBufferColorSpace" in gl) gl.drawingBufferColorSpace = "display-p3";
    if (!hasLight(gl)) throw new Error("no light buffers");
    this.timer = !!gl.getExtension("EXT_disjoint_timer_query_webgl2");
    this.query = null;
    const s = glsl.screen;
    this.p = {
      splat: program(gl, glsl.splatV, glsl.splatF),
      advect: program(gl, s, glsl.advect),
      curl: program(gl, s, glsl.curl),
      force: program(gl, s, glsl.force),
      divergence: program(gl, s, glsl.divergence),
      pressure: program(gl, s, glsl.pressure),
      gradient: program(gl, s, glsl.gradient),
      copy: program(gl, s, glsl.copy),
      dustMove: program(gl, glsl.dustMove, glsl.nothing, ["o_pos", "o_vel", "o_life"]),
      dust: program(gl, glsl.dustV, glsl.dustF),
      backdrop: program(gl, s, glsl.backdrop),
      scene: program(gl, s, glsl.scene),
      sprite: program(gl, glsl.spriteV, glsl.spriteF),
      hand: program(gl, glsl.handV, glsl.handF),
      bright: program(gl, s, glsl.bright),
      down: program(gl, s, glsl.down),
      up: program(gl, s, glsl.up),
      develop: program(gl, s, glsl.develop),
    };
    for (const p of Object.values(this.p)) p.check();
    this.empty = gl.createVertexArray();
    [this.splatVao, this.splatBuffer] = this.instances([3, 3]);
    [this.spriteVao, this.spriteBuffer] = this.instances([4, 3, 3]);
    this.feedback = gl.createTransformFeedback();
    // Built from nothing: whatever was here belonged to a lost context.
    this.glow = [];
    this.scene = undefined as unknown as Target;
    this.dustVaos = [];
    this.dustBuffers = [];
    this.fit();
    this.scatter();
  }

  private instances(sizes: number[]): [WebGLVertexArrayObject, WebGLBuffer] {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = sizes.reduce((a, b) => a + b) * 4;
    let at = 0;
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, at);
      gl.vertexAttribDivisor(i, 1);
      at += n * 4;
    });
    gl.bindVertexArray(null);
    return [vao, buffer];
  }

  resize(...size: Size) {
    this.size = size;
    if (!this.gone && !this.gl.isContextLost()) this.fit();
  }
  private fit(force = false) {
    const gl = this.gl;
    const w = Math.max(this.size[0], 1);
    const h = Math.max(this.size[1], 1);
    const tier = TIERS[this.tier];
    const short = Math.min(w, h);
    const picture = Math.min(short * Math.min(this.size[2], 2), tier.picture);
    const [cw, ch] = [Math.round((w / short) * picture), Math.round((h / short) * picture)];
    if (!force && this.scene && this.canvas.width === cw && this.canvas.height === ch) return;
    this.canvas.width = cw;
    this.canvas.height = ch;
    this.scale = [w / short, h / short];
    const size = (n: number): [number, number] => [
      Math.max(Math.round(this.scale[0] * n), 2),
      Math.max(Math.round(this.scale[1] * n), 2),
    ];
    if (this.scene) {
      free(gl, this.press.read, this.press.write, this.curl, this.div, this.back, this.scene, ...this.glow);
    }
    const old = this.scene ? [this.velocity, this.dye] : [];
    const [fw, fh] = size(tier.flow);
    const [dw, dh] = size(tier.dye);
    this.velocity = swap(gl, fw, fh, gl.RG16F, gl.RG);
    this.press = swap(gl, fw, fh, gl.R16F, gl.RED);
    this.curl = target(gl, fw, fh, gl.R16F, gl.RED);
    this.div = target(gl, fw, fh, gl.R16F, gl.RED);
    this.dye = swap(gl, dw, dh, gl.RGBA16F, gl.RGBA);
    // The light on the screen stays, and flows on, through a turn of the phone.
    old.forEach((from, i) => {
      this.p.copy.use();
      this.tex(this.p.copy, "u_source", from.read, 0);
      gl.uniform1f(this.p.copy.u("u_keep"), 1);
      this.fill([this.velocity, this.dye][i].read);
      free(gl, from.read, from.write);
    });
    this.back = target(gl, ...size(Math.min(picture / 3, 300)), gl.RGBA16F, gl.RGBA);
    this.scene = target(gl, cw, ch, gl.RGBA16F, gl.RGBA);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost())
      throw new Error("no light buffers");
    this.glow = [];
    for (let i = 1; i <= 6 && picture / 2 ** i > 10; i++)
      this.glow.push(target(gl, Math.ceil(cw / 2 ** i), Math.ceil(ch / 2 ** i), gl.RGBA16F, gl.RGBA));
  }

  /** As much dust as this quality takes: what is there stays, and the rest is fresh, anywhere. */
  private scatter() {
    const gl = this.gl;
    const n = TIERS[this.tier].dust;
    const kept = this.dustBuffers.length ? Math.min(this.grains, n) : 0;
    const start = new Float32Array(n * DUST_FLOATS);
    const seeds = new Float32Array(n * 2);
    for (let i = kept; i < n; i++) {
      // Grains that join others begin at the start of their life, unseen, and fade in.
      start.set([Math.random(), Math.random(), 0, 0, kept ? 1 : Math.random()], i * DUST_FLOATS);
      seeds.set([Math.random(), Math.random()], i * 2);
    }
    const old = [...this.dustBuffers, this.seedBuffer, this.letterBuffer];
    const [dust, seed] = [this.dustBuffers[this.dustNow], this.seedBuffer];
    for (const v of this.dustVaos) gl.deleteVertexArray(v);
    const store = (data: Float32Array | number, use: number) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      if (typeof data === "number") gl.bufferData(gl.ARRAY_BUFFER, data, use);
      else gl.bufferData(gl.ARRAY_BUFFER, data, use);
      return b;
    };
    this.dustBuffers = [store(start, gl.DYNAMIC_COPY), store(start.byteLength, gl.DYNAMIC_COPY)];
    this.seedBuffer = store(seeds, gl.STATIC_DRAW);
    this.letterBuffer = store(n * 8, gl.STATIC_DRAW);
    this.dustNow = 0;
    this.grains = n;
    if (kept)
      for (const [from, to, floats] of [[dust, this.dustBuffers[0], DUST_FLOATS], [seed, this.seedBuffer, 2]] as const) {
        gl.bindBuffer(gl.COPY_READ_BUFFER, from);
        gl.bindBuffer(gl.COPY_WRITE_BUFFER, to);
        gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, kept * floats * 4);
      }
    gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
    for (const b of old) if (b) gl.deleteBuffer(b);
    this.dustVaos = this.dustBuffers.map((b) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      [[2, 0], [2, 8], [1, 16]].forEach(([size, at], i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, DUST_FLOATS * 4, at);
      });
      [this.seedBuffer, this.letterBuffer].forEach((buffer, i) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(3 + i);
        gl.vertexAttribPointer(3 + i, 2, gl.FLOAT, false, 0, 0);
      });
      return vao;
    });
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.settle();
  }

  /** Gives most of the dust a place in the title. */
  spell(title: Letters) {
    this.title = title;
    this.settle();
  }
  private settle() {
    if (this.gone || !this.letterBuffer || !this.title) return;
    const n = TIERS[this.tier].dust;
    const { w, h, ink } = this.title;
    const letters = new Float32Array(n * 2).fill(-1);
    const share = Math.min(0.72, (ink.length * 4.5) / n);
    for (let i = 0; i < n * share && ink.length; i++) {
      const k = ink[Math.floor(Math.random() * ink.length)];
      letters[i * 2] = ((k % w) + Math.random()) / w;
      letters[i * 2 + 1] = 1 - (Math.floor(k / w) + Math.random()) / h;
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.letterBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, letters, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
}
