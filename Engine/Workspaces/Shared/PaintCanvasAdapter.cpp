/*============================================================================================================================================
                                                     PAINTCANVASADAPTER.CPP
============================================================================================================================================*/

#include "Engine/Workspaces/Shared/PaintCanvasAdapter.h"
#include "Engine/ColourSpace/TransferFunction.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace Frontier::Workspaces::Shared
{

namespace
{

constexpr ColorRgba kPaintAccent { 236u, 118u, 132u, 255u };


[[nodiscard]] ColorRgba EncodeLinearRgbToSrgba8(Mathematics::LinearRGB C) noexcept
{
    return {
        Frontier::ColourSpace::EncodeLinearToSrgbByte(std::clamp(C.R, 0.0f, 1.0f)),
        Frontier::ColourSpace::EncodeLinearToSrgbByte(std::clamp(C.G, 0.0f, 1.0f)),
        Frontier::ColourSpace::EncodeLinearToSrgbByte(std::clamp(C.B, 0.0f, 1.0f)),
        255u,
    };
}

[[nodiscard]] uint8_t ToByte01(float V) noexcept
{
    return static_cast<uint8_t>(std::lround(std::clamp(V, 0.0f, 1.0f) * 255.0f));
}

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

} // namespace

namespace
{
constexpr float kPaintSplitHeaderHeight = 38.0f;
constexpr float kPaintSplitContentInset = 40.0f;

constexpr std::array<SplitPaneToolEntry, 10u> kPaint2DHeaderTools {{
    { "paint",   "brush" },
    { "paint",   "eraser" },
    { "paint",   "soften" },
    { "paint",   "fill" },
    { "retouch", "smudge" },
    { "retouch", "blur" },
    { "project", "mirror" },
    { "layers",  "new-layer" },
    { "layers",  "undo" },
    { "layers",  "redo" },
}};

constexpr std::array<SplitPaneToolEntry, 8u> kPaint3DHeaderTools {{
    { "paint",    "brush" },
    { "paint",    "eraser" },
    { "paint",    "picker" },
    { "channels", "colour" },
    { "channels", "roughness" },
    { "channels", "metallic" },
    { "project",  "stencil" },
    { "project",  "decal" },
}};
} // namespace


void PaintCanvasAdapter::ResetWorldBindings() noexcept
{
    SaveActiveDocumentBack();
    DocumentsBySlotId.clear();
    Slices.clear();
    ActiveSlot        = {};
    ActiveObjectIndex = 0u;
    CachedAlbedoRgba8.clear();
    CachedCoverage.clear();
    CachedSliceResPx = 0u;
    PaintDirty       = false;
    StrokeActive     = false;
    HasLastStrokeUv  = false;
}

void PaintCanvasAdapter::ActivateReading(const World::WorkspaceLayerReading& NextReading)
{
    WorkspaceCanvasAdapter::ActivateReading(NextReading);
    SynchronizeFromWorld();
}

OutlinerSlotToken PaintCanvasAdapter::ResolveTargetSlot(std::size_t& OutObjectIndex) const noexcept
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

void PaintCanvasAdapter::SaveActiveDocumentBack()
{
    if (!ActiveSlot.Valid()) return;
    if (auto It = DocumentsBySlotId.find(ActiveSlot.Identifier); It != DocumentsBySlotId.end())
    {
        It->second.Snapshot    = Session.CaptureDocumentSnapshot();
        It->second.UndoHistory = Session.UndoHistory;
        It->second.RedoHistory = Session.RedoHistory;
    }
}

void PaintCanvasAdapter::SwitchActiveEntity(OutlinerSlotToken Slot, std::size_t ObjectIndex)
{
    if (!Slot.Valid() || Slot == ActiveSlot) return;
    SaveActiveDocumentBack();
    ActiveSlot        = Slot;
    ActiveObjectIndex = ObjectIndex;
    HasLastStrokeUv   = false;
    StrokeActive      = false;
    CachedSliceResPx  = 0u;

    auto [It, Inserted] = DocumentsBySlotId.try_emplace(Slot.Identifier);
    PaintEntityDocument& Doc = It->second;
    std::string EntityTitle = Host.Bundle->Objects[ObjectIndex].Title;
    if (const OutlinerRecordEntry* Rec = FindOutlinerEntry(Host, Slot)) EntityTitle = Rec->Title;

    if (Inserted)
    {
        const MaterialSpace::SurfaceMaterial WorldMat = QueryShowcaseObjectMaterial(*Host.Bundle, ObjectIndex);
        const ColorRgba BaseSrgb = EncodeLinearRgbToSrgba8(WorldMat.Diffuse.BaseColor);
        Doc.Slot     = Slot;
        Doc.Geometry = EnsureGeometryRevisionToken(
            Host, Host.InstanceResolver ? Host.InstanceResolver(Slot) : World::InstanceToken{});
        Doc.Snapshot = TexturePaintSession::ConstructEntityBaseSnapshot(
            BaseSrgb, WorldMat.Specular.Roughness, WorldMat.Specular.Metalness, 256u);
    }
    Session.RestoreDocumentSnapshot(Doc.Snapshot, EntityTitle + " Paint");
    Session.UndoHistory    = Doc.UndoHistory;
    Session.RedoHistory    = Doc.RedoHistory;
    Session.StatusBanner   = "Shared Layer · Live Entity";
    Session.InspectorStatus = EntityTitle;
    Doc.LastPublishedContentRevision = 0ull;
    PaintDirty = true;
}

void PaintCanvasAdapter::SynchronizeFromWorld()
{
    if (Host.Bundle == nullptr || Host.Outliner == nullptr || Host.Layers == nullptr)
    {
        OverlayReading.BoundInstanceCount = 0u;
        OverlayReading.EmptyReading       = true;
        return;
    }
    Slices = CollectActiveLayerGeometry(Host, World::WorkspaceAccessBit::Paint);
    OverlayReading.BoundInstanceCount = static_cast<uint32_t>(Slices.size());
    OverlayReading.EmptyReading       = QueryReadingEmpty();
    if (Slices.empty())
    {
        SaveActiveDocumentBack();
        ActiveSlot = {};
        OverlayReading.StatusLine = "Paint · no active layer entities";
        return;
    }
    std::size_t TargetObjIdx = 0u;
    const OutlinerSlotToken Target = ResolveTargetSlot(TargetObjIdx);
    SwitchActiveEntity(Target, TargetObjIdx);

    if (Session.ContentRevision != DocumentsBySlotId[ActiveSlot.Identifier].LastPublishedContentRevision)
    {
        PaintDirty = true;
    }
    char Detail[160] {};
    std::snprintf(
        Detail, sizeof(Detail), "%s · %zu layers · %u² px · %zu dabs",
        Session.DocumentName.c_str(),
        Session.Layers.size(),
        Session.ResolutionPx,
        (Session.InspectSelectedLayer() != nullptr) ? Session.InspectSelectedLayer()->StrokeDabs.size() : 0u);
    OverlayReading.StatusLine = Detail;
}

bool PaintCanvasAdapter::PublishActivePaintToWorld()
{
    using GeometricRaster::WorldSurfaceTexelEncoding;
    if (Host.Bundle == nullptr || !ActiveSlot.Valid() || ActiveObjectIndex >= Host.Bundle->Objects.size())
    {
        return false;
    }
    const GeometrySpace::PolygonNetwork* Net = ResolveObjectNetwork(Host.Bundle, ActiveObjectIndex);
    if (Net == nullptr || Net->Faces.empty())
    {
        return false;
    }
    const uint32_t Res = std::clamp(Session.ResolutionPx, 64u, 4096u);
    const MaterialSpace::SurfaceMaterial PrevMat = QueryShowcaseObjectMaterial(*Host.Bundle, ActiveObjectIndex);
    const auto& TexTable = Host.Bundle->Scene.SurfaceTextures;
    const uint16_t PrevOrmOrd = PrevMat.Channels.RoughnessChannelOrdinal;

    bool WantCoat = false;
    for (const auto& Layer : Session.Layers)
    {
        if (!Layer.Visible) continue;
        if (Layer.ActiveChannels[static_cast<std::size_t>(PaintSurfaceChannel::Clearcoat)] ||
            Layer.ActiveChannels[static_cast<std::size_t>(PaintSurfaceChannel::CoatRough)])
        {
            WantCoat = true;
        }
    }

    const uint8_t FallbackAlb[4] = { 196u, 200u, 208u, 255u };
    const uint8_t FallbackOrm[4] = { 255u, ToByte01(PrevMat.Specular.Roughness), ToByte01(PrevMat.Specular.Metalness), 255u };
    const auto EvaluateAlbedo = [this](float U, float V, Mathematics::Axis3D P, Mathematics::Axis3D N, uint8_t Out[4])
    {
        const PaintResolvedTexel T = TexturePaintSession::EvaluateLayerStackTexel(
            Session.Layers, U, V, P.X, P.Y, P.Z, N.Z, 0u);
        Out[0] = ToByte01(T.AlbedoR);
        Out[1] = ToByte01(T.AlbedoG);
        Out[2] = ToByte01(T.AlbedoB);
        Out[3] = 255u;
    };
    RasterizeUvSurfaceSlice(*Net, Res, EvaluateAlbedo, FallbackAlb, CachedAlbedoRgba8, 4u);
    CachedSliceResPx = Res;

    std::vector<uint8_t> OrmRgba8 {};
    const auto EvaluateOrm = [this, &TexTable, PrevOrmOrd](float U, float V, Mathematics::Axis3D P, Mathematics::Axis3D N, uint8_t Out[4])
    {
        const PaintResolvedTexel T = TexturePaintSession::EvaluateLayerStackTexel(
            Session.Layers, U, V, P.X, P.Y, P.Z, N.Z, 0u);
        // Preserve baked ambient occlusion in R if Bake already published an ORM slice for this entity.
        const GeometricRaster::ResolvedSurfaceTexel PrevOrm = TexTable.SampleBilinear(PrevOrmOrd, U, V);
        const float Ao = PrevOrm.Valid ? PrevOrm.R : 1.0f;
        Out[0] = ToByte01(Ao);
        Out[1] = ToByte01(T.Roughness);
        Out[2] = ToByte01(T.Metalness);
        Out[3] = 255u;
    };
    RasterizeUvSurfaceSlice(*Net, Res, EvaluateOrm, FallbackOrm, OrmRgba8, 4u);

    std::vector<uint8_t> CoatRgba8 {};
    if (WantCoat)
    {
        const uint8_t FallbackCoat[4] = {
            ToByte01(PrevMat.Clearcoat.CoatWeight), ToByte01(PrevMat.Clearcoat.CoatRoughness), 0u, 255u };
        const auto EvaluateCoat = [this](float U, float V, Mathematics::Axis3D P, Mathematics::Axis3D N, uint8_t Out[4])
        {
            const PaintResolvedTexel T = TexturePaintSession::EvaluateLayerStackTexel(
                Session.Layers, U, V, P.X, P.Y, P.Z, N.Z, 0u);
            Out[0] = ToByte01(T.Clearcoat);
            Out[1] = ToByte01(T.CoatRoughness);
            Out[2] = 0u;
            Out[3] = 255u;
        };
        RasterizeUvSurfaceSlice(*Net, Res, EvaluateCoat, FallbackCoat, CoatRgba8, 4u);
    }

    const bool OkAlb = PublishEntitySurfaceSlice(Host, ActiveSlot, WorldSurfaceTexelEncoding::SrgbColor, Res, Res, CachedAlbedoRgba8);
    const bool OkOrm = PublishEntitySurfaceSlice(Host, ActiveSlot, WorldSurfaceTexelEncoding::LinearOrm, Res, Res, OrmRgba8);
    const bool OkCoat = !WantCoat || PublishEntitySurfaceSlice(Host, ActiveSlot, WorldSurfaceTexelEncoding::CoatParameters, Res, Res, CoatRgba8);
    if (!OkAlb || !OkOrm || !OkCoat)
    {
        return false;
    }

    SaveActiveDocumentBack();
    DocumentsBySlotId[ActiveSlot.Identifier].LastPublishedContentRevision = Session.ContentRevision;
    PaintDirty = false;
    ++LastFlushRevision;
    ++MutationRevision;
    return true;
}

bool PaintCanvasAdapter::FlushToWorld()
{
    if (!ActiveSlot.Valid())
    {
        return false;
    }
    if (!PaintDirty &&
        Session.ContentRevision == DocumentsBySlotId[ActiveSlot.Identifier].LastPublishedContentRevision)
    {
        return false;
    }
    return PublishActivePaintToWorld();
}

bool PaintCanvasAdapter::ApplyUvDabOnActiveEntity(const PaintStrokeDabSpec& Dab, bool PushUndo)
{
    SynchronizeFromWorld();
    if (!ActiveSlot.Valid()) return false;
    PaintLayerEntry* Sel = Session.AccessSelectedLayer();
    if (Sel == nullptr || Sel->Locked || Sel->Category == PaintLayerCategory::Folder)
    {
        Session.AddLayer(PaintLayerCategory::Paint);
        Sel = Session.AccessSelectedLayer();
    }
    if (Sel == nullptr) return false;
    if (PushUndo) Session.PushUndoSnapshot();
    Sel->StrokeDabs.push_back(Dab);
    Session.MarkContentModified();
    PaintDirty = true;
    return PublishActivePaintToWorld();
}

bool PaintCanvasAdapter::ApplyUvDabsOnActiveEntity(
    std::span<const PaintStrokeDabSpec> Dabs, std::string_view LayerName)
{
    SynchronizeFromWorld();
    if (!ActiveSlot.Valid() || Dabs.empty()) return false;
    Session.PushUndoSnapshot();
    if (!LayerName.empty())
    {
        Session.AddLayer(PaintLayerCategory::Paint);
    }
    PaintLayerEntry* Sel = Session.AccessSelectedLayer();
    if (Sel == nullptr || Sel->Locked || Sel->Category == PaintLayerCategory::Folder)
    {
        Session.AddLayer(PaintLayerCategory::Paint);
        Sel = Session.AccessSelectedLayer();
    }
    if (Sel == nullptr) return false;
    if (!LayerName.empty())
    {
        Sel->Name       = std::string(LayerName);
        Sel->PrimerTint = Dabs.front().Tint;
        Sel->ChannelTints[static_cast<std::size_t>(PaintSurfaceChannel::Albedo)] = Dabs.front().Tint;
    }
    Sel->StrokeDabs.insert(Sel->StrokeDabs.end(), Dabs.begin(), Dabs.end());
    Session.MarkContentModified();
    PaintDirty = true;
    return PublishActivePaintToWorld();
}

bool PaintCanvasAdapter::StampRedStripeOnActiveEntity(
    ColorRgba StripeTint,
    uint32_t  LocalBandAxis,
    float     BandCenterNormalized,
    float     BandHalfThicknessNormalized)
{
    SynchronizeFromWorld();
    if (!ActiveSlot.Valid()) return false;
    const GeometrySpace::PolygonNetwork* Net = ResolveObjectNetwork(Host.Bundle, ActiveObjectIndex);
    if (Net == nullptr || Net->Vertices.empty()) return false;

    Mathematics::Axis3D MinP {  1.0e30f,  1.0e30f,  1.0e30f };
    Mathematics::Axis3D MaxP { -1.0e30f, -1.0e30f, -1.0e30f };
    for (const auto& V : Net->Vertices)
    {
        MinP.X = std::min(MinP.X, V.Axes.X); MaxP.X = std::max(MaxP.X, V.Axes.X);
        MinP.Y = std::min(MinP.Y, V.Axes.Y); MaxP.Y = std::max(MaxP.Y, V.Axes.Y);
        MinP.Z = std::min(MinP.Z, V.Axes.Z); MaxP.Z = std::max(MaxP.Z, V.Axes.Z);
    }
    const float MinA[3] = { MinP.X, MinP.Y, MinP.Z };
    const float MaxA[3] = { MaxP.X, MaxP.Y, MaxP.Z };
    const uint32_t Axis = std::min(2u, LocalBandAxis);
    const float Span = std::max(1.0e-3f, MaxA[Axis] - MinA[Axis]);
    const float BandCenter = MinA[Axis] + Span * BandCenterNormalized;
    const float BandHalf   = std::max(0.005f, Span * BandHalfThicknessNormalized);
    const float Diag = Mathematics::EvaluateLength(MaxP - MinP);
    const float DabRadiusUv = std::clamp(0.035f, 0.018f, 0.08f);

    std::vector<PaintStrokeDabSpec> Dabs {};
    // 1) Continuous UV-space stripe across the 2D sheet so every island crossing V=BandCenter is painted.
    for (int Step = 0; Step <= 36; ++Step)
    {
        PaintStrokeDabSpec Dab {};
        Dab.U         = static_cast<float>(Step) / 36.0f;
        Dab.V         = BandCenterNormalized;
        Dab.RadiusUv  = std::max(0.025f, BandHalfThicknessNormalized);
        Dab.Hardness  = 0.88f;
        Dab.Opacity   = 1.0f;
        Dab.Tint      = StripeTint;
        Dab.Roughness = 0.24f;
        Dab.Metalness = 0.0f;
        Dab.TipShape  = BrushTipShape::Round;
        Dabs.push_back(Dab);
    }

    // 2) Splat UV dabs onto every triangle centroid inside the local 3D band (covers charts anywhere in UV space).
    std::vector<uint32_t>            LoopV {};
    std::vector<Mathematics::UVAxes> LoopUv {};
    for (const auto& Poly : Net->Faces)
    {
        if (Poly.CornerCount < 3u || Poly.BoundaryLoopEdgeIndex >= Net->Edges.size()) continue;
        LoopV.clear();
        LoopUv.clear();
        uint32_t CurEdge = Poly.BoundaryLoopEdgeIndex;
        for (uint16_t K = 0u; K < Poly.CornerCount && CurEdge < Net->Edges.size(); ++K)
        {
            LoopV.push_back(Net->Edges[CurEdge].OriginVertexIndex);
            LoopUv.push_back(Net->Edges[CurEdge].ParameterUV);
            CurEdge = Net->Edges[CurEdge].NextEdgeIndex;
        }
        if (LoopV.size() < 3u) continue;
        Mathematics::Axis3D Centroid {};
        Mathematics::UVAxes UvCentroid {};
        for (std::size_t K = 0u; K < LoopV.size(); ++K)
        {
            Centroid   = Centroid + Net->Vertices[LoopV[K]].Axes;
            UvCentroid.U += LoopUv[K].U;
            UvCentroid.V += LoopUv[K].V;
        }
        const float InvN = 1.0f / static_cast<float>(LoopV.size());
        Centroid     = Centroid * InvN;
        UvCentroid.U = (UvCentroid.U * InvN);
        UvCentroid.V = (UvCentroid.V * InvN);
        UvCentroid.U -= std::floor(UvCentroid.U);
        UvCentroid.V -= std::floor(UvCentroid.V);
        const float Ca[3] = { Centroid.X, Centroid.Y, Centroid.Z };
        if (std::fabs(Ca[Axis] - BandCenter) > BandHalf) continue;

        // Verify the face's UV fan doesn't straddle a wrap seam (centroid inside the island).
        float MinU = 1.0f, MaxU = 0.0f, MinV = 1.0f, MaxV = 0.0f;
        for (const auto& Uv : LoopUv)
        {
            const float U = Uv.U - std::floor(Uv.U);
            const float V = Uv.V - std::floor(Uv.V);
            MinU = std::min(MinU, U); MaxU = std::max(MaxU, U);
            MinV = std::min(MinV, V); MaxV = std::max(MaxV, V);
        }
        if (MaxU - MinU > 0.5f || MaxV - MinV > 0.5f) continue;

        PaintStrokeDabSpec Dab {};
        Dab.U         = UvCentroid.U;
        Dab.V         = UvCentroid.V;
        Dab.RadiusUv  = DabRadiusUv + Diag * 0.002f;
        Dab.Hardness  = 0.90f;
        Dab.Opacity   = 1.0f;
        Dab.Tint      = StripeTint;
        Dab.Roughness = 0.24f;
        Dab.Metalness = 0.0f;
        Dab.TipShape  = BrushTipShape::Round;
        Dabs.push_back(Dab);
    }
    (void)Diag;
    return ApplyUvDabsOnActiveEntity(Dabs, "Red Racing Stripe");
}

bool PaintCanvasAdapter::SampleInkFromCanvas(Point2D LogicalCursor, Rectangle2D LogicalCanvas)
{
    if (Host.Bundle == nullptr) return false;
    if (SheetMode != PaintSheetPresentation::Hidden3DOnly && LastSheetInner.Contains(LogicalCursor))
    {
        const float U = (LogicalCursor.X - LastSheetInner.X) / std::max(1.0f, LastSheetInner.Width);
        const float V = (LogicalCursor.Y - LastSheetInner.Y) / std::max(1.0f, LastSheetInner.Height);
        return ApplyStrokeAtUv(U, V, 0.0f, 0.0f, false, true);
    }
    const Rectangle2D View3D = QueryWorldViewportRegion(LogicalCanvas);
    if (!View3D.Contains(LogicalCursor) || View3D.Width < 8.0f) return false;
    const SurfaceRayHitReading Hit = RaycastActiveLayerGeometry(
        Host, World::WorkspaceAccessBit::Paint, Host.Bundle->EditorCamera,
        (LogicalCursor.X - View3D.X) / View3D.Width,
        (LogicalCursor.Y - View3D.Y) / View3D.Height);
    if (!Hit.Hit) return false;
    if (Hit.Slot != ActiveSlot && !SelectEntityInActiveLayer(Hit.Slot)) return false;
    return ApplyStrokeAtUv(static_cast<float>(Hit.Uv.U), static_cast<float>(Hit.Uv.V), 0.0f, 0.0f, false, true);
}

PaintCanvasAdapter::~PaintCanvasAdapter() noexcept
{
    SheetTexture.DestroyPixels();
    SheetTexture.SetStatus(ImTextureStatus_Destroyed);
}

bool PaintCanvasAdapter::SelectEntityInActiveLayer(OutlinerSlotToken Slot)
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

Rectangle2D PaintCanvasAdapter::QueryWorldViewportRegion(Rectangle2D LogicalCanvas) const noexcept
{
    if (SheetMode == PaintSheetPresentation::SplitSheet)
    {
        return Rectangle2D{
            LogicalCanvas.X + LogicalCanvas.Width * 0.5f + 3.0f,
            LogicalCanvas.Y + kPaintSplitContentInset,
            LogicalCanvas.Width * 0.5f - 3.0f,
            std::max(0.0f, LogicalCanvas.Height - kPaintSplitContentInset),
        };
    }
    if (SheetMode == PaintSheetPresentation::FullSheet)
    {
        return {};
    }
    return LogicalCanvas;
}

bool PaintCanvasAdapter::ApplyStrokeAtUv(float U, float V, float Du, float Dv, bool InitialPress, bool AltHeld)
{
    if (!ActiveSlot.Valid()) return false;
    const float WrappedU = U - std::floor(U);
    const float WrappedV = V - std::floor(V);

    if (AltHeld || Session.ActiveTool == PaintToolCategory::Sample)
    {
        const PaintResolvedTexel T = TexturePaintSession::EvaluateLayerStackTexel(
            Session.Layers, WrappedU, WrappedV, 0.0f, 0.0f, 0.45f, 0.7f, 0u);
        Session.Brush.InkColor = ColorRgba{ ToByte01(T.AlbedoR), ToByte01(T.AlbedoG), ToByte01(T.AlbedoB), 255u };
        return true;
    }
    if (InitialPress)
    {
        Session.PushUndoSnapshot();
        StrokeActive    = true;
        HasLastStrokeUv = false;
    }
    PaintLayerEntry* Sel = Session.AccessSelectedLayer();
    if (Sel == nullptr || Sel->Locked || Sel->Category == PaintLayerCategory::Folder)
    {
        Session.AddLayer(PaintLayerCategory::Paint);
        Sel = Session.AccessSelectedLayer();
    }
    if (Sel == nullptr || Sel->Locked) return false;

    float RadiusUv = std::clamp(static_cast<float>(Session.Brush.PixelRadius) / 512.0f, 0.012f, 0.25f);
    if (Session.ActiveTool == PaintToolCategory::Eraser)
    {
        RadiusUv = std::clamp(static_cast<float>(Session.Brush.EraserRadius) / 512.0f, 0.012f, 0.25f);
    }

    if (InitialPress && Session.ActiveTool == PaintToolCategory::Fill)
    {
        Sel->PrimerTint = Session.Brush.InkColor;
        Sel->ChannelTints[static_cast<std::size_t>(PaintSurfaceChannel::Albedo)] = Session.Brush.InkColor;
        Session.MarkContentModified();
        PaintDirty = true;
        HasLastStrokeUv = false;
        StrokeActive    = false;
        return PublishActivePaintToWorld();
    }
    if (InitialPress && (Session.ActiveTool == PaintToolCategory::Stamp || Session.ActiveTool == PaintToolCategory::Text))
    {
        PaintStampPlacement St {};
        St.Id          = Session.NextStampId++;
        St.Name        = (Session.ActiveTool == PaintToolCategory::Text) ? "FRONTIER" : Session.Brush.ActiveStampName;
        St.U           = WrappedU;
        St.V           = WrappedV;
        St.Scale       = std::clamp(static_cast<float>(Session.Brush.StampSizePx) / 256.0f, 0.08f, 0.8f);
        St.TintColor   = (Session.ActiveTool == PaintToolCategory::Text) ? Session.Brush.InkColor : Session.Brush.StampTint;
        St.Opacity     = Session.Brush.Opacity;
        Sel->Stamps.push_back(St);
        Session.MarkContentModified();
        PaintDirty    = true;
        StrokeActive  = false;
        return PublishActivePaintToWorld();
    }

    const auto MakeDab = [&](float Uu, float Vv)
    {
        PaintStrokeDabSpec Dab {};
        Dab.U          = Uu;
        Dab.V          = Vv;
        Dab.RadiusUv   = RadiusUv;
        Dab.Hardness   = Session.Brush.Hardness;
        Dab.Opacity    = Session.Brush.Opacity;
        Dab.Tint       = Session.Brush.InkColor;
        Dab.Roughness  = Session.Brush.Roughness;
        Dab.Metalness  = Session.Brush.Metalness;
        Dab.HeightGain = Session.Brush.HeightRelief;
        Dab.EraserMode = (Session.ActiveTool == PaintToolCategory::Eraser);
        Dab.TipShape   = Session.Brush.TipShape;
        Dab.StrokeDirU = Du;
        Dab.StrokeDirV = Dv;
        if      (Session.ActiveTool == PaintToolCategory::Smudge)  Dab.Kernel = PaintRetouchKernel::Smudge;
        else if (Session.ActiveTool == PaintToolCategory::Blur)    Dab.Kernel = PaintRetouchKernel::Blur;
        else if (Session.ActiveTool == PaintToolCategory::Sharpen) Dab.Kernel = PaintRetouchKernel::Sharpen;
        else if (Session.ActiveTool == PaintToolCategory::Clone)   Dab.Kernel = PaintRetouchKernel::Clone;
        return Dab;
    };

    if (!HasLastStrokeUv)
    {
        Sel->StrokeDabs.push_back(MakeDab(WrappedU, WrappedV));
    }
    else
    {
        float DeltaU = WrappedU - LastStrokeU;
        float DeltaV = WrappedV - LastStrokeV;
        if (DeltaU >  0.5f) DeltaU -= 1.0f;
        if (DeltaU < -0.5f) DeltaU += 1.0f;
        if (DeltaV >  0.5f) DeltaV -= 1.0f;
        if (DeltaV < -0.5f) DeltaV += 1.0f;
        const float Dist  = std::sqrt(DeltaU * DeltaU + DeltaV * DeltaV);
        const float StepL = std::max(0.004f, RadiusUv * std::clamp(Session.Brush.Spacing, 0.05f, 1.0f));
        const int   Steps = std::clamp(static_cast<int>(std::ceil(Dist / StepL)), 1, 64);
        for (int S = 1; S <= Steps; ++S)
        {
            const float T = static_cast<float>(S) / static_cast<float>(Steps);
            float Su = LastStrokeU + DeltaU * T;
            float Sv = LastStrokeV + DeltaV * T;
            Su -= std::floor(Su);
            Sv -= std::floor(Sv);
            Sel->StrokeDabs.push_back(MakeDab(Su, Sv));
        }
    }
    LastStrokeU     = WrappedU;
    LastStrokeV     = WrappedV;
    HasLastStrokeUv = true;
    Session.MarkContentModified();
    PaintDirty = true;
    return true;
}

bool PaintCanvasAdapter::HandleCanvasPointer(const CanvasPointerSample& Sample)
{
    if (Host.Bundle == nullptr) return false;
    if (Sample.PrimaryReleased)
    {
        if (StrokeActive)
        {
            StrokeActive    = false;
            HasLastStrokeUv = false;
            return PublishActivePaintToWorld();
        }
        return false;
    }
    if (!Sample.PrimaryPressed && !(Sample.PrimaryDown && StrokeActive))
    {
        return false;
    }
    const Point2D P = Sample.LogicalCursor;
    if (Sample.PrimaryPressed)
    {
        if (LastViewTabRect.Contains(P))  { SheetMode = PaintSheetPresentation::Hidden3DOnly; return true; }
        if (LastSplitTabRect.Contains(P)) { SheetMode = PaintSheetPresentation::SplitSheet;   return true; }
        if (LastSheetTabRect.Contains(P)) { SheetMode = PaintSheetPresentation::FullSheet;    return true; }
    }
    if (SheetMode == PaintSheetPresentation::SplitSheet)
    {
        if (HandleSplitPaneHeaderPointer(Sample, *this, LeftHeaderLayout, "Paint") ||
            HandleSplitPaneHeaderPointer(Sample, *this, RightHeaderLayout, "Paint"))
        {
            return true;
        }
    }
    else if (SheetMode == PaintSheetPresentation::FullSheet &&
             HandleSplitPaneHeaderPointer(Sample, *this, FullHeaderLayout, "Paint"))
    {
        return true;
    }
    if (OverlayReading.EmptyReading) return false;

    // 2D UV sheet painting
    if (SheetMode != PaintSheetPresentation::Hidden3DOnly && LastSheetInner.Contains(P))
    {
        const float U = (P.X - LastSheetInner.X) / std::max(1.0f, LastSheetInner.Width);
        const float V = (P.Y - LastSheetInner.Y) / std::max(1.0f, LastSheetInner.Height);
        const bool Applied = ApplyStrokeAtUv(U, V, 0.0f, 0.0f, Sample.PrimaryPressed, Sample.AltHeld);
        if (Applied && !StrokeActive) (void)PublishActivePaintToWorld();
        return Applied;
    }

    // 3D shared viewport ray-pick restricted to the active Paint layer
    const Rectangle2D View3D = QueryWorldViewportRegion(Sample.LogicalCanvas);
    if (!View3D.Contains(P) || View3D.Width < 8.0f) return false;
    const float NormU = (P.X - View3D.X) / View3D.Width;
    const float NormV = (P.Y - View3D.Y) / View3D.Height;
    const SurfaceRayHitReading Hit = RaycastActiveLayerGeometry(
        Host, World::WorkspaceAccessBit::Paint, Host.Bundle->EditorCamera, NormU, NormV);
    if (!Hit.Hit) return false;
    if (Hit.Slot != ActiveSlot)
    {
        if (!SelectEntityInActiveLayer(Hit.Slot)) return false;
    }
    const float Du = static_cast<float>(Hit.Uv.U - LastStrokeU);
    const float Dv = static_cast<float>(Hit.Uv.V - LastStrokeV);
    return ApplyStrokeAtUv(
        static_cast<float>(Hit.Uv.U), static_cast<float>(Hit.Uv.V),
        HasLastStrokeUv ? Du : 0.0f, HasLastStrokeUv ? Dv : 0.0f,
        Sample.PrimaryPressed, Sample.AltHeld);
}

void PaintCanvasAdapter::PresentPaintSheet2D(PixelSpace& Surface, Rectangle2D SheetBounds)
{
    Surface.FillRectangle(SheetBounds, ColorRgba{ 16u, 19u, 25u, 255u }, 6.0f);
    Surface.StrokeRectangle(SheetBounds, ColorRgba{ 58u, 66u, 82u, 220u }, 6.0f, 1.0f);
    const float Pad  = 12.0f;
    const float Top  = SheetBounds.Y + 10.0f;
    const float Side = std::max(16.0f, std::min(SheetBounds.Width - Pad * 2.0f, SheetBounds.Bottom() - Top - Pad - 40.0f));
    const Rectangle2D Inner {
        SheetBounds.X + (SheetBounds.Width - Side) * 0.5f, Top, Side, Side };
    LastSheetInner = Inner;

    if (CachedAlbedoRgba8.empty() || CachedSliceResPx < 2u)
    {
        (void)FlushToWorld();
    }
    const uint32_t Res = CachedSliceResPx;
    if (Res >= 2u && CachedAlbedoRgba8.size() >= static_cast<std::size_t>(Res) * Res * 4u)
    {
        const bool NeedsCreate = (SheetTexture.Pixels == nullptr || SheetTexture.Width != static_cast<int>(Res) ||
                                  SheetTexture.Height != static_cast<int>(Res));
        if (NeedsCreate)
        {
            SheetTexture.DestroyPixels();
            SheetTexture.SetStatus(ImTextureStatus_Destroyed);
            SheetTexture.Create(ImTextureFormat_RGBA32, static_cast<int>(Res), static_cast<int>(Res));
        }
        if (SheetTexture.Pixels != nullptr)
        {
            std::memcpy(SheetTexture.GetPixels(), CachedAlbedoRgba8.data(), static_cast<std::size_t>(Res) * Res * 4u);
            if (!NeedsCreate) SheetTexture.SetStatus(ImTextureStatus_WantUpdates);
            Surface.FillTexturedRectangle(Inner, &SheetTexture, { 0.0f, 0.0f }, { 1.0f, 1.0f }, 0.0f);
        }
    }
    Surface.StrokeRectangle(Inner, kPaintAccent.WithAlpha(180u), 0.0f, 1.0f);

    // Draw the entity's actual UV chart edges over the composited paint slice.
    Surface.PushClip(Inner);
    if (const GeometrySpace::PolygonNetwork* Net = ResolveObjectNetwork(Host.Bundle, ActiveObjectIndex); Net != nullptr)
    {
        uint32_t DrawnEdges = 0u;
        const ColorRgba WireInk { 240u, 246u, 255u, 120u };
        for (const auto& Face : Net->Faces)
        {
            if (Face.CornerCount < 3u || Face.BoundaryLoopEdgeIndex >= Net->Edges.size()) continue;
            uint32_t Cur = Face.BoundaryLoopEdgeIndex;
            for (uint16_t K = 0u; K < Face.CornerCount && Cur < Net->Edges.size(); ++K)
            {
                const auto& E = Net->Edges[Cur];
                if (E.NextEdgeIndex >= Net->Edges.size()) break;
                const auto UvA = E.ParameterUV;
                const auto UvB = Net->Edges[E.NextEdgeIndex].ParameterUV;
                Cur = E.NextEdgeIndex;
                const float Au = UvA.U - std::floor(UvA.U), Av = UvA.V - std::floor(UvA.V);
                const float Bu = UvB.U - std::floor(UvB.U), Bv = UvB.V - std::floor(UvB.V);
                if (std::fabs(Au - Bu) > 0.5f || std::fabs(Av - Bv) > 0.5f) continue;
                const Point2D A { Inner.X + Au * Inner.Width, Inner.Y + Av * Inner.Height };
                const Point2D B { Inner.X + Bu * Inner.Width, Inner.Y + Bv * Inner.Height };
                Surface.StrokeLine(A, B, WireInk, 1.0f);
                if (++DrawnEdges >= 12000u) break;
            }
            if (DrawnEdges >= 12000u) break;
        }
        OverlayReading.ProjectedEdgeCount = DrawnEdges;
    }
    Surface.PopClip();
}

void PaintCanvasAdapter::PresentOverlay(
    PixelSpace&                                    Surface,
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    Rectangle2D                                    LogicalCanvas)
{
    (void)Camera;
    if (Host.Bundle == nullptr || Host.Outliner == nullptr) return;
    SynchronizeFromWorld();
    if (OverlayReading.EmptyReading)
    {
        PresentEmptyLayerHint(Surface, LogicalCanvas, ConstructEmptyLayerHint(), kPaintAccent);
        OverlayReading.SheetVisible = false;
        return;
    }

    const Point2D MouseLogical = (ImGui::GetCurrentContext() != nullptr)
        ? Surface.QueryMousePosition() : Point2D{ -1.0e9f, -1.0e9f };
    const float HalfW = LogicalCanvas.Width * 0.5f;

    auto PresentViewTabs = [&](float RightEdge, float TabY, bool Include3D)
    {
        const float W3 = Include3D ? 34.0f : 0.0f;
        const float WS = 40.0f, WF = 32.0f;
        LastSheetTabRect = { RightEdge - WF, TabY, WF, 24.0f };
        LastSplitTabRect = { LastSheetTabRect.X - 4.0f - WS, TabY, WS, 24.0f };
        LastViewTabRect  = Include3D
            ? Rectangle2D{ LastSplitTabRect.X - 4.0f - W3, TabY, W3, 24.0f }
            : Rectangle2D{};
        auto DrawTab = [&](Rectangle2D R, const char* Label, bool Active)
        {
            if (R.Width <= 0.0f) return;
            Surface.FillRectangle(R, Active ? ColorRgba{ 86u, 36u, 48u, 245u } : ColorRgba{ 24u, 28u, 35u, 235u }, 7.0f);
            Surface.StrokeRectangle(R, Active ? kPaintAccent : ColorRgba{ 70u, 80u, 96u, 140u }, 7.0f, 1.0f);
            ConstructCenteredCanvasText(Surface, R,
                Active ? FontWeightClass::SemiBold : FontWeightClass::Medium, 9.5f,
                Active ? ColorRgba{ 255u, 240u, 244u, 255u } : ColorRgba{ 172u, 182u, 198u, 255u }, Label);
        };
        DrawTab(LastViewTabRect,  "3D",    SheetMode == PaintSheetPresentation::Hidden3DOnly);
        DrawTab(LastSplitTabRect, "Split", SheetMode == PaintSheetPresentation::SplitSheet);
        DrawTab(LastSheetTabRect, "2D",    SheetMode == PaintSheetPresentation::FullSheet);
    };

    OverlayReading.SheetVisible = (SheetMode != PaintSheetPresentation::Hidden3DOnly);
    LastSheetInner   = {};
    LeftHeaderLayout  = {};
    RightHeaderLayout = {};
    FullHeaderLayout  = {};

    if (SheetMode == PaintSheetPresentation::Hidden3DOnly)
    {
        PresentViewTabs(LogicalCanvas.Right() - 10.0f, LogicalCanvas.Y + 8.0f, false);
    }
    else if (SheetMode == PaintSheetPresentation::SplitSheet)
    {
        const Rectangle2D LeftHdr  { LogicalCanvas.X + 1.0f, LogicalCanvas.Y, HalfW - 4.0f, kPaintSplitHeaderHeight };
        const Rectangle2D RightHdr { LogicalCanvas.X + HalfW + 3.0f, LogicalCanvas.Y, HalfW - 3.0f, kPaintSplitHeaderHeight };
        constexpr float ViewTabsW = 34.0f + 40.0f + 32.0f + 8.0f + 8.0f;
        PresentSplitPaneHeader(Surface, Host, *this, LeftHdr,
            SplitPaneHeaderSpec{ "Paint", "Paint Canvas (2D)", "Brush", kPaintAccent, kPaint2DHeaderTools, 6.0f },
            MouseLogical, LeftHeaderLayout);
        PresentSplitPaneHeader(Surface, Host, *this, RightHdr,
            SplitPaneHeaderSpec{ "Paint", "3D Viewport", "Box", kPaintAccent, kPaint3DHeaderTools, ViewTabsW },
            MouseLogical, RightHeaderLayout);
        PresentViewTabs(RightHdr.Right() - 6.0f, RightHdr.Y + 7.0f, true);

        const Rectangle2D Divider { LogicalCanvas.X + HalfW - 2.0f, LogicalCanvas.Y, 4.0f, LogicalCanvas.Height };
        Surface.FillRectangle(Divider, ColorRgba{ 12u, 14u, 18u, 255u }, 0.0f);
        Surface.StrokeLine(
            { LogicalCanvas.X + HalfW, LogicalCanvas.Y }, { LogicalCanvas.X + HalfW, LogicalCanvas.Bottom() },
            ColorRgba{ 255u, 255u, 255u, 22u }, 1.0f);

        PresentPaintSheet2D(Surface, Rectangle2D{
            LogicalCanvas.X + 1.0f, LogicalCanvas.Y + kPaintSplitContentInset,
            HalfW - 4.0f, LogicalCanvas.Height - kPaintSplitContentInset - 1.0f });
    }
    else // FullSheet
    {
        const Rectangle2D FullHdr { LogicalCanvas.X + 1.0f, LogicalCanvas.Y, LogicalCanvas.Width - 2.0f, kPaintSplitHeaderHeight };
        constexpr float ViewTabsW = 34.0f + 40.0f + 32.0f + 8.0f + 8.0f;
        PresentSplitPaneHeader(Surface, Host, *this, FullHdr,
            SplitPaneHeaderSpec{ "Paint", "Paint Canvas (2D)", "Brush", kPaintAccent, kPaint2DHeaderTools, ViewTabsW },
            MouseLogical, FullHeaderLayout);
        PresentViewTabs(FullHdr.Right() - 6.0f, FullHdr.Y + 7.0f, true);
        PresentPaintSheet2D(Surface, Rectangle2D{
            LogicalCanvas.X + 1.0f, LogicalCanvas.Y + kPaintSplitContentInset,
            LogicalCanvas.Width - 2.0f, LogicalCanvas.Height - kPaintSplitContentInset - 1.0f });
    }

}

bool PaintCanvasAdapter::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    if (Directive.Workspace == nullptr || Directive.Group == nullptr || Directive.Tool == nullptr ||
        std::string_view(Directive.Workspace->Key) != "Paint")
    {
        return false;
    }
    if (OverlayReading.EmptyReading) return false;
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;
    if (G == "tip" && T == "brush-studio") return false; // Brush Studio lives in the docked Paint Inspector
    const auto* Sel = Session.InspectSelectedLayer();
    if (G == "retouch" || T == "line" || T == "stencil" || T == "move" || T == "curve" || T == "mirror")
    {
        return Sel != nullptr && !Sel->Locked && Sel->Category == PaintLayerCategory::Paint;
    }
    if (T == "delete")      return Session.Layers.size() > 1u && Sel != nullptr && !Sel->Locked;
    if (T == "undo")        return Session.QueryUndoAvailable();
    if (T == "redo")        return Session.QueryRedoAvailable();
    if (T == "invert-mask") return Sel != nullptr && !Sel->Locked && Sel->Mask.Attached;
    if (T == "merge-down")  return Sel != nullptr && !Sel->Locked && Session.FindLayerVectorIndex(Session.SelectedLayerId) > 0;
    if (G == "layers" && T != "new-layer" && T != "fill-layer" && T != "material-layer" && T != "group")
    {
        return (T == "undo" || T == "redo") ? true : (Sel != nullptr && !Sel->Locked);
    }
    return (G == "paint" || G == "tip" || G == "channels" || G == "project" || G == "masks" || G == "layers");
}

