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
#include "Engine/GeometrySpace/Parametric/Exchange/StepExchange.h"
#include "Engine/Mathematics/AxisCoordinates.h"
#include "Engine/Workspaces/ParametricSketcher/Interface/SketcherInterface.h"
#include "Engine/Workspaces/ParametricSketcher/Document/SketcherDocument.h"
#include "imgui.h"
#include <map>
#include <set>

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

[[nodiscard]] Parametric::AffineMapping BuildInstanceMap(const GeometricRaster::RigidClusterInstance& Inst, bool Inverse) noexcept
{
    const Mathematics::Axis3D Euler { Inst.RotationXDegrees, Inst.RotationYDegrees, Inst.RotationZDegrees };
    const double Sx = std::max(1.0e-6, double(Inst.UniformScale) * double(Inst.NonUniformScale.X));
    const double Sy = std::max(1.0e-6, double(Inst.UniformScale) * double(Inst.NonUniformScale.Y));
    const double Sz = std::max(1.0e-6, double(Inst.UniformScale) * double(Inst.NonUniformScale.Z));
    Parametric::AffineMapping Map {};
    if (!Inverse)
    {
        Map.ColumnX = ToParametricVector(Mathematics::RotateVectorByEulerZyxDegrees({ static_cast<float>(Sx), 0.0f, 0.0f }, Euler));
        Map.ColumnY = ToParametricVector(Mathematics::RotateVectorByEulerZyxDegrees({ 0.0f, static_cast<float>(Sy), 0.0f }, Euler));
        Map.ColumnZ = ToParametricVector(Mathematics::RotateVectorByEulerZyxDegrees({ 0.0f, 0.0f, static_cast<float>(Sz) }, Euler));
        Map.Shift   = ToParametricVector(Inst.WorldTranslation);
        return Map;
    }
    // x_local = S^-1 * R^T * (x_world - T): columns of R^T are rows of R.
    const Mathematics::Axis3D Rx = Mathematics::RotateVectorByEulerZyxDegrees({ 1.0f, 0.0f, 0.0f }, Euler);
    const Mathematics::Axis3D Ry = Mathematics::RotateVectorByEulerZyxDegrees({ 0.0f, 1.0f, 0.0f }, Euler);
    const Mathematics::Axis3D Rz = Mathematics::RotateVectorByEulerZyxDegrees({ 0.0f, 0.0f, 1.0f }, Euler);
    Map.ColumnX = { double(Rx.X) / Sx, double(Ry.X) / Sy, double(Rz.X) / Sz };
    Map.ColumnY = { double(Rx.Y) / Sx, double(Ry.Y) / Sy, double(Rz.Y) / Sz };
    Map.ColumnZ = { double(Rx.Z) / Sx, double(Ry.Z) / Sy, double(Rz.Z) / Sz };
    const Vector3 NegT { -double(Inst.WorldTranslation.X), -double(Inst.WorldTranslation.Y), -double(Inst.WorldTranslation.Z) };
    Map.Shift = {
        Map.ColumnX.X * NegT.X + Map.ColumnY.X * NegT.Y + Map.ColumnZ.X * NegT.Z,
        Map.ColumnX.Y * NegT.X + Map.ColumnY.Y * NegT.Y + Map.ColumnZ.Y * NegT.Z,
        Map.ColumnX.Z * NegT.X + Map.ColumnY.Z * NegT.Y + Map.ColumnZ.Z * NegT.Z,
    };
    return Map;
}

void MixHashU64(uint64_t& H, uint64_t V) noexcept
{
    H ^= V + 0x9e3779b97f4a7c15ull + (H << 6u) + (H >> 2u);
}

void MixHashFloat(uint64_t& H, float F) noexcept
{
    uint32_t Bits = 0u;
    std::memcpy(&Bits, &F, sizeof(Bits));
    MixHashU64(H, Bits);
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

SketchCanvasAdapter::~SketchCanvasAdapter() noexcept
{
    ReleaseHostedResources();
}

void SketchCanvasAdapter::ReleaseHostedResources() noexcept
{
    if (!Cad) return;
    Sketcher::RestoreSketcherHostedPalette(*Cad);
    for (auto& Thumbnail : Cad->Matcaps.Thumbnails)
    {
        if (Thumbnail) Thumbnail->DestroyPixels();
        Thumbnail.reset();
    }
    Cad->ViewportMaximizedEnabled = false;
}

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
    if (PublishingCad) return;
    EnsureCadInitialized();
    const uint64_t SeedSig = ComputeWorldSeedSignature();
    if (!CadSeeded || SeedSig != LastWorldSeedSignature)
    {
        (void)ReseedCadDocumentFromWorld();
    }
    SyncCadSelectionFromOutliner();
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
    CadSlotByStep.clear();
    CadStepBySlotId.clear();
    CadSeeded                 = false;
    LastWorldSeedSignature    = 0ull;
    LastPublishedCadRevision  = 0ull;
    LastOutlinerSelectionHash = 0ull;
    LastCadSelectionHash      = 0ull;
    if (Cad)
    {
        Sketcher::RestoreSketcherHostedPalette(*Cad);
        Cad->Document = Sketcher::CreateSketcherDocument("Shared CAD");
        Sketcher::RefreshSketcherScene(*Cad, false);
        Cad->AutosaveTimer = -1.0;
    }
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
    CadSeeded = false;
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
    if (!PublishingCad) CadSeeded = false;
    OverlayReading.StatusLine = Obj.Title + " · +" + std::to_string(Link.LastExtrudeMeters) + " m extrude";
    if (Host.WorldEditedSink)
    {
        Host.WorldEditedSink(SafeTick);
    }
    return true;
}

