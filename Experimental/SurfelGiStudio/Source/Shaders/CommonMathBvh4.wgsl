/*====================================================================================================================================
                                                        COMMONMATHBVH4.WGSL
====================================================================================================================================*/
// Strict WGSL 1.0 shared library (zero ptr<storage> arguments for universal WebGPU compatibility):
//   - FrameUniforms (@group(0) @binding(0))
//   - Two-Level 64-byte 4-Wide Quantized BVH4 (TLAS4 + BLAS4) (@binding(1) sSceneBvh, @binding(2) sSceneTriangles)
//   - Unified Materials + AreaQuad + LinearTube + 128x32 Type-C IES Luminaires (@binding(3) sMaterialsAndLights)

const PI      : f32 = 3.141592653589793;
const INV_PI  : f32 = 0.3183098861837907;
const TAU     : f32 = 6.283185307179586;
const EMPTY_LINK : u32 = 0xffffffffu;

const VEHICLE_PAINT_SENTINEL   : u32 = 62u;
const VEHICLE_CALIPER_SENTINEL : u32 = 63u;

const MAT_FLAG_THIN_GLASS  : u32 = 1u;
const MAT_FLAG_EMISSIVE    : u32 = 2u;
const MAT_FLAG_SKYDOME     : u32 = 4u;
const MAT_FLAG_OCEAN_WATER : u32 = 8u;

const MARITIME_OCEAN_Y : f32   = -13.5;
const MARITIME_SUN_DIR : vec3f = vec3f(-0.624695, 0.341882, -0.702081);

// Camera-centred toroidal surfel clipmap (must match Source/SurfelGI/ToroidalSurfelClipmap.js)
const CLIPMAP_LEVELS          : i32 = 6;
const CLIPMAP_RES             : i32 = 32;
const CLIPMAP_MASK            : i32 = 31;
const CLIPMAP_CELLS_PER_LEVEL : u32 = 32768u;
const CLIPMAP_TOTAL_CELLS     : u32 = 196608u;

struct FrameUniforms {
  ViewProj          : mat4x4f,
  PrevViewProj      : mat4x4f,
  InvViewProj       : mat4x4f,
  CameraPosAndTime  : vec4f,   // xyz = CameraPos, w = TimeSec
  ViewportAndFrame  : vec4u,   // x = Width, y = Height, z = FrameIndex, w = RenderMode
  BvhAndLightMeta   : vec4u,   // x = TlasRootNode, y = InstanceTableVec4Offset, z = LuminaireCount, w = LuminaireBaseVec4
  TreeAndIesMeta    : vec4u,   // x = LightTreeBaseVec4, y = LightTreeNodeCount, z = IesBaseVec4, w = SurfelCount
  Cascade0Min       : vec4f,   // xyz = reserved, w = f32(GridHeaderWordCount)
  Cascade0InvCell   : vec4f,   // xyz = reserved, w = HistoryValidFlag (0 or 1)
  Cascade1Min       : vec4f,   // xyz = reserved, w = SubSurfelContactRange
  Cascade1InvCell   : vec4f,   // xyz = reserved, w = SurfelWarmupBurstFlag
  SkyTopAndExposure : vec4f,   // xyz = SkyTopAmbient, w = ExposureScale
  SkyGroundAndFlags : vec4f,   // xyz = SkyGroundAmbient, w = FlagsBitmaskF (bit0=DustMotes, bit1=EnableReflections, bit2=EnableContactRay)
  QualityKnobs      : vec4f,   // x = GiMultiplier, y = ShadowSoftness, z = SpecularMultiplier, w = SplitScreenNormX
  GiTraceKnobs      : vec4f,   // x = GiRaysPerSurfel, y = GiMaxTraceDist, z = SurfelDiffusionStrength, w = ReflMaxTraceDist
  ClipmapMeta       : vec4f,   // x = Level-0 cell size (m), y = 1 / Level-0 cell size, z = LOD detail, w = reserved
  ClipmapOrigin     : array<vec4i, 6>, // xyz = world-cell origin of each toroidal clipmap window (level L cell = x * 2^L)
};

@group(0) @binding(0) var<uniform> uFrame : FrameUniforms;
@group(0) @binding(1) var<storage, read> sSceneBvh : array<vec4u>;
@group(0) @binding(2) var<storage, read> sSceneTriangles : array<vec4f>;
@group(0) @binding(3) var<storage, read> sMaterialsAndLights : array<vec4f>;

