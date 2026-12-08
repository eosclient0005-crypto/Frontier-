/* =============================================================================
   Headless scene preview.
   A tiny software rasterizer used to check composition without a GPU: it walks
   the real scene graph, projects triangles with the real camera, shades them
   with the same palette, applies the depth fog, and writes a PNG.

   This is a development tool — it is not part of the shipped level.

     node tools/preview.mjs [--mode cinematic|walk] [--t 0] [--out shot.png]
   ========================================================================== */

import * as THREE from 'three';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { buildTerrain, heightAt } from '../src/world/terrain.js';
import { Rocks } from '../src/world/rocks.js';
import { Flora } from '../src/world/flora.js';
import { Marine } from '../src/world/marine.js';
import { Detail } from '../src/world/detail.js';
import { OceanShell } from '../src/world/oceanShell.js';
import { CinematicRig } from '../src/core/input.js';
import { PAL } from '../src/core/palette.js';

const args = process.argv.slice(2);
const arg = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : d;
};
const W = parseInt(arg('w', '960'), 10);
const H = parseInt(arg('h', '600'), 10);
const MODE = arg('mode', 'cinematic');
const T = parseFloat(arg('t', '6'));
const OUT = arg('out', 'preview.png');
const YAW = parseFloat(arg('yaw', '0'));
const PITCH = parseFloat(arg('pitch', '0'));
const POS = arg('pos', null);
const TIME = parseFloat(arg('time', String(T)));

/* ------------------------------------------------------------------ png out */
function writePng(path, w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(path, png);
}
let CRC_TABLE = null;
function crc32(buf) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c;
    }
  }
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return c ^ -1;
}

/* ---------------------------------------------------------------- scene */
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, W / H, 0.1, 900);

console.time('build');
const terrain = buildTerrain();
scene.add(terrain);
const rocks = new Rocks(scene);
const flora = new Flora(scene);
const ocean = new OceanShell(scene);
const marine = new Marine(scene);
const detail = new Detail(scene);
console.timeEnd('build');

// settle the simulation a little so schools have structure
const cin = new CinematicRig(camera);
camera.position.set(0, 3.2, 40);
for (let i = 0; i < 240; i++) {
  const t = TIME - 240 * 0.016 + i * 0.016;
  marine.update(0.016, t, camera);
  flora.update(0.016, t, camera);
  detail.update(0.016, t, camera);
  rocks.update(0.016, t, camera);
  ocean.update(0.016, camera);
}

const LOOK = arg('look', null);
if (LOOK) {
  const p = POS ? POS.split(',').map(Number) : [0, 0, 34];
  camera.position.set(p[0], p[1] !== undefined && p[1] !== 0 ? p[1] : heightAt(p[0], p[2]) + 1.7, p[2]);
  camera.lookAt(new THREE.Vector3(...LOOK.split(',').map(Number)));
} else if (MODE === 'walk' || POS) {
  const p = POS ? POS.split(',').map(Number) : [0, 0, 34];
  camera.position.set(p[0], heightAt(p[0], p[2]) + 1.7, p[2]);
  camera.rotation.order = 'YXZ';
  camera.rotation.set(PITCH, YAW, 0);
} else {
  cin.t = Math.max(0, T - 2);
  for (let i = 0; i < 60; i++) cin.update(0.016);
}
camera.updateMatrixWorld(true);
camera.updateProjectionMatrix();

const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

/* --------------------------------------------------------------- buffers */
const color = new Float32Array(W * H * 3);
const depth = new Float32Array(W * H).fill(Infinity);

const SUN = new THREE.Vector3(-0.18, 1.0, 0.14).normalize();

// Background: the actual sea ceiling + dome, evaluated per pixel exactly as the
// shaders do. This is the part that has to read as "water overhead".
const PA = {
  waterLight: new THREE.Color(PAL.waterLight),
  waterMid: new THREE.Color(PAL.waterMid),
  waterDeep: new THREE.Color(PAL.waterDeep),
  haze: new THREE.Color(PAL.distanceHaze),
  abyss: new THREE.Color(PAL.fogAbyss),
  sun: new THREE.Vector3(-0.18, 1.0, 0.14).normalize(),
};
const SEA_Y = 74;
const CEIL_R = 330;

