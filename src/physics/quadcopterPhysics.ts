import * as THREE from 'three';
import {
  DEFAULT_DRONE_CONFIG,
  DronePhysicalConfig,
  MOTOR_LAYOUT,
} from '../config/droneConfig';

/**
 * Définition d'un obstacle cylindrique (arbre, pilier, pylône) pour les collisions.
 */
export interface CylinderCollider {
  type: 'cylinder';
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
}

/**
 * Définition d'un obstacle parallélépipédique (bâtiment, bloc, plateforme) pour les collisions.
 */
export interface BoxCollider {
  type: 'box';
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export type WorldCollider = CylinderCollider | BoxCollider;

export interface WorldPhysicsInterface {
  getGroundHeight: (x: number, z: number) => number;
  colliders: WorldCollider[];
}

export interface DronePhysicsState {
  /** Position du centre de gravité dans le repère monde (m) */
  position: THREE.Vector3;
  /** Vitesse linéaire dans le repère monde (m/s) */
  velocity: THREE.Vector3;
  /** Orientation (repère local du drone -> repère monde) */
  quaternion: THREE.Quaternion;
  /** Vitesse angulaire dans le repère local du drone (rad/s) */
  angularVelocityBody: THREE.Vector3;
  /** Accélération linéaire ressentie dans le repère monde (m/s²) */
  acceleration: THREE.Vector3;
  /** Vitesse normalisée actuelle de chacun des 4 moteurs (0..1) */
  motorSpeeds: [number, number, number, number];
  /** Poussée instantanée produite par chaque moteur (N) */
  motorThrusts: [number, number, number, number];
  /** Le drone est-il en contact avec le sol ou une surface ? */
  onGround: boolean;
  /** Hauteur au-dessus du sol (AGL en mètres) */
  altitudeAgl: number;
  /** Intensité du dernier choc enregistré (m/s d'impact) */
  lastImpactSpeed: number;
  /** Santé structurelle simulée (0..100%) */
  integrity: number;
  /** Effet de sol actif (facteur multiplicateur >= 1.0) */
  groundEffectFactor: number;
}

// Vecteurs et quaternions réutilisés sans allocation dans la boucle 240 Hz
const _forceWorld = new THREE.Vector3();
const _thrustBody = new THREE.Vector3();
const _thrustWorld = new THREE.Vector3();
const _torqueBody = new THREE.Vector3();
const _omegaCrossIomega = new THREE.Vector3();
const _iOmega = new THREE.Vector3();
const _angAccel = new THREE.Vector3();
const _dragWorld = new THREE.Vector3();
const _quatDelta = new THREE.Quaternion();
const _omegaQuat = new THREE.Quaternion();
const _invQuat = new THREE.Quaternion();

/**
 * Moteur physique de corps rigide pour quadricoptère à pas fixe (240 Hz).
 */
export class QuadcopterPhysics {
  public config: DronePhysicalConfig;
  public state: DronePhysicsState;
  public groundEffectEnabled = true;

  private spawnPosition = new THREE.Vector3(0, 0.11, 0);

  constructor(config: DronePhysicalConfig = DEFAULT_DRONE_CONFIG) {
    this.config = {
      ...config,
      inertia: { ...config.inertia },
    };

    this.state = {
      position: this.spawnPosition.clone(),
      velocity: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      angularVelocityBody: new THREE.Vector3(),
      acceleration: new THREE.Vector3(),
      motorSpeeds: [0, 0, 0, 0],
      motorThrusts: [0, 0, 0, 0],
      onGround: true,
      altitudeAgl: 0,
      lastImpactSpeed: 0,
      integrity: 100,
      groundEffectFactor: 1,
    };
  }

  public setSpawn(x: number, groundY: number, z: number): void {
    this.spawnPosition.set(x, groundY + this.config.skidHeight, z);
    this.reset();
  }

  public reset(): void {
    this.state.position.copy(this.spawnPosition);
    this.state.velocity.set(0, 0, 0);
    this.state.quaternion.identity();
    this.state.angularVelocityBody.set(0, 0, 0);
    this.state.acceleration.set(0, 0, 0);
    this.state.motorSpeeds = [0, 0, 0, 0];
    this.state.motorThrusts = [0, 0, 0, 0];
    this.state.onGround = true;
    this.state.altitudeAgl = 0;
    this.state.lastImpactSpeed = 0;
    this.state.integrity = 100;
    this.state.groundEffectFactor = 1;
  }

