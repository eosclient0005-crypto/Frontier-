// ─────────────────────────────────────────────────────────────────────────────
// creatures.js — procedural marine life.
// Heroes (shark / humpback / whale-shark / manta / turtle) live IN THE WATER
// ABOVE the air pocket: you watch them from below, backlit through the surface.
// Fish boid schools stream overhead. Electric eels hunt the floor pools and
// discharge real lightning arcs. Jelly drifters float in the air pocket itself.
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import {
  rng, rand, clamp, lerp, paintBelly, roughen,
  whaleSharkTexture, turtleShellTexture, glowSprite, reefFishGeometry,
} from './utils.js';

const std = (opts) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.6, metalness: 0.05 }, opts));

function finMesh(len, wid, mat) {
  const g = new THREE.ConeGeometry(wid, len, 8);
  g.scale(1, 1, 0.22);
  g.translate(0, len / 2, 0);
  return new THREE.Mesh(g, mat);
}

// ── Great white shark ─────────────────────────────────────────────────────────
export function createShark(scale = 1, tint = 0x8fa3ad) {
  const group = new THREE.Group();
  const bodyG = new THREE.Group(); group.add(bodyG);
  const skin = std({ vertexColors: true, roughness: 0.48, metalness: 0.08 });

  const bodyGeo = new THREE.SphereGeometry(1, 24, 18); bodyGeo.scale(0.82, 0.78, 2.55);
  paintBelly(bodyGeo, tint, 0xe8ecec, 0.22);
  bodyG.add(new THREE.Mesh(bodyGeo, skin));

  const snoutGeo = new THREE.ConeGeometry(0.52, 1.35, 14); snoutGeo.scale(1, 0.72, 1);
  snoutGeo.rotateX(Math.PI / 2); // tip → +Z, so paintBelly's Y gradient stays vertical
  paintBelly(snoutGeo, tint, 0xe8ecec, 0.3);
  const snout = new THREE.Mesh(snoutGeo, skin);
  snout.position.set(0, -0.04, 2.75);
  bodyG.add(snout);

  // mouth line + eyes
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 6, 14, Math.PI),
    std({ color: 0x1c2226, roughness: 0.7 }));
  mouth.position.set(0, -0.3, 2.72); mouth.rotation.set(0.5, 0, Math.PI);
  bodyG.add(mouth);
  const eyeMat = std({ color: 0x0a0d0f, roughness: 0.25 });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), eyeMat);
    eye.position.set(s * 0.52, 0.12, 2.35); bodyG.add(eye);
  }
  // gill slits
  const gillMat = std({ color: 0x39434a, roughness: 0.8 });
  for (let i = 0; i < 4; i++) {
    const gill = new THREE.Mesh(new THREE.TorusGeometry(0.62 - i * 0.03, 0.018, 5, 16, 1.5), gillMat);
    gill.position.set(0, -0.05, 1.95 - i * 0.24); gill.rotation.set(0, Math.PI / 2, -0.75);
    gill.scale.set(1, 1.25, 1); bodyG.add(gill);
  }

  // tail pivot (animated)
  const tailPivot = new THREE.Group(); tailPivot.position.set(0, 0, -2.25); bodyG.add(tailPivot);
  const pedGeo = new THREE.CylinderGeometry(0.2, 0.34, 1.15, 10);
  pedGeo.rotateX(-Math.PI / 2); // narrow end → rear (-Z)
  paintBelly(pedGeo, tint, 0xe8ecec, 0.3);
  const ped = new THREE.Mesh(pedGeo, skin);
  ped.position.z = -0.55;
  tailPivot.add(ped);
  const upperFin = finMesh(1.7, 0.5, skin); upperFin.position.z = -1.1; upperFin.rotation.set(-0.5, 0, 0); upperFin.scale.z = 1;
  const lowerFin = finMesh(1.0, 0.36, skin); lowerFin.position.z = -1.1; lowerFin.rotation.set(Math.PI + 0.45, 0, 0);
  tailPivot.add(upperFin, lowerFin);

  // dorsal + pectorals + pelvics
  const dorsal = finMesh(1.05, 0.42, skin); dorsal.position.set(0, 0.62, 0.35); dorsal.rotation.x = -0.35; bodyG.add(dorsal);
  const dorsal2 = finMesh(0.5, 0.24, skin); dorsal2.position.set(0, 0.42, -1.75); dorsal2.rotation.x = -0.4; bodyG.add(dorsal2);
  for (const s of [-1, 1]) {
    const pec = finMesh(1.35, 0.34, skin);
    pec.position.set(s * 0.68, -0.38, 1.25);
    pec.rotation.set(0.25, 0, s * -2.25);
    bodyG.add(pec);
    const pel = finMesh(0.55, 0.2, skin);
    pel.position.set(s * 0.3, -0.55, -1.5); pel.rotation.set(0.2, 0, s * -2.5);
    bodyG.add(pel);
  }

  group.scale.setScalar(scale);
  const phase = rand(0, 6.28);
  group.userData.update = (t) => {
    const w = Math.sin(t * 1.9 + phase);
    tailPivot.rotation.y = w * 0.5;
    bodyG.rotation.y = Math.sin(t * 1.9 + phase - 0.7) * 0.1;
    bodyG.rotation.z = Math.sin(t * 0.9 + phase) * 0.03;
  };
  return group;
}

