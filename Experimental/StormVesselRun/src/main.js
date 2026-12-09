// main.js — Storm Vessel Run bootstrap: giant container ship racing/investigation demo
// with Gerstner stormy ocean, crashing over-deck rogue waves, sliding/falling deck cargo,
// 4x4 rescue truck, and switchable WASD Free Investigation Camera (zero UI overlay).

import * as THREE from 'three';
import { constructMaritimeTextures, buildStormEnvironmentTexture } from './MaritimeTextures.js';
import { OceanSurface, evaluateVesselBuoyancy, evaluateOceanHeight } from './OceanShader.js';
import { CargoVesselWorld } from './CargoVesselWorld.js';
import { DeckCargoSimulation } from './DeckCargoSimulation.js';
import { StormAtmosphere } from './StormAtmosphere.js';
import { ShipVehicle } from './ShipVehicle.js';

const viewport = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b141a);
scene.fog = new THREE.FogExp2(0x16222a, 0.00145);
scene.environment = buildStormEnvironmentTexture(renderer);
scene.environmentIntensity = 1.15;

const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.15, 2600);

// Storm lighting rig: cool moonlight key casting crisp shadows + ocean/sky hemisphere bounce
const stormKeyLight = new THREE.DirectionalLight(0x88b2cc, 1.38);
stormKeyLight.position.set(-75, 115, -60);
stormKeyLight.castShadow = true;
stormKeyLight.shadow.mapSize.set(2048, 2048);
stormKeyLight.shadow.camera.left = -140;
stormKeyLight.shadow.camera.right = 140;
stormKeyLight.shadow.camera.top = 140;
stormKeyLight.shadow.camera.bottom = -140;
stormKeyLight.shadow.camera.near = 10;
stormKeyLight.shadow.camera.far = 360;
stormKeyLight.shadow.bias = -0.0005;
scene.add(stormKeyLight, stormKeyLight.target);

const skyBounce = new THREE.HemisphereLight(0x618396, 0x102026, 0.95);
scene.add(skyBounce);

// World modules
const textures = constructMaritimeTextures();
const ocean = new OceanSurface(scene);
const vesselWorld = new CargoVesselWorld(scene, textures);
const atmosphere = new StormAtmosphere(scene);

const effectCallbacks = {
  spawnSplash: (wx, wy, wz, scale, count) => atmosphere.spawnSplash(wx, wy, wz, scale, count),
  triggerOceanRing: (wx, wz, strength) => ocean.triggerSplashRing(wx, wz, strength),
  spawnSprayParticle: (wx, wy, wz, vx, vy, vz, life, r, g, b) =>
    atmosphere.spawnParticle(wx, wy, wz, vx, vy, vz, life, r, g, b),
  playImpactSound: (mass, vel) => atmosphere.audio.playImpact(mass, vel),
};

const cargoSim = new DeckCargoSimulation(scene, vesselWorld, textures, effectCallbacks);
const truck = new ShipVehicle(scene, vesselWorld, effectCallbacks);

// ── Input & Dual Mode (Vehicle Drive <-> WASD Investigation Camera) ──────────
const keys = {};
let freeCameraActive = false;
let cameraPreset = 0; // 0: chase, 1: hood, 2: wide cinematic
let chaseOrbitYaw = 0;
let chaseOrbitPitch = 0.16;
let chaseDist = 11.5;

const freeCamPos = new THREE.Vector3(0, 22, 102);
let freeYaw = 0;
let freePitch = -0.14;
let draggingPointer = false;
let prevPointerX = 0;
let prevPointerY = 0;

function toggleFreeCamera() {
  freeCameraActive = !freeCameraActive;
  if (freeCameraActive) {
    freeCamPos.copy(camera.position);
    const lookVec = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    freeYaw = Math.atan2(-lookVec.x, -lookVec.z);
    freePitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(lookVec.y, -0.98, 0.98)), -1.45, 1.45);
  } else if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock();
  }
}

