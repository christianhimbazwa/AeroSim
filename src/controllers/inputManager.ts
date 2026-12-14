import { DEFAULT_INPUT_CONFIG, FlightMode, InputConfig } from '../config/droneConfig';
import { PilotCommand } from './flightController';

export interface TouchStickInput {
  x: number; // [-1..1]
  y: number; // [-1..1]
}

/**
 * Gestionnaire unifié des entrées pilote :
 * - Clavier (AZERTY + QWERTY + Flèches directionnelles)
 * - Manette via Gamepad API
 * - Joysticks virtuels tactiles (téléphone / tablette)
 * - Courbe d'expo, sensibilité et zone morte configurables
 */
export class InputManager {
  public config: InputConfig;
  public activeGamepadName: string | null = null;

  private keysDown = new Set<string>();
  private manualThrottleLevel = 0.46; // Niveau de gaz mémorisé en mode Angle manuel
  private touchLeft: TouchStickInput = { x: 0, y: 0 };
  private touchRight: TouchStickInput = { x: 0, y: 0 };

  private onActionCallback: ((action: 'takeoff' | 'reset' | 'arm' | 'camera' | 'hud') => void) | null = null;

  constructor(config: InputConfig = DEFAULT_INPUT_CONFIG) {
    this.config = { ...config };
  }

  public attach(
    onAction?: (action: 'takeoff' | 'reset' | 'arm' | 'camera' | 'hud') => void,
  ): () => void {
    this.onActionCallback = onAction ?? null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      const code = e.code;
      // Empêcher le défilement de page avec Espace ou les flèches
      if (
        code === 'Space' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        e.preventDefault();
      }

      if (!e.repeat) {
        if (code === 'Space') this.onActionCallback?.('takeoff');
        else if (code === 'KeyR') this.onActionCallback?.('reset');
        else if (code === 'KeyM') this.onActionCallback?.('arm');
        else if (code === 'KeyC') this.onActionCallback?.('camera');
        else if (code === 'KeyH') this.onActionCallback?.('hud');
      }

      this.keysDown.add(code);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      this.keysDown.delete(e.code);
    };

    const handleBlur = () => {
      this.keysDown.clear();
    };

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }

  public setTouchLeft(x: number, y: number): void {
    this.touchLeft.x = Math.max(-1, Math.min(1, x));
    this.touchLeft.y = Math.max(-1, Math.min(1, y));
  }

  public setTouchRight(x: number, y: number): void {
    this.touchRight.x = Math.max(-1, Math.min(1, x));
    this.touchRight.y = Math.max(-1, Math.min(1, y));
  }

  public setManualThrottle(value: number): void {
    this.manualThrottleLevel = Math.max(0, Math.min(1, value));
  }

  public getManualThrottle(): number {
    return this.manualThrottleLevel;
  }

  /**
   * Applique zone morte, courbe d'expo et sensibilité sur un axe [-1..1].
   */
  public applyExpo(raw: number): number {
    const dz = this.config.deadzone;
    if (Math.abs(raw) < dz) return 0;

    const sign = Math.sign(raw);
    const norm = (Math.abs(raw) - dz) / (1 - dz);
    const e = this.config.expo;
    const curved = norm * (1 - e) + norm * norm * norm * e;
    return Math.max(-1, Math.min(1, sign * curved * this.config.sensitivity));
  }

  /**
   * Lit les entrées clavier + Gamepad + tactile et retourne la commande pilote normalisée.
   */
  public sample(mode: FlightMode, dt: number): PilotCommand {
    // 1. Clavier (support transparent AZERTY ZQSD + QWERTY WASD via event.code)
    // En event.code physique : KeyW = W (QWERTY) / Z (AZERTY), KeyS = S, KeyA = A/Q, KeyD = D
    let kbThrottle = 0;
    if (this.keysDown.has('KeyW') || this.keysDown.has('PageUp')) kbThrottle += 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ShiftLeft') || this.keysDown.has('PageDown')) {
      kbThrottle -= 1;
    }

    let kbYaw = 0;
    if (this.keysDown.has('KeyD') || this.keysDown.has('KeyE')) kbYaw += 1;
    if (this.keysDown.has('KeyA') || this.keysDown.has('KeyQ')) kbYaw -= 1;

    let kbPitch = 0;
    if (this.keysDown.has('ArrowUp')) kbPitch += 1;
    if (this.keysDown.has('ArrowDown')) kbPitch -= 1;

    let kbRoll = 0;
    if (this.keysDown.has('ArrowRight')) kbRoll += 1;
    if (this.keysDown.has('ArrowLeft')) kbRoll -= 1;

    // 2. Manette (Gamepad API, disposition standard Mode 2)
    let gpThrottle = 0;
    let gpYaw = 0;
    let gpRoll = 0;
    let gpPitch = 0;
    let hasGamepadThrottle = false;

    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let foundName: string | null = null;
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (!pad || !pad.connected) continue;
      foundName = pad.id;
      // Axes standard : 0 = L-X (Lacet), 1 = L-Y (Gaz, haut = -1), 2 = R-X (Roulis), 3 = R-Y (Tangage, haut = -1)
      gpYaw = pad.axes[0] ?? 0;
      gpThrottle = -(pad.axes[1] ?? 0);
      gpRoll = pad.axes[2] ?? 0;
      gpPitch = -(pad.axes[3] ?? 0);
      if (Math.abs(gpThrottle) > this.config.deadzone) {
        hasGamepadThrottle = true;
      }
      break;
    }
    this.activeGamepadName = foundName;

    // 3. Fusion Clavier + Gamepad + Tactile
    const rawRoll = clamp1(kbRoll + gpRoll + this.touchRight.x);
    const rawPitch = clamp1(kbPitch + gpPitch + this.touchRight.y);
    const rawYaw = clamp1(kbYaw + gpYaw + this.touchLeft.x);
    const rawThrottle = clamp1(kbThrottle + gpThrottle + this.touchLeft.y);

    const roll = this.applyExpo(rawRoll);
    const pitch = this.applyExpo(rawPitch);
    const yaw = this.applyExpo(rawYaw);

    let throttle = 0;
    if (mode === 'angle_althold') {
      throttle = this.applyExpo(rawThrottle);
    } else {
      // En mode gaz manuel : les touches montent/descendent progressivement le levier de gaz,
      // tandis qu'une manette centrée peut ajuster finement autour du niveau de vol.
      if (Math.abs(kbThrottle) > 0.01) {
        this.manualThrottleLevel = Math.max(
          0,
          Math.min(1, this.manualThrottleLevel + kbThrottle * 0.42 * dt),
        );
      } else if (Math.abs(this.touchLeft.y) > 0.05) {
        this.manualThrottleLevel = (this.touchLeft.y + 1) * 0.5;
      } else if (hasGamepadThrottle) {
        this.manualThrottleLevel = Math.max(0, Math.min(1, (gpThrottle + 1) * 0.5));
      }
      throttle = this.manualThrottleLevel;
    }

    return { roll, pitch, yaw, throttle };
  }
}

function clamp1(v: number): number {
  return v > 1 ? 1 : v < -1 ? -1 : v;
}
