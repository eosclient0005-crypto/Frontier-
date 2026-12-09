// CargoVesselWorld.js — Colossal 420m x 68m multi-deck container vessel:
// Below Deck Cargo Hold (6.2m), Main Cargo Deck (14.2m), Above Deck Skyways & Crosswalks (21.8m),
// Forecastle Helipad (18.8m), lofted bulbous hull, twin propellers, 7-tier wheelhouse, 5 cranes, & pipe arches.

import * as THREE from 'three';

export const LOWER_DECK_Y = 6.2;
export const DECK_Y = 14.2;
export const FORECASTLE_Y = 18.8;
export const UPPER_DECK_Y = 21.8;

export const DECK_HALF_WIDTH = 34.0;
export const DECK_MIN_Z = -158.0;
export const DECK_MAX_Z = 148.0;
export const FORECASTLE_MIN_Z = -208.0;
export const FORECASTLE_RAMP_Z_START = -158.0;
export const FORECASTLE_RAMP_Z_END = -174.0;

// Below Deck Hold & Ramp Bounds
export const BELOW_HOLD_HALF_W = 24.0;
export const BELOW_HOLD_Z_MIN = -40.0;
export const BELOW_HOLD_Z_MAX = 66.0;
export const BELOW_AFT_RAMP_Z_START = 102.0;
export const BELOW_AFT_RAMP_Z_END = 66.0;
export const BELOW_FWD_RAMP_Z_START = -40.0;
export const BELOW_FWD_RAMP_Z_END = -76.0;
export const BELOW_RAMP_HALF_W = 7.5;

// Above Deck Twin Skyways & Ramp Bounds
export const UPPER_LANE_INNER_X = 10.5;
export const UPPER_LANE_OUTER_X = 22.5;
export const UPPER_AFT_RAMP_Z_START = 114.0;
export const UPPER_AFT_RAMP_Z_END = 82.0;
export const UPPER_FWD_RAMP_Z_START = -104.0;
export const UPPER_FWD_RAMP_Z_END = -136.0;

// Bulwark rail intervals along X = +-34.0 (20m wide breached openings let containers & water pour overboard)
export const BULWARK_WALLS = [
  { z0: 112, z1: 148 },
  { z0: 56, z1: 92 },
  { z0: 0, z1: 36 },
  { z0: -56, z1: -20 },
  { z0: -112, z1: -76 },
  { z0: -158, z1: -130 },
];

function buildDeckObstacles() {
  const list = [
    // Aft Wheelhouse front bulkhead
    { x0: -31.5, x1: 31.5, z0: 149.0, z1: 192.0, minY: 0, topY: 48.0, category: 'bulkhead' },
    // 5 Gantry Crane outer leg pedestals
    { x0: -34.0, x1: -29.6, z0: 108.0, z1: 116.0, minY: DECK_Y - 0.5, topY: 44.0, category: 'crane' },
    { x0: 29.6, x1: 34.0, z0: 108.0, z1: 116.0, minY: DECK_Y - 0.5, topY: 44.0, category: 'crane' },
    { x0: -34.0, x1: -29.6, z0: 48.0, z1: 56.0, minY: DECK_Y - 0.5, topY: 44.0, category: 'crane' },
    { x0: 29.6, x1: 34.0, z0: 48.0, z1: 56.0, minY: DECK_Y - 0.5, topY: 44.0, category: 'crane' },
    { x0: -34.0, x1: -29.6, z0: -12.0, z1: -4.0, minY: DECK_Y - 0.5, topY: 44.0, category: 'crane' },
    { x0: 29.6, x1: 34.0, z0: -12.0, z1: -4.0, minY: DECK_Y - 0.5, topY: 44.0, category: 'crane' },
    { x0: -34.0, x1: -29.6, z0: -72.0, z1: -64.0, minY: DECK_Y - 0.5, topY: 44.0, category: 'crane' },
    { x0: 29.6, x1: 34.0, z0: -72.0, z1: -64.0, minY: DECK_Y - 0.5, topY: 44.0, category: 'crane' },
    { x0: -34.0, x1: -29.6, z0: -132.0, z1: -124.0, minY: DECK_Y - 0.5, topY: 44.0, category: 'crane' },
    { x0: 29.6, x1: 34.0, z0: -132.0, z1: -124.0, minY: DECK_Y - 0.5, topY: 44.0, category: 'crane' },
    // 3 Overhead Pipe-Catwalk Arch Towers on outer wings
    { x0: -33.2, x1: -30.0, z0: 78.2, z1: 81.8, minY: DECK_Y - 0.5, topY: 30.0, category: 'archLeg' },
    { x0: 30.0, x1: 33.2, z0: 78.2, z1: 81.8, minY: DECK_Y - 0.5, topY: 30.0, category: 'archLeg' },
    { x0: -33.2, x1: -30.0, z0: -39.8, z1: -36.2, minY: DECK_Y - 0.5, topY: 30.0, category: 'archLeg' },
    { x0: 30.0, x1: 33.2, z0: -39.8, z1: -36.2, minY: DECK_Y - 0.5, topY: 30.0, category: 'archLeg' },
    { x0: -33.2, x1: -30.0, z0: -99.8, z1: -96.2, minY: DECK_Y - 0.5, topY: 30.0, category: 'archLeg' },
    { x0: 30.0, x1: 33.2, z0: -99.8, z1: -96.2, minY: DECK_Y - 0.5, topY: 30.0, category: 'archLeg' },
    // Bow Forecastle left/right flanking bulkheads (leaving center ramp x in [-10.5, 10.5] open)
    { x0: -31.5, x1: -10.5, z0: -174.5, z1: -158.0, minY: DECK_Y - 0.5, topY: FORECASTLE_Y + 0.8, category: 'rampWall' },
    { x0: 10.5, x1: 31.5, z0: -174.5, z1: -158.0, minY: DECK_Y - 0.5, topY: FORECASTLE_Y + 0.8, category: 'rampWall' },
    // Forecastle heavy anchor windlasses
    { x0: -21.0, x1: -14.5, z0: -198.0, z1: -188.0, minY: FORECASTLE_Y - 0.5, topY: FORECASTLE_Y + 3.2, category: 'winch' },
    { x0: 14.5, x1: 21.0, z0: -198.0, z1: -188.0, minY: FORECASTLE_Y - 0.5, topY: FORECASTLE_Y + 3.2, category: 'winch' },

    // Below Deck Cargo Hold perimeter walls (y = 6.2..13.5)
    { x0: -25.2, x1: -24.0, z0: -40.5, z1: 66.5, minY: LOWER_DECK_Y - 0.5, topY: DECK_Y - 0.45, category: 'holdWall' },
    { x0: 24.0, x1: 25.2, z0: -40.5, z1: 66.5, minY: LOWER_DECK_Y - 0.5, topY: DECK_Y - 0.45, category: 'holdWall' },
    { x0: -24.5, x1: -7.5, z0: 65.5, z1: 67.0, minY: LOWER_DECK_Y - 0.5, topY: DECK_Y - 0.45, category: 'holdWall' },
    { x0: 7.5, x1: 24.5, z0: 65.5, z1: 67.0, minY: LOWER_DECK_Y - 0.5, topY: DECK_Y - 0.45, category: 'holdWall' },
    { x0: -24.5, x1: -7.5, z0: -41.0, z1: -39.5, minY: LOWER_DECK_Y - 0.5, topY: DECK_Y - 0.45, category: 'holdWall' },
    { x0: 7.5, x1: 24.5, z0: -41.0, z1: -39.5, minY: LOWER_DECK_Y - 0.5, topY: DECK_Y - 0.45, category: 'holdWall' },

    // Main Deck Ramp-Well Hazard Curbs flanking Below-Deck ramp openings
    { x0: -8.3, x1: -7.5, z0: 66.0, z1: 102.0, minY: DECK_Y - 0.2, topY: DECK_Y + 1.25, category: 'rampCurb' },
    { x0: 7.5, x1: 8.3, z0: 66.0, z1: 102.0, minY: DECK_Y - 0.2, topY: DECK_Y + 1.25, category: 'rampCurb' },
    { x0: -8.3, x1: -7.5, z0: -76.0, z1: -40.0, minY: DECK_Y - 0.2, topY: DECK_Y + 1.25, category: 'rampCurb' },
    { x0: 7.5, x1: 8.3, z0: -76.0, z1: -40.0, minY: DECK_Y - 0.2, topY: DECK_Y + 1.25, category: 'rampCurb' },
  ];

  // Above Deck steel support columns on Main Deck (between DECK_Y and UPPER_DECK_Y)
  const upperColumnZ = [78, 48, 24, -6, -30, -62, -98];
  for (const cz of upperColumnZ) {
    for (const side of [-1, 1]) {
      list.push({
        x0: side > 0 ? 10.4 : -11.5,
        x1: side > 0 ? 11.5 : -10.4,
        z0: cz - 0.65,
        z1: cz + 0.65,
        minY: DECK_Y - 0.4,
        topY: UPPER_DECK_Y - 0.55,
        category: 'upperPillar',
      });
      list.push({
        x0: side > 0 ? 21.5 : -22.6,
        x1: side > 0 ? 22.6 : -21.5,
        z0: cz - 0.65,
        z1: cz + 0.65,
        minY: DECK_Y - 0.4,
        topY: UPPER_DECK_Y - 0.55,
        category: 'upperPillar',
      });
    }
  }
  return list;
}

