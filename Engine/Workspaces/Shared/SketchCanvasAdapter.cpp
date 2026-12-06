/*============================================================================================================================================
                                                     SKETCHCANVASADAPTER.CPP
============================================================================================================================================*/

#include "Engine/Workspaces/Shared/SketchCanvasAdapter.h"
#include "Engine/Workspaces/Shared/SharedLayerSurfaceOps.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"
#include "Engine/GeometrySpace/Parametric/Boolean/GeneralFuse.h"
#include "Engine/GeometrySpace/Parametric/Construction/BodyTransform.h"
#include "Engine/GeometrySpace/Parametric/Construction/PrimitiveConstruction.h"
#include "Engine/GeometrySpace/Parametric/Containment/FaceDomain.h"
#include "Engine/GeometrySpace/Parametric/Geometry/SurfaceGeometry.h"
#include "Engine/GeometrySpace/Parametric/Local/FaceOperations.h"
#include "Engine/GeometrySpace/Parametric/Tessellation/BodyTessellation.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace Frontier::Workspaces::Shared
{
namespace
{
namespace Parametric = GeometrySpace::Parametric;
using Parametric::Vector2;
using Parametric::Vector3;

[[nodiscard]] Vector3 ToParametricVector(Mathematics::Axis3D P) noexcept
{
    return { static_cast<double>(P.X), static_cast<double>(P.Y), static_cast<double>(P.Z) };
}

[[nodiscard]] uint64_t HashPolygonPositions(const GeometrySpace::PolygonNetwork& Net) noexcept
{
    uint64_t H = 1469598103934665603ull;
    auto MixByte = [&](uint8_t B) noexcept
    {
        H ^= static_cast<uint64_t>(B);
        H *= 1099511628211ull;
    };
    auto MixU32 = [&](uint32_t V) noexcept
    {
        for (uint32_t B = 0u; B < 4u; ++B) MixByte(static_cast<uint8_t>((V >> (B * 8u)) & 0xFFu));
    };
    MixU32(static_cast<uint32_t>(Net.Vertices.size()));
    MixU32(static_cast<uint32_t>(Net.Faces.size()));
    for (const GeometrySpace::Vertex& V : Net.Vertices)
    {
        MixU32(static_cast<uint32_t>(std::lround(static_cast<double>(V.Axes.X) * 100000.0)));
        MixU32(static_cast<uint32_t>(std::lround(static_cast<double>(V.Axes.Y) * 100000.0)));
        MixU32(static_cast<uint32_t>(std::lround(static_cast<double>(V.Axes.Z) * 100000.0)));
    }
    for (const GeometrySpace::DirectedEdge& E : Net.Edges)
    {
        MixU32(E.OriginVertexIndex);
    }
    return H;
}

// Converts watertight CDT B-rep tessellation into a PolygonNetwork with per-face-span normalized chart UVs & exact normals.
[[nodiscard]] GeometrySpace::PolygonNetwork ConvertTessellationToNetwork(
    const Parametric::TessellationOutcome& Tess,
    std::string_view                       Title)
{
    GeometrySpace::PolygonNetwork Net {};
    Net.NetworkTitle = std::string(Title);
    Net.ReserveStorage(
        static_cast<uint32_t>(Tess.Complex.Positions.size()),
        static_cast<uint32_t>(Tess.Complex.Triangles.size() * 3u),
        static_cast<uint32_t>(Tess.Complex.Triangles.size()));

    for (const Vector3& P : Tess.Complex.Positions)
    {
        (void)Net.AppendVertex({ static_cast<float>(P.X), static_cast<float>(P.Y), static_cast<float>(P.Z) });
    }

    std::vector<Parametric::ParameterWindow> Windows(Tess.Complex.Faces.size());
    for (std::size_t Fi = 0u; Fi < Tess.Complex.Faces.size(); ++Fi)
    {
        const Parametric::PolygonNetFace& Span = Tess.Complex.Faces[Fi];
        Vector2 Low {  1.0e30,  1.0e30 };
        Vector2 High{ -1.0e30, -1.0e30 };
        for (int Ti = 0; Ti < Span.TriangleCount; ++Ti)
        {
            const auto& Charts = Tess.Complex.TriangleCharts[static_cast<std::size_t>(Span.FirstTriangle + Ti)];
            for (const Vector2& C : Charts)
            {
                Low.X  = std::min(Low.X,  C.X); Low.Y  = std::min(Low.Y,  C.Y);
                High.X = std::max(High.X, C.X); High.Y = std::max(High.Y, C.Y);
            }
        }
        Windows[Fi] = { Low, High };
    }

    GeometrySpace::FaceShadingAssignment DefaultShade {};
    for (std::size_t TriIdx = 0u; TriIdx < Tess.Complex.Triangles.size(); ++TriIdx)
    {
        const std::array<int, 3>& Tri = Tess.Complex.Triangles[TriIdx];
        if (Tri[0] < 0 || Tri[1] < 0 || Tri[2] < 0)
        {
            continue;
        }
        const std::array<uint32_t, 3u> Loop = {
            static_cast<uint32_t>(Tri[0]), static_cast<uint32_t>(Tri[1]), static_cast<uint32_t>(Tri[2])
        };
        const int SpanIdx = Tess.Complex.TriangleFaces[TriIdx];
        const auto& Win = Windows[static_cast<std::size_t>(SpanIdx)];
        const double SpanU = std::max(Win.High.X - Win.Low.X, 1.0e-6);
        const double SpanV = std::max(Win.High.Y - Win.Low.Y, 1.0e-6);
        const auto& Charts = Tess.Complex.TriangleCharts[TriIdx];
        std::array<Mathematics::UVAxes, 3u> Uvs {};
        for (std::size_t C = 0u; C < 3u; ++C)
        {
            Uvs[C] = {
                static_cast<float>((Charts[C].X - Win.Low.X) / SpanU),
                static_cast<float>((Charts[C].Y - Win.Low.Y) / SpanV)
            };
        }
        (void)Net.AppendFace(Loop, Uvs, DefaultShade, 0u, 0u);
    }
    return Net;
}
} // namespace

void SketchCanvasAdapter::ActivateReading(const World::WorkspaceLayerReading& NextReading)
{
    WorkspaceCanvasAdapter::ActivateReading(NextReading);
    HandleDragging = false;
    SynchronizeFromWorld();
}

void SketchCanvasAdapter::SynchronizeFromWorld()
{
    if (Host.Bundle == nullptr || Host.Outliner == nullptr)
    {
        return;
    }
    // Bind B-rep links lazily for every visible active-layer primitive so all are immediately editable.
    for (const GeometricRaster::ShowcaseWorldAssetEntry& Obj : Host.Bundle->Objects)
    {
        if (!Obj.SlotToken.Valid() || !Host.Outliner->QueryWorkspaceRenderVisibility(Obj.SlotToken))
        {
            continue;
        }
        if (LinksBySlotId.find(Obj.SlotToken.Identifier) == LinksBySlotId.end())
        {
            (void)EnsureBrepLink(Obj.SlotToken);
        }
    }
    OverlayReading.BoundInstanceCount = CountActiveGeometryInstances();
    OverlayReading.EmptyReading       = QueryReadingEmpty();
}

const BRepAuthoringLink* SketchCanvasAdapter::FindBrepLink(OutlinerSlotToken Slot) const noexcept
{
    const auto It = LinksBySlotId.find(Slot.Identifier);
    return (It != LinksBySlotId.end()) ? &It->second : nullptr;
}

uint32_t SketchCanvasAdapter::QueryBoundBrepCount() const noexcept
{
    uint32_t Count = 0u;
    for (const auto& [Id, Link] : LinksBySlotId)
    {
        (void)Id;
        if (Link.BRepBound) ++Count;
    }
    return Count;
}

void SketchCanvasAdapter::ResetWorldBindings() noexcept
{
    LinksBySlotId.clear();
    HandleDragging    = false;
    DraggedSlot       = {};
    LastHandleLogical = {};
}

bool SketchCanvasAdapter::EnsureBrepLink(OutlinerSlotToken Slot)
{
    if (!Slot.Valid() || Host.Bundle == nullptr)
    {
        return false;
    }
    if (const auto It = LinksBySlotId.find(Slot.Identifier); It != LinksBySlotId.end())
    {
        return It->second.BRepBound;
    }
    const std::size_t ObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Host.Bundle, Slot);
    if (ObjIdx >= Host.Bundle->Objects.size())
    {
        return false;
    }
    const GeometricRaster::ShowcaseWorldAssetEntry& Obj = Host.Bundle->Objects[ObjIdx];
    const Mathematics::Scalar3D Dims = (Obj.AuthoredDimensions.X > 0.01f) ? Obj.AuthoredDimensions : Obj.DimensionsMeters;
    const double Hx = std::max(0.05, static_cast<double>(Dims.X) * 0.5);
    const double Hy = std::max(0.05, static_cast<double>(Dims.Y) * 0.5);
    const double Hz = std::max(0.05, static_cast<double>(Dims.Z) * 0.5);

    BRepAuthoringLink Link {};
    Link.Slot = Slot;
    if (Host.InstanceResolver && Host.Revisions != nullptr)
    {
        const World::InstanceToken Inst = Host.InstanceResolver(Slot);
        if (Inst.QueryValid())
        {
            Link.Geometry = Host.Revisions->FindByInstance(Inst);
            if (!Link.Geometry.QueryValid())
            {
                Link.Geometry = Host.Revisions->RegisterGeometry(Inst, 0u, 0ull);
            }
        }
    }

    Parametric::EditOutcome<Parametric::BodyToken> Built {};
    switch (Obj.PrimitiveShape)
    {
        case GeometricRaster::ShowcasePrimitiveShape::Box:
            Built = Parametric::ConstructBlock(Link.Partition, { -Hx, -Hy, -Hz }, { 2.0 * Hx, 2.0 * Hy, 2.0 * Hz });
            break;
        case GeometricRaster::ShowcasePrimitiveShape::Sphere:
            Built = Parametric::ConstructSphere(Link.Partition, Parametric::OrthonormalBasis{}, std::max({ Hx, Hy, Hz }));
            break;
        case GeometricRaster::ShowcasePrimitiveShape::Cylinder:
        {
            const Parametric::OrthonormalBasis Basis { { 0.0, 0.0, -Hz }, { 1.0, 0.0, 0.0 }, { 0.0, 1.0, 0.0 }, { 0.0, 0.0, 1.0 } };
            Built = Parametric::ConstructCylinder(Link.Partition, Basis, 0.5 * (Hx + Hy), 2.0 * Hz);
            break;
        }
        case GeometricRaster::ShowcasePrimitiveShape::Cone:
        {
            const Parametric::OrthonormalBasis Basis { { 0.0, 0.0, -Hz }, { 1.0, 0.0, 0.0 }, { 0.0, 1.0, 0.0 }, { 0.0, 0.0, 1.0 } };
            Built = Parametric::ConstructFrustum(Link.Partition, Basis, 0.5 * (Hx + Hy), 0.015, 2.0 * Hz);
            break;
        }
        case GeometricRaster::ShowcasePrimitiveShape::Torus:
        {
            const double MinorR = std::clamp(Hz, 0.04, std::min(Hx, Hy) * 0.45);
            const double MajorR = std::max(MinorR + 0.03, std::max(Hx, Hy) - MinorR);
            Built = Parametric::ConstructTorus(Link.Partition, Parametric::OrthonormalBasis{}, MajorR, MinorR);
            break;
        }
    }

    if (!Built.SucceededCondition() || !Link.Partition.Bodies.Authenticate(Built.Value))
    {
        LinksBySlotId[Slot.Identifier] = std::move(Link);
        return false;
    }
    Link.Body      = Built.Value;
    Link.BRepBound = true;
    LinksBySlotId[Slot.Identifier] = std::move(Link);
    return true;
}

