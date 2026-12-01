/*============================================================================================================================================
                                                    STANDALONEHUDPARTICLEWORLD.H
============================================================================================================================================*/
// 🧩 Standalone interactive 3D HUD particle world & 3D display surface renderer (zero GI, zero VehicleCockpit coupling, sub-ms budget)

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include <array>
#include <cstdint>
#include <span>
#include <string_view>
#include <vector>

namespace Frontier::SimulationSpace::HudParticles
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class HudParticleDesignMode : uint8_t
{
    OsStartupWake      = 0u, // [-] - Nebula Curl Vortex & Bokeh Depth-of-Field Cloud (Design 1: warm amber core + ice-blue curl sheets)
    InteractiveCluster = 1u, // [-] - Interactive Curl-Noise Vortex & Bokeh Cloud with live pointer swirl & focus probe
    SportModeEngage    = 2u, // [-] - Prismatic Diagonal Beam Shockwave & Jagged Electric Discharge Crest (Design 2)
    NitroBoostSurge    = 3u, // [-] - 3D Object-Wrapped Bow Shock + Prismatic Bokeh-Tipped Streamlines
    GearShiftPulse     = 4u, // [-] - Shockwave-Pulsing Radial Fiber-Optic Splines & Bokeh Portal
    BokehSplineWave    = 5u, // [-] - Continuously Growing 3D Fiber-Optic Wave Splines & Luminous Bokeh Tips
    Count
};

enum class HudButtonZoneId : uint8_t
{
    None               = 0u,
    ModeStartup        = 1u,
    ModeCluster        = 2u,
    ModeSport          = 3u,
    ModeNitro          = 4u,
    ModeGearShift      = 5u,
    ModeBokehSpline    = 6u,
    TriggerPulse       = 7u,
    Count
};

//------------------------------------------------------------------------------------------------------------------------
//                                                    3D WORLD & DISPLAY SPECS
//------------------------------------------------------------------------------------------------------------------------

struct HudVec3
{
    float X = 0.0f;
    float Y = 0.0f;
    float Z = 0.0f;
};

// Standalone 3D display plane descriptor (dashboard cluster or optical windshield projection surface)
struct HudDisplaySurface3D
{
    HudVec3  OriginWorld     { 0.0f, 0.0f, 0.0f };  // [m]   - Bottom-left anchor of the 3D display in host coordinates
    HudVec3  RightAxisWorld  { 1.0f, 0.0f, 0.0f };  // [dir] - Unit right vector across display width
    HudVec3  UpAxisWorld     { 0.0f, 0.0f, 1.0f };  // [dir] - Unit up vector across display height (+Z Up RHR)
    float    WidthMeters     = 0.56f;               // [m]   - Physical 3D display width
    float    HeightMeters    = 0.24f;               // [m]   - Physical 3D display height
    float    CurvatureMeters = 1.40f;               // [m]   - Subtle cylindrical cluster wrap (0 = flat windshield HUD)
    uint32_t WidthPx         = 640u;                // [px]  - Offscreen display surface width
    uint32_t HeightPx        = 280u;                // [px]  - Offscreen display surface height
};

struct HudDisplayRayHit
{
    bool            Hit            = false;
    float           DistanceMeters = 0.0f;
    float           U              = 0.5f; // [0..1] horizontal display coordinate
    float           V              = 0.5f; // [0..1] vertical display coordinate (0=top, 1=bottom)
    HudVec3         WorldPoint     {};
    HudButtonZoneId HoveredZone    = HudButtonZoneId::None;
};

struct HudInteractiveInput
{
    HudParticleDesignMode ActiveMode          = HudParticleDesignMode::InteractiveCluster;
    bool                  PointerActive       = false;
    float                 PointerU            = 0.5f;  // [0..1] normalized horizontal cursor on 3D display
    float                 PointerV            = 0.5f;  // [0..1] normalized vertical cursor on 3D display
    bool                  PointerClicked      = false; // [-]    - Rising-edge click/tap firing ripple or mode chip switch
    float                 SpeedNormalized     = 0.42f; // [0..1] - Normalized speed for reactive arc/streamlines
    float                 RpmNormalized       = 0.58f; // [0..1] - Normalized RPM for cluster/sport energy
    float                 NitroCharge01       = 0.85f; // [0..1] - Nitro reservoir / boost pressure
    int32_t               GearNumber          = 3;     // [-1..7]- Current gear (-1=R, 0=N, 1..7=Forward)
    bool                  TriggerShiftUpshift = false; // [-]    - Pulse an upshift (true) or downshift transient
    bool                  TriggerShiftPulse   = false; // [-]    - Rising-edge trigger for GearShiftPulse
    float                 HeadParallaxX       = 0.0f;  // [-1..1]- Subtle eye-box parallax shift for 3D depth on windshield/cluster
    float                 HeadParallaxY       = 0.0f;  // [-1..1]
};

