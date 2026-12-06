/*============================================================================================================================================
                                                       UVCANVASADAPTER.CPP
============================================================================================================================================*/

#include "Engine/Workspaces/Shared/UvCanvasAdapter.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"

#include <imgui.h>

#include <algorithm>
#include <cmath>
#include <cstdio>

namespace Frontier::Workspaces::Shared
{


namespace
{
constexpr float kUvSplitHeaderHeight = 38.0f;
constexpr float kUvSplitContentInset = 40.0f;

constexpr std::array<SplitPaneToolEntry, 12u> kUv2DHeaderTools {{
    { "select",    "island" },
    { "select",    "face" },
    { "select",    "edge" },
    { "transform", "move" },
    { "transform", "rotate" },
    { "transform", "scale" },
    { "pin",       "pin" },
    { "pin",       "relax" },
    { "unwrap",    "auto-unwrap" },
    { "unwrap",    "box" },
    { "layout",    "pack" },
    { "layout",    "straighten" },
}};

constexpr std::array<SplitPaneToolEntry, 7u> kUv3DHeaderTools {{
    { "seams", "mark-seam" },
    { "seams", "clear-seam" },
    { "seams", "seams-from-islands" },
    { "texel", "checker" },
    { "texel", "stretch" },
    { "texel", "texel-density" },
    { "texel", "match-density" },
}};
} // namespace

void UvCanvasAdapter::ResetWorldBindings() noexcept
{
    Slices.clear();
    UdimTiles.clear();
    LastChosenObjects.clear();
    ObservedReadingRevision        = 0ull;
    ObservedContentSignature       = 0ull;
    LastFlushRevision              = 0ull;
    LastFlushedSessionUvRevision   = 0ull;
    UvDragDirty                    = false;
    UvDragging                     = false;
    DraggedFaceIndex               = 0xFFFFFFFFu;
    LastSheetInnerLogical          = {};
    UvHost.AccessSession().AdoptScenePolygonNetwork({}, "Empty Active Layer", {}, false);
}

void UvCanvasAdapter::ActivateReading(const World::WorkspaceLayerReading& NextReading)
{
    WorkspaceCanvasAdapter::ActivateReading(NextReading);
    UvDragging = false;
    RebuildCombinedNetworkFromWorld();
}

void UvCanvasAdapter::AssignSheetPresentation(UvSheetPresentation NextMode) noexcept
{
    if (SheetMode != NextMode)
    {
        SheetMode = NextMode;
        ++MutationRevision;
    }
}

void UvCanvasAdapter::ToggleSheetPresentation() noexcept
{
    AssignSheetPresentation(
        (SheetMode == UvSheetPresentation::Hidden3DOnly) ? UvSheetPresentation::SplitSheet : UvSheetPresentation::Hidden3DOnly);
}

Rectangle2D UvCanvasAdapter::QueryViewportRegion(Rectangle2D LogicalCanvas) const noexcept
{
    if (SheetMode == UvSheetPresentation::FullSheet)
    {
        return {};
    }
    if (SheetMode == UvSheetPresentation::SplitSheet)
    {
        const float HalfW = LogicalCanvas.Width * 0.5f;
        return Rectangle2D{
            LogicalCanvas.X + HalfW + 3.0f,
            LogicalCanvas.Y + kUvSplitContentInset,
            HalfW - 3.0f,
            std::max(0.0f, LogicalCanvas.Height - kUvSplitContentInset),
        };
    }
    return LogicalCanvas;
}

void UvCanvasAdapter::SynchronizeFromWorld()
{
    RebuildCombinedNetworkFromWorld();
}

uint64_t UvCanvasAdapter::ComputeWorldContentSignature() const noexcept
{
    if (Host.Bundle == nullptr) return 0ull;
    uint64_t Signature = 1469598103934665603ull ^ Reading.ReadingRevision;
    auto Mix64 = [&](uint64_t V) noexcept
    {
        Signature ^= V + 0x9e3779b97f4a7c15ull + (Signature << 6u) + (Signature >> 2u);
    };
    Mix64(static_cast<uint64_t>(LastChosenObjects.size()));
    for (const std::size_t ObjIdx : LastChosenObjects)
    {
        const GeometricRaster::ShowcaseWorldAssetEntry& Obj = Host.Bundle->Objects[ObjIdx];
        const auto* Geom = GeometricRaster::ResolveShowcaseGeometryAsset(
            *Host.Bundle, Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex]);
        Mix64(Obj.SlotToken.Identifier);
        if (Geom != nullptr)
        {
            Mix64(Geom->Network.Faces.size());
            Mix64(Geom->Network.Edges.size());
            Mix64(Geom->Network.NetworkRevision);
            Mix64(Geom->Network.UVRevision);
        }
    }
    return Signature;
}

