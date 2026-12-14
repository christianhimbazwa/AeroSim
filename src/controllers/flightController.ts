import * as THREE from 'three';
import {
  DEFAULT_CONTROLLER_CONFIG,
  DronePhysicalConfig,
  FlightControllerConfig,
  FlightMode,
  MOTOR_LAYOUT,
} from '../config/droneConfig';
import { DronePhysicsState } from '../physics/quadcopterPhysics';
import { PidController } from './pidController';

export interface PilotCommand {
  /** Roulis [-1..+1] : +1 = incliner à droite */
  roll: number;
  /** Tangage [-1..+1] : +1 = incliner vers l'avant */
  pitch: number;
  /** Lacet [-1..+1] : +1 = pivoter à droite */
  yaw: number;
  /**
   * Gaz / Montée :
   * - En mode 'angle_althold' : [-1..+1] vitesse verticale relative (0 = maintien d'altitude)
   * - En mode 'angle_manual'  : [0..+1] puissance collective directe (0.5 ≈ stationnaire)
   */
  throttle: number;
}

export interface ControllerTelemetry {
  rollDeg: number;
  pitchDeg: number;
  yawDeg: number;
  targetRollDeg: number;
  targetPitchDeg: number;
  targetAltitude: number;
  currentAltitude: number;
  collectiveCmd: number;
  motorCommands: [number, number, number, number];
}

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _upWorld = new THREE.Vector3();

/**
 * Contrôleur de vol en cascade :
 * - Boucle externe Angle (roulis, tangage) + Maintien d'altitude
 * - Boucle interne PID de vitesse angulaire (roulis, tangage, lacet)
 * - Mixeur quadricoptère en X avec protection contre la saturation des moteurs
 */
export class FlightController {
  public config: FlightControllerConfig;
  public mode: FlightMode = 'angle_althold';
  public armed = false;

  public rateRollPid: PidController;
  public ratePitchPid: PidController;
  public rateYawPid: PidController;
  public altitudePid: PidController;

  public targetAltitude = 0;
  private altitudeInitialized = false;

  public telemetry: ControllerTelemetry = {
    rollDeg: 0,
    pitchDeg: 0,
    yawDeg: 0,
    targetRollDeg: 0,
    targetPitchDeg: 0,
    targetAltitude: 0,
    currentAltitude: 0,
    collectiveCmd: 0,
    motorCommands: [0, 0, 0, 0],
  };

  constructor(config: FlightControllerConfig = DEFAULT_CONTROLLER_CONFIG) {
    this.config = {
      ...config,
      rateRollPitch: { ...config.rateRollPitch },
      rateYaw: { ...config.rateYaw },
      altitude: { ...config.altitude },
    };

    this.rateRollPid = new PidController(this.config.rateRollPitch);
    this.ratePitchPid = new PidController(this.config.rateRollPitch);
    this.rateYawPid = new PidController(this.config.rateYaw);
    this.altitudePid = new PidController(this.config.altitude);
  }

  public setArm(armed: boolean, currentY: number): void {
    this.armed = armed;
    if (armed) {
      this.resetPids();
      this.targetAltitude = currentY;
      this.altitudeInitialized = true;
    } else {
      this.altitudeInitialized = false;
      this.telemetry.motorCommands = [0, 0, 0, 0];
      this.telemetry.collectiveCmd = 0;
    }
  }

  public requestAutoTakeoff(groundHeight: number, skidHeight: number, targetAgl = 2.2): void {
    this.mode = 'angle_althold';
    if (!this.armed) {
      this.setArm(true, groundHeight + skidHeight);
    }
    this.targetAltitude = Math.max(this.targetAltitude, groundHeight + skidHeight + targetAgl);
    this.altitudeInitialized = true;
  }

  public setMode(mode: FlightMode, currentY: number): void {
    if (this.mode !== mode) {
      this.mode = mode;
      this.altitudePid.reset();
      this.targetAltitude = currentY;
      this.altitudeInitialized = true;
    }
  }

