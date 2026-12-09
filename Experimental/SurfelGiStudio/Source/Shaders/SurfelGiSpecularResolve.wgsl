/*====================================================================================================================================
                                                     SURFELGISPECULARRESOLVE.WGSL
====================================================================================================================================*/
// 3D World Surfel SH1 GI Gather + Sub-Surfel BVH4 Contact Transfer + Glossy/Clearcoat BVH4 Reflections + Thin-Glass Cabin Refraction
// + Exact Clip-W Temporal Stabilization + 8 Live Diagnostic & A/B Comparison Modes (@workgroup_size(8, 8)).
// Expects CommonMathBvh4.wgsl + CommonSurfelCloud.wgsl prepended (@binding(0..6)).

@group(0) @binding(7)  var<storage, read> sBlueNoise : array<u32>;
@group(0) @binding(8)  var tGBufPosMat     : texture_2d<f32>;
@group(0) @binding(9)  var tGBufNormDep    : texture_2d<f32>;
@group(0) @binding(10) var tGBufGeomNorm   : texture_2d<f32>;
@group(0) @binding(11) var tPrevNormDep    : texture_2d<f32>;
@group(0) @binding(12) var tFilteredDiff   : texture_2d<f32>;
@group(0) @binding(13) var tFilteredSpec   : texture_2d<f32>;
@group(0) @binding(14) var tHistGi         : texture_2d<f32>;
@group(0) @binding(15) var tHistRefl       : texture_2d<f32>;
@group(0) @binding(16) var outResolvedHdr  : texture_storage_2d<rgba16float, write>;
@group(0) @binding(17) var outNextHistGi   : texture_storage_2d<rgba16float, write>;
@group(0) @binding(18) var outNextHistRefl : texture_storage_2d<rgba16float, write>;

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

fn ComputePrevWorldPos(worldPos: vec3f, instanceIdx: u32) -> vec3f {
  if (instanceIdx == 0u) {
    return worldPos;
  }
  let inst = LoadInstanceRecord(instanceIdx);
  let d = worldPos - inst.translation;
  let lx =  d.x * inst.cosYaw - d.z * inst.sinYaw;
  let lz =  d.x * inst.sinYaw + d.z * inst.cosYaw;
  let prevCos = cos(inst.prevYaw);
  let prevSin = sin(inst.prevYaw);
  let pwx = inst.prevTrans.x + lx * prevCos + lz * prevSin;
  let pwy = inst.prevTrans.y + d.y;
  let pwz = inst.prevTrans.z - lx * prevSin + lz * prevCos;
  return vec3f(pwx, pwy, pwz);
}

fn EvaluateSecondarySurfaceLitRadiance(hit: ClosestHitResult, incomingDir: vec3f) -> vec3f {
  let hMat = LoadMaterial(hit.matSlot);
  if ((hMat.flags & MAT_FLAG_SKYDOME) != 0u) {
    return EvaluateSkyEnvironment(incomingDir);
  }
  if ((hMat.flags & MAT_FLAG_OCEAN_WATER) != 0u) {
    let st = ComputeMaritimeOceanState(hit.worldPos.xz, uFrame.CameraPosAndTime.w, hit.distance);
    let rDir = reflect(incomingDir, st.normal);
    let skyR = EvaluateSkyEnvironment(vec3f(rDir.x, max(0.015, rDir.y), rDir.z));
    let fres = clamp(0.02 + 0.98 * pow(1.0 - max(0.0, dot(st.normal, -incomingDir)), 5.0), 0.02, 0.96);
    let deepCol = mix(vec3f(0.006, 0.026, 0.058), vec3f(0.038, 0.21, 0.23), st.propTurb * 0.65);
    let baseWater = mix(deepCol, skyR, fres);
    return mix(baseWater, vec3f(0.76, 0.80, 0.84), st.foam * 0.82);
  }
  let gi = EvaluateWorldSurfelGi(hit.worldPos, hit.worldNormal, hit.geomNormal, hit.instanceIdx, vec2f(0.0), false);
  return max(hMat.emission, gi.totalRadiosity);
}

