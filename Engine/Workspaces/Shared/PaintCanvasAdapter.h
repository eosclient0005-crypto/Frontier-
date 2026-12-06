/*============================================================================================================================================
                                                      PAINTCANVASADAPTER.H
============================================================================================================================================*/
// 🎨 Phase 0 U4 Texture Paint canvas adapter on the unified world viewport: per-entity PaintDocumentSnapshot + undo/redo
//    keyed by scene entity, 3D ray-pick -> UV brush dabs restricted to the active Paint layer, 2D entity UV paint sheet
//    (Split / Full / 3D-only), and immediate SrgbColor + LinearOrm + CoatParameters slice publish into the shared world
//    (preserving baked AO / normal slices). Never builds or draws a teapot study when scene entities are bound.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/Shared/SharedLayerSurfaceOps.h"
#include "Engine/Workspaces/Texturing/TexturePaintSession.h"

#include <unordered_map>

namespace Frontier::Workspaces::Shared
{

enum class PaintSheetPresentation : uint8_t
{
    Hidden3DOnly = 0u,
    SplitSheet   = 1u,
    FullSheet    = 2u,
};

struct PaintEntityDocument
{
    OutlinerSlotToken                  Slot                         {};
    World::GeometryInstanceToken       Geometry                     {};
    PaintDocumentSnapshot              Snapshot                     {};
    std::vector<PaintDocumentSnapshot> UndoHistory                  {};
    std::vector<PaintDocumentSnapshot> RedoHistory                  {};
    uint64_t                           LastPublishedContentRevision = 0ull;
};

class PaintCanvasAdapter final : public WorkspaceCanvasAdapter
{
public:
    [[nodiscard]] ToolDeckHostSurface       QueryHostSurface() const noexcept override { return ToolDeckHostSurface::TexturePaint; }
    [[nodiscard]] World::WorkspaceAccessBit QueryWorkspaceBit() const noexcept override { return World::WorkspaceAccessBit::Paint; }
    [[nodiscard]] std::string_view          QueryDisplayLabel() const noexcept override { return "Texture Paint"; }

    ~PaintCanvasAdapter() noexcept override;

    void ResetWorldBindings() noexcept override;
    void ActivateReading(const World::WorkspaceLayerReading& NextReading) override;
    void SynchronizeFromWorld() override;
    [[nodiscard]] bool FlushToWorld() override;
    [[nodiscard]] bool HandleCanvasPointer(const CanvasPointerSample& Sample) override;

    void PresentOverlay(
        PixelSpace&                                    Surface,
        const GeometricRaster::PerspectiveCameraBasis& Camera,
        Rectangle2D                                    LogicalCanvas) override;

    [[nodiscard]] Rectangle2D QueryWorldViewportRegion(Rectangle2D LogicalCanvas) const noexcept override;

    void ApplyDefaultShading(ViewportDisplaySettings& InOutSettings) const noexcept override
    {
        InOutSettings.RenderEngineIndex   = 1u; // OpenPBR Direct — live painted albedo/ORM/coat on the shared entity
        InOutSettings.DebugChannelIndex   = 0u;
        InOutSettings.MatcapChannelIndex  = 0u;
        InOutSettings.MatcapShadowIndex   = 1u;
        InOutSettings.MatcapCavityEnabled = true;
    }

    [[nodiscard]] bool VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept override;
    void               ExecuteToolDeckDirective(const ToolDeckDirective& Directive) override;
    void               SynchronizeToolDeckReading(ToolShelf& Deck) override;

    // ---- Direct entity paint entry points (validator, chips & keyboard) ------------------------------------
    void AssignSheetPresentation(PaintSheetPresentation NextMode) noexcept { SheetMode = NextMode; }
    [[nodiscard]] PaintSheetPresentation QuerySheetPresentation() const noexcept { return SheetMode; }

