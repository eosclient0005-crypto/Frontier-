/*============================================================================================================================================
                                                    SHAREDLAYERSURFACEOPS.CPP
============================================================================================================================================*/

#include "Engine/Workspaces/Shared/SharedLayerSurfaceOps.h"
#include "Engine/Components/Panes/OutlinerPanel.h"

#include <algorithm>
#include <cmath>
#include <limits>

namespace Frontier::Workspaces::Shared
{

namespace
{

[[nodiscard]] Mathematics::Axis3D QueryInstanceScale(const GeometricRaster::RigidClusterInstance& Inst) noexcept
{
    return {
        std::max(1.0e-6f, std::fabs(Inst.UniformScale * Inst.NonUniformScale.X)),
        std::max(1.0e-6f, std::fabs(Inst.UniformScale * Inst.NonUniformScale.Y)),
        std::max(1.0e-6f, std::fabs(Inst.UniformScale * Inst.NonUniformScale.Z)),
    };
}

[[nodiscard]] Mathematics::Axis3D QueryInstanceEuler(const GeometricRaster::RigidClusterInstance& Inst) noexcept
{
    return { Inst.RotationXDegrees, Inst.RotationYDegrees, Inst.RotationZDegrees };
}

struct LoopCornerSample
{
    uint32_t            VertexIndex = 0u;
    Mathematics::UVAxes Uv          {};
};

[[nodiscard]] bool IntersectTriangleLocal(
    Mathematics::Axis3D Orig,
    Mathematics::Axis3D Dir,
    Mathematics::Axis3D V0,
    Mathematics::Axis3D V1,
    Mathematics::Axis3D V2,
    float               MaxT,
    float&              OutT,
    float&              OutW1,
    float&              OutW2) noexcept
{
    const Mathematics::Axis3D E1 = V1 - V0;
    const Mathematics::Axis3D E2 = V2 - V0;
    const Mathematics::Axis3D P  = Mathematics::EvaluateCross(Dir, E2);
    const float Det = Mathematics::EvaluateDot(E1, P);
    if (std::fabs(Det) < 1.0e-10f)
    {
        return false;
    }
    const float InvDet = 1.0f / Det;
    const Mathematics::Axis3D T = Orig - V0;
    const float W1 = Mathematics::EvaluateDot(T, P) * InvDet;
    if (W1 < -1.0e-5f || W1 > 1.0f + 1.0e-5f)
    {
        return false;
    }
    const Mathematics::Axis3D Q = Mathematics::EvaluateCross(T, E1);
    const float W2 = Mathematics::EvaluateDot(Dir, Q) * InvDet;
    if (W2 < -1.0e-5f || W1 + W2 > 1.0f + 1.0e-5f)
    {
        return false;
    }
    const float HitT = Mathematics::EvaluateDot(E2, Q) * InvDet;
    if (HitT <= 1.0e-4f || HitT >= MaxT)
    {
        return false;
    }
    OutT  = HitT;
    OutW1 = W1;
    OutW2 = W2;
    return true;
}

[[nodiscard]] bool IntersectLocalAabb(
    Mathematics::Axis3D Orig, Mathematics::Axis3D Dir, Mathematics::Axis3D Half, float MaxT) noexcept
{
    float TMin = 1.0e-4f;
    float TMax = MaxT;
    const float O[3] = { Orig.X, Orig.Y, Orig.Z };
    const float D[3] = { Dir.X,  Dir.Y,  Dir.Z  };
    const float H[3] = { std::max(1.0e-4f, Half.X), std::max(1.0e-4f, Half.Y), std::max(1.0e-4f, Half.Z) };
    for (int A = 0; A < 3; ++A)
    {
        if (std::fabs(D[A]) < 1.0e-8f)
        {
            if (O[A] < -H[A] || O[A] > H[A]) return false;
            continue;
        }
        float T0 = (-H[A] - O[A]) / D[A];
        float T1 = ( H[A] - O[A]) / D[A];
        if (T0 > T1) std::swap(T0, T1);
        TMin = std::max(TMin, T0);
        TMax = std::min(TMax, T1);
        if (TMin > TMax) return false;
    }
    return true;
}

[[nodiscard]] Mathematics::Axis3D QueryFaceGeometricNormal(
    const GeometrySpace::PolygonNetwork& Net, std::span<const LoopCornerSample> Loop) noexcept
{
    if (Loop.size() < 3u) return { 0.0f, 0.0f, 1.0f };
    const Mathematics::Axis3D A = Net.Vertices[Loop[0].VertexIndex].Axes;
    const Mathematics::Axis3D B = Net.Vertices[Loop[1].VertexIndex].Axes;
    const Mathematics::Axis3D C = Net.Vertices[Loop[2].VertexIndex].Axes;
    return Mathematics::NormalizeAxis(Mathematics::EvaluateCross(B - A, C - A), { 0.0f, 0.0f, 1.0f });
}

} // namespace

const OutlinerRecordEntry* FindOutlinerEntry(const WorkspaceCanvasHostContext& Host, OutlinerSlotToken Slot) noexcept
{
    return (Host.Outliner != nullptr && Slot.Valid()) ? Host.Outliner->FindEntry(Slot) : nullptr;
}

World::GeometryInstanceToken EnsureGeometryRevisionToken(
    const WorkspaceCanvasHostContext& Host, World::InstanceToken Instance)
{
    if (Host.Revisions == nullptr || !Instance.QueryValid())
    {
        return {};
    }
    World::GeometryInstanceToken Tok = Host.Revisions->FindByInstance(Instance);
    if (!Tok.QueryValid())
    {
        Tok = Host.Revisions->RegisterGeometry(Instance, 0u, 0ull);
    }
    return Tok;
}

std::vector<ActiveLayerGeometrySlice> CollectActiveLayerGeometry(
    const WorkspaceCanvasHostContext& Host,
    World::WorkspaceAccessBit         Bit,
    bool                              IncludeGroundPlane)
{
    std::vector<ActiveLayerGeometrySlice> Out {};
    if (Host.Bundle == nullptr || Host.Outliner == nullptr || Host.Layers == nullptr || !Host.InstanceResolver)
    {
        return Out;
    }
    const OutlinerSlotToken PrimarySlot = Host.Outliner->QueryPrimarySelection();
    for (std::size_t ObjIdx = 0u; ObjIdx < Host.Bundle->Objects.size(); ++ObjIdx)
    {
        const GeometricRaster::ShowcaseWorldAssetEntry& Obj = Host.Bundle->Objects[ObjIdx];
        if (!Obj.SlotToken.Valid() || Obj.ClusterInstanceIndex >= Host.Bundle->Scene.ClusterInstances.size())
        {
            continue;
        }
        if (!IncludeGroundPlane && Obj.StableIdentifier == "ground-plane")
        {
            continue;
        }
        if (!Host.Outliner->QueryWorkspaceRenderVisibility(Obj.SlotToken))
        {
            continue;
        }
        const World::InstanceToken Inst = Host.InstanceResolver(Obj.SlotToken);
        if (!Inst.QueryValid() || !Host.Layers->VerifyInstanceInActiveReading(Inst, Bit))
        {
            continue;
        }
        ActiveLayerGeometrySlice Slice {};
        Slice.ObjectIndex          = ObjIdx;
        Slice.Slot                 = Obj.SlotToken;
        Slice.Instance             = Inst;
        Slice.Geometry             = EnsureGeometryRevisionToken(Host, Inst);
        Slice.ClusterInstanceIndex = Obj.ClusterInstanceIndex;
        Slice.PrimarySelected      = (Obj.SlotToken == PrimarySlot);
        Out.push_back(Slice);
    }
    std::stable_sort(Out.begin(), Out.end(), [](const ActiveLayerGeometrySlice& A, const ActiveLayerGeometrySlice& B) noexcept
    {
        if (A.PrimarySelected != B.PrimarySelected) return A.PrimarySelected;
        return A.ObjectIndex < B.ObjectIndex;
    });
    return Out;
}

Mathematics::Axis3D TransformLocalPointToWorld(
    const GeometricRaster::RigidClusterInstance& Inst, Mathematics::Axis3D Local) noexcept
{
    const Mathematics::Axis3D S = QueryInstanceScale(Inst);
    const Mathematics::Axis3D Scaled { Local.X * S.X, Local.Y * S.Y, Local.Z * S.Z };
    return Inst.WorldTranslation + Mathematics::RotateVectorByEulerZyxDegrees(Scaled, QueryInstanceEuler(Inst));
}

Mathematics::Axis3D TransformWorldPointToLocal(
    const GeometricRaster::RigidClusterInstance& Inst, Mathematics::Axis3D World) noexcept
{
    const Mathematics::Axis3D S = QueryInstanceScale(Inst);
    const Mathematics::Axis3D Unrot =
        Mathematics::InverseRotateVectorByEulerZyxDegrees(World - Inst.WorldTranslation, QueryInstanceEuler(Inst));
    return { Unrot.X / S.X, Unrot.Y / S.Y, Unrot.Z / S.Z };
}

Mathematics::Axis3D TransformLocalDirectionToWorld(
    const GeometricRaster::RigidClusterInstance& Inst, Mathematics::Axis3D LocalDir) noexcept
{
    const Mathematics::Axis3D S = QueryInstanceScale(Inst);
    return Mathematics::RotateVectorByEulerZyxDegrees(
        { LocalDir.X * S.X, LocalDir.Y * S.Y, LocalDir.Z * S.Z }, QueryInstanceEuler(Inst));
}

GeometrySpace::PolygonNetwork TransformNetworkBetweenInstances(
    const GeometrySpace::PolygonNetwork&         Source,
    const GeometricRaster::RigidClusterInstance& SourceInst,
    const GeometricRaster::RigidClusterInstance& TargetInst)
{
    GeometrySpace::PolygonNetwork Out = Source;
    const Mathematics::Axis3D SrcS = QueryInstanceScale(SourceInst);
    const Mathematics::Axis3D DstS = QueryInstanceScale(TargetInst);
    const Mathematics::Axis3D SrcE = QueryInstanceEuler(SourceInst);
    const Mathematics::Axis3D DstE = QueryInstanceEuler(TargetInst);
    for (GeometrySpace::Vertex& V : Out.Vertices)
    {
        const Mathematics::Axis3D Scaled { V.Axes.X * SrcS.X, V.Axes.Y * SrcS.Y, V.Axes.Z * SrcS.Z };
        const Mathematics::Axis3D World  = SourceInst.WorldTranslation + Mathematics::RotateVectorByEulerZyxDegrees(Scaled, SrcE);
        const Mathematics::Axis3D Local  = Mathematics::InverseRotateVectorByEulerZyxDegrees(World - TargetInst.WorldTranslation, DstE);
        V.Axes = { Local.X / DstS.X, Local.Y / DstS.Y, Local.Z / DstS.Z };

        const Mathematics::Axis3D NScaled { V.Normal.X / SrcS.X, V.Normal.Y / SrcS.Y, V.Normal.Z / SrcS.Z };
        const Mathematics::Axis3D NWorld  = Mathematics::RotateVectorByEulerZyxDegrees(NScaled, SrcE);
        const Mathematics::Axis3D NLocal  = Mathematics::InverseRotateVectorByEulerZyxDegrees(NWorld, DstE);
        V.Normal = Mathematics::NormalizeAxis({ NLocal.X * DstS.X, NLocal.Y * DstS.Y, NLocal.Z * DstS.Z }, { 0.0f, 0.0f, 1.0f });
    }
    Out.RecomputeNormals();
    return Out;
}

void AppendNetworkIntoCombined(
    const GeometrySpace::PolygonNetwork& Src,
    GeometrySpace::PolygonNetwork&       InOutCombined,
    uint16_t                             GroupOrdinal)
{
    const uint32_t VertBase = static_cast<uint32_t>(InOutCombined.Vertices.size());
    for (const GeometrySpace::Vertex& V : Src.Vertices)
    {
        (void)InOutCombined.AppendVertex(V.Axes);
        InOutCombined.Vertices.back().Normal = V.Normal;
    }
    std::vector<uint32_t>            LoopVerts {};
    std::vector<Mathematics::UVAxes> LoopUvs   {};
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
            LoopUvs.push_back(Src.Edges[CurEdge].ParameterUV);
            CurEdge = Src.Edges[CurEdge].NextEdgeIndex;
        }
        if (LoopVerts.size() >= 3u)
        {
            (void)InOutCombined.AppendFace(LoopVerts, LoopUvs, Poly.Shading, 0u, GroupOrdinal);
        }
    }
}

