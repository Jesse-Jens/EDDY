export interface TimingPoint {
  t: number;  // seconds
  amp: number; // 0.0-1.0
}

export class LipSyncController {
  private timing: TimingPoint[] = [];
  private audioContext: AudioContext | null = null;
  private startTime = 0;
  private animFrame = 0;
  private onAmp: (amp: number) => void;
  private isPlaying = false;

  constructor(onAmp: (amp: number) => void) {
    this.onAmp = onAmp;
  }

  async playWithSync(
    wavBase64: string,
    timing: TimingPoint[],
  ): Promise<void> {
    this.stop();
    this.timing = timing;

    if (!wavBase64) {
      this.simulateFromTiming(timing);
      return;
    }

    if (!this.audioContext || this.audioContext.state === 'closed') {
      this.audioContext = new AudioContext();
    }

    const binary = atob(wavBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    let audioBuffer: AudioBuffer;
    try {
      audioBuffer = await this.audioContext.decodeAudioData(bytes.buffer.slice(0));
    } catch (e) {
      console.error('Audio decode fout:', e);
      this.simulateFromTiming(timing);
      return;
    }

    const source = this.audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.audioContext.destination);

    this.isPlaying = true;
    this.startTime = performance.now();

    // Start rAF loop for smooth timing interpolation
    const tick = () => {
      if (!this.isPlaying) return;

      const elapsed = (performance.now() - this.startTime) / 1000;
      const amp = this.interpolateAmp(elapsed);
      this.onAmp(amp);

      this.animFrame = requestAnimationFrame(tick);
    };

    this.animFrame = requestAnimationFrame(tick);

    return new Promise<void>((resolve) => {
      source.onended = () => {
        this.stop();
        resolve();
      };
      source.start();
    });
  }

  private interpolateAmp(elapsed: number): number {
    if (this.timing.length === 0) return 0;

    // Find surrounding timing points
    let prev = this.timing[0];
    let next = this.timing[0];

    for (let i = 0; i < this.timing.length; i++) {
      if (this.timing[i].t <= elapsed) {
        prev = this.timing[i];
        next = this.timing[i + 1] || prev;
      } else {
        next = this.timing[i];
        break;
      }
    }

    if (elapsed >= (this.timing[this.timing.length - 1]?.t ?? 0)) {
      return 0;
    }

    // Linear interpolation
    const dt = next.t - prev.t;
    if (dt <= 0) return prev.amp;

    const frac = (elapsed - prev.t) / dt;
    const smoothFrac = frac * frac * (3 - 2 * frac); // smoothstep
    return prev.amp + (next.amp - prev.amp) * smoothFrac;
  }

  private simulateFromTiming(timing: TimingPoint[]) {
    this.isPlaying = true;
    this.startTime = performance.now();

    const tick = () => {
      if (!this.isPlaying) return;

      const elapsed = (performance.now() - this.startTime) / 1000;
      const lastT = timing[timing.length - 1]?.t ?? 0;

      if (elapsed > lastT + 0.1) {
        this.stop();
        return;
      }

      const amp = this.interpolateAmp(elapsed);
      this.onAmp(amp);
      this.animFrame = requestAnimationFrame(tick);
    };

    this.timing = timing;
    this.animFrame = requestAnimationFrame(tick);
  }

  stop() {
    this.isPlaying = false;
    cancelAnimationFrame(this.animFrame);
    this.onAmp(0);
  }

  destroy() {
    this.stop();
    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
    }
  }
}
