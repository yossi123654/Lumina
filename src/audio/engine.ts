import { plan } from "../music/band.ts";
import { type Gesture, Looper } from "../music/looper.ts";
import { columnAt, columnsFor, DRUMS, hz, notesFor } from "../music/scale.ts";
import { Transport } from "../music/transport.ts";
import { type Inst, instrument } from "../instruments.ts";
import { type World, WORLDS } from "../worlds.ts";
import { hit } from "./drums.ts";
import { Played, Sampler } from "./sampler.ts";
import { force, type Sends, SKIN, SYNTH, vary, Voice } from "./voices.ts";

/** Something to see, at the moment its sound is heard. */
export type Light =
  | { time: number; kind: "down"; key: string; x: number; y: number; inst: Inst; cols: number }
  | { time: number; kind: "move"; key: string; x: number; y: number }
  | { time: number; kind: "up"; key: string }
  | { time: number; kind: "pulse"; strength: number }
  | { time: number; kind: "twinkle"; x: number; y: number };

/** Seconds planned ahead, so that a busy screen never makes the music stumble. */
const AHEAD = 0.13;
const MOST_NOTES = 28;
/** Kinds of sound file, the one most players know first. */
const TAPES = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm"];

/** A finger as the instruments know it: places on the screen, 0 to 1. */
interface Finger {
  /** Played by the loop, not by a hand. */
  loop: boolean;
  /** Struck once and dying away: a change of world leaves it alone, and its next strike is in the new key. */
  rings: boolean;
  move(t: number, x: number, y: number): void;
  end(t: number): void;
}

/** The reverb and echo of one world. */
interface Room {
  /** For what you play, and for the backing, which can be turned off. */
  yours: Sends;
  band: Sends;
  /** Lets the backing in or out, over some seconds. */
  gate(on: boolean, seconds: number): void;
  /** A hall costs work even when silent, so only the current world's is open. */
  enter(): void;
  leave(): void;
}

interface Ghost {
  gesture: Gesture;
  key: string;
  beat: number;
  next: number;
  note: Finger;
}

/** A performance being kept as a sound file. */
interface Tape {
  recorder: MediaRecorder;
  /** Answers when the recorder has handed over everything. */
  file: Promise<File | undefined>;
  /** Answers with what there is, for a recorder that says nothing. */
  hurry(): void;
}