Parametric::FaceToken SketchCanvasAdapter::FindTopPlanarFace(const BRepAuthoringLink& Link) const noexcept
{
    if (!Link.BRepBound || !Link.Partition.Bodies.Authenticate(Link.Body))
    {
        return {};
    }
    const Parametric::BodyInventory Inv = Link.Partition.CollectInventory(Link.Body);
    Parametric::FaceToken BestFace {};
    double BestTopZ = -1.0e30;
    for (const Parametric::FaceToken Face : Inv.Faces)
    {
        const Parametric::FaceDomain Domain = Parametric::DescribeFaceDomain(Link.Partition, Face);
        if (!std::holds_alternative<Parametric::PlaneSurface>(Domain.Surface))
        {
            continue;
        }
        const Vector2 MidUv { 0.5 * (Domain.Window.Low.X + Domain.Window.High.X), 0.5 * (Domain.Window.Low.Y + Domain.Window.High.Y) };
        const double Sense = (Domain.Sense == Parametric::Orientation::Forward) ? 1.0 : -1.0;
        const Vector3 N = Parametric::EvaluateSurfaceNormal(Domain.Surface, MidUv) * Sense;
        if (N.Z > 0.95 && Domain.BoundsHigh.Z > BestTopZ)
        {
            BestTopZ = Domain.BoundsHigh.Z;
            BestFace = Face;
        }
    }
    return BestFace;
}