window.addEventListener('keydown', (e) => {
  atmosphere.audio.unlock();
  keys[e.code] = true;
  if (e.code === 'KeyF' || e.code === 'Tab' || e.code === 'KeyV') {
    e.preventDefault();
    toggleFreeCamera();
  }
  if (e.code === 'KeyC' && !freeCameraActive) {
    cameraPreset = (cameraPreset + 1) % 3;
  }
  if (e.code === 'KeyR') {
    truck.reset();
    chaseOrbitYaw = 0;
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

renderer.domElement.addEventListener('mousedown', (e) => {
  atmosphere.audio.unlock();
  draggingPointer = true;
  prevPointerX = e.clientX;
  prevPointerY = e.clientY;
  if (freeCameraActive && e.button === 0 && document.pointerLockElement !== renderer.domElement) {
    renderer.domElement.requestPointerLock?.();
  }
});

window.addEventListener('mouseup', () => {
  draggingPointer = false;
});

window.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === renderer.domElement) {
    const dx = e.movementX || 0;
    const dy = e.movementY || 0;
    if (freeCameraActive) {
      freeYaw -= dx * 0.0024;
      freePitch = THREE.MathUtils.clamp(freePitch - dy * 0.0024, -1.45, 1.45);
    } else {
      chaseOrbitYaw -= dx * 0.003;
      chaseOrbitPitch = THREE.MathUtils.clamp(chaseOrbitPitch + dy * 0.0025, -0.15, 1.05);
    }
    return;
  }
  if (!draggingPointer) return;
  const dx = e.clientX - prevPointerX;
  const dy = e.clientY - prevPointerY;
  prevPointerX = e.clientX;
  prevPointerY = e.clientY;
  if (freeCameraActive) {
    freeYaw -= dx * 0.004;
    freePitch = THREE.MathUtils.clamp(freePitch - dy * 0.004, -1.45, 1.45);
  } else {
    chaseOrbitYaw -= dx * 0.005;
    chaseOrbitPitch = THREE.MathUtils.clamp(chaseOrbitPitch + dy * 0.004, -0.15, 1.05);
  }
});

