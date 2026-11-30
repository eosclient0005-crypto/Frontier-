/*============================================================================================================================================
                                                         FLUIDTOROIDALWINDOW.CPP
============================================================================================================================================*/
// 🧩 Dual-resolution (+Z Up) XY-toroidal world-space sliding fluid solver & CPU reference parity implementation

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/SimulationSpace/Fluid/FluidToroidalWindow.h"
#include "Engine/SimulationSpace/ForceFields/ForceFieldSampler.h"

#include <algorithm>
#include <cmath>

namespace Frontier::SimulationSpace::Fluid
{

namespace
{

[[nodiscard]] inline int32_t WrapModulo(const int32_t value, const int32_t period) noexcept
{
    if (period <= 0) return 0;
    const int32_t m = value % period;
    return (m < 0) ? (m + period) : m;
}

[[nodiscard]] inline float Fract(const float x) noexcept
{
    return x - std::floor(x);
}

[[nodiscard]] inline float Hash31(const std::array<float, 3>& pIn) noexcept
{
    float px = Fract(pIn[0] * 0.1031f);
    float py = Fract(pIn[1] * 0.1030f);
    float pz = Fract(pIn[2] * 0.0973f);
    const float d = px * (py + 33.33f) + py * (px + 33.33f) + pz * (pz + 33.33f);
    px += d;
    py += d;
    pz += d;
    return Fract((px + py) * pz);
}

[[nodiscard]] inline float SmoothNoise3(const std::array<float, 3>& x) noexcept
{
    const float ix = std::floor(x[0]);
    const float iy = std::floor(x[1]);
    const float iz = std::floor(x[2]);
    const float fx = x[0] - ix;
    const float fy = x[1] - iy;
    const float fz = x[2] - iz;
    const float ux = fx * fx * (3.0f - 2.0f * fx);
    const float uy = fy * fy * (3.0f - 2.0f * fy);
    const float uz = fz * fz * (3.0f - 2.0f * fz);

    const auto c = [&](float dx, float dy, float dz) noexcept -> float
    {
        return Hash31({ ix + dx, iy + dy, iz + dz });
    };
    const float x00 = c(0.0f, 0.0f, 0.0f) * (1.0f - ux) + c(1.0f, 0.0f, 0.0f) * ux;
    const float x10 = c(0.0f, 1.0f, 0.0f) * (1.0f - ux) + c(1.0f, 1.0f, 0.0f) * ux;
    const float x01 = c(0.0f, 0.0f, 1.0f) * (1.0f - ux) + c(1.0f, 0.0f, 1.0f) * ux;
    const float x11 = c(0.0f, 1.0f, 1.0f) * (1.0f - ux) + c(1.0f, 1.0f, 1.0f) * ux;
    const float y0  = x00 * (1.0f - uy) + x10 * uy;
    const float y1  = x01 * (1.0f - uy) + x11 * uy;
    return (y0 * (1.0f - uz) + y1 * uz) * 2.0f - 1.0f;
}

[[nodiscard]] inline std::array<float, 3> CurlTurbulenceCpu(const std::array<float, 3>& p) noexcept
{
    constexpr float kEps = 0.04f;
    const float nx1 = SmoothNoise3({ p[0], p[1] + kEps, p[2] }) - SmoothNoise3({ p[0], p[1] - kEps, p[2] });
    const float nx2 = SmoothNoise3({ p[0], p[1], p[2] + kEps }) - SmoothNoise3({ p[0], p[1], p[2] - kEps });
    const float ny1 = SmoothNoise3({ p[0], p[1], p[2] + kEps }) - SmoothNoise3({ p[0], p[1], p[2] - kEps });
    const float ny2 = SmoothNoise3({ p[0] + kEps, p[1], p[2] }) - SmoothNoise3({ p[0] - kEps, p[1], p[2] });
    const float nz1 = SmoothNoise3({ p[0] + kEps, p[1], p[2] }) - SmoothNoise3({ p[0] - kEps, p[1], p[2] });
    const float nz2 = SmoothNoise3({ p[0], p[1] + kEps, p[2] }) - SmoothNoise3({ p[0], p[1] - kEps, p[2] });
    return { (nx1 - nx2) / (2.0f * kEps), (ny1 - ny2) / (2.0f * kEps), (nz1 - nz2) / (2.0f * kEps) };
}

[[nodiscard]] inline size_t DenseIndex(const uint32_t x, const uint32_t y, const uint32_t z, const std::array<uint32_t, 3>& extent) noexcept
{
    return static_cast<size_t>(x)
         + static_cast<size_t>(extent[0]) * (static_cast<size_t>(y)
         + static_cast<size_t>(extent[1]) * static_cast<size_t>(z));
}

[[nodiscard]] inline std::array<float, 4> SampleToroidalTrilinear(
    const std::vector<std::array<float, 4>>& tex,
    const std::array<uint32_t, 3>& extent,
    const std::array<int32_t, 2>& originXY,
    const float floorZ,
    const float cellMeters,
    const std::array<float, 3>& worldPos) noexcept
{
    const float fx = worldPos[0] / cellMeters - 0.5f;
    const float fy = worldPos[1] / cellMeters - 0.5f;
    const float fz = (worldPos[2] - floorZ) / cellMeters - 0.5f;
    const int32_t ix = static_cast<int32_t>(std::floor(fx));
    const int32_t iy = static_cast<int32_t>(std::floor(fy));
    const int32_t iz = static_cast<int32_t>(std::floor(fz));
    const float tx = fx - static_cast<float>(ix);
    const float ty = fy - static_cast<float>(iy);
    const float tz = fz - static_cast<float>(iz);

    const auto fetch = [&](const int32_t wx, const int32_t wy, const int32_t wz) noexcept -> std::array<float, 4>
    {
        if (wz < 0 || wz >= static_cast<int32_t>(extent[2])) return { 0.0f, 0.0f, 0.0f, 0.0f };
        const int32_t lx = wx - originXY[0];
        const int32_t ly = wy - originXY[1];
        if (lx < 0 || ly < 0 || lx >= static_cast<int32_t>(extent[0]) || ly >= static_cast<int32_t>(extent[1]))
        {
            return { 0.0f, 0.0f, 0.0f, 0.0f };
        }
        const int32_t txIdx = WrapModulo(wx, static_cast<int32_t>(extent[0]));
        const int32_t tyIdx = WrapModulo(wy, static_cast<int32_t>(extent[1]));
        return tex[DenseIndex(static_cast<uint32_t>(txIdx), static_cast<uint32_t>(tyIdx), static_cast<uint32_t>(wz), extent)];
    };

    const auto c000 = fetch(ix, iy, iz);
    const auto c100 = fetch(ix + 1, iy, iz);
    const auto c010 = fetch(ix, iy + 1, iz);
    const auto c110 = fetch(ix + 1, iy + 1, iz);
    const auto c001 = fetch(ix, iy, iz + 1);
    const auto c101 = fetch(ix + 1, iy, iz + 1);
    const auto c011 = fetch(ix, iy + 1, iz + 1);
    const auto c111 = fetch(ix + 1, iy + 1, iz + 1);

    std::array<float, 4> out {};
    for (size_t k = 0u; k < 4u; ++k)
    {
        const float x00 = c000[k] * (1.0f - tx) + c100[k] * tx;
        const float x10 = c010[k] * (1.0f - tx) + c110[k] * tx;
        const float x01 = c001[k] * (1.0f - tx) + c101[k] * tx;
        const float x11 = c011[k] * (1.0f - tx) + c111[k] * tx;
        const float y0  = x00 * (1.0f - ty) + x10 * ty;
        const float y1  = x01 * (1.0f - ty) + x11 * ty;
        out[k] = y0 * (1.0f - tz) + y1 * tz;
    }
    return out;
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                               TOROIDAL WINDOW CONTROLLER
//------------------------------------------------------------------------------------------------------------------------

void FluidToroidalWindow::Configure(const FluidQualityGradeOrdinal grade, const float floorHeightMeters) noexcept
{
    GradeOrdinal_      = grade;
    GradeSpec_         = QueryFluidGradeSpec(grade);
    FloorHeightMeters_ = floorHeightMeters;
    Reset();
}

void FluidToroidalWindow::Reset() noexcept
{
    Origin_          = { 0, 0 };
    PriorOrigin_     = { kToroidalRestartOriginCell, kToroidalRestartOriginCell };
    ElapsedSeconds_  = 0.0f;
    QuietSeconds_    = 0.0f;
    StepOrdinal_     = 0u;
    StateParity_     = 0u;
    Resident_        = false;
}

bool FluidToroidalWindow::PrepareStep(
    const float deltaTimeSeconds,
    const std::array<float, 3>& anchorWorldMeters,
    std::span<const FluidToroidalSourceGpu> activeSources) noexcept
{
    const float dt = std::max(0.0f, deltaTimeSeconds);
    bool emitting = false;
    for (const auto& s : activeSources)
    {
        if (s.Rates[0] > 1.0e-5f || s.Rates[1] > 1.0e-5f || s.Rates[2] > 1.0e-5f || s.Rates[3] > 1.0e-5f)
        {
            emitting = true;
            break;
        }
    }

    if (emitting)
    {
        QuietSeconds_ = 0.0f;
        Resident_     = true;
    }
    else
    {
        if (!Resident_) return false;
        QuietSeconds_ += dt;
        if (QuietSeconds_ > kToroidalFadeCeilingSec)
        {
            Reset();
            return false;
        }
    }

    const float coarseCellMeters = GradeSpec_.FineCellMeters * 2.0f;
    const std::array<int32_t, 2> targetOrigin {
        static_cast<int32_t>(std::floor(anchorWorldMeters[0] / coarseCellMeters)) - static_cast<int32_t>(GradeSpec_.VelocityExtent[0] / 2u),
        static_cast<int32_t>(std::floor(anchorWorldMeters[1] / coarseCellMeters)) - static_cast<int32_t>(GradeSpec_.VelocityExtent[1] / 2u)
    };

    if (StepOrdinal_ == 0u)
    {
        Origin_      = targetOrigin;
        PriorOrigin_ = { kToroidalRestartOriginCell, kToroidalRestartOriginCell };
    }
    else
    {
        PriorOrigin_ = Origin_;
        Origin_      = targetOrigin;
        if (Origin_[0] != PriorOrigin_[0] || Origin_[1] != PriorOrigin_[1])
        {
            ++RelocationCount_;
        }
    }

    ElapsedSeconds_ += dt;
    ++StepOrdinal_;
    StateParity_ ^= 1u;
    return true;
}

FluidToroidalUniformBlock FluidToroidalWindow::BuildUniformBlock(
    const float deltaTimeSeconds,
    const FluidToroidalOpticsSettings& optics,
    std::span<const FluidToroidalSourceGpu> activeSources,
    const uint32_t forceRecordCount,
    const uint32_t colliderCount) const noexcept
{
    const float h   = GradeSpec_.FineCellMeters;
    const float h2  = h * 2.0f;
    const float dt  = std::max(deltaTimeSeconds, 1.0e-5f);

    std::array<float, 3> srcMin { 1.0e9f, 1.0e9f, 1.0e9f };
    std::array<float, 3> srcMax { -1.0e9f, -1.0e9f, -1.0e9f };
    for (const auto& src : activeSources)
    {
        const float r = src.PositionRadius[3] * 2.5f + h2;
        for (size_t k = 0u; k < 3u; ++k)
        {
            srcMin[k] = std::min(srcMin[k], src.PositionRadius[k] - r);
            srcMax[k] = std::max(srcMax[k], src.PositionRadius[k] + r);
        }
    }
    if (activeSources.empty())
    {
        srcMin = { 1.0e9f, 1.0e9f, 1.0e9f };
        srcMax = { -1.0e9f, -1.0e9f, -1.0e9f };
    }

    FluidToroidalUniformBlock u {};
    u.VelocityOriginOrdinal = { Origin_[0], Origin_[1], 0, static_cast<int32_t>(StepOrdinal_) };
    u.PriorVelocityCount    = { PriorOrigin_[0], PriorOrigin_[1], 0, static_cast<int32_t>(activeSources.size()) };
    u.VelocityExtent        = { GradeSpec_.VelocityExtent[0], GradeSpec_.VelocityExtent[1], GradeSpec_.VelocityExtent[2], forceRecordCount };
    u.ThermoExtent          = { GradeSpec_.ThermoExtent[0], GradeSpec_.ThermoExtent[1], GradeSpec_.ThermoExtent[2], std::min(colliderCount, 4u) };
    u.LatticeMetrics        = { h, h2, FloorHeightMeters_, dt };
    u.ForcesScale           = { optics.Buoyancy, optics.SmokeWeight, optics.Vorticity, optics.CurlTurbulence };
    u.Retention             = {
        std::exp(-optics.DissipationPerSec * dt),
        std::exp(-optics.CoolingPerSec * dt),
        std::exp(-optics.FlameDecayPerSec * dt),
        std::exp(-optics.VelocityDampPerSec * dt)
    };
    u.WindTime              = { optics.WindVelocityMps[0], optics.WindVelocityMps[1], optics.WindVelocityMps[2], ElapsedSeconds_ };
    u.SourceMinBounds       = { srcMin[0], srcMin[1], srcMin[2], dt };
    u.SourceMaxBounds       = { srcMax[0], srcMax[1], srcMax[2], optics.FlameScale };
    u.OpticalParams         = { optics.SmokeExtinction, optics.SmokeAlbedo, optics.SootExtinction, static_cast<float>(GradeSpec_.MarchSamples) };
    u.SunSootAlbedo         = { optics.SunDirection[0], optics.SunDirection[1], optics.SunDirection[2], optics.SootAlbedo };
    u.CombustionParams      = { optics.SootPerFlamePerSec, optics.HeatPerFlameKPerSec, std::exp(-optics.SootDissipationPerS * dt), optics.ForceResponseSeconds };
    u.ScatteringParams      = { optics.MultiScatter, optics.AnisotropyG, optics.AmbientScale, optics.FireLightScale };
    u.DetailFrequencies     = { optics.DetailStrength, optics.DetailFrequency, optics.CurlFrequency, 0.96f };
    u.FlameTemperatures     = { optics.FlameCoreK, optics.FlameTipK, 18.0f, 0.0f };
    return u;
}

std::array<int32_t, 3> FluidToroidalWindow::WrapLatticeXY(
    const std::array<int32_t, 3>& cell,
    const std::array<uint32_t, 3>& extent) noexcept
{
    return {
        WrapModulo(cell[0], static_cast<int32_t>(extent[0])),
        WrapModulo(cell[1], static_cast<int32_t>(extent[1])),
        std::clamp(cell[2], 0, static_cast<int32_t>(extent[2]) - 1)
    };
}

std::array<int32_t, 3> FluidToroidalWindow::ResolveVelocityTexel(const std::array<int32_t, 3>& localCell) const noexcept
{
    return WrapLatticeXY({ Origin_[0] + localCell[0], Origin_[1] + localCell[1], localCell[2] }, GradeSpec_.VelocityExtent);
}

std::array<int32_t, 3> FluidToroidalWindow::ResolveThermoTexel(const std::array<int32_t, 3>& localCell) const noexcept
{
    return WrapLatticeXY({ Origin_[0] * 2 + localCell[0], Origin_[1] * 2 + localCell[1], localCell[2] }, GradeSpec_.ThermoExtent);
}

std::array<float, 3> FluidToroidalWindow::ProjectVelocityWorld(const std::array<uint32_t, 3>& localCell) const noexcept
{
    const float h2 = GradeSpec_.FineCellMeters * 2.0f;
    return {
        (static_cast<float>(Origin_[0]) + static_cast<float>(localCell[0]) + 0.5f) * h2,
        (static_cast<float>(Origin_[1]) + static_cast<float>(localCell[1]) + 0.5f) * h2,
        FloorHeightMeters_ + (static_cast<float>(localCell[2]) + 0.5f) * h2
    };
}

std::array<float, 3> FluidToroidalWindow::ProjectThermoWorld(const std::array<uint32_t, 3>& localCell) const noexcept
{
    const float h = GradeSpec_.FineCellMeters;
    return {
        (static_cast<float>(Origin_[0] * 2) + static_cast<float>(localCell[0]) + 0.5f) * h,
        (static_cast<float>(Origin_[1] * 2) + static_cast<float>(localCell[1]) + 0.5f) * h,
        FloorHeightMeters_ + (static_cast<float>(localCell[2]) + 0.5f) * h
    };
}

bool FluidToroidalWindow::ClassifyPriorVelocityInterior(const std::array<float, 3>& worldPos) const noexcept
{
    if (PriorOrigin_[0] >= kToroidalRestartOriginCell / 2) return false;
    const float h2 = GradeSpec_.FineCellMeters * 2.0f;
    const float gx = worldPos[0] / h2 - static_cast<float>(PriorOrigin_[0]);
    const float gy = worldPos[1] / h2 - static_cast<float>(PriorOrigin_[1]);
    const float gz = (worldPos[2] - FloorHeightMeters_) / h2;
    return gx >= 0.5f && gx <= static_cast<float>(GradeSpec_.VelocityExtent[0]) - 0.5f
        && gy >= 0.5f && gy <= static_cast<float>(GradeSpec_.VelocityExtent[1]) - 0.5f
        && gz >= 0.0f && gz <= static_cast<float>(GradeSpec_.VelocityExtent[2]);
}

bool FluidToroidalWindow::ClassifyPriorThermoInterior(const std::array<float, 3>& worldPos) const noexcept
{
    if (PriorOrigin_[0] >= kToroidalRestartOriginCell / 2) return false;
    const float h = GradeSpec_.FineCellMeters;
    const float gx = worldPos[0] / h - static_cast<float>(PriorOrigin_[0] * 2);
    const float gy = worldPos[1] / h - static_cast<float>(PriorOrigin_[1] * 2);
    const float gz = (worldPos[2] - FloorHeightMeters_) / h;
    return gx >= 0.5f && gx <= static_cast<float>(GradeSpec_.ThermoExtent[0]) - 0.5f
        && gy >= 0.5f && gy <= static_cast<float>(GradeSpec_.ThermoExtent[1]) - 0.5f
        && gz >= 0.0f && gz <= static_cast<float>(GradeSpec_.ThermoExtent[2]);
}

//------------------------------------------------------------------------------------------------------------------------
//                                          CPU REFERENCE PARITY KERNELS
//------------------------------------------------------------------------------------------------------------------------

void FluidToroidalCpuBuffer::Initialize(const FluidQualityGradeOrdinal grade, const float floorHeightMeters)
{
    Window.Configure(grade, floorHeightMeters);
    const auto& spec = Window.QueryGradeSpec();
    const size_t coarseCount = static_cast<size_t>(spec.VelocityExtent[0]) * spec.VelocityExtent[1] * spec.VelocityExtent[2];
    const size_t fineCount   = static_cast<size_t>(spec.ThermoExtent[0]) * spec.ThermoExtent[1] * spec.ThermoExtent[2];

    Velocity.assign(coarseCount, { 0.0f, 0.0f, 0.0f, 0.0f });
    VelocityScratch.assign(coarseCount, { 0.0f, 0.0f, 0.0f, 0.0f });
    Light.assign(coarseCount, { 1.0f, 1.0f, 0.0f, 0.0f });
    Divergence.assign(coarseCount, 0.0f);
    PressureA.assign(coarseCount, 0.0f);
    PressureB.assign(coarseCount, 0.0f);
    Thermo.assign(fineCount, { 0.0f, 0.0f, 0.0f, 0.0f });
    ThermoScratch.assign(fineCount, { 0.0f, 0.0f, 0.0f, 0.0f });
}

std::array<float, 4> FluidToroidalCpuBuffer::SampleVelocityWorld(const std::array<float, 3>& worldPos) const noexcept
{
    const auto& spec = Window.QueryGradeSpec();
    return SampleToroidalTrilinear(
        Velocity, spec.VelocityExtent, Window.QueryOrigin(),
        Window.QueryFloorHeightMeters(), spec.FineCellMeters * 2.0f, worldPos);
}

std::array<float, 4> FluidToroidalCpuBuffer::SampleThermoWorld(const std::array<float, 3>& worldPos) const noexcept
{
    const auto& spec = Window.QueryGradeSpec();
    return SampleToroidalTrilinear(
        Thermo, spec.ThermoExtent, { Window.QueryOrigin()[0] * 2, Window.QueryOrigin()[1] * 2 },
        Window.QueryFloorHeightMeters(), spec.FineCellMeters, worldPos);
}

void StepToroidalFluidCpu(
    FluidToroidalCpuBuffer& buffer,
    const float deltaTimeSeconds,
    const std::array<float, 3>& anchorWorldMeters,
    const FluidToroidalOpticsSettings& optics,
    std::span<const FluidToroidalSourceGpu> sources,
    std::span<const ForceFields::ForceModelGpuRecord> forceRecords,
    std::span<const FluidColliderSphere> colliders)
{
    if (!buffer.Window.PrepareStep(deltaTimeSeconds, anchorWorldMeters, sources))
    {
        return;
    }

    const auto& spec = buffer.Window.QueryGradeSpec();
    const float h    = spec.FineCellMeters;
    const float h2   = h * 2.0f;
    const float dt   = std::max(deltaTimeSeconds, 1.0e-5f);
    const auto priorVelOrigin = buffer.Window.QueryPriorOrigin();
    const std::array<int32_t, 2> priorFineOrigin { priorVelOrigin[0] * 2, priorVelOrigin[1] * 2 };

    const float dampVel   = std::exp(-optics.VelocityDampPerSec * dt);
    const float retSmoke  = std::exp(-optics.DissipationPerSec * dt);
    const float retHeat   = std::exp(-optics.CoolingPerSec * dt);
    const float retFlame  = std::exp(-optics.FlameDecayPerSec * dt);
    const float retSoot   = std::exp(-optics.SootDissipationPerS * dt);

    // 1. Advect coarse velocity + buoyancy (+Z Up) + ForceFields + Colliders + Sources
    for (uint32_t z = 0u; z < spec.VelocityExtent[2]; ++z)
    {
        for (uint32_t y = 0u; y < spec.VelocityExtent[1]; ++y)
        {
            for (uint32_t x = 0u; x < spec.VelocityExtent[0]; ++x)
            {
                const auto tex = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) });
                const size_t idx = DenseIndex(static_cast<uint32_t>(tex[0]), static_cast<uint32_t>(tex[1]), static_cast<uint32_t>(tex[2]), spec.VelocityExtent);
                const auto world = buffer.Window.ProjectVelocityWorld({ x, y, z });

                bool solid = false;
                for (const auto& col : colliders)
                {
                    const float dx = world[0] - col.CentreMeters[0];
                    const float dy = world[1] - col.CentreMeters[1];
                    const float dz = world[2] - col.CentreMeters[2];
                    if (dx * dx + dy * dy + dz * dz < col.RadiusMeters * col.RadiusMeters)
                    {
                        solid = true;
                        break;
                    }
                }
                if (solid)
                {
                    buffer.VelocityScratch[idx] = { 0.0f, 0.0f, 0.0f, 1.0f };
                    continue;
                }

                std::array<float, 3> vel { optics.WindVelocityMps[0], optics.WindVelocityMps[1], optics.WindVelocityMps[2] };
                if (buffer.Window.ClassifyPriorVelocityInterior(world))
                {
                    const auto cur = SampleToroidalTrilinear(buffer.Velocity, spec.VelocityExtent, priorVelOrigin, buffer.Window.QueryFloorHeightMeters(), h2, world);
                    const std::array<float, 3> back { world[0] - cur[0] * dt, world[1] - cur[1] * dt, world[2] - cur[2] * dt };
                    if (buffer.Window.ClassifyPriorVelocityInterior(back))
                    {
                        const auto adv = SampleToroidalTrilinear(buffer.Velocity, spec.VelocityExtent, priorVelOrigin, buffer.Window.QueryFloorHeightMeters(), h2, back);
                        vel = { adv[0] * dampVel, adv[1] * dampVel, adv[2] * dampVel };
                    }
                }

                const auto th = SampleToroidalTrilinear(buffer.Thermo, spec.ThermoExtent, priorFineOrigin, buffer.Window.QueryFloorHeightMeters(), h, world);
                const float satTemp = th[1] / (1.0f + th[1] / 600.0f);
                vel[2] += (optics.Buoyancy * (satTemp / 120.0f) - optics.SmokeWeight * th[0]) * dt;

                if (!forceRecords.empty())
                {
                    const auto f = ForceFields::EvaluateSaturatedGasForceField(
                        forceRecords, world, vel, buffer.Window.QueryElapsedSeconds(), optics.ForceResponseSeconds);
                    vel[0] += f[0] * dt;
                    vel[1] += f[1] * dt;
                    vel[2] += f[2] * dt;
                }

                for (const auto& s : sources)
                {
                    const float dx = world[0] - s.PositionRadius[0];
                    const float dy = world[1] - s.PositionRadius[1];
                    const float dz = world[2] - s.PositionRadius[2];
                    const float r  = std::max(s.PositionRadius[3], 0.05f);
                    const float w  = std::exp(-(dx * dx + dy * dy + dz * dz) / (r * r));
                    if (w > 1.0e-4f)
                    {
                        const float blend = 1.0f - std::exp(-6.0f * w * dt);
                        vel[0] = vel[0] + (s.VelocityPad[0] - vel[0]) * blend;
                        vel[1] = vel[1] + (s.VelocityPad[1] - vel[1]) * blend;
                        vel[2] = vel[2] + (s.VelocityPad[2] - vel[2]) * blend;
                    }
                }

                const float spd = std::sqrt(vel[0] * vel[0] + vel[1] * vel[1] + vel[2] * vel[2]);
                if (spd > kToroidalSpeedCeilingMps)
                {
                    const float s = kToroidalSpeedCeilingMps / spd;
                    vel[0] *= s; vel[1] *= s; vel[2] *= s;
                }
                buffer.VelocityScratch[idx] = { vel[0], vel[1], vel[2], 0.0f };
            }
        }
    }
    std::swap(buffer.Velocity, buffer.VelocityScratch);