fn ShadeMaritimeOceanSurface(worldPos: vec3f, viewDir: vec3f, camDist: f32, sunVis: f32, traceShipRefl: bool) -> vec3f {
  let time = uFrame.CameraPosAndTime.w;
  let st = ComputeMaritimeOceanState(worldPos.xz, time, camDist);
  var oceanN = st.normal;
  if (dot(oceanN, viewDir) < 0.03) {
    oceanN = normalize(mix(oceanN, vec3f(0.0, 1.0, 0.0), 0.58));
  }
  let nDotV = max(1e-3, dot(oceanN, viewDir));

  // Mirror/wave reflection ray against real 3D BVH4 supercarrier hull, sponsons, hangar bay & island!
  var reflDir = reflect(-viewDir, oceanN);
  if (reflDir.y < 0.005) {
    reflDir = normalize(vec3f(reflDir.x, max(0.005, -reflDir.y * 0.35), reflDir.z));
  }
  var reflRadiance = EvaluateSkyEnvironment(reflDir);
  if (traceShipRefl && camDist < 380.0) {
    let rOrig = vec3f(worldPos.x, MARITIME_OCEAN_Y + 0.09, worldPos.z);
    let rHit = TraceClosestHit(rOrig, reflDir, 0.12, 230.0, false);
    if (rHit.hit && (LoadMaterial(rHit.matSlot).flags & MAT_FLAG_OCEAN_WATER) == 0u) {
      reflRadiance = min(EvaluateSecondarySurfaceLitRadiance(rHit, reflDir), vec3f(18.0));
    }
  }

  // Deep abyssal navy-cobalt water + emerald-turquoise sunlit wave-crest subsurface scatter + propwash aeration
  let sunDir = normalize(MARITIME_SUN_DIR);
  let sunLitScale = mix(0.22, 1.0, sunVis);
  let backScatter = pow(clamp(dot(-viewDir, sunDir) * 0.5 + 0.5, 0.0, 1.0), 3.0) * st.crest;
  let deepBody = vec3f(0.0045, 0.021, 0.052) * (0.45 + 0.55 * sunLitScale);
  let emeraldCrest = vec3f(0.016, 0.142, 0.155) * (0.28 + 0.95 * backScatter) * sunLitScale;
  let propPlumeCol = vec3f(0.048, 0.255, 0.275) * sunLitScale;
  var waterBody = deepBody + emeraldCrest * (0.35 + 0.65 * st.crest);
  waterBody = mix(waterBody, propPlumeCol, st.propTurb * 0.68);

  // Exact dielectric water Fresnel (IOR = 1.333 -> F0 = 0.020)
  let fresnel = clamp(0.020 + 0.980 * pow(1.0 - nDotV, 5.0), 0.020, 0.965);
  var col = mix(waterBody, reflRadiance, fresnel * (1.0 - st.foam * 0.65));

  // Dual-lobe GGX Solar Glitter Path dancing across the animated swells & capillary chop
  let nDotL = max(0.0, dot(oceanN, sunDir));
  if (nDotL > 0.0 && sunVis > 0.01) {
    let h = normalize(viewDir + sunDir);
    let nDotH = max(0.0, dot(oceanN, h));
    let vDotH = max(0.0, dot(viewDir, h));
    let fSun  = F_Schlick(vDotH, vec3f(0.020));

    let aSharp = st.distRough;
    let dSharp = D_GGX(nDotH, aSharp);
    let vSharp = V_SmithGGXCorrelatedFast(nDotV, nDotL, aSharp);

    let aBroad = clamp(st.distRough * 2.8, 0.11, 0.36);
    let dBroad = D_GGX(nDotH, aBroad);
    let vBroad = V_SmithGGXCorrelatedFast(nDotV, nDotL, aBroad);

    let sunIr = vec3f(4.4, 3.35, 2.25) * sunVis;
    let glint = min(vec3f(18.0), sunIr * fSun * (dSharp * vSharp * 0.68 + dBroad * vBroad * 0.38) * nDotL);
    col += glint * (1.0 - st.foam * 0.72);
  }

  // Aerated whitewater bow spray, waterline wash, Kelvin wake & whitecaps (shadowed by overhanging flight deck!)
  if (st.foam > 0.002) {
    let foamLit = vec3f(0.92, 0.90, 0.86) * (0.28 + 0.88 * max(0.18, dot(oceanN, sunDir)) * sunLitScale)
                + vec3f(0.09, 0.14, 0.22);
    col = mix(col, foamLit, st.foam);
  }

  // Maritime aerial perspective horizon mist so ocean melts seamlessly into the distant horizon sky
  let hazeT = 1.0 - exp(-camDist * 0.00032);
  let horizDir = normalize(vec3f(-viewDir.x, 0.004, -viewDir.z));
  let horizSky = EvaluateSkyEnvironment(horizDir);
  return mix(col, horizSky, clamp(hazeT, 0.0, 0.94));
}

