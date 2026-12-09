// simulation.test.mjs — End-to-end Node physics validation for v4 Storm Vessel Run:
// verifies physically coupled 55-panel Archimedes wave-following (roll/pitch/heave/sway & overtopEvents),
// real 2.5D Eulerian shallow-water heightfield & live Wetness Mask, volumetric 3D lightning bolts,
// 3-level cargo sliding/splashing, and drivable 4x4 truck across all decks.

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

// 1) Physical 55-panel 3D Archimedes wave-following (zero fake pitchBurst timers!)
const dynamics = new VesselDynamics();
let minRoll = 999;
let maxRoll = -999;
let minPitch = 999;
let maxPitch = -999;
let minHeave = 999;
let maxHeave = -999;
let minSwayX = 999;
let maxSwayX = -999;
let overtopTotal = 0;

const testRogue = { active: true, dirX: 1, worldX: -22, worldZ: 0, widthX: 52, widthZ: 74, amplitude: 16.5 };
for (let step = 0; step < 600; step++) {
  const t = step * 0.05;
  const activeRogue = step >= 120 && step <= 260 ? testRogue : null;
  const b = dynamics.step(0.05, t, activeRogue);
  assert.equal(b.bowOvertopStrength, undefined, 'Removed fake bowOvertopStrength cheat');
  minRoll = Math.min(minRoll, b.roll);
  maxRoll = Math.max(maxRoll, b.roll);
  minPitch = Math.min(minPitch, b.pitch);
  maxPitch = Math.max(maxPitch, b.pitch);
  minHeave = Math.min(minHeave, b.heave);
  maxHeave = Math.max(maxHeave, b.heave);
  minSwayX = Math.min(minSwayX, b.swayX);
  maxSwayX = Math.max(maxSwayX, b.swayX);
  overtopTotal += b.overtopEvents.length;
}

assert.ok(maxRoll - minRoll > 0.14, `Natural wave roll swing (${(maxRoll - minRoll).toFixed(3)} rad)`);
assert.ok(maxPitch - minPitch > 0.035, `Natural wave pitch swing (${(maxPitch - minPitch).toFixed(3)} rad)`);
assert.ok(maxHeave - minHeave > 1.8, `Natural heave wave riding (${(maxHeave - minHeave).toFixed(2)} m)`);
assert.ok(maxSwayX - minSwayX > 0.8, `Orbital wave sway (${(maxSwayX - minSwayX).toFixed(2)} m)`);
assert.ok(overtopTotal > 0, `Wave height exceeded dipped gunwales (${overtopTotal} overtop events)`);
verify('VesselDynamics follows real Gerstner + rogue waves via 55-panel 3D Archimedes buoyancy');

// Verify right-handed roll/pitch torque sign directly against asymmetric crest
const stbdCrest = { active: true, dirX: -1, worldX: 32, worldZ: 0, widthX: 30, widthZ: 90, amplitude: 14.0 };
const stbdBuoy = evaluateVesselBuoyancy(0.0, stbdCrest);
assert.ok(stbdBuoy.roll > 0.03, `Starboard crest lifts +X side (+roll=${stbdBuoy.roll.toFixed(3)})`);
const bowCrest = { active: true, dirX: 1, worldX: 0, worldZ: -170, widthX: 80, widthZ: 50, amplitude: 14.0 };
const bowBuoy = evaluateVesselBuoyancy(0.0, bowCrest);
assert.ok(bowBuoy.pitch > 0.015, `Bow crest lifts -Z bow (+pitch=${bowBuoy.pitch.toFixed(3)})`);
verify('Buoyancy torque signs match Three.js right-handed +roll (+X up) and +pitch (-Z up)');

// Gerstner inverted surface evaluation returns bounded height + orbital velocity
const surf = evaluateOceanSurface(-28, 0, 5.0, testRogue);
const calmSurf = evaluateOceanSurface(-28, 0, 5.0, null);
assert.ok(surf.y - calmSurf.y > 12.0 && Number.isFinite(surf.vx) && Number.isFinite(surf.vz));
assert.equal(evaluateOceanHeight(-28, 0, 5.0, testRogue), surf.y);
verify('Inverted Gerstner evaluateOceanSurface evaluates crest heights and orbital velocities');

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

// 3) CargoVesselWorld + Real 2.5D Shallow-Water Simulation & Live Wetness Mask
const stubTex = new THREE.Texture();
const stubTextures = {
  deck: { albedo: stubTex, bump: stubTex, roughness: stubTex },
  hull: { albedo: stubTex, bump: stubTex, roughness: stubTex },
  container: { liveries: [stubTex, stubTex, stubTex, stubTex, stubTex, stubTex, stubTex, stubTex], bump: stubTex, roughness: stubTex },
  props: { crateAlbedo: stubTex, crateBump: stubTex, hazardAlbedo: stubTex, helipadAlbedo: stubTex },
};

