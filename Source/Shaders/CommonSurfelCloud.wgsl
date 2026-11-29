/*====================================================================================================================================
                                                        COMMONSURFELCLOUD.WGSL
====================================================================================================================================*/
// 4-Ring Power-of-Two Toroidal 3D Clipmap + Global Anchor Surfel SH1 Cloud Evaluator & Nanite Subdivision Visualizer.
// Pure 3D Surfel GI — zero Radiance Cascades, zero SDFGI.
//
// sSurfelGeometry layout (3 x vec4f = 48 bytes per surfel):
//   [0] : (WorldPos.xyz,          SupportRadius)           [SupportRadius <= 0.0 => inactive pool slot]
//   [1] : (WorldNormal.xyz,       ContinuousLodBlendWeight) [C1 crossfade weight in (0..1] across Nanite split band]
//   [2] : (DiffuseReflectance.rgb, bitcast<f32>(MatSlot | (InstanceIdx << 16) | (LodLevel << 28)))
//
// sSurfelIrradianceRead layout (4 x vec4f = 64 bytes per surfel):
//   [0] : (Indirect_L0.rgb,  AccumulatedSampleCount)
//   [1] : (Indirect_L1x.rgb, OutgoingTotalRadiosity_R)
//   [2] : (Indirect_L1y.rgb, OutgoingTotalRadiosity_G)
//   [3] : (Indirect_L1z.rgb, OutgoingTotalRadiosity_B)

@group(0) @binding(4) var<storage, read> sSurfelGeometry : array<vec4f>;
@group(0) @binding(5) var<storage, read> sSurfelGrid : array<u32>;
@group(0) @binding(6) var<storage, read> sSurfelIrradianceRead : array<vec4f>;

struct SurfelGatherResult {
  irradiance     : vec3f,   // Pure Multi-Bounce Indirect Directional Irradiance (Bounce >= 1)
  totalRadiosity : vec3f,   // Pre-integrated Shadowed Direct + Multi-Bounce Outgoing Radiance (for secondary rays!)
  coverage       : f32,
  activeCount    : u32,
  discVisColor   : vec3f,   // Mode 4 (5 · 3D Surfel Discs)
  lodVisColor    : vec3f,   // Mode 8 (9 · Nanite LOD & Toroidal Clipmap Rings)
};

fn ReconstructGeomericsSh1Channel(l0: f32, l1: vec3f, n: vec3f) -> f32 {
  if (l0 <= 1e-6) {
    return 0.0;
  }
  let r1Len = length(l1);
  if (r1Len <= 1e-6) {
    return l0;
  }
  let r1Dir = l1 / r1Len;
  let q = 0.5 * (1.0 + dot(r1Dir, n));
  let ratio = clamp(r1Len / l0, 0.0, 0.985);
  let p = 1.0 + 2.0 * ratio;
  let a = (1.0 - ratio) / (1.0 + ratio);
  return l0 * (a + (1.0 - a) * (p + 1.0) * pow(clamp(q, 0.0, 1.0), p));
}

fn ReconstructSurfelDirectionalIrradiance(l0: vec3f, l1x: vec3f, l1y: vec3f, l1z: vec3f, n: vec3f) -> vec3f {
  let rx = vec3f(l1x.x, l1y.x, l1z.x);
  let rg = vec3f(l1x.y, l1y.y, l1z.y);
  let rb = vec3f(l1x.z, l1y.z, l1z.z);
  return vec3f(
    ReconstructGeomericsSh1Channel(l0.x, rx, n),
    ReconstructGeomericsSh1Channel(l0.y, rg, n),
    ReconstructGeomericsSh1Channel(l0.z, rb, n)
  );
}

fn SurfelPaletteColor(id: u32) -> vec3f {
  let h = fract(f32(PcgHash(id)) * (1.0 / 4294967296.0));
  let r = abs(h * 6.0 - 3.0) - 1.0;
  let g = 2.0 - abs(h * 6.0 - 2.0);
  let b = 2.0 - abs(h * 6.0 - 4.0);
  return clamp(vec3f(r, g, b), vec3f(0.18), vec3f(1.0));
}

