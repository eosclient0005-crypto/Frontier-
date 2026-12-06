/*============================================================================================================================================
                                                      BAKECANVASADAPTER.CPP
============================================================================================================================================*/

#include "Engine/Workspaces/Shared/BakeCanvasAdapter.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/GeometricRaster/VulkanInterchange.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace Frontier::Workspaces::Shared
{

namespace
{

constexpr ColorRgba kBakeAccent { 244u, 176u, 96u, 255u };

[[nodiscard]] const GeometrySpace::PolygonNetwork* ResolveObjectNetwork(
    GeometricRaster::ShowcaseWorldSceneBundle* Bundle, std::size_t ObjectIndex) noexcept
{
    if (Bundle == nullptr || ObjectIndex >= Bundle->Objects.size()) return nullptr;
    const auto& Obj = Bundle->Objects[ObjectIndex];
    if (Obj.ClusterInstanceIndex >= Bundle->Scene.ClusterInstances.size()) return nullptr;
    const auto* Geom = GeometricRaster::ResolveShowcaseGeometryAsset(
        *Bundle, Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex]);
    return (Geom != nullptr) ? &Geom->Network : nullptr;
}

[[nodiscard]] uint64_t ComputeNetworkQuickSignature(const GeometrySpace::PolygonNetwork& Net) noexcept
{
    uint64_t H = (static_cast<uint64_t>(Net.Vertices.size()) << 32u) ^ static_cast<uint64_t>(Net.Faces.size());
    for (std::size_t I = 0u; I < Net.Vertices.size(); I += std::max<std::size_t>(1u, Net.Vertices.size() / 31u))
    {
        const auto& P = Net.Vertices[I].Axes;
        H = (H * 1099511628211ull) ^ static_cast<uint64_t>(std::lround(P.X * 1000.0f));
        H = (H * 1099511628211ull) ^ static_cast<uint64_t>(std::lround(P.Y * 1000.0f));
        H = (H * 1099511628211ull) ^ static_cast<uint64_t>(std::lround(P.Z * 1000.0f));
    }
    return H;
}

[[nodiscard]] BakerTargetId MapBakeToolToTargetLocal(std::string_view G, std::string_view T) noexcept
{
    if (G == "masks")
    {
        if (T == "occlusion")  return BakerTargetId::AmbientOcclusion;
        if (T == "curvature")  return BakerTargetId::Curvature;
        if (T == "cavity" || T == "dirt") return BakerTargetId::Concavity;
        if (T == "convexity")  return BakerTargetId::Convexity;
        if (T == "edge-wear")  return BakerTargetId::SecondaryAo;
        if (T == "dust")       return BakerTargetId::TopDownDust;
        if (T == "thickness")  return BakerTargetId::Thickness;
        if (T == "bevel-mask") return BakerTargetId::BevelNormal;
    }
    if (G == "geometry")
    {
        if (T == "tangent-normal") return BakerTargetId::TangentNormal;
        if (T == "world-normal")   return BakerTargetId::WorldNormal;
        if (T == "model-normal")   return BakerTargetId::ModelSpaceNormal;
        if (T == "bent-normal")    return BakerTargetId::BentNormal;
        if (T == "height")         return BakerTargetId::HeightDisplacement;
        if (T == "position")       return BakerTargetId::WorldPosition;
        if (T == "uv-island")      return BakerTargetId::UvIslandId;
        if (T == "part-id")        return BakerTargetId::PartMaterialId;
        if (T == "wireframe")      return BakerTargetId::UvWireframe;
        if (T == "volume-sdf")     return BakerTargetId::VolumeSdf;
    }
    return BakerTargetId::Count;
}

} // namespace

BakeCanvasAdapter::~BakeCanvasAdapter() noexcept
{
    if (AttachedDevice != nullptr)
    {
        AttachedDevice->WaitQueueIdleSafe();
    }
    MapTexture.DestroyPixels();
    MapTexture.SetStatus(ImTextureStatus_Destroyed);
}

void BakeCanvasAdapter::ResetWorldBindings() noexcept
{
    if (Session.BakingActive)
    {
        Session.RequestBakeCancel();
        (void)Session.RunBakeToCompletion();
    }
    SaveActiveRecordBack();
    RecordsBySlotId.clear();
    Slices.clear();
    ActiveSlot        = {};
    ActiveObjectIndex = 0u;
    ResolvedHighSlot  = {};
    BoundLowSlot      = {};
    BoundHighSlot     = {};
    PairDirty         = true;
    TransferDirty     = false;
    UploadedMapKind   = 0u;
}

void BakeCanvasAdapter::ActivateReading(const World::WorkspaceLayerReading& NextReading)
{
    if (Host.VulkanDevice != AttachedDevice || Host.ShaderDirectory != AttachedShaderDir)
    {
        if (Host.VulkanDevice != nullptr)
        {
            Session.AttachExternalVulkanDevice(Host.VulkanDevice, Host.ShaderDirectory);
            AttachedDevice    = Host.VulkanDevice;
            AttachedShaderDir = Host.ShaderDirectory;
            PairDirty         = true;
        }
    }
    WorkspaceCanvasAdapter::ActivateReading(NextReading);
    SynchronizeFromWorld();
}