OutlinerSlotToken SketchCanvasAdapter::ResolveEditTargetSlot() const noexcept
{
    if (Host.Outliner != nullptr)
    {
        const OutlinerSlotToken Primary = Host.Outliner->QueryPrimarySelection();
        if (Primary.Valid() && Host.Outliner->QueryWorkspaceRenderVisibility(Primary))
        {
            return Primary;
        }
    }
    if (Host.Bundle != nullptr && Host.Outliner != nullptr)
    {
        for (const GeometricRaster::ShowcaseWorldAssetEntry& Obj : Host.Bundle->Objects)
        {
            if (Obj.StableIdentifier != "ground-plane" && Host.Outliner->QueryWorkspaceRenderVisibility(Obj.SlotToken))
            {
                return Obj.SlotToken;
            }
        }
    }
    return {};
}

bool SketchCanvasAdapter::ExtrudeTopFace(OutlinerSlotToken Slot, double DistanceMeters, bool InteractiveSag)
{
    if (std::fabs(DistanceMeters) < 1.0e-5 || !EnsureBrepLink(Slot))
    {
        return false;
    }
    BRepAuthoringLink& Link = LinksBySlotId[Slot.Identifier];
    const Parametric::FaceToken TopFace = FindTopPlanarFace(Link);
    if (!TopFace.PresentCondition())
    {
        return false;
    }
    Parametric::FaceOperationSettings Settings {};
    Settings.Kind     = Parametric::FaceOperationCategory::Extrude;
    Settings.Faces    = { TopFace };
    Settings.Distance = DistanceMeters;
    const Parametric::FaceOperationOutcome Outcome = Parametric::ApplyFaceOperation(Link.Partition, Link.Body, Settings);
    if (!Outcome.Refusal.empty() || !Link.Partition.Bodies.Authenticate(Outcome.Body))
    {
        return false;
    }
    Link.Body = Outcome.Body;
    ++Link.ExtrusionCount;
    Link.LastExtrudeMeters = DistanceMeters;
    return RetessellateThenPublish(Slot, InteractiveSag);
}

