/**
 * Synthétiseur Web Audio procédural pour le grondement des moteurs-fusées,
 * la séparation d'étage et la sirène d'arrivée à destination.
 */
export type ArrivalSirenKind = 'soi' | 'orbit' | 'landing';

export class SpaceAudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private enabled = true;
  private activeSirenNodes: Array<{ osc: OscillatorNode; stopAt: number }> = [];
  private activeSirenMaster: GainNode | null = null;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public unlockFromGesture(): void {
    if (!this.enabled) return;
    if (!this.ctx) {
      this.init();
    }
    if (this.ctx && this.masterGain) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.masterGain.gain.setTargetAtTime(0.28, this.ctx.currentTime, 0.05);
    }
  }

  public setEnabled(enable: boolean): boolean {
    this.enabled = enable;
    if (enable && !this.ctx) {
      this.init();
    }
    if (!enable) {
      this.stopArrivalSiren();
    }
    if (this.ctx && this.masterGain) {
      if (enable && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.masterGain.gain.setTargetAtTime(enable ? 0.28 : 0, this.ctx.currentTime, 0.08);
    }
    return this.enabled;
  }

  private init(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 3.2;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.enabled ? 0.28 : 0;

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(masterGain);
    masterGain.connect(ctx.destination);
    noise.start();

    this.ctx = ctx;
    this.filter = filter;
    this.noiseGain = noiseGain;
    this.masterGain = masterGain;
  }

  public update(throttle: number, pressureRatio: number, timeWarp: number): void {
    if (!this.ctx || !this.noiseGain || !this.filter || !this.enabled) return;
    const now = this.ctx.currentTime;
    if (timeWarp > 1 || throttle < 0.01) {
      this.noiseGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const atmoCoupling = 0.22 + 0.78 * pressureRatio;
    this.filter.frequency.setTargetAtTime(110 + throttle * 480 * atmoCoupling, now, 0.05);
    this.noiseGain.gain.setTargetAtTime(throttle * 0.65 * atmoCoupling, now, 0.06);
  }

  public playStageSeparation(): void {
    if (!this.enabled) return;
    this.unlockFromGesture();
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    const now = this.ctx.currentTime;
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.25);
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /**
   * Joue une sirène de cockpit claire lors de l'arrivée vers une planète cible.
   */
  public playArrivalSiren(kind: ArrivalSirenKind = 'orbit'): void {
    if (!this.enabled) return;
    this.unlockFromGesture();
    if (!this.ctx || !this.masterGain) return;

    this.stopArrivalSiren();

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const sirenFilter = ctx.createBiquadFilter();
    sirenFilter.type = 'lowpass';
    sirenFilter.frequency.value = 1800;

    const sirenGain = ctx.createGain();
    sirenGain.gain.setValueAtTime(0.001, now);

    sirenFilter.connect(sirenGain);
    sirenGain.connect(this.masterGain);
    this.activeSirenMaster = sirenGain;

    const oscMain = ctx.createOscillator();
    const oscHarmonic = ctx.createOscillator();
    oscMain.type = 'sawtooth';
    oscHarmonic.type = 'triangle';

    const cycles = kind === 'soi' ? 3 : 4;
    const cycleDur = kind === 'soi' ? 0.85 : 0.72;
    const totalDur = cycles * cycleDur + 0.2;
    const lowFreq = kind === 'soi' ? 490 : kind === 'orbit' ? 580 : 540;
    const highFreq = kind === 'soi' ? 860 : kind === 'orbit' ? 980 : 1040;

    for (let i = 0; i < cycles; i++) {
      const t0 = now + i * cycleDur;
      const tMid = t0 + cycleDur * 0.48;
      const tEnd = t0 + cycleDur * 0.94;

      oscMain.frequency.setValueAtTime(lowFreq, t0);
      oscMain.frequency.exponentialRampToValueAtTime(highFreq, tMid);
      oscMain.frequency.exponentialRampToValueAtTime(lowFreq * 1.05, tEnd);

      oscHarmonic.frequency.setValueAtTime(lowFreq * 1.5, t0);
      oscHarmonic.frequency.exponentialRampToValueAtTime(highFreq * 1.5, tMid);
      oscHarmonic.frequency.exponentialRampToValueAtTime(lowFreq * 1.5, tEnd);

      sirenGain.gain.setValueAtTime(0.02, t0);
      sirenGain.gain.linearRampToValueAtTime(0.45, t0 + 0.08);
      sirenGain.gain.setValueAtTime(0.42, tEnd - 0.1);
      sirenGain.gain.linearRampToValueAtTime(0.03, tEnd);
    }

    sirenGain.gain.linearRampToValueAtTime(0.0001, now + totalDur);

    oscMain.connect(sirenFilter);
    oscHarmonic.connect(sirenFilter);

    oscMain.start(now);
    oscHarmonic.start(now);
    oscMain.stop(now + totalDur + 0.05);
    oscHarmonic.stop(now + totalDur + 0.05);

    this.activeSirenNodes = [
      { osc: oscMain, stopAt: now + totalDur + 0.05 },
      { osc: oscHarmonic, stopAt: now + totalDur + 0.05 },
    ];
  }

  public stopArrivalSiren(): void {
    if (!this.ctx) {
      this.activeSirenNodes = [];
      this.activeSirenMaster = null;
      return;
    }
    const now = this.ctx.currentTime;
    if (this.activeSirenMaster) {
      try {
        this.activeSirenMaster.gain.cancelScheduledValues(now);
        this.activeSirenMaster.gain.setTargetAtTime(0.0001, now, 0.03);
      } catch {
        // Ignore stopped node errors
      }
      this.activeSirenMaster = null;
    }
    for (const item of this.activeSirenNodes) {
      try {
        item.osc.stop(now + 0.05);
      } catch {
        // Already stopped
      }
    }
    this.activeSirenNodes = [];
  }

  public dispose(): void {
    this.stopArrivalSiren();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