OutlinerSlotToken BakeCanvasAdapter::ResolveTargetSlot(std::size_t& OutObjectIndex) const noexcept
{
    OutObjectIndex = 0u;
    if (Slices.empty()) return {};
    if (Host.Outliner != nullptr)
    {
        const OutlinerSlotToken Primary = Host.Outliner->QueryPrimarySelection();
        for (const auto& S : Slices)
        {
            if (S.Slot == Primary)
            {
                OutObjectIndex = S.ObjectIndex;
                return S.Slot;
            }
        }
    }
    OutObjectIndex = Slices.front().ObjectIndex;
    return Slices.front().Slot;
}

OutlinerSlotToken BakeCanvasAdapter::ResolveHighSourceSlot() const noexcept
{
    if (HighSourceOverride.Valid() && HighSourceOverride != ActiveSlot &&
        Host.Bundle != nullptr && Host.Layers != nullptr && Host.InstanceResolver)
    {
        // Hiding the high-poly reference mesh via the Outliner eye after baking must NOT silently swap the
        // displayed/bound high source to another entity: active-layer membership (not render visibility) governs.
        const World::InstanceToken Inst = Host.InstanceResolver(HighSourceOverride);
        if (Inst.QueryValid() && Host.Layers->VerifyInstanceInActiveReading(Inst, World::WorkspaceAccessBit::Bake) &&
            GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Host.Bundle, HighSourceOverride) < Host.Bundle->Objects.size())
        {
            return HighSourceOverride;
        }
    }
    // Prefer an explicit high-poly / B-rep entity on the active Bake layer other than the low target.
    for (const auto& S : Slices)
    {
        if (S.Slot == ActiveSlot) continue;
        std::string Lower = (Host.Bundle != nullptr && S.ObjectIndex < Host.Bundle->Objects.size())
            ? Host.Bundle->Objects[S.ObjectIndex].Title : std::string{};
        std::transform(Lower.begin(), Lower.end(), Lower.begin(),
            [](unsigned char C) { return static_cast<char>(std::tolower(C)); });
        if (Lower.find("high") != std::string::npos || Lower.find("b-rep") != std::string::npos ||
            Lower.find("brep") != std::string::npos || Lower.find("source") != std::string::npos)
        {
            return S.Slot;
        }
    }
    for (const auto& S : Slices)
    {
        if (S.Slot != ActiveSlot) return S.Slot;
    }
    return ActiveSlot; // Self-bake (AO / curvature on the low entity itself)
}

void BakeCanvasAdapter::SaveActiveRecordBack()
{
    if (!ActiveSlot.Valid()) return;
    const auto It = RecordsBySlotId.find(ActiveSlot.Identifier);
    if (It == RecordsBySlotId.end()) return;
    BakeEntityRecord& Rec = *It->second;
    Rec.SelectedTargets    = Session.SelectedTargets;
    Rec.TargetResolutionPx = Session.TargetResolutionPx;
    Rec.FrontCageMeters    = Session.FrontCageOffsetMeters;
    Rec.RearCageMeters     = Session.RearCageOffsetMeters;
    Rec.AoMaxRayMeters     = Session.AoMaxRayDistanceMeters;
    Rec.AoSampleCount      = Session.AoSampleCount;
    Rec.EdgePaddingPx      = Session.UvEdgePaddingPx;
}

