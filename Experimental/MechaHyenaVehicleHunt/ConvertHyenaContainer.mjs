#!/usr/bin/env node
/**
 * ConvertHyenaContainer.mjs
 *
 * Decrypts and unpacks Meshy v1 (.meshy) encrypted glTF-2.0 containers (magic "MESHY.AI\x01\x00"),
 * decodes EXT_meshopt_compression + KHR_mesh_quantization buffers, isolates and aligns the hero
 * Mecha-Hyena sculpt (or preserves raw geometry with --raw), applies optional quadric simplification,
 * and writes standard industry formats:
 *   - .glb  (glTF 2.0 binary, uncompressed standard attributes)
 *   - .gltf + .bin (glTF 2.0 JSON + binary buffer)
 *   - .obj  + .mtl (Wavefront OBJ + PBR material library)
 *   - .fbx  (Autodesk Binary FBX 7.4 / version 7400)
 *
 * Usage:
 *   node Experimental/MechaHyenaVehicleHunt/ConvertHyenaContainer.mjs \
 *     --input google_drive/model.meshy \
 *     --outdir Experimental/MechaHyenaVehicleHunt/GeometryExports \
 *     --name MechaHyena \
 *     --triangles 250000
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { webcrypto } from "node:crypto";
import { MeshoptDecoder } from "./vendor/OptDecoder.mjs";
import { MeshoptSimplifier } from "./vendor/OptSimplifier.mjs";

const MESHY_AES_KEY = 'JSON{"accessors":[{"bufferView":';
const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

const align4 = (n) => (n + 3) & ~3;

export async function decryptMeshyContainer(inputBuffer) {
  const bytes = inputBuffer instanceof Uint8Array
    ? inputBuffer
    : new Uint8Array(inputBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (bytes.byteLength >= 12 && view.getUint32(0, true) === GLB_MAGIC) {
    return bytes;
  }
  const magic = new TextDecoder().decode(bytes.subarray(0, 8));
  if (magic !== "MESHY.AI") {
    throw new Error(`Unsupported header magic "${magic}" (expected "MESHY.AI" or "glTF")`);
  }
  const containerVersion = view.getUint16(8, true);
  if (containerVersion !== 1) {
    throw new Error(`Unsupported .meshy container version ${containerVersion} (expected 1)`);
  }
  if (bytes.byteLength < 8240) {
    throw new Error(`.meshy container truncated (${bytes.byteLength} bytes < 8240)`);
  }

  const counter = new Uint8Array(16);
  counter.set(bytes.subarray(10, 22), 0);
  counter[15] = 2;

  const key = await webcrypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(MESHY_AES_KEY),
    "AES-CTR",
    false,
    ["decrypt"]
  );
  const decryptedPrefix = await webcrypto.subtle.decrypt(
    { name: "AES-CTR", counter, length: 32 },
    key,
    bytes.subarray(32, 8224)
  );

  const prefixView = new DataView(decryptedPrefix);
  if (prefixView.getUint32(0, true) !== GLB_MAGIC || prefixView.getUint32(4, true) !== 2) {
    throw new Error("Decrypted prefix is not a valid glTF 2.0 binary header");
  }

  const glbBytes = new Uint8Array(bytes.byteLength - 48);
  glbBytes.set(new Uint8Array(decryptedPrefix), 0);
  glbBytes.set(bytes.subarray(8240), 8192);
  new DataView(glbBytes.buffer).setUint32(8, glbBytes.byteLength, true);
  return glbBytes;
}

export function parseGlbChunks(glbBytes) {
  const dv = new DataView(glbBytes.buffer, glbBytes.byteOffset, glbBytes.byteLength);
  if (dv.getUint32(0, true) !== GLB_MAGIC || dv.getUint32(4, true) !== 2) {
    throw new Error("Input is not a GLB v2 binary");
  }
  let cursor = 12;
  let json = null;
  let bin = new Uint8Array(0);
  while (cursor + 8 <= glbBytes.byteLength) {
    const chunkLength = dv.getUint32(cursor, true);
    const chunkType = dv.getUint32(cursor + 4, true);
    const slice = glbBytes.subarray(cursor + 8, cursor + 8 + chunkLength);
    if (chunkType === CHUNK_JSON) {
      json = JSON.parse(new TextDecoder().decode(slice));
    } else if (chunkType === CHUNK_BIN) {
      bin = slice;
    }
    cursor += 8 + chunkLength;
  }
  if (!json) throw new Error("Missing JSON chunk in GLB");
  return { json, bin };
}

export async function decodeQuantizedSurface(glbBytes) {
  await MeshoptDecoder.ready;
  const { json, bin } = parseGlbChunks(glbBytes);

  const primitive = json.meshes?.[0]?.primitives?.[0];
  if (!primitive) throw new Error("No primitive geometry found in GLB");

  const posAcc = json.accessors[primitive.attributes.POSITION];
  const nrmAcc = primitive.attributes.NORMAL !== undefined ? json.accessors[primitive.attributes.NORMAL] : null;
  const idxAcc = json.accessors[primitive.indices];

  function decodeView(viewIndex) {
    const bv = json.bufferViews[viewIndex];
    const ext = bv.extensions?.EXT_meshopt_compression;
    if (!ext) {
      return bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    }
    const target = new Uint8Array(ext.count * ext.byteStride);
    MeshoptDecoder.decodeGltfBuffer(
      target,
      ext.count,
      ext.byteStride,
      bin.subarray(ext.byteOffset || 0, (ext.byteOffset || 0) + ext.byteLength),
      ext.mode,
      ext.filter || "NONE"
    );
    return target;
  }

  const posRaw = decodeView(posAcc.bufferView);
  const nrmRaw = nrmAcc ? decodeView(nrmAcc.bufferView) : null;
  const idxRaw = decodeView(idxAcc.bufferView);

  const vertexCount = posAcc.count;
  const indexCount = idxAcc.count;

  // Locate scene node transform (KHR_mesh_quantization dequantization scale + translation)
  let translation = [0, 0, 0];
  let scale = [1, 1, 1];
  for (const nd of json.nodes || []) {
    if (nd.mesh === 0) {
      if (nd.translation) translation = nd.translation;
      if (nd.scale) scale = nd.scale;
      break;
    }
  }

  const positions = new Float32Array(vertexCount * 3);
  const posStride = json.bufferViews[posAcc.bufferView].byteStride || (posAcc.componentType === 5123 ? 8 : 12);
  const posDV = new DataView(posRaw.buffer, posRaw.byteOffset, posRaw.byteLength);
  for (let i = 0; i < vertexCount; i++) {
    const base = i * posStride;
    let x, y, z;
    if (posAcc.componentType === 5123) {
      x = posDV.getUint16(base, true);
      y = posDV.getUint16(base + 2, true);
      z = posDV.getUint16(base + 4, true);
    } else if (posAcc.componentType === 5122) {
      x = posDV.getInt16(base, true);
      y = posDV.getInt16(base + 2, true);
      z = posDV.getInt16(base + 4, true);
    } else {
      x = posDV.getFloat32(base, true);
      y = posDV.getFloat32(base + 4, true);
      z = posDV.getFloat32(base + 8, true);
    }
    positions[i * 3 + 0] = translation[0] + x * scale[0];
    positions[i * 3 + 1] = translation[1] + y * scale[1];
    positions[i * 3 + 2] = translation[2] + z * scale[2];
  }

  const normals = new Float32Array(vertexCount * 3);
  if (nrmRaw && nrmAcc) {
    const nrmStride = json.bufferViews[nrmAcc.bufferView].byteStride || (nrmAcc.componentType === 5120 ? 4 : 12);
    const nrmDV = new DataView(nrmRaw.buffer, nrmRaw.byteOffset, nrmRaw.byteLength);
    for (let i = 0; i < vertexCount; i++) {
      const base = i * nrmStride;
      let nx, ny, nz;
      if (nrmAcc.componentType === 5120) {
        nx = nrmDV.getInt8(base) / 127.0;
        ny = nrmDV.getInt8(base + 1) / 127.0;
        nz = nrmDV.getInt8(base + 2) / 127.0;
      } else {
        nx = nrmDV.getFloat32(base, true);
        ny = nrmDV.getFloat32(base + 4, true);
        nz = nrmDV.getFloat32(base + 8, true);
      }
      const len = Math.hypot(nx, ny, nz) || 1.0;
      normals[i * 3 + 0] = nx / len;
      normals[i * 3 + 1] = ny / len;
      normals[i * 3 + 2] = nz / len;
    }
  }

  const indices = idxAcc.componentType === 5125
    ? new Uint32Array(idxRaw.buffer, idxRaw.byteOffset, indexCount).slice()
    : Uint32Array.from(new Uint16Array(idxRaw.buffer, idxRaw.byteOffset, indexCount));

  return { positions, normals, indices, json };
}

/**
 * Isolates the primary grounded Mecha-Hyena sculpt when a 2-panel concept sheet
 * produced stacked upper/lower figures, removes microscopic marching-cubes dust
 * (< 30 triangles), aligns dorsal ridge along +Z, centers X=0, and grounds paws at Y=0.
 */
