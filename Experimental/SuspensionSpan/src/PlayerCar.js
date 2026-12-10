// PlayerCar.js — Drivable highway coupe with crisp high-speed steering, handbrake drift,
// suspension roll/pitch on inter-deck ramps and bridge joints, physical barrier collisions,
// ramp-driven Upper <-> Lower deck transitions, and instant toggleable deck transfer.

import * as THREE from '../vendor/three.webgpu.js';
import {
  UPPER_DECK_Y,
  LOWER_DECK_Y,
  ROAD_HALF_WIDTH,
  evaluateRampAt,
  evaluateRoadElevation,
} from './SpanGenerator.js';

export class PlayerCar {
  constructor(scene, blueprint) {
    this.scene = scene;
    this.blueprint = blueprint;

    this.carGroup = new THREE.Group();
    this.carGroup.name = 'PlayerCoupe';
    this.bodyPivot = new THREE.Group();
    this.carGroup.add(this.bodyPivot);

    this.wheelHubs = [];
    this.frontKnuckles = [];
    this.brakeMat = null;

    this.constructCarVisual();
    scene.add(this.carGroup);

    this.reset();
  }

  constructCarVisual() {
    const paintMat = new THREE.MeshStandardMaterial({
      color: 0xe64522,
      roughness: 0.22,
      metalness: 0.72,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.58,
      metalness: 0.35,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0f1822,
      roughness: 0.1,
      metalness: 0.9,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x15171a,
      roughness: 0.86,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xd0d6dc,
      roughness: 0.25,
      metalness: 0.88,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xeef6ff,
      emissiveIntensity: 3.0,
    });
    this.brakeMat = new THREE.MeshStandardMaterial({
      color: 0xb51812,
      emissive: 0xff1f12,
      emissiveIntensity: 0.8,
    });

    // Sculpted coupe lower chassis & front splitter
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.56, 4.62), paintMat);
    chassis.position.set(0, 0.62, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.bodyPivot.add(chassis);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.12, 4.78), trimMat);
    splitter.position.set(0, 0.34, 0);
    splitter.castShadow = true;
    this.bodyPivot.add(splitter);

    // Aerodynamic canopy cabin + hood vents
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.52, 2.25), glassMat);
    cabin.position.set(0, 1.1, 0.22);
    cabin.castShadow = true;
    this.bodyPivot.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.1, 1.55), paintMat);
    roof.position.set(0, 1.36, 0.26);
    this.bodyPivot.add(roof);

    // Racing rear wing spoiler
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.08, 0.34), trimMat);
    wingBlade.position.set(0, 1.2, 2.08);
    wingBlade.rotation.x = 0.14;
    wingBlade.castShadow = true;
    this.bodyPivot.add(wingBlade);

    for (const sx of [-0.62, 0.62]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.22), trimMat);
      strut.position.set(sx, 1.02, 2.05);
      this.bodyPivot.add(strut);

      // Headlights & Taillights
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.1), headMat);
      hl.position.set(sx * 1.15, 0.65, -2.31);
      this.bodyPivot.add(hl);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.1), this.brakeMat);
      tl.position.set(sx * 1.1, 0.72, 2.31);
      this.bodyPivot.add(tl);
    }

    // 4 wheels with independent steering knuckles on front axle (-Z forward)
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.32, 16);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const alloyRimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.34, 10);
    alloyRimGeo.rotateZ(Math.PI * 0.5);

    const wheelCoords = [
      { x: -0.94, z: -1.42, front: true },
      { x: 0.94, z: -1.42, front: true },
      { x: -0.96, z: 1.44, front: false },
      { x: 0.96, z: 1.44, front: false },
    ];

    for (const wc of wheelCoords) {
      const knuckle = new THREE.Group();
      knuckle.position.set(wc.x, 0.36, wc.z);
      const wheelRot = new THREE.Group();
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.castShadow = true;
      const rim = new THREE.Mesh(alloyRimGeo, rimMat);
      wheelRot.add(tire, rim);
      knuckle.add(wheelRot);
      this.carGroup.add(knuckle);

      this.wheelHubs.push(wheelRot);
      if (wc.front) this.frontKnuckles.push(knuckle);
    }
  }

  reset(startDeck = 'upper') {
    const startZ = this.blueprint ? this.blueprint.anchorZ + 45 : 940;
    this.deck = startDeck === 'lower' ? 'lower' : 'upper';
    this.x = 6.5;
    this.y = this.deck === 'upper' ? UPPER_DECK_Y : LOWER_DECK_Y;
    this.z = startZ;
    this.heading = 0; // 0 = -Z Northbound across the suspension span
    this.speed = 0;
    this.vx = 0;
    this.vz = 0;
    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.susPitch = 0;
    this.susRoll = 0;
    this.bounceY = 0;
    this.bounceVel = 0;
    this.rampPitch = 0;
    this.rampActive = false;
    this.dirForwardSign = 1;
    this.syncWorldTransform();
  }

  toggleDeck() {
    this.deck = this.deck === 'upper' ? 'lower' : 'upper';
    this.y = this.deck === 'upper' ? UPPER_DECK_Y : LOWER_DECK_Y;
    this.bounceY = 0.25;
    this.bounceVel = -2.2;
    this.rampActive = false;
    // Clamp inside main roadway if triggered while on an outer transfer ramp edge
    if (this.x > ROAD_HALF_WIDTH - 1.2) this.x = 9.4;
    if (this.x < -(ROAD_HALF_WIDTH - 1.2)) this.x = -9.4;
    this.syncWorldTransform();
    return this.deck;
  }

  update(dt, inputData, traffic = null) {
    const throttle = inputData.throttle || 0;
    const brake = inputData.brake || 0;
    const steerInput = inputData.steer || 0;
    const handbrake = Boolean(inputData.handbrake);
    const boost = Boolean(inputData.boost);

    // Steering response scales smoothly with speed
    const targetSteer = steerInput * (handbrake ? 0.52 : 0.42) * (1.0 - Math.min(0.55, Math.abs(this.speed) / 95));
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 11.0);

    // Longitudinal acceleration & braking
    const topSpeed = boost ? 68.0 : 54.0; // ~245 km/h boost / ~195 km/h cruise
    const maxReverse = 18.0;
    const accelPower = boost ? 34.0 : 24.5;

    if (throttle > 0.05) {
      if (this.speed < 0) {
        this.speed += 44.0 * dt;
      } else {
        const taper = 1.0 - Math.pow(Math.min(1, this.speed / topSpeed), 1.6);
        this.speed += accelPower * throttle * Math.max(0.15, taper) * dt;
      }
    } else if (brake > 0.05) {
      if (this.speed > 1.2) {
        this.speed -= 48.0 * brake * dt;
      } else {
        this.speed = Math.max(-maxReverse, this.speed - 16.0 * brake * dt);
      }
    } else {
      // Aerodynamic + rolling drag
      const drag = 0.35 + Math.abs(this.speed) * 0.008;
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), drag * 4.5 * dt);
    }

    if (handbrake) {
      this.speed *= Math.exp(-2.8 * dt);
    }

    // Integrate heading from bicycle steering geometry (-Z = forward at heading 0)
    const speedFactor = Math.min(1, Math.abs(this.speed) / 6.0);
    const turnDir = this.speed >= -0.2 ? 1 : -1;
    const yawRate = this.steerAngle * 2.55 * speedFactor * turnDir * (handbrake ? 1.35 : 1.0);
    this.heading += yawRate * dt;

    // Combine forward drive & lateral drift slip
    const fwdX = -Math.sin(this.heading);
    const fwdZ = -Math.cos(this.heading);
    const targetVx = fwdX * this.speed;
    const targetVz = fwdZ * this.speed;
    const gripFactor = handbrake ? 2.6 : 9.2;
    this.vx += (targetVx - this.vx) * Math.min(1, gripFactor * dt);
    this.vz += (targetVz - this.vz) * Math.min(1, gripFactor * dt);

    const prevZ = this.z;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.dirForwardSign = fwdZ < 0 ? 1 : -1;

    // Keep within highway bridge length bounds
    const maxRoadZ = this.blueprint.approachEndZ - 8;
    if (this.z < -maxRoadZ) {
      this.z = -maxRoadZ;
      this.vz = Math.max(0, this.vz);
      this.speed = 0;
    } else if (this.z > maxRoadZ) {
      this.z = maxRoadZ;
      this.vz = Math.min(0, this.vz);
      this.speed = 0;
    }

    // Physical Ramp Traversal & Deck Elevation Tracking
    const rampCheck = evaluateRampAt(this.blueprint, this.x, this.z, this.y);
    if (rampCheck.onRamp && Math.abs(this.x) >= ROAD_HALF_WIDTH - 0.5) {
      this.rampActive = true;
      const prevY = this.y;
      this.y = rampCheck.y;
      this.deck = this.y > (UPPER_DECK_Y + LOWER_DECK_Y) * 0.5 ? 'upper' : 'lower';
      const dy = this.y - prevY;
      const dzStep = Math.abs(this.z - prevZ);
      if (dzStep > 0.01) {
        const targetSlopePitch = Math.atan2(dy, Math.max(0.05, dzStep)) * Math.sign(fwdZ) * -1;
        this.rampPitch += (targetSlopePitch - this.rampPitch) * Math.min(1, dt * 8);
      }
    } else {
      if (this.rampActive) {
        // Exited ramp cleanly back onto whichever deck level we arrived at
        this.deck = this.y > (UPPER_DECK_Y + LOWER_DECK_Y) * 0.5 ? 'upper' : 'lower';
        this.rampActive = false;
      }
      const surf = evaluateRoadElevation(this.blueprint, this.x, this.z, this.y, this.deck);
      this.y += (surf.y - this.y) * Math.min(1, dt * 14);
      this.rampPitch += (0 - this.rampPitch) * Math.min(1, dt * 10);
    }

    // Outer guardrails + ramp outer wall containment
    let minAllowedX = -(ROAD_HALF_WIDTH - 1.15);
    let maxAllowedX = ROAD_HALF_WIDTH - 1.15;

    for (const ramp of this.blueprint.transferRamps) {
      const zLo = Math.min(ramp.zStart, ramp.zEnd);
      const zHi = Math.max(ramp.zStart, ramp.zEnd);
      const flareDist = 26.0;
      if (this.z >= zLo - flareDist && this.z <= zHi + flareDist) {
        let flareT = 1.0;
        if (this.z < zLo) flareT = Math.max(0, 1 - (zLo - this.z) / flareDist);
        else if (this.z > zHi) flareT = Math.max(0, 1 - (this.z - zHi) / flareDist);
        const flaredEdge = (ROAD_HALF_WIDTH - 1.15) + (19.4 - (ROAD_HALF_WIDTH - 1.15)) * flareT;
        if (ramp.sideSign > 0) maxAllowedX = Math.max(maxAllowedX, flaredEdge);
        else minAllowedX = Math.min(minAllowedX, -flaredEdge);
      }
    }

    if (this.x < minAllowedX) {
      this.x = minAllowedX;
      this.vx = Math.max(0, this.vx * -0.25);
      this.speed *= 0.92;
    } else if (this.x > maxAllowedX) {
      this.x = maxAllowedX;
      this.vx = Math.min(0, this.vx * -0.25);
      this.speed *= 0.92;
    }

    // Center Jersey median barrier collision (skipping 30m emergency breaks every 320m)
    const mod320 = Math.abs(this.z % 320);
    if (!this.rampActive && mod320 > 14 && Math.abs(this.x) < 1.55) {
      const side = this.x >= 0 ? 1 : -1;
      this.x = side * 1.55;
      this.vx = side * Math.abs(this.vx) * 0.3;
      this.speed *= 0.93;
    }

    // Construction zone barrier & work-equipment deflections
    for (const wz of this.blueprint.workZones) {
      if (wz.deck !== this.deck) continue;
      if (this.z >= wz.zMin - 1.5 && this.z <= wz.zMax + 1.5) {
        const edgeX = wz.xCenter < 0 ? wz.xCenter + wz.xHalf : wz.xCenter - wz.xHalf;
        if (Math.abs(this.x - wz.xCenter) < wz.xHalf + 0.85) {
          // Push out toward open lane side cleanly unless driving through steel trench gap
          const pushDir = wz.xCenter > 0 ? -1 : 1;
          this.x = edgeX + pushDir * 1.05;
          this.vx = pushDir * 3.0;
          this.speed *= 0.85;
        }
      }
    }

    // Traffic vehicle-to-player collisions
    if (traffic && !this.rampActive) {
      const hits = traffic.resolvePlayerCollision(this);
      if (hits > 0) {
        this.bounceVel = Math.max(this.bounceVel, 1.8);
      }
    }

    // Suspension bounce on bridge expansion joints (every 40 m) & spring recovery
    const prevJoint = Math.floor(prevZ / 40);
    const currJoint = Math.floor(this.z / 40);
    if (prevJoint !== currJoint && Math.abs(this.speed) > 12) {
      this.bounceVel += 0.65;
    }
    const bounceAcc = -this.bounceY * 46.0 - this.bounceVel * 9.5;
    this.bounceVel += bounceAcc * dt;
    this.bounceY += this.bounceVel * dt;

    // Dynamic body weight transfer roll & pitch
    const targetRoll = -this.steerAngle * Math.min(1, Math.abs(this.speed) / 28) * 0.085;
    const targetPitch = (brake > 0.1 ? -0.032 : throttle > 0.1 ? 0.024 : 0) + this.rampPitch;
    this.susRoll += (targetRoll - this.susRoll) * Math.min(1, dt * 9);
    this.susPitch += (targetPitch - this.susPitch) * Math.min(1, dt * 9);

    // Wheel rotation & brake light intensity
    this.wheelSpin -= (this.speed / 0.36) * dt;
    for (const wh of this.wheelHubs) {
      wh.rotation.x = this.wheelSpin;
    }
    for (const fk of this.frontKnuckles) {
      fk.rotation.y = this.steerAngle;
    }
    if (this.brakeMat) {
      this.brakeMat.emissiveIntensity = brake > 0.1 || handbrake ? 3.8 : 0.75;
    }

    this.syncWorldTransform();
  }

  syncWorldTransform() {
    this.carGroup.position.set(this.x, this.y + Math.max(-0.08, this.bounceY * 0.14), this.z);
    this.carGroup.rotation.y = this.heading;
    this.bodyPivot.rotation.set(this.susPitch, 0, this.susRoll);
  }

  dispose() {
    this.scene.remove(this.carGroup);
  }
}
