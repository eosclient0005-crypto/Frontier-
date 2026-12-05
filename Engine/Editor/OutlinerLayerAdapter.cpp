/*============================================================================================================================================
                                                     OUTLINERLAYERADAPTER.CPP
============================================================================================================================================*/
// 🧩 Implementation of Outliner <-> WorkspaceLayerRegister synchronization, multi-drag enclosure sink with world-pose
//    preservation, and single-step cross-domain undo/redo.

#include "Engine/Editor/OutlinerLayerAdapter.h"

#include <algorithm>
#include <cmath>
#include <cstdlib>

namespace Frontier
{

namespace
{

[[nodiscard]] bool QuerySpecialWorldToken(
    const GeometricRaster::ShowcaseWorldSceneBundle* Bundle,
    OutlinerSlotToken                                Token) noexcept
{
    if (Bundle == nullptr) return false;
    return Token == Bundle->EditorCameraToken     || Token == Bundle->SunEmitterToken ||
           Token == Bundle->MoonBodyToken         || Token == Bundle->StarfieldToken  ||
           Token == Bundle->VolumetricCloudsToken || Token == Bundle->LocalCloudToken ||
           Token == Bundle->CeilingSoftboxToken;
}

[[nodiscard]] bool QueryGlassForSlot(
    const GeometricRaster::ShowcaseWorldSceneBundle* Bundle,
    const OutlinerRecordEntry&                       Entry) noexcept
{
    if (Bundle == nullptr) return false;
    for (const auto& Obj : Bundle->Objects)
    {
        if (Obj.SlotToken == Entry.Token) return Obj.GlassShell;
    }
    if (Entry.BoundClusterInstanceOrdinal < Bundle->Scene.ClusterInstances.size())
    {
        return Bundle->Scene.ClusterInstances[Entry.BoundClusterInstanceOrdinal].TransparentGlass;
    }
    return false;
}

} // namespace

void OutlinerLayerAdapter::Bind(
    World::WorkspaceLayerRegister&             InRegister,
    OutlinerPanel&                             InOutliner,
    GeometricRaster::ShowcaseWorldSceneBundle* InBundle,
    World::WorldInstanceRegister*              InWorldRegister)
{
    Register      = &InRegister;
    Outliner      = &InOutliner;
    Bundle        = InBundle;
    WorldRegister = InWorldRegister;

    Outliner->AttachWorkspaceLayerRegister(Register);
    Outliner->ConfigureLayerTokenResolver([this](OutlinerSlotToken Slot) { return QueryLayerForSlot(Slot); });
    Outliner->ConfigureLayerSlotResolver([this](World::WorkspaceLayerToken Layer) { return QuerySlotForLayer(Layer); });
    Outliner->ConfigureInstanceTokenResolver([this](OutlinerSlotToken Slot) { return QueryInstanceForSlot(Slot); });
    Outliner->ConfigureEnclosureEditSink([this](const OutlinerEnclosureEditDirective& Edit) { return ApplyEnclosureEdit(Edit); });
    Outliner->ConfigureLayerMutationCallback([this]()
    {
        if (ApplyingSync) return;
        SynchronizeFromRegister();
        if (HostMutationCallback) HostMutationCallback();
    });
    SynchronizeFromRegister();
}

void OutlinerLayerAdapter::Unbind() noexcept
{
    if (Outliner != nullptr)
    {
        Outliner->AttachWorkspaceLayerRegister(nullptr);
        Outliner->ConfigureLayerTokenResolver({});
        Outliner->ConfigureLayerSlotResolver({});
        Outliner->ConfigureInstanceTokenResolver({});
        Outliner->ConfigureEnclosureEditSink({});
        Outliner->ConfigureLayerMutationCallback({});
    }
    Register = nullptr;
    Outliner = nullptr;
    Bundle   = nullptr;
    WorldRegister = nullptr;
}

void OutlinerLayerAdapter::ConfigureWorkspace(World::WorkspaceAccessBit Workspace)
{
    if (Outliner != nullptr) Outliner->ConfigureLayerWorkspace(Workspace);
    SynchronizeFromRegister();
}

void OutlinerLayerAdapter::ConfigureHostMutationCallback(std::function<void()> Callback) noexcept
{
    HostMutationCallback = std::move(Callback);
}

void OutlinerLayerAdapter::ConfigureWorldTokenResolver(std::function<World::InstanceToken(OutlinerSlotToken)> Resolver)
{
    WorldTokenResolver = std::move(Resolver);
}

void OutlinerLayerAdapter::BindInstanceSlot(OutlinerSlotToken Slot, World::InstanceToken Instance, bool GlassSurface)
{
    if (Register == nullptr || !Slot.Valid() || !Instance.QueryValid()) return;
    if (Register->FindAssignment(Instance) == nullptr)
    {
        (void)Register->RegisterInstance(Instance, true, GlassSurface);
    }
    InstanceBySlot[Slot.Identifier]      = Instance;
    SlotByInstance[Instance.SlotIndex]   = Slot;
    NextSyntheticSlot = std::max(NextSyntheticSlot, Instance.SlotIndex + 1u);
}

void OutlinerLayerAdapter::BindLayerSlot(OutlinerSlotToken Slot, World::WorkspaceLayerToken Layer)
{
    if (Register == nullptr || !Slot.Valid() || !Layer.QueryValid()) return;
    const auto* Folder = Register->FindLayer(Layer);
    if (Folder == nullptr) return;
    SlotByLayerSerial[Folder->Serial] = Slot;
}

World::InstanceToken OutlinerLayerAdapter::QueryInstanceForSlot(OutlinerSlotToken Slot) const noexcept
{
    const auto It = InstanceBySlot.find(Slot.Identifier);
    return (It != InstanceBySlot.end()) ? It->second : World::InstanceToken{};
}

OutlinerSlotToken OutlinerLayerAdapter::QuerySlotForInstance(World::InstanceToken Instance) const noexcept
{
    if (!Instance.QueryValid()) return {};
    const auto It = SlotByInstance.find(Instance.SlotIndex);
    if (It == SlotByInstance.end()) return {};
    return (Outliner != nullptr && Outliner->FindEntry(It->second) != nullptr) ? It->second : OutlinerSlotToken{};
}

World::WorkspaceLayerToken OutlinerLayerAdapter::QueryLayerForSlot(OutlinerSlotToken Slot) const noexcept
{
    if (Register == nullptr || Outliner == nullptr || !Slot.Valid()) return {};
    const OutlinerRecordEntry* Entry = Outliner->FindEntry(Slot);
    if (Entry == nullptr || Entry->DomainTag.rfind("wslayer:", 0u) != 0u) return {};
    const char* Digits = Entry->DomainTag.c_str() + 8;
    if (*Digits < '0' || *Digits > '9') return {};
    return Register->FindLayerBySerial(std::strtoull(Digits, nullptr, 10));
}

OutlinerSlotToken OutlinerLayerAdapter::QuerySlotForLayer(World::WorkspaceLayerToken Layer) const noexcept
{
    if (Register == nullptr || Outliner == nullptr) return {};
    const auto* Folder = Register->FindLayer(Layer);
    if (Folder == nullptr) return {};
    const auto It = SlotByLayerSerial.find(Folder->Serial);
    if (It != SlotByLayerSerial.end() && Outliner->FindEntry(It->second) != nullptr) return It->second;
    const std::string Wanted = "wslayer:" + std::to_string(Folder->Serial);
    for (const auto& Rec : Outliner->QueryEntries())
    {
        if (Rec.DomainTag == Wanted) return Rec.Token;
    }
    return {};
}

World::WorkspaceLayerToken OutlinerLayerAdapter::ResolveEnclosingLayerOfSlot(OutlinerSlotToken Slot) const noexcept
{
    OutlinerSlotToken Cursor = Slot;
    uint32_t Guard = 0u;
    while (Cursor.Valid() && Guard++ < 64u)
    {
        if (const World::WorkspaceLayerToken Layer = QueryLayerForSlot(Cursor); Layer.QueryValid()) return Layer;
        const OutlinerRecordEntry* Rec = (Outliner != nullptr) ? Outliner->FindEntry(Cursor) : nullptr;
        if (Rec == nullptr) break;
        Cursor = Rec->EnclosingToken;
    }
    return {};
}

void OutlinerLayerAdapter::SynchronizeFromRegister()
{
    if (Register == nullptr || Outliner == nullptr || ApplyingSync) return;
    ApplyingSync = true;

    const uint32_t UndoDepthBefore = Register->QueryUndoCount();

    // 1. Adopt any unmapped GeometryVolume rows (newly constructed primitives/models in Scene).
    for (const auto& Rec : Outliner->QueryEntries())
    {
        if (Rec.Category != ConstructSlotCategory::GeometryVolume) continue;
        if (Rec.DomainTag.rfind("env:", 0u) == 0u || QuerySpecialWorldToken(Bundle, Rec.Token)) continue;
        if (QueryInstanceForSlot(Rec.Token).QueryValid()) continue;

        World::InstanceToken Tok = WorldTokenResolver ? WorldTokenResolver(Rec.Token) : World::InstanceToken{};
        if (!Tok.QueryValid() && WorldRegister != nullptr)
        {
            Tok = WorldRegister->IssueInstanceSlot(World::InstanceCategory::SurfaceGeometry, 0u);
        }
        if (!Tok.QueryValid())
        {
            while (SlotByInstance.find(NextSyntheticSlot) != SlotByInstance.end()) ++NextSyntheticSlot;
            Tok = World::InstanceToken{ NextSyntheticSlot++, 1u, static_cast<uint16_t>(World::InstanceCategory::SurfaceGeometry) };
        }
        const bool Glass = QueryGlassForSlot(Bundle, Rec);
        BindInstanceSlot(Rec.Token, Tok, Glass);
        if (const World::WorkspaceLayerToken EnclosingLayer = ResolveEnclosingLayerOfSlot(Rec.EnclosingToken);
            EnclosingLayer.QueryValid())
        {
            (void)Register->AssignInstancesToLayer(std::vector<World::InstanceToken>{ Tok }, EnclosingLayer);
        }
    }

    // 2. Upsert layer folder rows from register.
    const auto LayerRows = Register->BuildVisibleLayerRows();
    for (const auto& Row : LayerRows)
    {
        const auto* Folder = Register->FindLayer(Row.Token);
        if (Folder == nullptr) continue;
        const std::string Tag = "wslayer:" + std::to_string(Folder->Serial);
        OutlinerSlotToken Existing {};
        for (const auto& Rec : Outliner->QueryEntries())
        {
            if (Rec.DomainTag == Tag) { Existing = Rec.Token; break; }
        }
        if (!Existing.Valid())
        {
            OutlinerRecordEntry NewRec {};
            NewRec.Category      = ConstructSlotCategory::LayerGroup;
            NewRec.Title         = Folder->Title;
            NewRec.CategoryLabel = "Workspace Layer";
            NewRec.DomainTag     = Tag;
            NewRec.Expanded      = true;
            Existing = Outliner->ConstructDirectEntry(std::move(NewRec));
        }
        SlotByLayerSerial[Folder->Serial] = Existing;
        if (OutlinerRecordEntry* Mutable = Outliner->AccessEntry(Existing))
        {
            Mutable->Title             = Folder->Title;
            Mutable->Category          = ConstructSlotCategory::LayerGroup;
            Mutable->FolderTint        = ColorRgba{ Folder->TintRgba[0], Folder->TintRgba[1], Folder->TintRgba[2], 255u };
            Mutable->VisibilityEnabled = Folder->VisibilityEnabled;
            Mutable->Locked            = Folder->Locked;
            Mutable->EnclosingToken    = QuerySlotForLayer(Folder->EnclosingLayer);
        }
    }

    // Remove layer rows whose serial no longer exists in register.
    {
        std::vector<OutlinerRecordEntry> Cleaned {};
        Cleaned.reserve(Outliner->QueryEntries().size());
        for (const auto& Rec : Outliner->QueryEntries())
        {
            if (Rec.DomainTag.rfind("wslayer:", 0u) == 0u && Rec.DomainTag != "wslayer:unassigned")
            {
                const uint64_t Serial = std::strtoull(Rec.DomainTag.c_str() + 8, nullptr, 10);
                if (!Register->FindLayerBySerial(Serial).QueryValid()) continue;
            }
            Cleaned.push_back(Rec);
        }
        if (Cleaned.size() != Outliner->QueryEntries().size())
        {
            Outliner->RestoreEntryLedger(std::move(Cleaned),
                std::vector<OutlinerSlotToken>(Outliner->QuerySelectedTokens().begin(), Outliner->QuerySelectedTokens().end()));
        }
    }

    // 3. Unassigned group row (Scene only).
    const auto Unassigned = Register->QueryUnassignedInstances();
    const bool ShowUnassigned = (Outliner->QueryLayerWorkspace() == World::WorkspaceAccessBit::Scene) && !Unassigned.empty();
    const OutlinerRecordEntry* ExistingUnassigned = UnassignedSlot.Valid() ? Outliner->FindEntry(UnassignedSlot) : nullptr;
    if (ExistingUnassigned == nullptr)
    {
        UnassignedSlot = {};
        for (const auto& Rec : Outliner->QueryEntries())
            if (Rec.DomainTag == "wslayer:unassigned") UnassignedSlot = Rec.Token;
    }
    if (ShowUnassigned && !UnassignedSlot.Valid())
    {
        OutlinerRecordEntry Group {};
        Group.Category      = ConstructSlotCategory::LayerGroup;
        Group.Title         = "Unassigned";
        Group.CategoryLabel = "Unassigned Instances";
        Group.DomainTag     = "wslayer:unassigned";
        Group.FolderTint    = ColorRgba{ 214u, 168u, 110u, 255u };
        Group.Expanded      = true;
        UnassignedSlot      = Outliner->ConstructDirectEntry(std::move(Group));
    }
    else if (!ShowUnassigned && UnassignedSlot.Valid())
    {
        std::vector<OutlinerRecordEntry> Without {};
        for (const auto& Rec : Outliner->QueryEntries())
        {
            if (Rec.Token == UnassignedSlot) continue;
            Without.push_back(Rec);
            if (Without.back().EnclosingToken == UnassignedSlot) Without.back().EnclosingToken = {};
        }
        std::vector<OutlinerSlotToken> Sel(Outliner->QuerySelectedTokens().begin(), Outliner->QuerySelectedTokens().end());
        Sel.erase(std::remove(Sel.begin(), Sel.end(), UnassignedSlot), Sel.end());
        Outliner->RestoreEntryLedger(std::move(Without), std::move(Sel));
        UnassignedSlot = {};
    }

    // 4. Place registered instance rows under their primary layer slot (or Unassigned group in Scene).
    bool EnclosureChanged = false;
    std::vector<OutlinerRecordEntry> Updated(Outliner->QueryEntries().begin(), Outliner->QueryEntries().end());
    for (auto& Rec : Updated)
    {
        const World::InstanceToken Inst = QueryInstanceForSlot(Rec.Token);
        if (!Inst.QueryValid()) continue;
        const auto* Assign = Register->FindAssignment(Inst);
        if (Assign == nullptr) continue;
        OutlinerSlotToken Desired {};
        if (Assign->PrimaryLayer.QueryValid()) Desired = QuerySlotForLayer(Assign->PrimaryLayer);
        else if (ShowUnassigned)               Desired = UnassignedSlot;
        if (Rec.EnclosingToken != Desired)
        {
            Rec.EnclosingToken = Desired;
            EnclosureChanged   = true;
        }
        if (Assign->GlassSurface) Rec.Locked = Rec.Locked; // glass does not lock transforms
    }
    if (EnclosureChanged)
    {
        Outliner->RestoreEntryLedger(std::move(Updated),
            std::vector<OutlinerSlotToken>(Outliner->QuerySelectedTokens().begin(), Outliner->QuerySelectedTokens().end()));
    }

    // Coalesce any adoption commands performed during sync so external sync never leaves partial undo fragments.
    if (Register->QueryUndoCount() > UndoDepthBefore)
    {
        Register->CoalesceLastUndoCheckpoints(Register->QueryUndoCount() - UndoDepthBefore);
    }

    ApplyingSync = false;
}

void OutlinerLayerAdapter::ReorderRegisteredRowsToMatchRegister()
{
    if (Register == nullptr || Outliner == nullptr) return;
    std::vector<OutlinerSlotToken> DesiredOrder {};

    auto AppendLayerChain = [&](auto&& Self, World::WorkspaceLayerToken Layer) -> void
    {
        const OutlinerSlotToken LayerSlot = QuerySlotForLayer(Layer);
        if (LayerSlot.Valid()) DesiredOrder.push_back(LayerSlot);
        const OutlinerRecordEntry* LayerRec = Outliner->FindEntry(LayerSlot);
        if (LayerRec != nullptr)
        {
            for (const auto& Rec : Outliner->QueryEntries())
            {
                if (Rec.EnclosingToken == LayerSlot && !QueryLayerForSlot(Rec.Token).QueryValid() &&
                    !QueryInstanceForSlot(Rec.Token).QueryValid())
                {
                    DesiredOrder.push_back(Rec.Token); // regular transform sub-folders inside this layer
                }
            }
        }
        for (const World::InstanceToken Inst : Register->QueryLayerInstances(Layer, false))
        {
            const OutlinerSlotToken S = QuerySlotForInstance(Inst);
            if (S.Valid() && Outliner->FindEntry(S) != nullptr &&
                (LayerRec == nullptr || Outliner->FindEntry(S)->EnclosingToken == LayerSlot))
            {
                DesiredOrder.push_back(S);
            }
        }
        for (const auto& Row : Register->BuildVisibleLayerRows())
        {
            const auto* F = Register->FindLayer(Row.Token);
            if (F != nullptr && F->EnclosingLayer == Layer) Self(Self, Row.Token);
        }
    };

    for (const auto& Rec : Outliner->QueryEntries())
    {
        if (!Rec.EnclosingToken.Valid() && !QueryLayerForSlot(Rec.Token).QueryValid() &&
            !QueryInstanceForSlot(Rec.Token).QueryValid() && Rec.Token != UnassignedSlot)
        {
            DesiredOrder.push_back(Rec.Token); // environment / camera / light root rows keep relative order
        }
    }
    for (const auto& Row : Register->BuildVisibleLayerRows())
    {
        const auto* F = Register->FindLayer(Row.Token);
        if (F != nullptr && !F->EnclosingLayer.QueryValid()) AppendLayerChain(AppendLayerChain, Row.Token);
    }
    if (UnassignedSlot.Valid())
    {
        DesiredOrder.push_back(UnassignedSlot);
        for (const World::InstanceToken Inst : Register->QueryUnassignedInstances())
        {
            const OutlinerSlotToken S = QuerySlotForInstance(Inst);
            if (S.Valid()) DesiredOrder.push_back(S);
        }
    }
    for (const auto& Rec : Outliner->QueryEntries())
    {
        if (std::find(DesiredOrder.begin(), DesiredOrder.end(), Rec.Token) == DesiredOrder.end())
            DesiredOrder.push_back(Rec.Token);
    }

    std::vector<OutlinerRecordEntry> Reordered {};
    Reordered.reserve(DesiredOrder.size());
    for (const OutlinerSlotToken Tok : DesiredOrder)
    {
        if (const auto* Rec = Outliner->FindEntry(Tok)) Reordered.push_back(*Rec);
    }
    Outliner->RestoreEntryLedger(std::move(Reordered),
        std::vector<OutlinerSlotToken>(Outliner->QuerySelectedTokens().begin(), Outliner->QuerySelectedTokens().end()));
}

void OutlinerLayerAdapter::RefreshWorldPoseLinks(std::span<const OutlinerSlotToken> TouchedSlots) noexcept
{
    if (Bundle == nullptr || Outliner == nullptr) return;

    auto RefreshSnapshot = [&](OutlinerSlotToken Tok)
    {
        const OutlinerRecordEntry* Rec = Outliner->FindEntry(Tok);
        if (Rec == nullptr || !Tok.Valid()) return;
        const Mathematics::Axis3D Pos { Rec->PositionX, Rec->PositionY, Rec->PositionZ };
        const Mathematics::Axis3D Rot { Rec->RotationX, Rec->RotationY, Rec->RotationZ };
        const Mathematics::Axis3D Scl {
            std::max(0.02f, Rec->ScaleX), std::max(0.02f, Rec->ScaleY), std::max(0.02f, Rec->ScaleZ) };
        for (auto& Snap : Bundle->HierarchyPoseSnapshots)
        {
            if (Snap.Token == Tok)
            {
                Snap.Position = Pos; Snap.RotationDeg = Rot; Snap.Scale = Scl;
                return;
            }
        }
        Bundle->HierarchyPoseSnapshots.push_back(GeometricRaster::ShowcaseHierarchyPoseSnapshot{ Tok, Pos, Rot, Scl });
    };

    for (const OutlinerSlotToken Tok : TouchedSlots)
    {
        RefreshSnapshot(Tok);
        if (const auto* Rec = Outliner->FindEntry(Tok)) RefreshSnapshot(Rec->EnclosingToken);

        // Update ShowcaseWorldAssetEntry enclosure stable identifier without altering world-space CenterWorld.
        const OutlinerRecordEntry* Rec = Outliner->FindEntry(Tok);
        if (Rec == nullptr) continue;
        std::string EnclosingStableId {};
        if (Rec->EnclosingToken.Valid())
        {
            const auto ObjIt = std::find_if(Bundle->Objects.begin(), Bundle->Objects.end(),
                [&](const auto& O) { return O.SlotToken == Rec->EnclosingToken; });
            EnclosingStableId = (ObjIt != Bundle->Objects.end())
                ? ObjIt->StableIdentifier
                : ("outliner-" + std::to_string(Rec->EnclosingToken.Identifier));
        }
        for (auto& Obj : Bundle->Objects)
        {
            if (Obj.SlotToken == Tok)
            {
                Obj.ParentStableIdentifier = EnclosingStableId;
                // Preserve exact world pose on re-enclosure (Outliner poses in Showcase are world-space).
                Obj.CenterWorld = { Rec->PositionX, Rec->PositionY, Rec->PositionZ };
                if (Obj.ClusterInstanceIndex < Bundle->Scene.ClusterInstances.size())
                {
                    auto& Inst = Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex];
                    Inst.WorldTranslation    = Obj.CenterWorld;
                    Inst.PreviousTranslation = Obj.CenterWorld;
                }
                break;
            }
        }
    }
}