export function isolateHeroHyenaAndAlign({ positions, normals, indices }) {
  const vertexCount = positions.length / 3;
  const indexCount = indices.length;

  const uf = new Int32Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) uf[i] = i;
  const find = (x) => {
    while (uf[x] !== x) {
      uf[x] = uf[uf[x]];
      x = uf[x];
    }
    return x;
  };

  for (let t = 0; t < indexCount; t += 3) {
    let a = find(indices[t]);
    let b = find(indices[t + 1]);
    let c = find(indices[t + 2]);
    if (a !== b) uf[b] = a;
    a = find(a);
    if (a !== c) uf[c] = a;
  }

  const components = new Map();
  for (let t = 0; t < indexCount; t += 3) {
    const r = find(indices[t]);
    let comp = components.get(r);
    if (!comp) {
      comp = { tris: 0, minY: Infinity, maxY: -Infinity };
      components.set(r, comp);
    }
    comp.tris++;
  }
  for (let v = 0; v < vertexCount; v++) {
    const comp = components.get(find(v));
    if (!comp) continue;
    const y = positions[v * 3 + 1];
    if (y < comp.minY) comp.minY = y;
    if (y > comp.maxY) comp.maxY = y;
  }

  // Check whether there is a stacked upper figure above Y = +0.05
  let lowerMainTris = 0;
  let upperMainTris = 0;
  for (const comp of components.values()) {
    if (comp.minY < 0.05 && comp.tris >= 30) lowerMainTris += comp.tris;
    else if (comp.minY >= 0.05 && comp.tris >= 30) upperMainTris += comp.tris;
  }
  const hasStackedDuplicate = lowerMainTris > 500000 && upperMainTris > 500000;

  const keptRoots = new Set();
  let keptTriCount = 0;
  for (const [r, comp] of components.entries()) {
    if (comp.tris < 30) continue;
    if (hasStackedDuplicate && comp.minY >= 0.05) continue;
    keptRoots.add(r);
    keptTriCount += comp.tris;
  }

  const remap = new Int32Array(vertexCount).fill(-1);
  const outIdx = new Uint32Array(keptTriCount * 3);
  let outV = 0;
  let outI = 0;
  for (let t = 0; t < indexCount; t += 3) {
    if (!keptRoots.has(find(indices[t]))) continue;
    for (let k = 0; k < 3; k++) {
      const ov = indices[t + k];
      let nv = remap[ov];
      if (nv === -1) {
        nv = outV++;
        remap[ov] = nv;
      }
      outIdx[outI++] = nv;
    }
  }

  const outPos = new Float32Array(outV * 3);
  const outNrm = new Float32Array(outV * 3);
  for (let ov = 0; ov < vertexCount; ov++) {
    const nv = remap[ov];
    if (nv === -1) continue;
    outPos[nv * 3 + 0] = positions[ov * 3 + 0];
    outPos[nv * 3 + 1] = positions[ov * 3 + 1];
    outPos[nv * 3 + 2] = positions[ov * 3 + 2];
    outNrm[nv * 3 + 0] = normals[ov * 3 + 0];
    outNrm[nv * 3 + 1] = normals[ov * 3 + 1];
    outNrm[nv * 3 + 2] = normals[ov * 3 + 2];
  }

  // Align dorsal spine along +Z via torso XZ principal axis + ridge symmetry refinement
  let sx = 0, sz = 0, cnt = 0;
  let rawMinY = Infinity, rawMaxY = -Infinity;
  for (let i = 0; i < outV; i++) {
    const y = outPos[i * 3 + 1];
    if (y < rawMinY) rawMinY = y;
    if (y > rawMaxY) rawMaxY = y;
  }
  const yLo = rawMinY + 0.27 * (rawMaxY - rawMinY);
  const yHi = rawMinY + 0.90 * (rawMaxY - rawMinY);
  for (let i = 0; i < outV; i++) {
    const y = outPos[i * 3 + 1];
    if (y > yLo && y < yHi) {
      sx += outPos[i * 3 + 0];
      sz += outPos[i * 3 + 2];
      cnt++;
    }
  }
  const mx = sx / Math.max(1, cnt);
  const mz = sz / Math.max(1, cnt);
  let cxx = 0, czz = 0, cxz = 0;
  for (let i = 0; i < outV; i++) {
    const y = outPos[i * 3 + 1];
    if (y > yLo && y < yHi) {
      const dx = outPos[i * 3 + 0] - mx;
      const dz = outPos[i * 3 + 2] - mz;
      cxx += dx * dx;
      czz += dz * dz;
      cxz += dx * dz;
    }
  }
  let yaw = 0.5 * Math.atan2(2 * cxz, czz - cxx);

  // Refine yaw using dorsal fin ridge (top 18% height) so dX/dZ == 0
  const yCrest = rawMinY + 0.72 * (rawMaxY - rawMinY);
  let bestYaw = yaw;
  let bestSlope = Infinity;
  for (let step = -24; step <= 24; step++) {
    const cand = yaw + (step * 0.25 * Math.PI) / 180;
    const ca = Math.cos(cand), sa = Math.sin(cand);
    let meanX = 0, nR = 0;
    for (let i = 0; i < outV; i += 4) {
      if (outPos[i * 3 + 1] > yCrest) {
        const dx = outPos[i * 3 + 0] - mx;
        const dz = outPos[i * 3 + 2] - mz;
        const zp = dx * sa + dz * ca;
        if (zp > -0.35 && zp < 0.55) {
          meanX += dx * ca - dz * sa;
          nR++;
        }
      }
    }
    if (nR < 20) continue;
    meanX /= nR;
    let sZZ = 0, sZX = 0;
    for (let i = 0; i < outV; i += 4) {
      if (outPos[i * 3 + 1] > yCrest) {
        const dx = outPos[i * 3 + 0] - mx;
        const dz = outPos[i * 3 + 2] - mz;
        const xp = dx * ca - dz * sa;
        const zp = dx * sa + dz * ca;
        if (zp > -0.35 && zp < 0.55) {
          sZZ += zp * zp;
          sZX += zp * (xp - meanX);
        }
      }
    }
    const slope = Math.abs(sZX / (sZZ + 1e-9));
    if (slope < bestSlope) {
      bestSlope = slope;
      bestYaw = cand;
    }
  }

  const ca = Math.cos(bestYaw);
  const sa = Math.sin(bestYaw);
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let ridgeSumX = 0, ridgeCnt = 0;

  for (let i = 0; i < outV; i++) {
    const dx = outPos[i * 3 + 0] - mx;
    const y = outPos[i * 3 + 1];
    const dz = outPos[i * 3 + 2] - mz;
    const xp = dx * ca - dz * sa;
    const zp = dx * sa + dz * ca;
    outPos[i * 3 + 0] = xp;
    outPos[i * 3 + 2] = zp;

    const nx = outNrm[i * 3 + 0];
    const nz = outNrm[i * 3 + 2];
    outNrm[i * 3 + 0] = nx * ca - nz * sa;
    outNrm[i * 3 + 2] = nx * sa + nz * ca;

    if (y > yCrest && zp > -0.35 && zp < 0.55) {
      ridgeSumX += xp;
      ridgeCnt++;
    }
    if (xp < minX) minX = xp; if (xp > maxX) maxX = xp;
    if (y < minY) minY = y;   if (y > maxY) maxY = y;
    if (zp < minZ) minZ = zp; if (zp > maxZ) maxZ = zp;
  }

  const shiftX = -(ridgeCnt ? ridgeSumX / ridgeCnt : 0.5 * (minX + maxX));
  const shiftY = -minY;
  const shiftZ = -0.05;

  for (let i = 0; i < outV; i++) {
    outPos[i * 3 + 0] += shiftX;
    outPos[i * 3 + 1] += shiftY;
    outPos[i * 3 + 2] += shiftZ;
  }

  return {
    positions: outPos,
    normals: outNrm,
    indices: outIdx,
    alignmentYawDeg: (bestYaw * 180) / Math.PI,
    isolatedStackedDuplicate: hasStackedDuplicate
  };
}

