/*============================================================================================================================================
                                                   HUDPARTICLEDISPLAYCOMPUTE.SLANG
============================================================================================================================================*/
// 🧩 Standalone GPU compute shader for isolated 3D HUD Particle Display World (zero GI, zero main-world coupling)

public struct HudParticleGpuRecord
{
    public float4 PositionAge;    // xyz = HUD 3D world position, w = age (s)
    public float4 VelocityLife;   // xyz = velocity, w = lifetime (s)
    public float4 ColorSizeSeed;  // rgb = linear HDR colour, w = size/seed [0..1]
};

public struct HudDisplayUniformBlock
{
    public float4 TimeModeRes;    // x=time, y=dt, z=modeOrdinal, w=particleCount
    public float4 PointerState;   // x=pointerU, y=pointerV, z=pointerActive, w=pulseSeconds
    public float4 TelemetryNorm;  // x=speed01, y=rpm01, z=nitro01, w=gearNumber
    public float4 ParallaxCam;    // x=parallaxX, y=parallaxY, z=aspect, w=bloomGain
    public uint4  SurfaceDims;    // x=widthPx, y=heightPx, z=shiftUpshift (1/0), w=wakeProgressQ16
};

[[vk::binding(0, 0)]] ConstantBuffer<HudDisplayUniformBlock> uHud;
[[vk::binding(1, 0)]] RWStructuredBuffer<HudParticleGpuRecord> gHudParticles;
[[vk::binding(2, 0)]] RWStructuredBuffer<uint>                 gAccumFixedRgb; // 3 uints per pixel (1024-scaled linear HDR)
[[vk::binding(3, 0)]] RWTexture2D<float4>                      gDisplayTexture;

static float2 HudWrapAngle(float x, float y)
{
    return float2(atan2(y, x), length(float2(x, y)));
}

void AccumulatePixel(int px, int py, uint w, uint h, float3 rgb, float alpha)
{
    if (px < 0 || py < 0 || px >= int(w) || py >= int(h))
    {
        return;
    }
    uint baseIdx = (uint(py) * w + uint(px)) * 3u;
    uint rQ = uint(clamp(rgb.x * alpha * 1024.0, 0.0, 65535.0));
    uint gQ = uint(clamp(rgb.y * alpha * 1024.0, 0.0, 65535.0));
    uint bQ = uint(clamp(rgb.z * alpha * 1024.0, 0.0, 65535.0));
    if (rQ > 0u) InterlockedAdd(gAccumFixedRgb[baseIdx + 0u], rQ);
    if (gQ > 0u) InterlockedAdd(gAccumFixedRgb[baseIdx + 1u], gQ);
    if (bQ > 0u) InterlockedAdd(gAccumFixedRgb[baseIdx + 2u], bQ);
}

[shader("compute")]
[numthreads(8, 8, 1)]
void ClearAccumEntry(uint3 tid : SV_DispatchThreadID)
{
    uint w = uHud.SurfaceDims.x;
    uint h = uHud.SurfaceDims.y;
    if (tid.x >= w || tid.y >= h)
    {
        return;
    }
    uint baseIdx = (tid.y * w + tid.x) * 3u;
    gAccumFixedRgb[baseIdx + 0u] = 0u;
    gAccumFixedRgb[baseIdx + 1u] = 0u;
    gAccumFixedRgb[baseIdx + 2u] = 0u;
}

