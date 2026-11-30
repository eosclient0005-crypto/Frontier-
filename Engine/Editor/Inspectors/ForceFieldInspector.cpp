/*============================================================================================================================================
                                                          FORCEFIELDINSPECTOR.CPP
============================================================================================================================================*/
// 🧩 Standalone Inspector card for global ForceFields across every engine simulation domain (+Z Up RHR)

#include "Engine/Editor/Inspectors/ForceFieldInspector.h"
#include "Engine/SimulationSpace/ForceFields/ForceFieldRegister.h"
#include "Engine/SimulationSpace/ForceFields/ForceModelRegistry.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>

namespace Frontier
{

float ForceFieldInspector::Construct(
    PixelSpace& Surface, float LeftX, float TopY, float InnerWidth,
    OutlinerRecordEntry& Entry, ForceFieldInstanceData& Instance,
    const PaneInputReading& Input, bool& OutMutated, bool& OutPageSwitched)
{
    static constexpr std::array<const char*, 2u> Pages = {{ "Field", "Channels & Envelope" }};
    float CursorY = InspectorPrimitives::ConstructPageStrip(Surface, LeftX, TopY, InnerWidth, Pages, ActivePage, Input, OutPageSwitched);

    auto& Node = Instance.Node;
    Node.PositionMeters = { Entry.PositionX, Entry.PositionY, Entry.PositionZ };

    if (ActivePage == 0u)
    {
        // Overview KPI metrics
        char StrBuf[32]{};
        char RadBuf[32]{};
        std::snprintf(StrBuf, sizeof(StrBuf), "%.1f", Node.Strength);
        std::snprintf(RadBuf, sizeof(RadBuf), "%.1f", Node.RadiusMeters);
        const auto* ModelDesc = SimulationSpace::ForceFields::FindForceModelByOrdinal(Node.ModelCode);
        const char* ModelName = (ModelDesc != nullptr) ? ModelDesc->DisplayName.data() : "Force Field";
        uint32_t ActiveDomainCount = 0u;
        for (uint32_t Bit = 0u; Bit < 7u; ++Bit)
        {
            if ((Node.TargetChannels & (1u << Bit)) != 0u) ++ActiveDomainCount;
        }
        char ChBuf[32]{};
        std::snprintf(ChBuf, sizeof(ChBuf), "%u / 7", ActiveDomainCount);

        const std::array<InspectorKpiMetricSpec, 4u> Metrics = {{
            { StrBuf, "m/s\xC2\xB2", "STRENGTH" },
            { RadBuf, "m",           "RADIUS"   },
            { ChBuf,  "",            "DOMAINS"  },
            { Node.Enabled ? "ON" : "OFF", "", "ACTIVE" }
        }};
        CursorY = InspectorPrimitives::ConstructKpiMetricGrid(Surface, LeftX, CursorY, InnerWidth, Metrics);

        // Quick switches
        const std::array<InspectorQuickSwitchSpec, 2u> Quick = {{
            { "Field Active", InspectorSwitchSymbol::Wind, Node.Enabled, false },
            { "Gizmo Visible", InspectorSwitchSymbol::Eye, Node.Visible, false }
        }};
        int32_t ClickedSwitch = -1;
        CursorY = InspectorPrimitives::ConstructQuickSwitchSection(Surface, LeftX, CursorY, InnerWidth, Quick, Input, ClickedSwitch);
        if (ClickedSwitch == 0) { Node.Enabled = !Node.Enabled; Entry.VisibilityEnabled = Node.Enabled; OutMutated = true; }
        if (ClickedSwitch == 1) { Node.Visible = !Node.Visible; OutMutated = true; }

        // Force model selector (primary 8 common global presets + cycle stepper via choices)
        static constexpr std::array<const char*, 8u> ModelChoices = {{
            "Wind", "Attract", "Repel", "Vortex", "Turbulence", "Drag", "Pulse", "Jet"
        }};
        uint32_t ModelChoiceIdx = static_cast<uint32_t>(Node.ModelCode);
        if (ModelChoiceIdx >= 8u) ModelChoiceIdx = 0u;
        int32_t ChosenModel = -1;
        CursorY = InspectorPrimitives::ConstructChoiceRow(
            Surface, LeftX, CursorY, InnerWidth, "Force Model", ModelChoices, ModelChoiceIdx, 4u, Input, ChosenModel);
        if (ChosenModel >= 0)
        {
            Node.ModelCode = static_cast<SimulationSpace::ForceFields::ForceModelOrdinal>(ChosenModel);
            OutMutated = true;
        }

        // Falloff curve selector
        static constexpr std::array<const char*, 4u> FalloffChoices = {{
            "Constant", "Linear", "Inverse Sq", "SmoothStep"
        }};
        int32_t ChosenFalloff = -1;
        CursorY = InspectorPrimitives::ConstructChoiceRow(
            Surface, LeftX, CursorY, InnerWidth, "Falloff Curve", FalloffChoices,
            std::min(static_cast<uint32_t>(Node.Falloff), 3u), 4u, Input, ChosenFalloff);
        if (ChosenFalloff >= 0)
        {
            Node.Falloff = static_cast<SimulationSpace::ForceFields::ForceFalloffOrdinal>(ChosenFalloff);
            OutMutated = true;
        }

        // Kinematics section
        const float SecTop = CursorY;
        const float InnerX = LeftX + InspectorMetrics::SectionPadX;
        const float InnerW = InnerWidth - InspectorMetrics::SectionPadX * 2.0f;
        float Y = SecTop + InspectorMetrics::SectionPadTop + 26.0f;
        bool Chg = false;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9101u, "Strength", "m/s\xC2\xB2", "%.2f", -60.0f, 60.0f, Node.Strength, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9102u, "Radius", "m", "%.2f", 0.2f, 150.0f, Node.RadiusMeters, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9103u, "Frequency", "Hz", "%.2f", 0.0f, 12.0f, Node.Frequency, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9104u, "Secondary", "-", "%.2f", 0.0f, 4.0f, Node.Secondary, ActiveDragId, Input, Chg); OutMutated |= Chg;
        Y = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, Y, InnerW, 9105u, "Axis Z (+Z Up)", "-", "%.2f", -1.0f, 1.0f, Node.Direction[2], ActiveDragId, Input, Chg); OutMutated |= Chg;
        InspectorPrimitives::ConstructSectionSurface(Surface, { LeftX, SecTop, InnerWidth, (Y - SecTop) + InspectorMetrics::SectionPadBottom }, ModelName, "GLOBAL");
        CursorY = Y + InspectorMetrics::SectionPadBottom + InspectorMetrics::SectionGap;
    }
    else
    {
        // Target domains (Global ForceFields across ALL engine systems)
        const float SecTop = CursorY;
        const float InnerX = LeftX + InspectorMetrics::SectionPadX;
        const float InnerW = InnerWidth - InspectorMetrics::SectionPadX * 2.0f;
        float Y = SecTop + InspectorMetrics::SectionPadTop + 26.0f;

        auto toggleChannel = [&](const char* Label, SimulationSpace::ForceFields::ForceTargetChannelBits Bit)
        {
            bool Flag = (Node.TargetChannels & static_cast<uint32_t>(Bit)) != 0u;
            bool Chg = false;
            Y = InspectorPrimitives::ConstructToggleFieldRow(Surface, InnerX, Y, InnerW, Label, Flag, Input, Chg);
            if (Chg)
            {
                if (Flag) Node.TargetChannels |= static_cast<uint32_t>(Bit);
                else      Node.TargetChannels &= ~static_cast<uint32_t>(Bit);
                OutMutated = true;
            }
        };
        using Ch = SimulationSpace::ForceFields::ForceTargetChannelBits;
        toggleChannel("Eulerian Fluid & Fire (Gas)", Ch::Gas);
        toggleChannel("Particle Clouds & XPBD",      Ch::Particle);
        toggleChannel("Rigid Bodies & Vehicles",     Ch::Rigid);
        toggleChannel("FEM & Cloth Deformables",     Ch::Deformable);
        toggleChannel("Atmosphere Wind & Clouds",    Ch::Atmosphere);
        toggleChannel("Foliage & Canopy Sway",       Ch::Foliage);
        toggleChannel("Spatial Acoustics",           Ch::Acoustics);
        InspectorPrimitives::ConstructSectionSurface(Surface, { LeftX, SecTop, InnerWidth, (Y - SecTop) + InspectorMetrics::SectionPadBottom }, "Target Simulation Domains", "GLOBAL");
        CursorY = Y + InspectorMetrics::SectionPadBottom + InspectorMetrics::SectionGap;

        // Envelope timing
        const float EnvTop = CursorY;
        float EY = EnvTop + InspectorMetrics::SectionPadTop + 26.0f;
        bool EChg = false;
        EY = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, EY, InnerW, 9110u, "Start Delay", "s", "%.2f", 0.0f, 30.0f, Node.StartTimeSec, ActiveDragId, Input, EChg); OutMutated |= EChg;
        EY = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, EY, InnerW, 9111u, "Duration (0=Inf)", "s", "%.2f", 0.0f, 60.0f, Node.DurationSec, ActiveDragId, Input, EChg); OutMutated |= EChg;
        EY = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, EY, InnerW, 9112u, "Fade Ramp", "s", "%.2f", 0.0f, 5.0f, Node.FadeSec, ActiveDragId, Input, EChg); OutMutated |= EChg;
        EY = InspectorPrimitives::ConstructScalarFieldRow(Surface, InnerX, EY, InnerW, 9113u, "Repeat Period", "s", "%.2f", 0.0f, 30.0f, Node.RepeatSec, ActiveDragId, Input, EChg); OutMutated |= EChg;
        InspectorPrimitives::ConstructSectionSurface(Surface, { LeftX, EnvTop, InnerWidth, (EY - EnvTop) + InspectorMetrics::SectionPadBottom }, "Envelope Timing");
        CursorY = EY + InspectorMetrics::SectionPadBottom + InspectorMetrics::SectionGap;

        static constexpr std::array<const char*, 3u> Tags = {{ "ForceField", "Global", "+Z Up" }};
        CursorY = InspectorPrimitives::ConstructTagsSection(Surface, LeftX, CursorY, InnerWidth, Tags);
        CursorY = InspectorPrimitives::ConstructNotesSection(Surface, LeftX, CursorY, InnerWidth, Entry.AuthorNotes);
    }

    if (OutMutated)
    {
        auto& GlobalReg = SimulationSpace::ForceFields::AccessGlobalForceFieldRegister();
        const std::string NodeId = "inspector-" + std::to_string(Entry.Token.Identifier);
        if (auto* Existing = GlobalReg.FindForceEntry(NodeId))
        {
            Existing->Node = Node;
            Existing->Node.NodeId = NodeId;
        }
        else
        {
            SimulationSpace::ForceFields::ManagedForceEntry NewEntry {};
            NewEntry.Node = Node;
            NewEntry.Node.NodeId = NodeId;
            (void)GlobalReg.AddForceEntry(std::move(NewEntry));
        }
        (void)GlobalReg.PublishEvaluatedReading(0.0, 0ull);
    }

    return CursorY;
}

} // namespace Frontier
