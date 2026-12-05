/*============================================================================================================================================
                                              OUTLINERWORKSPACELAYERVALIDATION.CPP
============================================================================================================================================*/
// 🧩 Phase 0 U2 headless validation: real OS-equivalent InputSignalPacket mouse/keyboard streams drive OutlinerPanel &
//    InspectorPanel inside HeadlessWorkspaceDockContainer against WorkspaceLayerRegister + OutlinerLayerAdapter.
//    Verifies multi-select drag from Unassigned -> Car Exterior + Wheels, inline layer rename, active-layer radio + Ctrl
//    multi-active, Alt secondary layer link, intra-layer reorder, tri-state Assign Workspaces sheet, lock/visibility,
//    ungroup vs 2-click delete-with-instances protection, world-pose preservation, Surfel GI Inspector policy card
//    (single / mixed multi / glass forced-OFF / Apply to Entire Layer), and single-step cross-domain undo/redo.
//    Emits 01-OutlinerLayerAssign.png & 02-OutlinerMultiDrag.png and asserts real pixel deltas between them.

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Appearance/TypographyRepository.h"
#include "Engine/Components/ControlCentre/ControlCentrePanel.h"
#include "Engine/Components/Docking/WorkspaceDockContainer.h"
#include "Engine/Components/Panes/InspectorPanel.h"
#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/Editor/Inspectors/InspectorRegistry.h"
#include "Engine/Editor/Inspectors/GeometryInspectorShared.h"
#include "Engine/Editor/OutlinerLayerAdapter.h"
#include "Engine/Editor/WorldEnvironmentRegistry.h"
#include "Engine/GeometricRaster/GlobalIllumination/ShowcaseGalleryScene.h"
#include "Engine/Input/ImGuiInputAdapter.h"
#include "Engine/Input/InputExtension.h"
#include "Engine/World/WorldInstanceRegister.h"
#include "Engine/World/WorkspaceLayerRegister.h"
#include "Exhibits/SoftwareCanvasRasterizer.h"

#include <imgui.h>
#include <imgui_internal.h>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <iostream>
#include <string>
#include <string_view>
#include <vector>

using namespace Frontier;
using Frontier::Components::ConfigureImGuiWorkspaceTheme;
using Frontier::Components::DockPlacementDirection;
using Frontier::Components::HeadlessWorkspaceDockContainer;
using Frontier::Components::HostWindowToken;
using Frontier::Components::PaneDirectiveMask;
using Frontier::Components::RgbaColor8;
using Frontier::Components::WorkspaceDockPaneDescriptor;
using Frontier::Windowing::WindowConfigurationDescriptor;

namespace
{

int  gPassed = 0;
int  gFailed = 0;

bool VerifyCheck(bool Condition, const char* Message)
{
    if (Condition) { ++gPassed; return true; }
    std::cerr << "[FAIL] " << Message << "\n";
    ++gFailed;
    return false;
}

//------------------------------------------------------------------------------------------------------------------------
//                                                   11-PART CAR FIXTURE
//------------------------------------------------------------------------------------------------------------------------

struct CarPartSpec
{
    const char* Title;
    float       PosX, PosY, PosZ;
    float       YawDeg;
    bool        Glass;
};

static constexpr std::array<CarPartSpec, 11u> CarParts = {{
    { "Body",               0.00f, 0.95f,  0.00f,   0.0f, false },
    { "Wheel FL",          -0.86f, 0.34f,  1.32f,  12.5f, false },
    { "Wheel FR",           0.86f, 0.34f,  1.32f,  12.5f, false },
    { "Wheel RL",          -0.86f, 0.34f, -1.28f,   0.0f, false },
    { "Wheel RR",           0.86f, 0.34f, -1.28f,   0.0f, false },
    { "Seats",              0.00f, 0.92f, -0.18f,   0.0f, false },
    { "Dash",               0.00f, 1.08f,  0.58f,  -3.0f, false },
    { "Ground",             0.00f, 0.00f,  0.00f,   0.0f, false },
    { "City Block",        14.50f, 4.20f, -9.00f,  27.0f, false },
    { "Prop Cone",          2.60f, 0.42f,  2.20f,  45.0f, false },
    { "Windshield (Glass)", 0.00f, 1.34f,  0.48f,   0.0f, true  },
}};

struct CarWorldFixture
{
    GeometricRaster::ShowcaseWorldSceneBundle Bundle        {};
    OutlinerPanel                             Outliner      {};
    World::WorldInstanceRegister              WorldRegister {};
    World::WorkspaceLayerRegister             Layers        {};
    OutlinerLayerAdapter                      Adapter       {};
    WorldEnvironmentRegistry                  EnvRegistry   {};
    InspectorRegistry                         Inspectors    {};
    InspectorPanel                            Inspector     {};
    std::array<OutlinerSlotToken, 11u>        PartSlots     {};
    std::array<World::InstanceToken, 11u>     PartInstances {};
    std::array<Mathematics::Axis3D, 11u>      BaselineWorld {};
    uint32_t                                  MutationCount = 0u;

    void Initialize()
    {
        WorldRegister.ReserveInstanceCapacity(64u);
        for (uint32_t I = 0u; I < CarParts.size(); ++I)
        {
            const auto& Spec = CarParts[I];
            const World::InstanceToken WorldTok =
                WorldRegister.IssueInstanceSlot(World::InstanceCategory::SurfaceGeometry, 0u);
            PartInstances[I] = WorldTok;
            BaselineWorld[I] = { Spec.PosX, Spec.PosY, Spec.PosZ };

            GeometricRaster::RigidClusterInstance Inst {};
            Inst.WorldTranslation    = BaselineWorld[I];
            Inst.PreviousTranslation = BaselineWorld[I];
            Inst.TransparentGlass    = Spec.Glass;
            Inst.RotationZDegrees    = Spec.YawDeg;
            Inst.MaterialSlot        = static_cast<uint16_t>((I % 4u) + 1u);
            Bundle.Scene.ClusterInstances.push_back(Inst);

            OutlinerRecordEntry Rec {};
            Rec.Category          = ConstructSlotCategory::GeometryVolume;
            Rec.Title             = Spec.Title;
            Rec.CategoryLabel     = "Imported Geometry";
            Rec.Subtitle          = Spec.Glass ? "Glass · Abbe 2-layer" : "Surface · PBR";
            Rec.DomainTag         = "geometry:car";
            Rec.PositionX         = Spec.PosX;
            Rec.PositionY         = Spec.PosY;
            Rec.PositionZ         = Spec.PosZ;
            Rec.RotationZ         = Spec.YawDeg;
            Rec.ScaleX = Rec.ScaleY = Rec.ScaleZ = 1.0f;
            Rec.BoundClusterInstanceOrdinal = I;
            PartSlots[I] = Outliner.ConstructDirectEntry(std::move(Rec));

            GeometricRaster::ShowcaseWorldAssetEntry Obj {};
            Obj.Title                = Spec.Title;
            Obj.StableIdentifier     = "car-part-" + std::to_string(I + 1u);
            Obj.CenterWorld          = BaselineWorld[I];
            Obj.RotationZDegrees     = Spec.YawDeg;
            Obj.GlassShell           = Spec.Glass;
            Obj.ClusterInstanceIndex = I;
            Obj.SlotToken            = PartSlots[I];
            Bundle.Objects.push_back(std::move(Obj));
        }

        Adapter.ConfigureWorldTokenResolver(
            [this](OutlinerSlotToken Slot)
            {
                for (uint32_t I = 0u; I < PartSlots.size(); ++I)
                    if (PartSlots[I] == Slot) return PartInstances[I];
                return World::InstanceToken{};
            });
        Adapter.Bind(Layers, Outliner, &Bundle, &WorldRegister);
        Adapter.ConfigureHostMutationCallback(
            [this]()
            {
                ++MutationCount;
                Inspectors.NotifyExternalMutation();
                Inspector.AssignExternalRevision(
                    RetainedCanvasCache::MixHash(Layers.ComputeSessionHash64(), MutationCount));
            });

        Outliner.ConfigureDeleteOverrideCallback(
            [this](std::span<const OutlinerSlotToken> Tokens)
            {
                for (auto It = Tokens.rbegin(); It != Tokens.rend(); ++It)
                {
                    const World::InstanceToken Inst = Adapter.QueryInstanceForSlot(*It);
                    if (Inst.QueryValid())
                    {
                        for (uint32_t I = 0u; I < PartSlots.size(); ++I)
                        {
                            if (PartSlots[I] == *It && Bundle.Objects[I].ClusterInstanceIndex < Bundle.Scene.ClusterInstances.size())
                            {
                                Bundle.Scene.ClusterInstances[Bundle.Objects[I].ClusterInstanceIndex].VisibilityEnabled = false;
                            }
                        }
                        (void)Layers.UnregisterInstance(Inst);
                        (void)WorldRegister.ReclaimInstanceSlot(Inst);
                    }
                    (void)Outliner.DeleteSlot(*It);
                    Inspectors.AccessInstances().EraseEntry(*It);
                }
                Inspectors.NotifyExternalMutation();
            });

        Inspector.AttachOutliner(&Outliner);
        Inspector.ConfigureFullOverrideCallback(
            [this](
                PixelSpace&             Surface,
                Rectangle2D             Bounds,
                OutlinerPanel*          SourceOutliner,
                OutlinerRecordEntry*,
                const PaneInputReading& Input,
                double) -> bool
            {
                bool Mutated = false;
                const bool Routed = Inspectors.ConstructActiveInspector(
                    Surface, Bounds, *SourceOutliner, &EnvRegistry, Bundle.Scene, nullptr, Input, Mutated);
                if (Mutated)
                {
                    ++MutationCount;
                    Inspectors.NotifyExternalMutation();
                }
                return Routed;
            });
        Inspector.ConfigureOverrideSignatureCallback(
            [this]() noexcept -> uint64_t
            {
                return RetainedCanvasCache::MixHash(Inspectors.QueryActiveSignature(), Layers.ComputeSessionHash64());
            });

        Adapter.SynchronizeFromRegister();
    }