SurfaceRayHitReading RaycastActiveLayerGeometry(
    const WorkspaceCanvasHostContext&              Host,
    World::WorkspaceAccessBit                      Bit,
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    float                                          NormalizedU,
    float                                          NormalizedV,
    OutlinerSlotToken                              RestrictToSlot)
{
    SurfaceRayHitReading Best {};
    if (Host.Bundle == nullptr)
    {
        return Best;
    }
    Mathematics::Axis3D RayO {}, RayD {};
    GeometricRaster::BuildShowcaseCameraRay(Camera, NormalizedU, NormalizedV, RayO, RayD);
    float BestT = std::numeric_limits<float>::max();

    const auto Slices = CollectActiveLayerGeometry(Host, Bit, Bit == World::WorkspaceAccessBit::Scene);
    std::vector<LoopCornerSample> Loop {};
    for (const ActiveLayerGeometrySlice& Slice : Slices)
    {
        if (RestrictToSlot.Valid() && Slice.Slot != RestrictToSlot)
        {
            continue;
        }
        const auto& Inst = Host.Bundle->Scene.ClusterInstances[Slice.ClusterInstanceIndex];
        const auto* Geom = GeometricRaster::ResolveShowcaseGeometryAsset(*Host.Bundle, Inst);
        if (Geom == nullptr || Geom->Network.Faces.empty())
        {
            continue;
        }
        const GeometrySpace::PolygonNetwork& Net = Geom->Network;
        const Mathematics::Axis3D S = QueryInstanceScale(Inst);
        const Mathematics::Axis3D E = QueryInstanceEuler(Inst);
        const Mathematics::Axis3D UnrotO = Mathematics::InverseRotateVectorByEulerZyxDegrees(RayO - Inst.WorldTranslation, E);
        const Mathematics::Axis3D UnrotD = Mathematics::InverseRotateVectorByEulerZyxDegrees(RayD, E);
        const Mathematics::Axis3D LocalO { UnrotO.X / S.X, UnrotO.Y / S.Y, UnrotO.Z / S.Z };
        const Mathematics::Axis3D LocalD { UnrotD.X / S.X, UnrotD.Y / S.Y, UnrotD.Z / S.Z };
        if (!IntersectLocalAabb(LocalO, LocalD, Inst.LocalHalfExtents, BestT))
        {
            continue;
        }

        for (uint32_t FaceIdx = 0u; FaceIdx < Net.Faces.size(); ++FaceIdx)
        {
            const GeometrySpace::Face& Poly = Net.Faces[FaceIdx];
            if (Poly.CornerCount < 3u || Poly.BoundaryLoopEdgeIndex >= Net.Edges.size())
            {
                continue;
            }
            Loop.clear();
            uint32_t CurEdge = Poly.BoundaryLoopEdgeIndex;
            for (uint16_t K = 0u; K < Poly.CornerCount && CurEdge < Net.Edges.size(); ++K)
            {
                const auto& Edge = Net.Edges[CurEdge];
                Loop.push_back({ Edge.OriginVertexIndex, Edge.ParameterUV });
                CurEdge = Edge.NextEdgeIndex;
            }
            if (Loop.size() < 3u) continue;

            const Mathematics::Axis3D P0 = Net.Vertices[Loop[0].VertexIndex].Axes;
            for (std::size_t K = 1u; K + 1u < Loop.size(); ++K)
            {
                const Mathematics::Axis3D P1 = Net.Vertices[Loop[K].VertexIndex].Axes;
                const Mathematics::Axis3D P2 = Net.Vertices[Loop[K + 1u].VertexIndex].Axes;
                float HitT = 0.0f, W1 = 0.0f, W2 = 0.0f;
                if (!IntersectTriangleLocal(LocalO, LocalD, P0, P1, P2, BestT, HitT, W1, W2))
                {
                    continue;
                }
                BestT = HitT;
                const float W0 = 1.0f - W1 - W2;
                Best.Hit            = true;
                Best.ObjectIndex    = Slice.ObjectIndex;
                Best.Slot           = Slice.Slot;
                Best.DistanceMeters = HitT;
                Best.FaceIndex      = FaceIdx;
                Best.LocalPosition  = LocalO + LocalD * HitT;
                Best.WorldPosition  = RayO + RayD * HitT;
                Best.Uv = {
                    Loop[0].Uv.U * W0 + Loop[K].Uv.U * W1 + Loop[K + 1u].Uv.U * W2,
                    Loop[0].Uv.V * W0 + Loop[K].Uv.V * W1 + Loop[K + 1u].Uv.V * W2,
                };
                const Mathematics::Axis3D N0 = Net.Vertices[Loop[0].VertexIndex].Normal;
                const Mathematics::Axis3D N1 = Net.Vertices[Loop[K].VertexIndex].Normal;
                const Mathematics::Axis3D N2 = Net.Vertices[Loop[K + 1u].VertexIndex].Normal;
                Mathematics::Axis3D LocalN = N0 * W0 + N1 * W1 + N2 * W2;
                if (Mathematics::EvaluateDot(LocalN, LocalN) < 1.0e-10f)
                {
                    LocalN = QueryFaceGeometricNormal(Net, Loop);
                }
                LocalN = Mathematics::NormalizeAxis(LocalN, { 0.0f, 0.0f, 1.0f });
                const Mathematics::Axis3D WorldN = Mathematics::NormalizeAxis(
                    Mathematics::RotateVectorByEulerZyxDegrees({ LocalN.X / S.X, LocalN.Y / S.Y, LocalN.Z / S.Z }, E),
                    { 0.0f, 0.0f, 1.0f });
                Best.WorldNormal = (Mathematics::EvaluateDot(WorldN, RayD) > 0.0f) ? (WorldN * -1.0f) : WorldN;
            }
        }
    }
    return Best;
}

