import * as THREE from 'three';
import { PLANET_SURFACE_DETAILS, PlanetSurfaceDetails } from '../data/planetaryDetails';
import { createSaturnRingsTexture } from './celestialTextures';

export interface SurfaceDioramaHandles {
  root: THREE.Group;
  probeGroup: THREE.Group;
  plasmaLoopGroup: THREE.Group;
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  skyRingMesh: THREE.Mesh;
  skySecondaryMesh: THREE.Mesh;
  sunDiscMesh: THREE.Mesh;
  starsPoints: THREE.Points;
  ambientLight: THREE.HemisphereLight;
  keyLight: THREE.DirectionalLight;
  updateForBody: (bodyId: string) => void;
  animate: (timeSec: number, bodyId: string) => void;
}

function seededRand(seedInit: number): () => number {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createProbeModel(): THREE.Group {
  const g = new THREE.Group();

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.72,
    roughness: 0.28,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.5,
    roughness: 0.35,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    metalness: 0.4,
    roughness: 0.25,
  });

  // Corps octogonal doré de la sonde / atterrisseur
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.3, 1.35, 8), goldMat);
  bus.position.y = 1.65;
  bus.castShadow = true;
  g.add(bus);

  // Antenne parabolique
  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 16, 10, 0, Math.PI * 2, 0, 1.1),
    metalMat,
  );
  dish.position.y = 2.65;
  dish.rotation.x = Math.PI * 0.85;
  g.add(dish);

  // Panneaux solaires
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 1.1), solarMat);
    wing.position.set(side * 2.45, 1.75, 0);
    wing.castShadow = true;
    g.add(wing);
  }

  // 4 pieds d'atterrissage
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.7, 8), metalMat);
    leg.position.set(Math.cos(a) * 1.45, 0.8, Math.sin(a) * 1.45);
    leg.rotation.z = Math.cos(a) * 0.42;
    leg.rotation.x = -Math.sin(a) * 0.42;
    g.add(leg);

    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.12, 10), metalMat);
    foot.position.set(Math.cos(a) * 1.8, 0.06, Math.sin(a) * 1.8);
    g.add(foot);
  }

  return g;
}