/** A file's name from the moment it was begun, such as lumina-2026-12-29-1430. */
function nameNow() {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `lumina-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
}

const panAt = (x: number) => (Math.min(Math.max(x, 0), 1) * 2 - 1) * 0.65;

export class Engine {
  /** Whether this browser can keep a performance as a sound file. */
  static readonly canTape =
    typeof MediaRecorder !== "undefined" &&
    typeof AudioContext !== "undefined" &&
    "createMediaStreamDestination" in AudioContext.prototype;

  readonly looper = new Looper();
  readonly transport = new Transport(WORLDS[0].bpm);
  world: World = WORLDS[0];
  /** The quiet band behind you. */
  backing = true;
  running = false;
  /** Asked for sound, and the browser is still getting it ready. */
  opening = false;
  readonly bands = new Float32Array(16);
  level = 0;

  private ctx?: AudioContext;
  private master!: GainNode;
  /** The last step before the loudspeakers: all that is heard passes here. */
  private limit!: DynamicsCompressorNode;
  private analyser!: AnalyserNode;
  private spectrum!: Uint8Array<ArrayBuffer>;
  private rooms = new Map<string, Room>();
  private done = 0;
  private ghosts: Ghost[] = [];
  private ghostId = 0;
  private lights: Light[] = [];
  private live: { note: Finger; room: Room }[] = [];
  private sampler?: Sampler;
  /** Asked for before there was anything to build it. */
  private wished?: Inst;
  /** Whether the page wants sound now: the browser may answer late, or stop by itself. */
  private awake = true;
  private tape?: Tape;
  /** The band plays differently on every visit. */
  private seed = Math.floor(Math.random() * 2 ** 32);

  /** Called once, when the browser first lets the sound out. */
  onOpen = () => {};

  /** Builds the sound. The browser lets it out only after a touch: see open. */
  prepare() {
    if (this.ctx) return;
    // Without this an iPhone on silent plays nothing.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    const ctx = new AudioContext({ latencyHint: "interactive" });
    this.ctx = ctx;
    this.master = new GainNode(ctx, { gain: 0.85 });
    const glue = new DynamicsCompressorNode(ctx, { threshold: -20, knee: 18, ratio: 3, attack: 0.008, release: 0.18 });
    this.limit = new DynamicsCompressorNode(ctx, { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.1 });
    this.analyser = new AnalyserNode(ctx, { fftSize: 1024, smoothingTimeConstant: 0.78 });
    this.spectrum = new Uint8Array(this.analyser.frequencyBinCount);
    this.master.connect(glue).connect(this.limit).connect(ctx.destination);
    this.limit.connect(this.analyser);
    // The rooms take time to build, so all are ready before a finger needs one.
    this.room(this.world).enter();
    WORLDS.forEach((w, i) => setTimeout(() => this.room(w), i * 350));
    setInterval(() => this.tick(), 25);
    ctx.addEventListener("statechange", () => {
      this.begin();
      if (!this.running) return;
      // Stopping and starting take a moment, and what the page wants may have changed since.
      if (!this.awake) this.sleep();
      else this.wake();
    });
  }

  /**
   * Asks for sound. Browsers differ in which moment of a touch they accept, and one
   * asked too early may never answer: call it at every one of them until onOpen.
   */
  open() {
    this.awake = true;
    this.prepare();
    if (this.ctx!.state === "running") this.begin();
    else {
      this.opening = true;
      this.ctx!.resume().catch(() => {});
      // Some browsers refuse without a word: the light then goes back to full speed.
      setTimeout(() => (this.opening = false), 4000);
    }
  }

  private begin() {
    const ctx = this.ctx!;
    if (this.running || ctx.state !== "running") return;
    this.running = true;
    this.opening = false;
    this.transport.start(ctx.currentTime + 0.25);
    this.done = 0;
    this.room(this.world).gate(this.backing, 1.2);
    this.onOpen();
    // Building the instruments is heavy work: the first sound comes before it.
    setTimeout(() => {
      this.sampler = new Sampler();
      if (this.wished) void this.ready(this.wished);
    }, 300);
  }

  /** A phone call or a closed lid stops the sound: this brings it back. */
  wake() {
    this.awake = true;
    // During a call the answer is no: the next touch asks again.
    if (this.running && this.ctx && this.ctx.state !== "running") this.ctx.resume().catch(() => {});
  }
  sleep() {
    this.awake = false;
    if (this.ctx?.state === "running") void this.ctx.suspend();
  }

  /** Still at the heavy work of starting up, which slows everything else for a while. */
  get starting() {
    return this.running && (this.sampler?.building ?? true);
  }

  /** Answers once an instrument sounds as it should. Until then the world's own synth plays for it. */
  async ready(inst: Inst) {
    this.wished = inst;
    const name = instrument(inst).sound?.sample;
    if (name) await this.sampler?.want(name);
  }

  /** Has this instrument built before the others, also when there is no sound yet. */
  wish(inst: Inst) {
    void this.ready(inst);
  }

  setBacking(on: boolean) {
    this.backing = on;
    if (this.running) this.room(this.world).gate(on, 0.15);
  }

  setWorld(world: World) {
    if (world === this.world) return;
    if (this.ctx) {
      this.room(this.world).leave();
      this.room(world).enter();
    }
    this.world = world;
    // The tempo turns where nothing is planned yet.
    this.transport.setBpm(world.bpm, this.done);
    // The loop's long notes move into the new key, there too.
    const t = Math.max(this.transport.timeAt(this.done), this.time);
    for (const g of this.ghosts) {
      const { inst, cols, points } = g.gesture;
      // What was struck rings out, and what gave way to other notes stays silent.
      if (g.note.rings || !this.live.some((l) => l.note === g.note)) continue;
      const { x, y } = points[g.next - 1];
      g.note.end(t);
      g.note = this.note(inst, cols, x, y, t, 0.85, true);
    }
  }

  get taping() {
    return !!this.tape;
  }

  /** Starts keeping all that is heard. False when this browser cannot, or there is no sound yet. */
  startTape(): boolean {
    if (this.tape) return true;
    if (!Engine.canTape || !this.running) return false;
    const type = TAPES.find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) return false;
    const to = this.ctx!.createMediaStreamDestination();
    try {
      const recorder = new MediaRecorder(to.stream, { mimeType: type, audioBitsPerSecond: 192_000 });
      const name = nameNow();
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      let hurry = () => {};
      const file = new Promise<File | undefined>((tell) => {
        hurry = () => {
          const kind = (recorder.mimeType || type).split(";")[0];
          tell(parts.length ? new File(parts, `${name}.${kind.endsWith("mp4") ? "m4a" : "webm"}`, { type: kind }) : undefined);
        };
      });
      recorder.onstop = hurry;
      // Handed over every second, so that the recorder has little left to say at the end.
      recorder.start(1000);
      this.limit.connect(to);
      this.tape = { recorder, file, hurry };
      void file.then(() => this.limit.disconnect(to));
      return true;
    } catch (why) {
      console.warn("The sound could not be kept:", why);
      return false;
    }
  }

  /** Ends the file and gives it, once: asked again, there is nothing. */
  async stopTape(): Promise<File | undefined> {
    const tape = this.tape;
    if (!tape) return undefined;
    this.tape = undefined;
    // At once, for the page may be about to sleep. It may have stopped by itself already.
    if (tape.recorder.state !== "inactive") tape.recorder.stop();
    setTimeout(tape.hurry, 3000);
    return tape.file;
  }

  get time() {
    return this.ctx?.currentTime ?? 0;
  }
  /** What is being heard now, in beats. */
  get beat() {
    return this.transport.beatAt(this.time - this.latency);
  }
  private get latency() {
    return this.ctx ? this.ctx.outputLatency || this.ctx.baseLatency || 0 : 0;
  }

  private room(world: World): Room {
    const known = this.rooms.get(world.id);
    if (known) return known;
    const ctx = this.ctx!;
    const { seconds, dark } = world.room;
    const impulse = ctx.createBuffer(2, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
    // Notes stay clear because the hall answers a moment after them: first the
    // walls, one by one, then the many echoes that make the tail.
    const wait = Math.round(ctx.sampleRate * (0.01 + seconds * 0.005));
    const swell = ctx.sampleRate * 0.04;
    for (let c = 0; c < 2; c++) {
      const d = impulse.getChannelData(c);
      let soft = 0;
      for (let i = wait; i < d.length; i++) {
        const at = (i - wait) / (d.length - wait);
        // The tail loses its high notes as it dies, as in a real hall.
        const keep = 1 - Math.min(dark + at * 0.35, 0.96);
        soft += keep * (Math.random() * 2 - 1 - soft);
        d[i] = soft * Math.min((i - wait) / swell, 1) * (1 - at) * Math.exp(-5 * at);
      }
      for (let k = 0; k < 9; k++) {
        const i = Math.round(ctx.sampleRate * (0.008 + 0.0075 * (k + Math.random() * 0.8)));
        d[i] += (k % 2 ? -1 : 1) * 0.9 * 0.8 ** k;
      }
    }
    const hall = new ConvolverNode(ctx, { buffer: impulse });
    // Low notes left out of the hall, or it fills with mud.
    const clean = new BiquadFilterNode(ctx, { type: "highpass", frequency: 170, Q: 0.5 });
    clean.connect(hall);
    const beats = (world.echo.beats * 60) / world.bpm;
    const delay = new DelayNode(ctx, { maxDelayTime: 2, delayTime: beats });
    const back = new GainNode(ctx, { gain: world.echo.feedback });
    const tone = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 3200 });
    delay.connect(tone).connect(back).connect(delay);

    const yours = { dry: this.master, verb: new GainNode(ctx), echo: new GainNode(ctx) };
    yours.verb.connect(clean);
    yours.echo.connect(delay);
    // The backing has a gate on every way out, or its reverb would go on without it.
    const band = { dry: new GainNode(ctx, { gain: 0 }), verb: new GainNode(ctx, { gain: 0 }), echo: new GainNode(ctx, { gain: 0 }) };
    band.dry.connect(this.master);
    band.verb.connect(clean);
    band.echo.connect(delay);
    const gate = (on: boolean, seconds: number) => {
      for (const g of [band.dry, band.verb, band.echo]) g.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, seconds);
    };
    const door = new GainNode(ctx);
    hall.connect(door);
    tone.connect(new GainNode(ctx, { gain: 0.7 })).connect(door);
    let closing = 0;
    const close = () => {
      // A finger still plays here: lifting it asks again.
      if (this.live.some((l) => l.room === room)) return;
      door.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      closing = window.setTimeout(() => door.disconnect(), 600);
    };
    const room: Room = {
      yours,
      band,
      gate,
      enter: () => {
        clearTimeout(closing);
        door.gain.setTargetAtTime(1, ctx.currentTime, 0.02);
        door.connect(this.master);
        if (this.running) gate(this.backing, 0.1);
      },
      // The backing goes at once; notes still sounding ring out first.
      leave: () => {
        clearTimeout(closing);
        gate(false, 0.1);
        closing = window.setTimeout(close, (seconds + 4) * 1000);
      },
    };
    this.rooms.set(world.id, room);
    return room;
  }

  private note(inst: Inst, cols: number, x: number, y: number, t: number, level: number, loop = false): Finger {
    const ctx = this.ctx!;
    const world = this.world;
    const room = this.room(world);
    const { role, sound } = instrument(inst);
    const up = (v: number) => Math.min(Math.max(v, 0), 1);
    let col = columnAt(x, cols);

    if (role === "drums") {
      const kit = DRUMS[inst === "hands" ? "hands" : "drums"];
      const strike = (at: number, v: number, c: number) =>
        // The skins have some softness of their own: this makes up the rest of it.
        hit(
          ctx, this.room(this.world).yours, this.world.kit, kit[c % kit.length], up(v), panAt((c + 0.5) / cols), at,
          (level * vary(0.05) * force(SKIN, up(v))) / (0.65 + 0.35 * up(v)),
        );
      strike(t, y, col);
      return {
        loop,
        rings: true,
        move: (at, h, v) => {
          const c = columnAt(h, cols);
          if (c === col) return;
          col = c;
          strike(at, v, c);
        },
        end: () => {},
      };
    }

    const freqs = (c: number) => notesFor(sound?.strike ? this.world : world, inst, cols, c).map(hz);
    const first = freqs(col);
    const built = sound?.sample && this.sampler?.near(sound.sample, first[0]);
    const voice = built
      ? new Played(ctx, room.yours, sound, this.sampler!, first[0], up(y), panAt(x), t, level)
      : new Voice(ctx, room.yours, world[role], first, up(y), panAt(x), t, level * vary(0.05) * force(SYNTH, up(y)));
    const note: Finger = {
      loop,
      rings: !!(built && sound?.strike),
      move: (at, h, v) => {
        const c = columnAt(h, cols);
        voice.move(at, up(v), panAt(h), c === col ? undefined : freqs(c));
        col = c;
      },
      end: (at) => {
        const i = this.live.findIndex((l) => l.note === note);
        if (i < 0) return;
        this.live.splice(i, 1);
        voice.end(at);
        // The last note of a world that was left lets its hall close.
        if (room !== this.room(this.world)) room.leave();
      },
    };
    this.live.push({ note, room });
    // Too many at once: the loop gives way before a finger does.
    if (this.live.length > MOST_NOTES) (this.live.find((l) => l.note.loop) ?? this.live[0]).note.end(t);
    return note;
  }

  /** A finger comes down: heard at once, and kept in the loop unless it only shows a sound. */
  touch(key: string, inst: Inst, width: number, x: number, y: number, keep = true) {
    const cols = columnsFor(inst, width);
    const note = this.note(inst, cols, x, y, this.time, 1);
    // With the backing off there is no beat to be on.
    const gesture = keep ? this.looper.begin(key, inst, cols, x, y, this.beat, this.backing) : undefined;
    return {
      cols,
      move: (x: number, y: number) => {
        note.move(this.time, x, y);
        this.looper.move(key, x, y, this.beat);
      },
      end: () => {
        this.looper.end(key, this.beat);
        if (!gesture || !this.handOver(gesture, note)) note.end(this.time);
      },
    };
  }

  /**
   * A finger held for the whole loop lifts when its repeat should already sound: the loop
   * then takes the note over as it is. A string would have died away, and drums do not last.
   */
  private handOver(gesture: Gesture, note: Finger) {
    const { inst, cols, points } = gesture;
    const { role, sound } = instrument(inst);
    if (role === "drums" || sound?.strike) return false;
    if (this.ghosts.some((g) => g.gesture === gesture) || !this.live.some((l) => l.note === note)) return false;
    const beat = this.looper.late(gesture, this.done);
    if (beat === undefined) return false;
    let next = points.findIndex((p) => beat + p.at >= this.done);
    if (next < 0) next = points.length;
    const { x, y } = points[next - 1];
    const time = Math.max(this.transport.timeAt(this.done), this.time);
    if (this.live.some((l) => l.note === note && l.room === this.room(this.world))) {
      note.loop = true;
      note.move(time, x, y);
    } else {
      // The world changed under the finger: the loop goes on in the new key.
      note.end(time);
      note = this.note(inst, cols, x, y, time, 0.85, true);
    }
    const key = `loop${this.ghostId++}`;
    this.ghosts.push({ gesture, key, beat, next, note });
    this.lights.push({ time, kind: "down", key, x, y, inst, cols });
    return true;
  }

  undo() {
    this.looper.undo();
    this.hush();
  }
  clear() {
    this.looper.clear();
    this.hush();
  }
  /** Lifts the loop's fingers that no longer have a recording. */
  private hush() {
    const kept = new Set(this.looper.layers.flat());
    this.ghosts = this.ghosts.filter((g) => {
      if (kept.has(g.gesture)) return true;
      g.note.end(this.time);
      // One that was never lit must not light up after it was put out.
      const unseen = this.lights.some((l) => l.kind === "down" && l.key === g.key);
      this.lights = this.lights.filter((l) => !("key" in l) || l.key !== g.key);
      if (!unseen) this.lights.push({ time: this.time, kind: "up", key: g.key });
      return false;
    });
  }

  private tick() {
    if (!this.running || this.ctx!.state !== "running") return;
    const now = this.time;
    const until = this.transport.beatAt(now + AHEAD);
    if (until <= this.done) return;
    // After a long stall, carry on from here rather than play it all at once.
    const nowBeat = this.transport.beatAt(now);
    const from = nowBeat - this.done > 1 ? nowBeat : this.done;
    const at = (beat: number) => Math.max(this.transport.timeAt(beat), now);

    for (let s = Math.max(Math.ceil(from * 4), 0); s / 4 < until; s++) this.accompany(s, at(s / 4));

    for (const { gesture, beat } of this.looper.due(from, until)) {
      const { inst, cols, points } = gesture;
      const key = `loop${this.ghostId++}`;
      const t = at(beat);
      const note = this.note(inst, cols, points[0].x, points[0].y, t, 0.85, true);
      this.ghosts.push({ gesture, key, beat, next: 1, note });
      this.lights.push({ time: t, kind: "down", key, x: points[0].x, y: points[0].y, inst, cols });
    }
    this.ghosts = this.ghosts.filter((g) => {
      const { points, length } = g.gesture;
      for (; g.next < points.length && g.beat + points[g.next].at < until; g.next++) {
        const p = points[g.next];
        const t = at(g.beat + p.at);
        g.note.move(t, p.x, p.y);
        this.lights.push({ time: t, kind: "move", key: g.key, x: p.x, y: p.y });
      }
      if (g.beat + length >= until) return true;
      const t = at(g.beat + length);
      g.note.end(t);
      this.lights.push({ time: t, kind: "up", key: g.key });
      return false;
    });
    this.done = until;
  }

  /** One sixteenth of the backing. It leaves out what your loop plays by then. */
  private accompany(s: number, t: number) {
    const w = this.world;
    const ctx = this.ctx!;
    const out = this.room(w).band;
    const beat = s / 4;
    const sixteenth = 15 / w.bpm;
    for (const e of plan(w, s, this.seed)) {
      if (e.kind === "pulse") this.lights.push({ time: t, kind: "pulse", strength: e.strength });
      else if (!this.backing) continue;
      else if (e.kind === "drum") {
        if (!this.looper.has("drums", beat)) hit(ctx, out, w.kit, e.drum, e.y, e.pan, t, e.level);
      } else if (e.kind === "pad") {
        // It lasts the whole bar, so chords of yours that come in halfway count already.
        if (this.looper.has("chords", beat + e.length / 4)) continue;
        new Voice(ctx, out, w.pad, e.notes.map(hz), 0.5, 0, t).end(t + e.length * sixteenth);
      } else if (e.kind === "bass") {
        if (this.looper.has("bass", beat)) continue;
        new Voice(ctx, out, w.bass, [hz(e.note)], 0.25, 0, t, e.level).end(t + e.length * sixteenth);
      } else {
        new Voice(ctx, out, w.melody, [hz(e.note)], 0.35, panAt(e.x), t, e.level).end(t + e.length * sixteenth);
        this.lights.push({ time: t, kind: "twinkle", x: e.x, y: e.y });
      }
    }
  }

  /** The lights whose sound is being heard by now. */
  heard(): Light[] {
    const now = this.time - this.latency;
    if (!this.lights.some((l) => l.time <= now)) return [];
    const out = this.lights.filter((l) => l.time <= now).sort((a, b) => a.time - b.time);
    this.lights = this.lights.filter((l) => l.time > now);
    return out;
  }

  /** Reads how loud each band of the music is now, for the lights. */
  listen(dt: number) {
    if (!this.ctx) return;
    this.analyser.getByteFrequencyData(this.spectrum);
    const n = this.bands.length;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      // Bands widen upwards, as the ear hears.
      const a = Math.floor(1 + 2 ** ((i / n) * 7.6));
      const b = Math.max(a + 1, Math.floor(1 + 2 ** (((i + 1) / n) * 7.6)));
      let v = 0;
      for (let k = a; k < b; k++) v += this.spectrum[k];
      v = (v / (b - a) / 255) * (0.8 + (0.5 * i) / n);
      this.bands[i] += (v - this.bands[i]) * (1 - Math.exp(-dt * (v > this.bands[i] ? 30 : 7)));
      sum += this.bands[i];
    }
    this.level = sum / n;
  }
}
