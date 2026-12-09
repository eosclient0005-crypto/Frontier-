// LabyrinthWorld.js — Colossal Maze Runner–scale 3D concrete labyrinth builder & updater:
//   - Merges thousands of static concrete surfaces, 24m+ canyon towers, multi-lane [up|normal|down]
//     & [up|down|up|down] undulating road ribbons, ramps, and tunnels into ~6 batched draw calls!
//   - Renders & animates all 11 kinetic wall mechanisms including Dead-End Closing Traps,
//     Very Wide [        ] Monoliths, Very Thin [] Dual-End Pincer Blades, Drop/Clam/Riser gates,
//     Crushers, Doors, 90° Swing Blast Gates, Wave Walls, and Shifters.

import * as THREE from 'three';
import { buildConcreteTextureSuite } from './ConcreteTextures.js';
import {
  CELL_SIZE,
  CORRIDOR_WIDTH,
  SLAB_THICKNESS,
  TUNNEL_CLEAR_HEIGHT,
  sectorCenter,
} from './MazeGenerator.js';

function makeScaledBoxGeometry(w, h, d, tileSize = 8.0) {
  const geo = new THREE.BoxGeometry(w, h, d).toNonIndexed();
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

function bakeTranslatedBox(minX, maxX, yMin, yMax, minZ, maxZ, tileSize = 8.0) {
  const w = maxX - minX;
  const h = yMax - yMin;
  const d = maxZ - minZ;
  const geo = makeScaledBoxGeometry(w, h, d, tileSize);
  geo.translate((minX + maxX) * 0.5, (yMin + yMax) * 0.5, (minZ + maxZ) * 0.5);
  return geo;
}

function makeRampPrismGeometry(minX, maxX, minZ, maxZ, ha, hb, axis) {
  const baseY = Math.min(ha, hb) - 6.5;
  const yX0Z0 = ha;
  const yX1Z0 = axis === 'x' ? hb : ha;
  const yX0Z1 = axis === 'x' ? ha : hb;
  const yX1Z1 = hb;

  const pts = [
    [minX, baseY, minZ],
    [maxX, baseY, minZ],
    [maxX, baseY, maxZ],
    [minX, baseY, maxZ],
    [minX, yX0Z0, minZ],
    [maxX, yX1Z0, minZ],
    [maxX, yX1Z1, maxZ],
    [minX, yX0Z1, maxZ],
  ];

  const positions = [];
  const uvs = [];
  const flipDir = hb < ha;

  const pushQuad = (a, b, c, d, uvCoords) => {
    const pA = pts[a], pB = pts[b], pC = pts[c], pD = pts[d];
    positions.push(...pA, ...pB, ...pC, ...pA, ...pC, ...pD);
    uvs.push(
      ...uvCoords[0], ...uvCoords[1], ...uvCoords[2],
      ...uvCoords[0], ...uvCoords[2], ...uvCoords[3],
    );
  };

  if (axis === 'z') {
    const v0 = flipDir ? 1 : 0;
    const v1 = flipDir ? 0 : 1;
    pushQuad(4, 7, 6, 5, [[0, v1], [0, v0], [1, v0], [1, v1]]);
  } else {
    const u0 = flipDir ? 1 : 0;
    const u1 = flipDir ? 0 : 1;
    pushQuad(4, 7, 6, 5, [[0, u0], [1, u0], [1, u1], [0, u1]]);
  }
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

// Smooth 16-segment curved ribbon matching MazeGenerator.evaluateSurfaceHeight() for [up|normal|down] lanes
function makeLaneRibbonGeometry(surface) {
  const segs = 16;
  const { minX, maxX, minZ, maxZ, ha, axis, laneDelta = 0 } = surface;
  const baseY = ha - 6.5;
  const positions = [];
  const uvs = [];
  const hAt = (t) => ha + laneDelta * 0.5 * (1 - Math.cos(Math.PI * 2 * t));

  const pushQuad = (pA, pB, pC, pD, uvScale = 0.25) => {
    positions.push(...pA, ...pB, ...pC, ...pA, ...pC, ...pD);
    uvs.push(0, 0, uvScale, 0, uvScale, uvScale, 0, 0, uvScale, uvScale, 0, uvScale);
  };

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const y0 = hAt(t0);
    const y1 = hAt(t1);
    if (axis === 'z') {
      const z0 = minZ + (maxZ - minZ) * t0;
      const z1 = minZ + (maxZ - minZ) * t1;
      // Top road surface (+Y)
      pushQuad([minX, y0, z0], [minX, y1, z1], [maxX, y1, z1], [maxX, y0, z0], 1.0);
      // Left & right retaining sides (visible between UP vs DOWN lanes!)
      pushQuad([minX, baseY, z0], [minX, baseY, z1], [minX, y1, z1], [minX, y0, z0], 0.5);
      pushQuad([maxX, y0, z0], [maxX, y1, z1], [maxX, baseY, z1], [maxX, baseY, z0], 0.5);
    } else {
      const x0 = minX + (maxX - minX) * t0;
      const x1 = minX + (maxX - minX) * t1;
      pushQuad([x0, y0, minZ], [x0, y0, maxZ], [x1, y1, maxZ], [x1, y1, minZ], 1.0);
      pushQuad([x0, y0, minZ], [x1, y1, minZ], [x1, baseY, minZ], [x0, baseY, minZ], 0.5);
      pushQuad([x0, baseY, maxZ], [x1, baseY, maxZ], [x1, y1, maxZ], [x0, y0, maxZ], 0.5);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function mergeGeometryList(geos) {
  if (!geos.length) return null;
  let totalVerts = 0;
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of nonIndexed) totalVerts += g.attributes.position.count;

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);

  let vOffset = 0;
  for (const g of nonIndexed) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    posArr.set(p.array, vOffset * 3);
    if (n) normArr.set(n.array, vOffset * 3);
    if (u) uvArr.set(u.array, vOffset * 2);
    vOffset += p.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  return merged;
}

export class LabyrinthWorld {
  constructor(scene) {
    this.scene = scene;
    this.textures = buildConcreteTextureSuite();

    this.materials = {
      wall: new THREE.MeshStandardMaterial({
        map: this.textures.wallMap,
        bumpMap: this.textures.wallBump,
        bumpScale: 0.05,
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
      bladeEdge: new THREE.MeshStandardMaterial({
        color: 0xb8c0c8,
        roughness: 0.28,
        metalness: 0.86,
      }),
    };

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);
    this.hazardVisuals = [];
    this.exitBeacons = [];
    this.sparks = createSparkPool(scene);
  }

  build(maze) {
    while (this.rootGroup.children.length > 0) {
      const child = this.rootGroup.children.pop();
      this.rootGroup.remove(child);
      if (child.geometry) child.geometry.dispose();
    }
    this.hazardVisuals.length = 0;
    this.exitBeacons.length = 0;

    // 1) Sub-grade concrete foundation slab covering colossal maze span
    const outerSpan = maze.gridN * CELL_SIZE + 220;
    const baseGeo = new THREE.PlaneGeometry(outerSpan, outerSpan);
    baseGeo.rotateX(-Math.PI / 2);
    const baseFloor = new THREE.Mesh(
      baseGeo,
      new THREE.MeshStandardMaterial({ color: 0x1e2126, roughness: 0.96 }),
    );
    baseFloor.position.y = -6.6;
    baseFloor.receiveShadow = true;
    this.rootGroup.add(baseFloor);

    // 2) Batch static geometry lists for ultra-fast 60fps rendering across 480m–608m colossus
    const deckGeos = [];
    const rampGeos = [];
    const wallGeos = [];
    const parapetGeos = [];
    const steelGeos = [];
    const stripLightGeos = [];

    for (const s of maze.surfaces) {
      if (s.laneDelta !== undefined) {
        if (Math.abs(s.laneDelta) < 0.05) {
          deckGeos.push(bakeTranslatedBox(s.minX, s.maxX, s.ha - 6.5, s.ha, s.minZ, s.maxZ, 8.0));
        } else {
          rampGeos.push(makeLaneRibbonGeometry(s));
        }
      } else if (s.isRamp) {
        rampGeos.push(makeRampPrismGeometry(s.minX, s.maxX, s.minZ, s.maxZ, s.ha, s.hb, s.axis));
      } else {
        deckGeos.push(bakeTranslatedBox(s.minX, s.maxX, s.ha - 6.5, s.ha, s.minZ, s.maxZ, 8.0));
      }
    }

    for (const b of maze.wallBoxes) {
      const w = b.maxX - b.minX;
      const h = (b.maxY ? b.maxY : b.yMax) - b.yMin;
      const d = b.maxZ - b.minZ;
      if (w <= 0.05 || h <= 0.05 || d <= 0.05) continue;
      const boxGeo = bakeTranslatedBox(b.minX, b.maxX, b.yMin, b.yMax, b.minZ, b.maxZ, 8.0);
      if (b.isParapet) parapetGeos.push(boxGeo);
      else wallGeos.push(boxGeo);
    }

    // 3) Concrete tunnels (flat & sloped) baked into static chunks + warm sodium glow strips
    for (const t of maze.tunnels) {
      if (t.isUnderpass) continue;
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

      const mat4 = new THREE.Matrix4();
      const rot = new THREE.Euler(
        t.axis === 'z' ? -angle : 0,
        0,
        t.axis === 'x' ? angle : 0,
      );
      mat4.compose(
        new THREE.Vector3(cx, midCeil + SLAB_THICKNESS * 0.5, cz),
        new THREE.Quaternion().setFromEuler(rot),
        new THREE.Vector3(1, 1, 1),
      );

      const roofGeo = makeScaledBoxGeometry(
        t.axis === 'x' ? lengthAlongSlope + 0.45 : w + 0.8,
        SLAB_THICKNESS,
        t.axis === 'z' ? lengthAlongSlope + 0.45 : d + 0.8,
        8.0,
      );
      roofGeo.applyMatrix4(mat4);
      wallGeos.push(roofGeo);

      for (const ribOffset of [-4.5, 0, 4.5]) {
        const ribGeo = new THREE.BoxGeometry(
          t.axis === 'x' ? 0.65 : w - 0.6,
          0.4,
          t.axis === 'z' ? 0.65 : d - 0.6,
        ).toNonIndexed();
        ribGeo.translate(
          t.axis === 'x' ? ribOffset : 0,
          -SLAB_THICKNESS * 0.5 - 0.18,
          t.axis === 'z' ? ribOffset : 0,
        );
        ribGeo.applyMatrix4(mat4);
        steelGeos.push(ribGeo);
      }

      const glowGeo = new THREE.BoxGeometry(
        t.axis === 'x' ? 7.5 : 0.55,
        0.12,
        t.axis === 'z' ? 7.5 : 0.55,
      ).toNonIndexed();
      glowGeo.translate(0, -SLAB_THICKNESS * 0.5 - 0.08, 0);
      glowGeo.applyMatrix4(mat4);
      stripLightGeos.push(glowGeo);
    }

    const addBatch = (geos, mat, cast = true, receive = true) => {
      const merged = mergeGeometryList(geos);
      if (!merged) return;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      this.rootGroup.add(mesh);
    };

    addBatch(deckGeos, this.materials.deck, true, true);
    addBatch(rampGeos, this.materials.ramp, true, true);
    addBatch(wallGeos, this.materials.wall, true, true);
    addBatch(parapetGeos, this.materials.crusherFace, true, true);
    addBatch(steelGeos, this.materials.steel, false, true);
    addBatch(stripLightGeos, new THREE.MeshBasicMaterial({ color: 0xffb35c }), false, false);

    // 4) Entrances & Colossal Exit Extraction Portals
    const entMat = new THREE.MeshBasicMaterial({ color: 0x45b8ff });
    for (const ent of maze.entrances) {
      if (ent.isGladeStart) {
        const gladeRing = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.22, 8, 32), entMat);
        gladeRing.rotation.x = Math.PI / 2;
        gladeRing.position.set(ent.spawnX, ent.y + 0.08, ent.spawnZ);
        this.rootGroup.add(gladeRing);
        continue;
      }
      const c = sectorCenter(ent.gx, ent.gz, maze.gridN);
      const gx = c.x + ent.outDir.dx * 15.0;
      const gz = c.z + ent.outDir.dz * 15.0;
      const gateFrame = new THREE.Group();
      gateFrame.position.set(gx, ent.y, gz);
      if (ent.outDir.axis === 'x') gateFrame.rotation.y = Math.PI / 2;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(16.8, 1.1, 1.4), this.materials.steel);
      lintel.position.y = 6.2;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.28, 1.5), entMat);
      strip.position.y = 6.2;
      gateFrame.add(lintel, strip);
      this.rootGroup.add(gateFrame);
    }

    const exitMat = new THREE.MeshBasicMaterial({ color: 0x3ef095 });
    const shaftMat = new THREE.MeshBasicMaterial({
      color: 0x3ef095,
      transparent: true,
      opacity: 0.17,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    for (const ex of maze.exits) {
      const portal = new THREE.Group();
      portal.position.set(ex.portalX, ex.y, ex.portalZ);
      const padRing = new THREE.Mesh(new THREE.TorusGeometry(6.0, 0.3, 8, 32), exitMat);
      padRing.rotation.x = Math.PI / 2;
      padRing.position.y = 0.25;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 80, 16, 1, true), shaftMat);
      shaft.position.y = 40;
      const pylonGeo = new THREE.BoxGeometry(1.1, 9.5, 1.1);
      const pL = new THREE.Mesh(pylonGeo, this.materials.steel);
      const pR = new THREE.Mesh(pylonGeo, this.materials.steel);
      if (ex.outDir.axis === 'z') {
        pL.position.set(-7.2, 4.75, 0);
        pR.position.set(7.2, 4.75, 0);
      } else {
        pL.position.set(0, 4.75, -7.2);
        pR.position.set(0, 4.75, 7.2);
      }
      portal.add(padRing, shaft, pL, pR);
      this.rootGroup.add(portal);
      this.exitBeacons.push(padRing);
    }

    // 5) Dynamic Kinetic Mechanism Meshes (All 11 Colossal Kinetic Designs!)
    for (const h of maze.hazards) {
      if (h.kind === 'deadend_trap') {
        const group = new THREE.Group();
        const perpAxis = h.openDir.axis === 'z' ? 'x' : 'z';
        const sideW = perpAxis === 'x' ? h.wallThickness : CORRIDOR_WIDTH;
        const sideD = perpAxis === 'z' ? h.wallThickness : CORRIDOR_WIDTH;

        const sideA = new THREE.Group();
        const slabA = new THREE.Mesh(makeScaledBoxGeometry(sideW, h.height, sideD, 6.0), this.materials.crusherFace);
        slabA.castShadow = true;
        const edgeA = new THREE.Mesh(
          new THREE.BoxGeometry(perpAxis === 'x' ? 0.42 : sideW + 0.04, h.height * 0.94, perpAxis === 'z' ? 0.42 : sideD + 0.04),
          this.materials.hazard,
        );
        if (perpAxis === 'x') edgeA.position.x = sideW * 0.5 - 0.2;
        else edgeA.position.z = sideD * 0.5 - 0.2;
        sideA.add(slabA, edgeA);

        const sideB = new THREE.Group();
        const slabB = new THREE.Mesh(makeScaledBoxGeometry(sideW, h.height, sideD, 6.0), this.materials.crusherFace);
        slabB.castShadow = true;
        const edgeB = new THREE.Mesh(
          new THREE.BoxGeometry(perpAxis === 'x' ? 0.42 : sideW + 0.04, h.height * 0.94, perpAxis === 'z' ? 0.42 : sideD + 0.04),
          this.materials.hazard,
        );
        if (perpAxis === 'x') edgeB.position.x = -(sideW * 0.5 - 0.2);
        else edgeB.position.z = -(sideD * 0.5 - 0.2);
        sideB.add(slabB, edgeB);

        // Giant Rear Piston Monolith surging forward from dead-end wall!
        const pW = h.openDir.axis === 'z' ? CORRIDOR_WIDTH - 0.4 : h.pistonDepth;
        const pD = h.openDir.axis === 'x' ? CORRIDOR_WIDTH - 0.4 : h.pistonDepth;
        const piston = new THREE.Group();
        const pMesh = new THREE.Mesh(makeScaledBoxGeometry(pW, h.height, pD, 6.0), this.materials.wall);
        pMesh.castShadow = true;
        const pFace = new THREE.Mesh(
          new THREE.BoxGeometry(h.openDir.axis === 'x' ? 0.45 : pW + 0.05, h.height * 0.94, h.openDir.axis === 'z' ? 0.45 : pD + 0.05),
          this.materials.hazard,
        );
        pFace.position.set(h.openDir.dx * (h.pistonDepth * 0.5 - 0.2), 0, h.openDir.dz * (h.pistonDepth * 0.5 - 0.2));
        piston.add(pMesh, pFace);

        // Steel floor rails & crimson strobe warning inside dead-end trap chamber
        for (const rOff of [-3.5, 3.5]) {
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(perpAxis === 'x' ? CORRIDOR_WIDTH : 0.45, 0.08, perpAxis === 'z' ? CORRIDOR_WIDTH : 0.45),
            this.materials.steel,
          );
          rail.position.set(
            h.cx + (perpAxis === 'z' ? rOff : 0),
            h.yBase + 0.04,
            h.cz + (perpAxis === 'x' ? rOff : 0),
          );
          group.add(rail);
        }
        const strobeMat = new THREE.MeshBasicMaterial({ color: 0xff4422 });
        const strobe = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 2.2), strobeMat);
        strobe.position.set(h.cx, h.yBase + h.height + 0.3, h.cz);

        group.add(sideA, sideB, piston, strobe);
        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'deadend_trap', spec: h, sideA, sideB, piston, strobeMat });
      } else if (h.kind === 'thin_pincer') {
        // 3 razor-thin [] concrete-and-steel guillotine blades slicing inward from BOTH sides -> [] <-!
        const pairs = [];
        const bw = h.moveAxis === 'x' ? h.bladeSpan : h.bladeThickness;
        const bd = h.moveAxis === 'z' ? h.bladeSpan : h.bladeThickness;
        const bladeGeo = makeScaledBoxGeometry(bw, h.height + 3.0, bd, 5.0);

        for (let f = 0; f < h.bladeCount; f++) {
          const shift = (f - (h.bladeCount - 1) * 0.5) * h.bladeSpacing;
          const bCx = h.corridorAxis === 'x' ? h.cx + shift : h.cx;
          const bCz = h.corridorAxis === 'z' ? h.cz + shift : h.cz;

          const makeBladeHalf = (sign) => {
            const g = new THREE.Group();
            const slab = new THREE.Mesh(bladeGeo, this.materials.crusherFace);
            slab.castShadow = true;
            const steelTip = new THREE.Mesh(
              new THREE.BoxGeometry(
                h.moveAxis === 'x' ? 0.28 : bw + 0.06,
                h.height + 2.9,
                h.moveAxis === 'z' ? 0.28 : bd + 0.06,
              ),
              this.materials.bladeEdge,
            );
            if (h.moveAxis === 'x') steelTip.position.x = -sign * (h.bladeSpan * 0.5 - 0.14);
            else steelTip.position.z = -sign * (h.bladeSpan * 0.5 - 0.14);
            const warnBar = new THREE.Mesh(
              new THREE.BoxGeometry(h.moveAxis === 'x' ? h.bladeSpan : h.bladeThickness + 0.08, 0.38, h.moveAxis === 'z' ? h.bladeSpan : h.bladeThickness + 0.08),
              this.materials.hazard,
            );
            warnBar.position.y = -2.2;
            g.add(slab, steelTip, warnBar);
            this.rootGroup.add(g);
            return g;
          };

          const leftBlade = makeBladeHalf(-1);
          const rightBlade = makeBladeHalf(1);

          // Floor slicing slot rail
          const slot = new THREE.Mesh(
            new THREE.BoxGeometry(
              h.moveAxis === 'x' ? CORRIDOR_WIDTH : h.bladeThickness + 0.35,
              0.08,
              h.moveAxis === 'z' ? CORRIDOR_WIDTH : h.bladeThickness + 0.35,
            ),
            this.materials.steel,
          );
          slot.position.set(bCx, h.yBase + 0.03, bCz);
          this.rootGroup.add(slot);

          pairs.push({ leftBlade, rightBlade });
        }
        this.hazardVisuals.push({ id: h.id, kind: 'thin_pincer', spec: h, pairs });
      } else if (h.kind === 'wide_monolith' || h.kind === 'shifter') {
        const group = new THREE.Group();
        const block = new THREE.Mesh(
          makeScaledBoxGeometry(h.wallWidth, h.height, h.wallDepth, 6.0),
          h.kind === 'wide_monolith' ? this.materials.crusherFace : this.materials.wall,
        );
        block.castShadow = true;
        block.receiveShadow = true;
        group.add(block);

        const band = new THREE.Mesh(
          new THREE.BoxGeometry(h.wallWidth + 0.1, 0.55, h.wallDepth + 0.1),
          this.materials.hazard,
        );
        band.position.y = -h.height * 0.5 + 0.85;
        group.add(band);

        const railTrack = new THREE.Mesh(
          new THREE.BoxGeometry(
            h.moveAxis === 'x' ? h.amplitude * 2 + h.wallWidth : 0.8,
            0.09,
            h.moveAxis === 'z' ? h.amplitude * 2 + h.wallDepth : 0.8,
          ),
          this.materials.steel,
        );
        railTrack.position.set(h.cx, h.yBase + 0.04, h.cz);
        this.rootGroup.add(railTrack);
        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: h.kind, spec: h, blockGroup: group });
      } else if (h.kind === 'crusher') {
        const group = new THREE.Group();
        const jawA = this.buildCrusherJawMesh(h, -1);
        const jawB = this.buildCrusherJawMesh(h, 1);
        group.add(jawA, jawB);
        const railGeo = new THREE.BoxGeometry(
          h.moveAxis === 'x' ? CORRIDOR_WIDTH : 0.5,
          0.08,
          h.moveAxis === 'z' ? CORRIDOR_WIDTH : 0.5,
        );
        for (const rOff of [-2.8, 2.8]) {
          const rail = new THREE.Mesh(railGeo, this.materials.steel);
          rail.position.set(
            h.cx + (h.moveAxis === 'z' ? rOff : 0),
            h.yBase + 0.04,
            h.cz + (h.moveAxis === 'x' ? rOff : 0),
          );
          group.add(rail);
        }
        const strobeMat = new THREE.MeshBasicMaterial({ color: 0xff4422 });
        const strobe = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.4, 1.8), strobeMat);
        strobe.position.set(h.cx, h.yBase + h.height - 0.1, h.cz);
        group.add(strobe);
        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'crusher', spec: h, jawA, jawB, strobeMat });
      } else if (h.kind === 'drop_gate') {
        const group = new THREE.Group();
        const w = h.corridorAxis === 'x' ? h.thickness : h.width;
        const d = h.corridorAxis === 'z' ? h.thickness : h.width;
        const slabGroup = new THREE.Group();
        const slab = new THREE.Mesh(makeScaledBoxGeometry(w, h.slabHeight, d, 5.5), this.materials.crusherFace);
        slab.castShadow = true;
        const lip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.5, d + 0.08), this.materials.hazard);
        lip.position.y = -h.slabHeight * 0.5 + 0.25;
        slabGroup.add(slab, lip);
        group.add(slabGroup);

        const gantryH = h.openClearance + h.slabHeight + 1.2;
        const gantryBeam = new THREE.Mesh(
          new THREE.BoxGeometry(
            h.corridorAxis === 'x' ? h.thickness + 1.4 : h.width + 2.2,
            1.1,
            h.corridorAxis === 'z' ? h.thickness + 1.4 : h.width + 2.2,
          ),
          this.materials.steel,
        );
        gantryBeam.position.set(h.cx, h.yBase + gantryH, h.cz);
        const targetStrip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.06, d + 0.3), this.materials.hazard);
        targetStrip.position.set(h.cx, h.yBase + 0.03, h.cz);
        const strobeMat = new THREE.MeshBasicMaterial({ color: 0xff4422 });
        const strobe = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.36, 2.2), strobeMat);
        strobe.position.set(h.cx, h.yBase + h.openClearance + 0.25, h.cz);
        group.add(gantryBeam, targetStrip, strobe);
        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'drop_gate', spec: h, slabGroup, strobeMat });
      } else if (h.kind === 'clam_gate') {
        const group = new THREE.Group();
        const w = h.corridorAxis === 'x' ? h.thickness : h.width;
        const d = h.corridorAxis === 'z' ? h.thickness : h.width;

        const lowGroup = new THREE.Group();
        const lowSlab = new THREE.Mesh(makeScaledBoxGeometry(w, h.halfHeight, d, 5.0), this.materials.crusherFace);
        const lowLip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.42, d + 0.08), this.materials.hazard);
        lowLip.position.y = h.halfHeight * 0.5 - 0.21;
        lowGroup.add(lowSlab, lowLip);

        const highGroup = new THREE.Group();
        const highSlab = new THREE.Mesh(makeScaledBoxGeometry(w, h.halfHeight, d, 5.0), this.materials.crusherFace);
        const highLip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.42, d + 0.08), this.materials.hazard);
        highLip.position.y = -h.halfHeight * 0.5 + 0.21;
        highGroup.add(highSlab, highLip);

        const slotFrame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.65, 0.08, d + 0.65), this.materials.steel);
        slotFrame.position.set(h.cx, h.yBase + 0.04, h.cz);
        const strobeMat = new THREE.MeshBasicMaterial({ color: 0xff4422 });
        const strobe = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.32, 1.9), strobeMat);
        strobe.position.set(h.cx, h.yBase + h.openHalfGap * 2 + 0.4, h.cz);

        group.add(lowGroup, highGroup, slotFrame, strobe);
        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'clam_gate', spec: h, lowGroup, highGroup, strobeMat });
      } else if (h.kind === 'riser_wall') {
        const group = new THREE.Group();
        const w = h.corridorAxis === 'x' ? h.thickness : h.width;
        const d = h.corridorAxis === 'z' ? h.thickness : h.width;
        const riserGroup = new THREE.Group();
        const block = new THREE.Mesh(makeScaledBoxGeometry(w, h.maxHeight, d, 5.5), this.materials.wall);
        block.castShadow = true;
        const capBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.42, d + 0.08), this.materials.hazard);
        capBand.position.y = h.maxHeight * 0.5 - 0.26;
        riserGroup.add(block, capBand);

        const pitCollar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.08, d + 0.7), this.materials.steel);
        pitCollar.position.set(h.cx, h.yBase + 0.03, h.cz);
        const riserLampMat = new THREE.MeshBasicMaterial({ color: 0x5bd480 });
        const pitGlow = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.04, d + 0.8), riserLampMat);
        pitGlow.position.set(h.cx, h.yBase + 0.055, h.cz);

        group.add(riserGroup, pitCollar, pitGlow);
        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'riser_wall', spec: h, riserGroup, riserLampMat });
      } else if (h.kind === 'door') {
        const group = new THREE.Group();
        const spanW = h.isDouble ? CORRIDOR_WIDTH * 0.5 + 0.5 : CORRIDOR_WIDTH + 0.4;
        const boxW = h.moveAxis === 'x' ? spanW : h.doorThickness;
        const boxD = h.moveAxis === 'z' ? spanW : h.doorThickness;
        const leafGeo = makeScaledBoxGeometry(boxW, h.height, boxD, 6.0);

        const leafA = new THREE.Group();
        const slabA = new THREE.Mesh(leafGeo, this.materials.wall);
        slabA.castShadow = true;
        const edgeW = h.moveAxis === 'x' ? 0.4 : boxW + 0.05;
        const edgeD = h.moveAxis === 'z' ? 0.4 : boxD + 0.05;
        const edgeA = new THREE.Mesh(new THREE.BoxGeometry(edgeW, h.height * 0.96, edgeD), this.materials.hazard);
        if (h.moveAxis === 'x') edgeA.position.x = spanW * 0.5 - 0.16;
        else edgeA.position.z = spanW * 0.5 - 0.16;
        leafA.add(slabA, edgeA);
        group.add(leafA);

        let leafB = null;
        if (h.isDouble) {
          leafB = new THREE.Group();
          const slabB = new THREE.Mesh(leafGeo, this.materials.wall);
          slabB.castShadow = true;
          const edgeB = new THREE.Mesh(new THREE.BoxGeometry(edgeW, h.height * 0.96, edgeD), this.materials.hazard);
          if (h.moveAxis === 'x') edgeB.position.x = -(spanW * 0.5 - 0.16);
          else edgeB.position.z = -(spanW * 0.5 - 0.16);
          leafB.add(slabB, edgeB);
          group.add(leafB);
        }

        const topBeam = new THREE.Mesh(
          new THREE.BoxGeometry(
            h.moveAxis === 'x' ? CORRIDOR_WIDTH + 2.5 : h.doorThickness + 0.6,
            0.45,
            h.moveAxis === 'z' ? CORRIDOR_WIDTH + 2.5 : h.doorThickness + 0.6,
          ),
          this.materials.steel,
        );
        topBeam.position.set(h.cx, h.yBase + h.height + 0.2, h.cz);
        const doorStrobeMat = new THREE.MeshBasicMaterial({ color: 0x5bd480 });
        const doorLamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.26, 1.4), doorStrobeMat);
        doorLamp.position.set(h.cx, h.yBase + h.height + 0.02, h.cz);
        group.add(topBeam, doorLamp);

        this.rootGroup.add(group);
        this.hazardVisuals.push({ id: h.id, kind: 'door', spec: h, leafA, leafB, doorStrobeMat });
      } else if (h.kind === 'wave_wall') {
        const fins = [];
        for (let f = 0; f < h.finCount; f++) {
          const finShift = (f - (h.finCount - 1) * 0.5) * h.finSpacing;
          const fw = h.moveAxis === 'x' ? h.finWidth : h.finThickness;
          const fd = h.moveAxis === 'z' ? h.finWidth : h.finThickness;
          const finGroup = new THREE.Group();
          const mesh = new THREE.Mesh(makeScaledBoxGeometry(fw, h.height, fd, 5.5), this.materials.wall);
          mesh.castShadow = true;
          const band = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.07, 0.42, fd + 0.07), this.materials.hazard);
          band.position.y = -h.height * 0.5 + 0.65;
          finGroup.add(mesh, band);
          this.rootGroup.add(finGroup);
          fins.push(finGroup);

          const slot = new THREE.Mesh(
            new THREE.BoxGeometry(
              h.moveAxis === 'x' ? h.amplitude * 2 + h.finWidth : 0.6,
              0.08,
              h.moveAxis === 'z' ? h.amplitude * 2 + h.finWidth : 0.6,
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
        const post = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.15, h.height + 1.1, 14), this.materials.steel);
        post.position.set(h.pivotX, h.yBase + (h.height + 1.1) * 0.5, h.pivotZ);
        post.castShadow = true;
        const postBeacon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.68, 0.68, 0.34, 12),
          new THREE.MeshBasicMaterial({ color: 0xffb338 }),
        );
        postBeacon.position.set(h.pivotX, h.yBase + h.height + 1.15, h.pivotZ);
        this.rootGroup.add(post, postBeacon);

        const pivotGroup = new THREE.Group();
        pivotGroup.position.set(h.pivotX, h.yBase + h.height * 0.5, h.pivotZ);
        const armSlab = new THREE.Mesh(makeScaledBoxGeometry(h.armLength, h.height, h.thickness, 5.5), this.materials.crusherFace);
        armSlab.position.x = h.armLength * 0.5;
        armSlab.castShadow = true;
        const tipBumper = new THREE.Mesh(new THREE.BoxGeometry(0.75, h.height * 0.96, h.thickness + 0.08), this.materials.hazard);
        tipBumper.position.x = h.armLength - 0.34;
        pivotGroup.add(armSlab, tipBumper);
        this.rootGroup.add(pivotGroup);

        const arcRing = new THREE.Mesh(
          new THREE.RingGeometry(h.armLength - 0.4, h.armLength + 0.15, 24),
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
    const body = new THREE.Mesh(makeScaledBoxGeometry(w, h.height, d, 5.5), this.materials.crusherFace);
    body.castShadow = true;
    group.add(body);

    const plateW = h.moveAxis === 'x' ? 0.38 : h.jawLength * 0.94;
    const plateD = h.moveAxis === 'z' ? 0.38 : h.jawLength * 0.94;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(plateW, h.height * 0.92, plateD), this.materials.hazard);
    const offsetMag = (h.jawThickness * 0.5 - 0.16) * -side;
    if (h.moveAxis === 'x') plate.position.x = offsetMag;
    else plate.position.z = offsetMag;
    group.add(plate);

    const ramGeo = new THREE.CylinderGeometry(0.4, 0.4, 5.5, 10);
    if (h.moveAxis === 'x') ramGeo.rotateZ(Math.PI / 2);
    else ramGeo.rotateX(Math.PI / 2);
    const ram = new THREE.Mesh(ramGeo, this.materials.steel);
    const ramShift = (h.jawThickness * 0.5 + 2.6) * side;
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

      if (vis.kind === 'deadend_trap' && inst.boxes.length === 3) {
        const [bA, bB, bPiston] = inst.boxes;
        vis.sideA.position.set((bA.minX + bA.maxX) * 0.5, h.yBase + h.height * 0.5, (bA.minZ + bA.maxZ) * 0.5);
        vis.sideB.position.set((bB.minX + bB.maxX) * 0.5, h.yBase + h.height * 0.5, (bB.minZ + bB.maxZ) * 0.5);
        vis.piston.position.set((bPiston.minX + bPiston.maxX) * 0.5, h.yBase + h.height * 0.5, (bPiston.minZ + bPiston.maxZ) * 0.5);
        const pulse = inst.warning > 0.1 ? 0.5 + 0.5 * inst.warning : 0.15;
        vis.strobeMat.color.setRGB(1.0 * pulse, inst.slamming ? 0.05 : 0.25 * pulse, 0.04);
      } else if (vis.kind === 'thin_pincer' && inst.boxes.length === vis.pairs.length * 2) {
        for (let i = 0; i < vis.pairs.length; i++) {
          const bL = inst.boxes[i * 2];
          const bR = inst.boxes[i * 2 + 1];
          const midY = (bL.yMin + bL.yMax) * 0.5;
          vis.pairs[i].leftBlade.position.set((bL.minX + bL.maxX) * 0.5, midY, (bL.minZ + bL.maxZ) * 0.5);
          vis.pairs[i].rightBlade.position.set((bR.minX + bR.maxX) * 0.5, midY, (bR.minZ + bR.maxZ) * 0.5);
        }
      } else if ((vis.kind === 'wide_monolith' || vis.kind === 'shifter') && inst.boxes.length >= 1) {
        const b = inst.boxes[0];
        vis.blockGroup.position.set((b.minX + b.maxX) * 0.5, h.yBase + h.height * 0.5, (b.minZ + b.maxZ) * 0.5);
      } else if (vis.kind === 'crusher' && inst.boxes.length === 2) {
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
        vis.lowGroup.position.set((bLow.minX + bLow.maxX) * 0.5, (bLow.yMin + bLow.yMax) * 0.5, (bLow.minZ + bLow.maxZ) * 0.5);
        vis.highGroup.position.set((bHigh.minX + bHigh.maxX) * 0.5, (bHigh.yMin + bHigh.yMax) * 0.5, (bHigh.minZ + bHigh.maxZ) * 0.5);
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
      } else if (vis.kind === 'wave_wall' && inst.boxes.length === vis.fins.length) {
        for (let i = 0; i < vis.fins.length; i++) {
          const b = inst.boxes[i];
          vis.fins[i].position.set((b.minX + b.maxX) * 0.5, h.yBase + h.height * 0.5, (b.minZ + b.maxZ) * 0.5);
        }
      } else if (vis.kind === 'swing_gate') {
        vis.pivotGroup.rotation.y = -inst.swingAngle;
      }
    }

    for (const ring of this.exitBeacons) ring.rotation.z = elapsed * 1.1;
    this.sparks.update(dt);
  }

  emitSparks(x, y, z, count = 10, colorHex = 0xffb84d) {
    this.sparks.emit(x, y, z, count, colorHex);
  }
}

function createSparkPool(scene) {
  const MAX = 160;
  const positions = new Float32Array(MAX * 3);
  const vels = Array.from({ length: MAX }, () => ({ x: 0, y: 0, z: 0, life: 0 }));
  let cursor = 0;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0xffb84d, size: 0.42, transparent: true, opacity: 0.92 });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  return {
    emit(x, y, z, count, colorHex) {
      mat.color.setHex(colorHex);
      for (let i = 0; i < count; i++) {
        const idx = cursor % MAX;
        cursor++;
        positions[idx * 3] = x + (Math.random() - 0.5) * 0.9;
        positions[idx * 3 + 1] = y + Math.random() * 0.8;
        positions[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.9;
        vels[idx].x = (Math.random() - 0.5) * 16;
        vels[idx].y = 2.5 + Math.random() * 10;
        vels[idx].z = (Math.random() - 0.5) * 16;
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
