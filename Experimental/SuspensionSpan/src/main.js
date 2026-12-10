// main.js — WebGPU Suspension Span viewer & multi-deck highway traffic experience.
// Uses Three.js WebGPURenderer (automatic WebGL2 fallback when WebGPU is absent),
// procedural double-deck suspension span generator, live multi-lane traffic,
// random road construction sites, and ramp + toggleable Upper/Lower deck switching.

import * as THREE from '../vendor/three.webgpu.js';
import { constructSpanTextures } from './SpanTextures.js';
import {
  SuspensionSpanArchitect,
  createSpanBlueprint,
  UPPER_DECK_Y,
  LOWER_DECK_Y,
} from './SpanGenerator.js';
import { BayEnvironment } from './BayEnvironment.js';
import { HighwayTraffic } from './HighwayTraffic.js';
import { PlayerCar } from './PlayerCar.js';

const canvasEl = document.getElementById('viewport');
const gpuTag = document.getElementById('backendTag');
const deckLabel = document.getElementById('deckLabel');
const speedLabel = document.getElementById('speedLabel');
const seedLabel = document.getElementById('seedLabel');
const workLabel = document.getElementById('workLabel');
const posLabel = document.getElementById('posLabel');
const telemetryEl = document.getElementById('telemetry');
const actionsEl = document.getElementById('actions');
const hintsEl = document.getElementById('hints');

// 1) Initialize WebGPU Renderer (falls back automatically to WebGL2 if GPU adapter missing)
const renderer = new THREE.WebGPURenderer({ canvas: canvasEl, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

await renderer.init();

const gpuDriverName =
  renderer.backend && renderer.backend.constructor && renderer.backend.constructor.name.includes('WebGPU')
    ? 'WEBGPU'
    : 'WEBGL2 FALLBACK';
gpuTag.textContent = gpuDriverName;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9fb8cc, 0.00042);

const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.35, 5800);

// 2) Coastal Late-Afternoon Sun & Ambient Lighting
const sunLight = new THREE.DirectionalLight(0xffeed8, 2.85);
sunLight.position.set(220, 210, -280);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -240;
sunLight.shadow.camera.right = 240;
sunLight.shadow.camera.top = 240;
sunLight.shadow.camera.bottom = -240;
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 900;
sunLight.shadow.bias = -0.00045;
scene.add(sunLight, sunLight.target);

const hemiLight = new THREE.HemisphereLight(0xa3c9e8, 0x2f3b44, 0.95);
scene.add(hemiLight);

// 3) Procedural World Lifecycle (Seed-Regenerable)
let currentSeed = 1047;
let textures = null;
let spanArchitect = null;
let bayEnv = null;
let traffic = null;
let player = null;

function rebuildProceduralWorld(newSeed, preserveDeck = 'upper') {
  if (spanArchitect) spanArchitect.dispose();
  if (bayEnv) bayEnv.dispose();
  if (traffic) traffic.dispose();
  if (player) player.dispose();

  currentSeed = newSeed;
  const blueprintPreview = createSpanBlueprint(currentSeed);
  textures = constructSpanTextures(currentSeed, blueprintPreview.theme.hex);

  spanArchitect = new SuspensionSpanArchitect(scene, textures, currentSeed);
  bayEnv = new BayEnvironment(scene, spanArchitect.blueprint);
  scene.background = bayEnv.skyTex;
  scene.environment = bayEnv.skyTex;

  traffic = new HighwayTraffic(scene, spanArchitect.blueprint, 114);
  player = new PlayerCar(scene, spanArchitect.blueprint);
  player.reset(preserveDeck);

  seedLabel.textContent = `${spanArchitect.blueprint.mainHalfSpan * 2}m · #${currentSeed}`;
  workLabel.textContent = `${spanArchitect.blueprint.workZones.length} active`;
}

rebuildProceduralWorld(currentSeed, 'upper');

// 4) Input & Camera Control
const keysDown = new Set();
let cameraPreset = 0; // 0 = Chase, 1 = Hood Bumper, 2 = Tower Aerial Orbit
let freeFlyEnabled = false;
let hudVisible = true;

let orbitYaw = 0;
let orbitPitch = 0.22;
let orbitDist = 9.8;
let dragging = false;
let lastMouseX = 0;
let lastMouseY = 0;

const freePos = new THREE.Vector3(24, 62, 720);
let freeYaw = 0.14;
let freePitch = -0.1;

function toggleDeckNow() {
  if (!player) return;
  player.toggleDeck();
}

function cycleCameraMode() {
  freeFlyEnabled = false;
  cameraPreset = (cameraPreset + 1) % 3;
}

