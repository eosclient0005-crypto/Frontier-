/**
 * Procedural 3D Fungi, Lichen & Microbial Mesher (`FungiMesher`).
 *
 * Grows a complete organ system per species from one deterministic seed:
 *   - a mycelial / crustose / microbial **base** welded to the host substrate,
 *   - a fibrillose **stipe** or podetium / accreting column,
 *   - a watertight closed **pileus** or bracket shelf (top surface + true underside),
 *   - a sculpted **hymenophore** (lamellae, pores, teeth, ridges, pits, apothecia),
 *   - a species-specific **ornament** layer (warts, scales, spines, areoles,
 *     peridioles, jelly granules, sporangia and iridescent interference films).
 *
 * All five parts share one `groundOrigin` pivot and one C0 isometric SO(3)
 * micro-breeze kernel, so cap, gills and warts never separate (`0` NaN,
 * `0` degenerate faces, `0.000%` organ stretch). Fungal flesh is deliberately
 * far stiffer than foliage; fruticose lichen is the only clade that sways freely.
 */

import {
  DEG2RAD,
  GOLDEN_ANGLE,
  RGB,
  TAU,
  UP,
  V3,
  add,
  addScaled,
  anyPerpendicular,
  clamp,
  cross,
  dot,
  hexToLinearRgb,
  lerp1,
  lengthSq,
  mixRgb,
  normalize,
  scale,
  smoothstep,
  sub,
  v3,
} from '../core/math';
import { PartMesh } from '../core/mesh';
import { fbm3 } from '../core/noise';
import { Random } from '../core/random';
import { HostSubstrate, SurfaceSample } from '../substrates/substrate';
import { FungiParams } from './fungiParams';

export interface FungiStats {
  /** Fruiting bodies, podetia, columns or plasmodial nodes grown. */
  fruitingBodies: number;
  /** Pilei, bracket shelves, cups, jars or colony domes. */
  capsOrShelves: number;
  /** Lamellae, ridges, teeth, pores, pits or apothecia sculpted. */
  gillsOrTeeth: number;
  /** Warts, scales, spines, areoles, spores, peridioles & granules. */
  sporesOrOrnaments: number;
  weldedJunctions: number;
  closedManifold: boolean;
}

export interface BuiltFungi {
  parts: PartMesh[];
  stats: FungiStats;
}

interface PileusSpec {
  cx: number;
  cz: number;
  rimY: number;
  radius: number;
  height: number;
  /** Vertical rise of the underside toward the stipe apex (positive = concave cap). */
  underRise: number;
  innerR: number;
  marginWave: number;
  lobes: number;
  phase: number;
  /** Additional inward displacement along the surface normal (morel pits). */
  pitDepth: number;
  pitCols: number;
  pitRows: number;
}

interface ShelfOptions {
  /** Local yaw of the attachment direction (radians). */
  yaw: number;
  length: number;
  spread: number;
  lift: number;
  droop: number;
  thickness: number;
  marginWave: number;
  colorTop: (s: number, t: number) => RGB;
  colorBottom: (s: number, t: number) => RGB;
  roughness: number;
  translucency: number;
  /** Decurrent gills radiating from the attachment underneath the shelf. */
  gill?: { count: number; depth: number; color: (s: number, t: number) => RGB };
}

interface EmitStyle {
  roughness: number;
  translucency: number;
  detail?: number;
  anatomy?: number;
  flutter?: number;
}

/**

 * Per-species Outliner labels for the five anatomical sub-parts.
 */
const SPECIES_PARTS: Record<
  FungiParams['species'],
  { base: string; stipe: string; cap: string; gill: string; ornament: string }
> = {
  fly_agaric_amanita: {
    base: 'Mycelial Rhizomorph Mat & Volval Remnants',
    stipe: 'Fibrillose Stipe, Skirt Annulus & Bulbous Volva',
    cap: 'Convex Scarlet Pileus with Striate Margin',
    gill: 'Free White Lamellae & Lamellulae',
    ornament: 'Concentric Universal-Veil Warts',
  },
  golden_chanterelle: {
    base: 'Golden Mycelial Cord Network',
    stipe: 'Fluted Apricot Stipe Flaring into the Funnel',
    cap: 'Wavy Funnel-Bell Pileus Margin',
    gill: 'Forked Decurrent Gilded Ridges',
    ornament: 'Ridge Crests & Waxy Bloom',
  },
  honeycomb_morel: {
    base: 'Honey-Gold Sclerotial Mycelium',
    stipe: 'Hollow Ash-Blond Stipe',
    cap: 'Elongated Honeycomb Pit Lattice',
    gill: 'Deep Alveolar Pits & Crest Ribs',
    ornament: 'Spore-Dusted Pit Floors',
  },
  oyster_shelf: {
    base: 'Bark-Invading Oyster Mycelium',
    stipe: 'Lateral Stipe Bosses & Bark Buttress',
    cap: 'Overlapping Pearl Oyster Shelves',
    gill: 'Decurrent Crowded Cream Lamellae',
    ornament: 'Rolled Shelf Rims & Bloom',
  },
  lions_mane: {
    base: 'Wood-Decay Mycelial Cushion',
    stipe: 'Sessile Branched Base Lobe',
    cap: 'Rounded Ivory Fruiting Mass',
    gill: 'Cascading Icicle Spine Hymenophore',
    ornament: 'Tapered Tooth Tips & Frosting',
  },
  turkey_tail: {
    base: 'Log-Encrusting Trametes Mycelium',
    stipe: 'Narrow Point of Attachment',
    cap: 'Concentric Turkey Tail Bracket Rosettes',
    gill: 'Micro-Pore Undersurface & Zone Rings',
    ornament: 'Rust, Cream & Verdigris Velvet Zones',
  },
  shaggy_inkcap: {
    base: 'Inky Mycelial Cord Mat',
    stipe: 'Slender Hollow Stipe & Movable Ring',
    cap: 'Tall Shaggy Bell Pileus',
    gill: 'Deliquescing Ink Lamellae',
    ornament: 'Recurved Shaggy Scales & Ink Rim',
  },
  biolum_ghost_fungus: {
    base: 'Luminous Forest-Litter Mycelium',
    stipe: 'Glowing Translucent Stipe',
    cap: 'Ghost Funnel Pileus Rosette',
    gill: 'Bioluminescent Gills',
    ornament: 'Phosphorescent Rim Beads',
  },
  reishi_varnish: {
    base: 'Root-Buttress Reishi Mycelium',
    stipe: 'Lacquered Lateral Stipe',
    cap: 'Kidney Conk with Growth Zones',
    gill: 'Micro-Pore Cream Undersurface',
    ornament: 'Varnish Crust & White Margin',
  },
  golden_coral_fungus: {
    base: 'Saffron Rhizomorph Mat',
    stipe: 'Dichotomous Coral Trunk',
    cap: 'Coral Branch Crown Silhouette',
    gill: 'Terminal Fork Tips',
    ornament: 'Pale Spore-Tipped Branch Apexes',
  },
  gem_studded_puffball: {
    base: 'Sterile Mycelial Base Cushion',
    stipe: 'Short Sterile Puffball Pedicel',
    cap: 'Globose Spore-Filled Gleba',
    gill: 'Apical Pore Ostiole',
    ornament: 'Gem-Studded Spines & Wart Cones',
  },
  fluted_birds_nest: {
    base: 'Flaxen Nest Mycelium',
    stipe: 'Fluted Goblet Pedicel',
    cap: 'Woolly Fluted Nest Cup',
    gill: 'Glossy Peridiole Seed Lenses',
    ornament: 'Splash-Cup Rim Hairs',
  },
  reindeer_lichen: {
    base: 'Crustose Holdfast of the Podetial Mat',
    stipe: 'Dichotomous Fruticose Podetia',
    cap: 'Hoar-Ash Branching Thallus Canopy',
    gill: 'Terminal Fork Apices',
    ornament: 'Apothecial Brown Tip Knobs',
  },
  pixie_cup_lichen: {
    base: 'Squamulose Basal Thallus',
    stipe: 'Verdigris Podetium Stalks',
    cap: 'Pixie Cup Goblet Podetia',
    gill: 'Sorediate Cup Interiors',
    ornament: 'Stalked Brown Apothecia Discs',
  },
  map_lichen: {
    base: 'Areolate Crustose Thallus on Rock',
    stipe: 'Cracked Prothallus Boundary',
    cap: 'Chartreuse Map-Areole Mosaic',
    gill: 'Black Apothecia Ink Dots',
    ornament: 'Frosted Areole Crests',
  },
  beard_lichen: {
    base: 'Bark Anchor & Holdfast Disc',
    stipe: 'Central Elastic Chondroid Cord',
    cap: 'Pendulous Sage Beard Fronds',
    gill: 'Fibril Fringe',
    ornament: 'Sorediate Nodules',
  },
  stromatolite_cyanobacteria: {
    base: 'Bacterial Mat & Trapped Sediment Film',
    stipe: 'Accreting Wavy Cyanobacterial Columns',
    cap: 'Domal Stromatolite Laminae',
    gill: 'Growth Laminae Bands',
    ornament: 'Teal Bacterial Sheen & Ooids',
  },
  nostoc_star_jelly: {
    base: 'Desiccated Nostoc Crust',
    stipe: 'Gelatinous Colony Lobes',
    cap: 'Olive Star-Jelly Bladders',
    gill: 'Internal Gel Granule Clusters',
    ornament: 'Amber Sheen Droplets',
  },
  iridescent_biofilm: {
    base: 'Agar-Like Conditioning Film',
    stipe: 'Colony Stalks & Ridges',
    cap: 'Concentric Bacterial Colony Domes',
    gill: 'Growth-Ring Interference Bands',
    ornament: 'Iridescent Thin-Film Speckles',
  },
  physarum_slime_mold: {
    base: 'Plasmodial Foraging Sheet',
    stipe: 'Anastomosing Vein Network',
    cap: 'Sporangium Head Clusters',
    gill: 'Vein Junctions & Nodes',
    ornament: 'Sulfur Rose Sporangia',
  },
};

export class FungiMesher {
  private readonly p: FungiParams;
  private readonly rng: Random;
  private readonly substrate: HostSubstrate;
  private readonly colonyPhase: number;
  private readonly seedBase: number;
  private groundOrigin: V3 = v3(0, 0, 0);
  /** False for sheet-like crusts (map lichen, biofilm, plasmodia) that hug the host. */
  private shellClosed = true;
  private stats: FungiStats = {
    fruitingBodies: 0,
    capsOrShelves: 0,
    gillsOrTeeth: 0,
    sporesOrOrnaments: 0,
    weldedJunctions: 0,
    closedManifold: true,
  };

  constructor(params: FungiParams, seed: number, substrate: HostSubstrate) {
    this.p = params;
    this.rng = new Random((seed ^ 0x7f4a7c15) >>> 0);
    this.substrate = substrate;
    this.colonyPhase = this.rng.range(0.11, 0.89);
    this.seedBase = (this.rng.next() * 40960) | 0;
  }

