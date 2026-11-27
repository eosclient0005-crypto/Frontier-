import * as THREE from 'three';
import { clamp, lerp, mulberry32 } from '../math/noise';
import { ProceduralTextureLibrary } from '../graphics/proceduralTextures';
import { CrisscrossRootBridge } from './trailCorridor';
import { HazardTelemetrySnapshot, SteelBoxCollider } from './hydraulicGauntletSystem';

export interface SlidingMazeWall {
  id: number;
  centerX: number;
  floorY: number;
  centerZ: number;
  yaw: number;
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
  laneTargetsX: number[]; // local lateral positions blocking 2 of 3 lanes or 1 of 3 lanes
  wallWidth: number;
  wallHeight: number;
  wallDepth: number;
  meshGroup: THREE.Group;
  collider: SteelBoxCollider;
  currentLocalX: number;
  startLocalX: number;
  targetLocalX: number;
  moveProgress: number; // 0..1 when sliding
  isSliding: boolean;
  shudderTimer: number;
  dwellTimer: number;
  currentSlotIdx: number;
  rngState: number;
}

export interface TurntableMazeBaffle {
  id: number;
  centerX: number;
  floorY: number;
  centerZ: number;
  baseYaw: number;
  pivotGroup: THREE.Group;
  collider: SteelBoxCollider;
  currentAngle: number;
  startAngle: number;
  targetAngle: number;
  turnProgress: number;
  isTurning: boolean;
  shudderTimer: number;
  dwellTimer: number;
  rngState: number;
}

export interface CounterweightRampGate {
  id: number;
  centerX: number;
  floorY: number;
  centerZ: number;
  yaw: number;
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
  rampPivotGroup: THREE.Group;
  rampBridge: CrisscrossRootBridge;
  sillGroup: THREE.Group;
  sillCollider: SteelBoxCollider;
  sillBaseY: number;
  currentAngle: number;
  cycleTimer: number;
  rampUp: boolean;
  dwellDuration: number;
  rngState: number;
}

export interface MazeSector {
  sectorIndex: number;
  centerZ: number;
  centerX: number;
  floorY: number;
  yaw: number;
  openLaneGuess: -1 | 0 | 1; // Current primary clear lane (-1 left, 0 center, +1 right)
  rowWalls: SlidingMazeWall[];
  turntables: TurntableMazeBaffle[];
  ramps: CounterweightRampGate[];
  staticColliders: SteelBoxCollider[];
}

export interface ShiftingMazeChunkData {
  chunkIndex: number;
  zStart: number;
  sectors: MazeSector[];
}

const LANE_OFFSETS = [-11.5, 0.0, 11.5] as const;

export class ShiftingMazeBuilder {
  public readonly carvedLimestoneMat: THREE.MeshStandardMaterial;
  public readonly weatheredSlateMat: THREE.MeshStandardMaterial;
  public readonly timberCribbingMat: THREE.MeshStandardMaterial;
  public readonly forgedIronMat: THREE.MeshStandardMaterial;
  public readonly rustedRailMat: THREE.MeshStandardMaterial;
  public readonly dryTimberDeckMat: THREE.MeshStandardMaterial;

  public readonly atmosphereFxGroup = new THREE.Group();
  private dustPoints!: THREE.Points;
  private dustPositions!: Float32Array;
  private dustVelocities!: Float32Array;
  private readonly dustCount = 950;

  private nextId = 1;
  private nextBridgeId = 120000;

  public onWallShiftStart?: (pos: THREE.Vector3) => void;
  public onWallLockImpact?: (pos: THREE.Vector3) => void;

  constructor(textures: ProceduralTextureLibrary) {
    // 1. Sunlit quarried limestone/sandstone monolith blocks
    this.carvedLimestoneMat = new THREE.MeshStandardMaterial({
      color: 0xb6a388,
      map: textures.rock.map,
      normalMap: textures.rock.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.91,
      metalness: 0.04,
    });

    // 2. Darker slate/basalt coping & counterweight core blocks
    this.weatheredSlateMat = new THREE.MeshStandardMaterial({
      color: 0x5c6066,
      map: textures.rock.map,
      normalMap: textures.rock.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughness: 0.86,
      metalness: 0.14,
    });

    // 3. Heavy timber cribbing & bumper skids bolted to sliding stone walls
    this.timberCribbingMat = new THREE.MeshStandardMaterial({
      color: 0x76583d,
      map: textures.bark.map,
      normalMap: textures.bark.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.92,
      metalness: 0.02,
    });

    // 4. Forged iron sled frames, turntable rings & bracing straps
    this.forgedIronMat = new THREE.MeshStandardMaterial({
      color: 0x3b4046,
      roughness: 0.56,
      metalness: 0.72,
    });

    // 5. Oxidized iron floor guide rails
    this.rustedRailMat = new THREE.MeshStandardMaterial({
      color: 0x6b4531,
      roughness: 0.68,
      metalness: 0.54,
    });

    // 6. Sun-worn heavy oak & iron-strapped jump ramps
    this.dryTimberDeckMat = new THREE.MeshStandardMaterial({
      color: 0x8d6e4c,
      map: textures.bark.map,
      normalMap: textures.bark.normalMap,
      roughness: 0.88,
      metalness: 0.08,
    });

    this.initCanyonDust();
  }