void UvCanvasAdapter::RebuildCombinedNetworkFromWorld()
{
    if (Host.Bundle == nullptr || Host.Outliner == nullptr || Host.Layers == nullptr || !Host.InstanceResolver)
    {
        return;
    }

    std::vector<std::size_t> ChosenObjects {};
    const OutlinerSlotToken PrimarySlot = Host.Outliner->QueryPrimarySelection();
    for (std::size_t ObjIdx = 0u; ObjIdx < Host.Bundle->Objects.size(); ++ObjIdx)
    {
        const GeometricRaster::ShowcaseWorldAssetEntry& Obj = Host.Bundle->Objects[ObjIdx];
        if (!Obj.SlotToken.Valid() || Obj.ClusterInstanceIndex >= Host.Bundle->Scene.ClusterInstances.size() ||
            !Host.Outliner->QueryWorkspaceRenderVisibility(Obj.SlotToken))
        {
            continue;
        }
        const World::InstanceToken Inst = Host.InstanceResolver(Obj.SlotToken);
        if (!Inst.QueryValid() || !Host.Layers->VerifyInstanceInActiveReading(Inst, World::WorkspaceAccessBit::Uv))
        {
            continue;
        }
        ChosenObjects.push_back(ObjIdx);
    }
    std::stable_sort(ChosenObjects.begin(), ChosenObjects.end(), [&](std::size_t A, std::size_t B) noexcept
    {
        const bool AP = (Host.Bundle->Objects[A].SlotToken == PrimarySlot);
        const bool BP = (Host.Bundle->Objects[B].SlotToken == PrimarySlot);
        return AP != BP ? AP : (A < B);
    });

    LastChosenObjects = ChosenObjects;
    const uint64_t Signature = ComputeWorldContentSignature();

    UVWorkspaceSession& Session = UvHost.AccessSession();
    std::size_t ExpectedFaces = 0u;
    for (const UvBoundInstanceSlice& S : Slices) ExpectedFaces += S.FaceCount;
    if (!Slices.empty() && Signature == ObservedContentSignature && ExpectedFaces == Session.Asset.Network.Faces.size())
    {
        OverlayReading.BoundInstanceCount = static_cast<uint32_t>(Slices.size());
        OverlayReading.EmptyReading       = false;
        return;
    }

    Slices.clear();
    UdimTiles.clear();
    GeometrySpace::PolygonNetwork Combined {};
    std::string LayerTitle = "Active Layer";
    if (const World::WorkspaceLayerToken PrimaryLayer = Host.Layers->QueryPrimaryActiveLayer(World::WorkspaceAccessBit::Uv);
        PrimaryLayer.QueryValid())
    {
        if (const auto* Layer = Host.Layers->FindLayer(PrimaryLayer)) LayerTitle = Layer->Title;
    }
    Combined.NetworkTitle = LayerTitle;

    for (std::size_t Ord = 0u; Ord < ChosenObjects.size(); ++Ord)
    {
        const std::size_t ObjIdx = ChosenObjects[Ord];
        GeometricRaster::ShowcaseWorldAssetEntry& Obj = Host.Bundle->Objects[ObjIdx];
        auto* Geom = GeometricRaster::ResolveShowcaseGeometryAsset(
            *Host.Bundle, Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex]);
        if (Geom == nullptr || Geom->Network.Faces.empty())
        {
            continue;
        }
        const GeometrySpace::PolygonNetwork& Src = Geom->Network;
        const uint32_t VertBase = static_cast<uint32_t>(Combined.Vertices.size());
        const uint32_t FaceBase = static_cast<uint32_t>(Combined.Faces.size());
        const uint32_t TileIdx  = static_cast<uint32_t>(UdimTiles.size());
        const float    TileU    = static_cast<float>(TileIdx);

        for (const GeometrySpace::Vertex& V : Src.Vertices)
        {
            (void)Combined.AppendVertex(V.Axes);
            Combined.Vertices.back().Normal = V.Normal;
        }
        std::vector<uint32_t> LoopVerts {};
        std::vector<Mathematics::UVAxes> LoopUvs {};
        for (const GeometrySpace::Face& Poly : Src.Faces)
        {
            if (Poly.CornerCount < 3u || Poly.BoundaryLoopEdgeIndex >= Src.Edges.size())
            {
                continue;
            }
            LoopVerts.clear();
            LoopUvs.clear();
            uint32_t CurEdge = Poly.BoundaryLoopEdgeIndex;
            for (uint16_t K = 0u; K < Poly.CornerCount && CurEdge < Src.Edges.size(); ++K)
            {
                LoopVerts.push_back(VertBase + Src.Edges[CurEdge].OriginVertexIndex);
                Mathematics::UVAxes Uv = Src.Edges[CurEdge].ParameterUV;
                Uv.U += TileU;
                LoopUvs.push_back(Uv);
                CurEdge = Src.Edges[CurEdge].NextEdgeIndex;
            }
            if (LoopVerts.size() >= 3u)
            {
                (void)Combined.AppendFace(LoopVerts, LoopUvs, Poly.Shading, 0u, static_cast<uint16_t>(Ord + 1u));
            }
        }

        UvBoundInstanceSlice Slice {};
        Slice.Slot          = Obj.SlotToken;
        Slice.ObjectIndex   = ObjIdx;
        Slice.Instance      = Host.InstanceResolver(Obj.SlotToken);
        Slice.FirstFace     = FaceBase;
        Slice.FaceCount     = static_cast<uint32_t>(Combined.Faces.size()) - FaceBase;
        Slice.UdimNumber    = 1001u + TileIdx;
        Slice.TileOffsetU   = TileU;
        if (Host.Revisions != nullptr)
        {
            Slice.Geometry = Host.Revisions->FindByInstance(Slice.Instance);
            if (!Slice.Geometry.QueryValid())
            {
                Slice.Geometry = Host.Revisions->RegisterGeometry(Slice.Instance, 0u, 0ull);
            }
            if (const auto* Rev = Host.Revisions->Find(Slice.Geometry))
            {
                Slice.ObservedGeometryRevision = Rev->GeometryContentRevision;
                Slice.ObservedUvRevision       = Rev->UvRevision;
            }
        }
        Slices.push_back(Slice);
        UdimTiles.push_back(Slice.UdimNumber);
    }

    if (!Combined.Faces.empty())
    {
        Combined.LinkOppositeEdges(true);
        Combined.RecomputeNormals();
        Combined.MarkDihedralSharpSeams(35.0f, true);
    }
    Session.AdoptScenePolygonNetwork(std::move(Combined), LayerTitle, UdimTiles, false);
    LastFlushedSessionUvRevision = Session.Asset.Network.UVRevision;
    UvDragDirty = false;
    ObservedContentSignature = Signature;
    ObservedReadingRevision  = Reading.ReadingRevision;
    OverlayReading.BoundInstanceCount = static_cast<uint32_t>(Slices.size());
    OverlayReading.EmptyReading       = QueryReadingEmpty();
}