// GPU-aligned 48-byte particle record matching Engine/Shaders/HudParticles/HudParticleDisplayCompute.slang
struct alignas(16) HudParticleRecord
{
    float PosX       = 0.0f;
    float PosY       = 0.0f;
    float PosZ       = 0.0f;
    float AgeSec     = 0.0f;

    float VelX       = 0.0f;
    float VelY       = 0.0f;
    float VelZ       = 0.0f;
    float Lifetime   = 1.0f;

    float ColorR     = 0.2f;
    float ColorG     = 0.85f;
    float ColorB     = 1.0f;
    float SizeSeed   = 0.5f; // encoded size, bokeh/streak role & deterministic phase
};

// GPU-aligned 128-byte uniform block matching HudParticleDisplayCompute.slang
struct alignas(16) HudDisplayUniformBlock
{
    std::array<float, 4>    TimeModeRes   {}; // x=time, y=dt, z=modeOrdinal, w=particleCount
    std::array<float, 4>    PointerState  {}; // x=pointerU, y=pointerV, z=pointerActive, w=pulseTimer
    std::array<float, 4>    TelemetryNorm {}; // x=speed01, y=rpm01, z=nitro01, w=gearNorm
    std::array<float, 4>    ParallaxCam   {}; // x=parallaxX, y=parallaxY, z=aspect, w=bloomGain
    std::array<uint32_t, 4> SurfaceDims   {}; // x=widthPx, y=heightPx, z=shiftDir (+1/-1), w=wakeProgressQ16
};

struct HudPerformanceTelemetry
{
    uint32_t ActiveParticles    = 0u;
    float    LastSimulateMs     = 0.0f;
    float    LastRasterizeMs    = 0.0f;
    float    LastTotalFrameMs   = 0.0f;
    float    EstimatedFps       = 0.0f;
    float    ModeTransition01   = 1.0f;
    float    ActivePulse01      = 0.0f;
};

//------------------------------------------------------------------------------------------------------------------------
//                                          STANDALONE 3D HUD PARTICLE WORLD
//------------------------------------------------------------------------------------------------------------------------

class StandaloneHudParticleWorld
{
public:
    static constexpr uint32_t kMaxHudParticles = 10240u;
    static constexpr uint32_t kDefaultWidthPx  = 640u;
    static constexpr uint32_t kDefaultHeightPx = 280u;
    static constexpr uint32_t kCurlGridX       = 16u;
    static constexpr uint32_t kCurlGridY       = 12u;
    static constexpr uint32_t kCurlGridZ       = 12u;

    StandaloneHudParticleWorld() noexcept;

    void Initialize(uint32_t WidthPx = kDefaultWidthPx, uint32_t HeightPx = kDefaultHeightPx);
    void ResetMode(HudParticleDesignMode Mode) noexcept;

    // Pure analytical 3D ray-plane intersection against a 3D dashboard or windshield surface
    [[nodiscard]] static HudDisplayRayHit EvaluateDisplayRayHit(
        const HudDisplaySurface3D& Surface,
        HudVec3                    RayOriginWorld,
        HudVec3                    RayDirectionWorld) noexcept;

    // Interactive click handler on a hit zone (switches modes or triggers kinetic burst)
    [[nodiscard]] bool HandleDisplayHit(
        const HudDisplayRayHit& Hit,
        bool                    Clicked,
        HudInteractiveInput&    InOutInput) noexcept;

    // Advance isolated 3D particle world physics using Frontier's divergence-free CurlNoise lattice
    void StepSimulation(float DeltaSeconds, const HudInteractiveInput& Input) noexcept;

    // Rasterize isolated 3D particles with true DOF Bokeh optics & prismatic shockwave streaks + separable bloom
    void RenderToDisplayBuffer(bool TransparentVoidBackground = true, bool DrawInteractiveChips = true) noexcept;