bool SketchCanvasAdapter::HandleCanvasPointer(const CanvasPointerSample& Sample)
{
    if (Host.Bundle == nullptr || Host.Outliner == nullptr) return false;
    // Sketcher's hosted viewport interaction runs inside ImGui (DrawSketcherUnifiedViewportInteraction). Claim LMB
    // gestures on the 3D world canvas so EditorLifecycle's Scene gizmo / slot pick never competes with CAD picking,
    // sketching, bevel handles or the CAD gizmo. Alt+drag / MMB / RMB stay with Frontier's shared camera controls.
    if (Sample.AltHeld) return false;
    return Sample.LogicalCanvas.Contains(Sample.LogicalCursor) || HandleDragging;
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

    const float SafeScale = std::max(0.25f, Surface.QueryScale());
    const Point2D Origin  = Surface.QueryOrigin();
    SynchronizeCadCameraFromWorld(Camera, LogicalCanvas.Width / std::max(1.0f, LogicalCanvas.Height));

    // Single world-space XY construction grid (Sketcher drawing plane) instead of per-object mini grids.
    Surface.PushClip(LogicalCanvas);
    if (Cad && Cad->Style.GridEnabled)
    {
        const double Radius = std::clamp(Cad->Camera.SceneRadius, 1.0, 20.0);
        const float  Span   = static_cast<float>(std::ceil(Radius * 1.5));
        const int    Steps  = std::clamp(static_cast<int>(Span * 2.0f), 4, 40);
        const float  Step   = (Span * 2.0f) / static_cast<float>(Steps);
        const GeometricRaster::RigidClusterInstance IdentityInst {};
        const ColorRgba GridInk { 150u, 140u, 132u, 34u };
        const ColorRgba AxisX   { 220u, 96u, 88u, 110u };
        const ColorRgba AxisY   { 110u, 200u, 120u, 110u };
        for (int G = 0; G <= Steps; ++G)
        {
            const float T = -Span + static_cast<float>(G) * Step;
            Point2D A {}, B {};
            float Da = 0.0f, Db = 0.0f;
            if (ProjectLocalPointToCanvas(Camera, IdentityInst, { -Span, T, 0.0f }, LogicalCanvas, A, Da) &&
                ProjectLocalPointToCanvas(Camera, IdentityInst, {  Span, T, 0.0f }, LogicalCanvas, B, Db))
            {
                Surface.StrokeLine(A, B, std::fabs(T) < 1.0e-4f ? AxisY : GridInk, 1.0f);
            }
            if (ProjectLocalPointToCanvas(Camera, IdentityInst, { T, -Span, 0.0f }, LogicalCanvas, A, Da) &&
                ProjectLocalPointToCanvas(Camera, IdentityInst, { T,  Span, 0.0f }, LogicalCanvas, B, Db))
            {
                Surface.StrokeLine(A, B, std::fabs(T) < 1.0e-4f ? AxisX : GridInk, 1.0f);
            }
        }
    }

    // Crisp B-rep feature edges on the shared world meshes (selected = amber, unselected = dark).
    const OutlinerSlotToken TargetSlot = ResolveEditTargetSlot();
    const std::span<const OutlinerSlotToken> SelectedTokens = Host.Outliner->QuerySelectedTokens();
    if (EdgesOverlayEnabled && Cad && Cad->Style.EdgesEnabled)
    {
        for (std::size_t ObjIdx = 0u; ObjIdx < Host.Bundle->Objects.size(); ++ObjIdx)
        {
            const GeometricRaster::ShowcaseWorldAssetEntry& Obj = Host.Bundle->Objects[ObjIdx];
            if (!Obj.SlotToken.Valid() || Obj.StableIdentifier == "ground-plane" ||
                Obj.ClusterInstanceIndex >= Host.Bundle->Scene.ClusterInstances.size() ||
                !Host.Outliner->QueryWorkspaceRenderVisibility(Obj.SlotToken))
            {
                continue;
            }
            const GeometricRaster::RigidClusterInstance& Inst = Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex];
            if (!Inst.VisibilityEnabled) continue;
            const GeometricRaster::ShowcaseGeometryAsset* Geom = GeometricRaster::ResolveShowcaseGeometryAsset(*Host.Bundle, Inst);
            if (Geom == nullptr) continue;
            const bool Selected = (Obj.SlotToken == TargetSlot) ||
                                  (std::find(SelectedTokens.begin(), SelectedTokens.end(), Obj.SlotToken) != SelectedTokens.end());
            const GeometrySpace::PolygonNetwork& Net = Geom->Network;
            const ColorRgba EdgeInk = Selected ? ColorRgba{ 250u, 196u, 110u, 235u } : ColorRgba{ 42u, 32u, 26u, 215u };
            const float Thickness = Selected ? 1.5f : 1.1f;
            for (uint32_t E = 0u; E < static_cast<uint32_t>(Net.Edges.size()); ++E)
            {
                const GeometrySpace::DirectedEdge& Edge = Net.Edges[E];
                const bool Feature = GeometrySpace::QueryEdgeAttributeEnabled(Edge.AttributeMask, GeometrySpace::EdgeAttributeMask::EnableSharpCrease) ||
                                     GeometrySpace::QueryEdgeAttributeEnabled(Edge.AttributeMask, GeometrySpace::EdgeAttributeMask::EnableSeamCut) ||
                                     GeometrySpace::QueryEdgeAttributeEnabled(Edge.AttributeMask, GeometrySpace::EdgeAttributeMask::EnableBoundaryEdge);
                if (!Feature || Edge.OriginVertexIndex >= Net.Vertices.size() || Edge.NextEdgeIndex >= Net.Edges.size()) continue;
                if (Edge.OppositeEdgeIndex != GeometrySpace::InvalidNetworkIndex && Edge.OppositeEdgeIndex < E) continue;
                const uint32_t V1 = Net.Edges[Edge.NextEdgeIndex].OriginVertexIndex;
                if (V1 >= Net.Vertices.size()) continue;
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
    }
    Surface.PopClip();

    // Native Parametric Sketcher picking / gizmo / modal sessions / curve & constraint overlays over the shared Vulkan image.
    if (Cad && ImGui::GetCurrentContext() != nullptr)
    {
        const ImVec2 ScreenPos {
            Origin.X + LogicalCanvas.X * SafeScale,
            Origin.Y + LogicalCanvas.Y * SafeScale,
        };
        const ImVec2 ScreenSize {
            std::max(60.0f, LogicalCanvas.Width * SafeScale),
            std::max(60.0f, LogicalCanvas.Height * SafeScale),
        };
        const ImVec2 SavedMouse = ImGui::GetIO().MousePos;
        const float SavedAzimuth = static_cast<float>(Cad->Camera.Azimuth);
        const float SavedElev    = static_cast<float>(Cad->Camera.Elevation);
        const double SavedDist   = Cad->Camera.Distance;
        Sketcher::DrawSketcherUnifiedViewportInteraction(*Cad, ScreenPos, ScreenSize);
        if (Cad->ViewportHovered && !Cad->Gizmo.DragCondition)
        {
            Cad->HoverIdentity = Sketcher::ProbeSketcherHoverIdentity(
                *Cad, ImVec2(SavedMouse.x - Cad->ViewportRect[0], SavedMouse.y - Cad->ViewportRect[1]));
        }
        else
        {
            Cad->HoverIdentity = 0u;
        }
        if (!Cad->Style.Gizmo.Vertices.empty()) OverlayReading.HandleCount = 1u;
        if (std::fabs(static_cast<float>(Cad->Camera.Azimuth) - SavedAzimuth) > 1.0e-5f ||
            std::fabs(static_cast<float>(Cad->Camera.Elevation) - SavedElev) > 1.0e-5f ||
            std::fabs(Cad->Camera.Distance - SavedDist) > 1.0e-5)
        {
            PushCadCameraToHost();
        }
        (void)FlushToWorld();
    }

    if (OverlayReading.EmptyReading)
    {
        PresentEmptyLayerHint(Surface, LogicalCanvas, ConstructEmptyLayerHint(), ClayAccent);
    }
}

void SketchCanvasAdapter::EnsureCadInitialized()
{
    if (Cad) return;
    Cad = std::make_unique<Sketcher::SketcherWorkspaceStatus>();
    Sketcher::SketcherOptions Options {};
    Options.RecoveryPath.clear();  // World edits live in memory; never write standalone recovery TOML behind the user's back.
    Options.DocumentPath.clear();
    Sketcher::InitialiseSketcherWorkspace(*Cad, Options);
    Cad->Document.Title       = "Shared CAD";
    Cad->SharedChromeActive   = true;
    Cad->AutosaveTimer        = -1.0;
    Cad->WelcomeOpen          = false;
    Cad->Style.EdgesEnabled   = true;
    Cad->Style.SurfacesEnabled = true;
    CadSeeded = false;
}

Sketcher::SketcherWorkspaceStatus& SketchCanvasAdapter::AccessCadState()
{
    EnsureCadInitialized();
    return *Cad;
}

const Sketcher::SketcherWorkspaceStatus& SketchCanvasAdapter::InspectCadState() const
{
    const_cast<SketchCanvasAdapter*>(this)->EnsureCadInitialized();
    return *Cad;
}

uint64_t SketchCanvasAdapter::ComputeWorldSeedSignature() const noexcept
{
    uint64_t H = 1469598103934665603ull;
    for (const World::WorkspaceLayerToken Layer : Reading.OrderedActiveLayers)
    {
        MixHashU64(H, Layer.SlotIndex | (uint64_t(Layer.Generation) << 32u));
    }
    if (Host.Bundle == nullptr || Host.Outliner == nullptr) return H;
    for (const auto& Obj : Host.Bundle->Objects)
    {
        if (!Obj.SlotToken.Valid() || Obj.StableIdentifier == "ground-plane" ||
            Obj.ClusterInstanceIndex >= Host.Bundle->Scene.ClusterInstances.size() ||
            !Host.Outliner->QueryWorkspaceRenderVisibility(Obj.SlotToken))
        {
            continue;
        }
        if (Host.InstanceResolver && Host.Layers != nullptr)
        {
            const World::InstanceToken InstTok = Host.InstanceResolver(Obj.SlotToken);
            if (InstTok.QueryValid() && !Host.Layers->VerifyInstanceInActiveReading(InstTok, World::WorkspaceAccessBit::Sketcher))
            {
                continue;
            }
        }
        const auto& Inst = Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex];
        MixHashU64(H, Obj.SlotToken.Identifier);
        MixHashFloat(H, Inst.WorldTranslation.X); MixHashFloat(H, Inst.WorldTranslation.Y); MixHashFloat(H, Inst.WorldTranslation.Z);
        MixHashFloat(H, Inst.RotationXDegrees);   MixHashFloat(H, Inst.RotationYDegrees);   MixHashFloat(H, Inst.RotationZDegrees);
        MixHashFloat(H, Inst.UniformScale);
        MixHashFloat(H, Inst.NonUniformScale.X);  MixHashFloat(H, Inst.NonUniformScale.Y);  MixHashFloat(H, Inst.NonUniformScale.Z);
        MixHashFloat(H, Inst.LocalHalfExtents.X); MixHashFloat(H, Inst.LocalHalfExtents.Y); MixHashFloat(H, Inst.LocalHalfExtents.Z);
        MixHashFloat(H, Obj.AuthoredDimensions.X); MixHashFloat(H, Obj.AuthoredDimensions.Y); MixHashFloat(H, Obj.AuthoredDimensions.Z);
        MixHashU64(H, Inst.VisibilityEnabled ? 1ull : 0ull);
        for (unsigned char Ch : Obj.Title) MixHashU64(H, Ch);
        const auto It = LinksBySlotId.find(Obj.SlotToken.Identifier);
        if (It != LinksBySlotId.end())
        {
            MixHashU64(H, It->second.ExtrusionCount);
            MixHashU64(H, std::hash<std::string_view>{}(Obj.StableIdentifier));
        }
        if (Host.Revisions != nullptr && Host.InstanceResolver)
        {
            const World::InstanceToken InstTok = Host.InstanceResolver(Obj.SlotToken);
            const World::GeometryInstanceToken GeomTok = Host.Revisions->FindByInstance(InstTok);
            if (const auto* Rev = Host.Revisions->Find(GeomTok); Rev != nullptr)
            {
                MixHashU64(H, Rev->GeometryContentRevision);
            }
        }
    }
    return H;
}

