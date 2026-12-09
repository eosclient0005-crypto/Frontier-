// ShipVehicle.js — Drivable 4x4 Storm Deck Rescue vehicle running in vessel-local space
// with ship roll/pitch gravity coupling, wet-steel traction, rogue-wave hydroplaning,
// halogen storm headlights, amber strobe lightbar, and overboard splash/respawn.

import * as THREE from 'three';
import {
  DECK_Y,
  UPPER_DECK_Y,
  DECK_MAX_Z,
  FORECASTLE_MIN_Z,
  evaluateDeckElevation,
  evaluateDeckLocalBounds,
  queryMainDeckY,
  queryBulwarkAt,
} from './CargoVesselWorld.js';
import { evaluateOceanHeight } from './OceanShader.js';

const GRAVITY = 22.0;

function constructTruckVisuals() {
  const truck = new THREE.Group();
  const bodyGroup = new THREE.Group();
  truck.add(bodyGroup);

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x222930,
    roughness: 0.24,
    metalness: 0.72,
  });
  const rescueTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd46a1c,
    roughness: 0.3,
    metalness: 0.4,
  });
  const cageMat = new THREE.MeshStandardMaterial({
    color: 0x15181c,
    roughness: 0.42,
    metalness: 0.78,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0d1b24,
    roughness: 0.08,
    metalness: 0.9,
  });
  const tyreMat = new THREE.MeshStandardMaterial({
    color: 0x141618,
    roughness: 0.85,
    metalness: 0.1,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x5c6670,
    roughness: 0.35,
    metalness: 0.82,
  });

  // Lower chassis tub & flared wheel arches
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 4.7), armorMat);
  chassis.position.y = 0.82;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyGroup.add(chassis);

  // Rescue safety stripe along flanks
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.2, 4.1), rescueTrimMat);
  stripe.position.y = 0.88;
  bodyGroup.add(stripe);

  // Hood & armored cab
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.42, 1.55), armorMat);
  hood.position.set(0, 1.24, -1.25);
  hood.castShadow = true;
  bodyGroup.add(hood);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.82, 1.75), armorMat);
  cabin.position.set(0, 1.55, 0.22);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Angled windscreen + side glass
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.56, 0.08), glassMat);
  windshield.position.set(0, 1.56, -0.66);
  windshield.rotation.x = -0.34;
  bodyGroup.add(windshield);

  // Rear flatbed & tubular steel roll cage
  const bedWalls = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.52, 1.35), rescueTrimMat);
  bedWalls.position.set(0, 1.28, 1.55);
  bodyGroup.add(bedWalls);

  for (const sx of [-0.82, 0.82]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.55, 8), cageMat);
    bar.rotation.x = Math.PI / 2 - 0.35;
    bar.position.set(sx, 1.66, 1.48);
    bodyGroup.add(bar);
  }

  // Heavy front bull-bar bumper
  const bullBar = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.38, 0.35), cageMat);
  bullBar.position.set(0, 0.84, -2.42);
  bodyGroup.add(bullBar);

  // Roof amber strobe lightbar
  const amberLensMat = new THREE.MeshBasicMaterial({ color: 0xffaa22 });
  const strobeBar = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.16, 0.28), amberLensMat);
  strobeBar.position.set(0, 2.04, 0.15);
  bodyGroup.add(strobeBar);

  const roofStrobeLight = new THREE.PointLight(0xff9d24, 16, 26, 2);
  roofStrobeLight.position.set(0, 2.25, 0.15);
  bodyGroup.add(roofStrobeLight);

  // Twin bright halogen headlights & tail brake bars
  const headLensMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdff2ff,
    emissiveIntensity: 3.5,
  });
  const tailLensMat = new THREE.MeshStandardMaterial({
    color: 0xff2211,
    emissive: 0xff1e0e,
    emissiveIntensity: 1.8,
  });

  for (const sx of [-0.66, 0.66]) {
    const hLens = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.08), headLensMat);
    hLens.position.set(sx, 1.06, -2.35);
    bodyGroup.add(hLens);

    const tLens = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.08), tailLensMat);
    tLens.position.set(sx, 1.06, 2.36);
    bodyGroup.add(tLens);
  }

  // Twin real SpotLights attached to vehicle body
  const headSpotL = new THREE.SpotLight(0xeef6ff, 220, 95, Math.PI * 0.24, 0.55, 1.35);
  headSpotL.position.set(-0.66, 1.15, -2.3);
  headSpotL.target.position.set(-0.8, 0.4, -28);
  bodyGroup.add(headSpotL, headSpotL.target);

  const headSpotR = new THREE.SpotLight(0xeef6ff, 220, 95, Math.PI * 0.24, 0.55, 1.35);
  headSpotR.position.set(0.66, 1.15, -2.3);
  headSpotR.target.position.set(0.8, 0.4, -28);
  bodyGroup.add(headSpotR, headSpotR.target);

  // Rear nitro/turbo exhaust boost glow
  const boostGlowMat = new THREE.MeshBasicMaterial({
    color: 0x4cc9ff,
    transparent: true,
    opacity: 0.85,
  });
  const boostFlame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.1, 10), boostGlowMat);
  boostFlame.rotation.x = Math.PI / 2;
  boostFlame.position.set(0, 0.72, 2.75);
  boostFlame.visible = false;
  bodyGroup.add(boostFlame);

  // 4 Knobby Off-Road Wheels on Steering Knuckles
  const wheels = [];
  const wheelCoords = [
    [-1.08, 0.52, -1.48],
    [1.08, 0.52, -1.48],
    [-1.08, 0.52, 1.48],
    [1.08, 0.52, 1.48],
  ];
  for (let i = 0; i < 4; i++) {
    const knuckle = new THREE.Group();
    knuckle.position.set(wheelCoords[i][0], wheelCoords[i][1], wheelCoords[i][2]);

    const wheelSpinGroup = new THREE.Group();
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.42, 16), tyreMat);
    tyre.rotation.z = Math.PI / 2;
    tyre.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.44, 10), rimMat);
    rim.rotation.z = Math.PI / 2;

    wheelSpinGroup.add(tyre, rim);
    knuckle.add(wheelSpinGroup);
    truck.add(knuckle);
    wheels.push({ knuckle, wheelSpinGroup });
  }

  truck.userData = {
    bodyGroup,
    wheels,
    headSpotL,
    headSpotR,
    tailLensMat,
    roofStrobeLight,
    strobeBar,
    boostFlame,
  };
  return truck;
}

