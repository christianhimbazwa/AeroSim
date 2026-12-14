import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ACTIVE_BODIES_PHASE1,
  CELESTIAL_BODIES,
  CelestialBodyData,
} from '../data/planetaryData';
import { SpaceInputManager, SpaceShortcutAction } from '../controllers/spaceInputManager';
import { MissionManager, MissionStep } from '../missions/missionManager';
import { evaluateAtmosphere } from '../physics/atmosphere';
import {
  computeHohmannPlan,
  computeSuggestedArrivalTime,
  computeTransferAutopilot,
  HohmannTransferPlan,
  TransferGuidanceCommand,
} from '../physics/interplanetaryNav';
import {
  BodyState,
  computeOrbitalElements,
  DestinationPrediction,
  findDominantBody,
  getBodyStatesAtTime,
  integrateRk4Orbital,
  OrbitalElements,
  predictTrajectoryDestination,
  sampleOrbitTrajectory,
} from '../physics/orbitalPhysics';
import { ArrivalSirenKind, SpaceAudioSynth } from '../utils/spaceAudio';
import { AscentPhase, RocketVehicle, SasMode } from '../vehicles/rocketVehicle';
import { PLANET_SURFACE_DETAILS } from '../data/planetaryDetails';
import { createPlanetTexture, createSaturnRingsTexture } from './celestialTextures';
import { createSurfaceDiorama, SurfaceDioramaHandles } from './planetSurfaceBuilder';
import { createLaunchpadModel, createRocketModel, RocketVisualHandles } from './rocketModel';

export type SpaceCameraMode = 'exterior' | 'cockpit' | 'map' | 'surface';
export type SpaceQualityMode = 'standard' | 'lite';
export type MapViewScope = 'solar_system' | 'earth_moon';

export const TIME_WARP_STEPS = [
  1, 10, 100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000,
] as const;

const CELESTIAL_KM_SCALE = 1 / 1_000; // 1 unité = 1 km
const EARTH_MOON_MAP_SCALE = 1 / 1_000_000; // 1 unité = 1 000 km
const SOLAR_MAP_SCALE = 1 / 1_000_000_000; // 1 unité = 1 million de km (1 Gm)

const SOLAR_DISPLAY_RADII: Record<string, number> = {
  sun: 8.5,
  mercury: 1.8,
  venus: 2.6,
  earth: 2.9,
  moon: 1.25,
  mars: 2.2,
  jupiter: 6.2,
  saturn: 5.2,
  uranus: 3.8,
  neptune: 3.7,
};

export interface PlanetLabelProjection {
  id: string;
  name: string;
  color: string;
  xPct: number;
  yPct: number;
  distanceStr: string;
  isDominant: boolean;
  isTarget: boolean;
}

export interface ArrivalAlert {
  bodyId: string;
  bodyName: string;
  kind: ArrivalSirenKind;
  title: string;
  subtitle: string;
}

export interface SpaceHudSnapshot {
  cameraMode: SpaceCameraMode;
  qualityMode: SpaceQualityMode;
  mapScope: MapViewScope;
  mapFocusId: string;
  inspectedBodyId: string;
  timeWarp: number;
  simTimeSec: number;
  dominantBodyName: string;
  altitudeM: number;
  orbitalSpeed: number;
  surfaceSpeed: number;
  verticalSpeed: number;
  throttle: number;
  engineIgnited: boolean;
  onLaunchpad: boolean;
  activeStageIndex: number;
  totalStages: number;
  activeStageName: string;
  fuelRatio: number;
  totalDeltaV: number;
  stageDeltaV: number;
  isp: number;
  thrustKN: number;
  twr: number;
  pressureRatio: number;
  heatLevel: number;
  sasMode: SasMode;
  ascentPhase: AscentPhase;
  apoapsisAlt: number;
  periapsisAlt: number;
  eccentricity: number;
  periodSec: number;
  inclinationDeg: number;
  timeToApoapsis: number;
  timeToPeriapsis: number;
  isOrbitAchieved: boolean;
  navball: {
    pitchDeg: number;
    headingDeg: number;
    rollDeg: number;
    progradePitch: number;
    progradeYaw: number;
    retroPitch: number;
    retroYaw: number;
    normalPitch: number;
    normalYaw: number;
    radialPitch: number;
    radialYaw: number;
    targetPitch: number;
    targetYaw: number;
  };
  missionSteps: MissionStep[];
  missionScore: number;
  bestScore: number;
  fps: number;
  gamepadName: string | null;
  statusBanner: string | null;
  arrivalAlert: ArrivalAlert | null;
  destination: {
    targetBodyId: string;
    targetBodyName: string;
    status: DestinationPrediction['status'];
    summaryLabel: string;
    detailLabel: string;
    moonDistanceM: number;
    moonClosingSpeed: number;
  };
  selectedTargetId: string;
  autoPhaseLabel: string | null;
  transferPlan: {
    targetId: string;
    targetName: string;
    departureDv: number;
    captureDv: number;
    totalEstimatedDv: number;
    transferDurationSec: number;
    phaseAngleDeg: number;
    isWindowGood: boolean;
  } | null;
  tour: {
    visitedBodyIds: string[];
    orbitedBodyIds: string[];
  };
  planetLabels: PlanetLabelProjection[];
}

interface DetachedStage {
  mesh: THREE.Group;
  relPos: THREE.Vector3;
  relVel: THREE.Vector3;
  angVel: THREE.Vector3;
  life: number;
}

interface CelestialBodyVisual {
  data: CelestialBodyData;
  mesh: THREE.Mesh;
  baseRadiusKm: number;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createStarfield(count: number, radius: number): THREE.Points {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.cos(phi);
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

    const tint = 0.75 + Math.random() * 0.25;
    c.setRGB(tint, tint * (0.94 + Math.random() * 0.06), 1.0);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 1.5,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
  });
  return new THREE.Points(geo, mat);
}

function formatBodyDistance(meters: number): string {
  if (!Number.isFinite(meters)) return '∞';
  const au = meters / 149_597_870_700;
  if (au >= 0.15) return `${au.toFixed(2)} UA`;
  if (meters >= 1_000_000_000) return `${(meters / 1_000_000_000).toFixed(1)} Gm`;
  if (meters >= 1_000_000) return `${(meters / 1_000_000).toFixed(1)} Mm`;
  if (meters >= 1_000) return `${Math.round(meters / 1_000)} km`;
  return `${Math.round(meters)} m`;
}

