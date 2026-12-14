export interface PlanetSurfaceDetails {
  id: string;
  name: string;
  category: string;
  tagline: string;
  surfaceType: 'rocky' | 'ocean' | 'gas_deck' | 'plasma';
  gravityMs2: number;
  gravityG: string;
  temperatureRange: string;
  pressureBar: string;
  dayLength: string;
  atmosphereComposition: string;
  /** Ce qu'on observe physiquement sur place */
  onSurfaceSummary: string;
  /** Couches internes / sol */
  geologyOrLayers: string[];
  /** Sites remarquables ou phénomènes observables */
  landmarks: Array<{ name: string; description: string }>;
  /** Lunes principales ou anneaux */
  moonsOrRings: string;
  /** Conseils d'exploration pour la fusée */
  explorationTip: string;
  /** Paramètres visuels pour la scène 3D de surface */
  visual: {
    skyColor: number;
    fogColor: number;
    fogDensity: number;
    starOpacity: number;
    sunScale: number;
    groundPrimary: string;
    groundSecondary: string;
    groundAccent: string;
    hasWaterOcean?: boolean;
    hasLavaGlow?: boolean;
    hasCraters?: boolean;
    hasCloudWaves?: boolean;
    hasPlasma?: boolean;
    hasSkyRings?: boolean;
    skyBodyLabel?: string;
    skyBodyColor?: number;
  };
}