function hash12(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vn2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash12(xi, yi), b = hash12(xi + 1, yi), c = hash12(xi, yi + 1), d = hash12(xi + 1, yi + 1);
  return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
}
function fbm(x, y, oct = 4) {
  let a = 0.5, sum = 0, n = 0;
  for (let i = 0; i < oct; i++) { sum += a * vn2(x, y); n += a; x = x * 2.03 + 13.1; y = y * 2.03 + 7.7; a *= 0.5; }
  return sum / n;
}
function causticLayer(px, py, t) {
  const wx = fbm(px * 0.55 + t * 0.05, py * 0.55 + t * 0.05, 3) - 0.5;
  const wy = fbm(px * 0.55 - t * 0.04, py * 0.55 - t * 0.04, 3) - 0.5;
  px += wx * 2.3; py += wy * 2.3;
  const a = Math.sin(px * 1.7 + Math.sin(py * 1.31 + t * 0.9) * 1.4 + t * 0.7);
  const b = Math.sin(py * 1.7 + Math.sin(px * 1.53 - t * 0.8) * 1.4 - t * 0.6);
  return Math.pow(Math.max(0, 1 - Math.abs(a * b)), 4);
}
function caustics(x, z, t) {
  const px = x * 0.115, py = z * 0.115;
  const c1 = causticLayer(px + t * 0.06, py - t * 0.045, t * 0.9);
  const c2 = causticLayer(px * 1.63 - t * 0.09 + 4.7, py * 1.63 + t * 0.05 + 4.7, t * 1.37 + 2.1);
  const c3 = causticLayer(px * 0.47 + t * 0.03 + 11.3, py * 0.47 + t * 0.02 + 11.3, t * 0.62 + 5.3);
  return c1 * 0.75 + c2 * 0.42 + c3 * 0.55;
}

