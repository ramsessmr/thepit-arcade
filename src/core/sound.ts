/**
 * Acoustic & tactile Web Audio synthesizer.
 * Uses filtered noise transients and warm sine harmonics (woodblock, felt,
 * card-slide, and soft Rhodes chimes) instead of harsh robotic square/sawtooth waves.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private volume = 0.75;
  private pack: 'tactile-wood' | 'minimal-synth' | 'arcade-crisp' = 'tactile-wood';

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  public getVolume(): number {
    return this.volume;
  }

  public setPack(pack: 'tactile-wood' | 'minimal-synth' | 'arcade-crisp') {
    this.pack = pack;
  }

  public getPack() {
    return this.pack;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Soft pink-ish noise (warmer than raw white noise)
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.18) * 1.4;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private filteredNoise(
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    volume: number,
    delay = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    const v = Math.max(0.0001, volume * this.volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(v, now + Math.min(0.008, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(now);
    src.stop(now + duration + 0.02);
  }

  private warmTone(
    freq: number,
    duration: number,
    volume = 0.055,
    delay = 0,
    endFreq?: number,
    harmonicMix = 0.22
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const v = Math.max(0.0001, volume * this.volume);
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(v, now + 0.009);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    // Low-pass filter keeps everything silky and never brittle
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(2800, freq * 3.2), now);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc1.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    osc1.connect(lp);

    if (harmonicMix > 0) {
      const osc2 = ctx.createOscillator();
      const hGain = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, now);
      if (endFreq !== undefined) {
        osc2.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq * 2), now + duration);
      }
      hGain.gain.setValueAtTime(harmonicMix, now);
      hGain.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.65);
      osc2.connect(hGain);
      hGain.connect(lp);
      osc2.start(now);
      osc2.stop(now + duration + 0.03);
    }

    lp.connect(masterGain);
    masterGain.connect(ctx.destination);

    osc1.start(now);
    osc1.stop(now + duration + 0.03);
  }

  /** Soft tactile UI switch tap */
  public click() {
    if (this.pack === 'minimal-synth') {
      this.warmTone(520, 0.04, 0.032, 0, 440, 0.08);
      return;
    }
    if (this.pack === 'arcade-crisp') {
      this.warmTone(760, 0.038, 0.036, 0, 920, 0.28);
      this.filteredNoise(0.015, 'highpass', 2400, 1.4, 0.035);
      return;
    }
    this.filteredNoise(0.022, 'bandpass', 1400, 1.8, 0.055);
    this.warmTone(220, 0.035, 0.032, 0, 130, 0);
  }

  /** Warm wooden piece / bakelite tile placement clack */
  public move() {
    const jitter = 0.96 + Math.random() * 0.08;
    if (this.pack === 'minimal-synth') {
      this.warmTone(392 * jitter, 0.075, 0.042, 0, 440 * jitter, 0.12);
      return;
    }
    if (this.pack === 'arcade-crisp') {
      this.warmTone(580 * jitter, 0.05, 0.04, 0, 740 * jitter, 0.25);
      this.filteredNoise(0.02, 'bandpass', 2000, 2.0, 0.05);
      return;
    }
    this.filteredNoise(0.028, 'bandpass', 1100 * jitter, 2.2, 0.075);
    this.warmTone(290 * jitter, 0.055, 0.05, 0, 155 * jitter, 0.15);
    this.warmTone(640 * jitter, 0.028, 0.022, 0.003, 520 * jitter, 0);
  }

  /** Crisp paper card slide / tile draw swoosh */
  public card() {
    const jitter = 0.94 + Math.random() * 0.12;
    this.filteredNoise(0.068, 'bandpass', 2200 * jitter, 1.1, 0.085);
    this.warmTone(380 * jitter, 0.04, 0.018, 0.01, 260, 0);
  }

  /** Natural 3-tap wooden dice / stack-break clatter */
  public dice() {
    const taps = [
      { d: 0, f: 420, v: 0.048 },
      { d: 0.055, f: 510, v: 0.042 },
      { d: 0.115, f: 380, v: 0.055 },
    ];
    for (const t of taps) {
      this.filteredNoise(0.024, 'bandpass', 1650, 2.0, 0.065, t.d);
      this.warmTone(t.f, 0.042, t.v, t.d, t.f * 0.72, 0.12);
    }
  }

  /** Soft marimba roulette tick */
  public rollTick(step = 0) {
    const pentatonic = [329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
    const freq = pentatonic[step % pentatonic.length];
    this.warmTone(freq, 0.065, 0.036, 0, undefined, 0.18);
    this.filteredNoise(0.016, 'bandpass', 1800, 2.4, 0.03);
  }

  /** Warm Rhodes selection chime */
  public rollSelect() {
    this.warmTone(523.25, 0.26, 0.055, 0, undefined, 0.25);
    this.warmTone(783.99, 0.34, 0.052, 0.075, undefined, 0.22);
  }

  /** Muted low wooden thud for invalid action */
  public error() {
    this.warmTone(155, 0.095, 0.055, 0, 105, 0.05);
    this.filteredNoise(0.035, 'lowpass', 480, 1.0, 0.04);
  }

  /** Airy warm major-9th acoustic chime */
  public win() {
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
    notes.forEach((n, idx) => {
      this.warmTone(n, 0.42, 0.048, idx * 0.075, undefined, 0.24);
    });
  }

  /** Calm muted two-note soft resolve */
  public lose() {
    this.warmTone(329.63, 0.28, 0.045, 0, undefined, 0.14);
    this.warmTone(261.63, 0.42, 0.045, 0.14, undefined, 0.12);
  }

  /** Gentle neutral bell */
  public draw() {
    this.warmTone(392.0, 0.24, 0.045, 0, undefined, 0.18);
    this.warmTone(440.0, 0.3, 0.045, 0.11, undefined, 0.18);
  }
}

export const sound = new SoundEngine();
