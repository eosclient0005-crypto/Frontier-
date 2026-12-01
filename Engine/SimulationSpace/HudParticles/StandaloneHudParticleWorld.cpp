/*============================================================================================================================================
                                                   STANDALONEHUDPARTICLEWORLD.CPP
============================================================================================================================================*/
// 🧩 Standalone interactive 3D HUD particle world & 3D display surface renderer (zero GI, zero VehicleCockpit coupling, sub-ms budget)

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

[[nodiscard]] inline uint8_t ToSrgbByte(float Linear) noexcept
{
    const float Mapped = Linear / (1.0f + Linear * 0.45f);
    const float C      = ClampF(Mapped, 0.0f, 1.0f);
    const float Srgb   = std::pow(C, 1.0f / 2.2f);
    return static_cast<uint8_t>(ClampF(Srgb * 255.0f + 0.5f, 0.0f, 255.0f));
}

struct ChipRectNorm
{
    HudButtonZoneId Id;
    float           U0;
    float           V0;
    float           U1;
    float           V1;
};

constexpr std::array<ChipRectNorm, 6u> kHudChipLayout {{
    { HudButtonZoneId::ModeStartup,   0.04f, 0.855f, 0.185f, 0.960f },
    { HudButtonZoneId::ModeCluster,   0.20f, 0.855f, 0.345f, 0.960f },
    { HudButtonZoneId::ModeSport,     0.36f, 0.855f, 0.505f, 0.960f },
    { HudButtonZoneId::ModeNitro,     0.52f, 0.855f, 0.665f, 0.960f },
    { HudButtonZoneId::ModeGearShift, 0.68f, 0.855f, 0.825f, 0.960f },
    { HudButtonZoneId::TriggerPulse,  0.84f, 0.855f, 0.960f, 0.960f },
}};

struct HudGlyph5x7
{
    char    Ch;
    uint8_t Rows[7];
};

