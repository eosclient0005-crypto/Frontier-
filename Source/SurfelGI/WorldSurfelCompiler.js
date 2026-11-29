/*====================================================================================================================================
                                                        WORLDSURFELCOMPILER.JS
====================================================================================================================================*/
// Nanite-Style Hierarchical Adaptive 3D Surfel Compiler + 4-Ring Toroidal 3D Clipmap & Global Exterior Anchor CSR Grid.
//
// Architecture:
//   1. 4-Level Coarse-to-Fine Surface Surfel DAG / Tree (LOD 0 Coarse Macro -> LOD 1 Standard -> LOD 2 Fine -> LOD 3 Ultra-Fine Micro):
//      - At load time, meshes are rasterized into Level 1 surface buckets and reduced bottom-up into Level 0 coarse macro roots.
//      - As the camera moves closer, coarse surfels continuously subdivide (1 -> ~4 -> ~16) directly onto the curved 3D mesh
//        triangles using exact barycentric interval bounds (O(1) per patch, down to ~6 cm micro-surfels on vehicles & props!).
//      - As the camera pulls back, micro-surfels smoothly crossfade and coalesce back into coarse parent surfels.
//   2. Persistent 65,536-Slot GPU Pool with Two-Phase Deferred Quarantine:
//      - Active surfels retain fixed GPU pool slots across camera motion so accumulated 240-sample SH1 irradiance never scrambles.
//      - Newly subdivided children inherit their parent's converged SH1 irradiance on the GPU (and merged parents inherit averaged
//        child SH1), with {dstSlots} and {srcSlots} mathematically disjoint on every frame.
//   3. 4-Ring Power-of-Two Toroidal 3D Clipmap (Rings 0..3: 32x16x32 each, 0.25m -> 0.50m -> 1.00m -> 2.20m) + Global Exterior Anchor:
//      - Concentric 3D clipmap windows follow the camera via integer voxel snapping & bitwise toroidal wrapping (& 31, & 15, & 31)
//        with smooth core-to-margin overlap across rings and 100% world coverage for long-range GI bounce & mirror rays.

import { MaterialFlag } from "../Levels/StudioMaterialPalette.js";
import { VehicleBodyPaintSentinel, VehicleBrakeCaliperSentinel } from "../Geometry/VehicleFacetDecoder.js";

export const MaxWorldSurfels = 65536;
export const TargetAdaptiveSurfelBudget = 32000;

// 4 Concentric Camera-Centered Power-of-Two Toroidal 3D Clipmap Rings (32 x 16 x 32 = 16,384 cells/ring = 65,536 toroidal cells)
export const ClipmapRingDims = Object.freeze([32, 16, 32]);
export const ClipmapRingCells = ClipmapRingDims[0] * ClipmapRingDims[1] * ClipmapRingDims[2]; // 16,384
export const ClipmapRingCount = 4;

export const ClipmapRingConfigs = Object.freeze([
  // Ring 0 (Ultra-Fine Camera Macro Volume: 8.0m x 4.0m x 8.0m around camera)
  Object.freeze({ cellSize: [0.25, 0.25, 0.25], maxRad: 1.42, inflate: 1.08, baseCell: 0 }),
  // Ring 1 (Fine Near-Stage Volume: 16.0m x 8.0m x 16.0m around camera)
  Object.freeze({ cellSize: [0.50, 0.50, 0.50], maxRad: 2.65, inflate: 1.10, baseCell: 16384 }),
  // Ring 2 (Mid Studio / Soundstage Volume: 32.0m x 16.0m x 32.0m around camera)
  Object.freeze({ cellSize: [1.00, 1.00, 1.00], maxRad: 5.30, inflate: 1.14, baseCell: 32768 }),
  // Ring 3 (Wide Perimeter / Pit Lane Volume: 70.4m x 32.0m x 70.4m around camera)
  Object.freeze({ cellSize: [2.20, 2.00, 2.20], maxRad: 10.60, inflate: 1.18, baseCell: 49152 }),
]);

// Ring 4: Global Exterior Anchor Grid (48 x 16 x 64 = 49,152 cells) covering full 150m FIA circuit & grandstands
export const AnchorGridDims = Object.freeze([48, 16, 64]);
export const AnchorBaseCell = ClipmapRingCount * ClipmapRingCells; // 65,536
export const AnchorGridCellCount = AnchorGridDims[0] * AnchorGridDims[1] * AnchorGridDims[2]; // 49,152

export const TotalGridCells = AnchorBaseCell + AnchorGridCellCount; // 114,688 cells

const _u32Scratch = new Uint32Array(1);
const _f32Scratch = new Float32Array(_u32Scratch.buffer);

/**
 * Packs material slot (bits 0..15), instance index (bits 16..27), and Nanite LOD tier (bits 28..30) into g2.w.
 */
function packMetaF32(matSlot, instanceIdx, lodLevel) {
  _u32Scratch[0] = (
    (matSlot & 0xffff) |
    ((instanceIdx & 0x0fff) << 16) |
    ((lodLevel & 0x7) << 28)
  ) >>> 0;
  return _f32Scratch[0];
}

function normalBucket6(nx, ny, nz) {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  if (ax >= ay && ax >= az) return nx >= 0.0 ? 0 : 1;
  if (ay >= ax && ay >= az) return ny >= 0.0 ? 2 : 3;
  return nz >= 0.0 ? 4 : 5;
}

/**
 * Pre-extracts valid non-sky, non-glass triangles for a mesh range along with exact 3D barycentric linear
 * projectors `invU, invV` so close-up sub-patch subdivision runs in O(1) even on 30m architectural triangles!
 */
function prepareSurfaceRangeData(mesh, startTri, triCount, materialsList) {
  const pos = mesh.positions;
  const nrm = mesh.normals;
  const slots = mesh.materialSlots;

  const validTris = [];
  for (let t = startTri; t < startTri + triCount; t++) {
    const slot = slots[t];
    const mat = slot < materialsList.length ? materialsList[slot] : null;
    if (mat && (mat.flags & (MaterialFlag.SkyDome | MaterialFlag.ThinDielectric))) {
      continue;
    }

    const p = t * 9;
    const ax = pos[p],     ay = pos[p + 1], az = pos[p + 2];
    const bx = pos[p + 3], by = pos[p + 4], bz = pos[p + 5];
    const cx = pos[p + 6], cy = pos[p + 7], cz = pos[p + 8];

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const e3x = cx - bx, e3y = cy - by, e3z = cz - bz;

    const gx = e1y * e2z - e1z * e2y;
    const gy = e1z * e2x - e1x * e2z;
    const gz = e1x * e2y - e1y * e2x;
    const dblArea = Math.hypot(gx, gy, gz);
    const triArea = 0.5 * dblArea;
    if (triArea <= 1e-7) continue;

    const invDbl = 1.0 / dblArea;
    const fnx = gx * invDbl, fny = gy * invDbl, fnz = gz * invDbl;

    const maxEdge = Math.max(
      Math.hypot(e1x, e1y, e1z),
      Math.hypot(e2x, e2y, e2z),
      Math.hypot(e3x, e3y, e3z)
    );

    const d11 = e1x * e1x + e1y * e1y + e1z * e1z;
    const d12 = e1x * e2x + e1y * e2y + e1z * e2z;
    const d22 = e2x * e2x + e2y * e2y + e2z * e2z;
    const denom = d11 * d22 - d12 * d12;

    let hasBary = false;
    let invUx = 0, invUy = 0, invUz = 0;
    let invVx = 0, invVy = 0, invVz = 0;
    if (denom > 1e-11) {
      const invDen = 1.0 / denom;
      invUx = (d22 * e1x - d12 * e2x) * invDen;
      invUy = (d22 * e1y - d12 * e2y) * invDen;
      invUz = (d22 * e1z - d12 * e2z) * invDen;
      invVx = (d11 * e2x - d12 * e1x) * invDen;
      invVy = (d11 * e2y - d12 * e1y) * invDen;
      invVz = (d11 * e2z - d12 * e1z) * invDen;
      hasBary = true;
    }

    validTris.push({
      triIdx: t,
      slot,
      triArea,
      maxEdge,
      fnx, fny, fnz,
      hasBary,
      invUx, invUy, invUz,
      invVx, invVy, invVz,
    });
  }

  return { mesh, validTris };
}

