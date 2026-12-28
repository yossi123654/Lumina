/** Turns the audio clock into beats and back, and keeps its place when the tempo changes. */
export class Transport {
  private beat = 0;
  private time = 0;
  bpm: number;

  constructor(bpm: number) {
    this.bpm = bpm;
  }

  start(time: number) {
    this.beat = 0;
    this.time = time;
  }

  beatAt(time: number) {
    return this.beat + ((time - this.time) * this.bpm) / 60;
  }

  timeAt(beat: number) {
    return this.time + ((beat - this.beat) * 60) / this.bpm;
  }

  /** From this beat on, a new tempo. */
  setBpm(bpm: number, beat: number) {
    this.time = this.timeAt(beat);
    this.beat = beat;
    this.bpm = bpm;
  }
}