bool SketchCanvasAdapter::ReseedCadDocumentFromWorld()
{
    EnsureCadInitialized();
    if (Host.Bundle == nullptr || Host.Outliner == nullptr) return false;

    Parametric::FeatureTree Tree {};
    std::map<std::string, std::string> Captions {};
    CadSlotByStep.clear();
    CadStepBySlotId.clear();

    uint32_t Ordinal = 1u;
    for (const auto& Obj : Host.Bundle->Objects)
    {
        if (!Obj.SlotToken.Valid() || Obj.StableIdentifier == "ground-plane" ||
            Obj.ClusterInstanceIndex >= Host.Bundle->Scene.ClusterInstances.size() ||
            !Host.Outliner->QueryWorkspaceRenderVisibility(Obj.SlotToken))
        {
            continue;
        }
        if (Host.InstanceResolver && Host.Layers != nullptr)
        {
            const World::InstanceToken InstTok = Host.InstanceResolver(Obj.SlotToken);
            if (InstTok.QueryValid() && !Host.Layers->VerifyInstanceInActiveReading(InstTok, World::WorkspaceAccessBit::Sketcher))
            {
                continue;
            }
        }
        if (!EnsureBrepLink(Obj.SlotToken)) continue;
        const auto It = LinksBySlotId.find(Obj.SlotToken.Identifier);
        if (It == LinksBySlotId.end() || !It->second.BRepBound) continue;

        const auto& Inst = Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex];
        Parametric::ModelPartition WorldPart {};
        const Parametric::TransformOutcome Moved = Parametric::TransformBodyAcross(
            It->second.Partition, It->second.Body, WorldPart, BuildInstanceMap(Inst, false));
        if (!Moved.Refusal.empty() || !WorldPart.Bodies.Authenticate(Moved.Body)) continue;

        Parametric::StepRequest Req {};
        Req.ModelUnitMillimetres = 1000.0; // world metres -> STEP millimetres
        Req.Name = Obj.Title.empty() ? "SharedSolid" : Obj.Title;
        const Parametric::StepExport Export = Parametric::WriteStep(WorldPart, { Moved.Body }, Req);
        if (!Export.Refusal.empty() || Export.Bytes.empty()) continue;

        Parametric::FeatureStep Step {};
        Step.Kind         = Parametric::FeatureStepCategory::Import;
        Step.Label        = "Import#" + std::to_string(Ordinal++);
        Step.Exchange     = Export.Bytes;
        Step.ExchangeUnit = 1000.0;
        Captions[Step.Label] = Obj.Title.empty() ? Step.Label : Obj.Title;
        CadSlotByStep[Step.Label] = Obj.SlotToken;
        CadStepBySlotId[Obj.SlotToken.Identifier] = Step.Label;
        Tree.Steps.push_back(std::move(Step));
    }

    if (Tree.Steps.empty())
    {
        Cad->Document = Sketcher::CreateSketcherDocument("Shared CAD");
    }
    else
    {
        const auto Outcome = Sketcher::ReplaceSketcherTree(Cad->Document, std::move(Tree), std::move(Captions), "Bind shared CAD layer");
        if (!Outcome.AcceptedCondition) return false;
        Cad->Document.UndoEntries.clear();
        Cad->Document.RedoEntries.clear();
    }
    Sketcher::RefreshSketcherScene(*Cad, false);
    Cad->DirtyCondition       = false;
    Cad->AutosaveTimer        = -1.0;
    LastPublishedCadRevision  = Cad->Document.Revision;
    CadSeeded                 = true;
    LastCadSelectionHash      = 0ull;
    LastOutlinerSelectionHash = 0ull;
    LastWorldSeedSignature    = ComputeWorldSeedSignature();
    SyncCadSelectionFromOutliner();
    return true;
}