export async function simplifyAndCompact({ positions, normals, indices }, targetTriangles) {
  let finalIndices = indices;
  let simplifyError = 0;
  if (targetTriangles > 0 && indices.length / 3 > targetTriangles) {
    await MeshoptSimplifier.ready;
    const [simplified, err] = MeshoptSimplifier.simplify(
      indices,
      positions,
      3,
      targetTriangles * 3,
      0.05
    );
    finalIndices = simplified;
    simplifyError = err;
  }

  const vertexCount = positions.length / 3;
  const remap = new Int32Array(vertexCount).fill(-1);
  const compactIndices = new Uint32Array(finalIndices.length);
  let nextV = 0;
  for (let i = 0; i < finalIndices.length; i++) {
    const ov = finalIndices[i];
    let nv = remap[ov];
    if (nv === -1) {
      nv = nextV++;
      remap[ov] = nv;
    }
    compactIndices[i] = nv;
  }

  const compactPos = new Float32Array(nextV * 3);
  const compactNrm = new Float32Array(nextV * 3);
  for (let ov = 0; ov < vertexCount; ov++) {
    const nv = remap[ov];
    if (nv === -1) continue;
    compactPos[nv * 3 + 0] = positions[ov * 3 + 0];
    compactPos[nv * 3 + 1] = positions[ov * 3 + 1];
    compactPos[nv * 3 + 2] = positions[ov * 3 + 2];
    const nx = normals[ov * 3 + 0];
    const ny = normals[ov * 3 + 1];
    const nz = normals[ov * 3 + 2];
    const nl = Math.hypot(nx, ny, nz) || 1.0;
    compactNrm[nv * 3 + 0] = nx / nl;
    compactNrm[nv * 3 + 1] = ny / nl;
    compactNrm[nv * 3 + 2] = nz / nl;
  }

  return {
    positions: compactPos,
    normals: compactNrm,
    indices: compactIndices,
    simplifyError
  };
}