function makePoolSlots(instanceCap) {
  const arr = new Int32Array(instanceCap);
  arr.fill(-1);
  return arr;
}

/**
 * Lazily subdivides a hierarchy surfel node (`Level 1 -> Level 2` or `Level 2 -> Level 3`) directly on the
 * underlying curved 3D mesh triangles inside `node`'s exact voxel cell `[vx*h .. (vx+1)*h]`, preserving
 * 100% partition-of-unity across sibling directional buckets!
 */
function materializeChildSurfels(node, rangeData, instanceCap) {
  if (node.children !== null) return node.children;
  if (node.level >= node.maxLevel || !node.rangeTriIds || node.rangeTriIds.length === 0) {
    node.children = [];
    return node.children;
  }

  const childLevel = node.level + 1;
  const hParent = node.h;
  const hChild = hParent * 0.5;
  const invHParent = 1.0 / hParent;
  const invHChild = 1.0 / hChild;
  const rChild = node.localRadius * 0.52;
  const subStep = hChild * 0.64;
  const needChildTris = childLevel < node.maxLevel;

  const xMin = node.vx * hParent, xMax = xMin + hParent;
  const yMin = node.vy * hParent, yMax = yMin + hParent;
  const zMin = node.vz * hParent, zMax = zMin + hParent;
  const cxBox = 0.5 * (xMin + xMax), hxBox = 0.52 * hParent;
  const cyBox = 0.5 * (yMin + yMax), hyBox = 0.52 * hParent;
  const czBox = 0.5 * (zMin + zMax), hzBox = 0.52 * hParent;

  const siblings = node.voxelSiblings;
  const hasMultipleSiblings = siblings && siblings.length > 1;

  const mesh = rangeData.mesh;
  const pos = mesh.positions;
  const nrm = mesh.normals;
  const validTris = rangeData.validTris;

  // Sub-voxel index in [0..7] -> directional bucket object
  const subBuckets = [null, null, null, null, null, null, null, null];

  for (let idx = 0; idx < node.rangeTriIds.length; idx++) {
    const rIdx = node.rangeTriIds[idx];
    const rt = validTris[rIdx];
    const p = rt.triIdx * 9;

    const ax = pos[p],     ay = pos[p + 1], az = pos[p + 2];
    const bx = pos[p + 3], by = pos[p + 4], bz = pos[p + 5];
    const cx = pos[p + 6], cy = pos[p + 7], cz = pos[p + 8];

    // Fast triangle AABB reject against parent voxel
    if (
      Math.max(ax, bx, cx) < xMin - 1e-5 || Math.min(ax, bx, cx) > xMax + 1e-5 ||
      Math.max(ay, by, cy) < yMin - 1e-5 || Math.min(ay, by, cy) > yMax + 1e-5 ||
      Math.max(az, bz, cz) < zMin - 1e-5 || Math.min(az, bz, cz) > zMax + 1e-5
    ) {
      continue;
    }

    const nSub = Math.min(2048, Math.max(1, Math.ceil(rt.maxEdge / subStep)));
    const sampleWeight = rt.triArea / (nSub * nSub);

    let i0 = 0, i1 = nSub - 1;
    let j0 = 0, j1 = nSub - 1;
    if (rt.hasBary && nSub > 4) {
      const dx = cxBox - ax, dy = cyBox - ay, dz = czBox - az;
      const uMid = dx * rt.invUx + dy * rt.invUy + dz * rt.invUz;
      const uRad = hxBox * Math.abs(rt.invUx) + hyBox * Math.abs(rt.invUy) + hzBox * Math.abs(rt.invUz);
      const vMid = dx * rt.invVx + dy * rt.invVy + dz * rt.invVz;
      const vRad = hxBox * Math.abs(rt.invVx) + hyBox * Math.abs(rt.invVy) + hzBox * Math.abs(rt.invVz);
      if (uMid + uRad < -0.02 || uMid - uRad > 1.02 || vMid + vRad < -0.02 || vMid - vRad > 1.02) {
        continue;
      }
      i0 = Math.max(0, Math.floor((uMid - uRad) * nSub) - 1);
      i1 = Math.min(nSub - 1, Math.ceil((uMid + uRad) * nSub));
      j0 = Math.max(0, Math.floor((vMid - vRad) * nSub) - 1);
      j1 = Math.min(nSub - 1, Math.ceil((vMid + vRad) * nSub));
    }

    const an0 = nrm[p],     an1 = nrm[p + 1], an2 = nrm[p + 2];
    const bn0 = nrm[p + 3], bn1 = nrm[p + 4], bn2 = nrm[p + 5];
    const cn0 = nrm[p + 6], cn1 = nrm[p + 7], cn2 = nrm[p + 8];
    const slot = rt.slot;

    for (let i = i0; i <= i1; i++) {
      const jMax = Math.min(j1, nSub - 1 - i);
      for (let j = j0; j <= jMax; j++) {
        const passes = (i + j < nSub - 1) ? 2 : 1;
        for (let pass = 0; pass < passes; pass++) {
          const off = pass === 0 ? (1.0 / 3.0) : (2.0 / 3.0);
          const u = (i + off) / nSub;
          const v = (j + off) / nSub;
          const w = 1.0 - u - v;

          const sx = w * ax + u * bx + v * cx;
          const sy = w * ay + u * by + v * cy;
          const sz = w * az + u * bz + v * cz;

          // Exact membership in parent integer voxel
          if (
            Math.floor(sx * invHParent) !== node.vx ||
            Math.floor(sy * invHParent) !== node.vy ||
            Math.floor(sz * invHParent) !== node.vz
          ) {
            continue;
          }

          let snx = w * an0 + u * bn0 + v * cn0;
          let sny = w * an1 + u * bn1 + v * cn1;
          let snz = w * an2 + u * bn2 + v * cn2;
          const snLen = Math.hypot(snx, sny, snz);
          if (snLen > 1e-5) {
            snx /= snLen; sny /= snLen; snz /= snLen;
          } else {
            snx = rt.fnx; sny = rt.fny; snz = rt.fnz;
          }

          // Exact spherical Voronoi partition across sibling orientation buckets in parent voxel
          if (hasMultipleSiblings) {
            let bestSib = siblings[0];
            let bestDot = bestSib.lnx * snx + bestSib.lny * sny + bestSib.lnz * snz;
            for (let s = 1; s < siblings.length; s++) {
              const cand = siblings[s];
              const d = cand.lnx * snx + cand.lny * sny + cand.lnz * snz;
              if (d > bestDot) {
                bestDot = d;
                bestSib = cand;
              }
            }
            if (bestSib !== node) continue;
          }

          const cvx = Math.floor(sx * invHChild);
          const cvy = Math.floor(sy * invHChild);
          const cvz = Math.floor(sz * invHChild);
          const octIdx = ((cvx - (node.vx << 1)) & 1) | (((cvy - (node.vy << 1)) & 1) << 1) | (((cvz - (node.vz << 1)) & 1) << 2);

          let b = subBuckets[octIdx];
          if (!b) {
            b = {
              cvx, cvy, cvz,
              wSum: sampleWeight,
              px: sx * sampleWeight,
              py: sy * sampleWeight,
              pz: sz * sampleWeight,
              nx: snx * sampleWeight,
              ny: sny * sampleWeight,
              nz: snz * sampleWeight,
              bestW: sampleWeight,
              slot,
              triSet: needChildTris ? [rIdx] : null,
              lastTri: rIdx,
            };
            subBuckets[octIdx] = b;
          } else {
            b.wSum += sampleWeight;
            b.px += sx * sampleWeight;
            b.py += sy * sampleWeight;
            b.pz += sz * sampleWeight;
            b.nx += snx * sampleWeight;
            b.ny += sny * sampleWeight;
            b.nz += snz * sampleWeight;
            if (sampleWeight > b.bestW) {
              b.bestW = sampleWeight;
              b.slot = slot;
            }
            if (needChildTris && b.lastTri !== rIdx) {
              b.lastTri = rIdx;
              if (!b.triSet.includes(rIdx)) b.triSet.push(rIdx);
            }
          }
        }
      }
    }
  }

  const children = [];
  for (let o = 0; o < 8; o++) {
    const b = subBuckets[o];
    if (!b) continue;
    const invW = 1.0 / Math.max(1e-9, b.wSum);
    const nl = Math.hypot(b.nx, b.ny, b.nz) || 1.0;
    const childNode = {
      lx: b.px * invW,
      ly: b.py * invW,
      lz: b.pz * invW,
      lnx: b.nx / nl,
      lny: b.ny / nl,
      lnz: b.nz / nl,
      localRadius: rChild,
      rawSlot: b.slot,
      level: childLevel,
      maxLevel: node.maxLevel,
      detailPriority: node.detailPriority,
      vx: b.cvx,
      vy: b.cvy,
      vz: b.cvz,
      h: hChild,
      nb: node.nb,
      rangeTriIds: b.triSet ? new Uint32Array(b.triSet) : null,
      voxelSiblings: null,
      children: childLevel >= node.maxLevel ? [] : null,
      poolSlots: makePoolSlots(instanceCap),
    };
    childNode.voxelSiblings = [childNode];
    children.push(childNode);
  }

  // Only subdivide if at least 2 distinct child surfels exist on the surface patch
  if (children.length <= 1) {
    node.children = [];
  } else {
    node.children = children;
  }
  return node.children;
}

