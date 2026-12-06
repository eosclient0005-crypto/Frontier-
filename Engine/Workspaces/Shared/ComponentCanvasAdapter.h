/*============================================================================================================================================
                                                    COMPONENTCANVASADAPTER.H
============================================================================================================================================*/
// 🧩 Phase 0 U4 Component Editor canvas adapter on the unified world viewport: binds a per-entity ComponentClassDocument
//    + sparse ComponentWorldPlacementRegister to each selected entity on the active Component layer, projects live
//    pivot / constraint / collider / light / camera / rigid-body helpers onto the shared EditorCamera, supports direct
//    helper pick & drag (root geometry drags move the actual world entity), and routes the full ComponentEditor ToolDeck
//    without spinning up the standalone Component workspace window or renderer.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/Shared/SharedLayerSurfaceOps.h"
#include "Engine/Workspaces/ComponentEditor/ComponentWorkspaceSession.h"
#include "Engine/ComponentClass/ComponentWorldPlacement.h"

#include <unordered_map>

namespace Frontier::Workspaces::Shared
{

using ComponentEditor::ComponentWorkspaceSession;

struct ComponentEntityBinding
{
    OutlinerSlotToken                           Slot               {};
    ComponentClass::ComponentClassDefinition    ClassDefinition    {};
    ComponentClass::ComponentInstanceToken      RootGeometryToken  {};
    ComponentClass::WorldPlacementToken         PlacementToken     {};
    uint32_t                                    CompileCount       = 0u;
    bool                                        Compiled           = false;
};

struct ProjectedComponentHelper
{
    ComponentClass::ComponentInstanceToken Token     {};
    ComponentClass::ComponentCategory      Category  {};
    Point2D                                ScreenPos {};
    float                                  ViewDepth = 0.0f;
    Mathematics::Axis3D                    WorldPos  {};
};

class ComponentCanvasAdapter final : public WorkspaceCanvasAdapter
{
public:
    [[nodiscard]] ToolDeckHostSurface       QueryHostSurface() const noexcept override { return ToolDeckHostSurface::ComponentEditor; }
    [[nodiscard]] World::WorkspaceAccessBit QueryWorkspaceBit() const noexcept override { return World::WorkspaceAccessBit::Component; }
    [[nodiscard]] std::string_view          QueryDisplayLabel() const noexcept override { return "Component Editor"; }

    void ResetWorldBindings() noexcept override;
    void ActivateReading(const World::WorkspaceLayerReading& NextReading) override;
    void SynchronizeFromWorld() override;
    [[nodiscard]] bool FlushToWorld() override;
    [[nodiscard]] bool HandleCanvasPointer(const CanvasPointerSample& Sample) override;
    void TickSimulation(double DeltaSeconds);

    void PresentOverlay(
        PixelSpace&                                    Surface,
        const GeometricRaster::PerspectiveCameraBasis& Camera,
        Rectangle2D                                    LogicalCanvas) override;

    void ApplyDefaultShading(ViewportDisplaySettings& InOutSettings) const noexcept override
    {
        InOutSettings.RenderEngineIndex   = 1u; // OpenPBR Direct lit + live component helpers
        InOutSettings.DebugChannelIndex   = 0u;
        InOutSettings.MatcapChannelIndex  = 0u;
        InOutSettings.MatcapShadowIndex   = 1u;
        InOutSettings.MatcapCavityEnabled = true;
    }

    [[nodiscard]] bool VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept override;
    void               ExecuteToolDeckDirective(const ToolDeckDirective& Directive) override;
    void               SynchronizeToolDeckReading(ToolShelf& Deck) override;

    // ---- Direct shared-layer component entry points --------------------------------------------------------
    [[nodiscard]] bool AddComponentOnActiveEntity(
        ComponentClass::ComponentCategory     Category,
        std::string_view                      Title,
        ComponentClass::ComponentTransform    InitialLocal = {},
        ComponentClass::PhysicsConstraintCategory ConstraintCategory = ComponentClass::PhysicsConstraintCategory::Fixed);
    [[nodiscard]] bool SelectComponent(ComponentClass::ComponentInstanceToken Token);
    [[nodiscard]] bool TranslateSelectedComponentLocal(Mathematics::Axis3D DeltaMeters);
    [[nodiscard]] bool CompileActiveEntityClass();
    [[nodiscard]] bool SelectEntityInActiveLayer(OutlinerSlotToken Slot);

    [[nodiscard]] OutlinerSlotToken                      QueryActiveEntitySlot() const noexcept { return ActiveSlot; }
    [[nodiscard]] const ComponentEntityBinding*          QueryActiveBinding() const noexcept;
    [[nodiscard]] ComponentEntityBinding*                AccessActiveBinding() noexcept;
    [[nodiscard]] ComponentClass::ComponentInstanceToken QuerySelectedComponent() const noexcept { return SelectedComponent; }
    [[nodiscard]] const ComponentClass::ComponentWorldPlacementRegister& QueryPlacements() const noexcept { return Placements; }
    [[nodiscard]] ComponentWorkspaceSession&             AccessSession() noexcept { return Session; }
    [[nodiscard]] uint64_t                               QueryLastFlushRevision() const noexcept { return LastFlushRevision; }

private:
    void SwitchActiveEntity(OutlinerSlotToken Slot, std::size_t ObjectIndex);
    [[nodiscard]] OutlinerSlotToken ResolveTargetSlot(std::size_t& OutObjectIndex) const noexcept;
    [[nodiscard]] Mathematics::Axis3D EvaluateComponentWorldPosition(
        const ComponentEntityBinding& Binding,
        ComponentClass::ComponentInstanceToken Token) const noexcept;
    void ApplyRootGeometryEditToWorld();
    bool PersistSelectedComponentOverride();

    ComponentWorkspaceSession                                Session           {};
    ComponentClass::ComponentWorldPlacementRegister          Placements        {};
    std::vector<ActiveLayerGeometrySlice>                    Slices            {};
    std::unordered_map<uint32_t, ComponentEntityBinding>     BindingsBySlotId  {};
    OutlinerSlotToken                                        ActiveSlot        {};
    std::size_t                                              ActiveObjectIndex = 0u;
    ComponentClass::ComponentInstanceToken                   SelectedComponent {};
    std::vector<ProjectedComponentHelper>                    LastHelpers       {};
    Mathematics::Axis3D                                      EntityHalfExtents { 0.5f, 0.5f, 0.5f };

    bool        ShowHelpers       = true;
    bool        ShowPayloadDrawer = false;
    bool        ShowSequenceSheet = false;
    bool        PanToolSelected   = false;
    bool        DraggingComponent = false;
    Point2D     DragAnchorCursor  {};
    Mathematics::Axis3D DragStartWorld {};
    uint64_t    LastFlushRevision = 0ull;

    Rectangle2D LastAddPivotRect   {};
    Rectangle2D LastAddJointRect   {};
    Rectangle2D LastAddColliderRect{};
    Rectangle2D LastCompileRect    {};
    Rectangle2D LastPlayRect       {};
};

} // namespace Frontier::Workspaces::Shared
