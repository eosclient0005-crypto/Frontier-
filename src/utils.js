// ─────────────────────────────────────────────────────────────────────────────
// utils.js — noise, procedural textures, geometry builders (coral / kelp / fish)
// Everything in this level is generated in code: no external models or photos
// (your 5 reference images live in public/reference as the art-direction moodboard).
// ─────────────────────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ── Deterministic RNG so the level is identical on every load ────────────────
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rng = mulberry32(20261208);
export const rand = (min, max) => min + rng() * (max - min);
export const pick = (arr) => arr[Math.floor(rng() * arr.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ── Value noise + fbm (CPU, for terrain & displacement) ──────────────────────
const PERM = new Uint8Array(512);
{
  const p = [...Array(256).keys()];
  const r = mulberry32(1337);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
function hash2(x, y) { return PERM[(PERM[x & 255] + y) & 255] / 255; }
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; // 0..1
}
export function fbm(x, y, oct = 4) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) { s += noise2(x * f, y * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
  return s / norm; // 0..1
}

// ── Canvas texture helpers ────────────────────────────────────────────────────
function canvasTex(size, draw, { repeat = true, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Fine grain detail (sand ripples + rock speckle) multiplied over vertex colours. */
export function detailTexture() {
  return canvasTex(512, (g, s) => {
    g.fillStyle = '#b8b0a0'; g.fillRect(0, 0, s, s);
    const r = mulberry32(77);
    for (let i = 0; i < 26000; i++) {
      const v = 150 + r() * 105;
      g.fillStyle = `rgba(${v},${v * 0.97},${v * 0.9},${0.25 + r() * 0.4})`;
      g.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2);
    }
    // wind-ripple bands in the sand
    g.globalAlpha = 0.10; g.strokeStyle = '#6d6353';
    for (let y = 0; y < s; y += 7) {
      g.beginPath();
      for (let x = 0; x <= s; x += 16) g.lineTo(x, y + Math.sin(x * 0.05 + y) * 2.2);
      g.stroke();
    }
    g.globalAlpha = 1;
  });
}

/** Kelp blade: golden-olive gradient, dark midrib, ruffled translucent edge. */
export function kelpTexture() {
  return canvasTex(256, (g, s) => {
    const grad = g.createLinearGradient(0, s, 0, 0);
    grad.addColorStop(0, '#4a5d1e'); grad.addColorStop(0.45, '#7a8c2e');
    grad.addColorStop(0.8, '#a8a843'); grad.addColorStop(1, '#c9b959');
    g.fillStyle = grad; g.fillRect(0, 0, s, s);
    const r = mulberry32(9);
    for (let i = 0; i < 900; i++) { // mottling + tiny epiphyte spots
      g.fillStyle = `rgba(${40 + r() * 60},${60 + r() * 60},20,${0.08 + r() * 0.16})`;
      g.beginPath(); g.arc(r() * s, r() * s, 1 + r() * 5, 0, 7); g.fill();
    }
    g.fillStyle = 'rgba(46,58,16,0.85)'; g.fillRect(s / 2 - 2, 0, 4, s); // midrib
    g.strokeStyle = 'rgba(46,58,16,0.35)'; g.lineWidth = 2;
    for (let y = 8; y < s; y += 16) { // lateral veins
      g.beginPath(); g.moveTo(s / 2, y); g.quadraticCurveTo(s * 0.25, y + 8, 4, y + 20); g.stroke();
      g.beginPath(); g.moveTo(s / 2, y); g.quadraticCurveTo(s * 0.75, y + 8, s - 4, y + 20); g.stroke();
    }
    // carve a tapered, ruffled silhouette out of the rectangle (alpha)
    g.globalCompositeOperation = 'destination-out';
    const r2 = mulberry32(23);
    const carveSide = (left) => {
      g.beginPath();
      const edgeX = (t) => { // t: 0 bottom → 1 tip (canvas y is flipped)
        const w = (0.30 + Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62) * 0.52) * (1 - t * 0.45);
        return left ? (s / 2 - w * s * 0.5) : (s / 2 + w * s * 0.5);
      };
      g.moveTo(left ? 0 : s, 0);
      for (let i = 0; i <= 24; i++) {
        const t = i / 24, y = s - t * s;
        const jag = (r2() - 0.5) * 14;
        g.lineTo(edgeX(t) + jag, y);
      }
      g.lineTo(left ? 0 : s, s);
      g.closePath(); g.fill();
    };
    carveSide(true); carveSide(false);
    g.globalCompositeOperation = 'source-over';
  }, { repeat: false });
}

/** Whale-shark checkerboard of spots — in nature every individual's pattern is unique, like a fingerprint. */
export function whaleSharkTexture() {
  return canvasTex(512, (g, s) => {
    g.fillStyle = '#5d6d7a'; g.fillRect(0, 0, s, s);
    const r = mulberry32(4242);
    for (let i = 0; i < 1500; i++) {
      const x = r() * s, y = r() * s, rad = 2 + r() * 6;
      g.fillStyle = `rgba(235,242,240,${0.55 + r() * 0.4})`;
      g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(235,242,240,0.20)'; g.lineWidth = 1.5;
    for (let x = 0; x < s; x += 34) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s); g.stroke(); }
    for (let y = 0; y < s; y += 34) { g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
  });
}

/** Brain-coral labyrinth grooves. */
export function brainCoralTexture(base = '#b39b6d', groove = '#6e5a38') {
  return canvasTex(256, (g, s) => {
    g.fillStyle = base; g.fillRect(0, 0, s, s);
    g.strokeStyle = groove; g.lineWidth = 5; g.lineCap = 'round';
    const r = mulberry32(31);
    for (let i = 0; i < 42; i++) {
      let x = r() * s, y = r() * s, a = r() * Math.PI * 2;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 9; k++) { a += (r() - 0.5) * 1.7; x += Math.cos(a) * 16; y += Math.sin(a) * 16; g.lineTo(x, y); }
      g.stroke();
    }
  });
}

/** Sea-fan lattice (alpha). */
export function seaFanTexture() {
  return canvasTex(256, (g, s) => {
    g.clearRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,150,170,0.95)'; g.lineWidth = 2;
    const r = mulberry32(5);
    for (let i = -s; i < s * 2; i += 9) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + s * 0.4, s); g.stroke();
      g.beginPath(); g.moveTo(i + s, 0); g.lineTo(i + s * 0.6, s); g.stroke();
    }
    g.globalAlpha = 0.5;
    for (let i = 0; i < 400; i++) { g.fillStyle = '#ffd9e2'; g.fillRect(r() * s, r() * s, 2, 2); }
  }, { repeat: false });
}