function computeBounds(positions) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = positions[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  return { min, max };
}

export function buildGltfPayload({ name, positions, normals, indices, externalBinUri = null }) {
  const vCount = positions.length / 3;
  const iCount = indices.length;
  const { min, max } = computeBounds(positions);

  const posBytes = new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength);
  const nrmBytes = new Uint8Array(normals.buffer, normals.byteOffset, normals.byteLength);
  const idxBytes = new Uint8Array(indices.buffer, indices.byteOffset, indices.byteLength);

  const posOff = 0;
  const nrmOff = align4(posOff + posBytes.byteLength);
  const idxOff = align4(nrmOff + nrmBytes.byteLength);
  const totalBin = align4(idxOff + idxBytes.byteLength);

  const bin = new Uint8Array(totalBin);
  bin.set(posBytes, posOff);
  bin.set(nrmBytes, nrmOff);
  bin.set(idxBytes, idxOff);

  const bufferEntry = externalBinUri
    ? { uri: externalBinUri, byteLength: totalBin }
    : { byteLength: totalBin };

  const gltfJson = {
    asset: {
      version: "2.0",
      generator: "Frontier Hyena Container Converter"
    },
    scene: 0,
    scenes: [{ name: `${name}Scene`, nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    materials: [
      {
        name: `${name}Armor`,
        pbrMetallicRoughness: {
          baseColorFactor: [0.80, 0.72, 0.58, 1.0],
          metallicFactor: 0.28,
          roughnessFactor: 0.46
        }
      }
    ],
    meshes: [
      {
        name,
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1 },
            indices: 2,
            material: 0,
            mode: 4
          }
        ]
      }
    ],
    bufferViews: [
      { buffer: 0, byteOffset: posOff, byteLength: posBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: nrmOff, byteLength: nrmBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: idxOff, byteLength: idxBytes.byteLength, target: 34963 }
    ],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: vCount, type: "VEC3", min, max },
      { bufferView: 1, byteOffset: 0, componentType: 5126, count: vCount, type: "VEC3" },
      { bufferView: 2, byteOffset: 0, componentType: 5125, count: iCount, type: "SCALAR" }
    ],
    buffers: [bufferEntry]
  };

  return { gltfJson, bin };
}