constexpr std::array<HudGlyph5x7, 40u> kHudGlyphs {{
    { ' ', { 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00 } },
    { '+', { 0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00 } },
    { '/', { 0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10 } },
    { ':', { 0x00, 0x04, 0x04, 0x00, 0x04, 0x04, 0x00 } },
    { '0', { 0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E } },
    { '1', { 0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E } },
    { '2', { 0x0E, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1F } },
    { '3', { 0x1F, 0x02, 0x04, 0x06, 0x01, 0x11, 0x0E } },
    { '4', { 0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02 } },
    { '5', { 0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E } },
    { '6', { 0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E } },
    { '7', { 0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08 } },
    { '8', { 0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E } },
    { '9', { 0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C } },
    { 'A', { 0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11 } },
    { 'B', { 0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E } },
    { 'C', { 0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E } },
    { 'D', { 0x1E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1E } },
    { 'E', { 0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F } },
    { 'F', { 0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10 } },
    { 'G', { 0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F } },
    { 'H', { 0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11 } },
    { 'I', { 0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E } },
    { 'K', { 0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11 } },
    { 'L', { 0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F } },
    { 'M', { 0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11 } },
    { 'N', { 0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11 } },
    { 'O', { 0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E } },
    { 'P', { 0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10 } },
    { 'Q', { 0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D } },
    { 'R', { 0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11 } },
    { 'S', { 0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E } },
    { 'T', { 0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04 } },
    { 'U', { 0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E } },
    { 'V', { 0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04 } },
    { 'W', { 0x11, 0x11, 0x11, 0x15, 0x15, 0x1B, 0x11 } },
    { 'X', { 0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11 } },
    { 'Y', { 0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04 } },
    { 'Z', { 0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F } },
    { '-', { 0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00 } },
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
    WidthPx_  = std::clamp(WidthPx, 128u, 1280u);
    HeightPx_ = std::clamp(HeightPx, 64u, 720u);

    const std::size_t PixelCount = static_cast<std::size_t>(WidthPx_) * static_cast<std::size_t>(HeightPx_);
    FrameRgba8_.assign(PixelCount * 4u, 0u);
    AccumRgb_.assign(PixelCount * 3u, 0.0f);

    Initialized_ = true;
    ResetMode(CurrentMode_);
}

void StandaloneHudParticleWorld::ResetMode(HudParticleDesignMode Mode) noexcept
{
    CurrentMode_        = Mode;
    HoveredZone_        = HudButtonZoneId::None;
    ModeElapsedSeconds_ = 0.0f;
    PulseSeconds_       = (Mode == HudParticleDesignMode::GearShiftPulse) ? 0.55f : 0.25f;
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
            PulseSeconds_ = 0.65f;
            return true;
        default:
            PulseSeconds_ = 0.50f;
            return true;
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                           PARTICLE SEEDING & RESPAWN
//------------------------------------------------------------------------------------------------------------------------

void StandaloneHudParticleWorld::SeedParticlesForMode(HudParticleDesignMode Mode) noexcept
{
    switch (Mode)
    {
        case HudParticleDesignMode::OsStartupWake:      ActiveCount_ = 1100u; break;
        case HudParticleDesignMode::InteractiveCluster: ActiveCount_ = 1250u; break;
        case HudParticleDesignMode::SportModeEngage:    ActiveCount_ = 1350u; break;
        case HudParticleDesignMode::NitroBoostSurge:    ActiveCount_ = 1400u; break;
        case HudParticleDesignMode::GearShiftPulse:     ActiveCount_ = 1200u; break;
        default:                                        ActiveCount_ = 1100u; break;
    }
    ActiveCount_ = std::min(ActiveCount_, kMaxHudParticles);

    for (uint32_t I = 0u; I < ActiveCount_; ++I)
    {
        RespawnParticle(I, I * 131u + 17u + static_cast<uint32_t>(Mode) * 7919u);
        // Stagger initial ages so motion is immediately rich on frame 1
        Particles_[I].AgeSec = Hash01(I * 977u + 31u) * Particles_[I].Lifetime;
    }
}

void StandaloneHudParticleWorld::RespawnParticle(uint32_t Index, uint32_t SeedBase) noexcept
{
    HudParticleRecord& P = Particles_[Index];
    const float R0 = Hash01(SeedBase + 1u);
    const float R1 = Hash01(SeedBase + 2u);
    const float R2 = Hash01(SeedBase + 3u);
    const float R3 = Hash01(SeedBase + 4u);

    P.AgeSec   = 0.0f;
    P.SizeSeed = 0.25f + 0.75f * R3;

    switch (CurrentMode_)
    {
        case HudParticleDesignMode::OsStartupWake:
        {
            const float Angle  = R0 * kTwoPi;
            const float RingR  = (R1 < 0.55f) ? (0.42f + (R2 - 0.5f) * 0.10f) : (0.12f + R2 * 0.85f);
            const float ZDepth = -1.25f * (1.0f - R1) + (R2 - 0.5f) * 0.16f;
            P.PosX     = std::cos(Angle) * RingR * 1.35f;
            P.PosY     = std::sin(Angle) * RingR * 0.72f;
            P.PosZ     = ZDepth;
            P.VelX     = -std::sin(Angle) * 0.45f;
            P.VelY     =  std::cos(Angle) * 0.28f;
            P.VelZ     =  0.65f;
            P.Lifetime =  1.35f + R2 * 1.15f;
            if (R1 > 0.78f)
            {
                // Champagne gold orbital highlights
                P.ColorR = 1.00f; P.ColorG = 0.80f; P.ColorB = 0.40f;
            }
            else if (R1 > 0.35f)
            {
                // Luminous ice-cyan primary ribbon
                P.ColorR = 0.18f; P.ColorG = 0.92f; P.ColorB = 1.00f;
            }
            else
            {
                // Deep sapphire depth dust
                P.ColorR = 0.22f; P.ColorG = 0.52f; P.ColorB = 1.00f;
            }
            break;
        }
        case HudParticleDesignMode::InteractiveCluster:
        {
            if (R0 < 0.48f)
            {
                // Curved 3D tachometer arc (-135 deg to +135 deg)
                const float T     = R1;
                const float Theta = (-0.78f + T * 1.56f) * kPi;
                const float Rad   = 0.58f + (R2 - 0.5f) * 0.085f;
                P.PosX     = std::sin(Theta) * Rad * 1.48f;
                P.PosY     = std::cos(Theta) * Rad * 0.82f - 0.06f;
                P.PosZ     = (R2 - 0.5f) * 0.14f;
                P.VelX     = std::cos(Theta) * 0.16f;
                P.VelY     = -std::sin(Theta) * 0.10f;
                P.VelZ     = 0.0f;
                P.Lifetime = 1.60f + R3 * 0.90f;
                if (T > 0.78f)
                {
                    // Redline / shift-zone amber-coral glow
                    P.ColorR = 1.00f; P.ColorG = 0.36f; P.ColorB = 0.22f;
                }
                else
                {
                    P.ColorR = 0.20f; P.ColorG = 0.94f; P.ColorB = 1.00f;
                }
            }
            else
            {
                // Interactive 3D lattice / pointer-reactive field
                const float Col = (std::floor(R1 * 28.0f) / 27.0f - 0.5f) * 2.55f;
                const float Row = (std::floor(R2 * 12.0f) / 11.0f - 0.5f) * 1.18f;
                P.PosX     = Col;
                P.PosY     = Row;
                P.PosZ     = -0.18f + (R3 - 0.5f) * 0.25f;
                P.VelX     = (R3 - 0.5f) * 0.04f;
                P.VelY     = (R1 - 0.5f) * 0.04f;
                P.VelZ     = 0.0f;
                P.Lifetime = 2.10f + R3 * 0.90f;
                P.ColorR   = 0.36f; P.ColorG = 0.78f; P.ColorB = 1.00f;
            }
            break;
        }
        case HudParticleDesignMode::SportModeEngage:
        {
            const bool LeftWing = (R0 < 0.50f);
            const float Side    = LeftWing ? -1.0f : 1.0f;
            const float SpreadY = (R1 - 0.5f) * 0.85f;
            P.PosX     = Side * (0.14f + R2 * 0.35f);
            P.PosY     = SpreadY;
            P.PosZ     = (R3 - 0.5f) * 0.32f;
            P.VelX     = Side * (1.10f + R2 * 1.35f);
            P.VelY     = -SpreadY * 0.45f + (R3 - 0.5f) * 0.35f;
            P.VelZ     = 0.30f * (R1 - 0.5f);
            P.Lifetime = 0.80f + R3 * 0.55f;
            if (LeftWing)
            {
                // Cold electric cyan speed wing (BMW/Porsche sport split)
                P.ColorR = 0.12f; P.ColorG = 0.88f; P.ColorB = 1.00f;
            }
            else
            {
                // Blazing crimson-amber power wing
                P.ColorR = 1.00f; P.ColorG = (R2 > 0.45f) ? 0.28f : 0.64f; P.ColorB = 0.10f;
            }
            break;
        }
        case HudParticleDesignMode::NitroBoostSurge:
        {
            const float Theta = R0 * kTwoPi;
            const float Ring  = 0.14f + std::pow(R1, 0.70f) * 0.82f;
            P.PosX     = std::cos(Theta) * Ring * 1.55f;
            P.PosY     = std::sin(Theta) * Ring * 0.76f;
            P.PosZ     = -2.40f + R2 * 1.15f;
            P.VelX     = std::cos(Theta) * (0.45f + R3 * 0.55f);
            P.VelY     = std::sin(Theta) * (0.24f + R3 * 0.32f);
            P.VelZ     = 3.40f + R3 * 2.20f;
            P.Lifetime = 0.55f + R2 * 0.45f;
            if (R1 < 0.28f)
            {
                // White-hot / plasma-blue Mach diamond core
                P.ColorR = 0.72f; P.ColorG = 0.96f; P.ColorB = 1.00f;
            }
            else if (R2 > 0.76f)
            {
                // Nitro afterburner amber sparks
                P.ColorR = 1.00f; P.ColorG = 0.58f; P.ColorB = 0.18f;
            }
            else
            {
                // Supersonic electric cobalt-cyan streaks
                P.ColorR = 0.14f; P.ColorG = 0.76f; P.ColorB = 1.00f;
            }
            break;
        }
        case HudParticleDesignMode::GearShiftPulse:
        default:
        {
            const float Theta  = R0 * kTwoPi;
            const float Rad    = (R1 < 0.40f) ? (0.34f + (R2 - 0.5f) * 0.05f) : (0.18f + R2 * 0.75f);
            const float Speed  = 0.65f + R3 * 1.40f;
            P.PosX     = std::cos(Theta) * Rad * 1.25f;
            P.PosY     = std::sin(Theta) * Rad * 0.74f;
            P.PosZ     = (R2 - 0.5f) * 0.24f;
            P.VelX     = std::cos(Theta) * Speed * 1.25f - std::sin(Theta) * 0.55f * ShiftDirection_;
            P.VelY     = std::sin(Theta) * Speed * 0.72f + std::cos(Theta) * 0.35f * ShiftDirection_;
            P.VelZ     = (R3 - 0.5f) * 0.35f;
            P.Lifetime = 0.65f + R2 * 0.45f;
            if (ShiftDirection_ >= 0.0f)
            {
                // Crisp upshift amber-gold + cyan core flare
                if (R1 < 0.45f) { P.ColorR = 1.00f; P.ColorG = 0.74f; P.ColorB = 0.18f; }
                else            { P.ColorR = 0.28f; P.ColorG = 0.94f; P.ColorB = 1.00f; }
            }
            else
            {
                // Downshift rev-match electric violet + ice-cyan
                if (R1 < 0.45f) { P.ColorR = 0.70f; P.ColorG = 0.38f; P.ColorB = 1.00f; }
                else            { P.ColorR = 0.22f; P.ColorG = 0.94f; P.ColorB = 1.00f; }
            }
            break;
        }
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                           SIMULATION STEP (<0.25 MS)
//------------------------------------------------------------------------------------------------------------------------

void StandaloneHudParticleWorld::StepSimulation(float DeltaSeconds, const HudInteractiveInput& Input) noexcept
{
    if (!Initialized_)
    {
        Initialize(kDefaultWidthPx, kDefaultHeightPx);
    }

    const auto SimStart = std::chrono::steady_clock::now();
    const float Dt      = ClampF(DeltaSeconds, 1.0e-4f, 0.05f);

    if (Input.ActiveMode != CurrentMode_)
    {
        ResetMode(Input.ActiveMode);
    }
    if (Input.TriggerShiftPulse)
    {
        ShiftDirection_ = Input.TriggerShiftUpshift ? 1.0f : -1.0f;
        PulseSeconds_   = 0.65f;
        if (CurrentMode_ == HudParticleDesignMode::GearShiftPulse)
        {
            SeedParticlesForMode(CurrentMode_);
        }
    }
    if (Input.PointerClicked)
    {
        PulseSeconds_ = 0.55f;
    }

    LastInput_           = Input;
    ClockSeconds_       += Dt;
    ModeElapsedSeconds_ += Dt;
    PulseSeconds_        = std::max(0.0f, PulseSeconds_ - Dt);

    PointerWorldX_ = (Input.PointerU - 0.5f) * 2.40f;
    PointerWorldY_ = (0.5f - Input.PointerV) * 1.15f;

    const float SpeedBoost = 0.65f + Input.SpeedNormalized * 0.95f;
    const float RpmBoost   = 0.60f + Input.RpmNormalized * 1.10f;
    const float PulseAmp   = (PulseSeconds_ > 0.0f) ? (PulseSeconds_ / 0.65f) : 0.0f;

    for (uint32_t I = 0u; I < ActiveCount_; ++I)
    {
        HudParticleRecord& P = Particles_[I];
        P.AgeSec += Dt;
        if (P.AgeSec >= P.Lifetime || P.PosZ > 1.15f)
        {
            const uint32_t Seed = I * 977u + static_cast<uint32_t>(ClockSeconds_ * 600.0f) * 31u + 7u;
            RespawnParticle(I, Seed);
            continue;
        }

        // Mode-specific 3D analytical force fields
        switch (CurrentMode_)
        {
            case HudParticleDesignMode::OsStartupWake:
            {
                const float WakeT  = ClampF(ModeElapsedSeconds_ * 0.75f, 0.0f, 1.0f);
                const float Angle  = std::atan2(P.PosY / 0.72f, P.PosX / 1.35f);
                const float Target = (I % 3u == 0u) ? 0.24f : 0.56f;
                const float R      = std::hypot(P.PosX / 1.35f, P.PosY / 0.72f);
                const float RadialF = (Target - R) * (1.8f + WakeT * 3.5f);
                const float Spin    = (I % 2u == 0u ? 1.0f : -1.0f) * (1.35f + (1.0f - WakeT) * 1.8f);
                P.VelX += (std::cos(Angle) * RadialF * 1.35f - std::sin(Angle) * Spin * 0.65f - P.VelX * 2.2f) * Dt;
                P.VelY += (std::sin(Angle) * RadialF * 0.72f + std::cos(Angle) * Spin * 0.42f - P.VelY * 2.2f) * Dt;
                P.VelZ += (-P.PosZ * 2.8f - P.VelZ * 2.6f) * Dt;
                break;
            }
            case HudParticleDesignMode::InteractiveCluster:
            {
                // Subtle orbital drift + spring tether to clean cluster form
                const float CurlX = std::sin(P.PosY * 3.6f + ClockSeconds_ * 2.2f) * 0.14f * RpmBoost;
                const float CurlY = std::cos(P.PosX * 3.1f - ClockSeconds_ * 1.8f) * 0.10f * RpmBoost;
                P.VelX += (CurlX - P.VelX * 2.8f) * Dt;
                P.VelY += (CurlY - P.VelY * 2.8f) * Dt;
                P.VelZ += (-P.PosZ * 1.8f - P.VelZ * 2.5f) * Dt;
                break;
            }
            case HudParticleDesignMode::SportModeEngage:
            {
                const float Side  = (P.PosX >= 0.0f) ? 1.0f : -1.0f;
                const float CurlY = std::sin(P.PosX * 4.5f - ClockSeconds_ * 6.0f * Side) * 0.95f * RpmBoost;
                P.VelX += (Side * 2.4f * SpeedBoost - P.VelX * 1.2f) * Dt;
                P.VelY += (CurlY - P.PosY * 0.9f - P.VelY * 1.8f) * Dt;
                P.VelZ += (std::cos(P.PosX * 3.0f + ClockSeconds_ * 4.0f) * 0.45f - P.VelZ * 1.5f) * Dt;
                break;
            }
            case HudParticleDesignMode::NitroBoostSurge:
            {
                const float NitroGain = 0.80f + Input.NitroCharge01 * 1.35f + PulseAmp * 1.2f;
                const float Theta     = std::atan2(P.PosY / 0.76f, P.PosX / 1.55f);
                const float Twist     = 0.85f * std::sin(P.PosZ * 3.2f - ClockSeconds_ * 8.0f);
                P.VelX += (std::cos(Theta) * 0.90f * NitroGain - std::sin(Theta) * Twist - P.VelX * 0.6f) * Dt;
                P.VelY += (std::sin(Theta) * 0.50f * NitroGain + std::cos(Theta) * Twist * 0.5f - P.VelY * 0.6f) * Dt;
                P.VelZ += (3.8f * NitroGain) * Dt;
                break;
            }
            case HudParticleDesignMode::GearShiftPulse:
            default:
            {
                const float Theta = std::atan2(P.PosY / 0.74f, P.PosX / 1.25f);
                const float Burst = 1.0f + PulseAmp * 3.6f;
                P.VelX += (-std::sin(Theta) * ShiftDirection_ * 1.4f * Burst - P.VelX * 2.1f) * Dt;
                P.VelY += ( std::cos(Theta) * ShiftDirection_ * 0.9f * Burst - P.VelY * 2.1f) * Dt;
                P.VelZ += (-P.PosZ * 2.2f - P.VelZ * 2.4f) * Dt;
                break;
            }
        }

        // Interactive 3D ray-cursor force field (active across ALL designs when hovering/clicking the 3D display!)
        if (Input.PointerActive)
        {
            const float Dx    = P.PosX - PointerWorldX_;
            const float Dy    = P.PosY - PointerWorldY_;
            const float Dist2 = Dx * Dx + Dy * Dy;
            const float Rad   = 0.52f;
            if (Dist2 < Rad * Rad && Dist2 > 1.0e-6f)
            {
                const float Dist     = std::sqrt(Dist2);
                const float Falloff  = (1.0f - Dist / Rad);
                const float PushGain = (2.6f + PulseAmp * 7.5f) * Falloff;
                const float InvD     = 1.0f / Dist;
                // Radial repel + subtle vortex swirl around pointer
                P.VelX += ((Dx * InvD) * PushGain - (Dy * InvD) * PushGain * 0.55f) * Dt;
                P.VelY += ((Dy * InvD) * PushGain + (Dx * InvD) * PushGain * 0.55f) * Dt;
                P.VelZ += 1.4f * Falloff * Dt;
            }
        }

        P.PosX += P.VelX * Dt;
        P.PosY += P.VelY * Dt;
        P.PosZ += P.VelZ * Dt;
    }

    const auto SimEnd = std::chrono::steady_clock::now();
    Telemetry_.ActiveParticles  = ActiveCount_;
    Telemetry_.LastSimulateMs   = static_cast<float>(std::chrono::duration<double, std::milli>(SimEnd - SimStart).count());
    Telemetry_.ModeTransition01 = ClampF(ModeElapsedSeconds_ * 1.25f, 0.0f, 1.0f);
    Telemetry_.ActivePulse01    = PulseAmp;
}

//------------------------------------------------------------------------------------------------------------------------
//                                     FAST BOUNDED SPLAT RASTERIZER (<0.40 MS)
//------------------------------------------------------------------------------------------------------------------------

void StandaloneHudParticleWorld::SplatAdditivePixel(
    int32_t X, int32_t Y, float R, float G, float B, float A, bool TransparentBg) noexcept
{
    if (X < 0 || Y < 0 || X >= static_cast<int32_t>(WidthPx_) || Y >= static_cast<int32_t>(HeightPx_))
    {
        return;
    }
    const std::size_t Idx = (static_cast<std::size_t>(Y) * WidthPx_ + static_cast<std::size_t>(X)) * 3u;
    AccumRgb_[Idx + 0u] += R * A;
    AccumRgb_[Idx + 1u] += G * A;
    AccumRgb_[Idx + 2u] += B * A;
    (void)TransparentBg;
}

void StandaloneHudParticleWorld::DrawSoftParticleStreak(
    float X0, float Y0, float X1, float Y1,
    float RadiusPx, float R, float G, float B, float Alpha, bool TransparentBg) noexcept
{
    const float Dx      = X1 - X0;
    const float Dy      = Y1 - Y0;
    const float SegLen  = std::hypot(Dx, Dy);
    const int32_t Steps = std::clamp(static_cast<int32_t>(std::ceil(SegLen * 0.65f)) + 1, 1, 8);
    const float Rad     = ClampF(RadiusPx, 1.3f, 4.2f);
    const int32_t IRad  = static_cast<int32_t>(std::ceil(Rad));
    const float InvRad2 = 1.0f / (Rad * Rad);
    const float StepA   = Alpha / static_cast<float>(Steps);

    for (int32_t S = 0; S < Steps; ++S)
    {
        const float T  = (Steps > 1) ? (static_cast<float>(S) / static_cast<float>(Steps - 1)) : 0.0f;
        const float Cx = X0 + Dx * T;
        const float Cy = Y0 + Dy * T;
        const int32_t Ix0 = std::max(0, static_cast<int32_t>(std::floor(Cx)) - IRad);
        const int32_t Iy0 = std::max(0, static_cast<int32_t>(std::floor(Cy)) - IRad);
        const int32_t Ix1 = std::min(static_cast<int32_t>(WidthPx_) - 1, static_cast<int32_t>(std::ceil(Cx)) + IRad);
        const int32_t Iy1 = std::min(static_cast<int32_t>(HeightPx_) - 1, static_cast<int32_t>(std::ceil(Cy)) + IRad);

        for (int32_t Y = Iy0; Y <= Iy1; ++Y)
        {
            const float Oy = static_cast<float>(Y) + 0.5f - Cy;
            for (int32_t X = Ix0; X <= Ix1; ++X)
            {
                const float Ox = static_cast<float>(X) + 0.5f - Cx;
                const float D2 = (Ox * Ox + Oy * Oy) * InvRad2;
                if (D2 < 1.0f)
                {
                    const float K = 1.0f - D2;
                    SplatAdditivePixel(X, Y, R, G, B, StepA * (K * K * (0.45f + 0.55f * K)), TransparentBg);
                }
            }
        }
    }
}

void StandaloneHudParticleWorld::DrawChipOverlay(bool TransparentBg) noexcept
{
    const float W = static_cast<float>(WidthPx_);
    const float H = static_cast<float>(HeightPx_);

    auto drawHudText = [&](int32_t X0, int32_t Y0, int32_t Scale, const char* Str, float R, float G, float B, float Alpha)
    {
        int32_t Cx = X0;
        for (const char* P = Str; *P != '\0'; ++P)
        {
            for (const auto& Gl : kHudGlyphs)
            {
                if (Gl.Ch == *P)
                {
                    for (int32_t Row = 0; Row < 7; ++Row)
                    {
                        for (int32_t Col = 0; Col < 5; ++Col)
                        {
                            if ((Gl.Rows[Row] & (1u << (4u - static_cast<uint32_t>(Col)))) != 0u)
                            {
                                for (int32_t Sy = 0; Sy < Scale; ++Sy)
                                {
                                    for (int32_t Sx = 0; Sx < Scale; ++Sx)
                                    {
                                        SplatAdditivePixel(Cx + Col * Scale + Sx, Y0 + Row * Scale + Sy, R, G, B, Alpha, TransparentBg);
                                    }
                                }
                            }
                        }
                    }
                    break;
                }
            }
            Cx += 6 * Scale;
        }
    };

    constexpr std::array<const char*, 6u> kChipLabels {{
        "WAKE", "CLUST", "SPORT", "NITRO", "SHIFT", "PULSE"
    }};

    for (std::size_t C = 0u; C < kHudChipLayout.size(); ++C)
    {
        const auto& Chip      = kHudChipLayout[C];
        const bool  IsActive  = (static_cast<uint32_t>(CurrentMode_) == C);
        const bool  IsHovered = (HoveredZone_ == Chip.Id);
        const float Gain      = IsActive ? 0.95f : (IsHovered ? 0.68f : 0.30f);

        float Cr = 0.20f, Cg = 0.86f, Cb = 1.00f;
        if (Chip.Id == HudButtonZoneId::ModeSport)     { Cr = 1.00f; Cg = 0.38f; Cb = 0.16f; }
        if (Chip.Id == HudButtonZoneId::ModeNitro)     { Cr = 0.28f; Cg = 0.94f; Cb = 1.00f; }
        if (Chip.Id == HudButtonZoneId::ModeGearShift) { Cr = 1.00f; Cg = 0.76f; Cb = 0.22f; }
        if (Chip.Id == HudButtonZoneId::TriggerPulse)  { Cr = 0.72f; Cg = 0.45f; Cb = 1.00f; }

        const int32_t X0 = std::clamp(static_cast<int32_t>(Chip.U0 * W), 1, static_cast<int32_t>(WidthPx_) - 2);
        const int32_t X1 = std::clamp(static_cast<int32_t>(Chip.U1 * W), 1, static_cast<int32_t>(WidthPx_) - 2);
        const int32_t Y0 = std::clamp(static_cast<int32_t>(Chip.V0 * H), 1, static_cast<int32_t>(HeightPx_) - 2);
        const int32_t Y1 = std::clamp(static_cast<int32_t>(Chip.V1 * H), 1, static_cast<int32_t>(HeightPx_) - 2);

        for (int32_t X = X0; X <= X1; ++X)
        {
            SplatAdditivePixel(X, Y0, Cr, Cg, Cb, Gain, TransparentBg);
            SplatAdditivePixel(X, Y1, Cr, Cg, Cb, Gain, TransparentBg);
        }
        for (int32_t Y = Y0; Y <= Y1; ++Y)
        {
            SplatAdditivePixel(X0, Y, Cr, Cg, Cb, Gain, TransparentBg);
            SplatAdditivePixel(X1, Y, Cr, Cg, Cb, Gain, TransparentBg);
        }
        if (IsActive || IsHovered)
        {
            const float FillGain = IsActive ? 0.14f : 0.08f;
            for (int32_t Y = Y0 + 1; Y < Y1; ++Y)
            {
                for (int32_t X = X0 + 1; X < X1; ++X)
                {
                    SplatAdditivePixel(X, Y, Cr, Cg, Cb, FillGain, TransparentBg);
                }
            }
        }

        const int32_t TextY = (Y0 + Y1) / 2 - 3;
        const int32_t TextX = X0 + std::max(4, ((X1 - X0) - 30) / 2);
        drawHudText(TextX, TextY, 1, kChipLabels[C], Cr, Cg, Cb, IsActive ? 0.98f : 0.55f);
    }

    // Mode telemetry headline + compact live digital readout
    const char* Header = "FRONTIER OS // WAKE";
    float Hr = 0.30f, Hg = 0.90f, Hb = 1.00f;
    if (CurrentMode_ == HudParticleDesignMode::InteractiveCluster) { Header = "HUD CLUSTER // LIVE"; }
    if (CurrentMode_ == HudParticleDesignMode::SportModeEngage)    { Header = "SPORT+ // TORQUE"; Hr = 1.00f; Hg = 0.48f; Hb = 0.22f; }
    if (CurrentMode_ == HudParticleDesignMode::NitroBoostSurge)    { Header = "NITRO N2O // SURGE"; Hr = 0.38f; Hg = 0.96f; Hb = 1.00f; }
    if (CurrentMode_ == HudParticleDesignMode::GearShiftPulse)     { Header = "SEQUENTIAL // SHIFT"; Hr = 1.00f; Hg = 0.80f; Hb = 0.26f; }
    drawHudText(16, 12, 1, Header, Hr, Hg, Hb, 0.85f);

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
    drawHudText(static_cast<int32_t>(WidthPx_) - 72, 12, 1, SpeedBuf, 0.80f, 0.96f, 1.00f, 0.85f);

    // Subtle pointer reticle in 3D display space when interactive cursor hovers
    if (LastInput_.PointerActive)
    {
        const float Px = LastInput_.PointerU * W;
        const float Py = LastInput_.PointerV * H;
        const float Pulse = 1.0f + Telemetry_.ActivePulse01 * 1.4f;
        const float RingR = 8.0f * Pulse;
        for (int32_t K = 0; K < 24; ++K)
        {
            const float Ang = (static_cast<float>(K) / 24.0f) * kTwoPi;
            SplatAdditivePixel(
                static_cast<int32_t>(Px + std::cos(Ang) * RingR),
                static_cast<int32_t>(Py + std::sin(Ang) * RingR),
                0.70f, 0.98f, 1.00f, 0.92f, TransparentBg);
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
    const float CamDist  = 2.05f;
    const float FovScale = HalfW * 1.02f;
    const float ParX     = LastInput_.HeadParallaxX * 0.14f;
    const float ParY     = LastInput_.HeadParallaxY * 0.08f;

    // 1. Project isolated 3D world particles onto the 3D display plane with perspective depth & velocity streaks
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
        const float Env   = std::sin(LifeT * kPi);
        if (Env <= 0.01f)
        {
            continue;
        }

        const float Sx = HalfW + (P.PosX - ParX) * FovScale * InvD;
        const float Sy = HalfH - (P.PosY - ParY) * FovScale * InvD - 6.0f;

        // Project short motion-blur trail from velocity in 3D world
        const float TrailDt = (CurrentMode_ == HudParticleDesignMode::NitroBoostSurge) ? 0.048f : 0.032f;
        const float PrevZ   = std::max(0.18f, CamDist - (P.PosZ - P.VelZ * TrailDt));
        const float InvPrev = 1.0f / PrevZ;
        const float Px0     = HalfW + ((P.PosX - P.VelX * TrailDt) - ParX) * FovScale * InvPrev;
        const float Py0     = HalfH - ((P.PosY - P.VelY * TrailDt) - ParY) * FovScale * InvPrev - 6.0f;

        const float Radius  = (1.45f + 2.15f * P.SizeSeed) * ClampF(CamDist * InvD, 0.60f, 1.55f);
        const float Alpha   = Env * (0.50f + 0.65f * P.SizeSeed) * (0.90f + 0.50f * Telemetry_.ActivePulse01);

        DrawSoftParticleStreak(Px0, Py0, Sx, Sy, Radius, P.ColorR, P.ColorG, P.ColorB, Alpha, TransparentVoidBackground);
    }

    // 2. Subtle mode-specific horizon optical ticks / shock-ring accents in 3D display space (zero heavy geometry)
    if (CurrentMode_ == HudParticleDesignMode::InteractiveCluster || CurrentMode_ == HudParticleDesignMode::OsStartupWake)
    {
        const float RingPulse = (CurrentMode_ == HudParticleDesignMode::OsStartupWake)
            ? ClampF(ModeElapsedSeconds_ * 0.75f, 0.1f, 1.0f)
            : 1.0f;
        for (int32_t K = 0; K < 72; ++K)
        {
            const float Ang = (-0.78f + (static_cast<float>(K) / 71.0f) * 1.56f) * kPi;
            const float Rad = (0.58f + 0.02f * std::sin(ClockSeconds_ * 2.5f + static_cast<float>(K) * 0.2f)) * RingPulse;
            const float X3  = std::sin(Ang) * Rad * 1.48f;
            const float Y3  = std::cos(Ang) * Rad * 0.82f - 0.06f;
            const float Sx  = HalfW + (X3 - ParX) * (FovScale / CamDist);
            const float Sy  = HalfH - (Y3 - ParY) * (FovScale / CamDist);
            const float ActiveSeg = (static_cast<float>(K) / 71.0f <= LastInput_.RpmNormalized) ? 0.52f : 0.14f;
            SplatAdditivePixel(static_cast<int32_t>(Sx), static_cast<int32_t>(Sy), 0.25f, 0.92f, 1.00f, ActiveSeg, TransparentVoidBackground);
        }
    }

    if (DrawInteractiveChips)
    {
        DrawChipOverlay(TransparentVoidBackground);
    }

    // 3. Single linear-HDR -> sRGB RGBA8 pass
    const std::size_t PixelCount = static_cast<std::size_t>(WidthPx_) * static_cast<std::size_t>(HeightPx_);
    for (std::size_t P = 0u; P < PixelCount; ++P)
    {
        const float R = AccumRgb_[P * 3u + 0u];
        const float G = AccumRgb_[P * 3u + 1u];
        const float B = AccumRgb_[P * 3u + 2u];
        const float MaxC = std::max({ R, G, B });

        if (TransparentVoidBackground)
        {
            const uint8_t A = static_cast<uint8_t>(ClampF((MaxC / (1.0f + MaxC * 0.45f)) * 255.0f + 0.5f, 0.0f, 255.0f));
            FrameRgba8_[P * 4u + 0u] = ToSrgbByte(R);
            FrameRgba8_[P * 4u + 1u] = ToSrgbByte(G);
            FrameRgba8_[P * 4u + 2u] = ToSrgbByte(B);
            FrameRgba8_[P * 4u + 3u] = A;
        }
        else
        {
            // Deep automotive OLED / cockpit void tint (#04070E)
            FrameRgba8_[P * 4u + 0u] = ToSrgbByte(0.0020f + R);
            FrameRgba8_[P * 4u + 1u] = ToSrgbByte(0.0040f + G);
            FrameRgba8_[P * 4u + 2u] = ToSrgbByte(0.0110f + B);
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

    // 1. Dark minimal studio backdrop + subtle perspective horizon floor grid (isolated 3D display stage, no GI)
    const float Yaw   = DisplayYawDeg * (kPi / 180.0f);
    const float Pitch = DisplayPitchDeg * (kPi / 180.0f);
    const float Cy    = std::cos(Yaw), Sy = std::sin(Yaw);
    const float Cp    = std::cos(Pitch), Sp = std::sin(Pitch);

    // Build tilted 3D display basis (centered at (0, 0, 0), camera at (0, 0.04, -1.35))
    const HudVec3 Right { Cy, 0.0f, Sy };
    const HudVec3 Up    { Sy * Sp, Cp, -Cy * Sp };
    const HudVec3 Norm  = Normalize(Cross(Right, Up));

    const float HalfDispW = 0.62f;
    const float HalfDispH = HalfDispW * (static_cast<float>(HeightPx_) / static_cast<float>(WidthPx_));
    const HudVec3 DispOrigin {
        -Right.X * HalfDispW - Up.X * HalfDispH,
        -Right.Y * HalfDispW - Up.Y * HalfDispH,
        -Right.Z * HalfDispW - Up.Z * HalfDispH
    };
    const HudVec3 CamOrigin { 0.0f, 0.03f, -1.28f };
    const float Aspect      = static_cast<float>(OutWidthPx) / static_cast<float>(OutHeightPx);
    const float TanHalfFov  = 0.48f;

    for (uint32_t Py = 0u; Py < OutHeightPx; ++Py)
    {
        const float NdcY = 1.0f - (2.0f * (static_cast<float>(Py) + 0.5f) / static_cast<float>(OutHeightPx));
        for (uint32_t Px = 0u; Px < OutWidthPx; ++Px)
        {
            const float NdcX = (2.0f * (static_cast<float>(Px) + 0.5f) / static_cast<float>(OutWidthPx)) - 1.0f;
            const HudVec3 RayDir = Normalize({ NdcX * Aspect * TanHalfFov, NdcY * TanHalfFov, 1.0f });

            // Subtle dark studio gradient + distant floor grid lines for 3D spatial grounding
            float R = 0.015f;
            float G = 0.020f;
            float B = 0.036f;
            if (RayDir.Y < -0.02f)
            {
                const float TFloor = (-0.36f - CamOrigin.Y) / RayDir.Y;
                if (TFloor > 0.0f && TFloor < 12.0f)
                {
                    const float Fx   = CamOrigin.X + RayDir.X * TFloor;
                    const float Fz   = CamOrigin.Z + RayDir.Z * TFloor;
                    const float Gx   = std::fabs(std::fmod(std::fabs(Fx) * 4.0f, 1.0f) - 0.5f);
                    const float Gz   = std::fabs(std::fmod(std::fabs(Fz) * 4.0f, 1.0f) - 0.5f);
                    const float Grid = (Gx > 0.47f || Gz > 0.47f) ? (0.045f * std::exp(-TFloor * 0.35f)) : 0.0f;
                    R += Grid * 0.4f;
                    G += Grid * 0.85f;
                    B += Grid * 1.15f;
                }
            }

            // Intersect ray with 3D tilted display plane (including subtle bezel border)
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

                    if (U >= -0.015f && U <= 1.015f && V >= -0.025f && V <= 1.025f)
                    {
                        if (U < 0.0f || U > 1.0f || V < 0.0f || V > 1.0f)
                        {
                            // Sleek anodized 3D display rim with faint cyan edge sheen
                            R = 0.07f; G = 0.16f; B = 0.24f;
                        }
                        else
                        {
                            // Bilinear sample from the standalone offscreen HUD particle buffer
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

                            // Subtle optical windshield glass reflection sweep
                            const float GlassSheen = std::max(0.0f, 1.0f - std::fabs((U * 0.7f + V * 0.5f) - 0.55f) * 5.0f) * 0.055f;
                            R = ClampF(0.02f + sampleCh(0u) + GlassSheen * 0.5f, 0.0f, 1.0f);
                            G = ClampF(0.03f + sampleCh(1u) + GlassSheen * 0.8f, 0.0f, 1.0f);
                            B = ClampF(0.06f + sampleCh(2u) + GlassSheen * 1.0f, 0.0f, 1.0f);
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
        static_cast<uint32_t>(ClampF(ModeElapsedSeconds_ * 0.75f, 0.0f, 1.0f) * 65535.0f)
    };
    return Ubo;
}

} // namespace Frontier::SimulationSpace::HudParticles
