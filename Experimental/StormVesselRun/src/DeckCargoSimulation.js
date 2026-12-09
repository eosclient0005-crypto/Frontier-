// DeckCargoSimulation.js — Rigid-body deck cargo physics (sliding 20ft/40ft ISO containers,
// toppling stacked boxes, rolling steel cable spools, timber crates, oil drums), coupled to
// ship roll/pitch/yaw + rogue-wave wash surges, overboard tumbling, and ocean splash triggers.

import * as THREE from 'three';
import {
  DECK_Y,
  DECK_MIN_Z,
  DECK_MAX_Z,
  DECK_OBSTACLES,
  evaluateDeckLocalBounds,
  evaluateDeckElevation,
  queryBulwarkAt,
} from './CargoVesselWorld.js';
import { evaluateOceanHeight } from './OceanShader.js';

const GRAVITY = 15.2;

function createContainerVisual(cargoType, liveryTex, containerTexSuite) {
  const length = cargoType === 'container40' ? 11.4 : 6.0;
  const width = 2.45;
  const height = 2.65;

  const mat = new THREE.MeshStandardMaterial({
    map: liveryTex,
    bumpMap: containerTexSuite.bump,
    bumpScale: 0.08,
    roughnessMap: containerTexSuite.roughness,
    roughness: 0.85,
    metalness: 0.42,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), mat);
  body.castShadow = true;
  body.receiveShadow = true;

  // Heavy steel top/bottom frame corner trims
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e2328, roughness: 0.5, metalness: 0.72 });
  const roofRib = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.14, length + 0.06), trimMat);
  roofRib.position.y = height * 0.5 - 0.05;
  body.add(roofRib);

  return { group: body, hx: width * 0.5, hy: height * 0.5, hz: length * 0.5, mass: cargoType === 'container40' ? 9.5 : 5.6 };
}

function createCrateVisual(propsTex) {
  const size = 2.1;
  const mat = new THREE.MeshStandardMaterial({
    map: propsTex.crateAlbedo,
    bumpMap: propsTex.crateBump,
    bumpScale: 0.06,
    roughness: 0.78,
    metalness: 0.08,
  });
  const crate = new THREE.Mesh(new THREE.BoxGeometry(size, 1.75, size), mat);
  crate.castShadow = true;
  crate.receiveShadow = true;
  return { group: crate, hx: size * 0.5, hy: 0.875, hz: size * 0.5, mass: 1.4 };
}

function createSpoolVisual(propsTex) {
  const group = new THREE.Group();
  const radius = 1.18;
  const width = 1.55;

  const flangeMat = new THREE.MeshStandardMaterial({
    map: propsTex.crateAlbedo,
    bumpMap: propsTex.crateBump,
    bumpScale: 0.05,
    roughness: 0.65,
    metalness: 0.25,
  });
  const wireMat = new THREE.MeshStandardMaterial({
    color: 0x3b444d,
    roughness: 0.35,
    metalness: 0.78,
  });

  const innerDrum = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.74, radius * 0.74, width - 0.22, 16), wireMat);
  innerDrum.rotation.z = Math.PI / 2;
  innerDrum.castShadow = true;
  group.add(innerDrum);

  for (const side of [-1, 1]) {
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.14, 18), flangeMat);
    flange.rotation.z = Math.PI / 2;
    flange.position.x = side * (width * 0.5 - 0.07);
    flange.castShadow = true;
    group.add(flange);
  }

  return { group, hx: width * 0.5, hy: radius, hz: radius, mass: 2.3 };
}

function createDrumVisual(colorHex) {
  const radius = 0.48;
  const height = 1.15;
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.36,
    metalness: 0.58,
  });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.4, metalness: 0.8 });

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 14), mat);
  drum.castShadow = true;
  drum.receiveShadow = true;
  for (const yOff of [-0.28, 0.28]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.015, 0.025, 6, 14), bandMat);
    rib.rotation.x = Math.PI / 2;
    rib.position.y = yOff;
    drum.add(rib);
  }
  return { group: drum, hx: radius, hy: height * 0.5, hz: radius, mass: 0.55 };
}

