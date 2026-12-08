/* =============================================================================
   Sea vegetation & coral.
   Everything here is procedurally generated geometry scattered as instanced
   meshes over the seabed, so a whole forest costs a handful of draw calls.

   Families
     · giantKelp   — tall golden stalks with drifting fronds (the reference photos)
     · seagrass    — dense low meadow that combs with the "current"
     · seaFan      — the violet/pink lattice fans that read as trees in the haze
     · staghorn    — branching coral thickets
     · tableCoral  — the stacked plate corals of the reference paintings
     · brainCoral  — ribbed domes
     · tubeSponge  — clustered hollow chimneys
   ========================================================================== */

import * as THREE from 'three';
import { NOISE, CAUSTICS, ATMOS, LIGHTING } from '../core/glsl.js';
import { makeRng, smoothstep, clamp, fbm2 } from '../core/rng.js';
import { heightAt, normalAt, slopeAt, ATMOS_UNIFORMS, LIGHT_UNIFORMS } from './terrain.js';
import { MEADOWS, KELP_FORESTS, SEA_FANS, GARDENS, ROCKS } from './levelData.js';

const TAU = Math.PI * 2;

/* --------------------------------------------------------------------------
   geometry helpers
   ----------------------------------------------------------------------- */

class Builder {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.idx = [];
  }
  vert(p, n, u = 0, v = 0) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }
  quad(a, b, c, d) {
    this.idx.push(a, b, c, a, c, d);
  }
  tri(a, b, c) {
    this.idx.push(a, b, c);
  }
  /** append a tapered tube segment between two points */
  tube(p0, p1, r0, r1, sides, twist = 0) {
    const dir = new THREE.Vector3().subVectors(p1, p0).normalize();
    let up = Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(dir, up).normalize();
    const side2 = new THREE.Vector3().crossVectors(dir, side).normalize();
    const base = this.pos.length / 3;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * TAU + twist;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = side.x * ca + side2.x * sa;
      const ny = side.y * ca + side2.y * sa;
      const nz = side.z * ca + side2.z * sa;
      this.vert([p0.x + nx * r0, p0.y + ny * r0, p0.z + nz * r0], [nx, ny, nz], i / sides, 0);
      this.vert([p1.x + nx * r1, p1.y + ny * r1, p1.z + nz * r1], [nx, ny, nz], i / sides, 1);
    }
    for (let i = 0; i < sides; i++) {
      const a = base + i * 2;
      const b = base + ((i + 1) % sides) * 2;
      this.quad(a, b, b + 1, a + 1);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** A tall kelp: a central stipe with ribbon fronds spiralling up it. Unit height = 1. */
function kelpGeometry(seed) {
  const rng = makeRng(seed);
  const b = new Builder();
  const stipeSides = 5;
  const segs = 12;

  // central stipe, gently curved
  const curve = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const bend = Math.sin(t * 2.4 + rng.next() * 0.4) * 0.055 * t;
    curve.push(new THREE.Vector3(bend + Math.sin(t * 4.1) * 0.012, t, Math.cos(t * 1.7) * 0.03 * t));
  }
  for (let i = 0; i < segs; i++) {
    const r0 = 0.016 * (1 - (i / segs) * 0.7);
    const r1 = 0.016 * (1 - ((i + 1) / segs) * 0.7);
    b.tube(curve[i], curve[i + 1], r0, r1, stipeSides);
  }

  // fronds: flat ribbons, each in its own vertical plane
  const fronds = rng.int(13, 19);
  for (let f = 0; f < fronds; f++) {
    const ang = (f / fronds) * TAU + rng.range(-0.35, 0.35);
    const t0 = 0.1 + (f / fronds) * 0.62 + rng.range(0, 0.1);
    const len = rng.range(0.5, 0.82) * (1.05 - t0 * 0.5);
    const width = rng.range(0.026, 0.045);
    const dirx = Math.cos(ang), dirz = Math.sin(ang);
    const cross = new THREE.Vector3(-dirz, 0, dirx);
    const fsegs = 12;
    const rows = [];
    for (let i = 0; i <= fsegs; i++) {
      const t = i / fsegs;
      // the frond rises then arcs outward and droops at the tip
      const rise = t0 + t * len * 0.95;
      const out = Math.sin(t * 1.5) * len * 0.75;
      const droop = t * t * len * 0.42;
      const centre = new THREE.Vector3(
        dirx * out + curve[Math.min(segs, Math.floor(rise * segs))].x,
        rise - droop,
        dirz * out + curve[Math.min(segs, Math.floor(rise * segs))].z
      );
      // blade twists as it rises
      const twist = Math.sin(t * 2.4 + f) * 0.75;
      const w = width * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5) * (1 - t * 0.25);
      const cdir = cross.clone().multiplyScalar(Math.cos(twist));
      cdir.y += Math.sin(twist) * 0.9;
      cdir.normalize();
      const L = centre.clone().addScaledVector(cdir, w);
      const R = centre.clone().addScaledVector(cdir, -w);
      const n = new THREE.Vector3().crossVectors(
        new THREE.Vector3().subVectors(L, R),
        new THREE.Vector3().subVectors(
          centre.clone().add(new THREE.Vector3(0, 0.04, 0)),
          centre
        )
      ).normalize();
      const n2 = n.clone().multiplyScalar(-1);
      const a = b.vert([L.x, L.y, L.z], [n.x, n.y, n.z], 0, t);
      const c = b.vert([R.x, R.y, R.z], [n2.x, n2.y, n2.z], 1, t);
      rows.push([a, c]);
    }
    for (let i = 0; i < fsegs; i++) {
      b.quad(rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]);
    }
  }
  return b.build();
}

