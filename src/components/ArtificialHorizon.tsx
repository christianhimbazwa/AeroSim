import React from 'react';

interface ArtificialHorizonProps {
  rollDeg: number;
  pitchDeg: number;
  isFpv: boolean;
}

/**
 * Horizon artificiel vectoriel léger (lignes de tangage, arc de roulis et réticule central).
 * Reste discret en vue poursuite et plus présent en vue FPV.
 */
export const ArtificialHorizon: React.FC<ArtificialHorizonProps> = ({
  rollDeg,
  pitchDeg,
  isFpv,
}) => {
  // Décalage vertical proportionnel au tangage (~2.2 px par degré)
  const pitchOffsetPx = Math.max(-54, Math.min(54, pitchDeg * 2.1));
  // Rotation visuelle inverse du roulis (quand le drone penche à droite, l'horizon penche à gauche)
  const horizonRot = -rollDeg;

  return (
    <div
      className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-200 ${
        isFpv ? 'opacity-85' : 'opacity-50'
      }`}
      aria-hidden="true"
    >
      <svg
        width="260"
        height="220"
        viewBox="-130 -110 260 220"
        className="overflow-visible"
      >
        <defs>
          <clipPath id="horizon-clip">
            <circle cx="0" cy="0" r="88" />
          </clipPath>
        </defs>

        {/* Arc gradué de roulis en haut */}
        <path
          d="M -68 -48 A 82 82 0 0 1 68 -48"
          fill="none"
          stroke="rgba(226, 232, 240, 0.35)"
          strokeWidth="1.25"
        />
        {[-30, -15, 0, 15, 30].map((deg) => {
          const rad = ((deg - 90) * Math.PI) / 180;
          const r1 = 80;
          const r2 = deg === 0 ? 89 : 85;
          return (
            <line
              key={deg}
              x1={Math.cos(rad) * r1}
              y1={Math.sin(rad) * r1}
              x2={Math.cos(rad) * r2}
              y2={Math.sin(rad) * r2}
              stroke={deg === 0 ? '#38bdf8' : 'rgba(226, 232, 240, 0.55)'}
              strokeWidth={deg === 0 ? 1.8 : 1.1}
            />
          );
        })}

        {/* Repère mobile d'inclinaison et échelle de tangage */}
        <g clipPath="url(#horizon-clip)">
          <g transform={`rotate(${horizonRot}) translate(0, ${pitchOffsetPx})`}>
            {/* Ligne d'horizon principale */}
            <line
              x1="-95"
              y1="0"
              x2="-22"
              y2="0"
              stroke="#38bdf8"
              strokeWidth="1.6"
            />
            <line
              x1="22"
              y1="0"
              x2="95"
              y2="0"
              stroke="#38bdf8"
              strokeWidth="1.6"
            />

            {/* Graduations de tangage +/- 10°, 20°, 30° */}
            {[-20, -10, 10, 20].map((p) => {
              const y = -p * 2.1;
              const isNeg = p < 0;
              return (
                <g key={p}>
                  <line
                    x1="-32"
                    y1={y}
                    x2="-12"
                    y2={y}
                    stroke="rgba(241, 245, 249, 0.65)"
                    strokeWidth="1.2"
                    strokeDasharray={isNeg ? '3 3' : undefined}
                  />
                  <line
                    x1="12"
                    y1={y}
                    x2="32"
                    y2={y}
                    stroke="rgba(241, 245, 249, 0.65)"
                    strokeWidth="1.2"
                    strokeDasharray={isNeg ? '3 3' : undefined}
                  />
                  <text
                    x="37"
                    y={y + 3}
                    fill="rgba(241, 245, 249, 0.72)"
                    fontSize="8.5"
                    fontFamily="Oxanium, monospace"
                  >
                    {p > 0 ? `+${p}` : p}
                  </text>
                </g>
              );
            })}
          </g>
        </g>

        {/* Réticule fixe central (symbole maquette drone) */}
        <path
          d="M -16 0 L -6 0 L -2 4 L 2 4 L 6 0 L 16 0"
          fill="none"
          stroke="#f59e0b"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="0" cy="0" r="1.5" fill="#f59e0b" />
      </svg>
    </div>
  );
};