fn NaniteLodTierColor(lodLevel: u32) -> vec3f {
  switch (lodLevel) {
    case 3u: { return vec3f(1.00, 0.72, 0.14); } // LOD 3: Ultra-Fine Micro (0.25x spacing, ~6-13 cm) -> Warm Gold
    case 2u: { return vec3f(0.16, 0.92, 0.52); } // LOD 2: Fine Detail (0.50x spacing) -> Emerald
    case 1u: { return vec3f(0.20, 0.70, 1.00); } // LOD 1: Standard Mid (1.00x spacing) -> Studio Cyan
    default: { return vec3f(0.58, 0.38, 1.00); } // LOD 0: Coarse Macro Root (2.00x spacing) -> Deep Violet
  }
}

fn AccumulateSurfelCell(
  headerWordCount : u32,
  cellIdx         : u32,
  p               : vec3f,
  shadingN        : vec3f,
  geomN           : vec3f,
  receiverInst    : u32,
  radiusInflate   : f32,
  computeDiscVis  : bool,
  accIrr          : ptr<function, vec3f>,
  accTotRad       : ptr<function, vec3f>,
  accWeight       : ptr<function, f32>,
  hitSurfels      : ptr<function, u32>,
  bestDiscDist    : ptr<function, f32>,
  bestDiscColor   : ptr<function, vec3f>,
  bestLodColor    : ptr<function, vec3f>
) {
  let start = sSurfelGrid[cellIdx * 2u];
  let count = min(sSurfelGrid[cellIdx * 2u + 1u], 768u);
  if (count == 0u) {
    return;
  }

  for (var i = 0u; i < count; i += 1u) {
    let sIdx = sSurfelGrid[headerWordCount + start + i];
    let gBase = sIdx * 3u;
    let g0 = sSurfelGeometry[gBase + 0u];
    let rawRad = g0.w;
    if (rawRad <= 0.0) {
      continue;
    }

    let g1 = sSurfelGeometry[gBase + 1u];
    let sBlend = clamp(g1.w, 0.0, 1.0);
    if (sBlend <= 1e-4) {
      continue;
    }

    let g2 = sSurfelGeometry[gBase + 2u];
    let sPos = g0.xyz;
    let sRad = rawRad * radiusInflate;
    let sNorm = g1.xyz;
    let metaWord = bitcast<u32>(g2.w);
    let sInst = (metaWord >> 16u) & 0x0fffu;
    let sLod  = (metaWord >> 28u) & 0x7u;

    let delta = p - sPos;
    let distSq = dot(delta, delta);
    if (distSq >= sRad * sRad) {
      continue;
    }

    // Smooth backface rejection without hard seams across 45-degree car bevels or curved coves
    let nAlign = dot(geomN, sNorm);
    if (nAlign <= -0.32) {
      continue;
    }

    let dNormalReceiver = dot(delta, geomN);
    let dNormalSurfel   = dot(delta, sNorm);
    if (dNormalSurfel < -0.36 * sRad || dNormalReceiver > 0.38 * sRad) {
      continue;
    }

    let normalDist = max(abs(dNormalReceiver), abs(dNormalSurfel));
    let tangentDistSq = max(0.0, distSq - dNormalSurfel * dNormalSurfel);

    // 100% C2-smooth compactly-supported anisotropic ellipsoid kernel modulated by continuous Nanite crossfade sBlend!
    let normScaled = normalDist * 2.55;
    let uEllipSq = (tangentDistSq + normScaled * normScaled) / max(1e-5, sRad * sRad);
    if (uEllipSq >= 1.0) {
      continue;
    }
    let uEllip = sqrt(uEllipSq);
    let oneMinusU = 1.0 - uEllip;
    let wEllip = (oneMinusU * oneMinusU) * (1.0 + 2.0 * uEllip);
    let wNormal = smoothstep(-0.32, 0.42, nAlign);
    let wInst = select(0.20, 1.0, sInst == receiverInst);

    let w = wEllip * wNormal * wInst * sBlend;
    if (w <= 1e-5) {
      continue;
    }

    let iBase = sIdx * 4u;
    let row0 = sSurfelIrradianceRead[iBase + 0u];
    let row1 = sSurfelIrradianceRead[iBase + 1u];
    let row2 = sSurfelIrradianceRead[iBase + 2u];
    let row3 = sSurfelIrradianceRead[iBase + 3u];

    let dirIrr = ReconstructSurfelDirectionalIrradiance(row0.xyz, row1.xyz, row2.xyz, row3.xyz, shadingN);
    let totRad = vec3f(row1.w, row2.w, row3.w);

    *accIrr     += dirIrr * w;
    *accTotRad  += totRad * w;
    *accWeight  += w;
    *hitSurfels += 1u;

    if (computeDiscVis) {
      let tangentDist = sqrt(tangentDistSq);
      let discR = max(0.012, rawRad * 0.52);
      let normMetric = tangentDist / discR + normalDist * 5.0 + (1.0 - sBlend) * 0.65;
      if (normMetric < *bestDiscDist) {
        *bestDiscDist = normMetric;
        let uDisc = tangentDist / discR;
        let ring = smoothstep(0.78, 0.93, uDisc) * (1.0 - smoothstep(0.94, 1.06, uDisc));
        let radLevel = max(vec3f(0.15), totRad * 1.15 + row0.xyz * 0.38);

        let idTint = SurfelPaletteColor(sIdx);
        let litDisc = radLevel * mix(vec3f(1.0), idTint, 0.48);
        *bestDiscColor = mix(litDisc, idTint * 1.55, ring * 0.88);

        let lodTint = NaniteLodTierColor(sLod);
        let litLod  = radLevel * mix(vec3f(0.45), lodTint, 0.78);
        *bestLodColor = mix(litLod, lodTint * 1.75, ring * 0.90);
      }
    }
  }
}

