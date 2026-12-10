// SpanGenerator.js — 100% Procedural Seeded Double-Deck Suspension Span Architect.
// Builds parametric parabolic main cables, clamped vertical wire-rope suspenders, tapered
// H-frame Art-Deco steel towers on concrete fender piers, cable anchorages, Warren stiffening
// truss spanning Upper (46.0m) and Lower (36.2m) roadways, outer inter-deck transfer ramps
// with open truss portals, and randomly seeded highway construction zones.

import * as THREE from '../vendor/three.webgpu.js';
import { createSeededRng } from './SpanTextures.js';

export const UPPER_DECK_Y = 46.0;
export const LOWER_DECK_Y = 36.2;
export const ROAD_HALF_WIDTH = 13.4;
export const MEDIAN_HALF_WIDTH = 0.68;

// 4 highway lanes: negative X = Southbound (+Z), positive X = Northbound (-Z)
export const HIGHWAY_LANES = [
  { laneIndex: 0, xCenter: -9.4, dirZ: 1, sideSign: -1, outerFlag: true },
  { laneIndex: 1, xCenter: -3.6, dirZ: 1, sideSign: -1, outerFlag: false },
  { laneIndex: 2, xCenter: 3.6, dirZ: -1, sideSign: 1, outerFlag: false },
  { laneIndex: 3, xCenter: 9.4, dirZ: -1, sideSign: 1, outerFlag: true },
];

export const STEEL_THEMES = [
  { label: 'Coastal Vermilion', hex: '#8c3123', colorInt: 0x8c3123 },
  { label: 'Harbor Slate Steel', hex: '#485764', colorInt: 0x485764 },
  { label: 'Maritime Gunmetal', hex: '#394552', colorInt: 0x394552 },
  { label: 'Weathered Pewter', hex: '#5f5b52', colorInt: 0x5f5b52 },
];

export function createSpanBlueprint(seed = 1047) {
  const rng = createSeededRng(seed);
  const themePick = STEEL_THEMES[Math.floor(rng() * STEEL_THEMES.length)];

  // Procedural structural dimensions varied subtly by seed while preserving highway alignment
  const mainHalfSpan = 500 + Math.round(rng() * 4) * 20; // 500..580 m -> 1000..1160 m main span
  const sideSpan = 380 + Math.round(rng() * 3) * 20;     // 380..440 m side spans
  const anchorZ = mainHalfSpan + sideSpan;                // ~900..980 m
  const approachEndZ = anchorZ + 220;                     // ~1120..1200 m
  const towerTopY = 180 + Math.round(rng() * 14);         // 180..194 m
  const midSagY = 58 + Math.round(rng() * 5);             // 58..63 m
  const anchorSaddleY = 28.5;
  const cableHalfX = 15.2;

  // Outer inter-deck transfer slip-ramps cantilevered off outer flank (x = ±17.4 m)
  // Each ramp slopes smoothly between Upper Deck (46.0m) and Lower Deck (36.2m).
  const southRampStart = anchorZ - 140; // ~760..840
  const southRampEnd = mainHalfSpan + 90; // ~590..670
  const northRampStart = -(mainHalfSpan + 90);
  const northRampEnd = -(anchorZ - 140);

  const transferRamps = [
    {
      rampId: 'nb_south_down',
      sideSign: 1,
      zStart: southRampStart,
      zEnd: southRampEnd,
      yStart: UPPER_DECK_Y,
      yEnd: LOWER_DECK_Y,
      xInner: ROAD_HALF_WIDTH,
      xOuter: 20.6,
      xCenter: 17.2,
    },
    {
      rampId: 'nb_north_up',
      sideSign: 1,
      zStart: northRampStart,
      zEnd: northRampEnd,
      yStart: LOWER_DECK_Y,
      yEnd: UPPER_DECK_Y,
      xInner: ROAD_HALF_WIDTH,
      xOuter: 20.6,
      xCenter: 17.2,
    },
    {
      rampId: 'sb_north_down',
      sideSign: -1,
      zStart: northRampEnd,
      zEnd: northRampStart,
      yStart: UPPER_DECK_Y,
      yEnd: LOWER_DECK_Y,
      xInner: -20.6,
      xOuter: -ROAD_HALF_WIDTH,
      xCenter: -17.2,
    },
    {
      rampId: 'sb_south_up',
      sideSign: -1,
      zStart: southRampEnd,
      zEnd: southRampStart,
      yStart: LOWER_DECK_Y,
      yEnd: UPPER_DECK_Y,
      xInner: -20.6,
      xOuter: -ROAD_HALF_WIDTH,
      xCenter: -17.2,
    },
  ];

  // Randomly seeded highway construction zones on both Upper and Lower decks
  const workZones = [];
  const candidateAnchors = [];
  for (let z = -anchorZ + 180; z <= anchorZ - 180; z += 170) {
    // Skip tower immediate portal zones or ramp mouths
    const nearSouthMouth = Math.abs(z - southRampStart) < 55 || Math.abs(z - southRampEnd) < 55;
    const nearNorthMouth = Math.abs(z - northRampStart) < 55 || Math.abs(z - northRampEnd) < 55;
    if (!nearSouthMouth && !nearNorthMouth) {
      candidateAnchors.push(z + Math.round((rng() - 0.5) * 44));
    }
  }

  for (const cz of candidateAnchors) {
    // Randomly choose whether this span slot hosts an Upper, Lower, or dual staggered work zone
    if (rng() < 0.72) {
      const deckName = rng() < 0.55 ? 'upper' : 'lower';
      const dirSide = rng() < 0.5 ? 1 : -1; // +1 Northbound or -1 Southbound
      const outerClosed = rng() < 0.62;
      const laneIdx = dirSide > 0 ? (outerClosed ? 3 : 2) : (outerClosed ? 0 : 1);
      const len = 76 + Math.round(rng() * 44);
      workZones.push({
        zoneId: workZones.length + 1,
        deck: deckName,
        laneIndex: laneIdx,
        xCenter: HIGHWAY_LANES[laneIdx].xCenter,
        xHalf: 2.55,
        zCenter: cz,
        zMin: cz - len * 0.5,
        zMax: cz + len * 0.5,
        dirZ: HIGHWAY_LANES[laneIdx].dirZ,
        mergeArrowLeft: dirSide > 0 ? outerClosed : !outerClosed,
        excavatorPresent: rng() < 0.68,
        rollerPresent: rng() < 0.52,
      });
    }
  }

  // Guarantee at least 4 construction zones across the bridge on every seed
  if (workZones.length < 4) {
    const fallbackSpecs = [
      { deck: 'upper', laneIndex: 3, zCenter: 280 },
      { deck: 'lower', laneIndex: 2, zCenter: 60 },
      { deck: 'upper', laneIndex: 2, zCenter: -210 },
      { deck: 'lower', laneIndex: 3, zCenter: -410 },
    ];
    for (const fb of fallbackSpecs) {
      if (!workZones.some((wz) => Math.abs(wz.zCenter - fb.zCenter) < 90 && wz.deck === fb.deck)) {
        workZones.push({
          zoneId: workZones.length + 1,
          deck: fb.deck,
          laneIndex: fb.laneIndex,
          xCenter: HIGHWAY_LANES[fb.laneIndex].xCenter,
          xHalf: 2.55,
          zCenter: fb.zCenter,
          zMin: fb.zCenter - 46,
          zMax: fb.zCenter + 46,
          dirZ: HIGHWAY_LANES[fb.laneIndex].dirZ,
          mergeArrowLeft: fb.laneIndex === 3,
          excavatorPresent: true,
          rollerPresent: false,
        });
      }
    }
  }

  return {
    seed,
    theme: themePick,
    mainHalfSpan,
    sideSpan,
    anchorZ,
    approachEndZ,
    towerTopY,
    midSagY,
    anchorSaddleY,
    cableHalfX,
    transferRamps,
    workZones,
  };
}

