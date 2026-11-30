/*============================================================================================================================================
                                                    FLUIDTOROIDALSTEPCOMPUTE.SLANG
============================================================================================================================================*/
// 🧩 Dual-resolution (+Z Up) XY-toroidal fluid compute pipeline for Frontier Engine (GTX 1060 / RTX compatible)
//    - Coarse (2h): AdvectVelocityEntry -> DivergenceEntry -> RelaxPressureEntry -> ProjectVelocityEntry -> ResolveLightTransmittanceEntry
//    - Fine (h):    AdvectThermoEntry (+ atomic ActiveBounds tightening for zero-empty-space raymarching)

import ForceFieldNoise;
import ForceModelEvaluation;
import FluidVolumeAccess;

//------------------------------------------------------------------------------------------------------------------------
//                                                    UNIFORM BLOCK & BINDINGS
//------------------------------------------------------------------------------------------------------------------------

/// Matches C++ FluidToroidalUniformBlock byte-for-byte (256 bytes, 16-byte aligned).
public struct FluidToroidalUniformBlock
{
    public int4   VelocityOriginOrdinal; // xyz = coarse origin (z=0), w = step ordinal
    public int4   PriorVelocityCount;    // xyz = prior coarse origin, w = source count
    public uint4  VelocityExtent;        // xyz = coarse extent, w = force record count
    public uint4  ThermoExtent;          // xyz = fine extent, w = collider count (0..4)
    public float4 LatticeMetrics;        // x = h (m), y = 2h (m), z = floorZ (m), w = dt (s)
    public float4 ForcesScale;           // x = buoyancy, y = smokeWeight, z = vorticity, w = curlTurbulence
    public float4 Retention;             // x = smokeRet, y = heatRet, z = flameRet, w = velRet
    public float4 WindTime;              // xyz = wind (m/s), w = elapsed seconds
    public float4 SourceMinBounds;       // xyz = active source AABB min, w = dt (s)
    public float4 SourceMaxBounds;       // xyz = active source AABB max, w = flameScale
    public float4 OpticalParams;         // x = smokeExtinction, y = smokeAlbedo, z = sootExtinction, w = marchSamples
    public float4 SunSootAlbedo;         // xyz = normalized sun dir (+Z up), w = sootAlbedo
    public float4 CombustionParams;      // x = sootPerFlame, y = heatPerFlame, z = sootRet, w = forceResponse
    public float4 ScatteringParams;      // x = multiScatter, y = anisotropy, z = ambientScale, w = fireLightScale
    public float4 DetailFrequencies;     // x = detailStrength, y = detailFreq, z = curlFreq, w = pressureRetain
    public float4 FlameTemperatures;     // x = coreK, y = tipK, z = coreHeatThresholdK, w = unused
};

/// Matches C++ FluidToroidalSourceGpu byte-for-byte (48 bytes).
public struct FluidToroidalSourceGpu
{
    public float4 PositionRadius; // xyz = world centre (m), w = Gaussian radius (m)
    public float4 VelocityPad;    // xyz = momentum (m/s), w = unused
    public float4 Rates;          // x = smoke/s, y = heat K/s, z = flame/s, w = soot/s
};

public struct FluidActiveBoundsPod
{
    public int MinCell[4];
    public int MaxCell[4];
};

[[vk::binding(0, 0)]] ConstantBuffer<FluidToroidalUniformBlock>  uToroidal;
[[vk::binding(1, 0)]] Texture3D<float4>                          gVelocityIn;
[[vk::binding(2, 0)]] Texture3D<float4>                          gThermoIn;
[[vk::binding(3, 0)]] Texture3D<float4>                          gPressureOrDivIn;
[[vk::binding(4, 0)]] SamplerState                               gLinearRepeatXY;
[[vk::binding(5, 0)]] StructuredBuffer<FluidToroidalSourceGpu>   gSources;
[[vk::binding(6, 0)]] StructuredBuffer<ForceModelGpuRecord>      gForceRecords;
[[vk::binding(7, 0)]] StructuredBuffer<float4>                   gColliders;      // xyz = centre, w = radius
[[vk::binding(8, 0)]] [format("rgba16f")] RWTexture3D<float4>    gOutputVolume;
[[vk::binding(9, 0)]] RWStructuredBuffer<FluidActiveBoundsPod>   gActiveBounds;