bool UvCanvasAdapter::FlushToWorld()
{
    if (Host.Bundle == nullptr || Slices.empty())
    {
        return false;
    }
    UVWorkspaceSession& Session = UvHost.AccessSession();
    const UVCommandDirective Queued = Session.ConsumePendingDirective();
    if (Queued != UVCommandDirective::None)
    {
        if (!Session.ExecuteDirective(Queued))
        {
            return false;
        }
    }
    if (Session.Asset.Network.UVRevision == LastFlushedSessionUvRevision && Queued == UVCommandDirective::None && !UvDragDirty)
    {
        return false;
    }

    const GeometrySpace::PolygonNetwork& Combined = Session.Asset.Network;
    bool AnyPublished = false;
    for (UvBoundInstanceSlice& Slice : Slices)
    {
        if (Slice.ObjectIndex >= Host.Bundle->Objects.size()) continue;
        GeometricRaster::ShowcaseWorldAssetEntry& Obj = Host.Bundle->Objects[Slice.ObjectIndex];
        auto* Geom = GeometricRaster::ResolveShowcaseGeometryAsset(
            *Host.Bundle, Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex]);
        if (Geom == nullptr || Slice.FaceCount != Geom->Network.Faces.size())
        {
            continue;
        }
        GeometrySpace::PolygonNetwork UvNet = Geom->Network;
        for (uint32_t LocalFace = 0u; LocalFace < Slice.FaceCount; ++LocalFace)
        {
            const uint32_t SrcFaceIdx = Slice.FirstFace + LocalFace;
            if (SrcFaceIdx >= Combined.Faces.size()) break;
            const GeometrySpace::Face& SrcFace = Combined.Faces[SrcFaceIdx];
            const GeometrySpace::Face& DstFace = UvNet.Faces[LocalFace];
            if (SrcFace.CornerCount != DstFace.CornerCount) continue;
            // Per-entity networks store single-tile [0,1]^2 UVs. Packing or dragging islands into a different
            // UDIM tile in the combined session (e.g. "Pack into Active UDIM Tile" -> 1001) moves faces away
            // from their initial Slice.TileOffsetU; normalize by each face's ACTUAL UDIM tile U so live
            // per-entity meshes never receive out-of-[0,1] UVs (which GPU Bake/Paint rasterizers clip to 0).
            double SumU = 0.0;
            uint32_t CountU = 0u;
            for (uint32_t E = SrcFace.BoundaryLoopEdgeIndex, K = 0u; K < SrcFace.CornerCount && E < Combined.Edges.size(); ++K)
            {
                SumU += static_cast<double>(Combined.Edges[E].ParameterUV.U);
                ++CountU;
                E = Combined.Edges[E].NextEdgeIndex;
            }
            const double MeanU = (CountU > 0u) ? (SumU / static_cast<double>(CountU)) : static_cast<double>(Slice.TileOffsetU);
            const float ActualTileU = std::isfinite(MeanU)
                ? static_cast<float>(std::max(0.0, std::floor(MeanU + 1.0e-5)))
                : Slice.TileOffsetU;
            uint32_t SrcEdge = SrcFace.BoundaryLoopEdgeIndex;
            uint32_t DstEdge = DstFace.BoundaryLoopEdgeIndex;
            for (uint16_t K = 0u; K < SrcFace.CornerCount && SrcEdge < Combined.Edges.size() && DstEdge < UvNet.Edges.size(); ++K)
            {
                UvNet.Edges[DstEdge].ParameterUV = Mathematics::UVAxes{
                    Combined.Edges[SrcEdge].ParameterUV.U - ActualTileU,
                    Combined.Edges[SrcEdge].ParameterUV.V,
                };
                UvNet.AssignEdgeSeam(
                    DstEdge,
                    GeometrySpace::QueryEdgeAttributeEnabled(Combined.Edges[SrcEdge].AttributeMask, GeometrySpace::EdgeAttributeMask::EnableSeamCut));
                UvNet.AssignCornerPin(
                    DstEdge,
                    GeometrySpace::QueryEdgeAttributeEnabled(Combined.Edges[SrcEdge].AttributeMask, GeometrySpace::EdgeAttributeMask::EnablePinLock));
                SrcEdge = Combined.Edges[SrcEdge].NextEdgeIndex;
                DstEdge = UvNet.Edges[DstEdge].NextEdgeIndex;
            }
        }
        if (GeometricRaster::PublishShowcaseObjectUvs(*Host.Bundle, Slice.ObjectIndex, UvNet))
        {
            if (Host.Revisions != nullptr && Slice.Geometry.QueryValid())
            {
                (void)Host.Revisions->PublishUvEdit(Slice.Geometry);
            }
            Slice.ObservedUvRevision = Geom->Network.UVRevision;
            AnyPublished = true;
        }
    }
    LastFlushedSessionUvRevision = Combined.UVRevision;
    UvDragDirty = false;
    if (AnyPublished)
    {
        ObservedContentSignature = ComputeWorldContentSignature();
        ++LastFlushRevision;
        ++MutationRevision;
        if (Host.WorldEditedSink) Host.WorldEditedSink(1ull);
    }
    return AnyPublished;
}