void BakeCanvasAdapter::SwitchActiveEntity(OutlinerSlotToken Slot, std::size_t ObjectIndex)
{
    if (!Slot.Valid() || Slot == ActiveSlot) return;
    if (Session.BakingActive)
    {
        Session.RequestBakeCancel();
        (void)Session.RunBakeToCompletion();
    }
    SaveActiveRecordBack();
    ActiveSlot        = Slot;
    ActiveObjectIndex = ObjectIndex;
    PairDirty         = true;
    TransferDirty     = false;
    UploadedMapKind   = 0u;

    auto [It, Inserted] = RecordsBySlotId.try_emplace(Slot.Identifier);
    if (Inserted) It->second = std::make_unique<BakeEntityRecord>();
    BakeEntityRecord& Rec = *It->second;
    if (Inserted)
    {
        Rec.Slot = Slot;
        Rec.SelectedTargets.fill(false);
        Rec.SelectedTargets[static_cast<std::size_t>(BakerTargetId::TangentNormal)]    = true;
        Rec.SelectedTargets[static_cast<std::size_t>(BakerTargetId::AmbientOcclusion)] = true;
        // Scale default cage & AO reach to the entity's local bounding radius.
        if (const auto* Net = ResolveObjectNetwork(Host.Bundle, ObjectIndex); Net != nullptr)
        {
            Mathematics::Axis3D BMin {  1.0e30f,  1.0e30f,  1.0e30f };
            Mathematics::Axis3D BMax { -1.0e30f, -1.0e30f, -1.0e30f };
            for (const auto& V : Net->Vertices)
            {
                BMin.X = std::min(BMin.X, V.Axes.X); BMax.X = std::max(BMax.X, V.Axes.X);
                BMin.Y = std::min(BMin.Y, V.Axes.Y); BMax.Y = std::max(BMax.Y, V.Axes.Y);
                BMin.Z = std::min(BMin.Z, V.Axes.Z); BMax.Z = std::max(BMax.Z, V.Axes.Z);
            }
            const float Radius = Net->Vertices.empty() ? 0.5f
                : std::max(0.05f, Mathematics::EvaluateLength(BMax - BMin) * 0.5f);
            Rec.FrontCageMeters = std::clamp(Radius * 0.08f, 0.01f, 0.25f);
            Rec.RearCageMeters  = std::clamp(Radius * 0.08f, 0.01f, 0.25f);
            Rec.AoMaxRayMeters  = std::clamp(Radius * 0.45f, 0.05f, 1.5f);
        }
    }
    Session.BakingActive          = false;
    Session.SelectedTargets       = Rec.SelectedTargets;
    Session.TargetResolutionPx    = Rec.TargetResolutionPx;
    Session.FrontCageOffsetMeters = Rec.FrontCageMeters;
    Session.RearCageOffsetMeters  = Rec.RearCageMeters;
    Session.AoMaxRayDistanceMeters= Rec.AoMaxRayMeters;
    Session.AoSampleCount         = Rec.AoSampleCount;
    Session.UvEdgePaddingPx       = Rec.EdgePaddingPx;
    Session.PaintTransferSnapshot = Rec.Transfer;
    Session.SurfaceBaked          = Rec.Transfer.Ready;
    Session.BakedReadyTargets.fill(false);
    if (Rec.Transfer.Ready)
    {
        Session.BakedReadyTargets[static_cast<std::size_t>(BakerTargetId::TangentNormal)] =
            !Rec.Transfer.TangentNormalRgba8.empty();
        Session.BakedReadyTargets[static_cast<std::size_t>(BakerTargetId::AmbientOcclusion)] =
            !Rec.Transfer.AmbientOccRgba8.empty();
        Session.BakedReadyTargets[static_cast<std::size_t>(BakerTargetId::Curvature)] =
            !Rec.Transfer.CurvatureRgba8.empty();
    }
    Session.InspectedTarget = Session.BakedReadyTargets[static_cast<std::size_t>(BakerTargetId::TangentNormal)]
        ? BakerTargetId::TangentNormal : BakerTargetId::AmbientOcclusion;
    Session.ProgressStatus  = Rec.Transfer.Ready ? "Entity bake ready" : "Ready to bake scene pair";
    TransferDirty = (Rec.CompletedBakeRev > Rec.PublishedBakeRev);
}

void BakeCanvasAdapter::SynchronizeFromWorld()
{
    AdvanceBakeIfActive();
    if (Host.Bundle == nullptr || Host.Outliner == nullptr || Host.Layers == nullptr)
    {
        OverlayReading.BoundInstanceCount = 0u;
        OverlayReading.EmptyReading       = true;
        return;
    }
    Slices = CollectActiveLayerGeometry(Host, World::WorkspaceAccessBit::Bake);
    OverlayReading.BoundInstanceCount = static_cast<uint32_t>(Slices.size());
    OverlayReading.EmptyReading       = QueryReadingEmpty();
    if (Slices.empty())
    {
        SaveActiveRecordBack();
        ActiveSlot = {};
        OverlayReading.StatusLine = "Bake · no active layer entities";
        return;
    }
    std::size_t TargetObjIdx = 0u;
    const OutlinerSlotToken Target = ResolveTargetSlot(TargetObjIdx);
    SwitchActiveEntity(Target, TargetObjIdx);
    const OutlinerSlotToken PrevHigh = ResolvedHighSlot;
    ResolvedHighSlot = ResolveHighSourceSlot();
    if (PrevHigh != ResolvedHighSlot) PairDirty = true;

    if (const GeometrySpace::PolygonNetwork* Net = ResolveObjectNetwork(Host.Bundle, ActiveObjectIndex); Net != nullptr)
    {
        const uint64_t Sig = ComputeNetworkQuickSignature(*Net);
        if (BoundLowSlot == ActiveSlot && Sig != BoundLowGeomRev) PairDirty = true;
    }

    std::string LowTitle  = Session.CustomLowAssetLabel;
    std::string HighTitle = (ResolvedHighSlot == ActiveSlot) ? "Self (AO)" : Session.CustomHighAssetLabel;
    if (const OutlinerRecordEntry* Rec = FindOutlinerEntry(Host, ActiveSlot)) LowTitle = Rec->Title;
    if (ResolvedHighSlot != ActiveSlot)
    {
        if (const OutlinerRecordEntry* Rec = FindOutlinerEntry(Host, ResolvedHighSlot)) HighTitle = Rec->Title;
    }
    char Detail[192] {};
    std::snprintf(
        Detail, sizeof(Detail), "%s  <-  %s · %u² px · %s",
        LowTitle.c_str(), HighTitle.c_str(), Session.TargetResolutionPx,
        Session.BakingActive ? "Baking..." : (Session.SurfaceBaked ? "Live on entity" : "Ready"));
    OverlayReading.StatusLine = Detail;
}

