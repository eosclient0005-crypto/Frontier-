/* =============================================================================
   ABYSSAL HOLLOW
   An inverted ocean. The basin is dry; the sea hangs above it as a ceiling of
   light, and marine life goes on as if nothing were wrong.

   Entry point: builds the world, drives the camera rigs, then hands off to a
   cinematic tour the player can step into at any moment.
   ========================================================================== */

import * as THREE from 'three';
import { OceanShell } from './world/oceanShell.js';
import { buildTerrain, heightAt } from './world/terrain.js';
import { Rocks } from './world/rocks.js';
import { Flora } from './world/flora.js';
import { Marine } from './world/marine.js';
import { Detail } from './world/detail.js';
import { Post } from './fx/post.js';
import { Input, CinematicRig, WalkRig } from './core/input.js';
import { LANDMARKS } from './world/levelData.js';

const canvas = document.getElementById('scene');
const loadStatus = document.getElementById('loadStatus');
const bar = document.querySelector('.bar i');
const loader = document.getElementById('loader');
const hud = document.getElementById('hud');
const errorBox = document.getElementById('error');

let progress = 0;
function step(label, frac) {
  progress = Math.max(progress, frac);
  bar.style.width = `${Math.round(progress * 100)}%`;
  if (label) loadStatus.textContent = label;
  // yield to the browser so the loader actually paints between heavy steps
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
}

function fail(err) {
  console.error(err);
  errorBox.hidden = false;
  errorBox.textContent =
    'ABYSSAL HOLLOW could not start.\n\n' +
    (err?.message ?? String(err)) +
    '\n\nThis level needs WebGL2. Try a recent Chrome, Edge, Firefox or Safari.\n' +
    (err?.stack ? '\n' + err.stack.split('\n').slice(0, 6).join('\n') : '');
}