  private initCanyonDust(): void {
    this.dustPositions = new Float32Array(this.dustCount * 3);
    this.dustVelocities = new Float32Array(this.dustCount * 3);
    const rng = mulberry32(84217);
    for (let i = 0; i < this.dustCount; i++) {
      this.dustPositions[i * 3] = (rng() - 0.5) * 62;
      this.dustPositions[i * 3 + 1] = 0.3 + rng() * 16.0;
      this.dustPositions[i * 3 + 2] = (rng() - 0.5) * 160;
      this.dustVelocities[i * 3] = (rng() - 0.5) * 2.8;
      this.dustVelocities[i * 3 + 1] = 0.08 + rng() * 0.35;
      this.dustVelocities[i * 3 + 2] = (rng() - 0.5) * 2.2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xdcc7a4,
      size: 0.55,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.dustPoints.frustumCulled = false;
    this.atmosphereFxGroup.add(this.dustPoints);
  }

  public populateChunk(
    chunkGroup: THREE.Group,
    chunkIndex: number,
    zStart: number,
    chunkLength: number,
    getTrailSpec: (z: number) => {
      centerX: number;
      slopeX: number;
      baseY: number;
      halfWidth: number;
    },
    sampleHeight: (x: number, z: number) => number,
    rootBridgesOut: CrisscrossRootBridge[]
  ): ShiftingMazeChunkData {
    const rng = mulberry32(((chunkIndex + 9311) * 2654435761) >>> 0);
    const sectors: MazeSector[] = [];

    // Place natural quarry rock retaining buttresses along canyon walls
    this.buildQuarryLedges(chunkGroup, chunkIndex, zStart, chunkLength, rng, getTrailSpec, sampleHeight);

    if (chunkIndex < 0) {
      return { chunkIndex, zStart, sectors };
    }

    // Two deep Shifting Maze Sectors per 112m chunk (every ~56m!)
    const sectorFractions = chunkIndex === 0 ? [0.46, 0.88] : [0.28, 0.78];

    sectorFractions.forEach((frac, sIdx) => {
      const sz = zStart - frac * chunkLength;
      if (sz > -44) return; // Leave clean starting grid -10..-44

      const sp = getTrailSpec(sz);
      const yaw = Math.atan2(sp.slopeX, 1.0);
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const fy = sampleHeight(sp.centerX, sz);

      const staticColliders: SteelBoxCollider[] = [];
      const rowWalls: SlidingMazeWall[] = [];
      const turntables: TurntableMazeBaffle[] = [];
      const ramps: CounterweightRampGate[] = [];

      // A. Longitudinal stone-and-timber divider spine walls splitting the canyon into 3 lanes,
      //    positioned cleanly at ±9.0m (spanning ±5.5..±12.5m), leaving an 11m central turntable plaza!
      for (const divX of [-5.8, 5.8]) {
        for (const zOff of [-9.0, 9.0]) {
          // Asymmetric cross-cut variations keep every sector unique
          if (rng() < 0.22) continue;
          const wx = sp.centerX + rightX * divX - fwdX * zOff;
          const wz = sz + rightZ * divX - fwdZ * zOff;
          const wy = sampleHeight(wx, wz);
          const col = this.spawnLongitudinalDivider(
            chunkGroup,
            wx,
            wy,
            wz,
            yaw,
            fwdX,
            fwdZ,
            rightX,
            rightZ,
            8.8,
            2.1,
            7.0
          );
          staticColliders.push(col);
        }
      }

      // B. Ground-rail sliding stone lock monoliths!
      //    Row 1 sits at +19.5m (entry), Row 2 sits at -19.5m (exit), giving 5.4m cross-alleys on each side!
      const wallRows = [19.5, -19.5];
      wallRows.forEach((localRowZ, rIdx) => {
        const rz = sz - fwdZ * localRowZ;
        const rSpec = getTrailSpec(rz);
        const rYaw = Math.atan2(rSpec.slopeX, 1.0);
        const rFwdX = -Math.sin(rYaw);
        const rFwdZ = -Math.cos(rYaw);
        const rRightX = Math.cos(rYaw);
        const rRightZ = -Math.sin(rYaw);
        const rFloorY = sampleHeight(rSpec.centerX, rz);

        // Alternate between a sweeping 2-lane monolith and dual 1-lane shifting blocks
        const isDoubleSlotBlock = (chunkIndex + sIdx + rIdx) % 2 === 0;
        if (isDoubleSlotBlock) {
          const targets = [-6.2, 6.2];
          const initSlot = Math.floor(rng() * targets.length);
          const sw = this.spawnSlidingMonolith(
            chunkGroup,
            rSpec.centerX,
            rFloorY,
            rz,
            rYaw,
            rFwdX,
            rFwdZ,
            rRightX,
            rRightZ,
            targets,
            initSlot,
            20.5,
            10.5,
            3.0,
            lerp(1.4, 2.8, rng()),
            ((chunkIndex * 73 + sIdx * 31 + rIdx * 17) * 977) >>> 0
          );
          rowWalls.push(sw);
        } else {
          const slotA = Math.floor(rng() * 2);
          const slotB = slotA === 1 ? 0 : Math.floor(rng() * 2);
          const swA = this.spawnSlidingMonolith(
            chunkGroup,
            rSpec.centerX,
            rFloorY,
            rz,
            rYaw,
            rFwdX,
            rFwdZ,
            rRightX,
            rRightZ,
            [-12.2, -0.5],
            slotA,
            9.8,
            10.0,
            2.9,
            lerp(1.3, 2.5, rng()),
            ((chunkIndex * 53 + sIdx * 19 + rIdx * 11 + 3) * 811) >>> 0
          );
          const swB = this.spawnSlidingMonolith(
            chunkGroup,
            rSpec.centerX,
            rFloorY,
            rz,
            rYaw,
            rFwdX,
            rFwdZ,
            rRightX,
            rRightZ,
            [12.2, 0.5],
            slotB,
            9.8,
            10.0,
            2.9,
            lerp(1.5, 2.9, rng()),
            ((chunkIndex * 59 + sIdx * 23 + rIdx * 13 + 7) * 829) >>> 0
          );
          rowWalls.push(swA, swB);
        }

        // Embedded ground iron rail tracks across canyon floor
        this.spawnRailTrack(chunkGroup, rSpec.centerX, rFloorY, rz, rYaw, rSpec.halfWidth * 1.9);
      });

      // C. 90-degree Pivoting Quarry Turntable Lock Baffle inside the central transfer plaza!
      const turnX = sp.centerX + rightX * ((rng() - 0.5) * 1.4);
      const turnZ = sz + rightZ * ((rng() - 0.5) * 1.4);
      const turnY = sampleHeight(turnX, turnZ);
      const tb = this.spawnTurntableBaffle(
        chunkGroup,
        turnX,
        turnY,
        turnZ,
        yaw,
        lerp(1.6, 3.0, rng()),
        ((chunkIndex * 97 + sIdx * 43) * 613) >>> 0
      );
      turntables.push(tb);

      // D. Counterweight Timber-Iron Jump Ramp + Retractable Stone Weir Sill past the exit row!
      const rampLaneX = LANE_OFFSETS[(chunkIndex + sIdx) % 3];
      const rx = sp.centerX + rightX * rampLaneX + fwdX * 26.5;
      const rz = sz + rightZ * rampLaneX + fwdZ * 26.5;
      const ry = sampleHeight(rx, rz);
      const sillX = rx + fwdX * 13.5;
      const sillZ = rz + fwdZ * 13.5;
      const sillY = sampleHeight(sillX, sillZ);
      const cwRamp = this.spawnCounterweightRamp(
        chunkGroup,
        chunkIndex,
        rx,
        ry,
        rz,
        sillX,
        sillY,
        sillZ,
        yaw,
        fwdX,
        fwdZ,
        rightX,
        rightZ,
        ((chunkIndex * 41 + sIdx * 29) * 709) >>> 0
      );
      ramps.push(cwRamp);
      rootBridgesOut.push(cwRamp.rampBridge);
      staticColliders.push(cwRamp.sillCollider);

      sectors.push({
        sectorIndex: chunkIndex * 2 + sIdx,
        centerZ: sz,
        centerX: sp.centerX,
        floorY: fy,
        yaw,
        openLaneGuess: 0,
        rowWalls,
        turntables,
        ramps,
        staticColliders,
      });
    });

    return { chunkIndex, zStart, sectors };
  }

  private buildQuarryLedges(
    chunkGroup: THREE.Group,
    chunkIndex: number,
    zStart: number,
    chunkLength: number,
    _rng: () => number,
    getTrailSpec: (z: number) => {
      centerX: number;
      slopeX: number;
      baseY: number;
      halfWidth: number;
    },
    sampleHeight: (x: number, z: number) => number
  ): void {
    const rng = mulberry32(((chunkIndex + 4099) * 1664525 + 1013904223) >>> 0);
    // Grounded angular quarried rock outcrops & low stacked timber crib berms anchored along canyon margins
    const count = 7;
    const rockGeo = new THREE.DodecahedronGeometry(4.2, 0);
    const sleeperGeo = new THREE.BoxGeometry(0.95, 1.15, 8.4);

    for (let i = 0; i < count; i++) {
      const z = zStart - ((i + 0.5) / count) * chunkLength;
      const sp = getTrailSpec(z);
      const yaw = Math.atan2(sp.slopeX, 1.0);
      for (const sx of [-1, 1]) {
        const bx = sp.centerX + sx * (sp.halfWidth + 3.4 + rng() * 1.8);
        const by = sampleHeight(bx, z);
        const floorY = sampleHeight(sp.centerX + sx * sp.halfWidth, z);
        const rockButtress = new THREE.Mesh(
          rockGeo,
          i % 2 === 0 ? this.carvedLimestoneMat : this.weatheredSlateMat
        );
        rockButtress.position.set(bx, Math.min(by, floorY + 2.6) - 0.9, z);
        rockButtress.rotation.set((rng() - 0.5) * 0.55, yaw + rng() * Math.PI, (rng() - 0.5) * 0.45);
        rockButtress.scale.set(lerp(1.05, 1.55, rng()), lerp(0.95, 1.45, rng()), lerp(1.3, 2.0, rng()));
        rockButtress.castShadow = true;
        rockButtress.receiveShadow = true;
        chunkGroup.add(rockButtress);

        const wallEdgeX = sp.centerX + sx * (sp.halfWidth + 0.15);
        const edgeY = sampleHeight(wallEdgeX, z);
        if (i % 2 === 0) {
          const sleeper = new THREE.Mesh(sleeperGeo, this.timberCribbingMat);
          sleeper.position.set(wallEdgeX, edgeY + 0.48, z);
          sleeper.rotation.y = yaw;
          sleeper.castShadow = true;
          sleeper.receiveShadow = true;
          chunkGroup.add(sleeper);
        }
      }
    }
  }

  private spawnRailTrack(
    chunkGroup: THREE.Group,
    cx: number,
    fy: number,
    cz: number,
    yaw: number,
    spanW: number
  ): void {
    const railGroup = new THREE.Group();
    railGroup.position.set(cx, fy + 0.04, cz);
    railGroup.rotation.y = yaw;

    const trench = new THREE.Mesh(
      new THREE.BoxGeometry(spanW, 0.12, 3.6),
      this.weatheredSlateMat
    );
    trench.receiveShadow = true;
    railGroup.add(trench);

    for (const rz of [-1.05, 1.05]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(spanW, 0.22, 0.26), this.rustedRailMat);
      rail.position.set(0, 0.08, rz);
      railGroup.add(rail);
    }
    chunkGroup.add(railGroup);
  }