const BakeEntityRecord* BakeCanvasAdapter::QueryActiveRecord() const noexcept
{
    const auto It = RecordsBySlotId.find(ActiveSlot.Identifier);
    return (It != RecordsBySlotId.end()) ? It->second.get() : nullptr;
}

bool BakeCanvasAdapter::EnsureSessionPairBound()
{
    if (!PairDirty && BoundLowSlot == ActiveSlot && BoundHighSlot == ResolvedHighSlot)
    {
        return true;
    }
    const GeometrySpace::PolygonNetwork* LowNet = ResolveObjectNetwork(Host.Bundle, ActiveObjectIndex);
    if (LowNet == nullptr) return false;

    GeometrySpace::PolygonNetwork HighInLowSpace {};
    if (ResolvedHighSlot != ActiveSlot)
    {
        const std::size_t HighObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Host.Bundle, ResolvedHighSlot);
        if (HighObjIdx >= Host.Bundle->Objects.size()) return false;
        const GeometrySpace::PolygonNetwork* HighNet = ResolveObjectNetwork(Host.Bundle, HighObjIdx);
        if (HighNet == nullptr) return false;
        const auto& HighInst = Host.Bundle->Scene.ClusterInstances[Host.Bundle->Objects[HighObjIdx].ClusterInstanceIndex];
        const auto& LowInst  = Host.Bundle->Scene.ClusterInstances[Host.Bundle->Objects[ActiveObjectIndex].ClusterInstanceIndex];
        HighInLowSpace = TransformNetworkBetweenInstances(*HighNet, HighInst, LowInst);
    }
    else
    {
        HighInLowSpace = *LowNet;
    }

    std::string LowLabel  = Host.Bundle->Objects[ActiveObjectIndex].Title;
    std::string HighLabel = LowLabel + " (Self)";
    if (const OutlinerRecordEntry* Rec = FindOutlinerEntry(Host, ActiveSlot)) LowLabel = Rec->Title;
    if (ResolvedHighSlot != ActiveSlot)
    {
        if (const OutlinerRecordEntry* Rec = FindOutlinerEntry(Host, ResolvedHighSlot)) HighLabel = Rec->Title;
    }
    BoundLowGeomRev = ComputeNetworkQuickSignature(*LowNet);
    if (!Session.AdoptSceneStudyPair(*LowNet, std::move(HighInLowSpace), LowLabel, HighLabel))
    {
        return false;
    }
    BoundLowSlot  = ActiveSlot;
    BoundHighSlot = ResolvedHighSlot;
    PairDirty     = false;
    return true;
}

bool BakeCanvasAdapter::RunBakeNow(bool BakeOnlyInspected, bool WantTangentNormal, bool WantAmbientOcclusion)
{
    SynchronizeFromWorld();
    if (!ActiveSlot.Valid() || Session.BakingActive) return false;
    if (WantTangentNormal)  Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::TangentNormal)]    = true;
    if (WantAmbientOcclusion) Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::AmbientOcclusion)] = true;
    if (BakeOnlyInspected)
    {
        for (std::size_t I = 0u; I < BakingWorkspaceSession::TargetCount; ++I)
        {
            Session.SelectedTargets[I] = (static_cast<BakerTargetId>(I) == Session.InspectedTarget);
        }
    }
    if (Session.CountSelectedTargets() == 0u)
    {
        Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::TangentNormal)]    = true;
        Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::AmbientOcclusion)] = true;
    }
    if (!EnsureSessionPairBound()) return false;

    // Keep target choice before ExecuteBakeSimulation (which snapshots ActiveSurfaceSpec).
    const auto SavedTargets = Session.SelectedTargets;
    Session.ExecuteBakeSimulation();
    const bool Finished = Session.RunBakeToCompletion();
    if (!Finished || Session.CancelRequested || !Session.SurfaceBaked)
    {
        Session.SelectedTargets = SavedTargets;
        return false;
    }
    Session.SendBakedTargetsToPaint(); // Populates PaintTransferSnapshot from GPU readback
    if (auto It = RecordsBySlotId.find(ActiveSlot.Identifier); It != RecordsBySlotId.end())
    {
        BakeEntityRecord& Rec = *It->second;
        Rec.Transfer = Session.PaintTransferSnapshot;
        // Only keep channels that were actually baked in this run.
        if (!Session.QueryTargetReady(BakerTargetId::TangentNormal)) Rec.Transfer.TangentNormalRgba8.clear();
        if (!Session.QueryTargetReady(BakerTargetId::AmbientOcclusion)) Rec.Transfer.AmbientOccRgba8.clear();
        if (!Session.QueryTargetReady(BakerTargetId::Curvature)) Rec.Transfer.CurvatureRgba8.clear();
        Session.PaintTransferSnapshot = Rec.Transfer;
        Rec.HighSourceSlot = ResolvedHighSlot;
        if (!Rec.Transfer.TangentNormalRgba8.empty())
        {
            Session.InspectedTarget = BakerTargetId::TangentNormal;
        }
        ++Rec.CompletedBakeRev;
    }
    SaveActiveRecordBack();
    TransferDirty = true;
    return PublishBakedSlicesToWorld();
}