/** Turtle shell scutes. */
export function turtleShellTexture() {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#6b5b33'; g.fillRect(0, 0, s, s);
    const r = mulberry32(19);
    for (let row = 0; row < 6; row++) for (let col = 0; col < 6; col++) {
      const x = col * 44 + (row % 2) * 22, y = row * 44;
      g.fillStyle = `rgb(${110 + r() * 50},${95 + r() * 40},${45 + r() * 30})`;
      g.beginPath();
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; const px = x + 22 + Math.cos(a) * 21, py = y + 22 + Math.sin(a) * 21; k ? g.lineTo(px, py) : g.moveTo(px, py); }
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(40,32,14,0.8)'; g.lineWidth = 3; g.stroke();
    }
  }, { repeat: false });
}

/** Soft radial sprite for particles / glows. */
export function glowSprite() {
  return canvasTex(64, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  }, { repeat: false, srgb: false });
}

// ── Shader injections ─────────────────────────────────────────────────────────

let _shaderUid = 0;

/** Animated caustic web (sunlight focused by wave crests overhead) added to a standard material. */
export function applyCaustics(material, strength = 0.5, scale = 0.055) {
  const uid = ++_shaderUid;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = material.userData.uTime = { value: 0 };
    shader.uniforms.uCausticStrength = { value: strength };
    shader.uniforms.uCausticScale = { value: scale };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosC;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 wpC = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wpC = instanceMatrix * wpC;
        #endif
        vWorldPosC = (modelMatrix * wpC).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorldPosC; uniform float uTime; uniform float uCausticStrength; uniform float uCausticScale;
        float causticWeb(vec2 uv, float t){
          vec2 p = mod(uv*6.28318, 6.28318) - 250.0;
          vec2 i = vec2(p); float c = 1.0; float inten = 0.005;
          for (int n = 0; n < 4; n++) {
            float tt = t * (1.0 - (3.5 / float(n+1)));
            i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
            c += 1.0/length(vec2(p.x/(sin(i.x+tt)/inten), p.y/(cos(i.y+tt)/inten)));
          }
          c /= 4.0; c = 1.17 - pow(c, 1.4);
          return pow(abs(c), 7.0);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float ca = causticWeb(vWorldPosC.xz * uCausticScale, uTime * 0.55);
        totalEmissiveRadiance += vec3(0.45, 0.85, 0.9) * ca * uCausticStrength;`);
  };
  material.customProgramCacheKey = () => 'caustics' + uid;
  return material;
}

/** Current-sway for kelp / seagrass blades: bend grows with height (uv.y). */
export function applySway(material, amplitude = 0.55, speed = 1.0) {
  const uid = ++_shaderUid;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    if (prev) prev(shader);
    shader.uniforms.uTime = material.userData.uTime = { value: 0 };
    shader.uniforms.uSwayAmp = { value: amplitude };
    shader.uniforms.uSwaySpeed = { value: speed };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uSwayAmp; uniform float uSwaySpeed;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 iPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 iPos = vec3(0.0);
        #endif
        float swayPhase = iPos.x * 0.35 + iPos.z * 0.45;
        float bendAmt = pow(uv.y, 1.6);
        float swayT = uTime * uSwaySpeed + swayPhase;
        transformed.x += (sin(swayT) * 0.7 + sin(swayT * 1.7) * 0.3) * uSwayAmp * bendAmt;
        transformed.z += (cos(swayT * 0.83) * 0.6) * uSwayAmp * bendAmt;
        transformed.y -= abs(sin(swayT)) * uSwayAmp * 0.18 * bendAmt;`);
  };
  material.customProgramCacheKey = () => 'sway' + uid;
  return material;
}

