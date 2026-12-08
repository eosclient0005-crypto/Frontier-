/* =============================================================================
   Rock architecture.
   · limestone masses (noise-displaced icospheres, stratified, algae-filmed)
   · cave arches spanning the nave
   · the rim wall: a ring of colossal stacks that closes the basin
   · the Drowned Gate: a half-sunk carved archway with runes that answer light
   ========================================================================== */

import * as THREE from 'three';
import { NOISE, CAUSTICS, ATMOS, LIGHTING } from '../core/glsl.js';
import { PAL } from '../core/palette.js';
import { makeRng, fbm3, smoothstep } from '../core/rng.js';
import { heightAt, ATMOS_UNIFORMS, LIGHT_UNIFORMS } from './terrain.js';
import { ROCKS, ARCHES, RIM_ARCHES } from './levelData.js';

/* --------------------------------------------------------------------------
   materials
   ----------------------------------------------------------------------- */

export const ROCK_VERT = /* glsl */ `
#include <common>
${NOISE}
uniform float uTime;
uniform float uDisplace;
uniform float uSeed;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vViewDir;
varying vec3 vLocal;

void main(){
  vec3 p = position;
  vec3 n = normalize(normal);

  #ifdef USE_INSTANCING
    mat3 im = mat3(instanceMatrix);
    vec3 lp = p;
  #else
    vec3 lp = p;
  #endif

  // domain-warped displacement in local space so every rock differs
  vec3 warp = vec3(
    fbm3(p * 1.7 + uSeed, 3),
    fbm3(p * 1.7 + uSeed + 17.3, 3),
    fbm3(p * 1.7 + uSeed + 41.7, 3)
  ) - 0.5;
  float lumps = fbm3(p * 3.4 + uSeed * 1.7, 4) - 0.5;
  float detail = fbm3(p * 9.0 + uSeed * 2.3, 3) - 0.5;
  p += n * (warp * 0.55 + lumps * 0.32 + detail * 0.075) * uDisplace;

  vLocal = p;

  #ifdef USE_INSTANCING
    vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * im * n);
  #else
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * n);
  #endif
  vWorld = wp.xyz;
  vViewDir = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const ROCK_FRAG = /* glsl */ `
#include <common>
${NOISE}
${CAUSTICS}
${ATMOS}
${LIGHTING}
uniform vec3 uRockWarm;
uniform vec3 uRockCool;
uniform vec3 uMoss;
uniform vec3 uBarnacle;
uniform vec3 uCoralline;
uniform float uGlow;

varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vViewDir;
varying vec3 vLocal;

