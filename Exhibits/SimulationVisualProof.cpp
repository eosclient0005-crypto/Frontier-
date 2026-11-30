#include "Engine/SimulationSpace/Fluid/FluidPresetRegistry.h"
#include "Engine/SimulationSpace/Fluid/FluidGpuSolver.h"
#include "Engine/SimulationSpace/Fluid/FluidVolumeRenderer.h"
#include "Engine/SimulationSpace/ForceFields/ForceFieldRegister.h"
#include "Engine/SimulationSpace/EffectLayers/EffectLayerSpecification.h"
#include "Engine/ParticleSpace/ParticleTemplateRegistry.h"
#include "Engine/ParticleSpace/ParticleGpuSimulation.h"
#include "Engine/ParticleSpace/ParticleGpuRenderer.h"
#include "Engine/ParticleSpace/CarrierSolidRegistry.h"
#include "Engine/Codecs/LosslessPngEncoder.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <vector>

using namespace Frontier;
using namespace Frontier::SimulationSpace::Fluid;
using namespace Frontier::SimulationSpace::ForceFields;
using namespace Frontier::SimulationSpace::EffectLayers;
using namespace Frontier::ParticleSpace;

namespace
{
void SimulateAndRenderFluidPreset(
    const EffectLayerSpecificationSet& specs,
    const FluidPresetRecord& preset,
    std::array<uint32_t, 3> gridRes,
    float simSeconds,
    float dt,
    const std::array<float, 3>& camEye,
    const std::array<float, 3>& camTarget,
    uint32_t panelW,
    uint32_t panelH,
    std::vector<uint8_t>& outPanelRgba,
    std::vector<FluidColliderSphere> extraColliders = {})
{
    FluidCpuSimulationState sim {};
    const float maxSide = std::max({ preset.Grid.SizeMeters[0], preset.Grid.SizeMeters[1], preset.Grid.SizeMeters[2], 1.0f });
    const float cellSize = maxSide / static_cast<float>(std::max({ gridRes[0], gridRes[1], gridRes[2] }));
    sim.InitializeFixed(gridRes, cellSize, { 0.0f, 0.0f, 0.0f });

    auto colliders = preset.Colliders;
    for (const auto& ec : extraColliders) colliders.push_back(ec);
    const std::span<const ForceModelGpuRecord> fSpan(preset.ForceRecords.data(), preset.ForceRecords.size());

    const uint32_t totalSteps = std::max(1u, static_cast<uint32_t>(std::round(simSeconds / dt)));
    double tNow = 0.0;
    FluidPresetRuntimeBundle runtime {};
    auto vol = sim.TileBank.BuildVolumeUniforms(preset.Boundary, colliders);

    for (uint32_t step = 0u; step < totalSteps; ++step)
    {
        tNow = static_cast<double>(step) * static_cast<double>(dt);
        runtime = EvaluateFluidPresetRuntime(specs, preset, tNow);

        // If preset has an orbiting path (like tyre-drift Circle path), move extra tyre collider spheres with source[0]
        if (!extraColliders.empty() && !runtime.ActiveSources.empty())
        {
            const auto& sp = runtime.ActiveSources[0].PositionMeters;
            auto dynCols = preset.Colliders;
            dynCols.push_back({ { sp[0], sp[1] + 0.34f, sp[2] }, 0.32f });
            vol = sim.TileBank.BuildVolumeUniforms(preset.Boundary, dynCols);
        }

        FluidAdvectUniformBlock advVel {};
        advVel.Volume = vol;
        advVel.AdvectParams = { dt, runtime.StepSettings.VelocityDissipation, 1.0f, 0.0f };
        RunFluidAdvectCpu(advVel, sim.Velocity, sim.Velocity, sim.ScratchA);
        std::swap(sim.Velocity, sim.ScratchA);

        FluidAdvectUniformBlock advSt {};
        advSt.Volume = vol;
        advSt.AdvectParams = { dt, runtime.StepSettings.Dissipation, 1.0f, 0.0f };
        RunFluidAdvectCpu(advSt, sim.Velocity, sim.State, sim.ScratchA);
        std::swap(sim.State, sim.ScratchA);

        if (!runtime.ActiveSources.empty())
        {
            const auto injVel = BuildFluidInjectUniforms(vol, 0u, runtime.ActiveSources, dt, static_cast<float>(tNow));
            RunFluidInjectCpu(injVel, sim.Velocity, sim.ScratchA);
            std::swap(sim.Velocity, sim.ScratchA);

            const auto injState = BuildFluidInjectUniforms(vol, 1u, runtime.ActiveSources, dt, static_cast<float>(tNow));
            RunFluidInjectCpu(injState, sim.State, sim.ScratchA);
            std::swap(sim.State, sim.ScratchA);
        }

        FluidThermodynamicsUniformBlock thU {};
        thU.Volume = vol;
        thU.ThermoControl = { dt, runtime.StepSettings.Cooling, runtime.StepSettings.Combustion, runtime.StepSettings.AmbientTemperature };
        RunFluidThermodynamicsCpu(thU, sim.State, sim.ScratchA);
        std::swap(sim.State, sim.ScratchA);

        FluidForcesUniformBlock frcU {};
        frcU.Volume = vol;
        frcU.ForceKinematics = { dt, runtime.StepSettings.Buoyancy, runtime.StepSettings.Gravity, runtime.StepSettings.AmbientTemperature };
        frcU.ForceControl    = { runtime.StepSettings.ForceResponse, static_cast<float>(tNow), static_cast<float>(fSpan.size()), 0.0f };
        RunFluidForcesCpu(frcU, sim.Velocity, sim.State, fSpan, sim.ScratchA);
        std::swap(sim.Velocity, sim.ScratchA);

        if (runtime.StepSettings.Vorticity > 1.0e-4f)
        {
            FluidVorticityUniformBlock vorU {};
            vorU.Volume = vol;
            vorU.VorticityControl = { dt, runtime.StepSettings.Vorticity, 0.0f, 0.0f };
            RunFluidCurlCpu(vorU, sim.Velocity, sim.ScratchA);
            RunFluidVorticityCpu(vorU, sim.Velocity, sim.ScratchA, sim.ScratchB);
            std::swap(sim.Velocity, sim.ScratchB);
        }

        FluidDivergenceUniformBlock divU {};
        divU.Volume = vol;
        divU.DivergenceControl = { runtime.StepSettings.Expansion, runtime.RenderSettings.FireThreshold, runtime.RenderSettings.FireSoftness, 0.0f };
        RunFluidDivergenceCpu(divU, sim.Velocity, sim.State, sim.Divergence);

        FluidPressureUniformBlock prsU {};
        prsU.Volume = vol;
        const uint32_t sweeps = std::clamp(runtime.StepSettings.PressureIterations, 12u, 28u);
        for (uint32_t it = 0u; it < sweeps; ++it)
        {
            prsU.PressureControl[0] = (it == 0u) ? 0.94f : 1.0f;
            RunFluidPressureJacobiCpu(prsU, sim.Pressure, sim.Divergence, sim.ScratchA);
            std::swap(sim.Pressure, sim.ScratchA);
        }

        FluidGradientShiftUniformBlock gradU {};
        gradU.Volume = vol;
        RunFluidGradientCpu(gradU, sim.Pressure, sim.Velocity, sim.ScratchA);
        std::swap(sim.Velocity, sim.ScratchA);
    }

    auto renderSettings = runtime.RenderSettings;
    renderSettings.Steps       = 48;
    renderSettings.ShadowSteps = 8;
    renderSettings.Exposure    = preset.RenderExposure;
    const auto cam = BuildFluidPerspectiveCamera(camEye, camTarget, 0.72f, panelW, panelH);
    auto rayU = BuildFluidVolumeRaymarchUniforms(vol, renderSettings, cam, false, totalSteps);
    rayU.ViewportGroundExposure[2] = -0.5f * static_cast<float>(gridRes[1]) * cellSize;
    std::vector<float> rgba32f;
    std::vector<uint8_t> bottomUp;
    RenderFluidVolumeImageCpu(rayU, sim.State, sim.Pressure, panelW, panelH, rgba32f, &bottomUp);

    // Flip WebGL/GL bottom-up rows to top-down PNG rows
    outPanelRgba.resize(bottomUp.size());
    for (uint32_t y = 0u; y < panelH; ++y)
    {
        const size_t srcOff = static_cast<size_t>(panelH - 1u - y) * panelW * 4u;
        const size_t dstOff = static_cast<size_t>(y) * panelW * 4u;
        std::copy_n(&bottomUp[srcOff], static_cast<size_t>(panelW) * 4u, &outPanelRgba[dstOff]);
    }
}

void SimulateAndRenderParticles(
    const EffectLayerSpecificationSet& specs,
    const ParticleTemplateRegistry& templates,
    uint32_t panelW,
    uint32_t panelH,
    std::vector<uint8_t>& outPanelRgba)
{
    outPanelRgba.assign(static_cast<size_t>(panelW) * panelH * 4u, 255u);
    std::vector<float> hdr(static_cast<size_t>(panelW) * panelH * 3u, 0.0f);
    for (uint32_t py = 0u; py < panelH; ++py)
    {
        const float v = static_cast<float>(py) / static_cast<float>(panelH);
        const float r = 0.032f + 0.025f * v;
        const float g = 0.036f + 0.028f * v;
        const float b = 0.052f + 0.040f * v;
        for (uint32_t px = 0u; px < panelW; ++px)
        {
            const size_t i = static_cast<size_t>(py) * panelW + px;
            hdr[i*3+0] = r; hdr[i*3+1] = g; hdr[i*3+2] = b;
        }
    }

    CarrierSolidRegistry solidReg;
    ParticleGpuSimulation sim;
    ParticleSimulationRegion region {};
    region.CentreMeters     = { 0.0f, 1.2f, 0.0f };
    region.HalfExtentMeters = { 5.0f, 3.0f, 5.0f };

    std::vector<ParticleCloudNode> clouds;
    auto addTemplate = [&](std::string_view id, std::array<float, 3> offsetPos, uint32_t countOverride) {
        if (const auto* tpl = templates.FindById(id))
        {
            ParticleCloudNode node {};
            node.NodeId    = std::string(id);
            node.Enabled   = true;
            node.Stack     = tpl->Stack;
            node.Evaluated = tpl->Defaults;
            (void)EvaluateParticleCloudNode(specs, node, 0.0);
            node.Evaluated.Position = offsetPos;
            node.Evaluated.Count    = countOverride;
            clouds.push_back(std::move(node));
        }
    };
    addTemplate("sparks",         { -2.1f, 0.3f, 0.0f }, 360u);
    addTemplate("bioluminescent", {  0.0f, 1.1f, 0.0f }, 360u);
    addTemplate("fireworks",      {  2.1f, 1.5f, 0.0f }, 420u);

    ForceFieldRegister ffReg;
    auto& gust = ffReg.AddForceNode(ForceModelOrdinal::DirectionalWind, "spark-wind");
    gust.Node.Direction = { 0.5f, 0.1f, 0.0f };
    gust.Node.Strength  = 0.7f;
    gust.Node.Falloff   = ForceFalloffOrdinal::Constant;
    gust.Node.TargetChannels = static_cast<uint32_t>(ForceTargetChannelBits::Particle);
    (void)ffReg.PublishEvaluatedReading(0.0, 1ull);

    const float dt = 1.0f / 60.0f;
    for (int step = 0; step < 65; ++step)
    {
        const double t = static_cast<double>(step) * dt;
        for (auto& c : clouds) (void)EvaluateParticleCloudNode(specs, c, t);
        auto lease = ffReg.AcquirePublishedReading();
        const std::span<const ForceModelGpuRecord> fSpan = lease.Valid()
            ? std::span<const ForceModelGpuRecord>(lease->Records.data(), lease->ActiveCount)
            : std::span<const ForceModelGpuRecord>{};
        sim.StepCloudsCpu(clouds, solidReg, region, static_cast<float>(t), dt, fSpan);
    }

    ParticleCameraView cam {};
    cam.CameraPosition   = { 0.0f, 1.4f, 7.6f };
    cam.CameraForward    = { 0.0f, -0.04f, -1.0f };
    cam.VerticalFovRad   = 0.72f;
    cam.ViewportWidthPx  = static_cast<float>(panelW);
    cam.ViewportHeightPx = static_cast<float>(panelH);

    ParticleGpuRenderer renderer;
    const auto spriteCalls = renderer.BuildSpriteRenderCalls(clouds, sim, cam, 65.0f * dt, region.HalfExtentMeters[1] * 2.0f);

    const float aspect  = static_cast<float>(panelW) / static_cast<float>(panelH);
    const float tanHalf = std::tan(0.5f * cam.VerticalFovRad);
    auto norm3 = [](std::array<float, 3> v) {
        float l = std::sqrt(v[0]*v[0] + v[1]*v[1] + v[2]*v[2]);
        return std::array<float, 3> { v[0]/l, v[1]/l, v[2]/l };
    };
    auto cross3 = [](std::array<float, 3> a, std::array<float, 3> b) {
        return std::array<float, 3> { a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0] };
    };
    const auto fwd   = norm3(cam.CameraForward);
    const auto right = norm3(cross3(fwd, { 0.0f, 1.0f, 0.0f }));
    const auto up    = cross3(right, fwd);