void RasterizeUvSurfaceSlice(
    const GeometrySpace::PolygonNetwork& Network,
    uint32_t                             ResolutionPx,
    const UvTexelEvaluator&              Evaluate,
    const uint8_t                        FallbackRgba[4],
    std::vector<uint8_t>&                OutRgba8,
    uint32_t                             GutterPixels)
{
    const std::size_t TexelCount = static_cast<std::size_t>(ResolutionPx) * ResolutionPx;
    OutRgba8.resize(TexelCount * 4u);
    for (std::size_t I = 0u; I < TexelCount; ++I)
    {
        std::copy_n(FallbackRgba, 4u, OutRgba8.data() + I * 4u);
    }
    if (ResolutionPx < 2u || !Evaluate)
    {
        return;
    }
    std::vector<uint8_t> Covered(TexelCount, 0u);
    std::vector<LoopCornerSample> Loop {};
    const float ResF = static_cast<float>(ResolutionPx);

    for (const GeometrySpace::Face& Poly : Network.Faces)
    {
        if (Poly.CornerCount < 3u || Poly.BoundaryLoopEdgeIndex >= Network.Edges.size())
        {
            continue;
        }
        Loop.clear();
        uint32_t CurEdge = Poly.BoundaryLoopEdgeIndex;
        for (uint16_t K = 0u; K < Poly.CornerCount && CurEdge < Network.Edges.size(); ++K)
        {
            const auto& Edge = Network.Edges[CurEdge];
            Loop.push_back({ Edge.OriginVertexIndex, Edge.ParameterUV });
            CurEdge = Edge.NextEdgeIndex;
        }
        if (Loop.size() < 3u) continue;

        const Mathematics::Axis3D GeomN = QueryFaceGeometricNormal(Network, Loop);
        const Mathematics::Axis3D P0 = Network.Vertices[Loop[0].VertexIndex].Axes;
        const Mathematics::Axis3D N0 = Network.Vertices[Loop[0].VertexIndex].Normal;
        for (std::size_t K = 1u; K + 1u < Loop.size(); ++K)
        {
            const float U0 = Loop[0].Uv.U;
            const float V0 = Loop[0].Uv.V;
            float U1 = Loop[K].Uv.U;
            float V1 = Loop[K].Uv.V;
            float U2 = Loop[K + 1u].Uv.U;
            float V2 = Loop[K + 1u].Uv.V;
            U1 += std::round(U0 - U1);
            V1 += std::round(V0 - V1);
            U2 += std::round(U0 - U2);
            V2 += std::round(V0 - V2);
            const float MinU = std::min({ U0, U1, U2 });
            const float MinV = std::min({ V0, V1, V2 });
            const float MaxU = std::max({ U0, U1, U2 });
            const float MaxV = std::max({ V0, V1, V2 });
            if (MaxU - MinU > 0.9995f || MaxV - MinV > 0.9995f)
            {
                continue; // Wrap seam larger than one tile: adjacent fan/unwrapped triangle owns the texels.
            }
            const float TileU = std::floor(MinU + 1.0e-4f);
            const float TileV = std::floor(MinV + 1.0e-4f);
            const float U0L = (U0 - TileU) * ResF;
            const float V0L = (V0 - TileV) * ResF;
            const float U1L = (U1 - TileU) * ResF;
            const float V1L = (V1 - TileV) * ResF;
            const float U2L = (U2 - TileU) * ResF;
            const float V2L = (V2 - TileV) * ResF;
            float Area = (U1L - U0L) * (V2L - V0L) - (U2L - U0L) * (V1L - V0L);
            if (std::fabs(Area) < 1.0e-7f) continue;
            const float Sign = (Area > 0.0f) ? 1.0f : -1.0f;
            Area *= Sign;
            const float InvArea = 1.0f / Area;

            const int32_t MinX = std::max(0, static_cast<int32_t>(std::floor(std::min({ U0L, U1L, U2L }))));
            const int32_t MaxX = std::min(static_cast<int32_t>(ResolutionPx) - 1, static_cast<int32_t>(std::ceil(std::max({ U0L, U1L, U2L }))));
            const int32_t MinY = std::max(0, static_cast<int32_t>(std::floor(std::min({ V0L, V1L, V2L }))));
            const int32_t MaxY = std::min(static_cast<int32_t>(ResolutionPx) - 1, static_cast<int32_t>(std::ceil(std::max({ V0L, V1L, V2L }))));

            const Mathematics::Axis3D P1 = Network.Vertices[Loop[K].VertexIndex].Axes;
            const Mathematics::Axis3D P2 = Network.Vertices[Loop[K + 1u].VertexIndex].Axes;
            const Mathematics::Axis3D N1 = Network.Vertices[Loop[K].VertexIndex].Normal;
            const Mathematics::Axis3D N2 = Network.Vertices[Loop[K + 1u].VertexIndex].Normal;

            for (int32_t Y = MinY; Y <= MaxY; ++Y)
            {
                const float Py = static_cast<float>(Y) + 0.5f;
                for (int32_t X = MinX; X <= MaxX; ++X)
                {
                    const float Px = static_cast<float>(X) + 0.5f;
                    const float E0 = ((U1L - Px) * (V2L - Py) - (U2L - Px) * (V1L - Py)) * Sign;
                    const float E1 = ((U2L - Px) * (V0L - Py) - (U0L - Px) * (V2L - Py)) * Sign;
                    const float E2 = ((U0L - Px) * (V1L - Py) - (U1L - Px) * (V0L - Py)) * Sign;
                    if (E0 < -1.0e-4f || E1 < -1.0e-4f || E2 < -1.0e-4f)
                    {
                        continue;
                    }
                    const float W0 = E0 * InvArea;
                    const float W1 = E1 * InvArea;
                    const float W2 = E2 * InvArea;
                    const std::size_t Texel = static_cast<std::size_t>(Y) * ResolutionPx + static_cast<std::size_t>(X);
                    Mathematics::Axis3D LocalN = N0 * W0 + N1 * W1 + N2 * W2;
                    LocalN = (Mathematics::EvaluateDot(LocalN, LocalN) > 1.0e-10f)
                        ? Mathematics::NormalizeAxis(LocalN, GeomN)
                        : GeomN;
                    const float FullU = TileU + (U0 * W0 + U1 * W1 + U2 * W2 - TileU);
                    const float FullV = TileV + (V0 * W0 + V1 * W1 + V2 * W2 - TileV);
                    Evaluate(
                        FullU - std::floor(FullU),
                        FullV - std::floor(FullV),
                        P0 * W0 + P1 * W1 + P2 * W2,
                        LocalN,
                        OutRgba8.data() + Texel * 4u);
                    Covered[Texel] = 1u;
                }
            }
        }
    }

    // Ring gutter dilation so bilinear taps & mip reduction never sample fallback background across UV seams.
    std::vector<uint8_t> NextCovered = Covered;
    std::vector<uint8_t> NextRgba    = OutRgba8;
    const uint32_t Rings = std::min(GutterPixels, ResolutionPx / 2u);
    for (uint32_t R = 0u; R < Rings; ++R)
    {
        bool AnyFilled = false;
        for (uint32_t Y = 0u; Y < ResolutionPx; ++Y)
        {
            for (uint32_t X = 0u; X < ResolutionPx; ++X)
            {
                const std::size_t Idx = static_cast<std::size_t>(Y) * ResolutionPx + X;
                if (Covered[Idx] != 0u) continue;
                uint32_t Sum[4] = { 0u, 0u, 0u, 0u };
                uint32_t Count  = 0u;
                for (int32_t DY = -1; DY <= 1; ++DY)
                {
                    const int32_t NY = static_cast<int32_t>(Y) + DY;
                    if (NY < 0 || NY >= static_cast<int32_t>(ResolutionPx)) continue;
                    for (int32_t DX = -1; DX <= 1; ++DX)
                    {
                        if (DX == 0 && DY == 0) continue;
                        const int32_t NX = static_cast<int32_t>(X) + DX;
                        if (NX < 0 || NX >= static_cast<int32_t>(ResolutionPx)) continue;
                        const std::size_t NIdx = static_cast<std::size_t>(NY) * ResolutionPx + static_cast<std::size_t>(NX);
                        if (Covered[NIdx] == 0u) continue;
                        for (uint32_t C = 0u; C < 4u; ++C) Sum[C] += OutRgba8[NIdx * 4u + C];
                        ++Count;
                    }
                }
                if (Count > 0u)
                {
                    for (uint32_t C = 0u; C < 4u; ++C)
                    {
                        NextRgba[Idx * 4u + C] = static_cast<uint8_t>((Sum[C] + Count / 2u) / Count);
                    }
                    NextCovered[Idx] = 1u;
                    AnyFilled = true;
                }
            }
        }
        if (!AnyFilled) break;
        Covered.swap(NextCovered);
        OutRgba8.swap(NextRgba);
    }
}