bool SketchCanvasAdapter::PublishCadDocumentToWorld()
{
    if (!Cad || !CadSeeded || PublishingCad || Host.Bundle == nullptr || Host.Outliner == nullptr) return false;
    if (Cad->Document.Revision == LastPublishedCadRevision) return false;
    if (Cad->Document.Partition == nullptr) return false;

    PublishingCad = true;
    bool AnyPublished = false;
    std::set<std::string> LiveKeys {};
    std::vector<OutlinerSlotToken> NewSelections {};

    for (const auto& RB : Cad->Document.Regeneration.Bodies)
    {
        if (!Cad->Document.Partition->Bodies.Authenticate(RB.Body)) continue;
        LiveKeys.insert(RB.Key);

        OutlinerSlotToken Slot {};
        if (const auto Found = CadSlotByStep.find(RB.Key); Found != CadSlotByStep.end()) Slot = Found->second;
        std::size_t ObjIdx = Slot.Valid() ? GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Host.Bundle, Slot) : Host.Bundle->Objects.size();

        Parametric::TessellationSettings TessCfg {};
        TessCfg.SagRatio = 1.0e-3;
        const std::string Caption = [&]() -> std::string
        {
            const auto Cap = Cad->Document.Captions.find(RB.Key);
            return Cap != Cad->Document.Captions.end() ? Cap->second : RB.Key;
        }();

        if (ObjIdx < Host.Bundle->Objects.size())
        {
            auto& Obj = Host.Bundle->Objects[ObjIdx];
            auto& Inst = Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex];
            Parametric::ModelPartition LocalPart {};
            const Parametric::TransformOutcome Local = Parametric::TransformBodyAcross(
                *Cad->Document.Partition, RB.Body, LocalPart, BuildInstanceMap(Inst, true));
            if (!Local.Refusal.empty() || !LocalPart.Bodies.Authenticate(Local.Body)) continue;
            const Parametric::TessellationOutcome Tess = Parametric::TessellateBody(LocalPart, Local.Body, TessCfg);
            if (!Tess.Refusal.empty() || Tess.Complex.Triangles.empty()) continue;
            GeometrySpace::PolygonNetwork Net = ConvertTessellationToNetwork(Tess, Obj.Title);
            const uint64_t VertexHash = HashPolygonPositions(Net);
            const std::size_t PayloadBytes =
                Net.Vertices.size() * sizeof(GeometrySpace::Vertex) +
                Net.Edges.size() * sizeof(GeometrySpace::DirectedEdge) +
                Net.Faces.size() * sizeof(GeometrySpace::Face) +
                Tess.Complex.Triangles.size() * sizeof(std::array<int, 3>);
            if (!GeometricRaster::PublishShowcaseObjectGeometry(*Host.Bundle, Host.Outliner, ObjIdx, std::move(Net), Obj.MaterialSlot))
            {
                continue;
            }
            BRepAuthoringLink& Link = LinksBySlotId[Slot.Identifier];
            Link.Partition  = std::move(LocalPart);
            Link.Body       = Local.Body;
            Link.Slot       = Slot;
            Link.BRepBound  = true;
            ++Link.ExtrusionCount;
            if (Host.Revisions != nullptr)
            {
                if (!Link.Geometry.QueryValid() && Host.InstanceResolver)
                {
                    Link.Geometry = Host.Revisions->FindByInstance(Host.InstanceResolver(Slot));
                    if (!Link.Geometry.QueryValid()) Link.Geometry = Host.Revisions->RegisterGeometry(Host.InstanceResolver(Slot), 0u, 0ull);
                }
                if (Link.Geometry.QueryValid())
                {
                    (void)Host.Revisions->PublishGeometryEdit(Link.Geometry, PayloadBytes, VertexHash, 1ull);
                    (void)Host.Revisions->PublishUvEdit(Link.Geometry);
                }
            }
            AnyPublished = true;
        }
        else
        {
            // New CAD body (primitive, sketch extrude, split piece, array…): centre local frame on its world AABB.
            const Parametric::TessellationOutcome WorldTess = Parametric::TessellateBody(*Cad->Document.Partition, RB.Body, TessCfg);
            if (!WorldTess.Refusal.empty() || WorldTess.Complex.Positions.empty()) continue;
            Vector3 Low { 1.0e30, 1.0e30, 1.0e30 }, High { -1.0e30, -1.0e30, -1.0e30 };
            for (const Vector3& P : WorldTess.Complex.Positions)
            {
                Low.X = std::min(Low.X, P.X); Low.Y = std::min(Low.Y, P.Y); Low.Z = std::min(Low.Z, P.Z);
                High.X = std::max(High.X, P.X); High.Y = std::max(High.Y, P.Y); High.Z = std::max(High.Z, P.Z);
            }
            const Vector3 CentreV = (Low + High) * 0.5;
            Parametric::ModelPartition LocalPart {};
            const Parametric::TransformOutcome Local = Parametric::TransformBodyAcross(
                *Cad->Document.Partition, RB.Body, LocalPart, Parametric::TranslationMap({ -CentreV.X, -CentreV.Y, -CentreV.Z }));
            if (!Local.Refusal.empty() || !LocalPart.Bodies.Authenticate(Local.Body)) continue;
            const Parametric::TessellationOutcome LocalTess = Parametric::TessellateBody(LocalPart, Local.Body, TessCfg);
            if (!LocalTess.Refusal.empty() || LocalTess.Complex.Triangles.empty()) continue;
            GeometrySpace::PolygonNetwork Net = ConvertTessellationToNetwork(LocalTess, Caption);
            const uint64_t VertexHash = HashPolygonPositions(Net);
            const World::WorkspaceLayerToken ActiveLayer =
                Reading.OrderedActiveLayers.empty() ? World::WorkspaceLayerToken{} : Reading.OrderedActiveLayers.front();
            const OutlinerSlotToken Folder = Host.LayerSlotResolver ? Host.LayerSlotResolver(ActiveLayer) : OutlinerSlotToken{};
            const Mathematics::Axis3D Centre { static_cast<float>(CentreV.X), static_cast<float>(CentreV.Y), static_cast<float>(CentreV.Z) };
            const OutlinerSlotToken NewSlot = ConstructShowcaseNetworkInOutliner(
                *Host.Outliner, *Host.Bundle, Caption, std::move(Net), Centre, Folder, { 214u, 196u, 168u, 255u });
            if (!NewSlot.Valid()) continue;

            BRepAuthoringLink Link {};
            Link.Partition = std::move(LocalPart);
            Link.Body      = Local.Body;
            Link.Slot      = NewSlot;
            Link.BRepBound = true;
            Link.ExtrusionCount = 1u;
            if (Host.InstanceResolver)
            {
                const World::InstanceToken InstTok = Host.InstanceResolver(NewSlot);
                if (InstTok.QueryValid())
                {
                    if (Host.Layers != nullptr)
                    {
                        if (Host.Layers->FindAssignment(InstTok) == nullptr) (void)Host.Layers->RegisterInstance(InstTok, true, false);
                        if (ActiveLayer.QueryValid())
                        {
                            const World::InstanceToken One[1] = { InstTok };
                            (void)Host.Layers->AssignInstancesToLayer(One, ActiveLayer);
                        }
                    }
                    if (Host.Revisions != nullptr)
                    {
                        Link.Geometry = Host.Revisions->FindByInstance(InstTok);
                        if (!Link.Geometry.QueryValid()) Link.Geometry = Host.Revisions->RegisterGeometry(InstTok, 0u, 0ull);
                        (void)Host.Revisions->PublishGeometryEdit(Link.Geometry, 0u, VertexHash, 1ull);
                        (void)Host.Revisions->PublishUvEdit(Link.Geometry);
                    }
                }
            }
            LinksBySlotId[NewSlot.Identifier] = std::move(Link);
            CadSlotByStep[RB.Key] = NewSlot;
            CadStepBySlotId[NewSlot.Identifier] = RB.Key;
            NewSelections.push_back(NewSlot);
            AnyPublished = true;
        }
    }

    std::vector<OutlinerSlotToken> Condemned {};
    for (auto It = CadSlotByStep.begin(); It != CadSlotByStep.end(); )
    {
        if (LiveKeys.find(It->first) == LiveKeys.end())
        {
            if (It->second.Valid() && Host.Outliner->FindEntry(It->second) != nullptr) Condemned.push_back(It->second);
            CadStepBySlotId.erase(It->second.Identifier);
            LinksBySlotId.erase(It->second.Identifier);
            It = CadSlotByStep.erase(It);
        }
        else
        {
            ++It;
        }
    }
    if (!Condemned.empty())
    {
        if (Host.DeleteSlotsSink) Host.DeleteSlotsSink(Condemned);
        AnyPublished = true;
    }
    if (Host.LayersChangedSink) Host.LayersChangedSink();

    LastPublishedCadRevision  = Cad->Document.Revision;
    Cad->AutosaveTimer        = -1.0;
    PublishingCad             = false;
    if (AnyPublished)
    {
        ++MutationRevision;
        OverlayReading.StatusLine = "CAD · " + std::to_string(LiveKeys.size()) + " solid(s) published";
        if (Host.WorldEditedSink) Host.WorldEditedSink(1ull);
    }
    LastWorldSeedSignature = ComputeWorldSeedSignature();
    LastCadSelectionHash   = 0ull;
    if (!NewSelections.empty())
    {
        Host.Outliner->SelectSingle(NewSelections.front());
        LastOutlinerSelectionHash = 0ull;
    }
    SyncOutlinerSelectionFromCad();
    return AnyPublished;
}

