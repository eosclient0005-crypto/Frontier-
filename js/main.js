import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  WORLD, underwaterUniforms, terrainHeight,
  buildFloor, buildWaterCeiling, buildGodRays, buildRocks, buildSpires,
  buildKelp, buildSeagrass, buildCorals, buildSeafloorLife,
  buildBubbles, buildPlankton, buildBackdrop,
} from './world.js';
import { FishSchool, Sharks, Whales, ElectricEels, Mantas, Turtles, Jellyfish } from './creatures.js';

// =========================================================== renderer / scene
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b3543);
scene.fog = new THREE.FogExp2(0x0b3543, WORLD.fogDensity);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 1200);
camera.position.set(45, 15.5, 56);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 14, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.maxDistance = 220;
controls.minDistance = 3;
controls.maxPolarAngle = Math.PI * 0.94;
controls.autoRotateSpeed = 0.35;

// =========================================================== lights
const hemi = new THREE.HemisphereLight(0xa9ecf8, 0x243a30, 0.95);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2d5, 2.2);
sun.position.set(40, WORLD.waterY + 46, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -95;
sun.shadow.camera.right = 95;
sun.shadow.camera.top = 95;
sun.shadow.camera.bottom = -95;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 240;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun);

const fill = new THREE.DirectionalLight(0x4098bb, 0.55);
fill.position.set(-50, 26, -40);
scene.add(fill);

const underGlow = new THREE.PointLight(0x2fa9c4, 60, 140, 1.4);
underGlow.position.set(0, 18, 0);
scene.add(underGlow);

// =========================================================== world
const floor = buildFloor(scene);
const ceiling = buildWaterCeiling(scene);
const rays = buildGodRays(scene);
buildRocks(scene);
buildSpires(scene);
const kelp = buildKelp(scene);
const seagrass = buildSeagrass(scene);
const corals = buildCorals(scene);
buildSeafloorLife(scene);
const bubbles = buildBubbles(scene);
const plankton = buildPlankton(scene);
buildBackdrop(scene);

// =========================================================== creatures
const fish = new FishSchool(scene, 340);
const sharks = new Sharks(scene);
const whales = new Whales(scene);
const eels = new ElectricEels(scene);
const mantas = new Mantas(scene);
const turtles = new Turtles(scene);
const jellies = new Jellyfish(scene);

// =========================================================== post processing
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.72, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// =========================================================== zones (level design)
const ZONES = {
  overview: { pos: [45, 15.5, 56], look: [0, 14, 0], label: 'Overview — the inverted basin' },
  kelp: { pos: [-26, 13, 4], look: [-58, 17, -38], label: 'Kelp Forest — 22 m fronds under the surface' },
  reef: { pos: [22, 10, 42], look: [52, 9, 16], label: 'Coral Reef — staghorn, table & brain corals' },
  trench: { pos: [10, 24, 34], look: [-2, 7, -12], label: 'The Trench — the deep canyon cut' },
  grotto: { pos: [-14, 8, 40], look: [-16, 10, 62], label: 'Neon Grotto — glowing anemones' },
  lagoon: { pos: [34, 19, -2], look: [-4, 17, -26], label: 'Shark Lagoon — open water patrol' },
  highway: { pos: [2, 18, 74], look: [0, 26, 16], label: 'Whale Highway — along the ceiling' },
  eels: { pos: [-20, 8, 44], look: [-18, 8, 24], label: 'Electric Eels — discharge field' },
};
let tween = null;
function goToZone(key) {
  const z = ZONES[key];
  if (!z) return;
  tween = {
    t: 0,
    fromPos: camera.position.clone(),
    toPos: new THREE.Vector3(...z.pos),
    fromLook: controls.target.clone(),
    toLook: new THREE.Vector3(...z.look),
  };
  const el = document.getElementById('zone-label');
  if (el) el.textContent = z.label;
}

// =========================================================== UI
const $ = (id) => document.getElementById(id);
const state = { cinematic: false, paused: false, bloom: 0.55 };

const bind = (id, fn) => {
  const el = $(id);
  if (el) el.addEventListener('change', () => fn(el.checked));
};

bind('t-rays', v => { rays.group.visible = v; });
bind('t-caustics', v => { underwaterUniforms.uCausticStrength.value = v ? 1 : 0; });
bind('t-kelp', v => { kelp.inst.visible = v; seagrass.inst.visible = v; });
bind('t-bubbles', v => { bubbles.pts.visible = v; plankton.pts.visible = v; });
bind('t-fish', v => { fish.group.visible = v; });
bind('t-sharks', v => { sharks.group.visible = v; });
bind('t-whales', v => { whales.group.visible = v; });
bind('t-eels', v => { eels.group.visible = v; });
bind('t-jellies', v => { jellies.group.visible = v; });
bind('t-auto', v => { controls.autoRotate = v; });
bind('t-cine', v => { state.cinematic = v; });
bind('t-bloom', v => { bloom.enabled = v; });

function applySun(k) {
  const ang = k * Math.PI * 0.9 - Math.PI * 0.45;
  sun.position.set(Math.sin(ang) * 80, WORLD.waterY + 46, Math.cos(ang) * 50);
  sun.intensity = 1.1 + k * 2.6;
  ceiling.mat.uniforms.uSunDir.value.set(Math.sin(ang) * 0.45, 1.0, Math.cos(ang) * 0.35).normalize();
  const out = $('sun-val'); if (out) out.textContent = Math.round(k * 100) + '%';
}
const sunRange = $('sun-range');
if (sunRange) sunRange.addEventListener('input', (e) => applySun(parseFloat(e.target.value)));

