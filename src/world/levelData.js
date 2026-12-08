/* =============================================================================
   Hand-authored composition of ABYSSAL HOLLOW.
   The level is an inverted ocean: a dry, luminous cavern floor, with the sea
   held above as a vast ceiling of water. The player walks the seabed of a
   drained basin and looks up into the light.

   Coordinates: +x east, +z south, y up. Camera spawns at +z looking toward -z
   (north) down the "cathedral nave" of the basin.
   ========================================================================== */

import * as THREE from 'three';

export const WORLD_RADIUS = 190;

/** Cave / rock silhouette hugging the basin rim: azimuth in radians, base radius. */
export const RIM_ARCHES = [
  // near rim: a broken colonnade, thin and tall, seen through haze
  { a: -0.34, r: 118, h: 58, w: 14, lean: 0.35, seed: 11 },
  { a: 0.30, r: 124, h: 64, w: 16, lean: -0.3, seed: 12 },
  { a: -0.98, r: 138, h: 74, w: 18, lean: 0.42, seed: 13 },
  { a: 0.92, r: 134, h: 70, w: 17, lean: -0.36, seed: 14 },
  // mid field towers
  { a: -1.68, r: 152, h: 82, w: 21, lean: 0.3, seed: 15 },
  { a: 1.64, r: 148, h: 78, w: 20, lean: -0.28, seed: 16 },
  { a: -2.48, r: 166, h: 92, w: 24, lean: 0.25, seed: 17 },
  { a: 2.54, r: 162, h: 88, w: 23, lean: -0.22, seed: 18 },
  // far northern wall, framing the light shaft
  { a: -3.05, r: 180, h: 100, w: 29, lean: 0.18, seed: 19 },
  { a: 3.14, r: 184, h: 106, w: 32, lean: -0.16, seed: 20 },
  { a: 2.66, r: 188, h: 96, w: 27, lean: -0.2, seed: 21 },
  // freestanding sea stacks rising out of the sand
  { a: -0.86, r: 96, h: 78, w: 4.4, lean: 0.5, seed: 22, stack: true },
  { a: 1.02, r: 88, h: 66, w: 3.8, lean: -0.55, seed: 23, stack: true },
  { a: 2.25, r: 110, h: 92, w: 5.2, lean: -0.4, seed: 24, stack: true },
];

/** Cave arches that carry the eye: position, corridor along which they span. */
export const ARCHES = [
  // the far light gate: the nave runs straight at it
  { x: 4, z: -158, span: 98, height: 40, thick: 13, seed: 41 },
  // a smaller arch off the east flank, breaking the symmetry
  { x: 74, z: -34, span: 44, height: 17, thick: 7, seed: 43, rot: 0.9 },
];

/** Hero rock formations placed by hand. */
export const ROCKS = [
  { x: 31, z: 32, s: 5.4, seed: 31, tilt: 0.22 },
  { x: -31, z: 40, s: 8.0, seed: 32, tilt: -0.18 },
  { x: 44, z: 2, s: 7.5, seed: 33, tilt: 0.12 },
  { x: -44, z: -8, s: 9.0, seed: 34, tilt: -0.25 },
  { x: 34, z: -48, s: 6.0, seed: 35, tilt: 0.3 },
  { x: -42, z: -66, s: 8.5, seed: 36, tilt: -0.1 },
  { x: 46, z: -80, s: 7.5, seed: 37, tilt: 0.2 },
  { x: -40, z: -100, s: 11.5, seed: 38, tilt: -0.16 },
  { x: 62, z: -40, s: 9.5, seed: 39, tilt: 0.1 },
  { x: -68, z: -50, s: 10.0, seed: 40, tilt: -0.2 },
  { x: 72, z: 46, s: 8.0, seed: 41, tilt: 0.15 },
  { x: -74, z: 44, s: 8.5, seed: 42, tilt: -0.12 },
];

/** Coral gardens: the vivid foreground clusters of the reference art. */
export const GARDENS = [
  { x: 8, z: 22, r: 13, n: 44, seed: 51, hue: 'pink' },
  { x: -26, z: 32, r: 16, n: 57, seed: 52, hue: 'violet' },
  { x: 40, z: 12, r: 14, n: 47, seed: 53, hue: 'coral' },
  { x: -46, z: 4, r: 15, n: 51, seed: 54, hue: 'teal' },
  { x: 2, z: -22, r: 12, n: 40, seed: 55, hue: 'pink' },
  { x: -22, z: -44, r: 18, n: 64, seed: 56, hue: 'violet' },
  { x: 34, z: -50, r: 15, n: 51, seed: 57, hue: 'coral' },
  { x: 62, z: -12, r: 13, n: 44, seed: 58, hue: 'pink' },
  { x: -68, z: -26, r: 14, n: 47, seed: 59, hue: 'teal' },
  { x: 16, z: -96, r: 17, n: 54, seed: 60, hue: 'violet' },
  { x: -36, z: -108, r: 16, n: 51, seed: 61, hue: 'coral' },
  { x: 52, z: -84, r: 15, n: 47, seed: 62, hue: 'pink' },
  { x: 88, z: 26, r: 14, n: 44, seed: 63, hue: 'teal' },
  { x: -92, z: 18, r: 15, n: 47, seed: 64, hue: 'violet' },
];