void main(){
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(vViewDir);
  vec3 p = vWorld;

  // ---------------- stratification ------------------------------------
  float str = fract((p.y * 0.55 + fbm2(p.xz * 0.09, 3) * 5.0) * 0.42);
  float band = smoothstep(0.03, 0.22, str) * smoothstep(1.0, 0.7, str);

  // ---------------- colour --------------------------------------------
  float tint = fbm2(p.xz * 0.04 + fbm2(p.xz * 0.11, 2) * 2.0, 4);
  vec3 albedo = mix(uRockCool, uRockWarm, smoothstep(0.25, 0.8, tint));
  albedo *= 0.72 + 0.42 * band;
  albedo *= 0.85 + 0.3 * vnoise3(p * 0.9);
  albedo *= 0.9 + 0.2 * vnoise3(p * 4.1);

  // ---------------- surface growth ------------------------------------
  float upness = smoothstep(0.15, 0.9, N.y);
  float mossMask = upness * smoothstep(0.4, 0.75, fbm2(p.xz * 0.22 + 7.1, 3));
  albedo = mix(albedo, uMoss, mossMask * 0.55);

  // encrusting barnacle/calcite patches on the flanks
  float barn = smoothstep(0.72, 0.95, vnoise2(p.xz * 2.4 + p.y * 0.8));
  albedo = mix(albedo, uBarnacle, barn * 0.35 * smoothstep(-0.2, 0.6, N.y));

  // coralline algae: the vivid pink/violet crust that makes a reef rock read
  float coralline = fbm2(p.xz * 0.34 + p.y * 0.11 + 5.7, 3);
  float corallineMask = smoothstep(0.50, 0.78, coralline) * upness;
  vec3 corallineCol = mix(uCoralline, vec3(0.78, 0.42, 0.92), smoothstep(0.6, 0.95, coralline));
  albedo = mix(albedo, corallineCol, corallineMask * 0.62);

  // everything that faces down is in cold shadow, stained with silt
  float under = smoothstep(0.1, -0.7, N.y);
  albedo = mix(albedo, albedo * vec3(0.5, 0.62, 0.72), under * 0.6);

  // ---------------- crevice occlusion ---------------------------------
  float crack = pow(1.0 - abs(vnoise3(p * 1.35) * 2.0 - 1.0), 5.0);
  float crev = smoothstep(0.62, 1.0, crack);
  float ao = (0.62 + 0.38 * band) * (1.0 - crev * 0.5) * (0.78 + 0.22 * upness);

  vec3 col = shadeSurface(albedo, N, V, p, 0.72, 0.28, 0.95, 0.4, 0.0, ao);

  // damp film / grazing sheen
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
  col += uWaterColor * fres * 0.22;

  // the gate's runes breathe a slow cyan light
  col += vec3(0.35, 0.95, 1.0) * uGlow;

  col = applyAtmos(col, p, -V);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function rockMaterial({ glow = 0.0, displace = 1.0, seed = 0 } = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: ROCK_VERT,
    fragmentShader: ROCK_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uDisplace: { value: displace },
      uSeed: { value: seed },
      uRockWarm: { value: new THREE.Color(PAL.rockWarm) },
      uRockCool: { value: new THREE.Color(PAL.rockCool) },
      uMoss: { value: new THREE.Color(0x3f5a44) },
      uBarnacle: { value: new THREE.Color(0xd8cbb2) },
      uCoralline: { value: new THREE.Color(0xd9468f) },
      uGlow: { value: glow },
      ...ATMOS_UNIFORMS(),
      ...LIGHT_UNIFORMS(),
    },
  });
}

/* --------------------------------------------------------------------------
   geometry
   ----------------------------------------------------------------------- */

/** A lumpy boulder. Detail 3 gives ~1280 tris, cheap enough to instance. */
export function boulderGeometry(detail = 3, seed = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.computeVertexNormals();
  return g;
}

