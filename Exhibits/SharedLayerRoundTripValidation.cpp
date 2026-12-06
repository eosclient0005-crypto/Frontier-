/*============================================================================================================================================
                                                 SHAREDLAYERROUNDTRIPVALIDATION.CPP
============================================================================================================================================*/
// 🚗 Phase 0 U4 headless acceptance validation: ONE real decoded ControlVehicle split into `ControlVehicle Body` +
//    `WheelFL/FR/RL/RR` on `Car Exterior + Wheels`, plus `Car Interior` & `Environment` layers, driven through ONE
//    EditorLifecycle / UnifiedWorkspaceViewportHost with zero file export/import between workspaces:
//      Gate 1: Decode real FCT1 ControlVehicle -> 5 welded scene entities; layer assignment & active-layer filtering.
//      Gate 2: CAD (Sketcher): construct B-rep Rear Spoiler in active layer + top-face extrude; Interior/Env hidden.
//      Gate 3: UV: sharp seams (35 deg) + planar unwrap + UDIM pack across Body + 4 Wheels + Spoiler (UDIM 1001..1006).
//      Gate 4: Paint: red racing stripe on Body + gold wheel dabs on WheelFL; per-entity SrgbColor + LinearOrm slices;
//              multiplicative white-substrate normalization; SurfaceTextureRevision only (no surfel reseed). PNG 06.
//      Gate 5: Material: clearcoat 0.85 / gloss 0.06 + roughness edit on Body while preserving painted albedo/ORM
//              channel ordinals; full-20-float MatSig re-upload; specimen tools honestly gated on live entities. PNG 07.
//      Gate 6: Bake: B-rep high cylinder -> live low spoiler foil on shared SwiftShader Vulkan GTX BVH4 baker;
//              TangentNormal + LinearOrm (R=AO, G/B preserved) published onto live low entity; Body slices intact. PNG 08.
//      Gate 7: Multi-entity Fracture on 2-block Wall Assembly -> shared world-frame Voronoi CSG partition -> commit
//              into nested `Fractured` child layer with inherited materials & volume conservation.
//      Gate 8: Component Editor on WheelFL: add Hinge suspension + collider, compile class, sparse placement override.
//      Gate 9: Scene re-entry restores unfiltered Surfel GI world (Interior + Environment visible again), zero camera
//              drift, zero file exports, teardown live-heap ledger & pixel deltas across 06 / 07 / 08.

#include "Engine/Codecs/ControlVehicleSurfaceDecoder.h"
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
#include "Engine/Workspaces/Shared/BakeCanvasAdapter.h"
#include "Engine/Workspaces/Shared/ComponentCanvasAdapter.h"
#include "Engine/Workspaces/Shared/FractureCanvasAdapter.h"
#include "Engine/Workspaces/Shared/MaterialCanvasAdapter.h"
#include "Engine/Workspaces/Shared/PaintCanvasAdapter.h"
#include "Engine/Workspaces/Shared/SharedLayerSurfaceOps.h"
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
#include <fstream>
#include <malloc.h>
#include <new>
#include <string>
#include <string_view>
#include <unordered_map>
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
void operator delete(void* Ptr, std::size_t) noexcept { TrackDeallocation(Ptr); }
void operator delete[](void* Ptr, std::size_t) noexcept { TrackDeallocation(Ptr); }
void operator delete(void* Ptr, const std::nothrow_t&) noexcept { TrackDeallocation(Ptr); }
void operator delete[](void* Ptr, const std::nothrow_t&) noexcept { TrackDeallocation(Ptr); }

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
using Frontier::Workspaces::Shared::AssignShowcaseObjectMaterialFast;
using Frontier::Workspaces::Shared::ConstructShowcaseNetworkInOutliner;
using Frontier::Workspaces::Shared::QueryShowcaseObjectMaterial;
using Frontier::Workspaces::PaintStrokeDabSpec;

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

[[nodiscard]] Mathematics::UVAxes BoxProjectUv(Mathematics::Axis3D P, Mathematics::Axis3D N) noexcept
{
    const float Ax = std::fabs(N.X), Ay = std::fabs(N.Y), Az = std::fabs(N.Z);
    if (Az >= Ax && Az >= Ay) return { P.X * 0.22f + 0.5f, P.Y * 0.22f + 0.5f };
    if (Ax >= Ay)            return { P.Y * 0.35f + 0.5f, P.Z * 0.35f + 0.5f };
    return                     { P.X * 0.35f + 0.5f, P.Z * 0.35f + 0.5f };
}

// Builds a welded PolygonNetwork for one vehicle subassembly in local space (pivot = subassembly centroid).
[[nodiscard]] GeometrySpace::PolygonNetwork BuildSubassemblyNetwork(
    std::span<const Codecs::DecodedVehicleTriangle> Tris,
    Mathematics::Axis3D                             PivotWorld,
    std::string_view                                Title)
{
    GeometrySpace::PolygonNetwork Net {};
    Net.NetworkTitle = std::string(Title);
    Net.ReserveStorage(
        static_cast<uint32_t>(Tris.size() * 3u / 2u),
        static_cast<uint32_t>(Tris.size() * 3u),
        static_cast<uint32_t>(Tris.size()));

    auto QuantKey = [](Mathematics::Axis3D P) -> uint64_t
    {
        const int32_t Qx = static_cast<int32_t>(std::lround(P.X * 10000.0f));
        const int32_t Qy = static_cast<int32_t>(std::lround(P.Y * 10000.0f));
        const int32_t Qz = static_cast<int32_t>(std::lround(P.Z * 10000.0f));
        return (static_cast<uint64_t>(static_cast<uint32_t>(Qx)) * 73856093ull) ^
               (static_cast<uint64_t>(static_cast<uint32_t>(Qy)) * 19349663ull) ^
               (static_cast<uint64_t>(static_cast<uint32_t>(Qz)) * 83492791ull);
    };
    std::unordered_map<uint64_t, std::vector<uint32_t>> WeldBuckets {};
    WeldBuckets.reserve(Tris.size() * 2u);

    auto AppendWelded = [&](Mathematics::Axis3D WorldP, Mathematics::Axis3D Nrm) -> uint32_t
    {
        const Mathematics::Axis3D Local = WorldP - PivotWorld;
        const uint64_t Key = QuantKey(WorldP);
        auto& Bucket = WeldBuckets[Key];
        for (const uint32_t Idx : Bucket)
        {
            if (Mathematics::EvaluateLengthSquared(Net.Vertices[Idx].Axes - Local) < 1.0e-10f)
            {
                return Idx;
            }
        }
        const uint32_t Idx = Net.AppendVertex(Local);
        Net.Vertices[Idx].Normal = Nrm;
        Bucket.push_back(Idx);
        return Idx;
    };

    for (const auto& T : Tris)
    {
        const uint32_t V0 = AppendWelded(T.CornerA, T.NormalA);
        const uint32_t V1 = AppendWelded(T.CornerB, T.NormalB);
        const uint32_t V2 = AppendWelded(T.CornerC, T.NormalC);
        if (V0 == V1 || V1 == V2 || V0 == V2) continue;
        const Mathematics::Axis3D FaceN = Mathematics::NormalizeAxis(T.NormalA + T.NormalB + T.NormalC, { 0.0f, 0.0f, 1.0f });
        const std::array<uint32_t, 3u> Loop {{ V0, V1, V2 }};
        const std::array<Mathematics::UVAxes, 3u> Uvs {{
            BoxProjectUv(T.CornerA - PivotWorld, FaceN),
            BoxProjectUv(T.CornerB - PivotWorld, FaceN),
            BoxProjectUv(T.CornerC - PivotWorld, FaceN),
        }};
        GeometrySpace::FaceShadingAssignment Shading {};
        Shading.Roughness = (T.SurfaceSlot == Codecs::VehicleSurfaceSlot::TyreRubber) ? 0.78f : 0.28f;
        Shading.Metallic  = (T.SurfaceSlot == Codecs::VehicleSurfaceSlot::BodyCoat) ? 0.72f : 0.10f;
        (void)Net.AppendFace(Loop, Uvs, Shading);
    }
    Net.LinkOppositeEdges(true);
    Net.RecomputeNormals();
    return Net;
}

} // namespace

