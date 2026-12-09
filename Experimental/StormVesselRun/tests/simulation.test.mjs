// simulation.test.mjs — End-to-end Node physics validation for Storm Vessel Run:
// verifies Gerstner swell pitch/roll/yaw/heave, vessel deck ramp elevation & spillways,
// container left/right sliding + overboard ocean falls + splashes, and 4x4 vehicle travel.

import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  DECK_Y,
  FORECASTLE_Y,
  CargoVesselWorld,
  evaluateDeckElevation,
  evaluateDeckLocalBounds,
  queryBulwarkAt,
} from '../src/CargoVesselWorld.js';
import {
  evaluateOceanHeight,
  evaluateVesselBuoyancy,
} from '../src/OceanShader.js';
import { DeckCargoSimulation } from '../src/DeckCargoSimulation.js';
import { ShipVehicle } from '../src/ShipVehicle.js';

let passed = 0;
const verify = (label) => {
  passed++;
  console.log(`PASS  ${label}`);
};

// 1) Ocean Gerstner swells & unstable ship pitch/roll/yaw/heave
let minRoll = 999;
let maxRoll = -999;
let minPitch = 999;
let maxPitch = -999;
let minYaw = 999;
let maxYaw = -999;
let minHeave = 999;
let maxHeave = -999;

for (let t = 0; t <= 40; t += 0.25) {
  const b = evaluateVesselBuoyancy(t, null);
  minRoll = Math.min(minRoll, b.roll);
  maxRoll = Math.max(maxRoll, b.roll);
  minPitch = Math.min(minPitch, b.pitch);
  maxPitch = Math.max(maxPitch, b.pitch);
  minYaw = Math.min(minYaw, b.yaw);
  maxYaw = Math.max(maxYaw, b.yaw);
  minHeave = Math.min(minHeave, b.heave);
  maxHeave = Math.max(maxHeave, b.heave);
}

assert.ok(maxRoll - minRoll > 0.25, `Substantial roll swing (${(maxRoll - minRoll).toFixed(3)} rad)`);
assert.ok(maxPitch - minPitch > 0.08, `Substantial pitch swing (${(maxPitch - minPitch).toFixed(3)} rad)`);
assert.ok(maxYaw - minYaw > 0.06, `Substantial yaw twist (${(maxYaw - minYaw).toFixed(3)} rad)`);
assert.ok(maxHeave - minHeave > 1.5, `Substantial heave motion (${(maxHeave - minHeave).toFixed(2)} m)`);
verify('Ocean wave spectrum drives coupled ship pitch, roll, yaw, and heave');

// Rogue wave amplitude amplification on sea height
const calmHeight = evaluateOceanHeight(-22, 0, 5.0, null);
const rogueSample = { active: true, dirX: 1, worldX: -22, worldZ: 0, widthX: 34, widthZ: 46, amplitude: 14.0 };
const rogueHeight = evaluateOceanHeight(-22, 0, 5.0, rogueSample);
assert.ok(rogueHeight - calmHeight > 12.0, `Rogue wave surges ${rogueHeight - calmHeight}m above normal swell`);
verify('Rogue wave adds giant overtopping swell peak above hull beam');

// 2) Deck topography, forecastle ramp continuity, and open overboard spillways
assert.equal(evaluateDeckElevation(0, 86), DECK_Y);
assert.equal(evaluateDeckElevation(0, -99), (DECK_Y + FORECASTLE_Y) * 0.5);
assert.equal(evaluateDeckElevation(0, -114), FORECASTLE_Y);
assert.ok(evaluateDeckLocalBounds(0) > 22.0);
assert.equal(queryBulwarkAt(70), true);
assert.equal(queryBulwarkAt(27), false, 'Breach spillway open at z=27 so containers can fall overboard');
assert.equal(queryBulwarkAt(-5), false, 'Breach spillway open at z=-5');
verify('Ship deck elevation, bow forecastle ramp, and breached gunwale openings verified');

