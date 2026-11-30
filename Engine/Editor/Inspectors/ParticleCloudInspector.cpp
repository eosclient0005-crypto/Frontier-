/*============================================================================================================================================
                                                       PARTICLECLOUDINSPECTOR.CPP
============================================================================================================================================*/
// 🧩 Standalone Inspector card for Multi-Cloud GPU Particles, Gated Spatial Hash & Conflict-Colored XPBD

#include "Engine/Editor/Inspectors/ParticleCloudInspector.h"

#include <algorithm>
#include <array>
#include <cstdio>

namespace Frontier
{

float ParticleCloudInspector::Construct(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    OutlinerRecordEntry& Entry, ParticleCloudInstanceData& Instance,
    const PaneInputReading& Input, bool& OutMutated, bool& OutPageSwitched)
{
    static constexpr std::array<const char*, 2u> Pages = {{ "Emission", "Physics & Render" }};
    float CursorY = InspectorPrimitives::ConstructPageStrip(Surface, LeftX, TopY, InnerWidth, Pages, ActivePage, Input, OutPageSwitched);

    auto& P = Instance.Parameters;

    if (ActivePage == 0u)
    {
        char CountBuf[32]{};
        char RateBuf[32]{};
        char LifeBuf[32]{};
        std::snprintf(CountBuf, sizeof(CountBuf), "%u", P.Count);
        std::snprintf(RateBuf, sizeof(RateBuf), "%.0f", P.Rate);
        std::snprintf(LifeBuf, sizeof(LifeBuf), "%.1f", P.Lifetime);

        const std::array<InspectorKpiMetricSpec, 4u> Metrics = {{
            { CountBuf, "pts", "CAPACITY" },
            { RateBuf,  "/s",  "RATE"     },
            { LifeBuf,  "s",   "LIFETIME" },
            { Instance.Enabled ? "ON" : "OFF", "", "SIM" }
        }};
        CursorY = InspectorPrimitives::ConstructKpiMetricGrid(Surface, LeftX, CursorY, InnerWidth, Metrics);

        const std::array<InspectorQuickSwitchSpec, 2u> Quick = {{
            { "Cloud Active",  InspectorSwitchSymbol::Physics, Instance.Enabled,       false },
            { "Cloud Visible", InspectorSwitchSymbol::Eye,     Entry.VisibilityEnabled, false }
        }};
        int32_t Clicked = -1;
        CursorY = InspectorPrimitives::ConstructQuickSwitchSection(Surface, LeftX, CursorY, InnerWidth, Quick, Input, Clicked);
        if (Clicked == 0) { Instance.Enabled = !Instance.Enabled; OutMutated = true; }
        if (Clicked == 1) { Entry.VisibilityEnabled = !Entry.VisibilityEnabled; OutMutated = true; }

        static constexpr std::array<const char*, 8u> ShapeChoices = {{
            "Point", "Sphere", "Box", "Disc", "Ring", "Line", "Grid", "Torus"
        }};
        int32_t ChosenShape = -1;
        CursorY = InspectorPrimitives::ConstructChoiceRow(
            Surface, LeftX, CursorY, InnerWidth, "Emitter Shape", ShapeChoices,
            std::min(static_cast<uint32_t>(P.Shape), 7u), 4u, Input, ChosenShape);
        if (ChosenShape >= 0)
        {
            P.Shape = static_cast<ParticleSpace::ParticleShapeOrdinal>(ChosenShape);
            OutMutated = true;
        }

        const float SecTop = CursorY;
        const float InnerX = LeftX + InspectorMetrics::SectionPadX;
        const float InnerW = InnerWidth - InspectorMetrics::SectionPadX * 2.0f;
        float Y = SecTop + InspectorMetrics::SectionPadTop + 26.0f;
        bool Chg = false;
        float CountF = static_cast<float>(P.Count);
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9301u, "Particle Budget", "pts", "%.0f", 64.0f, 65536.0f, CountF, ActiveDragId, Input, Chg);
        if (Chg) { P.Count = static_cast<uint32_t>(std::clamp(CountF, 64.0f, 65536.0f)); OutMutated = true; }
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9302u, "Emission Rate", "/s", "%.1f", 0.0f, 2000.0f, P.Rate, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9303u, "Lifetime", "s", "%.2f", 0.1f, 30.0f, P.Lifetime, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9304u, "Launch Speed", "m/s", "%.2f", 0.0f, 40.0f, P.Speed, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9305u, "ForceField Gain", "-", "%.2f", 0.0f, 4.0f, P.FieldInfluence, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9306u, "Fluid Gas Coupling", "-", "%.2f", 0.0f, 4.0f, P.GasInfluence, ActiveDragId, Input, Chg); OutMutated |= Chg;
        InspectorPrimitives::ConstructSectionSurface(Surface, { LeftX, SecTop, InnerWidth, (Y - SecTop) + InspectorMetrics::SectionPadBottom }, "Emission & Coupling");
        CursorY = Y + InspectorMetrics::SectionPadBottom + InspectorMetrics::SectionGap;
    }
    else
    {
        const float SecTop = CursorY;
        const float InnerX = LeftX + InspectorMetrics::SectionPadX;
        const float InnerW = InnerWidth - InspectorMetrics::SectionPadX * 2.0f;
        float Y = SecTop + InspectorMetrics::SectionPadTop + 26.0f;
        bool Chg = false;
        Y = InspectorPrimitives::ConstructToggleFieldRow(Surface, InnerX, Y, InnerW, "Rigid Proxy Collisions", Instance.EnableRigidCollisions, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructToggleFieldRow(Surface, InnerX, Y, InnerW, "Spatial Hash Self-Collision", Instance.EnableSpatialHashSelfCollision, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructToggleFieldRow(Surface, InnerX, Y, InnerW, "XPBD Strand/Cloth Solver", Instance.EnableXpbdConstraints, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9310u, "Size Start", "px", "%.2f", 0.25f, 48.0f, P.SizeStart, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9311u, "Gravity", "m/s\xC2\xB2", "%.2f", -20.0f, 30.0f, P.Gravity, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9312u, "Restitution", "-", "%.2f", 0.0f, 1.0f, Instance.Restitution, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9313u, "Friction", "-", "%.2f", 0.0f, 1.0f, Instance.Friction, ActiveDragId, Input, Chg); OutMutated |= Chg;
        InspectorPrimitives::ConstructSectionSurface(Surface, { LeftX, SecTop, InnerWidth, (Y - SecTop) + InspectorMetrics::SectionPadBottom }, "GPU Physics & Material", "MULTI-CLOUD");
        CursorY = Y + InspectorMetrics::SectionPadBottom + InspectorMetrics::SectionGap;

        static constexpr std::array<const char*, 3u> Tags = {{ "ParticleCloud", "MultiCloud", "XPBD" }};
        CursorY = InspectorPrimitives::ConstructTagsSection(Surface, LeftX, CursorY, InnerWidth, Tags);
        CursorY = InspectorPrimitives::ConstructNotesSection(Surface, LeftX, CursorY, InnerWidth, Entry.AuthorNotes);
    }

    return CursorY;
}

} // namespace Frontier
