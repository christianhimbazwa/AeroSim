import * as THREE from 'three';
import { DronePhysicalConfig, MOTOR_LAYOUT } from '../config/droneConfig';

export interface DroneVisualHandles {
  root: THREE.Group;
  propRotors: THREE.Group[];
  propBlurDiscs: THREE.Mesh[];
  frontLeds: THREE.MeshStandardMaterial;
  rearLeds: THREE.MeshStandardMaterial;
  contactShadow: THREE.Mesh;
}

/**
 * Construit le modèle 3D composite (châssis carbone, bras, moteurs brushless,
 * hélices + disques de flou, nacelle caméra optique, batterie LiPo, patins et DEL).
 * Le centre de gravité est à (0, 0, 0) ; les patins touchent y = -config.skidHeight.
 */
export function createDroneModel(config: DronePhysicalConfig): DroneVisualHandles {
  const root = new THREE.Group();

  // Matériaux PBR calibrés (contraste mat/métal/verre)
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d24,
    roughness: 0.62,
    metalness: 0.18,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6edf5,
    roughness: 0.24,
    metalness: 0.08,
    clearcoat: 0.75,
    clearcoatRoughness: 0.18,
  });

  const accentOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.35,
    metalness: 0.2,
  });

  const brushedMetalMat = new THREE.MeshStandardMaterial({
    color: 0xb8c2cf,
    roughness: 0.22,
    metalness: 0.88,
  });

  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xc26d38,
    roughness: 0.32,
    metalness: 0.85,
  });

  const lensGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1628,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const propBladeMat = new THREE.MeshStandardMaterial({
    color: 0x11151d,
    roughness: 0.42,
    metalness: 0.12,
  });

  const frontLeds = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  const rearLeds = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x16a34a,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  // 1. Châssis central extrudé (forme profilée orientée vers -Z)
  const chassisShape = new THREE.Shape();
  chassisShape.moveTo(-0.055, -0.11);
  chassisShape.lineTo(0.055, -0.11);
  chassisShape.lineTo(0.075, -0.02);
  chassisShape.lineTo(0.068, 0.095);
  chassisShape.lineTo(-0.068, 0.095);
  chassisShape.lineTo(-0.075, -0.02);
  chassisShape.closePath();

  const chassisGeo = new THREE.ExtrudeGeometry(chassisShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  chassisGeo.rotateX(Math.PI / 2);
  chassisGeo.center();

  const chassisMesh = new THREE.Mesh(chassisGeo, carbonMat);
  chassisMesh.castShadow = true;
  chassisMesh.receiveShadow = true;
  root.add(chassisMesh);

  // 2. Capot supérieur aérodynamique + bande orange avant pour repérer le cap
  const canopyGeo = new THREE.BoxGeometry(0.11, 0.028, 0.16);
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  canopyMesh.position.set(0, 0.024, 0.005);
  canopyMesh.castShadow = true;
  root.add(canopyMesh);

  const noseStripeGeo = new THREE.BoxGeometry(0.092, 0.012, 0.036);
  const noseStripe = new THREE.Mesh(noseStripeGeo, accentOrangeMat);
  noseStripe.position.set(0, 0.035, -0.068);
  root.add(noseStripe);

  // 3. Batterie LiPo 4S sous le châssis
  const batteryGeo = new THREE.BoxGeometry(0.072, 0.036, 0.125);
  const batteryMat = new THREE.MeshStandardMaterial({
    color: 0x262c38,
    roughness: 0.72,
    metalness: 0.08,
  });
  const batteryMesh = new THREE.Mesh(batteryGeo, batteryMat);
  batteryMesh.position.set(0, -0.032, 0.008);
  batteryMesh.castShadow = true;
  root.add(batteryMesh);

  // 4. Nacelle caméra frontale (-Z)
  const gimbalGroup = new THREE.Group();
  gimbalGroup.position.set(0, -0.022, -0.105);

  const gimbalBody = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.038, 0.042), carbonMat);
  gimbalBody.castShadow = true;
  gimbalGroup.add(gimbalBody);

  const lensRing = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.014, 16), brushedMetalMat);
  lensRing.rotation.x = Math.PI / 2;
  lensRing.position.z = -0.022;
  gimbalGroup.add(lensRing);

  const lensGlass = new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 12), lensGlassMat);
  lensGlass.scale.set(1, 1, 0.45);
  lensGlass.position.z = -0.027;
  gimbalGroup.add(lensGlass);

  root.add(gimbalGroup);

  // 5. Patins d'atterrissage (base exactement à y = -config.skidHeight)
  const skidY = -config.skidHeight;
  const strutHeight = Math.abs(skidY) - 0.01;
  const strutGeo = new THREE.CylinderGeometry(0.005, 0.005, strutHeight, 8);
  const runnerGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.23, 10);
  runnerGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    const xPos = side * 0.085;
    const runner = new THREE.Mesh(runnerGeo, carbonMat);
    runner.position.set(xPos, skidY + 0.006, 0);
    runner.castShadow = true;
    root.add(runner);

    for (const zPos of [-0.065, 0.065]) {
      const strut = new THREE.Mesh(strutGeo, carbonMat);
      strut.position.set(xPos * 0.85, skidY + strutHeight * 0.5 + 0.004, zPos);
      strut.rotation.z = side * -0.18;
      strut.castShadow = true;
      root.add(strut);
    }
  }

  // 6. Bras, moteurs brushless, DEL et hélices (4 ensembles)
  const armOffset = config.armLength * Math.SQRT1_2;
  const propRotors: THREE.Group[] = [];
  const propBlurDiscs: THREE.Mesh[] = [];

  const motorBellGeo = new THREE.CylinderGeometry(0.02, 0.022, 0.02, 18);
  const statorGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.009, 16);
  const shaftGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.016, 10);
  const bladeGeo = new THREE.BoxGeometry(config.propRadius * 2, 0.003, 0.024);
  const blurDiscGeo = new THREE.RingGeometry(0.022, config.propRadius * 1.01, 28);
  blurDiscGeo.rotateX(-Math.PI / 2);

  const ledGeo = new THREE.SphereGeometry(0.0085, 10, 8);

  for (let i = 0; i < 4; i++) {
    const m = MOTOR_LAYOUT[i];
    const mx = m.xSign * armOffset;
    const mz = m.zSign * armOffset;

    // Bras reliant le centre au moteur
    const armLen = config.armLength;
    const armGeo = new THREE.BoxGeometry(0.022, 0.012, armLen);
    const armMesh = new THREE.Mesh(armGeo, carbonMat);
    armMesh.position.set(mx * 0.5, 0.004, mz * 0.5);
    armMesh.lookAt(mx, 0.004, mz);
    armMesh.castShadow = true;
    root.add(armMesh);

    // Support moteur + cloche + enroulements cuivre
    const motorGroup = new THREE.Group();
    motorGroup.position.set(mx, 0.014, mz);

    const stator = new THREE.Mesh(statorGeo, copperMat);
    stator.position.y = 0.002;
    motorGroup.add(stator);

    const bell = new THREE.Mesh(motorBellGeo, brushedMetalMat);
    bell.position.y = 0.012;
    bell.castShadow = true;
    motorGroup.add(bell);

    const shaft = new THREE.Mesh(shaftGeo, brushedMetalMat);
    shaft.position.y = 0.024;
    motorGroup.add(shaft);

    // DEL d'orientation sous le moteur (bleu/blanc à l'avant, vert à l'arrière)
    const isFront = m.zSign < 0;
    const led = new THREE.Mesh(ledGeo, isFront ? frontLeds : rearLeds);
    led.position.y = -0.011;
    motorGroup.add(led);

    // Hélice rotative (2 pales inclinées + cône)
    const rotorGroup = new THREE.Group();
    rotorGroup.position.y = 0.029;

    const blade1 = new THREE.Mesh(bladeGeo, propBladeMat);
    blade1.rotation.x = m.spinDir * 0.14;
    blade1.castShadow = true;
    rotorGroup.add(blade1);

    const propNut = new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.012, 10), accentOrangeMat);
    propNut.position.y = 0.006;
    rotorGroup.add(propNut);

    motorGroup.add(rotorGroup);
    propRotors.push(rotorGroup);

    // Disque translucide de rotation rapide
    const blurMat = new THREE.MeshBasicMaterial({
      color: isFront ? 0x94a3b8 : 0x64748b,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const blurDisc = new THREE.Mesh(blurDiscGeo, blurMat);
    blurDisc.position.y = 0.029;
    motorGroup.add(blurDisc);
    propBlurDiscs.push(blurDisc);

    root.add(motorGroup);
  }

  // 7. Ombre de contact radiale au sol (procédurale sans image externe)
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext('2d');
  if (sCtx) {
    const grad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0, 'rgba(8, 12, 20, 0.65)');
    grad.addColorStop(0.5, 'rgba(8, 12, 20, 0.28)');
    grad.addColorStop(1, 'rgba(8, 12, 20, 0.0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 128, 128);
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.9),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;

  return {
    root,
    propRotors,
    propBlurDiscs,
    frontLeds,
    rearLeds,
    contactShadow,
  };
}