/** A clump of tapered blades. Unit height = 1. */
function seagrassGeometry(seed) {
  const rng = makeRng(seed);
  const b = new Builder();
  const blades = rng.int(6, 9);
  for (let k = 0; k < blades; k++) {
    const ang = rng.range(0, TAU);
    const lean = rng.range(0.1, 0.55);
    const h = rng.range(0.55, 1.0);
    const w = rng.range(0.018, 0.042);
    const ox = Math.cos(ang) * rng.range(0, 0.12);
    const oz = Math.sin(ang) * rng.range(0, 0.12);
    const perp = new THREE.Vector3(-Math.sin(ang), 0, Math.cos(ang));
    const segs = 4;
    let prev = null;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const y = t * h;
      const bend = t * t * lean;
      const px = ox + Math.cos(ang) * bend;
      const pz = oz + Math.sin(ang) * bend;
      const ww = w * (1 - t * 0.85) * Math.min(1, t * 6);
      const L = new THREE.Vector3(px, y, pz).addScaledVector(perp, ww);
      const R = new THREE.Vector3(px, y, pz).addScaledVector(perp, -ww);
      const n = new THREE.Vector3().crossVectors(perp, new THREE.Vector3(0, 1, 0)).normalize();
      const aIdx = b.vert([L.x, L.y, L.z], [n.x, n.y, n.z], 0, t);
      const cIdx = b.vert([R.x, R.y, R.z], [-n.x, -n.y, -n.z], 1, t);
      if (prev) b.quad(prev[0], prev[1], cIdx, aIdx);
      prev = [aIdx, cIdx];
    }
  }
  return b.build();
}

