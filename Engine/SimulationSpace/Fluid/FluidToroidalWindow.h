/*============================================================================================================================================
                                                          FLUIDTOROIDALWINDOW.H
============================================================================================================================================*/
// 🧩 Dual-resolution (+Z Up) XY-toroidal world-space sliding fluid lattice (zero texture copy when following moving vehicles/sources)
//    Coarse lattice (2h): Velocity + Pressure + Pre-integrated Sun/Zenith Light Transmittance
//    Fine lattice (h):    Thermo (r = VaporSmoke, g = TemperatureAboveAmbientK, b = Flame, a = Soot)

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/SimulationSpace/Fluid/FluidRegionTypes.h"
#include "Engine/SimulationSpace/ForceFields/ForceModelTypes.h"

#include <array>
#include <cstdint>
#include <span>
#include <vector>

namespace Frontier::SimulationSpace::Fluid
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       CONSTANTS
//------------------------------------------------------------------------------------------------------------------------

inline constexpr float   kToroidalSpeedCeilingMps   = 40.0f;  // [m/s] - CFL stability velocity ceiling
inline constexpr float   kToroidalFadeCeilingSec    = 12.0f;  // [s]   - Quiet dormancy cutoff (0 GPU cost when faded)
inline constexpr int32_t kToroidalRestartOriginCell = 1 << 24;// [cell]- Sentinel prior origin on reset/resize

//------------------------------------------------------------------------------------------------------------------------
//                                                    GPU UNIFORM BLOCKS
//------------------------------------------------------------------------------------------------------------------------

/// Matches FluidToroidalUniformBlock in FluidToroidalStepCompute.slang byte-for-byte (256 bytes, 16-byte aligned).
struct alignas(16) FluidToroidalUniformBlock
{
    std::array<int32_t, 4>  VelocityOriginOrdinal { 0, 0, 0, 0 };                   // xyz = coarse origin (z=0), w = step ordinal
    std::array<int32_t, 4>  PriorVelocityCount    { kToroidalRestartOriginCell, kToroidalRestartOriginCell, 0, 0 }; // xyz = prior origin, w = source count
    std::array<uint32_t, 4> VelocityExtent        { 48u, 48u, 12u, 0u };            // xyz = coarse cells, w = force record count
    std::array<uint32_t, 4> ThermoExtent          { 96u, 96u, 24u, 0u };            // xyz = fine cells, w = collider count (0..4)
    std::array<float, 4>    LatticeMetrics        { 0.30f, 0.60f, -0.25f, 1.0f / 60.0f }; // x = h, y = 2h, z = floorZ, w = dt
    std::array<float, 4>    ForcesScale           { 2.4f, 0.25f, 3.0f, 0.60f };     // x = buoyancy, y = smokeWeight, z = vorticity, w = curlTurb
    std::array<float, 4>    Retention             { 0.99f, 0.96f, 0.92f, 0.99f };   // x = smoke, y = heat, z = flame, w = velocity
    std::array<float, 4>    WindTime              { 0.6f, 0.3f, 0.0f, 0.0f };       // xyz = wind mps, w = elapsed seconds
    std::array<float, 4>    SourceMinBounds       { 0.0f, 0.0f, 0.0f, 1.0f / 60.0f }; // xyz = active source AABB min, w = dt
    std::array<float, 4>    SourceMaxBounds       { 0.0f, 0.0f, 0.0f, 80.0f };      // xyz = active source AABB max, w = flameScale
    std::array<float, 4>    OpticalParams         { 3.6f, 0.88f, 4.2f, 40.0f };     // x = smokeExtinction, y = smokeAlbedo, z = sootExtinction, w = marchSamples
    std::array<float, 4>    SunSootAlbedo         { 0.48f, 0.40f, 0.78f, 0.05f };   // xyz = normalized sun dir (+Z up), w = sootAlbedo
    std::array<float, 4>    CombustionParams      { 0.35f, 22.0f, 0.98f, 1.0f };    // x = sootPerFlame, y = heatPerFlame, z = sootRetention, w = forceResponse
    std::array<float, 4>    ScatteringParams      { 0.75f, 0.38f, 1.0f, 1.0f };     // x = multiScatter, y = anisotropy, z = ambientScale, w = fireLightScale
    std::array<float, 4>    DetailFrequencies     { 0.70f, 2.2f, 3.7f, 0.0f };      // x = detailStrength, y = detailFreq, z = turbFreq, w = pressureRetain
    std::array<float, 4>    FlameTemperatures     { 1800.0f, 1150.0f, 18.0f, 0.0f };// x = coreK, y = tipK, z = coreHeatThresholdK, w = unused
};
static_assert(sizeof(FluidToroidalUniformBlock) == 256u, "FluidToroidalUniformBlock must be 256 bytes");