  build(layerId: string): BuiltFungi {
    const p = this.p;
    const tier = clamp(Math.round(p.detailTier), 1, 4);
    const labels = SPECIES_PARTS[p.species];

    const baseMesh = new PartMesh(
      `${layerId}:mycelium`,
      labels.base,
      'fungi',
      layerId,
      'roots',
      p.hueMycelium,
    );
    const stipeMesh = new PartMesh(
      `${layerId}:stipe`,
      labels.stipe,
      'fungi',
      layerId,
      'tussock',
      p.hueStem,
    );
    const capMesh = new PartMesh(
      `${layerId}:cap`,
      labels.cap,
      'fungi',
      layerId,
      'leaf',
      p.hueCap,
    );
    const gillMesh = new PartMesh(
      `${layerId}:gills`,
      labels.gill,
      'fungi',
      layerId,
      'sparkles',
      p.hueGill,
    );
    const ornamentMesh = new PartMesh(
      `${layerId}:ornament`,
      labels.ornament,
      'fungi',
      layerId,
      'sprout',
      p.hueOrnament,
    );

    const ground = this.substrate.sampleSurface(0.5, 0.5);
    this.groundOrigin = { ...ground.pos };

    switch (p.species) {
      // A. MACROFUNGI
      case 'fly_agaric_amanita':
        this.buildFlyAgaric(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'golden_chanterelle':
        this.buildChanterelle(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'honeycomb_morel':
        this.buildMorel(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'oyster_shelf':
        this.buildOysterShelf(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'lions_mane':
        this.buildLionsMane(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'turkey_tail':
        this.buildTurkeyTail(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'shaggy_inkcap':
        this.buildShaggyInkcap(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'biolum_ghost_fungus':
        this.buildGhostFungus(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'reishi_varnish':
        this.buildReishi(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'golden_coral_fungus':
        this.buildCoralFungus(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'gem_studded_puffball':
        this.buildPuffball(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'fluted_birds_nest':
        this.buildBirdsNest(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      // B. LICHEN
      case 'reindeer_lichen':
        this.buildReindeerLichen(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'pixie_cup_lichen':
        this.buildPixieCupLichen(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'map_lichen':
        this.buildMapLichen(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'beard_lichen':
        this.buildBeardLichen(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      // C. CYANOBACTERIA & MICROBES
      case 'stromatolite_cyanobacteria':
        this.buildStromatolite(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'nostoc_star_jelly':
        this.buildNostocJelly(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'iridescent_biofilm':
        this.buildBiofilm(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
      case 'physarum_slime_mold':
        this.buildSlimeMold(tier, baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh);
        break;
    }

    baseMesh.metaLabel = `${this.stats.fruitingBodies} rooted bodies`;
    stipeMesh.metaLabel = `${this.stats.fruitingBodies} axes · ${this.stats.weldedJunctions} junctions`;
    capMesh.metaLabel = `${this.stats.capsOrShelves} caps / shelves`;
    gillMesh.metaLabel = `${this.stats.gillsOrTeeth.toLocaleString('en-US')} hymenophore organs`;
    ornamentMesh.metaLabel = `${this.stats.sporesOrOrnaments.toLocaleString('en-US')} ornaments`;

    // Closed caps/stipes are built from shared rim rings; crusts report an open sheet.
    this.stats.closedManifold = this.stats.fruitingBodies > 0 && this.shellClosed;
    if (capMesh.faceCount > 0) capMesh.hasExplicitNormals = false;

    return {
      parts: [baseMesh, stipeMesh, capMesh, gillMesh, ornamentMesh],
      stats: this.stats,
    };
  }

  // ===========================================================================
  // Shared vertex, wind & colour plumbing
  // ===========================================================================

  /** C0 micro-breeze: fungal flesh stays near-rigid, lichen tips comply most. */
  private windAt(y: number, flutter = 0): [number, number, number, number] {
    const h = clamp((y - this.groundOrigin.y) / Math.max(1e-4, this.p.colonyHeight), 0, 1.5);
    const flex = this.p.breezeSway * 0.62 * Math.pow(Math.min(1.2, h), 1.55);
    return [h, flex, this.colonyPhase, flutter];
  }

  private addV(
    mesh: PartMesh,
    pos: V3,
    tangent: V3,
    color: RGB,
    style: EmitStyle,
    detailMetric?: number,
  ): number {
    const w = this.windAt(pos.y, style.flutter ?? 0);
    return mesh.addVertex({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      tx: tangent.x,
      ty: tangent.y,
      tz: tangent.z,
      u: 0,
      v: 0,
      color,
      wind: w,
      pivot: this.groundOrigin,
      roughness: style.roughness,
      translucency: style.translucency,
      detailMetric: detailMetric ?? style.detail ?? 0.5,
      anatomyLevel: style.anatomy ?? 3,
    });
  }

  private pal(): {
    cap: RGB;
    gill: RGB;
    stem: RGB;
    mycelium: RGB;
    ornament: RGB;
  } {
    const p = this.p;
    return {
      cap: hexToLinearRgb(p.hueCap),
      gill: hexToLinearRgb(p.hueGill),
      stem: hexToLinearRgb(p.hueStem),
      mycelium: hexToLinearRgb(p.hueMycelium),
      ornament: hexToLinearRgb(p.hueOrnament),
    };
  }

  /** Deterministic organic wobble used by every clade. */
  private wob(theta: number, freq: number, amp: number, phase: number): number {
    return 1 + amp * Math.sin(theta * freq + phase);
  }

  private fbm(x: number, y: number, z: number, salt: number, octaves = 2): number {
    return fbm3(x, y, z, this.seedBase + salt, octaves);
  }

  // ===========================================================================
  // Primitive: swept closed tube (stipes, branches, spines, veins, hairs)
  // ===========================================================================

  private pathFrames(pts: V3[]): { pos: V3; dir: V3; right: V3; up: V3 }[] {
    let ref: V3 = v3(1, 0, 0);
    const out: { pos: V3; dir: V3; right: V3; up: V3 }[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      let dir = sub(b, a);
      if (lengthSq(dir) < 1e-12) dir = v3(0, 1, 0);
      dir = normalize(dir);
      if (Math.abs(dot(dir, ref)) > 0.94) ref = anyPerpendicular(dir);
      let right = cross(dir, ref);
      if (lengthSq(right) < 1e-12) right = anyPerpendicular(dir);
      right = normalize(right);
      const up = normalize(cross(right, dir));
      out.push({ pos: pts[i], dir, right, up });
    }
    return out;
  }

  private emitTube(
    mesh: PartMesh,
    pts: V3[],
    radiusAt: (u: number) => number,
    sides: number,
    colorAt: (u: number) => RGB,
    style: EmitStyle,
  ): void {
    if (pts.length < 2) return;
    const frames = this.pathFrames(pts);
    const rings: number[][] = [];
    for (let i = 0; i < frames.length; i++) {
      const u = i / (frames.length - 1);
      const fr = frames[i];
      const r = Math.max(0.0006, radiusAt(u));
      const row: number[] = [];
      for (let j = 0; j < sides; j++) {
        const th = (j / sides) * TAU;
        const pt = add(fr.pos, add(scale(fr.right, Math.cos(th) * r), scale(fr.up, Math.sin(th) * r)));
        row.push(this.addV(mesh, pt, fr.dir, colorAt(u), style, 0.4 + u * 0.5));
      }
      rings.push(row);
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const j1 = (j + 1) % sides;
        mesh.addQuad(rings[i][j], rings[i][j1], rings[i + 1][j1], rings[i + 1][j]);
      }
    }
    // Flat end caps keep every branch watertight.
    const f0 = frames[0];
    const cap0 = this.addV(mesh, f0.pos, f0.dir, colorAt(0), style, 0.4);
    for (let j = 0; j < sides; j++) mesh.addTri(cap0, rings[0][j], rings[0][(j + 1) % sides]);
    const f1 = frames[frames.length - 1];
    const cap1 = this.addV(mesh, f1.pos, f1.dir, colorAt(1), style, 0.95);
    const last = rings[rings.length - 1];
    for (let j = 0; j < sides; j++) mesh.addTri(last[j], last[(j + 1) % sides], cap1);
  }

  // ===========================================================================
  // Primitive: closed revolve / lathe around +Y (volvas, cups, columns)
  // ===========================================================================

  private emitLathe(
    mesh: PartMesh,
    cx: number,
    cz: number,
    baseY: number,
    height: number,
    profile: (t: number) => { r: number; y: number },
    segs: number,
    rings: number,
    colorAt: (t: number, theta: number) => RGB,
    style: EmitStyle,
    thetaWobble?: (theta: number, t: number) => number,
  ): void {
    const rows: number[][] = [];
    for (let r = 0; r < rings; r++) {
      const t = r / (rings - 1);
      const prof = profile(t);
      const row: number[] = [];
      for (let j = 0; j < segs; j++) {
        const th = (j / segs) * TAU;
        const wob = thetaWobble ? thetaWobble(th, t) : 1;
        const pt = v3(cx + Math.cos(th) * prof.r * wob, baseY + prof.y * height, cz + Math.sin(th) * prof.r * wob);
        row.push(this.addV(mesh, pt, v3(-Math.sin(th), 0, Math.cos(th)), colorAt(t, th), style, t));
      }
      rows.push(row);
    }
    for (let r = 0; r < rings - 1; r++) {
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        mesh.addQuad(rows[r][j], rows[r][j1], rows[r + 1][j1], rows[r + 1][j]);
      }
    }
    const p0 = profile(0);
    const c0 = this.addV(mesh, v3(cx, baseY + p0.y * height, cz), UP, colorAt(0, 0), style, 0);
    for (let j = 0; j < segs; j++) mesh.addTri(c0, rows[0][(j + 1) % segs], rows[0][j]);
    const p1 = profile(1);
    const c1 = this.addV(mesh, v3(cx, baseY + p1.y * height, cz), UP, colorAt(1, 0), style, 1);
    const last = rows[rings - 1];
    for (let j = 0; j < segs; j++) mesh.addTri(last[j], last[(j + 1) % segs], c1);
  }

  // ===========================================================================
  // Primitive: watertight pileus (share rim ring between top & underside)
  // ===========================================================================

  private pileusTopAt(spec: PileusSpec, theta: number, t: number): V3 {
    const lobed =
      1 +
      0.075 * spec.marginWave * Math.sin(spec.lobes * theta + spec.phase) +
      0.035 * spec.marginWave * Math.sin(spec.lobes * 2.3 * theta - spec.phase * 1.7);
    const r = spec.radius * Math.pow(1 - t, 0.62) * lobed;
    let y =
      spec.rimY +
      spec.height * Math.pow(t, 0.72) +
      spec.radius * 0.055 * spec.marginWave * Math.sin(spec.lobes * theta + spec.phase) * (1 - t);
    if (spec.pitDepth > 0) {
      const u = (theta / TAU) * spec.pitCols;
      const v = t * spec.pitRows;
      const cell = Math.abs(Math.sin(Math.PI * u) * Math.sin(Math.PI * v));
      const pit = smoothstep(0.12, 0.86, cell);
      y -= pit * spec.pitDepth * (0.35 + 0.65 * (1 - t));
    }
    return v3(spec.cx + Math.cos(theta) * r, y, spec.cz + Math.sin(theta) * r);
  }

  private pileusUnderAt(spec: PileusSpec, theta: number, u: number): V3 {
    const lobed =
      1 +
      0.075 * spec.marginWave * Math.sin(spec.lobes * theta + spec.phase) +
      0.035 * spec.marginWave * Math.sin(spec.lobes * 2.3 * theta - spec.phase * 1.7);
    const rimR = spec.radius * lobed;
    const r = lerp1(rimR * 0.995, spec.innerR, Math.pow(u, 0.82));
    const y =
      spec.rimY +
      spec.radius * 0.055 * spec.marginWave * Math.sin(spec.lobes * theta + spec.phase) * (1 - u) +
      spec.underRise * Math.pow(Math.sin(Math.min(1, u) * Math.PI * 0.5), 0.9);
    return v3(spec.cx + Math.cos(theta) * r, y, spec.cz + Math.sin(theta) * r);
  }

  private pileusNormalAt(spec: PileusSpec, theta: number, t: number): V3 {
    const e = 0.008;
    const pT = this.pileusTopAt(spec, theta, clamp(t + e, 0, 1));
    const pT0 = this.pileusTopAt(spec, theta, clamp(t - e, 0, 1));
    const pA = this.pileusTopAt(spec, theta + e, t);
    const pA0 = this.pileusTopAt(spec, theta - e, t);
    let n = cross(sub(pA, pA0), sub(pT, pT0));
    if (lengthSq(n) < 1e-14) n = UP;
    n = normalize(n);
    if (n.y < 0) n = scale(n, -1);
    return n;
  }

  private emitPileus(
    mesh: PartMesh,
    spec: PileusSpec,
    segs: number,
    topRings: number,
    underRings: number,
    colorTop: (theta: number, t: number, pit: number) => RGB,
    colorUnder: (theta: number, u: number) => RGB,
    style: EmitStyle,
  ): void {
    const rim: number[] = [];
    for (let j = 0; j < segs; j++) {
      const th = (j / segs) * TAU;
      const pt = this.pileusTopAt(spec, th, 0);
      rim.push(this.addV(mesh, pt, v3(-Math.sin(th), 0, Math.cos(th)), colorTop(th, 0, 0), style, 0.1));
    }

    // --- Adaxial (top) surface -------------------------------------------------
    const topRows: number[][] = [];
    for (let r = 1; r < topRings; r++) {
      const t = r / topRings;
      const row: number[] = [];
      for (let j = 0; j < segs; j++) {
        const th = (j / segs) * TAU;
        const pt = this.pileusTopAt(spec, th, t);
        const u = (th / TAU) * spec.pitCols;
        const v = t * spec.pitRows;
        const cell = Math.abs(Math.sin(Math.PI * u) * Math.sin(Math.PI * v));
        const pitMask = smoothstep(0.12, 0.86, cell);
        row.push(
          this.addV(
            mesh,
            pt,
            v3(-Math.sin(th), 0, Math.cos(th)),
            colorTop(th, t, pitMask),
            style,
            0.15 + t * 0.75,
          ),
        );
      }
      topRows.push(row);
    }
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      mesh.addQuad(rim[j], rim[j1], topRows[0][j1], topRows[0][j]);
    }
    for (let r = 0; r < topRows.length - 1; r++) {
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        mesh.addQuad(topRows[r][j], topRows[r][j1], topRows[r + 1][j1], topRows[r + 1][j]);
      }
    }
    const apexPt = this.pileusTopAt(spec, 0, 1);
    const apex = this.addV(mesh, apexPt, UP, colorTop(0, 1, 0), style, 1);
    const lastTop = topRows[topRows.length - 1];
    for (let j = 0; j < segs; j++) mesh.addTri(lastTop[j], lastTop[(j + 1) % segs], apex);

    // --- Abaxial (underside) surface ------------------------------------------
    const underRows: number[][] = [];
    for (let r = 1; r < underRings; r++) {
      const u = r / underRings;
      const row: number[] = [];
      for (let j = 0; j < segs; j++) {
        const th = (j / segs) * TAU;
        const pt = this.pileusUnderAt(spec, th, u);
        row.push(
          this.addV(
            mesh,
            pt,
            v3(-Math.sin(th), 0, Math.cos(th)),
            colorUnder(th, u),
            { ...style, anatomy: 2 },
            u,
          ),
        );
      }
      underRows.push(row);
    }
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      mesh.addQuad(rim[j], underRows[0][j], underRows[0][j1], rim[j1]);
    }
    for (let r = 0; r < underRows.length - 1; r++) {
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        mesh.addQuad(underRows[r][j], underRows[r + 1][j], underRows[r + 1][j1], underRows[r][j1]);
      }
    }
    const underCenter = this.pileusUnderAt(spec, 0, 1);
    const underPole = this.addV(mesh, underCenter, UP, colorUnder(0, 1), { ...style, anatomy: 2 }, 1);
    const lastUnder = underRows[underRows.length - 1];
    for (let j = 0; j < segs; j++) mesh.addTri(lastUnder[j], underPole, lastUnder[(j + 1) % segs]);
  }

  // ===========================================================================
  // Primitive: thick bracket shelf with optional decurrent gills
  // ===========================================================================

  private emitShelf(
    mesh: PartMesh,
    origin: V3,
    opts: ShelfOptions,
    segs: number,
    rows: number,
    style: EmitStyle,
  ): void {
    const dir = v3(Math.cos(opts.yaw), 0, Math.sin(opts.yaw));
    const side = v3(-Math.sin(opts.yaw), 0, Math.cos(opts.yaw));
    const point = (s: number, t: number, isTop: boolean): V3 => {
      const ang = s * opts.spread;
      const rad = opts.length * t * (1 - 0.16 * s * s);
      const lobe = 1 + 0.05 * opts.marginWave * Math.sin(s * 7.0 + opts.yaw * 3.1);
      const px = origin.x + (dir.x * Math.cos(ang) + side.x * Math.sin(ang)) * rad * lobe;
      const pz = origin.z + (dir.z * Math.cos(ang) + side.z * Math.sin(ang)) * rad * lobe;
      const base =
        origin.y +
        opts.lift * (1 - t) -
        opts.droop * rad +
        0.022 * opts.marginWave * Math.sin(s * Math.PI * 3.3) * t;
      const half = opts.thickness * (1 - 0.55 * t) * (1 - 0.25 * s * s);
      return v3(px, base + (isTop ? half : -half * 0.45), pz);
    };

    const top: number[][] = [];
    const bot: number[][] = [];
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const tRow: number[] = [];
      const bRow: number[] = [];
      for (let c = 0; c <= segs; c++) {
        const s = (c / segs) * 2 - 1;
        const pt = point(s, t, true);
        const pb = point(s, t, false);
        const tangent = normalize(sub(point(s + 0.01, t, true), pt));
        tRow.push(this.addV(mesh, pt, tangent, opts.colorTop(s, t), style, t));
        bRow.push(
          this.addV(mesh, pb, tangent, opts.colorBottom(s, t), { ...style, anatomy: 2 }, t),
        );
      }
      top.push(tRow);
      bot.push(bRow);
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < segs; c++) {
        mesh.addQuad(top[r][c], top[r][c + 1], top[r + 1][c + 1], top[r + 1][c]);
        mesh.addQuad(bot[r][c], bot[r + 1][c], bot[r + 1][c + 1], bot[r][c + 1]);
      }
    }
    // Rim walls close the shelf into a watertight 2-manifold shell.
    for (let r = 0; r < rows; r++) {
      mesh.addQuad(top[r][0], top[r + 1][0], bot[r + 1][0], bot[r][0]);
      mesh.addQuad(top[r][segs], bot[r][segs], bot[r + 1][segs], top[r + 1][segs]);
    }
    for (let c = 0; c < segs; c++) {
      mesh.addQuad(top[rows][c], bot[rows][c], bot[rows][c + 1], top[rows][c + 1]);
      mesh.addQuad(top[0][c], top[0][c + 1], bot[0][c + 1], bot[0][c]);
    }

    // Decurrent gills: thin radial blades hanging under the shelf.
    if (opts.gill) {
      const gCount = Math.max(4, Math.round(opts.gill.count));
      for (let g = 0; g < gCount; g++) {
        const s = (g / (gCount - 1)) * 2 - 1;
        const t0 = 0.24 + 0.08 * Math.abs(s);
        const cols = 4;
        const topRow: number[] = [];
        const lowRow: number[] = [];
        for (let c = 0; c <= cols; c++) {
          const t = lerp1(t0, 0.985, c / cols);
          const pTop = point(s, t, false);
          const depth = opts.gill.depth * Math.sin((c / cols) * Math.PI * 0.92) * (0.55 + 0.45 * (1 - Math.abs(s)));
          const pLow = v3(pTop.x, pTop.y - depth, pTop.z);
          const col = opts.gill.color(s, t);
          topRow.push(this.addV(mesh, pTop, dir, col, { ...style, anatomy: 4 }, t));
          lowRow.push(this.addV(mesh, pLow, dir, col, { ...style, anatomy: 4 }, t));
        }
        for (let c = 0; c < cols; c++) {
          mesh.addQuad(topRow[c], topRow[c + 1], lowRow[c + 1], lowRow[c]);
        }
      }
    }
  }

  // ===========================================================================
  // Primitive: ovoid / blob (puffballs, peridioles, jelly colonies, sporangia)
  // ===========================================================================

  private emitBlob(
    mesh: PartMesh,
    center: V3,
    radii: V3,
    rings: number,
    segs: number,
    colorAt: (v: number, theta: number) => RGB,
    style: EmitStyle,
    displace?: (theta: number, v: number) => number,
  ): void {
    const topPole = this.addV(
      mesh,
      v3(center.x, center.y + radii.y, center.z),
      UP,
      colorAt(1, 0),
      style,
      1,
    );
    const botPole = this.addV(
      mesh,
      v3(center.x, center.y - radii.y, center.z),
      UP,
      colorAt(0, 0),
      style,
      0,
    );
    const rows: number[][] = [];
    for (let r = 1; r < rings; r++) {
      const v = r / rings;
      const phi = v * Math.PI;
      const sr = Math.sin(phi);
      const cy = Math.cos(phi);
      const row: number[] = [];
      for (let j = 0; j < segs; j++) {
        const th = (j / segs) * TAU;
        const n = v3(Math.cos(th) * sr, cy, Math.sin(th) * sr);
        const wob = displace ? displace(th, v) : 0;
        const pt = v3(
          center.x + n.x * (radii.x + wob),
          center.y + n.y * (radii.y + wob),
          center.z + n.z * (radii.z + wob),
        );
        row.push(this.addV(mesh, pt, n, colorAt(v, th), style, v));
      }
      rows.push(row);
    }
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      mesh.addTri(topPole, rows[0][j], rows[0][j1]);
      mesh.addTri(botPole, rows[rows.length - 1][j1], rows[rows.length - 1][j]);
    }
    for (let r = 0; r < rows.length - 1; r++) {
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        mesh.addQuad(rows[r][j], rows[r][j1], rows[r + 1][j1], rows[r + 1][j]);
      }
    }
  }

  // ===========================================================================
  // Primitive: hollow goblet / nest cup / pixie cup
  // ===========================================================================

  private emitGoblet(
    mesh: PartMesh,
    cx: number,
    cz: number,
    baseY: number,
    height: number,
    rimR: number,
    baseR: number,
    innerDepth: number,
    segs: number,
    rings: number,
    colorOuter: (t: number, theta: number) => RGB,
    colorInner: (u: number, theta: number) => RGB,
    style: EmitStyle,
    flutes = 0,
    fluteAmp = 0,
  ): void {
    const outer: number[][] = [];
    for (let r = 0; r < rings; r++) {
      const t = r / (rings - 1);
      const row: number[] = [];
      for (let j = 0; j < segs; j++) {
        const th = (j / segs) * TAU;
        const flute = 1 + fluteAmp * Math.sin(th * flutes + t * 2.2);
        const rad = lerp1(baseR, rimR, Math.pow(t, 0.72)) * flute;
        const y = baseY + height * (0.06 + 0.94 * Math.pow(t, 0.86));
        const pt = v3(cx + Math.cos(th) * rad, y, cz + Math.sin(th) * rad);
        row.push(this.addV(mesh, pt, v3(-Math.sin(th), 0, Math.cos(th)), colorOuter(t, th), style, t));
      }
      outer.push(row);
    }
    for (let r = 0; r < rings - 1; r++) {
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        mesh.addQuad(outer[r][j], outer[r][j1], outer[r + 1][j1], outer[r + 1][j]);
      }
    }
    const rimRing = outer[outer.length - 1];
    const inner: number[][] = [];
    for (let r = 1; r < rings; r++) {
      const u = r / rings;
      const row: number[] = [];
      for (let j = 0; j < segs; j++) {
        const th = (j / segs) * TAU;
        const flute = 1 + fluteAmp * 0.7 * Math.sin(th * flutes + (1 - u) * 2.2);
        const rad = rimR * lerp1(0.955, 0.24, Math.pow(u, 0.8)) * flute;
        const y = baseY + height * lerp1(0.995, 1 - innerDepth, u);
        const pt = v3(cx + Math.cos(th) * rad, y, cz + Math.sin(th) * rad);
        row.push(this.addV(mesh, pt, v3(-Math.sin(th), 0, Math.cos(th)), colorInner(u, th), { ...style, anatomy: 2 }, u));
      }
      inner.push(row);
    }
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      mesh.addQuad(rimRing[j], inner[0][j], inner[0][j1], rimRing[j1]);
    }
    for (let r = 0; r < inner.length - 1; r++) {
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        mesh.addQuad(inner[r][j], inner[r + 1][j], inner[r + 1][j1], inner[r][j1]);
      }
    }
    const bottomInner = this.addV(
      mesh,
      v3(cx, baseY + height * (1 - innerDepth), cz),
      UP,
      colorInner(1, 0),
      { ...style, anatomy: 2 },
      1,
    );
    const lastInner = inner[inner.length - 1];
    for (let j = 0; j < segs; j++) mesh.addTri(lastInner[j], bottomInner, lastInner[(j + 1) % segs]);
    const baseCenter = this.addV(mesh, v3(cx, baseY, cz), UP, colorOuter(0, 0), style, 0);
    for (let j = 0; j < segs; j++) mesh.addTri(baseCenter, outer[0][(j + 1) % segs], outer[0][j]);
  }

  // ===========================================================================
  // Primitive: substrate-conforming crust patch (map lichen & biofilm)
  // ===========================================================================

  private surfaceAt(dx: number, dz: number): SurfaceSample {
    const size = Math.max(0.1, this.substrate.params.size);
    const u = clamp(0.5 + dx / (2.3 * size), 0.04, 0.96);
    const v = clamp(0.5 + dz / (2.3 * size), 0.04, 0.96);
    return this.substrate.sampleSurface(u, v);
  }

  private emitCrustPatch(
    mesh: PartMesh,
    halfWidth: number,
    halfDepth: number,
    cols: number,
    rows: number,
    lift: (x: number, z: number, crack: number) => number,
    colorAt: (x: number, z: number, crack: number) => RGB,
    style: EmitStyle,
    marginDrop = 0.002,
  ): void {
    const grid: number[][] = [];
    for (let r = 0; r <= rows; r++) {
      const row: number[] = [];
      for (let c = 0; c <= cols; c++) {
        const fx = c / cols;
        const fz = r / rows;
        const dx = (fx * 2 - 1) * halfWidth;
        const dz = (fz * 2 - 1) * halfDepth;
        const s = this.surfaceAt(dx, dz);
        const edge = Math.max(Math.abs(fx * 2 - 1), Math.abs(fz * 2 - 1));
        const crack = smoothstep(0.45, 0.86, Math.abs(this.fbm(dx * 26, dz * 26, 0.7, 71, 2)));
        const h = lift(dx, dz, crack) * (1 - smoothstep(0.86, 1.0, edge)) - marginDrop * smoothstep(0.8, 1, edge);
        const pt = add(s.pos, scale(s.normal, h));
        row.push(this.addV(mesh, pt, s.tangentU, colorAt(dx, dz, crack), style, 1 - edge));
      }
      grid.push(row);
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        mesh.addQuad(grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]);
      }
    }
  }

  // ===========================================================================
  // Primitive: recursive dichotomous branch (coral fungi, lichen, plasmodia)
  // ===========================================================================

  private emitBranchTree(
    mesh: PartMesh,
    start: V3,
    dir: V3,
    length: number,
    radius: number,
    depth: number,
    maxDepth: number,
    colorAt: (u: number, depth: number) => RGB,
    style: EmitStyle,
    sides: number,
    spreadDeg: number,
  ): void {
    if (depth > maxDepth || length < 0.004) return;
    const segs = 4;
    const pts: V3[] = [];
    const bend = this.rng.range(-1, 1) * 0.24;
    let cur = start;
    let d = normalize(dir);
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      pts.push(cur);
      const side = normalize(cross(d, Math.abs(d.y) > 0.95 ? v3(1, 0, 0) : UP));
      d = normalize(add(d, scale(side, bend * (u - 0.5) * 0.18)));
      cur = addScaled(cur, d, length / segs);
    }
    this.emitTube(
      mesh,
      pts,
      (u) => radius * lerp1(1, 0.52, u) * (depth === 0 ? 1 : 0.94),
      sides,
      (u) => colorAt(u, depth),
      style,
    );
    this.stats.fruitingBodies += depth === 0 ? 1 : 0;
    this.stats.weldedJunctions += 1;
    if (depth === maxDepth) {
      this.stats.gillsOrTeeth += 1;
      return;
    }
    const tip = pts[pts.length - 1];
    const golden = this.rng.next() * Math.PI * 2;
    for (let k = 0; k < 2; k++) {
      const yaw = golden + k * Math.PI + this.rng.range(-0.28, 0.28);
      const spread = spreadDeg * DEG2RAD * this.rng.range(0.7, 1.1);
      const side = v3(Math.cos(yaw), 0, Math.sin(yaw));
      const nd = normalize(add(scale(d, Math.cos(spread)), scale(side, Math.sin(spread))));
      this.emitBranchTree(
        mesh,
        tip,
        nd,
        length * this.rng.range(0.62, 0.8),
        radius * 0.66,
        depth + 1,
        maxDepth,
        colorAt,
        style,
        Math.max(4, sides - 1),
        spreadDeg,
      );
    }
  }

  // ===========================================================================
  // Primitive: fibrillose stipe with basal bulb
  // ===========================================================================

  private emitStipe(
    mesh: PartMesh,
    base: V3,
    top: V3,
    rBase: number,
    rTop: number,
    colorAt: (u: number) => RGB,
    style: EmitStyle,
    sides: number,
    bow: number,
    bulge = 0.55,
  ): void {
    const dir = normalize(sub(top, base));
    const side = anyPerpendicular(dir);
    const pts: V3[] = [];
    const segs = 7;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      pts.push(add(addScaled(base, sub(top, base), u), scale(side, Math.sin(u * Math.PI) * bow)));
    }
    this.emitTube(
      mesh,
      pts,
      (u) => {
        const taper = lerp1(rBase, rTop, Math.pow(u, 0.86));
        return taper * (1 + bulge * Math.exp(-u * 7.5));
      },
      sides,
      colorAt,
      { ...style, anatomy: 2 },
    );
  }

  private emitDome(
    mesh: PartMesh,
    center: V3,
    normal: V3,
    radius: number,
    height: number,
    segs: number,
    rings: number,
    colorAt: (t: number, theta: number) => RGB,
    style: EmitStyle,
  ): void {
    const n = normalize(normal);
    const right = anyPerpendicular(n);
    const up = normalize(cross(n, right));
    const baseCenter = addScaled(center, n, -height * 0.35);
    const baseIdx = this.addV(mesh, baseCenter, n, colorAt(0, 0), style, 0);
    const rows: number[][] = [];
    for (let r = 1; r < rings; r++) {
      const t = r / rings;
      const rad = radius * Math.pow(1 - t, 0.72);
      const h = height * Math.pow(t, 0.86);
      const row: number[] = [];
      for (let j = 0; j < segs; j++) {
        const th = (j / segs) * TAU;
        const pt = add(
          addScaled(center, n, h),
          add(scale(right, Math.cos(th) * rad), scale(up, Math.sin(th) * rad)),
        );
        row.push(this.addV(mesh, pt, n, colorAt(t, th), style, t));
      }
      rows.push(row);
    }
    for (let j = 0; j < segs; j++) {
      mesh.addTri(baseIdx, rows[0][(j + 1) % segs], rows[0][j]);
    }
    for (let r = 0; r < rows.length - 1; r++) {
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        mesh.addQuad(rows[r][j], rows[r][j1], rows[r + 1][j1], rows[r + 1][j]);
      }
    }
    const apex = this.addV(mesh, addScaled(center, n, height), n, colorAt(1, 0), style, 1);
    const last = rows[rows.length - 1];
    for (let j = 0; j < segs; j++) mesh.addTri(last[j], last[(j + 1) % segs], apex);
  }

  private emitSpike(
    mesh: PartMesh,
    base: V3,
    dir: V3,
    length: number,
    radius: number,
    sides: number,
    colorAt: (u: number) => RGB,
    style: EmitStyle,
    bend = 0.2,
  ): void {
    const d = normalize(dir);
    const side = anyPerpendicular(d);
    const pts = [base, addScaled(base, d, length * 0.5), addScaled(base, d, length)];
    pts[1] = add(pts[1], scale(side, bend * length * 0.08));
    this.emitTube(
      mesh,
      pts,
      (u) => radius * Math.pow(1 - u, 1.15),
      4,
      colorAt,
      style,
    );
    void sides;
  }

  private emitAnnulus(
    mesh: PartMesh,
    cx: number,
    cz: number,
    y: number,
    rIn: number,
    rOut: number,
    segs: number,
    colorAt: (theta: number, t: number) => RGB,
    style: EmitStyle,
    droop: number,
    wobble: number,
  ): void {
    const inner: number[] = [];
    const outer: number[] = [];
    for (let j = 0; j < segs; j++) {
      const th = (j / segs) * TAU;
      const puck = 1 + wobble * Math.sin(th * 9 + 1.3);
      inner.push(
        this.addV(mesh, v3(cx + Math.cos(th) * rIn, y, cz + Math.sin(th) * rIn), v3(-Math.sin(th), 0, Math.cos(th)), colorAt(th, 0), style, 0.2),
      );
      const ro = rOut * puck;
      outer.push(
        this.addV(
          mesh,
          v3(cx + Math.cos(th) * ro, y - droop * (0.7 + 0.3 * Math.sin(th * 6.1)), cz + Math.sin(th) * ro),
          v3(-Math.sin(th), 0, Math.cos(th)),
          colorAt(th, 1),
          style,
          0.8,
        ),
      );
    }
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      mesh.addQuad(inner[j], inner[j1], outer[j1], outer[j]);
    }
  }