MaterialSpace::SurfaceMaterial QueryShowcaseObjectMaterial(
    const GeometricRaster::ShowcaseWorldSceneBundle& Bundle, std::size_t ObjectIndex)
{
    if (ObjectIndex < Bundle.Objects.size())
    {
        const uint16_t Slot = Bundle.Objects[ObjectIndex].MaterialSlot;
        if (Slot < Bundle.Scene.MaterialRegister.QuerySlotCount())
        {
            return Bundle.Scene.MaterialRegister.InspectAuthoredMaterial(Slot);
        }
    }
    return {};
}

bool AssignShowcaseObjectMaterialFast(
    GeometricRaster::ShowcaseWorldSceneBundle& Bundle,
    OutlinerPanel*                             OptionalOutliner,
    std::size_t                                ObjectIndex,
    const MaterialSpace::SurfaceMaterial&      NextMaterial)
{
    if (ObjectIndex >= Bundle.Objects.size())
    {
        return false;
    }
    GeometricRaster::ShowcaseWorldAssetEntry& Obj = Bundle.Objects[ObjectIndex];
    MaterialSpace::SurfaceMaterial Authored = NextMaterial;
    if (Authored.MaterialName.empty())
    {
        Authored.MaterialName = "OpenPBR Surface";
    }
    if (!Obj.DedicatedMaterial || Obj.MaterialSlot >= Bundle.Scene.MaterialRegister.QuerySlotCount())
    {
        Obj.MaterialSlot      = Bundle.Scene.MaterialRegister.RegisterMaterial(Authored);
        Obj.DedicatedMaterial = true;
    }
    else
    {
        (void)Bundle.Scene.MaterialRegister.UpdateMaterialSlot(Obj.MaterialSlot, Authored);
    }
    const bool WasGlass = Obj.GlassShell;
    const bool NextGlass = (Authored.Transmission.TransmissionWeight > 0.25f);
    Obj.GlassShell    = NextGlass;
    Obj.MaterialTitle = Authored.MaterialName;
    if (Obj.ClusterInstanceIndex < Bundle.Scene.ClusterInstances.size())
    {
        auto& Inst = Bundle.Scene.ClusterInstances[Obj.ClusterInstanceIndex];
        Inst.MaterialSlot     = Obj.MaterialSlot;
        Inst.TransparentGlass = NextGlass;
    }
    if (OptionalOutliner != nullptr && Obj.SlotToken.Valid())
    {
        if (OutlinerRecordEntry* Entry = OptionalOutliner->AccessEntry(Obj.SlotToken))
        {
            Entry->CategoryLabel = "Geometry · " + Obj.MaterialTitle;
        }
    }
    if (WasGlass != NextGlass)
    {
        GeometricRaster::RebuildShowcaseSceneAcceleration(Bundle);
    }
    return true;
}

