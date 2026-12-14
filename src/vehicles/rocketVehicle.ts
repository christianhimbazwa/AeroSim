import * as THREE from 'three';
import { CELESTIAL_BODIES } from '../data/planetaryData';
import { TransferGuidanceCommand } from '../physics/interplanetaryNav';
import {
  BodyState,
  getBodyStatesAtTime,
  getOrbitalFrameDirections,
  OrbitalElements,
} from '../physics/orbitalPhysics';

export const G0 = 9.80665;

export type SasMode =
  | 'free'
  | 'prograde'
  | 'retrograde'
  | 'normal'
  | 'radial_out'
  | 'target'
  | 'ascent_auto'
  | 'transfer_auto';

export type AscentPhase =
  | 'prelaunch'
  | 'vertical'
  | 'gravity_turn'
  | 'coast_apoapsis'
  | 'circularize'
  | 'orbit_achieved';

export interface RocketStageSpec {
  id: string;
  name: string;
  dryMass: number;
  fuelCapacity: number;
  fuelRemaining: number;
  maxThrustVac: number;
  ispVac: number;
  ispSl: number;
  crossSectionArea: number;
  /** Hauteur visuelle de l'étage (m) */
  length: number;
  diameter: number;
}

export interface RocketControlInput {
  /** Tangage manuel [-1..1] */
  pitch: number;
  /** Lacet manuel [-1..1] */
  yaw: number;
  /** Roulis manuel [-1..1] */
  roll: number;
  /** Delta poussée [-1..1] ou absolu */
  throttleDelta: number;
}

export function createDefaultStages(): RocketStageSpec[] {
  return [
    {
      id: 'stage1',
      name: 'Lanceur S1',
      dryMass: 18_000,
      fuelCapacity: 215_000,
      fuelRemaining: 215_000,
      maxThrustVac: 3_950_000,
      ispVac: 315,
      ispSl: 285,
      crossSectionArea: 10.8,
      length: 16,
      diameter: 3.4,
    },
    {
      id: 'stage2',
      name: 'Transfert S2',
      dryMass: 4_200,
      fuelCapacity: 42_000,
      fuelRemaining: 42_000,
      maxThrustVac: 520_000,
      ispVac: 385,
      ispSl: 225,
      crossSectionArea: 6.4,
      length: 9,
      diameter: 2.6,
    },
    {
      id: 'capsule',
      name: 'Module Interplanétaire',
      dryMass: 2_800,
      fuelCapacity: 32_000,
      fuelRemaining: 32_000,
      maxThrustVac: 1_250_000,
      ispVac: 2_600,
      ispSl: 420,
      crossSectionArea: 3.8,
      length: 4.5,
      diameter: 2.2,
    },
  ];
}

/**
 * Modèle complet de la fusée à étages avec équation de Tsiolkovsky,
 * contrôle d'attitude par roues de réaction / RCS et assistant de montée gravitationnelle.
 */
export class RocketVehicle {
  public stages: RocketStageSpec[] = createDefaultStages();
  /** Index de l'étage actif en bas de la fusée (0 = S1, 1 = S2, 2 = Capsule) */
  public activeStageIndex = 0;

  public position = new THREE.Vector3();
  public velocity = new THREE.Vector3();
  /** Orientation inertielle : l'axe +Y local pointe vers le nez de la fusée */
  public quaternion = new THREE.Quaternion();
  public angularVelocity = new THREE.Vector3();

  public throttle = 0; // 0..1
  public engineIgnited = false;
  public onLaunchpad = true;
  public landed = false;
  public integrity = 100;
  public sasMode: SasMode = 'ascent_auto';
  public ascentPhase: AscentPhase = 'prelaunch';

  public currentIsp = 285;
  public currentThrustN = 0;
  public heatLevel = 0;
  public totalDeltaV = 0;
  public stageDeltaV = 0;

  private padRotationAngle = 0;

  constructor() {
    this.resetToLaunchpad();
  }

