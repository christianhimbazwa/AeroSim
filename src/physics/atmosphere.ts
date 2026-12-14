import * as THREE from 'three';
import { AtmosphereParams } from '../data/planetaryData';

export interface AtmosphericSample {
  /** Densité de l'air (kg/m³) */
  density: number;
  /** Pression normalisée par rapport au niveau de référence terrestre (0..1+) */
  pressureRatio: number;
  /** Pression dynamique q = 0.5 * rho * v² (Pa) */
  dynamicPressure: number;
  /** Flux thermique indicatif (W/m², normalisé pour l'affichage 0..1) */
  heatIntensity: number;
  /** Force de traînée dans le repère inertiel (N) */
  dragForce: THREE.Vector3;
}

const _relVel = new THREE.Vector3();

/**
 * Calcule la densité atmosphérique exponentielle et les efforts aérodynamiques.
 */
export function evaluateAtmosphere(
  atmosphere: AtmosphereParams | null,
  altitude: number,
  velocity: THREE.Vector3,
  bodyVelocity: THREE.Vector3,
  forwardAxis: THREE.Vector3,
  crossSectionArea: number,
  massDragFactor = 1.0,
): AtmosphericSample {
  const dragForce = new THREE.Vector3();

  if (!atmosphere || altitude >= atmosphere.maxHeight) {
    return {
      density: 0,
      pressureRatio: 0,
      dynamicPressure: 0,
      heatIntensity: 0,
      dragForce,
    };
  }

  const h = Math.max(0, altitude);
  const expFactor = Math.exp(-h / atmosphere.scaleHeight);
  // Atténuation douce sur les derniers 15 % pour éviter une coupure brutale
  const fadeStart = atmosphere.maxHeight * 0.85;
  const edgeFade =
    h > fadeStart
      ? Math.max(0, 1 - (h - fadeStart) / (atmosphere.maxHeight - fadeStart))
      : 1;

  const density = atmosphere.surfaceDensity * expFactor * edgeFade;
  const pressureRatio = Math.min(1, density / 1.225);

  _relVel.copy(velocity).sub(bodyVelocity);
  const speedSq = _relVel.lengthSq();
  const speed = Math.sqrt(speedSq);
  const dynamicPressure = 0.5 * density * speedSq;

  // Coefficient de traînée selon l'angle d'attaque (fusée profilée vs travers)
  let cd = 0.34;
  if (speed > 1.0) {
    const cosAoA = Math.abs(_relVel.dot(forwardAxis) / speed);
    cd = 0.32 + (1 - cosAoA) * 0.95;
  }

  const dragMag = dynamicPressure * cd * crossSectionArea * massDragFactor;
  if (speed > 1e-4) {
    dragForce.copy(_relVel).multiplyScalar(-dragMag / speed);
  }

  // Échauffement convectif proportionnel à sqrt(rho) * v³ (référence rentrée ~ 7.8 km/s)
  const rawHeat = Math.sqrt(density) * speed * speed * speed;
  const heatIntensity = THREE.MathUtils.clamp((rawHeat - 1.2e8) / 1.8e10, 0, 1);

  return {
    density,
    pressureRatio,
    dynamicPressure,
    heatIntensity,
    dragForce,
  };
}
