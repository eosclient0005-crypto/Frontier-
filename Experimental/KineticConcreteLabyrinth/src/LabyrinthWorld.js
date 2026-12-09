// LabyrinthWorld.js — builds and updates the 3D brutalist concrete geometry,
// ramps, tunnels, entrances, exits, moving doors, shifting walls, -><- crushers,
// and concrete spark/debris particles.

import * as THREE from 'three';
import { buildConcreteTextureSuite } from './ConcreteTextures.js';
import {
  CELL_SIZE,
  CORRIDOR_WIDTH,
  SLAB_THICKNESS,
  TUNNEL_CLEAR_HEIGHT,
  sectorCenter,
} from './MazeGenerator.js';

function makeScaledBoxGeometry(w, h, d, tileSize = 6.0) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const norm = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    let uScale = w / tileSize;
    let vScale = h / tileSize;
    if (nx > 0.5) {
      uScale = d / tileSize;
      vScale = h / tileSize;
    } else if (ny > 0.5) {
      uScale = w / tileSize;
      vScale = d / tileSize;
    }
    uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
  }
  uv.needsUpdate = true;
  return geo;
}

function makeRampPrismGeometry(minX, maxX, minZ, maxZ, ha, hb, axis) {
  const baseY = -1.5;
  const yX0Z0 = axis === 'x' ? ha : ha;
  const yX1Z0 = axis === 'x' ? hb : ha;
  const yX0Z1 = axis === 'x' ? ha : hb;
  const yX1Z1 = axis === 'x' ? hb : hb;

  // Define 8 corners of the sloped ramp monolith
  const pts = [
    [minX, baseY, minZ], // 0: bottom NW
    [maxX, baseY, minZ], // 1: bottom NE
    [maxX, baseY, maxZ], // 2: bottom SE
    [minX, baseY, maxZ], // 3: bottom SW
    [minX, yX0Z0, minZ], // 4: top NW
    [maxX, yX1Z0, minZ], // 5: top NE
    [maxX, yX1Z1, maxZ], // 6: top SE
    [minX, yX0Z1, maxZ], // 7: top SW
  ];

  const positions = [];
  const uvs = [];
  const flipDir = hb < ha; // orient arrow chevrons toward uphill direction

  const pushQuad = (a, b, c, d, uvCoords) => {
    const pA = pts[a], pB = pts[b], pC = pts[c], pD = pts[d];
    positions.push(...pA, ...pB, ...pC, ...pA, ...pC, ...pD);
    uvs.push(
      ...uvCoords[0], ...uvCoords[1], ...uvCoords[2],
      ...uvCoords[0], ...uvCoords[2], ...uvCoords[3],
    );
  };

  // Top sloped deck (outward normal +Y)
  if (axis === 'z') {
    const v0 = flipDir ? 1 : 0;
    const v1 = flipDir ? 0 : 1;
    pushQuad(4, 7, 6, 5, [[0, v1], [0, v0], [1, v0], [1, v1]]);
  } else {
    const u0 = flipDir ? 1 : 0;
    const u1 = flipDir ? 0 : 1;
    pushQuad(4, 7, 6, 5, [[0, u0], [1, u0], [1, u1], [0, u1]]);
  }
  // 4 vertical side faces
  pushQuad(0, 4, 5, 1, [[0, 0], [0, 1], [1, 1], [1, 0]]);
  pushQuad(1, 5, 6, 2, [[0, 0], [0, 1], [1, 1], [1, 0]]);
  pushQuad(2, 6, 7, 3, [[0, 0], [0, 1], [1, 1], [1, 0]]);
  pushQuad(3, 7, 4, 0, [[0, 0], [0, 1], [1, 1], [1, 0]]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export class LabyrinthWorld {
  constructor(scene) {
    this.scene = scene;
    this.textures = buildConcreteTextureSuite();

    this.materials = {
      wall: new THREE.MeshStandardMaterial({
        map: this.textures.wallMap,
        bumpMap: this.textures.wallBump,
        bumpScale: 0.045,
        roughness: 0.88,
        metalness: 0.05,
        color: 0xd0d4d8,
      }),
      deck: new THREE.MeshStandardMaterial({
        map: this.textures.deckMap,
        bumpMap: this.textures.deckBump,
        bumpScale: 0.03,
        roughness: 0.84,
        metalness: 0.06,
        color: 0xc2c7cc,
      }),
      ramp: new THREE.MeshStandardMaterial({
        map: this.textures.rampMap,
        bumpMap: this.textures.deckBump,
        bumpScale: 0.04,
        roughness: 0.82,
        metalness: 0.06,
        color: 0xd4d8dc,
      }),
      steel: new THREE.MeshStandardMaterial({
        color: 0x2c3035,
        roughness: 0.45,
        metalness: 0.78,
      }),
      hazard: new THREE.MeshStandardMaterial({
        map: this.textures.hazardMap,
        roughness: 0.62,
        metalness: 0.25,
      }),
      crusherFace: new THREE.MeshStandardMaterial({
        map: this.textures.wallMap,
        bumpMap: this.textures.wallBump,
        bumpScale: 0.06,
        color: 0x9aa0a6,
        roughness: 0.78,
        metalness: 0.22,
      }),
    };

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);
    this.hazardVisuals = [];
    this.exitBeacons = [];
    this.sparks = createSparkPool(scene);
  }

  build(maze) {
    // Clear previous iteration cleanly
    while (this.rootGroup.children.length > 0) {
      const child = this.rootGroup.children.pop();
      this.rootGroup.remove(child);
      if (child.geometry) child.geometry.dispose();
    }
    this.hazardVisuals.length = 0;
    this.exitBeacons.length = 0;

    // 1) Surrounding sub-grade concrete slab foundation
    const outerSpan = maze.gridN * CELL_SIZE + 140;
    const baseGeo = new THREE.PlaneGeometry(outerSpan, outerSpan);
    baseGeo.rotateX(-Math.PI / 2);
    const baseFloor = new THREE.Mesh(
      baseGeo,
      new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.96 }),
    );
    baseFloor.position.y = -1.55;
    baseFloor.receiveShadow = true;
    this.rootGroup.add(baseFloor);

    // 2) Drivable surface slabs & solid sloped ramp monoliths
    for (const s of maze.surfaces) {
      const w = s.maxX - s.minX;
      const d = s.maxZ - s.minZ;
      const cx = (s.minX + s.maxX) * 0.5;
      const cz = (s.minZ + s.maxZ) * 0.5;

      if (s.isRamp) {
        const rampGeo = makeRampPrismGeometry(s.minX, s.maxX, s.minZ, s.maxZ, s.ha, s.hb, s.axis);
        const rampMesh = new THREE.Mesh(rampGeo, this.materials.ramp);
        rampMesh.castShadow = true;
        rampMesh.receiveShadow = true;
        this.rootGroup.add(rampMesh);
      } else {
        const h = s.ha + 1.5;
        const deckGeo = makeScaledBoxGeometry(w, h, d, 8.0);
        const mesh = new THREE.Mesh(deckGeo, this.materials.deck);
        mesh.position.set(cx, s.ha - h * 0.5, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.rootGroup.add(mesh);
      }
    }

    // 3) Static concrete walls, corner towers & overpass parapets
    for (const b of maze.wallBoxes) {
      const w = b.maxX - b.minX;
      const h = b.maxY ? b.maxY - b.yMin : b.yMax - b.yMin;
      const d = b.maxZ - b.minZ;
      if (w <= 0.05 || h <= 0.05 || d <= 0.05) continue;
      const geo = makeScaledBoxGeometry(w, h, d, 6.0);
      const wall = new THREE.Mesh(geo, b.isParapet ? this.materials.crusherFace : this.materials.wall);
      wall.position.set((b.minX + b.maxX) * 0.5, b.yMin + h * 0.5, (b.minZ + b.maxZ) * 0.5);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.rootGroup.add(wall);
    }

    // 4) Enclosed concrete tunnels (both flat & sloped) + warm sodium interior strip fixtures
    const stripLightMat = new THREE.MeshBasicMaterial({ color: 0xffb35c });
    for (const t of maze.tunnels) {
      if (t.isUnderpass) continue; // Overpass slab already covers underpass ceiling cleanly!
      const w = t.maxX - t.minX;
      const d = t.maxZ - t.minZ;
      const cx = (t.minX + t.maxX) * 0.5;
      const cz = (t.minZ + t.maxZ) * 0.5;
      const ceilA = t.ha + TUNNEL_CLEAR_HEIGHT;
      const ceilB = (t.hb ?? t.ha) + TUNNEL_CLEAR_HEIGHT;
      const midCeil = (ceilA + ceilB) * 0.5;
      const spanLen = t.axis === 'x' ? w : d;
      const angle = t.isRamp ? Math.atan2(ceilB - ceilA, spanLen) : 0;
      const lengthAlongSlope = Math.hypot(spanLen, ceilB - ceilA);

      const roofGroup = new THREE.Group();
      roofGroup.position.set(cx, midCeil + SLAB_THICKNESS * 0.5, cz);
      if (t.axis === 'x') roofGroup.rotation.z = angle;
      else roofGroup.rotation.x = -angle;

      const roofSlab = new THREE.Mesh(
        makeScaledBoxGeometry(
          t.axis === 'x' ? lengthAlongSlope + 0.35 : w + 0.8,
          SLAB_THICKNESS,
          t.axis === 'z' ? lengthAlongSlope + 0.35 : d + 0.8,
          6.0,
        ),
        this.materials.wall,
      );
      roofSlab.castShadow = true;
      roofSlab.receiveShadow = true;
      roofGroup.add(roofSlab);

      // Ribbed concrete ceiling beams + warm sodium glow bars inside tunnel roof
      for (const ribOffset of [-3.6, 0, 3.6]) {
        const rib = new THREE.Mesh(
          new THREE.BoxGeometry(
            t.axis === 'x' ? 0.55 : w - 0.6,
            0.35,
            t.axis === 'z' ? 0.55 : d - 0.6,
          ),
          this.materials.steel,
        );
        if (t.axis === 'x') rib.position.set(ribOffset, -SLAB_THICKNESS * 0.5 - 0.16, 0);
        else rib.position.set(0, -SLAB_THICKNESS * 0.5 - 0.16, ribOffset);
        roofGroup.add(rib);
      }
      const glowBar = new THREE.Mesh(
        new THREE.BoxGeometry(t.axis === 'x' ? 5.5 : 0.45, 0.1, t.axis === 'z' ? 5.5 : 0.45),
        stripLightMat,
      );
      glowBar.position.set(0, -SLAB_THICKNESS * 0.5 - 0.06, 0);
      roofGroup.add(glowBar);

      this.rootGroup.add(roofGroup);
    }

    // 5) Entrances (amber blast gates) & Exits (emerald extraction portals + beacon shafts)
    const entMat = new THREE.MeshBasicMaterial({ color: 0x45b8ff });
    for (const ent of maze.entrances) {
      const c = sectorCenter(ent.gx, ent.gz, maze.gridN);
      const gx = c.x + ent.outDir.dx * 11.5;
      const gz = c.z + ent.outDir.dz * 11.5;
      const gateFrame = new THREE.Group();
      gateFrame.position.set(gx, ent.y, gz);
      if (ent.outDir.axis === 'x') gateFrame.rotation.y = Math.PI / 2;

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.85, 1.2), this.materials.steel);
      lintel.position.y = 4.6;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.22, 1.3), entMat);
      strip.position.y = 4.6;
      gateFrame.add(lintel, strip);
      this.rootGroup.add(gateFrame);
    }

    const exitMat = new THREE.MeshBasicMaterial({ color: 0x3ef095 });
    const shaftMat = new THREE.MeshBasicMaterial({
      color: 0x3ef095,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (const ex of maze.exits) {
      const portal = new THREE.Group();
      portal.position.set(ex.portalX, ex.y, ex.portalZ);

      const padRing = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.25, 8, 28), exitMat);
      padRing.rotation.x = Math.PI / 2;
      padRing.position.y = 0.25;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 48, 16, 1, true), shaftMat);
      shaft.position.y = 24;

      // Twin portal pylons
      const pylonGeo = new THREE.BoxGeometry(0.9, 6.4, 0.9);
      const pL = new THREE.Mesh(pylonGeo, this.materials.steel);
      const pR = new THREE.Mesh(pylonGeo, this.materials.steel);
      if (ex.outDir.axis === 'z') {
        pL.position.set(-5.6, 3.2, 0);
        pR.position.set(5.6, 3.2, 0);
      } else {
        pL.position.set(0, 3.2, -5.6);
        pR.position.set(0, 3.2, 5.6);
      }
      portal.add(padRing, shaft, pL, pR);
      this.rootGroup.add(portal);
      this.exitBeacons.push(padRing);
    }

    // 6) Dynamic Kinetic Mechanism Meshes (All 8 kinetic concrete wall/door designs)
    for (const h of maze.hazards) {
      if (h.kind === 'crusher') {
        const group = new THREE.Group();
        const jawA = this.buildCrusherJawMesh(h, -1);
        const jawB = this.buildCrusherJawMesh(h, 1);
        group.add(jawA, jawB);

        const railGeo = new THREE.BoxGeometry(
          h.moveAxis === 'x' ? CORRIDOR_WIDTH : 0.45,
          0.08,
          h.moveAxis === 'z' ? CORRIDOR_WIDTH : 0.45,
        );
        for (const rOff of [-2.2, 2.2]) {
          const rail = new THREE.Mesh(railGeo, this.materials.steel);
          rail.position.set(
            h.cx + (h.moveAxis === 'z' ? rOff : 0),
            h.yBase + 0.04,
            h.cz + (h.moveAxis === 'x' ? rOff : 0),
          );
          group.add(rail);
        }

        const strobeMat = new THREE.MeshBasicMaterial({ color: 0xff4422 });
        const strobe = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 1.4), strobeMat);
        strobe.position.set(h.cx, h.yBase + h.height - 0.1, h.cz);
        group.add(strobe);

        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'crusher', spec: h, jawA, jawB, strobeMat });
      } else if (h.kind === 'drop_gate') {
        const group = new THREE.Group();
        const w = h.corridorAxis === 'x' ? h.thickness : h.width;
        const d = h.corridorAxis === 'z' ? h.thickness : h.width;
        const slabGroup = new THREE.Group();
        const slab = new THREE.Mesh(makeScaledBoxGeometry(w, h.slabHeight, d, 4.5), this.materials.crusherFace);
        slab.castShadow = true;
        slab.receiveShadow = true;
        slabGroup.add(slab);

        // Hazard bumper lip along the bottom slamming face
        const lip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.44, d + 0.06), this.materials.hazard);
        lip.position.y = -h.slabHeight * 0.5 + 0.22;
        slabGroup.add(lip);

        // Vertical steel guide pistons atop the slab
        for (const off of [-3.6, 3.6]) {
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, h.openClearance + 1.2, 8), this.materials.steel);
          rod.position.set(h.corridorAxis === 'z' ? off : 0, h.slabHeight * 0.5 + 2.2, h.corridorAxis === 'x' ? off : 0);
          slabGroup.add(rod);
        }
        group.add(slabGroup);

        // Overhead concrete/steel gantry arch spanning corridor
        const gantryH = h.openClearance + h.slabHeight + 0.9;
        const crossW = h.corridorAxis === 'x' ? h.thickness + 1.2 : h.width + 1.8;
        const crossD = h.corridorAxis === 'z' ? h.thickness + 1.2 : h.width + 1.8;
        const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(crossW, 0.9, crossD), this.materials.steel);
        gantryBeam.position.set(h.cx, h.yBase + gantryH, h.cz);
        group.add(gantryBeam);

        for (const sideSign of [-1, 1]) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.8, gantryH, 0.8), this.materials.steel);
          col.position.set(
            h.cx + (h.corridorAxis === 'z' ? sideSign * (h.width * 0.5 + 0.15) : 0),
            h.yBase + gantryH * 0.5,
            h.cz + (h.corridorAxis === 'x' ? sideSign * (h.width * 0.5 + 0.15) : 0),
          );
          group.add(col);
        }

        // Deck impact target strip + overhead strobe
        const targetStrip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.25, 0.05, d + 0.25), this.materials.hazard);
        targetStrip.position.set(h.cx, h.yBase + 0.025, h.cz);
        const strobeMat = new THREE.MeshBasicMaterial({ color: 0xff4422 });
        const strobe = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.32, 1.8), strobeMat);
        strobe.position.set(h.cx, h.yBase + h.openClearance + 0.2, h.cz);
        group.add(targetStrip, strobe);

        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'drop_gate', spec: h, slabGroup, strobeMat });
      } else if (h.kind === 'clam_gate') {
        const group = new THREE.Group();
        const w = h.corridorAxis === 'x' ? h.thickness : h.width;
        const d = h.corridorAxis === 'z' ? h.thickness : h.width;

        const lowGroup = new THREE.Group();
        const lowSlab = new THREE.Mesh(makeScaledBoxGeometry(w, h.halfHeight, d, 4.5), this.materials.crusherFace);
        lowSlab.castShadow = true;
        lowSlab.receiveShadow = true;
        const lowLip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.36, d + 0.06), this.materials.hazard);
        lowLip.position.y = h.halfHeight * 0.5 - 0.18;
        lowGroup.add(lowSlab, lowLip);

        const highGroup = new THREE.Group();
        const highSlab = new THREE.Mesh(makeScaledBoxGeometry(w, h.halfHeight, d, 4.5), this.materials.crusherFace);
        highSlab.castShadow = true;
        highSlab.receiveShadow = true;
        const highLip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.36, d + 0.06), this.materials.hazard);
        highLip.position.y = -h.halfHeight * 0.5 + 0.18;
        highGroup.add(highSlab, highLip);

        // Floor slot collar & overhead gantry frame
        const slotFrame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.55, 0.07, d + 0.55), this.materials.steel);
        slotFrame.position.set(h.cx, h.yBase + 0.035, h.cz);
        const gantryH = h.openHalfGap * 2 + h.halfHeight + 0.6;
        const gantryBeam = new THREE.Mesh(
          new THREE.BoxGeometry(
            h.corridorAxis === 'x' ? h.thickness + 1.1 : h.width + 1.6,
            0.85,
            h.corridorAxis === 'z' ? h.thickness + 1.1 : h.width + 1.6,
          ),
          this.materials.steel,
        );
        gantryBeam.position.set(h.cx, h.yBase + gantryH, h.cz);
        const strobeMat = new THREE.MeshBasicMaterial({ color: 0xff4422 });
        const strobe = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.28, 1.6), strobeMat);
        strobe.position.set(h.cx, h.yBase + h.openHalfGap * 2 + 0.3, h.cz);

        group.add(lowGroup, highGroup, slotFrame, gantryBeam, strobe);
        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'clam_gate', spec: h, lowGroup, highGroup, strobeMat });
      } else if (h.kind === 'riser_wall') {
        const group = new THREE.Group();
        const w = h.corridorAxis === 'x' ? h.thickness : h.width;
        const d = h.corridorAxis === 'z' ? h.thickness : h.width;
        const riserGroup = new THREE.Group();
        const block = new THREE.Mesh(makeScaledBoxGeometry(w, h.maxHeight, d, 5.0), this.materials.wall);
        block.castShadow = true;
        block.receiveShadow = true;
        const capBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.07, 0.36, d + 0.07), this.materials.hazard);
        capBand.position.y = h.maxHeight * 0.5 - 0.24;
        riserGroup.add(block, capBand);

        // Steel recessed pit collar on deck with status light bar
        const pitCollar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.65, 0.08, d + 0.65), this.materials.steel);
        pitCollar.position.set(h.cx, h.yBase + 0.03, h.cz);
        const riserLampMat = new THREE.MeshBasicMaterial({ color: 0xff9f2e });
        const pitGlow = new THREE.Mesh(new THREE.BoxGeometry(w + 0.72, 0.04, d + 0.72), riserLampMat);
        pitGlow.position.set(h.cx, h.yBase + 0.055, h.cz);

        group.add(riserGroup, pitCollar, pitGlow);
        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'riser_wall', spec: h, riserGroup, riserLampMat });
      } else if (h.kind === 'door') {
        const group = new THREE.Group();
        const spanW = h.isDouble ? CORRIDOR_WIDTH * 0.5 + 0.4 : CORRIDOR_WIDTH + 0.4;
        const boxW = h.moveAxis === 'x' ? spanW : h.doorThickness;
        const boxD = h.moveAxis === 'z' ? spanW : h.doorThickness;
        const leafGeo = makeScaledBoxGeometry(boxW, h.height, boxD, 5.0);

        const leafA = new THREE.Group();
        const slabA = new THREE.Mesh(leafGeo, this.materials.wall);
        slabA.castShadow = true;
        slabA.receiveShadow = true;
        leafA.add(slabA);

        const edgeW = h.moveAxis === 'x' ? 0.36 : boxW + 0.04;
        const edgeD = h.moveAxis === 'z' ? 0.36 : boxD + 0.04;
        const edgeA = new THREE.Mesh(new THREE.BoxGeometry(edgeW, h.height * 0.96, edgeD), this.materials.hazard);
        if (h.moveAxis === 'x') edgeA.position.x = spanW * 0.5 - 0.14;
        else edgeA.position.z = spanW * 0.5 - 0.14;
        leafA.add(edgeA);
        group.add(leafA);

        let leafB = null;
        if (h.isDouble) {
          leafB = new THREE.Group();
          const slabB = new THREE.Mesh(leafGeo, this.materials.wall);
          slabB.castShadow = true;
          slabB.receiveShadow = true;
          leafB.add(slabB);
          const edgeB = new THREE.Mesh(new THREE.BoxGeometry(edgeW, h.height * 0.96, edgeD), this.materials.hazard);
          if (h.moveAxis === 'x') edgeB.position.x = -(spanW * 0.5 - 0.14);
          else edgeB.position.z = -(spanW * 0.5 - 0.14);
          leafB.add(edgeB);
          group.add(leafB);
        }

        const trackGeo = new THREE.BoxGeometry(
          h.moveAxis === 'x' ? CORRIDOR_WIDTH + 2 : h.doorThickness + 0.5,
          0.35,
          h.moveAxis === 'z' ? CORRIDOR_WIDTH + 2 : h.doorThickness + 0.5,
        );
        const topBeam = new THREE.Mesh(trackGeo, this.materials.steel);
        topBeam.position.set(h.cx, h.yBase + h.height + 0.16, h.cz);
        const doorStrobeMat = new THREE.MeshBasicMaterial({ color: 0xffaa33 });
        const doorLamp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 1.1), doorStrobeMat);
        doorLamp.position.set(h.cx, h.yBase + h.height + 0.02, h.cz);
        group.add(topBeam, doorLamp);

        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'door', spec: h, leafA, leafB, doorStrobeMat });
      } else if (h.kind === 'shifter') {
        const group = new THREE.Group();
        const blockGeo = makeScaledBoxGeometry(h.wallWidth, h.height, h.wallDepth, 5.0);
        const block = new THREE.Mesh(blockGeo, this.materials.wall);
        block.castShadow = true;
        block.receiveShadow = true;
        group.add(block);

        const band = new THREE.Mesh(
          new THREE.BoxGeometry(h.wallWidth + 0.08, 0.45, h.wallDepth + 0.08),
          this.materials.hazard,
        );
        band.position.y = -h.height * 0.5 + 0.65;
        group.add(band);

        const railTrack = new THREE.Mesh(
          new THREE.BoxGeometry(
            h.moveAxis === 'x' ? h.amplitude * 2 + h.wallWidth : 0.7,
            0.09,
            h.moveAxis === 'z' ? h.amplitude * 2 + h.wallDepth : 0.7,
          ),
          this.materials.steel,
        );
        railTrack.position.set(h.cx, h.yBase + 0.04, h.cz);
        this.rootGroup.add(railTrack);

        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'shifter', spec: h, blockGroup: group });
      } else if (h.kind === 'wave_wall') {
        const fins = [];
        for (let f = 0; f < h.finCount; f++) {
          const finShift = (f - (h.finCount - 1) * 0.5) * h.finSpacing;
          const fw = h.moveAxis === 'x' ? h.finWidth : h.finThickness;
          const fd = h.moveAxis === 'z' ? h.finWidth : h.finThickness;
          const finGroup = new THREE.Group();
          const mesh = new THREE.Mesh(makeScaledBoxGeometry(fw, h.height, fd, 4.5), this.materials.wall);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const band = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.06, 0.36, fd + 0.06), this.materials.hazard);
          band.position.y = -h.height * 0.5 + 0.55;
          finGroup.add(mesh, band);
          this.rootGroup.add(finGroup);
          fins.push(finGroup);

          const slot = new THREE.Mesh(
            new THREE.BoxGeometry(
              h.moveAxis === 'x' ? h.amplitude * 2 + h.finWidth : 0.55,
              0.08,
              h.moveAxis === 'z' ? h.amplitude * 2 + h.finWidth : 0.55,
            ),
            this.materials.steel,
          );
          slot.position.set(
            h.cx + (h.moveAxis === 'z' ? finShift : 0),
            h.yBase + 0.04,
            h.cz + (h.moveAxis === 'x' ? finShift : 0),
          );
          this.rootGroup.add(slot);
        }
        this.hazardVisuals.push({ id: h.id, kind: 'wave_wall', spec: h, fins });
      } else if (h.kind === 'swing_gate') {
        // Armored pivot column at corner
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.98, h.height + 0.9, 14), this.materials.steel);
        post.position.set(h.pivotX, h.yBase + (h.height + 0.9) * 0.5, h.pivotZ);
        post.castShadow = true;
        const postBeacon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.55, 0.55, 0.28, 12),
          new THREE.MeshBasicMaterial({ color: 0xffb338 }),
        );
        postBeacon.position.set(h.pivotX, h.yBase + h.height + 0.98, h.pivotZ);
        this.rootGroup.add(post, postBeacon);

        // Rotating concrete arm pivoted at corner
        const pivotGroup = new THREE.Group();
        pivotGroup.position.set(h.pivotX, h.yBase + h.height * 0.5, h.pivotZ);
        const armSlab = new THREE.Mesh(makeScaledBoxGeometry(h.armLength, h.height, h.thickness, 4.5), this.materials.crusherFace);
        armSlab.position.x = h.armLength * 0.5;
        armSlab.castShadow = true;
        armSlab.receiveShadow = true;
        const tipBumper = new THREE.Mesh(new THREE.BoxGeometry(0.65, h.height * 0.96, h.thickness + 0.08), this.materials.hazard);
        tipBumper.position.x = h.armLength - 0.30;
        pivotGroup.add(armSlab, tipBumper);
        this.rootGroup.add(pivotGroup);

        // Sweeping floor arc track
        const arcRing = new THREE.Mesh(
          new THREE.RingGeometry(h.armLength - 0.35, h.armLength + 0.15, 24),
          this.materials.steel,
        );
        arcRing.rotation.x = -Math.PI / 2;
        arcRing.position.set(h.pivotX, h.yBase + 0.03, h.pivotZ);
        this.rootGroup.add(arcRing);

        this.hazardVisuals.push({ id: h.id, kind: 'swing_gate', spec: h, pivotGroup });
      }
    }
  }

  buildCrusherJawMesh(h, side) {
    const group = new THREE.Group();
    const w = h.moveAxis === 'x' ? h.jawThickness : h.jawLength;
    const d = h.moveAxis === 'z' ? h.jawThickness : h.jawLength;
    const body = new THREE.Mesh(makeScaledBoxGeometry(w, h.height, d, 4.5), this.materials.crusherFace);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const plateW = h.moveAxis === 'x' ? 0.32 : h.jawLength * 0.94;
    const plateD = h.moveAxis === 'z' ? 0.32 : h.jawLength * 0.94;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(plateW, h.height * 0.92, plateD), this.materials.hazard);
    const offsetMag = (h.jawThickness * 0.5 - 0.14) * -side;
    if (h.moveAxis === 'x') plate.position.x = offsetMag;
    else plate.position.z = offsetMag;
    group.add(plate);

    const ramGeo = new THREE.CylinderGeometry(0.32, 0.32, 4.5, 10);
    if (h.moveAxis === 'x') ramGeo.rotateZ(Math.PI / 2);
    else ramGeo.rotateX(Math.PI / 2);
    const ram = new THREE.Mesh(ramGeo, this.materials.steel);
    const ramShift = (h.jawThickness * 0.5 + 2.1) * side;
    if (h.moveAxis === 'x') ram.position.x = ramShift;
    else ram.position.z = ramShift;
    group.add(ram);

    return group;
  }

  syncHazards(hazardSim, elapsed, dt = 0.016) {
    for (const vis of this.hazardVisuals) {
      const inst = hazardSim.instances.find((q) => q.spec.id === vis.id);
      if (!inst) continue;
      const h = vis.spec;

      if (vis.kind === 'crusher' && inst.boxes.length === 2) {
        const [bA, bB] = inst.boxes;
        vis.jawA.position.set((bA.minX + bA.maxX) * 0.5, h.yBase + h.height * 0.5, (bA.minZ + bA.maxZ) * 0.5);
        vis.jawB.position.set((bB.minX + bB.maxX) * 0.5, h.yBase + h.height * 0.5, (bB.minZ + bB.maxZ) * 0.5);
        const pulse = inst.warning > 0.1 ? 0.4 + 0.6 * inst.warning : 0.15;
        vis.strobeMat.color.setRGB(1.0 * pulse, inst.slamming ? 0.08 : 0.35 * pulse, 0.05);
      } else if (vis.kind === 'drop_gate' && inst.boxes.length >= 1) {
        const b = inst.boxes[0];
        vis.slabGroup.position.set((b.minX + b.maxX) * 0.5, (b.yMin + b.yMax) * 0.5, (b.minZ + b.maxZ) * 0.5);
        const pulse = inst.warning > 0.1 ? 0.45 + 0.55 * inst.warning : 0.18;
        vis.strobeMat.color.setRGB(1.0 * pulse, inst.slamming ? 0.06 : 0.32 * pulse, 0.05);
      } else if (vis.kind === 'clam_gate' && inst.boxes.length === 2) {
        const [bLow, bHigh] = inst.boxes;
        vis.lowGroup.position.set(
          (bLow.minX + bLow.maxX) * 0.5,
          (bLow.yMin + bLow.yMax) * 0.5,
          (bLow.minZ + bLow.maxZ) * 0.5,
        );
        vis.highGroup.position.set(
          (bHigh.minX + bHigh.maxX) * 0.5,
          (bHigh.yMin + bHigh.yMax) * 0.5,
          (bHigh.minZ + bHigh.maxZ) * 0.5,
        );
        const pulse = inst.warning > 0.1 ? 0.45 + 0.55 * inst.warning : 0.18;
        vis.strobeMat.color.setRGB(1.0 * pulse, inst.slamming ? 0.06 : 0.32 * pulse, 0.05);
      } else if (vis.kind === 'riser_wall' && inst.boxes.length >= 1) {
        const b = inst.boxes[0];
        vis.riserGroup.position.set((b.minX + b.maxX) * 0.5, b.yMax - h.maxHeight * 0.5, (b.minZ + b.maxZ) * 0.5);
        vis.riserLampMat.color.setHex(inst.warning > 0.45 ? 0xff4924 : b.yMax > h.yBase + 0.5 ? 0xff9f2e : 0x5bd480);
      } else if (vis.kind === 'door' && inst.boxes.length >= 1) {
        const bA = inst.boxes[0];
        vis.leafA.position.set((bA.minX + bA.maxX) * 0.5, h.yBase + h.height * 0.5, (bA.minZ + bA.maxZ) * 0.5);
        if (vis.leafB && inst.boxes[1]) {
          const bB = inst.boxes[1];
          vis.leafB.position.set((bB.minX + bB.maxX) * 0.5, h.yBase + h.height * 0.5, (bB.minZ + bB.maxZ) * 0.5);
        }
        vis.doorStrobeMat.color.setHex(inst.warning > 0.5 ? 0xff4924 : 0x5bd480);
      } else if (vis.kind === 'shifter' && inst.boxes.length >= 1) {
        const b = inst.boxes[0];
        vis.blockGroup.position.set((b.minX + b.maxX) * 0.5, h.yBase + h.height * 0.5, (b.minZ + b.maxZ) * 0.5);
      } else if (vis.kind === 'wave_wall' && inst.boxes.length === vis.fins.length) {
        for (let i = 0; i < vis.fins.length; i++) {
          const b = inst.boxes[i];
          vis.fins[i].position.set((b.minX + b.maxX) * 0.5, h.yBase + h.height * 0.5, (b.minZ + b.maxZ) * 0.5);
        }
      } else if (vis.kind === 'swing_gate') {
        // Three.js rotation around +Y rotates +X toward -Z, so negate world XZ atan2 angle!
        vis.pivotGroup.rotation.y = -inst.swingAngle;
      }
    }

    for (const ring of this.exitBeacons) {
      ring.rotation.z = elapsed * 1.1;
    }
    this.sparks.update(dt);
  }

  emitSparks(x, y, z, count = 10, colorHex = 0xffb84d) {
    this.sparks.emit(x, y, z, count, colorHex);
  }
}