[shader("compute")]
[numthreads(64, 1, 1)]
void UpdateAndSplatEntry(uint3 tid : SV_DispatchThreadID)
{
    uint idx   = tid.x;
    uint count = uint(uHud.TimeModeRes.w);
    if (idx >= count)
    {
        return;
    }

    HudParticleGpuRecord rec = gHudParticles[idx];
    float dt       = clamp(uHud.TimeModeRes.y, 0.0001, 0.05);
    float timeSec  = uHud.TimeModeRes.x;
    uint  mode     = uint(uHud.TimeModeRes.z + 0.5);
    float pulseAmp = clamp(uHud.PointerState.w / 0.65, 0.0, 1.0);

    rec.PositionAge.w += dt;
    if (rec.PositionAge.w >= rec.VelocityLife.w || rec.PositionAge.z > 1.15)
    {
        rec.PositionAge.w = 0.0;
        if (mode == 3u)
        {
            rec.PositionAge.z = -2.2;
        }
        else
        {
            rec.PositionAge.xyz *= 0.25;
        }
    }

    float3 pos = rec.PositionAge.xyz;
    float3 vel = rec.VelocityLife.xyz;

    if (mode == 0u)
    {
        float wakeT = float(uHud.SurfaceDims.w) / 65535.0;
        float ang   = atan2(pos.y / 0.72, pos.x / 1.35);
        float r     = length(float2(pos.x / 1.35, pos.y / 0.72));
        float tgt   = (idx % 3u == 0u) ? 0.24 : 0.56;
        float rf    = (tgt - r) * (1.8 + wakeT * 3.5);
        float spin  = ((idx & 1u) == 0u ? 1.0 : -1.0) * (1.35 + (1.0 - wakeT) * 1.8);
        vel.x += (cos(ang) * rf * 1.35 - sin(ang) * spin * 0.65 - vel.x * 2.2) * dt;
        vel.y += (sin(ang) * rf * 0.72 + cos(ang) * spin * 0.42 - vel.y * 2.2) * dt;
        vel.z += (-pos.z * 2.8 - vel.z * 2.6) * dt;
    }
    else if (mode == 1u)
    {
        float rpmBoost = 0.60 + uHud.TelemetryNorm.y * 1.10;
        vel.x += (sin(pos.y * 3.6 + timeSec * 2.2) * 0.14 * rpmBoost - vel.x * 2.8) * dt;
        vel.y += (cos(pos.x * 3.1 - timeSec * 1.8) * 0.10 * rpmBoost - vel.y * 2.8) * dt;
        vel.z += (-pos.z * 1.8 - vel.z * 2.5) * dt;
    }
    else if (mode == 2u)
    {
        float side     = (pos.x >= 0.0) ? 1.0 : -1.0;
        float spdBoost = 0.65 + uHud.TelemetryNorm.x * 0.95;
        float rpmBoost = 0.60 + uHud.TelemetryNorm.y * 1.10;
        vel.x += (side * 2.4 * spdBoost - vel.x * 1.2) * dt;
        vel.y += (sin(pos.x * 4.5 - timeSec * 6.0 * side) * 0.95 * rpmBoost - pos.y * 0.9 - vel.y * 1.8) * dt;
        vel.z += (cos(pos.x * 3.0 + timeSec * 4.0) * 0.45 - vel.z * 1.5) * dt;
    }
    else if (mode == 3u)
    {
        float gain  = 0.80 + uHud.TelemetryNorm.z * 1.35 + pulseAmp * 1.2;
        float theta = atan2(pos.y / 0.76, pos.x / 1.55);
        float twist = 0.85 * sin(pos.z * 3.2 - timeSec * 8.0);
        vel.x += (cos(theta) * 0.90 * gain - sin(theta) * twist - vel.x * 0.6) * dt;
        vel.y += (sin(theta) * 0.50 * gain + cos(theta) * twist * 0.5 - vel.y * 0.6) * dt;
        vel.z += (3.8 * gain) * dt;
    }
    else
    {
        float dir   = (uHud.SurfaceDims.z > 0u) ? 1.0 : -1.0;
        float theta = atan2(pos.y / 0.74, pos.x / 1.25);
        float burst = 1.0 + pulseAmp * 3.6;
        vel.x += (-sin(theta) * dir * 1.4 * burst - vel.x * 2.1) * dt;
        vel.y += ( cos(theta) * dir * 0.9 * burst - vel.y * 2.1) * dt;
        vel.z += (-pos.z * 2.2 - vel.z * 2.4) * dt;
    }

    if (uHud.PointerState.z > 0.5)
    {
        float ptrX = (uHud.PointerState.x - 0.5) * 2.40;
        float ptrY = (0.5 - uHud.PointerState.y) * 1.15;
        float2 d   = pos.xy - float2(ptrX, ptrY);
        float  d2  = dot(d, d);
        if (d2 < 0.52 * 0.52 && d2 > 1e-6)
        {
            float dist     = sqrt(d2);
            float falloff  = 1.0 - dist / 0.52;
            float pushGain = (2.6 + pulseAmp * 7.5) * falloff;
            float2 nrm     = d / dist;
            vel.x += (nrm.x * pushGain - nrm.y * pushGain * 0.55) * dt;
            vel.y += (nrm.y * pushGain + nrm.x * pushGain * 0.55) * dt;
            vel.z += 1.4 * falloff * dt;
        }
    }

    pos += vel * dt;
    rec.PositionAge.xyz  = pos;
    rec.VelocityLife.xyz = vel;
    gHudParticles[idx]   = rec;

    uint  w        = uHud.SurfaceDims.x;
    uint  h        = uHud.SurfaceDims.y;
    float camDist  = 2.15;
    float depth    = camDist - pos.z;
    if (depth <= 0.18)
    {
        return;
    }
    float halfW    = float(w) * 0.5;
    float halfH    = float(h) * 0.5;
    float fovScale = halfH * 1.65;
    float invD     = 1.0 / depth;
    float sx       = halfW + (pos.x - uHud.ParallaxCam.x * 0.14) * fovScale * invD;
    float sy       = halfH - (pos.y - uHud.ParallaxCam.y * 0.08) * fovScale * invD;
    float lifeT    = clamp(rec.PositionAge.w / max(0.05, rec.VelocityLife.w), 0.0, 1.0);
    float env      = sin(lifeT * 3.14159265);
    float alpha    = env * (0.42 + 0.55 * rec.ColorSizeSeed.w) * (0.85 + 0.45 * pulseAmp);
    float3 rgb     = rec.ColorSizeSeed.rgb * uHud.ParallaxCam.w;

    int cx = int(floor(sx));
    int cy = int(floor(sy));
    for (int oy = -1; oy <= 1; ++oy)
    {
        for (int ox = -1; ox <= 1; ++ox)
        {
            float dist2 = float(ox * ox + oy * oy);
            float wgt   = max(0.0, 1.0 - dist2 * 0.45);
            AccumulatePixel(cx + ox, cy + oy, w, h, rgb, alpha * wgt * wgt);
        }
    }
}

[shader("compute")]
[numthreads(8, 8, 1)]
void ResolveDisplayEntry(uint3 tid : SV_DispatchThreadID)
{
    uint w = uHud.SurfaceDims.x;
    uint h = uHud.SurfaceDims.y;
    if (tid.x >= w || tid.y >= h)
    {
        return;
    }
    uint baseIdx = (tid.y * w + tid.x) * 3u;
    float3 hdr = float3(
        float(gAccumFixedRgb[baseIdx + 0u]),
        float(gAccumFixedRgb[baseIdx + 1u]),
        float(gAccumFixedRgb[baseIdx + 2u])) / 1024.0;
    float3 mapped = hdr / (1.0 + hdr * 0.45);
    float  alpha  = clamp(max(mapped.x, max(mapped.y, mapped.z)), 0.0, 1.0);
    gDisplayTexture[tid.xy] = float4(pow(clamp(mapped, 0.0, 1.0), 1.0 / 2.2), alpha);
}
