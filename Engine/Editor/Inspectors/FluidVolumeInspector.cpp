/*============================================================================================================================================
                                                          FLUIDVOLUMEINSPECTOR.CPP
============================================================================================================================================*/
// 🧩 Standalone Inspector card for World-Space Toroidal & Eulerian Fluid Simulation Volumes

#include "Engine/Editor/Inspectors/FluidVolumeInspector.h"

#include <algorithm>
#include <array>
#include <cstdio>

namespace Frontier
{

float FluidVolumeInspector::Construct(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    OutlinerRecordEntry& Entry, FluidVolumeInstanceData& Instance,
    const PaneInputReading& Input, bool& OutMutated, bool& OutPageSwitched)
{
    static constexpr std::array<const char*, 2u> Pages = {{ "Simulation", "Optics & Fire" }};
    float CursorY = InspectorPrimitives::ConstructPageStrip(Surface, LeftX, TopY, InnerWidth, Pages, ActivePage, Input, OutPageSwitched);

    auto& Region = Instance.Region;
    auto& Optics = Instance.Optics;

    if (ActivePage == 0u)
    {
        const auto Spec = SimulationSpace::Fluid::QueryFluidGradeSpec(Region.QualityGrade);
        char CellBuf[32]{};
        char ResBuf[32]{};
        char SweepBuf[32]{};
        std::snprintf(CellBuf, sizeof(CellBuf), "%.2f", Region.CellSizeMeters);
        std::snprintf(ResBuf, sizeof(ResBuf), "%ux%u", Spec.ThermoExtent[0], Spec.ThermoExtent[2]);
        std::snprintf(SweepBuf, sizeof(SweepBuf), "%u", Region.PressureIterations);

        const std::array<InspectorKpiMetricSpec, 4u> Metrics = {{
            { CellBuf,  "m",      "CELL H"   },
            { ResBuf,   "vox",    "THERMO"   },
            { SweepBuf, "sweeps", "PRESSURE" },
            { Instance.Enabled ? "ON" : "OFF", "", "SOLVER" }
        }};
        CursorY = InspectorPrimitives::ConstructKpiMetricGrid(Surface, LeftX, CursorY, InnerWidth, Metrics);

        const std::array<InspectorQuickSwitchSpec, 2u> Quick = {{
            { "Fluid Solver", InspectorSwitchSymbol::Wind, Instance.Enabled, false },
            { "Show Bounds",  InspectorSwitchSymbol::Cube, Entry.VisibilityEnabled, false }
        }};
        int32_t Clicked = -1;
        CursorY = InspectorPrimitives::ConstructQuickSwitchSection(Surface, LeftX, CursorY, InnerWidth, Quick, Input, Clicked);
        if (Clicked == 0) { Instance.Enabled = !Instance.Enabled; OutMutated = true; }
        if (Clicked == 1) { Entry.VisibilityEnabled = !Entry.VisibilityEnabled; OutMutated = true; }

        static constexpr std::array<const char*, 3u> TopoChoices = {{ "Fixed", "Infinite", "Toroidal" }};
        int32_t ChosenTopo = -1;
        CursorY = InspectorPrimitives::ConstructChoiceRow(
            Surface, LeftX, CursorY, InnerWidth, "Grid Topology", TopoChoices,
            static_cast<uint32_t>(Region.GridTopology), 3u, Input, ChosenTopo);
        if (ChosenTopo >= 0)
        {
            Region.GridTopology = static_cast<SimulationSpace::Fluid::FluidGridTopologyOrdinal>(ChosenTopo);
            SimulationSpace::Fluid::ResolveFluidRegionGrid(Region);
            OutMutated = true;
        }

        static constexpr std::array<const char*, 4u> GradeChoices = {{ "Low", "Medium", "High", "Ultra" }};
        int32_t ChosenGrade = -1;
        CursorY = InspectorPrimitives::ConstructChoiceRow(
            Surface, LeftX, CursorY, InnerWidth, "Quality Grade", GradeChoices,
            static_cast<uint32_t>(Region.QualityGrade), 4u, Input, ChosenGrade);
        if (ChosenGrade >= 0)
        {
            Region.QualityGrade = static_cast<SimulationSpace::Fluid::FluidQualityGradeOrdinal>(ChosenGrade);
            SimulationSpace::Fluid::ResolveFluidRegionGrid(Region);
            OutMutated = true;
        }

        const float SecTop = CursorY;
        const float InnerX = LeftX + InspectorMetrics::SectionPadX;
        const float InnerW = InnerWidth - InspectorMetrics::SectionPadX * 2.0f;
        float Y = SecTop + InspectorMetrics::SectionPadTop + 26.0f;
        bool Chg = false;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9201u, "Buoyancy (+Z)", "m/s\xC2\xB2", "%.2f", 0.0f, 12.0f, Optics.Buoyancy, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9202u, "Smoke Weight", "-", "%.2f", 0.0f, 4.0f, Optics.SmokeWeight, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9203u, "Vorticity", "-", "%.2f", 0.0f, 10.0f, Optics.Vorticity, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9204u, "Curl Turbulence", "-", "%.2f", 0.0f, 3.0f, Optics.CurlTurbulence, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9205u, "Force Response", "s", "%.2f", 0.05f, 5.0f, Optics.ForceResponseSeconds, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9206u, "Floor Z", "m", "%.2f", -20.0f, 20.0f, Region.FloorHeightMeters, ActiveDragId, Input, Chg); OutMutated |= Chg;
        InspectorPrimitives::ConstructSectionSurface(Surface, { LeftX, SecTop, InnerWidth, (Y - SecTop) + InspectorMetrics::SectionPadBottom }, "Fluid Dynamics", "+Z UP");
        CursorY = Y + InspectorMetrics::SectionPadBottom + InspectorMetrics::SectionGap;
    }
    else
    {
        const float SecTop = CursorY;
        const float InnerX = LeftX + InspectorMetrics::SectionPadX;
        const float InnerW = InnerWidth - InspectorMetrics::SectionPadX * 2.0f;
        float Y = SecTop + InspectorMetrics::SectionPadTop + 26.0f;
        bool Chg = false;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9210u, "Smoke Extinction", "1/m", "%.2f", 0.1f, 12.0f, Optics.SmokeExtinction, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9211u, "Smoke Albedo", "-", "%.2f", 0.05f, 0.99f, Optics.SmokeAlbedo, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9212u, "Soot Extinction", "1/m", "%.2f", 0.1f, 12.0f, Optics.SootExtinction, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9213u, "Multi-Scatter", "-", "%.2f", 0.0f, 1.5f, Optics.MultiScatter, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9214u, "Anisotropy (g)", "-", "%.2f", -0.8f, 0.9f, Optics.AnisotropyG, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9215u, "Flame Scale", "x", "%.1f", 0.0f, 200.0f, Optics.FlameScale, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9216u, "Fire Light Gain", "x", "%.2f", 0.0f, 4.0f, Optics.FireLightScale, ActiveDragId, Input, Chg); OutMutated |= Chg;
        InspectorPrimitives::ConstructSectionSurface(Surface, { LeftX, SecTop, InnerWidth, (Y - SecTop) + InspectorMetrics::SectionPadBottom }, "Volumetric Scattering & Blackbody", "GTX LIGHT");
        CursorY = Y + InspectorMetrics::SectionPadBottom + InspectorMetrics::SectionGap;

        static constexpr std::array<const char*, 3u> Tags = {{ "FluidVolume", "Toroidal", "PreLit" }};
        CursorY = InspectorPrimitives::ConstructTagsSection(Surface, LeftX, CursorY, InnerWidth, Tags);
        CursorY = InspectorPrimitives::ConstructNotesSection(Surface, LeftX, CursorY, InnerWidth, Entry.AuthorNotes);
    }

    return CursorY;
}

} // namespace Frontier
