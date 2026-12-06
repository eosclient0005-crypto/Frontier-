/*============================================================================================================================================
                                                     MATERIALCANVASADAPTER.H
============================================================================================================================================*/
// 🧩 Phase 0 U4 Material canvas adapter on the unified world viewport: per-entity MaterialDocumentTab keyed by scene
//    entity, DynamicSurfaceResolver -> live SurfaceMaterial publish (clearcoat / tint / roughness / presets), active-layer
//    ray-pick entity switching, and in-viewport clearcoat/preset chips. Never substitutes a shaderball specimen when a
//    scene layer entity is bound; preserves Paint/Bake texture channel ordinals across every material edit.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/Shared/SharedLayerSurfaceOps.h"
#include "Engine/MaterialSpace/Dynamic/DynamicSurfaceResolver.h"
#include "Engine/Workspaces/Material/MaterialWorkspaceSession.h"

#include <unordered_map>

namespace Frontier::Workspaces::Shared
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct MaterialEntityDocument
{
    OutlinerSlotToken            Slot                       {};
    World::GeometryInstanceToken Geometry                   {};
    MaterialDocumentTab          Document                   {};
    uint64_t                     LastPublishedWorldSignature = 0ull;
    uint64_t                     LastObservedWorldSignature  = 0ull;
    // Authored scene entities start as static OpenPBR surfaces (false): ResolveDynamicSurface's procedural
    // preset switch would otherwise clobber artist clearcoat/roughness/metalness edits with preset constants.
    bool                         ProceduralPresetActive        = false;
};

//------------------------------------------------------------------------------------------------------------------------
//                                                 MATERIAL CANVAS ADAPTER
//------------------------------------------------------------------------------------------------------------------------

class MaterialCanvasAdapter final : public WorkspaceCanvasAdapter
{
public:
    [[nodiscard]] ToolDeckHostSurface       QueryHostSurface() const noexcept override { return ToolDeckHostSurface::Material; }
    [[nodiscard]] World::WorkspaceAccessBit QueryWorkspaceBit() const noexcept override { return World::WorkspaceAccessBit::Material; }
    [[nodiscard]] std::string_view          QueryDisplayLabel() const noexcept override { return "Material"; }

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
        InOutSettings.RenderEngineIndex   = 1u; // OpenPBR Direct (or user Surfel GI override)
        InOutSettings.DebugChannelIndex   = 0u;
        InOutSettings.MatcapChannelIndex  = 0u;
        InOutSettings.MatcapShadowIndex   = 1u;
        InOutSettings.MatcapCavityEnabled = true;
    }

    [[nodiscard]] bool VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept override;
    void               ExecuteToolDeckDirective(const ToolDeckDirective& Directive) override;
    void               SynchronizeToolDeckReading(ToolShelf& Deck) override;

    // ---- Direct entity-material entry points (validator, chips & keyboard) ---------------------------------
    [[nodiscard]] bool AssignClearcoatOnActiveEntity(float CoatWeight, float CoatRoughness);
    [[nodiscard]] bool TintActiveEntityBaseColor(Mathematics::LinearRGB LinearTint);
    [[nodiscard]] bool AssignRoughnessMetalnessOnActiveEntity(float Roughness, float Metalness);
    [[nodiscard]] bool ApplyPresetToActiveEntity(MaterialSpace::Dynamic::DynamicPresetIdentity Identity);
    [[nodiscard]] bool SelectEntityInActiveLayer(OutlinerSlotToken Slot);

    [[nodiscard]] OutlinerSlotToken             QueryActiveEntitySlot() const noexcept { return ActiveSlot; }
    [[nodiscard]] std::size_t                   QueryBoundEntityDocumentCount() const noexcept { return DocumentsBySlotId.size(); }
    [[nodiscard]] std::size_t                   QueryActiveLayerEntityCount() const noexcept { return Slices.size(); }
    [[nodiscard]] uint64_t                      QueryLastFlushRevision() const noexcept { return LastFlushRevision; }
    [[nodiscard]] MaterialSpace::SurfaceMaterial QueryActiveEntityWorldMaterial() const;

    [[nodiscard]] MaterialWorkspaceSession&       AccessSession() noexcept { return Session; }
    [[nodiscard]] const MaterialWorkspaceSession& InspectSession() const noexcept { return Session; }
    void               MarkRecipeDirtyFromInspector() noexcept { RecipeDirty = true; }
    [[nodiscard]] bool CanReloadSavedPreset() const noexcept { return !LastSavedRecipePath.empty(); }
    [[nodiscard]] bool PublishInspectorRecipeToWorld() { return PublishActiveRecipeToWorld(false); }
    void               SaveInspectorTabBackToDocument() { SaveActiveTabBackToDocument(); }

private:
    void SwitchActiveEntity(OutlinerSlotToken Slot, std::size_t ObjectIndex);
    void SaveActiveTabBackToDocument();
    [[nodiscard]] OutlinerSlotToken ResolveTargetSlot(std::size_t& OutObjectIndex) const noexcept;
    [[nodiscard]] bool PublishActiveRecipeToWorld(bool ForcePublish);

    MaterialWorkspaceSession                               Session           {};
    std::vector<ActiveLayerGeometrySlice>                  Slices            {};
    std::unordered_map<uint32_t, MaterialEntityDocument>   DocumentsBySlotId {};
    OutlinerSlotToken                                      ActiveSlot        {};
    std::size_t                                            ActiveObjectIndex = 0u;
    uint64_t                                               LastObservedReadingRevision = 0ull;
    uint64_t                                               LastFlushRevision = 0ull;
    bool                                                   RecipeDirty       = false;
    bool                                                   ApplyingExternalWorldSeed = false;
    std::string                                            LastSavedRecipePath {};

};

} // namespace Frontier::Workspaces::Shared
