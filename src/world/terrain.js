/* =============================================================================
   The drained seabed.
   A single analytic height field drives both the mesh and player collision, so
   the ground you see is exactly the ground you stand on.

   Composition, from the middle outward:
     · the nave       — a soft sand corridor leading north to the Drowned Gate
     · dune fields    — low rolling sand with ripples, shell and pebble drift
     · terraces       — stepped rock shelves (the reference "mushroom plateaus")
     · the chasm      — a deep rift in the east with light falling into it
     · basin walls    — rock rising into the cavern rim, lost in haze
   ========================================================================== */

import * as THREE from 'three';
import { fbm2, ridge2, noise2, smoothstep, lerp, clamp, makeRng } from '../core/rng.js';
import { NOISE, CAUSTICS, ATMOS, LIGHTING } from '../core/glsl.js';
import { PAL } from '../core/palette.js';
import { WORLD_RADIUS } from './levelData.js';

/** Distance from origin to the eastern rift's centre line. */
function chasmCenter(z) {
  return 86 + Math.sin(z * 0.013) * 22 + Math.sin(z * 0.041 + 1.7) * 7;
}

export function heightAt(x, z) {
  const d = Math.hypot(x, z);

  // ---- broad basin -------------------------------------------------------
  let h = -0.4 + (fbm2(x * 0.011, z * 0.011, 4) - 0.5) * 11.0;
  h += (fbm2(x * 0.041 + 31.7, z * 0.041 - 11.3, 3) - 0.5) * 2.6;

  // ---- the nave: a soft, walkable sand corridor ------------------------
  const nave = Math.exp(-(x * x) / (2 * 27 * 27)) * smoothstep(-150, -95, z);
  const naveSmooth = nave * (1 - smoothstep(95, 140, z));
  h = lerp(h, h * 0.42 - 0.6, naveSmooth * 0.82);

  // ---- dune swells -------------------------------------------------------
  const dunes = fbm2(x * 0.026 - 8.2, z * 0.026 + 4.4, 3);
  h += (dunes - 0.5) * 3.1 * (1 - naveSmooth * 0.7);

  // ---- rock terraces -----------------------------------------------------
  // low-frequency ridges that step upward toward the rim
  const ter = ridge2(x * 0.017 + 5.1, z * 0.017 - 3.3, 3);
  const terMask = smoothstep(34, 120, d) * (1 - naveSmooth) * smoothstep(0.35, 0.85, ter);
  h += terMask * 10.0 * smoothstep(0.2, 0.9, ter);

  // ---- the eastern chasm -------------------------------------------------
  const cx = chasmCenter(z);
  const cw = 17 + 7 * noise2(z * 0.02, 3.3);
  const chasm = smoothstep(cw, cw * 0.35, Math.abs(x - cx));
  // a mouth that opens as it goes north, and closes to the south
  const chasmReach = smoothstep(120, 70, z) * smoothstep(-190, -150, z);
  const chasmDepth = 46 + 16 * fbm2(z * 0.03, 9.1, 3);
  h -= chasm * chasmReach * chasmDepth;
  // stepped shoulder so the lip reads as stratified rock
  h += smoothstep(cw * 2.6, cw * 1.05, Math.abs(x - cx)) * chasmReach * 4.2;

  // ---- a second, shallower western ravine --------------------------------
  const wx = -104 + Math.sin(z * 0.02) * 14;
  const wchasm = smoothstep(13, 4.5, Math.abs(x - wx));
  h -= wchasm * smoothstep(60, 10, z) * smoothstep(-130, -90, z) * 22;

  // ---- basin walls: a low rock rim, well below the water line, so the sea
  //      stays visible above it as the ceiling of the world -----------------
  const wall = smoothstep(112, 178, d);
  h += wall * (6.5 + 9.0 * fbm2(x * 0.012 + 2.2, z * 0.012 - 9.9, 4));
  h += smoothstep(170, 200, d) * 9;

  // ---- fine detail -------------------------------------------------------
  h += (fbm2(x * 0.13, z * 0.13, 2) - 0.5) * 0.55;

  return h;
}

