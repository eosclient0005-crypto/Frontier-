// simulation.test.mjs — End-to-end Node physics validation for Storm Vessel Run:
// verifies stronger storm waves driving both left/right roll & front bow pitching,
// multi-layered 2.5D ocean splashes (water curtain + Voronoi droplets + mist veil),
// strictly deck-contained 2.5D shallow water (only near front bow pitch-ins & side splash zones,
// never outside deck), watertight OceanSurface seal, live Wetness Mask, volumetric lightning,
// wave-driven left/right cargo sliding, and 4x4 multi-deck driving.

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

// 1) Stronger waves produce both strong left/right roll AND front pitching + hull splash impacts
const dynamics = new VesselDynamics();
let minRoll = 999;
let maxRoll = -999;
let minPitch = 999;
let maxPitch = -999;
let minHeave = 999;
let maxHeave = -999;
let minSwayX = 999;
let maxSwayX = -999;
let oceanSplashCount = 0;
let bowPitchEntries = 0;

for (let step = 0; step < 600; step++) {
  const t = step * 0.05;
  const b = dynamics.step(0.05, t, null);
  minRoll = Math.min(minRoll, b.roll);
  maxRoll = Math.max(maxRoll, b.roll);
  minPitch = Math.min(minPitch, b.pitch);
  maxPitch = Math.max(maxPitch, b.pitch);
  minHeave = Math.min(minHeave, b.heave);
  maxHeave = Math.max(maxHeave, b.heave);
  minSwayX = Math.min(minSwayX, b.swayX);
  maxSwayX = Math.max(maxSwayX, b.swayX);
  oceanSplashCount += b.splashImpacts.length;
  for (let i = 0; i < b.deckSplashEntries.length; i++) {
    if (b.deckSplashEntries[i].lz < -140) bowPitchEntries++;
  }
}

assert.ok(minRoll < -0.15 && maxRoll > 0.15, `Strong left/right wave roll (${minRoll.toFixed(3)}..${maxRoll.toFixed(3)} rad)`);
assert.ok(minPitch < -0.06 && maxPitch > 0.06, `Bow pitch-down & pitch-up motion (${minPitch.toFixed(3)}..${maxPitch.toFixed(3)} rad)`);
assert.ok(maxHeave - minHeave > 4.0, `Strong heave wave riding (${(maxHeave - minHeave).toFixed(2)} m)`);
assert.ok(maxSwayX - minSwayX > 3.0, `Strong lateral orbital wave sway (${(maxSwayX - minSwayX).toFixed(2)} m)`);
assert.ok(oceanSplashCount > 40, `Ocean waves slamming hull/bow trigger ${oceanSplashCount} splash impact sites`);
assert.ok(bowPitchEntries > 0, `Bow pitch-down dips admit front 2.5D deck water (${bowPitchEntries} bow entries)`);
verify('VesselDynamics produces strong roll & front bow pitching, hull splash impacts, and bow pitch-in water');

// Verify right-handed roll/pitch torque signs independently of STORM_WAVES phase at t=0
const calmZeroBuoy = evaluateVesselBuoyancy(0.0, null);
const stbdCrest = { active: true, dirX: -1, worldX: 32, worldZ: 0, widthX: 30, widthZ: 90, amplitude: 16.0 };
const stbdBuoy = evaluateVesselBuoyancy(0.0, stbdCrest);
assert.ok(stbdBuoy.roll > calmZeroBuoy.roll + 0.03, `Starboard crest lifts +X side (delta=${(stbdBuoy.roll - calmZeroBuoy.roll).toFixed(3)})`);
const bowCrest = { active: true, dirX: 1, worldX: 0, worldZ: -170, widthX: 80, widthZ: 50, amplitude: 16.0 };
const bowBuoy = evaluateVesselBuoyancy(0.0, bowCrest);
assert.ok(bowBuoy.pitch > calmZeroBuoy.pitch + 0.015, `Bow crest lifts -Z bow (delta=${(bowBuoy.pitch - calmZeroBuoy.pitch).toFixed(3)})`);
verify('Buoyancy torque signs match Three.js right-handed +roll (+X up) and +pitch (-Z up)');

// Watertight OceanSurface cutout seals hull & deck against external ocean waves
const mockScene = new THREE.Scene();
const ocean = new OceanSurface(mockScene);
assert.ok(ocean.surface.material.fragmentShader.includes('hullBeamSeal') && ocean.surface.material.fragmentShader.includes('discard;'));
assert.equal(evaluateOceanHeight(-28, 0, 5.0, null), evaluateOceanSurface(-28, 0, 5.0, null).y);
verify('OceanSurface shader seals watertight hull cutout so external ocean never bleeds onto deck');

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

// 3) Layered 2.5D Ocean Splash Particles (Water Curtain Jets + Voronoi Droplets + Mist Veil)
const mockCam = new THREE.PerspectiveCamera(65, 1.6, 0.2, 4200);
mockCam.position.set(0, 35, 170);
const stubTex = new THREE.Texture();
const stubTextures = {
  deck: { albedo: stubTex, bump: stubTex, roughness: stubTex },
  hull: { albedo: stubTex, bump: stubTex, roughness: stubTex },
  container: { liveries: [stubTex, stubTex, stubTex, stubTex, stubTex, stubTex, stubTex, stubTex], bump: stubTex, roughness: stubTex },
  props: { crateAlbedo: stubTex, crateBump: stubTex, hazardAlbedo: stubTex, helipadAlbedo: stubTex },
};
const vesselWorld = new CargoVesselWorld(mockScene, stubTextures);
const sprayParticles = new WaveParticles25D(mockScene, 2600);
sprayParticles.spawnLayeredOceanSplash(-35, 10, -170, -0.4, 0.6, 1.4, true);
sprayParticles.update(0.03, 1.0, mockCam, vesselWorld.vesselGroup, null, 0.5, new THREE.Vector3(0, 1, 0));