// ── Humpback whale ────────────────────────────────────────────────────────────
export function createWhale(scale = 1) {
  const group = new THREE.Group();
  const bodyG = new THREE.Group(); group.add(bodyG);
  const skin = std({ vertexColors: true, roughness: 0.5, metalness: 0.05 });

  const bodyGeo = new THREE.SphereGeometry(1, 26, 20); bodyGeo.scale(1.55, 1.65, 4.4);
  paintBelly(bodyGeo, 0x2b3b47, 0xd7dee2, 0.18);
  bodyG.add(new THREE.Mesh(bodyGeo, skin));

  const headGeo = new THREE.SphereGeometry(1, 22, 16); headGeo.scale(1.75, 1.25, 1.9);
  paintBelly(headGeo, 0x2b3b47, 0xc9d4da, 0.25);
  const head = new THREE.Mesh(headGeo, skin); head.position.set(0, -0.15, 4.3); bodyG.add(head);

  // throat pleats (ventral grooves) — dark lines on the white underside, visible from below
  const pleatMat = std({ color: 0x8fa0a8, roughness: 0.7 });
  for (let i = -3; i <= 3; i++) {
    const pleat = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 2.4), pleatMat);
    pleat.position.set(i * 0.42, -1.32 + Math.abs(i) * -0.08, 3.9);
    pleat.rotation.x = 0.18; bodyG.add(pleat);
  }
  // tubercles (bumps) on the rostrum — humpbacks have knobs on their snouts
  const bumpMat = std({ color: 0x3d4f5c, roughness: 0.6 });
  for (let i = 0; i < 9; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), bumpMat);
    const a = (i / 9) * Math.PI * 2;
    b.position.set(Math.cos(a) * 1.1, 0.75 + Math.sin(a) * 0.25, 5.6 - Math.abs(Math.sin(a)) * 0.4);
    bodyG.add(b);
  }

  // very long pectoral fins (humpback = "long-winged" whale, ~1/3 of body length)
  const finMat = std({ vertexColors: true, roughness: 0.5 });
  for (const s of [-1, 1]) {
    const fg = new THREE.ConeGeometry(0.55, 3.6, 10); fg.scale(0.35, 1, 1); fg.translate(0, 1.8, 0);
    paintBelly(fg, 0x2b3b47, 0xe4e9ec, 0.3);
    const fin = new THREE.Mesh(fg, finMat);
    fin.position.set(s * 1.35, -0.7, 2.6);
    fin.rotation.set(0.15, 0, s * -2.05);
    bodyG.add(fin);
  }

  // fluke pivot (animated flap)
  const flukePivot = new THREE.Group(); flukePivot.position.set(0, 0.1, -4.2); bodyG.add(flukePivot);
  const pedGeo = new THREE.CylinderGeometry(0.45, 0.75, 1.6, 12); pedGeo.scale(1, 1, 0.7);
  pedGeo.rotateX(-Math.PI / 2);
  paintBelly(pedGeo, 0x2b3b47, 0xd7dee2, 0.3);
  const ped = new THREE.Mesh(pedGeo, skin); ped.position.z = -0.7; flukePivot.add(ped);
  const flukeGeo = new THREE.SphereGeometry(1, 20, 12); flukeGeo.scale(3.1, 0.16, 1.05);
  paintBelly(flukeGeo, 0x2b3b47, 0xe4e9ec, 0.35);
  const fluke = new THREE.Mesh(flukeGeo, skin); fluke.position.set(0, 0, -1.9); flukePivot.add(fluke);

  const dorsal = finMesh(0.55, 0.4, skin); dorsal.position.set(0, 1.45, -3.1); dorsal.rotation.x = -0.5; bodyG.add(dorsal);

  group.scale.setScalar(scale);
  const phase = rand(0, 6.28);
  group.userData.update = (t) => {
    flukePivot.rotation.x = Math.sin(t * 1.15 + phase) * 0.38;
    bodyG.rotation.x = Math.sin(t * 1.15 + phase - 1.1) * 0.045;
    bodyG.rotation.y = Math.sin(t * 0.5 + phase) * 0.02;
  };
  return group;
}

