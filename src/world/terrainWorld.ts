import * as THREE from 'three';
import { QualityMode } from '../config/droneConfig';
import { WorldCollider, WorldPhysicsInterface } from '../physics/quadcopterPhysics';

export interface TerrainWorldHandles extends WorldPhysicsInterface {
  group: THREE.Group;
  setQuality: (quality: QualityMode) => void;
  dispose: () => void;
}

/**
 * Fonction mathématique continue de hauteur du terrain.
 * Plateau plat autour de l'aérodrome (r < 34 m), puis collines douces à l'horizon.
 */
export function groundHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const flatRadius = 34;
  if (dist <= flatRadius) return 0;

  const blend = THREE.MathUtils.smoothstep(dist, flatRadius, flatRadius + 45);
  const hill1 = Math.sin(x * 0.018) * Math.cos(z * 0.018) * 6.5;
  const hill2 = Math.sin(x * 0.042 + 1.1) * Math.sin(z * 0.035) * 2.4;
  const ridge = Math.max(0, (dist - 120) * 0.045);
  return Math.max(-0.4, blend * (hill1 + hill2 + ridge + 1.5));
}

function createGrassTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4f7942';
  ctx.fillRect(0, 0, 512, 512);

  // Grains organiques d'herbe et terre
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = Math.random();
    ctx.fillStyle =
      shade > 0.65
        ? 'rgba(116, 155, 84, 0.25)'
        : shade > 0.3
          ? 'rgba(58, 96, 52, 0.26)'
          : 'rgba(86, 114, 62, 0.22)';
    ctx.fillRect(x, y, 2 + Math.random() * 2, 2 + Math.random() * 3);
  }

  // Quadrillage subtil d'aérodrome pour percevoir l'échelle et le défilement
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1;
  for (let g = 0; g <= 512; g += 64) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(512, g);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  tex.anisotropy = anisotropy;
  return tex;
}

function createHelipadTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Béton / asphalte aéronautique
  ctx.fillStyle = '#2d333d';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 8000; i++) {
    const v = 36 + Math.floor(Math.random() * 22);
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  // Anneau jaune de sécurité
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(256, 256, 210, 0, Math.PI * 2);
  ctx.stroke();

  // Anneau blanc interne
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(256, 256, 178, 0, Math.PI * 2);
  ctx.stroke();

  // Lettre H centrale
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(178, 146, 34, 220);
  ctx.fillRect(300, 146, 34, 220);
  ctx.fillRect(178, 238, 156, 36);

  // Flèche Nord (-Z en 3D correspond au haut de la texture)
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(256, 20);
  ctx.lineTo(234, 58);
  ctx.lineTo(278, 58);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Construit le terrain 3D, l'aire de décollage, les bâtiments, les repères de vol et la forêt instanciée.
 */
export function createTerrainWorld(maxAnisotropy: number): TerrainWorldHandles {
  const group = new THREE.Group();
  const colliders: WorldCollider[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Terrain étendu (760 m × 760 m) pour supprimer tout effet de bord flottant
  const terrainSize = 760;
  const segments = 128;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cLow = new THREE.Color(0x557e46);
  const cHigh = new THREE.Color(0x6d8456);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    const t = THREE.MathUtils.clamp(y / 14, 0, 1);
    cTmp.copy(cLow).lerp(cHigh, t);
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const grassTex = createGrassTexture(maxAnisotropy);
  const terrainMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  disposables.push(terrainGeo, grassTex, terrainMat);

  // 2. Aire de décollage (Helipad) centrée en (0, 0, 0)
  const helipadTex = createHelipadTexture(maxAnisotropy);
  const padGeo = new THREE.CylinderGeometry(3.4, 3.6, 0.06, 36);
  const padMat = new THREE.MeshStandardMaterial({
    map: helipadTex,
    roughness: 0.78,
    metalness: 0.05,
  });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.set(0, 0.03, 0);
  padMesh.receiveShadow = true;
  group.add(padMesh);
  disposables.push(padGeo, helipadTex, padMat);

  // Plots lumineux de balisage autour du pad
  const beaconGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.14, 10);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  });
  disposables.push(beaconGeo, beaconMat);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(Math.cos(a) * 3.8, 0.07, Math.sin(a) * 3.8);
    group.add(beacon);
  }

  // 3. Bâtiments de l'aérodrome (hangar + tour de contrôle + blocs techniques)
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.75, metalness: 0.05 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.35 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.45 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e3a5f,
    roughness: 0.1,
    metalness: 0.15,
    clearcoat: 1.0,
  });
  disposables.push(wallMat, roofMat, doorMat, glassMat);

  const addBuilding = (x: number, z: number, w: number, h: number, d: number, withDoor = true) => {
    const gy = groundHeightAt(x, z);
    const bGroup = new THREE.Group();
    bGroup.position.set(x, gy, z);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.45, d + 0.5), roofMat);
    roof.position.y = h + 0.22;
    roof.castShadow = true;
    roof.receiveShadow = true;
    bGroup.add(roof);

    if (withDoor) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, h * 0.65, 0.18), doorMat);
      door.position.set(0, h * 0.325, d * 0.5 + 0.05);
      bGroup.add(door);
    }

    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.3, d + 0.1), accentBuildingMat);
    trim.position.y = h - 0.35;
    bGroup.add(trim);

    group.add(bGroup);
    colliders.push({
      type: 'box',
      minX: x - w * 0.5,
      maxX: x + w * 0.5,
      minY: gy,
      maxY: gy + h + 0.45,
      minZ: z - d * 0.5,
      maxZ: z + d * 0.5,
    });
  };

  const accentBuildingMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.5 });
  disposables.push(accentBuildingMat);

  addBuilding(-24, -18, 12, 6.2, 16, true);
  addBuilding(26, -24, 9, 4.5, 11, true);
  addBuilding(22, 20, 8, 8.5, 8, false);

  // Tour de contrôle (3 niveaux distincts)
  {
    const tx = -22;
    const tz = 18;
    const gy = groundHeightAt(tx, tz);
    const tower = new THREE.Group();
    tower.position.set(tx, gy, tz);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(3.6, 11, 3.6), wallMat);
    shaft.position.y = 5.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    tower.add(shaft);

    const cab = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 2.5, 2.4, 8), glassMat);
    cab.position.y = 12.2;
    cab.castShadow = true;
    tower.add(cab);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 0.45, 8), roofMat);
    cap.position.y = 13.6;
    cap.castShadow = true;
    tower.add(cap);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.2, 8), doorMat);
    mast.position.y = 15.3;
    tower.add(mast);

    group.add(tower);
    colliders.push({
      type: 'box',
      minX: tx - 2.6,
      maxX: tx + 2.6,
      minY: gy,
      maxY: gy + 14,
      minZ: tz - 2.6,
      maxZ: tz + 2.6,
    });
  }

  // 4. Pylônes / Arches de repère visuel pour évaluer l'altitude et la dérive
  const gatePostMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
  const gateBarMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  disposables.push(gatePostMat, gateBarMat);

  const addGate = (gx: number, gz: number, rotY = 0) => {
    const gy = groundHeightAt(gx, gz);
    const gate = new THREE.Group();
    gate.position.set(gx, gy, gz);
    gate.rotation.y = rotY;

    const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 5.2, 12);
    const topGeo = new THREE.BoxGeometry(6.4, 0.36, 0.36);

    const leftPost = new THREE.Mesh(postGeo, gatePostMat);
    leftPost.position.set(-3.0, 2.6, 0);
    leftPost.castShadow = true;
    gate.add(leftPost);

    const rightPost = new THREE.Mesh(postGeo, gatePostMat);
    rightPost.position.set(3.0, 2.6, 0);
    rightPost.castShadow = true;
    gate.add(rightPost);

    const topBar = new THREE.Mesh(topGeo, gateBarMat);
    topBar.position.set(0, 5.2, 0);
    topBar.castShadow = true;
    gate.add(topBar);

    group.add(gate);

    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const lx = -3.0 * cos;
    const lz = 3.0 * sin;
    colliders.push(
      { type: 'cylinder', x: gx + lx, z: gz + lz, radius: 0.24, minY: gy, maxY: gy + 5.2 },
      { type: 'cylinder', x: gx - lx, z: gz - lz, radius: 0.24, minY: gy, maxY: gy + 5.2 },
    );
  };

  addGate(0, -16, 0);
  addGate(14, -34, -0.45);
  addGate(-14, -48, 0.35);

  // 5. Forêt instanciée (troncs + double cône de feuillage avec variations de teinte et taille)
  const treeCoords: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  // Générateur pseudo-aléatoire déterministe pour un décor reproductible
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 240; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 38 + rand() * 210;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    // Éviter les bâtiments proches
    if (Math.hypot(x + 24, z + 18) < 16 || Math.hypot(x - 26, z + 24) < 14) continue;
    treeCoords.push({
      x,
      z,
      scale: 0.8 + rand() * 0.65,
      rot: rand() * Math.PI * 2,
    });
  }

  const treeCount = treeCoords.length;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.2, 7);
  trunkGeo.translate(0, 1.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });

  const crownLowGeo = new THREE.ConeGeometry(1.75, 4.2, 8);
  crownLowGeo.translate(0, 3.8, 0);
  const crownTopGeo = new THREE.ConeGeometry(1.25, 3.4, 8);
  crownTopGeo.translate(0, 5.8, 0);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crownLowInst = new THREE.InstancedMesh(crownLowGeo, foliageMat, treeCount);
  const crownTopInst = new THREE.InstancedMesh(crownTopGeo, foliageMat, treeCount);

  trunkInst.castShadow = true;
  crownLowInst.castShadow = true;
  crownLowInst.receiveShadow = true;
  crownTopInst.castShadow = true;
  crownTopInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < treeCount; i++) {
    const t = treeCoords[i];
    const gy = groundHeightAt(t.x, t.z);
    dummy.position.set(t.x, gy, t.z);
    dummy.rotation.set(0, t.rot, 0);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();

    trunkInst.setMatrixAt(i, dummy.matrix);
    crownLowInst.setMatrixAt(i, dummy.matrix);
    crownTopInst.setMatrixAt(i, dummy.matrix);

    const shade = 0.82 + (i % 7) * 0.045;
    tint.setRGB(0.18 * shade, 0.42 * shade, 0.22 * shade);
    crownLowInst.setColorAt(i, tint);
    tint.multiplyScalar(1.12);
    crownTopInst.setColorAt(i, tint);

    if (t.x * t.x + t.z * t.z < 180 * 180) {
      colliders.push({
        type: 'cylinder',
        x: t.x,
        z: t.z,
        radius: 1.05 * t.scale,
        minY: gy,
        maxY: gy + 7.4 * t.scale,
      });
    }
  }

  trunkInst.instanceMatrix.needsUpdate = true;
  crownLowInst.instanceMatrix.needsUpdate = true;
  crownTopInst.instanceMatrix.needsUpdate = true;
  if (crownLowInst.instanceColor) crownLowInst.instanceColor.needsUpdate = true;
  if (crownTopInst.instanceColor) crownTopInst.instanceColor.needsUpdate = true;

  trunkInst.computeBoundingSphere();
  crownLowInst.computeBoundingSphere();
  crownTopInst.computeBoundingSphere();

  group.add(trunkInst, crownLowInst, crownTopInst);
  disposables.push(trunkGeo, trunkMat, crownLowGeo, crownTopGeo, foliageMat);

  const setQuality = (quality: QualityMode) => {
    const visibleCount = quality === 'lite' ? Math.floor(treeCount * 0.45) : treeCount;
    trunkInst.count = visibleCount;
    crownLowInst.count = visibleCount;
    crownTopInst.count = visibleCount;
    crownLowInst.castShadow = quality === 'standard';
    crownTopInst.castShadow = quality === 'standard';
  };

  return {
    group,
    getGroundHeight: groundHeightAt,
    colliders,
    setQuality,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