float3 SmoothCurl3(float3 p)
{
    const float eps = 0.04;
    float nx1 = ValueNoise(p + float3(0.0, eps, 0.0)) - ValueNoise(p - float3(0.0, eps, 0.0));
    float nx2 = ValueNoise(p + float3(0.0, 0.0, eps)) - ValueNoise(p - float3(0.0, 0.0, eps));
    float ny1 = ValueNoise(p + float3(0.0, 0.0, eps)) - ValueNoise(p - float3(0.0, 0.0, eps));
    float ny2 = ValueNoise(p + float3(eps, 0.0, 0.0)) - ValueNoise(p - float3(eps, 0.0, 0.0));
    float nz1 = ValueNoise(p + float3(eps, 0.0, 0.0)) - ValueNoise(p - float3(eps, 0.0, 0.0));
    float nz2 = ValueNoise(p + float3(0.0, eps, 0.0)) - ValueNoise(p - float3(0.0, eps, 0.0));
    return float3(nx1 - nx2, ny1 - ny2, nz1 - nz2) / (2.0 * eps);
}

bool InsidePriorWindow(float3 worldPos, int2 priorOriginXY, uint3 extent, float cellMeters)
{
    if (priorOriginXY.x > (1 << 23)) return false;
    float3 g = float3(
        worldPos.x / cellMeters - float(priorOriginXY.x),
        worldPos.y / cellMeters - float(priorOriginXY.y),
        (worldPos.z - uToroidal.LatticeMetrics.z) / cellMeters);
    return g.x >= 1.5 && g.x <= float(extent.x) - 1.5
        && g.y >= 1.5 && g.y <= float(extent.y) - 1.5
        && g.z >= 0.0 && g.z <= float(extent.z);
}

//------------------------------------------------------------------------------------------------------------------------
//                                   STAGE 1: COARSE VELOCITY ADVECTION (+Z UP)
//------------------------------------------------------------------------------------------------------------------------