const tmpC = new THREE.Color();
function ceilingColor(wx, wz, t, camPos, out) {
  // mirrors CEIL_FRAG above, in world units
  const w1 = Math.sin(wx * 0.055 + wz * 0.021 + t * 0.42);
  const w2 = Math.sin(wz * 0.061 - wx * 0.017 - t * 0.33);
  const w3 = Math.sin((wx - wz) * 0.037 + t * 0.24);
  const wave = w1 * 0.45 + w2 * 0.35 + w3 * 0.32;
  const warpX = (w1 + w3) * 2.6, warpZ = (w2 - w3) * 2.6;

  // caustics(p) in glsl multiplies by 0.115 internally
  const F = 0.115;
  const c1 = caustics((wx + warpX) * 1.35 * F, (wz + warpZ) * 1.35 * F, t * 1.05);
  const c2 = caustics((wx - warpX * 1.4) * 3.10 * F + 37, (wz - warpZ * 1.4) * 3.10 * F + 37, t * 1.55 + 3.1);
  const c3 = caustics((wx + warpX * 0.4) * 0.42 * F - 11, (wz + warpZ * 0.4) * 0.42 * F - 11, t * 0.55 + 6.7);

  const depthTint = fbm(wx * 0.006 + t * 0.004, wz * 0.006, 3);
  let r = PA.waterMid.r * 0.42, g = PA.waterMid.g * 0.42, b = PA.waterMid.b * 0.42;
  const kd = depthTint;
  r += (PA.waterMid.r * 0.86 - r) * kd; g += (PA.waterMid.g * 0.86 - g) * kd; b += (PA.waterMid.b * 0.86 - b) * kd;
  const kb = Math.min(1, Math.max(0, 0.26 + wave * 0.20));
  r += (PA.waterLight.r * 0.52 - r) * kb; g += (PA.waterLight.g * 0.52 - g) * kb; b += (PA.waterLight.b * 0.52 - b) * kb;

  const l1 = Math.pow(c1, 2.4) * 1.55, l2 = Math.pow(c2, 3.0) * 0.70, l3 = Math.pow(c3, 1.9) * 0.62;
  r += 0.58 * l1 + 0.78 * l2 + 0.38 * l3;
  g += 0.96 * l1 + 1.00 * l2 + 0.88 * l3;
  b += 1.00 * l1 + 1.00 * l2 + 1.00 * l3;

  const sw = 0.90 + 0.20 * (wave * 0.5 + 0.5);
  r *= sw; g *= sw; b *= sw;

  const vx = camPos.x - wx, vy = camPos.y - SEA_Y, vz = camPos.z - wz;
  const vl = Math.hypot(vx, vy, vz) || 1;
  const ang = Math.pow(1 - Math.max(0, Math.min(1, vy / vl)), 2.6);
  const hr = PA.waterLight.r + (PA.haze.r - PA.waterLight.r) * 0.30;
  const hg = PA.waterLight.g + (PA.haze.g - PA.waterLight.g) * 0.30;
  const hb = PA.waterLight.b + (PA.haze.b - PA.waterLight.b) * 0.30;
  const gk = ang * 0.72;
  r += (hr - r) * gk; g += (hg - g) * gk; b += (hb - b) * gk;

  const dx = wx - camPos.x, dy = SEA_Y - camPos.y, dz = wz - camPos.z;
  const dl = Math.hypot(dx, dy, dz) || 1;
  const sd = Math.max(0, (dx * PA.sun.x + dy * PA.sun.y + dz * PA.sun.z) / dl);
  r += 0.92 * Math.pow(sd, 60) * 3.2 + 0.55 * Math.pow(sd, 12) * 0.55 + 0.30 * Math.pow(sd, 3) * 0.18;
  g += 1.00 * Math.pow(sd, 60) * 3.2 + 0.96 * Math.pow(sd, 12) * 0.55 + 0.72 * Math.pow(sd, 3) * 0.18;
  b += 1.00 * Math.pow(sd, 60) * 3.2 + 1.00 * Math.pow(sd, 12) * 0.55 + 0.86 * Math.pow(sd, 3) * 0.18;
  const sunPatch = Math.exp(-Math.pow(Math.hypot(wx + 16, wz - 12) / 105, 2));
  r += 0.30 * sunPatch * 0.22; g += 0.80 * sunPatch * 0.22; b += 0.92 * sunPatch * 0.22;

  const rr = Math.hypot(wx, wz);
  const rimFade = Math.min(1, Math.max(0, (rr - CEIL_R * 0.62) / (CEIL_R * 0.37)));
  const fr = PA.haze.r + (PA.waterLight.r - PA.haze.r) * 0.42;
  const fg = PA.haze.g + (PA.waterLight.g - PA.haze.g) * 0.42;
  const fb = PA.haze.b + (PA.waterLight.b - PA.haze.b) * 0.42;
  r += (fr - r) * rimFade * 0.9; g += (fg - g) * rimFade * 0.9; b += (fb - b) * rimFade * 0.9;
  out.r = r; out.g = g; out.b = b;
}

function domeColor(dir, t, out) {
  const up = dir.y;
  // low
  let lr = PA.abyss.r, lg = PA.abyss.g, lb = PA.abyss.b;
  const k1 = Math.min(1, Math.max(0, (up + 0.55) / 0.67));
  lr += (PA.haze.r - lr) * k1; lg += (PA.haze.g - lg) * k1; lb += (PA.haze.b - lb) * k1;
  const k2 = Math.min(1, Math.max(0, (up + 0.9) / 0.6)) * 0.55;
  lr += (PA.waterDeep.r - lr) * k2; lg += (PA.waterDeep.g - lg) * k2; lb += (PA.waterDeep.b - lb) * k2;
  // high
  let hr = PA.haze.r, hg = PA.haze.g, hb = PA.haze.b;
  const k3 = Math.min(1, Math.max(0, up / 0.55));
  hr += (PA.waterLight.r - hr) * k3; hg += (PA.waterLight.g - hg) * k3; hb += (PA.waterLight.b - hb) * k3;
  // blend
  const k4 = Math.min(1, Math.max(0, (up + 0.03) / 0.17));
  out.r = lr + (hr - lr) * k4; out.g = lg + (hg - lg) * k4; out.b = lb + (hb - lb) * k4;
  const band = Math.exp(-Math.pow((up - 0.02) * 12, 2)) * 0.35;
  out.r += (PA.haze.r - out.r) * band; out.g += (PA.haze.g - out.g) * band; out.b += (PA.haze.b - out.b) * band;
}

