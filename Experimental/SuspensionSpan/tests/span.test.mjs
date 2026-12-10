// span.test.mjs — Verification suite for Experimental/SuspensionSpan:
// validates procedural blueprint determinism & seed variation, suspension cable catenary math,
// construction work-zone weave corridor invariants, physical ramp Upper <-> Lower deck traversal,
// instant toggleable deck switching, and multi-lane traffic lane-merging around road work.

import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.webgpu.js';
import { constructSpanTextures } from '../src/SpanTextures.js';
import {
  UPPER_DECK_Y,
  LOWER_DECK_Y,
  createSpanBlueprint,
  evaluateMainCableY,
  evaluateRampAt,
  SuspensionSpanArchitect,
} from '../src/SpanGenerator.js';
import { BayEnvironment } from '../src/BayEnvironment.js';
import { HighwayTraffic } from '../src/HighwayTraffic.js';
import { PlayerCar } from '../src/PlayerCar.js';

let passed = 0;
const verify = (label) => {
  passed++;
  console.log(`PASS  ${label}`);
};

// 1) Procedural Blueprint Determinism & Seed Variation
const bpA1 = createSpanBlueprint(1047);
const bpA2 = createSpanBlueprint(1047);
const bpB = createSpanBlueprint(7321);
assert.deepEqual(bpA1.workZones, bpA2.workZones, 'Identical seeds generate identical work zones');
assert.equal(bpA1.mainHalfSpan, bpA2.mainHalfSpan);
assert.ok(
  bpA1.seed !== bpB.seed &&
    (bpA1.workZones.length !== bpB.workZones.length ||
      bpA1.workZones[0].zCenter !== bpB.workZones[0].zCenter ||
      bpA1.mainHalfSpan !== bpB.mainHalfSpan),
  'Different seeds procedurally vary span geometry and construction placements'
);
verify('Procedural seeded span blueprint is deterministic and varies across seeds');

// 2) Exact Parabolic Main Cable & Saddle Geometry
assert.equal(evaluateMainCableY(bpA1, 0), bpA1.midSagY, 'Mid-span cable sits at midSagY');
assert.ok(
  Math.abs(evaluateMainCableY(bpA1, bpA1.mainHalfSpan) - bpA1.towerTopY) < 0.01,
  'Main cable meets tower saddle height cleanly at ±mainHalfSpan'
);
assert.ok(
  Math.abs(evaluateMainCableY(bpA1, -bpA1.anchorZ) - bpA1.anchorSaddleY) < 0.01,
  'Main cable meets anchorage saddle height cleanly at ±anchorZ'
);
verify('Parabolic main cable curve connects mid-span sag, tower crowns, and anchorages');

// 3) Construction Work-Zone Safety (Always Leaves Drivable Weave Lane Open)
for (const seedVal of [1047, 2089, 5512, 8843]) {
  const bp = createSpanBlueprint(seedVal);
  assert.ok(bp.workZones.length >= 4, `Seed ${seedVal} spawned ${bp.workZones.length} work zones`);
  for (let i = 0; i < bp.workZones.length; i++) {
    for (let j = i + 1; j < bp.workZones.length; j++) {
      const a = bp.workZones[i];
      const b = bp.workZones[j];
      if (a.deck !== b.deck || a.dirZ !== b.dirZ) continue;
      const overlapZ = a.zMax + 35 >= b.zMin && b.zMax + 35 >= a.zMin;
      assert.ok(
        !(overlapZ && a.laneIndex !== b.laneIndex),
        `Seed ${seedVal}: parallel lanes never both blocked at z=${a.zCenter}`
      );
    }
  }
}
verify('Random construction work zones preserve open passing/weaving corridors across seeds');

// 4) Full Procedural Scene Build & Traffic Instantiation
const mockScene = new THREE.Scene();
const stubTex = constructSpanTextures(1047);
const architect = new SuspensionSpanArchitect(mockScene, stubTex, 1047);
const bayEnv = new BayEnvironment(mockScene, architect.blueprint);
const traffic = new HighwayTraffic(mockScene, architect.blueprint, 110);
assert.ok(traffic.vehicles.length >= 80, `Populated ${traffic.vehicles.length} highway vehicles`);
const upperVehicles = traffic.vehicles.filter((v) => v.deck === 'upper').length;
const lowerVehicles = traffic.vehicles.filter((v) => v.deck === 'lower').length;
assert.ok(upperVehicles >= 30 && lowerVehicles >= 30, `Both decks carry active traffic (upper=${upperVehicles}, lower=${lowerVehicles})`);
verify('Procedural double-deck span, bay environment, and dual-deck traffic construct cleanly');