window.addEventListener(
  'wheel',
  (e) => {
    chaseDist = THREE.MathUtils.clamp(chaseDist + e.deltaY * 0.012, 5.5, 42.0);
  },
  { passive: true }
);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function readDriveInput() {
  if (freeCameraActive) {
    return { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
  }
  return {
    throttle: keys.KeyW || keys.ArrowUp ? 1 : 0,
    brake: keys.KeyS || keys.ArrowDown ? 1 : 0,
    steer: (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0),
    handbrake: Boolean(keys.Space),
    boost: Boolean(keys.ShiftLeft || keys.ShiftRight),
  };
}

// ── Rogue Wave & Deck Wash Event Scheduler ───────────────────────────────────
const rogueWave = {
  active: false,
  dirX: 1,
  worldX: -90,
  worldZ: 0,
  localZ: 0,
  widthX: 34,
  widthZ: 46,
  amplitude: 0,
  timer: 3.6, // First giant rogue wave crashes early for immediate drama
  elapsed: 0,
};

const washEvent = {
  active: false,
  dirX: 1,
  localZ: 0,
  progress: 0,
};

function stepRogueWaveCycle(dt, buoyancy) {
  if (!rogueWave.active && !washEvent.active) {
    rogueWave.timer -= dt;
    if (rogueWave.timer <= 0) {
      rogueWave.active = true;
      rogueWave.elapsed = 0;
      rogueWave.dirX = Math.random() < 0.5 ? 1 : -1;
      rogueWave.localZ = (Math.random() - 0.5) * 95;
      rogueWave.worldZ = rogueWave.localZ;
      rogueWave.worldX = -rogueWave.dirX * 82.0;
      rogueWave.amplitude = 0;
    }
    return;
  }

  if (rogueWave.active) {
    rogueWave.elapsed += dt;
    const approachDur = 2.4;
    const t = Math.min(1, rogueWave.elapsed / approachDur);
    rogueWave.worldX = THREE.MathUtils.lerp(-rogueWave.dirX * 82.0, -rogueWave.dirX * 19.0, t);
    rogueWave.amplitude = Math.sin(t * Math.PI * 0.72) * 14.2;

    if (rogueWave.elapsed >= approachDur && !washEvent.active) {
      washEvent.active = true;
      washEvent.dirX = rogueWave.dirX;
      washEvent.localZ = rogueWave.localZ;
      washEvent.progress = 0;
      atmosphere.audio.playImpact(6.0, 12.0);
    }

    if (rogueWave.elapsed >= approachDur + 1.1) {
      rogueWave.active = false;
      rogueWave.amplitude = 0;
    }
  }

  if (washEvent.active) {
    washEvent.progress += dt * 0.42;
    if (washEvent.progress < 0.72) {
      vesselWorld.vesselGroup.updateMatrixWorld();
      atmosphere.spawnDeckWaveSpray(
        vesselWorld.vesselGroup.matrixWorld,
        washEvent.dirX,
        washEvent.localZ,
        washEvent.progress
      );
    }
    if (washEvent.progress >= 1.0) {
      washEvent.active = false;
      washEvent.progress = 0;
      rogueWave.timer = 5.5 + Math.random() * 4.5;
    }
  }

  // Natural bow-plunge sea spray when the flared bow dips into swells
  if (buoyancy.pitch < -0.045 && Math.random() < 0.6) {
    vesselWorld.vesselGroup.updateMatrixWorld();
    const bowWorld = new THREE.Vector3((Math.random() - 0.5) * 14, 11.8, -124).applyMatrix4(
      vesselWorld.vesselGroup.matrixWorld
    );
    const seaBow = evaluateOceanHeight(bowWorld.x, bowWorld.z, simTime, rogueWave);
    if (bowWorld.y - seaBow < 9.0) {
      atmosphere.spawnSplash(bowWorld.x, Math.max(seaBow, bowWorld.y - 2.0), bowWorld.z, 0.9, 10);
    }
  }
}

// ── Camera Update (Chase Rig vs Free WASD Camera) ────────────────────────────
const camPosSmooth = new THREE.Vector3(0, 18, 102);
const camLookSmooth = new THREE.Vector3(0, 13, 60);

function updateCamera(dt) {
  if (freeCameraActive) {
    const fastMult = keys.ShiftLeft || keys.ShiftRight ? 68.0 : 25.0;
    const forward = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(freePitch, freeYaw, 0, 'YXZ'));
    const right = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(0, freeYaw, 0, 'YXZ'));

    const move = new THREE.Vector3();
    if (keys.KeyW || keys.ArrowUp) move.add(forward);
    if (keys.KeyS || keys.ArrowDown) move.sub(forward);
    if (keys.KeyD || keys.ArrowRight) move.add(right);
    if (keys.KeyA || keys.ArrowLeft) move.sub(right);
    if (keys.KeyE || keys.Space) move.y += 1;
    if (keys.KeyQ) move.y -= 1;

    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(fastMult * dt);
      freeCamPos.add(move);
    }
    freeCamPos.y = Math.max(2.2, freeCamPos.y);
    camera.position.copy(freeCamPos);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = freeYaw;
    camera.rotation.x = freePitch;
    camera.rotation.z = 0;
    return;
  }

  // Vehicle Chase / Hood / Wide Camera coupled cleanly to vessel world transform
  vesselWorld.vesselGroup.updateMatrixWorld();
  const desiredPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();

  if (truck.overboard) {
    desiredPos.set(truck.wPos.x + 11, Math.max(4.5, truck.wPos.y + 6), truck.wPos.z + 11);
    desiredLook.copy(truck.wPos);
  } else if (cameraPreset === 1) {
    // Hood / Windshield storm cam
    const fwd = truck.forward();
    desiredPos
      .set(truck.x - fwd.x * 0.2, truck.y + 2.25, truck.z - fwd.z * 0.2)
      .applyMatrix4(vesselWorld.vesselGroup.matrixWorld);
    desiredLook
      .set(truck.x + fwd.x * 16.0, truck.y + 1.5, truck.z + fwd.z * 16.0)
      .applyMatrix4(vesselWorld.vesselGroup.matrixWorld);
  } else {
    const fwd = truck.forward();
    const truckHeading = Math.atan2(fwd.x, fwd.z);
    const yaw = truckHeading + chaseOrbitYaw;
    const dist = cameraPreset === 2 ? chaseDist * 1.95 : chaseDist;
    const horiz = Math.cos(chaseOrbitPitch) * dist;
    const vert = Math.sin(chaseOrbitPitch) * dist + 2.4;

    desiredPos
      .set(truck.x - Math.sin(yaw) * horiz, truck.y + vert, truck.z - Math.cos(yaw) * horiz)
      .applyMatrix4(vesselWorld.vesselGroup.matrixWorld);

    desiredLook
      .set(truck.x + fwd.x * 6.5, truck.y + 1.8, truck.z + fwd.z * 6.5)
      .applyMatrix4(vesselWorld.vesselGroup.matrixWorld);
  }

  const blend = 1 - Math.exp(-8.5 * dt);
  camPosSmooth.lerp(desiredPos, blend);
  camLookSmooth.lerp(desiredLook, blend);
  camPosSmooth.y = Math.max(2.0, camPosSmooth.y);

  camera.position.copy(camPosSmooth);
  camera.lookAt(camLookSmooth);

  const targetFov = 64 + Math.min(12, Math.abs(truck.speed) * 0.3);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4.5);
  camera.updateProjectionMatrix();
}