export function createSurfaceDiorama(
  surfaceScene: THREE.Scene,
  starsCount: number,
  anisotropy: number,
): SurfaceDioramaHandles {
  const root = new THREE.Group();
  surfaceScene.add(root);

  const ambientLight = new THREE.HemisphereLight(0xbae6fd, 0x1e293b, 0.85);
  surfaceScene.add(ambientLight);

  const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.2);
  keyLight.position.set(60, 45, -75);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -65;
  keyLight.shadow.camera.right = 65;
  keyLight.shadow.camera.top = 65;
  keyLight.shadow.camera.bottom = -65;
  surfaceScene.add(keyLight);

  // Champ d'étoiles de surface
  const starGeo = new THREE.BufferGeometry();
  const sPos = new Float32Array(starsCount * 3);
  const randStar = seededRand(4411);
  for (let i = 0; i < starsCount; i++) {
    const theta = randStar() * Math.PI * 2;
    const phi = Math.acos(randStar()); // Hémisphère supérieur + horizon
    const r = 420;
    sPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    sPos[i * 3 + 1] = r * Math.cos(phi) - 20;
    sPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const starsPoints = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xf8fafc, size: 1.5, sizeAttenuation: false, transparent: true }),
  );
  surfaceScene.add(starsPoints);

  // Soleil dans le ciel
  const sunDiscMesh = new THREE.Mesh(
    new THREE.SphereGeometry(8, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xfffbeb }),
  );
  sunDiscMesh.position.set(180, 95, -240);
  surfaceScene.add(sunDiscMesh);

  // Astre compagnon dans le ciel (Terre depuis Lune, Titan depuis Saturne, etc.)
  const skySecondaryMesh = new THREE.Mesh(
    new THREE.SphereGeometry(14, 28, 20),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.7, emissive: 0x1e3a8a, emissiveIntensity: 0.35 }),
  );
  skySecondaryMesh.position.set(-140, 115, -220);
  surfaceScene.add(skySecondaryMesh);

  // Arche des anneaux dans le ciel (Saturne / Uranus)
  const ringsTex = createSaturnRingsTexture(anisotropy);
  const skyRingMesh = new THREE.Mesh(
    new THREE.RingGeometry(150, 255, 72),
    new THREE.MeshBasicMaterial({
      map: ringsTex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    }),
  );
  skyRingMesh.position.set(0, -15, -90);
  skyRingMesh.rotation.set(Math.PI / 2.9, 0.12, -0.18);
  skyRingMesh.visible = false;
  surfaceScene.add(skyRingMesh);

  // Terrain 3D procédural haute résolution
  const segs = 84;
  const terrainGeo = new THREE.PlaneGeometry(240, 240, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(posAttr.count * 3), 3));

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // Océan liquide (Terre)
  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.18,
      metalness: 0.35,
      transparent: true,
      opacity: 0.88,
    }),
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = -0.5;
  waterMesh.visible = false;
  root.add(waterMesh);

  // Boucles magnétiques solaires
  const plasmaLoopGroup = new THREE.Group();
  const loopMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 3; i++) {
    const loop = new THREE.Mesh(
      new THREE.TorusGeometry(16 + i * 7, 0.75, 10, 36, Math.PI),
      loopMat,
    );
    loop.position.set(-28 + i * 26, -1, -35 - i * 12);
    loop.rotation.y = (i - 1) * 0.55;
    plasmaLoopGroup.add(loop);
  }
  plasmaLoopGroup.visible = false;
  root.add(plasmaLoopGroup);

  // Sonde / atterrisseur posé ou en vol stationnaire
  const probeGroup = createProbeModel();
  root.add(probeGroup);

  // Petits rochers décoratifs (réutilisés sur mondes rocheux)
  const rocksGroup = new THREE.Group();
  const rockGeo = new THREE.DodecahedronGeometry(0.85, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 });
  const randRock = seededRand(7721);
  for (let i = 0; i < 36; i++) {
    const rMesh = new THREE.Mesh(rockGeo, rockMat);
    const ang = randRock() * Math.PI * 2;
    const dist = 6 + randRock() * 58;
    rMesh.position.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
    const s = 0.4 + randRock() * 1.4;
    rMesh.scale.set(s * 1.2, s * 0.7, s);
    rMesh.rotation.set(randRock() * 3, randRock() * 3, randRock() * 3);
    rMesh.castShadow = true;
    rocksGroup.add(rMesh);
  }
  root.add(rocksGroup);

  const updateForBody = (bodyId: string) => {
    const details: PlanetSurfaceDetails =
      PLANET_SURFACE_DETAILS[bodyId] ?? PLANET_SURFACE_DETAILS.mars;
    const vis = details.visual;

    surfaceScene.background = new THREE.Color(vis.skyColor);
    surfaceScene.fog = new THREE.FogExp2(vis.fogColor, vis.fogDensity);
    (starsPoints.material as THREE.PointsMaterial).opacity = vis.starOpacity;

    sunDiscMesh.scale.setScalar(vis.sunScale);
    sunDiscMesh.visible = bodyId !== 'sun' && vis.starOpacity >= 0;

    if (vis.skyBodyLabel) {
      skySecondaryMesh.visible = true;
      (skySecondaryMesh.material as THREE.MeshStandardMaterial).color.setHex(
        vis.skyBodyColor ?? 0x38bdf8,
      );
      (skySecondaryMesh.material as THREE.MeshStandardMaterial).emissive.setHex(
        vis.skyBodyColor ?? 0x1e3a8a,
      );
    } else {
      skySecondaryMesh.visible = false;
    }

    skyRingMesh.visible = Boolean(vis.hasSkyRings);
    if (bodyId === 'uranus') {
      skyRingMesh.rotation.set(Math.PI / 6, 0.2, Math.PI / 2.2);
      (skyRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.28;
    } else {
      skyRingMesh.rotation.set(Math.PI / 2.9, 0.12, -0.18);
      (skyRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.85;
    }

    waterMesh.visible = Boolean(vis.hasWaterOcean);
    plasmaLoopGroup.visible = Boolean(vis.hasPlasma);
    rocksGroup.visible = details.surfaceType === 'rocky' || details.surfaceType === 'ocean';

    // Lumières adaptées à la planète
    ambientLight.color.setHex(vis.fogColor);
    ambientLight.groundColor.set(vis.groundSecondary);
    keyLight.intensity = bodyId === 'venus' ? 1.3 : bodyId === 'neptune' ? 1.5 : 2.3;

    // Émissivité pour lave de Vénus ou plasma du Soleil
    terrainMat.emissive.set(vis.hasPlasma ? 0xf59e0b : vis.hasLavaGlow ? 0x7c2d12 : 0x000000);
    terrainMat.emissiveIntensity = vis.hasPlasma ? 0.65 : vis.hasLavaGlow ? 0.22 : 0;

    // Générer la topographie 3D
    const rand = seededRand(hashId(bodyId));
    const craters: Array<{ x: number; z: number; r: number; depth: number }> = [];
    if (vis.hasCraters) {
      for (let i = 0; i < 24; i++) {
        craters.push({
          x: (rand() - 0.5) * 190,
          z: (rand() - 0.5) * 190,
          r: 5 + rand() * 20,
          depth: 1.0 + rand() * 2.8,
        });
      }
    }

    const cPrimary = new THREE.Color(vis.groundPrimary);
    const cSecondary = new THREE.Color(vis.groundSecondary);
    const cAccent = new THREE.Color(vis.groundAccent);
    const cOut = new THREE.Color();

    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    const col = terrainGeo.attributes.color as THREE.BufferAttribute;

    const evalHeight = (x: number, z: number): number => {
      const distCenter = Math.hypot(x, z);
      // Garder un replat doux au centre (0,0) pour la sonde d'exploration
      const flatBlend = THREE.MathUtils.smoothstep(distCenter, 3.5, 16);

      if (vis.hasCloudWaves || vis.hasPlasma) {
        const wave =
          Math.sin(x * 0.08 + z * 0.04) * 2.4 +
          Math.cos(z * 0.11 - x * 0.03) * 1.8 +
          Math.sin((x + z) * 0.16) * 0.9;
        return wave * (vis.hasPlasma ? 1.35 : 1.0);
      }

      let h =
        Math.sin(x * 0.045) * Math.cos(z * 0.045) * 3.2 +
        Math.sin(x * 0.12 + 1.1) * Math.sin(z * 0.11) * 1.1;

      if (bodyId === 'mars') {
        // Volcan bouclier Olympus Mons au fond et canyon Valles Marineris sur le côté
        const dVolc = Math.hypot(x - 42, z + 55);
        if (dVolc < 58) {
          h += Math.pow(1 - dVolc / 58, 1.5) * 24;
        }
        const canyonDist = Math.abs(z - 18 - Math.sin(x * 0.03) * 14);
        if (canyonDist < 14) {
          h -= (1 - canyonDist / 14) * 7.5;
        }
      } else if (bodyId === 'venus') {
        // Crêtes volcaniques anguleuses
        h += Math.abs(Math.sin(x * 0.07) * Math.cos(z * 0.06)) * 6.5;
      } else if (bodyId === 'earth') {
        // Côtes descendant vers l'océan à droite
        h += 2.2 - THREE.MathUtils.smoothstep(x, -10, 55) * 6.5;
      }

      for (const cr of craters) {
        const d = Math.hypot(x - cr.x, z - cr.z);
        if (d < cr.r * 1.35) {
          const u = d / cr.r;
          if (u < 1.0) {
            h -= (1 - u * u) * cr.depth;
          } else {
            h += Math.sin(((1.35 - u) / 0.35) * Math.PI) * cr.depth * 0.38;
          }
        }
      }

      return h * flatBlend;
    };

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = evalHeight(x, z);
      pos.setY(i, y);

      if (vis.hasCloudWaves || vis.hasPlasma) {
        const band = 0.5 + 0.5 * Math.sin(z * 0.09 + Math.sin(x * 0.04) * 1.4);
        cOut.copy(cPrimary).lerp(cSecondary, band);
        if (y > 2.2) cOut.lerp(cAccent, 0.45);
      } else if (vis.hasLavaGlow && y < -0.6) {
        cOut.copy(cAccent);
      } else if (bodyId === 'earth' && y < 0.2) {
        cOut.copy(cSecondary);
      } else {
        const t = THREE.MathUtils.clamp((y + 4) / 14, 0, 1);
        cOut.copy(cSecondary).lerp(cPrimary, t);
        if (y > 8) cOut.lerp(cAccent, THREE.MathUtils.clamp((y - 8) / 14, 0, 0.7));
      }

      col.setXYZ(i, cOut.r, cOut.g, cOut.b);
    }

    pos.needsUpdate = true;
    col.needsUpdate = true;
    terrainGeo.computeVertexNormals();

    // Adapter les rochers à la hauteur du terrain
    rockMat.color.set(vis.groundSecondary);
    for (const child of rocksGroup.children) {
      const y = evalHeight(child.position.x, child.position.z);
      child.position.y = Math.max(-0.4, y) + 0.25;
    }

    probeGroup.position.set(0, details.surfaceType === 'rocky' || details.surfaceType === 'ocean' ? 0 : 7.5, 0);
  };

  const animate = (timeSec: number, bodyId: string) => {
    const details = PLANET_SURFACE_DETAILS[bodyId];
    if (!details) return;
    if (details.surfaceType === 'gas_deck' || details.surfaceType === 'plasma') {
      probeGroup.position.y = 7.5 + Math.sin(timeSec * 1.4) * 0.65;
      probeGroup.rotation.y = timeSec * 0.15;
    } else {
      probeGroup.rotation.y = Math.sin(timeSec * 0.25) * 0.18;
    }
  };

  updateForBody('mars');

  return {
    root,
    probeGroup,
    plasmaLoopGroup,
    terrainMesh,
    waterMesh,
    skyRingMesh,
    skySecondaryMesh,
    sunDiscMesh,
    starsPoints,
    ambientLight,
    keyLight,
    updateForBody,
    animate,
  };
}