export const DECK_OBSTACLES = buildDeckObstacles();

export function evaluateDeckLocalBounds(z) {
  if (z >= -126) return DECK_HALF_WIDTH;
  if (z >= -174) {
    const t = (-126 - z) / 48;
    return DECK_HALF_WIDTH * (1 - t * 0.25);
  }
  const t = Math.min(1, (-174 - z) / 42);
  return DECK_HALF_WIDTH * 0.75 * (1 - t * 0.76);
}

export function queryUpperDeckY(x, z) {
  const ax = Math.abs(x);
  // Twin longitudinal Above-Deck skyways + ramps
  if (ax >= UPPER_LANE_INNER_X && ax <= UPPER_LANE_OUTER_X) {
    if (z <= UPPER_AFT_RAMP_Z_START && z >= UPPER_AFT_RAMP_Z_END) {
      const t = (UPPER_AFT_RAMP_Z_START - z) / (UPPER_AFT_RAMP_Z_START - UPPER_AFT_RAMP_Z_END);
      return DECK_Y + t * (UPPER_DECK_Y - DECK_Y);
    }
    if (z < UPPER_AFT_RAMP_Z_END && z >= UPPER_FWD_RAMP_Z_START) {
      return UPPER_DECK_Y;
    }
    if (z < UPPER_FWD_RAMP_Z_START && z >= UPPER_FWD_RAMP_Z_END) {
      const t = (UPPER_FWD_RAMP_Z_START - z) / (UPPER_FWD_RAMP_Z_START - UPPER_FWD_RAMP_Z_END);
      return UPPER_DECK_Y - t * (UPPER_DECK_Y - DECK_Y);
    }
  }
  // Two wide Upper Crosswalks spanning across the center gap
  if (ax < UPPER_LANE_INNER_X) {
    if ((z >= 24.0 && z <= 48.0) || (z >= -30.0 && z <= -6.0)) {
      return UPPER_DECK_Y;
    }
  }
  return null;
}

export function queryMainDeckY(x, z) {
  const ax = Math.abs(x);
  // Open rectangular shafts for Below-Deck Entry & Exit Ramps
  if (ax < BELOW_RAMP_HALF_W) {
    if (z > BELOW_AFT_RAMP_Z_END && z < BELOW_AFT_RAMP_Z_START) return null;
    if (z > BELOW_FWD_RAMP_Z_END && z < BELOW_FWD_RAMP_Z_START) return null;
  }
  if (z >= FORECASTLE_RAMP_Z_START) {
    return DECK_Y;
  }
  if (z >= FORECASTLE_RAMP_Z_END) {
    if (ax <= 10.5) {
      const t = (FORECASTLE_RAMP_Z_START - z) / (FORECASTLE_RAMP_Z_START - FORECASTLE_RAMP_Z_END);
      return DECK_Y + t * (FORECASTLE_Y - DECK_Y);
    }
    return DECK_Y;
  }
  return FORECASTLE_Y;
}

export function queryLowerDeckY(x, z) {
  const ax = Math.abs(x);
  if (ax <= BELOW_RAMP_HALF_W) {
    if (z <= BELOW_AFT_RAMP_Z_START && z >= BELOW_AFT_RAMP_Z_END) {
      const t = (BELOW_AFT_RAMP_Z_START - z) / (BELOW_AFT_RAMP_Z_START - BELOW_AFT_RAMP_Z_END);
      return DECK_Y - t * (DECK_Y - LOWER_DECK_Y);
    }
    if (z < BELOW_FWD_RAMP_Z_START && z >= BELOW_FWD_RAMP_Z_END) {
      const t = (BELOW_FWD_RAMP_Z_START - z) / (BELOW_FWD_RAMP_Z_START - BELOW_FWD_RAMP_Z_END);
      return LOWER_DECK_Y + t * (DECK_Y - LOWER_DECK_Y);
    }
  }
  if (ax <= BELOW_HOLD_HALF_W && z <= BELOW_HOLD_Z_MAX && z >= BELOW_HOLD_Z_MIN) {
    return LOWER_DECK_Y;
  }
  return null;
}

export function evaluateDeckElevation(x, z, currentY = null) {
  const upperY = queryUpperDeckY(x, z);
  const mainY = queryMainDeckY(x, z);
  const lowerY = queryLowerDeckY(x, z);

  if (currentY === null) {
    return mainY !== null ? mainY : (lowerY !== null ? lowerY : DECK_Y);
  }

  const candidates = [];
  if (upperY !== null) candidates.push(upperY);
  if (mainY !== null) candidates.push(mainY);
  if (lowerY !== null) candidates.push(lowerY);
  candidates.sort((a, b) => b - a);

  for (let i = 0; i < candidates.length; i++) {
    if (candidates[i] <= currentY + 1.45) {
      return candidates[i];
    }
  }
  return candidates.length > 0 ? candidates[candidates.length - 1] : DECK_Y;
}

export function queryBulwarkAt(z) {
  for (let i = 0; i < BULWARK_WALLS.length; i++) {
    const seg = BULWARK_WALLS[i];
    if (z >= seg.z0 && z <= seg.z1) return true;
  }
  return false;
}

