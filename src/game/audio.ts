import type { VehicleClass, WeaponId } from './types';

export class AfterhoursAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous nodes
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private oceanGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  private volume = 0.7;
  private musicEnabled = true;
  private muted = false;
  private musicTimer = 0;
  private chordStep = 0;

  public unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;

    this.ctx = new AC();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Reusable 2-second pink-ish noise buffer
    const len = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      data[i] = (b0 + b1 + white * 0.18) * 0.5;
    }

    // Engine Synth
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;

    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.value = 28;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc.connect(this.engineFilter);
    this.engineSubOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc.start();
    this.engineSubOsc.start();

    // Ambient Ocean Surf Loop
    const oceanSrc = this.ctx.createBufferSource();
    oceanSrc.buffer = this.noiseBuffer;
    oceanSrc.loop = true;
    const oceanFilter = this.ctx.createBiquadFilter();
    oceanFilter.type = 'lowpass';
    oceanFilter.frequency.value = 420;
    this.oceanGain = this.ctx.createGain();
    this.oceanGain.gain.value = 0.02;
    oceanSrc.connect(oceanFilter);
    oceanFilter.connect(this.oceanGain);
    this.oceanGain.connect(this.masterGain);
    oceanSrc.start();

    // Rainstorm Loop
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1800;
    rainFilter.Q.value = 0.7;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    rainSrc.start();

    // Police Siren Osc
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'triangle';
    this.sirenOsc.frequency.value = 620;
    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc.connect(this.sirenGain);
    this.sirenGain.connect(this.masterGain);
    this.sirenOsc.start();
  }

  public setConfig(volume: number, musicEnabled: boolean, muted = false) {
    this.volume = volume;
    this.musicEnabled = musicEnabled;
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : volume, this.ctx.currentTime, 0.05);
    }
  }

  public update(
    dt: number,
    time: number,
    inVehicle: boolean,
    vehicleClass: VehicleClass | null,
    speedAbs: number,
    distToOcean: number,
    rainAmount: number,
    nearestPoliceDist: number,
    isPlaying: boolean
  ) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Engine RPM synthesis
    if (this.engineGain && this.engineOsc && this.engineSubOsc && this.engineFilter) {
      if (inVehicle && isPlaying) {
        const baseFreq =
          vehicleClass === 'yacht'
            ? 36
            : vehicleClass === 'muscle' || vehicleClass === 'pickup'
            ? 42
            : vehicleClass === 'motorcycle'
            ? 74
            : 54;
        const gearCycle = vehicleClass === 'yacht' ? 0 : (speedAbs % 14) / 14;
        const rpmFreq = baseFreq + speedAbs * (vehicleClass === 'yacht' ? 1.5 : 2.1) + gearCycle * 22;
        this.engineOsc.frequency.setTargetAtTime(rpmFreq, now, 0.06);
        this.engineSubOsc.frequency.setTargetAtTime(rpmFreq * 0.5, now, 0.06);
        this.engineFilter.frequency.setTargetAtTime(
          (vehicleClass === 'yacht' ? 180 : 220) + speedAbs * 16,
          now,
          0.08
        );
        this.engineGain.gain.setTargetAtTime(0.065 + Math.min(speedAbs / 50, 1) * 0.07, now, 0.08);
      } else {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }

    // Ocean waves near beach (x ~ -85)
    if (this.oceanGain) {
      const prox = Math.max(0, 1 - distToOcean / 110);
      const waveSwell = 0.55 + Math.sin(time * 0.65) * 0.45;
      this.oceanGain.gain.setTargetAtTime(prox * waveSwell * 0.09, now, 0.12);
    }

    // Rainstorm audio
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(rainAmount * 0.11, now, 0.15);
    }

    // Police Siren Wail
    if (this.sirenGain && this.sirenOsc) {
      if (nearestPoliceDist < 120 && isPlaying) {
        const sirenVol = Math.max(0, 1 - nearestPoliceDist / 120) * 0.06;
        const wail = 660 + Math.sin(time * 4.5) * 190;
        this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.04);
        this.sirenGain.gain.setTargetAtTime(sirenVol, now, 0.08);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.1);
      }
    }

    // Warm Sunset / Midnight Rhodes & Analog Synth Ambient Music
    if (this.musicEnabled && !this.muted && isPlaying) {
      this.musicTimer += dt;
      if (this.musicTimer >= 4.0) {
        this.musicTimer = 0;
        this.playAmbientChord();
      }
    }
  }

  private playAmbientChord() {
    if (!this.ctx || !this.masterGain) return;
    const progressions = [
      [146.83, 220.0, 261.63, 329.63], // Dm9
      [130.81, 196.0, 246.94, 293.66], // Cmaj9
      [116.54, 174.61, 220.0, 261.63], // Bbmaj9
      [110.0, 164.81, 196.0, 246.94],  // Am9
    ];
    const chord = progressions[this.chordStep % progressions.length];
    this.chordStep++;
    const now = this.ctx.currentTime;

    for (const freq of chord) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      filter.type = 'lowpass';
      filter.frequency.value = 820;

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.016, now + 0.6);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.9);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 4.0);
    }
  }

  public playFootstep(onSand: boolean) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = onSand ? 750 : 320;
    filter.Q.value = onSand ? 0.9 : 1.4;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(onSand ? 0.045 : 0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 0.8, 0.09);
  }

  public playGunshot(weapon: WeaponId) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value =
      weapon === 'shotgun' ? 1400 : weapon === 'revolver' ? 1700 : weapon === 'rifle' ? 2600 : 2100;
    const gain = this.ctx.createGain();
    const dur = weapon === 'shotgun' ? 0.28 : weapon === 'revolver' ? 0.24 : 0.13;
    const peak = weapon === 'shotgun' ? 0.28 : weapon === 'revolver' ? 0.24 : 0.16;

    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 0.5, dur + 0.02);

    // Punchy low-end transient
    const punch = this.ctx.createOscillator();
    const pGain = this.ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(weapon === 'shotgun' ? 130 : 185, now);
    punch.frequency.exponentialRampToValueAtTime(38, now + 0.09);
    pGain.gain.setValueAtTime(0.18, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    punch.connect(pGain);
    pGain.connect(this.masterGain);
    punch.start(now);
    punch.stop(now + 0.11);
  }

  public playReload() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (const [offset, freq] of [
      [0, 520],
      [0.35, 760],
    ]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.04, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.045);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.05);
    }
  }

  public playCollision(strength: number) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(0.28, strength * 0.012);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, 0.1, 0.25);
  }

  public playChime() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (const [i, freq] of [523.25, 659.25, 783.99].entries()) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.06, now + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.35);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.36);
    }
  }

  public dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