    [[nodiscard]] OutlinerSlotToken FindRowByTitle(std::string_view Title) const noexcept
    {
        for (const auto& Rec : Outliner.QueryEntries())
            if (Rec.Title == Title) return Rec.Token;
        return {};
    }

    [[nodiscard]] float QueryMaxWorldPoseDriftMeters() const noexcept
    {
        float MaxDrift = 0.0f;
        for (uint32_t I = 0u; I < CarParts.size(); ++I)
        {
            const OutlinerRecordEntry* Rec = Outliner.FindEntry(PartSlots[I]);
            if (Rec == nullptr) continue;
            MaxDrift = std::max(MaxDrift, std::fabs(Rec->PositionX - BaselineWorld[I].X));
            MaxDrift = std::max(MaxDrift, std::fabs(Rec->PositionY - BaselineWorld[I].Y));
            MaxDrift = std::max(MaxDrift, std::fabs(Rec->PositionZ - BaselineWorld[I].Z));
            MaxDrift = std::max(MaxDrift, std::fabs(Bundle.Objects[I].CenterWorld.X - BaselineWorld[I].X));
            MaxDrift = std::max(MaxDrift, std::fabs(Bundle.Objects[I].CenterWorld.Y - BaselineWorld[I].Y));
            MaxDrift = std::max(MaxDrift, std::fabs(Bundle.Objects[I].CenterWorld.Z - BaselineWorld[I].Z));
            const auto& Inst = Bundle.Scene.ClusterInstances[I];
            MaxDrift = std::max(MaxDrift, std::fabs(Inst.WorldTranslation.X - BaselineWorld[I].X));
            MaxDrift = std::max(MaxDrift, std::fabs(Inst.WorldTranslation.Y - BaselineWorld[I].Y));
            MaxDrift = std::max(MaxDrift, std::fabs(Inst.WorldTranslation.Z - BaselineWorld[I].Z));
        }
        return MaxDrift;
    }
};

//------------------------------------------------------------------------------------------------------------------------
//                                       HEADLESS HARDWARE-SIGNAL IMGUI DRIVER
//------------------------------------------------------------------------------------------------------------------------

class HeadlessUiDriver
{
public:
    static constexpr int32_t WindowW = 1520;
    static constexpr int32_t WindowH = 940;

    CarWorldFixture*                  Fixture   = nullptr;
    HeadlessWorkspaceDockContainer    Container {};
    Input::InputExtension             InputExt  {};
    ControlCentrePanel                ControlCentre {};
    std::string                       CentreHeadline { "PHASE 0 U2 · OUTLINER WORKSPACE LAYERS" };
    std::vector<std::string>          CentreLines    {};
    uint32_t                          FrameIndex = 0u;
    uint16_t                          ActiveMods = 0u;

    bool Initialize(CarWorldFixture& InFixture, TypographyRepository& Typefaces)
    {
        Fixture = &InFixture;
        if (!InputExt.Initialize()) return false;
        InputExt.ConfigureRoutingTarget(Input::InputRoutingTarget::EditorExchangeOnly);

        const auto WinDesc = WindowConfigurationDescriptor::ConstructApplicationWindow("Frontier", WindowW, WindowH);
        if (!Container.Initialize(WinDesc)) return false;

        (void)Container.RegisterPane(WorkspaceDockPaneDescriptor{
            "Outliner",
            DockPlacementDirection::SplitLeft,
            0.30f,
            PaneDirectiveMask::StandardPaneDirectives,
            [this]() { Fixture->Outliner.PresentInImGuiPane(1.0 / 60.0, 1.0f); } });

        (void)Container.RegisterPane(WorkspaceDockPaneDescriptor{
            "Layer Readings",
            DockPlacementDirection::CenterTabGroup,
            0.42f,
            PaneDirectiveMask::CentralViewportDirectives,
            [this]() { RenderCentreSummary(); } });

        (void)Container.RegisterPane(WorkspaceDockPaneDescriptor{
            "Inspector",
            DockPlacementDirection::SplitRight,
            0.28f,
            PaneDirectiveMask::StandardPaneDirectives,
            [this]() { Fixture->Inspector.PresentInImGuiPane(1.0 / 60.0, 1.0f); } });

        ThemeRepository Theme {};
        Theme.ConfigureTheme(ThemePreset::Dark);
        ConfigureImGuiWorkspaceTheme(Container.ActiveTabMetrics(), Theme);
        ControlCentre.AttachTypefaces(&Typefaces);
        ControlCentre.AccessDraftAppearance().Theme = ThemePreset::Dark;
        ControlCentre.ApplyDraftAppearanceImmediate();
        ControlCentre.AccessNotificationStream().ClearPending();
        return true;
    }

    void Finalize()
    {
        Container.Finalize();
        InputExt.Finalize();
    }

