/*============================================================================================================================================
                                                     SHAREDLAYERSURFACEOPS.H
============================================================================================================================================*/
// 🧩 Phase 0 U4 shared scene-layer surface operations: active-layer geometry collection, exact ray -> UV surface pick,
//    UV-triangle slice rasterization with gutter dilation, cross-instance network rebase, nested world entity spawn,
//    and in-place per-entity SurfaceMaterial channel publishing into WorldSurfaceTextureTable.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/Shared/WorkspaceCanvasAdapter.h"

#include <functional>
#include <span>
#include <vector>

namespace Frontier::Workspaces::Shared
{

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct ActiveLayerGeometrySlice
{
    std::size_t                  ObjectIndex          = 0u;
    OutlinerSlotToken            Slot                 {};
    World::InstanceToken         Instance             {};
    World::GeometryInstanceToken Geometry            {};
    uint32_t                     ClusterInstanceIndex = 0u;
    bool                         PrimarySelected      = false;
};

struct SurfaceRayHitReading
{
    bool                Hit            = false;
    std::size_t         ObjectIndex    = 0u;
    OutlinerSlotToken   Slot           {};
    Mathematics::Axis3D LocalPosition  {};
    Mathematics::Axis3D WorldPosition  {};
    Mathematics::Axis3D WorldNormal    { 0.0f, 0.0f, 1.0f };
    Mathematics::UVAxes Uv             {};
    float               DistanceMeters = 0.0f;
    uint32_t            FaceIndex      = 0u;
};

using UvTexelEvaluator =
    std::function<void(float U, float V, Mathematics::Axis3D LocalPos, Mathematics::Axis3D LocalNormal, uint8_t OutRgba[4])>;

//------------------------------------------------------------------------------------------------------------------------
//                                                  ACTIVE-LAYER QUERIES
//------------------------------------------------------------------------------------------------------------------------

// Active-layer geometry instances (primary Outliner selection first, then stable object order).
[[nodiscard]] std::vector<ActiveLayerGeometrySlice> CollectActiveLayerGeometry(
    const WorkspaceCanvasHostContext& Host,
    World::WorkspaceAccessBit         Bit,
    bool                              IncludeGroundPlane = false);

[[nodiscard]] World::GeometryInstanceToken EnsureGeometryRevisionToken(
    const WorkspaceCanvasHostContext& Host, World::InstanceToken Instance);

[[nodiscard]] const OutlinerRecordEntry* FindOutlinerEntry(
    const WorkspaceCanvasHostContext& Host, OutlinerSlotToken Slot) noexcept;

//------------------------------------------------------------------------------------------------------------------------
//                                                  INSTANCE TRANSFORMS
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] Mathematics::Axis3D TransformLocalPointToWorld(
    const GeometricRaster::RigidClusterInstance& Inst, Mathematics::Axis3D Local) noexcept;
[[nodiscard]] Mathematics::Axis3D TransformWorldPointToLocal(
    const GeometricRaster::RigidClusterInstance& Inst, Mathematics::Axis3D World) noexcept;
[[nodiscard]] Mathematics::Axis3D TransformLocalDirectionToWorld(
    const GeometricRaster::RigidClusterInstance& Inst, Mathematics::Axis3D LocalDir) noexcept;

// Rebases Source (expressed in SourceInst space) into TargetInst local space so multi-entity layers share one UV/Bake frame.
[[nodiscard]] GeometrySpace::PolygonNetwork TransformNetworkBetweenInstances(
    const GeometrySpace::PolygonNetwork&         Source,
    const GeometricRaster::RigidClusterInstance& SourceInst,
    const GeometricRaster::RigidClusterInstance& TargetInst);

// Appends Src (already in target local space) into InOutCombined, welding shared vertex indices per face loop.
void AppendNetworkIntoCombined(
    const GeometrySpace::PolygonNetwork& Src,
    GeometrySpace::PolygonNetwork&       InOutCombined,
    uint16_t                             GroupOrdinal = 0u);

//------------------------------------------------------------------------------------------------------------------------
//                                                  RAY PICK & UV RASTER
//------------------------------------------------------------------------------------------------------------------------

// Exact triangle + barycentric UV ray pick restricted to active-layer visible instances (never ground plane unless Bit==Scene).
[[nodiscard]] SurfaceRayHitReading RaycastActiveLayerGeometry(
    const WorkspaceCanvasHostContext&              Host,
    World::WorkspaceAccessBit                      Bit,
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    float                                          NormalizedU,
    float                                          NormalizedV,
    OutlinerSlotToken                              RestrictToSlot = {});

// Rasterizes Network UV triangles into ResolutionPx^2 RGBA8 with GutterPixels ring dilation.
void RasterizeUvSurfaceSlice(
    const GeometrySpace::PolygonNetwork& Network,
    uint32_t                             ResolutionPx,
    const UvTexelEvaluator&              Evaluate,
    const uint8_t                        FallbackRgba[4],
    std::vector<uint8_t>&                OutRgba8,
    uint32_t                             GutterPixels = 4u);

//------------------------------------------------------------------------------------------------------------------------
//                                             ENTITY MATERIAL & TEXTURE PUBLISH
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] MaterialSpace::SurfaceMaterial QueryShowcaseObjectMaterial(
    const GeometricRaster::ShowcaseWorldSceneBundle& Bundle, std::size_t ObjectIndex);

// Isolates shared material slots on first edit; updates dedicated slot in-place; rebuilds BVH only on glass toggle.
[[nodiscard]] bool AssignShowcaseObjectMaterialFast(
    GeometricRaster::ShowcaseWorldSceneBundle& Bundle,
    OutlinerPanel*                             OptionalOutliner,
    std::size_t                                ObjectIndex,
    const MaterialSpace::SurfaceMaterial&      NextMaterial);

// Publishes one RGBA8 slice into WorldSurfaceTextureTable + binds the matching SurfaceMaterial channel ordinal,
// bumps GeometryRevisionRegister::SurfaceTextureRevision, and notifies WorldEditedSink.
// Bumps SurfaceTextureRevision (or GeometryContentRevision when GeometryChanged) + fires WorldEditedSink once.
void NotifySharedWorldMutation(const WorkspaceCanvasHostContext& Host, OutlinerSlotToken Slot, bool GeometryChanged = false);

[[nodiscard]] bool PublishEntitySurfaceSlice(
    const WorkspaceCanvasHostContext&          Host,
    OutlinerSlotToken                          Slot,
    GeometricRaster::WorldSurfaceTexelEncoding Encoding,
    uint32_t                                   WidthPx,
    uint32_t                                   HeightPx,
    std::span<const uint8_t>                   Rgba8);

// Spawns a new live world geometry entity (owned DynamicGeometryAsset + RigidClusterInstance + Outliner row).
[[nodiscard]] OutlinerSlotToken ConstructShowcaseNetworkInOutliner(
    OutlinerPanel&                          InOutOutliner,
    GeometricRaster::ShowcaseWorldSceneBundle& InOutBundle,
    std::string_view                        Title,
    GeometrySpace::PolygonNetwork           Network,
    Mathematics::Axis3D                     WorldPosition,
    OutlinerSlotToken                       Enclosure = {},
    ColorRgba                               PreviewTint = { 180u, 186u, 196u, 255u },
    uint16_t                                MaterialSlot = 0xFFFFu);

} // namespace Frontier::Workspaces::Shared
