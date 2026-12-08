/* =============================================================================
   MARINE LIFE
   · boids      — schooling fish (thousands of body instances, dozens of schools)
   · reef fish  — big loners, angelfish and tangs, drawn in the near field
   · sharks     — a patrolling shark and companions, undulating tails
   · whales     — two leviathans crossing the far water, the scale anchor
   · eels       — electric eels curling out of burrows, arcs of voltage
   · jellies    — drifting bioluminescent bells

   Everything is GPU-deformed: a single body geometry with a tail-beat wave in
   the vertex shader, instanced per school. No skinning, no draw-call storms.
   ========================================================================== */

import * as THREE from 'three';
import { NOISE, CAUSTICS, ATMOS, LIGHTING, POINT_GLOW } from '../core/glsl.js';
import { PAL } from '../core/palette.js';
import { makeRng } from '../core/rng.js';
import { heightAt, ATMOS_UNIFORMS, LIGHT_UNIFORMS } from './terrain.js';
import { EEL_NESTS, JELLY_CLUSTERS } from './levelData.js';

const TAU = Math.PI * 2;

/* --------------------------------------------------------------------------
   shared materials
   ----------------------------------------------------------------------- */

/**
 * Fish body material. The geometry carries:
 *   aBody   = 0 at the head … 1 at the tail tip (drives the travelling wave)
 *   aFin    = 0 for the body, 1 for fins (fins flutter harder)
 */
function fishMaterial({ color, belly, stripe = 0x000000, stripeAmt = 0.0, glow = 0.0, metallic = 0.0, rough = 0.45 }) {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      #include <common>
      ${NOISE}
      uniform float uTime;
      uniform float uBeat;
      uniform float uSpeed;
      attribute float aBody;
      attribute float aFin;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vBody;
      varying float vFin;
      void main(){
        vBody = aBody; vFin = aFin;
        vec3 p = position;
        // travelling tail-beat wave, amplitude grows toward the tail
        float phase = uTime * uBeat;
        float wave = sin(phase - aBody * 5.2) * pow(aBody, 1.8) * 0.16;
        p.z += wave;
        // whole-body yaw follow-through, so the school feels alive
        p.x += sin(phase * 0.5 - aBody * 1.6) * aBody * 0.012;
        // fins flutter faster and out of phase
        p.z += sin(uTime * uBeat * 2.2 + aBody * 9.0) * aFin * 0.035;
        p.y += cos(uTime * uBeat * 1.8 + aBody * 7.0) * aFin * 0.02;

        #ifdef USE_INSTANCING
          mat3 im = mat3(instanceMatrix);
          vNormalW = normalize(mat3(modelMatrix) * im * normal);
          vWorld = (modelMatrix * instanceMatrix * vec4(p, 1.0)).xyz;
        #else
          vNormalW = normalize(normalMatrix * normal);
          vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
        #endif
        vViewDir = normalize(cameraPosition - vWorld);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      ${NOISE}
      ${CAUSTICS}
      ${ATMOS}
      ${LIGHTING}
      uniform vec3 uColor;
      uniform vec3 uBelly;
      uniform vec3 uStripe;
      uniform float uStripeAmt;
      uniform float uGlow;
      uniform float uRough;
      uniform float uMetallic;
      varying vec3 vWorld;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying float vBody;
      varying float vFin;
      void main(){
        vec3 N = normalize(vNormalW);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vViewDir);

        // countershading: dark dorsal, pale belly
        float dorsal = smoothstep(-0.35, 0.65, N.y);
        vec3 albedo = mix(uBelly, uColor, dorsal);

        // vertical bars / stripes along the flank
        float bars = smoothstep(0.45, 0.55, abs(fract(vBody * 5.0 + 0.2) - 0.5));
        albedo = mix(albedo, uStripe, bars * uStripeAmt * (1.0 - vFin));

        // fins are translucent
        albedo = mix(albedo, albedo * 0.85 + vec3(0.12), vFin * 0.5);

        float ao = mix(1.0, 0.75, vFin);

        // iridescent sheen — the classic wet-scale highlight
        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);
        vec3 col = shadeSurface(albedo, N, V, vWorld, uRough, 0.85 + uMetallic, 1.15, 0.5, 0.35, ao);
        col += mix(vec3(0.2, 0.8, 0.95), vec3(0.9, 0.4, 0.8), fres) * fres * (0.35 + uMetallic) * 0.8;

        // scale glints travelling down the flank
        float glint = pow(smoothstep(0.82, 1.0, vnoise2(vec2(vBody * 22.0, vWorld.y * 9.0 + uTime * 0.6))), 3.0);
        col += uColor * glint * 0.6;

        col += uColor * uGlow;

        col = applyAtmos(col, vWorld, -V);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    uniforms: {
      uTime: { value: 0 },
      uBeat: { value: 7.5 },
      uSpeed: { value: 1 },
      uColor: { value: new THREE.Color(color) },
      uBelly: { value: new THREE.Color(belly ?? 0xe8f2f2) },
      uStripe: { value: new THREE.Color(stripe) },
      uStripeAmt: { value: stripeAmt },
      uGlow: { value: glow },
      uRough: { value: rough },
      uMetallic: { value: metallic },
      ...ATMOS_UNIFORMS(),
      ...LIGHT_UNIFORMS(),
    },
    side: THREE.DoubleSide,
  });
}

/**
 * Build a fish body: an ellipsoid lofted along +x with a caudal fin, dorsal and
 * pectoral fins. Returns geometry with aBody/aFin attributes.
 */