export class ShipVehicle {
  constructor(scene, vesselWorld, effectCallbacks = {}) {
    this.scene = scene;
    this.vesselWorld = vesselWorld;
    this.vesselGroup = vesselWorld.vesselGroup;
    this.spawnSplash = effectCallbacks.spawnSplash || (() => {});
    this.triggerOceanRing = effectCallbacks.triggerOceanRing || (() => {});
    this.spawnSprayParticle = effectCallbacks.spawnSprayParticle || (() => {});
    this.playImpactSound = effectCallbacks.playImpactSound || (() => {});

    this.x = 0;
    this.y = DECK_Y;
    this.z = 138.0;
    this.heading = Math.PI; // Faces forward (-Z toward the bow forecastle)
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.speed = 0;
    this.grounded = true;
    this.steerVisual = 0;
    this.wheelSpin = 0;
    this.pitch = 0;
    this.roll = 0;
    this.boostCharge = 1.0;
    this.boostActive = false;
    this.overboard = false;
    this.overboardTimer = 0;
    this.helipadReached = false;

    this.spheres = [
      { x: 0, z: 0, r: 1.05 },
      { x: 0, z: 0, r: 1.05 },
    ];

    this.truckGroup = constructTruckVisuals();
    this.reset();
  }

  forward() {
    return { x: Math.sin(this.heading), z: Math.cos(this.heading) };
  }

  syncSpheres() {
    const f = this.forward();
    this.spheres[0].x = this.x + f.x * 1.15;
    this.spheres[0].z = this.z + f.z * 1.15;
    this.spheres[1].x = this.x - f.x * 1.15;
    this.spheres[1].z = this.z - f.z * 1.15;
  }

  reset() {
    if (this.truckGroup.parent !== this.vesselGroup) {
      this.scene.remove(this.truckGroup);
      this.vesselGroup.add(this.truckGroup);
    }
    this.x = 0;
    this.z = 138.0;
    this.y = evaluateDeckElevation(this.x, this.z, DECK_Y + 0.5);
    this.heading = Math.PI;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.speed = 0;
    this.grounded = true;
    this.steerVisual = 0;
    this.pitch = 0;
    this.roll = 0;
    this.boostCharge = 1.0;
    this.boostActive = false;
    this.overboard = false;
    this.overboardTimer = 0;
    this.helipadReached = false;
    this.truckGroup.rotation.set(0, 0, 0);
    this.syncSpheres();
    this.updateVisuals(0, 0);
  }