let layer0Count = 0;
let layer1Count = 0;
let layer3Count = 0;
for (let i = 0; i < sprayParticles.maxCount; i++) {
  if (sprayParticles.lifeArr[i] > 0) {
    if (sprayParticles.modeArr[i] < 0.5) layer0Count++;
    else if (sprayParticles.modeArr[i] < 1.5) layer1Count++;
    else if (sprayParticles.modeArr[i] >= 2.5) layer3Count++;
  }
}
assert.ok(layer0Count >= 4 && layer1Count >= 6 && layer3Count >= 3, `Layered splash counts: curtains=${layer0Count}, droplets=${layer1Count}, mist=${layer3Count}`);
assert.ok(sprayParticles.billboardCloud.material.fragmentShader.includes('voronoiDroplets'), 'Voronoi multi-droplet shader active');
verify('WaveParticles25D renders 3-layer detailed ocean splashes (water curtains, Voronoi droplets, mist veil)');

// 4) Strictly Deck-Contained 2.5D Shallow Water ONLY on Deck + Live Wetness Mask
const deckWater = new DeckWaterSimulation(vesselWorld.vesselGroup, {
  spawnSplash: () => {},
  spawnSprayParticle: (...args) => sprayParticles.spawnDynamicSprite(...args, 1.4, 0.7, 1.0),
});
vesselWorld.attachWaterMaskTexture(deckWater.maskTex);
assert.ok(deckWater.waterSurface.material.fragmentShader.includes('deckHalfBoundF'), 'Deck 2.5D water shader clips strictly to deck bounds');

// Inject front bow pitch-in water and verify it flows aft on deck while outside-hull boundaries remain 0
const bowPitchBuoy = {
  heave: 0,
  pitch: 0.14,
  roll: 0.0,
  yaw: 0,
  swayX: 0,
  swayZ: 0,
  swayAccelX: 0,
  swayAccelZ: 0,
  deckSplashEntries: [{ lx: 0, lz: -152, overflow: 1.8, inwardVx: 0, inwardVz: 14.0 }],
};
for (let s = 0; s < 55; s++) {
  deckWater.step(0.03, s * 0.03, s < 14 ? bowPitchBuoy : { ...bowPitchBuoy, deckSplashEntries: [] }, vesselWorld.vesselGroup, mockCam, 0.4, new THREE.Vector3(0, 1, 0));
}
const frontDeckSample = deckWater.sampleDeckWater(0, -142);
assert.ok(frontDeckSample.depth > 0.02, `Front bow pitch-in water flows aft onto forward deck (depth=${frontDeckSample.depth.toFixed(3)}m)`);
assert.ok(frontDeckSample.wetness > 0.65, `Wetness Mask active on forward splash deck (${frontDeckSample.wetness.toFixed(2)})`);

// Verify outside tapered bow (x=31 at z=-152 where bound is ~29.4m) has strictly zero water!
const outsideCell = deckWater.worldLocalToCell(32.5, -152);
assert.equal(deckWater.depth[outsideCell.j * deckWater.nx + outsideCell.i], 0, 'Zero 2.5D water outside tapered bow deck bounds');
verify('ShallowWater25D simulates 2.5D water strictly inside deck (bow pitch-in & splash zones) with Wetness Mask');

// 5) Volumetric 3D Lightning Ribbons & Cloud Flash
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

// 6) Wave-driven left/right sliding deck cargo + overboard plunge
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
  deckWater.step(0.03, t, b, vesselWorld.vesselGroup, mockCam, 0, null);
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
  deckSplashEntries: [{ lx: -31.0, lz: 45.0, overflow: 1.8, inwardVx: 11.0, inwardVz: 0 }],
};
let sawOverboardPlunge = false;
for (let step = 0; step < 300; step++) {
  const t = step * 0.03;
  vesselWorld.vesselGroup.position.set(maxRollBuoyancy.swayX, maxRollBuoyancy.heave, 0);
  vesselWorld.vesselGroup.rotation.set(maxRollBuoyancy.pitch, maxRollBuoyancy.yaw, maxRollBuoyancy.roll);
  deckWater.step(0.03, t, maxRollBuoyancy, vesselWorld.vesselGroup, mockCam, 0, null);
  sim.update(0.03, t, maxRollBuoyancy, deckWater, null);
  if (breachContainer.overboard) sawOverboardPlunge = true;
}
assert.ok(sawOverboardPlunge, 'Sliding container breaks through breached gunwale at z=46 and plunges overboard');
assert.ok(splashCount > 0 && oceanRingCount > 0, `Overboard plunge spawned ${splashCount} splashes and ${oceanRingCount} sea rings`);
verify('Sliding deck cargo reacts to localized splash wash, exits spillway, and triggers layered sea splashes');

// 7) Drivable 4x4 traverses Below Deck (6.2m), Main Deck, Bow Helipad (18.8m), & Above Deck (21.8m)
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
