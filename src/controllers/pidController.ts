import { PidGains } from '../config/droneConfig';

/**
 * Contrôleur PID numérique avec anti-windup intégral et dérivée filtrée sur la mesure
 * (évite les pics de dérivée lors des changements brusques de consigne).
 */
export class PidController {
  public gains: PidGains;

  private integral = 0;
  private prevMeasurement = 0;
  private filteredDerivative = 0;
  private initialized = false;

  public lastP = 0;
  public lastI = 0;
  public lastD = 0;
  public lastOutput = 0;

  constructor(gains: PidGains) {
    this.gains = { ...gains };
  }

  public reset(): void {
    this.integral = 0;
    this.prevMeasurement = 0;
    this.filteredDerivative = 0;
    this.initialized = false;
    this.lastP = 0;
    this.lastI = 0;
    this.lastD = 0;
    this.lastOutput = 0;
  }

  public setGains(gains: Partial<PidGains>): void {
    this.gains = { ...this.gains, ...gains };
  }

  /**
   * Calcule la commande PID à partir de la consigne et de la mesure courante.
   * @param setpoint Valeur cible
   * @param measurement Valeur mesurée
   * @param dt Pas de temps (s)
   * @param outputLimit Limite symétrique optionnelle [-outputLimit, +outputLimit]
   */
  public update(
    setpoint: number,
    measurement: number,
    dt: number,
    outputLimit = 1.0,
  ): number {
    if (dt <= 0) return 0;

    const error = setpoint - measurement;

    if (!this.initialized) {
      this.prevMeasurement = measurement;
      this.initialized = true;
    }

    // Terme proportionnel
    const pTerm = this.gains.kp * error;

    // Terme intégral avec anti-windup (clamping)
    this.integral += error * dt * this.gains.ki;
    const maxI = Math.max(0, this.gains.maxIntegral);
    if (this.integral > maxI) this.integral = maxI;
    else if (this.integral < -maxI) this.integral = -maxI;
    const iTerm = this.integral;

    // Terme dérivé sur la mesure avec filtre passe-bas (fc ~ 35 Hz)
    const rawDeriv = -(measurement - this.prevMeasurement) / dt;
    this.prevMeasurement = measurement;
    const derivAlpha = 1 - Math.exp(-dt * 220);
    this.filteredDerivative += (rawDeriv - this.filteredDerivative) * derivAlpha;
    const dTerm = this.gains.kd * this.filteredDerivative;

    this.lastP = pTerm;
    this.lastI = iTerm;
    this.lastD = dTerm;

    let output = pTerm + iTerm + dTerm;
    if (output > outputLimit) output = outputLimit;
    else if (output < -outputLimit) output = -outputLimit;

    this.lastOutput = output;
    return output;
  }
}
