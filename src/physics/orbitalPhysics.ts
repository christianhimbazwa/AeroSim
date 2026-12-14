import * as THREE from 'three';
import {
  ACTIVE_BODIES_PHASE1,
  CELESTIAL_BODIES,
  CelestialBodyData,
} from '../data/planetaryData';

export interface BodyState {
  data: CelestialBodyData;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
}

export interface OrbitalElements {
  bodyId: string;
  bodyName: string;
  /** Demi-grand axe (m) */
  semiMajorAxis: number;
  /** Excentricité (0 = circulaire, <1 = ellipse, >=1 = hyperbole) */
  eccentricity: number;
  /** Altitude du périastre au-dessus de la surface (m) */
  periapsisAlt: number;
  /** Altitude de l'apoastre au-dessus de la surface (m), Infinity si hyperbolique */
  apoapsisAlt: number;
  /** Période orbitale (s), Infinity si hyperbolique */
  periodSec: number;
  /** Inclinaison par rapport au plan équatorial XZ (degrés) */
  inclinationDeg: number;
  /** Temps estimé jusqu'au périastre / apoastre (s) */
  timeToApoapsis: number;
  timeToPeriapsis: number;
  /** Vecteur unité pointant vers le périastre */
  eccentricityDir: THREE.Vector3;
  /** Vecteur normal au plan orbital (h / |h|) */
  normalDir: THREE.Vector3;
  /** Paramètre semi-latus rectum p = h² / μ */
  semiLatusRectum: number;
  /** Anomalie vraie courante (rad) */
  trueAnomaly: number;
  /** Est-ce une orbite fermée stable au-dessus de l'atmosphère ? */
  isOrbitAchieved: boolean;
}

/**
 * Calcule la position et la vitesse analytiques de tous les corps célestes à l'instant t (plan orbital XZ).
 * Hiérarchie résolue sur 3 niveaux : Soleil -> Planètes -> Lunes.
 */
export function getBodyStatesAtTime(
  simTime: number,
  bodies: CelestialBodyData[] = ACTIVE_BODIES_PHASE1,
): Map<string, BodyState> {
  const map = new Map<string, BodyState>();

  // Niveau 0 : Soleil
  for (const b of bodies) {
    if (!b.parentId) {
      map.set(b.id, {
        data: b,
        position: new THREE.Vector3(0, 0, 0),
        velocity: new THREE.Vector3(0, 0, 0),
      });
    }
  }

  // Niveau 1 : Planètes autour du Soleil
  for (const b of bodies) {
    if (b.parentId !== 'sun') continue;
    const parent = map.get('sun');
    if (!parent) continue;

    const omega = (2 * Math.PI) / b.orbitalPeriod;
    const angle = b.initialAngle + omega * simTime;
    const speed = omega * b.orbitRadius;

    const x = parent.position.x + Math.cos(angle) * b.orbitRadius;
    const z = parent.position.z - Math.sin(angle) * b.orbitRadius;
    const vx = parent.velocity.x - Math.sin(angle) * speed;
    const vz = parent.velocity.z - Math.cos(angle) * speed;

    map.set(b.id, {
      data: b,
      position: new THREE.Vector3(x, 0, z),
      velocity: new THREE.Vector3(vx, 0, vz),
    });
  }

  // Niveau 2 : Lunes autour des planètes
  for (const b of bodies) {
    if (!b.parentId || b.parentId === 'sun') continue;
    const parent = map.get(b.parentId);
    if (!parent) continue;

    const omega = (2 * Math.PI) / b.orbitalPeriod;
    const angle = b.initialAngle + omega * simTime;
    const speed = omega * b.orbitRadius;

    const x = parent.position.x + Math.cos(angle) * b.orbitRadius;
    const z = parent.position.z - Math.sin(angle) * b.orbitRadius;
    const vx = parent.velocity.x - Math.sin(angle) * speed;
    const vz = parent.velocity.z - Math.cos(angle) * speed;

    map.set(b.id, {
      data: b,
      position: new THREE.Vector3(x, 0, z),
      velocity: new THREE.Vector3(vx, 0, vz),
    });
  }

  return map;
}

