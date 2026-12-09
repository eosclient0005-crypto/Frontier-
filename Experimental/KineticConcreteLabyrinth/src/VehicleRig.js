// VehicleRig.js — multi-level concrete maze interceptor vehicle with boost overdrive,
// tunnel headlights, ramp pitch/roll tracking, and visual crush deformation.

import * as THREE from 'three';
import { sampleSurface } from './MazeGenerator.js';

export class VehicleRig {
  constructor(scene) {
    this.x = 0;
    this.z = 0;
    this.y = 0;
    this.heading = 0;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.speed = 0;
    this.grounded = true;
    this.inTunnel = false;
    this.currentDeck = 0;
    this.steerVis = 0;
    this.wheelSpin = 0;
    this.pitch = 0;
    this.roll = 0;
    this.boostCharge = 1.0;
    this.boosting = false;
    this.crushed = false;
    this.crushAmount = 0;
    this.crushLocalAxis = 'x';
    this.circles = [
      { x: 0, z: 0, r: 0.94 },
      { x: 0, z: 0, r: 0.94 },
    ];

    this.mesh = buildVehicleMesh();
    scene.add(this.mesh);
    scene.add(this.mesh.userData.headlightTargetL);
    scene.add(this.mesh.userData.headlightTargetR);
    this.syncCircles();
    this.updateVisuals(0);
  }

  forward() {
    return { x: Math.sin(this.heading), z: Math.cos(this.heading) };
  }

  syncCircles() {
    const f = this.forward();
    this.circles[0].x = this.x + f.x * 1.05;
    this.circles[0].z = this.z + f.z * 1.05;
    this.circles[1].x = this.x - f.x * 1.05;
    this.circles[1].z = this.z - f.z * 1.05;
  }

  reset(maze, entrance) {
    this.x = entrance.spawnX;
    this.z = entrance.spawnZ;
    this.heading = entrance.heading;
    const ground = sampleSurface(maze, this.x, this.z, entrance.y + 0.5);
    this.y = ground.y;
    this.vy = 0;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.grounded = true;
    this.inTunnel = Boolean(ground.surface?.isTunnel);
    this.currentDeck = ground.surface?.deck ?? entrance.deck;
    this.steerVis = 0;
    this.pitch = 0;
    this.roll = 0;
    this.boostCharge = 1.0;
    this.boosting = false;
    this.crushed = false;
    this.crushAmount = 0;
    this.mesh.userData.bodyGroup.scale.set(1, 1, 1);
    this.syncCircles();
    this.updateVisuals(0);
  }

  triggerCrush(worldCrushAxis) {
    this.crushed = true;
    this.boosting = false;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    if (worldCrushAxis === 'y') {
      this.crushLocalAxis = 'y';
      return;
    }
    // Map world crush axis ('x' | 'z') into car local X vs Z compression
    const f = this.forward();
    const axisDotForward = worldCrushAxis === 'x' ? Math.abs(f.x) : Math.abs(f.z);
    this.crushLocalAxis = axisDotForward > 0.7 ? 'z' : 'x';
  }

