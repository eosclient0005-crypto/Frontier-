/*============================================================================================================================================
                                                    FRACTURECANVASADAPTER.CPP
============================================================================================================================================*/

#include "Engine/Workspaces/Shared/FractureCanvasAdapter.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/GeometrySpace/Fracture/ConvexPartitioning.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace Frontier::Workspaces::Shared
{

namespace
{

using GeometrySpace::Fracture::ConvexPartitioning;
using GeometrySpace::Fracture::ConvexPolyhedron;

constexpr ColorRgba kFractureAccent { 255u, 138u, 61u, 255u };

[[nodiscard]] ColorRgba HeatRampColor(float T01) noexcept
{
    const float T = std::clamp(T01, 0.0f, 1.0f);
    // Cool cyan (far from impact) -> amber -> hot coral red (impact epicentre)
    const float R = std::clamp(70.0f + T * 370.0f, 0.0f, 255.0f);
    const float G = std::clamp(190.0f - std::fabs(T - 0.45f) * 260.0f + 70.0f, 0.0f, 255.0f);
    const float B = std::clamp(235.0f - T * 300.0f, 0.0f, 255.0f);
    return { static_cast<uint8_t>(R), static_cast<uint8_t>(G), static_cast<uint8_t>(B), 235u };
}

[[nodiscard]] bool ProjectWorldPoint(
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    Mathematics::Axis3D                            WorldPoint,
    Rectangle2D                                    LogicalCanvas,
    Point2D&                                       OutLogical,
    float&                                         OutDepth) noexcept
{
    const GeometricRaster::RigidClusterInstance Identity {};
    return ProjectLocalPointToCanvas(Camera, Identity, WorldPoint, LogicalCanvas, OutLogical, OutDepth);
}

} // namespace

void FractureCanvasAdapter::ResetWorldBindings() noexcept
{
    Session.Playing   = false;
    Slices.clear();
    SourceBindings.clear();
    LastCommit      = {};
    BoundSignature  = 0ull;
    AimImpactArmed  = false;
    LastDiagnostic.clear();
}

void FractureCanvasAdapter::ActivateReading(const World::WorkspaceLayerReading& NextReading)
{
    WorkspaceCanvasAdapter::ActivateReading(NextReading);
    BoundSignature = 0ull; // Layer membership / active-layer set may have changed
    SynchronizeFromWorld();
}

World::WorkspaceLayerToken FractureCanvasAdapter::QueryPrimaryActiveLayer() const noexcept
{
    return Reading.OrderedActiveLayers.empty() ? World::WorkspaceLayerToken{} : Reading.OrderedActiveLayers.front();
}

uint64_t FractureCanvasAdapter::ComputeSourcesSignature() const noexcept
{
    uint64_t H = 14695981039346656037ull;
    auto Mix = [&H](uint64_t V) { H = (H ^ V) * 1099511628211ull; };
    Mix(static_cast<uint64_t>(Slices.size()));
    for (const auto& S : Slices)
    {
        Mix(S.Slot.Identifier);
        Mix((Host.Revisions != nullptr && Host.Revisions->Find(S.Geometry) != nullptr)
            ? Host.Revisions->Find(S.Geometry)->GeometryContentRevision : 0ull);
        if (Host.Bundle != nullptr && S.ClusterInstanceIndex < Host.Bundle->Scene.ClusterInstances.size())
        {
            const auto& Inst = Host.Bundle->Scene.ClusterInstances[S.ClusterInstanceIndex];
            const float Vals[9] = {
                Inst.WorldTranslation.X, Inst.WorldTranslation.Y, Inst.WorldTranslation.Z,
                Inst.RotationXDegrees, Inst.RotationYDegrees, Inst.RotationZDegrees,
                Inst.UniformScale * Inst.NonUniformScale.X,
                Inst.UniformScale * Inst.NonUniformScale.Y,
                Inst.UniformScale * Inst.NonUniformScale.Z };
            for (float F : Vals)
            {
                uint32_t Bits = 0u;
                std::memcpy(&Bits, &F, sizeof(uint32_t));
                Mix(Bits);
            }
        }
    }
    return H;
}

void FractureCanvasAdapter::SynchronizeFromWorld()
{
    if (Host.Bundle == nullptr || Host.Outliner == nullptr || Host.Layers == nullptr)
    {
        OverlayReading.BoundInstanceCount = 0u;
        OverlayReading.EmptyReading       = true;
        return;
    }
    Slices = CollectActiveLayerGeometry(Host, World::WorkspaceAccessBit::Fracture);
    OverlayReading.BoundInstanceCount = static_cast<uint32_t>(Slices.size());
    OverlayReading.EmptyReading       = QueryReadingEmpty();
    if (Slices.empty())
    {
        SourceBindings.clear();
        BoundSignature = 0ull;
        OverlayReading.StatusLine = "Fracture · no active layer entities";
        return;
    }
    if (ComputeSourcesSignature() != BoundSignature)
    {
        std::string Diag {};
        (void)BindActiveLayerSources(false, &Diag);
    }
    char Detail[192] {};
    std::snprintf(
        Detail, sizeof(Detail), "%zu solids · %u cells · %.3f m³ · %s",
        SourceBindings.size(),
        static_cast<uint32_t>(Session.PartitionResult.Fragments.size()),
        Session.QueryExactVolumeM3(),
        LastDiagnostic.empty() ? "Ready" : LastDiagnostic.c_str());
    OverlayReading.StatusLine = Detail;
}

bool FractureCanvasAdapter::BindActiveLayerSources(bool ForceRepartition, std::string* OutDiagnostic)
{
    using GeometricRaster::ResolveShowcaseGeometryAsset;
    Slices = CollectActiveLayerGeometry(Host, World::WorkspaceAccessBit::Fracture);
    OverlayReading.BoundInstanceCount = static_cast<uint32_t>(Slices.size());
    OverlayReading.EmptyReading       = QueryReadingEmpty();
    if (Slices.empty())
    {
        LastDiagnostic = "No entities on active Fracture layer";
        if (OutDiagnostic) *OutDiagnostic = LastDiagnostic;
        return false;
    }
    if (!ForceRepartition && ComputeSourcesSignature() == BoundSignature && !SourceBindings.empty())
    {
        return true;
    }

    const GeometricRaster::RigidClusterInstance Identity {};
    std::vector<ConvexPolyhedron> WorldParts {};
    std::vector<FractureSourceBinding> NextBindings {};
    std::string FirstRejection {};
    Mathematics::Axis3D LayerMin {  1.0e30f,  1.0e30f,  1.0e30f };
    Mathematics::Axis3D LayerMax { -1.0e30f, -1.0e30f, -1.0e30f };

    for (const auto& S : Slices)
    {
        if (Host.Bundle == nullptr || S.ClusterInstanceIndex >= Host.Bundle->Scene.ClusterInstances.size()) continue;
        const auto& Inst = Host.Bundle->Scene.ClusterInstances[S.ClusterInstanceIndex];
        const auto* Geom = ResolveShowcaseGeometryAsset(*Host.Bundle, Inst);
        if (Geom == nullptr || Geom->Network.Faces.size() < 4u) continue;

        // Convex hull in world space per entity; open/zero-volume shells report an honest diagnostic.
        const GeometrySpace::PolygonNetwork WorldNet = TransformNetworkBetweenInstances(Geom->Network, Inst, Identity);
        ConvexPolyhedron Hull = ConvexPartitioning::ConvertPolygonNetworkToPolyhedron(WorldNet);
        ConvexPartitioning::OrientFacesOutward(Hull);
        const auto Metrics = ConvexPartitioning::ComputePolyhedronMetrics(Hull);
        if (Hull.Vertices.size() < 4u || !std::isfinite(Metrics.VolumeM3) || Metrics.VolumeM3 <= 1.0e-9)
        {
            if (FirstRejection.empty()) FirstRejection = "Skipped open/degenerate shell";
            continue;
        }
        FractureSourceBinding Bind {};
        Bind.Slot          = S.Slot;
        Bind.ObjectIndex   = S.ObjectIndex;
        Bind.Title         = Host.Bundle->Objects[S.ObjectIndex].Title;
        if (const OutlinerRecordEntry* Rec = FindOutlinerEntry(Host, S.Slot)) Bind.Title = Rec->Title;
        Bind.Material      = QueryShowcaseObjectMaterial(*Host.Bundle, S.ObjectIndex);
        Bind.WorldMin      = Metrics.BoundsMin;
        Bind.WorldMax      = Metrics.BoundsMax;
        Bind.WorldCentroid = Metrics.Centroid;
        LayerMin.X = std::min(LayerMin.X, Metrics.BoundsMin.X); LayerMax.X = std::max(LayerMax.X, Metrics.BoundsMax.X);
        LayerMin.Y = std::min(LayerMin.Y, Metrics.BoundsMin.Y); LayerMax.Y = std::max(LayerMax.Y, Metrics.BoundsMax.Y);
        LayerMin.Z = std::min(LayerMin.Z, Metrics.BoundsMin.Z); LayerMax.Z = std::max(LayerMax.Z, Metrics.BoundsMax.Z);
        NextBindings.push_back(std::move(Bind));
        WorldParts.push_back(std::move(Hull));
    }

    if (WorldParts.empty())
    {
        LastDiagnostic = FirstRejection.empty() ? "No closed solids to fracture" : FirstRejection;
        SourceBindings.clear();
        BoundSignature = ComputeSourcesSignature();
        if (OutDiagnostic) *OutDiagnostic = LastDiagnostic;
        return false;
    }

    std::string Label = "Active Fracture Layer";
    if (const auto* Layer = Host.Layers->FindLayer(QueryPrimaryActiveLayer())) Label = Layer->Title;
    Label += " (" + std::to_string(WorldParts.size()) + (WorldParts.size() == 1u ? " solid)" : " solids)");

    Session.FragmentCeiling = std::clamp(Session.FragmentCeiling, 4u, 64u);
    const float Span = Mathematics::EvaluateLength(LayerMax - LayerMin);
    Session.MinFragmentSpanM = std::clamp(static_cast<double>(Span) * 0.04, 0.005, 0.25);
    if (!Session.AttachSceneConvexParts(WorldParts, Label, OutDiagnostic))
    {
        LastDiagnostic = OutDiagnostic ? *OutDiagnostic : "Fracture attach failed";
        BoundSignature = ComputeSourcesSignature();
        return false;
    }
    SourceBindings = std::move(NextBindings);
    // Calibrate impact energy so the requested cell ceiling isn't starved by StoredEnergyJPerM3 heuristics.
    AssignCellBudget(Session.FragmentCeiling);
    BoundSignature = ComputeSourcesSignature();
    LastDiagnostic = FirstRejection;
    return true;
}

void FractureCanvasAdapter::AssignCellBudget(uint32_t Ceiling) noexcept
{
    Session.FragmentCeiling = std::clamp(Ceiling, 4u, 96u);
    const double ExactV = std::max(1.0e-6, Session.QueryExactVolumeM3());
    const auto& Mat = Session.ActiveMaterialSpec();
    const double UnitCell = 0.0075 * std::pow(ExactV, 2.0 / 3.0);
    const double NeededBudget = static_cast<double>(Session.FragmentCeiling) * UnitCell * 2.0 *
                                std::max(1.0, static_cast<double>(Mat.FractureToughnessGc));
    const double StoredTerm = static_cast<double>(Mat.StoredEnergyJPerM3) * ExactV;
    Session.ImpactEnergyJ = std::max(500.0, NeededBudget / 0.02 - StoredTerm);
}

void FractureCanvasAdapter::RunPartition()
{
    if (!BindActiveLayerSources(false, nullptr)) return;
    AssignCellBudget(Session.FragmentCeiling);
    Session.RebuildFracturePartition();
    ++MutationRevision;
}

bool FractureCanvasAdapter::StrikeAtWorldPoint(Mathematics::Axis3D WorldPoint, Mathematics::Axis3D WorldNormal)
{
    if (!BindActiveLayerSources(false, nullptr)) return false;
    Session.ImpactPointLocal  = WorldPoint - Session.SourceWorldCentroidM;
    Session.ImpactNormalLocal = Mathematics::NormalizeAxis(WorldNormal, { 0.0f, 0.0f, 1.0f });
    AssignCellBudget(Session.FragmentCeiling);
    Session.RebuildFracturePartition();
    ++MutationRevision;
    return true;
}

void FractureCanvasAdapter::TickSimulation(double DeltaSeconds)
{
    if (Session.Playing)
    {
        Session.Tick(DeltaSeconds);
    }
}

const FractureSourceBinding* FractureCanvasAdapter::MatchSourceForWorldPoint(Mathematics::Axis3D WorldPoint) const noexcept
{
    for (const auto& B : SourceBindings)
    {
        if (WorldPoint.X >= B.WorldMin.X - 1.0e-3f && WorldPoint.X <= B.WorldMax.X + 1.0e-3f &&
            WorldPoint.Y >= B.WorldMin.Y - 1.0e-3f && WorldPoint.Y <= B.WorldMax.Y + 1.0e-3f &&
            WorldPoint.Z >= B.WorldMin.Z - 1.0e-3f && WorldPoint.Z <= B.WorldMax.Z + 1.0e-3f)
        {
            return &B;
        }
    }
    float BestDistSq = 1.0e30f;
    const FractureSourceBinding* Best = nullptr;
    for (const auto& B : SourceBindings)
    {
        const auto D = WorldPoint - B.WorldCentroid;
        const float DistSq = Mathematics::EvaluateLengthSquared(D);
        if (DistSq < BestDistSq) { BestDistSq = DistSq; Best = &B; }
    }
    return Best;
}

FractureCommitSummary FractureCanvasAdapter::CommitFragmentsToNestedLayer(
    bool HideOriginalSources, bool ExplodeCommittedCells)
{
    FractureCommitSummary Summary {};
    if (Host.Layers == nullptr || Host.Outliner == nullptr || Host.Bundle == nullptr)
    {
        Summary.Diagnostic = "World layer host unavailable";
        return Summary;
    }
    if (!BindActiveLayerSources(false, &Summary.Diagnostic)) return Summary;
    const auto& Fragments = Session.PartitionResult.Fragments;
    if (Fragments.empty())
    {
        Summary.Diagnostic = "Run partition before committing fragments";
        return Summary;
    }

    const World::WorkspaceLayerToken ParentLayer = QueryPrimaryActiveLayer();
    World::WorkspaceLayerToken ChildLayer {};
    for (const auto& Row : Host.Layers->BuildVisibleLayerRows())
    {
        if (const auto* L = Host.Layers->FindLayer(Row.Token);
            L != nullptr && L->EnclosingLayer == ParentLayer && L->Title == "Fractured")
        {
            ChildLayer = Row.Token;
            break;
        }
    }
    if (!ChildLayer.QueryValid())
    {
        const uint32_t Mask =
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Scene) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Fracture) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Uv) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Paint) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Material) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Bake);
        ChildLayer = Host.Layers->ConstructLayer(
            "Fractured", Mask, ParentLayer, { 255u, 138u, 61u, 255u });
    }
    if (!ChildLayer.QueryValid())
    {
        Summary.Diagnostic = "Could not construct nested Fractured layer";
        return Summary;
    }
    if (Host.LayersChangedSink) Host.LayersChangedSink();
    OutlinerSlotToken FolderSlot = Host.LayerSlotResolver ? Host.LayerSlotResolver(ChildLayer) : OutlinerSlotToken{};
    Summary.FracturedLayer      = ChildLayer;
    Summary.FracturedFolderSlot = FolderSlot;

    GeometrySpace::FaceShadingAssignment InteriorShading {};
    InteriorShading.AlbedoLinearRGB     = { 0.56f, 0.41f, 0.33f };
    InteriorShading.MatCapTintLinearRGB = { 0.94f, 0.80f, 0.70f };
    InteriorShading.Metallic            = 0.04f;
    InteriorShading.Roughness           = 0.84f;
    InteriorShading.MatCapSlot          = 2u;

    const float CommitExplode = ExplodeCommittedCells ? 0.18f : 0.0f;
    Summary.SpawnedFragments.reserve(Fragments.size());
    for (const auto& Piece : Fragments)
    {
        const FractureSourceBinding* Src = MatchSourceForWorldPoint(Session.SourceWorldCentroidM + Piece.Centroid);
        GeometrySpace::FaceShadingAssignment ExteriorShading {};
        if (Src != nullptr)
        {
            ExteriorShading.AlbedoLinearRGB = { Src->Material.Diffuse.BaseColor.R, Src->Material.Diffuse.BaseColor.G, Src->Material.Diffuse.BaseColor.B };
            ExteriorShading.Metallic        = Src->Material.Specular.Metalness;
            ExteriorShading.Roughness       = Src->Material.Specular.Roughness;
        }
        GeometrySpace::PolygonNetwork FragNet =
            ConvexPartitioning::ConvertPolyhedronToPolygonNetwork(Piece.Polyhedron, ExteriorShading, InteriorShading);
        if (FragNet.Vertices.empty() || FragNet.Faces.empty()) continue;
        for (auto& V : FragNet.Vertices)
        {
            V.Axes = V.Axes - Piece.Centroid;
        }
        FragNet.RecomputeNormals();
        const Mathematics::Axis3D WorldPos =
            Session.SourceWorldCentroidM + Piece.Centroid * (1.0f + CommitExplode);
        const std::string FragTitle = Session.SourceGeometryLabel + " · " + Piece.Token;
        const OutlinerSlotToken Spawned = ConstructShowcaseNetworkInOutliner(
            *Host.Outliner, *Host.Bundle, FragTitle, std::move(FragNet), WorldPos, FolderSlot,
            HeatRampColor(Piece.Proximity));
        if (!Spawned.Valid()) continue;
        const std::size_t ObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Host.Bundle, Spawned);
        if (ObjIdx < Host.Bundle->Objects.size() && Src != nullptr)
        {
            (void)AssignShowcaseObjectMaterialFast(*Host.Bundle, Host.Outliner, ObjIdx, Src->Material);
        }
        // Register into WorkspaceLayerRegister under the nested Fractured layer so Outliner layer rows own it.
        if (Host.InstanceResolver)
        {
            World::InstanceToken InstTok = Host.InstanceResolver(Spawned);
            if (!InstTok.QueryValid() && Host.LayersChangedSink)
            {
                Host.LayersChangedSink();
                InstTok = Host.InstanceResolver(Spawned);
            }
            if (InstTok.QueryValid())
            {
                if (Host.Layers->FindAssignment(InstTok) == nullptr)
                {
                    (void)Host.Layers->RegisterInstance(InstTok, true, false);
                }
                const World::InstanceToken One[1] = { InstTok };
                (void)Host.Layers->AssignInstancesToLayer(One, ChildLayer);
            }
        }
        Summary.SpawnedFragments.push_back(Spawned);
    }

    if (HideOriginalSources && !Summary.SpawnedFragments.empty())
    {
        for (const auto& Src : SourceBindings)
        {
            if (OutlinerRecordEntry* Rec = Host.Outliner->AccessEntry(Src.Slot))
            {
                Rec->VisibilityEnabled = false;
            }
        }
        bool NeedsRebuild = false;
        (void)GeometricRaster::SynchronizeShowcaseGallerySceneLive(*Host.Outliner, *Host.Bundle, NeedsRebuild);
        GeometricRaster::RebuildShowcaseSceneAcceleration(*Host.Bundle);
        // Do not re-partition hidden originals while still in Fracture workspace: keep preview bound until switch.
        BoundSignature = ComputeSourcesSignature();
    }
    if (Host.LayersChangedSink) Host.LayersChangedSink();
    Summary.Committed = !Summary.SpawnedFragments.empty();
    Summary.Diagnostic = Summary.Committed
        ? ("Committed " + std::to_string(Summary.SpawnedFragments.size()) + " fragments into Fractured")
        : "No fragments spawned";
    LastCommit = Summary;
    if (Summary.Committed)
    {
        NotifySharedWorldMutation(Host, {}, false); // Notifies WorldEditedSink -> GI/acceleration refresh on safe tick
        ++MutationRevision;
    }
    return Summary;
}