/**
 * Détermine le corps céleste dominant (sphère d'influence SOI) pour une position donnée.
 * Priorité : Lunes -> Planètes -> Soleil.
 */
export function findDominantBody(
  pos: THREE.Vector3,
  bodyStates: Map<string, BodyState>,
): BodyState {
  // 1. Lunes
  for (const state of bodyStates.values()) {
    if (!state.data.parentId || state.data.parentId === 'sun') continue;
    if (pos.distanceTo(state.position) <= state.data.soiRadius) {
      return state;
    }
  }
  // 2. Planètes
  for (const state of bodyStates.values()) {
    if (state.data.parentId !== 'sun') continue;
    if (pos.distanceTo(state.position) <= state.data.soiRadius) {
      return state;
    }
  }
  // 3. Soleil
  return bodyStates.get('sun') ?? bodyStates.get('earth') ?? Array.from(bodyStates.values())[0];
}

/**
 * Calcule l'accélération gravitationnelle newtonienne totale (1/r²) de tous les corps actifs.
 */
export function computeGravityAcceleration(
  pos: THREE.Vector3,
  bodyStates: Map<string, BodyState>,
  out: THREE.Vector3,
): THREE.Vector3 {
  out.set(0, 0, 0);
  for (const state of bodyStates.values()) {
    const dx = state.position.x - pos.x;
    const dy = state.position.y - pos.y;
    const dz = state.position.z - pos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq < 1e4) continue;
    const dist = Math.sqrt(distSq);
    const factor = state.data.mu / (distSq * dist);
    out.x += dx * factor;
    out.y += dy * factor;
    out.z += dz * factor;
  }
  return out;
}

const _k1x = new THREE.Vector3();
const _k1v = new THREE.Vector3();
const _k2x = new THREE.Vector3();
const _k2v = new THREE.Vector3();
const _k3x = new THREE.Vector3();
const _k3v = new THREE.Vector3();
const _k4x = new THREE.Vector3();
const _k4v = new THREE.Vector3();
const _tmpPos = new THREE.Vector3();
const _gravAcc = new THREE.Vector3();

/**
 * Intégrateur Runge-Kutta d'ordre 4 (RK4) avec sous-pas adaptatifs pour la stabilité orbitale.
 */
export function integrateRk4Orbital(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  nonGravAccel: THREE.Vector3,
  simTime: number,
  totalDt: number,
): void {
  if (totalDt <= 0) return;

  const bodyStatesStart = getBodyStatesAtTime(simTime);
  const dominant = findDominantBody(pos, bodyStatesStart);
  const dist = pos.distanceTo(dominant.position);
  const maxSubDt =
    dominant.data.id === 'sun'
      ? 1200.0
      : dist < dominant.data.radius + 400_000
        ? 0.5
        : 12.0;

  const substeps = Math.min(1024, Math.max(1, Math.ceil(totalDt / maxSubDt)));
  const h = totalDt / substeps;

  for (let s = 0; s < substeps; s++) {
    const t = simTime + s * h;
    const bodies0 = s === 0 ? bodyStatesStart : getBodyStatesAtTime(t);
    const bodiesHalf = getBodyStatesAtTime(t + 0.5 * h);
    const bodiesEnd = getBodyStatesAtTime(t + h);

    _k1x.copy(vel);
    computeGravityAcceleration(pos, bodies0, _gravAcc);
    _k1v.copy(_gravAcc).add(nonGravAccel);

    _tmpPos.copy(pos).addScaledVector(_k1x, 0.5 * h);
    _k2x.copy(vel).addScaledVector(_k1v, 0.5 * h);
    computeGravityAcceleration(_tmpPos, bodiesHalf, _gravAcc);
    _k2v.copy(_gravAcc).add(nonGravAccel);

    _tmpPos.copy(pos).addScaledVector(_k2x, 0.5 * h);
    _k3x.copy(vel).addScaledVector(_k2v, 0.5 * h);
    computeGravityAcceleration(_tmpPos, bodiesHalf, _gravAcc);
    _k3v.copy(_gravAcc).add(nonGravAccel);

    _tmpPos.copy(pos).addScaledVector(_k3x, h);
    _k4x.copy(vel).addScaledVector(_k3v, h);
    computeGravityAcceleration(_tmpPos, bodiesEnd, _gravAcc);
    _k4v.copy(_gravAcc).add(nonGravAccel);

    const h6 = h / 6;
    pos.x += h6 * (_k1x.x + 2 * _k2x.x + 2 * _k3x.x + _k4x.x);
    pos.y += h6 * (_k1x.y + 2 * _k2x.y + 2 * _k3x.y + _k4x.y);
    pos.z += h6 * (_k1x.z + 2 * _k2x.z + 2 * _k3x.z + _k4x.z);

    vel.x += h6 * (_k1v.x + 2 * _k2v.x + 2 * _k3v.x + _k4v.x);
    vel.y += h6 * (_k1v.y + 2 * _k2v.y + 2 * _k3v.y + _k4v.y);
    vel.z += h6 * (_k1v.z + 2 * _k2v.z + 2 * _k3v.z + _k4v.z);
  }
}

