const SAMPLE_RATE = 16000;
const CHUNK_INTERVAL_MS = 100;

export class MicrophoneStream {
  private stream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private context: AudioContext | null = null;
  private onChunk: ((chunk: ArrayBuffer) => void) | null = null;
  public isStreaming = false;

  async start(onChunk: (chunk: ArrayBuffer) => void): Promise<boolean> {
    this.onChunk = onChunk;

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: SAMPLE_RATE,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (e) {
      console.error('Microfoon toegang geweigerd:', e);
      return false;
    }

    this.context = new AudioContext({ sampleRate: SAMPLE_RATE });
    const source = this.context.createMediaStreamSource(this.stream);

    // ScriptProcessorNode: 4096 samples per buffer at 16kHz ≈ 256ms chunks
    this.processor = this.context.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (event) => {
      if (!this.isStreaming || !this.onChunk) return;

      const float32 = event.inputBuffer.getChannelData(0);
      // Convert float32 [-1,1] to int16 PCM
      const int16 = new Int16Array(float32.length);
      for (let i = 0; i < float32.length; i++) {
        const s = Math.max(-1, Math.min(1, float32[i]));
        int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      this.onChunk(int16.buffer);
    };

    source.connect(this.processor);
    this.processor.connect(this.context.destination);
    this.isStreaming = true;
    return true;
  }

  stop() {
    this.isStreaming = false;
    this.processor?.disconnect();
    this.processor = null;

    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }

    if (this.context && this.context.state !== 'closed') {
      this.context.close();
      this.context = null;
    }
  }
}

export class AudioPlayer {
  private context: AudioContext | null = null;

  async play(
    wavBase64: string,
    onTimingTick?: (amp: number) => void,
    timing?: { t: number; amp: number }[],
  ): Promise<void> {
    if (!wavBase64) return;

    if (!this.context || this.context.state === 'closed') {
      this.context = new AudioContext();
    }

    const binary = atob(wavBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const audioBuffer = await this.context.decodeAudioData(bytes.buffer);
    const source = this.context.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.context.destination);

    // Timing ticks for lipsync
    if (onTimingTick && timing && timing.length > 0) {
      const startTime = this.context.currentTime;
      timing.forEach((t) => {
        const delay = t.t;
        setTimeout(() => {
          onTimingTick(t.amp);
        }, delay * 1000);
      });
    }

    return new Promise((resolve) => {
      source.onended = () => {
        onTimingTick?.(0);
        resolve();
      };
      source.start();
    });
  }

  close() {
    if (this.context && this.context.state !== 'closed') {
      this.context.close();
      this.context = null;
    }
  }
}