function background(camPos) {
  const dir = new THREE.Vector3();
  const cc = { r: 0, g: 0, b: 0 };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ndcX = (x + 0.5) / W * 2 - 1;
      const ndcY = 1 - (y + 0.5) / H * 2;
      dir.set(ndcX, ndcY, 0.5).unproject(camera).sub(camPos).normalize();
      const i = (y * W + x) * 3;

      // the dome always behind
      domeColor(dir, 0, cc);
      const dr = cc.r, dg = cc.g, db = cc.b;

      // does the ray hit the ceiling disc?
      let hit = false;
      let tHit = 0;
      if (dir.y > 0.0002) {
        tHit = (SEA_Y - camPos.y) / dir.y;
        const hx = camPos.x + dir.x * tHit;
        const hz = camPos.z + dir.z * tHit;
        if (Math.hypot(hx, hz) < CEIL_R) {
          hit = true;
          ceilingColor(hx, hz, 0, camPos, cc);
        }
      }
      if (hit) {
        color[i] = cc.r; color[i + 1] = cc.g; color[i + 2] = cc.b;
      } else {
        // beyond the rim: mix into the dome haze
        color[i] = dr; color[i + 1] = dg; color[i + 2] = db;
      }
    }
  }
}

const DEBUG = process.argv.includes('--debug');
const MESH_COLOR_RAW = (name) => {
  if (!name) return new THREE.Color(0x808080);
  if (name.startsWith('kelp')) return new THREE.Color(0x94883c);
  if (name.startsWith('seagrass')) return new THREE.Color(0x7d9a4a);
  if (name === 'seafans') return new THREE.Color(0xc2559f);
  if (name.startsWith('staghorn-pink')) return new THREE.Color(0xe85e9e);
  if (name.startsWith('staghorn-violet')) return new THREE.Color(0x9a63d8);
  if (name.startsWith('staghorn-coral')) return new THREE.Color(0xe8764a);
  if (name.startsWith('staghorn-teal')) return new THREE.Color(0x3fc9b0);
  if (name.startsWith('table-coral')) return new THREE.Color(0xa8845e);
  if (name.startsWith('brain-coral')) return new THREE.Color(0x9c8a63);
  if (name.startsWith('tube-sponge')) return new THREE.Color(0xd06a4a);
  if (name === 'sea-skin' || name === 'sea-ceiling' || name === 'backdrop') return null;
  if (name === 'seabed') return new THREE.Color(0xbfa87e);
  if (name.startsWith('pebbles')) return new THREE.Color(0x9a9081);
  if (name.startsWith('shells')) return new THREE.Color(0xe6dcc8);
  if (name === 'starfish') return new THREE.Color(0xd4552f);
  if (name === 'urchins') return new THREE.Color(0x2f1d3a);
  if (name === 'anemones') return new THREE.Color(0xff6fa8);
  if (name === 'drowned-gate') return new THREE.Color(0x9a8d7c);
  if (name === 'beam' || (name === '' && false)) return new THREE.Color(0x8ff6ff);
  if (name.startsWith('school')) return new THREE.Color(0xbfe6ea);
  if (name.startsWith('reef-fish')) return new THREE.Color(0xf0d24a);
  if (name.startsWith('shark')) return new THREE.Color(0x8093a0);
  if (name.startsWith('whale')) return new THREE.Color(0x5f7284);
  if (name.startsWith('manta')) return new THREE.Color(0x46586c);
  if (name.startsWith('eel')) return new THREE.Color(0x2a3a34);
  if (name === 'jellies') return new THREE.Color(0xff9ade);
  if (name === 'krill') return new THREE.Color(0xd8f6ff);
  if (name === 'boulders' || name.startsWith('rim') || name.startsWith('far') || name.startsWith('arch'))
    return new THREE.Color(0x8a7f70);
  return new THREE.Color(0x8a8a8a);
};
const seenNames = new Set();
const MESH_COLOR = (name) => {
  if (!DEBUG) return MESH_COLOR_RAW(name);
  if (!name) name = 'unnamed';
  const base = name.split('-')[0];
  if (!seenNames.has(base)) seenNames.add(base);
  const idx = [...seenNames].indexOf(base);
  const c = new THREE.Color();
  c.setHSL((idx * 0.137) % 1, 0.75, 0.55);
  return c;
};