const _relR = new THREE.Vector3();
const _relV = new THREE.Vector3();
const _hVec = new THREE.Vector3();
const _eVec = new THREE.Vector3();
const _qDir = new THREE.Vector3();

/**
 * Calcule les éléments képlériens instantanés par rapport au corps dominant.
 */
export function computeOrbitalElements(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  dominant: BodyState,
): OrbitalElements {
  const mu = dominant.data.mu;
  const R = dominant.data.radius;

  _relR.copy(pos).sub(dominant.position);
  _relV.copy(vel).sub(dominant.velocity);

  const r = Math.max(1, _relR.length());
  const vSq = _relV.lengthSq();
  const rDotV = _relR.dot(_relV);

  _hVec.crossVectors(_relR, _relV);
  const hMag = _hVec.length();

  _eVec
    .copy(_relR)
    .multiplyScalar(vSq - mu / r)
    .addScaledVector(_relV, -rDotV)
    .divideScalar(mu);

  const e = _eVec.length();
  const p = (hMag * hMag) / mu;

  const energy = 0.5 * vSq - mu / r;
  const a = Math.abs(energy) > 1e-3 ? -mu / (2 * energy) : Infinity;

  const rp = e < 1 && Number.isFinite(a) ? a * (1 - e) : p / (1 + e);
  const ra = e < 0.9999 && a > 0 ? a * (1 + e) : Infinity;

  const periapsisAlt = rp - R;
  const apoapsisAlt = Number.isFinite(ra) ? ra - R : Infinity;
  const periodSec =
    e < 0.9999 && a > 0 ? 2 * Math.PI * Math.sqrt((a * a * a) / mu) : Infinity;

  const normalDir =
    hMag > 1e-3 ? _hVec.clone().divideScalar(hMag) : new THREE.Vector3(0, 1, 0);
  const inclinationDeg = THREE.MathUtils.radToDeg(
    Math.acos(THREE.MathUtils.clamp(normalDir.y, -1, 1)),
  );

  const eccentricityDir =
    e > 1e-4 ? _eVec.clone().divideScalar(e) : _relR.clone().normalize();

  let trueAnomaly = 0;
  if (hMag > 1e-3) {
    _qDir.crossVectors(normalDir, eccentricityDir).normalize();
    const xOrb = _relR.dot(eccentricityDir);
    const yOrb = _relR.dot(_qDir);
    trueAnomaly = Math.atan2(yOrb, xOrb);
  }

  let timeToPeriapsis = Infinity;
  let timeToApoapsis = Infinity;
  if (e < 0.9999 && Number.isFinite(periodSec)) {
    const E =
      2 *
      Math.atan2(
        Math.sqrt(1 - e) * Math.sin(trueAnomaly * 0.5),
        Math.sqrt(1 + e) * Math.cos(trueAnomaly * 0.5),
      );
    const M = ((E - e * Math.sin(E)) + 2 * Math.PI) % (2 * Math.PI);
    const n = (2 * Math.PI) / periodSec;
    timeToPeriapsis = ((2 * Math.PI - M) % (2 * Math.PI)) / n;
    const dMApo = (Math.PI - M + 2 * Math.PI) % (2 * Math.PI);
    timeToApoapsis = dMApo / n;
  }

  const atmoLimit = dominant.data.atmosphere?.maxHeight ?? 0;
  const isOrbitAchieved =
    e < 1 && periapsisAlt > Math.max(atmoLimit, 10_000) && apoapsisAlt < dominant.data.soiRadius;

  return {
    bodyId: dominant.data.id,
    bodyName: dominant.data.name,
    semiMajorAxis: a,
    eccentricity: e,
    periapsisAlt,
    apoapsisAlt,
    periodSec,
    inclinationDeg,
    timeToApoapsis,
    timeToPeriapsis,
    eccentricityDir,
    normalDir,
    semiLatusRectum: p,
    trueAnomaly,
    isOrbitAchieved,
  };
}

