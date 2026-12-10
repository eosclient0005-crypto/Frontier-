/*============================================================================================================================================
                                               SCREENSAVERPARTICLESIMULATION.CPP
============================================================================================================================================*/
// Pure C++20 deterministic screensaver particle simulation, uniform builder, and exact CPU/HDR software rasterizer
// Parity reference: Engine/Shaders/ParticleSpace/ScreensaverParticleRasterization.slang & Experimental/OS/FrontierOS/screensavers/index.html

#include "Engine/ParticleSpace/ScreensaverParticleSimulation.h"

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace Frontier::ParticleSpace
{

namespace
{

constexpr float kPi  = 3.14159265f;
constexpr float kTau = 6.28318530f;

struct Vec2f { float x { 0.0f }, y { 0.0f }; };
struct Vec3f { float x { 0.0f }, y { 0.0f }, z { 0.0f }; };
struct Vec4f { float x { 0.0f }, y { 0.0f }, z { 0.0f }, w { 0.0f }; };

inline Vec2f operator+(Vec2f a, Vec2f b) noexcept { return { a.x + b.x, a.y + b.y }; }
inline Vec2f operator-(Vec2f a, Vec2f b) noexcept { return { a.x - b.x, a.y - b.y }; }
inline Vec2f operator*(Vec2f a, float s) noexcept { return { a.x * s, a.y * s }; }
inline Vec2f operator*(float s, Vec2f a) noexcept { return { a.x * s, a.y * s }; }
inline float Dot2(Vec2f a, Vec2f b) noexcept { return a.x * b.x + a.y * b.y; }
inline float Length2(Vec2f a) noexcept { return std::sqrt(Dot2(a, a)); }

inline Vec3f operator+(Vec3f a, Vec3f b) noexcept { return { a.x + b.x, a.y + b.y, a.z + b.z }; }
inline Vec3f operator-(Vec3f a, Vec3f b) noexcept { return { a.x - b.x, a.y - b.y, a.z - b.z }; }
inline Vec3f operator-(Vec3f a) noexcept { return { -a.x, -a.y, -a.z }; }
inline Vec3f operator*(Vec3f a, Vec3f b) noexcept { return { a.x * b.x, a.y * b.y, a.z * b.z }; }
inline Vec3f operator*(Vec3f a, float s) noexcept { return { a.x * s, a.y * s, a.z * s }; }
inline Vec3f operator*(float s, Vec3f a) noexcept { return { a.x * s, a.y * s, a.z * s }; }
inline Vec3f operator+(Vec3f a, float s) noexcept { return { a.x + s, a.y + s, a.z + s }; }
inline Vec3f operator-(Vec3f a, float s) noexcept { return { a.x - s, a.y - s, a.z - s }; }
inline Vec3f operator-(float s, Vec3f a) noexcept { return { s - a.x, s - a.y, s - a.z }; }
inline float Dot3(Vec3f a, Vec3f b) noexcept { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline float Length3(Vec3f a) noexcept { return std::sqrt(Dot3(a, a)); }
inline Vec3f Cross3(Vec3f a, Vec3f b) noexcept
{
    return { a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x };
}
inline Vec3f Normalize3(Vec3f v) noexcept
{
    const float len = Length3(v);
    return (len > 1.0e-7f) ? (v * (1.0f / len)) : Vec3f {};
}
inline Vec3f Reflect3(Vec3f incident, Vec3f normal) noexcept
{
    return incident - normal * (2.0f * Dot3(normal, incident));
}

inline Vec4f operator+(Vec4f a, Vec4f b) noexcept { return { a.x + b.x, a.y + b.y, a.z + b.z, a.w + b.w }; }
inline Vec4f operator-(Vec4f a, Vec4f b) noexcept { return { a.x - b.x, a.y - b.y, a.z - b.z, a.w - b.w }; }
inline Vec4f operator+(Vec4f a, float s) noexcept { return { a.x + s, a.y + s, a.z + s, a.w + s }; }
inline Vec4f operator-(Vec4f a, float s) noexcept { return { a.x - s, a.y - s, a.z - s, a.w - s }; }
inline Vec4f operator*(Vec4f a, Vec4f b) noexcept { return { a.x * b.x, a.y * b.y, a.z * b.z, a.w * b.w }; }
inline Vec4f operator*(Vec4f a, float s) noexcept { return { a.x * s, a.y * s, a.z * s, a.w * s }; }
inline float Dot4(Vec4f a, Vec4f b) noexcept { return a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w; }

inline float ClampF(float v, float lo, float hi) noexcept { return v < lo ? lo : (v > hi ? hi : v); }
inline float LerpF(float a, float b, float t) noexcept { return a + (b - a) * t; }
inline Vec2f Lerp2(Vec2f a, Vec2f b, float t) noexcept { return { LerpF(a.x, b.x, t), LerpF(a.y, b.y, t) }; }
inline Vec3f Lerp3(Vec3f a, Vec3f b, float t) noexcept { return { LerpF(a.x, b.x, t), LerpF(a.y, b.y, t), LerpF(a.z, b.z, t) }; }
inline float FractF(float x) noexcept { return x - std::floor(x); }
inline Vec2f Fract2(Vec2f v) noexcept { return { FractF(v.x), FractF(v.y) }; }
inline float SmoothStepF(float edge0, float edge1, float x) noexcept
{
    const float t = ClampF((x - edge0) / (edge1 - edge0), 0.0f, 1.0f);
    return t * t * (3.0f - 2.0f * t);
}
inline float StepF(float edge, float x) noexcept { return (x < edge) ? 0.0f : 1.0f; }
inline float SafePow(float rad, float expV) noexcept { return std::pow(std::max(0.0f, rad), expV); }

inline Vec3f Floor3(Vec3f v) noexcept { return { std::floor(v.x), std::floor(v.y), std::floor(v.z) }; }
inline Vec4f Floor4(Vec4f v) noexcept { return { std::floor(v.x), std::floor(v.y), std::floor(v.z), std::floor(v.w) }; }
inline Vec4f Abs4(Vec4f v) noexcept { return { std::fabs(v.x), std::fabs(v.y), std::fabs(v.z), std::fabs(v.w) }; }
inline Vec3f Step3(Vec3f e, Vec3f x) noexcept { return { StepF(e.x, x.x), StepF(e.y, x.y), StepF(e.z, x.z) }; }
inline Vec4f Step4(Vec4f e, Vec4f x) noexcept { return { StepF(e.x, x.x), StepF(e.y, x.y), StepF(e.z, x.z), StepF(e.w, x.w) }; }
inline Vec3f Min3(Vec3f a, Vec3f b) noexcept { return { std::min(a.x, b.x), std::min(a.y, b.y), std::min(a.z, b.z) }; }
inline Vec3f Max3(Vec3f a, Vec3f b) noexcept { return { std::max(a.x, b.x), std::max(a.y, b.y), std::max(a.z, b.z) }; }

inline Vec3f RandomVec3(uint32_t idx, uint32_t salt) noexcept
{
    return {
        SampleScreensaverRandomUnit(idx, salt),
        SampleScreensaverRandomUnit(idx, salt + 1u),
        SampleScreensaverRandomUnit(idx, salt + 2u)
    };
}

inline Vec3f Mod289(Vec3f x) noexcept { return x - Floor3(x * (1.0f / 289.0f)) * 289.0f; }
inline Vec4f Mod289(Vec4f x) noexcept { return x - Floor4(x * (1.0f / 289.0f)) * 289.0f; }
inline Vec4f Permute(Vec4f x) noexcept { return Mod289(((x * 34.0f) + 10.0f) * x); }
inline Vec4f TaylorInvSqrt(Vec4f r) noexcept { return { 1.79284291400159f - 0.85373472095314f * r.x, 1.79284291400159f - 0.85373472095314f * r.y, 1.79284291400159f - 0.85373472095314f * r.z, 1.79284291400159f - 0.85373472095314f * r.w }; }

inline float GaussianPulse(float x, float w) noexcept { return std::exp(-(x * x) / (w * w)); }

struct TrailSample
{
    int32_t  PathIndex { 0 };
    float    StartS    { 0.0f };
    float    EndS      { 0.0f };
    float    Br        { 0.0f };
    uint32_t Seed      { 0u };
};

inline TrailSample EvaluateTrail(int32_t idx, int32_t ppCount, int32_t ntCount, float speed, float len, float elapsed, float endWeight) noexcept
{
    TrailSample t {};
    const int32_t per = ppCount * ntCount;
    t.PathIndex = idx / per;
    const int32_t rem = idx - t.PathIndex * per;
    const int32_t pp  = rem / ntCount;
    const int32_t seg = rem - pp * ntCount;
    t.Seed = static_cast<uint32_t>(t.PathIndex * 131 + pp * 7919 + 17);
    const float sp   = speed * (0.6f + 0.8f * SampleScreensaverRandomUnit(t.Seed, 1u));
    const float head = FractF(SampleScreensaverRandomUnit(t.Seed, 2u) + elapsed * sp) * (1.0f + len * 1.1f);
    const float ds   = len / static_cast<float>(ntCount);
    const float fi   = static_cast<float>(seg) + endWeight;
    const float se   = head - fi * ds;
    t.Br     = SafePow(1.0f - fi / static_cast<float>(ntCount), 1.5f)
             * SmoothStepF(0.0f, 0.03f, se) * SmoothStepF(1.0f, 0.94f, se);
    t.StartS = ClampF(head - static_cast<float>(seg) * ds, 0.0f, 1.0f);
    t.EndS   = ClampF(head - static_cast<float>(seg + 1) * ds, 0.0f, 1.0f);
    return t;
}

inline float Hash21(Vec2f p) noexcept
{
    p = Fract2({ p.x * 123.34f, p.y * 456.21f });
    const float d = p.x * (p.x + 45.32f) + p.y * (p.y + 45.32f);
    p.x += d;
    p.y += d;
    return FractF(p.x * p.y);
}

inline float ScalarNoise2D(Vec2f p) noexcept
{
    const Vec2f i { std::floor(p.x), std::floor(p.y) };
    Vec2f f { FractF(p.x), FractF(p.y) };
    f.x = f.x * f.x * (3.0f - 2.0f * f.x);
    f.y = f.y * f.y * (3.0f - 2.0f * f.y);
    const float a = LerpF(Hash21(i), Hash21({ i.x + 1.0f, i.y }), f.x);
    const float b = LerpF(Hash21({ i.x, i.y + 1.0f }), Hash21({ i.x + 1.0f, i.y + 1.0f }), f.x);
    return LerpF(a, b, f.y);
}

inline float FractalBrownian2D(Vec2f p) noexcept
{
    float s = 0.0f;
    float a = 0.5f;
    for (int i = 0; i < 5; ++i)
    {
        s += a * ScalarNoise2D(p);
        p = { p.x * 2.03f + 17.1f, p.y * 2.03f + 17.1f };
        a *= 0.5f;
    }
    return s;
}

inline Vec3f Bezier3(Vec3f p0, Vec3f p1, Vec3f p2, Vec3f p3, float t) noexcept
{
    const float it = 1.0f - t;
    return p0 * (it * it * it) + p1 * (3.0f * it * it * t) + p2 * (3.0f * it * t * t) + p3 * (t * t * t);
}

inline Vec3f RotX(Vec3f p, float a) noexcept { return { p.x, p.y * std::cos(a) - p.z * std::sin(a), p.y * std::sin(a) + p.z * std::cos(a) }; }
inline Vec3f RotZ(Vec3f p, float a) noexcept { return { p.x * std::cos(a) - p.y * std::sin(a), p.x * std::sin(a) + p.y * std::cos(a), p.z }; }

inline std::array<float, 16> BuildPerspectiveColMajor(float fovyRad, float aspect, float zNear, float zFar) noexcept
{
    const float t = 1.0f / std::tan(fovyRad * 0.5f);
    return {
        t / aspect, 0.0f, 0.0f, 0.0f,
        0.0f,       t,    0.0f, 0.0f,
        0.0f,       0.0f, (zFar + zNear) / (zNear - zFar), -1.0f,
        0.0f,       0.0f, (2.0f * zFar * zNear) / (zNear - zFar), 0.0f
    };
}

inline std::array<float, 16> BuildLookAtColMajor(Vec3f e, Vec3f c, Vec3f up) noexcept
{
    const Vec3f z = Normalize3(e - c);
    const Vec3f x = Normalize3(Cross3(up, z));
    const Vec3f y = Cross3(z, x);
    return {
        x.x, y.x, z.x, 0.0f,
        x.y, y.y, z.y, 0.0f,
        x.z, y.z, z.z, 0.0f,
        -Dot3(x, e), -Dot3(y, e), -Dot3(z, e), 1.0f
    };
}

inline std::array<float, 16> MultiplyColMajor(const std::array<float, 16>& a, const std::array<float, 16>& b) noexcept
{
    std::array<float, 16> o {};
    for (int c = 0; c < 4; ++c)
    {
        for (int r = 0; r < 4; ++r)
        {
            float s = 0.0f;
            for (int k = 0; k < 4; ++k) s += a[k * 4 + r] * b[c * 4 + k];
            o[c * 4 + r] = s;
        }
    }
    return o;
}

inline std::array<float, 16> TransposeFloat4x4(const std::array<float, 16>& m) noexcept
{
    std::array<float, 16> r {};
    for (int col = 0; col < 4; ++col)
    {
        for (int row = 0; row < 4; ++row)
        {
            r[row * 4 + col] = m[col * 4 + row];
        }
    }
    return r;
}

inline Vec4f TransformColMajor(const std::array<float, 16>& m, Vec3f p) noexcept
{
    return {
        m[0] * p.x + m[4] * p.y + m[8]  * p.z + m[12],
        m[1] * p.x + m[5] * p.y + m[9]  * p.z + m[13],
        m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14],
        m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15]
    };
}

inline uint32_t RoundToUint(double v) noexcept
{
    return static_cast<uint32_t>(std::llround(v));
}

struct FlowerSpeciesConstants
{
    int32_t NF { 0 }, NPET { 0 }, NST { 0 }, NLF { 0 }, NSTA { 0 };
};

inline uint32_t ComputeFlowerTotal(const FlowerSpeciesConstants& k, const ScreensaverCountsSpecification& c) noexcept
{
    const uint32_t nP = static_cast<uint32_t>(k.NF * k.NPET);
    return nP * c.A * 18u
         + nP * c.B * 16u
         + c.C
         + nP * 3u * 36u
         + nP * c.D * 10u
         + static_cast<uint32_t>(k.NF * k.NSTA * 15)
         + static_cast<uint32_t>(k.NST) * c.G * 60u
         + static_cast<uint32_t>(k.NST) * c.G * 3u * 8u
         + static_cast<uint32_t>(k.NLF) * 16u * 16u * 2u
         + c.E
         + c.F;
}

//------------------------------------------------------------------------------------------------------------------------
//                                           PER-SCENE SEGMENT KERNELS (0..7)
//------------------------------------------------------------------------------------------------------------------------

inline Vec3f FilamentArch(float vv, float u, float rs, float t) noexcept
{
    const float r  = 0.42f + 3.1f * vv;
    const float th = LerpF(3.85f, -0.6f, u);
    Vec3f p { 1.35f + r * 1.2f * std::cos(th), -1.85f + r * std::sin(th), 0.0f };
    const Vec3f q { p.x * 0.3f, p.y * 0.3f, t * 0.022f };
    p.x += 0.5f * EvaluateScreensaverSimplexNoise3D(q.x, q.y, q.z);
    p.y += 0.5f * EvaluateScreensaverSimplexNoise3D(q.x + 5.2f, q.y + 1.3f, q.z);
    p.z = (0.46f - vv) * 2.6f + 0.55f * EvaluateScreensaverSimplexNoise3D(q.x * 0.8f + 2.0f, q.y * 0.8f + 9.0f, q.z * 0.8f) + (rs - 0.5f) * 0.06f;
    return p;
}

inline Vec3f FilamentHalo(float vv, float u, float rs, float t) noexcept
{
    const float r  = 0.55f + vv * 0.6f;
    const float th = u * kTau + t * 0.015f + rs * 0.2f;
    Vec3f p { -2.7f + r * 1.25f * std::cos(th), 1.75f + r * std::sin(th), -1.9f - vv * 0.5f };
    const Vec3f q { p.x * 0.45f, p.y * 0.45f, t * 0.03f };
    p.x += 0.28f * EvaluateScreensaverSimplexNoise3D(q.x, q.y, q.z);
    p.y += 0.28f * EvaluateScreensaverSimplexNoise3D(q.x + 3.1f, q.y + 7.0f, q.z);
    return p;
}

inline void EvalFilament(const ScreensaverSceneConfiguration& cfg, int32_t pid, float t, float endW, Vec3f& a, Vec3f& b, Vec3f& col, float& wid) noexcept
{
    const int32_t S = static_cast<int32_t>(cfg.Counts.A);
    const int32_t P = static_cast<int32_t>(cfg.Counts.B);
    const Vec3f tint { 0.70f, 0.93f, 0.92f };
    if (pid < S * P)
    {
        const int32_t s = pid / P;
        const int32_t j = pid - s * P;
        const uint32_t us = static_cast<uint32_t>(s);
        const float rs = SampleScreensaverRandomUnit(us, 1u);
        const int32_t SH = static_cast<int32_t>(static_cast<float>(S) * 0.86f);
        const bool lp = s >= SH;
        float vv = lp ? static_cast<float>(s - SH) / static_cast<float>(S - SH) : static_cast<float>(s) / static_cast<float>(SH);
        vv += (SampleScreensaverRandomUnit(us, 2u) - 0.5f) * 1.6f / static_cast<float>(S);
        const float u0 = static_cast<float>(j) / static_cast<float>(P);
        const float u1 = static_cast<float>(j + 1) / static_cast<float>(P);
        a = lp ? FilamentHalo(vv, u0, rs, t) : FilamentArch(vv, u0, rs, t);
        b = lp ? FilamentHalo(vv, u1, rs, t) : FilamentArch(vv, u1, rs, t);
        const float ue = LerpF(u0, u1, endW);
        const float band = SafePow(0.5f + 0.5f * EvaluateScreensaverSimplexNoise3D(vv * 10.0f, lp ? 3.0f : 0.7f, 0.0f), 3.0f) * 1.6f;
        const float br = band * (0.2f + 0.8f * rs * rs) + 0.035f;
        const float along = 0.5f + 0.5f * EvaluateScreensaverSimplexNoise3D(ue * 4.0f, vv * 4.0f, t * 0.05f + rs * 3.0f);
        const float ph = FractF(ue * 2.0f - t * (0.012f + 0.02f * rs) + rs * 7.0f);
        const float bead = GaussianPulse(ph - 0.5f, 0.022f) * 2.6f * StepF(0.55f, SampleScreensaverRandomUnit(us, 3u));
        const float ends = lp ? 1.0f : SmoothStepF(0.0f, 0.07f, ue) * SmoothStepF(1.0f, 0.93f, ue);
        col = tint * (br * (along + bead) * ends);
        wid = 0.006f * (0.6f + rs);
        return;
    }
    const uint32_t ug = static_cast<uint32_t>(pid - S * P);
    const float vv = SafePow(SampleScreensaverRandomUnit(ug, 5u), 0.8f) * 0.95f;
    const float u  = FractF(SampleScreensaverRandomUnit(ug, 6u) + t * 0.006f * (0.5f + SampleScreensaverRandomUnit(ug, 7u)));
    const Vec3f off = (RandomVec3(ug, 9u) - 0.5f) * Vec3f { 0.18f, 0.18f, 0.6f };
    a = FilamentArch(vv, u, SampleScreensaverRandomUnit(ug, 8u), t) + off;
    b = a;
    const float tw = 0.65f + 0.35f * std::sin(t * (0.5f + 0.6f * SampleScreensaverRandomUnit(ug, 12u)) + SampleScreensaverRandomUnit(ug, 13u) * 30.0f);
    const float env = std::sin(kPi * u);
    col = tint * ((0.5f + 2.2f * SafePow(SampleScreensaverRandomUnit(ug, 14u), 4.0f)) * tw * env * 0.5f);
    wid = 0.01f + 0.022f * SampleScreensaverRandomUnit(ug, 15u);
}

inline float AbyssRimRadius(const Vec3f& anchor, float a, float t) noexcept
{
    return anchor.z + 0.06f * EvaluateScreensaverSimplexNoise3D(a * 2.6f, t * 0.022f, 1.0f)
                    + 0.02f * EvaluateScreensaverSimplexNoise3D(a * 9.0f, t * 0.035f, 4.0f);
}

inline Vec3f AbyssRimPoint(const Vec3f& anchor, float a, float off, float t) noexcept
{
    const float R = AbyssRimRadius(anchor, a, t) + off;
    return { anchor.x + R * std::cos(a), anchor.y + R * std::sin(a), 0.0f };
}

inline Vec3f AbyssFiber(const Vec3f& anchor, float ab, float lane, float s, float t) noexcept
{
    const float bend = 0.24f * EvaluateScreensaverSimplexNoise3D(s * 1.5f, ab * 2.4f, t * 0.018f)
                     + 0.07f * EvaluateScreensaverSimplexNoise3D(s * 4.5f, ab * 6.0f, t * 0.03f);
    const float fan  = lane * (0.012f + 0.07f * s * s)
                     + 0.03f * s * s * EvaluateScreensaverSimplexNoise3D(s * 6.0f, lane * 9.0f + ab * 13.0f, t * 0.04f);
    const float a   = ab + bend * s + fan;
    const float rho = s * (AbyssRimRadius(anchor, a, t) - 0.035f);
    return {
        anchor.x + rho * std::cos(a),
        anchor.y + rho * std::sin(a),
        0.3f * EvaluateScreensaverSimplexNoise3D(s * 2.0f, ab * 3.0f, t * 0.02f) * (1.0f - s)
    };
}

inline void EvalAbyss(const ScreensaverSceneConfiguration& cfg, int32_t pid, float t, float endW, Vec3f& a, Vec3f& b, Vec3f& col, float& wid) noexcept
{
    const Vec3f anchor { cfg.SceneAnchorWorld[0], cfg.SceneAnchorWorld[1], cfg.SceneAnchorWorld[2] };
    const int32_t F = static_cast<int32_t>(cfg.Counts.A), Q = static_cast<int32_t>(cfg.Counts.B);
    const int32_t NC = static_cast<int32_t>(cfg.Counts.C), ND = static_cast<int32_t>(cfg.Counts.D), NS = static_cast<int32_t>(cfg.Counts.E);
    const int32_t n0 = F * Q, n1 = n0 + NC, n2 = n1 + ND, n3 = n2 + NS;

    if (pid < n0)
    {
        const int32_t f = pid / Q, j = pid - f * Q;
        const uint32_t uf = static_cast<uint32_t>(f);
        const int32_t bundle = f / 14;
        const uint32_t ub = static_cast<uint32_t>(bundle);
        const int32_t NB = (F + 13) / 14;
        const float ab   = LerpF(-0.86f, 0.86f, (static_cast<float>(bundle) + SampleScreensaverRandomUnit(ub, 1u)) / static_cast<float>(NB));
        const float lane = SampleScreensaverRandomUnit(uf, 2u) * 2.0f - 1.0f;
        const float rs   = SampleScreensaverRandomUnit(uf, 3u);
        const float s0   = LerpF(0.12f, 1.0f, static_cast<float>(j) / static_cast<float>(Q));
        const float s1   = LerpF(0.12f, 1.0f, static_cast<float>(j + 1) / static_cast<float>(Q));
        a = AbyssFiber(anchor, ab, lane, s0, t);
        b = AbyssFiber(anchor, ab, lane, s1, t);
        const float se = LerpF(s0, s1, endW);
        const float strength = SafePow(SampleScreensaverRandomUnit(ub, 4u), 1.6f);
        const float hot = strength * (0.5f + 0.5f * rs);
        const Vec3f c = Lerp3({ 0.12f, 0.34f, 1.0f }, { 0.82f, 0.93f, 1.0f }, SmoothStepF(0.15f, 0.85f, hot) * SmoothStepF(1.0f, 0.45f, se));
        const float drift = 0.65f + 0.35f * EvaluateScreensaverSimplexNoise3D(se * 3.0f, ab * 5.0f + lane, t * 0.04f);
        const float lum = (0.1f + 0.85f * hot) * drift * SmoothStepF(1.0f, 0.88f, se) * SmoothStepF(0.12f, 0.4f, se) * (0.45f + 0.75f * SmoothStepF(0.9f, 0.3f, se));
        col = c * lum;
        wid = 0.0035f + 0.005f * rs;
        return;
    }
    if (pid < n1)
    {
        const int32_t k = pid - n0, halfN = NC / 2;
        const bool twin = k >= halfN;
        const int32_t kk = twin ? k - halfN : k;
        const float a0 = LerpF(-0.95f, 0.95f, static_cast<float>(kk) / static_cast<float>(halfN));
        const float a1 = LerpF(-0.95f, 0.95f, static_cast<float>(kk + 1) / static_cast<float>(halfN));
        const float off = twin ? (0.035f + 0.012f * EvaluateScreensaverSimplexNoise3D(a0 * 7.0f, t * 0.04f, 7.0f)) : 0.0f;
        a = AbyssRimPoint(anchor, a0, off, t);
        b = AbyssRimPoint(anchor, a1, off, t);
        const float ae = LerpF(a0, a1, endW);
        const float flick = 0.8f + 0.2f * EvaluateScreensaverSimplexNoise3D(ae * 14.0f, t * 0.12f, 2.0f);
        col = (twin ? Vec3f { 0.25f, 0.75f, 1.0f } * 0.4f : Vec3f { 0.9f, 0.97f, 1.0f } * 1.4f) * flick;
        wid = twin ? 0.006f : 0.008f;
        return;
    }
    if (pid < n2)
    {
        const uint32_t uk = static_cast<uint32_t>(pid - n1);
        const float a0 = LerpF(-0.95f, 0.95f, SampleScreensaverRandomUnit(uk, 1u));
        const bool outside = SampleScreensaverRandomUnit(uk, 2u) < 0.45f;
        const float off = outside ? (0.012f + 0.13f * SafePow(SampleScreensaverRandomUnit(uk, 3u), 1.5f))
                                  : -(0.012f + 0.6f * SafePow(SampleScreensaverRandomUnit(uk, 3u), 1.8f));
        a = AbyssRimPoint(anchor, a0, off, t) + Vec3f { 0.0f, 0.0f, (SampleScreensaverRandomUnit(uk, 5u) - 0.5f) * 0.15f };
        b = a;
        const float L = std::fabs(EvaluateScreensaverSimplexNoise3D(a.x * 3.2f, a.y * 3.2f, t * 0.02f))
                      + 0.5f * std::fabs(EvaluateScreensaverSimplexNoise3D(a.x * 7.0f + 3.0f, a.y * 7.0f + 3.0f, t * 0.03f));
        const float keep = outside ? (0.35f + 0.65f * SmoothStepF(0.55f, 0.12f, L)) : SmoothStepF(0.32f, 0.08f, L);
        const Vec3f c = outside
            ? Lerp3({ 0.2f, 0.78f, 1.0f }, { 0.12f, 0.35f, 1.0f }, SampleScreensaverRandomUnit(uk, 4u))
            : Lerp3({ 0.42f, 0.36f, 1.0f }, { 0.8f, 0.88f, 1.0f }, SafePow(SampleScreensaverRandomUnit(uk, 4u), 3.0f));
        const float tw = 0.75f + 0.25f * std::sin(t * (0.6f + SampleScreensaverRandomUnit(uk, 6u)) + SampleScreensaverRandomUnit(uk, 7u) * 40.0f);
        const float fade = outside ? 1.0f : SmoothStepF(-0.62f, -0.1f, off);
        col = c * ((outside ? 0.38f : 0.3f) * keep * tw * fade * (0.5f + 1.5f * SafePow(SampleScreensaverRandomUnit(uk, 8u), 3.0f)));
        wid = 0.008f + 0.012f * SafePow(SampleScreensaverRandomUnit(uk, 9u), 2.0f);
        return;
    }
    if (pid < n3)
    {
        const uint32_t uk = static_cast<uint32_t>(pid - n2);
        if (SampleScreensaverRandomUnit(uk, 1u) < 0.7f)
        {
            const int32_t f = static_cast<int32_t>(SampleScreensaverRandomUnit(uk, 2u) * static_cast<float>(F));
            const uint32_t uf = static_cast<uint32_t>(f);
            const int32_t bundle = f / 14;
            const uint32_t ub = static_cast<uint32_t>(bundle);
            const int32_t NB = (F + 13) / 14;
            const float ab   = LerpF(-0.86f, 0.86f, (static_cast<float>(bundle) + SampleScreensaverRandomUnit(ub, 1u)) / static_cast<float>(NB));
            const float lane = SampleScreensaverRandomUnit(uf, 2u) * 2.0f - 1.0f;
            const float sp   = 0.012f + 0.02f * SampleScreensaverRandomUnit(uk, 3u);
            const float sA   = FractF(SampleScreensaverRandomUnit(uk, 4u) + t * sp);
            const float sB   = sA - 0.006f;
            a = AbyssFiber(anchor, ab, lane, LerpF(0.15f, 1.0f, sA), t);
            b = AbyssFiber(anchor, ab, lane, LerpF(0.15f, 1.0f, std::max(sB, 0.0f)), t);
            const float env = std::sin(kPi * sA);
            col = Lerp3({ 0.6f, 0.85f, 1.0f }, { 1.0f, 1.0f, 1.0f }, SampleScreensaverRandomUnit(uk, 5u)) * (env * (1.0f - 0.65f * endW) * 0.55f);
            wid = 0.006f + 0.004f * SampleScreensaverRandomUnit(uk, 6u);
        }
        else
        {
            const float a0  = LerpF(-0.8f, 0.8f, SampleScreensaverRandomUnit(uk, 2u));
            const float rho = anchor.z * (1.0f - 0.5f * SafePow(SampleScreensaverRandomUnit(uk, 3u), 1.8f)) - 0.06f;
            a = { anchor.x + rho * std::cos(a0), anchor.y + rho * std::sin(a0), (SampleScreensaverRandomUnit(uk, 4u) - 0.5f) * 0.4f };
            b = a;
            const float tw = 0.3f + 0.7f * SafePow(0.5f + 0.5f * std::sin(t * (0.7f + 1.2f * SampleScreensaverRandomUnit(uk, 5u)) + SampleScreensaverRandomUnit(uk, 6u) * 50.0f), 3.0f);
            col = Lerp3({ 1.0f, 0.85f, 0.62f }, { 0.85f, 0.9f, 1.0f }, SampleScreensaverRandomUnit(uk, 7u)) * (tw * 0.6f);
            wid = 0.006f + 0.006f * SampleScreensaverRandomUnit(uk, 8u);
        }
        return;
    }
    a = {}; b = {}; col = {}; wid = 0.0f;
}

inline float BlossomPulse(float r, float t) noexcept
{
    constexpr float kPulse = 4.5f;
    const float p = FractF(t / kPulse), rp = p * 4.6f - 0.2f;
    return GaussianPulse(r - rp, 0.22f) * (1.0f - 0.55f * p) + 0.45f * GaussianPulse(r - (rp - 0.55f), 0.3f) * (1.0f - p);
}

inline Vec3f BlossomPetal(float npFloat, int32_t k, float u, float v, float t) noexcept
{
    const float fk = static_cast<float>(k);
    const float cl = (0.5f - 0.5f * std::cos(t * 0.21f - fk * 0.32f)) * 0.75f;
    const float phi = fk * kTau / npFloat + 0.12f * std::sin(fk * 2.3f) + t * 0.018f + 0.07f * std::sin(t * 0.45f + fk * 1.3f);
    const float L = (2.75f + 0.3f * std::sin(fk * 1.7f)) * (1.0f - 0.1f * cl);
    const float w = 1.12f * SafePow(std::sin(kPi * ClampF(u * 0.9f + 0.1f, 0.0f, 1.0f)), 0.65f) * (1.0f - 0.22f * u) * (1.0f - 0.18f * cl);
    const float breathe = 0.05f * std::sin(t * 0.55f + fk * 1.1f);
    const float x = 0.6f + u * L * (1.0f - 0.28f * cl);
    const float flutter = (0.05f * std::sin(t * 0.9f + u * 5.0f + fk * 2.0f) + 0.035f * std::sin(t * 1.7f + u * 9.0f - fk)) * u * u;
    const float y = 0.95f * u - 0.6f * u * u + cl * 1.35f * u * u + (0.42f + breathe + 0.25f * cl) * v * v * u + flutter;
    const float z = v * w + 0.08f * u * u * std::sin(fk * 3.1f) + 0.05f * u * std::sin(t * 0.6f + fk * 2.2f + v * 2.0f);
    const float c = std::cos(phi), s = std::sin(phi);
    return { c * x - s * z, y, s * x + c * z };
}

inline void EvalBlossom(const ScreensaverSceneConfiguration& cfg, int32_t pid, float t, float endW, Vec3f& a, Vec3f& b, Vec3f& col, float& wid) noexcept
{
    const int32_t NP = static_cast<int32_t>(cfg.Counts.A), FP = static_cast<int32_t>(cfg.Counts.B);
    const int32_t SP = static_cast<int32_t>(cfg.Counts.C), ND = static_cast<int32_t>(cfg.Counts.D);
    const int32_t NR = static_cast<int32_t>(cfg.Counts.E), NU = static_cast<int32_t>(cfg.Counts.F);
    const int32_t NG = static_cast<int32_t>(cfg.Counts.G), NH = static_cast<int32_t>(cfg.Counts.H);
    const int32_t n0 = NP * FP * SP, n1 = n0 + ND, n2 = n1 + NR, n3 = n2 + 400, n4 = n3 + NU;
    const int32_t n5 = n4 + NG * NP * 2 * 10, n6 = n5 + NH;

    const Vec3f green { 0.22f, 1.0f, 0.45f }, cyan { 0.15f, 0.85f, 1.0f }, blue { 0.12f, 0.32f, 1.0f };
    int32_t PK = -1, PM = 0;
    Vec4f PUV {};
    float PX = 0.0f;
    a = {}; b = {}; col = {}; wid = 0.0f;

    if (pid < n0)
    {
        const int32_t perP = FP * SP, k = pid / perP, rem = pid - k * perP, f = rem / SP, j = rem - f * SP;
        const uint32_t uf = static_cast<uint32_t>(k * 1000 + f);
        const float rs = SampleScreensaverRandomUnit(uf, 1u);
        const float v  = ((static_cast<float>(f) + SampleScreensaverRandomUnit(uf, 2u)) / static_cast<float>(FP) * 2.0f - 1.0f) * 0.985f;
        const float u0 = static_cast<float>(j) / static_cast<float>(SP), u1 = static_cast<float>(j + 1) / static_cast<float>(SP);
        PK = k; PUV = { u0, v, u1, v };
        const float ue = LerpF(u0, u1, endW), av = std::fabs(v);
        Vec3f c = Lerp3(green, cyan, SmoothStepF(0.55f, 1.0f, av));
        c = Lerp3(c, blue, SmoothStepF(0.5f, 1.0f, ue) * 0.75f);
        const float glow = 0.16f + 0.85f * std::exp(-ue * 2.6f);
        const float pr = BlossomPulse(0.6f + ue * 2.75f, t) * (0.6f + 0.4f * rs);
        const float vein = 0.7f + 0.3f * rs;
        const float rim = 2.0f * SafePow(av, 10.0f);
        const float shimmer = 0.7f + 0.3f * EvaluateScreensaverSimplexNoise3D(ue * 7.0f - t * 0.25f, v * 9.0f, static_cast<float>(k) * 3.7f);
        col = (c * (glow * vein * shimmer + rim * (0.4f + 0.6f * SmoothStepF(0.0f, 0.3f, ue)))
             + Lerp3({ 0.45f, 1.0f, 0.75f }, { 0.6f, 0.95f, 1.0f }, av) * (pr * 1.6f))
             * (SmoothStepF(1.0f, 0.94f, ue) * 0.3f * (0.15f + 0.85f * SmoothStepF(0.0f, 0.18f, ue)));
        wid = 0.0045f + 0.004f * rs;
    }
    else if (pid < n1)
    {
        const float fi = static_cast<float>(pid - n0) + 0.5f;
        const float rr = std::sqrt(fi / static_cast<float>(ND)), th = fi * 2.399963f + t * 0.01f, Rd = 0.62f;
        a = { rr * Rd * std::cos(th), 0.34f * std::sqrt(std::max(1.0f - rr * rr, 0.0f)) + 0.03f, rr * Rd * std::sin(th) };
        b = a;
        const Vec3f n = Normalize3({ a.x, (a.y - 0.03f) * 3.4f, a.z });
        const float light = 0.35f + 0.65f * std::max(Dot3(n, Normalize3({ -0.3f, 0.9f, 0.4f })), 0.0f);
        const float pulse = 0.8f + 0.2f * std::sin(rr * 26.0f - t * 1.2f) + 2.2f * BlossomPulse(rr * Rd, t);
        col = Lerp3({ 0.1f, 0.45f, 0.7f }, { 0.3f, 1.0f, 0.75f }, SmoothStepF(0.85f, 0.2f, rr)) * (light * pulse * 0.9f);
        wid = 0.016f;
        return;
    }
    else if (pid < n2)
    {
        const int32_t i = pid - n1, halfN = NR / 2;
        const bool second = i >= halfN;
        const int32_t ii = second ? i - halfN : i;
        const float rad = second ? 0.74f : 0.69f, spin = second ? -0.08f : 0.11f, tilt = second ? 0.025f : 0.018f;
        const int32_t nodes = 56, lineSegs = halfN - nodes;
        auto ringP = [&](float th) -> Vec3f { return { rad * std::cos(th), 0.07f + tilt * std::sin(th * 2.0f + t * 0.3f), rad * std::sin(th) }; };
        if (ii < lineSegs)
        {
            a = ringP(static_cast<float>(ii) / static_cast<float>(lineSegs) * kTau + t * spin);
            b = ringP(static_cast<float>(ii + 1) / static_cast<float>(lineSegs) * kTau + t * spin);
            col = Vec3f { 0.6f, 1.0f, 0.9f } * (0.55f + 1.5f * BlossomPulse(rad, t));
            wid = 0.004f;
        }
        else
        {
            const float t0 = static_cast<float>(ii - lineSegs) / static_cast<float>(nodes) * kTau + t * spin;
            a = ringP(t0); b = a;
            col = Vec3f { 0.85f, 1.0f, 0.95f } * (0.9f + 0.5f * std::sin(t * 2.0f + t0 * 5.0f) + 2.0f * BlossomPulse(rad, t));
            wid = 0.022f;
        }
        return;
    }
    else if (pid < n3)
    {
        const int32_t i = pid - n2;
        const float t0 = static_cast<float>(i) / 400.0f, t1 = static_cast<float>(i + 1) / 400.0f;
        auto bez = [&](float u) -> Vec3f
        {
            return Bezier3({ 0.72f, 0.1f, 0.1f }, { 1.8f, 0.2f, 0.9f }, { 3.0f, 0.9f, -0.2f }, { 5.5f, 2.6f, -1.4f }, u)
                 + Vec3f { 0.0f, 0.06f * std::sin(u * 9.0f + t * 0.7f), 0.0f };
        };
        a = bez(t0); b = bez(t1);
        const float te = LerpF(t0, t1, endW);
        const float pulse = GaussianPulse(FractF(te * 1.5f - t * 0.12f) - 0.5f, 0.03f) * 3.0f;
        col = Vec3f { 0.55f, 1.0f, 0.95f } * ((0.5f + pulse) * SmoothStepF(0.0f, 0.04f, te));
        wid = 0.006f;
        return;
    }
    else if (pid < n4)
    {
        const uint32_t ui = static_cast<uint32_t>(pid - n3);
        if (SampleScreensaverRandomUnit(ui, 1u) < 0.45f)
        {
            const int32_t k = static_cast<int32_t>(SampleScreensaverRandomUnit(ui, 2u) * static_cast<float>(NP));
            const float u = SafePow(SampleScreensaverRandomUnit(ui, 3u), 0.8f);
            const float v = SampleScreensaverRandomUnit(ui, 4u) * 2.0f - 1.0f;
            PK = k; PUV = { u, v, u, v }; PM = 1; PX = 0.02f + 0.05f * SampleScreensaverRandomUnit(ui, 5u);
            const float tw = 0.4f + 0.6f * SafePow(0.5f + 0.5f * std::sin(t * (1.0f + 2.0f * SampleScreensaverRandomUnit(ui, 6u)) + SampleScreensaverRandomUnit(ui, 7u) * 40.0f), 4.0f);
            col = Lerp3(green, { 0.6f, 1.0f, 0.7f }, SampleScreensaverRandomUnit(ui, 8u)) * ((tw + 2.5f * BlossomPulse(0.6f + u * 2.75f, t)) * 0.55f);
            wid = 0.008f + 0.008f * SampleScreensaverRandomUnit(ui, 9u);
        }
        else
        {
            Vec3f stemAnchor = (RandomVec3(ui, 10u) - 0.5f) * Vec3f { 9.0f, 4.5f, 9.0f } + Vec3f { 0.0f, 1.0f, 0.0f };
            const float sp = 0.03f + 0.05f * SampleScreensaverRandomUnit(ui, 13u);
            const float yWrap = stemAnchor.y + t * sp + 2.25f;
            stemAnchor.y = (yWrap - 4.5f * std::floor(yWrap / 4.5f)) - 1.25f;
            stemAnchor = stemAnchor + Vec3f {
                EvaluateScreensaverSimplexNoise3D(stemAnchor.x * 0.4f + t * 0.05f, stemAnchor.y * 0.4f + t * 0.05f, stemAnchor.z * 0.4f + t * 0.05f),
                EvaluateScreensaverSimplexNoise3D(stemAnchor.x * 0.4f + 7.0f + t * 0.05f, stemAnchor.y * 0.4f + 7.0f + t * 0.05f, stemAnchor.z * 0.4f + 7.0f + t * 0.05f),
                EvaluateScreensaverSimplexNoise3D(stemAnchor.x * 0.4f + 13.0f, stemAnchor.y * 0.4f + 13.0f, stemAnchor.z * 0.4f + 13.0f)
            } * 0.25f;
            a = stemAnchor; b = stemAnchor;
            col = Lerp3(green, cyan, SampleScreensaverRandomUnit(ui, 14u)) * ((0.25f + 0.9f * SafePow(SampleScreensaverRandomUnit(ui, 15u), 4.0f)) * 0.55f);
            wid = 0.01f + 0.02f * SampleScreensaverRandomUnit(ui, 16u);
            return;
        }
    }
    else if (pid < n5)
    {
        const TrailSample T = EvaluateTrail(pid - n4, 2, 10, 0.075f, 0.16f, t, endW);
        const int32_t k = T.PathIndex / NG, lane = T.PathIndex - k * NG;
        const float v = ((static_cast<float>(lane) + SampleScreensaverRandomUnit(static_cast<uint32_t>(T.PathIndex), 9u)) / static_cast<float>(NG) * 2.0f - 1.0f) * 0.97f;
        PK = k; PUV = { T.StartS, v, T.EndS, v };
        const float se = LerpF(T.StartS, T.EndS, endW);
        const Vec3f c = Lerp3(Lerp3({ 0.5f, 1.0f, 0.65f }, cyan, SmoothStepF(0.5f, 1.0f, std::fabs(v))), { 0.85f, 1.0f, 0.95f }, SafePow(T.Br, 3.0f));
        col = c * (T.Br * (0.9f + 1.2f * BlossomPulse(0.6f + se * 2.75f, t)) * 0.9f);
        wid = 0.007f;
    }
    else if (pid < n6)
    {
        const uint32_t ui = static_cast<uint32_t>(pid - n5);
        const int32_t k = static_cast<int32_t>(SampleScreensaverRandomUnit(ui, 1u) * static_cast<float>(NP));
        const float u = LerpF(0.45f, 1.0f, std::sqrt(SampleScreensaverRandomUnit(ui, 2u)));
        float v = (SampleScreensaverRandomUnit(ui, 3u) < 0.5f) ? -1.0f : 1.0f;
        if (u > 0.92f) v *= SampleScreensaverRandomUnit(ui, 4u);
        const float age = FractF(SampleScreensaverRandomUnit(ui, 5u) + t * (0.05f + 0.06f * SampleScreensaverRandomUnit(ui, 6u)));
        PK = k; PUV = { u, v, u, v }; PM = 2; PX = age;
        col = Lerp3({ 0.6f, 1.0f, 0.8f }, green, age) * (SafePow(1.0f - age, 2.0f) * SmoothStepF(0.0f, 0.04f, age) * (1.0f - 0.6f * endW) * 0.8f);
        wid = 0.007f;
    }

    if (PK < 0) return;
    a = BlossomPetal(static_cast<float>(NP), PK, PUV.x, PUV.y, t);
    if (PM == 1) { a.y += PX; b = a; }
    else if (PM == 2)
    {
        const Vec3f E = a;
        const Vec3f curl {
            EvaluateScreensaverSimplexNoise3D(E.x * 1.2f + 3.0f + t * 0.04f, E.y * 1.2f + 3.0f + t * 0.04f, E.z * 1.2f + 3.0f + t * 0.04f),
            EvaluateScreensaverSimplexNoise3D(E.x * 1.2f + 11.0f + t * 0.04f, E.y * 1.2f + 11.0f + t * 0.04f, E.z * 1.2f + 11.0f + t * 0.04f),
            EvaluateScreensaverSimplexNoise3D(E.x * 1.2f + 19.0f, E.y * 1.2f + 19.0f, E.z * 1.2f + 19.0f)
        };
        const Vec3f drift = curl * 0.55f + Vec3f { 0.0f, 0.6f, 0.0f };
        a = E + drift * PX;
        b = E + drift * std::max(PX - 0.035f, 0.0f);
    }
    else b = BlossomPetal(static_cast<float>(NP), PK, PUV.z, PUV.w, t);
}

inline Vec3f SilkF(float u, float v, float t, Vec3f& outNn) noexcept
{
    const float x = (u - 0.5f) * 8.4f;
    const float tw = 1.35f * std::sin(0.55f * x + 0.32f * t) + 0.75f * std::sin(1.2f * x - 0.24f * t + 1.0f);
    const float W = 0.62f + 0.24f * std::sin(0.8f * x + 0.2f * t + 2.0f);
    const Vec3f c { x, 0.38f * std::sin(0.72f * x + 0.42f * t) + 0.12f * std::sin(1.9f * x - 0.3f * t), 0.5f * std::sin(0.48f * x - 0.28f * t) };
    const Vec3f bn { 0.0f, std::cos(tw), std::sin(tw) };
    outNn = { 0.0f, -std::sin(tw), std::cos(tw) };
    const float fold = 0.15f * std::sin(v * 3.3f + x * 1.7f - t * 0.55f) + 0.24f * EvaluateScreensaverSimplexNoise3D(x * 0.65f, v * 1.25f, t * 0.11f);
    return c + bn * (v * W) + outNn * (fold * (0.35f + 0.65f * std::fabs(v)));
}

inline Vec3f SilkP(float u, float v, float t) noexcept { Vec3f dummy; return SilkF(u, v, t, dummy); }

inline Vec3f SilkSheen(const Vec3f& camEye, Vec3f p, Vec3f N, float u, float v, float t, float& outLum) noexcept
{
    const Vec3f V = Normalize3(camEye - p);
    float nv = Dot3(N, V);
    if (nv < 0.0f) { N = -N; nv = -nv; }
    const float f = 1.0f - nv;
    const Vec3f L = Normalize3({ -0.45f, 0.8f, 0.45f });
    const float diff = std::max(Dot3(N, L), 0.0f);
    const float spec = SafePow(Dot3(Reflect3(-L, N), V), 22.0f);
    const float x = (u - 0.5f) * 8.4f;
    const float h = f * 0.95f + 0.22f * EvaluateScreensaverSimplexNoise3D(x * 0.3f, v * 0.9f, t * 0.05f) + 0.12f * v;
    Vec3f c = Lerp3({ 1.0f, 0.52f, 0.16f }, { 1.0f, 0.36f, 0.55f }, SmoothStepF(0.12f, 0.42f, h));
    c = Lerp3(c, { 0.32f, 0.42f, 1.0f }, SmoothStepF(0.42f, 0.75f, h));
    c = Lerp3(c, { 0.55f, 0.85f, 1.0f }, SmoothStepF(0.78f, 1.1f, h));
    outLum = 0.06f + 0.55f * diff + 0.9f * spec + 0.7f * SafePow(f, 3.0f);
    return c;
}

inline void EvalSilk(const ScreensaverSceneConfiguration& cfg, int32_t pid, float t, float endW, Vec3f& a, Vec3f& b, Vec3f& col, float& wid) noexcept
{
    const Vec3f camEye { cfg.Camera.EyeWorldMeters[0], cfg.Camera.EyeWorldMeters[1], cfg.Camera.EyeWorldMeters[2] };
    const int32_t VL = static_cast<int32_t>(cfg.Counts.A), SL = static_cast<int32_t>(cfg.Counts.B), ND = static_cast<int32_t>(cfg.Counts.C);
    if (pid < VL * SL)
    {
        const int32_t l = pid / SL, j = pid - l * SL;
        const uint32_t ul = static_cast<uint32_t>(l);
        const float rs = SampleScreensaverRandomUnit(ul, 1u);
        const float v  = ((static_cast<float>(l) + SampleScreensaverRandomUnit(ul, 2u)) / static_cast<float>(VL)) * 2.0f - 1.0f;
        const float u0 = static_cast<float>(j) / static_cast<float>(SL), u1 = static_cast<float>(j + 1) / static_cast<float>(SL);
        Vec3f nn;
        a = SilkF(u0, v, t, nn); b = SilkP(u1, v, t);
        const float ue = LerpF(u0, u1, endW);
        const Vec3f pe = endW > 0.5f ? b : a;
        const float e = 0.003f;
        const Vec3f N = Normalize3(Cross3(SilkP(ue + e, v, t) - SilkP(ue - e, v, t), SilkP(ue, v + e, t) - SilkP(ue, v - e, t)));
        float lum = 0.0f;
        const Vec3f c = SilkSheen(camEye, pe, N, ue, v, t, lum);
        const float x = (ue - 0.5f) * 8.4f;
        const float soft = 0.78f + 0.22f * EvaluateScreensaverSimplexNoise3D(x * 0.35f, v * 1.4f, t * 0.05f);
        const float edge = SmoothStepF(1.0f, 0.86f, std::fabs(v));
        const float ends = SmoothStepF(0.0f, 0.1f, ue) * SmoothStepF(1.0f, 0.9f, ue);
        col = c * (lum * soft * (0.85f + 0.15f * rs) * (0.35f + 0.65f * edge) * ends * 0.5f);
        wid = 0.0032f + 0.0018f * rs;
        return;
    }
    const int32_t i = pid - VL * SL;
    const uint32_t ui = static_cast<uint32_t>(i);
    if (i < ND)
    {
        const float u = SampleScreensaverRandomUnit(ui, 1u);
        const bool shed = SampleScreensaverRandomUnit(ui, 2u) < 0.6f;
        const float v = shed ? ((SampleScreensaverRandomUnit(ui, 3u) < 0.5f ? -1.0f : 1.0f) * (0.96f + 0.04f * SampleScreensaverRandomUnit(ui, 4u)))
                             : (SampleScreensaverRandomUnit(ui, 4u) * 2.0f - 1.0f);
        Vec3f nn;
        Vec3f p = SilkF(u, v, t, nn);
        const float e = 0.004f;
        const Vec3f N = Normalize3(Cross3(SilkP(u + e, v, t) - p, SilkP(u, v + e, t) - p));
        float lum = 0.0f;
        const Vec3f c = SilkSheen(camEye, p, N, u, v, t, lum);
        float age = FractF(SampleScreensaverRandomUnit(ui, 5u) + t * 0.07f * (0.5f + SampleScreensaverRandomUnit(ui, 6u)));
        if (shed)
        {
            const Vec3f drift = Vec3f {
                EvaluateScreensaverSimplexNoise3D(p.x * 0.8f + 3.0f + t * 0.04f, p.y * 0.8f + 3.0f + t * 0.04f, p.z * 0.8f + 3.0f + t * 0.04f),
                EvaluateScreensaverSimplexNoise3D(p.x * 0.8f + 11.0f + t * 0.04f, p.y * 0.8f + 11.0f + t * 0.04f, p.z * 0.8f + 11.0f + t * 0.04f),
                EvaluateScreensaverSimplexNoise3D(p.x * 0.8f + 19.0f, p.y * 0.8f + 19.0f, p.z * 0.8f + 19.0f)
            } * 0.9f;
            const float sv = (v >= 0.0f) ? 1.0f : -1.0f;
            p = p + (drift + Vec3f { -0.25f, 0.15f, 0.0f } + N * (sv * 0.3f)) * age;
        }
        else { p = p + N * (0.03f * (SampleScreensaverRandomUnit(ui, 7u) - 0.5f)); age = 0.3f; }
        a = p; b = p;
        const float tw = 0.5f + 0.5f * std::sin(t * 3.0f + SampleScreensaverRandomUnit(ui, 8u) * 40.0f);
        col = c * ((0.25f + lum) * (1.0f - age) * (0.4f + 0.6f * tw) * (shed ? 0.7f : 0.45f) * SmoothStepF(0.0f, 0.1f, u) * SmoothStepF(1.0f, 0.9f, u));
        wid = 0.007f + 0.01f * SafePow(SampleScreensaverRandomUnit(ui, 9u), 2.0f);
        return;
    }
    a = {}; b = {}; col = {}; wid = 0.0f;
}

// --- Botanical scenes 4..7 ---
inline Vec2f RimUv(float t, float ins) noexcept
{
    const Vec2f q = (t < 0.35f) ? Vec2f { t / 0.35f, -1.0f }
                  : (t < 0.65f) ? Vec2f { 1.0f, (t - 0.35f) / 0.3f * 2.0f - 1.0f }
                  :               Vec2f { 1.0f - (t - 0.65f) / 0.35f, 1.0f };
    return q * ins;
}

inline Vec3f RoseX(int32_t r, Vec3f p, float t) noexcept
{
    const float fr = static_cast<float>(r);
    const Vec3f c = (r == 0) ? Vec3f { -0.35f, 0.25f, 0.0f } : (r == 1) ? Vec3f { 2.4f, -0.45f, -1.3f } : Vec3f { -2.8f, -0.6f, -1.0f };
    const float s = (r == 0) ? 1.0f : (r == 1) ? 0.68f : 0.5f;
    const float bq = 0.85f + 0.07f * std::sin(t * 0.2f + fr * 2.0f);
    const float g  = 0.1f * std::sin(t * 0.15f + fr * 1.7f) + ((r == 1) ? -0.25f : (r == 2) ? 0.3f : 0.0f);
    return c + RotZ(RotX(p * s, bq), g);
}
inline Vec3f TulipX(int32_t f, Vec3f p, float t) noexcept
{
    const float fr = static_cast<float>(f);
    const Vec3f c { -3.3f + 1.65f * fr, -0.25f + 0.3f * std::sin(fr * 2.3f + 0.5f), (f == 2) ? 0.3f : -0.5f * std::fabs(std::sin(fr * 1.7f)) };
    const float s = 0.8f + 0.13f * std::sin(fr * 3.1f);
    const float bq = 0.3f + 0.05f * std::sin(t * 0.3f + fr);
    const float g  = -0.07f * (fr - 2.0f) + 0.07f * std::sin(t * 0.35f + fr * 1.3f);
    return c + RotZ(RotX(p * s, bq), g);
}
inline Vec3f TulipPal(int32_t f) noexcept
{
    return (f == 0) ? Vec3f { 1.0f, 0.1f, 0.16f } : (f == 1) ? Vec3f { 1.0f, 0.42f, 0.06f }
         : (f == 2) ? Vec3f { 1.0f, 0.18f, 0.52f } : (f == 3) ? Vec3f { 1.0f, 0.75f, 0.12f } : Vec3f { 0.72f, 0.25f, 1.0f };
}
inline Vec3f LilyX(int32_t r, Vec3f p, float t) noexcept
{
    const float fr = static_cast<float>(r);
    const Vec3f c = (r == 0) ? Vec3f { -0.5f, 0.15f, 0.0f } : (r == 1) ? Vec3f { 2.5f, -0.35f, -1.2f } : Vec3f { -3.0f, -0.4f, -1.1f };
    const float s = (r == 0) ? 1.0f : (r == 1) ? 0.74f : 0.6f;
    const float bq = 0.8f + 0.07f * std::sin(t * 0.2f + fr * 2.0f);
    const float g  = 0.08f * std::sin(t * 0.15f + fr * 1.7f) + ((r == 1) ? -0.3f : (r == 2) ? 0.3f : 0.0f);
    return c + RotZ(RotX(p * s, bq), g);
}

inline Vec3f BotanicalStem(int32_t sp, int32_t k, float s, float t) noexcept
{
    if (sp == 0)
    {
        const float fr = static_cast<float>(k);
        const Vec3f top = RoseX(k, { 0.0f, -0.05f, 0.0f }, t), p2 = RoseX(k, { 0.12f * std::sin(fr * 2.0f + 1.0f), -1.5f, 0.0f }, t);
        const Vec3f p1 { top.x + (k == 1 ? -0.6f : 0.5f), -3.0f, top.z + 0.4f }, p0 { top.x + (k == 2 ? 0.5f : 0.2f), -4.9f, top.z + 0.7f };
        return Bezier3(p0, p1, p2, top, s) + Vec3f { 0.08f * std::sin(t * 0.3f + s * 3.0f + fr), 0.0f, 0.05f * std::cos(t * 0.25f + s * 2.0f) } * s;
    }
    if (sp == 1)
    {
        const float fr = static_cast<float>(k);
        const Vec3f top = TulipX(k, { 0.0f, -0.05f, 0.0f }, t), p2 = TulipX(k, { 0.0f, -1.3f, 0.0f }, t);
        const Vec3f p1 { top.x * 0.92f + 0.2f * std::sin(fr * 2.0f), -3.0f, top.z + 0.2f }, p0 { top.x * 0.85f, -5.0f, top.z + 0.3f };
        return Bezier3(p0, p1, p2, top, s);
    }
    if (sp == 2)
    {
        const float fr = static_cast<float>(k);
        const Vec3f top = LilyX(k, { 0.0f, -0.05f, 0.0f }, t), p2 = LilyX(k, { 0.1f * std::sin(fr * 2.0f + 1.0f), -1.5f, 0.0f }, t);
        const Vec3f p1 { top.x + (k == 1 ? -0.6f : 0.5f), -3.0f, top.z + 0.4f }, p0 { top.x + (k == 2 ? 0.5f : 0.2f), -4.9f, top.z + 0.7f };
        return Bezier3(p0, p1, p2, top, s) + Vec3f { 0.08f * std::sin(t * 0.3f + s * 3.0f + fr), 0.0f, 0.05f * std::cos(t * 0.25f + s * 2.0f) } * s;
    }
    auto mainB = [](float u) -> Vec3f { return Bezier3({ -6.2f, -2.6f, -0.8f }, { -3.0f, -1.0f, 0.3f }, { 0.2f, 0.2f, -0.2f }, { 4.6f, 1.3f, -1.0f }, u); };
    const Vec3f sway { 0.0f, 0.05f * std::sin(t * 0.35f + s * 2.0f + static_cast<float>(k)), 0.04f * std::cos(t * 0.3f + s * 2.5f) };
    if (k == 0) return mainB(s) + sway * s;
    const float sk = (k == 1) ? 0.38f : (k == 2) ? 0.6f : 0.8f;
    const Vec3f o = mainB(sk) + sway * sk;
    const Vec3f e = (k == 1) ? Vec3f { -0.9f, 1.9f, 0.5f } : (k == 2) ? Vec3f { 1.3f, -1.3f, 0.7f } : Vec3f { 1.5f, 1.4f, 0.5f };
    return Bezier3(o, o + e * 0.35f + Vec3f { 0.0f, 0.0f, 0.2f }, o + e * 0.75f + Vec3f { 0.15f, -0.1f, 0.0f }, o + e, s) + sway * (s * 1.5f);
}

inline Vec3f BotanicalGeom(int32_t sp, int32_t K, int32_t F, int32_t I, Vec2f q, int32_t sf, float t) noexcept
{
    if (K == 0)
    {
        const float u = q.x, v = q.y;
        if (sp == 0)
        {
            const float ti = (static_cast<float>(I) + 0.5f) / 30.0f, fr = static_cast<float>(F);
            const float initialOpen = (F == 0) ? 1.0f : (F == 1) ? 0.8f : 0.34f;
            const float op = initialOpen * (0.86f + 0.14f * std::sin(t * 0.17f - ti * 2.5f + fr * 1.7f));
            const float phi = static_cast<float>(I) * 2.39996f + fr * 1.3f + t * 0.02f * (F == 1 ? -1.0f : 1.0f);
            const float uu = u * (1.0f - 0.2f * v * v);
            const float L = 0.42f + 0.7f * SafePow(ti, 0.8f);
            const float th = LerpF(0.05f, 0.98f, SafePow(ti, 1.6f) * op);
            const float curl = SmoothStepF(0.25f, 1.0f, ti) * op;
            const float am = th + curl * uu * uu * 0.62f;
            const float Ah = LerpF(1.55f, 0.78f, SafePow(ti, 0.8f)) * (0.42f + 0.58f * SmoothStepF(0.0f, 0.65f, uu));
            const float ruff = (0.02f * std::sin(v * 7.0f + uu * 5.0f + t * 0.5f + static_cast<float>(I)) + 0.01f * std::sin(v * 15.0f - t * 0.7f)) * uu * (0.3f + ti);
            const float rho = 0.012f + 0.11f * ti * op + std::sin(am) * uu * L + curl * 0.12f * v * v * uu * uu + ruff;
            const float y = std::cos(am) * uu * L - curl * 0.05f * v * v * uu * uu;
            const float ang = phi + v * Ah;
            return RoseX(F, { std::cos(ang) * rho, y, std::sin(ang) * rho }, t);
        }
        if (sp == 1)
        {
            const float fr = static_cast<float>(F), w = (I < 3) ? 0.0f : 1.0f;
            const int32_t k = (I < 3) ? I : I - 3;
            const float op = 0.12f + 0.12f * std::sin(t * 0.16f + fr * 1.9f);
            const float phi = static_cast<float>(k) * kTau / 3.0f + w * kPi / 3.0f + fr * 0.9f;
            const float uu = u * (1.0f - 0.3f * SafePow(std::fabs(v), 1.6f));
            const float L = 1.0f - 0.06f * w;
            float rho = L * ((0.04f + 0.36f * SafePow(std::sin(kPi * (0.06f + 0.74f * uu)), 0.9f)) * (1.0f - 0.1f * w) + op * uu * uu * uu * 0.55f);
            rho += 0.012f * std::sin(v * 6.0f + t * 0.6f + static_cast<float>(I)) * uu;
            const float Ah = kPi / 3.0f * (1.12f - 0.12f * w) * (0.45f + 0.55f * SmoothStepF(0.0f, 0.3f, uu));
            const float ang = phi + v * Ah;
            return TulipX(F, { std::cos(ang) * rho, uu * L - 0.05f, std::sin(ang) * rho }, t);
        }
        if (sp == 2)
        {
            const float w = static_cast<float>(I - (I / 2) * 2), L = 1.25f - 0.08f * w, phi = static_cast<float>(I) * kTau / 6.0f + static_cast<float>(F) * 0.7f;
            const float initialOpen = (F == 0) ? 1.0f : (F == 1) ? 0.85f : 0.22f;
            auto lilAm = [&](float uu) -> float
            {
                const float op = initialOpen * (0.88f + 0.12f * std::sin(t * 0.18f + static_cast<float>(F) * 1.3f + static_cast<float>(I) * 0.4f));
                return LerpF(0.1f, 0.4f + 1.9f * SmoothStepF(0.15f, 1.0f, uu), op);
            };
            Vec2f march { 0.03f, 0.0f };
            const float du = u / 7.0f;
            for (int kk = 0; kk < 7; ++kk)
            {
                const float am = lilAm((static_cast<float>(kk) + 0.5f) * du);
                march.x += std::sin(am) * du * L;
                march.y += std::cos(am) * du * L;
            }
            const float amE = lilAm(u);
            const Vec3f R { std::cos(phi), 0.0f, std::sin(phi) }, Tn { -std::sin(phi), 0.0f, std::cos(phi) }, Y { 0.0f, 1.0f, 0.0f };
            const Vec3f Nr = R * std::cos(amE) - Y * std::sin(amE);
            const float wdt = 0.24f * L * (1.0f - 0.35f * w) * SafePow(std::sin(kPi * std::min(u * 0.96f + 0.04f, 1.0f)), 0.75f) * (1.0f - 0.2f * u);
            const float wave = 0.035f * std::sin(u * 22.0f + t * 0.7f + static_cast<float>(I)) * SafePow(std::fabs(v), 4.0f) * u;
            return LilyX(F, R * march.x + Y * march.y + Tn * (v * wdt) + Nr * (0.35f * std::fabs(v) * wdt + wave), t);
        }
        const uint32_t uf = static_cast<uint32_t>(F);
        const int32_t kk = F - (F / 4) * 4;
        const float ss = (kk == 0) ? (0.22f + 0.76f * SampleScreensaverRandomUnit(uf, 21u)) : (0.3f + 0.7f * SampleScreensaverRandomUnit(uf, 21u));
        const Vec3f C = BotanicalStem(3, kk, ss, t) + (RandomVec3(uf, 22u) - 0.5f) * Vec3f { 0.32f, 0.32f, 0.25f } + Vec3f { 0.0f, 0.0f, 0.1f };
        const Vec3f N = Normalize3((RandomVec3(uf, 25u) - 0.5f) * 1.6f + Vec3f { 0.0f, 0.25f, 1.0f });
        const Vec3f X = Normalize3(Cross3(N, { 0.0f, 1.0f, 0.0f })), Yv = Cross3(X, N);
        const float sc = 0.27f + 0.11f * SampleScreensaverRandomUnit(uf, 28u), fr = static_cast<float>(F);
        const float uu = u * (1.0f - 0.14f * std::exp(-v * v * 30.0f) - 0.12f * v * v);
        const float phi = static_cast<float>(I) * kTau / 5.0f + fr * 1.37f + 0.1f * std::sin(t * 0.3f + fr);
        const float op = 0.85f + 0.15f * std::sin(t * 0.25f + fr * 2.1f);
        const float am = LerpF(0.55f, 1.25f, op) + 0.25f * uu - 0.07f * std::sin(t * 1.1f + fr + static_cast<float>(I)) * uu;
        const float Ah = 0.62f * (0.35f + 0.65f * SmoothStepF(0.0f, 0.55f, uu));
        const float ang = phi + v * Ah, rho = 0.06f + std::sin(am) * uu, h = std::cos(am) * uu;
        return C + ((X * std::cos(ang) + Yv * std::sin(ang)) * rho + N * h) * sc;
    }
    if (K == 1)
    {
        const float s = q.x;
        if (sp == 1) { const float a = static_cast<float>(I) * kTau / 6.0f; return TulipX(F, { std::cos(a) * 0.08f * s, 0.4f * s, std::sin(a) * 0.08f * s }, t); }
        if (sp == 2)
        {
            const float op = LerpF(0.35f, 1.0f, (F == 0) ? 1.0f : (F == 1) ? 0.85f : 0.22f);
            if (I == 6) return LilyX(F, { 0.05f * s, 1.0f * s * op, 0.03f * std::sin(s * 3.0f) }, t);
            const float a = static_cast<float>(I) * kTau / 6.0f + 0.5f + static_cast<float>(F) * 0.7f;
            return LilyX(F, Vec3f { std::cos(a), 0.0f, std::sin(a) } * (0.03f + 0.42f * s * op) + Vec3f { 0.0f, (0.95f * s - 0.25f * s * s) * op, 0.0f }, t);
        }
        if (sp == 3)
        {
            const uint32_t uf = static_cast<uint32_t>(F);
            const int32_t kk = F - (F / 4) * 4;
            const float ss = (kk == 0) ? (0.22f + 0.76f * SampleScreensaverRandomUnit(uf, 21u)) : (0.3f + 0.7f * SampleScreensaverRandomUnit(uf, 21u));
            const Vec3f C = BotanicalStem(3, kk, ss, t) + (RandomVec3(uf, 22u) - 0.5f) * Vec3f { 0.32f, 0.32f, 0.25f } + Vec3f { 0.0f, 0.0f, 0.1f };
            const Vec3f N = Normalize3((RandomVec3(uf, 25u) - 0.5f) * 1.6f + Vec3f { 0.0f, 0.25f, 1.0f });
            const Vec3f X = Normalize3(Cross3(N, { 0.0f, 1.0f, 0.0f })), Yv = Cross3(X, N);
            const float a = static_cast<float>(I) * kTau / 8.0f + static_cast<float>(F);
            const float sc = 0.27f + 0.11f * SampleScreensaverRandomUnit(uf, 28u);
            return C + (N * std::cos(0.5f) + (X * std::cos(a) + Yv * std::sin(a)) * std::sin(0.5f)) * (s * 0.6f * sc);
        }
        return {};
    }
    if (K == 2)
    {
        const float s = q.x;
        const Vec3f c = BotanicalStem(sp, F, s, t);
        const Vec3f T = Normalize3(BotanicalStem(sp, F, std::min(s + 0.01f, 1.0f), t) - BotanicalStem(sp, F, std::max(s - 0.01f, 0.0f), t));
        const Vec3f N = Normalize3(Cross3(T, std::fabs(T.z) < 0.9f ? Vec3f { 0.0f, 0.0f, 1.0f } : Vec3f { 1.0f, 0.0f, 0.0f }));
        const Vec3f B = Cross3(T, N);
        const float ang = static_cast<float>(I) / static_cast<float>(sf) * kTau + s * 5.0f + static_cast<float>(F) * 1.7f;
        float r = 0.0f;
        if (sp == 0)      r = 0.058f * ((F == 0) ? 1.0f : (F == 1) ? 0.68f : 0.5f) * (1.0f - 0.35f * s);
        else if (sp == 1) r = 0.036f * (0.8f + 0.13f * std::sin(static_cast<float>(F) * 3.1f)) * (1.0f - 0.3f * s);
        else if (sp == 2) r = 0.04f  * ((F == 0) ? 1.0f : (F == 1) ? 0.74f : 0.6f) * (1.0f - 0.35f * s);
        else              r = (F == 0) ? (0.075f * (1.0f - 0.55f * s) + 0.012f) : (0.035f * (1.0f - 0.7f * s) + 0.008f);
        return c + (N * std::cos(ang) + B * std::sin(ang)) * (r * (0.75f + 0.25f * std::sin(static_cast<float>(I) * 2.7f)));
    }
    const float u = q.x, v = q.y;
    if (sp == 0)
    {
        const int32_t r = F / 2, l = F - r * 2;
        const float sc = (r == 0) ? 1.0f : (r == 1) ? 0.68f : 0.5f;
        const float side = ((l == 0) ? 1.0f : -1.0f) * ((r == 1) ? -1.0f : 1.0f), sl = (l == 0) ? 0.48f : 0.66f;
        const Vec3f stemAnchor = BotanicalStem(0, r, sl, t), Y { 0.0f, 1.0f, 0.0f };
        const Vec3f dir = Normalize3({ side, 0.5f + 0.08f * std::sin(t * 0.4f + static_cast<float>(r + l)), 0.35f });
        const Vec3f perp = Normalize3(Cross3(dir, Y)), up = Normalize3(Cross3(perp, dir));
        const float Ll = 0.8f * sc, w = 0.3f * sc * SafePow(std::sin(kPi * u), 0.8f) * (1.0f - 0.3f * u);
        const float flutter = 0.04f * std::sin(t * 0.9f + u * 4.0f + static_cast<float>(l) * 2.0f) * u;
        return stemAnchor + dir * (u * Ll) + perp * (v * w) + up * (std::fabs(v) * w * 0.4f + flutter) - Y * (0.3f * u * u * Ll);
    }
    if (sp == 1)
    {
        const int32_t f = F / 2, ll = F - f * 2;
        const float side = (ll == 0) ? 1.0f : -1.0f, sc = 0.8f + 0.13f * std::sin(static_cast<float>(f) * 3.1f);
        const Vec3f stemAnchor = BotanicalStem(1, f, 0.28f + 0.1f * static_cast<float>(ll), t);
        const Vec3f dir = Normalize3({ side * 0.42f, 1.0f, 0.3f }), perp = Normalize3(Cross3(dir, { 0.0f, 0.0f, 1.0f })), up = Normalize3(Cross3(perp, dir));
        const float Ll = 2.3f * sc, w = 0.26f * sc * SafePow(std::sin(kPi * u), 0.7f) * (1.0f - 0.3f * u);
        const float flutter = 0.05f * std::sin(t * 0.7f + u * 3.0f + static_cast<float>(F) * 1.7f) * u;
        return stemAnchor + dir * (u * Ll) + perp * (v * w) + up * (std::fabs(v) * w * 0.5f + flutter) + Vec3f { side * 0.35f, -0.5f, 0.0f } * (u * u * Ll * 0.6f);
    }
    if (sp == 2)
    {
        const int32_t f = F / 4, k = F - f * 4;
        const float sc = (f == 0) ? 1.0f : (f == 1) ? 0.74f : 0.6f, a = static_cast<float>(k) * 2.2f + static_cast<float>(f);
        const Vec3f stemAnchor = BotanicalStem(2, f, 0.3f + 0.13f * static_cast<float>(k), t), Y { 0.0f, 1.0f, 0.0f };
        const Vec3f dir = Normalize3({ std::cos(a) * 0.9f, 0.55f, std::sin(a) * 0.5f + 0.35f }), perp = Normalize3(Cross3(dir, Y)), up = Normalize3(Cross3(perp, dir));
        const float Ll = 0.8f * sc, w = 0.11f * sc * SafePow(std::sin(kPi * u), 0.8f);
        const float flutter = 0.03f * std::sin(t * 0.9f + u * 4.0f + static_cast<float>(F)) * u;
        return stemAnchor + dir * (u * Ll) + perp * (v * w) + up * (std::fabs(v) * w * 0.4f + flutter) - Y * (0.28f * u * u * Ll);
    }
    const uint32_t ul = static_cast<uint32_t>(F);
    const int32_t k = 1 + F - (F / 3) * 3;
    const Vec3f stemAnchor = BotanicalStem(3, k, 0.5f + 0.45f * SampleScreensaverRandomUnit(ul, 40u), t), Y { 0.0f, 1.0f, 0.0f };
    const Vec3f dir = Normalize3(RandomVec3(ul, 41u) - 0.5f + Vec3f { 0.3f, 0.3f, 0.6f }), perp = Normalize3(Cross3(dir, Y)), up = Normalize3(Cross3(perp, dir));
    const float Ll = 0.5f, w = 0.17f * SafePow(std::sin(kPi * u), 0.8f);
    return stemAnchor + dir * (u * Ll) + perp * (v * w) + up * (std::fabs(v) * w * 0.4f + 0.03f * std::sin(t * 1.1f + u * 4.0f + static_cast<float>(F)) * u);
}

inline void EvalFlower(const ScreensaverSceneConfiguration& cfg, int32_t sp, int32_t pid, float t, float endW, Vec3f& a, Vec3f& b, Vec3f& col, float& wid) noexcept
{
    const int32_t NF = (sp == 0) ? 3 : (sp == 1) ? 5 : (sp == 2) ? 3 : 28;
    const int32_t NPET = (sp == 0) ? 30 : (sp == 1) ? 6 : (sp == 2) ? 6 : 5;
    const int32_t NST = (sp == 0) ? 3 : (sp == 1) ? 5 : (sp == 2) ? 3 : 4;
    const int32_t NLF = (sp == 0) ? 6 : (sp == 1) ? 10 : (sp == 2) ? 12 : 8;
    const int32_t NSTA = (sp == 0) ? 0 : (sp == 1) ? 6 : (sp == 2) ? 7 : 8;

    const float trailK = (sp == 0) ? 0.6f : 0.55f;
    const float dustK  = (sp == 0) ? 0.5f : (sp == 1) ? 0.42f : (sp == 2) ? 0.4f : 0.45f;
    const float rimK   = (sp == 0) ? 0.36f : (sp == 1) ? 0.28f : (sp == 2) ? 0.3f : 0.34f;
    const float anther = (sp == 0) ? 0.02f : (sp == 1) ? 0.018f : (sp == 2) ? 0.03f : 0.014f;
    const float moteDir = (sp == 3) ? -1.0f : 1.0f;
    const float shedDot = (sp == 3) ? 1.0f : 0.0f;
    const Vec3f stemC = (sp == 0) ? Vec3f { 0.15f, 0.95f, 0.65f } : (sp == 1) ? Vec3f { 0.3f, 0.95f, 0.45f } : (sp == 2) ? Vec3f { 0.25f, 0.95f, 0.5f } : Vec3f { 0.85f, 0.5f, 0.4f };
    const Vec3f leafC = (sp == 0) ? Vec3f { 0.15f, 0.95f, 0.65f } : (sp == 1) ? Vec3f { 0.32f, 0.95f, 0.5f } : (sp == 2) ? Vec3f { 0.28f, 0.95f, 0.5f } : Vec3f { 0.4f, 0.95f, 0.55f };
    const Vec3f moteB = (sp == 1 || sp == 3) ? Vec3f { 11.0f, 6.0f, 7.0f } : Vec3f { 10.0f, 6.0f, 7.0f };
    const Vec3f moteO = (sp == 1) ? Vec3f { 0.0f, 0.0f, -0.8f } : (sp == 3) ? Vec3f { 0.0f, 0.0f, -0.5f } : Vec3f { 0.0f, 0.2f, -0.5f };
    const Vec3f moteC1 = (sp == 0) ? Vec3f { 1.0f, 0.75f, 0.4f } : (sp == 1) ? Vec3f { 1.0f, 0.85f, 0.45f } : (sp == 2) ? Vec3f { 1.0f, 0.6f, 0.35f } : Vec3f { 1.0f, 0.6f, 0.8f };
    const Vec3f moteC2 = (sp == 0) ? Vec3f { 1.0f, 0.5f, 0.7f }  : (sp == 1) ? Vec3f { 0.6f, 1.0f, 0.8f }   : (sp == 2) ? Vec3f { 1.0f, 0.85f, 0.95f } : Vec3f { 1.0f, 0.85f, 0.9f };

    constexpr int32_t SG = 18, RLN = 3, RSG = 36, SSG = 60, STP = 3, LL = 16, LSG = 16;
    const int32_t LG = static_cast<int32_t>(cfg.Counts.A), LT = static_cast<int32_t>(cfg.Counts.B);
    const int32_t ND = static_cast<int32_t>(cfg.Counts.C), RTP = static_cast<int32_t>(cfg.Counts.D);
    const int32_t NE = static_cast<int32_t>(cfg.Counts.E), NM = static_cast<int32_t>(cfg.Counts.F), SF = static_cast<int32_t>(cfg.Counts.G);
    const int32_t nP = NF * NPET;
    const int32_t n0 = nP * LG * SG, n1 = n0 + nP * LT * 16, n2 = n1 + ND, n3 = n2 + nP * RLN * RSG;
    const int32_t n4 = n3 + nP * RTP * 10, n5 = n4 + NF * NSTA * 15, n6 = n5 + NST * SF * SSG;
    const int32_t n7 = n6 + NST * SF * STP * 8, n8 = n7 + NLF * LL * LSG, n9 = n8 + NLF * LL * 16;
    const int32_t n10 = n9 + NE, n11 = n10 + NM;

    auto petalCol = [&](int32_t f, int32_t i, float u, float rim) -> Vec3f
    {
        if (sp == 0)
        {
            const float ti = (static_cast<float>(i) + 0.5f) / 30.0f;
            const Vec3f deep = (f == 2) ? Vec3f { 0.55f, 0.08f, 0.6f } : Vec3f { 0.85f, 0.06f, 0.32f };
            return Lerp3(Lerp3(deep, { 1.0f, 0.36f, 0.58f }, SmoothStepF(0.0f, 0.8f, u)), { 1.0f, 0.78f, 0.86f }, rim) * (1.0f + 0.35f * (1.0f - ti));
        }
        if (sp == 1)
        {
            const Vec3f c = Lerp3({ 1.0f, 0.85f, 0.3f }, TulipPal(f), SmoothStepF(0.0f, 0.25f, u));
            return Lerp3(c, Lerp3(c, { 1.0f, 0.95f, 0.9f }, 0.5f), rim) * (i < 3 ? 1.0f : 0.8f);
        }
        if (sp == 2)
        {
            const Vec3f mag = (f == 2) ? Vec3f { 1.0f, 0.55f, 0.75f } : Vec3f { 1.0f, 0.1f, 0.42f };
            const Vec3f c = Lerp3(mag, { 1.0f, 0.86f, 0.93f }, std::max(rim, SmoothStepF(0.7f, 1.0f, u) * 0.6f));
            return Lerp3({ 0.6f, 1.0f, 0.5f }, c, SmoothStepF(0.0f, 0.18f, u));
        }
        const Vec3f c = Lerp3({ 1.0f, 0.22f, 0.55f }, { 1.0f, 0.76f, 0.87f }, SmoothStepF(0.05f, 0.6f, u));
        return Lerp3(c, { 1.0f, 0.92f, 0.96f }, rim * 0.7f) * (0.75f + 0.3f * SampleScreensaverRandomUnit(static_cast<uint32_t>(f), 30u));
    };
    auto stamenCol = [&](float s) -> Vec3f
    {
        if (sp == 1) return Lerp3({ 0.5f, 0.35f, 1.0f }, { 1.0f, 0.8f, 0.3f }, s);
        if (sp == 2) return Lerp3({ 0.6f, 1.0f, 0.6f }, { 1.0f, 0.35f, 0.08f }, SmoothStepF(0.75f, 1.0f, s));
        if (sp == 3) return Lerp3({ 1.0f, 0.45f, 0.7f }, { 1.0f, 0.85f, 0.35f }, s);
        return {};
    };

    a = {}; b = {}; col = {}; wid = 0.0f;
    int32_t K = -1, F = 0, I = 0, M = 0; Vec4f UV {}; float age = 0.0f; uint32_t ui = 0u;

    if (pid < n0)
    {
        const int32_t per = LG * SG, pe = pid / per, rr = pid - pe * per, lane = rr / SG, j = rr - lane * SG;
        const int32_t f = pe / NPET, i = pe - f * NPET;
        const float v = static_cast<float>(lane) / static_cast<float>(LG - 1) * 2.0f - 1.0f;
        const float u0 = static_cast<float>(j) / static_cast<float>(SG), u1 = static_cast<float>(j + 1) / static_cast<float>(SG);
        K = 0; F = f; I = i; UV = { u0, v, u1, v };
        const float ue = LerpF(u0, u1, endW), rim = SafePow(std::fabs(v), 8.0f);
        col = petalCol(f, i, ue, rim) * ((0.03f + 0.12f * rim) * SmoothStepF(1.0f, 0.92f, ue) * SmoothStepF(0.03f, 0.35f, ue));
        wid = 0.004f;
    }
    else if (pid < n1)
    {
        const TrailSample T = EvaluateTrail(pid - n0, 2, 8, 0.07f, 0.22f, t, endW);
        const int32_t pe = T.PathIndex / LT, lane = T.PathIndex - pe * LT, f = pe / NPET, i = pe - f * NPET;
        const float v = (static_cast<float>(lane) + SampleScreensaverRandomUnit(static_cast<uint32_t>(T.PathIndex), 7u)) / static_cast<float>(LT) * 2.0f - 1.0f;
        K = 0; F = f; I = i; UV = { T.StartS, v, T.EndS, v };
        const float ue = LerpF(T.StartS, T.EndS, endW);
        col = Lerp3(petalCol(f, i, ue, SafePow(std::fabs(v), 6.0f)), { 1.0f, 0.94f, 0.96f }, SafePow(T.Br, 4.0f) * 0.7f) * (T.Br * trailK * SmoothStepF(0.06f, 0.4f, ue));
        wid = 0.006f;
    }
    else if (pid < n2)
    {
        ui = static_cast<uint32_t>(pid - n1);
        const int32_t pe = std::min(static_cast<int32_t>(SampleScreensaverRandomUnit(ui, 1u) * static_cast<float>(nP)), nP - 1);
        const int32_t f = pe / NPET, i = pe - f * NPET;
        const float rv = SampleScreensaverRandomUnit(ui, 2u) * 2.0f - 1.0f;
        const float v = ((rv >= 0.0f) ? 1.0f : -1.0f) * SafePow(std::fabs(rv), 0.75f);
        const float u = FractF(SampleScreensaverRandomUnit(ui, 3u) + t * (0.025f + 0.045f * SampleScreensaverRandomUnit(ui, 4u)));
        const float ul = std::max(u - 0.02f - 0.02f * SampleScreensaverRandomUnit(ui, 6u), 0.0f);
        K = 0; F = f; I = i; UV = { u, v, ul, v };
        const float env = SmoothStepF(0.0f, 0.12f, u) * SmoothStepF(1.0f, 0.86f, u);
        col = petalCol(f, i, u, SafePow(std::fabs(v), 6.0f)) * (env * dustK * (0.35f + 0.65f * SafePow(SampleScreensaverRandomUnit(ui, 5u), 2.0f)) * (1.0f - 0.6f * endW));
        wid = 0.0042f;
    }
    else if (pid < n3)
    {
        const int32_t k = pid - n2, per = RLN * RSG, pe = k / per, rr = k - pe * per, ln = rr / RSG, j = rr - ln * RSG;
        const int32_t f = pe / NPET, i = pe - f * NPET;
        const float ins = 1.0f - 0.025f * static_cast<float>(ln);
        const Vec2f q0 = RimUv(static_cast<float>(j) / static_cast<float>(RSG), ins), q1 = RimUv(static_cast<float>(j + 1) / static_cast<float>(RSG), ins);
        const Vec2f qe = Lerp2(q0, q1, endW);
        K = 0; F = f; I = i; UV = { q0.x, q0.y, q1.x, q1.y };
        col = petalCol(f, i, 0.9f, 0.6f) * (rimK * (1.0f - 0.28f * static_cast<float>(ln)) * SmoothStepF(0.05f, 0.45f, qe.x));
        wid = 0.0048f;
    }
    else if (pid < n4)
    {
        const TrailSample T = EvaluateTrail(pid - n3, RTP, 10, 0.08f, 0.26f, t, endW);
        const int32_t f = T.PathIndex / NPET, i = T.PathIndex - f * NPET;
        const bool fw = SampleScreensaverRandomUnit(T.Seed, 9u) < 0.5f;
        const float ins = 1.0f - 0.04f * SampleScreensaverRandomUnit(T.Seed, 4u);
        const Vec2f q0 = RimUv(fw ? T.StartS : 1.0f - T.StartS, ins), q1 = RimUv(fw ? T.EndS : 1.0f - T.EndS, ins);
        const Vec2f qe = Lerp2(q0, q1, endW);
        K = 0; F = f; I = i; UV = { q0.x, q0.y, q1.x, q1.y };
        col = Lerp3(petalCol(f, i, 0.9f, 0.7f), { 1.0f, 0.94f, 0.97f }, SafePow(T.Br, 3.0f) * 0.8f) * (T.Br * 0.95f * SmoothStepF(0.05f, 0.4f, qe.x));
        wid = 0.0065f;
    }
    else if (pid < n5)
    {
        const int32_t k = pid - n4, st = k / 15, j = k - st * 15, f = st / NSTA, sj = st - f * NSTA;
        if (j < 8)
        {
            const float s0 = static_cast<float>(j) / 8.0f, s1 = static_cast<float>(j + 1) / 8.0f;
            K = 1; F = f; I = sj; UV = { s0, 0.0f, s1, 0.0f };
            col = stamenCol(LerpF(s0, s1, endW)) * 0.2f; wid = 0.0045f;
        }
        else if (j == 8)
        {
            K = 1; F = f; I = sj; UV = { 1.0f, 0.0f, 0.985f, 0.0f };
            col = stamenCol(1.0f) * (0.9f + 0.3f * std::sin(t * 1.3f + static_cast<float>(st))); wid = anther;
        }
        else
        {
            const int32_t ii = j - 9;
            const float head = FractF(SampleScreensaverRandomUnit(static_cast<uint32_t>(st), 3u) + t * 0.11f) * 1.3f, ds = 0.05f;
            const float fi = static_cast<float>(ii) + endW, se = head - fi * ds;
            const float br = SafePow(1.0f - fi / 6.0f, 1.5f) * SmoothStepF(0.0f, 0.05f, se) * SmoothStepF(1.0f, 0.9f, se);
            K = 1; F = f; I = sj; UV = { ClampF(head - static_cast<float>(ii) * ds, 0.0f, 1.0f), 0.0f, ClampF(head - static_cast<float>(ii + 1) * ds, 0.0f, 1.0f), 0.0f };
            col = Lerp3(stamenCol(se), { 1.0f, 1.0f, 1.0f }, SafePow(br, 3.0f) * 0.6f) * (br * 0.8f); wid = 0.006f;
        }
    }
    else if (pid < n6)
    {
        const int32_t k = pid - n5, per = SF * SSG, sk = k / per, rr = k - sk * per, fb = rr / SSG, j = rr - fb * SSG;
        const float s0 = static_cast<float>(j) / static_cast<float>(SSG), s1 = static_cast<float>(j + 1) / static_cast<float>(SSG);
        K = 2; F = sk; I = fb; UV = { s0, 0.0f, s1, 0.0f };
        col = stemC * (0.08f * (0.6f + 0.4f * SampleScreensaverRandomUnit(static_cast<uint32_t>(fb + sk * 64), 3u))); wid = 0.0042f;
    }
    else if (pid < n7)
    {
        const TrailSample T = EvaluateTrail(pid - n6, STP, 8, 0.05f, 0.12f, t, endW);
        K = 2; F = T.PathIndex / SF; I = T.PathIndex - F * SF; UV = { T.StartS, 0.0f, T.EndS, 0.0f };
        col = Lerp3(stemC, { 0.9f, 1.0f, 0.92f }, SafePow(T.Br, 3.0f) * 0.7f) * (T.Br * 0.7f); wid = 0.0065f;
    }
    else if (pid < n8)
    {
        const int32_t k = pid - n7, per = LL * LSG, lf = k / per, rr = k - lf * per, lane = rr / LSG, j = rr - lane * LSG;
        const float v = static_cast<float>(lane) / static_cast<float>(LL - 1) * 2.0f - 1.0f;
        const float u0 = static_cast<float>(j) / static_cast<float>(LSG), u1 = static_cast<float>(j + 1) / static_cast<float>(LSG);
        K = 3; F = lf; UV = { u0, v, u1, v };
        col = leafC * (0.05f + 0.16f * SafePow(std::fabs(v), 8.0f) + 0.08f * (1.0f - SmoothStepF(0.0f, 0.15f, std::fabs(v)))); wid = 0.0042f;
    }
    else if (pid < n9)
    {
        const TrailSample T = EvaluateTrail(pid - n8, 2, 8, 0.07f, 0.22f, t, endW);
        const int32_t lf = T.PathIndex / LL, lane = T.PathIndex - lf * LL;
        const float v = (static_cast<float>(lane) + SampleScreensaverRandomUnit(static_cast<uint32_t>(T.PathIndex), 5u)) / static_cast<float>(LL) * 2.0f - 1.0f;
        K = 3; F = lf; UV = { T.StartS, v, T.EndS, v };
        col = Lerp3(leafC, { 0.85f, 1.0f, 0.9f }, SafePow(T.Br, 3.0f) * 0.7f) * (T.Br * 0.65f); wid = 0.0062f;
    }
    else if (pid < n10)
    {
        ui = static_cast<uint32_t>(pid - n9);
        const int32_t f = std::min(static_cast<int32_t>(SampleScreensaverRandomUnit(ui, 1u) * static_cast<float>(NF)), NF - 1);
        const int32_t i = std::min(static_cast<int32_t>(SampleScreensaverRandomUnit(ui, 2u) * static_cast<float>(NPET)), NPET - 1);
        const float u = LerpF(0.55f, 1.0f, std::sqrt(SampleScreensaverRandomUnit(ui, 3u)));
        float v = (SampleScreensaverRandomUnit(ui, 4u) < 0.5f) ? -1.0f : 1.0f;
        if (u > 0.92f) v *= SampleScreensaverRandomUnit(ui, 8u);
        age = FractF(SampleScreensaverRandomUnit(ui, 5u) + t * (0.04f + 0.05f * SampleScreensaverRandomUnit(ui, 6u)));
        K = 0; F = f; I = i; UV = { u, v, u, v }; M = 1;
        const Vec3f sc = (sp == 0) ? Lerp3({ 1.0f, 0.55f, 0.75f }, { 1.0f, 0.8f, 0.45f }, age)
                       : (sp == 1) ? Lerp3(TulipPal(f), { 1.0f, 0.85f, 0.45f }, age)
                       : (sp == 2) ? Lerp3({ 1.0f, 0.6f, 0.8f }, { 1.0f, 0.55f, 0.25f }, age)
                       :             Lerp3({ 1.0f, 0.6f, 0.8f }, { 1.0f, 0.8f, 0.9f }, age);
        col = sc * (SafePow(1.0f - age, shedDot > 0.5f ? 0.7f : 2.0f) * SmoothStepF(0.0f, 0.04f, age)
                  * (1.0f - 0.6f * endW) * (shedDot > 0.5f ? 0.9f * (0.55f + 0.45f * std::sin(t * 2.2f + SampleScreensaverRandomUnit(ui, 7u) * 40.0f)) : 0.7f));
        wid = (shedDot > 0.5f) ? 0.009f : 0.0065f;
    }
    else if (pid < n11)
    {
        ui = static_cast<uint32_t>(pid - n10);
        Vec3f stemAnchor = (RandomVec3(ui, 10u) - 0.5f) * moteB + moteO;
        const float yWrap = stemAnchor.y + t * (0.03f + 0.05f * SampleScreensaverRandomUnit(ui, 13u)) * moteDir + moteB.y * 0.5f;
        stemAnchor.y = (yWrap - moteB.y * std::floor(yWrap / moteB.y)) - moteB.y * 0.5f + moteO.y;
        stemAnchor = stemAnchor + Vec3f {
            EvaluateScreensaverSimplexNoise3D(stemAnchor.x * 0.4f + t * 0.05f, stemAnchor.y * 0.4f + t * 0.05f, stemAnchor.z * 0.4f + t * 0.05f),
            EvaluateScreensaverSimplexNoise3D(stemAnchor.x * 0.4f + 7.0f + t * 0.05f, stemAnchor.y * 0.4f + 7.0f + t * 0.05f, stemAnchor.z * 0.4f + 7.0f + t * 0.05f),
            EvaluateScreensaverSimplexNoise3D(stemAnchor.x * 0.4f + 13.0f, stemAnchor.y * 0.4f + 13.0f, stemAnchor.z * 0.4f + 13.0f)
        } * 0.25f;
        a = stemAnchor; b = stemAnchor;
        const float tw = 0.5f + 0.5f * std::sin(t * (0.6f + SampleScreensaverRandomUnit(ui, 14u)) + SampleScreensaverRandomUnit(ui, 15u) * 40.0f);
        col = Lerp3(moteC1, moteC2, SampleScreensaverRandomUnit(ui, 16u)) * ((0.2f + 0.8f * SafePow(SampleScreensaverRandomUnit(ui, 17u), 4.0f)) * tw * 0.5f);
        wid = 0.01f + 0.02f * SampleScreensaverRandomUnit(ui, 18u);
        return;
    }

    if (K < 0) return;
    a = BotanicalGeom(sp, K, F, I, { UV.x, UV.y }, SF, t);
    if (M == 1)
    {
        const Vec3f E = a;
        const Vec3f dr = (sp == 3)
            ? (Vec3f {
                EvaluateScreensaverSimplexNoise3D(E.x * 0.8f + 3.0f + t * 0.05f, E.y * 0.8f + 3.0f + t * 0.05f, E.z * 0.8f + 3.0f + t * 0.05f),
                EvaluateScreensaverSimplexNoise3D(E.x * 0.8f + 11.0f + t * 0.05f, E.y * 0.8f + 11.0f + t * 0.05f, E.z * 0.8f + 11.0f + t * 0.05f),
                EvaluateScreensaverSimplexNoise3D(E.x * 0.8f + 19.0f, E.y * 0.8f + 19.0f, E.z * 0.8f + 19.0f)
            } * 0.8f + Vec3f { 0.9f, -1.6f, 0.3f })
            : (Vec3f {
                EvaluateScreensaverSimplexNoise3D(E.x * 1.1f + 3.0f + t * 0.04f, E.y * 1.1f + 3.0f + t * 0.04f, E.z * 1.1f + 3.0f + t * 0.04f),
                EvaluateScreensaverSimplexNoise3D(E.x * 1.1f + 11.0f + t * 0.04f, E.y * 1.1f + 11.0f + t * 0.04f, E.z * 1.1f + 11.0f + t * 0.04f),
                EvaluateScreensaverSimplexNoise3D(E.x * 1.1f + 19.0f, E.y * 1.1f + 19.0f, E.z * 1.1f + 19.0f)
            } * (sp == 1 ? 0.3f : 0.35f) + Vec3f { 0.0f, (sp == 1) ? 0.35f : 0.4f, 0.0f });
        a = E + dr * age;
        b = (shedDot > 0.5f)
            ? (a + (RandomVec3(ui, 9u) - 0.5f) * (0.012f * (1.0f + std::sin(t * 3.0f + SampleScreensaverRandomUnit(ui, 7u) * 30.0f))))
            : (E + dr * std::max(age - 0.03f, 0.0f));
    }
    else
    {
        b = BotanicalGeom(sp, K, F, I, { UV.z, UV.w }, SF, t);
    }
}

inline void EvalSceneBothEnds(const ScreensaverSceneConfiguration& cfg, int32_t pid, float t,
                              Vec3f& outA, Vec3f& outB, Vec3f& outCol0, Vec3f& outCol1, float& outWid) noexcept
{
    Vec3f dummyA {}, dummyB {};
    float dummyW = 0.0f;
    switch (cfg.Scene)
    {
        case ScreensaverSceneOrdinal::Filament:
            EvalFilament(cfg, pid, t, 0.0f, outA, outB, outCol0, outWid);
            EvalFilament(cfg, pid, t, 1.0f, dummyA, dummyB, outCol1, dummyW);
            break;
        case ScreensaverSceneOrdinal::Abyss:
            EvalAbyss(cfg, pid, t, 0.0f, outA, outB, outCol0, outWid);
            EvalAbyss(cfg, pid, t, 1.0f, dummyA, dummyB, outCol1, dummyW);
            break;
        case ScreensaverSceneOrdinal::BotanicalPulse:
            EvalBlossom(cfg, pid, t, 0.0f, outA, outB, outCol0, outWid);
            EvalBlossom(cfg, pid, t, 1.0f, dummyA, dummyB, outCol1, dummyW);
            break;
        case ScreensaverSceneOrdinal::Silk:
            EvalSilk(cfg, pid, t, 0.0f, outA, outB, outCol0, outWid);
            EvalSilk(cfg, pid, t, 1.0f, dummyA, dummyB, outCol1, dummyW);
            break;
        default:
        {
            const int32_t sp = static_cast<int32_t>(cfg.Scene) - 4;
            EvalFlower(cfg, sp, pid, t, 0.0f, outA, outB, outCol0, outWid);
            EvalFlower(cfg, sp, pid, t, 1.0f, dummyA, dummyB, outCol1, dummyW);
            break;
        }
    }
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                              PUBLIC DETERMINISTIC FUNCTIONS
//------------------------------------------------------------------------------------------------------------------------

uint32_t HashScreensaverUint32(uint32_t x) noexcept
{
    x ^= x >> 16u;
    x *= 0x7feb352du;
    x ^= x >> 15u;
    x *= 0x846ca68bu;
    x ^= x >> 16u;
    return x;
}

float SampleScreensaverRandomUnit(uint32_t index, uint32_t salt) noexcept
{
    const uint32_t h = HashScreensaverUint32(index * 0x9E3779B9u + HashScreensaverUint32(salt + 0x632BE5ABu));
    return static_cast<float>(h & 0xffffffu) / 16777216.0f;
}

float EvaluateScreensaverSimplexNoise3D(float x, float y, float z) noexcept
{
    constexpr float c1 = 1.0f / 6.0f;
    constexpr float c2 = 1.0f / 3.0f;
    const Vec3f v { x, y, z };
    const float s = (x + y + z) * c2;
    Vec3f i { std::floor(x + s), std::floor(y + s), std::floor(z + s) };
    const float t = (i.x + i.y + i.z) * c1;
    const Vec3f x0 = v - (i - t);
    const Vec3f g = Step3({ x0.y, x0.z, x0.x }, x0);
    const Vec3f l { 1.0f - g.x, 1.0f - g.y, 1.0f - g.z };
    const Vec3f i1 = Min3(g, { l.z, l.x, l.y });
    const Vec3f i2 = Max3(g, { l.z, l.x, l.y });
    const Vec3f x1 = x0 - i1 + c1;
    const Vec3f x2 = x0 - i2 + c2;
    const Vec3f x3 = x0 - 0.5f;
    i = Mod289(i);
    const Vec4f p = Permute(Permute(Permute(
        Vec4f { 0.0f, i1.z, i2.z, 1.0f } + i.z)
        + Vec4f { 0.0f, i1.y, i2.y, 1.0f } + i.y)
        + Vec4f { 0.0f, i1.x, i2.x, 1.0f } + i.x);
    constexpr float nInv = 0.142857142857f;
    const Vec3f ns { nInv * 2.0f - 0.0f, nInv * 0.5f - 1.0f, nInv * 1.0f - 0.0f };
    const Vec4f j  = p - Floor4(p * (ns.z * ns.z)) * 49.0f;
    const Vec4f x_ = Floor4(j * ns.z);
    const Vec4f y_ = Floor4(j - x_ * 7.0f);
    const Vec4f xv = x_ * ns.x + ns.y;
    const Vec4f yv = y_ * ns.x + ns.y;
    const Vec4f h  = Vec4f { 1.0f - std::fabs(xv.x) - std::fabs(yv.x), 1.0f - std::fabs(xv.y) - std::fabs(yv.y),
                             1.0f - std::fabs(xv.z) - std::fabs(yv.z), 1.0f - std::fabs(xv.w) - std::fabs(yv.w) };
    const Vec4f b0 { xv.x, xv.y, yv.x, yv.y };
    const Vec4f b1 { xv.z, xv.w, yv.z, yv.w };
    const Vec4f s0 = Floor4(b0) * 2.0f + 1.0f;
    const Vec4f s1 = Floor4(b1) * 2.0f + 1.0f;
    const Vec4f st = Step4(h, Vec4f { 0.0f, 0.0f, 0.0f, 0.0f });
    const Vec4f sh { -st.x, -st.y, -st.z, -st.w };
    const Vec4f a0 = Vec4f { b0.x, b0.z, b0.y, b0.w } + Vec4f { s0.x, s0.z, s0.y, s0.w } * Vec4f { sh.x, sh.x, sh.y, sh.y };
    const Vec4f a1 = Vec4f { b1.x, b1.z, b1.y, b1.w } + Vec4f { s1.x, s1.z, s1.y, s1.w } * Vec4f { sh.z, sh.z, sh.w, sh.w };
    Vec3f p0 { a0.x, a0.y, h.x }, p1 { a0.z, a0.w, h.y }, p2 { a1.x, a1.y, h.z }, p3 { a1.z, a1.w, h.w };
    const Vec4f norm = TaylorInvSqrt({ Dot3(p0, p0), Dot3(p1, p1), Dot3(p2, p2), Dot3(p3, p3) });
    p0 = p0 * norm.x; p1 = p1 * norm.y; p2 = p2 * norm.z; p3 = p3 * norm.w;
    Vec4f m { std::max(0.5f - Dot3(x0, x0), 0.0f), std::max(0.5f - Dot3(x1, x1), 0.0f),
              std::max(0.5f - Dot3(x2, x2), 0.0f), std::max(0.5f - Dot3(x3, x3), 0.0f) };
    m = m * m;
    return 105.0f * Dot4(m * m, { Dot3(p0, x0), Dot3(p1, x1), Dot3(p2, x2), Dot3(p3, x3) });
}

std::string_view QueryScreensaverTitle(const ScreensaverSceneOrdinal scene) noexcept
{
    switch (scene)
    {
        case ScreensaverSceneOrdinal::Filament:      return "Filament";
        case ScreensaverSceneOrdinal::Abyss:         return "Abyss";
        case ScreensaverSceneOrdinal::BotanicalPulse:return "Bloom";
        case ScreensaverSceneOrdinal::Silk:          return "Silk";
        case ScreensaverSceneOrdinal::Rose:          return "Rose";
        case ScreensaverSceneOrdinal::Tulips:        return "Tulips";
        case ScreensaverSceneOrdinal::Lilies:        return "Lilies";
        case ScreensaverSceneOrdinal::CherryBlossom: return "Cherry blossom";
        default:                                     return "Filament";
    }
}

float ResolveScreensaverQualityScalar(const ScreensaverQualityTier tier) noexcept
{
    switch (tier)
    {
        case ScreensaverQualityTier::Low:    return 0.4f;
        case ScreensaverQualityTier::Medium: return 0.7f;
        case ScreensaverQualityTier::High:
        default:                             return 1.0f;
    }
}

ScreensaverSceneConfiguration BuildScreensaverSceneConfiguration(
    const ScreensaverSceneOrdinal scene,
    const float elapsedSeconds,
    const uint32_t widthPx,
    const uint32_t heightPx,
    const float qualityScalar,
    const float clipYScale,
    const bool hdrSurface,
    const float fadeOpacity) noexcept
{
    ScreensaverSceneConfiguration cfg {};
    cfg.Scene = (static_cast<uint32_t>(scene) < static_cast<uint32_t>(ScreensaverSceneOrdinal::Count))
        ? scene : ScreensaverSceneOrdinal::Filament;

    const double q = static_cast<double>(ClampF(qualityScalar, 0.1f, 2.0f));
    const double t = static_cast<double>(elapsedSeconds);
    const uint32_t W = std::max(1u, widthPx);
    const uint32_t H = std::max(1u, heightPx);

    switch (cfg.Scene)
    {
        case ScreensaverSceneOrdinal::Filament:
            cfg.Exposure = 1.0f; cfg.GlareStrength = 0.55f; cfg.IntensityGain = 0.42f; cfg.GlareThreshold = 0.12f;
            cfg.Counts.A = RoundToUint(460.0 * q); cfg.Counts.B = 340u; cfg.Counts.C = RoundToUint(5200.0 * q);
            cfg.Counts.TotalInstances = cfg.Counts.A * cfg.Counts.B + cfg.Counts.C;
            cfg.Camera = { { static_cast<float>(0.25 * std::sin(t * 0.05)), static_cast<float>(0.15 * std::cos(t * 0.037)), 6.3f }, { 0.35f, -0.05f, 0.0f }, 38.0f, 6.25f, 0.0135f };
            break;
        case ScreensaverSceneOrdinal::Abyss:
            cfg.Exposure = 1.0f; cfg.GlareStrength = 0.6f; cfg.IntensityGain = 0.3f; cfg.GlareThreshold = 0.15f;
            cfg.Counts.A = RoundToUint(2100.0 * q); cfg.Counts.B = 120u; cfg.Counts.C = 3000u; cfg.Counts.D = RoundToUint(110000.0 * q); cfg.Counts.E = RoundToUint(26000.0 * q);
            cfg.Counts.TotalInstances = cfg.Counts.A * cfg.Counts.B + cfg.Counts.C + cfg.Counts.D + cfg.Counts.E;
            cfg.SceneAnchorWorld = { -4.0f, 0.08f, 3.85f };
            cfg.Camera = { { static_cast<float>(0.18 * std::sin(t * 0.045)), static_cast<float>(0.12 * std::sin(t * 0.031)), static_cast<float>(4.25 + 0.15 * std::sin(t * 0.02)) },
                           { static_cast<float>(0.05 * std::sin(t * 0.03)), 0.0f, 0.0f }, 45.0f, 4.25f, 0.012f };
            break;
        case ScreensaverSceneOrdinal::BotanicalPulse:
        {
            cfg.Exposure = 1.0f; cfg.GlareStrength = 0.65f; cfg.IntensityGain = 0.42f; cfg.GlareThreshold = 0.12f;
            cfg.Counts.A = 7u; cfg.Counts.B = RoundToUint(150.0 * q); cfg.Counts.C = 96u; cfg.Counts.D = 5200u;
            cfg.Counts.E = 1800u; cfg.Counts.F = RoundToUint(14000.0 * q); cfg.Counts.G = RoundToUint(80.0 * q); cfg.Counts.H = RoundToUint(14000.0 * q);
            cfg.Counts.TotalInstances = cfg.Counts.A * cfg.Counts.B * cfg.Counts.C + cfg.Counts.D + cfg.Counts.E + 400u + cfg.Counts.F + cfg.Counts.G * cfg.Counts.A * 20u + cfg.Counts.H;
            const double ang = 0.35 + t * 0.016;
            cfg.Camera = { { static_cast<float>(4.6 * std::sin(ang)), static_cast<float>(3.1 + 0.15 * std::sin(t * 0.05)), static_cast<float>(4.6 * std::cos(ang)) },
                           { 0.2f, 0.15f, 0.0f }, 44.0f, 5.5f, 0.014f };
            break;
        }
        case ScreensaverSceneOrdinal::Silk:
            cfg.Exposure = 1.0f; cfg.GlareStrength = 0.6f; cfg.IntensityGain = 0.3f; cfg.GlareThreshold = 0.12f;
            cfg.Counts.A = RoundToUint(1000.0 * q); cfg.Counts.B = 300u; cfg.Counts.C = RoundToUint(30000.0 * q);
            cfg.Counts.TotalInstances = cfg.Counts.A * cfg.Counts.B + cfg.Counts.C;
            cfg.Camera = { { static_cast<float>(0.7 * std::sin(t * 0.04)), static_cast<float>(0.3 + 0.15 * std::sin(t * 0.03)), 5.3f },
                           { static_cast<float>(0.1 * std::sin(t * 0.02)), 0.0f, 0.0f }, 40.0f, 5.3f, 0.014f };
            break;
        case ScreensaverSceneOrdinal::Rose:
        {
            constexpr FlowerSpeciesConstants kRose { 3, 30, 3, 6, 0 };
            cfg.Exposure = 1.0f; cfg.GlareStrength = 0.7f; cfg.IntensityGain = 0.45f; cfg.GlareThreshold = 0.12f;
            cfg.Counts.A = std::max(8u, RoundToUint(18.0 * q)); cfg.Counts.B = std::max(16u, RoundToUint(48.0 * q));
            cfg.Counts.C = RoundToUint(110000.0 * q); cfg.Counts.D = std::max(5u, RoundToUint(10.0 * q));
            cfg.Counts.E = RoundToUint(12000.0 * q); cfg.Counts.F = RoundToUint(8000.0 * q); cfg.Counts.G = std::max(14u, RoundToUint(24.0 * q));
            cfg.Counts.TotalInstances = ComputeFlowerTotal(kRose, cfg.Counts);
            cfg.Camera = { { static_cast<float>(0.8 * std::sin(t * 0.03)), static_cast<float>(1.0 + 0.2 * std::sin(t * 0.04)), 6.6f },
                           { 0.0f, -0.1f, 0.0f }, 40.0f, 6.55f, 0.014f };
            break;
        }
        case ScreensaverSceneOrdinal::Tulips:
        {
            constexpr FlowerSpeciesConstants kTulip { 5, 6, 5, 10, 6 };
            cfg.Exposure = 1.0f; cfg.GlareStrength = 0.7f; cfg.IntensityGain = 0.45f; cfg.GlareThreshold = 0.12f;
            cfg.Counts.A = std::max(10u, RoundToUint(24.0 * q)); cfg.Counts.B = std::max(24u, RoundToUint(70.0 * q));
            cfg.Counts.C = RoundToUint(60000.0 * q); cfg.Counts.D = std::max(5u, RoundToUint(10.0 * q));
            cfg.Counts.E = RoundToUint(6000.0 * q); cfg.Counts.F = RoundToUint(7000.0 * q); cfg.Counts.G = std::max(10u, RoundToUint(16.0 * q));
            cfg.Counts.TotalInstances = ComputeFlowerTotal(kTulip, cfg.Counts);
            cfg.Camera = { { static_cast<float>(0.7 * std::sin(t * 0.03)), static_cast<float>(0.6 + 0.2 * std::sin(t * 0.04)), 7.2f },
                           { 0.0f, -0.3f, 0.0f }, 42.0f, 7.1f, 0.014f };
            break;
        }
        case ScreensaverSceneOrdinal::Lilies:
        {
            constexpr FlowerSpeciesConstants kLily { 3, 6, 3, 12, 7 };
            cfg.Exposure = 1.0f; cfg.GlareStrength = 0.7f; cfg.IntensityGain = 0.45f; cfg.GlareThreshold = 0.12f;
            cfg.Counts.A = std::max(10u, RoundToUint(22.0 * q)); cfg.Counts.B = std::max(28u, RoundToUint(80.0 * q));
            cfg.Counts.C = RoundToUint(50000.0 * q); cfg.Counts.D = std::max(5u, RoundToUint(10.0 * q));
            cfg.Counts.E = RoundToUint(8000.0 * q); cfg.Counts.F = RoundToUint(7000.0 * q); cfg.Counts.G = std::max(10u, RoundToUint(16.0 * q));
            cfg.Counts.TotalInstances = ComputeFlowerTotal(kLily, cfg.Counts);
            cfg.Camera = { { static_cast<float>(0.8 * std::sin(t * 0.03)), static_cast<float>(1.0 + 0.2 * std::sin(t * 0.04)), 6.6f },
                           { 0.0f, -0.1f, 0.0f }, 40.0f, 6.55f, 0.014f };
            break;
        }
        case ScreensaverSceneOrdinal::CherryBlossom:
        default:
        {
            constexpr FlowerSpeciesConstants kCherry { 28, 5, 4, 8, 8 };
            cfg.Exposure = 1.0f; cfg.GlareStrength = 0.7f; cfg.IntensityGain = 0.45f; cfg.GlareThreshold = 0.12f;
            cfg.Counts.A = std::max(6u, RoundToUint(10.0 * q)); cfg.Counts.B = std::max(10u, RoundToUint(22.0 * q));
            cfg.Counts.C = RoundToUint(50000.0 * q); cfg.Counts.D = std::max(2u, RoundToUint(4.0 * q));
            cfg.Counts.E = RoundToUint(3500.0 * q); cfg.Counts.F = RoundToUint(6000.0 * q); cfg.Counts.G = std::max(16u, RoundToUint(30.0 * q));
            cfg.Counts.TotalInstances = ComputeFlowerTotal(kCherry, cfg.Counts);
            cfg.Camera = { { static_cast<float>(0.5 * std::sin(t * 0.03)), static_cast<float>(0.2 + 0.15 * std::sin(t * 0.04)), 6.6f },
                           { 0.0f, 0.0f, 0.0f }, 42.0f, 6.6f, 0.014f };
            break;
        }
    }

    const float wf = static_cast<float>(W);
    const float hf = static_cast<float>(H);
    cfg.ProjectionColumnMajor = BuildPerspectiveColMajor(cfg.Camera.VerticalFovDeg * kPi / 180.0f, wf / hf, 0.05f, 80.0f);
    cfg.ViewColumnMajor = BuildLookAtColMajor(
        { cfg.Camera.EyeWorldMeters[0], cfg.Camera.EyeWorldMeters[1], cfg.Camera.EyeWorldMeters[2] },
        { cfg.Camera.TargetWorldMeters[0], cfg.Camera.TargetWorldMeters[1], cfg.Camera.TargetWorldMeters[2] },
        { 0.0f, 1.0f, 0.0f });
    cfg.ViewProjectionColMajor = MultiplyColMajor(cfg.ProjectionColumnMajor, cfg.ViewColumnMajor);

    cfg.PixelScaleK = hf * cfg.ProjectionColumnMajor[5] * 0.5f;
    cfg.MaxRadiusPx = hf * 0.035f;

    cfg.SceneAnchorPixels = cfg.SceneAnchorWorld;
    if (cfg.Scene == ScreensaverSceneOrdinal::Abyss)
    {
        const Vec4f pc = TransformColMajor(cfg.ViewProjectionColMajor, { cfg.SceneAnchorWorld[0], cfg.SceneAnchorWorld[1], 0.0f });
        const Vec4f pe = TransformColMajor(cfg.ViewProjectionColMajor, { cfg.SceneAnchorWorld[0] + cfg.SceneAnchorWorld[2], cfg.SceneAnchorWorld[1], 0.0f });
        const float pxC = (pc.x / pc.w * 0.5f + 0.5f) * wf;
        const float pyC = (pc.y / pc.w * 0.5f + 0.5f) * hf;
        const float pxE = (pe.x / pe.w * 0.5f + 0.5f) * wf;
        cfg.SceneAnchorPixels = { pxC, pyC, std::fabs(pxE - pxC) };
    }

    const float gainScaled = cfg.IntensityGain * (hdrSurface ? 1.0f : 0.6f);
    ScreensaverParticleUniformBlock u {};
    u.ViewProjection = TransposeFloat4x4(cfg.ViewProjectionColMajor);
    u.ResolutionTimeScale = { wf, hf, elapsedSeconds, clipYScale };
    u.CameraOriginFocus   = { cfg.Camera.EyeWorldMeters[0], cfg.Camera.EyeWorldMeters[1], cfg.Camera.EyeWorldMeters[2], cfg.Camera.FocusMeters };
    u.OpticsParameters    = { cfg.PixelScaleK, cfg.Camera.Aperture, cfg.MaxRadiusPx, gainScaled };
    u.CountsVectorA       = { static_cast<float>(cfg.Counts.A), static_cast<float>(cfg.Counts.B), static_cast<float>(cfg.Counts.C), static_cast<float>(cfg.Counts.D) };
    u.CountsVectorB       = { static_cast<float>(cfg.Counts.E), static_cast<float>(cfg.Counts.F), static_cast<float>(cfg.Counts.G), static_cast<float>(cfg.Counts.H) };
    u.SceneAnchorVector   = { cfg.SceneAnchorWorld[0], cfg.SceneAnchorWorld[1], cfg.SceneAnchorWorld[2], static_cast<float>(static_cast<uint32_t>(cfg.Scene)) };
    u.CompositeParameters = { cfg.Exposure, cfg.GlareStrength, fadeOpacity, cfg.GlareThreshold };
    u.BlurStepDirection   = { 1.0f / wf, 1.0f / hf, 0.0f, 0.0f };
    cfg.ParticleUniforms = u;

    ScreensaverParticleUniformBlock bgU = u;
    bgU.SceneAnchorVector = { cfg.SceneAnchorPixels[0], cfg.SceneAnchorPixels[1], cfg.SceneAnchorPixels[2], static_cast<float>(static_cast<uint32_t>(cfg.Scene)) };
    cfg.BackdropUniforms = bgU;

    return cfg;
}

ScreensaverCapsuleEvaluation EvaluateScreensaverCapsuleCpu(
    const ScreensaverSceneConfiguration& configuration,
    const uint32_t particleIndex,
    const float elapsedSeconds) noexcept
{
    Vec3f a {}, b {}, c0 {}, c1 {};
    float w = 0.0f;
    EvalSceneBothEnds(configuration, static_cast<int32_t>(particleIndex), elapsedSeconds, a, b, c0, c1, w);
    return ScreensaverCapsuleEvaluation {
        { a.x, a.y, a.z },
        { b.x, b.y, b.z },
        { c0.x, c0.y, c0.z },
        { c1.x, c1.y, c1.z },
        w
    };
}

std::array<float, 3> EvaluateScreensaverBackdropCpu(
    const ScreensaverSceneConfiguration& configuration,
    const float uvX,
    const float uvY) noexcept
{
    const float W = std::max(1.0f, configuration.BackdropUniforms.ResolutionTimeScale[0]);
    const float H = std::max(1.0f, configuration.BackdropUniforms.ResolutionTimeScale[1]);
    const float t = configuration.BackdropUniforms.ResolutionTimeScale[2];
    const Vec2f p { (uvX - 0.5f) * (W / H), uvY - 0.5f };
    Vec3f c {};

    switch (configuration.Scene)
    {
        case ScreensaverSceneOrdinal::Filament:
        {
            const float g = FractalBrownian2D({ p.x * 1.6f + t * 0.01f, p.y * 1.6f });
            c = Lerp3({ 0.030f, 0.034f, 0.034f }, { 0.115f, 0.125f, 0.125f }, SmoothStepF(1.25f, 0.0f, Length2(p - Vec2f { -0.35f, 0.22f })));
            c = c + Vec3f { 0.02f, 0.026f, 0.026f } * SmoothStepF(0.9f, 0.0f, Length2(p - Vec2f { 0.55f, -0.3f }));
            c = c * (0.55f * (0.8f + 0.35f * g));
            break;
        }
        case ScreensaverSceneOrdinal::Abyss:
        {
            const Vec2f px { uvX * W, uvY * H };
            const Vec2f dv { px.x - configuration.SceneAnchorPixels[0], px.y - configuration.SceneAnchorPixels[1] };
            const float d   = Length2(dv) / std::max(configuration.SceneAnchorPixels[2], 1.0e-3f);
            const float ang = std::atan2(dv.y, dv.x);
            const Vec2f q { px.x / H, px.y / H };
            const Vec2f w { FractalBrownian2D({ q.x * 2.0f + t * 0.006f, q.y * 2.0f + t * 0.006f }),
                            FractalBrownian2D({ q.x * 2.0f + 5.2f - t * 0.005f, q.y * 2.0f + 5.2f - t * 0.005f }) };
            const float m = FractalBrownian2D({ q.x * 3.0f + w.x * 1.8f, q.y * 3.0f + w.y * 1.8f });
            Vec3f inside = Lerp3({ 0.012f, 0.05f, 0.24f }, { 0.06f, 0.2f, 0.6f }, SmoothStepF(1.0f, 0.4f, d) * (0.5f + 0.6f * m));
            inside = inside + Vec3f { 0.06f, 0.14f, 0.4f } * (SafePow(FractalBrownian2D({ ang * 18.0f + w.x, d * 1.4f + w.y }), 3.0f) * SmoothStepF(1.0f, 0.55f, d));
            inside = inside * 0.55f;
            const float marb = FractalBrownian2D({ q.x * 4.0f + w.x * 2.5f + d * 1.5f, q.y * 4.0f + w.y * 2.5f });
            const Vec3f outside = Vec3f { 0.004f, 0.012f, 0.045f } * (0.7f + 0.8f * marb)
                                + Vec3f { 0.0f, 0.035f, 0.1f } * (std::exp(-std::max(d - 1.0f, 0.0f) * 9.0f) * (0.6f + 0.6f * marb));
            c = Lerp3(inside, outside, SmoothStepF(0.99f, 1.01f, d));
            break;
        }
        case ScreensaverSceneOrdinal::BotanicalPulse:
            c = Lerp3({ 0.0f, 0.010f, 0.022f }, { 0.0f, 0.06f, 0.07f }, SmoothStepF(1.2f, 0.0f, Length2(p - Vec2f { 0.05f, 0.05f })));
            c = c + Vec3f { 0.0f, 0.03f, 0.05f } * SmoothStepF(0.8f, 0.0f, Length2(p - Vec2f { 0.6f, 0.45f }));
            c = c * (0.85f + 0.3f * FractalBrownian2D({ p.x * 2.0f + t * 0.01f, p.y * 2.0f + t * 0.01f }));
            break;
        case ScreensaverSceneOrdinal::Silk:
            c = Vec3f { 0.004f, 0.005f, 0.009f } + Vec3f { 0.012f, 0.014f, 0.03f } * SmoothStepF(1.1f, 0.0f, Length2(p - Vec2f { 0.0f, 0.1f }));
            break;
        case ScreensaverSceneOrdinal::Rose:
            c = Lerp3({ 0.008f, 0.004f, 0.016f }, { 0.06f, 0.012f, 0.055f }, SmoothStepF(1.2f, 0.0f, Length2(p - Vec2f { -0.1f, 0.12f })));
            c = c + Vec3f { 0.0f, 0.02f, 0.03f } * SmoothStepF(0.9f, 0.0f, Length2(p - Vec2f { 0.65f, -0.4f }));
            c = c * (0.85f + 0.3f * FractalBrownian2D({ p.x * 2.0f + t * 0.01f, p.y * 2.0f + t * 0.01f }));
            break;
        case ScreensaverSceneOrdinal::Tulips:
            c = Lerp3({ 0.004f, 0.008f, 0.02f }, { 0.02f, 0.04f, 0.07f }, SmoothStepF(1.3f, 0.0f, Length2(p - Vec2f { 0.0f, 0.25f })));
            c = c + Vec3f { 0.05f, 0.02f, 0.0f } * SmoothStepF(0.8f, 0.0f, Length2(p - Vec2f { -0.5f, -0.45f }));
            c = c * (0.85f + 0.3f * FractalBrownian2D({ p.x * 2.0f + t * 0.01f, p.y * 2.0f + t * 0.01f }));
            break;
        case ScreensaverSceneOrdinal::Lilies:
            c = Lerp3({ 0.006f, 0.004f, 0.018f }, { 0.045f, 0.012f, 0.06f }, SmoothStepF(1.2f, 0.0f, Length2(p - Vec2f { -0.15f, 0.1f })));
            c = c + Vec3f { 0.0f, 0.025f, 0.02f } * SmoothStepF(0.9f, 0.0f, Length2(p - Vec2f { 0.6f, -0.45f }));
            c = c * (0.85f + 0.3f * FractalBrownian2D({ p.x * 2.0f + t * 0.01f, p.y * 2.0f + t * 0.01f }));
            break;
        case ScreensaverSceneOrdinal::CherryBlossom:
        default:
            c = Lerp3({ 0.006f, 0.005f, 0.02f }, { 0.06f, 0.02f, 0.06f }, SmoothStepF(1.3f, 0.0f, Length2(p - Vec2f { 0.25f, 0.3f })));
            c = c + Vec3f { 0.0f, 0.015f, 0.035f } * SmoothStepF(1.0f, 0.0f, Length2(p - Vec2f { -0.6f, -0.45f }));
            c = c * (0.85f + 0.3f * FractalBrownian2D({ p.x * 2.0f + t * 0.01f, p.y * 2.0f + t * 0.01f }));
            break;
    }
    return { c.x, c.y, c.z };
}

void RenderScreensaverRgba8(
    const ScreensaverSceneConfiguration& configuration,
    std::vector<uint32_t>& outPixelsRgba8,
    const bool topDownRows) noexcept
{
    const uint32_t W = std::max(1u, static_cast<uint32_t>(configuration.ParticleUniforms.ResolutionTimeScale[0] + 0.5f));
    const uint32_t H = std::max(1u, static_cast<uint32_t>(configuration.ParticleUniforms.ResolutionTimeScale[1] + 0.5f));
    const float wf = static_cast<float>(W);
    const float hf = static_cast<float>(H);
    const float elapsed = configuration.ParticleUniforms.ResolutionTimeScale[2];

    // 1. HDR float RGB raster target (row 0 = bottom in GL uvY = (y + 0.5) / H)
    std::vector<float> sceneRgb(static_cast<size_t>(W) * H * 3u, 0.0f);
    for (uint32_t y = 0u; y < H; ++y)
    {
        const float uvY = (static_cast<float>(y) + 0.5f) / hf;
        for (uint32_t x = 0u; x < W; ++x)
        {
            const float uvX = (static_cast<float>(x) + 0.5f) / wf;
            const std::array<float, 3> bg = EvaluateScreensaverBackdropCpu(configuration, uvX, uvY);
            const size_t idx = (static_cast<size_t>(y) * W + x) * 3u;
            sceneRgb[idx + 0u] = bg[0];
            sceneRgb[idx + 1u] = bg[1];
            sceneRgb[idx + 2u] = bg[2];
        }
    }

    // 2. Additive capsule particles with thin-lens DOF & energy preservation
    const float gain = configuration.ParticleUniforms.OpticsParameters[3];
    const float pxK  = configuration.ParticleUniforms.OpticsParameters[0];
    const float ap   = configuration.ParticleUniforms.OpticsParameters[1];
    const float maxR = configuration.ParticleUniforms.OpticsParameters[2];
    const float foc  = configuration.ParticleUniforms.CameraOriginFocus[3];

    for (uint32_t pid = 0u; pid < configuration.Counts.TotalInstances; ++pid)
    {
        Vec3f a {}, b {}, col0 {}, col1 {};
        float wid = 0.0f;
        EvalSceneBothEnds(configuration, static_cast<int32_t>(pid), elapsed, a, b, col0, col1, wid);
        const float maxC = std::max({ col0.x, col0.y, col0.z, col1.x, col1.y, col1.z });
        if (maxC < 1.0e-5f || wid <= 0.0f) continue;

        const Vec4f ca = TransformColMajor(configuration.ViewProjectionColMajor, a);
        const Vec4f cb = TransformColMajor(configuration.ViewProjectionColMajor, b);
        if (ca.w < 0.08f || cb.w < 0.08f) continue;

        const Vec2f sa { (ca.x / ca.w * 0.5f + 0.5f) * wf, (ca.y / ca.w * 0.5f + 0.5f) * hf };
        const Vec2f sb { (cb.x / cb.w * 0.5f + 0.5f) * wf, (cb.y / cb.w * 0.5f + 0.5f) * hf };
        const float w = 0.5f * (ca.w + cb.w);
        const float r0 = 0.5f * wid * pxK / w;
        const float coc = ap * std::fabs(w - foc) / w * hf;
        const float r = ClampF(std::sqrt(r0 * r0 + coc * coc), 0.75f, maxR);
        const Vec2f d = sb - sa;
        const float L = Length2(d);
        const Vec2f dir = (L > 1.0e-3f) ? (d * (1.0f / L)) : Vec2f { 1.0f, 0.0f };
        const Vec2f nrm { -dir.y, dir.x };
        const float hl = 0.5f * L;
        const float R  = r + 1.0f;
        const Vec2f mid = (sa + sb) * 0.5f;

        const float minPx = std::min(sa.x, sb.x) - R - 0.5f;
        const float maxPx = std::max(sa.x, sb.x) + R + 0.5f;
        const float minPy = std::min(sa.y, sb.y) - R - 0.5f;
        const float maxPy = std::max(sa.y, sb.y) + R + 0.5f;
        const int32_t x0 = std::max<int32_t>(0, static_cast<int32_t>(std::floor(minPx)));
        const int32_t x1 = std::min<int32_t>(static_cast<int32_t>(W) - 1, static_cast<int32_t>(std::ceil(maxPx)));
        const int32_t y0 = std::max<int32_t>(0, static_cast<int32_t>(std::floor(minPy)));
        const int32_t y1 = std::min<int32_t>(static_cast<int32_t>(H) - 1, static_cast<int32_t>(std::ceil(maxPy)));
        if (x0 > x1 || y0 > y1) continue;

        const float rr = std::max(r0, 0.35f);
        const float eScale = gain * (rr / r) * ((L + 2.0f * rr) / (L + 2.0f * r));
        const Vec3f c0s = col0 * eScale;
        const Vec3f c1s = col1 * eScale;
        const bool chain = hl > 0.6f;
        const float qMax = 1.0f + 1.2f / r;
        const float diskMix = SmoothStepF(2.5f, 8.0f, r);
        const float invSpan = 0.5f / std::max(hl + R, 1.0e-5f);

        for (int32_t py = y0; py <= y1; ++py)
        {
            const float fy = static_cast<float>(py) + 0.5f;
            for (int32_t px = x0; px <= x1; ++px)
            {
                const Vec2f rel { (static_cast<float>(px) + 0.5f) - mid.x, fy - mid.y };
                const float lx = Dot2(rel, dir);
                const float ly = Dot2(rel, nrm);
                if (std::fabs(lx) > hl + R || std::fabs(ly) > R) continue;
                const float dx = chain ? 0.0f : std::max(std::fabs(lx) - hl, 0.0f);
                const float dist = std::hypot(dx, ly);
                const float q = dist / r;
                const float kx = chain ? ClampF(hl + 0.5f - std::fabs(lx), 0.0f, 1.0f) : 1.0f;
                if (q > qMax || kx <= 0.0f) continue;

                const float g = std::exp(-q * q * 2.6f);
                const float disk = ClampF(r - dist + 0.5f, 0.0f, 1.0f) * (0.78f + 0.32f * SmoothStepF(0.55f, 1.0f, q));
                const float k = LerpF(g * 1.3f, disk * 0.95f, diskMix) * kx;
                const float uLerp = ClampF((lx + hl + R) * invSpan, 0.0f, 1.0f);
                const Vec3f c = Lerp3(c0s, c1s, uLerp) * k;

                const size_t idx = (static_cast<size_t>(py) * W + static_cast<uint32_t>(px)) * 3u;
                sceneRgb[idx + 0u] += c.x;
                sceneRgb[idx + 1u] += c.y;
                sceneRgb[idx + 2u] += c.z;
            }
        }
    }

    // 3. Linear-filtered bilinear sampler & two-level separable 5-tap glare pyramid
    auto sampleBilinear = [](const std::vector<float>& img, uint32_t iw, uint32_t ih, float u, float v) -> Vec3f
    {
        const float fx = ClampF(u, 0.0f, 1.0f) * static_cast<float>(iw) - 0.5f;
        const float fy = ClampF(v, 0.0f, 1.0f) * static_cast<float>(ih) - 0.5f;
        const int32_t ix0 = ClampF(static_cast<float>(std::floor(fx)), 0.0f, static_cast<float>(iw - 1u));
        const int32_t iy0 = ClampF(static_cast<float>(std::floor(fy)), 0.0f, static_cast<float>(ih - 1u));
        const int32_t ix1 = std::min<int32_t>(static_cast<int32_t>(iw) - 1, ix0 + 1);
        const int32_t iy1 = std::min<int32_t>(static_cast<int32_t>(ih) - 1, iy0 + 1);
        const float tx = ClampF(fx - static_cast<float>(ix0), 0.0f, 1.0f);
        const float ty = ClampF(fy - static_cast<float>(iy0), 0.0f, 1.0f);
        auto at = [&](int32_t x, int32_t y) -> Vec3f
        {
            const size_t i = (static_cast<size_t>(y) * iw + static_cast<uint32_t>(x)) * 3u;
            return { img[i], img[i + 1u], img[i + 2u] };
        };
        return Lerp3(Lerp3(at(ix0, iy0), at(ix1, iy0), tx), Lerp3(at(ix0, iy1), at(ix1, iy1), tx), ty);
    };

    auto downsample = [&](const std::vector<float>& src, uint32_t sw, uint32_t sh, uint32_t dw, uint32_t dh, float thr) -> std::vector<float>
    {
        std::vector<float> dst(static_cast<size_t>(dw) * dh * 3u, 0.0f);
        const float pxX = 1.0f / static_cast<float>(sw);
        const float pxY = 1.0f / static_cast<float>(sh);
        for (uint32_t y = 0u; y < dh; ++y)
        {
            const float v = (static_cast<float>(y) + 0.5f) / static_cast<float>(dh);
            for (uint32_t x = 0u; x < dw; ++x)
            {
                const float u = (static_cast<float>(x) + 0.5f) / static_cast<float>(dw);
                const Vec3f s = (sampleBilinear(src, sw, sh, u - 0.5f * pxX, v - 0.5f * pxY)
                               + sampleBilinear(src, sw, sh, u + 0.5f * pxX, v - 0.5f * pxY)
                               + sampleBilinear(src, sw, sh, u - 0.5f * pxX, v + 0.5f * pxY)
                               + sampleBilinear(src, sw, sh, u + 0.5f * pxX, v + 0.5f * pxY)) * 0.25f;
                const size_t i = (static_cast<size_t>(y) * dw + x) * 3u;
                dst[i + 0u] = std::max(s.x - thr, 0.0f);
                dst[i + 1u] = std::max(s.y - thr, 0.0f);
                dst[i + 2u] = std::max(s.z - thr, 0.0f);
            }
        }
        return dst;
    };

    auto blur5Tap = [&](const std::vector<float>& src, uint32_t bw, uint32_t bh, float dx, float dy) -> std::vector<float>
    {
        std::vector<float> dst(static_cast<size_t>(bw) * bh * 3u, 0.0f);
        for (uint32_t y = 0u; y < bh; ++y)
        {
            const float v = (static_cast<float>(y) + 0.5f) / static_cast<float>(bh);
            for (uint32_t x = 0u; x < bw; ++x)
            {
                const float u = (static_cast<float>(x) + 0.5f) / static_cast<float>(bw);
                Vec3f c = sampleBilinear(src, bw, bh, u, v) * 0.2270270270f;
                c = c + (sampleBilinear(src, bw, bh, u + dx * 1.3846153846f, v + dy * 1.3846153846f)
                       + sampleBilinear(src, bw, bh, u - dx * 1.3846153846f, v - dy * 1.3846153846f)) * 0.3162162162f;
                c = c + (sampleBilinear(src, bw, bh, u + dx * 3.2307692308f, v + dy * 3.2307692308f)
                       + sampleBilinear(src, bw, bh, u - dx * 3.2307692308f, v - dy * 3.2307692308f)) * 0.0702702703f;
                const size_t i = (static_cast<size_t>(y) * bw + x) * 3u;
                dst[i + 0u] = c.x; dst[i + 1u] = c.y; dst[i + 2u] = c.z;
            }
        }
        return dst;
    };

    const uint32_t hw = std::max(1u, RoundToUint(wf / 2.0)), hh = std::max(1u, RoundToUint(hf / 2.0));
    const uint32_t qw = std::max(1u, RoundToUint(wf / 4.0)), qh = std::max(1u, RoundToUint(hf / 4.0));
    const uint32_t ew = std::max(1u, RoundToUint(wf / 8.0)), eh = std::max(1u, RoundToUint(hf / 8.0));

    const std::vector<float> halfBuf = downsample(sceneRgb, W, H, hw, hh, configuration.GlareThreshold);
    const std::vector<float> q1Init  = downsample(halfBuf, hw, hh, qw, qh, 0.0f);
    const std::vector<float> q2      = blur5Tap(q1Init, qw, qh, 1.0f / static_cast<float>(qw), 0.0f);
    const std::vector<float> q1      = blur5Tap(q2,     qw, qh, 0.0f, 1.0f / static_cast<float>(qh));
    const std::vector<float> e1Init  = downsample(q1, qw, qh, ew, eh, 0.0f);
    const std::vector<float> e2      = blur5Tap(e1Init, ew, eh, 1.5f / static_cast<float>(ew), 0.0f);
    const std::vector<float> e1      = blur5Tap(e2,     ew, eh, 0.0f, 1.5f / static_cast<float>(eh));

    // 4. Chromatic aberration, glare add, exposure, ACES filmic tonemap, vignette, gamma 2.2, film grain
    const float exposure      = configuration.ParticleUniforms.CompositeParameters[0];
    const float glareStrength = configuration.ParticleUniforms.CompositeParameters[1];
    const float fadeOpacity   = configuration.ParticleUniforms.CompositeParameters[2];
    const float timeSeed      = FractF(elapsed * 7.13f) * 100.0f;

    outPixelsRgba8.resize(static_cast<size_t>(W) * H);
    auto aces = [](float x) noexcept -> float
    {
        return ClampF((x * (2.51f * x + 0.03f)) / (x * (2.43f * x + 0.59f) + 0.14f), 0.0f, 1.0f);
    };
    auto grain = [](float px, float py) noexcept -> float
    {
        float x = FractF(px * 443.897f), y = FractF(py * 441.423f);
        const float d = x * (y + 19.19f) + y * (x + 19.19f);
        x += d; y += d;
        return FractF((x + y) * x);
    };

    for (uint32_t y = 0u; y < H; ++y)
    {
        const float uvY = (static_cast<float>(y) + 0.5f) / hf;
        const uint32_t outRow = topDownRows ? (H - 1u - y) : y;
        for (uint32_t x = 0u; x < W; ++x)
        {
            const float uvX = (static_cast<float>(x) + 0.5f) / wf;
            const float ccX = uvX - 0.5f, ccY = uvY - 0.5f;
            const float kCa = 0.0045f * (ccX * ccX + ccY * ccY) * 4.0f;
            const Vec3f cR = sampleBilinear(sceneRgb, W, H, uvX - ccX * kCa, uvY - ccY * kCa);
            const Vec3f cG = sampleBilinear(sceneRgb, W, H, uvX, uvY);
            const Vec3f cB = sampleBilinear(sceneRgb, W, H, uvX + ccX * kCa, uvY + ccY * kCa);
            const Vec3f b1 = sampleBilinear(q1, qw, qh, uvX, uvY);
            const Vec3f b2 = sampleBilinear(e1, ew, eh, uvX, uvY);

            Vec3f c {
                (cR.x + (b1.x * 0.55f + b2.x * 0.8f) * glareStrength) * exposure,
                (cG.y + (b1.y * 0.55f + b2.y * 0.8f) * glareStrength) * exposure,
                (cB.z + (b1.z * 0.55f + b2.z * 0.8f) * glareStrength) * exposure
            };
            const float vig = SmoothStepF(1.05f, 0.2f, std::hypot(ccX * 1.15f, ccY));
            const float vigMul = LerpF(0.55f, 1.0f, vig);
            const float gr = (grain(static_cast<float>(x) + 0.5f + timeSeed, static_cast<float>(y) + 0.5f + timeSeed) - 0.5f) * 0.035f;

            c.x = (SafePow(aces(c.x) * vigMul, 1.0f / 2.2f) + gr) * fadeOpacity;
            c.y = (SafePow(aces(c.y) * vigMul, 1.0f / 2.2f) + gr) * fadeOpacity;
            c.z = (SafePow(aces(c.z) * vigMul, 1.0f / 2.2f) + gr) * fadeOpacity;

            const uint32_t r8 = static_cast<uint32_t>(std::lround(ClampF(c.x, 0.0f, 1.0f) * 255.0f));
            const uint32_t g8 = static_cast<uint32_t>(std::lround(ClampF(c.y, 0.0f, 1.0f) * 255.0f));
            const uint32_t b8 = static_cast<uint32_t>(std::lround(ClampF(c.z, 0.0f, 1.0f) * 255.0f));
            outPixelsRgba8[static_cast<size_t>(outRow) * W + x] = (0xffu << 24u) | (b8 << 16u) | (g8 << 8u) | r8;
        }
    }
}

} // namespace Frontier::ParticleSpace