bool SketchCanvasAdapter::FlushToWorld()
{
    return PublishCadDocumentToWorld();
}

void SketchCanvasAdapter::SyncCadSelectionFromOutliner()
{
    if (!Cad || !CadSeeded || Host.Outliner == nullptr || PublishingCad) return;
    uint64_t H = 1469598103934665603ull;
    for (const OutlinerSlotToken Tok : Host.Outliner->QuerySelectedTokens()) MixHashU64(H, Tok.Identifier);
    if (H == LastOutlinerSelectionHash) return;
    LastOutlinerSelectionHash = H;

    Sketcher::ClearSketcherSelection(Cad->Document);
    for (const OutlinerSlotToken Tok : Host.Outliner->QuerySelectedTokens())
    {
        if (const auto It = CadStepBySlotId.find(Tok.Identifier); It != CadStepBySlotId.end())
        {
            Sketcher::SelectSketcherName(Cad->Document, Sketcher::SketcherSelectionCategory::Body, It->second, true);
        }
    }
    LastCadSelectionHash = 0ull;
}

void SketchCanvasAdapter::SyncOutlinerSelectionFromCad()
{
    if (!Cad || !CadSeeded || Host.Outliner == nullptr || PublishingCad) return;
    const auto& Sel = Cad->Document.Selection;
    uint64_t H = 1469598103934665603ull;
    auto MixStr = [&](const std::string& S) { for (unsigned char Ch : S) MixHashU64(H, Ch); MixHashU64(H, 0xffull); };
    for (const auto& S : Sel.Bodies) MixStr(S);
    for (const auto& S : Sel.Faces)  MixStr(S);
    for (const auto& S : Sel.Edges)  MixStr(S);
    for (const auto& S : Sel.Curves) MixStr(S);
    if (H == LastCadSelectionHash) return;
    LastCadSelectionHash = H;

    std::vector<OutlinerSlotToken> Slots {};
    auto AppendBody = [&](const std::string& Key)
    {
        if (const auto It = CadSlotByStep.find(Key); It != CadSlotByStep.end() &&
            std::find(Slots.begin(), Slots.end(), It->second) == Slots.end())
        {
            Slots.push_back(It->second);
        }
    };
    for (const auto& B : Sel.Bodies) AppendBody(B);
    for (const auto& RB : Cad->Document.Regeneration.Bodies)
    {
        const auto& N = RB.Naming;
        for (const auto& F : Sel.Faces)
        {
            for (const auto& [FaceSlot, FaceName] : N.Faces) { (void)FaceSlot; if (FaceName == F) { AppendBody(RB.Key); break; } }
        }
        for (const auto& E : Sel.Edges)
        {
            for (const auto& [EdgeSlot, EdgeName] : N.Edges) { (void)EdgeSlot; if (EdgeName == E) { AppendBody(RB.Key); break; } }
        }
    }
    if (Slots.empty() && (!Sel.Bodies.empty() || !Sel.Faces.empty() || !Sel.Edges.empty())) return;
    const std::span<const OutlinerSlotToken> Current = Host.Outliner->QuerySelectedTokens();
    const bool SameSlots = Current.size() == Slots.size() &&
        std::all_of(Slots.begin(), Slots.end(), [&](OutlinerSlotToken T) {
            return std::find(Current.begin(), Current.end(), T) != Current.end();
        });
    if (SameSlots)
    {
        // Outliner already reflects these bodies: preserve CAD face/edge/vertex sub-selection without bouncing back.
        uint64_t CurH = 1469598103934665603ull;
        for (const OutlinerSlotToken Tok : Current) MixHashU64(CurH, Tok.Identifier);
        LastOutlinerSelectionHash = CurH;
        return;
    }
    if (!Slots.empty())
    {
        Host.Outliner->SelectSingle(Slots.front());
        for (std::size_t I = 1u; I < Slots.size(); ++I) Host.Outliner->SelectWithModifiers(Slots[I], false, true);
    }
    else if (Sel.Bodies.empty() && Sel.Faces.empty() && Sel.Edges.empty() && Sel.Vertices.empty() && Sel.Curves.empty())
    {
        Host.Outliner->ClearSelection();
    }
    uint64_t NewH = 1469598103934665603ull;
    for (const OutlinerSlotToken Tok : Host.Outliner->QuerySelectedTokens()) MixHashU64(NewH, Tok.Identifier);
    LastOutlinerSelectionHash = NewH;
}