/**
 * Échantillonne la conique orbitale (ellipse ou hyperbole) en coordonnées relatives au corps dominant.
 */
export function sampleOrbitTrajectory(
  elements: OrbitalElements,
  segments = 160,
): {
  points: THREE.Vector3[];
  apoapsisRelPos: THREE.Vector3 | null;
  periapsisRelPos: THREE.Vector3 | null;
} {
  const { eccentricity: e, semiLatusRectum: p, eccentricityDir: eHat, normalDir: hHat } = elements;
  const qHat = new THREE.Vector3().crossVectors(hHat, eHat).normalize();
  const points: THREE.Vector3[] = [];

  if (p < 1000) {
    return { points, apoapsisRelPos: null, periapsisRelPos: null };
  }

  const maxNu = e < 0.99 ? Math.PI : Math.acos(THREE.MathUtils.clamp(-1 / e + 0.05, -0.99, 0.99));

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const nu = e < 0.99 ? t * Math.PI * 2 : -maxNu + t * (2 * maxNu);
    const denom = 1 + e * Math.cos(nu);
    if (denom <= 0.01) continue;
    const r = p / denom;
    if (r > 6e12) continue;

    const pt = new THREE.Vector3()
      .addScaledVector(eHat, r * Math.cos(nu))
      .addScaledVector(qHat, r * Math.sin(nu));
    points.push(pt);
  }

  const rPeri = p / (1 + e);
  const periapsisRelPos = eHat.clone().multiplyScalar(rPeri);

  let apoapsisRelPos: THREE.Vector3 | null = null;
  if (e < 0.995) {
    const rApo = p / (1 - e);
    apoapsisRelPos = eHat.clone().multiplyScalar(-rApo);
  }

  return { points, apoapsisRelPos, periapsisRelPos };
}

export function getOrbitalFrameDirections(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  dominant: BodyState,
): {
  prograde: THREE.Vector3;
  retrograde: THREE.Vector3;
  normal: THREE.Vector3;
  antinormal: THREE.Vector3;
  radialOut: THREE.Vector3;
  radialIn: THREE.Vector3;
} {
  const relR = pos.clone().sub(dominant.position);
  const relV = vel.clone().sub(dominant.velocity);

  const radialOut = relR.lengthSq() > 1 ? relR.clone().normalize() : new THREE.Vector3(0, 1, 0);
  const radialIn = radialOut.clone().negate();

  const prograde =
    relV.lengthSq() > 1 ? relV.clone().normalize() : new THREE.Vector3(1, 0, 0);
  const retrograde = prograde.clone().negate();

  const h = new THREE.Vector3().crossVectors(relR, relV);
  const normal = h.lengthSq() > 1 ? h.normalize() : new THREE.Vector3(0, 0, 1);
  const antinormal = normal.clone().negate();

  return {
    prograde,
    retrograde,
    normal,
    antinormal,
    radialOut,
    radialIn,
  };
}

export interface DestinationPrediction {
  targetBodyId: string;
  targetBodyName: string;
  status:
    | 'launchpad'
    | 'ascent'
    | 'reentry'
    | 'orbit'
    | 'moon_encounter'
    | 'moon_descent'
    | 'escape';
  summaryLabel: string;
  detailLabel: string;
  moonDistanceM: number;
  moonClosingSpeed: number;
  encounterWorldPos: THREE.Vector3 | null;
  predictedPeriapsisM: number | null;
  timeToArrivalSec: number | null;
}

