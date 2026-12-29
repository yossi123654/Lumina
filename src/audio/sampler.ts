import type { Sound } from "../worlds.ts";
import { build, inOrder, jobs, RATE, type SampleName, type Take } from "./samples.ts";
import SamplesWorker from "./samples.worker.ts?worker&inline";
import type { Built } from "./samples.worker.ts";
import { force, type Held, type Sends, STRING, vary } from "./voices.ts";

/** Strings of one finger that may ring on together after a slide. */
const MOST_RINGING = 8;

interface Note {
  buffer: AudioBuffer;
  loop: boolean;
  /** Its own pitch, in Hz. */
  f: number;
}

/** Holds the built instruments, and has them built. */
export class Sampler {
  private notes = new Map<SampleName, Note[]>();
  /** Those with all their notes: one stretched too far sounds wrong. */
  private whole = new Set<SampleName>();
  private waiting: { name: SampleName; tell: () => void }[] = [];
  private worker?: Worker;
  private left = jobs();

  constructor() {
    try {
      this.worker = new SamplesWorker();
      this.worker.onmessage = (e: MessageEvent<Built>) => this.add(e.data);
      this.worker.onerror = () => this.buildHere();
    } catch {
      this.buildHere();
    }
  }

  /** Has this one built before the rest, and answers once it can be played. */
  want(name: SampleName): Promise<void> {
    if (this.whole.has(name)) return Promise.resolve();
    this.left = inOrder(this.left, name);
    this.worker?.postMessage(name);
    return new Promise((tell) => this.waiting.push({ name, tell }));
  }

  get building() {
    return this.left.length > 0;
  }

  /** The built note closest to a pitch; none while the instrument is not ready. */
  near(name: SampleName, f: number): Note | undefined {
    if (!this.whole.has(name)) return undefined;
    const far = (n: Note) => Math.abs(Math.log2(f / n.f));
    return this.notes.get(name)?.reduce((a, b) => (far(b) < far(a) ? b : a));
  }

  private add({ name, midi, channels, loop }: Built) {
    const buffer = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0].length, sampleRate: RATE });
    channels.forEach((c, i) => buffer.copyToChannel(c, i));
    const note = { buffer, loop, f: 440 * 2 ** ((midi - 69) / 12) };
    this.notes.set(name, [...(this.notes.get(name) ?? []), note]);
    this.left = this.left.filter((j) => j.name !== name || j.midi !== midi);
    if (this.left.some((j) => j.name === name)) return;
    this.whole.add(name);
    this.waiting = this.waiting.filter((w) => {
      if (w.name === name) w.tell();
      return w.name !== name;
    });
  }

  /** For a page that is not allowed a worker: a note at a time, between the frames. */
  private buildHere() {
    this.worker = undefined;
    const job = this.left[0];
    if (!job) return;
    const take: Take = build(job.name, job.midi);
    this.add({ ...job, ...take });
    setTimeout(() => this.buildHere(), 80);
  }
}

interface Sounding {
  source: AudioBufferSourceNode;
  gain: GainNode;
  note: Note;
  /** The latest moment its loudness is already planned for. */
  planned: number;
}

/** A finger on one of the built instruments. */
export class Played implements Held {
  private ctx: BaseAudioContext;
  private sound: Sound;
  private sampler: Sampler;
  private filter: BiquadFilterNode;
  private amp: GainNode;
  private pan: StereoPannerNode;
  private sway?: { osc: OscillatorNode; depth: GainNode };
  private level: number;
  private f: number;
  private now!: Sounding;
  /** Let go, and still dying away; the oldest first. */
  private ringing: Sounding[] = [];
  /** When the last note was struck. */
  private struck: number;
  /** How bright this strike is: no two are the same. */
  private tint = 1;
  private count = 0;
  private ended = false;

  constructor(
    ctx: BaseAudioContext, out: Sends, sound: Sound, sampler: Sampler,
    f: number, y: number, pan: number, t: number, level = 1,
  ) {
    this.ctx = ctx;
    this.sound = sound;
    this.sampler = sampler;
    this.level = level * sound.gain;
    this.f = f;
    this.struck = t;
    if (sound.strike) this.tint = vary(0.08);
    this.filter = new BiquadFilterNode(ctx, { type: "lowpass", Q: 0.5, frequency: this.cutoff(y) });
    this.amp = new GainNode(ctx, { gain: this.loud(y) });
    this.pan = new StereoPannerNode(ctx, { pan });
    this.filter.connect(this.amp).connect(this.pan).connect(out.dry);
    this.pan.connect(new GainNode(ctx, { gain: sound.verb })).connect(out.verb);
    if (sound.echo) this.pan.connect(new GainNode(ctx, { gain: sound.echo })).connect(out.echo);
    if (sound.vibrato) {
      const { rate, after } = sound.vibrato;
      const osc = new OscillatorNode(ctx, { frequency: rate * (0.95 + Math.random() * 0.1) });
      const depth = new GainNode(ctx, { gain: 0 });
      depth.gain.setTargetAtTime(1, t + after, 0.35);
      osc.connect(depth);
      osc.start(t);
      this.sway = { osc, depth };
    }
    this.now = this.strike(f, f, t, sound.attack, 1);
  }