/**
 * Builds a 4-Level Nanite-style Surfel Hierarchy (`Level 0` Coarse Roots -> `Level 1` Standard -> lazy `Level 2/3` Fine/Micro)
 * over a triangle range.
 */
function buildHierarchicalSurfelsForRange({
  mesh,
  startTri,
  triCount,
  materialsList,
  baseSpacing,
  baseRadius,
  maxPerVoxel = 6,
  maxSubdivLevel = 3,
  detailPriority = 1.0,
  allowCoarseLevel0 = true,
  instanceCap = 1,
}) {
  const rangeData = prepareSurfaceRangeData(mesh, startTri, triCount, materialsList);
  const pos = mesh.positions;
  const nrm = mesh.normals;
  const validTris = rangeData.validTris;

  const h1 = baseSpacing;
  const invH1 = 1.0 / h1;
  const subStep1 = h1 * 0.66;

  // Map voxelKey -> Array of up to `maxPerVoxel` Level-1 directional buckets
  const voxelMap = new Map();

  for (let rIdx = 0; rIdx < validTris.length; rIdx++) {
    const rt = validTris[rIdx];
    const p = rt.triIdx * 9;

    const ax = pos[p],     ay = pos[p + 1], az = pos[p + 2];
    const bx = pos[p + 3], by = pos[p + 4], bz = pos[p + 5];
    const cx = pos[p + 6], cy = pos[p + 7], cz = pos[p + 8];

    const nSub = Math.min(96, Math.max(1, Math.ceil(rt.maxEdge / subStep1)));
    const sampleWeight = rt.triArea / (nSub * nSub);

    const an0 = nrm[p],     an1 = nrm[p + 1], an2 = nrm[p + 2];
    const bn0 = nrm[p + 3], bn1 = nrm[p + 4], bn2 = nrm[p + 5];
    const cn0 = nrm[p + 6], cn1 = nrm[p + 7], cn2 = nrm[p + 8];
    const slot = rt.slot;

    for (let i = 0; i < nSub; i++) {
      for (let j = 0; j < nSub - i; j++) {
        const passes = (i + j < nSub - 1) ? 2 : 1;
        for (let pass = 0; pass < passes; pass++) {
          const off = pass === 0 ? (1.0 / 3.0) : (2.0 / 3.0);
          const u = (i + off) / nSub;
          const v = (j + off) / nSub;
          const w = 1.0 - u - v;

          const sx = w * ax + u * bx + v * cx;
          const sy = w * ay + u * by + v * cy;
          const sz = w * az + u * bz + v * cz;

          let snx = w * an0 + u * bn0 + v * cn0;
          let sny = w * an1 + u * bn1 + v * cn1;
          let snz = w * an2 + u * bn2 + v * cn2;
          const snLen = Math.hypot(snx, sny, snz);
          if (snLen > 1e-5) {
            snx /= snLen; sny /= snLen; snz /= snLen;
          } else {
            snx = rt.fnx; sny = rt.fny; snz = rt.fnz;
          }

          const vx = Math.floor(sx * invH1);
          const vy = Math.floor(sy * invH1);
          const vz = Math.floor(sz * invH1);
          const voxelKey = ((vx + 16384) * 32768 + (vy + 16384)) * 32768 + (vz + 16384);
          const nb = normalBucket6(snx, sny, snz);

          let list = voxelMap.get(voxelKey);
          if (!list) {
            list = [{
              vx, vy, vz, nb,
              wSum: sampleWeight,
              px: sx * sampleWeight,
              py: sy * sampleWeight,
              pz: sz * sampleWeight,
              nx: snx * sampleWeight,
              ny: sny * sampleWeight,
              nz: snz * sampleWeight,
              bestW: sampleWeight,
              slot,
              triSet: maxSubdivLevel >= 2 ? [rIdx] : null,
              lastTri: rIdx,
            }];
            voxelMap.set(voxelKey, list);
          } else {
            let match = null;
            for (let k = 0; k < list.length; k++) {
              if (list[k].nb === nb) { match = list[k]; break; }
            }
            if (!match && list.length < maxPerVoxel) {
              match = {
                vx, vy, vz, nb,
                wSum: 0, px: 0, py: 0, pz: 0, nx: 0, ny: 0, nz: 0,
                bestW: -1, slot,
                triSet: maxSubdivLevel >= 2 ? [] : null,
                lastTri: -1,
              };
              list.push(match);
            } else if (!match) {
              let bestDot = -2.0;
              match = list[0];
              for (let k = 0; k < list.length; k++) {
                const cand = list[k];
                const d = cand.nx * snx + cand.ny * sny + cand.nz * snz;
                if (d > bestDot) { bestDot = d; match = cand; }
              }
            }
            match.wSum += sampleWeight;
            match.px += sx * sampleWeight;
            match.py += sy * sampleWeight;
            match.pz += sz * sampleWeight;
            match.nx += snx * sampleWeight;
            match.ny += sny * sampleWeight;
            match.nz += snz * sampleWeight;
            if (sampleWeight > match.bestW) {
              match.bestW = sampleWeight;
              match.slot = slot;
            }
            if (match.triSet && match.lastTri !== rIdx) {
              match.lastTri = rIdx;
              if (!match.triSet.includes(rIdx)) match.triSet.push(rIdx);
            }
          }
        }
      }
    }
  }

  // Materialize Level-1 nodes and link voxel siblings for exact Voronoi spherical child partitioning
  const level1Nodes = [];
  for (const list of voxelMap.values()) {
    const sibNodes = [];
    for (let k = 0; k < list.length; k++) {
      const b = list[k];
      const invW = 1.0 / Math.max(1e-9, b.wSum);
      const nl = Math.hypot(b.nx, b.ny, b.nz) || 1.0;
      const node1 = {
        lx: b.px * invW,
        ly: b.py * invW,
        lz: b.pz * invW,
        lnx: b.nx / nl,
        lny: b.ny / nl,
        lnz: b.nz / nl,
        wSum: b.wSum,
        localRadius: baseRadius,
        rawSlot: b.slot,
        level: 1,
        maxLevel: maxSubdivLevel,
        detailPriority,
        vx: b.vx,
        vy: b.vy,
        vz: b.vz,
        h: h1,
        nb: b.nb,
        rangeTriIds: b.triSet ? new Uint32Array(b.triSet) : null,
        voxelSiblings: sibNodes,
        children: maxSubdivLevel <= 1 ? [] : null,
        poolSlots: makePoolSlots(instanceCap),
      };
      sibNodes.push(node1);
      level1Nodes.push(node1);
    }
  }

  if (!allowCoarseLevel0) {
    return {
      roots: level1Nodes,
      baseSurfelCount: level1Nodes.length,
      rangeData,
    };
  }

  // Bottom-up Nanite cluster reduction: aggregate 2x2x2 Level-1 buckets into Level-0 Coarse Macro Roots
  const coarseMap = new Map();
  for (let i = 0; i < level1Nodes.length; i++) {
    const n1 = level1Nodes[i];
    const cvx = n1.vx >> 1;
    const cvy = n1.vy >> 1;
    const cvz = n1.vz >> 1;
    const cKey = ((((cvx + 8192) * 16384 + (cvy + 8192)) * 16384 + (cvz + 8192)) * 8) + n1.nb;
    let group = coarseMap.get(cKey);
    if (!group) {
      group = [];
      coarseMap.set(cKey, group);
    }
    group.push(n1);
  }

  const roots = [];
  const r0 = baseRadius * 2.04;
  for (const group of coarseMap.values()) {
    if (group.length === 1) {
      // Single child needs no coarse wrapper; keep at Level 1 root
      roots.push(group[0]);
      continue;
    }
    let wSum = 0, px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0;
    let bestW = -1, bestSlot = group[0].rawSlot;
    for (let k = 0; k < group.length; k++) {
      const c = group[k];
      const w = c.wSum;
      wSum += w;
      px += c.lx * w;
      py += c.ly * w;
      pz += c.lz * w;
      nx += c.lnx * w;
      ny += c.lny * w;
      nz += c.lnz * w;
      if (w > bestW) {
        bestW = w;
        bestSlot = c.rawSlot;
      }
    }
    const invW = 1.0 / Math.max(1e-9, wSum);
    const nl = Math.hypot(nx, ny, nz) || 1.0;
    roots.push({
      lx: px * invW,
      ly: py * invW,
      lz: pz * invW,
      lnx: nx / nl,
      lny: ny / nl,
      lnz: nz / nl,
      wSum,
      localRadius: r0,
      rawSlot: bestSlot,
      level: 0,
      maxLevel: maxSubdivLevel,
      detailPriority,
      vx: group[0].vx >> 1,
      vy: group[0].vy >> 1,
      vz: group[0].vz >> 1,
      h: h1 * 2.0,
      nb: group[0].nb,
      rangeTriIds: null,
      voxelSiblings: null,
      children: group,
      poolSlots: makePoolSlots(instanceCap),
    });
  }

  return {
    roots,
    baseSurfelCount: level1Nodes.length,
    rangeData,
  };
}

