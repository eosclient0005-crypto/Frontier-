import * as THREE from 'three';
import { clamp, lerp, mulberry32 } from '../math/noise';
import { ProceduralTextureLibrary } from '../graphics/proceduralTextures';
import { CrisscrossRootBridge } from './trailCorridor';

export interface SteelBoxCollider {
  id: number;
  kind: 'SCISSOR_DOOR' | 'PRESS_RAM' | 'GANTRY_HEAD' | 'BLAST_BARRIER';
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
  maxRazorGapHalf: number; // ~2.45m -> 4.9m total razor-thin gap!
  cyclePeriod: number;
  phaseOffset: number;
  openWindowSec: number; // strictly 2.0s open window!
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
  kind: 'SCISSOR_DOOR' | 'PISTON_PRESS' | 'GANTRY';
  distM: number;
  stateLabel: string;
  urgent: boolean;
}

const TUNNEL_VAULT_HALF_X = 33.0;
const TUNNEL_VAULT_HEIGHT_Y = 26.5;

export class HydraulicGauntletBuilder {
  public readonly concreteWallMat: THREE.MeshStandardMaterial;
  public readonly concreteDarkRibMat: THREE.MeshStandardMaterial;
  public readonly heavySteelMat: THREE.MeshStandardMaterial;
  public readonly gunmetalGirderMat: THREE.MeshStandardMaterial;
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

    // 1. Cold Cavernous Concrete Test Tunnel Shell + Steel Ribs + Crane Rails + Overhead Floods
    this.buildTunnelVaultShell(chunkGroup, zStart, chunkLength, getTrailSpec);

    if (chunkIndex < 0) {
      return { chunkIndex, zStart, presses, scissorGates, gantryArms, staticColliders };
    }

