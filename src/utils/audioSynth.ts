/**
 * Synthétiseur audio Web Audio API 100% procédural pour le bruit des 4 rotors.
 * Aucun fichier MP3/WAV externe requis.
 */
export class RotorAudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private enabled = false;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enable: boolean): boolean {
    this.enabled = enable;
    if (enable && !this.ctx) {
      this.initContext();
    }
    if (this.ctx && this.masterGain) {
      if (enable && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(enable ? 0.14 : 0, now, 0.08);
    }
    return this.enabled;
  }

  private initContext(): void {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 1.4;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    const oscPrimary = ctx.createOscillator();
    oscPrimary.type = 'sawtooth';
    oscPrimary.frequency.value = 95;

    const oscHarmonic = ctx.createOscillator();
    oscHarmonic.type = 'triangle';
    oscHarmonic.frequency.value = 190;

    const harmonicGain = ctx.createGain();
    harmonicGain.gain.value = 0.45;

    oscPrimary.connect(filter);
    oscHarmonic.connect(harmonicGain);
    harmonicGain.connect(filter);
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    oscPrimary.start();
    oscHarmonic.start();

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.oscPrimary = oscPrimary;
    this.oscHarmonic = oscHarmonic;
    this.filter = filter;
  }

  public update(motorSpeeds: readonly [number, number, number, number], armed: boolean): void {
    if (!this.ctx || !this.oscPrimary || !this.oscHarmonic || !this.filter || !this.masterGain) {
      return;
    }
    if (!this.enabled) return;

    const avgSpeed = (motorSpeeds[0] + motorSpeeds[1] + motorSpeeds[2] + motorSpeeds[3]) * 0.25;
    const now = this.ctx.currentTime;

    if (!armed && avgSpeed < 0.02) {
      this.masterGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const baseFreq = 68 + avgSpeed * 175;
    this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.oscHarmonic.frequency.setTargetAtTime(baseFreq * 2.02, now, 0.04);
    this.filter.frequency.setTargetAtTime(220 + avgSpeed * 1150, now, 0.05);
    this.masterGain.gain.setTargetAtTime(0.03 + avgSpeed * 0.13, now, 0.06);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