  private cutoff(y: number) {
    const [low, high] = this.sound.cut;
    return low * (high / low) ** y * this.tint;
  }
  /** A bow or a breath is all loudness; a key or a string has it from how hard it was struck. */
  private loud(y: number) {
    return this.sound.swell ? 0.4 + 0.6 * y : force(STRING, y);
  }

  /** Starts a note, which may come sliding from another pitch. */
  private strike(from: number, f: number, t: number, attack: number, strength: number): Sounding {
    const { ctx, sound } = this;
    if (sound.strike) {
      strength *= vary(0.05);
      from = f *= 2 ** ((Math.random() * 4 - 2) / 1200);
    }
    const note = this.sampler.near(sound.sample!, f)!;
    const rate = f / note.f;
    const source = new AudioBufferSourceNode(ctx, { buffer: note.buffer, loop: note.loop, playbackRate: from / note.f });
    if (from !== f) {
      source.playbackRate.setValueAtTime(from / note.f, t);
      source.playbackRate.setTargetAtTime(rate, t, sound.glide / 2);
    }
    if (this.sway) this.sway.depth.connect(new GainNode(ctx, { gain: rate * sound.vibrato!.cents * 0.000578 })).connect(source.playbackRate);
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(this.level * strength, t + attack);
    source.connect(gain).connect(this.filter);
    // Held notes start anywhere in their round, so that no two are the same.
    source.start(t, note.loop ? Math.random() * note.buffer.duration : 0);
    this.count++;
    const sounding: Sounding = { source, gain, note, planned: t + attack };
    source.onended = () => {
      gain.disconnect();
      this.ringing = this.ringing.filter((s) => s !== sounding);
      this.count--;
      this.tidy();
    };
    return sounding;
  }

  private damp(s: Sounding, t: number, release: number) {
    this.fade(s, t, release);
    this.ringing.push(s);
    // A long slide over the strings would pile up tails that nobody can tell apart.
    if (this.ringing.length > MOST_RINGING) this.fade(this.ringing.shift()!, t, 0.1);
  }
  private fade({ source, gain, planned }: Sounding, t: number, release: number) {
    const at = Math.max(t, planned);
    gain.gain.setTargetAtTime(0, at, release / 4);
    // By then it is far too faint to hear, and every tail costs work.
    source.stop(at + release * 1.5 + 0.05);
  }

  move(t: number, y: number, pan: number, freqs?: number[]) {
    if (this.ended) return;
    if (freqs && this.sound.strike) this.tint = vary(0.08);
    this.filter.frequency.setTargetAtTime(this.cutoff(y), t, 0.04);
    this.pan.pan.setTargetAtTime(pan, t, 0.05);
    this.amp.gain.setTargetAtTime(this.loud(y), t, 0.05);
    if (!freqs) return;
    const { sound, now } = this;
    const [f] = freqs;
    const from = this.f;
    this.f = f;
    if (sound.strike) {
      this.damp(now, t, sound.release);
      // A quick run is light, a slow one gives each note its weight.
      const strength = 0.55 + 0.4 * Math.min((t - this.struck) / 0.3, 1);
      this.struck = t;
      this.now = this.strike(f, f, t, sound.attack, strength);
      return;
    }
    now.source.playbackRate.setTargetAtTime(f / now.note.f, t, sound.glide / 2);
    if (this.sampler.near(sound.sample!, f) === now.note) return;
    // Far from its own pitch a note turns into a cartoon: the next one takes over on the way.
    this.damp(now, t, 0.2);
    this.now = this.strike(from, f, t, 0.06, 1);
  }

  end(t: number) {
    if (this.ended) return;
    this.ended = true;
    this.damp(this.now, t, this.sound.release);
    this.sway?.osc.stop(t + this.sound.release * 2 + 0.3);
    this.tidy();
  }
  private tidy() {
    if (this.ended && !this.count) this.pan.disconnect();
  }
}
