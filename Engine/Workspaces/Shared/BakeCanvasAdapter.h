/*============================================================================================================================================
                                                       BAKECANVASADAPTER.H
============================================================================================================================================*/
// 🥖 Phase 0 U4 Texture Bake canvas adapter on the unified world viewport: binds active-Bake-layer scene entities
//    directly as low/high study pairs (primary selection = low target; second compatible entity = high source, or
//    self-AO when alone), runs BakingWorkspaceSession on the shared Vulkan device, and publishes TangentNormal +
//    LinearOrm (preserving Paint roughness/metalness in G/B) slices straight onto the live world entity.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/Shared/SharedLayerSurfaceOps.h"
#include "Engine/Workspaces/Texturing/BakingWorkspaceSession.h"

#include <memory>
#include <unordered_map>

namespace Frontier::Workspaces::Shared
{

struct BakeEntityRecord
{
    OutlinerSlotToken                   Slot                {};
    World::GeometryInstanceToken        LowGeometry         {};
    OutlinerSlotToken                   HighSourceSlot      {};
    BakedPaintChannelTransfer           Transfer            {};
    std::array<bool, BakingWorkspaceSession::TargetCount> SelectedTargets {};
    uint32_t                            TargetResolutionPx  = 256u;
    float                               FrontCageMeters     = 0.10f;
    float                               RearCageMeters      = 0.10f;
    float                               AoMaxRayMeters      = 0.35f;
    int32_t                             AoSampleCount       = 8;
    int32_t                             EdgePaddingPx       = 4;
    uint64_t                            CompletedBakeRev    = 0ull;
    uint64_t                            PublishedBakeRev    = 0ull;
};

class BakeCanvasAdapter final : public WorkspaceCanvasAdapter
{
public:
    ~BakeCanvasAdapter() noexcept override;

    [[nodiscard]] ToolDeckHostSurface       QueryHostSurface() const noexcept override { return ToolDeckHostSurface::Baking; }
    [[nodiscard]] World::WorkspaceAccessBit QueryWorkspaceBit() const noexcept override { return World::WorkspaceAccessBit::Bake; }
    [[nodiscard]] std::string_view          QueryDisplayLabel() const noexcept override { return "Texture Bake"; }

    void ResetWorldBindings() noexcept override;
    void ActivateReading(const World::WorkspaceLayerReading& NextReading) override;
    void SynchronizeFromWorld() override;
    [[nodiscard]] bool FlushToWorld() override;
    [[nodiscard]] bool HandleCanvasPointer(const CanvasPointerSample& Sample) override;

    void PresentOverlay(
        PixelSpace&                                    Surface,
        const GeometricRaster::PerspectiveCameraBasis& Camera,
        Rectangle2D                                    LogicalCanvas) override;

    void ApplyDefaultShading(ViewportDisplaySettings& InOutSettings) const noexcept override
    {
        InOutSettings.RenderEngineIndex   = 1u; // OpenPBR Direct — evaluates bound normal & AO slices
        InOutSettings.DebugChannelIndex   = 0u;
        InOutSettings.MatcapChannelIndex  = 0u;
        InOutSettings.MatcapShadowIndex   = 1u;
        InOutSettings.MatcapCavityEnabled = true;
    }

    [[nodiscard]] bool VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept override;
    void               ExecuteToolDeckDirective(const ToolDeckDirective& Directive) override;
    void               SynchronizeToolDeckReading(ToolShelf& Deck) override;

    // ---- Direct shared-layer bake entry points -------------------------------------------------------------
    [[nodiscard]] bool RunBakeNow(bool BakeOnlyInspected = false, bool WantTangentNormal = true, bool WantAmbientOcclusion = true);
    [[nodiscard]] bool PublishBakedSlicesToWorld();
    [[nodiscard]] bool SelectEntityInActiveLayer(OutlinerSlotToken Slot);
    void               AssignHighSourceOverride(OutlinerSlotToken HighSlot) noexcept { HighSourceOverride = HighSlot; PairDirty = true; }

    [[nodiscard]] OutlinerSlotToken        QueryActiveEntitySlot() const noexcept { return ActiveSlot; }
    [[nodiscard]] OutlinerSlotToken        QueryHighSourceSlot() const noexcept { return ResolvedHighSlot; }
    [[nodiscard]] const BakeEntityRecord*  QueryActiveRecord() const noexcept;
    [[nodiscard]] BakingWorkspaceSession&  AccessSession() noexcept { return Session; }
    [[nodiscard]] uint64_t                 QueryLastFlushRevision() const noexcept { return LastFlushRevision; }
    bool                                   EnsureSessionPairBound();
    void                                   AdvanceBakeIfActive();
    void                                   SaveActiveRecordFromInspector() { SaveActiveRecordBack(); }

private:
    void SwitchActiveEntity(OutlinerSlotToken Slot, std::size_t ObjectIndex);
    void SaveActiveRecordBack();
    [[nodiscard]] OutlinerSlotToken ResolveTargetSlot(std::size_t& OutObjectIndex) const noexcept;
    [[nodiscard]] OutlinerSlotToken ResolveHighSourceSlot() const noexcept;

    BakingWorkspaceSession                                       Session           {};
    GeometricRaster::VulkanInterchange*                          AttachedDevice    = nullptr;
    std::filesystem::path                                        AttachedShaderDir {};
    std::vector<ActiveLayerGeometrySlice>                        Slices            {};
    std::unordered_map<uint32_t, std::unique_ptr<BakeEntityRecord>> RecordsBySlotId {};
    OutlinerSlotToken                                            ActiveSlot        {};
    std::size_t                                                  ActiveObjectIndex = 0u;
    OutlinerSlotToken                                            HighSourceOverride{};
    OutlinerSlotToken                                            ResolvedHighSlot  {};
    OutlinerSlotToken                                            BoundLowSlot      {};
    OutlinerSlotToken                                            BoundHighSlot     {};
    uint64_t                                                     BoundLowGeomRev   = 0ull;
    bool                                                         PairDirty         = true;
    bool                                                         TransferDirty     = false;
    bool                                                         MapCardVisible    = true;
    uint64_t                                                     LastFlushRevision = 0ull;

    ImTextureData MapTexture      {};
    Rectangle2D   LastMapCloseRect   {};
    uint32_t      UploadedMapKind = 0u; // 0=none, 1=normal, 2=AO, 3=curvature
    uint64_t      UploadedMapRev  = 0ull;

};

} // namespace Frontier::Workspaces::Shared
