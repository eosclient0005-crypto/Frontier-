/* =============================================================================
   ABYSSAL HOLLOW — art direction constants.
   Reference palette: deep teal water, magenta/coral accents, warm sand, violet
   distance haze. Everything in the level reads from here.
   ========================================================================== */

export const PAL = {
  // water / atmosphere, by depth band
  waterLight: 0x6fe8ea, // right under the sea skin
  waterMid: 0x2f9fb8,
  waterDeep: 0x0a2f45,
  fogAbyss: 0x04121f,
  distanceHaze: 0x7a5fa8, // the violet "out of focus" horizon of the reference art

  // ground
  sandLight: 0xc4ab84,
  sandDark: 0x8a7052,
  rockWarm: 0xa08a74,
  rockCool: 0x6d7684,

  // flora
  kelpGold: 0xb8c24a,
  kelpGreen: 0x5f9c53,
  seagrass: 0x86a94a,
  coralPink: 0xff5fa2,
  coralMagenta: 0xe0409c,
  coralCoral: 0xf2724c,
  coralViolet: 0x8a5ad0,
  coralTeal: 0x35c2a8,
  coralBone: 0xe8d7c0,

  // fauna
  fishYellow: 0xf5d63c,
  fishTeal: 0x4fc3c9,
  fishViolet: 0x9166c9,
  fishSilver: 0xb9c8cf,
  shark: 0x7d8f9b,
  whale: 0x5a6b7a,
  eel: 0x2b3f52,
  eelCharge: 0x63f0ff,
  jelly: 0xff8ad6,
};

export const SUN_DIR = { x: -0.18, y: 1.0, z: 0.14 }; // from the sea skin, slightly ahead

export const LEVEL = {
  playArea: { inner: 46, outer: 168 },
  seaLevel: 74, // the amber-lit sea skin
  airCeiling: 62, // air pocket top
  floorAvg: -6,
  abyssY: -74,
  spawn: { x: 0, y: 1.7, z: 34 },
};