  private spawnLongitudinalDivider(
    chunkGroup: THREE.Group,
    cx: number,
    fy: number,
    cz: number,
    yaw: number,
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number,
    height: number,
    width: number,
    depth: number
  ): SteelBoxCollider {
    const g = new THREE.Group();
    g.position.set(cx, fy, cz);
    g.rotation.y = yaw;

    const core = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), this.carvedLimestoneMat);
    core.position.y = height * 0.5;
    core.castShadow = true;
    core.receiveShadow = true;
    g.add(core);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(width + 0.24, 0.7, depth + 0.2), this.weatheredSlateMat);
    cap.position.y = height + 0.3;
    g.add(cap);

    // Timber skid rails at vehicle bumper height
    for (const sy of [0.95, 2.2]) {
      const rub = new THREE.Mesh(new THREE.BoxGeometry(width + 0.28, 0.42, depth - 0.3), this.timberCribbingMat);
      rub.position.y = sy;
      g.add(rub);
    }
    chunkGroup.add(g);

    return {
      id: this.nextId++,
      kind: 'MAZE_DIVIDER',
      centerX: cx,
      centerY: fy + height * 0.5,
      centerZ: cz,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      halfWidth: width * 0.5 + 0.14,
      halfDepth: depth * 0.5,
      minY: fy,
      maxY: fy + height + 0.6,
      velX: 0,
      velZ: 0,
      lethalClosing: false,
      label: 'QUARRY DIVIDER WALL',
    };
  }

  private spawnSlidingMonolith(
    chunkGroup: THREE.Group,
    centerX: number,
    floorY: number,
    centerZ: number,
    yaw: number,
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number,
    laneTargetsX: number[],
    initSlotIdx: number,
    wallWidth: number,
    wallHeight: number,
    wallDepth: number,
    initDwell: number,
    rngState: number
  ): SlidingMazeWall {
    const meshGroup = new THREE.Group();
    const initLocalX = laneTargetsX[initSlotIdx];
    meshGroup.position.set(
      centerX + rightX * initLocalX,
      floorY,
      centerZ + rightZ * initLocalX
    );
    meshGroup.rotation.y = yaw;

    // Massive quarried limestone/slate wall block on heavy iron skid sled
    const sled = new THREE.Mesh(
      new THREE.BoxGeometry(wallWidth + 0.4, 0.8, wallDepth + 0.5),
      this.forgedIronMat
    );
    sled.position.y = 0.4;
    meshGroup.add(sled);

    const lowerBlock = new THREE.Mesh(
      new THREE.BoxGeometry(wallWidth, wallHeight * 0.58, wallDepth),
      this.carvedLimestoneMat
    );
    lowerBlock.position.y = 0.8 + wallHeight * 0.29;
    lowerBlock.castShadow = true;
    lowerBlock.receiveShadow = true;
    meshGroup.add(lowerBlock);

    const upperBlock = new THREE.Mesh(
      new THREE.BoxGeometry(wallWidth - 0.6, wallHeight * 0.42, wallDepth - 0.35),
      this.weatheredSlateMat
    );
    upperBlock.position.y = 0.8 + wallHeight * 0.79;
    upperBlock.castShadow = true;
    meshGroup.add(upperBlock);

    // Timber impact cribbing fenders front & back
    for (const fz of [-wallDepth * 0.5 - 0.14, wallDepth * 0.5 + 0.14]) {
      const timber = new THREE.Mesh(
        new THREE.BoxGeometry(wallWidth - 0.4, 1.35, 0.32),
        this.timberCribbingMat
      );
      timber.position.set(0, 1.35, fz);
      meshGroup.add(timber);
    }

    // Iron vertical tie-straps
    for (const bx of [-wallWidth * 0.32, 0, wallWidth * 0.32]) {
      const strap = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, wallHeight + 0.4, wallDepth + 0.24),
        this.forgedIronMat
      );
      strap.position.set(bx, 0.8 + wallHeight * 0.5, 0);
      meshGroup.add(strap);
    }

    chunkGroup.add(meshGroup);

    const collider: SteelBoxCollider = {
      id: this.nextId++,
      kind: 'SLIDING_WALL',
      centerX: centerX + rightX * initLocalX,
      centerY: floorY + wallHeight * 0.5,
      centerZ: centerZ + rightZ * initLocalX,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      halfWidth: wallWidth * 0.5 + 0.15,
      halfDepth: wallDepth * 0.5 + 0.22,
      minY: floorY,
      maxY: floorY + wallHeight + 1.0,
      velX: 0,
      velZ: 0,
      lethalClosing: false,
      label: 'SHIFTING MONOLITH WALL',
    };

    return {
      id: this.nextId++,
      centerX,
      floorY,
      centerZ,
      yaw,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      laneTargetsX,
      wallWidth,
      wallHeight,
      wallDepth,
      meshGroup,
      collider,
      currentLocalX: initLocalX,
      startLocalX: initLocalX,
      targetLocalX: initLocalX,
      moveProgress: 1,
      isSliding: false,
      shudderTimer: 0,
      dwellTimer: initDwell,
      currentSlotIdx: initSlotIdx,
      rngState,
    };
  }

  private spawnTurntableBaffle(
    chunkGroup: THREE.Group,
    centerX: number,
    floorY: number,
    centerZ: number,
    baseYaw: number,
    initDwell: number,
    rngState: number
  ): TurntableMazeBaffle {
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(4.5, 4.9, 0.28, 18),
      this.forgedIronMat
    );
    ring.position.set(centerX, floorY + 0.08, centerZ);
    ring.receiveShadow = true;
    chunkGroup.add(ring);

    const pivotGroup = new THREE.Group();
    pivotGroup.position.set(centerX, floorY, centerZ);

    const wallLen = 8.8;
    const wallThick = 2.2;
    const wallH = 8.4;

    const stone = new THREE.Mesh(
      new THREE.BoxGeometry(wallThick, wallH, wallLen),
      this.carvedLimestoneMat
    );
    stone.position.y = wallH * 0.5;
    stone.castShadow = true;
    stone.receiveShadow = true;
    pivotGroup.add(stone);

    const ironBrace = new THREE.Mesh(
      new THREE.BoxGeometry(wallThick + 0.28, 1.35, wallLen + 0.25),
      this.timberCribbingMat
    );
    ironBrace.position.y = 1.35;
    pivotGroup.add(ironBrace);

    chunkGroup.add(pivotGroup);

    const initAngle = baseYaw + (rngState % 2 === 0 ? 0 : Math.PI * 0.5);
    pivotGroup.rotation.y = initAngle;

    const fwdX = -Math.sin(initAngle);
    const fwdZ = -Math.cos(initAngle);
    const rightX = Math.cos(initAngle);
    const rightZ = -Math.sin(initAngle);

    const collider: SteelBoxCollider = {
      id: this.nextId++,
      kind: 'SLIDING_WALL',
      centerX,
      centerY: floorY + wallH * 0.5,
      centerZ,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      halfWidth: wallThick * 0.5 + 0.14,
      halfDepth: wallLen * 0.5 + 0.14,
      minY: floorY,
      maxY: floorY + wallH,
      velX: 0,
      velZ: 0,
      lethalClosing: false,
      label: 'PIVOTING LOCK BAFFLE',
    };

    return {
      id: this.nextId++,
      centerX,
      floorY,
      centerZ,
      baseYaw,
      pivotGroup,
      collider,
      currentAngle: initAngle,
      startAngle: initAngle,
      targetAngle: initAngle,
      turnProgress: 1,
      isTurning: false,
      shudderTimer: 0,
      dwellTimer: initDwell,
      rngState,
    };
  }

  private spawnCounterweightRamp(
    chunkGroup: THREE.Group,
    chunkIndex: number,
    centerX: number,
    floorY: number,
    centerZ: number,
    sillX: number,
    sillY: number,
    sillZ: number,
    yaw: number,
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number,
    rngState: number
  ): CounterweightRampGate {
    const g = new THREE.Group();
    g.position.set(centerX, floorY, centerZ);
    g.rotation.y = yaw;
    chunkGroup.add(g);

    // Timber cribbing A-frame posts beside the jump ramp
    for (const sx of [-4.1, 4.1]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 5.2, 0.7),
        this.timberCribbingMat
      );
      post.position.set(sx, 2.6, -4.5);
      post.castShadow = true;
      g.add(post);
    }

    const rampLen = 12.6;
    const rampW = 7.4;
    const rampPivotGroup = new THREE.Group();
    rampPivotGroup.position.set(0, 0.16, 4.0);
    g.add(rampPivotGroup);

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(rampW, 0.34, rampLen),
      this.dryTimberDeckMat
    );
    deck.position.set(0, 0.05, -rampLen * 0.5);
    deck.castShadow = true;
    deck.receiveShadow = true;
    rampPivotGroup.add(deck);

    const ironLip = new THREE.Mesh(
      new THREE.BoxGeometry(rampW + 0.15, 0.38, 0.8),
      this.forgedIronMat
    );
    ironLip.position.set(0, 0.06, -rampLen + 0.4);
    rampPivotGroup.add(ironLip);

    // Retractable stone weir sill coupled to the counterweight ramp
    const sillGroup = new THREE.Group();
    const startUp = rngState % 2 === 0;
    const initDrop = startUp ? 0 : -2.35;
    sillGroup.position.set(sillX, sillY + initDrop, sillZ);
    sillGroup.rotation.y = yaw;
    const sillCore = new THREE.Mesh(
      new THREE.BoxGeometry(7.6, 1.75, 1.6),
      this.carvedLimestoneMat
    );
    sillCore.position.y = 0.88;
    sillCore.castShadow = true;
    sillCore.receiveShadow = true;
    sillGroup.add(sillCore);
    const sillCap = new THREE.Mesh(
      new THREE.BoxGeometry(7.8, 0.45, 1.8),
      this.weatheredSlateMat
    );
    sillCap.position.y = 1.85;
    sillGroup.add(sillCap);
    chunkGroup.add(sillGroup);

    const sillCollider: SteelBoxCollider = {
      id: this.nextId++,
      kind: 'MAZE_DIVIDER',
      centerX: sillX,
      centerY: sillY + initDrop + 0.9,
      centerZ: sillZ,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      halfWidth: 3.9,
      halfDepth: 0.9,
      minY: sillY + initDrop,
      maxY: sillY + initDrop + 2.1,
      velX: 0,
      velZ: 0,
      lethalClosing: false,
      label: 'COUNTERWEIGHT WEIR SILL',
    };

    const hingeWorldX = centerX - fwdX * 4.0;
    const hingeWorldZ = centerZ - fwdZ * 4.0;
    const tipWorldX = hingeWorldX + fwdX * rampLen;
    const tipWorldZ = hingeWorldZ + fwdZ * rampLen;

    const rampBridge: CrisscrossRootBridge = {
      id: this.nextBridgeId++,
      chunkIndex,
      minZ: Math.min(hingeWorldZ, tipWorldZ) - 2.0,
      maxZ: Math.max(hingeWorldZ, tipWorldZ) + 2.0,
      segments: [
        {
          ax: hingeWorldX,
          ay: floorY - 0.08,
          az: hingeWorldZ,
          bx: tipWorldX,
          by: floorY - 0.08,
          bz: tipWorldZ,
          deckHalfWidth: rampW * 0.5,
          thickness: 1.5,
        },
      ],
    };

    return {
      id: this.nextId++,
      centerX,
      floorY,
      centerZ,
      yaw,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      rampPivotGroup,
      rampBridge,
      sillGroup,
      sillCollider,
      sillBaseY: sillY,
      currentAngle: startUp ? 0.24 : 0.02,
      cycleTimer: 1.5 + (rngState % 5) * 0.45,
      rampUp: startUp,
      dwellDuration: 3.1,
      rngState,
    };
  }

  private nextRand(state: number): { val: number; next: number } {
    const next = (Math.imul(state ^ 0x9e3779b9, 1664525) + 1013904223) >>> 0;
    return { val: (next >>> 0) / 4294967296, next };
  }

  public stepChunkHazards(
    data: ShiftingMazeChunkData,
    dt: number,
    focusPos: THREE.Vector3
  ): void {
    const safeDt = Math.max(dt, 1e-4);

    for (const sec of data.sectors) {
      // 1. Step non-deterministic sliding stone walls on rails
      for (const w of sec.rowWalls) {
        if (w.shudderTimer > 0) {
          w.shudderTimer = Math.max(0, w.shudderTimer - safeDt);
          const jitter = Math.sin(w.shudderTimer * 52.0) * 0.14;
          const lx = w.currentLocalX + jitter;
          w.meshGroup.position.set(
            w.centerX + w.rightX * lx,
            w.floorY,
            w.centerZ + w.rightZ * lx
          );
          if (w.shudderTimer <= 0) {
            w.isSliding = true;
            w.moveProgress = 0;
            w.startLocalX = w.currentLocalX;
          }
          continue;
        }

        if (w.isSliding) {
          w.moveProgress = Math.min(1.0, w.moveProgress + safeDt / 0.88);
          const ease = w.moveProgress < 0.5
            ? 2 * w.moveProgress * w.moveProgress
            : 1 - Math.pow(-2 * w.moveProgress + 2, 2) / 2;
          const prevX = w.currentLocalX;
          w.currentLocalX = lerp(w.startLocalX, w.targetLocalX, ease);
          const vxLocal = (w.currentLocalX - prevX) / safeDt;

          w.meshGroup.position.set(
            w.centerX + w.rightX * w.currentLocalX,
            w.floorY,
            w.centerZ + w.rightZ * w.currentLocalX
          );
          w.collider.centerX = w.meshGroup.position.x;
          w.collider.centerZ = w.meshGroup.position.z;
          w.collider.velX = w.rightX * vxLocal;
          w.collider.velZ = w.rightZ * vxLocal;
          w.collider.lethalClosing = Math.abs(vxLocal) > 4.0;

          if (w.moveProgress >= 1.0) {
            w.isSliding = false;
            w.collider.velX = 0;
            w.collider.velZ = 0;
            w.collider.lethalClosing = false;
            const r1 = this.nextRand(w.rngState);
            w.rngState = r1.next;
            w.dwellTimer = 1.45 + r1.val * 2.1; // Unpredictable hold duration!
            if (this.onWallLockImpact && Math.hypot(w.centerX - focusPos.x, w.centerZ - focusPos.z) < 120) {
              this.onWallLockImpact(w.meshGroup.position.clone());
            }
          }
        } else {
          w.dwellTimer -= safeDt;
          // Reactive pressure trigger: if player or pack closes within 46m and timer < 0.9s, fire shift wave early!
          const distZ = focusPos.z - w.centerZ;
          if (distZ > 16 && distZ < 48 && w.dwellTimer < 0.75 && w.dwellTimer > 0.05) {
            w.dwellTimer = 0;
          }
          if (w.dwellTimer <= 0) {
            const r1 = this.nextRand(w.rngState);
            w.rngState = r1.next;
            let nextIdx = (w.currentSlotIdx + 1) % w.laneTargetsX.length;
            if (w.laneTargetsX.length > 2) {
              nextIdx =
                (w.currentSlotIdx + 1 + Math.floor(r1.val * (w.laneTargetsX.length - 1))) %
                w.laneTargetsX.length;
            }
            const candX = w.laneTargetsX[nextIdx];
            // Prevent same-rail dual blocks from sliding into each other
            let blockedBySibling = false;
            for (const other of sec.rowWalls) {
              if (other === w || Math.abs(other.centerZ - w.centerZ) > 2.2) continue;
              const otherOccX = other.isSliding || other.shudderTimer > 0 ? other.targetLocalX : other.currentLocalX;
              if (Math.abs(candX - otherOccX) < (w.wallWidth + other.wallWidth) * 0.5 + 0.6) {
                blockedBySibling = true;
                break;
              }
            }
            if (blockedBySibling) {
              w.dwellTimer = 0.65 + r1.val * 0.7;
              continue;
            }
            w.currentSlotIdx = nextIdx;
            w.targetLocalX = candX;
            w.shudderTimer = 0.62; // Crisp 0.62s mechanical rail rumble cue before sliding!
            if (this.onWallShiftStart && Math.hypot(w.centerX - focusPos.x, w.centerZ - focusPos.z) < 110) {
              this.onWallShiftStart(w.meshGroup.position.clone());
            }
          }
        }
      }

      // Update open lane guess for HUD readout based on the nearest row ahead of focusPos
      if (sec.rowWalls.length > 0) {
        let refRowZ = sec.rowWalls[0].centerZ;
        let bestDz = 1e9;
        for (const w of sec.rowWalls) {
          const dz = focusPos.z - w.centerZ;
          if (dz > -2.5 && dz < bestDz) {
            bestDz = dz;
            refRowZ = w.centerZ;
          }
        }
        let openScoreL = 0;
        let openScoreC = 0;
        let openScoreR = 0;
        for (const w of sec.rowWalls) {
          if (Math.abs(w.centerZ - refRowZ) > 6.0) continue;
          const halfW = w.wallWidth * 0.5;
          if (Math.abs(-13.2 - w.currentLocalX) < halfW + 1.5) openScoreL -= 1;
          if (Math.abs(0 - w.currentLocalX) < halfW + 1.5) openScoreC -= 1;
          if (Math.abs(13.2 - w.currentLocalX) < halfW + 1.5) openScoreR -= 1;
        }
        sec.openLaneGuess =
          openScoreC >= openScoreL && openScoreC >= openScoreR
            ? 0
            : openScoreL >= openScoreR
            ? -1
            : 1;
      }

      // 2. Step 90-degree pivoting turntable quarry baffles
      for (const tb of sec.turntables) {
        if (tb.shudderTimer > 0) {
          tb.shudderTimer = Math.max(0, tb.shudderTimer - safeDt);
          tb.pivotGroup.rotation.y = tb.currentAngle + Math.sin(tb.shudderTimer * 44.0) * 0.04;
          if (tb.shudderTimer <= 0) {
            tb.isTurning = true;
            tb.turnProgress = 0;
            tb.startAngle = tb.currentAngle;
          }
        } else if (tb.isTurning) {
          tb.turnProgress = Math.min(1.0, tb.turnProgress + safeDt / 1.05);
          const ease = tb.turnProgress < 0.5
            ? 2 * tb.turnProgress * tb.turnProgress
            : 1 - Math.pow(-2 * tb.turnProgress + 2, 2) / 2;
          tb.currentAngle = lerp(tb.startAngle, tb.targetAngle, ease);
          tb.pivotGroup.rotation.y = tb.currentAngle;
          tb.collider.fwdX = -Math.sin(tb.currentAngle);
          tb.collider.fwdZ = -Math.cos(tb.currentAngle);
          tb.collider.rightX = Math.cos(tb.currentAngle);
          tb.collider.rightZ = -Math.sin(tb.currentAngle);
          tb.collider.lethalClosing = true;

          if (tb.turnProgress >= 1.0) {
            tb.isTurning = false;
            tb.collider.lethalClosing = false;
            const r1 = this.nextRand(tb.rngState);
            tb.rngState = r1.next;
            tb.dwellTimer = 1.9 + r1.val * 2.4;
          }
        } else {
          tb.dwellTimer -= safeDt;
          if (tb.dwellTimer <= 0) {
            const r1 = this.nextRand(tb.rngState);
            tb.rngState = r1.next;
            const dir = r1.val > 0.35 ? 1 : -1;
            tb.targetAngle = tb.currentAngle + dir * (Math.PI * 0.5);
            tb.shudderTimer = 0.55;
          }
        }
      }

      // 3. Step counterweight jump ramps + coupled retractable stone weirs
      for (const rm of sec.ramps) {
        rm.cycleTimer -= safeDt;
        if (rm.cycleTimer <= 0) {
          rm.rampUp = !rm.rampUp;
          const r1 = this.nextRand(rm.rngState);
          rm.rngState = r1.next;
          rm.cycleTimer = rm.dwellDuration + r1.val * 1.6;
        }
        const targetAng = rm.rampUp ? 0.24 : 0.02;
        rm.currentAngle = lerp(rm.currentAngle, targetAng, clamp(6.0 * safeDt, 0, 1));
        rm.rampPivotGroup.rotation.x = rm.currentAngle;
        const tipRise = Math.sin(rm.currentAngle) * 12.6;
        const seg = rm.rampBridge.segments[0];
        seg.ay = rm.floorY - 0.08;
        seg.by = rm.floorY - 0.08 + tipRise;

        // Couple weir height cleanly: raised only when jump ramp is raised so drivers vault over it!
        const liftT = clamp((rm.currentAngle - 0.02) / 0.22, 0, 1);
        const sillOffsetY = lerp(-2.35, 0.0, liftT);
        rm.sillGroup.position.y = rm.sillBaseY + sillOffsetY;
        rm.sillCollider.minY = rm.sillBaseY + sillOffsetY;
        rm.sillCollider.maxY = rm.sillBaseY + sillOffsetY + 2.1;
        rm.sillCollider.centerY = rm.sillBaseY + sillOffsetY + 0.9;
      }
    }
  }

  public stepGlobalDust(active: boolean, focusPos: THREE.Vector3, dt: number): void {
    this.atmosphereFxGroup.visible = active;
    if (!active) return;
    for (let i = 0; i < this.dustCount; i++) {
      const ix = i * 3;
      this.dustPositions[ix] += this.dustVelocities[ix] * dt;
      this.dustPositions[ix + 1] += this.dustVelocities[ix + 1] * dt;
      this.dustPositions[ix + 2] += this.dustVelocities[ix + 2] * dt;

      if (this.dustPositions[ix] > focusPos.x + 31) this.dustPositions[ix] -= 62;
      if (this.dustPositions[ix] < focusPos.x - 31) this.dustPositions[ix] += 62;
      if (this.dustPositions[ix + 1] > focusPos.y + 16) this.dustPositions[ix + 1] = Math.max(0.3, focusPos.y - 3);
      if (this.dustPositions[ix + 2] > focusPos.z + 80) this.dustPositions[ix + 2] -= 160;
      if (this.dustPositions[ix + 2] < focusPos.z - 80) this.dustPositions[ix + 2] += 160;
    }
    (this.dustPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public collectColliders(
    chunks: Iterable<ShiftingMazeChunkData>,
    zMin: number,
    zMax: number,
    out: SteelBoxCollider[]
  ): SteelBoxCollider[] {
    out.length = 0;
    for (const ch of chunks) {
      for (const sec of ch.sectors) {
        if (sec.centerZ < zMin - 28 || sec.centerZ > zMax + 28) continue;
        for (const sc of sec.staticColliders) out.push(sc);
        for (const w of sec.rowWalls) out.push(w.collider);
        for (const tb of sec.turntables) out.push(tb.collider);
      }
    }
    return out;
  }

  public getOpenLaneOffsetAtZ(
    chunks: Iterable<ShiftingMazeChunkData>,
    zPos: number,
    preferredOffsetX = 0
  ): number | null {
    // Collect active sliding walls + turntables ahead of zPos
    const candidates: Array<{
      rowZ: number;
      centerX: number;
      rightX: number;
      rightZ: number;
      colliders: SteelBoxCollider[];
    }> = [];

    for (const ch of chunks) {
      for (const sec of ch.sectors) {
        if (sec.centerZ > zPos + 28 || sec.centerZ < zPos - 75) continue;
        // Group rowWalls by row (~39m apart) plus turntables in center
        for (const w of sec.rowWalls) {
          const dz = zPos - w.centerZ;
          if (dz < -2.5 || dz > 44) continue;
          let bucket = candidates.find((c) => Math.abs(c.rowZ - w.centerZ) < 6.0);
          if (!bucket) {
            bucket = {
              rowZ: w.centerZ,
              centerX: w.centerX,
              rightX: w.rightX,
              rightZ: w.rightZ,
              colliders: [],
            };
            candidates.push(bucket);
          }
          bucket.colliders.push(w.collider);
        }
        for (const tb of sec.turntables) {
          const dz = zPos - tb.centerZ;
          if (dz < -2.5 || dz > 44) continue;
          let bucket = candidates.find((c) => Math.abs(c.rowZ - tb.centerZ) < 6.0);
          if (!bucket) {
            bucket = {
              rowZ: tb.centerZ,
              centerX: sec.centerX,
              rightX: Math.cos(sec.yaw),
              rightZ: -Math.sin(sec.yaw),
              colliders: [],
            };
            candidates.push(bucket);
          }
          bucket.colliders.push(tb.collider);
        }
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => zPos - a.rowZ - (zPos - b.rowZ));
    const nearest = candidates[0];

    // If currently running alongside a longitudinal lane divider, hold current lane until reaching a cross-alley/plaza!
    const spNow = Math.abs(preferredOffsetX);
    for (const ch of chunks) {
      for (const sec of ch.sectors) {
        if (Math.abs(zPos - sec.centerZ) > 35) continue;
        for (const sc of sec.staticColliders) {
          if (sc.kind === 'MAZE_DIVIDER' && sc.maxY > sec.floorY + 3.0) {
            if (Math.abs(zPos - sc.centerZ) < sc.halfDepth + 2.6 && spNow > 2.0) {
              return preferredOffsetX < -5.8 ? -13.2 : preferredOffsetX > 5.8 ? 13.2 : 0.0;
            }
          }
        }
      }
    }

    const lanes = [-13.2, 0.0, 13.2];
    let bestLane = 0.0;
    let bestScore = -1e9;
    for (const lx of lanes) {
      const wx = nearest.centerX + nearest.rightX * lx;
      const wz = nearest.rowZ + nearest.rightZ * lx;
      let blocked = false;
      for (const col of nearest.colliders) {
        const dx = wx - col.centerX;
        const dz = wz - col.centerZ;
        const locR = Math.abs(dx * col.rightX + dz * col.rightZ);
        const locF = Math.abs(dx * col.fwdX + dz * col.fwdZ);
        if (locR < col.halfWidth + 1.8 && locF < col.halfDepth + 2.2) {
          blocked = true;
          break;
        }
      }
      const score = (blocked ? -1000 : 100) - Math.abs(lx - preferredOffsetX) * 0.5;
      if (score > bestScore) {
        bestScore = score;
        bestLane = lx;
      }
    }
    return bestLane;
  }

  public getNextHazardAhead(
    chunks: Iterable<ShiftingMazeChunkData>,
    zPos: number
  ): HazardTelemetrySnapshot | null {
    let best: HazardTelemetrySnapshot | null = null;
    for (const ch of chunks) {
      for (const sec of ch.sectors) {
        const dz = zPos - sec.centerZ;
        if (dz > -8 && dz < 160 && (!best || dz < best.distM)) {
          const slidingCount = sec.rowWalls.filter((w) => w.isSliding || w.shudderTimer > 0).length;
          const laneTxt =
            sec.openLaneGuess < 0 ? 'LEFT LANE' : sec.openLaneGuess > 0 ? 'RIGHT LANE' : 'CENTER LANE';
          best = {
            kind: 'MAZE_SECTOR',
            distM: Math.max(0, Math.round(dz)),
            stateLabel: slidingCount > 0 ? `SHIFTING! · ${laneTxt}` : `OPEN: ${laneTxt}`,
            urgent: slidingCount > 0,
          };
        }
      }
    }
    return best;
  }
}