// ── Main Loop ────────────────────────────────────────────────────────────────
const clock = new THREE.Clock();
let simTime = 0;

function tickLoop() {
  requestAnimationFrame(tickLoop);
  const dt = Math.min(clock.getDelta(), 0.05);
  simTime += dt;

  // 1) Ocean-coupled vessel heave, roll, pitch, and yaw
  const buoyancy = evaluateVesselBuoyancy(simTime, rogueWave);
  stepRogueWaveCycle(dt, buoyancy);

  // 2) Update ship hull, cranes, floodlights, rain-ripple deck, and deck wave wash
  vesselWorld.update(simTime, buoyancy, washEvent, atmosphere.lightningPower);

  // 3) Step sliding/tossed/falling containers, cable spools, crates, and drums
  cargoSim.update(dt, simTime, buoyancy, washEvent, rogueWave);

  // 4) Step drivable 4x4 vehicle & resolve container/obstacle impulses
  const driveInput = readDriveInput();
  truck.update(dt, simTime, driveInput, buoyancy, washEvent, rogueWave);
  if (!truck.overboard) {
    cargoSim.resolveVehicleCollisions(truck);
    truck.updateVisuals(dt, simTime, driveInput.brake > 0);
  }

  // 5) Update camera & keep directional storm shadow frustum centered near viewer
  updateCamera(dt);
  const focusZ = freeCameraActive ? THREE.MathUtils.clamp(camera.position.z, -120, 120) : truck.z * 0.5;
  stormKeyLight.position.set(-75, 118, focusZ - 55);
  stormKeyLight.target.position.set(0, 10, focusZ);

  // 6) Update storm sky, lightning bolts, GPU rain, spray particles, & WebAudio
  atmosphere.update(dt, simTime, camera, vesselWorld, {
    speed: truck.speed,
    boostActive: truck.boostActive,
    freeCameraActive,
  });

  // 7) Update ocean Gerstner wave shader + hull waterline wake + lightning glint
  ocean.update(
    dt,
    simTime,
    camera,
    vesselWorld.vesselGroup,
    rogueWave,
    atmosphere.lightningPower,
    atmosphere.lightningDir
  );

  renderer.render(scene, camera);
}

tickLoop();
