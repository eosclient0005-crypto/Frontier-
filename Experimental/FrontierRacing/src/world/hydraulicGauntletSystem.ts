import * as THREE from 'three';
import { clamp, lerp, mulberry32 } from '../math/noise';
import { ProceduralTextureLibrary } from '../graphics/proceduralTextures';
import { CrisscrossRootBridge } from './trailCorridor';

export interface SteelBoxCollider {
  id: number;
  kind:
    | 'SCISSOR_DOOR'
    | 'PRESS_RAM'
    | 'GANTRY_HEAD'
    | 'BLAST_BARRIER'
    | 'SLIDING_WALL'
    | 'MAZE_DIVIDER';
  centerX: number;
  centerY: number;
  centerZ: number;
  /** Unit forward vector in XZ plane */
  fwdX: number;
  fwdZ: number;
  /** Unit right vector in XZ plane (= [-fwdZ, fwdX]) */
  rightX: number;
  rightZ: number;
  halfWidth: number; // extent along right axis
  halfDepth: number; // extent along fwd axis
  minY: number;
  maxY: number;
  velX: number;
  velZ: number;
  /** Active hazard danger: true when door is slamming shut or ram is plunging */
  lethalClosing: boolean;
  label: string;
}

export interface OverheadHydraulicPress {
  id: number;
  chunkIndex: number;
  centerX: number;
  centerZ: number;
  floorY: number;
  yaw: number;
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
  laneWidth: number;
  cyclePeriod: number;
  phaseOffset: number;
  ramGroup: THREE.Group;
  pistonL: THREE.Mesh;
  pistonR: THREE.Mesh;
  statusLampMat: THREE.MeshStandardMaterial;
  /** Hinged blast-steel floor plate that tilts up into a launch ramp when smashed! */
  platePivotGroup: THREE.Group;
  propStrutL: THREE.Mesh;
  propStrutR: THREE.Mesh;
  plateLipMat: THREE.MeshStandardMaterial;
  rampBridge: CrisscrossRootBridge;
  pressCollider: SteelBoxCollider;
  wasCrushedLastFrame: boolean;
  rampHoldTimer: number;
  currentRampAngle: number;
  currentRamClearance: number;
  // Non-deterministic pneumatic press state machine
  pressPhase: 'OPEN' | 'WARN' | 'SLAM' | 'DWELL' | 'RETRACT';
  stateTimer: number;
  openDuration: number;
  dwellDuration: number;
  reactiveArmed: boolean;
  rngState: number;
}

export interface ScissorBulkheadGate {
  id: number;
  chunkIndex: number;
  centerX: number;
  centerZ: number;
  floorY: number;
  yaw: number;
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
  gapOffsetX: number; // razor gap center offset in local right space
  maxRazorGapHalf: number; // ~1.85m -> tight 3.7m squeeze!
  cyclePeriod: number;
  phaseOffset: number;
  openWindowSec: number;
  closedWindowSec: number;
  stateTimer: number;
  leafLeft: THREE.Group;
  leafRight: THREE.Group;
  scissorLinkL: THREE.Mesh;
  scissorLinkR: THREE.Mesh;
  statusBarMat: THREE.MeshStandardMaterial;
  timerBarMesh: THREE.Mesh;
  leftCollider: SteelBoxCollider;
  rightCollider: SteelBoxCollider;
  prevState: 'OPEN' | 'WARN' | 'SLAMMING' | 'CLOSED';
  currentGapWidth: number;
  rngState: number;
}

export interface SwingingGantryArm {
  id: number;
  chunkIndex: number;
  centerX: number;
  centerZ: number;
  floorY: number;
  pivotY: number;
  armLength: number;
  maxAngleRad: number;
  swingSpeed: number;
  phaseOffset: number;
  armPivotGroup: THREE.Group;
  collider: SteelBoxCollider;
  prevHeadX: number;
}

export interface HydraulicGauntletChunkData {
  chunkIndex: number;
  zStart: number;
  presses: OverheadHydraulicPress[];
  scissorGates: ScissorBulkheadGate[];
  gantryArms: SwingingGantryArm[];
  staticColliders: SteelBoxCollider[];
}

export interface HazardTelemetrySnapshot {
  kind: 'SCISSOR_DOOR' | 'PISTON_PRESS' | 'GANTRY' | 'MAZE_SECTOR';
  distM: number;
  stateLabel: string;
  urgent: boolean;
}

export class HydraulicGauntletBuilder {
  public readonly concreteWallMat: THREE.MeshStandardMaterial;
  public readonly concreteDarkRibMat: THREE.MeshStandardMaterial;
  public readonly heavySteelMat: THREE.MeshStandardMaterial;
  public readonly gunmetalGirderMat: THREE.MeshStandardMaterial;
  public readonly galvanizedTinMat: THREE.MeshStandardMaterial;
  public readonly rustedSheetMat: THREE.MeshStandardMaterial;
  public readonly chromePistonMat: THREE.MeshStandardMaterial;
  public readonly safetyYellowMat: THREE.MeshStandardMaterial;
  public readonly hazardOrangeMat: THREE.MeshStandardMaterial;
  public readonly hazardChevronMat: THREE.MeshStandardMaterial;
  public readonly coolantPuddleMat: THREE.ShaderMaterial;
  public readonly floodTubeMat: THREE.MeshStandardMaterial;
  public readonly sodiumBayMat: THREE.MeshStandardMaterial;
  public readonly coldVentShaftMat: THREE.ShaderMaterial;

  public readonly atmosphereFxGroup = new THREE.Group();
  private mistPoints!: THREE.Points;
  private mistPositions!: Float32Array;
  private mistVelocities!: Float32Array;
  private readonly mistCount = 900;

  private readonly timeUniform = { value: 0 };
  private nextColliderId = 1;
  private nextPressId = 1;
  private nextGateId = 1;
  private nextGantryId = 1;
  private nextBridgeId = 90000;

  public onPressSmash?: (pos: THREE.Vector3, nearCamera: boolean) => void;
  public onScissorGateWarn?: (pos: THREE.Vector3) => void;
  public onScissorGateSlam?: (pos: THREE.Vector3, nearCamera: boolean) => void;

