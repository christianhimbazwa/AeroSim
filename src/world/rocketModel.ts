import * as THREE from 'three';

export interface RocketVisualHandles {
  root: THREE.Group;
  stage1Group: THREE.Group;
  stage2Group: THREE.Group;
  capsuleGroup: THREE.Group;
  flame1: THREE.Mesh;
  flame2: THREE.Mesh;
  flame3: THREE.Mesh;
  reentryGlow: THREE.Mesh;
  updateVisualState: (
    activeStageIndex: number,
    throttle: number,
    pressureRatio: number,
    heatLevel: number,
    timeSec: number,
  ) => void;
}

/**
 * Modèle 3D composite de la fusée à 3 étages (+Y = nez).
 * Inclut tuyères, ailettes, hublot, panaches de flamme et halo de rentrée atmosphérique.
 */
export function createRocketModel(): RocketVisualHandles {
  const root = new THREE.Group();

  const hullWhite = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.36,
    metalness: 0.12,
  });
  const carbonDark = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.25,
  });
  const orangeAccent = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.42,
    metalness: 0.15,
  });
  const nozzleMetal = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.25,
    metalness: 0.88,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0,
  });

  // --- ÉTAGE 1 : Lanceur Principal (en bas, y de -13 à +3 relatif) ---
  const stage1Group = new THREE.Group();

  const s1Tank = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 15.2, 24), hullWhite);
  s1Tank.position.y = -5.5;
  s1Tank.castShadow = true;
  s1Tank.receiveShadow = true;
  stage1Group.add(s1Tank);

  const s1Stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.72, 1.4, 24), orangeAccent);
  s1Stripe.position.y = -1.2;
  stage1Group.add(s1Stripe);

  const s1Base = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.9, 1.4, 24), carbonDark);
  s1Base.position.y = -13.1;
  stage1Group.add(s1Base);

  // 4 ailettes aérodynamiques
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(1.3, 0);
  finShape.lineTo(0.35, 2.8);
  finShape.lineTo(0, 2.8);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelSize: 0.02,
    bevelThickness: 0.02,
  });
  finGeo.translate(0, 0, -0.07);

  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(finGeo, carbonDark);
    fin.position.set(0, -13.4, 0);
    fin.rotation.y = (i * Math.PI) / 2;
    fin.translateX(1.65);
    stage1Group.add(fin);
  }

  // Tuyère principale S1
  const bell1 = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.15, 1.8, 20, 1, true), nozzleMetal);
  bell1.material.side = THREE.DoubleSide;
  bell1.position.y = -14.6;
  stage1Group.add(bell1);

  const flameMat1 = new THREE.MeshBasicMaterial({
    color: 0xffa73b,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const flame1 = new THREE.Mesh(new THREE.ConeGeometry(1.35, 11.5, 16), flameMat1);
  flame1.rotation.x = Math.PI;
  flame1.position.y = -21.2;
  flame1.visible = false;
  stage1Group.add(flame1);

  root.add(stage1Group);

  // --- ÉTAGE 2 : Étage Orbital (y de +2.1 à +11.1) ---
  const stage2Group = new THREE.Group();

  const interstage = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.68, 1.6, 24), carbonDark);
  interstage.position.y = 2.9;
  stage2Group.add(interstage);

  const s2Tank = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 7.6, 24), hullWhite);
  s2Tank.position.y = 7.4;
  s2Tank.castShadow = true;
  stage2Group.add(s2Tank);

  const bell2 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.95, 1.5, 18, 1, true), nozzleMetal);
  bell2.position.y = 2.0;
  stage2Group.add(bell2);

  const flameMat2 = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });
  const flame2 = new THREE.Mesh(new THREE.ConeGeometry(1.05, 8.2, 16), flameMat2);
  flame2.rotation.x = Math.PI;
  flame2.position.y = -2.8;
  flame2.visible = false;
  stage2Group.add(flame2);

  root.add(stage2Group);

  // --- MODULE ORBITAL / CAPSULE (y de +11.2 à +15.8) ---
  const capsuleGroup = new THREE.Group();

  const serviceModule = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.32, 1.4, 22), carbonDark);
  serviceModule.position.y = 11.9;
  capsuleGroup.add(serviceModule);

  const capsuleCone = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.15, 2.3, 22), hullWhite);
  capsuleCone.position.y = 13.75;
  capsuleCone.castShadow = true;
  capsuleGroup.add(capsuleCone);

  const noseCap = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), orangeAccent);
  noseCap.position.y = 14.95;
  capsuleGroup.add(noseCap);

  const viewport = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), glassMat);
  viewport.position.set(0, 13.8, 0.82);
  viewport.scale.set(1.2, 0.85, 0.5);
  capsuleGroup.add(viewport);

  const bell3 = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.52, 0.8, 14), nozzleMetal);
  bell3.position.y = 10.9;
  capsuleGroup.add(bell3);

  const flameMat3 = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const flame3 = new THREE.Mesh(new THREE.ConeGeometry(0.55, 4.2, 12), flameMat3);
  flame3.rotation.x = Math.PI;
  flame3.position.y = 8.4;
  flame3.visible = false;
  capsuleGroup.add(flame3);

  root.add(capsuleGroup);

  // --- HALO DE RENTRÉE ATMOSPHÉRIQUE ---
  const reentryMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const reentryGlow = new THREE.Mesh(new THREE.ConeGeometry(3.2, 8.5, 20, 1, true), reentryMat);
  reentryGlow.position.y = 12.2;
  reentryGlow.visible = false;
  root.add(reentryGlow);

  const updateVisualState = (
    activeStageIndex: number,
    throttle: number,
    pressureRatio: number,
    heatLevel: number,
    timeSec: number,
  ) => {
    stage1Group.visible = activeStageIndex === 0;
    stage2Group.visible = activeStageIndex <= 1;
    capsuleGroup.visible = true;

    const flicker = 0.92 + Math.sin(timeSec * 58) * 0.08;
    const isThrusting = throttle > 0.01;
    const vacExpand = 1 + (1 - pressureRatio) * 0.55;

    flame1.visible = activeStageIndex === 0 && isThrusting;
    flame2.visible = activeStageIndex === 1 && isThrusting;
    flame3.visible = activeStageIndex === 2 && isThrusting;

    if (flame1.visible) {
      flame1.scale.set(0.75 + throttle * 0.45 * vacExpand, (0.35 + throttle * 0.95) * flicker, 0.75 + throttle * 0.45 * vacExpand);
    }
    if (flame2.visible) {
      flame2.scale.set(0.8 + throttle * 0.65 * vacExpand, (0.35 + throttle * 0.9) * flicker, 0.8 + throttle * 0.65 * vacExpand);
    }
    if (flame3.visible) {
      flame3.scale.set(0.8 + throttle * 0.5, (0.35 + throttle * 0.85) * flicker, 0.8 + throttle * 0.5);
    }

    reentryGlow.visible = heatLevel > 0.03;
    if (reentryGlow.visible) {
      reentryMat.opacity = Math.min(0.62, heatLevel * 0.7) * flicker;
    }
  };

  return {
    root,
    stage1Group,
    stage2Group,
    capsuleGroup,
    flame1,
    flame2,
    flame3,
    reentryGlow,
    updateVisualState,
  };
}