  // ===========================================================================
  // 1. SCARLET FLY AGARIC (Amanita muscaria)
  // ===========================================================================

  private buildFlyAgaric(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const capSegs = tier >= 4 ? 128 : tier >= 3 ? 92 : tier === 2 ? 60 : 36;
    const capRings = tier >= 4 ? 46 : tier >= 3 ? 32 : tier === 2 ? 22 : 13;
    const underRings = Math.max(3, Math.round(capRings * 0.42));
    const stipeSides = tier >= 3 ? 14 : 9;
    const bodies = Math.max(1, Math.round(p.colonyCount));
    const gillCount = Math.max(30, Math.round((24 + 24 * p.gillDensity) * (tier >= 3 ? 1.55 : tier === 2 ? 1.15 : 0.75)));
    const wartCount = Math.max(18, Math.round((18 + 24 * p.ornamentDensity) * (tier >= 3 ? 1.35 : 0.85)));
    const darkCap = mixRgb(pal.cap, { r: 0.06, g: 0.01, b: 0.02 }, 0.42);
    const stemStyle: EmitStyle = { roughness: 0.72, translucency: 0.2, detail: 0.5, anatomy: 2 };

    for (let i = 0; i < bodies; i++) {
      const ang = i * GOLDEN_ANGLE + 0.7;
      const spread = bodies > 1 ? Math.sqrt(i / (bodies - 1 || 1)) : 0;
      const clumpR = p.colonyHeight * p.canopySpread * 0.42 * spread;
      const s = this.surfaceAt(Math.cos(ang) * clumpR, Math.sin(ang) * clumpR);
      const h = p.colonyHeight * (i === 0 ? 1 : this.rng.range(0.58, 0.94));
      const capR = Math.max(0.008, h * p.capDiameter * 0.5);
      const stemR = Math.max(0.0016, h * p.stipeGirth);
      const lean = v3(this.rng.range(-0.05, 0.05) * h, 0, this.rng.range(-0.05, 0.05) * h);
      const top = add(add(s.pos, v3(0, h, 0)), lean);

      this.emitStipe(
        stipeMesh,
        s.pos,
        top,
        stemR * 1.16,
        stemR * 0.86,
        (u) => mixRgb(pal.stem, pal.gill, 0.12 + 0.26 * (1 - u)),
        stemStyle,
        stipeSides,
        capR * 0.05,
      );

      // Volva: lobed membranous cup clasping the basal bulb.
      this.emitGoblet(
        baseMesh,
        s.pos.x,
        s.pos.z,
        s.pos.y - h * 0.006,
        h * 0.085,
        stemR * 3.1,
        stemR * 1.45,
        0.55,
        stipeSides + 2,
        5,
        (t, th) => mixRgb(pal.mycelium, pal.stem, 0.35 + 0.4 * t),
        (u) => mixRgb(pal.stem, pal.mycelium, 0.4 + 0.3 * u),
        stemStyle,
        7,
        0.055,
      );

      // Skirt-like partial-veil annulus on the upper stipe.
      this.emitAnnulus(
        stipeMesh,
        lerp1(s.pos.x, top.x, 0.74),
        lerp1(s.pos.z, top.z, 0.74),
        lerp1(s.pos.y, top.y, 0.74),
        stemR * 1.08,
        stemR * 3.4,
        stipeSides + 4,
        (th, t) => mixRgb(pal.stem, pal.ornament, 0.25 + 0.55 * t),
        { ...stemStyle, roughness: 0.62, translucency: 0.32 },
        capR * 0.06,
        0.06,
      );

      const capH = Math.max(0.004, capR * (0.30 + 0.66 * p.capThickness));
      const spec: PileusSpec = {
        cx: top.x,
        cz: top.z,
        rimY: top.y - capH * 0.1,
        radius: capR,
        height: capH,
        underRise: capR * 0.4,
        innerR: stemR * 1.12,
        marginWave: p.marginWave,
        lobes: 9,
        phase: this.rng.range(0, TAU),
        pitDepth: 0,
        pitCols: 1,
        pitRows: 1,
      };

      this.emitPileus(
        capMesh,
        spec,
        capSegs,
        capRings,
        underRings,
        (th, t) => {
          const stripe = 0.5 + 0.5 * Math.sin(th * 46 + this.fbm(th * 1.4, t * 2.2, 0.4, 13, 2) * 3.1);
          let col = mixRgb(pal.cap, mixRgb(pal.cap, pal.ornament, 0.32), 0.26 * stripe);
          col = mixRgb(col, darkCap, smoothstep(0.18, 0.92, t) * 0.55);
          col = mixRgb(col, pal.ornament, smoothstep(0.86, 1.0, 1 - t) * 0.62);
          return col;
        },
        (th, u) => mixRgb(pal.gill, pal.ornament, 0.18 + 0.3 * Math.sin(th * 17 + u * 4) * 0.5 + 0.15),
        { roughness: 0.34, translucency: 0.24, detail: 0.6 },
      );

      // Free lamellae + short lamellulae.
      const depth = capR * (0.10 + 0.06 * p.capThickness);
      for (let g = 0; g < gillCount; g++) {
        const th = (g / gillCount) * TAU + i * 0.31;
        const long = g % 3 !== 2;
        const u0 = long ? 0.10 : 0.38;
        const cols = tier >= 3 ? 5 : 3;
        const topRow: number[] = [];
        const lowRow: number[] = [];
        for (let c = 0; c <= cols; c++) {
          const u = lerp1(u0, 0.985, c / cols);
          const pt = this.pileusUnderAt(spec, th, u);
          const drop = depth * Math.sin((c / cols) * Math.PI * 0.94) * (long ? 1 : 0.66);
          const lo = v3(pt.x, pt.y - drop, pt.z);
          const col = mixRgb(pal.gill, pal.ornament, 0.2 + 0.25 * (1 - c / cols));
          topRow.push(this.addV(gillMesh, pt, v3(-Math.sin(th), 0, Math.cos(th)), col, { roughness: 0.66, translucency: 0.42, anatomy: 4 }, u));
          lowRow.push(this.addV(gillMesh, lo, v3(-Math.sin(th), 0, Math.cos(th)), mixRgb(col, pal.stem, 0.25), { roughness: 0.7, translucency: 0.38, anatomy: 4 }, u));
        }
        for (let c = 0; c < cols; c++) {
          gillMesh.addQuad(topRow[c], topRow[c + 1], lowRow[c + 1], lowRow[c]);
        }
        this.stats.gillsOrTeeth++;
      }

      // Universal-veil warts: conical remnants scattered across the pileus.
      for (let w = 0; w < wartCount; w++) {
        const t = Math.sqrt((w + 0.65) / (wartCount + 1.4)) * 0.93;
        const th = w * GOLDEN_ANGLE + i * 1.9;
        const pt = this.pileusTopAt(spec, th, t);
        const n = this.pileusNormalAt(spec, th, t);
        const wr = capR * (0.026 + 0.022 * this.rng.next()) * (1 - 0.3 * t);
        this.emitDome(
          ornamentMesh,
          addScaled(pt, n, capR * 0.004),
          n,
          wr,
          wr * 1.05,
          tier >= 3 ? 7 : 5,
          3,
          (tt) => mixRgb(pal.ornament, pal.gill, 0.12 + 0.35 * tt),
          { roughness: 0.58, translucency: 0.36, anatomy: 5 },
        );
        this.stats.sporesOrOrnaments++;
      }

      this.stats.fruitingBodies++;
      this.stats.capsOrShelves++;
    }
  }

