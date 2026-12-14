import React from 'react';
import { SasMode } from '../vehicles/rocketVehicle';
import { SpaceHudSnapshot } from '../world/spaceScene';

interface NavballProps {
  navball: SpaceHudSnapshot['navball'];
  sasMode: SasMode;
  onSelectSas: (mode: SasMode) => void;
}

function projectMarker(
  targetPitch: number,
  targetYaw: number,
  craftPitch: number,
  craftYaw: number,
): { x: number; y: number; visible: boolean } {
  const dYaw = (((targetYaw - craftYaw + 540) % 360) - 180) * (Math.PI / 180);
  const p1 = (craftPitch * Math.PI) / 180;
  const p2 = (targetPitch * Math.PI) / 180;

  // Direction sur la sphère centrée sur l'axe viseur du vaisseau
  const x = Math.cos(p2) * Math.sin(dYaw);
  const y = Math.sin(p2) * Math.cos(p1) - Math.cos(p2) * Math.sin(p1) * Math.cos(dYaw);
  const z = Math.sin(p2) * Math.sin(p1) + Math.cos(p2) * Math.cos(p1) * Math.cos(dYaw);

  const radius = 42;
  return {
    x: x * radius,
    y: -y * radius,
    visible: z > -0.1,
  };
}

const SAS_OPTIONS: Array<{ mode: SasMode; short: string; title: string }> = [
  { mode: 'ascent_auto', short: 'AUTO', title: 'Assistant de montée / orbite' },
  { mode: 'transfer_auto', short: 'VOYAGE', title: 'Pilote automatique interplanétaire' },
  { mode: 'target', short: 'CIBLE', title: 'Pointer vers la manœuvre cible' },
  { mode: 'prograde', short: 'PRO', title: 'Prograde (sens de la vitesse)' },
  { mode: 'retrograde', short: 'RÉT', title: 'Rétrograde (freinage)' },
  { mode: 'normal', short: 'NRM', title: 'Normal (inclinaison)' },
  { mode: 'radial_out', short: 'RAD', title: 'Radial extérieur' },
  { mode: 'free', short: 'LIBRE', title: 'Pilotage manuel libre' },
];

/**
 * Boule de navigation spatiale (Navball) avec marqueurs Prograde, Rétrograde, Normal, Radial et Cible.
 */
