import { RocketControlInput } from '../vehicles/rocketVehicle';

export type SpaceShortcutAction =
  | 'liftoff_or_stage'
  | 'cutoff'
  | 'full_throttle'
  | 'camera'
  | 'warp_up'
  | 'warp_down'
  | 'reset';

/**
 * Entrées de pilotage spatial : clavier (AZERTY/QWERTY + flèches), manette Gamepad API, et tactile.
 */
export class SpaceInputManager {
  private keys = new Set<string>();
  private touchStick = { x: 0, y: 0 };
  private touchThrottleDelta = 0;
  public activeGamepadName: string | null = null;
  private onShortcut?: (action: SpaceShortcutAction) => void;

  public attach(onShortcut?: (action: SpaceShortcutAction) => void): () => void {
    this.onShortcut = onShortcut;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      const code = e.code;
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
        if (code === 'Space') this.onShortcut?.('liftoff_or_stage');
        else if (code === 'KeyX') this.onShortcut?.('cutoff');
        else if (code === 'KeyZ' && !e.shiftKey) {
          // Raccourci plein gaz uniquement avec KeyT pour ne pas entrer en conflit avec AZERTY Z (monter/tangage)
        } else if (code === 'KeyT') this.onShortcut?.('full_throttle');
        else if (code === 'KeyC' || code === 'KeyM') this.onShortcut?.('camera');
        else if (code === 'Period') this.onShortcut?.('warp_up');
        else if (code === 'Comma') this.onShortcut?.('warp_down');
        else if (code === 'KeyR') this.onShortcut?.('reset');
      }
      this.keys.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onBlur = () => this.keys.clear();

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }

  public setTouchStick(x: number, y: number): void {
    this.touchStick.x = Math.max(-1, Math.min(1, x));
    this.touchStick.y = Math.max(-1, Math.min(1, y));
  }

  public setTouchThrottleDelta(delta: number): void {
    this.touchThrottleDelta = Math.max(-1, Math.min(1, delta));
  }

  public sample(): RocketControlInput {
    let pitch = 0;
    let yaw = 0;
    let roll = 0;
    let throttleDelta = this.touchThrottleDelta;

    // Clavier (W/S ou Flèches pour tangage, A/D ou Flèches pour lacet, Q/E pour roulis, Shift/Ctrl pour gaz)
    if (this.keys.has('KeyW') || this.keys.has('ArrowDown')) pitch -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowUp')) pitch += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) yaw += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) yaw -= 1;
    if (this.keys.has('KeyE')) roll += 1;
    if (this.keys.has('KeyQ')) roll -= 1;

    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) throttleDelta += 1;
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight')) throttleDelta -= 1;

    // Manette Gamepad API
    const pads =
      typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let gpName: string | null = null;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p || !p.connected) continue;
      gpName = p.id;
      const dz = 0.08;
      const ax0 = Math.abs(p.axes[0] ?? 0) > dz ? p.axes[0] : 0;
      const ax1 = Math.abs(p.axes[1] ?? 0) > dz ? p.axes[1] : 0;
      const ax3 = Math.abs(p.axes[3] ?? 0) > dz ? -(p.axes[3] ?? 0) : 0;
      yaw += ax0;
      pitch += ax1;
      throttleDelta += ax3;
      break;
    }
    this.activeGamepadName = gpName;

    pitch = clamp1(pitch + this.touchStick.y);
    yaw = clamp1(yaw + this.touchStick.x);
    roll = clamp1(roll);
    throttleDelta = clamp1(throttleDelta);

    return { pitch, yaw, roll, throttleDelta };
  }
}

function clamp1(v: number): number {
  return v > 1 ? 1 : v < -1 ? -1 : v;
}