/** A single colossal rock stack: a tall, leaning, layered mass. */
export function stackGeometry(seed, segments = 14) {
  const rng = makeRng(seed);
  const geo = new THREE.CylinderGeometry(0.55, 1.0, 1, segments, 16, false);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const t = (v.y + 0.5); // 0 bottom, 1 top
    // profile: wide base, pinched waist, flared cap like a sea stack
    const profile = 0.55 + 0.75 * Math.pow(1.0 - t, 1.6) + 0.22 * Math.sin(t * 3.2 + seed);
    const ang = Math.atan2(v.z, v.x);
    const lobes = 1 + 0.16 * Math.sin(ang * 4 + seed) + 0.09 * Math.sin(ang * 7 - seed * 2);
    const ledge = 1 + 0.08 * Math.sin(t * 22 + seed * 3);
    const r = profile * lobes * ledge;
    v.x *= r;
    v.z *= r;
    // lean
    v.x += Math.pow(t, 2.2) * 0.28 * Math.sin(seed * 0.7);
    v.z += Math.pow(t, 2.2) * 0.18 * Math.cos(seed * 1.3);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/* --------------------------------------------------------------------------
   the gate
   ----------------------------------------------------------------------- */

function buildGate() {
  const group = new THREE.Group();
  group.name = 'drowned-gate';

  // Two pillars + a lintel: a monumental arch, half swallowed by the seabed.
  const rocky = rockMaterial({ displace: 0.22, seed: 3.3 });
  const carved = rockMaterial({ displace: 0.06, seed: 9.1, glow: 0.0 });

  const pillarGeo = new THREE.CylinderGeometry(1.8, 2.3, 26, 14, 8);
  const pp = pillarGeo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pp.count; i++) {
    v.fromBufferAttribute(pp, i);
    const ang = Math.atan2(v.z, v.x);
    const flutes = 1 + 0.06 * Math.cos(ang * 12);
    const erode = 1 + 0.07 * Math.sin(v.y * 1.1 + ang * 2.0);
    pp.setXYZ(i, v.x * flutes * erode, v.y, v.z * flutes * erode);
  }
  pillarGeo.computeVertexNormals();

  const left = new THREE.Mesh(pillarGeo, carved);
  left.position.set(-15.5, 11, 0);
  left.rotation.z = 0.035;
  group.add(left);

  const right = new THREE.Mesh(pillarGeo, carved);
  right.position.set(15.5, 9.4, 0);
  right.rotation.z = -0.07;
  group.add(right);

  // lintel — a fallen beam wedged across, sagging at one end
  const lintelGeo = new THREE.BoxGeometry(38, 4.4, 5.2, 26, 6, 6);
  const lp = lintelGeo.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    v.fromBufferAttribute(lp, i);
    const chip = 1 - 0.12 * Math.abs(Math.sin(v.x * 0.9)) * Math.abs(Math.sin(v.y * 2.1));
    lp.setXYZ(i, v.x, v.y * chip, v.z * chip);
  }
  lintelGeo.computeVertexNormals();
  const lintel = new THREE.Mesh(lintelGeo, carved);
  lintel.position.set(-1.6, 23.6, 0);
  lintel.rotation.z = 0.055;
  lintel.rotation.y = 0.03;
  group.add(lintel);

  // rune band across the lintel — thin emissive strips
  const runeMat = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 wp = modelMatrix*vec4(position,1.0); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vW;
      void main(){
        // a row of angular glyph cells, each flickering on its own clock
        float cols = 26.0;
        float cx = floor(vUv.x * cols);
        float fx = fract(vUv.x * cols);
        float fy = vUv.y;
        float glyphSeed = hash12(vec2(cx, 3.0));
        float on = step(0.22, glyphSeed);
        // glyph shape: stacked bars
        float bars = step(0.22, fy) * step(fy, 0.8);
        float h1 = step(0.2, fx) * step(fx, 0.8) * step(abs(fy - 0.36 - glyphSeed * 0.2), 0.09);
        float h2 = step(0.2, fx) * step(fx, 0.8) * step(abs(fy - 0.62 - glyphSeed * 0.1), 0.07);
        float v1 = step(abs(fx - 0.5 - (glyphSeed - 0.5) * 0.3), 0.055) * step(0.3, fy) * step(fy, 0.72);
        float shape = max(max(h1, h2), v1) * bars;
        float pulse = 0.45 + 0.55 * sin(uTime * (0.7 + glyphSeed * 1.9) + glyphSeed * 20.0);
        vec3 col = mix(vec3(0.05, 0.45, 0.55), vec3(0.75, 1.0, 1.0), pulse);
        float a = shape * on * pulse * 0.9;
        if (a < 0.01) discard;
        gl_FragColor = vec4(col * a, a);
      }`,
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const runes = new THREE.Mesh(new THREE.PlaneGeometry(34, 2.1), runeMat);
  runes.position.set(-1.6, 23.6, 2.7);
  runes.rotation.z = 0.055;
  group.add(runes);

  // carved circular sigil on the floor between the pillars
  const sigilMat = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 wp=modelMatrix*vec4(position,1.0); vW=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vW;
      void main(){
        vec2 c = vUv - 0.5;
        float r = length(c);
        float ang = atan(c.y, c.x);
        float ring1 = smoothstep(0.012, 0.0, abs(r - 0.42));
        float ring2 = smoothstep(0.008, 0.0, abs(r - 0.36));
        float ring3 = smoothstep(0.006, 0.0, abs(r - 0.20));
        // radial ticks
        float ticks = smoothstep(0.006, 0.0, abs(fract(ang / 6.2831 * 24.0) - 0.5) - 0.46) * smoothstep(0.40, 0.37, r) * smoothstep(0.43, 0.40, r);
        // rotating outer notches
        float ang2 = ang + uTime * 0.06;
        float notch = smoothstep(0.01, 0.0, abs(fract(ang2 / 6.2831 * 8.0) - 0.5) - 0.44) * smoothstep(0.48, 0.46, r) * smoothstep(0.5, 0.48, r);
        float inner = smoothstep(0.16, 0.17, r) * smoothstep(0.2, 0.19, r);
        float glyph = max(max(ring1, ring2), max(ring3, max(ticks, max(notch, inner))));
        float fade = smoothstep(0.5, 0.42, r);
        float pulse = 0.6 + 0.4 * sin(uTime * 0.8);
        float a = glyph * fade * pulse * 0.85;
        if (a < 0.005) discard;
        gl_FragColor = vec4(vec3(0.5, 1.0, 1.0) * a * 1.6, a);
      }`,
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sigil = new THREE.Mesh(new THREE.CircleGeometry(20, 64), sigilMat);
  sigil.rotation.x = -Math.PI / 2;
  sigil.position.set(0, 0.14, 5);
  group.add(sigil);

  // rubble at the feet
  const rubbleGeo = boulderGeometry(2, 5);
  const rubbleMat = rockMaterial({ displace: 0.7, seed: 5.5 });
  const rubble = new THREE.InstancedMesh(rubbleGeo, rubbleMat, 60);
  const rng = makeRng(333);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < 60; i++) {
    const ang = rng.next() * Math.PI * 2;
    const rad = 4 + rng.next() * 16;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad * 0.8 + 2;
    const sc = 0.3 + Math.pow(rng.next(), 2.2) * 2.4;
    p.set(x, heightAt(x, z) + sc * 0.35, z);
    e.set(rng.next() * 3, rng.next() * 3, rng.next() * 3);
    q.setFromEuler(e);
    s.set(sc, sc * 0.75, sc);
    m.compose(p, q, s);
    rubble.setMatrixAt(i, m);
  }
  rubble.instanceMatrix.needsUpdate = true;
  group.add(rubble);

  // a soft column of light standing in the gate — a beacon visible across the
  // whole basin, and the reason the nave points this way
  const beamMat = new THREE.ShaderMaterial({
    vertexShader: `uniform float uTime; varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vec3 p = position;
        p.x += sin(uTime * 0.4 + uv.y * 6.0) * 0.5;
        vec4 wp = modelMatrix * vec4(p, 1.0); vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv; varying vec3 vW;
      void main(){
        float h = vUv.y;
        float core = 1.0 - smoothstep(0.0, 0.5, abs(vUv.x - 0.5) * 2.0);
        core = pow(core, 2.2);
        float a = core * pow(h, 0.6) * smoothstep(1.0, 0.7, h) * 0.22;
        a *= 0.8 + 0.2 * sin(uTime * 1.1 + h * 5.0);
        vec3 col = mix(vec3(0.22, 0.85, 0.95), vec3(0.75, 1.0, 1.0), h);
        gl_FragColor = vec4(col * a, a);
      }`,
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 2.8, 62, 24, 8, true), beamMat);
  beam.position.set(0, 30, 4);
  beam.renderOrder = 30;
  group.add(beam);

  group.userData.materials = [rocky, carved, runeMat, sigilMat, rubbleMat, beamMat];
  group.userData.sigil = sigil;
  group.userData.runes = runes;
  return group;
}