fn SampleToroidalClipRing(
  headerWords    : u32,
  originAndBase  : vec4i,
  invCellAndInf  : vec4f,
  queryP         : vec3f,
  p              : vec3f,
  shadingN       : vec3f,
  geomN          : vec3f,
  receiverInst   : u32,
  computeDiscVis : bool,
  ringIrr        : ptr<function, vec3f>,
  ringTot        : ptr<function, vec3f>,
  ringW          : ptr<function, f32>,
  ringHits       : ptr<function, u32>,
  bestDiscDist   : ptr<function, f32>,
  bestDiscColor  : ptr<function, vec3f>,
  bestLodColor   : ptr<function, vec3f>,
  ringBorderGlow : ptr<function, f32>
) -> f32 {
  let scaled = queryP * invCellAndInf.xyz;
  let vWorld = vec3i(floor(scaled));
  let localVox = vWorld - originAndBase.xyz;
  if (any(localVox < vec3i(0)) || any(localVox >= vec3i(CLIP_NX, CLIP_NY, CLIP_NZ))) {
    return 0.0;
  }

  // Smooth C1 core-to-margin fade across outer 13% shell (strictly inside CPU's 14% dual-ring overlap margin!)
  let dimsF = vec3f(f32(CLIP_NX), f32(CLIP_NY), f32(CLIP_NZ));
  let normBox = clamp((scaled - vec3f(originAndBase.xyz)) / dimsF, vec3f(0.0), vec3f(1.0));
  let edgeDist = min(min(normBox.x, 1.0 - normBox.x), min(min(normBox.y, 1.0 - normBox.y), min(normBox.z, 1.0 - normBox.z)));
  let ringCoreFade = smoothstep(0.0, 0.13, edgeDist);

  if (computeDiscVis) {
    // Subtle toroidal clipmap boundary contour line for Mode 8
    let xzEdge = min(min(normBox.x, 1.0 - normBox.x), min(normBox.z, 1.0 - normBox.z));
    *ringBorderGlow = max(*ringBorderGlow, 1.0 - smoothstep(0.002, 0.014, xzEdge));
  }

  // Power-of-two bitwise toroidal wrap (32 x 16 x 32)
  let tx = bitcast<u32>(vWorld.x) & 31u;
  let ty = bitcast<u32>(vWorld.y) & 15u;
  let tz = bitcast<u32>(vWorld.z) & 31u;
  let cellIdx = u32(originAndBase.w) + ((tz << 4u) + ty) * 32u + tx;

  AccumulateSurfelCell(
    headerWords, cellIdx, p, shadingN, geomN, receiverInst, invCellAndInf.w, computeDiscVis,
    ringIrr, ringTot, ringW, ringHits, bestDiscDist, bestDiscColor, bestLodColor
  );
  return ringCoreFade;
}

