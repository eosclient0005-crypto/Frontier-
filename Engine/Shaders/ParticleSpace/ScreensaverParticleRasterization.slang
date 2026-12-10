/*============================================================================================================================================
                                               SCREENSAVERPARTICLERASTERIZATION.SLANG
============================================================================================================================================*/
// Pure .slang deterministic GPU capsule synthesis, veiling-glare pyramid, and ACES tonemap parity for all 8 screensaver compositions
// Reference parity: Experimental/OS/FrontierOS/screensavers/index.html (Filament, Abyss, BotanicalPulse, Silk, Rose, Tulips, Lilies, Cherry)

//------------------------------------------------------------------------------------------------------------------------
//                                                    UNIFORM BLOCK LAYOUT
//------------------------------------------------------------------------------------------------------------------------

/// Matches C++ ScreensaverParticleUniformBlock byte-for-byte (192 bytes, 16-byte aligned, row-major ViewProjection).
public struct ScreensaverParticleUniformBlock
{
    public float4x4 ViewProjection;        // Row-major world -> clip transform (mul(ViewProjection, float4(pos, 1.0)))
    public float4   ResolutionTimeScale;   // x = widthPx, y = heightPx, z = elapsedSeconds, w = clipYScale (1 or -1)
    public float4   CameraOriginFocus;     // xyz = cameraOriginWorld, w = focusDistanceMeters
    public float4   OpticsParameters;      // x = pixelScaleK, y = aperture, z = maxRadiusPx, w = intensityGain
    public float4   CountsVectorA;         // x = countA, y = countB, z = countC, w = countD
    public float4   CountsVectorB;         // x = countE, y = countF, z = countG, w = countH
    public float4   SceneAnchorVector;     // xyz = uK / projected rim pixel coords, w = sceneOrdinal (0..7)
    public float4   CompositeParameters;   // x = exposure, y = glareStrength, z = fadeOpacity, w = glareThreshold
    public float4   BlurStepDirection;     // xy = blur direction or texel step, zw = reserved
};

[[vk::binding(0, 0)]] ConstantBuffer<ScreensaverParticleUniformBlock> uParams;
[[vk::binding(1, 0)]] Sampler2D                                       SourceHdrTexture;
[[vk::binding(2, 0)]] Sampler2D                                       GlareHalfTexture;
[[vk::binding(3, 0)]] Sampler2D                                       GlareQuarterTexture;

static const float kPi  = 3.14159265;
static const float kTau = 6.28318530;

//------------------------------------------------------------------------------------------------------------------------
//                                                  SHARED PROCEDURAL MATH
//------------------------------------------------------------------------------------------------------------------------

uint HashUint32(uint x)
{
    x ^= x >> 16;
    x *= 0x7feb352du;
    x ^= x >> 15;
    x *= 0x846ca68bu;
    x ^= x >> 16;
    return x;
}

float RandomUnit(uint index, uint salt)
{
    return float(HashUint32(index * 0x9E3779B9u + HashUint32(salt + 0x632BE5ABu)) & 0xffffffu) / 16777216.0;
}

float3 RandomVector3(uint index, uint salt)
{
    return float3(RandomUnit(index, salt), RandomUnit(index, salt + 1u), RandomUnit(index, salt + 2u));
}

