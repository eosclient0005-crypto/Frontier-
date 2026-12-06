/*============================================================================================================================================
                                                 UNIFIEDWORKSPACEVIEWPORTHOST.CPP
============================================================================================================================================*/

#include "Engine/Lifecycle/UnifiedWorkspaceViewportHost.h"
#include "Engine/Editor/OutlinerLayerAdapter.h"
#include "Engine/Lifecycle/EditorLifecycle.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/Components/Panes/InspectorPanel.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/Components/Controls/DropdownSelector.h"
#include "Engine/Components/Overlays/ToolDeckRepository.h"

#include <imgui.h>

#include <algorithm>
#include <cmath>
#include <cstring>

namespace
{

[[nodiscard]] uint64_t HashFractureRecipe(const Frontier::Workspaces::Fracture::FractureWorkspaceSession& S) noexcept
{
    uint64_t H = 1469598103934665603ull;
    auto Mix = [&H](uint64_t V) noexcept { H = (H ^ V) * 1099511628211ull; };
    auto MixF = [&Mix](double V) noexcept { uint64_t B = 0ull; std::memcpy(&B, &V, sizeof(double)); Mix(B); };
    Mix(S.ActivePresetIndex);
    Mix(static_cast<uint64_t>(S.SolidCategory));
    Mix(static_cast<uint64_t>(S.SolverMethod));
    Mix(static_cast<uint64_t>(S.ExecutionMode));
    Mix(static_cast<uint64_t>(S.MethodMode));
    for (unsigned char C : S.MaterialId) Mix(C);
    for (unsigned char C : S.SurfaceMaterialId) Mix(C);
    Mix(S.Seed);
    Mix(S.FragmentCeiling);
    MixF(S.ImpactEnergyJ);
    MixF(S.ImpactRadiusM);
    Mix(S.DirModeCustom ? 1u : 0u);
    MixF(S.DirYawDeg);
    MixF(S.DirPitchDeg);
    MixF(S.MinFragmentSpanM);
    MixF(S.GrainAngleDeg);
    MixF(S.BondStrengthScale);
    Mix(S.NeedleRejection ? 1u : 0u);
    Mix(S.ClosedCaps ? 1u : 0u);
    Mix(S.QualityFans ? 1u : 0u);
    Mix(S.ExactNormals ? 1u : 0u);
    return H;
}

} // namespace

namespace Frontier::Lifecycle
{

World::WorkspaceAccessBit QueryWorkspaceAccessBit(EditorAuthoringWorkspace Workspace) noexcept
{
    switch (Workspace)
    {
        case EditorAuthoringWorkspace::Scene:     return World::WorkspaceAccessBit::Scene;
        case EditorAuthoringWorkspace::Sketcher:  return World::WorkspaceAccessBit::Sketcher;
        case EditorAuthoringWorkspace::Uv:        return World::WorkspaceAccessBit::Uv;
        case EditorAuthoringWorkspace::Paint:     return World::WorkspaceAccessBit::Paint;
        case EditorAuthoringWorkspace::Material:  return World::WorkspaceAccessBit::Material;
        case EditorAuthoringWorkspace::Bake:      return World::WorkspaceAccessBit::Bake;
        case EditorAuthoringWorkspace::Fracture:  return World::WorkspaceAccessBit::Fracture;
        case EditorAuthoringWorkspace::Component: return World::WorkspaceAccessBit::Component;
    }
    return World::WorkspaceAccessBit::Scene;
}

ToolDeckHostSurface QueryToolDeckHostForWorkspace(EditorAuthoringWorkspace Workspace) noexcept
{
    switch (Workspace)
    {
        case EditorAuthoringWorkspace::Scene:     return ToolDeckHostSurface::WorldEditor;
        case EditorAuthoringWorkspace::Sketcher:  return ToolDeckHostSurface::Sketcher;
        case EditorAuthoringWorkspace::Uv:        return ToolDeckHostSurface::Uv;
        case EditorAuthoringWorkspace::Paint:     return ToolDeckHostSurface::TexturePaint;
        case EditorAuthoringWorkspace::Material:  return ToolDeckHostSurface::Material;
        case EditorAuthoringWorkspace::Bake:      return ToolDeckHostSurface::Baking;
        case EditorAuthoringWorkspace::Fracture:  return ToolDeckHostSurface::Fracture;
        case EditorAuthoringWorkspace::Component: return ToolDeckHostSurface::ComponentEditor;
    }
    return ToolDeckHostSurface::WorldEditor;
}

std::optional<EditorAuthoringWorkspace> ResolveAuthoringWorkspaceForKey(std::string_view Key) noexcept
{
    if (Key == "Scene")           return EditorAuthoringWorkspace::Scene;
    if (Key == "Sketcher")        return EditorAuthoringWorkspace::Sketcher;
    if (Key == "UV")              return EditorAuthoringWorkspace::Uv;
    if (Key == "Paint")           return EditorAuthoringWorkspace::Paint;
    if (Key == "Material")        return EditorAuthoringWorkspace::Material;
    if (Key == "Bake")            return EditorAuthoringWorkspace::Bake;
    if (Key == "Fracture")        return EditorAuthoringWorkspace::Fracture;
    if (Key == "ComponentEditor") return EditorAuthoringWorkspace::Component;
    return std::nullopt;
}

std::optional<EditorAuthoringWorkspace> ResolveAuthoringWorkspaceForHost(ToolDeckHostSurface Surface) noexcept
{
    if (const ToolDeckWorkspaceEntry* Entry = ToolDeckRepository::FindWorkspaceForHost(Surface); Entry != nullptr)
    {
        return ResolveAuthoringWorkspaceForKey(Entry->Key);
    }
    return std::nullopt;
}

UnifiedWorkspaceViewportHost::UnifiedWorkspaceViewportHost()
{
    // Retire the standalone UV sample immediately: unified UV starts empty until a scene layer is activated.
    UvAdapter.AccessUvSession().AdoptScenePolygonNetwork({}, "Empty Active Layer", {}, false);
    UvInspectorPane.AttachSession(&UvAdapter.AccessUvSession());
    PaintInspectorPane.AttachSession(&PaintAdapter.AccessSession());
    BakeInspectorPane.AttachSession(&BakeAdapter.AccessSession());
    MaterialOutlinerPane.AttachSession(&MaterialAdapter.AccessSession());
    MaterialInspectorPane.AttachSession(&MaterialAdapter.AccessSession(), &MaterialOutlinerPane);
}

void UnifiedWorkspaceViewportHost::ApplyContextToAdapters() noexcept
{
    for (Workspaces::Shared::WorkspaceCanvasAdapter* Adapter :
         { static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&SketchAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&UvAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&PaintAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&MaterialAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&BakeAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&ComponentAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&FractureAdapter) })
    {
        Adapter->Bind(HostContext);
    }
}