/* ------------------------------------------------------------- rasterize */
const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
const n0 = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3();
const wpos = new THREE.Vector3(), worldN = new THREE.Vector3();
const instMat = new THREE.Matrix4();
const tmpColor = new THREE.Color();
const FOG_DENS = 0.0052;
const skyCol = new THREE.Color(PAL.waterMid);
const abyssCol = new THREE.Color(PAL.fogAbyss);
const sunCol = new THREE.Color(0xbdf6ff);
const waterCol = new THREE.Color(PAL.waterMid);

let triCount = 0;

function project(p, out) {
  // world -> clip
  out.copy(p).applyMatrix4(vp);
  return out;
}

const clip = new THREE.Vector4();
function emitTri(ax, ay, az, bx, by, bz, cx, cy, cz, wx, wy, wz, nx, ny, nz, baseColor, alpha, additive) {
  triCount++;
  const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
  const maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
  const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
  if (maxX < minX || maxY < minY) return;
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (Math.abs(area) < 1e-9) return;
  const inv = 1 / area;

  // ---- shading, mirroring the level's shadeSurface() ----
  const ndl = nx * SUN.x + ny * SUN.y + nz * SUN.z;
  const wrap = Math.pow(Math.max(0, (ndl + 0.42) / 1.42), 1.35);
  const upN = ny * 0.5 + 0.5;
  // mirror of the level's ambient: depth colour -> water colour, plus scatter
  const my = Math.min(1, Math.max(0, ny * 0.75 + 0.45));
  const ambR = 0.042 + (0.185 - 0.042) * my + 0.185 * 0.20;
  const ambG = 0.089 + (0.388 - 0.089) * my + 0.388 * 0.20;
  const ambB = 0.100 + (0.451 - 0.100) * my + 0.451 * 0.20;
  // caustic net on up-facing surfaces
  let ca = 0;
  if (ny > -0.15) {
    ca = caustics(wx * 0.9, wz * 0.9, 0.0) * Math.min(1, Math.max(0, (ny + 0.2) / 1.15));
  }
  const keyR = 0.72 * wrap * (1.05 + 1.9 * ca);
  const keyG = 0.95 * wrap * (1.05 + 1.9 * ca);
  const keyR2 = keyR, keyB = 1.0 * wrap * (1.05 + 1.9 * ca);
  tmpColor.setRGB(
    baseColor.r * (ambR + keyR2),
    baseColor.g * (ambG + keyG),
    baseColor.b * (ambB + keyB)
  );
  // wet sheen: a little sky reflection at grazing angles
  const fres = Math.pow(1 - Math.min(1, Math.abs(ny)), 4) * 0.16;
  tmpColor.r += PA.waterMid.r * fres;
  tmpColor.g += PA.waterMid.g * fres;
  tmpColor.b += PA.waterMid.b * fres;

  // ---- distance fog, height-tinted ----
  const dcx = wx - camera.position.x, dcy = wy - camera.position.y, dcz = wz - camera.position.z;
  const vdist = Math.hypot(dcx, dcy, dcz);
  let f = 1 - Math.exp(-Math.pow(vdist * FOG_DENS, 2));
  f = Math.min(f, 0.94);
  const depthK = Math.min(1, Math.max(0, -wy / 60));
  f = Math.min(0.96, f + depthK * 0.22 * Math.min(1, vdist / 120));
  const fogCol = abyssCol.clone().lerp(skyCol, THREE.MathUtils.clamp(wy / 70 + 0.35, 0, 1));
  const fr = fogCol.r, fg = fogCol.g, fb = fogCol.b;
  const outR = tmpColor.r + (fr - tmpColor.r) * f;
  const outG = tmpColor.g + (fg - tmpColor.g) * f;
  const outB = tmpColor.b + (fb - tmpColor.b) * f;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5;
      let w0 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) * inv;
      let w1 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) * inv;
      let w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * az + w1 * bz + w2 * cz;
      const di = y * W + x;
      if (z >= depth[di]) continue;
      const cr = outR, cg = outG, cb = outB;
      const ci = di * 3;
      if (additive) {
        color[ci] += cr * alpha; color[ci + 1] += cg * alpha; color[ci + 2] += cb * alpha;
      } else {
        color[ci] = cr; color[ci + 1] = cg; color[ci + 2] = cb;
        depth[di] = z;
      }
    }
  }
}