bool SketchCanvasAdapter::ExtrudeSketchProfile(
    OutlinerSlotToken   Slot,
    SketchProfileShape  Shape,
    Mathematics::Axis3D LocalBaseCenter,
    Mathematics::Axis2D HalfExtentsXY,
    double              HeightMeters,
    bool                UnionIntoBody)
{
    if (Shape == SketchProfileShape::None || HeightMeters <= 1.0e-4 || !EnsureBrepLink(Slot))
    {
        return false;
    }
    BRepAuthoringLink& Link = LinksBySlotId[Slot.Identifier];
    const Vector3 Base = ToParametricVector(LocalBaseCenter);
    const double Rx = std::max(0.01, static_cast<double>(HalfExtentsXY.X));
    const double Ry = std::max(0.01, static_cast<double>(HalfExtentsXY.Y));

    Parametric::EditOutcome<Parametric::BodyToken> ToolBuilt {};
    if (Shape == SketchProfileShape::Circle)
    {
        const Parametric::OrthonormalBasis Basis { Base, { 1.0, 0.0, 0.0 }, { 0.0, 1.0, 0.0 }, { 0.0, 0.0, 1.0 } };
        ToolBuilt = Parametric::ConstructCylinder(Link.Partition, Basis, 0.5 * (Rx + Ry), HeightMeters);
    }
    else if (Shape == SketchProfileShape::Polygon)
    {
        std::vector<Vector3> Hex {};
        for (int K = 0; K < 6; ++K)
        {
            const double Angle = static_cast<double>(K) * (3.14159265358979323846 / 3.0);
            Hex.push_back({ Base.X + Rx * std::cos(Angle), Base.Y + Ry * std::sin(Angle), Base.Z });
        }
        const auto Prism = Parametric::ConstructPrism(Link.Partition, Hex, { 0.0, 0.0, HeightMeters });
        ToolBuilt.Value   = Prism.Value.Body;
        ToolBuilt.Refusal = Prism.Refusal;
    }
    else
    {
        ToolBuilt = Parametric::ConstructBlock(
            Link.Partition,
            { Base.X - Rx, Base.Y - Ry, Base.Z },
            { 2.0 * Rx, 2.0 * Ry, HeightMeters });
    }
    if (!ToolBuilt.SucceededCondition() || !Link.Partition.Bodies.Authenticate(ToolBuilt.Value))
    {
        return false;
    }

    if (UnionIntoBody)
    {
        // Overlap the base slightly into the carrier so General Fuse resolves a non-degenerate volumetric union.
        const Parametric::BooleanOutcome Fused = Parametric::ComputeBoolean(
            Link.Partition, Link.Body, ToolBuilt.Value, Parametric::BooleanOperation::Union);
        if (!Fused.Refusal.empty() || !Link.Partition.Bodies.Authenticate(Fused.Body))
        {
            return false;
        }
        Link.Body = Fused.Body;
    }
    else
    {
        Link.Body = ToolBuilt.Value;
    }
    ++Link.ExtrusionCount;
    Link.LastExtrudeMeters = HeightMeters;
    return RetessellateThenPublish(Slot, false);
}