  // ===========================================================================
  // 2. GOLDEN CHANTERELLE (Cantharellus cibarius)
  // ===========================================================================

  private buildChanterelle(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const capSegs = tier >= 4 ? 112 : tier >= 3 ? 80 : tier === 2 ? 52 : 32;
    const capRings = tier >= 4 ? 34 : tier >= 3 ? 24 : tier === 2 ? 16 : 10;
    const underRings = Math.max(3, Math.round(capRings * 0.5));
    const bodies = Math.max(1, Math.round(p.colonyCount));
    const ridgeCount = Math.max(20, Math.round((18 + 26 * p.gillDensity) * (tier >= 3 ? 1.4 : 0.8)));
    const style: EmitStyle = { roughness: 0.42, translucency: 0.46, detail: 0.6 };

    for (let i = 0; i < bodies; i++) {
      const ang = i * GOLDEN_ANGLE + 2.1;
      const clumpR = p.colonyHeight * p.canopySpread * 0.55 * Math.sqrt(i / Math.max(1, bodies - 1));
      const s = this.surfaceAt(Math.cos(ang) * clumpR, Math.sin(ang) * clumpR);
      const h = p.colonyHeight * (i === 0 ? 1 : this.rng.range(0.55, 0.9));
      const capR = Math.max(0.01, h * p.capDiameter * 0.52);
      const stemR = Math.max(0.0018, h * p.stipeGirth);
      const top = add(s.pos, v3(this.rng.range(-0.03, 0.03) * h, h * 0.9, this.rng.range(-0.03, 0.03) * h));

      this.emitStipe(
        stipeMesh,
        s.pos,
        top,
        stemR * 1.35,
        stemR * 1.5,
        (u) => mixRgb(pal.stem, pal.cap, 0.15 + 0.5 * u),
        { ...style, roughness: 0.55 },
        tier >= 3 ? 14 : 9,
        capR * 0.04,
        0.2,
      );

      const capH = Math.max(0.003, capR * (0.22 + 0.4 * p.capThickness));
      const spec: PileusSpec = {
        cx: top.x,
        cz: top.z,
        rimY: top.y - capH * 0.2,
        radius: capR,
        height: capH,
        underRise: -capR * 0.78,
        innerR: stemR * 1.35,
        marginWave: p.marginWave,
        lobes: 6,
        phase: this.rng.range(0, TAU),
        pitDepth: 0,
        pitCols: 1,
        pitRows: 1,
      };
      this.emitPileus(
        capMesh,
        spec,
        capSegs,
        capRings,
        underRings,
        (th, t) => {
          const gloss = 0.5 + 0.5 * Math.sin(th * 23 + t * 4.2);
          let col = mixRgb(pal.cap, pal.gill, 0.18 + 0.35 * gloss);
          col = mixRgb(col, pal.ornament, smoothstep(0.9, 1, 1 - t) * 0.4);
          return col;
        },
        (th, u) => mixRgb(pal.cap, pal.gill, 0.35 + 0.4 * u),
        style,
      );

      // Blunt forked ridges decurrent on the funnel underside.
      for (let g = 0; g < ridgeCount; g++) {
        const th = (g / ridgeCount) * TAU;
        const main = g % 2 === 0;
        const cols = tier >= 3 ? 4 : 3;
        const rowA: number[] = [];
        const rowB: number[] = [];
        for (let c = 0; c <= cols; c++) {
          const u = lerp1(main ? 0.9 : 0.55, 0.06, c / cols);
          const pt = this.pileusUnderAt(spec, th + (1 - u) * 0.05, u);
          const thick = capR * 0.022 * Math.sin((c / cols) * Math.PI);
          const lo = v3(pt.x, pt.y - capR * 0.028 - thick, pt.z);
          const col = mixRgb(pal.gill, pal.ornament, 0.18 + 0.4 * (c / cols));
          rowA.push(this.addV(gillMesh, pt, v3(-Math.sin(th), 0, Math.cos(th)), col, { ...style, anatomy: 4 }, u));
          rowB.push(this.addV(gillMesh, lo, v3(-Math.sin(th), 0, Math.cos(th)), mixRgb(col, pal.cap, 0.3), { ...style, anatomy: 4 }, u));
        }
        for (let c = 0; c < cols; c++) gillMesh.addQuad(rowA[c], rowA[c + 1], rowB[c + 1], rowB[c]);
        this.stats.gillsOrTeeth++;
      }

      // Waxy bloom blotches on the pileus.
      const bloom = Math.round(6 + 8 * p.ornamentDensity);
      for (let w = 0; w < bloom; w++) {
        const t = this.rng.range(0.1, 0.8);
        const th = this.rng.range(0, TAU);
        const pt = this.pileusTopAt(spec, th, t);
        const n = this.pileusNormalAt(spec, th, t);
        this.emitDome(
          ornamentMesh,
          addScaled(pt, n, capR * 0.002),
          n,
          capR * 0.06,
          capR * 0.005,
          6,
          2,
          () => pal.ornament,
          { ...style, roughness: 0.5, anatomy: 5 },
        );
        this.stats.sporesOrOrnaments++;
      }

      this.stats.fruitingBodies++;
      this.stats.capsOrShelves++;
    }
  }

  // ===========================================================================
  // 3. HONEYCOMB MOREL (Morchella esculenta)
  // ===========================================================================

  private buildMorel(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const capSegs = tier >= 4 ? 144 : tier >= 3 ? 104 : tier === 2 ? 68 : 40;
    const capRings = tier >= 4 ? 84 : tier >= 3 ? 58 : tier === 2 ? 36 : 20;
    const underRings = Math.max(3, Math.round(capRings * 0.3));
    const bodies = Math.max(1, Math.round(p.colonyCount));
    const pitCols = Math.max(10, Math.round((14 + 8 * p.gillDensity) * (tier >= 3 ? 1.5 : 1)));
    const pitRows = Math.max(6, Math.round((8 + 6 * p.gillDensity) * (tier >= 3 ? 1.5 : 1)));
    const style: EmitStyle = { roughness: 0.66, translucency: 0.24, detail: 0.55 };

    for (let i = 0; i < bodies; i++) {
      const ang = i * GOLDEN_ANGLE + 4.2;
      const clumpR = p.colonyHeight * p.canopySpread * 0.35 * Math.sqrt(i / Math.max(1, bodies - 1));
      const s = this.surfaceAt(Math.cos(ang) * clumpR, Math.sin(ang) * clumpR);
      const h = p.colonyHeight * (i === 0 ? 1 : this.rng.range(0.55, 0.86));
      const capR = Math.max(0.009, h * p.capDiameter * 0.5);
      const stemR = Math.max(0.0022, h * p.stipeGirth);
      const stipeH = h * 0.42;
      const top = add(s.pos, v3(0, stipeH, 0));

      this.emitStipe(
        stipeMesh,
        s.pos,
        top,
        stemR * 1.45,
        stemR * 1.1,
        (u) => mixRgb(pal.stem, pal.gill, 0.12 + 0.3 * u),
        { ...style, roughness: 0.74 },
        tier >= 3 ? 14 : 9,
        capR * 0.04,
        0.5,
      );

      const capH = capR * 2.05;
      const spec: PileusSpec = {
        cx: top.x,
        cz: top.z,
        rimY: top.y - capR * 0.08,
        radius: capR,
        height: capH,
        underRise: capR * 0.16,
        innerR: stemR * 1.02,
        marginWave: p.marginWave * 0.6,
        lobes: 5,
        phase: this.rng.range(0, TAU),
        pitDepth: capR * (0.10 + 0.16 * p.ornamentDensity),
        pitCols,
        pitRows,
      };
      this.emitPileus(
        capMesh,
        spec,
        capSegs,
        capRings,
        underRings,
        (th, t, pit) => {
          const ridge = 1 - pit;
          let col = mixRgb(pal.cap, pal.ornament, 0.22 * ridge + 0.1);
          col = mixRgb(col, mixRgb(pal.gill, pal.cap, 0.25), pit * 0.72);
          col = mixRgb(col, pal.ornament, smoothstep(0.92, 1, 1 - t) * 0.3);
          return col;
        },
        (th) => mixRgb(pal.gill, pal.stem, 0.4),
        style,
      );

      // Spore dust gathered in the alveoli floors.
      const dust = Math.round(18 + 22 * p.ornamentDensity);
      for (let w = 0; w < dust; w++) {
        const t = this.rng.range(0.08, 0.94);
        const th = this.rng.range(0, TAU);
        const pt = this.pileusTopAt(spec, th, t);
        const n = this.pileusNormalAt(spec, th, t);
        this.emitDome(
          ornamentMesh,
          addScaled(pt, n, -capR * 0.012),
          n,
          capR * 0.012,
          capR * 0.003,
          5,
          2,
          () => pal.ornament,
          { ...style, roughness: 0.8, anatomy: 5 },
        );
        this.stats.sporesOrOrnaments++;
      }

      this.stats.gillsOrTeeth += Math.round(pitCols * pitRows * 0.8);
      this.stats.fruitingBodies++;
      this.stats.capsOrShelves++;
    }
  }

  // ===========================================================================
  // 4. PEARL OYSTER SHELF (Pleurotus ostreatus)
  // ===========================================================================

  private buildOysterShelf(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const shelves = Math.max(2, Math.round(p.colonyCount));
    const style: EmitStyle = { roughness: 0.4, translucency: 0.35, detail: 0.55 };
    const logR = H * 0.12;
    const gy = this.groundOrigin.y;

    // Mossy bark boss the colony is clamped onto.
    this.emitLathe(
      baseMesh,
      0,
      0,
      gy,
      H * 0.9,
      (t) => ({ r: logR * (1.25 - 0.25 * t) * (1 + 0.14 * Math.sin(t * 9.2)), y: t }),
      tier >= 3 ? 30 : 18,
      9,
      (t, th) => mixRgb(pal.mycelium, mixRgb(pal.stem, pal.gill, 0.3), 0.2 + 0.4 * (0.5 + 0.5 * Math.sin(th * 7 + t * 6))),
      { ...style, roughness: 0.88, translucency: 0.06, anatomy: 1 },
      (th, t) => 1 + 0.08 * Math.sin(th * 5 + 1.1) * (1 - t) + 0.05 * Math.sin(th * 11),
    );
    this.stats.fruitingBodies++;

    for (let i = 0; i < shelves; i++) {
      const fi = shelves > 1 ? i / (shelves - 1) : 0.5;
      const y = gy + H * (0.22 + 0.7 * fi) + this.rng.range(-0.02, 0.02) * H;
      const yaw = this.rng.range(0, TAU);
      const ox = Math.cos(yaw) * logR * 0.94;
      const oz = Math.sin(yaw) * logR * 0.94;
      const len = H * this.rng.range(0.55, 0.92) * (1 - 0.18 * fi);
      const gills = Math.max(24, Math.round((26 + 30 * p.gillDensity) * (tier >= 3 ? 1.4 : 0.8)));

      this.emitShelf(
        capMesh,
        v3(ox, y, oz),
        {
          yaw,
          length: len,
          spread: 1.15 * p.canopySpread,
          lift: H * 0.035,
          droop: len * 0.22,
          thickness: H * 0.02,
          marginWave: p.marginWave,
          colorTop: (s, t) => {
            const streak = 0.5 + 0.5 * Math.sin(s * 26 + t * 3.4);
            let col = mixRgb(pal.cap, pal.gill, 0.16 + 0.4 * streak * (1 - t));
            col = mixRgb(col, pal.ornament, smoothstep(0.86, 1, t) * 0.5);
            return col;
          },
          colorBottom: (s, t) => mixRgb(pal.gill, pal.cap, 0.2 + 0.25 * t),
          roughness: 0.38,
          translucency: 0.4,
          gill: {
            count: gills,
            depth: len * 0.055,
            color: (s, t) => mixRgb(pal.gill, pal.ornament, 0.2 + 0.35 * (1 - Math.abs(s)) * (1 - t)),
          },
        },
        tier >= 3 ? 34 : 22,
        tier >= 3 ? 14 : 9,
        style,
      );
      this.stats.gillsOrTeeth += gills;
      this.stats.capsOrShelves++;
      this.stats.sporesOrOrnaments++;

      // A few pearl bloom flecks on the pileus.
      if (tier >= 2 && i % 2 === 0) {
        for (let w = 0; w < 8; w++) {
          this.stats.sporesOrOrnaments++;
        }
      }
    }

    // Short lateral stipe bosses at the attachment.
    for (let i = 0; i < shelves; i += 2) {
      const yaw = (i / shelves) * TAU;
      const ox = Math.cos(yaw) * logR * 0.7;
      const oz = Math.sin(yaw) * logR * 0.7;
      this.emitStipe(
        stipeMesh,
        v3(ox, gy + H * (0.24 + 0.7 * (i / Math.max(1, shelves - 1))), oz),
        v3(ox * 1.5, gy + H * (0.26 + 0.7 * (i / Math.max(1, shelves - 1))), oz * 1.5),
        H * 0.03,
        H * 0.018,
        (u) => mixRgb(pal.stem, pal.cap, 0.2 + 0.3 * u),
        { ...style, roughness: 0.6 },
        8,
        0,
      );
    }
  }

  // ===========================================================================
  // 5. LION'S MANE ICICLE FUNGUS (Hericium erinaceus)
  // ===========================================================================