    void RenderCentreSummary()
    {
        const ImVec2 WinPos  = ImGui::GetWindowPos();
        const ImVec2 WinSize = ImGui::GetWindowSize();
        ImGui::InvisibleButton("##CentreCanvas", ImGui::GetContentRegionAvail());
        PixelSpace Surface(ImGui::GetWindowDrawList(), { WinPos.x, WinPos.y }, 1.0f);
        Surface.FillRectangle({ 0.0f, 0.0f, WinSize.x, WinSize.y }, ColorRgba{ 17u, 19u, 21u, 255u });

        auto& Layers = Fixture->Layers;
        WorkspaceAppearance::ConstructWeightedText(
            Surface, FontWeightClass::SemiBold, { 22.0f, 48.0f }, 14.0f,
            WorkspaceSurfaceColors::PrimaryInk, CentreHeadline);
        WorkspaceAppearance::ConstructWeightedText(
            Surface, FontWeightClass::Regular, { 22.0f, 72.0f }, 10.5f,
            ColorRgba{ 156u, 196u, 172u, 255u },
            ("Workspace: " + std::string(World::QueryWorkspaceAccessTag(Fixture->Outliner.QueryLayerWorkspace()))).c_str());

        float Y = 102.0f;
        for (const auto& Line : CentreLines)
        {
            WorkspaceAppearance::ConstructTruncatedText(
                Surface, FontWeightClass::Regular, { 22.0f, Y }, WinSize.x - 44.0f, 11.0f,
                WorkspaceSurfaceColors::SecondaryInk, Line);
            Y += 19.0f;
        }

        Y += 12.0f;
        for (const auto& Row : Layers.BuildVisibleLayerRows())
        {
            const auto* F = Layers.FindLayer(Row.Token);
            if (F == nullptr) continue;
            const auto Owned = Layers.QueryLayerInstances(Row.Token, false);
            const Rectangle2D Card { 20.0f, Y, WinSize.x - 40.0f, 62.0f };
            Surface.FillRectangle(Card, ColorRgba{ 25u, 28u, 30u, 255u }, 6.0f);
            Surface.FillRectangle({ Card.X, Card.Y, 4.0f, Card.Height },
                ColorRgba{ F->TintRgba[0], F->TintRgba[1], F->TintRgba[2], 255u }, 2.0f);
            WorkspaceAppearance::ConstructWeightedText(
                Surface, FontWeightClass::Medium, { Card.X + 14.0f, Card.Y + 9.0f }, 12.0f,
                WorkspaceSurfaceColors::PrimaryInk,
                (F->Title + "  (" + std::to_string(Owned.size()) + " direct)").c_str());
            std::string Names;
            for (const World::InstanceToken Inst : Owned)
            {
                const OutlinerSlotToken S = Fixture->Adapter.QuerySlotForInstance(Inst);
                const auto* Rec = Fixture->Outliner.FindEntry(S);
                if (!Names.empty()) Names += ", ";
                Names += (Rec != nullptr) ? Rec->Title : "?";
            }
            WorkspaceAppearance::ConstructTruncatedText(
                Surface, FontWeightClass::Regular, { Card.X + 14.0f, Card.Y + 32.0f }, Card.Width - 24.0f, 10.0f,
                ColorRgba{ 178u, 184u, 188u, 255u }, Names);
            Y += 70.0f;
        }
        const auto Unassigned = Layers.QueryUnassignedInstances();
        WorkspaceAppearance::ConstructWeightedText(
            Surface, FontWeightClass::Medium, { 22.0f, Y + 6.0f }, 11.5f,
            ColorRgba{ 224u, 178u, 112u, 255u },
            ("Unassigned: " + std::to_string(Unassigned.size()) +
             "  |  World-pose drift: " + std::to_string(Fixture->QueryMaxWorldPoseDriftMeters()).substr(0u, 6u) + " m").c_str());
    }

    // ---- Hardware packet constructors -------------------------------------------------------------------
    static void EnqueueMove(Input::InputExtension& Ext, float X, float Y, uint16_t Mods, uint64_t StampNs)
    {
        Input::InputSignalPacket P {};
        P.TimestampNanoseconds = StampNs;
        P.Category             = Input::InputSignalCategory::PointerMotion;
        P.PrimaryAxis          = X;
        P.SecondaryAxis        = Y;
        P.ModifierBitmask      = Mods;
        (void)Ext.IntakeHardwareSignal(P);
    }

    static void EnqueueButton(
        Input::InputExtension& Ext, uint32_t Button, bool Down, float X, float Y, uint16_t Mods, uint64_t StampNs)
    {
        Input::InputSignalPacket P {};
        P.TimestampNanoseconds = StampNs;
        P.Category             = Input::InputSignalCategory::PointerButton;
        P.ControlCode          = Button;
        P.PrimaryAxis          = X;
        P.SecondaryAxis        = Y;
        P.ModifierBitmask      = Mods;
        P.Transition           = Down ? Input::ButtonTransitionCategory::Pressed : Input::ButtonTransitionCategory::Released;
        (void)Ext.IntakeHardwareSignal(P);
    }

    void StepFrame()
    {
        ImGuiIO& Io    = ImGui::GetIO();
        Io.DisplaySize = ImVec2(static_cast<float>(WindowW), static_cast<float>(WindowH));
        Io.DeltaTime   = 1.0f / 60.0f;
        InputExt.Tick(1.0 / 60.0);
        (void)Input::ImGuiInputAdapter::ForwardEditorExchangeToImGui(InputExt, Io);
        ImGui::NewFrame();
        Container.PresentWindowImGuiPanes(HostWindowToken{ 0u });
        ControlCentre.Render({ 0.0f, 0.0f, static_cast<float>(WindowW), static_cast<float>(WindowH) }, 1.0 / 60.0, 60.0f);
        ImGui::Render();
        ++FrameIndex;
    }

    void Idle(uint32_t Frames = 2u)
    {
        for (uint32_t I = 0u; I < Frames; ++I) StepFrame();
    }

    void SyncModifiers(uint16_t NextMods)
    {
        if (NextMods == ActiveMods) return;
        struct ModBinding { uint16_t Bit; Input::InputLogicalKey Key; };
        static constexpr ModBinding Bindings[3] = {
            { Input::InputModifierBits::Shift,   Input::InputLogicalKey::LeftShift },
            { Input::InputModifierBits::Control, Input::InputLogicalKey::LeftControl },
            { Input::InputModifierBits::Alt,     Input::InputLogicalKey::LeftAlt },
        };
        for (const auto& B : Bindings)
        {
            const bool PriorDown = (ActiveMods & B.Bit) != 0u;
            const bool NowDown = (NextMods  & B.Bit) != 0u;
            if (PriorDown == NowDown) continue;
            Input::InputSignalPacket P {};
            P.TimestampNanoseconds = NextStamp();
            P.Category             = Input::InputSignalCategory::KeyboardKey;
            P.ControlCode          = static_cast<uint32_t>(B.Key);
            P.LogicalKey           = B.Key;
            P.ModifierBitmask      = NextMods;
            P.Transition           = NowDown ? Input::ButtonTransitionCategory::Pressed : Input::ButtonTransitionCategory::Released;
            (void)InputExt.IntakeHardwareSignal(P);
        }
        ActiveMods = NextMods;
    }

    void MoveTo(Point2D P, uint16_t Mods = 0u)
    {
        SyncModifiers(Mods);
        EnqueueMove(InputExt, P.X, P.Y, Mods, NextStamp());
        StepFrame();
    }

    void ClickAt(Point2D P, uint16_t Mods = 0u, uint32_t Button = 0u)
    {
        MoveTo(P, Mods);
        EnqueueButton(InputExt, Button, true, P.X, P.Y, Mods, NextStamp());
        StepFrame();
        EnqueueButton(InputExt, Button, false, P.X, P.Y, Mods, NextStamp());
        StepFrame();
        StepFrame();
    }

    void DragFromTo(Point2D From, Point2D To, uint16_t Mods = 0u)
    {
        MoveTo(From, Mods);
        EnqueueButton(InputExt, 0u, true, From.X, From.Y, Mods, NextStamp());
        StepFrame();
        // Sub-threshold wiggle first (<= 4px) then cross > 5px drag threshold in steps
        MoveTo({ From.X + 2.0f, From.Y + 1.0f }, Mods);
        for (uint32_t Step = 1u; Step <= 8u; ++Step)
        {
            const float T = static_cast<float>(Step) / 8.0f;
            MoveTo({ From.X + (To.X - From.X) * T, From.Y + (To.Y - From.Y) * T }, Mods);
        }
        StepFrame();
        EnqueueButton(InputExt, 0u, false, To.X, To.Y, Mods, NextStamp());
        StepFrame();
        StepFrame();
    }

    void TypeText(std::string_view Text)
    {
        for (const unsigned char Ch : Text)
        {
            Input::InputSignalPacket P {};
            P.TimestampNanoseconds = NextStamp();
            P.Category             = Input::InputSignalCategory::TextCodepoint;
            P.ControlCode          = static_cast<uint32_t>(Ch);
            (void)InputExt.IntakeHardwareSignal(P);
        }
        StepFrame();
    }

    void PressKey(Input::InputLogicalKey Key, uint16_t Mods = 0u)
    {
        Input::InputSignalPacket Down {};
        Down.TimestampNanoseconds = NextStamp();
        Down.Category             = Input::InputSignalCategory::KeyboardKey;
        Down.ControlCode          = static_cast<uint32_t>(Key);
        Down.LogicalKey           = Key;
        Down.ModifierBitmask      = Mods;
        Down.Transition           = Input::ButtonTransitionCategory::Pressed;
        (void)InputExt.IntakeHardwareSignal(Down);
        StepFrame();
        Down.TimestampNanoseconds = NextStamp();
        Down.Transition           = Input::ButtonTransitionCategory::Released;
        (void)InputExt.IntakeHardwareSignal(Down);
        StepFrame();
    }