export function encodeGlb(gltfJson, binBytes) {
  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltfJson));
  const jsonLen = align4(jsonRaw.byteLength);
  const binLen = align4(binBytes.byteLength);
  const totalLen = 12 + 8 + jsonLen + 8 + binLen;

  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, GLB_MAGIC, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);

  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, CHUNK_JSON, true);
  out.fill(0x20, 20, 20 + jsonLen);
  out.set(jsonRaw, 20);

  const binChunkStart = 20 + jsonLen;
  dv.setUint32(binChunkStart, binLen, true);
  dv.setUint32(binChunkStart + 4, CHUNK_BIN, true);
  out.set(binBytes, binChunkStart + 8);
  return out;
}

export function writeWavefrontObj({ outObjPath, outMtlPath, name, positions, normals, indices }) {
  const mtlName = path.basename(outMtlPath);
  const mtlContent = [
    "# Frontier Hyena Container Converter MTL",
    `newmtl ${name}Armor`,
    "Ka 0.1600 0.1450 0.1200",
    "Kd 0.8000 0.7200 0.5800",
    "Ks 0.3400 0.3200 0.2800",
    "Ns 48.0",
    "d 1.0",
    "illum 2",
    ""
  ].join("\n");
  fs.writeFileSync(outMtlPath, mtlContent, "utf8");

  const fd = fs.openSync(outObjPath, "w");
  const CHUNK_LINES = 8192;
  let lines = [
    "# Frontier Hyena Container Converter OBJ",
    `mtllib ${mtlName}`,
    `o ${name}`,
    `g ${name}`,
    `usemtl ${name}Armor`
  ];
  const flush = () => {
    if (lines.length) {
      fs.writeSync(fd, lines.join("\n") + "\n");
      lines = [];
    }
  };

  const vCount = positions.length / 3;
  for (let i = 0; i < vCount; i++) {
    lines.push(
      `v ${positions[i * 3].toFixed(5)} ${positions[i * 3 + 1].toFixed(5)} ${positions[i * 3 + 2].toFixed(5)}`
    );
    if (lines.length >= CHUNK_LINES) flush();
  }
  for (let i = 0; i < vCount; i++) {
    lines.push(
      `vn ${normals[i * 3].toFixed(4)} ${normals[i * 3 + 1].toFixed(4)} ${normals[i * 3 + 2].toFixed(4)}`
    );
    if (lines.length >= CHUNK_LINES) flush();
  }
  lines.push("s 1");
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] + 1;
    const b = indices[t + 1] + 1;
    const c = indices[t + 2] + 1;
    lines.push(`f ${a}//${a} ${b}//${b} ${c}//${c}`);
    if (lines.length >= CHUNK_LINES) flush();
  }
  flush();
  fs.closeSync(fd);
}