  public resetToLaunchpad(simTime = 0): void {
    this.stages = createDefaultStages();
    this.activeStageIndex = 0;
    this.throttle = 0;
    this.engineIgnited = false;
    this.onLaunchpad = true;
    this.landed = false;
    this.integrity = 100;
    this.sasMode = 'ascent_auto';
    this.ascentPhase = 'prelaunch';
    this.heatLevel = 0;
    this.currentThrustN = 0;

    const earthState = getBodyStatesAtTime(simTime).get('earth')!;
    const earthR = CELESTIAL_BODIES.earth.radius;
    const stackOffset = this.getCenterToBaseHeight();
    const omegaEarth = (2 * Math.PI) / 86164;
    this.padRotationAngle = omegaEarth * simTime;
    const rPad = earthR + stackOffset;

    // Position sur l'équateur terrestre (plan XZ) ajoutée à la position héliocentrique de la Terre
    this.position.set(
      earthState.position.x + Math.sin(this.padRotationAngle) * rPad,
      earthState.position.y,
      earthState.position.z + Math.cos(this.padRotationAngle) * rPad,
    );
    // Vitesse héliocentrique de la Terre + rotation équatoriale (~465 m/s)
    this.velocity.set(
      earthState.velocity.x + Math.cos(this.padRotationAngle) * omegaEarth * rPad,
      earthState.velocity.y,
      earthState.velocity.z - Math.sin(this.padRotationAngle) * omegaEarth * rPad,
    );

    const up = this.position.clone().sub(earthState.position).normalize();
    this.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    this.angularVelocity.set(0, 0, 0);
    this.recomputeDeltaV(0);
  }

  public getCenterToBaseHeight(): number {
    if (this.activeStageIndex === 0) return 17.3;
    if (this.activeStageIndex === 1) return 2.5;
    return 1.2;
  }

  public getActiveStage(): RocketStageSpec {
    return this.stages[this.activeStageIndex];
  }

  public getTotalMass(): number {
    let mass = 0;
    for (let i = this.activeStageIndex; i < this.stages.length; i++) {
      mass += this.stages[i].dryMass + this.stages[i].fuelRemaining;
    }
    return mass;
  }

  public getActiveFuelRatio(): number {
    const st = this.getActiveStage();
    return st.fuelCapacity > 0 ? st.fuelRemaining / st.fuelCapacity : 0;
  }

  /**
   * Calcule le delta-v disponible selon l'équation de Tsiolkovsky :
   * Δv = Isp · g0 · ln(m_initiale / m_finale) pour chaque étage restant.
   */
  public recomputeDeltaV(pressureRatio: number): void {
    let totalDv = 0;
    let stageDv = 0;

    for (let i = this.activeStageIndex; i < this.stages.length; i++) {
      let massBeforeBurn = 0;
      for (let j = i; j < this.stages.length; j++) {
        massBeforeBurn += this.stages[j].dryMass + this.stages[j].fuelRemaining;
      }
      const st = this.stages[i];
      const massAfterBurn = Math.max(1, massBeforeBurn - st.fuelRemaining);
      const isp =
        i === this.activeStageIndex
          ? st.ispVac - (st.ispVac - st.ispSl) * THREE.MathUtils.clamp(pressureRatio, 0, 1)
          : st.ispVac;

      const dv = isp * G0 * Math.log(massBeforeBurn / massAfterBurn);
      if (i === this.activeStageIndex) stageDv = dv;
      totalDv += dv;
    }

    this.stageDeltaV = stageDv;
    this.totalDeltaV = totalDv;
  }

  /**
   * Largue l'étage actif s'il reste un étage supérieur. Retourne l'étage largué ou null.
   */
  public separateStage(): RocketStageSpec | null {
    if (this.activeStageIndex >= this.stages.length - 1) return null;
    const dropped = this.stages[this.activeStageIndex];
    this.activeStageIndex++;
    this.recomputeDeltaV(0);
    return dropped;
  }

  /**
   * Ravitaille l'étage actif au maximum (dépôt orbital interplanétaire).
   */
  public refuelActiveStage(): void {
    const st = this.getActiveStage();
    st.fuelRemaining = st.fuelCapacity;
    this.recomputeDeltaV(0);
  }

  /**
   * Lance le décollage (allumage 100 % et libération des pinces).
   */
  public igniteLiftoff(): void {
    this.onLaunchpad = false;
    this.landed = false;
    this.engineIgnited = true;
    this.throttle = 1.0;
    if (
      (this.sasMode === 'ascent_auto' || this.sasMode === 'transfer_auto') &&
      this.ascentPhase === 'prelaunch'
    ) {
      this.ascentPhase = 'vertical';
    }
  }

