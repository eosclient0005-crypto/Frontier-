/**
 * Fungi, Lichen & Microbial Species Parameters, Profiles & Palettes.
 *
 * A third biological kingdom joins the studio: 20 sculpted species spanning
 *   A. MACROFUNGI (12) — gilled agarics, ridged chanterelles, pitted morels,
 *      bracket shelves, icicle spines, lacquered conks, coral fungi, puffballs
 *      and bird's-nest cups.
 *   B. LICHEN (4) — fruticose reindeer moss, pixie-cup podetia, crustose map
 *      lichen and pendulous beard lichen (a symbiotic fungus + alga/cyanobacterium).
 *   C. CYANOBACTERIA & MICROBES (4) — stromatolite accreting columns, Nostoc
 *      star-jelly colonies, iridescent bacterial biofilms and a Physarum
 *      plasmodial vein network.
 *
 * Every profile is tuned so the mesher can grow the organ system from a single
 * deterministic seed: pileus dome & margin, hymenophore (lamellae / pores /
 * teeth / ridges / pits), stipe or podium, mycelial rhizomorph mat and the
 * species-specific ornamentation layer (warts, scales, spines, areoles, spores).
 */

export type FungiSpecies =
  // A. MACROFUNGI
  | 'fly_agaric_amanita'
  | 'golden_chanterelle'
  | 'honeycomb_morel'
  | 'oyster_shelf'
  | 'lions_mane'
  | 'turkey_tail'
  | 'shaggy_inkcap'
  | 'biolum_ghost_fungus'
  | 'reishi_varnish'
  | 'golden_coral_fungus'
  | 'gem_studded_puffball'
  | 'fluted_birds_nest'
  // B. LICHEN
  | 'reindeer_lichen'
  | 'pixie_cup_lichen'
  | 'map_lichen'
  | 'beard_lichen'
  // C. CYANOBACTERIA & MICROBES
  | 'stromatolite_cyanobacteria'
  | 'nostoc_star_jelly'
  | 'iridescent_biofilm'
  | 'physarum_slime_mold';

export const FUNGI_SPECIES_NAMES: Record<FungiSpecies, string> = {
  fly_agaric_amanita: 'Scarlet Fly Agaric (Amanita muscaria)',
  golden_chanterelle: 'Golden Chanterelle (Cantharellus cibarius)',
  honeycomb_morel: 'Honeycomb Morel (Morchella esculenta)',
  oyster_shelf: 'Pearl Oyster Shelf (Pleurotus ostreatus)',
  lions_mane: "Lion's Mane Icicle Fungus (Hericium erinaceus)",
  turkey_tail: 'Turkey Tail Bracket (Trametes versicolor)',
  shaggy_inkcap: 'Shaggy Mane Inkcap (Coprinus comatus)',
  biolum_ghost_fungus: 'Bioluminescent Ghost Fungus (Omphalotus nidiformis)',
  reishi_varnish: 'Lacquered Reishi Conk (Ganoderma lucidum)',
  golden_coral_fungus: 'Golden Coral Fungus (Ramaria aurea)',
  gem_studded_puffball: 'Gem-Studded Puffball (Lycoperdon perlatum)',
  fluted_birds_nest: "Fluted Bird's Nest (Cyathus striatus)",
  reindeer_lichen: 'Reindeer Lichen (Cladonia rangiferina)',
  pixie_cup_lichen: 'Pixie Cup Lichen (Cladonia pyxidata)',
  map_lichen: 'Map Lichen (Rhizocarpon geographicum)',
  beard_lichen: 'Pendulous Beard Lichen (Usnea filipendula)',
  stromatolite_cyanobacteria: 'Stromatolite Cyanobacterial Reef',
  nostoc_star_jelly: 'Nostoc Star-Jelly Colony (Nostoc commune)',
  iridescent_biofilm: 'Iridescent Bacterial Biofilm Colony',
  physarum_slime_mold: 'Physarum Slime-Mold Vein Network',
};

