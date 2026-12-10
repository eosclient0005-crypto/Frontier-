// HighwayTraffic.js — Multi-lane procedural traffic simulator across both Upper Deck (46.0m)
// and Lower Deck (36.2m) with intelligent car-following headway, live brake lights, automatic
// lane-merge avoidance around seeded construction zones, and physical player collisions.

import * as THREE from '../vendor/three.webgpu.js';
import {
  UPPER_DECK_Y,
  LOWER_DECK_Y,
  HIGHWAY_LANES,
} from './SpanGenerator.js';
import { createSeededRng } from './SpanTextures.js';

const TRAFFIC_CLASSES = [
  { kindName: 'sedan', len: 4.5, width: 1.88, height: 1.42, baseSpeed: 28.0, wheelRad: 0.34, weight: 0.34 },
  { kindName: 'coupe', len: 4.3, width: 1.92, height: 1.32, baseSpeed: 33.5, wheelRad: 0.34, weight: 0.16 },
  { kindName: 'suv', len: 4.85, width: 2.02, height: 1.72, baseSpeed: 27.5, wheelRad: 0.39, weight: 0.22 },
  { kindName: 'pickup', len: 5.3, width: 2.04, height: 1.82, baseSpeed: 26.5, wheelRad: 0.41, weight: 0.12 },
  { kindName: 'boxTruck', len: 7.8, width: 2.38, height: 3.1, baseSpeed: 21.5, wheelRad: 0.46, weight: 0.10 },
  { kindName: 'semiRig', len: 13.4, width: 2.52, height: 3.85, baseSpeed: 19.5, wheelRad: 0.52, weight: 0.06 },
];

const PAINT_SWATCHES = [
  0xd9dde2, 0x22262b, 0x4b5561, 0x9e211b, 0x1b467a,
  0xc89a2c, 0x2f5a44, 0x7a7d80, 0xb85224, 0xf2f4f6,
];

function pickTrafficClass(rng) {
  let roll = rng();
  for (const tc of TRAFFIC_CLASSES) {
    roll -= tc.weight;
    if (roll <= 0) return tc;
  }
  return TRAFFIC_CLASSES[0];
}

export class HighwayTraffic {
  constructor(scene, blueprint, initialCount = 112) {
    this.scene = scene;
    this.blueprint = blueprint;
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'HighwayTrafficRoot';
    scene.add(this.rootGroup);

    this.vehicles = [];
    this.sharedAssets = this.constructSharedGeometry();
    this.populateTraffic(initialCount);
  }

