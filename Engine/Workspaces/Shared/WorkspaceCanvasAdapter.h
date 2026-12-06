/*============================================================================================================================================
                                                     WORKSPACECANVASADAPTER.H
============================================================================================================================================*/
// 🧩 Unified 3D viewport canvas adapter contract (Phase 0 U3): active-layer reading, shared EditorCamera overlays,
//    workspace-entry shading policy & hosted ToolDeck routing onto the single EditorLifecycle world surface.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Overlays/ToolCluster.h"
#include "Engine/Components/Overlays/ToolDeckRepository.h"
#include "Engine/Components/Panes/ViewportPanel.h"
#include "Engine/Components/PixelSpace.h"
#include "Engine/GeometricRaster/GlobalIllumination/ShowcaseGalleryScene.h"
#include "Engine/GeometricRaster/Visibility/DepthPyramidSequence.h"
#include "Engine/World/GeometryRevisionRegister.h"
#include "Engine/World/WorkspaceLayerRegister.h"

#include <cstdint>
#include <filesystem>
#include <functional>
#include <vector>
#include <span>
#include <string>

//------------------------------------------------------------------------------------------------------------------------
//                                                   FORWARD DECLARATIONS
//------------------------------------------------------------------------------------------------------------------------

namespace Frontier
{
class OutlinerPanel;
class ToolShelf;

namespace GeometricRaster
{
class VulkanInterchange;
}
}

namespace Frontier::Workspaces::Shared
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct WorkspaceCanvasHostContext
{
    World::WorkspaceLayerRegister*                  Layers           = nullptr; // [-] - Authoritative workspace layer register
    World::GeometryRevisionRegister*                Revisions        = nullptr; // [-] - Monotonic content/UV/texture revisions
    OutlinerPanel*                                  Outliner         = nullptr; // [-] - Single shared Outliner
    GeometricRaster::ShowcaseWorldSceneBundle*      Bundle           = nullptr; // [-] - Single shared world bundle
    std::function<World::InstanceToken(OutlinerSlotToken)> InstanceResolver {}; // [-] - Outliner slot -> world instance
    std::function<void(uint64_t)>                   WorldEditedSink  {};        // [-] - Notify host of geometry/UV edit (safe tick)
    GeometricRaster::VulkanInterchange*               VulkanDevice     = nullptr; // [-] - Optional shared GPU interchange for Bake
    std::filesystem::path                             ShaderDirectory  {};        // [-] - Compiled Slang shader directory
    std::function<OutlinerSlotToken(World::WorkspaceLayerToken)> LayerSlotResolver {}; // [-] - Layer token -> Outliner folder row
    std::function<void()>                             LayersChangedSink {};         // [-] - Resync Outliner layer rows after nested-layer creation
    ToolShelf*                                        SharedToolDeck    = nullptr;  // [-] - Shared ToolShelf for split-pane header tool state
    std::function<void(Mathematics::Axis3D, Mathematics::Axis3D)> CameraPoseSink {};      // [m] - Route adapter fit/view pose through host camera (lag-safe)
    std::function<void(std::span<const OutlinerSlotToken>)>       DeleteSlotsSink {};     // [-] - World-aware slot teardown (Showcase + Outliner + layers)
};

struct CanvasPointerSample
{
    Point2D     LogicalCursor  {};  // [px] - Pane-local / host logical pointer
    Point2D     LogicalDelta   {};  // [px] - Per-tick logical pointer delta
    Rectangle2D LogicalCanvas  {};  // [px] - Shared 3D viewport canvas rectangle (logical)
    bool                    PrimaryPressed = false;
    bool                    PrimaryDown    = false;
    bool                    PrimaryReleased= false;
    float                   WheelDeltaY    = 0.0f;
    bool                    ShiftHeld      = false;
    bool                    ControlHeld    = false;
    bool                    AltHeld        = false;
};

struct SplitPaneToolEntry
{
    const char* GroupKey = "";
    const char* ToolKey  = "";
};

struct SplitPaneHeaderLayout
{
    Rectangle2D                    HeaderBounds {};
    float                          RightReservePx = 0.0f; // [px] - Trailing width reserved for view tabs
    std::vector<SplitPaneToolEntry> Tools       {};
    std::vector<Rectangle2D>       ToolRects    {};
};

struct SplitPaneHeaderSpec
{
    std::string_view                       WorkspaceKey {};
    std::string_view                       Title        {};
    std::string_view                       IconSymbol   {};
    ColorRgba                              Accent       { 120u, 190u, 240u, 255u };
    std::span<const SplitPaneToolEntry>    Tools        {};
    float                                  RightReservePx = 0.0f;
};