void PaintCanvasAdapter::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive)) return;
    SynchronizeFromWorld();
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;
    bool StructuralEdit = false;

    if (G == "paint")
    {
        if      (T == "brush")  Session.SelectTool(PaintToolCategory::Brush);
        else if (T == "eraser") Session.SelectTool(PaintToolCategory::Eraser);
        else if (T == "soften") Session.SelectTool(PaintToolCategory::Smudge);
        else if (T == "fill")   Session.SelectTool(PaintToolCategory::Fill);
        else if (T == "picker") Session.SelectTool(PaintToolCategory::Sample);
    }
    else if (G == "retouch")
    {
        if      (T == "smudge")  Session.SelectTool(PaintToolCategory::Smudge);
        else if (T == "clone")   Session.SelectTool(PaintToolCategory::Clone);
        else if (T == "blur")    Session.SelectTool(PaintToolCategory::Blur);
        else if (T == "sharpen") Session.SelectTool(PaintToolCategory::Sharpen);
    }
    else if (G == "tip")
    {
        if      (T == "round")    Session.AssignBrushTipShape(BrushTipShape::Round);
        else if (T == "chisel")   Session.AssignBrushTipShape(BrushTipShape::Chisel);
        else if (T == "chalk")    Session.AssignBrushTipShape(BrushTipShape::Chalk);
        else if (T == "splatter") Session.AssignBrushTipShape(BrushTipShape::Splatter);
        else if (T == "sponge")   Session.AssignBrushTipShape(BrushTipShape::Sponge);
    }
    else if (G == "channels")
    {
        if      (T == "colour")    Session.AssignPaintChannel(PaintSurfaceChannel::Albedo,    Directive.ToggleOn);
        else if (T == "roughness") Session.AssignPaintChannel(PaintSurfaceChannel::Roughness, Directive.ToggleOn);
        else if (T == "metallic")  Session.AssignPaintChannel(PaintSurfaceChannel::Metalness, Directive.ToggleOn);
        else if (T == "height")    Session.AssignPaintChannel(PaintSurfaceChannel::Height,    Directive.ToggleOn);
        StructuralEdit = true;
    }
    else if (G == "project")
    {
        if      (T == "mirror")   Session.Brush.MirrorAcrossU = Directive.ToggleOn;
        else if (T == "stencil")  Session.SelectTool(PaintToolCategory::Stencil);
        else if (T == "decal")    Session.SelectTool(PaintToolCategory::Stamp);
        else if (T == "line")     Session.SelectTool(PaintToolCategory::Line);
        else if (T == "gradient") { Session.AddLayer(PaintLayerCategory::Gradient); Session.SelectTool(PaintToolCategory::Gradient3D); StructuralEdit = true; }
        else if (T == "curve")    Session.SelectTool(PaintToolCategory::Curve3D);
        else if (T == "text")     Session.SelectTool(PaintToolCategory::Text);
        else if (T == "move")     Session.SelectTool(PaintToolCategory::Move);
    }
    else if (G == "masks")
    {
        if      (T == "curvature-mask")  Session.ApplySmartMaskToSelectedLayer(PaintMaskGenerator::EdgeWear);
        else if (T == "occlusion-mask")  Session.ApplySmartMaskToSelectedLayer(PaintMaskGenerator::CreviceDirt);
        else if (T == "top-dust")        Session.ApplySmartMaskToSelectedLayer(PaintMaskGenerator::TopDust);
        else if (T == "edge-wear" || T == "dirt") Session.AddLayer(PaintLayerCategory::WearGen);
        else if (T == "toggle-mask")     Session.ToggleOrCreateMaskOnSelectedLayer();
        else if (T == "invert-mask")
        {
            if (auto* Sel = Session.AccessSelectedLayer(); Sel != nullptr && Sel->Mask.Attached)
            {
                Session.PushUndoSnapshot();
                Sel->Mask.Invert = !Sel->Mask.Invert;
            }
        }
        StructuralEdit = true;
    }
    else if (G == "layers")
    {
        if      (T == "new-layer")      Session.AddLayer(PaintLayerCategory::Paint);
        else if (T == "fill-layer")     Session.AddLayer(PaintLayerCategory::Fill);
        else if (T == "material-layer") Session.AddLayer(PaintLayerCategory::Material);
        else if (T == "group")          Session.AddLayer(PaintLayerCategory::Folder);
        else if (T == "merge-down")     (void)Session.MergeDownSelectedLayer();
        else if (T == "duplicate")      Session.DuplicateSelectedLayer();
        else if (T == "delete")         Session.DeleteSelectedLayer();
        else if (T == "undo")           (void)Session.ApplyUndo();
        else if (T == "redo")           (void)Session.ApplyRedo();
        StructuralEdit = true;
    }
    if (G == "paint" || G == "retouch" || G == "tip" || (G == "project" && T != "mirror"))
    {
        Session.LineAnchorActive = false;
    }
    if (StructuralEdit)
    {
        Session.MarkContentModified();
        PaintDirty = true;
        (void)PublishActivePaintToWorld();
    }
}

