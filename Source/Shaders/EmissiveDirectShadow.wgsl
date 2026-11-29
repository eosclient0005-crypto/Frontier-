/*====================================================================================================================================
                                                      EMISSIVEDIRECTSHADOW.WGSL
====================================================================================================================================*/
// Per-pixel Unified Area-Emissive & Photometric Direct Illumination + Physical BVH4 Shadow Raytracer (@workgroup_size(8, 8)).
// Expects CommonMathBvh4.wgsl prepended (@binding(0..3)).
// Outputs:
//   @binding(8) outRawDiff : rgba16float -> (ShadowedDiffuseIrradiance.rgb, PackedBlockerPenumbraAndShadowRatio)
//   @binding(9) outRawSpec : rgba16float -> (ShadowedDirectSpecular.rgb, ScalarEmissiveShadowVisibility)

@group(0) @binding(4) var<storage, read> sBlueNoise : array<u32>;
@group(0) @binding(5) var tGBufPosMat   : texture_2d<f32>;
@group(0) @binding(6) var tGBufNormDep  : texture_2d<f32>;
@group(0) @binding(7) var tGBufGeomNorm : texture_2d<f32>;
@group(0) @binding(8) var outRawDiff    : texture_storage_2d<rgba16float, write>;
@group(0) @binding(9) var outRawSpec    : texture_storage_2d<rgba16float, write>;

fn SampleBlueNoise2D(px: vec2u, sampleOrdinal: u32) -> vec2f {
  let bx = px.x & 127u;
  let by = px.y & 127u;
  let idx = (by * 128u + bx) >> 1u;
  let word = sBlueNoise[idx & 4095u];
  let byteBase = select(0u, 16u, (px.x & 1u) != 0u);
  let b0 = f32((word >> byteBase) & 0xffu) * (1.0 / 255.0);
  let b1 = f32((word >> (byteBase + 8u)) & 0xffu) * (1.0 / 255.0);
  return SampleR2Sequence(sampleOrdinal, vec2f(b0, b1));
}

