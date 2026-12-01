/*============================================================================================================================================
                                                   HUDPARTICLEDISPLAYCOMPUTE.SLANG
============================================================================================================================================*/
// 🧩 Standalone GPU compute shader for isolated 3D HUD Particle Display World (CurlNoise Nebula + DOF Bokeh + Prismatic Shockwave)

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

static float Hash31(float3 p)
{
    p = frac(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return frac((p.x + p.y) * p.z);
}

static float SmoothNoise3D(float3 p)
{
    float3 i = floor(p);
    float3 f = frac(p);
    float3 u = f * f * (3.0 - 2.0 * f);
    float n000 = Hash31(i + float3(0, 0, 0)) * 2.0 - 1.0;
    float n100 = Hash31(i + float3(1, 0, 0)) * 2.0 - 1.0;
    float n010 = Hash31(i + float3(0, 1, 0)) * 2.0 - 1.0;
    float n110 = Hash31(i + float3(1, 1, 0)) * 2.0 - 1.0;
    float n001 = Hash31(i + float3(0, 0, 1)) * 2.0 - 1.0;
    float n101 = Hash31(i + float3(1, 0, 1)) * 2.0 - 1.0;
    float n011 = Hash31(i + float3(0, 1, 1)) * 2.0 - 1.0;
    float n111 = Hash31(i + float3(1, 1, 1)) * 2.0 - 1.0;
    float x00 = lerp(n000, n100, u.x);
    float x10 = lerp(n010, n110, u.x);
    float x01 = lerp(n001, n101, u.x);
    float x11 = lerp(n011, n111, u.x);
    return lerp(lerp(x00, x10, u.y), lerp(x01, x11, u.y), u.z);
}

// Analytical finite-difference 3D divergence-free Curl field
static float3 ComputeCurlField(float3 p)
{
    const float eps = 0.08;
    float3 f1 = float3(
        SmoothNoise3D(p + float3(0, eps, 0)) - SmoothNoise3D(p - float3(0, eps, 0)),
        SmoothNoise3D(p + float3(0, 0, eps)) - SmoothNoise3D(p - float3(0, 0, eps)),
        SmoothNoise3D(p + float3(eps, 0, 0)) - SmoothNoise3D(p - float3(eps, 0, 0)));
    float3 f2 = float3(
        SmoothNoise3D(p.yzx + float3(0, 0, eps)) - SmoothNoise3D(p.yzx - float3(0, 0, eps)),
        SmoothNoise3D(p.yzx + float3(eps, 0, 0)) - SmoothNoise3D(p.yzx - float3(eps, 0, 0)),
        SmoothNoise3D(p.yzx + float3(0, eps, 0)) - SmoothNoise3D(p.yzx - float3(0, eps, 0)));
    return (f1 - f2) / (2.0 * eps);
}

void AccumulatePixel(int px, int py, uint w, uint h, float3 rgb, float alpha)
{
    if (px < 0 || py < 0 || px >= int(w) || py >= int(h) || alpha <= 1e-4)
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
    float dt       = clamp(uHud.TimeModeRes.y, 0.0005, 0.05);
    float timeSec  = uHud.TimeModeRes.x;
    uint  mode     = uint(uHud.TimeModeRes.z + 0.5);
    float pulseAmp = clamp(uHud.PointerState.w / 0.70, 0.0, 1.0);
    uint  splinePreset = uHud.SurfaceDims.w & 7u;
    bool  shock        = (mode == 2u);
    bool  wrap3d       = (mode == 3u);
    bool  gearShift    = (mode == 4u);
    bool  bokehSpl     = (mode == 5u);

    const float3 hullR    = float3(0.78, 0.29, 0.37);
    const float3 aeroFlow = normalize(float3(0.96, -0.10, 0.12));

    rec.PositionAge.w += dt;
    float3 pos = rec.PositionAge.xyz;
    float3 vel = rec.VelocityLife.xyz;

    if (bokehSpl)
    {
        if (splinePreset == 0u)
        {
            // Ref 1: Tilted 3D flared iris funnel (+41 deg roll, +0.56 yaw)
            float rad = length(pos.xy);
            if (rec.PositionAge.w >= rec.VelocityLife.w || rad > 1.75)
            {
                rec.PositionAge.w = 0.02;
                float u = frac(float(idx) * 0.6180339887 + timeSec * 0.26);
                float a = u * 6.2831853;
                float lx = 0.235 * cos(a);
                float ly = 0.235 * sin(a) * 0.90;
                float rx = lx * cos(0.72) - ly * sin(0.72);
                float ry = lx * sin(0.72) + ly * cos(0.72);
                pos = float3(rx * cos(0.56), ry, -rx * sin(0.56));
            }
            float3 dir = normalize(float3(pos.xy, pos.z * 0.65 + 0.35));
            float  spd = (0.48 + pulseAmp * 0.85) * (0.75 + uHud.TelemetryNorm.x * 0.90);
            vel += (dir * spd + ComputeCurlField(pos * 1.45) * 0.18 - vel) * (6.0 * dt);
        }
        else if (splinePreset == 3u)
        {
            // Ref 4: Sweeping silver-emerald C-cradle harp
            if (rec.PositionAge.w >= rec.VelocityLife.w || pos.x > 1.55)
            {
                rec.PositionAge.w = 0.02;
                float u = frac(float(idx) * 0.6180339887 + timeSec * 0.24);
                float ang = 2.55 + u * 3.55;
                pos = float3(-0.04 + 1.28 * cos(ang), 0.04 + 0.84 * sin(ang), (frac(u * 23.7) - 0.5) * 0.72);
            }
            float3 tang = normalize(float3(-pos.y * 1.35, pos.x * 0.65 + 0.25, 0.08));
            float  spd  = (0.72 + 0.45 * rec.ColorSizeSeed.w) * (1.0 + pulseAmp * 0.65);
            vel += (tang * spd - vel) * (6.5 * dt);
        }
        else
        {
            // Refs 2, 3, 5: Silk wave / diagonal streak / teal rolling wave spline carriers
            if (rec.PositionAge.w >= rec.VelocityLife.w || pos.x > 1.65)
            {
                rec.PositionAge.w = 0.02;
                float u = frac(float(idx) * 0.6180339887 + timeSec * 0.25);
                float sz = -0.68 + frac(u * 17.9) * 1.85;
                pos.x = -1.65 + 0.20 * frac(u * 31.1);
                pos.z = sz;
                pos.y = 0.22 * sin(pos.x * 2.15 + sz * 1.9 - timeSec * 0.85) - 0.18 + sz * 0.24;
            }
            float slope = 0.22 * 2.15 * cos(pos.x * 2.15 + pos.z * 1.9 - timeSec * 0.85);
            float spd   = (0.68 + 0.48 * rec.ColorSizeSeed.w) * (0.75 + uHud.TelemetryNorm.x * 0.90) * (1.0 + pulseAmp * 0.55);
            vel.x += (spd - vel.x) * (6.0 * dt);
            vel.y += (spd * slope * 0.65 - vel.y) * (6.0 * dt);
            vel.z *= (1.0 - 2.0 * dt);
        }
    }
    else if (wrap3d)
    {
        float3 scaled = pos / hullR;
        float  ellipR = sqrt(max(1e-5, dot(scaled, scaled)));
        if (rec.PositionAge.w >= rec.VelocityLife.w || pos.x > hullR.x * 1.85)
        {
            rec.PositionAge.w = 0.01;
            float u = frac(float(idx) * 0.6180339887 + timeSec * 0.37);
            float alpha = 0.06 + frac(u * 13.7) * 2.51;
            float phi   = frac(u * 29.3) * 6.2831853;
            float layer = 1.032 + float(idx % 6u) * 0.052;
            pos = float3(
                -hullR.x * layer * cos(alpha),
                 hullR.y * layer * sin(alpha) * sin(phi),
                 hullR.z * layer * sin(alpha) * cos(phi));
        }
        float3 surfN  = normalize(pos / (hullR * hullR));
        float3 tang   = normalize(aeroFlow - surfN * dot(aeroFlow, surfN));
        float3 swirl  = cross(aeroFlow, surfN);
        float  shellT = 1.032 + float(idx % 6u) * 0.052;
        float  tailT  = clamp((pos.x - hullR.x * 0.15) / (hullR.x * 0.85), 0.0, 1.0);
        float  wakeL  = (pos.x > hullR.x * 0.25) ? (tailT * 0.48) : ((shellT - ellipR) * 8.5);
        float  speed  = (1.75 + 0.90 * rec.ColorSizeSeed.w) * (0.85 + uHud.TelemetryNorm.z * 1.15) * (1.0 + pulseAmp * 0.75);
        float  swirlK = ((idx & 1u) == 0u) ? 0.22 : -0.18;
        float3 dir    = normalize(lerp(tang, aeroFlow, tailT * 0.85));
        float3 tgtVel = dir * speed + swirl * swirlK + surfN * wakeL;
        vel += (tgtVel - vel) * (9.5 * dt);
    }
    else if (shock)
    {
        float  ang = -0.63;
        float2 T   = float2(cos(ang), sin(ang));
        float2 N   = float2(-T.y, T.x);
        float  s   = dot(pos.xy, T);
        float  n   = dot(pos.xy, N);
        float  cr  = 0.10 * sin(s * 1.4) + 0.14 * SmoothNoise3D(float3(s * 2.2, timeSec * 0.5, 1.0));
        if (rec.PositionAge.w >= rec.VelocityLife.w || n > cr + 0.02)
        {
            rec.PositionAge.w = 0.01;
            pos.xy = T * s + N * (cr - 1.65);
        }
        float gain = 0.75 + uHud.TelemetryNorm.x * 0.90;
        vel.xy = N * (2.65 * gain);
        vel.z  = 0.0;
    }
    else
    {
        if (rec.PositionAge.w >= rec.VelocityLife.w)
        {
            rec.PositionAge.w = 0.02;
            pos *= 0.35;
        }
        float3 curl = ComputeCurlField(pos * 1.25) * 0.42 + ComputeCurlField(pos * 2.65) * 0.18;
        float  turb = gearShift ? (0.85 + pulseAmp * 1.35) : (0.62 * (0.70 + uHud.TelemetryNorm.y * 0.95));
        float  spin = gearShift ? (((uHud.SurfaceDims.z > 0u) ? 1.0 : -1.0) * (0.45 + pulseAmp * 1.45)) : 0.16;
        float3 tgtVel = float3(
            curl.x * turb - pos.z * spin + pos.x * 0.055,
            curl.y * turb + pos.y * 0.036,
            curl.z * turb + pos.x * spin * 0.72);
        vel += (tgtVel - vel) * (2.4 * dt);
    }

    if (uHud.PointerState.z > 0.5)
    {
        float ptrX = (uHud.PointerState.x - 0.5) * 2.30;
        float ptrY = (0.5 - uHud.PointerState.y) * 1.15;
        float2 d   = pos.xy - float2(ptrX, ptrY);
        float  d2  = dot(d, d);
        if (d2 < 0.56 * 0.56 && d2 > 1e-6)
        {
            float dist    = sqrt(d2);
            float falloff = 1.0 - dist / 0.56;
            float swirl   = (2.2 + pulseAmp * 6.5) * falloff * falloff;
            float2 nrm    = d / dist;
            vel.x += (-nrm.y * swirl + nrm.x * swirl * 0.35) * dt;
            vel.y += ( nrm.x * swirl + nrm.y * swirl * 0.35) * dt;
            vel.z += 0.85 * falloff * dt;
        }
    }

    pos += vel * dt;
    rec.PositionAge.xyz  = pos;
    rec.VelocityLife.xyz = vel;
    gHudParticles[idx]   = rec;

    uint  w        = uHud.SurfaceDims.x;
    uint  h        = uHud.SurfaceDims.y;
    float camDist  = (bokehSpl) ? 3.20 : 2.15;
    float depth    = camDist - pos.z;
    if (depth <= 0.20)
    {
        return;
    }
    float halfW    = float(w) * 0.5;
    float halfH    = float(h) * 0.5;
    float fovScale = halfW * 0.90;
    float invD     = 1.0 / depth;
    float sx       = halfW + (pos.x - uHud.ParallaxCam.x * 0.12) * fovScale * invD;
    float sy       = halfH - (pos.y - uHud.ParallaxCam.y * 0.07) * fovScale * invD;
    float lifeT    = clamp(rec.PositionAge.w / max(0.05, rec.VelocityLife.w), 0.0, 1.0);
    float env      = sin(lifeT * 3.14159265);
    float3 rgb     = rec.ColorSizeSeed.rgb;

    if (bokehSpl)
    {
        // Razor-thin fiber-optic trail + tiny pinpoint jewel tip head (matching DrawThinFiberLine + SplatBokehDisc)
        float shockBoost = 1.0 + (1.25 + pulseAmp) * exp(-pow(frac(timeSec * 0.85) - length(pos.xy) * 0.5, 2.0) * 24.0);
        float2 tailPx = float2(-vel.x, vel.y) * 22.0 * invD;
        for (int k = 1; k <= 8; ++k)
        {
            float tf = float(k) / 8.0;
            float2 p = float2(sx, sy) + tailPx * tf;
            AccumulatePixel(int(floor(p.x)), int(floor(p.y)), w, h, rgb, env * (0.28 * (1.0 - tf * 0.8)) * shockBoost);
        }
        float rad = clamp(0.85 + abs(pos.z) * 1.45, 0.85, 2.65);
        int rI = int(ceil(rad));
        int cx = int(floor(sx));
        int cy = int(floor(sy));
        float enrg = (env * 0.72 * shockBoost) / (1.0 + rad * rad * 0.35);
        for (int oy = -rI; oy <= rI; ++oy)
        {
            for (int ox = -rI; ox <= rI; ++ox)
            {
                float d = length(float2(float(ox), float(oy))) / rad;
                if (d >= 1.0) continue;
                float shape = (1.0 - smoothstep(0.35, 1.0, d)) * (0.72 + 0.28 * (1.0 - d * d));
                AccumulatePixel(cx + ox, cy + oy, w, h, rgb * 1.35, enrg * shape);
            }
        }
    }
    else if (wrap3d)
    {
        float ellipXY2 = (pos.x * pos.x) / (hullR.x * hullR.x) + (pos.y * pos.y) / (hullR.y * hullR.y);
        if (ellipXY2 < 0.96 && pos.z < -0.02)
        {
            return;
        }
        float frontBoost = 0.65 + 0.55 * clamp((pos.z + 0.2) * 2.0, 0.0, 1.0);
        float alpha = env * (0.34 + 0.44 * rec.ColorSizeSeed.w) * frontBoost;
        AccumulatePixel(int(floor(sx)), int(floor(sy)), w, h, rgb, alpha);
    }
    else if (shock)
    {
        float alpha = env * (0.30 + 0.45 * rec.ColorSizeSeed.w);
        AccumulatePixel(int(floor(sx)), int(floor(sy)), w, h, rgb, alpha);
    }
    else
    {
        bool  isHero = (idx % 100u) >= 84u;
        float coc    = abs(pos.z) * (isHero ? 1.05 : 0.72);
        float rad    = clamp(coc * (isHero ? 7.8 : 4.2), 1.4, 8.8);
        if (coc < 0.24 && !isHero)
        {
            AccumulatePixel(int(floor(sx)), int(floor(sy)), w, h, rgb, env * 0.34);
        }
        else
        {
            int rI     = int(ceil(rad));
            int cx     = int(floor(sx));
            int cy     = int(floor(sy));
            float enrg = (env * (isHero ? 0.58 : 0.26)) / (1.0 + rad * rad * 0.42);
            bool  ring = ((idx & 1u) == 0u) && (rad >= 2.2);
            for (int oy = -rI; oy <= rI; ++oy)
            {
                for (int ox = -rI; ox <= rI; ++ox)
                {
                    float d = length(float2(float(ox), float(oy))) / rad;
                    if (d >= 1.0) continue;
                    float shape = ring
                        ? (0.24 + 0.76 * smoothstep(0.50, 0.78, d) * (1.0 - smoothstep(0.86, 1.0, d)))
                        : ((1.0 - smoothstep(0.62, 1.0, d)) * (0.65 + 0.35 * (1.0 - d * d)));
                    AccumulatePixel(cx + ox, cy + oy, w, h, rgb, enrg * shape);
                }
            }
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
    float3 mapped = clamp((hdr * (2.51 * hdr + 0.03)) / (hdr * (2.43 * hdr + 0.59) + 0.14), 0.0, 1.0);
    float  alpha  = clamp(max(mapped.x, max(mapped.y, mapped.z)), 0.0, 1.0);
    gDisplayTexture[tid.xy] = float4(pow(mapped, 1.0 / 2.2), alpha);
}
