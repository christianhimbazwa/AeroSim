/**
 * Constantes physiques et orbitales réelles des corps du système solaire.
 * Toutes les unités sont dans le Système International (m, kg, s, m³/s²).
 */

export const G_CONST = 6.6743e-11;

export interface AtmosphereParams {
  /** Densité au niveau de référence (kg/m³) */
  surfaceDensity: number;
  /** Hauteur d'échelle exponentielle (m) */
  scaleHeight: number;
  /** Limite supérieure de l'atmosphère (m) */
  maxHeight: number;
  /** Couleur de halo atmosphérique */
  glowColor: number;
}

export interface CelestialBodyData {
  id: string;
  name: string;
  /** Masse (kg) */
  mass: number;
  /** Paramètre gravitationnel standard μ = G*M (m³/s²) */
  mu: number;
  /** Rayon moyen (m) */
  radius: number;
  /** Rayon de la sphère d'influence gravitationnelle (m), Infinity pour le Soleil */
  soiRadius: number;
  /** Identifiant du corps parent (null pour le Soleil) */
  parentId: string | null;
  /** Demi-grand axe orbital autour du parent (m) */
  orbitRadius: number;
  /** Phase initiale sur l'orbite (rad) */
  initialAngle: number;
  /** Période orbitale sidérale (s) */
  orbitalPeriod: number;
  /** Couleur représentative dans la carte orbitale */
  color: string;
  /** Anneaux planétaires éventuels (Saturne) */
  hasRings?: boolean;
  /** Paramètres atmosphériques (null si corps sans atmosphère) */
  atmosphere: AtmosphereParams | null;
  /** Corps actif dans la simulation */
  enabledInCurrentPhase: boolean;
}

export const CELESTIAL_BODIES: Record<string, CelestialBodyData> = {
  sun: {
    id: 'sun',
    name: 'Soleil',
    mass: 1.9885e30,
    mu: 1.3271244e20,
    radius: 696_340_000,
    soiRadius: Infinity,
    parentId: null,
    orbitRadius: 0,
    initialAngle: 0,
    orbitalPeriod: 1,
    color: '#fbbf24',
    atmosphere: null,
    enabledInCurrentPhase: true,
  },
  mercury: {
    id: 'mercury',
    name: 'Mercure',
    mass: 3.3011e23,
    mu: 2.2032e13,
    radius: 2_439_700,
    soiRadius: 112_000_000,
    parentId: 'sun',
    orbitRadius: 57_909_050_000,
    initialAngle: 0.95,
    orbitalPeriod: 7_600_521,
    color: '#94a3b8',
    atmosphere: null,
    enabledInCurrentPhase: true,
  },
  venus: {
    id: 'venus',
    name: 'Vénus',
    mass: 4.8675e24,
    mu: 3.24859e14,
    radius: 6_051_800,
    soiRadius: 616_000_000,
    parentId: 'sun',
    orbitRadius: 108_208_000_000,
    initialAngle: 0.42,
    orbitalPeriod: 19_414_149,
    color: '#fcd34d',
    atmosphere: {
      surfaceDensity: 65.0,
      scaleHeight: 15_900,
      maxHeight: 220_000,
      glowColor: 0xf59e0b,
    },
    enabledInCurrentPhase: true,
  },
  earth: {
    id: 'earth',
    name: 'Terre',
    mass: 5.9722e24,
    mu: 3.986004418e14,
    radius: 6_371_000,
    soiRadius: 924_000_000,
    parentId: 'sun',
    orbitRadius: 149_597_870_700,
    initialAngle: 0.0,
    orbitalPeriod: 31_558_149,
    color: '#38bdf8',
    atmosphere: {
      surfaceDensity: 1.225,
      scaleHeight: 8_500,
      maxHeight: 140_000,
      glowColor: 0x3b82f6,
    },
    enabledInCurrentPhase: true,
  },
  moon: {
    id: 'moon',
    name: 'Lune',
    mass: 7.342e22,
    mu: 4.9028e12,
    radius: 1_737_400,
    soiRadius: 66_180_000,
    parentId: 'earth',
    orbitRadius: 384_400_000,
    initialAngle: 0.65,
    orbitalPeriod: 2_360_591,
    color: '#cbd5e1',
    atmosphere: null,
    enabledInCurrentPhase: true,
  },
  mars: {
    id: 'mars',
    name: 'Mars',
    mass: 6.4171e23,
    mu: 4.282837e13,
    radius: 3_389_500,
    soiRadius: 577_000_000,
    parentId: 'sun',
    orbitRadius: 227_939_200_000,
    initialAngle: 0.28,
    orbitalPeriod: 59_354_000,
    color: '#f97316',
    atmosphere: {
      surfaceDensity: 0.02,
      scaleHeight: 11_100,
      maxHeight: 120_000,
      glowColor: 0xfb923c,
    },
    enabledInCurrentPhase: true,
  },
  jupiter: {
    id: 'jupiter',
    name: 'Jupiter',
    mass: 1.8982e27,
    mu: 1.26686534e17,
    radius: 69_911_000,
    soiRadius: 48_200_000_000,
    parentId: 'sun',
    orbitRadius: 778_570_000_000,
    initialAngle: -0.35,
    orbitalPeriod: 374_335_776,
    color: '#fdba74',
    atmosphere: {
      surfaceDensity: 0.16,
      scaleHeight: 27_000,
      maxHeight: 400_000,
      glowColor: 0xfdba74,
    },
    enabledInCurrentPhase: true,
  },
  saturn: {
    id: 'saturn',
    name: 'Saturne',
    mass: 5.6834e26,
    mu: 3.7931187e16,
    radius: 58_232_000,
    soiRadius: 54_800_000_000,
    parentId: 'sun',
    orbitRadius: 1_433_530_000_000,
    initialAngle: 0.55,
    orbitalPeriod: 929_596_608,
    color: '#fde68a',
    hasRings: true,
    atmosphere: {
      surfaceDensity: 0.19,
      scaleHeight: 59_500,
      maxHeight: 500_000,
      glowColor: 0xfde68a,
    },
    enabledInCurrentPhase: true,
  },
  uranus: {
    id: 'uranus',
    name: 'Uranus',
    mass: 8.681e25,
    mu: 5.793939e15,
    radius: 25_362_000,
    soiRadius: 51_800_000_000,
    parentId: 'sun',
    orbitRadius: 2_872_460_000_000,
    initialAngle: -0.82,
    orbitalPeriod: 2_651_370_000,
    color: '#67e8f9',
    atmosphere: null,
    enabledInCurrentPhase: true,
  },
  neptune: {
    id: 'neptune',
    name: 'Neptune',
    mass: 1.02413e26,
    mu: 6.836529e15,
    radius: 24_622_000,
    soiRadius: 86_600_000_000,
    parentId: 'sun',
    orbitRadius: 4_495_060_000_000,
    initialAngle: 0.14,
    orbitalPeriod: 5_200_418_000,
    color: '#60a5fa',
    atmosphere: null,
    enabledInCurrentPhase: true,
  },
};

export const ACTIVE_BODIES_PHASE1 = Object.values(CELESTIAL_BODIES).filter(
  (b) => b.enabledInCurrentPhase,
);