OutlinerSlotToken SketchCanvasAdapter::ConstructBrepPrismInActiveLayer(
    std::string_view    Title,
    Mathematics::Axis3D WorldBaseCenter,
    Mathematics::Axis2D HalfExtentsXY,
    double              HeightMeters,
    ColorRgba           PreviewTint)
{
    if (Host.Bundle == nullptr || Host.Outliner == nullptr || Host.Layers == nullptr ||
        HeightMeters <= 1.0e-4 || HalfExtentsXY.X <= 0.005f || HalfExtentsXY.Y <= 0.005f)
    {
        return {};
    }
    const World::WorkspaceLayerToken ActiveLayer =
        Reading.OrderedActiveLayers.empty() ? World::WorkspaceLayerToken{} : Reading.OrderedActiveLayers.front();
    OutlinerSlotToken Folder = Host.LayerSlotResolver ? Host.LayerSlotResolver(ActiveLayer) : OutlinerSlotToken{};

    BRepAuthoringLink Link {};
    const double Rx = static_cast<double>(HalfExtentsXY.X);
    const double Ry = static_cast<double>(HalfExtentsXY.Y);
    auto Built = Parametric::ConstructBlock(Link.Partition, { -Rx, -Ry, 0.0 }, { 2.0 * Rx, 2.0 * Ry, HeightMeters });
    if (!Built.SucceededCondition() || !Link.Partition.Bodies.Authenticate(Built.Value))
    {
        return {};
    }
    Link.Body            = Built.Value;
    Link.BRepBound       = true;
    Link.ExtrusionCount  = 1u;
    Link.LastExtrudeMeters = HeightMeters;

    Parametric::TessellationSettings TessCfg {};
    TessCfg.SagRatio = 1.0e-3;
    const auto Tess = Parametric::TessellateBody(Link.Partition, Link.Body, TessCfg);
    if (!Tess.Refusal.empty() || Tess.Complex.Triangles.empty())
    {
        return {};
    }
    GeometrySpace::PolygonNetwork Net = ConvertTessellationToNetwork(Tess, Title);
    const Mathematics::Axis3D WorldCenter = WorldBaseCenter + Mathematics::Axis3D{ 0.0f, 0.0f, static_cast<float>(HeightMeters * 0.5) };
    const OutlinerSlotToken Slot = ConstructShowcaseNetworkInOutliner(
        *Host.Outliner, *Host.Bundle, Title, std::move(Net), WorldCenter, Folder, PreviewTint);
    if (!Slot.Valid())
    {
        return {};
    }
    Link.Slot = Slot;
    if (Host.LayersChangedSink) Host.LayersChangedSink();
    if (Host.InstanceResolver)
    {
        const World::InstanceToken Inst = Host.InstanceResolver(Slot);
        if (Inst.QueryValid())
        {
            if (Host.Layers->FindAssignment(Inst) == nullptr)
            {
                (void)Host.Layers->RegisterInstance(Inst, true, false);
            }
            if (ActiveLayer.QueryValid())
            {
                const World::InstanceToken One[1] = { Inst };
                (void)Host.Layers->AssignInstancesToLayer(One, ActiveLayer);
            }
            if (Host.Revisions != nullptr)
            {
                Link.Geometry = Host.Revisions->FindByInstance(Inst);
                if (!Link.Geometry.QueryValid())
                {
                    Link.Geometry = Host.Revisions->RegisterGeometry(Inst, 0u, 0ull);
                }
                (void)Host.Revisions->PublishGeometryEdit(Link.Geometry, 0u, 0ull, 1ull);
            }
        }
    }
    LinksBySlotId[Slot.Identifier] = std::move(Link);
    if (Host.Outliner != nullptr) Host.Outliner->SelectSingle(Slot);
    ++MutationRevision;
    if (Host.WorldEditedSink) Host.WorldEditedSink(1ull);
    return Slot;
}

bool SketchCanvasAdapter::RetessellateThenPublish(OutlinerSlotToken Slot, bool InteractiveSag)
{
    const auto It = LinksBySlotId.find(Slot.Identifier);
    if (It == LinksBySlotId.end() || !It->second.BRepBound || Host.Bundle == nullptr)
    {
        return false;
    }
    BRepAuthoringLink& Link = It->second;
    const std::size_t ObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Host.Bundle, Slot);
    if (ObjIdx >= Host.Bundle->Objects.size())
    {
        return false;
    }

    Parametric::TessellationSettings TessCfg {};
    TessCfg.SagRatio = InteractiveSag ? 4.0e-3 : 1.0e-3;
    const Parametric::TessellationOutcome Tess = Parametric::TessellateBody(Link.Partition, Link.Body, TessCfg);
    if (!Tess.Refusal.empty() || Tess.Complex.Triangles.empty())
    {
        return false;
    }

    GeometricRaster::ShowcaseWorldAssetEntry& Obj = Host.Bundle->Objects[ObjIdx];
    GeometrySpace::PolygonNetwork Net = ConvertTessellationToNetwork(Tess, Obj.Title);
    const uint64_t VertexHash = HashPolygonPositions(Net);
    const std::size_t PayloadBytes =
        Net.Vertices.size() * sizeof(GeometrySpace::Vertex) +
        Net.Edges.size() * sizeof(GeometrySpace::DirectedEdge) +
        Net.Faces.size() * sizeof(GeometrySpace::Face) +
        Tess.Complex.Triangles.size() * sizeof(std::array<int, 3>);

    if (!GeometricRaster::PublishShowcaseObjectGeometry(
            *Host.Bundle, Host.Outliner, ObjIdx, std::move(Net), Obj.MaterialSlot))
    {
        return false;
    }

    constexpr uint64_t SafeTick = 1ull;
    if (Host.Revisions != nullptr && Link.Geometry.QueryValid())
    {
        (void)Host.Revisions->PublishGeometryEdit(Link.Geometry, PayloadBytes, VertexHash, SafeTick);
        (void)Host.Revisions->PublishUvEdit(Link.Geometry);
    }
    ++MutationRevision;
    OverlayReading.StatusLine = Obj.Title + " · +" + std::to_string(Link.LastExtrudeMeters) + " m extrude";
    if (Host.WorldEditedSink)
    {
        Host.WorldEditedSink(SafeTick);
    }
    return true;
}

