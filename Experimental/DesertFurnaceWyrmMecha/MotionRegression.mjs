// Motion-analysis harness for the Desert Furnace Wyrm: runs the REAL module headless
// and measures per-frame snapping, ground-crossing flicker, self-contact, path kinks.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

let seed = Number(process.env.SEED || 1) >>> 0;
Math.random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
const HTML_PATH = fileURLToPath(new URL("./DesertFurnaceWyrmMecha.html", import.meta.url));
const html = fs.readFileSync(HTML_PATH, "utf8");

const b64 = html.match(/<script id="three-b64" type="text\/plain">([\s\S]*?)<\/script>/)[1];
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "wyrm-test-"));
process.on("exit", () => fs.rmSync(tempDir, { recursive: true, force: true }));
const threePath = path.join(tempDir, "three.mjs");
fs.writeFileSync(threePath, Buffer.from(b64, "base64").toString("utf8"));
const THREE = await import(new URL(`file://${threePath}`).href);

function makeEl(id) {
  const t = {
    id, textContent: "", innerHTML: "", value: "0.56", hidden: false,
    style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() { return false; }, contains() { return false; } },
    addEventListener() {}, removeEventListener() {}, appendChild() {}, removeChild() {}, remove() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 1600, height: 900 }; },
    after() {}, focus() {}, click() {}, setAttribute() {}, getAttribute() { return null; },
  };
  return new Proxy(t, {
    get(tt, p) { return p in tt ? tt[p] : undefined; },
    set(tt, p, v) { tt[p] = v; return true; },
  });
}
function makeCanvas() {
  const ctxT = {
    canvas: null,
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => null,
    measureText: () => ({ width: 0 }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData() {},
  };
  const ctx = new Proxy(ctxT, {
    get(tt, p) {
      if (p in tt) return tt[p];
      if (typeof p === "symbol") return undefined;
      return () => {};
    },
    set(tt, p, v) { tt[p] = v; return true; },
  });
  return { width: 0, height: 0, style: {}, getContext: () => ctx, toDataURL: () => "", addEventListener() {} };
}
const elCache = new Map();
const documentStub = {
  getElementById(id) { if (!elCache.has(id)) elCache.set(id, makeEl(id)); return elCache.get(id); },
  createElement(tag) { return tag === "canvas" ? makeCanvas() : makeEl("dyn-" + tag); },
  querySelectorAll() { return []; },
  querySelector() { return null; },
  addEventListener() {}, removeEventListener() {},
  body: makeEl("body"), documentElement: makeEl("html"),
  currentScript: { after() {} }, hidden: false,
};
let rafCb = null;
const rafStub = (cb) => { rafCb = cb; return 0; };
const windowStub = {
  innerWidth: 1600, innerHeight: 900, devicePixelRatio: 1,
  addEventListener() {}, removeEventListener() {},
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  requestAnimationFrame: rafStub, cancelAnimationFrame() {},
  location: { href: "http://localhost:8091/", origin: "http://localhost:8091" },
};
class WebGLRendererStub {
  constructor() {
    this.domElement = makeCanvas();
    this.shadowMap = { enabled: true, autoUpdate: true, needsUpdate: false, type: 1 };
    this.info = { memory: { geometries: 0, textures: 0 }, render: { calls: 0, triangles: 0 } };
    this.capabilities = { maxAnisotropy: 4, maxTextureSize: 4096, precision: "highp" };
    this.outputColorSpace = "srgb"; this.toneMapping = 0; this.toneMappingExposure = 1;
    this.autoClear = true;
    this.xr = { enabled: false, addEventListener() {}, removeEventListener() {} };
    this.domElement.style = {};
  }
  setPixelRatio() {} setSize() {} setAnimationLoop() {} dispose() {}
  setRenderTarget() {} getRenderTarget() { return null; } readRenderTargetPixels() {}
  getContext() { return null; } forceContextLoss() {}
  render(scene) { if (scene && scene.updateMatrixWorld) scene.updateMatrixWorld(true); }
}

let code = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
code = code.replace(/^import .*$/gm, "");
code += `
;return { scene, camera, wyrm, simConfig, duneElevation, VERTEBRAE_COUNT,
  getTrail: () => ({ trailCount, trailArc, trailX, trailY, trailZ, trailS, trailNewest, trailIdxFromNewest }),
  getState: () => ({ aiModeState: wyrm.aiModeState, burrowPhase: wyrm.burrowPhase, burrowCooldown: wyrm.burrowCooldown, cruisePhase: wyrm.cruisePhase, phaseTimer: wyrm.phaseTimer, simTime }) };`;

const T = Object.assign({}, THREE);
T.WebGLRenderer = WebGLRendererStub;
T.PMREMGenerator = undefined;

const app = new Function("THREE", "document", "window", "requestAnimationFrame", code)(
  T, documentStub, windowStub, rafStub
);

// SPEED permits a high-FPS/slow-motion regression check as well as normal speed.
if (process.env.SPEED) app.simConfig.speed = Number(process.env.SPEED);
const N = app.VERTEBRAE_COUNT;
const wy = app.wyrm;
const prev = [];
for (let k = 0; k < N; k++) prev.push(wy.nodes[k].clone());
let prevCross = null;

const DT = 1 / 60;
let vt = performance.now();

const metrics = {
  maxSnap: 0, maxSnapK: -1, snapFrames: 0,
  maxCrossDelta: 0, crossFlickerFrames: 0, maxCrossCount: 0,
  minCollRatio: Infinity, minCollK: "-",
  maxKinkDeg: 0,
  underFrames: 0, crossingsTotal: 0,
};

function stepOnce() {
  vt += DT * 1000;
  const cb = rafCb; rafCb = null;
  if (!cb) return false;
  cb(vt);
  return true;
}

for (let i = 0; i < 120; i++) if (!stepOnce()) throw new Error("no raf");
// snapshot AFTER warmup so the first measured frame isn't warmup drift
for (let k = 0; k < N; k++) prev[k].copy(wy.nodes[k]);

const FRAMES = Number(process.env.FRAMES || 7200);
let minClearance = Infinity;
let burrowEntries = 0;
let prevBurrowPhase = "none";
let headTravel = 0;
const phaseDurations = {};
for (let f = 0; f < FRAMES; f++) {
  if (!stepOnce()) break;

  // 0) head clearance + burrow excursion tracking
  {
    const h = wy.nodes[0];
    const g = app.duneElevation(h.x, h.z);
    const clr = h.y - g;
    if (clr < minClearance) minClearance = clr;
    const bp = app.getState().burrowPhase;
    if (bp !== prevBurrowPhase) {
      if (bp === "dive") burrowEntries++;
      phaseDurations[`${prevBurrowPhase}->${bp}`] = (phaseDurations[`${prevBurrowPhase}->${bp}`] || 0) + 1;
      prevBurrowPhase = bp;
    }
  }

  // 1) per-node frame displacement (snap detector)
  let frameMax = 0, frameK = -1;
  for (let k = 0; k < N; k++) {
    const d = wy.nodes[k].distanceTo(prev[k]);
    if (k === 0) headTravel += d;
    if (d > frameMax) { frameMax = d; frameK = k; }
    prev[k].copy(wy.nodes[k]);
  }
  if (frameMax > 1.8) {
    metrics.snapFrames++;
    if (frameMax > metrics.maxSnap) { metrics.maxSnap = frameMax; metrics.maxSnapK = frameK; }
    if (frameMax > 50 && metrics.snapFrames <= 3) {
      const tr = app.getTrail();
      // arc distance behind head for frameK
      let arcB = 0;
      for (let k = 1; k <= frameK; k++) arcB += 0.56 * (wy.radii[k - 1] + wy.radii[k]) * app.simConfig.scaleGap;
      const target = tr.trailArc - arcB;
      const oldest = tr.trailIdxFromNewest(tr.trailCount - 1);
      const p = wy.nodes[frameK];
      console.log(`  [snap@f${f}] k=${frameK} moved ${frameMax.toFixed(1)}m | arcBehind=${arcB.toFixed(0)} target=${target.toFixed(0)} sOldest=${tr.trailS[oldest].toFixed(0)} sNewest=${tr.trailArc.toFixed(0)} count=${tr.trailCount}`);
      console.log(`     newPos=(${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}) prev=(${prev[frameK].x.toFixed(0)},${prev[frameK].y.toFixed(0)},${prev[frameK].z.toFixed(0)}) head=(${wy.nodes[0].x.toFixed(0)},${wy.nodes[0].y.toFixed(0)},${wy.nodes[0].z.toFixed(0)})`);
      const dHead = p.distanceTo(wy.nodes[0]);
      console.log(`     dist(node,head)=${dHead.toFixed(0)}m  (arc says ${arcB.toFixed(0)}m)`);
    }
  }

  // 2) ground crossings along body (index changes also include normal motion)
  const cross = [];
  let under = 0;
  for (let k = 0; k < N; k++) {
    const gy = app.duneElevation(wy.nodes[k].x, wy.nodes[k].z);
    if (wy.nodes[k].y < gy) under++;
    if (k > 0) {
      const g0 = app.duneElevation(wy.nodes[k - 1].x, wy.nodes[k - 1].z);
      const s0 = wy.nodes[k - 1].y < g0 ? -1 : 1;
      const s1 = wy.nodes[k].y < gy ? -1 : 1;
      if (s0 !== s1) cross.push(k);
    }
  }
  if (under > N * 0.02) metrics.underFrames++;
  metrics.maxCrossCount = Math.max(metrics.maxCrossCount, cross.length);
  metrics.crossingsTotal += cross.length;
  if (prevCross) {
    let delta = 0;
    const setA = new Set(prevCross), setB = new Set(cross);
    for (const k of setA) if (!setB.has(k)) delta++;
    for (const k of setB) if (!setA.has(k)) delta++;
    metrics.maxCrossDelta = Math.max(metrics.maxCrossDelta, delta);
    if (delta > 4) metrics.crossFlickerFrames++;
  }
  prevCross = cross;

  // 3) self-collision: non-adjacent node pairs closer than 1.16*(ri+rj)
  if ((f & 3) === 0) {
    for (let i = 0; i < N; i += 4) {
      for (let j = i + 24; j < N; j += 4) {
        const d = wy.nodes[i].distanceTo(wy.nodes[j]);
        const ratio = d / ((wy.radii[i] + wy.radii[j]) * 1.16);
        if (ratio < metrics.minCollRatio) { metrics.minCollRatio = ratio; metrics.minCollK = `${i}/${j}`; }
      }
    }
  }

  // 4) path kink: angle between consecutive trail segments (last 120 samples)
  const tr = app.getTrail();
  if (tr.trailCount > 130) {
    let maxAng = 0;
    for (let off = 4; off < 120; off++) {
      const a = tr.trailIdxFromNewest(off + 1), b = tr.trailIdxFromNewest(off), c = tr.trailIdxFromNewest(off - 1);
      const ax = tr.trailX[a], ay = tr.trailY[a], az = tr.trailZ[a];
      const bx = tr.trailX[b], by = tr.trailY[b], bz = tr.trailZ[b];
      const cx = tr.trailX[c], cy = tr.trailY[c], cz = tr.trailZ[c];
      const u = [bx - ax, by - ay, bz - az], v = [cx - bx, cy - by, cz - bz];
      const lu = Math.hypot(u[0], u[1], u[2]), lv = Math.hypot(v[0], v[1], v[2]);
      if (lu < 1e-6 || lv < 1e-6) continue;
      const dot = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv);
      const ang = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
      if (ang > maxAng) maxAng = ang;
    }
    if (maxAng > metrics.maxKinkDeg) metrics.maxKinkDeg = maxAng;
  }
}