function fishGeometry(seed, opts = {}) {
  const {
    length = 1,
    height = 0.34,
    width = 0.16,
    tailSize = 0.42,
    dorsalSize = 0.22,
    segments = 14,
    sides = 10,
    tailType = 'fork',
    bodyShape = 'fusiform',
  } = opts;
  const rng = makeRng(seed);
  const pos = [], nrm = [], aBody = [], aFin = [], idx = [];
  const push = (p, n, b, f) => {
    pos.push(p[0], p[1], p[2]);
    nrm.push(n[0], n[1], n[2]);
    aBody.push(b);
    aFin.push(f);
    return pos.length / 3 - 1;
  };

  // ---- body loft -------------------------------------------------------
  const radiusAt = (t) => {
    // t: 0 head … 1 tail
    if (bodyShape === 'disc') {
      return Math.sin(Math.pow(t, 0.65) * Math.PI) * 1.0;
    }
    const head = Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5);
    const tail = Math.pow(1 - t, 0.55);
    return Math.max(0.02, head * tail);
  };
  const heightAtT = (t) => {
    if (bodyShape === 'disc') return 1.0 + Math.sin(t * Math.PI) * 0.35;
    return 1.0 - t * 0.55;
  };

  const rings = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const r = radiusAt(t);
    const hh = heightAtT(t);
    const x = (0.5 - t) * length;
    const ring = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * TAU;
      const cy = Math.cos(a), cz = Math.sin(a);
      const y = cy * height * 0.5 * r * hh;
      const z = cz * width * 0.5 * r;
      // a slight dorsal keel and a flat belly
      const yy = y > 0 ? y * 1.18 : y * 0.86;
      ring.push(push([x, yy, z], [0, cy, cz], t, 0));
    }
    rings.push(ring);
  }
  for (let i = 0; i < segments; i++) {
    for (let s = 0; s < sides; s++) {
      const a = rings[i][s];
      const b = rings[i][(s + 1) % sides];
      const c = rings[i + 1][(s + 1) % sides];
      const d = rings[i + 1][s];
      idx.push(a, b, c, a, c, d);
    }
  }
  // nose cap + tail cap
  const nose = push([length * 0.5, 0, 0], [1, 0, 0], 0, 0);
  for (let s = 0; s < sides; s++) {
    const a = rings[0][s];
    const b = rings[0][(s + 1) % sides];
    idx.push(nose, a, b);
  }
  const tailRoot = push([-length * 0.5, 0, 0], [-1, 0, 0], 1, 0);
  for (let s = 0; s < sides; s++) {
    const a = rings[segments][s];
    const b = rings[segments][(s + 1) % sides];
    idx.push(tailRoot, b, a);
  }

  // ---- caudal fin ------------------------------------------------------
  const tx = -length * 0.5;
  const finSegs = tailType === 'shark' ? 6 : 8;
  for (const side of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= finSegs; i++) {
      const t = i / finSegs;
      let ex, ey;
      if (tailType === 'shark') {
        // asymetric lunate tail: long upper lobe, short lower
        ey = side > 0 ? t * tailSize * 1.55 : -t * tailSize * 0.72;
        ex = -t * tailSize * 0.55 * (side > 0 ? 1 : 0.7);
      } else if (tailType === 'round') {
        ey = side * Math.sin(t * Math.PI * 0.5) * tailSize * 0.65;
        ex = -t * tailSize * 0.5;
      } else {
        // forked
        ey = side * t * tailSize;
        ex = -t * tailSize * 0.5 - Math.abs(t - 0.5) * 0.02;
      }
      const w = (1 - t) * 0.008 + 0.004;
      const b0 = push([tx + ex, ey, -w], [0, 0, -1], 1, 1);
      const b1 = push([tx + ex, ey, w], [0, 0, 1], 1, 1);
      pts.push([b0, b1]);
    }
    // connect into a fan from the caudal peduncle
    const rootA = push([tx + 0.01, 0, -0.006], [0, 0, -1], 1, 1);
    const rootB = push([tx + 0.01, 0, 0.006], [0, 0, 1], 1, 1);
    for (let i = 0; i < finSegs; i++) {
      if (i === 0) {
        idx.push(rootA, pts[0][0], pts[1][0]);
        idx.push(rootB, pts[1][1], pts[0][1]);
      } else {
        idx.push(pts[i - 1][0], pts[i][0], pts[i + 1][0]);
        idx.push(pts[i - 1][1], pts[i + 1][1], pts[i][1]);
      }
    }
  }

  // ---- dorsal fin ------------------------------------------------------
  if (dorsalSize > 0) {
    const dCount = 5;
    let prev = null;
    for (let i = 0; i <= dCount; i++) {
      const t = i / dCount;
      const bx = (0.24 - t * 0.55) * length;
      const by = height * 0.42 + Math.sin(t * Math.PI) * dorsalSize;
      const w = 0.006;
      const a = push([bx, height * 0.3, -w], [0, 0, -1], 0.3 + t * 0.3, 1);
      const b = push([bx, by, w], [0, 0, 1], 0.3 + t * 0.3, 1);
      if (prev) {
        idx.push(prev[0], a, b);
        idx.push(prev[0], b, prev[1]);
      }
      prev = [a, b];
    }
  }

  // ---- pectoral fins ---------------------------------------------------
  for (const side of [1, -1]) {
    const bx = 0.22 * length;
    const a = push([bx, -height * 0.1, 0], [0, 0, side], 0.35, 1);
    const b = push([bx - length * 0.16, -height * 0.22, side * width * 1.6], [0, 0, side], 0.5, 1);
    const c = push([bx - length * 0.02, -height * 0.18, side * width * 0.5], [0, 0, side], 0.4, 1);
    idx.push(a, b, c);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aBody', new THREE.Float32BufferAttribute(aBody, 1));
  g.setAttribute('aFin', new THREE.Float32BufferAttribute(aFin, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/* --------------------------------------------------------------------------
   boids simulation (CPU, cheap: a few thousand agents)
   ----------------------------------------------------------------------- */

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

class School {
  constructor({ count, center, radius, seed, geometry, material, scale, speed, bounds }) {
    this.count = count;
    this.center = center.clone();
    this.home = center.clone();
    this.radius = radius;
    this.bounds = bounds;
    this.speed = speed;
    this.rng = makeRng(seed);
    this.school = new THREE.InstancedMesh(geometry, material, count);
    this.school.frustumCulled = false;
    this.school.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.school.name = 'school';
    this.scale = scale;

    this.p = new Float32Array(count * 3);
    this.v = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = this.rng.next() * TAU;
      const r = Math.sqrt(this.rng.next()) * radius * 0.6;
      const p = center.clone().add(new THREE.Vector3(Math.cos(a) * r, this.rng.gauss() * radius * 0.3, Math.sin(a) * r));
      this.p[i * 3] = p.x; this.p[i * 3 + 1] = p.y; this.p[i * 3 + 2] = p.z;
      const va = this.rng.next() * TAU;
      this.v[i * 3] = Math.cos(va); this.v[i * 3 + 1] = this.rng.gauss() * 0.1; this.v[i * 3 + 2] = Math.sin(va);
    }
    this.phase = this.rng.next() * 1000;
    this.matrix = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.fwd = new THREE.Vector3(1, 0, 0);
    this.tmp = new THREE.Vector3();
    this._pos = new THREE.Vector3();
    this._scl = new THREE.Vector3();
  }

  update(dt, time, attractor) {
    const dtc = Math.min(dt, 0.05);
    const n = this.count;
    const sepDist = 1.4 * this.scale;
    const sepDist2 = sepDist * sepDist;
    const nbDist2 = (6.0 * this.scale) ** 2;
    const maxF = 9;
    const speed = this.speed;

    // wander target drifts; the school migrates as a body
    const t = time * 0.11 + this.phase;
    this._wander = this._wander || new THREE.Vector3();
    this._goal = this._goal || new THREE.Vector3();
    const wander = this._wander.set(
      Math.cos(t) * this.radius,
      Math.sin(t * 0.7) * this.radius * 0.32,
      Math.sin(t * 0.83 + 1.7) * this.radius
    );
    const goal = this._goal.copy(this.home).add(wander);

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const px = this.p[i3], py = this.p[i3 + 1], pz = this.p[i3 + 2];
      let vx = this.v[i3], vy = this.v[i3 + 1], vz = this.v[i3 + 2];

      // --- separation + alignment + cohesion, sampled sparsely for speed ---
      let sx = 0, sy = 0, sz = 0;
      let ax = 0, ay = 0, az = 0;
      let cx = 0, cy = 0, cz = 0;
      let neighbors = 0;
      const stride = n > 400 ? 7 : 1;
      for (let k = 0; k < n; k += stride) {
        if (k === i) continue;
        const k3 = k * 3;
        const dx = this.p[k3] - px, dy = this.p[k3 + 1] - py, dz = this.p[k3 + 2] - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > nbDist2 || d2 < 1e-6) continue;
        neighbors++;
        ax += this.v[k3]; ay += this.v[k3 + 1]; az += this.v[k3 + 2];
        cx += dx; cy += dy; cz += dz;
        if (d2 < sepDist2) {
          const inv = 1 / Math.max(d2, 0.01);
          sx -= dx * inv; sy -= dy * inv; sz -= dz * inv;
        }
      }
      // --- goal seeking ---------------------------------------------------
      let gx = goal.x - px, gy = goal.y - py, gz = goal.z - pz;
      const gd = Math.hypot(gx, gy, gz) || 1;
      gx /= gd; gy /= gd; gz /= gd;

      // --- keep off the seabed and out of the rock walls ------------------
      const floor = heightAt(px, pz) + 3.5 + this.scale;
      let avoidY = 0;
      if (py < floor) avoidY += (floor - py) * 1.8;
      if (py > 46) avoidY -= (py - 46) * 0.9;

      // --- steer ----------------------------------------------------------
      let fx = gx * 1.5 + sx * 9 + (ax / Math.max(neighbors, 1)) * 0.9 + (cx / Math.max(neighbors, 1)) * 0.18;
      let fy = gy * 0.9 + sy * 9 + (ay / Math.max(neighbors, 1)) * 0.9 + (cy / Math.max(neighbors, 1)) * 0.18 + avoidY;
      let fz = gz * 1.5 + sz * 9 + (az / Math.max(neighbors, 1)) * 0.9 + (cz / Math.max(neighbors, 1)) * 0.18;

      // --- predator evasion: flee the attractor (the shark) ---------------
      if (attractor) {
        const dx = px - attractor.x, dy = py - attractor.y, dz = pz - attractor.z;
        const d = Math.hypot(dx, dy, dz);
        if (d < 26) {
          const f = (26 - d) * 0.55;
          fx += (dx / (d || 1)) * f;
          fy += (dy / (d || 1)) * f;
          fz += (dz / (d || 1)) * f;
        }
      }

      const fl = Math.hypot(fx, fy, fz) || 1;
      fx = (fx / fl) * maxF; fy = (fy / fl) * maxF; fz = (fz / fl) * maxF;

      vx += fx * dtc; vy += fy * dtc; vz += fz * dtc;
      const sp = Math.hypot(vx, vy, vz) || 1;
      const target = speed * (0.85 + 0.3 * Math.sin(i * 1.7));
      vx = (vx / sp) * target; vy = (vy / sp) * target; vz = (vz / sp) * target;

      this.v[i3] = vx; this.v[i3 + 1] = vy; this.v[i3 + 2] = vz;

      let nx = px + vx * dtc, ny = py + vy * dtc, nz = pz + vz * dtc;
      const f2 = heightAt(nx, nz) + 1.6 + this.scale * 0.5;
      if (ny < f2) ny = f2;
      this.p[i3] = nx; this.p[i3 + 1] = ny; this.p[i3 + 2] = nz;
    }

    // --- write instance matrices -----------------------------------------
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      this.tmp.set(this.v[i3], this.v[i3 + 1], this.v[i3 + 2]).normalize();
      this.q.setFromUnitVectors(this.fwd, this.tmp);
      const sc = this.scale * (0.8 + 0.35 * Math.sin(i * 2.3 + this.phase));
      this._scl.set(sc, sc, sc);
      this.matrix.compose(
        this._pos.set(this.p[i3], this.p[i3 + 1], this.p[i3 + 2]),
        this.q,
        this._scl
      );
      this.school.setMatrixAt(i, this.matrix);
    }
    this.school.instanceMatrix.needsUpdate = true;
  }
}

