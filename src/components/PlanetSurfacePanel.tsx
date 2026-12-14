import React from 'react';
import {
  Compass,
  Gauge,
  Globe,
  Layers,
  MapPin,
  Orbit,
  Rocket,
  Thermometer,
  Wind,
  X,
} from 'lucide-react';
import { ACTIVE_BODIES_PHASE1 } from '../data/planetaryData';
import { PLANET_SURFACE_DETAILS } from '../data/planetaryDetails';

interface PlanetSurfacePanelProps {
  bodyId: string;
  onSelectBody: (bodyId: string) => void;
  onLaunchAutoTour: (bodyId: string) => void;
  onClose: () => void;
}

const SURFACE_TYPE_BADGE: Record<string, string> = {
  rocky: 'Surface rocheuse',
  ocean: 'Terre & Océans',
  gas_deck: 'Couche nuageuse (pas de sol dur)',
  plasma: 'Photosphère de plasma',
};

export const PlanetSurfacePanel: React.FC<PlanetSurfacePanelProps> = ({
  bodyId,
  onSelectBody,
  onLaunchAutoTour,
  onClose,
}) => {
  const details = PLANET_SURFACE_DETAILS[bodyId] ?? PLANET_SURFACE_DETAILS.mars;
  const canFlyTo = details.id !== 'sun' && details.id !== 'earth';

  return (
    <div className="pointer-events-none fixed inset-x-0 top-14 bottom-20 z-20 flex flex-col justify-between gap-2 px-3 py-1 md:flex-row md:items-start">
      {/* Sélecteur des 10 astres + indication caméra 3D */}
      <div className="pointer-events-auto flex flex-col gap-1.5 md:max-w-[230px]">
        <div className="rounded-xl border border-white/12 bg-slate-950/88 p-2 shadow-xl">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-300">
            <span className="flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-sky-400" />
              <span>Explorer chaque astre</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              title="Retour au vol"
              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1">
            {ACTIVE_BODIES_PHASE1.map((b) => {
              const active = b.id === details.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onSelectBody(b.id)}
                  className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-sky-500/25 text-white ring-1 ring-sky-400/70 font-semibold'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span
                    className="inline-block h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: b.color }}
                  />
                  <span>{b.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="hidden md:block rounded-lg border border-white/10 bg-slate-950/78 px-2.5 py-1.5 text-[10px] text-slate-300">
          Glissez sur la scène 3D pour tourner autour du terrain et de la sonde, molette pour zoomer.
        </div>
      </div>

      {/* Fiche descriptive complète de ce qui se trouve sur la planète */}
      <aside className="pointer-events-auto flex max-h-[54vh] w-full flex-col overflow-hidden rounded-xl border border-white/15 bg-slate-950/90 text-slate-100 shadow-2xl md:max-h-full md:w-[375px]">
        <div className="border-b border-white/10 px-3.5 py-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-hud text-base font-bold text-white">{details.name}</h2>
                <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                  {details.category}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-300">{details.tagline}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la vue surface"
              className="rounded-lg border border-white/10 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 hover:text-white md:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-1.5 inline-block rounded bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-amber-300">
            {SURFACE_TYPE_BADGE[details.surfaceType]}
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-2.5 text-xs">
          {/* Ce qu'on observe sur place */}
          <section className="rounded-lg border border-sky-400/20 bg-sky-950/25 p-2.5">
            <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-sky-300">
              Ce qui s’y trouve
            </h3>
            <p className="leading-relaxed text-slate-200">{details.onSurfaceSummary}</p>
          </section>

          {/* Chiffres clés de surface */}
          <section className="grid grid-cols-2 gap-1.5">
            <div className="rounded-lg border border-white/10 bg-slate-900/90 p-2">
              <div className="flex items-center gap-1 text-[10px] text-slate-400">
                <Gauge className="h-3 w-3 text-emerald-400" />
                <span>Gravité</span>
              </div>
              <div className="mt-0.5 font-hud text-xs font-semibold text-white">
                {details.gravityG}{' '}
                <span className="text-[10px] font-normal text-slate-400">
                  ({details.gravityMs2} m/s²)
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-slate-900/90 p-2">
              <div className="flex items-center gap-1 text-[10px] text-slate-400">
                <Thermometer className="h-3 w-3 text-orange-400" />
                <span>Température</span>
              </div>
              <div className="mt-0.5 font-hud text-[11px] font-semibold text-white">
                {details.temperatureRange}
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-slate-900/90 p-2">
              <div className="flex items-center gap-1 text-[10px] text-slate-400">
                <Wind className="h-3 w-3 text-sky-400" />
                <span>Pression</span>
              </div>
              <div className="mt-0.5 font-hud text-[11px] font-semibold text-white">
                {details.pressureBar}
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-slate-900/90 p-2">
              <div className="flex items-center gap-1 text-[10px] text-slate-400">
                <Compass className="h-3 w-3 text-amber-400" />
                <span>Durée du jour</span>
              </div>
              <div className="mt-0.5 font-hud text-[11px] font-semibold text-white">
                {details.dayLength}
              </div>
            </div>
          </section>

          {/* Atmosphère */}
          <section className="rounded-lg border border-white/10 bg-slate-900/75 p-2.5">
            <h3 className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
              <Wind className="h-3.5 w-3.5 text-sky-400" />
              <span>Atmosphère</span>
            </h3>
            <p className="text-[11px] leading-relaxed text-slate-300">
              {details.atmosphereComposition}
            </p>
          </section>

          {/* Géologie / Couches */}
          <section className="rounded-lg border border-white/10 bg-slate-900/75 p-2.5">
            <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
              <Layers className="h-3.5 w-3.5 text-amber-400" />
              <span>Sol & structure</span>
            </h3>
            <ul className="space-y-1 text-[11px] text-slate-300">
              {details.geologyOrLayers.map((layer) => (
                <li key={layer} className="flex items-start gap-1.5">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-400" />
                  <span>{layer}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Sites remarquables */}
          <section className="space-y-1.5">
            <h3 className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
              <MapPin className="h-3.5 w-3.5 text-pink-400" />
              <span>Sites & phénomènes remarquables</span>
            </h3>
            {details.landmarks.map((lm) => (
              <div
                key={lm.name}
                className="rounded-lg border border-white/10 bg-slate-900/80 px-2.5 py-1.5"
              >
                <div className="font-hud text-[11px] font-semibold text-pink-200">{lm.name}</div>
                <div className="text-[11px] text-slate-300">{lm.description}</div>
              </div>
            ))}
          </section>

          {/* Lunes & anneaux + Conseil */}
          <section className="space-y-1.5 rounded-lg border border-white/10 bg-slate-900/75 p-2.5 text-[11px]">
            <div className="flex items-start gap-1.5 text-slate-300">
              <Orbit className="mt-0.5 h-3.5 w-3.5 shrink-0 text-purple-400" />
              <div>
                <span className="font-semibold text-slate-100">Lunes & anneaux : </span>
                {details.moonsOrRings}
              </div>
            </div>
            <div className="border-t border-white/10 pt-1.5 text-emerald-300">
              <span className="font-semibold">Conseil vol : </span>
              {details.explorationTip}
            </div>
          </section>
        </div>

        {/* Barre d'action basse */}
        <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-slate-900/90 px-3.5 py-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/15 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            Retour au vol
          </button>

          {canFlyTo && (
            <button
              type="button"
              onClick={() => onLaunchAutoTour(details.id)}
              className="flex items-center gap-1.5 rounded-lg bg-pink-500 px-3 py-1.5 font-hud text-xs font-bold text-slate-950 hover:bg-pink-400 transition-colors"
            >
              <Rocket className="h-3.5 w-3.5" />
              <span>Cap sur {details.name}</span>
            </button>
          )}
        </div>
      </aside>
    </div>
  );
};