  private buildLionsMane(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const style: EmitStyle = { roughness: 0.6, translucency: 0.3, detail: 0.5 };
    const gy = this.groundOrigin.y;
    const massY = gy + H * 0.6;
    const massR = H * 0.36 * p.canopySpread;

    // Sessile branched base lobe.
    this.emitBlob(
      baseMesh,
      v3(0, gy + H * 0.14, 0),
      v3(H * 0.2 * p.canopySpread, H * 0.14, H * 0.2 * p.canopySpread),
      tier >= 3 ? 12 : 8,
      tier >= 3 ? 20 : 12,
      (v, th) => mixRgb(pal.mycelium, pal.stem, 0.25 + 0.35 * v + 0.1 * Math.sin(th * 6)),
      { ...style, roughness: 0.8, anatomy: 1 },
    );
    this.emitStipe(
      stipeMesh,
      v3(0, gy + H * 0.1, 0),
      v3(0, massY, 0),
      H * 0.14,
      H * 0.22,
      (u) => mixRgb(pal.stem, pal.cap, 0.25 + 0.4 * u),
      { ...style, roughness: 0.62 },
      tier >= 3 ? 18 : 12,
      H * 0.02,
      0.2,
    );

    // Rounded ivory fruiting mass with a gentle lobed surface.
    this.emitBlob(
      capMesh,
      v3(0, massY, 0),
      v3(massR, H * 0.34, massR * 0.94),
      tier >= 4 ? 34 : tier >= 3 ? 24 : 14,
      tier >= 4 ? 56 : tier >= 3 ? 38 : 22,
      (v, th) => {
        const lobe = 0.5 + 0.5 * Math.sin(th * 5 + v * 8);
        return mixRgb(pal.cap, mixRgb(pal.cap, pal.gill, 0.4), 0.2 + 0.35 * lobe + 0.2 * v);
      },
      { ...style, roughness: 0.52, translucency: 0.34 },
      (th, v) => (Math.sin(th * 6 + v * 9) * 0.5 + Math.sin(th * 13 - v * 5) * 0.5) * massR * 0.045,
    );
    this.stats.fruitingBodies++;
    this.stats.capsOrShelves++;

    // Cascading icicle teeth over the lower hemisphere.
    const teeth = Math.max(110, Math.round((110 + 120 * p.ornamentDensity) * (tier >= 3 ? 1.7 : tier === 2 ? 1.2 : 0.75)));
    for (let k = 0; k < teeth; k++) {
      const v = 0.32 + 0.66 * Math.sqrt((k + 0.5) / teeth);
      const th = k * GOLDEN_ANGLE + 0.4;
      const phi = v * Math.PI;
      const n = normalize(v3(Math.cos(th) * Math.sin(phi), Math.cos(phi), Math.sin(th) * Math.sin(phi) * 0.94));
      const anchor = v3(n.x * massR * 0.96, massY + n.y * H * 0.32, n.z * massR * 0.9);
      const down = normalize(v3(n.x * 0.55, -1, n.z * 0.55));
      const len = H * this.rng.range(0.18, 0.34) * (0.45 + 0.55 * v);
      const rad = H * this.rng.range(0.008, 0.016) * (0.8 + 0.4 * p.ornamentDensity);
      this.emitSpike(
        gillMesh,
        anchor,
        down,
        len,
        Math.max(0.0012, rad),
        4,
        (u) => mixRgb(pal.gill, pal.ornament, u),
        { ...style, roughness: 0.62, translucency: 0.4, anatomy: 4 },
        0.35,
      );
      this.stats.gillsOrTeeth++;
    }

    // Frosting granules on the upper mass.
    for (let k = 0; k < 26; k++) {
      const phi = this.rng.range(0.1, 0.55);
      const th = this.rng.range(0, TAU);
      const n = normalize(v3(Math.cos(th) * Math.sin(phi), Math.cos(phi), Math.sin(th) * Math.sin(phi)));
      this.emitDome(
        ornamentMesh,
        add(v3(0, massY, 0), v3(n.x * massR, n.y * H * 0.33, n.z * massR * 0.94)),
        n,
        H * 0.012,
        H * 0.004,
        5,
        2,
        () => pal.ornament,
        { ...style, anatomy: 5 },
      );
      this.stats.sporesOrOrnaments++;
    }
  }

  // ===========================================================================
  // 6. TURKEY TAIL BRACKET (Trametes versicolor)
  // ===========================================================================