// ── Whale shark ───────────────────────────────────────────────────────────────
export function createWhaleShark(scale = 1) {
  const group = new THREE.Group();
  const bodyG = new THREE.Group(); group.add(bodyG);
  const skin = std({ map: whaleSharkTexture(), roughness: 0.55, metalness: 0.03 });
  skin.map.repeat.set(3, 2);

  const bodyGeo = new THREE.SphereGeometry(1, 28, 20); bodyGeo.scale(2.3, 1.8, 5.0);
  bodyG.add(new THREE.Mesh(bodyGeo, skin));

  const headGeo = new THREE.SphereGeometry(1, 24, 16); headGeo.scale(2.6, 1.35, 1.9);
  const head = new THREE.Mesh(headGeo, skin); head.position.set(0, -0.25, 4.6); bodyG.add(head);

  // enormous terminal mouth, underside-front (seen from below)
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.16, 8, 22, Math.PI),
    std({ color: 0x141a1e, roughness: 0.8 }));
  mouth.position.set(0, -1.05, 5.6); mouth.rotation.set(0.9, 0, Math.PI);
  bodyG.add(mouth);
  const throat = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), std({ color: 0xb9c4c9, roughness: 0.7 }));
  throat.scale.set(1.9, 0.7, 1.3); throat.position.set(0, -1.25, 4.9); bodyG.add(throat);

  // dorsal ridges along the back
  const ridgeMat = std({ color: 0x54626e, roughness: 0.6 });
  for (const s of [-1, 1]) {
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.3, 6.4), ridgeMat);
    ridge.position.set(s * 1.55, 1.05, -0.6); ridge.rotation.x = 0.06; bodyG.add(ridge);
  }

  const tailPivot = new THREE.Group(); tailPivot.position.set(0, 0, -4.7); bodyG.add(tailPivot);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.8, 1.8, 12), skin);
  ped.rotation.x = Math.PI / 2; ped.position.z = -0.8; ped.scale.x = 0.55; tailPivot.add(ped);
  const upGeo = new THREE.ConeGeometry(0.85, 3.1, 10); upGeo.scale(0.14, 1, 1); upGeo.translate(0, 1.55, 0);
  const up = new THREE.Mesh(upGeo, skin); up.position.z = -1.6; up.rotation.x = -0.42; tailPivot.add(up);
  const loGeo = new THREE.ConeGeometry(0.6, 1.9, 10); loGeo.scale(0.14, 1, 1); loGeo.translate(0, 0.95, 0);
  const lo = new THREE.Mesh(loGeo, skin); lo.position.z = -1.6; lo.rotation.x = Math.PI + 0.5; tailPivot.add(lo);

  const dorsal = finMesh(1.3, 0.75, skin); dorsal.position.set(0, 1.55, 0.6); dorsal.rotation.x = -0.3; bodyG.add(dorsal);
  for (const s of [-1, 1]) {
    const pec = finMesh(2.0, 0.6, skin);
    pec.position.set(s * 1.9, -0.8, 2.4); pec.rotation.set(0.2, 0, s * -2.2); bodyG.add(pec);
  }

  group.scale.setScalar(scale);
  const phase = rand(0, 6.28);
  group.userData.update = (t) => {
    tailPivot.rotation.y = Math.sin(t * 1.25 + phase) * 0.34;
    bodyG.rotation.y = Math.sin(t * 1.25 + phase - 0.8) * 0.07;
  };
  return group;
}