export class DeckCargoSimulation {
  constructor(scene, vesselWorld, textures, effectCallbacks = {}) {
    this.scene = scene;
    this.vesselWorld = vesselWorld;
    this.vesselGroup = vesselWorld.vesselGroup;
    this.textures = textures;
    this.spawnSplash = effectCallbacks.spawnSplash || (() => {});
    this.triggerOceanRing = effectCallbacks.triggerOceanRing || (() => {});
    this.playImpactSound = effectCallbacks.playImpactSound || (() => {});

    this.deckBodies = [];
    this.overboardBodies = [];
    this.respawnQueue = [];
    this.prevRoll = 0;
    this.prevPitch = 0;
    this.prevRollVel = 0;
    this.prevPitchVel = 0;

    this.populateDeckCargo();
  }

  spawnDeckCargoEntry(spec) {
    let visual;
    if (spec.cargoType === 'container20' || spec.cargoType === 'container40') {
      const livery = this.textures.container.liveries[spec.liveryIdx % this.textures.container.liveries.length];
      visual = createContainerVisual(spec.cargoType, livery, this.textures.container);
    } else if (spec.cargoType === 'woodCrate') {
      visual = createCrateVisual(this.textures.props);
    } else if (spec.cargoType === 'cableSpool') {
      visual = createSpoolVisual(this.textures.props);
    } else {
      const colorList = [0xb93124, 0xd49622, 0x265d8c];
      visual = createDrumVisual(colorList[spec.liveryIdx % colorList.length]);
    }

    const rotatedQuarter = spec.crossDeck ? true : false;
    const effHx = rotatedQuarter ? visual.hz : visual.hx;
    const effHz = rotatedQuarter ? visual.hx : visual.hz;

    const deckLevel = evaluateDeckElevation(spec.x, spec.z);
    const body = {
      id: this.deckBodies.length + 1,
      cargoType: spec.cargoType,
      liveryIdx: spec.liveryIdx || 0,
      crossDeck: rotatedQuarter,
      anchored: Boolean(spec.anchored),
      group: visual.group,
      hx: effHx,
      hy: visual.hy,
      hz: effHz,
      mass: visual.mass,
      x: spec.x,
      y: spec.y !== undefined ? spec.y : deckLevel + visual.hy,
      z: spec.z,
      vx: spec.vx || 0,
      vy: 0,
      vz: spec.vz || 0,
      yaw: rotatedQuarter ? Math.PI / 2 : 0,
      angYaw: 0,
      rollSpin: 0,
      tiltZ: 0,
      tiltX: 0,
      frictionStatic: spec.cargoType === 'cableSpool' ? 0.04 : spec.cargoType === 'steelDrum' ? 0.09 : 0.14,
      frictionKinetic: spec.cargoType === 'cableSpool' ? 0.025 : spec.cargoType === 'steelDrum' ? 0.06 : 0.09,
      overboard: false,
      dropDelay: 0,
    };

    body.group.position.set(body.x, body.y, body.z);
    body.group.rotation.order = 'YXZ';
    body.group.rotation.y = body.yaw;
    this.vesselGroup.add(body.group);
    this.deckBodies.push(body);
    return body;
  }