void BakeCanvasAdapter::AdvanceBakeIfActive()
{
    if (!Session.BakingActive) return;
    Session.AdvanceBakeFrame();
    if (!Session.BakingActive && Session.SurfaceBaked)
    {
        Session.SendBakedTargetsToPaint();
        if (auto It = RecordsBySlotId.find(ActiveSlot.Identifier); It != RecordsBySlotId.end())
        {
            BakeEntityRecord& Rec = *It->second;
            Rec.Transfer = Session.PaintTransferSnapshot;
            if (!Session.QueryTargetReady(BakerTargetId::TangentNormal)) Rec.Transfer.TangentNormalRgba8.clear();
            if (!Session.QueryTargetReady(BakerTargetId::AmbientOcclusion)) Rec.Transfer.AmbientOccRgba8.clear();
            if (!Session.QueryTargetReady(BakerTargetId::Curvature)) Rec.Transfer.CurvatureRgba8.clear();
            Session.PaintTransferSnapshot = Rec.Transfer;
            ++Rec.CompletedBakeRev;
        }
        SaveActiveRecordBack();
        TransferDirty = true;
        (void)PublishBakedSlicesToWorld();
    }
}

bool BakeCanvasAdapter::PublishBakedSlicesToWorld()
{
    using GeometricRaster::WorldSurfaceTexelEncoding;
    const auto It = RecordsBySlotId.find(ActiveSlot.Identifier);
    if (It == RecordsBySlotId.end() || !ActiveSlot.Valid()) return false;
    const BakeEntityRecord& Rec = *It->second;
    const uint32_t Res = Rec.Transfer.ResolutionPx;
    if (!Rec.Transfer.Ready || Res < 2u) return false;

    bool PublishedAny = false;
    if (!Rec.Transfer.TangentNormalRgba8.empty())
    {
        PublishedAny |= PublishEntitySurfaceSlice(
            Host, ActiveSlot, WorldSurfaceTexelEncoding::TangentNormal, Res, Res, Rec.Transfer.TangentNormalRgba8);
    }
    if (!Rec.Transfer.AmbientOccRgba8.empty())
    {
        const std::size_t TexelCount = static_cast<std::size_t>(Res) * Res;
        if (Rec.Transfer.AmbientOccRgba8.size() < TexelCount * 4u) return PublishedAny;
        const MaterialSpace::SurfaceMaterial PrevMat = QueryShowcaseObjectMaterial(*Host.Bundle, ActiveObjectIndex);
        // Sample existing ORM at matching texels when Paint already bound roughness/metalness; otherwise keep authored scalars.
        const auto& Table = Host.Bundle->Scene.SurfaceTextures;
        const uint16_t PrevOrmOrd = PrevMat.Channels.RoughnessChannelOrdinal;
        std::vector<uint8_t> OrmRgba8(TexelCount * 4u, 255u);
        const uint8_t FallbackG = static_cast<uint8_t>(std::lround(std::clamp(PrevMat.Specular.Roughness, 0.0f, 1.0f) * 255.0f));
        const uint8_t FallbackB = static_cast<uint8_t>(std::lround(std::clamp(PrevMat.Specular.Metalness, 0.0f, 1.0f) * 255.0f));
        for (uint32_t Py = 0u; Py < Res; ++Py)
        {
            const float V = (static_cast<float>(Py) + 0.5f) / static_cast<float>(Res);
            for (uint32_t Px = 0u; Px < Res; ++Px)
            {
                const float U = (static_cast<float>(Px) + 0.5f) / static_cast<float>(Res);
                const std::size_t Idx = (static_cast<std::size_t>(Py) * Res + Px) * 4u;
                uint8_t G = FallbackG;
                uint8_t B = FallbackB;
                if (PrevOrmOrd != GeometricRaster::WorldSurfaceTextureTable::InvalidSliceOrdinal)
                {
                    const auto Prev = Table.SampleBilinear(PrevOrmOrd, U, V);
                    if (Prev.Valid)
                    {
                        G = static_cast<uint8_t>(std::lround(std::clamp(Prev.G, 0.0f, 1.0f) * 255.0f));
                        B = static_cast<uint8_t>(std::lround(std::clamp(Prev.B, 0.0f, 1.0f) * 255.0f));
                    }
                }
                OrmRgba8[Idx + 0u] = Rec.Transfer.AmbientOccRgba8[Idx + 0u]; // R = baked AO (linear)
                OrmRgba8[Idx + 1u] = G;
                OrmRgba8[Idx + 2u] = B;
                OrmRgba8[Idx + 3u] = 255u;
            }
        }
        PublishedAny |= PublishEntitySurfaceSlice(
            Host, ActiveSlot, WorldSurfaceTexelEncoding::LinearOrm, Res, Res, OrmRgba8);
    }
    if (PublishedAny)
    {
        auto MutIt = RecordsBySlotId.find(ActiveSlot.Identifier);
        MutIt->second->PublishedBakeRev = MutIt->second->CompletedBakeRev;
        TransferDirty = false;
        ++LastFlushRevision;
        ++MutationRevision;
    }
    return PublishedAny;
}