  /**
   * Met à jour le guidage (manuel, SAS, montée ou transfert interplanétaire) et la poussée.
   */
  public stepControlsAndPropulsion(
    input: RocketControlInput,
    dominant: BodyState,
    elements: OrbitalElements,
    altitude: number,
    pressureRatio: number,
    dt: number,
    simTime: number,
    transferGuidance?: TransferGuidanceCommand | null,
    targetDir?: THREE.Vector3 | null,
  ): {
    thrustForce: THREE.Vector3;
    forwardAxis: THREE.Vector3;
    separatedStage: RocketStageSpec | null;
  } {
    let separatedStage: RocketStageSpec | null = null;

    // 1. Mise à jour sur pas de tir si pas encore allumé
    if (this.onLaunchpad) {
      const earthState = getBodyStatesAtTime(simTime).get('earth')!;
      const earthR = CELESTIAL_BODIES.earth.radius;
      const omegaEarth = (2 * Math.PI) / 86164;
      this.padRotationAngle = omegaEarth * simTime;
      const rPad = earthR + this.getCenterToBaseHeight();
      this.position.set(
        earthState.position.x + Math.sin(this.padRotationAngle) * rPad,
        earthState.position.y,
        earthState.position.z + Math.cos(this.padRotationAngle) * rPad,
      );
      this.velocity.set(
        earthState.velocity.x + Math.cos(this.padRotationAngle) * omegaEarth * rPad,
        earthState.velocity.y,
        earthState.velocity.z - Math.sin(this.padRotationAngle) * omegaEarth * rPad,
      );
      const up = this.position.clone().sub(earthState.position).normalize();
      const targetQuat = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        up,
      );
      this.quaternion.copy(targetQuat);
    }

    // 2. Gaz manuels
    if (Math.abs(input.throttleDelta) > 0.01) {
      this.throttle = THREE.MathUtils.clamp(
        this.throttle + input.throttleDelta * 0.75 * dt,
        0,
        1,
      );
      if (this.throttle > 0.02) {
        this.engineIgnited = true;
        if (this.onLaunchpad) this.igniteLiftoff();
      }
    }

    // 3. Calcul du repère local LVLH autour du corps dominant
    const radialUp = this.position.clone().sub(dominant.position).normalize();
    const north = new THREE.Vector3(0, 1, 0);
    const east = new THREE.Vector3().crossVectors(north, radialUp);
    if (east.lengthSq() < 1e-6) east.set(1, 0, 0);
    else east.normalize();

    const orbitalDirs = getOrbitalFrameDirections(this.position, this.velocity, dominant);

    // 4. Pilotage automatique (Virage gravitationnel) ou SAS / Manuel
    let desiredForward: THREE.Vector3 | null = null;
    const manualOverride =
      Math.abs(input.pitch) > 0.05 ||
      Math.abs(input.yaw) > 0.05 ||
      Math.abs(input.roll) > 0.05;

    const runAscentPhase =
      !this.onLaunchpad &&
      (this.sasMode === 'ascent_auto' ||
        (this.sasMode === 'transfer_auto' &&
          dominant.data.id === 'earth' &&
          (!elements.isOrbitAchieved || elements.periapsisAlt < 145_000)));