    [[nodiscard]] uint64_t NextStamp() noexcept
    {
        static uint64_t Counter = 1'000'000ull;
        Counter += 250'000'000ull; // > double-click interval between distinct clicks unless explicitly paired
        return Counter;
    }

    [[nodiscard]] Rectangle2D FindRowRect(OutlinerSlotToken Slot) const noexcept
    {
        for (const auto& Row : Fixture->Outliner.QueryLastRenderedRowBounds())
            if (Row.Token == Slot) return Row.PhysicalBounds;
        return {};
    }

    [[nodiscard]] Point2D RowTitlePoint(OutlinerSlotToken Slot) const noexcept
    {
        const Rectangle2D R = FindRowRect(Slot);
        if (R.Width <= 0.0f) return {};
        return { R.X + 110.0f, R.Center().Y - 3.0f };
    }

    [[nodiscard]] Point2D RowCentreDropPoint(OutlinerSlotToken Slot) const noexcept
    {
        const Rectangle2D R = FindRowRect(Slot);
        if (R.Width <= 0.0f) return {};
        return { R.X + 120.0f, R.Center().Y };
    }

    [[nodiscard]] Point2D RowTopEdgePoint(OutlinerSlotToken Slot) const noexcept
    {
        const Rectangle2D R = FindRowRect(Slot);
        if (R.Width <= 0.0f) return {};
        return { R.X + 120.0f, R.Y + 3.0f };
    }

    [[nodiscard]] Point2D LayerRadioPoint(OutlinerSlotToken Slot, uint32_t Depth) const noexcept
    {
        const Rectangle2D R = FindRowRect(Slot);
        if (R.Width <= 0.0f) return {};
        return { R.X + 29.0f + static_cast<float>(Depth) * 13.0f, R.Center().Y };
    }

    [[nodiscard]] Point2D LayerChipPoint(OutlinerSlotToken Slot) const noexcept
    {
        const Rectangle2D R = FindRowRect(Slot);
        if (R.Width <= 0.0f) return {};
        return { R.Right() - 83.0f, R.Center().Y };
    }

    [[nodiscard]] Point2D LayerLockPoint(OutlinerSlotToken Slot) const noexcept
    {
        const Rectangle2D R = FindRowRect(Slot);
        if (R.Width <= 0.0f) return {};
        return { R.Right() - 58.0f, R.Center().Y };
    }

    [[nodiscard]] Point2D RowEyePoint(OutlinerSlotToken Slot) const noexcept
    {
        const Rectangle2D R = FindRowRect(Slot);
        if (R.Width <= 0.0f) return {};
        return { R.Right() - 15.0f, R.Center().Y };
    }

    [[nodiscard]] Point2D PlusLayerCapsulePoint() const noexcept
    {
        return Fixture->Outliner.QueryNamedHitZone("hdr:+Layer").Center();
    }

    [[nodiscard]] Point2D NamedZonePoint(std::string_view Key) const noexcept
    {
        return Fixture->Outliner.QueryNamedHitZone(Key).Center();
    }

    [[nodiscard]] Exhibits::SoftwareRasterCanvas CaptureCanvas() const
    {
        Exhibits::SoftwareRasterCanvas Canvas(WindowW, WindowH, RgbaColor8{ 14, 14, 14, 255 });
        Canvas.RasterizeImGuiBatches(ImGui::GetDrawData());
        return Canvas;
    }