void UnifiedWorkspaceViewportHost::Bind(const Workspaces::Shared::WorkspaceCanvasHostContext& Context) noexcept
{
    RawHostContext = Context;
    HostContext    = Context;
    HostContext.WorldEditedSink = [this](uint64_t SafeTick)
    {
        ++AdapterWorldEditCount;
        if (RawHostContext.WorldEditedSink)
        {
            RawHostContext.WorldEditedSink(SafeTick);
        }
    };
    ApplyContextToAdapters();
    for (Workspaces::Shared::WorkspaceCanvasAdapter* Adapter :
         { static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&SketchAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&UvAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&PaintAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&MaterialAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&BakeAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&ComponentAdapter),
           static_cast<Workspaces::Shared::WorkspaceCanvasAdapter*>(&FractureAdapter) })
    {
        Adapter->ResetWorldBindings();
    }
}

void UnifiedWorkspaceViewportHost::RebindWorldBundle(GeometricRaster::ShowcaseWorldSceneBundle* Bundle) noexcept
{
    if (Bundle == RawHostContext.Bundle)
    {
        return;
    }
    RawHostContext.Bundle = Bundle;
    Bind(RawHostContext);
}

Workspaces::Shared::WorkspaceCanvasAdapter* UnifiedWorkspaceViewportHost::ResolveAdapter(EditorAuthoringWorkspace Workspace) noexcept
{
    switch (Workspace)
    {
        case EditorAuthoringWorkspace::Sketcher:  return &SketchAdapter;
        case EditorAuthoringWorkspace::Uv:        return &UvAdapter;
        case EditorAuthoringWorkspace::Paint:     return &PaintAdapter;
        case EditorAuthoringWorkspace::Material:  return &MaterialAdapter;
        case EditorAuthoringWorkspace::Bake:      return &BakeAdapter;
        case EditorAuthoringWorkspace::Component: return &ComponentAdapter;
        case EditorAuthoringWorkspace::Fracture:  return &FractureAdapter;
        case EditorAuthoringWorkspace::Scene:     return nullptr;
    }
    return nullptr;
}

void UnifiedWorkspaceViewportHost::EnterWorkspace(
    EditorAuthoringWorkspace       Workspace,
    World::WorkspaceLayerRegister& Layers,
    OutlinerLayerAdapter&          LayerAdapter,
    ViewportPanel&                 Viewport)
{
    ++WorkspaceSwitchCount;
    const World::WorkspaceAccessBit Bit = QueryWorkspaceAccessBit(Workspace);
    LayerAdapter.ConfigureWorkspace(Bit);

    if (Workspace != EditorAuthoringWorkspace::Scene)
    {
        // Ensure an honest active layer: prefer current selection's compatible layer, then first compatible layer.
        auto Reading = Layers.QueryReading(Bit);
        const bool AnyCompatibleActive = std::any_of(
            Reading.OrderedActiveLayers.begin(), Reading.OrderedActiveLayers.end(),
            [&](World::WorkspaceLayerToken Token)
            {
                const auto* Layer = Layers.FindLayer(Token);
                return Layer != nullptr && (Layer->AccessMask & World::ToWorkspaceMask(Bit)) != 0u;
            });
        if (!AnyCompatibleActive)
        {
            std::vector<World::InstanceToken> SelectionInstances {};
            if (HostContext.Outliner != nullptr && HostContext.InstanceResolver)
            {
                for (const OutlinerSlotToken Slot : HostContext.Outliner->QuerySelectedTokens())
                {
                    const World::InstanceToken Inst = HostContext.InstanceResolver(Slot);
                    if (Inst.QueryValid()) SelectionInstances.push_back(Inst);
                }
            }
            if (!Layers.AutoActivateFromSceneSelection(Bit, SelectionInstances))
            {
                (void)Layers.AutoActivateFirstCompatibleLayer(Bit);
            }
        }
    }

    HostContext.SharedToolDeck = &Viewport.AccessToolShelf();
    ApplyContextToAdapters();
    ActiveAdapter = ResolveAdapter(Workspace);
    auto& Display = Viewport.AccessDisplaySettings();
    if (ActiveAdapter != nullptr)
    {
        const auto ReadingNow = Layers.QueryReading(Bit);
        ActiveAdapter->ActivateReading(ReadingNow);
        ObservedReadingRevision = ReadingNow.ReadingRevision;
        ActiveAdapter->ApplyDefaultShading(Display);
        ActiveAdapter->NotifyObservedRenderEngine(Display.RenderEngineIndex);
    }
    else
    {
        ObservedReadingRevision = ~0ull;
        // Scene default: Surfel GI PBR over the unfiltered world.
        Display.RenderEngineIndex = static_cast<uint32_t>(GeometricRaster::WorldRenderEngine::SurfelGi);
        Display.DebugChannelIndex = 0u;
    }
    Viewport.AccessToolShelf().ConfigureActiveHost(QueryToolDeckHostForWorkspace(Workspace));
    ConfigureWorkspaceConstructChrome(Workspace, Viewport);
    if (Workspace == EditorAuthoringWorkspace::Sketcher)
    {
        auto* SketchAd = &SketchAdapter;
        Viewport.ConfigureWorkspaceDebugOptionSink([SketchAd](uint32_t OptionIndex) -> bool
        {
            if (SketchAd == nullptr) return false;
            SketchAd->AssignCadDebugOption(OptionIndex);
            return true;
        });
    }
    else
    {
        Viewport.ConfigureWorkspaceDebugOptionSink({});
    }
}

void UnifiedWorkspaceViewportHost::Tick(ViewportPanel& Viewport)
{
    if (ActiveAdapter == nullptr)
    {
        return;
    }
    if (HostContext.Layers != nullptr)
    {
        const auto ReadingNow = HostContext.Layers->QueryReading(ActiveAdapter->QueryWorkspaceBit());
        if (ReadingNow.ReadingRevision != ObservedReadingRevision)
        {
            ActiveAdapter->ActivateReading(ReadingNow);
            ObservedReadingRevision = ReadingNow.ReadingRevision;
        }
    }
    ActiveAdapter->NotifyObservedRenderEngine(Viewport.QueryDisplaySettings().RenderEngineIndex);
    ActiveAdapter->SynchronizeFromWorld();
    (void)ActiveAdapter->FlushToWorld();
}