function buildLoftedHullGeometry() {
  const zStations = [];
  for (let i = 0; i <= 56; i++) {
    const t = i / 56;
    zStations.push(202 - t * 420);
  }

  const ringCount = 13;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let s = 0; s < zStations.length; s++) {
    const z = zStations[s];
    const u = s / (zStations.length - 1);

    let halfBeam = 34.8;
    let deckHeight = DECK_Y;
    let keelDrop = -10.5;
    let flare = 1.0;

    if (z > 162) {
      const st = (z - 162) / 40;
      halfBeam = 34.8 * (1 - st * 0.26);
      keelDrop = -10.5 + st * 11.8;
      deckHeight = DECK_Y + st * 2.1;
    } else if (z < -118) {
      const bt = Math.min(1, (-118 - z) / 100);
      halfBeam = 34.8 * Math.pow(Math.max(0.02, 1 - bt * 0.96), 0.72);
      deckHeight = DECK_Y + Math.pow(bt, 1.35) * 6.0;
      keelDrop = -10.5 + Math.pow(bt, 2.2) * 12.2;
      flare = 1.0 + bt * 0.42;
    }

    const bulbBoost = z < -196 ? Math.sin(Math.min(1, (-196 - z) / 22) * Math.PI) * 3.4 : 0;

    const ringPts = [
      [-halfBeam * flare, deckHeight],
      [-halfBeam * (0.97 + 0.03 * flare), deckHeight - 4.8],
      [-halfBeam * 0.92, 3.6],
      [-halfBeam * 0.85 - bulbBoost * 0.45, -1.8],
      [-halfBeam * 0.68, keelDrop * 0.78],
      [-halfBeam * 0.34, keelDrop],
      [0, keelDrop - 0.55],
      [halfBeam * 0.34, keelDrop],
      [halfBeam * 0.68, keelDrop * 0.78],
      [halfBeam * 0.85 + bulbBoost * 0.45, -1.8],
      [halfBeam * 0.92, 3.6],
      [halfBeam * (0.97 + 0.03 * flare), deckHeight - 4.8],
      [halfBeam * flare, deckHeight],
    ];

    for (let r = 0; r < ringCount; r++) {
      positions.push(ringPts[r][0], ringPts[r][1], z);
      const v = r <= 6 ? 1 - r / 6 : 1 - (12 - r) / 6;
      uvs.push(u * 6.0, 1.0 - v * 0.92);
    }
  }

  for (let s = 0; s < zStations.length - 1; s++) {
    for (let r = 0; r < ringCount - 1; r++) {
      const a = s * ringCount + r;
      const b = (s + 1) * ringCount + r;
      const c = (s + 1) * ringCount + (r + 1);
      const d = s * ringCount + (r + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function attachWetDeckRainShader(material, stormUniforms) {
  material.customProgramCacheKey = () => 'wet-deck-rain-v4';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStormTime = stormUniforms.uTime;
    shader.uniforms.uWetnessMaskTex = stormUniforms.uWetnessMaskTex;
    shader.uniforms.uVesselInvTransform = stormUniforms.uVesselInvTransform;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform mat4 uVesselInvTransform;
        varying vec3 vDeckLocalPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vDeckLocalPos = (uVesselInvTransform * modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uStormTime;
        uniform sampler2D uWetnessMaskTex;
        varying vec3 vDeckLocalPos;

        float hashRain(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        float noiseRain(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hashRain(i), hashRain(i + vec2(1.0, 0.0)), f.x),
            mix(hashRain(i + vec2(0.0, 1.0)), hashRain(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        float rainRippleRing(vec2 xz, float time) {
          vec2 cell = floor(xz);
          vec2 local = fract(xz) - 0.5;
          float h = hashRain(cell);
          float cycle = fract(time * 1.45 + h * 7.13);
          vec2 offset = vec2(hashRain(cell + 1.7) - 0.5, hashRain(cell + 9.2) - 0.5) * 0.45;
          float d = length(local - offset);
          return exp(-pow((d - cycle * 0.46) * 18.0, 2.0)) * (1.0 - cycle);
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec2 wetUv = vec2((vDeckLocalPos.x + 34.0) / 68.0, 1.0 - (vDeckLocalPos.z + 160.0) / 310.0);
        vec4 wetSample = texture2D(uWetnessMaskTex, clamp(wetUv, 0.002, 0.998));
        float puddleMicro = noiseRain(vDeckLocalPos.xz * 0.24) * 0.65 + noiseRain(vDeckLocalPos.xz * 0.65) * 0.35;

        float wetnessMask = 0.0;
        if (vDeckLocalPos.y > 11.5 && vDeckLocalPos.y < 19.8) {
          // Main Deck, Forecastle, & Ramps: driven live by 2.5D shallow-water wetness mask + micro puddles
          wetnessMask = clamp(wetSample.b * 0.95 + (puddleMicro - 0.42) * 0.55, 0.0, 1.0);
        } else if (vDeckLocalPos.y <= 11.5) {
          // Below Deck Cargo Hold: wet drainage streams pouring down ramps onto bilge floor
          float rampDrain = exp(-pow((abs(vDeckLocalPos.x)) / 10.5, 2.0))
            * (exp(-pow((vDeckLocalPos.z - 62.0) / 18.0, 2.0)) + exp(-pow((vDeckLocalPos.z + 36.0) / 18.0, 2.0)));
          wetnessMask = clamp(0.28 + puddleMicro * 0.50 + rampDrain * 0.72, 0.0, 1.0);
        } else {
          // Above Deck Skyways: exposed rain slicks & puddles
          wetnessMask = clamp(0.38 + (puddleMicro - 0.28) * 0.95, 0.0, 1.0);
        }

        float ripA = rainRippleRing(vDeckLocalPos.xz * 0.90, uStormTime);
        float ripB = rainRippleRing(vDeckLocalPos.xz * 1.45 + vec2(3.7, 1.9), uStormTime * 1.15);
        float activeRip = (ripA + ripB) * smoothstep(0.45, 0.92, wetnessMask);

        float soakedFactor = smoothstep(0.32, 0.96, wetnessMask);
        diffuseColor.rgb *= mix(1.0, 0.40, soakedFactor);
        roughnessFactor = mix(max(0.46, roughnessFactor), 0.045, clamp(soakedFactor * 0.92 + activeRip * 0.35, 0.0, 0.97));`
      );
  };
}

function attachHullWetnessMask(material, stormUniforms) {
  material.customProgramCacheKey = () => 'hull-wetness-v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStormTime = stormUniforms.uTime;
    shader.uniforms.uVesselInvTransform = stormUniforms.uVesselInvTransform;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform mat4 uVesselInvTransform;
        varying vec3 vHullLocalPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vHullLocalPos = (uVesselInvTransform * modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uStormTime;
        varying vec3 vHullLocalPos;
        float hashHull(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }
        float noiseHull(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hashHull(i), hashHull(i + vec2(1.0, 0.0)), f.x),
            mix(hashHull(i + vec2(0.0, 1.0)), hashHull(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float sprayStreak = noiseHull(vec2(vHullLocalPos.z * 0.14, vHullLocalPos.y * 0.35 - uStormTime * 0.22));
        float splashBand = 1.0 - smoothstep(4.5, 13.5 + sprayStreak * 4.5, vHullLocalPos.y);
        diffuseColor.rgb *= mix(1.0, 0.56, splashBand);
        roughnessFactor = mix(roughnessFactor, 0.11, splashBand * 0.85);`
      );
  };
}

export class CargoVesselWorld {
  constructor(scene, textures) {
    this.textures = textures;
    this.vesselGroup = new THREE.Group();
    scene.add(this.vesselGroup);

    this.radarRotors = [];
    this.propellers = [];
    this.craneSpreaders = [];
    this.strobeLights = [];
    this.deckFloodLights = [];
    this.funnelPositions = [];

    const fallbackBytes = new Uint8Array([0, 0, 110, 0]);
    const fallbackTex = new THREE.DataTexture(fallbackBytes, 1, 1, THREE.RGBAFormat);
    fallbackTex.needsUpdate = true;

    this.stormUniforms = {
      uTime: { value: 0 },
      uWetnessMaskTex: { value: fallbackTex },
      uLightning: { value: 0 },
      uVesselInvTransform: { value: new THREE.Matrix4() },
    };

    this.buildHullShell();
    this.buildBelowDeckHold();
    this.buildAboveDeckSkyways();
    this.buildGunwaleBulwarks();
    this.buildAftWheelhouse();
    this.buildGantryCranes();
    this.buildLashingPipeArches();
    this.buildForecastleHelipad();
  }

  attachWaterMaskTexture(tex) {
    this.stormUniforms.uWetnessMaskTex.value = tex;
  }

  buildHullShell() {
    const hullMat = new THREE.MeshStandardMaterial({
      map: this.textures.hull.albedo,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.09,
      roughnessMap: this.textures.hull.roughness,
      roughness: 0.9,
      metalness: 0.56,
      side: THREE.DoubleSide,
    });
    attachHullWetnessMask(hullMat, this.stormUniforms);
    const hullSolid = new THREE.Mesh(buildLoftedHullGeometry(), hullMat);
    hullSolid.castShadow = true;
    hullSolid.receiveShadow = true;
    this.vesselGroup.add(hullSolid);

    // Twin bronze 5-blade propellers & center steering rudder at aft skeg
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xa47a36, roughness: 0.32, metalness: 0.88 });
    const rudderMat = new THREE.MeshStandardMaterial({ color: 0x5c201a, roughness: 0.55, metalness: 0.45 });
    const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.2, 4.4), rudderMat);
    rudder.position.set(0, -3.5, 194.0);
    this.vesselGroup.add(rudder);

    for (const side of [-1, 1]) {
      const propGroup = new THREE.Group();
      propGroup.position.set(side * 6.8, -4.6, 189.0);
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.7, 2.2, 10), bronzeMat);
      boss.rotation.x = Math.PI / 2;
      propGroup.add(boss);
      for (let b = 0; b < 5; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.7, 0.95), bronzeMat);
        const ang = (b / 5) * Math.PI * 2;
        blade.position.set(Math.cos(ang) * 1.45, Math.sin(ang) * 1.45, 0);
        blade.rotation.z = ang + 0.35;
        blade.rotation.y = 0.42;
        propGroup.add(blade);
      }
      this.vesselGroup.add(propGroup);
      this.propellers.push(propGroup);
    }

    // Recessed Heavy Bow Anchors on Port & Starboard Bow Flare
    const anchorMat = new THREE.MeshStandardMaterial({ color: 0x20252b, roughness: 0.48, metalness: 0.82 });
    for (const side of [-1, 1]) {
      const anchor = new THREE.Group();
      anchor.position.set(side * 15.6, 12.2, -193.0);
      anchor.rotation.z = side * -0.25;
      const shank = new THREE.Mesh(new THREE.BoxGeometry(0.65, 3.8, 0.65), anchorMat);
      const fluke = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 2.8), anchorMat);
      fluke.position.y = -1.6;
      anchor.add(shank, fluke);
      this.vesselGroup.add(anchor);
    }

    // Main flooded cargo steel deck material
    const deckMat = new THREE.MeshStandardMaterial({
      map: this.textures.deck.albedo,
      bumpMap: this.textures.deck.bump,
      bumpScale: 0.06,
      roughnessMap: this.textures.deck.roughness,
      roughness: 0.95,
      metalness: 0.48,
    });
    attachWetDeckRainShader(deckMat, this.stormUniforms);
    this.deckMaterial = deckMat;

    // Modular Main Deck steel slabs leaving two 15m x 36m central ramp openings into the Below Deck Hold!
    const mainSlabs = [
      { w: 68.0, d: 50.0, x: 0, z: 127.0 }, // z: 102..152
      { w: 26.5, d: 36.0, x: -20.75, z: 84.0 }, // z: 66..102 port wing
      { w: 26.5, d: 36.0, x: 20.75, z: 84.0 }, // z: 66..102 stbd wing
      { w: 68.0, d: 106.0, x: 0, z: 13.0 }, // z: -40..66 over Below Deck Hold
      { w: 26.5, d: 36.0, x: -20.75, z: -58.0 }, // z: -76..-40 port wing
      { w: 26.5, d: 36.0, x: 20.75, z: -58.0 }, // z: -76..-40 stbd wing
      { w: 68.0, d: 85.0, x: 0, z: -118.5 }, // z: -161..-76 forward main deck
    ];
    for (const slab of mainSlabs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(slab.w, 0.9, slab.d), deckMat);
      m.position.set(slab.x, DECK_Y - 0.45, slab.z);
      m.receiveShadow = true;
      this.vesselGroup.add(m);
    }

    // Aft stern mooring deck behind wheelhouse
    const sternDeck = new THREE.Mesh(new THREE.BoxGeometry(58.0, 0.9, 48.0), deckMat);
    sternDeck.position.set(0, DECK_Y - 0.45, 176.0);
    sternDeck.receiveShadow = true;
    this.vesselGroup.add(sternDeck);

    // Bow tapering sub-deck under forecastle ramp
    const bowShape = new THREE.Shape();
    bowShape.moveTo(-29.5, 0);
    bowShape.lineTo(29.5, 0);
    bowShape.lineTo(6.5, 58.0);
    bowShape.lineTo(-6.5, 58.0);
    bowShape.closePath();
    const bowExt = new THREE.ExtrudeGeometry(bowShape, { depth: 1.1, bevelEnabled: false });
    bowExt.rotateX(Math.PI / 2);
    const bowSubDeck = new THREE.Mesh(bowExt, deckMat);
    bowSubDeck.position.set(0, DECK_Y + 0.1, -158.0);
    bowSubDeck.receiveShadow = true;
    this.vesselGroup.add(bowSubDeck);
  }

  buildBelowDeckHold() {
    const steelHoldMat = new THREE.MeshStandardMaterial({
      color: 0x202a33,
      roughness: 0.56,
      metalness: 0.66,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.05,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.hazardAlbedo,
      roughness: 0.48,
      metalness: 0.35,
    });
    const cyanGuideMat = new THREE.MeshBasicMaterial({ color: 0x3de8ff });
    const amberCageMat = new THREE.MeshBasicMaterial({ color: 0xffaa38 });

    // Lower Cargo Hold steel deck floor (48m x 106m at y = 6.2)
    const holdFloor = new THREE.Mesh(new THREE.BoxGeometry(49.0, 0.85, 108.0), this.deckMaterial);
    holdFloor.position.set(0, LOWER_DECK_Y - 0.425, 13.0);
    holdFloor.receiveShadow = true;
    this.vesselGroup.add(holdFloor);

    // Side & End Bulkhead Walls enclosing the Below Deck Hold (y = 6.2 .. 13.8)
    for (const side of [-1, 1]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.6, 108.0), steelHoldMat);
      sideWall.position.set(side * 24.45, LOWER_DECK_Y + 3.8, 13.0);
      sideWall.receiveShadow = true;
      this.vesselGroup.add(sideWall);

      // End walls at z = +66 and z = -40 leaving central 15m ramp doorway open
      for (const ez of [66.2, -40.2]) {
        const endWall = new THREE.Mesh(new THREE.BoxGeometry(16.6, 7.6, 0.9), steelHoldMat);
        endWall.position.set(side * 15.8, LOWER_DECK_Y + 3.8, ez);
        this.vesselGroup.add(endWall);
      }
    }

    // Structural Hull Ribs & Overhead Ceiling Girders + Industrial Cage Lights inside Hold
    for (let z = -34; z <= 62; z += 16) {
      const girder = new THREE.Mesh(new THREE.BoxGeometry(48.0, 0.65, 0.85), steelHoldMat);
      girder.position.set(0, DECK_Y - 1.15, z);
      this.vesselGroup.add(girder);

      for (const side of [-1, 1]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.4, 0.75), steelHoldMat);
        rib.position.set(side * 23.7, LOWER_DECK_Y + 3.7, z);
        this.vesselGroup.add(rib);

        // Glowing overhead sodium/amber cage lamp bar
        const lampBar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 0.4), amberCageMat);
        lampBar.position.set(side * 11.5, DECK_Y - 1.52, z);
        this.vesselGroup.add(lampBar);
      }

      const holdLight = new THREE.PointLight(z % 32 === 0 ? 0xffb35c : 0x7fd8ff, 125, 42, 1.5);
      holdLight.position.set(0, DECK_Y - 2.0, z);
      this.vesselGroup.add(holdLight);
    }

    // Two wide 15m steel ramps descending from Main Deck (14.2m) to Below Deck Hold (6.2m)
    const rampSpan = 36.0;
    const drop = DECK_Y - LOWER_DECK_Y; // 8.0m
    const rampLen = Math.hypot(rampSpan, drop);
    const rampAngle = Math.atan2(drop, rampSpan);

    // Aft Entry Down-Ramp: z = 102 (14.2m) -> z = 66 (6.2m)
    const aftRamp = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.75, rampLen), this.deckMaterial);
    aftRamp.position.set(0, (DECK_Y + LOWER_DECK_Y) * 0.5 - 0.35, 84.0);
    aftRamp.rotation.x = -rampAngle;
    aftRamp.receiveShadow = true;
    this.vesselGroup.add(aftRamp);

    // Forward Exit Up-Ramp: z = -40 (6.2m) -> z = -76 (14.2m)
    const fwdRamp = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.75, rampLen), this.deckMaterial);
    fwdRamp.position.set(0, (DECK_Y + LOWER_DECK_Y) * 0.5 - 0.35, -58.0);
    fwdRamp.rotation.x = rampAngle;
    fwdRamp.receiveShadow = true;
    this.vesselGroup.add(fwdRamp);

    // Hazard curbs & illuminated cyan portal beacons flanking both Below-Deck ramp openings on Main Deck
    for (const rCfg of [
      { zMid: 84.0, slopeSign: -1, portalZ: 102.0 },
      { zMid: -58.0, slopeSign: 1, portalZ: -76.0 },
    ]) {
      for (const side of [-1, 1]) {
        const shaftWall = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.35, 36.0), hazardMat);
        shaftWall.position.set(side * 7.85, DECK_Y + 0.58, rCfg.zMid);
        this.vesselGroup.add(shaftWall);

        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.25, rampLen), cyanGuideMat);
        strip.position.set(side * 7.1, (DECK_Y + LOWER_DECK_Y) * 0.5 + 0.15, rCfg.zMid);
        strip.rotation.x = rCfg.slopeSign * rampAngle;
        this.vesselGroup.add(strip);

        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), cyanGuideMat);
        beacon.position.set(side * 7.85, DECK_Y + 1.55, rCfg.portalZ);
        this.vesselGroup.add(beacon);
      }

      const portalGlow = new THREE.PointLight(0x4be3ff, 75, 32, 1.6);
      portalGlow.position.set(0, DECK_Y + 2.4, rCfg.portalZ);
      this.vesselGroup.add(portalGlow);
    }
  }

  buildAboveDeckSkyways() {
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x2e3b46,
      roughness: 0.45,
      metalness: 0.68,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.04,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.hazardAlbedo,
      roughness: 0.45,
      metalness: 0.35,
    });
    const amberGuideMat = new THREE.MeshBasicMaterial({ color: 0xffc438 });

    // Port & Starboard Elevated Skyway Decks (x in +-10.5 .. +-22.5, z in -104..82, y = 21.8)
    for (const side of [-1, 1]) {
      const cx = side * 16.5;
      const laneDeck = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.72, 186.0), this.deckMaterial);
      laneDeck.position.set(cx, UPPER_DECK_Y - 0.36, -11.0);
      laneDeck.castShadow = true;
      laneDeck.receiveShadow = true;
      this.vesselGroup.add(laneDeck);

      // Steel Guardrails along outer edges (x = +-22.3)
      const railSegments = [
        { z0: 48, z1: 82 },
        { z0: -6, z1: 24 },
        { z0: -62, z1: -30 },
        { z0: -104, z1: -76 },
      ];
      for (const seg of railSegments) {
        const len = seg.z1 - seg.z0;
        const cz = (seg.z0 + seg.z1) * 0.5;
        const outerRail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.95, len), hazardMat);
        outerRail.position.set(side * 22.34, UPPER_DECK_Y + 0.47, cz);
        this.vesselGroup.add(outerRail);
      }

      // Inner rails between the two Upper Crosswalks
      for (const seg of [
        { z0: 48, z1: 82 },
        { z0: -6, z1: 24 },
        { z0: -104, z1: -30 },
      ]) {
        const len = seg.z1 - seg.z0;
        const cz = (seg.z0 + seg.z1) * 0.5;
        const innerRail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.85, len), steelMat);
        innerRail.position.set(side * 10.64, UPPER_DECK_Y + 0.42, cz);
        this.vesselGroup.add(innerRail);
      }

      // Aft Up-Ramp (z: 114 -> 82, y: 14.2 -> 21.8) & Forward Down-Ramp (z: -104 -> -136, y: 21.8 -> 14.2)
      const uSpan = 32.0;
      const uRise = UPPER_DECK_Y - DECK_Y; // 7.6m
      const uLen = Math.hypot(uSpan, uRise);
      const uAng = Math.atan2(uRise, uSpan);

      const upRamp = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.72, uLen), this.deckMaterial);
      upRamp.position.set(cx, (DECK_Y + UPPER_DECK_Y) * 0.5 - 0.36, 98.0);
      upRamp.rotation.x = uAng;
      upRamp.castShadow = true;
      upRamp.receiveShadow = true;
      this.vesselGroup.add(upRamp);

      const dnRamp = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.72, uLen), this.deckMaterial);
      dnRamp.position.set(cx, (DECK_Y + UPPER_DECK_Y) * 0.5 - 0.36, -120.0);
      dnRamp.rotation.x = -uAng;
      dnRamp.castShadow = true;
      dnRamp.receiveShadow = true;
      this.vesselGroup.add(dnRamp);

      // Curb strips & amber guide beacons on Above-Deck ramps
      for (const edgeOff of [-5.8, 5.8]) {
        const upCurb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.45, uLen), hazardMat);
        upCurb.position.set(cx + edgeOff, (DECK_Y + UPPER_DECK_Y) * 0.5 + 0.12, 98.0);
        upCurb.rotation.x = uAng;
        this.vesselGroup.add(upCurb);

        const dnCurb = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.45, uLen), hazardMat);
        dnCurb.position.set(cx + edgeOff, (DECK_Y + UPPER_DECK_Y) * 0.5 + 0.12, -120.0);
        dnCurb.rotation.x = -uAng;
        this.vesselGroup.add(dnCurb);
      }

      // Entrance Amber Portal Arch at z = 114 so the Above-Deck climb is unmistakable!
      const archL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.4, 0.55), hazardMat);
      archL.position.set(cx - 5.7, DECK_Y + 2.2, 114.0);
      const archR = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.4, 0.55), hazardMat);
      archR.position.set(cx + 5.7, DECK_Y + 2.2, 114.0);
      const archTop = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.6, 0.65), hazardMat);
      archTop.position.set(cx, DECK_Y + 4.4, 114.0);
      const archLamp = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.25, 0.3), amberGuideMat);
      archLamp.position.set(cx, DECK_Y + 4.0, 114.2);
      this.vesselGroup.add(archL, archR, archTop, archLamp);

      // Heavy Steel Support Columns down to Main Deck
      const upperColumnZ = [78, 48, 24, -6, -30, -62, -98];
      for (const cz of upperColumnZ) {
        for (const px of [side * 10.95, side * 22.05]) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, UPPER_DECK_Y - DECK_Y - 0.5, 0.95), steelMat);
          col.position.set(px, (DECK_Y + UPPER_DECK_Y) * 0.5 - 0.35, cz);
          col.castShadow = true;
          this.vesselGroup.add(col);
        }
      }
    }

    // Two wide Upper Crosswalks connecting Port & Starboard Upper Skyways (z = 24..48 & z = -30..-6)
    for (const cz of [36.0, -18.0]) {
      const span = new THREE.Mesh(new THREE.BoxGeometry(21.2, 0.72, 24.0), this.deckMaterial);
      span.position.set(0, UPPER_DECK_Y - 0.36, cz);
      span.castShadow = true;
      span.receiveShadow = true;
      this.vesselGroup.add(span);

      for (const edgeZ of [-11.8, 11.8]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(21.0, 0.85, 0.3), hazardMat);
        rail.position.set(0, UPPER_DECK_Y + 0.42, cz + edgeZ);
        this.vesselGroup.add(rail);
      }

      const crossLight = new THREE.PointLight(0xffcb80, 90, 48, 1.5);
      crossLight.position.set(0, UPPER_DECK_Y + 4.5, cz);
      this.vesselGroup.add(crossLight);
    }
  }

  buildGunwaleBulwarks() {
    const steelDark = new THREE.MeshStandardMaterial({
      color: 0x26313a,
      roughness: 0.42,
      metalness: 0.72,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.04,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.hazardAlbedo,
      roughness: 0.48,
      metalness: 0.35,
    });
    const firePipeMat = new THREE.MeshStandardMaterial({ color: 0xb6281c, roughness: 0.38, metalness: 0.55 });
    const hydPipeMat = new THREE.MeshStandardMaterial({ color: 0xc99622, roughness: 0.40, metalness: 0.55 });

    for (const seg of BULWARK_WALLS) {
      const len = seg.z1 - seg.z0;
      const cz = (seg.z0 + seg.z1) * 0.5;
      for (const side of [-1, 1]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.9, len), steelDark);
        wall.position.set(side * 34.0, DECK_Y + 0.95, cz);
        wall.castShadow = true;
        wall.receiveShadow = true;
        this.vesselGroup.add(wall);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.25, len), hazardMat);
        cap.position.set(side * 34.0, DECK_Y + 1.95, cz);
        this.vesselGroup.add(cap);
      }
    }

    for (const side of [-1, 1]) {
      const firePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 300, 10), firePipeMat);
      firePipe.rotation.x = Math.PI / 2;
      firePipe.position.set(side * 32.8, DECK_Y + 0.48, -5);
      this.vesselGroup.add(firePipe);

      const hydPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 300, 10), hydPipeMat);
      hydPipe.rotation.x = Math.PI / 2;
      hydPipe.position.set(side * 32.3, DECK_Y + 0.32, -5);
      this.vesselGroup.add(hydPipe);
    }

    const gapCenters = [102, 46, -10, -66, -121];
    for (const gz of gapCenters) {
      for (const side of [-1, 1]) {
        const bentPost = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 1.75, 8), steelDark);
        bentPost.position.set(side * 34.0, DECK_Y + 0.72, gz - 8.5);
        bentPost.rotation.z = side * -0.52;
        bentPost.rotation.x = 0.28;
        this.vesselGroup.add(bentPost);

        const edgeStripe = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 18.0), hazardMat);
        edgeStripe.position.set(side * 33.75, DECK_Y + 0.08, gz);
        this.vesselGroup.add(edgeStripe);
      }
    }

    for (let z = -140; z <= 140; z += 28) {
      for (const side of [-1, 1]) {
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.40, 1.15, 10), steelDark);
        bollard.position.set(side * 32.2, DECK_Y + 0.58, z);
        bollard.castShadow = true;
        this.vesselGroup.add(bollard);

        if (z % 56 === 0) {
          const hoseBox = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.2, 0.9), firePipeMat);
          hoseBox.position.set(side * 33.1, DECK_Y + 0.95, z + 3.5);
          this.vesselGroup.add(hoseBox);
        }
      }
    }
  }

  buildAftWheelhouse() {
    const tower = new THREE.Group();
    tower.position.set(0, DECK_Y, 168.0);
    this.vesselGroup.add(tower);

    const whiteSteel = new THREE.MeshStandardMaterial({
      color: 0xbac4cc,
      roughness: 0.44,
      metalness: 0.34,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.03,
    });
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x202930, roughness: 0.45, metalness: 0.65 });
    const funnelOrange = new THREE.MeshStandardMaterial({ color: 0xb8461c, roughness: 0.46, metalness: 0.35 });
    const windowGlow = new THREE.MeshStandardMaterial({
      color: 0x223644,
      emissive: 0xffb35c,
      emissiveIntensity: 1.5,
      roughness: 0.14,
      metalness: 0.8,
    });

    const tiers = [
      { w: 58, h: 5.4, d: 32, y: 2.7, z: 0 },
      { w: 52, h: 5.0, d: 28, y: 7.9, z: 1.0 },
      { w: 46, h: 4.8, d: 24, y: 12.8, z: 1.8 },
      { w: 40, h: 4.6, d: 20, y: 17.5, z: 2.6 },
      { w: 34, h: 4.4, d: 17, y: 22.0, z: 3.4 },
    ];
    for (const t of tiers) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), whiteSteel);
      blk.position.set(0, t.y, t.z);
      blk.castShadow = true;
      blk.receiveShadow = true;
      tower.add(blk);

      const win = new THREE.Mesh(new THREE.BoxGeometry(t.w - 4.0, 1.2, 0.35), windowGlow);
      win.position.set(0, t.y + 0.6, t.z - t.d * 0.5 - 0.08);
      tower.add(win);
    }

    for (const side of [-1, 1]) {
      for (let tierIdx = 0; tierIdx < 4; tierIdx++) {
        const stair = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 6.2), darkTrim);
        stair.position.set(side * (24 - tierIdx * 2.5), 5.2 + tierIdx * 4.8, -11.5 + tierIdx * 1.4);
        stair.rotation.x = 0.68;
        tower.add(stair);
      }
    }

    const helmWing = new THREE.Mesh(new THREE.BoxGeometry(62, 4.2, 12), whiteSteel);
    helmWing.position.set(0, 26.3, 1.0);
    helmWing.castShadow = true;
    tower.add(helmWing);

    const helmGlass = new THREE.Mesh(new THREE.BoxGeometry(56, 1.9, 0.4), windowGlow);
    helmGlass.position.set(0, 26.6, -5.05);
    tower.add(helmGlass);

    const portNavMat = new THREE.MeshBasicMaterial({ color: 0xff241c });
    const stbdNavMat = new THREE.MeshBasicMaterial({ color: 0x1aff66 });
    const portLamp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 1.2), portNavMat);
    portLamp.position.set(-31.2, 27.2, -3.5);
    tower.add(portLamp);
    const portGlow = new THREE.PointLight(0xff241c, 16, 40, 2);
    portGlow.position.copy(portLamp.position);
    tower.add(portGlow);

    const stbdLamp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 1.2), stbdNavMat);
    stbdLamp.position.set(31.2, 27.2, -3.5);
    tower.add(stbdLamp);
    const stbdGlow = new THREE.PointLight(0x1aff66, 16, 40, 2);
    stbdGlow.position.copy(stbdLamp.position);
    tower.add(stbdGlow);

    for (const sx of [-11.5, 11.5]) {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 2.2, 10), darkTrim);
      ped.position.set(sx, 29.5, 1.2);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.0, 14, 12), whiteSteel);
      dome.position.set(sx, 32.0, 1.2);
      tower.add(ped, dome);
    }

    const mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.9, 17.0, 8), darkTrim);
    mastPole.position.set(0, 36.5, 1.2);
    tower.add(mastPole);

    for (let i = 0; i < 2; i++) {
      const radarArm = new THREE.Mesh(new THREE.BoxGeometry(6.4 - i * 1.6, 0.4, 0.55), whiteSteel);
      radarArm.position.set(0, 37.5 + i * 4.5, 1.2);
      tower.add(radarArm);
      this.radarRotors.push(radarArm);
    }

    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b1e });
    const mastBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), beaconMat);
    mastBeacon.position.set(0, 45.2, 1.2);
    tower.add(mastBeacon);
    const mastLight = new THREE.PointLight(0xff2b1e, 22, 62, 2);
    mastLight.position.copy(mastBeacon.position);
    tower.add(mastLight);
    this.strobeLights.push({ light: mastLight, bulb: mastBeacon, phase: 0.0, peakIntensity: 24 });

    for (const side of [-1, 1]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.9, 12.5, 14), funnelOrange);
      stack.position.set(side * 9.5, 29.0, 11.5);
      stack.castShadow = true;
      tower.add(stack);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.45, 1.9, 14), darkTrim);
      cap.position.set(side * 9.5, 35.8, 11.5);
      tower.add(cap);

      this.funnelPositions.push(new THREE.Vector3(side * 9.5, DECK_Y + 36.8, 168.0 + 11.5));
    }

    for (const side of [-1, 1]) {
      for (const lz of [2.0, 10.5]) {
        const boat = new THREE.Mesh(new THREE.CapsuleGeometry(1.5, 5.4, 6, 10), funnelOrange);
        boat.rotation.x = Math.PI / 2;
        boat.position.set(side * 30.8, 12.0, lz);
        boat.castShadow = true;
        tower.add(boat);
      }
    }

    const aftFlood = new THREE.SpotLight(0xffc278, 320, 175, Math.PI * 0.36, 0.55, 1.32);
    aftFlood.position.set(0, 28.0, -5.0);
    aftFlood.target.position.set(0, 0, -64);
    tower.add(aftFlood, aftFlood.target);
    this.deckFloodLights.push(aftFlood);
  }

  buildGantryCranes() {
    const craneZList = [112, 52, -8, -68, -128];
    const yellowPaint = new THREE.MeshStandardMaterial({
      color: 0xc88418,
      roughness: 0.42,
      metalness: 0.55,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.04,
    });
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x252c33, roughness: 0.45, metalness: 0.72 });
    const lampLensMat = new THREE.MeshBasicMaterial({ color: 0xffe4aa });

    craneZList.forEach((cz, idx) => {
      const crane = new THREE.Group();
      crane.position.set(0, DECK_Y, cz);
      this.vesselGroup.add(crane);

      for (const side of [-1, 1]) {
        const legFootX = side * 31.8;
        const legFwd = new THREE.Mesh(new THREE.BoxGeometry(1.8, 28.0, 1.8), yellowPaint);
        legFwd.position.set(legFootX, 14.0, -2.8);
        legFwd.rotation.x = -0.10;
        legFwd.castShadow = true;
        crane.add(legFwd);

        const legAft = new THREE.Mesh(new THREE.BoxGeometry(1.8, 28.0, 1.8), yellowPaint);
        legAft.position.set(legFootX, 14.0, 2.8);
        legAft.rotation.x = 0.10;
        legAft.castShadow = true;
        crane.add(legAft);

        const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.9, 6.2), steelDark);
        tieBeam.position.set(legFootX, 15.2, 0);
        crane.add(tieBeam);

        const bogie = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.1, 8.2), steelDark);
        bogie.position.set(legFootX, 1.05, 0);
        bogie.castShadow = true;
        crane.add(bogie);
      }

      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(86.0, 2.8, 4.0), yellowPaint);
      crossBeam.position.set(0, 27.6, 0);
      crossBeam.castShadow = true;
      crane.add(crossBeam);

      const crownTower = new THREE.Mesh(new THREE.BoxGeometry(18.0, 4.2, 3.2), yellowPaint);
      crownTower.position.set(0, 30.8, 0);
      crane.add(crownTower);

      const cab = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.2, 4.4), steelDark);
      cab.position.set(idx % 2 === 0 ? -14.0 : 14.0, 30.2, 0);
      crane.add(cab);

      // Suspended spreader raised cleanly above Upper Skyway traffic
      const spreaderRig = new THREE.Group();
      spreaderRig.position.set(((idx % 3) - 1) * 8.0, 26.4, 0);
      crane.add(spreaderRig);

      for (const cx of [-3.2, 3.2]) {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.2, 6), steelDark);
        cable.position.set(cx, -2.6, 0);
        spreaderRig.add(cable);
      }
      const spreaderBeam = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.85, 3.0), yellowPaint);
      spreaderBeam.position.set(0, -5.2, 0);
      spreaderBeam.castShadow = true;
      spreaderRig.add(spreaderBeam);
      this.craneSpreaders.push({ rig: spreaderRig, phase: idx * 1.4 });

      for (const side of [-1, 1]) {
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3222 }));
        bulb.position.set(side * 42.2, 29.2, 0);
        crane.add(bulb);
        const pLight = new THREE.PointLight(0xff3222, 10, 36, 2);
        pLight.position.copy(bulb.position);
        crane.add(pLight);
        this.strobeLights.push({ light: pLight, bulb, phase: idx * 0.8 + side * 0.4, peakIntensity: 14 });
      }

      for (const lx of [-13.5, 13.5]) {
        const spot = new THREE.SpotLight(idx % 2 === 0 ? 0xffbe6b : 0xbce3ff, 290, 145, Math.PI * 0.46, 0.58, 1.32);
        spot.position.set(lx, 26.0, 0);
        spot.target.position.set(lx * 0.85, 0, -8);
        crane.add(spot, spot.target);
        this.deckFloodLights.push(spot);

        const pod = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 1.0), lampLensMat);
        pod.position.set(lx, 26.15, 0);
        crane.add(pod);
      }
    });
  }

  buildLashingPipeArches() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b4752, roughness: 0.48, metalness: 0.68 });
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0xb5531f, roughness: 0.42, metalness: 0.55 });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.hazardAlbedo,
      roughness: 0.48,
      metalness: 0.35,
    });

    for (const bz of [80, -38, -98]) {
      const arch = new THREE.Group();
      arch.position.set(0, DECK_Y, bz);
      this.vesselGroup.add(arch);

      for (const side of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(2.2, 14.8, 2.2), steelMat);
        col.position.set(side * 31.6, 7.4, 0);
        col.castShadow = true;
        arch.add(col);
      }

      const spanDeck = new THREE.Mesh(new THREE.BoxGeometry(65.0, 0.9, 2.8), steelMat);
      spanDeck.position.set(0, 14.8, 0);
      spanDeck.castShadow = true;
      arch.add(spanDeck);

      const handrail = new THREE.Mesh(new THREE.BoxGeometry(64.0, 1.1, 0.25), hazardMat);
      handrail.position.set(0, 15.8, 1.3);
      arch.add(handrail);

      const overheadPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 65.0, 10), pipeMat);
      overheadPipe.rotation.z = Math.PI / 2;
      overheadPipe.position.set(0, 14.0, -0.8);
      arch.add(overheadPipe);
    }
  }

  buildForecastleHelipad() {
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x26313a, roughness: 0.44, metalness: 0.68 });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.hazardAlbedo,
      roughness: 0.45,
      metalness: 0.35,
    });

    const rampLen = 16.8;
    const rampRise = FORECASTLE_Y - DECK_Y;
    const rampSlope = Math.atan2(rampRise, 16.0);
    const rampDeck = new THREE.Mesh(new THREE.BoxGeometry(21.0, 0.85, rampLen), this.deckMaterial);
    rampDeck.position.set(0, (DECK_Y + FORECASTLE_Y) * 0.5 - 0.4, -166.0);
    rampDeck.rotation.x = rampSlope;
    rampDeck.receiveShadow = true;
    this.vesselGroup.add(rampDeck);

    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.95, rampLen), hazardMat);
      curb.position.set(side * 10.5, (DECK_Y + FORECASTLE_Y) * 0.5 + 0.16, -166.0);
      curb.rotation.x = rampSlope;
      this.vesselGroup.add(curb);
    }

    const forePlat = new THREE.Mesh(new THREE.BoxGeometry(40.0, 4.6, 38.0), steelDark);
    forePlat.position.set(0, FORECASTLE_Y - 2.3, -193.0);
    forePlat.receiveShadow = true;
    this.vesselGroup.add(forePlat);

    const heliPadMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.helipadAlbedo,
      roughness: 0.35,
      metalness: 0.25,
      emissive: 0x164424,
      emissiveIntensity: 0.65,
    });
    const heliCircle = new THREE.Mesh(new THREE.CircleGeometry(9.6, 36), heliPadMat);
    heliCircle.rotation.x = -Math.PI / 2;
    heliCircle.position.set(0, FORECASTLE_Y + 0.05, -192.0);
    heliCircle.receiveShadow = true;
    this.vesselGroup.add(heliCircle);

    const greenLamp = new THREE.MeshBasicMaterial({ color: 0x3dff88 });
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const marker = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), greenLamp);
      marker.position.set(Math.cos(ang) * 10.0, FORECASTLE_Y + 0.18, -192.0 + Math.sin(ang) * 10.0);
      this.vesselGroup.add(marker);
    }

    const heliSpot = new THREE.SpotLight(0x88ffaa, 280, 95, Math.PI * 0.44, 0.62, 1.35);
    heliSpot.position.set(0, FORECASTLE_Y + 16.5, -207.5);
    heliSpot.target.position.set(0, FORECASTLE_Y, -191.0);
    this.vesselGroup.add(heliSpot, heliSpot.target);

    const breakwater = new THREE.Mesh(new THREE.BoxGeometry(22.0, 3.8, 1.5), steelDark);
    breakwater.position.set(0, FORECASTLE_Y + 1.9, -208.5);
    this.vesselGroup.add(breakwater);

    for (const side of [-1, 1]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 16.5, 8), steelDark);
      mast.position.set(side * 12.0, FORECASTLE_Y + 8.2, -206.5);
      this.vesselGroup.add(mast);

      const winch = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 4.2, 14), steelDark);
      winch.rotation.z = Math.PI / 2;
      winch.position.set(side * 17.5, FORECASTLE_Y + 1.4, -193.0);
      this.vesselGroup.add(winch);
    }
    const bowCrossbar = new THREE.Mesh(new THREE.BoxGeometry(25.0, 0.85, 0.85), hazardMat);
    bowCrossbar.position.set(0, FORECASTLE_Y + 16.2, -206.5);
    this.vesselGroup.add(bowCrossbar);
  }

  update(time, buoyancy, lightningPower = 0) {
    this.vesselGroup.position.set(buoyancy.swayX || 0, buoyancy.heave, buoyancy.swayZ || 0);
    this.vesselGroup.rotation.order = 'YXZ';
    this.vesselGroup.rotation.y = buoyancy.yaw;
    this.vesselGroup.rotation.x = buoyancy.pitch;
    this.vesselGroup.rotation.z = buoyancy.roll;
    this.vesselGroup.updateMatrixWorld();
    this.stormUniforms.uVesselInvTransform.value.copy(this.vesselGroup.matrixWorld).invert();

    this.stormUniforms.uTime.value = time;
    this.stormUniforms.uLightning.value = lightningPower;

    for (let i = 0; i < this.radarRotors.length; i++) {
      this.radarRotors[i].rotation.y = time * (2.4 + i * 0.9);
    }
    for (let i = 0; i < this.propellers.length; i++) {
      this.propellers[i].rotation.z = time * 4.5 * (i === 0 ? 1 : -1);
    }

    for (const entry of this.craneSpreaders) {
      entry.rig.rotation.z = -buoyancy.roll * 0.78 + Math.sin(time * 1.45 + entry.phase) * 0.06;
      entry.rig.rotation.x = -buoyancy.pitch * 0.62 + Math.cos(time * 1.1 + entry.phase) * 0.04;
    }

    for (const strobe of this.strobeLights) {
      const pulse = Math.pow(Math.max(0, Math.sin(time * 3.1 + strobe.phase)), 8);
      strobe.light.intensity = 1.2 + pulse * strobe.peakIntensity;
      strobe.bulb.scale.setScalar(0.85 + pulse * 0.55);
    }
  }
}
