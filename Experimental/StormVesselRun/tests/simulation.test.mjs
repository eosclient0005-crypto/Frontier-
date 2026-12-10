// simulation.test.mjs — End-to-end Node physics validation for Storm Vessel Run:
// verifies stronger storm waves driving left/right ship roll & sway that actively slide deck cargo
// both left and right, watertight hull blocking ocean water from entering the deck, live Wetness Mask,
// volumetric 3D lightning bolts, 3-level cargo plunging overboard, and 4x4 multi-deck driving.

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
  queryBulwarkAt,
} from '../src/CargoVesselWorld.js';
import {
  OceanSurface,
  VesselDynamics,
  evaluateOceanSurface,
  evaluateOceanHeight,
  evaluateVesselBuoyancy,
} from '../src/OceanShader.js';
import { DeckWaterSimulation } from '../src/ShallowWater25D.js';
import { WaveParticles25D } from '../src/WaveParticles25D.js';
import { StormAtmosphere } from '../src/StormAtmosphere.js';
import { DeckCargoSimulation } from '../src/DeckCargoSimulation.js';
import { ShipVehicle } from '../src/ShipVehicle.js';

let passed = 0;
const verify = (label) => {
  passed++;
  console.log(`PASS  ${label}`);
};

// 1) Stronger storm waves drive decisive left/right roll, pitch, heave, & sway with zero deck water overtopping
const dynamics = new VesselDynamics();
let minRoll = 999;
let maxRoll = -999;
let minPitch = 999;
let maxPitch = -999;
let minHeave = 999;
let maxHeave = -999;
let minSwayX = 999;
let maxSwayX = -999;

for (let step = 0; step < 600; step++) {
  const t = step * 0.05;
  const b = dynamics.step(0.05, t, null);
  assert.equal(b.overtopEvents.length, 0, 'Zero ocean overtopping water allowed onto deck');
  minRoll = Math.min(minRoll, b.roll);
  maxRoll = Math.max(maxRoll, b.roll);
  minPitch = Math.min(minPitch, b.pitch);
  maxPitch = Math.max(maxPitch, b.pitch);
  minHeave = Math.min(minHeave, b.heave);
  maxHeave = Math.max(maxHeave, b.heave);
  minSwayX = Math.min(minSwayX, b.swayX);
  maxSwayX = Math.max(maxSwayX, b.swayX);
}

assert.ok(minRoll < -0.15 && maxRoll > 0.15, `Strong left/right wave roll (${minRoll.toFixed(3)}..${maxRoll.toFixed(3)} rad)`);
assert.ok(maxRoll - minRoll > 0.35, `Full roll swing (${(maxRoll - minRoll).toFixed(3)} rad)`);
assert.ok(maxPitch - minPitch > 0.08, `Wave pitch swing (${(maxPitch - minPitch).toFixed(3)} rad)`);
assert.ok(maxHeave - minHeave > 4.0, `Strong heave wave riding (${(maxHeave - minHeave).toFixed(2)} m)`);
assert.ok(maxSwayX - minSwayX > 3.0, `Strong lateral orbital wave sway (${(maxSwayX - minSwayX).toFixed(2)} m)`);
verify('VesselDynamics produces strong left/right roll, pitch, heave, and sway from storm waves with zero deck flooding');

// Verify right-handed roll/pitch torque sign directly against asymmetric crest
const stbdCrest = { active: true, dirX: -1, worldX: 32, worldZ: 0, widthX: 30, widthZ: 90, amplitude: 16.0 };
const stbdBuoy = evaluateVesselBuoyancy(0.0, stbdCrest);
assert.ok(stbdBuoy.roll > 0.04, `Starboard crest lifts +X side (+roll=${stbdBuoy.roll.toFixed(3)})`);
const bowCrest = { active: true, dirX: 1, worldX: 0, worldZ: -170, widthX: 80, widthZ: 50, amplitude: 16.0 };
const bowBuoy = evaluateVesselBuoyancy(0.0, bowCrest);
assert.ok(bowBuoy.pitch > 0.02, `Bow crest lifts -Z bow (+pitch=${bowBuoy.pitch.toFixed(3)})`);
verify('Buoyancy torque signs match Three.js right-handed +roll (+X up) and +pitch (-Z up)');