// 5) Intelligent Traffic Merges Around Construction Zone Ahead
const testWz = architect.blueprint.workZones.find((wz) => wz.deck === 'upper');
assert.ok(testWz, 'Upper deck work zone available for AI merge test');
const testVehicle = traffic.vehicles.find((v) => v.deck === 'upper' && v.dirZ === testWz.dirZ);
assert.ok(testVehicle, 'Matching traffic vehicle found');
testVehicle.laneIndex = testWz.laneIndex;
testVehicle.targetLane = testWz.laneIndex;
testVehicle.x = testWz.xCenter;
testVehicle.z = testWz.dirZ < 0 ? testWz.zMax + 72 : testWz.zMin - 72;
testVehicle.laneSwapCooldown = 0;

// Clear adjacent lane near testVehicle so merge corridor is realistic
const altLane = testWz.laneIndex === 0 ? 1 : testWz.laneIndex === 1 ? 0 : testWz.laneIndex === 2 ? 3 : 2;
for (const other of traffic.vehicles) {
  if (other !== testVehicle && other.deck === 'upper' && (other.laneIndex === altLane || other.targetLane === altLane)) {
    if (Math.abs(other.z - testVehicle.z) < 40) other.z += 90 * other.dirZ;
  }
}
for (let s = 0; s < 45; s++) {
  traffic.update(0.05, s * 0.05, null);
}
assert.notEqual(testVehicle.targetLane, testWz.laneIndex, 'Traffic vehicle signals and merges around construction closure');
verify('Highway traffic detects road construction ahead and smoothly merges into open lane');

// 6) Player Car Drives Physically Between Upper Deck & Lower Deck via Collector Ramps + Toggle
const player = new PlayerCar(mockScene, architect.blueprint);
assert.equal(player.deck, 'upper');
assert.equal(player.y, UPPER_DECK_Y);

// Toggle deck instantaneously with T feature
const toggled = player.toggleDeck();
assert.equal(toggled, 'lower');
assert.ok(Math.abs(player.y - LOWER_DECK_Y) < 0.05, 'Toggle switched cleanly to Lower Deck');
player.toggleDeck();
assert.equal(player.deck, 'upper');

// Physical ramp descent: position at south northbound ramp entrance & drive down to Lower Deck
const southDownRamp = architect.blueprint.transferRamps.find((r) => r.rampId === 'nb_south_down');
assert.ok(southDownRamp, 'South northbound transfer ramp exists');
player.reset('upper');
player.x = southDownRamp.xCenter;
player.z = southDownRamp.zStart - 4;
player.speed = 32;
for (let s = 0; s < 140; s++) {
  player.update(0.05, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false }, null);
}
assert.equal(player.deck, 'lower', `Physical ramp descent transitioned player to Lower Deck (y=${player.y.toFixed(2)})`);
assert.ok(Math.abs(player.y - LOWER_DECK_Y) < 0.4, 'Player rests flush on Lower Deck after ramp exit');

// Physical ramp climb: drive onto north northbound ramp entrance & climb back to Upper Deck
const northUpRamp = architect.blueprint.transferRamps.find((r) => r.rampId === 'nb_north_up');
assert.ok(northUpRamp, 'North northbound transfer ramp exists');
const midRampCheck = evaluateRampAt(
  architect.blueprint,
  northUpRamp.xCenter,
  (northUpRamp.zStart + northUpRamp.zEnd) * 0.5,
  LOWER_DECK_Y
);
assert.ok(midRampCheck.onRamp && midRampCheck.y > LOWER_DECK_Y + 2 && midRampCheck.y < UPPER_DECK_Y - 2);
player.x = northUpRamp.xCenter;
player.z = northUpRamp.zStart - 4;
player.speed = 32;
for (let s = 0; s < 140; s++) {
  player.update(0.05, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false }, null);
}
assert.equal(player.deck, 'upper', `Physical ramp climb transitioned player back to Upper Deck (y=${player.y.toFixed(2)})`);
verify('Player can transition Upper <-> Lower decks via both physical ramps and instant deck toggle');

bayEnv.dispose();
architect.dispose();
console.log(`\nALL ${passed} SUSPENSION SPAN VERIFICATIONS PASSED`);
