import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { FlightControllerConfig, InputConfig } from '../config/droneConfig';

interface PidTuningDrawerProps {
  open: boolean;
  onClose: () => void;
  controllerConfig: FlightControllerConfig;
  inputConfig: InputConfig;
  groundEffect: boolean;
  onUpdateController: (next: FlightControllerConfig) => void;
  onUpdateInput: (next: InputConfig) => void;
  onToggleGroundEffect: (enabled: boolean) => void;
  onResetDefaults: () => void;
  history: Array<{ t: number; pitch: number; targetPitch: number; roll: number; alt: number }>;
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
}) => (
  <label className="flex flex-col gap-1 text-xs">
    <div className="flex items-center justify-between text-slate-300">
      <span>{label}</span>
      <span className="font-telemetry text-slate-100">
        {value.toFixed(step < 0.05 ? 3 : 2)}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="h-1.5 w-full cursor-pointer appearance-none rounded bg-slate-700 accent-sky-400"
    />
  </label>
);

/**
 * Panneau coulissant de réglage PID, courbe de réponse en direct et paramètres d'entrée.
 */
export const PidTuningDrawer: React.FC<PidTuningDrawerProps> = ({
  open,
  onClose,
  controllerConfig,
  inputConfig,
  groundEffect,
  onUpdateController,
  onUpdateInput,
  onToggleGroundEffect,
  onResetDefaults,
  history,
}) => {
  if (!open) return null;

  // Construction du tracé SVG (consigne tangage vs tangage mesuré)
  const w = 310;
  const h = 92;
  const maxDeg = Math.max(15, controllerConfig.maxTiltDeg);

  const toPath = (extractor: (pt: { pitch: number; targetPitch: number; roll: number }) => number) => {
    if (history.length < 2) return '';
    return history
      .map((pt, idx) => {
        const x = (idx / Math.max(1, history.length - 1)) * w;
        const val = extractor(pt);
        const y = h * 0.5 - (val / maxDeg) * (h * 0.42);
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${Math.max(2, Math.min(h - 2, y)).toFixed(1)}`;
      })
      .join(' ');
  };

  const targetPath = toPath((p) => p.targetPitch);
  const actualPath = toPath((p) => p.pitch);
  const rollPath = toPath((p) => p.roll);

  return (
    <aside
      aria-label="Réglages PID et réponse"
      className="fixed right-4 top-16 bottom-24 z-30 w-[min(360px,calc(100vw-2rem))] overflow-y-auto no-scrollbar rounded-xl border border-white/12 bg-slate-950/92 p-4 text-slate-100 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Réglages PID & Pilotage</h2>
          <p className="text-[11px] text-slate-400">
            Ajustement en direct de la boucle à 240 Hz
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onResetDefaults}
            title="Rétablir les gains par défaut"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le panneau PID"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Graphique temps réel de réponse d'assiette */}
      <div className="mt-3 rounded-lg border border-white/10 bg-slate-900/90 p-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="font-medium text-slate-200">Réponse d&apos;assiette (degrés)</span>
          <div className="flex items-center gap-2.5 text-[10px]">
            <span className="text-amber-400">Consigne</span>
            <span className="text-sky-400">Tangage</span>
            <span className="text-emerald-400">Roulis</span>
          </div>
        </div>
        <svg width="100%" viewBox={`0 0 ${w} ${h}`} className="block overflow-hidden rounded bg-slate-950/80">
          <line x1="0" y1={h * 0.5} x2={w} y2={h * 0.5} stroke="rgba(148,163,184,0.2)" strokeDasharray="3 3" />
          {targetPath && (
            <path d={targetPath} fill="none" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="4 2" />
          )}
          {rollPath && (
            <path d={rollPath} fill="none" stroke="#34d399" strokeWidth="1.3" opacity="0.8" />
          )}
          {actualPath && (
            <path d={actualPath} fill="none" stroke="#38bdf8" strokeWidth="1.8" />
          )}
        </svg>
      </div>

      {/* Section Assiette / Angle */}
      <div className="mt-4 space-y-2.5">
        <h3 className="text-xs font-semibold text-sky-300">Stabilisation Angle (Roulis / Tangage)</h3>
        <SliderRow
          label="Gain Angle (Kp externe)"
          value={controllerConfig.angleKp}
          min={2.0}
          max={12.0}
          step={0.1}
          onChange={(v) => onUpdateController({ ...controllerConfig, angleKp: v })}
        />
        <SliderRow
          label="Inclinaison max"
          value={controllerConfig.maxTiltDeg}
          min={15}
          max={50}
          step={1}
          unit="°"
          onChange={(v) => onUpdateController({ ...controllerConfig, maxTiltDeg: v })}
        />
        <SliderRow
          label="Vitesse angulaire P"
          value={controllerConfig.rateRollPitch.kp}
          min={0.04}
          max={0.35}
          step={0.005}
          onChange={(v) =>
            onUpdateController({
              ...controllerConfig,
              rateRollPitch: { ...controllerConfig.rateRollPitch, kp: v },
            })
          }
        />
        <SliderRow
          label="Vitesse angulaire I"
          value={controllerConfig.rateRollPitch.ki}
          min={0}
          max={0.3}
          step={0.005}
          onChange={(v) =>
            onUpdateController({
              ...controllerConfig,
              rateRollPitch: { ...controllerConfig.rateRollPitch, ki: v },
            })
          }
        />
        <SliderRow
          label="Vitesse angulaire D"
          value={controllerConfig.rateRollPitch.kd}
          min={0}
          max={0.06}
          step={0.002}
          onChange={(v) =>
            onUpdateController({
              ...controllerConfig,
              rateRollPitch: { ...controllerConfig.rateRollPitch, kd: v },
            })
          }
        />
      </div>

      {/* Section Altitude */}
      <div className="mt-4 space-y-2.5 border-t border-white/10 pt-3">
        <h3 className="text-xs font-semibold text-emerald-300">Maintien d&apos;altitude</h3>
        <SliderRow
          label="Altitude P (externe)"
          value={controllerConfig.altitudeOuterKp}
          min={0.5}
          max={4.0}
          step={0.05}
          onChange={(v) => onUpdateController({ ...controllerConfig, altitudeOuterKp: v })}
        />
        <SliderRow
          label="Vario P"
          value={controllerConfig.altitude.kp}
          min={0.08}
          max={0.6}
          step={0.01}
          onChange={(v) =>
            onUpdateController({
              ...controllerConfig,
              altitude: { ...controllerConfig.altitude, kp: v },
            })
          }
        />
        <SliderRow
          label="Vario I"
          value={controllerConfig.altitude.ki}
          min={0}
          max={0.25}
          step={0.005}
          onChange={(v) =>
            onUpdateController({
              ...controllerConfig,
              altitude: { ...controllerConfig.altitude, ki: v },
            })
          }
        />
        <SliderRow
          label="Vario D"
          value={controllerConfig.altitude.kd}
          min={0}
          max={0.18}
          step={0.005}
          onChange={(v) =>
            onUpdateController({
              ...controllerConfig,
              altitude: { ...controllerConfig.altitude, kd: v },
            })
          }
        />
      </div>

      {/* Section Pilotage & Physique */}
      <div className="mt-4 space-y-2.5 border-t border-white/10 pt-3">
        <h3 className="text-xs font-semibold text-amber-300">Commandes & Effet de sol</h3>
        <SliderRow
          label="Expo des manches"
          value={inputConfig.expo}
          min={0}
          max={0.8}
          step={0.05}
          onChange={(v) => onUpdateInput({ ...inputConfig, expo: v })}
        />
        <SliderRow
          label="Sensibilité"
          value={inputConfig.sensitivity}
          min={0.4}
          max={1.4}
          step={0.05}
          onChange={(v) => onUpdateInput({ ...inputConfig, sensitivity: v })}
        />
        <label className="mt-1 flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-slate-900/70 px-3 py-2 text-xs">
          <span className="text-slate-200">Effet de sol (coussin d&apos;air)</span>
          <input
            type="checkbox"
            checked={groundEffect}
            onChange={(e) => onToggleGroundEffect(e.target.checked)}
            className="h-4 w-4 accent-sky-400"
          />
        </label>
      </div>
    </aside>
  );
};