export type FungiColorPalette =
  | 'amanita_scarlet_ivory'
  | 'chanterelle_apricot_gold'
  | 'morel_ash_blonde'
  | 'oyster_pearl_slate'
  | 'lions_mane_ivory_tangerine'
  | 'turkey_tail_rainbow'
  | 'inkcap_charcoal_ivory'
  | 'ghost_biolum_teal'
  | 'reishi_lacquer_amber'
  | 'coral_fungus_saffron'
  | 'puffball_umbra_spore'
  | 'birds_nest_flax_seed'
  | 'reindeer_ash_lichen'
  | 'pixie_cup_verdigris'
  | 'map_lichen_chartreuse_obsidian'
  | 'beard_lichen_sage'
  | 'stromatolite_ochre_teal'
  | 'nostoc_olive_amber'
  | 'biofilm_iridescent'
  | 'slime_mold_sulfur_rose'
  | 'mycelial_moonlight'
  | 'custom';

export const FUNGI_PALETTE_NAMES: Record<FungiColorPalette, string> = {
  amanita_scarlet_ivory: 'Amanita Scarlet & Bone Ivory',
  chanterelle_apricot_gold: 'Chanterelle Apricot & Butter Gold',
  morel_ash_blonde: 'Morel Ash-Blonde & Honey Pits',
  oyster_pearl_slate: 'Oyster Pearl & Slate Flesh',
  lions_mane_ivory_tangerine: "Lion's Mane Ivory & Tangerine Spines",
  turkey_tail_rainbow: 'Turkey Tail Rust, Cream & Verdigris',
  inkcap_charcoal_ivory: 'Inkcap Charcoal & Shag Ivory',
  ghost_biolum_teal: 'Ghost Fungus Bioluminescent Teal',
  reishi_lacquer_amber: 'Reishi Lacquer Mahogany & Amber',
  coral_fungus_saffron: 'Coral Fungus Saffron & Cream Tips',
  puffball_umbra_spore: 'Puffball Umbra & Spore Ochre',
  birds_nest_flax_seed: "Bird's Nest Flax & Glossy Seed",
  reindeer_ash_lichen: 'Reindeer Lichen Hoar-Ash',
  pixie_cup_verdigris: 'Pixie Cup Verdigris & Mint',
  map_lichen_chartreuse_obsidian: 'Map Lichen Chartreuse & Obsidian',
  beard_lichen_sage: 'Beard Lichen Sage & Silver',
  stromatolite_ochre_teal: 'Stromatolite Ochre & Bacterial Teal',
  nostoc_olive_amber: 'Nostoc Olive-Jelly & Amber',
  biofilm_iridescent: 'Biofilm Iridescent Violet & Verdigris',
  slime_mold_sulfur_rose: 'Slime Mold Sulfur Yellow & Rose Spores',
  mycelial_moonlight: 'Mycelial Moonlight & Violet Glow',
  custom: 'Custom 5-Zone Fungal Pigments',
};

export interface FungiPaletteSwatch {
  /** Pileus / thallus / colony dome. */
  hueCap: string;
  /** Lamellae, pores, teeth, apothecia or colony rings. */
  hueGill: string;
  /** Stipe, podium, bracket foot or podetium. */
  hueStem: string;
  /** Mycelium, rhizomorphs, substrate crust, agar base. */
  hueMycelium: string;
  /** Warts, scales, spines, areoles, spore dust, iridescence. */
  hueOrnament: string;
}