export const Navball: React.FC<NavballProps> = ({ navball, sasMode, onSelectSas }) => {
  const pitchOffset = (navball.pitchDeg / 90) * 44;

  const pro = projectMarker(
    navball.progradePitch,
    navball.progradeYaw,
    navball.pitchDeg,
    navball.headingDeg,
  );
  const ret = projectMarker(
    navball.retroPitch,
    navball.retroYaw,
    navball.pitchDeg,
    navball.headingDeg,
  );
  const nrm = projectMarker(
    navball.normalPitch,
    navball.normalYaw,
    navball.pitchDeg,
    navball.headingDeg,
  );
  const rad = projectMarker(
    navball.radialPitch,
    navball.radialYaw,
    navball.pitchDeg,
    navball.headingDeg,
  );
  const tgt = projectMarker(
    navball.targetPitch,
    navball.targetYaw,
    navball.pitchDeg,
    navball.headingDeg,
  );

  return (
    <div className="pointer-events-auto flex items-end gap-2">
      <div className="relative flex flex-col items-center rounded-xl border border-white/12 bg-slate-950/88 p-2 shadow-xl">
        <svg width="108" height="108" viewBox="-54 -54 108 108">
          <defs>
            <clipPath id="navball-clip">
              <circle cx="0" cy="0" r="46" />
            </clipPath>
          </defs>

          <circle cx="0" cy="0" r="46" fill="#0c4a6e" />

          <g clipPath="url(#navball-clip)">
            <g transform={`rotate(${-navball.rollDeg}) translate(0, ${pitchOffset})`}>
              {/* Hémisphère ciel bleu / hémisphère sol ocre */}
              <rect x="-80" y="-120" width="160" height="120" fill="#0284c7" />
              <rect x="-80" y="0" width="160" height="120" fill="#78350f" />
              <line x1="-70" y1="0" x2="70" y2="0" stroke="#f8fafc" strokeWidth="1.4" />
              {[-30, 30, 60].map((deg) => {
                const y = -(deg / 90) * 44;
                return (
                  <line
                    key={deg}
                    x1="-14"
                    y1={y}
                    x2="14"
                    y2={y}
                    stroke="rgba(248,250,252,0.45)"
                    strokeWidth="1"
                  />
                );
              })}
            </g>
          </g>

          {/* Marqueur Radial (cyan losange) */}
          {rad.visible && (
            <g transform={`translate(${rad.x}, ${rad.y})`} opacity="0.85">
              <circle cx="0" cy="0" r="4.2" fill="none" stroke="#22d3ee" strokeWidth="1.4" />
              <circle cx="0" cy="0" r="1.2" fill="#22d3ee" />
            </g>
          )}

          {/* Marqueur Normal (violet triangle) */}
          {nrm.visible && (
            <polygon
              points="0,-5 4.5,3.5 -4.5,3.5"
              transform={`translate(${nrm.x}, ${nrm.y})`}
              fill="none"
              stroke="#c084fc"
              strokeWidth="1.5"
            />
          )}

          {/* Marqueur Rétrograde (rouge/orange X) */}
          {ret.visible && (
            <g transform={`translate(${ret.x}, ${ret.y})`}>
              <circle cx="0" cy="0" r="4.8" fill="none" stroke="#f97316" strokeWidth="1.5" />
              <line x1="-3.2" y1="-3.2" x2="3.2" y2="3.2" stroke="#f97316" strokeWidth="1.4" />
              <line x1="-3.2" y1="3.2" x2="3.2" y2="-3.2" stroke="#f97316" strokeWidth="1.4" />
            </g>
          )}

          {/* Marqueur Prograde (vert vif) */}
          {pro.visible && (
            <g transform={`translate(${pro.x}, ${pro.y})`}>
              <circle cx="0" cy="0" r="5" fill="none" stroke="#4ade80" strokeWidth="1.7" />
              <circle cx="0" cy="0" r="1.4" fill="#4ade80" />
              <line x1="0" y1="-5" x2="0" y2="-8.5" stroke="#4ade80" strokeWidth="1.4" />
              <line x1="-5" y1="0" x2="-8.5" y2="0" stroke="#4ade80" strokeWidth="1.4" />
              <line x1="5" y1="0" x2="8.5" y2="0" stroke="#4ade80" strokeWidth="1.4" />
            </g>
          )}

          {/* Marqueur Cible / Transfert (magenta losange) */}
          {tgt.visible && (
            <g transform={`translate(${tgt.x}, ${tgt.y})`}>
              <polygon
                points="0,-6 5.5,0 0,6 -5.5,0"
                fill="none"
                stroke="#f472b6"
                strokeWidth="1.6"
              />
              <circle cx="0" cy="0" r="1.5" fill="#f472b6" />
            </g>
          )}

          {/* Réticule fixe du vaisseau au centre */}
          <path
            d="M -11 0 L -4 0 L 0 3.5 L 4 0 L 11 0"
            fill="none"
            stroke="#fbbf24"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="0" cy="0" r="46" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
        </svg>

        <div className="mt-1 flex items-center gap-2 font-hud text-[10px] text-slate-300">
          <span>{Math.round(navball.headingDeg)}°</span>
          <span className="text-slate-500">·</span>
          <span>{Math.round(navball.pitchDeg)}°</span>
        </div>
      </div>

      {/* Boutons SAS compacts */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/12 bg-slate-950/88 p-1.5 shadow-xl">
        {SAS_OPTIONS.map((opt) => (
          <button
            key={opt.mode}
            type="button"
            title={opt.title}
            onClick={() => onSelectSas(opt.mode)}
            className={`rounded-md px-2 py-1 font-hud text-[10px] font-semibold transition-colors whitespace-nowrap ${
              sasMode === opt.mode
                ? 'bg-sky-500 text-slate-950'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            {opt.short}
          </button>
        ))}
      </div>
    </div>
  );
};