bool SketchCanvasAdapter::HandleCanvasPointer(const CanvasPointerSample& Sample)
{
    if (Sample.PrimaryReleased && HandleDragging)
    {
        HandleDragging = false;
        if (DraggedSlot.Valid())
        {
            (void)RetessellateThenPublish(DraggedSlot, false); // Exact release sag
        }
        DraggedSlot = {};
        return true;
    }
    if (HandleDragging && Sample.PrimaryDown)
    {
        DragAccumPixels += Sample.LogicalDelta.Y;
        if (std::fabs(DragAccumPixels) >= 14.0f)
        {
            const double StepMeters = (DragAccumPixels < 0.0f ? 1.0 : -1.0) * 0.04;
            if (ExtrudeTopFace(DraggedSlot, StepMeters, true))
            {
                DragAccumPixels = 0.0f;
            }
        }
        return true;
    }
    if (Sample.PrimaryPressed && !Sample.AltHeld && LastHandleLogical.X != 0.0f)
    {
        const float Dx = Sample.LogicalCursor.X - LastHandleLogical.X;
        const float Dy = Sample.LogicalCursor.Y - LastHandleLogical.Y;
        if ((Dx * Dx + Dy * Dy) <= 14.0f * 14.0f)
        {
            const OutlinerSlotToken Target = ResolveEditTargetSlot();
            if (Target.Valid() && EnsureBrepLink(Target))
            {
                HandleDragging  = true;
                DraggedSlot     = Target;
                DragAccumPixels = 0.0f;
                return true;
            }
        }
    }
    return false;
}