    // Render a standalone 3D-tilted perspective display showcase (own 3D virtual stage, zero GI) for exhibits/previews
    void RenderStandalone3dDisplayStage(
        std::vector<uint8_t>& OutRgba8,
        uint32_t              OutWidthPx,
        uint32_t              OutHeightPx,
        float                 DisplayYawDeg   = -14.0f,
        float                 DisplayPitchDeg = 7.0f) const noexcept;

    [[nodiscard]] std::span<const uint8_t>          InspectDisplayRgba8() const noexcept { return FrameRgba8_; }
    [[nodiscard]] std::span<const HudParticleRecord> InspectParticles() const noexcept
    {
        return std::span<const HudParticleRecord>(Particles_.data(), ActiveCount_);
    }
    [[nodiscard]] HudDisplayUniformBlock            BuildUniformBlock() const noexcept;
    [[nodiscard]] const HudPerformanceTelemetry&    QueryTelemetry() const noexcept { return Telemetry_; }
    [[nodiscard]] HudParticleDesignMode             QueryActiveMode() const noexcept { return CurrentMode_; }
    [[nodiscard]] uint32_t                          QueryWidthPx() const noexcept { return WidthPx_; }
    [[nodiscard]] uint32_t                          QueryHeightPx() const noexcept { return HeightPx_; }
    void                                            SetBokehSplinePreset(uint32_t Preset) noexcept { BokehSplinePreset_ = Preset % 5u; }
    [[nodiscard]] uint32_t                          QueryBokehSplinePreset() const noexcept { return BokehSplinePreset_; }

    [[nodiscard]] static const char* ModeDisplayLabel(HudParticleDesignMode Mode) noexcept;

private:
    void BuildCurlLattice() noexcept;
    [[nodiscard]] HudVec3 SampleCurlLattice(float X, float Y, float Z) const noexcept;
    void SeedParticlesForMode(HudParticleDesignMode Mode) noexcept;
    void RespawnParticle(uint32_t Index, uint32_t SeedBase) noexcept;
    void SplatSubpixel(float X, float Y, float R, float G, float B, float A) noexcept;
    void SplatBokehDisc(float Cx, float Cy, float RadiusPx, float R, float G, float B, float Alpha, bool RingProfile) noexcept;
    void DrawAaLine(float X0, float Y0, float X1, float Y1, float R, float G, float B, float AlphaHead, float AlphaTail) noexcept;
    void DrawThinFiberLine(float X0, float Y0, float X1, float Y1, float R, float G, float B, float AlphaHead, float AlphaTail, float HalfWidthPx = 0.0f) noexcept;
    void DrawPrismaticShockwaveCrest(bool DoubleWave) noexcept;
    void DrawBokehSplinesAndStreamlines(uint32_t Variant) noexcept;
    void DrawMinimalInteractiveStrip() noexcept;
    void ApplySeparableBloom(float BloomGain) noexcept;

    std::array<HudParticleRecord, kMaxHudParticles>              Particles_ {};
    std::array<HudVec3, kCurlGridX * kCurlGridY * kCurlGridZ>    CurlGrid_  {};
    std::vector<uint8_t>                                         FrameRgba8_ {};
    std::vector<float>                                           AccumRgb_   {};
    std::vector<float>                                           BloomA_     {};
    std::vector<float>                                           BloomB_     {};

    uint32_t              WidthPx_            = kDefaultWidthPx;
    uint32_t              HeightPx_           = kDefaultHeightPx;
    uint32_t              BloomW_             = 0u;
    uint32_t              BloomH_             = 0u;
    uint32_t              ActiveCount_        = kMaxHudParticles;
    uint32_t              BokehSplinePreset_  = 1u;
    HudParticleDesignMode CurrentMode_        = HudParticleDesignMode::InteractiveCluster;
    HudInteractiveInput   LastInput_          {};
    HudPerformanceTelemetry Telemetry_        {};

    float                 ClockSeconds_       = 0.0f;
    float                 ModeElapsedSeconds_ = 0.0f;
    float                 PulseSeconds_       = 0.0f;
    float                 ShiftDirection_     = 1.0f;
    float                 PointerWorldX_      = 0.0f;
    float                 PointerWorldY_      = 0.0f;
    HudButtonZoneId       HoveredZone_        = HudButtonZoneId::None;
    bool                  Initialized_        = false;
    bool                  CurlBuilt_          = false;
};

} // namespace Frontier::SimulationSpace::HudParticles
