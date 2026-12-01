/*============================================================================================================================================
                                                   STANDALONEHUDPARTICLEWORLD.CPP
============================================================================================================================================*/
// 🧩 Standalone interactive 3D HUD particle world & holographic 3D display renderer (zero GI, zero VehicleCockpit coupling)

#include "Engine/SimulationSpace/HudParticles/StandaloneHudParticleWorld.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstring>

namespace Frontier::SimulationSpace::HudParticles
{

namespace
{

constexpr float kPi    = 3.14159265358979323846f;
constexpr float kTwoPi = 6.28318530717958647692f;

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

// Fast exact ACES Filmic + sRGB 2.2 LUT (zero std::pow per pixel)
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
    const char*     Label;
};

constexpr std::array<ChipRectNorm, 6u> kHudChipLayout {{
    { HudButtonZoneId::ModeStartup,   0.04f, 0.865f, 0.185f, 0.955f, "WAKE"    },
    { HudButtonZoneId::ModeCluster,   0.20f, 0.865f, 0.345f, 0.955f, "CLUSTER" },
    { HudButtonZoneId::ModeSport,     0.36f, 0.865f, 0.505f, 0.955f, "SPORT"   },
    { HudButtonZoneId::ModeNitro,     0.52f, 0.865f, 0.665f, 0.955f, "NITRO"   },
    { HudButtonZoneId::ModeGearShift, 0.68f, 0.865f, 0.825f, 0.955f, "SHIFT"   },
    { HudButtonZoneId::TriggerPulse,  0.84f, 0.865f, 0.960f, 0.955f, "PULSE"   },
}};

// Clean 3x5 vector stroke micro-segments in normalized [0..1]x[0..1] cell coordinates (anti-aliased vector HUD font)
struct VecSeg { float X0, Y0, X1, Y1; };

inline void GetGlyphSegments(char Ch, std::array<VecSeg, 8u>& OutSegs, uint32_t& OutCount) noexcept
{
    OutCount = 0u;
    auto push = [&](float X0, float Y0, float X1, float Y1)
    {
        if (OutCount < OutSegs.size())
        {
            OutSegs[OutCount++] = { X0, Y0, X1, Y1 };
        }
    };

    switch (Ch)
    {
        case '0': push(0.1f,0.0f,0.9f,0.0f); push(0.9f,0.0f,0.9f,1.0f); push(0.9f,1.0f,0.1f,1.0f); push(0.1f,1.0f,0.1f,0.0f); push(0.15f,0.85f,0.85f,0.15f); break;
        case '1': push(0.3f,0.18f,0.55f,0.0f); push(0.55f,0.0f,0.55f,1.0f); push(0.25f,1.0f,0.85f,1.0f); break;
        case '2': push(0.1f,0.0f,0.9f,0.0f); push(0.9f,0.0f,0.9f,0.48f); push(0.9f,0.48f,0.1f,0.52f); push(0.1f,0.52f,0.1f,1.0f); push(0.1f,1.0f,0.9f,1.0f); break;
        case '3': push(0.1f,0.0f,0.9f,0.0f); push(0.9f,0.0f,0.9f,1.0f); push(0.25f,0.5f,0.9f,0.5f); push(0.1f,1.0f,0.9f,1.0f); break;
        case '4': push(0.1f,0.0f,0.1f,0.55f); push(0.1f,0.55f,0.9f,0.55f); push(0.85f,0.0f,0.85f,1.0f); break;
        case '5': push(0.9f,0.0f,0.1f,0.0f); push(0.1f,0.0f,0.1f,0.48f); push(0.1f,0.48f,0.9f,0.48f); push(0.9f,0.48f,0.9f,1.0f); push(0.9f,1.0f,0.1f,1.0f); break;
        case '6': push(0.9f,0.0f,0.1f,0.0f); push(0.1f,0.0f,0.1f,1.0f); push(0.1f,1.0f,0.9f,1.0f); push(0.9f,1.0f,0.9f,0.5f); push(0.9f,0.5f,0.1f,0.5f); break;
        case '7': push(0.1f,0.0f,0.9f,0.0f); push(0.9f,0.0f,0.35f,1.0f); break;
        case '8': push(0.1f,0.0f,0.9f,0.0f); push(0.9f,0.0f,0.9f,1.0f); push(0.9f,1.0f,0.1f,1.0f); push(0.1f,1.0f,0.1f,0.0f); push(0.1f,0.5f,0.9f,0.5f); break;
        case '9': push(0.9f,0.5f,0.1f,0.5f); push(0.1f,0.5f,0.1f,0.0f); push(0.1f,0.0f,0.9f,0.0f); push(0.9f,0.0f,0.9f,1.0f); push(0.9f,1.0f,0.15f,1.0f); break;
        case 'A': push(0.1f,1.0f,0.5f,0.0f); push(0.5f,0.0f,0.9f,1.0f); push(0.24f,0.62f,0.76f,0.62f); break;
        case 'B': push(0.1f,0.0f,0.1f,1.0f); push(0.1f,0.0f,0.8f,0.0f); push(0.8f,0.0f,0.9f,0.25f); push(0.9f,0.25f,0.8f,0.5f); push(0.1f,0.5f,0.85f,0.5f); push(0.85f,0.5f,0.92f,0.75f); push(0.92f,0.75f,0.8f,1.0f); push(0.8f,1.0f,0.1f,1.0f); break;
        case 'C': push(0.9f,0.12f,0.75f,0.0f); push(0.75f,0.0f,0.25f,0.0f); push(0.25f,0.0f,0.1f,0.15f); push(0.1f,0.15f,0.1f,0.85f); push(0.1f,0.85f,0.25f,1.0f); push(0.25f,1.0f,0.75f,1.0f); push(0.75f,1.0f,0.9f,0.88f); break;
        case 'D': push(0.1f,0.0f,0.1f,1.0f); push(0.1f,0.0f,0.7f,0.0f); push(0.7f,0.0f,0.9f,0.25f); push(0.9f,0.25f,0.9f,0.75f); push(0.9f,0.75f,0.7f,1.0f); push(0.7f,1.0f,0.1f,1.0f); break;
        case 'E': push(0.9f,0.0f,0.1f,0.0f); push(0.1f,0.0f,0.1f,1.0f); push(0.1f,1.0f,0.9f,1.0f); push(0.1f,0.5f,0.75f,0.5f); break;
        case 'F': push(0.9f,0.0f,0.1f,0.0f); push(0.1f,0.0f,0.1f,1.0f); push(0.1f,0.5f,0.75f,0.5f); break;
        case 'G': push(0.9f,0.12f,0.75f,0.0f); push(0.75f,0.0f,0.2f,0.0f); push(0.2f,0.0f,0.1f,0.15f); push(0.1f,0.15f,0.1f,0.88f); push(0.1f,0.88f,0.2f,1.0f); push(0.2f,1.0f,0.9f,1.0f); push(0.9f,1.0f,0.9f,0.52f); push(0.9f,0.52f,0.5f,0.52f); break;
        case 'H': push(0.1f,0.0f,0.1f,1.0f); push(0.9f,0.0f,0.9f,1.0f); push(0.1f,0.5f,0.9f,0.5f); break;
        case 'I': push(0.25f,0.0f,0.75f,0.0f); push(0.5f,0.0f,0.5f,1.0f); push(0.25f,1.0f,0.75f,1.0f); break;
        case 'K': push(0.1f,0.0f,0.1f,1.0f); push(0.9f,0.0f,0.15f,0.52f); push(0.15f,0.52f,0.9f,1.0f); break;
        case 'L': push(0.1f,0.0f,0.1f,1.0f); push(0.1f,1.0f,0.9f,1.0f); break;
        case 'M': push(0.1f,1.0f,0.1f,0.0f); push(0.1f,0.0f,0.5f,0.55f); push(0.5f,0.55f,0.9f,0.0f); push(0.9f,0.0f,0.9f,1.0f); break;
        case 'N': push(0.1f,1.0f,0.1f,0.0f); push(0.1f,0.0f,0.9f,1.0f); push(0.9f,1.0f,0.9f,0.0f); break;
        case 'O': push(0.22f,0.0f,0.78f,0.0f); push(0.78f,0.0f,0.9f,0.15f); push(0.9f,0.15f,0.9f,0.85f); push(0.9f,0.85f,0.78f,1.0f); push(0.78f,1.0f,0.22f,1.0f); push(0.22f,1.0f,0.1f,0.85f); push(0.1f,0.85f,0.1f,0.15f); push(0.1f,0.15f,0.22f,0.0f); break;
        case 'P': push(0.1f,1.0f,0.1f,0.0f); push(0.1f,0.0f,0.82f,0.0f); push(0.82f,0.0f,0.9f,0.25f); push(0.9f,0.25f,0.82f,0.52f); push(0.82f,0.52f,0.1f,0.52f); break;
        case 'Q': push(0.2f,0.0f,0.8f,0.0f); push(0.8f,0.0f,0.9f,0.15f); push(0.9f,0.15f,0.9f,0.85f); push(0.9f,0.85f,0.8f,1.0f); push(0.8f,1.0f,0.2f,1.0f); push(0.2f,1.0f,0.1f,0.85f); push(0.1f,0.85f,0.1f,0.15f); push(0.55f,0.68f,0.95f,1.05f); break;
        case 'R': push(0.1f,1.0f,0.1f,0.0f); push(0.1f,0.0f,0.82f,0.0f); push(0.82f,0.0f,0.9f,0.25f); push(0.9f,0.25f,0.82f,0.5f); push(0.82f,0.5f,0.1f,0.5f); push(0.45f,0.5f,0.9f,1.0f); break;
        case 'S': push(0.9f,0.0f,0.15f,0.0f); push(0.15f,0.0f,0.1f,0.48f); push(0.1f,0.48f,0.9f,0.52f); push(0.9f,0.52f,0.85f,1.0f); push(0.85f,1.0f,0.1f,1.0f); break;
        case 'T': push(0.05f,0.0f,0.95f,0.0f); push(0.5f,0.0f,0.5f,1.0f); break;
        case 'U': push(0.1f,0.0f,0.1f,0.85f); push(0.1f,0.85f,0.25f,1.0f); push(0.25f,1.0f,0.75f,1.0f); push(0.75f,1.0f,0.9f,0.85f); push(0.9f,0.85f,0.9f,0.0f); break;
        case 'V': push(0.1f,0.0f,0.5f,1.0f); push(0.5f,1.0f,0.9f,0.0f); break;
        case 'W': push(0.1f,0.0f,0.25f,1.0f); push(0.25f,1.0f,0.5f,0.42f); push(0.5f,0.42f,0.75f,1.0f); push(0.75f,1.0f,0.9f,0.0f); break;
        case 'X': push(0.1f,0.0f,0.9f,1.0f); push(0.9f,0.0f,0.1f,1.0f); break;
        case 'Y': push(0.1f,0.0f,0.5f,0.48f); push(0.9f,0.0f,0.5f,0.48f); push(0.5f,0.48f,0.5f,1.0f); break;
        case 'Z': push(0.1f,0.0f,0.9f,0.0f); push(0.9f,0.0f,0.1f,1.0f); push(0.1f,1.0f,0.9f,1.0f); break;
        case '+': push(0.5f,0.18f,0.5f,0.82f); push(0.15f,0.5f,0.85f,0.5f); break;
        case '/': push(0.2f,1.0f,0.8f,0.0f); break;
        case '-': push(0.15f,0.5f,0.85f,0.5f); break;
        case ':': push(0.5f,0.25f,0.5f,0.32f); push(0.5f,0.72f,0.5f,0.79f); break;
        default: break;
    }
}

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
        case HudParticleDesignMode::OsStartupWake:      return "OS STARTUP";
        case HudParticleDesignMode::InteractiveCluster: return "CLUSTER";
        case HudParticleDesignMode::SportModeEngage:    return "SPORT";
        case HudParticleDesignMode::NitroBoostSurge:    return "NITRO";
        case HudParticleDesignMode::GearShiftPulse:     return "SHIFT";
        default:                                        return "HUD";
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                           3D RAY-PLANE INTERACTION
//------------------------------------------------------------------------------------------------------------------------

HudDisplayRayHit StandaloneHudParticleWorld::EvaluateDisplayRayHit(
    const HudDisplaySurface3D& Surface,
    HudVec3                    RayOriginWorld,
    HudVec3                    RayDirectionWorld) noexcept
{
    HudDisplayRayHit Out {};
    const HudVec3 Dir   = Normalize(RayDirectionWorld);
    const HudVec3 Right = Normalize(Surface.RightAxisWorld);
    const HudVec3 Up    = Normalize(Surface.UpAxisWorld);
    const HudVec3 Norm  = Normalize(Cross(Right, Up));

    const float Denom = Dot(Dir, Norm);
    if (std::fabs(Denom) <= 1.0e-5f)
    {
        return Out;
    }

    const HudVec3 Delta {
        Surface.OriginWorld.X - RayOriginWorld.X,
        Surface.OriginWorld.Y - RayOriginWorld.Y,
        Surface.OriginWorld.Z - RayOriginWorld.Z
    };
    const float T = Dot(Delta, Norm) / Denom;
    if (T <= 1.0e-4f)
    {
        return Out;
    }

    const HudVec3 HitPos {
        RayOriginWorld.X + Dir.X * T,
        RayOriginWorld.Y + Dir.Y * T,
        RayOriginWorld.Z + Dir.Z * T
    };
    const HudVec3 Rel {
        HitPos.X - Surface.OriginWorld.X,
        HitPos.Y - Surface.OriginWorld.Y,
        HitPos.Z - Surface.OriginWorld.Z
    };

    const float U = Dot(Rel, Right) / std::max(1.0e-4f, Surface.WidthMeters);
    const float V = 1.0f - (Dot(Rel, Up) / std::max(1.0e-4f, Surface.HeightMeters));
    if (U < 0.0f || U > 1.0f || V < 0.0f || V > 1.0f)
    {
        return Out;
    }

    Out.Hit            = true;
    Out.DistanceMeters = T;
    Out.U              = U;
    Out.V              = V;
    Out.WorldPoint     = HitPos;
    Out.HoveredZone    = HudButtonZoneId::None;

    for (const auto& Chip : kHudChipLayout)
    {
        if (U >= Chip.U0 && U <= Chip.U1 && V >= Chip.V0 && V <= Chip.V1)
        {
            Out.HoveredZone = Chip.Id;
            break;
        }
    }
    return Out;
}

bool StandaloneHudParticleWorld::HandleDisplayHit(
    const HudDisplayRayHit& Hit,
    bool                    Clicked,
    HudInteractiveInput&    InOutInput) noexcept
{
    HoveredZone_ = Hit.Hit ? Hit.HoveredZone : HudButtonZoneId::None;
    if (!Hit.Hit)
    {
        InOutInput.PointerActive = false;
        return false;
    }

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
        case HudButtonZoneId::ModeStartup:
            InOutInput.ActiveMode = HudParticleDesignMode::OsStartupWake;
            return true;
        case HudButtonZoneId::ModeCluster:
            InOutInput.ActiveMode = HudParticleDesignMode::InteractiveCluster;
            return true;
        case HudButtonZoneId::ModeSport:
            InOutInput.ActiveMode = HudParticleDesignMode::SportModeEngage;
            return true;
        case HudButtonZoneId::ModeNitro:
            InOutInput.ActiveMode = HudParticleDesignMode::NitroBoostSurge;
            return true;
        case HudButtonZoneId::ModeGearShift:
            InOutInput.ActiveMode          = HudParticleDesignMode::GearShiftPulse;
            InOutInput.TriggerShiftPulse   = true;
            InOutInput.TriggerShiftUpshift = true;
            return true;
        case HudButtonZoneId::TriggerPulse:
            PulseSeconds_ = 0.70f;
            return true;
        default:
            PulseSeconds_ = 0.50f;
            return true;
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                      COHERENT SCULPTED 3D PARTICLE SPAWNING
//------------------------------------------------------------------------------------------------------------------------

void StandaloneHudParticleWorld::RespawnParticle(uint32_t Index, uint32_t SeedBase) noexcept
{
    HudParticleRecord& P = Particles_[Index];
    const float R0 = Hash01(SeedBase + 11u);
    const float R1 = Hash01(SeedBase + 29u);
    const float R2 = Hash01(SeedBase + 47u);
    const float U  = static_cast<float>(Index) / static_cast<float>(ActiveCount_);

    P.SizeSeed = 0.25f + 0.75f * R2;
    P.AgeSec   = R0 * 0.65f;

    switch (CurrentMode_)
    {
        case HudParticleDesignMode::OsStartupWake:
        {
            // Sculpted 3-ring tilted 3D holographic gyroscope + central horizon turbine
            const uint32_t Shell = Index % 3u;
            const float Theta    = U * kTwoPi * 11.0f + (R1 - 0.5f) * 0.04f;
            const float Rad      = (Shell == 0u) ? 0.30f : ((Shell == 1u) ? 0.52f : 0.76f);
            const float TiltX    = (Shell == 0u) ? 0.45f : ((Shell == 1u) ? -0.58f : 0.22f);
            const float TiltY    = (Shell == 0u) ? -0.30f : ((Shell == 1u) ? 0.42f : -0.18f);

            const float X0 = std::cos(Theta) * Rad * 1.18f;
            const float Y0 = std::sin(Theta) * Rad * 0.76f;
            const float Z0 = X0 * TiltX + Y0 * TiltY;

            P.PosX = X0 * (1.22f - 0.22f * ClampF(ModeElapsedSeconds_, 0.0f, 1.0f));
            P.PosY = Y0;
            P.PosZ = Z0 * 0.55f;

            const float TanSpeed = (Shell == 1u) ? -1.45f : 1.75f;
            P.VelX     = -std::sin(Theta) * TanSpeed * 0.9f;
            P.VelY     =  std::cos(Theta) * TanSpeed * 0.6f;
            P.VelZ     =  (P.VelX * TiltX + P.VelY * TiltY) * 0.4f;
            P.Lifetime = 1.8f + R1 * 1.2f;

            if (Shell == 0u)      { P.ColorR = 0.55f; P.ColorG = 0.98f; P.ColorB = 1.45f; }
            else if (Shell == 1u) { P.ColorR = 0.16f; P.ColorG = 0.78f; P.ColorB = 1.35f; }
            else                  { P.ColorR = 1.15f; P.ColorG = 0.72f; P.ColorB = 0.22f; }
            break;
        }

        case HudParticleDesignMode::InteractiveCluster:
        {
            // 28 horizontal holographic curl-silk ribbon strands draped across a subtle 3D parabolic curve
            const uint32_t Strand = Index % 28u;
            const float    SFrac  = static_cast<float>(Strand) / 27.0f;
            const float    XFrac  = static_cast<float>(Index / 28u) / static_cast<float>(std::max(1u, ActiveCount_ / 28u));
            const float    XPos   = (XFrac - 0.5f) * 2.50f;
            const float    Arch   = (SFrac - 0.5f) * 0.86f + 0.10f * std::cos(XPos * 1.4f);

            P.PosX     = XPos;
            P.PosY     = Arch;
            P.PosZ     = 0.18f * std::cos(XPos * 1.15f) + (SFrac - 0.5f) * 0.12f;
            P.VelX     = 0.55f;
            P.VelY     = 0.0f;
            P.VelZ     = 0.0f;
            P.Lifetime = 2.4f + R0 * 0.8f;

            const bool HotAccent = (Strand >= 23u || std::fabs(XPos) > 0.95f);
            if (HotAccent)
            {
                P.ColorR = 1.35f; P.ColorG = 0.48f; P.ColorB = 0.16f;
            }
            else
            {
                P.ColorR = 0.18f; P.ColorG = 0.92f; P.ColorB = 1.40f;
            }
            break;
        }

        case HudParticleDesignMode::SportModeEngage:
        {
            // Twin razor-sharp swept aerodynamic chevron wings (left: electric ice-cyan, right: molten crimson-gold)
            const bool  RightWing = (Index & 1u) != 0u;
            const float Side      = RightWing ? 1.0f : -1.0f;
            const float Lane      = static_cast<float>((Index / 2u) % 24u) / 23.0f;
            const float StreamT   = R0;
            const float XStart    = Side * (0.10f + StreamT * 1.30f);
            const float Span      = std::fabs(XStart) - 0.10f;
            const float ChevronY  = (Lane - 0.5f) * (0.42f + Span * 0.48f);

            P.PosX     = XStart;
            P.PosY     = ChevronY * 0.88f;
            P.PosZ     = (R1 - 0.5f) * 0.24f;
            P.VelX     = Side * (2.05f + 1.25f * R2);
            P.VelY     = (Lane - 0.5f) * 0.95f;
            P.VelZ     = 0.18f;
            P.Lifetime = 0.60f + 0.45f * R1;

            if (!RightWing)
            {
                P.ColorR = 0.22f; P.ColorG = 0.95f; P.ColorB = 1.48f;
            }
            else
            {
                const float Hot = Lane;
                P.ColorR = 1.55f; P.ColorG = 0.28f + 0.65f * Hot; P.ColorB = 0.12f;
            }
            break;
        }

        case HudParticleDesignMode::NitroBoostSurge:
        {
            // Deep supersonic 3D hyperspace tunnel + Mach shock-diamond rings
            const bool  IsMachRing = (Index % 9u == 0u);
            const float Theta      = U * kTwoPi * 19.0f;
            if (IsMachRing)
            {
                const float RingZ = -1.6f + static_cast<float>((Index / 9u) % 4u) * 0.65f;
                const float RingR = 0.46f + 0.04f * std::cos(Theta * 6.0f);
                P.PosX     = std::cos(Theta) * RingR * 1.35f;
                P.PosY     = std::sin(Theta) * RingR * 0.82f;
                P.PosZ     = RingZ;
                P.VelX     = std::cos(Theta) * 0.35f;
                P.VelY     = std::sin(Theta) * 0.22f;
                P.VelZ     = 3.4f;
                P.Lifetime = 0.85f;
                P.ColorR   = 1.25f; P.ColorG = 0.96f; P.ColorB = 0.55f;
            }
            else
            {
                const float Rad = 0.26f + 0.78f * std::pow(R1, 0.72f);
                P.PosX     = std::cos(Theta) * Rad * 1.45f;
                P.PosY     = std::sin(Theta) * Rad * 0.85f;
                P.PosZ     = -2.6f + R0 * 3.5f;
                P.VelX     = std::cos(Theta) * 0.42f;
                P.VelY     = std::sin(Theta) * 0.26f;
                P.VelZ     = 4.1f + 1.8f * R2;
                P.Lifetime = 0.65f + 0.45f * R0;
                if (Index % 5u == 0u) { P.ColorR = 1.45f; P.ColorG = 0.55f; P.ColorB = 0.18f; }
                else                  { P.ColorR = 0.35f; P.ColorG = 1.05f; P.ColorB = 1.55f; }
            }
            break;
        }

        case HudParticleDesignMode::GearShiftPulse:
        default:
        {
            // Razor-sharp concentric magnetic tachometer ring + swirling kinetic shift-spark arcs
            const bool  InnerRing = (Index % 4u != 0u);
            const float Theta     = U * kTwoPi * 7.0f + R1 * 0.08f;
            const float Rad       = InnerRing ? (0.48f + (R0 - 0.5f) * 0.07f) : (0.52f + R0 * 0.48f);

            P.PosX     = std::cos(Theta) * Rad * 1.20f;
            P.PosY     = std::sin(Theta) * Rad * 0.84f;
            P.PosZ     = (R2 - 0.5f) * 0.18f;
            P.VelX     = -std::sin(Theta) * ShiftDirection_ * (InnerRing ? 1.85f : 2.60f) + std::cos(Theta) * 0.45f;
            P.VelY     =  std::cos(Theta) * ShiftDirection_ * (InnerRing ? 1.25f : 1.75f) + std::sin(Theta) * 0.30f;
            P.VelZ     = 0.15f;
            P.Lifetime = InnerRing ? 1.4f : (0.65f + 0.45f * R1);

            if (InnerRing)
            {
                P.ColorR = 0.25f; P.ColorG = 0.94f; P.ColorB = 1.45f;
            }
            else
            {
                P.ColorR = 1.50f; P.ColorG = 0.85f; P.ColorB = 0.20f;
            }
            break;
        }
    }
}

void StandaloneHudParticleWorld::SeedParticlesForMode(HudParticleDesignMode Mode) noexcept
{
    CurrentMode_ = Mode;
    ActiveCount_ = kMaxHudParticles;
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

    const float PulseAmp = ClampF(PulseSeconds_ / 0.70f, 0.0f, 1.0f);
    PointerWorldX_ = (Input.PointerU - 0.5f) * 2.55f;
    PointerWorldY_ = (0.5f - Input.PointerV) * 1.15f;

    const float SpeedBoost = 0.65f + ClampF(Input.SpeedNormalized, 0.0f, 1.0f) * 1.05f;
    const float RpmBoost   = 0.60f + ClampF(Input.RpmNormalized,   0.0f, 1.0f) * 1.25f;
    const float NitroGain  = 0.75f + ClampF(Input.NitroCharge01,   0.0f, 1.0f) * 1.45f;
    const float WakeT      = ClampF(ModeElapsedSeconds_ * 0.85f, 0.0f, 1.0f);

    for (uint32_t I = 0u; I < ActiveCount_; ++I)
    {
        HudParticleRecord& P = Particles_[I];
        P.AgeSec += Dt;
        if (P.AgeSec >= P.Lifetime || P.PosZ > 1.20f)
        {
            RespawnParticle(I, static_cast<uint32_t>(ClockSeconds_ * 1000.0f) + I * 53u);
            P.AgeSec = 0.01f;
        }

        switch (CurrentMode_)
        {
            case HudParticleDesignMode::OsStartupWake:
            {
                const uint32_t Shell = I % 3u;
                const float RadTgt   = (Shell == 0u) ? 0.30f : ((Shell == 1u) ? 0.52f : 0.76f);
                const float TiltX    = (Shell == 0u) ? 0.45f : ((Shell == 1u) ? -0.58f : 0.22f);
                const float TiltY    = (Shell == 0u) ? -0.30f : ((Shell == 1u) ? 0.42f : -0.18f);
                const float R        = std::hypot(P.PosX / 1.18f, P.PosY / 0.76f) + 1.0e-4f;
                const float Ang      = std::atan2(P.PosY / 0.76f, P.PosX / 1.18f);
                const float RadialF  = (RadTgt - R) * (2.5f + WakeT * 5.0f);
                const float Spin     = (Shell == 1u ? -1.0f : 1.0f) * (1.55f + (1.0f - WakeT) * 2.1f);
                const float TargetZ  = (P.PosX * TiltX + P.PosY * TiltY) * 0.55f;

                P.VelX += (std::cos(Ang) * RadialF * 1.18f - std::sin(Ang) * Spin * 1.05f - P.VelX * 2.6f) * Dt;
                P.VelY += (std::sin(Ang) * RadialF * 0.76f + std::cos(Ang) * Spin * 0.70f - P.VelY * 2.6f) * Dt;
                P.VelZ += ((TargetZ - P.PosZ) * 4.5f - P.VelZ * 2.6f) * Dt;
                break;
            }

            case HudParticleDesignMode::InteractiveCluster:
            {
                // Coherent horizontal silk ribbons flowing across curved 3D glass + harmonic telemetry wave
                const uint32_t Strand = I % 28u;
                const float    SFrac  = static_cast<float>(Strand) / 27.0f;
                const float    WaveY  = (SFrac - 0.5f) * 0.86f
                                      + 0.12f * std::sin(P.PosX * 2.4f - ClockSeconds_ * (2.2f + RpmBoost))
                                      + 0.05f * std::cos(P.PosX * 5.1f + ClockSeconds_ * 3.1f + SFrac * 3.0f);
                const float    DepthZ = 0.18f * std::cos(P.PosX * 1.15f);

                P.VelX += (0.58f * SpeedBoost - P.VelX * 1.8f) * Dt;
                P.VelY += ((WaveY - P.PosY) * 7.5f - P.VelY * 3.6f) * Dt;
                P.VelZ += ((DepthZ - P.PosZ) * 4.0f - P.VelZ * 3.0f) * Dt;
                if (P.PosX > 1.28f)
                {
                    P.PosX = -1.28f;
                    P.PosY = (SFrac - 0.5f) * 0.86f + 0.12f * std::sin(P.PosX * 2.4f - ClockSeconds_ * (2.2f + RpmBoost));
                    P.VelY = 0.0f;
                    P.VelZ = 0.0f;
                }
                break;
            }

            case HudParticleDesignMode::SportModeEngage:
            {
                const bool  RightWing = (I & 1u) != 0u;
                const float Side      = RightWing ? 1.0f : -1.0f;
                const float Lane      = static_cast<float>((I / 2u) % 24u) / 23.0f;
                const float SlopeY    = (Lane - 0.5f) * (0.65f + RpmBoost * 0.65f);
                P.VelX += (Side * (2.7f * SpeedBoost) - P.VelX * 1.4f) * Dt;
                P.VelY += (SlopeY * 1.25f - P.VelY * 2.2f) * Dt;
                P.VelZ += (-P.PosZ * 2.2f - P.VelZ * 2.0f) * Dt;
                break;
            }

            case HudParticleDesignMode::NitroBoostSurge:
            {
                const float Gain  = NitroGain * (1.0f + PulseAmp * 1.25f);
                const float Theta = std::atan2(P.PosY / 0.85f, P.PosX / 1.45f);
                const float Twist = 0.65f * std::sin(P.PosZ * 2.6f - ClockSeconds_ * 7.5f);
                P.VelX += (std::cos(Theta) * 0.72f * Gain - std::sin(Theta) * Twist - P.VelX * 0.7f) * Dt;
                P.VelY += (std::sin(Theta) * 0.42f * Gain + std::cos(Theta) * Twist * 0.5f - P.VelY * 0.7f) * Dt;
                P.VelZ += (4.6f * Gain) * Dt;
                break;
            }

            case HudParticleDesignMode::GearShiftPulse:
            default:
            {
                const bool  InnerRing = (I % 4u != 0u);
                const float Theta     = std::atan2(P.PosY / 0.84f, P.PosX / 1.20f);
                const float R         = std::hypot(P.PosX / 1.20f, P.PosY / 0.84f) + 1.0e-4f;
                const float TgtR      = InnerRing ? 0.48f : (0.56f + PulseAmp * 0.35f);
                const float RadF      = (TgtR - R) * (InnerRing ? 7.0f : 3.2f);
                const float Burst     = 1.0f + PulseAmp * 3.8f;

                P.VelX += (std::cos(Theta) * RadF * 1.20f - std::sin(Theta) * ShiftDirection_ * 2.0f * Burst - P.VelX * 2.4f) * Dt;
                P.VelY += (std::sin(Theta) * RadF * 0.84f + std::cos(Theta) * ShiftDirection_ * 1.4f * Burst - P.VelY * 2.4f) * Dt;
                P.VelZ += (-P.PosZ * 2.6f - P.VelZ * 2.6f) * Dt;
                break;
            }
        }

        // Smooth interactive 3D curl-vortex pointer repulsion & click shockwave across ALL modes
        if (Input.PointerActive)
        {
            const float Dx    = P.PosX - PointerWorldX_;
            const float Dy    = P.PosY - PointerWorldY_;
            const float Dist2 = Dx * Dx + Dy * Dy;
            constexpr float kInfluenceRad = 0.52f;
            if (Dist2 < (kInfluenceRad * kInfluenceRad) && Dist2 > 1.0e-6f)
            {
                const float Dist     = std::sqrt(Dist2);
                const float Falloff  = 1.0f - (Dist / kInfluenceRad);
                const float PushGain = (3.4f + PulseAmp * 8.5f) * Falloff * Falloff;
                const float Nx       = Dx / Dist;
                const float Ny       = Dy / Dist;
                P.VelX += (Nx * PushGain - Ny * PushGain * 0.72f) * Dt;
                P.VelY += (Ny * PushGain + Nx * PushGain * 0.72f) * Dt;
                P.VelZ += (1.6f * Falloff) * Dt;
            }
        }

        P.PosX += P.VelX * Dt;
        P.PosY += P.VelY * Dt;
        P.PosZ += P.VelZ * Dt;
    }

    const auto SimEnd = std::chrono::steady_clock::now();
    Telemetry_.ActiveParticles  = ActiveCount_;
    Telemetry_.LastSimulateMs   = static_cast<float>(std::chrono::duration<double, std::milli>(SimEnd - SimStart).count());
    Telemetry_.ModeTransition01 = WakeT;
    Telemetry_.ActivePulse01    = PulseAmp;
}

//------------------------------------------------------------------------------------------------------------------------
//                           ANTI-ALIASED SUB-PIXEL FILAMENT & VECTOR SDF RASTERIZER + BLOOM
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

void StandaloneHudParticleWorld::DrawAaLine(
    float X0, float Y0, float X1, float Y1,
    float R, float G, float B, float AlphaHead, float AlphaTail) noexcept
{
    const float Dx    = X1 - X0;
    const float Dy    = Y1 - Y0;
    const float Len   = std::hypot(Dx, Dy);
    const int32_t N   = std::clamp(static_cast<int32_t>(std::ceil(Len * 1.15f)), 1, 24);
    const float InvN  = 1.0f / static_cast<float>(N);
    const float Norm  = (N > 1) ? (1.6f / static_cast<float>(N)) : 1.0f;

    for (int32_t S = 0; S <= N; ++S)
    {
        const float T = static_cast<float>(S) * InvN;
        const float A = (AlphaTail + (AlphaHead - AlphaTail) * T) * Norm;
        SplatSubpixel(X0 + Dx * T, Y0 + Dy * T, R, G, B, A);
    }
}

void StandaloneHudParticleWorld::DrawAaThickArc(
    float Cx, float Cy, float RadiusPx, float StartRad, float EndRad, float ThicknessPx,
    float R, float G, float B, float Alpha) noexcept
{
    const float Span  = std::fabs(EndRad - StartRad);
    const int32_t Seg = std::clamp(static_cast<int32_t>(std::ceil(RadiusPx * Span * 0.45f)), 12, 180);
    float PrevX = Cx + std::cos(StartRad) * RadiusPx;
    float PrevY = Cy + std::sin(StartRad) * RadiusPx;
    for (int32_t I = 1; I <= Seg; ++I)
    {
        const float T    = static_cast<float>(I) / static_cast<float>(Seg);
        const float Ang  = StartRad + (EndRad - StartRad) * T;
        const float CurX = Cx + std::cos(Ang) * RadiusPx;
        const float CurY = Cy + std::sin(Ang) * RadiusPx;
        DrawAaLine(PrevX, PrevY, CurX, CurY, R, G, B, Alpha * ThicknessPx, Alpha * ThicknessPx);
        PrevX = CurX;
        PrevY = CurY;
    }
}

void StandaloneHudParticleWorld::DrawVectorHudText(
    float X0, float Y0, float HeightPx, std::string_view Text,
    float R, float G, float B, float Alpha) noexcept
{
    const float CharW   = HeightPx * 0.62f;
    const float Advance = HeightPx * 0.86f;
    float Cx = X0;
    std::array<VecSeg, 8u> Segs {};
    uint32_t Count = 0u;

    for (char Ch : Text)
    {
        GetGlyphSegments(Ch, Segs, Count);
        for (uint32_t S = 0u; S < Count; ++S)
        {
            DrawAaLine(
                Cx + Segs[S].X0 * CharW, Y0 + Segs[S].Y0 * HeightPx,
                Cx + Segs[S].X1 * CharW, Y0 + Segs[S].Y1 * HeightPx,
                R, G, B, Alpha, Alpha);
        }
        Cx += Advance;
    }
}

void StandaloneHudParticleWorld::DrawHudVectorChrome() noexcept
{
    const float W = static_cast<float>(WidthPx_);
    const float H = static_cast<float>(HeightPx_);

    // 1. Subtle holographic framing ticks & horizon arc matching mode palette
    float Ar = 0.25f, Ag = 0.92f, Ab = 1.40f;
    if (CurrentMode_ == HudParticleDesignMode::SportModeEngage) { Ar = 1.45f; Ag = 0.45f; Ab = 0.16f; }
    if (CurrentMode_ == HudParticleDesignMode::GearShiftPulse)  { Ar = 1.35f; Ag = 0.88f; Ab = 0.22f; }

    // Precision corner brackets
    const float Pad = 14.0f;
    const float Brk = 18.0f;
    DrawAaLine(Pad, Pad, Pad + Brk, Pad, Ar, Ag, Ab, 0.55f, 0.55f);
    DrawAaLine(Pad, Pad, Pad, Pad + Brk, Ar, Ag, Ab, 0.55f, 0.55f);
    DrawAaLine(W - Pad, Pad, W - Pad - Brk, Pad, Ar, Ag, Ab, 0.55f, 0.55f);
    DrawAaLine(W - Pad, Pad, W - Pad, Pad + Brk, Ar, Ag, Ab, 0.55f, 0.55f);

    // Subtle concentric gauge arc + calibration degree ticks for Cluster / Wake / GearShift
    if (CurrentMode_ == HudParticleDesignMode::OsStartupWake ||
        CurrentMode_ == HudParticleDesignMode::GearShiftPulse ||
        CurrentMode_ == HudParticleDesignMode::InteractiveCluster)
    {
        const float Cx  = W * 0.5f;
        const float Cy  = H * 0.46f;
        const float Rad = H * 0.34f;
        DrawAaThickArc(Cx, Cy, Rad, -kPi * 0.82f, -kPi * 0.18f, 0.65f, Ar, Ag, Ab, 0.38f);
        DrawAaThickArc(Cx, Cy, Rad, kPi * 0.18f, kPi * 0.82f, 0.45f, Ar, Ag, Ab, 0.22f);

        for (int32_t T = 0; T <= 24; ++T)
        {
            const float TFrac = static_cast<float>(T) / 24.0f;
            const float Ang   = -kPi * 0.82f + TFrac * (kPi * 0.64f);
            const bool  Lit   = TFrac <= ClampF(LastInput_.RpmNormalized, 0.0f, 1.0f);
            const float R0    = Rad * (T % 4 == 0 ? 0.93f : 0.96f);
            const float R1    = Rad * 1.02f;
            DrawAaLine(
                Cx + std::cos(Ang) * R0, Cy + std::sin(Ang) * R0,
                Cx + std::cos(Ang) * R1, Cy + std::sin(Ang) * R1,
                Lit ? Ar : 0.2f, Lit ? Ag : 0.5f, Lit ? Ab : 0.8f,
                Lit ? 0.65f : 0.18f, Lit ? 0.65f : 0.18f);
        }
    }

    // Large centered digital gear readout in GearShiftPulse mode
    if (CurrentMode_ == HudParticleDesignMode::GearShiftPulse)
    {
        char GearCh[4] { 'G', static_cast<char>('0' + std::clamp(LastInput_.GearNumber, 1, 7)), '\0', '\0' };
        DrawVectorHudText(W * 0.5f - 20.0f, H * 0.46f - 14.0f, 28.0f, GearCh, 1.50f, 0.96f, 0.35f, 0.95f);
    }

    // Center aerodynamic diamond apex + G-ring in SportModeEngage mode
    if (CurrentMode_ == HudParticleDesignMode::SportModeEngage)
    {
        const float Cx = W * 0.5f;
        const float Cy = H * 0.46f;
        DrawAaThickArc(Cx, Cy, 26.0f, 0.0f, kTwoPi, 0.75f, 1.45f, 0.65f, 0.25f, 0.70f);
        DrawAaLine(Cx, Cy - 36.0f, Cx + 36.0f, Cy, 0.35f, 0.95f, 1.45f, 0.75f, 0.75f);
        DrawAaLine(Cx + 36.0f, Cy, Cx, Cy + 36.0f, 1.45f, 0.45f, 0.16f, 0.75f, 0.75f);
        DrawAaLine(Cx, Cy + 36.0f, Cx - 36.0f, Cy, 1.45f, 0.45f, 0.16f, 0.75f, 0.75f);
        DrawAaLine(Cx - 36.0f, Cy, Cx, Cy - 36.0f, 0.35f, 0.95f, 1.45f, 0.75f, 0.75f);
        DrawVectorHudText(Cx - 11.0f, Cy - 6.0f, 12.0f, "S+", 1.50f, 0.92f, 0.45f, 0.95f);
    }

    // 2. Mode header + live speed readout with crisp anti-aliased vector strokes
    const char* Header = "FRONTIER OS // WAKE";
    if (CurrentMode_ == HudParticleDesignMode::InteractiveCluster) { Header = "HUD CLUSTER // LIVE"; }
    if (CurrentMode_ == HudParticleDesignMode::SportModeEngage)    { Header = "SPORT+ // AERO"; }
    if (CurrentMode_ == HudParticleDesignMode::NitroBoostSurge)    { Header = "NITRO N2O // BOOST"; }
    if (CurrentMode_ == HudParticleDesignMode::GearShiftPulse)     { Header = "SEQUENTIAL // SHIFT"; }
    DrawVectorHudText(24.0f, 20.0f, 11.0f, Header, Ar, Ag, Ab, 0.88f);

    const uint32_t Kmh = static_cast<uint32_t>(std::round(ClampF(LastInput_.SpeedNormalized, 0.0f, 1.0f) * 260.0f));
    char SpeedBuf[16] {};
    SpeedBuf[0] = static_cast<char>('0' + (Kmh / 100u) % 10u);
    SpeedBuf[1] = static_cast<char>('0' + (Kmh / 10u) % 10u);
    SpeedBuf[2] = static_cast<char>('0' + (Kmh % 10u));
    SpeedBuf[3] = ' ';
    SpeedBuf[4] = 'K';
    SpeedBuf[5] = 'M';
    SpeedBuf[6] = '/';
    SpeedBuf[7] = 'H';
    SpeedBuf[8] = '\0';
    DrawVectorHudText(W - 108.0f, 20.0f, 11.0f, SpeedBuf, 0.85f, 1.05f, 1.35f, 0.88f);

    // 3. Sleek interactive bottom glass chip selector bar
    for (std::size_t C = 0u; C < kHudChipLayout.size(); ++C)
    {
        const auto& Chip      = kHudChipLayout[C];
        const bool  IsActive  = (static_cast<uint32_t>(CurrentMode_) == C);
        const bool  IsHovered = (HoveredZone_ == Chip.Id);
        const float Gain      = IsActive ? 1.05f : (IsHovered ? 0.72f : 0.30f);

        float Cr = 0.22f, Cg = 0.88f, Cb = 1.35f;
        if (Chip.Id == HudButtonZoneId::ModeSport)     { Cr = 1.45f; Cg = 0.44f; Cb = 0.16f; }
        if (Chip.Id == HudButtonZoneId::ModeNitro)     { Cr = 0.30f; Cg = 0.98f; Cb = 1.45f; }
        if (Chip.Id == HudButtonZoneId::ModeGearShift) { Cr = 1.40f; Cg = 0.86f; Cb = 0.22f; }
        if (Chip.Id == HudButtonZoneId::TriggerPulse)  { Cr = 0.85f; Cg = 0.52f; Cb = 1.40f; }

        const float X0 = Chip.U0 * W;
        const float X1 = Chip.U1 * W;
        const float Y0 = Chip.V0 * H;
        const float Y1 = Chip.V1 * H;

        DrawAaLine(X0, Y0, X1, Y0, Cr, Cg, Cb, Gain, Gain);
        DrawAaLine(X0, Y1, X1, Y1, Cr, Cg, Cb, Gain, Gain);
        DrawAaLine(X0, Y0, X0, Y1, Cr, Cg, Cb, Gain, Gain);
        DrawAaLine(X1, Y0, X1, Y1, Cr, Cg, Cb, Gain, Gain);

        if (IsActive || IsHovered)
        {
            const float FillA = IsActive ? 0.045f : 0.025f;
            const int32_t Iy0 = std::max(0, static_cast<int32_t>(Y0) + 1);
            const int32_t Iy1 = std::min(static_cast<int32_t>(HeightPx_) - 1, static_cast<int32_t>(Y1) - 1);
            const int32_t Ix0 = std::max(0, static_cast<int32_t>(X0) + 1);
            const int32_t Ix1 = std::min(static_cast<int32_t>(WidthPx_) - 1, static_cast<int32_t>(X1) - 1);
            for (int32_t Y = Iy0; Y <= Iy1; ++Y)
            {
                for (int32_t X = Ix0; X <= Ix1; ++X)
                {
                    const std::size_t Idx = (static_cast<std::size_t>(Y) * WidthPx_ + static_cast<std::size_t>(X)) * 3u;
                    AccumRgb_[Idx + 0u] += Cr * FillA;
                    AccumRgb_[Idx + 1u] += Cg * FillA;
                    AccumRgb_[Idx + 2u] += Cb * FillA;
                }
            }
        }

        const std::size_t Len   = std::strlen(Chip.Label);
        const float       TextH = 10.0f;
        const float       TextW = static_cast<float>(Len) * TextH * 0.86f;
        const float       Tx    = 0.5f * (X0 + X1) - 0.5f * TextW;
        const float       Ty    = 0.5f * (Y0 + Y1) - 0.5f * TextH;
        DrawVectorHudText(Tx, Ty, TextH, Chip.Label, Cr, Cg, Cb, IsActive ? 1.15f : 0.58f);
    }

    // 4. Holographic interactive cursor reticle
    if (LastInput_.PointerActive)
    {
        const float Px    = LastInput_.PointerU * W;
        const float Py    = LastInput_.PointerV * H;
        const float Pulse = 1.0f + Telemetry_.ActivePulse01 * 1.4f;
        DrawAaThickArc(Px, Py, 13.0f * Pulse, 0.0f, kTwoPi, 0.85f, 0.70f, 1.15f, 1.55f, 0.90f);
        DrawAaThickArc(Px, Py, 5.5f, 0.0f, kTwoPi, 0.65f, 1.25f, 0.95f, 0.50f, 0.85f);
    }
}

void StandaloneHudParticleWorld::ApplySeparableBloom() noexcept
{
    // 1. 4x4 box downsample HDR buffer -> BloomA_ (quarter res)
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

    // 2. Separable 7-tap Gaussian blur (H: BloomA -> BloomB, V: BloomB -> BloomA)
    constexpr std::array<float, 4u> kWeights {{ 0.32f, 0.21f, 0.095f, 0.035f }};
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

    // 3. Fast bilinear upsample + additive OLED halo composite onto AccumRgb_
    constexpr float kBloomGain = 1.65f;
    for (uint32_t Y = 0u; Y < HeightPx_; ++Y)
    {
        const float    Fy  = ClampF((static_cast<float>(Y) + 0.5f) * 0.25f - 0.5f, 0.0f, static_cast<float>(BloomH_ - 1u));
        const uint32_t Y0  = static_cast<uint32_t>(Fy);
        const uint32_t Y1  = std::min(BloomH_ - 1u, Y0 + 1u);
        const float    Ty  = Fy - static_cast<float>(Y0);
        const float*   Row0 = &BloomA_[static_cast<std::size_t>(Y0) * BloomW_ * 3u];
        const float*   Row1 = &BloomA_[static_cast<std::size_t>(Y1) * BloomW_ * 3u];
        float*         Dst  = &AccumRgb_[static_cast<std::size_t>(Y) * WidthPx_ * 3u];

        for (uint32_t X = 0u; X < WidthPx_; ++X)
        {
            const float    Fx = ClampF((static_cast<float>(X) + 0.5f) * 0.25f - 0.5f, 0.0f, static_cast<float>(BloomW_ - 1u));
            const uint32_t X0 = static_cast<uint32_t>(Fx);
            const uint32_t X1 = std::min(BloomW_ - 1u, X0 + 1u);
            const float    Tx = Fx - static_cast<float>(X0);

            const float W00 = (1.0f - Tx) * (1.0f - Ty) * kBloomGain;
            const float W10 = Tx * (1.0f - Ty) * kBloomGain;
            const float W01 = (1.0f - Tx) * Ty * kBloomGain;
            const float W11 = Tx * Ty * kBloomGain;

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
    const float CamDist  = 2.10f;
    const float FovScale = HalfW * 0.92f;
    const float ParX     = LastInput_.HeadParallaxX * 0.14f;
    const float ParY     = LastInput_.HeadParallaxY * 0.08f;
    const float CenterY  = HalfH * 0.92f;

    // 1. Project isolated 3D particles onto the 3D display plane as silky anti-aliased optical filaments
    for (uint32_t I = 0u; I < ActiveCount_; ++I)
    {
        const HudParticleRecord& P = Particles_[I];
        const float Depth = CamDist - P.PosZ;
        if (Depth <= 0.18f)
        {
            continue;
        }
        const float InvD  = 1.0f / Depth;
        const float LifeT = ClampF(P.AgeSec / std::max(0.05f, P.Lifetime), 0.0f, 1.0f);
        float Env         = std::sin(LifeT * kPi);
        if (CurrentMode_ == HudParticleDesignMode::InteractiveCluster)
        {
            Env *= ClampF((1.28f - std::fabs(P.PosX)) * 3.2f, 0.0f, 1.0f);
        }
        if (Env <= 0.01f)
        {
            continue;
        }

        const float Sx = HalfW + (P.PosX - ParX) * FovScale * InvD;
        const float Sy = CenterY - (P.PosY - ParY) * FovScale * InvD;

        const float TrailDt = (CurrentMode_ == HudParticleDesignMode::NitroBoostSurge) ? 0.055f :
                              ((CurrentMode_ == HudParticleDesignMode::SportModeEngage) ? 0.042f : 0.032f);
        const float PrevZ   = std::max(0.18f, CamDist - (P.PosZ - P.VelZ * TrailDt));
        const float InvPrev = 1.0f / PrevZ;
        const float Px0     = HalfW + ((P.PosX - P.VelX * TrailDt) - ParX) * FovScale * InvPrev;
        const float Py0     = CenterY - ((P.PosY - P.VelY * TrailDt) - ParY) * FovScale * InvPrev;

        const float AlphaHead = Env * (0.48f + 0.52f * P.SizeSeed) * (0.90f + 0.45f * Telemetry_.ActivePulse01);
        const float AlphaTail = AlphaHead * 0.12f;

        DrawAaLine(Px0, Py0, Sx, Sy, P.ColorR, P.ColorG, P.ColorB, AlphaHead, AlphaTail);
    }

    if (DrawInteractiveChips)
    {
        DrawHudVectorChrome();
    }

    // 2. Quarter-res separable HDR bloom for luminous OLED glow
    ApplySeparableBloom();

    // 3. ACES Filmic tone-mapping -> RGBA8
    const std::size_t PixelCount = static_cast<std::size_t>(WidthPx_) * static_cast<std::size_t>(HeightPx_);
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
            // Deep automotive OLED midnight void (#03060D)
            FrameRgba8_[P * 4u + 0u] = AcesToSrgbByte(0.0018f + R);
            FrameRgba8_[P * 4u + 1u] = AcesToSrgbByte(0.0036f + G);
            FrameRgba8_[P * 4u + 2u] = AcesToSrgbByte(0.0095f + B);
            FrameRgba8_[P * 4u + 3u] = 255u;
        }
    }

    const auto RastEnd = std::chrono::steady_clock::now();
    Telemetry_.LastRasterizeMs  = static_cast<float>(std::chrono::duration<double, std::milli>(RastEnd - RastStart).count());
    Telemetry_.LastTotalFrameMs = Telemetry_.LastSimulateMs + Telemetry_.LastRasterizeMs;
    Telemetry_.EstimatedFps     = (Telemetry_.LastTotalFrameMs > 1.0e-4f) ? (1000.0f / Telemetry_.LastTotalFrameMs) : 9999.0f;
}

//------------------------------------------------------------------------------------------------------------------------
//                              STANDALONE 3D PERSPECTIVE DISPLAY PREVIEW STAGE (ZERO GI)
//------------------------------------------------------------------------------------------------------------------------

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

    const float HalfDispW = 0.65f;
    const float HalfDispH = HalfDispW * (static_cast<float>(HeightPx_) / static_cast<float>(WidthPx_));
    const HudVec3 DispOrigin {
        -Right.X * HalfDispW - Up.X * HalfDispH,
        -Right.Y * HalfDispW - Up.Y * HalfDispH,
        -Right.Z * HalfDispW - Up.Z * HalfDispH
    };
    const HudVec3 CamOrigin { 0.0f, 0.02f, -1.24f };
    const float Aspect      = static_cast<float>(OutWidthPx) / static_cast<float>(OutHeightPx);
    const float TanHalfFov  = 0.46f;

    for (uint32_t Py = 0u; Py < OutHeightPx; ++Py)
    {
        const float NdcY = 1.0f - (2.0f * (static_cast<float>(Py) + 0.5f) / static_cast<float>(OutHeightPx));
        for (uint32_t Px = 0u; Px < OutWidthPx; ++Px)
        {
            const float NdcX = (2.0f * (static_cast<float>(Px) + 0.5f) / static_cast<float>(OutWidthPx)) - 1.0f;
            const HudVec3 RayDir = Normalize({ NdcX * Aspect * TanHalfFov, NdcY * TanHalfFov, 1.0f });

            float R = 0.012f;
            float G = 0.018f;
            float B = 0.032f;
            if (RayDir.Y < -0.02f)
            {
                const float TFloor = (-0.36f - CamOrigin.Y) / RayDir.Y;
                if (TFloor > 0.0f && TFloor < 12.0f)
                {
                    const float Fx   = CamOrigin.X + RayDir.X * TFloor;
                    const float Fz   = CamOrigin.Z + RayDir.Z * TFloor;
                    const float Gx   = std::fabs(std::fmod(std::fabs(Fx) * 4.0f, 1.0f) - 0.5f);
                    const float Gz   = std::fabs(std::fmod(std::fabs(Fz) * 4.0f, 1.0f) - 0.5f);
                    const float Grid = (Gx > 0.48f || Gz > 0.48f) ? (0.04f * std::exp(-TFloor * 0.35f)) : 0.0f;
                    R += Grid * 0.35f;
                    G += Grid * 0.85f;
                    B += Grid * 1.15f;
                }
            }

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

                    if (U >= -0.012f && U <= 1.012f && V >= -0.020f && V <= 1.020f)
                    {
                        if (U < 0.0f || U > 1.0f || V < 0.0f || V > 1.0f)
                        {
                            R = 0.08f; G = 0.22f; B = 0.34f;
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

                            const float GlassSheen = std::max(0.0f, 1.0f - std::fabs((U * 0.7f + V * 0.5f) - 0.55f) * 5.0f) * 0.045f;
                            R = ClampF(0.015f + sampleCh(0u) + GlassSheen * 0.5f, 0.0f, 1.0f);
                            G = ClampF(0.025f + sampleCh(1u) + GlassSheen * 0.8f, 0.0f, 1.0f);
                            B = ClampF(0.050f + sampleCh(2u) + GlassSheen * 1.0f, 0.0f, 1.0f);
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
        static_cast<float>(static_cast<uint32_t>(CurrentMode_)),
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
        1.0f
    };
    Ubo.SurfaceDims = {
        WidthPx_,
        HeightPx_,
        static_cast<uint32_t>(ShiftDirection_ >= 0.0f ? 1u : 0u),
        static_cast<uint32_t>(ClampF(ModeElapsedSeconds_ * 0.85f, 0.0f, 1.0f) * 65535.0f)
    };
    return Ubo;
}

} // namespace Frontier::SimulationSpace::HudParticles