  /**
   * Avance la simulation d'un pas fixe dt (typiquement 1/240 s).
   * @param motorCommands Commandes normalisées [0..1] (proportionnelles à la poussée demandée)
   * @param armed Si false, les moteurs décélèrent vers 0
   * @param dt Pas de temps en secondes
   * @param world Interface de hauteur du sol et des obstacles
   */
  public step(
    motorCommands: readonly [number, number, number, number],
    armed: boolean,
    dt: number,
    world: WorldPhysicsInterface,
  ): void {
    const cfg = this.config;
    const st = this.state;

    // 1. Hauteur du sol sous le drone et calcul de l'effet de sol
    const groundY = world.getGroundHeight(st.position.x, st.position.z);
    const agl = Math.max(0, st.position.y - cfg.skidHeight - groundY);
    st.altitudeAgl = agl;

    let groundEffect = 1.0;
    if (this.groundEffectEnabled) {
      // Modèle de Cheeseman-Bennett : poussée accrue quand h < ~2 * propRadius
      const hEffective = Math.max(cfg.propRadius * 0.65, agl + cfg.skidHeight);
      const ratio = cfg.propRadius / (4 * hEffective);
      const denom = Math.max(0.72, 1 - ratio * ratio);
      groundEffect = Math.min(1.32, 1 / denom);
    }
    st.groundEffectFactor = groundEffect;

    // 2. Dynamique des moteurs avec retard (premier ordre sur la vitesse de rotation)
    const armOffset = cfg.armLength * Math.SQRT1_2;
    let totalThrust = 0;
    let tauX = 0;
    let tauY = 0;
    let tauZ = 0;

    const motorAlpha = 1 - Math.exp(-dt / Math.max(0.005, cfg.motorTimeConstant));

    for (let i = 0; i < 4; i++) {
      const cmd = armed
        ? THREE.MathUtils.clamp(motorCommands[i], cfg.idleMotorSpeed * cfg.idleMotorSpeed, 1)
        : 0;
      const targetOmega = armed ? Math.sqrt(cmd) : 0;
      const omega = st.motorSpeeds[i] + (targetOmega - st.motorSpeeds[i]) * motorAlpha;
      st.motorSpeeds[i] = omega;

      // Poussée proportionnelle au carré de la vitesse angulaire du rotor
      const omegaSq = omega * omega;
      const thrust = cfg.maxThrustPerMotor * omegaSq * groundEffect;
      st.motorThrusts[i] = thrust;
      totalThrust += thrust;

      const motor = MOTOR_LAYOUT[i];
      const rx = motor.xSign * armOffset;
      const rz = motor.zSign * armOffset;

      // Moments r × F dans le repère du drone (+X droite, +Y haut, -Z avant)
      tauX += -rz * thrust;
      tauZ += rx * thrust;
      // Couple de réaction aérodynamique autour de +Y
      tauY += motor.spinDir * cfg.yawTorqueCoeff * omegaSq;
    }

    // 3. Forces dans le repère monde
    _thrustBody.set(0, totalThrust, 0);
    _thrustWorld.copy(_thrustBody).applyQuaternion(st.quaternion);

    const speed = st.velocity.length();
    const dragFactor = cfg.linearDrag + cfg.quadraticDrag * speed;
    _dragWorld.copy(st.velocity).multiplyScalar(-dragFactor);

    _forceWorld.set(
      _thrustWorld.x + _dragWorld.x,
      _thrustWorld.y + _dragWorld.y - cfg.mass * cfg.gravity,
      _thrustWorld.z + _dragWorld.z,
    );

    st.acceleration.copy(_forceWorld).divideScalar(cfg.mass);

    // Intégration semi-implicite de la translation
    st.velocity.addScaledVector(st.acceleration, dt);
    st.position.addScaledVector(st.velocity, dt);

    // 4. Dynamique rotationnelle d'Euler : I * α = τ - ω × (I * ω) - c_ang * ω
    const w = st.angularVelocityBody;
    const { ix, iy, iz } = cfg.inertia;

    // Amortissement aérodynamique naturel des bras/hélices
    _torqueBody.set(
      tauX - cfg.angularDrag * w.x,
      tauY - cfg.angularDrag * 1.4 * w.y,
      tauZ - cfg.angularDrag * w.z,
    );

    _iOmega.set(ix * w.x, iy * w.y, iz * w.z);
    _omegaCrossIomega.crossVectors(w, _iOmega);

    _angAccel.set(
      (_torqueBody.x - _omegaCrossIomega.x) / ix,
      (_torqueBody.y - _omegaCrossIomega.y) / iy,
      (_torqueBody.z - _omegaCrossIomega.z) / iz,
    );

    w.addScaledVector(_angAccel, dt);
    // Limite de sécurité numérique pour éviter toute divergence lors d'un impact violent
    w.clampLength(0, 35);

    // Intégration du quaternion : q(t + dt) = q + 0.5 * dt * q * (wx, wy, wz, 0)
    // Note : ω est en repère local du drone -> multiplication à droite q * ω_quat
    _omegaQuat.set(w.x, w.y, w.z, 0);
    _quatDelta.copy(st.quaternion).multiply(_omegaQuat);
    st.quaternion.x += 0.5 * dt * _quatDelta.x;
    st.quaternion.y += 0.5 * dt * _quatDelta.y;
    st.quaternion.z += 0.5 * dt * _quatDelta.z;
    st.quaternion.w += 0.5 * dt * _quatDelta.w;
    st.quaternion.normalize();

    // 5. Collisions avec le sol et les obstacles du monde
    this.resolveCollisions(world, dt);
  }