const mockScene = new THREE.Scene();
const vesselWorld = new CargoVesselWorld(mockScene, stubTextures);
const mockCam = new THREE.PerspectiveCamera(65, 1.6, 0.2, 4200);
mockCam.position.set(0, 35, 170);

const sprayParticles = new WaveParticles25D(mockScene, 1800);
const deckWater = new DeckWaterSimulation(vesselWorld.vesselGroup, {
  spawnSplash: () => {},
  spawnSprayParticle: (...args) => sprayParticles.spawnDynamicSprite(...args, 1.4, 0.7, 1.0),
});
vesselWorld.attachWaterMaskTexture(deckWater.maskTex);
assert.equal(vesselWorld.stormUniforms.uWetnessMaskTex.value, deckWater.maskTex);

// Inject a real starboard wave overtop onto Main Deck at z = 20 and step with positive roll (+roll dips -X port)
const waterBuoy = {
  heave: 0,
  pitch: 0,
  roll: 0.22,
  yaw: 0,
  swayX: 0,
  swayZ: 0,
  swayAccelX: 0,
  swayAccelZ: 0,
  overtopEvents: [{ lx: 31.0, lz: 20.0, overflow: 3.5, inwardVx: -11.0, inwardVz: 1.5 }],
};

for (let s = 0; s < 65; s++) {
  deckWater.step(0.03, s * 0.03, s < 12 ? waterBuoy : { ...waterBuoy, overtopEvents: [] }, vesselWorld.vesselGroup, mockCam, 0.5, new THREE.Vector3(0, 1, 0));
}

const sloshSample = deckWater.sampleDeckWater(10.0, 20.0);
assert.ok(sloshSample.depth > 0.02, `2.5D wave sloshed across deck to x=10m (depth=${sloshSample.depth.toFixed(3)}m)`);
assert.ok(sloshSample.vx < -0.5, `Positive roll (+0.22) drove shallow water downhill toward port (-X, vx=${sloshSample.vx.toFixed(2)})`);
assert.ok(sloshSample.wetness > 0.7, `Live Wetness Mask soaked steel deck along wave track (${sloshSample.wetness.toFixed(2)})`);

let maxTexDepthByte = 0;
let maxTexWetByte = 0;
for (let i = 0; i < deckWater.texBytes.length; i += 4) {
  if (deckWater.texBytes[i] > maxTexDepthByte) maxTexDepthByte = deckWater.texBytes[i];
  if (deckWater.texBytes[i + 2] > maxTexWetByte) maxTexWetByte = deckWater.texBytes[i + 2];
}
assert.ok(maxTexDepthByte > 15 && maxTexWetByte === 255, 'RGBA maskTex encodes real water height and saturated wetness mask');
verify('ShallowWater25D propagates 2.5D waves across deck, updates live Wetness Mask, and drives displaced mesh');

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

// 5) Cargo pushed by real shallow-water waves + ship tilt plunges overboard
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

const testContainer = sim.spawnDeckCargoEntry({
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
  overtopEvents: [{ lx: -32.0, lz: 45.0, overflow: 4.0, inwardVx: 14.0, inwardVz: 0 }],
};

let sawLateralSlide = false;
let sawOverboardPlunge = false;
for (let step = 0; step < 300; step++) {
  const t = step * 0.03;
  vesselWorld.vesselGroup.position.set(maxRollBuoyancy.swayX, maxRollBuoyancy.heave, 0);
  vesselWorld.vesselGroup.rotation.set(maxRollBuoyancy.pitch, maxRollBuoyancy.yaw, maxRollBuoyancy.roll);
  deckWater.step(0.03, t, maxRollBuoyancy, vesselWorld.vesselGroup, mockCam, 0, null);
  sim.update(0.03, t, maxRollBuoyancy, deckWater, null);
  if (Math.abs(testContainer.vx) > 2.8) sawLateralSlide = true;
  if (testContainer.overboard) sawOverboardPlunge = true;
}

assert.ok(sawLateralSlide, 'Container slides across wet deck under tilt & shallow-water force');
assert.ok(sawOverboardPlunge, 'Sliding container breaks through breached gunwale at z=46 and plunges overboard');
assert.ok(splashCount > 0 && oceanRingCount > 0, `Overboard plunge spawned ${splashCount} splashes and ${oceanRingCount} sea rings`);
verify('Multi-deck cargo reacts to 2.5D shallow-water surge, slides, and plunges overboard');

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
verify('Drivable 4x4 traverses Below Deck (6.2m), wet Main Deck, and Bow Helipad');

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

console.log(`\nALL ${passed} STORM VESSEL RUN v4 VERIFICATIONS PASSED`);