    // 2. Coarse pressure projection (Jacobi on coarse 2h grid -> ~8x fewer cells than fine)
    const float invTwoH2 = 0.5f / h2;
    for (uint32_t z = 0u; z < spec.VelocityExtent[2]; ++z)
    {
        for (uint32_t y = 0u; y < spec.VelocityExtent[1]; ++y)
        {
            for (uint32_t x = 0u; x < spec.VelocityExtent[0]; ++x)
            {
                const auto c = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) });
                const auto xp = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x) + 1, static_cast<int32_t>(y), static_cast<int32_t>(z) });
                const auto xm = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x) - 1, static_cast<int32_t>(y), static_cast<int32_t>(z) });
                const auto yp = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y) + 1, static_cast<int32_t>(z) });
                const auto ym = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y) - 1, static_cast<int32_t>(z) });
                const auto zp = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) + 1 });
                const auto zm = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) - 1 });

                const float dvx = buffer.Velocity[DenseIndex(xp[0], xp[1], xp[2], spec.VelocityExtent)][0]
                                - buffer.Velocity[DenseIndex(xm[0], xm[1], xm[2], spec.VelocityExtent)][0];
                const float dvy = buffer.Velocity[DenseIndex(yp[0], yp[1], yp[2], spec.VelocityExtent)][1]
                                - buffer.Velocity[DenseIndex(ym[0], ym[1], ym[2], spec.VelocityExtent)][1];
                const float dvz = (z + 1u < spec.VelocityExtent[2] ? buffer.Velocity[DenseIndex(zp[0], zp[1], zp[2], spec.VelocityExtent)][2] : 0.0f)
                                - (z > 0u ? buffer.Velocity[DenseIndex(zm[0], zm[1], zm[2], spec.VelocityExtent)][2] : 0.0f);
                buffer.Divergence[DenseIndex(c[0], c[1], c[2], spec.VelocityExtent)] = (dvx + dvy + dvz) * invTwoH2;
            }
        }
    }

    const float h2Sq = h2 * h2;
    for (uint32_t iter = 0u; iter < spec.PressureSweeps; ++iter)
    {
        for (uint32_t z = 0u; z < spec.VelocityExtent[2]; ++z)
        {
            for (uint32_t y = 0u; y < spec.VelocityExtent[1]; ++y)
            {
                for (uint32_t x = 0u; x < spec.VelocityExtent[0]; ++x)
                {
                    const auto c  = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) });
                    const auto xp = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x) + 1, static_cast<int32_t>(y), static_cast<int32_t>(z) });
                    const auto xm = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x) - 1, static_cast<int32_t>(y), static_cast<int32_t>(z) });
                    const auto yp = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y) + 1, static_cast<int32_t>(z) });
                    const auto ym = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y) - 1, static_cast<int32_t>(z) });
                    const auto zp = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) + 1 });
                    const auto zm = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) - 1 });
                    const size_t ic = DenseIndex(c[0], c[1], c[2], spec.VelocityExtent);
                    const float pSum =
                        buffer.PressureA[DenseIndex(xp[0], xp[1], xp[2], spec.VelocityExtent)] +
                        buffer.PressureA[DenseIndex(xm[0], xm[1], xm[2], spec.VelocityExtent)] +
                        buffer.PressureA[DenseIndex(yp[0], yp[1], yp[2], spec.VelocityExtent)] +
                        buffer.PressureA[DenseIndex(ym[0], ym[1], ym[2], spec.VelocityExtent)] +
                        (z + 1u < spec.VelocityExtent[2] ? buffer.PressureA[DenseIndex(zp[0], zp[1], zp[2], spec.VelocityExtent)] : 0.0f) +
                        (z > 0u ? buffer.PressureA[DenseIndex(zm[0], zm[1], zm[2], spec.VelocityExtent)] : buffer.PressureA[ic]);
                    buffer.PressureB[ic] = (pSum * 0.96f - buffer.Divergence[ic] * h2Sq) / 6.0f;
                }
            }
        }
        std::swap(buffer.PressureA, buffer.PressureB);
    }

    for (uint32_t z = 0u; z < spec.VelocityExtent[2]; ++z)
    {
        for (uint32_t y = 0u; y < spec.VelocityExtent[1]; ++y)
        {
            for (uint32_t x = 0u; x < spec.VelocityExtent[0]; ++x)
            {
                const auto c  = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) });
                const size_t ic = DenseIndex(c[0], c[1], c[2], spec.VelocityExtent);
                if (buffer.Velocity[ic][3] > 0.5f) continue;
                const auto xp = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x) + 1, static_cast<int32_t>(y), static_cast<int32_t>(z) });
                const auto xm = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x) - 1, static_cast<int32_t>(y), static_cast<int32_t>(z) });
                const auto yp = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y) + 1, static_cast<int32_t>(z) });
                const auto ym = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y) - 1, static_cast<int32_t>(z) });
                const auto zp = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) + 1 });
                const auto zm = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) - 1 });
                buffer.Velocity[ic][0] -= (buffer.PressureA[DenseIndex(xp[0], xp[1], xp[2], spec.VelocityExtent)] - buffer.PressureA[DenseIndex(xm[0], xm[1], xm[2], spec.VelocityExtent)]) * invTwoH2;
                buffer.Velocity[ic][1] -= (buffer.PressureA[DenseIndex(yp[0], yp[1], yp[2], spec.VelocityExtent)] - buffer.PressureA[DenseIndex(ym[0], ym[1], ym[2], spec.VelocityExtent)]) * invTwoH2;
                buffer.Velocity[ic][2] -= ((z + 1u < spec.VelocityExtent[2] ? buffer.PressureA[DenseIndex(zp[0], zp[1], zp[2], spec.VelocityExtent)] : 0.0f) - (z > 0u ? buffer.PressureA[DenseIndex(zm[0], zm[1], zm[2], spec.VelocityExtent)] : buffer.PressureA[ic])) * invTwoH2;
                if (z == 0u) buffer.Velocity[ic][2] = std::max(buffer.Velocity[ic][2], 0.0f);
            }
        }
    }

    // 3. Advect fine Thermo (VaporSmoke, TemperatureK, Flame, Soot) + curl detail + ActiveBounds
    std::array<int32_t, 3> activeMin { static_cast<int32_t>(spec.ThermoExtent[0]), static_cast<int32_t>(spec.ThermoExtent[1]), static_cast<int32_t>(spec.ThermoExtent[2]) };
    std::array<int32_t, 3> activeMax { -1, -1, -1 };

    for (uint32_t z = 0u; z < spec.ThermoExtent[2]; ++z)
    {
        for (uint32_t y = 0u; y < spec.ThermoExtent[1]; ++y)
        {
            for (uint32_t x = 0u; x < spec.ThermoExtent[0]; ++x)
            {
                const auto tex = buffer.Window.ResolveThermoTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) });
                const size_t idx = DenseIndex(static_cast<uint32_t>(tex[0]), static_cast<uint32_t>(tex[1]), static_cast<uint32_t>(tex[2]), spec.ThermoExtent);
                const auto world = buffer.Window.ProjectThermoWorld({ x, y, z });

                const auto v = buffer.SampleVelocityWorld(world);
                const auto curl = CurlTurbulenceCpu({
                    world[0] * optics.CurlFrequency,
                    world[1] * optics.CurlFrequency,
                    world[2] * optics.CurlFrequency - buffer.Window.QueryElapsedSeconds() * 0.4f
                });
                const std::array<float, 3> back {
                    world[0] - (v[0] + curl[0] * optics.CurlTurbulence) * dt,
                    world[1] - (v[1] + curl[1] * optics.CurlTurbulence) * dt,
                    world[2] - (v[2] + curl[2] * optics.CurlTurbulence) * dt
                };

                std::array<float, 4> th { 0.0f, 0.0f, 0.0f, 0.0f };
                if (buffer.Window.ClassifyPriorThermoInterior(back))
                {
                    th = SampleToroidalTrilinear(buffer.Thermo, spec.ThermoExtent, priorFineOrigin, buffer.Window.QueryFloorHeightMeters(), h, back);
                }
                th[0] *= retSmoke;
                th[1] *= retHeat;
                th[2] *= retFlame;
                th[3] *= retSoot;

                if (th[2] > 1.0e-4f)
                {
                    th[1] += th[2] * optics.HeatPerFlameKPerSec * dt;
                    th[3] += th[2] * optics.SootPerFlamePerSec * dt;
                }

                for (const auto& s : sources)
                {
                    const float dx = world[0] - s.PositionRadius[0];
                    const float dy = world[1] - s.PositionRadius[1];
                    const float dz = world[2] - s.PositionRadius[2];
                    const float r  = std::max(s.PositionRadius[3], 0.05f);
                    const float w  = std::exp(-(dx * dx + dy * dy + dz * dz) / (r * r));
                    th[0] += s.Rates[0] * w * dt;
                    th[1] += s.Rates[1] * w * dt;
                    th[2] += s.Rates[2] * w * dt;
                    th[3] += s.Rates[3] * w * dt;
                }

                buffer.ThermoScratch[idx] = th;
                if (th[0] + th[3] + th[2] > 5.0e-4f)
                {
                    activeMin[0] = std::min(activeMin[0], static_cast<int32_t>(x));
                    activeMin[1] = std::min(activeMin[1], static_cast<int32_t>(y));
                    activeMin[2] = std::min(activeMin[2], static_cast<int32_t>(z));
                    activeMax[0] = std::max(activeMax[0], static_cast<int32_t>(x));
                    activeMax[1] = std::max(activeMax[1], static_cast<int32_t>(y));
                    activeMax[2] = std::max(activeMax[2], static_cast<int32_t>(z));
                }
            }
        }
    }
    std::swap(buffer.Thermo, buffer.ThermoScratch);
    buffer.ActiveMinCell = activeMin;
    buffer.ActiveMaxCell = activeMax;

    // 4. Pre-integrate coarse 3D Light transmittance volume (single-tap raymarching on GTX/RTX)
    for (uint32_t z = 0u; z < spec.VelocityExtent[2]; ++z)
    {
        for (uint32_t y = 0u; y < spec.VelocityExtent[1]; ++y)
        {
            for (uint32_t x = 0u; x < spec.VelocityExtent[0]; ++x)
            {
                const auto tex = buffer.Window.ResolveVelocityTexel({ static_cast<int32_t>(x), static_cast<int32_t>(y), static_cast<int32_t>(z) });
                const size_t idx = DenseIndex(static_cast<uint32_t>(tex[0]), static_cast<uint32_t>(tex[1]), static_cast<uint32_t>(tex[2]), spec.VelocityExtent);
                const auto world = buffer.Window.ProjectVelocityWorld({ x, y, z });

                float sunOptical = 0.0f;
                for (uint32_t s = 1u; s <= 6u; ++s)
                {
                    const float dist = static_cast<float>(s) * h2 * 1.15f;
                    const auto sample = buffer.SampleThermoWorld({
                        world[0] + optics.SunDirection[0] * dist,
                        world[1] + optics.SunDirection[1] * dist,
                        world[2] + optics.SunDirection[2] * dist
                    });
                    sunOptical += (sample[0] * optics.SmokeExtinction + sample[3] * optics.SootExtinction) * h2 * 1.15f;
                }
                float zenithOptical = 0.0f;
                for (uint32_t s = 1u; s <= 4u; ++s)
                {
                    const float dist = static_cast<float>(s) * h2 * 1.25f;
                    const auto sample = buffer.SampleThermoWorld({ world[0], world[1], world[2] + dist });
                    zenithOptical += (sample[0] * optics.SmokeExtinction + sample[3] * optics.SootExtinction) * h2 * 1.25f;
                }
                const auto localTh = buffer.SampleThermoWorld(world);
                buffer.Light[idx] = {
                    std::exp(-sunOptical),
                    std::exp(-zenithOptical * 0.65f),
                    std::min(8.0f, localTh[2] * 4.0f),
                    0.0f
                };
            }
        }
    }
}

} // namespace Frontier::SimulationSpace::Fluid
