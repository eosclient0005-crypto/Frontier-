/*====================================================================================================================================
                                                      STUDIOKITPROPLOADER.JS
====================================================================================================================================*/
// Decodes SolidArc-generated glTF 2.0 binary (.glb) studio props from Content/Geometry/StudioKit/ into indexed-expanded
// Y-up triangle buffers with smooth CAD normals, mapped PBR StudioMaterialCode slots, composite sub-part assembly,
// and persistent session BLAS4 sharing across studio switches.

import { resolveStudioKitMaterialSlot, StudioMaterialRegister } from "../Levels/StudioMaterialPalette.js";
import { buildMeshBlas4 } from "./WideBoundingVolumeHierarchy.js";

const DEG2RAD = Math.PI / 180.0;

function quatToMat3(q) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    1 - (yy + zz), xy + wz,       xz - wy,
    xy - wz,       1 - (xx + zz), yz + wx,
    xz + wy,       yz - wx,       1 - (xx + yy),
  ];
}

function mulMat4(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function nodeLocalMat4(nd) {
  if (nd.matrix && nd.matrix.length === 16) {
    return Float64Array.from(nd.matrix);
  }
  const t = nd.translation || [0, 0, 0];
  const r = nd.rotation || [0, 0, 0, 1];
  const s = nd.scale || [1, 1, 1];
  const m3 = quatToMat3(r);
  return Float64Array.of(
    m3[0] * s[0], m3[1] * s[0], m3[2] * s[0], 0,
    m3[3] * s[1], m3[4] * s[1], m3[5] * s[1], 0,
    m3[6] * s[2], m3[7] * s[2], m3[8] * s[2], 0,
    t[0],         t[1],         t[2],         1
  );
}

/**
 * Decodes a binary glTF 2.0 (.glb) buffer produced by Automation/StudioKit/BuildStudioKit.py.
 */
export function decodeStudioKitGlbBuffer(arrayBuffer) {
  const u8 = arrayBuffer instanceof Uint8Array
    ? arrayBuffer
    : new Uint8Array(arrayBuffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

  const magic = dv.getUint32(0, true);
  if (magic !== 0x46546c67) {
    throw new Error(`Invalid GLB header magic: 0x${magic.toString(16)}`);
  }
  const jsonLen = dv.getUint32(12, true);
  const jsonText = new TextDecoder("utf-8").decode(new Uint8Array(u8.buffer, u8.byteOffset + 20, jsonLen));
  const doc = JSON.parse(jsonText);
  const binStart = u8.byteOffset + 20 + jsonLen + 8;

  const nodes = doc.nodes || [];
  const meshes = doc.meshes || [];
  const materials = doc.materials || [];
  const accessors = doc.accessors || [];
  const views = doc.bufferViews || [];
  const rootIndices = (doc.scenes && doc.scenes[doc.scene ?? 0]?.nodes) || [0];

  const matSlots = materials.map((m) => resolveStudioKitMaterialSlot(m.name));

  let totalTris = 0;
  const countNode = (nIdx) => {
    const nd = nodes[nIdx];
    if (!nd) return;
    if (nd.mesh !== undefined && meshes[nd.mesh]) {
      for (const prim of meshes[nd.mesh].primitives) {
        if (prim.indices !== undefined) {
          totalTris += Math.floor(accessors[prim.indices].count / 3);
        } else if (prim.attributes?.POSITION !== undefined) {
          totalTris += Math.floor(accessors[prim.attributes.POSITION].count / 3);
        }
      }
    }
    for (const ch of (nd.children || [])) countNode(ch);
  };
  for (const r of rootIndices) countNode(r);

  const positions = new Float32Array(totalTris * 9);
  const normals = new Float32Array(totalTris * 9);
  const materialSlots = new Uint16Array(totalTris);
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let cursor = 0;

  const readVec3Array = (accIdx) => {
    const acc = accessors[accIdx];
    const bv = views[acc.bufferView];
    const byteOff = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    return new Float32Array(u8.buffer, byteOff, acc.count * 3);
  };

  const readIndexArray = (accIdx) => {
    const acc = accessors[accIdx];
    const bv = views[acc.bufferView];
    const byteOff = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    if (acc.componentType === 5125) return new Uint32Array(u8.buffer, byteOff, acc.count);
    if (acc.componentType === 5123) return new Uint16Array(u8.buffer, byteOff, acc.count);
    return new Uint8Array(u8.buffer, byteOff, acc.count);
  };

  const emitNode = (nIdx, parentMat) => {
    const nd = nodes[nIdx];
    if (!nd) return;
    const worldMat = mulMat4(parentMat, nodeLocalMat4(nd));
    const m00 = worldMat[0], m01 = worldMat[1], m02 = worldMat[2];
    const m10 = worldMat[4], m11 = worldMat[5], m12 = worldMat[6];
    const m20 = worldMat[8], m21 = worldMat[9], m22 = worldMat[10];
    const tx  = worldMat[12], ty = worldMat[13], tz = worldMat[14];

    if (nd.mesh !== undefined && meshes[nd.mesh]) {
      for (const prim of meshes[nd.mesh].primitives) {
        const pArr = readVec3Array(prim.attributes.POSITION);
        const nArr = prim.attributes.NORMAL !== undefined ? readVec3Array(prim.attributes.NORMAL) : null;
        const idxArr = prim.indices !== undefined ? readIndexArray(prim.indices) : null;
        const triCount = idxArr ? Math.floor(idxArr.length / 3) : Math.floor(pArr.length / 9);
        const slot = prim.material !== undefined ? matSlots[prim.material] : matSlots[0] ?? 5;

        for (let t = 0; t < triCount; t++) {
          const i0 = idxArr ? idxArr[t * 3]     : (t * 3);
          const i1 = idxArr ? idxArr[t * 3 + 1] : (t * 3 + 1);
          const i2 = idxArr ? idxArr[t * 3 + 2] : (t * 3 + 2);

          const b = cursor * 9;
          const verts = [i0, i1, i2];
          for (let v = 0; v < 3; v++) {
            const pOff = verts[v] * 3;
            const lx = pArr[pOff], ly = pArr[pOff + 1], lz = pArr[pOff + 2];
            const wx = m00 * lx + m10 * ly + m20 * lz + tx;
            const wy = m01 * lx + m11 * ly + m21 * lz + ty;
            const wz = m02 * lx + m12 * ly + m22 * lz + tz;
            positions[b + v * 3]     = wx;
            positions[b + v * 3 + 1] = wy;
            positions[b + v * 3 + 2] = wz;
            if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
            if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
            if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;

            if (nArr) {
              const nx0 = nArr[pOff], ny0 = nArr[pOff + 1], nz0 = nArr[pOff + 2];
              let nx = m00 * nx0 + m10 * ny0 + m20 * nz0;
              let ny = m01 * nx0 + m11 * ny0 + m21 * nz0;
              let nz = m02 * nx0 + m12 * ny0 + m22 * nz0;
              const nl = Math.hypot(nx, ny, nz) || 1.0;
              normals[b + v * 3]     = nx / nl;
              normals[b + v * 3 + 1] = ny / nl;
              normals[b + v * 3 + 2] = nz / nl;
            }
          }

          if (!nArr) {
            const ax = positions[b + 3] - positions[b],     ay = positions[b + 4] - positions[b + 1], az = positions[b + 5] - positions[b + 2];
            const bx = positions[b + 6] - positions[b],     by = positions[b + 7] - positions[b + 1], bz = positions[b + 8] - positions[b + 2];
            let fnx = ay * bz - az * by, fny = az * bx - ax * bz, fnz = ax * by - ay * bx;
            const fnl = Math.hypot(fnx, fny, fnz) || 1.0;
            fnx /= fnl; fny /= fnl; fnz /= fnl;
            for (let v = 0; v < 3; v++) {
              normals[b + v * 3] = fnx; normals[b + v * 3 + 1] = fny; normals[b + v * 3 + 2] = fnz;
            }
          }

          materialSlots[cursor] = slot;
          cursor++;
        }
      }
    }
    for (const ch of (nd.children || [])) emitNode(ch, worldMat);
  };

  const identity = Float64Array.of(1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1);
  for (const r of rootIndices) emitNode(r, identity);

  return {
    triangleCount: cursor,
    positions: cursor === totalTris ? positions : positions.subarray(0, cursor * 9),
    normals: cursor === totalTris ? normals : normals.subarray(0, cursor * 9),
    materialSlots: cursor === totalTris ? materialSlots : materialSlots.subarray(0, cursor),
    bounds: [minX, minY, minZ, maxX, maxY, maxZ],
  };
}

/**
 * Combines multiple decoded StudioKit parts into a single local-space studio rig (e.g. CameraTripod + ProductionCinemaCamera).
 */
export function combineStudioKitParts(parts) {
  let totalTris = 0;
  for (const p of parts) totalTris += p.surface.triangleCount;

  const positions = new Float32Array(totalTris * 9);
  const normals = new Float32Array(totalTris * 9);
  const materialSlots = new Uint16Array(totalTris);
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let cursor = 0;

  for (const part of parts) {
    const src = part.surface;
    const off = part.offset || [0, 0, 0];
    const sc  = part.scale ?? 1.0;
    const yaw = (part.yawDeg ?? 0.0) * DEG2RAD;
    const c = Math.cos(yaw), s = Math.sin(yaw);

    for (let t = 0; t < src.triangleCount; t++) {
      const sb = t * 9;
      const db = cursor * 9;
      for (let v = 0; v < 3; v++) {
        const lx = src.positions[sb + v * 3] * sc;
        const ly = src.positions[sb + v * 3 + 1] * sc;
        const lz = src.positions[sb + v * 3 + 2] * sc;
        const wx = off[0] + lx * c + lz * s;
        const wy = off[1] + ly;
        const wz = off[2] - lx * s + lz * c;
        positions[db + v * 3]     = wx;
        positions[db + v * 3 + 1] = wy;
        positions[db + v * 3 + 2] = wz;
        if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
        if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;

        const nx = src.normals[sb + v * 3];
        const ny = src.normals[sb + v * 3 + 1];
        const nz = src.normals[sb + v * 3 + 2];
        normals[db + v * 3]     =  nx * c + nz * s;
        normals[db + v * 3 + 1] =  ny;
        normals[db + v * 3 + 2] = -nx * s + nz * c;
      }
      materialSlots[cursor] = part.overrideMaterialSlot ?? src.materialSlots[t];
      cursor++;
    }
  }

  return {
    triangleCount: totalTris,
    positions,
    normals,
    materialSlots,
    bounds: [minX, minY, minZ, maxX, maxY, maxZ],
  };
}

/**
 * Persistent session repository for StudioKit .glb models + shared BLAS4 structures.
 */
export class StudioKitPropRepository {
  constructor() {
    this.rawSurfaceByFile = new Map();
    this.compositeSurfaceByKey = new Map();
    this.blasByKey = new Map();
    this.baseMaterials = new StudioMaterialRegister().materials;
  }

  async _loadGlbBytes(fileName) {
    if (typeof window !== "undefined" && typeof fetch === "function") {
      const res = await fetch(`/Content/Geometry/StudioKit/${fileName}`);
      if (!res.ok) throw new Error(`Failed to fetch StudioKit GLB ${fileName}: HTTP ${res.status}`);
      return await res.arrayBuffer();
    }
    // Node CLI / test environment fallback
    const fs = await import("node:fs/promises");
    const url = new URL(`../../../../Content/Geometry/StudioKit/${fileName}`, import.meta.url);
    const buf = await fs.readFile(url);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }

  async ensureFilesLoaded(fileNames, onProgress = null) {
    const missing = [...new Set(fileNames)].filter((f) => !this.rawSurfaceByFile.has(f));
    if (missing.length === 0) return;
    if (onProgress) {
      onProgress(`Loading ${missing.length} StudioKit CAD props (${missing.slice(0, 3).join(", ")})...`);
    }
    await Promise.all(
      missing.map(async (fileName) => {
        const bytes = await this._loadGlbBytes(fileName);
        const decoded = decodeStudioKitGlbBuffer(bytes);
        this.rawSurfaceByFile.set(fileName, decoded);
      })
    );
  }

  resolveRigSurface(rigSpec) {
    const key = rigSpec.rigKey;
    if (this.compositeSurfaceByKey.has(key)) {
      return this.compositeSurfaceByKey.get(key);
    }
    let surface;
    if (rigSpec.parts && rigSpec.parts.length > 0) {
      surface = combineStudioKitParts(
        rigSpec.parts.map((p) => ({
          surface: this.rawSurfaceByFile.get(p.file),
          offset: p.offset,
          yawDeg: p.yawDeg,
          scale: p.scale,
          overrideMaterialSlot: p.overrideMaterialSlot,
        }))
      );
    } else {
      surface = this.rawSurfaceByFile.get(rigSpec.file);
    }
    this.compositeSurfaceByKey.set(key, surface);
    return surface;
  }

  getOrBuildRigBlas(rigKey, surface) {
    if (this.blasByKey.has(rigKey)) {
      return this.blasByKey.get(rigKey);
    }
    const blas = buildMeshBlas4(surface, this.baseMaterials, null);
    this.blasByKey.set(rigKey, blas);
    return blas;
  }
}
