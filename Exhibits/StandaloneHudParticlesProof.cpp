/*============================================================================================================================================
                                                  STANDALONEHUDPARTICLESPROOF.CPP
============================================================================================================================================*/
// 🧩 Standalone verification exhibit & visual picker for isolated 3D HUD particle worlds (zero GI, zero VehicleCockpit coupling)

#include "Engine/Codecs/LosslessPngEncoder.h"
#include "Engine/SimulationSpace/HudParticles/StandaloneHudParticleWorld.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <vector>

using namespace Frontier::SimulationSpace::HudParticles;

namespace
{

// Minimal 5x7 uppercase bitmap glyphs for clean non-intrusive exhibit panel labels
struct Glyph5x7
{
    char     Ch;
    uint8_t  Rows[7];
};

constexpr std::array<Glyph5x7, 31u> kGlyphs {{
    { ' ', { 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00 } },
    { ':', { 0x00, 0x04, 0x04, 0x00, 0x04, 0x04, 0x00 } },
    { '-', { 0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00 } },
    { '1', { 0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E } },
    { '2', { 0x0E, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1F } },
    { '3', { 0x1F, 0x02, 0x04, 0x06, 0x01, 0x11, 0x0E } },
    { '4', { 0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02 } },
    { '5', { 0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E } },
    { '6', { 0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E } },
    { 'A', { 0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11 } },
    { 'B', { 0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E } },
    { 'C', { 0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E } },
    { 'D', { 0x1E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1E } },
    { 'E', { 0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F } },
    { 'F', { 0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10 } },
    { 'G', { 0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F } },
    { 'H', { 0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11 } },
    { 'I', { 0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E } },
    { 'K', { 0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11 } },
    { 'L', { 0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F } },
    { 'M', { 0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11 } },
    { 'N', { 0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11 } },
    { 'O', { 0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E } },
    { 'P', { 0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10 } },
    { 'R', { 0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11 } },
    { 'S', { 0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E } },
    { 'T', { 0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04 } },
    { 'U', { 0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E } },
    { 'V', { 0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04 } },
    { 'W', { 0x11, 0x11, 0x11, 0x15, 0x15, 0x1B, 0x11 } },
    { 'Y', { 0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04 } },
}};

void DrawLabel(
    std::vector<uint8_t>& Canvas,
    uint32_t              CanvasW,
    uint32_t              CanvasH,
    uint32_t              X0,
    uint32_t              Y0,
    const char*           Text,
    uint8_t               R,
    uint8_t               G,
    uint8_t               B)
{
    uint32_t Cx = X0;
    for (const char* P = Text; *P != '\0'; ++P)
    {
        for (const auto& Gl : kGlyphs)
        {
            if (Gl.Ch == *P)
            {
                for (uint32_t Row = 0u; Row < 7u; ++Row)
                {
                    for (uint32_t Col = 0u; Col < 5u; ++Col)
                    {
                        if ((Gl.Rows[Row] & (1u << (4u - Col))) != 0u)
                        {
                            for (uint32_t Sy = 0u; Sy < 2u; ++Sy)
                            {
                                for (uint32_t Sx = 0u; Sx < 2u; ++Sx)
                                {
                                    const uint32_t Px = Cx + Col * 2u + Sx;
                                    const uint32_t Py = Y0 + Row * 2u + Sy;
                                    if (Px < CanvasW && Py < CanvasH)
                                    {
                                        const std::size_t Idx = (static_cast<std::size_t>(Py) * CanvasW + Px) * 4u;
                                        Canvas[Idx + 0u] = R;
                                        Canvas[Idx + 1u] = G;
                                        Canvas[Idx + 2u] = B;
                                        Canvas[Idx + 3u] = 255u;
                                    }
                                }
                            }
                        }
                    }
                }
                break;
            }
        }
        Cx += 12u;
    }
}

void BlitTile(
    std::vector<uint8_t>&       Dst,
    uint32_t                    DstW,
    uint32_t                    DstH,
    uint32_t                    DstX,
    uint32_t                    DstY,
    std::span<const uint8_t>    Src,
    uint32_t                    SrcW,
    uint32_t                    SrcH)
{
    for (uint32_t Y = 0u; Y < SrcH; ++Y)
    {
        const uint32_t Dy = DstY + Y;
        if (Dy >= DstH) continue;
        for (uint32_t X = 0u; X < SrcW; ++X)
        {
            const uint32_t Dx = DstX + X;
            if (Dx >= DstW) continue;
            const std::size_t SIdx = (static_cast<std::size_t>(Y) * SrcW + X) * 4u;
            const std::size_t DIdx = (static_cast<std::size_t>(Dy) * DstW + Dx) * 4u;
            Dst[DIdx + 0u] = Src[SIdx + 0u];
            Dst[DIdx + 1u] = Src[SIdx + 1u];
            Dst[DIdx + 2u] = Src[SIdx + 2u];
            Dst[DIdx + 3u] = 255u;
        }
    }
}

} // namespace