export const FUNGI_PALETTES: Record<Exclude<FungiColorPalette, 'custom'>, FungiPaletteSwatch> = {
  amanita_scarlet_ivory: {
    hueCap: '#c3151c',
    hueGill: '#f7efdf',
    hueStem: '#efe5cf',
    hueMycelium: '#d5c8ad',
    hueOrnament: '#fffaf0',
  },
  chanterelle_apricot_gold: {
    hueCap: '#e08a1e',
    hueGill: '#f7c86e',
    hueStem: '#f0ad45',
    hueMycelium: '#c9a87a',
    hueOrnament: '#ffe3a4',
  },
  morel_ash_blonde: {
    hueCap: '#a98a55',
    hueGill: '#d9c49a',
    hueStem: '#e6dcc4',
    hueMycelium: '#8e7a55',
    hueOrnament: '#5c4526',
  },
  oyster_pearl_slate: {
    hueCap: '#b9b3a6',
    hueGill: '#eae6da',
    hueStem: '#cfc9ba',
    hueMycelium: '#6f695c',
    hueOrnament: '#f6f3e8',
  },
  lions_mane_ivory_tangerine: {
    hueCap: '#f3e7cd',
    hueGill: '#ffe6b0',
    hueStem: '#e8d5b4',
    hueMycelium: '#b09a76',
    hueOrnament: '#ffc27a',
  },
  turkey_tail_rainbow: {
    hueCap: '#7a4a2c',
    hueGill: '#efe2cf',
    hueStem: '#5b3a24',
    hueMycelium: '#3f2a1a',
    hueOrnament: '#4f7d7a',
  },
  inkcap_charcoal_ivory: {
    hueCap: '#3b3a38',
    hueGill: '#d9cfc0',
    hueStem: '#eae2d4',
    hueMycelium: '#6a6258',
    hueOrnament: '#f3ede0',
  },
  ghost_biolum_teal: {
    hueCap: '#1d6f5e',
    hueGill: '#74ffd1',
    hueStem: '#2c8f76',
    hueMycelium: '#123f36',
    hueOrnament: '#b8ffe8',
  },
  reishi_lacquer_amber: {
    hueCap: '#7a2208',
    hueGill: '#c25a12',
    hueStem: '#5a1a06',
    hueMycelium: '#3b1a10',
    hueOrnament: '#f0a52a',
  },
  coral_fungus_saffron: {
    hueCap: '#e5a521',
    hueGill: '#f7cf6a',
    hueStem: '#f1c05a',
    hueMycelium: '#a98a4e',
    hueOrnament: '#fff0b8',
  },
  puffball_umbra_spore: {
    hueCap: '#8c7355',
    hueGill: '#bda27c',
    hueStem: '#a98f6c',
    hueMycelium: '#6b533a',
    hueOrnament: '#e2d3b4',
  },
  birds_nest_flax_seed: {
    hueCap: '#7c6a4e',
    hueGill: '#d9c7a6',
    hueStem: '#b9a586',
    hueMycelium: '#514536',
    hueOrnament: '#f0e6cc',
  },
  reindeer_ash_lichen: {
    hueCap: '#b7b8a8',
    hueGill: '#d7d8c8',
    hueStem: '#cfd0bf',
    hueMycelium: '#8f9083',
    hueOrnament: '#eaebdb',
  },
  pixie_cup_verdigris: {
    hueCap: '#8fae86',
    hueGill: '#cfe0c2',
    hueStem: '#a9c0a0',
    hueMycelium: '#6a7f63',
    hueOrnament: '#e8f2dd',
  },
  map_lichen_chartreuse_obsidian: {
    hueCap: '#c8d13a',
    hueGill: '#2a2a26',
    hueStem: '#b4bf3c',
    hueMycelium: '#43433a',
    hueOrnament: '#f0f35a',
  },
  beard_lichen_sage: {
    hueCap: '#9aa886',
    hueGill: '#c3cdb0',
    hueStem: '#b0bd9a',
    hueMycelium: '#6d7760',
    hueOrnament: '#dfe7cf',
  },
  stromatolite_ochre_teal: {
    hueCap: '#8a6a35',
    hueGill: '#3f8b7e',
    hueStem: '#6f8a72',
    hueMycelium: '#4a3826',
    hueOrnament: '#c9a95e',
  },
  nostoc_olive_amber: {
    hueCap: '#4f5a2a',
    hueGill: '#8a9440',
    hueStem: '#616d33',
    hueMycelium: '#2f3520',
    hueOrnament: '#d0b062',
  },
  biofilm_iridescent: {
    hueCap: '#3f5f6a',
    hueGill: '#8fd3c8',
    hueStem: '#5b7a7e',
    hueMycelium: '#2a3136',
    hueOrnament: '#e8b7e0',
  },
  slime_mold_sulfur_rose: {
    hueCap: '#e8c23a',
    hueGill: '#f6e08a',
    hueStem: '#d9a92f',
    hueMycelium: '#7a5f28',
    hueOrnament: '#f0a0c0',
  },
  mycelial_moonlight: {
    hueCap: '#4a3f63',
    hueGill: '#b9a8ff',
    hueStem: '#8f86a8',
    hueMycelium: '#241f33',
    hueOrnament: '#7dffd8',
  },
};