    [[nodiscard]] bool ApplyUvDabOnActiveEntity(const PaintStrokeDabSpec& Dab, bool PushUndo = true);
    [[nodiscard]] bool ApplyUvDabsOnActiveEntity(std::span<const PaintStrokeDabSpec> Dabs, std::string_view LayerName = {});
    // Stamps a red stripe both across UV space and by splatting real UV dabs onto side-band triangles in local space,
    // so every UV chart of the entity receives continuous paint regardless of unwrap layout.
    [[nodiscard]] bool StampRedStripeOnActiveEntity(
        ColorRgba StripeTint = { 225u, 32u, 36u, 255u },
        uint32_t  LocalBandAxis = 2u,
        float     BandCenterNormalized = 0.52f,
        float     BandHalfThicknessNormalized = 0.045f);
    [[nodiscard]] bool SampleInkFromCanvas(Point2D LogicalCursor, Rectangle2D LogicalCanvas);
    [[nodiscard]] bool SelectEntityInActiveLayer(OutlinerSlotToken Slot);

    [[nodiscard]] OutlinerSlotToken QueryActiveEntitySlot() const noexcept { return ActiveSlot; }
    [[nodiscard]] std::size_t       QueryBoundEntityDocumentCount() const noexcept { return DocumentsBySlotId.size(); }
    [[nodiscard]] uint64_t          QueryLastFlushRevision() const noexcept { return LastFlushRevision; }
    [[nodiscard]] std::span<const uint8_t> QueryActiveAlbedoRgba8() const noexcept { return CachedAlbedoRgba8; }
    [[nodiscard]] uint32_t          QueryActiveAlbedoResolution() const noexcept { return CachedSliceResPx; }

    [[nodiscard]] TexturePaintSession&       AccessSession() noexcept { return Session; }
    [[nodiscard]] const TexturePaintSession& InspectSession() const noexcept { return Session; }
    void               SaveActiveDocumentBack();
    [[nodiscard]] bool PublishInspectorPaintToWorld() { PaintDirty = true; SaveActiveDocumentBack(); return FlushToWorld(); }

private:
    void SwitchActiveEntity(OutlinerSlotToken Slot, std::size_t ObjectIndex);
    [[nodiscard]] OutlinerSlotToken ResolveTargetSlot(std::size_t& OutObjectIndex) const noexcept;
    [[nodiscard]] bool PublishActivePaintToWorld();
    bool ApplyStrokeAtUv(float U, float V, float Du, float Dv, bool InitialPress, bool AltHeld);
    void PresentPaintSheet2D(PixelSpace& Surface, Rectangle2D SheetBounds);

    TexturePaintSession                              Session           {};
    std::vector<ActiveLayerGeometrySlice>            Slices            {};
    std::unordered_map<uint32_t, PaintEntityDocument> DocumentsBySlotId {};
    OutlinerSlotToken                                ActiveSlot        {};
    std::size_t                                      ActiveObjectIndex = 0u;
    uint64_t                                         LastFlushRevision = 0ull;
    bool                                             PaintDirty        = false;
    bool                                             StrokeActive      = false;
    bool                                             HasLastStrokeUv   = false;
    float                                            LastStrokeU       = 0.0f;
    float                                            LastStrokeV       = 0.0f;

    PaintSheetPresentation                           SheetMode         = PaintSheetPresentation::SplitSheet;
    std::vector<uint8_t>                             CachedAlbedoRgba8 {};
    uint32_t                                         CachedSliceResPx  = 0u;
    std::vector<uint8_t>                             CachedCoverage    {};
    ImTextureData                                    SheetTexture      {};

    Rectangle2D LastViewTabRect  {};
    Rectangle2D LastSplitTabRect {};
    Rectangle2D LastSheetTabRect {};
    Rectangle2D LastSheetInner   {};
    SplitPaneHeaderLayout LeftHeaderLayout  {};
    SplitPaneHeaderLayout RightHeaderLayout {};
    SplitPaneHeaderLayout FullHeaderLayout  {};
};

} // namespace Frontier::Workspaces::Shared