/** Dense sea-grass meadows — cover large spans of the sandy floor. */
export const MEADOWS = [
  { x: 0, z: 34, rx: 46, rz: 30, n: 2550, seed: 71, tall: 1.0 },
  { x: -34, z: -30, rx: 40, rz: 34, n: 2210, seed: 72, tall: 1.2 },
  { x: 44, z: -36, rx: 38, rz: 32, n: 2040, seed: 73, tall: 0.9 },
  { x: 6, z: -74, rx: 44, rz: 26, n: 1870, seed: 74, tall: 1.3 },
  { x: 78, z: -4, rx: 30, rz: 34, n: 1530, seed: 75, tall: 0.8 },
  { x: -84, z: -18, rx: 32, rz: 32, n: 1530, seed: 76, tall: 1.0 },
];

/** Kelp forests — the tall golden stands of the reference photos. */
export const KELP_FORESTS = [
  { x: -16, z: 6, r: 30, n: 152, seed: 81, scale: 1.0 },
  { x: 54, z: 22, r: 26, n: 121, seed: 82, scale: 0.9 },
  { x: -58, z: 22, r: 26, n: 126, seed: 83, scale: 1.1 },
  { x: 12, z: -52, r: 34, n: 165, seed: 84, scale: 1.25 },
  { x: -32, z: -74, r: 28, n: 131, seed: 85, scale: 1.15 },
  { x: 70, z: -46, r: 24, n: 111, seed: 86, scale: 1.0 },
  { x: -76, z: -58, r: 26, n: 116, seed: 87, scale: 1.2 },
];

/** Tall sea-fan "trees" — coral silhouettes that read like trees in the haze. */
export const SEA_FANS = [
  { x: -10, z: 18, s: 1.0, seed: 91 },
  { x: 22, z: 36, s: 0.8, seed: 92 },
  { x: 30, z: -24, s: 1.1, seed: 93 },
  { x: -30, z: -12, s: 0.95, seed: 94 },
  { x: -2, z: -46, s: 1.2, seed: 95 },
  { x: 48, z: -62, s: 0.9, seed: 96 },
  { x: -52, z: -70, s: 1.05, seed: 97 },
  { x: 66, z: 4, s: 0.85, seed: 98 },
  { x: -70, z: 8, s: 0.9, seed: 99 },
];

/** Electric eel burrows: nests where eels curl among smoking vents. */
export const EEL_NESTS = [
  { x: -22, z: 14, seed: 101 },
  { x: 18, z: -8, seed: 102 },
  { x: 44, z: -40, seed: 103 },
  { x: -40, z: -52, seed: 104 },
  { x: 6, z: -84, seed: 105 },
  { x: -64, z: 30, seed: 106 },
];

/** Hydrothermal vents throwing glowing bubbles toward the sea skin. */
export const VENTS = [
  { x: -24, z: 12, h: 14, rate: 1 },
  { x: 16, z: -10, h: 18, rate: 1.2 },
  { x: 46, z: -44, h: 12, rate: 0.8 },
  { x: -42, z: -56, h: 16, rate: 1 },
  { x: 8, z: -88, h: 20, rate: 1.4 },
  { x: -66, z: 28, h: 10, rate: 0.7 },
  { x: 62, z: 34, h: 13, rate: 0.9 },
];

/** Bioluminescent jelly "lanterns" drifting in the mid-water. */
export const JELLY_CLUSTERS = [
  { x: 0, z: -30, r: 26, n: 20, y: 20, seed: 111 },
  { x: -30, z: 20, r: 22, n: 15, y: 26, seed: 112 },
  { x: 34, z: -8, r: 24, n: 17, y: 30, seed: 113 },
  { x: -10, z: -70, r: 28, n: 18, y: 24, seed: 114 },
];

/**
 * The light shafts. Each is a lateral position of a broad beam coming down
 * from the sea skin, with a width and a power. These are the "god rays" that
 * anchor the mood.
 */
export const SHAFTS = [
  { x: -6, z: -18, w: 30, power: 1.35, tilt: 0.08 },
  { x: 32, z: -56, w: 24, power: 1.05, tilt: -0.12 },
  { x: -40, z: -70, w: 26, power: 0.9, tilt: 0.14 },
  { x: 10, z: 6, w: 34, power: 1.2, tilt: -0.05 },
  { x: 58, z: 24, w: 20, power: 0.8, tilt: 0.1 },
  { x: -66, z: 4, w: 24, power: 0.85, tilt: -0.15 },
  { x: 0, z: -62, w: 40, power: 1.6, tilt: 0.02 },
  { x: -22, z: -104, w: 30, power: 1.0, tilt: 0.06 },
  { x: 44, z: -112, w: 26, power: 0.9, tilt: -0.08 },
];

/** Landmarks the player discovers — used for the compass and HUD objective. */
export const LANDMARKS = [
  { id: 'gate', label: 'THE DROWNED GATE', x: 0, z: -62 },
  { id: 'cathedral', label: 'CATHEDRAL LIGHT', x: 2, z: -168 },
  { id: 'eel-garden', label: 'EEL GARDEN', x: 18, z: -8 },
  { id: 'kelp-hall', label: 'KELP HALL', x: 12, z: -52 },
  { id: 'coral-court', label: 'CORAL COURT', x: -22, z: -44 },
  { id: 'vent-field', label: 'VENT FIELD', x: 8, z: -88 },
  { id: 'spawn', label: 'THE HOLLOW', x: 0, z: 34 },
];

export const toVec3 = (o) => new THREE.Vector3(o.x, o.y ?? 0, o.z);