export function encodeBinaryFbx74({ name, positions, normals, indices }) {
  const vertsF64 = new Float64Array(positions.length);
  for (let i = 0; i < positions.length; i++) vertsF64[i] = positions[i];

  const polyIdx = new Int32Array(indices.length);
  for (let t = 0; t < indices.length; t += 3) {
    polyIdx[t] = indices[t];
    polyIdx[t + 1] = indices[t + 1];
    polyIdx[t + 2] = ~indices[t + 2];
  }

  const normsF64 = new Float64Array(normals.length);
  for (let i = 0; i < normals.length; i++) normsF64[i] = normals[i];

  const propI32 = (v) => { const b = Buffer.alloc(5); b[0] = 0x49; b.writeInt32LE(v, 1); return b; };
  const propI64 = (v) => { const b = Buffer.alloc(9); b[0] = 0x4c; b.writeBigInt64LE(BigInt(v), 1); return b; };
  const propF64 = (v) => { const b = Buffer.alloc(9); b[0] = 0x44; b.writeDoubleLE(v, 1); return b; };
  const propStr = (s) => {
    const sb = Buffer.from(s, "utf8");
    const b = Buffer.alloc(5 + sb.length);
    b[0] = 0x53;
    b.writeUInt32LE(sb.length, 1);
    sb.copy(b, 5);
    return b;
  };
  const propRaw = (rb) => {
    const b = Buffer.alloc(5 + rb.length);
    b[0] = 0x52;
    b.writeUInt32LE(rb.length, 1);
    rb.copy(b, 5);
    return b;
  };
  const propArr = (typeChar, count, rawBytes) => {
    const comp = zlib.deflateSync(rawBytes);
    const b = Buffer.alloc(13 + comp.length);
    b[0] = typeChar.charCodeAt(0);
    b.writeUInt32LE(count, 1);
    b.writeUInt32LE(1, 5);
    b.writeUInt32LE(comp.length, 9);
    comp.copy(b, 13);
    return b;
  };

  const Rec = (recName, props = [], nested = []) => ({ recName, props, nested });
  const P70 = (pName, pType1, pType2, pFlags, ...vals) =>
    Rec("P", [propStr(pName), propStr(pType1), propStr(pType2), propStr(pFlags), ...vals]);

  const geomId = 1000001n;
  const instId = 2000001n;
  const matId = 3000001n;

  const topRecords = [
    Rec("FBXHeaderExtension", [], [
      Rec("FBXHeaderVersion", [propI32(1003)]),
      Rec("FBXVersion", [propI32(7400)]),
      Rec("EncryptionType", [propI32(0)]),
      Rec("Creator", [propStr("Frontier Hyena Container Converter")])
    ]),
    Rec("FileId", [propRaw(Buffer.from([0x28, 0xb3, 0x2a, 0xeb, 0xb6, 0x24, 0xcc, 0xc2, 0xbf, 0xc8, 0xb0, 0x2a, 0xa9, 0x2b, 0xfc, 0xf1]))]),
    Rec("CreationTime", [propStr("2026-12-06 14:00:00:000")]),
    Rec("Creator", [propStr("Frontier Hyena Container Converter")]),
    Rec("GlobalSettings", [], [
      Rec("Version", [propI32(1000)]),
      Rec("Properties70", [], [
        P70("UpAxis", "int", "Integer", "", propI32(1)),
        P70("UpAxisSign", "int", "Integer", "", propI32(1)),
        P70("FrontAxis", "int", "Integer", "", propI32(2)),
        P70("FrontAxisSign", "int", "Integer", "", propI32(1)),
        P70("CoordAxis", "int", "Integer", "", propI32(0)),
        P70("CoordAxisSign", "int", "Integer", "", propI32(1)),
        P70("UnitScaleFactor", "double", "Number", "", propF64(100.0)),
        P70("OriginalUnitScaleFactor", "double", "Number", "", propF64(100.0))
      ])
    ]),
    Rec("Documents", [], [
      Rec("Count", [propI32(1)]),
      Rec("Document", [propI64(8000001n), propStr(""), propStr("Scene")], [
        Rec("Properties70", [], [
          P70("SourceObject", "object", "", ""),
          P70("ActiveAnimStackName", "KString", "", "", propStr(""))
        ]),
        Rec("RootNode", [propI64(0n)])
      ])
    ]),
    Rec("References", [], []),
    Rec("Definitions", [], [
      Rec("Version", [propI32(100)]),
      Rec("Count", [propI32(4)]),
      Rec("ObjectType", [propStr("GlobalSettings")], [Rec("Count", [propI32(1)])]),
      Rec("ObjectType", [propStr("Geometry")], [Rec("Count", [propI32(1)])]),
      Rec("ObjectType", [propStr("Model")], [Rec("Count", [propI32(1)])]),
      Rec("ObjectType", [propStr("Material")], [Rec("Count", [propI32(1)])])
    ]),
    Rec("Objects", [], [
      Rec("Geometry", [propI64(geomId), propStr(`${name}\x00\x01Geometry`), propStr("Mesh")], [
        Rec("GeometryVersion", [propI32(124)]),
        Rec("Vertices", [propArr("d", vertsF64.length, Buffer.from(vertsF64.buffer, vertsF64.byteOffset, vertsF64.byteLength))]),
        Rec("PolygonVertexIndex", [propArr("i", polyIdx.length, Buffer.from(polyIdx.buffer, polyIdx.byteOffset, polyIdx.byteLength))]),
        Rec("LayerElementNormal", [propI32(0)], [
          Rec("Version", [propI32(101)]),
          Rec("Name", [propStr("")]),
          Rec("MappingInformationType", [propStr("ByVertice")]),
          Rec("ReferenceInformationType", [propStr("Direct")]),
          Rec("Normals", [propArr("d", normsF64.length, Buffer.from(normsF64.buffer, normsF64.byteOffset, normsF64.byteLength))])
        ]),
        Rec("LayerElementMaterial", [propI32(0)], [
          Rec("Version", [propI32(101)]),
          Rec("Name", [propStr("")]),
          Rec("MappingInformationType", [propStr("AllSame")]),
          Rec("ReferenceInformationType", [propStr("IndexToDirect")]),
          Rec("Materials", [propArr("i", 1, Buffer.from(new Int32Array([0]).buffer))])
        ]),
        Rec("Layer", [propI32(0)], [
          Rec("Version", [propI32(100)]),
          Rec("LayerElement", [], [Rec("Type", [propStr("LayerElementNormal")]), Rec("TypedIndex", [propI32(0)])]),
          Rec("LayerElement", [], [Rec("Type", [propStr("LayerElementMaterial")]), Rec("TypedIndex", [propI32(0)])])
        ])
      ]),
      Rec("Model", [propI64(instId), propStr(`${name}\x00\x01Model`), propStr("Mesh")], [
        Rec("Version", [propI32(232)]),
        Rec("Properties70", [], [
          P70("Lcl Translation", "Lcl Translation", "", "A", propF64(0), propF64(0), propF64(0)),
          P70("Lcl Rotation", "Lcl Rotation", "", "A", propF64(0), propF64(0), propF64(0)),
          P70("Lcl Scaling", "Lcl Scaling", "", "A", propF64(1), propF64(1), propF64(1))
        ]),
        Rec("Shading", [Buffer.from([0x43, 1])]),
        Rec("Culling", [propStr("CullingOff")])
      ]),
      Rec("Material", [propI64(matId), propStr(`${name}Armor\x00\x01Material`), propStr("")], [
        Rec("Version", [propI32(102)]),
        Rec("ShadingModel", [propStr("phong")]),
        Rec("MultiLayer", [propI32(0)]),
        Rec("Properties70", [], [
          P70("DiffuseColor", "Color", "", "A", propF64(0.80), propF64(0.72), propF64(0.58)),
          P70("AmbientColor", "Color", "", "A", propF64(0.16), propF64(0.14), propF64(0.12)),
          P70("SpecularColor", "Color", "", "A", propF64(0.35), propF64(0.33), propF64(0.28)),
          P70("Shininess", "double", "Number", "", propF64(42.0))
        ])
      ])
    ]),
    Rec("Connections", [], [
      Rec("C", [propStr("OO"), propI64(instId), propI64(0n)]),
      Rec("C", [propStr("OO"), propI64(geomId), propI64(instId)]),
      Rec("C", [propStr("OO"), propI64(matId), propI64(instId)])
    ])
  ];

  const header = Buffer.alloc(27);
  Buffer.from("Kaydara FBX Binary  \x00\x1a\x00", "binary").copy(header, 0);
  header.writeUInt32LE(7400, 23);

  const chunks = [header];
  let byteCursor = 27;

  function serializeRecord(rec) {
    const nameBuf = Buffer.from(rec.recName, "utf8");
    const propBuf = Buffer.concat(rec.props);
    const needsSentinel = rec.nested.length > 0 || rec.props.length === 0;
    const recHeader = Buffer.alloc(13 + nameBuf.length);
    chunks.push(recHeader);
    if (propBuf.length) chunks.push(propBuf);
    byteCursor += recHeader.length + propBuf.length;

    for (const sub of rec.nested) serializeRecord(sub);
    if (needsSentinel) {
      chunks.push(Buffer.alloc(13));
      byteCursor += 13;
    }

    recHeader.writeUInt32LE(byteCursor, 0);
    recHeader.writeUInt32LE(rec.props.length, 4);
    recHeader.writeUInt32LE(propBuf.length, 8);
    recHeader[12] = nameBuf.length;
    nameBuf.copy(recHeader, 13);
  }

  for (const r of topRecords) serializeRecord(r);
  chunks.push(Buffer.alloc(13));
  chunks.push(Buffer.alloc(160));
  return Buffer.concat(chunks);
}