/** A flat lattice fan (gorgonian). Unit height = 1, spread across X. */
function seaFanGeometry(seed) {
  const rng = makeRng(seed);
  const b = new Builder();
  function branch(p0, ang, len, width, depth) {
    const p1 = new THREE.Vector3(
      p0.x + Math.cos(ang) * len,
      p0.y + Math.sin(ang) * len,
      p0.z + (rng.next() - 0.5) * len * 0.12
    );
    // ribbon quad
    const dir = new THREE.Vector3().subVectors(p1, p0).normalize();
    const side = new THREE.Vector3(-dir.y, dir.x, 0).normalize().multiplyScalar(width);
    const n = new THREE.Vector3(0, 0, 1);
    const a = b.vert([p0.x - side.x, p0.y - side.y, p0.z], [n.x, n.y, n.z], 0, 0);
    const c = b.vert([p0.x + side.x, p0.y + side.y, p0.z], [n.x, n.y, n.z], 1, 0);
    const d = b.vert([p1.x + side.x * 0.6, p1.y + side.y * 0.6, p1.z], [n.x, n.y, n.z], 1, 1);
    const e = b.vert([p1.x - side.x * 0.6, p1.y - side.y * 0.6, p1.z], [n.x, n.y, n.z], 0, 1);
    b.quad(a, c, d, e);
    if (depth > 0) {
      const spread = 0.34 + rng.next() * 0.18;
      const n2 = rng.int(2, 3);
      for (let i = 0; i < n2; i++) {
        const bias = (i / (n2 - 1) - 0.5) * 2;
        branch(p1, ang + bias * spread * 0.9 + (rng.next() - 0.5) * 0.2, len * rng.range(0.62, 0.82), width * 0.7, depth - 1);
      }
    }
  }
  b.tube(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.18, 0), 0.035, 0.03, 5);
  const trunks = 3;
  for (let i = 0; i < trunks; i++) {
    const a = Math.PI * 0.5 + (i / (trunks - 1) - 0.5) * 0.9;
    branch(new THREE.Vector3(0, 0.17, 0), a, 0.24, 0.035, 4);
  }
  return b.build();
}

/** Branching staghorn coral. Unit height = 1. */
function staghornGeometry(seed, depth = 3) {
  const rng = makeRng(seed);
  const b = new Builder();
  function grow(p, dir, len, r, d) {
    const p1 = p.clone().addScaledVector(dir, len);
    b.tube(p, p1, r, r * 0.72, 5);
    if (d > 0) {
      const kids = rng.int(2, 3);
      for (let i = 0; i < kids; i++) {
        const nd = dir.clone();
        const axis = new THREE.Vector3(rng.next() - 0.5, rng.next() * 0.2, rng.next() - 0.5).normalize();
        nd.applyAxisAngle(axis, 0.42 + rng.next() * 0.5).normalize();
        nd.y = Math.max(nd.y, 0.25);
        nd.normalize();
        grow(p1, nd, len * rng.range(0.62, 0.85), r * 0.72, d - 1);
      }
    } else {
      // rounded nub tip
      b.tube(p1, p1.clone().addScaledVector(dir, 0.02), r * 0.72, r * 0.35, 5);
    }
  }
  const stems = rng.int(2, 3);
  for (let s = 0; s < stems; s++) {
    const a = (s / stems) * TAU + rng.next();
    const base = new THREE.Vector3(Math.cos(a) * 0.03, 0, Math.sin(a) * 0.03);
    const dir = new THREE.Vector3(Math.cos(a) * 0.28, 1, Math.sin(a) * 0.28).normalize();
    grow(base, dir, 0.34, 0.032, depth);
  }
  return b.build();
}

/** Stacked plate coral — the disc "mushrooms" of the reference art. */
function tableCoralGeometry(seed) {
  const rng = makeRng(seed);
  const b = new Builder();
  const plates = rng.int(2, 4);
  for (let p = 0; p < plates; p++) {
    const y = 0.06 + p * 0.16 + rng.range(0, 0.05);
    const r = (1 - p * 0.16) * rng.range(0.42, 0.62);
    const rings = 4, segs = 26;
    const wob = rng.next() * 10;
    const base = b.pos.length / 3;
    for (let ri = 0; ri <= rings; ri++) {
      const t = ri / rings;
      const yy = y + (1 - t * t) * 0.05 - t * 0.03;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * TAU;
        const wobble = 1 + 0.11 * Math.sin(a * 5 + wob) + 0.06 * Math.sin(a * 9 - wob * 2);
        const rr = r * t * wobble;
        const px = Math.cos(a) * rr;
        const pz = Math.sin(a) * rr;
        const n = new THREE.Vector3(px / (r || 1), 0.85, pz / (r || 1)).normalize();
        b.vert([px, yy, pz], [n.x, n.y, n.z], s / segs, t);
      }
    }
    for (let ri = 0; ri < rings; ri++) {
      for (let s = 0; s < segs; s++) {
        const a = base + ri * (segs + 1) + s;
        const c = a + segs + 1;
        b.quad(a, c, c + 1, a + 1);
      }
    }
    // stalk
    b.tube(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, y, 0), 0.035, 0.03, 5);
  }
  return b.build();
}

