import * as THREE from 'three';
import { terrainHeight, WORLD, underwaterUniforms } from './world.js';

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ================================================================ FISH BOIDS
function fishGeometry() {
  // Body: stretched, flattened cone + tail fin, merged manually
  const body = new THREE.ConeGeometry(0.16, 0.85, 8, 4);
  body.rotateZ(-Math.PI / 2); // point +X
  body.scale(1, 0.85, 0.55);
  const bp = body.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i);
    const t = (x + 0.42) / 0.85; // 0 tail .. 1 nose
    const taper = Math.sin(clamp(t, 0, 1) * Math.PI * 0.85) * 0.9 + 0.1;
    bp.setY(i, bp.getY(i) * taper);
    bp.setZ(i, bp.getZ(i) * taper);
  }
  body.computeVertexNormals();
  // Tail fin: triangle fan at -X
  const tail = new THREE.BufferGeometry();
  const tv = new Float32Array([
    -0.42, 0, 0,   -0.72, 0.22, 0,   -0.42, 0.02, 0,
    -0.42, 0, 0,   -0.72, -0.22, 0,  -0.42, -0.02, 0,
    -0.42, 0.02, 0, -0.72, 0.22, 0,  -0.72, -0.22, 0,
  ]);
  tail.setAttribute('position', new THREE.BufferAttribute(tv, 3));
  tail.computeVertexNormals();
  // dorsal fin
  const fin = new THREE.BufferGeometry();
  const fv = new Float32Array([0.05, 0.1, 0, -0.15, 0.1, 0, 0.0, 0.26, 0]);
  fin.setAttribute('position', new THREE.BufferAttribute(fv, 3));
  fin.computeVertexNormals();

  const merge = (geos) => {
    const list = geos.map(g => g.index ? g.toNonIndexed() : g);
    let total = 0; list.forEach(g => total += g.attributes.position.count);
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    let off = 0;
    list.forEach(g => {
      pos.set(g.attributes.position.array, off * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, off * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, off * 2);
      off += g.attributes.position.count;
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return out;
  };
  return merge([body, tail, fin]);
}

export class FishSchool {
  constructor(scene, count = 340) {
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.phases = new Float32Array(count);
    // 4 schools with distinct palettes + roaming centres
    this.schools = [
      { center: new THREE.Vector3(-40, 14, -30), palette: [0xffd93d, 0xffb703, 0xffe066], speed: 1.0, n: 0.3 },
      { center: new THREE.Vector3(45, 18, 15), palette: [0x48dbfb, 0x54a0ff, 0x2ed573], speed: 1.25, n: 0.3 },
      { center: new THREE.Vector3(5, 10, 45), palette: [0xc0c8d8, 0xe8ecf4, 0x9fb3c8], speed: 0.85, n: 0.25 }, // silver bait ball
      { center: new THREE.Vector3(-10, 22, 10), palette: [0xff6b9d, 0xf368e0, 0xff9ff3], speed: 1.1, n: 0.15 },
    ];
    this.schoolOf = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      const r = Math.random();
      let acc = 0, s = 0;
      for (let k = 0; k < this.schools.length; k++) { acc += this.schools[k].n; if (r <= acc) { s = k; break; } }
      this.schoolOf[i] = s;
      const c = this.schools[s].center;
      this.positions[i * 3] = c.x + rand(-6, 6);
      this.positions[i * 3 + 1] = c.y + rand(-3, 3);
      this.positions[i * 3 + 2] = c.z + rand(-6, 6);
      this.velocities[i * 3] = rand(-1, 1);
      this.velocities[i * 3 + 1] = rand(-0.3, 0.3);
      this.velocities[i * 3 + 2] = rand(-1, 1);
      this.phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = fishGeometry();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.55, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = underwaterUniforms.uTime;
      mat.userData.shader = sh;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aPhase;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float tailW = 1.0 - smoothstep(-0.78, 0.12, position.x);
          transformed.y += sin(uTime*9.0 + aPhase) * 0.14 * tailW;
          transformed.z += cos(uTime*9.0 + aPhase) * 0.05 * tailW;
        `);
    };
    this.geo = geo;
    this.mat = mat;
    this.inst = new THREE.InstancedMesh(geo, mat, count);
    this.inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const phaseAttr = new THREE.InstancedBufferAttribute(this.phases, 1);
    geo.setAttribute('aPhase', phaseAttr);
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      col.set(this.schools[this.schoolOf[i]].palette[Math.floor(Math.random() * 3)]);
      this.inst.setColorAt(i, col);
    }
    this.inst.name = 'fish-boids';
    this.dummy = new THREE.Object3D();
    this.tmpV = new THREE.Vector3();
    this.tmpV2 = new THREE.Vector3();
    this.group = new THREE.Group();
    this.group.add(this.inst);
    scene.add(this.group);
    this.time = 0;
  }

  update(dt) {
    this.time += dt;
    const { positions: P, velocities: V } = this;
    const N = this.count;
    // Roaming school centres (lissajous paths)
    for (const s of this.schools) {
      const t = this.time * 0.07;
      s.center.x += Math.cos(t * 1.3 + s.center.z * 0.01) * dt * 3.2;
      s.center.z += Math.sin(t * 1.1 + s.center.x * 0.01) * dt * 3.2;
      s.center.y = 14 + Math.sin(this.time * 0.18 + s.center.x * 0.05) * 5;
      s.center.x = clamp(s.center.x, -70, 70);
      s.center.z = clamp(s.center.z, -70, 70);
    }
    const sepR = 1.6, aliR = 7, cohR = 9;
    for (let i = 0; i < N; i++) {
      const ix = i * 3;
      let sepX = 0, sepY = 0, sepZ = 0, aliX = 0, aliY = 0, aliZ = 0, cohX = 0, cohY = 0, cohZ = 0, nAli = 0, nCoh = 0;
      const px = P[ix], py = P[ix + 1], pz = P[ix + 2];
      for (let j = 0; j < N; j++) {
        if (j === i) continue;
        const jx = j * 3;
        const dx = px - P[jx], dy = py - P[jx + 1], dz = pz - P[jx + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < sepR * sepR && d2 > 0.0001) {
          const inv = 1 / d2;
          sepX += dx * inv; sepY += dy * inv; sepZ += dz * inv;
        }
        if (d2 < aliR * aliR) { aliX += V[jx]; aliY += V[jx + 1]; aliZ += V[jx + 2]; nAli++; }
        if (d2 < cohR * cohR) { cohX += P[jx]; cohY += P[jx + 1]; cohZ += P[jx + 2]; nCoh++; }
      }
      const sch = this.schools[this.schoolOf[i]];
      // Steering forces
      let fx = sepX * 14 + (nAli ? (aliX / nAli - V[ix]) * 1.4 : 0);
      let fy = sepY * 14 + (nAli ? (aliY / nAli - V[ix + 1]) * 1.4 : 0);
      let fz = sepZ * 14 + (nAli ? (aliZ / nAli - V[ix + 2]) * 1.4 : 0);
      if (nCoh) {
        fx += (cohX / nCoh - px) * 0.35;
        fy += (cohY / nCoh - py) * 0.35;
        fz += (cohZ / nCoh - pz) * 0.35;
      }
      // Attraction to school centre + wander
      fx += (sch.center.x - px) * 0.22 + Math.sin(this.time * 1.3 + this.phases[i]) * 0.6;
      fy += (sch.center.y - py) * 0.3 + Math.cos(this.time * 1.1 + this.phases[i] * 2) * 0.4;
      fz += (sch.center.z - pz) * 0.22 + Math.cos(this.time * 1.2 + this.phases[i]) * 0.6;
      // Keep in water column: above seabed, below ceiling
      const floor = terrainHeight(px, pz) + 1.2;
      if (py < floor) fy += (floor - py) * 3;
      if (py > WORLD.waterY - 2.5) fy -= (py - (WORLD.waterY - 2.5)) * 3;
      // Integrate
      V[ix] += fx * dt; V[ix + 1] += fy * dt; V[ix + 2] += fz * dt;
      const sp = Math.sqrt(V[ix] ** 2 + V[ix + 1] ** 2 + V[ix + 2] ** 2) || 0.001;
      const maxS = 7 * sch.speed, minS = 2.2 * sch.speed;
      const cs = clamp(sp, minS, maxS) / sp;
      V[ix] *= cs; V[ix + 1] *= cs; V[ix + 2] *= cs;
      P[ix] += V[ix] * dt; P[ix + 1] += V[ix + 1] * dt; P[ix + 2] += V[ix + 2] * dt;
      // hard bounds: keep every fish inside the water column
      P[ix + 1] = clamp(P[ix + 1], terrainHeight(P[ix], P[ix + 2]) + 0.9, WORLD.waterY - 2.0);
    }
    // Write matrices
    for (let i = 0; i < N; i++) {
      const ix = i * 3;
      this.tmpV.set(P[ix], P[ix + 1], P[ix + 2]);
      this.tmpV2.set(V[ix], V[ix + 1], V[ix + 2]);
      this.dummy.position.copy(this.tmpV);
      this.dummy.lookAt(this.tmpV.x + this.tmpV2.x, this.tmpV.y + this.tmpV2.y, this.tmpV.z + this.tmpV2.z);
      this.dummy.rotateY(-Math.PI / 2); // model nose is +X
      const s = this.schoolOf[i] === 2 ? 0.8 : 1.0;
      this.dummy.scale.setScalar(s * (0.9 + 0.2 * Math.sin(this.phases[i])));
      this.dummy.updateMatrix();
      this.inst.setMatrixAt(i, this.dummy.matrix);
    }
    this.inst.instanceMatrix.needsUpdate = true;
  }
}

// ================================================================ SHARKS
function buildSharkMesh(scale = 1) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x6b7f8d, roughness: 0.45, metalness: 0.15 });
  const belly = new THREE.MeshStandardMaterial({ color: 0xd8dee2, roughness: 0.5 });
  // Body: lathe profile
  const pts = [];
  const profile = [[0, 0], [0.5, 0.42], [1.2, 0.62], [2.2, 0.78], [3.4, 0.72], [4.4, 0.5], [5.2, 0.28], [5.8, 0.1]];
  profile.forEach(([x, r]) => pts.push(new THREE.Vector2(r, x)));
  const bodyGeo = new THREE.LatheGeometry(pts, 14);
  bodyGeo.rotateZ(-Math.PI / 2); // nose +X... lathe Y-up -> rotate so axis X
  bodyGeo.scale(1, 0.92, 0.78);
  const body = new THREE.Mesh(bodyGeo, skin);
  g.add(body);
  // Belly patch
  const bGeo = new THREE.SphereGeometry(1, 12, 8);
  bGeo.scale(2.6, 0.42, 0.5); bGeo.translate(2.0, -0.28, 0);
  g.add(new THREE.Mesh(bGeo, belly));
  // Tail (animated pivot)
  const tail = new THREE.Group();
  tail.position.set(-5.4, 0, 0);
  const tailGeo = new THREE.ConeGeometry(0.5, 2.2, 4);
  tailGeo.rotateZ(Math.PI / 2); tailGeo.translate(-1.1, 0, 0); tailGeo.scale(1, 1, 0.18);
  tail.add(new THREE.Mesh(tailGeo, skin));
  const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.6, 4), skin);
  fluke.position.set(-2.1, 0.3, 0); fluke.rotation.z = 0.5; fluke.scale.set(1, 1, 0.15);
  tail.add(fluke);
  g.add(tail);
  // Dorsal fin
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.1, 4), skin);
  dorsal.position.set(0.4, 0.85, 0); dorsal.scale.set(1.4, 1, 0.15); dorsal.rotation.z = -0.25;
  g.add(dorsal);
  // Pectoral fins
  [-1, 1].forEach(side => {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.8, 4), skin);
    fin.position.set(1.6, -0.35, side * 0.55);
    fin.rotation.set(side * 0.9, 0, 0.9);
    fin.scale.set(1, 1, 0.18);
    g.add(fin);
  });
  // Eyes
  [-1, 1].forEach(side => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshStandardMaterial({ color: 0x0a0a0a }));
    eye.position.set(4.6, 0.18, side * 0.34);
    g.add(eye);
  });
  g.scale.setScalar(scale);
  g.userData.tail = tail;
  return g;
}

export class Sharks {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'sharks';
    this.sharks = [];
    const defs = [
      { scale: 1.15, r: 34, h: 20, speed: 0.11, phase: 0 },
      { scale: 0.85, r: 48, h: 26, speed: -0.08, phase: 2.1 },
      { scale: 1.4, r: 26, h: 14, speed: 0.14, phase: 4.2 },
    ];
    defs.forEach(d => {
      const mesh = buildSharkMesh(d.scale);
      this.group.add(mesh);
      this.sharks.push({ mesh, ...d, angle: d.phase });
    });
    scene.add(this.group);
    this.time = 0;
  }
  update(dt) {
    this.time += dt;
    for (const s of this.sharks) {
      s.angle += dt * s.speed;
      const x = Math.cos(s.angle) * s.r;
      const z = Math.sin(s.angle) * s.r * 0.8;
      const y = s.h + Math.sin(this.time * 0.4 + s.phase) * 3;
      const nx = Math.cos(s.angle + 0.05) * s.r;
      const nz = Math.sin(s.angle + 0.05) * s.r * 0.8;
      s.mesh.position.set(x, y, z);
      s.mesh.lookAt(nx, y + Math.cos(this.time * 0.4 + s.phase) * 0.4, nz);
      s.mesh.rotateY(-Math.PI / 2); // shark nose is +X
      s.mesh.rotateZ(Math.sin(this.time * 0.5 + s.phase) * 0.18); // banking
      s.mesh.userData.tail.rotation.y = Math.sin(this.time * 3.2 + s.phase) * 0.45;
    }
  }
}

// ================================================================ WHALES
function buildWhaleMesh(scale = 1) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x3d5a73, roughness: 0.5 });
  const pts = [];
  [[0, 0.05], [1, 0.9], [3, 1.5], [6, 1.75], [9, 1.5], [12, 1.0], [14.5, 0.55], [16, 0.2]].forEach(([x, r]) => pts.push(new THREE.Vector2(r, x)));
  const bodyGeo = new THREE.LatheGeometry(pts, 16);
  bodyGeo.rotateZ(-Math.PI / 2);
  bodyGeo.scale(1, 0.95, 0.82);
  g.add(new THREE.Mesh(bodyGeo, skin));
  // Fluke tail (animated)
  const tail = new THREE.Group();
  tail.position.set(-15.5, 0, 0);
  const stalk = new THREE.Mesh(new THREE.ConeGeometry(0.5, 3.5, 6), skin);
  stalk.rotation.z = Math.PI / 2; stalk.position.x = -1.7; stalk.scale.set(1, 1, 0.6);
  tail.add(stalk);
  [-1, 1].forEach(side => {
    const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.6, 4), skin);
    fluke.position.set(-3.4, 0, side * 1.1);
    fluke.rotation.set(0, side * 0.5, Math.PI / 2);
    fluke.scale.set(1, 1, 0.2);
    tail.add(fluke);
  });
  g.add(tail);
  // Pectorals
  [-1, 1].forEach(side => {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.5, 3.2, 4), skin);
    fin.position.set(6.5, -0.9, side * 1.1);
    fin.rotation.set(side * 1.1, 0, 0.7);
    fin.scale.set(1, 1, 0.2);
    g.add(fin);
  });
  // Dorsal ridge
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.9, 4), skin);
  dorsal.position.set(-4, 1.35, 0); dorsal.scale.set(1.6, 1, 0.15);
  g.add(dorsal);
  // Eye
  [-1, 1].forEach(side => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshStandardMaterial({ color: 0x050505 }));
    eye.position.set(12.5, -0.2, side * 1.05);
    g.add(eye);
  });
  g.scale.setScalar(scale);
  g.userData.tail = tail;
  return g;
}

export class Whales {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'whales';
    this.whales = [];
    const defs = [
      { scale: 1.0, r: 55, h: 23, speed: 0.045, phase: 0.5 },
      { scale: 0.7, r: 40, h: 26.5, speed: -0.06, phase: 3.4 },
    ];
    defs.forEach(d => {
      const mesh = buildWhaleMesh(d.scale);
      this.group.add(mesh);
      this.whales.push({ mesh, ...d, angle: d.phase });
    });
    scene.add(this.group);
    this.time = 0;
  }
  update(dt) {
    this.time += dt;
    for (const w of this.whales) {
      w.angle += dt * w.speed;
      const x = Math.cos(w.angle) * w.r;
      const z = Math.sin(w.angle) * w.r * 0.75;
      const y = w.h + Math.sin(this.time * 0.22 + w.phase) * 2.5;
      const nx = Math.cos(w.angle + 0.04) * w.r;
      const nz = Math.sin(w.angle + 0.04) * w.r * 0.75;
      w.mesh.position.set(x, y, z);
      w.mesh.lookAt(nx, y, nz);
      w.mesh.rotateY(-Math.PI / 2); // whale nose is +X
      w.mesh.userData.tail.rotation.x = Math.sin(this.time * 1.1 + w.phase) * 0.35;
    }
  }
}

// ================================================================ ELECTRIC EELS
export class ElectricEels {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'electric-eels';
    this.eels = [];
    const defs = [
      { cx: -20, cz: 25, r: 14, speed: 0.16, phase: 0 },
      { cx: 35, cz: -20, r: 12, speed: -0.13, phase: 2.2 },
      { cx: 0, cz: -45, r: 16, speed: 0.11, phase: 4.0 },
    ];
    defs.forEach(d => {
      const SEG = 22;
      const geo = new THREE.SphereGeometry(0.32, 8, 6);
      const mat = new THREE.MeshStandardMaterial({ color: 0x4a6741, roughness: 0.5, emissive: 0x0a2a0a, emissiveIntensity: 0.3 });
      const inst = new THREE.InstancedMesh(geo, mat, SEG);
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(inst);
      // Head glow sprite
      const sprMat = new THREE.SpriteMaterial({ color: 0x9be7ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
      const spr = new THREE.Sprite(sprMat);
      spr.scale.setScalar(2.2);
      this.group.add(spr);
      // Electric arc line
      const arcGeo = new THREE.BufferGeometry();
      arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
      const arcMat = new THREE.LineBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending });
      const arc = new THREE.Line(arcGeo, arcMat);
      const light = new THREE.PointLight(0x66d9ff, 0, 18, 1.6);
      this.group.add(light);
      this.eels.push({ inst, spr, arc, light, SEG, ...d, angle: d.phase, pulse: 0, nextPulse: rand(2, 6) });
    });
    scene.add(this.group);
    this.dummy = new THREE.Object3D();
    this.time = 0;
  }
  update(dt) {
    this.time += dt;
    for (const e of this.eels) {
      e.angle += dt * e.speed;
      const cx = e.cx + Math.cos(e.angle) * e.r;
      const cz = e.cz + Math.sin(e.angle) * e.r;
      const cy = terrainHeight(cx, cz) + 2.2 + Math.sin(this.time * 0.5 + e.phase) * 1.2;
      const heading = Math.atan2(Math.cos(e.angle), -Math.sin(e.angle));
      // Body segments along undulating spine
      let headPos = new THREE.Vector3();
      for (let i = 0; i < e.SEG; i++) {
        const t = i / (e.SEG - 1);
        const back = t * 7.5;
        const bx = cx - Math.cos(heading) * back + Math.sin(this.time * 4 + e.phase - t * 5) * Math.sin(t * Math.PI) * 0.7;
        const bz = cz - Math.sin(heading) * back + Math.cos(this.time * 4 + e.phase - t * 5) * Math.sin(t * Math.PI) * 0.7;
        const by = cy + Math.sin(this.time * 3 + e.phase - t * 4) * Math.sin(t * Math.PI) * 0.5;
        if (i === 0) headPos.set(bx, by, bz);
        this.dummy.position.set(bx, by, bz);
        this.dummy.scale.setScalar((1 - t * 0.65) * (0.9 + 0.1 * Math.sin(this.time * 6 - t * 8)));
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        e.inst.setMatrixAt(i, this.dummy.matrix);
      }
      e.inst.instanceMatrix.needsUpdate = true;
      e.spr.position.copy(headPos);
      e.light.position.copy(headPos);
      // Electric discharge pulse
      e.nextPulse -= dt;
      if (e.nextPulse <= 0) { e.pulse = 1; e.nextPulse = rand(3, 8); }
      e.pulse = Math.max(0, e.pulse - dt * 2.2);
      const flicker = e.pulse > 0 ? (Math.random() < 0.5 ? 1 : 0.3) : 0;
      e.spr.material.opacity = e.pulse * flicker * 0.85;
      e.light.intensity = e.pulse * flicker * 60;
      e.arc.material.opacity = e.pulse * flicker;
      if (e.pulse > 0.05) {
        const p = e.arc.geometry.attributes.position;
        const target = new THREE.Vector3(headPos.x + rand(-4, 4), headPos.y + rand(-1, 2), headPos.z + rand(-4, 4));
        for (let i = 0; i < 8; i++) {
          const t = i / 7;
          p.setXYZ(i,
            headPos.x + (target.x - headPos.x) * t + rand(-0.4, 0.4) * Math.sin(t * Math.PI),
            headPos.y + (target.y - headPos.y) * t + rand(-0.4, 0.4) * Math.sin(t * Math.PI),
            headPos.z + (target.z - headPos.z) * t + rand(-0.4, 0.4) * Math.sin(t * Math.PI));
        }
        p.needsUpdate = true;
      }
    }
  }
}

// ================================================================ MANTAS + TURTLES
export class Mantas {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'mantas';
    this.items = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: 0x1c2b3a, roughness: 0.5, side: THREE.DoubleSide });
      const bodyGeo = new THREE.ConeGeometry(1.6, 3.4, 4);
      bodyGeo.rotateX(Math.PI / 2); bodyGeo.scale(1.6, 0.18, 1);
      const body = new THREE.Mesh(bodyGeo, mat);
      g.add(body);
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.02, 2.6, 4), mat);
      tail.rotation.x = Math.PI / 2; tail.position.z = -2.8;
      g.add(tail);
      // Wing pivots for flapping
      const wings = [];
      [-1, 1].forEach(side => {
        const pivot = new THREE.Group();
        const wingGeo = new THREE.ConeGeometry(1.1, 2.8, 4);
        wingGeo.rotateZ(side * Math.PI / 2); wingGeo.translate(side * 1.4, 0, 0); wingGeo.scale(1, 0.12, 1);
        pivot.add(new THREE.Mesh(wingGeo, mat));
        g.add(pivot);
        wings.push(pivot);
      });
      this.group.add(g);
      this.items.push({ g, wings, r: rand(30, 55), h: rand(12, 23), speed: rand(0.05, 0.09) * (i % 2 ? -1 : 1), angle: rand(0, 6.28), phase: rand(0, 6) });
    }
    scene.add(this.group);
    this.time = 0;
  }
  update(dt) {
    this.time += dt;
    for (const m of this.items) {
      m.angle += dt * m.speed;
      const x = Math.cos(m.angle) * m.r, z = Math.sin(m.angle) * m.r * 0.8;
      const y = m.h + Math.sin(this.time * 0.3 + m.phase) * 2;
      const nx = Math.cos(m.angle + 0.05) * m.r, nz = Math.sin(m.angle + 0.05) * m.r * 0.8;
      m.g.position.set(x, y, z);
      m.g.lookAt(nx, y, nz);
      const flap = Math.sin(this.time * 2.2 + m.phase) * 0.5;
      m.wings[0].rotation.z = flap;
      m.wings[1].rotation.z = -flap;
    }
  }
}

export class Turtles {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'turtles';
    this.items = [];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 8), new THREE.MeshStandardMaterial({ color: 0x5a7d3a, roughness: 0.6 }));
      shell.scale.set(1.2, 0.45, 1.5);
      g.add(shell);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshStandardMaterial({ color: 0x8aa86a }));
      head.position.set(0, 0, 1.0);
      g.add(head);
      const flippers = [];
      [[-0.7, 0.5], [0.7, 0.5], [-0.6, -0.6], [0.6, -0.6]].forEach(([x, z]) => {
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 4), new THREE.MeshStandardMaterial({ color: 0x8aa86a }));
        f.position.set(x, -0.1, z);
        f.rotation.z = x > 0 ? 1.2 : -1.2;
        g.add(f); flippers.push(f);
      });
      this.group.add(g);
      this.items.push({ g, flippers, r: rand(20, 45), h: rand(8, 18), speed: rand(0.04, 0.07), angle: rand(0, 6.28), phase: rand(0, 6) });
    }
    scene.add(this.group);
    this.time = 0;
  }
  update(dt) {
    this.time += dt;
    for (const t of this.items) {
      t.angle += dt * t.speed;
      const x = Math.cos(t.angle) * t.r, z = Math.sin(t.angle) * t.r * 0.8;
      const y = t.h + Math.sin(this.time * 0.25 + t.phase) * 1.5;
      const nx = Math.cos(t.angle + 0.05) * t.r, nz = Math.sin(t.angle + 0.05) * t.r * 0.8;
      t.g.position.set(x, y, z);
      t.g.lookAt(nx, y, nz);
      t.flippers.forEach((f, i) => { f.rotation.x = Math.sin(this.time * 2 + t.phase + i * 1.5) * 0.6; });
    }
  }
}

// ================================================================ JELLYFISH
export class Jellyfish {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'jellyfish';
    this.items = [];
    const palette = [0xff9ff3, 0x48dbfb, 0xfeca57, 0xff6b9d, 0x7bed9f];
    for (let i = 0; i < 14; i++) {
      const g = new THREE.Group();
      const color = palette[i % palette.length];
      const bellGeo = new THREE.SphereGeometry(0.9, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
      const bellMat = new THREE.MeshStandardMaterial({
        color, transparent: true, opacity: 0.55, roughness: 0.2,
        emissive: color, emissiveIntensity: 0.55, side: THREE.DoubleSide, depthWrite: false,
      });
      const bell = new THREE.Mesh(bellGeo, bellMat);
      g.add(bell);
      // Tentacles: lines
      const tCount = 7;
      const tGeo = new THREE.BufferGeometry();
      tGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tCount * 2 * 3), 3));
      const tent = new THREE.LineSegments(tGeo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 }));
      g.add(tent);
      // only a few jellies carry a real light — they are expensive
      if (i < 4) g.add(new THREE.PointLight(color, 7, 12, 1.9));
      g.position.set(rand(-70, 70), rand(5, 26), rand(-70, 70));
      this.group.add(g);
      this.items.push({ g, bell, tent, tCount, seed: rand(0, 100), rise: rand(0.3, 0.8), drift: rand(0, 6.28) });
    }
    scene.add(this.group);
    this.time = 0;
  }
  update(dt) {
    this.time += dt;
    for (const j of this.items) {
      // Drift upward toward the water ceiling, then reset
      j.g.position.y += dt * j.rise;
      j.g.position.x += Math.sin(this.time * 0.3 + j.seed) * dt * 0.8;
      j.g.position.z += Math.cos(this.time * 0.25 + j.seed) * dt * 0.8;
      if (j.g.position.y > WORLD.waterY - 1.5) {
        j.g.position.y = rand(3, 7);
        j.g.position.x = rand(-70, 70); j.g.position.z = rand(-70, 70);
      }
      const pulse = Math.sin(this.time * 1.6 + j.seed);
      j.bell.scale.set(1 + pulse * 0.12, 1 - pulse * 0.18, 1 + pulse * 0.12);
      // Tentacles
      const p = j.tent.geometry.attributes.position;
      for (let i = 0; i < j.tCount; i++) {
        const a = (i / j.tCount) * Math.PI * 2;
        const ox = Math.cos(a) * 0.55, oz = Math.sin(a) * 0.55;
        p.setXYZ(i * 2, ox, -0.3, oz);
        p.setXYZ(i * 2 + 1,
          ox + Math.sin(this.time * 1.2 + j.seed + i) * 0.5,
          -0.3 - 2.2 - Math.sin(this.time * 0.8 + i) * 0.3,
          oz + Math.cos(this.time * 1.1 + j.seed + i) * 0.5);
      }
      p.needsUpdate = true;
    }
  }
}