void OutlinerLayerAdapter::PushEnclosureUndo(OutlinerEnclosureUndoCheckpoint&& Checkpoint)
{
    if (UndoLedger.size() >= MaxEnclosureUndoCheckpoints) UndoLedger.pop_front();
    UndoLedger.push_back(std::move(Checkpoint));
    RedoLedger.clear();
}

bool OutlinerLayerAdapter::ApplyEnclosureEdit(const OutlinerEnclosureEditDirective& Edit)
{
    if (Register == nullptr || Outliner == nullptr || Edit.MovingTokens.empty()) return false;

    OutlinerEnclosureUndoCheckpoint Checkpoint {};
    Checkpoint.EntriesBefore.assign(Outliner->QueryEntries().begin(), Outliner->QueryEntries().end());
    Checkpoint.SelectionBefore.assign(Outliner->QuerySelectedTokens().begin(), Outliner->QuerySelectedTokens().end());
    Checkpoint.AnchorBefore = Outliner->QueryPrimarySelection();

    const uint32_t UndoDepthBefore = Register->QueryUndoCount();

    std::vector<World::WorkspaceLayerToken> MovingLayers {};
    std::vector<World::InstanceToken>       MovingInstances {};
    for (const OutlinerSlotToken Tok : Edit.MovingTokens)
    {
        if (const auto Layer = QueryLayerForSlot(Tok); Layer.QueryValid()) MovingLayers.push_back(Layer);
        else if (const auto Inst = QueryInstanceForSlot(Tok); Inst.QueryValid()) MovingInstances.push_back(Inst);
    }

    const World::WorkspaceLayerToken TargetLayerRow = QueryLayerForSlot(Edit.TargetToken);
    const World::InstanceToken       TargetInstance = QueryInstanceForSlot(Edit.TargetToken);
    const bool                       TargetIsUnassigned = Outliner->QueryUnassignedGroupSlot(Edit.TargetToken);

    // Refuse locked source/destination edits up front so Outliner local rows never move without register authority.
    for (const World::WorkspaceLayerToken L : MovingLayers)
        if (Register->VerifyLayerLocked(L)) return false;
    if (!Edit.AddSecondaryLink && TargetLayerRow.QueryValid() && Register->VerifyLayerLocked(TargetLayerRow) &&
        !MovingInstances.empty())
    {
        return false;
    }
    if (!Edit.AddSecondaryLink && TargetInstance.QueryValid() && !MovingInstances.empty())
    {
        if (const auto* AnchorAssign = Register->FindAssignment(TargetInstance);
            AnchorAssign != nullptr && AnchorAssign->PrimaryLayer.QueryValid() &&
            Register->VerifyLayerLocked(AnchorAssign->PrimaryLayer))
        {
            return false;
        }
    }
    if (!Edit.AddSecondaryLink)
    {
        for (const World::InstanceToken Inst : MovingInstances)
        {
            if (const auto* A = Register->FindAssignment(Inst);
                A != nullptr && A->PrimaryLayer.QueryValid() && Register->VerifyLayerLocked(A->PrimaryLayer))
            {
                return false;
            }
        }
    }

    // Alt + drop onto layer (or an instance inside a layer): add secondary layer link ONLY (primary unchanged).
    if (Edit.AddSecondaryLink)
    {
        World::WorkspaceLayerToken SecondaryDest = TargetLayerRow;
        if (!SecondaryDest.QueryValid() && TargetInstance.QueryValid())
        {
            if (const auto* A = Register->FindAssignment(TargetInstance)) SecondaryDest = A->PrimaryLayer;
        }
        if (!SecondaryDest.QueryValid() || MovingInstances.empty()) return false;
        if (!Register->AssignInstancesToLayer(MovingInstances, SecondaryDest, World::LayerDropPlacement::Inside, {}, true))
            return false;
        Checkpoint.RegisterStepped = (Register->QueryUndoCount() > UndoDepthBefore);
        Checkpoint.Label = "Alt Secondary Layer Link";
        Checkpoint.EntriesAfter = Checkpoint.EntriesBefore;
        Checkpoint.SelectionAfter = Checkpoint.SelectionBefore;
        Checkpoint.AnchorAfter = Checkpoint.AnchorBefore;
        PushEnclosureUndo(std::move(Checkpoint));
        LastMovedInstanceCount = static_cast<uint32_t>(MovingInstances.size());
        if (HostMutationCallback) HostMutationCallback();
        return true;
    }

    bool AnyChange = false;

    // 1. Instance primary layer / ordering updates inside WorkspaceLayerRegister.
    if (!MovingInstances.empty())
    {
        if (TargetLayerRow.QueryValid())
        {
            World::WorkspaceLayerToken Dest = TargetLayerRow;
            if (Edit.Placement != DropRelativePlacement::InsideTarget)
            {
                const auto* F = Register->FindLayer(TargetLayerRow);
                Dest = (F != nullptr) ? F->EnclosingLayer : World::WorkspaceLayerToken{};
            }
            AnyChange = Register->AssignInstancesToLayer(MovingInstances, Dest) || AnyChange;
        }
        else if (TargetInstance.QueryValid())
        {
            const auto* AnchorAssign = Register->FindAssignment(TargetInstance);
            const World::WorkspaceLayerToken Dest = (AnchorAssign != nullptr) ? AnchorAssign->PrimaryLayer : World::WorkspaceLayerToken{};
            const auto Place = (Edit.Placement == DropRelativePlacement::BeforeTarget)
                ? World::LayerDropPlacement::Before
                : World::LayerDropPlacement::After; // dropping on instance body inserts right after anchor
            AnyChange = Register->AssignInstancesToLayer(MovingInstances, Dest, Place, TargetInstance, false) || AnyChange;
        }
        else if (TargetIsUnassigned || !Edit.TargetToken.Valid())
        {
            AnyChange = Register->AssignInstancesToLayer(MovingInstances, World::WorkspaceLayerToken{}) || AnyChange;
        }
        else
        {
            // Regular folder row: inherit whatever workspace layer encloses that folder (or Unassigned at root).
            const World::WorkspaceLayerToken EnclosingLayer = ResolveEnclosingLayerOfSlot(Edit.TargetToken);
            AnyChange = Register->AssignInstancesToLayer(MovingInstances, EnclosingLayer) || AnyChange;
        }
    }

    // 2. Layer folder nesting / reorder updates inside WorkspaceLayerRegister.
    for (const World::WorkspaceLayerToken MovingLayer : MovingLayers)
    {
        if (TargetLayerRow.QueryValid())
        {
            const auto Place = (Edit.Placement == DropRelativePlacement::BeforeTarget) ? World::LayerDropPlacement::Before
                : (Edit.Placement == DropRelativePlacement::AfterTarget) ? World::LayerDropPlacement::After
                                                                         : World::LayerDropPlacement::Inside;
            AnyChange = Register->RepositionLayer(MovingLayer, TargetLayerRow, Place) || AnyChange;
        }
        else if (!Edit.TargetToken.Valid())
        {
            AnyChange = Register->DetachLayerToRoot(MovingLayer) || AnyChange;
        }
    }

    // 3. Apply local Outliner row enclosure & flat order, then refresh world pose links (zero world-space jump).
    if ((!MovingInstances.empty() && Register->QueryUndoCount() > UndoDepthBefore) || MovingInstances.empty())
    {
        if (!TargetLayerRow.QueryValid() || !MovingLayers.empty() || Edit.TargetToken.Valid())
        {
            AnyChange = Outliner->ApplyLocalEnclosureEdit(Edit.MovingTokens, Edit.TargetToken, Edit.Placement) || AnyChange;
        }
    }
    if (!AnyChange)
    {
        if (Register->QueryUndoCount() > UndoDepthBefore) (void)Register->ApplyUndo();
        return false;
    }

    std::vector<OutlinerSlotToken> Touched = Edit.MovingTokens;
    if (Edit.TargetToken.Valid()) Touched.push_back(Edit.TargetToken);
    for (const auto& Before : Checkpoint.EntriesBefore)
    {
        if (std::find(Edit.MovingTokens.begin(), Edit.MovingTokens.end(), Before.Token) != Edit.MovingTokens.end() &&
            Before.EnclosingToken.Valid())
        {
            Touched.push_back(Before.EnclosingToken);
        }
    }
    RefreshWorldPoseLinks(Touched);

    // 4. Keep Outliner row enclosures consistent with register primary layers, preserving local flat order where matching.
    ApplyingSync = true;
    const bool LayerRowInvolved = !MovingLayers.empty() || TargetLayerRow.QueryValid() || TargetIsUnassigned || !Edit.TargetToken.Valid();
    ApplyingSync = false;
    if (LayerRowInvolved || TargetInstance.QueryValid())
    {
        // Reconcile instance enclosures from register without re-recording undo.
        ApplyingSync = true;
        std::vector<OutlinerRecordEntry> Reconciled(Outliner->QueryEntries().begin(), Outliner->QueryEntries().end());
        for (auto& Rec : Reconciled)
        {
            if (const World::InstanceToken Inst = QueryInstanceForSlot(Rec.Token); Inst.QueryValid())
            {
                if (const auto* A = Register->FindAssignment(Inst))
                {
                    // Only overwrite enclosure if the row is directly under a layer/Unassigned (keep transform sub-folders).
                    const bool DirectLayerEnclosure = QueryLayerForSlot(Rec.EnclosingToken).QueryValid() ||
                                                Rec.EnclosingToken == UnassignedSlot || !Rec.EnclosingToken.Valid();
                    if (DirectLayerEnclosure)
                    {
                        Rec.EnclosingToken = A->PrimaryLayer.QueryValid()
                            ? QuerySlotForLayer(A->PrimaryLayer)
                            : ((Outliner->QueryLayerWorkspace() == World::WorkspaceAccessBit::Scene) ? UnassignedSlot : OutlinerSlotToken{});
                    }
                }
            }
            else if (const World::WorkspaceLayerToken L = QueryLayerForSlot(Rec.Token); L.QueryValid())
            {
                if (const auto* F = Register->FindLayer(L)) Rec.EnclosingToken = QuerySlotForLayer(F->EnclosingLayer);
            }
        }
        Outliner->RestoreEntryLedger(std::move(Reconciled),
            std::vector<OutlinerSlotToken>(Outliner->QuerySelectedTokens().begin(), Outliner->QuerySelectedTokens().end()));
        ReorderRegisteredRowsToMatchRegister();
        ApplyingSync = false;
    }

    const uint32_t UndoDepthAfter = Register->QueryUndoCount();
    if (UndoDepthAfter > UndoDepthBefore + 1u)
    {
        Register->CoalesceLastUndoCheckpoints(UndoDepthAfter - UndoDepthBefore);
    }

    Checkpoint.RegisterStepped = (Register->QueryUndoCount() > UndoDepthBefore);
    Checkpoint.EntriesAfter.assign(Outliner->QueryEntries().begin(), Outliner->QueryEntries().end());
    if (!Checkpoint.RegisterStepped)
    {
        bool SameLayout = (Checkpoint.EntriesBefore.size() == Checkpoint.EntriesAfter.size());
        for (std::size_t I = 0u; SameLayout && I < Checkpoint.EntriesBefore.size(); ++I)
        {
            SameLayout = (Checkpoint.EntriesBefore[I].Token == Checkpoint.EntriesAfter[I].Token) &&
                         (Checkpoint.EntriesBefore[I].EnclosingToken == Checkpoint.EntriesAfter[I].EnclosingToken);
        }
        if (SameLayout) return false;
    }
    Checkpoint.SelectionAfter.assign(Outliner->QuerySelectedTokens().begin(), Outliner->QuerySelectedTokens().end());
    Checkpoint.AnchorAfter = Outliner->QueryPrimarySelection();
    Checkpoint.Label = Edit.AddSecondaryLink ? "Alt Secondary Layer Link" : "Outliner Multi-Drag Enclosure";
    LastMovedInstanceCount = static_cast<uint32_t>(MovingInstances.size());
    PushEnclosureUndo(std::move(Checkpoint));

    if (HostMutationCallback) HostMutationCallback();
    return true;
}