void SketchCanvasAdapter::PresentOverlay(
    PixelSpace&                        Surface,
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    Rectangle2D                        LogicalCanvas)
{
    OverlayReading.ProjectedEdgeCount = 0u;
    OverlayReading.HandleCount        = 0u;
    LastHandleLogical                 = {};
    if (Host.Bundle == nullptr || Host.Outliner == nullptr)
    {
        return;
    }
    SynchronizeFromWorld();
    const ColorRgba ClayAccent { 232u, 168u, 118u, 255u };
    if (OverlayReading.EmptyReading)
    {
        PresentEmptyLayerHint(Surface, LogicalCanvas, ConstructEmptyLayerHint(), ClayAccent);
        return;
    }

    const OutlinerSlotToken TargetSlot = ResolveEditTargetSlot();
    Surface.PushClip(LogicalCanvas);
    const std::span<const OutlinerSlotToken> SelectedTokens = Host.Outliner->QuerySelectedTokens();

    for (std::size_t ObjIdx = 0u; ObjIdx < Host.Bundle->Objects.size(); ++ObjIdx)
    {
        const GeometricRaster::ShowcaseWorldAssetEntry& Obj = Host.Bundle->Objects[ObjIdx];
        if (!Obj.SlotToken.Valid() || Obj.ClusterInstanceIndex >= Host.Bundle->Scene.ClusterInstances.size() ||
            !Host.Outliner->QueryWorkspaceRenderVisibility(Obj.SlotToken))
        {
            continue;
        }
        const GeometricRaster::RigidClusterInstance& Inst = Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex];
        if (!Inst.VisibilityEnabled)
        {
            continue;
        }
        const GeometricRaster::ShowcaseGeometryAsset* Geom = GeometricRaster::ResolveShowcaseGeometryAsset(*Host.Bundle, Inst);
        if (Geom == nullptr)
        {
            continue;
        }
        const bool Selected = (Obj.SlotToken == TargetSlot) ||
                              (std::find(SelectedTokens.begin(), SelectedTokens.end(), Obj.SlotToken) != SelectedTokens.end());
        const GeometrySpace::PolygonNetwork& Net = Geom->Network;
        const ColorRgba EdgeInk = Selected
            ? ColorRgba{ 250u, 196u, 110u, 235u }
            : ColorRgba{ 46u, 34u, 28u, 215u };
        const float Thickness = Selected ? 1.5f : 1.1f;

        if (EdgesOverlayEnabled)
        {
            for (uint32_t E = 0u; E < static_cast<uint32_t>(Net.Edges.size()); ++E)
            {
                const GeometrySpace::DirectedEdge& Edge = Net.Edges[E];
                const bool Feature = GeometrySpace::QueryEdgeAttributeEnabled(Edge.AttributeMask, GeometrySpace::EdgeAttributeMask::EnableSharpCrease) ||
                                     GeometrySpace::QueryEdgeAttributeEnabled(Edge.AttributeMask, GeometrySpace::EdgeAttributeMask::EnableSeamCut) ||
                                     GeometrySpace::QueryEdgeAttributeEnabled(Edge.AttributeMask, GeometrySpace::EdgeAttributeMask::EnableBoundaryEdge);
                if (!Feature || Edge.OriginVertexIndex >= Net.Vertices.size() || Edge.NextEdgeIndex >= Net.Edges.size())
                {
                    continue;
                }
                if (Edge.OppositeEdgeIndex != GeometrySpace::InvalidNetworkIndex && Edge.OppositeEdgeIndex < E)
                {
                    continue; // Draw each undirected edge once
                }
                const uint32_t V1 = Net.Edges[Edge.NextEdgeIndex].OriginVertexIndex;
                if (V1 >= Net.Vertices.size())
                {
                    continue;
                }
                Point2D P0 {}, P1 {};
                float D0 = 0.0f, D1 = 0.0f;
                if (ProjectLocalPointToCanvas(Camera, Inst, Net.Vertices[Edge.OriginVertexIndex].Axes, LogicalCanvas, P0, D0) &&
                    ProjectLocalPointToCanvas(Camera, Inst, Net.Vertices[V1].Axes, LogicalCanvas, P1, D1))
                {
                    Surface.StrokeLine(P0, P1, EdgeInk, Thickness);
                    ++OverlayReading.ProjectedEdgeCount;
                }
            }
        }

        // Construction plane grid beneath active-layer geometry
        if (GridOverlayEnabled && Obj.StableIdentifier != "ground-plane")
        {
            const float MinZ = -Inst.LocalHalfExtents.Z;
            const float Span = std::max({ Inst.LocalHalfExtents.X, Inst.LocalHalfExtents.Y, 0.6f }) * 1.35f;
            const ColorRgba GridInk { 150u, 140u, 132u, 42u };
            for (int G = -3; G <= 3; ++G)
            {
                const float T = (static_cast<float>(G) / 3.0f) * Span;
                Point2D A {}, B {};
                float Da = 0.0f, Db = 0.0f;
                if (ProjectLocalPointToCanvas(Camera, Inst, { -Span, T, MinZ }, LogicalCanvas, A, Da) &&
                    ProjectLocalPointToCanvas(Camera, Inst, {  Span, T, MinZ }, LogicalCanvas, B, Db))
                {
                    Surface.StrokeLine(A, B, GridInk, 1.0f);
                }
                if (ProjectLocalPointToCanvas(Camera, Inst, { T, -Span, MinZ }, LogicalCanvas, A, Da) &&
                    ProjectLocalPointToCanvas(Camera, Inst, { T,  Span, MinZ }, LogicalCanvas, B, Db))
                {
                    Surface.StrokeLine(A, B, GridInk, 1.0f);
                }
            }
        }
    }

    // Interactive amber extrude handle on selected B-rep body's top planar face
    if (const BRepAuthoringLink* Link = FindBrepLink(TargetSlot); Link != nullptr && Link->BRepBound)
    {
        const std::size_t ObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Host.Bundle, TargetSlot);
        if (ObjIdx < Host.Bundle->Objects.size())
        {
            const GeometricRaster::ShowcaseWorldAssetEntry& Obj = Host.Bundle->Objects[ObjIdx];
            const GeometricRaster::RigidClusterInstance& Inst = Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex];
            const Parametric::FaceToken TopFace = FindTopPlanarFace(*Link);
            if (TopFace.PresentCondition())
            {
                const Vector3 Centre = Parametric::MeasureFaceBoundaryCentre(Link->Partition, TopFace);
                const Mathematics::Axis3D BaseLocal {
                    static_cast<float>(Centre.X), static_cast<float>(Centre.Y), static_cast<float>(Centre.Z) };
                const float StemMeters = std::clamp(Inst.LocalHalfExtents.Z * 0.55f, 0.10f, 0.28f);
                const Mathematics::Axis3D TipLocal = BaseLocal + Mathematics::Axis3D{ 0.0f, 0.0f, StemMeters };
                Point2D BasePx {}, TipPx {};
                float Db = 0.0f, Dt = 0.0f;
                if (ProjectLocalPointToCanvas(Camera, Inst, BaseLocal, LogicalCanvas, BasePx, Db) &&
                    ProjectLocalPointToCanvas(Camera, Inst, TipLocal, LogicalCanvas, TipPx, Dt))
                {
                    Surface.FillCircle(BasePx, 5.0f, ColorRgba{ 22u, 24u, 30u, 235u });
                    Surface.StrokeCircle(BasePx, 5.0f, ClayAccent, 1.5f);
                    Surface.StrokeLine(BasePx, TipPx, ClayAccent, 2.0f);
                    Surface.FillCircle(TipPx, 6.5f, ClayAccent);
                    Surface.StrokeCircle(TipPx, 8.5f, ColorRgba{ 255u, 236u, 200u, 190u }, 1.2f);
                    LastHandleLogical = TipPx;
                    OverlayReading.HandleCount = 1u;
                    char TagBuf[64] {};
                    std::snprintf(TagBuf, sizeof(TagBuf), "Extrude %+.2f m", Link->LastExtrudeMeters);
                    const std::string_view Tag(TagBuf);
                    const float TagW = WorkspaceAppearance::MeasureWeightedTextWidth(Surface, FontWeightClass::Medium, 10.5f, Tag) + 16.0f;
                    Surface.FillRectangle(
                        Rectangle2D{ TipPx.X + 12.0f, TipPx.Y - 11.0f, TagW, 22.0f },
                        ColorRgba{ 18u, 21u, 27u, 236u }, 6.0f);
                    Surface.StrokeRectangle(
                        Rectangle2D{ TipPx.X + 12.0f, TipPx.Y - 11.0f, TagW, 22.0f },
                        ClayAccent.WithAlpha(120u), 6.0f, 1.0f);
                    WorkspaceAppearance::ConstructWeightedText(
                        Surface, FontWeightClass::Medium, { TipPx.X + 20.0f, TipPx.Y - 5.5f }, 10.5f,
                        ColorRgba{ 250u, 226u, 198u, 255u }, Tag);
                }
            }
        }
    }
    Surface.PopClip();

    const std::string Detail =
        std::to_string(OverlayReading.BoundInstanceCount) + " active · " +
        std::to_string(OverlayReading.ProjectedEdgeCount) + " B-rep edges · pull handle / E to extrude";
    const std::string HudTitle = (ObservedEngineOrdinal == 0u)
        ? "Sketcher · MatCap Clay + B-rep edges"
        : "Sketcher · OpenPBR Direct + B-rep edges";
    PresentCanvasHudPill(Surface, LogicalCanvas, HudTitle, Detail, ClayAccent);
}