  private resolveCollisions(world: WorldPhysicsInterface, dt: number): void {
    const cfg = this.config;
    const st = this.state;

    const currentGroundY = world.getGroundHeight(st.position.x, st.position.z);
    const minCenterY = currentGroundY + cfg.skidHeight;
    let grounded = false;

    if (st.position.y <= minCenterY) {
      const impactVy = -st.velocity.y;
      st.position.y = minCenterY;
      grounded = true;

      if (impactVy > 0.05) {
        if (impactVy > 2.8) {
          this.registerImpact(impactVy);
        }
        st.velocity.y = impactVy > 0.6 ? impactVy * cfg.groundRestitution : 0;
      } else if (st.velocity.y < 0) {
        st.velocity.y = 0;
      }

      // Friction au sol et redressement doux sur les patins
      const frictionDecay = Math.exp(-cfg.groundFriction * 18 * dt);
      st.velocity.x *= frictionDecay;
      st.velocity.z *= frictionDecay;
      st.angularVelocityBody.multiplyScalar(Math.exp(-12 * dt));

      // Si le drone repose sur le sol sans poussée de décollage, aligner doucement l'assiette horizontale
      if (st.motorThrusts[0] + st.motorThrusts[1] + st.motorThrusts[2] + st.motorThrusts[3] < cfg.mass * cfg.gravity * 0.7) {
        _invQuat.set(0, st.quaternion.y, 0, st.quaternion.w).normalize();
        st.quaternion.slerp(_invQuat, Math.min(1, 14 * dt));
      }
    }

    // Collisions avec les bâtiments et arbres
    const r = cfg.collisionRadius;
    for (let i = 0; i < world.colliders.length; i++) {
      const col = world.colliders[i];
      if (col.type === 'cylinder') {
        if (st.position.y + cfg.skidHeight < col.minY || st.position.y - cfg.skidHeight > col.maxY) {
          continue;
        }
        const dx = st.position.x - col.x;
        const dz = st.position.z - col.z;
        const minDist = col.radius + r;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist && distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const pen = minDist - dist;
          st.position.x += nx * pen;
          st.position.z += nz * pen;

          const vn = st.velocity.x * nx + st.velocity.z * nz;
          if (vn < 0) {
            const impact = -vn;
            if (impact > 1.8) this.registerImpact(impact);
            const bounce = 1 + cfg.groundRestitution;
            st.velocity.x -= bounce * vn * nx;
            st.velocity.z -= bounce * vn * nz;
            st.angularVelocityBody.y += (Math.random() - 0.5) * impact * 1.5;
          }
        }
      } else {
        // Collision AABB vs sphère
        const closestX = THREE.MathUtils.clamp(st.position.x, col.minX, col.maxX);
        const closestY = THREE.MathUtils.clamp(st.position.y, col.minY, col.maxY);
        const closestZ = THREE.MathUtils.clamp(st.position.z, col.minZ, col.maxZ);

        const dx = st.position.x - closestX;
        const dy = st.position.y - closestY;
        const dz = st.position.z - closestZ;
        const distSq = dx * dx + dy * dy + dz * dz;

        if (distSq < r * r && distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const nz = dz / dist;
          const pen = r - dist;

          st.position.x += nx * pen;
          st.position.y += ny * pen;
          st.position.z += nz * pen;

          if (ny > 0.7) grounded = true;

          const vn = st.velocity.x * nx + st.velocity.y * ny + st.velocity.z * nz;
          if (vn < 0) {
            const impact = -vn;
            if (impact > 1.8) this.registerImpact(impact);
            const bounce = 1 + cfg.groundRestitution;
            st.velocity.x -= bounce * vn * nx;
            st.velocity.y -= bounce * vn * ny;
            st.velocity.z -= bounce * vn * nz;
          }
        }
      }
    }

    st.onGround = grounded;
    const finalGroundY = world.getGroundHeight(st.position.x, st.position.z);
    st.altitudeAgl = Math.max(0, st.position.y - cfg.skidHeight - finalGroundY);
  }

  private registerImpact(speed: number): void {
    this.state.lastImpactSpeed = speed;
    const damage = Math.max(0, (speed - 2.4) * 5.5);
    this.state.integrity = Math.max(0, this.state.integrity - damage);
  }
}