bool UvCanvasAdapter::MarkSharpSeamsOnActiveLayer(float ThresholdDegrees)
{
    UVWorkspaceSession& Session = UvHost.AccessSession();
    if (Session.Asset.Network.Faces.empty()) return false;
    Session.Asset.Network.MarkDihedralSharpSeams(ThresholdDegrees, true);
    UvDragDirty = true;
    return FlushToWorld();
}

bool UvCanvasAdapter::AutoUnwrapActiveLayer()
{
    const ToolDeckWorkspaceEntry* Ws = ToolDeckRepository::FindWorkspace("UV");
    if (Ws == nullptr) return false;
    for (const ToolDeckGroupEntry& G : Ws->Groups)
    {
        if (std::string_view(G.Key) != "unwrap") continue;
        for (const ToolDeckToolEntry& T : G.Tools)
        {
            if (std::string_view(T.Key) == "auto-unwrap")
            {
                ToolDeckDirective D { Ws, &G, &T, false };
                ExecuteToolDeckDirective(D);
                return LastFlushRevision > 0u;
            }
        }
    }
    return false;
}

Point2D UvCanvasAdapter::ProjectUvToSheet(Mathematics::UVAxes Uv, Rectangle2D SheetInner) const noexcept
{
    const uint32_t TileCount = static_cast<uint32_t>(std::max<std::size_t>(1u, UdimTiles.size()));
    const float TileSize = std::min(SheetInner.Width / static_cast<float>(TileCount), SheetInner.Height);
    const float TotalW   = TileSize * static_cast<float>(TileCount);
    const float OriginX  = SheetInner.X + 0.5f * (SheetInner.Width - TotalW);
    const float OriginY  = SheetInner.Y + 0.5f * (SheetInner.Height - TileSize);
    return Point2D{
        OriginX + Uv.U * TileSize,
        OriginY + (1.0f - Uv.V) * TileSize,
    };
}