  constructSharedGeometry() {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const wheelCyl = new THREE.CylinderGeometry(1, 1, 0.28, 12);
    wheelCyl.rotateZ(Math.PI * 0.5);

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x121922,
      roughness: 0.12,
      metalness: 0.85,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x181a1d,
      roughness: 0.88,
      metalness: 0.05,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xb7c0c9,
      roughness: 0.28,
      metalness: 0.82,
    });
    const cargoWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xe7eaee,
      roughness: 0.65,
      metalness: 0.12,
    });
    const headLightMat = new THREE.MeshStandardMaterial({
      color: 0xf8fbff,
      emissive: 0xfff5dc,
      emissiveIntensity: 2.0,
    });

    const paintMats = PAINT_SWATCHES.map(
      (hex) =>
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.34,
          metalness: 0.55,
        })
    );

    return {
      unitBox,
      wheelCyl,
      glassMat,
      tireMat,
      rimMat,
      cargoWhiteMat,
      headLightMat,
      paintMats,
    };
  }

  constructVehicleVisual(spec, paintMat) {
    const { unitBox, wheelCyl, glassMat, tireMat, cargoWhiteMat, headLightMat } = this.sharedAssets;
    const carGroup = new THREE.Group();

    // Brake light material unique enough per brake-intensity group or lightweight per vehicle
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0xa41612,
      emissive: 0xff1c10,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });

    const blinkerMat = new THREE.MeshStandardMaterial({
      color: 0xc27012,
      emissive: 0xff9b12,
      emissiveIntensity: 0.0,
    });

    const halfL = spec.len * 0.5;
    const halfW = spec.width * 0.5;
    const rW = spec.wheelRad;

    if (spec.kindName === 'semiRig') {
      // Cab-over tractor + 10m freight trailer
      const tractorBody = new THREE.Mesh(unitBox, paintMat);
      tractorBody.scale.set(spec.width * 0.96, 2.35, 3.2);
      tractorBody.position.set(0, rW + 1.15, -halfL + 1.8);
      tractorBody.castShadow = true;
      carGroup.add(tractorBody);

      const cabGlass = new THREE.Mesh(unitBox, glassMat);
      cabGlass.scale.set(spec.width * 0.9, 0.95, 0.25);
      cabGlass.position.set(0, rW + 1.85, -halfL + 0.18);
      carGroup.add(cabGlass);

      const trailer = new THREE.Mesh(unitBox, cargoWhiteMat);
      trailer.scale.set(spec.width, 3.05, spec.len - 3.9);
      trailer.position.set(0, rW + 1.95, 1.8);
      trailer.castShadow = true;
      trailer.receiveShadow = true;
      carGroup.add(trailer);
    } else if (spec.kindName === 'boxTruck') {
      const cab = new THREE.Mesh(unitBox, paintMat);
      cab.scale.set(spec.width * 0.92, 1.75, 2.4);
      cab.position.set(0, rW + 0.95, -halfL + 1.3);
      cab.castShadow = true;
      carGroup.add(cab);

      const cargoBox = new THREE.Mesh(unitBox, cargoWhiteMat);
      cargoBox.scale.set(spec.width, 2.45, spec.len - 2.6);
      cargoBox.position.set(0, rW + 1.48, 1.2);
      cargoBox.castShadow = true;
      carGroup.add(cargoBox);
    } else {
      // Passenger car / SUV / Pickup
      const lowerH = spec.kindName === 'pickup' || spec.kindName === 'suv' ? 0.82 : 0.64;
      const bodyLower = new THREE.Mesh(unitBox, paintMat);
      bodyLower.scale.set(spec.width, lowerH, spec.len);
      bodyLower.position.set(0, rW + lowerH * 0.45, 0);
      bodyLower.castShadow = true;
      bodyLower.receiveShadow = true;
      carGroup.add(bodyLower);

      const cabinLen = spec.kindName === 'pickup' ? spec.len * 0.44 : spec.kindName === 'suv' ? spec.len * 0.66 : spec.len * 0.54;
      const cabinZ = spec.kindName === 'pickup' ? -0.35 : 0.15;
      const cabinH = spec.height - lowerH - rW * 0.35;
      const cabin = new THREE.Mesh(unitBox, paintMat);
      cabin.scale.set(spec.width * 0.85, cabinH, cabinLen);
      cabin.position.set(0, rW + lowerH * 0.85 + cabinH * 0.48, cabinZ);
      cabin.castShadow = true;
      carGroup.add(cabin);

      const glassBand = new THREE.Mesh(unitBox, glassMat);
      glassBand.scale.set(spec.width * 0.87, cabinH * 0.68, cabinLen * 1.03);
      glassBand.position.set(0, rW + lowerH * 0.85 + cabinH * 0.52, cabinZ);
      carGroup.add(glassBand);
    }

    // Headlight & brake-light clusters
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(unitBox, headLightMat);
      hl.scale.set(0.38, 0.18, 0.12);
      hl.position.set(sx * (halfW - 0.32), rW + 0.45, -halfL - 0.02);
      carGroup.add(hl);

      const tl = new THREE.Mesh(unitBox, tailMat);
      tl.scale.set(0.42, 0.20, 0.12);
      tl.position.set(sx * (halfW - 0.34), rW + 0.54, halfL + 0.02);
      carGroup.add(tl);

      const bl = new THREE.Mesh(unitBox, blinkerMat);
      bl.scale.set(0.18, 0.16, 0.14);
      bl.position.set(sx * (halfW - 0.12), rW + 0.54, halfL + 0.03);
      carGroup.add(bl);
    }

    // 4 spinning tires (forward = -Z in vehicle local space!)
    const wheelList = [];
    const axleZ = spec.kindName === 'semiRig' ? [-halfL + 1.2, 0.2, halfL - 1.1] : [-halfL * 0.62, halfL * 0.62];
    for (const az of axleZ) {
      for (const sx of [-1, 1]) {
        const w = new THREE.Mesh(wheelCyl, tireMat);
        w.scale.set(1, rW, rW);
        w.position.set(sx * (halfW - 0.12), rW, az);
        carGroup.add(w);
        wheelList.push(w);
      }
    }

    return { group: carGroup, tailMat, blinkerMat, wheelList };
  }

  checkConstructionOverlap(deck, laneIdx, zPos, pad = 28) {
    for (const wz of this.blueprint.workZones) {
      if (wz.deck === deck && wz.laneIndex === laneIdx) {
        if (zPos >= wz.zMin - pad && zPos <= wz.zMax + pad) {
          return wz;
        }
      }
    }
    return null;
  }

  populateTraffic(targetCount) {
    const rng = createSeededRng(this.blueprint.seed ^ 0x9c45);
    const maxZ = this.blueprint.approachEndZ - 35;

    for (let i = 0; i < targetCount; i++) {
      const deckName = i % 2 === 0 ? 'upper' : 'lower';
      const laneIdx = i % 4;
      const laneSpec = HIGHWAY_LANES[laneIdx];
      const spec = pickTrafficClass(rng);
      const paintMat = this.sharedAssets.paintMats[Math.floor(rng() * this.sharedAssets.paintMats.length)];

      // Try to find an open starting Z not inside a construction zone or overlapping another car
      let placedZ = null;
      for (let attempt = 0; attempt < 24; attempt++) {
        const candZ = (rng() * 2 - 1) * maxZ;
        if (this.checkConstructionOverlap(deckName, laneIdx, candZ, 34)) continue;
        const crowded = this.vehicles.some(
          (v) =>
            v.deck === deckName &&
            v.laneIndex === laneIdx &&
            Math.abs(v.z - candZ) < spec.len + v.spec.len + 16
        );
        if (!crowded) {
          placedZ = candZ;
          break;
        }
      }
      if (placedZ === null) continue;

      const visual = this.constructVehicleVisual(spec, paintMat);
      const deckY = deckName === 'upper' ? UPPER_DECK_Y : LOWER_DECK_Y;
      visual.group.position.set(laneSpec.xCenter, deckY, placedZ);
      // Forward local axis is -Z; northbound dirZ=-1 faces 0, southbound dirZ=+1 faces PI
      visual.group.rotation.y = laneSpec.dirZ < 0 ? 0 : Math.PI;
      this.rootGroup.add(visual.group);

      const desiredSpeed = spec.baseSpeed * (0.88 + rng() * 0.24);
      this.vehicles.push({
        vehicleId: this.vehicles.length + 1,
        spec,
        deck: deckName,
        laneIndex: laneIdx,
        targetLane: laneIdx,
        x: laneSpec.xCenter,
        y: deckY,
        z: placedZ,
        dirZ: laneSpec.dirZ,
        speed: desiredSpeed,
        desiredSpeed,
        laneSwapCooldown: rng() * 2.5,
        knockVx: 0,
        knockYaw: 0,
        brakingIntensity: 0,
        wheelSpin: rng() * 6.0,
        visual,
      });
    }
  }

  findLaneObstacle(car, queryDeck, queryLane) {
    let minGap = 9999;
    let leadSpeed = 99;
    const myHalfL = car.spec.len * 0.5;

    // 1) Check other traffic vehicles ahead in the query lane
    for (const other of this.vehicles) {
      if (other === car || other.deck !== queryDeck) continue;
      if (other.laneIndex !== queryLane && other.targetLane !== queryLane) continue;
      const relFwd = (other.z - car.z) * car.dirZ;
      if (relFwd > 0 && relFwd < minGap) {
        const edgeGap = relFwd - myHalfL - other.spec.len * 0.5;
        if (edgeGap < minGap) {
          minGap = edgeGap;
          leadSpeed = other.speed;
        }
      }
    }

    // 2) Check construction work zones ahead in the query lane
    for (const wz of this.blueprint.workZones) {
      if (wz.deck !== queryDeck || wz.laneIndex !== queryLane) continue;
      const frontEdgeZ = car.dirZ < 0 ? wz.zMax + 34 : wz.zMin - 34;
      const backEdgeZ = car.dirZ < 0 ? wz.zMin - 10 : wz.zMax + 10;
      const relEntry = (frontEdgeZ - car.z) * car.dirZ;
      const relExit = (backEdgeZ - car.z) * car.dirZ;
      if (relExit > -4) {
        const distToZone = Math.max(0.5, relEntry - myHalfL);
        if (distToZone < minGap) {
          minGap = distToZone;
          leadSpeed = 0;
        }
      }
    }

    return { gap: minGap, leadSpeed };
  }

  checkAdjacentLaneClear(car, altLane) {
    // Ensure sibling lane has room ahead & behind AND isn't blocked by construction right beside us
    if (this.checkConstructionOverlap(car.deck, altLane, car.z + car.dirZ * 35, 36)) {
      return false;
    }
    for (const other of this.vehicles) {
      if (other === car || other.deck !== car.deck) continue;
      if (other.laneIndex !== altLane && other.targetLane !== altLane) continue;
      const dz = Math.abs(other.z - car.z);
      const safeDist = (car.spec.len + other.spec.len) * 0.5 + 14.0;
      if (dz < safeDist) return false;
    }
    return true;
  }

  update(dt, time, playerCar = null) {
    const limitZ = this.blueprint.approachEndZ - 24;

    for (const car of this.vehicles) {
      car.laneSwapCooldown = Math.max(0, car.laneSwapCooldown - dt);

      const ahead = this.findLaneObstacle(car, car.deck, car.targetLane);

      // Include player vehicle as obstacle when on same deck & near lane x
      if (playerCar && playerCar.deck === car.deck && Math.abs(playerCar.x - car.x) < 2.9) {
        const relPlayer = (playerCar.z - car.z) * car.dirZ;
        if (relPlayer > 0) {
          const playerGap = relPlayer - car.spec.len * 0.5 - 2.4;
          if (playerGap < ahead.gap) {
            ahead.gap = playerGap;
            ahead.leadSpeed = playerCar.speed * (playerCar.dirForwardSign || 1);
          }
        }
      }

      // Compute desired target speed from forward clearance
      let targetVel = car.desiredSpeed;
      const brakingDist = 26 + car.speed * 1.65;
      if (ahead.gap < brakingDist) {
        const t = Math.max(0, (ahead.gap - 4.5) / Math.max(12, brakingDist - 4.5));
        targetVel = Math.min(car.desiredSpeed, Math.max(0, ahead.leadSpeed) + (car.desiredSpeed - Math.max(0, ahead.leadSpeed)) * t * t);
        if (ahead.gap < 6.5) targetVel = 0;
      }

      // Trigger smart lane merge around work zones or slow heavy trucks
      if (
        car.laneSwapCooldown <= 0 &&
        car.laneIndex === car.targetLane &&
        (ahead.gap < 95 && targetVel < car.desiredSpeed * 0.72)
      ) {
        const adjacentLane =
          car.laneIndex === 0 ? 1 : car.laneIndex === 1 ? 0 : car.laneIndex === 2 ? 3 : 2;
        if (this.checkAdjacentLaneClear(car, adjacentLane)) {
          car.targetLane = adjacentLane;
          car.laneSwapCooldown = 3.2;
        }
      }

      // Smooth acceleration / braking + brake light flare
      const speedDiff = targetVel - car.speed;
      const accelRate = speedDiff >= 0 ? 5.8 : 13.5;
      car.speed += Math.sign(speedDiff) * Math.min(Math.abs(speedDiff), accelRate * dt);
      car.speed = Math.max(0, car.speed);

      const brakingActive = speedDiff < -2.2 || car.speed < 2.5;
      car.brakingIntensity += ((brakingActive ? 1 : 0) - car.brakingIntensity) * Math.min(1, dt * 8);
      car.visual.tailMat.emissiveIntensity = 0.65 + car.brakingIntensity * 3.1;

      // Smooth lateral lane transition & turn blinker
      const targetX = HIGHWAY_LANES[car.targetLane].xCenter;
      const dx = targetX - car.x;
      if (Math.abs(dx) > 0.08) {
        const shiftRate = Math.sign(dx) * Math.min(Math.abs(dx), 3.9 * dt);
        car.x += shiftRate;
        car.visual.blinkerMat.emissiveIntensity = (Math.sin(time * 12) > 0 ? 2.6 : 0.0);
        if (Math.abs(targetX - car.x) <= 0.12) {
          car.x = targetX;
          car.laneIndex = car.targetLane;
        }
      } else {
        car.visual.blinkerMat.emissiveIntensity = 0.0;
      }

      // Knock recovery from player impacts
      if (Math.abs(car.knockVx) > 0.05) {
        car.x += car.knockVx * dt;
        car.knockVx *= Math.exp(-3.2 * dt);
      }
      car.knockYaw *= Math.exp(-3.6 * dt);

      car.z += car.dirZ * car.speed * dt;
      car.y = car.deck === 'upper' ? UPPER_DECK_Y : LOWER_DECK_Y;

      // Wrap traffic seamlessly at far bridge ends
      if (car.dirZ < 0 && car.z < -limitZ) {
        car.z = limitZ;
        car.speed = car.desiredSpeed * 0.85;
      } else if (car.dirZ > 0 && car.z > limitZ) {
        car.z = -limitZ;
        car.speed = car.desiredSpeed * 0.85;
      }

      // Update visual transform & wheel rotation
      const laneYaw = car.dirZ < 0 ? 0 : Math.PI;
      const steerYaw = Math.max(-0.2, Math.min(0.2, -dx * 0.055 * car.dirZ));
      car.visual.group.position.set(car.x, car.y, car.z);
      car.visual.group.rotation.y = laneYaw + steerYaw + car.knockYaw;

      car.wheelSpin -= (car.speed / car.spec.wheelRad) * dt;
      for (const wm of car.visual.wheelList) {
        wm.rotation.x = car.wheelSpin;
      }
    }
  }

  resolvePlayerCollision(player) {
    const pHalfW = 1.02;
    const pHalfL = 2.32;
    let impactEvents = 0;

    for (const car of this.vehicles) {
      if (car.deck !== player.deck) continue;
      if (Math.abs(car.y - player.y) > 2.6) continue;

      const tHalfW = car.spec.width * 0.5;
      const tHalfL = car.spec.len * 0.5;
      const dx = player.x - car.x;
      const dz = player.z - car.z;
      const overlapX = pHalfW + tHalfW - Math.abs(dx);
      const overlapZ = pHalfL + tHalfL - Math.abs(dz);

      if (overlapX > 0 && overlapZ > 0) {
        impactEvents++;
        if (overlapX < overlapZ) {
          const sx = dx >= 0 ? 1 : -1;
          player.x += sx * overlapX * 0.72;
          car.x -= sx * overlapX * 0.28;
          player.vx += sx * 5.2;
          car.knockVx -= sx * 4.5;
          car.knockYaw += sx * 0.14;
        } else {
          const sz = dz >= 0 ? 1 : -1;
          player.z += sz * overlapZ * 0.75;
          car.z -= sz * overlapZ * 0.25;
          const playerFwdImpact = (sz < 0 ? 1 : -1) * player.speed;
          if (playerFwdImpact > 0) {
            player.speed *= 0.62;
            car.speed = Math.min(42, car.speed + 6.5);
          } else {
            player.speed *= 0.72;
          }
          car.knockYaw += (Math.random() - 0.5) * 0.22;
        }
        car.brakingIntensity = 1.0;
      }
    }
    return impactEvents;
  }

  dispose() {
    this.scene.remove(this.rootGroup);
  }
}