struct WorkspaceCanvasOverlayReading
{
    std::string StatusLine          {};     // [-]   - Human-readable adapter HUD summary
    uint32_t    ProjectedEdgeCount  = 0u;   // [cnt] - Depth-projected B-rep / UV edges drawn last present
    uint32_t    HandleCount         = 0u;   // [cnt] - Interactive handles drawn last present
    uint32_t    BoundInstanceCount  = 0u;   // [cnt] - Active-layer instances bound into this adapter
    bool        SheetVisible        = false;// [-]   - Optional 2D projection sheet open (UV Sheet)
    bool        EmptyReading        = false;// [-]   - No active layer with compatible instances
};

//------------------------------------------------------------------------------------------------------------------------
//                                               SHARED PROJECTION & HUD HELPERS
//------------------------------------------------------------------------------------------------------------------------

// Applies the exact instance rigid transform + ViewportPanel centre-crop mapping into logical canvas pixels.
[[nodiscard]] bool ProjectLocalPointToCanvas(
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    const GeometricRaster::RigidClusterInstance&   Instance,
    Mathematics::Axis3D                            LocalPoint,
    Rectangle2D                        LogicalCanvas,
    Point2D&                           OutLogicalPoint,
    float&                                         OutViewDepthMeters) noexcept;

void PresentEmptyLayerHint(
    PixelSpace& Surface, Rectangle2D LogicalCanvas,
    std::string_view HintText, ColorRgba Accent);

class WorkspaceCanvasAdapter;

// Renders a docked split-pane header (title + verified Lucide tool capsules) whose lit state & dispatch
// share the exact ToolDeckRepository + ToolShelf memory of the main viewport ToolDeck.
void PresentSplitPaneHeader(
    PixelSpace&                     Surface,
    const WorkspaceCanvasHostContext& Host,
    const WorkspaceCanvasAdapter&   Adapter,
    Rectangle2D                     HeaderBounds,
    const SplitPaneHeaderSpec&      Spec,
    Point2D                         LogicalCursor,
    SplitPaneHeaderLayout&          OutLayout);

[[nodiscard]] bool HandleSplitPaneHeaderPointer(
    const CanvasPointerSample&      Sample,
    WorkspaceCanvasAdapter&         Adapter,
    const SplitPaneHeaderLayout&    Layout,
    std::string_view                WorkspaceKey);

void ConstructCenteredCanvasText(
    PixelSpace& Surface, Rectangle2D Bounds, FontWeightClass Weight,
    float PixelSize, ColorRgba Ink, std::string_view Text);


//------------------------------------------------------------------------------------------------------------------------
//                                                  ADAPTER INTERFACE
//------------------------------------------------------------------------------------------------------------------------

class WorkspaceCanvasAdapter
{
public:
    virtual ~WorkspaceCanvasAdapter() = default;

    [[nodiscard]] virtual ToolDeckHostSurface       QueryHostSurface() const noexcept = 0;
    [[nodiscard]] virtual World::WorkspaceAccessBit QueryWorkspaceBit() const noexcept = 0;
    [[nodiscard]] virtual std::string_view          QueryDisplayLabel() const noexcept = 0;

    [[nodiscard]] const WorkspaceCanvasHostContext& InspectHostContext() const noexcept { return Host; }

    virtual void Bind(const WorkspaceCanvasHostContext& Context) noexcept
    {
        Host = Context;
    }

    // Drops per-slot world/B-rep/UV bindings when the shared world bundle or revision register is replaced/reset.
    virtual void ResetWorldBindings() noexcept {}

    virtual void ActivateReading(const World::WorkspaceLayerReading& NextReading)
    {
        Reading = NextReading;
    }

    virtual void SynchronizeFromWorld() {}
    [[nodiscard]] virtual bool FlushToWorld() { return false; }
    [[nodiscard]] virtual bool HandleCanvasPointer(const CanvasPointerSample& /*Sample*/) { return false; }

    virtual void PresentOverlay(
        PixelSpace&                        Surface,
        const GeometricRaster::PerspectiveCameraBasis& Camera,
        Rectangle2D                        LogicalCanvas)
    {
        (void)Surface;
        (void)Camera;
        (void)LogicalCanvas;
    }

    [[nodiscard]] virtual Rectangle2D QueryWorldViewportRegion(Rectangle2D LogicalCanvas) const noexcept
    {
        return LogicalCanvas;
    }

    virtual void ApplyDefaultShading(ViewportDisplaySettings& InOutSettings) const noexcept = 0;

