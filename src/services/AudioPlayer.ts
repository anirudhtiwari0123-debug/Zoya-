/**
 * Plays raw 24kHz PCM16 little-endian audio chunks from Gemini Live seamlessly
 * using precise AudioContext scheduling and instant flush on user interruption.
 */
const OUTPUT_SAMPLE_RATE = 24000;

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const floats = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    floats[i] = view.getInt16(i * 2, true) / 32768;
  }
  return floats;
}

export class AudioPlayer {
  private audioCtx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private volume = 1;
  private playbackRate = 1;
  private pitchSemitones = 0;
  private onPlaybackStateChange?: (playing: boolean) => void;

  constructor(onPlaybackStateChange?: (playing: boolean) => void) {
    this.onPlaybackStateChange = onPlaybackStateChange;
  }

  private ensureContext(): AudioContext {
    if (!this.audioCtx || this.audioCtx.state === "closed") {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      try {
        this.audioCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
      } catch {
        this.audioCtx = new AudioCtx();
      }
      this.gainNode = this.audioCtx.createGain();
      this.gainNode.gain.value = this.volume;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.78;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

      this.gainNode.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      this.nextStartTime = this.audioCtx.currentTime;
    }
    return this.audioCtx;
  }

  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.gainNode && this.audioCtx) {
      this.gainNode.gain.setTargetAtTime(this.volume, this.audioCtx.currentTime, 0.02);
    }
  }

  setVoiceStyle(speed = 1, pitchSemitones = 0) {
    this.playbackRate = Math.max(0.75, Math.min(1.35, Number.isFinite(speed) ? speed : 1));
    this.pitchSemitones = Math.max(-3, Math.min(3, Number.isFinite(pitchSemitones) ? pitchSemitones : 0));
  }

  playChunk(base64Pcm16: string) {
    if (!base64Pcm16) return;
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const samples = base64Pcm16ToFloat32(base64Pcm16);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = this.playbackRate;
    if (source.detune && this.pitchSemitones !== 0) {
      source.detune.value = this.pitchSemitones * 100;
    }
    source.connect(this.gainNode || ctx.destination);

    const now = ctx.currentTime;
    // Schedule tightly ahead to avoid gaps while keeping latency low
    if (this.nextStartTime < now + 0.02) {
      this.nextStartTime = now + 0.04;
    }

    const wasEmpty = this.activeSources.size === 0;
    this.activeSources.add(source);
    if (wasEmpty) {
      this.onPlaybackStateChange?.(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.onPlaybackStateChange?.(false);
      }
    };

    try {
      source.start(this.nextStartTime);
      this.nextStartTime += buffer.duration / this.playbackRate;
    } catch {
      this.activeSources.delete(source);
    }
  }

  getLevel(): number {
    if (!this.analyser || !this.freqData || this.activeSources.size === 0) return 0;
    this.analyser.getByteFrequencyData(this.freqData as Uint8Array<ArrayBuffer>);
    let sum = 0;
    for (let i = 0; i < this.freqData.length; i++) {
      sum += this.freqData[i];
    }
    return Math.min(1, (sum / (this.freqData.length * 255)) * 2.2);
  }

  getFrequencyBins(count = 24): number[] {
    if (!this.analyser || !this.freqData || this.activeSources.size === 0) {
      return new Array(count).fill(0);
    }
    this.analyser.getByteFrequencyData(this.freqData as Uint8Array<ArrayBuffer>);
    const out: number[] = [];
    const step = Math.max(1, Math.floor(this.freqData.length / count));
    for (let i = 0; i < count; i++) {
      const idx = Math.min(this.freqData.length - 1, i * step);
      out.push(this.freqData[idx] / 255);
    }
    return out;
  }

  isPlaying(): boolean {
    return this.activeSources.size > 0;
  }

  interrupt() {
    for (const source of this.activeSources) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // ignore already-stopped sources
      }
    }
    this.activeSources.clear();
    if (this.audioCtx) {
      this.nextStartTime = this.audioCtx.currentTime;
    }
    this.onPlaybackStateChange?.(false);
  }

  dispose() {
    this.interrupt();
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // ignore
      }
      this.audioCtx = null;
    }
    this.gainNode = null;
    this.analyser = null;
    this.freqData = null;
  }
}