export interface FungiParams {
  species: FungiSpecies;
  colorPalette: FungiColorPalette;
  /** 1 = Preview, 2 = Standard, 3 = Hero, 4 = Cinema Ultra. */
  detailTier: number;
  /** Tallest fruiting body, thallus or accreting column in metres. */
  colonyHeight: number;
  /** Number of fruiting bodies / podetia / colonies in the clump. */
  colonyCount: number;
  /** Horizontal clump spread [0.3..1.8]. */
  canopySpread: number;
  /** Pileus diameter as a multiple of colony height [0.06..2.6]. */
  capDiameter: number;
  /** Pileus doming & flesh thickness: 0.03 = paper-thin bracket, 1.2 = tall bell [0.03..1.3]. */
  capThickness: number;
  /** Stipe / podium girth ratio [0..0.5]. */
  stipeGirth: number;
  /** Lamella / pore / tooth / ridge / pit density [0.3..2.4]. */
  gillDensity: number;
  /** Warts, scales, spines, areoles, peridioles & colony speckles [0..2]. */
  ornamentDensity: number;
  /** Pileus margin undulation, lobe ruffling or podetium flare [0..1.2]. */
  marginWave: number;
  /** Bioluminescent / iridescent / spore-dust output [0..1.5]. */
  sporeGlow: number;
  /** Branching subdivision order for coral fungi, lichens & plasmodia [1..4]. */
  branchOrder: number;
  /** Surface moisture: sheen, gel translucency & dew [0..1]. */
  humidity: number;
  /** Micro-breeze compliance; mushroom flesh stays far stiffer than foliage [0..1.2]. */
  breezeSway: number;
  // 5-zone fungal pigments
  hueCap: string;
  hueGill: string;
  hueStem: string;
  hueMycelium: string;
  hueOrnament: string;
}

export const DEFAULT_FUNGI_PARAMS: FungiParams = {
  species: 'fly_agaric_amanita',
  colorPalette: 'amanita_scarlet_ivory',
  detailTier: 3,
  colonyHeight: 0.30,
  colonyCount: 3,
  canopySpread: 0.9,
  capDiameter: 1.05,
  capThickness: 0.62,
  stipeGirth: 0.055,
  gillDensity: 1.35,
  ornamentDensity: 1.3,
  marginWave: 0.18,
  sporeGlow: 0.0,
  branchOrder: 1,
  humidity: 0.55,
  breezeSway: 0.16,
  ...FUNGI_PALETTES.amanita_scarlet_ivory,
};

