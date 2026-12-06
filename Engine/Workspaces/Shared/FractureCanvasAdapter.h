/*============================================================================================================================================
                                                     FRACTURECANVASADAPTER.H
============================================================================================================================================*/
// 💥 Phase 0 U4 Fracture canvas adapter on the unified world viewport: generalizes single-object Fracture attach to
//    ALL visible entities on the active Fracture layer (multi-object assemblies share one world-frame Voronoi CSG
//    partition), projects real fragment cell outlines + impact energy heat + reticle onto the shared EditorCamera,
//    runs Jolt cell preview, and commits baked fragments as live world entities under a nested `Fractured` child layer.

#pragma once

//------------------------------------------------------------------------------------------------------------------------
//                                                        INCLUDES
//------------------------------------------------------------------------------------------------------------------------

#include "Engine/Workspaces/Shared/SharedLayerSurfaceOps.h"
#include "Engine/Workspaces/Fracture/FractureWorkspaceSession.h"

namespace Frontier::Workspaces::Shared
{

struct FractureSourceBinding
{
    OutlinerSlotToken                 Slot          {};
    std::size_t                       ObjectIndex   = 0u;
    std::string                       Title         {};
    MaterialSpace::SurfaceMaterial    Material      {};
    Mathematics::Axis3D               WorldMin      {};
    Mathematics::Axis3D               WorldMax      {};
    Mathematics::Axis3D               WorldCentroid {};
};

struct FractureCommitSummary
{
    bool                            Committed          = false;
    World::WorkspaceLayerToken      FracturedLayer     {};
    OutlinerSlotToken               FracturedFolderSlot{};
    std::vector<OutlinerSlotToken>  SpawnedFragments   {};
    std::string                     Diagnostic         {};
};

class FractureCanvasAdapter final : public WorkspaceCanvasAdapter
{
public:
    [[nodiscard]] ToolDeckHostSurface       QueryHostSurface() const noexcept override { return ToolDeckHostSurface::Fracture; }
    [[nodiscard]] World::WorkspaceAccessBit QueryWorkspaceBit() const noexcept override { return World::WorkspaceAccessBit::Fracture; }
    [[nodiscard]] std::string_view          QueryDisplayLabel() const noexcept override { return "Fracture"; }

    void ResetWorldBindings() noexcept override;
    void ActivateReading(const World::WorkspaceLayerReading& NextReading) override;
    void SynchronizeFromWorld() override;
    [[nodiscard]] bool FlushToWorld() override;
    [[nodiscard]] bool HandleCanvasPointer(const CanvasPointerSample& Sample) override;

    void TickSimulation(double DeltaSeconds);
    [[nodiscard]] bool QueryRequiresContinuousRefresh() const noexcept { return Session.Playing || AimImpactArmed; }

    void PresentOverlay(
        PixelSpace&                                    Surface,
        const GeometricRaster::PerspectiveCameraBasis& Camera,
        Rectangle2D                                    LogicalCanvas) override;

    void ApplyDefaultShading(ViewportDisplaySettings& InOutSettings) const noexcept override
    {
        InOutSettings.RenderEngineIndex   = 0u; // MatCap Clay + projected Voronoi energy cell outlines
        InOutSettings.DebugChannelIndex   = 0u;
        InOutSettings.MatcapChannelIndex  = 0u;
        InOutSettings.MatcapShadowIndex   = 1u;
        InOutSettings.MatcapCavityEnabled = true;
    }

    [[nodiscard]] bool VerifyToolDeckSupport(const ToolDeckDirective& Directive) const noexcept override;
    void               ExecuteToolDeckDirective(const ToolDeckDirective& Directive) override;
    void               SynchronizeToolDeckReading(ToolShelf& Deck) override;

    // ---- Direct shared-layer fracture entry points ---------------------------------------------------------
    [[nodiscard]] bool BindActiveLayerSources(bool ForceRepartition = false, std::string* OutDiagnostic = nullptr);
    void                 RunPartition();
    [[nodiscard]] bool StrikeAtWorldPoint(Mathematics::Axis3D WorldPoint, Mathematics::Axis3D WorldNormal);
    [[nodiscard]] FractureCommitSummary CommitFragmentsToNestedLayer(
        bool HideOriginalSources = true,
        bool ExplodeCommittedCells = false);

    void SetExplodeFactor(float Factor01) noexcept { ExplodeFactor = std::clamp(Factor01, 0.0f, 1.0f); }
    [[nodiscard]] float QueryExplodeFactor() const noexcept { return ExplodeFactor; }
    void AssignCellBudget(uint32_t Ceiling) noexcept;

    [[nodiscard]] Fracture::FractureWorkspaceSession&       AccessSession() noexcept { return Session; }
    [[nodiscard]] const Fracture::FractureWorkspaceSession& InspectSession() const noexcept { return Session; }
    [[nodiscard]] std::span<const FractureSourceBinding>    QuerySourceBindings() const noexcept { return SourceBindings; }
    [[nodiscard]] const FractureCommitSummary&              QueryLastCommit() const noexcept { return LastCommit; }
    [[nodiscard]] bool                                      IsAimingImpact() const noexcept { return AimImpactArmed; }

private:
    [[nodiscard]] uint64_t ComputeSourcesSignature() const noexcept;
    [[nodiscard]] const FractureSourceBinding* MatchSourceForWorldPoint(Mathematics::Axis3D WorldPoint) const noexcept;
    [[nodiscard]] World::WorkspaceLayerToken   QueryPrimaryActiveLayer() const noexcept;

    Fracture::FractureWorkspaceSession     Session           {};
    std::vector<ActiveLayerGeometrySlice>  Slices            {};
    std::vector<FractureSourceBinding>     SourceBindings    {};
    FractureCommitSummary                  LastCommit        {};
    uint64_t                               BoundSignature    = 0ull;
    float                                  ExplodeFactor     = 0.0f;
    bool                                   AimImpactArmed    = false;
    bool                                   ShowCellOutlines  = true;
    bool                                   ShowWavefronts    = false;
    std::string                            LastDiagnostic    {};

    Rectangle2D LastFractureChipRect {};
    Rectangle2D LastExplodeChipRect  {};
    Rectangle2D LastCellsChipRect    {};
    Rectangle2D LastAimChipRect      {};
    Rectangle2D LastCommitChipRect   {};
    Rectangle2D LastPlayChipRect     {};
};

} // namespace Frontier::Workspaces::Shared
