// simulation.test.mjs — End-to-end Node physics validation for the 420m x 68m multi-deck Storm Vessel Run:
// verifies occasional ship pitch surges + roll/yaw/sway, Below/Main/Above deck ramps & driving,
// 2.5D volumetric on-deck water surges (with zero flat wave planes), cargo across decks, and bow helipad run.

import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  LOWER_DECK_Y,
  DECK_Y,
  FORECASTLE_Y,
  UPPER_DECK_Y,
  DECK_HALF_WIDTH,
  CargoVesselWorld,
  evaluateDeckElevation,
  evaluateDeckLocalBounds,
  queryBulwarkAt,
} from '../src/CargoVesselWorld.js';
import {
  VesselDynamics,
  evaluateOceanHeight,
  evaluateVesselBuoyancy,
} from '../src/OceanShader.js';
import { WaveParticles25D } from '../src/WaveParticles25D.js';
import { DeckCargoSimulation } from '../src/DeckCargoSimulation.js';
import { ShipVehicle } from '../src/ShipVehicle.js';

let passed = 0;
const verify = (label) => {
  passed++;
  console.log(`PASS  ${label}`);
};

// 1) Coupled 6-DOF hydrodynamic sway + occasional dramatic pitching (VesselDynamics)
const dynamics = new VesselDynamics();
let minRoll = 999;
let maxRoll = -999;
let minPitch = 999;
let maxPitch = -999;
let minYaw = 999;
let maxYaw = -999;
let minSwayX = 999;
let maxSwayX = -999;
let sawBowOvertop = false;

for (let step = 0; step < 600; step++) {
  const t = step * 0.05;
  const b = dynamics.step(0.05, t, null);
  minRoll = Math.min(minRoll, b.roll);
  maxRoll = Math.max(maxRoll, b.roll);
  minPitch = Math.min(minPitch, b.pitch);
  maxPitch = Math.max(maxPitch, b.pitch);
  minYaw = Math.min(minYaw, b.yaw);
  maxYaw = Math.max(maxYaw, b.yaw);
  minSwayX = Math.min(minSwayX, b.swayX);
  maxSwayX = Math.max(maxSwayX, b.swayX);
  if (b.bowOvertopStrength > 0.3) sawBowOvertop = true;
}

assert.ok(maxRoll - minRoll > 0.20, `Hydrodynamic roll swing (${(maxRoll - minRoll).toFixed(3)} rad)`);
assert.ok(maxPitch - minPitch > 0.20, `Occasional bow pitch swing (${(maxPitch - minPitch).toFixed(3)} rad)`);
assert.ok(sawBowOvertop, 'Occasional pitch-down slam triggers bow overtop surge');
assert.ok(maxYaw - minYaw > 0.08, `Hydrodynamic yaw swing (${(maxYaw - minYaw).toFixed(3)} rad)`);
assert.ok(maxSwayX - minSwayX > 2.5, `Lateral wave-drift sway (${(maxSwayX - minSwayX).toFixed(2)} m)`);
verify('VesselDynamics integrates wave roll, lateral sway, and occasional dramatic bow pitching');

// Rogue wave giant crest bump
const calmHeight = evaluateOceanHeight(-28, 0, 5.0, null);
const rogueSample = { active: true, dirX: 1, worldX: -28, worldZ: 0, widthX: 48, widthZ: 68, amplitude: 17.5 };
const rogueHeight = evaluateOceanHeight(-28, 0, 5.0, rogueSample);
assert.ok(rogueHeight - calmHeight > 14.0, `Rogue wave surges ${(rogueHeight - calmHeight).toFixed(1)}m above swell`);
verify('Rogue wave adds giant overtopping crest above the 420m hull flank');