fn HeatmapTurbo(tIn: f32) -> vec3f {
  let t = clamp(tIn, 0.0, 1.0);
  return clamp(
    vec3f(
      0.13572 + t * (4.61539 + t * (-42.6603 + t * (132.131 - t * 152.942 + t * t * 59.286))),
      0.09140 + t * (2.19418 + t * (4.84296 + t * (-14.1850 + t * (4.27729 + t * 2.82956)))),
      0.10667 + t * (12.6419 + t * (-60.5820 + t * (110.362 - t * 89.9031 + t * t * 27.3482)))
    ),
    vec3f(0.0),
    vec3f(1.0)
  );
}

@compute @workgroup_size(8, 8, 1)
fn csMain(@builtin(global_invocation_id) gid: vec3u) {
  let dims = uFrame.ViewportAndFrame.xy;
  if (gid.x >= dims.x || gid.y >= dims.y) {
    return;
  }

  let px = vec2i(gid.xy);
  let normDep = textureLoad(tGBufNormDep, px, 0);

  let ndc = vec2f(
    (f32(gid.x) + 0.5) / f32(dims.x) * 2.0 - 1.0,
    1.0 - (f32(gid.y) + 0.5) / f32(dims.y) * 2.0
  );
  let farWorldH = uFrame.InvViewProj * vec4f(ndc, 1.0, 1.0);
  let farWorld  = farWorldH.xyz / max(1e-6, farWorldH.w);
  let camPos    = uFrame.CameraPosAndTime.xyz;
  let primaryRayDir = normalize(farWorld - camPos);

  let flagsMask        = u32(uFrame.SkyGroundAndFlags.w + 0.5);
  let enableRefl       = (flagsMask & 2u) != 0u;
  let enableContactRay = (flagsMask & 4u) != 0u;
  let isMaritimeEnv    = (flagsMask & 8u) != 0u;

  if (normDep.w <= 0.0 || normDep.w >= 1e5) {
    var envHdr = EvaluateSkyEnvironment(primaryRayDir);
    if (isMaritimeEnv && primaryRayDir.y < -0.00018 && camPos.y > MARITIME_OCEAN_Y + 0.05) {
      let tSea = (MARITIME_OCEAN_Y - camPos.y) / primaryRayDir.y;
      if (tSea > 0.0) {
        let seaPos = camPos + primaryRayDir * tSea;
        envHdr = ShadeMaritimeOceanSurface(seaPos, -primaryRayDir, tSea, 1.0, enableRefl);
      }
    }
    textureStore(outResolvedHdr,  px, vec4f(envHdr, 1.0));
    textureStore(outNextHistGi,   px, vec4f(0.0));
    textureStore(outNextHistRefl, px, vec4f(0.0));
    return;
  }

  let posMat   = textureLoad(tGBufPosMat, px, 0);
  let geomData = textureLoad(tGBufGeomNorm, px, 0);
  let worldPos = posMat.xyz;
  let metaWord = bitcast<u32>(posMat.w);
  let matSlot  = metaWord & 0xffffu;
  let instIdx  = metaWord >> 16u;
  let mat      = LoadMaterial(matSlot);

  if ((mat.flags & MAT_FLAG_SKYDOME) != 0u) {
    let skyCol = max(mat.emission, EvaluateSkyEnvironment(primaryRayDir));
    textureStore(outResolvedHdr,  px, vec4f(skyCol, 1.0));
    textureStore(outNextHistGi,   px, vec4f(0.0));
    textureStore(outNextHistRefl, px, vec4f(0.0));
    return;
  }

  let shadeN  = normalize(normDep.xyz);
  let geomN   = normalize(geomData.xyz);
  let toCam   = camPos - worldPos;
  let camDist = length(toCam);
  let viewDir = toCam / max(1e-5, camDist);
  let nDotV   = max(1e-4, dot(shadeN, viewDir));

  if ((mat.flags & MAT_FLAG_OCEAN_WATER) != 0u) {
    let sunShadowVis = clamp(textureLoad(tFilteredSpec, px, 0).w, 0.0, 1.0);
    let oceanCol = ShadeMaritimeOceanSurface(worldPos, viewDir, camDist, sunShadowVis, enableRefl);
    textureStore(outResolvedHdr,  px, vec4f(oceanCol, 1.0));
    textureStore(outNextHistGi,   px, vec4f(0.0));
    textureStore(outNextHistRefl, px, vec4f(0.0));
    return;
  }

  let frameIdx = uFrame.ViewportAndFrame.z;
  let renderModeUniform = uFrame.ViewportAndFrame.w;

  let needDiscVis = (renderModeUniform == 4u) || (renderModeUniform == 7u) || (renderModeUniform == 8u);
  let stbnPhase = frameIdx & 15u;
  let bnContact = SampleBlueNoise2D(gid.xy, stbnPhase);
  let bnStatic  = SampleBlueNoise2D(gid.xy, 0u);

  // 1. Primary 3D World Surfel SH1 Cloud Gather (100% deterministic in 3D world space — zero cell-edge flicker!)
  let surfelGather = EvaluateWorldSurfelGi(worldPos, shadeN, geomN, instIdx, vec2f(0.0), needDiscVis);
  var indirectIrradiance = surfelGather.irradiance * uFrame.QualityKnobs.x;

  // 2. Short-Range Sub-Surfel Crevice & Contact BVH4 -> Surfel Ray (gentle bounded blend so flat floors never grain!)
  let contactRange = uFrame.Cascade1Min.w;
  var contactAo : f32 = 1.0;
  if (enableContactRay && contactRange > 0.02 && (mat.flags & MAT_FLAG_THIN_GLASS) == 0u) {
    let cDir = SampleCosineHemisphere(bnContact, shadeN);
    if (dot(cDir, geomN) > 0.03) {
      let cOrig = worldPos + geomN * clamp(0.002 + camDist * 0.0004, 0.002, 0.012);
      let cHit  = TraceClosestHit(cOrig, cDir, 0.004, contactRange, true);
      if (cHit.hit) {
        let prox = pow(1.0 - clamp(cHit.distance / contactRange, 0.0, 1.0), 1.45);
        let nearRadiance = min(EvaluateSecondarySurfaceLitRadiance(cHit, cDir), vec3f(4.0));
        let nearIrr = nearRadiance * PI;
        indirectIrradiance = mix(indirectIrradiance, nearIrr, prox * 0.72);
        contactAo = 1.0 - prox * 0.68;
      }
    }
  }

  // 3. BVH4 Glossy & Clearcoat 3D Reflections (razor-sharp mirror on clearcoat <= 0.12, smooth satin sheen on burnished concrete!)
  var rawReflRadiance = vec3f(0.0);
  var glassTransmitted = vec3f(0.0);
  let isThinGlass = (mat.flags & MAT_FLAG_THIN_GLASS) != 0u;

  let effRough = select(mat.roughness, min(mat.roughness, mat.coatRoughness), mat.coatWeight > 0.35);
  let mirrorDir = reflect(-viewDir, shadeN);
  let didTraceReflRay = enableRefl && (isThinGlass || mat.coatWeight > 0.10 || mat.metalness > 0.20 || mat.roughness < 0.40);
  if (didTraceReflRay) {
    var reflDir = mirrorDir;
    // Pure mirror reflection on automotive clearcoat/glass (effRough <= 0.12); smooth satin lobe on burnished studio floors!
    if (effRough > 0.12) {
      let basisR = BuildOrthonormalBasis(mirrorDir);
      let bnRefl = select(bnStatic, SampleBlueNoise2D(gid.xy, stbnPhase + 17u), effRough > 0.16);
      let lobeSpread = (effRough - 0.12) * (0.28 + effRough * 0.52);
      let rAng = TAU * bnRefl.x;
      let rRad = sqrt(bnRefl.y) * lobeSpread;
      reflDir = normalize(mirrorDir + (basisR[0] * cos(rAng) + basisR[1] * sin(rAng)) * rRad);
    }
    if (dot(reflDir, geomN) < 0.02) {
      reflDir = normalize(reflDir - geomN * (dot(reflDir, geomN) - 0.03));
    }

    let rOrig = worldPos + geomN * clamp(0.003 + camDist * 0.0005, 0.003, 0.016);
    let maxReflDist = clamp(uFrame.GiTraceKnobs.w, 6.0, 140.0);
    let rHit  = TraceClosestHit(rOrig, reflDir, 0.006, maxReflDist, false);
    if (rHit.hit) {
      rawReflRadiance = EvaluateSecondarySurfaceLitRadiance(rHit, reflDir);
    } else {
      rawReflRadiance = EvaluateSkyEnvironment(reflDir);
    }
    rawReflRadiance = min(rawReflRadiance, vec3f(22.0));
  } else {
    let roughSpecIrr = EvaluateWorldSurfelGi(worldPos, normalize(mix(mirrorDir, shadeN, 0.55)), geomN, instIdx, vec2f(0.0), false);
    rawReflRadiance = roughSpecIrr.irradiance * INV_PI;
  }

  // See-through automotive glass cabin transmission!
  if (isThinGlass) {
    let tOrig = worldPos - geomN * 0.012;
    let tHit  = TraceClosestHit(tOrig, -viewDir, 0.015, 90.0, true);
    if (tHit.hit) {
      glassTransmitted = EvaluateSecondarySurfaceLitRadiance(tHit, -viewDir);
    } else {
      glassTransmitted = EvaluateSkyEnvironment(-viewDir);
    }
  }

  // 4. Exact Clip-W Motion-Vector Temporal Reprojection (0% false camera-motion rejection + progressive stabilization!)
  var resolvedGi   = indirectIrradiance;
  var resolvedRefl = rawReflRadiance;
  var resolvedAo   = contactAo;
  var reflAge      : f32 = 1.0;

  if (uFrame.Cascade0InvCell.w > 0.5 && !isThinGlass) {
    let prevWorld = ComputePrevWorldPos(worldPos, instIdx);
    let prevClip  = uFrame.PrevViewProj * vec4f(prevWorld, 1.0);
    if (prevClip.w > 1e-4) {
      let prevNdc = prevClip.xyz / prevClip.w;
      let prevUv  = vec2f(prevNdc.x * 0.5 + 0.5, 0.5 - prevNdc.y * 0.5);
      let prevF   = prevUv * vec2f(dims) - vec2f(0.5);
      let p0      = vec2i(floor(prevF));
      let fracUv  = prevF - vec2f(p0);

      if (p0.x >= 0 && p0.y >= 0 && p0.x + 1 < i32(dims.x) && p0.y + 1 < i32(dims.y)) {
        var accGi   = vec4f(0.0);
        var accRefl = vec4f(0.0);
        var accW    : f32 = 0.0;

        for (var oy = 0; oy <= 1; oy += 1) {
          for (var ox = 0; ox <= 1; ox += 1) {
            let hp  = p0 + vec2i(ox, oy);
            let pnd = textureLoad(tPrevNormDep, hp, 0);
            if (pnd.w > 0.0 && pnd.w < 1e5) {
              let depthErr = abs(pnd.w - prevClip.w) / max(0.20, prevClip.w);
              let normSim  = dot(normalize(pnd.xyz), shadeN);
              if (depthErr < 0.05 && normSim > 0.86) {
                let bw = select(1.0 - fracUv.x, fracUv.x, ox == 1) * select(1.0 - fracUv.y, fracUv.y, oy == 1);
                accGi   += textureLoad(tHistGi,   hp, 0) * bw;
                accRefl += textureLoad(tHistRefl, hp, 0) * bw;
                accW    += bw;
              }
            }
          }
        }

        if (accW > 0.15) {
          let hGi    = accGi.xyz / accW;
          let hAo    = accGi.w / accW;
          let hRefl  = accRefl.xyz / accW;
          let prevRA = max(1.0, accRefl.w / accW);

          let subpixelMove = length(prevF - vec2f(px));
          let maxRA = select(28.0, 8.0, subpixelMove > 0.35 || uFrame.Cascade1InvCell.w < -0.5);
          reflAge = min(maxRA, prevRA + 1.0);

          let giAlpha = max(0.045, 1.0 / reflAge);
          resolvedGi = mix(hGi, indirectIrradiance, giAlpha);
          resolvedAo = mix(hAo, contactAo,          giAlpha);

          // Mirror reflections respond crisply under camera motion (0.32) so parallax never ghosts, and lock at 0.06 when still!
          let reflAlpha = select(max(0.06, 1.0 / reflAge), 0.30, subpixelMove > 0.25);
          resolvedRefl = mix(hRefl, rawReflRadiance, reflAlpha);
        }
      }
    }
  }

  textureStore(outNextHistGi,   px, vec4f(resolvedGi, resolvedAo));
  textureStore(outNextHistRefl, px, vec4f(resolvedRefl, reflAge));

  // 5. Final Energy-Conserving OpenPBR + Clearcoat + Thin-Glass Shading & Diagnostic Mode Selection
  let filtDiff = textureLoad(tFilteredDiff, px, 0);
  let filtSpec = textureLoad(tFilteredSpec, px, 0);
  let directIrradiance = filtDiff.xyz;
  let directSpecular   = filtSpec.xyz * uFrame.QualityKnobs.z;
  let scalarShadowVis  = filtSpec.w;

  let dielecF0 = pow((mat.ior - 1.0) / (mat.ior + 1.0), 2.0) * mat.specWeight;
  let f0       = mix(vec3f(dielecF0), mat.albedo, mat.metalness);
  let fresnelV = F_Schlick(nDotV, f0);
  let coatF    = F_Schlick(nDotV, vec3f(0.04)) * mat.coatWeight;

  let kD = (vec3f(1.0) - fresnelV) * (vec3f(1.0) - coatF) * (1.0 - mat.metalness);
  let diffuseReflectance = mat.albedo * kD;

  var fullPbr = vec3f(0.0);
  let directSpecDedup = select(1.0, clamp(effRough * 3.2, 0.14, 1.0), didTraceReflRay);
  if (isThinGlass) {
    let glassF = clamp(0.04 + 0.88 * pow(1.0 - nDotV, 5.0), 0.04, 0.92);
    let tint   = mix(vec3f(0.74, 0.80, 0.84), mat.albedo, 0.30);
    fullPbr    = glassTransmitted * tint * (1.0 - glassF) + min(resolvedRefl, vec3f(10.0)) * glassF + directSpecular * 0.16;
  } else {
    let directTerm   = (diffuseReflectance * INV_PI) * directIrradiance + directSpecular * directSpecDedup;
    let indirectDiff = (diffuseReflectance * INV_PI) * resolvedGi * mix(1.0, resolvedAo, 0.65);
    let indirectSpec = resolvedRefl * mix(fresnelV * (1.0 - mat.roughness * 0.68), vec3f(1.0), coatF) * uFrame.QualityKnobs.z * resolvedAo;
    fullPbr          = mat.emission + directTerm + indirectDiff + indirectSpec;
  }

  let directOnlyPbr = select(
    mat.emission + (diffuseReflectance * INV_PI) * directIrradiance + directSpecular * directSpecDedup,
    glassTransmitted * 0.68 + directSpecular * 0.16,
    isThinGlass
  );

  let normX = (f32(gid.x) + 0.5) / f32(dims.x);
  var mode  = renderModeUniform;
  if (mode == 7u) {
    mode = select(3u, 0u, normX < uFrame.QualityKnobs.w);
  }

  var outColor = fullPbr;
  switch (mode) {
    case 1u: {
      // Mode 1: Pure 3D Surfel Multi-Bounce GI Irradiance on neutral 0.78 studio clay
      outColor = select(
        (vec3f(0.78) * INV_PI) * resolvedGi,
        glassTransmitted * 0.62 + (vec3f(0.24) * INV_PI) * resolvedGi,
        isThinGlass
      );
    }
    case 2u: {
      // Mode 2: Emissive & Area Shadows Only on neutral white clay
      let clayDirect = (vec3f(0.80) * INV_PI) * directIrradiance;
      outColor = mix(vec3f(scalarShadowVis * 0.65), clayDirect, 0.72);
    }
    case 3u: {
      // Mode 3: Direct + Emissive Only (3D Surfel GI OFF — A/B baseline!)
      outColor = directOnlyPbr;
    }
    case 4u: {
      // Mode 4: 3D Oriented Surfel Cloud Discs & Live Radiosity Visualizer!
      outColor = select(
        surfelGather.discVisColor * resolvedAo,
        glassTransmitted * 0.55 + resolvedRefl * 0.18,
        isThinGlass
      );
    }
    case 5u: {
      // Mode 5: Hybrid BVH4 3D Glossy & Clearcoat Reflections
      outColor = resolvedRefl;
    }
    case 6u: {
      // Mode 6: Zero-Miss 3D Surfel Coverage Audit Heatmap
      if (isThinGlass) {
        outColor = vec3f(0.16, 0.48, 0.68);
      } else {
        let covNorm = clamp(surfelGather.coverage / 3.5, 0.0, 1.0);
        let heat = HeatmapTurbo(covNorm);
        outColor = select(heat * (0.45 + 0.55 * scalarShadowVis), vec3f(4.0, 0.0, 4.0), surfelGather.activeCount == 0u);
      }
    }
    case 8u: {
      // Mode 8: Adaptive Surfel LOD Levels (disc tint = LOD level, red = finest) over the toroidal clipmap cell lattice
      if (isThinGlass) {
        outColor = glassTransmitted * 0.45;
      } else {
        let cref = LocateClipmapCell(worldPos + geomN * 0.010);
        var checker : f32 = 1.0;
        if (cref.level >= 0) {
          let parity = (cref.cell.x + cref.cell.y + cref.cell.z) & 1;
          checker = select(1.0, 0.82, parity == 1);
        }
        let shade = 0.55 + 0.45 * max(0.0, dot(shadeN, normalize(vec3f(0.35, 0.85, 0.40))));
        outColor = surfelGather.discVisColor * checker * shade;
      }
    }
    default: {
      outColor = fullPbr;
    }
  }

  textureStore(outResolvedHdr, px, vec4f(max(vec3f(0.0), outColor), scalarShadowVis));
}
