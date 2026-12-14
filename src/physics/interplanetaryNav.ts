import * as THREE from 'three';
import { CELESTIAL_BODIES, CelestialBodyData } from '../data/planetaryData';
import {
  BodyState,
  getBodyStatesAtTime,
  getOrbitalFrameDirections,
  OrbitalElements,
} from './orbitalPhysics';

export interface HohmannTransferPlan {
  targetId: string;
  targetName: string;
  departureDv: number;
  captureDv: number;
  totalEstimatedDv: number;
  transferDurationSec: number;
  phaseAngleDeg: number;
  requiredPhaseAngleDeg: number;
  isWindowGood: boolean;
  recommendedBurnDir: THREE.Vector3;
  transferArcWorld: THREE.Vector3[];
}

export interface TransferGuidanceCommand {
  desiredForward: THREE.Vector3;
  throttle: number;
  phaseLabel: string;
  suggestedMaxWarp: number;
  arrivedInOrbit: boolean;
}

function stumpffC(z: number): number {
  if (z > 1e-6) {
    const s = Math.sqrt(z);
    return (1 - Math.cos(s)) / z;
  }
  if (z < -1e-6) {
    const s = Math.sqrt(-z);
    return (Math.cosh(s) - 1) / -z;
  }
  return 0.5 - z / 24 + (z * z) / 720;
}

function stumpffS(z: number): number {
  if (z > 1e-6) {
    const s = Math.sqrt(z);
    return (s - Math.sin(s)) / (z * s);
  }
  if (z < -1e-6) {
    const s = Math.sqrt(-z);
    return (Math.sinh(s) - s) / (-z * s);
  }
  return 1 / 6 - z / 120 + (z * z) / 5040;
}

/**
 * Solveur de Lambert universel (prograde dans le plan XZ) reliant r1Vec à r2Vec en dt secondes.
 */
export function solveLambertXZ(
  r1Vec: THREE.Vector3,
  r2Vec: THREE.Vector3,
  dt: number,
  mu: number,
): THREE.Vector3 | null {
  const r1 = r1Vec.length();
  const r2 = r2Vec.length();
  if (r1 < 1000 || r2 < 1000 || dt <= 1) return null;

  const cosDTheta = THREE.MathUtils.clamp(
    (r1Vec.x * r2Vec.x + r1Vec.z * r2Vec.z) / (r1 * r2),
    -0.9998,
    0.9998,
  );
  // Dans getBodyStatesAtTime : x = cos(a)R, z = -sin(a)R -> crossY < 0 correspond au sens prograde (< 180°)
  const crossY = r1Vec.x * r2Vec.z - r1Vec.z * r2Vec.x;
  let dTheta = crossY <= 0 ? Math.acos(cosDTheta) : 2 * Math.PI - Math.acos(cosDTheta);
  if (Math.abs(dTheta - Math.PI) < 0.04) {
    dTheta += dTheta >= Math.PI ? 0.05 : -0.05;
  }

  const denom = 1 - Math.cos(dTheta);
  if (denom < 1e-6) return null;

  const A = Math.sin(dTheta) * Math.sqrt((r1 * r2) / denom);
  if (Math.abs(A) < 1e-6) return null;

  const evalY = (z: number) => {
    const c = stumpffC(z);
    const s = stumpffS(z);
    if (c <= 1e-9) return -1;
    return r1 + r2 + (A * (z * s - 1)) / Math.sqrt(c);
  };

  const evalT = (z: number) => {
    const c = stumpffC(z);
    const s = stumpffS(z);
    const y = evalY(z);
    if (y <= 0 || c <= 1e-9) return NaN;
    return (Math.pow(y / c, 1.5) * s + A * Math.sqrt(y)) / Math.sqrt(mu);
  };

  // Trouver la borne inférieure zLow où y(z) > 0
  let zLow = -4 * Math.PI;
  while (evalY(zLow) <= 0 && zLow < 4 * Math.PI * Math.PI - 0.1) {
    zLow += 0.25;
  }
  let zHigh = 4 * Math.PI * Math.PI - 0.05;
  const sqrtMu = Math.sqrt(mu);

  let zMid = 0;
  for (let i = 0; i < 64; i++) {
    zMid = 0.5 * (zLow + zHigh);
    const tMid = evalT(zMid);
    if (!Number.isFinite(tMid)) {
      zLow = zMid;
      continue;
    }
    if (Math.abs(tMid - dt) / dt < 1e-5) break;
    if (tMid < dt) zLow = zMid;
    else zHigh = zMid;
  }

  const yFinal = evalY(zMid);
  if (yFinal <= 0) return null;

  const f = 1 - yFinal / r1;
  const g = A * Math.sqrt(yFinal / mu);
  if (Math.abs(g) < 1e-3 || !Number.isFinite(g)) return null;

  const v1 = new THREE.Vector3(
    (r2Vec.x - f * r1Vec.x) / g,
    (r2Vec.y - f * r1Vec.y) / g,
    (r2Vec.z - f * r1Vec.z) / g,
  );
  void sqrtMu;
  return v1;
}

