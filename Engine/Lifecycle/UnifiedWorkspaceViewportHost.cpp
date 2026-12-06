/*============================================================================================================================================
                                                 UNIFIEDWORKSPACEVIEWPORTHOST.CPP
============================================================================================================================================*/

#include "Engine/Lifecycle/UnifiedWorkspaceViewportHost.h"
#include "Engine/Editor/OutlinerLayerAdapter.h"
#include "Engine/Lifecycle/EditorLifecycle.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/OutlinerPanel.h"

#include <algorithm>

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

} // namespace Frontier::Lifecycle