  public resetPids(): void {
    this.rateRollPid.reset();
    this.ratePitchPid.reset();
    this.rateYawPid.reset();
    this.altitudePid.reset();
  }

  public syncPidGains(): void {
    this.rateRollPid.setGains(this.config.rateRollPitch);
    this.ratePitchPid.setGains(this.config.rateRollPitch);
    this.rateYawPid.setGains(this.config.rateYaw);
    this.altitudePid.setGains(this.config.altitude);
  }

  /**
   * Exécute un pas du contrôleur de vol à 240 Hz et retourne les commandes moteurs [0..1].
   */
  public update(
    command: PilotCommand,
    state: DronePhysicsState,
    physConfig: DronePhysicalConfig,
    groundY: number,
    dt: number,
  ): [number, number, number, number] {
    // Extraction de l'attitude en ordre YXZ : y = lacet, x = tangage, z = roulis
    _euler.setFromQuaternion(state.quaternion, 'YXZ');
    const currentPitch = _euler.x; // >0 nez haut, <0 nez bas
    const currentYaw = _euler.y; // >0 gauche, <0 droite
    const currentRoll = _euler.z; // >0 inclinaison gauche, <0 inclinaison droite

    this.telemetry.pitchDeg = THREE.MathUtils.radToDeg(currentPitch);
    this.telemetry.rollDeg = THREE.MathUtils.radToDeg(currentRoll);
    // Cap boussole aéronautique [0..360°[, 0° = Nord (-Z), 90° = Est (+X)
    let headingDeg = -THREE.MathUtils.radToDeg(currentYaw);
    headingDeg = ((headingDeg % 360) + 360) % 360;
    this.telemetry.yawDeg = headingDeg;
    this.telemetry.currentAltitude = state.altitudeAgl;

    if (!this.armed) {
      this.telemetry.motorCommands = [0, 0, 0, 0];
      this.telemetry.collectiveCmd = 0;
      this.telemetry.targetRollDeg = 0;
      this.telemetry.targetPitchDeg = 0;
      return [0, 0, 0, 0];
    }

    const cfg = this.config;
    const maxTiltRad = THREE.MathUtils.degToRad(cfg.maxTiltDeg);
    const maxYawRateRad = THREE.MathUtils.degToRad(cfg.maxYawRateDeg);

    // 1. Boucle externe Angle (roulis & tangage)
    // Avant (+pitch cmd) -> nez bas (angle X négatif)
    // Droite (+roll cmd) -> droite basse (angle Z négatif)
    const targetPitch = -THREE.MathUtils.clamp(command.pitch, -1, 1) * maxTiltRad;
    const targetRoll = -THREE.MathUtils.clamp(command.roll, -1, 1) * maxTiltRad;

    this.telemetry.targetPitchDeg = THREE.MathUtils.radToDeg(targetPitch);
    this.telemetry.targetRollDeg = THREE.MathUtils.radToDeg(targetRoll);

    const targetPitchRate = THREE.MathUtils.clamp(
      (targetPitch - currentPitch) * cfg.angleKp,
      -cfg.maxRateRad,
      cfg.maxRateRad,
    );
    const targetRollRate = THREE.MathUtils.clamp(
      (targetRoll - currentRoll) * cfg.angleKp,
      -cfg.maxRateRad,
      cfg.maxRateRad,
    );
    const targetYawRate = -THREE.MathUtils.clamp(command.yaw, -1, 1) * maxYawRateRad;

    // 2. Boucle interne PID de vitesse angulaire
    const w = state.angularVelocityBody;
    const pitchMixCmd = this.ratePitchPid.update(targetPitchRate, w.x, dt, 0.55);
    const rollMixCmd = this.rateRollPid.update(targetRollRate, w.z, dt, 0.55);
    const yawMixCmd = this.rateYawPid.update(targetYawRate, w.y, dt, 0.45);

    // 3. Poussée collective (Maintien d'altitude ou Gaz manuel)
    _upWorld.set(0, 1, 0).applyQuaternion(state.quaternion);
    const tiltComp = 1 / Math.max(0.55, _upWorld.y);
    const hoverNorm =
      (physConfig.mass * physConfig.gravity) / (4 * physConfig.maxThrustPerMotor);

    let collective = 0;
    if (this.mode === 'angle_althold') {
      if (!this.altitudeInitialized) {
        this.targetAltitude = state.position.y;
        this.altitudeInitialized = true;
      }

      const climbInput = THREE.MathUtils.clamp(command.throttle, -1, 1);
      const minCenterY = groundY + physConfig.skidHeight;

      if (Math.abs(climbInput) > 0.02) {
        this.targetAltitude += climbInput * cfg.maxClimbRate * dt;
        // Empêcher la cible de s'enfoncer loin sous le sol
        if (this.targetAltitude < minCenterY - 0.15) {
          this.targetAltitude = minCenterY - 0.15;
        }
        // Éviter que la cible ne dérive trop loin devant le drone en montée/descente rapide
        this.targetAltitude = THREE.MathUtils.clamp(
          this.targetAltitude,
          state.position.y - 3.0,
          state.position.y + 3.0,
        );
      }
      this.targetAltitude = Math.min(this.targetAltitude, groundY + 220);

      // Si le drone est posé au sol avec une cible au niveau du sol et aucun ordre de montée -> ralenti
      if (state.onGround && climbInput <= 0.02 && this.targetAltitude <= minCenterY + 0.08) {
        collective = physConfig.idleMotorSpeed * physConfig.idleMotorSpeed;
        this.altitudePid.reset();
      } else {
        const altError = this.targetAltitude - state.position.y;
        const targetVy = THREE.MathUtils.clamp(
          altError * cfg.altitudeOuterKp,
          -cfg.maxClimbRate,
          cfg.maxClimbRate,
        );
        const altPidOut = this.altitudePid.update(targetVy, state.velocity.y, dt, 0.48);
        collective = hoverNorm * tiltComp + altPidOut;
      }
      this.telemetry.targetAltitude = Math.max(0, this.targetAltitude - minCenterY);
    } else {
      // Mode Angle avec gaz manuel (commande throttle [0..1] ou centré 0.5)
      // Si l'entrée vient des touches relatives [-1..1] ou d'un axe manette [0..1]
      collective = THREE.MathUtils.clamp(command.throttle, 0, 1);
      this.telemetry.targetAltitude = state.altitudeAgl;
    }

    const idleCmd = physConfig.idleMotorSpeed * physConfig.idleMotorSpeed;
    collective = THREE.MathUtils.clamp(collective, idleCmd, 1.0);
    this.telemetry.collectiveCmd = collective;

    // 4. Mixage des 4 moteurs en X + désaturation (préserve le contrôle d'assiette)
    const raw: [number, number, number, number] = [0, 0, 0, 0];
    let minM = Infinity;
    let maxM = -Infinity;

    for (let i = 0; i < 4; i++) {
      const m = MOTOR_LAYOUT[i];
      // Signes vérifiés dans le repère (+X droite, +Y haut, -Z avant) :
      // τ_x = -z_i * T_i  -> pitchMix = -zSign * pitchMixCmd
      // τ_z = +x_i * T_i  -> rollMix  = +xSign * rollMixCmd
      // τ_y = spinDir * Q -> yawMix   = +spinDir * yawMixCmd
      const mix =
        collective +
        m.xSign * rollMixCmd -
        m.zSign * pitchMixCmd +
        m.spinDir * yawMixCmd;
      raw[i] = mix;
      if (mix < minM) minM = mix;
      if (mix > maxM) maxM = mix;
    }

    // Décalage du collectif si un moteur dépasse [idleCmd, 1.0]
    let shift = 0;
    if (maxM > 1.0) shift = 1.0 - maxM;
    else if (minM < idleCmd) shift = idleCmd - minM;

    const out: [number, number, number, number] = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      out[i] = THREE.MathUtils.clamp(raw[i] + shift, idleCmd, 1.0);
    }

    this.telemetry.motorCommands = out;
    return out;
  }
}