fn EvaluateWorldSurfelGi(
  p              : vec3f,
  shadingN       : vec3f,
  geomN          : vec3f,
  receiverInst   : u32,
  tangentJitter  : vec2f,
  computeDiscVis : bool
) -> SurfelGatherResult {
  let headerWords = u32(uFrame.Cascade0Min.w + 0.5);
  let _unusedJitter = tangentJitter;
  let queryP = p + geomN * 0.010;

  var finalIrr    = vec3f(0.0);
  var finalTotRad = vec3f(0.0);
  var blendRemain : f32 = 1.0;
  var maxCov      : f32 = 0.0;
  var hitCount    : u32 = 0u;
  var bestDiscD   : f32 = 1e9;
  var bestDiscCol = vec3f(0.0);
  var bestLodCol  = vec3f(0.0);
  var borderGlow  : f32 = 0.0;

  let origins  = array<vec4i, 4>(uFrame.ClipRing0Origin, uFrame.ClipRing1Origin, uFrame.ClipRing2Origin, uFrame.ClipRing3Origin);
  let invCells = array<vec4f, 4>(uFrame.ClipRing0InvCell, uFrame.ClipRing1InvCell, uFrame.ClipRing2InvCell, uFrame.ClipRing3InvCell);

  // 1. Concentric Camera-Centered Toroidal 3D Clipmap Rings 0..3 (terminates in O(1) after Ring 0 when inside core!)
  for (var r = 0u; r < 4u; r += 1u) {
    if (blendRemain <= 0.002) {
      break;
    }
    var rIrr  = vec3f(0.0);
    var rTot  = vec3f(0.0);
    var rW    : f32 = 0.0;
    var rHits : u32 = 0u;
    let fade = SampleToroidalClipRing(
      headerWords, origins[r], invCells[r], queryP, p, shadingN, geomN, receiverInst, computeDiscVis,
      &rIrr, &rTot, &rW, &rHits, &bestDiscD, &bestDiscCol, &bestLodCol, &borderGlow
    );
    if (rW > 1e-4 && fade > 0.0) {
      let conf = fade * clamp(rW / 0.28, 0.0, 1.0);
      let take = blendRemain * conf;
      finalIrr    += (rIrr / rW) * take;
      finalTotRad += (rTot / rW) * take;
      blendRemain -= take;
      maxCov       = max(maxCov, rW * fade);
      hitCount    += rHits;
    }
  }

  // 2. Global Exterior Anchor Grid (Ring 4) for perimeter fallback & 150m exterior circuit rays
  if (blendRemain > 0.002) {
    let rel4 = (queryP - uFrame.Cascade1Min.xyz) * uFrame.Cascade1InvCell.xyz;
    if (all(rel4 >= vec3f(0.0)) && all(rel4 < vec3f(f32(CASCADE1_NX), f32(CASCADE1_NY), f32(CASCADE1_NZ)))) {
      let c4 = vec3i(floor(rel4));
      let cellIdx4 = ANCHOR_BASE_CELL + u32((c4.z * CASCADE1_NY + c4.y) * CASCADE1_NX + c4.x);
      var c4Irr = vec3f(0.0);
      var c4Tot = vec3f(0.0);
      var c4W   : f32 = 0.0;
      var c4Cnt : u32 = 0u;
      AccumulateSurfelCell(
        headerWords, cellIdx4, p, shadingN, geomN, receiverInst, 1.22, computeDiscVis,
        &c4Irr, &c4Tot, &c4W, &c4Cnt, &bestDiscD, &bestDiscCol, &bestLodCol
      );
      if (c4W > 1e-4) {
        let conf4 = clamp(c4W / 0.03, 0.0, 1.0);
        let take4 = blendRemain * conf4;
        finalIrr    += (c4Irr / c4W) * take4;
        finalTotRad += (c4Tot / c4W) * take4;
        blendRemain -= take4;
        maxCov       = max(maxCov, c4W);
        hitCount    += c4Cnt;
      }
    }
  }

  let skyRad = EvaluateSkyEnvironment(shadingN);
  let skyFallback = skyRad * PI;
  if (blendRemain > 0.0) {
    finalIrr    += skyFallback * blendRemain;
    finalTotRad += skyRad * blendRemain;
  }

  var res : SurfelGatherResult;
  res.irradiance     = finalIrr;
  res.totalRadiosity = finalTotRad;
  res.coverage       = maxCov;
  res.activeCount    = hitCount;
  res.discVisColor   = select(res.totalRadiosity * 0.45, bestDiscCol, bestDiscD < 1.35);
  let baseLodVis     = select(res.totalRadiosity * 0.45, bestLodCol,  bestDiscD < 1.35);
  res.lodVisColor    = mix(baseLodVis, vec3f(0.95, 0.98, 1.00), borderGlow * 0.52);
  return res;
}