export const PLANET_SURFACE_DETAILS: Record<string, PlanetSurfaceDetails> = {
  sun: {
    id: 'sun',
    name: 'Soleil',
    category: 'Étoile naine jaune (G2V)',
    tagline: 'Océan bouillonnant de plasma incandescent et boucles magnétiques',
    surfaceType: 'plasma',
    gravityMs2: 274.0,
    gravityG: '27,9 g',
    temperatureRange: '5 500 °C (surface) · 15 M°C (cœur)',
    pressureBar: '0,1 bar (photosphère)',
    dayLength: '25,4 jours (équateur)',
    atmosphereComposition: '73 % Hydrogène (H₂) · 25 % Hélium (He) · 2 % éléments lourds',
    onSurfaceSummary:
      'Aucune surface solide : vous survolez la photosphère, une mer turbulente de granules de plasma chaud de la taille de continents, percée de taches sombres magnétiques et d’éruptions solaires géantes.',
    geologyOrLayers: [
      'Cœur thermonucléaire (fusion H → He)',
      'Zones radiative et convective en ébullition',
      'Photosphère granulaire lumineuse et couronne à 1 M°C',
    ],
    landmarks: [
      { name: 'Granules convectifs', description: 'Cellules de plasma ascendant de 1 000 km de large.' },
      { name: 'Protubérances solaires', description: 'Arches de plasma guidées par des champs magnétiques intenses.' },
      { name: 'Taches solaires', description: 'Zones plus froides (~3 800 °C) liées aux tempêtes magnétiques.' },
    ],
    moonsOrRings: '8 planètes en orbite autour de lui',
    explorationTip: 'Atterrissage impossible : maintenez une orbite haute pour éviter la vaporisation.',
    visual: {
      skyColor: 0x451a03,
      fogColor: 0x92400e,
      fogDensity: 0.008,
      starOpacity: 0.05,
      sunScale: 4.5,
      groundPrimary: '#f59e0b',
      groundSecondary: '#fde047',
      groundAccent: '#7c2d12',
      hasPlasma: true,
    },
  },
  mercury: {
    id: 'mercury',
    name: 'Mercure',
    category: 'Planète tellurique',
    tagline: 'Désert gris criblé de cratères sous un Soleil immense',
    surfaceType: 'rocky',
    gravityMs2: 3.7,
    gravityG: '0,38 g',
    temperatureRange: '-180 °C (nuit) à +430 °C (jour)',
    pressureBar: '~0 bar (exosphère quasi nulle)',
    dayLength: '58,6 jours terrestres',
    atmosphereComposition: 'Traces infimes d’O₂, Na, H₂ et He (aucun air respirable)',
    onSurfaceSummary:
      'Un paysage rocailleux gris cendré figé depuis des milliards d’années, saturé de cratères d’impact, de falaises tectoniques et de plaines de lave refroidie sous un ciel noir d’encre.',
    geologyOrLayers: [
      'Croûte silicatée sombre et poussière de régolithe',
      'Falaise d’escarpement (rupes) due au refroidissement du noyau',
      'Noyau métallique géant (85 % du rayon de la planète)',
    ],
    landmarks: [
      { name: 'Bassin Caloris', description: 'Cratère d’impact gigantesque de 1 550 km entouré de montagnes.' },
      { name: 'Discovery Rupes', description: 'Falaise de 2 km de haut traversant d’anciens cratères.' },
      { name: 'Pôles ombragés', description: 'Poches de glace d’eau cachées au fond des cratères polaires.' },
    ],
    moonsOrRings: 'Aucune lune, aucun anneau',
    explorationTip: 'Pas d’atmosphère : le freinage aérodynamique est impossible, atterrissage 100 % propulsé.',
    visual: {
      skyColor: 0x020409,
      fogColor: 0x020409,
      fogDensity: 0.001,
      starOpacity: 0.98,
      sunScale: 2.6,
      groundPrimary: '#8b8f96',
      groundSecondary: '#52565e',
      groundAccent: '#cbd5e1',
      hasCraters: true,
    },
  },
  venus: {
    id: 'venus',
    name: 'Vénus',
    category: 'Planète tellurique',
    tagline: 'Fournaise volcanique écrasée sous un ciel d’acide sulfurique',
    surfaceType: 'rocky',
    gravityMs2: 8.87,
    gravityG: '0,90 g',
    temperatureRange: '+462 °C constant (effet de serre extrême)',
    pressureBar: '92 bar (équivalent à 900 m sous l’océan)',
    dayLength: '243 jours (rotation rétrograde)',
    atmosphereComposition: '96,5 % CO₂ · 3,5 % N₂ · Nuages épais d’acide sulfurique',
    onSurfaceSummary:
      'Des plaines de basalte brûlantes baignées d’une lumière orange crépusculaire. Le ciel est totalement bouché par d’épais nuages jaunes, avec des dômes volcaniques et d’anciennes coulées de lave.',
    geologyOrLayers: [
      'Plaines basaltiques jeunes (~80 % de la surface)',
      'Milliers de volcans boucliers et fissures magmatiques',
      'Manteau rocheux chaud et noyau fer-nickel',
    ],
    landmarks: [
      { name: 'Maxwell Montes', description: 'Plus haut sommet de Vénus à 11 km d’altitude sur Ishtar Terra.' },
      { name: 'Aphrodite Terra', description: 'Vaste continent montagneux équatorial grand comme l’Afrique.' },
      { name: 'Baltis Vallis', description: 'Plus long chenal de lave connu du Système solaire (6 800 km).' },
    ],
    moonsOrRings: 'Aucune lune, aucun anneau',
    explorationTip: 'Atmosphère très dense (92 bar) : excellent freinage par parachute, chaleur extrême au sol.',
    visual: {
      skyColor: 0xa16207,
      fogColor: 0xc2852b,
      fogDensity: 0.016,
      starOpacity: 0,
      sunScale: 1.0,
      groundPrimary: '#5c3a1e',
      groundSecondary: '#7c2d12',
      groundAccent: '#f97316',
      hasLavaGlow: true,
    },
  },
  earth: {
    id: 'earth',
    name: 'Terre',
    category: 'Planète tellurique océanique',
    tagline: 'Océans d’eau liquide, biosphère verdoyante et atmosphère respirable',
    surfaceType: 'ocean',
    gravityMs2: 9.81,
    gravityG: '1,00 g',
    temperatureRange: '-89 °C à +56 °C (moyenne +15 °C)',
    pressureBar: '1,013 bar au niveau de la mer',
    dayLength: '23 h 56 min',
    atmosphereComposition: '78 % N₂ · 21 % O₂ · 1 % Ar et vapeur d’eau',
    onSurfaceSummary:
      'La seule planète connue abritant des océans liquides en surface, des continents couverts de forêts, de déserts et de calottes glaciaires, sous un ciel bleu azur protecteur.',
    geologyOrLayers: [
      'Océans d’eau liquide (71 % de la surface) et croûte tectonique active',
      'Manteau convectif et noyau liquide générateur de champ magnétique',
      'Biosphère riche et couche d’ozone protectrice',
    ],
    landmarks: [
      { name: 'Base de lancement équatoriale', description: 'Pas de tir profitant des 465 m/s de rotation terrestre.' },
      { name: 'Fosse des Mariannes', description: 'Point le plus profond des océans (-11 000 m).' },
      { name: 'Chaîne de l’Himalaya', description: 'Plissement tectonique culminant à 8 848 m.' },
    ],
    moonsOrRings: '1 grande lune : la Lune (stabilise l’axe terrestre)',
    explorationTip: 'Base de départ idéale : utilisez le virage gravitationnel vers l’Est pour rejoindre l’orbite.',
    visual: {
      skyColor: 0x60a5fa,
      fogColor: 0x93c5fd,
      fogDensity: 0.004,
      starOpacity: 0,
      sunScale: 1.0,
      groundPrimary: '#3d6b44',
      groundSecondary: '#a18655',
      groundAccent: '#0369a1',
      hasWaterOcean: true,
    },
  },
  moon: {
    id: 'moon',
    name: 'Lune',
    category: 'Satellite naturel rocheux',
    tagline: 'Poussière argentée, mers basaltiques et Terre bleue dans le ciel',
    surfaceType: 'rocky',
    gravityMs2: 1.62,
    gravityG: '0,165 g',
    temperatureRange: '-173 °C (nuit) à +127 °C (jour)',
    pressureBar: '0 bar (vide spatial)',
    dayLength: '27,3 jours (rotation synchrone)',
    atmosphereComposition: 'Vide spatial (aucune atmosphère)',
    onSurfaceSummary:
      'Un désert silencieux de régolithe gris poudreux parsemé de cratères et de vastes mers basaltiques sombres. Dans le ciel noir perpétuel brille le disque bleu de la Terre.',
    geologyOrLayers: [
      'Régolithe fin issu de milliards d’années de micrométéorites',
      'Anorthosite claire (hauts plateaux) et basalte sombre (mers)',
      'Glace d’eau piégée aux pôles sud et nord',
    ],
    landmarks: [
      { name: 'Mer de la Tranquillité', description: 'Vaste plaine basaltique sombre, premier site d’alunissage.' },
      { name: 'Cratère Tycho', description: 'Cratère jeune de 85 km aux rayons d’éjectas spectaculaires.' },
      { name: 'Bassin Pôle Sud-Aitken', description: 'Plus grand et profond bassin d’impact lunaire (2 500 km).' },
    ],
    moonsOrRings: 'En orbite autour de la Terre à 384 400 km',
    explorationTip: 'Gravité 6× plus faible que la Terre : très facile de repartir vers Mars ou la Terre.',
    visual: {
      skyColor: 0x020617,
      fogColor: 0x020617,
      fogDensity: 0.0008,
      starOpacity: 0.98,
      sunScale: 1.0,
      groundPrimary: '#9ca3af',
      groundSecondary: '#4b5563',
      groundAccent: '#e2e8f0',
      hasCraters: true,
      skyBodyLabel: 'Terre',
      skyBodyColor: 0x38bdf8,
    },
  },
  mars: {
    id: 'mars',
    name: 'Mars',
    category: 'Planète tellurique',
    tagline: 'Déserts d’oxyde de fer, canyons géants et volcans colossaux',
    surfaceType: 'rocky',
    gravityMs2: 3.72,
    gravityG: '0,38 g',
    temperatureRange: '-125 °C à +20 °C (moyenne -63 °C)',
    pressureBar: '0,006 bar (atmosphère ténue)',
    dayLength: '24 h 37 min (un sol)',
    atmosphereComposition: '95 % CO₂ · 2,6 % N₂ · 1,9 % Ar · Poussières rouges',
    onSurfaceSummary:
      'Un monde désertique rouge-ocre couvert de dunes de sable rouillé, de roches basaltiques et de lits d’anciens lacs asséchés, sous un ciel saumon poussiéreux.',
    geologyOrLayers: [
      'Poussière d’oxyde de fer et roches volcaniques basaltiques',
      'Pergélisol souterrain et calottes polaires de glace d’eau et CO₂',
      'Anciens deltas fluviaux datant de plus de 3,5 milliards d’années',
    ],
    landmarks: [
      { name: 'Olympus Mons', description: 'Plus grand volcan du Système solaire, culminant à 21,9 km !' },
      { name: 'Valles Marineris', description: 'Canyon gigantesque long de 4 000 km et profond de 7 km.' },
      { name: 'Cratère Jezero', description: 'Ancien lac abritant un delta argileux exploré par les rovers.' },
    ],
    moonsOrRings: '2 petites lunes : Phobos et Déimos',
    explorationTip: 'L’air est 100× plus fin que sur Terre : combinez parachute et rétrofusées pour poser un vaisseau.',
    visual: {
      skyColor: 0x9a422b,
      fogColor: 0xb4533c,
      fogDensity: 0.0085,
      starOpacity: 0.08,
      sunScale: 0.66,
      groundPrimary: '#c2542d',
      groundSecondary: '#7c2d12',
      groundAccent: '#ea580c',
      hasCraters: true,
      skyBodyLabel: 'Phobos',
      skyBodyColor: 0xcbd5e1,
    },
  },
  jupiter: {
    id: 'jupiter',
    name: 'Jupiter',
    category: 'Géante gazeuse',
    tagline: 'Tempêtes cycloniques géantes et océan profond d’hydrogène métallique',
    surfaceType: 'gas_deck',
    gravityMs2: 24.79,
    gravityG: '2,53 g',
    temperatureRange: '-145 °C (nuages) à +24 000 °C (cœur)',
    pressureBar: '1 bar (sommet nuageux) → > 40 Mbar en profondeur',
    dayLength: '9 h 55 min (rotation ultra-rapide)',
    atmosphereComposition: '89 % H₂ · 10 % He · Cristaux d’ammoniac et hydrosulfure',
    onSurfaceSummary:
      'Aucune surface solide ! En descendant dans Jupiter, vous traversez des couches de nuages blancs d’ammoniac et de bandes ocres brassées par des vents à 600 km/h, au-dessus d’un océan d’hydrogène liquide comprimé.',
    geologyOrLayers: [
      'Couches nuageuses d’ammoniac, d’hydrosulfure et de vapeur d’eau',
      'Océan immense d’hydrogène liquide puis métallique conducteur',
      'Noyau rocheux et glacé dense à haute pression',
    ],
    landmarks: [
      { name: 'Grande Tache Rouge', description: 'Anticyclone rougeâtre plus large que la Terre, actif depuis >350 ans.' },
      { name: 'Europe & Océan sous-glaciaire', description: 'Lune glacée abritant un océan liquide salé sous sa banquise.' },
      { name: 'Io, monde volcanique', description: 'Lune la plus active volcaniquement du Système solaire.' },
    ],
    moonsOrRings: '95 lunes (Io, Europe, Ganymède, Callisto) et fins anneaux',
    explorationTip: 'Pas de sol solide : restez en orbite autour de Jupiter ou survolez ses lunes glacées !',
    visual: {
      skyColor: 0x78350f,
      fogColor: 0xb47746,
      fogDensity: 0.011,
      starOpacity: 0.15,
      sunScale: 0.25,
      groundPrimary: '#d6b38d',
      groundSecondary: '#9c5a33',
      groundAccent: '#b91c1c',
      hasCloudWaves: true,
      skyBodyLabel: 'Europe',
      skyBodyColor: 0xe2e8f0,
    },
  },
  saturn: {
    id: 'saturn',
    name: 'Saturne',
    category: 'Géante gazeuse',
    tagline: 'Nuages dorés couronnés par l’arche spectaculaire de ses anneaux',
    surfaceType: 'gas_deck',
    gravityMs2: 10.44,
    gravityG: '1,06 g',
    temperatureRange: '-178 °C au sommet des nuages',
    pressureBar: '1 bar (niveau nuageux)',
    dayLength: '10 h 33 min',
    atmosphereComposition: '96 % H₂ · 3 % He · Brumes d’ammoniac et méthane',
    onSurfaceSummary:
      'Pas de sol solide, mais un spectacle grandiose : depuis la haute atmosphère jaune pâle balayée par des vents à 1 800 km/h, les gigantesques anneaux de glace forment une arche lumineuse traversant tout le ciel.',
    geologyOrLayers: [
      'Bandes nuageuses dorées d’ammoniac et hexagone polaire nord',
      'Hydrogène liquide et métallique en profondeur (densité < eau !)',
      'Anneaux composés à 99 % de blocs de glace d’eau pure',
    ],
    landmarks: [
      { name: 'Anneaux & Division de Cassini', description: 'Système de glace large de 280 000 km mais épais de ~10 m seulement.' },
      { name: 'Hexagone du pôle Nord', description: 'Courant-jet atmosphérique géométrique large de 29 000 km.' },
      { name: 'Titan & Encelade', description: 'Lunes majeures : lacs de méthane sur Titan et geysers sur Encelade.' },
    ],
    moonsOrRings: '146 lunes (Titan, Encelade, Mimas) et anneaux majestueux',
    explorationTip: 'Placez votre fusée en orbite équatoriale ou polaire pour admirer les anneaux et Titan.',
    visual: {
      skyColor: 0x422006,
      fogColor: 0xa1884f,
      fogDensity: 0.008,
      starOpacity: 0.35,
      sunScale: 0.16,
      groundPrimary: '#e5d3a3',
      groundSecondary: '#c2a66c',
      groundAccent: '#fef3c7',
      hasCloudWaves: true,
      hasSkyRings: true,
      skyBodyLabel: 'Titan',
      skyBodyColor: 0xf59e0b,
    },
  },
  uranus: {
    id: 'uranus',
    name: 'Uranus',
    category: 'Géante de glaces',
    tagline: 'Brume cyan glaciale couchée sur le côté avec pluie de diamants en profondeur',
    surfaceType: 'gas_deck',
    gravityMs2: 8.69,
    gravityG: '0,89 g',
    temperatureRange: '-224 °C (planète la plus froide)',
    pressureBar: '1 bar (couche nuageuse)',
    dayLength: '17 h 14 min (axe incliné à 98°)',
    atmosphereComposition: '83 % H₂ · 15 % He · 2,3 % Méthane (CH₄ cyan)',
    onSurfaceSummary:
      'Une atmosphère calme et glaciale d’un bleu-cyan laiteux causé par le méthane absorbant la lumière rouge. En profondeur s’étend un manteau supercritique d’eau, d’ammoniac et de méthane où se forment des diamants.',
    geologyOrLayers: [
      'Haute atmosphère glacée de méthane et sulfure d’hydrogène',
      'Manteau chaud dense de « glaces » (eau, ammoniac, méthane)',
      'Précipitations supposées de cristaux de diamant vers le noyau',
    ],
    landmarks: [
      { name: 'Anneaux verticaux sombres', description: '13 anneaux fins inclinés à 98° dans le ciel cyan.' },
      { name: 'Falaise de Miranda', description: 'Verona Rupes, plus haute falaise connue (~20 km de chute).' },
      { name: 'Saisons de 42 ans', description: 'Chaque pôle connaît 42 ans de soleil continu puis 42 ans de nuit.' },
    ],
    moonsOrRings: '28 lunes (Miranda, Ariel, Titania, Obéron) et 13 anneaux',
    explorationTip: 'Planète sans surface rocheuse : survolez-la en orbite pour étudier ses lunes glacées.',
    visual: {
      skyColor: 0x083344,
      fogColor: 0x0e7490,
      fogDensity: 0.0085,
      starOpacity: 0.45,
      sunScale: 0.11,
      groundPrimary: '#67e8f9',
      groundSecondary: '#0891b2',
      groundAccent: '#cffafe',
      hasCloudWaves: true,
      hasSkyRings: true,
    },
  },
  neptune: {
    id: 'neptune',
    name: 'Neptune',
    category: 'Géante de glaces',
    tagline: 'Bleu profond balayé par les vents supersoniques les plus violents du système',
    surfaceType: 'gas_deck',
    gravityMs2: 11.15,
    gravityG: '1,14 g',
    temperatureRange: '-214 °C au sommet des nuages',
    pressureBar: '1 bar (nuages de méthane)',
    dayLength: '16 h 06 min',
    atmosphereComposition: '80 % H₂ · 19 % He · 1,5 % Méthane + cirrus glacés',
    onSurfaceSummary:
      'Un monde bleu cobalt abyssal secoué par des rafales à plus de 2 100 km/h (supersoniques) et coiffé de longs cirrus blancs de glace de méthane. Au-dessus brille un Soleil minuscule comme une étoile très brillante.',
    geologyOrLayers: [
      'Cirrus blancs de méthane glacé surmontant des tempêtes bleu saphir',
      'Manteau dense fluide d’eau et d’ammoniac sous haute pression',
      'Noyau rocheux de masse comparable à la Terre',
    ],
    landmarks: [
      { name: 'Grande Tache Sombre', description: 'Vortex anticyclonique géant accompagné de nuages blancs brillants.' },
      { name: 'Vents à 2 100 km/h', description: 'Les courants atmosphériques les plus rapides de toutes les planètes.' },
      { name: 'Triton & geysers d’azote', description: 'Grande lune en orbite rétrograde crachant des panaches glacés.' },
    ],
    moonsOrRings: '16 lunes (Triton en orbite inverse) et 5 fins anneaux',
    explorationTip: 'À 30 UA du Soleil, l’orbite de Neptune marque la frontière externe des planètes majeures.',
    visual: {
      skyColor: 0x0f172a,
      fogColor: 0x1e3a8a,
      fogDensity: 0.009,
      starOpacity: 0.55,
      sunScale: 0.08,
      groundPrimary: '#2563eb',
      groundSecondary: '#1e3a8a',
      groundAccent: '#bfdbfe',
      hasCloudWaves: true,
      skyBodyLabel: 'Triton',
      skyBodyColor: 0xe0f2fe,
    },
  },
};