  populateDeckCargo() {
    // Bay layout from aft (z=74) to forward (z=-84):
    // Mix of anchored base stack containers (providing structure + upper sliding boxes),
    // actively sliding cross-deck & longitudinal containers, rolling spools, crates, and drums!
    const containerSpecs = [
      // Bay 1 (z = 68..54) — first visible hazard ahead of player start
      { cargoType: 'container20', x: -15.5, z: 66, crossDeck: false, anchored: true, liveryIdx: 0 },
      { cargoType: 'container20', x: -15.5, z: 66, y: DECK_Y + 2.65 + 1.325, crossDeck: false, anchored: false, liveryIdx: 2 },
      { cargoType: 'container40', x: 14.5, z: 64, crossDeck: false, anchored: true, liveryIdx: 1 },
      { cargoType: 'container20', x: -2.0, z: 58, crossDeck: true, anchored: false, liveryIdx: 5 },

      // Bay 2 (z = 44..30) — near Aft Gantry Crane, breach openings at z=27
      { cargoType: 'container40', x: -13.0, z: 38, crossDeck: false, anchored: false, liveryIdx: 3 },
      { cargoType: 'container20', x: 5.5, z: 34, crossDeck: true, anchored: false, liveryIdx: 0 },
      { cargoType: 'container20', x: 14.5, z: 36, crossDeck: false, anchored: true, liveryIdx: 4 },
      { cargoType: 'container20', x: 14.5, z: 36, y: DECK_Y + 2.65 + 1.325, crossDeck: false, anchored: false, liveryIdx: 1 },

      // Bay 3 (z = 22..8) — heavy cross-slide corridor
      { cargoType: 'container40', x: 2.0, z: 19, crossDeck: true, anchored: false, liveryIdx: 2 },
      { cargoType: 'container20', x: -14.8, z: 14, crossDeck: false, anchored: false, liveryIdx: 5 },
      { cargoType: 'container20', x: 14.2, z: 12, crossDeck: false, anchored: false, liveryIdx: 3 },

      // Bay 4 (z = -6..-24) — mid-ship open scupper breach at z=-5
      { cargoType: 'container20', x: -5.5, z: -10, crossDeck: true, anchored: false, liveryIdx: 4 },
      { cargoType: 'container40', x: 13.8, z: -18, crossDeck: false, anchored: true, liveryIdx: 0 },
      { cargoType: 'container20', x: 13.8, z: -18, y: DECK_Y + 2.65 + 1.325, crossDeck: false, anchored: false, liveryIdx: 5 },
      { cargoType: 'container20', x: -13.5, z: -22, crossDeck: false, anchored: false, liveryIdx: 1 },

      // Bay 5 (z = -30..-48) — second breach & crane alley
      { cargoType: 'container40', x: 0.0, z: -36, crossDeck: true, anchored: false, liveryIdx: 2 },
      { cargoType: 'container20', x: -14.5, z: -42, crossDeck: false, anchored: true, liveryIdx: 3 },
      { cargoType: 'container20', x: 14.0, z: -44, crossDeck: false, anchored: false, liveryIdx: 4 },

      // Bay 6 (z = -60..-84) — final sprint before Forecastle Ramp
      { cargoType: 'container20', x: -6.5, z: -66, crossDeck: true, anchored: false, liveryIdx: 0 },
      { cargoType: 'container40', x: 13.6, z: -72, crossDeck: false, anchored: false, liveryIdx: 1 },
      { cargoType: 'container20', x: -13.8, z: -78, crossDeck: false, anchored: false, liveryIdx: 5 },
      { cargoType: 'container20', x: 4.0, z: -84, crossDeck: true, anchored: false, liveryIdx: 2 },
    ];

    for (const spec of containerSpecs) {
      this.spawnDeckCargoEntry(spec);
    }

    // Loose rolling cable spools, wooden crates, and steel drums tossed across the bays
    const looseSpecs = [
      { cargoType: 'cableSpool', x: 6.5, z: 71, liveryIdx: 0 },
      { cargoType: 'cableSpool', x: -7.5, z: 42, liveryIdx: 0 },
      { cargoType: 'cableSpool', x: 8.5, z: 4, liveryIdx: 0 },
      { cargoType: 'cableSpool', x: -8.0, z: -30, liveryIdx: 0 },
      { cargoType: 'cableSpool', x: 6.0, z: -62, liveryIdx: 0 },

      { cargoType: 'woodCrate', x: -6.0, z: 73, liveryIdx: 0 },
      { cargoType: 'woodCrate', x: 7.5, z: 51, liveryIdx: 0 },
      { cargoType: 'woodCrate', x: -9.5, z: 25, liveryIdx: 0 },
      { cargoType: 'woodCrate', x: 9.0, z: -2, liveryIdx: 0 },
      { cargoType: 'woodCrate', x: -4.5, z: -48, liveryIdx: 0 },
      { cargoType: 'woodCrate', x: 8.5, z: -76, liveryIdx: 0 },
      { cargoType: 'woodCrate', x: -3.5, z: -88, liveryIdx: 0 },

      { cargoType: 'steelDrum', x: 4.5, z: 75, liveryIdx: 0 },
      { cargoType: 'steelDrum', x: 5.8, z: 74, liveryIdx: 1 },
      { cargoType: 'steelDrum', x: -4.2, z: 54, liveryIdx: 2 },
      { cargoType: 'steelDrum', x: -5.5, z: 53, liveryIdx: 0 },
      { cargoType: 'steelDrum', x: 10.5, z: 26, liveryIdx: 1 },
      { cargoType: 'steelDrum', x: -10.5, z: 16, liveryIdx: 2 },
      { cargoType: 'steelDrum', x: 2.5, z: -15, liveryIdx: 0 },
      { cargoType: 'steelDrum', x: 3.8, z: -14, liveryIdx: 1 },
      { cargoType: 'steelDrum', x: -8.5, z: -56, liveryIdx: 2 },
      { cargoType: 'steelDrum', x: 7.0, z: -69, liveryIdx: 0 },
      { cargoType: 'steelDrum', x: -6.0, z: -81, liveryIdx: 1 },
    ];

    for (const spec of looseSpecs) {
      this.spawnDeckCargoEntry(spec);
    }
  }