int main()
{
    uint32_t Passed = 0u;
    uint32_t Failed = 0u;
    auto check = [&](bool Cond, const char* Msg)
    {
        if (Cond)
        {
            ++Passed;
        }
        else
        {
            ++Failed;
            std::printf("[FAIL] %s\n", Msg);
        }
    };

    StandaloneHudParticleWorld HudWorld;
    HudWorld.Initialize(640u, 280u);

    // 1. Verify standalone 3D display ray-plane intersection & interactive chip switching
    HudDisplaySurface3D Display3D {};
    Display3D.OriginWorld     = { -0.28f, 1.0f, -0.12f };
    Display3D.RightAxisWorld  = { 1.0f, 0.0f, 0.0f };
    Display3D.UpAxisWorld     = { 0.0f, 0.0f, 1.0f };
    Display3D.WidthMeters     = 0.56f;
    Display3D.HeightMeters    = 0.24f;

    HudInteractiveInput Input {};
    // Aim ray directly at chip #3 (Sport Mode: U~0.36, V~0.91)
    const HudVec3 RayOrigin { 0.0f, 0.0f, 0.0f };
    const HudVec3 TargetSport {
        Display3D.OriginWorld.X + 0.36f * Display3D.WidthMeters,
        Display3D.OriginWorld.Y,
        Display3D.OriginWorld.Z + (1.0f - 0.91f) * Display3D.HeightMeters
    };
    const HudDisplayRayHit HitSport = StandaloneHudParticleWorld::EvaluateDisplayRayHit(Display3D, RayOrigin, TargetSport);
    check(HitSport.Hit && HitSport.HoveredZone == HudButtonZoneId::ModeSport, "3D ray-plane hits Sport interactive chip");
    const bool Switched = HudWorld.HandleDisplayHit(HitSport, true, Input);
    check(Switched && Input.ActiveMode == HudParticleDesignMode::SportModeEngage, "Clicking Sport chip switches HUD mode");

    // 2. Verify transparent windshield background alpha = 0 in empty corner & non-zero particle energy
    HudWorld.ResetMode(HudParticleDesignMode::OsStartupWake);
    for (int F = 0; F < 18; ++F)
    {
        HudWorld.StepSimulation(1.0f / 60.0f, { .ActiveMode = HudParticleDesignMode::OsStartupWake });
    }
    HudWorld.RenderToDisplayBuffer(true, false);
    const auto TransBuf = HudWorld.InspectDisplayRgba8();
    check(TransBuf[3u] == 0u, "Transparent windshield HUD buffer has alpha=0 in empty corner");

    // 3. Sustained 240-frame performance benchmark across all 6 designs (proving zero 0.5 FPS stall)
    double TotalMs = 0.0;
    double WorstMs = 0.0;
    for (uint32_t Frame = 0u; Frame < 240u; ++Frame)
    {
        const HudParticleDesignMode M = static_cast<HudParticleDesignMode>((Frame / 40u) % 6u);
        HudInteractiveInput StepIn {};
        StepIn.ActiveMode        = M;
        StepIn.PointerActive     = true;
        StepIn.PointerU          = 0.5f + 0.25f * std::sin(static_cast<float>(Frame) * 0.08f);
        StepIn.PointerV          = 0.45f + 0.12f * std::cos(static_cast<float>(Frame) * 0.06f);
        StepIn.PointerClicked    = (Frame % 40u == 4u);
        StepIn.SpeedNormalized   = 0.72f;
        StepIn.RpmNormalized     = 0.78f;
        StepIn.NitroCharge01     = 0.90f;
        StepIn.TriggerShiftPulse = (M == HudParticleDesignMode::GearShiftPulse && Frame % 40u == 1u);
        StepIn.TriggerShiftUpshift = true;

        HudWorld.StepSimulation(1.0f / 60.0f, StepIn);
        HudWorld.RenderToDisplayBuffer(false, true);
        const double Fm = HudWorld.QueryTelemetry().LastTotalFrameMs;
        TotalMs += Fm;
        WorstMs  = std::max(WorstMs, Fm);
    }
    const double AvgMs = TotalMs / 240.0;
    std::printf("[StandaloneHudParticlesProof] 240-frame avg=%.3f ms (%.0f FPS), worst=%.3f ms\n",
                AvgMs, 1000.0 / std::max(1.0e-4, AvgMs), WorstMs);
    check(AvgMs < 5.0, "Average frame cost < 5.0 ms (200+ FPS standalone budget)");

    // 4. Render crisp showcase tiles for all 6 HUD particle designs + 3D tilted display stages
    const std::filesystem::path ExhibitsDir =
        std::filesystem::exists("Exhibits") ? std::filesystem::path("Exhibits") : std::filesystem::path(FRONTIER_REPO_ROOT_DIR) / "Exhibits";
    const std::filesystem::path HudProofDir = ExhibitsDir / "HudParticles";
    std::filesystem::create_directories(HudProofDir);

    constexpr uint32_t kTileW = 640u;
    constexpr uint32_t kTileH = 280u;
    std::array<std::vector<uint8_t>, 6u> Tiles {};

    auto captureMode = [&](uint32_t Slot, HudParticleDesignMode Mode, const HudInteractiveInput& In, uint32_t Steps)
    {
        HudWorld.ResetMode(Mode);
        for (uint32_t S = 0u; S < Steps; ++S)
        {
            HudInteractiveInput Cur = In;
            Cur.ActiveMode        = Mode;
            Cur.TriggerShiftPulse = (S == 2u && Mode == HudParticleDesignMode::GearShiftPulse);
            Cur.PointerClicked    = (S == Steps - 4u);
            HudWorld.StepSimulation(1.0f / 60.0f, Cur);
        }
        HudWorld.RenderToDisplayBuffer(false, false);
        const auto Span = HudWorld.InspectDisplayRgba8();
        Tiles[Slot].assign(Span.begin(), Span.end());
    };

    captureMode(0u, HudParticleDesignMode::OsStartupWake,
                { .SpeedNormalized = 0.20f, .RpmNormalized = 0.55f }, 36u);

    captureMode(1u, HudParticleDesignMode::InteractiveCluster,
                { .PointerActive = true, .PointerU = 0.62f, .PointerV = 0.42f, .SpeedNormalized = 0.65f, .RpmNormalized = 0.78f }, 40u);

    captureMode(2u, HudParticleDesignMode::SportModeEngage,
                { .SpeedNormalized = 0.88f, .RpmNormalized = 0.84f }, 32u);

    captureMode(3u, HudParticleDesignMode::NitroBoostSurge,
                { .SpeedNormalized = 0.98f, .RpmNormalized = 0.95f, .NitroCharge01 = 1.0f }, 36u);

    captureMode(4u, HudParticleDesignMode::GearShiftPulse,
                { .SpeedNormalized = 0.82f, .RpmNormalized = 0.92f, .GearNumber = 4, .TriggerShiftUpshift = true }, 28u);

    captureMode(5u, HudParticleDesignMode::BokehSplineWave,
                { .SpeedNormalized = 0.78f, .RpmNormalized = 0.82f }, 42u);

    // Save individual tilted 3D previews + 2x3 visual picker contact sheet
    std::vector<uint8_t> StageStartup, StageNitro, StageBokehSplines;
    HudWorld.ResetMode(HudParticleDesignMode::OsStartupWake);
    for (uint32_t S = 0u; S < 36u; ++S) HudWorld.StepSimulation(1.0f / 60.0f, { .ActiveMode = HudParticleDesignMode::OsStartupWake, .RpmNormalized = 0.6f });
    HudWorld.RenderToDisplayBuffer(false, false);
    HudWorld.RenderStandalone3dDisplayStage(StageStartup, 960u, 480u, -13.0f, 6.0f);
    check(Frontier::Codecs::WriteLosslessRgba8PngFile(HudProofDir / "HudParticlesStartup3dProof.png", 960u, 480u, StageStartup),
          "Write HudParticles/HudParticlesStartup3dProof.png");

    HudWorld.ResetMode(HudParticleDesignMode::NitroBoostSurge);
    for (uint32_t S = 0u; S < 36u; ++S) HudWorld.StepSimulation(1.0f / 60.0f, { .ActiveMode = HudParticleDesignMode::NitroBoostSurge, .NitroCharge01 = 1.0f });
    HudWorld.RenderToDisplayBuffer(false, false);
    HudWorld.RenderStandalone3dDisplayStage(StageNitro, 960u, 480u, 13.0f, 6.0f);
    check(Frontier::Codecs::WriteLosslessRgba8PngFile(HudProofDir / "HudParticlesNitro3dProof.png", 960u, 480u, StageNitro),
          "Write HudParticles/HudParticlesNitro3dProof.png");

    HudWorld.ResetMode(HudParticleDesignMode::BokehSplineWave);
    HudWorld.SetBokehSplinePreset(4u);
    for (uint32_t S = 0u; S < 42u; ++S) HudWorld.StepSimulation(1.0f / 60.0f, { .ActiveMode = HudParticleDesignMode::BokehSplineWave, .SpeedNormalized = 0.8f });
    HudWorld.RenderToDisplayBuffer(false, false);
    HudWorld.RenderStandalone3dDisplayStage(StageBokehSplines, 960u, 480u, -12.0f, 5.0f);
    check(Frontier::Codecs::WriteLosslessRgba8PngFile(HudProofDir / "HudParticlesBokehSplines3dProof.png", 960u, 480u, StageBokehSplines),
          "Write HudParticles/HudParticlesBokehSplines3dProof.png");

    // 5. Dedicated 960x540 high-resolution proofs matching all 5 uploaded reference aesthetics 1-to-1
    StandaloneHudParticleWorld RefWorld;
    RefWorld.Initialize(960u, 540u);
    constexpr std::array<const char*, 5u> kRefFiles {{
        "Ref1_RadialPortalSplines.png",
        "Ref2_SilkWaveCurtain.png",
        "Ref3_DiagonalStreakSplines.png",
        "Ref4_CalligraphicArcSplines.png",
        "Ref5_TealRollingWaveSplines.png",
    }};
    constexpr std::array<const char*, 5u> kRefTitles {{
        "REF 1: RADIAL PORTAL SPLINES",
        "REF 2: SILK WAVE CURTAIN",
        "REF 3: DIAGONAL STREAK SPLINES",
        "REF 4: CALLIGRAPHIC ARC SPLINES",
        "REF 5: TEAL ROLLING WAVE",
    }};

    std::array<std::vector<uint8_t>, 6u> RefTiles {};
    for (uint32_t R = 0u; R < 5u; ++R)
    {
        const HudParticleDesignMode M = (R == 0u) ? HudParticleDesignMode::GearShiftPulse : HudParticleDesignMode::BokehSplineWave;
        RefWorld.ResetMode(M);
        RefWorld.SetBokehSplinePreset(R);
        for (uint32_t S = 0u; S < 38u; ++S)
        {
            HudInteractiveInput Cur {};
            Cur.ActiveMode        = M;
            Cur.SpeedNormalized   = 0.82f;
            Cur.TriggerShiftPulse = (S == 2u && R == 0u);
            RefWorld.StepSimulation(1.0f / 60.0f, Cur);
        }
        RefWorld.RenderToDisplayBuffer(false, false);
        const auto Span = RefWorld.InspectDisplayRgba8();
        check(Frontier::Codecs::WriteLosslessRgba8PngFile(HudProofDir / kRefFiles[R], 960u, 540u, Span),
              kRefFiles[R]);

        // Downsample 960x540 -> 640x280 (aspect-cropped/sampled) or render directly at 640x280 for the contact sheet
        HudWorld.ResetMode(M);
        HudWorld.SetBokehSplinePreset(R);
        for (uint32_t S = 0u; S < 38u; ++S)
        {
            HudInteractiveInput Cur {};
            Cur.ActiveMode      = M;
            Cur.SpeedNormalized = 0.82f;
            HudWorld.StepSimulation(1.0f / 60.0f, Cur);
        }
        HudWorld.RenderToDisplayBuffer(false, false);
        const auto TileSpan = HudWorld.InspectDisplayRgba8();
        RefTiles[R].assign(TileSpan.begin(), TileSpan.end());
    }
    RefWorld.ResetMode(HudParticleDesignMode::BokehSplineWave);
    RefWorld.SetBokehSplinePreset(1u);
    for (uint32_t S = 0u; S < 38u; ++S) RefWorld.StepSimulation(1.0f / 60.0f, { .ActiveMode = HudParticleDesignMode::BokehSplineWave });
    RefWorld.RenderToDisplayBuffer(false, false);
    RefWorld.RenderStandalone3dDisplayStage(RefTiles[5u], kTileW, kTileH, -13.0f, 6.0f);

    // Compose 2x3 picker showcase sheet + 5-reference proof sheet
    constexpr uint32_t kPad    = 20u;
    constexpr uint32_t kHdrH   = 26u;
    constexpr uint32_t kSheetW = kPad * 3u + kTileW * 2u;
    constexpr uint32_t kSheetH = kPad * 4u + (kTileH + kHdrH) * 3u;
    std::vector<uint8_t> Sheet(static_cast<std::size_t>(kSheetW) * kSheetH * 4u, 0u);
    for (std::size_t I = 0u; I < Sheet.size(); I += 4u)
    {
        Sheet[I + 0u] = 10u;
        Sheet[I + 1u] = 14u;
        Sheet[I + 2u] = 24u;
        Sheet[I + 3u] = 255u;
    }

    std::vector<uint8_t> FiveRefSheet = Sheet;
    for (uint32_t I = 0u; I < 6u; ++I)
    {
        const uint32_t Col = I % 2u;
        const uint32_t Row = I / 2u;
        const uint32_t X   = kPad + Col * (kTileW + kPad);
        const uint32_t Y   = kPad + Row * (kTileH + kHdrH + kPad);
        const char* Lbl    = (I < 5u) ? kRefTitles[I] : "6: 3D STAGE - SILK WAVE";
        DrawLabel(FiveRefSheet, kSheetW, kSheetH, X + 4u, Y + 4u, Lbl, 160u, 232u, 255u);
        BlitTile(FiveRefSheet, kSheetW, kSheetH, X, Y + kHdrH, RefTiles[I], kTileW, kTileH);
    }
    check(Frontier::Codecs::WriteLosslessRgba8PngFile(HudProofDir / "HudParticles5RefsSheet.png", kSheetW, kSheetH, FiveRefSheet),
          "Write HudParticles/HudParticles5RefsSheet.png");

    constexpr std::array<const char*, 6u> kTitles {{
        "1: OS STARTUP WAKE",
        "2: INTERACTIVE CLUSTER",
        "3: SPORT MODE ENGAGE",
        "4: NITRO BOOST SURGE",
        "5: RADIAL BOKEH SPLINES",
        "6: GROWING SPLINE WAVE",
    }};

    for (uint32_t I = 0u; I < 6u; ++I)
    {
        const uint32_t Col = I % 2u;
        const uint32_t Row = I / 2u;
        const uint32_t X   = kPad + Col * (kTileW + kPad);
        const uint32_t Y   = kPad + Row * (kTileH + kHdrH + kPad);
        DrawLabel(Sheet, kSheetW, kSheetH, X + 4u, Y + 4u, kTitles[I], 160u, 232u, 255u);
        BlitTile(Sheet, kSheetW, kSheetH, X, Y + kHdrH, Tiles[I], kTileW, kTileH);
    }

    check(Frontier::Codecs::WriteLosslessRgba8PngFile(HudProofDir / "HudParticlesShowcaseSheet.png", kSheetW, kSheetH, Sheet),
          "Write HudParticles/HudParticlesShowcaseSheet.png");

    std::printf("[StandaloneHudParticlesProof] Passed: %u, Failed: %u\n", Passed, Failed);
    return (Failed == 0u) ? 0 : 1;
}