    for (size_t ci = 0u; ci < clouds.size() && ci < spriteCalls.size(); ++ci)
    {
        const auto* st = sim.FindCloudRecord(clouds[ci].NodeId);
        if (st == nullptr) continue;
        const auto& call = spriteCalls[ci];
        for (uint32_t pi = 0u; pi < st->ActiveCount && pi < st->ReadStates.size(); ++pi)
        {
            const auto& p = st->ReadStates[pi];
            if (p.PositionAge[3] < 0.0f || p.PositionAge[3] >= clouds[ci].Evaluated.Lifetime) continue;

            const auto shade = EvaluateParticleShadeCpu(
                call.UniformBlock.Shape, call.UniformBlock.Shade,
                st->AnchorTexels.Data, static_cast<int32_t>(pi),
                p.PositionAge, p.VelocitySeed);
            if (shade.Alpha <= 0.01f) continue;

            const float dx = p.PositionAge[0] - cam.CameraPosition[0];
            const float dy = p.PositionAge[1] - cam.CameraPosition[1];
            const float dz = p.PositionAge[2] - cam.CameraPosition[2];
            const float cz = dx*fwd[0] + dy*fwd[1] + dz*fwd[2];
            if (cz <= 0.2f) continue;
            const float cx = dx*right[0] + dy*right[1] + dz*right[2];
            const float cy = dx*up[0] + dy*up[1] + dz*up[2];
            const float ndcX = cx / (cz * tanHalf * aspect);
            const float ndcY = cy / (cz * tanHalf);
            const int32_t sx = static_cast<int32_t>((ndcX * 0.5f + 0.5f) * static_cast<float>(panelW));
            const int32_t sy = static_cast<int32_t>((0.5f - ndcY * 0.5f) * static_cast<float>(panelH));
            const int32_t rad = std::clamp(static_cast<int32_t>(std::ceil(clouds[ci].Evaluated.SizeStart * 0.9f)), 2, 5);

            for (int32_t oy = -rad; oy <= rad; ++oy)
            {
                for (int32_t ox = -rad; ox <= rad; ++ox)
                {
                    const int32_t px = sx + ox, py = sy + oy;
                    if (px < 0 || py < 0 || px >= static_cast<int32_t>(panelW) || py >= static_cast<int32_t>(panelH)) continue;
                    const std::array<float, 2> ptCoord {
                        (static_cast<float>(ox) / static_cast<float>(rad)) * 0.5f + 0.5f,
                        (static_cast<float>(oy) / static_cast<float>(rad)) * 0.5f + 0.5f
                    };
                    const auto cut = EvaluateSpriteCutoutCpu(
                        static_cast<uint32_t>(clouds[ci].Evaluated.Sprite),
                        static_cast<uint32_t>(clouds[ci].Evaluated.Style),
                        std::array<float, 4>{ shade.Colour[0], shade.Colour[1], shade.Colour[2], shade.Alpha },
                        1.0f, 0.5f, { 0.0f, 0.0f, 0.0f, 0.0f }, ptCoord);
                    if (cut.Discarded || cut.Alpha <= 0.0f) continue;

                    const size_t idx = (static_cast<size_t>(py) * panelW + static_cast<size_t>(px)) * 3u;
                    hdr[idx + 0] += cut.Rgb[0] * cut.Alpha * 0.45f;
                    hdr[idx + 1] += cut.Rgb[1] * cut.Alpha * 0.45f;
                    hdr[idx + 2] += cut.Rgb[2] * cut.Alpha * 0.45f;
                }
            }
        }
    }