void SketchCanvasAdapter::SynchronizeCadCameraFromWorld(
    const GeometricRaster::PerspectiveCameraBasis& Camera, float PaneAspect)
{
    if (!Cad) return;
    const Mathematics::Axis3D Delta = Camera.TargetPoint - Camera.CameraOrigin;
    const double Dist = std::max(1.0e-4, double(Mathematics::EvaluateLength(Delta)));
    const Mathematics::Axis3D Toward { -Delta.X / static_cast<float>(Dist), -Delta.Y / static_cast<float>(Dist), -Delta.Z / static_cast<float>(Dist) };
    Cad->Camera.Target    = { double(Camera.TargetPoint.X), double(Camera.TargetPoint.Y), double(Camera.TargetPoint.Z) };
    Cad->Camera.Distance  = Dist;
    Cad->Camera.Elevation = std::asin(std::clamp(double(Toward.Z), -1.0, 1.0));
    Cad->Camera.Azimuth   = std::atan2(double(Toward.Y), double(Toward.X));
    const double SrcAspect = double(std::max(1u, Camera.ViewportWidthPx)) / double(std::max(1u, Camera.ViewportHeightPx));
    const double DstAspect = std::max(0.05, double(PaneAspect));
    const double CropH     = std::min(1.0, SrcAspect / DstAspect);
    Cad->Camera.FieldOfView = 2.0 * std::atan(std::tan(0.5 * double(Camera.VerticalFovRadians)) * CropH);
    // Shared Vulkan camera is perspective: keep CAD's pick/overlay frame perspective-identical to the pixels on screen.
    Cad->Camera.OrthographicEnabled = false;
}

void SketchCanvasAdapter::PushCadCameraToHost()
{
    if (!Cad || Host.Bundle == nullptr) return;
    const auto& C = Cad->Camera;
    const double Ce = std::cos(C.Elevation), Se = std::sin(C.Elevation);
    const double Ca = std::cos(C.Azimuth),   Sa = std::sin(C.Azimuth);
    const Mathematics::Axis3D Target { static_cast<float>(C.Target[0]), static_cast<float>(C.Target[1]), static_cast<float>(C.Target[2]) };
    const Mathematics::Axis3D Origin = Target + Mathematics::Axis3D{
        static_cast<float>(C.Distance * Ce * Ca),
        static_cast<float>(C.Distance * Ce * Sa),
        static_cast<float>(C.Distance * Se) };
    if (Host.CameraPoseSink)
    {
        Host.CameraPoseSink(Origin, Target);
    }
    else
    {
        Host.Bundle->EditorCamera.CameraOrigin = Origin;
        Host.Bundle->EditorCamera.TargetPoint  = Target;
    }
}