    // 2. HOUSE-SIZED OVERHEAD HYDRAULIC PRESSES + HINGED CRUSH-PLATE LAUNCH RAMPS
    // Staggered across left / right / center lanes!
    const pressFractions = chunkIndex === 0 ? [0.48, 0.84] : [0.22, 0.56, 0.86];
    pressFractions.forEach((frac, idx) => {
      const pZ = zStart - frac * chunkLength;
      if (pZ > -36) return;
      const spec = getTrailSpec(pZ);
      const yaw = Math.atan2(spec.slopeX, 1.0);
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);

      // Pair presses side-by-side at press 1 so one lane slams while the neighboring lane is open/ramped!
      const pairOffsets = idx === 1 ? [-6.8, 6.8] : [(idx % 2 === 0 ? -1 : 1) * 5.8];

      pairOffsets.forEach((latOff, pairIdx) => {
        const px = spec.centerX + rightX * latOff;
        const pz = pZ + rightZ * latOff;
        const fy = sampleHeight(px, pz);

        const phaseOffset = (chunkIndex * 1.45 + idx * 1.9 + pairIdx * 2.2) % 4.6;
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
          10.8,
          4.6,
          phaseOffset
        );
        presses.push(press);
        rootBridgesOut.push(press.rampBridge);

        // Place low blast barrier ahead of ramp so launching off fallen crush-plate clears it cleanly!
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

    // 3. VERTICAL SCISSOR-DOORS SNAPPING SIDEWAYS ACROSS CORNERS (2.0s RAZOR-THIN OPEN GAP!)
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

      // Offset the razor gap slightly left/right on corners so drivers fight for the apex line!
      const gapOff = ((chunkIndex + gIdx) % 2 === 0 ? 1 : -1) * clamp(spec.slopeX * 5.2, -3.4, 3.4);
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
        gapOff,
        4.6,
        (chunkIndex * 1.7 + gIdx * 2.3) % 4.6,
        staticColliders
      );
      scissorGates.push(gate);
    });

    // 4. SWINGING OVERHEAD BRIDGE GANTRY CRANE ARMS
    const gantryFractions = chunkIndex === 0 ? [0.32] : [0.12, 0.64];
    gantryFractions.forEach((frac, gaIdx) => {
      const aZ = zStart - frac * chunkLength;
      if (aZ > -28) return;
      const spec = getTrailSpec(aZ);
      const fy = sampleHeight(spec.centerX, aZ);
      const arm = this.spawnSwingingGantryArm(
        chunkGroup,
        chunkIndex,
        spec.centerX,
        fy,
        aZ,
        lerp(1.45, 2.15, rng()),
        (chunkIndex * 1.1 + gaIdx * 2.8) % (Math.PI * 2)
      );
      gantryArms.push(arm);
    });

    return { chunkIndex, zStart, presses, scissorGates, gantryArms, staticColliders };
  }

  private buildTunnelVaultShell(
    chunkGroup: THREE.Group,
    zStart: number,
    chunkLength: number,
    getTrailSpec: (z: number) => {
      centerX: number;
      slopeX: number;
      baseY: number;
      halfWidth: number;
    }
  ): void {
    const zSteps = 22;
    const arcSteps = 20;
    const positions: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iz = 0; iz <= zSteps; iz++) {
      const tz = iz / zSteps;
      const z = zStart - tz * chunkLength;
      const sp = getTrailSpec(z);
      const wallReachX = Math.max(TUNNEL_VAULT_HALF_X, sp.halfWidth + 7.5);

      for (let ia = 0; ia <= arcSteps; ia++) {
        const ta = ia / arcSteps;
        const theta = ta * Math.PI; // 0 (right wall) -> PI (left wall)
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        // Industrial octagonal/arched tunnel profile: straight lower bunker walls curving into massive ceiling
        const rx = wallReachX * Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.72);
        const ry = TUNNEL_VAULT_HEIGHT_Y * Math.pow(sinT, 0.68);
        const ribIndent = Math.sin(tz * Math.PI * 10.0) > 0.65 ? -0.65 : 0;

        const wx = sp.centerX + rx * (1 + ribIndent * 0.02);
        const wy = sp.baseY - 1.6 + ry;
        positions.push(wx, wy, z);
        uvs.push(ta * 6.0, tz * 10.0);

        // Dark damp lower concrete walls -> slightly cooler grey steel-stained ceiling ribs
        const height01 = clamp(sinT, 0, 1);
        const baseShade = lerp(0.32, 0.56, height01);
        const ribDark = ribIndent < 0 ? 0.72 : 1.0;
        colors.push(baseShade * 0.92 * ribDark, baseShade * 0.97 * ribDark, baseShade * 1.05 * ribDark);
      }
    }

    const stride = arcSteps + 1;
    for (let iz = 0; iz < zSteps; iz++) {
      const tzMid = (iz + 0.5) / zSteps;
      for (let ia = 0; ia < arcSteps; ia++) {
        const taMid = (ia + 0.5) / arcSteps;
        // Vent shaft skylights cut into ceiling every chunk around tzMid 0.25 & 0.75!
        const inRoof = taMid > 0.38 && taMid < 0.62;
        if (inRoof && (Math.abs(tzMid - 0.26) < 0.075 || Math.abs(tzMid - 0.76) < 0.075)) {
          continue;
        }
        const a = iz * stride + ia;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const vaultGeo = new THREE.BufferGeometry();
    vaultGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    vaultGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    vaultGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    vaultGeo.setIndex(indices);
    vaultGeo.computeVertexNormals();

    const vaultMesh = new THREE.Mesh(vaultGeo, this.concreteWallMat);
    vaultMesh.receiveShadow = true;
    vaultMesh.castShadow = false; // Keep overhead directional shadows active inside vault for presses/doors!
    vaultMesh.userData.uniqueGeo = true;
    chunkGroup.add(vaultMesh);

    // Structural arched steel I-beam ribs, overhead crane rails, flood lamps & upper vent light shafts
    const ribCount = 6;
    const postGeo = new THREE.BoxGeometry(1.1, 14.5, 1.1);
    const beamGeo = new THREE.BoxGeometry(1.0, 1.35, 1.1);
    const tubeGeo = new THREE.BoxGeometry(0.45, 0.28, 4.6);
    const curbGeo = new THREE.BoxGeometry(1.4, 0.95, 6.2);
    const ventShaftGeo = new THREE.CylinderGeometry(3.2, 5.8, 12.0, 12, 1, true);

    for (let r = 0; r < ribCount; r++) {
      const zr = zStart - ((r + 0.5) / ribCount) * chunkLength;
      const sp = getTrailSpec(zr);
      const yaw = Math.atan2(sp.slopeX, 1.0);
      const wallX = sp.halfWidth + 2.2;

      const ribGroup = new THREE.Group();
      ribGroup.position.set(sp.centerX, sp.baseY, zr);
      ribGroup.rotation.y = yaw;

      // Side Concrete Pilasters & Elevated Crane Girder Rail Ledges
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, this.concreteDarkRibMat);
        post.position.set(sx * (wallX + 0.4), 7.0, 0);
        ribGroup.add(post);

        // Elevated Crane Girder Rail Ledge
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(1.6, 1.1, chunkLength / ribCount + 1.0),
          this.gunmetalGirderMat
        );
        rail.position.set(sx * (wallX - 0.6), 16.4, 0);
        rail.userData.uniqueGeo = true;
        ribGroup.add(rail);
      }

      // Cross-Tunnel Steel Roof Truss
      const roofBeam = new THREE.Mesh(beamGeo, this.gunmetalGirderMat);
      roofBeam.scale.x = (wallX + 1.5) * 2.0;
      roofBeam.position.set(0, TUNNEL_VAULT_HEIGHT_Y - 2.6, 0);
      ribGroup.add(roofBeam);

      // Cold Industrial Strip Floodlights along both roof hips
      for (const lx of [-10.5, 10.5]) {
        const lamp = new THREE.Mesh(tubeGeo, r % 2 === 0 ? this.floodTubeMat : this.sodiumBayMat);
        lamp.position.set(lx, TUNNEL_VAULT_HEIGHT_Y - 4.2, 0);
        ribGroup.add(lamp);
      }

      chunkGroup.add(ribGroup);

      // Upper-ceiling skylight shafts (suspended cleanly high above vehicle/press heights!)
      if (r === 1 || r === 4) {
        const shaft = new THREE.Mesh(ventShaftGeo, this.coldVentShaftMat);
        shaft.position.set(sp.centerX, sp.baseY + 20.8, zr);
        shaft.rotation.z = 0.06 * (r === 1 ? 1 : -1);
        chunkGroup.add(shaft);
      }
    }

    // Smooth curve-hugging industrial Jersey barrier curbs along left/right apron edges
    const curbCount = 16;
    for (let c = 0; c < curbCount; c++) {
      const zc = zStart - ((c + 0.5) / curbCount) * chunkLength;
      const sp = getTrailSpec(zc);
      const yaw = Math.atan2(sp.slopeX, 1.0);
      for (const sx of [-1, 1]) {
        const curb = new THREE.Mesh(curbGeo, c % 2 === 0 ? this.safetyYellowMat : this.concreteDarkRibMat);
        curb.position.set(sp.centerX + sx * (sp.halfWidth + 0.9), sp.baseY + 0.35, zc);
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
    phaseOffset: number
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
      maxRazorGapHalf: 2.45, // 4.9m total razor-thin gap!
      cyclePeriod,
      phaseOffset,
      openWindowSec: 2.0, // Strict 2.0s window!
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

    // Overhead Yellow Bridge Crane Girder spanning tunnel
    const craneGirder = new THREE.Mesh(
      new THREE.BoxGeometry(44.0, 1.65, 2.2),
      this.safetyYellowMat
    );
    craneGirder.position.set(0, pivotY + 0.6, 0);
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

  public stepChunkHazards(
    data: HydraulicGauntletChunkData,
    elapsedTime: number,
    dt: number,
    focusPos: THREE.Vector3
  ): void {
    const safeDt = Math.max(dt, 1 / 240);

    // 1. STEP HYDRAULIC PRESSES & TEMPORARY FALLEN-PLATE LAUNCH RAMPS
    for (const pr of data.presses) {
      const cyc = ((elapsedTime + pr.phaseOffset) % pr.cyclePeriod) / pr.cyclePeriod;
      let ramClearance = 9.4;
      let plateTriggered = false;
      let lampHex = 0x22f59a; // green open

      if (cyc < 0.46) {
        ramClearance = 9.4;
        lampHex = 0x22f59a;
      } else if (cyc < 0.60) {
        // Pre-slam vibration & amber-red warning strobe
        const u = (cyc - 0.46) / 0.14;
        ramClearance = lerp(9.4, 6.9, u) + Math.sin(elapsedTime * 55.0) * 0.08;
        lampHex = Math.floor(elapsedTime * 14) % 2 === 0 ? 0xffaa22 : 0xff2b1a;
      } else if (cyc < 0.66) {
        // High-force downward piston smash!
        const u = (cyc - 0.60) / 0.06;
        ramClearance = lerp(6.9, 0.12, u * u);
        lampHex = 0xff2218;
      } else if (cyc < 0.72) {
        // Brief bottomed-out crush dwell
        ramClearance = 0.12;
        lampHex = 0xff2218;
      } else if (cyc < 0.80) {
        // Fast hydraulic retract upward; snapped crush-plate springs up into launch ramp right behind it!
        const u = (cyc - 0.72) / 0.08;
        ramClearance = lerp(0.12, 9.4, u);
        plateTriggered = u > 0.38;
        lampHex = 0xff9b28;
      } else {
        ramClearance = 9.4;
        plateTriggered = true;
        lampHex = 0x22f59a;
      }

      const isCrushedNow = ramClearance <= 0.35;
      if (isCrushedNow && !pr.wasCrushedLastFrame) {
        pr.rampHoldTimer = 2.85; // Fallen plate holds pitched up as drivable launch ramp right after ram retracts!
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

      // Only pitch the steel launch ramp up once the hammer clears 3.8m so plate & platen never intersect!
      const rampAllowed = plateTriggered && ramClearance > 3.8 && pr.rampHoldTimer > 0;
      const targetAngle = rampAllowed ? 0.215 : 0.0; // ~12.3 deg steel launch ramp!
      pr.currentRampAngle = lerp(
        pr.currentRampAngle,
        targetAngle,
        clamp((targetAngle > pr.currentRampAngle ? 18.0 : 5.5) * dt, 0, 1)
      );
      // In Three.js Rx(+theta), local -Z lifts UP (+Y), matching seg.by = floorY + tipRise!
      pr.platePivotGroup.rotation.x = pr.currentRampAngle;

      // Update real drivable CrisscrossRootBridge deck elevation dynamically!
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
        pr.plateLipMat.emissiveIntensity = 1.2;
      } else {
        pr.propStrutL.visible = false;
        pr.propStrutR.visible = false;
        pr.plateLipMat.emissiveIntensity = 0.25;
      }

      pr.ramGroup.position.y = ramClearance;
      pr.statusLampMat.color.setHex(lampHex);
      pr.statusLampMat.emissive.setHex(lampHex);

      // Stretch piston shafts between overhead crosshead (18.6) and platen top (ramClearance + 3.2)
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
      pr.pressCollider.lethalClosing = cyc >= 0.59 && cyc <= 0.72;
    }

    // 2. STEP VERTICAL SCISSOR-DOORS SNAPPING SIDEWAYS ACROSS CORNERS (STRICT 2.0s WINDOW!)
    for (const g of data.scissorGates) {
      const period = g.cyclePeriod;
      const tIn = (elapsedTime + g.phaseOffset) % period;
      const openStart = 0.22;
      const openEnd = openStart + g.openWindowSec; // 2.00s open!
      const warnEnd = openEnd + 0.44;
      const slamEnd = warnEnd + 0.22;

      let gapHalf = 0;
      let doorState: ScissorBulkheadGate['prevState'] = 'CLOSED';
      let barFrac = 0;
      let barHex = 0xff281c;

      if (tIn < openStart) {
        // Rapid snap open sideways!
        const u = tIn / openStart;
        gapHalf = lerp(0, g.maxRazorGapHalf, clamp(u * u, 0, 1));
        doorState = 'OPEN';
        barFrac = 1.0;
        barHex = 0x22f59a;
      } else if (tIn < openEnd) {
        // 2.0s Razor-Thin Open Gap!
        gapHalf = g.maxRazorGapHalf;
        doorState = tIn > openEnd - 0.55 ? 'WARN' : 'OPEN';
        barFrac = 1.0 - (tIn - openStart) / g.openWindowSec;
        barHex = tIn > openEnd - 0.55 ? 0xffb020 : 0x22f59a;
      } else if (tIn < warnEnd) {
        // Rapid pre-slam warning shudder
        gapHalf = g.maxRazorGapHalf * 0.92;
        doorState = 'WARN';
        barFrac = 0.08;
        barHex = Math.floor(elapsedTime * 18) % 2 === 0 ? 0xff281c : 0xffaa22;
      } else if (tIn < slamEnd) {
        // Snap sideways shut!
        const u = (tIn - warnEnd) / (slamEnd - warnEnd);
        gapHalf = lerp(g.maxRazorGapHalf * 0.92, 0, u * u);
        doorState = 'SLAMMING';
        barFrac = 0;
        barHex = 0xff2218;
      } else {
        gapHalf = 0;
        doorState = 'CLOSED';
        barFrac = 0;
        barHex = 0xff2218;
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

      // Update scissor truss visual angles as leaves open/shut
      const scissorTilt = clamp(gapHalf / g.maxRazorGapHalf, 0, 1) * 0.42;
      g.scissorLinkL.rotation.z = scissorTilt;
      g.scissorLinkR.rotation.z = -scissorTilt;

      g.statusBarMat.color.setHex(barHex);
      g.statusBarMat.emissive.setHex(barHex);
      g.timerBarMesh.scale.x = Math.max(0.03, barFrac);

      // Update World-Space OBB Colliders for Left & Right Door Leaves!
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

    // 3. STEP SWINGING OVERHEAD GANTRY CRANE ARMS
    for (const arm of data.gantryArms) {
      const ang = Math.sin(elapsedTime * arm.swingSpeed + arm.phaseOffset) * arm.maxAngleRad;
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

  public getNextHazardAhead(
    chunks: Iterable<HydraulicGauntletChunkData>,
    zPos: number,
    elapsedTime: number
  ): HazardTelemetrySnapshot | null {
    let best: HazardTelemetrySnapshot | null = null;
    for (const ch of chunks) {
      for (const g of ch.scissorGates) {
        const dz = zPos - g.centerZ;
        if (dz > -4 && dz < 180 && (!best || dz < best.distM)) {
          const period = g.cyclePeriod;
          const tIn = (elapsedTime + g.phaseOffset) % period;
          const openEnd = 0.22 + g.openWindowSec;
          let stateLabel = 'SEALED';
          let urgent = true;
          if (tIn < openEnd) {
            const rem = Math.max(0, openEnd - tIn);
            stateLabel = `2s GAP OPEN · ${rem.toFixed(1)}s`;
            urgent = rem < 0.65;
          } else {
            const remOpen = Math.max(0, period - tIn);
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