console.log("=== MOTION METRICS (", FRAMES, "frames /", (FRAMES / 60).toFixed(0), "s ) ===");
console.log(`SNAP:      ${metrics.snapFrames} frames >1.8m | worst ${metrics.maxSnap.toFixed(2)}m at k=${metrics.maxSnapK}`);
console.log(`GROUND:    crossings avg ${(metrics.crossingsTotal / FRAMES).toFixed(1)} max ${metrics.maxCrossCount} | crossing index changes(>4) ${metrics.crossFlickerFrames} | worst delta ${metrics.maxCrossDelta} | buried frames ${metrics.underFrames}`);
console.log(`COLLISION: min non-adjacent ratio ${metrics.minCollRatio.toFixed(3)} (<1.0 = intersecting) at pair ${metrics.minCollK}`);
console.log(`TRAIL KINK: worst angle between successive path samples ${metrics.maxKinkDeg.toFixed(1)} deg`);
console.log(`HEAD TRAVEL: ${headTravel.toFixed(1)}m`);
console.log(`BURROW:    ${burrowEntries} excursions in ${(FRAMES/60).toFixed(0)}s | min head clearance ${minClearance.toFixed(1)}m | transitions ${JSON.stringify(phaseDurations)}`);
console.log("final state:", JSON.stringify(app.getState()));

// These are sampled regression checks, not a mathematical proof of collision freedom.
if (headTravel < FRAMES * 0.01 || metrics.snapFrames || metrics.minCollRatio < 1 || metrics.maxKinkDeg > 15 || (app.simConfig.speed >= 0.9 && (burrowEntries < 2 || (phaseDurations["erupt->none"] || 0) < 1))) {
  throw new Error("Wyrm motion regression detected");
}