/// Matches FluidToroidalSourceGpu in FluidToroidalStepCompute.slang byte-for-byte (48 bytes).
struct alignas(16) FluidToroidalSourceGpu
{
    std::array<float, 4> PositionRadius { 0.0f, 0.0f, 0.0f, 0.35f }; // xyz = world centre (m), w = Gaussian radius (m)
    std::array<float, 4> VelocityPad    { 0.0f, 0.0f, 1.0f, 0.0f };  // xyz = momentum (m/s), w = unused
    std::array<float, 4> Rates          { 1.0f, 8.0f, 0.0f, 0.25f }; // x = smoke/s, y = heat K/s, z = flame/s, w = soot/s
};
static_assert(sizeof(FluidToroidalSourceGpu) == 48u, "FluidToroidalSourceGpu must be 48 bytes");

struct FluidToroidalOpticsSettings
{
    float Buoyancy             = 2.4f;
    float SmokeWeight          = 0.25f;
    float Vorticity            = 3.0f;
    float CurlTurbulence       = 0.60f;
    float CurlFrequency        = 3.7f;
    float DissipationPerSec    = 0.10f;
    float CoolingPerSec        = 0.55f;
    float FlameDecayPerSec     = 4.0f;
    float VelocityDampPerSec   = 0.12f;
    float SootPerFlamePerSec   = 0.35f;
    float HeatPerFlameKPerSec  = 22.0f;
    float SootDissipationPerS  = 0.08f;
    float ForceResponseSeconds = 1.0f;
    float SmokeExtinction      = 3.6f;
    float SmokeAlbedo          = 0.88f;
    float SootExtinction       = 4.2f;
    float SootAlbedo           = 0.05f;
    float MultiScatter         = 0.75f;
    float AnisotropyG          = 0.38f;
    float AmbientScale         = 1.0f;
    float DetailStrength       = 0.70f;
    float DetailFrequency      = 2.2f;
    float FlameCoreK           = 1800.0f;
    float FlameTipK            = 1150.0f;
    float FlameScale           = 80.0f;
    float FireLightScale       = 1.0f;
    std::array<float, 3> WindVelocityMps { 0.69f, 0.40f, 0.0f };
    std::array<float, 3> SunDirection    { 0.48f, 0.40f, 0.78f }; // Normalized +Z Up
};

//------------------------------------------------------------------------------------------------------------------------
//                                               TOROIDAL WINDOW CONTROLLER
//------------------------------------------------------------------------------------------------------------------------

class FluidToroidalWindow
{
public:
    FluidToroidalWindow() noexcept = default;

    void Configure(FluidQualityGradeOrdinal grade, float floorHeightMeters = -0.25f) noexcept;
    void Reset() noexcept;

    /// Advances origin tracking around `anchorWorldMeters` with zero copies, and evaluates dormancy.
    /// Returns false when dormant (caller skips all GPU compute and raymarch passes for 0.00 ms idle cost).
    [[nodiscard]] bool PrepareStep(
        float deltaTimeSeconds,
        const std::array<float, 3>& anchorWorldMeters,
        std::span<const FluidToroidalSourceGpu> activeSources) noexcept;

    [[nodiscard]] FluidToroidalUniformBlock BuildUniformBlock(
        float deltaTimeSeconds,
        const FluidToroidalOpticsSettings& optics,
        std::span<const FluidToroidalSourceGpu> activeSources,
        uint32_t forceRecordCount,
        uint32_t colliderCount) const noexcept;

    /// Toroidal XY wrap + clamped Z texel coordinate (matches WrapLatticeXY in FluidVolumeAccess.slang).
    [[nodiscard]] static std::array<int32_t, 3> WrapLatticeXY(
        const std::array<int32_t, 3>& cell,
        const std::array<uint32_t, 3>& extent) noexcept;