  update(dt, input, maze) {
    if (this.crushed) {
      this.crushAmount = Math.min(1, this.crushAmount + dt * 7.5);
      this.updateVisuals(dt);
      return;
    }

    const fwd = this.forward();
    let vF = this.vx * fwd.x + this.vz * fwd.z;
    let vLx = this.vx - vF * fwd.x;
    let vLz = this.vz - vF * fwd.z;

    // Sample surface slope ahead/behind at current elevation
    const sAhead = sampleSurface(maze, this.x + fwd.x * 2.1, this.z + fwd.z * 2.1, this.y);
    const sBehind = sampleSurface(maze, this.x - fwd.x * 2.1, this.z - fwd.z * 2.1, this.y);
    const slope = (sAhead.y - sBehind.y) / 4.2;

    // Overdrive Boost capacitor
    const wantsBoost = Boolean(input.boost && input.throttle > 0 && this.boostCharge > 0.05);
    this.boosting = wantsBoost;
    if (wantsBoost) {
      this.boostCharge = Math.max(0, this.boostCharge - dt * 0.42);
    } else {
      this.boostCharge = Math.min(1, this.boostCharge + dt * 0.22);
    }

    const boostMult = wantsBoost ? 1.62 : 1.0;
    const climbFactor = this.grounded ? Math.max(0.58, 1 - Math.max(0, slope) * 0.6) : 0.20;
    const accel = 20.0 * boostMult * climbFactor;
    const brake = 32.0;
    const maxF = wantsBoost ? 48.0 : 34.0;
    const maxR = 16.0;

    if (input.throttle > 0) {
      vF += accel * input.throttle * dt * (vF < 0 ? 2.6 : 1.0);
    }
    if (input.brake > 0) {
      if (vF > 0.4) vF -= brake * input.brake * dt;
      else vF = Math.max(-maxR, vF - 16.0 * input.brake * dt);
    }

    if (this.grounded) vF -= slope * 7.5 * dt;
    vF -= vF * 0.17 * dt + Math.sign(vF) * 0.30 * dt;
    if (Math.abs(vF) < 0.12 && input.throttle === 0 && input.brake === 0) vF = 0;
    vF = Math.max(-maxR, Math.min(maxF, vF));

    const steerTarget = (input.steer * 0.62) / (1.0 + Math.abs(vF) * 0.036);
    this.steerVis += (steerTarget - this.steerVis) * Math.min(1, dt * 11.5);
    const grip = input.handbrake ? 4.8 : 10.6;
    if (Math.abs(vF) > 0.05 && this.grounded) {
      const yawRate = (vF / 2.45) * Math.tan(this.steerVis) * (input.handbrake ? 1.32 : 1.0);
      this.heading -= yawRate * dt;
    }

    const latDecay = Math.exp(-(this.grounded ? grip : 0.45) * dt);
    vLx *= latDecay;
    vLz *= latDecay;

    const nf = this.forward();
    this.vx = nf.x * vF + vLx;
    this.vz = nf.z * vF + vLz;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.speed = vF;

    // Elevation tracking (supports driving onto ramps, overpasses, and under tunnels)
    const sample = sampleSurface(maze, this.x, this.z, this.y);
    const ground = sample.y;
    if (this.y <= ground + 0.08 && this.vy <= 0.15) {
      this.y = ground;
      this.vy = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
      this.vy -= 26 * dt;
      this.y += this.vy * dt;
      if (this.y <= ground) {
        this.y = ground;
        this.vy = 0;
        this.grounded = true;
      }
    }

    // Tunnel ceiling containment
    if (sample.ceilH !== null && this.y + 1.45 > sample.ceilH) {
      this.y = Math.max(ground, sample.ceilH - 1.45);
      if (this.vy > 0) this.vy = -this.vy * 0.25;
    }

    this.inTunnel = Boolean(sample.surface?.isTunnel);
    this.currentDeck = sample.surface?.deck ?? this.currentDeck;

    // 4-patch pitch and roll
    const rx = -nf.z;
    const rz = nf.x;
    const hF = sampleSurface(maze, this.x + nf.x * 1.45, this.z + nf.z * 1.45, this.y).y;
    const hR = sampleSurface(maze, this.x - nf.x * 1.45, this.z - nf.z * 1.45, this.y).y;
    const hL = sampleSurface(maze, this.x - rx * 0.9, this.z - rz * 0.9, this.y).y;
    const hRt = sampleSurface(maze, this.x + rx * 0.9, this.z + rz * 0.9, this.y).y;
    const k = Math.min(1, dt * (this.grounded ? 11 : 2.5));
    this.pitch += (THREE.MathUtils.clamp(Math.atan2(hR - hF, 2.9), -0.65, 0.65) - this.pitch) * k;
    this.roll += (THREE.MathUtils.clamp(Math.atan2(hRt - hL, 1.8), -0.5, 0.5) - this.roll) * k;

    this.syncCircles();
    this.wheelSpin += (vF / 0.35) * dt;
    this.updateVisuals(dt);
  }

  updateVisuals() {
    this.mesh.position.set(this.x, this.y, this.z);
    const f0 = this.forward();
    this.mesh.rotation.y = Math.atan2(-f0.x, -f0.z);
    this.mesh.rotation.x = this.pitch;

    const latV = this.vx * f0.z - this.vz * f0.x;
    this.mesh.rotation.z = THREE.MathUtils.clamp(latV * 0.012, -0.065, 0.065) + this.roll;

    const { wheels, bodyGroup, boosterFlame, headlightL, headlightR, headlightTargetL, headlightTargetR, lensFMat } =
      this.mesh.userData;

    if (wheels) {
      for (const w of wheels) w.rotation.x = this.wheelSpin;
      if (wheels[0]) wheels[0].parent.rotation.y = this.steerVis * 0.9;
      if (wheels[1]) wheels[1].parent.rotation.y = this.steerVis * 0.9;
    }

    if (this.crushed) {
      const s = 1 - 0.66 * this.crushAmount;
      if (this.crushLocalAxis === 'y') {
        bodyGroup.scale.set(1 + 0.30 * this.crushAmount, 1 - 0.78 * this.crushAmount, 1 + 0.22 * this.crushAmount);
      } else if (this.crushLocalAxis === 'x') {
        bodyGroup.scale.set(s, 1 - 0.16 * this.crushAmount, 1 + 0.12 * this.crushAmount);
      } else {
        bodyGroup.scale.set(1 + 0.12 * this.crushAmount, 1 - 0.16 * this.crushAmount, s);
      }
      headlightL.intensity = 0;
      headlightR.intensity = 0;
      lensFMat.emissiveIntensity = 0.05;
    } else {
      bodyGroup.scale.set(1, 1, 1);
      const beamPower = this.inTunnel ? 44 : 24;
      headlightL.intensity = beamPower;
      headlightR.intensity = beamPower;
      lensFMat.emissiveIntensity = this.inTunnel ? 1.5 : 0.85;
    }

    boosterFlame.visible = this.boosting && !this.crushed;
    if (boosterFlame.visible) {
      boosterFlame.scale.set(1, 1, 0.8 + Math.random() * 0.6);
    }

    // Aim headlight targets forward along vehicle direction
    const aimDist = 18;
    const rx = -f0.z;
    const rz = f0.x;
    const pitchDrop = Math.sin(this.pitch) * aimDist - 0.4;
    headlightTargetL.position.set(this.x + f0.x * aimDist - rx * 0.55, this.y + 0.6 + pitchDrop, this.z + f0.z * aimDist - rz * 0.55);
    headlightTargetR.position.set(this.x + f0.x * aimDist + rx * 0.55, this.y + 0.6 + pitchDrop, this.z + f0.z * aimDist + rz * 0.55);
    headlightTargetL.updateMatrixWorld();
    headlightTargetR.updateMatrixWorld();
  }
}