bool UvCanvasAdapter::HandleCanvasPointer(const CanvasPointerSample& Sample)
{
    if (Sample.PrimaryPressed)
    {
        if (LastViewTabLogical.Contains(Sample.LogicalCursor))
        {
            AssignSheetPresentation(UvSheetPresentation::Hidden3DOnly);
            return true;
        }
        if (LastSplitTabLogical.Contains(Sample.LogicalCursor))
        {
            AssignSheetPresentation(UvSheetPresentation::SplitSheet);
            return true;
        }
        if (LastSheetTabLogical.Contains(Sample.LogicalCursor))
        {
            AssignSheetPresentation(UvSheetPresentation::FullSheet);
            return true;
        }
    }
    if (SheetMode == UvSheetPresentation::SplitSheet)
    {
        if (HandleSplitPaneHeaderPointer(Sample, *this, LeftHeaderLayout, "UV") ||
            HandleSplitPaneHeaderPointer(Sample, *this, RightHeaderLayout, "UV"))
        {
            return true;
        }
    }
    else if (SheetMode == UvSheetPresentation::FullSheet &&
             HandleSplitPaneHeaderPointer(Sample, *this, FullHeaderLayout, "UV"))
    {
        return true;
    }
    if (SheetMode == UvSheetPresentation::Hidden3DOnly || LastSheetInnerLogical.Width < 32.0f)
    {
        UvDragging = false;
        return false;
    }
    if (Sample.PrimaryReleased && UvDragging)
    {
        UvDragging = false;
        UvDragDirty = true;
        (void)FlushToWorld();
        return true;
    }
    if (UvDragging && Sample.PrimaryDown && DraggedFaceIndex < UvHost.AccessSession().Asset.Network.Faces.size())
    {
        const float TileSize = std::min(
            LastSheetInnerLogical.Width / static_cast<float>(std::max<std::size_t>(1u, UdimTiles.size())),
            LastSheetInnerLogical.Height);
        const float Du =  Sample.LogicalDelta.X / std::max(1.0f, TileSize);
        const float Dv = -Sample.LogicalDelta.Y / std::max(1.0f, TileSize);
        auto& Net = UvHost.AccessSession().Asset.Network;
        const auto& Poly = Net.Faces[DraggedFaceIndex];
        uint32_t Cur = Poly.BoundaryLoopEdgeIndex;
        for (uint16_t K = 0u; K < Poly.CornerCount && Cur < Net.Edges.size(); ++K)
        {
            Net.Edges[Cur].ParameterUV.U += Du;
            Net.Edges[Cur].ParameterUV.V += Dv;
            Cur = Net.Edges[Cur].NextEdgeIndex;
        }
        ++Net.UVRevision;
        UvDragDirty = true;
        return true;
    }
    if (Sample.PrimaryPressed && LastSheetInnerLogical.Contains(Sample.LogicalCursor))
    {
        const auto& Net = UvHost.AccessSession().Asset.Network;
        // Pick topmost face whose centroid is nearest the click (island grab).
        float BestDistSq = 18.0f * 18.0f;
        uint32_t BestFace = 0xFFFFFFFFu;
        for (uint32_t F = 0u; F < static_cast<uint32_t>(Net.Faces.size()); ++F)
        {
            const Point2D C = ProjectUvToSheet(Net.EvaluateFaceCentroidUV(F), LastSheetInnerLogical);
            const float Dx = C.X - Sample.LogicalCursor.X;
            const float Dy = C.Y - Sample.LogicalCursor.Y;
            if ((Dx * Dx + Dy * Dy) < BestDistSq)
            {
                BestDistSq = Dx * Dx + Dy * Dy;
                BestFace   = F;
            }
        }
        if (BestFace != 0xFFFFFFFFu)
        {
            UvDragging       = true;
            DraggedFaceIndex = BestFace;
            return true;
        }
        return true; // Consume clicks inside 2D sheet so 3D orbit doesn't fire underneath
    }
    return false;
}