bool UnifiedWorkspaceViewportHost::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    return ActiveAdapter != nullptr && ActiveAdapter->VerifyToolDeckSupport(Directive);
}

void UnifiedWorkspaceViewportHost::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (ActiveAdapter != nullptr)
    {
        ActiveAdapter->ExecuteToolDeckDirective(Directive);
    }
}

void UnifiedWorkspaceViewportHost::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (ActiveAdapter != nullptr)
    {
        ActiveAdapter->SynchronizeToolDeckReading(Deck);
    }
}

bool UnifiedWorkspaceViewportHost::HandleCanvasPointer(const Workspaces::Shared::CanvasPointerSample& Sample)
{
    return ActiveAdapter != nullptr && ActiveAdapter->HandleCanvasPointer(Sample);
}

Rectangle2D UnifiedWorkspaceViewportHost::QueryWorldViewportRegion(Rectangle2D LogicalCanvas) const noexcept
{
    return (ActiveAdapter != nullptr) ? ActiveAdapter->QueryWorldViewportRegion(LogicalCanvas) : LogicalCanvas;
}

void UnifiedWorkspaceViewportHost::PresentOverlay(
    PixelSpace&                        Surface,
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    Rectangle2D                        LogicalCanvas)
{
    if (ActiveAdapter != nullptr)
    {
        ActiveAdapter->PresentOverlay(Surface, Camera, LogicalCanvas);
    }
}

std::string_view UnifiedWorkspaceViewportHost::QueryInspectorTitle(EditorAuthoringWorkspace Workspace) noexcept
{
    switch (Workspace)
    {
        case EditorAuthoringWorkspace::Scene:     return "Inspector";
        case EditorAuthoringWorkspace::Sketcher:  return "Sketcher Inspector";
        case EditorAuthoringWorkspace::Uv:        return "UV Inspector";
        case EditorAuthoringWorkspace::Paint:     return "Paint Inspector";
        case EditorAuthoringWorkspace::Material:  return "Material Inspector";
        case EditorAuthoringWorkspace::Bake:      return "Bake Inspector";
        case EditorAuthoringWorkspace::Fracture:  return "Fracture Inspector";
        case EditorAuthoringWorkspace::Component: return "Component Inspector";
    }
    return "Inspector";
}

