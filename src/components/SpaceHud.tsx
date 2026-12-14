import React, { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Circle,
  FastForward,
  Flame,
  Fuel,
  Gamepad2,
  Globe,
  HelpCircle,
  Layers,
  Map as MapIcon,
  Navigation,
  Rocket,
  RotateCcw,
  Siren,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ACTIVE_BODIES_PHASE1 } from '../data/planetaryData';
import { TOUR_BODY_ORDER } from '../missions/missionManager';
import { AscentPhase, SasMode } from '../vehicles/rocketVehicle';
import {
  MapViewScope,
  SpaceCameraMode,
  SpaceHudSnapshot,
  SpaceQualityMode,
  TIME_WARP_STEPS,
} from '../world/spaceScene';
import { HelpModal } from './HelpModal';
import { Navball } from './Navball';
import { PlanetSurfacePanel } from './PlanetSurfacePanel';

interface SpaceHudProps {
  snap: SpaceHudSnapshot;
  audioEnabled: boolean;
  touchEnabled: boolean;
  onPrimaryAction: () => void;
  onSetThrottle: (val: number) => void;
  onSelectCamera: (mode: SpaceCameraMode) => void;
  onSelectQuality: (mode: SpaceQualityMode) => void;
  onSelectMapScope: (scope: MapViewScope) => void;
  onFocusMapBody: (bodyId: string) => void;
  onSelectTarget: (bodyId: string) => void;
  onInspectSurface: (bodyId: string) => void;
  onLaunchAutoTour: (bodyId: string) => void;
  onDismissArrivalAlert: () => void;
  onRefuel: () => void;
  onSelectWarp: (warp: number) => void;
  onSelectSas: (mode: SasMode) => void;
  onToggleAudio: () => void;
  onToggleTouch: () => void;
  onTouchStick: (x: number, y: number) => void;
  onReset: () => void;
}

function formatAlt(m: number): string {
  if (!Number.isFinite(m)) return '∞';
  if (Math.abs(m) >= 1_000_000) return `${(m / 1_000_000).toFixed(2)} Mm`;
  if (Math.abs(m) >= 1_000) return `${(m / 1_000).toFixed(1)} km`;
  return `${Math.round(m)} m`;
}