function drawGeometry(geo, color3, alpha = 1, additive = false, matrix = null) {
  const pos = geo.attributes.position;
  if (!pos) return;
  const nrm = geo.attributes.normal;
  const idx = geo.index;
  const count = idx ? idx.count : pos.count;
  const m = matrix;
  const A = new THREE.Vector4(), B = new THREE.Vector4(), C = new THREE.Vector4();
  for (let i = 0; i < count; i += 3) {
    const ia = idx ? idx.getX(i) : i;
    const ib = idx ? idx.getX(i + 1) : i + 1;
    const ic = idx ? idx.getX(i + 2) : i + 2;
    v0.fromBufferAttribute(pos, ia);
    v1.fromBufferAttribute(pos, ib);
    v2.fromBufferAttribute(pos, ic);
    if (m) { v0.applyMatrix4(m); v1.applyMatrix4(m); v2.applyMatrix4(m); }
    wpos.copy(v0).add(v1).add(v2).multiplyScalar(1 / 3);

    A.copy(v0).applyMatrix4(vp);
    B.copy(v1).applyMatrix4(vp);
    C.copy(v2).applyMatrix4(vp);
    if (A.w < 0.05 || B.w < 0.05 || C.w < 0.05) continue;
    const ax = (A.x / A.w * 0.5 + 0.5) * W, ay = (0.5 - A.y / A.w * 0.5) * H, az = A.z / A.w;
    const bx = (B.x / B.w * 0.5 + 0.5) * W, by = (0.5 - B.y / B.w * 0.5) * H, bz = B.z / B.w;
    const cx = (C.x / C.w * 0.5 + 0.5) * W, cy = (0.5 - C.y / C.w * 0.5) * H, cz = C.z / C.w;
    if (Math.max(ax, bx, cx) < 0 || Math.min(ax, bx, cx) > W) continue;
    if (Math.max(ay, by, cy) < 0 || Math.min(ay, by, cy) > H) continue;

    // face normal in world space
    if (nrm) {
      n0.fromBufferAttribute(nrm, ia); n1.fromBufferAttribute(nrm, ib); n2.fromBufferAttribute(nrm, ic);
      worldN.copy(n0).add(n1).add(n2).multiplyScalar(1 / 3);
      if (m) worldN.transformDirection(m);
      worldN.normalize();
    } else {
      worldN.set(0, 1, 0);
    }
    emitTri(ax, ay, az, bx, by, bz, cx, cy, cz, wpos.x, wpos.y, wpos.z,
      worldN.x, worldN.y, worldN.z, color3, alpha, additive);
  }
}

background(camera.position);

// collect renderables
const items = [];
scene.traverse((o) => {
  if (o.isMesh || o.isInstancedMesh || o.isPoints) items.push(o);
});
// draw opaque first, then additive glows
items.sort((a, b) => {
  const A = a.name === 'krill' ? 2 : a.name === 'jellies' ? 1 : 0;
  const B = b.name === 'krill' ? 2 : b.name === 'jellies' ? 1 : 0;
  return A - B;
});