bool UnifiedWorkspaceViewportHost::PresentActiveInspectorPane(
    EditorAuthoringWorkspace Workspace,
    InspectorPanel&          SceneInspector,
    double                   DeltaSeconds,
    float                    ScaleFactor)
{
    const float SafeScale = std::max(0.25f, ScaleFactor);

    auto CaptureHostedSurface = [&](const char* Id, float ReservedBottomLogicalPx,
                                    Rectangle2D& OutScreenBounds, Rectangle2D& OutLogicalBounds,
                                    ImDrawList*& OutDrawList,
                                    ImVec2& OutOrigin)
    {
        const ImVec2 WinPos    = ImGui::GetWindowPos();
        const ImVec2 WinSize   = ImGui::GetWindowSize();
        const ImVec2 CursorPos = ImGui::GetCursorScreenPos();
        const float  TopY      = CursorPos.y - ImGui::GetStyle().WindowPadding.y;
        const float  PaneH     = std::max(1.0f, (WinPos.y + WinSize.y) - TopY);
        const float  AvailH    = std::max(1.0f, ImGui::GetContentRegionAvail().y - ReservedBottomLogicalPx * SafeScale);
        ImGui::InvisibleButton(
            Id,
            ImVec2(std::max(1.0f, ImGui::GetContentRegionAvail().x), AvailH),
            ImGuiButtonFlags_MouseButtonLeft | ImGuiButtonFlags_MouseButtonRight);
        OutDrawList      = ImGui::GetWindowDrawList();
        OutOrigin        = ImVec2(WinPos.x, TopY);
        OutScreenBounds  = Rectangle2D{ WinPos.x, TopY, WinSize.x, std::max(1.0f, PaneH - ReservedBottomLogicalPx * SafeScale) };
        OutLogicalBounds = Rectangle2D{ 0.0f, 0.0f, WinSize.x / SafeScale, OutScreenBounds.Height / SafeScale };
    };

    switch (Workspace)
    {
        case EditorAuthoringWorkspace::Scene:
        {
            SceneInspector.PresentInImGuiPane(DeltaSeconds, ScaleFactor);
            return true;
        }
        case EditorAuthoringWorkspace::Uv:
        {
            UvAdapter.SynchronizeFromWorld();
            UvInspectorPane.PresentInImGuiPane(DeltaSeconds, ScaleFactor);
            (void)UvAdapter.FlushToWorld();
            return true;
        }
        case EditorAuthoringWorkspace::Paint:
        {
            PaintAdapter.SynchronizeFromWorld();
            PaintInspectorPane.PresentInImGuiPane(DeltaSeconds, ScaleFactor);
            PaintAdapter.SaveActiveDocumentBack();
            (void)PaintAdapter.FlushToWorld();
            return true;
        }
        case EditorAuthoringWorkspace::Material:
        {
            MaterialAdapter.SynchronizeFromWorld();
            Rectangle2D ScreenBounds {}, LogicalBounds {};
            ImDrawList* DrawList   = nullptr;
            ImVec2      Origin     {};
            CaptureHostedSurface("##UnifiedMaterialInspectorCanvas", 0.0f, ScreenBounds, LogicalBounds, DrawList, Origin);
            PixelSpace       Surface(DrawList, { ScreenBounds.X, ScreenBounds.Y }, SafeScale);
            PaneInputReading Input = WorkspaceAppearance::CaptureImGuiPaneInput(ScreenBounds, SafeScale);
            WorkspaceAppearance::EnforcePanePointerOwnership(&MaterialInspectorPane, Input);
            MaterialInspectorPane.Render(Surface, LogicalBounds, Input, DeltaSeconds);
            WorkspaceAppearance::UpdatePanePointerOwnership(
                &MaterialInspectorPane, ScreenBounds, SafeScale, Input, MaterialInspectorPane.QuerySliderCaptured());
            if (Input.PrimaryPointer.Pressed || Input.PrimaryPointer.Down || Input.PrimaryPointer.Released ||
                Input.DoubleClicked || std::abs(Input.WheelDeltaY) > 0.001f)
            {
                MaterialAdapter.MarkRecipeDirtyFromInspector();
            }
            MaterialAdapter.SaveInspectorTabBackToDocument();
            (void)MaterialAdapter.PublishInspectorRecipeToWorld();
            return true;
        }
        case EditorAuthoringWorkspace::Bake:
        {
            BakeAdapter.SynchronizeFromWorld();
            (void)BakeAdapter.EnsureSessionPairBound();
            BakeInspectorPane.PresentInImGuiPane(DeltaSeconds, ScaleFactor);
            BakeAdapter.SaveActiveRecordFromInspector();
            (void)BakeAdapter.FlushToWorld();
            return true;
        }
        case EditorAuthoringWorkspace::Fracture:
        {
            FractureAdapter.SynchronizeFromWorld();
            auto& Session = FractureAdapter.AccessSession();
            const uint64_t BeforeRecipe = HashFractureRecipe(Session);

            constexpr float ActionBarH = 38.0f;
            Rectangle2D ScreenBounds {}, LogicalBounds {};
            ImDrawList* DrawList   = nullptr;
            ImVec2      Origin     {};
            CaptureHostedSurface("##UnifiedFractureInspectorCanvas", ActionBarH, ScreenBounds, LogicalBounds, DrawList, Origin);
            PixelSpace       Surface(DrawList, { ScreenBounds.X, ScreenBounds.Y }, SafeScale);
            PaneInputReading Input = WorkspaceAppearance::CaptureImGuiPaneInput(ScreenBounds, SafeScale);
            WorkspaceAppearance::EnforcePanePointerOwnership(&FractureInspectorPane, Input);
            FractureInspectorPane.Render(Surface, LogicalBounds, Session, Input.PrimaryPointer, Input.WheelDeltaY);
            WorkspaceAppearance::UpdatePanePointerOwnership(
                &FractureInspectorPane, ScreenBounds, SafeScale, Input, Session.ActiveSliderId >= 0);

            if (!Input.PrimaryPointer.Down && HashFractureRecipe(Session) != BeforeRecipe && Session.HasFractured)
            {
                FractureAdapter.RunPartition();
            }

            // Docked Fracture action bar (replaces floating viewport chips).
            ImGui::PushStyleVar(ImGuiStyleVar_FramePadding, ImVec2(6.0f * SafeScale, 4.0f * SafeScale));
            ImGui::PushStyleVar(ImGuiStyleVar_ItemSpacing, ImVec2(4.0f * SafeScale, 0.0f));
            if (ImGui::Button("Partition", ImVec2(0.0f, 24.0f * SafeScale))) { FractureAdapter.RunPartition(); }
            ImGui::SameLine();
            const bool Exploded = FractureAdapter.QueryExplodeFactor() > 0.01f;
            if (ImGui::Button(Exploded ? "Assemble" : "Explode", ImVec2(0.0f, 24.0f * SafeScale)))
            {
                FractureAdapter.SetExplodeFactor(Exploded ? 0.0f : 0.35f);
                FractureAdapter.SetCellOutlines(true);
            }
            ImGui::SameLine();
            const bool Aiming = FractureAdapter.IsAimingImpact();
            if (ImGui::Button(Aiming ? "Aiming..." : "Aim", ImVec2(0.0f, 24.0f * SafeScale)))
            {
                FractureAdapter.SetAimingImpact(!Aiming);
            }
            ImGui::SameLine();
            if (ImGui::Button(Session.Playing ? "Pause" : "Sim", ImVec2(0.0f, 24.0f * SafeScale)))
            {
                Session.TogglePlayPause();
            }
            ImGui::SameLine();
            const bool CanCommit = !Session.PartitionResult.Fragments.empty();
            if (!CanCommit) ImGui::BeginDisabled();
            if (ImGui::Button("Commit -> Layer", ImVec2(0.0f, 24.0f * SafeScale)))
            {
                (void)FractureAdapter.CommitFragmentsToNestedLayer(true, FractureAdapter.QueryExplodeFactor() > 0.01f);
            }
            if (!CanCommit) ImGui::EndDisabled();
            ImGui::PopStyleVar(2);
            return true;
        }
        case EditorAuthoringWorkspace::Component:
        {
            ComponentAdapter.SynchronizeFromWorld();
            if (ComponentAdapter.AccessSession().Documents.empty())
            {
                ImGui::TextDisabled("Activate a layer with geometry to edit components.");
                return true;
            }
            Rectangle2D ScreenBounds {}, LogicalBounds {};
            ImDrawList* DrawList   = nullptr;
            ImVec2      Origin     {};
            CaptureHostedSurface("##UnifiedComponentInspectorCanvas", 0.0f, ScreenBounds, LogicalBounds, DrawList, Origin);
            PixelSpace       Surface(DrawList, { ScreenBounds.X, ScreenBounds.Y }, SafeScale);
            PaneInputReading Input = WorkspaceAppearance::CaptureImGuiPaneInput(ScreenBounds, SafeScale);
            WorkspaceAppearance::EnforcePanePointerOwnership(&ComponentInspectorPane, Input);
            Surface.PushClip(LogicalBounds);
            ComponentInspectorPane.Render(Surface, LogicalBounds, ComponentAdapter.AccessSession(), Input, DeltaSeconds);
            Surface.PopClip();
            WorkspaceAppearance::UpdatePanePointerOwnership(
                &ComponentInspectorPane, ScreenBounds, SafeScale, Input, ComponentInspectorPane.QuerySliderCaptured());
            ComponentAdapter.SyncSelectionFromDocument();
            (void)ComponentAdapter.FlushToWorld();
            return true;
        }
        case EditorAuthoringWorkspace::Sketcher:
        {
            (void)SceneInspector;
            const bool DeckConsumed = HostContext.SharedToolDeck != nullptr &&
                                      HostContext.SharedToolDeck->InspectReading().ShortcutConsumed;
            SketchAdapter.PresentHostedInspector(DeltaSeconds, DeckConsumed);
            return true;
        }
    }
    return false;
}