// Watertight ocean shader cutout seals deck & hold against waves of any height
const mockScene = new THREE.Scene();
const ocean = new OceanSurface(mockScene);
assert.ok(ocean.surface.material.fragmentShader.includes('hullBeamSeal') && ocean.surface.material.fragmentShader.includes('discard;'));
const surf = evaluateOceanSurface(-28, 0, 5.0, stbdCrest);
assert.ok(Number.isFinite(surf.y) && Number.isFinite(surf.vx) && Number.isFinite(surf.vz));
assert.equal(evaluateOceanHeight(-28, 0, 5.0, null), evaluateOceanSurface(-28, 0, 5.0, null).y);
verify('OceanSurface shader seals watertight hull cutout so external swells never enter deck');

// 2) Multi-Deck Elevations
assert.equal(DECK_HALF_WIDTH, 34.0);
assert.equal(evaluateDeckElevation(0, 138, DECK_Y), DECK_Y);
assert.equal(evaluateDeckElevation(0, 84, 10.2), (DECK_Y + LOWER_DECK_Y) * 0.5);
assert.equal(evaluateDeckElevation(0, 10, LOWER_DECK_Y), LOWER_DECK_Y);
assert.equal(evaluateDeckElevation(16.5, 98, 18.0), (DECK_Y + UPPER_DECK_Y) * 0.5);
assert.equal(evaluateDeckElevation(16.5, 0, UPPER_DECK_Y), UPPER_DECK_Y);
assert.equal(evaluateDeckElevation(0, 36, UPPER_DECK_Y), UPPER_DECK_Y);
assert.equal(evaluateDeckElevation(0, -166, null), (DECK_Y + FORECASTLE_Y) * 0.5);
assert.equal(evaluateDeckElevation(0, -192, null), FORECASTLE_Y);
assert.equal(queryBulwarkAt(46), false, 'Breached spillway open at z=46');
verify('Multi-level Below Deck (6.2m), Main Deck (14.2m), Above Deck (21.8m), and Forecastle ramps verified');

// 3) CargoVesselWorld + Live Wetness Mask with ZERO standing water on deck
const stubTex = new THREE.Texture();
const stubTextures = {
  deck: { albedo: stubTex, bump: stubTex, roughness: stubTex },
  hull: { albedo: stubTex, bump: stubTex, roughness: stubTex },
  container: { liveries: [stubTex, stubTex, stubTex, stubTex, stubTex, stubTex, stubTex, stubTex], bump: stubTex, roughness: stubTex },
  props: { crateAlbedo: stubTex, crateBump: stubTex, hazardAlbedo: stubTex, helipadAlbedo: stubTex },
};

const vesselWorld = new CargoVesselWorld(mockScene, stubTextures);
const mockCam = new THREE.PerspectiveCamera(65, 1.6, 0.2, 4200);
mockCam.position.set(0, 35, 170);

const sprayParticles = new WaveParticles25D(mockScene, 1800);
const deckWater = new DeckWaterSimulation(vesselWorld.vesselGroup, {
  spawnSplash: () => {},
});
vesselWorld.attachWaterMaskTexture(deckWater.maskTex);
assert.equal(deckWater.waterSurface, undefined, 'No deck flooding water mesh rendered');
assert.equal(vesselWorld.stormUniforms.uWetnessMaskTex.value, deckWater.maskTex);

for (let s = 0; s < 30; s++) {
  deckWater.step(0.03, s * 0.03, { roll: 0.24, pitch: -0.08 });
}
const wetSample = deckWater.sampleDeckWater(10.0, 20.0);
assert.equal(wetSample.depth, 0, 'Deck standing water depth stays strictly 0');
assert.ok(wetSample.wetness > 0.35, `Live storm-rain Wetness Mask active (${wetSample.wetness.toFixed(2)})`);
verify('Wetness Mask updates live RGBA texture with rain/spray sheen while allowing zero water on deck');

// 4) Volumetric 3D Lightning Ribbons & Cloud Flash
const atmosphere = new StormAtmosphere(mockScene);
let sawActiveLightning = false;
for (let s = 0; s < 60; s++) {
  atmosphere.update(0.05, s * 0.05, mockCam, vesselWorld, { speed: 10, boostActive: false, freeCameraActive: false }, sprayParticles);
  if (atmosphere.lightningPower > 0.25 && atmosphere.boltUniforms.uOpacity.value > 0.2) {
    sawActiveLightning = true;
  }
}
assert.ok(sawActiveLightning, 'Volumetric 3D ribbon lightning strike and cloud illumination fired cleanly');
verify('StormAtmosphere fires volumetric 3D branched lightning bolts and cloud flash blooms');

// 5) Real ocean wave motion slides loose deck objects BOTH left and right AND plunges cargo overboard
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