bool FractureCanvasAdapter::FlushToWorld()
{
    return false; // Fracture never mutates source geometry until explicit Commit to nested Fractured layer
}

bool FractureCanvasAdapter::HandleCanvasPointer(const CanvasPointerSample& Sample)
{
    if (!Sample.PrimaryPressed || Host.Bundle == nullptr) return false;
    const Point2D P = Sample.LogicalCursor;
    if (LastFractureChipRect.Contains(P)) { RunPartition(); return true; }
    if (LastExplodeChipRect.Contains(P))
    {
        ExplodeFactor = (ExplodeFactor > 0.01f) ? 0.0f : 0.35f;
        return true;
    }
    if (LastCellsChipRect.Contains(P))
    {
        const uint32_t Next = (Session.FragmentCeiling >= 48u) ? 12u : Session.FragmentCeiling * 2u;
        AssignCellBudget(Next);
        RunPartition();
        return true;
    }
    if (LastAimChipRect.Contains(P)) { AimImpactArmed = !AimImpactArmed; return true; }
    if (LastCommitChipRect.Contains(P)) { (void)CommitFragmentsToNestedLayer(true, ExplodeFactor > 0.01f); return true; }
    if (LastPlayChipRect.Contains(P))  { Session.TogglePlayPause(); return true; }

    if (!Sample.LogicalCanvas.Contains(P) || OverlayReading.EmptyReading) return false;
    const SurfaceRayHitReading Hit = RaycastActiveLayerGeometry(
        Host, World::WorkspaceAccessBit::Fracture, Host.Bundle->EditorCamera,
        (P.X - Sample.LogicalCanvas.X) / Sample.LogicalCanvas.Width,
        (P.Y - Sample.LogicalCanvas.Y) / Sample.LogicalCanvas.Height);
    if (!Hit.Hit) return false;
    if (AimImpactArmed || Sample.ShiftHeld)
    {
        return StrikeAtWorldPoint(Hit.WorldPosition, Hit.WorldNormal);
    }
    return false; // Let M7 selection/gizmo handle normal clicks
}