  update(dt, time, input, buoyancy, deckWater, rogue) {
    if (this.overboard) {
      this.overboardTimer += dt;
      this.wVel.y -= 17.5 * dt;
      this.wPos.addScaledVector(this.wVel, dt);
      this.truckGroup.rotation.x += dt * 1.4;
      this.truckGroup.rotation.z += dt * 2.1;

      const seaY = evaluateOceanHeight(this.wPos.x, this.wPos.z, time, rogue);
      if (!this.splashed && this.wPos.y <= seaY + 0.4) {
        this.splashed = true;
        this.spawnSplash(this.wPos.x, seaY, this.wPos.z, 1.4, 40);
        this.triggerOceanRing(this.wPos.x, this.wPos.z, 1.3);
        this.playImpactSound(2.5, 9.0);
        this.wVel.y *= -0.15;
        this.wVel.multiplyScalar(0.35);
      }
      if (this.splashed) {
        this.wVel.y += (seaY - 0.6 - this.wPos.y) * 4.5 * dt;
        this.wVel.multiplyScalar(Math.exp(-2.8 * dt));
      }
      this.truckGroup.position.copy(this.wPos);

      if (this.overboardTimer > 1.85) {
        this.reset();
      }
      return;
    }

    const fwd = this.forward();
    let vForward = this.vx * fwd.x + this.vz * fwd.z;
    let vLatX = this.vx - vForward * fwd.x;
    let vLatZ = this.vz - vForward * fwd.z;

    // Sample ship deck slope (Below Deck Hold ramps, Above Deck Skyway ramps, & Bow Forecastle Ramp!)
    const hAhead = evaluateDeckElevation(this.x + fwd.x * 2.0, this.z + fwd.z * 2.0, this.y);
    const hBehind = evaluateDeckElevation(this.x - fwd.x * 2.0, this.z - fwd.z * 2.0, this.y);
    const slope = THREE.MathUtils.clamp((hAhead - hBehind) / 4.0, -0.5, 0.5);

    // Overdrive turbo boost
    const wantsBoost = Boolean(input.boost && input.throttle > 0 && this.boostCharge > 0.04);
    this.boostActive = wantsBoost;
    this.boostCharge = wantsBoost
      ? Math.max(0, this.boostCharge - dt * 0.35)
      : Math.min(1, this.boostCharge + dt * 0.25);

    const boostMult = wantsBoost ? 1.55 : 1.0;
    const accel = 26.0 * boostMult;
    const brake = 38.0;
    const maxFwd = wantsBoost ? 54.0 : 38.0;
    const maxRev = 16.0;

    if (input.throttle > 0) {
      vForward += accel * input.throttle * dt * (vForward < 0 ? 2.4 : 1.0);
    }
    if (input.brake > 0) {
      if (vForward > 0.4) vForward -= brake * input.brake * dt;
      else vForward = Math.max(-maxRev, vForward - 16.0 * input.brake * dt);
    }

    if (this.grounded) {
      vForward -= slope * 9.5 * dt;
    }
    vForward -= vForward * 0.20 * dt + Math.sign(vForward) * 0.35 * dt;
    if (Math.abs(vForward) < 0.1 && input.throttle === 0 && input.brake === 0) vForward = 0;
    vForward = THREE.MathUtils.clamp(vForward, -maxRev, maxFwd);

    // Steering & real shallow-water hydroplaning + wet steel grip
    const steerTarget = (input.steer * 0.62) / (1.0 + Math.abs(vForward) * 0.032);
    this.steerVisual += (steerTarget - this.steerVisual) * Math.min(1, dt * 11.0);

    let waveHydroplane = 0;
    let washPushX = 0;
    let washPushZ = 0;
    if (
      deckWater &&
      typeof deckWater.sampleDeckWater === 'function' &&
      this.y >= DECK_Y - 1.5 &&
      this.y < UPPER_DECK_Y - 1.5
    ) {
      const sw = deckWater.sampleDeckWater(this.x, this.z);
      if (sw.depth > 0.05) {
        waveHydroplane = Math.min(0.68, sw.depth * 0.65 + sw.wetness * 0.16);
        const waterCoupling = Math.min(1.5, sw.depth) * 9.5;
        washPushX = (sw.vx - this.vx) * waterCoupling;
        washPushZ = (sw.vz - this.vz) * waterCoupling;
        if (Math.abs(vForward) > 6.0 && Math.random() < 0.35) {
          this.vesselGroup.updateMatrixWorld();
          const sprayPt = new THREE.Vector3(this.x, this.y + 0.3, this.z).applyMatrix4(this.vesselGroup.matrixWorld);
          this.spawnSprayParticle(sprayPt.x, sprayPt.y, sprayPt.z, (Math.random() - 0.5) * 4, 2.8, (Math.random() - 0.5) * 4, 0.9, 0.45, 1.0);
        }
      } else {
        waveHydroplane = Math.max(0, (sw.wetness - 0.35) * 0.38);
      }
    }

    const nominalGrip = input.handbrake ? 4.2 : 8.8;
    const wetGrip = nominalGrip * (1.0 - waveHydroplane);

    if (Math.abs(vForward) > 0.08 && this.grounded) {
      const yawRate = (vForward / 2.6) * Math.tan(this.steerVisual) * (input.handbrake ? 1.3 : 1.0);
      this.heading -= yawRate * dt;
    }

    const latDecay = Math.exp(-(this.grounded ? wetGrip : 0.45) * dt);
    vLatX *= latDecay;
    vLatZ *= latDecay;

    const nextFwd = this.forward();
    this.vx = nextFwd.x * vForward + vLatX;
    this.vz = nextFwd.z * vForward + vLatZ;

    // Couple ship roll/pitch/sway gravity onto wet steel deck!
    if (this.grounded) {
      const tiltAccelX = -12.5 * Math.sin(buoyancy.roll) - (buoyancy.swayAccelX || 0) * 0.7 + washPushX;
      const tiltAccelZ = 11.5 * Math.sin(buoyancy.pitch) - (buoyancy.swayAccelZ || 0) * 0.7 + washPushZ;
      this.vx += tiltAccelX * dt;
      this.vz += tiltAccelZ * dt;
    }

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.speed = vForward;

    // Multi-level elevation tracking (Below Deck 6.2m <-> Main Deck 14.2m <-> Above Deck 21.8m <-> Forecastle 18.8m)
    const groundY = evaluateDeckElevation(this.x, this.z, this.y);
    if (this.y <= groundY + 0.15 && this.vy <= 0.25) {
      this.y = groundY;
      this.vy = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y <= groundY) {
        this.y = groundY;
        this.vy = 0;
        this.grounded = true;
      }
    }

