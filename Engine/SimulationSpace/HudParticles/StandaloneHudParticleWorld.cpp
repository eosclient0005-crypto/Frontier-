/*============================================================================================================================================
                                                   STANDALONEHUDPARTICLEWORLD.CPP
============================================================================================================================================*/
// 🧩 Standalone interactive 3D HUD particle world using Frontier ForceFields::CurlNoise, ParticleSpace DOF Bokeh & Prismatic Lightning

#include "Engine/SimulationSpace/HudParticles/StandaloneHudParticleWorld.h"
#include "Engine/SimulationSpace/ForceFields/ForceFieldSampler.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>

namespace Frontier::SimulationSpace::HudParticles
{

namespace
{

constexpr float    kPi             = 3.14159265358979323846f;
constexpr float    kTwoPi          = 6.28318530717958647692f;
constexpr uint32_t kActiveBudget   = 6144u;
constexpr uint32_t kCrestLutSize   = 256u;
constexpr float    kCrestSpanS     = 3.40f; // S in [-1.70, +1.70]

[[nodiscard]] inline uint32_t HashU32(uint32_t X) noexcept
{
    X ^= X >> 16u;
    X *= 0x7FEB352Du;
    X ^= X >> 15u;
    X *= 0x846CA68Bu;
    X ^= X >> 16u;
    return X;
}

[[nodiscard]] inline float Hash01(uint32_t Seed) noexcept
{
    return static_cast<float>(HashU32(Seed) & 0x00FFFFFFu) / static_cast<float>(0x01000000u);
}

[[nodiscard]] inline float ClampF(float V, float Lo, float Hi) noexcept
{
    return std::max(Lo, std::min(V, Hi));
}

[[nodiscard]] inline float SmoothStep(float Edge0, float Edge1, float X) noexcept
{
    const float T = ClampF((X - Edge0) / std::max(1.0e-5f, Edge1 - Edge0), 0.0f, 1.0f);
    return T * T * (3.0f - 2.0f * T);
}

// Fast exact ACES Filmic + sRGB 2.2 LUT
[[nodiscard]] inline uint8_t AcesToSrgbByte(float X) noexcept
{
    static const std::array<uint8_t, 2048u> kLut = []()
    {
        std::array<uint8_t, 2048u> T {};
        for (std::size_t I = 0u; I < T.size(); ++I)
        {
            const float V       = (static_cast<float>(I) / 2047.0f) * 6.0f;
            const float Mapped  = (V * (2.51f * V + 0.03f)) / (V * (2.43f * V + 0.59f) + 0.14f);
            const float Clamped = ClampF(Mapped, 0.0f, 1.0f);
            const float Srgb    = std::pow(Clamped, 1.0f / 2.2f);
            T[I] = static_cast<uint8_t>(ClampF(Srgb * 255.0f + 0.5f, 0.0f, 255.0f));
        }
        return T;
    }();
    const float V = ClampF(X, 0.0f, 6.0f);
    return kLut[static_cast<std::size_t>(V * (2047.0f / 6.0f))];
}

struct ChipRectNorm
{
    HudButtonZoneId Id;
    float           U0;
    float           V0;
    float           U1;
    float           V1;
};

constexpr std::array<ChipRectNorm, 7u> kHudChipLayout {{
    { HudButtonZoneId::ModeStartup,     0.03f, 0.865f, 0.155f, 0.955f },
    { HudButtonZoneId::ModeCluster,     0.165f, 0.865f, 0.290f, 0.955f },
    { HudButtonZoneId::ModeSport,       0.300f, 0.865f, 0.425f, 0.955f },
    { HudButtonZoneId::ModeNitro,       0.435f, 0.865f, 0.560f, 0.955f },
    { HudButtonZoneId::ModeGearShift,   0.570f, 0.865f, 0.695f, 0.955f },
    { HudButtonZoneId::ModeBokehSpline, 0.705f, 0.865f, 0.830f, 0.955f },
    { HudButtonZoneId::TriggerPulse,    0.840f, 0.865f, 0.970f, 0.955f },
}};

[[nodiscard]] inline HudVec3 Cross(HudVec3 A, HudVec3 B) noexcept
{
    return {
        A.Y * B.Z - A.Z * B.Y,
        A.Z * B.X - A.X * B.Z,
        A.X * B.Y - A.Y * B.X
    };
}

[[nodiscard]] inline float Dot(HudVec3 A, HudVec3 B) noexcept
{
    return A.X * B.X + A.Y * B.Y + A.Z * B.Z;
}

[[nodiscard]] inline HudVec3 Normalize(HudVec3 V) noexcept
{
    const float LenSq = Dot(V, V);
    if (LenSq <= 1.0e-12f)
    {
        return { 0.0f, 1.0f, 0.0f };
    }
    const float Inv = 1.0f / std::sqrt(LenSq);
    return { V.X * Inv, V.Y * Inv, V.Z * Inv };
}

[[nodiscard]] inline bool IsDesign2ShockwaveMode(HudParticleDesignMode Mode) noexcept
{
    return Mode == HudParticleDesignMode::SportModeEngage;
}

[[nodiscard]] inline bool IsNitroWrapMode(HudParticleDesignMode Mode) noexcept
{
    return Mode == HudParticleDesignMode::NitroBoostSurge;
}

[[nodiscard]] inline bool IsRadialBokehSplineMode(HudParticleDesignMode Mode) noexcept
{
    return Mode == HudParticleDesignMode::GearShiftPulse;
}

[[nodiscard]] inline bool IsContinuousSplineWaveMode(HudParticleDesignMode Mode) noexcept
{
    return Mode == HudParticleDesignMode::BokehSplineWave;
}

// 3D aerodynamic hull dimensions for NitroBoostSurge object-wrapping shockwave
constexpr float kWrapHullRx = 0.78f;
constexpr float kWrapHullRy = 0.29f;
constexpr float kWrapHullRz = 0.37f;

[[nodiscard]] inline float EvaluateShockCrestDirect(float S, float TimeSec, float DoublePhase) noexcept
{
    const float N0 = Frontier::SimulationSpace::ForceFields::GradientNoise({ S * 1.85f, TimeSec * 0.45f, 1.7f });
    const float N1 = Frontier::SimulationSpace::ForceFields::GradientNoise({ S * 4.70f + 7.1f, -TimeSec * 0.85f, 4.3f });
    const float N2 = Frontier::SimulationSpace::ForceFields::GradientNoise({ S * 11.5f - 3.4f, TimeSec * 1.40f, 9.2f });
    const float N3 = Frontier::SimulationSpace::ForceFields::GradientNoise({ S * 24.0f + 1.9f, TimeSec * 2.10f, 14.5f });

    const float Ridge0 = 1.0f - std::fabs(N0);
    const float Ridge1 = 1.0f - std::fabs(N1);
    return 0.07f * std::sin(S * 1.4f + DoublePhase)
         + 0.14f * (Ridge0 - 0.5f)
         + 0.075f * (Ridge1 - 0.5f)
         + 0.038f * N2
         + 0.016f * N3;
}

inline void BuildShockCrestLut(std::array<float, kCrestLutSize>& OutLut, float TimeSec, float DoublePhase) noexcept
{
    for (uint32_t I = 0u; I < kCrestLutSize; ++I)
    {
        const float S = -0.5f * kCrestSpanS + (static_cast<float>(I) / static_cast<float>(kCrestLutSize - 1u)) * kCrestSpanS;
        OutLut[I] = EvaluateShockCrestDirect(S, TimeSec, DoublePhase);
    }
}

[[nodiscard]] inline float SampleShockCrestLut(const std::array<float, kCrestLutSize>& Lut, float S) noexcept
{
    const float T  = ClampF((S + 0.5f * kCrestSpanS) / kCrestSpanS, 0.0f, 0.9999f) * static_cast<float>(kCrestLutSize - 1u);
    const uint32_t I0 = static_cast<uint32_t>(T);
    const uint32_t I1 = std::min(kCrestLutSize - 1u, I0 + 1u);
    const float F     = T - static_cast<float>(I0);
    return Lut[I0] + (Lut[I1] - Lut[I0]) * F;
}

[[nodiscard]] inline float SampleCachedShockCrest(float S, float TimeSec, float DoublePhase) noexcept
{
    static thread_local std::array<float, kCrestLutSize> sCacheLut {};
    static thread_local float sCacheTime  = -1.0e9f;
    static thread_local float sCachePhase = -1.0e9f;
    if (std::fabs(TimeSec - sCacheTime) > 1.0e-5f || std::fabs(DoublePhase - sCachePhase) > 1.0e-5f)
    {
        BuildShockCrestLut(sCacheLut, TimeSec, DoublePhase);
        sCacheTime  = TimeSec;
        sCachePhase = DoublePhase;
    }
    return SampleShockCrestLut(sCacheLut, S);
}

inline void EvaluateSpectralBeamColor(float LaneSeed, float BoostWarmth, float& OutR, float& OutG, float& OutB) noexcept
{
    const float P = LaneSeed - std::floor(LaneSeed);
    if (P < 0.25f)
    {
        OutR = 0.14f; OutG = 0.44f; OutB = 1.48f;
    }
    else if (P < 0.53f)
    {
        OutR = 0.22f; OutG = 0.98f; OutB = 1.56f;
    }
    else if (P < 0.72f)
    {
        OutR = 1.12f; OutG = 1.40f; OutB = 1.65f;
    }
    else if (P < 0.87f)
    {
        OutR = 0.84f; OutG = 0.30f; OutB = 1.50f;
    }
    else
    {
        OutR = 1.44f + BoostWarmth * 0.35f;
        OutG = 0.74f;
        OutB = 0.24f;
    }
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                    LIFECYCLE
//------------------------------------------------------------------------------------------------------------------------

StandaloneHudParticleWorld::StandaloneHudParticleWorld() noexcept
{
    Initialize(kDefaultWidthPx, kDefaultHeightPx);
}

void StandaloneHudParticleWorld::Initialize(uint32_t WidthPx, uint32_t HeightPx)
{
    WidthPx_  = std::clamp(WidthPx, 128u, 1600u);
    HeightPx_ = std::clamp(HeightPx, 64u, 900u);

    const std::size_t PixelCount = static_cast<std::size_t>(WidthPx_) * static_cast<std::size_t>(HeightPx_);
    FrameRgba8_.assign(PixelCount * 4u, 0u);
    AccumRgb_.assign(PixelCount * 3u, 0.0f);

    BloomW_ = std::max(16u, WidthPx_ / 4u);
    BloomH_ = std::max(16u, HeightPx_ / 4u);
    const std::size_t BloomCount = static_cast<std::size_t>(BloomW_) * static_cast<std::size_t>(BloomH_) * 3u;
    BloomA_.assign(BloomCount, 0.0f);
    BloomB_.assign(BloomCount, 0.0f);

    if (!CurlBuilt_)
    {
        BuildCurlLattice();
    }

    Initialized_ = true;
    ResetMode(CurrentMode_);
}

void StandaloneHudParticleWorld::ResetMode(HudParticleDesignMode Mode) noexcept
{
    CurrentMode_        = Mode;
    HoveredZone_        = HudButtonZoneId::None;
    ModeElapsedSeconds_ = 0.0f;
    PulseSeconds_       = (Mode == HudParticleDesignMode::GearShiftPulse) ? 0.65f : 0.30f;
    SeedParticlesForMode(Mode);
}

const char* StandaloneHudParticleWorld::ModeDisplayLabel(HudParticleDesignMode Mode) noexcept
{
    switch (Mode)
    {
        case HudParticleDesignMode::OsStartupWake:      return "Nebula Curl Vortex";
        case HudParticleDesignMode::InteractiveCluster: return "Interactive Curl Bokeh";
        case HudParticleDesignMode::SportModeEngage:    return "Prismatic Shockwave";
        case HudParticleDesignMode::NitroBoostSurge:    return "3D Wrapped Bow Shock";
        case HudParticleDesignMode::GearShiftPulse:     return "Radial Bokeh Splines";
        case HudParticleDesignMode::BokehSplineWave:    return "Growing Spline Wave";
        default:                                        return "HUD Particle World";
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                  CURL NOISE LATTICE (Frontier ForceFields::CurlNoise)
//------------------------------------------------------------------------------------------------------------------------

void StandaloneHudParticleWorld::BuildCurlLattice() noexcept
{
    for (uint32_t Z = 0u; Z < kCurlGridZ; ++Z)
    {
        const float Wz = -1.35f + (static_cast<float>(Z) / static_cast<float>(kCurlGridZ - 1u)) * 2.70f;
        for (uint32_t Y = 0u; Y < kCurlGridY; ++Y)
        {
            const float Wy = -1.10f + (static_cast<float>(Y) / static_cast<float>(kCurlGridY - 1u)) * 2.20f;
            for (uint32_t X = 0u; X < kCurlGridX; ++X)
            {
                const float Wx = -1.60f + (static_cast<float>(X) / static_cast<float>(kCurlGridX - 1u)) * 3.20f;
                const auto C0 = Frontier::SimulationSpace::ForceFields::CurlNoise({ Wx * 1.15f + 2.3f, Wy * 1.15f - 1.1f, Wz * 1.15f + 0.7f });
                const auto C1 = Frontier::SimulationSpace::ForceFields::CurlNoise({ Wx * 2.55f - 4.7f, Wy * 2.55f + 3.2f, Wz * 2.55f - 2.1f });
                const std::size_t Idx = (static_cast<std::size_t>(Z) * kCurlGridY + Y) * kCurlGridX + X;
                CurlGrid_[Idx] = {
                    C0[0] * 0.42f + C1[0] * 0.18f,
                    C0[1] * 0.42f + C1[1] * 0.18f,
                    C0[2] * 0.42f + C1[2] * 0.18f
                };
            }
        }
    }
    CurlBuilt_ = true;
}

HudVec3 StandaloneHudParticleWorld::SampleCurlLattice(float X, float Y, float Z) const noexcept
{
    const float U = ClampF((X + 1.60f) * (static_cast<float>(kCurlGridX - 1u) / 3.20f), 0.0f, static_cast<float>(kCurlGridX - 1u) - 0.001f);
    const float V = ClampF((Y + 1.10f) * (static_cast<float>(kCurlGridY - 1u) / 2.20f), 0.0f, static_cast<float>(kCurlGridY - 1u) - 0.001f);
    const float W = ClampF((Z + 1.35f) * (static_cast<float>(kCurlGridZ - 1u) / 2.70f), 0.0f, static_cast<float>(kCurlGridZ - 1u) - 0.001f);

    const uint32_t X0 = static_cast<uint32_t>(U);
    const uint32_t Y0 = static_cast<uint32_t>(V);
    const uint32_t Z0 = static_cast<uint32_t>(W);
    const float Fx = U - static_cast<float>(X0);
    const float Fy = V - static_cast<float>(Y0);
    const float Fz = W - static_cast<float>(Z0);

    const auto at = [&](uint32_t Ix, uint32_t Iy, uint32_t Iz) noexcept -> const HudVec3&
    {
        return CurlGrid_[(static_cast<std::size_t>(Iz) * kCurlGridY + Iy) * kCurlGridX + Ix];
    };

    const HudVec3& C000 = at(X0, Y0, Z0);
    const HudVec3& C100 = at(X0 + 1u, Y0, Z0);
    const HudVec3& C010 = at(X0, Y0 + 1u, Z0);
    const HudVec3& C110 = at(X0 + 1u, Y0 + 1u, Z0);
    const HudVec3& C001 = at(X0, Y0, Z0 + 1u);
    const HudVec3& C101 = at(X0 + 1u, Y0, Z0 + 1u);
    const HudVec3& C011 = at(X0, Y0 + 1u, Z0 + 1u);
    const HudVec3& C111 = at(X0 + 1u, Y0 + 1u, Z0 + 1u);

    auto interp = [&](float A, float B, float C, float D, float E, float F, float G, float H) noexcept -> float
    {
        const float P0 = A + (B - A) * Fx;
        const float P1 = C + (D - C) * Fx;
        const float P2 = E + (F - E) * Fx;
        const float P3 = G + (H - G) * Fx;
        const float Q0 = P0 + (P1 - P0) * Fy;
        const float Q1 = P2 + (P3 - P2) * Fy;
        return Q0 + (Q1 - Q0) * Fz;
    };

    return {
        interp(C000.X, C100.X, C010.X, C110.X, C001.X, C101.X, C011.X, C111.X),
        interp(C000.Y, C100.Y, C010.Y, C110.Y, C001.Y, C101.Y, C011.Y, C111.Y),
        interp(C000.Z, C100.Z, C010.Z, C110.Z, C001.Z, C101.Z, C011.Z, C111.Z)
    };
}

//------------------------------------------------------------------------------------------------------------------------
//                                  ANALYTICAL 3D RAY-PLANE INTERSECTION & INTERACTION
//------------------------------------------------------------------------------------------------------------------------

HudDisplayRayHit StandaloneHudParticleWorld::EvaluateDisplayRayHit(
    const HudDisplaySurface3D& Surface,
    HudVec3                    RayOriginWorld,
    HudVec3                    RayDirectionWorld) noexcept
{
    HudDisplayRayHit Result {};
    const HudVec3 RAxis  = Normalize(Surface.RightAxisWorld);
    const HudVec3 UAxis  = Normalize(Surface.UpAxisWorld);
    const HudVec3 Normal = Normalize(Cross(RAxis, UAxis));
    const HudVec3 RayDir = Normalize(RayDirectionWorld);

    const float Denom = Dot(RayDir, Normal);
    if (std::fabs(Denom) <= 1.0e-5f)
    {
        return Result;
    }

    const HudVec3 Delta {
        Surface.OriginWorld.X - RayOriginWorld.X,
        Surface.OriginWorld.Y - RayOriginWorld.Y,
        Surface.OriginWorld.Z - RayOriginWorld.Z
    };
    const float Dist = Dot(Delta, Normal) / Denom;
    if (Dist <= 0.001f)
    {
        return Result;
    }

    const HudVec3 HitPos {
        RayOriginWorld.X + RayDir.X * Dist,
        RayOriginWorld.Y + RayDir.Y * Dist,
        RayOriginWorld.Z + RayDir.Z * Dist
    };
    const HudVec3 Rel {
        HitPos.X - Surface.OriginWorld.X,
        HitPos.Y - Surface.OriginWorld.Y,
        HitPos.Z - Surface.OriginWorld.Z
    };

    const float U = Dot(Rel, RAxis) / std::max(0.01f, Surface.WidthMeters);
    const float V = 1.0f - (Dot(Rel, UAxis) / std::max(0.01f, Surface.HeightMeters));
    if (U < 0.0f || U > 1.0f || V < 0.0f || V > 1.0f)
    {
        return Result;
    }

    Result.Hit            = true;
    Result.DistanceMeters = Dist;
    Result.U              = U;
    Result.V              = V;
    Result.WorldPoint     = HitPos;
    Result.HoveredZone    = HudButtonZoneId::None;

    for (const auto& Chip : kHudChipLayout)
    {
        if (U >= Chip.U0 && U <= Chip.U1 && V >= Chip.V0 && V <= Chip.V1)
        {
            Result.HoveredZone = Chip.Id;
            break;
        }
    }

    return Result;
}

bool StandaloneHudParticleWorld::HandleDisplayHit(
    const HudDisplayRayHit& Hit,
    bool                    Clicked,
    HudInteractiveInput&    InOutInput) noexcept
{
    if (!Hit.Hit)
    {
        HoveredZone_             = HudButtonZoneId::None;
        InOutInput.PointerActive = false;
        return false;
    }

    HoveredZone_              = Hit.HoveredZone;
    InOutInput.PointerActive  = true;
    InOutInput.PointerU       = Hit.U;
    InOutInput.PointerV       = Hit.V;
    InOutInput.PointerClicked = Clicked;

    if (!Clicked)
    {
        return false;
    }

    switch (Hit.HoveredZone)
    {
        case HudButtonZoneId::ModeStartup:   InOutInput.ActiveMode = HudParticleDesignMode::OsStartupWake; return true;
        case HudButtonZoneId::ModeCluster:   InOutInput.ActiveMode = HudParticleDesignMode::InteractiveCluster; return true;
        case HudButtonZoneId::ModeSport:     InOutInput.ActiveMode = HudParticleDesignMode::SportModeEngage; return true;
        case HudButtonZoneId::ModeNitro:     InOutInput.ActiveMode = HudParticleDesignMode::NitroBoostSurge; return true;
        case HudButtonZoneId::ModeGearShift:
            InOutInput.ActiveMode        = HudParticleDesignMode::GearShiftPulse;
            InOutInput.TriggerShiftPulse = true;
            return true;
        case HudButtonZoneId::ModeBokehSpline:
            InOutInput.ActiveMode        = HudParticleDesignMode::BokehSplineWave;
            return true;
        case HudButtonZoneId::TriggerPulse:
            PulseSeconds_                = 0.70f;
            InOutInput.TriggerShiftPulse = true;
            return true;
        case HudButtonZoneId::None:
        case HudButtonZoneId::Count:
        default:
            PulseSeconds_ = 0.50f;
            return true;
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                      PARTICLE SEEDING & CURL / SHOCKWAVE SPAWNS
//------------------------------------------------------------------------------------------------------------------------

void StandaloneHudParticleWorld::RespawnParticle(uint32_t Index, uint32_t SeedBase) noexcept
{
    HudParticleRecord& P = Particles_[Index];
    const float R0 = Hash01(SeedBase + 11u);
    const float R1 = Hash01(SeedBase + 29u);
    const float R2 = Hash01(SeedBase + 47u);
    const float R3 = Hash01(SeedBase + 71u);
    const float U  = static_cast<float>(Index) / static_cast<float>(ActiveCount_);

    P.SizeSeed = 0.18f + 0.82f * R2;
    P.AgeSec   = R0 * 2.2f;

    if (IsRadialBokehSplineMode(CurrentMode_))
    {
        // GearShiftPulse: Shockwave-pulsing radial bokeh orbs & light beads riding the fiber-optic portal splines
        const float Angle   = U * kTwoPi + (R1 - 0.5f) * 0.14f;
        const float Rad     = 0.24f + std::pow(R0, 0.85f) * 1.15f;
        const float Tilt    = -0.40f;
        const float Rx      = Rad * std::cos(Angle) * 1.15f;
        const float Ry      = Rad * std::sin(Angle) * 0.72f;
        P.PosX     = Rx * std::cos(Tilt) - Ry * std::sin(Tilt);
        P.PosY     = Rx * std::sin(Tilt) + Ry * std::cos(Tilt);
        P.PosZ     = (R3 - 0.5f) * 1.45f;
        P.VelX     = std::cos(Angle) * (0.45f + 0.55f * R2);
        P.VelY     = std::sin(Angle) * (0.35f + 0.45f * R2);
        P.VelZ     = (R3 - 0.5f) * 0.22f;
        P.Lifetime = 1.6f + R1 * 1.4f;
        P.AgeSec   = R0 * P.Lifetime * 0.8f;

        const float Tint = R2;
        P.ColorR = 0.30f + 0.75f * Tint;
        P.ColorG = 0.82f + 0.45f * Tint;
        P.ColorB = 1.42f + 0.25f * Tint;
    }
    else if (IsContinuousSplineWaveMode(CurrentMode_))
    {
        // BokehSplineWave: Luminous bokeh tips & sparkling fiber nodes riding the undulating 3D wave sheet
        const float WaveX = (U - 0.5f) * 2.85f;
        const float SheetZ = -0.68f + R0 * 1.65f;
        const float Undul  = 0.22f * std::sin(WaveX * 2.25f + SheetZ * 1.9f + ClockSeconds_ * 0.75f)
                           + 0.10f * std::cos(WaveX * 4.40f - SheetZ * 2.4f);
        P.PosX     = WaveX;
        P.PosY     = Undul - 0.14f + SheetZ * 0.18f + (R1 - 0.5f) * 0.05f;
        P.PosZ     = SheetZ;
        P.VelX     = 0.55f + 0.40f * R2;
        P.VelY     = 0.06f * std::cos(WaveX * 2.25f);
        P.VelZ     = 0.0f;
        P.Lifetime = 1.8f + R1 * 1.6f;
        P.AgeSec   = R0 * P.Lifetime * 0.8f;

        const float WarmOrTeal = R3;
        if (WarmOrTeal > 0.82f)
        {
            P.ColorR = 0.75f; P.ColorG = 1.38f; P.ColorB = 1.05f; // emerald-ice glint
        }
        else
        {
            P.ColorR = 0.26f + 0.55f * R2;
            P.ColorG = 0.92f + 0.42f * R2;
            P.ColorB = 1.45f;
        }
    }
    else if (IsNitroWrapMode(CurrentMode_))
    {
        // NitroBoostSurge: Prismatic streams & bow-shock collar wrapping around a 3D aerodynamic body
        // Spawn across the curved 3D windward nose/crown/flank shell so streams continuously wrap over & around the hull
        const float Alpha = 0.06f + R0 * 0.80f * kPi; // 0 = front nose (-Rx), pi = tail (+Rx)
        const float Phi   = (U * 23.0f + R1 * 0.35f) * kTwoPi;
        const float Layer = 1.032f + static_cast<float>(Index % 6u) * 0.052f;

        const float CosA  = std::cos(Alpha);
        const float SinA  = std::sin(Alpha);
        const float CosP  = std::cos(Phi);
        const float SinP  = std::sin(Phi);

        P.PosX = -kWrapHullRx * Layer * CosA;
        P.PosY =  kWrapHullRy * Layer * SinA * SinP;
        P.PosZ =  kWrapHullRz * Layer * SinA * CosP;

        // Initial tangent velocity wrapping smoothly around the 3D ellipsoid from nose toward tail
        const HudVec3 SurfN = Normalize({
            P.PosX / (kWrapHullRx * kWrapHullRx),
            P.PosY / (kWrapHullRy * kWrapHullRy),
            P.PosZ / (kWrapHullRz * kWrapHullRz)
        });
        const HudVec3 Flow { 0.96f, -0.10f, 0.12f };
        const float   DotFN = Dot(Flow, SurfN);
        const HudVec3 Tang  = Normalize({ Flow.X - SurfN.X * DotFN, Flow.Y - SurfN.Y * DotFN, Flow.Z - SurfN.Z * DotFN });
        const float   Speed = 1.55f + 0.85f * R2;

        P.VelX     = Tang.X * Speed;
        P.VelY     = Tang.Y * Speed;
        P.VelZ     = Tang.Z * Speed;
        P.Lifetime = 0.95f + 0.65f * R1;
        P.AgeSec   = R0 * P.Lifetime * 0.65f;

        float Cr = 0.25f, Cg = 0.95f, Cb = 1.50f;
        const float LaneKey = (Phi / kTwoPi) * 3.0f + static_cast<float>(Index % 5u) * 0.14f;
        EvaluateSpectralBeamColor(LaneKey, 0.42f, Cr, Cg, Cb);
        P.ColorR = Cr;
        P.ColorG = Cg;
        P.ColorB = Cb;
    }
    else if (IsDesign2ShockwaveMode(CurrentMode_))
    {
        constexpr float Angle = -0.63f;
        const float CosA    = std::cos(Angle);
        const float SinA    = std::sin(Angle);
        const float Tx      = CosA;
        const float Ty      = SinA;
        const float Nx      = -SinA;
        const float Ny      = CosA;

        const bool  IsMesh   = (Index % 4u == 0u);
        const float S        = (U - 0.5f) * 3.10f + (R1 - 0.5f) * 0.06f;
        const float CrestN   = SampleCachedShockCrest(S, ClockSeconds_, 0.0f);
        const float UpDist   = IsMesh ? (0.015f + R0 * 0.32f) : (0.02f + std::pow(R0, 0.85f) * 2.00f);
        const float NCoord   = CrestN - UpDist;

        P.PosX     = Tx * S + Nx * NCoord;
        P.PosY     = Ty * S + Ny * NCoord;
        P.PosZ     = (R3 - 0.5f) * 0.14f;

        const float Speed = 2.4f + 1.4f * R2;
        P.VelX     = Nx * Speed;
        P.VelY     = Ny * Speed;
        P.VelZ     = 0.0f;
        P.Lifetime = 0.85f + 0.65f * R1;

        float Cr = 0.25f, Cg = 0.95f, Cb = 1.50f;
        const float LaneKey = S * 3.2f + (R1 - 0.5f) * 0.10f;
        EvaluateSpectralBeamColor(LaneKey, 0.0f, Cr, Cg, Cb);
        if (IsMesh)
        {
            Cr = Cr * 0.55f + 0.18f;
            Cg = Cg * 0.72f + 0.45f;
            Cb = Cb * 0.86f + 0.52f;
        }
        P.ColorR = Cr;
        P.ColorG = Cg;
        P.ColorB = Cb;
    }
    else
    {
        // Design 1: Coherent UV Parametric Folded Curl Sheets (smooth billowing smoke caustics!) + sparse Hero Bokeh (~2.5%)
        const uint32_t RoleMod  = Index % 100u;
        const bool IsBokehHero  = (RoleMod >= 97u); // ~230 clean, creamy optical bokeh orbs
        const bool IsCoreAmber  = (!IsBokehHero && RoleMod < 25u);

        if (IsBokehHero)
        {
            const float Angle  = R0 * kTwoPi;
            const float Rad    = 0.42f + 0.92f * std::sqrt(R1);
            P.PosX     = std::cos(Angle) * Rad * 1.32f;
            P.PosY     = std::sin(Angle) * Rad * 0.76f;
            P.PosZ     = (R3 < 0.5f) ? (-0.95f + R3 * 0.70f) : (0.48f + R3 * 0.48f);
            if ((Index % 2u) == 0u)
            {
                P.ColorR = 1.36f; P.ColorG = 0.94f; P.ColorB = 0.48f;
            }
            else
            {
                P.ColorR = 0.78f; P.ColorG = 1.06f; P.ColorB = 1.40f;
            }
            P.Lifetime = 7.5f + R2 * 4.0f;
            const HudVec3 C = SampleCurlLattice(P.PosX, P.PosY, P.PosZ);
            P.VelX = C.X * 0.16f; P.VelY = C.Y * 0.16f; P.VelZ = C.Z * 0.12f;
        }
        else
        {
            // Structured 2D UV sheets with organic jitter -> folds coherently into silky caustic vapor without beaded lines
            const uint32_t GridU = 96u;
            const uint32_t GridV = std::max(1u, ActiveCount_ / GridU);
            const uint32_t Iu    = Index % GridU;
            const uint32_t Iv    = Index / GridU;
            const float    Fu    = (static_cast<float>(Iu) + (R0 - 0.5f) * 1.15f) / static_cast<float>(GridU);
            const float    Fv    = (static_cast<float>(Iv) + (R1 - 0.5f) * 1.15f) / static_cast<float>(GridV);

            const float Phi      = Fu * kTwoPi;
            const float Theta    = (0.10f + 0.80f * Fv) * kPi;
            const float SinT     = std::sin(Theta);
            const float DirX     = SinT * std::cos(Phi);
            const float DirY     = std::cos(Theta);
            const float DirZ     = SinT * std::sin(Phi);

            float Radius = 0.65f;
            if (IsCoreAmber)
            {
                Radius   = 0.24f + 0.22f * std::sin(Phi * 2.0f + Fv * kPi);
                P.ColorR = 1.48f - 0.20f * R3;
                P.ColorG = 0.96f - 0.28f * R3;
                P.ColorB = 0.42f - 0.14f * R3;
                P.Lifetime = 5.8f + R2 * 3.2f;
            }
            else
            {
                const uint32_t ShellIdx = (Iv % 4u);
                const float ShellRadii[4] { 0.45f, 0.64f, 0.83f, 1.02f };
                Radius   = ShellRadii[ShellIdx] * (0.96f + 0.08f * std::sin(Phi * 3.0f));
                const float SilverMix = 0.35f + 0.65f * R3;
                P.ColorR = 0.44f + 0.52f * SilverMix;
                P.ColorG = 0.74f + 0.36f * SilverMix;
                P.ColorB = 1.16f + 0.28f * SilverMix;
                P.Lifetime = 6.8f + R2 * 3.8f;
            }

            float X = DirX * Radius * 1.24f;
            float Y = DirY * Radius * 0.84f;
            float Z = DirZ * Radius * 0.80f;

            // Multi-step coherent curl fold so frame 0 opens with crisp translucent caustic ridges
            const HudVec3 C0 = SampleCurlLattice(X, Y, Z);
            X += C0.X * 0.34f;
            Y += C0.Y * 0.34f;
            Z += C0.Z * 0.34f;
            const HudVec3 C1 = SampleCurlLattice(X, Y, Z);
            X += C1.X * 0.16f;
            Y += C1.Y * 0.16f;
            Z += C1.Z * 0.16f;

            P.PosX = X;
            P.PosY = Y;
            P.PosZ = Z;
            P.VelX = C1.X * 0.24f;
            P.VelY = C1.Y * 0.24f;
            P.VelZ = C1.Z * 0.24f;
        }
    }
}

void StandaloneHudParticleWorld::SeedParticlesForMode(HudParticleDesignMode Mode) noexcept
{
    CurrentMode_ = Mode;
    ActiveCount_ = kActiveBudget;
    const uint32_t ModeSalt = (static_cast<uint32_t>(Mode) + 1u) * 97777u;
    for (uint32_t I = 0u; I < ActiveCount_; ++I)
    {
        RespawnParticle(I, ModeSalt + I * 37u);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                      ISOLATED 3D WORLD SIMULATION STEP
//------------------------------------------------------------------------------------------------------------------------

void StandaloneHudParticleWorld::StepSimulation(float DeltaSeconds, const HudInteractiveInput& Input) noexcept
{
    if (!Initialized_)
    {
        Initialize(kDefaultWidthPx, kDefaultHeightPx);
    }

    const auto SimStart = std::chrono::steady_clock::now();
    const float Dt      = ClampF(DeltaSeconds, 0.0005f, 0.05f);

    if (Input.ActiveMode != CurrentMode_)
    {
        ResetMode(Input.ActiveMode);
    }
    if (Input.TriggerShiftPulse)
    {
        ShiftDirection_ = Input.TriggerShiftUpshift ? 1.0f : -1.0f;
        PulseSeconds_   = 0.72f;
    }
    if (Input.PointerClicked)
    {
        PulseSeconds_ = std::max(PulseSeconds_, 0.55f);
    }

    LastInput_          = Input;
    ClockSeconds_       += Dt;
    ModeElapsedSeconds_ += Dt;
    PulseSeconds_       = std::max(0.0f, PulseSeconds_ - Dt);

    const float PulseAmp  = ClampF(PulseSeconds_ / 0.70f, 0.0f, 1.0f);
    PointerWorldX_        = (Input.PointerU - 0.5f) * 2.30f;
    PointerWorldY_        = (0.5f - Input.PointerV) * 1.15f;

    const float SpeedBoost = 0.75f + ClampF(Input.SpeedNormalized, 0.0f, 1.0f) * 0.90f;
    const float RpmBoost   = 0.70f + ClampF(Input.RpmNormalized,   0.0f, 1.0f) * 0.95f;
    const float NitroGain  = 0.85f + ClampF(Input.NitroCharge01,   0.0f, 1.0f) * 1.15f;

    const bool ShockMode     = IsDesign2ShockwaveMode(CurrentMode_);
    const bool WrapMode      = IsNitroWrapMode(CurrentMode_);
    const bool RadialSplMode = IsRadialBokehSplineMode(CurrentMode_);
    const bool WaveSplMode   = IsContinuousSplineWaveMode(CurrentMode_);
    constexpr float Angle = -0.63f;
    const float Tx        = std::cos(Angle);
    const float Ty        = std::sin(Angle);
    const float Nx        = -Ty;
    const float Ny        = Tx;

    std::array<float, kCrestLutSize> CrestLut {};
    if (ShockMode)
    {
        BuildShockCrestLut(CrestLut, ClockSeconds_, 0.0f);
    }

    const HudVec3 AeroFlow = Normalize({ 0.96f, -0.10f, 0.12f });

    if (RadialSplMode || WaveSplMode)
    {
        // Optical spline modes evaluate analytical 3D wave/portal geometry directly in DrawBokehSplinesAndStreamlines
        const auto SimEnd = std::chrono::steady_clock::now();
        Telemetry_.ActiveParticles  = ActiveCount_;
        Telemetry_.LastSimulateMs   = static_cast<float>(std::chrono::duration<double, std::milli>(SimEnd - SimStart).count());
        Telemetry_.ModeTransition01 = ClampF(ModeElapsedSeconds_ * 0.85f, 0.0f, 1.0f);
        Telemetry_.ActivePulse01    = PulseAmp;
        return;
    }

    for (uint32_t I = 0u; I < ActiveCount_; ++I)
    {
        HudParticleRecord& P = Particles_[I];
        P.AgeSec += Dt;

        if (RadialSplMode)
        {
            const float Rad = std::hypot(P.PosX, P.PosY);
            if (P.AgeSec >= P.Lifetime || Rad > 1.75f)
            {
                RespawnParticle(I, static_cast<uint32_t>(ClockSeconds_ * 1000.0f) + I * 53u);
                P.AgeSec = 0.02f;
            }
            const HudVec3 Curl = SampleCurlLattice(P.PosX, P.PosY, P.PosZ);
            const float   ExpV = (0.38f + PulseAmp * 0.95f) * SpeedBoost;
            const HudVec3 Dir  = Normalize({ P.PosX, P.PosY, P.PosZ * 0.4f });
            P.VelX += (Dir.X * ExpV + Curl.X * 0.35f - P.VelX) * (5.5f * Dt);
            P.VelY += (Dir.Y * ExpV + Curl.Y * 0.35f - P.VelY) * (5.5f * Dt);
            P.VelZ += (Dir.Z * ExpV + Curl.Z * 0.25f - P.VelZ) * (5.5f * Dt);
        }
        else if (WaveSplMode)
        {
            if (P.AgeSec >= P.Lifetime || P.PosX > 1.58f)
            {
                RespawnParticle(I, static_cast<uint32_t>(ClockSeconds_ * 1000.0f) + I * 53u);
                P.PosX   = -1.52f + 0.18f * Hash01(I * 41u + 9u);
                P.AgeSec = 0.02f;
            }
            const float WaveSlope = 0.22f * 2.25f * std::cos(P.PosX * 2.25f + P.PosZ * 1.9f + ClockSeconds_ * 0.75f);
            const float FlowSpd   = (0.62f + 0.48f * P.SizeSeed) * SpeedBoost * (1.0f + PulseAmp * 0.55f);
            P.VelX += (FlowSpd - P.VelX) * (6.0f * Dt);
            P.VelY += (FlowSpd * WaveSlope * 0.65f - P.VelY) * (6.0f * Dt);
            P.VelZ *= (1.0f - 2.0f * Dt);
        }
        else if (WrapMode)
        {
            // NitroBoostSurge: geodesic 3D surface wrap around the ellipsoidal object
            const float Ex = P.PosX / kWrapHullRx;
            const float Ey = P.PosY / kWrapHullRy;
            const float Ez = P.PosZ / kWrapHullRz;
            const float EllipR = std::sqrt(std::max(1.0e-5f, Ex * Ex + Ey * Ey + Ez * Ez));

            if (P.AgeSec >= P.Lifetime || P.PosX > kWrapHullRx * 1.85f)
            {
                RespawnParticle(I, static_cast<uint32_t>(ClockSeconds_ * 1000.0f) + I * 53u);
                P.AgeSec = 0.01f;
                // Keep newly wrapped particles near the windward nose/shoulders
                P.PosX = -kWrapHullRx * (0.35f + 0.68f * Hash01(I * 97u + 3u));
            }
            else
            {
                const HudVec3 SurfN = Normalize({
                    P.PosX / (kWrapHullRx * kWrapHullRx),
                    P.PosY / (kWrapHullRy * kWrapHullRy),
                    P.PosZ / (kWrapHullRz * kWrapHullRz)
                });
                const float   DotFN  = Dot(AeroFlow, SurfN);
                const HudVec3 Tang   = Normalize({ AeroFlow.X - SurfN.X * DotFN, AeroFlow.Y - SurfN.Y * DotFN, AeroFlow.Z - SurfN.Z * DotFN });
                const HudVec3 Swirl  = Cross(AeroFlow, SurfN);
                const float   ShellT = 1.032f + static_cast<float>(I % 6u) * 0.052f;

                // Wrap tightly over the nose/shoulders, then peel smoothly off the flanks into a non-pinching slipstream wake
                const float   TailT    = ClampF((P.PosX - kWrapHullRx * 0.15f) / (kWrapHullRx * 0.85f), 0.0f, 1.0f);
                const float   WakeLift = (P.PosX > kWrapHullRx * 0.25f) ? (TailT * 0.48f) : ((ShellT - EllipR) * 8.5f);
                const float   Speed    = (1.75f + 0.90f * P.SizeSeed) * NitroGain * (1.0f + PulseAmp * 0.75f);
                const float   SwirlK   = ((I & 1u) == 0u ? 0.22f : -0.18f);

                // Blend from geodesic surface-tangent flow on the bow into straight forward aerodynamic slipstream past mid-body
                const float   FlowMix  = TailT * 0.85f;
                const HudVec3 Dir      = Normalize({
                    Tang.X * (1.0f - FlowMix) + AeroFlow.X * FlowMix,
                    Tang.Y * (1.0f - FlowMix) + AeroFlow.Y * FlowMix,
                    Tang.Z * (1.0f - FlowMix) + AeroFlow.Z * FlowMix
                });

                const float TargetVx = Dir.X * Speed + Swirl.X * SwirlK + SurfN.X * WakeLift;
                const float TargetVy = Dir.Y * Speed + Swirl.Y * SwirlK + SurfN.Y * WakeLift;
                const float TargetVz = Dir.Z * Speed + Swirl.Z * SwirlK + SurfN.Z * WakeLift;

                P.VelX += (TargetVx - P.VelX) * (9.5f * Dt);
                P.VelY += (TargetVy - P.VelY) * (9.5f * Dt);
                P.VelZ += (TargetVz - P.VelZ) * (9.5f * Dt);
            }
        }
        else if (ShockMode)
        {
            const float S      = P.PosX * Tx + P.PosY * Ty;
            const float NCoord = P.PosX * Nx + P.PosY * Ny;
            const float CrestN = SampleShockCrestLut(CrestLut, S);
            const bool  IsMesh = (I % 4u == 0u);

            if (P.AgeSec >= P.Lifetime || NCoord > CrestN + 0.02f)
            {
                RespawnParticle(I, static_cast<uint32_t>(ClockSeconds_ * 1000.0f) + I * 53u);
                P.AgeSec = 0.01f;
            }
            else
            {
                if (IsMesh)
                {
                    const float WaveT = std::sin(S * 14.0f + ClockSeconds_ * 4.5f) * 0.25f;
                    P.VelX = (Nx * 0.65f + Tx * WaveT) * SpeedBoost;
                    P.VelY = (Ny * 0.65f + Ty * WaveT) * SpeedBoost;
                }
                else
                {
                    P.VelX = Nx * (2.65f * SpeedBoost);
                    P.VelY = Ny * (2.65f * SpeedBoost);
                }
            }
        }
        else
        {
            if (P.AgeSec >= P.Lifetime)
            {
                RespawnParticle(I, static_cast<uint32_t>(ClockSeconds_ * 1000.0f) + I * 53u);
                P.AgeSec = 0.02f;
            }

            const HudVec3 Curl = SampleCurlLattice(P.PosX, P.PosY, P.PosZ);
            const float   Turb = (CurrentMode_ == HudParticleDesignMode::GearShiftPulse)
                                   ? (0.85f + PulseAmp * 1.35f)
                                   : (0.62f * RpmBoost);

            const float VortexSpin = (CurrentMode_ == HudParticleDesignMode::GearShiftPulse)
                                         ? (ShiftDirection_ * (0.45f + PulseAmp * 1.45f))
                                         : 0.16f;
            const float RadialPush = (CurrentMode_ == HudParticleDesignMode::GearShiftPulse)
                                         ? (0.12f + PulseAmp * 0.65f)
                                         : 0.055f;

            const float TargetVx = Curl.X * Turb - P.PosZ * VortexSpin + P.PosX * RadialPush;
            const float TargetVy = Curl.Y * Turb + P.PosY * (RadialPush * 0.65f);
            const float TargetVz = Curl.Z * Turb + P.PosX * VortexSpin * 0.72f;

            P.VelX += (TargetVx - P.VelX) * (2.4f * Dt);
            P.VelY += (TargetVy - P.VelY) * (2.4f * Dt);
            P.VelZ += (TargetVz - P.VelZ) * (2.4f * Dt);
        }

        if (Input.PointerActive)
        {
            const float Dx    = P.PosX - PointerWorldX_;
            const float Dy    = P.PosY - PointerWorldY_;
            const float Dist2 = Dx * Dx + Dy * Dy;
            constexpr float kInfluenceRad = 0.56f;
            if (Dist2 < (kInfluenceRad * kInfluenceRad) && Dist2 > 1.0e-6f)
            {
                const float Dist     = std::sqrt(Dist2);
                const float Falloff  = 1.0f - (Dist / kInfluenceRad);
                const float Swirl    = (2.2f + PulseAmp * 6.5f) * Falloff * Falloff;
                const float NxPtr    = Dx / Dist;
                const float NyPtr    = Dy / Dist;
                P.VelX += (-NyPtr * Swirl + NxPtr * Swirl * 0.35f) * Dt;
                P.VelY += ( NxPtr * Swirl + NyPtr * Swirl * 0.35f) * Dt;
                P.VelZ += (0.85f * Falloff) * Dt;
            }
        }

        P.PosX += P.VelX * Dt;
        P.PosY += P.VelY * Dt;
        P.PosZ += P.VelZ * Dt;
    }

    const auto SimEnd = std::chrono::steady_clock::now();
    Telemetry_.ActiveParticles  = ActiveCount_;
    Telemetry_.LastSimulateMs   = static_cast<float>(std::chrono::duration<double, std::milli>(SimEnd - SimStart).count());
    Telemetry_.ModeTransition01 = ClampF(ModeElapsedSeconds_ * 0.85f, 0.0f, 1.0f);
    Telemetry_.ActivePulse01    = PulseAmp;
}

//------------------------------------------------------------------------------------------------------------------------
//                          SUBPIXEL, OPTICAL DOF BOKEH & PRISMATIC LIGHTNING RASTERIZER
//------------------------------------------------------------------------------------------------------------------------

void StandaloneHudParticleWorld::SplatSubpixel(float X, float Y, float R, float G, float B, float A) noexcept
{
    if (A <= 1.0e-4f || X < 0.0f || Y < 0.0f || X >= static_cast<float>(WidthPx_ - 1u) || Y >= static_cast<float>(HeightPx_ - 1u))
    {
        return;
    }

    const int32_t Ix  = static_cast<int32_t>(X);
    const int32_t Iy  = static_cast<int32_t>(Y);
    const float   Fx  = X - static_cast<float>(Ix);
    const float   Fy  = Y - static_cast<float>(Iy);
    const float   W00 = (1.0f - Fx) * (1.0f - Fy) * A;
    const float   W10 = Fx * (1.0f - Fy) * A;
    const float   W01 = (1.0f - Fx) * Fy * A;
    const float   W11 = Fx * Fy * A;

    const std::size_t RowStride = static_cast<std::size_t>(WidthPx_) * 3u;
    const std::size_t Base      = (static_cast<std::size_t>(Iy) * WidthPx_ + static_cast<std::size_t>(Ix)) * 3u;

    AccumRgb_[Base + 0u] += R * W00; AccumRgb_[Base + 1u] += G * W00; AccumRgb_[Base + 2u] += B * W00;
    AccumRgb_[Base + 3u] += R * W10; AccumRgb_[Base + 4u] += G * W10; AccumRgb_[Base + 5u] += B * W10;
    AccumRgb_[Base + RowStride + 0u] += R * W01; AccumRgb_[Base + RowStride + 1u] += G * W01; AccumRgb_[Base + RowStride + 2u] += B * W01;
    AccumRgb_[Base + RowStride + 3u] += R * W11; AccumRgb_[Base + RowStride + 4u] += G * W11; AccumRgb_[Base + RowStride + 5u] += B * W11;
}

void StandaloneHudParticleWorld::SplatBokehDisc(
    float Cx, float Cy, float RadiusPx,
    float R, float G, float B, float Alpha, bool RingProfile) noexcept
{
    if (Alpha <= 1.0e-4f || RadiusPx < 0.85f)
    {
        SplatSubpixel(Cx, Cy, R, G, B, Alpha);
        return;
    }

    const int32_t RadI = static_cast<int32_t>(std::ceil(RadiusPx));
    const int32_t X0   = std::max(0, static_cast<int32_t>(std::floor(Cx)) - RadI);
    const int32_t X1   = std::min(static_cast<int32_t>(WidthPx_) - 1, static_cast<int32_t>(std::ceil(Cx)) + RadI);
    const int32_t Y0   = std::max(0, static_cast<int32_t>(std::floor(Cy)) - RadI);
    const int32_t Y1   = std::min(static_cast<int32_t>(HeightPx_) - 1, static_cast<int32_t>(std::ceil(Cy)) + RadI);
    if (X0 > X1 || Y0 > Y1)
    {
        return;
    }

    const float InvR   = 1.0f / RadiusPx;
    const float Energy = Alpha / (1.0f + RadiusPx * RadiusPx * 0.36f);

    for (int32_t Py = Y0; Py <= Y1; ++Py)
    {
        const float Dy  = (static_cast<float>(Py) + 0.5f - Cy) * InvR;
        const float Dy2 = Dy * Dy;
        float* RowPtr   = &AccumRgb_[static_cast<std::size_t>(Py) * WidthPx_ * 3u];
        for (int32_t Px = X0; Px <= X1; ++Px)
        {
            const float Dx = (static_cast<float>(Px) + 0.5f - Cx) * InvR;
            const float D2 = Dx * Dx + Dy2;
            if (D2 >= 1.0f)
            {
                continue;
            }
            float Shape = 0.0f;
            if (RingProfile)
            {
                // Fast sqrt-free diffraction ring around d^2 ~ 0.60 (exact Sprite=2 Bokeh silhouette)
                Shape = 0.25f + 0.75f * SmoothStep(0.25f, 0.62f, D2) * (1.0f - SmoothStep(0.74f, 1.0f, D2));
            }
            else
            {
                Shape = (1.0f - SmoothStep(0.38f, 1.0f, D2)) * (0.68f + 0.32f * (1.0f - D2));
            }
            const float W = Energy * Shape;
            const std::size_t Off = static_cast<std::size_t>(Px) * 3u;
            RowPtr[Off + 0u] += R * W;
            RowPtr[Off + 1u] += G * W;
            RowPtr[Off + 2u] += B * W;
        }
    }
}

void StandaloneHudParticleWorld::DrawAaLine(
    float X0, float Y0, float X1, float Y1,
    float R, float G, float B, float AlphaHead, float AlphaTail) noexcept
{
    const float Dx    = X1 - X0;
    const float Dy    = Y1 - Y0;
    const float Len   = std::hypot(Dx, Dy);
    const int32_t N   = std::clamp(static_cast<int32_t>(Len * 1.10f) + 1, 1, 32);
    const float InvN  = 1.0f / static_cast<float>(N);
    const float Norm  = (N > 1) ? (1.42f / static_cast<float>(N)) : 1.0f;

    for (int32_t S = 0; S <= N; ++S)
    {
        const float T = static_cast<float>(S) * InvN;
        const float A = (AlphaTail + (AlphaHead - AlphaTail) * T) * Norm;
        SplatSubpixel(X0 + Dx * T, Y0 + Dy * T, R, G, B, A);
    }
}

void StandaloneHudParticleWorld::DrawThinFiberLine(
    float X0, float Y0, float X1, float Y1,
    float R, float G, float B, float AlphaHead, float AlphaTail, float HalfWidthPx) noexcept
{
    const float Dx  = X1 - X0;
    const float Dy  = Y1 - Y0;
    const float Len = std::hypot(Dx, Dy);
    if (Len <= 1.0e-3f)
    {
        return;
    }

    // Uniform ~0.85 px step density -> constant crisp hairline luminance with zero dotted gaps
    const int32_t N    = std::clamp(static_cast<int32_t>(Len * 1.18f) + 1, 1, 72);
    const float   InvN = 1.0f / static_cast<float>(N);
    const float   StepW = Len * InvN;

    if (HalfWidthPx <= 0.35f)
    {
        for (int32_t S = 0; S < N; ++S)
        {
            const float T = (static_cast<float>(S) + 0.5f) * InvN;
            const float A = (AlphaTail + (AlphaHead - AlphaTail) * T) * StepW;
            SplatSubpixel(X0 + Dx * T, Y0 + Dy * T, R, G, B, A);
        }
    }
    else
    {
        // Shallow-DoF soft widening for foreground/background out-of-focus fibers
        const float Nx = -Dy / Len;
        const float Ny =  Dx / Len;
        const float WNorm = StepW / (1.0f + HalfWidthPx * 1.6f);
        for (int32_t S = 0; S < N; ++S)
        {
            const float T  = (static_cast<float>(S) + 0.5f) * InvN;
            const float Cx = X0 + Dx * T;
            const float Cy = Y0 + Dy * T;
            const float A  = (AlphaTail + (AlphaHead - AlphaTail) * T) * WNorm;
            SplatSubpixel(Cx, Cy, R, G, B, A * 0.72f);
            SplatSubpixel(Cx + Nx * HalfWidthPx, Cy + Ny * HalfWidthPx, R, G, B, A * 0.36f);
            SplatSubpixel(Cx - Nx * HalfWidthPx, Cy - Ny * HalfWidthPx, R, G, B, A * 0.36f);
        }
    }
}

void StandaloneHudParticleWorld::DrawPrismaticShockwaveCrest(bool DoubleWave) noexcept
{
    const float HalfW    = static_cast<float>(WidthPx_) * 0.5f;
    const float HalfH    = static_cast<float>(HeightPx_) * 0.5f;
    const float CamDist  = 2.15f;
    const float FovScale = HalfW * 0.90f;
    const float InvD     = 1.0f / CamDist;
    const float ParX     = LastInput_.HeadParallaxX * 0.10f;
    const float ParY     = LastInput_.HeadParallaxY * 0.06f;

    auto toScreen3D = [&](float Wx, float Wy, float Wz) noexcept -> std::pair<float, float>
    {
        const float D = std::max(0.25f, CamDist - Wz);
        return {
            HalfW + (Wx - ParX) * FovScale / D,
            HalfH - (Wy - ParY) * FovScale / D
        };
    };

    std::array<float, kCrestLutSize> CrestLut {};
    BuildShockCrestLut(CrestLut, ClockSeconds_, DoubleWave ? 1.5f : 0.0f);

    if (DoubleWave)
    {
        // NitroBoostSurge: 3D wrapped obsidian aerodynamic object + parabolic bow-shock crest + fractal lightning tendrils
        // 1. Subtle 3D Fresnel silhouette & forward-facing surface ribs so the wrapped 3D volume reads naturally
        constexpr int32_t kHullSlices = 140;
        const float RibLatitudes[3] { 0.0f, 0.42f, -0.42f };
        for (uint32_t R = 0u; R < 3u; ++R)
        {
            const float LatCos = std::cos(RibLatitudes[R]);
            const float LatSin = std::sin(RibLatitudes[R]);
            float PrevHx = 0.0f, PrevHy = 0.0f;
            for (int32_t I = 0; I <= kHullSlices; ++I)
            {
                const float A  = (static_cast<float>(I) / static_cast<float>(kHullSlices)) * kTwoPi;
                const float Wx = kWrapHullRx * 0.96f * std::cos(A);
                const float Wy = kWrapHullRy * 0.96f * std::sin(A) * LatCos;
                const float Wz = kWrapHullRz * 0.96f * std::fabs(std::sin(A)) * 0.35f + kWrapHullRz * 0.55f * LatSin;
                const auto [Sx, Sy] = toScreen3D(Wx, Wy, Wz);
                if (I > 0 && Wz >= -0.02f)
                {
                    const float Windward = 0.5f + 0.5f * (-std::cos(A));
                    const float RibAlpha = (R == 0u ? 0.36f : 0.16f) * (0.35f + 0.65f * Windward);
                    DrawAaLine(PrevHx, PrevHy, Sx, Sy, 0.14f + 0.18f * Windward, 0.44f + 0.42f * Windward, 0.95f + 0.55f * Windward, RibAlpha, RibAlpha);
                }
                PrevHx = Sx; PrevHy = Sy;
            }
        }

        // 2. Curved 3D Bow-Shock Mach Envelope wrapping around the front nose and tapering smoothly past the flanks
        constexpr int32_t kArcSegs = 200;
        const float BowLayers[2] { 1.07f, 1.18f };
        for (uint32_t L = 0u; L < 2u; ++L)
        {
            float PrevBx = 0.0f, PrevBy = 0.0f;
            float PrevFade = 0.0f;
            for (int32_t I = 0; I <= kArcSegs; ++I)
            {
                const float U       = (static_cast<float>(I) / static_cast<float>(kArcSegs)) * 2.0f - 1.0f; // -1 (lower wake) .. 0 (nose) .. +1 (upper wake)
                const float Phi     = U * 1.32f;
                const float EndFade = std::pow(std::max(0.0f, std::cos(U * kPi * 0.495f)), 1.25f);
                const float Jag     = SampleShockCrestLut(CrestLut, U * 1.45f) * 0.30f * (0.35f + 0.65f * EndFade);

                const float Scale = BowLayers[L] + Jag * 0.45f;
                const float SignU = (U >= 0.0f) ? 1.0f : -1.0f;
                const float Wx    = -kWrapHullRx * Scale * std::cos(Phi) + 0.64f * (U * U);
                const float Wy    =  kWrapHullRy * (Scale + 0.10f) * std::sin(Phi) + SignU * 0.16f * (U * U);
                const float Wz    =  kWrapHullRz * 0.62f * std::cos(Phi * 0.68f);
                const auto [Sx, Sy] = toScreen3D(Wx, Wy, Wz);

                if (I > 0)
                {
                    const float SegFade = 0.5f * (PrevFade + EndFade);
                    if (L == 0u)
                    {
                        DrawAaLine(PrevBx, PrevBy, Sx, Sy, 0.35f, 1.05f, 1.90f, 1.35f * SegFade, 1.35f * SegFade);
                        DrawAaLine(PrevBx - 1.2f, PrevBy, Sx - 1.2f, Sy, 1.20f, 1.68f, 1.98f, 1.02f * SegFade, 1.02f * SegFade);
                    }
                    else
                    {
                        DrawAaLine(PrevBx, PrevBy, Sx, Sy, 0.72f, 0.44f, 1.75f, 0.60f * SegFade, 0.60f * SegFade);
                    }
                }
                PrevBx = Sx; PrevBy = Sy;
                PrevFade = EndFade;
            }
        }

        // 3. Branching fractal Lichtenberg lightning tendrils wrapping outward from the tapered 3D bow-shock envelope
        constexpr uint32_t kWrapTendrils = 46u;
        const uint32_t TimeTick = static_cast<uint32_t>(ClockSeconds_ * 8.0f);
        for (uint32_t T = 0u; T < kWrapTendrils; ++T)
        {
            const uint32_t Seed = T * 211u + 901u;
            const float U       = -0.88f + (static_cast<float>(T) / static_cast<float>(kWrapTendrils - 1u)) * 1.76f;
            const float Phi     = U * 1.32f;
            const float EndFade = std::pow(std::max(0.0f, std::cos(U * kPi * 0.495f)), 1.05f);
            const float Jag     = SampleShockCrestLut(CrestLut, U * 1.45f) * 0.30f * (0.35f + 0.65f * EndFade);
            const float Scale   = 1.07f + Jag * 0.45f;
            const float SignU   = (U >= 0.0f) ? 1.0f : -1.0f;

            float CurX = -kWrapHullRx * Scale * std::cos(Phi) + 0.64f * (U * U);
            float CurY =  kWrapHullRy * (Scale + 0.10f) * std::sin(Phi) + SignU * 0.16f * (U * U);
            float CurZ =  kWrapHullRz * 0.62f * std::cos(Phi * 0.68f);

            // Tendrils flare radially forward/around the object's bow contour
            float OutAngle = std::atan2(std::sin(Phi) * 0.85f, -std::cos(Phi)) + (Hash01(Seed + 7u) - 0.5f) * 0.55f;
            const uint32_t Steps = 8u + (HashU32(Seed + TimeTick / 2u) % 6u);
            const float StepLen  = (0.020f + Hash01(Seed + 13u) * 0.015f) * (0.45f + 0.65f * EndFade);

            for (uint32_t K = 0u; K < Steps; ++K)
            {
                OutAngle += (Hash01(Seed + K * 37u + TimeTick) - 0.5f) * 0.95f * 0.52f;
                const float NextX = CurX + std::cos(OutAngle) * StepLen;
                const float NextY = CurY + std::sin(OutAngle) * StepLen;
                const float NextZ = CurZ + (Hash01(Seed + K * 19u) - 0.5f) * 0.015f;

                const float Fade = (1.0f - (static_cast<float>(K) / static_cast<float>(Steps))) * (0.25f + 0.75f * EndFade);
                const auto [A0x, A0y] = toScreen3D(CurX, CurY, CurZ);
                const auto [A1x, A1y] = toScreen3D(NextX, NextY, NextZ);
                DrawAaLine(A0x, A0y, A1x, A1y, 0.40f, 1.08f, 1.82f, 0.58f * Fade, 0.42f * Fade);

                if (K == 3u)
                {
                    float SubX = NextX, SubY = NextY, SubA = OutAngle + 0.48f;
                    for (uint32_t B = 0u; B < 4u; ++B)
                    {
                        SubA += (Hash01(Seed + B * 23u + TimeTick) - 0.5f) * 0.75f;
                        const float Nbx = SubX + std::cos(SubA) * (StepLen * 0.68f);
                        const float Nby = SubY + std::sin(SubA) * (StepLen * 0.68f);
                        const float Bfade = Fade * (1.0f - static_cast<float>(B) / 4.0f) * 0.52f;
                        const auto [B0x, B0y] = toScreen3D(SubX, SubY, NextZ);
                        const auto [B1x, B1y] = toScreen3D(Nbx, Nby, NextZ);
                        DrawAaLine(B0x, B0y, B1x, B1y, 0.55f, 0.75f, 1.72f, Bfade, Bfade * 0.55f);
                        SubX = Nbx; SubY = Nby;
                    }
                }
                CurX = NextX; CurY = NextY; CurZ = NextZ;
            }
        }
        return;
    }

    // SportModeEngage: Diagonal -36 deg prismatic shockwave crest
    constexpr float Angle = -0.63f;
    const float Tx        = std::cos(Angle);
    const float Ty        = std::sin(Angle);
    const float Nx        = -Ty;
    const float Ny        = Tx;

    auto toScreen = [&](float Wx, float Wy) noexcept -> std::pair<float, float>
    {
        return {
            HalfW + (Wx - ParX) * FovScale * InvD,
            HalfH - (Wy - ParY) * FovScale * InvD
        };
    };

    // 1. Multi-layered incandescent jagged shockwave crest + luminous interference waves behind crest
    constexpr int32_t kSegs = 220;
    float PrevSx = 0.0f, PrevSy = 0.0f;
    float PrevMx = 0.0f, PrevMy = 0.0f;
    for (int32_t I = 0; I <= kSegs; ++I)
    {
        const float S = -1.65f + (static_cast<float>(I) / static_cast<float>(kSegs)) * 3.30f;
        const float C = SampleShockCrestLut(CrestLut, S);
        const float Wx = Tx * S + Nx * C;
        const float Wy = Ty * S + Ny * C;
        const auto [Sx, Sy] = toScreen(Wx, Wy);

        const float Mc = C - 0.085f - 0.045f * std::sin(S * 14.0f + ClockSeconds_ * 3.2f);
        const auto [Mx, My] = toScreen(Tx * S + Nx * Mc, Ty * S + Ny * Mc);

        if (I > 0)
        {
            DrawAaLine(PrevSx, PrevSy, Sx, Sy, 0.28f, 0.98f, 1.85f, 1.38f, 1.38f);
            DrawAaLine(PrevSx + Nx * 1.3f, PrevSy - Ny * 1.3f, Sx + Nx * 1.3f, Sy - Ny * 1.3f, 1.18f, 1.68f, 1.95f, 1.12f, 1.12f);
            DrawAaLine(PrevMx, PrevMy, Mx, My, 0.24f, 0.72f, 1.48f, 0.42f, 0.42f);
        }
        PrevSx = Sx; PrevSy = Sy;
        PrevMx = Mx; PrevMy = My;
    }

    // 2. Fine continuous branching fractal Lichtenberg electric tendrils across the whole crest
    constexpr uint32_t TendrilCount = 48u;
    const uint32_t TimeTick         = static_cast<uint32_t>(ClockSeconds_ * 8.0f);
    for (uint32_t T = 0u; T < TendrilCount; ++T)
    {
        const uint32_t Seed = T * 193u + 17u;
        const float S0      = -1.38f + (static_cast<float>(T) / static_cast<float>(TendrilCount - 1u)) * 2.76f + (Hash01(Seed + 3u) - 0.5f) * 0.08f;
        const float C0      = SampleShockCrestLut(CrestLut, S0);
        float CurX = Tx * S0 + Nx * C0;
        float CurY = Ty * S0 + Ny * C0;

        float DirAngle = std::atan2(Ny, Nx) + (Hash01(Seed + 9u) - 0.5f) * 0.78f;
        const uint32_t Steps = 9u + (HashU32(Seed + TimeTick / 2u) % 7u);
        const float StepLen  = 0.024f + Hash01(Seed + 17u) * 0.016f;

        for (uint32_t K = 0u; K < Steps; ++K)
        {
            const float Jitter = (Hash01(Seed + K * 31u + TimeTick) - 0.5f) * 1.05f;
            DirAngle += Jitter * 0.55f;
            const float NextX = CurX + std::cos(DirAngle) * StepLen;
            const float NextY = CurY + std::sin(DirAngle) * StepLen;

            const float Fade  = 1.0f - (static_cast<float>(K) / static_cast<float>(Steps));
            const auto [A0x, A0y] = toScreen(CurX, CurY);
            const auto [A1x, A1y] = toScreen(NextX, NextY);
            DrawAaLine(A0x, A0y, A1x, A1y, 0.42f, 1.12f, 1.80f, 0.62f * Fade, 0.45f * Fade);

            if (K == 3u || K == 6u)
            {
                float SubX = NextX;
                float SubY = NextY;
                float SubA = DirAngle + ((K == 3u) ? 0.52f : -0.56f);
                for (uint32_t B = 0u; B < 4u; ++B)
                {
                    SubA += (Hash01(Seed + K * 97u + B * 13u + TimeTick) - 0.5f) * 0.75f;
                    const float Nbx = SubX + std::cos(SubA) * (StepLen * 0.68f);
                    const float Nby = SubY + std::sin(SubA) * (StepLen * 0.68f);
                    const float Bfade = Fade * (1.0f - static_cast<float>(B) / 4.0f) * 0.56f;
                    const auto [B0x, B0y] = toScreen(SubX, SubY);
                    const auto [B1x, B1y] = toScreen(Nbx, Nby);
                    DrawAaLine(B0x, B0y, B1x, B1y, 0.34f, 0.90f, 1.65f, Bfade, Bfade * 0.55f);
                    SubX = Nbx;
                    SubY = Nby;
                }
            }

            CurX = NextX;
            CurY = NextY;
        }
    }
}

void StandaloneHudParticleWorld::DrawBokehSplinesAndStreamlines(uint32_t Variant) noexcept
{
    const float HalfW    = static_cast<float>(WidthPx_) * 0.5f;
    const float HalfH    = static_cast<float>(HeightPx_) * 0.5f;
    const float CamDist  = 2.15f;
    const float FovScale = HalfW * 0.90f;
    const float ParX     = LastInput_.HeadParallaxX * 0.12f;
    const float ParY     = LastInput_.HeadParallaxY * 0.07f;
    const float PulseAmp = ClampF(PulseSeconds_ / 0.70f, 0.0f, 1.0f);
    const float ResScale = static_cast<float>(WidthPx_) / 640.0f;

    auto project3D = [&](float Wx, float Wy, float Wz, float& OutSx, float& OutSy, float& OutInvD) noexcept -> bool
    {
        const float D = CamDist - Wz;
        if (D <= 0.22f)
        {
            return false;
        }
        OutInvD = 1.0f / D;
        OutSx   = HalfW + (Wx - ParX) * FovScale * OutInvD;
        OutSy   = HalfH - (Wy - ParY) * FovScale * OutInvD;
        return true;
    };

    if (Variant == 0u)
    {
        // Ref 1 (2ea3900dfc2ac403840587d6ec00a95d): 3D tilted flared funnel/iris of coherent wavy blue fibers, crisp sharp navy oval rim, foreground DoF streaks & bokeh
        const uint32_t kSplines = (WidthPx_ > 720u) ? 400u : 220u;
        const uint32_t kSegs    = (WidthPx_ > 720u) ? 30u  : 20u;

        // 3D iris orientation: tilted +41 deg roll (bottom-left to top-right major axis) and +0.56 rad yaw (right side flares toward camera)
        constexpr float kRoll   = 0.72f;
        constexpr float kYaw    = 0.56f;
        constexpr float kIrisR  = 0.235f;
        constexpr float kIrisEy = 0.90f;
        const float CosR = std::cos(kRoll), SinR = std::sin(kRoll);
        const float CosY = std::cos(kYaw),  SinY = std::sin(kYaw);

        const float ShockR0 = std::fmod(ClockSeconds_ * 0.95f + PulseAmp * 0.45f, 1.55f);
        const float ShockR1 = std::fmod(ShockR0 + 0.78f, 1.55f);

        auto orientIris3D = [&](float Lx, float Ly, float Lz, float& Wx, float& Wy, float& Wz) noexcept
        {
            // Roll in XY plane, then Yaw around Y so right side approaches camera (+Z) and left recedes (-Z)
            const float Rx = Lx * CosR - Ly * SinR;
            const float Ry = Lx * SinR + Ly * CosR;
            Wx = Rx * CosY + Lz * SinY;
            Wy = Ry;
            Wz = -Rx * SinY + Lz * CosY;
        };

        for (uint32_t S = 0u; S < kSplines; ++S)
        {
            const uint32_t Seed   = S * 173u + 31u;
            const float    Theta  = (static_cast<float>(S) / static_cast<float>(kSplines)) * kTwoPi + (Hash01(Seed + 3u) - 0.5f) * 0.015f;
            const float    Phase  = Hash01(Seed + 11u);
            const float    Grow   = 0.68f + 0.32f * SmoothStep(0.0f, 0.85f, std::fmod(ClockSeconds_ * 0.26f + Phase, 1.0f));
            // Organic varied outer reach so the right perimeter flares irregularly rather than a hard circle
            const float    MaxT   = (0.48f + 0.86f * std::pow(Hash01(Seed + 19u), 0.75f)) * Grow;
            const float    CosTh  = std::cos(Theta);
            const float    SinTh  = std::sin(Theta);

            float PrevSx = 0.0f, PrevSy = 0.0f;
            bool  HasPrev = false;
            float TipSx = 0.0f, TipSy = 0.0f, TipZ = 0.0f;

            for (uint32_t K = 0u; K <= kSegs; ++K)
            {
                const float T = (static_cast<float>(K) / static_cast<float>(kSegs)) * MaxT;
                const float R = kIrisR + T * 1.12f;
                const float RimRamp = SmoothStep(0.0f, 0.22f, T);

                // Coherent shared fabric ripple across adjacent strands (zero at T=0 so inner rim stays razor-clean)
                const float WaveA  = 0.072f * RimRamp * std::sin(T * 6.8f + Theta * 2.0f - ClockSeconds_ * 1.3f);
                const float WaveB  = 0.036f * RimRamp * std::cos(T * 12.5f - Theta * 3.0f + Phase * 1.4f);
                const float Lx     = R * (CosTh - SinTh * (WaveA * 0.65f));
                const float Ly     = R * (SinTh + CosTh * (WaveA * 0.65f)) * kIrisEy;
                // Funnel flares forward (+Lz) as T grows, exact 0 at T=0 so inner rim sits cleanly on the tilted plane
                const float Lz     = 0.78f * std::pow(T, 1.18f) + WaveB * 1.4f;

                float Wx = 0.0f, Wy = 0.0f, Wz = 0.0f;
                orientIris3D(Lx, Ly, Lz, Wx, Wy, Wz);

                float Sx = 0.0f, Sy = 0.0f, InvD = 0.0f;
                if (!project3D(Wx, Wy, Wz, Sx, Sy, InvD))
                {
                    HasPrev = false;
                    continue;
                }

                // Shallow DoF: focal plane near Wz ~ 0.14; foreground right-flaring fibers widen smoothly
                const float DofBlur = std::max(0.0f, std::fabs(Wz - 0.14f) - 0.22f) * 1.75f * ResScale;

                const float DWave0 = std::fabs(T - ShockR0);
                const float DWave1 = std::fabs(T - ShockR1);
                const float Shock  = 1.0f + (1.25f + PulseAmp * 1.1f) * (std::exp(-DWave0 * DWave0 * 48.0f) + 0.65f * std::exp(-DWave1 * DWave1 * 48.0f));

                if (HasPrev)
                {
                    const float Alpha = (0.14f + 0.22f * Hash01(Seed + 37u)) * (1.0f - 0.26f * ClampF(T, 0.0f, 1.25f)) * Shock / (1.0f + DofBlur * 0.72f);
                    const float Cr = 0.12f + 0.34f * (Shock - 1.0f);
                    const float Cg = 0.62f + 0.38f * (1.0f - ClampF(T * 0.45f, 0.0f, 0.8f));
                    const float Cb = 1.32f;
                    DrawThinFiberLine(PrevSx, PrevSy, Sx, Sy, Cr, Cg, Cb, Alpha, Alpha * 0.92f, DofBlur * 0.65f);

                    // Dense tiny glowing beads right around the crisp inner iris rim & along shockwave
                    const bool InnerRimBead = (K >= 1u && K <= 6u) && ((S + K) % 3u == 0u) && Hash01(Seed + K * 17u) > 0.35f;
                    const bool ShockBead    = (K > 6u) && (Shock > 1.38f) && ((S + K) % 4u == 0u);
                    if (InnerRimBead || ShockBead)
                    {
                        const float BeadR = (InnerRimBead ? (0.85f + 0.55f * Hash01(Seed + K)) : (0.72f + 0.45f * Hash01(Seed + K))) * ResScale + DofBlur * 0.55f;
                        const float BeadA = (InnerRimBead ? 0.78f : 0.50f * (Shock - 1.0f)) / (1.0f + DofBlur * 0.45f);
                        SplatBokehDisc(Sx, Sy, BeadR, 0.78f, 1.32f, 1.75f, BeadA, false);
                    }
                }
                PrevSx = Sx; PrevSy = Sy; HasPrev = true;
                TipSx  = Sx; TipSy  = Sy; TipZ = Wz;
                (void)InvD;
            }

            if (HasPrev)
            {
                const float FgDof  = std::max(0.0f, TipZ - 0.34f) * 2.8f;
                const float TipRad = (0.82f + 0.45f * Hash01(Seed + 51u) + FgDof) * ResScale;
                const float TipAlp = (FgDof > 0.7f) ? 0.42f : 0.76f;
                SplatBokehDisc(TipSx, TipSy, TipRad, 0.80f, 1.36f, 1.80f, TipAlp, false);
            }
        }

        // Subpixel-exact tilted 3D ellipse mask matching the inner iris rim (projected at Wz=0)
        const float InvCam = FovScale / CamDist;
        const float ScreenCx = HalfW - ParX * InvCam;
        const float ScreenCy = HalfH + ParY * InvCam;
        const float MaxAxisPx = kIrisR * InvCam + 6.0f;
        const int32_t Bound = static_cast<int32_t>(std::ceil(MaxAxisPx));
        for (int32_t Py = std::max(0, static_cast<int32_t>(ScreenCy) - Bound); Py <= std::min(static_cast<int32_t>(HeightPx_) - 1, static_cast<int32_t>(ScreenCy) + Bound); ++Py)
        {
            const float WyWorld = -((static_cast<float>(Py) + 0.5f) - ScreenCy) / InvCam;
            for (int32_t Px = std::max(0, static_cast<int32_t>(ScreenCx) - Bound); Px <= std::min(static_cast<int32_t>(WidthPx_) - 1, static_cast<int32_t>(ScreenCx) + Bound); ++Px)
            {
                const float WxWorld = ((static_cast<float>(Px) + 0.5f) - ScreenCx) / InvCam;
                const float Rx = WxWorld / CosY;
                const float Ry = WyWorld;
                const float Lx = ( Rx * CosR + Ry * SinR) / kIrisR;
                const float Ly = (-Rx * SinR + Ry * CosR) / (kIrisR * kIrisEy);
                const float Er = std::sqrt(Lx * Lx + Ly * Ly);
                if (Er < 1.02f)
                {
                    const float Keep = SmoothStep(0.96f, 1.02f, Er);
                    const std::size_t Off = (static_cast<std::size_t>(Py) * WidthPx_ + static_cast<std::size_t>(Px)) * 3u;
                    AccumRgb_[Off + 0u] *= Keep;
                    AccumRgb_[Off + 1u] *= Keep;
                    AccumRgb_[Off + 2u] *= Keep;
                }
            }
        }
    }
    else if (Variant == 1u)
    {
        // Ref 2 (cec5609ffbe1432458ada61df69a5f46): Ultra-dense diagonal silky cobalt/ice-blue curtain over 3D folded wave + tiny crisp sparkles
        const uint32_t kCurtainFibers = (WidthPx_ > 720u) ? 440u : 210u;
        const uint32_t kSegs          = (WidthPx_ > 720u) ? 32u  : 20u;
        const float ShockU = -1.35f + std::fmod(ClockSeconds_ * 1.15f + PulseAmp * 0.55f, 2.85f);

        for (uint32_t F = 0u; F < kCurtainFibers; ++F)
        {
            const uint32_t Seed  = F * 199u + 503u;
            const float    Lane  = (static_cast<float>(F) / static_cast<float>(kCurtainFibers - 1u)) * 2.0f - 1.0f;
            const float    Phase = Hash01(Seed + 5u);
            const float    GrowT = 0.65f + 0.35f * SmoothStep(0.0f, 0.88f, std::fmod(ClockSeconds_ * 0.24f + Phase, 1.0f));
            const float    UStart = -1.65f;
            const float    USpan  = 3.35f * GrowT;

            const float Pleat    = 0.04f * std::sin(Lane * 14.0f) + 0.02f * std::cos(Lane * 29.0f);
            const float DofBlur  = std::max(0.0f, std::fabs(Lane) - 0.62f) * 0.65f * ResScale;

            float PrevSx = 0.0f, PrevSy = 0.0f;
            bool  HasPrev = false;
            float TipSx = 0.0f, TipSy = 0.0f, TipZ = 0.0f;

            for (uint32_t K = 0u; K <= kSegs; ++K)
            {
                const float T  = static_cast<float>(K) / static_cast<float>(kSegs);
                const float U  = UStart + T * USpan;

                // Diagonal silky curtain sweeping from upper-right to lower-left across rolling folds
                const float Hill = 0.28f * std::sin(U * 2.05f + Lane * 1.55f - ClockSeconds_ * 0.55f)
                                 + 0.12f * std::cos(U * 3.85f - Lane * 2.10f + Pleat * 12.0f);
                const float Wx   = U * 0.68f + Lane * 0.82f;
                const float Wy   = Hill + U * 0.36f - Lane * 0.28f + 0.04f;
                const float Wz   = Lane * 0.52f + 0.16f * std::cos(U * 1.9f + Lane * 1.2f);

                float Sx = 0.0f, Sy = 0.0f, InvD = 0.0f;
                if (!project3D(Wx, Wy, Wz, Sx, Sy, InvD))
                {
                    HasPrev = false;
                    continue;
                }

                const float DistShock = std::fabs(U - ShockU);
                const float Shock     = 1.0f + (0.95f + PulseAmp * 0.85f) * std::exp(-DistShock * DistShock * 9.0f);

                if (HasPrev)
                {
                    const float CrestLight = ClampF(0.35f + 0.55f * std::cos(U * 2.05f + Lane * 1.55f), 0.12f, 0.92f);
                    const float Taper      = SmoothStep(0.0f, 0.10f, T) * (1.0f - 0.12f * T);
                    const float Alpha      = (0.055f + 0.12f * CrestLight) * Taper * Shock / (1.0f + DofBlur * 0.55f);
                    const float Cr = 0.08f + 0.34f * CrestLight * CrestLight;
                    const float Cg = 0.30f + 0.52f * CrestLight;
                    const float Cb = 0.88f + 0.45f * CrestLight;
                    DrawThinFiberLine(PrevSx, PrevSy, Sx, Sy, Cr, Cg, Cb, Alpha, Alpha * 0.92f, DofBlur * 0.40f);

                    if ((F % 2u == 0u) && ((K + F) % 5u == 0u))
                    {
                        const float SparkH = Hash01(Seed + K * 13u);
                        if (SparkH > 0.35f)
                        {
                            const float FgScale = (Wz < -0.22f) ? (1.0f + (-0.22f - Wz) * 2.1f) : 1.0f;
                            const float Rad = (0.72f + 0.48f * SparkH) * FgScale * ResScale;
                            SplatBokehDisc(Sx, Sy, Rad, 0.78f, 1.25f, 1.78f, (0.52f + 0.25f * (Shock - 1.0f)) / FgScale, false);
                        }
                    }
                }
                PrevSx = Sx; PrevSy = Sy; HasPrev = true;
                TipSx  = Sx; TipSy  = Sy; TipZ = Wz;
                (void)InvD;
            }

            if (HasPrev && (F % 2u == 0u))
            {
                const float FgDof  = std::max(0.0f, -TipZ - 0.28f) * 2.2f;
                const float TipRad = (0.78f + 0.40f * Hash01(Seed + 71u) + FgDof) * ResScale;
                SplatBokehDisc(TipSx, TipSy, TipRad, 0.82f, 1.32f, 1.82f, 0.54f / (1.0f + FgDof * 0.5f), false);
            }
        }
    }
    else if (Variant == 2u)
    {
        // Ref 3 (06f417b2b68d2ccf72ef7dc431d71fce): High-speed diagonal perspective light-streak splines + tiny pinpoint glints
        const uint32_t kStreaks = (WidthPx_ > 720u) ? 320u : 220u;
        const uint32_t kSegs    = 20u;
        const float Angle   = -0.46f;
        const float Tx      = std::cos(Angle), Ty = std::sin(Angle);
        const float Nx      = -Ty, Ny = Tx;
        const float ShockS  = -1.55f + std::fmod(ClockSeconds_ * 1.75f + PulseAmp * 0.65f, 3.30f);

        for (uint32_t L = 0u; L < kStreaks; ++L)
        {
            const uint32_t Seed  = L * 181u + 409u;
            const float    NPos  = (Hash01(Seed + 3u) - 0.5f) * 1.85f;
            const float    ZPos  = -0.52f + Hash01(Seed + 7u) * 1.45f;
            const float    Phase = Hash01(Seed + 11u);
            const float    Grow  = 0.42f + 0.58f * SmoothStep(0.0f, 0.82f, std::fmod(ClockSeconds_ * 0.45f + Phase, 1.0f));
            const float    S0    = -1.80f + (Hash01(Seed + 17u) - 0.2f) * 0.70f;
            const float    LenS  = (1.65f + 1.55f * Hash01(Seed + 23u)) * Grow;

            const float HueSeed = Hash01(Seed + 31u);
            float Cr = 0.22f, Cg = 0.84f, Cb = 1.50f;
            if (HueSeed < 0.28f)      { Cr = 0.14f; Cg = 0.50f; Cb = 1.38f; }
            else if (HueSeed < 0.58f) { Cr = 0.26f; Cg = 1.05f; Cb = 1.62f; }
            else if (HueSeed < 0.78f) { Cr = 0.92f; Cg = 1.32f; Cb = 1.72f; }
            else if (HueSeed < 0.92f) { Cr = 0.68f; Cg = 0.36f; Cb = 1.48f; }
            else                      { Cr = 1.35f; Cg = 0.28f; Cb = 0.52f; }

            const float DofBlur = std::max(0.0f, std::fabs(ZPos) - 0.25f) * 0.75f * ResScale;
            float PrevSx = 0.0f, PrevSy = 0.0f;
            bool  HasPrev = false;
            float TipSx = 0.0f, TipSy = 0.0f;

            for (uint32_t K = 0u; K <= kSegs; ++K)
            {
                const float T  = static_cast<float>(K) / static_cast<float>(kSegs);
                const float S  = S0 + T * LenS;
                const float Wx = Tx * S + Nx * NPos;
                const float Wy = Ty * S + Ny * NPos + 0.018f * std::sin(S * 2.1f + Phase * kTwoPi);
                const float Wz = ZPos + S * 0.18f;

                float Sx = 0.0f, Sy = 0.0f, InvD = 0.0f;
                if (!project3D(Wx, Wy, Wz, Sx, Sy, InvD))
                {
                    HasPrev = false;
                    continue;
                }

                const float DistShk = std::fabs(S - ShockS);
                const float Shock   = 1.0f + (1.20f + PulseAmp * 1.1f) * std::exp(-DistShk * DistShk * 7.5f);

                if (HasPrev)
                {
                    const float Taper = SmoothStep(0.0f, 0.15f, T) * SmoothStep(1.0f, 0.75f, T);
                    const float Alpha = (0.13f + 0.30f * Hash01(Seed + 41u)) * (0.35f + 0.65f * Taper) * Shock / (1.0f + DofBlur * 0.5f);
                    DrawThinFiberLine(PrevSx, PrevSy, Sx, Sy, Cr, Cg, Cb, Alpha, Alpha * 0.95f, DofBlur * 0.45f);

                    if ((K % 4u == 2u) && Hash01(Seed + K * 17u) > 0.56f)
                    {
                        const float BeadR = (0.68f + 0.45f * Hash01(Seed + K * 29u)) * ResScale;
                        SplatBokehDisc(Sx, Sy, BeadR, Cr + 0.35f, Cg + 0.35f, Cb + 0.20f, 0.52f * Shock, false);
                    }
                }
                PrevSx = Sx; PrevSy = Sy; HasPrev = true;
                TipSx  = Sx; TipSy  = Sy;
                (void)InvD;
            }

            if (HasPrev)
            {
                const float TipRad = (0.85f + 0.45f * Hash01(Seed + 53u)) * ResScale;
                SplatBokehDisc(TipSx, TipSy, TipRad, Cr + 0.3f, Cg + 0.4f, Cb + 0.25f, 0.68f, false);
            }
        }

        SplatBokehDisc(WidthPx_ * 0.06f, HeightPx_ * 0.86f, 10.5f * ResScale, 0.42f, 0.90f, 1.55f, 0.30f, false);
        SplatBokehDisc(WidthPx_ * 0.14f, HeightPx_ * 0.93f,  6.0f * ResScale, 0.58f, 1.05f, 1.62f, 0.24f, false);
    }
    else if (Variant == 3u)
    {
        // Ref 4 (5265fca7aede28555c70583ff03bc2da): Canvas-wide airy silver-emerald calligraphic C-cradle + outward wing flare + left upward plume + cream DoF bokeh tips
        const uint32_t kMainFibers = (WidthPx_ > 720u) ? 210u : 130u;
        const uint32_t kHookFibers = (WidthPx_ > 720u) ? 72u  : 46u;
        const uint32_t kSegs       = (WidthPx_ > 720u) ? 34u  : 24u;
        const float ShockT = std::fmod(ClockSeconds_ * 0.78f + PulseAmp * 0.5f, 1.35f);

        // 1. Wide canvas-spanning sweeping C-cradle: enters softly from upper-left, cradles bottom belly, flares open & upward toward right edge
        for (uint32_t F = 0u; F < kMainFibers; ++F)
        {
            const uint32_t Seed   = F * 197u + 601u;
            const float    U      = static_cast<float>(F) / static_cast<float>(kMainFibers - 1u);
            const float    Phase  = Hash01(Seed + 3u);
            const float    Grow   = 0.38f + 0.62f * SmoothStep(0.0f, 0.90f, std::fmod(ClockSeconds_ * 0.24f + Phase, 1.0f));
            const float    StartU = 0.02f + 0.36f * std::pow(Hash01(Seed + 5u), 1.35f);
            const float    SpanU  = (0.30f + 0.68f * std::pow(Hash01(Seed + 7u), 0.72f)) * Grow;
            const float    EndU   = std::min(1.0f, StartU + SpanU);
            const float    ZOff   = (Hash01(Seed + 11u) - 0.5f) * 0.80f;
            const float    Spread = (U - 0.5f) * 0.44f + (Hash01(Seed + 13u) - 0.5f) * 0.14f;
            const bool     IsHeroFg = (F % 14u == 0u) && (ZOff < -0.06f);
            const float    DofW     = IsHeroFg ? (1.45f * ResScale) : (std::max(0.0f, -ZOff - 0.18f) * 1.40f * ResScale);
            const bool     CoolTeal = (Hash01(Seed + 23u) > 0.38f);

            float PrevSx = 0.0f, PrevSy = 0.0f;
            bool  HasPrev = false;
            float TipSx = 0.0f, TipSy = 0.0f, TipZ = 0.0f;

            for (uint32_t K = 0u; K <= kSegs; ++K)
            {
                const float LocalT = static_cast<float>(K) / static_cast<float>(kSegs);
                const float T      = StartU + LocalT * (EndU - StartU);
                // Smooth open calligraphic sweep from upper-left (Ang=2.55) -> bottom belly (4.68) -> open outward-right flare (6.05)
                const float Ang    = 2.55f + T * 3.55f;
                const float Flare  = std::max(0.0f, T - 0.66f);
                const float RadX   = 1.28f + Spread * (0.55f + 0.45f * std::sin(T * kPi));
                const float RadY   = 0.84f + Spread * 0.58f;
                const float Wx     = -0.04f + RadX * std::cos(Ang) + 1.15f * Flare * Flare + 0.18f * Flare;
                const float Wy     =  0.04f + RadY * std::sin(Ang) + 1.35f * Flare * Flare;
                const float Wz     = ZOff + 0.24f * std::sin(T * 3.1f + U * 1.4f);

                float Sx = 0.0f, Sy = 0.0f, InvD = 0.0f;
                if (!project3D(Wx, Wy, Wz, Sx, Sy, InvD))
                {
                    HasPrev = false;
                    continue;
                }

                const float DShock = std::fabs(T - ShockT);
                const float Shock  = 1.0f + (0.95f + PulseAmp) * std::exp(-DShock * DShock * 28.0f);

                if (HasPrev)
                {
                    const float FadeIn = SmoothStep(0.0f, 0.24f, LocalT);
                    const float Alpha  = (IsHeroFg ? 0.17f : (0.052f + 0.11f * Hash01(Seed + 19u))) * FadeIn * Shock / (1.0f + DofW * 0.45f);
                    const float Cr = CoolTeal ? (0.44f + 0.22f * T) : (0.42f + 0.26f * T);
                    const float Cg = CoolTeal ? (0.98f + 0.24f * T) : (1.04f + 0.28f * T);
                    const float Cb = CoolTeal ? (0.74f + 0.20f * T) : (0.36f + 0.22f * T);
                    DrawThinFiberLine(PrevSx, PrevSy, Sx, Sy, Cr, Cg, Cb, Alpha, Alpha * 0.92f, DofW * 0.65f);
                }
                PrevSx = Sx; PrevSy = Sy; HasPrev = true;
                TipSx  = Sx; TipSy  = Sy; TipZ = Wz;
                (void)InvD;
            }

            if (HasPrev)
            {
                const float FgDof  = IsHeroFg ? (2.6f * ResScale) : (std::max(0.0f, -TipZ - 0.10f) * 3.2f * ResScale);
                const float TipRad = (1.10f + 0.90f * Hash01(Seed + 29u)) * ResScale + FgDof;
                const float TipAlp = IsHeroFg ? 0.66f : (0.76f / (1.0f + FgDof * 0.42f));
                SplatBokehDisc(TipSx, TipSy, TipRad, 1.32f, 1.54f, 1.08f, TipAlp, false);
            }
        }

        // 2. Left upward-curling plume sweeping from mid-left upward and gracefully flaring inward/up
        for (uint32_t F = 0u; F < kHookFibers; ++F)
        {
            const uint32_t Seed   = 20000u + F * 191u + 41u;
            const float    U      = (static_cast<float>(F) / static_cast<float>(kHookFibers - 1u)) - 0.5f;
            const float    Phase  = Hash01(Seed + 3u);
            const float    Grow   = 0.36f + 0.64f * SmoothStep(0.0f, 0.88f, std::fmod(ClockSeconds_ * 0.26f + Phase, 1.0f));
            const float    StartU = 0.04f + 0.28f * Hash01(Seed + 5u);
            const float    EndU   = std::min(1.0f, StartU + (0.35f + 0.65f * Hash01(Seed + 7u)) * Grow);
            const float    ZOff   = -0.34f + Hash01(Seed + 11u) * 0.68f;
            const bool     IsHero = (F < 6u);
            const float    DofW   = IsHero ? (1.90f * ResScale) : (std::max(0.0f, -ZOff - 0.12f) * 1.25f * ResScale);

            float PrevSx = 0.0f, PrevSy = 0.0f;
            bool  HasPrev = false;
            float TipSx = 0.0f, TipSy = 0.0f, TipZ = 0.0f;

            for (uint32_t K = 0u; K <= kSegs; ++K)
            {
                const float LocalT = static_cast<float>(K) / static_cast<float>(kSegs);
                const float T      = StartU + LocalT * (EndU - StartU);
                const float Wx = -1.16f - 0.16f * std::sin(T * 2.1f) + 0.86f * T * T + U * (0.32f - 0.14f * T);
                const float Wy = -0.54f + 1.30f * std::sin(T * 1.32f) + U * 0.16f;
                const float Wz = ZOff + 0.18f * T;

                float Sx = 0.0f, Sy = 0.0f, InvD = 0.0f;
                if (!project3D(Wx, Wy, Wz, Sx, Sy, InvD))
                {
                    HasPrev = false;
                    continue;
                }

                const float DShock = std::fabs(T - ShockT);
                const float Shock  = 1.0f + (0.95f + PulseAmp) * std::exp(-DShock * DShock * 28.0f);

                if (HasPrev)
                {
                    const float FadeIn = SmoothStep(0.0f, 0.22f, LocalT);
                    const float Alpha  = (IsHero ? 0.19f : (0.06f + 0.115f * Hash01(Seed + 19u))) * FadeIn * Shock / (1.0f + DofW * 0.42f);
                    DrawThinFiberLine(PrevSx, PrevSy, Sx, Sy, 0.46f + 0.24f * T, 1.02f + 0.28f * T, 0.58f + 0.24f * T, Alpha, Alpha * 0.92f, DofW * 0.65f);
                }
                PrevSx = Sx; PrevSy = Sy; HasPrev = true;
                TipSx  = Sx; TipSy  = Sy; TipZ = Wz;
                (void)InvD;
            }

            if (HasPrev)
            {
                const float FgDof  = IsHero ? (2.9f * ResScale) : (std::max(0.0f, -TipZ - 0.10f) * 2.9f * ResScale);
                const float TipRad = (1.15f + 0.85f * Hash01(Seed + 29u)) * ResScale + FgDof;
                SplatBokehDisc(TipSx, TipSy, TipRad, 1.36f, 1.56f, 1.12f, IsHero ? 0.68f : 0.76f, false);
            }
        }

        // 3. Airy diagonal upper-right fiber rays sweeping out of the cradle toward top-right (matching reference light-ray strands)
        const uint32_t kRayFibers = (WidthPx_ > 720u) ? 24u : 16u;
        for (uint32_t R = 0u; R < kRayFibers; ++R)
        {
            const uint32_t Seed = 30000u + R * 131u + 17u;
            const float    U    = (static_cast<float>(R) / static_cast<float>(kRayFibers - 1u)) - 0.5f;
            const float    MaxT = 0.42f + 0.58f * Hash01(Seed + 3u);
            const float    ZOff = -0.18f + Hash01(Seed + 7u) * 0.40f;

            float PrevSx = 0.0f, PrevSy = 0.0f;
            bool  HasPrev = false;
            float TipSx = 0.0f, TipSy = 0.0f;

            for (uint32_t K = 0u; K <= 16u; ++K)
            {
                const float LocalT = static_cast<float>(K) / 16.0f;
                const float T      = LocalT * MaxT;
                const float Wx     = 0.12f + 1.32f * T + U * 0.12f;
                const float Wy     = -0.58f + 1.28f * T + 0.12f * T * T + U * 0.14f;
                const float Wz     = ZOff + 0.10f * T;

                float Sx = 0.0f, Sy = 0.0f, InvD = 0.0f;
                if (!project3D(Wx, Wy, Wz, Sx, Sy, InvD))
                {
                    HasPrev = false;
                    continue;
                }
                if (HasPrev)
                {
                    const float FadeIn = SmoothStep(0.0f, 0.25f, LocalT);
                    const float Alpha  = (0.048f + 0.075f * Hash01(Seed + 11u)) * FadeIn;
                    DrawThinFiberLine(PrevSx, PrevSy, Sx, Sy, 0.52f, 1.05f, 0.68f, Alpha, Alpha * 0.90f, 0.4f * ResScale);
                }
                PrevSx = Sx; PrevSy = Sy; HasPrev = true;
                TipSx  = Sx; TipSy  = Sy;
                (void)InvD;
            }
            if (HasPrev)
            {
                SplatBokehDisc(TipSx, TipSy, (1.15f + 0.65f * Hash01(Seed + 19u)) * ResScale, 1.32f, 1.54f, 1.08f, 0.64f, false);
            }
        }
    }
    else if (Variant == 4u)
    {
        // Ref 5 (3bcea41bc9049a532deb22f09596b731): 3D rolling teal-cyan undulating wave spline field + tiny crisp glowing tip beads
        const uint32_t kWaveFibers = (WidthPx_ > 720u) ? 340u : 220u;
        const uint32_t kSegs       = (WidthPx_ > 720u) ? 28u  : 22u;
        const float ShockX = -1.55f + std::fmod(ClockSeconds_ * 1.32f + PulseAmp * 0.6f, 3.25f);

        for (uint32_t F = 0u; F < kWaveFibers; ++F)
        {
            const uint32_t Seed   = F * 199u + 503u;
            const float    U      = static_cast<float>(F) / static_cast<float>(kWaveFibers - 1u);
            const float    ZBase  = -0.68f + U * 2.05f;
            const float    Phase  = Hash01(Seed + 5u);
            const float    Cycle  = std::fmod(ClockSeconds_ * 0.26f + Phase, 1.0f);
            const float    GrowT  = 0.36f + 0.64f * SmoothStep(0.0f, 0.85f, Cycle);
            const float    XStart = -1.75f + Hash01(Seed + 9u) * 0.25f;
            const float    XSpan  = 3.25f * GrowT;
            const float    DepthNorm = ClampF((ZBase + 0.68f) / 2.05f, 0.0f, 1.0f);
            const float    BgDof  = std::max(0.0f, ZBase - 0.58f) * 1.25f * ResScale;

            float PrevSx = 0.0f, PrevSy = 0.0f;
            bool  HasPrev = false;
            float TipSx = 0.0f, TipSy = 0.0f;

            for (uint32_t K = 0u; K <= kSegs; ++K)
            {
                const float T  = static_cast<float>(K) / static_cast<float>(kSegs);
                const float Wx = XStart + T * XSpan;
                const float W1 = 0.22f * std::sin(Wx * 2.15f + ZBase * 1.90f - ClockSeconds_ * 0.85f);
                const float W2 = 0.10f * std::cos(Wx * 4.20f - ZBase * 2.45f + ClockSeconds_ * 1.15f);
                const float Wy = (W1 + W2) * (0.45f + 0.55f * (1.0f - DepthNorm * 0.45f)) - 0.18f + ZBase * 0.24f;
                const float Wz = ZBase + 0.05f * std::sin(Wx * 1.8f + Phase * kTwoPi);

                float Sx = 0.0f, Sy = 0.0f, InvD = 0.0f;
                if (!project3D(Wx, Wy, Wz, Sx, Sy, InvD))
                {
                    HasPrev = false;
                    continue;
                }

                const float DistShock = std::fabs(Wx - ShockX);
                const float Shock     = 1.0f + (0.95f + PulseAmp * 0.95f) * std::exp(-DistShock * DistShock * 8.5f);

                if (HasPrev)
                {
                    const float Taper = SmoothStep(0.0f, 0.10f, T) * (0.72f + 0.28f * T);
                    const float Alpha = (0.085f + 0.15f * (1.0f - DepthNorm * 0.65f)) * Taper * Shock / (1.0f + BgDof * 0.65f);
                    const float Cr = 0.06f + 0.22f * (Shock - 1.0f);
                    const float Cg = 0.96f + 0.30f * (1.0f - DepthNorm);
                    const float Cb = 1.06f + 0.20f * DepthNorm;
                    DrawThinFiberLine(PrevSx, PrevSy, Sx, Sy, Cr, Cg, Cb, Alpha, Alpha * 0.92f, BgDof * 0.45f);
                }
                PrevSx = Sx; PrevSy = Sy; HasPrev = true;
                TipSx  = Sx; TipSy  = Sy;
                (void)InvD;
            }

            if (HasPrev)
            {
                const float TipRad = (0.82f + 0.40f * Hash01(Seed + 33u)) * ResScale + BgDof * 0.75f;
                const float TipAlp = 0.72f / (1.0f + BgDof * 0.75f);
                SplatBokehDisc(TipSx, TipSy, TipRad, 0.48f, 1.48f, 1.55f, TipAlp, false);
            }
        }
    }
    else
    {
        // Variant 5 (NitroBoostSurge overlay): Crisp bokeh-tipped fiber-optic streamlines wrapping around the 3D object
        constexpr uint32_t kWrapFibers = 96u;
        constexpr uint32_t kSegs       = 22u;
        const float PulsePhase         = std::fmod(ClockSeconds_ * 1.25f + PulseAmp * 0.4f, 1.0f);

        for (uint32_t F = 0u; F < kWrapFibers; ++F)
        {
            const uint32_t Seed = F * 167u + 811u;
            const float    Phi  = (static_cast<float>(F) / static_cast<float>(kWrapFibers)) * kTwoPi;
            const float    Shell = 1.045f + static_cast<float>(F % 4u) * 0.044f;
            const float    FiberGrow = 0.45f + 0.55f * SmoothStep(0.0f, 0.88f, std::fmod(ClockSeconds_ * 0.45f + Hash01(Seed + 3u), 1.0f));

            float PrevSx = 0.0f, PrevSy = 0.0f;
            bool  HasPrev = false;
            float TipSx = 0.0f, TipSy = 0.0f;

            for (uint32_t K = 0u; K <= kSegs; ++K)
            {
                const float T     = (static_cast<float>(K) / static_cast<float>(kSegs)) * FiberGrow;
                const float Alpha = 0.08f + T * 0.88f * kPi;
                const float SinA  = std::sin(Alpha);
                const float CosA  = std::cos(Alpha);
                const float WakeFlare = (Alpha > 1.75f) ? ((Alpha - 1.75f) * 0.42f) : 0.0f;

                const float Wx = -kWrapHullRx * Shell * CosA + WakeFlare * 0.85f;
                const float Wy =  kWrapHullRy * (Shell + WakeFlare * 0.65f) * SinA * std::sin(Phi);
                const float Wz =  kWrapHullRz * (Shell + WakeFlare * 0.45f) * SinA * std::cos(Phi);

                const float EllipXY2 = (Wx * Wx) / (kWrapHullRx * kWrapHullRx) + (Wy * Wy) / (kWrapHullRy * kWrapHullRy);
                if (EllipXY2 < 0.96f && Wz < -0.02f)
                {
                    HasPrev = false;
                    continue;
                }

                float Sx = 0.0f, Sy = 0.0f, InvD = 0.0f;
                if (!project3D(Wx, Wy, Wz, Sx, Sy, InvD))
                {
                    HasPrev = false;
                    continue;
                }

                const float DShock = std::fabs(T - PulsePhase);
                const float Shock  = 1.0f + (1.25f + PulseAmp) * std::exp(-DShock * DShock * 42.0f);

                if (HasPrev)
                {
                    float Cr = 0.25f, Cg = 0.95f, Cb = 1.50f;
                    EvaluateSpectralBeamColor((Phi / kTwoPi) * 3.0f, 0.35f, Cr, Cg, Cb);
                    const float A = (0.14f + 0.22f * SmoothStep(0.0f, 0.2f, T)) * Shock;
                    DrawThinFiberLine(PrevSx, PrevSy, Sx, Sy, Cr, Cg, Cb, A, A * 0.90f, 0.0f);
                }
                PrevSx = Sx; PrevSy = Sy; HasPrev = true;
                TipSx  = Sx; TipSy  = Sy;
                (void)InvD;
            }

            if (HasPrev)
            {
                const float TipRad = (0.90f + 0.45f * Hash01(Seed + 19u)) * ResScale;
                SplatBokehDisc(TipSx, TipSy, TipRad, 0.88f, 1.40f, 1.85f, 0.64f, false);
            }
        }
    }
}

void StandaloneHudParticleWorld::DrawMinimalInteractiveStrip() noexcept
{
    const float W = static_cast<float>(WidthPx_);
    const float H = static_cast<float>(HeightPx_);

    for (std::size_t C = 0u; C < kHudChipLayout.size(); ++C)
    {
        const auto& Chip     = kHudChipLayout[C];
        const bool  IsActive = (static_cast<uint32_t>(CurrentMode_) == C);
        const bool  Hovered  = (HoveredZone_ == Chip.Id);
        const float Gain     = IsActive ? 0.85f : (Hovered ? 0.45f : 0.14f);
        const float X0 = Chip.U0 * W + 10.0f;
        const float X1 = Chip.U1 * W - 10.0f;
        const float Y  = (Chip.V0 + Chip.V1) * 0.5f * H + 4.0f;
        DrawAaLine(X0, Y, X1, Y, 0.68f, 0.88f, 1.25f, Gain, Gain);
    }

    if (LastInput_.PointerActive)
    {
        const float Px = LastInput_.PointerU * W;
        const float Py = LastInput_.PointerV * H;
        SplatBokehDisc(Px, Py, 3.2f, 0.95f, 1.25f, 1.55f, 0.65f, true);
    }
}

void StandaloneHudParticleWorld::ApplySeparableBloom(float BloomGain) noexcept
{
    std::fill(BloomA_.begin(), BloomA_.end(), 0.0f);
    std::fill(BloomB_.begin(), BloomB_.end(), 0.0f);

    for (uint32_t By = 0u; By < BloomH_; ++By)
    {
        const uint32_t Sy0 = By * 4u;
        const uint32_t Sy1 = std::min(HeightPx_, Sy0 + 4u);
        for (uint32_t Bx = 0u; Bx < BloomW_; ++Bx)
        {
            const uint32_t Sx0 = Bx * 4u;
            const uint32_t Sx1 = std::min(WidthPx_, Sx0 + 4u);
            float SumR = 0.0f, SumG = 0.0f, SumB = 0.0f;
            float Samples = 0.0f;
            for (uint32_t Y = Sy0; Y < Sy1; ++Y)
            {
                for (uint32_t X = Sx0; X < Sx1; ++X)
                {
                    const std::size_t Idx = (static_cast<std::size_t>(Y) * WidthPx_ + X) * 3u;
                    SumR += AccumRgb_[Idx + 0u];
                    SumG += AccumRgb_[Idx + 1u];
                    SumB += AccumRgb_[Idx + 2u];
                    Samples += 1.0f;
                }
            }
            const float Inv = (Samples > 0.0f) ? (1.0f / Samples) : 0.0f;
            const std::size_t BIdx = (static_cast<std::size_t>(By) * BloomW_ + Bx) * 3u;
            BloomA_[BIdx + 0u] = SumR * Inv;
            BloomA_[BIdx + 1u] = SumG * Inv;
            BloomA_[BIdx + 2u] = SumB * Inv;
        }
    }

    constexpr std::array<float, 4u> kWeights {{ 0.34f, 0.21f, 0.09f, 0.03f }};
    for (uint32_t Y = 0u; Y < BloomH_; ++Y)
    {
        for (uint32_t X = 0u; X < BloomW_; ++X)
        {
            float R = 0.0f, G = 0.0f, B = 0.0f;
            for (int32_t K = -3; K <= 3; ++K)
            {
                const uint32_t Sx  = static_cast<uint32_t>(std::clamp(static_cast<int32_t>(X) + K, 0, static_cast<int32_t>(BloomW_) - 1));
                const float    W   = kWeights[static_cast<std::size_t>(std::abs(K))];
                const std::size_t I = (static_cast<std::size_t>(Y) * BloomW_ + Sx) * 3u;
                R += BloomA_[I + 0u] * W;
                G += BloomA_[I + 1u] * W;
                B += BloomA_[I + 2u] * W;
            }
            const std::size_t Out = (static_cast<std::size_t>(Y) * BloomW_ + X) * 3u;
            BloomB_[Out + 0u] = R;
            BloomB_[Out + 1u] = G;
            BloomB_[Out + 2u] = B;
        }
    }

    for (uint32_t Y = 0u; Y < BloomH_; ++Y)
    {
        for (uint32_t X = 0u; X < BloomW_; ++X)
        {
            float R = 0.0f, G = 0.0f, B = 0.0f;
            for (int32_t K = -3; K <= 3; ++K)
            {
                const uint32_t Sy  = static_cast<uint32_t>(std::clamp(static_cast<int32_t>(Y) + K, 0, static_cast<int32_t>(BloomH_) - 1));
                const float    W   = kWeights[static_cast<std::size_t>(std::abs(K))];
                const std::size_t I = (static_cast<std::size_t>(Sy) * BloomW_ + X) * 3u;
                R += BloomB_[I + 0u] * W;
                G += BloomB_[I + 1u] * W;
                B += BloomB_[I + 2u] * W;
            }
            const std::size_t Out = (static_cast<std::size_t>(Y) * BloomW_ + X) * 3u;
            BloomA_[Out + 0u] = R;
            BloomA_[Out + 1u] = G;
            BloomA_[Out + 2u] = B;
        }
    }

    for (uint32_t Y = 0u; Y < HeightPx_; ++Y)
    {
        const float    Fy   = ClampF((static_cast<float>(Y) + 0.5f) * 0.25f - 0.5f, 0.0f, static_cast<float>(BloomH_ - 1u));
        const uint32_t Y0   = static_cast<uint32_t>(Fy);
        const uint32_t Y1   = std::min(BloomH_ - 1u, Y0 + 1u);
        const float    Ty   = Fy - static_cast<float>(Y0);
        const float*   Row0 = &BloomA_[static_cast<std::size_t>(Y0) * BloomW_ * 3u];
        const float*   Row1 = &BloomA_[static_cast<std::size_t>(Y1) * BloomW_ * 3u];
        float*         Dst  = &AccumRgb_[static_cast<std::size_t>(Y) * WidthPx_ * 3u];

        for (uint32_t X = 0u; X < WidthPx_; ++X)
        {
            const float    Fx = ClampF((static_cast<float>(X) + 0.5f) * 0.25f - 0.5f, 0.0f, static_cast<float>(BloomW_ - 1u));
            const uint32_t X0 = static_cast<uint32_t>(Fx);
            const uint32_t X1 = std::min(BloomW_ - 1u, X0 + 1u);
            const float    Tx = Fx - static_cast<float>(X0);

            const float W00 = (1.0f - Tx) * (1.0f - Ty) * BloomGain;
            const float W10 = Tx * (1.0f - Ty) * BloomGain;
            const float W01 = (1.0f - Tx) * Ty * BloomGain;
            const float W11 = Tx * Ty * BloomGain;

            const std::size_t C0 = static_cast<std::size_t>(X0) * 3u;
            const std::size_t C1 = static_cast<std::size_t>(X1) * 3u;
            Dst[0u] += Row0[C0 + 0u] * W00 + Row0[C1 + 0u] * W10 + Row1[C0 + 0u] * W01 + Row1[C1 + 0u] * W11;
            Dst[1u] += Row0[C0 + 1u] * W00 + Row0[C1 + 1u] * W10 + Row1[C0 + 1u] * W01 + Row1[C1 + 1u] * W11;
            Dst[2u] += Row0[C0 + 2u] * W00 + Row0[C1 + 2u] * W10 + Row1[C0 + 2u] * W01 + Row1[C1 + 2u] * W11;
            Dst += 3u;
        }
    }
}

void StandaloneHudParticleWorld::RenderToDisplayBuffer(bool TransparentVoidBackground, bool DrawInteractiveChips) noexcept
{
    if (!Initialized_)
    {
        Initialize(kDefaultWidthPx, kDefaultHeightPx);
    }

    const auto RastStart = std::chrono::steady_clock::now();
    std::fill(AccumRgb_.begin(), AccumRgb_.end(), 0.0f);

    const float HalfW    = static_cast<float>(WidthPx_) * 0.5f;
    const float HalfH    = static_cast<float>(HeightPx_) * 0.5f;
    const float CamDist  = 2.15f;
    const float FovScale = HalfW * 0.90f;
    const float ParX     = LastInput_.HeadParallaxX * 0.12f;
    const float ParY     = LastInput_.HeadParallaxY * 0.07f;

    const bool ShockMode     = IsDesign2ShockwaveMode(CurrentMode_);
    const bool WrapMode      = IsNitroWrapMode(CurrentMode_);
    const bool RadialSplMode = IsRadialBokehSplineMode(CurrentMode_);
    const bool WaveSplMode   = IsContinuousSplineWaveMode(CurrentMode_);
    constexpr float Angle = -0.63f;
    const float Tx        = std::cos(Angle);
    const float Ty        = std::sin(Angle);
    const float Nx        = -Ty;
    const float Ny        = Tx;

    std::array<float, kCrestLutSize> CrestLut {};
    if (ShockMode)
    {
        BuildShockCrestLut(CrestLut, ClockSeconds_, 0.0f);
    }

    for (uint32_t I = 0u; I < ActiveCount_; ++I)
    {
        const HudParticleRecord& P = Particles_[I];
        const float Depth = CamDist - P.PosZ;
        if (Depth <= 0.20f)
        {
            continue;
        }
        const float InvD  = 1.0f / Depth;
        const float LifeT = ClampF(P.AgeSec / std::max(0.05f, P.Lifetime), 0.0f, 1.0f);
        const float Env   = std::sin(LifeT * kPi);
        if (Env <= 0.01f)
        {
            continue;
        }

        const float Sx = HalfW + (P.PosX - ParX) * FovScale * InvD;
        const float Sy = HalfH - (P.PosY - ParY) * FovScale * InvD;

        if (RadialSplMode || WaveSplMode)
        {
            // Optical spline modes draw razor-sharp fibers & tiny focal bokeh directly inside DrawBokehSplinesAndStreamlines
            continue;
        }
        else if (WrapMode)
        {
            // Occlude back-hemisphere particles behind the dark obsidian 3D object
            const float EllipXY2 = (P.PosX * P.PosX) / (kWrapHullRx * kWrapHullRx) + (P.PosY * P.PosY) / (kWrapHullRy * kWrapHullRy);
            if (EllipXY2 < 0.96f && P.PosZ < -0.02f)
            {
                continue;
            }
            const float TrailS = 0.048f + 0.036f * P.SizeSeed;
            const float DTail  = std::max(0.20f, CamDist - (P.PosZ - P.VelZ * TrailS));
            const float InvDT  = 1.0f / DTail;
            const float Px0    = HalfW + ((P.PosX - P.VelX * TrailS) - ParX) * FovScale * InvDT;
            const float Py0    = HalfH - ((P.PosY - P.VelY * TrailS) - ParY) * FovScale * InvDT;
            const float FrontBoost = 0.65f + 0.55f * ClampF((P.PosZ + 0.2f) * 2.0f, 0.0f, 1.0f);
            const float A = Env * (0.34f + 0.44f * P.SizeSeed) * FrontBoost;
            DrawAaLine(Px0, Py0, Sx, Sy, P.ColorR, P.ColorG, P.ColorB, A, A * 0.12f);
        }
        else if (ShockMode)
        {
            const bool  IsMesh   = (I % 4u == 0u);
            const float S        = P.PosX * Tx + P.PosY * Ty;
            const float NCoord   = P.PosX * Nx + P.PosY * Ny;
            const float CrestN   = SampleShockCrestLut(CrestLut, S);
            const float DistToC  = std::max(0.0f, CrestN - NCoord);

            const float TrailLen = IsMesh ? 0.042f : (0.12f + 0.14f * P.SizeSeed);
            const float Px0      = HalfW + ((P.PosX - Nx * TrailLen) - ParX) * FovScale * InvD;
            const float Py0      = HalfH - ((P.PosY - Ny * TrailLen) - ParY) * FovScale * InvD;
            const float CrestBoost = 0.52f + 1.38f * std::exp(-DistToC * 4.2f);
            const float A = Env * (0.30f + 0.48f * P.SizeSeed) * CrestBoost;
            DrawAaLine(Px0, Py0, Sx, Sy, P.ColorR, P.ColorG, P.ColorB, A, A * 0.08f);
        }
        else
        {
            // Design 1: Silky curl-noise smoke caustics + sparse photographic DOF bokeh
            const uint32_t RoleMod   = I % 100u;
            const bool IsBokehHero   = (RoleMod >= 97u);
            const bool IsCoreAmber   = (!IsBokehHero && RoleMod < 25u);

            if (IsBokehHero)
            {
                const float Radius = ClampF(std::fabs(P.PosZ) * 8.2f, 2.5f, 8.6f);
                const bool  Ring   = ((I & 1u) == 0u);
                SplatBokehDisc(Sx, Sy, Radius, P.ColorR, P.ColorG, P.ColorB, Env * 0.78f, Ring);
            }
            else if (std::fabs(P.PosZ) > 0.56f && (I & 3u) == 0u)
            {
                // Soft subtle out-of-focus curl veil splats on the outer cloud edges
                const float Radius = ClampF(std::fabs(P.PosZ) * 2.6f, 1.4f, 3.0f);
                SplatBokehDisc(Sx, Sy, Radius, P.ColorR, P.ColorG, P.ColorB, Env * 0.32f, false);
            }
            else
            {
                // Coherent crisp subpixel silk-caustic micro-streak aligned with CurlNoise velocity
                const float VxPx = P.VelX * 0.018f * FovScale * InvD;
                const float VyPx = -P.VelY * 0.018f * FovScale * InvD;
                const float A    = Env * (IsCoreAmber ? 0.36f : 0.28f) * (0.70f + 0.60f * P.SizeSeed);
                SplatSubpixel(Sx, Sy, P.ColorR, P.ColorG, P.ColorB, A * 0.72f);
                SplatSubpixel(Sx - VxPx, Sy - VyPx, P.ColorR, P.ColorG, P.ColorB, A * 0.48f);
            }
        }
    }

    if (ShockMode || WrapMode)
    {
        DrawPrismaticShockwaveCrest(WrapMode);
    }
    if (WrapMode)
    {
        DrawBokehSplinesAndStreamlines(5u);
    }
    else if (RadialSplMode)
    {
        DrawBokehSplinesAndStreamlines(0u);
    }
    else if (WaveSplMode)
    {
        DrawBokehSplinesAndStreamlines(BokehSplinePreset_);
    }

    if (DrawInteractiveChips)
    {
        DrawMinimalInteractiveStrip();
    }

    const float BloomGain = (RadialSplMode || WaveSplMode) ? 0.36f : ((ShockMode || WrapMode) ? 1.55f : 1.45f);
    ApplySeparableBloom(BloomGain);

    const std::size_t PixelCount = static_cast<std::size_t>(WidthPx_) * static_cast<std::size_t>(HeightPx_);
    const float BgR = RadialSplMode ? 0.0020f : (WaveSplMode ? 0.0004f : ((ShockMode || WrapMode) ? 0.0010f : 0.0044f));
    const float BgG = RadialSplMode ? 0.0085f : (WaveSplMode ? 0.0007f : ((ShockMode || WrapMode) ? 0.0016f : 0.0068f));
    const float BgB = RadialSplMode ? 0.0240f : (WaveSplMode ? 0.0016f : ((ShockMode || WrapMode) ? 0.0038f : 0.0128f));

    for (std::size_t P = 0u; P < PixelCount; ++P)
    {
        const float R = AccumRgb_[P * 3u + 0u];
        const float G = AccumRgb_[P * 3u + 1u];
        const float B = AccumRgb_[P * 3u + 2u];

        if (TransparentVoidBackground)
        {
            const float Lum = std::max({ R, G, B });
            const float M   = (Lum * (2.51f * Lum + 0.03f)) / (Lum * (2.43f * Lum + 0.59f) + 0.14f);
            FrameRgba8_[P * 4u + 0u] = AcesToSrgbByte(R);
            FrameRgba8_[P * 4u + 1u] = AcesToSrgbByte(G);
            FrameRgba8_[P * 4u + 2u] = AcesToSrgbByte(B);
            FrameRgba8_[P * 4u + 3u] = static_cast<uint8_t>(ClampF(M * 255.0f + 0.5f, 0.0f, 255.0f));
        }
        else
        {
            FrameRgba8_[P * 4u + 0u] = AcesToSrgbByte(BgR + R);
            FrameRgba8_[P * 4u + 1u] = AcesToSrgbByte(BgG + G);
            FrameRgba8_[P * 4u + 2u] = AcesToSrgbByte(BgB + B);
            FrameRgba8_[P * 4u + 3u] = 255u;
        }
    }

    const auto RastEnd = std::chrono::steady_clock::now();
    Telemetry_.LastRasterizeMs  = static_cast<float>(std::chrono::duration<double, std::milli>(RastEnd - RastStart).count());
    Telemetry_.LastTotalFrameMs = Telemetry_.LastSimulateMs + Telemetry_.LastRasterizeMs;
    Telemetry_.EstimatedFps     = (Telemetry_.LastTotalFrameMs > 1.0e-4f) ? (1000.0f / Telemetry_.LastTotalFrameMs) : 1000.0f;
}

void StandaloneHudParticleWorld::RenderStandalone3dDisplayStage(
    std::vector<uint8_t>& OutRgba8,
    uint32_t              OutWidthPx,
    uint32_t              OutHeightPx,
    float                 DisplayYawDeg,
    float                 DisplayPitchDeg) const noexcept
{
    if (OutWidthPx == 0u || OutHeightPx == 0u || FrameRgba8_.empty())
    {
        return;
    }

    OutRgba8.resize(static_cast<std::size_t>(OutWidthPx) * static_cast<std::size_t>(OutHeightPx) * 4u);

    const float Yaw   = DisplayYawDeg * (kPi / 180.0f);
    const float Pitch = DisplayPitchDeg * (kPi / 180.0f);
    const float Cy    = std::cos(Yaw), Sy = std::sin(Yaw);
    const float Cp    = std::cos(Pitch), Sp = std::sin(Pitch);

    const HudVec3 Right { Cy, 0.0f, Sy };
    const HudVec3 Up    { Sy * Sp, Cp, -Cy * Sp };
    const HudVec3 Norm  = Normalize(Cross(Right, Up));

    const float HalfDispW = 0.68f;
    const float HalfDispH = HalfDispW * (static_cast<float>(HeightPx_) / static_cast<float>(WidthPx_));
    const HudVec3 DispOrigin {
        -Right.X * HalfDispW - Up.X * HalfDispH,
        -Right.Y * HalfDispW - Up.Y * HalfDispH,
        -Right.Z * HalfDispW - Up.Z * HalfDispH
    };
    const HudVec3 CamOrigin { 0.0f, 0.01f, -1.20f };
    const float Aspect      = static_cast<float>(OutWidthPx) / static_cast<float>(OutHeightPx);
    const float TanHalfFov  = 0.46f;

    for (uint32_t Py = 0u; Py < OutHeightPx; ++Py)
    {
        const float NdcY = 1.0f - (2.0f * (static_cast<float>(Py) + 0.5f) / static_cast<float>(OutHeightPx));
        for (uint32_t Px = 0u; Px < OutWidthPx; ++Px)
        {
            const float NdcX = (2.0f * (static_cast<float>(Px) + 0.5f) / static_cast<float>(OutWidthPx)) - 1.0f;
            const HudVec3 RayDir = Normalize({ NdcX * Aspect * TanHalfFov, NdcY * TanHalfFov, 1.0f });

            const float Vignette = ClampF(1.0f - 0.35f * (NdcX * NdcX + NdcY * NdcY), 0.25f, 1.0f);
            float R = 0.016f * Vignette;
            float G = 0.020f * Vignette;
            float B = 0.030f * Vignette;

            const float Denom = Dot(RayDir, Norm);
            if (std::fabs(Denom) > 1.0e-5f)
            {
                const HudVec3 Delta {
                    DispOrigin.X - CamOrigin.X,
                    DispOrigin.Y - CamOrigin.Y,
                    DispOrigin.Z - CamOrigin.Z
                };
                const float T = Dot(Delta, Norm) / Denom;
                if (T > 0.05f)
                {
                    const HudVec3 HitPos {
                        CamOrigin.X + RayDir.X * T,
                        CamOrigin.Y + RayDir.Y * T,
                        CamOrigin.Z + RayDir.Z * T
                    };
                    const HudVec3 Rel {
                        HitPos.X - DispOrigin.X,
                        HitPos.Y - DispOrigin.Y,
                        HitPos.Z - DispOrigin.Z
                    };
                    const float U = Dot(Rel, Right) / (HalfDispW * 2.0f);
                    const float V = 1.0f - (Dot(Rel, Up) / (HalfDispH * 2.0f));

                    if (U >= -0.010f && U <= 1.010f && V >= -0.018f && V <= 1.018f)
                    {
                        if (U < 0.0f || U > 1.0f || V < 0.0f || V > 1.0f)
                        {
                            R = 0.042f; G = 0.052f; B = 0.072f;
                        }
                        else
                        {
                            const float Fx = ClampF(U * static_cast<float>(WidthPx_ - 1u), 0.0f, static_cast<float>(WidthPx_ - 1u));
                            const float Fy = ClampF(V * static_cast<float>(HeightPx_ - 1u), 0.0f, static_cast<float>(HeightPx_ - 1u));
                            const uint32_t X0 = static_cast<uint32_t>(Fx);
                            const uint32_t Y0 = static_cast<uint32_t>(Fy);
                            const uint32_t X1 = std::min(WidthPx_ - 1u, X0 + 1u);
                            const uint32_t Y1 = std::min(HeightPx_ - 1u, Y0 + 1u);
                            const float Tx = Fx - static_cast<float>(X0);
                            const float Ty = Fy - static_cast<float>(Y0);

                            auto sampleCh = [&](uint32_t Ch) -> float
                            {
                                const float C00 = static_cast<float>(FrameRgba8_[(Y0 * WidthPx_ + X0) * 4u + Ch]) / 255.0f;
                                const float C10 = static_cast<float>(FrameRgba8_[(Y0 * WidthPx_ + X1) * 4u + Ch]) / 255.0f;
                                const float C01 = static_cast<float>(FrameRgba8_[(Y1 * WidthPx_ + X0) * 4u + Ch]) / 255.0f;
                                const float C11 = static_cast<float>(FrameRgba8_[(Y1 * WidthPx_ + X1) * 4u + Ch]) / 255.0f;
                                const float Top = C00 + (C10 - C00) * Tx;
                                const float Bot = C01 + (C11 - C01) * Tx;
                                return Top + (Bot - Top) * Ty;
                            };

                            const float GlassSheen = std::max(0.0f, 1.0f - std::fabs((U * 0.65f + V * 0.45f) - 0.50f) * 6.0f) * 0.025f;
                            R = ClampF(sampleCh(0u) + GlassSheen * 0.6f, 0.0f, 1.0f);
                            G = ClampF(sampleCh(1u) + GlassSheen * 0.8f, 0.0f, 1.0f);
                            B = ClampF(sampleCh(2u) + GlassSheen * 1.0f, 0.0f, 1.0f);
                        }
                    }
                }
            }

            const std::size_t OutIdx = (static_cast<std::size_t>(Py) * OutWidthPx + static_cast<std::size_t>(Px)) * 4u;
            OutRgba8[OutIdx + 0u] = static_cast<uint8_t>(ClampF(R * 255.0f + 0.5f, 0.0f, 255.0f));
            OutRgba8[OutIdx + 1u] = static_cast<uint8_t>(ClampF(G * 255.0f + 0.5f, 0.0f, 255.0f));
            OutRgba8[OutIdx + 2u] = static_cast<uint8_t>(ClampF(B * 255.0f + 0.5f, 0.0f, 255.0f));
            OutRgba8[OutIdx + 3u] = 255u;
        }
    }
}

HudDisplayUniformBlock StandaloneHudParticleWorld::BuildUniformBlock() const noexcept
{
    HudDisplayUniformBlock Ubo {};
    Ubo.TimeModeRes = {
        ClockSeconds_,
        1.0f / 60.0f,
        static_cast<float>(CurrentMode_),
        static_cast<float>(ActiveCount_)
    };
    Ubo.PointerState = {
        LastInput_.PointerU,
        LastInput_.PointerV,
        LastInput_.PointerActive ? 1.0f : 0.0f,
        PulseSeconds_
    };
    Ubo.TelemetryNorm = {
        LastInput_.SpeedNormalized,
        LastInput_.RpmNormalized,
        LastInput_.NitroCharge01,
        static_cast<float>(LastInput_.GearNumber)
    };
    Ubo.ParallaxCam = {
        LastInput_.HeadParallaxX,
        LastInput_.HeadParallaxY,
        static_cast<float>(WidthPx_) / static_cast<float>(std::max(1u, HeightPx_)),
        (IsDesign2ShockwaveMode(CurrentMode_) || IsNitroWrapMode(CurrentMode_)) ? 1.55f : 1.45f
    };
    Ubo.SurfaceDims = {
        WidthPx_,
        HeightPx_,
        (ShiftDirection_ >= 0.0f) ? 1u : 0u,
        static_cast<uint32_t>(ClampF(ModeElapsedSeconds_ * 0.85f, 0.0f, 1.0f) * 65535.0f)
    };
    return Ubo;
}

} // namespace Frontier::SimulationSpace::HudParticles