/*------------------------------------------------------------------------------------------------------------------------------------
  HASHING, QUASI-RANDOM SAMPLING & BASIS HELPERS
------------------------------------------------------------------------------------------------------------------------------------*/
fn PcgHash(input: u32) -> u32 {
  let state = input * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn HashToUnitFloat(seed: u32) -> f32 {
  return f32(PcgHash(seed)) * (1.0 / 4294967296.0);
}

fn SampleR2Sequence(index: u32, jitter: vec2f) -> vec2f {
  let f = f32(index + 1u);
  return fract(jitter + vec2f(f * 0.7548776662, f * 0.5698402910));
}

fn BuildOrthonormalBasis(n: vec3f) -> mat3x3f {
  let signZ = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (signZ + n.z);
  let b = n.x * n.y * a;
  let t = vec3f(1.0 + signZ * n.x * n.x * a, signZ * b, -signZ * n.x);
  let btan = vec3f(b, signZ + n.y * n.y * a, -n.y);
  return mat3x3f(normalize(t), normalize(btan), n);
}

fn SampleCosineHemisphere(u: vec2f, n: vec3f) -> vec3f {
  let phi = TAU * u.x;
  let cosTheta = sqrt(clamp(1.0 - u.y, 0.0, 1.0));
  let sinTheta = sqrt(clamp(u.y, 0.0, 1.0));
  let basis = BuildOrthonormalBasis(n);
  return normalize(basis[0] * (cos(phi) * sinTheta) + basis[1] * (sin(phi) * sinTheta) + basis[2] * cosTheta);
}

fn UnpackOctNormal(packedF32: f32) -> vec3f {
  let u = bitcast<u32>(packedF32);
  let qx = f32(i32(u << 16u) >> 16) * (1.0 / 32767.0);
  let qz = f32(i32(u) >> 16) * (1.0 / 32767.0);
  var n = vec3f(qx, 1.0 - abs(qx) - abs(qz), qz);
  if (n.y < 0.0) {
    let ox = (1.0 - abs(n.z)) * select(-1.0, 1.0, n.x >= 0.0);
    let oz = (1.0 - abs(n.x)) * select(-1.0, 1.0, n.z >= 0.0);
    n.x = ox;
    n.z = oz;
  }
  return normalize(n);
}

fn SafeInverseRayDir(d: vec3f) -> vec3f {
  let eps = 1e-8;
  let sx = select(-1.0, 1.0, d.x >= 0.0);
  let sy = select(-1.0, 1.0, d.y >= 0.0);
  let sz = select(-1.0, 1.0, d.z >= 0.0);
  return vec3f(
    1.0 / select(d.x, sx * eps, abs(d.x) < eps),
    1.0 / select(d.y, sy * eps, abs(d.y) < eps),
    1.0 / select(d.z, sz * eps, abs(d.z) < eps)
  );
}

fn MaritimeHash21(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

fn MaritimeNoise2(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = MaritimeHash21(i);
  let b = MaritimeHash21(i + vec2f(1.0, 0.0));
  let c = MaritimeHash21(i + vec2f(0.0, 1.0));
  let d = MaritimeHash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn MaritimeFbm4(pIn: vec2f) -> f32 {
  var p = pIn;
  var acc : f32 = 0.0;
  var amp : f32 = 0.52;
  let rot = mat2x2f(0.80, -0.60, 0.60, 0.80);
  for (var k = 0u; k < 4u; k += 1u) {
    acc += amp * MaritimeNoise2(p);
    p = (rot * p) * 2.03 + vec2f(17.1, 31.7);
    amp *= 0.50;
  }
  return acc;
}

fn CarrierWaterlineHalfBeamWgsl(z: f32) -> f32 {
  let u = clamp((z + 98.5) / 200.5, 0.0, 1.0);
  let bowGrow = pow(sin(min(1.0, u / 0.38) * (PI * 0.5)), 0.82);
  let sternTaper = 1.0 - 0.19 * smoothstep(0.76, 1.0, u);
  return 0.55 + 16.25 * bowGrow * sternTaper;
}

struct MaritimeOceanState {
  normal    : vec3f,
  foam      : f32,
  crest     : f32,
  propTurb  : f32,
  distRough : f32,
};

fn ComputeMaritimeOceanState(xz: vec2f, time: f32, camDist: f32) -> MaritimeOceanState {
  var slope = vec2f(0.0);
  var crestAcc : f32 = 0.0;

  // 6 directional open-ocean swell + cross-sea + wind-chop wave trains (filtered smoothly by distance to prevent horizon aliasing)
  let dirs = array<vec2f, 6>(
    vec2f( 0.83205,  0.55470),
    vec2f( 0.94868, -0.31623),
    vec2f( 0.51450,  0.85749),
    vec2f(-0.44721,  0.89443),
    vec2f( 0.70711, -0.70711),
    vec2f( 0.24254,  0.97014)
  );
  let freqs  = array<f32, 6>(0.125, 0.235, 0.430, 0.860, 1.850, 3.900);
  let amps   = array<f32, 6>(0.44,  0.26,  0.145, 0.072, 0.031, 0.013);
  let speeds = array<f32, 6>(1.35,  1.85,  2.45,  3.25,  4.40,  5.80);

  for (var i = 0u; i < 6u; i += 1u) {
    let k = freqs[i];
    let atten = 1.0 / (1.0 + camDist * k * 0.0135);
    let ph = dot(xz, dirs[i]) * k - time * speeds[i];
    let s  = sin(ph);
    let c  = cos(ph);
    // Trochoidal sharpened crest: exp(0.45 * s) steepens crests and broadens troughs like real deep-water gravity waves
    let sharp = exp(s * 0.42);
    let dHdPhase = amps[i] * k * c * sharp * atten;
    slope += dirs[i] * dHdPhase;
    crestAcc += max(0.0, s) * amps[i] * atten;
  }

  // Fine capillary wind ripples close to the camera
  let capFade = 1.0 / (1.0 + camDist * 0.032);
  if (capFade > 0.04) {
    let uvA = xz * 0.62 + vec2f(-time * 0.48, time * 0.34);
    let uvB = xz * 1.48 + vec2f( time * 0.62, time * 0.51);
    let nx = (MaritimeNoise2(uvA + vec2f(0.35, 0.0)) - MaritimeNoise2(uvA - vec2f(0.35, 0.0))) * 0.22
           + (MaritimeNoise2(uvB + vec2f(0.35, 0.0)) - MaritimeNoise2(uvB - vec2f(0.35, 0.0))) * 0.14;
    let nz = (MaritimeNoise2(uvA + vec2f(0.0, 0.35)) - MaritimeNoise2(uvA - vec2f(0.0, 0.35))) * 0.22
           + (MaritimeNoise2(uvB + vec2f(0.0, 0.35)) - MaritimeNoise2(uvB - vec2f(0.0, 0.35))) * 0.14;
    slope += vec2f(nx, nz) * capFade;
  }

  // Hydrodynamic warship interaction: Bow wave, waterline contact wash, 19.5-deg Kelvin V-wake & 4-shaft stern propwash!
  let ax = abs(xz.x);
  let z  = xz.y;
  let wlHalf = CarrierWaterlineHalfBeamWgsl(z);
  let inHullLen = smoothstep(-101.5, -97.5, z) * (1.0 - smoothstep(100.5, 104.5, z));
  let dSide = ax - wlHalf;

  let foamFbmA = MaritimeFbm4(xz * 0.28 + vec2f(0.0, -time * 1.35));
  let foamFbmB = MaritimeFbm4(xz * 0.85 + vec2f(time * 0.22, -time * 2.15));
  let laceMask = clamp(foamFbmA * 0.62 + foamFbmB * 0.52, 0.0, 1.0);

  var foam : f32 = 0.0;
  var propTurb : f32 = 0.0;

  // 1. Churning bow wave crest & outward spray around the bulbous bow & raked stem (z in [-108 .. -64])
  let bowZone = smoothstep(-108.0, -101.5, z) * (1.0 - smoothstep(-88.0, -62.0, z));
  if (bowZone > 0.001 && dSide > -1.2 && dSide < 12.0) {
    let bowEnv = exp(-max(0.0, dSide) * 0.26) * bowZone;
    let outSign = select(-1.0, 1.0, xz.x >= 0.0);
    let bowRipple = cos(max(0.0, dSide) * 1.45 - time * 5.2);
    slope.x += outSign * bowEnv * bowRipple * 0.42;
    slope.y -= bowEnv * 0.28;
    foam += bowEnv * smoothstep(0.24, 0.72, laceMask + 0.32) * 1.15;
  }

  // 2. Continuous turbulent white hull-contact wash along both port & starboard waterlines
  if (inHullLen > 0.01 && dSide > -0.8 && dSide < 5.5) {
    let sideWash = exp(-max(0.0, dSide) * 0.58) * inHullLen;
    foam = max(foam, sideWash * smoothstep(0.28, 0.76, laceMask + 0.26) * 0.92);
  }

  // 3. 19.5-degree Kelvin V-wake diverging arms streaming hundreds of meters astern
  if (z > -103.0 && z < 520.0) {
    let zRel = z + 103.0;
    let wakeArmX = 1.4 + zRel * 0.354;
    let dWake = abs(ax - wakeArmX);
    let wakeWidth = 2.2 + zRel * 0.045;
    let wakeDecay = exp(-zRel * 0.0042);
    if (dWake < wakeWidth * 2.4) {
      let wEnv = exp(-(dWake * dWake) / max(1.0, wakeWidth * wakeWidth)) * wakeDecay;
      let wOsc = sin((ax - wakeArmX) * 1.35 - time * 4.2);
      let outSign = select(-1.0, 1.0, xz.x >= 0.0);
      slope.x += outSign * wEnv * wOsc * 0.28;
      slope.y -= wEnv * wOsc * 0.12;
      foam = max(foam, wEnv * smoothstep(0.42, 0.84, laceMask + 0.14) * 0.62);
    }
  }

  // 4. 4-Shaft Supercarrier Stern Propeller Wash Plume (turbulent aerated turquoise-white boil astern of z = +101m)
  if (z > 99.0 && z < 480.0) {
    let zAstern = z - 99.0;
    let plumeHalfW = 11.5 + zAstern * 0.075;
    if (ax < plumeHalfW * 1.5) {
      let lat = ax / max(1.0, plumeHalfW);
      // Twin inner + outer screw cores merging astern
      let twinScrew = 0.65 * exp(-pow((ax - 4.5) / (3.8 + zAstern * 0.04), 2.0))
                    + 0.55 * exp(-pow((ax - 9.8) / (3.8 + zAstern * 0.05), 2.0))
                    + 0.45 * exp(-lat * lat * 1.4);
      let sternDecay = exp(-zAstern * 0.0058) * smoothstep(99.0, 104.5, z);
      propTurb = clamp(twinScrew * sternDecay, 0.0, 1.0);
      let boil = MaritimeFbm4(vec2f(xz.x * 0.42, xz.y * 0.24 - time * 2.8));
      foam = max(foam, propTurb * smoothstep(0.26, 0.78, boil + 0.24 * sternDecay) * 0.96);
      slope += vec2f(boil - 0.5, foamFbmB - 0.5) * propTurb * 0.30;
    }
  }

  // 5. Scattered open-ocean wind whitecaps on steep wave crests
  let whitecap = smoothstep(0.54, 0.86, crestAcc + foamFbmA * 0.26) * smoothstep(0.46, 0.80, laceMask);
  foam = clamp(max(foam, whitecap * 0.52), 0.0, 1.0);

  var out : MaritimeOceanState;
  out.normal    = normalize(vec3f(-slope.x, 1.0, -slope.y));
  out.foam      = foam;
  out.crest     = clamp(crestAcc, 0.0, 1.0);
  out.propTurb  = propTurb;
  out.distRough = clamp(0.038 + 0.13 * (1.0 - 1.0 / (1.0 + camDist * 0.0065)), 0.038, 0.18);
  return out;
}

fn EvaluateSkyEnvironment(dir: vec3f) -> vec3f {
  let flagsMask = u32(uFrame.SkyGroundAndFlags.w + 0.5);
  if ((flagsMask & 8u) != 0u) {
    let d = normalize(dir);
    let sunDir = normalize(MARITIME_SUN_DIR);
    let cosSun = dot(d, sunDir);
    let elev = max(0.0, d.y);

    // Physical Rayleigh zenith-to-horizon scattering + warm golden-hour Mie forward scatter
    let zenithCol  = vec3f(0.042, 0.128, 0.345);
    let midSkyCol  = vec3f(0.145, 0.315, 0.620);
    let horizonCol = vec3f(0.560, 0.510, 0.455);
    var sky = mix(horizonCol, midSkyCol, smoothstep(0.0, 0.22, elev));
    sky = mix(sky, zenithCol, smoothstep(0.16, 0.78, elev));

    // Warm golden-amber horizon band & solar azimuth glow
    let hGlow = exp(-abs(d.y) * 7.5);
    let sunAzimuth = pow(max(0.0, cosSun), 3.0);
    let mieHalo    = pow(max(0.0, cosSun), 24.0);
    sky += vec3f(0.72, 0.40, 0.16) * hGlow * (0.28 + 0.72 * sunAzimuth);
    sky += vec3f(1.85, 1.12, 0.52) * mieHalo * 0.65;

    // Illuminated 3D maritime stratocumulus & high cirrus cloud banks
    if (d.y > 0.008) {
      let time = uFrame.CameraPosAndTime.w;
      let cloudPlane = d.xz / (d.y + 0.11);
      let uvCloud = cloudPlane * 0.26 + vec2f(time * 0.0032, time * 0.0018);
      let cBase = MaritimeFbm4(uvCloud);
      let cDetail = MaritimeFbm4(uvCloud * 2.7 + vec2f(4.2, -3.1));
      let density = smoothstep(0.47, 0.79, cBase * 0.74 + cDetail * 0.32);
      if (density > 0.002) {
        let sunStep = normalize(sunDir.xz) * 0.16;
        let occSample = MaritimeFbm4(uvCloud + sunStep);
        let sunLit = clamp(1.0 - max(0.0, occSample - cBase) * 3.4, 0.18, 1.0);
        let warmRim = vec3f(1.68, 1.24, 0.86) * (0.65 + 0.55 * sunAzimuth);
        let shadowBase = vec3f(0.15, 0.20, 0.30);
        let cloudCol = mix(shadowBase, warmRim, sunLit);
        let horizonFade = smoothstep(0.008, 0.13, d.y);
        sky = mix(sky, cloudCol, density * horizonFade * 0.78);
      }
    }

    // Crisp solar disk & inner corona
    let sunDisk = smoothstep(0.99968, 0.99992, cosSun);
    sky += vec3f(24.0, 17.5, 10.5) * sunDisk;

    // Below-horizon mirror fallback for downward ambient queries
    if (d.y < 0.0) {
      let seaBounce = vec3f(0.022, 0.062, 0.115) + vec3f(0.12, 0.08, 0.04) * sunAzimuth * exp(d.y * 6.0);
      sky = mix(seaBounce, sky, exp(d.y * 18.0));
    }
    return sky;
  }

  let skyTop = uFrame.SkyTopAndExposure.xyz;
  let skyGround = uFrame.SkyGroundAndFlags.xyz;
  let upT = smoothstep(-0.18, 0.65, dir.y);
  let horizon = mix(skyGround, skyTop, 0.55) * 1.15;
  let dome = mix(skyGround, skyTop, upT);
  let hBand = exp(-abs(dir.y) * 5.0);
  return mix(dome, horizon, hBand * 0.35);
}

/*------------------------------------------------------------------------------------------------------------------------------------
  MATERIAL UNPACKING (`sMaterialsAndLights` [0 .. 255] = 64 materials * 4 vec4f)
------------------------------------------------------------------------------------------------------------------------------------*/
struct GpuMaterial {
  albedo        : vec3f,
  roughness     : f32,
  emission      : vec3f,
  metalness     : f32,
  coatWeight    : f32,
  coatRoughness : f32,
  specWeight    : f32,
  ior           : f32,
  transmission  : f32,
  flags         : u32,
};

fn LoadMaterial(slot: u32) -> GpuMaterial {
  let base = min(slot, 63u) * 4u;
  let v0 = sMaterialsAndLights[base + 0u];
  let v1 = sMaterialsAndLights[base + 1u];
  let v2 = sMaterialsAndLights[base + 2u];
  let v3 = sMaterialsAndLights[base + 3u];
  var m : GpuMaterial;
  m.albedo        = v0.xyz;
  m.roughness     = clamp(v0.w, 0.035, 1.0);
  m.emission      = v1.xyz;
  m.metalness     = clamp(v1.w, 0.0, 1.0);
  m.coatWeight    = clamp(v2.x, 0.0, 1.0);
  m.coatRoughness = clamp(v2.y, 0.025, 1.0);
  m.specWeight    = clamp(v2.z, 0.0, 1.0);
  m.ior           = max(1.01, v2.w);
  m.transmission  = v3.x;
  m.flags         = u32(v3.y + 0.5);
  return m;
}

/*------------------------------------------------------------------------------------------------------------------------------------
  64-BYTE 4-WIDE QUANTIZED BVH4 TRAVERSAL (TLAS4 + BLAS4)
------------------------------------------------------------------------------------------------------------------------------------*/
struct InstanceData {
  translation : vec3f,
  scale       : f32,
  cosYaw      : f32,
  sinYaw      : f32,
  invScale    : f32,
  castShadow  : f32,
  blasRoot    : u32,
  triOffset   : u32,
  paintSlot   : u32,
  caliperSlot : u32,
  prevTrans   : vec3f,
  prevYaw     : f32,
};

fn LoadInstanceRecord(instIdx: u32) -> InstanceData {
  let base = uFrame.BvhAndLightMeta.y + instIdx * 4u;
  let r0 = bitcast<vec4f>(sSceneBvh[base + 0u]);
  let r1 = bitcast<vec4f>(sSceneBvh[base + 1u]);
  let r2 = sSceneBvh[base + 2u];
  let r3 = bitcast<vec4f>(sSceneBvh[base + 3u]);
  var d : InstanceData;
  d.translation = r0.xyz;
  d.scale       = r0.w;
  d.cosYaw      = r1.x;
  d.sinYaw      = r1.y;
  d.invScale    = r1.z;
  d.castShadow  = r1.w;
  d.blasRoot    = r2.x;
  d.triOffset   = r2.y;
  d.paintSlot   = r2.z;
  d.caliperSlot = r2.w;
  d.prevTrans   = r3.xyz;
  d.prevYaw     = r3.w;
  return d;
}

fn WorldPointToObject(p: vec3f, inst: InstanceData) -> vec3f {
  let d = p - inst.translation;
  let rx =  d.x * inst.cosYaw - d.z * inst.sinYaw;
  let rz =  d.x * inst.sinYaw + d.z * inst.cosYaw;
  return vec3f(rx, d.y, rz) * inst.invScale;
}

fn WorldDirToObjectUnnorm(dir: vec3f, inst: InstanceData) -> vec3f {
  let rx =  dir.x * inst.cosYaw - dir.z * inst.sinYaw;
  let rz =  dir.x * inst.sinYaw + dir.z * inst.cosYaw;
  return vec3f(rx, dir.y, rz) * inst.invScale;
}

fn ObjectNormalToWorld(nObj: vec3f, inst: InstanceData) -> vec3f {
  return normalize(vec3f(
     nObj.x * inst.cosYaw + nObj.z * inst.sinYaw,
     nObj.y,
    -nObj.x * inst.sinYaw + nObj.z * inst.cosYaw
  ));
}

struct WideChildHits {
  tNear  : vec4f,
  valid  : vec4<bool>,
  counts : vec4u,
  links  : vec4u,
};

fn IntersectWideNode4(nodeIdx: u32, rayOrig: vec3f, invDir: vec3f, tMax: f32) -> WideChildHits {
  let base = nodeIdx * 4u;
  let w0 = sSceneBvh[base + 0u];
  let w1 = sSceneBvh[base + 1u];
  let w2 = sSceneBvh[base + 2u];
  let w3 = sSceneBvh[base + 3u];

  let parentOrig = vec3f(bitcast<f32>(w0.x), bitcast<f32>(w0.y), bitcast<f32>(w0.z));
  let expPack = w0.w;
  let stepX = ldexp(1.0, i32(expPack & 0xffu) - 127);
  let stepY = ldexp(1.0, i32((expPack >> 8u) & 0xffu) - 127);
  let stepZ = ldexp(1.0, i32((expPack >> 16u) & 0xffu) - 127);

  let qMinX = vec4f(f32(w1.x & 0xffu), f32((w1.x >> 8u) & 0xffu), f32((w1.x >> 16u) & 0xffu), f32(w1.x >> 24u));
  let qMaxX = vec4f(f32(w1.y & 0xffu), f32((w1.y >> 8u) & 0xffu), f32((w1.y >> 16u) & 0xffu), f32(w1.y >> 24u));
  let qMinY = vec4f(f32(w1.z & 0xffu), f32((w1.z >> 8u) & 0xffu), f32((w1.z >> 16u) & 0xffu), f32(w1.z >> 24u));
  let qMaxY = vec4f(f32(w1.w & 0xffu), f32((w1.w >> 8u) & 0xffu), f32((w1.w >> 16u) & 0xffu), f32(w1.w >> 24u));
  let qMinZ = vec4f(f32(w2.x & 0xffu), f32((w2.x >> 8u) & 0xffu), f32((w2.x >> 16u) & 0xffu), f32(w2.x >> 24u));
  let qMaxZ = vec4f(f32(w2.y & 0xffu), f32((w2.y >> 8u) & 0xffu), f32((w2.y >> 16u) & 0xffu), f32(w2.y >> 24u));

  let relOrig = parentOrig - rayOrig;
  let tx0 = (relOrig.x + qMinX * stepX) * invDir.x;
  let tx1 = (relOrig.x + qMaxX * stepX) * invDir.x;
  let ty0 = (relOrig.y + qMinY * stepY) * invDir.y;
  let ty1 = (relOrig.y + qMaxY * stepY) * invDir.y;
  let tz0 = (relOrig.z + qMinZ * stepZ) * invDir.z;
  let tz1 = (relOrig.z + qMaxZ * stepZ) * invDir.z;

  let tEnter = max(max(min(tx0, tx1), min(ty0, ty1)), max(min(tz0, tz1), vec4f(0.0)));
  let tExit  = min(min(max(tx0, tx1), max(ty0, ty1)), min(max(tz0, tz1), vec4f(tMax)));

  let counts = vec4u(w2.z & 0xffffu, w2.z >> 16u, w2.w & 0xffffu, w2.w >> 16u);
  let valid  = (w3 != vec4u(EMPTY_LINK)) & (tExit >= tEnter);

  var out : WideChildHits;
  out.tNear  = tEnter;
  out.valid  = valid;
  out.counts = counts;
  out.links  = w3;
  return out;
}

fn SortFourByDistanceDesc(dists: ptr<function, vec4f>, payloads: ptr<function, vec4u>) {
  if ((*dists).x < (*dists).y) { let td = (*dists).x; (*dists).x = (*dists).y; (*dists).y = td; let tp = (*payloads).x; (*payloads).x = (*payloads).y; (*payloads).y = tp; }
  if ((*dists).z < (*dists).w) { let td = (*dists).z; (*dists).z = (*dists).w; (*dists).w = td; let tp = (*payloads).z; (*payloads).z = (*payloads).w; (*payloads).w = tp; }
  if ((*dists).x < (*dists).z) { let td = (*dists).x; (*dists).x = (*dists).z; (*dists).z = td; let tp = (*payloads).x; (*payloads).x = (*payloads).z; (*payloads).z = tp; }
  if ((*dists).y < (*dists).w) { let td = (*dists).y; (*dists).y = (*dists).w; (*dists).w = td; let tp = (*payloads).y; (*payloads).y = (*payloads).w; (*payloads).w = tp; }
  if ((*dists).y < (*dists).z) { let td = (*dists).y; (*dists).y = (*dists).z; (*dists).z = td; let tp = (*payloads).y; (*payloads).y = (*payloads).z; (*payloads).z = tp; }
}

struct ShadowTraceResult {
  transmittance : vec3f,
  firstBlockerT : f32,
};

fn TraceShadowTransmittance(worldOrig: vec3f, worldDir: vec3f, tMin: f32, tMax: f32) -> ShadowTraceResult {
  var res : ShadowTraceResult;
  res.transmittance = vec3f(1.0);
  res.firstBlockerT = -1.0;

  let worldInvDir = SafeInverseRayDir(worldDir);
  var tlasStack : array<u32, 16>;
  var tlasPtr : i32 = 0;
  tlasStack[0] = uFrame.BvhAndLightMeta.x;

  var guardTlas : u32 = 0u;
  while (tlasPtr >= 0 && guardTlas < 64u) {
    guardTlas += 1u;
    let tlasItem = tlasStack[tlasPtr];
    tlasPtr -= 1;

    let tlasCnt = tlasItem >> 28u;
    let tlasIdx = tlasItem & 0x0fffffffu;

    if (tlasCnt == 0u) {
      let hits = IntersectWideNode4(tlasIdx, worldOrig, worldInvDir, tMax);
      var dists = select(vec4f(-1.0), hits.tNear, hits.valid);
      var links = (min(hits.counts, vec4u(15u)) << vec4u(28u)) | (hits.links & vec4u(0x0fffffffu));
      SortFourByDistanceDesc(&dists, &links);
      for (var c = 0u; c < 4u; c += 1u) {
        if (dists[c] >= 0.0 && tlasPtr < 15) {
          tlasPtr += 1;
          tlasStack[tlasPtr] = links[c];
        }
      }
      continue;
    }

    let inst = LoadInstanceRecord(tlasIdx);
    if (inst.castShadow < 0.5) {
      continue;
    }

    let objOrig = WorldPointToObject(worldOrig, inst);
    let objDir  = WorldDirToObjectUnnorm(worldDir, inst);
    let objInv  = SafeInverseRayDir(objDir);

    var blasStack : array<u32, 24>;
    var blasPtr : i32 = 0;
    blasStack[0] = inst.blasRoot;

    var guardBlas : u32 = 0u;
    while (blasPtr >= 0 && guardBlas < 160u) {
      guardBlas += 1u;
      let item = blasStack[blasPtr];
      blasPtr -= 1;

      let primCnt = item >> 28u;
      let linkIdx = item & 0x0fffffffu;

      if (primCnt == 0u) {
        let ch = IntersectWideNode4(linkIdx, objOrig, objInv, tMax);
        var dists = select(vec4f(-1.0), ch.tNear, ch.valid);
        var links = (min(ch.counts, vec4u(15u)) << vec4u(28u)) | (ch.links & vec4u(0x0fffffffu));
        SortFourByDistanceDesc(&dists, &links);
        for (var c = 0u; c < 4u; c += 1u) {
          if (dists[c] >= 0.0 && blasPtr < 23) {
            blasPtr += 1;
            blasStack[blasPtr] = links[c];
          }
        }
      } else {
        let triStart = inst.triOffset + linkIdx;
        for (var k = 0u; k < primCnt; k += 1u) {
          let tb = (triStart + k) * 4u;
          let v0 = sSceneTriangles[tb + 0u];
          let metaWord = bitcast<u32>(v0.w);
          if ((metaWord & (1u << 17u)) == 0u) {
            continue;
          }
          let e1 = sSceneTriangles[tb + 1u].xyz;
          let e2 = sSceneTriangles[tb + 2u].xyz;

          let pvec = cross(objDir, e2);
          let det  = dot(e1, pvec);
          if (abs(det) <= 1e-9) {
            continue;
          }
          let signDet = select(-1.0, 1.0, det > 0.0);
          let absDet  = abs(det);
          let tvec    = objOrig - v0.xyz;
          let uScaled = dot(tvec, pvec) * signDet;
          if (uScaled < 0.0 || uScaled > absDet) {
            continue;
          }
          let qvec    = cross(tvec, e1);
          let vScaled = dot(objDir, qvec) * signDet;
          if (vScaled < 0.0 || (uScaled + vScaled) > absDet) {
            continue;
          }
          let tScaled = dot(e2, qvec) * signDet;
          if (tScaled <= tMin * absDet || tScaled >= tMax * absDet) {
            continue;
          }

          let hitT = tScaled / absDet;
          if ((metaWord & (1u << 16u)) != 0u) {
            let gNormObj = sSceneTriangles[tb + 3u].xyz;
            let cosIn = clamp(abs(dot(normalize(objDir), gNormObj)), 0.05, 1.0);
            let f0 = 0.042;
            let fresnel = f0 + (1.0 - f0) * pow(1.0 - cosIn, 5.0);
            let sheetPass = clamp(1.0 - fresnel, 0.15, 0.96);
            res.transmittance *= vec3f(0.82, 0.87, 0.89) * sheetPass;
            if (res.firstBlockerT < 0.0) {
              res.firstBlockerT = hitT;
            }
            if (max(res.transmittance.x, max(res.transmittance.y, res.transmittance.z)) < 0.02) {
              res.transmittance = vec3f(0.0);
              return res;
            }
          } else {
            res.transmittance = vec3f(0.0);
            res.firstBlockerT = hitT;
            return res;
          }
        }
      }
    }
  }
  return res;
}

struct ClosestHitResult {
  hit         : bool,
  distance    : f32,
  worldPos    : vec3f,
  worldNormal : vec3f,
  geomNormal  : vec3f,
  matSlot     : u32,
  instanceIdx : u32,
};

fn TraceClosestHit(worldOrig: vec3f, worldDir: vec3f, tMin: f32, tMaxInit: f32, skipThinGlass: bool) -> ClosestHitResult {
  var best : ClosestHitResult;
  best.hit = false;
  best.distance = tMaxInit;
  best.worldPos = worldOrig + worldDir * tMaxInit;
  best.worldNormal = -worldDir;
  best.geomNormal = -worldDir;
  best.matSlot = 0u;
  best.instanceIdx = 0u;

  let worldInvDir = SafeInverseRayDir(worldDir);
  var tlasStack : array<u32, 16>;
  var tlasTNear : array<f32, 16>;
  var tlasPtr : i32 = 0;
  tlasStack[0] = uFrame.BvhAndLightMeta.x;
  tlasTNear[0] = 0.0;

  var guardTlas : u32 = 0u;
  while (tlasPtr >= 0 && guardTlas < 64u) {
    guardTlas += 1u;
    let tlasItem = tlasStack[tlasPtr];
    let tlasEnter = tlasTNear[tlasPtr];
    tlasPtr -= 1;

    if (tlasEnter >= best.distance) {
      continue;
    }

    let tlasCnt = tlasItem >> 28u;
    let tlasIdx = tlasItem & 0x0fffffffu;

    if (tlasCnt == 0u) {
      let hits = IntersectWideNode4(tlasIdx, worldOrig, worldInvDir, best.distance);
      var dists = select(vec4f(-1.0), hits.tNear, hits.valid);
      var links = (min(hits.counts, vec4u(15u)) << vec4u(28u)) | (hits.links & vec4u(0x0fffffffu));
      SortFourByDistanceDesc(&dists, &links);
      for (var c = 0u; c < 4u; c += 1u) {
        if (dists[c] >= 0.0 && dists[c] < best.distance && tlasPtr < 15) {
          tlasPtr += 1;
          tlasStack[tlasPtr] = links[c];
          tlasTNear[tlasPtr] = dists[c];
        }
      }
      continue;
    }

    let inst = LoadInstanceRecord(tlasIdx);
    let objOrig = WorldPointToObject(worldOrig, inst);
    let objDir  = WorldDirToObjectUnnorm(worldDir, inst);
    let objInv  = SafeInverseRayDir(objDir);

    var blasStack : array<u32, 24>;
    var blasTNear : array<f32, 24>;
    var blasPtr : i32 = 0;
    blasStack[0] = inst.blasRoot;
    blasTNear[0] = tlasEnter;

    var guardBlas : u32 = 0u;
    while (blasPtr >= 0 && guardBlas < 192u) {
      guardBlas += 1u;
      let item = blasStack[blasPtr];
      let nodeEnter = blasTNear[blasPtr];
      blasPtr -= 1;

      if (nodeEnter >= best.distance) {
        continue;
      }

      let primCnt = item >> 28u;
      let linkIdx = item & 0x0fffffffu;

      if (primCnt == 0u) {
        let ch = IntersectWideNode4(linkIdx, objOrig, objInv, best.distance);
        var dists = select(vec4f(-1.0), ch.tNear, ch.valid);
        var links = (min(ch.counts, vec4u(15u)) << vec4u(28u)) | (ch.links & vec4u(0x0fffffffu));
        SortFourByDistanceDesc(&dists, &links);
        for (var c = 0u; c < 4u; c += 1u) {
          if (dists[c] >= 0.0 && dists[c] < best.distance && blasPtr < 23) {
            blasPtr += 1;
            blasStack[blasPtr] = links[c];
            blasTNear[blasPtr] = dists[c];
          }
        }
      } else {
        let triStart = inst.triOffset + linkIdx;
        for (var k = 0u; k < primCnt; k += 1u) {
          let tb = (triStart + k) * 4u;
          let v0 = sSceneTriangles[tb + 0u];
          let metaWord = bitcast<u32>(v0.w);
          if (skipThinGlass && ((metaWord & (1u << 16u)) != 0u)) {
            continue;
          }
          let v1 = sSceneTriangles[tb + 1u];
          let v2 = sSceneTriangles[tb + 2u];
          let e1 = v1.xyz;
          let e2 = v2.xyz;

          let pvec = cross(objDir, e2);
          let det  = dot(e1, pvec);
          if (abs(det) <= 1e-9) {
            continue;
          }
          let invDet = 1.0 / det;
          let tvec   = objOrig - v0.xyz;
          let u      = dot(tvec, pvec) * invDet;
          if (u < 0.0 || u > 1.0) {
            continue;
          }
          let qvec   = cross(tvec, e1);
          let v      = dot(objDir, qvec) * invDet;
          if (v < 0.0 || (u + v) > 1.0) {
            continue;
          }
          let t      = dot(e2, qvec) * invDet;
          if (t <= tMin || t >= best.distance) {
            continue;
          }

          let v3 = sSceneTriangles[tb + 3u];
          let w  = 1.0 - u - v;
          let nA = UnpackOctNormal(v1.w);
          let nB = UnpackOctNormal(v2.w);
          let nC = UnpackOctNormal(v3.w);
          var smoothObjN = normalize(nA * w + nB * u + nC * v);
          var geomObjN   = v3.xyz;
          if (dot(geomObjN, objDir) > 0.0) {
            geomObjN = -geomObjN;
          }
          if (dot(smoothObjN, geomObjN) < 0.0) {
            smoothObjN = -smoothObjN;
          }

          var rawSlot = metaWord & 0xffffu;
          if (rawSlot == VEHICLE_PAINT_SENTINEL) {
            rawSlot = inst.paintSlot;
          } else if (rawSlot == VEHICLE_CALIPER_SENTINEL) {
            rawSlot = inst.caliperSlot;
          }

          best.hit         = true;
          best.distance    = t;
          best.worldPos    = worldOrig + worldDir * t;
          best.worldNormal = ObjectNormalToWorld(smoothObjN, inst);
          best.geomNormal  = ObjectNormalToWorld(geomObjN, inst);
          best.matSlot     = rawSlot;
          best.instanceIdx = tlasIdx;
        }
      }
    }
  }
  return best;
}

/*------------------------------------------------------------------------------------------------------------------------------------
  UNIFIED LUMINAIRE & EMISSIVE HIERARCHY EVALUATION (AREA QUAD, LINEAR TUBE, TYPE-C 128x32 IES)
------------------------------------------------------------------------------------------------------------------------------------*/
struct LuminaireData {
  center   : vec3f,
  category : u32,
  axisU    : vec3f,
  paramU   : f32,
  axisV    : vec3f,
  paramV   : f32,
  radiance : vec3f,
  extra    : f32,
};

fn LoadLuminaire(lumIdx: u32) -> LuminaireData {
  let b = uFrame.BvhAndLightMeta.w + lumIdx * 4u;
  let v0 = sMaterialsAndLights[b + 0u];
  let v1 = sMaterialsAndLights[b + 1u];
  let v2 = sMaterialsAndLights[b + 2u];
  let v3 = sMaterialsAndLights[b + 3u];
  var l : LuminaireData;
  l.center   = v0.xyz;
  l.category = u32(v0.w + 0.5);
  l.axisU    = v1.xyz;
  l.paramU   = v1.w;
  l.axisV    = v2.xyz;
  l.paramV   = v2.w;
  l.radiance = v3.xyz;
  l.extra    = v3.w;
  return l;
}

fn SampleIesCandela(profileId: u32, thetaRad: f32, phiRad: f32) -> f32 {
  let iesBaseVec4 = uFrame.TreeAndIesMeta.z;
  let profBaseFloat = (iesBaseVec4 + min(profileId, 4u) * 1024u) * 4u;
  let ft = clamp(thetaRad * INV_PI, 0.0, 1.0) * 127.0;
  let fp = fract(phiRad / TAU) * 32.0;
  let t0 = u32(floor(ft));
  let t1 = min(127u, t0 + 1u);
  let p0 = u32(floor(fp)) & 31u;
  let p1 = (p0 + 1u) & 31u;
  let wt = ft - f32(t0);
  let wp = fp - floor(fp);

  let readTexel = array<u32, 4>(
    profBaseFloat + t0 * 32u + p0,
    profBaseFloat + t0 * 32u + p1,
    profBaseFloat + t1 * 32u + p0,
    profBaseFloat + t1 * 32u + p1
  );
  var vals : vec4f;
  for (var k = 0u; k < 4u; k += 1u) {
    let fIdx = readTexel[k];
    vals[k] = sMaterialsAndLights[fIdx >> 2u][fIdx & 3u];
  }
  let c0 = mix(vals.x, vals.y, wp);
  let c1 = mix(vals.z, vals.w, wp);
  return mix(c0, c1, wt);
}

fn ClippedEdgeFormFactor(a: vec3f, b: vec3f) -> vec3f {
  let cosTheta = clamp(dot(a, b), -0.9999, 0.9999);
  let theta = acos(cosTheta);
  let crossVec = cross(a, b);
  let sinLen = length(crossVec);
  if (sinLen <= 1e-6) {
    return vec3f(0.0);
  }
  return crossVec * (theta / sinLen);
}

fn EvaluateAreaQuadIrradiance(p: vec3f, n: vec3f, lum: LuminaireData) -> vec3f {
  let emitN = normalize(cross(lum.axisU, lum.axisV));
  let toCenter = lum.center - p;
  let facingEmit = dot(-toCenter, emitN);
  if (lum.extra < 0.5 && facingEmit <= 0.0) {
    return vec3f(0.0);
  }

  var poly : array<vec3f, 8>;
  poly[0] = (lum.center - lum.axisU - lum.axisV) - p;
  poly[1] = (lum.center + lum.axisU - lum.axisV) - p;
  poly[2] = (lum.center + lum.axisU + lum.axisV) - p;
  poly[3] = (lum.center - lum.axisU + lum.axisV) - p;

  var clipped : array<vec3f, 8>;
  var outCount : u32 = 0u;
  for (var i = 0u; i < 4u; i += 1u) {
    let cur = poly[i];
    let nxt = poly[(i + 1u) & 3u];
    let dCur = dot(cur, n);
    let dNxt = dot(nxt, n);
    if (dCur >= 0.0) {
      clipped[outCount] = cur;
      outCount += 1u;
    }
    if ((dCur >= 0.0) != (dNxt >= 0.0)) {
      let t = dCur / (dCur - dNxt);
      clipped[outCount] = mix(cur, nxt, t);
      outCount += 1u;
    }
  }
  if (outCount < 3u) {
    return vec3f(0.0);
  }

  for (var i = 0u; i < outCount; i += 1u) {
    clipped[i] = normalize(clipped[i]);
  }
  var vecSum = vec3f(0.0);
  for (var i = 0u; i < outCount; i += 1u) {
    let nxt = select(i + 1u, 0u, i + 1u == outCount);
    vecSum += ClippedEdgeFormFactor(clipped[i], clipped[nxt]);
  }
  let formFactor = max(0.0, abs(dot(vecSum, n)) * (0.5 * INV_PI));
  return lum.radiance * (formFactor * PI);
}

struct DirectEvalPair {
  diffuseIrradiance : vec3f,
  specularRadiance  : vec3f,
  importance        : f32,
};

fn D_GGX(nDotH: f32, alpha: f32) -> f32 {
  let a2 = alpha * alpha;
  let d  = (nDotH * nDotH) * (a2 - 1.0) + 1.0;
  return a2 / max(1e-6, PI * d * d);
}

fn V_SmithGGXCorrelatedFast(nDotV: f32, nDotL: f32, alpha: f32) -> f32 {
  let a = alpha;
  let ggxV = nDotL * (nDotV * (1.0 - a) + a);
  let ggxL = nDotV * (nDotL * (1.0 - a) + a);
  return 0.5 / max(1e-5, ggxV + ggxL);
}

fn F_Schlick(cosTheta: f32, f0: vec3f) -> vec3f {
  return f0 + (vec3f(1.0) - f0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

fn EvaluateLuminaireUnoccluded(lum: LuminaireData, p: vec3f, n: vec3f, v: vec3f, mat: GpuMaterial, computeSpec: bool) -> DirectEvalPair {
  var out : DirectEvalPair;
  out.diffuseIrradiance = vec3f(0.0);
  out.specularRadiance  = vec3f(0.0);
  out.importance        = 0.0;

  let reflDir = reflect(-v, n);
  var specDir = vec3f(0.0, 1.0, 0.0);
  var specAngularRadius : f32 = 0.02;
  var specLi = vec3f(0.0);

  if (lum.category == 0u) {
    // Fast horizon & range reject before 8-vertex Sutherland-Hodgman polygon clip
    let emitN = normalize(cross(lum.axisU, lum.axisV));
    let toCenter = lum.center - p;
    if (lum.extra < 0.5 && dot(-toCenter, emitN) <= 0.0) {
      return out;
    }
    let maxSpan = lum.paramU + lum.paramV;
    if (dot(toCenter, n) + maxSpan <= 0.0) {
      return out;
    }
    out.diffuseIrradiance = EvaluateAreaQuadIrradiance(p, n, lum);
    if (computeSpec) {
      let uUnit = lum.axisU / max(1e-4, lum.paramU);
      let vUnit = lum.axisV / max(1e-4, lum.paramV);
      let denom = dot(reflDir, emitN);
      var mrp = lum.center;
      if (abs(denom) > 1e-4) {
        let tPlane = dot(lum.center - p, emitN) / denom;
        if (tPlane > 0.0) {
          let hitPlane = p + reflDir * tPlane - lum.center;
          let cu = clamp(dot(hitPlane, uUnit), -lum.paramU, lum.paramU);
          let cv = clamp(dot(hitPlane, vUnit), -lum.paramV, lum.paramV);
          mrp = lum.center + uUnit * cu + vUnit * cv;
        } else {
          let toC = p - lum.center;
          mrp = lum.center + uUnit * clamp(dot(toC, uUnit), -lum.paramU, lum.paramU) + vUnit * clamp(dot(toC, vUnit), -lum.paramV, lum.paramV);
        }
      }
      let toMrp = mrp - p;
      let distSq = max(0.04, dot(toMrp, toMrp));
      specDir = toMrp * inverseSqrt(distSq);
      let emitCos = select(max(0.0, dot(-specDir, emitN)), abs(dot(-specDir, emitN)), lum.extra > 0.5);
      let solidAngle = clamp((4.0 * lum.paramU * lum.paramV * emitCos) / distSq, 0.0, 2.0);
      specLi = lum.radiance * solidAngle;
      specAngularRadius = clamp(sqrt(solidAngle * INV_PI), 0.02, 0.85);
    }
  } else if (lum.category == 2u) {
    let range = lum.paramV;
    let toC = lum.center - p;
    let dCenter = length(toC);
    if (dCenter < range) {
      let a = lum.center - lum.axisU;
      let b = lum.center + lum.axisU;
      let ab = b - a;
      let abLenSq = max(1e-5, dot(ab, ab));
      let abLen = sqrt(abLenSq);

      var tubeIrr = vec3f(0.0);
      let weights = vec3f(0.2777778, 0.4444444, 0.2777778);
      let nodes   = vec3f(-0.7745967, 0.0, 0.7745967);
      for (var g = 0u; g < 3u; g += 1u) {
        let gp = lum.center + lum.axisU * nodes[g];
        let gv = gp - p;
        let gdSq = max(0.04, dot(gv, gv));
        let gDir = gv * inverseSqrt(gdSq);
        let nDotL = max(0.0, dot(n, gDir));
        let emitFace = clamp(0.35 + 0.65 * max(0.0, dot(-gDir, lum.axisV)), 0.0, 1.0);
        tubeIrr += lum.radiance * (weights[g] * nDotL * emitFace * (2.0 * abLen * lum.paramU * 2.2) / gdSq);
      }
      let win = pow(clamp(1.0 - pow(dCenter / range, 4.0), 0.0, 1.0), 2.0);
      out.diffuseIrradiance = tubeIrr * win;

      if (computeSpec) {
        let l0 = a - p;
        let ld = ab;
        let rDotLd = dot(reflDir, ld);
        let denomT = abLenSq - rDotLd * rDotLd;
        let numT = dot(l0, reflDir) * rDotLd - dot(l0, ld);
        let tSpec = clamp(numT / max(1e-5, denomT), 0.0, 1.0);
        let qSpec = a + ld * tSpec;
        let sv = qSpec - p;
        let sdSq = max(0.04, dot(sv, sv));
        specDir = sv * inverseSqrt(sdSq);
        let emitFace = clamp(0.35 + 0.65 * max(0.0, dot(-specDir, lum.axisV)), 0.0, 1.0);
        let tubeSolid = clamp((2.0 * abLen * lum.paramU * 2.0 * emitFace) / sdSq, 0.0, 1.4);
        specLi = lum.radiance * (tubeSolid * win);
        specAngularRadius = clamp(sqrt(tubeSolid * INV_PI), 0.02, 0.65);
      }
    }
  } else if (lum.category == 3u) {
    let sunDir = normalize(lum.axisV);
    let nDotL = max(0.0, dot(n, sunDir));
    out.diffuseIrradiance = lum.radiance * nDotL;
    if (computeSpec && nDotL > 0.0) {
      specDir = sunDir;
      specLi  = lum.radiance;
      specAngularRadius = clamp(lum.paramU, 0.008, 0.12);
    }
  } else {
    let toLamp = lum.center - p;
    let rangeSq = lum.paramV * lum.paramV;
    let distSq = max(0.04, dot(toLamp, toLamp));
    if (distSq < rangeSq) {
      let dist = sqrt(distSq);
      let lDir = toLamp / dist;
      let outDir = -lDir;
      let cosPolar = clamp(dot(outDir, lum.axisV), -1.0, 1.0);
      // Fast forward-hemisphere cone cull before acos/atan2/IES gather
      if (cosPolar > -0.05) {
        let nDotL = max(0.0, dot(n, lDir));
        if (nDotL > 0.0 || computeSpec) {
          let theta = acos(cosPolar);
          let bitan = cross(lum.axisV, lum.axisU);
          let phi = atan2(dot(outDir, bitan), dot(outDir, lum.axisU));
          let candela = SampleIesCandela(u32(lum.extra + 0.5), theta, select(phi + TAU, phi, phi >= 0.0));
          let win = pow(clamp(1.0 - pow(dist / lum.paramV, 4.0), 0.0, 1.0), 2.0);
          let li = lum.radiance * (candela * win / distSq);
          out.diffuseIrradiance = li * nDotL;
          if (computeSpec) {
            specDir = lDir;
            specLi  = li;
            specAngularRadius = clamp(lum.paramU / max(0.35, dist), 0.015, 0.35);
          }
        }
      }
    }
  }

  if (computeSpec && max(specLi.x, max(specLi.y, specLi.z)) > 1e-5) {
    let nDotL = max(0.0, dot(n, specDir));
    let nDotV = max(1e-4, dot(n, v));
    if (nDotL > 0.0) {
      let h = normalize(v + specDir);
      let nDotH = max(0.0, dot(n, h));
      let vDotH = max(0.0, dot(v, h));

      let dielecF0 = pow((mat.ior - 1.0) / (mat.ior + 1.0), 2.0) * mat.specWeight;
      let f0 = mix(vec3f(dielecF0), mat.albedo, mat.metalness);

      // Karis Representative-Point Area GGX Normalization (strictly bounded radiance even as roughness -> 0!)
      let alpha = max(0.035, mat.roughness * mat.roughness);
      let alphaPrime = clamp(alpha + specAngularRadius * 0.55, 0.035, 1.0);
      let areaNorm = (alpha * alpha) / (alphaPrime * alphaPrime);
      let D = D_GGX(nDotH, alphaPrime) * areaNorm;
      let Vis = V_SmithGGXCorrelatedFast(nDotV, nDotL, alpha);
      let F = F_Schlick(vDotH, f0);
      var brdfSpec = F * (D * Vis * nDotL);

      if (mat.coatWeight > 0.01) {
        let alphaC = max(0.03, mat.coatRoughness * mat.coatRoughness);
        let alphaCPrime = clamp(alphaC + specAngularRadius * 0.55, 0.03, 1.0);
        let areaNormC = (alphaC * alphaC) / (alphaCPrime * alphaCPrime);
        let Dc = D_GGX(nDotH, alphaCPrime) * areaNormC;
        let Vc = V_SmithGGXCorrelatedFast(nDotV, nDotL, alphaC);
        let Fc = F_Schlick(vDotH, vec3f(0.04)) * mat.coatWeight;
        brdfSpec = brdfSpec * (vec3f(1.0) - Fc) + Fc * (Dc * Vc * nDotL);
      }
      out.specularRadiance = min(vec3f(14.0), specLi * brdfSpec);
    }
  }

  let lumaDiff = dot(out.diffuseIrradiance, vec3f(0.2126, 0.7152, 0.0722));
  let lumaSpec = dot(out.specularRadiance,  vec3f(0.2126, 0.7152, 0.0722));
  out.importance = lumaDiff + lumaSpec * 0.85;
  return out;
}

struct EmitterSamplePoint {
  worldPos     : vec3f,
  sourceRadius : f32,
};

fn SampleLuminairePhysicalPoint(lum: LuminaireData, xi: vec2f, softnessScale: f32) -> EmitterSamplePoint {
  var out : EmitterSamplePoint;
  let s = clamp(softnessScale, 0.1, 2.0);
  if (lum.category == 0u) {
    let su = (xi.x * 2.0 - 1.0) * min(1.0, s);
    let sv = (xi.y * 2.0 - 1.0) * min(1.0, s);
    out.worldPos = lum.center + lum.axisU * su + lum.axisV * sv;
    out.sourceRadius = length(vec2f(lum.paramU, lum.paramV)) * 0.5 * s;
  } else if (lum.category == 2u) {
    let su = (xi.x * 2.0 - 1.0) * min(1.0, s);
    let perp = normalize(cross(lum.axisU, lum.axisV) + vec3f(1e-5, 0.0, 0.0));
    let sv = (xi.y * 2.0 - 1.0) * lum.paramU * s;
    out.worldPos = lum.center + lum.axisU * su + perp * sv;
    out.sourceRadius = max(lum.paramU, length(lum.axisU) * 0.45) * s;
  } else if (lum.category == 3u) {
    let r = sqrt(xi.x) * lum.paramU * lum.paramV * s;
    let phi = TAU * xi.y;
    let basis = BuildOrthonormalBasis(lum.axisV);
    out.worldPos = lum.center + (basis[0] * cos(phi) + basis[1] * sin(phi)) * r;
    out.sourceRadius = 0.085 * s;
  } else {
    let r = sqrt(xi.x) * lum.paramU * s;
    let phi = TAU * xi.y;
    let basis = BuildOrthonormalBasis(lum.axisV);
    out.worldPos = lum.center + (basis[0] * cos(phi) + basis[1] * sin(phi)) * r;
    out.sourceRadius = lum.paramU * s;
  }
  return out;
}