// ── Manta ray ─────────────────────────────────────────────────────────────────
export function createManta(scale = 1) {
  const group = new THREE.Group();
  const bodyG = new THREE.Group(); group.add(bodyG);
  const skin = std({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });

  const bodyGeo = new THREE.SphereGeometry(1, 24, 16); bodyGeo.scale(2.1, 0.5, 2.7);
  paintBelly(bodyGeo, 0x232a30, 0xe9edef, 0.2);
  bodyG.add(new THREE.Mesh(bodyGeo, skin));

  // underside details — this is the side the viewer sees: mouth + five gill slits
  const dark = std({ color: 0x15191d, roughness: 0.8 });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.5), dark);
  mouth.position.set(0, -0.42, 2.15); bodyG.add(mouth);
  for (let i = 0; i < 5; i++) {
    const gill = new THREE.Mesh(new THREE.BoxGeometry(1.15 - i * 0.08, 0.06, 0.16), dark);
    gill.position.set(0, -0.47, 1.35 - i * 0.52); bodyG.add(gill);
  }
  // cephalic fins (rolled lobes at the front corners of the mouth)
  for (const s of [-1, 1]) {
    const ceph = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 1.1, 10), skin);
    ceph.position.set(s * 1.05, -0.15, 2.75); ceph.rotation.set(Math.PI / 2.4, 0, s * 0.5);
    paintBelly(ceph.geometry, 0x232a30, 0xe9edef, 0.3);
    bodyG.add(ceph);
  }

  const wings = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * 1.7, 0, 0.2); bodyG.add(pivot);
    const wg = new THREE.SphereGeometry(1, 20, 12); wg.scale(3.4, 0.2, 1.7);
    paintBelly(wg, 0x232a30, 0xe9edef, 0.2);
    const wing = new THREE.Mesh(wg, skin);
    wing.position.set(s * 3.0, 0, -0.3); wing.rotation.y = s * 0.22;
    pivot.add(wing); wings.push({ pivot, s });
  }

  // whip tail
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -2.6), new THREE.Vector3(0.3, -0.1, -5),
    new THREE.Vector3(-0.2, 0.1, -7.5), new THREE.Vector3(0.2, 0, -10),
  ]);
  const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 16, 0.045, 5), std({ color: 0x232a30, roughness: 0.6 }));
  bodyG.add(tail);

  group.scale.setScalar(scale);
  const phase = rand(0, 6.28);
  group.userData.update = (t) => {
    const flap = Math.sin(t * 1.5 + phase) * 0.52;
    for (const { pivot, s } of wings) pivot.rotation.z = s * flap;
    bodyG.rotation.x = Math.sin(t * 1.5 + phase - 0.9) * 0.05;
  };
  return group;
}

// ── Green sea turtle ──────────────────────────────────────────────────────────
export function createTurtle(scale = 1) {
  const group = new THREE.Group();
  const bodyG = new THREE.Group(); group.add(bodyG);
  const shellMat = std({ map: turtleShellTexture(), roughness: 0.55 });
  const shellGeo = new THREE.SphereGeometry(1, 22, 16); shellGeo.scale(1.15, 0.55, 1.45);
  const shell = new THREE.Mesh(shellGeo, shellMat); shell.position.y = 0.18; bodyG.add(shell);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), std({ color: 0xd9cfa8, roughness: 0.7 }));
  belly.scale.set(0.95, 0.3, 1.25); belly.position.y = -0.22; bodyG.add(belly);

  const skinMat = std({ color: 0x5d6b4a, roughness: 0.65 });
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.7, 10), skinMat);
  neck.rotation.x = Math.PI / 2.3; neck.position.set(0, -0.05, 1.45); bodyG.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), skinMat);
  head.scale.set(0.9, 0.85, 1.15); head.position.set(0, 0.02, 1.95); bodyG.add(head);

  const flippers = [];
  const spots = [
    { x: -1.0, z: 0.85, s: -1, front: true }, { x: 1.0, z: 0.85, s: 1, front: true },
    { x: -0.95, z: -1.0, s: -1, front: false }, { x: 0.95, z: -1.0, s: 1, front: false },
  ];
  for (const f of spots) {
    const pivot = new THREE.Group(); pivot.position.set(f.x, -0.15, f.z); bodyG.add(pivot);
    const fg = new THREE.ConeGeometry(0.3, f.front ? 1.15 : 0.85, 8); fg.scale(1, 1, 0.3); fg.translate(0, (f.front ? 1.15 : 0.85) / 2, 0);
    const flip = new THREE.Mesh(fg, skinMat);
    flip.rotation.z = f.s * -1.9; flip.rotation.y = f.front ? f.s * 0.5 : f.s * -0.6;
    pivot.add(flip); flippers.push({ pivot, ...f });
  }
  const tail = finMesh(0.5, 0.14, skinMat); tail.position.set(0, -0.1, -1.5); tail.rotation.x = -Math.PI / 2 + 0.4; bodyG.add(tail);

  group.scale.setScalar(scale);
  const phase = rand(0, 6.28);
  group.userData.update = (t) => {
    for (const f of flippers) {
      const amp = f.front ? 0.5 : 0.28;
      f.pivot.rotation.z = f.s * Math.sin(t * 1.6 + phase + (f.front ? 0 : 0.9)) * amp;
    }
    bodyG.rotation.x = Math.sin(t * 1.6 + phase - 0.8) * 0.04;
  };
  return group;
}