    [[nodiscard]] virtual bool VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
    {
        (void)Directive;
        return false;
    }
    virtual void ExecuteToolDeckDirective(const ToolDeckDirective& Directive) { (void)Directive; }
    virtual void SynchronizeToolDeckReading(ToolShelf& /*Deck*/) {}

    [[nodiscard]] const World::WorkspaceLayerReading& InspectReading() const noexcept { return Reading; }
    [[nodiscard]] WorkspaceCanvasOverlayReading QueryOverlayReading() const noexcept { return OverlayReading; }
    [[nodiscard]] uint64_t QueryMutationRevision() const noexcept { return MutationRevision; }
    void NotifyObservedRenderEngine(uint32_t EngineOrdinal) noexcept { ObservedEngineOrdinal = EngineOrdinal; }
    [[nodiscard]] uint32_t QueryObservedRenderEngine() const noexcept { return ObservedEngineOrdinal; }

    [[nodiscard]] bool QueryReadingEmpty() const noexcept
    {
        return Reading.OrderedActiveLayers.empty() || OverlayReading.BoundInstanceCount == 0u;
    }

    [[nodiscard]] std::string ConstructEmptyLayerHint() const
    {
        const std::string Label(QueryDisplayLabel());
        return "No layer assigned to " + Label +
               " — select objects in Scene, assign to a layer with " + Label + " enabled";
    }

protected:
    [[nodiscard]] uint32_t CountActiveGeometryInstances() const noexcept;

    WorkspaceCanvasHostContext    Host            {};
    World::WorkspaceLayerReading  Reading         {};
    WorkspaceCanvasOverlayReading OverlayReading  {};
    uint64_t                      MutationRevision = 0ull;
    uint32_t                      ObservedEngineOrdinal = 2u;
};

//------------------------------------------------------------------------------------------------------------------------
//                                      SHADING-POLICY ADAPTER (PAINT / MATERIAL / BAKE / COMPONENT U3 SHELL)
//------------------------------------------------------------------------------------------------------------------------
// Binds the shared world viewport & active-layer visibility immediately in U3; U4 attaches each full authoring session.
class ShadingPolicyCanvasAdapter final : public WorkspaceCanvasAdapter
{
public:
    ShadingPolicyCanvasAdapter(
        ToolDeckHostSurface       Surface,
        World::WorkspaceAccessBit Bit,
        std::string_view          Label,
        uint32_t                  EngineOrdinal,
        uint32_t                  MatCapChannelOrdinal) noexcept
        : HostSurface(Surface)
        , WorkspaceBit(Bit)
        , DisplayLabel(Label)
        , DefaultEngineOrdinal(EngineOrdinal)
        , DefaultMatCapChannelOrdinal(MatCapChannelOrdinal)
    {
    }

    [[nodiscard]] ToolDeckHostSurface       QueryHostSurface() const noexcept override { return HostSurface; }
    [[nodiscard]] World::WorkspaceAccessBit QueryWorkspaceBit() const noexcept override { return WorkspaceBit; }
    [[nodiscard]] std::string_view          QueryDisplayLabel() const noexcept override { return DisplayLabel; }

    void ActivateReading(const World::WorkspaceLayerReading& NextReading) override
    {
        WorkspaceCanvasAdapter::ActivateReading(NextReading);
        OverlayReading.BoundInstanceCount = CountActiveGeometryInstances();
        OverlayReading.EmptyReading       = QueryReadingEmpty();
        OverlayReading.StatusLine         = std::string(DisplayLabel) + " · shared world viewport";
    }

    void PresentOverlay(
        PixelSpace&                        Surface,
        const GeometricRaster::PerspectiveCameraBasis& Camera,
        Rectangle2D                        LogicalCanvas) override;

    void ApplyDefaultShading(ViewportDisplaySettings& InOutSettings) const noexcept override
    {
        InOutSettings.RenderEngineIndex  = DefaultEngineOrdinal;
        InOutSettings.DebugChannelIndex  = 0u;
        InOutSettings.MatcapChannelIndex = DefaultMatCapChannelOrdinal;
        InOutSettings.MatcapShadowIndex  = 1u;
        InOutSettings.MatcapCavityEnabled = true;
    }

private:
    ToolDeckHostSurface       HostSurface                = ToolDeckHostSurface::None;
    World::WorkspaceAccessBit WorkspaceBit               = World::WorkspaceAccessBit::Scene;
    std::string               DisplayLabel               {};
    uint32_t                  DefaultEngineOrdinal       = 1u;
    uint32_t                  DefaultMatCapChannelOrdinal = 0u;
};

} // namespace Frontier::Workspaces::Shared