/** Ribbed dome. Unit radius = 0.5. */
function brainCoralGeometry(seed) {
  const rng = makeRng(seed);
  const b = new Builder();
  const segs = 20, rings = 8;
  const squash = rng.range(0.6, 0.85);
  const base = b.pos.length / 3;
  for (let ri = 0; ri <= rings; ri++) {
    const phi = (ri / rings) * Math.PI * 0.52;
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * TAU;
      const rib = 1 + 0.05 * Math.sin(a * 11) * Math.sin(phi * 3.2);
      const x = Math.sin(phi) * Math.cos(a) * 0.5 * rib;
      const z = Math.sin(phi) * Math.sin(a) * 0.5 * rib;
      const y = Math.cos(phi) * 0.5 * squash * rib;
      const n = new THREE.Vector3(x, y / squash, z).normalize();
      b.vert([x, y, z], [n.x, n.y, n.z], s / segs, ri / rings);
    }
  }
  for (let ri = 0; ri < rings; ri++)
    for (let s = 0; s < segs; s++) {
      const a = base + ri * (segs + 1) + s;
      const c = a + segs + 1;
      b.quad(a, a + 1, c + 1, c);
    }
  return b.build();
}

/** Cluster of hollow chimneys. Unit height = 1. */
function tubeSpongeGeometry(seed) {
  const rng = makeRng(seed);
  const b = new Builder();
  const n = rng.int(3, 5);
  for (let i = 0; i < n; i++) {
    const ox = rng.range(-0.14, 0.14), oz = rng.range(-0.14, 0.14);
    const h = rng.range(0.45, 1.0);
    const r = rng.range(0.05, 0.085);
    const sides = 9;
    const base = b.pos.length / 3;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * TAU;
      const flare = 1.28;
      const px = ox + Math.cos(a) * r, pz = oz + Math.sin(a) * r;
      b.vert([px, 0, pz], [Math.cos(a), 0.1, Math.sin(a)], s / sides, 0);
      b.vert([ox + Math.cos(a) * r * flare, h, oz + Math.sin(a) * r * flare], [Math.cos(a), 0.2, Math.sin(a)], s / sides, 1);
    }
    for (let s = 0; s < sides; s++) {
      const a = base + s * 2;
      b.quad(a, a + 2, a + 3, a + 1);
    }
  }
  return b.build();
}

/* --------------------------------------------------------------------------
   materials
   ----------------------------------------------------------------------- */