int main()
{
    std::printf("=== SharedLayerRoundTripValidation (Phase 0 U4) ===\n");

    ImGuiContext* GuiSession = ImGui::CreateContext();
    ImGuiIO& Io = ImGui::GetIO();
    Io.ConfigFlags |= ImGuiConfigFlags_DockingEnable;
    Io.DisplaySize = ImVec2(1600.0f, 980.0f);
    Io.DeltaTime   = 1.0f / 60.0f;

    const std::filesystem::path RepoRoot = Exhibits::ResolveRepositoryRootPath();
    const std::filesystem::path ImageDir = RepoRoot / "Exhibits" / "Images" / "UnifiedViewport";
    const std::filesystem::path ExportDir = RepoRoot / "EngineExports";
    std::filesystem::create_directories(ImageDir);
    std::uintmax_t ExportFilesBefore = 0u;
    if (std::filesystem::exists(ExportDir))
    {
        ExportFilesBefore = std::distance(std::filesystem::recursive_directory_iterator(ExportDir),
                                          std::filesystem::recursive_directory_iterator{});
    }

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

    // Decode real 25,068-triangle ControlVehicle BEFORE starting heap ledger baseline (fixture input).
    Codecs::AssembledControlVehicle Vehicle {};
    std::string DecodeDiag {};
    const bool Decoded = Codecs::ControlVehicleSurfaceDecoder::DecodeAssembledVehicle(
        RepoRoot, Codecs::VehicleCoordinateConvention::FrontierWorldZUp, Vehicle, DecodeDiag);
    if (!VerifyCheck(Decoded && Vehicle.Triangles.size() > 10000u,
                     "Gate 1: Decoded real FCT1 ControlVehicle (" + std::to_string(Vehicle.Triangles.size()) + " tris)"))
    {
        TypographyRepository::AssignCurrent(nullptr);
        ImGui::DestroyContext(GuiSession);
        return 1;
    }

    GeometricRaster::VulkanInterchange Vulkan {};
    std::string VkDiag {};
    (void)VerifyCheck(Vulkan.InitializeInterchange(RepoRoot, &VkDiag), "Gate 1: VulkanInterchange ready (" + VkDiag + ")");
    const std::filesystem::path ShaderDir = std::filesystem::path(FRONTIER_COMPILED_SHADER_DIR);

    const int64_t HeapBytesBeforeEditor = gLiveHeapBytes.load(std::memory_order_relaxed);

    {
        EditorLifecycle Editor {};
        EditorStartupConfiguration WorldCfg {};
        WorldCfg.FontRepositoryRoot         = RepoRoot / "EngineContent" / "FontsArchives";
        WorldCfg.PopulateShowcaseScene      = false;
        WorldCfg.PopulateBlankPlaneSkyScene = true;
        WorldCfg.VulkanDevice               = &Vulkan;
        WorldCfg.CompiledShaderDirectory    = ShaderDir;
        if (!VerifyCheck(Editor.Initialize(WorldCfg), "Gate 1: EditorLifecycle::Initialize with GPU Vulkan device"))
        {
            Vulkan.TeardownInterchange();
            TypographyRepository::AssignCurrent(nullptr);
            ImGui::DestroyContext(GuiSession);
            return 1;
        }
        Io.Fonts->GetTexDataAsRGBA32(&FontPixels, &Fw, &Fh);
        Io.FontDefault = nullptr;

        WorkspaceSessionPanes* Panes = Editor.AccessWorkspaces().AccessActivePanes();
        OutlinerPanel&   Outliner  = Panes->Outliner;
        ViewportPanel&   Viewport  = Panes->Viewport;
        auto&            Layers    = Editor.AccessLayerRegister();
        auto&            LayerAd   = Editor.AccessLayerAdapter();
        auto&            Revisions = Editor.AccessRevisionRegister();
        auto&            Unified   = Editor.AccessUnifiedViewportHost();
        auto*            Bundle    = Editor.AccessShowcaseScene();

        auto PresentIdleStep = [&](uint32_t Steps = 1u)
        {
            for (uint32_t S = 0u; S < Steps; ++S)
            {
                Io.FontDefault = nullptr;
                Io.DeltaTime   = 1.0f / 60.0f;
                ImGui::NewFrame();
                (void)Editor.ExecuteAuthoringTick(1.0 / 60.0);
                Editor.PresentPrimaryEditorImGui(1.0 / 60.0);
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
            (void)VerifyCheck(Canvas.WritePngFile(OutPath), "PNG written: " + OutPath.filename().string());
            return Canvas;
        };

        // ---- Gate 1: Split decoded ControlVehicle into Body + 4 Wheels on `Car Exterior + Wheels` --------------
        using Part = Codecs::VehicleSubassemblyPart;
        std::array<std::vector<Codecs::DecodedVehicleTriangle>, 5u> Groups {};
        for (const auto& T : Vehicle.Triangles)
        {
            uint32_t G = 0u;
            switch (T.Part)
            {
                case Part::RimFrontLeft:  case Part::TyreFrontLeft:  G = 1u; break;
                case Part::RimFrontRight: case Part::TyreFrontRight: G = 2u; break;
                case Part::RimRearLeft:   case Part::TyreRearLeft:   G = 3u; break;
                case Part::RimRearRight:  case Part::TyreRearRight:  G = 4u; break;
                default: G = 0u; break;
            }
            Groups[G].push_back(T);
        }
        static constexpr std::array<const char*, 5u> GroupTitles {{
            "ControlVehicle Body", "WheelFL", "WheelFR", "WheelRL", "WheelRR" }};

        MaterialSpace::SurfaceMaterial BodyMat {};
        BodyMat.MaterialName       = "Car Body Base Coat";
        BodyMat.Diffuse.BaseColor  = { 0.36f, 0.46f, 0.62f };
        BodyMat.Diffuse.BaseWeight = 1.0f;
        BodyMat.Specular.Roughness = 0.30f;
        BodyMat.Specular.Metalness = 0.72f;
        BodyMat.Clearcoat.CoatWeight   = 0.0f;
        BodyMat.Clearcoat.CoatRoughness= 0.12f;
        const uint16_t BodyMatSlot  = Bundle->Scene.MaterialRegister.RegisterMaterial(BodyMat);

        MaterialSpace::SurfaceMaterial WheelMat {};
        WheelMat.MaterialName       = "Forged Wheel + Tyre";
        WheelMat.Diffuse.BaseColor  = { 0.18f, 0.19f, 0.21f };
        WheelMat.Diffuse.BaseWeight = 1.0f;
        WheelMat.Specular.Roughness = 0.48f;
        WheelMat.Specular.Metalness = 0.35f;
        const uint16_t WheelMatSlot = Bundle->Scene.MaterialRegister.RegisterMaterial(WheelMat);

        std::array<OutlinerSlotToken, 5u> CarSlots {};
        Mathematics::Axis3D RearDeckWorld {};
        float BodyTopZ = 0.0f;
        for (uint32_t G = 0u; G < 5u; ++G)
        {
            Mathematics::Axis3D MinP {  1.0e30f,  1.0e30f,  1.0e30f };
            Mathematics::Axis3D MaxP { -1.0e30f, -1.0e30f, -1.0e30f };
            for (const auto& T : Groups[G])
            {
                for (const auto& P : { T.CornerA, T.CornerB, T.CornerC })
                {
                    MinP.X = std::min(MinP.X, P.X); MaxP.X = std::max(MaxP.X, P.X);
                    MinP.Y = std::min(MinP.Y, P.Y); MaxP.Y = std::max(MaxP.Y, P.Y);
                    MinP.Z = std::min(MinP.Z, P.Z); MaxP.Z = std::max(MaxP.Z, P.Z);
                }
            }
            const Mathematics::Axis3D Pivot = (MinP + MaxP) * 0.5f;
            auto Net = BuildSubassemblyNetwork(Groups[G], Pivot, GroupTitles[G]);
            CarSlots[G] = ConstructShowcaseNetworkInOutliner(
                Outliner, *Bundle, GroupTitles[G], std::move(Net), Pivot, {},
                (G == 0u) ? ColorRgba{ 120u, 150u, 198u, 255u } : ColorRgba{ 90u, 94u, 102u, 255u },
                (G == 0u) ? BodyMatSlot : WheelMatSlot);
            if (G == 0u)
            {
                BodyTopZ = MaxP.Z;
                const float RearX = MinP.X + (MaxP.X - MinP.X) * 0.14f;
                float DeckZ = MinP.Z;
                for (const auto& T : Groups[0u])
                {
                    const float Cx = (T.CornerA.X + T.CornerB.X + T.CornerC.X) / 3.0f;
                    if (std::fabs(Cx - RearX) < 0.18f)
                    {
                        DeckZ = std::max({ DeckZ, T.CornerA.Z, T.CornerB.Z, T.CornerC.Z });
                    }
                }
                RearDeckWorld = { RearX, 0.0f, DeckZ - 0.03f };
            }
        }
        bool AllCarEntitiesValid = true;
        for (const auto& S : CarSlots) AllCarEntitiesValid &= S.Valid();
        (void)VerifyCheck(AllCarEntitiesValid, "Gate 1: Spawned ControlVehicle Body + WheelFL/FR/RL/RR as 5 welded live entities");

        // Interior seat + 2-block Wall Assembly for multi-entity Fracture
        const OutlinerSlotToken SeatSlot = GeometricRaster::ConstructShowcaseModelInOutliner(
            Outliner, *Bundle, "Cockpit Seat", { 80u, 70u, 66u, 255u }, { 0.15f, 0.35f, 0.62f });
        const OutlinerSlotToken BrickA = GeometricRaster::ConstructShowcaseModelInOutliner(
            Outliner, *Bundle, "Barrier Block A", { 190u, 170u, 150u, 255u }, { -3.2f, 1.2f, 0.35f });
        const OutlinerSlotToken BrickB = GeometricRaster::ConstructShowcaseModelInOutliner(
            Outliner, *Bundle, "Barrier Block B", { 190u, 170u, 150u, 255u }, { -2.2f, 1.2f, 0.35f });
        PresentIdleStep(2u);
        LayerAd.SynchronizeFromRegister();

        const uint32_t AllAuthorMask =
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Scene) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Sketcher) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Uv) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Paint) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Material) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Bake) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Fracture) |
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Component);
        const auto CarLayer = Layers.ConstructLayer("Car Exterior + Wheels", AllAuthorMask, {}, { 96u, 156u, 236u, 255u });
        const auto InteriorLayer = Layers.ConstructLayer(
            "Car Interior",
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Scene) | World::ToWorkspaceMask(World::WorkspaceAccessBit::Paint),
            {}, { 186u, 132u, 96u, 255u });
        const auto WallLayer = Layers.ConstructLayer(
            "Wall Assembly",
            World::ToWorkspaceMask(World::WorkspaceAccessBit::Scene) | World::ToWorkspaceMask(World::WorkspaceAccessBit::Fracture),
            {}, { 210u, 168u, 120u, 255u });

        std::vector<World::InstanceToken> CarInsts {};
        for (const auto& S : CarSlots) CarInsts.push_back(LayerAd.QueryInstanceForSlot(S));
        (void)Layers.AssignInstancesToLayer(CarInsts, CarLayer);
        const World::InstanceToken SeatArr[1] = { LayerAd.QueryInstanceForSlot(SeatSlot) };
        (void)Layers.AssignInstancesToLayer(SeatArr, InteriorLayer);
        const World::InstanceToken WallArr[2] = { LayerAd.QueryInstanceForSlot(BrickA), LayerAd.QueryInstanceForSlot(BrickB) };
        (void)Layers.AssignInstancesToLayer(WallArr, WallLayer);
        LayerAd.SynchronizeFromRegister();

        // 3/4 automotive hero camera on the car
        Bundle->EditorCamera.ViewportWidthPx = 1200u;
        Bundle->EditorCamera.ViewportHeightPx= 800u;
        Editor.AssignShowcaseCameraPose({ 6.10f, -5.25f, 2.45f }, { 0.00f, 0.00f, 0.58f });
        const auto SceneCamera0 = Bundle->EditorCamera;
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Scene);
        PresentIdleStep(3u);
        (void)VerifyCheck(Layers.QueryLayerInstances(CarLayer, false).size() == 5u &&
                          Layers.QueryLayerInstances(InteriorLayer, false).size() == 1u,
                          "Gate 1: Car Exterior + Wheels owns 5 entities; Car Interior owns 1 seat");

        // ---- Gate 2: CAD adds B-rep Rear Spoiler on Car Exterior + Wheels --------------------------------------
        auto& Sketch = Unified.AccessSketchAdapter();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Sketcher);
        Outliner.SelectSingle(CarSlots[0]);
        PresentIdleStep(2u);
        const auto VisibleInSketch = Layers.QueryWorkspaceVisibleInstances(World::WorkspaceAccessBit::Sketcher);
        const auto SeatInst = LayerAd.QueryInstanceForSlot(SeatSlot);
        const bool SeatHiddenInSketch = std::find(VisibleInSketch.begin(), VisibleInSketch.end(), SeatInst) == VisibleInSketch.end();
        (void)VerifyCheck(VisibleInSketch.size() == 5u && SeatHiddenInSketch &&
                          Viewport.QueryDisplaySettings().RenderEngineIndex == 0u,
                          "Gate 2: Sketcher shows ONLY Car Exterior + Wheels (5 entities) in MatCap Clay; Car Interior & Environment hidden");

        const OutlinerSlotToken SpoilerSlot = Sketch.ConstructBrepPrismInActiveLayer(
            "Rear Spoiler", RearDeckWorld, { 0.09f, 0.62f }, 0.05, { 120u, 150u, 198u, 255u });
        LayerAd.SynchronizeFromRegister();
        PresentIdleStep(1u);
        const World::GeometryInstanceToken SpoilerGeomTok0 = Revisions.FindByInstance(LayerAd.QueryInstanceForSlot(SpoilerSlot));
        const auto* SpoilerRev0 = Revisions.Find(SpoilerGeomTok0);
        const uint64_t RevBeforeSpoilerExtrude = (SpoilerRev0 != nullptr) ? SpoilerRev0->GeometryContentRevision : 0ull;
        Outliner.SelectSingle(SpoilerSlot);
        PresentIdleStep(1u);
        (void)Sketch.SelectCadTopFaceOfSlot(SpoilerSlot);
        Editor.DispatchToolDeckDirective(BuildDirective("Sketcher", "solid", "extrude"));
        Sketch.AccessCadState().Bevel.Size            = 0.12;
        Sketch.AccessCadState().Bevel.PinnedCondition = true;
        Sketch.AccessCadState().Bevel.StagedSize      = -1.0;
        PresentIdleStep(2u);
        {
            Input::InputSignalPacket KeyDown {};
            KeyDown.TimestampNanoseconds = 1000000ull;
            KeyDown.Category             = Input::InputSignalCategory::KeyboardKey;
            KeyDown.ControlCode          = static_cast<uint32_t>(Input::InputLogicalKey::Enter);
            KeyDown.LogicalKey           = Input::InputLogicalKey::Enter;
            KeyDown.Transition           = Input::ButtonTransitionCategory::Pressed;
            (void)Editor.AccessInput().IntakeHardwareSignal(KeyDown);
            PresentIdleStep(1u);
            KeyDown.TimestampNanoseconds = 1001000ull;
            KeyDown.Transition           = Input::ButtonTransitionCategory::Released;
            (void)Editor.AccessInput().IntakeHardwareSignal(KeyDown);
            PresentIdleStep(1u);
        }
        PresentIdleStep(2u);
        const World::GeometryInstanceToken SpoilerGeomTok = Revisions.FindByInstance(LayerAd.QueryInstanceForSlot(SpoilerSlot));
        const auto* SpoilerRev = Revisions.Find(SpoilerGeomTok);
        const auto* SpoilerLinkDiag = Sketch.FindBrepLink(SpoilerSlot);
        std::printf("[INFO] Gate 2 spoiler: valid=%d link=%p extrusions=%u rev=%llu->%llu camDrift=%.3e\n",
                    SpoilerSlot.Valid() ? 1 : 0, static_cast<const void*>(SpoilerLinkDiag),
                    SpoilerLinkDiag ? SpoilerLinkDiag->ExtrusionCount : 0u,
                    static_cast<unsigned long long>(RevBeforeSpoilerExtrude),
                    static_cast<unsigned long long>(SpoilerRev ? SpoilerRev->GeometryContentRevision : 0ull),
                    EvaluateCameraDrift(Bundle->EditorCamera, SceneCamera0));
        (void)VerifyCheck(SpoilerSlot.Valid() && Sketch.FindBrepLink(SpoilerSlot) != nullptr &&
                          Sketch.FindBrepLink(SpoilerSlot)->ExtrusionCount >= 2u &&
                          SpoilerRev != nullptr && SpoilerRev->GeometryContentRevision > RevBeforeSpoilerExtrude &&
                          EvaluateCameraDrift(Bundle->EditorCamera, SceneCamera0) < 1.0e-6,
                          "Gate 2: CAD constructed live Rear Spoiler B-rep + extruded top face (+0.12 m) on active layer; camera drift 0");
        // Assign spoiler the body coat material so Paint/Material edits match the body
        const std::size_t BodyIdxNow    = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Bundle, CarSlots[0]);
        const std::size_t SpoilerObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Bundle, SpoilerSlot);
        (void)AssignShowcaseObjectMaterialFast(*Bundle, &Outliner, SpoilerObjIdx, QueryShowcaseObjectMaterial(*Bundle, BodyIdxNow));

        // ---- Gate 3: UV sharp seams + auto unwrap + UDIM 1001..1006 across active car layer ---------------------
        auto& Uv = Unified.AccessUvAdapter();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Uv);
        Outliner.SelectSingle(CarSlots[0]);
        PresentIdleStep(2u);
        (void)VerifyCheck(Uv.QueryBoundSlices().size() == 6u && Uv.QueryBoundSlices().front().Slot == CarSlots[0] &&
                          Uv.QueryBoundSlices().front().UdimNumber == 1001u,
                          "Gate 3: UV bound all 6 Car Exterior + Wheels entities with primary Body on UDIM 1001");
        const std::size_t BodyObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Bundle, CarSlots[0]);
        const auto* BodyGeom = GeometricRaster::ResolveShowcaseGeometryAsset(
            *Bundle, Bundle->Scene.ClusterInstances[Bundle->Objects[BodyObjIdx].ClusterInstanceIndex]);
        const std::size_t BodyFacesBeforeUv = BodyGeom->Network.Faces.size();
        const uint64_t BodyUvRev0 = BodyGeom->Network.UVRevision;
        const bool SeamsOk = Uv.MarkSharpSeamsOnActiveLayer(35.0f);
        Editor.DispatchToolDeckDirective(BuildDirective("UV", "unwrap", "planar"));
        // Regression guard: default "Pack into Active UDIM Tile" (1001) moves Spoiler/Wheels out of their
        // initial UDIM offsets; per-entity flush must normalize by actual face tile U, never stale offsets.
        Uv.AccessUvSession().WorkspaceConfig.AccessUVPreferences().PackingScope =
            Configuration::UVPackingScopeMode::ActiveUDIMTile;
        Editor.DispatchToolDeckDirective(BuildDirective("UV", "layout", "pack"));
        PresentIdleStep(2u);
        auto QueryAllCarUvsInUnitTile = [&]() noexcept
        {
            for (const OutlinerSlotToken Slot : CarSlots)
            {
                const std::size_t OIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Bundle, Slot);
                if (OIdx >= Bundle->Objects.size()) return false;
                const auto* G = GeometricRaster::ResolveShowcaseGeometryAsset(
                    *Bundle, Bundle->Scene.ClusterInstances[Bundle->Objects[OIdx].ClusterInstanceIndex]);
                if (G == nullptr) return false;
                for (const auto& Edge : G->Network.Edges)
                {
                    if (!std::isfinite(Edge.ParameterUV.U) || !std::isfinite(Edge.ParameterUV.V) ||
                        Edge.ParameterUV.U < -0.01f || Edge.ParameterUV.U > 1.01f ||
                        Edge.ParameterUV.V < -0.01f || Edge.ParameterUV.V > 1.01f) return false;
                }
            }
            const std::size_t SIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Bundle, SpoilerSlot);
            const auto* SG = GeometricRaster::ResolveShowcaseGeometryAsset(
                *Bundle, Bundle->Scene.ClusterInstances[Bundle->Objects[SIdx].ClusterInstanceIndex]);
            if (SG == nullptr) return false;
            for (const auto& Edge : SG->Network.Edges)
            {
                if (!std::isfinite(Edge.ParameterUV.U) || !std::isfinite(Edge.ParameterUV.V) ||
                    Edge.ParameterUV.U < -0.01f || Edge.ParameterUV.U > 1.01f ||
                    Edge.ParameterUV.V < -0.01f || Edge.ParameterUV.V > 1.01f) return false;
            }
            return true;
        };
        const bool ActiveTilePackNormalized = QueryAllCarUvsInUnitTile();
        Uv.AccessUvSession().WorkspaceConfig.AccessUVPreferences().PackingScope =
            Configuration::UVPackingScopeMode::PerAssignedUDIMTile;
        Editor.DispatchToolDeckDirective(BuildDirective("UV", "layout", "pack"));
        PresentIdleStep(2u);
        (void)VerifyCheck(ActiveTilePackNormalized && QueryAllCarUvsInUnitTile(),
                          "Gate 3: Active-tile AND per-assigned-UDIM packing both flush per-entity UVs normalized inside [0,1]^2");
        bool AllBodyUvsFinite = true;
        uint32_t SeamCount = 0u;
        for (const auto& E : BodyGeom->Network.Edges)
        {
            AllBodyUvsFinite &= std::isfinite(E.ParameterUV.U) && std::isfinite(E.ParameterUV.V);
            if (GeometrySpace::QueryEdgeAttributeEnabled(E.AttributeMask, GeometrySpace::EdgeAttributeMask::EnableSeamCut)) ++SeamCount;
        }
        (void)VerifyCheck(SeamsOk && SeamCount > 0u && AllBodyUvsFinite &&
                          BodyGeom->Network.Faces.size() == BodyFacesBeforeUv &&
                          BodyGeom->Network.UVRevision > BodyUvRev0,
                          "Gate 3: 35-deg sharp seams (" + std::to_string(SeamCount) + ") + planar unwrap + UDIM pack flushed live UVs preserving face count");

        // ---- Gate 4: Paint red stripe on Body + gold dabs on WheelFL -> PNG 06 ---------------------------------
        auto& Paint = Unified.AccessPaintAdapter();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Paint);
        Outliner.SelectSingle(CarSlots[0]);
        PresentIdleStep(2u);
        (void)VerifyCheck(Viewport.QueryDisplaySettings().RenderEngineIndex == 1u && Paint.QueryActiveEntitySlot() == CarSlots[0] &&
                          !Paint.VerifyToolDeckSupport(BuildDirective("Paint", "tip", "brush-studio")),
                          "Gate 4: Paint entered OpenPBR Direct on Body; study-only brush inspector honestly gated on shared canvas");
        Paint.AccessSession().ResolutionPx = 256u;
        const auto BodyGeomTok = Revisions.FindByInstance(LayerAd.QueryInstanceForSlot(CarSlots[0]));
        const uint64_t BodyContentRevBeforePaint = Revisions.Find(BodyGeomTok)->GeometryContentRevision;
        const uint64_t BodyTexRevBeforePaint     = Revisions.Find(BodyGeomTok)->SurfaceTextureRevision;
        const bool Striped = Paint.StampRedStripeOnActiveEntity({ 225u, 28u, 32u, 255u }, 1u, 0.50f, 0.05f);
        PresentIdleStep(2u);

        const auto BodyMatAfterPaint = QueryShowcaseObjectMaterial(*Bundle, BodyIdxNow);
        const auto& TexTable = Bundle->Scene.SurfaceTextures;
        const uint16_t BodyAlbedoOrd = BodyMatAfterPaint.Channels.BaseColorChannelOrdinal;
        uint32_t RedTexels = 0u;
        if (const auto* AlbSlice = TexTable.FindSlice(BodyAlbedoOrd); AlbSlice != nullptr)
        {
            for (std::size_t W = AlbSlice->TexelOffset; W < AlbSlice->TexelOffset + AlbSlice->WidthPx * AlbSlice->HeightPx; ++W)
            {
                const uint32_t Packed = TexTable.TexelWords[W];
                const uint8_t R = static_cast<uint8_t>(Packed & 0xFFu);
                const uint8_t G = static_cast<uint8_t>((Packed >> 8u) & 0xFFu);
                const uint8_t B = static_cast<uint8_t>((Packed >> 16u) & 0xFFu);
                if (R > 170u && G < 70u && B < 70u) ++RedTexels;
            }
        }
        (void)VerifyCheck(Striped && RedTexels > 200u && BodyAlbedoOrd != GeometricRaster::WorldSurfaceTextureTable::InvalidSliceOrdinal &&
                          BodyMatAfterPaint.Channels.RoughnessChannelOrdinal != GeometricRaster::WorldSurfaceTextureTable::InvalidSliceOrdinal &&
                          BodyMatAfterPaint.Diffuse.BaseColor.R > 0.99f && BodyMatAfterPaint.Diffuse.BaseColor.B > 0.99f,
                          "Gate 4: Red stripe rasterized into live Body SrgbColor slice (" + std::to_string(RedTexels) + " red texels) + ORM + white multiplicative substrate");
        (void)VerifyCheck(Revisions.Find(BodyGeomTok)->SurfaceTextureRevision > BodyTexRevBeforePaint &&
                          Revisions.Find(BodyGeomTok)->GeometryContentRevision == BodyContentRevBeforePaint,
                          "Gate 4: Paint bumped SurfaceTextureRevision ONLY (GeometryContentRevision unchanged; no surfel reseed)");

        // Multi-entity Paint: switch to WheelFL via adapter entity pick & dab gold paint
        (void)Paint.SelectEntityInActiveLayer(CarSlots[1]);
        PaintStrokeDabSpec GoldDab {};
        GoldDab.U = 0.50f; GoldDab.V = 0.50f; GoldDab.RadiusUv = 0.22f; GoldDab.Hardness = 0.85f; GoldDab.Opacity = 1.0f;
        GoldDab.Tint = { 236u, 188u, 84u, 255u }; GoldDab.Roughness = 0.22f; GoldDab.Metalness = 0.85f;
        const bool WheelPainted = Paint.ApplyUvDabOnActiveEntity(GoldDab, true);
        const std::size_t WheelObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Bundle, CarSlots[1]);
        const auto WheelMatAfterPaint = QueryShowcaseObjectMaterial(*Bundle, WheelObjIdx);
        (void)VerifyCheck(WheelPainted &&
                          WheelMatAfterPaint.Channels.BaseColorChannelOrdinal != GeometricRaster::WorldSurfaceTextureTable::InvalidSliceOrdinal &&
                          WheelMatAfterPaint.Channels.BaseColorChannelOrdinal != BodyAlbedoOrd &&
                          QueryShowcaseObjectMaterial(*Bundle, BodyIdxNow).Channels.BaseColorChannelOrdinal == BodyAlbedoOrd,
                          "Gate 4: WheelFL received its OWN independent paint document & albedo slice without touching Body slice");

        (void)Paint.SelectEntityInActiveLayer(CarSlots[0]);
        Paint.AssignSheetPresentation(Workspaces::Shared::PaintSheetPresentation::SplitSheet);
        PresentIdleStep(2u);
        (void)VerifyCheck(Editor.AccessDockContainer().InspectPane(Editor.QueryInspectorPaneToken()).TitleText ==
                          Lifecycle::UnifiedWorkspaceViewportHost::QueryInspectorTitle(EditorAuthoringWorkspace::Paint),
                          "Gate 5: Right-hand dock routed to Paint Inspector (not Scene)");
        const Exhibits::SoftwareRasterCanvas Png06 = CaptureEditorCanvas(ImageDir / "06-PaintSharedCarLayer.png");
        Paint.AssignSheetPresentation(Workspaces::Shared::PaintSheetPresentation::Hidden3DOnly);

        // ---- Gate 5: Material clearcoat on painted Body -> PNG 07 ----------------------------------------------
        auto& Material = Unified.AccessMaterialAdapter();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Material);
        Outliner.SelectSingle(CarSlots[0]);
        PresentIdleStep(2u);
        const uint64_t MatFlush0 = Material.QueryLastFlushRevision();
        const bool CoatOk = Material.AssignClearcoatOnActiveEntity(0.85f, 0.06f);
        const bool TintOk = Material.TintActiveEntityBaseColor({ 0.96f, 0.98f, 1.00f });
        PresentIdleStep(2u);
        const auto BodyMatAfterCoat = QueryShowcaseObjectMaterial(*Bundle, BodyIdxNow);
        std::printf("[INFO] Gate 5 body coat: flush=%llu->%llu coatW=%.4f coatR=%.4f albOrd=%u (was %u) base=(%.3f,%.3f,%.3f)\n",
                    static_cast<unsigned long long>(MatFlush0), static_cast<unsigned long long>(Material.QueryLastFlushRevision()),
                    BodyMatAfterCoat.Clearcoat.CoatWeight, BodyMatAfterCoat.Clearcoat.CoatRoughness,
                    BodyMatAfterCoat.Channels.BaseColorChannelOrdinal, BodyAlbedoOrd,
                    BodyMatAfterCoat.Diffuse.BaseColor.R, BodyMatAfterCoat.Diffuse.BaseColor.G, BodyMatAfterCoat.Diffuse.BaseColor.B);
        (void)VerifyCheck(CoatOk && TintOk && Material.QueryLastFlushRevision() > MatFlush0 &&
                          std::fabs(BodyMatAfterCoat.Clearcoat.CoatWeight - 0.85f) < 0.02f &&
                          std::fabs(BodyMatAfterCoat.Clearcoat.CoatRoughness - 0.06f) < 0.02f &&
                          BodyMatAfterCoat.Channels.BaseColorChannelOrdinal == BodyAlbedoOrd,
                          "Gate 5: Material clearcoat 0.85 / gloss 0.06 resolved onto live Body while PRESERVING painted albedo slice ordinal");
        (void)VerifyCheck(!Material.VerifyToolDeckSupport(BuildDirective("Material", "preview", "sphere")) &&
                          Material.VerifyToolDeckSupport(BuildDirective("Material", "assign", "next-tab")),
                          "Gate 5: Material specimen sphere honestly disabled on scene entities; active-layer entity cycling supported");
        (void)VerifyCheck(Editor.AccessDockContainer().InspectPane(Editor.QueryInspectorPaneToken()).TitleText ==
                          Lifecycle::UnifiedWorkspaceViewportHost::QueryInspectorTitle(EditorAuthoringWorkspace::Material),
                          "Gate 5: Right-hand dock routed to Material Inspector (not Scene)");
        const Exhibits::SoftwareRasterCanvas Png07 = CaptureEditorCanvas(ImageDir / "07-MaterialSharedCarLayer.png");

        // ---- Gate 6: Bake B-rep high cylinder -> live low spoiler foil -> PNG 08 -------------------------------
        // High-poly B-rep source: real Sketcher cylinder B-rep tessellated at exact sag, co-located with low spoiler.
        const OutlinerSlotToken HighBrepSlot = GeometricRaster::ConstructShowcaseModelInOutliner(
            Outliner, *Bundle, "Spoiler High B-rep Cylinder", { 190u, 196u, 206u, 255u },
            RearDeckWorld + Mathematics::Axis3D{ 0.0f, 0.0f, 0.205f });
        PresentIdleStep(2u);
        LayerAd.SynchronizeFromRegister();
        const World::InstanceToken HighArr[1] = { LayerAd.QueryInstanceForSlot(HighBrepSlot) };
        (void)Layers.AssignInstancesToLayer(HighArr, CarLayer);
        LayerAd.SynchronizeFromRegister();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Sketcher);
        Outliner.SelectSingle(HighBrepSlot);
        PresentIdleStep(1u);
        const bool HighTessOk = Sketch.EnsureBrepLink(HighBrepSlot) && Sketch.RetessellateThenPublish(HighBrepSlot, false);
        const std::size_t HighObjIdx = GeometricRaster::ResolveShowcaseObjectIndexBySlot(*Bundle, HighBrepSlot);
        const auto* HighGeom = GeometricRaster::ResolveShowcaseGeometryAsset(
            *Bundle, Bundle->Scene.ClusterInstances[Bundle->Objects[HighObjIdx].ClusterInstanceIndex]);
        // Fit the high B-rep cylinder into the spoiler foil's span so high->low cage rays intersect it.
        if (HighObjIdx < Bundle->Objects.size())
        {
            auto& HInst = Bundle->Scene.ClusterInstances[Bundle->Objects[HighObjIdx].ClusterInstanceIndex];
            HInst.NonUniformScale = { 0.22f, 1.50f, 0.12f };
        }
        GeometricRaster::RebuildShowcaseSceneAcceleration(*Bundle);
        PresentIdleStep(1u);

        auto& Bake = Unified.AccessBakeAdapter();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Bake);
        Outliner.SelectSingle(SpoilerSlot);
        PresentIdleStep(2u);
        Bake.AssignHighSourceOverride(HighBrepSlot);
        Bake.AccessSession().TargetResolutionPx    = 128u;
        Bake.AccessSession().AoSampleCount         = 4;
        Bake.AccessSession().FrontCageOffsetMeters = 0.25f;
        Bake.AccessSession().RearCageOffsetMeters  = 0.25f;
        Bake.AccessSession().AoMaxRayDistanceMeters= 0.35f;
        const bool Baked = Bake.RunBakeNow(false, true, true);
        PresentIdleStep(2u);
        const auto* BakeRec = Bake.QueryActiveRecord();
        const auto SpoilerMatAfterBake = QueryShowcaseObjectMaterial(*Bundle, SpoilerObjIdx);
        uint32_t PerturbedNormals = 0u;
        uint32_t OccludedAoTexels = 0u;
        if (const auto* NSlice = TexTable.FindSlice(SpoilerMatAfterBake.Channels.NormalChannelOrdinal); NSlice != nullptr)
        {
            for (std::size_t W = NSlice->TexelOffset; W < NSlice->TexelOffset + NSlice->WidthPx * NSlice->HeightPx; ++W)
            {
                const uint32_t Packed = TexTable.TexelWords[W];
                const int R = static_cast<int>(Packed & 0xFFu);
                const int G = static_cast<int>((Packed >> 8u) & 0xFFu);
                if (std::abs(R - 128) > 12 || std::abs(G - 128) > 12) ++PerturbedNormals;
            }
        }
        if (const auto* OSlice = TexTable.FindSlice(SpoilerMatAfterBake.Channels.RoughnessChannelOrdinal); OSlice != nullptr)
        {
            for (std::size_t W = OSlice->TexelOffset; W < OSlice->TexelOffset + OSlice->WidthPx * OSlice->HeightPx; ++W)
            {
                if ((TexTable.TexelWords[W] & 0xFFu) < 245u) ++OccludedAoTexels;
            }
        }
        (void)VerifyCheck(HighTessOk && HighGeom != nullptr && HighGeom->Network.Faces.size() > 16u,
                          "Gate 6: High-poly source is a real tessellated Sketcher B-rep cylinder on active layer");
        (void)VerifyCheck(Baked && BakeRec != nullptr && BakeRec->Transfer.Ready &&
                          SpoilerMatAfterBake.Channels.NormalChannelOrdinal != GeometricRaster::WorldSurfaceTextureTable::InvalidSliceOrdinal &&
                          SpoilerMatAfterBake.Channels.RoughnessChannelOrdinal != GeometricRaster::WorldSurfaceTextureTable::InvalidSliceOrdinal &&
                          Bake.QueryHighSourceSlot() == HighBrepSlot &&
                          PerturbedNormals > 32u && PerturbedNormals < 128u * 128u &&
                          OccludedAoTexels > 8u && OccludedAoTexels < 128u * 128u,
                          "Gate 6: SwiftShader GTX BVH4 baked B-rep high->low TangentNormal (" + std::to_string(PerturbedNormals) +
                          " perturbed) + AO (" + std::to_string(OccludedAoTexels) + " occluded) onto live low Spoiler");
        const auto BodyMatAfterBake = QueryShowcaseObjectMaterial(*Bundle, BodyIdxNow);
        std::printf("[INFO] Gate 6 body post-bake: albOrd=%u (was %u) coatW=%.4f\n",
                    BodyMatAfterBake.Channels.BaseColorChannelOrdinal, BodyAlbedoOrd, BodyMatAfterBake.Clearcoat.CoatWeight);
        (void)VerifyCheck(BodyMatAfterBake.Channels.BaseColorChannelOrdinal == BodyAlbedoOrd &&
                          std::fabs(BodyMatAfterBake.Clearcoat.CoatWeight - 0.85f) < 0.02f,
                          "Gate 6: Body painted stripe & clearcoat remain untouched after Spoiler bake");
        // Hide the high B-rep reference after baking so PNG 08 shows the live low foil with baked normal/AO.
        if (OutlinerRecordEntry* HRec = Outliner.AccessEntry(HighBrepSlot)) HRec->VisibilityEnabled = false;
        PresentIdleStep(2u);
        (void)VerifyCheck(Bake.QueryHighSourceSlot() == HighBrepSlot &&
                          Bake.QueryOverlayReading().StatusLine.find("Spoiler High B-rep Cylinder") != std::string::npos,
                          "Gate 6: Hiding high-poly reference via Outliner eye keeps baked pair bound to Spoiler High B-rep Cylinder");
        (void)VerifyCheck(Editor.AccessDockContainer().InspectPane(Editor.QueryInspectorPaneToken()).TitleText ==
                          Lifecycle::UnifiedWorkspaceViewportHost::QueryInspectorTitle(EditorAuthoringWorkspace::Bake),
                          "Gate 6: Right-hand dock routed to Bake Inspector (not Scene)");
        const Exhibits::SoftwareRasterCanvas Png08 = CaptureEditorCanvas(ImageDir / "08-BakeSharedCarLayer.png");

        // ---- Gate 7: Multi-entity Fracture on Wall Assembly -> nested `Fractured` layer -------------------------
        auto& Fracture = Unified.AccessFractureAdapter();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Fracture);
        (void)Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Fracture, WallLayer);
        LayerAd.SynchronizeFromRegister();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Scene);
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Fracture);
        Outliner.SelectSingle(BrickA);
        PresentIdleStep(2u);
        Fracture.AssignCellBudget(16u);
        Fracture.RunPartition();
        const double SourceVolumeM3 = Fracture.AccessSession().QueryExactVolumeM3();
        const auto Bindings = Fracture.QuerySourceBindings();
        double FragVolSum = 0.0;
        for (const auto& F : Fracture.AccessSession().PartitionResult.Fragments) FragVolSum += F.VolumeM3;
        (void)VerifyCheck(Bindings.size() == 2u && Fracture.AccessSession().SourceParts.size() == 2u &&
                          Fracture.AccessSession().PartitionResult.Fragments.size() >= 4u,
                          "Gate 7: Multi-entity Fracture bound BOTH Wall Assembly blocks into one shared 3D CSG partition (" +
                          std::to_string(Fracture.AccessSession().PartitionResult.Fragments.size()) + " cells)");

        Fracture.SetExplodeFactor(0.35f);
        Fracture.SetCellOutlines(true);
        (void)VerifyCheck(Editor.AccessDockContainer().InspectPane(Editor.QueryInspectorPaneToken()).TitleText ==
                          Lifecycle::UnifiedWorkspaceViewportHost::QueryInspectorTitle(EditorAuthoringWorkspace::Fracture),
                          "Gate 7: Right-hand dock routed to Fracture Inspector");
        Editor.AssignShowcaseCameraPose({ -1.1f, -1.7f, 2.0f }, { -2.7f, 1.2f, 0.45f });
        PresentIdleStep(2u);
        (void)CaptureEditorCanvas(ImageDir / "09-FractureSharedWall.png");
        Fracture.SetExplodeFactor(0.0f);
        const std::size_t WorldObjsBeforeCommit = Bundle->Objects.size();
        const auto Commit = Fracture.CommitFragmentsToNestedLayer(true, false);
        PresentIdleStep(2u);
        LayerAd.SynchronizeFromRegister();
        const auto* FracturedLayerEntry = Layers.FindLayer(Commit.FracturedLayer);
        const double VolDrift = (SourceVolumeM3 > 1.0e-9) ? std::fabs(FragVolSum - SourceVolumeM3) / SourceVolumeM3 : 1.0;
        (void)VerifyCheck(Commit.Committed && Commit.SpawnedFragments.size() >= 4u &&
                          FracturedLayerEntry != nullptr && FracturedLayerEntry->EnclosingLayer == WallLayer &&
                          FracturedLayerEntry->Title == "Fractured" &&
                          Layers.QueryLayerInstances(Commit.FracturedLayer, false).size() == Commit.SpawnedFragments.size() &&
                          Bundle->Objects.size() == WorldObjsBeforeCommit + Commit.SpawnedFragments.size(),
                          "Gate 7: Committed " + std::to_string(Commit.SpawnedFragments.size()) +
                          " live fragment entities into nested `Fractured` child layer registered in WorkspaceLayerRegister");
        (void)VerifyCheck(VolDrift < 0.05 && Outliner.FindEntry(BrickA) != nullptr && !Outliner.FindEntry(BrickA)->VisibilityEnabled,
                          "Gate 7: Fragment volume conserved within 5% (drift=" + std::to_string(VolDrift * 100.0) +
                          "%); intact sources hidden restorably via Outliner eye");
        // Restore Wall Assembly visibility for final unfiltered Scene showcase.
        for (const auto& B : Bindings)
        {
            if (OutlinerRecordEntry* Rec = Outliner.AccessEntry(B.Slot)) Rec->VisibilityEnabled = true;
        }

        // ---- Gate 8: Component Editor on WheelFL (active Component layer = Car Exterior + Wheels) ---------------
        auto& Component = Unified.AccessComponentAdapter();
        (void)Layers.AssignSoleActiveLayer(World::WorkspaceAccessBit::Component, CarLayer);
        LayerAd.SynchronizeFromRegister();
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Scene);
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Component);
        Outliner.SelectSingle(CarSlots[1]); // WheelFL
        PresentIdleStep(2u);
        const bool HingeAdded = Component.AddComponentOnActiveEntity(
            ComponentClass::ComponentCategory::ConstraintInstance, "SuspensionFL",
            { .LocationMeters = { 0.0f, 0.0f, 0.10f } }, ComponentClass::PhysicsConstraintCategory::Hinge);
        const bool ColliderAdded = Component.AddComponentOnActiveEntity(
            ComponentClass::ComponentCategory::CollisionVolume, "WheelCollider");
        const bool Compiled = Component.CompileActiveEntityClass();
        const bool MovedPart = Component.TranslateSelectedComponentLocal({ 0.0f, 0.0f, 0.04f });
        PresentIdleStep(2u);
        const auto* WheelBind = Component.QueryActiveBinding();
        const auto Summary = (WheelBind != nullptr) ? WheelBind->ClassDefinition.Storage.ComputeSummaryMetrics() : ComponentClass::ClassSummaryMetrics{};
        (void)VerifyCheck(HingeAdded && ColliderAdded && Compiled && MovedPart && WheelBind != nullptr &&
                          Summary.ConstraintCount == 1u && Summary.CollisionCount == 1u &&
                          (Component.QueryPlacements().InspectOverride(WheelBind->PlacementToken, Component.QuerySelectedComponent()) != nullptr &&
                           Component.QueryPlacements().InspectOverride(WheelBind->PlacementToken, Component.QuerySelectedComponent())->OverrideTransform),
                          "Gate 8: Component Editor added Hinge suspension + collider on live WheelFL, compiled class & stored sparse placement override");

        (void)VerifyCheck(Editor.AccessDockContainer().InspectPane(Editor.QueryInspectorPaneToken()).TitleText ==
                          Lifecycle::UnifiedWorkspaceViewportHost::QueryInspectorTitle(EditorAuthoringWorkspace::Component),
                          "Gate 8: Right-hand dock routed to Component Inspector");
        {
            const auto D = SceneCamera0.CameraOrigin - SceneCamera0.TargetPoint;
            Editor.AssignShowcaseCameraPose(
                { SceneCamera0.TargetPoint.X + 0.85f * D.X,
                  SceneCamera0.TargetPoint.Y + 0.85f * D.Y,
                  SceneCamera0.TargetPoint.Z + 0.85f * D.Z },
                { SceneCamera0.TargetPoint.X, SceneCamera0.TargetPoint.Y, SceneCamera0.TargetPoint.Z - 0.25f });
            PresentIdleStep(2u);
        }
        (void)CaptureEditorCanvas(ImageDir / "10-ComponentWheelRig.png");
        Editor.AssignShowcaseCameraPose(SceneCamera0.CameraOrigin, SceneCamera0.TargetPoint);
        PresentIdleStep(1u);

        // ---- Gate 9: Return to Scene — unfiltered Surfel GI world, zero camera drift, zero file export ----------
        (void)Editor.ActivateAuthoringWorkspace(EditorAuthoringWorkspace::Scene);
        PresentIdleStep(4u);
        const auto SceneVisible = Layers.QueryWorkspaceVisibleInstances(World::WorkspaceAccessBit::Scene);
        const bool SeatVisibleInScene = std::find(SceneVisible.begin(), SceneVisible.end(), SeatInst) != SceneVisible.end();
        std::printf("[INFO] Gate 9 scene restore: seatVis=%d vis=%zu (sketch=%zu) engine=%u camDrift=%.3e\n",
                    SeatVisibleInScene ? 1 : 0, SceneVisible.size(), VisibleInSketch.size(),
                    Viewport.QueryDisplaySettings().RenderEngineIndex,
                    EvaluateCameraDrift(Bundle->EditorCamera, SceneCamera0));
        (void)VerifyCheck(SeatVisibleInScene && SceneVisible.size() > VisibleInSketch.size() &&
                          Viewport.QueryDisplaySettings().RenderEngineIndex == 2u &&
                          EvaluateCameraDrift(Bundle->EditorCamera, SceneCamera0) < 1.0e-6,
                          "Gate 9: Scene restored unfiltered Surfel GI world (Interior + Environment + Fractured visible) with zero camera drift");
        (void)VerifyCheck(QueryShowcaseObjectMaterial(*Bundle, BodyIdxNow).Channels.BaseColorChannelOrdinal == BodyAlbedoOrd &&
                          QueryShowcaseObjectMaterial(*Bundle, SpoilerObjIdx).Channels.NormalChannelOrdinal !=
                              GeometricRaster::WorldSurfaceTextureTable::InvalidSliceOrdinal,
                          "Gate 9: Scene retains painted Body stripe + clearcoat AND baked Spoiler normal/AO slices in one shared bundle");

        std::uintmax_t ExportFilesAfter = 0u;
        if (std::filesystem::exists(ExportDir))
        {
            ExportFilesAfter = std::distance(std::filesystem::recursive_directory_iterator(ExportDir),
                                             std::filesystem::recursive_directory_iterator{});
        }
        (void)VerifyCheck(ExportFilesAfter == ExportFilesBefore,
                          "Gate 9: Entire CAD -> UV -> Paint -> Material -> Bake -> Fracture -> Component -> Scene round-trip wrote ZERO export/import files");

        const double Delta06vs07 = ComputeMeanAbsPixelDelta(Png06, Png07);
        const double Delta07vs08 = ComputeMeanAbsPixelDelta(Png07, Png08);
        std::printf("[INFO] Mean abs pixel delta: 06-vs-07 = %.4f / 255, 07-vs-08 = %.4f / 255 (BodyTopZ=%.3f m)\n",
                    Delta06vs07, Delta07vs08, BodyTopZ);
        (void)VerifyCheck(Delta06vs07 > 0.5 && Delta07vs08 > 0.5,
                          "Gate 9: PNG 06 (Paint Split) / 07 (Material clearcoat) / 08 (Bake H->L) are visually distinct real GPU captures");

        Editor.Finalize();
    }

    Vulkan.TeardownInterchange();
    TypographyRepository::AssignCurrent(nullptr);
    ImGui::DestroyContext(GuiSession);

    const int64_t HeapAfter  = gLiveHeapBytes.load(std::memory_order_relaxed);
    const int64_t PeakBytes  = gPeakHeapBytes.load(std::memory_order_relaxed);
    const int64_t Residual   = HeapAfter - HeapBytesBeforeEditor;
    std::printf("[INFO] Peak live heap = %.2f MiB; post-teardown residual = %.2f MiB\n",
                double(PeakBytes) / (1024.0 * 1024.0), double(Residual) / (1024.0 * 1024.0));
    (void)VerifyCheck(PeakBytes > Residual * 2 && Residual <= 64ll * 1024ll * 1024ll,
                      "Gate 9: Finalize released >50% of peak working set (residual <=64 MiB SwiftShader ICD arenas)");

    std::printf("[SharedLayerRoundTripValidation] Passed=%d Failed=%d\n", gPassed, gFailed);
    if (gFailed == 0)
    {
        std::printf("[SharedLayerRoundTripValidation] ALL CHECKS PASSED\n");
        return 0;
    }
    std::printf("[SharedLayerRoundTripValidation] FAILED: %d checks\n", gFailed);
    return 1;
}
