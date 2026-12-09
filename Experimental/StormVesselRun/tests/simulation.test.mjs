// simulation.test.mjs — End-to-end Node physics validation for the 420m x 68m Storm Vessel Run:
// verifies VesselDynamics 6-DOF hydrodynamic wave sway, rogue wave swells, 420m deck ramp & spillways,
// 2.5D wave/spray particles, detailed cargo sliding/overboard falls, and 4x4 stern-to-bow driving.

import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  DECK_Y,
  FORECASTLE_Y,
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

// 1) Coupled 6-DOF hydrodynamic wave sway (VesselDynamics) across 420m x 68m hull
const dynamics = new VesselDynamics();
let minRoll = 999;
let maxRoll = -999;
let minPitch = 999;
let maxPitch = -999;
let minYaw = 999;
let maxYaw = -999;
let minSwayX = 999;
let maxSwayX = -999;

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
}

assert.ok(maxRoll - minRoll > 0.20, `Hydrodynamic roll swing (${(maxRoll - minRoll).toFixed(3)} rad)`);
assert.ok(maxPitch - minPitch > 0.06, `Hydrodynamic pitch swing (${(maxPitch - minPitch).toFixed(3)} rad)`);
assert.ok(maxYaw - minYaw > 0.08, `Hydrodynamic yaw swing (${(maxYaw - minYaw).toFixed(3)} rad)`);
assert.ok(maxSwayX - minSwayX > 2.5, `Lateral wave-drift sway (${(maxSwayX - minSwayX).toFixed(2)} m)`);
verify('VesselDynamics integrates realistic wave-driven roll, pitch, yaw, heave, and lateral sway');

// Rogue wave giant crest bump
const calmHeight = evaluateOceanHeight(-28, 0, 5.0, null);
const rogueSample = { active: true, dirX: 1, worldX: -28, worldZ: 0, widthX: 48, widthZ: 68, amplitude: 17.5 };
const rogueHeight = evaluateOceanHeight(-28, 0, 5.0, rogueSample);
assert.ok(rogueHeight - calmHeight > 14.0, `Rogue wave surges ${(rogueHeight - calmHeight).toFixed(1)}m above swell`);
verify('Rogue wave adds giant overtopping crest above the 420m hull flank');

// 2) Colossal 420m x 68m ship deck bounds, ramp slope, and overboard spillways
assert.equal(DECK_HALF_WIDTH, 34.0);
assert.equal(evaluateDeckElevation(0, 138), DECK_Y);
assert.equal(evaluateDeckElevation(0, -166), (DECK_Y + FORECASTLE_Y) * 0.5);
assert.equal(evaluateDeckElevation(0, -192), FORECASTLE_Y);
assert.ok(evaluateDeckLocalBounds(0) === 34.0);
assert.equal(queryBulwarkAt(120), true);
assert.equal(queryBulwarkAt(46), false, 'Breached spillway open at z=46');
assert.equal(queryBulwarkAt(-10), false, 'Breached spillway open at z=-10');
assert.equal(queryBulwarkAt(-66), false, 'Breached spillway open at z=-66');
verify('420m x 68m vessel deck, bow ramp, and breached gunwale spillways verified');

// 3) Build full CargoVesselWorld + WaveParticles25D + DeckCargoSimulation in headless Three.js scene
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
assert.ok(vesselWorld.vesselGroup.children.length > 45, 'Constructed 420m hull, propellers, anchors, wheelhouse, 5 cranes, pipe bridges, and helipad');
verify('CargoVesselWorld builds detailed 420m x 68m mega-vessel geometry cleanly');

const mockCam = new THREE.PerspectiveCamera(65, 1.6, 0.2, 4200);
mockCam.position.set(0, 35, 170);
const waveCards = new WaveParticles25D(mockScene, 2400);
waveCards.spawnSplashPlume(45, 3, -10, 1.5, 24);
waveCards.update(0.03, 2.5, mockCam, vesselWorld.vesselGroup, rogueSample, 0.4, new THREE.Vector3(0, 1, 0));
assert.equal(waveCards.billboardCloud.geometry.instanceCount, 2400);
assert.ok(waveCards.posArr[waveCards.dynamicStart * 3 + 1] > 0, 'Dynamic 2.5D splash cards spawned above sea surface');
verify('WaveParticles25D drives 2,400 lit 2.5D ocean crest & splash billboard cards');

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
assert.ok(initialDeckCount >= 75, `Populated ${initialDeckCount} detailed cargo items across 306m x 68m deck`);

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

assert.ok(sawLateralSlide, 'Container slides laterally across 68m wet steel deck under vessel sway & roll');
assert.ok(sawOverboardPlunge, 'Sliding container breaks through gunwale spillway at z=46 and falls overboard');
assert.ok(splashCount > 0 && oceanRingCount > 0, `Overboard fall triggered ${splashCount} splashes and ${oceanRingCount} sea rings`);
verify('Detailed cargo slides left/right, collides, tumbles overboard, and spawns splashes');

// 4) Drivable 4x4 vehicle end-to-end race from stern (z=+138) to bow helipad (z=-192)
const truck = new ShipVehicle(mockScene, vesselWorld, {
  spawnSplash: () => {},
  triggerOceanRing: () => {},
  spawnSprayParticle: () => {},
});

const startZ = truck.z;
for (let step = 0; step < 340; step++) {
  const t = step * 0.03;
  const calm = { heave: 0, pitch: 0, roll: 0, yaw: 0, swayX: 0, swayZ: 0, swayAccelX: 0, swayAccelZ: 0 };
  truck.update(0.03, t, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: true }, calm, null, null);
}

assert.ok(truck.z < -182 && startZ >= 135, `Vehicle drove from stern z=${startZ} to bow helipad z=${truck.z.toFixed(1)}`);
assert.ok(truck.y > DECK_Y + 3.2, `Vehicle climbed ramp onto elevated forecastle y=${truck.y.toFixed(2)}`);
assert.ok(truck.helipadReached, 'Vehicle reached 420m vessel Bow Forecastle Rescue Helipad');
verify('Drivable 4x4 drives 330+ meters end-to-end onto bow forecastle helipad');

console.log(`\nALL ${passed} STORM VESSEL RUN VERIFICATIONS PASSED`);
