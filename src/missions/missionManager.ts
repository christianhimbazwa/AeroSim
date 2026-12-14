import { OrbitalElements } from '../physics/orbitalPhysics';

export interface MissionStep {
  id: string;
  label: string;
  completed: boolean;
}

export interface MissionStats {
  bestOrbitScore: number;
  orbitAchievedCount: number;
  minEccentricity: number | null;
  visitedBodyIds: string[];
}

export const TOUR_BODY_ORDER = [
  'moon',
  'mercury',
  'venus',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
] as const;

const STORAGE_KEY = 'aerosim_space_mission_stats_v2';

/**
 * Gestionnaire de progression hors ligne (sauvegarde locale dans localStorage).
 * Suit la mise en orbite terrestre + le Tour complet du Système Solaire.
 */
export class MissionManager {
  public steps: MissionStep[] = [
    { id: 'liftoff', label: 'Décollage', completed: false },
    { id: 'karman', label: 'Espace (> 100 km)', completed: false },
    { id: 'leo', label: 'Orbite basse (Pe > 140 km)', completed: false },
  ];

  public stats: MissionStats;
  public currentScore = 0;
  public sessionVisitedIds = new Set<string>(['earth']);
  public sessionOrbitedIds = new Set<string>();

  constructor() {
    this.stats = this.loadStats();
  }

  public resetRun(): void {
    for (const s of this.steps) s.completed = false;
    this.currentScore = 0;
    this.sessionVisitedIds = new Set(['earth']);
    this.sessionOrbitedIds = new Set();
  }

  public update(
    altitude: number,
    onLaunchpad: boolean,
    elements: OrbitalElements,
    totalDeltaVRemaining: number,
  ): string | null {
    let milestoneBanner: string | null = null;

    if (!onLaunchpad && altitude > 25) {
      this.steps[0].completed = true;
    }
    if (altitude >= 100_000) {
      this.steps[1].completed = true;
    }

    // Visite d'un nouvel astre (entrée SOI)
    if (
      elements.bodyId !== 'sun' &&
      !onLaunchpad &&
      !this.sessionVisitedIds.has(elements.bodyId)
    ) {
      this.sessionVisitedIds.add(elements.bodyId);
      this.currentScore += 600;
      if (!this.stats.visitedBodyIds.includes(elements.bodyId)) {
        this.stats.visitedBodyIds.push(elements.bodyId);
      }
      if (this.currentScore > this.stats.bestOrbitScore) {
        this.stats.bestOrbitScore = this.currentScore;
      }
      this.saveStats();
      milestoneBanner = `Nouvel astre exploré : ${elements.bodyName} (+600 pts)`;
    }

    // Orbite stable autour d'un astre
    if (
      elements.bodyId !== 'sun' &&
      elements.isOrbitAchieved &&
      !this.sessionOrbitedIds.has(elements.bodyId)
    ) {
      if (elements.bodyId === 'earth' && elements.periapsisAlt >= 140_000) {
        this.steps[2].completed = true;
        this.sessionOrbitedIds.add('earth');
        const circularBonus = Math.max(0, Math.round((1 - elements.eccentricity) * 500));
        const fuelBonus = Math.round(totalDeltaVRemaining * 0.05);
        this.currentScore += 1000 + circularBonus + fuelBonus;
        this.stats.orbitAchievedCount += 1;
        if (
          this.stats.minEccentricity === null ||
          elements.eccentricity < this.stats.minEccentricity
        ) {
          this.stats.minEccentricity = Number(elements.eccentricity.toFixed(4));
        }
        if (this.currentScore > this.stats.bestOrbitScore) {
          this.stats.bestOrbitScore = this.currentScore;
        }
        this.saveStats();
      } else if (elements.bodyId !== 'earth') {
        this.sessionOrbitedIds.add(elements.bodyId);
        this.currentScore += 1500;
        if (this.currentScore > this.stats.bestOrbitScore) {
          this.stats.bestOrbitScore = this.currentScore;
        }
        this.saveStats();
        milestoneBanner = `Orbite réussie autour de ${elements.bodyName} (+1 500 pts) !`;
      }
    }

    return milestoneBanner;
  }

  private loadStats(): MissionStats {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<MissionStats>;
        return {
          bestOrbitScore: parsed.bestOrbitScore ?? 0,
          orbitAchievedCount: parsed.orbitAchievedCount ?? 0,
          minEccentricity: parsed.minEccentricity ?? null,
          visitedBodyIds: Array.isArray(parsed.visitedBodyIds) ? parsed.visitedBodyIds : ['earth'],
        };
      }
    } catch {
      // Ignore storage failures
    }
    return {
      bestOrbitScore: 0,
      orbitAchievedCount: 0,
      minEccentricity: null,
      visitedBodyIds: ['earth'],
    };
  }

  private saveStats(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.stats));
    } catch {
      // Ignore storage failures
    }
  }
}