export const FUNGI_SPECIES_PROFILES: Record<FungiSpecies, Partial<FungiParams>> = {
  // ---------------------------------------------------------------------------
  // A. MACROFUNGI
  // ---------------------------------------------------------------------------
  fly_agaric_amanita: {
    colorPalette: 'amanita_scarlet_ivory',
    colonyHeight: 0.30,
    colonyCount: 3,
    canopySpread: 0.9,
    capDiameter: 1.05,
    capThickness: 0.62,
    stipeGirth: 0.055,
    gillDensity: 1.35,
    ornamentDensity: 1.3,
    marginWave: 0.18,
    sporeGlow: 0.0,
    branchOrder: 1,
    humidity: 0.55,
    breezeSway: 0.10,
    ...FUNGI_PALETTES.amanita_scarlet_ivory,
  },
  golden_chanterelle: {
    colorPalette: 'chanterelle_apricot_gold',
    colonyHeight: 0.16,
    colonyCount: 5,
    canopySpread: 1.0,
    capDiameter: 1.15,
    capThickness: 0.30,
    stipeGirth: 0.07,
    gillDensity: 1.6,
    ornamentDensity: 0.25,
    marginWave: 0.75,
    sporeGlow: 0.0,
    branchOrder: 2,
    humidity: 0.7,
    breezeSway: 0.12,
    ...FUNGI_PALETTES.chanterelle_apricot_gold,
  },
  honeycomb_morel: {
    colorPalette: 'morel_ash_blonde',
    colonyHeight: 0.26,
    colonyCount: 3,
    canopySpread: 0.85,
    capDiameter: 0.62,
    capThickness: 1.0,
    stipeGirth: 0.07,
    gillDensity: 1.5,
    ornamentDensity: 1.0,
    marginWave: 0.12,
    sporeGlow: 0.0,
    branchOrder: 1,
    humidity: 0.6,
    breezeSway: 0.09,
    ...FUNGI_PALETTES.morel_ash_blonde,
  },
  oyster_shelf: {
    colorPalette: 'oyster_pearl_slate',
    colonyHeight: 0.22,
    colonyCount: 9,
    canopySpread: 1.35,
    capDiameter: 1.25,
    capThickness: 0.18,
    stipeGirth: 0.03,
    gillDensity: 1.8,
    ornamentDensity: 0.15,
    marginWave: 0.9,
    sporeGlow: 0.0,
    branchOrder: 1,
    humidity: 0.65,
    breezeSway: 0.05,
    ...FUNGI_PALETTES.oyster_pearl_slate,
  },
  lions_mane: {
    colorPalette: 'lions_mane_ivory_tangerine',
    colonyHeight: 0.24,
    colonyCount: 2,
    canopySpread: 0.8,
    capDiameter: 0.95,
    capThickness: 0.75,
    stipeGirth: 0.14,
    gillDensity: 2.0,
    ornamentDensity: 1.6,
    marginWave: 0.3,
    sporeGlow: 0.02,
    branchOrder: 2,
    humidity: 0.6,
    breezeSway: 0.04,
    ...FUNGI_PALETTES.lions_mane_ivory_tangerine,
  },
  turkey_tail: {
    colorPalette: 'turkey_tail_rainbow',
    colonyHeight: 0.11,
    colonyCount: 12,
    canopySpread: 1.3,
    capDiameter: 1.5,
    capThickness: 0.10,
    stipeGirth: 0.02,
    gillDensity: 0.6,
    ornamentDensity: 0.8,
    marginWave: 1.05,
    sporeGlow: 0.0,
    branchOrder: 1,
    humidity: 0.5,
    breezeSway: 0.03,
    ...FUNGI_PALETTES.turkey_tail_rainbow,
  },
  shaggy_inkcap: {
    colorPalette: 'inkcap_charcoal_ivory',
    colonyHeight: 0.34,
    colonyCount: 4,
    canopySpread: 0.7,
    capDiameter: 0.55,
    capThickness: 1.15,
    stipeGirth: 0.06,
    gillDensity: 1.2,
    ornamentDensity: 1.4,
    marginWave: 0.25,
    sporeGlow: 0.0,
    branchOrder: 1,
    humidity: 0.7,
    breezeSway: 0.14,
    ...FUNGI_PALETTES.inkcap_charcoal_ivory,
  },
  biolum_ghost_fungus: {
    colorPalette: 'ghost_biolum_teal',
    colonyHeight: 0.20,
    colonyCount: 6,
    canopySpread: 1.15,
    capDiameter: 1.2,
    capThickness: 0.32,
    stipeGirth: 0.055,
    gillDensity: 1.55,
    ornamentDensity: 0.1,
    marginWave: 0.85,
    sporeGlow: 1.3,
    branchOrder: 2,
    humidity: 0.75,
    breezeSway: 0.10,
    ...FUNGI_PALETTES.ghost_biolum_teal,
  },
  reishi_varnish: {
    colorPalette: 'reishi_lacquer_amber',
    colonyHeight: 0.14,
    colonyCount: 4,
    canopySpread: 1.0,
    capDiameter: 1.4,
    capThickness: 0.22,
    stipeGirth: 0.12,
    gillDensity: 0.5,
    ornamentDensity: 0.25,
    marginWave: 0.35,
    sporeGlow: 0.08,
    branchOrder: 1,
    humidity: 0.45,
    breezeSway: 0.02,
    ...FUNGI_PALETTES.reishi_lacquer_amber,
  },
  golden_coral_fungus: {
    colorPalette: 'coral_fungus_saffron',
    colonyHeight: 0.22,
    colonyCount: 5,
    canopySpread: 1.15,
    capDiameter: 0.12,
    capThickness: 0.5,
    stipeGirth: 0.06,
    gillDensity: 1.4,
    ornamentDensity: 0.4,
    marginWave: 0.4,
    sporeGlow: 0.03,
    branchOrder: 4,
    humidity: 0.65,
    breezeSway: 0.10,
    ...FUNGI_PALETTES.coral_fungus_saffron,
  },
  gem_studded_puffball: {
    colorPalette: 'puffball_umbra_spore',
    colonyHeight: 0.12,
    colonyCount: 6,
    canopySpread: 0.95,
    capDiameter: 1.0,
    capThickness: 1.0,
    stipeGirth: 0.10,
    gillDensity: 0.0,
    ornamentDensity: 1.5,
    marginWave: 0.0,
    sporeGlow: 0.05,
    branchOrder: 1,
    humidity: 0.55,
    breezeSway: 0.06,
    ...FUNGI_PALETTES.puffball_umbra_spore,
  },
  fluted_birds_nest: {
    colorPalette: 'birds_nest_flax_seed',
    colonyHeight: 0.10,
    colonyCount: 7,
    canopySpread: 0.9,
    capDiameter: 0.62,
    capThickness: 0.9,
    stipeGirth: 0.07,
    gillDensity: 1.0,
    ornamentDensity: 1.2,
    marginWave: 0.1,
    sporeGlow: 0.0,
    branchOrder: 1,
    humidity: 0.7,
    breezeSway: 0.05,
    ...FUNGI_PALETTES.birds_nest_flax_seed,
  },

  // ---------------------------------------------------------------------------
  // B. LICHEN
  // ---------------------------------------------------------------------------
  reindeer_lichen: {
    colorPalette: 'reindeer_ash_lichen',
    colonyHeight: 0.24,
    colonyCount: 22,
    canopySpread: 1.35,
    capDiameter: 0.10,
    capThickness: 0.4,
    stipeGirth: 0.035,
    gillDensity: 0.0,
    ornamentDensity: 0.5,
    marginWave: 0.2,
    sporeGlow: 0.0,
    branchOrder: 4,
    humidity: 0.35,
    breezeSway: 0.66,
    ...FUNGI_PALETTES.reindeer_ash_lichen,
  },
  pixie_cup_lichen: {
    colorPalette: 'pixie_cup_verdigris',
    colonyHeight: 0.09,
    colonyCount: 16,
    canopySpread: 1.1,
    capDiameter: 0.55,
    capThickness: 0.55,
    stipeGirth: 0.045,
    gillDensity: 1.2,
    ornamentDensity: 0.9,
    marginWave: 0.25,
    sporeGlow: 0.0,
    branchOrder: 2,
    humidity: 0.5,
    breezeSway: 0.26,
    ...FUNGI_PALETTES.pixie_cup_verdigris,
  },
  map_lichen: {
    colorPalette: 'map_lichen_chartreuse_obsidian',
    colonyHeight: 0.035,
    colonyCount: 1,
    canopySpread: 1.6,
    capDiameter: 1.0,
    capThickness: 0.03,
    stipeGirth: 0.0,
    gillDensity: 0.0,
    ornamentDensity: 1.4,
    marginWave: 0.0,
    sporeGlow: 0.0,
    branchOrder: 1,
    humidity: 0.3,
    breezeSway: 0.0,
    ...FUNGI_PALETTES.map_lichen_chartreuse_obsidian,
  },
  beard_lichen: {
    colorPalette: 'beard_lichen_sage',
    colonyHeight: 0.35,
    colonyCount: 12,
    canopySpread: 1.2,
    capDiameter: 0.06,
    capThickness: 0.2,
    stipeGirth: 0.018,
    gillDensity: 0.0,
    ornamentDensity: 0.6,
    marginWave: 0.1,
    sporeGlow: 0.0,
    branchOrder: 3,
    humidity: 0.5,
    breezeSway: 0.9,
    ...FUNGI_PALETTES.beard_lichen_sage,
  },

  // ---------------------------------------------------------------------------
  // C. CYANOBACTERIA & MICROBES
  // ---------------------------------------------------------------------------
  stromatolite_cyanobacteria: {
    colorPalette: 'stromatolite_ochre_teal',
    colonyHeight: 0.16,
    colonyCount: 7,
    canopySpread: 1.2,
    capDiameter: 0.75,
    capThickness: 0.9,
    stipeGirth: 0.22,
    gillDensity: 0.0,
    ornamentDensity: 0.6,
    marginWave: 0.55,
    sporeGlow: 0.02,
    branchOrder: 1,
    humidity: 0.9,
    breezeSway: 0.0,
    ...FUNGI_PALETTES.stromatolite_ochre_teal,
  },
  nostoc_star_jelly: {
    colorPalette: 'nostoc_olive_amber',
    colonyHeight: 0.05,
    colonyCount: 14,
    canopySpread: 1.3,
    capDiameter: 1.2,
    capThickness: 0.55,
    stipeGirth: 0.0,
    gillDensity: 0.0,
    ornamentDensity: 0.8,
    marginWave: 0.65,
    sporeGlow: 0.0,
    branchOrder: 1,
    humidity: 1.0,
    breezeSway: 0.0,
    ...FUNGI_PALETTES.nostoc_olive_amber,
  },
  iridescent_biofilm: {
    colorPalette: 'biofilm_iridescent',
    colonyHeight: 0.012,
    colonyCount: 26,
    canopySpread: 1.6,
    capDiameter: 0.6,
    capThickness: 0.05,
    stipeGirth: 0.0,
    gillDensity: 1.2,
    ornamentDensity: 1.0,
    marginWave: 0.0,
    sporeGlow: 0.55,
    branchOrder: 1,
    humidity: 1.0,
    breezeSway: 0.0,
    ...FUNGI_PALETTES.biofilm_iridescent,
  },
  physarum_slime_mold: {
    colorPalette: 'slime_mold_sulfur_rose',
    colonyHeight: 0.06,
    colonyCount: 18,
    canopySpread: 1.45,
    capDiameter: 0.4,
    capThickness: 0.25,
    stipeGirth: 0.025,
    gillDensity: 0.8,
    ornamentDensity: 0.7,
    marginWave: 0.3,
    sporeGlow: 0.25,
    branchOrder: 3,
    humidity: 0.9,
    breezeSway: 0.02,
    ...FUNGI_PALETTES.slime_mold_sulfur_rose,
  },
};