bool UnifiedWorkspaceViewportHost::RunWorkspaceTool(
    std::string_view WorkspaceKey, std::string_view GroupKey, std::string_view ToolKey, bool ToggleOn)
{
    if (ActiveAdapter == nullptr) return false;
    const ToolDeckWorkspaceEntry* Ws = ToolDeckRepository::FindWorkspace(WorkspaceKey);
    if (Ws == nullptr) return false;
    for (const ToolDeckGroupEntry& G : Ws->Groups)
    {
        if (std::string_view(G.Key) != GroupKey) continue;
        for (const ToolDeckToolEntry& T : G.Tools)
        {
            if (std::string_view(T.Key) != ToolKey) continue;
            ToolDeckDirective Dir { Ws, &G, &T, ToggleOn };
            if (!ActiveAdapter->VerifyToolDeckSupport(Dir)) return false;
            ActiveAdapter->ExecuteToolDeckDirective(Dir);
            return true;
        }
        return false;
    }
    return false;
}

void UnifiedWorkspaceViewportHost::ConfigureWorkspaceConstructChrome(
    EditorAuthoringWorkspace Workspace, ViewportPanel& Viewport)
{
    if (Workspace == EditorAuthoringWorkspace::Scene)
    {
        Viewport.ConfigureWorkspaceConstructChrome(std::nullopt, {});
        return;
    }

    ViewportWorkspaceChromeOverride Ov {};
    Ov.ShowExecutionStrip    = (Workspace == EditorAuthoringWorkspace::Fracture ||
                                Workspace == EditorAuthoringWorkspace::Component);
    Ov.ShortcutAllOpensSheet = (Workspace == EditorAuthoringWorkspace::Fracture ||
                                Workspace == EditorAuthoringWorkspace::Component);
    Ov.SplitControlVisible   = (Workspace != EditorAuthoringWorkspace::Uv &&
                                Workspace != EditorAuthoringWorkspace::Paint &&
                                Workspace != EditorAuthoringWorkspace::Sketcher);

    switch (Workspace)
    {
        case EditorAuthoringWorkspace::Sketcher:
            Ov.ConstructLabel         = "Construct";
            Ov.ConstructShortcutLabel = "Shift+A";
            Ov.PreviewTagLabel        = "CAD";
            break;
        case EditorAuthoringWorkspace::Uv:
            Ov.ConstructLabel         = "Construct";
            Ov.ConstructShortcutLabel = "";
            Ov.PreviewTagLabel        = "SHARED UV";
            break;
        case EditorAuthoringWorkspace::Paint:
            Ov.ConstructLabel         = "Document";
            Ov.ConstructShortcutLabel = "";
            Ov.PreviewTagLabel        = "PAINT";
            break;
        case EditorAuthoringWorkspace::Material:
            Ov.ConstructLabel         = "Document";
            Ov.ConstructShortcutLabel = "";
            Ov.PreviewTagLabel        = "LOOK-DEV";
            break;
        case EditorAuthoringWorkspace::Bake:
            Ov.ConstructLabel         = "Presets";
            Ov.ConstructShortcutLabel = "";
            Ov.PreviewTagLabel        = "BAKE";
            break;
        case EditorAuthoringWorkspace::Fracture:
            Ov.ConstructLabel         = "Fracture";
            Ov.ConstructShortcutLabel = "Ctrl+A";
            Ov.PreviewTagLabel        = "FRACTURE";
            break;
        case EditorAuthoringWorkspace::Component:
            Ov.ConstructLabel         = "Class";
            Ov.ConstructShortcutLabel = "Ctrl+A";
            Ov.PreviewTagLabel        = "CLASS";
            break;
        case EditorAuthoringWorkspace::Scene:
            break;
    }

    Viewport.ConfigureWorkspaceConstructChrome(
        Ov,
        [this, Workspace](
            PixelSpace& Overlay, Rectangle2D Anchor, Rectangle2D PaneBounds,
            const PaneInputReading& Input, bool OutsideDismissArmed, bool& InOutOpen)
        {
            PresentWorkspaceConstructSheet(Workspace, Overlay, Anchor, PaneBounds, Input, OutsideDismissArmed, InOutOpen);
        });
}