// ── Fish boid school ──────────────────────────────────────────────────────────
export class BoidSchool {
  constructor(count, { palette, scale = 0.55, speed = 7, radius = 55, height = 28, centerFn } = {}) {
    this.count = count;
    this.scaleFactor = scale;
    this.speed = speed; this.radius = radius; this.height = height;
    this.centerFn = centerFn;
    const geo = reefFishGeometry();
    const mat = std({ roughness: 0.45, metalness: 0.18 });
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      col.set(pick(palette));
      col.offsetHSL(0, 0, rand(-0.04, 0.04));
      this.mesh.setColorAt(i, col);
    }
    this.pos = []; this.vel = []; this.phase = [];
    const c = centerFn ? centerFn(0) : new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      this.pos.push(new THREE.Vector3(c.x + rand(-14, 14), height + rand(-2.5, 2.5), c.z + rand(-14, 14)));
      this.vel.push(new THREE.Vector3(rand(-1, 1), rand(-0.2, 0.2), rand(-1, 1)).normalize().multiplyScalar(speed * 0.7));
      this.phase.push(rand(0, 6.28));
    }
    this.dummy = new THREE.Object3D();
    this._c = new THREE.Vector3(); this._f = new THREE.Vector3(); this._seek = new THREE.Vector3();
    this._sep = new THREE.Vector3(); this._ali = new THREE.Vector3(); this._coh = new THREE.Vector3();
  }

  update(t, dt) {
    dt = Math.min(dt, 0.033);
    const center = this.centerFn ? this.centerFn(t) : this._c.set(0, this.height, 0);
    const { pos, vel, count } = this;
    const sepR2 = 2.6 * 2.6, nbR2 = 7 * 7;
    for (let i = 0; i < count; i++) {
      const p = pos[i], v = vel[i];
      this._sep.set(0, 0, 0); this._ali.set(0, 0, 0); this._coh.set(0, 0, 0);
      let nb = 0;
      for (let j = 0; j < count; j++) {
        if (j === i) continue;
        const dx = p.x - pos[j].x, dy = p.y - pos[j].y, dz = p.z - pos[j].z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < nbR2) {
          nb++;
          this._ali.add(vel[j]); this._coh.add(pos[j]);
          if (d2 < sepR2 && d2 > 1e-5) { const inv = 1 / d2; this._sep.x += dx * inv; this._sep.y += dy * inv; this._sep.z += dz * inv; }
        }
      }
      const steer = this._f.set(0, 0, 0);
      // seek the moving school centre (a flowing ribbon overhead)
      steer.addScaledVector(this._seek.copy(center).sub(p), 0.028);
      if (nb > 0) {
        this._ali.multiplyScalar(1 / nb).sub(v).multiplyScalar(0.55);
        this._coh.multiplyScalar(1 / nb).sub(p).multiplyScalar(0.045);
        steer.add(this._ali).add(this._coh);
      }
      steer.addScaledVector(this._sep, 2.4);
      // gentle vertical band-keeping + swirl
      steer.y += (center.y + Math.sin(t * 0.7 + this.phase[i]) * 2.2 - p.y) * 0.22;
      steer.x += Math.sin(t * 0.6 + p.z * 0.05) * 0.35;
      steer.z += Math.cos(t * 0.5 + p.x * 0.05) * 0.35;
      v.addScaledVector(steer, dt * 3.2);
      const sp = v.length();
      const target = this.speed * (1 + Math.sin(t * 0.8 + this.phase[i] * 3) * 0.12);
      if (sp > 1e-4) v.multiplyScalar(lerp(sp, target, 0.04) / sp);
      p.addScaledVector(v, dt);
      // hard containment in the water layer above the ceiling (y > 24.5)
      p.y = clamp(p.y, 25.2, 34);
      const rr = Math.hypot(p.x, p.z);
      if (rr > 105) { p.x *= 105 / rr; p.z *= 105 / rr; }
    }
    // write matrices
    const d = this.dummy;
    for (let i = 0; i < count; i++) {
      const p = pos[i], v = vel[i];
      d.position.copy(p);
      d.lookAt(p.x + v.x, p.y + v.y, p.z + v.z);
      d.rotateY(Math.sin(t * 9 + this.phase[i]) * 0.38); // tail-beat wiggle
      d.rotateZ(Math.sin(t * 7 + this.phase[i] * 2) * 0.12);
      const s = (0.85 + Math.sin(this.phase[i]) * 0.2) * this.scaleFactor;
      d.scale.setScalar(s);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ── Electric eel ──────────────────────────────────────────────────────────────
const EEL_SEGMENTS = 30;
export class ElectricEel {
  constructor(scene, pool, groundYFn, { tint = 0x2e4a2e } = {}) {
    this.pool = pool; this.groundY = groundYFn;
    this.group = new THREE.Group(); scene.add(this.group);
    this.mat = new THREE.MeshStandardMaterial({
      color: tint, roughness: 0.35, metalness: 0.1,
      emissive: 0x0a3038, emissiveIntensity: 0.35,
    });
    this.segGeo = new THREE.SphereGeometry(1, 10, 8);
    this.segments = [];
    for (let i = 0; i < EEL_SEGMENTS; i++) {
      const m = new THREE.Mesh(this.segGeo, this.mat);
      this.group.add(m); this.segments.push(m);
    }
    // head extras
    this.headGrp = new THREE.Group(); this.group.add(this.headGrp);
    const skull = new THREE.Mesh(this.segGeo, this.mat); skull.scale.set(0.3, 0.24, 0.42); this.headGrp.add(skull);
    const eyeMat = std({ color: 0x05070a, roughness: 0.2 });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
      eye.position.set(s * 0.17, 0.08, 0.3); this.headGrp.add(eye);
    }

    this.headPos = new THREE.Vector3(pool.x, groundYFn(pool.x, pool.z) + 0.3, pool.z);
    this.headVel = new THREE.Vector3(1, 0, 0.4);
    this.phase = rand(0, 100);
    // pre-roll the trail so the eel starts fully extended in a lazy S inside its pool
    this.trail = [];
    for (let i = 0; i < 170; i++) {
      const d = i * 0.15;
      const a = this.phase + d * 0.32;
      const rr = Math.min(pool.r * 0.8, 1.2 + d * 0.16);
      const px = pool.x + Math.cos(a) * rr, pz = pool.z + Math.sin(a) * rr;
      this.trail.push(new THREE.Vector3(px, groundYFn(px, pz) + 0.28, pz));
    }
    this.headPos.copy(this.trail[0]);
    this.wanderA = rand(0.6, 1.0); this.wanderB = rand(0.8, 1.3);

    // lightning arc (pre-allocated jagged polyline)
    this.arcPoints = 22;
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.arcPoints * 3), 3));
    this.arcMat = new THREE.LineBasicMaterial({
      color: 0xbffbff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    this.arc = new THREE.Line(arcGeo, this.arcMat);
    this.arc.frustumCulled = false; this.arc.renderOrder = 30;
    scene.add(this.arc);
    // second fainter arc for a branched feel
    this.arc2 = new THREE.Line(arcGeo.clone(), this.arcMat.clone());
    this.arc2.frustumCulled = false; this.arc2.renderOrder = 30;
    scene.add(this.arc2);

    this.flash = new THREE.PointLight(0x7feaff, 0, 26, 1.8);
    scene.add(this.flash);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowSprite(), color: 0x9df3ff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.glow.scale.setScalar(3); this.glow.renderOrder = 31;
    scene.add(this.glow);

    this.dischargeIn = rand(1.5, 4);
    this.dischargeT = 0;
    this.target = new THREE.Vector3();
  }

  _fire() {
    const hp = this.headPos;
    // strike the nearest pool surface or a wet rock beside the eel
    const inPool = Math.hypot(hp.x - this.pool.x, hp.z - this.pool.z) < this.pool.r + 2;
    if (inPool && rng() < 0.65) {
      this.target.set(this.pool.x + rand(-1, 1), this.pool.y + 0.15, this.pool.z + rand(-1, 1));
    } else {
      this.target.set(hp.x + rand(-3.5, 3.5), 0, hp.z + rand(-3.5, 3.5));
      this.target.y = this.groundY(this.target.x, this.target.z) + 0.2;
    }
    const genArc = (geo, jitter) => {
      const arr = geo.attributes.position;
      const from = new THREE.Vector3((hp.x + this.target.x) / 2 + rand(-0.8, 0.8), hp.y + 0.4, (hp.z + this.target.z) / 2 + rand(-0.8, 0.8));
      for (let i = 0; i < this.arcPoints; i++) {
        const f = i / (this.arcPoints - 1);
        const sag = Math.sin(f * Math.PI) * 0.7;
        arr.setXYZ(i,
          lerp(hp.x, this.target.x, f) + rand(-1, 1) * jitter * Math.sin(f * Math.PI),
          lerp(hp.y + 0.2, this.target.y, f) + sag + rand(-1, 1) * jitter * 0.6 * Math.sin(f * Math.PI),
          lerp(hp.z, this.target.z, f) + rand(-1, 1) * jitter * Math.sin(f * Math.PI));
      }
      void from;
      arr.needsUpdate = true;
    };
    genArc(this.arc.geometry, 0.45);
    genArc(this.arc2.geometry, 0.8);
    this.dischargeT = 0.22;
    this.dischargeIn = rand(2.2, 5.5);
    this.flash.position.copy(this.target).y += 0.6;
    this.glow.position.copy(this.target);
  }

  update(t, dt) {
    dt = Math.min(dt, 0.033);
    const P = this.pool;
    // wander the head around its pool / wet rocks (two incommensurate sines = organic loitering)
    const tx = P.x + Math.sin(t * 0.23 * this.wanderA + this.phase) * (P.r * 0.85)
      + Math.sin(t * 0.71 + this.phase * 2) * 1.4;
    const tz = P.z + Math.cos(t * 0.19 * this.wanderB + this.phase * 1.7) * (P.r * 0.85)
      + Math.cos(t * 0.63 + this.phase) * 1.4;
    const dx = tx - this.headPos.x, dz = tz - this.headPos.z;
    this.headVel.x += dx * dt * 0.9; this.headVel.z += dz * dt * 0.9;
    this.headVel.multiplyScalar(Math.max(0, 1 - dt * 1.4));
    const sp = Math.hypot(this.headVel.x, this.headVel.z);
    const maxSp = 2.6;
    if (sp > maxSp) this.headVel.multiplyScalar(maxSp / sp);
    this.headPos.x += this.headVel.x * dt;
    this.headPos.z += this.headVel.z * dt;
    const gy = this.groundY(this.headPos.x, this.headPos.z);
    this.headPos.y = lerp(this.headPos.y, gy + 0.28 + Math.sin(t * 3 + this.phase) * 0.03, 0.25);

    // trail history (head-first), enforced spacing
    const last = this.trail[0];
    if (last.distanceTo(this.headPos) > 0.14) {
      this.trail.unshift(this.headPos.clone());
      if (this.trail.length > 220) this.trail.pop();
    }
    // place body segments along the trail with a lateral slither wave
    let acc = 0, segIdx = 0;
    const spacing = 0.21;
    for (let i = 1; i < this.trail.length && segIdx < EEL_SEGMENTS; i++) {
      acc += this.trail[i].distanceTo(this.trail[i - 1]);
      while (acc >= spacing && segIdx < EEL_SEGMENTS) {
        acc -= spacing;
        const f = segIdx / EEL_SEGMENTS;
        const rad = lerp(0.3, 0.07, Math.pow(f, 0.8)) * (1 + Math.sin(f * 9 - t * 7) * 0.06);
        const seg = this.segments[segIdx];
        const sway = Math.sin(f * 10 - t * 8 + this.phase) * 0.13 * f;
        seg.position.copy(this.trail[i]);
        seg.position.x += -this.headVel.z * sway * 2;
        seg.position.z += this.headVel.x * sway * 2;
        seg.scale.set(rad, rad * 0.82, rad * 1.5);
        // align the elongated axis along the body trail
        const ahead = this.trail[Math.max(0, i - 2)];
        if (ahead && ahead.distanceToSquared(seg.position) > 1e-6) seg.lookAt(ahead.x, seg.position.y, ahead.z);
        segIdx++;
      }
    }
    for (let i = segIdx; i < EEL_SEGMENTS; i++) this.segments[i].scale.setScalar(0.001);

    // head orientation along velocity
    this.headGrp.position.copy(this.headPos);
    if (sp > 0.05) {
      const look = this.headPos.clone().add(this.headVel);
      this.headGrp.lookAt(look.x, this.headPos.y, look.z);
    }
    this.headGrp.position.y += 0.06;

    // discharge timer
    this.dischargeIn -= dt;
    if (this.dischargeIn <= 0) this._fire();
    if (this.dischargeT > 0) {
      this.dischargeT -= dt;
      const k = Math.max(0, this.dischargeT / 0.22);
      this.arcMat.opacity = k * (0.75 + Math.random() * 0.25);
      this.arc2.material.opacity = k * 0.4;
      this.flash.intensity = k * 90;
      this.glow.material.opacity = k * 0.85;
      this.glow.scale.setScalar(2 + (1 - k) * 3.5);
      this.mat.emissiveIntensity = 0.35 + k * 2.6;
    } else {
      this.arcMat.opacity = 0; this.arc2.material.opacity = 0;
      this.flash.intensity = 0; this.glow.material.opacity = 0;
      this.mat.emissiveIntensity = 0.35;
    }
  }
}

