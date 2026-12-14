import React, { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  HelpCircle,
  Power,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  CameraMode,
  FlightControllerConfig,
  FlightMode,
  InputConfig,
  MOTOR_LAYOUT,
  QualityMode,
} from '../config/droneConfig';
import { HudTelemetrySnapshot } from '../world/droneScene';
import { ArtificialHorizon } from './ArtificialHorizon';
import { PidTuningDrawer } from './PidTuningDrawer';
import { VirtualJoysticks } from './VirtualJoysticks';

interface FlightHudProps {
  telemetry: HudTelemetrySnapshot;
  controllerConfig: FlightControllerConfig;
  inputConfig: InputConfig;
  groundEffect: boolean;
  audioEnabled: boolean;
  touchControlsEnabled: boolean;
  dockCollapsed: boolean;
  onToggleDock: () => void;
  onTakeoff: () => void;
  onToggleArm: () => void;
  onReset: () => void;
  onSelectFlightMode: (mode: FlightMode) => void;
  onSelectCamera: (mode: CameraMode) => void;
  onSelectQuality: (mode: QualityMode) => void;
  onToggleAudio: () => void;
  onToggleTouchControls: () => void;
  onTouchLeft: (x: number, y: number) => void;
  onTouchRight: (x: number, y: number) => void;
  onUpdateController: (next: FlightControllerConfig) => void;
  onUpdateInput: (next: InputConfig) => void;
  onToggleGroundEffect: (enabled: boolean) => void;
  onResetPidDefaults: () => void;
  onManualThrottleSlider: (val: number) => void;
  manualThrottle: number;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Poursuite',
  fpv: 'FPV',
  top: 'Dessus',
  free: 'Libre',
};

function cardinalFromDeg(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return dirs[Math.round(deg / 45) % 8];
}

/**
 * Interface de vol complète : barre supérieure épurée, horizon artificiel central,
 * dock inférieur escamotable et joysticks tactiles optionnels.
 */