void PaintCanvasAdapter::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "Paint") return;
    std::pair<std::string_view, std::string_view> ActiveTool { "paint", "brush" };
    switch (Session.ActiveTool)
    {
        case PaintToolCategory::Eraser:     ActiveTool = { "paint", "eraser" }; break;
        case PaintToolCategory::Smudge:     ActiveTool = { "retouch", "smudge" }; break;
        case PaintToolCategory::Blur:       ActiveTool = { "retouch", "blur" }; break;
        case PaintToolCategory::Sharpen:    ActiveTool = { "retouch", "sharpen" }; break;
        case PaintToolCategory::Clone:      ActiveTool = { "retouch", "clone" }; break;
        case PaintToolCategory::Fill:       ActiveTool = { "paint", "fill" }; break;
        case PaintToolCategory::Sample:     ActiveTool = { "paint", "picker" }; break;
        case PaintToolCategory::Stencil:    ActiveTool = { "project", "stencil" }; break;
        case PaintToolCategory::Stamp:      ActiveTool = { "project", "decal" }; break;
        case PaintToolCategory::Line:       ActiveTool = { "project", "line" }; break;
        case PaintToolCategory::Gradient3D: ActiveTool = { "project", "gradient" }; break;
        case PaintToolCategory::Curve3D:    ActiveTool = { "project", "curve" }; break;
        case PaintToolCategory::Text:       ActiveTool = { "project", "text" }; break;
        case PaintToolCategory::Move:       ActiveTool = { "project", "move" }; break;
        default: break;
    }
    Deck.SelectActiveTool(ActiveTool.first, ActiveTool.second);
    Deck.AssignToolToggle("project", "mirror", Session.Brush.MirrorAcrossU);
    const std::array<bool, TexturePaintSession::ChannelCount>& Ch = Session.Brush.PaintChannels;
    Deck.AssignToolToggle("channels", "colour",    Ch[static_cast<std::size_t>(PaintSurfaceChannel::Albedo)]);
    Deck.AssignToolToggle("channels", "roughness", Ch[static_cast<std::size_t>(PaintSurfaceChannel::Roughness)]);
    Deck.AssignToolToggle("channels", "metallic",  Ch[static_cast<std::size_t>(PaintSurfaceChannel::Metalness)]);
    Deck.AssignToolToggle("channels", "height",    Ch[static_cast<std::size_t>(PaintSurfaceChannel::Height)]);
}

} // namespace Frontier::Workspaces::Shared