function toggleFreeFly() {
  freeFlyEnabled = !freeFlyEnabled;
  if (freeFlyEnabled && player) {
    freePos.set(player.x + 14, player.y + 12, player.z + 24);
    freeYaw = 0.28;
    freePitch = -0.18;
  }
}

function toggleHudVisibility() {
  hudVisible = !hudVisible;
  telemetryEl.classList.toggle('hiddenHud', !hudVisible);
  actionsEl.classList.toggle('hiddenHud', !hudVisible);
  hintsEl.classList.toggle('hiddenHud', !hudVisible);
}

window.addEventListener('keydown', (ev) => {
  const code = ev.code;
  keysDown.add(code);
  if (code === 'KeyT') toggleDeckNow();
  if (code === 'KeyN') {
    const nextSeed = Math.floor(1000 + Math.random() * 8999);
    rebuildProceduralWorld(nextSeed, player ? player.deck : 'upper');
  }
  if (code === 'KeyC') cycleCameraMode();
  if (code === 'KeyV' || code === 'Tab') {
    ev.preventDefault();
    toggleFreeFly();
  }
  if (code === 'KeyR' && player) player.reset(player.deck);
  if (code === 'KeyH') toggleHudVisibility();
});

window.addEventListener('keyup', (ev) => {
  keysDown.delete(ev.code);
});

canvasEl.addEventListener('pointerdown', (ev) => {
  dragging = true;
  lastMouseX = ev.clientX;
  lastMouseY = ev.clientY;
});
window.addEventListener('pointerup', () => {
  dragging = false;
});
window.addEventListener('pointermove', (ev) => {
  if (!dragging) return;
  const dx = ev.clientX - lastMouseX;
  const dy = ev.clientY - lastMouseY;
  lastMouseX = ev.clientX;
  lastMouseY = ev.clientY;
  if (freeFlyEnabled) {
    freeYaw -= dx * 0.0042;
    freePitch = THREE.MathUtils.clamp(freePitch - dy * 0.0042, -1.35, 1.35);
  } else {
    orbitYaw -= dx * 0.0055;
    orbitPitch = THREE.MathUtils.clamp(orbitPitch + dy * 0.0045, -0.05, 0.85);
  }
});
canvasEl.addEventListener(
  'wheel',
  (ev) => {
    orbitDist = THREE.MathUtils.clamp(orbitDist + ev.deltaY * 0.012, 5.5, 42.0);
  },
  { passive: true }
);

document.getElementById('btnDeck').addEventListener('click', toggleDeckNow);
document.getElementById('btnSeed').addEventListener('click', () => {
  const nextSeed = Math.floor(1000 + Math.random() * 8999);
  rebuildProceduralWorld(nextSeed, player ? player.deck : 'upper');
});
document.getElementById('btnCam').addEventListener('click', cycleCameraMode);
document.getElementById('btnFly').addEventListener('click', toggleFreeFly);
document.getElementById('btnReset').addEventListener('click', () => {
  if (player) player.reset(player.deck);
});
document.getElementById('btnHud').addEventListener('click', toggleHudVisibility);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// 5) Camera Tracking & Main Simulation Loop
const camPosSmooth = new THREE.Vector3(6.5, UPPER_DECK_Y + 4.5, 980);
const camLookSmooth = new THREE.Vector3(6.5, UPPER_DECK_Y + 1.5, 930);
const freeEuler = new THREE.Euler(0, 0, 0, 'YXZ');

