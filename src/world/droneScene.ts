import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CameraMode,
  DEFAULT_CONTROLLER_CONFIG,
  DEFAULT_DRONE_CONFIG,
  FlightMode,
  PHYSICS_DT,
  QualityMode,
} from '../config/droneConfig';
import { FlightController } from '../controllers/flightController';
import { InputManager } from '../controllers/inputManager';
import { QuadcopterPhysics } from '../physics/quadcopterPhysics';
import { RotorAudioSynth } from '../utils/audioSynth';
import { createDroneModel, DroneVisualHandles } from './droneModel';
import { createTerrainWorld, TerrainWorldHandles } from './terrainWorld';

export interface HudTelemetrySnapshot {
  armed: boolean;
  flightMode: FlightMode;
  cameraMode: CameraMode;
  qualityMode: QualityMode;
  altitudeAgl: number;
  targetAltitude: number;
  verticalSpeed: number;
  horizontalSpeed: number;
  headingDeg: number;
  rollDeg: number;
  pitchDeg: number;
  distanceHome: number;
  motorOutputs: [number, number, number, number];
  integrity: number;
  onGround: boolean;
  groundEffectFactor: number;
  fps: number;
  gamepadName: string | null;
  stickCommand: {
    roll: number;
    pitch: number;
    yaw: number;
    throttle: number;
  };
  pidHistory: Array<{ t: number; pitch: number; targetPitch: number; roll: number; alt: number }>;
}

const _camDesiredPos = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();
const _camOffset = new THREE.Vector3();
const _forwardDir = new THREE.Vector3();
const _eulerTemp = new THREE.Euler(0, 0, 0, 'YXZ');
const _yawQuat = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);

/**
 * Détecte un rendu WebGL logiciel (SwiftShader / llvmpipe / WARP) pour adapter le coût GPU.
 */
function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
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

/**
 * Orchestrateur complet de la scène Three.js, de la boucle physique 240 Hz et des caméras.
 */
export class DroneSimulationEngine {
  public physics: QuadcopterPhysics;
  public controller: FlightController;
  public input: InputManager;
  public audio: RotorAudioSynth;

  public cameraMode: CameraMode = 'chase';
  public qualityMode: QualityMode = 'standard';

  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private orbitControls: OrbitControls;
  private sunLight: THREE.DirectionalLight;
  private droneVisual: DroneVisualHandles;
  private world: TerrainWorldHandles;
  private envRT: THREE.WebGLRenderTarget;

  private isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;
  private accumulator = 0;
  private lastTimeMs = performance.now();
  private simTimeSec = 0;
  private hudEmitAccum = 0;

  private fpsSamples = 0;
  private fpsAccumTime = 0;
  private currentFps = 60;

  private camCurrentPos = new THREE.Vector3(0, 3.0, 6.5);
  private camCurrentLook = new THREE.Vector3(0, 0.8, 0);
  private prevDronePos = new THREE.Vector3();

  private pidHistory: Array<{
    t: number;
    pitch: number;
    targetPitch: number;
    roll: number;
    alt: number;
  }> = [];
  private historySampleAccum = 0;

  private onTelemetry: (snapshot: HudTelemetrySnapshot) => void;
  private onContextLostChange?: (lost: boolean) => void;
  private cleanupListeners: Array<() => void> = [];