function fmtShortAlt(m: number): string {
  if (!Number.isFinite(m)) return '∞';
  if (Math.abs(m) >= 1_000_000_000) return `${(m / 1_000_000_000).toFixed(1)} Gm`;
  if (Math.abs(m) >= 1_000_000) return `${(m / 1_000_000).toFixed(1)} Mm`;
  if (Math.abs(m) >= 1_000) return `${Math.round(m / 1_000)} km`;
  return `${Math.round(m)} m`;
}

function fmtShortDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '--';
  if (sec < 60) return `${Math.round(sec)} s`;
  if (sec < 3600) return `${Math.round(sec / 60)} min`;
  const h = Math.floor(sec / 3600);
  if (h < 48) return `${h} h ${Math.round((sec % 3600) / 60)} min`;
  const d = Math.floor(h / 24);
  return `${d} j ${h % 24} h`;
}

/**
 * Prédit en direct sur quelle planète ou lune la fusée arrive le long de sa trajectoire.
 */
export function predictTrajectoryDestination(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  simTime: number,
  onLaunchpad: boolean,
  currentDominant: BodyState,
  currentElements: OrbitalElements,
): DestinationPrediction {
  const nowBodies = getBodyStatesAtTime(simTime);
  const moonNow = nowBodies.get('moon')!;
  const toCraftFromMoon = pos.clone().sub(moonNow.position);
  const moonDistCenter = toCraftFromMoon.length();
  const moonDistanceM = Math.max(0, moonDistCenter - moonNow.data.radius);
  const relMoonVel = vel.clone().sub(moonNow.velocity);
  const moonClosingSpeed =
    moonDistCenter > 1 ? -relMoonVel.dot(toCraftFromMoon) / moonDistCenter : 0;

  if (onLaunchpad) {
    return {
      targetBodyId: 'earth',
      targetBodyName: 'Terre',
      status: 'launchpad',
      summaryLabel: 'Terre · Pas de tir',
      detailLabel: `Lune à ${fmtShortAlt(moonDistanceM)}`,
      moonDistanceM,
      moonClosingSpeed,
      encounterWorldPos: null,
      predictedPeriapsisM: null,
      timeToArrivalSec: null,
    };
  }

  // Si on est déjà dans l'espace interplanétaire (SOI Soleil)
  if (currentDominant.data.id === 'sun') {
    const p = pos.clone();
    const v = vel.clone();
    const zeroNonGrav = new THREE.Vector3();
    let t = simTime;
    let elapsed = 0;

    let closestPlanet: BodyState | null = null;
    let closestDist = Infinity;

    for (let i = 0; i < 145; i++) {
      const stepDt = i < 35 ? 86_400 : i < 85 ? 432_000 : 1_728_000; // 1j -> 5j -> 20j (~5 ans)
      integrateRk4Orbital(p, v, zeroNonGrav, t, stepDt);
      t += stepDt;
      elapsed += stepDt;

      const futBodies = getBodyStatesAtTime(t);
      for (const b of futBodies.values()) {
        if (b.data.parentId !== 'sun') continue;
        const d = p.distanceTo(b.position);
        if (d <= b.data.soiRadius) {
          const bElems = computeOrbitalElements(p, v, b);
          return {
            targetBodyId: b.data.id,
            targetBodyName: b.data.name,
            status: 'moon_encounter',
            summaryLabel: `Arrivée prévue : ${b.data.name}`,
            detailLabel: `SOI dans ${fmtShortDuration(elapsed)} · Pe ${fmtShortAlt(bElems.periapsisAlt)}`,
            moonDistanceM,
            moonClosingSpeed,
            encounterWorldPos: p.clone(),
            predictedPeriapsisM: bElems.periapsisAlt,
            timeToArrivalSec: elapsed,
          };
        }
        if (d < closestDist) {
          closestDist = d;
          closestPlanet = b;
        }
      }
    }

    return {
      targetBodyId: closestPlanet?.data.id ?? 'sun',
      targetBodyName: closestPlanet?.data.name ?? 'Soleil',
      status: 'escape',
      summaryLabel: 'Orbite solaire (Soleil)',
      detailLabel: closestPlanet
        ? `Plus proche : ${closestPlanet.data.name} (${fmtShortAlt(closestDist)})`
        : 'Espace interplanétaire',
      moonDistanceM,
      moonClosingSpeed,
      encounterWorldPos: null,
      predictedPeriapsisM: currentElements.periapsisAlt,
      timeToArrivalSec: null,
    };
  }

  // Si on est dans la SOI de la Lune ou d'une autre planète que la Terre
  if (currentDominant.data.id !== 'earth') {
    const atmoLimit = currentDominant.data.atmosphere?.maxHeight ?? 5_000;
    if (currentElements.periapsisAlt < atmoLimit) {
      return {
        targetBodyId: currentDominant.data.id,
        targetBodyName: currentDominant.data.name,
        status: 'moon_descent',
        summaryLabel: `Arrivée : ${currentDominant.data.name} (Descente)`,
        detailLabel: `Pe ${fmtShortAlt(currentElements.periapsisAlt)}`,
        moonDistanceM,
        moonClosingSpeed,
        encounterWorldPos: null,
        predictedPeriapsisM: currentElements.periapsisAlt,
        timeToArrivalSec: Number.isFinite(currentElements.timeToPeriapsis)
          ? currentElements.timeToPeriapsis
          : null,
      };
    }
    if (currentElements.eccentricity >= 1 || currentElements.apoapsisAlt > currentDominant.data.soiRadius) {
      return {
        targetBodyId: currentDominant.data.parentId ?? 'sun',
        targetBodyName: currentDominant.data.parentId === 'earth' ? 'Terre' : 'Soleil',
        status: 'reentry',
        summaryLabel: `Sortie ${currentDominant.data.name} → ${
          currentDominant.data.parentId === 'earth' ? 'Terre' : 'Système solaire'
        }`,
        detailLabel: `Trajectoire de sortie (e = ${currentElements.eccentricity.toFixed(2)})`,
        moonDistanceM,
        moonClosingSpeed,
        encounterWorldPos: null,
        predictedPeriapsisM: null,
        timeToArrivalSec: null,
      };
    }
    return {
      targetBodyId: currentDominant.data.id,
      targetBodyName: currentDominant.data.name,
      status: 'orbit',
      summaryLabel: `En orbite : ${currentDominant.data.name}`,
      detailLabel: `Ap ${fmtShortAlt(currentElements.apoapsisAlt)} · Pe ${fmtShortAlt(currentElements.periapsisAlt)}`,
      moonDistanceM,
      moonClosingSpeed,
      encounterWorldPos: null,
      predictedPeriapsisM: currentElements.periapsisAlt,
      timeToArrivalSec: null,
    };
  }

  // Dans la SOI de la Terre : propagation rapide pour détecter Lune / Rentrée / Évasion
  const earth = CELESTIAL_BODIES.earth;
  const moon = CELESTIAL_BODIES.moon;
  const apoHigh = currentElements.apoapsisAlt > 120_000_000 || currentElements.eccentricity >= 0.92;
  const maxHorizonSec = apoHigh ? 450_000 : 12_000;
  const maxSteps = apoHigh ? 110 : 40;

  const p = pos.clone();
  const v = vel.clone();
  const zeroNonGrav = new THREE.Vector3();
  let t = simTime;
  let elapsed = 0;

  let minMoonDist = moonDistanceM;
  let impactEarthSec: number | null = null;

  for (let i = 0; i < maxSteps && elapsed < maxHorizonSec; i++) {
    const futBodiesNow = getBodyStatesAtTime(t);
    const futEarthNow = futBodiesNow.get('earth')!;
    const rEarth = p.distanceTo(futEarthNow.position);
    const stepDt = rEarth < earth.radius + 400_000 ? 60 : rEarth < 50_000_000 ? 600 : 3_600;
    integrateRk4Orbital(p, v, zeroNonGrav, t, stepDt);
    t += stepDt;
    elapsed += stepDt;

    const futBodies = getBodyStatesAtTime(t);
    const futMoon = futBodies.get('moon')!;
    const dMoon = p.distanceTo(futMoon.position);

    if (dMoon - moon.radius < minMoonDist) {
      minMoonDist = dMoon - moon.radius;
    }

    if (dMoon <= moon.soiRadius) {
      const moonElems = computeOrbitalElements(p, v, futMoon);
      const isImpact = moonElems.periapsisAlt < 0;
      return {
        targetBodyId: 'moon',
        targetBodyName: 'Lune',
        status: 'moon_encounter',
        summaryLabel: isImpact ? 'Impact prévu : Lune' : 'Arrivée prévue : Lune',
        detailLabel: `SOI dans ${fmtShortDuration(elapsed)} · Pe ${fmtShortAlt(moonElems.periapsisAlt)}`,
        moonDistanceM,
        moonClosingSpeed,
        encounterWorldPos: p.clone(),
        predictedPeriapsisM: moonElems.periapsisAlt,
        timeToArrivalSec: elapsed,
      };
    }

    const futEarth = futBodies.get('earth')!;
    const altEarth = p.distanceTo(futEarth.position) - earth.radius;
    if (altEarth < 110_000 && elapsed > 30 && impactEarthSec === null) {
      impactEarthSec = elapsed;
      break;
    }

    if (p.distanceTo(futEarth.position) > earth.soiRadius) {
      return {
        targetBodyId: 'sun',
        targetBodyName: 'Système solaire',
        status: 'escape',
        summaryLabel: 'Évasion Terre → Espace solaire',
        detailLabel: `Sortie SOI dans ${fmtShortDuration(elapsed)} (Vers Soleil / Mars)`,
        moonDistanceM,
        moonClosingSpeed,
        encounterWorldPos: p.clone(),
        predictedPeriapsisM: null,
        timeToArrivalSec: elapsed,
      };
    }
  }

  if (currentElements.isOrbitAchieved) {
    const moonHint =
      moonClosingSpeed > 50 && currentElements.apoapsisAlt > 150_000_000
        ? ` · Approche Lune (${fmtShortAlt(minMoonDist)})`
        : '';
    return {
      targetBodyId: 'earth',
      targetBodyName: 'Terre',
      status: 'orbit',
      summaryLabel: 'En orbite : Terre',
      detailLabel: `Ap ${fmtShortAlt(currentElements.apoapsisAlt)} · Pe ${fmtShortAlt(currentElements.periapsisAlt)}${moonHint}`,
      moonDistanceM,
      moonClosingSpeed,
      encounterWorldPos: null,
      predictedPeriapsisM: currentElements.periapsisAlt,
      timeToArrivalSec: null,
    };
  }

  if (currentElements.eccentricity >= 1 || currentElements.apoapsisAlt > earth.soiRadius) {
    return {
      targetBodyId: 'sun',
      targetBodyName: 'Système solaire',
      status: 'escape',
      summaryLabel: 'Évasion : Terre → Espace solaire',
      detailLabel: `Trajectoire hyperbolique (e = ${currentElements.eccentricity.toFixed(2)})`,
      moonDistanceM,
      moonClosingSpeed,
      encounterWorldPos: null,
      predictedPeriapsisM: null,
      timeToArrivalSec: null,
    };
  }

  const suborbital = currentElements.apoapsisAlt < 140_000;
  return {
    targetBodyId: 'earth',
    targetBodyName: 'Terre',
    status: suborbital ? 'ascent' : 'reentry',
    summaryLabel: suborbital ? 'Vol atmosphérique : Terre' : 'Retour prévu : Terre',
    detailLabel:
      impactEarthSec !== null
        ? `Rentrée dans ${fmtShortDuration(impactEarthSec)} · Ap ${fmtShortAlt(currentElements.apoapsisAlt)}`
        : `Ap ${fmtShortAlt(currentElements.apoapsisAlt)} · Pe ${fmtShortAlt(currentElements.periapsisAlt)}`,
    moonDistanceM,
    moonClosingSpeed,
    encounterWorldPos: null,
    predictedPeriapsisM: currentElements.periapsisAlt,
    timeToArrivalSec: impactEarthSec,
  };
}

export const EARTH_RADIUS = CELESTIAL_BODIES.earth.radius;