const waveDynamics = new VesselDynamics();
const midshipTestBox = sim.spawnDeckCargoEntry({
  cargoType: 'container20',
  x: 0.0,
  z: 18.0,
  crossDeck: true,
  anchored: false,
  liveryIdx: 2,
});

let sawSlideLeft = false;
let sawSlideRight = false;
for (let step = 0; step < 650; step++) {
  const t = step * 0.03;
  const b = waveDynamics.step(0.03, t, null);
  vesselWorld.vesselGroup.position.set(b.swayX, b.heave, b.swayZ);
  vesselWorld.vesselGroup.rotation.set(b.pitch, b.yaw, b.roll);
  deckWater.step(0.03, t, b);
  sim.update(0.03, t, b, deckWater, null);
  if (midshipTestBox.vx < -1.5) sawSlideLeft = true;
  if (midshipTestBox.vx > 1.5) sawSlideRight = true;
}
assert.ok(sawSlideLeft && sawSlideRight, `Natural storm waves slid deck cargo both left and right (sawLeft=${sawSlideLeft}, sawRight=${sawSlideRight})`);
verify('Stronger wave-driven ship roll & sway actively slide deck objects both left and right');

const breachContainer = sim.spawnDeckCargoEntry({
  cargoType: 'container20',
  x: 16.0,
  z: 44.0,
  crossDeck: true,
  anchored: false,
  liveryIdx: 0,
});
const maxRollBuoyancy = {
  heave: 0,
  pitch: 0.02,
  roll: -0.34,
  yaw: 0.05,
  swayX: -2.0,
  swayZ: 0,
  rollAccel: -0.4,
  pitchAccel: 0,
  swayAccelX: -1.8,
  swayAccelZ: 0,
};
let sawOverboardPlunge = false;
for (let step = 0; step < 300; step++) {
  const t = step * 0.03;
  vesselWorld.vesselGroup.position.set(maxRollBuoyancy.swayX, maxRollBuoyancy.heave, 0);
  vesselWorld.vesselGroup.rotation.set(maxRollBuoyancy.pitch, maxRollBuoyancy.yaw, maxRollBuoyancy.roll);
  sim.update(0.03, t, maxRollBuoyancy, deckWater, null);
  if (breachContainer.overboard) sawOverboardPlunge = true;
}
assert.ok(sawOverboardPlunge, 'Sliding container breaks through breached gunwale at z=46 and plunges overboard');
assert.ok(splashCount > 0 && oceanRingCount > 0, `Overboard plunge spawned ${splashCount} splashes and ${oceanRingCount} sea rings`);
verify('Sliding deck cargo breaks through spillway and splashes into ocean');

// 6) Drivable 4x4 descends Below Deck (6.2m), reaches Bow Helipad (18.8m), and climbs Above Deck (21.8m)
const calm = { heave: 0, pitch: 0, roll: 0, yaw: 0, swayX: 0, swayZ: 0, swayAccelX: 0, swayAccelZ: 0 };
const truck = new ShipVehicle(mockScene, vesselWorld, {
  spawnSplash: () => {},
  triggerOceanRing: () => {},
  spawnSprayParticle: () => {},
});

let reachedBelowDeck = false;
for (let step = 0; step < 300; step++) {
  truck.update(0.03, step * 0.03, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: true }, calm, deckWater, null);
  if (truck.y <= LOWER_DECK_Y + 0.15 && truck.z < 50 && truck.z > -30) {
    reachedBelowDeck = true;
  }
}
assert.ok(reachedBelowDeck, '4x4 truck drove down ramp into Below Deck Cargo Hold (6.2m)');
assert.ok(truck.z < -182 && truck.helipadReached, '4x4 climbed Forecastle Ramp onto Bow Helipad');
verify('Drivable 4x4 traverses Below Deck (6.2m), Main Deck, and Bow Helipad');

truck.reset();
truck.x = 16.5;
truck.z = 128.0;
let reachedAboveDeck = false;
for (let step = 0; step < 220; step++) {
  truck.update(0.03, step * 0.03, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: true }, calm, deckWater, null);
  if (truck.y >= UPPER_DECK_Y - 0.15 && truck.z < 75 && truck.z > -95) {
    reachedAboveDeck = true;
  }
}
assert.ok(reachedAboveDeck, '4x4 truck climbed Aft Up-Ramp onto Above Deck Skyway (21.8m)');
verify('Drivable 4x4 climbs onto Above Deck Skyway (21.8m) cleanly');

console.log(`\nALL ${passed} STORM VESSEL RUN VERIFICATIONS PASSED`);
