/*============================================================================================================================================
                                                  UNIFIEDWORKSPACEVIEWPORTHOST.H
============================================================================================================================================*/
// 🧩 Single unified 3D viewport host owned by EditorLifecycle (Phase 0 U3): pre-owns every WorkspaceCanvasAdapter,
//    applies workspace-entry shading policy, activates active-layer readings, and routes ToolDeck + canvas overlay
//    without ever spinning up per-workspace docks, browsers, or world scenes.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/Shared/WorkspaceCanvasAdapter.h"
#include "Engine/Workspaces/Shared/SketchCanvasAdapter.h"
#include "Engine/Workspaces/Shared/UvCanvasAdapter.h"
#include "Engine/Workspaces/Shared/MaterialCanvasAdapter.h"
#include "Engine/Workspaces/Shared/PaintCanvasAdapter.h"
#include "Engine/Workspaces/Shared/BakeCanvasAdapter.h"
#include "Engine/Workspaces/Shared/FractureCanvasAdapter.h"
#include "Engine/Workspaces/Shared/ComponentCanvasAdapter.h"

#include <array>
#include <cstdint>
#include <optional>

namespace Frontier
{
class OutlinerLayerAdapter;
}

namespace Frontier::Lifecycle
{

enum class EditorAuthoringWorkspace : uint8_t;

//------------------------------------------------------------------------------------------------------------------------
//                                                  WORKSPACE MAPPINGS
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] World::WorkspaceAccessBit QueryWorkspaceAccessBit(EditorAuthoringWorkspace Workspace) noexcept;
[[nodiscard]] ToolDeckHostSurface       QueryToolDeckHostForWorkspace(EditorAuthoringWorkspace Workspace) noexcept;
[[nodiscard]] std::optional<EditorAuthoringWorkspace> ResolveAuthoringWorkspaceForHost(ToolDeckHostSurface Surface) noexcept;
[[nodiscard]] std::optional<EditorAuthoringWorkspace> ResolveAuthoringWorkspaceForKey(std::string_view Key) noexcept;

//------------------------------------------------------------------------------------------------------------------------
//                                              UNIFIED WORKSPACE VIEWPORT HOST
//------------------------------------------------------------------------------------------------------------------------

class UnifiedWorkspaceViewportHost
{
public:
    UnifiedWorkspaceViewportHost();

    void Bind(const Workspaces::Shared::WorkspaceCanvasHostContext& Context) noexcept;
    void RebindWorldBundle(GeometricRaster::ShowcaseWorldSceneBundle* Bundle) noexcept;

    // Applies default shading ONLY on explicit workspace entry; user Row 2 render overrides persist until next switch.
    void EnterWorkspace(
        EditorAuthoringWorkspace             Workspace,
        World::WorkspaceLayerRegister&       Layers,
        OutlinerLayerAdapter&                LayerAdapter,
        ViewportPanel&                       Viewport);

    void Tick(ViewportPanel& Viewport);
    void ClearActiveAdapter() noexcept { ActiveAdapter = nullptr; }

    [[nodiscard]] Workspaces::Shared::WorkspaceCanvasAdapter*       AccessActiveAdapter() noexcept { return ActiveAdapter; }
    [[nodiscard]] const Workspaces::Shared::WorkspaceCanvasAdapter* InspectActiveAdapter() const noexcept { return ActiveAdapter; }
    [[nodiscard]] Workspaces::Shared::WorkspaceCanvasAdapter*       ResolveAdapter(EditorAuthoringWorkspace Workspace) noexcept;

    [[nodiscard]] Workspaces::Shared::SketchCanvasAdapter&   AccessSketchAdapter() noexcept { return SketchAdapter; }
    [[nodiscard]] Workspaces::Shared::UvCanvasAdapter&       AccessUvAdapter() noexcept { return UvAdapter; }
    [[nodiscard]] Workspaces::Shared::MaterialCanvasAdapter& AccessMaterialAdapter() noexcept { return MaterialAdapter; }
    [[nodiscard]] Workspaces::Shared::PaintCanvasAdapter&    AccessPaintAdapter() noexcept { return PaintAdapter; }
    [[nodiscard]] Workspaces::Shared::BakeCanvasAdapter&     AccessBakeAdapter() noexcept { return BakeAdapter; }
    [[nodiscard]] Workspaces::Shared::FractureCanvasAdapter& AccessFractureAdapter() noexcept { return FractureAdapter; }
    [[nodiscard]] Workspaces::Shared::ComponentCanvasAdapter& AccessComponentAdapter() noexcept { return ComponentAdapter; }

    [[nodiscard]] bool VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept;
    void               ExecuteToolDeckDirective(const ToolDeckDirective& Directive);
    void               SynchronizeToolDeckReading(ToolShelf& Deck);

    [[nodiscard]] bool HandleCanvasPointer(const Workspaces::Shared::CanvasPointerSample& Sample);
    [[nodiscard]] Rectangle2D QueryWorldViewportRegion(Rectangle2D LogicalCanvas) const noexcept;
    void PresentOverlay(
        PixelSpace&                        Surface,
        const GeometricRaster::PerspectiveCameraBasis& Camera,
        Rectangle2D                        LogicalCanvas);

    [[nodiscard]] uint64_t QueryWorkspaceSwitchCount() const noexcept { return WorkspaceSwitchCount; }
    [[nodiscard]] uint64_t QueryAdapterWorldEditCount() const noexcept { return AdapterWorldEditCount; }

private:
    void ApplyContextToAdapters() noexcept;

    Workspaces::Shared::WorkspaceCanvasHostContext HostContext {};
    Workspaces::Shared::WorkspaceCanvasHostContext RawHostContext {};
    Workspaces::Shared::SketchCanvasAdapter        SketchAdapter {};
    Workspaces::Shared::UvCanvasAdapter            UvAdapter {};
    Workspaces::Shared::PaintCanvasAdapter         PaintAdapter {};
    Workspaces::Shared::MaterialCanvasAdapter      MaterialAdapter {};
    Workspaces::Shared::BakeCanvasAdapter          BakeAdapter {};
    Workspaces::Shared::FractureCanvasAdapter      FractureAdapter {};
    Workspaces::Shared::ShadingPolicyCanvasAdapter ComponentAdapter {
        ToolDeckHostSurface::ComponentEditor, World::WorkspaceAccessBit::Component, "Component Editor", 1u, 0u };

    Workspaces::Shared::WorkspaceCanvasAdapter* ActiveAdapter        = nullptr;
    uint64_t                                    WorkspaceSwitchCount = 0ull;
    uint64_t                                    ObservedReadingRevision = ~0ull;
    uint64_t                                    AdapterWorldEditCount = 0ull;
};

} // namespace Frontier::Lifecycle
