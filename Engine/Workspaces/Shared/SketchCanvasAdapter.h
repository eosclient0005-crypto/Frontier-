/*============================================================================================================================================
                                                      SKETCHCANVASADAPTER.H
============================================================================================================================================*/
// 🧩 B-rep CAD canvas adapter on the unified world viewport (Phase 0 U3): ModelPartition + BodyToken per active-layer
//    instance, ApplyFaceOperation(Extrude) & Boolean Union -> TessellateBody -> live ShowcaseGeometryAsset publish.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/Shared/WorkspaceCanvasAdapter.h"
#include "Engine/GeometrySpace/Parametric/Connectivity/ModelPartition.h"

#include <unordered_map>

namespace Frontier::Workspaces::Shared
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct BRepAuthoringLink
{
    OutlinerSlotToken                          Slot            {};      // [id]  - Shared Outliner row
    World::GeometryInstanceToken               Geometry        {};      // [id]  - GeometryRevisionRegister slot
    GeometrySpace::Parametric::ModelPartition  Partition       {};      // [-]   - Exact B-rep topology & analytic carriers
    GeometrySpace::Parametric::BodyToken       Body            {};      // [id]  - Live solid body token
    uint32_t                                   ExtrusionCount  = 0u;    // [cnt] - Applied face/profile extrusions
    double                                     LastExtrudeMeters = 0.0; // [m]   - Most recent extrusion extent
    bool                                       BRepBound       = false; // [-]   - True when Partition/Body authenticated
};

enum class SketchProfileShape : uint8_t
{
    None      = 0u,
    Rectangle = 1u,
    Circle    = 2u,
    Polygon   = 3u,
};

//------------------------------------------------------------------------------------------------------------------------
//                                                  SKETCH CANVAS ADAPTER
//------------------------------------------------------------------------------------------------------------------------

class SketchCanvasAdapter final : public WorkspaceCanvasAdapter
{
public:
    [[nodiscard]] ToolDeckHostSurface       QueryHostSurface() const noexcept override { return ToolDeckHostSurface::Sketcher; }
    [[nodiscard]] World::WorkspaceAccessBit QueryWorkspaceBit() const noexcept override { return World::WorkspaceAccessBit::Sketcher; }
    [[nodiscard]] std::string_view          QueryDisplayLabel() const noexcept override { return "Sketcher"; }

    void ActivateReading(const World::WorkspaceLayerReading& NextReading) override;
    void SynchronizeFromWorld() override;
    void ResetWorldBindings() noexcept override;
    [[nodiscard]] bool HandleCanvasPointer(const CanvasPointerSample& Sample) override;

    void PresentOverlay(
        PixelSpace&                        Surface,
        const GeometricRaster::PerspectiveCameraBasis& Camera,
        Rectangle2D                        LogicalCanvas) override;

    void ApplyDefaultShading(ViewportDisplaySettings& InOutSettings) const noexcept override
    {
        InOutSettings.RenderEngineIndex   = 0u; // MatCap
        InOutSettings.MatcapChannelIndex  = 0u; // 0 = Clay
        InOutSettings.MatcapShadowIndex   = 1u; // Contact shadow
        InOutSettings.MatcapCavityEnabled = true;
        InOutSettings.MatcapCavityStrength = 1.15f;
        InOutSettings.DebugChannelIndex   = 0u;
    }

    [[nodiscard]] bool VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept override;
    void               ExecuteToolDeckDirective(const ToolDeckDirective& Directive) override;
    void               SynchronizeToolDeckReading(ToolShelf& Deck) override;

    // ---- Direct CAD entry points (shared with keyboard shortcuts & validation) -----------------------------
    [[nodiscard]] bool EnsureBrepLink(OutlinerSlotToken Slot);
    [[nodiscard]] bool ExtrudeTopFace(OutlinerSlotToken Slot, double DistanceMeters, bool InteractiveSag = false);
    // Phase 0 U4: constructs a fresh B-rep block (e.g. Rear Spoiler) as a NEW live entity inside the active Sketcher
    // layer, registers it in WorkspaceLayerRegister, and binds its BRepAuthoringLink for immediate top-face extrudes.
    [[nodiscard]] OutlinerSlotToken ConstructBrepPrismInActiveLayer(
        std::string_view     Title,
        Mathematics::Axis3D  WorldBaseCenter,
        Mathematics::Axis2D  HalfExtentsXY,
        double               HeightMeters,
        ColorRgba            PreviewTint = { 214u, 196u, 168u, 255u });
    [[nodiscard]] bool ExtrudeSketchProfile(
        OutlinerSlotToken       Slot,
        SketchProfileShape      Shape,
        Mathematics::Axis3D     LocalBaseCenter,
        Mathematics::Axis2D     HalfExtentsXY,
        double                  HeightMeters,
        bool                    UnionIntoBody = true);
    [[nodiscard]] bool RetessellateThenPublish(OutlinerSlotToken Slot, bool InteractiveSag = false);

    [[nodiscard]] const BRepAuthoringLink* FindBrepLink(OutlinerSlotToken Slot) const noexcept;
    [[nodiscard]] uint32_t QueryBoundBrepCount() const noexcept;
    [[nodiscard]] SketchProfileShape QueryActiveSketchShape() const noexcept { return ActiveSketchShape; }
    [[nodiscard]] bool QueryEdgesOverlayEnabled() const noexcept { return EdgesOverlayEnabled; }
    [[nodiscard]] Point2D QueryLastHandleLogical() const noexcept { return LastHandleLogical; }

private:
    [[nodiscard]] OutlinerSlotToken ResolveEditTargetSlot() const noexcept;
    [[nodiscard]] GeometrySpace::Parametric::FaceToken FindTopPlanarFace(const BRepAuthoringLink& Link) const noexcept;

    std::unordered_map<uint32_t, BRepAuthoringLink> LinksBySlotId {};
    SketchProfileShape ActiveSketchShape    = SketchProfileShape::None;
    std::string        ActiveToolKey        = "select";
    bool               EdgesOverlayEnabled  = true;
    bool               GridOverlayEnabled   = true;
    bool               SectionToggleEnabled = false;
    bool               XrayToggleEnabled    = false;
    bool               MeasureToggleEnabled = false;
    bool               HandleDragging       = false;
    OutlinerSlotToken  DraggedSlot          {};
    float              DragAccumPixels      = 0.0f;
    Point2D LastHandleLogical   {};
};

} // namespace Frontier::Workspaces::Shared