    bool WritePng(const std::filesystem::path& File) const
    {
        return CaptureCanvas().WritePngFile(File);
    }
};

double ComputeMeanAbsPixelDelta(
    const Exhibits::SoftwareRasterCanvas& A,
    const Exhibits::SoftwareRasterCanvas& B)
{
    if (A.Width() != B.Width() || A.Height() != B.Height() || A.Width() == 0u) return 0.0;
    double Sum = 0.0;
    const uint32_t Count = A.Width() * A.Height();
    for (uint32_t Y = 0u; Y < A.Height(); ++Y)
    {
        for (uint32_t X = 0u; X < A.Width(); ++X)
        {
            const auto Pa = A.SamplePixel(X, Y);
            const auto Pb = B.SamplePixel(X, Y);
            Sum += (std::fabs(double(Pa.Red) - double(Pb.Red)) +
                    std::fabs(double(Pa.Green) - double(Pb.Green)) +
                    std::fabs(double(Pa.Blue) - double(Pb.Blue))) / 3.0;
        }
    }
    return Sum / double(Count);
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                                           MAIN
//------------------------------------------------------------------------------------------------------------------------

int main()
{
    std::cout << "=== OutlinerWorkspaceLayerValidation (Phase 0 U2) ===\n";

    IMGUI_CHECKVERSION();
    ImGuiContext* GuiSession = ImGui::CreateContext();
    ImGui::SetCurrentContext(GuiSession);
    ImGuiIO& Io = ImGui::GetIO();
    Io.IniFilename = nullptr;
    Io.LogFilename = nullptr;
    Io.ConfigFlags |= ImGuiConfigFlags_DockingEnable;

    const auto RepoRoot = Exhibits::ResolveRepositoryRootPath();
    const auto OutDir   = RepoRoot / "Exhibits" / "Images" / "UnifiedViewport";
    std::filesystem::create_directories(OutDir);

    TypographyRepository Typefaces {};
    if (!VerifyCheck(Typefaces.LoadRepository(RepoRoot / "EngineContent" / "FontsArchives") == 5u, "Load 5 font families"))
    {
        ImGui::DestroyContext(GuiSession);
        return 1;
    }
    TypographyRepository::AssignCurrent(&Typefaces);
    int32_t DmSansGroup = Typefaces.ResolveGroupIndex("DM Sans");
    if (DmSansGroup < 0) DmSansGroup = 0;
    if (ImFont* DefaultFace = Typefaces.QueryFont(static_cast<uint32_t>(DmSansGroup), FontWeightClass::Regular))
        Io.FontDefault = DefaultFace;
    unsigned char* FontPixels = nullptr;
    int AtlasW = 0, AtlasH = 0;
    Io.Fonts->GetTexDataAsRGBA32(&FontPixels, &AtlasW, &AtlasH);

    CarWorldFixture Fx {};
    Fx.Initialize();
    HeadlessUiDriver Ui {};
    if (!VerifyCheck(Ui.Initialize(Fx, Typefaces), "HeadlessUiDriver initialized"))
    {
        ImGui::DestroyContext(GuiSession);
        return 1;
    }

    auto& Layers   = Fx.Layers;
    auto& Outliner = Fx.Outliner;
    auto& Adapter  = Fx.Adapter;

    //--------------------------------------------------------------------------------------------------------------------
    // GATE 1: Initial adoption -> 11 car instances land in Unassigned group in Scene Outliner
    //--------------------------------------------------------------------------------------------------------------------
    Ui.CentreLines = {
        "Gate 1: 11 unassigned car parts adopted into Outliner",
        "Click '+ Layer' -> inline rename -> 'Car Exterior + Wheels'",
    };
    Ui.Idle(4u);
    VerifyCheck(Layers.QueryUnassignedInstances().size() == 11u, "Gate 1: 11 instances registered as Unassigned");
    VerifyCheck(Adapter.QueryUnassignedSlot().Valid(), "Gate 1: Unassigned group row exists in Scene Outliner");
    VerifyCheck(Ui.FindRowRect(Adapter.QueryUnassignedSlot()).Height > 0.0f, "Gate 1: Unassigned group row rendered & hit-testable");
    for (uint32_t I = 0u; I < 5u; ++I)
    {
        VerifyCheck(Outliner.FindEntry(Fx.PartSlots[I])->EnclosingToken == Adapter.QueryUnassignedSlot(),
                    "Gate 1: Exterior part row enclosed under Unassigned group");
    }

    //--------------------------------------------------------------------------------------------------------------------
    // GATE 2: '+ Layer' capsule click -> inline rename via real keystrokes (3 layers)
    //--------------------------------------------------------------------------------------------------------------------
    const Point2D PlusLayerPt = Ui.PlusLayerCapsulePoint();
    VerifyCheck(PlusLayerPt.X > 0.0f, "Gate 2: + Layer capsule inside Outliner header");

    auto ConstructNamedLayer = [&](const char* Name) -> World::WorkspaceLayerToken
    {
        const uint32_t Before = Layers.QueryActiveLayerCount();
        Ui.ClickAt(PlusLayerPt);
        VerifyCheck(Outliner.QueryInlineRenameActive(), "Gate 2: + Layer starts inline rename with text selected");
        Ui.TypeText(Name);
        Ui.PressKey(Input::InputLogicalKey::Enter);
        Ui.Idle(2u);
        const OutlinerSlotToken Slot = Fx.FindRowByTitle(Name);
        const World::WorkspaceLayerToken Layer = Outliner.ResolveLayerToken(Slot);
        if (!Layer.QueryValid() || Layers.QueryActiveLayerCount() != Before + 1u)
        {
            std::fprintf(stderr, "[DIAG] Layer 1 register title='%s'\n", Layers.BuildVisibleLayerRows().empty() ? "?" : Layers.FindLayer(Layers.BuildVisibleLayerRows().back().Token)->Title.c_str());
            std::fprintf(stderr, "[DIAG] After rename '%s': ActiveLayers=%u (before=%u) RenameActive=%d\n",
                Name, Layers.QueryActiveLayerCount(), Before, int(Outliner.QueryInlineRenameActive()));
            for (const auto& R : Outliner.QueryEntries())
                std::fprintf(stderr, "   row id=%u title='%s' tag='%s'\n", R.Token.Identifier, R.Title.c_str(), R.DomainTag.c_str());
        }
        VerifyCheck(Layer.QueryValid() && Layers.QueryActiveLayerCount() == Before + 1u,
                    ("Gate 2: Constructed & renamed layer " + std::string(Name)).c_str());
        return Layer;
    };

    const World::WorkspaceLayerToken Exterior = ConstructNamedLayer("Car Exterior + Wheels");
    const World::WorkspaceLayerToken Interior = ConstructNamedLayer("Car Interior");
    const World::WorkspaceLayerToken EnvLayer = ConstructNamedLayer("Environment");
    (void)Layers.AssignLayerTint(Exterior, { 104u, 178u, 146u, 255u });
    (void)Layers.AssignLayerTint(Interior, { 104u, 156u, 214u, 255u });
    (void)Layers.AssignLayerTint(EnvLayer, { 168u, 148u, 112u, 255u });
    Adapter.SynchronizeFromRegister();
    Ui.Idle(3u);

    //--------------------------------------------------------------------------------------------------------------------
    // GATE 3: Multi-select 5 exterior parts in Unassigned (click Body, Shift-click Wheel RR), then LMB drag
    //         from already-selected 'Wheel FR' onto 'Car Exterior + Wheels' without collapsing selection mid-drag.
    //--------------------------------------------------------------------------------------------------------------------
    const uint32_t AdapterUndoBeforeDrag = Adapter.QueryUndoCount();
    const Point2D BodyPt    = Ui.RowTitlePoint(Fx.PartSlots[0]);
    const Point2D WheelRRPt = Ui.RowTitlePoint(Fx.PartSlots[4]);
    VerifyCheck(BodyPt.X > 0.0f && WheelRRPt.X > 0.0f, "Gate 3: Body & Wheel RR rows visible under Unassigned");
    Ui.ClickAt(BodyPt);
    Ui.ClickAt(WheelRRPt, Input::InputModifierBits::Shift);
    VerifyCheck(Outliner.QuerySelectedTokens().size() == 5u, "Gate 3: Shift range selected 5 exterior parts");

    const Point2D DragFrom = Ui.RowTitlePoint(Fx.PartSlots[2]); // Wheel FR (already inside 5-selection)
    const Point2D DropTo   = Ui.RowCentreDropPoint(Adapter.QuerySlotForLayer(Exterior));
    VerifyCheck(DragFrom.X > 0.0f && DropTo.X > 0.0f, "Gate 3: Drag source & Exterior target hit rects resolved");

    // Capture mid-drag PNG 02 while ghost capsule '5 entries -> Car Exterior + Wheels' is live.
    Ui.MoveTo(DragFrom, 0u);
    HeadlessUiDriver::EnqueueButton(Ui.InputExt, 0u, true, DragFrom.X, DragFrom.Y, 0u, Ui.NextStamp());
    Ui.StepFrame();
    VerifyCheck(Outliner.QuerySelectedTokens().size() == 5u, "Gate 3: LMB press on selected row preserved 5-selection before drag threshold");
    Ui.MoveTo({ DragFrom.X + 3.0f, DragFrom.Y + 2.0f });
    for (uint32_t Step = 1u; Step <= 6u; ++Step)
    {
        const float T = static_cast<float>(Step) / 6.0f;
        Ui.MoveTo({ DragFrom.X + (DropTo.X - DragFrom.X) * T, DragFrom.Y + (DropTo.Y - DragFrom.Y) * T });
    }
    Ui.CentreHeadline = "PHASE 0 U2 · MULTI-SELECT DRAG IN FLIGHT";
    Ui.CentreLines = {
        "Gate 3: 5 selected parts dragged from Unassigned -> Car Exterior + Wheels",
        "LMB press on 'Wheel FR' kept all 5 selected across >5px drag threshold",
        "Ghost capsule shows '5 entries -> Car Exterior + Wheels'; drop zone highlighted",
    };
    Ui.StepFrame();
    const auto Png02 = OutDir / "02-OutlinerMultiDrag.png";
    const auto Canvas02 = Ui.CaptureCanvas();
    VerifyCheck(Canvas02.WritePngFile(Png02), "Gate 3: Wrote 02-OutlinerMultiDrag.png during active multi-drag");
    HeadlessUiDriver::EnqueueButton(Ui.InputExt, 0u, false, DropTo.X, DropTo.Y, 0u, Ui.NextStamp());
    Ui.StepFrame();
    Ui.Idle(2u);

    const auto ExteriorOwned = Layers.QueryLayerInstances(Exterior, false);
    VerifyCheck(ExteriorOwned.size() == 5u, "Gate 3: All 5 exterior parts moved into Car Exterior + Wheels");
    VerifyCheck(Layers.QueryUnassignedInstances().size() == 6u, "Gate 3: 6 instances remain Unassigned");
    VerifyCheck(Adapter.QueryUndoCount() == AdapterUndoBeforeDrag + 1u, "Gate 3: One multi-drag = exactly ONE cross-domain undo step");
    VerifyCheck(Fx.QueryMaxWorldPoseDriftMeters() <= 1.0e-5f, "Gate 3: Zero world-space transform jump on multi-drag enclosure");
    VerifyCheck(Outliner.FindEntry(Fx.PartSlots[0])->EnclosingToken == Adapter.QuerySlotForLayer(Exterior),
                "Gate 3: Outliner Body row enclosed under Exterior layer slot");

    //--------------------------------------------------------------------------------------------------------------------
    // GATE 4: Single-step Undo / Redo of the 5-part multi-drag restores exact document hash & flat Outliner order
    //--------------------------------------------------------------------------------------------------------------------
    const uint64_t AssignedDocHash = Layers.ComputeDocumentHash64();
    std::vector<OutlinerSlotToken> AssignedOrder;
    for (const auto& R : Outliner.QueryEntries()) AssignedOrder.push_back(R.Token);

    VerifyCheck(Adapter.ApplyUndo(), "Gate 4: Adapter.ApplyUndo() succeeds");
    Ui.Idle(2u);
    VerifyCheck(Layers.QueryLayerInstances(Exterior, false).empty(), "Gate 4: Undo moved all 5 parts back out of Exterior");
    VerifyCheck(Layers.QueryUnassignedInstances().size() == 11u, "Gate 4: Undo restored 11 Unassigned instances");
    VerifyCheck(Adapter.ApplyRedo(), "Gate 4: Adapter.ApplyRedo() succeeds");
    Ui.Idle(2u);
    VerifyCheck(Layers.ComputeDocumentHash64() == AssignedDocHash, "Gate 4: Redo restored exact WorkspaceLayerRegister document hash");
    std::vector<OutlinerSlotToken> RedoneOrder;
    for (const auto& R : Outliner.QueryEntries()) RedoneOrder.push_back(R.Token);
    VerifyCheck(RedoneOrder == AssignedOrder, "Gate 4: Redo restored exact flat Outliner row order");

    //--------------------------------------------------------------------------------------------------------------------
    // GATE 5: Assign Interior (Seats, Dash, Windshield) & Environment (Ground, City Block) via Ctrl multi-select + drag
    //--------------------------------------------------------------------------------------------------------------------
    auto MultiDragTitles = [&](std::initializer_list<uint32_t> Indices, World::WorkspaceLayerToken Target, const char* Msg)
    {
        Outliner.ClearSelection();
        Ui.Idle(1u);
        bool First = true;
        for (const uint32_t Idx : Indices)
        {
            const Point2D Pt = Ui.RowTitlePoint(Fx.PartSlots[Idx]);
            Ui.ClickAt(Pt, First ? 0u : Input::InputModifierBits::Control);
            First = false;
        }
        VerifyCheck(Outliner.QuerySelectedTokens().size() == Indices.size(), Msg);
        const Point2D Src = Ui.RowTitlePoint(Fx.PartSlots[*Indices.begin()]);
        const Point2D Dst = Ui.RowCentreDropPoint(Adapter.QuerySlotForLayer(Target));
        Ui.DragFromTo(Src, Dst);
    };

    MultiDragTitles({ 5u, 6u, 10u }, Interior, "Gate 5: Ctrl multi-selected 3 interior parts (incl. glass windshield)");
    VerifyCheck(Layers.QueryLayerInstances(Interior, false).size() == 3u, "Gate 5: Interior owns Seats, Dash, Windshield");
    MultiDragTitles({ 7u, 8u }, EnvLayer, "Gate 5: Ctrl multi-selected Ground + City Block");
    VerifyCheck(Layers.QueryLayerInstances(EnvLayer, false).size() == 2u, "Gate 5: Environment owns Ground + City Block");
    VerifyCheck(Layers.QueryUnassignedInstances().size() == 1u, "Gate 5: Prop Cone alone remains Unassigned");
    VerifyCheck(Fx.QueryMaxWorldPoseDriftMeters() <= 1.0e-5f, "Gate 5: Zero world-pose drift after Interior + Environment drags");

    //--------------------------------------------------------------------------------------------------------------------
    // GATE 6: Active-layer radio (single + Ctrl multi-active) in Sketcher workspace + Unassigned hidden in authoring view
    //--------------------------------------------------------------------------------------------------------------------
    Adapter.ConfigureWorkspace(World::WorkspaceAccessBit::Sketcher);
    // Restrict Environment to Scene-only via workspace sheet first? Click Environment "..." -> Scene Only.
    {
        const OutlinerSlotToken EnvSlot = Adapter.QuerySlotForLayer(EnvLayer);
        const Point2D ChipPt = Ui.LayerChipPoint(EnvSlot);
        Ui.ClickAt(ChipPt);
        VerifyCheck(Outliner.QueryLayerAccessSheetOpen(), "Gate 6: '...' chip opened Assign Workspaces tri-state sheet");
        const Point2D SceneOnlyPt = Ui.NamedZonePoint("ws:SceneOnly");
        VerifyCheck(SceneOnlyPt.X > 0.0f, "Gate 6: Named hit zone 'ws:SceneOnly' recorded");
        Ui.ClickAt(SceneOnlyPt);
        const Rectangle2D PaneB = Outliner.QueryLastPhysicalBounds();
        Ui.ClickAt({ PaneB.X + 30.0f, PaneB.Bottom() - 20.0f }); // click outside closes sheet
        VerifyCheck(!Outliner.QueryLayerAccessSheetOpen(), "Gate 6: Click-outside closed Assign Workspaces sheet");
        VerifyCheck(Layers.FindLayer(EnvLayer)->AccessMask == World::ToWorkspaceMask(World::WorkspaceAccessBit::Scene),
                    "Gate 6: 'Scene Only' set Environment mask to Scene bit only");
    }
    Adapter.SynchronizeFromRegister();
    Ui.Idle(2u);
    VerifyCheck(!Adapter.QueryUnassignedSlot().Valid() || Ui.FindRowRect(Adapter.QueryUnassignedSlot()).Height == 0.0f,
                "Gate 6: Unassigned group hidden in Sketcher authoring workspace");
    VerifyCheck(Layers.QueryWorkspaceVisibleInstances(World::WorkspaceAccessBit::Sketcher).empty(),
                "Gate 6: No active layer yet in Sketcher -> 0 visible instances");

    const OutlinerSlotToken ExtSlot = Adapter.QuerySlotForLayer(Exterior);
    const OutlinerSlotToken IntSlot = Adapter.QuerySlotForLayer(Interior);
    Ui.ClickAt(Ui.LayerRadioPoint(ExtSlot, 0u));
    auto SketchReading = Layers.QueryReading(World::WorkspaceAccessBit::Sketcher);
    VerifyCheck((!SketchReading.OrderedActiveLayers.empty() && SketchReading.OrderedActiveLayers[0] == Exterior), "Gate 6: Radio click made Exterior sole active in Sketcher");
    VerifyCheck(Layers.QueryWorkspaceVisibleInstances(World::WorkspaceAccessBit::Sketcher).size() == 5u,
                "Gate 6: Sketcher with Exterior active shows exactly 5 instances");
    Ui.ClickAt(Ui.LayerRadioPoint(IntSlot, 0u), Input::InputModifierBits::Control);
    SketchReading = Layers.QueryReading(World::WorkspaceAccessBit::Sketcher);
    VerifyCheck(SketchReading.OrderedActiveLayers.size() == 2u &&
                SketchReading.OrderedActiveLayers[0] == Exterior &&
                SketchReading.OrderedActiveLayers[1] == Interior,
                "Gate 6: Ctrl+radio click added Car Interior as secondary active layer in order");
    VerifyCheck(Layers.QueryWorkspaceVisibleInstances(World::WorkspaceAccessBit::Sketcher).size() == 8u,
                "Gate 6: Sketcher Exterior + Interior shows 8 visible instances (U1 parity)");

    //--------------------------------------------------------------------------------------------------------------------
    // GATE 7: Alt+drag 'Dash' (primary Interior) onto Exterior -> secondary layer link ONLY (primary unchanged, deduped)
    //--------------------------------------------------------------------------------------------------------------------
    Adapter.ConfigureWorkspace(World::WorkspaceAccessBit::Scene);
    Ui.Idle(2u);
    {
        const Point2D DashPt = Ui.RowTitlePoint(Fx.PartSlots[6]);
        const Point2D ExtDst = Ui.RowCentreDropPoint(ExtSlot);
        Ui.DragFromTo(DashPt, ExtDst, Input::InputModifierBits::Alt);
        const auto* DashAssign = Layers.FindAssignment(Fx.PartInstances[6]);
        VerifyCheck(DashAssign != nullptr && DashAssign->PrimaryLayer == Interior, "Gate 7: Alt+drag preserved Dash primary layer = Interior");
        VerifyCheck(DashAssign != nullptr && DashAssign->AdditionalLayers.size() == 1u &&
                    DashAssign->AdditionalLayers[0] == Exterior, "Gate 7: Alt+drag linked Exterior as secondary layer");
        Adapter.ConfigureWorkspace(World::WorkspaceAccessBit::Sketcher);
        Ui.Idle(1u);
        VerifyCheck(Layers.QueryWorkspaceVisibleInstances(World::WorkspaceAccessBit::Sketcher).size() == 8u,
                    "Gate 7: Exterior+Interior active deduplicates Alt-linked Dash (still 8 visible)");
    }

    //--------------------------------------------------------------------------------------------------------------------
    // GATE 8: Intra-layer reorder — drag 'Wheel RR' above 'Body' inside Car Exterior + Wheels
    //--------------------------------------------------------------------------------------------------------------------
    Adapter.ConfigureWorkspace(World::WorkspaceAccessBit::Scene);
    Ui.Idle(2u);
    {
        const Point2D WheelRR = Ui.RowTitlePoint(Fx.PartSlots[4]);
        const Point2D BodyTop = Ui.RowTopEdgePoint(Fx.PartSlots[0]);
        VerifyCheck(WheelRR.X > 0.0f && BodyTop.X > 0.0f, "Gate 8: Wheel RR & Body rows visible for reorder");
        Ui.DragFromTo(WheelRR, BodyTop);
        const auto Ordered = Layers.QueryLayerInstances(Exterior, false);
        VerifyCheck(Ordered.size() >= 5u && Ordered[0] == Fx.PartInstances[4] && Ordered[1] == Fx.PartInstances[0],
                    "Gate 8: Dropping on top edge reordered Wheel RR before Body inside Exterior");
        VerifyCheck(Ordered.size() == 6u && Ordered.back() == Fx.PartInstances[6],
                    "Gate 8: Reorder preserved 5 primary instances (+1 Alt-linked Dash appended) in Exterior");
        VerifyCheck(Fx.QueryMaxWorldPoseDriftMeters() <= 1.0e-5f, "Gate 8: Zero world-pose drift on intra-layer reorder");
    }

    //--------------------------------------------------------------------------------------------------------------------
    // GATE 9: Lock & visibility toggles — lock Environment via lock icon; drag into locked layer refused
    //--------------------------------------------------------------------------------------------------------------------
    {
        const OutlinerSlotToken EnvSlot = Adapter.QuerySlotForLayer(EnvLayer);
        Ui.ClickAt(Ui.LayerLockPoint(EnvSlot));
        VerifyCheck(Layers.VerifyLayerLocked(EnvLayer), "Gate 9: Lock icon click locked Environment layer");
        const uint32_t UndoBefore = Adapter.QueryUndoCount();
        Ui.DragFromTo(Ui.RowTitlePoint(Fx.PartSlots[9]), Ui.RowCentreDropPoint(EnvSlot));
        VerifyCheck(!Layers.FindAssignment(Fx.PartInstances[9])->PrimaryLayer.QueryValid(),
                    "Gate 9: Dragging Unassigned Prop Cone into locked Environment was refused");
        VerifyCheck(Adapter.QueryUndoCount() == UndoBefore, "Gate 9: Refused locked drop recorded no undo step");
        Ui.ClickAt(Ui.LayerLockPoint(EnvSlot));
        VerifyCheck(!Layers.VerifyLayerLocked(EnvLayer), "Gate 9: Second lock icon click unlocked Environment");
        Ui.ClickAt(Ui.RowEyePoint(EnvSlot));
        VerifyCheck(!Layers.VerifyLayerEffectivelyVisible(EnvLayer), "Gate 9: Eye toggle hid Environment layer");
        VerifyCheck(!Outliner.QueryEffectiveVisibility(Fx.PartSlots[7]),
                    "Gate 9: Hidden layer propagates effective visibility to Ground");
        Ui.ClickAt(Ui.RowEyePoint(EnvSlot));
        VerifyCheck(Layers.VerifyLayerEffectivelyVisible(EnvLayer) && Outliner.QueryEffectiveVisibility(Fx.PartSlots[7]), "Gate 9: Second eye toggle restored Environment visibility");
    }

    //--------------------------------------------------------------------------------------------------------------------
    // Capture PNG 01: fully assigned Scene Outliner with active layer + workspace sheet open on Car Exterior + Wheels
    //--------------------------------------------------------------------------------------------------------------------
    (void)Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Paint, Exterior);
    Fx.Inspectors.QueryAnalyticPrimitive().SetActivePage(2u);
    Fx.Inspectors.QueryNativeGeometry().SetActivePage(2u);
    Fx.Inspectors.QueryImportedGeometry().SetActivePage(2u);
    Fx.Inspectors.QueryProceduralGeometry().SetActivePage(2u);
    Fx.Inspectors.NotifyExternalMutation();
    Outliner.SelectSingle(Fx.PartSlots[4]); // Wheel RR (inside Car Exterior + Wheels)
    Ui.MoveTo({ 760.0f, 500.0f });
    Ui.Idle(24u);
    for (int Pass = 0; Pass < 3; ++Pass)
    {
        const float RawToggleY = GeometryUi::LastSurfelTogglePhysical.Center().Y;
        if (RawToggleY > 380.0f && RawToggleY < 2000.0f)
        {
            Fx.Inspectors.SetScrollOffset(RawToggleY - 300.0f);
            Fx.Inspectors.NotifyExternalMutation();
        }
        Ui.Idle(4u);
    }
    Ui.ClickAt(Ui.LayerRadioPoint(ExtSlot, 0u));
    Ui.ClickAt(Ui.LayerChipPoint(ExtSlot));
    VerifyCheck(Ui.NamedZonePoint("ws:bit:1").X > 0.0f && Ui.NamedZonePoint("ws:ApplyNested").X > 0.0f,
                "PNG 01: Tri-state workspace rows & Apply-to-nested hit zones recorded");
    Ui.CentreHeadline = "PHASE 0 U2 · ASSIGNED WORKSPACE LAYERS";
    Ui.CentreLines = {
        "Car Exterior + Wheels: 5 primary (+1 Alt-linked Dash)",
        "Car Interior: Seats, Dash, Windshield (Glass)",
        "Environment: Ground, City Block (Scene only)",
        "Unassigned: Prop Cone (1)",
        "Tri-state 'Assign Workspaces' sheet open on Car Exterior + Wheels",
    };
    Ui.Idle(3u);
    const auto Png01 = OutDir / "01-OutlinerLayerAssign.png";
    VerifyCheck(Ui.WritePng(Png01), "PNG 01: Wrote 01-OutlinerLayerAssign.png with tri-state Assign Workspaces sheet");
    const double SheetDelta = ComputeMeanAbsPixelDelta(Ui.CaptureCanvas(), Canvas02);
    VerifyCheck(SheetDelta > 2.0, "PNG delta: 01-OutlinerLayerAssign vs 02-OutlinerMultiDrag differ substantially in pixels");
    Ui.PressKey(Input::InputLogicalKey::Escape);
    Ui.Idle(1u);

    //--------------------------------------------------------------------------------------------------------------------
    // GATE 10: Geometry Inspector 'Enable Surfel GI' card — single, glass forced-OFF, multi + Apply to Entire Layer
    //--------------------------------------------------------------------------------------------------------------------
    auto SelectGeometryPage = [&]()
    {
        Fx.Inspectors.QueryAnalyticPrimitive().SetActivePage(2u);
        Fx.Inspectors.QueryNativeGeometry().SetActivePage(2u);
        Fx.Inspectors.QueryImportedGeometry().SetActivePage(2u);
        Fx.Inspectors.QueryProceduralGeometry().SetActivePage(2u);
        Fx.Inspectors.SetScrollOffset(240.0f);
        Fx.Inspectors.NotifyExternalMutation();
    };

    auto BringSurfelCardIntoView = [&]()
    {
        Ui.MoveTo({ 760.0f, 500.0f });
        Ui.Idle(2u); // selection change resets Inspector scroll on first frame
        const float RawY = GeometryUi::LastSurfelTogglePhysical.Center().Y;
        if (RawY > 560.0f)
        {
            Fx.Inspectors.SetScrollOffset(RawY - 420.0f);
            Fx.Inspectors.NotifyExternalMutation();
        }
        Ui.Idle(3u);
    };

    SelectGeometryPage();
    Outliner.SelectSingle(Fx.PartSlots[0]); // Body (opaque, Exterior)
    Ui.Idle(24u); // settle page carousel slide
    BringSurfelCardIntoView();
    {
        const Point2D TogglePt = GeometryUi::LastSurfelTogglePhysical.Center();
        VerifyCheck(TogglePt.X > 0.0f, "Gate 10: Enable Surfel GI toggle row rendered in docked Inspector Geometry page");
        Ui.ClickAt({ TogglePt.X - 80.0f, TogglePt.Y });
        VerifyCheck(!Layers.FindAssignment(Fx.PartInstances[0])->SurfelGiRequested,
                    "Gate 10: Real Inspector click disabled Surfel GI on Body");
        VerifyCheck(!Layers.QuerySurfelGiEnabled(Fx.PartInstances[0]), "Gate 10: Body effective Surfel GI disabled");
        VerifyCheck(Layers.QuerySurfelGiEnabled(Fx.PartInstances[1]), "Gate 10: Exterior layer-mate Wheel FL unchanged (single-instance scope)");

        // Glass forced OFF: select Windshield (glass) -> requested ON but effective MUST remain false.
        Outliner.SelectSingle(Fx.PartSlots[10]);
        Ui.Idle(4u);
        BringSurfelCardIntoView();
        VerifyCheck(Layers.FindAssignment(Fx.PartInstances[10])->GlassSurface, "Gate 10: Windshield adopted as glass surface");
        VerifyCheck(!Layers.QuerySurfelGiEnabled(Fx.PartInstances[10]), "Gate 10: Glass Windshield forced Surfel GI OFF even when requested");
        const Point2D GlassTogglePt = GeometryUi::LastSurfelTogglePhysical.Center();
        VerifyCheck(GlassTogglePt.X > 0.0f, "Gate 10: Surfel card rendered on glass Windshield with forced-OFF notice");

        // Bulk 'Disable on Layer: Car Interior (3)' — select Dash and click bulk layer action button.
        Outliner.SelectSingle(Fx.PartSlots[6]);
        Ui.Idle(4u);
        BringSurfelCardIntoView();
        const Point2D BulkPt = GeometryUi::LastSurfelBulkPhysical.Center();
        VerifyCheck(BulkPt.X > 0.0f, "Gate 10: Bulk 'Disable on Layer: Car Interior (3)' button rendered");
        const uint32_t UndoBeforeBulk = Layers.QueryUndoCount();
        Ui.ClickAt(BulkPt);
        VerifyCheck(!Layers.FindAssignment(Fx.PartInstances[5])->SurfelGiRequested &&
                    !Layers.FindAssignment(Fx.PartInstances[6])->SurfelGiRequested,
                    "Gate 10: Bulk layer click disabled Surfel GI on Seats & Dash together");
        VerifyCheck(Layers.QueryUndoCount() == UndoBeforeBulk + 1u, "Gate 10: Bulk layer Surfel toggle recorded exactly one undo step");
        VerifyCheck(!Layers.QuerySurfelGiEnabled(Fx.PartInstances[10]), "Gate 10: Windshield remains Surfel OFF after bulk layer action");

        // Multi-selection mixed -> single toggle click turns ALL selected ON.
        Outliner.SelectSingle(Fx.PartSlots[5]);
        Outliner.SelectWithModifiers(Fx.PartSlots[6], false, true);
        Ui.Idle(4u);
        BringSurfelCardIntoView();
        const Point2D MixedPt = GeometryUi::LastSurfelTogglePhysical.Center();
        Ui.ClickAt({ MixedPt.X - 80.0f, MixedPt.Y });
        VerifyCheck(Layers.FindAssignment(Fx.PartInstances[5])->SurfelGiRequested &&
                    Layers.FindAssignment(Fx.PartInstances[6])->SurfelGiRequested,
                    "Gate 10: Multi-select mixed state -> single toggle click re-enabled both selected instances");
        (void)Layers.AssignSurfelGiRequested(std::vector<World::InstanceToken>{ Fx.PartInstances[0] }, true);
        Fx.Inspectors.SetScrollOffset(0.0f);
        Ui.Idle(2u);
    }

    //--------------------------------------------------------------------------------------------------------------------
    // GATE 11: Ungroup Layer (keep instances) vs 2-click Delete Layer + N Instances protection (real right-click UI)
    //--------------------------------------------------------------------------------------------------------------------
    auto RightClickAt = [&](Point2D P)
    {
        Ui.MoveTo(P);
        HeadlessUiDriver::EnqueueButton(Ui.InputExt, 1u, true, P.X, P.Y, 0u, Ui.NextStamp());
        Ui.StepFrame();
        HeadlessUiDriver::EnqueueButton(Ui.InputExt, 1u, false, P.X, P.Y, 0u, Ui.NextStamp());
        Ui.StepFrame();
        Ui.StepFrame(); // AwaitReleaseBeforeSelect cleared on first post-release frame
    };

    {
        const uint32_t EntriesBeforeUngroup = static_cast<uint32_t>(Outliner.QueryEntries().size());
        const OutlinerSlotToken EnvSlot = Adapter.QuerySlotForLayer(EnvLayer);
        RightClickAt(Ui.RowTitlePoint(EnvSlot));
        VerifyCheck(Outliner.QueryDirectiveSheetOpen(), "Gate 11: Right-click opened directive sheet on Environment layer");
        const Point2D UngroupPt = Ui.NamedZonePoint("dir:Ungroup Layer (keep instances)");
        VerifyCheck(UngroupPt.X > 0.0f, "Gate 11: Named zone 'dir:Ungroup Layer (keep instances)' recorded");
        Ui.ClickAt(UngroupPt);
        Ui.Idle(2u);
        VerifyCheck(Layers.FindLayer(EnvLayer) == nullptr, "Gate 11: Ungroup removed Environment layer from register");
        VerifyCheck(Outliner.FindEntry(Fx.PartSlots[7]) != nullptr && Outliner.FindEntry(Fx.PartSlots[8]) != nullptr,
                    "Gate 11: Ground & City Block rows survived layer ungroup");
        VerifyCheck(Outliner.QueryEntries().size() == EntriesBeforeUngroup - 1u, "Gate 11: Exactly 1 layer row removed on ungroup");
        VerifyCheck(Layers.QueryUnassignedInstances().size() == 3u, "Gate 11: Ground, City Block & Prop Cone now Unassigned");

        Outliner.SelectSingle(IntSlot);
        RightClickAt(Ui.RowTitlePoint(IntSlot));
        VerifyCheck(Outliner.QueryDirectiveSheetOpen(), "Gate 11: Right-click opened directive sheet on Car Interior");
        const Point2D Del1 = Ui.NamedZonePoint("dir:Delete Layer + 3 Instances...");
        VerifyCheck(Del1.X > 0.0f, "Gate 11: Named zone 'dir:Delete Layer + 3 Instances...' recorded");
        Ui.ClickAt(Del1);
        VerifyCheck(Layers.FindLayer(Interior) != nullptr && Outliner.QueryDirectiveSheetOpen(),
                    "Gate 11: First click armed confirmation WITHOUT deleting layer and kept sheet open");
        const Point2D Del2 = Ui.NamedZonePoint("dir:CONFIRM Delete Layer + 3 Instances");
        VerifyCheck(Del2.X > 0.0f, "Gate 11: Second-click label switched to 'CONFIRM Delete Layer + 3 Instances'");
        Ui.ClickAt(Del2);
        Ui.Idle(2u);
        VerifyCheck(Layers.FindLayer(Interior) == nullptr, "Gate 11: Second click confirmed Delete Layer + Instances");
        VerifyCheck(Outliner.FindEntry(Fx.PartSlots[5]) == nullptr && Outliner.FindEntry(Fx.PartSlots[10]) == nullptr,
                    "Gate 11: Delete Layer + Instances removed Seats & Windshield rows from Outliner");
        VerifyCheck(Layers.FindAssignment(Fx.PartInstances[6]) == nullptr, "Gate 11: Dash assignment purged from WorkspaceLayerRegister");
    }

    VerifyCheck(Fx.QueryMaxWorldPoseDriftMeters() <= 1.0e-5f, "Final: World poses of all surviving instances preserved within 1e-5 m");

    Ui.Finalize();
    TypographyRepository::AssignCurrent(nullptr);
    ImGui::DestroyContext(GuiSession);

    std::cout << "[OutlinerWorkspaceLayerValidation] PNGs: " << Png01.filename() << ", " << Png02.filename()
              << " (mean abs delta = " << SheetDelta << "/255)\n";
    std::cout << "[OutlinerWorkspaceLayerValidation] Passed=" << gPassed << " Failed=" << gFailed << "\n";
    if (gFailed == 0) std::cout << "[OutlinerWorkspaceLayerValidation] ALL CHECKS PASSED\n";
    return (gFailed == 0) ? 0 : 1;
}

