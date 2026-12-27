/**
 * Gentle, natural Web Audio synthesizer for ThePit.
 * Uses a quadratic master gain curve (much softer default loudness) and warm,
 * heavily low-pass filtered acoustic transients (felt, soft wood, quiet chimes).
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private volume = 0.6;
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

  /** Smooth quadratic perceptual gain so 50-75% is genuinely gentle & never harsh */
  private scaled(baseVol: number): number {
    const curve = this.volume * this.volume * 0.34;
    return Math.max(0.0001, baseVol * curve);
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
    // Warm brown/pink noise — very soft, zero high-frequency hiss
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.996 * b0 + white * 0.025;
      b1 = 0.982 * b1 + white * 0.028;
      b2 = 0.94 * b2 + white * 0.04;
      data[i] = (b0 + b1 + b2) * 1.1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private filteredNoise(
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    baseVol: number,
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
    const v = this.scaled(baseVol);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(v, now + Math.min(0.01, duration * 0.3));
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
    baseVol = 0.05,
    delay = 0,
    endFreq?: number,
    harmonicMix = 0.12
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const v = this.scaled(baseVol);
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(v, now + 0.014);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(1800, freq * 2.4), now);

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
      hGain.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.55);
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

  /** Feather-soft tactile UI tap for lobby & buttons */
  public click() {
    if (this.pack === 'minimal-synth') {
      this.warmTone(380, 0.038, 0.045, 0, 320, 0.04);
      return;
    }
    if (this.pack === 'arcade-crisp') {
      this.warmTone(560, 0.032, 0.042, 0, 640, 0.14);
      return;
    }
    this.filteredNoise(0.02, 'lowpass', 950, 0.9, 0.09);
    this.warmTone(175, 0.03, 0.045, 0, 115, 0);
  }

  /** Subtle tab switch / navigation tick */
  public tab() {
    this.filteredNoise(0.024, 'bandpass', 780, 1.2, 0.075);
    this.warmTone(240, 0.035, 0.03, 0, 195, 0);
  }

  /** Natural warm piece / bakelite tile placement */
  public move() {
    const jitter = 0.96 + Math.random() * 0.08;
    if (this.pack === 'minimal-synth') {
      this.warmTone(330 * jitter, 0.07, 0.055, 0, 360 * jitter, 0.08);
      return;
    }
    if (this.pack === 'arcade-crisp') {
      this.warmTone(480 * jitter, 0.045, 0.05, 0, 580 * jitter, 0.16);
      return;
    }
    this.filteredNoise(0.028, 'bandpass', 820 * jitter, 1.6, 0.11);
    this.warmTone(225 * jitter, 0.052, 0.07, 0, 130 * jitter, 0.08);
  }

  /** Soft felt card slide / tile draw */
  public card() {
    const jitter = 0.95 + Math.random() * 0.1;
    this.filteredNoise(0.06, 'bandpass', 1450 * jitter, 0.9, 0.1);
    this.warmTone(290 * jitter, 0.035, 0.022, 0.008, 210, 0);
  }

  /** Soft wooden dice / tile rattle */
  public dice() {
    const taps = [
      { d: 0, f: 310, v: 0.06 },
      { d: 0.06, f: 370, v: 0.052 },
      { d: 0.125, f: 285, v: 0.065 },
    ];
    for (const t of taps) {
      this.filteredNoise(0.022, 'bandpass', 1100, 1.5, 0.085, t.d);
      this.warmTone(t.f, 0.038, t.v, t.d, t.f * 0.72, 0.06);
    }
  }

  /** Quiet muffled wooden reel notch tick (lobby spin) */
  public rollTick(step = 0) {
    const jitter = 0.94 + (step % 4) * 0.03;
    this.filteredNoise(0.018, 'bandpass', 900 * jitter, 1.8, 0.08);
    this.warmTone(210 * jitter, 0.032, 0.042, 0, 150, 0.04);
  }

  /** Warm gentle selection chime */
  public rollSelect() {
    this.warmTone(392.0, 0.24, 0.065, 0, undefined, 0.14);
    this.warmTone(523.25, 0.32, 0.06, 0.07, undefined, 0.12);
  }

  /** Soft dull wooden thud for invalid action */
  public error() {
    this.warmTone(135, 0.085, 0.065, 0, 95, 0);
    this.filteredNoise(0.03, 'lowpass', 380, 0.8, 0.055);
  }

  /** Airy, quiet acoustic major-9th win chord */
  public win() {
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => {
      this.warmTone(n, 0.42, 0.055, idx * 0.085, undefined, 0.14);
    });
  }

  /** Calm soft muted resolve on defeat */
  public lose() {
    this.warmTone(293.66, 0.26, 0.052, 0, undefined, 0.08);
    this.warmTone(220.0, 0.42, 0.052, 0.14, undefined, 0.06);
  }

  /** Gentle neutral bell on draw */
  public draw() {
    this.warmTone(329.63, 0.22, 0.05, 0, undefined, 0.1);
    this.warmTone(392.0, 0.28, 0.05, 0.11, undefined, 0.1);
  }
}

export const sound = new SoundEngine();