function getTargetOrbitRadiusAroundParent(target: CelestialBodyData): number {
  if (target.atmosphere) {
    return target.radius + Math.max(220_000, target.atmosphere.maxHeight * 1.45);
  }
  return target.radius + 140_000;
}

/**
 * Calcule le plan de transfert de Hohmann et la fenêtre de phase vers l'astre cible.
 */
export function computeHohmannPlan(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  simTime: number,
  dominant: BodyState,
  targetId: string,
  bodies: Map<string, BodyState>,
): HohmannTransferPlan | null {
  const targetState = bodies.get(targetId);
  const sunState = bodies.get('sun')!;
  const earthState = bodies.get('earth')!;
  if (!targetState) return null;

  // Cas 1 : déjà dans la SOI de la cible -> manœuvre de capture/circularisation
  if (dominant.data.id === targetId) {
    const dirs = getOrbitalFrameDirections(pos, vel, dominant);
    const rNow = Math.max(dominant.data.radius + 50_000, pos.distanceTo(dominant.position));
    const vCirc = Math.sqrt(dominant.data.mu / rNow);
    const vNow = vel.distanceTo(dominant.velocity);
    return {
      targetId,
      targetName: targetState.data.name,
      departureDv: 0,
      captureDv: Math.abs(vNow - vCirc),
      totalEstimatedDv: Math.abs(vNow - vCirc),
      transferDurationSec: 0,
      phaseAngleDeg: 0,
      requiredPhaseAngleDeg: 0,
      isWindowGood: true,
      recommendedBurnDir: vNow > vCirc ? dirs.retrograde : dirs.prograde,
      transferArcWorld: [],
    };
  }

  // Cas 2 : Terre -> Lune
  if (targetId === 'moon' && (dominant.data.id === 'earth' || dominant.data.id === 'moon')) {
    const r1 = Math.max(earthState.data.radius + 200_000, pos.distanceTo(earthState.position));
    const r2 = targetState.data.orbitRadius;
    const muE = earthState.data.mu;
    const aT = 0.5 * (r1 + r2);
    const tTrans = Math.PI * Math.sqrt((aT * aT * aT) / muE);

    const vCirc1 = Math.sqrt(muE / r1);
    const vTrans1 = Math.sqrt(muE * (2 / r1 - 1 / aT));
    const depDv = Math.max(0, vTrans1 - vCirc1);

    const vTrans2 = Math.sqrt(muE * (2 / r2 - 1 / aT));
    const vMoon = Math.sqrt(muE / r2);
    const vInfMoon = Math.abs(vMoon - vTrans2);
    const rCapMoon = targetState.data.radius + 100_000;
    const capDv = Math.max(
      0,
      Math.sqrt(vInfMoon * vInfMoon + (2 * targetState.data.mu) / rCapMoon) -
        Math.sqrt(targetState.data.mu / rCapMoon),
    );

    const pCraft = pos.clone().sub(earthState.position);
    const pMoon = targetState.position.clone().sub(earthState.position);
    const aCraft = Math.atan2(-pCraft.z, pCraft.x);
    const aMoon = Math.atan2(-pMoon.z, pMoon.x);
    const phaseDeg =
      (((THREE.MathUtils.radToDeg(aMoon - aCraft) % 360) + 540) % 360) - 180;
    const reqDeg = 180 * (1 - Math.pow(aT / r2, 1.5));

    const futureMoon = getBodyStatesAtTime(simTime + tTrans).get('moon')!;
    const vReq = solveLambertXZ(
      pos.clone().sub(earthState.position),
      futureMoon.position.clone().sub(earthState.position),
      tTrans,
      muE,
    );
    const relV = vel.clone().sub(earthState.velocity);
    const burnDir = vReq ? vReq.clone().sub(relV).normalize() : pMoon.clone().normalize();

    const arc: THREE.Vector3[] = [];
    const eDir = pCraft.clone().normalize();
    const qDir = new THREE.Vector3(0, 1, 0).cross(eDir).normalize();
    const eArc = (r2 - r1) / (r2 + r1);
    const pArc = aT * (1 - eArc * eArc);
    for (let i = 0; i <= 48; i++) {
      const nu = (i / 48) * Math.PI;
      const rad = pArc / (1 + eArc * Math.cos(nu));
      arc.push(
        earthState.position
          .clone()
          .addScaledVector(eDir, rad * Math.cos(nu))
          .addScaledVector(qDir, -rad * Math.sin(nu)),
      );
    }

    return {
      targetId,
      targetName: targetState.data.name,
      departureDv: depDv,
      captureDv: capDv,
      totalEstimatedDv: depDv + capDv,
      transferDurationSec: tTrans,
      phaseAngleDeg: phaseDeg,
      requiredPhaseAngleDeg: reqDeg,
      isWindowGood: Math.abs(phaseDeg - reqDeg) < 22,
      recommendedBurnDir: burnDir,
      transferArcWorld: arc,
    };
  }

  // Cas 3 : Transfert héliocentrique entre planètes (ou Soleil)
  const originBody =
    dominant.data.parentId === 'sun'
      ? dominant
      : dominant.data.parentId === 'earth'
        ? earthState
        : sunState;

  const r1Vec =
    dominant.data.id === 'sun'
      ? pos.clone().sub(sunState.position)
      : originBody.position.clone().sub(sunState.position);
  const r1 = Math.max(1e9, r1Vec.length());
  const r2 =
    targetId === 'sun'
      ? CELESTIAL_BODIES.mercury.orbitRadius * 0.45
      : targetState.data.parentId === 'earth'
        ? earthState.data.orbitRadius
        : targetState.data.orbitRadius;

  const muSun = sunState.data.mu;
  const aT = 0.5 * (r1 + r2);
  const tTrans = Math.PI * Math.sqrt((aT * aT * aT) / muSun);

  const v1Orb = Math.sqrt(muSun / r1);
  const v1Trans = Math.sqrt(muSun * (2 / r1 - 1 / aT));
  const vInfDep = Math.abs(v1Trans - v1Orb);

  let depDv = vInfDep;
  if (dominant.data.id !== 'sun') {
    const rPark = Math.max(dominant.data.radius + 140_000, pos.distanceTo(dominant.position));
    const vPark = Math.sqrt(dominant.data.mu / rPark);
    const vHyp = Math.sqrt(vInfDep * vInfDep + (2 * dominant.data.mu) / rPark);
    depDv = Math.max(0, vHyp - vPark);
  }

  const v2Orb = Math.sqrt(muSun / r2);
  const v2Trans = Math.sqrt(muSun * (2 / r2 - 1 / aT));
  const vInfArr = Math.abs(v2Orb - v2Trans);
  const rCap = getTargetOrbitRadiusAroundParent(targetState.data);
  const capDv =
    targetId === 'sun'
      ? vInfArr
      : Math.max(
          0,
          Math.sqrt(vInfArr * vInfArr + (2 * targetState.data.mu) / rCap) -
            Math.sqrt(targetState.data.mu / rCap),
        );

  const pTargetNow = targetState.position.clone().sub(sunState.position);
  const aOrig = Math.atan2(-r1Vec.z, r1Vec.x);
  const aTarg = Math.atan2(-pTargetNow.z, pTargetNow.x);
  const phaseDeg = (((THREE.MathUtils.radToDeg(aTarg - aOrig) % 360) + 540) % 360) - 180;
  const reqDeg =
    (((180 * (1 - Math.pow(aT / r2, 1.5)) + 540) % 360) - 180);

  const futTarget = getBodyStatesAtTime(simTime + tTrans).get(
    targetState.data.parentId === 'earth' ? 'earth' : targetId,
  )!;
  const lambertTarget = futTarget.position.clone().sub(sunState.position);
  const vHelioReq = solveLambertXZ(r1Vec, lambertTarget, tTrans, muSun);
  const burnDir = vHelioReq
    ? vHelioReq.clone().sub(vel).normalize()
    : lambertTarget.clone().sub(r1Vec).normalize();

  // Échantillonner un arc de transfert sur la carte
  const arc: THREE.Vector3[] = [];
  if (vHelioReq) {
    const r0 = r1Vec.clone();
    const v0 = vHelioReq.clone();
    const h = new THREE.Vector3().crossVectors(r0, v0);
    const hMag = h.length();
    if (hMag > 1e5) {
      const hHat = h.clone().divideScalar(hMag);
      const eVec = r0
        .clone()
        .multiplyScalar(v0.lengthSq() - muSun / r0.length())
        .addScaledVector(v0, -r0.dot(v0))
        .divideScalar(muSun);
      const e = eVec.length();
      const p = (hMag * hMag) / muSun;
      const eHat = e > 1e-4 ? eVec.clone().divideScalar(e) : r0.clone().normalize();
      const qHat = new THREE.Vector3().crossVectors(hHat, eHat).normalize();
      const nu1 = Math.atan2(r0.dot(qHat), r0.dot(eHat));
      const nu2 = Math.atan2(lambertTarget.dot(qHat), lambertTarget.dot(eHat));
      let dNu = nu2 - nu1;
      if (dNu <= 0) dNu += Math.PI * 2;
      for (let i = 0; i <= 60; i++) {
        const nu = nu1 + (i / 60) * dNu;
        const denom = 1 + e * Math.cos(nu);
        if (denom <= 0.05) continue;
        const r = p / denom;
        arc.push(
          sunState.position
            .clone()
            .addScaledVector(eHat, r * Math.cos(nu))
            .addScaledVector(qHat, r * Math.sin(nu)),
        );
      }
    }
  }

  return {
    targetId,
    targetName: targetState.data.name,
    departureDv: depDv,
    captureDv: capDv,
    totalEstimatedDv: depDv + capDv,
    transferDurationSec: tTrans,
    phaseAngleDeg: phaseDeg,
    requiredPhaseAngleDeg: reqDeg,
    isWindowGood: Math.abs(phaseDeg - reqDeg) < 25,
    recommendedBurnDir: burnDir,
    transferArcWorld: arc,
  };
}