const ONLY = arg('only', null);
const extraM = new THREE.Matrix4();
for (const o of items) {
  if (ONLY) {
    const nm = (o.name || '') + '|' + (o.parent?.name || '');
    if (!nm.includes(ONLY)) continue;
  }
  const base = MESH_COLOR(o.name || o.parent?.name || '');
  if (!base) continue;
  if (o.name === 'seabed') { base.setHex(0xb59d75); }
  if (!o.visible) continue;
  if (o.isPoints) {
    // points: splat tiny squares
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      v0.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      clip.copy(v0).applyMatrix4(vp);
      if (clip.w < 0.1) continue;
      const sx = (clip.x / clip.w * 0.5 + 0.5) * W;
      const sy = (0.5 - clip.y / clip.w * 0.5) * H;
      if (sx < 0 || sx >= W || sy < 0 || sy >= H) continue;
      const di = Math.floor(sy) * W + Math.floor(sx);
      const alpha = o.name === 'krill' ? 0.10 : 0.5;
      const ci = di * 3;
      color[ci] += base.r * alpha; color[ci + 1] += base.g * alpha; color[ci + 2] += base.b * alpha;
    }
    continue;
  }
  const mat0 = Array.isArray(o.material) ? o.material[0] : o.material;
  const isAdditive = (mat0 && mat0.transparent && mat0.blending === THREE.AdditiveBlending) || o.name === 'jellies';
  if (isAdditive && !o.name) continue;
  if (o.isInstancedMesh) {
    for (let k = 0; k < o.count; k++) {
      o.getMatrixAt(k, instMat);
      extraM.multiplyMatrices(o.matrixWorld, instMat);
      drawGeometry(o.geometry, base, isAdditive ? 0.10 : 1, isAdditive, extraM);
    }
  } else {
    drawGeometry(o.geometry, base, isAdditive ? 0.10 : 1, isAdditive, o.matrixWorld);
  }
}


/* ---------------------------------------------------------- additive rays */
// god rays are additive volumes; splat them over the composited image
import { SHAFTS } from '../src/world/levelData.js';
function drawRays(t) {
  const tmp = new THREE.Vector3();
  const clipP = new THREE.Vector4();
  SHAFTS.forEach((sh, si) => {
    const topY = SEA_Y + 2, bottomY = -64;
    const steps = 26;
    for (let k = 0; k < steps; k++) {
      const h = k / (steps - 1);                    // 1 at surface, 0 at floor
      const y = bottomY + (topY - bottomY) * h;
      explore: {
        // sample along the beam's cross-section and splat soft points
        const spread = sh.w * 0.5 * (1.0 + (1 - h) * 0.9);
        for (let j = 0; j < 7; j++) {
          const ox = (j / 6 - 0.5) * 2 * spread;
          const ox2 = ox + Math.sin(t * 0.21 + h * 1.8 + si * 9.0) * (1 - h) * 4.0;
          const world = new THREE.Vector3(sh.x + sh.tilt * 26 + ox2, y, sh.z);
          clipP.copy(world).applyMatrix4(vp);
          if (clipP.w < 1.0) break explore;
          const sx = Math.round((clipP.x / clipP.w * 0.5 + 0.5) * W);
          const sy = Math.round((0.5 - clipP.y / clipP.w * 0.5) * H);
          if (sx < 0 || sx >= W || sy < 0 || sy >= H) continue;
          const dist = world.distanceTo(camera.position);
          const camFade = Math.min(1, Math.max(0, (dist - 2) / 22));
          const across = Math.max(0, 1 - Math.abs(ox / spread) * 1.6);
          const vert = Math.pow(h, 1.3) * Math.min(1, h / 0.26) * Math.min(1, (1.02 - h) / 0.14);
          const a = across * vert * sh.power * camFade * Math.exp(-Math.pow(dist * 0.0034, 2)) * 0.016;
          // splat a small disc
          for (let dy = -5; dy <= 5; dy++) {
            for (let dx = -5; dx <= 5; dx++) {
              const px = sx + dx, py = sy + dy;
              if (px < 0 || px >= W || py < 0 || py >= H) continue;
              const fall = Math.max(0, 1 - Math.hypot(dx, dy) / 5.2) ** 2;
              const ii = (py * W + px) * 3;
              color[ii] += 0.70 * a * fall;
              color[ii + 1] += 1.00 * a * fall;
              color[ii + 2] += 1.00 * a * fall;
            }
          }
        }
      }
    }
  });
}
drawRays(0);