const fogRange = $('fog-range');
if (fogRange) fogRange.addEventListener('input', (e) => {
  const k = parseFloat(e.target.value);
  scene.fog.density = k;
  const out = $('fog-val'); if (out) out.textContent = (k * 1000).toFixed(1) + '‰';
});

const bloomRange = $('bloom-range');
if (bloomRange) bloomRange.addEventListener('input', (e) => {
  bloom.strength = parseFloat(e.target.value);
  const out = $('bloom-val'); if (out) out.textContent = Math.round(bloom.strength * 100) + '%';
});

const resetCam = $('reset-cam');
if (resetCam) resetCam.addEventListener('click', () => goToZone('overview'));

document.querySelectorAll('[data-zone]').forEach(btn => {
  btn.addEventListener('click', () => goToZone(btn.dataset.zone));
});

$('panel-toggle')?.addEventListener('click', () => document.body.classList.toggle('panel-hidden'));

// =========================================================== fly mode
const keys = Object.create(null);
let flying = false;
let yaw = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
let pitch = -0.12;

function setMode(fly) {
  flying = fly;
  controls.enabled = !fly;
  const hint = $('fly-hint');
  if (hint) {
    hint.textContent = fly
      ? 'Fly — WASD move · Q/E down/up · Shift boost · drag to look'
      : 'Orbit — drag to look · scroll to zoom · press F to fly';
    hint.classList.toggle('active', fly);
  }
  const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  yaw = euler.y; pitch = euler.x;
}

addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyF') setMode(!flying);
  if (e.code === 'Space') { state.paused = !state.paused; e.preventDefault(); }
  const map = { Digit1: 'overview', Digit2: 'kelp', Digit3: 'reef', Digit4: 'trench', Digit5: 'grotto', Digit6: 'lagoon', Digit7: 'highway', Digit8: 'eels' };
  if (map[e.code]) goToZone(map[e.code]);
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!flying) return;
  let lx = e.clientX, ly = e.clientY;
  const move = (ev) => {
    yaw -= (ev.clientX - lx) * 0.0035;
    pitch = Math.max(-1.45, Math.min(1.45, pitch - (ev.clientY - ly) * 0.0035));
    lx = ev.clientX; ly = ev.clientY;
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
});

const fwd = new THREE.Vector3();
const right = new THREE.Vector3();
function flyUpdate(dt) {
  if (!flying) return;
  camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  const speed = (keys.ShiftLeft || keys.ShiftRight ? 34 : 13) * dt;
  fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
  right.set(1, 0, 0).applyQuaternion(camera.quaternion);
  if (keys.KeyW || keys.ArrowUp) camera.position.addScaledVector(fwd, speed);
  if (keys.KeyS || keys.ArrowDown) camera.position.addScaledVector(fwd, -speed);
  if (keys.KeyA || keys.ArrowLeft) camera.position.addScaledVector(right, -speed);
  if (keys.KeyD || keys.ArrowRight) camera.position.addScaledVector(right, speed);
  if (keys.KeyE) camera.position.y += speed;
  if (keys.KeyQ) camera.position.y -= speed;
  // stay between the sand and the water above
  const floorY = terrainHeight(camera.position.x, camera.position.z) + 1.2;
  camera.position.y = Math.max(floorY, Math.min(WORLD.waterY - 0.8, camera.position.y));
}

// =========================================================== loop
applySun(sunRange ? parseFloat(sunRange.value) : 0.5);

const clock = new THREE.Clock();
let time = 0;
const depthEl = $('depth-val');

function animate() {
  requestAnimationFrame(animate);
  const dtRaw = clock.getDelta();
  const dt = Math.min(dtRaw, 0.05);
  if (!state.paused) time += dt;

  underwaterUniforms.uTime.value = time;

  if (!state.paused) {
    if (fish.group.visible) fish.update(dt);
    if (sharks.group.visible) sharks.update(dt);
    if (whales.group.visible) whales.update(dt);
    if (eels.group.visible) eels.update(dt);
    if (mantas.group.visible) mantas.update(dt);
    if (turtles.group.visible) turtles.update(dt);
    if (jellies.group.visible) jellies.update(dt);
  }

  // camera tween between zones
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / 1.7);
    const k = tween.t * tween.t * (3 - 2 * tween.t);
    camera.position.lerpVectors(tween.fromPos, tween.toPos, k);
    controls.target.lerpVectors(tween.fromLook, tween.toLook, k);
    if (tween.t >= 1) tween = null;
  }

  if (state.cinematic && !tween) {
    const a = time * 0.045;
    camera.position.set(Math.cos(a) * 74, 16 + Math.sin(time * 0.11) * 7, Math.sin(a) * 74);
    controls.target.set(0, 14 + Math.sin(time * 0.07) * 3, 0);
    camera.lookAt(controls.target);
  } else {
    flyUpdate(dt);
    controls.update();
  }

  if (depthEl) depthEl.textContent = Math.max(0, WORLD.waterY - camera.position.y).toFixed(1) + ' m below surface';
  composer.render();

  // hide loader once we have rendered a few frames
  if (!animate.shown && time > 0.2) {
    animate.shown = true;
    document.getElementById('loader')?.classList.add('done');
  }
}

// pause until the first frame is drawn
setMode(false);
requestAnimationFrame(() => { clock.start(); animate(); });

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  bloom.setSize(innerWidth, innerHeight);
});