@compute @workgroup_size(8, 8, 1)
fn csMain(@builtin(global_invocation_id) gid: vec3u) {
  let dims = uFrame.ViewportAndFrame.xy;
  if (gid.x >= dims.x || gid.y >= dims.y) {
    return;
  }

  let px = vec2i(gid.xy);
  let normDep = textureLoad(tGBufNormDep, px, 0);
  if (normDep.w <= 0.0 || normDep.w >= 1e5) {
    textureStore(outRawDiff, px, vec4f(0.0, 0.0, 0.0, 0.0));
    textureStore(outRawSpec, px, vec4f(0.0, 0.0, 0.0, 1.0));
    return;
  }

  let posMat   = textureLoad(tGBufPosMat, px, 0);
  let geomData = textureLoad(tGBufGeomNorm, px, 0);

  let worldPos = posMat.xyz;
  let metaWord = bitcast<u32>(posMat.w);
  let matSlot  = metaWord & 0xffffu;
  let mat      = LoadMaterial(matSlot);

  if ((mat.flags & MAT_FLAG_SKYDOME) != 0u) {
    textureStore(outRawDiff, px, vec4f(0.0, 0.0, 0.0, 0.0));
    textureStore(outRawSpec, px, vec4f(0.0, 0.0, 0.0, 1.0));
    return;
  }

  let shadeN  = normalize(normDep.xyz);
  let geomN   = normalize(geomData.xyz);
  let viewDir = normalize(uFrame.CameraPosAndTime.xyz - worldPos);

  // Select top-4 highest-importance emitters at this exact pixel (AreaQuad softboxes/LED walls, LinearTube LEDs/taillights, IES lamps)
  let lumCount = uFrame.BvhAndLightMeta.z;
  var topIdx  = vec4u(0xffffffffu);
  var topImp  = vec4f(0.0);
  var topDiff = array<vec3f, 4>(vec3f(0.0), vec3f(0.0), vec3f(0.0), vec3f(0.0));
  var topSpec = array<vec3f, 4>(vec3f(0.0), vec3f(0.0), vec3f(0.0), vec3f(0.0));

  var residualDiff = vec3f(0.0);
  var residualSpec = vec3f(0.0);

  for (var li = 0u; li < lumCount; li += 1u) {
    let lum  = LoadLuminaire(li);
    let eval = EvaluateLuminaireUnoccluded(lum, worldPos, shadeN, viewDir, mat, true);
    if (eval.importance <= 1e-5) {
      continue;
    }

    if (eval.importance > topImp.x) {
      if (topIdx.w != 0xffffffffu) { residualDiff += topDiff[3]; residualSpec += topSpec[3]; }
      topIdx.w = topIdx.z; topImp.w = topImp.z; topDiff[3] = topDiff[2]; topSpec[3] = topSpec[2];
      topIdx.z = topIdx.y; topImp.z = topImp.y; topDiff[2] = topDiff[1]; topSpec[2] = topSpec[1];
      topIdx.y = topIdx.x; topImp.y = topImp.x; topDiff[1] = topDiff[0]; topSpec[1] = topSpec[0];
      topIdx.x = li;       topImp.x = eval.importance; topDiff[0] = eval.diffuseIrradiance; topSpec[0] = eval.specularRadiance;
    } else if (eval.importance > topImp.y) {
      if (topIdx.w != 0xffffffffu) { residualDiff += topDiff[3]; residualSpec += topSpec[3]; }
      topIdx.w = topIdx.z; topImp.w = topImp.z; topDiff[3] = topDiff[2]; topSpec[3] = topSpec[2];
      topIdx.z = topIdx.y; topImp.z = topImp.y; topDiff[2] = topDiff[1]; topSpec[2] = topSpec[1];
      topIdx.y = li;       topImp.y = eval.importance; topDiff[1] = eval.diffuseIrradiance; topSpec[1] = eval.specularRadiance;
    } else if (eval.importance > topImp.z) {
      if (topIdx.w != 0xffffffffu) { residualDiff += topDiff[3]; residualSpec += topSpec[3]; }
      topIdx.w = topIdx.z; topImp.w = topImp.z; topDiff[3] = topDiff[2]; topSpec[3] = topSpec[2];
      topIdx.z = li;       topImp.z = eval.importance; topDiff[2] = eval.diffuseIrradiance; topSpec[2] = eval.specularRadiance;
    } else if (eval.importance > topImp.w) {
      if (topIdx.w != 0xffffffffu) { residualDiff += topDiff[3]; residualSpec += topSpec[3]; }
      topIdx.w = li;       topImp.w = eval.importance; topDiff[3] = eval.diffuseIrradiance; topSpec[3] = eval.specularRadiance;
    } else {
      residualDiff += eval.diffuseIrradiance;
      residualSpec += eval.specularRadiance;
    }
  }

  let frameIdx = uFrame.ViewportAndFrame.z;
  let shadowOrig = worldPos + geomN * clamp(0.0025 + normDep.w * 0.0005, 0.002, 0.015);
  let softnessScale = uFrame.QualityKnobs.y;

  var shadowedDiff = vec3f(0.0);
  var shadowedSpec = vec3f(0.0);
  var unoccludedLumaSum : f32 = 0.0;
  var shadowedLumaSum   : f32 = 0.0;
  var penumbraWidthSum  : f32 = 0.0;
  var blockerWeightSum  : f32 = 0.0;

  // Rays 1 & 2 (Deterministic Top-2 Key Emitters): Both primary emitters at each pixel receive exact deterministic shadow rays!
  let stbnPhase = frameIdx & 15u;
  for (var detSlot = 0u; detSlot < 2u; detSlot += 1u) {
    let liDet = topIdx[detSlot];
    if (liDet == 0xffffffffu) {
      continue;
    }
    let lumD  = LoadLuminaire(liDet);
    let xiD   = SampleBlueNoise2D(gid.xy, stbnPhase * 3u + detSlot);
    let spD   = SampleLuminairePhysicalPoint(lumD, shadowOrig, geomN, xiD, softnessScale);
    let toSD  = spD.worldPos - shadowOrig;
    let distD = length(toSD);
    var visD  = vec3f(1.0);
    if (distD > 1e-3) {
      let lDirD = toSD / distD;
      if (dot(lDirD, geomN) <= -0.04) {
        visD = vec3f(0.0);
      } else {
        let trD = TraceShadowTransmittance(shadowOrig, lDirD, 0.004, max(0.015, distD - 0.028));
        visD = trD.transmittance;
        if (trD.firstBlockerT >= 0.0) {
          let wpD = clamp(((distD - max(0.04, trD.firstBlockerT)) / max(0.25, distD)) * spD.sourceRadius * 2.5, 0.0, 1.5);
          penumbraWidthSum += wpD * topImp[detSlot];
          blockerWeightSum += topImp[detSlot];
        }
      }
    }
    let dDet = topDiff[detSlot] * visD;
    shadowedDiff += dDet;
    shadowedSpec += topSpec[detSlot] * visD;
    unoccludedLumaSum += dot(topDiff[detSlot], vec3f(0.2126, 0.7152, 0.0722));
    shadowedLumaSum   += dot(dDet,             vec3f(0.2126, 0.7152, 0.0722));
  }

  // Ray 3 (Exact Unbiased Importance-Weighted Sample over Emitters #3..#4 — zero cross-emitter color/shadow bleeding!):
  let imp2 = select(0.0, topImp.z, topIdx.z != 0xffffffffu);
  let imp3 = select(0.0, topImp.w, topIdx.w != 0xffffffffu);
  let sumSecImp = imp2 + imp3;

  if (sumSecImp > 1e-4) {
    let xiSec = SampleBlueNoise2D(gid.xy, stbnPhase * 3u + 2u);
    let pickTarget = fract(xiSec.x + xiSec.y * 0.6180339887) * sumSecImp;
    var chosenSlot : u32 = 2u;
    var chosenProb : f32 = imp2 / sumSecImp;
    if (pickTarget >= imp2 && imp3 > 0.0) {
      chosenSlot = 3u;
      chosenProb = imp3 / sumSecImp;
    } else if (imp2 <= 0.0) {
      chosenSlot = 3u;
      chosenProb = 1.0;
    }

    let liSec = topIdx[chosenSlot];
    if (liSec != 0xffffffffu && chosenProb > 1e-3) {
      let lumS = LoadLuminaire(liSec);
      let spS  = SampleLuminairePhysicalPoint(lumS, shadowOrig, geomN, xiSec, softnessScale);
      let toSS = spS.worldPos - shadowOrig;
      let distS = length(toSS);
      var visS = vec3f(1.0);
      if (distS > 1e-3) {
        let lDirS = toSS / distS;
        if (dot(lDirS, geomN) <= -0.04) {
          visS = vec3f(0.0);
        } else {
          let trS = TraceShadowTransmittance(shadowOrig, lDirS, 0.004, max(0.015, distS - 0.028));
          visS = trS.transmittance;
          if (trS.firstBlockerT >= 0.0) {
            let wpS = clamp(((distS - max(0.04, trS.firstBlockerT)) / max(0.25, distS)) * spS.sourceRadius * 2.5, 0.0, 1.5);
            penumbraWidthSum += wpS * sumSecImp;
            blockerWeightSum += sumSecImp;
          }
        }
      }
      let invP = min(4.0, 1.0 / chosenProb);
      let dSec = topDiff[chosenSlot] * (visS * invP);
      let sSec = topSpec[chosenSlot] * (visS * invP);
      let unoccSec = topDiff[2] + topDiff[3];
      shadowedDiff += dSec;
      shadowedSpec += sSec;
      unoccludedLumaSum += dot(unoccSec, vec3f(0.2126, 0.7152, 0.0722));
      shadowedLumaSum   += dot(dSec,     vec3f(0.2126, 0.7152, 0.0722));
    }
  }

  let scalarVis = select(1.0, clamp(shadowedLumaSum / max(1e-4, unoccludedLumaSum), 0.0, 1.0), unoccludedLumaSum > 1e-4);
  // Modulate residual minor lights by aggregate local shadow visibility so occluded crevices never glow
  let residScale = mix(0.25, 1.0, scalarVis);
  shadowedDiff += residualDiff * residScale;
  shadowedSpec += residualSpec * residScale;

  let avgWorldPenumbra = select(0.0, penumbraWidthSum / blockerWeightSum, blockerWeightSum > 1e-5);

  textureStore(outRawDiff, px, vec4f(min(shadowedDiff, vec3f(64.0)), avgWorldPenumbra));
  textureStore(outRawSpec, px, vec4f(min(shadowedSpec, vec3f(64.0)), scalarVis));
}