bool BakeCanvasAdapter::FlushToWorld()
{
    if (TransferDirty) return PublishBakedSlicesToWorld();
    return false;
}

bool BakeCanvasAdapter::SelectEntityInActiveLayer(OutlinerSlotToken Slot)
{
    if (Host.Outliner == nullptr) return false;
    for (const auto& S : Slices)
    {
        if (S.Slot == Slot)
        {
            Host.Outliner->SelectSingle(Slot);
            SynchronizeFromWorld();
            return ActiveSlot == Slot;
        }
    }
    return false;
}

bool BakeCanvasAdapter::HandleCanvasPointer(const CanvasPointerSample& Sample)
{
    if (!Sample.PrimaryPressed || Host.Bundle == nullptr) return false;
    const Point2D P = Sample.LogicalCursor;
    if (LastBakeChipRect.Contains(P))
    {
        return RunBakeNow(false, true, true);
    }
    if (LastCageChipRect.Contains(P))
    {
        if (EnsureSessionPairBound()) Session.AutoFitCageOffsets();
        SaveActiveRecordBack();
        return true;
    }
    if (LastMapToggleRect.Contains(P))
    {
        MapCardVisible = !MapCardVisible;
        return true;
    }
    if (LastNextMapRect.Contains(P))
    {
        if      (Session.InspectedTarget == BakerTargetId::TangentNormal)    Session.InspectTarget(BakerTargetId::AmbientOcclusion);
        else if (Session.InspectedTarget == BakerTargetId::AmbientOcclusion) Session.InspectTarget(BakerTargetId::Curvature);
        else                                                               Session.InspectTarget(BakerTargetId::TangentNormal);
        UploadedMapKind = 0u;
        return true;
    }
    if (!Sample.LogicalCanvas.Contains(P) || OverlayReading.EmptyReading) return false;
    const SurfaceRayHitReading Hit = RaycastActiveLayerGeometry(
        Host, World::WorkspaceAccessBit::Bake, Host.Bundle->EditorCamera,
        (P.X - Sample.LogicalCanvas.X) / Sample.LogicalCanvas.Width,
        (P.Y - Sample.LogicalCanvas.Y) / Sample.LogicalCanvas.Height);
    if (!Hit.Hit) return false;
    if (Sample.ShiftHeld)
    {
        AssignHighSourceOverride(Hit.Slot);
        return true;
    }
    return SelectEntityInActiveLayer(Hit.Slot);
}