bool SketchCanvasAdapter::ExecuteCadCommand(std::string_view CommandKey)
{
    EnsureCadInitialized();
    if (!CadSeeded) (void)ReseedCadDocumentFromWorld();
    const double SavedAz = Cad->Camera.Azimuth, SavedEl = Cad->Camera.Elevation, SavedDist = Cad->Camera.Distance;
    const bool Handled = Sketcher::ExecuteSketcherCommand(*Cad, CommandKey);
    Cad->Camera.OrthographicEnabled = false;
    if (std::fabs(Cad->Camera.Azimuth - SavedAz) > 1.0e-9 || std::fabs(Cad->Camera.Elevation - SavedEl) > 1.0e-9 ||
        std::fabs(Cad->Camera.Distance - SavedDist) > 1.0e-9)
    {
        PushCadCameraToHost();
    }
    (void)FlushToWorld();
    SyncOutlinerSelectionFromCad();
    return Handled;
}

bool SketchCanvasAdapter::ConfirmActiveCadSession()
{
    EnsureCadInitialized();
    if (!CadSeeded) (void)ReseedCadDocumentFromWorld();
    const bool Confirmed = Sketcher::ConfirmSketcherActiveSession(*Cad);
    (void)FlushToWorld();
    SyncOutlinerSelectionFromCad();
    return Confirmed;
}

int32_t SketchCanvasAdapter::QueryCadDebugOptionIndex() const noexcept
{
    if (!Cad) return 0;
    if (Cad->Section.ActiveCondition)  return 6;
    if (Cad->Style.XRayEnabled)        return 3;
    if (Cad->ZebraEnabled)             return 2;
    if (!Cad->Style.SurfacesEnabled && Cad->Style.EdgesEnabled) return Cad->CombsEnabled ? 5 : 1;
    if (Cad->Style.SurfacesEnabled && !Cad->Style.EdgesEnabled) return 4;
    return 0;
}

void SketchCanvasAdapter::AssignCadDebugOption(uint32_t OptionIndex)
{
    EnsureCadInitialized();
    if (!CadSeeded) (void)ReseedCadDocumentFromWorld();
    const uint32_t Ord = std::min(OptionIndex, 6u);
    (void)ExecuteCadCommand("section-off");
    (void)ExecuteCadCommand(Ord == 3u ? "xray-on" : "xray-off");
    (void)ExecuteCadCommand(Ord == 2u ? "zebra-on" : "zebra-off");
    if (Ord == 6u) (void)ExecuteCadCommand("section-on");
    Cad->Style.SurfacesEnabled = (Ord != 1u && Ord != 5u);
    Cad->Style.EdgesEnabled    = (Ord != 2u && Ord != 4u);
    Cad->CombsEnabled          = (Ord == 5u);
    ++MutationRevision;
}

void SketchCanvasAdapter::PresentHostedInspector(double DeltaSeconds, bool DeckConsumedShortcut)
{
    EnsureCadInitialized();
    SynchronizeFromWorld();
    if (ImGui::GetCurrentContext() == nullptr) return;
    Cad->ToolDeckShortcutConsumed = DeckConsumedShortcut;
    Sketcher::BeginSketcherHostedFrame(*Cad);
    Sketcher::DrawSketcherInspectorPanel(*Cad);
    Sketcher::EndSketcherHostedFrame(*Cad, DeltaSeconds, true, true);
    Cad->Camera.OrthographicEnabled = false;
    Cad->AutosaveTimer = -1.0;
    (void)FlushToWorld();
    SyncOutlinerSelectionFromCad();
}

void SketchCanvasAdapter::RequestNativeConstructMenu() noexcept
{
    EnsureCadInitialized();
    Cad->ConstructMenuAtPointer = false;
    Cad->ConstructMenuRequest   = true;
}

bool SketchCanvasAdapter::PresentHostedConstructPopup(ImVec2 AnchorScreenPos)
{
    EnsureCadInitialized();
    if (ImGui::GetCurrentContext() == nullptr) return false;
    const bool Open = Sketcher::DrawSketcherConstructPopup(*Cad, AnchorScreenPos);
    (void)FlushToWorld();
    SyncOutlinerSelectionFromCad();
    return Open;
}


bool SketchCanvasAdapter::SelectCadTopFaceOfSlot(OutlinerSlotToken Slot, bool AlsoBoundaryEdges)
{
    EnsureCadInitialized();
    if (!CadSeeded) (void)ReseedCadDocumentFromWorld();
    if (!Cad || Cad->Document.Partition == nullptr) return false;
    const auto StepIt = CadStepBySlotId.find(Slot.Identifier);
    if (StepIt == CadStepBySlotId.end()) return false;
    const auto RB = std::find_if(
        Cad->Document.Regeneration.Bodies.begin(), Cad->Document.Regeneration.Bodies.end(),
        [&](const Parametric::RegeneratedBody& B) { return B.Key == StepIt->second; });
    if (RB == Cad->Document.Regeneration.Bodies.end()) return false;

    const auto& Part = *Cad->Document.Partition;
    if (!Part.Bodies.Authenticate(RB->Body)) return false;
    const Parametric::BodyInventory Inv = Part.CollectInventory(RB->Body);
    Parametric::FaceToken BestFace {};
    double BestTopZ = -1.0e30;
    for (const Parametric::FaceToken Face : Inv.Faces)
    {
        const Parametric::FaceDomain Domain = Parametric::DescribeFaceDomain(Part, Face);
        if (!std::holds_alternative<Parametric::PlaneSurface>(Domain.Surface)) continue;
        const Vector2 MidUv { 0.5 * (Domain.Window.Low.X + Domain.Window.High.X), 0.5 * (Domain.Window.Low.Y + Domain.Window.High.Y) };
        const double Sense = (Domain.Sense == Parametric::Orientation::Forward) ? 1.0 : -1.0;
        const Vector3 N = Parametric::EvaluateSurfaceNormal(Domain.Surface, MidUv) * Sense;
        if (N.Z > 0.95 && Domain.BoundsHigh.Z > BestTopZ)
        {
            BestTopZ = Domain.BoundsHigh.Z;
            BestFace = Face;
        }
    }
    if (!BestFace.PresentCondition()) return false;
    const auto NameIt = RB->Naming.Faces.find(BestFace.Slot);
    if (NameIt == RB->Naming.Faces.end()) return false;

    Sketcher::ClearSketcherSelection(Cad->Document);
    Sketcher::SelectSketcherName(Cad->Document, Sketcher::SketcherSelectionCategory::Face, NameIt->second, false, RB->Key);
    if (AlsoBoundaryEdges)
    {
        Cad->Document.Selection.Faces.clear();
        std::set<uint32_t> SeenEdges {};
        for (const Parametric::LoopToken Loop : Part.Faces.Resolve(BestFace).Loops)
        {
            Part.EnumerateLoopFins(Loop, [&](Parametric::FinToken Fin)
            {
                const Parametric::EdgeToken Edge = Part.Fins.Resolve(Fin).Edge;
                if (!Edge.PresentCondition() || !SeenEdges.insert(Edge.Slot).second) return;
                if (const auto EN = RB->Naming.Edges.find(Edge.Slot); EN != RB->Naming.Edges.end())
                {
                    Sketcher::SelectSketcherName(Cad->Document, Sketcher::SketcherSelectionCategory::Edge, EN->second, true, RB->Key);
                }
            });
        }
    }
    Cad->PickMode = AlsoBoundaryEdges ? Sketcher::SketcherPickMode::Edge : Sketcher::SketcherPickMode::Face;
    LastCadSelectionHash = 0ull;
    return true;
}