bool PublishEntitySurfaceSlice(
    const WorkspaceCanvasHostContext&          Host,
    OutlinerSlotToken                          Slot,
    GeometricRaster::WorldSurfaceTexelEncoding Encoding,
    uint32_t                                   WidthPx,
    uint32_t                                   HeightPx,
    std::span<const uint8_t>                   Rgba8)
{
    using GeometricRaster::WorldSurfaceTexelEncoding;
    using GeometricRaster::WorldSurfaceTextureTable;
    if (Host.Bundle == nullptr || !Slot.Valid())
    {
        return false;
    }
    const std::size_t ObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Host.Bundle, Slot);
    if (ObjIdx >= Host.Bundle->Objects.size())
    {
        return false;
    }
    MaterialSpace::SurfaceMaterial Mat = QueryShowcaseObjectMaterial(*Host.Bundle, ObjIdx);
    uint16_t* TargetOrdinal = nullptr;
    switch (Encoding)
    {
        case WorldSurfaceTexelEncoding::SrgbColor:      TargetOrdinal = &Mat.Channels.BaseColorChannelOrdinal; break;
        case WorldSurfaceTexelEncoding::TangentNormal:  TargetOrdinal = &Mat.Channels.NormalChannelOrdinal;    break;
        case WorldSurfaceTexelEncoding::LinearOrm:      TargetOrdinal = &Mat.Channels.RoughnessChannelOrdinal; break;
        case WorldSurfaceTexelEncoding::CoatParameters: TargetOrdinal = &Mat.Channels.AuxiliaryChannelOrdinal; break;
    }
    if (TargetOrdinal == nullptr)
    {
        return false;
    }
    const bool FirstAlbedoBind =
        (Encoding == WorldSurfaceTexelEncoding::SrgbColor &&
         *TargetOrdinal == WorldSurfaceTextureTable::InvalidSliceOrdinal);
    const uint16_t Published = Host.Bundle->Scene.SurfaceTextures.PublishSlice(
        *TargetOrdinal, WidthPx, HeightPx, Rgba8, Encoding);
    if (Published == WorldSurfaceTextureTable::InvalidSliceOrdinal)
    {
        return false;
    }
    *TargetOrdinal = Published;
    if (FirstAlbedoBind)
    {
        // Neutral white substrate so Material edits can tint the painted albedo multiplicatively without double-darkening.
        Mat.Diffuse.BaseColor  = { 1.0f, 1.0f, 1.0f };
        Mat.Diffuse.BaseWeight = 1.0f;
    }
    if (!AssignShowcaseObjectMaterialFast(*Host.Bundle, Host.Outliner, ObjIdx, Mat))
    {
        return false;
    }
    NotifySharedWorldMutation(Host, Slot, false);
    return true;
}