async function boot() {
  // ---------------------------------------------------------------- renderer
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    alpha: false,
    stencil: false,
  });
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL2 is required.');

  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x04121f, 1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the post pass gamma-corrects
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 900);
  camera.position.set(0, 3.2, 40);

  // ------------------------------------------------------------------ world
  await step('carving the seabed…', 0.08);
  const terrain = buildTerrain();
  scene.add(terrain);

  await step('raising the cavern walls…', 0.26);
  const rocks = new Rocks(scene);

  await step('sowing kelp and coral…', 0.46);
  const flora = new Flora(scene);

  await step('scattering shell and stone…', 0.56);
  const detail = new Detail(scene);

  await step('filling the water above…', 0.62);
  const ocean = new OceanShell(scene);

  await step('waking the leviathans…', 0.78);
  const marine = new Marine(scene);

  await step('flooding the lens with light…', 0.9);
  const post = new Post(renderer, scene, camera);

  // ------------------------------------------------------------- interaction
  const input = new Input(canvas);
  const cinematic = new CinematicRig(camera);
  const walker = new WalkRig(camera, input);
  let mode = 'cinematic';
  let godRays = true;
  const clock = new THREE.Clock();

  function setMode(next) {
    mode = next;
    if (mode === 'walk') {
      walker.switchTo(camera.position);
      walker.yaw = Math.atan2(-camera.position.x, -camera.position.z);
      walker.pitch = -0.02;
      input.wantLock = true;
      canvas.requestPointerLock?.();
      hud.classList.add('walking');
      document.getElementById('modeTag').textContent = 'WALKING';
      document.getElementById('clickHint').classList.add('show');
    } else {
      document.exitPointerLock?.();
      input.wantLock = false;
      hud.classList.remove('walking');
      document.getElementById('modeTag').textContent = 'CINEMATIC';
      document.getElementById('clickHint').classList.remove('show');
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyF') setMode(mode === 'walk' ? 'cinematic' : 'walk');
    if (e.code === 'KeyH') hud.classList.toggle('hidden');
    if (e.code === 'KeyG') {
      godRays = !godRays;
      for (const r of ocean.rays) r.mesh.visible = godRays;
    }
    if (e.code === 'Escape' && mode === 'walk') setMode('cinematic');
  });

  // ----------------------------------------------------------------- compass
  const ring = document.getElementById('compassRing');
  for (let i = 0; i < 24; i++) {
    const t = document.createElement('i');
    t.className = 'tick' + (i % 6 === 0 ? ' major' : '');
    t.style.transform = `translate(-50%, 0) rotate(${i * 15}deg) translateY(38px)`;
    ring.appendChild(t);
  }
  const needle = document.createElement('i');
  needle.className = 'needle';
  ring.appendChild(needle);
  const compassRead = document.getElementById('compassRead');

  // -------------------------------------------------------------- discovery
  const discovery = document.getElementById('discovery');
  const dName = document.getElementById('dName');
  const found = new Set();
  let discoveryTimer = 0;
  function discover(lm) {
    if (found.has(lm.id)) return;
    found.add(lm.id);
    dName.textContent = lm.label;
    discovery.classList.add('show');
    discoveryTimer = 4.2;
  }

  // -------------------------------------------------------------- read-outs
  const rDepth = document.getElementById('rDepth');
  const rPressure = document.getElementById('rPressure');
  const rO2 = document.getElementById('rO2');
  const rLight = document.getElementById('rLight');
  let hudAccum = 0;

  // ---------------------------------------------------------------- resizing
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    post.setSize(w, h, Math.min(window.devicePixelRatio || 1, 1.75));
  }
  window.addEventListener('resize', resize);
  resize();

  await step('ready', 1);
  await new Promise((r) => setTimeout(r, 420));
  loader.classList.add('gone');
  hud.classList.add('on');
  hud.classList.remove('hidden');

  // ------------------------------------------------------------------- loop
  let t = 0;
  let frame = 0;
  // adaptive quality: if the frame budget slips, drop the offscreen resolution
  let slowFrames = 0;
  let quality = 1.0;
  function adaptQuality(dt) {
    if (frame < 90) return;
    slowFrames = dt > 0.026 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames > 45 && quality > 0.6) {
      quality -= 0.2;
      post.setResolutionScale(quality);
      slowFrames = 0;
    }
  }
  const sunDir = new THREE.Vector3(-0.18, 1.0, 0.14).normalize();

  function tick() {
    const dt = Math.min(clock.getDelta(), 0.06);
    t += dt;
    frame++;

    if (mode === 'walk') walker.update(dt);
    else cinematic.update(dt);

    // keep the camera inside the basin and above the ground
    const cp = camera.position;
    const ground = heightAt(cp.x, cp.z) + 1.15;
    if (cp.y < ground) cp.y = ground;
    const rad = Math.hypot(cp.x, cp.z);
    if (rad > 158) {
      const s = 158 / rad;
      cp.x *= s;
      cp.z *= s;
    }
    if (cp.y > 58) cp.y = 58;

    ocean.update(dt, camera);
    flora.update(dt, t, camera);
    detail.update(dt, t, camera);
    rocks.update(dt, t, camera);
    marine.update(dt, t, camera);

    // terrain shimmer
    const tm = terrain.userData.material;
    tm.uniforms.uTime.value = t;
    tm.uniforms.uCamPos.value.copy(cp);

    // ------------------------------------------------------------- hud ----
    hudAccum += dt;
    if (hudAccum > 0.1) {
      hudAccum = 0;
      const depthM = 1280 + Math.max(0, (62 - cp.y)) * 4.4;
      rDepth.textContent = `${depthM.toFixed(0)} m`;
      rPressure.textContent = `${(depthM / 10 + 1.013).toFixed(1)} atm`;
      rO2.textContent = `${(92 + Math.sin(t * 0.3) * 4).toFixed(0)}%`;
      const lum = THREE.MathUtils.clamp(40 + (cp.y + 4) * 0.9 + Math.sin(t * 0.7) * 6, 6, 99);
      rLight.textContent = `${lum.toFixed(0)} lx`;

      // compass points toward the Drowned Gate by default
      const target = LANDMARKS[0];
      const ang = Math.atan2(target.x - cp.x, target.z - cp.z);
      needle.style.transform = `translate(-50%,-100%) rotate(${(ang * 180) / Math.PI}deg)`;
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const idx = ((Math.round(((ang * 180) / Math.PI + 360) % 360 / 45)) % 8 + 8) % 8;
      compassRead.textContent = dirs[idx];

      // discovery checks
      for (const lm of LANDMARKS) {
        const d = Math.hypot(cp.x - lm.x, cp.z - lm.z);
        if (d < (lm.id === 'spawn' ? 14 : 30)) discover(lm);
      }
    }
    if (discoveryTimer > 0) {
      discoveryTimer -= dt;
      if (discoveryTimer <= 0) discovery.classList.remove('show');
    }

    post.render(dt);
    adaptQuality(dt);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // expose for debugging / screenshots
  window.__level = { scene, camera, renderer, ocean, flora, marine, rocks, terrain, detail, setMode, post };
}

boot().catch(fail);