/* --------------------------------------------------------------------------
   the marine director
   ----------------------------------------------------------------------- */

export class Marine {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'marine';
    scene.add(this.group);
    this.materials = [];
    this.schools = [];
    this.swimmers = []; // custom per-frame movers (sharks, whales, eels)
    this.time = 0;
    this.rng = makeRng(2024);

    this.buildSchools();
    this.buildReefFish();
    this.buildSharks();
    this.buildWhales();
    this.buildEels();
    this.buildJellies();
    this.buildMantas();
    this.buildKrill();
  }

  regMaterial(m) { this.materials.push(m); return m; }

  /* ---------------------------------------------------------------- schools */
  buildSchools() {
    // small silver sardine-like fish with a teal back
    const smallGeo = fishGeometry(11, {
      length: 1, height: 0.26, width: 0.11, tailSize: 0.34, dorsalSize: 0.12, segments: 10, sides: 8,
    });
    const silver = this.regMaterial(fishMaterial({
      color: 0x9fd8dd, belly: 0xf2fbfb, stripe: 0x2b6f7d, stripeAmt: 0.0, glow: 0.0, rough: 0.32, metallic: 0.6,
    }));
    const gold = this.regMaterial(fishMaterial({
      color: 0xf5d63c, belly: 0xfff6c8, stripe: 0x1d1d1d, stripeAmt: 0.85, glow: 0.02, rough: 0.4, metallic: 0.3,
    }));
    const teal = this.regMaterial(fishMaterial({
      color: 0x2fa5b5, belly: 0xd6f7f7, stripe: 0x0d3a44, stripeAmt: 0.55, glow: 0.02, rough: 0.4, metallic: 0.35,
    }));
    const violet = this.regMaterial(fishMaterial({
      color: 0x8b5dd0, belly: 0xf0d8ff, stripe: 0x2a1444, stripeAmt: 0.5, glow: 0.03, rough: 0.4, metallic: 0.35,
    }));

    const defs = [
      // hero school: the big silver shoal crossing the nave
      { count: 520, center: new THREE.Vector3(0, 16, -14), radius: 30, seed: 5, mat: silver, scale: 0.95, speed: 6.4 },
      { count: 380, center: new THREE.Vector3(-34, 22, -46), radius: 26, seed: 6, mat: silver, scale: 0.85, speed: 6.0 },
      { count: 300, center: new THREE.Vector3(38, 12, 12), radius: 22, seed: 7, mat: gold, scale: 1.15, speed: 5.0 },
      { count: 340, center: new THREE.Vector3(-16, 10, 34), radius: 24, seed: 8, mat: teal, scale: 1.0, speed: 5.4 },
      { count: 260, center: new THREE.Vector3(20, 26, -76), radius: 24, seed: 9, mat: gold, scale: 1.05, speed: 5.2 },
      { count: 280, center: new THREE.Vector3(-52, 18, 6), radius: 22, seed: 10, mat: violet, scale: 0.9, speed: 5.6 },
      { count: 240, center: new THREE.Vector3(64, 20, -32), radius: 20, seed: 12, mat: teal, scale: 0.85, speed: 6.2 },
      { count: 300, center: new THREE.Vector3(4, 34, -50), radius: 26, seed: 13, mat: silver, scale: 0.8, speed: 6.8 },
      { count: 200, center: new THREE.Vector3(-30, 8, -100), radius: 22, seed: 14, mat: gold, scale: 1.0, speed: 4.8 },
      { count: 260, center: new THREE.Vector3(46, 14, 44), radius: 22, seed: 15, mat: teal, scale: 0.9, speed: 5.4 },
    ];

    defs.forEach((d) => {
      const school = new School({
        count: d.count,
        center: d.center,
        radius: d.radius,
        seed: d.seed,
        geometry: smallGeo,
        material: d.mat,
        scale: d.scale,
        speed: d.speed,
      });
      school.school.userData.school = school;
      this.group.add(school.school);
      this.schools.push(school);
    });
  }

  /* -------------------------------------------------------------- reef fish */
  buildReefFish() {
    // larger, slow individuals that drift near the coral gardens
    const angelGeo = fishGeometry(21, {
      length: 1.0, height: 0.62, width: 0.14, tailSize: 0.4, dorsalSize: 0.24,
      segments: 12, sides: 10, bodyShape: 'disc', tailType: 'round',
    });
    const tangentGeo = fishGeometry(22, {
      length: 1.0, height: 0.5, width: 0.16, tailSize: 0.42, dorsalSize: 0.3,
      segments: 12, sides: 10, bodyShape: 'disc', tailType: 'shark',
    });

    const mYellow = this.regMaterial(fishMaterial({
      color: 0xf7cf2e, belly: 0xfff2a8, stripe: 0x141414, stripeAmt: 1.0, glow: 0.03, rough: 0.38, metallic: 0.25,
    }));
    const mPink = this.regMaterial(fishMaterial({
      color: 0xff7fb5, belly: 0xffe1ef, stripe: 0x5a1638, stripeAmt: 0.5, glow: 0.05, rough: 0.4, metallic: 0.2,
    }));
    const mTeal = this.regMaterial(fishMaterial({
      color: 0x3fd8c8, belly: 0xe6fffd, stripe: 0x0b4f49, stripeAmt: 0.7, glow: 0.04, rough: 0.4, metallic: 0.3,
    }));

    const spots = [
      [6, 20], [-26, 30], [40, 10], [-44, 2], [2, -24], [-20, -46], [34, -52],
      [60, -12], [-66, -24], [14, -96], [-34, -108], [50, -84],
    ];
    const rng = this.rng;
    const list = [];
    spots.forEach((s, i) => {
      const n = 14 + Math.floor(rng.next() * 10);
      for (let k = 0; k < n; k++) {
        const a = rng.next() * TAU;
        const r = 3 + rng.next() * 12;
        const x = s[0] + Math.cos(a) * r;
        const z = s[1] + Math.sin(a) * r;
        const y = heightAt(x, z) + 1.4 + rng.next() * 7;
        list.push({
          x, y, z,
          s: 0.35 + rng.next() * 0.5,
          speed: 1.6 + rng.next() * 1.6,
          phase: rng.next() * TAU,
          cx: s[0], cz: s[1], rad: r,
          mat: rng.next() < 0.4 ? mYellow : rng.next() < 0.5 ? mTeal : mPink,
          geo: rng.next() < 0.5 ? angelGeo : tangentGeo,
        });
      }
    });

    // group by material+geometry so we can instance them
    const buckets = new Map();
    list.forEach((f) => {
      const key = `${f.mat.uuid}|${f.geo.uuid}`;
      if (!buckets.has(key)) buckets.set(key, { mat: f.mat, geo: f.geo, items: [] });
      buckets.get(key).items.push(f);
    });

    this.reef = [];
    this._rq = new THREE.Quaternion();
    this._re = new THREE.Euler();
    this._rv = new THREE.Vector3();
    this._rs = new THREE.Vector3();
    this._rm = new THREE.Matrix4();
    buckets.forEach((b) => {
      const inst = new THREE.InstancedMesh(b.geo, b.mat, b.items.length);
      inst.frustumCulled = false;
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.name = 'reef-fish';
      this.group.add(inst);
      this.reef.push({ inst, items: b.items, mats: b.items.map(() => new THREE.Matrix4()) });
    });
  }

  /* ------------------------------------------------------------------ sharks */
  buildSharks() {
    const geo = this.sharkGeometry();
    const mat = this.regMaterial(new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        #include <common>
        ${NOISE}
        uniform float uTime;
        attribute float aBody;
        attribute float aFin;
        varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vViewDir;
        varying float vBody; varying float vFin;
        void main(){
          vBody = aBody; vFin = aFin;
          vec3 p = position;
          // slow, powerful tail sweep
          float wave = sin(uTime * 1.25 - aBody * 4.2) * pow(aBody, 1.7) * 0.22;
          p.z += wave;
          p.x += sin(uTime * 1.25 - aBody * 1.2) * aBody * 0.02;
          p.z += sin(uTime * 2.0 + aBody * 8.0) * aFin * 0.05;
          mat4 im = mat4(1.0);
          #ifdef USE_INSTANCING
            im = instanceMatrix;
          #endif
          mat3 nm = mat3(modelMatrix) * mat3(im);
          vNormalW = normalize(nm * normal);
          vWorld = (modelMatrix * im * vec4(p, 1.0)).xyz;
          vViewDir = normalize(cameraPosition - vWorld);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        ${NOISE}
        ${CAUSTICS}
        ${ATMOS}
        ${LIGHTING}
        uniform vec3 uTop; uniform vec3 uBelly; uniform vec3 uFin;
        varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vViewDir;
        varying float vBody; varying float vFin;
        void main(){
          vec3 N = normalize(vNormalW);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(vViewDir);
          float dorsal = smoothstep(-0.55, 0.5, N.y);
          vec3 albedo = mix(uBelly, uTop, dorsal);
          albedo = mix(albedo, uFin, vFin * 0.55);
          // countershading break line, slightly ragged
          float breakLine = smoothstep(0.44, 0.5, dorsal + vnoise2(vWorld.xz * 3.0) * 0.08);
          albedo = mix(uBelly * 1.04, albedo, breakLine);
          float ao = mix(1.0, 0.8, vFin);
          vec3 col = shadeSurface(albedo, N, V, vWorld, 0.52, 0.55, 1.1, 0.45, 0.15, ao);
          float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
          col += uWaterColor * fres * 0.45;
          col = applyAtmos(col, vWorld, -V);
          gl_FragColor = vec4(col, 1.0);
        }`,
      uniforms: {
        uTime: { value: 0 },
        uTop: { value: new THREE.Color(0x6b7d88) },
        uBelly: { value: new THREE.Color(0xdfe8e8) },
        uFin: { value: new THREE.Color(0x4c5a63) },
        ...ATMOS_UNIFORMS(),
        ...LIGHT_UNIFORMS(),
      },
      side: THREE.DoubleSide,
    }));
    this.sharkMat = mat;

    const paths = [
      { radius: 46, y: 14, speed: 0.055, offset: 0, scale: 22, tilt: 0.06 },
      { radius: 66, y: 24, speed: -0.038, offset: 2.1, scale: 16, tilt: -0.05 },
      { radius: 58, y: 8, speed: 0.031, offset: 4.4, scale: 12, tilt: 0.03 },
    ];
    this.sharks = paths.map((p, i) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'shark-' + i;
      mesh.scale.setScalar(p.scale);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return { mesh, path: p, pos: new THREE.Vector3(), prev: new THREE.Vector3(), init: false };
    });
  }

  sharkGeometry() {
    // long fusiform body with a big lunate tail, dorsal, pectorals
    const rng = makeRng(77);
    const pos = [], nrm = [], aBody = [], aFin = [], idx = [];
    const push = (p, n, b, f) => {
      pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); aBody.push(b); aFin.push(f);
      return pos.length / 3 - 1;
    };
    const segments = 20, sides = 12;
    const length = 1.0, height = 0.24, width = 0.17;
    const rings = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      // pointed snout, thick middle, tapering to a thin caudal peduncle
      const r = Math.sin(Math.pow(t, 0.62) * Math.PI) * (1 - t * 0.15) + 0.02;
      const hh = (1 - t * 0.45);
      const x = (0.55 - t) * length;
      const ring = [];
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * TAU;
        const cy = Math.cos(a), cz = Math.sin(a);
        const yy = cy * height * 0.5 * r * hh;
        ring.push(push([x, yy > 0 ? yy * 1.1 : yy * 0.9, cz * width * 0.5 * r], [0, cy, cz], t, 0));
      }
      rings.push(ring);
    }
    for (let i = 0; i < segments; i++)
      for (let s = 0; s < sides; s++) {
        const a = rings[i][s], b = rings[i][(s + 1) % sides];
        const c = rings[i + 1][(s + 1) % sides], d = rings[i + 1][s];
        idx.push(a, b, c, a, c, d);
      }
    const nose = push([0.55, 0, 0], [1, 0, 0], 0, 0);
    for (let s = 0; s < sides; s++) idx.push(nose, rings[0][s], rings[0][(s + 1) % sides]);
    const tailRoot = push([-0.45, 0, 0], [-1, 0, 0], 1, 0);
    for (let s = 0; s < sides; s++) idx.push(tailRoot, rings[segments][(s + 1) % sides], rings[segments][s]);

    // caudal fin: tall upper lobe, small lower
    for (const side of [1, -1]) {
      const rootx = -0.44;
      const upper = side > 0;
      const tipY = upper ? 0.30 : -0.14;
      const tipX = upper ? -0.66 : -0.60;
      const a = push([rootx, 0, -0.006], [0, 0, -1], 1, 1);
      const b = push([rootx, 0, 0.006], [0, 0, 1], 1, 1);
      const c = push([tipX, tipY, 0.004], [0, 0, 1], 1, 1);
      const d = push([tipX, tipY, -0.004], [0, 0, -1], 1, 1);
      const e = push([-0.56, tipY * 0.35, 0], [0, 0, 1], 1, 1);
      idx.push(a, b, c, a, c, d);
      idx.push(b, e, c);
    }
    // dorsal fin
    {
      const pts = [];
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        const bx = 0.18 - t * 0.32;
        const by = 0.115 + Math.sin(t * Math.PI * 0.9) * 0.13;
        const a = push([bx, 0.1, -0.005], [0, 0, -1], 0.25 + t * 0.4, 1);
        const b = push([bx, by, 0.005], [0, 0, 1], 0.25 + t * 0.4, 1);
        if (pts.length) { idx.push(pts[0], a, b); idx.push(pts[0], b, pts[1]); }
        pts[0] = a; pts[1] = b;
      }
    }
    // pectoral fins — the wide wings
    for (const side of [1, -1]) {
      const a = push([0.14, -0.07, 0], [0, 0, side], 0.3, 1);
      const b = push([-0.05, -0.11, side * 0.13], [0, 0, side], 0.5, 1);
      const c = push([0.12, -0.09, side * 0.03], [0, 0, side], 0.3, 1);
      idx.push(a, b, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('aBody', new THREE.Float32BufferAttribute(aBody, 1));
    g.setAttribute('aFin', new THREE.Float32BufferAttribute(aFin, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }

  /* ----------------------------------------------------------------- whales */
  buildWhales() {
    const geo = this.whaleGeometry();
    const mat = this.regMaterial(new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        #include <common>
        ${NOISE}
        uniform float uTime;
        attribute float aBody;
        attribute float aFin;
        varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vViewDir;
        varying float vBody; varying float vFin;
        void main(){
          vBody = aBody; vFin = aFin;
          vec3 p = position;
          float wave = sin(uTime * 0.55 - aBody * 3.0) * pow(aBody, 1.6) * 0.09;
          p.z += wave;
          p.z += sin(uTime * 0.8 + aBody * 5.0) * aFin * 0.04;
          mat4 im = mat4(1.0);
          #ifdef USE_INSTANCING
            im = instanceMatrix;
          #endif
          mat3 nm = mat3(modelMatrix) * mat3(im);
          vNormalW = normalize(nm * normal);
          vWorld = (modelMatrix * im * vec4(p, 1.0)).xyz;
          vViewDir = normalize(cameraPosition - vWorld);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        ${NOISE}
        ${CAUSTICS}
        ${ATMOS}
        ${LIGHTING}
        uniform vec3 uTop; uniform vec3 uBelly; uniform float uKelps;
        varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vViewDir;
        varying float vBody; varying float vFin;
        void main(){
          vec3 N = normalize(vNormalW);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(vViewDir);
          float dorsal = smoothstep(-0.5, 0.4, N.y);
          vec3 albedo = mix(uBelly, uTop, dorsal);

          // mottled skin + pale barnacle scars + throat grooves
          float mottle = fbm2(vWorld.xz * 0.19 + vWorld.y * 0.3, 4);
          albedo *= 0.82 + 0.36 * mottle;
          float scars = smoothstep(0.86, 0.98, vnoise2(vWorld.xz * 0.7 + vWorld.y));
          albedo = mix(albedo, vec3(0.82, 0.85, 0.83), scars * 0.5);
          float grooves = smoothstep(0.5, 0.9, sin(vBody * 60.0) * 0.5 + 0.5) * smoothstep(0.55, 0.2, dorsal);
          albedo *= 1.0 - grooves * 0.18;

          float ao = mix(1.0, 0.82, vFin);
          vec3 col = shadeSurface(albedo, N, V, vWorld, 0.68, 0.3, 1.0, 0.4, 0.1, ao);
          float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
          col += uWaterColor * fres * 0.5;
          col = applyAtmos(col, vWorld, -V);
          gl_FragColor = vec4(col, 1.0);
        }`,
      uniforms: {
        uTime: { value: 0 },
        uTop: { value: new THREE.Color(0x46525f) },
        uBelly: { value: new THREE.Color(0xcfd8d6) },
        uKelps: { value: 0 },
        ...ATMOS_UNIFORMS(),
        ...LIGHT_UNIFORMS(),
      },
      side: THREE.DoubleSide,
    }));
    this.whaleMat = mat;

    const defs = [
      { radius: 96, y: 42, speed: 0.021, offset: 0.6, scale: 46, tilt: 0.02 },
      { radius: 78, y: 30, speed: -0.016, offset: 3.4, scale: 30, tilt: -0.03 },
    ];
    this.whales = defs.map((d, i) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'whale-' + i;
      mesh.scale.setScalar(d.scale);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return { mesh, def: d, pos: new THREE.Vector3() };
    });
  }

  whaleGeometry() {
    const pos = [], nrm = [], aBody = [], aFin = [], idx = [];
    const push = (p, n, b, f) => {
      pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); aBody.push(b); aFin.push(f);
      return pos.length / 3 - 1;
    };
    const segments = 22, sides = 14;
    const length = 1.0, height = 0.2, width = 0.17;
    const rings = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      // blunt head, barrel body, tapering peduncle
      const r = Math.sin(Math.pow(t, 0.5) * Math.PI) * (1 - t * 0.05) + 0.02;
      const hh = 1 - t * 0.3;
      const x = (0.5 - t) * length;
      const ring = [];
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * TAU;
        const cy = Math.cos(a), cz = Math.sin(a);
        const yy = cy * height * 0.5 * r * hh;
        ring.push(push([x, yy, cz * width * 0.5 * r], [0, cy, cz], t, 0));
      }
      rings.push(ring);
    }
    for (let i = 0; i < segments; i++)
      for (let s = 0; s < sides; s++) {
        const a = rings[i][s], b = rings[i][(s + 1) % sides];
        const c = rings[i + 1][(s + 1) % sides], d = rings[i + 1][s];
        idx.push(a, b, c, a, c, d);
      }
    const nose = push([0.5, 0, 0], [1, 0, 0], 0, 0);
    for (let s = 0; s < sides; s++) idx.push(nose, rings[0][s], rings[0][(s + 1) % sides]);
    const tailRoot = push([-0.5, 0, 0], [-1, 0, 0], 1, 0);
    for (let s = 0; s < sides; s++) idx.push(tailRoot, rings[segments][(s + 1) % sides], rings[segments][s]);

    // wide horizontal flukes
    for (const side of [1, -1]) {
      const a = push([-0.5, 0, 0], [0, 1, 0], 1, 1);
      const b = push([-0.62, 0, side * 0.06], [0, 1, 0], 1, 1);
      const c = push([-0.62, 0, side * 0.34], [0, 1, 0], 1, 1);
      const d = push([-0.52, 0, side * 0.26], [0, 1, 0], 1, 1);
      idx.push(a, b, c, a, c, d);
    }
    // long pectoral flippers
    for (const side of [1, -1]) {
      const a = push([0.26, -0.02, side * 0.05], [0, 1, 0], 0.3, 1);
      const b = push([0.06, -0.05, side * 0.26], [0, 1, 0], 0.5, 1);
      const c = push([0.24, -0.01, side * 0.12], [0, 1, 0], 0.35, 1);
      idx.push(a, b, c);
    }
    // small dorsal ridge
    {
      const a = push([-0.2, 0.1, 0], [0, 0, -1], 0.7, 1);
      const b = push([-0.28, 0.14, 0], [0, 0, 1], 0.75, 1);
      const c = push([-0.36, 0.09, 0], [0, 0, 1], 0.8, 1);
      idx.push(a, b, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('aBody', new THREE.Float32BufferAttribute(aBody, 1));
    g.setAttribute('aFin', new THREE.Float32BufferAttribute(aFin, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }

  /* ------------------------------------------------------------------- eels */
  buildEels() {
    const geo = this.eelGeometry();
    const mat = this.regMaterial(new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        #include <common>
        ${NOISE}
        uniform float uTime;
        attribute float aBody;
        attribute float aFin;
        varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vViewDir;
        varying float vBody; varying float vCharge; varying float vSurge;
        void main(){
          vBody = aBody;
          vec3 p = position;
          // a travelling serpentine wave down the whole length
          float ph = uTime * 1.9 - aBody * 9.5;
          p.z += sin(ph) * pow(aBody, 1.3) * 0.09;
          p.y += cos(ph * 0.9) * pow(aBody, 1.5) * 0.03;
          // voltage surges flicker along the body
          vSurge = pow(fract(aBody * 4.0 - uTime * 1.1), 6.0);
          vCharge = aFin;
          mat4 im = mat4(1.0);
          #ifdef USE_INSTANCING
            im = instanceMatrix;
          #endif
          mat3 nm = mat3(modelMatrix) * mat3(im);
          vNormalW = normalize(nm * normal);
          vWorld = (modelMatrix * im * vec4(p, 1.0)).xyz;
          vViewDir = normalize(cameraPosition - vWorld);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        ${NOISE}
        ${CAUSTICS}
        ${ATMOS}
        ${LIGHTING}
        ${POINT_GLOW}
        uniform vec3 uDark; uniform vec3 uStripe; uniform vec3 uChargeColor;
        varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vViewDir;
        varying float vBody; varying float vCharge; varying float vSurge;
        void main(){
          vec3 N = normalize(vNormalW); if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(vViewDir);

          // mottled olive-black body with a pale ventral stripe
          vec3 albedo = mix(uDark, vec3(0.09, 0.11, 0.10), vnoise2(vWorld.xz * 6.0 + vBody * 9.0));
          float belly = smoothstep(-0.1, -0.8, N.y);
          albedo = mix(albedo, uStripe, belly * 0.7);
          // lateral line of tiny luminous organs
          float lateral = smoothstep(0.03, 0.0, abs(abs(N.y) - 0.0)) * smoothstep(0.15, 0.5, abs(N.z));
          float organs = smoothstep(0.55, 0.95, vnoise2(vec2(vBody * 90.0, 1.0))) * smoothstep(0.0, 0.3, abs(N.y));

          float ao = 0.85;
          vec3 col = shadeSurface(albedo, N, V, vWorld, 0.5, 0.4, 1.1, 0.5, 0.2, ao);

          // the charge: a cyan arc travelling down the flank, brightest at the head
          float arc = pow(vSurge, 3.0);
          vec3 chargeCol = uChargeColor * (0.35 + 2.4 * arc) * (0.4 + organs * 2.2);
          chargeCol += uChargeColor * lateral * 0.4;
          col += chargeCol * (0.55 + 0.45 * vCharge);

          // soft point light bleeding onto its own body
          col += pointGlow(vWorld, N, 0.004) * 0.4;

          col = applyAtmos(col, vWorld, -V);
          gl_FragColor = vec4(col, 1.0);
        }`,
      uniforms: {
        uTime: { value: 0 },
        uDark: { value: new THREE.Color(0x161f1c) },
        uStripe: { value: new THREE.Color(0xb9a765) },
        uChargeColor: { value: new THREE.Color(PAL.eelCharge) },
        uGlowPos: { value: new THREE.Vector3() },
        uGlowColor: { value: new THREE.Color(PAL.eelCharge) },
        uGlowPower: { value: 0.0 },
        ...ATMOS_UNIFORMS(),
        ...LIGHT_UNIFORMS(),
      },
      side: THREE.DoubleSide,
    }));
    this.eelMat = mat;

    // arcs of electricity: one additive ribbon per eel, rebuilt each frame
    const arcMatProto = new THREE.ShaderMaterial({
      vertexShader: `varying float vS; void main(){ vS = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; varying float vS; void main(){ gl_FragColor = vec4(uColor * (0.4 + vS), 0.9); }`,
      uniforms: { uColor: { value: new THREE.Color(0x9ffcff) } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.arcs = [];
    // the prototype stays out of the per-frame uniform list; each eel clone
    // is registered below so it gets uTime/uCamPos updates
    this.eelProto = mat;

    this.eels = EEL_NESTS.map((n, i) => {
      // each eel owns a material so its charge lights only its own body
      const ownMat = mat.clone();
      ownMat.uniforms = THREE.UniformsUtils.clone(mat.uniforms);
      ownMat.uniforms.uGlowPos.value = new THREE.Vector3(n.x, heightAt(n.x, n.z) + 1.2, n.z);
      this.materials.push(ownMat);

      const mesh = new THREE.Mesh(geo, ownMat);
      const y = heightAt(n.x, n.z) + 0.2;
      mesh.position.set(n.x, y, n.z);
      mesh.scale.setScalar(0.55 + (i % 3) * 0.12);
      this.group.add(mesh);

      // the bolt: its own geometry, so six eels discharge independently
      const arcGeo = new THREE.BufferGeometry();
      const arcPositions = new Float32Array(3 * 2 * 12);
      arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));
      const line = new THREE.Line(arcGeo, arcMatProto);
      line.frustumCulled = false;
      line.visible = false;
      this.group.add(line);
      this.arcs.push({ geo: arcGeo, positions: arcPositions });

      return {
        mesh, line, mat: ownMat, arcPositions, arcGeo,
        seed: n.seed, phase: this.rng.next() * TAU,
        mouth: new THREE.Vector3(n.x, y, n.z),
        home: new THREE.Vector3(n.x, y, n.z),
        arcT: 0,
      };
    });
  }

  eelGeometry() {
    const pos = [], nrm = [], aBody = [], aFin = [], idx = [];
    const push = (p, n, b, f) => {
      pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); aBody.push(b); aFin.push(f);
      return pos.length / 3 - 1;
    };
    const segments = 34, sides = 8;
    const length = 3.2, w = 0.10;
    const rings = [];
    // the eel rears up out of its burrow: the spine curls from vertical to forward
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const curl = Math.sin(t * Math.PI * 0.85);
      const x = -0.9 + curl * 0.9;
      const y = 0.02 + Math.sin(t * Math.PI * 0.55) * 1.55;
      const r = (1 - t * 0.82) * w + 0.012;
      const ring = [];
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * TAU;
        const cy = Math.cos(a), cz = Math.sin(a);
        ring.push(push([x, y + cy * r, cz * r * 1.25], [Math.cos(t * 2.0), cy, cz], t, 0));
      }
      rings.push(ring);
    }
    for (let i = 0; i < segments; i++)
      for (let s = 0; s < sides; s++) {
        const a = rings[i][s], b = rings[i][(s + 1) % sides];
        const c = rings[i + 1][(s + 1) % sides], d = rings[i + 1][s];
        idx.push(a, b, c, a, c, d);
      }
    // head: wedge jaw
    const headY = 0.02 + Math.sin(0 * Math.PI * 0.55) * 1.55;
    const hb = push([-0.98, headY + 0.03, 0], [-1, 0.2, 0], 0, 0);
    const hc = push([-0.88, headY - 0.03, 0], [-1, -0.2, 0], 0.02, 0);
    for (let s = 0; s < sides; s++) {
      idx.push(hb, rings[0][s], rings[0][(s + 1) % sides]);
    }
    // continuous dorsal fin ridge
    const finRoot = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const seg = Math.floor(t * segments);
      const ring = rings[seg][0];
      const verts = pos[ring * 3 + 1];
      const a = push([pos[ring * 3], pos[ring * 3 + 1] + 0.02, 0], [0, 0, 1], t, 1);
      const b = push([pos[ring * 3], pos[ring * 3 + 1] + 0.06 + Math.sin(t * Math.PI) * 0.03, 0], [0, 0, 1], t, 1);
      if (finRoot.length) { idx.push(finRoot[0], a, b); idx.push(finRoot[0], b, finRoot[1]); }
      finRoot[0] = a; finRoot[1] = b;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('aBody', new THREE.Float32BufferAttribute(aBody, 1));
    g.setAttribute('aFin', new THREE.Float32BufferAttribute(aFin, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }

  /* --------------------------------------------------------------- jellies */
  buildJellies() {
    const geo = this.jellyGeometry();
    const mat = this.regMaterial(new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        #include <common>
        ${NOISE}
        uniform float uTime;
        attribute float aBell;
        varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vViewDir;
        varying float vBell;
        void main(){
          vBell = aBell;
          vec3 p = position;
          // pulse the bell: contract on the y axis, swell on xz
          float pulse = sin(uTime * 1.6 + aBell * 2.0);
          p.y *= 1.0 + pulse * 0.14 * aBell;
          p.xz *= 1.0 - pulse * 0.10 * aBell;
          mat4 im = mat4(1.0);
          #ifdef USE_INSTANCING
            im = instanceMatrix;
          #endif
          mat3 nm = mat3(modelMatrix) * mat3(im);
          vNormalW = normalize(nm * normal);
          vWorld = (modelMatrix * im * vec4(p, 1.0)).xyz;
          vViewDir = normalize(cameraPosition - vWorld);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        ${NOISE}
        ${ATMOS}
        ${LIGHTING}
        uniform vec3 uBody; uniform vec3 uGlowColor;
        varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vViewDir;
        varying float vBell;
        void main(){
          vec3 N = normalize(vNormalW); if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(vViewDir);
          float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.2);
          // translucent gel, brighter at the rim where light grazes it
          vec3 col = uBody * (0.28 + 1.6 * fres);
          // internal organs glow
          float organ = smoothstep(0.6, 0.0, length(N.xz)) * smoothstep(0.2, 0.9, N.y);
          col += uGlowColor * organ * (0.4 + 0.4 * sin(uTime * 2.2 + vBell * 6.0));
          // rim bioluminescence
          col += uGlowColor * pow(fres, 2.5) * 1.1;
          col += uBody * 0.16;
          col = applyAtmos(col, vWorld, -V);
          float alpha = 0.30 + fres * 0.62;
          gl_FragColor = vec4(col, alpha);
        }`,
      uniforms: {
        uTime: { value: 0 },
        uBody: { value: new THREE.Color(0xffa8e4) },
        uGlowColor: { value: new THREE.Color(0xff5ecf) },
        ...ATMOS_UNIFORMS(),
        ...LIGHT_UNIFORMS(),
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }));
    this.jellyMat = mat;

    const list = [];
    JELLY_CLUSTERS.forEach((c) => {
      const rng = makeRng(c.seed);
      for (let i = 0; i < c.n; i++) {
        const a = rng.next() * TAU;
        const r = Math.sqrt(rng.next()) * c.r;
        const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
        list.push({
          x, y: c.y + rng.gauss() * 8, z,
          s: 0.5 + rng.next() * 1.4,
          phase: rng.next() * TAU,
          bob: 1 + rng.next() * 2,
        });
      }
    });
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    inst.frustumCulled = false;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.renderOrder = 10;
    inst.name = 'jellies';
    this.group.add(inst);
    this.jellies = { inst, list, base: list.map((l) => l.y) };
  }

  jellyGeometry() {
    const pos = [], nrm = [], aBell = [], idx = [];
    const push = (p, n, b) => {
      pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); aBell.push(b);
      return pos.length / 3 - 1;
    };
    const rings = 8, segs = 18;
    const base = 0;
    for (let ri = 0; ri <= rings; ri++) {
      const t = ri / rings;
      const phi = t * Math.PI * 0.55;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * TAU;
        const x = Math.sin(phi) * Math.cos(a) * 0.5;
        const z = Math.sin(phi) * Math.sin(a) * 0.5;
        const y = Math.cos(phi) * 0.5;
        const n = new THREE.Vector3(x, y * 0.8, z).normalize();
        push([x, y, z], [n.x, n.y, n.z], t);
      }
    }
    for (let ri = 0; ri < rings; ri++)
      for (let s = 0; s < segs; s++) {
        const a = base + ri * (segs + 1) + s;
        const c = a + segs + 1;
        idx.push(a, a + 1, c + 1, a, c + 1, c);
      }
    // tentacles: thin ribbons hanging below the rim
    const tn = 12;
    for (let i = 0; i < tn; i++) {
      const a = (i / tn) * TAU;
      const r = 0.44;
      let prev = null;
      for (let k = 0; k <= 5; k++) {
        const tt = k / 5;
        const y = -tt * (0.6 + (i % 4) * 0.18);
        const rr = r * (1 - tt * 0.25);
        const sway = Math.sin(tt * 3.0 + i) * 0.03;
        const x = Math.cos(a) * rr + sway;
        const z = Math.sin(a) * rr + sway;
        const w = 0.012 * (1 - tt * 0.7);
        const p0 = push([x - w, y, z], [Math.cos(a), 0, Math.sin(a)], 1.2);
        const p1 = push([x + w, y, z], [Math.cos(a), 0, Math.sin(a)], 1.2);
        if (prev) { idx.push(prev[0], p0, p1, prev[0], p1, prev[1]); }
        prev = [p0, p1];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('aBell', new THREE.Float32BufferAttribute(aBell, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }

  /* ----------------------------------------------------------------- mantas */
  buildMantas() {
    const geo = this.mantaGeometry();
    const mat = this.regMaterial(new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        #include <common>
        ${NOISE}
        uniform float uTime;
        attribute float aWing; attribute float aBody;
        varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vViewDir;
        varying float vWing; varying float vBody;
        void main(){
          vWing = aWing; vBody = aBody;
          vec3 p = position;
          // slow flapping, hinged at the body
          float flap = sin(uTime * 1.1 - abs(aWing) * 2.2 + aBody * 1.5);
          p.y += flap * 0.22 * pow(abs(aWing), 1.4);
          p.z += sin(uTime * 0.9 + aBody * 4.0) * 0.03;
          mat4 im = mat4(1.0);
          #ifdef USE_INSTANCING
            im = instanceMatrix;
          #endif
          mat3 nm = mat3(modelMatrix) * mat3(im);
          vNormalW = normalize(nm * normal);
          vWorld = (modelMatrix * im * vec4(p, 1.0)).xyz;
          vViewDir = normalize(cameraPosition - vWorld);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        ${NOISE}
        ${ATMOS}
        ${LIGHTING}
        uniform vec3 uTop; uniform vec3 uBelly;
        varying vec3 vWorld; varying vec3 vNormalW; varying vec3 vViewDir;
        varying float vWing; varying float vBody;
        void main(){
          vec3 N = normalize(vNormalW); if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(vViewDir);
          float dorsal = step(0.0, N.y);
          vec3 albedo = mix(uBelly, uTop, dorsal);
          albedo *= 0.85 + 0.3 * vnoise2(vWorld.xz * 2.0 + vBody * 4.0);
          float spots = smoothstep(0.7, 0.95, vnoise2(vWorld.xz * 9.0)) * dorsal;
          albedo = mix(albedo, vec3(0.85), spots * 0.3);
          vec3 col = shadeSurface(albedo, N, V, vWorld, 0.55, 0.5, 1.0, 0.5, 0.35, 1.0);
          col = applyAtmos(col, vWorld, -V);
          gl_FragColor = vec4(col, 1.0);
        }`,
      uniforms: {
        uTime: { value: 0 },
        uTop: { value: new THREE.Color(0x2a3644) },
        uBelly: { value: new THREE.Color(0xdfe9e9) },
        ...ATMOS_UNIFORMS(),
        ...LIGHT_UNIFORMS(),
      },
      side: THREE.DoubleSide,
    }));
    this.mantaMat = mat;
    this.mantas = [];
    const defs = [
      { radius: 40, y: 26, speed: 0.07, offset: 1.2, scale: 12 },
      { radius: 62, y: 18, speed: -0.05, offset: 3.9, scale: 9 },
    ];
    defs.forEach((d, i) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.setScalar(d.scale);
      mesh.frustumCulled = false;
      mesh.name = 'manta-' + i;
      this.group.add(mesh);
      this.mantas.push({ mesh, def: d });
    });
  }

  mantaGeometry() {
    const pos = [], nrm = [], aWing = [], aBody = [], idx = [];
    const push = (p, n, w, b) => {
      pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); aWing.push(w); aBody.push(b);
      return pos.length / 3 - 1;
    };
    // diamond wing planform lofted with slight thickness
    const cols = 9, rows = 9;
    const grid = [];
    for (let j = 0; j < rows; j++) {
      const v = j / (rows - 1); // 0 leading edge … 1 trailing
      const row = [];
      for (let i = 0; i < cols; i++) {
        const u = (i / (cols - 1)) * 2 - 1; // -1 left … 1 right
        const span = 0.5;
        // leading edge sweeps back, wings taper to points
        const halfSpan = Math.pow(1 - v * 0.86, 0.85);
        const x = u * span * halfSpan;
        const z = -v * 0.62 + Math.abs(u) * 0.10;
        const y = Math.sin(Math.abs(u) * Math.PI) * 0.02 - v * 0.01;
        row.push(push([x, y, z], [0, 1, 0], u, v));
      }
      grid.push(row);
    }
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < cols - 1; i++) {
        const a = grid[j][i], b = grid[j][i + 1];
        const c = grid[j + 1][i + 1], d = grid[j + 1][i];
        idx.push(a, d, c, a, c, b);
      }
    // cephalic fins
    for (const side of [1, -1]) {
      const a = push([side * 0.06, 0, 0.03], [0, 1, 0], side * 0.2, 0);
      const b = push([side * 0.14, 0.01, 0.14], [0, 1, 0], side * 0.35, 0);
      const c = push([side * 0.04, 0, 0.12], [0, 1, 0], side * 0.1, 0);
      idx.push(a, b, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('aWing', new THREE.Float32BufferAttribute(aWing, 1));
    g.setAttribute('aBody', new THREE.Float32BufferAttribute(aBody, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }

  /* ---------------------------------------------------------------- krill */
  buildKrill() {
    // plankton specks catching the light — a pure points field that sells volume
    const count = 4200;
    const rng = makeRng(321);
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const a = rng.next() * TAU;
      const r = Math.sqrt(rng.next()) * 150;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      pos[i * 3] = x;
      pos[i * 3 + 1] = heightAt(x, z) + 1 + rng.next() * 55;
      pos[i * 3 + 2] = z;
      seed[i * 2] = rng.next();
      seed[i * 2 + 1] = rng.next();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        ${NOISE}
        uniform float uTime; uniform vec3 uCamPos;
        attribute vec2 aSeed;
        varying float vAlpha; varying float vGlow;
        void main(){
          vec3 p = position;
          float t = uTime * (0.15 + aSeed.x * 0.3);
          p.x += sin(t + aSeed.y * 20.0) * 2.2;
          p.y += cos(t * 0.7 + aSeed.x * 14.0) * 1.2;
          p.z += sin(t * 0.9 + aSeed.y * 9.0) * 2.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          gl_PointSize = (1.0 + aSeed.y * 2.6) * (34.0 / max(d, 1.0));
          // fade the field out right at the camera so it never fogs the lens
          vAlpha = smoothstep(1.0, 8.0, d) * smoothstep(220.0, 60.0, d);
          vGlow = 0.4 + 0.6 * sin(uTime * (0.6 + aSeed.x * 2.0) + aSeed.y * 40.0);
        }`,
      fragmentShader: `varying float vAlpha; varying float vGlow;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c);
          if (r > 0.5) discard;
          float a = smoothstep(0.5, 0.0, r);
          vec3 col = mix(vec3(0.55, 0.95, 1.0), vec3(1.0, 0.85, 0.95), vGlow);
          gl_FragColor = vec4(col, a * vAlpha * (0.25 + vGlow * 0.4));
        }`,
      uniforms: { uTime: { value: 0 }, uCamPos: { value: new THREE.Vector3() } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.krillMat = mat;
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.name = 'krill';
    this.group.add(pts);
  }

  /* ---------------------------------------------------------------- update */
  update(dt, time, camera) {
    this.time = time;
    const S = this._scratch || (this._scratch = {
      a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(),
      q: new THREE.Quaternion(), m: new THREE.Matrix4(), e: new THREE.Euler(),
      one: new THREE.Vector3(1, 0, 0), zax: new THREE.Vector3(0, 0, 1),
    });
    for (const m of this.materials) {
      if (m.uniforms.uTime) m.uniforms.uTime.value = time;
      if (m.uniforms.uCamPos) m.uniforms.uCamPos.value.copy(camera.position);
    }
    if (this.krillMat) {
      this.krillMat.uniforms.uTime.value = time;
      this.krillMat.uniforms.uCamPos.value.copy(camera.position);
    }

    // --- schools, evading the nearest shark -------------------------------
    let nearest = null, nd = Infinity;
    for (const s of this.sharks) {
      if (!s.init) continue;
      const d = s.pos.distanceToSquared(camera.position);
      if (d < nd) { nd = d; nearest = s.pos; }
    }
    for (let i = 0; i < this.schools.length; i++) {
      // stagger updates: refresh a couple of schools per frame for CPU headroom
      if ((i + Math.floor(time * 8)) % 3 !== 0) {
        this.schools[i].update(dt, time, nearest);
      }
    }

    // --- reef fish: slow lissajous loops around their gardens ------------
    for (const r of this.reef) {
      r.items.forEach((f, i) => {
        const a = time * (0.18 + (i % 5) * 0.03) + f.phase;
        const x = f.cx + Math.cos(a) * (f.rad + Math.sin(a * 2.3) * 3);
        const z = f.cz + Math.sin(a * 0.9) * (f.rad + Math.cos(a * 1.7) * 3);
        const y = f.y + Math.sin(a * 1.6) * 0.8;
        const yaw = Math.atan2(Math.cos(a) * -1, Math.sin(a) * -0.9);
        const q = this._rq.setFromEuler(this._re.set(0, -yaw + Math.PI, 0));
        const m = r.mats[i];
        m.compose(this._rv.set(x, y, z), q, this._rs.set(f.s, f.s, f.s));
        r.inst.setMatrixAt(i, m);
      });
      r.inst.instanceMatrix.needsUpdate = true;
    }

    // --- sharks: wide orbits, banking into turns ------------------------
    for (const s of this.sharks) {
      const p = s.path;
      const a = time * p.speed + p.offset;
      const x = Math.cos(a) * p.radius;
      const z = Math.sin(a) * p.radius * 0.75 - 10;
      const y = p.y + Math.sin(a * 1.7 + p.offset) * 4;
      s.pos.set(x, Math.max(y, heightAt(x, z) + 6), z);
      if (!s.init) { s.prev.copy(s.pos); s.init = true; }
      s.mesh.position.copy(s.pos);
      const dir = S.a.copy(s.pos).sub(s.prev);
      if (dir.lengthSq() > 0.001) {
        dir.normalize();
        s.prev.copy(s.pos);
        S.q.setFromUnitVectors(S.one, dir);
        s.mesh.quaternion.slerp(S.q, 0.08);
        s.mesh.rotateX(-0.12 * Math.sign(p.speed));
      }
    }

    // --- whales: slow, enormous, far out --------------------------------
    for (const w of this.whales) {
      const d = w.def;
      const a = time * d.speed + d.offset;
      const x = Math.cos(a) * d.radius;
      const z = Math.sin(a) * d.radius + 10;
      const y = d.y + Math.sin(a * 1.3) * 5;
      w.pos.set(x, y, z);
      w.mesh.position.copy(w.pos);
      const tx = -Math.sin(a) * Math.sign(d.speed);
      const tz = Math.cos(a) * Math.sign(d.speed);
      const dir = S.a.set(tx, Math.sin(a * 1.3) * 0.1, tz).normalize();
      S.q.setFromUnitVectors(S.one, dir);
      w.mesh.quaternion.slerp(S.q, 0.05);
    }

    // --- mantas ---------------------------------------------------------
    for (const mg of this.mantas) {
      const d = mg.def;
      const a = time * d.speed + d.offset;
      const x = Math.cos(a) * d.radius;
      const z = Math.sin(a) * d.radius * 0.9 - 20;
      const y = d.y + Math.sin(a * 2.1) * 3;
      mg.mesh.position.set(x, Math.max(y, heightAt(x, z) + 5), z);
      const tx = -Math.sin(a) * Math.sign(d.speed);
      const tz = Math.cos(a) * Math.sign(d.speed);
      S.q.setFromUnitVectors(S.zax, S.b.set(tx, 0, tz).normalize());
      mg.mesh.quaternion.slerp(S.q, 0.06);
    }

    // --- eels: rise, sway, discharge -------------------------------------
    this.eels.forEach((e, ei) => {
      const arcPos = e.arcPositions;
      const t = time * 0.7 + e.phase;
      e.mesh.position.y = e.home.y + Math.sin(t) * 0.06;
      e.mesh.rotation.y = Math.sin(t * 0.5) * 0.6;
      e.mesh.rotation.z = Math.sin(t * 0.8) * 0.12;

      // voltage: periodic discharge bursts, staggered per eel
      const cycle = (time * 0.28 + ei * 0.17) % 1;
      const burst = Math.pow(Math.max(0, Math.sin(cycle * Math.PI)), 12);
      e.arcT += dt;
      e.line.visible = burst > 0.12;
      if (e.line.visible) {
        // rebuild the bolt: a jagged arc from the eel's head into the water
        const head = S.c.copy(e.mesh.position);
        head.y += 1.5 * e.mesh.scale.x;
        const n = 12;
        const seedBase = ei * 13.7;
        for (let i = 0; i < n; i++) {
          const tt = i / (n - 1);
          const ang = time * 6 + seedBase + i * 1.9;
          const jag = Math.sin(ang) * 0.5 + Math.sin(ang * 2.7) * 0.25;
          const rr = tt * 1.4;
          arcPos[i * 6 + 0] = head.x + Math.cos(seedBase + tt * 4) * rr + jag * 0.35;
          arcPos[i * 6 + 1] = head.y + Math.sin(tt * 3.14) * 1.3 + jag * 0.3;
          arcPos[i * 6 + 2] = head.z + Math.sin(seedBase + tt * 4) * rr + jag * 0.35;
          arcPos[i * 6 + 3] = arcPos[i * 6 + 0] + Math.cos(ang * 1.3) * 0.22;
          arcPos[i * 6 + 4] = arcPos[i * 6 + 1] + Math.sin(ang * 2.1) * 0.22;
          arcPos[i * 6 + 5] = arcPos[i * 6 + 2] + Math.cos(ang * 0.7) * 0.22;
        }
        e.arcGeo.attributes.position.needsUpdate = true;
        // glow on the eel's own body only
        e.mat.uniforms.uGlowPos.value.copy(head);
        e.mat.uniforms.uGlowPower.value = burst * 7.0;
      }
    });
    if (this.eelMat) {
      this.eelMat.uniforms.uTime.value = time;
      this.eelMat.uniforms.uCamPos.value.copy(camera.position);
    }

    // --- jellies: rise and bob ------------------------------------------
    if (this.jellies) {
      const { inst, list } = this.jellies;
      const m = S.m, q = S.q, e = S.e;
      list.forEach((j, i) => {
        const y = j.y + Math.sin(time * 0.25 * j.bob + j.phase) * 2.4 + ((time * 0.35 + j.phase) % 20) - 10;
        const sway = Math.sin(time * 0.3 + j.phase) * 1.2;
        e.set(Math.sin(time * 0.4 + j.phase) * 0.12, time * 0.1 + j.phase, Math.cos(time * 0.5 + j.phase) * 0.1);
        q.setFromEuler(e);
        m.compose(S.a.set(j.x + sway, y, j.z), q, S.b.set(j.s, j.s, j.s));
        inst.setMatrixAt(i, m);
      });
      inst.instanceMatrix.needsUpdate = true;
    }
  }
}