function selectHierarchyParamsForObject(category) {
  switch (category) {
    case "thin_prop":
      // Tripods, hydraulic 4-post lift, pneumatic hoses -> subdivides down to 7.5 cm micro-surfels up close!
      return { baseSpacing: 0.30, baseRadius: 0.74, maxPerVoxel: 3, maxSubdivLevel: 3, detailPriority: 1.38, allowCoarseLevel0: true };
    case "prop":
    case "luminaire_shell":
      // Cinema cameras, fans, tool carts, softboxes -> subdivides down to 8.0 cm micro-surfels up close!
      return { baseSpacing: 0.32, baseRadius: 0.80, maxPerVoxel: 6, maxSubdivLevel: 3, detailPriority: 1.40, allowCoarseLevel0: true };
    case "rigging":
      return { baseSpacing: 0.68, baseRadius: 1.60, maxPerVoxel: 2, maxSubdivLevel: 2, detailPriority: 0.85, allowCoarseLevel0: true };
    case "emissive_architecture":
      // Forest LED stage & V-flags -> subdivides down to 12 cm surfels up close, coarsens to 0.96m far!
      return { baseSpacing: 0.48, baseRadius: 1.24, maxPerVoxel: 4, maxSubdivLevel: 3, detailPriority: 1.12, allowCoarseLevel0: true };
    case "exterior":
      // 150m FIA circuit, kerbs & grandstands -> coarsens far, subdivides near pit exit!
      return { baseSpacing: 4.20, baseRadius: 9.80, maxPerVoxel: 2, maxSubdivLevel: 2, detailPriority: 0.78, allowCoarseLevel0: false };
    case "architecture":
    default:
      // Cyclorama infinity cove, studio walls, ceiling & tiled floor -> 1.08m far -> 0.54m mid -> 0.27m near -> 13.5 cm close-up!
      return { baseSpacing: 0.54, baseRadius: 1.24, maxPerVoxel: 3, maxSubdivLevel: 3, detailPriority: 1.02, allowCoarseLevel0: true };
  }
}

/**
 * Builds the shared 4-Level Nanite Local-Space Surfel Hierarchy for `ControlVehicle`
 * (Level 0: ~52cm -> Level 1: ~26cm -> Level 2: ~13cm -> Level 3: ~6.5cm micro-surfels!).
 */
export function buildVehicleLocalSurfelTemplate(vehicleMesh, defaultMaterialList, densityScale = 1.0) {
  const d = Math.max(0.25, Math.min(3.50, Number(densityScale) || 1.0));
  const invSqrtD = 1.0 / Math.sqrt(d);
  const hierarchy = buildHierarchicalSurfelsForRange({
    mesh: vehicleMesh,
    startTri: 0,
    triCount: vehicleMesh.triangleCount,
    materialsList: defaultMaterialList,
    baseSpacing: 0.25 * invSqrtD,
    baseRadius: 0.49 * invSqrtD,
    maxPerVoxel: 4,
    maxSubdivLevel: 3,
    detailPriority: 1.48,
    allowCoarseLevel0: true,
    instanceCap: 8, // Supports up to 8 independent vehicle instances per lobby
  });
  hierarchy.length = hierarchy.baseSurfelCount;
  return hierarchy;
}

function resetTreePoolSlots(nodes) {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    n.poolSlots.fill(-1);
    if (n.children && n.children.length > 0) {
      resetTreePoolSlots(n.children);
    }
  }
}

/**
 * Compiles the Nanite-Style Adaptive 3D Surfel Hierarchy + 4-Ring Toroidal 3D Clipmap & Global Exterior Anchor
 * for a Lobby, supporting continuous camera-distance subdivision, persistent GPU slot inheritance, and live WASD car motion.
 */