/* ---------------------------------------------------------------- bloom */
// mirror of the level's bright-pass + blur + additive composite
function applyBloom() {
  const tw = W >> 1, th = H >> 1;
  const bright = new Float32Array(tw * th * 3);
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const i = ((y * 2 + dy) * W + (x * 2 + dx)) * 3;
        r += color[i]; g += color[i + 1]; b += color[i + 2];
      }
      r /= 4; g /= 4; b /= 4;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const k = Math.max(0, Math.min(1, (lum - 0.72) / 0.35));
      const i = (y * tw + x) * 3;
      bright[i] = r * k; bright[i + 1] = g * k; bright[i + 2] = b * k;
    }
  }
  // three box-blur passes ≈ a wide gaussian
  let src = bright;
  for (let pass = 0; pass < 3; pass++) {
    const tmp = new Float32Array(src.length);
    const rad = 3 + pass * 3;
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let k = -rad; k <= rad; k += 2) {
        const xx = Math.min(tw - 1, Math.max(0, x + k));
        const i = (y * tw + xx) * 3;
        r += src[i]; g += src[i + 1]; b += src[i + 2]; n++;
      }
      const i = (y * tw + x) * 3;
      tmp[i] = r / n; tmp[i + 1] = g / n; tmp[i + 2] = b / n;
    }
    const tmp2 = new Float32Array(tmp.length);
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let k = -rad; k <= rad; k += 2) {
        const yy = Math.min(th - 1, Math.max(0, y + k));
        const i = (yy * tw + x) * 3;
        r += tmp[i]; g += tmp[i + 1]; b += tmp[i + 2]; n++;
      }
      const i = (y * tw + x) * 3;
      tmp2[i] = r / n; tmp2[i + 1] = g / n; tmp2[i + 2] = b / n;
    }
    src = tmp2;
  }
  // composite
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const bi = (Math.floor(y / 2) * tw + Math.floor(x / 2)) * 3;
      color[i] += src[bi] * 0.72 * 0.70;
      color[i + 1] += src[bi + 1] * 0.94 * 0.70;
      color[i + 2] += src[bi + 2] * 1.00 * 0.70;
      // vignette
      const cx = (x / W - 0.5) * 1.02, cy = (y / H - 0.5) * 1.18;
      const vig = 1 - Math.min(1, Math.pow(Math.hypot(cx, cy) * 1.8, 2.4)) * 0.45;
      color[i] *= vig; color[i + 1] *= vig; color[i + 2] *= vig;
    }
  }
}
applyBloom();

/* --------------------------------------------------------------- output */
const rgb = Buffer.alloc(W * H * 3);
for (let i = 0; i < W * H; i++) {
  for (let c = 0; c < 3; c++) {
    let v = color[i * 3 + c];
    // simple filmic curve + gamma
    v *= 0.92;
    v = (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14);
    v = Math.pow(THREE.MathUtils.clamp(v, 0, 1), 1 / 2.2);
    rgb[i * 3 + c] = Math.round(THREE.MathUtils.clamp(v, 0, 1) * 255);
  }
}
writePng(OUT, W, H, rgb);
if (DEBUG) console.log('legend:', [...seenNames].map((n,i)=>`${i}:${n}`).join('  '));
console.log(`wrote ${OUT}  (${W}x${H}, ${triCount} triangles, camera ${camera.position.toArray().map((n) => n.toFixed(1)).join(', ')})`);