[shader("compute")]
[numthreads(8, 8, 4)]
void AdvectVelocityEntry(uint3 dispatchId : SV_DispatchThreadID)
{
    uint3 extent = uToroidal.VelocityExtent.xyz;
    if (any(dispatchId >= extent)) return;

    int3   localCell = int3(dispatchId);
    int3   texel     = WrapLatticeXY(uToroidal.VelocityOriginOrdinal.xyz + localCell, extent);
    float  h2        = uToroidal.LatticeMetrics.y;
    float  floorZ    = uToroidal.LatticeMetrics.z;
    float  dt        = uToroidal.LatticeMetrics.w;
    float3 worldPos  = float3(
        (float(uToroidal.VelocityOriginOrdinal.x) + float(localCell.x) + 0.5) * h2,
        (float(uToroidal.VelocityOriginOrdinal.y) + float(localCell.y) + 0.5) * h2,
        floorZ + (float(localCell.z) + 0.5) * h2);

    uint colliderCount = min(uToroidal.ThermoExtent.w, 4u);
    for (uint ci = 0u; ci < colliderCount; ++ci)
    {
        float4 col = gColliders[ci];
        if (distance(worldPos, col.xyz) < col.w)
        {
            gOutputVolume[texel] = float4(0.0, 0.0, 0.0, 1.0);
            return;
        }
    }

    float3 vel = uToroidal.WindTime.xyz;
    if (InsidePriorWindow(worldPos, uToroidal.PriorVelocityCount.xy, extent, h2))
    {
        float3 curUvw = ProjectToroidalUvw(worldPos, floorZ, h2, extent);
        float3 curVel = gVelocityIn.SampleLevel(gLinearRepeatXY, curUvw, 0.0).xyz;
        float3 backPos = worldPos - curVel * dt;
        if (InsidePriorWindow(backPos, uToroidal.PriorVelocityCount.xy, extent, h2))
        {
            float3 backUvw = ProjectToroidalUvw(backPos, floorZ, h2, extent);
            vel = gVelocityIn.SampleLevel(gLinearRepeatXY, backUvw, 0.0).xyz * uToroidal.Retention.w;
        }
    }

    float3 fineUvw = ProjectToroidalUvw(worldPos, floorZ, uToroidal.LatticeMetrics.x, uToroidal.ThermoExtent.xyz);
    float4 th      = gThermoIn.SampleLevel(gLinearRepeatXY, fineUvw, 0.0);
    float  satTemp = th.y / (1.0 + th.y / 600.0);
    vel.z += (uToroidal.ForcesScale.x * (satTemp / 120.0) - uToroidal.ForcesScale.y * th.x) * dt;

    uint forceCount = uToroidal.VelocityExtent.w;
    if (forceCount > 0u)
    {
        vel += EvaluateSaturatedGasForceField(
            gForceRecords, forceCount, worldPos, vel, uToroidal.WindTime.w, uToroidal.CombustionParams.w) * dt;
    }

    uint sourceCount = uint(max(0, uToroidal.PriorVelocityCount.w));
    for (uint si = 0u; si < sourceCount; ++si)
    {
        FluidToroidalSourceGpu src = gSources[si];
        float3 d = worldPos - src.PositionRadius.xyz;
        float  r = max(src.PositionRadius.w, 0.05);
        float  w = exp(-dot(d, d) / (r * r));
        if (w > 1.0e-4)
        {
            float blend = 1.0 - exp(-6.0 * w * dt);
            vel = lerp(vel, src.VelocityPad.xyz, blend);
        }
    }

    float spd = length(vel);
    if (spd > 40.0) vel *= 40.0 / spd;
    gOutputVolume[texel] = float4(vel, 0.0);
}

//------------------------------------------------------------------------------------------------------------------------
//                                   STAGE 2: COARSE PRESSURE PROJECTION (+Z UP)
//------------------------------------------------------------------------------------------------------------------------

[shader("compute")]
[numthreads(8, 8, 4)]
void DivergenceToroidalEntry(uint3 dispatchId : SV_DispatchThreadID)
{
    uint3 extent = uToroidal.VelocityExtent.xyz;
    if (any(dispatchId >= extent)) return;

    int3 base = uToroidal.VelocityOriginOrdinal.xyz + int3(dispatchId);
    int3 c  = WrapLatticeXY(base, extent);
    int3 xp = WrapLatticeXY(base + int3(1, 0, 0), extent);
    int3 xm = WrapLatticeXY(base - int3(1, 0, 0), extent);
    int3 yp = WrapLatticeXY(base + int3(0, 1, 0), extent);
    int3 ym = WrapLatticeXY(base - int3(0, 1, 0), extent);
    int3 zp = WrapLatticeXY(base + int3(0, 0, 1), extent);
    int3 zm = WrapLatticeXY(base - int3(0, 0, 1), extent);

    float dvx = gVelocityIn.Load(int4(xp, 0)).x - gVelocityIn.Load(int4(xm, 0)).x;
    float dvy = gVelocityIn.Load(int4(yp, 0)).y - gVelocityIn.Load(int4(ym, 0)).y;
    float vzp = (dispatchId.z + 1u < extent.z) ? gVelocityIn.Load(int4(zp, 0)).z : 0.0;
    float vzm = (dispatchId.z > 0u)            ? gVelocityIn.Load(int4(zm, 0)).z : 0.0;
    float invTwoH = 0.5 / max(uToroidal.LatticeMetrics.y, 1.0e-5);
    gOutputVolume[c] = float4((dvx + dvy + (vzp - vzm)) * invTwoH, 0.0, 0.0, 0.0);
}