/**
 * Crée un pas de tir détaillé (socle béton, déflecteur, tour ombilicale rouge/blanc).
 */
export function createLaunchpadModel(): THREE.Group {
  const pad = new THREE.Group();

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.9,
    metalness: 0.05,
  });
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x3b5e3a,
    roughness: 0.94,
    metalness: 0.0,
  });
  const towerMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.55,
    metalness: 0.4,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.4,
    metalness: 0.7,
  });

  // Sol local d'aérodrome autour du pas de tir
  const apronGround = new THREE.Mesh(new THREE.CircleGeometry(1400, 48), groundMat);
  apronGround.rotation.x = -Math.PI / 2;
  apronGround.position.y = -0.15;
  apronGround.receiveShadow = true;
  pad.add(apronGround);

  // Plateforme bétonnée centrale
  const concretePad = new THREE.Mesh(new THREE.CylinderGeometry(28, 32, 1.4, 32), concreteMat);
  concretePad.position.y = 0.5;
  concretePad.receiveShadow = true;
  pad.add(concretePad);

  const launchRing = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 7.5, 1.2, 24), steelMat);
  launchRing.position.y = 1.6;
  pad.add(launchRing);

  // Tour ombilicale
  const tower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 32, 3.2), towerMat);
  tower.position.set(-7.5, 16, 0);
  tower.castShadow = true;
  pad.add(tower);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.8, 1.2), steelMat);
  arm.position.set(-3.5, 24, 0);
  pad.add(arm);

  return pad;
}
