/*============================================================================================================================================
                                              UNIFIEDVIEWPORTSWITCHVALIDATION.CPP
============================================================================================================================================*/
// 🧩 Phase 0 U3-c headless validation: single EditorLifecycle driving Scene, Sketcher, UV, Paint & Material through
//    UnifiedWorkspaceViewportHost against ONE ShowcaseWorldSceneBundle, ONE OutlinerPanel, ONE ViewportPanel, ONE
//    InspectorPanel and ONE EditorCamera.
//    Gate 1: Shared-shell bootstrap, CAD Bench + Set Dressing layers, entry shading & active-reading filtering.
//    Gate 2: 50 live workspace switches (10 full cycles) — pointer identity, zero camera drift, live-heap ledger, RSS.
//    Gate 3: Empty-layer honesty, locked-layer edit refusal, hidden-layer adapter unbinding.
//    Gate 4: Sketcher B-rep extrude (ToolDeck + E shortcut + amber handle drag), same-tick publish, UV adoption next tick.
//    Gate 5: UV UDIM 1001+N packing, sharp-seam same-tick flush, Split/Full/3D sheet regions, Tab, checker toggle, PBR PNG.
//    Gate 6: Revision retirement timeline, surface-texture-only revision independence, bundle rebind & lifecycle teardown.
//    Emits 03-SketcherSharedMatCap.png, 04-UvSharedMatCap.png & 05-UvSharedPbrToggle.png and asserts real pixel deltas.

#include "Engine/Components/Appearance/TypographyRepository.h"
#include "Engine/Components/Overlays/ToolDeckRepository.h"
#include "Engine/Components/Overlays/ToolShelf.h"
#include "Engine/Components/Panes/InspectorPanel.h"
#include "Engine/Components/Panes/OutlinerPanel.h"
#include "Engine/Components/Panes/ViewportPanel.h"
#include "Engine/Editor/OutlinerLayerAdapter.h"
#include "Engine/GeometricRaster/GlobalIllumination/ShowcaseGalleryScene.h"
#include "Engine/GeometricRaster/VulkanInterchange.h"
#include "Engine/GeometrySpace/Network/PolygonNetwork.h"
#include "Engine/Lifecycle/EditorLifecycle.h"
#include "Engine/Lifecycle/UnifiedWorkspaceViewportHost.h"
#include "Engine/Lifecycle/WorkspaceLifecycle.h"
#include "Engine/Workspaces/Shared/SketchCanvasAdapter.h"
#include "Engine/Workspaces/Shared/UvCanvasAdapter.h"
#include "Engine/World/GeometryRevisionRegister.h"
#include "Engine/World/WorkspaceLayerRegister.h"
#include "Exhibits/SoftwareCanvasRasterizer.h"

#include <imgui.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <malloc.h>
#include <fstream>
#include <new>
#include <string>
#include <string_view>
#include <vector>

//------------------------------------------------------------------------------------------------------------------------
//                                             PROCESS-WIDE LIVE HEAP LEDGER
//------------------------------------------------------------------------------------------------------------------------

namespace
{
std::atomic<int64_t> gLiveHeapBytes  { 0 };
std::atomic<int64_t> gLiveHeapBlocks { 0 };
std::atomic<int64_t> gPeakHeapBytes  { 0 };

void* TrackAllocation(std::size_t Bytes)
{
    void* Raw = std::malloc(std::max<std::size_t>(Bytes, 1u));
    if (Raw == nullptr) throw std::bad_alloc{};
    const std::size_t Usable = malloc_usable_size(Raw);
    const int64_t LiveNow = gLiveHeapBytes.fetch_add(static_cast<int64_t>(Usable), std::memory_order_relaxed) + static_cast<int64_t>(Usable);
    int64_t PriorPeak = gPeakHeapBytes.load(std::memory_order_relaxed);
    while (LiveNow > PriorPeak && !gPeakHeapBytes.compare_exchange_weak(PriorPeak, LiveNow, std::memory_order_relaxed)) {}
    gLiveHeapBlocks.fetch_add(1, std::memory_order_relaxed);
    return Raw;
}

void TrackDeallocation(void* Ptr) noexcept
{
    if (Ptr == nullptr) return;
    const std::size_t Usable = malloc_usable_size(Ptr);
    gLiveHeapBytes.fetch_sub(static_cast<int64_t>(Usable), std::memory_order_relaxed);
    gLiveHeapBlocks.fetch_sub(1, std::memory_order_relaxed);
    std::free(Ptr);
}
} // namespace

#if defined(__GNUC__)
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wmismatched-new-delete"
#endif

void* operator new(std::size_t Bytes) { return TrackAllocation(Bytes); }
void* operator new[](std::size_t Bytes) { return TrackAllocation(Bytes); }
void* operator new(std::size_t Bytes, const std::nothrow_t&) noexcept
{
    try { return TrackAllocation(Bytes); } catch (...) { return nullptr; }
}
void* operator new[](std::size_t Bytes, const std::nothrow_t&) noexcept
{
    try { return TrackAllocation(Bytes); } catch (...) { return nullptr; }
}
void operator delete(void* Ptr) noexcept { TrackDeallocation(Ptr); }
void operator delete[](void* Ptr) noexcept { TrackDeallocation(Ptr); }
void operator delete(void* Ptr, const std::nothrow_t&) noexcept { TrackDeallocation(Ptr); }
void operator delete[](void* Ptr, const std::nothrow_t&) noexcept { TrackDeallocation(Ptr); }
void operator delete(void* Ptr, std::size_t) noexcept { TrackDeallocation(Ptr); }
void operator delete[](void* Ptr, std::size_t) noexcept { TrackDeallocation(Ptr); }

#if defined(__GNUC__)
#pragma GCC diagnostic pop
#endif