/* --------------------------------------------------------------------------
   assembly
   ----------------------------------------------------------------------- */

export class Rocks {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'rocks';
    scene.add(this.group);
    this.materials = [];
    this.rng = makeRng(1234);

    // ---------------- hero boulders --------------------------------------
    const boulderGeo = boulderGeometry(3, 1);
    const boulderMat = rockMaterial({ displace: 1.0, seed: 2.2 });
    this.materials.push(boulderMat);

    const list = [];
    ROCKS.forEach((r) => {
      const sc = r.s;
      list.push({
        x: r.x, y: heightAt(r.x, r.z) + sc * 0.15, z: r.z,
        sx: sc, sy: sc * 0.72, sz: sc * 0.9,
        rot: r.seed * 1.7, tilt: r.tilt,
      });
    });
    // scatter boulders through the open basin for scale — kept out of the nave
    const extra = 52;
    for (let i = 0; i < extra; i++) {
      const a = this.rng.next() * Math.PI * 2;
      const rad = 22 + Math.pow(this.rng.next(), 0.7) * 132;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      if (Math.abs(x) < 24 && z > -108) continue;      // the walking corridor
      const sc = 0.45 + Math.pow(this.rng.next(), 3.0) * 3.2;
      list.push({
        x, y: heightAt(x, z) + sc * 0.12, z,
        sx: sc, sy: sc * (0.6 + this.rng.next() * 0.5), sz: sc * (0.8 + this.rng.next() * 0.4),
        rot: this.rng.next() * 7, tilt: 0.15,
      });
    }
    const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, list.length);
    boulders.frustumCulled = false;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const svec = new THREE.Vector3();
    const pvec = new THREE.Vector3();
    list.forEach((it, i) => {
      pvec.set(it.x, it.y, it.z);
      e.set(it.tilt, it.rot, it.tilt * 0.6);
      q.setFromEuler(e);
      svec.set(it.sx, it.sy, it.sz);
      m.compose(pvec, q, svec);
      boulders.setMatrixAt(i, m);
    });
    boulders.instanceMatrix.needsUpdate = true;
    boulders.name = 'boulders';
    this.group.add(boulders);

    // ---------------- the cavern wall -----------------------------------
    // A continuous rock chamber enclosing the basin: a noise-sculpted ring with
    // vertical flutes and stratification, opening into haze at the top. This
    // reads as the inside of a cave rather than a ring of monoliths.
    const wallGroup = new THREE.Group();
    wallGroup.name = 'cavern';
    this.group.add(wallGroup);

    const wallMat = rockMaterial({ displace: 0.0, seed: 7.7 });
    this.materials.push(wallMat);

    const SEG = 240, RINGS = 40;
    const R0 = 236;
    const pos = [], nrm = [], idx = [];
    for (let j = 0; j <= RINGS; j++) {
      const t = j / RINGS;                       // 0 floor … 1 ceiling of the cave
      for (let i = 0; i <= SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        // radius breathes in and out around the ring
        const lobes = 1.0
          + 0.13 * Math.sin(a * 3.0 + 1.1)
          + 0.08 * Math.sin(a * 7.0 - 2.3)
          + 0.05 * Math.sin(a * 13.0 + 0.7);
        const noiseR = (fbm3(ca * 1.6, sa * 1.6, t * 2.2, 4) - 0.5) * 0.30;
        // the wall leans inward as it rises, closing the chamber overhead
        const lean = 1.0 - Math.pow(t, 3.0) * 0.05;
        const r = R0 * (lobes + noiseR) * lean;
        const y = t * 84 - 26;
        // vertical flutes: columns carved by running water
        const flute = 1.0 + 0.035 * Math.sin(a * 34.0) * (1.0 - t);
        const px = ca * r * flute;
        const pz = sa * r * flute;
        // strata: horizontal shelves
        const shelf = Math.sin(y * 0.20 + fbm3(ca, sa, t, 2) * 5.0) * 1.6;
        const py = y + shelf;
        pos.push(px, py, pz);
        nrm.push(-ca, 0.25, -sa);
      }
    }
    for (let j = 0; j < RINGS; j++) {
      for (let i = 0; i < SEG; i++) {
        const a0 = j * (SEG + 1) + i;
        const a1 = a0 + 1;
        const b0 = a0 + SEG + 1;
        const b1 = b0 + 1;
        idx.push(a0, b0, b1, a0, b1, a1);
      }
    }
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    wallGeo.setIndex(idx);
    {
      const P = wallGeo.attributes.position, Nr = wallGeo.attributes.normal;
      const v = new THREE.Vector3(), n = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i);
        n.fromBufferAttribute(Nr, i).normalize();
        const relief =
          (fbm3(v.x * 0.018, v.y * 0.014, v.z * 0.018, 4) - 0.5) * 26.0 +
          (fbm3(v.x * 0.06, v.y * 0.05, v.z * 0.06, 3) - 0.5) * 9.0 +
          (fbm3(v.x * 0.22, v.y * 0.18, v.z * 0.22, 3) - 0.5) * 2.6;
        v.addScaledVector(n, relief);
        P.setXYZ(i, v.x, v.y, v.z);
      }
    }
    wallGeo.computeVertexNormals();
    wallGeo.computeBoundingSphere();
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.name = 'cavern-wall';
    wallMesh.frustumCulled = false;
    wallGroup.add(wallMesh);

    // great columns standing just inside the wall, catching the light
    const colGeo = stackGeometry(881, 16);
    const colMat = rockMaterial({ displace: 0.85, seed: 4.4 });
    this.materials.push(colMat);
    const colDefs = RIM_ARCHES.filter((r) => r.stack && r.r < 100);
    colDefs.forEach((r, i) => {
      const mesh = new THREE.Mesh(colGeo, colMat);
      const x = Math.cos(r.a) * r.r;
      const z = Math.sin(r.a) * r.r;
      const baseY = heightAt(x, z);
      mesh.position.set(x, baseY + r.h * 0.42, z);
      mesh.scale.set(r.w, r.h * 1.35, r.w * 0.9);
      mesh.rotation.y = r.seed * 0.9;
      mesh.rotation.z = r.lean * 0.13;
      mesh.name = 'sea-stack-' + i;
      wallGroup.add(mesh);
    });

    // ---------------- arches ---------------------------------------------
    ARCHES.forEach((a, i) => {
      const arch = this.buildArch(a);
      arch.position.set(a.x, 0, a.z);
      arch.rotation.y = a.rot ?? 0;
      arch.name = 'arch-' + i;
      this.group.add(arch);
    });

    // ---------------- the gate -------------------------------------------
    const gate = buildGate();
    gate.position.set(0, 0, -62);
    gate.rotation.y = 0;
    this.group.add(gate);
    this.gate = gate;
  }

  /** A natural arch: a single lofted stone bridge spanning the nave. */
  buildArch(a) {
    const g = new THREE.Group();
    const rng = makeRng(a.seed);
    const mat = rockMaterial({ displace: 0.95, seed: a.seed * 0.3 });
    this.materials.push(mat);

    // --- the spine: a parabolic vault with a little asymmetric sag --------
    const N = 64;                       // rings along the span
    const cross = 18;                   // points per ring
    const spine = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = (t - 0.5) * a.span;
      // vault: high in the middle, weight-bearing at the legs
      const arch = Math.pow(Math.cos((t - 0.5) * Math.PI), 0.62);
      const y = a.height * (0.06 + arch * 0.94) + heightAt(a.x + x, a.z) * 0.0;
      const z = Math.sin(t * Math.PI * 1.7 + a.seed) * a.thick * 0.16;
      spine.push(new THREE.Vector3(x, y, z));
    }
    // tangent / normal frame, then a noisy cross-section
    const pos = [], nrm = [], idx = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const back = spine[Math.max(0, i - 1)];
      const fwd = spine[Math.min(N, i + 1)];
      const tangent = new THREE.Vector3().subVectors(fwd, back).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const nUp = new THREE.Vector3().crossVectors(side, tangent).normalize();

      // thick at the springing, thinner at the crown
      // thick at the springing, thinner at the crown, swelling irregularly
      const swellN = fbm3(t * 5.2 + a.seed, 0.5, 1.7, 3) - 0.5;
      const thigh = a.thick * (0.50 + 0.80 * Math.pow(Math.abs(t - 0.5) * 2.0, 1.7)) * (1.0 + swellN * 0.55);
      const thighZ = thigh * (0.72 + 0.30 * Math.sin(t * 9.0 + a.seed) + 0.18 * Math.sin(t * 27.0));

      for (let s = 0; s < cross; s++) {
        const ang = (s / cross) * Math.PI * 2;
        // irregular, faceted section — limestone beds, not a tube
        const lump = 1.0
          + 0.26 * Math.sin(ang * 3.0 + t * 5.0 + a.seed)
          + 0.17 * Math.sin(ang * 5.0 - t * 11.0)
          + 0.10 * Math.sin(ang * 8.0 + t * 23.0)
          + 0.07 * Math.sin(ang * 13.0 + t * 41.0)
          + 0.36 * (fbm3(t * 7.0 + ang * 1.9, a.seed, ang * 2.3, 3) - 0.5);
        const cy = Math.cos(ang) * lump;
        const cz = Math.sin(ang) * lump;
        const p = spine[i].clone()
          .addScaledVector(nUp, cy * thigh * 0.82)
          .addScaledVector(side, cz * thighZ * 0.92);
        pos.push(p.x, p.y, p.z);
        const n = new THREE.Vector3().copy(nUp).multiplyScalar(cy).addScaledVector(side, cz).normalize();
        nrm.push(n.x, n.y, n.z);
      }
    }
    for (let i = 0; i < N; i++) {
      for (let s = 0; s < cross; s++) {
        const a0 = i * cross + s;
        const a1 = i * cross + ((s + 1) % cross);
        const b0 = (i + 1) * cross + s;
        const b1 = (i + 1) * cross + ((s + 1) % cross);
        idx.push(a0, b0, b1, a0, b1, a1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    {
      // carve the surface: layered 3D noise along the normals, plus strata
      // shelves that step in and out of the rock
      const P = geo.attributes.position, Nr = geo.attributes.normal;
      const v = new THREE.Vector3(), n = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i);
        n.fromBufferAttribute(Nr, i);
        const relief =
          (fbm3(v.x * 0.14, v.y * 0.11, v.z * 0.14, 4) - 0.5) * a.thick * 0.85 +
          (fbm3(v.x * 0.5, v.y * 0.4, v.z * 0.5, 3) - 0.5) * a.thick * 0.22 +
          (fbm3(v.x * 1.7, v.y * 1.4, v.z * 1.7, 2) - 0.5) * a.thick * 0.06;
        v.addScaledVector(n, relief);
        P.setXYZ(i, v.x, v.y, v.z);
      }
      geo.computeVertexNormals();
    }
    geo.computeBoundingSphere();
    const bridge = new THREE.Mesh(geo, mat);
    bridge.name = 'arch-span';
    g.add(bridge);

    // --- stalactites hanging from the underside ---------------------------
    const stalGeo = new THREE.ConeGeometry(1, 1, 7, 3);
    const stal = new THREE.InstancedMesh(stalGeo, mat, 9);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const pv = new THREE.Vector3();
    for (let i = 0; i < 9; i++) {
      const t = 0.10 + rng.next() * 0.80;
      const sIdx = Math.floor(t * N);
      const base = spine[sIdx];
      const len = rng.range(0.7, 2.6) * (0.5 + Math.sin(t * Math.PI) * 1.2);
      pv.set(base.x + rng.gauss() * a.thick * 0.5,
             base.y - a.thick * 1.15 - len * 0.5,
             base.z + rng.gauss() * a.thick * 0.6);
      e.set(Math.PI + rng.gauss() * 0.06, rng.next() * 3, rng.gauss() * 0.06);
      q.setFromEuler(e);
      sc.set(len * 0.55, len, len * 0.55);
      m.compose(pv, q, sc);
      stal.setMatrixAt(i, m);
    }
    stal.instanceMatrix.needsUpdate = true;
    stal.frustumCulled = false;
    g.add(stal);

    // --- rubble at the springing -----------------------------------------
    const pile = new THREE.InstancedMesh(boulderGeometry(2, 1), mat, 54);
    for (let i = 0; i < 54; i++) {
      const side = rng.next() < 0.5 ? -1 : 1;
      const x = side * a.span * 0.5 + rng.gauss() * a.thick * 0.8;
      const z = rng.gauss() * a.thick * 1.0;
      const size = 0.5 + Math.pow(rng.next(), 2) * a.thick * 0.55;
      pv.set(x, heightAt(a.x + x, a.z + z) + size * 0.15, z);
      e.set(rng.next() * 3, rng.next() * 3, rng.next() * 3);
      q.setFromEuler(e);
      sc.set(size, size * 0.7, size);
      m.compose(pv, q, sc);
      pile.setMatrixAt(i, m);
    }
    pile.instanceMatrix.needsUpdate = true;
    pile.frustumCulled = false;
    g.add(pile);
    return g;
  }

  update(dt, time, camera) {
    for (const m of this.materials) {
      m.uniforms.uTime.value = time;
      m.uniforms.uCamPos.value.copy(camera.position);
    }
    // gate glyphs pulse a little brighter as you approach
    const gate = this.gate;
    if (gate) {
      const d = camera.position.distanceTo(new THREE.Vector3(0, 14, -62));
      const prox = smoothstep(150, 26, d);
      gate.userData.runes.material.uniforms.uTime.value = time;
      gate.userData.sigil.material.uniforms.uTime.value = time;
      const g = 0.22 + prox * 1.35 + Math.sin(time * 1.4) * 0.06 * prox;
      for (const m of gate.userData.materials) {
        if (m.uniforms && m.uniforms.uGlow) m.uniforms.uGlow.value = g * 0.5;
        if (m.uniforms && m.uniforms.uTime) m.uniforms.uTime.value = time;
        if (m.uniforms && m.uniforms.uCamPos) m.uniforms.uCamPos.value.copy(camera.position);
      }
      gate.userData.sigil.visible = true;
    }
  }
}