[shader("compute")]
[numthreads(8, 8, 4)]
void RelaxPressureToroidalEntry(uint3 dispatchId : SV_DispatchThreadID)
{
    uint3 extent = uToroidal.VelocityExtent.xyz;
    if (any(dispatchId >= extent)) return;

    int3 base = uToroidal.VelocityOriginOrdinal.xyz + int3(dispatchId);
    int3 c  = WrapLatticeXY(base, extent);
    int3 xp = WrapLatticeXY(base + int3(1, 0, 0), extent);
    int3 xm = WrapLatticeXY(base - int3(1, 0, 0), extent);
    int3 yp = WrapLatticeXY(base + int3(0, 1, 0), extent);
    int3 ym = WrapLatticeXY(base - int3(0, 1, 0), extent);
    int3 zp = WrapLatticeXY(base + int3(0, 0, 1), extent);
    int3 zm = WrapLatticeXY(base - int3(0, 0, 1), extent);

    float pCentre = gPressureOrDivIn.Load(int4(c, 0)).x;
    float divC    = gVelocityIn.Load(int4(c, 0)).x; // gVelocityIn bound to Divergence for this pass
    float pSum = gPressureOrDivIn.Load(int4(xp, 0)).x
               + gPressureOrDivIn.Load(int4(xm, 0)).x
               + gPressureOrDivIn.Load(int4(yp, 0)).x
               + gPressureOrDivIn.Load(int4(ym, 0)).x
               + ((dispatchId.z + 1u < extent.z) ? gPressureOrDivIn.Load(int4(zp, 0)).x : 0.0)
               + ((dispatchId.z > 0u)            ? gPressureOrDivIn.Load(int4(zm, 0)).x : pCentre);
    float h2Sq = uToroidal.LatticeMetrics.y * uToroidal.LatticeMetrics.y;
    gOutputVolume[c] = float4((pSum * uToroidal.DetailFrequencies.w - divC * h2Sq) / 6.0, 0.0, 0.0, 0.0);
}

[shader("compute")]
[numthreads(8, 8, 4)]
void ProjectVelocityToroidalEntry(uint3 dispatchId : SV_DispatchThreadID)
{
    uint3 extent = uToroidal.VelocityExtent.xyz;
    if (any(dispatchId >= extent)) return;

    int3 base = uToroidal.VelocityOriginOrdinal.xyz + int3(dispatchId);
    int3 c    = WrapLatticeXY(base, extent);
    float4 vc = gVelocityIn.Load(int4(c, 0));
    if (vc.w > 0.5)
    {
        gOutputVolume[c] = float4(0.0, 0.0, 0.0, 1.0);
        return;
    }

    int3 xp = WrapLatticeXY(base + int3(1, 0, 0), extent);
    int3 xm = WrapLatticeXY(base - int3(1, 0, 0), extent);
    int3 yp = WrapLatticeXY(base + int3(0, 1, 0), extent);
    int3 ym = WrapLatticeXY(base - int3(0, 1, 0), extent);
    int3 zp = WrapLatticeXY(base + int3(0, 0, 1), extent);
    int3 zm = WrapLatticeXY(base - int3(0, 0, 1), extent);

    float pc   = gPressureOrDivIn.Load(int4(c, 0)).x;
    float pzp  = (dispatchId.z + 1u < extent.z) ? gPressureOrDivIn.Load(int4(zp, 0)).x : 0.0;
    float pzm  = (dispatchId.z > 0u)            ? gPressureOrDivIn.Load(int4(zm, 0)).x : pc;
    float inv2h = 0.5 / max(uToroidal.LatticeMetrics.y, 1.0e-5);
    float3 v = vc.xyz - float3(
        gPressureOrDivIn.Load(int4(xp, 0)).x - gPressureOrDivIn.Load(int4(xm, 0)).x,
        gPressureOrDivIn.Load(int4(yp, 0)).x - gPressureOrDivIn.Load(int4(ym, 0)).x,
        pzp - pzm) * inv2h;
    if (dispatchId.z == 0u) v.z = max(v.z, 0.0);
    gOutputVolume[c] = float4(v, 0.0);
}