bool SketchCanvasAdapter::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    if (Directive.Workspace == nullptr || Directive.Group == nullptr || Directive.Tool == nullptr)
    {
        return false;
    }
    if (std::string_view(Directive.Workspace->Key) != "Sketcher" || Host.Bundle == nullptr || Host.Outliner == nullptr)
    {
        return false;
    }
    const std::string_view Group = Directive.Group->Key;
    const std::string_view Tool  = Directive.Tool->Key;
    if (Group == "navigate")
    {
        if (Tool == "combs") return !OverlayReading.EmptyReading;
        return true; // fit / ortho / grid
    }
    if (Group == "edit" && (Tool == "measure" || Tool == "section" || Tool == "xray"))
    {
        return true;
    }
    if (OverlayReading.EmptyReading)
    {
        return false; // Honest gating: no compatible active layer in Sketcher
    }
    if (Group == "sketch") return true;
    const OutlinerSlotToken Target = ResolveEditTargetSlot();
    if (!Target.Valid()) return false;
    if (Group == "solid")
    {
        if (Tool == "extrude" || Tool == "boolean")
        {
            const BRepAuthoringLink* Link = FindBrepLink(Target);
            return Link != nullptr && Link->BRepBound;
        }
        return false; // revolve / fillet / chamfer / loft / pipe delegated to full session in U6
    }
    if (Group == "transform") return true;
    return false;
}

void SketchCanvasAdapter::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive))
    {
        return;
    }
    const std::string_view Group = Directive.Group->Key;
    const std::string_view Tool  = Directive.Tool->Key;
    const OutlinerSlotToken Target = ResolveEditTargetSlot();

    if (Group == "sketch")
    {
        ActiveToolKey = std::string(Tool);
        if      (Tool == "rectangle") ActiveSketchShape = SketchProfileShape::Rectangle;
        else if (Tool == "circle")    ActiveSketchShape = SketchProfileShape::Circle;
        else if (Tool == "polygon")   ActiveSketchShape = SketchProfileShape::Polygon;
        else                          ActiveSketchShape = SketchProfileShape::None;
        ++MutationRevision;
        return;
    }
    if (Group == "solid" && Target.Valid())
    {
        const BRepAuthoringLink* Existing = FindBrepLink(Target);
        if (Existing == nullptr || !Existing->BRepBound) return;
        const std::size_t ObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Host.Bundle, Target);
        if (ObjIdx >= Host.Bundle->Objects.size()) return;
        const float TopZ = Host.Bundle->Scene.ClusterInstances[Host.Bundle->Objects[ObjIdx].ClusterInstanceIndex].LocalHalfExtents.Z;
        if (Tool == "extrude")
        {
            if (ActiveSketchShape != SketchProfileShape::None)
            {
                (void)ExtrudeSketchProfile(
                    Target, ActiveSketchShape,
                    { 0.0f, 0.0f, TopZ - 0.02f }, { 0.22f, 0.36f }, 0.12f, true);
            }
            else
            {
                (void)ExtrudeTopFace(Target, 0.12f, false);
            }
        }
        else if (Tool == "boolean")
        {
            (void)ExtrudeSketchProfile(
                Target, SketchProfileShape::Rectangle,
                { 0.0f, 0.0f, TopZ - 0.02f }, { 0.30f, 0.40f }, 0.10f, true);
        }
        return;
    }
    if (Group == "transform")
    {
        ActiveToolKey = std::string(Tool);
        ++MutationRevision;
        return;
    }
    if (Group == "edit")
    {
        if (Tool == "measure") MeasureToggleEnabled = !MeasureToggleEnabled;
        if (Tool == "section") SectionToggleEnabled = !SectionToggleEnabled;
        if (Tool == "xray")    XrayToggleEnabled    = !XrayToggleEnabled;
        ++MutationRevision;
        return;
    }
    if (Group == "navigate")
    {
        if (Tool == "grid") GridOverlayEnabled = !GridOverlayEnabled;
        ++MutationRevision;
    }
}

void SketchCanvasAdapter::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "Sketcher")
    {
        return;
    }
    Deck.AssignToolToggle("edit", "measure", MeasureToggleEnabled);
    Deck.AssignToolToggle("edit", "section", SectionToggleEnabled);
    Deck.AssignToolToggle("edit", "xray", XrayToggleEnabled);
    Deck.AssignToolToggle("navigate", "grid", GridOverlayEnabled);
}

} // namespace Frontier::Workspaces::Shared