    [[nodiscard]] std::array<int32_t, 3> ResolveVelocityTexel(const std::array<int32_t, 3>& localCell) const noexcept;
    [[nodiscard]] std::array<int32_t, 3> ResolveThermoTexel(const std::array<int32_t, 3>& localCell) const noexcept;
    [[nodiscard]] std::array<float, 3>   ProjectVelocityWorld(const std::array<uint32_t, 3>& localCell) const noexcept;
    [[nodiscard]] std::array<float, 3>   ProjectThermoWorld(const std::array<uint32_t, 3>& localCell) const noexcept;
    [[nodiscard]] bool                   ClassifyPriorVelocityInterior(const std::array<float, 3>& worldPos) const noexcept;
    [[nodiscard]] bool                   ClassifyPriorThermoInterior(const std::array<float, 3>& worldPos) const noexcept;

    [[nodiscard]] const FluidQualityGradeSpec& QueryGradeSpec() const noexcept { return GradeSpec_; }
    [[nodiscard]] std::array<int32_t, 2>       QueryOrigin() const noexcept { return Origin_; }
    [[nodiscard]] std::array<int32_t, 2>       QueryPriorOrigin() const noexcept { return PriorOrigin_; }
    [[nodiscard]] float                        QueryFloorHeightMeters() const noexcept { return FloorHeightMeters_; }
    [[nodiscard]] float                        QueryElapsedSeconds() const noexcept { return ElapsedSeconds_; }
    [[nodiscard]] uint32_t                     QueryStepOrdinal() const noexcept { return StepOrdinal_; }
    [[nodiscard]] bool                         QueryResident() const noexcept { return Resident_; }
    [[nodiscard]] uint64_t                     QueryRelocationCount() const noexcept { return RelocationCount_; }

private:
    FluidQualityGradeOrdinal GradeOrdinal_      = FluidQualityGradeOrdinal::Medium;
    FluidQualityGradeSpec    GradeSpec_         = QueryFluidGradeSpec(FluidQualityGradeOrdinal::Medium);
    std::array<int32_t, 2>   Origin_            { 0, 0 };
    std::array<int32_t, 2>   PriorOrigin_       { kToroidalRestartOriginCell, kToroidalRestartOriginCell };
    float                    FloorHeightMeters_ = -0.25f;
    float                    ElapsedSeconds_    = 0.0f;
    float                    QuietSeconds_      = 0.0f;
    uint32_t                 StepOrdinal_       = 0u;
    uint32_t                 StateParity_       = 0u;
    uint64_t                 RelocationCount_   = 0ull;
    bool                     Resident_          = false;
};

//------------------------------------------------------------------------------------------------------------------------
//                                          CPU REFERENCE PARITY KERNELS
//------------------------------------------------------------------------------------------------------------------------

struct FluidToroidalCpuBuffer
{
    FluidToroidalWindow                Window         {};
    std::vector<std::array<float, 4>>  Velocity       {}; // Coarse (2h): xyz velocity, w solid
    std::vector<std::array<float, 4>>  VelocityScratch{};
    std::vector<std::array<float, 4>>  Thermo         {}; // Fine (h): r smoke, g tempK, b flame, a soot
    std::vector<std::array<float, 4>>  ThermoScratch  {};
    std::vector<std::array<float, 4>>  Light          {}; // Coarse (2h): r sunT, g zenithT, b fireGlow
    std::vector<float>                 Divergence     {};
    std::vector<float>                 PressureA      {};
    std::vector<float>                 PressureB      {};
    std::array<int32_t, 3>             ActiveMinCell  { 0, 0, 0 };
    std::array<int32_t, 3>             ActiveMaxCell  { 0, 0, 0 };

    void Initialize(FluidQualityGradeOrdinal grade, float floorHeightMeters = -0.25f);
    [[nodiscard]] std::array<float, 4> SampleVelocityWorld(const std::array<float, 3>& worldPos) const noexcept;
    [[nodiscard]] std::array<float, 4> SampleThermoWorld(const std::array<float, 3>& worldPos) const noexcept;
};

/// Headless CPU reference step matching FluidToroidalStepCompute.slang (for GTX/RTX parity validation & headless tests).
void StepToroidalFluidCpu(
    FluidToroidalCpuBuffer& buffer,
    float deltaTimeSeconds,
    const std::array<float, 3>& anchorWorldMeters,
    const FluidToroidalOpticsSettings& optics,
    std::span<const FluidToroidalSourceGpu> sources,
    std::span<const ForceFields::ForceModelGpuRecord> forceRecords,
    std::span<const FluidColliderSphere> colliders);

} // namespace Frontier::SimulationSpace::Fluid