  constructor(textures: ProceduralTextureLibrary) {
    // 1. Cold poured bunker concrete vault walls & ribs (color ~white so vertexColors drive clean cold concrete shading)
    this.concreteWallMat = new THREE.MeshStandardMaterial({
      color: 0xdce4ed,
      map: textures.rock.map,
      normalMap: textures.rock.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.85,
      metalness: 0.08,
      vertexColors: true,
      side: THREE.DoubleSide,
    });

    this.concreteDarkRibMat = new THREE.MeshStandardMaterial({
      color: 0x3a434e,
      map: textures.rock.map,
      normalMap: textures.rock.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.76,
      metalness: 0.24,
    });

    // 2. Heavy forged structural armor steel (hydraulic press columns, scissor bulkheads)
    this.heavySteelMat = new THREE.MeshStandardMaterial({
      color: 0x566370,
      map: textures.rock.map,
      normalMap: textures.rock.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.40,
      metalness: 0.74,
    });

    this.gunmetalGirderMat = new THREE.MeshStandardMaterial({
      color: 0x677584,
      roughness: 0.34,
      metalness: 0.80,
    });

    this.galvanizedTinMat = new THREE.MeshStandardMaterial({
      map: textures.rock.map,
      normalMap: textures.rock.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0x8f979e,
      roughness: 0.54,
      metalness: 0.56,
      side: THREE.DoubleSide,
    });

    this.rustedSheetMat = new THREE.MeshStandardMaterial({
      map: textures.rock.map,
      normalMap: textures.rock.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      color: 0x7d452b,
      roughness: 0.78,
      metalness: 0.42,
      side: THREE.DoubleSide,
    });

    // 3. Mirror-hard chrome hydraulic piston cylinders
    this.chromePistonMat = new THREE.MeshStandardMaterial({
      color: 0xdce5ed,
      roughness: 0.12,
      metalness: 0.96,
    });

    // 4. Industrial Crane & Gantry Safety Yellow / Blast Orange
    this.safetyYellowMat = new THREE.MeshStandardMaterial({
      color: 0xe3a81e,
      roughness: 0.44,
      metalness: 0.42,
    });

    this.hazardOrangeMat = new THREE.MeshStandardMaterial({
      color: 0xd9561b,
      roughness: 0.48,
      metalness: 0.38,
    });

    this.hazardChevronMat = new THREE.MeshStandardMaterial({
      color: 0xebb126,
      map: textures.terrainDetail.map,
      roughness: 0.45,
      metalness: 0.35,
    });

    // 5. Overhead cold industrial fluorescent & high-bay sodium lamps
    this.floodTubeMat = new THREE.MeshStandardMaterial({
      color: 0xd8eeff,
      emissive: new THREE.Color(0x88c8ff),
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });

    this.sodiumBayMat = new THREE.MeshStandardMaterial({
      color: 0xffd194,
      emissive: new THREE.Color(0xff942e),
      emissiveIntensity: 1.7,
      roughness: 0.2,
    });

    // 6. Iridescent hydraulic oil / coolant floor slick puddles
    this.coolantPuddleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: this.timeUniform },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        uniform float uTime;
        void main() {
          float d = length((vUv - 0.5) * 2.0);
          float alpha = smoothstep(1.0, 0.54, d) * 0.84;
          if (alpha < 0.01) discard;
          float ripple = sin(vWorldPos.x * 2.8 + uTime * 2.1) * cos(vWorldPos.z * 2.4 - uTime * 1.7);
          vec3 darkOil = vec3(0.04, 0.06, 0.08);
          vec3 coldSheen = vec3(0.32, 0.48, 0.58) + vec3(0.14, 0.08, 0.02) * ripple;
          gl_FragColor = vec4(mix(darkOil, coldSheen, 0.38 + ripple * 0.16), alpha);
        }
      `,
    });

    // 7. Freezing concrete vent shafts casting icy atmospheric light downward
    this.coldVentShaftMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: this.timeUniform },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        uniform float uTime;
        void main() {
          float facing = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.5);
          float vFade = smoothstep(0.0, 0.18, vUv.y) * (0.35 + 0.65 * vUv.y);
          float shimmer = 0.8 + 0.2 * sin(vUv.x * 16.0 + uTime * 1.1);
          vec3 col = mix(vec3(0.45, 0.68, 0.88), vec3(0.80, 0.92, 1.0), vUv.y);
          gl_FragColor = vec4(col, facing * vFade * shimmer * 0.11);
        }
      `,
    });

    this.initTunnelSteamMist();
  }

  private initTunnelSteamMist(): void {
    this.mistPositions = new Float32Array(this.mistCount * 3);
    this.mistVelocities = new Float32Array(this.mistCount * 3);
    const rng = mulberry32(404991);
    for (let i = 0; i < this.mistCount; i++) {
      const ix = i * 3;
      this.mistPositions[ix] = (rng() - 0.5) * 56;
      this.mistPositions[ix + 1] = rng() * 22;
      this.mistPositions[ix + 2] = (rng() - 0.5) * 160;
      this.mistVelocities[ix] = (rng() - 0.5) * 1.2;
      this.mistVelocities[ix + 1] = lerp(0.15, 0.85, rng());
      this.mistVelocities[ix + 2] = (rng() - 0.5) * 1.4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.mistPositions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xa6c4db,
      size: 0.34,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.mistPoints = new THREE.Points(geo, mat);
    this.mistPoints.frustumCulled = false;
    this.atmosphereFxGroup.add(this.mistPoints);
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
  ): HydraulicGauntletChunkData {
    const rng = mulberry32(((chunkIndex + 7129) * 2654435761) >>> 0);
    const presses: OverheadHydraulicPress[] = [];
    const scissorGates: ScissorBulkheadGate[] = [];
    const gantryArms: SwingingGantryArm[] = [];
    const staticColliders: SteelBoxCollider[] = [];

    // 1. Open-Air Quarry-Cut Concrete Retaining Walls, Corrugated Steel Foundry Shed Bays, Pipe Racks & Crane Rails
    this.buildFacilityYardArchitecture(chunkGroup, chunkIndex, zStart, chunkLength, rng, getTrailSpec, sampleHeight, staticColliders);

    if (chunkIndex < 0) {
      return { chunkIndex, zStart, presses, scissorGates, gantryArms, staticColliders };
    }

    // 2. HOUSE-SIZED OVERHEAD HYDRAULIC PRESSES + HINGED CRUSH-PLATE LAUNCH RAMPS
    // Staggered across left / right / center lanes with non-deterministic hydraulic cycling!
    const pressFractions = chunkIndex === 0 ? [0.46, 0.84] : [0.20, 0.56, 0.86];
    pressFractions.forEach((frac, idx) => {
      const pZ = zStart - frac * chunkLength;
      if (pZ > -36) return;
      const spec = getTrailSpec(pZ);
      const yaw = Math.atan2(spec.slopeX, 1.0);
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);

      const pairOffsets = idx === 1 ? [-6.2, 6.2] : [(idx % 2 === 0 ? -1 : 1) * 5.6];

      pairOffsets.forEach((latOff, pairIdx) => {
        const px = spec.centerX + rightX * latOff;
        const pz = pZ + rightZ * latOff;
        const fy = sampleHeight(px, pz);

        const seed = ((chunkIndex * 97 + idx * 41 + pairIdx * 23) * 1664525 + 1013904223) >>> 0;
        const phaseOffset = lerp(0.2, 3.8, rng());
        const press = this.spawnHydraulicPress(
          chunkGroup,
          chunkIndex,
          px,
          fy,
          pz,
          yaw,
          fwdX,
          fwdZ,
          rightX,
          rightZ,
          10.6,
          lerp(3.2, 4.9, rng()),
          phaseOffset,
          seed,
          rng() > 0.32
        );
        presses.push(press);
        rootBridgesOut.push(press.rampBridge);

        if (idx !== 1 || pairIdx === 0) {
          const barDist = 18.5;
          const bx = px + fwdX * barDist;
          const bz = pz + fwdZ * barDist;
          const by = sampleHeight(bx, bz);
          const barrierCollider = this.spawnLowBlastBarrier(
            chunkGroup,
            bx,
            by,
            bz,
            yaw,
            fwdX,
            fwdZ,
            rightX,
            rightZ
          );
          staticColliders.push(barrierCollider);
        }
      });
    });

    // 3. VERTICAL SCISSOR-DOORS SNAPPING SIDEWAYS ACROSS CORNERS (VARIABLE ~1.25-2.05s TIGHT SQUEEZE!)
    const gateFractions = chunkIndex === 0 ? [0.70] : [0.36, 0.74];
    gateFractions.forEach((frac, gIdx) => {
      const gZ = zStart - frac * chunkLength;
      if (gZ > -62) return;
      const spec = getTrailSpec(gZ);
      const yaw = Math.atan2(spec.slopeX, 1.0);
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const fy = sampleHeight(spec.centerX, gZ);

      // Offset razor gap strongly across chicanes (-5.8m to +5.8m) so corners require sharp line changes!
      const gapOff =
        ((chunkIndex + gIdx) % 2 === 0 ? 1 : -1) * lerp(2.2, 5.8, rng()) +
        clamp(spec.slopeX * 3.8, -2.5, 2.5);
      const gateSeed = ((chunkIndex * 113 + gIdx * 59) * 1664525 + 1013904223) >>> 0;
      const gate = this.spawnScissorBulkheadGate(
        chunkGroup,
        chunkIndex,
        spec.centerX,
        fy,
        gZ,
        yaw,
        fwdX,
        fwdZ,
        rightX,
        rightZ,
        clamp(gapOff, -6.4, 6.4),
        lerp(3.6, 4.8, rng()),
        lerp(0.1, 3.2, rng()),
        gateSeed,
        staticColliders
      );
      scissorGates.push(gate);
    });

    // 4. OPEN-AIR LATTICE A-FRAME BRIDGE GANTRY CRANE ARMS
    const gantryFractions = chunkIndex === 0 ? [0.58] : [0.14, 0.64];
    gantryFractions.forEach((frac, gaIdx) => {
      const aZ = zStart - frac * chunkLength;
      if (aZ > -42) return;
      const spec = getTrailSpec(aZ);
      const fy = sampleHeight(spec.centerX, aZ);
      const arm = this.spawnSwingingGantryArm(
        chunkGroup,
        chunkIndex,
        spec.centerX,
        fy,
        aZ,
        lerp(1.7, 2.6, rng()),
        (chunkIndex * 1.1 + gaIdx * 2.8) % (Math.PI * 2)
      );
      gantryArms.push(arm);
    });

    return { chunkIndex, zStart, presses, scissorGates, gantryArms, staticColliders };
  }

  private buildFacilityYardArchitecture(
    chunkGroup: THREE.Group,
    chunkIndex: number,
    zStart: number,
    chunkLength: number,
    rng: () => number,
    getTrailSpec: (z: number) => {
      centerX: number;
      slopeX: number;
      baseY: number;
      halfWidth: number;
    },
    sampleHeight: (x: number, z: number) => number,
    staticCollidersOut: SteelBoxCollider[]
  ): void {
    // 1. Poured concrete retaining walls & structural buttresses bordering the open-pit rock quarry cliffs
    const ribCount = 8;
    const retWallGeo = new THREE.BoxGeometry(2.2, 5.2, chunkLength / ribCount + 0.8);
    const buttressGeo = new THREE.BoxGeometry(2.8, 6.8, 1.4);
    const curbGeo = new THREE.BoxGeometry(1.1, 0.85, 6.4);
    const colGeo = new THREE.BoxGeometry(0.85, 16.5, 0.85);
    const pipeGeo = new THREE.CylinderGeometry(0.45, 0.45, 1, 10);

    for (let r = 0; r < ribCount; r++) {
      const zr = zStart - ((r + 0.5) / ribCount) * chunkLength;
      const sp = getTrailSpec(zr);
      const yaw = Math.atan2(sp.slopeX, 1.0);
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const wallX = sp.halfWidth + 1.8;

      const bayGroup = new THREE.Group();
      bayGroup.position.set(sp.centerX, sp.baseY, zr);
      bayGroup.rotation.y = yaw;

      for (const sx of [-1, 1]) {
        // Low weathered concrete bunker retaining wall sitting against quarry rock embankment
        const retWall = new THREE.Mesh(retWallGeo, this.concreteDarkRibMat);
        retWall.position.set(sx * wallX, 2.3, 0);
        retWall.castShadow = true;
        retWall.receiveShadow = true;
        bayGroup.add(retWall);

        const buttress = new THREE.Mesh(buttressGeo, this.heavySteelMat);
        buttress.position.set(sx * (wallX + 0.5), 3.1, 0);
        buttress.castShadow = true;
        bayGroup.add(buttress);
      }

      // Open-air steel pipe bridges & partial corrugated tin shop roofs ONLY over press bays,
      // keeping scissor gate zones & intermediate yard clear to the open sky and quarry cliffs!
      const isShedBay = chunkIndex === 0 ? r === 3 || r === 7 : r === 1 || r === 4 || r === 7;
      const isPipeRack = chunkIndex === 0 ? r === 1 || r === 4 : r === 0 || r === 3;
      if (isShedBay) {
        const spanW = (wallX + 1.4) * 2.0;
        for (const sx of [-1, 1]) {
          const leg = new THREE.Mesh(colGeo, this.gunmetalGirderMat);
          leg.position.set(sx * (wallX + 0.2), 8.2, 0);
          leg.castShadow = true;
          bayGroup.add(leg);
        }

        const truss = new THREE.Mesh(new THREE.BoxGeometry(spanW, 1.25, 1.1), this.gunmetalGirderMat);
        truss.position.set(0, 16.4, 0);
        truss.castShadow = true;
        truss.userData.uniqueGeo = true;
        bayGroup.add(truss);

        // Corrugated galvanized & rusted industrial roof shelter over press bay
        const roofMat = r % 2 === 1 ? this.galvanizedTinMat : this.rustedSheetMat;
        const shedRoof = new THREE.Mesh(
          new THREE.BoxGeometry(spanW + 1.8, 0.35, (chunkLength / ribCount) * 1.15),
          roofMat
        );
        shedRoof.position.set(0, 17.5, 0);
        shedRoof.castShadow = true;
        shedRoof.receiveShadow = true;
        shedRoof.userData.uniqueGeo = true;
        bayGroup.add(shedRoof);
      } else if (isPipeRack) {
        // Exposed industrial cooling pipe rack spanning overhead against open sky
        const spanW = (wallX + 1.4) * 2.0;
        for (const sx of [-1, 1]) {
          const leg = new THREE.Mesh(colGeo, this.heavySteelMat);
          leg.scale.y = 0.78;
          leg.position.set(sx * (wallX + 0.3), 6.4, 0);
          leg.castShadow = true;
          bayGroup.add(leg);
        }
        const pipe = new THREE.Mesh(pipeGeo, this.rustedSheetMat);
        pipe.scale.y = spanW;
        pipe.rotation.z = Math.PI * 0.5;
        pipe.position.set(0, 12.6, 0);
        pipe.castShadow = true;
        bayGroup.add(pipe);
      }

      chunkGroup.add(bayGroup);

      // Center K-Rail concrete divider on select straightaways (splits yard into narrow 1-car chutes!)
      if (chunkIndex >= 0 && r === 2 && zr < -38) {
        const kOff = (chunkIndex % 2 === 0 ? -1 : 1) * 1.6;
        const kx = sp.centerX + rightX * kOff;
        const kz = zr + rightZ * kOff;
        const ky = sampleHeight(kx, kz);
        const kMesh = new THREE.Mesh(
          new THREE.BoxGeometry(1.15, 1.35, 11.5),
          this.concreteDarkRibMat
        );
        kMesh.position.set(kx, ky + 0.65, kz);
        kMesh.rotation.y = yaw;
        kMesh.castShadow = true;
        kMesh.receiveShadow = true;
        kMesh.userData.uniqueGeo = true;
        chunkGroup.add(kMesh);
        staticCollidersOut.push({
          id: this.nextColliderId++,
          kind: 'BLAST_BARRIER',
          centerX: kx,
          centerY: ky + 0.65,
          centerZ: kz,
          fwdX,
          fwdZ,
          rightX,
          rightZ,
          halfWidth: 0.62,
          halfDepth: 5.75,
          minY: ky,
          maxY: ky + 1.5,
          velX: 0,
          velZ: 0,
          lethalClosing: false,
          label: 'CONCRETE K-RAIL CHUTE',
        });
      }

      // Flanking corrugated yard tool sheds anchored with deep plinths on quarry ledges
      if (r === 2 || r === 7) {
        const side = rng() > 0.5 ? 1 : -1;
        const sx = sp.centerX + side * (sp.halfWidth + 7.2);
        const sy = sampleHeight(sx, zr);
        const shedGroup = new THREE.Group();
        shedGroup.position.set(sx, sy, zr);
        shedGroup.rotation.y = yaw;

        const plinth = new THREE.Mesh(
          new THREE.BoxGeometry(7.6, 4.5, 10.0),
          this.concreteDarkRibMat
        );
        plinth.position.y = -1.8;
        plinth.userData.uniqueGeo = true;
        shedGroup.add(plinth);

        const body = new THREE.Mesh(
          new THREE.BoxGeometry(6.8, 4.4, 9.2),
          r === 2 ? this.galvanizedTinMat : this.concreteWallMat
        );
        body.position.y = 2.4;
        body.castShadow = true;
        body.receiveShadow = true;
        body.userData.uniqueGeo = true;
        shedGroup.add(body);

        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(8.2, 0.35, 10.6),
          this.rustedSheetMat
        );
        roof.position.y = 4.95;
        roof.rotation.z = side * -0.16;
        roof.castShadow = true;
        roof.userData.uniqueGeo = true;
        shedGroup.add(roof);

        const door = new THREE.Mesh(
          new THREE.BoxGeometry(0.25, 3.0, 2.8),
          this.heavySteelMat
        );
        door.position.set(-side * 3.35, 1.7, 0);
        door.userData.uniqueGeo = true;
        shedGroup.add(door);

        chunkGroup.add(shedGroup);
      }
    }

    // Curve-hugging Jersey road curbs along left/right facility margins
    const curbCount = 16;
    for (let c = 0; c < curbCount; c++) {
      const zc = zStart - ((c + 0.5) / curbCount) * chunkLength;
      const sp = getTrailSpec(zc);
      const yaw = Math.atan2(sp.slopeX, 1.0);
      for (const sx of [-1, 1]) {
        const curb = new THREE.Mesh(curbGeo, c % 2 === 0 ? this.safetyYellowMat : this.concreteDarkRibMat);
        curb.position.set(sp.centerX + sx * (sp.halfWidth + 0.7), sp.baseY + 0.35, zc);
        curb.rotation.y = yaw;
        chunkGroup.add(curb);
      }
    }
  }

  private spawnHydraulicPress(
    chunkGroup: THREE.Group,
    chunkIndex: number,
    centerX: number,
    floorY: number,
    centerZ: number,
    yaw: number,
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number,
    laneWidth: number,
    cyclePeriod: number,
    phaseOffset: number,
    rngState: number,
    reactiveArmed: boolean
  ): OverheadHydraulicPress {
    const pressGroup = new THREE.Group();
    pressGroup.position.set(centerX, floorY, centerZ);
    pressGroup.rotation.y = yaw;
    chunkGroup.add(pressGroup);

    const halfW = laneWidth * 0.5;
    const frameH = 19.2;

    // Twin Heavy Steel Frame Columns + Concrete Footings
    const colGeo = new THREE.BoxGeometry(1.35, frameH, 2.2);
    const footGeo = new THREE.BoxGeometry(2.1, 1.4, 3.2);
    for (const sx of [-1, 1]) {
      const col = new THREE.Mesh(colGeo, this.heavySteelMat);
      col.position.set(sx * (halfW + 0.65), frameH * 0.5, 0);
      col.castShadow = true;
      col.receiveShadow = true;
      pressGroup.add(col);

      const foot = new THREE.Mesh(footGeo, this.concreteDarkRibMat);
      foot.position.set(sx * (halfW + 0.7), 0.55, 0);
      pressGroup.add(foot);
    }

    // House-Sized Upper Manifold Crosshead + Signal Housing
    const crownGeo = new THREE.BoxGeometry(laneWidth + 2.8, 2.6, 3.8);
    const crown = new THREE.Mesh(crownGeo, this.gunmetalGirderMat);
    crown.position.set(0, frameH - 0.6, 0);
    crown.castShadow = true;
    pressGroup.add(crown);

    const statusLampMat = new THREE.MeshStandardMaterial({
      color: 0x22ff88,
      emissive: new THREE.Color(0x22ff88),
      emissiveIntensity: 2.0,
      roughness: 0.25,
    });
    const lampBox = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.72, 0.45), statusLampMat);
    lampBox.position.set(0, frameH - 1.5, 2.05);
    lampBox.userData.uniqueGeo = true;
    pressGroup.add(lampBox);

    // Dual Chrome Piston Rods
    const pisGeo = new THREE.CylinderGeometry(0.58, 0.58, 12.0, 12);
    const pistonL = new THREE.Mesh(pisGeo, this.chromePistonMat);
    const pistonR = new THREE.Mesh(pisGeo, this.chromePistonMat);
    pistonL.position.set(-halfW * 0.46, frameH - 6.0, 0);
    pistonR.position.set(halfW * 0.46, frameH - 6.0, 0);
    pressGroup.add(pistonL, pistonR);

    // 30-Ton Steel Crush Platen Hammer Block
    const ramGroup = new THREE.Group();
    ramGroup.position.set(0, 9.4, 0);
    const hammerBlock = new THREE.Mesh(
      new THREE.BoxGeometry(laneWidth - 0.4, 3.2, 6.6),
      this.heavySteelMat
    );
    hammerBlock.position.y = 1.6;
    hammerBlock.castShadow = true;
    hammerBlock.receiveShadow = true;
    ramGroup.add(hammerBlock);

    const hazardTrim = new THREE.Mesh(
      new THREE.BoxGeometry(laneWidth - 0.25, 0.58, 6.75),
      this.safetyYellowMat
    );
    hazardTrim.position.y = 0.29;
    ramGroup.add(hazardTrim);
    pressGroup.add(ramGroup);

    // THE FALLEN STEEL CRUSH-PLATE -> LAUNCH RAMP!
    // Hinged at rear (local z = +3.2 under the press anvil), extends forward to local z = -10.8 (14m slab!)
    const plateLen = 14.0;
    const plateWidth = laneWidth - 0.7;
    const platePivotGroup = new THREE.Group();
    platePivotGroup.position.set(0, 0.16, 3.2);
    pressGroup.add(platePivotGroup);

    const plateSlab = new THREE.Mesh(
      new THREE.BoxGeometry(plateWidth, 0.28, plateLen),
      this.gunmetalGirderMat
    );
    plateSlab.position.set(0, 0.04, -plateLen * 0.5);
    plateSlab.receiveShadow = true;
    plateSlab.castShadow = true;
    platePivotGroup.add(plateSlab);

    const plateLipMat = new THREE.MeshStandardMaterial({
      color: 0xebb126,
      emissive: new THREE.Color(0x5a2804),
      emissiveIntensity: 0.4,
      roughness: 0.35,
      metalness: 0.65,
    });
    const lipStrip = new THREE.Mesh(
      new THREE.BoxGeometry(plateWidth + 0.1, 0.34, 1.15),
      plateLipMat
    );
    lipStrip.position.set(0, 0.06, -plateLen + 0.58);
    lipStrip.userData.uniqueGeo = true;
    platePivotGroup.add(lipStrip);

    // Telescopic Hydraulic Struts rising beneath the tilted ramp nose
    const strutGeo = new THREE.CylinderGeometry(0.32, 0.38, 1.0, 8);
    const propStrutL = new THREE.Mesh(strutGeo, this.hazardOrangeMat);
    const propStrutR = new THREE.Mesh(strutGeo, this.hazardOrangeMat);
    propStrutL.position.set(-plateWidth * 0.36, 0.0, -plateLen + 5.2);
    propStrutR.position.set(plateWidth * 0.36, 0.0, -plateLen + 5.2);
    propStrutL.visible = false;
    propStrutR.visible = false;
    pressGroup.add(propStrutL, propStrutR);

    // Drivable Ramp Segment in World Space (pivots up smoothly when press smashes!)
    const hingeWorldX = centerX - fwdX * 3.2;
    const hingeWorldZ = centerZ - fwdZ * 3.2;
    const tipWorldX = hingeWorldX + fwdX * plateLen;
    const tipWorldZ = hingeWorldZ + fwdZ * plateLen;

    const rampBridge: CrisscrossRootBridge = {
      id: this.nextBridgeId++,
      chunkIndex,
      minZ: Math.min(hingeWorldZ, tipWorldZ) - 2.0,
      maxZ: Math.max(hingeWorldZ, tipWorldZ) + 2.0,
      segments: [
        {
          ax: hingeWorldX,
          ay: floorY - 0.1,
          az: hingeWorldZ,
          bx: tipWorldX,
          by: floorY - 0.1,
          bz: tipWorldZ,
          deckHalfWidth: plateWidth * 0.5,
          thickness: 1.6,
        },
      ],
    };

    const pressCollider: SteelBoxCollider = {
      id: this.nextColliderId++,
      kind: 'PRESS_RAM',
      centerX,
      centerY: floorY + 11.0,
      centerZ,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      halfWidth: halfW - 0.2,
      halfDepth: 3.3,
      minY: floorY + 9.4,
      maxY: floorY + 12.8,
      velX: 0,
      velZ: 0,
      lethalClosing: false,
      label: 'HYDRAULIC PISTON PRESS',
    };

    return {
      id: this.nextPressId++,
      chunkIndex,
      centerX,
      centerZ,
      floorY,
      yaw,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      laneWidth,
      cyclePeriod,
      phaseOffset,
      ramGroup,
      pistonL,
      pistonR,
      statusLampMat,
      platePivotGroup,
      propStrutL,
      propStrutR,
      plateLipMat,
      rampBridge,
      pressCollider,
      wasCrushedLastFrame: false,
      rampHoldTimer: 0,
      currentRampAngle: 0,
      currentRamClearance: 9.4,
      pressPhase: 'OPEN',
      stateTimer: 0.9 + (rngState % 10) * 0.14,
      openDuration: 1.5 + (rngState % 7) * 0.18,
      dwellDuration: 0.45 + (rngState % 5) * 0.11,
      reactiveArmed,
      rngState,
    };
  }

  private spawnLowBlastBarrier(
    chunkGroup: THREE.Group,
    x: number,
    y: number,
    z: number,
    yaw: number,
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number
  ): SteelBoxCollider {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    const jersey = new THREE.Mesh(new THREE.BoxGeometry(8.6, 1.45, 1.4), this.concreteDarkRibMat);
    jersey.position.y = 0.725;
    jersey.castShadow = true;
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(8.7, 0.28, 1.46), this.hazardOrangeMat);
    topCap.position.y = 1.45;
    g.add(jersey, topCap);
    chunkGroup.add(g);

    return {
      id: this.nextColliderId++,
      kind: 'BLAST_BARRIER',
      centerX: x,
      centerY: y + 0.72,
      centerZ: z,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      halfWidth: 4.3,
      halfDepth: 0.72,
      minY: y,
      maxY: y + 1.6,
      velX: 0,
      velZ: 0,
      lethalClosing: false,
      label: 'BLAST BARRICADE',
    };
  }

  private spawnScissorBulkheadGate(
    chunkGroup: THREE.Group,
    chunkIndex: number,
    centerX: number,
    floorY: number,
    centerZ: number,
    yaw: number,
    fwdX: number,
    fwdZ: number,
    rightX: number,
    rightZ: number,
    gapOffsetX: number,
    cyclePeriod: number,
    phaseOffset: number,
    rngState: number,
    staticCollidersOut?: SteelBoxCollider[]
  ): ScissorBulkheadGate {
    const gateGroup = new THREE.Group();
    gateGroup.position.set(centerX, floorY, centerZ);
    gateGroup.rotation.y = yaw;
    chunkGroup.add(gateGroup);

    const frameSpanW = 36.0;
    const doorH = 11.2;

    // Massive Upper Gantry Header Beam + Wall Slide Tracks
    const header = new THREE.Mesh(
      new THREE.BoxGeometry(frameSpanW, 2.2, 3.0),
      this.concreteDarkRibMat
    );
    header.position.set(0, doorH + 1.1, 0);
    gateGroup.add(header);

    const floorTrack = new THREE.Mesh(
      new THREE.BoxGeometry(frameSpanW, 0.14, 2.4),
      this.gunmetalGirderMat
    );
    floorTrack.position.set(0, 0.04, 0);
    gateGroup.add(floorTrack);

    // Overhead 2.0-second Timing Light Bar + Shrinking Countdown Indicator (visible both front & back!)
    const statusBarMat = new THREE.MeshStandardMaterial({
      color: 0x22f59a,
      emissive: new THREE.Color(0x22f59a),
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    const statusHeader = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.75, 3.35), statusBarMat);
    statusHeader.position.set(gapOffsetX, doorH + 0.4, 0);
    statusHeader.userData.uniqueGeo = true;
    gateGroup.add(statusHeader);

    const timerBarMesh = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.36, 3.45), statusBarMat);
    timerBarMesh.position.set(gapOffsetX, doorH - 0.3, 0);
    timerBarMesh.userData.uniqueGeo = true;
    gateGroup.add(timerBarMesh);

    // Concrete + steel side bulkhead pockets sealing both flanks so the ONLY route is the 2s razor gap!
    const pocketGeo = new THREE.BoxGeometry(10.5, doorH + 2.5, 4.2);
    for (const sx of [-1, 1]) {
      const pocket = new THREE.Mesh(pocketGeo, this.concreteDarkRibMat);
      pocket.position.set(sx * 21.5, (doorH + 2.5) * 0.5, 0);
      gateGroup.add(pocket);
      if (staticCollidersOut) {
        staticCollidersOut.push({
          id: this.nextColliderId++,
          kind: 'BLAST_BARRIER',
          centerX: centerX + rightX * (sx * 21.5),
          centerY: floorY + (doorH + 2.5) * 0.5,
          centerZ: centerZ + rightZ * (sx * 21.5),
          fwdX,
          fwdZ,
          rightX,
          rightZ,
          halfWidth: 5.25,
          halfDepth: 2.1,
          minY: floorY,
          maxY: floorY + doorH + 2.5,
          velX: 0,
          velZ: 0,
          lethalClosing: false,
          label: 'BULKHEAD WALL PIER',
        });
      }
    }

    const leafWidth = 22.0;
    const leafDepth = 1.65;
    const buildLeaf = (isLeft: boolean): THREE.Group => {
      const leaf = new THREE.Group();
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(leafWidth, doorH, leafDepth),
        this.heavySteelMat
      );
      slab.position.y = doorH * 0.5;
      slab.castShadow = true;
      slab.receiveShadow = true;
      leaf.add(slab);

      // Horizontal + Diagonal Armor Girder Braces
      for (const hy of [2.2, 5.6, 9.0]) {
        const rib = new THREE.Mesh(
          new THREE.BoxGeometry(leafWidth - 0.4, 0.45, leafDepth + 0.26),
          this.gunmetalGirderMat
        );
        rib.position.y = hy;
        leaf.add(rib);
      }

      // Serrated Yellow/Black Pinch Edge along inner bulkhead jaw
      const edgeX = isLeft ? leafWidth * 0.5 - 0.35 : -(leafWidth * 0.5 - 0.35);
      const jawEdge = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, doorH, leafDepth + 0.32),
        this.safetyYellowMat
      );
      jawEdge.position.set(edgeX, doorH * 0.5, 0);
      leaf.add(jawEdge);

      gateGroup.add(leaf);
      return leaf;
    };

    const leafLeft = buildLeaf(true);
    const leafRight = buildLeaf(false);

    // Overhead Mechanical Scissor-Linkage Trusses visible sliding sideways!
    const linkGeo = new THREE.BoxGeometry(8.5, 0.35, 0.35);
    const scissorLinkL = new THREE.Mesh(linkGeo, this.hazardOrangeMat);
    const scissorLinkR = new THREE.Mesh(linkGeo, this.hazardOrangeMat);
    scissorLinkL.position.set(-7.5, doorH + 0.2, 1.55);
    scissorLinkR.position.set(7.5, doorH + 0.2, 1.55);
    gateGroup.add(scissorLinkL, scissorLinkR);

    const makeDoorCollider = (label: string): SteelBoxCollider => ({
      id: this.nextColliderId++,
      kind: 'SCISSOR_DOOR',
      centerX,
      centerY: floorY + doorH * 0.5,
      centerZ,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      halfWidth: leafWidth * 0.5,
      halfDepth: leafDepth * 0.5 + 0.18,
      minY: floorY,
      maxY: floorY + doorH,
      velX: 0,
      velZ: 0,
      lethalClosing: false,
      label,
    });

    return {
      id: this.nextGateId++,
      chunkIndex,
      centerX,
      centerZ,
      floorY,
      yaw,
      fwdX,
      fwdZ,
      rightX,
      rightZ,
      gapOffsetX,
      maxRazorGapHalf: 1.92, // Tight 3.84m squeeze across chicane!
      cyclePeriod,
      phaseOffset,
      openWindowSec: 1.45 + (rngState % 6) * 0.12,
      closedWindowSec: 1.65 + (rngState % 5) * 0.24,
      stateTimer: 0.4 + (rngState % 7) * 0.3,
      leafLeft,
      leafRight,
      scissorLinkL,
      scissorLinkR,
      statusBarMat,
      timerBarMesh,
      leftCollider: makeDoorCollider('LEFT SCISSOR BULKHEAD'),
      rightCollider: makeDoorCollider('RIGHT SCISSOR BULKHEAD'),
      prevState: 'CLOSED',
      currentGapWidth: 0,
      rngState,
    };
  }

  private spawnSwingingGantryArm(
    chunkGroup: THREE.Group,
    chunkIndex: number,
    centerX: number,
    floorY: number,
    centerZ: number,
    swingSpeed: number,
    phaseOffset: number
  ): SwingingGantryArm {
    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(centerX, floorY, centerZ);
    chunkGroup.add(bridgeGroup);

    const pivotY = 20.5;
    const armLength = 18.2;

    // Grounded Open-Air A-Frame Steel Crane Trestle Legs anchored to concrete footings
    const legGeo = new THREE.BoxGeometry(0.95, pivotY + 1.0, 1.15);
    const footGeo = new THREE.BoxGeometry(2.4, 1.2, 2.8);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, this.gunmetalGirderMat);
      leg.position.set(sx * 20.5, (pivotY + 1.0) * 0.5, 0);
      leg.castShadow = true;
      bridgeGroup.add(leg);

      const foot = new THREE.Mesh(footGeo, this.concreteDarkRibMat);
      foot.position.set(sx * 20.5, 0.5, 0);
      bridgeGroup.add(foot);
    }

    // Overhead Yellow Bridge Crane Girder spanning proving yard
    const craneGirder = new THREE.Mesh(
      new THREE.BoxGeometry(44.0, 1.65, 2.2),
      this.safetyYellowMat
    );
    craneGirder.position.set(0, pivotY + 0.6, 0);
    craneGirder.castShadow = true;
    bridgeGroup.add(craneGirder);

    const trolley = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 1.5, 2.8),
      this.gunmetalGirderMat
    );
    trolley.position.set(0, pivotY, 0);
    bridgeGroup.add(trolley);

    // Swinging Crane Boom + 8-Ton Steel Counterweight Block
    const armPivotGroup = new THREE.Group();
    armPivotGroup.position.set(0, pivotY, 0);

    const boom = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, armLength, 1.15),
      this.safetyYellowMat
    );
    boom.position.set(0, -armLength * 0.5, 0);
    boom.castShadow = true;
    armPivotGroup.add(boom);

    const headBlock = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 2.7, 2.7),
      this.heavySteelMat
    );
    headBlock.position.set(0, -armLength, 0);
    headBlock.castShadow = true;
    armPivotGroup.add(headBlock);

    const headStripe = new THREE.Mesh(
      new THREE.BoxGeometry(4.95, 0.55, 2.82),
      this.hazardOrangeMat
    );
    headStripe.position.set(0, -armLength - 0.9, 0);
    armPivotGroup.add(headStripe);

    bridgeGroup.add(armPivotGroup);

    const collider: SteelBoxCollider = {
      id: this.nextColliderId++,
      kind: 'GANTRY_HEAD',
      centerX,
      centerY: floorY + 2.3,
      centerZ,
      fwdX: 0,
      fwdZ: -1,
      rightX: 1,
      rightZ: 0,
      halfWidth: 2.45,
      halfDepth: 1.4,
      minY: floorY + 0.85,
      maxY: floorY + 3.85,
      velX: 0,
      velZ: 0,
      lethalClosing: true,
      label: 'SWINGING GANTRY ARM',
    };

    return {
      id: this.nextGantryId++,
      chunkIndex,
      centerX,
      centerZ,
      floorY,
      pivotY,
      armLength,
      maxAngleRad: 0.68,
      swingSpeed,
      phaseOffset,
      armPivotGroup,
      collider,
      prevHeadX: centerX,
    };
  }

  private nextRand(state: number): { val: number; next: number } {
    const next = (Math.imul(state ^ 0x9e3779b9, 1664525) + 1013904223) >>> 0;
    return { val: (next >>> 0) / 4294967296, next };
  }

  public stepChunkHazards(
    data: HydraulicGauntletChunkData,
    elapsedTime: number,
    dt: number,
    focusPos: THREE.Vector3
  ): void {
    const safeDt = Math.max(dt, 1 / 240);

    // 1. STEP NON-DETERMINISTIC HYDRAULIC PRESSES & TEMPORARY FALLEN-PLATE LAUNCH RAMPS
    for (const pr of data.presses) {
      pr.stateTimer += safeDt;
      let ramClearance = 9.4;
      let plateTriggered = false;
      let lampHex = 0x52c48c;

      // Reactive pressure trip: when player/pack charges within 36m while OPEN, armed presses slam early!
      if (pr.pressPhase === 'OPEN' && pr.reactiveArmed && pr.stateTimer > 0.45) {
        const dz = focusPos.z - pr.centerZ;
        if (dz > 12 && dz < 36) {
          pr.pressPhase = 'WARN';
          pr.stateTimer = 0;
          pr.reactiveArmed = false;
        }
      }

      if (pr.pressPhase === 'OPEN') {
        ramClearance = 9.4;
        plateTriggered = true;
        lampHex = 0x52c48c;
        if (pr.stateTimer >= pr.openDuration) {
          pr.pressPhase = 'WARN';
          pr.stateTimer = 0;
        }
      } else if (pr.pressPhase === 'WARN') {
        const u = clamp(pr.stateTimer / 0.46, 0, 1);
        ramClearance = lerp(9.4, 7.2, u) + Math.sin(elapsedTime * 58.0) * 0.09;
        lampHex = Math.floor(elapsedTime * 16) % 2 === 0 ? 0xe09622 : 0xd93424;
        if (pr.stateTimer >= 0.46) {
          pr.pressPhase = 'SLAM';
          pr.stateTimer = 0;
        }
      } else if (pr.pressPhase === 'SLAM') {
        const u = clamp(pr.stateTimer / 0.24, 0, 1);
        ramClearance = lerp(7.2, 0.12, u * u);
        lampHex = 0xd93424;
        if (pr.stateTimer >= 0.24) {
          pr.pressPhase = 'DWELL';
          pr.stateTimer = 0;
        }
      } else if (pr.pressPhase === 'DWELL') {
        ramClearance = 0.12;
        lampHex = 0xd93424;
        if (pr.stateTimer >= pr.dwellDuration) {
          pr.pressPhase = 'RETRACT';
          pr.stateTimer = 0;
        }
      } else {
        const u = clamp(pr.stateTimer / 0.42, 0, 1);
        ramClearance = lerp(0.12, 9.4, u);
        plateTriggered = u > 0.35;
        lampHex = 0xe09622;
        if (pr.stateTimer >= 0.42) {
          pr.pressPhase = 'OPEN';
          pr.stateTimer = 0;
          const r1 = this.nextRand(pr.rngState);
          const r2 = this.nextRand(r1.next);
          pr.rngState = r2.next;
          pr.openDuration = 1.2 + r1.val * 1.5;
          pr.dwellDuration = 0.32 + r2.val * 0.65;
          pr.reactiveArmed = r2.val > 0.35;
        }
      }

      const isCrushedNow = ramClearance <= 0.35;
      if (isCrushedNow && !pr.wasCrushedLastFrame) {
        pr.rampHoldTimer = 2.65;
        const dist = Math.hypot(pr.centerX - focusPos.x, pr.centerZ - focusPos.z);
        if (this.onPressSmash && dist < 130) {
          this.onPressSmash(
            new THREE.Vector3(pr.centerX, pr.floorY + 0.5, pr.centerZ),
            dist < 72
          );
        }
      }
      pr.wasCrushedLastFrame = isCrushedNow;
      if (!plateTriggered) {
        pr.rampHoldTimer = Math.max(0, pr.rampHoldTimer - dt);
      }

      const rampAllowed = plateTriggered && ramClearance > 3.8 && pr.rampHoldTimer > 0;
      const targetAngle = rampAllowed ? 0.215 : 0.0;
      pr.currentRampAngle = lerp(
        pr.currentRampAngle,
        targetAngle,
        clamp((targetAngle > pr.currentRampAngle ? 18.0 : 5.5) * dt, 0, 1)
      );
      pr.platePivotGroup.rotation.x = pr.currentRampAngle;

      const plateLen = 14.0;
      const tipRise = Math.sin(pr.currentRampAngle) * plateLen;
      const seg = pr.rampBridge.segments[0];
      seg.ay = pr.floorY - 0.08;
      seg.by = pr.floorY - 0.08 + tipRise;

      if (tipRise > 0.25) {
        pr.propStrutL.visible = true;
        pr.propStrutR.visible = true;
        const strutH = Math.max(0.1, 11.6 * Math.sin(pr.currentRampAngle));
        pr.propStrutL.scale.y = strutH;
        pr.propStrutR.scale.y = strutH;
        pr.propStrutL.position.y = strutH * 0.5;
        pr.propStrutR.position.y = strutH * 0.5;
        pr.plateLipMat.emissiveIntensity = 1.05;
      } else {
        pr.propStrutL.visible = false;
        pr.propStrutR.visible = false;
        pr.plateLipMat.emissiveIntensity = 0.25;
      }

      pr.ramGroup.position.y = ramClearance;
      pr.statusLampMat.color.setHex(lampHex);
      pr.statusLampMat.emissive.setHex(lampHex);

      const topAnchor = 18.6;
      const platenTop = ramClearance + 3.0;
      const rodLen = Math.max(0.5, topAnchor - platenTop);
      pr.pistonL.scale.y = rodLen / 12.0;
      pr.pistonR.scale.y = rodLen / 12.0;
      pr.pistonL.position.y = platenTop + rodLen * 0.5;
      pr.pistonR.position.y = platenTop + rodLen * 0.5;

      pr.currentRamClearance = ramClearance;
      pr.pressCollider.minY = pr.floorY + ramClearance;
      pr.pressCollider.maxY = pr.floorY + ramClearance + 3.2;
      pr.pressCollider.centerY = pr.floorY + ramClearance + 1.6;
      pr.pressCollider.lethalClosing = pr.pressPhase === 'SLAM' || pr.pressPhase === 'DWELL';
    }

    // 2. STEP NON-DETERMINISTIC SCISSOR BULKHEAD GATES (VARIABLE 1.2s-2.05s TIGHT SQUEEZES!)
    for (const g of data.scissorGates) {
      g.stateTimer += safeDt;
      const openStart = 0.20;
      const openEnd = openStart + g.openWindowSec;
      const warnEnd = openEnd + 0.36;
      const slamEnd = warnEnd + 0.22;
      const fullCycle = slamEnd + g.closedWindowSec;

      if (g.stateTimer >= fullCycle) {
        g.stateTimer -= fullCycle;
        const r1 = this.nextRand(g.rngState);
        const r2 = this.nextRand(r1.next);
        g.rngState = r2.next;
        g.openWindowSec = 1.22 + r1.val * 0.85;
        g.closedWindowSec = 1.35 + r2.val * 1.45;
      }

      const tIn = g.stateTimer;
      let gapHalf = 0;
      let doorState: ScissorBulkheadGate['prevState'] = 'CLOSED';
      let barFrac = 0;
      let barHex = 0xc93524;

      if (tIn < openStart) {
        const u = tIn / openStart;
        gapHalf = lerp(0, g.maxRazorGapHalf, clamp(u * u, 0, 1));
        doorState = 'OPEN';
        barFrac = 1.0;
        barHex = 0x52c48c;
      } else if (tIn < openEnd) {
        gapHalf = g.maxRazorGapHalf;
        doorState = tIn > openEnd - 0.45 ? 'WARN' : 'OPEN';
        barFrac = 1.0 - (tIn - openStart) / g.openWindowSec;
        barHex = tIn > openEnd - 0.45 ? 0xd99220 : 0x52c48c;
      } else if (tIn < warnEnd) {
        gapHalf = g.maxRazorGapHalf * 0.90;
        doorState = 'WARN';
        barFrac = 0.08;
        barHex = Math.floor(elapsedTime * 18) % 2 === 0 ? 0xc93524 : 0xd99220;
      } else if (tIn < slamEnd) {
        const u = (tIn - warnEnd) / (slamEnd - warnEnd);
        gapHalf = lerp(g.maxRazorGapHalf * 0.90, 0, u * u);
        doorState = 'SLAMMING';
        barFrac = 0;
        barHex = 0xc93524;
      } else {
        gapHalf = 0;
        doorState = 'CLOSED';
        barFrac = 0;
        barHex = 0xc93524;
      }

      if (doorState === 'WARN' && g.prevState === 'OPEN') {
        const dist = Math.hypot(g.centerX - focusPos.x, g.centerZ - focusPos.z);
        if (this.onScissorGateWarn && dist < 95) {
          this.onScissorGateWarn(new THREE.Vector3(g.centerX, g.floorY + 3.0, g.centerZ));
        }
      }
      if (doorState === 'CLOSED' && g.prevState === 'SLAMMING') {
        const dist = Math.hypot(g.centerX - focusPos.x, g.centerZ - focusPos.z);
        if (this.onScissorGateSlam && dist < 120) {
          this.onScissorGateSlam(
            new THREE.Vector3(g.centerX + g.rightX * g.gapOffsetX, g.floorY + 2.2, g.centerZ + g.rightZ * g.gapOffsetX),
            dist < 75
          );
        }
      }
      g.prevState = doorState;
      g.currentGapWidth = gapHalf * 2.0;

      const leafHalfW = 22.0 * 0.5;
      const localLeftX = g.gapOffsetX - gapHalf - leafHalfW;
      const localRightX = g.gapOffsetX + gapHalf + leafHalfW;

      const prevLX = g.leafLeft.position.x;
      const prevRX = g.leafRight.position.x;
      g.leafLeft.position.x = localLeftX;
      g.leafRight.position.x = localRightX;

      const vxLocalL = (localLeftX - prevLX) / safeDt;
      const vxLocalR = (localRightX - prevRX) / safeDt;

      const scissorTilt = clamp(gapHalf / g.maxRazorGapHalf, 0, 1) * 0.42;
      g.scissorLinkL.rotation.z = scissorTilt;
      g.scissorLinkR.rotation.z = -scissorTilt;

      g.statusBarMat.color.setHex(barHex);
      g.statusBarMat.emissive.setHex(barHex);
      g.timerBarMesh.scale.x = Math.max(0.03, barFrac);

      g.leftCollider.centerX = g.centerX + g.rightX * localLeftX;
      g.leftCollider.centerZ = g.centerZ + g.rightZ * localLeftX;
      g.leftCollider.velX = g.rightX * vxLocalL;
      g.leftCollider.velZ = g.rightZ * vxLocalL;
      g.leftCollider.lethalClosing = doorState === 'SLAMMING';

      g.rightCollider.centerX = g.centerX + g.rightX * localRightX;
      g.rightCollider.centerZ = g.centerZ + g.rightZ * localRightX;
      g.rightCollider.velX = g.rightX * vxLocalR;
      g.rightCollider.velZ = g.rightZ * vxLocalR;
      g.rightCollider.lethalClosing = doorState === 'SLAMMING';
    }

    // 3. STEP SWINGING OVERHEAD GANTRY CRANE ARMS (ERRATIC DUAL-HARMONIC SWAY)
    for (const arm of data.gantryArms) {
      const ang =
        (Math.sin(elapsedTime * arm.swingSpeed + arm.phaseOffset) * 0.72 +
          Math.sin(elapsedTime * arm.swingSpeed * 2.27 + arm.phaseOffset * 1.6) * 0.28) *
        arm.maxAngleRad;
      arm.armPivotGroup.rotation.z = ang;

      const headX = arm.centerX + Math.sin(ang) * arm.armLength;
      const headY = arm.floorY + arm.pivotY - Math.cos(ang) * arm.armLength;
      const velX = (headX - arm.prevHeadX) / safeDt;
      arm.prevHeadX = headX;

      arm.collider.centerX = headX;
      arm.collider.centerY = headY;
      arm.collider.minY = headY - 1.45;
      arm.collider.maxY = headY + 1.45;
      arm.collider.velX = velX;
    }
  }

  public stepGlobalTunnelMist(active: boolean, focusPos: THREE.Vector3, dt: number): void {
    this.atmosphereFxGroup.visible = active;
    if (!active) return;
    this.timeUniform.value += dt;

    for (let i = 0; i < this.mistCount; i++) {
      const ix = i * 3;
      this.mistPositions[ix] += this.mistVelocities[ix] * dt;
      this.mistPositions[ix + 1] += this.mistVelocities[ix + 1] * dt;
      this.mistPositions[ix + 2] += this.mistVelocities[ix + 2] * dt;

      if (this.mistPositions[ix] > focusPos.x + 28) this.mistPositions[ix] -= 56;
      if (this.mistPositions[ix] < focusPos.x - 28) this.mistPositions[ix] += 56;
      if (this.mistPositions[ix + 1] > focusPos.y + 18) this.mistPositions[ix + 1] = Math.max(0.4, focusPos.y - 4);
      if (this.mistPositions[ix + 2] > focusPos.z + 80) this.mistPositions[ix + 2] -= 160;
      if (this.mistPositions[ix + 2] < focusPos.z - 80) this.mistPositions[ix + 2] += 160;
    }
    (this.mistPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public collectColliders(
    chunks: Iterable<HydraulicGauntletChunkData>,
    zMin: number,
    zMax: number,
    out: SteelBoxCollider[]
  ): SteelBoxCollider[] {
    out.length = 0;
    for (const ch of chunks) {
      for (const sc of ch.staticColliders) {
        if (sc.centerZ >= zMin - 18 && sc.centerZ <= zMax + 18) out.push(sc);
      }
      for (const pr of ch.presses) {
        if (pr.centerZ >= zMin - 18 && pr.centerZ <= zMax + 18) out.push(pr.pressCollider);
      }
      for (const g of ch.scissorGates) {
        if (g.centerZ >= zMin - 18 && g.centerZ <= zMax + 18) {
          out.push(g.leftCollider, g.rightCollider);
        }
      }
      for (const a of ch.gantryArms) {
        if (a.centerZ >= zMin - 18 && a.centerZ <= zMax + 18) out.push(a.collider);
      }
    }
    return out;
  }

  public getChicaneGuidanceOffsetAtZ(
    chunks: Iterable<HydraulicGauntletChunkData>,
    zPos: number
  ): number | null {
    let bestDz = 42;
    let bestOffset: number | null = null;
    for (const ch of chunks) {
      for (const g of ch.scissorGates) {
        const dz = zPos - g.centerZ;
        if (dz > -2 && dz < bestDz) {
          bestDz = dz;
          bestOffset = g.gapOffsetX;
        }
      }
    }
    return bestOffset;
  }

  public getNextHazardAhead(
    chunks: Iterable<HydraulicGauntletChunkData>,
    zPos: number,
    _elapsedTime: number
  ): HazardTelemetrySnapshot | null {
    let best: HazardTelemetrySnapshot | null = null;
    for (const ch of chunks) {
      for (const g of ch.scissorGates) {
        const dz = zPos - g.centerZ;
        if (dz > -4 && dz < 180 && (!best || dz < best.distM)) {
          const openEnd = 0.20 + g.openWindowSec;
          const slamEnd = openEnd + 0.58;
          const fullCycle = slamEnd + g.closedWindowSec;
          const tIn = g.stateTimer;
          let stateLabel = 'SEALED';
          let urgent = true;
          if (tIn < openEnd) {
            const rem = Math.max(0, openEnd - tIn);
            stateLabel = `GAP OPEN · ${rem.toFixed(1)}s`;
            urgent = rem < 0.65;
          } else {
            const remOpen = Math.max(0, fullCycle - tIn);
            stateLabel = `CLOSED · OPENS ${remOpen.toFixed(1)}s`;
          }
          best = { kind: 'SCISSOR_DOOR', distM: Math.max(0, Math.round(dz)), stateLabel, urgent };
        }
      }
      for (const pr of ch.presses) {
        const dz = zPos - pr.centerZ;
        if (dz > -4 && dz < 160 && (!best || dz < best.distM)) {
          const hasRamp = pr.currentRampAngle > 0.08;
          const stateLabel = hasRamp
            ? 'RAMP UP! LAUNCH READY'
            : pr.currentRamClearance < 2.2
            ? 'PISTON SLAMMING!'
            : 'RAM UP · CLEAR';
          best = {
            kind: 'PISTON_PRESS',
            distM: Math.max(0, Math.round(dz)),
            stateLabel,
            urgent: pr.currentRamClearance < 3.0,
          };
        }
      }
    }
    return best;
  }
}