//------------------------------------------------------------------------------------------------------------------------
//                              STAGE 3: FINE THERMO ADVECTION + ATOMIC ACTIVE BOUNDS
//------------------------------------------------------------------------------------------------------------------------

groupshared int sGroupMinX;
groupshared int sGroupMinY;
groupshared int sGroupMinZ;
groupshared int sGroupMaxX;
groupshared int sGroupMaxY;
groupshared int sGroupMaxZ;

[shader("compute")]
[numthreads(8, 8, 4)]
void AdvectThermoEntry(uint3 dispatchId : SV_DispatchThreadID, uint groupIndex : SV_GroupIndex)
{
    if (groupIndex == 0u)
    {
        sGroupMinX = 0x7FFFFFFF;
        sGroupMinY = 0x7FFFFFFF;
        sGroupMinZ = 0x7FFFFFFF;
        sGroupMaxX = -0x7FFFFFFF;
        sGroupMaxY = -0x7FFFFFFF;
        sGroupMaxZ = -0x7FFFFFFF;
    }
    GroupMemoryBarrierWithGroupSync();

    uint3 extent = uToroidal.ThermoExtent.xyz;
    bool  inBounds = all(dispatchId < extent);
    bool  hasFuelOrSmoke = false;

    if (inBounds)
    {
        int3 fineOrigin = int3(uToroidal.VelocityOriginOrdinal.xy * 2, 0);
        int3 texel      = WrapLatticeXY(fineOrigin + int3(dispatchId), extent);
        float h         = uToroidal.LatticeMetrics.x;
        float floorZ    = uToroidal.LatticeMetrics.z;
        float dt        = uToroidal.LatticeMetrics.w;
        float3 worldPos = float3(
            (float(fineOrigin.x) + float(dispatchId.x) + 0.5) * h,
            (float(fineOrigin.y) + float(dispatchId.y) + 0.5) * h,
            floorZ + (float(dispatchId.z) + 0.5) * h);

        float3 velUvw = ProjectToroidalUvw(worldPos, floorZ, uToroidal.LatticeMetrics.y, uToroidal.VelocityExtent.xyz);
        float3 vel    = gVelocityIn.SampleLevel(gLinearRepeatXY, velUvw, 0.0).xyz;
        float3 advVel = vel;
        if (abs(uToroidal.ForcesScale.w) > 1.0e-4)
        {
            float3 curl = SmoothCurl3(worldPos * uToroidal.DetailFrequencies.z - float3(0.0, 0.0, uToroidal.WindTime.w * 0.4));
            advVel += curl * uToroidal.ForcesScale.w;
        }
        float3 back   = worldPos - advVel * dt;

        float4 th = float4(0.0, 0.0, 0.0, 0.0);
        if (InsidePriorWindow(back, uToroidal.PriorVelocityCount.xy * 2, extent, h))
        {
            float3 backUvw = ProjectToroidalUvw(back, floorZ, h, extent);
            th = gThermoIn.SampleLevel(gLinearRepeatXY, backUvw, 0.0);
        }

        th.x *= uToroidal.Retention.x;
        th.y *= uToroidal.Retention.y;
        th.z *= uToroidal.Retention.z;
        th.w *= uToroidal.CombustionParams.z;

        if (th.z > 1.0e-4)
        {
            th.y += th.z * uToroidal.CombustionParams.y * dt;
            th.w += th.z * uToroidal.CombustionParams.x * dt;
        }

        uint sourceCount = uint(max(0, uToroidal.PriorVelocityCount.w));
        for (uint si = 0u; si < sourceCount; ++si)
        {
            FluidToroidalSourceGpu src = gSources[si];
            float3 d = worldPos - src.PositionRadius.xyz;
            float  r = max(src.PositionRadius.w, 0.05);
            float  w = exp(-dot(d, d) / (r * r));
            th += src.Rates * (w * dt);
        }

        gOutputVolume[texel] = th;
        hasFuelOrSmoke = (th.x + th.w + th.z > 5.0e-4);
    }

    if (hasFuelOrSmoke)
    {
        InterlockedMin(sGroupMinX, int(dispatchId.x));
        InterlockedMin(sGroupMinY, int(dispatchId.y));
        InterlockedMin(sGroupMinZ, int(dispatchId.z));
        InterlockedMax(sGroupMaxX, int(dispatchId.x));
        InterlockedMax(sGroupMaxY, int(dispatchId.y));
        InterlockedMax(sGroupMaxZ, int(dispatchId.z));
    }
    GroupMemoryBarrierWithGroupSync();

    if (groupIndex == 0u && sGroupMinX <= sGroupMaxX)
    {
        InterlockedMin(gActiveBounds[0].MinCell[0], sGroupMinX);
        InterlockedMin(gActiveBounds[0].MinCell[1], sGroupMinY);
        InterlockedMin(gActiveBounds[0].MinCell[2], sGroupMinZ);
        InterlockedMax(gActiveBounds[0].MaxCell[0], sGroupMaxX);
        InterlockedMax(gActiveBounds[0].MaxCell[1], sGroupMaxY);
        InterlockedMax(gActiveBounds[0].MaxCell[2], sGroupMaxZ);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                          STAGE 4: PRE-INTEGRATED COARSE LIGHT VOLUME (GTX SINGLE-TAP)
//------------------------------------------------------------------------------------------------------------------------

[shader("compute")]
[numthreads(8, 8, 4)]
void ResolveLightTransmittanceEntry(uint3 dispatchId : SV_DispatchThreadID)
{
    uint3 extent = uToroidal.VelocityExtent.xyz;
    if (any(dispatchId >= extent)) return;

    int3   texel    = WrapLatticeXY(uToroidal.VelocityOriginOrdinal.xyz + int3(dispatchId), extent);
    float  h2       = uToroidal.LatticeMetrics.y;
    float  floorZ   = uToroidal.LatticeMetrics.z;
    float3 worldPos = float3(
        (float(uToroidal.VelocityOriginOrdinal.x) + float(dispatchId.x) + 0.5) * h2,
        (float(uToroidal.VelocityOriginOrdinal.y) + float(dispatchId.y) + 0.5) * h2,
        floorZ + (float(dispatchId.z) + 0.5) * h2);

    float  h        = uToroidal.LatticeMetrics.x;
    uint3  fineExt  = uToroidal.ThermoExtent.xyz;
    float3 sunDir   = normalize(uToroidal.SunSootAlbedo.xyz);
    float  sunTau   = 0.0;
    for (int s = 1; s <= 6; ++s)
    {
        float dist = float(s) * h2 * 1.15;
        float3 uvw = ProjectToroidalUvw(worldPos + sunDir * dist, floorZ, h, fineExt);
        float4 th  = gThermoIn.SampleLevel(gLinearRepeatXY, uvw, 0.0);
        sunTau += (th.x * uToroidal.OpticalParams.x + th.w * uToroidal.OpticalParams.z) * h2 * 1.15;
    }

    float zenithTau = 0.0;
    for (int s = 1; s <= 4; ++s)
    {
        float dist = float(s) * h2 * 1.25;
        float3 uvw = ProjectToroidalUvw(worldPos + float3(0.0, 0.0, dist), floorZ, h, fineExt);
        float4 th  = gThermoIn.SampleLevel(gLinearRepeatXY, uvw, 0.0);
        zenithTau += (th.x * uToroidal.OpticalParams.x + th.w * uToroidal.OpticalParams.z) * h2 * 1.25;
    }

    float4 localTh = gThermoIn.SampleLevel(gLinearRepeatXY, ProjectToroidalUvw(worldPos, floorZ, h, fineExt), 0.0);
    gOutputVolume[texel] = float4(exp(-sunTau), exp(-zenithTau * 0.65), min(8.0, localTh.z * 4.0), 0.0);
}