  constructor(
    container: HTMLElement,
    onTelemetry: (snapshot: HudTelemetrySnapshot) => void,
    onActionShortcut?: (action: 'takeoff' | 'reset' | 'arm' | 'camera' | 'hud') => void,
    onContextLostChange?: (lost: boolean) => void,
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.onContextLostChange = onContextLostChange;

    this.isSoftwareGl = detectSoftwareWebGL();
    const isMobileViewport = window.innerWidth < 768 || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
    this.qualityMode = isMobileViewport ? 'lite' : 'standard';

    this.physics = new QuadcopterPhysics(DEFAULT_DRONE_CONFIG);
    this.controller = new FlightController(DEFAULT_CONTROLLER_CONFIG);
    this.input = new InputManager();
    this.audio = new RotorAudioSynth();

    // 1. Renderer Three.js avec gestion stricte du pipeline de couleur
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    // 2. Scène, ciel et brouillard d'horizon
    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x98c1e4);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0x98c1e4, 0.0042);

    // Environnement PBR procédural (reflets métalliques et optiques)
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmremGenerator.dispose();

    // 3. Éclairage 3 points extérieur : Soleil chaud + Ciel/Sol frais
    const hemi = new THREE.HemisphereLight(0xbbe1ff, 0x3b4e34, 0.78);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.15);
    this.sunLight.position.set(32, 48, 24);
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 140;
    const d = 38;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 4. Caméra & OrbitControls (pour le mode vue libre)
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 700);
    this.camera.position.copy(this.camCurrentPos);

    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.enableDamping = !this.isSoftwareGl;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.maxPolarAngle = Math.PI * 0.48;
    this.orbitControls.minDistance = 1.2;
    this.orbitControls.maxDistance = 120;
    this.orbitControls.enabled = false;

    // 5. Monde 3D et drone
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.world = createTerrainWorld(maxAniso);
    this.scene.add(this.world.group);

    this.droneVisual = createDroneModel(this.physics.config);
    this.scene.add(this.droneVisual.root);
    this.scene.add(this.droneVisual.contactShadow);

    this.physics.setSpawn(0, this.world.getGroundHeight(0, 0), 0);
    this.prevDronePos.copy(this.physics.state.position);
    this.applyQualitySettings();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 6. Événements fenêtre, entrées et WebGL Context Loss
    const detachInputs = this.input.attach(onActionShortcut);
    this.cleanupListeners.push(detachInputs);

    const onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    this.cleanupListeners.push(() => window.removeEventListener('resize', onResize));

    const canvas = this.renderer.domElement;
    const onLost = (e: Event) => {
      e.preventDefault();
      this.onContextLostChange?.(true);
    };
    const onRestored = () => {
      this.onContextLostChange?.(false);
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    this.cleanupListeners.push(() => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    });

    this.scheduleNextFrame();
  }

  public setQualityMode(mode: QualityMode): void {
    this.qualityMode = mode;
    this.applyQualitySettings();
    this.emitTelemetryNow();
  }

  private applyQualitySettings(): void {
    const isLite = this.qualityMode === 'lite' || this.isSoftwareGl;
    this.renderer.setPixelRatio(
      isLite ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !isLite;
    this.sunLight.castShadow = !isLite;
    this.world.setQuality(this.qualityMode);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.orbitControls.enabled = mode === 'free';
    if (mode === 'free') {
      this.orbitControls.target.copy(this.physics.state.position);
      const offset = this.camera.position.clone().sub(this.physics.state.position);
      if (offset.length() < 1.5 || offset.length() > 35) {
        this.camera.position.copy(this.physics.state.position).add(new THREE.Vector3(0, 2.4, 5.2));
      }
      this.orbitControls.update();
    }
    this.emitTelemetryNow();
  }

  public cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'fpv', 'top', 'free'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.setCameraMode(next);
    return next;
  }

  public toggleArm(): void {
    const next = !this.controller.armed;
    this.controller.setArm(next, this.physics.state.position.y);
    this.emitTelemetryNow();
  }

  public takeoffHover(): void {
    const gy = this.world.getGroundHeight(
      this.physics.state.position.x,
      this.physics.state.position.z,
    );
    this.controller.requestAutoTakeoff(gy, this.physics.config.skidHeight, 2.2);
    this.emitTelemetryNow();
  }

  public resetDrone(): void {
    this.physics.reset();
    this.controller.setArm(false, this.physics.state.position.y);
    this.controller.resetPids();
    this.input.setManualThrottle(0.46);
    this.pidHistory = [];
    this.emitTelemetryNow();
  }

  public setFlightMode(mode: FlightMode): void {
    this.controller.setMode(mode, this.physics.state.position.y);
    if (mode === 'angle_manual') {
      this.input.setManualThrottle(this.controller.telemetry.collectiveCmd || 0.46);
    }
    this.emitTelemetryNow();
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
    const rawDelta = (nowMs - this.lastTimeMs) * 0.001;
    this.lastTimeMs = nowMs;
    const frameDelta = Math.min(rawDelta, 0.05);

    // Mesure FPS réelle
    this.fpsSamples++;
    this.fpsAccumTime += rawDelta;
    if (this.fpsAccumTime >= 0.5) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccumTime);
      this.fpsSamples = 0;
      this.fpsAccumTime = 0;
    }

    // 1. Pas physique fixe à 240 Hz séparé de l'affichage
    this.accumulator += frameDelta;
    let steps = 0;
    const maxStepsPerFrame = 16;

    while (this.accumulator >= PHYSICS_DT && steps < maxStepsPerFrame) {
      const cmd = this.input.sample(this.controller.mode, PHYSICS_DT);
      const groundY = this.world.getGroundHeight(
        this.physics.state.position.x,
        this.physics.state.position.z,
      );
      const motorCmds = this.controller.update(
        cmd,
        this.physics.state,
        this.physics.config,
        groundY,
        PHYSICS_DT,
      );
      this.physics.step(motorCmds, this.controller.armed, PHYSICS_DT, this.world);

      this.accumulator -= PHYSICS_DT;
      this.simTimeSec += PHYSICS_DT;
      steps++;
    }
    if (steps >= maxStepsPerFrame) {
      this.accumulator = 0;
    }

    // 2. Mise à jour du modèle 3D, hélices, DEL, ombre de contact et soleil
    this.updateVisuals(frameDelta);

    // 3. Mise à jour caméra fluide
    this.updateCamera(frameDelta);

    // 4. Synthèse audio rotors
    this.audio.update(this.physics.state.motorSpeeds, this.controller.armed);

    // 5. Enregistrement court pour le graphique de réponse PID
    this.historySampleAccum += frameDelta;
    if (this.historySampleAccum >= 0.04) {
      this.historySampleAccum = 0;
      this.pidHistory.push({
        t: Number(this.simTimeSec.toFixed(2)),
        pitch: Number(this.controller.telemetry.pitchDeg.toFixed(2)),
        targetPitch: Number(this.controller.telemetry.targetPitchDeg.toFixed(2)),
        roll: Number(this.controller.telemetry.rollDeg.toFixed(2)),
        alt: Number(this.physics.state.altitudeAgl.toFixed(2)),
      });
      if (this.pidHistory.length > 90) {
        this.pidHistory.shift();
      }
    }

    // 6. Rendu Three.js
    this.renderer.render(this.scene, this.camera);

    // 7. Mise à jour du HUD React (~30 Hz pour zéro surcharge DOM)
    this.hudEmitAccum += frameDelta;
    if (this.hudEmitAccum >= 0.033) {
      this.hudEmitAccum = 0;
      this.emitTelemetryNow();
    }

    this.scheduleNextFrame();
  }

  private updateVisuals(dt: number): void {
    const st = this.physics.state;

    this.droneVisual.root.position.copy(st.position);
    this.droneVisual.root.quaternion.copy(st.quaternion);

    // Rotation visuelle des 4 hélices et opacité du disque de flou
    for (let i = 0; i < 4; i++) {
      const speed = st.motorSpeeds[i];
      const spinDir = i === 0 || i === 2 ? -1 : 1;
      const radPerSec = speed * 145;
      this.droneVisual.propRotors[i].rotation.y += spinDir * radPerSec * dt;

      const blurMat = this.droneVisual.propBlurDiscs[i].material as THREE.MeshBasicMaterial;
      blurMat.opacity = THREE.MathUtils.clamp((speed - 0.22) * 0.42, 0, 0.34);
    }

    // Intensité des DEL selon armement
    const ledIntensity = this.controller.armed ? 2.2 : 0.45;
    this.droneVisual.frontLeds.emissiveIntensity = ledIntensity;
    this.droneVisual.rearLeds.emissiveIntensity = ledIntensity;

    // Ombre de contact projetée au sol
    const groundY = this.world.getGroundHeight(st.position.x, st.position.z);
    this.droneVisual.contactShadow.position.set(st.position.x, groundY + 0.065, st.position.z);
    const agl = st.altitudeAgl;
    const shadowScale = 1 + agl * 0.16;
    this.droneVisual.contactShadow.scale.setScalar(shadowScale);
    const shadowMat = this.droneVisual.contactShadow.material as THREE.MeshBasicMaterial;
    shadowMat.opacity = THREE.MathUtils.clamp(0.55 - agl * 0.035, 0.05, 0.55);

    // Recentrage de la caméra d'ombre du soleil autour du drone (quantifié à 1 m pour éviter le scintillement)
    const sx = Math.round(st.position.x);
    const sz = Math.round(st.position.z);
    this.sunLight.target.position.set(sx, groundY, sz);
    this.sunLight.position.set(sx + 32, groundY + 48, sz + 24);
  }

  private updateCamera(dt: number): void {
    const st = this.physics.state;
    const speed = st.velocity.length();

    if (this.cameraMode === 'chase') {
      _eulerTemp.setFromQuaternion(st.quaternion, 'YXZ');
      _yawQuat.setFromAxisAngle(_yAxis, _eulerTemp.y);

      // Caméra en retrait derrière le drone (-Z est l'avant, donc +Z est l'arrière)
      _camOffset.set(0, 1.35, 3.6).applyQuaternion(_yawQuat);
      _camDesiredPos.copy(st.position).add(_camOffset);

      const minCamY = this.world.getGroundHeight(_camDesiredPos.x, _camDesiredPos.z) + 0.55;
      if (_camDesiredPos.y < minCamY) _camDesiredPos.y = minCamY;

      _forwardDir.set(0, 0.25, -2.5).applyQuaternion(_yawQuat);
      _camDesiredLook.copy(st.position).add(_forwardDir);

      this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, _camDesiredPos.x, 7.5, dt);
      this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, _camDesiredPos.y, 7.5, dt);
      this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, _camDesiredPos.z, 7.5, dt);

      this.camCurrentLook.x = THREE.MathUtils.damp(this.camCurrentLook.x, _camDesiredLook.x, 12, dt);
      this.camCurrentLook.y = THREE.MathUtils.damp(this.camCurrentLook.y, _camDesiredLook.y, 12, dt);
      this.camCurrentLook.z = THREE.MathUtils.damp(this.camCurrentLook.z, _camDesiredLook.z, 12, dt);

      this.camera.position.copy(this.camCurrentPos);
      this.camera.lookAt(this.camCurrentLook);
      this.droneVisual.root.visible = true;

      const targetFov = 62 + Math.min(14, speed * 0.85);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
        this.camera.updateProjectionMatrix();
      }
    } else if (this.cameraMode === 'fpv') {
      // Caméra embarquée sur la nacelle frontale avec léger angle vers le haut (10°)
      _camOffset.set(0, 0.02, -0.14).applyQuaternion(st.quaternion);
      this.camera.position.copy(st.position).add(_camOffset);

      _forwardDir.set(0, 0.17, -1).normalize().applyQuaternion(st.quaternion);
      _camDesiredLook.copy(this.camera.position).add(_forwardDir);
      this.camera.up.set(0, 1, 0).applyQuaternion(st.quaternion);
      this.camera.lookAt(_camDesiredLook);
      this.camera.up.set(0, 1, 0);
      this.droneVisual.root.visible = false;

      if (Math.abs(this.camera.fov - 86) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 86, 8, dt);
        this.camera.updateProjectionMatrix();
      }
    } else if (this.cameraMode === 'top') {
      _camDesiredPos.set(st.position.x, st.position.y + 18, st.position.z + 4.5);
      this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, _camDesiredPos.x, 6, dt);
      this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, _camDesiredPos.y, 6, dt);
      this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, _camDesiredPos.z, 6, dt);
      this.camera.position.copy(this.camCurrentPos);
      this.camera.lookAt(st.position);
      this.droneVisual.root.visible = true;

      if (Math.abs(this.camera.fov - 56) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 56, 6, dt);
        this.camera.updateProjectionMatrix();
      }
    } else {
      // Vue libre OrbitControls centrée sur le mouvement du drone
      const deltaPos = _camOffset.copy(st.position).sub(this.prevDronePos);
      this.orbitControls.target.add(deltaPos);
      this.camera.position.add(deltaPos);
      this.orbitControls.update();
      this.droneVisual.root.visible = true;
    }

    this.prevDronePos.copy(st.position);
  }

  public emitTelemetryNow(): void {
    const st = this.physics.state;
    const ctrl = this.controller.telemetry;
    const horizSpeed = Math.hypot(st.velocity.x, st.velocity.z);
    const distHome = Math.hypot(st.position.x, st.position.z);
    const sampleCmd = this.input.sample(this.controller.mode, 0);

    this.onTelemetry({
      armed: this.controller.armed,
      flightMode: this.controller.mode,
      cameraMode: this.cameraMode,
      qualityMode: this.qualityMode,
      altitudeAgl: st.altitudeAgl,
      targetAltitude: ctrl.targetAltitude,
      verticalSpeed: st.velocity.y,
      horizontalSpeed: horizSpeed,
      headingDeg: ctrl.yawDeg,
      rollDeg: ctrl.rollDeg,
      pitchDeg: ctrl.pitchDeg,
      distanceHome: distHome,
      motorOutputs: [...ctrl.motorCommands] as [number, number, number, number],
      integrity: st.integrity,
      onGround: st.onGround,
      groundEffectFactor: st.groundEffectFactor,
      fps: this.currentFps,
      gamepadName: this.input.activeGamepadName,
      stickCommand: sampleCmd,
      pidHistory: [...this.pidHistory],
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    for (const cleanup of this.cleanupListeners) cleanup();
    this.orbitControls.dispose();
    this.world.dispose();
    this.envRT.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
