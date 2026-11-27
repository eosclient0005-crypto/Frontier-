import * as THREE from 'three';
import { clamp, lerp, mulberry32 } from '../math/noise';
import { ProceduralTextureLibrary } from '../graphics/proceduralTextures';
import { VEHICLE_DESIGNS, VehicleDesignPreset } from '../vehicle/vehicleConfigs';
import { FrontierBuggyVisual } from '../vehicle/buggyMesh';
import { VehicleRigidBody } from '../physics/vehiclePhysics';
import { CrisscrossRootBridge, TrailCorridorWorld } from '../world/trailCorridor';
import { SteelBoxCollider } from '../world/hydraulicGauntletSystem';

export interface GauntletRival {
  id: string;
  callsign: string;
  colorHex: string;
  preset: VehicleDesignPreset;
  position: THREE.Vector3;
  velX: number;
  velY: number;
  speedMps: number;
  targetSpeedMps: number;
  laneOffset: number;
  desiredLaneOffset: number;
  laneSwitchTimer: number;
  yaw: number;
  wreckTimer: number;
  wreckSpin: number;
  wreckPitch: number;
  lastNudgedByPlayerTimer: number;
  grounded: boolean;
  visual: FrontierBuggyVisual;
  beaconMat: THREE.MeshBasicMaterial;
  wheelSpinAccum: number;
}

export class GauntletRivalPack {
  public readonly group = new THREE.Group();
  public readonly rivals: GauntletRival[] = [];
  public playerKnockouts = 0;
  public gatesThreaded = 0;
  public playerRank = 1;
  public totalRacers = 8;
  public raceFinished = false;
  public finishPlace = 1;

  private rng = mulberry32(884122);
  private _tmpNorm = new THREE.Vector3();
  private _rootNorm = new THREE.Vector3();
  private _fwd = new THREE.Vector3();
  private _right = new THREE.Vector3();
  private _quat = new THREE.Quaternion();
  private _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private _nearbyBridges: CrisscrossRootBridge[] = [];
  private passedGateIds = new Set<number>();

  public onRivalSmashedHazard?: (
    callsign: string,
    hazardLabel: string,
    wasPlayerBaitOrNudge: boolean,
    worldPos: THREE.Vector3
  ) => void;

  public onCarToCarCrash?: (worldPos: THREE.Vector3, intensity: number) => void;