export function compileLobbyWorldSurfels(lobby, vehicleLocalTemplate, densityOptions = {}) {
  const globalDensity = Math.max(0.30, Math.min(2.50, Number(densityOptions.globalDensity) || 1.0));
  const objectDensityMap = densityOptions.objectDensityMap || {};
  const materialsList = lobby.materials.materials;
  const vehicleCount = lobby.vehicles.length;

  // Reset shared vehicle template pool slots cleanly when switching/recompiling lobbies
  resetTreePoolSlots(vehicleLocalTemplate.roots);

  // Global Exterior Anchor Grid (Ring 4) wraps studio perimeter & entire 150m FIA circuit
  const anchorMin = [-82.0, -3.0, -142.0];
  const anchorMax = [82.0, 26.0, 72.0];
  const anchorCellSize = [
    (anchorMax[0] - anchorMin[0]) / AnchorGridDims[0],
    (anchorMax[1] - anchorMin[1]) / AnchorGridDims[1],
    (anchorMax[2] - anchorMin[2]) / AnchorGridDims[2],
  ];
  const anchorInvCell = [1.0 / anchorCellSize[0], 1.0 / anchorCellSize[1], 1.0 / anchorCellSize[2]];
  const anchorHalfDiag = 0.5 * Math.hypot(anchorCellSize[0], anchorCellSize[1], anchorCellSize[2]);

  // Legacy c0 bounds retained for metadata/compatibility
  const c0Min = [
    lobby.worldBounds.min[0] - 1.2,
    lobby.worldBounds.min[1] - 0.6,
    Math.max(-17.5, lobby.worldBounds.min[2] - 1.2),
  ];
  const c0Max = [
    lobby.worldBounds.max[0] + 1.2,
    lobby.worldBounds.max[1] + 0.8,
    lobby.worldBounds.max[2] + 1.2,
  ];
  const c0CellSize = [...ClipmapRingConfigs[0].cellSize];

  // 1. Build 4-Level Nanite Surfel Hierarchies across all semantic object ranges in the static scene
  const staticRangesHierarchy = [];
  let staticBaseCount = 0;
  const objectBreakdown = [
    {
      key: "__vehicles__",
      name: `ControlVehicles (${vehicleCount}× Cars)`,
      category: "vehicle",
      multiplier: Number(objectDensityMap["__vehicles__"] ?? 1.0),
      surfelCount: vehicleCount * vehicleLocalTemplate.baseSurfelCount,
    },
  ];

  for (const range of lobby.objectRanges) {
    const baseParams = selectHierarchyParamsForObject(range.category);
    const objMult = Math.max(0.20, Math.min(3.00, Number(objectDensityMap[range.name] ?? 1.0)));
    const effDensity = Math.max(0.20, Math.min(4.00, globalDensity * objMult));
    const invSqrtEff = 1.0 / Math.sqrt(effDensity);

    const hTree = buildHierarchicalSurfelsForRange({
      mesh: lobby.staticMesh,
      startTri: range.startTri,
      triCount: range.triCount,
      materialsList,
      baseSpacing: baseParams.baseSpacing * invSqrtEff,
      baseRadius: baseParams.baseRadius * invSqrtEff,
      maxPerVoxel: baseParams.maxPerVoxel,
      maxSubdivLevel: baseParams.maxSubdivLevel,
      detailPriority: baseParams.detailPriority,
      allowCoarseLevel0: baseParams.allowCoarseLevel0,
      instanceCap: 1,
    });
    staticRangesHierarchy.push(hTree);
    staticBaseCount += hTree.baseSurfelCount;

    objectBreakdown.push({
      key: range.name,
      name: range.name,
      category: range.category,
      multiplier: objMult,
      surfelCount: hTree.baseSurfelCount,
    });
  }

  // 2. Persistent 65,536-Slot GPU Surfel Pool + Two-Phase Deferred Quarantine State
  const surfelGeometryF32 = new Float32Array(MaxWorldSurfels * 12);
  const freeStack = [];
  for (let s = MaxWorldSurfels - 1; s >= 0; s--) {
    freeStack.push(s);
  }

  const activeVehSlots = new Uint32Array(MaxWorldSurfels);
  const activeStaticSlots = new Uint32Array(MaxWorldSurfels);
  const spawnCmdsU32 = new Uint32Array(MaxWorldSurfels * 4);
  const retiredSlots = [];
  let highWaterSlot = 0;
  let activeSurfelCount = 0;
  let budgetGovernorScale = 1.0;

  // Toroidal Clipmap Ring state & CSR scratch buffers
  const ringOrigins = [
    new Int32Array([999999, 999999, 999999, ClipmapRingConfigs[0].baseCell]),
    new Int32Array([999999, 999999, 999999, ClipmapRingConfigs[1].baseCell]),
    new Int32Array([999999, 999999, 999999, ClipmapRingConfigs[2].baseCell]),
    new Int32Array([999999, 999999, 999999, ClipmapRingConfigs[3].baseCell]),
  ];
  const ringHalfDiags = ClipmapRingConfigs.map(
    (c) => 0.5 * Math.hypot(c.cellSize[0], c.cellSize[1], c.cellSize[2])
  );

  const cellCounts = new Uint32Array(TotalGridCells);
  const cellWriteHead = new Uint32Array(TotalGridCells);
  const cellHeaderU32 = new Uint32Array(TotalGridCells * 2);
  let cellSurfelIndicesU32 = new Uint32Array(MaxWorldSurfels * 14);
  let packedGridWords = new Uint32Array(TotalGridCells * 2 + MaxWorldSurfels * 14);

  const lodCounts = new Uint32Array(4);
  const ringSurfelCounts = new Uint32Array(5);
  let cumulativeToroidalScrollCells = 0;

  // Camera early-out tracking
  let lastCamX = 1e9, lastCamY = 1e9, lastCamZ = 1e9;
  let lastFovDeg = -1;
  let lastAdaptiveEnabled = null;
  let lastAdaptiveScale = -1;

  const writeSurfelRecord = (slot, px, py, pz, radius, nx, ny, nz, blendW, matSlot, instanceIdx, lodLevel) => {
    const mat = materialsList[matSlot] || materialsList[0];
    const diffScale = 1.0 - (mat.metalness || 0.0) * 0.92;
    const b = slot * 12;
    surfelGeometryF32[b + 0]  = px;
    surfelGeometryF32[b + 1]  = py;
    surfelGeometryF32[b + 2]  = pz;
    surfelGeometryF32[b + 3]  = radius;

    surfelGeometryF32[b + 4]  = nx;
    surfelGeometryF32[b + 5]  = ny;
    surfelGeometryF32[b + 6]  = nz;
    surfelGeometryF32[b + 7]  = blendW;

    surfelGeometryF32[b + 8]  = mat.albedo[0] * diffScale;
    surfelGeometryF32[b + 9]  = mat.albedo[1] * diffScale;
    surfelGeometryF32[b + 10] = mat.albedo[2] * diffScale;
    surfelGeometryF32[b + 11] = packMetaF32(matSlot, instanceIdx, lodLevel);
  };

  // Scratch array of up to 3 inherited source GPU slots during retire/peek
  const _inhSrc = new Uint32Array(3);
  let _inhCount = 0;

  function collectAndRetireSubtree(subNode, instSlotIdx) {
    const sl = subNode.poolSlots[instSlotIdx];
    if (sl !== -1) {
      if (_inhCount < 3) {
        _inhSrc[_inhCount++] = sl >>> 0;
      }
      retiredSlots.push(sl);
      subNode.poolSlots[instSlotIdx] = -1;
    }
    const ch = subNode.children;
    if (ch && ch.length > 0) {
      for (let i = 0; i < ch.length; i++) {
        collectAndRetireSubtree(ch[i], instSlotIdx);
      }
    }
  }

  function peekActiveSubtreeSlots(subNode, instSlotIdx) {
    const sl = subNode.poolSlots[instSlotIdx];
    if (sl !== -1 && _inhCount < 3) {
      _inhSrc[_inhCount++] = sl >>> 0;
    }
    const ch = subNode.children;
    if (_inhCount < 3 && ch && ch.length > 0) {
      for (let i = 0; i < ch.length && _inhCount < 3; i++) {
        peekActiveSubtreeSlots(ch[i], instSlotIdx);
      }
    }
  }

  function splatSlotsIntoToroidalClipmap(slotsArr, count, populateIndices) {
    const NX = ClipmapRingDims[0], NY = ClipmapRingDims[1], NZ = ClipmapRingDims[2];
    const ANX = AnchorGridDims[0], ANY = AnchorGridDims[1], ANZ = AnchorGridDims[2];

    for (let idx = 0; idx < count; idx++) {
      const s = slotsArr[idx];
      const b = s * 12;
      const px = surfelGeometryF32[b + 0];
      const py = surfelGeometryF32[b + 1];
      const pz = surfelGeometryF32[b + 2];
      const rawR = surfelGeometryF32[b + 3];
      if (rawR <= 0.0) continue;
      const nx = surfelGeometryF32[b + 4];
      const ny = surfelGeometryF32[b + 5];
      const nz = surfelGeometryF32[b + 6];

      let coveredByCore = false;

      // Splat into concentric Camera-Centered Toroidal 3D Clipmap Rings 0..3
      for (let r = 0; r < ClipmapRingCount; r++) {
        if (coveredByCore) break;
        const cfg = ClipmapRingConfigs[r];
        if (rawR > cfg.maxRad) continue;

        const cx = cfg.cellSize[0], cy = cfg.cellSize[1], cz = cfg.cellSize[2];
        const invCx = 1.0 / cx, invCy = 1.0 / cy, invCz = 1.0 / cz;
        const orig = ringOrigins[r];
        const ox = orig[0], oy = orig[1], oz = orig[2];
        const minX = ox * cx, maxX = (ox + NX) * cx;
        const minY = oy * cy, maxY = (oy + NY) * cy;
        const minZ = oz * cz, maxZ = (oz + NZ) * cz;

        const rad = rawR * cfg.inflate;
        if (
          px + rad < minX || px - rad > maxX ||
          py + rad < minY || py - rad > maxY ||
          pz + rad < minZ || pz - rad > maxZ
        ) {
          continue;
        }

        const vx0 = Math.max(ox, Math.floor((px - rad) * invCx));
        const vx1 = Math.min(ox + NX - 1, Math.floor((px + rad) * invCx));
        const vy0 = Math.max(oy, Math.floor((py - rad) * invCy));
        const vy1 = Math.min(oy + NY - 1, Math.floor((py + rad) * invCy));
        const vz0 = Math.max(oz, Math.floor((pz - rad) * invCz));
        const vz1 = Math.min(oz + NZ - 1, Math.floor((pz + rad) * invCz));

        const halfDiag = ringHalfDiags[r];
        const maxPlaneDist = halfDiag + 0.36 * rad;
        const rSq = (rad + halfDiag) * (rad + halfDiag);
        const baseCell = cfg.baseCell;

        if (!populateIndices) {
          ringSurfelCounts[r]++;
        }

        for (let vz = vz0; vz <= vz1; vz++) {
          const czWorld = (vz + 0.5) * cz - pz;
          const tzOff = (vz & 31) << 4; // (tz * 16)
          for (let vy = vy0; vy <= vy1; vy++) {
            const cyWorld = (vy + 0.5) * cy - py;
            const yzSq = cyWorld * cyWorld + czWorld * czWorld;
            if (yzSq > rSq) continue;
            const tyzOff = (tzOff + (vy & 15)) << 5; // ((tz * 16 + ty) * 32)
            for (let vx = vx0; vx <= vx1; vx++) {
              const cxWorld = (vx + 0.5) * cx - px;
              if (cxWorld * cxWorld + yzSq > rSq) continue;
              if (Math.abs(cxWorld * nx + cyWorld * ny + czWorld * nz) > maxPlaneDist) continue;

              const cellIdx = baseCell + tyzOff + (vx & 31);
              if (!populateIndices) {
                cellCounts[cellIdx]++;
              } else {
                cellSurfelIndicesU32[cellWriteHead[cellIdx]++] = s;
              }
            }
          }
        }

        // Check if surfel's entire support sphere lies strictly inside this ring's inner 72% core (margin >= 14% > shader's 13% blend!)
        const mx = 0.14 * NX * cx;
        const my = 0.14 * NY * cy;
        const mz = 0.14 * NZ * cz;
        if (
          px - rad >= minX + mx && px + rad <= maxX - mx &&
          py - rad >= minY + my && py + rad <= maxY - my &&
          pz - rad >= minZ + mz && pz + rad <= maxZ - mz
        ) {
          coveredByCore = true;
        }
      }

      // Splat uncovered / perimeter / exterior circuit surfels into Ring 4 (Global Exterior Anchor Grid)
      if (!coveredByCore) {
        const r4 = rawR * 1.24;
        if (
          px + r4 >= anchorMin[0] && px - r4 <= anchorMax[0] &&
          py + r4 >= anchorMin[1] && py - r4 <= anchorMax[1] &&
          pz + r4 >= anchorMin[2] && pz - r4 <= anchorMax[2]
        ) {
          if (!populateIndices) {
            ringSurfelCounts[4]++;
          }
          const x0 = Math.max(0, Math.floor((px - r4 - anchorMin[0]) * anchorInvCell[0]));
          const x1 = Math.min(ANX - 1, Math.floor((px + r4 - anchorMin[0]) * anchorInvCell[0]));
          const y0 = Math.max(0, Math.floor((py - r4 - anchorMin[1]) * anchorInvCell[1]));
          const y1 = Math.min(ANY - 1, Math.floor((py + r4 - anchorMin[1]) * anchorInvCell[1]));
          const z0 = Math.max(0, Math.floor((pz - r4 - anchorMin[2]) * anchorInvCell[2]));
          const z1 = Math.min(ANZ - 1, Math.floor((pz + r4 - anchorMin[2]) * anchorInvCell[2]));
          const maxPlaneDist4 = anchorHalfDiag + 0.38 * r4;
          const r4Sq = (r4 + anchorHalfDiag) * (r4 + anchorHalfDiag);

          for (let z = z0; z <= z1; z++) {
            const czWorld = anchorMin[2] + (z + 0.5) * anchorCellSize[2] - pz;
            const zOff = z * ANY;
            for (let y = y0; y <= y1; y++) {
              const cyWorld = anchorMin[1] + (y + 0.5) * anchorCellSize[1] - py;
              const yzSq = cyWorld * cyWorld + czWorld * czWorld;
              if (yzSq > r4Sq) continue;
              const yzOff = (zOff + y) * ANX;
              for (let x = x0; x <= x1; x++) {
                const cxWorld = anchorMin[0] + (x + 0.5) * anchorCellSize[0] - px;
                if (cxWorld * cxWorld + yzSq > r4Sq) continue;
                if (Math.abs(cxWorld * nx + cyWorld * ny + czWorld * nz) > maxPlaneDist4) continue;

                const cellIdx = AnchorBaseCell + yzOff + x;
                if (!populateIndices) {
                  cellCounts[cellIdx]++;
                } else {
                  cellSurfelIndicesU32[cellWriteHead[cellIdx]++] = s;
                }
              }
            }
          }
        }
      }
    }
  }

  /**
   * Evaluates the continuous Nanite Surfel Hierarchy cut around `cameraPos` and updates the 4-Ring Toroidal 3D Clipmap!
   */
  function syncCameraAdaptiveSurfels({
    cameraPos = [5.75, 1.62, 6.45],
    fovDeg = 36.0,
    vehiclesList = lobby.vehicles,
    adaptiveEnabled = true,
    adaptiveDetailScale = 1.0,
    forceUpdate = false,
    vehiclesDirty = false,
  } = {}) {
    const camX = cameraPos[0], camY = cameraPos[1], camZ = cameraPos[2];
    const detailScale = Math.max(0.35, Math.min(2.60, Number(adaptiveDetailScale) || 1.0));
    const camMovedSq = (camX - lastCamX) ** 2 + (camY - lastCamY) ** 2 + (camZ - lastCamZ) ** 2;

    if (
      !forceUpdate &&
      !vehiclesDirty &&
      camMovedSq < 0.055 * 0.055 &&
      Math.abs(fovDeg - lastFovDeg) < 0.12 &&
      adaptiveEnabled === lastAdaptiveEnabled &&
      Math.abs(detailScale - lastAdaptiveScale) < 1e-4
    ) {
      return {
        updated: false,
        spawnCount: 0,
        spawnCmdsU32: spawnCmdsU32.subarray(0, 0),
        packedGridWords: packedGridWords.subarray(0, TotalGridCells * 2 + stateObj.lastTotalEntries),
        headerWordCount: TotalGridCells * 2,
        totalEntries: stateObj.lastTotalEntries,
        activeSurfels: activeSurfelCount,
        highWaterSlot,
        ringOrigins,
        lodCounts,
        ringSurfelCounts,
        toroidalScrollCells: 0,
        cumulativeToroidalScrollCells,
      };
    }

    lastCamX = camX; lastCamY = camY; lastCamZ = camZ;
    lastFovDeg = fovDeg;
    lastAdaptiveEnabled = adaptiveEnabled;
    lastAdaptiveScale = detailScale;

    // 1. Snap 4 Concentric Toroidal 3D Clipmap Rings to integer world voxels around cameraPos
    let scrollDeltaThisCut = 0;
    for (let r = 0; r < ClipmapRingCount; r++) {
      const cfg = ClipmapRingConfigs[r];
      const newOx = Math.floor(camX / cfg.cellSize[0]) - (ClipmapRingDims[0] >> 1);
      const newOy = Math.floor(camY / cfg.cellSize[1]) - (ClipmapRingDims[1] >> 1);
      const newOz = Math.floor(camZ / cfg.cellSize[2]) - (ClipmapRingDims[2] >> 1);
      const orig = ringOrigins[r];
      if (orig[0] !== 999999) {
        scrollDeltaThisCut += Math.abs(newOx - orig[0]) + Math.abs(newOy - orig[1]) + Math.abs(newOz - orig[2]);
      }
      orig[0] = newOx;
      orig[1] = newOy;
      orig[2] = newOz;
    }
    cumulativeToroidalScrollCells += scrollDeltaThisCut;

    // 2. Nanite Screen-Space Projected Spacing Metric + Continuous Smoothstep Split Band
    const halfFovTan = Math.tan(Math.max(10.0, Math.min(120.0, fovDeg)) * (Math.PI / 360.0));
    const projScale = (detailScale / Math.max(0.12, halfFovTan)) / budgetGovernorScale;
    const tauLow = 0.28;
    const tauHigh = 0.38;
    const invTauSpan = 1.0 / (tauHigh - tauLow);

    let vehActiveLen = 0;
    let staticActiveLen = 0;
    let spawnCount = 0;
    retiredSlots.length = 0;
    lodCounts.fill(0);
    ringSurfelCounts.fill(0);

    // Current transform registers (avoid per-node object allocations!)
    let curIsVehicle = false;
    let curTx = 0, curTy = 0, curTz = 0;
    let curCosY = 1, curSinY = 0, curScale = 1;
    let curPaintSlot = 0, curCaliperSlot = 0;
    let curInstanceIdx = 0;
    let curInstSlotIdx = 0;
    let curRangeData = null;
    let curInstanceCap = 1;

    function activateSelf(node, wx, wy, wz, wRad, wnx, wny, wnz, matSlot, blendW, s0, s1, s2) {
      let slot = node.poolSlots[curInstSlotIdx];
      if (slot === -1) {
        if (freeStack.length === 0) return -1;
        slot = freeStack.pop();
        node.poolSlots[curInstSlotIdx] = slot;

        const sb = spawnCount * 4;
        spawnCmdsU32[sb + 0] = slot >>> 0;
        spawnCmdsU32[sb + 1] = s0 >>> 0;
        spawnCmdsU32[sb + 2] = s1 >>> 0;
        spawnCmdsU32[sb + 3] = s2 >>> 0;
        spawnCount++;
      }

      writeSurfelRecord(slot, wx, wy, wz, wRad, wnx, wny, wnz, blendW, matSlot, curInstanceIdx, node.level);
      if (curIsVehicle) {
        activeVehSlots[vehActiveLen++] = slot;
      } else {
        activeStaticSlots[staticActiveLen++] = slot;
      }
      lodCounts[Math.min(3, node.level)]++;
      if (slot + 1 > highWaterSlot) highWaterSlot = slot + 1;
      return slot;
    }

    function visitNode(node, weightFromAbove, activeAncestorSlot) {
      let wx, wy, wz, wnx, wny, wnz, wRad, matSlot;
      if (curIsVehicle) {
        const sx = node.lx * curScale;
        const sy = node.ly * curScale;
        const sz = node.lz * curScale;
        wx = curTx + sx * curCosY + sz * curSinY;
        wy = curTy + sy;
        wz = curTz - sx * curSinY + sz * curCosY;
        wnx = node.lnx * curCosY + node.lnz * curSinY;
        wny = node.lny;
        wnz = -node.lnx * curSinY + node.lnz * curCosY;
        wRad = node.localRadius * curScale;
        matSlot = node.rawSlot;
        if (matSlot === VehicleBodyPaintSentinel) matSlot = curPaintSlot;
        else if (matSlot === VehicleBrakeCaliperSentinel) matSlot = curCaliperSlot;
      } else {
        wx = node.lx; wy = node.ly; wz = node.lz;
        wnx = node.lnx; wny = node.lny; wnz = node.lnz;
        wRad = node.localRadius;
        matSlot = node.rawSlot;
      }

      // Compute continuous split factor t in [0..1]
      let t = 0.0;
      if (!adaptiveEnabled) {
        if (node.level === 0 && node.children && node.children.length > 0) {
          t = 1.0;
        }
      } else if (node.level < node.maxLevel) {
        const dx = wx - camX, dy = wy - camY, dz = wz - camZ;
        const dist = Math.max(0.20, Math.hypot(dx, dy, dz));
        const wSpacing = node.h * (curIsVehicle ? curScale : 1.0);
        const rho = (wSpacing * projScale * node.detailPriority) / dist;

        if (rho > tauLow) {
          // Guard pool reserve so fresh L2/L3 subdivisions always leave generous disjoint-quarantine headroom
          const minReserve = node.level >= 1 ? 18000 : 2048;
          if (freeStack.length < minReserve && (!node.children || node.children.length === 0 || node.children[0].poolSlots[curInstSlotIdx] === -1)) {
            t = 0.0;
          } else {
            if (node.children === null) {
              materializeChildSurfels(node, curRangeData, curInstanceCap);
            }
            if (node.children.length > 0) {
              if (rho >= tauHigh) {
                t = 1.0;
              } else {
                const u = (rho - tauLow) * invTauSpan;
                t = u * u * (3.0 - 2.0 * u);
              }
            }
          }
        }
      }

      if (t <= 0.002) {
        // Coarse node only: retire any previously-active descendants and inherit their converged SH1 if merging!
        _inhCount = 0;
        if (node.children && node.children.length > 0) {
          for (let i = 0; i < node.children.length; i++) {
            collectAndRetireSubtree(node.children[i], curInstSlotIdx);
          }
        }
        const s0 = _inhCount >= 1 ? _inhSrc[0] : activeAncestorSlot;
        const s1 = _inhCount >= 2 ? _inhSrc[1] : 0xffffffff;
        const s2 = _inhCount >= 3 ? _inhSrc[2] : 0xffffffff;
        activateSelf(node, wx, wy, wz, wRad, wnx, wny, wnz, matSlot, weightFromAbove, s0, s1, s2);
        return;
      }

      if (t >= 0.998) {
        // Fully subdivided into children: retire self (passing self's previously-active slot down for child warm inheritance!)
        const prevSelfSlot = node.poolSlots[curInstSlotIdx];
        const nextAncestor = prevSelfSlot !== -1 ? (prevSelfSlot >>> 0) : activeAncestorSlot;
        if (prevSelfSlot !== -1) {
          retiredSlots.push(prevSelfSlot);
          node.poolSlots[curInstSlotIdx] = -1;
        }
        const ch = node.children;
        for (let i = 0; i < ch.length; i++) {
          visitNode(ch[i], weightFromAbove, nextAncestor);
        }
        return;
      }

      // Smooth Nanite Crossfade Band (0.002 < t < 0.998): BOTH parent (1 - t) AND children (t) contribute seamlessly!
      const prevSelfSlot = node.poolSlots[curInstSlotIdx];
      const wasSelfActive = prevSelfSlot !== -1;
      let s0 = activeAncestorSlot, s1 = 0xffffffff, s2 = 0xffffffff;
      if (!wasSelfActive) {
        _inhCount = 0;
        for (let i = 0; i < node.children.length && _inhCount < 3; i++) {
          peekActiveSubtreeSlots(node.children[i], curInstSlotIdx);
        }
        if (_inhCount >= 1) s0 = _inhSrc[0];
        if (_inhCount >= 2) s1 = _inhSrc[1];
        if (_inhCount >= 3) s2 = _inhSrc[2];
      }

      activateSelf(node, wx, wy, wz, wRad, wnx, wny, wnz, matSlot, weightFromAbove * (1.0 - t), s0, s1, s2);

      // Strictly pass ONLY slots that were already active in frame F-1 so {dstSlots} and {srcSlots} stay 100% disjoint!
      const childAncestor = wasSelfActive ? (prevSelfSlot >>> 0) : activeAncestorSlot;
      const childWeight = weightFromAbove * t;
      const ch = node.children;
      for (let i = 0; i < ch.length; i++) {
        visitNode(ch[i], childWeight, childAncestor);
      }
    }

    // 3a. Evaluate Dynamic ControlVehicle Hierarchies First (so vehicles always sit at the front of every CSR cell!)
    curIsVehicle = true;
    curRangeData = vehicleLocalTemplate.rangeData;
    curInstanceCap = 8;
    const vehRoots = vehicleLocalTemplate.roots;
    for (let vIdx = 0; vIdx < vehiclesList.length; vIdx++) {
      const veh = vehiclesList[vIdx];
      curInstSlotIdx = vIdx;
      curInstanceIdx = 1 + vIdx;
      curCosY = Math.cos(veh.yawRad);
      curSinY = Math.sin(veh.yawRad);
      curTx = veh.translation[0];
      curTy = veh.translation[1];
      curTz = veh.translation[2];
      curScale = veh.scale;
      curPaintSlot = veh.bodyPaintSlot;
      curCaliperSlot = veh.caliperSlot;

      for (let r = 0; r < vehRoots.length; r++) {
        visitNode(vehRoots[r], 1.0, 0xffffffff);
      }
    }

    // 3b. Evaluate Static Studio / Soundstage / Garage / Exterior Hierarchies
    curIsVehicle = false;
    curInstSlotIdx = 0;
    curInstanceIdx = 0;
    curInstanceCap = 1;
    for (let g = 0; g < staticRangesHierarchy.length; g++) {
      const hGroup = staticRangesHierarchy[g];
      curRangeData = hGroup.rangeData;
      const roots = hGroup.roots;
      for (let r = 0; r < roots.length; r++) {
        visitNode(roots[r], 1.0, 0xffffffff);
      }
    }

    // 4. Quarantine Completion: deactivate retired slots & return them to freeStack for subsequent frames
    for (let i = 0; i < retiredSlots.length; i++) {
      const rSlot = retiredSlots[i];
      surfelGeometryF32[rSlot * 12 + 3] = 0.0; // radius = 0 -> skipped in 1 instruction by SurfelRadiosityIntegrate!
      freeStack.push(rSlot);
    }
    if (retiredSlots.length > 0) {
      freeStack.sort((a, b) => b - a);
    }
    while (highWaterSlot > 0 && surfelGeometryF32[(highWaterSlot - 1) * 12 + 3] <= 0.0) {
      highWaterSlot--;
    }

    activeSurfelCount = vehActiveLen + staticActiveLen;

    // Gentle Nanite budget governor keeps steady-state active surfels comfortably within TargetAdaptiveSurfelBudget
    if (adaptiveEnabled) {
      if (activeSurfelCount > TargetAdaptiveSurfelBudget) {
        budgetGovernorScale = Math.min(2.2, budgetGovernorScale * 1.06);
      } else if (activeSurfelCount < TargetAdaptiveSurfelBudget * 0.78 && budgetGovernorScale > 1.0) {
        budgetGovernorScale = Math.max(1.0, budgetGovernorScale * 0.96);
      }
    } else {
      budgetGovernorScale = 1.0;
    }

    // 5. Two-Pass CSR Splatting into 4-Ring Toroidal 3D Clipmap + Global Exterior Anchor Grid
    cellCounts.fill(0);
    splatSlotsIntoToroidalClipmap(activeVehSlots, vehActiveLen, false);
    splatSlotsIntoToroidalClipmap(activeStaticSlots, staticActiveLen, false);

    let runningOffset = 0;
    for (let c = 0; c < TotalGridCells; c++) {
      const cnt = cellCounts[c];
      cellWriteHead[c] = runningOffset;
      cellHeaderU32[c * 2] = runningOffset;
      cellHeaderU32[c * 2 + 1] = cnt;
      runningOffset += cnt;
    }

    if (runningOffset > cellSurfelIndicesU32.length) {
      cellSurfelIndicesU32 = new Uint32Array(Math.ceil(runningOffset * 1.25));
    }

    // Vehicles splatted FIRST in every cell!
    splatSlotsIntoToroidalClipmap(activeVehSlots, vehActiveLen, true);
    splatSlotsIntoToroidalClipmap(activeStaticSlots, staticActiveLen, true);

    const headerWordCount = TotalGridCells * 2;
    const neededWords = headerWordCount + runningOffset;
    if (neededWords > packedGridWords.length) {
      packedGridWords = new Uint32Array(Math.ceil(neededWords * 1.2));
    }
    packedGridWords.set(cellHeaderU32, 0);
    packedGridWords.set(cellSurfelIndicesU32.subarray(0, runningOffset), headerWordCount);

    stateObj.totalSurfels = activeSurfelCount;
    stateObj.highWaterSlot = Math.max(1, highWaterSlot);
    stateObj.lastTotalEntries = runningOffset;

    return {
      updated: true,
      spawnCount,
      spawnCmdsU32: spawnCmdsU32.subarray(0, spawnCount * 4),
      packedGridWords: packedGridWords.subarray(0, neededWords),
      headerWordCount,
      totalEntries: runningOffset,
      activeSurfels: activeSurfelCount,
      highWaterSlot: stateObj.highWaterSlot,
      ringOrigins,
      lodCounts,
      ringSurfelCounts,
      toroidalScrollCells: scrollDeltaThisCut,
      cumulativeToroidalScrollCells,
    };
  }

  function syncDynamicVehiclesAndGrid(vehiclesList) {
    return syncCameraAdaptiveSurfels({
      cameraPos: [lastCamX < 1e8 ? lastCamX : 5.75, lastCamY < 1e8 ? lastCamY : 1.62, lastCamZ < 1e8 ? lastCamZ : 6.45],
      fovDeg: lastFovDeg > 0 ? lastFovDeg : 36.0,
      vehiclesList,
      adaptiveEnabled: lastAdaptiveEnabled ?? true,
      adaptiveDetailScale: lastAdaptiveScale > 0 ? lastAdaptiveScale : 1.0,
      vehiclesDirty: true,
    });
  }

  const defaultPreset = (lobby.cameraPresets && lobby.cameraPresets[0]) || { position: [5.75, 1.62, 6.45], fovDeg: 36.0 };
  const stateObj = {
    totalSurfels: 0,
    highWaterSlot: 1,
    lastTotalEntries: 0,
    staticCount: staticBaseCount,
    perVehicleCount: vehicleLocalTemplate.baseSurfelCount,
    c0Min,
    c0Max,
    c0CellSize,
    c1Min: anchorMin,
    c1Max: anchorMax,
    c1CellSize: anchorCellSize,
    ringConfigs: ClipmapRingConfigs,
    ringOrigins,
    lodCounts,
    ringSurfelCounts,
    surfelGeometryF32,
    objectBreakdown,
    initialGrid: null,
    syncCameraAdaptiveSurfels,
    syncDynamicVehiclesAndGrid,
  };

  stateObj.initialGrid = syncCameraAdaptiveSurfels({
    cameraPos: defaultPreset.position,
    fovDeg: defaultPreset.fovDeg ?? 36.0,
    vehiclesList: lobby.vehicles,
    adaptiveEnabled: densityOptions.adaptiveEnabled ?? true,
    adaptiveDetailScale: densityOptions.adaptiveDetailScale ?? 1.0,
    forceUpdate: true,
  });

  return stateObj;
}