export function floraMaterial(opts) {
  const {
    sway = 1.0,
    swayFreq = 1.0,
    baseColor = 0xffffff,
    tipColor = null,
    roughness = 0.7,
    translucency = 0.6,
    rim = 0.5,
    caustic = 0.8,
    emissive = null,
    emissivePower = 0.0,
    useInstanceColor = true,
    side = THREE.DoubleSide,
    glowTip = 0.0,
  } = opts;

  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      #include <common>
      ${NOISE}
      uniform float uTime;
      uniform float uSway;
      uniform float uSwayFreq;
      attribute float aPhase;
      attribute float aStiff;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vH;
      varying float vPhase;
      #ifdef USE_INSTANCING_COLOR
      varying vec3 vInstColor;
      #endif
      void main(){
        vPhase = aPhase;
        vec3 transformed = position;
        float h = clamp(position.y, 0.0, 1.0);
        vH = h;
        float bend = h * h;
        float ph = aPhase * 6.2831;
        float t = uTime * uSwayFreq;
        float s1 = sin(t * 0.85 + ph + position.y * 2.1 + position.x * 3.0);
        float s2 = sin(t * 0.53 + ph * 1.7 + position.z * 2.6);
        float s3 = sin(t * 1.61 + ph * 2.3 + position.y * 5.0);
        vec3 off = vec3(s1 * 0.5 + s3 * 0.14, s2 * 0.05, s2 * 0.42 + s3 * 0.12);
        off *= bend * uSway * aStiff;
        transformed += off;
        #ifdef USE_INSTANCING
          mat3 im = mat3(instanceMatrix);
          vNormalW = normalize(im * normal);
          vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vNormalW = normalize(normal);
          vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif
        vViewDir = normalize(cameraPosition - vWorld);
        #ifdef USE_INSTANCING_COLOR
          vInstColor = instanceColor;
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      ${NOISE}
      ${CAUSTICS}
      ${ATMOS}
      ${LIGHTING}
      uniform vec3 uBase;
      uniform vec3 uTip;
      uniform vec3 uEmissive;
      uniform float uEmissivePower;
      uniform float uGlowTip;
      uniform float uRough;
      uniform float uTrans;
      uniform float uRim;
      uniform float uCausticAmt;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vH;
      varying float vPhase;
      #ifdef USE_INSTANCING_COLOR
      varying vec3 vInstColor;
      #endif
      void main(){
        vec3 N = normalize(vNormalW);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vViewDir);

        vec3 tint = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          tint = vInstColor;
        #endif

        // vertical gradient: darker roots, luminous tips
        vec3 albedo = mix(uBase * tint, uTip * tint, smoothstep(0.08, 0.95, vH));

        // mottling and vein detail so nothing reads flat
        float m = fbm2(vWorld.xz * 1.7 + vH * 3.0, 3);
        albedo *= 0.82 + 0.36 * m;

        // dry-tip bleaching
        float dry = smoothstep(0.86, 1.0, vH) * 0.35;
        albedo = mix(albedo, vec3(0.72, 0.68, 0.5), dry);

        float ao = mix(0.45, 1.0, smoothstep(0.0, 0.5, vH));
        vec3 col = shadeSurface(albedo, N, V, vWorld, uRough, 0.22, uCausticAmt, uRim, uTrans, ao);

        // self-glow (jelly flesh, glowing polyp tips)
        col += uEmissive * uEmissivePower * (0.35 + 0.65 * vH);
        col += uEmissive * uGlowTip * smoothstep(0.75, 1.0, vH);

        // the herbarium trick: leaves thin out at the edges
        float edge = 1.0 - clearcoatGloss(N, V);
        col = applyAtmos(col, vWorld, -V);
        gl_FragColor = vec4(col, 1.0);
      }
    `.replace('float edge = 1.0 - clearcoatGloss(N, V);', ''),
    uniforms: {
      uTime: { value: 0 },
      uSway: { value: sway },
      uSwayFreq: { value: swayFreq },
      uBase: { value: new THREE.Color(baseColor) },
      uTip: { value: new THREE.Color(tipColor ?? baseColor) },
      uEmissive: { value: new THREE.Color(emissive ?? 0x000000) },
      uEmissivePower: { value: emissivePower },
      uGlowTip: { value: glowTip },
      uRough: { value: roughness },
      uTrans: { value: translucency },
      uRim: { value: rim },
      uCausticAmt: { value: caustic },
      ...ATMOS_UNIFORMS(),
      ...LIGHT_UNIFORMS(),
    },
    side,
  });
}

/* --------------------------------------------------------------------------
   scatter utilities
   ----------------------------------------------------------------------- */

export function scatterPoints(region, count, rng, { minSlope = 0.72, minY = -40, maxY = 40, avoid = [], radius = 1 } = {}) {
  const out = [];
  let guard = 0;
  const maxGuard = count * 30;
  while (out.length < count && guard++ < maxGuard) {
    const a = rng.next() * TAU;
    const r = Math.sqrt(rng.next());
    const x = region.x + Math.cos(a) * r * (region.rx ?? region.r ?? 30);
    const z = region.z + Math.sin(a) * r * (region.rz ?? region.r ?? 30);
    const y = heightAt(x, z);
    if (y < minY || y > maxY) continue;
    if (slopeAt(x, z) < minSlope) continue;
    let blocked = false;
    for (const a2 of avoid) {
      if (Math.hypot(x - a2.x, z - a2.z) < (a2.r ?? 4) + radius) { blocked = true; break; }
    }
    if (blocked) continue;
    // organic density mask so nothing is uniformly spread
    const dens = fbm2(x * 0.055 + 12.3, z * 0.055 - 4.4, 3);
    if (dens < 0.34 && rng.next() > 0.22) continue;
    out.push({ x, y, z, n: normalAt(x, z) });
  }
  return out;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

function makeInstanced(geo, mat, list, { phaseAttr = true, colorFn = null, alignNormal = 0.55 } = {}) {
  const count = list.length;
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(count, 1));
  mesh.count = count;
  mesh.frustumCulled = false;
  const phases = new Float32Array(Math.max(count, 1));
  const stiffs = new Float32Array(Math.max(count, 1));
  const col = new THREE.Color();
  list.forEach((it, i) => {
    _p.set(it.x, it.y + (it.offsetY ?? 0), it.z);
    // tilt toward the surface normal, but stay mostly upright
    const n = it.n ?? _up;
    const q = new THREE.Quaternion().setFromUnitVectors(_up, n.clone().lerp(_up, alignNormal).normalize());
    const yaw = new THREE.Quaternion().setFromAxisAngle(_up, it.rot ?? 0);
    q.multiply(yaw);
    _s.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1);
    _m.compose(_p, q, _s);
    mesh.setMatrixAt(i, _m);
    phases[i] = it.phase ?? Math.random();
    stiffs[i] = it.stiff ?? 1.0;
    if (colorFn) {
      colorFn(it, col, i);
      mesh.setColorAt(i, col);
    }
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (phaseAttr) {
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    geo.setAttribute('aStiff', new THREE.InstancedBufferAttribute(stiffs, 1));
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

/* --------------------------------------------------------------------------
   the gardens
   ----------------------------------------------------------------------- */

export class Flora {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'flora';
    scene.add(this.group);
    this.materials = [];

    const rockAvoid = ROCKS.map((r) => ({ x: r.x, z: r.z, r: r.s * 0.85 }));
    const rng = makeRng(9001);

    // ---------------- kelp forests ---------------------------------------
    const kelpGeo = [];
    for (let i = 0; i < 4; i++) kelpGeo.push(kelpGeometry(700 + i));
    const kelpMat = floraMaterial({
      sway: 1.35,
      swayFreq: 0.42,
      baseColor: 0x4a4a1e,
      tipColor: 0xc9b64e,
      roughness: 0.62,
      translucency: 0.95,
      rim: 0.55,
      caustic: 0.7,
    });
    this.materials.push(kelpMat);

    // kelp is scattered per-forest and split across the 4 base geometries
    const kelpBuckets = [[], [], [], []];
    KELP_FORESTS.forEach((f, fi) => {
      const pts = scatterPoints(f, f.n, makeRng(f.seed), {
        minSlope: 0.55,
        avoid: rockAvoid,
        radius: 2,
      });
      pts.forEach((p) => {
        // keep an avenue down the nave: the hero sight line stays open
        if (Math.abs(p.x) < 17 && p.z > -130) return;
        const bucket = Math.floor(rng.next() * 4);
        // uniform scale: the blade proportions are authored in unit space, so
        // stretching only y would give a plant of threads instead of ribbons
        const h = rng.range(6.0, 17.0) * f.scale;
        kelpBuckets[bucket].push({
          ...p,
          y: p.y - 0.2,
          s: h,
          rot: rng.next() * TAU,
          phase: rng.next(),
          stiff: rng.range(0.7, 1.25),
        });
      });
    });
    kelpBuckets.forEach((list, i) => {
      if (!list.length) return;
      const mesh = makeInstanced(kelpGeo[i], kelpMat, list, {
        alignNormal: 0.85,
        colorFn: (it, c) => {
          const t = rng.next();
          c.setHSL(0.13 + t * 0.05, 0.42 + t * 0.22, 0.58 + t * 0.16);
        },
      });
      mesh.name = 'kelp-' + i;
      mesh.renderOrder = 2;
      this.group.add(mesh);
    });

    // ---------------- seagrass meadows -----------------------------------
    const grassGeo = [];
    for (let i = 0; i < 3; i++) grassGeo.push(seagrassGeometry(800 + i));
    const grassMat = floraMaterial({
      sway: 0.75,
      swayFreq: 0.85,
      baseColor: 0x40612a,
      tipColor: 0xa9bf58,
      roughness: 0.8,
      translucency: 0.9,
      rim: 0.35,
      caustic: 1.0,
    });
    this.materials.push(grassMat);
    const grassBuckets = [[], [], []];
    MEADOWS.forEach((m) => {
      const pts = scatterPoints(m, m.n, makeRng(m.seed), {
        minSlope: 0.8,
        avoid: rockAvoid,
        radius: 0.5,
      });
      pts.forEach((p) => {
        const b = Math.floor(rng.next() * 3);
        grassBuckets[b].push({
          ...p,
          y: p.y - 0.05,
          s: rng.range(0.3, 0.85) * m.tall,
          rot: rng.next() * TAU,
          phase: rng.next(),
          stiff: rng.range(0.6, 1.2),
        });
      });
    });
    grassBuckets.forEach((list, i) => {
      if (!list.length) return;
      const mesh = makeInstanced(grassGeo[i], grassMat, list, {
        alignNormal: 0.7,
        colorFn: (it, c) => {
          const t = rng.next();
          c.setHSL(0.15 + t * 0.1, 0.3 + t * 0.25, 0.5 + t * 0.2);
        },
      });
      mesh.name = 'seagrass-' + i;
      this.group.add(mesh);
    });

    // ---------------- sea fans -------------------------------------------
    const fanGeo = seaFanGeometry(850);
    const fanMat = floraMaterial({
      sway: 0.28,
      swayFreq: 0.55,
      baseColor: 0x4a2350,
      tipColor: 0xff7fd0,
      roughness: 0.55,
      translucency: 0.5,
      rim: 0.8,
      caustic: 0.5,
      emissive: 0x8a1f6a,
      emissivePower: 0.06,
    });
    this.materials.push(fanMat);
    const fanList = SEA_FANS.map((f) => {
      const y = heightAt(f.x, f.z);
      return {
        x: f.x, y: y - 0.1, z: f.z,
        s: 3.4 * f.s, rot: rng.next() * TAU, phase: rng.next() * 0.3,
        stiff: 0.8,
        n: normalAt(f.x, f.z),
      };
    });
    const fanMesh = makeInstanced(fanGeo, fanMat, fanList, {
      alignNormal: 0.95,
      colorFn: (it, c) => c.setHSL(0.88 + rng.next() * 0.08, 0.62, 0.62),
    });
    fanMesh.name = 'seafans';
    this.group.add(fanMesh);

    // ---------------- coral gardens --------------------------------------
    const hueMap = {
      pink: { base: 0x8a2c63, tip: 0xff6fb0, emis: 0xff2f86 },
      violet: { base: 0x4b2a75, tip: 0xb07dff, emis: 0x8a3cff },
      coral: { base: 0x8c3a22, tip: 0xff9a63, emis: 0xff6a2a },
      teal: { base: 0x1c5e58, tip: 0x66e8cf, emis: 0x2fd8c0 },
    };

    const staghornGeo = [staghornGeometry(900), staghornGeometry(901), staghornGeometry(902), staghornGeometry(903)];
    const staghornMats = {};
    Object.entries(hueMap).forEach(([k, v]) => {
      const m = floraMaterial({
        sway: 0.1,
        swayFreq: 0.6,
        baseColor: v.base,
        tipColor: v.tip,
        roughness: 0.62,
        translucency: 0.62,
        rim: 0.55,
        caustic: 0.85,
        emissive: v.emis,
        emissivePower: 0.05,
        glowTip: 0.22,
      });
      staghornMats[k] = m;
      this.materials.push(m);
    });

    const tableGeo = [tableCoralGeometry(920), tableCoralGeometry(921)];
    const tableMat = floraMaterial({
      sway: 0.06,
      swayFreq: 0.5,
      baseColor: 0x5d3f2a,
      tipColor: 0xc9a06a,
      roughness: 0.75,
      translucency: 0.5,
      rim: 0.6,
      caustic: 0.9,
      emissive: 0x3a2210,
      emissivePower: 0.0,
    });
    this.materials.push(tableMat);

    const brainGeo = [brainCoralGeometry(940), brainCoralGeometry(941)];
    const brainMat = floraMaterial({
      sway: 0.0,
      baseColor: 0x6b5a3a,
      tipColor: 0xb9a878,
      roughness: 0.8,
      translucency: 0.35,
      rim: 0.4,
      caustic: 0.7,
    });
    this.materials.push(brainMat);

    const spongeGeo = [tubeSpongeGeometry(960), tubeSpongeGeometry(961)];
    const spongeMat = floraMaterial({
      sway: 0.22,
      swayFreq: 0.7,
      baseColor: 0x7a2d4a,
      tipColor: 0xff8e4a,
      roughness: 0.7,
      translucency: 0.55,
      rim: 0.5,
      caustic: 0.6,
      emissive: 0x521a2e,
      emissivePower: 0.06,
    });
    this.materials.push(spongeMat);

    // distribute per garden
    const stagBuckets = { pink: [], violet: [], coral: [], teal: [] };
    const tableBuckets = [[], []];
    const brainBuckets = [[], []];
    const spongeBuckets = [[], []];

    GARDENS.forEach((g) => {
      const pts = scatterPoints(g, g.n, makeRng(g.seed), { minSlope: 0.72, avoid: rockAvoid, radius: 1 });
      const hue = hueMap[g.hue] ? g.hue : 'pink';
      pts.forEach((p, i) => {
        const roll = rng.next();
        if (roll < 0.52) {
          stagBuckets[hue].push({
            ...p, y: p.y - 0.06,
            s: rng.range(1.0, 2.3),
            rot: rng.next() * TAU,
            phase: rng.next() * 0.25,
            stiff: 0.7,
          });
        } else if (roll < 0.74) {
          tableBuckets[i % 2].push({
            ...p, y: p.y - 0.05,
            s: rng.range(1.8, 5.0),
            rot: rng.next() * TAU,
            phase: rng.next() * 0.4,
            stiff: 0.4,
          });
        } else if (roll < 0.9) {
          brainBuckets[i % 2].push({
            ...p, y: p.y - 0.12,
            s: rng.range(1.2, 3.6),
            rot: rng.next() * TAU,
            phase: rng.next(),
            stiff: 0.0,
          });
        } else {
          spongeBuckets[i % 2].push({
            ...p, y: p.y - 0.03,
            s: rng.range(1.5, 4.2),
            rot: rng.next() * TAU,
            phase: rng.next() * 0.3,
            stiff: 0.6,
          });
        }
      });
    });

    Object.entries(stagBuckets).forEach(([hue, list], bi) => {
      if (!list.length) return;
      const mesh = makeInstanced(staghornGeo[bi % 4], staghornMats[hue], list, {
        alignNormal: 0.8,
        colorFn: (it, c) => {
          const v = 0.75 + rng.next() * 0.5;
          c.setRGB(v, v, v);
        },
      });
      mesh.name = `staghorn-${hue}`;
      this.group.add(mesh);
    });
    tableBuckets.forEach((list, i) => {
      if (!list.length) return;
      const mesh = makeInstanced(tableGeo[i], tableMat, list, {
        alignNormal: 0.8,
        colorFn: (it, c) => { const v = 0.8 + rng.next() * 0.4; c.setRGB(v, v, v); },
      });
      mesh.name = 'table-coral-' + i;
      this.group.add(mesh);
    });
    brainBuckets.forEach((list, i) => {
      if (!list.length) return;
      const mesh = makeInstanced(brainGeo[i], brainMat, list, {
        alignNormal: 0.85,
        colorFn: (it, c) => {
          const t = rng.next();
          c.setHSL(0.1 + t * 0.06, 0.25 + t * 0.25, 0.5 + t * 0.25);
        },
      });
      mesh.name = 'brain-coral-' + i;
      this.group.add(mesh);
    });
    spongeBuckets.forEach((list, i) => {
      if (!list.length) return;
      const mesh = makeInstanced(spongeGeo[i], spongeMat, list, {
        alignNormal: 0.85,
        colorFn: (it, c) => { const v = 0.8 + rng.next() * 0.5; c.setRGB(v, v * 0.9, v * 0.8); },
      });
      mesh.name = 'tube-sponge-' + i;
      this.group.add(mesh);
    });

    // ---------------- kelp holdfasts: small round boulders of root --------
    // (adds grounding to the tall stands)
  }

  update(dt, time, camera) {
    for (const m of this.materials) {
      m.uniforms.uTime.value = time;
      m.uniforms.uCamPos.value.copy(camera.position);
    }
  }
}
