import { useEffect, useRef, useState } from 'react';
import { SpaceHud } from './components/SpaceHud';
import { SasMode } from './vehicles/rocketVehicle';
import {
  MapViewScope,
  SpaceCameraMode,
  SpaceHudSnapshot,
  SpaceQualityMode,
  SpaceSimulationEngine,
} from './world/spaceScene';

const INITIAL_SNAPSHOT: SpaceHudSnapshot = {
  cameraMode: 'exterior',
  qualityMode: 'standard',
  mapScope: 'solar_system',
  mapFocusId: 'sun',
  inspectedBodyId: 'mars',
  timeWarp: 1,
  simTimeSec: 0,
  dominantBodyName: 'Terre',
  altitudeM: 0,
  orbitalSpeed: 465,
  surfaceSpeed: 0,
  verticalSpeed: 0,
  throttle: 0,
  engineIgnited: false,
  onLaunchpad: true,
  activeStageIndex: 0,
  totalStages: 3,
  activeStageName: 'Lanceur S1',
  fuelRatio: 1,
  totalDeltaV: 12450,
  stageDeltaV: 4280,
  isp: 285,
  thrustKN: 0,
  twr: 0,
  pressureRatio: 1,
  heatLevel: 0,
  sasMode: 'ascent_auto',
  ascentPhase: 'prelaunch',
  apoapsisAlt: 0,
  periapsisAlt: -6371000,
  eccentricity: 0.99,
  periodSec: 0,
  inclinationDeg: 0,
  timeToApoapsis: 0,
  timeToPeriapsis: 0,
  isOrbitAchieved: false,
  navball: {
    pitchDeg: 90,
    headingDeg: 90,
    rollDeg: 0,
    progradePitch: 0,
    progradeYaw: 90,
    retroPitch: 0,
    retroYaw: 270,
    normalPitch: 0,
    normalYaw: 0,
    radialPitch: 90,
    radialYaw: 0,
    targetPitch: 0,
    targetYaw: 90,
  },
  missionSteps: [
    { id: 'liftoff', label: 'Décollage', completed: false },
    { id: 'karman', label: 'Espace (> 100 km)', completed: false },
    { id: 'leo', label: 'Orbite basse (Pe > 140 km)', completed: false },
  ],
  missionScore: 0,
  bestScore: 0,
  fps: 60,
  gamepadName: null,
  statusBanner: null,
  arrivalAlert: null,
  destination: {
    targetBodyId: 'earth',
    targetBodyName: 'Terre',
    status: 'launchpad',
    summaryLabel: 'Terre · Pas de tir',
    detailLabel: 'Lune à 384 Mm',
    moonDistanceM: 382_662_600,
    moonClosingSpeed: 0,
  },
  selectedTargetId: 'mars',
  autoPhaseLabel: null,
  transferPlan: null,
  tour: {
    visitedBodyIds: ['earth'],
    orbitedBodyIds: [],
  },
  planetLabels: [],
};

export default function App() {
  const canvasRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SpaceSimulationEngine | null>(null);

  const [snap, setSnap] = useState<SpaceHudSnapshot>(INITIAL_SNAPSHOT);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [touchEnabled, setTouchEnabled] = useState(() =>
    typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0),
  );
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const engine = new SpaceSimulationEngine(
      el,
      (next) => setSnap(next),
      (lost) => setContextLost(lost),
    );
    engineRef.current = engine;
    engine.emitHudNow();

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      {/* Conteneur WebGL isolé */}
      <div ref={canvasRef} className="fixed inset-0 h-full w-full" />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/90 p-6 text-center text-slate-200">
          <p className="text-base font-semibold">Contexte WebGL interrompu</p>
          <p className="mt-1 text-sm text-slate-400">
            Restauration du rendu 3D en cours ou rechargez la page.
          </p>
        </div>
      )}

      <SpaceHud
        snap={snap}
        audioEnabled={audioEnabled}
        touchEnabled={touchEnabled}
        onPrimaryAction={() => engineRef.current?.triggerPrimaryStageAction()}
        onSetThrottle={(val) => engineRef.current?.setThrottle(val)}
        onSelectCamera={(mode: SpaceCameraMode) => engineRef.current?.setCameraMode(mode)}
        onSelectQuality={(mode: SpaceQualityMode) => engineRef.current?.setQualityMode(mode)}
        onSelectMapScope={(scope: MapViewScope) => engineRef.current?.setMapScope(scope)}
        onFocusMapBody={(bodyId: string) => engineRef.current?.focusMapBody(bodyId)}
        onSelectTarget={(bodyId: string) => engineRef.current?.setTargetBody(bodyId)}
        onInspectSurface={(bodyId: string) => engineRef.current?.inspectPlanetSurface(bodyId)}
        onLaunchAutoTour={(bodyId: string) => engineRef.current?.launchAutoTourTo(bodyId)}
        onDismissArrivalAlert={() => engineRef.current?.dismissArrivalAlert()}
        onRefuel={() => engineRef.current?.refuelRocket()}
        onSelectWarp={(w: number) => engineRef.current?.setTimeWarp(w)}
        onSelectSas={(mode: SasMode) => engineRef.current?.setSasMode(mode)}
        onToggleAudio={() => {
          if (!engineRef.current) return;
          const next = !audioEnabled;
          engineRef.current.audio.setEnabled(next);
          setAudioEnabled(next);
        }}
        onToggleTouch={() => setTouchEnabled((v) => !v)}
        onTouchStick={(x, y) => engineRef.current?.input.setTouchStick(x, y)}
        onReset={() => engineRef.current?.resetMission()}
      />
    </main>
  );
}