export const FlightHud: React.FC<FlightHudProps> = ({
  telemetry,
  controllerConfig,
  inputConfig,
  groundEffect,
  audioEnabled,
  touchControlsEnabled,
  dockCollapsed,
  onToggleDock,
  onTakeoff,
  onToggleArm,
  onReset,
  onSelectFlightMode,
  onSelectCamera,
  onSelectQuality,
  onToggleAudio,
  onToggleTouchControls,
  onTouchLeft,
  onTouchRight,
  onUpdateController,
  onUpdateInput,
  onToggleGroundEffect,
  onResetPidDefaults,
  onManualThrottleSlider,
  manualThrottle,
}) => {
  const [pidOpen, setPidOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const headingStr = String(Math.round(telemetry.headingDeg)).padStart(3, '0');
  const cardinal = cardinalFromDeg(telemetry.headingDeg);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Barre supérieure compacte — 3 zones propres sans surcharge */}
      <header className="pointer-events-auto flex items-center justify-between gap-4 border-b border-white/10 bg-slate-950/78 px-4 py-2 text-slate-100">
        {/* Zone 1 : Marque + état clair sans pastilles décoratives */}
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-hud text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            AéroSim
          </span>
          <span className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap truncate">
            {telemetry.armed ? 'Moteurs armés' : 'Désarmé'}
            <span className="mx-1.5" aria-hidden="true">·</span>
            {telemetry.flightMode === 'angle_althold' ? 'Mode Angle (Alt. tenue)' : 'Mode Angle (Gaz manuel)'}
            <span className="mx-1.5" aria-hidden="true">·</span>
            {telemetry.fps} IPS
          </span>
        </div>

        {/* Zone 2 : Télémétrie principale tabulaire */}
        <div className="flex items-center gap-4 sm:gap-6 font-hud text-xs sm:text-sm">
          <div className="flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="text-[10px] font-sans text-slate-400">ALT</span>
            <span className="font-semibold text-sky-300">{telemetry.altitudeAgl.toFixed(1)} m</span>
          </div>
          <div className="flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="text-[10px] font-sans text-slate-400">VIT</span>
            <span className="font-semibold text-white">{telemetry.horizontalSpeed.toFixed(1)} m/s</span>
          </div>
          <div className="hidden md:flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="text-[10px] font-sans text-slate-400">VARIO</span>
            <span
              className={`font-semibold ${
                telemetry.verticalSpeed >= 0 ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {telemetry.verticalSpeed >= 0 ? '+' : ''}
              {telemetry.verticalSpeed.toFixed(1)} m/s
            </span>
          </div>
          <div className="flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="text-[10px] font-sans text-slate-400">CAP</span>
            <span className="font-semibold text-amber-300">
              {headingStr}° {cardinal}
            </span>
          </div>
          <div className="hidden lg:flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="text-[10px] font-sans text-slate-400">DIST</span>
            <span className="font-semibold text-slate-200">{telemetry.distanceHome.toFixed(0)} m</span>
          </div>
        </div>

        {/* Zone 3 : Actions utilitaires */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPidOpen((v) => !v)}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              pidOpen
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                : 'border-white/12 bg-slate-900/90 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Réglages PID</span>
          </button>
          <button
            type="button"
            onClick={() => setHelpOpen((v) => !v)}
            title="Commandes et raccourcis"
            aria-label="Afficher l'aide des commandes"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-slate-900/90 text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Horizon artificiel centré */}
      <ArtificialHorizon
        rollDeg={telemetry.rollDeg}
        pitchDeg={telemetry.pitchDeg}
        isFpv={telemetry.cameraMode === 'fpv'}
      />

      {/* Invite de décollage initiale discrète quand le drone est au sol et désarmé */}
      {!telemetry.armed && telemetry.onGround && !helpOpen && (
        <div className="pointer-events-auto mx-auto mb-auto mt-6 flex items-center gap-3 rounded-xl border border-white/12 bg-slate-950/82 px-4 py-2 text-xs text-slate-200 shadow-lg">
          <span>
            Appuyez sur <strong className="font-hud text-sky-300">Espace</strong> ou cliquez sur{' '}
            <strong>Décoller (2 m)</strong> pour stabiliser en stationnaire.
          </span>
          <button
            type="button"
            onClick={onTakeoff}
            className="rounded-lg bg-sky-500 px-3 py-1 font-medium text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
          >
            Décoller
          </button>
        </div>
      )}

      {/* Modale d'aide clavier / manette */}
      {helpOpen && (
        <div className="pointer-events-auto fixed left-1/2 top-16 z-30 w-[min(460px,calc(100vw-2rem))] -translate-x-1/2 rounded-xl border border-white/15 bg-slate-950/94 p-4 text-xs text-slate-200 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <span className="text-sm font-semibold text-white">Commandes de vol</span>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
            <div><strong className="text-sky-300">Espace</strong> : Décollage auto 2 m</div>
            <div><strong className="text-sky-300">M</strong> : Armer / Désarmer</div>
            <div><strong className="text-sky-300">Z / S</strong> (ou W/S) : Monter / Descendre</div>
            <div><strong className="text-sky-300">Q / D</strong> (ou A/D) : Lacet G / D</div>
            <div><strong className="text-sky-300">Flèches ↑ ↓</strong> : Avancer / Reculer</div>
            <div><strong className="text-sky-300">Flèches ← →</strong> : Incliner Gauche / Droite</div>
            <div><strong className="text-sky-300">C</strong> : Changer de caméra</div>
            <div><strong className="text-sky-300">R</strong> : Réinitialiser au pad</div>
            <div><strong className="text-sky-300">H</strong> : Masquer / Afficher le dock</div>
            <div><strong className="text-sky-300">Manette</strong> : Mode 2 automatique</div>
          </div>
        </div>
      )}

      {/* Panneau latéral PID & graphique de réponse */}
      <PidTuningDrawer
        open={pidOpen}
        onClose={() => setPidOpen(false)}
        controllerConfig={controllerConfig}
        inputConfig={inputConfig}
        groundEffect={groundEffect}
        onUpdateController={onUpdateController}
        onUpdateInput={onUpdateInput}
        onToggleGroundEffect={onToggleGroundEffect}
        onResetDefaults={onResetPidDefaults}
        history={telemetry.pidHistory}
      />

      {/* Joysticks tactiles (mobile ou activés manuellement) */}
      {touchControlsEnabled && (
        <VirtualJoysticks onLeftChange={onTouchLeft} onRightChange={onTouchRight} />
      )}

      {/* Dock inférieur unifié et escamotable (zéro occlusion centrale) */}
      <div className="pointer-events-none fixed bottom-3 left-1/2 z-20 flex w-[min(940px,95vw)] -translate-x-1/2 flex-col items-center">
        <button
          type="button"
          onClick={onToggleDock}
          className="pointer-events-auto mb-1 flex items-center gap-1 rounded-t-lg border border-b-0 border-white/12 bg-slate-950/85 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Contrôles (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Masquer (H)</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-white/12 bg-slate-950/88 px-3.5 py-2.5 shadow-2xl">
            {/* Actions principales de vol */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onTakeoff}
                className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
              >
                Décoller (2 m)
              </button>
              <button
                type="button"
                onClick={onToggleArm}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  telemetry.armed
                    ? 'border-rose-400/50 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                    : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                <span>{telemetry.armed ? 'Désarmer' : 'Armer'}</span>
              </button>
              <button
                type="button"
                onClick={onReset}
                title="Replacer sur l'aire de décollage (R)"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Mode de vol Angle */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-0.5 border border-white/10">
              <button
                type="button"
                onClick={() => onSelectFlightMode('angle_althold')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  telemetry.flightMode === 'angle_althold'
                    ? 'bg-sky-500/25 text-sky-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Angle + Alt.
              </button>
              <button
                type="button"
                onClick={() => onSelectFlightMode('angle_manual')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  telemetry.flightMode === 'angle_manual'
                    ? 'bg-amber-500/25 text-amber-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Angle Manuel
              </button>
            </div>

            {/* Curseur de gaz direct en mode Angle Manuel */}
            {telemetry.flightMode === 'angle_manual' && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400 whitespace-nowrap">Gaz</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={manualThrottle}
                  onChange={(e) => onManualThrottleSlider(parseFloat(e.target.value))}
                  className="h-1.5 w-20 cursor-pointer accent-amber-400"
                />
                <span className="font-telemetry w-9 text-right text-amber-300">
                  {Math.round(manualThrottle * 100)}%
                </span>
              </div>
            )}

            {/* Puissance des 4 moteurs (barres M1–M4) */}
            <div className="flex items-center gap-1.5 px-1" title="Puissance instantanée des 4 moteurs">
              {MOTOR_LAYOUT.map((m, idx) => {
                const pct = Math.round(telemetry.motorOutputs[idx] * 100);
                return (
                  <div key={m.id} className="flex flex-col items-center gap-0.5">
                    <div className="flex h-6 w-2.5 items-end overflow-hidden rounded-sm bg-slate-800">
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full transition-none ${
                          pct > 85 ? 'bg-amber-400' : 'bg-sky-400'
                        }`}
                      />
                    </div>
                    <span className="font-telemetry text-[9px] text-slate-400">{m.id}</span>
                  </div>
                );
              })}
            </div>

            {/* Caméra + Qualité + Tactile + Audio */}
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-0.5 border border-white/10">
                <Camera className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-slate-400" />
                {(['chase', 'fpv', 'top', 'free'] as CameraMode[]).map((cam) => (
                  <button
                    key={cam}
                    type="button"
                    onClick={() => onSelectCamera(cam)}
                    className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      telemetry.cameraMode === cam
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {CAMERA_LABELS[cam]}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  onSelectQuality(telemetry.qualityMode === 'standard' ? 'lite' : 'standard')
                }
                title="Basculer entre qualité Standard et Mode allégé pour téléphone"
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  telemetry.qualityMode === 'lite'
                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/12 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {telemetry.qualityMode === 'lite' ? 'Mode allégé' : 'Standard'}
              </button>

              <button
                type="button"
                onClick={onToggleTouchControls}
                title="Afficher / masquer les joysticks tactiles"
                aria-label="Joysticks tactiles"
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                  touchControlsEnabled
                    ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                    : 'border-white/12 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={onToggleAudio}
                title={audioEnabled ? 'Couper le son des rotors' : 'Activer le son des rotors'}
                aria-label="Audio des rotors"
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                  audioEnabled
                    ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                    : 'border-white/12 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {audioEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              </button>

              {telemetry.gamepadName && (
                <span
                  title={`Manette connectée : ${telemetry.gamepadName}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                >
                  <Gamepad2 className="h-4 w-4" />
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