void BakeCanvasAdapter::PresentOverlay(
    PixelSpace&                                    Surface,
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    Rectangle2D                                    LogicalCanvas)
{
    (void)Camera;
    if (Host.Bundle == nullptr || Host.Outliner == nullptr) return;
    SynchronizeFromWorld();
    if (OverlayReading.EmptyReading)
    {
        PresentEmptyLayerHint(Surface, LogicalCanvas, ConstructEmptyLayerHint(), kBakeAccent);
        return;
    }
    PresentCanvasHudPill(Surface, LogicalCanvas, "Bake · Active Layer", OverlayReading.StatusLine, kBakeAccent);

    // Bottom-left action chips
    const float ChipY = LogicalCanvas.Bottom() - 36.0f;
    LastBakeChipRect  = { LogicalCanvas.X + 12.0f, ChipY, 96.0f, 24.0f };
    LastCageChipRect  = { LastBakeChipRect.Right() + 6.0f, ChipY, 82.0f, 24.0f };
    LastMapToggleRect = { LastCageChipRect.Right() + 6.0f, ChipY, 72.0f, 24.0f };
    LastNextMapRect   = { LastMapToggleRect.Right() + 6.0f, ChipY, 84.0f, 24.0f };

    auto DrawChip = [&](Rectangle2D R, const char* Label, bool Active)
    {
        Surface.FillRectangle(R, Active ? ColorRgba{ 92u, 58u, 24u, 240u } : ColorRgba{ 22u, 26u, 33u, 230u }, 12.0f);
        Surface.StrokeRectangle(R, Active ? kBakeAccent : ColorRgba{ 70u, 80u, 96u, 160u }, 12.0f, 1.0f);
        ConstructCenteredCanvasText(Surface, R, FontWeightClass::SemiBold, 10.5f,
            Active ? ColorRgba{ 255u, 244u, 226u, 255u } : ColorRgba{ 196u, 206u, 222u, 255u }, Label);
    };
    DrawChip(LastBakeChipRect,  Session.BakingActive ? "Baking..." : "Bake H->L", !Session.BakingActive);
    DrawChip(LastCageChipRect,  "Fit Cage", false);
    DrawChip(LastMapToggleRect, MapCardVisible ? "Hide Map" : "Show Map", MapCardVisible);
    const char* MapName = (Session.InspectedTarget == BakerTargetId::TangentNormal) ? "Map: Normal"
        : (Session.InspectedTarget == BakerTargetId::AmbientOcclusion) ? "Map: AO" : "Map: Curve";
    DrawChip(LastNextMapRect, MapName, false);

    // Bottom-right 2D map inspector card (no viewport split — keeps full shared 3D context)
    const BakeEntityRecord* Rec = QueryActiveRecord();
    if (!MapCardVisible || Rec == nullptr || !Rec->Transfer.Ready) return;
    const std::vector<uint8_t>* Pixels = nullptr;
    uint32_t Kind = 0u;
    if (Session.InspectedTarget == BakerTargetId::TangentNormal && !Rec->Transfer.TangentNormalRgba8.empty())
    {
        Pixels = &Rec->Transfer.TangentNormalRgba8; Kind = 1u;
    }
    else if (Session.InspectedTarget == BakerTargetId::AmbientOcclusion && !Rec->Transfer.AmbientOccRgba8.empty())
    {
        Pixels = &Rec->Transfer.AmbientOccRgba8; Kind = 2u;
    }
    else if (!Rec->Transfer.CurvatureRgba8.empty())
    {
        Pixels = &Rec->Transfer.CurvatureRgba8; Kind = 3u;
    }
    else if (!Rec->Transfer.AmbientOccRgba8.empty())
    {
        Pixels = &Rec->Transfer.AmbientOccRgba8; Kind = 2u;
    }
    else if (!Rec->Transfer.TangentNormalRgba8.empty())
    {
        Pixels = &Rec->Transfer.TangentNormalRgba8; Kind = 1u;
    }
    if (Pixels == nullptr) return;

    const float CardSide = std::clamp(LogicalCanvas.Height * 0.30f, 128.0f, 240.0f);
    const Rectangle2D Card {
        LogicalCanvas.Right() - CardSide - 14.0f,
        LogicalCanvas.Y + 46.0f,
        CardSide, CardSide + 24.0f };
    Surface.FillRectangle(Card, ColorRgba{ 16u, 19u, 25u, 235u }, 6.0f);
    Surface.StrokeRectangle(Card, kBakeAccent.WithAlpha(180u), 6.0f, 1.0f);
    WorkspaceAppearance::ConstructWeightedText(
        Surface, FontWeightClass::SemiBold, { Card.X + 8.0f, Card.Y + 5.0f }, 10.5f,
        ColorRgba{ 240u, 228u, 210u, 255u },
        std::string(MapName + 5u) + " · " + std::to_string(Rec->Transfer.ResolutionPx) + "px");

    const uint32_t Res = Rec->Transfer.ResolutionPx;
    if (UploadedMapKind != Kind || UploadedMapRev != Rec->CompletedBakeRev ||
        MapTexture.Pixels == nullptr || MapTexture.Width != static_cast<int>(Res))
    {
        const bool NeedsCreate = (MapTexture.Pixels == nullptr || MapTexture.Width != static_cast<int>(Res) ||
                                  MapTexture.Height != static_cast<int>(Res));
        if (NeedsCreate)
        {
            MapTexture.DestroyPixels();
            MapTexture.SetStatus(ImTextureStatus_Destroyed);
            MapTexture.Create(ImTextureFormat_RGBA32, static_cast<int>(Res), static_cast<int>(Res));
        }
        if (MapTexture.Pixels != nullptr)
        {
            std::memcpy(MapTexture.GetPixels(), Pixels->data(), std::min<std::size_t>(
                Pixels->size(), static_cast<std::size_t>(Res) * Res * 4u));
            if (!NeedsCreate) MapTexture.SetStatus(ImTextureStatus_WantUpdates);
            UploadedMapKind = Kind;
            UploadedMapRev  = Rec->CompletedBakeRev;
        }
    }
    if (MapTexture.Pixels != nullptr)
    {
        Surface.FillTexturedRectangle(
            Rectangle2D{ Card.X + 6.0f, Card.Y + 24.0f, CardSide - 12.0f, CardSide - 12.0f },
            &MapTexture, { 0.0f, 0.0f }, { 1.0f, 1.0f }, 3.0f);
    }
}