function updateCameraView(dt, time) {
  if (freeFlyEnabled) {
    const flyFast = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight') ? 135 : 48;
    const fwd = new THREE.Vector3(-Math.sin(freeYaw), 0, -Math.cos(freeYaw));
    const right = new THREE.Vector3(Math.cos(freeYaw), 0, -Math.sin(freeYaw));
    if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) freePos.addScaledVector(fwd, flyFast * dt);
    if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) freePos.addScaledVector(fwd, -flyFast * dt);
    if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) freePos.addScaledVector(right, flyFast * dt);
    if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) freePos.addScaledVector(right, -flyFast * dt);
    if (keysDown.has('KeyE')) freePos.y += flyFast * 0.7 * dt;
    if (keysDown.has('KeyQ')) freePos.y -= flyFast * 0.7 * dt;
    freePos.y = Math.max(2.5, freePos.y);

    camera.position.copy(freePos);
    freeEuler.set(freePitch, freeYaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(freeEuler);
    return;
  }

  // Gently recenter chase yaw behind moving car when not dragging mouse
  if (!dragging && Math.abs(player.speed) > 6 && cameraPreset === 0) {
    orbitYaw *= Math.exp(-1.5 * dt);
  }

  const boostFov = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight') ? 76 : 64;
  camera.fov += (boostFov - camera.fov) * Math.min(1, dt * 6);
  camera.updateProjectionMatrix();

  const carAngle = player.heading + orbitYaw;
  if (cameraPreset === 1) {
    // Low windshield / hood bumper cam for crisp traffic weaving
    const fwdX = -Math.sin(player.heading);
    const fwdZ = -Math.cos(player.heading);
    camera.position.set(player.x + fwdX * 0.7, player.y + 1.48, player.z + fwdZ * 0.7);
    camera.lookAt(player.x + fwdX * 36, player.y + 1.25, player.z + fwdZ * 36);
    return;
  }

  if (cameraPreset === 2) {
    // Sweeping elevated side-perspective showcasing towers, cables & double-deck traffic
    const camX = player.x + Math.sin(time * 0.12 + orbitYaw) * 44;
    const camY = player.y + 32;
    const camZ = player.z + 52;
    camPosSmooth.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, dt * 4));
    camLookSmooth.lerp(new THREE.Vector3(0, UPPER_DECK_Y - 2, player.z - 25), Math.min(1, dt * 5));
    camera.position.copy(camPosSmooth);
    camera.lookAt(camLookSmooth);
    return;
  }

  // Standard responsive Chase Cam (stays cleanly under Lower-Deck crossbeams!)
  const cosP = Math.cos(orbitPitch);
  const camBack = orbitDist * cosP;
  const maxCamOffsetH = player.deck === 'lower' && !player.rampActive ? 4.1 : orbitDist * Math.sin(orbitPitch) + 1.8;
  const desiredPos = new THREE.Vector3(
    player.x + Math.sin(carAngle) * camBack,
    player.y + Math.min(maxCamOffsetH, orbitDist * Math.sin(orbitPitch) + 1.8),
    player.z + Math.cos(carAngle) * camBack
  );
  const desiredLook = new THREE.Vector3(
    player.x - Math.sin(player.heading) * 14,
    player.y + (player.deck === 'lower' ? 1.55 : 1.75),
    player.z - Math.cos(player.heading) * 14
  );

  camPosSmooth.lerp(desiredPos, Math.min(1, dt * 10.5));
  camLookSmooth.lerp(desiredLook, Math.min(1, dt * 13.0));
  camera.position.copy(camPosSmooth);
  camera.lookAt(camLookSmooth);
}

let prevClockMs = performance.now();
let simTime = 0;

function tickLoop(nowMs) {
  requestAnimationFrame(tickLoop);
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - prevClockMs) / 1000));
  prevClockMs = nowMs;
  simTime += dt;

  const driveInput = freeFlyEnabled
    ? { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false }
    : {
        throttle: keysDown.has('KeyW') || keysDown.has('ArrowUp') ? 1 : 0,
        brake: keysDown.has('KeyS') || keysDown.has('ArrowDown') ? 1 : 0,
        steer:
          (keysDown.has('KeyA') || keysDown.has('ArrowLeft') ? 1 : 0) -
          (keysDown.has('KeyD') || keysDown.has('ArrowRight') ? 1 : 0),
        handbrake: keysDown.has('Space'),
        boost: keysDown.has('ShiftLeft') || keysDown.has('ShiftRight'),
      };

  traffic.update(dt, simTime, player);
  player.update(dt, driveInput, traffic);
  bayEnv.update(dt);
  updateCameraView(dt, simTime);
  spanArchitect.updateAtmosphereDynamics(simTime, camera.position.z);

  // Track directional sun shadow frustum near viewer along the 2.3 km span
  const shadowFocusZ = THREE.MathUtils.clamp(camera.position.z - 40, -1020, 1020);
  sunLight.position.set(220, 210, shadowFocusZ - 260);
  sunLight.target.position.set(0, LOWER_DECK_Y, shadowFocusZ);

  // Refresh sleek corner telemetry HUD
  if (hudVisible) {
    const deckElevText = player.rampActive
      ? 'INTER-DECK RAMP'
      : player.deck === 'upper'
      ? `UPPER DECK (${UPPER_DECK_Y.toFixed(0)}m)`
      : `LOWER DECK (${LOWER_DECK_Y.toFixed(1)}m)`;
    deckLabel.textContent = deckElevText;
    speedLabel.textContent = `${Math.round(Math.abs(player.speed) * 3.6)} km/h`;
    posLabel.textContent = `${player.z >= 0 ? '+' : ''}${Math.round(player.z)} m`;
  }

  renderer.render(scene, camera);
}

requestAnimationFrame(tickLoop);