function buildVehicleMesh() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const armorPaint = new THREE.MeshStandardMaterial({
    color: 0xe26925,
    metalness: 0.48,
    roughness: 0.36,
    flatShading: true,
  });
  const chassisDark = new THREE.MeshStandardMaterial({
    color: 0x1a1c20,
    metalness: 0.52,
    roughness: 0.58,
    flatShading: true,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x1d2b3a,
    metalness: 0.88,
    roughness: 0.14,
  });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.48, 4.10), armorPaint);
  hull.position.y = 0.56;
  hull.castShadow = true;
  bodyGroup.add(hull);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.32, 0.92), chassisDark);
  nose.position.set(0, 0.46, -1.94);
  nose.castShadow = true;
  bodyGroup.add(nose);

  const ramBar = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.14, 0.24), chassisDark);
  ramBar.position.set(0, 0.36, -2.38);
  bodyGroup.add(ramBar);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.46, 1.85), glass);
  cabin.position.set(0, 0.98, 0.22);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  const roofCage = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.08, 1.95), chassisDark);
  roofCage.position.set(0, 1.24, 0.24);
  roofCage.castShadow = true;
  bodyGroup.add(roofCage);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.08, 0.42), chassisDark);
  wing.position.set(0, 1.02, 1.96);
  bodyGroup.add(wing);

  const lensFMat = new THREE.MeshStandardMaterial({
    color: 0xecf4ff,
    emissive: 0x99ccff,
    emissiveIntensity: 0.9,
  });
  const lensF = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.11, 0.06), lensFMat);
  lensF.position.set(0, 0.62, -2.34);
  bodyGroup.add(lensF);

  const lensR = new THREE.Mesh(
    new THREE.BoxGeometry(1.52, 0.11, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x660000, emissive: 0xcc1f1f, emissiveIntensity: 0.85 }),
  );
  lensR.position.set(0, 0.65, 2.08);
  bodyGroup.add(lensR);

  const boosterFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 1.25, 10),
    new THREE.MeshBasicMaterial({ color: 0x55d8ff, transparent: true, opacity: 0.85 }),
  );
  boosterFlame.rotation.x = Math.PI / 2;
  boosterFlame.position.set(0, 0.45, 2.65);
  boosterFlame.visible = false;
  bodyGroup.add(boosterFlame);

  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.28, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.92 });
  const wheels = [];
  for (const [wx, wz] of [
    [-0.84, -1.36],
    [0.84, -1.36],
    [-0.84, 1.36],
    [0.84, 1.36],
  ]) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.35, wz);
    const wheel = new THREE.Mesh(wheelGeo, tyreMat);
    wheel.castShadow = true;
    pivot.add(wheel);
    bodyGroup.add(pivot);
    wheels.push(wheel);
  }

  // Twin volumetric-cone headlights mounted on the nose
  const headlightTargetL = new THREE.Object3D();
  const headlightTargetR = new THREE.Object3D();
  const headlightL = new THREE.SpotLight(0xd9ecff, 26, 52, Math.PI * 0.23, 0.45, 1.3);
  headlightL.position.set(-0.55, 0.64, -2.30);
  headlightL.target = headlightTargetL;
  const headlightR = new THREE.SpotLight(0xd9ecff, 26, 52, Math.PI * 0.23, 0.45, 1.3);
  headlightR.position.set(0.55, 0.64, -2.30);
  headlightR.target = headlightTargetR;
  root.add(headlightL, headlightR);

  root.userData = {
    bodyGroup,
    wheels,
    boosterFlame,
    headlightL,
    headlightR,
    headlightTargetL,
    headlightTargetR,
    lensFMat,
  };
  return root;
}