bool BakeCanvasAdapter::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    if (Directive.Workspace == nullptr || Directive.Group == nullptr || Directive.Tool == nullptr ||
        std::string_view(Directive.Workspace->Key) != "Bake")
    {
        return false;
    }
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;
    if (T == "stop") return Session.BakingActive && !Session.CancelRequested;
    if (Session.BakingActive) return false;
    if (OverlayReading.EmptyReading) return false;
    if (G == "run") return Session.CountSelectedTargets() > 0u;
    if (T == "send-to-paint" || T == "export" || T == "solo-channel") return Session.SurfaceBaked;
    return (G == "masks" || G == "geometry" || G == "source" || G == "output" || G == "inspect");
}

void BakeCanvasAdapter::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive)) return;
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;

    if (G == "masks" || G == "geometry")
    {
        const BakerTargetId Target = MapBakeToolToTargetLocal(G, T);
        if (Target != BakerTargetId::Count)
        {
            Session.SelectedTargets[static_cast<std::size_t>(Target)] = Directive.ToggleOn;
            SaveActiveRecordBack();
        }
        return;
    }
    if (G == "source")
    {
        if      (T == "high-to-low")  { PairDirty = true; (void)EnsureSessionPairBound(); }
        else if (T == "cage")         { Session.ShowCageOverlay = Directive.ToggleOn; }
        else if (T == "fit-cage")     { if (EnsureSessionPairBound()) Session.AutoFitCageOffsets(); SaveActiveRecordBack(); }
        else if (T == "ray-distance") { Session.CycleRayDistance(); SaveActiveRecordBack(); }
        else if (T == "high-wire")    { Session.ShowHighWireOverlay = Directive.ToggleOn; }
        return;
    }
    if (G == "output")
    {
        if      (T == "resolution") { const uint32_t R = Session.TargetResolutionPx; Session.AssignResolution(R >= 1024u ? 128u : R * 2u); SaveActiveRecordBack(); }
        else if (T == "padding")    { Session.CycleEdgePadding(); SaveActiveRecordBack(); }
        else if (T == "format")     { Session.ExportEncoding = (Session.ExportEncoding == BakeExportEncoding::PngMap) ? BakeExportEncoding::VolumeFvol : BakeExportEncoding::PngMap; }
        else if (T == "export")     { if (Session.ExportEncoding == BakeExportEncoding::VolumeFvol) (void)Session.ExportVolumeSdfFvol(); else (void)Session.ExportInspectedTargetPng(); }
        else if (T == "send-to-paint") { TransferDirty = true; (void)PublishBakedSlicesToWorld(); }
        return;
    }
    if (G == "run")
    {
        if      (T == "stop") { Session.RequestBakeCancel(); }
        else if (T == "bake-selected" || T == "bake-all") { (void)RunBakeNow(T == "bake-selected", false, false); }
        return;
    }
    if (G == "inspect")
    {
        if      (T == "compare")       { Session.CompareReferenceBaked = Directive.ToggleOn; MapCardVisible = Directive.ToggleOn; }
        else if (T == "histogram")     { Session.ShowHistogramOverlay = Directive.ToggleOn; }
        else if (T == "solo-channel")
        {
            for (int Step = 0; Step < 4; ++Step)
            {
                Session.InspectedTarget = (Session.InspectedTarget == BakerTargetId::TangentNormal)
                    ? BakerTargetId::AmbientOcclusion
                    : (Session.InspectedTarget == BakerTargetId::AmbientOcclusion ? BakerTargetId::Curvature : BakerTargetId::TangentNormal);
                if (Session.QueryTargetReady(Session.InspectedTarget)) break;
            }
            UploadedMapKind = 0u;
        }
    }
}

void BakeCanvasAdapter::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "Bake") return;
    Deck.AssignToolToggle("masks", "occlusion",  Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::AmbientOcclusion)]);
    Deck.AssignToolToggle("masks", "curvature",  Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::Curvature)]);
    Deck.AssignToolToggle("masks", "cavity",     Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::Concavity)]);
    Deck.AssignToolToggle("masks", "convexity",  Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::Convexity)]);
    Deck.AssignToolToggle("masks", "edge-wear",  Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::SecondaryAo)]);
    Deck.AssignToolToggle("masks", "dirt",       Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::Concavity)]);
    Deck.AssignToolToggle("masks", "dust",       Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::TopDownDust)]);
    Deck.AssignToolToggle("masks", "thickness",  Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::Thickness)]);
    Deck.AssignToolToggle("masks", "bevel-mask", Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::BevelNormal)]);
    Deck.AssignToolToggle("geometry", "tangent-normal", Session.SelectedTargets[static_cast<std::size_t>(BakerTargetId::TangentNormal)]);
    Deck.AssignToolToggle("source", "cage",      Session.ShowCageOverlay);
    Deck.AssignToolToggle("source", "high-wire", Session.ShowHighWireOverlay);
    Deck.AssignToolToggle("inspect", "compare",  MapCardVisible);
    Deck.AssignToolToggle("inspect", "histogram", Session.ShowHistogramOverlay);
}

} // namespace Frontier::Workspaces::Shared