function formatTime(s: number): string {
  if (!Number.isFinite(s)) return '--:--';
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    return `${hrs}h${String(mins % 60).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const PHASE_ICON_LABEL: Record<AscentPhase, string> = {
  prelaunch: 'Prêt',
  vertical: 'Montée',
  gravity_turn: 'Virage',
  coast_apoapsis: 'Balistique',
  circularize: 'Circular.',
  orbit_achieved: 'En orbite',
};

/**
 * HUD spatial épuré : peu de texte, icônes, jauges couleur et contrôles tactiles/clavier/manette.
 */
export const SpaceHud: React.FC<SpaceHudProps> = ({
  snap,
  audioEnabled,
  touchEnabled,
  onPrimaryAction,
  onSetThrottle,
  onSelectCamera,
  onSelectQuality,
  onSelectMapScope,
  onFocusMapBody,
  onSelectTarget,
  onInspectSurface,
  onLaunchAutoTour,
  onDismissArrivalAlert,
  onRefuel,
  onSelectWarp,
  onSelectSas,
  onToggleAudio,
  onToggleTouch,
  onTouchStick,
  onReset,
}) => {
  const [helpOpen, setHelpOpen] = useState(false);
  const stickRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [stickKnob, setStickKnob] = useState({ x: 0, y: 0 });

  const updateTouchKnob = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const maxR = 38;
    let dx = clientX - (r.left + r.width * 0.5);
    let dy = clientY - (r.top + r.height * 0.5);
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    setStickKnob({ x: dx, y: dy });
    onTouchStick(dx / maxR, dy / maxR);
  };

  const resetTouchKnob = () => {
    pointerIdRef.current = null;
    setStickKnob({ x: 0, y: 0 });
    onTouchStick(0, 0);
  };

  const fuelPct = Math.round(snap.fuelRatio * 100);
  const throttlePct = Math.round(snap.throttle * 100);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Étiquettes projetées des planètes (Carte orbitale & Ciel spatial hors basse atmosphère) */}
      {snap.planetLabels.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
          {snap.planetLabels.map((lbl) => (
            <button
              key={lbl.id}
              type="button"
              onClick={() => snap.cameraMode === 'map' && onFocusMapBody(lbl.id)}
              style={{
                left: `${lbl.xPct}%`,
                top: `${lbl.yPct}%`,
                transform: 'translate(-50%, -125%)',
              }}
              className={`absolute flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap ${
                snap.cameraMode === 'map'
                  ? 'pointer-events-auto border border-white/15 bg-slate-950/75 text-slate-100 hover:border-sky-400/60 hover:bg-slate-900'
                  : 'pointer-events-none bg-slate-950/55 text-slate-200/90'
              }`}
            >
              <span
                className="inline-block h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: lbl.color }}
              />
              <span className="font-hud font-semibold">{lbl.name}</span>
              <span className="text-[9px] text-slate-400">{lbl.distanceStr}</span>
            </button>
          ))}
        </div>
      )}

      {/* Bandeau supérieur compact : Télémétrie + Temps + Outils */}
      <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/82 px-3 py-2 text-slate-100">
        {/* Identité & Corps dominant */}
        <div className="flex items-center gap-3">
          <span className="font-hud text-sm font-bold tracking-tight text-white">
            AstraSim
          </span>
          <span className="text-xs text-sky-300 font-medium">
            {snap.dominantBodyName}
          </span>
          <span className="hidden sm:inline text-xs text-slate-400">
            {snap.sasMode === 'ascent_auto' ? PHASE_ICON_LABEL[snap.ascentPhase] : 'Manuel'}
            <span className="mx-1.5">·</span>
            {snap.fps} IPS
          </span>
        </div>

        {/* Jauges numériques principales */}
        <div className="flex items-center gap-3 sm:gap-5 font-hud text-xs">
          <div className="flex items-baseline gap-1">
            <span className="text-[10px] text-slate-400">ALT</span>
            <span className="font-semibold text-sky-300">{formatAlt(snap.altitudeM)}</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-[10px] text-slate-400">VIT</span>
            <span className="font-semibold text-white">{Math.round(snap.orbitalSpeed)} m/s</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-[10px] text-amber-400">Ap</span>
            <span className="font-semibold text-amber-300">{formatAlt(snap.apoapsisAlt)}</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-[10px] text-sky-400">Pe</span>
            <span className="font-semibold text-sky-200">{formatAlt(snap.periapsisAlt)}</span>
          </div>
          <div className="hidden md:flex items-baseline gap-1">
            <span className="text-[10px] text-emerald-400">Δv</span>
            <span className="font-semibold text-emerald-300">
              {Math.round(snap.totalDeltaV)} m/s
            </span>
          </div>
        </div>

        {/* Accélération du temps + Aide */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-slate-900 p-0.5">
            <FastForward className="ml-1 mr-0.5 h-3.5 w-3.5 text-slate-400" />
            {TIME_WARP_STEPS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => onSelectWarp(w)}
                className={`rounded px-1.5 py-0.5 font-hud text-[10px] font-semibold transition-colors ${
                  snap.timeWarp === w
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {w >= 1_000_000 ? `×${w / 1_000_000}M` : w >= 1000 ? `×${w / 1000}k` : `×${w}`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              onSelectQuality(snap.qualityMode === 'standard' ? 'lite' : 'standard')
            }
            title="Mode allégé téléphone / Standard"
            className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
              snap.qualityMode === 'lite'
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                : 'border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {snap.qualityMode === 'lite' ? 'Allégé' : 'HD'}
          </button>

          <button
            type="button"
            onClick={onToggleAudio}
            aria-label="Son et sirène"
            title={
              audioEnabled
                ? 'Son & sirène d’arrivée activés (cliquer pour couper)'
                : 'Son coupé (cliquer pour activer)'
            }
            className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
              audioEnabled
                ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'border-white/10 bg-slate-900 text-slate-400 hover:bg-slate-800'
            }`}
          >
            {audioEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label="Ouvrir le guide utilisateur"
            title="Guide utilisateur"
            className="flex h-7 items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/20 px-2 font-hud text-[11px] font-bold text-sky-200 hover:bg-sky-500/35 whitespace-nowrap shrink-0"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>Guide</span>
          </button>
        </div>
      </header>

      {/* Alerte visuelle + sirène d'arrivée à destination */}
      {snap.arrivalAlert && (
        <div
          role="alert"
          className={`pointer-events-auto fixed top-14 left-1/2 z-30 flex w-[92vw] max-w-lg -translate-x-1/2 items-center justify-between gap-3 rounded-xl border-2 px-3.5 py-2.5 shadow-2xl ${
            snap.arrivalAlert.kind === 'soi'
              ? 'border-amber-400 bg-amber-950/95 text-amber-100'
              : 'border-emerald-400 bg-emerald-950/95 text-emerald-100'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                snap.arrivalAlert.kind === 'soi'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-emerald-400 text-slate-950'
              }`}
            >
              <Siren className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <div className="font-hud text-xs font-bold tracking-wide uppercase">
                {snap.arrivalAlert.title}
              </div>
              <div className="mt-0.5 text-[11px] opacity-90">{snap.arrivalAlert.subtitle}</div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const bodyId = snap.arrivalAlert!.bodyId;
                onDismissArrivalAlert();
                onInspectSurface(bodyId);
              }}
              className="flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 font-hud text-[11px] font-bold text-white hover:bg-white/25"
            >
              <Globe className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Surface</span>
            </button>
            <button
              type="button"
              onClick={onDismissArrivalAlert}
              title="Couper la sirène"
              className="flex items-center gap-1 rounded-lg border border-white/20 bg-slate-950/70 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-900"
            >
              <X className="h-3.5 w-3.5" />
              <span>Couper</span>
            </button>
          </div>
        </div>
      )}

      {/* Objectifs + Tour des Planètes (gauche) & Destination / Transfert (droite) */}
      {snap.cameraMode !== 'surface' && (
        <div className="pointer-events-none flex items-start justify-between gap-2 px-3 pt-2">
        <div className="pointer-events-auto flex max-w-[235px] flex-col gap-1.5 rounded-xl border border-white/10 bg-slate-950/78 px-2.5 py-2 text-[11px]">
          {snap.missionSteps.map((step) => (
            <div
              key={step.id}
              className={`flex items-center gap-1.5 ${
                step.completed ? 'text-emerald-300' : 'text-slate-300'
              }`}
            >
              {step.completed ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              ) : (
                <Circle className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              )}
              <span>{step.label}</span>
            </div>
          ))}

          {/* Tour du Système Solaire */}
          <div className="mt-1 border-t border-white/10 pt-1.5">
            <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
              <span>Tour des astres</span>
              <span className="font-hud text-sky-300">
                {snap.tour.visitedBodyIds.filter((id) => id !== 'earth').length}/
                {TOUR_BODY_ORDER.length}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {ACTIVE_BODIES_PHASE1.filter((b) => b.id !== 'sun').map((b) => {
                const orbited = snap.tour.orbitedBodyIds.includes(b.id);
                const visited = snap.tour.visitedBodyIds.includes(b.id);
                const isTarget = snap.selectedTargetId === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onSelectTarget(b.id)}
                    title={`Choisir ${b.name} comme destination`}
                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] transition-colors ${
                      isTarget
                        ? 'bg-pink-500/25 text-pink-200 ring-1 ring-pink-400/70 font-semibold'
                        : orbited
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : visited
                            ? 'bg-sky-500/15 text-sky-200'
                            : 'bg-slate-900/90 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: b.color }}
                    />
                    <span>{b.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {snap.missionScore > 0 && (
            <div className="mt-0.5 border-t border-white/10 pt-1 font-hud text-[11px] text-amber-300">
              Score : {snap.missionScore}
            </div>
          )}
        </div>

        {/* Destination prévue, Planificateur interplanétaire & statut */}
        <div className="flex flex-col items-end gap-1.5">
          <div
            className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs shadow-lg ${
              snap.destination.status === 'moon_encounter' ||
              snap.destination.status === 'moon_descent'
                ? 'border-purple-400/50 bg-purple-950/85 text-purple-100'
                : snap.destination.status === 'orbit'
                  ? 'border-emerald-400/45 bg-emerald-950/80 text-emerald-100'
                  : snap.destination.status === 'escape'
                    ? 'border-amber-400/50 bg-amber-950/85 text-amber-100'
                    : snap.destination.status === 'reentry'
                      ? 'border-orange-400/45 bg-orange-950/80 text-orange-100'
                      : 'border-white/12 bg-slate-950/80 text-slate-100'
            }`}
          >
            <Navigation className="h-3.5 w-3.5 shrink-0 text-sky-300" />
            <div className="flex flex-col leading-tight">
              <span className="font-hud font-semibold">{snap.destination.summaryLabel}</span>
              <span className="text-[10px] opacity-85">{snap.destination.detailLabel}</span>
            </div>
          </div>

          {snap.transferPlan && (
            <div className="pointer-events-auto flex flex-col items-end gap-1 rounded-xl border border-pink-400/30 bg-slate-950/85 px-2.5 py-2 text-[11px] shadow-lg">
              <div className="flex items-center gap-2">
                <span className="text-slate-400">Transfert</span>
                <span className="font-hud font-semibold text-pink-300">
                  {snap.transferPlan.targetName}
                </span>
                <span className="font-hud text-[10px] text-emerald-300">
                  Δv ~{Math.round(snap.transferPlan.totalEstimatedDv)} m/s
                </span>
              </div>
              {snap.autoPhaseLabel && (
                <div className="font-hud text-[10px] text-sky-300">{snap.autoPhaseLabel}</div>
              )}
              <div className="flex items-center gap-1.5">
                {snap.fuelRatio < 0.85 && !snap.onLaunchpad && (
                  <button
                    type="button"
                    onClick={onRefuel}
                    title="Ravitailler l'étage actif"
                    className="flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/35"
                  >
                    <Fuel className="h-3 w-3" />
                    <span>Ravitailler</span>
                  </button>
                )}
                  <button
                    type="button"
                    onClick={() => onInspectSurface(snap.transferPlan!.targetId)}
                    title={`Voir ce qui se trouve sur ${snap.transferPlan.targetName}`}
                    className="flex items-center gap-1 rounded-md border border-sky-400/40 bg-sky-500/20 px-2 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/35"
                  >
                    <Globe className="h-3 w-3" />
                    <span>Surface</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onLaunchAutoTour(snap.transferPlan!.targetId)}
                    className="flex items-center gap-1 rounded-md bg-pink-500 px-2.5 py-1 font-hud text-[11px] font-bold text-slate-950 hover:bg-pink-400 transition-colors"
                  >
                    <Rocket className="h-3 w-3" />
                    <span>Cap sur {snap.transferPlan.targetName}</span>
                  </button>
                </div>
              </div>
            )}

          {snap.statusBanner && (
            <div className="rounded-lg border border-sky-400/35 bg-slate-950/88 px-3 py-1.5 text-xs font-medium text-sky-200 shadow-lg">
              {snap.statusBanner}
            </div>
          )}
          {snap.heatLevel > 0.08 && (
            <div className="flex items-center gap-1.5 rounded-lg border border-orange-500/50 bg-orange-950/80 px-2.5 py-1 text-xs text-orange-200">
              <Flame className="h-3.5 w-3.5 text-orange-400" />
              <div className="h-1.5 w-16 overflow-hidden rounded bg-slate-800">
                <div
                  style={{ width: `${Math.round(snap.heatLevel * 100)}%` }}
                  className="h-full bg-orange-400"
                />
              </div>
            </div>
          )}
          </div>
        </div>
      )}

      {/* Diorama 3D & Fiche descriptive de chaque planète */}
      {snap.cameraMode === 'surface' && (
        <PlanetSurfacePanel
          bodyId={snap.inspectedBodyId}
          onSelectBody={onInspectSurface}
          onLaunchAutoTour={onLaunchAutoTour}
          onClose={() => onSelectCamera('exterior')}
        />
      )}

      {/* Contrôles & Infos orbitales en vue Carte */}
      {snap.cameraMode === 'map' && (
        <div className="pointer-events-auto mx-auto mt-auto flex max-w-[96vw] flex-col items-center gap-1.5">
          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-slate-950/88 px-2.5 py-1.5 shadow-xl">
            <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => onSelectMapScope('solar_system')}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                  snap.mapScope === 'solar_system'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Système Solaire
              </button>
              <button
                type="button"
                onClick={() => onSelectMapScope('earth_moon')}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                  snap.mapScope === 'earth_moon'
                    ? 'bg-sky-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Terre-Lune
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1 border-l border-white/10 pl-1.5">
              {ACTIVE_BODIES_PHASE1.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onFocusMapBody(b.id)}
                  className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                    snap.mapFocusId === b.id
                      ? 'bg-white/18 text-white ring-1 ring-sky-400/60'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: b.color }}
                  />
                  <span>{b.name}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => onFocusMapBody('craft')}
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                  snap.mapFocusId === 'craft'
                    ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60'
                    : 'text-emerald-300 hover:bg-slate-800'
                }`}
              >
                Fusée
              </button>
            </div>
          </div>

          <div className="pointer-events-none flex flex-wrap items-center justify-center gap-4 rounded-xl border border-white/10 bg-slate-950/82 px-4 py-1 font-hud text-xs text-slate-200">
            <span>e = {snap.eccentricity.toFixed(3)}</span>
            <span>i = {snap.inclinationDeg.toFixed(1)}°</span>
            <span>T = {formatTime(snap.periodSec)}</span>
            {Number.isFinite(snap.timeToApoapsis) && (
              <span className="text-amber-300">T-Ap {formatTime(snap.timeToApoapsis)}</span>
            )}
            <span className="text-slate-400">
              Lune : {formatAlt(snap.destination.moonDistanceM)}
              {Math.abs(snap.destination.moonClosingSpeed) > 10
                ? ` (${snap.destination.moonClosingSpeed > 0 ? '+' : ''}${Math.round(snap.destination.moonClosingSpeed)} m/s)`
                : ''}
            </span>
          </div>
        </div>
      )}

      {/* Bandeau bas : Navball (gauche), Commandes centrales (centre), Tactile (droite) */}
      <div
        className={`pointer-events-none flex flex-wrap items-end gap-3 p-3 ${
          snap.cameraMode === 'surface' ? 'justify-center' : 'justify-between'
        }`}
      >
        {snap.cameraMode !== 'surface' && (
          <Navball navball={snap.navball} sasMode={snap.sasMode} onSelectSas={onSelectSas} />
        )}

        {/* Dock central compact : Poussée + Carburant + Étage + Caméras */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2.5 rounded-xl border border-white/12 bg-slate-950/90 px-3 py-2 shadow-2xl">
          {/* Jauge de carburant de l'étage actif */}
          <div className="flex flex-col gap-1 min-w-[78px]">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-400">{snap.activeStageName}</span>
              <span className="font-hud text-slate-200">{fuelPct}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded bg-slate-800">
              <div
                style={{ width: `${fuelPct}%` }}
                className={`h-full transition-none ${
                  fuelPct < 15 ? 'bg-rose-500' : 'bg-emerald-400'
                }`}
              />
            </div>
            <div className="flex items-center justify-between font-hud text-[9px] text-slate-400">
              <span>TWR {snap.twr.toFixed(2)}</span>
              <span>{Math.round(snap.thrustKN)} kN</span>
            </div>
          </div>

          {/* Réglage poussée 0-100 % */}
          <div className="flex flex-col gap-1 border-l border-white/10 pl-2.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-400">Gaz</span>
              <span className="font-hud text-amber-300">{throttlePct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={snap.throttle}
              onChange={(e) => onSetThrottle(parseFloat(e.target.value))}
              className="h-2 w-24 cursor-pointer accent-amber-400"
            />
          </div>

          {/* Bouton principal Décollage / Larguer étage */}
          <button
            type="button"
            onClick={onPrimaryAction}
            className="flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-2 font-hud text-xs font-bold text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>
              {snap.onLaunchpad
                ? 'Décoller'
                : snap.activeStageIndex < snap.totalStages - 1
                  ? `Étage ${snap.activeStageIndex + 1}/${snap.totalStages}`
                  : 'Capsule'}
            </span>
          </button>

          {/* Sélecteur de vues (Extérieur / Cockpit / Carte) */}
          <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => onSelectCamera('exterior')}
              title="Vue extérieure"
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
                snap.cameraMode === 'exterior'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ext.</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectCamera('cockpit')}
              title="Poste de pilotage"
              className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                snap.cameraMode === 'cockpit'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Cockpit
            </button>
            <button
              type="button"
              onClick={() => onSelectCamera('map')}
              title="Carte orbitale"
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
                snap.cameraMode === 'map'
                  ? 'bg-sky-500/25 text-sky-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>Carte</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectCamera('surface')}
              title="Explorer ce qui se trouve sur chaque planète"
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
                snap.cameraMode === 'surface'
                  ? 'bg-amber-400/25 text-amber-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Surface</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleTouch}
            title="Joystick tactile"
            aria-label="Joystick tactile"
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
              touchEnabled
                ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                : 'border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onReset}
            title="Réinitialiser sur le pas de tir (R)"
            aria-label="Réinitialiser"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          {snap.gamepadName && (
            <span
              title={snap.gamepadName}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
            >
              <Gamepad2 className="h-4 w-4" />
            </span>
          )}
        </div>

        {/* Joystick tactile d'orientation pour téléphone */}
        {snap.cameraMode !== 'surface' &&
          (touchEnabled ? (
            <div
              ref={stickRef}
              onPointerDown={(e) => {
                e.preventDefault();
                pointerIdRef.current = e.pointerId;
                e.currentTarget.setPointerCapture(e.pointerId);
                updateTouchKnob(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (pointerIdRef.current === e.pointerId) updateTouchKnob(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (pointerIdRef.current === e.pointerId) resetTouchKnob();
              }}
              onPointerCancel={resetTouchKnob}
              className="pointer-events-auto relative flex h-24 w-24 items-center justify-center rounded-full border border-white/20 bg-slate-950/75 touch-none"
            >
              <div
                style={{ transform: `translate(${stickKnob.x}px, ${stickKnob.y}px)` }}
                className="h-10 w-10 rounded-full bg-sky-400/85 border border-white/60 pointer-events-none"
              />
            </div>
          ) : (
            <div className="hidden lg:block w-24" />
          ))}
      </div>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
};