  constructor(private textures: ProceduralTextureLibrary) {
    const defs = [
      { id: 'R1', callsign: 'VIPER-1', colorHex: '#ff5e3a', pace: 38.5 },
      { id: 'R2', callsign: 'ANVIL-2', colorHex: '#36d6ff', pace: 40.0 },
      { id: 'R3', callsign: 'PYRO-3', colorHex: '#ffd23f', pace: 37.2 },
      { id: 'R4', callsign: 'CHROME-4', colorHex: '#7cf052', pace: 41.2 },
      { id: 'R5', callsign: 'HAMMER-5', colorHex: '#d06bff', pace: 36.4 },
      { id: 'R6', callsign: 'CRUSHER-6', colorHex: '#ff9f43', pace: 39.2 },
      { id: 'R7', callsign: 'APEX-7', colorHex: '#ff4d6d', pace: 42.0 },
    ];

    const beaconGeo = new THREE.OctahedronGeometry(0.45, 0);

    defs.forEach((d, idx) => {
      const preset = VEHICLE_DESIGNS[(idx + 1) % VEHICLE_DESIGNS.length];
      const dummyCreep = new THREE.Group();
      const visual = new FrontierBuggyVisual(this.textures, dummyCreep);
      visual.setVehicleDesign(preset);

      const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(d.colorHex) });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(0, 2.35, 0);
      visual.chassisGroup.add(beacon);

      this.group.add(visual.root);

      this.rivals.push({
        id: d.id,
        callsign: d.callsign,
        colorHex: d.colorHex,
        preset,
        position: new THREE.Vector3(),
        velX: 0,
        velY: 0,
        speedMps: 18,
        targetSpeedMps: d.pace,
        laneOffset: ((idx % 4) - 1.5) * 4.2,
        desiredLaneOffset: ((idx % 4) - 1.5) * 4.2,
        laneSwitchTimer: 1.0 + idx * 0.4,
        yaw: 0,
        wreckTimer: 0,
        wreckSpin: 0,
        wreckPitch: 0,
        lastNudgedByPlayerTimer: 0,
        grounded: true,
        visual,
        beaconMat,
        wheelSpinAccum: 0,
      });
    });

    this.totalRacers = this.rivals.length + 1;
  }

  public resetGrid(world: TrailCorridorWorld, startZ = -10): void {
    this.playerKnockouts = 0;
    this.gatesThreaded = 0;
    this.playerRank = 4;
    this.raceFinished = false;
    this.passedGateIds.clear();

    this.rivals.forEach((r, idx) => {
      const row = Math.floor(idx / 3);
      const col = (idx % 3) - 1;
      const z = startZ - 8.0 - row * 9.5 + (idx % 2) * 1.6;
      const spec = world.getTrailSpec(z);
      const lat = col * 5.2 + (idx % 2 === 0 ? -1.1 : 1.1);
      const x = spec.centerX + lat;
      const gy = world.sampleHeightRaw(x, z).height;

      r.position.set(x, gy + 0.72, z);
      r.velX = 0;
      r.velY = 0;
      r.speedMps = 0;
      r.laneOffset = lat;
      r.desiredLaneOffset = lat;
      r.laneSwitchTimer = 1.2 + this.rng() * 1.8;
      r.yaw = Math.atan2(spec.slopeX, 1.0);
      r.wreckTimer = 0;
      r.wreckSpin = 0;
      r.wreckPitch = 0;
      r.lastNudgedByPlayerTimer = 0;
      r.grounded = true;
      r.visual.root.visible = true;
      this.syncRivalVisual(r, 0, spec.slopeX);
    });
  }

  public stepRivals(
    dt: number,
    world: TrailCorridorWorld,
    playerVehicle: VehicleRigidBody,
    steelColliders: SteelBoxCollider[],
    allowPlayerBumping: boolean,
    finishZ: number,
    holdOnGrid = false
  ): void {
    if (!this.group.visible) return;
    const safeDt = Math.min(dt, 0.05);

    if (holdOnGrid) {
      let aheadCount = 0;
      for (const r of this.rivals) {
        const sp = world.getTrailSpec(r.position.z);
        this.syncRivalVisual(r, 0, sp.slopeX);
        if (r.position.z < playerVehicle.position.z) aheadCount++;
      }
      this.playerRank = 1 + aheadCount;
      return;
    }

    // Count scissor gates player has cleanly threaded
    if (allowPlayerBumping) {
      for (const sc of steelColliders) {
        if (
          sc.kind === 'SCISSOR_DOOR' &&
          playerVehicle.position.z < sc.centerZ - 1.5 &&
          !this.passedGateIds.has(Math.floor(sc.centerZ))
        ) {
          this.passedGateIds.add(Math.floor(sc.centerZ));
          this.gatesThreaded++;
        }
      }
      if (!this.raceFinished && playerVehicle.position.z <= finishZ) {
        this.raceFinished = true;
        this.finishPlace = this.playerRank;
      }
    }

    const pFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(playerVehicle.quaternion);
    const pRight = new THREE.Vector3(1, 0, 0).applyQuaternion(playerVehicle.quaternion);

    for (const r of this.rivals) {
      r.lastNudgedByPlayerTimer = Math.max(0, r.lastNudgedByPlayerTimer - safeDt);

      // 1. Respawn far-behind rivals smoothly ahead/behind active focus so pack stays dense
      const refZ = allowPlayerBumping ? playerVehicle.position.z : world.playerPosUniform.value.z;
      if (r.position.z - refZ > 155) {
        const nz = refZ - 48 - this.rng() * 34;
        const sp = world.getTrailSpec(nz);
        const lat = (this.rng() - 0.5) * sp.halfWidth * 1.1;
        const gy = world.sampleHeightRaw(sp.centerX + lat, nz).height;
        r.position.set(sp.centerX + lat, gy + 0.72, nz);
        r.speedMps = r.targetSpeedMps * 0.85;
        r.velX = 0;
        r.velY = 0;
        r.wreckTimer = 0;
        r.laneOffset = lat;
        r.desiredLaneOffset = lat;
      }

      const spec = world.getTrailSpec(r.position.z);

      if (r.wreckTimer > 0) {
        r.wreckTimer = Math.max(0, r.wreckTimer - safeDt);
        r.position.x += r.velX * safeDt;
        r.position.z -= r.speedMps * safeDt;
        r.speedMps = Math.max(0, r.speedMps - 24.0 * safeDt);
        r.velX *= Math.exp(-3.0 * safeDt);
        r.velY -= 22.0 * safeDt;
        r.position.y += r.velY * safeDt;

        const gFloor = world.sampleHeightRaw(r.position.x, r.position.z).height + 0.62;
        if (r.position.y < gFloor) {
          r.position.y = gFloor;
          r.velY = Math.max(0, -r.velY * 0.25);
        }
        r.wreckSpin += 6.8 * safeDt;
        r.wreckPitch = Math.sin(r.wreckTimer * 7.0) * 0.25;

        if (r.wreckTimer <= 0) {
          // Recover cleanly onto track lane
          const spRec = world.getTrailSpec(r.position.z);
          r.laneOffset = clamp(r.position.x - spRec.centerX, -spRec.halfWidth * 0.65, spRec.halfWidth * 0.65);
          r.desiredLaneOffset = r.laneOffset;
          r.speedMps = 18.0;
          r.wreckSpin = 0;
          r.wreckPitch = 0;
        }
        this.syncRivalVisual(r, safeDt, spec.slopeX);
        continue;
      }

      // 2. Choose racing lane (follows shifting maze lanes or chicane scissor gaps, with slight imperfection so player can BAIT!)
      r.laneSwitchTimer -= safeDt;
      if (r.laneSwitchTimer <= 0) {
        r.laneSwitchTimer = world.currentBiome === 'SHIFTING_MAZE' ? 0.42 + this.rng() * 0.45 : 0.85 + this.rng() * 1.4;
        let biasOffset = (this.rng() - 0.5) * spec.halfWidth * 1.15;

        const mazeOpenOffset = world.getMazeOpenLaneOffsetAtZ(r.position.z, r.laneOffset);
        if (mazeOpenOffset !== null) {
          biasOffset = mazeOpenOffset + (this.rng() - 0.5) * 2.2;
        } else {
          const chicaneOffset = world.getGauntletChicaneOffsetAtZ(r.position.z);
          if (chicaneOffset !== null) {
            biasOffset = lerp(biasOffset, chicaneOffset, 0.78);
          }
        }
        r.desiredLaneOffset = clamp(biasOffset, -spec.halfWidth * 0.78, spec.halfWidth * 0.78);
      }

      // Rubber-banding competitive pack pacing relative to player
      let desiredSpd = r.targetSpeedMps;
      if (allowPlayerBumping) {
        const dzToPlayer = playerVehicle.position.z - r.position.z; // >0 means rival is ahead
        if (dzToPlayer > 75) desiredSpd *= 0.84;
        else if (dzToPlayer < -45) desiredSpd *= 1.18;
      }
      r.speedMps = lerp(r.speedMps, desiredSpd, clamp(1.9 * safeDt, 0, 1));

      // Lateral steering toward desiredLaneOffset + residual shove velocity from player bumps!
      const targetWorldX = spec.centerX + r.desiredLaneOffset;
      const errX = targetWorldX - r.position.x;
      const steerLateralVel = clamp(errX * 2.2, -11.5, 11.5);
      r.velX = lerp(r.velX, steerLateralVel, clamp(3.4 * safeDt, 0, 1));

      // Move Rival along -Z & X
      r.position.x += r.velX * safeDt;
      r.position.z -= r.speedMps * safeDt;

      // Keep inside concrete curb rails
      const curSpec = world.getTrailSpec(r.position.z);
      const maxX = curSpec.halfWidth - 1.25;
      if (Math.abs(r.position.x - curSpec.centerX) > maxX) {
        const s = Math.sign(r.position.x - curSpec.centerX);
        r.position.x = curSpec.centerX + s * maxX;
        r.velX = -s * 3.5;
      }

      // Terrain + Fallen Steel Launch Ramp Support!
      const tSamp = world.sampleTerrain(r.position.x, r.position.z, this._tmpNorm);
      let floorY = tSamp.height;
      world.getNearbyRootBridges(r.position.z - 22, r.position.z + 22, this._nearbyBridges);
      const rampY = world.sampleCrisscrossRootDeck(
        r.position.x,
        r.position.z,
        r.position.y + 1.0,
        this._nearbyBridges,
        this._rootNorm
      );
      if (rampY !== null && rampY > floorY) {
        floorY = rampY;
        const slopePitch = clamp((rampY - tSamp.height) * 0.25, 0, 0.28);
        if (r.grounded && slopePitch > 0.06 && r.speedMps > 20) {
          r.velY = Math.max(r.velY, r.speedMps * Math.sin(slopePitch) * 1.15);
        }
      }

      const rideY = floorY + 0.68;
      r.velY -= 21.0 * safeDt;
      r.position.y += r.velY * safeDt;
      if (r.position.y <= rideY) {
        r.position.y = rideY;
        r.velY = 0;
        r.grounded = true;
      } else {
        r.grounded = false;
      }

      // 3. PLAYER <-> RIVAL CAR-TO-CAR BUMPING & LATERAL SHOVING!
      if (allowPlayerBumping) {
        const dx = r.position.x - playerVehicle.position.x;
        const dz = r.position.z - playerVehicle.position.z;
        const dy = Math.abs(r.position.y - playerVehicle.position.y);
        const minD = 2.25;
        const dSq = dx * dx + dz * dz;
        if (dy < 1.95 && dSq < minD * minD && dSq > 1e-5) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const nz = dz / d;
          const overlap = minD - d;

          // Separate hulls cleanly
          r.position.x += nx * overlap * 0.62;
          r.position.z += nz * overlap * 0.62;
          playerVehicle.position.x -= nx * overlap * 0.38;
          playerVehicle.position.z -= nz * overlap * 0.38;

          // Transfer strong lateral/forward momentum so player can NUDGE rivals into closing gates!
          const pVx = playerVehicle.linearVelocity.x;
          const pVz = playerVehicle.linearVelocity.z;
          const relVx = pVx - r.velX;
          const relVz = pVz - -r.speedMps;
          const approach = relVx * nx + relVz * nz;
          const shoveMag = Math.max(4.5, approach * 1.25);

          r.velX += nx * shoveMag * 1.45;
          r.speedMps = clamp(r.speedMps - nz * shoveMag * 0.75, 10, 48);
          r.desiredLaneOffset = clamp(r.position.x - curSpec.centerX + nx * 6.5, -curSpec.halfWidth * 0.85, curSpec.halfWidth * 0.85);
          r.lastNudgedByPlayerTimer = 4.2; // Credit knockout if they hit a door or press within 4.2s!

          // Tactile feedback bounce on player chassis
          playerVehicle.linearVelocity.x -= nx * shoveMag * 0.42;
          playerVehicle.linearVelocity.z -= nz * shoveMag * 0.42;
          const localSide = nx * pRight.x + nz * pRight.z;
          playerVehicle.angularVelocity.y += clamp(localSide * 1.4, -1.6, 1.6);

          if (this.onCarToCarCrash) {
            this.onCarToCarCrash(
              new THREE.Vector3(
                (r.position.x + playerVehicle.position.x) * 0.5,
                r.position.y + 0.4,
                (r.position.z + playerVehicle.position.z) * 0.5
              ),
              clamp(shoveMag / 16.0, 0.3, 1.0)
            );
          }
        }
      }

      // 4. RIVAL vs DYNAMIC STEEL COLLIDERS (SCISSOR DOORS, PISTON PRESSES, SWINGING GANTRIES)
      for (const col of steelColliders) {
        if (r.position.y > col.maxY + 0.35 || r.position.y + 1.2 < col.minY) continue;
        const dx = r.position.x - col.centerX;
        const dz = r.position.z - col.centerZ;
        const locR = dx * col.rightX + dz * col.rightZ;
        const locF = dx * col.fwdX + dz * col.fwdZ;

        const clampR = clamp(locR, -col.halfWidth, col.halfWidth);
        const clampF = clamp(locF, -col.halfDepth, col.halfDepth);
        const diffR = locR - clampR;
        const diffF = locF - clampF;
        const carRad = 1.08;

        if (diffR * diffR + diffF * diffF < carRad * carRad) {
          const wasHazardKill =
            col.kind === 'SCISSOR_DOOR' ||
            (col.kind === 'PRESS_RAM' && col.lethalClosing) ||
            col.kind === 'GANTRY_HEAD' ||
            (col.kind === 'SLIDING_WALL' && col.lethalClosing);

          const pushSignR = diffR !== 0 ? Math.sign(diffR) : -Math.sign(locR) || 1;
          const pushSignF = diffF !== 0 ? Math.sign(diffF) : 1;

          if (wasHazardKill) {
            // KNOCKED OUT BY GAUNTLET OR SHIFTING MAZE HAZARD!
            const wasPlayerAssist =
              r.lastNudgedByPlayerTimer > 0 ||
              (allowPlayerBumping &&
                Math.hypot(r.position.x - playerVehicle.position.x, r.position.z - playerVehicle.position.z) < 22.0);
            if (wasPlayerAssist) {
              this.playerKnockouts++;
            }
            r.wreckTimer = 3.8;
            r.velX = col.velX * 1.15 + col.rightX * pushSignR * 9.5;
            r.velY = 5.2;
            r.speedMps = Math.max(4, r.speedMps * 0.35);
            r.position.z += col.fwdZ * pushSignF * 1.4;

            if (this.onRivalSmashedHazard) {
              this.onRivalSmashedHazard(r.callsign, col.label, wasPlayerAssist, r.position.clone());
            }
            break;
          } else {
            // Deflect cleanly off static blast barricade / stationary maze wall & steer out!
            r.position.x += col.rightX * pushSignR * 1.05;
            r.velX = col.rightX * pushSignR * 8.5;
            r.speedMps = Math.max(12, r.speedMps * 0.78);
            const openGuide = world.getMazeOpenLaneOffsetAtZ(r.position.z - 16.0, r.desiredLaneOffset + pushSignR * 6.0);
            if (openGuide !== null) {
              r.desiredLaneOffset = openGuide;
            }
          }
        }
      }

      // Heading aligns with velocity vector along tunnel
      const targetYaw = Math.atan2(-r.velX, r.speedMps);
      r.yaw = lerp(r.yaw, targetYaw, clamp(8.0 * safeDt, 0, 1));
      this.syncRivalVisual(r, safeDt, curSpec.slopeX);
    }

    // Update Live Race Position (1 / 8)
    let aheadCount = 0;
    for (const r of this.rivals) {
      if (r.position.z < playerVehicle.position.z) aheadCount++;
    }
    this.playerRank = aheadCount + 1;
    void pFwd;
  }

  private syncRivalVisual(r: GauntletRival, dt: number, _slopeX: number): void {
    this._euler.set(r.wreckPitch, r.yaw + r.wreckSpin, clamp(-r.velX * 0.025, -0.22, 0.22), 'YXZ');
    this._quat.setFromEuler(this._euler);
    r.wheelSpinAccum -= (r.speedMps / r.preset.wheelRadius) * dt;
    r.visual.syncRivalPose(
      r.preset,
      r.position,
      this._quat,
      r.wheelSpinAccum,
      clamp(-r.velX * 0.03, -0.35, 0.35),
      r.speedMps > 38 && r.wreckTimer <= 0
    );
  }
}