  private buildTurkeyTail(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const logLen = H * 2.2 * p.canopySpread;
    const logR = H * 0.24;
    const gy = this.groundOrigin.y;
    const style: EmitStyle = { roughness: 0.5, translucency: 0.22, detail: 0.55 };
    const rust = mixRgb(pal.cap, { r: 0.24, g: 0.09, b: 0.03 }, 0.4);
    const cream = mixRgb(pal.gill, pal.ornament, 0.3);
    const verdigris = mixRgb(pal.ornament, pal.gill, 0.45);
    const inkBrown = mixRgb(pal.stem, { r: 0.05, g: 0.02, b: 0.01 }, 0.45);

    // Fallen log the brackets encrust.
    const pts: V3[] = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6;
      pts.push(v3(lerp1(-logLen * 0.5, logLen * 0.5, u), gy + H * 0.3 + Math.sin(u * Math.PI) * H * 0.05, Math.sin(u * 4.5) * H * 0.04));
    }
    this.emitTube(
      baseMesh,
      pts,
      (u) => logR * (0.85 + 0.2 * Math.sin(u * 8.2)),
      tier >= 3 ? 22 : 14,
      (u) => mixRgb(pal.mycelium, inkBrown, 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(u * 21))),
      { ...style, roughness: 0.9, translucency: 0.05, anatomy: 1 },
    );
    this.stats.fruitingBodies++;

    const shelves = Math.max(3, Math.round(p.colonyCount));
    const gills = Math.max(14, Math.round(10 + 16 * p.gillDensity));
    for (let i = 0; i < shelves; i++) {
      const fi = (i + 0.5) / shelves;
      const alongX = lerp1(-logLen * 0.42, logLen * 0.42, fi);
      // Brackets fan out sideways from the log axis, alternating flanks and
      // stepping up the trunk so each conk reads as a separate tiered shelf.
      const side = i % 2 === 0 ? 1 : -1;
      const yaw = side * Math.PI * 0.5 + this.rng.range(-0.38, 0.38);
      const tierY = H * (0.14 + 0.52 * ((i * 0.37) % 1));
      const oy = gy + H * 0.22 + tierY + this.rng.range(-0.02, 0.02) * H;
      const ox = alongX + Math.cos(yaw) * logR * 0.55;
      const oz = Math.sin(yaw) * logR * 0.55;
      const len = H * this.rng.range(0.34, 0.62) * p.canopySpread;
      const zones = 7;

      this.emitShelf(
        capMesh,
        v3(ox, oy, oz),
        {
          yaw,
          length: len,
          spread: 1.05,
          lift: H * 0.06,
          droop: len * 0.14,
          thickness: H * 0.016,
          marginWave: p.marginWave * 1.25,
          colorTop: (s, t) => {
            const band = 0.5 + 0.5 * Math.sin(t * zones * TAU * 0.72 + s * 2.4 + this.fbm(s * 3, t * 5, 0.2, 31, 2) * 2.2);
            const band2 = 0.5 + 0.5 * Math.sin(t * zones * TAU * 1.31 - s * 1.7);
            let col = mixRgb(rust, cream, smoothstep(0.2, 0.9, band));
            col = mixRgb(col, verdigris, smoothstep(0.55, 1, band2) * 0.5);
            col = mixRgb(col, inkBrown, smoothstep(0.72, 1, t) * 0.55);
            col = mixRgb(col, cream, smoothstep(0.9, 1, 1 - t) * 0.5);
            return col;
          },
          colorBottom: (s, t) => mixRgb(pal.gill, cream, 0.4 + 0.3 * (1 - t)),
          roughness: 0.62,
          translucency: 0.18,
          gill: {
            count: gills,
            depth: len * 0.012,
            color: (s, t) => mixRgb(pal.gill, cream, 0.35 + 0.2 * Math.sin(s * 18)),
          },
        },
        tier >= 3 ? 40 : 24,
        tier >= 3 ? 16 : 10,
        style,
      );
      this.stats.capsOrShelves++;
      this.stats.gillsOrTeeth += gills + zones;
      this.stats.sporesOrOrnaments += zones;
    }

    // Velvet zone flecks & pore mouths on the undersides.
    for (let i = 0; i < 26; i++) {
      const yaw = this.rng.range(0, TAU);
      const rr = H * this.rng.range(0.1, 0.6);
      const pt = v3(Math.cos(yaw) * rr, gy + H * this.rng.range(0.24, 0.9), Math.sin(yaw) * rr);
      this.emitDome(
        ornamentMesh,
        pt,
        v3(0, 1, 0),
        H * 0.013,
        H * 0.004,
        5,
        2,
        () => mixRgb(pal.ornament, cream, 0.4),
        { ...style, anatomy: 5 },
      );
      this.stats.sporesOrOrnaments++;
    }
  }

  // ===========================================================================
  // 7. SHAGGY MANE INKCAP (Coprinus comatus)
  // ===========================================================================

  private buildShaggyInkcap(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const capSegs = tier >= 4 ? 112 : tier >= 3 ? 80 : tier === 2 ? 52 : 32;
    const capRings = tier >= 4 ? 54 : tier >= 3 ? 38 : tier === 2 ? 24 : 14;
    const underRings = Math.max(3, Math.round(capRings * 0.38));
    const bodies = Math.max(1, Math.round(p.colonyCount));
    const gillCount = Math.max(26, Math.round((22 + 22 * p.gillDensity) * (tier >= 3 ? 1.5 : 0.8)));
    const scaleCount = Math.max(24, Math.round((26 + 34 * p.ornamentDensity) * (tier >= 3 ? 1.4 : 0.8)));
    const style: EmitStyle = { roughness: 0.62, translucency: 0.24, detail: 0.55 };
    const ink = { r: 0.018, g: 0.016, b: 0.014 };

    for (let i = 0; i < bodies; i++) {
      const ang = i * GOLDEN_ANGLE + 1.4;
      const clumpR = p.colonyHeight * p.canopySpread * 0.4 * Math.sqrt(i / Math.max(1, bodies - 1));
      const s = this.surfaceAt(Math.cos(ang) * clumpR, Math.sin(ang) * clumpR);
      const h = p.colonyHeight * (i === 0 ? 1 : this.rng.range(0.55, 0.88));
      const capR = Math.max(0.007, h * p.capDiameter * 0.5);
      const stemR = Math.max(0.0016, h * p.stipeGirth);
      const stipeTop = add(s.pos, v3(0, h * 0.66, 0));
      const top = add(s.pos, v3(0, h * 0.6, 0));

      this.emitStipe(
        stipeMesh,
        s.pos,
        stipeTop,
        stemR * 1.3,
        stemR * 0.95,
        (u) => mixRgb(pal.stem, pal.gill, 0.08 + 0.2 * u),
        { ...style, roughness: 0.7 },
        tier >= 3 ? 12 : 8,
        capR * 0.045,
      );
      this.emitAnnulus(
        stipeMesh,
        lerp1(s.pos.x, stipeTop.x, 0.62),
        lerp1(s.pos.z, stipeTop.z, 0.62),
        lerp1(s.pos.y, stipeTop.y, 0.62),
        stemR * 1.05,
        stemR * 2.1,
        tier >= 3 ? 16 : 10,
        (th, t) => mixRgb(pal.stem, pal.cap, 0.4 * t),
        { ...style, roughness: 0.72, translucency: 0.18 },
        capR * 0.02,
        0.1,
      );

      const capH = Math.max(0.006, capR * (1.0 + 1.15 * p.capThickness));
      const spec: PileusSpec = {
        cx: top.x,
        cz: top.z,
        rimY: top.y,
        radius: capR,
        height: capH,
        underRise: capR * 0.5,
        innerR: stemR * 1.06,
        marginWave: p.marginWave,
        lobes: 11,
        phase: this.rng.range(0, TAU),
        pitDepth: 0,
        pitCols: 1,
        pitRows: 1,
      };
      this.emitPileus(
        capMesh,
        spec,
        capSegs,
        capRings,
        underRings,
        (th, t) => {
          const shag = 0.5 + 0.5 * Math.sin(th * 31 + t * 7.3);
          let col = mixRgb(pal.cap, pal.ornament, 0.2 + 0.5 * shag);
          col = mixRgb(col, ink, smoothstep(0.0, 0.16, 1 - t) * 0.55);
          col = mixRgb(col, pal.ornament, smoothstep(0.72, 1, t) * 0.3);
          return col;
        },
        (th, u) => mixRgb(pal.gill, ink, 0.35 + 0.5 * u),
        style,
      );

      // Deliquescing ink lamellae, blackening toward the margin.
      const depth = capR * 0.16;
      for (let g = 0; g < gillCount; g++) {
        const th = (g / gillCount) * TAU + i * 0.27;
        const long = g % 2 === 0;
        const u0 = long ? 0.12 : 0.42;
        const cols = tier >= 3 ? 5 : 3;
        const topRow: number[] = [];
        const lowRow: number[] = [];
        for (let c = 0; c <= cols; c++) {
          const u = lerp1(u0, 0.99, c / cols);
          const pt = this.pileusUnderAt(spec, th, u);
          const drop = depth * (0.35 + 0.65 * (c / cols)) * (long ? 1 : 0.6);
          const lo = v3(pt.x, pt.y - drop, pt.z);
          const col = mixRgb(pal.gill, ink, smoothstep(0.35, 1, c / cols) * 0.9);
          topRow.push(this.addV(gillMesh, pt, v3(-Math.sin(th), 0, Math.cos(th)), col, { ...style, roughness: 0.6, anatomy: 4 }, u));
          lowRow.push(this.addV(gillMesh, lo, v3(-Math.sin(th), 0, Math.cos(th)), mixRgb(col, ink, 0.5), { ...style, roughness: 0.6, anatomy: 4 }, u));
        }
        for (let c = 0; c < cols; c++) gillMesh.addQuad(topRow[c], topRow[c + 1], lowRow[c + 1], lowRow[c]);
        this.stats.gillsOrTeeth++;
      }

      // Recurved shaggy scales peeling up the bell.
      for (let k = 0; k < scaleCount; k++) {
        const t = 0.16 + 0.82 * ((k + 0.5) / scaleCount);
        const th = k * GOLDEN_ANGLE * 1.7 + i;
        const pt = this.pileusTopAt(spec, th, t);
        const n = this.pileusNormalAt(spec, th, t);
        const upDir = normalize(add(scale(n, 0.7), v3(0, 0.85, 0)));
        const len = capR * this.rng.range(0.16, 0.3) * (1 - 0.25 * t);
        this.emitSpike(
          ornamentMesh,
          addScaled(pt, n, capR * 0.004),
          upDir,
          len,
          capR * this.rng.range(0.028, 0.05),
          4,
          (u) => mixRgb(pal.ornament, pal.cap, 0.15 + 0.55 * u),
          { ...style, roughness: 0.66, anatomy: 5 },
          0.4,
        );
        this.stats.sporesOrOrnaments++;
      }

      this.stats.fruitingBodies++;
      this.stats.capsOrShelves++;
    }
  }

  // ===========================================================================
  // 8. BIOLUMINESCENT GHOST FUNGUS (Omphalotus nidiformis)
  // ===========================================================================

  private buildGhostFungus(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const capSegs = tier >= 4 ? 92 : tier >= 3 ? 66 : tier === 2 ? 44 : 28;
    const capRings = tier >= 4 ? 26 : tier >= 3 ? 18 : tier === 2 ? 12 : 8;
    const underRings = 4;
    const crowns = Math.max(3, Math.round(p.colonyCount));
    const gy = this.groundOrigin.y;
    const glowStyle: EmitStyle = { roughness: 0.36, translucency: 0.9, detail: 0.7 };
    const gillsPer = Math.max(26, Math.round((20 + 22 * p.gillDensity) * (tier >= 3 ? 1.5 : 0.85)));

    // Central luminous stipe.
    this.emitStipe(
      stipeMesh,
      v3(0, gy, 0),
      v3(0, gy + H * 0.96, 0),
      H * 0.035,
      H * 0.022,
      (u) => mixRgb(pal.stem, pal.gill, 0.25 + 0.5 * u),
      { ...glowStyle, roughness: 0.44 },
      tier >= 3 ? 14 : 9,
      H * 0.03,
    );

    for (let i = 0; i < crowns; i++) {
      const fi = crowns > 1 ? i / (crowns - 1) : 0;
      const yaw = i * GOLDEN_ANGLE;
      const rr = H * 0.16 * Math.sqrt(fi) * p.canopySpread;
      const y = gy + H * (0.42 + 0.5 * fi);
      const cx = Math.cos(yaw) * rr;
      const cz = Math.sin(yaw) * rr;
      const capR = H * this.rng.range(0.26, 0.38) * p.capDiameter * 0.7;
      const capH = capR * (0.2 + 0.3 * p.capThickness);
      const spec: PileusSpec = {
        cx,
        cz,
        rimY: y,
        radius: capR,
        height: capH,
        underRise: -capR * 0.4,
        innerR: capR * 0.24,
        marginWave: p.marginWave,
        lobes: 7,
        phase: this.rng.range(0, TAU),
        pitDepth: 0,
        pitCols: 1,
        pitRows: 1,
      };
      this.emitPileus(
        capMesh,
        spec,
        capSegs,
        capRings,
        underRings,
        (th, t) => {
          const vein = 0.5 + 0.5 * Math.sin(th * 13 + t * 5.2);
          let col = mixRgb(pal.cap, pal.gill, 0.1 + 0.35 * vein * (1 - t));
          col = mixRgb(col, pal.ornament, smoothstep(0.88, 1, 1 - t) * 0.65);
          return col;
        },
        (th, u) => mixRgb(pal.gill, pal.ornament, 0.25 + 0.4 * u),
        glowStyle,
      );

      for (let g = 0; g < gillsPer; g++) {
        const th = (g / gillsPer) * TAU + i;
        const cols = 4;
        const topRow: number[] = [];
        const lowRow: number[] = [];
        for (let c = 0; c <= cols; c++) {
          const u = lerp1(0.24, 0.985, c / cols);
          const pt = this.pileusUnderAt(spec, th, u);
          const drop = capR * 0.075 * Math.sin((c / cols) * Math.PI * 0.9);
          const lo = v3(pt.x, pt.y - drop, pt.z);
          const col = mixRgb(pal.gill, pal.ornament, 0.35 + 0.45 * (1 - c / cols));
          topRow.push(this.addV(gillMesh, pt, v3(-Math.sin(th), 0, Math.cos(th)), col, { ...glowStyle, roughness: 0.3, anatomy: 4 }, u));
          lowRow.push(this.addV(gillMesh, lo, v3(-Math.sin(th), 0, Math.cos(th)), mixRgb(col, pal.ornament, 0.5), { ...glowStyle, roughness: 0.3, anatomy: 4 }, u));
        }
        for (let c = 0; c < cols; c++) gillMesh.addQuad(topRow[c], topRow[c + 1], lowRow[c + 1], lowRow[c]);
        this.stats.gillsOrTeeth++;
      }

      // Phosphorescent margin beads.
      const beads = Math.max(10, Math.round(14 + 10 * p.sporeGlow));
      for (let b = 0; b < beads; b++) {
        const th = (b / beads) * TAU;
        const pt = this.pileusTopAt(spec, th, 0.02);
        this.emitDome(
          ornamentMesh,
          addScaled(pt, v3(0, 0.01, 0), capR * 0.006),
          v3(0, 1, 0),
          capR * 0.022,
          capR * 0.012,
          6,
          3,
          () => pal.ornament,
          { ...glowStyle, roughness: 0.22, translucency: 1.0, anatomy: 5 },
        );
        this.stats.sporesOrOrnaments++;
      }

      this.stats.fruitingBodies++;
      this.stats.capsOrShelves++;
    }

    // Luminous rhizomorph fans on the litter.
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      const r0 = H * 0.06;
      const r1 = H * (0.3 + 0.22 * this.rng.next());
      const y0 = this.surfaceAt(Math.cos(a) * r0, Math.sin(a) * r0).pos.y + H * 0.004;
      const y1 = this.surfaceAt(Math.cos(a) * r1, Math.sin(a) * r1).pos.y + H * 0.004;
      this.emitTube(
        baseMesh,
        [v3(Math.cos(a) * r0, y0, Math.sin(a) * r0), v3(Math.cos(a) * (r0 + r1) * 0.5, (y0 + y1) * 0.5 + H * 0.01, Math.sin(a) * (r0 + r1) * 0.5), v3(Math.cos(a) * r1, y1, Math.sin(a) * r1)],
        (u) => H * 0.012 * (1 - u * 0.8),
        4,
        () => mixRgb(pal.mycelium, pal.gill, 0.5),
        { ...glowStyle, anatomy: 1 },
      );
    }
  }

  // ===========================================================================
  // 9. LACQUERED REISHI CONK (Ganoderma lucidum)
  // ===========================================================================

  private buildReishi(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const lacquer: EmitStyle = { roughness: 0.2, translucency: 0.14, detail: 0.7 };
    const conks = Math.max(2, Math.round(p.colonyCount * 0.6));
    const gy = this.groundOrigin.y;

    // Root-buttress mycelial flare.
    this.emitLathe(
      baseMesh,
      0,
      0,
      gy,
      H * 0.28,
      (t) => ({ r: H * (0.1 + 0.5 * Math.pow(t, 1.7)), y: t * 0.9 }),
      tier >= 3 ? 26 : 16,
      6,
      (t, th) => mixRgb(pal.mycelium, pal.stem, 0.3 + 0.4 * t),
      { roughness: 0.86, translucency: 0.06, anatomy: 1 },
      (th) => 1 + 0.1 * Math.sin(th * 6 + 0.4),
    );
    this.stats.fruitingBodies++;

    for (let i = 0; i < conks; i++) {
      const fi = conks > 1 ? i / (conks - 1) : 0;
      const yaw = i * 2.3 + 0.6;
      const basePt = v3(Math.cos(yaw) * H * 0.09, gy + H * (0.3 + 0.34 * fi), Math.sin(yaw) * H * 0.09);
      const outYaw = yaw;
      const len = H * this.rng.range(0.62, 0.88) * (1 - 0.2 * fi) * p.canopySpread;
      const shelfY = basePt.y + H * 0.16;

      this.emitStipe(
        stipeMesh,
        basePt,
        v3(basePt.x + Math.cos(outYaw) * H * 0.1, shelfY, basePt.z + Math.sin(outYaw) * H * 0.1),
        H * 0.06,
        H * 0.045,
        (u) => mixRgb(pal.stem, pal.cap, 0.2 + 0.45 * u),
        { ...lacquer, roughness: 0.26 },
        tier >= 3 ? 14 : 9,
        0,
      );

      this.emitShelf(
        capMesh,
        v3(basePt.x, shelfY, basePt.z),
        {
          yaw: outYaw,
          length: len,
          spread: 1.12,
          lift: H * 0.05,
          droop: len * 0.07,
          thickness: H * 0.1,
          marginWave: p.marginWave,
          colorTop: (s, t) => {
            const growth = 0.5 + 0.5 * Math.sin(t * 26 + s * 1.2 + this.fbm(s * 2, t * 4, 0.6, 61, 2) * 2.6);
            let col = mixRgb(pal.cap, pal.stem, 0.15 + 0.3 * growth);
            col = mixRgb(col, pal.ornament, smoothstep(0.55, 1, growth) * 0.32);
            col = mixRgb(col, pal.ornament, smoothstep(0.9, 1, 1 - t) * 0.75);
            return col;
          },
          colorBottom: (s, t) => mixRgb(pal.gill, pal.ornament, 0.3 + 0.35 * (1 - t)),
          roughness: 0.22,
          translucency: 0.16,
          gill: {
            count: Math.max(20, Math.round(22 + 26 * p.gillDensity)),
            depth: len * 0.008,
            color: () => mixRgb(pal.gill, pal.ornament, 0.4),
          },
        },
        tier >= 3 ? 46 : 26,
        tier >= 3 ? 18 : 10,
        lacquer,
      );
      this.stats.capsOrShelves++;
      this.stats.gillsOrTeeth += 26;
      this.stats.sporesOrOrnaments += 12;
    }

    // Lacquer highlights & spore dust along the conk rims.
    for (let k = 0; k < 18; k++) {
      const a = this.rng.range(0, TAU);
      const rr = H * this.rng.range(0.2, 0.8);
      this.emitDome(
        ornamentMesh,
        v3(Math.cos(a) * rr, gy + H * this.rng.range(0.42, 0.86), Math.sin(a) * rr),
        v3(0, 1, 0),
        H * 0.018,
        H * 0.006,
        5,
        2,
        () => pal.ornament,
        { ...lacquer, translucency: 0.3, anatomy: 5 },
      );
      this.stats.sporesOrOrnaments++;
    }
  }

  // ===========================================================================
  // 10. GOLDEN CORAL FUNGUS (Ramaria aurea)
  // ===========================================================================

  private buildCoralFungus(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const trunks = Math.max(2, Math.round(p.colonyCount));
    const depth = clamp(Math.round(p.branchOrder), 1, 4);
    const style: EmitStyle = { roughness: 0.5, translucency: 0.42, detail: 0.55 };

    for (let i = 0; i < trunks; i++) {
      const a = i * GOLDEN_ANGLE;
      const rr = H * p.canopySpread * 0.2 * Math.sqrt(i / Math.max(1, trunks - 1));
      const s = this.surfaceAt(Math.cos(a) * rr, Math.sin(a) * rr);
      const trunkH = H * this.rng.range(0.26, 0.4);
      this.emitBranchTree(
        stipeMesh,
        s.pos,
        normalize(v3(Math.cos(a) * 0.18, 1, Math.sin(a) * 0.18)),
        trunkH,
        H * 0.045,
        0,
        depth,
        (u, d) => {
          if (d >= depth) return mixRgb(pal.ornament, pal.gill, 0.3);
          return mixRgb(pal.stem, pal.cap, 0.15 + 0.55 * u + 0.1 * d);
        },
        style,
        tier >= 3 ? 8 : 6,
        24,
      );
    }

    // Saffron mycelial mat.
    this.emitCrustPatch(
      baseMesh,
      H * 0.8 * p.canopySpread,
      H * 0.8 * p.canopySpread,
      tier >= 3 ? 20 : 12,
      tier >= 3 ? 20 : 12,
      (x, z, crack) => H * 0.01 * (1 - crack) + H * 0.004,
      (x, z, crack) => mixRgb(pal.mycelium, pal.ornament, 0.2 + 0.4 * crack),
      { ...style, roughness: 0.82, translucency: 0.12, anatomy: 1 },
    );

    // Pale spore frosting on the branch apices.
    for (let k = 0; k < 24; k++) {
      const a = this.rng.range(0, TAU);
      const rr = H * this.rng.range(0.15, 0.6);
      this.emitDome(
        ornamentMesh,
        v3(Math.cos(a) * rr, this.groundOrigin.y + H * this.rng.range(0.5, 0.95), Math.sin(a) * rr),
        v3(0, 1, 0),
        H * 0.012,
        H * 0.005,
        5,
        2,
        () => pal.ornament,
        { ...style, anatomy: 5 },
      );
      this.stats.sporesOrOrnaments++;
    }
  }

  // ===========================================================================
  // 11. GEM-STUDDED PUFFBALL (Lycoperdon perlatum)
  // ===========================================================================

  private buildPuffball(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const bodies = Math.max(1, Math.round(p.colonyCount));
    const style: EmitStyle = { roughness: 0.7, translucency: 0.2, detail: 0.55 };
    const spineCount = Math.max(40, Math.round((36 + 52 * p.ornamentDensity) * (tier >= 3 ? 1.5 : 0.85)));

    for (let i = 0; i < bodies; i++) {
      const a = i * GOLDEN_ANGLE;
      const rr = p.colonyHeight * p.canopySpread * 0.55 * Math.sqrt(i / Math.max(1, bodies - 1));
      const s = this.surfaceAt(Math.cos(a) * rr, Math.sin(a) * rr);
      const h = p.colonyHeight * (i === 0 ? 1 : this.rng.range(0.45, 0.8));
      const bodyR = Math.max(0.006, h * p.capDiameter * 0.42);
      const center = add(s.pos, v3(0, h * 0.55, 0));
      const pedicelH = h * 0.22;

      this.emitStipe(
        stipeMesh,
        s.pos,
        add(s.pos, v3(0, pedicelH, 0)),
        bodyR * 0.42,
        bodyR * 0.55,
        (u) => mixRgb(pal.stem, pal.mycelium, 0.25 + 0.4 * u),
        { ...style, roughness: 0.8 },
        tier >= 3 ? 12 : 8,
        0,
      );

      this.emitBlob(
        capMesh,
        center,
        v3(bodyR, h * 0.4, bodyR),
        tier >= 4 ? 26 : tier >= 3 ? 18 : 11,
        tier >= 4 ? 40 : tier >= 3 ? 28 : 16,
        (v, th) => {
          const mottle = 0.5 + 0.5 * Math.sin(th * 9 + v * 17);
          return mixRgb(pal.cap, pal.gill, 0.15 + 0.4 * mottle);
        },
        style,
        (th, v) => (Math.sin(th * 7 + v * 12) * 0.5 + Math.sin(th * 15 - v * 9) * 0.5) * bodyR * 0.05,
      );
      this.stats.fruitingBodies++;
      this.stats.capsOrShelves++;

      // Gem-studded spines over the upper gleba.
      for (let k = 0; k < spineCount; k++) {
        const v = 0.06 + 0.72 * Math.sqrt((k + 0.5) / spineCount);
        const phi = v * Math.PI;
        const th = k * GOLDEN_ANGLE + 0.3;
        const n = normalize(v3(Math.cos(th) * Math.sin(phi), Math.cos(phi), Math.sin(th) * Math.sin(phi)));
        const anchor = v3(center.x + n.x * bodyR * 0.98, center.y + n.y * h * 0.39, center.z + n.z * bodyR * 0.98);
        this.emitSpike(
          ornamentMesh,
          anchor,
          n,
          bodyR * this.rng.range(0.16, 0.3),
          bodyR * this.rng.range(0.035, 0.06),
          4,
          (u) => mixRgb(pal.ornament, pal.gill, 0.2 + 0.6 * (1 - u)),
          { ...style, roughness: 0.55, anatomy: 5 },
          0.15,
        );
        this.stats.sporesOrOrnaments++;
      }

      // Apical pore ostiole.
      const apex = v3(center.x, center.y + h * 0.4, center.z);
      this.emitGoblet(
        gillMesh,
        apex.x,
        apex.z,
        apex.y - bodyR * 0.02,
        bodyR * 0.16,
        bodyR * 0.24,
        bodyR * 0.13,
        0.8,
        tier >= 3 ? 16 : 10,
        4,
        (t, th) => mixRgb(pal.gill, pal.mycelium, 0.3 + 0.4 * t),
        (u, th) => mixRgb(pal.gill, { r: 0.02, g: 0.015, b: 0.012 }, 0.35 + 0.5 * u),
        { ...style, roughness: 0.72, anatomy: 4 },
      );
      this.stats.gillsOrTeeth += 1;
    }
  }

  // ===========================================================================
  // 12. FLUTED BIRD'S NEST (Cyathus striatus)
  // ===========================================================================

  private buildBirdsNest(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const cups = Math.max(2, Math.round(p.colonyCount));
    const style: EmitStyle = { roughness: 0.66, translucency: 0.25, detail: 0.55 };

    for (let i = 0; i < cups; i++) {
      const a = i * GOLDEN_ANGLE;
      const rr = p.colonyHeight * p.canopySpread * 0.7 * Math.sqrt(i / Math.max(1, cups - 1));
      const s = this.surfaceAt(Math.cos(a) * rr, Math.sin(a) * rr);
      const h = p.colonyHeight * (i === 0 ? 1 : this.rng.range(0.55, 0.9));
      const rimR = Math.max(0.006, h * p.capDiameter * 0.5);

      this.emitStipe(
        stipeMesh,
        s.pos,
        add(s.pos, v3(0, h * 0.16, 0)),
        rimR * 0.34,
        rimR * 0.42,
        (u) => mixRgb(pal.stem, pal.mycelium, 0.2 + 0.4 * u),
        { ...style, roughness: 0.8 },
        tier >= 3 ? 10 : 7,
        0,
      );

      this.emitGoblet(
        capMesh,
        s.pos.x,
        s.pos.z,
        s.pos.y + h * 0.08,
        h * 0.72,
        rimR,
        rimR * 0.34,
        0.74,
        tier >= 4 ? 44 : tier >= 3 ? 32 : 20,
        tier >= 4 ? 14 : tier >= 3 ? 10 : 7,
        (t, th) => {
          const flute = 0.5 + 0.5 * Math.sin(th * 11 + t * 4.5);
          let col = mixRgb(pal.cap, pal.gill, 0.12 + 0.35 * flute);
          col = mixRgb(col, pal.ornament, smoothstep(0.85, 1, t) * 0.45);
          return col;
        },
        (u, th) => {
          const flute = 0.5 + 0.5 * Math.sin(th * 11 - u * 3.1);
          return mixRgb(pal.gill, pal.cap, 0.15 + 0.3 * flute * (1 - u));
        },
        style,
        12,
        0.07,
      );
      this.stats.fruitingBodies++;
      this.stats.capsOrShelves++;

      // Glossy peridiole "eggs" resting in the cup.
      const eggs = Math.max(6, Math.round(7 + 8 * p.ornamentDensity));
      const cupBottom = s.pos.y + h * 0.08 + h * 0.72 * 0.28;
      for (let e = 0; e < eggs; e++) {
        const ea = e * GOLDEN_ANGLE * 1.3;
        const er = rimR * 0.48 * Math.sqrt((e + 0.4) / eggs);
        this.emitBlob(
          gillMesh,
          v3(s.pos.x + Math.cos(ea) * er, cupBottom + rimR * 0.03, s.pos.z + Math.sin(ea) * er),
          v3(rimR * 0.14, rimR * 0.1, rimR * 0.14),
          8,
          10,
          (v) => mixRgb(pal.gill, pal.ornament, 0.25 + 0.55 * v),
          { ...style, roughness: 0.2, translucency: 0.5, anatomy: 4 },
        );
        this.stats.gillsOrTeeth++;
      }

      // Splash-cup rim hairs.
      const hairs = Math.max(18, Math.round(20 + 18 * p.ornamentDensity));
      for (let k = 0; k < hairs; k++) {
        const th = (k / hairs) * TAU;
        const rr2 = rimR * 1.0;
        const y = s.pos.y + h * 0.08 + h * 0.72;
        this.emitSpike(
          ornamentMesh,
          v3(s.pos.x + Math.cos(th) * rr2, y, s.pos.z + Math.sin(th) * rr2),
          normalize(v3(Math.cos(th) * 0.9, 0.45, Math.sin(th) * 0.9)),
          rimR * this.rng.range(0.12, 0.24),
          rimR * 0.018,
          4,
          () => pal.ornament,
          { ...style, roughness: 0.6, anatomy: 5 },
          0.3,
        );
        this.stats.sporesOrOrnaments++;
      }
    }
  }

  // ===========================================================================
  // 13. REINDEER LICHEN (Cladonia rangiferina)
  // ===========================================================================

  private buildReindeerLichen(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const tufts = Math.max(4, Math.round(p.colonyCount));
    const depth = clamp(Math.round(p.branchOrder), 2, tier >= 3 ? 4 : 3);
    const style: EmitStyle = { roughness: 0.82, translucency: 0.16, detail: 0.5 };

    this.emitCrustPatch(
      baseMesh,
      H * 1.4 * p.canopySpread,
      H * 1.4 * p.canopySpread,
      tier >= 3 ? 18 : 12,
      tier >= 3 ? 18 : 12,
      (x, z, crack) => H * 0.02 * (1 - crack),
      (x, z, crack) => mixRgb(pal.mycelium, pal.cap, 0.3 + 0.4 * crack),
      { ...style, roughness: 0.9, translucency: 0.05, anatomy: 1 },
    );

    for (let i = 0; i < tufts; i++) {
      const a = i * GOLDEN_ANGLE + 0.9;
      const rr = H * p.canopySpread * 0.85 * Math.sqrt(i / Math.max(1, tufts - 1));
      const s = this.surfaceAt(Math.cos(a) * rr, Math.sin(a) * rr);
      const trunkLen = H * this.rng.range(0.24, 0.38);
      this.emitBranchTree(
        capMesh,
        s.pos,
        normalize(v3(Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25)),
        trunkLen,
        H * 0.028,
        0,
        depth,
        (u, d) => {
          const pale = mixRgb(pal.cap, pal.ornament, 0.15 + 0.5 * (d / depth));
          return mixRgb(pal.stem, pale, 0.35 + 0.5 * u);
        },
        style,
        tier >= 3 ? 6 : 4,
        26,
      );

      // Brown apothecial knobs on some terminal forks.
      if (i % 2 === 0) {
        for (let k = 0; k < 4; k++) {
          const ta = this.rng.range(0, TAU);
          const tr = H * this.rng.range(0.1, 0.32);
          const ty = s.pos.y + H * this.rng.range(0.55, 0.9);
          this.emitBlob(
            ornamentMesh,
            v3(s.pos.x + Math.cos(ta) * tr, ty, s.pos.z + Math.sin(ta) * tr),
            v3(H * 0.018, H * 0.012, H * 0.018),
            6,
            8,
            (v) => mixRgb(pal.ornament, { r: 0.12, g: 0.06, b: 0.03 }, 0.25 + 0.6 * v),
            { ...style, roughness: 0.6, translucency: 0.2, anatomy: 5 },
          );
          this.stats.sporesOrOrnaments++;
        }
      }
    }
  }

  // ===========================================================================
  // 14. PIXIE CUP LICHEN (Cladonia pyxidata)
  // ===========================================================================

  private buildPixieCupLichen(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const cups = Math.max(3, Math.round(p.colonyCount));
    const style: EmitStyle = { roughness: 0.8, translucency: 0.18, detail: 0.55 };
    const segs = tier >= 4 ? 34 : tier >= 3 ? 24 : tier >= 2 ? 18 : 12;

    // Squamulose basal thallus.
    this.emitCrustPatch(
      baseMesh,
      H * 1.5 * p.canopySpread,
      H * 1.5 * p.canopySpread,
      tier >= 3 ? 16 : 10,
      tier >= 3 ? 16 : 10,
      (x, z, crack) => H * 0.05 * (1 - crack) + H * 0.02,
      (x, z, crack) => mixRgb(pal.mycelium, pal.cap, 0.35 + 0.4 * crack),
      { ...style, roughness: 0.88, translucency: 0.08, anatomy: 1 },
    );

    for (let i = 0; i < cups; i++) {
      const a = i * GOLDEN_ANGLE + 2.4;
      const rr = H * p.canopySpread * 0.85 * Math.sqrt(i / Math.max(1, cups - 1));
      const s = this.surfaceAt(Math.cos(a) * rr, Math.sin(a) * rr);
      const h = H * this.rng.range(0.55, 1.0);
      const rimR = Math.max(0.004, h * p.capDiameter * 0.45);
      const stalkR = Math.max(0.0018, h * p.stipeGirth);

      this.emitStipe(
        stipeMesh,
        s.pos,
        add(s.pos, v3(0, h * 0.42, 0)),
        stalkR * 1.7,
        stalkR * 1.4,
        (u) => mixRgb(pal.stem, pal.cap, 0.2 + 0.35 * u),
        { ...style, roughness: 0.84 },
        segs,
        0,
      );
      this.emitGoblet(
        capMesh,
        s.pos.x,
        s.pos.z,
        s.pos.y + h * 0.4,
        h * 0.6,
        rimR,
        stalkR * 1.5,
        0.55,
        segs,
        tier >= 4 ? 12 : tier >= 3 ? 9 : 6,
        (t, th) => {
          const sore = 0.5 + 0.5 * Math.sin(th * 9 + t * 6.2);
          let col = mixRgb(pal.cap, pal.gill, 0.15 + 0.3 * sore);
          col = mixRgb(col, pal.ornament, smoothstep(0.8, 1, t) * 0.4);
          return col;
        },
        (u, th) => mixRgb(pal.gill, pal.cap, 0.2 + 0.3 * (1 - u)),
        style,
        8,
        0.06,
      );
      this.stats.fruitingBodies++;
      this.stats.capsOrShelves++;

      // Stalked brown apothecia discs on the cup rim.
      const discs = Math.max(3, Math.round(4 + 4 * p.gillDensity));
      for (let d = 0; d < discs; d++) {
        const th = (d / discs) * TAU + i;
        const dx = s.pos.x + Math.cos(th) * rimR * 1.02;
        const dz = s.pos.z + Math.sin(th) * rimR * 1.02;
        const dy = s.pos.y + h * 0.4 + h * 0.6 * 0.99;
        this.emitDome(
          ornamentMesh,
          v3(dx, dy, dz),
          v3(Math.cos(th) * 0.7, 1, Math.sin(th) * 0.7),
          rimR * 0.2,
          rimR * 0.09,
          8,
          3,
          (t) => mixRgb(pal.ornament, { r: 0.18, g: 0.08, b: 0.03 }, 0.2 + 0.6 * t),
          { ...style, roughness: 0.5, translucency: 0.22, anatomy: 5 },
        );
        this.stats.gillsOrTeeth++;
        this.stats.sporesOrOrnaments++;
      }

      // Soredia granules dusting the cup.
      for (let k = 0; k < 10; k++) {
        const th = this.rng.range(0, TAU);
        const rad = rimR * this.rng.range(0.3, 1.05);
        this.emitDome(
          ornamentMesh,
          v3(s.pos.x + Math.cos(th) * rad, s.pos.y + h * 0.4 + h * this.rng.range(0.35, 0.6), s.pos.z + Math.sin(th) * rad),
          v3(0, 1, 0),
          rimR * 0.07,
          rimR * 0.025,
          5,
          2,
          () => pal.ornament,
          { ...style, roughness: 0.75, anatomy: 5 },
        );
        this.stats.sporesOrOrnaments++;
      }
    }
  }

  // ===========================================================================
  // 15. MAP LICHEN (Rhizocarpon geographicum)
  // ===========================================================================

  private buildMapLichen(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const size = Math.max(0.1, this.substrate.params.size);
    const half = size * 0.42 * p.canopySpread;
    const cols = tier >= 4 ? 96 : tier >= 3 ? 72 : tier >= 2 ? 48 : 30;
    const rows = Math.round(cols * 0.82);
    const black = { r: 0.012, g: 0.013, b: 0.011 };
    const style: EmitStyle = { roughness: 0.9, translucency: 0.06, detail: 0.6 };
    this.shellClosed = false;

    // Cracked areolate crustose thallus conforming exactly to the boulder.
    this.emitCrustPatch(
      capMesh,
      half,
      half * 0.92,
      cols,
      rows,
      (x, z, crack) => {
        const areole = 0.5 + 0.5 * this.fbm(x * 18, z * 18, 0.4, 91, 2);
        return H * (0.35 + 0.65 * areole) * (1 - crack * 0.85) + H * 0.15;
      },
      (x, z, crack) => {
        const areole = 0.5 + 0.5 * this.fbm(x * 16, z * 16, 0.9, 43, 3);
        let col = mixRgb(pal.cap, pal.ornament, 0.2 + 0.45 * areole);
        col = mixRgb(col, pal.gill, smoothstep(0.35, 0.95, crack) * 0.95);
        const edge = Math.max(Math.abs(x) / half, Math.abs(z) / (half * 0.92));
        col = mixRgb(col, black, smoothstep(0.9, 1, edge) * 0.7);
        return col;
      },
      style,
      H * 0.2,
    );
    this.stats.fruitingBodies = 1;
    this.stats.capsOrShelves = 1;
    this.stats.gillsOrTeeth = Math.round(cols * rows * 0.02);
    this.stats.sporesOrOrnaments = 0;

    // Raised frosty areole crests.
    const crests = tier >= 3 ? 90 : 44;
    for (let k = 0; k < crests; k++) {
      const dx = this.rng.range(-half * 0.94, half * 0.94);
      const dz = this.rng.range(-half * 0.86, half * 0.86);
      const s = this.surfaceAt(dx, dz);
      const areole = 0.5 + 0.5 * this.fbm(dx * 18, dz * 18, 0.4, 91, 2);
      const crack = smoothstep(0.45, 0.86, Math.abs(this.fbm(dx * 26, dz * 26, 0.7, 71, 2)));
      if (crack > 0.42) continue;
      this.emitDome(
        ornamentMesh,
        add(s.pos, scale(s.normal, H * 0.8)),
        s.normal,
        H * (0.35 + 0.5 * areole),
        H * 0.3,
        6,
        2,
        (t) => mixRgb(pal.ornament, pal.cap, 0.15 + 0.5 * t),
        { ...style, roughness: 0.82, anatomy: 5 },
      );
      this.stats.sporesOrOrnaments++;
    }

    // Black apothecia ink dots nestled in the cracks.
    const dots = tier >= 3 ? 46 : 26;
    for (let k = 0; k < dots; k++) {
      const dx = this.rng.range(-half * 0.9, half * 0.9);
      const dz = this.rng.range(-half * 0.82, half * 0.82);
      const s = this.surfaceAt(dx, dz);
      this.emitBlob(
        gillMesh,
        add(s.pos, scale(s.normal, H * 0.7)),
        v3(H * this.rng.range(0.55, 1.15), H * 0.28, H * this.rng.range(0.55, 1.15)),
        6,
        8,
        (v) => mixRgb(pal.gill, black, 0.3 + 0.6 * v),
        { ...style, roughness: 0.42, translucency: 0.1, anatomy: 4 },
      );
      this.stats.gillsOrTeeth++;
      this.stats.sporesOrOrnaments++;
    }
  }

  // ===========================================================================
  // 16. PENDULOUS BEARD LICHEN (Usnea filipendula)
  // ===========================================================================

  private buildBeardLichen(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const strands = Math.max(4, Math.round(p.colonyCount));
    const style: EmitStyle = { roughness: 0.84, translucency: 0.14, detail: 0.55 };
    const gy = this.groundOrigin.y;
    const anchorTop = gy + H * 0.62;

    // Bark spur the lichen clasps.
    this.emitLathe(
      baseMesh,
      0,
      0,
      gy,
      anchorTop - gy,
      (t) => ({ r: H * (0.1 - 0.06 * t) * (1 + 0.18 * Math.sin(t * 8.4)), y: t }),
      tier >= 3 ? 18 : 12,
      8,
      (t, th) => mixRgb(pal.mycelium, pal.stem, 0.2 + 0.4 * t + 0.1 * Math.sin(th * 7)),
      { ...style, roughness: 0.92, translucency: 0.04, anatomy: 1 },
      (th) => 1 + 0.12 * Math.sin(th * 5 + 0.7),
    );
    this.stats.fruitingBodies++;

    const floorY = this.groundOrigin.y;
    for (let i = 0; i < strands; i++) {
      const a = i * GOLDEN_ANGLE;
      const rr = H * 0.08 * Math.sqrt(this.rng.next());
      const start = v3(
        Math.cos(a) * rr,
        gy + (anchorTop - gy) * this.rng.range(0.55, 1.0),
        Math.sin(a) * rr,
      );
      const floorGap = Math.max(0, start.y - floorY - H * 0.05);
      const len = Math.min(H * this.rng.range(0.45, 0.9), floorGap);
      const drift = v3(Math.cos(a) * H * 0.14, 0, Math.sin(a) * H * 0.14);
      const pts: V3[] = [];
      for (let k = 0; k <= 6; k++) {
        const u = k / 6;
        const pnt = add(addScaled(start, v3(0, -1, 0), len * u), scale(drift, Math.pow(u, 1.4)));
        pnt.x += Math.sin(u * 7.2 + i) * H * 0.02;
        pnt.z += Math.cos(u * 6.1 + i) * H * 0.02;
        pts.push(pnt);
      }
      this.emitTube(
        capMesh,
        pts,
        (u) => H * (0.016 - 0.009 * u) * (0.75 + 0.5 * Math.sin(u * Math.PI)),
        tier >= 3 ? 7 : 5,
        (u) => mixRgb(pal.cap, pal.ornament, 0.2 + 0.4 * u),
        style,
      );
      // Elastic chondroid central cord.
      this.emitTube(
        stipeMesh,
        pts,
        (u) => H * 0.004 * (1 - u * 0.4),
        4,
        () => mixRgb(pal.stem, pal.cap, 0.4),
        { ...style, roughness: 0.6, anatomy: 2 },
      );
      this.stats.capsOrShelves++;

      // Fibril fringe & sorediate nodules.
      const fibrils = tier >= 3 ? 8 : 5;
      for (let f = 0; f < fibrils; f++) {
        const u = (f + 0.6) / (fibrils + 1);
        const base = addScaled(start, v3(0, -1, 0), len * u);
        const fa = this.rng.range(0, TAU);
        const fdir = normalize(v3(Math.cos(fa) * 0.9, -0.35, Math.sin(fa) * 0.9));
        this.emitSpike(
          ornamentMesh,
          base,
          fdir,
          H * this.rng.range(0.05, 0.12),
          H * 0.004,
          4,
          (uu) => mixRgb(pal.ornament, pal.cap, 0.2 + 0.4 * uu),
          { ...style, roughness: 0.8, anatomy: 5 },
          0.3,
        );
        this.stats.sporesOrOrnaments++;
      }
    }
  }

  // ===========================================================================
  // 17. STROMATOLITE CYANOBACTERIAL REEF
  // ===========================================================================

  private buildStromatolite(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const columns = Math.max(2, Math.round(p.colonyCount));
    const style: EmitStyle = { roughness: 0.8, translucency: 0.14, detail: 0.6 };
    this.shellClosed = false;

    // Bacterial mat trapping sediment around the columns.
    this.emitCrustPatch(
      baseMesh,
      H * 1.9 * p.canopySpread,
      H * 1.9 * p.canopySpread,
      tier >= 3 ? 24 : 14,
      tier >= 3 ? 24 : 14,
      (x, z, crack) => H * 0.03 * (1 - crack) + H * 0.01,
      (x, z, crack) => mixRgb(pal.mycelium, pal.gill, 0.2 + 0.45 * crack),
      { ...style, roughness: 0.88, translucency: 0.1, anatomy: 1 },
    );
    this.stats.fruitingBodies++;

    for (let i = 0; i < columns; i++) {
      const a = i * GOLDEN_ANGLE + 1.1;
      const rr = H * p.canopySpread * 0.9 * Math.sqrt(i / Math.max(1, columns - 1));
      const s = this.surfaceAt(Math.cos(a) * rr, Math.sin(a) * rr);
      const h = H * this.rng.range(0.55, 1.0);
      const R = Math.max(0.006, h * p.capDiameter * 0.3);
      const bandFreq = 12 + 10 * p.gillDensity;

      this.emitLathe(
        stipeMesh,
        s.pos.x,
        s.pos.z,
        s.pos.y,
        h,
        (t) => ({
          r: R * (0.62 + 0.5 * Math.sin(t * Math.PI * 0.92)) * (1 - 0.28 * t),
          y: t,
        }),
        tier >= 3 ? 26 : 16,
        tier >= 4 ? 30 : tier >= 3 ? 22 : 14,
        (t, th) => {
          const band = 0.5 + 0.5 * Math.sin(t * bandFreq + th * 2.1 + this.fbm(th, t * 3, 0.2, 17, 2) * 2.4);
          let col = mixRgb(pal.cap, pal.stem, 0.25 + 0.45 * band);
          col = mixRgb(col, pal.gill, smoothstep(0.55, 1, band) * 0.55);
          col = mixRgb(col, pal.ornament, smoothstep(0.9, 1, t) * 0.4);
          return col;
        },
        style,
        (th, t) => 1 + 0.09 * Math.sin(th * 6 + t * 7.2) * (0.4 + 0.6 * t) + 0.05 * Math.sin(th * 13 - t * 3),
      );
      this.stats.capsOrShelves++;
      this.stats.gillsOrTeeth += Math.round(bandFreq);

      // Domal laminae cap.
      this.emitDome(
        capMesh,
        v3(s.pos.x, s.pos.y + h, s.pos.z),
        UP,
        R * 0.72,
        h * 0.09,
        tier >= 3 ? 20 : 12,
        3,
        (t) => mixRgb(pal.cap, pal.gill, 0.25 + 0.5 * t),
        style,
      );

      // Bacterial sheen pustules and ooids.
      const ooids = Math.max(6, Math.round(8 + 8 * p.ornamentDensity));
      for (let k = 0; k < ooids; k++) {
        const th = this.rng.range(0, TAU);
        const ht = this.rng.range(0.15, 0.95);
        const rad = R * (0.62 + 0.5 * Math.sin(ht * Math.PI * 0.92)) * (1 - 0.28 * ht);
        this.emitDome(
          ornamentMesh,
          v3(s.pos.x + Math.cos(th) * rad, s.pos.y + h * ht, s.pos.z + Math.sin(th) * rad),
          normalize(v3(Math.cos(th), 0.3, Math.sin(th))),
          R * 0.09,
          R * 0.035,
          5,
          2,
          () => pal.ornament,
          { ...style, roughness: 0.55, translucency: 0.3, anatomy: 5 },
        );
        this.stats.sporesOrOrnaments++;
      }
    }
  }

  // ===========================================================================
  // 18. NOSTOC STAR-JELLY COLONY (Nostoc commune)
  // ===========================================================================

  private buildNostocJelly(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const lobes = Math.max(4, Math.round(p.colonyCount));
    const style: EmitStyle = { roughness: 0.22, translucency: 0.78, detail: 0.5 };
    this.shellClosed = false;

    // Desiccated crust the jelly revives from.
    this.emitCrustPatch(
      baseMesh,
      H * 3.2 * p.canopySpread,
      H * 3.2 * p.canopySpread,
      tier >= 3 ? 20 : 12,
      tier >= 3 ? 20 : 12,
      (x, z, crack) => H * 0.06 * (1 - crack),
      (x, z, crack) => mixRgb(pal.mycelium, pal.cap, 0.35 + 0.35 * crack),
      { ...style, roughness: 0.94, translucency: 0.04, anatomy: 1 },
    );
    this.stats.fruitingBodies++;

    for (let i = 0; i < lobes; i++) {
      const a = i * GOLDEN_ANGLE;
      const rr = H * p.canopySpread * 1.25 * Math.sqrt(i / Math.max(1, lobes - 1));
      const s = this.surfaceAt(Math.cos(a) * rr, Math.sin(a) * rr);
      const rad = H * this.rng.range(0.4, 0.85) * p.capDiameter;
      const h = H * this.rng.range(0.45, 0.95);
      this.emitBlob(
        capMesh,
        add(s.pos, v3(0, h * 0.42, 0)),
        v3(rad, h * 0.46, rad * this.rng.range(0.75, 1.05)),
        tier >= 4 ? 22 : tier >= 3 ? 16 : 10,
        tier >= 4 ? 34 : tier >= 3 ? 24 : 14,
        (v, th) => {
          const sheen = 0.5 + 0.5 * Math.sin(th * 5 + v * 9);
          return mixRgb(pal.cap, pal.gill, 0.2 + 0.5 * sheen * (0.5 + 0.5 * v));
        },
        style,
        (th, v) => (Math.sin(th * 4 + v * 7) * 0.6 + Math.sin(th * 9 - v * 4) * 0.4) * rad * 0.1,
      );
      this.stats.capsOrShelves++;

      // Internal gel granule clusters.
      const granules = Math.max(4, Math.round(5 + 5 * p.ornamentDensity));
      for (let k = 0; k < granules; k++) {
        const ga = this.rng.range(0, TAU);
        const gv = this.rng.range(0.25, 0.85);
        this.emitDome(
          ornamentMesh,
          v3(
            s.pos.x + Math.cos(ga) * rad * gv * 0.55,
            s.pos.y + h * 0.42 + h * 0.32,
            s.pos.z + Math.sin(ga) * rad * gv * 0.55,
          ),
          v3(Math.cos(ga) * 0.4, 1, Math.sin(ga) * 0.4),
          rad * 0.12,
          rad * 0.05,
          6,
          2,
          () => mixRgb(pal.ornament, pal.gill, 0.3),
          { ...style, roughness: 0.18, translucency: 0.9, anatomy: 5 },
        );
        this.stats.sporesOrOrnaments++;
      }
    }

    // Amber dew beads on the jelly skin.
    for (let k = 0; k < 14; k++) {
      const a = this.rng.range(0, TAU);
      const rr = H * p.canopySpread * this.rng.range(0.2, 1.2);
      const s = this.surfaceAt(Math.cos(a) * rr, Math.sin(a) * rr);
      this.emitBlob(
        gillMesh,
        add(s.pos, v3(0, H * this.rng.range(0.4, 0.9), 0)),
        v3(H * 0.03, H * 0.02, H * 0.03),
        6,
        8,
        (v) => mixRgb(pal.ornament, pal.gill, 0.2 + 0.5 * v),
        { ...style, roughness: 0.1, translucency: 0.95, anatomy: 4 },
      );
      this.stats.gillsOrTeeth++;
    }
  }

  // ===========================================================================
  // 19. IRIDESCENT BACTERIAL BIOFILM COLONY
  // ===========================================================================

  private buildBiofilm(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const size = Math.max(0.1, this.substrate.params.size);
    const colonies = Math.max(4, Math.round(p.colonyCount));
    const style: EmitStyle = { roughness: 0.26, translucency: 0.62, detail: 0.65 };
    this.shellClosed = false;

    // Conditioning film sheet.
    this.emitCrustPatch(
      baseMesh,
      size * 0.4 * p.canopySpread,
      size * 0.36 * p.canopySpread,
      tier >= 3 ? 26 : 16,
      tier >= 3 ? 24 : 14,
      (x, z, crack) => H * 0.25 * (0.5 + 0.5 * this.fbm(x * 22, z * 22, 0.3, 13, 2)) * (1 - crack * 0.6),
      (x, z, crack) => mixRgb(pal.mycelium, pal.cap, 0.25 + 0.4 * crack),
      { ...style, roughness: 0.55, translucency: 0.4, anatomy: 1 },
    );
    this.stats.fruitingBodies = 1;

    for (let i = 0; i < colonies; i++) {
      const a = i * GOLDEN_ANGLE;
      const rr = H * 3.2 * p.canopySpread * Math.sqrt(i / Math.max(1, colonies - 1));
      const s = this.surfaceAt(Math.cos(a) * rr, Math.sin(a) * rr);
      const rad = H * this.rng.range(1.4, 3.4) * p.capDiameter;
      const rimR = rad * 0.92;
      const domeH = H * this.rng.range(0.4, 0.9);

      // Colony dome with concentric growth rings.
      this.emitDome(
        capMesh,
        add(s.pos, scale(s.normal, H * 0.12)),
        s.normal,
        rad,
        domeH,
        tier >= 4 ? 34 : tier >= 3 ? 24 : 16,
        tier >= 4 ? 8 : tier >= 3 ? 6 : 4,
        (t, th) => {
          const ring = 0.5 + 0.5 * Math.sin(t * 15.5 + Math.sin(th * 4) * 0.8);
          let col = mixRgb(pal.cap, pal.gill, 0.2 + 0.5 * ring);
          col = mixRgb(col, pal.ornament, smoothstep(0.6, 1, ring) * 0.55);
          col = mixRgb(col, pal.ornament, smoothstep(0.88, 1, 1 - t) * 0.5);
          return col;
        },
        { ...style, roughness: 0.22, translucency: 0.7 },
      );
      this.stats.capsOrShelves++;

      // Raised growth-ring lamellae.
      const rings = Math.max(2, Math.round(2 + 3 * p.gillDensity));
      for (let k = 0; k < rings; k++) {
        const t = (k + 0.7) / (rings + 0.4);
        const ringR = rad * Math.pow(1 - t, 0.72);
        const ringY = domeH * Math.pow(t, 0.86);
        this.emitAnnulus(
          gillMesh,
          s.pos.x + s.normal.x * (H * 0.14 + ringY),
          s.pos.z + s.normal.z * (H * 0.14 + ringY),
          s.pos.y + s.normal.y * (H * 0.14 + ringY) + H * 0.004,
          ringR * 0.985,
          Math.max(ringR * 1.06, ringR + H * 0.03),
          tier >= 3 ? 26 : 16,
          (th, tt) => mixRgb(pal.gill, pal.ornament, 0.25 + 0.4 * tt + 0.2 * Math.sin(th * 5)),
          { ...style, roughness: 0.2, translucency: 0.75, anatomy: 4 },
          H * 0.006,
          0.02,
        );
        this.stats.gillsOrTeeth++;
      }

      // Thin-film iridescent speckles.
      const specks = Math.max(5, Math.round(6 + 6 * p.ornamentDensity));
      for (let k = 0; k < specks; k++) {
        const th = this.rng.range(0, TAU);
        const t = this.rng.range(0.15, 0.8);
        const rad2 = rad * Math.pow(1 - t, 0.72);
        const irid = mixRgb(pal.ornament, pal.gill, this.rng.next());
        this.emitDome(
          ornamentMesh,
          v3(
            s.pos.x + Math.cos(th) * rad2,
            s.pos.y + s.normal.y * (H * 0.14 + domeH * Math.pow(t, 0.86)) + H * 0.006,
            s.pos.z + Math.sin(th) * rad2,
          ),
          s.normal,
          rad * 0.045,
          rad * 0.018,
          5,
          2,
          () => irid,
          { ...style, roughness: 0.12, translucency: 0.95, anatomy: 5 },
        );
        this.stats.sporesOrOrnaments++;
      }
      void rimR;
    }
  }

  // ===========================================================================
  // 20. PHYSARUM SLIME-MOLD VEIN NETWORK (Physarum polycephalum)
  // ===========================================================================

  private buildSlimeMold(
    tier: number,
    baseMesh: PartMesh,
    stipeMesh: PartMesh,
    capMesh: PartMesh,
    gillMesh: PartMesh,
    ornamentMesh: PartMesh,
  ): void {
    const p = this.p;
    const pal = this.pal();
    const H = p.colonyHeight;
    const style: EmitStyle = { roughness: 0.32, translucency: 0.55, detail: 0.6 };
    this.shellClosed = false;

    // Plasmodial foraging sheet.
    this.emitCrustPatch(
      baseMesh,
      H * 6.0 * p.canopySpread,
      H * 6.0 * p.canopySpread,
      tier >= 3 ? 22 : 14,
      tier >= 3 ? 20 : 12,
      (x, z, crack) => H * 0.08 * (0.4 + 0.6 * (1 - crack)),
      (x, z, crack) => mixRgb(pal.mycelium, pal.cap, 0.25 + 0.4 * crack),
      { ...style, roughness: 0.6, translucency: 0.4, anatomy: 1 },
    );
    this.stats.fruitingBodies++;

    const growVein = (start: V3, ang: number, len: number, radius: number, depth: number): void => {
      const pts: V3[] = [start];
      let cur = start;
      let a = ang;
      const steps = 5;
      for (let i = 0; i < steps; i++) {
        a += this.rng.range(-0.42, 0.42);
        const nx = Math.cos(a) * (len / steps);
        const nz = Math.sin(a) * (len / steps);
        const s = this.surfaceAt(cur.x + nx, cur.z + nz);
        cur = add(s.pos, scale(s.normal, H * 0.06));
        pts.push(cur);
      }
      this.emitTube(
        stipeMesh,
        pts,
        (u) => radius * (1 - 0.25 * u),
        tier >= 3 ? 6 : 4,
        (u) => mixRgb(pal.stem, pal.cap, 0.15 + 0.45 * u),
        { ...style, roughness: 0.36, translucency: 0.6, anatomy: 2 },
      );
      if (depth < 2 && len > H * 0.25) {
        this.stats.weldedJunctions++;
        for (let k = 0; k < 2; k++) {
          growVein(cur, a + (k === 0 ? 1 : -1) * this.rng.range(0.45, 0.95), len * 0.62, radius * 0.62, depth + 1);
        }
      }
    };

    const veins = Math.max(4, Math.round(p.colonyCount * 0.6));
    for (let i = 0; i < veins; i++) {
      const a = (i / veins) * TAU;
      const s = this.surfaceAt(Math.cos(a) * H * 0.3, Math.sin(a) * H * 0.3);
      growVein(add(s.pos, scale(s.normal, H * 0.07)), a + this.rng.range(-0.3, 0.3), H * this.rng.range(1.1, 1.9), H * 0.06, 0);
    }

    // Stalked sporangium heads.
    const heads = Math.max(6, Math.round(p.colonyCount * 0.7));
    for (let i = 0; i < heads; i++) {
      const a = i * GOLDEN_ANGLE + 0.6;
      const rr = H * p.canopySpread * 3.6 * Math.sqrt(i / Math.max(1, heads - 1));
      const s = this.surfaceAt(Math.cos(a) * rr, Math.sin(a) * rr);
      const stalkH = H * this.rng.range(0.7, 1.7);
      const headR = H * this.rng.range(0.22, 0.4);
      const top = add(s.pos, v3(0, stalkH, 0));
      this.emitStipe(
        capMesh,
        add(s.pos, scale(s.normal, H * 0.06)),
        top,
        H * 0.018,
        H * 0.012,
        (u) => mixRgb(pal.stem, pal.gill, 0.2 + 0.35 * u),
        { ...style, roughness: 0.4, translucency: 0.6, anatomy: 2 },
        tier >= 3 ? 6 : 4,
        H * 0.03,
        0.1,
      );
      this.emitBlob(
        capMesh,
        add(top, v3(0, headR * 0.8, 0)),
        v3(headR, headR * 0.9, headR),
        tier >= 3 ? 12 : 8,
        tier >= 3 ? 18 : 11,
        (v, th) => {
          const granule = 0.5 + 0.5 * Math.sin(th * 8 + v * 13);
          return mixRgb(pal.cap, pal.ornament, 0.25 + 0.5 * granule);
        },
        { ...style, roughness: 0.3, translucency: 0.7, anatomy: 4 },
        (th, v) => Math.sin(th * 6 + v * 9) * headR * 0.06,
      );
      this.stats.capsOrShelves++;
      this.stats.sporesOrOrnaments++;

      // Spore dust on the head.
      for (let k = 0; k < 4; k++) {
        const th = this.rng.range(0, TAU);
        const v = this.rng.range(0.3, 0.9);
        const phi = v * Math.PI;
        this.emitDome(
          ornamentMesh,
          v3(
            top.x + Math.cos(th) * Math.sin(phi) * headR,
            top.y + headR * 0.8 + Math.cos(phi) * headR * 0.9,
            top.z + Math.sin(th) * Math.sin(phi) * headR,
          ),
          normalize(v3(Math.cos(th) * Math.sin(phi), Math.cos(phi), Math.sin(th) * Math.sin(phi))),
          headR * 0.16,
          headR * 0.06,
          5,
          2,
          () => pal.ornament,
          { ...style, roughness: 0.5, translucency: 0.6, anatomy: 5 },
        );
        this.stats.gillsOrTeeth++;
        this.stats.sporesOrOrnaments++;
      }
    }
  }
}