  sendOverboard(body, worldPos, worldQuat, localVx, localVz) {
    body.overboard = true;
    this.vesselGroup.remove(body.group);
    this.scene.add(body.group);

    body.group.position.copy(worldPos);
    body.group.quaternion.copy(worldQuat);

    // Transform local sliding velocity into world space + outward spill kick
    const worldVel = new THREE.Vector3(localVx, -1.2, localVz).applyQuaternion(this.vesselGroup.quaternion);
    body.wPos = worldPos.clone();
    body.wVel = worldVel;
    body.wAng = new THREE.Vector3(
      (Math.random() - 0.5) * 1.6,
      (Math.random() - 0.5) * 1.4,
      -Math.sign(body.x || 1) * (1.2 + Math.random() * 1.4)
    );
    body.splashed = false;
    body.seaAge = 0;

    this.overboardBodies.push(body);
    this.respawnQueue.push({
      cargoType: body.cargoType,
      liveryIdx: body.liveryIdx,
      crossDeck: body.crossDeck,
      timer: 5.5 + Math.random() * 3.5,
    });
  }

  recycleCargo(dt) {
    for (let i = this.respawnQueue.length - 1; i >= 0; i--) {
      const q = this.respawnQueue[i];
      q.timer -= dt;
      if (q.timer <= 0 && this.deckBodies.length < 48) {
        const dropZ = 66 - Math.floor(Math.random() * 6) * 26 + (Math.random() - 0.5) * 8;
        const dropX = (Math.random() - 0.5) * 14;
        const spawned = this.spawnDeckCargoEntry({
          cargoType: q.cargoType,
          liveryIdx: q.liveryIdx,
          crossDeck: q.crossDeck,
          x: dropX,
          y: DECK_Y + 9.0,
          z: dropZ,
          anchored: false,
        });
        spawned.vy = -3.0;
        this.respawnQueue.splice(i, 1);
      }
    }
  }