void UvCanvasAdapter::PresentUvSheet2D(PixelSpace& Surface, Rectangle2D SheetBounds)
{
    Surface.FillRectangle(SheetBounds, ColorRgba{ 17u, 20u, 26u, 255u }, 0.0f);
    Surface.StrokeRectangle(SheetBounds, ColorRgba{ 88u, 110u, 136u, 150u }, 0.0f, 1.0f);
    LastSheetInnerLogical = Rectangle2D{ SheetBounds.X + 14.0f, SheetBounds.Y + 12.0f,
                                         SheetBounds.Width - 28.0f, SheetBounds.Height - 24.0f };
    if (LastSheetInnerLogical.Width < 16.0f || LastSheetInnerLogical.Height < 16.0f) return;

    const uint32_t TileCount = static_cast<uint32_t>(std::max<std::size_t>(1u, UdimTiles.size()));
    const float TileSize = std::min(LastSheetInnerLogical.Width / static_cast<float>(TileCount), LastSheetInnerLogical.Height);
    const float TotalW   = TileSize * static_cast<float>(TileCount);
    const float OriginX  = LastSheetInnerLogical.X + 0.5f * (LastSheetInnerLogical.Width - TotalW);
    const float OriginY  = LastSheetInnerLogical.Y + 0.5f * (LastSheetInnerLogical.Height - TileSize);

    Surface.PushClip(SheetBounds);
    for (uint32_t T = 0u; T < TileCount; ++T)
    {
        const Rectangle2D TileRect { OriginX + static_cast<float>(T) * TileSize, OriginY, TileSize, TileSize };
        Surface.FillRectangle(TileRect, ColorRgba{ 24u, 29u, 37u, 255u });
        // 8x8 subtle UV checker grid (honours the ToolDeck texel/checker toggle)
        const bool CheckerOn = UvHost.InspectSession().WorkspaceConfig.InspectUVPreferences().CheckerOverlayEnabled;
        for (uint32_t Gy = 0u; CheckerOn && Gy < 8u; ++Gy)
        {
            for (uint32_t Gx = 0u; Gx < 8u; ++Gx)
            {
                if (((Gx + Gy) & 1u) == 0u) continue;
                Surface.FillRectangle(
                    Rectangle2D{
                        TileRect.X + (static_cast<float>(Gx) / 8.0f) * TileSize,
                        TileRect.Y + (static_cast<float>(Gy) / 8.0f) * TileSize,
                        TileSize / 8.0f, TileSize / 8.0f },
                    ColorRgba{ 29u, 35u, 44u, 255u });
            }
        }
        Surface.StrokeRectangle(TileRect, ColorRgba{ 116u, 152u, 188u, 220u }, 0.0f, 1.2f);
        const std::string TileLabel = "UDIM " + std::to_string(1001u + T);
        const float LabelW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::SemiBold, 9.5f, TileLabel) + 10.0f;
        const Rectangle2D LabelBg { TileRect.X + 5.0f, TileRect.Bottom() - 18.0f, LabelW, 14.5f };
        Surface.FillRectangle(LabelBg, ColorRgba{ 14u, 18u, 25u, 215u }, 4.0f);
        WorkspaceAppearance::ConstructWeightedText(
            Surface, FontWeightClass::SemiBold, { LabelBg.X + 5.0f, LabelBg.Y + 1.5f }, 9.5f,
            ColorRgba{ 172u, 196u, 224u, 255u }, TileLabel);
    }

    const auto& Session = UvHost.InspectSession();
    const GeometrySpace::PolygonNetwork& Net = Session.Asset.Network;
    const auto SelectedFaces = Session.SelectionMask.CollectSelectedFaces();
    std::vector<uint8_t> FaceSelected(Net.Faces.size(), 0u);
    for (const uint32_t F : SelectedFaces)
    {
        if (F < FaceSelected.size()) FaceSelected[F] = 1u;
    }

    for (uint32_t F = 0u; F < static_cast<uint32_t>(Net.Faces.size()); ++F)
    {
        const GeometrySpace::Face& Poly = Net.Faces[F];
        if (Poly.CornerCount < 3u || Poly.BoundaryLoopEdgeIndex >= Net.Edges.size()) continue;
        std::vector<Point2D> Pts {};
        Pts.reserve(Poly.CornerCount);
        uint32_t Cur = Poly.BoundaryLoopEdgeIndex;
        for (uint16_t K = 0u; K < Poly.CornerCount && Cur < Net.Edges.size(); ++K)
        {
            Pts.push_back(ProjectUvToSheet(Net.Edges[Cur].ParameterUV, LastSheetInnerLogical));
            Cur = Net.Edges[Cur].NextEdgeIndex;
        }
        if (Pts.size() < 3u) continue;
        const ColorRgba Fill = (F == DraggedFaceIndex && UvDragging)
            ? ColorRgba{ 96u, 196u, 236u, 150u }
            : (FaceSelected[F] ? ColorRgba{ 72u, 140u, 186u, 95u } : ColorRgba{ 58u, 104u, 142u, 60u });
        Surface.FillPolygon(Pts, Fill);
        Surface.StrokePolyline(Pts, ColorRgba{ 158u, 198u, 228u, 195u }, 0.9f, true);

        // Seams & pins
        Cur = Poly.BoundaryLoopEdgeIndex;
        for (uint16_t K = 0u; K + 1u < Pts.size() && Cur < Net.Edges.size(); ++K)
        {
            const GeometrySpace::DirectedEdge& E = Net.Edges[Cur];
            if (GeometrySpace::QueryEdgeAttributeEnabled(E.AttributeMask, GeometrySpace::EdgeAttributeMask::EnableSeamCut))
            {
                Surface.StrokeLine(Pts[K], Pts[K + 1u], ColorRgba{ 255u, 108u, 92u, 245u }, 1.8f);
            }
            if (GeometrySpace::QueryEdgeAttributeEnabled(E.AttributeMask, GeometrySpace::EdgeAttributeMask::EnablePinLock))
            {
                Surface.FillCircle(Pts[K], 2.8f, ColorRgba{ 250u, 196u, 86u, 255u });
            }
            Cur = E.NextEdgeIndex;
        }
    }
    Surface.PopClip();

}