    // Below-Deck Hold ceiling clearance check
    if (this.y < DECK_Y - 1.2) {
      const roofY = queryMainDeckY(this.x, this.z);
      if (roofY !== null && this.y > roofY - 2.3) {
        this.y = roofY - 2.3;
        this.vy = Math.min(0, this.vy);
      }
    }

    // Stern & Bow longitudinal deck clamping
    if (this.z > DECK_MAX_Z - 1.5) {
      this.z = DECK_MAX_Z - 1.5;
      this.vz = Math.min(0, this.vz);
    }
    if (this.z < FORECASTLE_MIN_Z + 1.8) {
      this.z = FORECASTLE_MIN_Z + 1.8;
      this.vz = Math.max(0, this.vz);
    }

    // Check lateral bulwark collision vs breached overboard spillways (Main Deck outer edge)
    const halfW = evaluateDeckLocalBounds(this.z);
    if (this.y >= DECK_Y - 1.8 && Math.abs(this.x) + 1.05 > halfW) {
      const side = Math.sign(this.x);
      if (queryBulwarkAt(this.z) && this.y < DECK_Y + 1.45) {
        this.x = side * (halfW - 1.05);
        this.vx = -this.vx * 0.35;
      } else if (Math.abs(this.x) > halfW + 0.65) {
        // Slid or drove overboard!
        this.vesselGroup.updateMatrixWorld();
        const worldPos = new THREE.Vector3(this.x, this.y, this.z).applyMatrix4(this.vesselGroup.matrixWorld);
        const worldQuat = new THREE.Quaternion().setFromEuler(this.truckGroup.rotation);
        worldQuat.premultiply(this.vesselGroup.quaternion);

        this.vesselGroup.remove(this.truckGroup);
        this.scene.add(this.truckGroup);
        this.truckGroup.position.copy(worldPos);
        this.truckGroup.quaternion.copy(worldQuat);

        this.wPos = worldPos;
        this.wVel = new THREE.Vector3(this.vx, 1.5, this.vz).applyQuaternion(this.vesselGroup.quaternion);
        this.splashed = false;
        this.overboard = true;
        this.overboardTimer = 0;
        return;
      }
    }

