/*============================================================================================================================================
                                                        UVCANVASADAPTER.H
============================================================================================================================================*/
// 🧩 UV canvas adapter on the unified world viewport (Phase 0 U3): packs active-layer instances into UDIM tiles inside
//    UVWorkspaceSession, writes UVs/seams/pins back to live ShowcaseGeometryAssets, MatCap Ceramic + 3D UV wireframe
//    overlay, and an on-demand centre-column 2D UV Sheet (split or full tab — never a second 3D scene).

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/Shared/WorkspaceCanvasAdapter.h"
#include "Engine/Workspaces/UV/UVWorkspaceHost.h"

#include <vector>

namespace Frontier::Workspaces::Shared
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class UvSheetPresentation : uint8_t
{
    Hidden3DOnly = 0u, // [-] - Full shared 3D viewport (MatCap Ceramic / PBR + 3D UV wireframe)
    SplitSheet   = 1u, // [-] - Left half = 2D UDIM UV sheet, right half = same shared 3D viewport
    FullSheet    = 2u, // [-] - Entire centre column = 2D UDIM UV sheet tab
};

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct UvBoundInstanceSlice
{
    OutlinerSlotToken            Slot            {};   // [id]  - Shared Outliner row
    std::size_t                  ObjectIndex     = 0u; // [idx] - ShowcaseBundle::Objects index
    World::InstanceToken         Instance        {};   // [id]  - World instance token
    World::GeometryInstanceToken Geometry        {};   // [id]  - GeometryRevisionRegister slot
    uint32_t                     FirstFace       = 0u; // [idx] - First face in combined UV network
    uint32_t                     FaceCount       = 0u; // [cnt] - Faces owned in combined UV network
    uint32_t                     UdimNumber      = 1001u; // [code] - Assigned UDIM tile
    float                        TileOffsetU     = 0.0f;  // [uv]   - Horizontal UDIM shift applied in combined network
    uint64_t                     ObservedGeometryRevision = 0ull;
    uint64_t                     ObservedUvRevision       = 0ull;
};

//------------------------------------------------------------------------------------------------------------------------
//                                                    UV CANVAS ADAPTER
//------------------------------------------------------------------------------------------------------------------------

class UvCanvasAdapter final : public WorkspaceCanvasAdapter
{
public:
    [[nodiscard]] ToolDeckHostSurface       QueryHostSurface() const noexcept override { return ToolDeckHostSurface::Uv; }
    [[nodiscard]] World::WorkspaceAccessBit QueryWorkspaceBit() const noexcept override { return World::WorkspaceAccessBit::Uv; }
    [[nodiscard]] std::string_view          QueryDisplayLabel() const noexcept override { return "UV"; }

    void ResetWorldBindings() noexcept override;
    void ActivateReading(const World::WorkspaceLayerReading& NextReading) override;
    void SynchronizeFromWorld() override;
    [[nodiscard]] bool FlushToWorld() override;
    [[nodiscard]] bool HandleCanvasPointer(const CanvasPointerSample& Sample) override;

    void PresentOverlay(
        PixelSpace&                        Surface,
        const GeometricRaster::PerspectiveCameraBasis& Camera,
        Rectangle2D                        LogicalCanvas) override;

    void ApplyDefaultShading(ViewportDisplaySettings& InOutSettings) const noexcept override
    {
        InOutSettings.RenderEngineIndex   = 0u; // MatCap
        InOutSettings.MatcapChannelIndex  = 1u; // 1 = Ceramic
        InOutSettings.MatcapShadowIndex   = 1u; // Contact shadow
        InOutSettings.MatcapCavityEnabled = true;
        InOutSettings.MatcapCavityStrength = 1.0f;
        InOutSettings.DebugChannelIndex   = 0u;
    }

    [[nodiscard]] bool VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept override;
    void               ExecuteToolDeckDirective(const ToolDeckDirective& Directive) override;
    void               SynchronizeToolDeckReading(ToolShelf& Deck) override;

    // ---- Sheet & direct UV entry points --------------------------------------------------------------------
    void AssignSheetPresentation(UvSheetPresentation NextMode) noexcept;
    void ToggleSheetPresentation() noexcept;
    [[nodiscard]] UvSheetPresentation QuerySheetPresentation() const noexcept { return SheetMode; }
    [[nodiscard]] Rectangle2D QueryViewportRegion(Rectangle2D LogicalCanvas) const noexcept;
    [[nodiscard]] Rectangle2D QueryWorldViewportRegion(Rectangle2D LogicalCanvas) const noexcept override
    {
        return QueryViewportRegion(LogicalCanvas);
    }
    [[nodiscard]] Rectangle2D QueryLastSheetTabPhysical() const noexcept { return LastSheetTabPhysical; }
    [[nodiscard]] Rectangle2D QueryLastViewportTabPhysical() const noexcept { return LastViewportTabPhysical; }

    [[nodiscard]] bool     MarkSharpSeamsOnActiveLayer(float ThresholdDegrees = 35.0f);
    [[nodiscard]] bool     AutoUnwrapActiveLayer();
    [[nodiscard]] uint64_t QueryLastFlushRevision() const noexcept { return LastFlushRevision; }
    [[nodiscard]] std::span<const UvBoundInstanceSlice> QueryBoundSlices() const noexcept { return Slices; }

    [[nodiscard]] UVWorkspaceSession&       AccessUvSession() noexcept { return UvHost.AccessSession(); }
    [[nodiscard]] const UVWorkspaceSession& InspectUvSession() const noexcept { return UvHost.InspectSession(); }

private:
    void RebuildCombinedNetworkFromWorld();
    [[nodiscard]] uint64_t ComputeWorldContentSignature() const noexcept;
    void PresentUvSheet2D(PixelSpace& Surface, Rectangle2D SheetBounds);
    [[nodiscard]] Point2D ProjectUvToSheet(Mathematics::UVAxes Uv, Rectangle2D SheetInner) const noexcept;

    UVWorkspaceHost                  UvHost            {};
    std::vector<UvBoundInstanceSlice>  Slices            {};
    std::vector<uint32_t>            UdimTiles         {};
    std::vector<std::size_t>         LastChosenObjects {};
    uint64_t                         ObservedReadingRevision = 0ull;
    uint64_t                         ObservedContentSignature = 0ull;
    uint64_t                         LastFlushRevision = 0ull;
    uint64_t                         LastFlushedSessionUvRevision = 0ull;
    bool                             UvDragDirty       = false;
    UvSheetPresentation              SheetMode         = UvSheetPresentation::SplitSheet;
    Rectangle2D          LastViewportTabPhysical {};
    Rectangle2D          LastSheetTabPhysical {};
    Rectangle2D          LastSheetInnerLogical {};
    Rectangle2D          LastViewTabLogical {};
    Rectangle2D          LastSplitTabLogical {};
    Rectangle2D          LastSheetTabLogical {};
    bool                             UvDragging        = false;
    uint32_t                         DraggedFaceIndex  = 0xFFFFFFFFu;
    Point2D              DragLastLogical   {};
    SplitPaneHeaderLayout LeftHeaderLayout  {};
    SplitPaneHeaderLayout RightHeaderLayout {};
    SplitPaneHeaderLayout FullHeaderLayout  {};
};

} // namespace Frontier::Workspaces::Shared