float3 Modulo289Vec3(float3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
float4 Modulo289Vec4(float4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
float4 Permute289(float4 x)   { return Modulo289Vec4(((x * 34.0) + 10.0) * x); }
float4 TaylorInvSqrt(float4 r){ return 1.79284291400159 - 0.85373472095314 * r; }

float SimplexNoise3D(float3 v)
{
    static const float2 c = float2(1.0 / 6.0, 1.0 / 3.0);
    static const float4 d = float4(0.0, 0.5, 1.0, 2.0);
    float3 i  = floor(v + dot(v, c.yyy));
    float3 x0 = v - i + dot(i, c.xxx);
    float3 g  = step(x0.yzx, x0.xyz);
    float3 l  = 1.0 - g;
    float3 i1 = min(g.xyz, l.zxy);
    float3 i2 = max(g.xyz, l.zxy);
    float3 x1 = x0 - i1 + c.xxx;
    float3 x2 = x0 - i2 + c.yyy;
    float3 x3 = x0 - d.yyy;
    i = Modulo289Vec3(i);
    float4 p = Permute289(Permute289(Permute289(
        i.z + float4(0.0, i1.z, i2.z, 1.0))
        + i.y + float4(0.0, i1.y, i2.y, 1.0))
        + i.x + float4(0.0, i1.x, i2.x, 1.0));
    float nInv = 0.142857142857;
    float3 ns = nInv * d.wyz - d.xzx;
    float4 j  = p - 49.0 * floor(p * ns.z * ns.z);
    float4 x_ = floor(j * ns.z);
    float4 y_ = floor(j - 7.0 * x_);
    float4 x  = x_ * ns.x + ns.yyyy;
    float4 y  = y_ * ns.x + ns.yyyy;
    float4 h  = 1.0 - abs(x) - abs(y);
    float4 b0 = float4(x.xy, y.xy);
    float4 b1 = float4(x.zw, y.zw);
    float4 s0 = floor(b0) * 2.0 + 1.0;
    float4 s1 = floor(b1) * 2.0 + 1.0;
    float4 sh = -step(h, float4(0.0, 0.0, 0.0, 0.0));
    float4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    float4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    float3 p0 = float3(a0.xy, h.x);
    float3 p1 = float3(a0.zw, h.y);
    float3 p2 = float3(a1.xy, h.z);
    float3 p3 = float3(a1.zw, h.w);
    float4 norm = TaylorInvSqrt(float4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    float4 m = max(0.5 - float4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 105.0 * dot(m * m, float4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float GaussianPulse(float x, float w)
{
    return exp(-x * x / (w * w));
}

struct ParticleTrailSample
{
    int   PathIndex;
    float StartS;
    float EndS;
    float Brightness;
    uint  Seed;
};

ParticleTrailSample EvaluateTrailAt(int idx, int particlesPerPath, int segmentsPerTrail, float speed, float trailLength, float elapsed, float endWeight)
{
    ParticleTrailSample t;
    int per = particlesPerPath * segmentsPerTrail;
    t.PathIndex = idx / per;
    int rem = idx - t.PathIndex * per;
    int pp  = rem / segmentsPerTrail;
    int seg = rem - pp * segmentsPerTrail;
    t.Seed  = uint(t.PathIndex * 131 + pp * 7919 + 17);
    float sp   = speed * (0.6 + 0.8 * RandomUnit(t.Seed, 1u));
    float head = frac(RandomUnit(t.Seed, 2u) + elapsed * sp) * (1.0 + trailLength * 1.1);
    float ds   = trailLength / float(segmentsPerTrail);
    float fi   = float(seg) + endWeight;
    float se   = head - fi * ds;
    t.Brightness = pow(max(1.0 - fi / float(segmentsPerTrail), 0.0), 1.5)
        * smoothstep(0.0, 0.03, se) * smoothstep(1.0, 0.94, se);
    t.StartS = clamp(head - float(seg) * ds, 0.0, 1.0);
    t.EndS   = clamp(head - float(seg + 1) * ds, 0.0, 1.0);
    return t;
}

float Hash21Backdrop(float2 p)
{
    p = frac(p * float2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return frac(p.x * p.y);
}

float ScalarNoise2D(float2 p)
{
    float2 i = floor(p);
    float2 f = frac(p);
    f = f * f * (3.0 - 2.0 * f);
    return lerp(
        lerp(Hash21Backdrop(i), Hash21Backdrop(i + float2(1.0, 0.0)), f.x),
        lerp(Hash21Backdrop(i + float2(0.0, 1.0)), Hash21Backdrop(i + float2(1.0, 1.0)), f.x),
        f.y);
}

float FractalBrownian2D(float2 p)
{
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; ++i)
    {
        s += a * ScalarNoise2D(p);
        p = p * 2.03 + 17.1;
        a *= 0.5;
    }
    return s;
}

float3 CubicBezier3(float3 p0, float3 p1, float3 p2, float3 p3, float t)
{
    float it = 1.0 - t;
    return it * it * it * p0 + 3.0 * it * it * t * p1 + 3.0 * it * t * t * p2 + t * t * t * p3;
}

float3 RotateAxisX(float3 p, float a) { return float3(p.x, p.y * cos(a) - p.z * sin(a), p.y * sin(a) + p.z * cos(a)); }
float3 RotateAxisZ(float3 p, float a) { return float3(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a), p.z); }

//------------------------------------------------------------------------------------------------------------------------
//                                             SCENE 0: FILAMENT
//------------------------------------------------------------------------------------------------------------------------

float3 FilamentArchPoint(float vv, float u, float rs, float elapsed)
{
    float r  = 0.42 + 3.1 * vv;
    float th = lerp(3.85, -0.6, u);
    float3 p = float3(1.35 + r * 1.2 * cos(th), -1.85 + r * sin(th), 0.0);
    float3 q = float3(p.xy * 0.3, elapsed * 0.022);
    p.x += 0.5 * SimplexNoise3D(q);
    p.y += 0.5 * SimplexNoise3D(q + float3(5.2, 1.3, 0.0));
    p.z = (0.46 - vv) * 2.6 + 0.55 * SimplexNoise3D(q * 0.8 + float3(2.0, 9.0, 0.0)) + (rs - 0.5) * 0.06;
    return p;
}

float3 FilamentHaloPoint(float vv, float u, float rs, float elapsed)
{
    float r  = 0.55 + vv * 0.6;
    float th = u * kTau + elapsed * 0.015 + rs * 0.2;
    float3 p = float3(-2.7 + r * 1.25 * cos(th), 1.75 + r * sin(th), -1.9 - vv * 0.5);
    float3 q = float3(p.xy * 0.45, elapsed * 0.03);
    p.xy += 0.28 * float2(SimplexNoise3D(q), SimplexNoise3D(q + float3(3.1, 7.0, 0.0)));
    return p;
}

void EvaluateFilamentSegment(int pid, float elapsed, float endWeight, out float3 a, out float3 b, out float3 col, out float wid)
{
    int S = int(uParams.CountsVectorA.x);
    int P = int(uParams.CountsVectorA.y);
    float3 tint = float3(0.70, 0.93, 0.92);
    if (pid < S * P)
    {
        int s = pid / P;
        int j = pid - s * P;
        uint us = uint(s);
        float rs = RandomUnit(us, 1u);
        int SH = int(float(S) * 0.86);
        bool lp = s >= SH;
        float vv = lp ? float(s - SH) / float(S - SH) : float(s) / float(SH);
        vv += (RandomUnit(us, 2u) - 0.5) * 1.6 / float(S);
        float u0 = float(j) / float(P);
        float u1 = float(j + 1) / float(P);
        a = lp ? FilamentHaloPoint(vv, u0, rs, elapsed) : FilamentArchPoint(vv, u0, rs, elapsed);
        b = lp ? FilamentHaloPoint(vv, u1, rs, elapsed) : FilamentArchPoint(vv, u1, rs, elapsed);
        float ue    = lerp(u0, u1, endWeight);
        float band  = pow(max(0.0, 0.5 + 0.5 * SimplexNoise3D(float3(vv * 10.0, lp ? 3.0 : 0.7, 0.0))), 3.0) * 1.6;
        float br    = band * (0.2 + 0.8 * rs * rs) + 0.035;
        float along = 0.5 + 0.5 * SimplexNoise3D(float3(ue * 4.0, vv * 4.0, elapsed * 0.05 + rs * 3.0));
        float ph    = frac(ue * 2.0 - elapsed * (0.012 + 0.02 * rs) + rs * 7.0);
        float bead  = GaussianPulse(ph - 0.5, 0.022) * 2.6 * step(0.55, RandomUnit(us, 3u));
        float ends  = lp ? 1.0 : smoothstep(0.0, 0.07, ue) * smoothstep(1.0, 0.93, ue);
        col = tint * br * (along + bead) * ends;
        wid = 0.006 * (0.6 + rs);
        return;
    }
    int g = pid - S * P;
    uint ug = uint(g);
    float vv = pow(RandomUnit(ug, 5u), 0.8) * 0.95;
    float u  = frac(RandomUnit(ug, 6u) + elapsed * 0.006 * (0.5 + RandomUnit(ug, 7u)));
    a = FilamentArchPoint(vv, u, RandomUnit(ug, 8u), elapsed) + (RandomVector3(ug, 9u) - 0.5) * float3(0.18, 0.18, 0.6);
    b = a;
    float tw  = 0.65 + 0.35 * sin(elapsed * (0.5 + 0.6 * RandomUnit(ug, 12u)) + RandomUnit(ug, 13u) * 30.0);
    float env = sin(kPi * u);
    col = tint * (0.5 + 2.2 * pow(RandomUnit(ug, 14u), 4.0)) * tw * env * 0.5;
    wid = 0.01 + 0.022 * RandomUnit(ug, 15u);
}

//------------------------------------------------------------------------------------------------------------------------
//                                              SCENE 1: ABYSS
//------------------------------------------------------------------------------------------------------------------------

float AbyssWobble(float a, float elapsed)
{
    return 0.06 * SimplexNoise3D(float3(a * 2.6, elapsed * 0.022, 1.0))
         + 0.02 * SimplexNoise3D(float3(a * 9.0, elapsed * 0.035, 4.0));
}

float AbyssRimRadius(float a, float elapsed) { return uParams.SceneAnchorVector.z + AbyssWobble(a, elapsed); }

float3 AbyssRimPoint(float a, float off, float elapsed)
{
    float R = AbyssRimRadius(a, elapsed) + off;
    return float3(uParams.SceneAnchorVector.x + R * cos(a), uParams.SceneAnchorVector.y + R * sin(a), 0.0);
}

float3 AbyssFiberPoint(float ab, float lane, float s, float elapsed)
{
    float bend = 0.24 * SimplexNoise3D(float3(s * 1.5, ab * 2.4, elapsed * 0.018))
               + 0.07 * SimplexNoise3D(float3(s * 4.5, ab * 6.0, elapsed * 0.03));
    float fan  = lane * (0.012 + 0.07 * s * s)
               + 0.03 * s * s * SimplexNoise3D(float3(s * 6.0, lane * 9.0 + ab * 13.0, elapsed * 0.04));
    float a   = ab + bend * s + fan;
    float rho = s * (AbyssRimRadius(a, elapsed) - 0.035);
    float3 p  = float3(uParams.SceneAnchorVector.x + rho * cos(a), uParams.SceneAnchorVector.y + rho * sin(a), 0.0);
    p.z = 0.3 * SimplexNoise3D(float3(s * 2.0, ab * 3.0, elapsed * 0.02)) * (1.0 - s);
    return p;
}

float AbyssLaceNoise(float3 p, float elapsed)
{
    return abs(SimplexNoise3D(float3(p.xy * 3.2, elapsed * 0.02)))
         + 0.5 * abs(SimplexNoise3D(float3(p.xy * 7.0 + 3.0, elapsed * 0.03)));
}

void EvaluateAbyssSegment(int pid, float elapsed, float endWeight, out float3 a, out float3 b, out float3 col, out float wid)
{
    int F  = int(uParams.CountsVectorA.x);
    int Q  = int(uParams.CountsVectorA.y);
    int NC = int(uParams.CountsVectorA.z);
    int ND = int(uParams.CountsVectorA.w);
    int NS = int(uParams.CountsVectorB.x);
    int n0 = F * Q, n1 = n0 + NC, n2 = n1 + ND, n3 = n2 + NS;

    if (pid < n0)
    {
        int f = pid / Q;
        int j = pid - f * Q;
        uint uf = uint(f);
        int bundle = f / 14;
        uint ub = uint(bundle);
        int NB = (F + 13) / 14;
        float ab   = lerp(-0.86, 0.86, (float(bundle) + RandomUnit(ub, 1u)) / float(NB));
        float lane = RandomUnit(uf, 2u) * 2.0 - 1.0;
        float rs   = RandomUnit(uf, 3u);
        float s0   = lerp(0.12, 1.0, float(j) / float(Q));
        float s1   = lerp(0.12, 1.0, float(j + 1) / float(Q));
        a = AbyssFiberPoint(ab, lane, s0, elapsed);
        b = AbyssFiberPoint(ab, lane, s1, elapsed);
        float se       = lerp(s0, s1, endWeight);
        float strength = pow(RandomUnit(ub, 4u), 1.6);
        float hot      = strength * (0.5 + 0.5 * rs);
        float3 c       = lerp(float3(0.12, 0.34, 1.0), float3(0.82, 0.93, 1.0), smoothstep(0.15, 0.85, hot) * smoothstep(1.0, 0.45, se));
        float drift    = 0.65 + 0.35 * SimplexNoise3D(float3(se * 3.0, ab * 5.0 + lane, elapsed * 0.04));
        float lum      = (0.1 + 0.85 * hot) * drift * smoothstep(1.0, 0.88, se) * smoothstep(0.12, 0.4, se) * (0.45 + 0.75 * smoothstep(0.9, 0.3, se));
        col = c * lum;
        wid = 0.0035 + 0.005 * rs;
        return;
    }
    if (pid < n1)
    {
        int k     = pid - n0;
        int halfN = NC / 2;
        bool twin = k >= halfN;
        int kk    = twin ? k - halfN : k;
        float a0  = lerp(-0.95, 0.95, float(kk) / float(halfN));
        float a1  = lerp(-0.95, 0.95, float(kk + 1) / float(halfN));
        float off = twin ? 0.035 + 0.012 * SimplexNoise3D(float3(a0 * 7.0, elapsed * 0.04, 7.0)) : 0.0;
        a = AbyssRimPoint(a0, off, elapsed);
        b = AbyssRimPoint(a1, off, elapsed);
        float ae    = lerp(a0, a1, endWeight);
        float flick = 0.8 + 0.2 * SimplexNoise3D(float3(ae * 14.0, elapsed * 0.12, 2.0));
        col = (twin ? float3(0.25, 0.75, 1.0) * 0.4 : float3(0.9, 0.97, 1.0) * 1.4) * flick;
        wid = twin ? 0.006 : 0.008;
        return;
    }
    if (pid < n2)
    {
        int k = pid - n1;
        uint uk = uint(k);
        float a0 = lerp(-0.95, 0.95, RandomUnit(uk, 1u));
        bool outside = RandomUnit(uk, 2u) < 0.45;
        float off = outside ? 0.012 + 0.13 * pow(RandomUnit(uk, 3u), 1.5) : -(0.012 + 0.6 * pow(RandomUnit(uk, 3u), 1.8));
        a = AbyssRimPoint(a0, off, elapsed) + float3(0.0, 0.0, (RandomUnit(uk, 5u) - 0.5) * 0.15);
        b = a;
        float lace = AbyssLaceNoise(a, elapsed);
        float keep = outside ? 0.35 + 0.65 * smoothstep(0.55, 0.12, lace) : smoothstep(0.32, 0.08, lace);
        float3 c = outside
            ? lerp(float3(0.2, 0.78, 1.0), float3(0.12, 0.35, 1.0), RandomUnit(uk, 4u))
            : lerp(float3(0.42, 0.36, 1.0), float3(0.8, 0.88, 1.0), pow(RandomUnit(uk, 4u), 3.0));
        float tw   = 0.75 + 0.25 * sin(elapsed * (0.6 + RandomUnit(uk, 6u)) + RandomUnit(uk, 7u) * 40.0);
        float fade = outside ? 1.0 : smoothstep(-0.62, -0.1, off);
        col = c * (outside ? 0.38 : 0.3) * keep * tw * fade * (0.5 + 1.5 * pow(RandomUnit(uk, 8u), 3.0));
        wid = 0.008 + 0.012 * pow(RandomUnit(uk, 9u), 2.0);
        return;
    }
    if (pid < n3)
    {
        int k = pid - n2;
        uint uk = uint(k);
        if (RandomUnit(uk, 1u) < 0.7)
        {
            int f = int(RandomUnit(uk, 2u) * uParams.CountsVectorA.x);
            uint uf = uint(f);
            int bundle = f / 14;
            uint ub = uint(bundle);
            int NB = (F + 13) / 14;
            float ab   = lerp(-0.86, 0.86, (float(bundle) + RandomUnit(ub, 1u)) / float(NB));
            float lane = RandomUnit(uf, 2u) * 2.0 - 1.0;
            float sp   = 0.012 + 0.02 * RandomUnit(uk, 3u);
            float sA   = frac(RandomUnit(uk, 4u) + elapsed * sp);
            float sB   = sA - 0.006;
            float s0   = lerp(0.15, 1.0, sA);
            float s1   = lerp(0.15, 1.0, max(sB, 0.0));
            a = AbyssFiberPoint(ab, lane, s0, elapsed);
            b = AbyssFiberPoint(ab, lane, s1, elapsed);
            float env = sin(kPi * sA);
            col = lerp(float3(0.6, 0.85, 1.0), float3(1.0, 1.0, 1.0), RandomUnit(uk, 5u)) * env * (1.0 - 0.65 * endWeight) * 0.55;
            wid = 0.006 + 0.004 * RandomUnit(uk, 6u);
        }
        else
        {
            float a0  = lerp(-0.8, 0.8, RandomUnit(uk, 2u));
            float rho = uParams.SceneAnchorVector.z * (1.0 - 0.5 * pow(RandomUnit(uk, 3u), 1.8)) - 0.06;
            a = float3(uParams.SceneAnchorVector.x + rho * cos(a0), uParams.SceneAnchorVector.y + rho * sin(a0), (RandomUnit(uk, 4u) - 0.5) * 0.4);
            b = a;
            float tw = 0.3 + 0.7 * pow(max(0.0, 0.5 + 0.5 * sin(elapsed * (0.7 + 1.2 * RandomUnit(uk, 5u)) + RandomUnit(uk, 6u) * 50.0)), 3.0);
            col = lerp(float3(1.0, 0.85, 0.62), float3(0.85, 0.9, 1.0), RandomUnit(uk, 7u)) * tw * 0.6;
            wid = 0.006 + 0.006 * RandomUnit(uk, 8u);
        }
        return;
    }
    col = float3(0.0, 0.0, 0.0);
    a   = float3(0.0, 0.0, 0.0);
    b   = float3(0.0, 0.0, 0.0);
    wid = 0.0;
}

//------------------------------------------------------------------------------------------------------------------------
//                                  SCENE 2: RADIANT BLOSSOM (BOTANICAL PULSE)
//------------------------------------------------------------------------------------------------------------------------

float BlossomPulseAt(float r, float elapsed)
{
    static const float kPulsePeriod = 4.5;
    float p  = frac(elapsed / kPulsePeriod);
    float rp = p * 4.6 - 0.2;
    return GaussianPulse(r - rp, 0.22) * (1.0 - 0.55 * p)
         + 0.45 * GaussianPulse(r - (rp - 0.55), 0.3) * (1.0 - p);
}

float BlossomClosing(float fk, float elapsed)
{
    return 0.5 - 0.5 * cos(elapsed * 0.21 - fk * 0.32);
}

float3 BlossomPetalPoint(int k, float u, float v, float elapsed)
{
    float fk = float(k);
    float NP = uParams.CountsVectorA.x;
    float cl = BlossomClosing(fk, elapsed) * 0.75;
    float phi = fk * kTau / NP + 0.12 * sin(fk * 2.3) + elapsed * 0.018 + 0.07 * sin(elapsed * 0.45 + fk * 1.3);
    float L = (2.75 + 0.3 * sin(fk * 1.7)) * (1.0 - 0.1 * cl);
    float w = 1.12 * pow(max(0.0, sin(kPi * clamp(u * 0.9 + 0.1, 0.0, 1.0))), 0.65) * (1.0 - 0.22 * u) * (1.0 - 0.18 * cl);
    float breathe = 0.05 * sin(elapsed * 0.55 + fk * 1.1);
    float x = 0.6 + u * L * (1.0 - 0.28 * cl);
    float flutter = (0.05 * sin(elapsed * 0.9 + u * 5.0 + fk * 2.0) + 0.035 * sin(elapsed * 1.7 + u * 9.0 - fk)) * u * u;
    float y = 0.95 * u - 0.6 * u * u + cl * 1.35 * u * u + (0.42 + breathe + 0.25 * cl) * v * v * u + flutter;
    float z = v * w + 0.08 * u * u * sin(fk * 3.1) + 0.05 * u * sin(elapsed * 0.6 + fk * 2.2 + v * 2.0);
    float c = cos(phi), s = sin(phi);
    return float3(c * x - s * z, y, s * x + c * z);
}

float3 BlossomRingPoint(float th, float r, float tilt, float elapsed)
{
    return float3(r * cos(th), 0.07 + tilt * sin(th * 2.0 + elapsed * 0.3), r * sin(th));
}

float3 BlossomStrandBezier(float t, float elapsed)
{
    float3 p0 = float3(0.72, 0.1, 0.1), p1 = float3(1.8, 0.2, 0.9), p2 = float3(3.0, 0.9, -0.2), p3 = float3(5.5, 2.6, -1.4);
    return CubicBezier3(p0, p1, p2, p3, t) + float3(0.0, 0.06 * sin(t * 9.0 + elapsed * 0.7), 0.0);
}

void EvaluateBlossomSegment(int pid, float elapsed, float endWeight, out float3 a, out float3 b, out float3 col, out float wid)
{
    int NP = int(uParams.CountsVectorA.x);
    int FP = int(uParams.CountsVectorA.y);
    int SP = int(uParams.CountsVectorA.z);
    int ND = int(uParams.CountsVectorA.w);
    int NR = int(uParams.CountsVectorB.x);
    int NU = int(uParams.CountsVectorB.y);
    int NG = int(uParams.CountsVectorB.z);
    int NH = int(uParams.CountsVectorB.w);

    int n0 = NP * FP * SP, n1 = n0 + ND, n2 = n1 + NR, n3 = n2 + 400, n4 = n3 + NU;
    int NTL = NG * NP * 2 * 10, n5 = n4 + NTL, n6 = n5 + NH;

    float3 green = float3(0.22, 1.0, 0.45), cyan = float3(0.15, 0.85, 1.0), blue = float3(0.12, 0.32, 1.0);
    int PK = -1, PM = 0;
    float4 PUV = float4(0.0, 0.0, 0.0, 0.0);
    float PX = 0.0;

    a = float3(0.0, 0.0, 0.0);
    b = float3(0.0, 0.0, 0.0);
    col = float3(0.0, 0.0, 0.0);
    wid = 0.0;

    if (pid < n0)
    {
        int perP = FP * SP;
        int k = pid / perP;
        int rem = pid - k * perP;
        int f = rem / SP;
        int j = rem - f * SP;
        uint uf = uint(k * 1000 + f);
        float rs = RandomUnit(uf, 1u);
        float v  = ((float(f) + RandomUnit(uf, 2u)) / float(FP) * 2.0 - 1.0) * 0.985;
        float u0 = float(j) / float(SP);
        float u1 = float(j + 1) / float(SP);
        PK = k; PUV = float4(u0, v, u1, v);
        float ue = lerp(u0, u1, endWeight);
        float av = abs(v);
        float3 c = lerp(green, cyan, smoothstep(0.55, 1.0, av));
        c = lerp(c, blue, smoothstep(0.5, 1.0, ue) * 0.75);
        float glow    = 0.16 + 0.85 * exp(-ue * 2.6);
        float pr      = BlossomPulseAt(0.6 + ue * 2.75, elapsed) * (0.6 + 0.4 * rs);
        float vein    = 0.7 + 0.3 * rs;
        float rim     = 2.0 * pow(av, 10.0);
        float shimmer = 0.7 + 0.3 * SimplexNoise3D(float3(ue * 7.0 - elapsed * 0.25, v * 9.0, float(k) * 3.7));
        col = (c * (glow * vein * shimmer + rim * (0.4 + 0.6 * smoothstep(0.0, 0.3, ue)))
            + lerp(float3(0.45, 1.0, 0.75), float3(0.6, 0.95, 1.0), av) * pr * 1.6)
            * smoothstep(1.0, 0.94, ue) * 0.3 * (0.15 + 0.85 * smoothstep(0.0, 0.18, ue));
        wid = 0.0045 + 0.004 * rs;
    }
    else if (pid < n1)
    {
        int i = pid - n0;
        float fi = float(i) + 0.5;
        float rr = sqrt(fi / float(ND));
        float th = fi * 2.399963 + elapsed * 0.01;
        float Rd = 0.62;
        a = float3(rr * Rd * cos(th), 0.34 * sqrt(max(1.0 - rr * rr, 0.0)) + 0.03, rr * Rd * sin(th));
        b = a;
        float3 n = normalize(float3(a.x, (a.y - 0.03) * 3.4, a.z));
        float light = 0.35 + 0.65 * max(dot(n, normalize(float3(-0.3, 0.9, 0.4))), 0.0);
        float pulse = 0.8 + 0.2 * sin(rr * 26.0 - elapsed * 1.2) + 2.2 * BlossomPulseAt(rr * Rd, elapsed);
        col = lerp(float3(0.1, 0.45, 0.7), float3(0.3, 1.0, 0.75), smoothstep(0.85, 0.2, rr)) * light * pulse * 0.9;
        wid = 0.016;
        return;
    }
    else if (pid < n2)
    {
        int i = pid - n1;
        int halfN = NR / 2;
        bool second = i >= halfN;
        int ii = second ? i - halfN : i;
        float rad = second ? 0.74 : 0.69, spin = second ? -0.08 : 0.11, tilt = second ? 0.025 : 0.018;
        int nodes = 56, lineSegs = halfN - nodes;
        if (ii < lineSegs)
        {
            float t0 = float(ii) / float(lineSegs) * kTau + elapsed * spin;
            float t1 = float(ii + 1) / float(lineSegs) * kTau + elapsed * spin;
            a = BlossomRingPoint(t0, rad, tilt, elapsed);
            b = BlossomRingPoint(t1, rad, tilt, elapsed);
            col = float3(0.6, 1.0, 0.9) * (0.55 + 1.5 * BlossomPulseAt(rad, elapsed));
            wid = 0.004;
        }
        else
        {
            float t0 = float(ii - lineSegs) / float(nodes) * kTau + elapsed * spin;
            a = BlossomRingPoint(t0, rad, tilt, elapsed);
            b = a;
            col = float3(0.85, 1.0, 0.95) * (0.9 + 0.5 * sin(elapsed * 2.0 + t0 * 5.0) + 2.0 * BlossomPulseAt(rad, elapsed));
            wid = 0.022;
        }
        return;
    }
    else if (pid < n3)
    {
        int i = pid - n2;
        float t0 = float(i) / 400.0, t1 = float(i + 1) / 400.0;
        a = BlossomStrandBezier(t0, elapsed);
        b = BlossomStrandBezier(t1, elapsed);
        float te = lerp(t0, t1, endWeight);
        float pulse = GaussianPulse(frac(te * 1.5 - elapsed * 0.12) - 0.5, 0.03) * 3.0;
        col = float3(0.55, 1.0, 0.95) * (0.5 + pulse) * smoothstep(0.0, 0.04, te);
        wid = 0.006;
        return;
    }
    else if (pid < n4)
    {
        int i = pid - n3;
        uint ui = uint(i);
        if (RandomUnit(ui, 1u) < 0.45)
        {
            int k = int(RandomUnit(ui, 2u) * float(NP));
            float u = pow(RandomUnit(ui, 3u), 0.8), v = RandomUnit(ui, 4u) * 2.0 - 1.0;
            PK = k; PUV = float4(u, v, u, v); PM = 1; PX = 0.02 + 0.05 * RandomUnit(ui, 5u);
            float tw = 0.4 + 0.6 * pow(max(0.0, 0.5 + 0.5 * sin(elapsed * (1.0 + 2.0 * RandomUnit(ui, 6u)) + RandomUnit(ui, 7u) * 40.0)), 4.0);
            col = lerp(green, float3(0.6, 1.0, 0.7), RandomUnit(ui, 8u)) * (tw + 2.5 * BlossomPulseAt(0.6 + u * 2.75, elapsed)) * 0.55;
            wid = 0.008 + 0.008 * RandomUnit(ui, 9u);
        }
        else
        {
            float3 stemAnchor = (RandomVector3(ui, 10u) - 0.5) * float3(9.0, 4.5, 9.0) + float3(0.0, 1.0, 0.0);
            float sp = 0.03 + 0.05 * RandomUnit(ui, 13u);
            stemAnchor.y = stemAnchor.y + elapsed * sp + 2.25;
            stemAnchor.y = stemAnchor.y - 4.5 * floor(stemAnchor.y / 4.5) - 1.25;
            stemAnchor += 0.25 * float3(
                SimplexNoise3D(stemAnchor * 0.4 + elapsed * 0.05),
                SimplexNoise3D(stemAnchor * 0.4 + 7.0 + elapsed * 0.05),
                SimplexNoise3D(stemAnchor * 0.4 + 13.0));
            a = stemAnchor; b = stemAnchor;
            col = lerp(green, cyan, RandomUnit(ui, 14u)) * (0.25 + 0.9 * pow(RandomUnit(ui, 15u), 4.0)) * 0.55;
            wid = 0.01 + 0.02 * RandomUnit(ui, 16u);
            return;
        }
    }
    else if (pid < n5)
    {
        ParticleTrailSample T = EvaluateTrailAt(pid - n4, 2, 10, 0.075, 0.16, elapsed, endWeight);
        int k = T.PathIndex / NG, lane = T.PathIndex - k * NG;
        float v = ((float(lane) + RandomUnit(uint(T.PathIndex), 9u)) / float(NG) * 2.0 - 1.0) * 0.97;
        PK = k; PUV = float4(T.StartS, v, T.EndS, v);
        float se = lerp(T.StartS, T.EndS, endWeight);
        float3 c = lerp(lerp(float3(0.5, 1.0, 0.65), cyan, smoothstep(0.5, 1.0, abs(v))), float3(0.85, 1.0, 0.95), pow(T.Brightness, 3.0));
        col = c * T.Brightness * (0.9 + 1.2 * BlossomPulseAt(0.6 + se * 2.75, elapsed)) * 0.9;
        wid = 0.007;
    }
    else if (pid < n6)
    {
        int i = pid - n5;
        uint ui = uint(i);
        int k = int(RandomUnit(ui, 1u) * float(NP));
        float u = lerp(0.45, 1.0, sqrt(RandomUnit(ui, 2u)));
        float v = RandomUnit(ui, 3u) < 0.5 ? -1.0 : 1.0;
        if (u > 0.92) v *= RandomUnit(ui, 4u);
        float age = frac(RandomUnit(ui, 5u) + elapsed * (0.05 + 0.06 * RandomUnit(ui, 6u)));
        PK = k; PUV = float4(u, v, u, v); PM = 2; PX = age;
        col = lerp(float3(0.6, 1.0, 0.8), green, age) * pow(1.0 - age, 2.0) * smoothstep(0.0, 0.04, age) * (1.0 - 0.6 * endWeight) * 0.8;
        wid = 0.007;
    }

    if (PK < 0) return;
    a = BlossomPetalPoint(PK, PUV.x, PUV.y, elapsed);
    if (PM == 1)
    {
        a.y += PX;
        b = a;
    }
    else if (PM == 2)
    {
        float3 E = a;
        float3 curl = float3(
            SimplexNoise3D(E * 1.2 + 3.0 + elapsed * 0.04),
            SimplexNoise3D(E * 1.2 + 11.0 + elapsed * 0.04),
            SimplexNoise3D(E * 1.2 + 19.0));
        float3 drift = curl * 0.55 + float3(0.0, 0.6, 0.0);
        a = E + drift * PX;
        b = E + drift * max(PX - 0.035, 0.0);
    }
    else
    {
        b = BlossomPetalPoint(PK, PUV.z, PUV.w, elapsed);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                              SCENE 3: SILK
//------------------------------------------------------------------------------------------------------------------------

float3 SilkRibbonCrossSection(float u, float v, float elapsed, out float3 nn)
{
    float x  = (u - 0.5) * 8.4;
    float tw = 1.35 * sin(0.55 * x + 0.32 * elapsed) + 0.75 * sin(1.2 * x - 0.24 * elapsed + 1.0);
    float W  = 0.62 + 0.24 * sin(0.8 * x + 0.2 * elapsed + 2.0);
    float3 c = float3(x, 0.38 * sin(0.72 * x + 0.42 * elapsed) + 0.12 * sin(1.9 * x - 0.3 * elapsed), 0.5 * sin(0.48 * x - 0.28 * elapsed));
    float3 bn = float3(0.0, cos(tw), sin(tw));
    nn        = float3(0.0, -sin(tw), cos(tw));
    float fold = 0.15 * sin(v * 3.3 + x * 1.7 - elapsed * 0.55) + 0.24 * SimplexNoise3D(float3(x * 0.65, v * 1.25, elapsed * 0.11));
    return c + bn * (v * W) + nn * fold * (0.35 + 0.65 * abs(v));
}

float3 SilkRibbonPoint(float u, float v, float elapsed) { float3 n; return SilkRibbonCrossSection(u, v, elapsed, n); }

float3 SilkThinFilmSheen(float3 p, float3 N, float u, float v, float elapsed, out float lum)
{
    float3 V = normalize(uParams.CameraOriginFocus.xyz - p);
    float nv = dot(N, V);
    if (nv < 0.0) { N = -N; nv = -nv; }
    float f = 1.0 - nv;
    float3 L = normalize(float3(-0.45, 0.8, 0.45));
    float diff = max(dot(N, L), 0.0);
    float spec = pow(max(dot(reflect(-L, N), V), 0.0), 22.0);
    float x = (u - 0.5) * 8.4;
    float h = f * 0.95 + 0.22 * SimplexNoise3D(float3(x * 0.3, v * 0.9, elapsed * 0.05)) + 0.12 * v;
    float3 c = lerp(float3(1.0, 0.52, 0.16), float3(1.0, 0.36, 0.55), smoothstep(0.12, 0.42, h));
    c = lerp(c, float3(0.32, 0.42, 1.0), smoothstep(0.42, 0.75, h));
    c = lerp(c, float3(0.55, 0.85, 1.0), smoothstep(0.78, 1.1, h));
    lum = 0.06 + 0.55 * diff + 0.9 * spec + 0.7 * pow(f, 3.0);
    return c;
}

void EvaluateSilkSegment(int pid, float elapsed, float endWeight, out float3 a, out float3 b, out float3 col, out float wid)
{
    int VL = int(uParams.CountsVectorA.x), SL = int(uParams.CountsVectorA.y), ND = int(uParams.CountsVectorA.z);
    if (pid < VL * SL)
    {
        int l = pid / SL, j = pid - l * SL;
        uint ul = uint(l);
        float rs = RandomUnit(ul, 1u);
        float v  = ((float(l) + RandomUnit(ul, 2u)) / float(VL)) * 2.0 - 1.0;
        float u0 = float(j) / float(SL), u1 = float(j + 1) / float(SL);
        float3 nn;
        a = SilkRibbonCrossSection(u0, v, elapsed, nn);
        b = SilkRibbonPoint(u1, v, elapsed);
        float ue  = lerp(u0, u1, endWeight);
        float3 pe = endWeight > 0.5 ? b : a;
        float e   = 0.003;
        float3 N  = normalize(cross(SilkRibbonPoint(ue + e, v, elapsed) - SilkRibbonPoint(ue - e, v, elapsed),
                                    SilkRibbonPoint(ue, v + e, elapsed) - SilkRibbonPoint(ue, v - e, elapsed)));
        float lum;
        float3 c = SilkThinFilmSheen(pe, N, ue, v, elapsed, lum);
        float x    = (ue - 0.5) * 8.4;
        float soft = 0.78 + 0.22 * SimplexNoise3D(float3(x * 0.35, v * 1.4, elapsed * 0.05));
        float edge = smoothstep(1.0, 0.86, abs(v));
        float ends = smoothstep(0.0, 0.1, ue) * smoothstep(1.0, 0.9, ue);
        col = c * lum * soft * (0.85 + 0.15 * rs) * (0.35 + 0.65 * edge) * ends * 0.5;
        wid = 0.0032 + 0.0018 * rs;
        return;
    }
    int i = pid - VL * SL;
    uint ui = uint(i);
    if (i < ND)
    {
        float u = RandomUnit(ui, 1u);
        bool shed = RandomUnit(ui, 2u) < 0.6;
        float v = shed ? ((RandomUnit(ui, 3u) < 0.5 ? -1.0 : 1.0) * (0.96 + 0.04 * RandomUnit(ui, 4u))) : (RandomUnit(ui, 4u) * 2.0 - 1.0);
        float3 nn;
        float3 p = SilkRibbonCrossSection(u, v, elapsed, nn);
        float e  = 0.004;
        float3 N = normalize(cross(SilkRibbonPoint(u + e, v, elapsed) - p, SilkRibbonPoint(u, v + e, elapsed) - p));
        float lum;
        float3 c = SilkThinFilmSheen(p, N, u, v, elapsed, lum);
        float age = frac(RandomUnit(ui, 5u) + elapsed * 0.07 * (0.5 + RandomUnit(ui, 6u)));
        if (shed)
        {
            float3 drift = float3(
                SimplexNoise3D(p * 0.8 + 3.0 + elapsed * 0.04),
                SimplexNoise3D(p * 0.8 + 11.0 + elapsed * 0.04),
                SimplexNoise3D(p * 0.8 + 19.0)) * 0.9;
            float sv = v >= 0.0 ? 1.0 : -1.0;
            p += (drift + float3(-0.25, 0.15, 0.0) + N * sv * 0.3) * age;
        }
        else
        {
            p += N * 0.03 * (RandomUnit(ui, 7u) - 0.5);
            age = 0.3;
        }
        a = p; b = p;
        float tw = 0.5 + 0.5 * sin(elapsed * 3.0 + RandomUnit(ui, 8u) * 40.0);
        col = c * (0.25 + lum) * (1.0 - age) * (0.4 + 0.6 * tw) * (shed ? 0.7 : 0.45) * smoothstep(0.0, 0.1, u) * smoothstep(1.0, 0.9, u);
        wid = 0.007 + 0.01 * pow(RandomUnit(ui, 9u), 2.0);
        return;
    }
    col = float3(0.0, 0.0, 0.0);
    a   = float3(0.0, 0.0, 0.0);
    b   = float3(0.0, 0.0, 0.0);
    wid = 0.0;
}

//------------------------------------------------------------------------------------------------------------------------
//                                      SCENES 4..7: SHARED BOTANICAL BUILDER
//------------------------------------------------------------------------------------------------------------------------

float2 PetalRimUv(float t, float inset)
{
    float2 q = t < 0.35 ? float2(t / 0.35, -1.0)
             : t < 0.65 ? float2(1.0, (t - 0.35) / 0.3 * 2.0 - 1.0)
             :            float2(1.0 - (t - 0.65) / 0.35, 1.0);
    return q * inset;
}

// --- Rose species (scene 4) ---
float3 RoseCenter(int r) { return r == 0 ? float3(-0.35, 0.25, 0.0) : r == 1 ? float3(2.4, -0.45, -1.3) : float3(-2.8, -0.6, -1.0); }
float  RoseScale(int r)  { return r == 0 ? 1.0 : r == 1 ? 0.68 : 0.5; }
float  RoseOpen(int r)   { return r == 0 ? 1.0 : r == 1 ? 0.8 : 0.34; }
float3 RoseTransform(int r, float3 p, float elapsed)
{
    float fr = float(r);
    float bq = 0.85 + 0.07 * sin(elapsed * 0.2 + fr * 2.0);
    float g  = 0.1 * sin(elapsed * 0.15 + fr * 1.7) + (r == 1 ? -0.25 : r == 2 ? 0.3 : 0.0);
    return RoseCenter(r) + RotateAxisZ(RotateAxisX(p * RoseScale(r), bq), g);
}
float3 RosePetalPoint(int r, int i, float u, float v, float elapsed)
{
    float ti = (float(i) + 0.5) / 30.0, fr = float(r);
    float op = RoseOpen(r) * (0.86 + 0.14 * sin(elapsed * 0.17 - ti * 2.5 + fr * 1.7));
    float phi = float(i) * 2.39996 + fr * 1.3 + elapsed * 0.02 * (r == 1 ? -1.0 : 1.0);
    u *= 1.0 - 0.2 * v * v;
    float L    = 0.42 + 0.7 * pow(ti, 0.8);
    float th   = lerp(0.05, 0.98, pow(ti, 1.6) * op);
    float curl = smoothstep(0.25, 1.0, ti) * op;
    float am   = th + curl * u * u * 0.62;
    float Ah   = lerp(1.55, 0.78, pow(ti, 0.8)) * (0.42 + 0.58 * smoothstep(0.0, 0.65, u));
    float ruff = (0.02 * sin(v * 7.0 + u * 5.0 + elapsed * 0.5 + float(i)) + 0.01 * sin(v * 15.0 - elapsed * 0.7)) * u * (0.3 + ti);
    float rho  = 0.012 + 0.11 * ti * op + sin(am) * u * L + curl * 0.12 * v * v * u * u + ruff;
    float y    = cos(am) * u * L - curl * 0.05 * v * v * u * u;
    float ang  = phi + v * Ah;
    return RoseTransform(r, float3(cos(ang) * rho, y, sin(ang) * rho), elapsed);
}
float3 RosePetalColour(int r, int i, float u, float rim)
{
    float ti = (float(i) + 0.5) / 30.0;
    float3 deep = r == 2 ? float3(0.55, 0.08, 0.6) : float3(0.85, 0.06, 0.32), pink = float3(1.0, 0.36, 0.58), pale = float3(1.0, 0.78, 0.86);
    return lerp(lerp(deep, pink, smoothstep(0.0, 0.8, u)), pale, rim) * (1.0 + 0.35 * (1.0 - ti));
}
float3 RoseStemPoint(int r, float s, float elapsed)
{
    float fr = float(r);
    float3 top = RoseTransform(r, float3(0.0, -0.05, 0.0), elapsed), p2 = RoseTransform(r, float3(0.12 * sin(fr * 2.0 + 1.0), -1.5, 0.0), elapsed);
    float3 p1  = float3(top.x + (r == 1 ? -0.6 : 0.5), -3.0, top.z + 0.4), p0 = float3(top.x + (r == 2 ? 0.5 : 0.2), -4.9, top.z + 0.7);
    return CubicBezier3(p0, p1, p2, top, s) + float3(0.08 * sin(elapsed * 0.3 + s * 3.0 + fr), 0.0, 0.05 * cos(elapsed * 0.25 + s * 2.0)) * s;
}
float  RoseStemRadius(int r, float s) { return 0.058 * RoseScale(r) * (1.0 - 0.35 * s); }
float3 RoseLeafPoint(int lf, float u, float v, float elapsed)
{
    int r = lf / 2, l = lf - r * 2;
    float sc = RoseScale(r), side = (l == 0 ? 1.0 : -1.0) * (r == 1 ? -1.0 : 1.0), sl = l == 0 ? 0.48 : 0.66;
    float3 stemAnchor = RoseStemPoint(r, sl, elapsed), Y = float3(0.0, 1.0, 0.0);
    float3 dir = normalize(float3(side, 0.5 + 0.08 * sin(elapsed * 0.4 + float(r + l)), 0.35));
    float3 perp = normalize(cross(dir, Y)), up = normalize(cross(perp, dir));
    float Ll = 0.8 * sc, w = 0.3 * sc * pow(max(0.0, sin(kPi * u)), 0.8) * (1.0 - 0.3 * u);
    float flutter = 0.04 * sin(elapsed * 0.9 + u * 4.0 + float(l) * 2.0) * u;
    return stemAnchor + dir * (u * Ll) + perp * (v * w) + up * (abs(v) * w * 0.4 + flutter) - Y * (0.3 * u * u * Ll);
}

// --- Tulip species (scene 5) ---
float3 TulipCenter(int f) { float fr = float(f); return float3(-3.3 + 1.65 * fr, -0.25 + 0.3 * sin(fr * 2.3 + 0.5), f == 2 ? 0.3 : -0.5 * abs(sin(fr * 1.7))); }
float  TulipScale(int f)  { return 0.8 + 0.13 * sin(float(f) * 3.1); }
float3 TulipTransform(int f, float3 p, float elapsed)
{
    float fr = float(f);
    float bq = 0.3 + 0.05 * sin(elapsed * 0.3 + fr), g = -0.07 * (fr - 2.0) + 0.07 * sin(elapsed * 0.35 + fr * 1.3);
    return TulipCenter(f) + RotateAxisZ(RotateAxisX(p * TulipScale(f), bq), g);
}
float3 TulipPetalPoint(int f, int i, float u, float v, float elapsed)
{
    float fr = float(f), w = i < 3 ? 0.0 : 1.0; int k = i < 3 ? i : i - 3;
    float op = 0.12 + 0.12 * sin(elapsed * 0.16 + fr * 1.9);
    float phi = float(k) * kTau / 3.0 + w * kPi / 3.0 + fr * 0.9;
    float uu  = u * (1.0 - 0.3 * pow(abs(v), 1.6));
    float L   = 1.0 - 0.06 * w;
    float rho = L * ((0.04 + 0.36 * pow(max(0.0, sin(kPi * (0.06 + 0.74 * uu))), 0.9)) * (1.0 - 0.1 * w) + op * uu * uu * uu * 0.55);
    rho += 0.012 * sin(v * 6.0 + elapsed * 0.6 + float(i)) * uu;
    float Ah  = kPi / 3.0 * (1.12 - 0.12 * w) * (0.45 + 0.55 * smoothstep(0.0, 0.3, uu));
    float ang = phi + v * Ah;
    return TulipTransform(f, float3(cos(ang) * rho, uu * L - 0.05, sin(ang) * rho), elapsed);
}
float3 TulipTint(int f) { return f == 0 ? float3(1.0, 0.1, 0.16) : f == 1 ? float3(1.0, 0.42, 0.06) : f == 2 ? float3(1.0, 0.18, 0.52) : f == 3 ? float3(1.0, 0.75, 0.12) : float3(0.72, 0.25, 1.0); }
float3 TulipPetalColour(int f, int i, float u, float rim)
{
    float3 c = lerp(float3(1.0, 0.85, 0.3), TulipTint(f), smoothstep(0.0, 0.25, u));
    return lerp(c, lerp(c, float3(1.0, 0.95, 0.9), 0.5), rim) * (i < 3 ? 1.0 : 0.8);
}
float3 TulipStamenPoint(int f, int j, float s, float elapsed) { float a = float(j) * kTau / 6.0; return TulipTransform(f, float3(cos(a) * 0.08 * s, 0.4 * s, sin(a) * 0.08 * s), elapsed); }
float3 TulipStemPoint(int k, float s, float elapsed)
{
    float fr = float(k);
    float3 top = TulipTransform(k, float3(0.0, -0.05, 0.0), elapsed), p2 = TulipTransform(k, float3(0.0, -1.3, 0.0), elapsed);
    float3 p1  = float3(top.x * 0.92 + 0.2 * sin(fr * 2.0), -3.0, top.z + 0.2), p0 = float3(top.x * 0.85, -5.0, top.z + 0.3);
    return CubicBezier3(p0, p1, p2, top, s);
}
float  TulipStemRadius(int k, float s) { return 0.036 * TulipScale(k) * (1.0 - 0.3 * s); }
float3 TulipLeafPoint(int l, float u, float v, float elapsed)
{
    int f = l / 2, ll = l - f * 2;
    float side = ll == 0 ? 1.0 : -1.0, sc = TulipScale(f);
    float3 stemAnchor = TulipStemPoint(f, 0.28 + 0.1 * float(ll), elapsed);
    float3 dir = normalize(float3(side * 0.42, 1.0, 0.3)), perp = normalize(cross(dir, float3(0.0, 0.0, 1.0))), up = normalize(cross(perp, dir));
    float Ll = 2.3 * sc, w = 0.26 * sc * pow(max(0.0, sin(kPi * u)), 0.7) * (1.0 - 0.3 * u);
    float flutter = 0.05 * sin(elapsed * 0.7 + u * 3.0 + float(l) * 1.7) * u;
    return stemAnchor + dir * (u * Ll) + perp * (v * w) + up * (abs(v) * w * 0.5 + flutter) + float3(side * 0.35, -0.5, 0.0) * (u * u * Ll * 0.6);
}

// --- Stargazer Lily species (scene 6) ---
float3 LilyCenter(int r) { return r == 0 ? float3(-0.5, 0.15, 0.0) : r == 1 ? float3(2.5, -0.35, -1.2) : float3(-3.0, -0.4, -1.1); }
float  LilyScale(int r)  { return r == 0 ? 1.0 : r == 1 ? 0.74 : 0.6; }
float  LilyOpen(int r)   { return r == 0 ? 1.0 : r == 1 ? 0.85 : 0.22; }
float3 LilyTransform(int r, float3 p, float elapsed)
{
    float fr = float(r);
    float bq = 0.8 + 0.07 * sin(elapsed * 0.2 + fr * 2.0), g = 0.08 * sin(elapsed * 0.15 + fr * 1.7) + (r == 1 ? -0.3 : r == 2 ? 0.3 : 0.0);
    return LilyCenter(r) + RotateAxisZ(RotateAxisX(p * LilyScale(r), bq), g);
}
float LilyAngleMarch(int f, int i, float u, float elapsed)
{
    float op = LilyOpen(f) * (0.88 + 0.12 * sin(elapsed * 0.18 + float(f) * 1.3 + float(i) * 0.4));
    return lerp(0.1, 0.4 + 1.9 * smoothstep(0.15, 1.0, u), op);
}
float3 LilyPetalPoint(int f, int i, float u, float v, float elapsed)
{
    float w = float(i - (i / 2) * 2), L = 1.25 - 0.08 * w, phi = float(i) * kTau / 6.0 + float(f) * 0.7;
    float2 q = float2(0.03, 0.0);
    float du = u / 7.0;
    for (int k = 0; k < 7; ++k)
    {
        float am = LilyAngleMarch(f, i, (float(k) + 0.5) * du, elapsed);
        q += float2(sin(am), cos(am)) * du * L;
    }
    float amE = LilyAngleMarch(f, i, u, elapsed);
    float3 R = float3(cos(phi), 0.0, sin(phi)), Tn = float3(-sin(phi), 0.0, cos(phi)), Y = float3(0.0, 1.0, 0.0);
    float3 Nr = R * cos(amE) - Y * sin(amE);
    float wdt = 0.24 * L * (1.0 - 0.35 * w) * pow(max(0.0, sin(kPi * min(u * 0.96 + 0.04, 1.0))), 0.75) * (1.0 - 0.2 * u);
    float wave = 0.035 * sin(u * 22.0 + elapsed * 0.7 + float(i)) * pow(abs(v), 4.0) * u;
    return LilyTransform(f, R * q.x + Y * q.y + Tn * (v * wdt) + Nr * (0.35 * abs(v) * wdt + wave), elapsed);
}
float3 LilyPetalColour(int f, float u, float rim)
{
    float3 mag = f == 2 ? float3(1.0, 0.55, 0.75) : float3(1.0, 0.1, 0.42), pale = float3(1.0, 0.86, 0.93);
    float3 c = lerp(mag, pale, max(rim, smoothstep(0.7, 1.0, u) * 0.6));
    return lerp(float3(0.6, 1.0, 0.5), c, smoothstep(0.0, 0.18, u));
}
float3 LilyStamenPoint(int f, int j, float s, float elapsed)
{
    float op = lerp(0.35, 1.0, LilyOpen(f)), a = float(j) * kTau / 6.0 + 0.5 + float(f) * 0.7;
    float3 R = float3(cos(a), 0.0, sin(a));
    if (j == 6) return LilyTransform(f, float3(0.05 * s, 1.0 * s * op, 0.03 * sin(s * 3.0)), elapsed);
    return LilyTransform(f, R * (0.03 + 0.42 * s * op) + float3(0.0, (0.95 * s - 0.25 * s * s) * op, 0.0), elapsed);
}
float3 LilyStemPoint(int r, float s, float elapsed)
{
    float fr = float(r);
    float3 top = LilyTransform(r, float3(0.0, -0.05, 0.0), elapsed), p2 = LilyTransform(r, float3(0.1 * sin(fr * 2.0 + 1.0), -1.5, 0.0), elapsed);
    float3 p1  = float3(top.x + (r == 1 ? -0.6 : 0.5), -3.0, top.z + 0.4), p0 = float3(top.x + (r == 2 ? 0.5 : 0.2), -4.9, top.z + 0.7);
    return CubicBezier3(p0, p1, p2, top, s) + float3(0.08 * sin(elapsed * 0.3 + s * 3.0 + fr), 0.0, 0.05 * cos(elapsed * 0.25 + s * 2.0)) * s;
}
float  LilyStemRadius(int r, float s) { return 0.04 * LilyScale(r) * (1.0 - 0.35 * s); }
float3 LilyLeafPoint(int l, float u, float v, float elapsed)
{
    int f = l / 4, k = l - f * 4;
    float sc = LilyScale(f), a = float(k) * 2.2 + float(f);
    float3 stemAnchor = LilyStemPoint(f, 0.3 + 0.13 * float(k), elapsed), Y = float3(0.0, 1.0, 0.0);
    float3 dir = normalize(float3(cos(a) * 0.9, 0.55, sin(a) * 0.5 + 0.35)), perp = normalize(cross(dir, Y)), up = normalize(cross(perp, dir));
    float Ll = 0.8 * sc, w = 0.11 * sc * pow(max(0.0, sin(kPi * u)), 0.8);
    float flutter = 0.03 * sin(elapsed * 0.9 + u * 4.0 + float(l)) * u;
    return stemAnchor + dir * (u * Ll) + perp * (v * w) + up * (abs(v) * w * 0.4 + flutter) - Y * (0.28 * u * u * Ll);
}

// --- Cherry Blossom species (scene 7) ---
float3 CherryMainBranch(float s) { return CubicBezier3(float3(-6.2, -2.6, -0.8), float3(-3.0, -1.0, 0.3), float3(0.2, 0.2, -0.2), float3(4.6, 1.3, -1.0), s); }
float3 CherryStemPoint(int k, float s, float elapsed)
{
    float3 sway = float3(0.0, 0.05 * sin(elapsed * 0.35 + s * 2.0 + float(k)), 0.04 * cos(elapsed * 0.3 + s * 2.5));
    if (k == 0) return CherryMainBranch(s) + sway * s;
    float sk = k == 1 ? 0.38 : k == 2 ? 0.6 : 0.8;
    float3 o = CherryMainBranch(sk) + sway * sk;
    float3 e = k == 1 ? float3(-0.9, 1.9, 0.5) : k == 2 ? float3(1.3, -1.3, 0.7) : float3(1.5, 1.4, 0.5);
    return CubicBezier3(o, o + e * 0.35 + float3(0.0, 0.0, 0.2), o + e * 0.75 + float3(0.15, -0.1, 0.0), o + e, s) + sway * s * 1.5;
}
float  CherryStemRadius(int k, float s) { return k == 0 ? 0.075 * (1.0 - 0.55 * s) + 0.012 : 0.035 * (1.0 - 0.7 * s) + 0.008; }
float3 CherryFlowerCenter(int f, float elapsed)
{
    uint uf = uint(f); int k = f - (f / 4) * 4;
    float s = k == 0 ? 0.22 + 0.76 * RandomUnit(uf, 21u) : 0.3 + 0.7 * RandomUnit(uf, 21u);
    return CherryStemPoint(k, s, elapsed) + (RandomVector3(uf, 22u) - 0.5) * float3(0.32, 0.32, 0.25) + float3(0.0, 0.0, 0.1);
}
float3 CherryFlowerNormal(int f) { return normalize((RandomVector3(uint(f), 25u) - 0.5) * 1.6 + float3(0.0, 0.25, 1.0)); }
float  CherryFlowerScale(int f)  { return 0.27 + 0.11 * RandomUnit(uint(f), 28u); }
float3 CherryPetalPoint(int f, int i, float u, float v, float elapsed)
{
    float3 C = CherryFlowerCenter(f, elapsed), N = CherryFlowerNormal(f), X = normalize(cross(N, float3(0.0, 1.0, 0.0))), Yv = cross(X, N);
    float sc = CherryFlowerScale(f), fr = float(f);
    float uu = u * (1.0 - 0.14 * exp(-v * v * 30.0) - 0.12 * v * v);
    float phi = float(i) * kTau / 5.0 + fr * 1.37 + 0.1 * sin(elapsed * 0.3 + fr);
    float op  = 0.85 + 0.15 * sin(elapsed * 0.25 + fr * 2.1);
    float am  = lerp(0.55, 1.25, op) + 0.25 * uu - 0.07 * sin(elapsed * 1.1 + fr + float(i)) * uu;
    float Ah  = 0.62 * (0.35 + 0.65 * smoothstep(0.0, 0.55, uu));
    float ang = phi + v * Ah, rho = 0.06 + sin(am) * uu, h = cos(am) * uu;
    return C + ((X * cos(ang) + Yv * sin(ang)) * rho + N * h) * sc;
}
float3 CherryPetalColour(int f, float u, float rim)
{
    float3 c = lerp(float3(1.0, 0.22, 0.55), float3(1.0, 0.76, 0.87), smoothstep(0.05, 0.6, u));
    return lerp(c, float3(1.0, 0.92, 0.96), rim * 0.7) * (0.75 + 0.3 * RandomUnit(uint(f), 30u));
}
float3 CherryStamenPoint(int f, int j, float s, float elapsed)
{
    float3 C = CherryFlowerCenter(f, elapsed), N = CherryFlowerNormal(f), X = normalize(cross(N, float3(0.0, 1.0, 0.0))), Yv = cross(X, N);
    float a = float(j) * kTau / 8.0 + float(f);
    return C + (N * cos(0.5) + (X * cos(a) + Yv * sin(a)) * sin(0.5)) * s * 0.6 * CherryFlowerScale(f);
}
float3 CherryLeafPoint(int l, float u, float v, float elapsed)
{
    uint ul = uint(l); int k = 1 + l - (l / 3) * 3;
    float3 stemAnchor = CherryStemPoint(k, 0.5 + 0.45 * RandomUnit(ul, 40u), elapsed), Y = float3(0.0, 1.0, 0.0);
    float3 dir = normalize(RandomVector3(ul, 41u) - 0.5 + float3(0.3, 0.3, 0.6)), perp = normalize(cross(dir, Y)), up = normalize(cross(perp, dir));
    float Ll = 0.5, w = 0.17 * pow(max(0.0, sin(kPi * u)), 0.8);
    return stemAnchor + dir * (u * Ll) + perp * (v * w) + up * (abs(v) * w * 0.4 + 0.03 * sin(elapsed * 1.1 + u * 4.0 + float(l)) * u);
}

// Dispatch helpers for botanical species sp = 0..3 (Rose=0, Tulip=1, Lily=2, Cherry=3)
float3 BotanicalPetalCol(int sp, int f, int i, float u, float rim)
{
    if (sp == 0) return RosePetalColour(f, i, u, rim);
    if (sp == 1) return TulipPetalColour(f, i, u, rim);
    if (sp == 2) return LilyPetalColour(f, u, rim);
    return CherryPetalColour(f, u, rim);
}
float3 BotanicalStamenCol(int sp, int f, float s)
{
    if (sp == 1) return lerp(float3(0.5, 0.35, 1.0), float3(1.0, 0.8, 0.3), s);
    if (sp == 2) return lerp(float3(0.6, 1.0, 0.6), float3(1.0, 0.35, 0.08), smoothstep(0.75, 1.0, s));
    if (sp == 3) return lerp(float3(1.0, 0.45, 0.7), float3(1.0, 0.85, 0.35), s);
    return float3(0.0, 0.0, 0.0);
}
float3 BotanicalStemPoint(int sp, int k, float s, float elapsed)
{
    if (sp == 0) return RoseStemPoint(k, s, elapsed);
    if (sp == 1) return TulipStemPoint(k, s, elapsed);
    if (sp == 2) return LilyStemPoint(k, s, elapsed);
    return CherryStemPoint(k, s, elapsed);
}
float BotanicalStemRadius(int sp, int k, float s)
{
    if (sp == 0) return RoseStemRadius(k, s);
    if (sp == 1) return TulipStemRadius(k, s);
    if (sp == 2) return LilyStemRadius(k, s);
    return CherryStemRadius(k, s);
}
float3 BotanicalFibreAt(int sp, int k, int f, int SF, float s, float elapsed)
{
    float3 c = BotanicalStemPoint(sp, k, s, elapsed);
    float3 T = normalize(BotanicalStemPoint(sp, k, min(s + 0.01, 1.0), elapsed) - BotanicalStemPoint(sp, k, max(s - 0.01, 0.0), elapsed));
    float3 N = normalize(cross(T, abs(T.z) < 0.9 ? float3(0.0, 0.0, 1.0) : float3(1.0, 0.0, 0.0)));
    float3 B = cross(T, N);
    float ang = float(f) / float(SF) * kTau + s * 5.0 + float(k) * 1.7;
    return c + (N * cos(ang) + B * sin(ang)) * BotanicalStemRadius(sp, k, s) * (0.75 + 0.25 * sin(float(f) * 2.7));
}
float3 BotanicalGeomPoint(int sp, int K, int F, int I, float2 q, float elapsed)
{
    if (K == 0)
    {
        if (sp == 0) return RosePetalPoint(F, I, q.x, q.y, elapsed);
        if (sp == 1) return TulipPetalPoint(F, I, q.x, q.y, elapsed);
        if (sp == 2) return LilyPetalPoint(F, I, q.x, q.y, elapsed);
        return CherryPetalPoint(F, I, q.x, q.y, elapsed);
    }
    if (K == 1)
    {
        if (sp == 1) return TulipStamenPoint(F, I, q.x, elapsed);
        if (sp == 2) return LilyStamenPoint(F, I, q.x, elapsed);
        if (sp == 3) return CherryStamenPoint(F, I, q.x, elapsed);
        return float3(0.0, 0.0, 0.0);
    }
    if (K == 2) return BotanicalFibreAt(sp, F, I, int(uParams.CountsVectorB.z), q.x, elapsed);
    if (sp == 0) return RoseLeafPoint(F, q.x, q.y, elapsed);
    if (sp == 1) return TulipLeafPoint(F, q.x, q.y, elapsed);
    if (sp == 2) return LilyLeafPoint(F, q.x, q.y, elapsed);
    return CherryLeafPoint(F, q.x, q.y, elapsed);
}

void EvaluateFlowerSegment(int sp, int pid, float elapsed, float endWeight, out float3 a, out float3 b, out float3 col, out float wid)
{
    int NF   = sp == 0 ? 3 : sp == 1 ? 5 : sp == 2 ? 3 : 28;
    int NPET = sp == 0 ? 30 : sp == 1 ? 6 : sp == 2 ? 6 : 5;
    int NST  = sp == 0 ? 3 : sp == 1 ? 5 : sp == 2 ? 3 : 4;
    int NLF  = sp == 0 ? 6 : sp == 1 ? 10 : sp == 2 ? 12 : 8;
    int NSTA = sp == 0 ? 0 : sp == 1 ? 6 : sp == 2 ? 7 : 8;

    float trailK  = sp == 0 ? 0.6 : 0.55;
    float dustK   = sp == 0 ? 0.5 : sp == 1 ? 0.42 : sp == 2 ? 0.4 : 0.45;
    float rimK    = sp == 0 ? 0.36 : sp == 1 ? 0.28 : sp == 2 ? 0.3 : 0.34;
    float anther  = sp == 0 ? 0.02 : sp == 1 ? 0.018 : sp == 2 ? 0.03 : 0.014;
    float moteDir = sp == 3 ? -1.0 : 1.0;
    float shedDot = sp == 3 ? 1.0 : 0.0;
    float3 stemC  = sp == 0 ? float3(0.15, 0.95, 0.65) : sp == 1 ? float3(0.3, 0.95, 0.45) : sp == 2 ? float3(0.25, 0.95, 0.5) : float3(0.85, 0.5, 0.4);
    float3 leafC  = sp == 0 ? float3(0.15, 0.95, 0.65) : sp == 1 ? float3(0.32, 0.95, 0.5) : sp == 2 ? float3(0.28, 0.95, 0.5) : float3(0.4, 0.95, 0.55);
    float3 moteB  = (sp == 1 || sp == 3) ? float3(11.0, 6.0, 7.0) : float3(10.0, 6.0, 7.0);
    float3 moteO  = (sp == 1) ? float3(0.0, 0.0, -0.8) : (sp == 3) ? float3(0.0, 0.0, -0.5) : float3(0.0, 0.2, -0.5);
    float3 moteC1 = sp == 0 ? float3(1.0, 0.75, 0.4) : sp == 1 ? float3(1.0, 0.85, 0.45) : sp == 2 ? float3(1.0, 0.6, 0.35) : float3(1.0, 0.6, 0.8);
    float3 moteC2 = sp == 0 ? float3(1.0, 0.5, 0.7)  : sp == 1 ? float3(0.6, 1.0, 0.8)   : sp == 2 ? float3(1.0, 0.85, 0.95) : float3(1.0, 0.85, 0.9);

    static const int SG = 18, RLN = 3, RSG = 36, SSG = 60, STP = 3, LL = 16, LSG = 16;
    int LG  = int(uParams.CountsVectorA.x), LT = int(uParams.CountsVectorA.y), ND = int(uParams.CountsVectorA.z), RTP = int(uParams.CountsVectorA.w);
    int NE  = int(uParams.CountsVectorB.x), NM = int(uParams.CountsVectorB.y), SF = int(uParams.CountsVectorB.z);
    int nP  = NF * NPET;
    int n0  = nP * LG * SG, n1 = n0 + nP * LT * 16, n2 = n1 + ND, n3 = n2 + nP * RLN * RSG;
    int n4  = n3 + nP * RTP * 10, n5 = n4 + NF * NSTA * 15, n6 = n5 + NST * SF * SSG;
    int n7  = n6 + NST * SF * STP * 8, n8 = n7 + NLF * LL * LSG, n9 = n8 + NLF * LL * 16;
    int n10 = n9 + NE, n11 = n10 + NM;

    a = float3(0.0, 0.0, 0.0); b = a; col = float3(0.0, 0.0, 0.0); wid = 0.0;
    int K = -1, F = 0, I = 0, M = 0; float4 UV = float4(0.0, 0.0, 0.0, 0.0); float age = 0.0; uint ui = 0u;

    if (pid < n0)
    {
        int per = LG * SG, pe = pid / per, rr = pid - pe * per, lane = rr / SG, j = rr - lane * SG;
        int f = pe / NPET, i = pe - f * NPET;
        float v = float(lane) / float(LG - 1) * 2.0 - 1.0, u0 = float(j) / float(SG), u1 = float(j + 1) / float(SG);
        K = 0; F = f; I = i; UV = float4(u0, v, u1, v);
        float ue = lerp(u0, u1, endWeight), rim = pow(abs(v), 8.0);
        col = BotanicalPetalCol(sp, f, i, ue, rim) * (0.03 + 0.12 * rim) * smoothstep(1.0, 0.92, ue) * smoothstep(0.03, 0.35, ue);
        wid = 0.004;
    }
    else if (pid < n1)
    {
        ParticleTrailSample T = EvaluateTrailAt(pid - n0, 2, 8, 0.07, 0.22, elapsed, endWeight);
        int pe = T.PathIndex / LT, lane = T.PathIndex - pe * LT, f = pe / NPET, i = pe - f * NPET;
        float v = (float(lane) + RandomUnit(uint(T.PathIndex), 7u)) / float(LT) * 2.0 - 1.0;
        K = 0; F = f; I = i; UV = float4(T.StartS, v, T.EndS, v);
        float ue = lerp(T.StartS, T.EndS, endWeight);
        col = lerp(BotanicalPetalCol(sp, f, i, ue, pow(abs(v), 6.0)), float3(1.0, 0.94, 0.96), pow(T.Brightness, 4.0) * 0.7) * T.Brightness * trailK * smoothstep(0.06, 0.4, ue);
        wid = 0.006;
    }
    else if (pid < n2)
    {
        ui = uint(pid - n1);
        int pe = min(int(RandomUnit(ui, 1u) * float(nP)), nP - 1), f = pe / NPET, i = pe - f * NPET;
        float rv = RandomUnit(ui, 2u) * 2.0 - 1.0;
        float sgn = rv >= 0.0 ? 1.0 : -1.0;
        float v  = sgn * pow(abs(rv), 0.75);
        float u  = frac(RandomUnit(ui, 3u) + elapsed * (0.025 + 0.045 * RandomUnit(ui, 4u))), ul = max(u - 0.02 - 0.02 * RandomUnit(ui, 6u), 0.0);
        K = 0; F = f; I = i; UV = float4(u, v, ul, v);
        float env = smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.86, u);
        col = BotanicalPetalCol(sp, f, i, u, pow(abs(v), 6.0)) * env * dustK * (0.35 + 0.65 * pow(RandomUnit(ui, 5u), 2.0)) * (1.0 - 0.6 * endWeight);
        wid = 0.0042;
    }
    else if (pid < n3)
    {
        int k = pid - n2, per = RLN * RSG, pe = k / per, rr = k - pe * per, ln = rr / RSG, j = rr - ln * RSG;
        int f = pe / NPET, i = pe - f * NPET; float ins = 1.0 - 0.025 * float(ln);
        float2 q0 = PetalRimUv(float(j) / float(RSG), ins), q1 = PetalRimUv(float(j + 1) / float(RSG), ins), qe = lerp(q0, q1, endWeight);
        K = 0; F = f; I = i; UV = float4(q0, q1);
        col = BotanicalPetalCol(sp, f, i, 0.9, 0.6) * rimK * (1.0 - 0.28 * float(ln)) * smoothstep(0.05, 0.45, qe.x);
        wid = 0.0048;
    }
    else if (pid < n4)
    {
        ParticleTrailSample T = EvaluateTrailAt(pid - n3, RTP, 10, 0.08, 0.26, elapsed, endWeight);
        int f = T.PathIndex / NPET, i = T.PathIndex - f * NPET;
        bool fw = RandomUnit(T.Seed, 9u) < 0.5; float ins = 1.0 - 0.04 * RandomUnit(T.Seed, 4u);
        float2 q0 = PetalRimUv(fw ? T.StartS : 1.0 - T.StartS, ins), q1 = PetalRimUv(fw ? T.EndS : 1.0 - T.EndS, ins), qe = lerp(q0, q1, endWeight);
        K = 0; F = f; I = i; UV = float4(q0, q1);
        col = lerp(BotanicalPetalCol(sp, f, i, 0.9, 0.7), float3(1.0, 0.94, 0.97), pow(T.Brightness, 3.0) * 0.8) * T.Brightness * 0.95 * smoothstep(0.05, 0.4, qe.x);
        wid = 0.0065;
    }
    else if (pid < n5)
    {
        int k = pid - n4, st = k / 15, j = k - st * 15, f = st / NSTA, sj = st - f * NSTA;
        if (j < 8)
        {
            float s0 = float(j) / 8.0, s1 = float(j + 1) / 8.0;
            K = 1; F = f; I = sj; UV = float4(s0, 0.0, s1, 0.0);
            col = BotanicalStamenCol(sp, f, lerp(s0, s1, endWeight)) * 0.2; wid = 0.0045;
        }
        else if (j == 8)
        {
            K = 1; F = f; I = sj; UV = float4(1.0, 0.0, 0.985, 0.0);
            col = BotanicalStamenCol(sp, f, 1.0) * (0.9 + 0.3 * sin(elapsed * 1.3 + float(st))); wid = anther;
        }
        else
        {
            int ii = j - 9; float head = frac(RandomUnit(uint(st), 3u) + elapsed * 0.11) * 1.3, ds = 0.05;
            float fi = float(ii) + endWeight, se = head - fi * ds;
            float br = pow(max(1.0 - fi / 6.0, 0.0), 1.5) * smoothstep(0.0, 0.05, se) * smoothstep(1.0, 0.9, se);
            K = 1; F = f; I = sj; UV = float4(clamp(head - float(ii) * ds, 0.0, 1.0), 0.0, clamp(head - float(ii + 1) * ds, 0.0, 1.0), 0.0);
            col = lerp(BotanicalStamenCol(sp, f, se), float3(1.0, 1.0, 1.0), pow(br, 3.0) * 0.6) * br * 0.8; wid = 0.006;
        }
    }
    else if (pid < n6)
    {
        int k = pid - n5, per = SF * SSG, sk = k / per, rr = k - sk * per, fb = rr / SSG, j = rr - fb * SSG;
        float s0 = float(j) / float(SSG), s1 = float(j + 1) / float(SSG);
        K = 2; F = sk; I = fb; UV = float4(s0, 0.0, s1, 0.0);
        col = stemC * 0.08 * (0.6 + 0.4 * RandomUnit(uint(fb + sk * 64), 3u)); wid = 0.0042;
    }
    else if (pid < n7)
    {
        ParticleTrailSample T = EvaluateTrailAt(pid - n6, STP, 8, 0.05, 0.12, elapsed, endWeight);
        int sk = T.PathIndex / SF, fb = T.PathIndex - sk * SF;
        K = 2; F = sk; I = fb; UV = float4(T.StartS, 0.0, T.EndS, 0.0);
        col = lerp(stemC, float3(0.9, 1.0, 0.92), pow(T.Brightness, 3.0) * 0.7) * T.Brightness * 0.7; wid = 0.0065;
    }
    else if (pid < n8)
    {
        int k = pid - n7, per = LL * LSG, lf = k / per, rr = k - lf * per, lane = rr / LSG, j = rr - lane * LSG;
        float v = float(lane) / float(LL - 1) * 2.0 - 1.0, u0 = float(j) / float(LSG), u1 = float(j + 1) / float(LSG);
        K = 3; F = lf; UV = float4(u0, v, u1, v);
        col = leafC * (0.05 + 0.16 * pow(abs(v), 8.0) + 0.08 * (1.0 - smoothstep(0.0, 0.15, abs(v)))); wid = 0.0042;
    }
    else if (pid < n9)
    {
        ParticleTrailSample T = EvaluateTrailAt(pid - n8, 2, 8, 0.07, 0.22, elapsed, endWeight);
        int lf = T.PathIndex / LL, lane = T.PathIndex - lf * LL;
        float v = (float(lane) + RandomUnit(uint(T.PathIndex), 5u)) / float(LL) * 2.0 - 1.0;
        K = 3; F = lf; UV = float4(T.StartS, v, T.EndS, v);
        col = lerp(leafC, float3(0.85, 1.0, 0.9), pow(T.Brightness, 3.0) * 0.7) * T.Brightness * 0.65; wid = 0.0062;
    }
    else if (pid < n10)
    {
        ui = uint(pid - n9);
        int f = min(int(RandomUnit(ui, 1u) * float(NF)), NF - 1), i = min(int(RandomUnit(ui, 2u) * float(NPET)), NPET - 1);
        float u = lerp(0.55, 1.0, sqrt(RandomUnit(ui, 3u))), v = RandomUnit(ui, 4u) < 0.5 ? -1.0 : 1.0;
        if (u > 0.92) v *= RandomUnit(ui, 8u);
        age = frac(RandomUnit(ui, 5u) + elapsed * (0.04 + 0.05 * RandomUnit(ui, 6u)));
        K = 0; F = f; I = i; UV = float4(u, v, u, v); M = 1;
        float3 sc = sp == 0 ? lerp(float3(1.0, 0.55, 0.75), float3(1.0, 0.8, 0.45), age)
                  : sp == 1 ? lerp(TulipTint(f), float3(1.0, 0.85, 0.45), age)
                  : sp == 2 ? lerp(float3(1.0, 0.6, 0.8), float3(1.0, 0.55, 0.25), age)
                  :           lerp(float3(1.0, 0.6, 0.8), float3(1.0, 0.8, 0.9), age);
        col = sc * pow(1.0 - age, shedDot > 0.5 ? 0.7 : 2.0) * smoothstep(0.0, 0.04, age)
            * (1.0 - 0.6 * endWeight) * (shedDot > 0.5 ? 0.9 * (0.55 + 0.45 * sin(elapsed * 2.2 + RandomUnit(ui, 7u) * 40.0)) : 0.7);
        wid = shedDot > 0.5 ? 0.009 : 0.0065;
    }
    else if (pid < n11)
    {
        ui = uint(pid - n10);
        float3 stemAnchor = (RandomVector3(ui, 10u) - 0.5) * moteB + moteO;
        float yWrap = stemAnchor.y + elapsed * (0.03 + 0.05 * RandomUnit(ui, 13u)) * moteDir + moteB.y * 0.5;
        stemAnchor.y = (yWrap - moteB.y * floor(yWrap / moteB.y)) - moteB.y * 0.5 + moteO.y;
        stemAnchor += 0.25 * float3(
            SimplexNoise3D(stemAnchor * 0.4 + elapsed * 0.05),
            SimplexNoise3D(stemAnchor * 0.4 + 7.0 + elapsed * 0.05),
            SimplexNoise3D(stemAnchor * 0.4 + 13.0));
        a = stemAnchor; b = stemAnchor;
        float tw = 0.5 + 0.5 * sin(elapsed * (0.6 + RandomUnit(ui, 14u)) + RandomUnit(ui, 15u) * 40.0);
        col = lerp(moteC1, moteC2, RandomUnit(ui, 16u)) * (0.2 + 0.8 * pow(RandomUnit(ui, 17u), 4.0)) * tw * 0.5;
        wid = 0.01 + 0.02 * RandomUnit(ui, 18u);
        return;
    }

    if (K < 0) return;
    a = BotanicalGeomPoint(sp, K, F, I, UV.xy, elapsed);
    if (M == 1)
    {
        float3 E = a;
        float3 dr = (sp == 3)
            ? float3(SimplexNoise3D(E * 0.8 + 3.0 + elapsed * 0.05), SimplexNoise3D(E * 0.8 + 11.0 + elapsed * 0.05), SimplexNoise3D(E * 0.8 + 19.0)) * 0.8 + float3(0.9, -1.6, 0.3)
            : float3(SimplexNoise3D(E * 1.1 + 3.0 + elapsed * 0.04), SimplexNoise3D(E * 1.1 + 11.0 + elapsed * 0.04), SimplexNoise3D(E * 1.1 + 19.0)) * (sp == 1 ? 0.3 : 0.35) + float3(0.0, sp == 1 ? 0.35 : 0.4, 0.0);
        a = E + dr * age;
        b = shedDot > 0.5
            ? (a + (RandomVector3(ui, 9u) - 0.5) * 0.012 * (1.0 + sin(elapsed * 3.0 + RandomUnit(ui, 7u) * 30.0)))
            : (E + dr * max(age - 0.03, 0.0));
    }
    else
    {
        b = BotanicalGeomPoint(sp, K, F, I, UV.zw, elapsed);
    }
}

void EvaluateSceneSegment(uint sceneIndex, int pid, float elapsed, float endWeight, out float3 a, out float3 b, out float3 col, out float wid)
{
    if (sceneIndex == 0u)      EvaluateFilamentSegment(pid, elapsed, endWeight, a, b, col, wid);
    else if (sceneIndex == 1u) EvaluateAbyssSegment(pid, elapsed, endWeight, a, b, col, wid);
    else if (sceneIndex == 2u) EvaluateBlossomSegment(pid, elapsed, endWeight, a, b, col, wid);
    else if (sceneIndex == 3u) EvaluateSilkSegment(pid, elapsed, endWeight, a, b, col, wid);
    else                       EvaluateFlowerSegment(int(sceneIndex) - 4, pid, elapsed, endWeight, a, b, col, wid);
}

//------------------------------------------------------------------------------------------------------------------------
//                                      CAPSULE PARTICLE VERTEX & FRAGMENT SHADERS
//------------------------------------------------------------------------------------------------------------------------

struct ScreensaverCapsuleVertexOutput
{
    float4 ClipPosition : SV_Position;
    float3 Colour       : COLOR0;
    float2 LocalCoords  : TEXCOORD0;
    float  HalfLength   : TEXCOORD1;
    float  RadiusPx     : TEXCOORD2;
};

[shader("vertex")]
ScreensaverCapsuleVertexOutput ScreensaverCapsuleVertexEntry(uint vertexId : SV_VulkanVertexID, uint instanceId : SV_VulkanInstanceID)
{
    int pid = int(instanceId);
    int ci  = int(vertexId);
    float2 corner = float2(float(ci & 1) * 2.0 - 1.0, float(ci >> 1) * 2.0 - 1.0);
    float endWeight = corner.x < 0.0 ? 0.0 : 1.0;

    float3 a, b, col;
    float wid;
    uint sceneIndex = uint(uParams.SceneAnchorVector.w + 0.5);
    float elapsed = uParams.ResolutionTimeScale.z;
    EvaluateSceneSegment(sceneIndex, pid, elapsed, endWeight, a, b, col, wid);

    ScreensaverCapsuleVertexOutput outVert;
    float4 ca = mul(uParams.ViewProjection, float4(a, 1.0));
    float4 cb = mul(uParams.ViewProjection, float4(b, 1.0));
    if (ca.w < 0.08 || cb.w < 0.08 || max(col.r, max(col.g, col.b)) < 1e-5)
    {
        outVert.ClipPosition = float4(3.0, 3.0, 3.0, 1.0);
        outVert.Colour       = float3(0.0, 0.0, 0.0);
        outVert.LocalCoords  = float2(0.0, 0.0);
        outVert.HalfLength   = 0.0;
        outVert.RadiusPx     = 1.0;
        return outVert;
    }

    float2 res = uParams.ResolutionTimeScale.xy;
    float2 sa  = (ca.xy / ca.w * 0.5 + 0.5) * res;
    float2 sb  = (cb.xy / cb.w * 0.5 + 0.5) * res;
    float w    = 0.5 * (ca.w + cb.w);
    float r0   = 0.5 * wid * uParams.OpticsParameters.x / w;
    float coc  = uParams.OpticsParameters.y * abs(w - uParams.CameraOriginFocus.w) / w * res.y;
    float r    = clamp(sqrt(r0 * r0 + coc * coc), 0.75, uParams.OpticsParameters.z);
    float2 d   = sb - sa;
    float L    = length(d);
    float2 dir = L > 1e-3 ? d / L : float2(1.0, 0.0);
    float2 nrm = float2(-dir.y, dir.x);
    float hl   = 0.5 * L;
    float R    = r + 1.0;
    float2 local = float2(corner.x * (hl + R), corner.y * R);
    float2 pix   = 0.5 * (sa + sb) + dir * local.x + nrm * local.y;
    float2 ndc   = pix / res * 2.0 - 1.0;
    ndc.y *= uParams.ResolutionTimeScale.w;

    outVert.ClipPosition = float4(ndc, 0.0, 1.0);
    outVert.LocalCoords  = local;
    outVert.HalfLength   = hl;
    outVert.RadiusPx     = r;
    float rr = max(r0, 0.35);
    outVert.Colour = col * uParams.OpticsParameters.w * (rr / r) * ((L + 2.0 * rr) / (L + 2.0 * r));
    return outVert;
}

[shader("fragment")]
float4 ScreensaverCapsuleFragmentEntry(ScreensaverCapsuleVertexOutput inVert) : SV_Target0
{
    bool chain = inVert.HalfLength > 0.6;
    float dx = chain ? 0.0 : max(abs(inVert.LocalCoords.x) - inVert.HalfLength, 0.0);
    float d  = length(float2(dx, inVert.LocalCoords.y));
    float q  = d / inVert.RadiusPx;
    float kx = chain ? clamp(inVert.HalfLength + 0.5 - abs(inVert.LocalCoords.x), 0.0, 1.0) : 1.0;
    if (q > 1.0 + 1.2 / inVert.RadiusPx || kx <= 0.0) discard;
    float g    = exp(-q * q * 2.6);
    float disk = clamp(inVert.RadiusPx - d + 0.5, 0.0, 1.0) * (0.78 + 0.32 * smoothstep(0.55, 1.0, q));
    float k    = lerp(g * 1.3, disk * 0.95, smoothstep(2.5, 8.0, inVert.RadiusPx));
    return float4(inVert.Colour * k * kx, 1.0);
}

//------------------------------------------------------------------------------------------------------------------------
//                                    FULLSCREEN TRIANGLE, BACKDROP, GLARE & COMPOSITE
//------------------------------------------------------------------------------------------------------------------------

struct ScreensaverFullscreenVertexOutput
{
    float4 ClipPosition : SV_Position;
    float2 Uv           : TEXCOORD0;
};

[shader("vertex")]
ScreensaverFullscreenVertexOutput ScreensaverFullscreenVertexEntry(uint vertexId : SV_VulkanVertexID)
{
    static const float2 kTri[3] = { float2(-1.0, -1.0), float2(3.0, -1.0), float2(-1.0, 3.0) };
    float2 clip = kTri[vertexId];
    ScreensaverFullscreenVertexOutput outVert;
    outVert.Uv = clip * 0.5 + 0.5;
    outVert.ClipPosition = float4(clip, 0.0, 1.0);
    return outVert;
}

[shader("fragment")]
float4 ScreensaverBackdropFragmentEntry(ScreensaverFullscreenVertexOutput inVert) : SV_Target0
{
    float2 res     = uParams.ResolutionTimeScale.xy;
    float elapsed  = uParams.ResolutionTimeScale.z;
    float2 glUv    = float2(inVert.Uv.x, uParams.ResolutionTimeScale.w < 0.0 ? 1.0 - inVert.Uv.y : inVert.Uv.y);
    uint sceneIdx  = uint(uParams.SceneAnchorVector.w + 0.5);
    float2 p       = (glUv - 0.5) * float2(res.x / res.y, 1.0);
    float3 c       = float3(0.0, 0.0, 0.0);

    if (sceneIdx == 0u)
    {
        float g = FractalBrownian2D(p * 1.6 + float2(elapsed * 0.01, 0.0));
        c = lerp(float3(0.030, 0.034, 0.034), float3(0.115, 0.125, 0.125), smoothstep(1.25, 0.0, length(p - float2(-0.35, 0.22))));
        c += float3(0.02, 0.026, 0.026) * smoothstep(0.9, 0.0, length(p - float2(0.55, -0.3)));
        c = c * 0.55 * (0.8 + 0.35 * g);
    }
    else if (sceneIdx == 1u)
    {
        float2 px  = glUv * res;
        float2 dv  = px - uParams.SceneAnchorVector.xy;
        float d    = length(dv) / max(uParams.SceneAnchorVector.z, 1.0e-3);
        float ang  = atan2(dv.y, dv.x);
        float2 q   = px / res.y;
        float2 w   = float2(FractalBrownian2D(q * 2.0 + elapsed * 0.006), FractalBrownian2D(q * 2.0 + 5.2 - elapsed * 0.005));
        float m    = FractalBrownian2D(q * 3.0 + w * 1.8);
        float3 inside = lerp(float3(0.012, 0.05, 0.24), float3(0.06, 0.2, 0.6), smoothstep(1.0, 0.4, d) * (0.5 + 0.6 * m));
        inside += float3(0.06, 0.14, 0.4) * pow(max(0.0, FractalBrownian2D(float2(ang * 18.0, d * 1.4) + w)), 3.0) * smoothstep(1.0, 0.55, d);
        inside *= 0.55;
        float marb = FractalBrownian2D(q * 4.0 + w * 2.5 + float2(d * 1.5, 0.0));
        float3 outside = float3(0.004, 0.012, 0.045) * (0.7 + 0.8 * marb)
                       + float3(0.0, 0.035, 0.1) * exp(-max(d - 1.0, 0.0) * 9.0) * (0.6 + 0.6 * marb);
        c = lerp(inside, outside, smoothstep(0.99, 1.01, d));
    }
    else if (sceneIdx == 2u)
    {
        c = lerp(float3(0.0, 0.010, 0.022), float3(0.0, 0.06, 0.07), smoothstep(1.2, 0.0, length(p - float2(0.05, 0.05))));
        c += float3(0.0, 0.03, 0.05) * smoothstep(0.8, 0.0, length(p - float2(0.6, 0.45)));
        c *= 0.85 + 0.3 * FractalBrownian2D(p * 2.0 + elapsed * 0.01);
    }
    else if (sceneIdx == 3u)
    {
        c = float3(0.004, 0.005, 0.009) + float3(0.012, 0.014, 0.03) * smoothstep(1.1, 0.0, length(p - float2(0.0, 0.1)));
    }
    else if (sceneIdx == 4u)
    {
        c = lerp(float3(0.008, 0.004, 0.016), float3(0.06, 0.012, 0.055), smoothstep(1.2, 0.0, length(p - float2(-0.1, 0.12))));
        c += float3(0.0, 0.02, 0.03) * smoothstep(0.9, 0.0, length(p - float2(0.65, -0.4)));
        c *= 0.85 + 0.3 * FractalBrownian2D(p * 2.0 + elapsed * 0.01);
    }
    else if (sceneIdx == 5u)
    {
        c = lerp(float3(0.004, 0.008, 0.02), float3(0.02, 0.04, 0.07), smoothstep(1.3, 0.0, length(p - float2(0.0, 0.25))));
        c += float3(0.05, 0.02, 0.0) * smoothstep(0.8, 0.0, length(p - float2(-0.5, -0.45)));
        c *= 0.85 + 0.3 * FractalBrownian2D(p * 2.0 + elapsed * 0.01);
    }
    else if (sceneIdx == 6u)
    {
        c = lerp(float3(0.006, 0.004, 0.018), float3(0.045, 0.012, 0.06), smoothstep(1.2, 0.0, length(p - float2(-0.15, 0.1))));
        c += float3(0.0, 0.025, 0.02) * smoothstep(0.9, 0.0, length(p - float2(0.6, -0.45)));
        c *= 0.85 + 0.3 * FractalBrownian2D(p * 2.0 + elapsed * 0.01);
    }
    else
    {
        c = lerp(float3(0.006, 0.005, 0.02), float3(0.06, 0.02, 0.06), smoothstep(1.3, 0.0, length(p - float2(0.25, 0.3))));
        c += float3(0.0, 0.015, 0.035) * smoothstep(1.0, 0.0, length(p - float2(-0.6, -0.45)));
        c *= 0.85 + 0.3 * FractalBrownian2D(p * 2.0 + elapsed * 0.01);
    }
    return float4(c, 1.0);
}

[shader("fragment")]
float4 ScreensaverGlareThresholdFragmentEntry(ScreensaverFullscreenVertexOutput inVert) : SV_Target0
{
    float2 px = uParams.BlurStepDirection.xy;
    float thr = uParams.CompositeParameters.w;
    float3 c = SourceHdrTexture.Sample(inVert.Uv + px * float2(-0.5, -0.5)).rgb
             + SourceHdrTexture.Sample(inVert.Uv + px * float2( 0.5, -0.5)).rgb
             + SourceHdrTexture.Sample(inVert.Uv + px * float2(-0.5,  0.5)).rgb
             + SourceHdrTexture.Sample(inVert.Uv + px * float2( 0.5,  0.5)).rgb;
    c *= 0.25;
    return float4(max(c - thr, 0.0), 1.0);
}

[shader("fragment")]
float4 ScreensaverGaussianBlurFragmentEntry(ScreensaverFullscreenVertexOutput inVert) : SV_Target0
{
    float2 d = uParams.BlurStepDirection.xy;
    float3 c = SourceHdrTexture.Sample(inVert.Uv).rgb * 0.2270270270;
    c += (SourceHdrTexture.Sample(inVert.Uv + d * 1.3846153846).rgb + SourceHdrTexture.Sample(inVert.Uv - d * 1.3846153846).rgb) * 0.3162162162;
    c += (SourceHdrTexture.Sample(inVert.Uv + d * 3.2307692308).rgb + SourceHdrTexture.Sample(inVert.Uv - d * 3.2307692308).rgb) * 0.0702702703;
    return float4(c, 1.0);
}

float3 EvaluateAcesFilmicCurve(float3 x)
{
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float EvaluateGrainNoise(float2 p)
{
    p = frac(p * float2(443.897, 441.423));
    p += dot(p, p.yx + 19.19);
    return frac((p.x + p.y) * p.x);
}

[shader("fragment")]
float4 ScreensaverTonemapCompositeFragmentEntry(ScreensaverFullscreenVertexOutput inVert) : SV_Target0
{
    float2 cc = inVert.Uv - 0.5;
    float k   = 0.0045 * dot(cc, cc) * 4.0;
    float3 c  = float3(
        SourceHdrTexture.Sample(inVert.Uv - cc * k).r,
        SourceHdrTexture.Sample(inVert.Uv).g,
        SourceHdrTexture.Sample(inVert.Uv + cc * k).b);
    float3 b1 = GlareHalfTexture.Sample(inVert.Uv).rgb;
    float3 b2 = GlareQuarterTexture.Sample(inVert.Uv).rgb;
    c += (b1 * 0.55 + b2 * 0.8) * uParams.CompositeParameters.y;
    c *= uParams.CompositeParameters.x;
    c = EvaluateAcesFilmicCurve(c);
    float vig = smoothstep(1.05, 0.2, length(cc * float2(1.15, 1.0)));
    c *= lerp(0.55, 1.0, vig);
    c = pow(max(c, float3(0.0, 0.0, 0.0)), float3(1.0 / 2.2, 1.0 / 2.2, 1.0 / 2.2));
    c += (EvaluateGrainNoise(inVert.ClipPosition.xy + frac(uParams.ResolutionTimeScale.z * 7.13) * 100.0) - 0.5) * 0.035;
    return float4(c * uParams.CompositeParameters.z, 1.0);
}