export function applyFungiPalette(target: FungiParams, palette: FungiColorPalette): void {
  target.colorPalette = palette;
  if (palette === 'custom') return;
  const sw = FUNGI_PALETTES[palette];
  target.hueCap = sw.hueCap;
  target.hueGill = sw.hueGill;
  target.hueStem = sw.hueStem;
  target.hueMycelium = sw.hueMycelium;
  target.hueOrnament = sw.hueOrnament;
}

export function applyFungiSpeciesDefaults(target: FungiParams, species: FungiSpecies): void {
  const prof = FUNGI_SPECIES_PROFILES[species];
  const keepTier = target.detailTier;
  Object.assign(target, prof, { species, detailTier: keepTier });
}

/** Clade lookup used by the Inspector, preset library and tests. */
export type FungiClade = 'macro' | 'lichen' | 'microbe';

export const FUNGI_SPECIES_CLADE: Record<FungiSpecies, FungiClade> = {
  fly_agaric_amanita: 'macro',
  golden_chanterelle: 'macro',
  honeycomb_morel: 'macro',
  oyster_shelf: 'macro',
  lions_mane: 'macro',
  turkey_tail: 'macro',
  shaggy_inkcap: 'macro',
  biolum_ghost_fungus: 'macro',
  reishi_varnish: 'macro',
  golden_coral_fungus: 'macro',
  gem_studded_puffball: 'macro',
  fluted_birds_nest: 'macro',
  reindeer_lichen: 'lichen',
  pixie_cup_lichen: 'lichen',
  map_lichen: 'lichen',
  beard_lichen: 'lichen',
  stromatolite_cyanobacteria: 'microbe',
  nostoc_star_jelly: 'microbe',
  iridescent_biofilm: 'microbe',
  physarum_slime_mold: 'microbe',
};
