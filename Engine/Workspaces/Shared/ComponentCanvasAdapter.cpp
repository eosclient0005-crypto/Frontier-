/*============================================================================================================================================
                                                   COMPONENTCANVASADAPTER.CPP
============================================================================================================================================*/

#include "Engine/Workspaces/Shared/ComponentCanvasAdapter.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/Components/Panes/WorkspaceAppearance.h"

#include <algorithm>
#include <cmath>
#include <cstdio>

namespace Frontier::Workspaces::Shared
{

namespace
{

using ComponentClass::ComponentCategory;
using ComponentClass::ComponentInstanceToken;

constexpr ColorRgba kComponentAccent { 168u, 132u, 250u, 255u };

[[nodiscard]] ColorRgba CategoryColor(ComponentCategory Cat) noexcept
{
    switch (Cat)
    {
        case ComponentCategory::TransformPivot:      return {  96u, 196u, 255u, 240u };
        case ComponentCategory::ConstraintInstance:  return { 250u, 190u,  82u, 245u };
        case ComponentCategory::CollisionVolume:     return {  92u, 226u, 142u, 220u };
        case ComponentCategory::LightInstance:       return { 255u, 236u, 140u, 245u };
        case ComponentCategory::CameraInstance:      return { 232u, 132u, 240u, 240u };
        case ComponentCategory::RigidBodyInstance:   return { 255u, 138u,  96u, 240u };
        case ComponentCategory::GeometryInstance:    return { 190u, 200u, 220u, 200u };
        default:                                     return { 186u, 150u, 255u, 235u };
    }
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

void ComponentCanvasAdapter::ResetWorldBindings() noexcept
{
    Session.SimulationActive = false;
    BindingsBySlotId.clear();
    Placements = {};
    Session.Documents.clear();
    Session.Repository.clear();
    Slices.clear();
    LastHelpers.clear();
    ActiveSlot        = {};
    ActiveObjectIndex = 0u;
    SelectedComponent = {};
    DraggingComponent = false;
}

void ComponentCanvasAdapter::ActivateReading(const World::WorkspaceLayerReading& NextReading)
{
    WorkspaceCanvasAdapter::ActivateReading(NextReading);
    SynchronizeFromWorld();
}

OutlinerSlotToken ComponentCanvasAdapter::ResolveTargetSlot(std::size_t& OutObjectIndex) const noexcept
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

void ComponentCanvasAdapter::SwitchActiveEntity(OutlinerSlotToken Slot, std::size_t ObjectIndex)
{
    if (!Slot.Valid() || Slot == ActiveSlot) return;
    // Keep Session.Documents[0] mirrored to the active entity so ComponentWorkspaceSession edit/sim helpers work directly.
    if (ComponentEntityBinding* Prev = AccessActiveBinding())
    {
        if (!Session.Documents.empty()) Prev->ClassDefinition = Session.Documents[0].ClassDefinition;
    }
    ActiveSlot        = Slot;
    ActiveObjectIndex = ObjectIndex;
    DraggingComponent = false;

    EntityHalfExtents = { 0.5f, 0.5f, 0.5f };
    if (Host.Bundle != nullptr && ObjectIndex < Host.Bundle->Objects.size())
    {
        const auto& Obj = Host.Bundle->Objects[ObjectIndex];
        if (Obj.ClusterInstanceIndex < Host.Bundle->Scene.ClusterInstances.size())
        {
            const auto& Inst = Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex];
            EntityHalfExtents = Inst.LocalHalfExtents;
        }
    }

    auto [It, Inserted] = BindingsBySlotId.try_emplace(Slot.Identifier);
    ComponentEntityBinding& Bind = It->second;
    if (Inserted)
    {
        std::string Title = Host.Bundle->Objects[ObjectIndex].Title;
        if (const OutlinerRecordEntry* Rec = FindOutlinerEntry(Host, Slot)) Title = Rec->Title;
        Bind.Slot = Slot;
        Bind.ClassDefinition.Title = Title + "Class";
        Bind.ClassDefinition.Storage.ResetWithSpatialOrigin(Title + " Origin");

        const std::string AssetId = "scene-slot-" + std::to_string(Slot.Identifier);
        Session.Repository.push_back(ComponentClass::CompiledGeometryRepositoryEntry{
            .AssetIdentifier = AssetId, .DisplayTitle = Title, .SourceFormat = "SharedSceneLayer", .Asset = {} });

        const auto Origin = Bind.ClassDefinition.Storage.QueryOriginToken();
        Bind.RootGeometryToken = Bind.ClassDefinition.Storage.AppendInstance(
            ComponentCategory::GeometryInstance, Title + " Mesh", Origin, {});
        if (auto* G = Bind.ClassDefinition.Storage.ResolveGeometry(Bind.RootGeometryToken))
        {
            G->AssetIdentifier = AssetId;
        }
        Bind.ClassDefinition.FinalizeCompiledRevision();
        Bind.Compiled     = true;
        Bind.CompileCount = 1u;

        ComponentClass::ComponentTransform WorldXf {};
        if (Host.Bundle->Objects[ObjectIndex].ClusterInstanceIndex < Host.Bundle->Scene.ClusterInstances.size())
        {
            const auto& Inst = Host.Bundle->Scene.ClusterInstances[Host.Bundle->Objects[ObjectIndex].ClusterInstanceIndex];
            WorldXf.LocationMeters  = Inst.WorldTranslation;
            WorldXf.RotationDegrees = { Inst.RotationXDegrees, Inst.RotationYDegrees, Inst.RotationZDegrees };
            WorldXf.ScaleFactors    = {
                Inst.UniformScale * Inst.NonUniformScale.X,
                Inst.UniformScale * Inst.NonUniformScale.Y,
                Inst.UniformScale * Inst.NonUniformScale.Z };
        }
        Bind.PlacementToken = Placements.SpawnPlacement(
            ComponentClass::ComponentClassToken{ Slot.Identifier, 1u }, Title, WorldXf);
    }

    if (Session.Documents.empty()) Session.Documents.resize(1u);
    Session.Documents[0].ClassDefinition = Bind.ClassDefinition;
    Session.Documents[0].SelectedToken   = Bind.RootGeometryToken.Valid()
        ? Bind.RootGeometryToken : Bind.ClassDefinition.Storage.QueryOriginToken();
    Session.Documents[0].CompilePermitted = true;
    Session.ActiveDocIndex = 0u;
    SelectedComponent = Session.Documents[0].SelectedToken;
    Session.StatusNote = Bind.Compiled
        ? ("Bound live entity · compiled rev " + std::to_string(Bind.CompileCount))
        : "Bound live entity";
}

void ComponentCanvasAdapter::SynchronizeFromWorld()
{
    if (Host.Bundle == nullptr || Host.Outliner == nullptr || Host.Layers == nullptr)
    {
        OverlayReading.BoundInstanceCount = 0u;
        OverlayReading.EmptyReading       = true;
        return;
    }
    Slices = CollectActiveLayerGeometry(Host, World::WorkspaceAccessBit::Component);
    OverlayReading.BoundInstanceCount = static_cast<uint32_t>(Slices.size());
    OverlayReading.EmptyReading       = QueryReadingEmpty();
    if (Slices.empty())
    {
        ActiveSlot = {};
        OverlayReading.StatusLine = "Component · no active layer entities";
        return;
    }
    std::size_t TargetObjIdx = 0u;
    SwitchActiveEntity(ResolveTargetSlot(TargetObjIdx), TargetObjIdx);

    if (!Session.Documents.empty())
    {
        SelectedComponent = Session.Documents[0].SelectedToken;
        const auto& Def = Session.Documents[0].ClassDefinition;
        const auto Summary = Def.Storage.ComputeSummaryMetrics();
        std::string SelName = "Origin";
        if (const auto* Hdr = Def.Storage.InspectHeader(SelectedComponent)) SelName = Hdr->Title;
        char Detail[192] {};
        std::snprintf(
            Detail, sizeof(Detail), "%s · %u parts · %u joints · %u colliders · Sel: %s",
            Def.Title.c_str(), Summary.TotalComponents, Summary.ConstraintCount, Summary.CollisionCount, SelName.c_str());
        OverlayReading.StatusLine = Detail;
    }
}

ComponentEntityBinding* ComponentCanvasAdapter::AccessActiveBinding() noexcept
{
    const auto It = BindingsBySlotId.find(ActiveSlot.Identifier);
    return (It != BindingsBySlotId.end()) ? &It->second : nullptr;
}

const ComponentEntityBinding* ComponentCanvasAdapter::QueryActiveBinding() const noexcept
{
    const auto It = BindingsBySlotId.find(ActiveSlot.Identifier);
    return (It != BindingsBySlotId.end()) ? &It->second : nullptr;
}

Mathematics::Axis3D ComponentCanvasAdapter::EvaluateComponentWorldPosition(
    const ComponentEntityBinding& Binding, ComponentInstanceToken Token) const noexcept
{
    Mathematics::Axis3D BaseWorld {};
    Mathematics::Axis3D BaseRotDeg {};
    if (const auto* Placement = Placements.InspectPlacement(Binding.PlacementToken))
    {
        BaseWorld  = Placement->WorldTransform.LocationMeters;
        BaseRotDeg = Placement->WorldTransform.RotationDegrees;
    }
    std::vector<const ComponentClass::ComponentInstanceHeader*> Chain {};
    const auto& Storage = Binding.ClassDefinition.Storage;
    const auto* Hdr = Storage.InspectHeader(Token);
    while (Hdr != nullptr)
    {
        Chain.push_back(Hdr);
        if (Hdr->EnclosingIndex == ComponentClass::InvalidNestingIndex) break;
        Hdr = Storage.InspectHeaderByIndex(Hdr->EnclosingIndex);
    }
    Mathematics::Axis3D AccLocal {};
    for (auto It = Chain.rbegin(); It != Chain.rend(); ++It)
    {
        ComponentClass::ComponentTransform Xf = (*It)->LocalTransform;
        if (const auto* Ov = Placements.InspectOverride(Binding.PlacementToken, (*It)->Token);
            Ov != nullptr && Ov->OverrideTransform)
        {
            Xf = Ov->LocalTransform;
        }
        AccLocal = AccLocal + Mathematics::RotateVectorByEulerZyxDegrees(Xf.LocationMeters, BaseRotDeg);
    }
    return BaseWorld + AccLocal;
}

void ComponentCanvasAdapter::ApplyRootGeometryEditToWorld()
{
    ComponentEntityBinding* Bind = AccessActiveBinding();
    if (Bind == nullptr || Host.Bundle == nullptr || ActiveObjectIndex >= Host.Bundle->Objects.size()) return;
    const auto* Hdr = Bind->ClassDefinition.Storage.InspectHeader(Bind->RootGeometryToken);
    if (Hdr == nullptr) return;
    const Mathematics::Axis3D Delta = Hdr->LocalTransform.LocationMeters;
    auto& Obj = Host.Bundle->Objects[ActiveObjectIndex];
    if (Obj.ClusterInstanceIndex >= Host.Bundle->Scene.ClusterInstances.size()) return;
    auto& Inst = Host.Bundle->Scene.ClusterInstances[Obj.ClusterInstanceIndex];
    const Mathematics::Axis3D WorldDelta = Mathematics::RotateVectorByEulerZyxDegrees(
        Delta, { Inst.RotationXDegrees, Inst.RotationYDegrees, Inst.RotationZDegrees });
    Inst.WorldTranslation    = Inst.WorldTranslation + WorldDelta;
    Inst.PreviousTranslation = Inst.WorldTranslation;
    Obj.CenterWorld          = Obj.CenterWorld + WorldDelta;
    if (OutlinerRecordEntry* Rec = Host.Outliner->AccessEntry(ActiveSlot))
    {
        Rec->PositionX += WorldDelta.X;
        Rec->PositionY += WorldDelta.Y;
        Rec->PositionZ += WorldDelta.Z;
    }
    if (auto* Placement = Placements.ResolvePlacement(Bind->PlacementToken))
    {
        Placement->WorldTransform.LocationMeters = Inst.WorldTranslation;
    }
    // Re-zero class-local root offset so edits are incremental world deltas (sparse override records it).
    if (auto* MutHdr = Bind->ClassDefinition.Storage.ResolveHeader(Bind->RootGeometryToken))
    {
        MutHdr->LocalTransform.LocationMeters = {};
    }
    GeometricRaster::RebuildShowcaseSceneAcceleration(*Host.Bundle);
    NotifySharedWorldMutation(Host, ActiveSlot, true);
    ++LastFlushRevision;
    ++MutationRevision;
}

bool ComponentCanvasAdapter::PersistSelectedComponentOverride()
{
    ComponentEntityBinding* Bind = AccessActiveBinding();
    if (Bind == nullptr || Session.Documents.empty()) return false;
    Bind->ClassDefinition = Session.Documents[0].ClassDefinition;
    SelectedComponent     = Session.Documents[0].SelectedToken;
    if (SelectedComponent == Bind->RootGeometryToken)
    {
        ApplyRootGeometryEditToWorld();
        return true;
    }
    const auto* Hdr = Bind->ClassDefinition.Storage.InspectHeader(SelectedComponent);
    if (Hdr == nullptr) return false;
    auto& Ov = Placements.AcquireOverride(Bind->PlacementToken, SelectedComponent);
    Ov.OverrideTransform = true;
    Ov.LocalTransform    = Hdr->LocalTransform;
    ++LastFlushRevision;
    ++MutationRevision;
    return true;
}

bool ComponentCanvasAdapter::FlushToWorld()
{
    if (ComponentEntityBinding* Bind = AccessActiveBinding(); Bind != nullptr && !Session.Documents.empty())
    {
        if (Session.Documents[0].Dirty)
        {
            return PersistSelectedComponentOverride();
        }
    }
    return false;
}

void ComponentCanvasAdapter::TickSimulation(double DeltaSeconds)
{
    if (Session.SimulationActive)
    {
        Session.Tick(DeltaSeconds);
    }
}

bool ComponentCanvasAdapter::AddComponentOnActiveEntity(
    ComponentCategory Category, std::string_view Title,
    ComponentClass::ComponentTransform InitialLocal,
    ComponentClass::PhysicsConstraintCategory ConstraintCategory)
{
    SynchronizeFromWorld();
    if (!ActiveSlot.Valid() || Session.Documents.empty()) return false;
    if (SelectedComponent == AccessActiveBinding()->RootGeometryToken)
    {
        Session.Documents[0].SelectedToken = Session.Documents[0].ClassDefinition.Storage.QueryOriginToken();
    }
    Session.AddComponentToActive(Category, Title, ConstraintCategory, {});
    SelectedComponent = Session.Documents[0].SelectedToken;
    if (auto* Hdr = Session.Documents[0].ClassDefinition.Storage.ResolveHeader(SelectedComponent))
    {
        Hdr->LocalTransform = InitialLocal;
    }
    Session.MarkActiveDirty();
    return PersistSelectedComponentOverride();
}

bool ComponentCanvasAdapter::SelectComponent(ComponentInstanceToken Token)
{
    if (Session.Documents.empty()) return false;
    if (!Session.Documents[0].ClassDefinition.Storage.AuthenticateToken(Token)) return false;
    Session.Documents[0].SelectedToken = Token;
    SelectedComponent = Token;
    return true;
}

bool ComponentCanvasAdapter::TranslateSelectedComponentLocal(Mathematics::Axis3D DeltaMeters)
{
    if (Session.Documents.empty() || !SelectedComponent.Valid()) return false;
    if (SelectedComponent == Session.Documents[0].ClassDefinition.Storage.QueryOriginToken()) return false;
    auto* Hdr = Session.Documents[0].ClassDefinition.Storage.ResolveHeader(SelectedComponent);
    if (Hdr == nullptr) return false;
    Hdr->LocalTransform.LocationMeters = Hdr->LocalTransform.LocationMeters + DeltaMeters;
    Session.MarkActiveDirty();
    return PersistSelectedComponentOverride();
}

bool ComponentCanvasAdapter::CompileActiveEntityClass()
{
    if (!ActiveSlot.Valid() || Session.Documents.empty()) return false;
    if (ComponentEntityBinding* Bind = AccessActiveBinding())
    {
        Session.Documents[0].ClassDefinition = Bind->ClassDefinition;
    }
    Session.CompileActiveDocument();
    if (ComponentEntityBinding* Bind = AccessActiveBinding())
    {
        Bind->ClassDefinition = Session.Documents[0].ClassDefinition;
        if (Session.Documents[0].CompilePermitted)
        {
            ++Bind->CompileCount;
            Bind->Compiled = true;
        }
        return Session.Documents[0].CompilePermitted;
    }
    return false;
}

bool ComponentCanvasAdapter::SelectEntityInActiveLayer(OutlinerSlotToken Slot)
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

bool ComponentCanvasAdapter::HandleCanvasPointer(const CanvasPointerSample& Sample)
{
    if (Host.Bundle == nullptr) return false;
    const Point2D P = Sample.LogicalCursor;
    if (Sample.PrimaryReleased)
    {
        const bool Was = DraggingComponent;
        DraggingComponent = false;
        return Was;
    }
    if (Sample.PrimaryPressed)
    {
        if (LastAddPivotRect.Contains(P))    return AddComponentOnActiveEntity(ComponentCategory::TransformPivot, "TransformPivot", { .LocationMeters = { 0.0f, 0.0f, EntityHalfExtents.Z + 0.15f } });
        if (LastAddJointRect.Contains(P))    return AddComponentOnActiveEntity(ComponentCategory::ConstraintInstance, "HingeConstraint", { .LocationMeters = { EntityHalfExtents.X * 0.8f, 0.0f, 0.0f } }, ComponentClass::PhysicsConstraintCategory::Hinge);
        if (LastAddColliderRect.Contains(P)) return AddComponentOnActiveEntity(ComponentCategory::CollisionVolume, "BoxCollider");
        if (LastCompileRect.Contains(P))     return CompileActiveEntityClass();
        if (LastPlayRect.Contains(P))        { Session.ToggleSimulation(); return true; }

        // Pick nearest projected component helper within 14 px
        float BestD2 = 14.0f * 14.0f;
        ComponentInstanceToken BestTok {};
        for (const auto& H : LastHelpers)
        {
            if (H.Token == Session.Documents[0].ClassDefinition.Storage.QueryOriginToken()) continue;
            const float Dx = P.X - H.ScreenPos.X, Dy = P.Y - H.ScreenPos.Y;
            const float D2 = Dx * Dx + Dy * Dy;
            if (D2 < BestD2) { BestD2 = D2; BestTok = H.Token; }
        }
        if (BestTok.Valid() && SelectComponent(BestTok))
        {
            DraggingComponent = true;
            DragAnchorCursor  = P;
            if (const ComponentEntityBinding* B = QueryActiveBinding()) DragStartWorld = EvaluateComponentWorldPosition(*B, BestTok);
            return true;
        }
    }
    if (DraggingComponent && Sample.PrimaryDown && Host.Bundle != nullptr)
    {
        // Camera-facing world-plane drag at the component's current depth
        const auto& Cam = Host.Bundle->EditorCamera;
        const float ViewDist = std::max(0.1f, Mathematics::EvaluateLength(DragStartWorld - Cam.CameraOrigin));
        const float ScaleMPerPx = std::max(0.0005f, 2.0f * std::tan(Cam.VerticalFovRadians * 0.5f) * ViewDist /
            std::max(1.0f, Sample.LogicalCanvas.Height));
        const float Dx = (P.X - DragAnchorCursor.X) * ScaleMPerPx;
        const float Dy = (DragAnchorCursor.Y - P.Y) * ScaleMPerPx;
        const auto Fwd = Mathematics::NormalizeAxis(Cam.TargetPoint - Cam.CameraOrigin, { 0.0f, 1.0f, 0.0f });
        const auto Right = Mathematics::NormalizeAxis(Mathematics::EvaluateCross(Fwd, Cam.WorldUpAxis), { 1.0f, 0.0f, 0.0f });
        const auto Up = Mathematics::EvaluateCross(Right, Fwd);
        const Mathematics::Axis3D WorldDelta = Right * Dx + Up * Dy;
        // Convert world delta to entity-local frame (identity inverse rotation for local authoring delta)
        return TranslateSelectedComponentLocal(WorldDelta);
    }
    if (Sample.PrimaryPressed && Sample.LogicalCanvas.Contains(P) && !OverlayReading.EmptyReading)
    {
        const SurfaceRayHitReading Hit = RaycastActiveLayerGeometry(
            Host, World::WorkspaceAccessBit::Component, Host.Bundle->EditorCamera,
            (P.X - Sample.LogicalCanvas.X) / Sample.LogicalCanvas.Width,
            (P.Y - Sample.LogicalCanvas.Y) / Sample.LogicalCanvas.Height);
        if (Hit.Hit && Hit.Slot != ActiveSlot) return SelectEntityInActiveLayer(Hit.Slot);
    }
    return false;
}

void ComponentCanvasAdapter::PresentOverlay(
    PixelSpace&                                    Surface,
    const GeometricRaster::PerspectiveCameraBasis& Camera,
    Rectangle2D                                    LogicalCanvas)
{
    if (Host.Bundle == nullptr || Host.Outliner == nullptr) return;
    SynchronizeFromWorld();
    if (OverlayReading.EmptyReading)
    {
        PresentEmptyLayerHint(Surface, LogicalCanvas, ConstructEmptyLayerHint(), kComponentAccent);
        return;
    }
    PresentCanvasHudPill(Surface, LogicalCanvas, "Component · Active Layer", OverlayReading.StatusLine, kComponentAccent);

    LastHelpers.clear();
    const ComponentEntityBinding* Bind = QueryActiveBinding();
    if (Bind != nullptr && ShowHelpers)
    {
        const auto& Storage = Bind->ClassDefinition.Storage;
        const auto OriginTok = Storage.QueryOriginToken();
        std::unordered_map<uint32_t, Mathematics::Axis3D> PosBySlot {};
        Surface.PushClip(LogicalCanvas);
        for (uint32_t I = 0u; I < Storage.QueryRawSlotCount(); ++I)
        {
            if (!Storage.QuerySlotLive(I)) continue;
            const auto* Hdr = Storage.InspectHeaderByIndex(I);
            if (Hdr == nullptr) continue;
            const Mathematics::Axis3D WPos = EvaluateComponentWorldPosition(*Bind, Hdr->Token);
            PosBySlot[Hdr->Token.SlotIndex] = WPos;
            Point2D Scr {};
            float Depth = 0.0f;
            if (!ProjectWorldPoint(Camera, WPos, LogicalCanvas, Scr, Depth) || Depth <= 0.0f) continue;
            LastHelpers.push_back({ Hdr->Token, Hdr->Category, Scr, Depth, WPos });

            // Draw hierarchy link to enclosing component (constraint/pivot articulation chain)
            if (Hdr->Token != OriginTok && Hdr->EnclosingIndex != ComponentClass::InvalidNestingIndex)
            {
                if (const auto* Parent = Storage.InspectHeaderByIndex(Hdr->EnclosingIndex))
                {
                    const auto ItP = PosBySlot.find(Parent->Token.SlotIndex);
                    if (ItP != PosBySlot.end())
                    {
                        Point2D PScr {};
                        float PDepth = 0.0f;
                        if (ProjectWorldPoint(Camera, ItP->second, LogicalCanvas, PScr, PDepth) && PDepth > 0.0f)
                        {
                            Surface.StrokeLine(PScr, Scr, CategoryColor(Hdr->Category).WithAlpha(170u), 1.3f);
                        }
                    }
                }
            }
        }

        for (const auto& H : LastHelpers)
        {
            const bool Selected = (H.Token == SelectedComponent);
            const ColorRgba Col = Selected ? ColorRgba{ 255u, 255u, 255u, 255u } : CategoryColor(H.Category);
            const auto* Hdr = Bind->ClassDefinition.Storage.InspectHeader(H.Token);
            switch (H.Category)
            {
                case ComponentCategory::TransformPivot:
                case ComponentCategory::SpatialOrigin:
                    Surface.StrokeLine({ H.ScreenPos.X - 9.0f, H.ScreenPos.Y }, { H.ScreenPos.X + 9.0f, H.ScreenPos.Y }, { 240u, 90u, 90u, 245u }, 1.8f);
                    Surface.StrokeLine({ H.ScreenPos.X, H.ScreenPos.Y + 9.0f }, { H.ScreenPos.X, H.ScreenPos.Y - 9.0f }, { 100u, 230u, 120u, 245u }, 1.8f);
                    Surface.StrokeCircle(H.ScreenPos, 5.0f, Col, Selected ? 2.0f : 1.2f);
                    break;
                case ComponentCategory::ConstraintInstance:
                    Surface.StrokeCircle(H.ScreenPos, Selected ? 9.0f : 6.5f, Col, Selected ? 2.2f : 1.6f);
                    Surface.StrokeLine({ H.ScreenPos.X - 4.0f, H.ScreenPos.Y }, { H.ScreenPos.X + 4.0f, H.ScreenPos.Y }, Col, 1.4f);
                    break;
                case ComponentCategory::CollisionVolume:
                case ComponentCategory::RigidBodyInstance:
                {
                    const Rectangle2D Box { H.ScreenPos.X - 9.0f, H.ScreenPos.Y - 9.0f, 18.0f, 18.0f };
                    Surface.StrokeRectangle(Box, Col, 2.0f, Selected ? 2.2f : 1.4f);
                    Surface.FillRectangle(Box, Col.WithAlpha(36u), 2.0f);
                    break;
                }
                case ComponentCategory::LightInstance:
                    Surface.FillCircle(H.ScreenPos, Selected ? 6.0f : 4.5f, Col);
                    Surface.StrokeCircle(H.ScreenPos, Selected ? 11.0f : 8.5f, Col.WithAlpha(180u), 1.2f);
                    break;
                case ComponentCategory::CameraInstance:
                {
                    const Point2D Tri[3] = {
                        { H.ScreenPos.X - 7.0f, H.ScreenPos.Y + 6.0f },
                        { H.ScreenPos.X + 7.0f, H.ScreenPos.Y + 6.0f },
                        { H.ScreenPos.X,        H.ScreenPos.Y - 7.0f } };
                    Surface.FillPolygon(Tri, Col.WithAlpha(90u));
                    Surface.StrokePolyline(Tri, Col, Selected ? 2.0f : 1.4f, true);
                    break;
                }
                default:
                    Surface.StrokeCircle(H.ScreenPos, 4.5f, Col, 1.2f);
                    break;
            }
            if (Selected && Hdr != nullptr && H.Token != Bind->RootGeometryToken)
            {
                WorkspaceAppearance::ConstructWeightedText(
                    Surface, FontWeightClass::SemiBold, { H.ScreenPos.X + 12.0f, H.ScreenPos.Y - 8.0f }, 10.5f,
                    ColorRgba{ 248u, 244u, 255u, 255u }, Hdr->Title);
            }
        }
        Surface.PopClip();
        OverlayReading.HandleCount        = static_cast<uint32_t>(LastHelpers.size());
        OverlayReading.ProjectedEdgeCount = static_cast<uint32_t>(LastHelpers.size());
    }

    // Bottom component authoring chips
    const float ChipY = LogicalCanvas.Bottom() - 36.0f;
    LastAddPivotRect    = { LogicalCanvas.X + 12.0f, ChipY, 78.0f, 24.0f };
    LastAddJointRect    = { LastAddPivotRect.Right() + 6.0f, ChipY, 82.0f, 24.0f };
    LastAddColliderRect = { LastAddJointRect.Right() + 6.0f, ChipY, 88.0f, 24.0f };
    LastCompileRect     = { LastAddColliderRect.Right() + 6.0f, ChipY, 78.0f, 24.0f };
    LastPlayRect        = { LastCompileRect.Right() + 6.0f, ChipY, 72.0f, 24.0f };
    auto DrawChip = [&](Rectangle2D R, const char* Label, bool Active)
    {
        Surface.FillRectangle(R, Active ? ColorRgba{ 64u, 44u, 108u, 240u } : ColorRgba{ 22u, 26u, 33u, 232u }, 12.0f);
        Surface.StrokeRectangle(R, Active ? kComponentAccent : ColorRgba{ 70u, 80u, 96u, 160u }, 12.0f, 1.0f);
        ConstructCenteredCanvasText(Surface, R, FontWeightClass::SemiBold, 10.5f,
            Active ? ColorRgba{ 246u, 240u, 255u, 255u } : ColorRgba{ 196u, 206u, 222u, 255u }, Label);
    };
    DrawChip(LastAddPivotRect,    "+ Pivot", false);
    DrawChip(LastAddJointRect,    "+ Hinge", false);
    DrawChip(LastAddColliderRect, "+ Collider", false);
    DrawChip(LastCompileRect,     "Compile", Bind != nullptr && Bind->Compiled);
    DrawChip(LastPlayRect,        Session.SimulationActive ? "Pause" : "Simulate", Session.SimulationActive);
}

bool ComponentCanvasAdapter::VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept
{
    if (Directive.Workspace == nullptr || Directive.Group == nullptr || Directive.Tool == nullptr ||
        std::string_view(Directive.Workspace->Key) != "ComponentEditor")
    {
        return false;
    }
    if (OverlayReading.EmptyReading || Session.Documents.empty()) return false;
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;
    if (G == "edit")
    {
        if (T == "duplicate" || T == "delete" || T == "reset-transform") return Session.QuerySelectionEditable();
        if (T == "compile") return Session.Documents[0].CompilePermitted;
    }
    if (G == "simulate" && T == "kick")
    {
        return SelectedComponent.Valid() || Session.Documents[0].ClassDefinition.Storage.QueryOriginToken().Valid();
    }
    return (G == "select" || G == "edit" || G == "add" || G == "simulate" || G == "navigate");
}

void ComponentCanvasAdapter::ExecuteToolDeckDirective(const ToolDeckDirective& Directive)
{
    if (!VerifyToolDeckSupport(Directive)) return;
    SynchronizeFromWorld();
    const std::string_view G = Directive.Group->Key;
    const std::string_view T = Directive.Tool->Key;
    if (G == "select")
    {
        PanToolSelected = (T == "pan");
        return;
    }
    if (G == "edit")
    {
        if      (T == "duplicate")       { Session.DuplicateSelectedComponent(); (void)PersistSelectedComponentOverride(); }
        else if (T == "delete")          { Session.RemoveSelectedComponent(); SelectedComponent = Session.Documents[0].SelectedToken; (void)PersistSelectedComponentOverride(); }
        else if (T == "reset-transform") { Session.ResetSelectedComponentTransform(); (void)PersistSelectedComponentOverride(); }
        else if (T == "select-origin")   { Session.SelectOriginComponent(); SelectedComponent = Session.Documents[0].SelectedToken; }
        else if (T == "sequence-view")   { ShowSequenceSheet = Directive.ToggleOn; }
        else if (T == "compile")         { (void)CompileActiveEntityClass(); }
        else if (T == "new-class")
        {
            if (ComponentEntityBinding* Bind = AccessActiveBinding())
            {
                Bind->ClassDefinition = ComponentClass::ComponentClassDefinition{};
                Bind->ClassDefinition.Title = "NewComponentClass";
                Bind->ClassDefinition.Storage.ResetWithSpatialOrigin("Origin");
                Bind->RootGeometryToken = {};
                Session.Documents[0].ClassDefinition = Bind->ClassDefinition;
                Session.Documents[0].SelectedToken = Bind->ClassDefinition.Storage.QueryOriginToken();
                SelectedComponent = Session.Documents[0].SelectedToken;
            }
        }
        SelectedComponent = Session.Documents[0].SelectedToken;
        return;
    }
    if (G == "add")
    {
        using Cat = ComponentCategory;
        if      (T == "add-pivot")      (void)AddComponentOnActiveEntity(Cat::TransformPivot, "TransformPivot");
        else if (T == "add-constraint") (void)AddComponentOnActiveEntity(Cat::ConstraintInstance, "PhysicsConstraint");
        else if (T == "add-light")      (void)AddComponentOnActiveEntity(Cat::LightInstance, "PointLight");
        else if (T == "add-camera")     (void)AddComponentOnActiveEntity(Cat::CameraInstance, "PilotCamera");
        else if (T == "add-collider")   (void)AddComponentOnActiveEntity(Cat::CollisionVolume, "BoxCollider");
        else if (T == "add-body")       (void)AddComponentOnActiveEntity(Cat::RigidBodyInstance, "RigidBody");
        return;
    }
    if (G == "simulate")
    {
        if      (T == "play" && Session.SimulationActive != Directive.ToggleOn) Session.ToggleSimulation();
        else if (T == "kick")
        {
            const auto Target = SelectedComponent.Valid()
                ? SelectedComponent : Session.Documents[0].ClassDefinition.Storage.QueryOriginToken();
            Session.TriggerConstraintKick(Target);
        }
        else if (T == "reset-motion") Session.ResetMotionKinematics();
        else if (T == "drawer")       ShowPayloadDrawer = Directive.ToggleOn;
        return;
    }
    if (G == "navigate")
    {
        if      (T == "turntable") Session.RenderOptions.TurntableEnabled = Directive.ToggleOn;
        else if (T == "dot-floor") Session.RenderOptions.ShowDotFloor = Directive.ToggleOn;
        else if (T == "helpers")   ShowHelpers = Directive.ToggleOn;
        // "focus" falls through to EditorLifecycle's shared F-frame handler
    }
}

void ComponentCanvasAdapter::SynchronizeToolDeckReading(ToolShelf& Deck)
{
    if (std::string_view(Deck.QueryActiveWorkspace().Key) != "ComponentEditor") return;
    Deck.SelectActiveTool("select", PanToolSelected ? "pan" : "pick");
    Deck.AssignToolToggle("edit", "sequence-view", ShowSequenceSheet);
    Deck.AssignToolToggle("simulate", "play",   Session.SimulationActive);
    Deck.AssignToolToggle("simulate", "drawer", ShowPayloadDrawer);
    Deck.AssignToolToggle("navigate", "turntable", Session.RenderOptions.TurntableEnabled);
    Deck.AssignToolToggle("navigate", "dot-floor", Session.RenderOptions.ShowDotFloor);
    Deck.AssignToolToggle("navigate", "helpers",   ShowHelpers);
}

} // namespace Frontier::Workspaces::Shared