void FractureCanvasAdapter::PresentOverlay(
    PixelSpace&                                    Surface,
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    Rectangle2D                                    LogicalCanvas)
{
    if (Host.Bundle == nullptr || Host.Outliner == nullptr) return;
    SynchronizeFromWorld();
    if (OverlayReading.EmptyReading)
    {
        PresentEmptyLayerHint(Surface, LogicalCanvas, ConstructEmptyLayerHint(), kFractureAccent);
        return;
    }
    PresentCanvasHudPill(Surface, LogicalCanvas, "Fracture · Active Layer", OverlayReading.StatusLine, kFractureAccent);

    // Project real partition cell edges into the shared 3D world viewport (with optional explode & Jolt pose).
    if (ShowCellOutlines && !Session.PartitionResult.Fragments.empty())
    {
        Surface.PushClip(LogicalCanvas);
        uint32_t EdgeCount = 0u;
        const auto& Frags = Session.PartitionResult.Fragments;
        const auto& BodyStates = Session.SimRunner.InspectBodyStates();
        for (std::size_t FIdx = 0u; FIdx < Frags.size(); ++FIdx)
        {
            const auto& Piece = Frags[FIdx];
            const ColorRgba Ink = HeatRampColor(Piece.Proximity);
            const float Rad = std::max(0.05f, static_cast<float>(Piece.RadiusM));
            Mathematics::Axis3D SimCentre = Piece.Centroid;
            SimulationSpace::PhysicsSpace::RigidOrientationQuaternion SimQuat {};
            bool HasSimPose = false;
            if (Session.HasSimulatedData && Session.ElapsedSeconds > 0.0)
            {
                for (const auto& B : BodyStates)
                {
                    if (B.FragmentIndex == static_cast<uint32_t>(FIdx))
                    {
                        SimCentre  = B.PositionMeters;
                        SimQuat    = B.Orientation;
                        HasSimPose = true;
                        break;
                    }
                }
            }
            const Mathematics::Axis3D Center = HasSimPose
                ? (Session.SourceWorldCentroidM + SimCentre)
                : (Session.SourceWorldCentroidM + Piece.Centroid * (1.0f + ExplodeFactor));
            for (const auto& Face : Piece.Polyhedron.Faces)
            {
                if (Face.Indices.size() < 3u) continue;
                Point2D PrevPt {};
                Point2D FirstPt {};
                bool HasPrev = false;
                for (std::size_t K = 0u; K <= Face.Indices.size(); ++K)
                {
                    const uint32_t VIdx = Face.Indices[K % Face.Indices.size()];
                    if (VIdx >= Piece.Polyhedron.Vertices.size()) { HasPrev = false; break; }
                    Mathematics::Axis3D Rel = Piece.Polyhedron.Vertices[VIdx] - Piece.Centroid;
                    if (HasSimPose)
                    {
                        const Mathematics::Axis3D Qv { SimQuat.X, SimQuat.Y, SimQuat.Z };
                        const auto T = Mathematics::EvaluateCross(Qv, Rel) * 2.0f;
                        Rel = Rel + T * SimQuat.W + Mathematics::EvaluateCross(Qv, T);
                    }
                    // Slight cell shrink when exploding reveals crack interiors cleanly.
                    const Mathematics::Axis3D WorldPt = Center + Rel * (ExplodeFactor > 0.01f ? 0.96f : 1.0f);
                    Point2D Pt {};
                    float Depth = 0.0f;
                    const bool OnScreen = ProjectWorldPoint(Camera, WorldPt, LogicalCanvas, Pt, Depth) && Depth > 0.0f;
                    if (K == 0u) FirstPt = Pt;
                    if (OnScreen && HasPrev)
                    {
                        Surface.StrokeLine(PrevPt, Pt, Ink, 1.25f);
                        ++EdgeCount;
                    }
                    PrevPt  = Pt;
                    HasPrev = OnScreen;
                }
                (void)FirstPt;
            }
            // Impact-proximity pip at cell centroid for high-energy cells
            if (Piece.Proximity > 0.45f)
            {
                Point2D C2D {};
                float Depth = 0.0f;
                if (ProjectWorldPoint(Camera, Center, LogicalCanvas, C2D, Depth) && Depth > 0.0f)
                {
                    Surface.FillCircle(C2D, std::clamp(Rad * 6.0f, 2.0f, 5.0f), Ink.WithAlpha(220u));
                }
            }
        }
        OverlayReading.ProjectedEdgeCount = EdgeCount;

        // Impact reticle
        Point2D Reticle {};
        float RDepth = 0.0f;
        if (ProjectWorldPoint(Camera, Session.SourceWorldCentroidM + Session.ImpactPointLocal, LogicalCanvas, Reticle, RDepth) && RDepth > 0.0f)
        {
            Surface.StrokeCircle(Reticle, AimImpactArmed ? 12.0f : 8.0f, kFractureAccent, 1.6f);
            Surface.StrokeLine({ Reticle.X - 15.0f, Reticle.Y }, { Reticle.X - 5.0f, Reticle.Y }, kFractureAccent, 1.4f);
            Surface.StrokeLine({ Reticle.X + 5.0f, Reticle.Y }, { Reticle.X + 15.0f, Reticle.Y }, kFractureAccent, 1.4f);
            Surface.StrokeLine({ Reticle.X, Reticle.Y - 15.0f }, { Reticle.X, Reticle.Y - 5.0f }, kFractureAccent, 1.4f);
            Surface.StrokeLine({ Reticle.X, Reticle.Y + 5.0f }, { Reticle.X, Reticle.Y + 15.0f }, kFractureAccent, 1.4f);
            OverlayReading.HandleCount = 1u;
        }
        Surface.PopClip();
    }

    // Energy heat legend (top-right)
    {
        const Rectangle2D Legend { LogicalCanvas.Right() - 156.0f, LogicalCanvas.Y + 46.0f, 142.0f, 40.0f };
        Surface.FillRectangle(Legend, ColorRgba{ 18u, 22u, 28u, 225u }, 6.0f);
        Surface.StrokeRectangle(Legend, ColorRgba{ 80u, 88u, 104u, 150u }, 6.0f, 1.0f);
        WorkspaceAppearance::ConstructWeightedText(
            Surface, FontWeightClass::SemiBold, { Legend.X + 8.0f, Legend.Y + 4.0f }, 9.5f,
            ColorRgba{ 230u, 234u, 242u, 255u }, "Impact Proximity · " + std::to_string(static_cast<uint32_t>(Session.ImpactEnergyJ)) + " J");
        for (uint32_t I = 0u; I < 24u; ++I)
        {
            const float T = static_cast<float>(I) / 23.0f;
            Surface.FillRectangle(
                Rectangle2D{ Legend.X + 8.0f + static_cast<float>(I) * 5.2f, Legend.Y + 21.0f, 5.4f, 8.0f },
                HeatRampColor(T));
        }
        WorkspaceAppearance::ConstructWeightedText(
            Surface, FontWeightClass::Medium, { Legend.X + 8.0f, Legend.Y + 30.0f }, 8.0f,
            ColorRgba{ 172u, 182u, 198u, 255u }, "Far                                                Strike");
    }

    // Bottom action chips
    const float ChipY = LogicalCanvas.Bottom() - 36.0f;
    LastFractureChipRect = { LogicalCanvas.X + 12.0f, ChipY, 78.0f, 24.0f };
    LastExplodeChipRect  = { LastFractureChipRect.Right() + 6.0f, ChipY, 86.0f, 24.0f };
    LastCellsChipRect    = { LastExplodeChipRect.Right() + 6.0f, ChipY, 72.0f, 24.0f };
    LastAimChipRect      = { LastCellsChipRect.Right() + 6.0f, ChipY, 92.0f, 24.0f };
    LastPlayChipRect     = { LastAimChipRect.Right() + 6.0f, ChipY, 62.0f, 24.0f };
    LastCommitChipRect   = { LastPlayChipRect.Right() + 6.0f, ChipY, 148.0f, 24.0f };
    auto DrawChip = [&](Rectangle2D R, const char* Label, bool Active)
    {
        Surface.FillRectangle(R, Active ? ColorRgba{ 102u, 52u, 22u, 242u } : ColorRgba{ 22u, 26u, 33u, 232u }, 12.0f);
        Surface.StrokeRectangle(R, Active ? kFractureAccent : ColorRgba{ 70u, 80u, 96u, 160u }, 12.0f, 1.0f);
        ConstructCenteredCanvasText(Surface, R, FontWeightClass::SemiBold, 10.5f,
            Active ? ColorRgba{ 255u, 240u, 226u, 255u } : ColorRgba{ 196u, 206u, 222u, 255u }, Label);
    };
    DrawChip(LastFractureChipRect, "Fracture", false);
    DrawChip(LastExplodeChipRect,  ExplodeFactor > 0.01f ? "Explode 35%" : "Assembled", ExplodeFactor > 0.01f);
    const std::string CellsLabel = std::to_string(Session.FragmentCeiling) + " cells";
    DrawChip(LastCellsChipRect,    CellsLabel.c_str(), false);
    DrawChip(LastAimChipRect,      AimImpactArmed ? "Aiming..." : "Aim Impact", AimImpactArmed);
    DrawChip(LastPlayChipRect,     Session.Playing ? "Pause" : "Sim", Session.Playing);
    DrawChip(LastCommitChipRect,   "Commit -> Fractured", true);
}

