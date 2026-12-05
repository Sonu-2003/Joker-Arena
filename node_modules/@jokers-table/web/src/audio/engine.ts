type AudioSettings = {
  masterDb: number;
  musicDb: number;
  effectsDb: number;
  voiceDb: number;
  muted: boolean;
  roomTone: boolean;
};

const DEFAULT_SETTINGS: AudioSettings = {
  masterDb: -3,
  musicDb: -18,
  effectsDb: -9,
  voiceDb: -6,
  muted: false,
  roomTone: false,
};

function dbToGain(db: number): number {
  if (db <= -60) return 0;
  return 10 ** (db / 20);
}

class TableAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private effects: GainNode | null = null;
  private voice: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private roomToneNodes: { source: AudioBufferSourceNode; drone: OscillatorNode } | null = null;
  private settings: AudioSettings = DEFAULT_SETTINGS;
  private unlocked = false;

  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => undefined);
    }
    this.unlocked = true;
    this.applySettings();
  }

  configure(settings: AudioSettings): void {
    this.settings = settings;
    if (this.ctx) {
      this.applySettings();
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    try {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      const music = ctx.createGain();
      const effects = ctx.createGain();
      const voice = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();

      compressor.threshold.value = -18;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.01;
      compressor.release.value = 0.25;

      music.connect(master);
      effects.connect(master);
      voice.connect(master);
      master.connect(compressor);
      compressor.connect(ctx.destination);

      this.ctx = ctx;
      this.master = master;
      this.music = music;
      this.effects = effects;
      this.voice = voice;
      this.noise = this.createNoiseBuffer(ctx);
      this.applySettings();
      return ctx;
    } catch {
      return null;
    }
  }

  private applySettings(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.music || !this.effects || !this.voice) return;

    const now = ctx.currentTime;
    const masterGain = this.settings.muted ? 0 : dbToGain(this.settings.masterDb);
    this.master.gain.setTargetAtTime(masterGain, now, 0.04);
    this.music.gain.setTargetAtTime(dbToGain(this.settings.musicDb), now, 0.04);
    this.effects.gain.setTargetAtTime(dbToGain(this.settings.effectsDb), now, 0.04);
    this.voice.gain.setTargetAtTime(dbToGain(this.settings.voiceDb), now, 0.04);

    if (this.settings.roomTone && this.unlocked) {
      this.startRoomTone();
    } else {
      this.stopRoomTone();
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.6), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;

    for (let i = 0; i < data.length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }

    return buffer;
  }

  private playNoise(
    duration: number,
    gain: number,
    filterType: BiquadFilterType,
    frequency: number,
    q = 0.7,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.effects || !this.noise) return;

    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const envelope = ctx.createGain();
    const now = ctx.currentTime;

    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(this.effects);
    source.start(now);
    source.stop(now + duration + 0.02);
  }

  private playTone(
    frequency: number,
    duration: number,
    gain: number,
    type: OscillatorType = 'sine',
    endFrequency?: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.effects) return;

    const osc = ctx.createOscillator();
    const envelope = ctx.createGain();
    const now = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);
    if (endFrequency) {
      osc.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
    }
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(envelope);
    envelope.connect(this.effects);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  select(): void {
    this.playTone(720, 0.055, 0.022, 'sine');
    this.playNoise(0.035, 0.012, 'highpass', 2400);
  }

  card(): void {
    this.playNoise(0.055, 0.045, 'bandpass', 1400, 0.8);
  }

  draw(): void {
    this.playNoise(0.14, 0.05, 'bandpass', 900, 0.6);
    this.playTone(190, 0.09, 0.018, 'triangle', 150);
  }

  discard(): void {
    this.playNoise(0.08, 0.055, 'bandpass', 1100, 0.7);
    this.playTone(120, 0.11, 0.028, 'triangle', 90);
  }

  reveal(): void {
    this.playTone(55, 1.6, 0.028, 'sine', 48);
    this.playTone(110, 1.2, 0.012, 'triangle');
    this.playNoise(1.4, 0.018, 'highpass', 2800);
  }

  testTone(): void {
    this.playTone(440, 0.5, 0.05, 'sine');
    this.playTone(660, 0.7, 0.025, 'sine');
  }

  private startRoomTone(): void {
    const ctx = this.ctx;
    if (!ctx || !this.music || !this.noise || this.roomToneNodes) return;

    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    filter.Q.value = 0.4;
    const bed = ctx.createGain();
    bed.gain.value = 0.02;

    const drone = ctx.createOscillator();
    drone.type = 'sine';
    drone.frequency.value = 55;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.008;

    source.connect(filter);
    filter.connect(bed);
    bed.connect(this.music);
    drone.connect(droneGain);
    droneGain.connect(this.music);

    source.start();
    drone.start();
    this.roomToneNodes = { source, drone };
  }

  private stopRoomTone(): void {
    if (!this.roomToneNodes) return;
    try {
      this.roomToneNodes.source.stop();
      this.roomToneNodes.drone.stop();
    } catch {
      // Already stopped.
    }
    this.roomToneNodes = null;
  }
}

export const tableAudio = new TableAudio();