bool OutlinerLayerAdapter::ApplyUndo()
{
    if (Outliner == nullptr || UndoLedger.empty()) return false;
    OutlinerEnclosureUndoCheckpoint Checkpoint = std::move(UndoLedger.back());
    UndoLedger.pop_back();

    if (Checkpoint.RegisterStepped && Register != nullptr) (void)Register->ApplyUndo();
    Outliner->RestoreEntryLedger(Checkpoint.EntriesBefore, Checkpoint.SelectionBefore, Checkpoint.AnchorBefore);
    RedoLedger.push_back(std::move(Checkpoint));
    SynchronizeFromRegister();
    if (HostMutationCallback) HostMutationCallback();
    return true;
}

bool OutlinerLayerAdapter::ApplyRedo()
{
    if (Outliner == nullptr || RedoLedger.empty()) return false;
    OutlinerEnclosureUndoCheckpoint Checkpoint = std::move(RedoLedger.back());
    RedoLedger.pop_back();

    if (Checkpoint.RegisterStepped && Register != nullptr) (void)Register->ApplyRedo();
    Outliner->RestoreEntryLedger(Checkpoint.EntriesAfter, Checkpoint.SelectionAfter, Checkpoint.AnchorAfter);
    UndoLedger.push_back(std::move(Checkpoint));
    SynchronizeFromRegister();
    if (HostMutationCallback) HostMutationCallback();
    return true;
}

} // namespace Frontier