// 2) Multi-Deck Elevations: Below Deck Hold (6.2m) <-> Main Deck (14.2m) <-> Above Deck Skyway (21.8m) <-> Forecastle (18.8m)
assert.equal(DECK_HALF_WIDTH, 34.0);
assert.equal(evaluateDeckElevation(0, 138, DECK_Y), DECK_Y);
assert.equal(evaluateDeckElevation(0, 84, 10.2), (DECK_Y + LOWER_DECK_Y) * 0.5);
assert.equal(evaluateDeckElevation(0, 10, LOWER_DECK_Y), LOWER_DECK_Y);
assert.equal(evaluateDeckElevation(16.5, 98, 18.0), (DECK_Y + UPPER_DECK_Y) * 0.5);
assert.equal(evaluateDeckElevation(16.5, 0, UPPER_DECK_Y), UPPER_DECK_Y);
assert.equal(evaluateDeckElevation(0, 36, UPPER_DECK_Y), UPPER_DECK_Y);
assert.equal(evaluateDeckElevation(0, -166, null), (DECK_Y + FORECASTLE_Y) * 0.5);
assert.equal(evaluateDeckElevation(0, -192, null), FORECASTLE_Y);
assert.ok(evaluateDeckLocalBounds(0) === 34.0);
assert.equal(queryBulwarkAt(46), false, 'Breached spillway open at z=46');
verify('Multi-level Below Deck (6.2m), Main Deck (14.2m), Above Deck (21.8m), and Forecastle ramps verified');

// 3) CargoVesselWorld + 2.5D On-Deck Water Surges (no flat plane wave wall meshes!)
const stubTex = new THREE.Texture();
const stubTextures = {
  deck: { albedo: stubTex, bump: stubTex, roughness: stubTex },
  hull: { albedo: stubTex, bump: stubTex, roughness: stubTex },
  container: { liveries: [stubTex, stubTex, stubTex, stubTex, stubTex, stubTex, stubTex, stubTex], bump: stubTex, roughness: stubTex },
  props: { crateAlbedo: stubTex, crateBump: stubTex, hazardAlbedo: stubTex, helipadAlbedo: stubTex },
};

const mockScene = new THREE.Scene();
const vesselWorld = new CargoVesselWorld(mockScene, stubTextures);
const mockBuoyancy = evaluateVesselBuoyancy(2.5, null);
vesselWorld.update(2.5, mockBuoyancy, { active: true, dirX: 1, localZ: 24, progress: 0.35 }, 0.6);
assert.equal(vesselWorld.waveWallSurface, undefined, 'Removed flat waveWallSurface plane mesh in favor of 2.5D wave particles');
assert.equal(vesselWorld.deckWashSurface, undefined, 'Removed flat deckWashSurface plane mesh in favor of 2.5D wave particles');
assert.ok(vesselWorld.vesselGroup.children.length > 90, 'Constructed 420m hull, Below Deck hold, Above Deck skyways, cranes, and wheelhouse');
verify('CargoVesselWorld builds 3-level 420m x 68m ship without flat wave planes');

const mockCam = new THREE.PerspectiveCamera(65, 1.6, 0.2, 4200);
mockCam.position.set(0, 35, 170);
const waveSprites = new WaveParticles25D(mockScene, 4000);
vesselWorld.vesselGroup.position.set(0, 0, 0);
vesselWorld.vesselGroup.rotation.set(0, 0, 0);
vesselWorld.vesselGroup.updateMatrixWorld();

waveSprites.spawnRogueDeckWall(vesselWorld.vesselGroup.matrixWorld, 1, 20, 0.35);
waveSprites.spawnBowOvertopWave(vesselWorld.vesselGroup.matrixWorld, 1.2);
waveSprites.spawnGunwaleBreachSurge(vesselWorld.vesselGroup.matrixWorld, -0.25);
waveSprites.update(0.03, 2.5, mockCam, vesselWorld.vesselGroup, rogueSample, 0.4, new THREE.Vector3(0, 1, 0));

let mode3DeckWaterCount = 0;
for (let i = waveSprites.dynamicStart; i < waveSprites.maxCount; i++) {
  if (waveSprites.lifeArr[i] > 0 && waveSprites.modeArr[i] > 2.5) {
    mode3DeckWaterCount++;
  }
}
assert.equal(waveSprites.billboardCloud.geometry.instanceCount, 4000);
assert.ok(mode3DeckWaterCount >= 60, `Spawned ${mode3DeckWaterCount} live 2.5D on-deck water surge sprites`);
verify('WaveParticles25D drives 4,000 lit 2.5D ocean crest, spray, and on-deck water surge sprites');