export function computeSuggestedArrivalTime(
  pos: THREE.Vector3,
  simTime: number,
  dominant: BodyState,
  targetId: string,
  bodies: Map<string, BodyState>,
): number | null {
  const targetState = bodies.get(targetId);
  const sunState = bodies.get('sun')!;
  if (!targetState) return null;

  if (dominant.data.id === 'earth' && targetId === 'moon') {
    return simTime + 360_000;
  }

  if (targetId === dominant.data.id) return null;

  const r1Vec = pos.clone().sub(sunState.position);
  const r1 = Math.max(1e9, r1Vec.length());
  const r2 = targetState.data.parentId === 'earth' ? earthOrbitFallback(bodies) : targetState.data.orbitRadius;
  const aT = 0.5 * (r1 + r2);
  const tHohmann = Math.PI * Math.sqrt((aT * aT * aT) / sunState.data.mu);
  const distToTarget = pos.distanceTo(targetState.position);
  // Garder les voyages vers les géantes externes fluides (~5 ans max ~ 1.5e8 s = 15s à ×10M)
  const tFlight = THREE.MathUtils.clamp(
    Math.max(distToTarget / 42_000, tHohmann * 0.52),
    120_000,
    155_000_000,
  );
  return simTime + tFlight;
}

function earthOrbitFallback(bodies: Map<string, BodyState>): number {
  return bodies.get('earth')?.data.orbitRadius ?? CELESTIAL_BODIES.earth.orbitRadius;
}