async function runCli() {
  const args = process.argv.slice(2);
  const readOpt = (key, fallback) => {
    const idx = args.indexOf(key);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
  };
  const keepRaw = args.includes("--raw");
  const inputPath = readOpt("--input", "google_drive/model.meshy");
  const outDir = readOpt("--outdir", "Experimental/MechaHyenaVehicleHunt/GeometryExports");
  const exportName = readOpt("--name", "MechaHyena");
  const targetTriangles = Number(readOpt("--triangles", "250000"));

  const t0 = Date.now();
  console.log(`[1/5] Reading container: ${inputPath}`);
  const rawContainer = fs.readFileSync(inputPath);
  const decryptedGlb = await decryptMeshyContainer(rawContainer);
  console.log(`[2/5] Decrypted MESHY.AI v1 container -> GLB v2 (${decryptedGlb.byteLength.toLocaleString()} B)`);

  const decoded = await decodeQuantizedSurface(decryptedGlb);
  console.log(
    `[3/5] Decoded meshopt streams: ${(decoded.positions.length / 3).toLocaleString()} vertices, ${(decoded.indices.length / 3).toLocaleString()} triangles`
  );

  let working = decoded;
  if (!keepRaw) {
    working = isolateHeroHyenaAndAlign(decoded);
    console.log(
      `[4/5] Isolated & aligned Hero Hyena (yaw=${working.alignmentYawDeg.toFixed(2)} deg, stackedDuplicateRemoved=${working.isolatedStackedDuplicate}): ${(working.positions.length / 3).toLocaleString()} vertices, ${(working.indices.length / 3).toLocaleString()} triangles`
    );
  }

  const compacted = await simplifyAndCompact(working, targetTriangles);
  const bounds = computeBounds(compacted.positions);
  console.log(
    `      Final geometry: ${(compacted.positions.length / 3).toLocaleString()} vertices, ${(compacted.indices.length / 3).toLocaleString()} triangles (quadric error=${compacted.simplifyError.toFixed(5)})`
  );
  console.log(
    `      Bounds (m): X=[${bounds.min[0].toFixed(4)}, ${bounds.max[0].toFixed(4)}], Y=[${bounds.min[1].toFixed(4)}, ${bounds.max[1].toFixed(4)}], Z=[${bounds.min[2].toFixed(4)}, ${bounds.max[2].toFixed(4)}]`
  );

  fs.mkdirSync(outDir, { recursive: true });

  // 1. Standard .glb
  const glbPath = path.join(outDir, `${exportName}.glb`);
  const { gltfJson: glbJson, bin: glbBin } = buildGltfPayload({
    name: exportName,
    ...compacted,
    externalBinUri: null
  });
  const glbBuffer = encodeGlb(glbJson, glbBin);
  fs.writeFileSync(glbPath, glbBuffer);

  // 2. Standard .gltf + .bin
  const gltfPath = path.join(outDir, `${exportName}.gltf`);
  const binFileName = `${exportName}.bin`;
  const binPath = path.join(outDir, binFileName);
  const { gltfJson: extJson, bin: extBin } = buildGltfPayload({
    name: exportName,
    ...compacted,
    externalBinUri: binFileName
  });
  fs.writeFileSync(gltfPath, JSON.stringify(extJson, null, 2), "utf8");
  fs.writeFileSync(binPath, extBin);

  // 3. Wavefront .obj + .mtl
  const objPath = path.join(outDir, `${exportName}.obj`);
  const mtlPath = path.join(outDir, `${exportName}.mtl`);
  writeWavefrontObj({
    outObjPath: objPath,
    outMtlPath: mtlPath,
    name: exportName,
    ...compacted
  });

  // 4. Autodesk Binary .fbx (7400)
  const fbxPath = path.join(outDir, `${exportName}.fbx`);
  const fbxBuffer = encodeBinaryFbx74({
    name: exportName,
    ...compacted
  });
  fs.writeFileSync(fbxPath, fbxBuffer);

  console.log(`[5/5] Exported 4 formats in ${((Date.now() - t0) / 1000).toFixed(2)}s:`);
  for (const fp of [glbPath, gltfPath, binPath, objPath, mtlPath, fbxPath]) {
    const st = fs.statSync(fp);
    console.log(`      - ${fp} (${(st.size / (1024 * 1024)).toFixed(2)} MiB)`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli().catch((err) => {
    console.error("Conversion failed:", err);
    process.exit(1);
  });
}