// ── Geometry builders ─────────────────────────────────────────────────────────

function xform(geo, px, py, pz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = geo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(px, py, pz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz));
  g.applyMatrix4(m);
  return g;
}

/** Recursively branching staghorn / finger coral. One merged geometry, instanced many times. */
export function branchingCoralGeometry({ seed = 1, depth = 4, baseLen = 0.85, spread = 0.55, taper = 0.72 } = {}) {
  const r = mulberry32(seed);
  const parts = [];
  function branch(pos, dir, len, rad, d) {
    const end = pos.clone().addScaledVector(dir, len);
    const mid = pos.clone().add(end).multiplyScalar(0.5);
    const seg = new THREE.CylinderGeometry(rad * taper, rad, len, 6, 1);
    seg.translate(0, len / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    seg.applyQuaternion(q); seg.translate(pos.x, pos.y, pos.z);
    parts.push(seg);
    const tip = new THREE.SphereGeometry(rad * taper * 1.05, 6, 5);
    tip.translate(end.x, end.y, end.z); parts.push(tip);
    if (d <= 0) return;
    const kids = d === depth ? 3 : (r() < 0.75 ? 2 : 3);
    for (let i = 0; i < kids; i++) {
      const nd = dir.clone();
      nd.x += (r() - 0.5) * 2 * spread; nd.z += (r() - 0.5) * 2 * spread;
      nd.y += (r() - 0.25) * 0.5;
      nd.normalize();
      branch(end.clone().addScaledVector(dir, -len * 0.12), nd, len * (0.62 + r() * 0.18), rad * taper, d - 1);
    }
    void mid;
  }
  branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3((r() - 0.5) * 0.2, 1, (r() - 0.5) * 0.2).normalize(), baseLen, 0.09, depth);
  return mergeGeometries(parts.map(p => p.toNonIndexed()));
}

/** Stacked plate / table Acropora coral. */
export function plateCoralGeometry(seed = 3) {
  const r = mulberry32(seed);
  const parts = [];
  const tiers = 3 + Math.floor(r() * 2);
  let y = 0.1, rad = 1.5 + r() * 0.7;
  for (let i = 0; i < tiers; i++) {
    const disc = new THREE.CylinderGeometry(rad, rad * 0.82, 0.09, 18, 1);
    disc.translate((r() - 0.5) * 0.5, y, (r() - 0.5) * 0.5);
    parts.push(disc);
    const rim = new THREE.TorusGeometry(rad * 0.98, 0.045, 6, 22);
    rim.rotateX(Math.PI / 2); rim.translate((r() - 0.5) * 0.5, y + 0.03, (r() - 0.5) * 0.5);
    parts.push(rim);
    y += 0.32 + r() * 0.18; rad *= 0.72;
  }
  const stem = new THREE.CylinderGeometry(0.22, 0.42, 0.5, 8); stem.translate(0, 0.22, 0);
  parts.push(stem);
  return mergeGeometries(parts.map(p => p.toNonIndexed()));
}

