/*============================================================================================================================================
                                                      OUTLINERLAYERADAPTER.H
============================================================================================================================================*/
// 🧩 Two-way adapter between OutlinerPanel rows, World::WorkspaceLayerRegister, ShowcaseWorldSceneBundle world poses &
//    one atomic cross-domain undo ledger per multi-select drag / enclosure edit (Phase 0 U2).

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/GeometricRaster/GlobalIllumination/ShowcaseGalleryScene.h"
#include "Engine/World/WorldInstanceRegister.h"
#include "Engine/World/WorkspaceLayerRegister.h"

#include <cstdint>
#include <deque>
#include <functional>
#include <unordered_map>
#include <vector>

namespace Frontier
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct OutlinerEnclosureUndoCheckpoint
{
    std::vector<OutlinerRecordEntry> EntriesBefore    {};
    std::vector<OutlinerRecordEntry> EntriesAfter     {};
    std::vector<OutlinerSlotToken>   SelectionBefore  {};
    std::vector<OutlinerSlotToken>   SelectionAfter   {};
    OutlinerSlotToken                AnchorBefore     {};
    OutlinerSlotToken                AnchorAfter      {};
    bool                             RegisterStepped  = false;
    std::string                      Label            {};
};

//------------------------------------------------------------------------------------------------------------------------
//                                                    ADAPTER PROTOTYPE
//------------------------------------------------------------------------------------------------------------------------

class OutlinerLayerAdapter
{
public:
    static constexpr uint32_t MaxEnclosureUndoCheckpoints = 64u;

    OutlinerLayerAdapter() noexcept = default;

    void Bind(
        World::WorkspaceLayerRegister&             Register,
        OutlinerPanel&                             Outliner,
        GeometricRaster::ShowcaseWorldSceneBundle* Bundle           = nullptr,
        World::WorldInstanceRegister*              WorldRegister    = nullptr);
    void Unbind() noexcept;

    void ConfigureWorkspace(World::WorkspaceAccessBit Workspace);
    void ConfigureHostMutationCallback(std::function<void()> Callback) noexcept;
    void ConfigureWorldTokenResolver(std::function<World::InstanceToken(OutlinerSlotToken)> Resolver);

    // Registers any unmapped GeometryVolume rows into WorkspaceLayerRegister and reconciles layer/Unassigned rows.
    void SynchronizeFromRegister();
    void BindInstanceSlot(OutlinerSlotToken Slot, World::InstanceToken Instance, bool GlassSurface = false);
    void BindLayerSlot(OutlinerSlotToken Slot, World::WorkspaceLayerToken Layer);

    bool ApplyEnclosureEdit(const OutlinerEnclosureEditDirective& Edit);
    bool ApplyUndo();
    bool ApplyRedo();

    [[nodiscard]] OutlinerSlotToken          QuerySlotForInstance(World::InstanceToken Instance) const noexcept;
    [[nodiscard]] World::InstanceToken       QueryInstanceForSlot(OutlinerSlotToken Slot) const noexcept;
    [[nodiscard]] OutlinerSlotToken          QuerySlotForLayer(World::WorkspaceLayerToken Layer) const noexcept;
    [[nodiscard]] World::WorkspaceLayerToken QueryLayerForSlot(OutlinerSlotToken Slot) const noexcept;
    [[nodiscard]] OutlinerSlotToken          QueryUnassignedSlot() const noexcept { return UnassignedSlot; }
    [[nodiscard]] uint32_t                   QueryUndoCount() const noexcept { return static_cast<uint32_t>(UndoLedger.size()); }
    [[nodiscard]] uint32_t                   QueryRedoCount() const noexcept { return static_cast<uint32_t>(RedoLedger.size()); }
    [[nodiscard]] uint32_t                   QueryLastMovedInstanceCount() const noexcept { return LastMovedInstanceCount; }

private:
    void RefreshWorldPoseLinks(std::span<const OutlinerSlotToken> TouchedSlots) noexcept;
    void ReorderRegisteredRowsToMatchRegister();
    [[nodiscard]] World::WorkspaceLayerToken ResolveEnclosingLayerOfSlot(OutlinerSlotToken Slot) const noexcept;
    void PushEnclosureUndo(OutlinerEnclosureUndoCheckpoint&& Checkpoint);

    World::WorkspaceLayerRegister*             Register      = nullptr;
    OutlinerPanel*                             Outliner      = nullptr;
    GeometricRaster::ShowcaseWorldSceneBundle* Bundle        = nullptr;
    World::WorldInstanceRegister*              WorldRegister = nullptr;

    std::unordered_map<uint32_t, World::InstanceToken>       InstanceBySlot   {}; // [key: OutlinerSlotToken.Identifier]
    std::unordered_map<uint32_t, OutlinerSlotToken>          SlotByInstance   {}; // [key: InstanceToken.SlotIndex]
    std::unordered_map<uint64_t, OutlinerSlotToken>          SlotByLayerSerial{}; // [key: WorkspaceLayerFolderEntry.Serial]
    OutlinerSlotToken                                        UnassignedSlot   {};
    uint32_t                                                 NextSyntheticSlot = 1u;
    uint32_t                                                 LastMovedInstanceCount = 0u;
    bool                                                     ApplyingSync    = false;

    std::deque<OutlinerEnclosureUndoCheckpoint>              UndoLedger      {};
    std::deque<OutlinerEnclosureUndoCheckpoint>              RedoLedger      {};
    std::function<void()>                                    HostMutationCallback {};
    std::function<World::InstanceToken(OutlinerSlotToken)>   WorldTokenResolver   {};
};

} // namespace Frontier