/** Analytic-ish normal by finite differences — used for scattering and walking. */
export function normalAt(x, z, eps = 1.2) {
  const hL = heightAt(x - eps, z);
  const hR = heightAt(x + eps, z);
  const hD = heightAt(x, z - eps);
  const hU = heightAt(x, z + eps);
  const n = new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
  return n;
}

export function slopeAt(x, z) {
  return normalAt(x, z, 2.0).y;
}

/* ------------------------------------------------------------------------- */

const TERRAIN_VERT = /* glsl */ `
${NOISE}
uniform float uTime;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vViewDir;
varying float vHeight;
varying float vSlope;

void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - wp.xyz);
  vHeight = wp.y;
  vSlope = vNormalW.y;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const TERRAIN_FRAG = /* glsl */ `
${NOISE}
${CAUSTICS}
${ATMOS}
${LIGHTING}

uniform vec3 uSandLight;
uniform vec3 uSandDark;
uniform vec3 uRockWarm;
uniform vec3 uRockCool;
uniform vec3 uMoss;

varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vViewDir;
varying float vHeight;
varying float vSlope;

void main(){
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(vViewDir);
  vec2 p = vWorld.xz;

  // ---------------- macro zoning -------------------------------------------
  float rockZone = fbm2(p * 0.021 + 3.7, 4);
  float rock = smoothstep(0.86, 0.44, vSlope);                 // steep = rock
  rock = max(rock, smoothstep(0.53, 0.66, rockZone));           // patches = rock
  rock = max(rock, smoothstep(14.0, 30.0, vHeight));            // rim = rock
  rock = clamp(rock, 0.0, 1.0);

  // ---------------- sand ----------------------------------------------------
  // wind ripples: two crossing wave sets compressed by a slow warp
  float warp = fbm2(p * 0.32, 3) * 3.2;
  float rippleA = sin(p.x * 2.6 + p.y * 0.9 + warp * 2.0);
  float rippleB = sin(p.y * 3.1 - p.x * 0.7 + warp * 1.7);
  float ripple = (rippleA * 0.55 + rippleB * 0.45) * 0.5 + 0.5;
  ripple = pow(ripple, 2.2);

  float grain = vnoise2(p * 34.0) * 0.6 + vnoise2(p * 91.0) * 0.4;
  float patchN = fbm2(p * 0.11 + 9.1, 4);

  vec3 sand = mix(uSandDark, uSandLight, smoothstep(0.25, 0.75, patchN));
  sand *= 0.9 + 0.16 * ripple;
  sand *= 0.92 + 0.13 * grain;
  // shell / pebble speckle
  float speck = smoothstep(0.74, 0.98, vnoise2(p * 7.3 + 1.7));
  sand = mix(sand, vec3(0.93, 0.92, 0.88), speck * 0.55);
  // cooling toward the deep water in distance handled by atmosphere

  // ---------------- rock ----------------------------------------------------
  // stratified bedding planes with crevice shading
  float strata = fract((vWorld.y + fbm2(p * 0.06, 3) * 3.2) * 0.33);
  float band = smoothstep(0.0, 0.22, strata) * smoothstep(1.0, 0.72, strata);
  vec3 rockCol = mix(uRockCool, uRockWarm, 0.35 + 0.5 * fbm2(p * 0.045 + 11.0, 3));
  rockCol *= 0.76 + 0.36 * band;
  rockCol *= 0.82 + 0.3 * vnoise3(vWorld * 0.55);

  // crack network
  float cr = ridgef(p * 0.19);
  rockCol *= 1.0 - cr * 0.42;

  // algae film on upward rock faces
  float algae = smoothstep(0.35, 0.95, N.y) * smoothstep(0.35, 0.7, fbm2(p * 0.07 + 4.4, 3));
  rockCol = mix(rockCol, uMoss, algae * 0.6);

  vec3 albedo = mix(sand, rockCol, rock);

  // dark silt pooling in the low basins
  float silt = smoothstep(2.0, -14.0, vHeight) * smoothstep(0.55, 1.0, vSlope);
  albedo *= 1.0 - silt * 0.35;

  // ---------------- shading -------------------------------------------------
  vec3 Ndetail = N;
  // ripple micro-normal (only on sand) — cheap derivative of the wave function
  float rdx = cos(p.x * 2.6 + p.y * 0.9 + warp * 2.0) * 2.6;
  float rdz = cos(p.y * 3.1 - p.x * 0.7 + warp * 1.7) * 3.1;
  Ndetail = normalize(N + vec3(-rdx, 0.0, -rdz) * 0.045 * (1.0 - rock) * ripple);

  float ao = 1.0;
  ao *= 0.68 + 0.32 * band;
  ao *= 1.0 - cr * 0.3 * rock;
  ao *= 0.85 + 0.15 * (0.5 + 0.5 * N.y);

  vec3 col = shadeSurface(
    albedo, Ndetail, V, vWorld,
    0.42 * rock + 0.75 * (1.0 - rock),
    0.35 + 0.9 * rock,
    1.05,
    0.28,
    0.0,
    ao);

  // damp sheen on the silt flats — a soft blue grazing reflection
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
  col += uWaterColor * fres * 0.35 * (1.0 - rock);

  // sand scatters a little subsurface warmth
  col += uSandLight * 0.06 * (1.0 - rock);

  col = applyAtmos(col, vWorld, -V);
  gl_FragColor = vec4(col, 1.0);
}
`;

// small helper used inside the rock shading above
const RIDGE_HELPER = /* glsl */ `
float ridgef(vec2 p){
  float n = vnoise2(p);
  return pow(1.0 - abs(n * 2.0 - 1.0), 3.0);
}
`;

export function buildTerrain() {
  const group = new THREE.Group();
  group.name = 'terrain';

  const RES = 236;
  const R = WORLD_RADIUS;
  const count = (RES + 1) * (RES + 1);
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const indices = [];

  // radially-warped grid: dense in the play area, coarser out at the walls
  const warp = (u) => Math.sign(u) * Math.pow(Math.abs(u), 1.75) * R;
  let k = 0;
  for (let j = 0; j <= RES; j++) {
    const v = (j / RES) * 2 - 1;
    const z = warp(v);
    for (let i = 0; i <= RES; i++) {
      const u = (i / RES) * 2 - 1;
      const x = warp(u);
      positions[k * 3 + 0] = x;
      positions[k * 3 + 1] = heightAt(x, z);
      positions[k * 3 + 2] = z;
      uvs[k * 2 + 0] = x * 0.01;
      uvs[k * 2 + 1] = z * 0.01;
      k++;
    }
  }
  for (let j = 0; j < RES; j++) {
    for (let i = 0; i < RES; i++) {
      const a = j * (RES + 1) + i;
      const b = a + 1;
      const c = a + (RES + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    vertexShader: TERRAIN_VERT,
    fragmentShader: RIDGE_HELPER + TERRAIN_FRAG,
    uniforms: {
      uTime: { value: 0 },
      ...ATMOS_UNIFORMS(),
      ...LIGHT_UNIFORMS(),
      uSandLight: { value: new THREE.Color(PAL.sandLight) },
      uSandDark: { value: new THREE.Color(PAL.sandDark) },
      uRockWarm: { value: new THREE.Color(PAL.rockWarm) },
      uRockCool: { value: new THREE.Color(PAL.rockCool) },
      uMoss: { value: new THREE.Color(0x4d6b52) },
    },
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'seabed';
  mesh.frustumCulled = false;
  mesh.receiveShadow = false;
  group.add(mesh);
  group.userData.material = mat;
  group.userData.mesh = mesh;
  return group;
}

/* shared uniform factory helpers, imported by every material module */
export function ATMOS_UNIFORMS() {
  return {
    uCamPos: { value: new THREE.Vector3() },
    uFogDepth: { value: new THREE.Color(PAL.fogAbyss) },
    uFogMid: { value: new THREE.Color(PAL.waterDeep) },
    uFogLight: { value: new THREE.Color(PAL.waterLight) },
    uFogDensity: { value: 0.0052 },
  };
}

export function LIGHT_UNIFORMS() {
  return {
    uSunDir: { value: new THREE.Vector3(-0.18, 1.0, 0.14).normalize() },
    uSunColor: { value: new THREE.Color(0xbdf6ff) },
    uWaterColor: { value: new THREE.Color(PAL.waterMid) },
    uDeepColor: { value: new THREE.Color(0x0b3a52) },
    uBounceColor: { value: new THREE.Color(0xc9b48a) },
    uCausticStrength: { value: 1.0 },
  };
}
