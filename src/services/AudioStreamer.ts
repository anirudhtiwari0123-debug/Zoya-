/**
 * Captures microphone audio via Web Audio API and streams 16kHz mono PCM16 base64 chunks.
 * Automatically resamples if the device AudioContext runs at a rate other than 16kHz.
 */
const TARGET_SAMPLE_RATE = 16000;

function floatToPcm16Base64(floatSamples: Float32Array, sourceRate: number): string {
  let samples = floatSamples;

  if (sourceRate !== TARGET_SAMPLE_RATE) {
    const ratio = sourceRate / TARGET_SAMPLE_RATE;
    const newLength = Math.max(1, Math.round(floatSamples.length / ratio));
    const resampled = new Float32Array(newLength);
    for (let i = 0; i < newLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(floatSamples.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        sum += floatSamples[j];
        count++;
      }
      resampled[i] = count > 0 ? sum / count : floatSamples[Math.min(start, floatSamples.length - 1)];
    }
    samples = resampled;
  }

  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sum / Math.max(1, samples.length)) * 3.2);
}

export interface AudioStreamerCallbacks {
  onAudioChunk: (pcm16Base64: string) => void;
  onPcmSamples?: (samples: Float32Array, sampleRate: number) => void;
  onLevel?: (level: number) => void;
  onError?: (error: Error) => void;
}

export class AudioStreamer {
  private audioCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sinkGain: GainNode | null = null;
  private muted = false;
  private running = false;

  async start(callbacks: AudioStreamerCallbacks): Promise<void> {
    if (this.running) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Microphone access is not supported in this browser.");
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: TARGET_SAMPLE_RATE,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Microphone permission was denied. Please allow mic access to speak with Zoya."
          : err instanceof DOMException && err.name === "NotFoundError"
            ? "No microphone device was found."
            : "Could not access the microphone.";
      throw new Error(msg);
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    try {
      this.audioCtx = new AudioCtx({ sampleRate: TARGET_SAMPLE_RATE });
    } catch {
      this.audioCtx = new AudioCtx();
    }

    if (this.audioCtx.state === "suspended") {
      await this.audioCtx.resume().catch(() => {});
    }

    this.source = this.audioCtx.createMediaStreamSource(this.stream);
    // Use 4096 buffer for reliable cross-browser/Android capture without dropouts
    this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);
    this.sinkGain = this.audioCtx.createGain();
    this.sinkGain.gain.value = 0; // Mute mic monitor feedback

    this.processor.onaudioprocess = (event) => {
      if (!this.running || this.muted || !this.audioCtx) {
        callbacks.onLevel?.(0);
        return;
      }
      const channelData = event.inputBuffer.getChannelData(0);
      const rms = computeRms(channelData);
      callbacks.onLevel?.(rms);
      if (callbacks.onPcmSamples) {
        callbacks.onPcmSamples(channelData.slice(), this.audioCtx.sampleRate);
      }
      const base64 = floatToPcm16Base64(channelData, this.audioCtx.sampleRate);
      callbacks.onAudioChunk(base64);
    };

    this.source.connect(this.processor);
    this.processor.connect(this.sinkGain);
    this.sinkGain.connect(this.audioCtx.destination);
    this.running = true;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.stream) {
      for (const track of this.stream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  stop() {
    this.running = false;
    if (this.processor) {
      this.processor.onaudioprocess = null;
      try {
        this.processor.disconnect();
      } catch {
        // ignore
      }
      this.processor = null;
    }
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // ignore
      }
      this.source = null;
    }
    if (this.sinkGain) {
      try {
        this.sinkGain.disconnect();
      } catch {
        // ignore
      }
      this.sinkGain = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.stream = null;
    }
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // ignore
      }
      this.audioCtx = null;
    }
  }
}