void NotifySharedWorldMutation(const WorkspaceCanvasHostContext& Host, OutlinerSlotToken Slot, bool GeometryChanged)
{
    if (Host.Revisions != nullptr && Host.InstanceResolver && Slot.Valid())
    {
        const World::GeometryInstanceToken GeomTok = EnsureGeometryRevisionToken(Host, Host.InstanceResolver(Slot));
        if (GeomTok.QueryValid())
        {
            if (GeometryChanged)
            {
                (void)Host.Revisions->PublishGeometryEdit(GeomTok, 0u, 0ull, 1ull);
            }
            else
            {
                (void)Host.Revisions->PublishSurfaceTextureEdit(GeomTok);
            }
        }
    }
    if (Host.WorldEditedSink)
    {
        Host.WorldEditedSink(1ull);
    }
}

OutlinerSlotToken ConstructShowcaseNetworkInOutliner(
    OutlinerPanel&                             InOutOutliner,
    GeometricRaster::ShowcaseWorldSceneBundle& InOutBundle,
    std::string_view                           Title,
    GeometrySpace::PolygonNetwork              Network,
    Mathematics::Axis3D                        WorldPosition,
    OutlinerSlotToken                          Enclosure,
    ColorRgba                                  PreviewTint,
    uint16_t                                   MaterialSlot)
{
    if (Network.Vertices.empty() || Network.Faces.empty())
    {
        return {};
    }
    OutlinerSlotToken Folder = Enclosure;
    if (const OutlinerRecordEntry* Encl = Folder.Valid() ? InOutOutliner.FindEntry(Folder) : nullptr;
        Encl != nullptr && Encl->Category != ConstructSlotCategory::Folder)
    {
        Folder = Encl->EnclosingToken;
    }
    if (!Folder.Valid())
    {
        Folder = InOutBundle.ShowcaseFolderToken;
    }

    uint32_t TemplateIdx = 0u;
    const auto Templates = InOutOutliner.QueryConstructTemplates();
    for (uint32_t I = 0u; I < static_cast<uint32_t>(Templates.size()); ++I)
    {
        if (Templates[I].Category == ConstructSlotCategory::GeometryVolume)
        {
            TemplateIdx = I;
            break;
        }
    }
    const OutlinerSlotToken Slot = InOutOutliner.ConstructFromTemplate(TemplateIdx, Folder);
    if (!Slot.Valid())
    {
        return {};
    }
    const bool ExactOrigin = (std::fabs(WorldPosition.X) + std::fabs(WorldPosition.Y) + std::fabs(WorldPosition.Z)) < 1.0e-6f;
    if (OutlinerRecordEntry* Entry = InOutOutliner.AccessEntry(Slot))
    {
        Entry->Category          = ConstructSlotCategory::GeometryVolume;
        Entry->Title             = std::string(Title);
        Entry->DomainTag        .clear();
        Entry->PositionX         = ExactOrigin ? 1.0e-3f : WorldPosition.X;
        Entry->PositionY         = WorldPosition.Y;
        Entry->PositionZ         = WorldPosition.Z;
        Entry->ScaleX            = 1.0f;
        Entry->ScaleY            = 1.0f;
        Entry->ScaleZ            = 1.0f;
        Entry->VisibilityEnabled = true;
        Entry->CastShadows       = true;
        Entry->FolderTint        = PreviewTint;
    }
    bool NeedsRebuild = false;
    (void)GeometricRaster::SynchronizeShowcaseGallerySceneLive(InOutOutliner, InOutBundle, NeedsRebuild);

    const std::size_t ObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(InOutBundle, Slot);
    if (ObjIdx >= InOutBundle.Objects.size())
    {
        return {};
    }
    GeometricRaster::ShowcaseWorldAssetEntry& Obj = InOutBundle.Objects[ObjIdx];
    Obj.Title = std::string(Title);
    Obj.CenterWorld = WorldPosition;
    if (MaterialSlot < InOutBundle.Scene.MaterialRegister.QuerySlotCount())
    {
        MaterialSpace::SurfaceMaterial Copied =
            InOutBundle.Scene.MaterialRegister.InspectAuthoredMaterial(MaterialSlot);
        Obj.MaterialSlot      = InOutBundle.Scene.MaterialRegister.RegisterMaterial(Copied);
        Obj.DedicatedMaterial = true;
        Obj.MaterialTitle     = Copied.MaterialName;
    }
    if (Obj.ClusterInstanceIndex < InOutBundle.Scene.ClusterInstances.size())
    {
        auto& Inst = InOutBundle.Scene.ClusterInstances[Obj.ClusterInstanceIndex];
        Inst.WorldTranslation    = WorldPosition;
        Inst.PreviousTranslation = WorldPosition;
        Inst.MaterialSlot        = Obj.MaterialSlot;
        Inst.NonUniformScale     = { 1.0f, 1.0f, 1.0f };
        Inst.UniformScale        = 1.0f;
    }
    if (OutlinerRecordEntry* Entry = InOutOutliner.AccessEntry(Slot))
    {
        Entry->DomainTag = "geom:native";
        Entry->PositionX = WorldPosition.X;
        Entry->PositionY = WorldPosition.Y;
        Entry->PositionZ = WorldPosition.Z;
        Entry->ScaleX    = 1.0f;
        Entry->ScaleY    = 1.0f;
        Entry->ScaleZ    = 1.0f;
    }
    if (!GeometricRaster::PublishShowcaseObjectGeometry(
            InOutBundle, &InOutOutliner, ObjIdx, std::move(Network), Obj.MaterialSlot))
    {
        return {};
    }
    GeometricRaster::RebuildShowcaseSceneAcceleration(InOutBundle);
    return Slot;
}

} // namespace Frontier::Workspaces::Shared