void UvCanvasAdapter::PresentOverlay(
    PixelSpace&                        Surface,
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    Rectangle2D                        LogicalCanvas)
{
    OverlayReading.ProjectedEdgeCount = 0u;
    OverlayReading.HandleCount        = 0u;
    if (Host.Bundle == nullptr || Host.Outliner == nullptr) return;
    SynchronizeFromWorld();

    const ColorRgba CeramicAccent { 152u, 202u, 236u, 255u };
    if (OverlayReading.EmptyReading)
    {
        PresentEmptyLayerHint(Surface, LogicalCanvas, ConstructEmptyLayerHint(), CeramicAccent);
        OverlayReading.SheetVisible = false;
        return;
    }

    // Tab / keyboard toggle for on-demand 2D UV sheet
    if (ImGui::GetCurrentContext() != nullptr && !ImGui::GetIO().WantTextInput &&
        ImGui::IsKeyPressed(ImGuiKey_Tab, false))
    {
        ToggleSheetPresentation();
    }

    const Point2D MouseLogical = (ImGui::GetCurrentContext() != nullptr)
        ? Surface.QueryMousePosition() : Point2D{ -1.0e9f, -1.0e9f };
    const float HalfW = LogicalCanvas.Width * 0.5f;

    auto PresentViewTabs = [&](float RightEdge, float TabY, bool Include3D)
    {
        const float W3 = Include3D ? 34.0f : 0.0f;
        const float WS = 40.0f, WF = 32.0f;
        LastSheetTabLogical = { RightEdge - WF, TabY, WF, 24.0f };
        LastSplitTabLogical = { LastSheetTabLogical.X - 4.0f - WS, TabY, WS, 24.0f };
        LastViewTabLogical  = Include3D
            ? Rectangle2D{ LastSplitTabLogical.X - 4.0f - W3, TabY, W3, 24.0f }
            : Rectangle2D{};
        LastViewportTabPhysical = Include3D ? Surface.ToPhysical(LastViewTabLogical) : Rectangle2D{};
        LastSheetTabPhysical    = Surface.ToPhysical(LastSheetTabLogical);
        auto DrawTab = [&](Rectangle2D R, const char* Label, bool Active)
        {
            if (R.Width <= 0.0f) return;
            Surface.FillRectangle(R, Active ? ColorRgba{ 48u, 82u, 108u, 245u } : ColorRgba{ 24u, 28u, 35u, 235u }, 7.0f);
            Surface.StrokeRectangle(R, Active ? CeramicAccent.WithAlpha(210u) : ColorRgba{ 70u, 80u, 96u, 140u }, 7.0f, 1.0f);
            ConstructCenteredCanvasText(Surface, R,
                Active ? FontWeightClass::SemiBold : FontWeightClass::Medium, 9.5f,
                Active ? ColorRgba{ 238u, 246u, 255u, 255u } : ColorRgba{ 172u, 182u, 198u, 255u }, Label);
        };
        DrawTab(LastViewTabLogical,  "3D",    SheetMode == UvSheetPresentation::Hidden3DOnly);
        DrawTab(LastSplitTabLogical, "Split", SheetMode == UvSheetPresentation::SplitSheet);
        DrawTab(LastSheetTabLogical, "2D",    SheetMode == UvSheetPresentation::FullSheet);
    };

    OverlayReading.SheetVisible = (SheetMode != UvSheetPresentation::Hidden3DOnly);
    LeftHeaderLayout  = {};
    RightHeaderLayout = {};
    FullHeaderLayout  = {};

    if (SheetMode == UvSheetPresentation::Hidden3DOnly)
    {
        LastSheetInnerLogical = {};
        LastViewTabLogical = {};
        PresentViewTabs(LogicalCanvas.Right() - 10.0f, LogicalCanvas.Y + 8.0f, false);
    }
    else if (SheetMode == UvSheetPresentation::SplitSheet)
    {
        const Rectangle2D LeftHdr  { LogicalCanvas.X + 1.0f, LogicalCanvas.Y, HalfW - 4.0f, kUvSplitHeaderHeight };
        const Rectangle2D RightHdr { LogicalCanvas.X + HalfW + 3.0f, LogicalCanvas.Y, HalfW - 3.0f, kUvSplitHeaderHeight };
        // Reserve room on the 3D header for [3D][Split][2D] tabs + MatCap/PBR readout tag.
        constexpr float ViewTabsW = 34.0f + 40.0f + 32.0f + 8.0f + 8.0f;
        const char* EngineTag = (ObservedEngineOrdinal == 0u) ? "MatCap" : "PBR";
        const float TagW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Medium, 9.0f, EngineTag) + 14.0f;

        PresentSplitPaneHeader(Surface, Host, *this, LeftHdr,
            SplitPaneHeaderSpec{ "UV", "UV Editor (2D)", "LayoutGrid", CeramicAccent, kUv2DHeaderTools, 6.0f },
            MouseLogical, LeftHeaderLayout);
        PresentSplitPaneHeader(Surface, Host, *this, RightHdr,
            SplitPaneHeaderSpec{ "UV", "3D Viewport", "Box", CeramicAccent, kUv3DHeaderTools, ViewTabsW + TagW + 8.0f },
            MouseLogical, RightHeaderLayout);

        // 3D shading readout tag (engine selection lives in the Render capsule above).
        const Rectangle2D TagRect { RightHdr.Right() - ViewTabsW - TagW - 2.0f, RightHdr.Y + 7.0f, TagW, 24.0f };
        Surface.FillRectangle(TagRect, ColorRgba{ 26u, 30u, 38u, 235u }, 7.0f);
        ConstructCenteredCanvasText(Surface, TagRect, FontWeightClass::Medium, 9.0f, CeramicAccent.WithAlpha(230u), EngineTag);
        PresentViewTabs(RightHdr.Right() - 6.0f, RightHdr.Y + 7.0f, true);

        // Split divider between 2D editor & 3D viewport.
        const Rectangle2D Divider { LogicalCanvas.X + HalfW - 2.0f, LogicalCanvas.Y, 4.0f, LogicalCanvas.Height };
        Surface.FillRectangle(Divider, ColorRgba{ 12u, 14u, 18u, 255u }, 0.0f);
        Surface.StrokeLine(
            { LogicalCanvas.X + HalfW, LogicalCanvas.Y }, { LogicalCanvas.X + HalfW, LogicalCanvas.Bottom() },
            ColorRgba{ 255u, 255u, 255u, 22u }, 1.0f);

        LastSheetInnerLogical = {};
        PresentUvSheet2D(Surface, Rectangle2D{
            LogicalCanvas.X + 1.0f, LogicalCanvas.Y + kUvSplitContentInset,
            HalfW - 4.0f, LogicalCanvas.Height - kUvSplitContentInset - 1.0f });
    }
    else // FullSheet
    {
        const Rectangle2D FullHdr { LogicalCanvas.X + 1.0f, LogicalCanvas.Y, LogicalCanvas.Width - 2.0f, kUvSplitHeaderHeight };
        constexpr float ViewTabsW = 34.0f + 40.0f + 32.0f + 8.0f + 8.0f;
        PresentSplitPaneHeader(Surface, Host, *this, FullHdr,
            SplitPaneHeaderSpec{ "UV", "UV Editor (2D)", "LayoutGrid", CeramicAccent, kUv2DHeaderTools, ViewTabsW },
            MouseLogical, FullHeaderLayout);
        PresentViewTabs(FullHdr.Right() - 6.0f, FullHdr.Y + 7.0f, true);
        PresentUvSheet2D(Surface, Rectangle2D{
            LogicalCanvas.X + 1.0f, LogicalCanvas.Y + kUvSplitContentInset,
            LogicalCanvas.Width - 2.0f, LogicalCanvas.Height - kUvSplitContentInset - 1.0f });
        return;
    }

    const Rectangle2D View3D = QueryViewportRegion(LogicalCanvas);
    if (View3D.Width < 4.0f || View3D.Height < 4.0f)
    {
        return;
    }
    // 3D UV wireframe + seam overlay projected onto shared 3D viewport
    Surface.PushClip(View3D);
    for (const UvBoundInstanceSlice& Slice : Slices)
    {
        if (Slice.ObjectIndex >= Host.Bundle->Objects.size()) continue;
        const GeometricRaster::ShowcaseWorldAssetEntry& Obj = Host.Bundle->Objects[Slice.ObjectIndex];
        if (Obj.ClusterInstanceIndex >= Host.Bundle->Scene.ClusterInstances.size() ||
            !Host.Outliner->QueryWorkspaceRenderVisibility(Obj.SlotToken)) continue;
        const GeometricRaster::RigidClusterInstance& Inst = Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex];
        if (!Inst.VisibilityEnabled) continue;
        const auto* Geom = GeometricRaster::ResolveShowcaseGeometryAsset(*Host.Bundle, Inst);
        if (Geom == nullptr) continue;
        const auto& Net = Geom->Network;

        for (uint32_t E = 0u; E < static_cast<uint32_t>(Net.Edges.size()); ++E)
        {
            const GeometrySpace::DirectedEdge& Edge = Net.Edges[E];
            if (Edge.NextEdgeIndex >= Net.Edges.size() || Edge.OriginVertexIndex >= Net.Vertices.size()) continue;
            const uint32_t V1 = Net.Edges[Edge.NextEdgeIndex].OriginVertexIndex;
            if (V1 >= Net.Vertices.size()) continue;
            if (Edge.OppositeEdgeIndex != GeometrySpace::InvalidNetworkIndex && Edge.OppositeEdgeIndex < E) continue;

            Point2D P0 {}, P1 {};
            float D0 = 0.0f, D1 = 0.0f;
            if (!ProjectLocalPointToCanvas(Camera, Inst, Net.Vertices[Edge.OriginVertexIndex].Axes, View3D, P0, D0) ||
                !ProjectLocalPointToCanvas(Camera, Inst, Net.Vertices[V1].Axes, View3D, P1, D1)) continue;

            // When in Split mode, only draw the portion of the 3D overlay over the right-half 3D pane.
            if (SheetMode == UvSheetPresentation::SplitSheet &&
                P0.X < View3D.X && P1.X < View3D.X) continue;

            const bool Seam = GeometrySpace::QueryEdgeAttributeEnabled(Edge.AttributeMask, GeometrySpace::EdgeAttributeMask::EnableSeamCut);
            Surface.StrokeLine(
                P0, P1,
                Seam ? ColorRgba{ 255u, 108u, 92u, 245u } : ColorRgba{ 178u, 222u, 244u, 72u },
                Seam ? 1.6f : 0.85f);
            ++OverlayReading.ProjectedEdgeCount;
        }
    }
    Surface.PopClip();

}

bool UvCanvasAdapter::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    if (Directive.Workspace == nullptr || std::string_view(Directive.Workspace->Key) != "UV")
    {
        return false;
    }
    if (OverlayReading.EmptyReading || Slices.empty())
    {
        return false; // Honest gating when active UV layer has 0 compatible instances
    }
    return UvHost.VerifyToolDeckSupport(Directive);
}

void UvCanvasAdapter::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive)) return;
    UvHost.ExecuteToolDeckDirective(Directive);
    if (UvHost.AccessSession().QueryPendingDirective() != UVCommandDirective::None)
    {
        (void)FlushToWorld();
    }
    ++MutationRevision;
}

void UvCanvasAdapter::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    UvHost.SynchronizeToolDeckReading(Deck);
}

} // namespace Frontier::Workspaces::Shared