    if (runAscentPhase) {
      // Largage automatique d'étage vide pendant l'ascension assistée
      const active = this.getActiveStage();
      if (active.fuelRemaining <= 0.1 && this.activeStageIndex < this.stages.length - 1) {
        separatedStage = this.separateStage();
      }

      if (elements.isOrbitAchieved && elements.periapsisAlt >= 165_000) {
        this.ascentPhase = 'orbit_achieved';
        this.throttle = 0;
        desiredForward = orbitalDirs.prograde;
      } else if (elements.apoapsisAlt >= 198_000 && elements.periapsisAlt < 165_000) {
        if (
          elements.timeToApoapsis <= 26 ||
          (altitude >= 182_000 && elements.timeToApoapsis > elements.periodSec * 0.85)
        ) {
          this.ascentPhase = 'circularize';
          this.throttle = elements.periapsisAlt > 140_000 ? 0.45 : 1.0;
          desiredForward = orbitalDirs.prograde;
        } else {
          this.ascentPhase = 'coast_apoapsis';
          this.throttle = 0;
          desiredForward = orbitalDirs.prograde;
        }
      } else if (altitude < 1_000) {
        this.ascentPhase = 'vertical';
        this.throttle = 1.0;
        desiredForward = radialUp;
      } else {
        this.ascentPhase = 'gravity_turn';
        const turnProgress = THREE.MathUtils.clamp((altitude - 1_000) / 68_000, 0, 1);
        const pitchFromHorizonDeg = Math.max(
          2,
          90 * (1 - Math.pow(turnProgress, 0.56)),
        );
        const rad = THREE.MathUtils.degToRad(pitchFromHorizonDeg);
        desiredForward = new THREE.Vector3()
          .addScaledVector(east, Math.cos(rad))
          .addScaledVector(radialUp, Math.sin(rad))
          .normalize();
        this.throttle = elements.apoapsisAlt > 182_000 ? 0.55 : 1.0;
      }
    } else if (this.sasMode === 'transfer_auto' && !this.onLaunchpad && transferGuidance) {
      const active = this.getActiveStage();
      if (active.fuelRemaining <= 0.1 && this.activeStageIndex < this.stages.length - 1) {
        separatedStage = this.separateStage();
      }
      desiredForward = transferGuidance.desiredForward;
      const currentForward = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion);
      const aligned = currentForward.dot(desiredForward) > 0.96;
      this.throttle = aligned ? transferGuidance.throttle : 0;
      if (this.throttle > 0.01) this.engineIgnited = true;
    } else if (!manualOverride) {
      if (this.sasMode === 'prograde') desiredForward = orbitalDirs.prograde;
      else if (this.sasMode === 'retrograde') desiredForward = orbitalDirs.retrograde;
      else if (this.sasMode === 'normal') desiredForward = orbitalDirs.normal;
      else if (this.sasMode === 'radial_out') desiredForward = orbitalDirs.radialOut;
      else if (this.sasMode === 'target' && targetDir) desiredForward = targetDir;
    }

    // 5. Contrôle d'attitude (Roues de réaction + RCS)
    if (!this.onLaunchpad) {
      if (manualOverride) {
        const torqueRate = 1.25;
        // Tangage autour de l'axe X local, Lacet autour de Z local, Roulis autour de Y local
        const localAng = new THREE.Vector3(
          input.pitch * torqueRate,
          input.roll * torqueRate * 1.4,
          -input.yaw * torqueRate,
        );
        const worldAng = localAng.applyQuaternion(this.quaternion);
        this.angularVelocity.lerp(worldAng, Math.min(1, 6.5 * dt));
      } else if (desiredForward) {
        const currentForward = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion);
        const alignQuat = new THREE.Quaternion().setFromUnitVectors(
          currentForward,
          desiredForward,
        );
        const targetQuat = alignQuat.multiply(this.quaternion).normalize();
        const slewRate = this.sasMode === 'transfer_auto' ? 7.0 : 3.5;
        this.quaternion.slerp(targetQuat, Math.min(1, slewRate * dt));
        this.angularVelocity.multiplyScalar(Math.exp(-5 * dt));
      } else {
        // Amortissement SAS doux
        this.angularVelocity.multiplyScalar(Math.exp(-3.5 * dt));
      }

      // Intégration de la rotation manuelle
      const speedAng = this.angularVelocity.length();
      if (speedAng > 1e-5) {
        const axis = this.angularVelocity.clone().divideScalar(speedAng);
        const dq = new THREE.Quaternion().setFromAxisAngle(axis, speedAng * dt);
        this.quaternion.premultiply(dq).normalize();
      }
    }

    // 6. Calcul de la poussée et consommation de carburant
    const forwardAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quaternion).normalize();
    const active = this.getActiveStage();
    const isp = active.ispVac - (active.ispVac - active.ispSl) * THREE.MathUtils.clamp(pressureRatio, 0, 1);
    this.currentIsp = isp;

    let thrustMag = 0;
    if (!this.onLaunchpad && this.engineIgnited && this.throttle > 0.005 && active.fuelRemaining > 0) {
      const ispRatio = isp / active.ispVac;
      thrustMag = active.maxThrustVac * ispRatio * this.throttle;
      const massFlow = thrustMag / (isp * G0); // kg/s
      const burned = Math.min(active.fuelRemaining, massFlow * dt);
      active.fuelRemaining -= burned;
      if (active.fuelRemaining <= 0) {
        active.fuelRemaining = 0;
        thrustMag = 0;
      }
    }

    this.currentThrustN = thrustMag;
    this.recomputeDeltaV(pressureRatio);

    const thrustForce = forwardAxis.clone().multiplyScalar(thrustMag);
    return { thrustForce, forwardAxis, separatedStage };
  }
}