// 4) Cargo across all 3 decks slides, collides, and tumbles overboard
let splashCount = 0;
let oceanRingCount = 0;
const sim = new DeckCargoSimulation(mockScene, vesselWorld, stubTextures, {
  spawnSplash: () => {
    splashCount++;
  },
  triggerOceanRing: () => {
    oceanRingCount++;
  },
});

const initialDeckCount = sim.deckBodies.length;
assert.ok(initialDeckCount >= 90, `Populated ${initialDeckCount} cargo bodies across Below, Main, and Above decks`);

const testContainer = sim.spawnDeckCargoEntry({
  cargoType: 'container20',
  x: 16.0,
  z: 46.0,
  crossDeck: true,
  anchored: false,
  liveryIdx: 0,
});

const maxRollBuoyancy = { heave: 0, pitch: 0.04, roll: -0.34, yaw: 0.05, swayX: -2.0, swayZ: 0, rollAccel: -0.4, pitchAccel: 0, swayAccelX: -1.8, swayAccelZ: 0 };
const testWash = { active: true, dirX: 1, localZ: 46.0, progress: 0.42 };
let sawLateralSlide = false;
let sawOverboardPlunge = false;

for (let step = 0; step < 300; step++) {
  const t = step * 0.03;
  vesselWorld.vesselGroup.position.set(maxRollBuoyancy.swayX, maxRollBuoyancy.heave, 0);
  vesselWorld.vesselGroup.rotation.set(maxRollBuoyancy.pitch, maxRollBuoyancy.yaw, maxRollBuoyancy.roll);
  sim.update(0.03, t, maxRollBuoyancy, testWash, null);
  if (Math.abs(testContainer.vx) > 2.8) sawLateralSlide = true;
  if (testContainer.overboard) sawOverboardPlunge = true;
}

assert.ok(sawLateralSlide, 'Container slides laterally across 68m wet steel deck');
assert.ok(sawOverboardPlunge, 'Sliding container breaks through gunwale spillway at z=46 and plunges overboard');
assert.ok(splashCount > 0 && oceanRingCount > 0, `Overboard plunge triggered ${splashCount} splashes and ${oceanRingCount} sea rings`);
verify('Multi-deck cargo slides, collides, tumbles overboard, and spawns 2.5D splashes');

// 5) Drivable 4x4 descends into Below Deck Hold (6.2m), climbs onto Above Deck Skyway (21.8m), and reaches Bow Helipad
const calm = { heave: 0, pitch: 0, roll: 0, yaw: 0, swayX: 0, swayZ: 0, swayAccelX: 0, swayAccelZ: 0 };
const truck = new ShipVehicle(mockScene, vesselWorld, {
  spawnSplash: () => {},
  triggerOceanRing: () => {},
  spawnSprayParticle: () => {},
});

// Drive straight down center Aft Ramp into Below Deck Cargo Hold and back out onto Main Deck
let reachedBelowDeck = false;
for (let step = 0; step < 300; step++) {
  truck.update(0.03, step * 0.03, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: true }, calm, null, null);
  if (truck.y <= LOWER_DECK_Y + 0.15 && truck.z < 50 && truck.z > -30) {
    reachedBelowDeck = true;
  }
}
assert.ok(reachedBelowDeck, '4x4 truck drove down ramp into Below Deck Cargo Hold (6.2m) and exited back up');
assert.ok(truck.z < -182 && truck.helipadReached, '4x4 continued through Bow Forecastle Ramp onto Helipad');
verify('Drivable 4x4 traverses Below Deck Cargo Hold (6.2m) through to Bow Helipad');

// Drive Starboard lane up onto Above Deck Skyway (21.8m)
truck.reset();
truck.x = 16.5;
truck.z = 128.0;
let reachedAboveDeck = false;
for (let step = 0; step < 220; step++) {
  truck.update(0.03, step * 0.03, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: true }, calm, null, null);
  if (truck.y >= UPPER_DECK_Y - 0.15 && truck.z < 75 && truck.z > -95) {
    reachedAboveDeck = true;
  }
}
assert.ok(reachedAboveDeck, '4x4 truck climbed Aft Up-Ramp onto Above Deck Skyway (21.8m)');
verify('Drivable 4x4 climbs onto Above Deck Skyway (21.8m) cleanly');

console.log(`\nALL ${passed} STORM VESSEL RUN VERIFICATIONS PASSED`);