    // 4-point ramp pitch & roll alignment across all 3 deck levels
    const rx = -nextFwd.z;
    const rz = nextFwd.x;
    const hF = evaluateDeckElevation(this.x + nextFwd.x * 1.4, this.z + nextFwd.z * 1.4, this.y);
    const hR = evaluateDeckElevation(this.x - nextFwd.x * 1.4, this.z - nextFwd.z * 1.4, this.y);
    const hL = evaluateDeckElevation(this.x - rx * 0.9, this.z - rz * 0.9, this.y);
    const hRt = evaluateDeckElevation(this.x + rx * 0.9, this.z + rz * 0.9, this.y);
    const k = Math.min(1, dt * (this.grounded ? 12 : 3));
    this.pitch += (THREE.MathUtils.clamp(Math.atan2(hR - hF, 2.8), -0.55, 0.55) - this.pitch) * k;
    this.roll += (THREE.MathUtils.clamp(Math.atan2(hRt - hL, 1.8), -0.45, 0.45) - this.roll) * k;

    // Emit subtle wet tyre spray roost on deck when driving fast
    if (this.grounded && Math.abs(vForward) > 9.0 && Math.random() < 0.45) {
      this.vesselGroup.updateMatrixWorld();
      const rearLocal = new THREE.Vector3(
        this.x - nextFwd.x * 1.7 + (Math.random() - 0.5) * 1.5,
        this.y + 0.35,
        this.z - nextFwd.z * 1.7 + (Math.random() - 0.5) * 1.5
      );
      rearLocal.applyMatrix4(this.vesselGroup.matrixWorld);
      this.spawnSprayParticle(
        rearLocal.x,
        rearLocal.y,
        rearLocal.z,
        (Math.random() - 0.5) * 4.0 + 4.0,
        2.5 + Math.random() * 2.5,
        (Math.random() - 0.5) * 4.0,
        0.38,
        0.72,
        0.84,
        0.90
      );
    }

    // Celebrate reaching the Bow Forecastle Helipad with emerald deck beacon burst (no UI)
    if (!this.helipadReached && this.z < -182.0 && Math.abs(this.x) < 10.5 && this.y > DECK_Y + 3.2) {
      this.helipadReached = true;
      this.vesselGroup.updateMatrixWorld();
      const heliWorld = new THREE.Vector3(0, this.y + 1.4, -192.0).applyMatrix4(this.vesselGroup.matrixWorld);
      this.spawnSplash(heliWorld.x, heliWorld.y, heliWorld.z, 1.35, 36);
    }

    this.syncSpheres();
    this.wheelSpin += (vForward / 0.52) * dt;
    this.updateVisuals(dt, time, input.brake > 0);
  }

  updateVisuals(dt, time, braking = false) {
    this.truckGroup.position.set(this.x, this.y, this.z);
    const f0 = this.forward();
    this.truckGroup.rotation.order = 'YXZ';
    this.truckGroup.rotation.y = Math.atan2(-f0.x, -f0.z);
    this.truckGroup.rotation.x = this.pitch;

    const latVel = this.vx * f0.z - this.vz * f0.x;
    this.truckGroup.rotation.z = THREE.MathUtils.clamp(latVel * 0.014, -0.08, 0.08) + this.roll;

    const { wheels, roofStrobeLight, strobeBar, tailLensMat, boostFlame } = this.truckGroup.userData;
    for (let i = 0; i < wheels.length; i++) {
      wheels[i].wheelSpinGroup.rotation.x = -this.wheelSpin;
      if (i < 2) {
        wheels[i].knuckle.rotation.y = -this.steerVisual * 0.9;
      }
    }

    const strobePulse = Math.pow(Math.max(0, Math.sin(time * 9.5)), 6);
    roofStrobeLight.intensity = 2.0 + strobePulse * 24.0;
    strobeBar.scale.y = 0.85 + strobePulse * 0.35;
    tailLensMat.emissiveIntensity = braking ? 4.2 : 1.6;
    boostFlame.visible = this.boostActive;
    if (boostFlame.visible) {
      boostFlame.scale.set(1, 0.85 + Math.random() * 0.55, 1);
    }
  }
}