namespace
{

using namespace Frontier;
using Frontier::Lifecycle::EditorLifecycle;
using Frontier::Lifecycle::WorkspaceSessionPanes;
using Frontier::Lifecycle::EditorAuthoringWorkspace;
using Frontier::Lifecycle::EditorStartupConfiguration;
using Frontier::Lifecycle::UnifiedWorkspaceViewportHost;
using Frontier::Workspaces::Shared::SketchCanvasAdapter;
using Frontier::Workspaces::Shared::UvCanvasAdapter;

int gPassed = 0;
int gFailed = 0;

[[nodiscard]] bool VerifyCheck(bool Condition, const std::string& Label)
{
    std::fflush(stdout);
    if (Condition)
    {
        ++gPassed;
        std::printf("[PASS] %s\n", Label.c_str());
    }
    else
    {
        ++gFailed;
        std::fprintf(stderr, "[FAIL] %s\n", Label.c_str());
    }
    return Condition;
}

[[nodiscard]] ToolDeckDirective BuildDirective(
    std::string_view WsKey, std::string_view GroupKey, std::string_view ToolKey, bool ToggleOn = true) noexcept
{
    ToolDeckDirective D {};
    const auto* W = ToolDeckRepository::FindWorkspace(WsKey);
    if (W == nullptr) return D;
    D.Workspace = W;
    D.ToggleOn  = ToggleOn;
    for (const auto& G : W->Groups)
    {
        if (GroupKey != G.Key) continue;
        D.Group = &G;
        for (const auto& T : G.Tools)
        {
            if (ToolKey == T.Key) { D.Tool = &T; break; }
        }
        break;
    }
    return D;
}

[[nodiscard]] int64_t ReadVmRssKiB() noexcept
{
    std::ifstream StatusFile("/proc/self/status");
    std::string   Line {};
    while (std::getline(StatusFile, Line))
    {
        if (Line.rfind("VmRSS:", 0u) == 0u)
        {
            long long KiB = 0;
            if (std::sscanf(Line.c_str() + 6, "%lld", &KiB) == 1) return static_cast<int64_t>(KiB);
        }
    }
    return 0;
}

[[nodiscard]] double ComputeMeanAbsPixelDelta(
    const Exhibits::SoftwareRasterCanvas& A,
    const Exhibits::SoftwareRasterCanvas& B)
{
    if (A.Width() != B.Width() || A.Height() != B.Height() || A.Width() == 0u) return 0.0;
    double Sum = 0.0;
    for (uint32_t Y = 0u; Y < A.Height(); ++Y)
    {
        for (uint32_t X = 0u; X < A.Width(); ++X)
        {
            const auto Pa = A.SamplePixel(X, Y);
            const auto Pb = B.SamplePixel(X, Y);
            Sum += (std::fabs(double(Pa.Red) - double(Pb.Red)) +
                    std::fabs(double(Pa.Green) - double(Pb.Green)) +
                    std::fabs(double(Pa.Blue) - double(Pb.Blue))) / 3.0;
        }
    }
    return Sum / double(A.Width() * A.Height());
}

[[nodiscard]] double EvaluateCameraDrift(
    const GeometricRaster::PerspectiveCameraBasis& A,
    const GeometricRaster::PerspectiveCameraBasis& B) noexcept
{
    const Mathematics::Axis3D DO = A.CameraOrigin - B.CameraOrigin;
    const Mathematics::Axis3D DT = A.TargetPoint  - B.TargetPoint;
    return std::sqrt(std::max(Mathematics::EvaluateDot(DO, DO), Mathematics::EvaluateDot(DT, DT)));
}

} // namespace

