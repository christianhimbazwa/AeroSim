import React, { useState } from 'react';
import { BookOpen, Compass, Gamepad2, Layers, Rocket, X } from 'lucide-react';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

type GuideTab = 'start' | 'orbit' | 'rocket' | 'controls';

const TABS: Array<{ id: GuideTab; label: string; icon: React.ReactNode }> = [
  { id: 'start', label: 'Démarrage', icon: <Rocket className="h-3.5 w-3.5" /> },
  { id: 'orbit', label: 'Orbite & Navball', icon: <Compass className="h-3.5 w-3.5" /> },
  { id: 'rocket', label: 'Fusée & Δv', icon: <Layers className="h-3.5 w-3.5" /> },
  { id: 'controls', label: 'Commandes', icon: <Gamepad2 className="h-3.5 w-3.5" /> },
];

/**
 * Guide utilisateur complet et illustré accessible depuis le bouton « ? Guide ».
 */
export const HelpModal: React.FC<HelpModalProps> = ({ open, onClose }) => {
  const [tab, setTab] = useState<GuideTab>('start');

  if (!open) return null;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-950 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête du guide */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-4 w-4 text-sky-400" />
            <h2 className="font-hud text-base font-bold text-white">
              Guide utilisateur — AstraSim
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le guide utilisateur"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Onglets de navigation */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 bg-slate-900/60 px-5 py-2.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Contenu défilant */}
        <div className="overflow-y-auto p-5 space-y-4">
          {tab === 'start' && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4">
                  <div className="mb-2 text-xs font-semibold text-sky-300">
                    Premier vol : atteindre l’orbite basse (LEO)
                  </div>
                  <ol className="space-y-2 text-xs leading-relaxed text-slate-300 list-decimal pl-4">
                    <li>
                      Vérifiez que la Navball est sur <strong className="text-sky-300">AUTO</strong> (assistant de montée gravitationnelle activé par défaut).
                    </li>
                    <li>
                      Cliquez sur <strong className="text-sky-300">Décoller</strong> ou appuyez sur <strong className="text-sky-300">Espace</strong> pour allumer le lanceur à 100 %.
                    </li>
                    <li>
                      La fusée monte verticalement jusqu’à 1 km, puis s’incline progressivement vers l’Est et largue l’étage 1 une fois vide.
                    </li>
                    <li>
                      Dès que l’Apoastre (<strong className="text-amber-300">Ap</strong>) atteint ~200 km, le moteur se coupe. Vous pouvez accélérer le temps (<strong className="text-amber-300">×10</strong> / <strong className="text-amber-300">×100</strong>) jusqu’à l’Ap.
                    </li>
                    <li>
                      Près de l’Ap, le 2ᵉ étage se rallume automatiquement pour relever le Périastre (<strong className="text-sky-200">Pe &gt; 140 km</strong>) et stabiliser l’orbite.
                    </li>
                  </ol>
                </div>

                <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4">
                  <div className="mb-2 text-xs font-semibold text-amber-300">
                    Trajectoire de mise en orbite
                  </div>
                  <svg viewBox="0 0 240 130" className="w-full rounded bg-slate-950/90 p-1">
                    <path
                      d="M 10 112 A 140 140 0 0 1 230 112"
                      fill="#075985"
                      stroke="#38bdf8"
                      strokeWidth="1.5"
                    />
                    <path
                      d="M 10 92 A 140 140 0 0 1 230 92"
                      fill="none"
                      stroke="rgba(56, 189, 248, 0.35)"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    <path
                      d="M 42 98 Q 48 45 120 26 T 208 26"
                      fill="none"
                      stroke="#fbbf24"
                      strokeWidth="2.2"
                      strokeDasharray="4 3"
                    />
                    <circle cx="42" cy="98" r="3.5" fill="#f8fafc" />
                    <circle cx="152" cy="24" r="4" fill="#f59e0b" />
                    <text x="145" y="15" fill="#fbbf24" fontSize="9" fontFamily="Oxanium">
                      Ap 200 km
                    </text>
                    <text x="18" y="88" fill="#cbd5e1" fontSize="8" fontFamily="sans-serif">
                      Pas de tir
                    </text>
                    <text x="64" y="62" fill="#94a3b8" fontSize="8" fontFamily="sans-serif">
                      Virage Est
                    </text>
                    <text x="172" y="106" fill="#7dd3fc" fontSize="8" fontFamily="sans-serif">
                      Atmosphère (140 km)
                    </text>
                  </svg>
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-300">
                    Passez en vue <strong className="text-sky-300">Carte</strong> à tout moment pour observer votre orbite et la courbe de transfert vers la planète cible.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-pink-400/25 bg-slate-900/60 p-3.5 text-xs text-slate-300 space-y-1">
                <div>
                  <strong className="text-pink-300">Parcourir toutes les planètes :</strong> choisissez une planète dans <strong className="text-white">Tour des astres</strong> (Lune, Mercure, Vénus, Mars, Jupiter, Saturne, Uranus, Neptune), puis cliquez sur <strong className="text-pink-300">Cap sur …</strong> pour décoller, injecter le transfert de Lambert et vous mettre en orbite automatiquement (ou suivez le losange magenta <strong className="text-pink-300">CIBLE</strong> en manuel).
                </div>
                <div>
                  <strong className="text-white">Pilotage manuel :</strong> cliquez sur <strong className="text-sky-300">LIBRE</strong> (ou <strong className="text-sky-300">PRO</strong>) sur la Navball pour reprendre la main à tout instant.
                </div>
              </div>
            </div>
          )}

          {tab === 'orbit' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4">
                <div className="mb-2 text-xs font-semibold text-amber-300">
                  Symboles de la Navball & modes SAS
                </div>
                <div className="grid grid-cols-1 gap-2.5 text-xs">
                  <div className="flex items-center gap-3 rounded-lg bg-slate-950/75 p-2.5">
                    <svg width="26" height="26" viewBox="-12 -12 24 24">
                      <circle cx="0" cy="0" r="6" fill="none" stroke="#4ade80" strokeWidth="2" />
                      <circle cx="0" cy="0" r="1.5" fill="#4ade80" />
                      <line x1="0" y1="-6" x2="0" y2="-10" stroke="#4ade80" strokeWidth="1.6" />
                      <line x1="-6" y1="0" x2="-10" y2="0" stroke="#4ade80" strokeWidth="1.6" />
                      <line x1="6" y1="0" x2="10" y2="0" stroke="#4ade80" strokeWidth="1.6" />
                    </svg>
                    <div>
                      <div className="font-semibold text-emerald-300">Prograde (PRO)</div>
                      <div className="text-[11px] text-slate-400">
                        Direction de votre vitesse. Pousser ici augmente le point opposé de l’orbite.
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 rounded-lg bg-slate-950/75 p-2.5">
                    <svg width="26" height="26" viewBox="-12 -12 24 24">
                      <circle cx="0" cy="0" r="6" fill="none" stroke="#f97316" strokeWidth="2" />
                      <line x1="-4" y1="-4" x2="4" y2="4" stroke="#f97316" strokeWidth="1.6" />
                      <line x1="-4" y1="4" x2="4" y2="-4" stroke="#f97316" strokeWidth="1.6" />
                    </svg>
                    <div>
                      <div className="font-semibold text-orange-300">Rétrograde (RÉT)</div>
                      <div className="text-[11px] text-slate-400">
                        Sens opposé à la vitesse. Pousser ici freine et abaisse l’orbite (rentrée).
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 rounded-lg bg-slate-950/75 p-2.5">
                    <svg width="26" height="26" viewBox="-12 -12 24 24">
                      <polygon points="0,-6 6,5 -6,5" fill="none" stroke="#c084fc" strokeWidth="1.8" />
                    </svg>
                    <div>
                      <div className="font-semibold text-purple-300">Normal (NRM)</div>
                      <div className="text-[11px] text-slate-400">
                        Perpendiculaire au plan orbital : permet d’ajuster l’inclinaison (<span className="font-hud">i</span>).
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 rounded-lg bg-slate-950/75 p-2.5">
                    <svg width="26" height="26" viewBox="-12 -12 24 24">
                      <circle cx="0" cy="0" r="5.5" fill="none" stroke="#22d3ee" strokeWidth="1.8" />
                      <circle cx="0" cy="0" r="1.6" fill="#22d3ee" />
                    </svg>
                    <div>
                      <div className="font-semibold text-cyan-300">Radial (RAD)</div>
                      <div className="text-[11px] text-slate-400">
                        Vers l’extérieur de la planète : pivote l’orientation de l’ellipse.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4 space-y-3">
                <div className="text-xs font-semibold text-sky-300">
                  Paramètres orbitaux & Accélération du temps
                </div>
                <ul className="space-y-2 text-xs text-slate-300">
                  <li>
                    <strong className="text-amber-300">Ap (Apoastre)</strong> : altitude du point le plus haut de l’orbite.
                  </li>
                  <li>
                    <strong className="text-sky-200">Pe (Périastre)</strong> : altitude du point le plus bas. Au-dessus de <strong>140 km</strong> sur Terre, vous êtes hors atmosphère.
                  </li>
                  <li>
                    <strong className="text-white">Excentricité (e)</strong> : 0 = cercle parfait, &lt; 1 = ellipse, ≥ 1 = trajectoire d’évasion.
                  </li>
                  <li>
                    <strong className="text-amber-300">Temps (×1 à ×100k)</strong> : accélère le vol balistique. Il est automatiquement limité à ×10 dans l’atmosphère et coupé à ×1 dès que les moteurs poussent.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {tab === 'rocket' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4 space-y-2.5">
                <div className="text-xs font-semibold text-emerald-300">
                  Architecture à 3 étages
                </div>
                <div className="space-y-2 text-xs text-slate-300">
                  <div className="rounded-lg bg-slate-950/70 p-2.5">
                    <div className="font-semibold text-white">1. Lanceur S1</div>
                    <div className="text-[11px] text-slate-400">
                      215 t de carburant · Poussée 3 950 kN · Isp 285–315 s. Assure la sortie des couches denses de l’atmosphère.
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2.5">
                    <div className="font-semibold text-white">2. Transfert S2</div>
                    <div className="text-[11px] text-slate-400">
                      42 t de carburant · Poussée 520 kN · Isp vide 385 s. Optimisé pour la mise en orbite et les manœuvres.
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-2.5">
                    <div className="font-semibold text-white">3. Module Orbital</div>
                    <div className="text-[11px] text-slate-400">
                      1,8 t de carburant · Poussée 45 kN. Réserve de manœuvre finale et désorbitage.
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4 space-y-3">
                <div className="text-xs font-semibold text-sky-300">
                  Équation de Tsiolkovsky & Atmosphère
                </div>
                <div className="rounded-lg bg-slate-950/85 p-3 text-center font-hud text-sm text-emerald-300">
                  Δv = Isp · g₀ · ln(m_initiale / m_finale)
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  Le <strong className="text-emerald-300">Δv</strong> affiché en haut mesure votre capacité totale de changement de vitesse. Larguer un étage vide réduit la masse sèche et augmente fortement le rendement des étages restants.
                </p>
                <p className="text-xs leading-relaxed text-slate-300">
                  La gravité diminue en <strong className="text-white">1/r²</strong> avec l’altitude, tandis que la densité de l’air décroît exponentiellement jusqu’à 140 km. À grande vitesse dans l’air dense, un halo thermique apparaît.
                </p>
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4">
                <div className="mb-2.5 text-xs font-semibold text-sky-300">
                  Clavier (AZERTY & QWERTY)
                </div>
                <div className="space-y-1.5 text-xs text-slate-300">
                  <div className="flex justify-between border-b border-white/5 pb-1">
                    <span>Décoller / Larguer étage</span>
                    <strong className="font-hud text-sky-300">Espace</strong>
                  </div>
                  <div className="flex justify-between border-b border-white/5 pb-1">
                    <span>Augmenter / Baisser gaz</span>
                    <strong className="font-hud text-sky-300">Maj / Ctrl</strong>
                  </div>
                  <div className="flex justify-between border-b border-white/5 pb-1">
                    <span>Gaz 100 % / Coupure 0 %</span>
                    <strong className="font-hud text-sky-300">T / X</strong>
                  </div>
                  <div className="flex justify-between border-b border-white/5 pb-1">
                    <span>Tangage & Lacet</span>
                    <strong className="font-hud text-sky-300">Z Q S D / Flèches</strong>
                  </div>
                  <div className="flex justify-between border-b border-white/5 pb-1">
                    <span>Roulis</span>
                    <strong className="font-hud text-sky-300">A / E</strong>
                  </div>
                  <div className="flex justify-between border-b border-white/5 pb-1">
                    <span>Changer de vue (Ext/Cockpit/Carte)</span>
                    <strong className="font-hud text-sky-300">C ou M</strong>
                  </div>
                  <div className="flex justify-between border-b border-white/5 pb-1">
                    <span>Accélération du temps</span>
                    <strong className="font-hud text-sky-300">. / ,</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Réinitialiser au pas de tir</span>
                    <strong className="font-hud text-sky-300">R</strong>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4 space-y-3">
                <div className="text-xs font-semibold text-amber-300">
                  Manette & Téléphone
                </div>
                <p className="text-xs leading-relaxed text-slate-300">
                  <strong className="text-white">Manette (Gamepad API) :</strong> reconnue automatiquement dès qu’un axe est activé (stick gauche : tangage/lacet, stick droit : réglage des gaz).
                </p>
                <p className="text-xs leading-relaxed text-slate-300">
                  <strong className="text-white">Téléphone / Tactile :</strong> activez le bouton téléphone en bas pour afficher le joystick virtuel d’orientation. Le mode <strong className="text-emerald-300">Allégé</strong> s’active automatiquement sur mobile pour conserver 60 images/s.
                </p>
                <p className="text-xs leading-relaxed text-slate-300">
                  <strong className="text-white">Souris :</strong> faites glisser pour pivoter autour de la fusée ou de la carte Terre-Lune, et utilisez la molette (ou pincement) pour zoomer.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