bool FractureCanvasAdapter::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    if (Directive.Workspace == nullptr || Directive.Group == nullptr || Directive.Tool == nullptr ||
        std::string_view(Directive.Workspace->Key) != "Fracture")
    {
        return false;
    }
    if (OverlayReading.EmptyReading || SourceBindings.empty()) return false;
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;
    if (G == "partition" && T == "simulate") return !Session.PartitionResult.Fragments.empty();
    return (G == "select" || G == "partition" || G == "inspect" || G == "navigate");
}

void FractureCanvasAdapter::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive)) return;
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;
    if (G == "select")
    {
        AimImpactArmed = (T == "aim-impact");
        return;
    }
    if (G == "partition")
    {
        if      (T == "baked" || T == "realtime") { Session.MethodMode = (T == "baked") ? Fracture::FractureMethodMode::Baked : Fracture::FractureMethodMode::Realtime; }
        else if (T == "run-partition")            { RunPartition(); }
        else if (T == "simulate")                 { Session.TogglePlayPause(); }
        return;
    }
    if (G == "inspect")
    {
        if      (T == "explode")     { ExplodeFactor = Directive.ToggleOn ? 0.35f : 0.0f; }
        else if (T == "seams")       { ShowCellOutlines = true; }
        else if (T == "wireframe")   { ShowCellOutlines = Directive.ToggleOn || ExplodeFactor > 0.01f || AimImpactArmed; }
        else if (T == "wavefronts")  { ShowWavefronts = Directive.ToggleOn; }
        // collision-shapes & ground-grid belong to world gizmo/grid overlays; acknowledge honestly without noop crash
        return;
    }
    if (G == "navigate")
    {
        // Camera framing is owned by EditorLifecycle's shared M7 navigation (fit/top/front/right).
        return;
    }
}

void FractureCanvasAdapter::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "Fracture") return;
    Deck.AssignToolToggle("inspect", "explode",     ExplodeFactor > 0.01f);
    Deck.AssignToolToggle("inspect", "wireframe",   ShowCellOutlines);
    Deck.AssignToolToggle("inspect", "wavefronts",  ShowWavefronts);
    Deck.SelectActiveTool("select", AimImpactArmed ? "aim-impact" : "select");
    Deck.SelectActiveTool("partition", (Session.MethodMode == Fracture::FractureMethodMode::Baked) ? "baked" : "realtime");
}

} // namespace Frontier::Workspaces::Shared
