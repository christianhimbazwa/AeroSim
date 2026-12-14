/**
 * Configuration centrale du drone quadricoptère et des paramètres de simulation.
 * Tous les paramètres physiques, gains PID et réglages de pilotage sont regroupés ici.
 */

export type FlightMode = 'angle_althold' | 'angle_manual';
export type CameraMode = 'chase' | 'fpv' | 'top' | 'free';
export type QualityMode = 'standard' | 'lite';

export interface PidGains {
  kp: number;
  ki: number;
  kd: number;
  maxIntegral: number;
}

export interface DronePhysicalConfig {
  /** Masse totale du drone en kg */
  mass: number;
  /** Gravité terrestre en m/s² */
  gravity: number;
  /** Longueur d'un bras (centre -> axe moteur) en mètres */
  armLength: number;
  /** Rayon de l'hélice en mètres (utilisé pour l'effet de sol et le visuel) */
  propRadius: number;
  /** Hauteur des patins sous le centre de gravité en mètres */
  skidHeight: number;
  /** Rayon de collision sphérique approximatif pour les chocs */
  collisionRadius: number;
  /** Moments d'inertie principaux (kg·m²) dans le repère du drone (+X droite, +Y haut, -Z avant) */
  inertia: {
    ix: number; // Tangage (Pitch)
    iy: number; // Lacet (Yaw)
    iz: number; // Roulis (Roll)
  };
  /** Poussée maximale d'un seul moteur en Newtons */
  maxThrustPerMotor: number;
  /** Coefficient de couple de réaction aérodynamique (N·m / (poussée normalisée)) */
  yawTorqueCoeff: number;
  /** Constante de temps du moteur en secondes (retard de réponse) */
  motorTimeConstant: number;
  /** Régime minimal au ralenti lorsque le drone est armé (0..1) */
  idleMotorSpeed: number;
  /** Coefficients de traînée linéaire et quadratique de l'air */
  linearDrag: number;
  quadraticDrag: number;
  /** Amortissement angulaire aérodynamique naturel */
  angularDrag: number;
  /** Rebond au sol (coefficient de restitution 0..1) */
  groundRestitution: number;
  /** Friction horizontale lors du contact au sol */
  groundFriction: number;
}

export interface FlightControllerConfig {
  /** Angle maximal d'inclinaison en mode Angle (degrés) */
  maxTiltDeg: number;
  /** Vitesse de lacet maximale commandée (degrés/s) */
  maxYawRateDeg: number;
  /** Vitesse verticale maximale en mode Maintien d'altitude (m/s) */
  maxClimbRate: number;
  /** Gain P de la boucle externe d'attitude (angle rad -> vitesse angulaire rad/s) */
  angleKp: number;
  /** Vitesse angulaire maximale demandée par la boucle Angle (rad/s) */
  maxRateRad: number;
  /** Gains PID de la boucle interne de vitesse angulaire */
  rateRollPitch: PidGains;
  rateYaw: PidGains;
  /** Gains PID pour le maintien d'altitude */
  altitude: PidGains;
  /** Gain P de boucle externe altitude -> vitesse verticale cible */
  altitudeOuterKp: number;
}

export interface InputConfig {
  /** Exposant de courbe d'expo (0 = linéaire, 0.45 = doux au centre) */
  expo: number;
  /** Sensibilité globale du pilotage (0.4 .. 1.5) */
  sensitivity: number;
  /** Zone morte autour du centre des joysticks */
  deadzone: number;
}

export const PHYSICS_HZ = 240;
export const PHYSICS_DT = 1 / PHYSICS_HZ;

export const DEFAULT_DRONE_CONFIG: DronePhysicalConfig = {
  mass: 1.35,
  gravity: 9.81,
  armLength: 0.24,
  propRadius: 0.135,
  skidHeight: 0.11,
  collisionRadius: 0.34,
  inertia: {
    ix: 0.0145,
    iy: 0.026,
    iz: 0.0145,
  },
  // 4 × 7.2 N = 28.8 N max pour 13.24 N de poids (rapport poussée/poids ~2.17)
  maxThrustPerMotor: 7.2,
  yawTorqueCoeff: 0.19,
  motorTimeConstant: 0.042,
  idleMotorSpeed: 0.14,
  linearDrag: 0.28,
  quadraticDrag: 0.14,
  angularDrag: 0.018,
  groundRestitution: 0.18,
  groundFriction: 0.82,
};

export const DEFAULT_CONTROLLER_CONFIG: FlightControllerConfig = {
  maxTiltDeg: 32,
  maxYawRateDeg: 150,
  maxClimbRate: 5.5,
  angleKp: 6.2,
  maxRateRad: 7.0,
  rateRollPitch: {
    kp: 0.145,
    ki: 0.09,
    kd: 0.022,
    maxIntegral: 0.35,
  },
  rateYaw: {
    kp: 0.22,
    ki: 0.12,
    kd: 0.012,
    maxIntegral: 0.35,
  },
  altitude: {
    kp: 0.28,
    ki: 0.09,
    kd: 0.065,
    maxIntegral: 0.3,
  },
  altitudeOuterKp: 1.85,
};

export const DEFAULT_INPUT_CONFIG: InputConfig = {
  expo: 0.35,
  sensitivity: 1.0,
  deadzone: 0.04,
};

/**
 * Géométrie en X des 4 moteurs dans le repère local du drone :
 * +X = Droite, +Y = Haut, -Z = Avant
 * spinDir : -1 = sens anti-horaire (CCW vu de dessus -> couple réaction -Y / lacet droite)
 *           +1 = sens horaire (CW vu de dessus -> couple réaction +Y / lacet gauche)
 */
export interface MotorLayoutItem {
  id: string;
  label: string;
  xSign: number;
  zSign: number;
  spinDir: number;
}

export const MOTOR_LAYOUT: readonly MotorLayoutItem[] = [
  { id: 'M1', label: 'Av-D', xSign: 1, zSign: -1, spinDir: -1 },
  { id: 'M2', label: 'Av-G', xSign: -1, zSign: -1, spinDir: 1 },
  { id: 'M3', label: 'Ar-G', xSign: -1, zSign: 1, spinDir: -1 },
  { id: 'M4', label: 'Ar-D', xSign: 1, zSign: 1, spinDir: 1 },
];