int main()
{
    std::printf("=== UnifiedViewportSwitchValidation (Phase 0 U3-c) ===\n");

    ImGuiContext* GuiSession = ImGui::CreateContext();
    ImGuiIO& Io = ImGui::GetIO();
    Io.ConfigFlags |= ImGuiConfigFlags_DockingEnable;
    Io.DisplaySize = ImVec2(1600.0f, 980.0f);
    Io.DeltaTime   = 1.0f / 60.0f;

    const std::filesystem::path RepoRoot = Exhibits::ResolveRepositoryRootPath();
    const std::filesystem::path ImageDir = RepoRoot / "Exhibits" / "Images" / "UnifiedViewport";
    std::filesystem::create_directories(ImageDir);

    TypographyRepository Typefaces {};
    (void)VerifyCheck(Typefaces.LoadRepository(RepoRoot / "EngineContent" / "FontsArchives") == 5u,
                "Gate 1: TypographyRepository loaded 5 font families");
    TypographyRepository::AssignCurrent(&Typefaces);
    int32_t DmSansGroup = Typefaces.ResolveGroupIndex("DM Sans");
    if (DmSansGroup < 0) DmSansGroup = 0;
    if (ImFont* Face = Typefaces.QueryFont(static_cast<uint32_t>(DmSansGroup), FontWeightClass::Regular))
    {
        Io.FontDefault = Face;
    }
    unsigned char* FontPixels = nullptr;
    int Fw = 0, Fh = 0;
    Io.Fonts->GetTexDataAsRGBA32(&FontPixels, &Fw, &Fh);

    GeometricRaster::VulkanInterchange Vulkan {};
    std::string VkDiag {};
    (void)VerifyCheck(Vulkan.InitializeInterchange(RepoRoot, &VkDiag), "Gate 1: VulkanInterchange ready (" + VkDiag + ")");
    const std::filesystem::path ShaderDir = std::filesystem::path(FRONTIER_COMPILED_SHADER_DIR);

    const int64_t HeapBytesBeforeEditor  = gLiveHeapBytes.load(std::memory_order_relaxed);
    const int64_t HeapBlocksBeforeEditor = gLiveHeapBlocks.load(std::memory_order_relaxed);

    {
        EditorLifecycle Editor {};
        EditorStartupConfiguration WorldCfg {};
        WorldCfg.FontRepositoryRoot        = RepoRoot / "EngineContent" / "FontsArchives";
        WorldCfg.PopulateShowcaseScene     = false;
        WorldCfg.PopulateBlankPlaneSkyScene = true;
        WorldCfg.VulkanDevice              = &Vulkan;
        WorldCfg.CompiledShaderDirectory   = ShaderDir;
        if (!VerifyCheck(Editor.Initialize(WorldCfg), "Gate 1: EditorLifecycle::Initialize with GPU Vulkan device"))
        {
            TypographyRepository::AssignCurrent(nullptr);
            ImGui::DestroyContext(GuiSession);
            return 1;
        }
        Io.Fonts->GetTexDataAsRGBA32(&FontPixels, &Fw, &Fh);
        Io.FontDefault = nullptr;

        WorkspaceSessionPanes* Panes = Editor.AccessWorkspaces().AccessActivePanes();
        if (!VerifyCheck(Panes != nullptr && Editor.AccessShowcaseScene() != nullptr,
                         "Gate 1: Shared WorkspaceSessionPanes & ShowcaseWorldSceneBundle allocated"))
        {
            Editor.Finalize();
            TypographyRepository::AssignCurrent(nullptr);
            ImGui::DestroyContext(GuiSession);
            return 1;
        }

        OutlinerPanel&   Outliner   = Panes->Outliner;
        ViewportPanel&   Viewport   = Panes->Viewport;
        InspectorPanel&  Inspector  = Panes->Inspector;
        auto&            Layers     = Editor.AccessLayerRegister();
        auto&            LayerAd    = Editor.AccessLayerAdapter();
        auto&            Revisions  = Editor.AccessRevisionRegister();
        auto&            Unified    = Editor.AccessUnifiedViewportHost();
        auto*            Bundle     = Editor.AccessShowcaseScene();

        OutlinerPanel*   ExpectedOutliner  = &Outliner;
        ViewportPanel*   ExpectedViewport  = &Viewport;
        InspectorPanel*  ExpectedInspector = &Inspector;
        auto*            ExpectedBundle    = Bundle;

        auto PresentIdleStep = [&](uint32_t Steps = 1u)
        {
            for (uint32_t S = 0u; S < Steps; ++S)
            {
                Io.FontDefault = nullptr;
                Io.DeltaTime   = 1.0f / 60.0f;
                ImGui::NewFrame();
                (void)Editor.ExecuteAuthoringTick(1.0 / 60.0);
                ImGui::Render();
            }
        };

        auto CaptureEditorCanvas = [&](const std::filesystem::path& OutPath) -> Exhibits::SoftwareRasterCanvas
        {
            constexpr uint32_t W = 1600u, H = 980u;
            for (int TickIdx = 0; TickIdx < 3; ++TickIdx)
            {
                Io.DisplaySize = ImVec2(static_cast<float>(W), static_cast<float>(H));
                Io.DeltaTime   = 1.0f / 60.0f;
                Io.FontDefault = nullptr;
                ImGui::NewFrame();
                Editor.RefreshShowcaseViewportRaster();
                Editor.PresentPrimaryEditorImGui(1.0 / 60.0);
                ImGui::Render();
            }
            Exhibits::SoftwareRasterCanvas Canvas { W, H, { 12u, 12u, 14u, 255u } };
            Canvas.RasterizeImGuiBatches(ImGui::GetDrawData());
            if (VerifyCheck(Canvas.WritePngFile(OutPath), "Shared-shell PNG written: " + OutPath.filename().string()))
            {
                std::printf("[PASS] Shared-shell PNG: %s\n", OutPath.filename().c_str());
            }
            return Canvas;
        };

        // ---- Gate 1: CAD Bench + Set Dressing fixture on the shared world --------------------------------------
        const uint32_t CadMask = World::ToWorkspaceMask(World::WorkspaceAccessBit::Scene) |
                                 World::ToWorkspaceMask(World::WorkspaceAccessBit::Sketcher) |
                                 World::ToWorkspaceMask(World::WorkspaceAccessBit::Uv) |
                                 World::ToWorkspaceMask(World::WorkspaceAccessBit::Paint) |
                                 World::ToWorkspaceMask(World::WorkspaceAccessBit::Material) |
                                 World::ToWorkspaceMask(World::WorkspaceAccessBit::Bake);
        const uint32_t DressMask = World::ToWorkspaceMask(World::WorkspaceAccessBit::Scene) |
                                   World::ToWorkspaceMask(World::WorkspaceAccessBit::Paint);
        const World::WorkspaceLayerToken CadLayer = Layers.ConstructLayer(
            "CAD Bench", CadMask, {}, { 222u, 162u, 98u, 255u });
        const World::WorkspaceLayerToken DressLayer = Layers.ConstructLayer(
            "Set Dressing", DressMask, {}, { 150u, 160u, 175u, 255u });
        const World::WorkspaceLayerToken EmptyCadLayer = Layers.ConstructLayer(
            "Empty CAD", CadMask, {}, { 120u, 132u, 150u, 255u });
        LayerAd.SynchronizeFromRegister();

        const OutlinerSlotToken CrateSlot = GeometricRaster::ConstructShowcaseModelInOutliner(
            Outliner, *Bundle, "CAD Crate", { 214u, 196u, 168u, 255u }, { -0.95f, 3.10f, 0.0f });
        const OutlinerSlotToken CylSlot = GeometricRaster::ConstructShowcaseModelInOutliner(
            Outliner, *Bundle, "CAD Cylinder", { 198u, 206u, 214u, 255u }, { 0.35f, 3.10f, 0.0f });
        const OutlinerSlotToken SphereSlot = GeometricRaster::ConstructShowcaseModelInOutliner(
            Outliner, *Bundle, "Scene Only Sphere", { 180u, 186u, 196u, 255u }, { 1.45f, 2.10f, 0.0f });

        PresentIdleStep(3u);
        LayerAd.SynchronizeFromRegister();
        const World::InstanceToken CrateInst  = LayerAd.QueryInstanceForSlot(CrateSlot);
        const World::InstanceToken CylInst    = LayerAd.QueryInstanceForSlot(CylSlot);
        const World::InstanceToken SphereInst = LayerAd.QueryInstanceForSlot(SphereSlot);

        (void)VerifyCheck(CrateSlot.Valid() && CylSlot.Valid() && SphereSlot.Valid() &&
                    CrateInst.QueryValid() && CylInst.QueryValid() && SphereInst.QueryValid(),
                    "Gate 1: Crate, Cylinder & Scene-Only Sphere constructed with valid world instance tokens");

        const std::array<World::InstanceToken, 2u> CadInstances {{ CrateInst, CylInst }};
        const std::array<World::InstanceToken, 1u> DressInstances {{ SphereInst }};
        Layers.AssignInstancesToLayer(CadInstances, CadLayer);
        Layers.AssignInstancesToLayer(DressInstances, DressLayer);
        Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Sketcher, CadLayer);
        Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Uv, CadLayer);
        Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Paint, CadLayer);
        Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Material, CadLayer);
        LayerAd.SynchronizeFromRegister();

        (void)VerifyCheck(Layers.VerifyInstanceInActiveReading(CrateInst, World::WorkspaceAccessBit::Sketcher) &&
                    Layers.VerifyInstanceInActiveReading(CylInst, World::WorkspaceAccessBit::Sketcher) &&
                    !Layers.VerifyInstanceInActiveReading(SphereInst, World::WorkspaceAccessBit::Sketcher),
                    "Gate 1: CAD Bench active reading includes Crate & Cylinder and excludes Scene/Paint-only Sphere");

        (void)VerifyCheck(Outliner.QueryWorkspaceRenderVisibility(CrateSlot) &&
                    Outliner.QueryWorkspaceRenderVisibility(CylSlot) &&
                    Outliner.QueryWorkspaceRenderVisibility(SphereSlot),
                    "Gate 1: Scene workspace stays unfiltered (all 3 specimens visible regardless of layer mask)");

        Outliner.SelectSingle(CrateSlot);
        Editor.AssignShowcaseCameraPose({ -0.25f, -0.95f, 2.65f }, { -0.45f, 3.10f, 0.85f });
        PresentIdleStep(8u);

        const std::size_t CrateObjIdx  = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Bundle, CrateSlot);
        auto* CrateGeom = GeometricRaster::ResolveShowcaseGeometryAsset(
            *Bundle, Bundle->Scene.ClusterInstances[Bundle->Objects[CrateObjIdx].ClusterInstanceIndex]);
        (void)VerifyCheck(CrateGeom != nullptr, "Gate 1: Live Crate ShowcaseGeometryAsset resolved from shared bundle");

        (void)VerifyCheck(Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Sketcher) &&
                    Viewport.QueryDisplaySettings().RenderEngineIndex == 0u &&
                    Viewport.QueryDisplaySettings().MatcapChannelIndex == 0u &&
                    Outliner.QueryWorkspaceRenderVisibility(CrateSlot) &&
                    Outliner.QueryWorkspaceRenderVisibility(CylSlot) &&
                    !Outliner.QueryWorkspaceRenderVisibility(SphereSlot),
                    "Gate 1: Sketcher entry applies MatCap Clay & filters Outliner to active Sketcher layer");
        PresentIdleStep(2u);

        // ---- Gate 2: 10-cycle x 5-workspace switch storm (50 switches) ------------------------------------------
        struct WorkspaceExpectation
        {
            EditorAuthoringWorkspace Workspace;
            ToolDeckHostSurface      HostSurface;
            const char*              DeckKey;
        };
        constexpr std::array<WorkspaceExpectation, 5u> AllFive {{
            { EditorAuthoringWorkspace::Scene,    ToolDeckHostSurface::WorldEditor,  "Scene"    },
            { EditorAuthoringWorkspace::Sketcher, ToolDeckHostSurface::Sketcher,     "Sketcher" },
            { EditorAuthoringWorkspace::Uv,       ToolDeckHostSurface::Uv,           "UV"       },
            { EditorAuthoringWorkspace::Paint,    ToolDeckHostSurface::TexturePaint, "Paint"    },
            { EditorAuthoringWorkspace::Material, ToolDeckHostSurface::Material,     "Material" },
        }};

        bool ShellPointersStable = true;
        bool DeckHostsMatch      = true;
        for (const auto& Exp : AllFive)
        {
            (void)Editor.ActivateAuthoringWorkspace(Exp.Workspace);
            PresentIdleStep(2u);
            WorkspaceSessionPanes* Now = Editor.AccessWorkspaces().AccessActivePanes();
            ShellPointersStable = ShellPointersStable && Now != nullptr &&
                &Now->Outliner == ExpectedOutliner && &Now->Viewport == ExpectedViewport &&
                &Now->Inspector == ExpectedInspector && Editor.AccessShowcaseScene() == ExpectedBundle;
            DeckHostsMatch = DeckHostsMatch &&
                (Viewport.AccessToolShelf().QueryActiveHost() == Exp.HostSurface) &&
                (std::string_view(Viewport.AccessToolShelf().QueryActiveWorkspace().Key) == Exp.DeckKey);
        }
        (void)VerifyCheck(ShellPointersStable,
                    "Gate 2: Outliner, Viewport, Inspector & ShowcaseWorldSceneBundle pointers identical across all 5 workspaces");
        (void)VerifyCheck(DeckHostsMatch,
                    "Gate 2: Single shared ToolShelf switches active host & workspace key in-place (no pane recreation)");

        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Scene);
        Outliner.SelectSingle(CrateSlot);
        Editor.AssignShowcaseCameraPose({ -0.25f, -0.95f, 2.65f }, { -0.45f, 3.10f, 0.85f });
        PresentIdleStep(6u);
        const auto CameraBeforeStorm = ExpectedBundle->EditorCamera;
        const uint64_t SwitchesBefore = Unified.QueryWorkspaceSwitchCount();

        // Warm one full cycle so first-entry shader/resource allocations are outside the measured window.
        constexpr std::array<EditorAuthoringWorkspace, 5u> CycleOrder {{
            EditorAuthoringWorkspace::Sketcher,
            EditorAuthoringWorkspace::Uv,
            EditorAuthoringWorkspace::Paint,
            EditorAuthoringWorkspace::Material,
            EditorAuthoringWorkspace::Scene,
        }};
        for (EditorAuthoringWorkspace Ws : CycleOrder)
        {
            (void)Editor.ActivateAuthoringWorkspace(Ws);
            PresentIdleStep(2u);
        }
        const uint64_t SwitchesAtMeasure = Unified.QueryWorkspaceSwitchCount();
        const int64_t HeapBytes0  = gLiveHeapBytes.load(std::memory_order_relaxed);
        const int64_t HeapBlocks0 = gLiveHeapBlocks.load(std::memory_order_relaxed);
        const int64_t RssKiB0     = ReadVmRssKiB();

        bool StormIdentityOk = true;
        bool StormSelectionOk = true;
        double MaxCameraDrift = 0.0;
        for (uint32_t Cycle = 0u; Cycle < 10u; ++Cycle)
        {
            for (EditorAuthoringWorkspace Ws : CycleOrder)
            {
                (void)Editor.ActivateAuthoringWorkspace(Ws);
                PresentIdleStep(2u);
                WorkspaceSessionPanes* Now = Editor.AccessWorkspaces().AccessActivePanes();
                StormIdentityOk = StormIdentityOk && Now != nullptr &&
                    &Now->Outliner == ExpectedOutliner && &Now->Viewport == ExpectedViewport &&
                    &Now->Inspector == ExpectedInspector && Editor.AccessShowcaseScene() == ExpectedBundle;
                StormSelectionOk = StormSelectionOk && (Outliner.QueryPrimarySelection() == CrateSlot);
                MaxCameraDrift = std::max(MaxCameraDrift, EvaluateCameraDrift(ExpectedBundle->EditorCamera, CameraBeforeStorm));
            }
        }
        const int64_t HeapBytes1  = gLiveHeapBytes.load(std::memory_order_relaxed);
        const int64_t HeapBlocks1 = gLiveHeapBlocks.load(std::memory_order_relaxed);
        const int64_t RssKiB1     = ReadVmRssKiB();
        const int64_t HeapDelta   = HeapBytes1 - HeapBytes0;
        const int64_t BlockDelta  = HeapBlocks1 - HeapBlocks0;
        std::printf("[INFO] 10-cycle heap: live delta = %+lld B (%+lld blocks), VmRSS %lld -> %lld KiB, max camera drift = %.3e m\n",
                    static_cast<long long>(HeapDelta), static_cast<long long>(BlockDelta),
                    static_cast<long long>(RssKiB0), static_cast<long long>(RssKiB1), MaxCameraDrift);

        (void)VerifyCheck(StormIdentityOk && StormSelectionOk,
                    "Gate 2: 50 switches (10x Scene->Sketcher->UV->Paint->Material->Scene) kept identical shell pointers & Crate selection");
        const uint64_t SwitchesAfter = Unified.QueryWorkspaceSwitchCount();
        (void)VerifyCheck(SwitchesAfter == SwitchesAtMeasure + 50u && SwitchesAtMeasure >= SwitchesBefore + 5u,
                    "Gate 2: UnifiedWorkspaceViewportHost recorded every explicit workspace entry");
        constexpr int64_t kHeapGrowthBudgetBytes = 256 * 1024; // 256 KiB across 50 live workspace switches + ticks
        (void)VerifyCheck(HeapDelta <= kHeapGrowthBudgetBytes && BlockDelta == 0,
                    "Gate 2: 10-cycle live heap grew <= 256 KiB with zero leaked blocks (" +
                    std::to_string(HeapDelta) + " B, " + std::to_string(BlockDelta) + " blocks)");
        (void)VerifyCheck(MaxCameraDrift < 1.0e-5,
                    "Gate 2: Workspace switches never auto-framed camera (max drift " + std::to_string(MaxCameraDrift) + " m)");
        (void)VerifyCheck(Viewport.QueryDisplaySettings().RenderEngineIndex == 2u,
                    "Gate 2: Returning to Scene restores Surfel GI (render engine 2)");

        const auto CamBeforeExplicitFit = ExpectedBundle->EditorCamera;
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Sketcher);
        PresentIdleStep(1u);
        Editor.DispatchToolDeckDirective(BuildDirective("Sketcher", "navigate", "fit"));
        PresentIdleStep(2u);
        (void)VerifyCheck(EvaluateCameraDrift(ExpectedBundle->EditorCamera, CamBeforeExplicitFit) > 0.05,
                    "Gate 2: Explicit Sketcher navigate/fit frames selection on user request only");
        Editor.AssignShowcaseCameraPose({ -0.25f, -0.95f, 2.65f }, { -0.45f, 3.10f, 0.85f });
        PresentIdleStep(2u);

        // ---- Gate 3: Empty-layer honesty, lock & visibility gating ----------------------------------------------
        auto& Sketch = Unified.AccessSketchAdapter();
        auto& Uv     = Unified.AccessUvAdapter();
        const ToolDeckDirective ExtrudeDir = BuildDirective("Sketcher", "solid", "extrude");

        const bool WrongMaskAccepted = Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Sketcher, DressLayer);
        (void)VerifyCheck(!WrongMaskAccepted &&
                    Layers.QueryPrimaryActiveLayer(World::WorkspaceAccessBit::Sketcher) == CadLayer,
                    "Gate 3: Activating Scene/Paint-only Set Dressing in Sketcher refused by workspace access mask");

        Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Sketcher, EmptyCadLayer);
        LayerAd.SynchronizeFromRegister();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Scene);
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Sketcher);
        Outliner.SelectSingle(CrateSlot);
        PresentIdleStep(2u);
        (void)VerifyCheck(Sketch.QueryReadingEmpty() && Sketch.QueryOverlayReading().BoundInstanceCount == 0u,
                    "Gate 3: Sketcher reports honest empty reading when active layer has 0 Sketcher-compatible instances");
        const uint64_t RevBeforeGated = CrateGeom->Network.NetworkRevision;
        const bool GatedSupported = Editor.QueryToolDeckDirectiveSupported(ExtrudeDir);
        Editor.DispatchToolDeckDirective(ExtrudeDir);
        PresentIdleStep(1u);
        (void)VerifyCheck(!GatedSupported && CrateGeom->Network.NetworkRevision == RevBeforeGated &&
                    (Sketch.FindBrepLink(CrateSlot) == nullptr || Sketch.FindBrepLink(CrateSlot)->ExtrusionCount == 0u),
                    "Gate 3: Sketcher solid/extrude refused & left world untouched on empty active reading");

        Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Uv, EmptyCadLayer);
        LayerAd.SynchronizeFromRegister();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Uv);
        PresentIdleStep(2u);
        (void)VerifyCheck(Uv.QueryReadingEmpty() && Uv.QueryBoundSlices().empty() &&
                    Uv.InspectUvSession().Asset.Network.Faces.empty(),
                    "Gate 3: UV empty reading binds 0 slices & adopts an empty UV network");

        Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Paint, DressLayer);
        LayerAd.SynchronizeFromRegister();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Paint);
        PresentIdleStep(2u);
        const bool PaintHasSphere = Unified.InspectActiveAdapter() != nullptr &&
            !Unified.InspectActiveAdapter()->QueryReadingEmpty() &&
            Unified.InspectActiveAdapter()->QueryOverlayReading().BoundInstanceCount == 1u;
        Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Material, EmptyCadLayer);
        LayerAd.SynchronizeFromRegister();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Material);
        PresentIdleStep(2u);
        const bool MaterialEmpty = Unified.InspectActiveAdapter() != nullptr &&
            Unified.InspectActiveAdapter()->QueryReadingEmpty();
        (void)VerifyCheck(PaintHasSphere && MaterialEmpty,
                    "Gate 3: Paint reads Set Dressing Sphere (1 instance) while Material honestly reports empty on Empty CAD");

        Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Sketcher, CadLayer);
        Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Uv, CadLayer);
        Layers.AssignLayerLock(CadLayer, true);
        LayerAd.SynchronizeFromRegister();
        (void)VerifyCheck(Layers.VerifyLayerLocked(CadLayer) &&
                    !Layers.VerifyInstanceEditable(CrateInst, World::WorkspaceAccessBit::Sketcher) &&
                    !Layers.VerifyInstanceEditable(CylInst, World::WorkspaceAccessBit::Uv) &&
                    Layers.VerifyInstanceInActiveReading(CrateInst, World::WorkspaceAccessBit::Sketcher),
                    "Gate 3: Locked CAD Bench stays readable but refuses instance edits in Sketcher & UV");
        Layers.AssignLayerLock(CadLayer, false);

        Layers.AssignLayerVisibility(CadLayer, false);
        LayerAd.SynchronizeFromRegister();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Uv);
        PresentIdleStep(2u);
        (void)VerifyCheck(!Outliner.QueryWorkspaceRenderVisibility(CrateSlot) &&
                    Uv.QueryBoundSlices().empty() && Uv.QueryReadingEmpty(),
                    "Gate 3: Hidden CAD Bench removes instances from Outliner workspace visibility & UV binding");
        Layers.AssignLayerVisibility(CadLayer, true);
        LayerAd.SynchronizeFromRegister();

        // ---- Gate 4: Sketcher B-rep extrude -> same-tick publish -> next-tick UV adoption -------------------------
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Sketcher);
        Outliner.SelectSingle(CrateSlot);
        PresentIdleStep(2u);
        (void)VerifyCheck(Sketch.QueryBoundBrepCount() == 2u && Sketch.FindBrepLink(CrateSlot) != nullptr &&
                    Sketch.FindBrepLink(CrateSlot)->BRepBound,
                    "Gate 4: Sketcher entry bound exact B-rep bodies for Crate & Cylinder");

        const auto* CrateLink = Sketch.FindBrepLink(CrateSlot);
        const World::InstanceToken CrateInstNow = LayerAd.QueryInstanceForSlot(CrateSlot);
        World::GeometryInstanceToken CrateGeomTok = Revisions.FindByInstance(CrateInstNow);
        if (!CrateGeomTok.QueryValid() && Sketch.FindBrepLink(CrateSlot) != nullptr)
        {
            CrateGeomTok = Sketch.FindBrepLink(CrateSlot)->Geometry;
        }
        std::printf("[INFO] Gate 4 tokens: Gate1Inst=(%u,g%u) NowInst=(%u,g%u) LinkGeomValid=%d RegFindValid=%d\n",
                    CrateInst.SlotIndex, unsigned(CrateInst.Generation),
                    CrateInstNow.SlotIndex, unsigned(CrateInstNow.Generation),
                    (Sketch.FindBrepLink(CrateSlot) != nullptr && Sketch.FindBrepLink(CrateSlot)->Geometry.QueryValid()) ? 1 : 0,
                    CrateGeomTok.QueryValid() ? 1 : 0);
        const auto* RevEntry0 = Revisions.Find(CrateGeomTok);
        const uint64_t GeomRev0 = (RevEntry0 != nullptr) ? RevEntry0->GeometryContentRevision : 0ull;
        const double TopZ0 = ExpectedBundle->Scene.ClusterInstances[ExpectedBundle->Objects[CrateObjIdx].ClusterInstanceIndex].LocalHalfExtents.Z;
        const uint64_t EditsBefore = Unified.QueryAdapterWorldEditCount();

        (void)VerifyCheck(Editor.QueryToolDeckDirectiveSupported(ExtrudeDir), "Gate 4: solid/extrude supported on selected Crate");
        Editor.DispatchToolDeckDirective(ExtrudeDir);
        const auto* RevEntry1 = Revisions.Find(CrateGeomTok);
        (void)VerifyCheck(CrateLink->ExtrusionCount == 1u && Unified.QueryAdapterWorldEditCount() > EditsBefore &&
                    RevEntry1 != nullptr && RevEntry1->GeometryContentRevision > GeomRev0,
                    "Gate 4: ToolDeck extrude published live world geometry & bumped GeometryContentRevision same call");

        const double TopZ1 = ExpectedBundle->Scene.ClusterInstances[ExpectedBundle->Objects[CrateObjIdx].ClusterInstanceIndex].LocalHalfExtents.Z;
        (void)VerifyCheck(TopZ1 > TopZ0 + 0.05 && CrateLink->ExtrusionCount == 1u,
                    "Gate 4: Centred Crate Z half-extent grew by +0.06 m (+0.12 m total height) on first extrusion (" +
                    std::to_string(TopZ0) + " -> " + std::to_string(TopZ1) + ")");

        // Switch to UV immediately: the UV session must adopt the post-extrude face count on its very first tick.
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Uv);
        PresentIdleStep(1u);
        (void)VerifyCheck(Uv.InspectUvSession().Asset.Network.Faces.size() ==
                        (CrateGeom->Network.Faces.size() +
                         GeometricRaster::ResolveShowcaseGeometryAsset(
                             *ExpectedBundle, ExpectedBundle->Scene.ClusterInstances[
                                 ExpectedBundle->Objects[GeometricRaster::ResolveShowcaseObjectIndexBySlot(*ExpectedBundle, CylSlot)].ClusterInstanceIndex])->Network.Faces.size()),
                    "Gate 4: UV session adopted exact same-tick extruded Crate + Cylinder face count on first UV tick");
        const auto UvSlices = Uv.QueryBoundSlices();
        bool CrateSliceMatches = false;
        for (const auto& Slice : UvSlices)
        {
            if (Slice.Slot == CrateSlot)
            {
                CrateSliceMatches = (Slice.FaceCount == CrateGeom->Network.Faces.size()) && (Slice.UdimNumber == 1001u);
            }
        }
        (void)VerifyCheck(CrateSliceMatches, "Gate 4: Primary Crate slice owns exact post-extrude face count on UDIM 1001");

        // Sketch-profile Boolean union via ToolDeck (sketch/rectangle -> solid/extrude).
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Sketcher);
        PresentIdleStep(1u);
        Outliner.SelectSingle(CrateSlot);
        const std::size_t FacesBeforeUnion = CrateGeom->Network.Faces.size();
        Editor.DispatchToolDeckDirective(BuildDirective("Sketcher", "sketch", "rectangle"));
        Editor.DispatchToolDeckDirective(ExtrudeDir);
        if (CrateGeom->Network.Faces.size() <= FacesBeforeUnion)
        {
            std::printf("[INFO] Gate 4 union diag: faces %zu -> %zu, shape=%d, extrusions=%u\n",
                        FacesBeforeUnion, CrateGeom->Network.Faces.size(),
                        static_cast<int>(Sketch.QueryActiveSketchShape()),
                        Sketch.FindBrepLink(CrateSlot)->ExtrusionCount);
        }
        (void)VerifyCheck(CrateGeom->Network.Faces.size() > FacesBeforeUnion &&
                    Sketch.QueryActiveSketchShape() == Workspaces::Shared::SketchProfileShape::Rectangle,
                    "Gate 4: Sketch rectangle profile + solid/extrude fused a union prism into live Crate B-rep same tick");
        Editor.DispatchToolDeckDirective(BuildDirective("Sketcher", "sketch", "select"));

        // E keyboard shortcut extrudes top face +0.12 m through the real ImGui shared canvas.
        const uint32_t ExtrusionsBeforeKey = Sketch.FindBrepLink(CrateSlot)->ExtrusionCount;
        {
            Io.FontDefault = nullptr;
            Io.DeltaTime = 1.0f / 60.0f;
            ImGui::NewFrame();
            Editor.PresentPrimaryEditorImGui(1.0 / 60.0);
            ImGui::Render();
            const Rectangle2D CanvasNow = ExpectedViewport->QueryLastCanvasPaneBounds();
            (void)VerifyCheck(CanvasNow.Width > 100.0f && CanvasNow.Height > 100.0f,
                        "Gate 4: Shared Sketcher canvas laid out before keyboard extrude");
            PaneInputReading HoverIn {};
            HoverIn.PrimaryPointer = { CanvasNow.X + CanvasNow.Width * 0.5f, CanvasNow.Y + CanvasNow.Height * 0.5f };
            Io.AddMousePosEvent(HoverIn.PrimaryPointer.X, HoverIn.PrimaryPointer.Y);
            Io.AddKeyEvent(ImGuiKey_E, true);
            ImGui::NewFrame();
            Editor.PresentPrimaryEditorImGui(1.0 / 60.0);
            Editor.SimulateSceneCanvasPointer(CanvasNow, HoverIn);
            ImGui::Render();
            Io.AddKeyEvent(ImGuiKey_E, false);
            ImGui::NewFrame();
            Editor.PresentPrimaryEditorImGui(1.0 / 60.0);
            Editor.SimulateSceneCanvasPointer(CanvasNow, HoverIn);
            ImGui::Render();
        }
        (void)VerifyCheck(Sketch.FindBrepLink(CrateSlot)->ExtrusionCount == ExtrusionsBeforeKey + 1u,
                    "Gate 4: E shortcut on shared canvas extruded selected B-rep top face once");

        // Interactive on-screen amber handle drag via real PresentPrimaryEditorImGui -> SimulateSceneCanvasPointer.
        for (int K = 0; K < 2; ++K)
        {
            Io.FontDefault = nullptr;
            ImGui::NewFrame();
            Editor.RefreshShowcaseViewportRaster();
            Editor.PresentPrimaryEditorImGui(1.0 / 60.0);
            ImGui::Render();
        }
        const Point2D GripPx = Sketch.QueryLastHandleLogical();
        const bool GripProjected = Sketch.QueryOverlayReading().HandleCount == 1u && GripPx.X > 0.0f && GripPx.Y > 0.0f;
        (void)VerifyCheck(GripProjected, "Gate 4: Amber top-face extrude handle projected onto shared logical canvas");
        if (GripProjected)
        {
            const Rectangle2D CanvasNow = ExpectedViewport->QueryLastCanvasPaneBounds();
            const uint32_t ExtrusionsBeforeDrag = Sketch.FindBrepLink(CrateSlot)->ExtrusionCount;
            const std::size_t TrisBeforeDrag = ExpectedBundle->Objects[CrateObjIdx].LocalSmoothTriangles.size();
            auto SendCanvasPointer = [&](Point2D P, bool Pressed, bool Down, bool Released)
            {
                Io.FontDefault = nullptr;
                ImGui::NewFrame();
                PaneInputReading In {};
                In.PrimaryPointer.X = P.X; In.PrimaryPointer.Y = P.Y;
                In.PrimaryPointer.Pressed = Pressed; In.PrimaryPointer.Down = Down; In.PrimaryPointer.Released = Released;
                Editor.SimulateSceneCanvasPointer(CanvasNow, In);
                ImGui::Render();
            };
            SendCanvasPointer(GripPx, true, true, false);
            SendCanvasPointer({ GripPx.X, GripPx.Y - 16.0f }, false, true, false);
            const bool InteractiveExtruded = (Sketch.FindBrepLink(CrateSlot)->ExtrusionCount > ExtrusionsBeforeDrag);
            SendCanvasPointer({ GripPx.X, GripPx.Y - 32.0f }, false, true, false);
            SendCanvasPointer({ GripPx.X, GripPx.Y - 32.0f }, false, false, true);
            (void)VerifyCheck(InteractiveExtruded &&
                        Sketch.FindBrepLink(CrateSlot)->ExtrusionCount >= ExtrusionsBeforeDrag + 2u &&
                        ExpectedBundle->Objects[CrateObjIdx].LocalSmoothTriangles.size() > TrisBeforeDrag,
                        "Gate 4: Dragging amber handle upward applied interactive + release B-rep extrusions & grew triangles");
        }

        // User PBR override inside Sketcher persists across ticks until explicit workspace re-entry.
        ExpectedViewport->AccessDisplaySettings().RenderEngineIndex = 1u; // OpenPBR Direct
        PresentIdleStep(3u);
        (void)VerifyCheck(ExpectedViewport->QueryDisplaySettings().RenderEngineIndex == 1u &&
                    Sketch.QueryObservedRenderEngine() == 1u,
                    "Gate 4: User OpenPBR override in Sketcher respected across ticks (entry policy not re-imposed)");

        // Re-enter Sketcher -> default MatCap Clay restored; capture PNG 03.
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Scene);
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Sketcher);
        Outliner.SelectSingle(CrateSlot);
        PresentIdleStep(2u);
        const Exhibits::SoftwareRasterCanvas Png03 = CaptureEditorCanvas(ImageDir / "03-SketcherSharedMatCap.png");

        // ---- Gate 5: UV round-trip, UDIM layout, Split/Full sheet + Tab, checker & PBR PNG ------------------------
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Uv);
        Outliner.SelectSingle(CrateSlot);
        PresentIdleStep(2u);
        (void)VerifyCheck(ExpectedViewport->QueryDisplaySettings().RenderEngineIndex == 0u &&
                    ExpectedViewport->QueryDisplaySettings().MatcapChannelIndex == 1u,
                    "Gate 5: UV re-entry applies MatCap Ceramic (engine 0, MatCap channel 1)");
        const auto SlicesNow = Uv.QueryBoundSlices();
        (void)VerifyCheck(SlicesNow.size() == 2u && SlicesNow.front().Slot == CrateSlot &&
                    SlicesNow.front().UdimNumber == 1001u && SlicesNow.back().UdimNumber == 1002u,
                    "Gate 5: UV packs primary Crate on UDIM 1001 & Cylinder on UDIM 1002");

        const uint64_t UvRevBeforeSeams = CrateGeom->Network.UVRevision;
        const uint64_t FlushBeforeSeams = Uv.QueryLastFlushRevision();
        (void)VerifyCheck(Uv.MarkSharpSeamsOnActiveLayer(35.0f) &&
                    Uv.QueryLastFlushRevision() > FlushBeforeSeams &&
                    CrateGeom->Network.UVRevision > UvRevBeforeSeams,
                    "Gate 5: Sharp-seam marking flushed seams & bumped live world UVRevision same call");
        uint32_t WorldSeamEdges = 0u;
        for (const auto& Edge : CrateGeom->Network.Edges)
        {
            if (GeometrySpace::QueryEdgeAttributeEnabled(Edge.AttributeMask, GeometrySpace::EdgeAttributeMask::EnableSeamCut))
            {
                ++WorldSeamEdges;
            }
        }
        const auto* RevEntryUv = Revisions.Find(CrateGeomTok);
        (void)VerifyCheck(WorldSeamEdges > 0u && RevEntryUv != nullptr && RevEntryUv->UvRevision > 0ull,
                    "Gate 5: Live Crate network carries seam-cut edge attributes & register UvRevision advanced");

        Uv.AssignSheetPresentation(Workspaces::Shared::UvSheetPresentation::SplitSheet);
        const Exhibits::SoftwareRasterCanvas Png04 = CaptureEditorCanvas(ImageDir / "04-UvSharedMatCap.png");

        // Split / Full / 3D-only viewport region contract.
        Uv.AssignSheetPresentation(Workspaces::Shared::UvSheetPresentation::SplitSheet);
        const Rectangle2D TestCanvas { 0.0f, 200.0f, 1000.0f, 700.0f };
        const Rectangle2D SplitRegion = Uv.QueryViewportRegion(TestCanvas);
        (void)VerifyCheck(SplitRegion.X >= TestCanvas.X + 490.0f && SplitRegion.Width <= 510.0f &&
                    std::fabs(SplitRegion.Y - (TestCanvas.Y + 46.0f)) < 0.01f &&
                    std::fabs(SplitRegion.Height - (TestCanvas.Height - 46.0f)) < 0.01f,
                    "Gate 5: UV Split shrinks shared 3D blit region to right half with top edge aligned to 2D sheet (left = UDIMs)");
        Uv.AssignSheetPresentation(Workspaces::Shared::UvSheetPresentation::FullSheet);
        const Rectangle2D FullRegion = Uv.QueryViewportRegion(TestCanvas);
        Uv.AssignSheetPresentation(Workspaces::Shared::UvSheetPresentation::Hidden3DOnly);
        const Rectangle2D Full3DRegion = Uv.QueryViewportRegion(TestCanvas);
        (void)VerifyCheck(FullRegion.Width == 0.0f && FullRegion.Height == 0.0f &&
                    Full3DRegion.X == TestCanvas.X && Full3DRegion.Width == TestCanvas.Width && Full3DRegion.Height == TestCanvas.Height,
                    "Gate 5: UV Sheet (Full) yields zero 3D blit region; 3D Viewport restores full shared canvas");
        Uv.ToggleSheetPresentation();
        const bool TabOpened = (Uv.QuerySheetPresentation() == Workspaces::Shared::UvSheetPresentation::SplitSheet);
        Uv.ToggleSheetPresentation();
        (void)VerifyCheck(TabOpened && Uv.QuerySheetPresentation() == Workspaces::Shared::UvSheetPresentation::Hidden3DOnly,
                    "Gate 5: Sheet presentation toggles 3D <-> UV Split on shared canvas");

        // Checker toggle through real ToolDeck directive both ways.
        const bool Checker0 = Uv.InspectUvSession().WorkspaceConfig.InspectUVPreferences().CheckerOverlayEnabled;
        Editor.DispatchToolDeckDirective(BuildDirective("UV", "texel", "checker", !Checker0));
        const bool Checker1 = Uv.InspectUvSession().WorkspaceConfig.InspectUVPreferences().CheckerOverlayEnabled;
        Editor.DispatchToolDeckDirective(BuildDirective("UV", "texel", "checker", Checker0));
        const bool Checker2 = Uv.InspectUvSession().WorkspaceConfig.InspectUVPreferences().CheckerOverlayEnabled;
        (void)VerifyCheck(Checker1 == !Checker0 && Checker2 == Checker0,
                    "Gate 5: UV texel/checker toggle flips real CheckerOverlayEnabled both ways & is idempotent");

        // Planar unwrap + island pack via ToolDeck flush back into live world UVs without changing topology counts.
        const std::size_t FacesBeforeUvOp = CrateGeom->Network.Faces.size();
        const std::size_t EdgesBeforeUvOp = CrateGeom->Network.Edges.size();
        const uint64_t UvRevBeforePack = CrateGeom->Network.UVRevision;
        Editor.DispatchToolDeckDirective(BuildDirective("UV", "unwrap", "planar"));
        Editor.DispatchToolDeckDirective(BuildDirective("UV", "layout", "pack"));
        PresentIdleStep(1u);
        (void)VerifyCheck(CrateGeom->Network.UVRevision > UvRevBeforePack &&
                    CrateGeom->Network.Faces.size() == FacesBeforeUvOp &&
                    CrateGeom->Network.Edges.size() == EdgesBeforeUvOp,
                    "Gate 5: UV unwrap/planar + layout/pack republished live UVs while preserving exact face & edge counts");

        // User PBR toggle inside UV persists across ticks; capture PNG 05 in Split view for direct comparison with 04.
        Uv.AssignSheetPresentation(Workspaces::Shared::UvSheetPresentation::SplitSheet);
        ExpectedViewport->AccessDisplaySettings().RenderEngineIndex = 1u; // OpenPBR Direct
        PresentIdleStep(3u);
        (void)VerifyCheck(ExpectedViewport->QueryDisplaySettings().RenderEngineIndex == 1u && Uv.QueryObservedRenderEngine() == 1u,
                    "Gate 5: User OpenPBR Direct toggle inside UV persists across authoring ticks");
        const Exhibits::SoftwareRasterCanvas Png05 = CaptureEditorCanvas(ImageDir / "05-UvSharedPbrToggle.png");

        const double Delta03vs04 = ComputeMeanAbsPixelDelta(Png03, Png04);
        const double Delta04vs05 = ComputeMeanAbsPixelDelta(Png04, Png05);
        std::printf("[INFO] Mean abs pixel delta: 03-vs-04 = %.4f / 255, 04-vs-05 = %.4f / 255\n", Delta03vs04, Delta04vs05);
        (void)VerifyCheck(Delta03vs04 > 5.0,
                    "Gate 5: PNG 03 (Sketcher Clay B-rep) vs PNG 04 (UV Ceramic Split) differ substantially (" +
                    std::to_string(Delta03vs04) + "/255)");
        (void)VerifyCheck(Delta04vs05 > 0.25,
                    "Gate 5: PNG 04 (MatCap Ceramic) vs PNG 05 (OpenPBR Direct) show real shading delta (" +
                    std::to_string(Delta04vs05) + "/255)");

        // ---- Gate 6: Revision retirement timeline, surface-texture independence & bundle rebind -----------------
        const auto* RevBeforeTex = Revisions.Find(CrateGeomTok);
        const uint64_t GeomRevBeforeTex = RevBeforeTex->GeometryContentRevision;
        const uint64_t UvRevBeforeTex   = RevBeforeTex->UvRevision;
        const uint64_t TexRevBeforeTex  = RevBeforeTex->SurfaceTextureRevision;
        (void)Revisions.AcknowledgeSurfelSync(CrateGeomTok, GeomRevBeforeTex, TexRevBeforeTex);
        const bool TexPublished = Revisions.PublishSurfaceTextureEdit(CrateGeomTok);
        const auto* RevAfterTex = Revisions.Find(CrateGeomTok);
        (void)VerifyCheck(TexPublished && RevAfterTex != nullptr &&
                    RevAfterTex->SurfaceTextureRevision > TexRevBeforeTex &&
                    RevAfterTex->GeometryContentRevision == GeomRevBeforeTex &&
                    RevAfterTex->UvRevision == UvRevBeforeTex && RevAfterTex->PendingSurfelRadiance &&
                    !RevAfterTex->PendingSurfelReseed,
                    "Gate 6: Surface-texture edit bumps ONLY SurfaceTextureRevision & requests radiance refresh (no surfel reseed)");

        (void)Revisions.AdvanceTimeline(1ull); // Drain earlier SafeTick=1 adapter retirements before probing tick 100.
        std::size_t RetiredBytesReleased = 0u;
        const bool GeomEditedForRetire = Revisions.PublishGeometryEdit(
            CrateGeomTok, 4096u, GeomRevBeforeTex + 77ull, 100ull,
            [&]() { RetiredBytesReleased += 4096u; });
        const uint32_t ReleasedEarly = Revisions.AdvanceTimeline(99ull);
        const bool     HeldBeforeSafeTick = (ReleasedEarly == 0u && RetiredBytesReleased == 0u);
        const uint32_t ReleasedOnTime = Revisions.AdvanceTimeline(100ull);
        (void)VerifyCheck(GeomEditedForRetire && HeldBeforeSafeTick &&
                    ReleasedOnTime == 1u && RetiredBytesReleased == 4096u && Revisions.QueryPendingRetireCount() == 0u,
                    "Gate 6: Retired geometry payload held strictly until AdvanceTimeline reaches SafeTimelineTick");

        // World session re-population (Blank / Apocalyptic path) must rebind UnifiedViewportHost to the new bundle.
        Editor.PopulateBlankPlaneSkySession(1600u, 980u);
        PresentIdleStep(2u);
        auto* ReboundBundle = Editor.AccessShowcaseScene();
        const OutlinerSlotToken NewBox = GeometricRaster::ConstructShowcaseModelInOutliner(
            Outliner, *ReboundBundle, "Rebound Box", { 200u, 200u, 200u, 255u }, { 0.0f, 2.0f, 0.0f });
        PresentIdleStep(2u);
        LayerAd.SynchronizeFromRegister();
        const World::WorkspaceLayerToken ReboundLayer = Layers.ConstructLayer("Rebound CAD", CadMask);
        const World::InstanceToken ReboundInst = LayerAd.QueryInstanceForSlot(NewBox);
        const std::array<World::InstanceToken, 1u> ReboundArr {{ ReboundInst }};
        Layers.AssignInstancesToLayer(ReboundArr, ReboundLayer);
        Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Sketcher, ReboundLayer);
        LayerAd.SynchronizeFromRegister();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Scene);
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Sketcher);
        Outliner.SelectSingle(NewBox);
        PresentIdleStep(2u);
        (void)VerifyCheck(ReboundBundle != nullptr &&
                    Sketch.QueryBoundBrepCount() == 1u && Sketch.FindBrepLink(NewBox) != nullptr &&
                    Sketch.FindBrepLink(CrateSlot) == nullptr,
                    "Gate 6: World session re-population rebound adapters to fresh bundle with zero stale B-rep links");

        Editor.DispatchToolDeckDirective(ExtrudeDir);
        (void)VerifyCheck(Sketch.FindBrepLink(NewBox) != nullptr && Sketch.FindBrepLink(NewBox)->ExtrusionCount == 1u,
                    "Gate 6: Sketcher extrude mutates the freshly rebound world bundle after scene reset");

        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Scene);
        PresentIdleStep(2u);
        Editor.Finalize();
    }

    const int64_t HeapBlocksAfterFinalize = gLiveHeapBlocks.load(std::memory_order_relaxed);
    const int64_t HeapBytesAfterFinalize  = gLiveHeapBytes.load(std::memory_order_relaxed);
    std::printf("[INFO] Post-Editor::Finalize live heap (Vulkan ICD still loaded): %+lld B (%+lld blocks vs pre-editor)\n",
                static_cast<long long>(HeapBytesAfterFinalize - HeapBytesBeforeEditor),
                static_cast<long long>(HeapBlocksAfterFinalize - HeapBlocksBeforeEditor));

    Vulkan.TeardownInterchange();
    TypographyRepository::AssignCurrent(nullptr);
    ImGui::DestroyContext(GuiSession);

    const int64_t HeapBlocksAfterEditor = gLiveHeapBlocks.load(std::memory_order_relaxed);
    const int64_t HeapBytesAfterEditor  = gLiveHeapBytes.load(std::memory_order_relaxed);
    std::printf("[INFO] Post-teardown live heap: %+lld B (%+lld blocks vs pre-editor baseline)\n",
                static_cast<long long>(HeapBytesAfterEditor - HeapBytesBeforeEditor),
                static_cast<long long>(HeapBlocksAfterEditor - HeapBlocksBeforeEditor));
    const int64_t PeakBytes = gPeakHeapBytes.load(std::memory_order_relaxed);
    const int64_t ResidualBytes = HeapBytesAfterEditor - HeapBytesBeforeEditor;
    std::printf("[INFO] Peak live heap = %.2f MiB; residual after Finalize+teardown = %.2f MiB (SwiftShader ICD/JIT arenas stay until process exit)\n",
                double(PeakBytes) / (1024.0 * 1024.0), double(ResidualBytes) / (1024.0 * 1024.0));
    (void)VerifyCheck(PeakBytes > ResidualBytes * 2 && ResidualBytes <= 64ll * 1024ll * 1024ll,
                    "Gate 6: EditorLifecycle::Finalize released >50% of peak working set (residual <=64 MiB SwiftShader ICD/JIT arenas)");

    std::printf("[UnifiedViewportSwitchValidation] Passed=%d Failed=%d\n", gPassed, gFailed);
    if (gFailed == 0)
    {
        std::printf("[UnifiedViewportSwitchValidation] ALL CHECKS PASSED\n");
        return 0;
    }
    std::printf("[UnifiedViewportSwitchValidation] FAILED: %d checks\n", gFailed);
    return 1;
}