// 3) Cargo simulation in headless Three.js scene: sliding left/right + falling overboard!
const stubTex = new THREE.Texture();
const stubTextures = {
  deck: { albedo: stubTex, bump: stubTex, roughness: stubTex },
  hull: { albedo: stubTex, bump: stubTex, roughness: stubTex },
  container: { liveries: [stubTex, stubTex, stubTex], bump: stubTex, roughness: stubTex },
  props: { crateAlbedo: stubTex, crateBump: stubTex, hazardAlbedo: stubTex, helipadAlbedo: stubTex },
};

let splashCount = 0;
let oceanRingCount = 0;
const mockScene = new THREE.Scene();
const vesselWorld = new CargoVesselWorld(mockScene, stubTextures);
vesselWorld.update(1.2, { heave: 0.5, pitch: 0.06, roll: -0.18, yaw: 0.04 }, { active: true, dirX: 1, localZ: 12, progress: 0.3 }, 0.5);
assert.ok(vesselWorld.vesselGroup.children.length > 20, 'Constructed full hull, wheelhouse, cranes, helipad, and surge meshes');
verify('CargoVesselWorld builds all 3D ship geometry and updates deck wash transform cleanly');

const sim = new DeckCargoSimulation(mockScene, vesselWorld, stubTextures, {
  spawnSplash: () => {
    splashCount++;
  },
  triggerOceanRing: () => {
    oceanRingCount++;
  },
});

const initialDeckCount = sim.deckBodies.length;
assert.ok(initialDeckCount >= 40, `Populated ${initialDeckCount} containers, crates, spools, and drums`);

// Place an unlashed container aligned with a breached spillway and simulate strong sea roll + wave surge
const testContainer = sim.spawnDeckCargoEntry({
  cargoType: 'container20',
  x: 10.0,
  z: 27.0,
  crossDeck: true,
  anchored: false,
  liveryIdx: 0,
});

const maxRollBuoyancy = { heave: 0, pitch: 0.04, roll: -0.32, yaw: 0.05 };
const testWash = { active: true, dirX: 1, localZ: 27.0, progress: 0.4 };
let sawLateralSlide = false;
let sawOverboardPlunge = false;

for (let step = 0; step < 260; step++) {
  const t = step * 0.03;
  vesselWorld.vesselGroup.position.set(0, maxRollBuoyancy.heave, 0);
  vesselWorld.vesselGroup.rotation.set(maxRollBuoyancy.pitch, maxRollBuoyancy.yaw, maxRollBuoyancy.roll);
  sim.update(0.03, t, maxRollBuoyancy, testWash, null);
  if (Math.abs(testContainer.vx) > 2.5) sawLateralSlide = true;
  if (testContainer.overboard) sawOverboardPlunge = true;
}

assert.ok(sawLateralSlide, 'Container slides laterally across wet steel deck under ship roll');
assert.ok(sawOverboardPlunge, 'Sliding container breaks through gunwale breach and tumbles overboard');
assert.ok(splashCount > 0 && oceanRingCount > 0, `Overboard fall triggered ${splashCount} splashes and ${oceanRingCount} sea rings`);
verify('Containers slide left/right, smash/tumble overboard, and trigger ocean splashes');

// 4) Drivable 4x4 vehicle travel from Stern Staging Bay up onto Bow Forecastle Helipad
const truck = new ShipVehicle(mockScene, vesselWorld, {
  spawnSplash: () => {},
  triggerOceanRing: () => {},
  spawnSprayParticle: () => {},
});

const startZ = truck.z;
for (let step = 0; step < 280; step++) {
  const t = step * 0.03;
  const calm = { heave: 0, pitch: 0, roll: 0, yaw: 0 };
  truck.update(0.03, t, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: true }, calm, null, null);
}

assert.ok(truck.z < -105 && startZ > 80, `Vehicle drove from stern z=${startZ} to bow forecastle z=${truck.z.toFixed(1)}`);
assert.ok(truck.y > DECK_Y + 2.5, `Vehicle climbed ramp onto elevated forecastle y=${truck.y.toFixed(2)}`);
assert.ok(truck.helipadReached, 'Vehicle reached Bow Forecastle Rescue Helipad');
verify('Drivable 4x4 accelerates from stern all the way to bow forecastle helipad');

console.log(`\nALL ${passed} STORM VESSEL RUN VERIFICATIONS PASSED`);