// ── Air-pocket jelly drifter ──────────────────────────────────────────────────
export function createJellyDrifter(color = 0xff9ec7) {
  const group = new THREE.Group();
  const bellMat = new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 0.35,
    transparent: true, opacity: 0.5, roughness: 0.25, side: THREE.DoubleSide, depthWrite: false,
  });
  const bellGeo = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const bell = new THREE.Mesh(bellGeo, bellMat);
  bell.scale.set(1, 0.82, 1); bell.renderOrder = 12;
  group.add(bell);
  const inner = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  inner.position.y = -0.08; inner.renderOrder = 13;
  group.add(inner);

  const tentMat = new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 0.5, transparent: true, opacity: 0.75, roughness: 0.4,
  });
  const tentacles = [];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(a) * 0.62, -0.28, Math.sin(a) * 0.62);
    const len = rand(1.4, 2.6);
    const tg = new THREE.CylinderGeometry(0.035, 0.012, len, 5);
    tg.translate(0, -len / 2, 0);
    const tm = new THREE.Mesh(tg, tentMat);
    pivot.add(tm); group.add(pivot);
    tentacles.push({ pivot, phase: rand(0, 6.28) });
  }
  // frilly oral arms in the centre
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(rand(-0.2, 0.2), -0.3, rand(-0.2, 0.2));
    const arm = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.1, 7), tentMat);
    arm.position.y = -0.55; arm.rotation.x = Math.PI;
    pivot.add(arm); group.add(pivot);
    tentacles.push({ pivot, phase: rand(0, 6.28) });
  }

  const phase = rand(0, 6.28);
  group.userData.update = (t) => {
    const pulse = 1 + Math.sin(t * 1.7 + phase) * 0.09;
    bell.scale.set(pulse, 0.82 * (2 - pulse) * 0.5 + 0.41, pulse);
    for (const { pivot, phase: p } of tentacles) {
      pivot.rotation.x = Math.sin(t * 1.3 + p) * 0.22;
      pivot.rotation.z = Math.cos(t * 1.1 + p * 1.3) * 0.22;
    }
  };
  return group;
}

export { roughen };