/**
 * Pilote automatique de transfert interplanétaire (évasion -> croisière Lambert -> capture orbitale).
 */
export function computeTransferAutopilot(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  simTime: number,
  dominant: BodyState,
  elements: OrbitalElements,
  targetId: string,
  bodies: Map<string, BodyState>,
  lockedArrivalTime?: number | null,
): TransferGuidanceCommand {
  const targetState = bodies.get(targetId);
  const sunState = bodies.get('sun')!;
  const dirs = getOrbitalFrameDirections(pos, vel, dominant);

  if (!targetState) {
    return {
      desiredForward: dirs.prograde,
      throttle: 0,
      phaseLabel: 'Cible inconnue',
      suggestedMaxWarp: 1,
      arrivedInOrbit: false,
    };
  }

  // 1. Si on est déjà dans la SOI de la cible -> Capture & Circularisation !
  if (dominant.data.id === targetId) {
    const safeMinAlt = targetState.data.atmosphere
      ? Math.max(180_000, targetState.data.atmosphere.maxHeight * 1.4)
      : 80_000;

    if (
      elements.eccentricity < 0.28 &&
      elements.periapsisAlt >= safeMinAlt * 0.7 &&
      elements.apoapsisAlt < targetState.data.soiRadius * 0.65
    ) {
      return {
        desiredForward: dirs.prograde,
        throttle: 0,
        phaseLabel: `En orbite : ${targetState.data.name}`,
        suggestedMaxWarp: 1_000,
        arrivedInOrbit: true,
      };
    }

    if (elements.periapsisAlt < safeMinAlt * 0.65) {
      return {
        desiredForward: dirs.radialOut,
        throttle: 0.9,
        phaseLabel: `Correction périastre (${targetState.data.name})`,
        suggestedMaxWarp: 10,
        arrivedInOrbit: false,
      };
    }

    if (
      elements.eccentricity >= 0.85 ||
      elements.apoapsisAlt > targetState.data.soiRadius * 0.7 ||
      elements.timeToPeriapsis < 1200 ||
      elements.timeToPeriapsis > elements.periodSec * 0.85
    ) {
      const rNow = pos.distanceTo(targetState.position);
      const vCirc = Math.sqrt(targetState.data.mu / Math.max(targetState.data.radius + 100_000, rNow));
      const vNow = vel.distanceTo(targetState.velocity);
      const excess = vNow - vCirc;
      const throttle =
        elements.eccentricity >= 1.0
          ? 1.0
          : THREE.MathUtils.clamp(Math.abs(excess) / 400, 0.15, 1.0);
      return {
        desiredForward: excess >= -20 ? dirs.retrograde : dirs.prograde,
        throttle,
        phaseLabel: `Capture orbitale : ${targetState.data.name}`,
        suggestedMaxWarp: 10,
        arrivedInOrbit: false,
      };
    }

    return {
      desiredForward: dirs.retrograde,
      throttle: 0,
      phaseLabel: `Approche Pe (${targetState.data.name})`,
      suggestedMaxWarp: 1_000,
      arrivedInOrbit: false,
    };
  }

  // 2. Dans la SOI du Soleil -> Guidage d'interception par Lambert vers la planète cible
  if (dominant.data.id === 'sun') {
    const r1Vec = pos.clone().sub(sunState.position);
    const pTargetNow = targetState.position.clone().sub(sunState.position);
    const distToTarget = pos.distanceTo(targetState.position);

    const arrivalT =
      lockedArrivalTime && lockedArrivalTime > simTime + 15_000
        ? lockedArrivalTime
        : (computeSuggestedArrivalTime(pos, simTime, dominant, targetId, bodies) ??
          simTime + 8_000_000);
    const tFlight = Math.max(15_000, arrivalT - simTime);

    const futTarget = getBodyStatesAtTime(arrivalT).get(
      targetState.data.parentId === 'earth' ? 'earth' : targetId,
    )!;
    const r2Vec = futTarget.position.clone().sub(sunState.position);

    const vReq = solveLambertXZ(r1Vec, r2Vec, tFlight, sunState.data.mu);
    if (!vReq) {
      const toTarget = pTargetNow.clone().sub(r1Vec).normalize();
      return {
        desiredForward: toTarget,
        throttle: 0.6,
        phaseLabel: `Cap direct : ${targetState.data.name}`,
        suggestedMaxWarp: 10,
        arrivedInOrbit: false,
      };
    }

    const deltaV = vReq.clone().sub(vel);
    const dvMag = deltaV.length();
    const deadband = distToTarget > 5e10 ? 22 : distToTarget > 5e9 ? 10 : 4;
    if (dvMag > deadband) {
      return {
        desiredForward: deltaV.clone().normalize(),
        throttle: THREE.MathUtils.clamp(dvMag / 350, 0.08, 1.0),
        phaseLabel: `Injection vers ${targetState.data.name} (Δv ${Math.round(dvMag)} m/s)`,
        suggestedMaxWarp: 10,
        arrivedInOrbit: false,
      };
    }

    const idealWarp =
      tFlight > 8e7
        ? 10_000_000
        : tFlight > 1.2e7
          ? 1_000_000
          : tFlight > 1.5e6
            ? 100_000
            : tFlight > 2e5
              ? 10_000
              : 1_000;
    return {
      desiredForward: deltaV.lengthSq() > 1 ? deltaV.normalize() : dirs.prograde,
      throttle: 0,
      phaseLabel: `Croisière vers ${targetState.data.name}`,
      suggestedMaxWarp: idealWarp,
      arrivedInOrbit: false,
    };
  }

  // 3. Dans l'orbite de la Terre vers la Lune
  if (dominant.data.id === 'earth' && targetId === 'moon') {
    const arrivalT =
      lockedArrivalTime && lockedArrivalTime > simTime + 20_000
        ? lockedArrivalTime
        : simTime + 360_000;
    const tTli = Math.max(20_000, arrivalT - simTime);
    const futMoon = getBodyStatesAtTime(arrivalT).get('moon')!;
    const r1E = pos.clone().sub(dominant.position);
    const r2E = futMoon.position.clone().sub(dominant.position);
    const vReqE = solveLambertXZ(r1E, r2E, tTli, dominant.data.mu);
    const relV = vel.clone().sub(dominant.velocity);
    const dvE = vReqE ? vReqE.clone().sub(relV) : r2E.clone().normalize().multiplyScalar(3100);
    const dvMag = dvE.length();

    if (elements.apoapsisAlt > CELESTIAL_BODIES.moon.orbitRadius * 0.85 && dvMag < 160) {
      return {
        desiredForward: dirs.prograde,
        throttle: 0,
        phaseLabel: 'Transfert lunaire en cours',
        suggestedMaxWarp: 10_000,
        arrivedInOrbit: false,
      };
    }

    const alignDot = dirs.prograde.dot(dvE.clone().normalize());
    if (alignDot > 0.72 || elements.apoapsisAlt > 5_000_000) {
      return {
        desiredForward: dvE.clone().normalize(),
        throttle: THREE.MathUtils.clamp(dvMag / 250, 0.12, 1.0),
        phaseLabel: `Injection lunaire (Δv ${Math.round(dvMag)} m/s)`,
        suggestedMaxWarp: 10,
        arrivedInOrbit: false,
      };
    }

    return {
      desiredForward: dirs.prograde,
      throttle: 0,
      phaseLabel: 'Alignement fenêtre TLI',
      suggestedMaxWarp: 100,
      arrivedInOrbit: false,
    };
  }

  // 4. Évasion d'une planète vers une autre planète (transfert héliocentrique)
  const r1Sun = dominant.position.clone().sub(sunState.position);
  const arrivalT =
    lockedArrivalTime && lockedArrivalTime > simTime + 60_000
      ? lockedArrivalTime
      : (computeSuggestedArrivalTime(pos, simTime, dominant, targetId, bodies) ??
        simTime + 20_000_000);
  const tTrans = Math.max(60_000, arrivalT - simTime);
  const futTarget = getBodyStatesAtTime(arrivalT).get(
    targetState.data.parentId === 'earth' ? 'earth' : targetId,
  )!;
  const lambertVec = solveLambertXZ(
    r1Sun,
    futTarget.position.clone().sub(sunState.position),
    tTrans,
    sunState.data.mu,
  );
  const vInfDir = lambertVec
    ? lambertVec.clone().sub(dominant.velocity).normalize()
    : dominant.velocity.clone().normalize();

  if (elements.eccentricity >= 1.12) {
    return {
      desiredForward: vInfDir,
      throttle: 0,
      phaseLabel: `Évasion ${dominant.data.name} → ${targetState.data.name}`,
      suggestedMaxWarp: 10_000,
      arrivedInOrbit: false,
    };
  }

  const alignDot = dirs.prograde.dot(vInfDir);
  if (alignDot > 0.62 || elements.apoapsisAlt > dominant.data.radius * 4) {
    const desiredBurn = dirs.prograde.clone().lerp(vInfDir, 0.45).normalize();
    return {
      desiredForward: desiredBurn,
      throttle: 1.0,
      phaseLabel: `Évasion ${dominant.data.name} vers ${targetState.data.name}`,
      suggestedMaxWarp: 10,
      arrivedInOrbit: false,
    };
  }

  return {
    desiredForward: dirs.prograde,
    throttle: 0,
    phaseLabel: `Alignement évasion (${dominant.data.name})`,
    suggestedMaxWarp: 100,
    arrivedInOrbit: false,
  };
}