  update(dt, time, buoyancy, washEvent, rogue) {
    // Estimate angular accelerations from ship pitch/roll rates for authentic inertial lurch
    const rollVel = (buoyancy.roll - this.prevRoll) / Math.max(dt, 0.004);
    const pitchVel = (buoyancy.pitch - this.prevPitch) / Math.max(dt, 0.004);
    const rollAccel = THREE.MathUtils.clamp((rollVel - this.prevRollVel) / Math.max(dt, 0.004), -2.5, 2.5);
    const pitchAccel = THREE.MathUtils.clamp((pitchVel - this.prevPitchVel) / Math.max(dt, 0.004), -1.8, 1.8);
    this.prevRoll = buoyancy.roll;
    this.prevPitch = buoyancy.pitch;
    this.prevRollVel = rollVel;
    this.prevPitchVel = pitchVel;

    // Gravity components projected into the vessel's tilted deck plane
    // +Z roll rotates +Y toward -X, so gravity pulls in -sin(roll) along local X!
    const deckGravX = -GRAVITY * Math.sin(buoyancy.roll) - rollAccel * 2.2;
    const deckGravZ = GRAVITY * Math.sin(buoyancy.pitch) + pitchAccel * 1.4;

    this.vesselGroup.updateMatrixWorld();

    for (let i = this.deckBodies.length - 1; i >= 0; i--) {
      const b = this.deckBodies[i];
      if (b.anchored) {
        b.group.position.set(b.x, b.y, b.z);
        continue;
      }

      // Check support height (either deck below or another container underneath!)
      let supportY = evaluateDeckElevation(b.x, b.z) + b.hy;
      for (let j = 0; j < this.deckBodies.length; j++) {
        if (i === j) continue;
        const other = this.deckBodies[j];
        if (other.y < b.y - 0.5) {
          if (Math.abs(b.x - other.x) < b.hx + other.hx - 0.35 && Math.abs(b.z - other.z) < b.hz + other.hz - 0.35) {
            supportY = Math.max(supportY, other.y + other.hy + b.hy);
          }
        }
      }

      const grounded = b.y <= supportY + 0.08;
      if (!grounded) {
        b.vy -= 18.0 * dt;
        b.y += b.vy * dt;
        if (b.y <= supportY) {
          if (b.vy < -3.5) {
            this.playImpactSound(b.mass, Math.abs(b.vy));
          }
          b.y = supportY;
          b.vy = 0;
        }
      } else {
        b.y = supportY;
        b.vy = 0;
      }

      // Hydrodynamic rogue-wave wash force sweeping across deck
      let washAccelX = 0;
      let washAccelZ = 0;
      if (washEvent && washEvent.active) {
        const waveFront = THREE.MathUtils.lerp(-24 * washEvent.dirX, 24 * washEvent.dirX, washEvent.progress);
        const distToFront = (b.x - waveFront) * -washEvent.dirX;
        const zBand = Math.exp(-Math.pow((b.z - washEvent.localZ) / 26.0, 2));
        if (distToFront > -4.0 && distToFront < 22.0 && zBand > 0.15) {
          const massEase = 1.0 / (0.6 + b.mass * 0.18);
          washAccelX = washEvent.dirX * 26.0 * zBand * massEase;
          washAccelZ = (Math.random() - 0.5) * 4.5 * zBand;
        }
      }

      if (grounded) {
        const forceX = deckGravX + washAccelX;
        const forceZ = deckGravZ + washAccelZ;
        const speedSq = b.vx * b.vx + b.vz * b.vz;

        if (speedSq < 0.04) {
          const forceMag = Math.hypot(forceX, forceZ);
          const staticThreshold = GRAVITY * b.frictionStatic;
          if (forceMag > staticThreshold) {
            b.vx += (forceX / forceMag) * (forceMag - staticThreshold) * dt * 1.4;
            b.vz += (forceZ / forceMag) * (forceMag - staticThreshold) * dt * 1.4;
          }
        } else {
          b.vx += forceX * dt;
          b.vz += forceZ * dt;
          const speed = Math.hypot(b.vx, b.vz);
          const kineticDecel = GRAVITY * b.frictionKinetic;
          const nextSpeed = Math.max(0, speed - kineticDecel * dt);
          const scale = nextSpeed / speed;
          b.vx *= scale;
          b.vz *= scale;
        }
      }

      // Velocity cap for stability
      const maxVel = b.cargoType === 'cableSpool' ? 16.0 : 12.5;
      const curSpd = Math.hypot(b.vx, b.vz);
      if (curSpd > maxVel) {
        b.vx = (b.vx / curSpd) * maxVel;
        b.vz = (b.vz / curSpd) * maxVel;
      }

      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.yaw += b.angYaw * dt;
      b.angYaw *= Math.exp(-3.2 * dt);

      // Keep inside main cargo deck longitudinal limits
      if (b.z - b.hz < DECK_MIN_Z + 2.0) {
        b.z = DECK_MIN_Z + 2.0 + b.hz;
        b.vz = Math.abs(b.vz) * 0.35;
      }
      if (b.z + b.hz > DECK_MAX_Z - 2.0) {
        b.z = DECK_MAX_Z - 2.0 - b.hz;
        b.vz = -Math.abs(b.vz) * 0.35;
      }

      // Collide against crane stanchions & static deck obstacles
      for (const obs of DECK_OBSTACLES) {
        const cx = THREE.MathUtils.clamp(b.x, obs.x0, obs.x1);
        const cz = THREE.MathUtils.clamp(b.z, obs.z0, obs.z1);
        const dx = b.x - cx;
        const dz = b.z - cz;
        const penX = b.hx - Math.abs(dx);
        const penZ = b.hz - Math.abs(dz);
        if (penX > 0 && penZ > 0 && b.y - b.hy < obs.topY) {
          if (penX < penZ) {
            const sgn = dx >= 0 ? 1 : -1;
            b.x += sgn * penX;
            b.vx = -b.vx * 0.32;
          } else {
            const sgn = dz >= 0 ? 1 : -1;
            b.z += sgn * penZ;
            b.vz = -b.vz * 0.32;
          }
        }
      }

      // Check outer gunwale bulwark walls vs open spill gaps!
      const deckHalf = evaluateDeckLocalBounds(b.z);
      if (Math.abs(b.x) + b.hx > deckHalf - 0.35) {
        const side = Math.sign(b.x);
        const lowCenter = b.y - b.hy < DECK_Y + 1.35;
        if (queryBulwarkAt(b.z) && lowCenter) {
          // Slam against intact steel bulwark wall!
          const impactVel = Math.abs(b.vx);
          b.x = side * (deckHalf - 0.35 - b.hx);
          b.vx = -b.vx * 0.36;
          if (impactVel > 3.2) {
            this.playImpactSound(b.mass, impactVel);
          }
        } else if (Math.abs(b.x) > deckHalf + 0.45) {
          // Plunge overboard through breached gap or over rail!
          const worldPos = new THREE.Vector3(b.x, b.y, b.z).applyMatrix4(this.vesselGroup.matrixWorld);
          const worldQuat = new THREE.Quaternion().setFromEuler(b.group.rotation);
          worldQuat.premultiply(this.vesselGroup.quaternion);
          this.sendOverboard(b, worldPos, worldQuat, b.vx, b.vz);
          this.deckBodies.splice(i, 1);
          continue;
        }
      }

      // Visual rolling for cable spools / tilting wobble for tall boxes
      if (b.cargoType === 'cableSpool') {
        b.rollSpin -= (b.vx / b.hy) * dt;
        b.group.rotation.set(0, 0, b.rollSpin);
      } else {
        const targetTilt = THREE.MathUtils.clamp(-b.vx * 0.014, -0.09, 0.09);
        b.tiltZ += (targetTilt - b.tiltZ) * Math.min(1, dt * 8);
        b.group.rotation.set(0, b.yaw, b.tiltZ);
      }
      b.group.position.set(b.x, b.y, b.z);
    }

    // Dynamic cargo-to-cargo collisions (AABB impulse push + rotation torque)
    for (let i = 0; i < this.deckBodies.length; i++) {
      const a = this.deckBodies[i];
      for (let j = i + 1; j < this.deckBodies.length; j++) {
        const b = this.deckBodies[j];
        if (a.anchored && b.anchored) continue;
        if (Math.abs(a.y - b.y) >= a.hy + b.hy - 0.25) continue;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const ox = a.hx + b.hx - Math.abs(dx);
        const oz = a.hz + b.hz - Math.abs(dz);
        if (ox > 0 && oz > 0) {
          const invMassA = a.anchored ? 0 : 1 / a.mass;
          const invMassB = b.anchored ? 0 : 1 / b.mass;
          const invSum = invMassA + invMassB;
          if (invSum <= 0) continue;

          if (ox < oz) {
            const nx = dx >= 0 ? 1 : -1;
            const sep = ox / invSum;
            a.x -= nx * sep * invMassA;
            b.x += nx * sep * invMassB;
            const relVx = b.vx - a.vx;
            if (relVx * nx < 0) {
              const jImp = (-(1 + 0.28) * (relVx * nx)) / invSum;
              a.vx -= nx * jImp * invMassA;
              b.vx += nx * jImp * invMassB;
              if (Math.abs(relVx) > 2.5) this.playImpactSound(Math.min(a.mass, b.mass), Math.abs(relVx));
            }
          } else {
            const nz = dz >= 0 ? 1 : -1;
            const sep = oz / invSum;
            a.z -= nz * sep * invMassA;
            b.z += nz * sep * invMassB;
            const relVz = b.vz - a.vz;
            if (relVz * nz < 0) {
              const jImp = (-(1 + 0.28) * (relVz * nz)) / invSum;
              a.vz -= nz * jImp * invMassA;
              b.vz += nz * jImp * invMassB;
              if (!a.anchored) a.angYaw += (Math.random() - 0.5) * 0.22;
              if (!b.anchored) b.angYaw += (Math.random() - 0.5) * 0.22;
            }
          }
        }
      }
    }

    // Update overboard tumbling bodies in world space -> ocean impact splash -> sinking!
    for (let i = this.overboardBodies.length - 1; i >= 0; i--) {
      const ob = this.overboardBodies[i];
      ob.wVel.y -= 16.5 * dt;
      ob.wPos.addScaledVector(ob.wVel, dt);

      const rotStep = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(ob.wAng.x * dt, ob.wAng.y * dt, ob.wAng.z * dt)
      );
      ob.group.quaternion.premultiply(rotStep);

      const seaY = evaluateOceanHeight(ob.wPos.x, ob.wPos.z, time, rogue);
      if (!ob.splashed && ob.wPos.y <= seaY + ob.hy * 0.5) {
        ob.splashed = true;
        this.spawnSplash(ob.wPos.x, seaY, ob.wPos.z, Math.min(2.2, 0.7 + ob.mass * 0.16), 34);
        this.triggerOceanRing(ob.wPos.x, ob.wPos.z, Math.min(1.6, 0.75 + ob.mass * 0.1));
        this.playImpactSound(ob.mass * 1.4, 8.0);
        ob.wVel.y *= -0.15;
        ob.wVel.x *= 0.35;
        ob.wVel.z *= 0.35;
        ob.wAng.multiplyScalar(0.35);
      }

      if (ob.splashed) {
        ob.seaAge += dt;
        // Bob briefly then sink under the swells
        const targetFloat = seaY - Math.max(0, ob.seaAge - 1.4) * 2.4;
        ob.wVel.y += (targetFloat - ob.wPos.y) * 5.2 * dt;
        ob.wVel.multiplyScalar(Math.exp(-2.4 * dt));
        ob.wAng.multiplyScalar(Math.exp(-1.8 * dt));
        if (ob.seaAge > 6.5) {
          this.scene.remove(ob.group);
          this.overboardBodies.splice(i, 1);
          continue;
        }
      }

      ob.group.position.copy(ob.wPos);
    }