export function evaluateMainCableY(blueprint, z) {
  const { mainHalfSpan, anchorZ, towerTopY, midSagY, anchorSaddleY } = blueprint;
  const az = Math.abs(z);
  if (az <= mainHalfSpan) {
    const u = az / mainHalfSpan;
    return midSagY + (towerTopY - midSagY) * u * u;
  }
  if (az <= anchorZ) {
    const u = (az - mainHalfSpan) / (anchorZ - mainHalfSpan);
    // Gravity catenary sag along side spans
    const linearY = towerTopY * (1 - u) + anchorSaddleY * u;
    const catenaryDip = 20.0 * u * (1 - u);
    return linearY - catenaryDip;
  }
  const backU = Math.min(1.0, (az - anchorZ) / 36.0);
  return anchorSaddleY - backU * 14.0;
}

export function evaluateMainCableSlope(blueprint, z) {
  const eps = 0.25;
  return (evaluateMainCableY(blueprint, z + eps) - evaluateMainCableY(blueprint, z - eps)) / (2 * eps);
}

export function evaluateRampAt(blueprint, x, z, currentY) {
  for (const ramp of blueprint.transferRamps) {
    const zMin = Math.min(ramp.zStart, ramp.zEnd);
    const zMax = Math.max(ramp.zStart, ramp.zEnd);
    const xMin = Math.min(ramp.xInner, ramp.xOuter) - 0.6;
    const xMax = Math.max(ramp.xInner, ramp.xOuter) + 0.6;
    if (z >= zMin && z <= zMax && x >= xMin && x <= xMax) {
      // Only attach to outer ramp if near outer shoulder (> 12.9m) or already on ramp height
      if (Math.abs(x) < ROAD_HALF_WIDTH - 0.3 && currentY !== null) continue;
      const tRaw = (z - ramp.zStart) / (ramp.zEnd - ramp.zStart);
      const t = Math.max(0, Math.min(1, tRaw));
      const smoothT = t * t * (3 - 2 * t);
      return {
        onRamp: true,
        ramp,
        y: ramp.yStart + (ramp.yEnd - ramp.yStart) * smoothT,
        t,
      };
    }
  }
  return { onRamp: false, ramp: null, y: null, t: 0 };
}

export function evaluateRoadElevation(blueprint, x, z, currentY = UPPER_DECK_Y, activeDeck = 'upper') {
  // Check outer transfer ramps first when vehicle steers into outer collector band (|x| > 13.0)
  if (Math.abs(x) >= ROAD_HALF_WIDTH - 0.4) {
    const rampHit = evaluateRampAt(blueprint, x, z, currentY);
    if (rampHit.onRamp) {
      return { y: rampHit.y, deck: rampHit.y > (UPPER_DECK_Y + LOWER_DECK_Y) * 0.5 ? 'upper' : 'lower', onRamp: true };
    }
  }
  const targetDeck = activeDeck === 'lower' ? 'lower' : 'upper';
  const y = targetDeck === 'upper' ? UPPER_DECK_Y : LOWER_DECK_Y;
  return { y, deck: targetDeck, onRamp: false };
}

export class SuspensionSpanArchitect {
  constructor(scene, textures, seed = 1047) {
    this.scene = scene;
    this.textures = textures;
    this.blueprint = createSpanBlueprint(seed);
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'SuspensionSpanRoot';
    scene.add(this.rootGroup);

    this.beaconMats = [];
    this.arrowBoardEmissives = [];
    this.lampLights = [];

    this.constructMaterials();
    this.constructRoadwayTruss();
    this.constructTowers();
    this.constructSuspensionCables();
    this.constructTransferRamps();
    this.constructOverheadGantries();
    this.constructWorkZones();
    this.constructTunnelLights();
  }