void UnifiedWorkspaceViewportHost::PresentWorkspaceConstructSheet(
    EditorAuthoringWorkspace Workspace,
    PixelSpace&              Overlay,
    Rectangle2D              ConstructAnchor,
    Rectangle2D              PaneBounds,
    const PaneInputReading&  Input,
    bool                     OutsideDismissArmed,
    bool&                    InOutSheetOpen)
{
    using Workspaces::Shared::WorkspaceCanvasAdapter;
    const ControlPointer& Ptr = Input.PrimaryPointer;
    const Point2D Cursor { Ptr.X, Ptr.Y };

    auto ClampSheet = [&](Rectangle2D R, float SheetW)
    {
        const float MaxH = std::max(160.0f, PaneBounds.Bottom() - R.Y - 8.0f);
        if (R.Height > MaxH)
        {
            R.Y = std::max(PaneBounds.Y - 120.0f, PaneBounds.Bottom() - R.Height - 8.0f);
        }
        R.X = std::clamp(R.X, PaneBounds.X + 8.0f, std::max(PaneBounds.X + 8.0f, PaneBounds.Right() - SheetW - 8.0f));
        return R;
    };

    auto PresentEntries = [&](std::vector<DropdownDirectiveEntry>& Entries, float SheetW) -> int32_t
    {
        Rectangle2D Sheet = DropdownSelector::QueryDirectiveSheetBounds(
            { ConstructAnchor.X, ConstructAnchor.Bottom() + 6.0f }, SheetW, Entries);
        Sheet = ClampSheet(Sheet, SheetW);

        int32_t Chosen = -1;
        const ControlContact Contact = DropdownSelector::ConstructDirectiveSheet(Overlay, Sheet, Entries, Ptr, Chosen);
        if (OutsideDismissArmed && Ptr.Pressed && !Sheet.Contains(Cursor))
        {
            InOutSheetOpen = false;
            return -1;
        }
        if (Contact.Clicked && Chosen >= 0 && Chosen < static_cast<int32_t>(Entries.size()) &&
            !Entries[static_cast<std::size_t>(Chosen)].SectionCaption &&
            !Entries[static_cast<std::size_t>(Chosen)].Disabled)
        {
            InOutSheetOpen = false;
            return Chosen;
        }
        return -1;
    };

    auto MakeToolRow = [&](const char* Label, ControlIcon Icon, const char* WsKey,
                           const char* GroupKey, const char* ToolKey, const char* DisabledReason = "")
    {
        DropdownDirectiveEntry E {};
        E.Label       = Label;
        E.LeadingIcon = Icon;
        if (ActiveAdapter != nullptr)
        {
            const ToolDeckWorkspaceEntry* Ws = ToolDeckRepository::FindWorkspace(WsKey);
            if (Ws != nullptr)
            {
                for (const auto& G : Ws->Groups)
                {
                    if (std::string_view(G.Key) != GroupKey) continue;
                    for (const auto& T : G.Tools)
                    {
                        if (std::string_view(T.Key) == ToolKey)
                        {
                            ToolDeckDirective D { Ws, &G, &T, true };
                            E.Disabled = !ActiveAdapter->VerifyToolDeckSupport(D);
                        }
                    }
                }
            }
        }
        E.DisabledReason = E.Disabled ? DisabledReason : "";
        return E;
    };

    switch (Workspace)
    {
        case EditorAuthoringWorkspace::Uv:
        {
            auto& Session = UvAdapter.AccessUvSession();
            UvAdapter.SynchronizeFromWorld();
            std::vector<DropdownDirectiveEntry> Entries(9u);
            Entries[0] = { "UDIM TILES", "", {}, ControlIcon::Count, false, false, false, true };
            Entries[1] = { "Add UDIM Tile", "", {}, ControlIcon::LayoutGrid };
            // Repository has no udim group: construct next UDIM directly through session + world flush.
            
            Entries[2] = { "SELECTION", "", {}, ControlIcon::Count, false, false, true, true };
            Entries[3] = { "Select All", "Ctrl+A", {}, ControlIcon::CircleCheck };
            Entries[4] = { "Invert Selection", "Ctrl+I", {}, ControlIcon::RefreshCycle };
            Entries[5] = { "Select Linked Island", "Ctrl+L", {}, ControlIcon::LayersSlabs };
            Entries[6] = { "Fit Selection", "", {}, ControlIcon::ExternalOpen };
            Entries[7] = { "Clear Selection", "", {}, ControlIcon::CloseCross };
            Entries[8] = MakeToolRow("Mark Sharp Seams (35°)", ControlIcon::ModifierStar, "UV", "seams", "seams-from-islands");
            const bool Empty = UvAdapter.QueryOverlayReading().EmptyReading;
            for (std::size_t I = 1u; I < Entries.size(); ++I)
            {
                if (!Entries[I].SectionCaption) Entries[I].Disabled = Empty;
            }
            Entries[8].Label = "Seams From Islands";
            const int32_t Chosen = PresentEntries(Entries, 236.0f);
            if (Chosen < 0 || Empty) return;
            switch (Chosen)
            {
                case 1: Session.ConstructNextUDIMTile(); (void)UvAdapter.FlushToWorld(); break;
                case 3: Session.SelectAllInActiveMode(); break;
                case 4: Session.InvertSelectionInActiveMode(); break;
                case 5: Session.SelectLinkedIslandInActiveMode(); break;
                case 6: Session.FitSelectionOrNetwork(); break;
                case 7: Session.ClearViewportSelection(); break;
                case 8: (void)RunWorkspaceTool("UV", "seams", "seams-from-islands"); break;
                default: break;
            }
            return;
        }
        case EditorAuthoringWorkspace::Paint:
        {
            PaintAdapter.SynchronizeFromWorld();
            auto& Session = PaintAdapter.AccessSession();
            std::vector<DropdownDirectiveEntry> Entries(10u);
            Entries[0] = { "PAINT DOCUMENT", "", {}, ControlIcon::Count, false, false, false, true };
            constexpr uint32_t Resolutions[4] = { 512u, 1024u, 2048u, 4096u };
            for (uint32_t I = 0u; I < 4u; ++I)
            {
                static const char* Labels[4] = { "Resolution: 512 px", "Resolution: 1024 px", "Resolution: 2048 px", "Resolution: 4096 px" };
                Entries[1u + I] = { Labels[I], "", {}, ControlIcon::EditFocus, Session.ResolutionPx == Resolutions[I] };
                Entries[1u + I].Disabled = PaintAdapter.QueryOverlayReading().EmptyReading;
            }
            Entries[5] = { "LAYERS", "", {}, ControlIcon::Count, false, false, true, true };
            Entries[6] = MakeToolRow("New paint layer", ControlIcon::PlusAdd, "Paint", "layers", "new-layer");
            Entries[7] = MakeToolRow("New fill layer", ControlIcon::FillBucket, "Paint", "layers", "fill-layer");
            Entries[8] = MakeToolRow("New procedural material layer", ControlIcon::BrushTool, "Paint", "layers", "material-layer");
            Entries[9] = MakeToolRow("Merge down", ControlIcon::LayersSlabs, "Paint", "layers", "merge-down", "Select a mergeable paint layer above the base.");
            const int32_t Chosen = PresentEntries(Entries, 248.0f);
            if (Chosen >= 1 && Chosen <= 4)
            {
                Session.AssignResolution(Resolutions[Chosen - 1]);
                (void)PaintAdapter.PublishInspectorPaintToWorld();
            }
            else if (Chosen >= 6 && Chosen <= 9)
            {
                static const char* Tools[4] = { "new-layer", "fill-layer", "material-layer", "merge-down" };
                (void)RunWorkspaceTool("Paint", "layers", Tools[Chosen - 6]);
                (void)PaintAdapter.PublishInspectorPaintToWorld();
            }
            return;
        }
        case EditorAuthoringWorkspace::Material:
        {
            MaterialAdapter.SynchronizeFromWorld();
            auto& Session = MaterialAdapter.AccessSession();
            const bool Empty = MaterialAdapter.QueryOverlayReading().EmptyReading;
            struct MatAction { std::string Label; ControlIcon Icon; uint32_t Op; uint32_t Value; bool Caption; bool Divider; bool Disabled; };
            std::vector<MatAction> Actions;
            Actions.push_back({ "ACTIVE ENTITY", ControlIcon::Count, 0u, 0u, true, false, false });
            Actions.push_back({
                Session.DocumentTabs.empty() ? std::string("No entity") : Session.DocumentTabs[Session.ActiveTabIndex].TabTitle,
                ControlIcon::MaterialSphere, 0u, 0u, false, false, true });
            Actions.push_back({ "Next entity in layer", ControlIcon::RefreshCycle, 1u, 0u, false, false, MaterialAdapter.QueryActiveLayerEntityCount() < 2u });
            Actions.push_back({ "PROCEDURAL PRESETS", ControlIcon::Count, 0u, 0u, true, true, false });
            for (std::size_t I = 0u; I < Session.PresetRepository.size(); ++I)
            {
                Actions.push_back({ Session.PresetRepository[I].DisplayTitle, ControlIcon::SparklesAntiAliasing, 2u,
                                    static_cast<uint32_t>(Session.PresetRepository[I].PresetIdentity), false, false, Empty });
            }
            Actions.push_back({ "RECIPE", ControlIcon::Count, 0u, 0u, true, true, false });
            Actions.push_back({ "Reset active preset", ControlIcon::RefreshCycle, 3u, 0u, false, false, Empty });
            Actions.push_back({ "Save .fmaterial", ControlIcon::SaveDisk, 4u, 0u, false, false, Empty });
            Actions.push_back({ "Reload last saved", ControlIcon::UploadImport, 5u, 0u, false, false,
                                Empty || !MaterialAdapter.CanReloadSavedPreset() });

            std::vector<DropdownDirectiveEntry> Entries;
            Entries.reserve(Actions.size());
            for (const auto& A : Actions)
            {
                DropdownDirectiveEntry E {};
                E.Label          = A.Label.c_str();
                E.LeadingIcon    = A.Icon;
                E.SectionCaption = A.Caption;
                E.DividerAbove   = A.Divider;
                E.Disabled       = A.Disabled;
                E.Selected       = (A.Op == 2u && !Session.DocumentTabs.empty() &&
                                    Session.InspectActiveRecipe().PresetIdentity == static_cast<MaterialSpace::Dynamic::DynamicPresetIdentity>(A.Value));
                Entries.push_back(E);
            }
            const int32_t Chosen = PresentEntries(Entries, 264.0f);
            if (Chosen < 0 || Chosen >= static_cast<int32_t>(Actions.size())) return;
            const auto& A = Actions[static_cast<std::size_t>(Chosen)];
            if      (A.Op == 1u) (void)RunWorkspaceTool("Material", "assign", "next-tab");
            else if (A.Op == 2u) (void)MaterialAdapter.ApplyPresetToActiveEntity(static_cast<MaterialSpace::Dynamic::DynamicPresetIdentity>(A.Value));
            else if (A.Op == 3u) (void)RunWorkspaceTool("Material", "assign", "reset-preset");
            else if (A.Op == 4u) (void)RunWorkspaceTool("Material", "library", "save-preset");
            else if (A.Op == 5u) (void)RunWorkspaceTool("Material", "library", "load-preset");
            return;
        }
        case EditorAuthoringWorkspace::Bake:
        {
            BakeAdapter.SynchronizeFromWorld();
            auto& Session = BakeAdapter.AccessSession();
            const bool Busy = Session.BakingActive;
            static constexpr const char* PresetLabels[4] = { "PBR Standard", "PBR + Volume SDF", "Normals Only", "Select All 18 Targets" };
            std::vector<DropdownDirectiveEntry> Entries(12u);
            Entries[0] = { "BAKE PRESETS", "", {}, ControlIcon::Count, false, false, false, true };
            for (uint32_t I = 0u; I < 4u; ++I)
            {
                Entries[I + 1u].Label    = PresetLabels[I];
                Entries[I + 1u].Selected = Session.QueryPresetMatched(static_cast<Workspaces::BakerQuickPreset>(I));
                Entries[I + 1u].Disabled = Busy;
            }
            Entries[5]  = { "SOURCE & CAGE", "", {}, ControlIcon::Count, false, false, true, true };
            Entries[6]  = MakeToolRow("Re-sync high -> low pair", ControlIcon::RefreshCycle, "Bake", "source", "high-to-low");
            Entries[7]  = MakeToolRow("Auto-fit cage", ControlIcon::EditFocus, "Bake", "source", "fit-cage");
            Entries[8]  = MakeToolRow("Show projection cage", ControlIcon::VolumeBoxes, "Bake", "source", "cage");
            Entries[8].Selected = Session.ShowCageOverlay;
            Entries[9]  = { "RUN", "", {}, ControlIcon::Count, false, false, true, true };
            Entries[10] = MakeToolRow(Busy ? "Stop bake" : "Bake selected targets", ControlIcon::BakeBox, "Bake", "run", Busy ? "stop" : "bake-all");
            Entries[11] = MakeToolRow("Cycle inspected map (Normal / AO / Curve)", ControlIcon::EyeVisible, "Bake", "inspect", "solo-channel");
            const int32_t Chosen = PresentEntries(Entries, 260.0f);
            if (Chosen >= 1 && Chosen <= 4 && !Busy)
            {
                Session.ApplyQuickPreset(static_cast<Workspaces::BakerQuickPreset>(Chosen - 1));
                BakeAdapter.SaveActiveRecordFromInspector();
            }
            else if (Chosen == 6)  (void)RunWorkspaceTool("Bake", "source", "high-to-low");
            else if (Chosen == 7)  (void)RunWorkspaceTool("Bake", "source", "fit-cage");
            else if (Chosen == 8)  (void)RunWorkspaceTool("Bake", "source", "cage", !Session.ShowCageOverlay);
            else if (Chosen == 10) (void)RunWorkspaceTool("Bake", "run", Busy ? "stop" : "bake-all");
            else if (Chosen == 11) (void)RunWorkspaceTool("Bake", "inspect", "solo-channel");
            return;
        }
        case EditorAuthoringWorkspace::Fracture:
        {
            FractureAdapter.SynchronizeFromWorld();
            auto& Session = FractureAdapter.AccessSession();
            static constexpr uint32_t Budgets[5] = { 8u, 16u, 24u, 48u, 96u };
            std::vector<DropdownDirectiveEntry> Entries(14u);
            Entries[0] = { "CELL BUDGET", "", {}, ControlIcon::Count, false, false, false, true };
            for (uint32_t I = 0u; I < 5u; ++I)
            {
                static const char* Lbl[5] = { "8 cells (coarse)", "16 cells", "24 cells", "48 cells (fine)", "96 cells (hero)" };
                Entries[1u + I] = { Lbl[I], "", {}, ControlIcon::VolumeBoxes, Session.FragmentCeiling == Budgets[I] };
            }
            Entries[6]  = { "EXECUTION", "", {}, ControlIcon::Count, false, false, true, true };
            Entries[7]  = { "Baked partition", "", {}, ControlIcon::BakeBox, Session.MethodMode == Workspaces::Fracture::FractureMethodMode::Baked };
            Entries[8]  = { "Realtime partition", "", {}, ControlIcon::MotionActivity, Session.MethodMode == Workspaces::Fracture::FractureMethodMode::Realtime };
            Entries[9]  = { "ACTIONS", "", {}, ControlIcon::Count, false, false, true, true };
            Entries[10] = { "Run partition", "", {}, ControlIcon::RefreshCycle };
            Entries[11] = { FractureAdapter.QueryExplodeFactor() > 0.01f ? "Assemble cells" : "Explode 35%", "", {}, ControlIcon::MoveArrows };
            Entries[12] = { FractureAdapter.IsAimingImpact() ? "Disarm impact aim" : "Aim impact on surface", "", {}, ControlIcon::EditFocus, FractureAdapter.IsAimingImpact() };
            Entries[13] = { "Commit -> Fractured layer", "", {}, ControlIcon::LayersSlabs, false, true };
            Entries[13].Disabled = Session.PartitionResult.Fragments.empty();
            Entries[13].DisabledReason = "Run a partition first.";
            const int32_t Chosen = PresentEntries(Entries, 244.0f);
            if (Chosen >= 1 && Chosen <= 5) { FractureAdapter.AssignCellBudget(Budgets[Chosen - 1]); FractureAdapter.RunPartition(); }
            else if (Chosen == 7)  (void)RunWorkspaceTool("Fracture", "partition", "baked");
            else if (Chosen == 8)  (void)RunWorkspaceTool("Fracture", "partition", "realtime");
            else if (Chosen == 10) FractureAdapter.RunPartition();
            else if (Chosen == 11)
            {
                FractureAdapter.SetExplodeFactor(FractureAdapter.QueryExplodeFactor() > 0.01f ? 0.0f : 0.35f);
                FractureAdapter.SetCellOutlines(true);
            }
            else if (Chosen == 12) FractureAdapter.SetAimingImpact(!FractureAdapter.IsAimingImpact());
            else if (Chosen == 13) (void)FractureAdapter.CommitFragmentsToNestedLayer(true, FractureAdapter.QueryExplodeFactor() > 0.01f);
            return;
        }
        case EditorAuthoringWorkspace::Component:
        {
            ComponentAdapter.SynchronizeFromWorld();
            std::vector<DropdownDirectiveEntry> Entries(15u);
            Entries[0]  = { "COMPONENT CLASS", "", {}, ControlIcon::Count, false, false, false, true };
            Entries[1]  = MakeToolRow("Compile class payload", ControlIcon::WrenchRepair, "ComponentEditor", "edit", "compile");
            Entries[2]  = MakeToolRow("New class on entity", ControlIcon::PlusAdd, "ComponentEditor", "edit", "new-class");
            Entries[2].Destructive = true;
            Entries[3]  = { "ADD COMPONENT", "", {}, ControlIcon::Count, false, false, true, true };
            Entries[4]  = MakeToolRow("Transform pivot", ControlIcon::EditFocus, "ComponentEditor", "add", "add-pivot");
            Entries[5]  = MakeToolRow("Physics constraint", ControlIcon::PinAnchor, "ComponentEditor", "add", "add-constraint");
            Entries[6]  = MakeToolRow("Light source", ControlIcon::SunIllumination, "ComponentEditor", "add", "add-light");
            Entries[7]  = MakeToolRow("Pilot camera", ControlIcon::CameraBody, "ComponentEditor", "add", "add-camera");
            Entries[8]  = MakeToolRow("Box collider", ControlIcon::CubeShape, "ComponentEditor", "add", "add-collider");
            Entries[9]  = MakeToolRow("Rigid body", ControlIcon::VolumeBoxes, "ComponentEditor", "add", "add-body");
            Entries[10] = { "SELECTED PART", "", {}, ControlIcon::Count, false, false, true, true };
            Entries[11] = MakeToolRow("Select spatial origin", ControlIcon::EditFocus, "ComponentEditor", "edit", "select-origin");
            Entries[12] = MakeToolRow("Duplicate part", ControlIcon::CopyDuplicate, "ComponentEditor", "edit", "duplicate", "Select a non-root component part first.");
            Entries[13] = MakeToolRow("Reset local transform", ControlIcon::RefreshCycle, "ComponentEditor", "edit", "reset-transform", "Select a non-root component part first.");
            Entries[14] = MakeToolRow("Delete part", ControlIcon::TrashDelete, "ComponentEditor", "edit", "delete", "Select a non-root component part first.");
            Entries[14].Destructive = true;
            const int32_t Chosen = PresentEntries(Entries, 240.0f);
            if (Chosen < 0) return;
            if (Chosen == 1 || Chosen == 2 || Chosen >= 11)
            {
                static const char* EditTools[6] = { "compile", "new-class", "select-origin", "duplicate", "reset-transform", "delete" };
                const uint32_t Idx = (Chosen <= 2) ? static_cast<uint32_t>(Chosen - 1) : static_cast<uint32_t>(Chosen - 9);
                if (Idx < 6u) (void)RunWorkspaceTool("ComponentEditor", "edit", EditTools[Idx]);
            }
            else if (Chosen >= 4 && Chosen <= 9)
            {
                static const char* AddTools[6] = { "add-pivot", "add-constraint", "add-light", "add-camera", "add-collider", "add-body" };
                (void)RunWorkspaceTool("ComponentEditor", "add", AddTools[Chosen - 4]);
            }
            (void)ComponentAdapter.FlushToWorld();
            return;
        }
        case EditorAuthoringWorkspace::Sketcher:
        {
            if (InOutSheetOpen && !SketchConstructWasOpen)
            {
                SketchAdapter.RequestNativeConstructMenu();
            }
            SketchConstructWasOpen = InOutSheetOpen;
            if (!InOutSheetOpen) return;
            const Point2D Origin = Overlay.QueryOrigin();
            const float   Scale  = std::max(0.25f, Overlay.QueryScale());
            InOutSheetOpen = SketchAdapter.PresentHostedConstructPopup(ImVec2(
                Origin.X + ConstructAnchor.X * Scale,
                Origin.Y + ConstructAnchor.Bottom() * Scale + 4.0f));
            return;
        }
        case EditorAuthoringWorkspace::Scene:
            break;
    }
}

} // namespace Frontier::Lifecycle