bool SketchCanvasAdapter::QueryCadHasGeometry() const noexcept
{
    if (!Cad) return false;
    return Cad->Document.Summary.PresentCondition || !Cad->Document.Regeneration.Curves.empty() || !Cad->Scene.Faces.empty();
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
    if (Group == "sketch" || Group == "navigate")
    {
        if (Tool == "combs") return Cad != nullptr && (!Cad->Document.Regeneration.Curves.empty() || !Cad->FocusedStep.empty());
        return true;
    }
    if (Group == "edit" && (Tool == "measure" || Tool == "section" || Tool == "xray"))
    {
        return true;
    }
    return QueryCadHasGeometry();
}

void SketchCanvasAdapter::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive) || Directive.Tool == nullptr) return;
    EnsureCadInitialized();
    if (!CadSeeded) (void)ReseedCadDocumentFromWorld();
    const std::string_view Group = Directive.Group->Key;
    const std::string_view Tool  = Directive.Tool->Key;

    if (Directive.Tool->Mode == ToolDeckToolMode::Toggle)
    {
        bool Current = false;
        if      (Tool == "measure") Current = Cad->Measure.ActiveCondition;
        else if (Tool == "section") Current = Cad->Section.ActiveCondition;
        else if (Tool == "xray")    Current = Cad->Style.XRayEnabled;
        else if (Tool == "grid")    Current = Cad->Style.GridEnabled;
        else if (Tool == "combs")   Current = Cad->CombsEnabled;
        if (Current == Directive.ToggleOn) return;
    }

    if (Group == "sketch")
    {
        ActiveToolKey = std::string(Tool);
        if      (Tool == "rectangle") ActiveSketchShape = SketchProfileShape::Rectangle;
        else if (Tool == "circle")    ActiveSketchShape = SketchProfileShape::Circle;
        else if (Tool == "polygon")   ActiveSketchShape = SketchProfileShape::Polygon;
        else                          ActiveSketchShape = SketchProfileShape::None;
    }
    if (Tool == "grid")    GridOverlayEnabled   = !GridOverlayEnabled;
    if (Tool == "measure") MeasureToggleEnabled = !MeasureToggleEnabled;
    if (Tool == "section") SectionToggleEnabled = !SectionToggleEnabled;
    if (Tool == "xray")    XrayToggleEnabled    = !XrayToggleEnabled;

    (void)ExecuteCadCommand(Tool);
    ++MutationRevision;
}

void SketchCanvasAdapter::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "Sketcher") return;
    EnsureCadInitialized();
    if (!CadSeeded) (void)ReseedCadDocumentFromWorld();

    std::string_view Exclusive = "sketch/select";
    if (Cad->Drawing.ActiveCondition)
    {
        using Cat = Sketcher::SketcherDrawingCategory;
        switch (Cad->Drawing.Kind)
        {
            case Cat::Line:      Exclusive = "sketch/line"; break;
            case Cat::Rectangle: Exclusive = "sketch/rectangle"; break;
            case Cat::Circle:    Exclusive = "sketch/circle"; break;
            case Cat::Arc:       Exclusive = "sketch/arc"; break;
            case Cat::Curve:     Exclusive = "sketch/spline"; break;
            case Cat::Polygon:   Exclusive = "sketch/polygon"; break;
            default: break;
        }
    }
    else if ((Cad->Gizmo.Modes & (GizmoTranslate | GizmoRotate | GizmoScale)) == GizmoTranslate) Exclusive = "transform/move";
    else if ((Cad->Gizmo.Modes & (GizmoTranslate | GizmoRotate | GizmoScale)) == GizmoRotate)    Exclusive = "transform/rotate";
    else if ((Cad->Gizmo.Modes & (GizmoTranslate | GizmoRotate | GizmoScale)) == GizmoScale)     Exclusive = "transform/scale";

    if (Exclusive != LastPushedExclusiveTool)
    {
        const std::size_t Slash = Exclusive.find('/');
        if (Slash != std::string_view::npos)
        {
            Deck.SelectActiveTool(Exclusive.substr(0u, Slash), Exclusive.substr(Slash + 1u));
        }
        LastPushedExclusiveTool = std::string(Exclusive);
    }

    GridOverlayEnabled   = Cad->Style.GridEnabled;
    MeasureToggleEnabled = Cad->Measure.ActiveCondition;
    SectionToggleEnabled = Cad->Section.ActiveCondition;
    XrayToggleEnabled    = Cad->Style.XRayEnabled;
    Deck.AssignToolToggle("edit", "measure", Cad->Measure.ActiveCondition);
    Deck.AssignToolToggle("edit", "section", Cad->Section.ActiveCondition);
    Deck.AssignToolToggle("edit", "xray",    Cad->Style.XRayEnabled);
    Deck.AssignToolToggle("navigate", "grid",  Cad->Style.GridEnabled);
    Deck.AssignToolToggle("navigate", "combs", Cad->CombsEnabled);

    ToolShelfExternalReading ExtReading {};
    const uint32_t Modes = Cad->Gizmo.Modes & (GizmoTranslate | GizmoRotate | GizmoScale);
    ExtReading.GizmoModeOrdinal = Modes == GizmoTranslate ? 1 : Modes == GizmoRotate ? 2 : Modes == GizmoScale ? 3 : 0;
    ExtReading.ActiveDebugOrdinal = QueryCadDebugOptionIndex();
    Deck.ApplyExternalReading(ExtReading);
}

} // namespace Frontier::Workspaces::Shared