    for (uint32_t i = 0u; i < panelW * panelH; ++i)
    {
        auto aces = [](float x) { return std::clamp((x*(2.51f*x+0.03f))/(x*(2.43f*x+0.59f)+0.14f), 0.0f, 1.0f); };
        outPanelRgba[i*4+0] = static_cast<uint8_t>(std::pow(aces(hdr[i*3+0]), 1.0f/2.2f) * 255.0f);
        outPanelRgba[i*4+1] = static_cast<uint8_t>(std::pow(aces(hdr[i*3+1]), 1.0f/2.2f) * 255.0f);
        outPanelRgba[i*4+2] = static_cast<uint8_t>(std::pow(aces(hdr[i*3+2]), 1.0f/2.2f) * 255.0f);
        outPanelRgba[i*4+3] = 255u;
    }
}
} // namespace

int main()
{
    auto specsOpt = LoadLayerSpecificationsFromFile("EngineContent/Simulation/LayerSpecifications.VolumetricSpace");
    if (!specsOpt.has_value()) { std::fprintf(stderr, "Missing specs\n"); return 1; }
    const auto& specs = *specsOpt;

    FluidPresetRegistry fluidReg;
    if (!fluidReg.LoadFromDirectory("EngineContent/Simulation/Presets", specs)) { std::fprintf(stderr, "Missing FluidPresets\n"); return 1; }

    ParticleTemplateRegistry partReg;
    if (!partReg.LoadFromDirectory(specs, "EngineContent/Simulation/ParticleTemplates")) { std::fprintf(stderr, "Missing ParticleTemplates\n"); return 1; }

    const auto* tyreDrift   = fluidReg.FindById("preset-tyre-drift");
    const auto* tyreBurnout = fluidReg.FindById("pyro-tyre-burnout");
    const auto* explosion   = fluidReg.FindById("preset-explosion");
    if (!tyreDrift || !tyreBurnout || !explosion) { std::fprintf(stderr, "Preset missing\n"); return 1; }

    constexpr uint32_t kPW = 360u, kPH = 360u;
    std::vector<uint8_t> p1, p2, p3, p4;

    // Top-Left: Tyre Drift Smoke (angled overhead view showing spinning tyre sphere + circular drift wake)
    SimulateAndRenderFluidPreset(specs, *tyreDrift, { 48u, 18u, 48u }, 3.0f, 1.0f / 24.0f,
        { 0.0f, 3.6f, 6.2f }, { 0.0f, -0.8f, 0.0f }, kPW, kPH, p1, { { { 1.9f, -0.84f, 0.0f }, 0.32f } });

    // Top-Right: Pyro Tyre Burnout (4 tyre ring colliders + hot burnout plume)
    SimulateAndRenderFluidPreset(specs, *tyreBurnout, { 40u, 28u, 40u }, 2.0f, 1.0f / 24.0f,
        { 0.0f, 1.2f, 5.4f }, { 0.0f, -0.6f, 0.0f }, kPW, kPH, p2);

    // Bottom-Left: Explosion (detonation fireball + mushroom roll-up)
    SimulateAndRenderFluidPreset(specs, *explosion, { 34u, 46u, 34u }, 0.85f, 1.0f / 28.0f,
        { 0.0f, 0.3f, 7.6f }, { 0.0f, -1.0f, 0.0f }, kPW, kPH, p3);

    // Bottom-Right: ParticleTemplates (sparks + bioluminescent + fireworks)
    SimulateAndRenderParticles(specs, partReg, kPW, kPH, p4);

    // Assemble 2x2 grid (720x720)
    constexpr uint32_t kImgW = kPW * 2u, kImgH = kPH * 2u;
    std::vector<uint8_t> grid(static_cast<size_t>(kImgW) * kImgH * 4u, 255u);
    auto blit = [&](const std::vector<uint8_t>& src, uint32_t ox, uint32_t oy) {
        for (uint32_t y = 0u; y < kPH; ++y)
            for (uint32_t x = 0u; x < kPW; ++x)
            {
                const size_t s = (static_cast<size_t>(y) * kPW + x) * 4u;
                const size_t d = (static_cast<size_t>(oy + y) * kImgW + (ox + x)) * 4u;
                grid[d+0] = src[s+0]; grid[d+1] = src[s+1]; grid[d+2] = src[s+2]; grid[d+3] = 255u;
            }
    };
    blit(p1, 0u,  0u);
    blit(p2, kPW, 0u);
    blit(p3, 0u,  kPH);
    blit(p4, kPW, kPH);

    // 2px crisp divider lines
    for (uint32_t y = 0u; y < kImgH; ++y)
        for (uint32_t dx = kPW - 1u; dx <= kPW; ++dx)
        {
            const size_t d = (static_cast<size_t>(y) * kImgW + dx) * 4u;
            grid[d+0] = 75; grid[d+1] = 88; grid[d+2] = 108;
        }
    for (uint32_t x = 0u; x < kImgW; ++x)
        for (uint32_t dy = kPH - 1u; dy <= kPH; ++dy)
        {
            const size_t d = (static_cast<size_t>(dy) * kImgW + x) * 4u;
            grid[d+0] = 75; grid[d+1] = 88; grid[d+2] = 108;
        }

    if (!Codecs::WriteLosslessRgba8PngFile("Exhibits/TyreExplosionParticlesProof.png", kImgW, kImgH, grid))
    {
        std::fprintf(stderr, "Failed writing Exhibits/TyreExplosionParticlesProof.png\n");
        return 1;
    }
    std::printf("Saved Exhibits/TyreExplosionParticlesProof.png (%ux%u)\n", kImgW, kImgH);
    return 0;
}