  constructMaterials() {
    const tex = this.textures;
    const steelColor = this.blueprint.theme.colorInt;

    this.matUpperRoad = new THREE.MeshStandardMaterial({
      map: tex.upperRoad.albedo,
      bumpMap: tex.upperRoad.bump,
      bumpScale: 0.08,
      roughnessMap: tex.upperRoad.roughness,
      roughness: 0.86,
      metalness: 0.04,
    });

    this.matLowerRoad = new THREE.MeshStandardMaterial({
      map: tex.lowerRoad.albedo,
      bumpMap: tex.lowerRoad.bump,
      bumpScale: 0.09,
      roughnessMap: tex.lowerRoad.roughness,
      roughness: 0.82,
      metalness: 0.06,
    });

    this.matSteel = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.steel.albedo,
      bumpMap: tex.steel.bump,
      bumpScale: 0.06,
      roughnessMap: tex.steel.roughness,
      roughness: 0.52,
      metalness: 0.68,
    });

    this.matDarkSteel = new THREE.MeshStandardMaterial({
      color: 0x30363e,
      bumpMap: tex.steel.bump,
      bumpScale: 0.05,
      roughness: 0.48,
      metalness: 0.78,
    });

    this.matConcrete = new THREE.MeshStandardMaterial({
      color: 0xd0d3d4,
      map: tex.concrete.albedo,
      bumpMap: tex.concrete.bump,
      bumpScale: 0.12,
      roughness: 0.88,
      metalness: 0.05,
    });

    this.matCable = new THREE.MeshStandardMaterial({
      color: 0xdbe2e9,
      map: tex.cable.albedo,
      bumpMap: tex.cable.bump,
      bumpScale: 0.1,
      roughness: 0.34,
      metalness: 0.88,
    });

    this.matSuspender = new THREE.MeshStandardMaterial({
      color: 0xbcc5ce,
      roughness: 0.36,
      metalness: 0.86,
    });

    this.matGalv = new THREE.MeshStandardMaterial({
      color: 0xa4adb7,
      roughness: 0.42,
      metalness: 0.84,
    });

    this.matHazardBarrier = new THREE.MeshStandardMaterial({
      map: tex.hazardStripe,
      roughness: 0.72,
      metalness: 0.08,
    });

    this.matCone = new THREE.MeshStandardMaterial({
      color: 0xff5a14,
      roughness: 0.44,
      metalness: 0.06,
      emissive: 0x3d1100,
      emissiveIntensity: 0.35,
    });

    this.matConeBand = new THREE.MeshStandardMaterial({
      color: 0xf7f9fb,
      roughness: 0.25,
      metalness: 0.15,
      emissive: 0x303840,
      emissiveIntensity: 0.4,
    });

    this.matEquipmentYellow = new THREE.MeshStandardMaterial({
      color: 0xeba818,
      roughness: 0.42,
      metalness: 0.35,
    });

    this.matSodiumGlow = new THREE.MeshStandardMaterial({
      color: 0xffd596,
      emissive: 0xffaa42,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });

    this.matLedGlow = new THREE.MeshStandardMaterial({
      color: 0xf3f7ff,
      emissive: 0xdcebff,
      emissiveIntensity: 2.0,
      roughness: 0.2,
    });

    this.matTowerSteelAccent = new THREE.MeshStandardMaterial({
      color: steelColor,
      bumpMap: tex.steel.bump,
      bumpScale: 0.05,
      roughness: 0.46,
      metalness: 0.72,
    });
  }

  checkTrussPortalGap(z) {
    // Keep 32m side-truss portals open where outer transfer ramps merge into Lower Deck
    for (const ramp of this.blueprint.transferRamps) {
      const lowerEndZ = ramp.yStart < ramp.yEnd ? ramp.zStart : ramp.zEnd;
      if (Math.abs(z - lowerEndZ) < 22) {
        return ramp.sideSign;
      }
    }
    return 0;
  }

  constructRoadwayTruss() {
    const { anchorZ, approachEndZ } = this.blueprint;
    const totalLen = approachEndZ * 2;
    const deckWidth = ROAD_HALF_WIDTH * 2;
    const tileRepeatLen = 44;

    // Split road slab into tiled segments so asphalt UVs stay sharp across 2.3 km
    const segLen = 80;
    const segCount = Math.ceil(totalLen / segLen);
    const upperDeckGeo = new THREE.BoxGeometry(deckWidth, 0.75, segLen);
    const lowerDeckGeo = new THREE.BoxGeometry(deckWidth, 0.85, segLen);

    // Fix UVs on tiled deck segments for crisp lane proportions
    const scaleRoadUv = (geo, repZ) => {
      const uvAttr = geo.attributes.uv;
      for (let i = 0; i < uvAttr.count; i++) {
        uvAttr.setY(i, uvAttr.getY(i) * repZ);
      }
    };
    scaleRoadUv(upperDeckGeo, segLen / tileRepeatLen);
    scaleRoadUv(lowerDeckGeo, segLen / tileRepeatLen);

    const upperInst = new THREE.InstancedMesh(upperDeckGeo, this.matUpperRoad, segCount);
    const lowerInst = new THREE.InstancedMesh(lowerDeckGeo, this.matLowerRoad, segCount);
    upperInst.receiveShadow = true;
    lowerInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < segCount; i++) {
      const zPos = -approachEndZ + segLen * (i + 0.5);
      dummy.position.set(0, UPPER_DECK_Y - 0.375, zPos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      upperInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(0, LOWER_DECK_Y - 0.425, zPos);
      dummy.updateMatrix();
      lowerInst.setMatrixAt(i, dummy.matrix);
    }
    this.rootGroup.add(upperInst, lowerInst);

    // Center Jersey medians along Upper and Lower decks (with emergency break gaps every 320 m)
    const medianSegs = [];
    for (let z = -approachEndZ + 20; z < approachEndZ - 20; z += 40) {
      const mod320 = Math.abs(z % 320);
      if (mod320 > 14) {
        medianSegs.push(z);
      }
    }
    const medianGeo = new THREE.BoxGeometry(1.15, 0.96, 39.6);
    const upperMedians = new THREE.InstancedMesh(medianGeo, this.matConcrete, medianSegs.length);
    const lowerMedians = new THREE.InstancedMesh(medianGeo, this.matConcrete, medianSegs.length);
    upperMedians.castShadow = true;
    upperMedians.receiveShadow = true;
    lowerMedians.receiveShadow = true;

    for (let i = 0; i < medianSegs.length; i++) {
      dummy.position.set(0, UPPER_DECK_Y + 0.48, medianSegs[i]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      upperMedians.setMatrixAt(i, dummy.matrix);

      dummy.position.set(0, LOWER_DECK_Y + 0.48, medianSegs[i]);
      dummy.updateMatrix();
      lowerMedians.setMatrixAt(i, dummy.matrix);
    }
    this.rootGroup.add(upperMedians, lowerMedians);

    // Outer steel W-beam guardrails (skipping ramp mouth portals so cars enter cleanly)
    const railSlices = [];
    for (let z = -approachEndZ + 10; z < approachEndZ - 10; z += 20) {
      for (const sx of [-1, 1]) {
        let upperOpen = false;
        let lowerOpen = false;
        for (const ramp of this.blueprint.transferRamps) {
          if (ramp.sideSign !== sx) continue;
          const upperZ = ramp.yStart > ramp.yEnd ? ramp.zStart : ramp.zEnd;
          const lowerZ = ramp.yStart < ramp.yEnd ? ramp.zStart : ramp.zEnd;
          if (Math.abs(z - upperZ) < 26) upperOpen = true;
          if (Math.abs(z - lowerZ) < 26) lowerOpen = true;
        }
        if (!upperOpen) railSlices.push({ x: sx * (ROAD_HALF_WIDTH + 0.25), y: UPPER_DECK_Y + 0.56, z });
        if (!lowerOpen) railSlices.push({ x: sx * (ROAD_HALF_WIDTH + 0.25), y: LOWER_DECK_Y + 0.56, z });
      }
    }
    const railGeo = new THREE.BoxGeometry(0.32, 0.95, 19.9);
    const guardInst = new THREE.InstancedMesh(railGeo, this.matGalv, railSlices.length);
    guardInst.castShadow = true;
    guardInst.receiveShadow = true;
    for (let i = 0; i < railSlices.length; i++) {
      const rs = railSlices[i];
      dummy.position.set(rs.x, rs.y, rs.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      guardInst.setMatrixAt(i, dummy.matrix);
    }
    this.rootGroup.add(guardInst);

    // Warren Stiffening Truss Superstructure across suspended zone [-anchorZ, +anchorZ]
    const bayStep = 10;
    const bayCount = Math.floor((anchorZ * 2) / bayStep);
    const chordX = ROAD_HALF_WIDTH + 1.0; // ±14.4 m
    const topChordY = UPPER_DECK_Y + 0.3;
    const botChordY = LOWER_DECK_Y - 0.65;
    const trussHeight = topChordY - botChordY;

    // Continuous top & bottom longitudinal steel box chords
    const chordGeo = new THREE.BoxGeometry(0.95, 0.95, anchorZ * 2);
    for (const sx of [-1, 1]) {
      for (const cy of [topChordY, botChordY]) {
        const chordBeam = new THREE.Mesh(chordGeo, this.matSteel);
        chordBeam.position.set(sx * chordX, cy, 0);
        chordBeam.castShadow = true;
        chordBeam.receiveShadow = true;
        this.rootGroup.add(chordBeam);
      }
    }

    // Outer cantilevered maintenance inspection catwalks (segmented to clear transfer ramps)
    const catwalkSlices = [];
    for (let z = -anchorZ + 10; z <= anchorZ - 10; z += 20) {
      let insideRamp = false;
      for (const ramp of this.blueprint.transferRamps) {
        const zLo = Math.min(ramp.zStart, ramp.zEnd) - 18;
        const zHi = Math.max(ramp.zStart, ramp.zEnd) + 18;
        if (z >= zLo && z <= zHi) insideRamp = true;
      }
      if (!insideRamp) {
        catwalkSlices.push(z);
      }
    }
    const catwalkGeo = new THREE.BoxGeometry(1.5, 0.18, 19.9);
    const catwalkInst = new THREE.InstancedMesh(catwalkGeo, this.matDarkSteel, catwalkSlices.length * 2);
    let cwIdx = 0;
    for (const cz of catwalkSlices) {
      for (const sx of [-1, 1]) {
        dummy.position.set(sx * (chordX + 1.15), UPPER_DECK_Y - 0.1, cz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        catwalkInst.setMatrixAt(cwIdx++, dummy.matrix);
      }
    }
    this.rootGroup.add(catwalkInst);

    // Transverse Upper & Lower Deck Floor Cross-Beams every 10 m
    const crossBeamGeo = new THREE.BoxGeometry((chordX + 0.4) * 2, 1.05, 0.68);
    const upperBeams = new THREE.InstancedMesh(crossBeamGeo, this.matDarkSteel, bayCount + 1);
    const lowerBeams = new THREE.InstancedMesh(crossBeamGeo, this.matDarkSteel, bayCount + 1);
    upperBeams.castShadow = true;
    upperBeams.receiveShadow = true;
    lowerBeams.castShadow = true;
    for (let i = 0; i <= bayCount; i++) {
      const z = -anchorZ + i * bayStep;
      dummy.position.set(0, UPPER_DECK_Y - 1.25, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      upperBeams.setMatrixAt(i, dummy.matrix);

      dummy.position.set(0, LOWER_DECK_Y - 1.35, z);
      dummy.updateMatrix();
      lowerBeams.setMatrixAt(i, dummy.matrix);
    }
    this.rootGroup.add(upperBeams, lowerBeams);

    // Diagonal Warren Struts + Vertical Posts along both truss sides (skipping ramp mouths!)
    const postTransforms = [];
    const diagTransforms = [];
    const diagLen = Math.hypot(bayStep, trussHeight);
    const diagTilt = Math.atan2(bayStep, trussHeight);

    for (let i = 0; i < bayCount; i++) {
      const z0 = -anchorZ + i * bayStep;
      const zMid = z0 + bayStep * 0.5;
      const portalSide = this.checkTrussPortalGap(zMid);
      const diagDir = i % 2 === 0 ? 1 : -1;

      for (const sx of [-1, 1]) {
        if (portalSide === sx) continue;
        postTransforms.push({ x: sx * chordX, y: (topChordY + botChordY) * 0.5, z: z0 });
        diagTransforms.push({
          x: sx * chordX,
          y: (topChordY + botChordY) * 0.5,
          z: zMid,
          rx: diagDir * diagTilt,
        });
      }
    }

    const postGeo = new THREE.BoxGeometry(0.68, trussHeight, 0.68);
    const postInst = new THREE.InstancedMesh(postGeo, this.matSteel, postTransforms.length);
    postInst.castShadow = true;
    for (let i = 0; i < postTransforms.length; i++) {
      const p = postTransforms[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
    }

    const diagGeo = new THREE.BoxGeometry(0.56, diagLen, 0.56);
    const diagInst = new THREE.InstancedMesh(diagGeo, this.matSteel, diagTransforms.length);
    diagInst.castShadow = true;
    for (let i = 0; i < diagTransforms.length; i++) {
      const d = diagTransforms[i];
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(d.rx, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      diagInst.setMatrixAt(i, dummy.matrix);
    }
    this.rootGroup.add(postInst, diagInst);

    // Concrete approach viaduct piers supporting decks outside anchorages (|z| > anchorZ)
    const approachPierList = [];
    for (const signZ of [-1, 1]) {
      for (let dist = 55; dist <= 200; dist += 65) {
        approachPierList.push(signZ * (anchorZ + dist));
      }
    }
    const pierColGeo = new THREE.BoxGeometry(3.2, LOWER_DECK_Y + 4.0, 3.6);
    const pierCapGeo = new THREE.BoxGeometry(27.0, 2.2, 4.0);
    const pierCols = new THREE.InstancedMesh(pierColGeo, this.matConcrete, approachPierList.length * 2);
    const pierCaps = new THREE.InstancedMesh(pierCapGeo, this.matConcrete, approachPierList.length);
    pierCols.castShadow = true;
    pierCaps.castShadow = true;

    let colIdx = 0;
    for (let i = 0; i < approachPierList.length; i++) {
      const pz = approachPierList[i];
      dummy.position.set(0, LOWER_DECK_Y - 2.1, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pierCaps.setMatrixAt(i, dummy.matrix);

      for (const sx of [-9.5, 9.5]) {
        dummy.position.set(sx, (LOWER_DECK_Y - 4.0) * 0.5, pz);
        dummy.updateMatrix();
        pierCols.setMatrixAt(colIdx++, dummy.matrix);
      }
    }
    this.rootGroup.add(pierCols, pierCaps);

    // Upper-Deck arched twin-arm streetlamp standards every 60 m
    const poleZList = [];
    for (let z = -approachEndZ + 50; z <= approachEndZ - 50; z += 60) {
      poleZList.push(z);
    }
    const poleMastGeo = new THREE.CylinderGeometry(0.14, 0.24, 9.5, 8);
    const poleArmGeo = new THREE.BoxGeometry(2.6, 0.16, 0.16);
    const poleLampGeo = new THREE.BoxGeometry(1.1, 0.18, 0.42);
    const poleMasts = new THREE.InstancedMesh(poleMastGeo, this.matGalv, poleZList.length * 2);
    const poleArms = new THREE.InstancedMesh(poleArmGeo, this.matGalv, poleZList.length * 2);
    const poleLamps = new THREE.InstancedMesh(poleLampGeo, this.matLedGlow, poleZList.length * 2);
    let pIdx = 0;
    for (const pz of poleZList) {
      for (const sx of [-1, 1]) {
        dummy.position.set(sx * (ROAD_HALF_WIDTH + 0.65), UPPER_DECK_Y + 4.75, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleMasts.setMatrixAt(pIdx, dummy.matrix);

        dummy.position.set(sx * (ROAD_HALF_WIDTH - 0.55), UPPER_DECK_Y + 9.45, pz);
        dummy.rotation.set(0, 0, sx * 0.12);
        dummy.updateMatrix();
        poleArms.setMatrixAt(pIdx, dummy.matrix);

        dummy.position.set(sx * (ROAD_HALF_WIDTH - 1.75), UPPER_DECK_Y + 9.25, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        poleLamps.setMatrixAt(pIdx, dummy.matrix);
        pIdx++;
      }
    }
    this.rootGroup.add(poleMasts, poleArms, poleLamps);
  }

  constructTowers() {
    const { mainHalfSpan, anchorZ, towerTopY, cableHalfX, anchorSaddleY } = this.blueprint;

    // Build two monumental Art-Deco H-Frame Suspension Towers at z = ±mainHalfSpan
    for (const tz of [-mainHalfSpan, mainHalfSpan]) {
      const towerGroup = new THREE.Group();
      towerGroup.position.set(0, 0, tz);

      // Stepped Marine Concrete Caisson Pier & Timber/Rubber Ship-Impact Fender Ring
      const caissonPier = new THREE.Mesh(new THREE.BoxGeometry(56, 16, 22), this.matConcrete);
      caissonPier.position.set(0, 4, 0);
      caissonPier.castShadow = true;
      caissonPier.receiveShadow = true;
      towerGroup.add(caissonPier);

      const pierPedestal = new THREE.Mesh(new THREE.BoxGeometry(48, 12, 16), this.matConcrete);
      pierPedestal.position.set(0, 15, 0);
      pierPedestal.castShadow = true;
      pierPedestal.receiveShadow = true;
      towerGroup.add(pierPedestal);

      // Dark marine rubber fender bumper skirt around waterline
      const fender = new THREE.Mesh(new THREE.BoxGeometry(57.4, 3.2, 23.4), this.matDarkSteel);
      fender.position.set(0, 1.5, 0);
      towerGroup.add(fender);

      // Two main tapered cellular steel tower legs (x = ±cableHalfX)
      const legCenterX = cableHalfX + 1.0; // ±16.2 m outside roadway trusses cleanly!
      const tierCount = 6;
      const legBottom = 18.0;
      const legSpanY = towerTopY - legBottom;
      const tierH = legSpanY / tierCount;

      for (const sx of [-1, 1]) {
        for (let t = 0; t < tierCount; t++) {
          const frac = t / (tierCount - 1);
          const wX = 6.2 - frac * 1.9;
          const wZ = 8.4 - frac * 2.8;
          const tierGeo = new THREE.BoxGeometry(wX, tierH + 0.2, wZ);
          const tierBody = new THREE.Mesh(tierGeo, this.matSteel);
          tierBody.position.set(sx * legCenterX, legBottom + (t + 0.5) * tierH, 0);
          tierBody.castShadow = true;
          tierBody.receiveShadow = true;
          towerGroup.add(tierBody);

          // Recessed steel architectural flange ribs & stiffener collars
          const collar = new THREE.Mesh(
            new THREE.BoxGeometry(wX + 0.75, 1.4, wZ + 0.75),
            this.matTowerSteelAccent
          );
          collar.position.set(sx * legCenterX, legBottom + (t + 1) * tierH, 0);
          collar.castShadow = true;
          towerGroup.add(collar);
        }

        // Heavy cast-steel main cable saddle atop tower leg
        const saddleBlock = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.2, 7.6), this.matDarkSteel);
        saddleBlock.position.set(sx * cableHalfX, towerTopY + 0.8, 0);
        saddleBlock.castShadow = true;
        towerGroup.add(saddleBlock);

        // Pulsing FAA red aircraft warning strobe spire on tower pinnacle
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 6.0, 8), this.matGalv);
        spire.position.set(sx * legCenterX, towerTopY + 5.0, 0);
        towerGroup.add(spire);

        const beaconMat = new THREE.MeshStandardMaterial({
          color: 0xff2818,
          emissive: 0xff2412,
          emissiveIntensity: 3.2,
          roughness: 0.2,
        });
        this.beaconMats.push(beaconMat);
        const beaconBulb = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 10), beaconMat);
        beaconBulb.position.set(sx * legCenterX, towerTopY + 8.3, 0);
        towerGroup.add(beaconBulb);
      }

      // 5 Monumental Horizontal Tower Portal Cross-Struts (above/below decks + upper portals)
      const portalElevations = [
        { y: 26.0, h: 6.0, zThick: 5.8, braced: false },
        { y: LOWER_DECK_Y - 2.4, h: 3.2, zThick: 4.8, braced: false },
        { y: UPPER_DECK_Y + 14.5, h: 8.5, zThick: 5.2, braced: true }, // Tall portal clearing Upper Deck!
        { y: (UPPER_DECK_Y + 20 + towerTopY) * 0.56, h: 10.5, zThick: 4.6, braced: true },
        { y: towerTopY - 8.0, h: 9.5, zThick: 4.4, braced: true },
      ];

      for (const pt of portalElevations) {
        const beamW = legCenterX * 2 - 4.0;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(beamW, pt.h, pt.zThick), this.matSteel);
        beam.position.set(0, pt.y, 0);
        beam.castShadow = true;
        beam.receiveShadow = true;
        towerGroup.add(beam);

        if (pt.braced) {
          // Art-Deco diagonal portal knee-braces framing the roadway window
          for (const sx of [-1, 1]) {
            const brace = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.8, pt.zThick * 0.7), this.matSteel);
            brace.position.set(sx * (legCenterX - 5.2), pt.y - pt.h * 0.65, 0);
            brace.rotation.z = sx * 0.68;
            brace.castShadow = true;
            towerGroup.add(brace);
          }
        }
      }

      // Marine navigation lamps at pier corners (red port / green starboard)
      for (const sx of [-1, 1]) {
        const navColor = sx < 0 ? 0xff2820 : 0x1ee86a;
        const navSphere = new THREE.Mesh(
          new THREE.SphereGeometry(0.65, 8, 8),
          new THREE.MeshStandardMaterial({ color: navColor, emissive: navColor, emissiveIntensity: 3.0 })
        );
        navSphere.position.set(sx * 27.0, 9.5, tz > 0 ? 11.2 : -11.2);
        towerGroup.add(navSphere);
      }

      this.rootGroup.add(towerGroup);
    }

    // Two Massive Concrete Cable Anchorages at z = ±anchorZ
    for (const signZ of [-1, 1]) {
      const az = signZ * anchorZ;
      const anchGroup = new THREE.Group();
      anchGroup.position.set(0, 0, az);

      // Twin monumental concrete anchorage monoliths flanking the roadway without blocking traffic!
      for (const sx of [-1, 1]) {
        const flankBlock = new THREE.Mesh(new THREE.BoxGeometry(11.5, 42, 62), this.matConcrete);
        flankBlock.position.set(sx * (ROAD_HALF_WIDTH + 6.4), 19, signZ * 20);
        flankBlock.castShadow = true;
        flankBlock.receiveShadow = true;
        anchGroup.add(flankBlock);

        // Sloped concrete cable-splay hood diving downward from anchor saddle
        const splayHood = new THREE.Mesh(new THREE.BoxGeometry(6.8, 12, 34), this.matConcrete);
        splayHood.position.set(sx * cableHalfX, anchorSaddleY - 4.0, signZ * 14);
        splayHood.rotation.x = signZ * 0.34;
        splayHood.castShadow = true;
        anchGroup.add(splayHood);
      }

      // Lower concrete foundation apron spanning beneath the approaches
      const pierApron = new THREE.Mesh(new THREE.BoxGeometry(48, LOWER_DECK_Y - 2.0, 58), this.matConcrete);
      pierApron.position.set(0, (LOWER_DECK_Y - 2.0) * 0.5, signZ * 18);
      pierApron.receiveShadow = true;
      anchGroup.add(pierApron);

      this.rootGroup.add(anchGroup);
    }
  }

  constructSuspensionCables() {
    const { anchorZ, cableHalfX } = this.blueprint;
    const zSampleCount = 190;
    const startZ = -(anchorZ + 28);
    const endZ = anchorZ + 28;

    // 1) Twin Parabolic Main Braided Cables (x = ±cableHalfX)
    for (const sx of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= zSampleCount; i++) {
        const u = i / zSampleCount;
        const z = startZ + (endZ - startZ) * u;
        pts.push(new THREE.Vector3(sx * cableHalfX, evaluateMainCableY(this.blueprint, z), z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const cableGeo = new THREE.TubeGeometry(curve, 180, 0.58, 12, false);
      const cableTube = new THREE.Mesh(cableGeo, this.matCable);
      cableTube.castShadow = true;
      this.rootGroup.add(cableTube);
    }

    // 2) Instanced Cast-Steel Cable Bands & Twin Vertical Wire-Rope Suspenders every 20 m
    const hangerStations = [];
    for (let z = -anchorZ + 20; z <= anchorZ - 20; z += 20) {
      if (Math.abs(Math.abs(z) - this.blueprint.mainHalfSpan) < 12) continue;
      const cy = evaluateMainCableY(this.blueprint, z);
      const slope = evaluateMainCableSlope(this.blueprint, z);
      hangerStations.push({ z, cy, slope });
    }

    const bandGeo = new THREE.CylinderGeometry(0.76, 0.76, 1.45, 12);
    const bandInst = new THREE.InstancedMesh(bandGeo, this.matDarkSteel, hangerStations.length * 2);
    const ropeGeo = new THREE.CylinderGeometry(0.085, 0.085, 1.0, 6);
    const ropeInst = new THREE.InstancedMesh(ropeGeo, this.matSuspender, hangerStations.length * 4);
    bandInst.castShadow = true;
    ropeInst.castShadow = true;

    const dummy = new THREE.Object3D();
    let bandIdx = 0;
    let ropeIdx = 0;
    const chordAttachY = UPPER_DECK_Y + 0.35;

    for (const st of hangerStations) {
      const cableTiltX = Math.PI * 0.5 - Math.atan(st.slope);
      const dropHeight = Math.max(1.0, st.cy - chordAttachY);
      const midY = (st.cy + chordAttachY) * 0.5;

      for (const sx of [-1, 1]) {
        dummy.position.set(sx * cableHalfX, st.cy, st.z);
        dummy.rotation.set(cableTiltX, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bandInst.setMatrixAt(bandIdx++, dummy.matrix);

        // Twin wire-rope hangers dropping from each cable band down to deck truss chord
        for (const rz of [-0.36, 0.36]) {
          dummy.position.set(sx * (cableHalfX - 0.15), midY, st.z + rz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, dropHeight, 1);
          dummy.updateMatrix();
          ropeInst.setMatrixAt(ropeIdx++, dummy.matrix);
        }
      }
    }
    this.rootGroup.add(bandInst, ropeInst);
  }

  constructTransferRamps() {
    // Physical outer cantilevered viaduct slip-ramps smoothly linking Upper (46.0m) <-> Lower (36.2m)
    const dummy = new THREE.Object3D();
    for (const ramp of this.blueprint.transferRamps) {
      const slices = 18;
      const zDiff = ramp.zEnd - ramp.zStart;
      const segLen = Math.abs(zDiff) / slices;
      const rampWidth = Math.abs(ramp.xOuter - ramp.xInner);
      const deckGeo = new THREE.BoxGeometry(rampWidth, 0.65, segLen + 0.4);
      const railGeo = new THREE.BoxGeometry(0.28, 1.05, segLen + 0.4);
      const girderGeo = new THREE.BoxGeometry(0.55, 1.25, segLen + 0.4);

      for (let i = 0; i < slices; i++) {
        const t0 = i / slices;
        const t1 = (i + 1) / slices;
        const s0 = t0 * t0 * (3 - 2 * t0);
        const s1 = t1 * t1 * (3 - 2 * t1);
        const y0 = ramp.yStart + (ramp.yEnd - ramp.yStart) * s0;
        const y1 = ramp.yStart + (ramp.yEnd - ramp.yStart) * s1;
        const z0 = ramp.zStart + zDiff * t0;
        const z1 = ramp.zStart + zDiff * t1;
        const yMid = (y0 + y1) * 0.5;
        const zMid = (z0 + z1) * 0.5;
        const pitch = Math.atan2(y1 - y0, z1 - z0);

        const slab = new THREE.Mesh(deckGeo, this.matUpperRoad);
        slab.position.set(ramp.xCenter, yMid - 0.32, zMid);
        slab.rotation.x = -pitch;
        slab.castShadow = true;
        slab.receiveShadow = true;
        this.rootGroup.add(slab);

        const outerWall = new THREE.Mesh(railGeo, this.matSteel);
        outerWall.position.set(ramp.sideSign > 0 ? ramp.xOuter - 0.14 : ramp.xInner + 0.14, yMid + 0.52, zMid);
        outerWall.rotation.x = -pitch;
        outerWall.castShadow = true;
        this.rootGroup.add(outerWall);

        const supportBeam = new THREE.Mesh(girderGeo, this.matDarkSteel);
        supportBeam.position.set(ramp.xCenter, yMid - 1.15, zMid);
        supportBeam.rotation.x = -pitch;
        this.rootGroup.add(supportBeam);

        // Steel cantilever bracket strut linking ramp back to main stiffening truss every 3 slices
        if (i % 3 === 1) {
          const bracket = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.55, 0.55), this.matDarkSteel);
          bracket.position.set(ramp.sideSign * (ROAD_HALF_WIDTH + 3.4), yMid - 2.1, zMid);
          bracket.rotation.z = ramp.sideSign * 0.24;
          this.rootGroup.add(bracket);
        }

        // Amber glowing guide delineator markers on outer ramp rail every 2 slices
        if (i % 2 === 0) {
          dummy.position.set(ramp.sideSign > 0 ? ramp.xOuter - 0.35 : ramp.xInner + 0.35, yMid + 0.9, zMid);
          const marker = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.55), this.matSodiumGlow);
          marker.position.copy(dummy.position);
          this.rootGroup.add(marker);
        }
      }

      // Level gore merge asphalt aprons at both ends of each transfer ramp
      const dirStep = zDiff > 0 ? 1 : -1;
      for (const endSpec of [
        { zEnd: ramp.zStart - dirStep * 13, yEnd: ramp.yStart },
        { zEnd: ramp.zEnd + dirStep * 13, yEnd: ramp.yEnd },
      ]) {
        const apron = new THREE.Mesh(new THREE.BoxGeometry(rampWidth, 0.65, 26), this.matUpperRoad);
        apron.position.set(ramp.xCenter, endSpec.yEnd - 0.32, endSpec.zEnd);
        apron.receiveShadow = true;
        this.rootGroup.add(apron);
      }
    }
  }

  constructOverheadGantries() {
    const { mainHalfSpan, anchorZ } = this.blueprint;
    const gantrySpecs = [
      { z: anchorZ - 45, tex: this.textures.signUpper, xOff: 6.2 },
      { z: anchorZ - 110, tex: this.textures.signLower, xOff: 9.4 },
      { z: mainHalfSpan * 0.45, tex: this.textures.signWork, xOff: 5.5 },
      { z: -mainHalfSpan * 0.35, tex: this.textures.signUpper, xOff: 0.0 },
      { z: -(mainHalfSpan + 60), tex: this.textures.signLower, xOff: -6.2 },
    ];

    const colGeo = new THREE.BoxGeometry(0.65, 9.2, 0.65);
    const trussCrossGeo = new THREE.BoxGeometry(ROAD_HALF_WIDTH * 2 + 1.8, 1.3, 0.9);
    const signGeo = new THREE.PlaneGeometry(8.6, 3.2);

    for (const gs of gantrySpecs) {
      const gGroup = new THREE.Group();
      gGroup.position.set(0, UPPER_DECK_Y, gs.z);

      for (const sx of [-1, 1]) {
        const col = new THREE.Mesh(colGeo, this.matGalv);
        col.position.set(sx * (ROAD_HALF_WIDTH + 0.65), 4.6, 0);
        col.castShadow = true;
        gGroup.add(col);
      }

      const spanBar = new THREE.Mesh(trussCrossGeo, this.matGalv);
      spanBar.position.set(0, 8.8, 0);
      spanBar.castShadow = true;
      gGroup.add(spanBar);

      const signMat = new THREE.MeshStandardMaterial({
        map: gs.tex,
        roughness: 0.35,
        metalness: 0.1,
        emissive: 0xffffff,
        emissiveMap: gs.tex,
        emissiveIntensity: 0.25,
      });
      const signFront = new THREE.Mesh(signGeo, signMat);
      signFront.position.set(gs.xOff, 8.6, 0.55);
      const signBack = new THREE.Mesh(signGeo, signMat);
      signBack.position.set(gs.xOff, 8.6, -0.55);
      signBack.rotation.y = Math.PI;
      gGroup.add(signFront, signBack);

      this.rootGroup.add(gGroup);
    }
  }

  constructWorkZones() {
    // Build randomly seeded construction closures across both Upper and Lower decks
    const coneList = [];
    const barrierList = [];
    const plateList = [];

    const coneBodyGeo = new THREE.CylinderGeometry(0.08, 0.24, 0.78, 10);
    const coneCollarGeo = new THREE.CylinderGeometry(0.11, 0.17, 0.22, 10);
    const barrierGeo = new THREE.BoxGeometry(0.68, 0.92, 4.2);
    const plateGeo = new THREE.BoxGeometry(3.8, 0.06, 5.2);

    for (const wz of this.blueprint.workZones) {
      const deckY = wz.deck === 'upper' ? UPPER_DECK_Y : LOWER_DECK_Y;
      const laneEdgeLeft = wz.xCenter - wz.xHalf;
      const laneEdgeRight = wz.xCenter + wz.xHalf;
      const barrierX = wz.xCenter < 0 ? laneEdgeRight : laneEdgeLeft;

      // Tapered cone approach line (leads cars cleanly out of closed lane!)
      const approachStartZ = wz.dirZ < 0 ? wz.zMax + 34 : wz.zMin - 34;
      const taperEndZ = wz.dirZ < 0 ? wz.zMax : wz.zMin;
      const startConeX = wz.xCenter > 0 ? laneEdgeRight : laneEdgeLeft;
      const endConeX = barrierX;

      for (let step = 0; step <= 8; step++) {
        const f = step / 8;
        coneList.push({
          x: startConeX + (endConeX - startConeX) * f,
          y: deckY,
          z: approachStartZ + (taperEndZ - approachStartZ) * f,
        });
      }

      // Striped concrete Jersey barriers enclosing the repair trench
      for (let bz = wz.zMin + 2.4; bz <= wz.zMax - 2.4; bz += 4.6) {
        barrierList.push({ x: barrierX, y: deckY + 0.46, z: bz });
        if (Math.round(bz) % 9 === 0) {
          coneList.push({ x: barrierX + (wz.xCenter > 0 ? -0.45 : 0.45), y: deckY, z: bz });
        }
      }

      // Steel road plates bolted over exposed deck expansion repairs
      for (let pz = wz.zMin + 10; pz <= wz.zMax - 10; pz += 18) {
        plateList.push({ x: wz.xCenter, y: deckY + 0.03, z: pz });
      }

      // Flashing Amber Arrow-Board Trailer positioned at start of work closure
      const trailerZ = wz.dirZ < 0 ? wz.zMax - 3.5 : wz.zMin + 3.5;
      const trailerGroup = new THREE.Group();
      trailerGroup.position.set(wz.xCenter, deckY, trailerZ);
      if (wz.dirZ > 0) trailerGroup.rotation.y = Math.PI;

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.55, 3.2), this.matDarkSteel);
      chassis.position.set(0, 0.65, 0);
      chassis.castShadow = true;
      trailerGroup.add(chassis);

      const boardTex = wz.mergeArrowLeft ? this.textures.arrowLeft : this.textures.arrowRight;
      const arrowMat = new THREE.MeshStandardMaterial({
        map: boardTex,
        emissiveMap: boardTex,
        emissive: 0xffa624,
        emissiveIntensity: 2.3,
        roughness: 0.3,
      });
      this.arrowBoardEmissives.push(arrowMat);
      const boardFace = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.35, 0.16), arrowMat);
      boardFace.position.set(0, 2.25, 0.35);
      boardFace.castShadow = true;
      trailerGroup.add(boardFace);
      this.rootGroup.add(trailerGroup);

      // Stacked pipe bundle + compact yellow work excavator/roller inside barrier
      const pipeBundle = new THREE.Group();
      pipeBundle.position.set(wz.xCenter + (wz.xCenter > 0 ? 0.5 : -0.5), deckY, wz.zCenter - 8);
      for (let py = 0; py < 2; py++) {
        for (let px = 0; px < 3; px++) {
          const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 9.0, 10), this.matGalv);
          pipe.rotation.x = Math.PI * 0.5;
          pipe.position.set((px - 1) * 0.48, 0.24 + py * 0.4, 0);
          pipe.castShadow = true;
          pipeBundle.add(pipe);
        }
      }
      this.rootGroup.add(pipeBundle);

      if (wz.excavatorPresent) {
        const machine = new THREE.Group();
        machine.position.set(wz.xCenter, deckY, wz.zCenter + 8);
        const tracks = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.65, 3.3), this.matDarkSteel);
        tracks.position.set(0, 0.325, 0);
        const cab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.7, 2.2), this.matEquipmentYellow);
        cab.position.set(0, 1.45, -0.2);
        cab.castShadow = true;
        const boom = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.6, 0.45), this.matEquipmentYellow);
        boom.position.set(0, 2.1, 1.4);
        boom.rotation.x = -0.62;
        boom.castShadow = true;
        machine.add(tracks, cab, boom);
        this.rootGroup.add(machine);
      }

      if (wz.rollerPresent) {
        const roller = new THREE.Group();
        roller.position.set(wz.xCenter, deckY, wz.zCenter - 22);
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 1.9, 14), this.matGalv);
        drum.rotation.z = Math.PI * 0.5;
        drum.position.set(0, 0.68, 1.15);
        drum.castShadow = true;
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.1, 2.3), this.matEquipmentYellow);
        body.position.set(0, 1.05, -0.55);
        body.castShadow = true;
        roller.add(drum, body);
        this.rootGroup.add(roller);
      }
    }

    if (coneList.length > 0) {
      const cones = new THREE.InstancedMesh(coneBodyGeo, this.matCone, coneList.length);
      const bands = new THREE.InstancedMesh(coneCollarGeo, this.matConeBand, coneList.length);
      cones.castShadow = true;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < coneList.length; i++) {
        const c = coneList[i];
        dummy.position.set(c.x, c.y + 0.39, c.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cones.setMatrixAt(i, dummy.matrix);

        dummy.position.set(c.x, c.y + 0.47, c.z);
        dummy.updateMatrix();
        bands.setMatrixAt(i, dummy.matrix);
      }
      this.rootGroup.add(cones, bands);
    }

    if (barrierList.length > 0) {
      const barriers = new THREE.InstancedMesh(barrierGeo, this.matHazardBarrier, barrierList.length);
      barriers.castShadow = true;
      barriers.receiveShadow = true;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < barrierList.length; i++) {
        const b = barrierList[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        barriers.setMatrixAt(i, dummy.matrix);
      }
      this.rootGroup.add(barriers);
    }

    if (plateList.length > 0) {
      const plates = new THREE.InstancedMesh(plateGeo, this.matDarkSteel, plateList.length);
      plates.receiveShadow = true;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < plateList.length; i++) {
        const p = plateList[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        plates.setMatrixAt(i, dummy.matrix);
      }
      this.rootGroup.add(plates);
    }
  }

  constructTunnelLights() {
    // Emissive warm sodium luminaire strips under Upper Deck cross-girders illuminating Lower Deck
    const { anchorZ } = this.blueprint;
    const zList = [];
    for (let z = -anchorZ + 30; z <= anchorZ - 30; z += 40) {
      zList.push(z);
    }
    const fixtureGeo = new THREE.BoxGeometry(1.4, 0.22, 0.55);
    const fixtures = new THREE.InstancedMesh(fixtureGeo, this.matSodiumGlow, zList.length * 2);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const z of zList) {
      for (const lx of [-6.5, 6.5]) {
        dummy.position.set(lx, UPPER_DECK_Y - 1.85, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fixtures.setMatrixAt(idx++, dummy.matrix);
      }
    }
    this.rootGroup.add(fixtures);

    // 4 leaping warm PointLights inside Lower Deck so truss steel gleams cleanly around the viewer
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xffb45c, 85.0, 110, 1.5);
      pl.position.set(0, UPPER_DECK_Y - 2.6, -150 + i * 100);
      this.rootGroup.add(pl);
      this.lampLights.push(pl);
    }
  }

  updateAtmosphereDynamics(time, focusZ) {
    // Pulse tower aircraft warning beacons & construction arrow boards
    const beaconWave = 0.6 + 2.8 * Math.pow(0.5 + 0.5 * Math.sin(time * 3.1), 4.0);
    for (const bm of this.beaconMats) {
      bm.emissiveIntensity = beaconWave;
    }
    const arrowPulse = 1.1 + 1.4 * (0.5 + 0.5 * Math.sin(time * 5.2));
    for (const am of this.arrowBoardEmissives) {
      am.emissiveIntensity = arrowPulse;
    }

    // Leapfrog Lower-Deck tunnel lights centered around viewer longitudinal position
    const anchorGrid = Math.round(focusZ / 60) * 60;
    for (let i = 0; i < this.lampLights.length; i++) {
      const lz = anchorGrid + (i - 1.5) * 60;
      this.lampLights[i].position.set(0, UPPER_DECK_Y - 2.6, lz);
    }
  }

  dispose() {
    this.scene.remove(this.rootGroup);
  }
}