function createSparkPool(scene) {
  const MAX = 140;
  const positions = new Float32Array(MAX * 3);
  const vels = Array.from({ length: MAX }, () => ({ x: 0, y: 0, z: 0, life: 0 }));
  let cursor = 0;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0xffb84d, size: 0.34, transparent: true, opacity: 0.92 });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  return {
    emit(x, y, z, count, colorHex) {
      mat.color.setHex(colorHex);
      for (let i = 0; i < count; i++) {
        const idx = cursor % MAX;
        cursor++;
        positions[idx * 3] = x + (Math.random() - 0.5) * 0.8;
        positions[idx * 3 + 1] = y + Math.random() * 0.7;
        positions[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.8;
        vels[idx].x = (Math.random() - 0.5) * 14;
        vels[idx].y = 2 + Math.random() * 9;
        vels[idx].z = (Math.random() - 0.5) * 14;
        vels[idx].life = 0.45 + Math.random() * 0.45;
      }
      geo.attributes.position.needsUpdate = true;
    },
    update(dt) {
      let dirty = false;
      for (let i = 0; i < MAX; i++) {
        const v = vels[i];
        if (v.life <= 0) continue;
        dirty = true;
        v.life -= dt;
        if (v.life <= 0) {
          positions[i * 3 + 1] = -999;
          continue;
        }
        v.y -= 20 * dt;
        positions[i * 3] += v.x * dt;
        positions[i * 3 + 1] += v.y * dt;
        positions[i * 3 + 2] += v.z * dt;
      }
      if (dirty) geo.attributes.position.needsUpdate = true;
    },
  };
}