/** Brain coral: sphere displaced by ridged noise + maze texture. */
export function brainCoralGeometry(seed = 5) {
  const g = new THREE.SphereGeometry(1, 28, 20);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm(v.x * 2.4 + seed, v.y * 2.4 + v.z * 1.8, 3);
    const ridge = 1 + (Math.sin(n * 22) * 0.5 + Math.sin(n * 47) * 0.25) * 0.09;
    v.multiplyScalar(ridge);
    if (v.y < -0.25) v.y = -0.25 - (v.y + 0.25) * 0.3;
    pos.setXYZ(i, v.x, v.y * 0.72, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Tube sponge cluster. */
export function tubeSpongeGeometry(seed = 7) {
  const r = mulberry32(seed);
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const h = 0.5 + r() * 0.8, rad = 0.1 + r() * 0.09;
    const tube = new THREE.CylinderGeometry(rad * 0.8, rad, h, 9, 1, true);
    parts.push(xform(tube, (r() - 0.5) * 0.55, h / 2, (r() - 0.5) * 0.55, (r() - 0.5) * 0.35, 0, (r() - 0.5) * 0.35));
    const rim = new THREE.TorusGeometry(rad * 0.8, 0.025, 6, 12);
    rim.rotateX(Math.PI / 2);
    parts.push(xform(rim, (r() - 0.5) * 0.55, h, (r() - 0.5) * 0.55));
  }
  return mergeGeometries(parts.map(p => p.toNonIndexed()));
}

/** Anemone: squat column + crown of tapered tentacles (merged, instanced). */
export function anemoneGeometry(seed = 11) {
  const r = mulberry32(seed);
  const parts = [];
  const base = new THREE.SphereGeometry(0.42, 12, 9); base.scale(1, 0.55, 1); base.translate(0, 0.18, 0);
  parts.push(base);
  const tent = new THREE.ConeGeometry(0.055, 0.55, 5); tent.translate(0, 0.27, 0);
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * 0.3;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const tilt = 0.15 + rr * 1.1;
    parts.push(xform(tent, x, 0.34, z, Math.sin(a) * tilt, 0, -Math.cos(a) * tilt, 1, 0.7 + r() * 0.7, 1));
  }
  return mergeGeometries(parts.map(p => p.toNonIndexed()));
}

/** Kelp blade: tapered, gently rippled ribbon (uv.y = 0 base → 1 tip). */
export function kelpBladeGeometry(height = 9, width = 0.85) {
  const g = new THREE.PlaneGeometry(width, height, 1, 14);
  g.translate(0, height / 2, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), t = y / height;
    const taper = 1 - Math.pow(Math.abs(t - 0.45), 2) * 0.9;
    pos.setX(i, pos.getX(i) * taper + Math.sin(t * 9) * 0.08);
    pos.setZ(i, Math.sin(t * 7.2) * 0.16 * t);
  }
  g.computeVertexNormals();
  return g;
}

/** Seagrass blade. */
export function grassBladeGeometry() {
  const g = new THREE.PlaneGeometry(0.09, 1.25, 1, 4);
  g.translate(0, 0.62, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / 1.25;
    pos.setX(i, pos.getX(i) * (1 - t * 0.8));
    pos.setZ(i, t * t * 0.3);
  }
  g.computeVertexNormals();
  return g;
}

/** Small reef fish (forward = +Z) for the boid schools. */
export function reefFishGeometry() {
  const body = new THREE.SphereGeometry(0.5, 10, 8);
  body.scale(0.42, 0.62, 1.15);
  const tailShape = new THREE.ConeGeometry(0.34, 0.55, 2);
  tailShape.scale(0.08, 1, 1);
  const tail = xform(tailShape, 0, 0, -0.72, -Math.PI / 2, 0, 0);
  const dorsal = xform(new THREE.ConeGeometry(0.16, 0.34, 4), 0, 0.32, -0.05, 0.3, 0, 0, 0.25, 1, 1.4);
  return mergeGeometries([body.toNonIndexed(), tail.toNonIndexed(), dorsal.toNonIndexed()]);
}

/** Vertex colours: grey-blue back fading to white belly (sharks / whales). */
export function paintBelly(geometry, topColor, bottomColor, mixHeight = 0.25) {
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color(topColor), bot = new THREE.Color(bottomColor), tmp = new THREE.Color();
  const range = Math.max(0.0001, bb.max.y - bb.min.y);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - bb.min.y) / range;
    const m = smoothstep(0.5 - mixHeight, 0.5 + mixHeight, t);
    tmp.copy(bot).lerp(top, m);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Displace a geometry's vertices with fbm noise (rocks, arches). */
export function roughen(geometry, amount = 0.22, freq = 1.6, seed = 0) {
  const pos = geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm(v.x * freq + seed, v.y * freq + v.z * freq * 0.8 - seed, 3) - 0.5;
    const dir = v.clone().normalize();
    v.addScaledVector(dir, n * amount);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}