function createAtmoHaloMesh(radiusScaled: number, glowColor: number): THREE.Mesh {
  const col = new THREE.Color(glowColor);
  const atmoRimMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: col },
    },
    vertexShader: `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormal;
      void main() {
        float intensity = pow(0.62 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
        gl_FragColor = vec4(uColor, 1.0) * clamp(intensity, 0.0, 0.85);
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radiusScaled, 48, 32), atmoRimMat);
}

/**
 * Moteur 3D spatial multi-planétaire à origine flottante double-couche
 * + Carte orbitale double-échelle (Système Solaire complet & Terre-Lune).
 */
export class SpaceSimulationEngine {
  public rocket: RocketVehicle;
  public input: SpaceInputManager;
  public missions: MissionManager;
  public audio: SpaceAudioSynth;

  public cameraMode: SpaceCameraMode = 'exterior';
  public qualityMode: SpaceQualityMode = 'standard';
  public mapScope: MapViewScope = 'solar_system';
  public mapFocusId = 'sun';
  public selectedTargetId = 'mars';
  public inspectedBodyId = 'mars';
  public timeWarp = 1;
  private autoWarpEnabled = false;
  private lockedArrivalTime: number | null = null;
  private lastTransferGuidance: TransferGuidanceCommand | null = null;
  private lastHohmannPlan: HohmannTransferPlan | null = null;

  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;

  // Couche 1 : Corps célestes (1 unité = 1 km, origine flottante = fusée)
  private celestialScene: THREE.Scene;
  private celestialCamera: THREE.PerspectiveCamera;
  private celestialBodyVisuals = new Map<string, CelestialBodyVisual>();
  private starsFlight: THREE.Points;
  private celestialSunLight: THREE.DirectionalLight;

  // Couche 2 : Scène locale autour de la fusée (1 unité = 1 m, origine flottante = fusée)
  private localScene: THREE.Scene;
  private localCamera: THREE.PerspectiveCamera;
  private localControls: OrbitControls;
  private localSun: THREE.DirectionalLight;
  private rocketVisual: RocketVisualHandles;
  private launchpadGroup: THREE.Group;
  private detachedStages: DetachedStage[] = [];

  // Couche Carte Orbitale (Système Solaire + Terre-Lune)
  private mapScene: THREE.Scene;
  private mapCamera: THREE.PerspectiveCamera;
  private mapControls: OrbitControls;
  private mapSolarGroup: THREE.Group;
  private mapLocalGroup: THREE.Group;
  private mapSolarMeshes = new Map<string, THREE.Mesh>();
  private mapLocalEarth: THREE.Mesh;
  private mapLocalMoon: THREE.Mesh;
  private mapCraftMarker: THREE.Mesh;
  private mapOrbitLine: THREE.Line;
  private mapTransferLine: THREE.Line;
  private mapApMarker: THREE.Mesh;
  private mapPeMarker: THREE.Mesh;
  private mapEncounterMarker: THREE.Mesh;
  private prevFocusMapPos = new THREE.Vector3();
  private hasPrevFocus = false;
  private cachedPlanetLabels: PlanetLabelProjection[] = [];

  // Couche Diorama Surface Planétaire (inspection de chaque astre)
  private surfaceScene: THREE.Scene;
  private surfaceCamera: THREE.PerspectiveCamera;
  private surfaceControls: OrbitControls;
  private surfaceDiorama: SurfaceDioramaHandles;

  private envRT: THREE.WebGLRenderTarget;
  private frameId = 0;
  private disposed = false;
  private lastMs = performance.now();
  private simTimeSec = 0;
  private hudAccum = 0;
  private destAccum = 0;
  private fpsSamples = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private statusBanner: string | null = null;
  private statusTimer = 0;
  private arrivalAlert: ArrivalAlert | null = null;
  private arrivalAlertTimer = 0;
  private wasLanded = false;
  private signaledSois = new Set<string>(['earth']);
  private signaledOrbits = new Set<string>(['earth']);

  private lastPressureRatio = 1;
  private lastElements: OrbitalElements;
  private lastDestination: DestinationPrediction;
  private lastSurfaceSpeed = 0;
  private lastOrbitalSpeed = 0;
  private lastVerticalSpeed = 0;
  private lastAltitude = 0;
  private lastDominantId = 'earth';
  private lastDominantName = 'Terre';

  private onTelemetry: (snap: SpaceHudSnapshot) => void;
  private onContextLostChange?: (lost: boolean) => void;
  private cleanups: Array<() => void> = [];

  constructor(
    container: HTMLElement,
    onTelemetry: (snap: SpaceHudSnapshot) => void,
    onContextLostChange?: (lost: boolean) => void,
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.onContextLostChange = onContextLostChange;
    this.isSoftwareGl = detectSoftwareWebGL();

    const isMobile =
      window.innerWidth < 768 || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
    this.qualityMode = isMobile ? 'lite' : 'standard';

    this.rocket = new RocketVehicle();
    this.input = new SpaceInputManager();
    this.missions = new MissionManager();
    this.audio = new SpaceAudioSynth();

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    container.appendChild(this.renderer.domElement);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();

    // 2. Scène Céleste (1 unité = 1 km, origine flottante sur la fusée)
    this.celestialScene = new THREE.Scene();
    this.celestialScene.background = new THREE.Color(0x6ea8df);
    this.celestialCamera = new THREE.PerspectiveCamera(58, w / h, 0.5, 1_500_000);

    this.starsFlight = createStarfield(2000, 950_000);
    this.celestialScene.add(this.starsFlight);

    this.celestialScene.add(new THREE.HemisphereLight(0xcbe8ff, 0x1e293b, 0.35));
    this.celestialSunLight = new THREE.DirectionalLight(0xfff5e4, 2.35);
    this.celestialSunLight.position.set(1, 0.25, 0.85).normalize();
    this.celestialScene.add(this.celestialSunLight);

    const bodyTextures = new Map<string, THREE.CanvasTexture>();
    const ringsTex = createSaturnRingsTexture(maxAniso);

    for (const b of ACTIVE_BODIES_PHASE1) {
      const tex = createPlanetTexture(b.id, maxAniso);
      bodyTextures.set(b.id, tex);

      const baseRadiusKm = b.radius * CELESTIAL_KM_SCALE;
      const mat =
        b.id === 'sun'
          ? new THREE.MeshBasicMaterial({ map: tex, color: 0xfff8dc })
          : new THREE.MeshStandardMaterial({
              map: tex,
              roughness: b.atmosphere ? 0.74 : 0.92,
              metalness: 0.03,
              emissive: new THREE.Color(0xffffff),
              emissiveMap: tex,
              emissiveIntensity: b.id === 'earth' || b.id === 'moon' ? 0.08 : 0.24,
            });

      const segs = b.id === 'earth' ? 72 : 44;
      const ringsSegs = b.id === 'earth' ? 48 : 30;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(baseRadiusKm, segs, ringsSegs),
        mat,
      );

      if (b.atmosphere) {
        const atmoRatio = (b.radius + b.atmosphere.maxHeight) / b.radius;
        mesh.add(createAtmoHaloMesh(baseRadiusKm * atmoRatio, b.atmosphere.glowColor));
      }

      if (b.hasRings) {
        const ringGeo = new THREE.RingGeometry(baseRadiusKm * 1.25, baseRadiusKm * 2.35, 64);
        const ringMat = new THREE.MeshStandardMaterial({
          map: ringsTex,
          side: THREE.DoubleSide,
          transparent: true,
          roughness: 0.8,
          emissive: new THREE.Color(0xfde68a),
          emissiveIntensity: 0.2,
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.x = Math.PI / 2.2;
        mesh.add(ringMesh);
      }

      if (b.id === 'sun') {
        mesh.add(createAtmoHaloMesh(baseRadiusKm * 1.28, 0xfbbf24));
      }

      this.celestialScene.add(mesh);
      this.celestialBodyVisuals.set(b.id, { data: b, mesh, baseRadiusKm });
    }

    // 3. Scène Locale (1 unité = 1 m, fusée centrée en 0,0,0)
    this.localScene = new THREE.Scene();
    this.localScene.environment = this.envRT.texture;
    this.localCamera = new THREE.PerspectiveCamera(58, w / h, 0.2, 60_000);
    this.localCamera.position.set(16, 8, 38);

    this.localControls = new OrbitControls(this.localCamera, this.renderer.domElement);
    this.localControls.enableDamping = !this.isSoftwareGl;
    this.localControls.dampingFactor = 0.08;
    this.localControls.minDistance = 8;
    this.localControls.maxDistance = 420;
    this.localControls.enablePan = false;

    this.localScene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.65));
    this.localSun = new THREE.DirectionalLight(0xfff5e4, 2.2);
    this.localSun.position.set(60, 40, 85);
    this.localSun.castShadow = true;
    this.localSun.shadow.mapSize.set(1024, 1024);
    this.localSun.shadow.camera.left = -45;
    this.localSun.shadow.camera.right = 45;
    this.localSun.shadow.camera.top = 45;
    this.localSun.shadow.camera.bottom = -45;
    this.localScene.add(this.localSun);

    this.rocketVisual = createRocketModel();
    this.localScene.add(this.rocketVisual.root);

    this.launchpadGroup = createLaunchpadModel();
    this.localScene.add(this.launchpadGroup);

    // 4. Scène Carte Orbitale (Système Solaire + Terre-Lune)
    this.mapScene = new THREE.Scene();
    this.mapScene.background = new THREE.Color(0x030712);
    this.mapScene.add(createStarfield(1600, 18000));
    this.mapScene.add(new THREE.AmbientLight(0xffffff, 0.65));
    const mapSunLight = new THREE.PointLight(0xfff5e4, 2.2, 0, 0);
    mapSunLight.position.set(0, 0, 0);
    this.mapScene.add(mapSunLight);
    const mapDirLight = new THREE.DirectionalLight(0xfff5e4, 1.1);
    mapDirLight.position.set(500, 400, 350);
    this.mapScene.add(mapDirLight);

    this.mapCamera = new THREE.PerspectiveCamera(48, w / h, 0.2, 42000);
    this.mapControls = new OrbitControls(this.mapCamera, this.renderer.domElement);
    this.mapControls.enableDamping = !this.isSoftwareGl;
    this.mapControls.minDistance = 8;
    this.mapControls.maxDistance = 14000;
    this.mapControls.enabled = false;

    // 4A. Groupe Système Solaire (1 unité = 1 million km)
    this.mapSolarGroup = new THREE.Group();
    this.mapScene.add(this.mapSolarGroup);

    for (const b of ACTIVE_BODIES_PHASE1) {
      const tex = bodyTextures.get(b.id)!;
      const rVis = SOLAR_DISPLAY_RADII[b.id] ?? 2.2;
      const mat =
        b.id === 'sun'
          ? new THREE.MeshBasicMaterial({ map: tex, color: 0xfff3b0 })
          : new THREE.MeshStandardMaterial({
              map: tex,
              roughness: 0.72,
              metalness: 0.05,
              emissive: new THREE.Color(0xffffff),
              emissiveMap: tex,
              emissiveIntensity: 0.35,
            });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(rVis, 32, 22), mat);

      if (b.id === 'sun') {
        mesh.add(createAtmoHaloMesh(rVis * 1.45, 0xfbbf24));
      }
      if (b.hasRings) {
        const ringGeo = new THREE.RingGeometry(rVis * 1.32, rVis * 2.4, 56);
        const ringMat = new THREE.MeshBasicMaterial({
          map: ringsTex,
          side: THREE.DoubleSide,
          transparent: true,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2.2;
        mesh.add(ring);
      }

      this.mapSolarGroup.add(mesh);
      this.mapSolarMeshes.set(b.id, mesh);

      // Cercle orbital autour du Soleil pour chaque planète
      if (b.parentId === 'sun') {
        const orbPts: THREE.Vector3[] = [];
        const orbR = b.orbitRadius * SOLAR_MAP_SCALE;
        for (let i = 0; i <= 180; i++) {
          const a = (i / 180) * Math.PI * 2;
          orbPts.push(new THREE.Vector3(Math.cos(a) * orbR, 0, Math.sin(a) * orbR));
        }
        const orbLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(orbPts),
          new THREE.LineBasicMaterial({
            color: new THREE.Color(b.color),
            transparent: true,
            opacity: 0.38,
          }),
        );
        this.mapSolarGroup.add(orbLine);
      }
    }

    // 4B. Groupe Terre-Lune (1 unité = 1 000 km, origine flottante = Terre)
    this.mapLocalGroup = new THREE.Group();
    this.mapLocalGroup.visible = false;
    this.mapScene.add(this.mapLocalGroup);

    const earthTex = bodyTextures.get('earth')!;
    const moonTex = bodyTextures.get('moon')!;
    this.mapLocalEarth = new THREE.Mesh(
      new THREE.SphereGeometry(CELESTIAL_BODIES.earth.radius * EARTH_MOON_MAP_SCALE, 48, 32),
      new THREE.MeshStandardMaterial({
        map: earthTex,
        roughness: 0.78,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: earthTex,
        emissiveIntensity: 0.14,
      }),
    );
    this.mapLocalGroup.add(this.mapLocalEarth);

    const leoPts: THREE.Vector3[] = [];
    const leoR = (CELESTIAL_BODIES.earth.radius + 200_000) * EARTH_MOON_MAP_SCALE;
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      leoPts.push(new THREE.Vector3(Math.cos(a) * leoR, 0, Math.sin(a) * leoR));
    }
    this.mapLocalGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(leoPts),
        new THREE.LineBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.8 }),
      ),
    );

    const moonOrbPts: THREE.Vector3[] = [];
    const moonOrbR = CELESTIAL_BODIES.moon.orbitRadius * EARTH_MOON_MAP_SCALE;
    for (let i = 0; i <= 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      moonOrbPts.push(new THREE.Vector3(Math.cos(a) * moonOrbR, 0, Math.sin(a) * moonOrbR));
    }
    this.mapLocalGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(moonOrbPts),
        new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.55 }),
      ),
    );

    this.mapLocalMoon = new THREE.Mesh(
      new THREE.SphereGeometry(CELESTIAL_BODIES.moon.radius * EARTH_MOON_MAP_SCALE, 32, 24),
      new THREE.MeshStandardMaterial({
        map: moonTex,
        roughness: 0.9,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: moonTex,
        emissiveIntensity: 0.16,
      }),
    );
    this.mapLocalGroup.add(this.mapLocalMoon);

    // Marqueurs partagés sur la carte
    this.mapCraftMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshBasicMaterial({ color: 0x22c55e }),
    );
    this.mapScene.add(this.mapCraftMarker);

    this.mapOrbitLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x38bdf8 }),
    );
    this.mapScene.add(this.mapOrbitLine);

    this.mapTransferLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.72 }),
    );
    this.mapScene.add(this.mapTransferLine);

    this.mapApMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    );
    this.mapPeMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
    );
    this.mapEncounterMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xc084fc }),
    );
    this.mapEncounterMarker.visible = false;
    this.mapScene.add(this.mapApMarker, this.mapPeMarker, this.mapEncounterMarker);

    // 5. Scène Surface Planétaire (diorama 3D interactif de chaque astre)
    this.surfaceScene = new THREE.Scene();
    this.surfaceScene.environment = this.envRT.texture;
    this.surfaceCamera = new THREE.PerspectiveCamera(54, w / h, 0.2, 900);
    this.surfaceCamera.position.set(18, 9.5, 25);
    this.surfaceControls = new OrbitControls(this.surfaceCamera, this.renderer.domElement);
    this.surfaceControls.enableDamping = true;
    this.surfaceControls.dampingFactor = 0.08;
    this.surfaceControls.enablePan = false;
    this.surfaceControls.minDistance = 6;
    this.surfaceControls.maxDistance = 95;
    this.surfaceControls.maxPolarAngle = Math.PI * 0.48;
    this.surfaceControls.target.set(0, 1.8, 0);
    this.surfaceControls.enabled = false;
    this.surfaceDiorama = createSurfaceDiorama(this.surfaceScene, 1400, maxAniso);

    // État orbital initial
    const initialBodies = getBodyStatesAtTime(0);
    const initialDom = findDominantBody(this.rocket.position, initialBodies);
    this.lastElements = computeOrbitalElements(this.rocket.position, this.rocket.velocity, initialDom);
    this.lastDestination = predictTrajectoryDestination(
      this.rocket.position,
      this.rocket.velocity,
      0,
      this.rocket.onLaunchpad,
      initialDom,
      this.lastElements,
    );

    this.applyMapCameraPreset('solar_system', 'sun');
    this.applyQuality();
    this.attachEvents();
    this.scheduleNextFrame();
  }

  private attachEvents(): void {
    const detachInput = this.input.attach((action: SpaceShortcutAction) => {
      if (action === 'liftoff_or_stage') this.triggerPrimaryStageAction();
      else if (action === 'cutoff') this.setThrottle(0);
      else if (action === 'full_throttle') this.setThrottle(1);
      else if (action === 'camera') this.cycleCameraMode();
      else if (action === 'warp_up') this.stepTimeWarp(1);
      else if (action === 'warp_down') this.stepTimeWarp(-1);
      else if (action === 'reset') this.resetMission();
    });
    this.cleanups.push(detachInput);

    const onGestureUnlock = () => {
      this.audio.unlockFromGesture();
    };
    window.addEventListener('pointerdown', onGestureUnlock, { passive: true });
    window.addEventListener('keydown', onGestureUnlock, { passive: true });
    this.cleanups.push(() => {
      window.removeEventListener('pointerdown', onGestureUnlock);
      window.removeEventListener('keydown', onGestureUnlock);
    });

    const onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.celestialCamera.aspect = w / h;
      this.celestialCamera.updateProjectionMatrix();
      this.localCamera.aspect = w / h;
      this.localCamera.updateProjectionMatrix();
      this.mapCamera.aspect = w / h;
      this.mapCamera.updateProjectionMatrix();
      this.surfaceCamera.aspect = w / h;
      this.surfaceCamera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    this.cleanups.push(() => window.removeEventListener('resize', onResize));

    const canvas = this.renderer.domElement;
    const onLost = (e: Event) => {
      e.preventDefault();
      this.onContextLostChange?.(true);
    };
    const onRestored = () => this.onContextLostChange?.(false);
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    this.cleanups.push(() => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    });
  }

  public applyQuality(): void {
    const lite = this.qualityMode === 'lite' || this.isSoftwareGl;
    this.renderer.setPixelRatio(lite ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !lite;
    this.localSun.castShadow = !lite;
    this.surfaceDiorama.keyLight.castShadow = !lite;
  }

  public setQualityMode(mode: SpaceQualityMode): void {
    this.qualityMode = mode;
    this.applyQuality();
    this.emitHudNow();
  }

  public setCameraMode(mode: SpaceCameraMode): void {
    this.cameraMode = mode;
    this.localControls.enabled = mode === 'exterior';
    this.mapControls.enabled = mode === 'map';
    this.surfaceControls.enabled = mode === 'surface';
    if (mode === 'surface') {
      this.surfaceDiorama.updateForBody(this.inspectedBodyId);
    }
    this.hasPrevFocus = false;
    this.emitHudNow();
  }

  public inspectPlanetSurface(bodyId: string): void {
    if (!PLANET_SURFACE_DETAILS[bodyId]) return;
    this.inspectedBodyId = bodyId;
    this.surfaceCamera.position.set(18, 9.5, 25);
    this.surfaceControls.target.set(0, 1.8, 0);
    this.surfaceControls.update();
    this.setCameraMode('surface');
  }

  public cycleCameraMode(): void {
    const order: SpaceCameraMode[] = ['exterior', 'cockpit', 'map', 'surface'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.setCameraMode(next);
  }

  public setMapScope(scope: MapViewScope): void {
    this.mapScope = scope;
    const defaultFocus = scope === 'solar_system' ? 'sun' : 'earth';
    this.mapFocusId = defaultFocus;
    this.applyMapCameraPreset(scope, defaultFocus);
    this.emitHudNow();
  }

  public focusMapBody(bodyId: string): void {
    if (bodyId !== 'earth' && bodyId !== 'moon' && bodyId !== 'craft') {
      this.mapScope = 'solar_system';
    }
    this.mapFocusId = bodyId;
    this.applyMapCameraPreset(this.mapScope, bodyId);
    this.emitHudNow();
  }

  private getMapBodyPosition(
    bodyId: string,
    bodies: Map<string, BodyState>,
    scope: MapViewScope,
  ): THREE.Vector3 {
    const earthPos = bodies.get('earth')!.position;
    if (scope === 'earth_moon') {
      if (bodyId === 'craft') {
        return this.rocket.position.clone().sub(earthPos).multiplyScalar(EARTH_MOON_MAP_SCALE);
      }
      if (bodyId === 'moon') {
        return bodies.get('moon')!.position.clone().sub(earthPos).multiplyScalar(EARTH_MOON_MAP_SCALE);
      }
      return new THREE.Vector3(0, 0, 0);
    }

    if (bodyId === 'craft') {
      return this.rocket.position.clone().multiplyScalar(SOLAR_MAP_SCALE);
    }
    if (bodyId === 'moon') {
      const moonPos = bodies.get('moon')!.position;
      return earthPos
        .clone()
        .multiplyScalar(SOLAR_MAP_SCALE)
        .add(moonPos.clone().sub(earthPos).multiplyScalar(SOLAR_MAP_SCALE * 18));
    }
    const st = bodies.get(bodyId);
    return st ? st.position.clone().multiplyScalar(SOLAR_MAP_SCALE) : new THREE.Vector3();
  }

  private applyMapCameraPreset(scope: MapViewScope, focusId: string): void {
    const bodies = getBodyStatesAtTime(this.simTimeSec);
    const target = this.getMapBodyPosition(focusId, bodies, scope);
    this.mapSolarGroup.visible = scope === 'solar_system';
    this.mapLocalGroup.visible = scope === 'earth_moon';

    if (scope === 'earth_moon') {
      this.mapControls.minDistance = 8;
      this.mapControls.maxDistance = 1200;
      const offset = focusId === 'moon' ? new THREE.Vector3(0, 18, 22) : new THREE.Vector3(0, 22, 26);
      this.mapControls.target.copy(target);
      this.mapCamera.position.copy(target).add(offset);
    } else {
      this.mapControls.minDistance = 10;
      this.mapControls.maxDistance = 14000;
      let offset = new THREE.Vector3(0, 480, 660);
      if (focusId !== 'sun') {
        const rVis = SOLAR_DISPLAY_RADII[focusId] ?? 3;
        const dist = focusId === 'saturn' ? 38 : rVis * 7.5;
        offset = new THREE.Vector3(dist * 0.5, dist * 0.75, dist);
      }
      this.mapControls.target.copy(target);
      this.mapCamera.position.copy(target).add(offset);
    }
    this.prevFocusMapPos.copy(target);
    this.hasPrevFocus = true;
    this.mapControls.update();
  }

  public setSasMode(mode: SasMode): void {
    this.rocket.sasMode = mode;
    if (mode !== 'transfer_auto') {
      this.autoWarpEnabled = false;
    } else {
      this.autoWarpEnabled = true;
    }
    this.emitHudNow();
  }

  public setTargetBody(bodyId: string): void {
    if (!CELESTIAL_BODIES[bodyId]) return;
    this.selectedTargetId = bodyId;
    if (bodyId !== this.lastDominantId) {
      this.signaledSois.delete(bodyId);
      this.signaledOrbits.delete(bodyId);
    }
    if (PLANET_SURFACE_DETAILS[bodyId]) {
      this.inspectedBodyId = bodyId;
    }
    this.lockedArrivalTime = null;
    this.showBanner(`Destination sélectionnée : ${CELESTIAL_BODIES[bodyId].name}`);
    this.emitHudNow();
  }

  public launchAutoTourTo(bodyId: string): void {
    if (!CELESTIAL_BODIES[bodyId]) return;
    this.audio.unlockFromGesture();
    this.selectedTargetId = bodyId;
    if (bodyId !== this.lastDominantId) {
      this.signaledSois.delete(bodyId);
      this.signaledOrbits.delete(bodyId);
    }
    this.lockedArrivalTime = null;
    this.rocket.sasMode = 'transfer_auto';
    this.autoWarpEnabled = true;
    if (this.cameraMode === 'surface') {
      this.setCameraMode('exterior');
    }
    if (this.rocket.onLaunchpad) {
      this.rocket.igniteLiftoff();
      this.showBanner(`Décollage et cap automatique vers ${CELESTIAL_BODIES[bodyId].name} !`);
    } else {
      this.showBanner(`Pilote interplanétaire activé → ${CELESTIAL_BODIES[bodyId].name}`);
    }
    this.emitHudNow();
  }

  public refuelRocket(): void {
    this.rocket.refuelActiveStage();
    this.showBanner('Carburant ravitaillé à 100 %');
    this.emitHudNow();
  }

  public setThrottle(val: number): void {
    this.audio.unlockFromGesture();
    this.rocket.throttle = THREE.MathUtils.clamp(val, 0, 1);
    if (this.rocket.throttle > 0.02) {
      this.rocket.engineIgnited = true;
      if (this.rocket.onLaunchpad) {
        this.rocket.igniteLiftoff();
      }
      if (this.timeWarp > 1) {
        this.setTimeWarp(1, 'Accélération coupée pendant la poussée');
      }
    }
    this.emitHudNow();
  }

  public triggerPrimaryStageAction(): void {
    if (this.rocket.onLaunchpad) {
      this.rocket.igniteLiftoff();
      this.showBanner('Allumage — Décollage !');
      this.emitHudNow();
      return;
    }
    const dropped = this.rocket.separateStage();
    if (dropped) {
      this.spawnDetachedStageVisual();
      this.audio.playStageSeparation();
      this.showBanner(`${dropped.name} largué`);
    }
    this.emitHudNow();
  }

  private spawnDetachedStageVisual(): void {
    const g = new THREE.Group();
    const isS1 = this.rocket.activeStageIndex === 1;
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(isS1 ? 1.7 : 1.35, isS1 ? 1.7 : 1.35, isS1 ? 15 : 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.5 }),
    );
    g.add(body);
    g.quaternion.copy(this.rocket.quaternion);
    const forward = new THREE.Vector3(0, 1, 0).applyQuaternion(this.rocket.quaternion);
    const relPos = forward.clone().multiplyScalar(-12);
    const relVel = forward.clone().multiplyScalar(-8);
    g.position.copy(relPos);
    this.localScene.add(g);

    this.detachedStages.push({
      mesh: g,
      relPos,
      relVel,
      angVel: new THREE.Vector3(0.4, 0.2, -0.5),
      life: 16,
    });
  }

  public setTimeWarp(warp: number, reason?: string, manual = true): void {
    if (manual) this.autoWarpEnabled = false;
    const autoVacuumBurn =
      this.rocket.sasMode === 'transfer_auto' && this.lastAltitude > 180_000 && warp <= 10;
    if (this.rocket.throttle > 0.01 && warp > 1 && !autoVacuumBurn) {
      this.timeWarp = 1;
      this.showBanner('Coupez les gaz avant d’accélérer le temps');
      this.emitHudNow();
      return;
    }
    if (!this.rocket.onLaunchpad && this.lastAltitude < 110_000 && warp > 10) {
      this.timeWarp = 10;
      this.showBanner('Max ×10 dans l’atmosphère');
      this.emitHudNow();
      return;
    }
    if (
      !this.rocket.onLaunchpad &&
      this.lastDominantId !== 'sun' &&
      this.lastAltitude < 1_500_000 &&
      warp > 1_000
    ) {
      this.timeWarp = 1_000;
      this.showBanner('Orbite basse : temps ×1 000 max');
      this.emitHudNow();
      return;
    }
    this.timeWarp = warp;
    if (reason) this.showBanner(reason);
    this.emitHudNow();
  }

  public stepTimeWarp(dir: 1 | -1): void {
    const idx = TIME_WARP_STEPS.indexOf(this.timeWarp as (typeof TIME_WARP_STEPS)[number]);
    const currentIdx = idx === -1 ? 0 : idx;
    const nextIdx = THREE.MathUtils.clamp(currentIdx + dir, 0, TIME_WARP_STEPS.length - 1);
    this.setTimeWarp(TIME_WARP_STEPS[nextIdx]);
  }

  public resetMission(): void {
    this.timeWarp = 1;
    this.simTimeSec = 0;
    this.autoWarpEnabled = false;
    this.lockedArrivalTime = null;
    this.lastTransferGuidance = null;
    this.rocket.resetToLaunchpad(0);
    this.missions.resetRun();
    for (const d of this.detachedStages) {
      this.localScene.remove(d.mesh);
    }
    this.detachedStages = [];
    this.arrivalAlert = null;
    this.arrivalAlertTimer = 0;
    this.wasLanded = false;
    this.signaledSois = new Set(['earth']);
    this.signaledOrbits = new Set(['earth']);
    this.audio.stopArrivalSiren();
    this.showBanner('Fusée prête sur le pas de tir');
    this.emitHudNow();
  }

  public dismissArrivalAlert(): void {
    this.arrivalAlert = null;
    this.arrivalAlertTimer = 0;
    this.audio.stopArrivalSiren();
    this.emitHudNow();
  }

  private triggerArrivalSignal(
    bodyId: string,
    bodyName: string,
    kind: ArrivalSirenKind,
    title: string,
    subtitle: string,
  ): void {
    this.arrivalAlert = { bodyId, bodyName, kind, title, subtitle };
    this.arrivalAlertTimer = 11;
    this.audio.playArrivalSiren(kind);
    this.emitHudNow();
  }

  private showBanner(msg: string): void {
    this.statusBanner = msg;
    this.statusTimer = 3.2;
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;

    const nowMs = performance.now();
    const rawDt = (nowMs - this.lastMs) * 0.001;
    this.lastMs = nowMs;
    const frameDt = Math.min(rawDt, 0.05);

    this.fpsSamples++;
    this.fpsAccum += rawDt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccum);
      this.fpsSamples = 0;
      this.fpsAccum = 0;
    }

    if (this.statusTimer > 0) {
      this.statusTimer -= frameDt;
      if (this.statusTimer <= 0) this.statusBanner = null;
    }
    if (this.arrivalAlertTimer > 0) {
      this.arrivalAlertTimer -= frameDt;
      if (this.arrivalAlertTimer <= 0) this.arrivalAlert = null;
    }

    const inputCmd = this.input.sample();
    const bodies = getBodyStatesAtTime(this.simTimeSec);
    const dominant = findDominantBody(this.rocket.position, bodies);
    this.lastDominantId = dominant.data.id;
    this.lastDominantName = dominant.data.name;

    const relPos = this.rocket.position.clone().sub(dominant.position);
    const distCenter = relPos.length();
    const altitude = Math.max(0, distCenter - dominant.data.radius);
    this.lastAltitude = altitude;

    const elementsBefore = computeOrbitalElements(
      this.rocket.position,
      this.rocket.velocity,
      dominant,
    );

    // Plan de transfert et guidage interplanétaire
    this.lastHohmannPlan = computeHohmannPlan(
      this.rocket.position,
      this.rocket.velocity,
      this.simTimeSec,
      dominant,
      this.selectedTargetId,
      bodies,
    );

    let transferGuidance: TransferGuidanceCommand | null = null;
    if (
      this.rocket.sasMode === 'transfer_auto' &&
      !this.rocket.onLaunchpad &&
      !(dominant.data.id === 'earth' && (!elementsBefore.isOrbitAchieved || elementsBefore.periapsisAlt < 145_000))
    ) {
      if (this.lockedArrivalTime === null || this.lockedArrivalTime < this.simTimeSec + 15_000) {
        this.lockedArrivalTime = computeSuggestedArrivalTime(
          this.rocket.position,
          this.simTimeSec,
          dominant,
          this.selectedTargetId,
          bodies,
        );
      }
      transferGuidance = computeTransferAutopilot(
        this.rocket.position,
        this.rocket.velocity,
        this.simTimeSec,
        dominant,
        elementsBefore,
        this.selectedTargetId,
        bodies,
        this.lockedArrivalTime,
      );
      this.lastTransferGuidance = transferGuidance;

      if (transferGuidance.arrivedInOrbit) {
        this.timeWarp = 1;
        this.autoWarpEnabled = false;
        this.rocket.sasMode = 'prograde';
        this.showBanner(`Orbite stabilisée autour de ${dominant.data.name} !`);
        if (!this.signaledOrbits.has(dominant.data.id)) {
          this.signaledOrbits.add(dominant.data.id);
          this.triggerArrivalSignal(
            dominant.data.id,
            dominant.data.name,
            'orbit',
            `Sirène d’arrivée · ${dominant.data.name}`,
            `Destination atteinte : orbite stabilisée autour de ${dominant.data.name}.`,
          );
        }
      } else if (this.autoWarpEnabled) {
        let targetWarp = transferGuidance.suggestedMaxWarp;
        // Frein de sécurité automatique avant d'entrer dans la SOI d'arrivée
        if (
          this.lastDestination.timeToArrivalSec !== null &&
          this.lastDestination.targetBodyId === this.selectedTargetId
        ) {
          const safeWarp = Math.max(1, Math.floor(this.lastDestination.timeToArrivalSec / 4));
          targetWarp = Math.min(targetWarp, safeWarp);
        }
        // Sélectionner le palier <= targetWarp
        let chosen: number = 1;
        for (const step of TIME_WARP_STEPS) {
          if (step <= targetWarp) chosen = step;
        }
        this.timeWarp = chosen;
      }
    } else {
      this.lastTransferGuidance = null;
    }

    // Sécurité warp selon altitude / poussée
    const allowAutoBurnWarp =
      this.rocket.sasMode === 'transfer_auto' &&
      altitude > 180_000 &&
      this.timeWarp <= 10;

    if (this.rocket.throttle > 0.01 && this.timeWarp > 1 && !allowAutoBurnWarp) {
      this.timeWarp = 1;
      this.showBanner('Accélération coupée pendant la poussée');
    }

    if (!this.rocket.onLaunchpad && altitude < 110_000 && this.timeWarp > 10) {
      this.timeWarp = 10;
      this.showBanner('Rentrée atmosphérique : temps ×10 max');
    } else if (
      !this.rocket.onLaunchpad &&
      dominant.data.id !== 'sun' &&
      altitude < 1_500_000 &&
      this.timeWarp > 1_000
    ) {
      this.timeWarp = 1_000;
      this.showBanner('Orbite basse : temps ×1 000 max');
    }

    // Frein de sécurité manuel aussi si on approche une SOI à très haut warp
    if (
      this.timeWarp > 10_000 &&
      this.lastDestination.timeToArrivalSec !== null &&
      this.lastDestination.timeToArrivalSec < frameDt * this.timeWarp * 4
    ) {
      this.timeWarp = 1_000;
      this.showBanner(`Approche ${this.lastDestination.targetBodyName} : temps réduit`);
    }

    const simDt = frameDt * this.timeWarp;
    const omegaBody = dominant.data.id === 'earth' ? (2 * Math.PI) / 86164 : 0;
    const bodySurfaceVel = new THREE.Vector3(
      omegaBody * relPos.z,
      0,
      -omegaBody * relPos.x,
    ).add(dominant.velocity);

    const activeStage = this.rocket.getActiveStage();
    const forwardPreview = new THREE.Vector3(0, 1, 0).applyQuaternion(this.rocket.quaternion);
    const atmo = evaluateAtmosphere(
      dominant.data.atmosphere,
      altitude,
      this.rocket.velocity,
      bodySurfaceVel,
      forwardPreview,
      activeStage.crossSectionArea,
    );
    this.lastPressureRatio = atmo.pressureRatio;
    this.rocket.heatLevel = atmo.heatIntensity;

    const maxPhysDt = dominant.data.id === 'sun' ? 900_000 : 12_000;
    const physDt = this.timeWarp > 1 ? Math.min(simDt, maxPhysDt) : frameDt;
    const { thrustForce, separatedStage } = this.rocket.stepControlsAndPropulsion(
      inputCmd,
      dominant,
      elementsBefore,
      altitude,
      atmo.pressureRatio,
      physDt,
      this.simTimeSec,
      transferGuidance,
      this.lastHohmannPlan?.recommendedBurnDir ?? null,
    );

    if (separatedStage) {
      this.spawnDetachedStageVisual();
      this.audio.playStageSeparation();
      this.showBanner(`${separatedStage.name} largué`);
    }

    if (!this.rocket.onLaunchpad) {
      const totalMass = Math.max(100, this.rocket.getTotalMass());
      const nonGravAccel = thrustForce.clone().add(atmo.dragForce).divideScalar(totalMass);
      integrateRk4Orbital(
        this.rocket.position,
        this.rocket.velocity,
        nonGravAccel,
        this.simTimeSec,
        physDt,
      );

      const postStepBodies = getBodyStatesAtTime(this.simTimeSec + physDt);
      const postStepDom = findDominantBody(this.rocket.position, postStepBodies);
      const postRel = this.rocket.position.clone().sub(postStepDom.position);
      const minCenterDist = postStepDom.data.radius + this.rocket.getCenterToBaseHeight() * 0.4;
      if (postRel.length() <= minCenterDist) {
        const up = postRel.lengthSq() > 1 ? postRel.normalize() : new THREE.Vector3(0, 1, 0);
        this.rocket.position.copy(postStepDom.position).addScaledVector(up, minCenterDist);
        const surfVel = postStepDom.velocity.clone();
        if (postStepDom.data.id === 'earth') {
          surfVel.x += omegaBody * postRel.z;
          surfVel.z -= omegaBody * postRel.x;
        }
        const vn = this.rocket.velocity.clone().sub(surfVel).dot(up);
        if (vn < 0) {
          this.rocket.velocity.addScaledVector(up, -vn * 1.15);
          this.rocket.velocity.lerp(surfVel, 0.5);
        }
        this.rocket.landed = true;
      }
    }

    this.simTimeSec += physDt;

    const postBodies = getBodyStatesAtTime(this.simTimeSec);
    const postDom = findDominantBody(this.rocket.position, postBodies);
    if (postDom.data.id !== this.lastDominantId) {
      this.lastDominantId = postDom.data.id;
      this.lastDominantName = postDom.data.name;
      this.lockedArrivalTime = null;
      if (postDom.data.id === this.selectedTargetId && this.timeWarp > 10) {
        this.timeWarp = 1;
      }
      this.showBanner(`Entrée dans la sphère d’influence : ${postDom.data.name}`);
      if (
        postDom.data.id !== 'sun' &&
        (postDom.data.id === this.selectedTargetId || !this.signaledSois.has(postDom.data.id))
      ) {
        this.signaledSois.add(postDom.data.id);
        this.triggerArrivalSignal(
          postDom.data.id,
          postDom.data.name,
          'soi',
          `Sirène d’approche · ${postDom.data.name}`,
          `La fusée entre dans la zone gravitationnelle de ${postDom.data.name}.`,
        );
      }
    }
    const elementsAfter = computeOrbitalElements(
      this.rocket.position,
      this.rocket.velocity,
      postDom,
    );
    this.lastElements = elementsAfter;

    if (
      postDom.data.id !== 'sun' &&
      postDom.data.id !== 'earth' &&
      elementsAfter.isOrbitAchieved &&
      !this.signaledOrbits.has(postDom.data.id)
    ) {
      this.signaledOrbits.add(postDom.data.id);
      this.triggerArrivalSignal(
        postDom.data.id,
        postDom.data.name,
        'orbit',
        `Sirène d’arrivée · ${postDom.data.name}`,
        `Destination atteinte : mise en orbite réussie autour de ${postDom.data.name}.`,
      );
    }

    const justLanded = this.rocket.landed && !this.wasLanded && !this.rocket.onLaunchpad;
    this.wasLanded = this.rocket.landed;
    if (justLanded) {
      this.triggerArrivalSignal(
        postDom.data.id,
        postDom.data.name,
        'landing',
        `Sirène d’atterrissage · ${postDom.data.name}`,
        `Contact surface : la fusée s’est posée sur ${postDom.data.name} !`,
      );
    }

    const postRelPos = this.rocket.position.clone().sub(postDom.position);
    const postRadialUp = postRelPos.clone().normalize();
    const postRelOrbVel = this.rocket.velocity.clone().sub(postDom.velocity);
    this.lastOrbitalSpeed = postRelOrbVel.length();
    this.lastVerticalSpeed = postRelOrbVel.dot(postRadialUp);

    const postSurfVel = postDom.velocity.clone();
    if (postDom.data.id === 'earth') {
      postSurfVel.x += omegaBody * postRelPos.z;
      postSurfVel.z -= omegaBody * postRelPos.x;
    }
    this.lastSurfaceSpeed = this.rocket.velocity.clone().sub(postSurfVel).length();
    this.lastAltitude = Math.max(0, postRelPos.length() - postDom.data.radius);

    this.destAccum += frameDt;
    if (this.destAccum >= 0.12 || this.rocket.throttle > 0.01) {
      this.destAccum = 0;
      this.lastDestination = predictTrajectoryDestination(
        this.rocket.position,
        this.rocket.velocity,
        this.simTimeSec,
        this.rocket.onLaunchpad,
        postDom,
        elementsAfter,
      );
    }

    const milestoneMsg = this.missions.update(
      this.lastAltitude,
      this.rocket.onLaunchpad,
      elementsAfter,
      this.rocket.totalDeltaV,
    );
    if (milestoneMsg) {
      this.showBanner(milestoneMsg);
    }

    this.audio.update(this.rocket.throttle, atmo.pressureRatio, this.timeWarp);

    this.updateScenesAndRender(frameDt, postBodies, postDom, postRadialUp, atmo.pressureRatio);

    this.hudAccum += frameDt;
    if (this.hudAccum >= 0.04) {
      this.hudAccum = 0;
      this.emitHudNow();
    }

    this.scheduleNextFrame();
  }

  private updateScenesAndRender(
    frameDt: number,
    bodies: Map<string, BodyState>,
    dominant: BodyState,
    radialUp: THREE.Vector3,
    pressureRatio: number,
  ): void {
    const earthState = bodies.get('earth')!;
    const omegaEarth = (2 * Math.PI) / 86164;

    if (this.cameraMode === 'surface') {
      this.surfaceDiorama.animate(performance.now() * 0.001, this.inspectedBodyId);
      this.surfaceControls.update();
      this.cachedPlanetLabels = [];
      this.renderer.clear();
      this.renderer.render(this.surfaceScene, this.surfaceCamera);
      return;
    }

    if (this.cameraMode === 'map') {
      this.renderMapView(bodies, dominant, omegaEarth);
      return;
    }

    // --- RENDU VOL DOUBLE-COUCHE À ORIGINE FLOTTANTE ---
    const skySea = new THREE.Color(0x6ea8df);
    const skyMid = new THREE.Color(0x172554);
    const skySpace = new THREE.Color(0x020617);
    const bgColor = new THREE.Color();
    if (pressureRatio > 0.2) {
      bgColor.copy(skyMid).lerp(skySea, (pressureRatio - 0.2) / 0.8);
    } else {
      bgColor.copy(skySpace).lerp(skyMid, pressureRatio / 0.2);
    }
    this.celestialScene.background = bgColor;
    const starMat = this.starsFlight.material as THREE.PointsMaterial;
    starMat.opacity = THREE.MathUtils.clamp(1 - pressureRatio * 3.5, 0, 0.95);

    // Direction solaire réelle depuis la fusée
    const sunState = bodies.get('sun')!;
    const sunDir = sunState.position.clone().sub(this.rocket.position).normalize();
    this.celestialSunLight.position.copy(sunDir);
    this.localSun.position.copy(sunDir).multiplyScalar(120);

    // Positionner tous les corps du Système Solaire relativement à la fusée (zéro erreur Float32)
    let skyShellIndex = 0;
    for (const vis of this.celestialBodyVisuals.values()) {
      const st = bodies.get(vis.data.id);
      if (!st) continue;
      const deltaM = st.position.clone().sub(this.rocket.position);
      const distM = deltaM.length();

      if (vis.data.id === 'earth') {
        vis.mesh.rotation.y = omegaEarth * this.simTimeSec;
      } else {
        vis.mesh.rotation.y = 0.00003 * this.simTimeSec;
      }

      if (distM <= 450_000_000) {
        // Corps proche (Terre, Lune ou planète approchée) à l'échelle exacte 1 km = 1 unité
        vis.mesh.position.copy(deltaM).multiplyScalar(CELESTIAL_KM_SCALE);
        vis.mesh.scale.setScalar(1);
      } else {
        // Planètes lointaines & Soleil : placés sur la sphère céleste dans leur vraie direction
        // avec diamètre apparent minimum pour qu'elles soient visibles dans le ciel spatial
        const shellDistKm = 480_000 + skyShellIndex * 22_000;
        skyShellIndex++;
        const dir = deltaM.normalize();
        vis.mesh.position.copy(dir).multiplyScalar(shellDistKm);

        const trueApparentRadiusKm = (vis.data.radius / distM) * shellDistKm;
        const minVisualKm =
          vis.data.id === 'sun'
            ? shellDistKm * 0.018
            : vis.data.hasRings
              ? shellDistKm * 0.0075
              : shellDistKm * 0.0055;
        const targetRadiusKm = Math.max(trueApparentRadiusKm, minVisualKm);
        vis.mesh.scale.setScalar(targetRadiusKm / vis.baseRadiusKm);
      }
    }

    // Fusée locale à (0,0,0)
    this.rocketVisual.root.quaternion.copy(this.rocket.quaternion);
    this.rocketVisual.updateVisualState(
      this.rocket.activeStageIndex,
      this.rocket.throttle,
      pressureRatio,
      this.rocket.heatLevel,
      this.simTimeSec,
    );

    // Pas de tir visible sous 40 km de la surface terrestre
    if (this.lastAltitude < 40_000 && dominant.data.id === 'earth') {
      this.launchpadGroup.visible = true;
      const earthR = CELESTIAL_BODIES.earth.radius;
      const angle = omegaEarth * this.simTimeSec;
      const padLocalOffset = new THREE.Vector3(
        Math.sin(angle) * earthR,
        0,
        Math.cos(angle) * earthR,
      );
      const padWorldPos = earthState.position.clone().add(padLocalOffset);
      this.launchpadGroup.position.copy(padWorldPos).sub(this.rocket.position);
      this.launchpadGroup.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        padLocalOffset.clone().normalize(),
      );
    } else {
      this.launchpadGroup.visible = false;
    }

    // Étages largués
    for (let i = this.detachedStages.length - 1; i >= 0; i--) {
      const ds = this.detachedStages[i];
      ds.life -= frameDt;
      ds.relPos.addScaledVector(ds.relVel, frameDt);
      ds.mesh.position.copy(ds.relPos);
      ds.mesh.rotation.x += ds.angVel.x * frameDt;
      ds.mesh.rotation.z += ds.angVel.z * frameDt;
      if (ds.life <= 0) {
        this.localScene.remove(ds.mesh);
        this.detachedStages.splice(i, 1);
      }
    }

    if (this.cameraMode === 'exterior') {
      this.localCamera.up.copy(radialUp);
      this.localControls.target.set(0, 0, 0);
      this.localControls.update();
    } else {
      const upLocal = new THREE.Vector3(0, 1, 0).applyQuaternion(this.rocket.quaternion);
      const camPos = upLocal.clone().multiplyScalar(14.5);
      const lookTarget = camPos
        .clone()
        .add(upLocal.clone().multiplyScalar(30))
        .add(radialUp.clone().multiplyScalar(-2.5));
      this.localCamera.position.copy(camPos);
      this.localCamera.up.copy(radialUp);
      this.localCamera.lookAt(lookTarget);
    }

    // Caméra céleste centrée sur l'origine flottante (décalage localCamera seulement)
    this.celestialCamera.quaternion.copy(this.localCamera.quaternion);
    this.celestialCamera.position.copy(this.localCamera.position).multiplyScalar(CELESTIAL_KM_SCALE);
    this.celestialCamera.updateMatrixWorld();
    this.starsFlight.position.set(0, 0, 0);

    // Projeter les planètes visibles dès qu'on quitte la basse atmosphère
    if (pressureRatio < 0.45) {
      this.cachedPlanetLabels = this.projectFlightSkyLabels(bodies, dominant);
    } else {
      this.cachedPlanetLabels = [];
    }

    this.renderer.clear();
    this.renderer.render(this.celestialScene, this.celestialCamera);
    this.renderer.clearDepth();
    this.renderer.render(this.localScene, this.localCamera);
  }

  private renderMapView(
    bodies: Map<string, BodyState>,
    dominant: BodyState,
    omegaEarth: number,
  ): void {
    this.mapSolarGroup.visible = this.mapScope === 'solar_system';
    this.mapLocalGroup.visible = this.mapScope === 'earth_moon';

    const earthState = bodies.get('earth')!;
    const moonState = bodies.get('moon')!;

    if (this.mapScope === 'solar_system') {
      // Positionner toutes les planètes autour du Soleil
      for (const b of ACTIVE_BODIES_PHASE1) {
        const mesh = this.mapSolarMeshes.get(b.id);
        const st = bodies.get(b.id);
        if (!mesh || !st) continue;
        if (b.id === 'moon') {
          mesh.position.copy(this.getMapBodyPosition('moon', bodies, 'solar_system'));
        } else {
          mesh.position.copy(st.position).multiplyScalar(SOLAR_MAP_SCALE);
        }
        if (b.id === 'earth') {
          mesh.rotation.y = omegaEarth * this.simTimeSec;
        }
      }

      // Position du vaisseau dans le repère solaire (décalé si collé à la planète exagérée)
      const craftPos = this.rocket.position.clone().multiplyScalar(SOLAR_MAP_SCALE);
      if (dominant.data.id !== 'sun') {
        const domMapPos = this.getMapBodyPosition(dominant.data.id, bodies, 'solar_system');
        const rVis = SOLAR_DISPLAY_RADII[dominant.data.id] ?? 2.5;
        const relScaled = craftPos.clone().sub(domMapPos);
        const minVisOffset = rVis + 1.5;
        if (relScaled.length() < minVisOffset) {
          const dir =
            relScaled.lengthSq() > 1e-8
              ? relScaled.normalize()
              : this.rocket.position.clone().sub(dominant.position).normalize();
          craftPos.copy(domMapPos).addScaledVector(dir, minVisOffset);
        }
      }
      this.mapCraftMarker.position.copy(craftPos);
      this.mapCraftMarker.scale.setScalar(4.8);

      // Orbite autour du corps dominant (ou orbite visible autour de la planète)
      const { points, apoapsisRelPos, periapsisRelPos } = sampleOrbitTrajectory(this.lastElements, 180);
      const domMapPos = this.getMapBodyPosition(dominant.data.id, bodies, 'solar_system');
      const rVis = dominant.data.id === 'sun' ? 0 : (SOLAR_DISPLAY_RADII[dominant.data.id] ?? 2.5);
      const maxRelM = points.reduce((acc, pt) => Math.max(acc, pt.length()), 1);
      const orbScale =
        dominant.data.id !== 'sun' && maxRelM * SOLAR_MAP_SCALE < rVis + 2.2
          ? (rVis + 2.2) / maxRelM
          : SOLAR_MAP_SCALE;

      const scaledPts = points.map((p) => p.multiplyScalar(orbScale).add(domMapPos));
      this.mapOrbitLine.geometry.dispose();
      this.mapOrbitLine.geometry = new THREE.BufferGeometry().setFromPoints(scaledPts);

      this.mapApMarker.scale.setScalar(3.8);
      this.mapPeMarker.scale.setScalar(3.8);
      this.mapEncounterMarker.scale.setScalar(4.5);

      if (apoapsisRelPos) {
        this.mapApMarker.visible = true;
        this.mapApMarker.position.copy(apoapsisRelPos).multiplyScalar(orbScale).add(domMapPos);
      } else {
        this.mapApMarker.visible = false;
      }

      if (periapsisRelPos) {
        this.mapPeMarker.visible = true;
        this.mapPeMarker.position.copy(periapsisRelPos).multiplyScalar(orbScale).add(domMapPos);
      } else {
        this.mapPeMarker.visible = false;
      }

      if (this.lastDestination.encounterWorldPos) {
        this.mapEncounterMarker.visible = true;
        this.mapEncounterMarker.position
          .copy(this.lastDestination.encounterWorldPos)
          .multiplyScalar(SOLAR_MAP_SCALE);
      } else {
        this.mapEncounterMarker.visible = false;
      }
    } else {
      // Vue Terre-Lune (1 unité = 1 000 km, origine flottante = Terre)
      this.mapLocalEarth.position.set(0, 0, 0);
      this.mapLocalEarth.rotation.y = omegaEarth * this.simTimeSec;

      this.mapLocalMoon.position
        .copy(moonState.position)
        .sub(earthState.position)
        .multiplyScalar(EARTH_MOON_MAP_SCALE);

      this.mapCraftMarker.position
        .copy(this.rocket.position)
        .sub(earthState.position)
        .multiplyScalar(EARTH_MOON_MAP_SCALE);
      this.mapCraftMarker.scale.setScalar(1);

      const { points, apoapsisRelPos, periapsisRelPos } = sampleOrbitTrajectory(this.lastElements, 180);
      const domOffset = dominant.position.clone().sub(earthState.position).multiplyScalar(EARTH_MOON_MAP_SCALE);
      const scaledPts = points.map((p) => p.multiplyScalar(EARTH_MOON_MAP_SCALE).add(domOffset));
      this.mapOrbitLine.geometry.dispose();
      this.mapOrbitLine.geometry = new THREE.BufferGeometry().setFromPoints(scaledPts);

      this.mapApMarker.scale.setScalar(1);
      this.mapPeMarker.scale.setScalar(1);
      this.mapEncounterMarker.scale.setScalar(1);

      if (apoapsisRelPos) {
        this.mapApMarker.visible = true;
        this.mapApMarker.position.copy(apoapsisRelPos).multiplyScalar(EARTH_MOON_MAP_SCALE).add(domOffset);
      } else {
        this.mapApMarker.visible = false;
      }

      if (periapsisRelPos) {
        this.mapPeMarker.visible = true;
        this.mapPeMarker.position.copy(periapsisRelPos).multiplyScalar(EARTH_MOON_MAP_SCALE).add(domOffset);
      } else {
        this.mapPeMarker.visible = false;
      }

      if (this.lastDestination.encounterWorldPos) {
        this.mapEncounterMarker.visible = true;
        this.mapEncounterMarker.position
          .copy(this.lastDestination.encounterWorldPos)
          .sub(earthState.position)
          .multiplyScalar(EARTH_MOON_MAP_SCALE);
      } else {
        this.mapEncounterMarker.visible = false;
      }
    }

    // Tracer l'arc de transfert de Hohmann / Lambert prévu vers la planète cible
    if (this.lastHohmannPlan && this.lastHohmannPlan.transferArcWorld.length >= 2) {
      this.mapTransferLine.visible = true;
      const arcPts = this.lastHohmannPlan.transferArcWorld.map((pt) =>
        this.mapScope === 'solar_system'
          ? pt.clone().multiplyScalar(SOLAR_MAP_SCALE)
          : pt.clone().sub(earthState.position).multiplyScalar(EARTH_MOON_MAP_SCALE),
      );
      this.mapTransferLine.geometry.dispose();
      this.mapTransferLine.geometry = new THREE.BufferGeometry().setFromPoints(arcPts);
    } else {
      this.mapTransferLine.visible = false;
    }

    // Suivre le corps ciblé sans bloquer la rotation manuelle d'OrbitControls
    const focusNow = this.getMapBodyPosition(this.mapFocusId, bodies, this.mapScope);
    if (this.hasPrevFocus) {
      const deltaFocus = focusNow.clone().sub(this.prevFocusMapPos);
      this.mapControls.target.add(deltaFocus);
      this.mapCamera.position.add(deltaFocus);
    }
    this.prevFocusMapPos.copy(focusNow);
    this.hasPrevFocus = true;

    this.mapControls.update();
    this.mapCamera.updateMatrixWorld();

    this.cachedPlanetLabels = this.projectMapLabels(bodies, dominant);

    this.renderer.clear();
    this.renderer.render(this.mapScene, this.mapCamera);
  }

  private projectFlightSkyLabels(
    bodies: Map<string, BodyState>,
    dominant: BodyState,
  ): PlanetLabelProjection[] {
    const out: PlanetLabelProjection[] = [];
    const proj = new THREE.Vector3();

    for (const vis of this.celestialBodyVisuals.values()) {
      // Ne pas étiqueter le corps juste sous nos pieds si on est proche
      if (vis.data.id === dominant.data.id && this.lastAltitude < vis.data.radius * 3) continue;
      const st = bodies.get(vis.data.id);
      if (!st) continue;

      proj.copy(vis.mesh.position).project(this.celestialCamera);
      if (proj.z >= 1 || proj.z < -1) continue;

      const xPct = (proj.x * 0.5 + 0.5) * 100;
      const yPct = (-proj.y * 0.5 + 0.5) * 100;
      if (xPct < 3 || xPct > 97 || yPct < 8 || yPct > 90) continue;

      const distM = st.position.distanceTo(this.rocket.position);
      out.push({
        id: vis.data.id,
        name: vis.data.name,
        color: vis.data.color,
        xPct,
        yPct,
        distanceStr: formatBodyDistance(distM),
        isDominant: vis.data.id === dominant.data.id,
        isTarget: vis.data.id === this.lastDestination.targetBodyId,
      });
    }
    return out;
  }

  private projectMapLabels(
    bodies: Map<string, BodyState>,
    dominant: BodyState,
  ): PlanetLabelProjection[] {
    const out: PlanetLabelProjection[] = [];
    const proj = new THREE.Vector3();
    const list =
      this.mapScope === 'earth_moon'
        ? [CELESTIAL_BODIES.earth, CELESTIAL_BODIES.moon]
        : ACTIVE_BODIES_PHASE1;

    for (const b of list) {
      const st = bodies.get(b.id);
      if (!st) continue;
      const mapPos = this.getMapBodyPosition(b.id, bodies, this.mapScope);
      proj.copy(mapPos).project(this.mapCamera);
      if (proj.z >= 1 || proj.z < -1) continue;

      const xPct = (proj.x * 0.5 + 0.5) * 100;
      const yPct = (-proj.y * 0.5 + 0.5) * 100;
      if (xPct < 2 || xPct > 98 || yPct < 7 || yPct > 92) continue;

      const distM = st.position.distanceTo(this.rocket.position);
      out.push({
        id: b.id,
        name: b.name,
        color: b.color,
        xPct,
        yPct,
        distanceStr: formatBodyDistance(distM),
        isDominant: b.id === dominant.data.id,
        isTarget: b.id === this.lastDestination.targetBodyId,
      });
    }
    return out;
  }

  private computeNavballAngles(
    bodies: Map<string, BodyState>,
    dominant: BodyState,
  ): SpaceHudSnapshot['navball'] {
    const radialUp = this.rocket.position.clone().sub(dominant.position).normalize();
    const north = new THREE.Vector3(0, 1, 0);
    const east = new THREE.Vector3().crossVectors(north, radialUp);
    if (east.lengthSq() < 1e-6) east.set(1, 0, 0);
    else east.normalize();
    const trueNorth = new THREE.Vector3().crossVectors(radialUp, east).normalize();

    const dirToAngles = (dir: THREE.Vector3) => {
      const upComp = THREE.MathUtils.clamp(dir.dot(radialUp), -1, 1);
      const pitchDeg = THREE.MathUtils.radToDeg(Math.asin(upComp));
      const eComp = dir.dot(east);
      const nComp = dir.dot(trueNorth);
      const headingDeg = ((THREE.MathUtils.radToDeg(Math.atan2(eComp, nComp)) % 360) + 360) % 360;
      return { pitchDeg, headingDeg };
    };

    const nose = new THREE.Vector3(0, 1, 0).applyQuaternion(this.rocket.quaternion).normalize();
    const rightWing = new THREE.Vector3(1, 0, 0).applyQuaternion(this.rocket.quaternion).normalize();
    const craftAngles = dirToAngles(nose);
    const rollDeg = THREE.MathUtils.radToDeg(
      Math.asin(THREE.MathUtils.clamp(rightWing.dot(radialUp), -1, 1)),
    );

    const relV = this.rocket.velocity.clone().sub(dominant.velocity);
    const proDir = relV.lengthSq() > 1 ? relV.normalize() : east;
    const retroDir = proDir.clone().negate();
    const h = new THREE.Vector3().crossVectors(
      this.rocket.position.clone().sub(dominant.position),
      relV,
    );
    const normDir = h.lengthSq() > 1 ? h.normalize() : north;

    const pro = dirToAngles(proDir);
    const ret = dirToAngles(retroDir);
    const nrm = dirToAngles(normDir);
    const rad = dirToAngles(radialUp);
    const targetVec =
      this.lastTransferGuidance?.desiredForward ??
      this.lastHohmannPlan?.recommendedBurnDir ??
      proDir;
    const tgt = dirToAngles(targetVec);

    void bodies;
    return {
      pitchDeg: craftAngles.pitchDeg,
      headingDeg: craftAngles.headingDeg,
      rollDeg,
      progradePitch: pro.pitchDeg,
      progradeYaw: pro.headingDeg,
      retroPitch: ret.pitchDeg,
      retroYaw: ret.headingDeg,
      normalPitch: nrm.pitchDeg,
      normalYaw: nrm.headingDeg,
      radialPitch: rad.pitchDeg,
      radialYaw: rad.headingDeg,
      targetPitch: tgt.pitchDeg,
      targetYaw: tgt.headingDeg,
    };
  }

  public emitHudNow(): void {
    const bodies = getBodyStatesAtTime(this.simTimeSec);
    const dominant = findDominantBody(this.rocket.position, bodies);
    const active = this.rocket.getActiveStage();
    const mass = this.rocket.getTotalMass();
    const r = Math.max(dominant.data.radius, this.rocket.position.distanceTo(dominant.position));
    const localG = dominant.data.mu / (r * r);
    const twr = mass > 0 ? this.rocket.currentThrustN / (mass * localG) : 0;

    this.onTelemetry({
      cameraMode: this.cameraMode,
      qualityMode: this.qualityMode,
      mapScope: this.mapScope,
      mapFocusId: this.mapFocusId,
      inspectedBodyId: this.inspectedBodyId,
      timeWarp: this.timeWarp,
      simTimeSec: this.simTimeSec,
      dominantBodyName: this.lastDominantName,
      altitudeM: this.lastAltitude,
      orbitalSpeed: this.lastOrbitalSpeed,
      surfaceSpeed: this.lastSurfaceSpeed,
      verticalSpeed: this.lastVerticalSpeed,
      throttle: this.rocket.throttle,
      engineIgnited: this.rocket.engineIgnited,
      onLaunchpad: this.rocket.onLaunchpad,
      activeStageIndex: this.rocket.activeStageIndex,
      totalStages: this.rocket.stages.length,
      activeStageName: active.name,
      fuelRatio: this.rocket.getActiveFuelRatio(),
      totalDeltaV: this.rocket.totalDeltaV,
      stageDeltaV: this.rocket.stageDeltaV,
      isp: this.rocket.currentIsp,
      thrustKN: this.rocket.currentThrustN * 0.001,
      twr,
      pressureRatio: this.lastPressureRatio,
      heatLevel: this.rocket.heatLevel,
      sasMode: this.rocket.sasMode,
      ascentPhase: this.rocket.ascentPhase,
      apoapsisAlt: this.lastElements.apoapsisAlt,
      periapsisAlt: this.lastElements.periapsisAlt,
      eccentricity: this.lastElements.eccentricity,
      periodSec: this.lastElements.periodSec,
      inclinationDeg: this.lastElements.inclinationDeg,
      timeToApoapsis: this.lastElements.timeToApoapsis,
      timeToPeriapsis: this.lastElements.timeToPeriapsis,
      isOrbitAchieved: this.lastElements.isOrbitAchieved,
      navball: this.computeNavballAngles(bodies, dominant),
      missionSteps: this.missions.steps.map((s) => ({ ...s })),
      missionScore: this.missions.currentScore,
      bestScore: this.missions.stats.bestOrbitScore,
      fps: this.currentFps,
      gamepadName: this.input.activeGamepadName,
      statusBanner: this.statusBanner,
      arrivalAlert: this.arrivalAlert,
      destination: {
        targetBodyId: this.lastDestination.targetBodyId,
        targetBodyName: this.lastDestination.targetBodyName,
        status: this.lastDestination.status,
        summaryLabel: this.lastDestination.summaryLabel,
        detailLabel: this.lastDestination.detailLabel,
        moonDistanceM: this.lastDestination.moonDistanceM,
        moonClosingSpeed: this.lastDestination.moonClosingSpeed,
      },
      selectedTargetId: this.selectedTargetId,
      autoPhaseLabel: this.lastTransferGuidance?.phaseLabel ?? null,
      transferPlan: this.lastHohmannPlan
        ? {
            targetId: this.lastHohmannPlan.targetId,
            targetName: this.lastHohmannPlan.targetName,
            departureDv: this.lastHohmannPlan.departureDv,
            captureDv: this.lastHohmannPlan.captureDv,
            totalEstimatedDv: this.lastHohmannPlan.totalEstimatedDv,
            transferDurationSec: this.lastHohmannPlan.transferDurationSec,
            phaseAngleDeg: this.lastHohmannPlan.phaseAngleDeg,
            isWindowGood: this.lastHohmannPlan.isWindowGood,
          }
        : null,
      tour: {
        visitedBodyIds: Array.from(this.missions.sessionVisitedIds),
        orbitedBodyIds: Array.from(this.missions.sessionOrbitedIds),
      },
      planetLabels: this.cachedPlanetLabels,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    for (const c of this.cleanups) c();
    this.localControls.dispose();
    this.mapControls.dispose();
    this.surfaceControls.dispose();
    this.envRT.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
