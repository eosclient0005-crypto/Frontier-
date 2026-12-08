/* =============================================================================
   Seabed detritus & small life.
   The things that make a floor feel like a place rather than a surface:
     · pebbles and shell hash   — thousands of tiny stones, instanced
     · shells                   — ribbed bivalves half-buried in the sand
     · starfish                 — five-armed, sprawled over the flats
     · sea urchins              — spined domes wedged into crevices
     · anemones                 — tentacle crowns that sway with the current
   ========================================================================== */

import * as THREE from 'three';
import { makeRng, fbm2 } from '../core/rng.js';
import { heightAt, normalAt, slopeAt } from './terrain.js';
import { floraMaterial } from './flora.js';
import { GARDENS, ROCKS } from './levelData.js';

const TAU = Math.PI * 2;

/* ---------------------------------------------------------------- geometry */

function pebbleGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const rng = makeRng(seed);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 0.78 + rng.next() * 0.34;
    v.multiplyScalar(n);
    v.y *= 0.62;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** A ribbed bivalve: two shallow domes hinged along one edge. */
function shellGeometry(seed) {
  const rng = makeRng(seed);
  const pos = [], nrm = [], idx = [];
  const ribs = 9, rings = 4, up = 0.34;
  const add = (x, y, z, nx, ny, nz) => {
    pos.push(x, y, z); nrm.push(nx, ny, nz);
    return pos.length / 3 - 1;
  };
  for (let half = -1; half <= 1; half += 2) {
    const base = pos.length / 3;
    for (let ri = 0; ri <= rings; ri++) {
      const t = ri / rings;
      for (let s = 0; s <= ribs; s++) {
        const a = Math.PI * (s / ribs);
        const rib = 1 + 0.10 * Math.sin(s / ribs * Math.PI * ribs);
        const x = Math.cos(a) * t * rib;
        const z = Math.sin(a) * t * 0.62 * rib;
        const y = Math.sin(t * Math.PI * 0.5) * up * half;
        const nn = new THREE.Vector3(x, (half > 0 ? 1 : -1) * 0.9, z).normalize();
        add(x, y, z, nn.x, nn.y, nn.z);
      }
    }
    for (let ri = 0; ri < rings; ri++)
      for (let s = 0; s < ribs; s++) {
        const a = base + ri * (ribs + 1) + s;
        const c = a + ribs + 1;
        if (half > 0) idx.push(a, c, c + 1, a, c + 1, a + 1);
        else idx.push(a, c + 1, c, a, a + 1, c + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Five-armed starfish, slightly domed. */
function starfishGeometry(seed) {
  const pos = [], nrm = [], idx = [];
  const arms = 5, segs = 5;
  const centre = pos.length / 3;
  pos.push(0, 0.05, 0); nrm.push(0, 1, 0);
  const ring = [];
  for (let a = 0; a < arms; a++) {
    for (let s = 0; s < segs; s++) {
      const t = s / (segs - 1);
      const ang = (a / arms) * TAU + (t - 0.5) * 0.5;
      const r = 0.08 + t * 0.92;
      const w = (1 - t) * 0.22 + 0.02;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const perp = ang + Math.PI / 2;
      const l = pos.length / 3;
      pos.push(x + Math.cos(perp) * w, 0.05 * (1 - t), z + Math.sin(perp) * w);
      nrm.push(0, 1, 0);
      const rgt = pos.length / 3;
      pos.push(x - Math.cos(perp) * w, 0.05 * (1 - t), z - Math.sin(perp) * w);
      nrm.push(0, 1, 0);
      ring.push([l, rgt]);
    }
  }
  // fan triangles from the centre out to each arm
  for (let a = 0; a < arms; a++) {
    for (let s = 0; s < segs - 1; s++) {
      const i0 = a * segs + s;
      const i1 = a * segs + s + 1;
      const next0 = ((a + 1) % arms) * segs + s;
      idx.push(centre, ring[i0][0], ring[i1][0]);
      idx.push(centre, ring[i1][0], ring[i0][1]);
      idx.push(centre, ring[i0][1], ring[next0][0]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Urchin: a dome bristling with spines. Unit radius 0.5. */
function urchinGeometry(seed) {
  const rng = makeRng(seed);
  const pos = [], nrm = [], idx = [];
  const domeRings = 6, segs = 12;
  const base = 0;
  for (let ri = 0; ri <= domeRings; ri++) {
    const phi = (ri / domeRings) * Math.PI * 0.55;
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * TAU;
      const x = Math.sin(phi) * Math.cos(a) * 0.5;
      const z = Math.sin(phi) * Math.sin(a) * 0.5;
      const y = Math.cos(phi) * 0.42;
      pos.push(x, y, z);
      const n = new THREE.Vector3(x, y * 1.6, z).normalize();
      nrm.push(n.x, n.y, n.z);
    }
  }
  for (let ri = 0; ri < domeRings; ri++)
    for (let s = 0; s < segs; s++) {
      const a = base + ri * (segs + 1) + s;
      const c = a + segs + 1;
      idx.push(a, c, c + 1, a, c + 1, a + 1);
    }
  // spines: thin quads radiating out
  for (let i = 0; i < 46; i++) {
    const phi = Math.acos(1 - (i + 0.5) / 46) * 0.9;
    const th = i * 2.39996;
    const dx = Math.sin(phi) * Math.cos(th), dz = Math.sin(phi) * Math.sin(th), dy = Math.cos(phi);
    const len = 0.20 + rng.next() * 0.22;
    const bx = dx * 0.42, by = dy * 0.36, bz = dz * 0.42;
    const perp = new THREE.Vector3(-dz, 0, dx).normalize().multiplyScalar(0.012);
    const l = pos.length / 3;
    pos.push(bx - perp.x, by, bz - perp.z);
    nrm.push(dx, dy, dz);
    const r = pos.length / 3;
    pos.push(bx + perp.x, by, bz + perp.z);
    nrm.push(dx, dy, dz);
    const tip = pos.length / 3;
    pos.push(bx + dx * len, by + dy * len, bz + dz * len);
    nrm.push(dx, dy, dz);
    idx.push(l, r, tip);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Anemone: a column with a crown of tentacles. Unit height = 1. */
function anemoneGeometry(seed) {
  const rng = makeRng(seed);
  const pos = [], nrm = [], idx = [];
  const push = (p, n, u = 0, v = 0) => {
    pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]);
  };
  const crownY = 0.55;
  // column
  const sides = 12, rows = 4;
  const columnBase = pos.length / 3;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const rad = 0.30 * (1 - t * 0.35) + 0.02;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * TAU;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      push([x, t * crownY, z], [Math.cos(a), 0.1, Math.sin(a)]);
    }
  }
  for (let r = 0; r < rows; r++)
    for (let s = 0; s < sides; s++) {
      const a = columnBase + r * (sides + 1) + s;
      const c = a + sides + 1;
      idx.push(a, c, c + 1, a, c + 1, a + 1);
    }
  // tentacles
  const tn = 20;
  for (let i = 0; i < tn; i++) {
    const a = (i / tn) * TAU + rng.next() * 0.1;
    const rad = 0.22 + (i % 3) * 0.05;
    const len = 0.55 + rng.next() * 0.35;
    const segs = 4;
    let prev = null;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const wob = Math.sin(t * 2.4 + i) * 0.05;
      const x = Math.cos(a) * (rad + t * 0.16 + wob);
      const z = Math.sin(a) * (rad + t * 0.16 + wob);
      const y = crownY + t * len;
      const w = 0.026 * (1 - t * 0.75);
      const p0 = pos.length / 3;
      push([x - w, y, z], [Math.cos(a), 0.4, Math.sin(a)]);
      const p1 = pos.length / 3;
      push([x + w, y, z], [Math.cos(a), 0.4, Math.sin(a)]);
      if (prev) idx.push(prev[0], p0, p1, prev[0], p1, prev[1]);
      prev = [p0, p1];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ---------------------------------------------------------------- material */

function detailMaterial({ color, tip, rough = 0.8, sway = 0, glow = 0, emissive = 0x000000 }) {
  return floraMaterial({
    sway,
    swayFreq: 0.9,
    baseColor: color,
    tipColor: tip ?? color,
    roughness: rough,
    translucency: 0.35,
    rim: 0.4,
    caustic: 1.0,
    emissive,
    emissivePower: glow,
    useInstanceColor: true,
  });
}

/* ------------------------------------------------------------------ system */

export class Detail {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'detail';
    scene.add(this.group);
    this.materials = [];
    const rng = makeRng(5150);

    // regions where the floor is sandy and open
    const flats = [
      { x: 0, z: 40, rx: 60, rz: 40 },
      { x: -40, z: -20, rx: 46, rz: 40 },
      { x: 50, z: -30, rx: 44, rz: 40 },
      { x: 0, z: -70, rx: 56, rz: 34 },
      { x: 84, z: 10, rx: 34, rz: 44 },
      { x: -88, z: -14, rx: 34, rz: 44 },
    ];
    const avoid = ROCKS.map((r) => ({ x: r.x, z: r.z, r: r.s * 0.8 }));

    const pick = (region, slopeMin = 0.82) => {
      for (let g = 0; g < 26; g++) {
        const a = rng.next() * TAU;
        const r = Math.sqrt(rng.next());
        const x = region.x + Math.cos(a) * r * region.rx;
        const z = region.z + Math.sin(a) * r * region.rz;
        if (slopeAt(x, z) < slopeMin) continue;
        let bad = false;
        for (const o of avoid) if (Math.hypot(x - o.x, z - o.z) < o.r) { bad = true; break; }
        if (bad) continue;
        // clump: nothing spreads perfectly evenly
        if (fbm2(x * 0.08 + 3.3, z * 0.08 - 1.2, 2) < 0.38 && rng.next() > 0.3) continue;
        return { x, z, y: heightAt(x, z), n: normalAt(x, z) };
      }
      return null;
    };

    const place = (mesh, list, colorFn) => {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const s = new THREE.Vector3();
      const p = new THREE.Vector3();
      const c = new THREE.Color();
      list.forEach((it, i) => {
        p.set(it.x, it.y + (it.dy ?? 0), it.z);
        e.set(it.tiltX ?? 0, it.rot ?? 0, it.tiltZ ?? 0);
        q.setFromEuler(e);
        s.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1);
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
        if (colorFn) { colorFn(it, c); mesh.setColorAt(i, c); }
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };

    const phaseAttr = (geo, list) => {
      const ph = new Float32Array(list.length);
      const st = new Float32Array(list.length);
      list.forEach((it, i) => { ph[i] = it.phase ?? rng.next(); st[i] = it.stiff ?? 1; });
      geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));
      geo.setAttribute('aStiff', new THREE.InstancedBufferAttribute(st, 1));
    };

    // ---------------- pebbles & shell hash -------------------------------
    // several sizes so the floor gets granular at every distance
    const pebbleMat = detailMaterial({ color: 0x8d8577, tip: 0xb9ae97, rough: 0.85 });
    this.materials.push(pebbleMat);
    [0.09, 0.22, 0.5].forEach((size, si) => {
      const geo = pebbleGeometry(600 + si);
      const list = [];
      const count = Math.round(1400 / (si + 1));
      for (let i = 0; i < count; i++) {
        const region = flats[i % flats.length];
        const pt = pick(region, 0.7);
        if (!pt) continue;
        const s = size * (0.55 + rng.next() * 0.9);
        list.push({
          ...pt, dy: -s * 0.25, s,
          sx: s * (0.8 + rng.next() * 0.5), sy: s * (0.5 + rng.next() * 0.5), sz: s * (0.8 + rng.next() * 0.5),
          rot: rng.next() * TAU, tiltX: rng.gauss() * 0.3, tiltZ: rng.gauss() * 0.3,
        });
      }
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geo, pebbleMat, list.length);
      place(mesh, list, (it, c) => {
        const t = rng.next();
        c.setHSL(0.09 + t * 0.05, 0.08 + t * 0.16, 0.42 + t * 0.28);
      });
      mesh.name = 'pebbles-' + si;
    });

    // ---------------- shells --------------------------------------------
    const shellMat = detailMaterial({ color: 0xe6dcc8, tip: 0xfff6e6, rough: 0.5 });
    this.materials.push(shellMat);
    const shellGeo = [shellGeometry(700), shellGeometry(701)];
    shellGeo.forEach((geo, gi) => {
      const list = [];
      for (let i = 0; i < 220; i++) {
        const pt = pick(flats[i % flats.length], 0.85);
        if (!pt) continue;
        const s = 0.16 + Math.pow(rng.next(), 2) * 0.5;
        list.push({ ...pt, dy: s * 0.05, s, rot: rng.next() * TAU, tiltX: rng.gauss() * 0.25, tiltZ: rng.gauss() * 0.25 });
      }
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geo, shellMat, list.length);
      place(mesh, list, (it, c) => {
        const t = rng.next();
        c.setHSL(0.09 + t * 0.04, 0.1 + t * 0.25, 0.72 + t * 0.2);
      });
      mesh.name = 'shells-' + gi;
    });

    // ---------------- starfish ------------------------------------------
    const starMat = detailMaterial({ color: 0xd4552f, tip: 0xffa25e, rough: 0.65 });
    this.materials.push(starMat);
    const list = [];
    for (let i = 0; i < 90; i++) {
      const pt = pick(flats[i % flats.length], 0.86);
      if (!pt) continue;
      const s = 0.5 + Math.pow(rng.next(), 1.6) * 1.3;
      list.push({ ...pt, dy: 0.02, s, rot: rng.next() * TAU, tiltX: rng.gauss() * 0.12, tiltZ: rng.gauss() * 0.12 });
    }
    if (list.length) {
      const mesh = new THREE.InstancedMesh(starfishGeometry(800), starMat, list.length);
      place(mesh, list, (it, c) => {
        const pick2 = rng.next();
        if (pick2 < 0.5) c.setHSL(0.03, 0.72, 0.45);
        else if (pick2 < 0.8) c.setHSL(0.09, 0.68, 0.5);
        else c.setHSL(0.85, 0.45, 0.5);
        const v = 0.85 + rng.next() * 0.3;
        c.multiplyScalar(v);
      });
      mesh.name = 'starfish';
    }

    // ---------------- urchins -------------------------------------------
    const urchinMat = detailMaterial({ color: 0x3a2347, tip: 0x8a55a0, rough: 0.55 });
    this.materials.push(urchinMat);
    const ulist = [];
    for (let i = 0; i < 110; i++) {
      // urchins prefer rock and crevices, not open sand
      const a = rng.next() * TAU;
      const rad = 30 + rng.next() * 110;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      if (slopeAt(x, z) > 0.93) continue;
      const s = 0.22 + Math.pow(rng.next(), 1.7) * 0.6;
      ulist.push({ x, z, y: heightAt(x, z), dy: s * 0.1, s, rot: rng.next() * TAU, tiltX: rng.gauss() * 0.2, tiltZ: rng.gauss() * 0.2 });
    }
    if (ulist.length) {
      const mesh = new THREE.InstancedMesh(urchinGeometry(820), urchinMat, ulist.length);
      place(mesh, ulist, (it, c) => {
        const t = rng.next();
        c.setHSL(0.79 + t * 0.06, 0.45 + t * 0.3, 0.18 + t * 0.2);
      });
      mesh.name = 'urchins';
    }

    // ---------------- anemones ------------------------------------------
    const anemMat = detailMaterial({ color: 0xb83a6a, tip: 0xff9ecb, sway: 0.16, glow: 0.10, emissive: 0xff3f8e });
    this.materials.push(anemMat);
    const alist = [];
    const spots = GARDENS.slice(0, 10);
    spots.forEach((g, i) => {
      const n = 7 + Math.floor(rng.next() * 7);
      for (let k = 0; k < n; k++) {
        const a = rng.next() * TAU;
        const r = rng.next() * 9;
        const x = g.x + Math.cos(a) * r, z = g.z + Math.sin(a) * r;
        if (slopeAt(x, z) < 0.7) continue;
        alist.push({
          x, z, y: heightAt(x, z), dy: -0.04,
          s: 0.5 + rng.next() * 1.1, rot: rng.next() * TAU,
          phase: rng.next(), stiff: 0.9,
        });
      }
    });
    if (alist.length) {
      const geo = anemoneGeometry(840);
      phaseAttr(geo, alist);
      const mesh = new THREE.InstancedMesh(geo, anemMat, alist.length);
      place(mesh, alist, (it, c) => {
        const t = rng.next();
        if (t < 0.45) c.setHSL(0.88 + t * 0.1, 0.62, 0.55);
        else if (t < 0.75) c.setHSL(0.03, 0.66, 0.58);
        else c.setHSL(0.13, 0.58, 0.62);
      });
      mesh.name = 'anemones';
      mesh.renderOrder = 3;
    }
  }

  update(dt, time, camera) {
    for (const m of this.materials) {
      m.uniforms.uTime.value = time;
      m.uniforms.uCamPos.value.copy(camera.position);
    }
  }
}