    this.recycleCargo(dt);
  }

  resolveVehicleCollisions(vehicle) {
    // 1) Resolve static deck obstacles (crane bases, wheelhouse bulkhead, ramp flank walls)
    for (const obs of DECK_OBSTACLES) {
      if (vehicle.y > obs.topY - 0.15) continue;
      for (const sphere of vehicle.spheres) {
        const cx = THREE.MathUtils.clamp(sphere.x, obs.x0, obs.x1);
        const cz = THREE.MathUtils.clamp(sphere.z, obs.z0, obs.z1);
        const dx = sphere.x - cx;
        const dz = sphere.z - cz;
        const distSq = dx * dx + dz * dz;
        if (distSq < sphere.r * sphere.r) {
          const dist = Math.sqrt(distSq) || 0.001;
          const nx = dx / dist;
          const nz = dz / dist;
          const push = sphere.r - dist;
          vehicle.x += nx * push;
          vehicle.z += nz * push;
          const vn = vehicle.vx * nx + vehicle.vz * nz;
          if (vn < 0) {
            vehicle.vx -= nx * vn * 1.25;
            vehicle.vz -= nz * vn * 1.25;
          }
          vehicle.syncSpheres();
        }
      }
    }

    // 2) Resolve dynamic cargo bodies (sliding containers can bump/shove the 4x4!)
    for (const b of this.deckBodies) {
      if (vehicle.y > b.y + b.hy + 0.25 || vehicle.y + 1.8 < b.y - b.hy) continue;
      for (const sphere of vehicle.spheres) {
        const cx = THREE.MathUtils.clamp(sphere.x, b.x - b.hx, b.x + b.hx);
        const cz = THREE.MathUtils.clamp(sphere.z, b.z - b.hz, b.z + b.hz);
        const dx = sphere.x - cx;
        const dz = sphere.z - cz;
        const distSq = dx * dx + dz * dz;
        if (distSq < sphere.r * sphere.r) {
          const dist = Math.sqrt(distSq) || 0.001;
          const nx = dist > 0.001 ? dx / dist : Math.sign(vehicle.x - b.x) || 1;
          const nz = dist > 0.001 ? dz / dist : 0;
          const push = sphere.r - dist;

          const vehMass = 2.0;
          const invB = b.anchored ? 0 : 1 / b.mass;
          const invV = 1 / vehMass;
          const ratioV = invV / (invV + invB);
          const ratioB = invB / (invV + invB);

          vehicle.x += nx * push * ratioV;
          vehicle.z += nz * push * ratioV;
          b.x -= nx * push * ratioB;
          b.z -= nz * push * ratioB;

          const relVx = vehicle.vx - b.vx;
          const relVz = vehicle.vz - b.vz;
          const relVn = relVx * nx + relVz * nz;
          if (relVn < 0) {
            const jImp = (-(1 + 0.35) * relVn) / (invV + invB);
            vehicle.vx += nx * jImp * invV;
            vehicle.vz += nz * jImp * invV;
            if (!b.anchored) {
              b.vx -= nx * jImp * invB;
              b.vz -= nz * jImp * invB;
            }
            if (Math.abs(relVn) > 3.5) {
              this.playImpactSound(1.2, Math.abs(relVn));
            }
          }
          vehicle.syncSpheres();
        }
      }
    }
  }
}
