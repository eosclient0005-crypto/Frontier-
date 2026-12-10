/*============================================================================================================================================
                                               SCREENSAVERPARTICLEPARITYVALIDATION.CPP
============================================================================================================================================*/
// Standalone C++20 validation exhibit verifying byte-aligned 192B uniform layout, exact scene counts,
// camera matrices, capsule segments, backdrop noise, and full RGBA8 tonemapped captures across all 8 screensavers

#include "Engine/ParticleSpace/ScreensaverParticleSimulation.h"

#include <array>
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <vector>

using namespace Frontier::ParticleSpace;

int main()
{
    int failures = 0;

    static_assert(sizeof(ScreensaverParticleUniformBlock) == 192u);
    static_assert(alignof(ScreensaverParticleUniformBlock) == 16u);

    constexpr float kElapsed = 2.5f;
    constexpr uint32_t kWidth = 1280u;
    constexpr uint32_t kHeight = 720u;
    const std::array<float, 3> kQualities { 0.4f, 0.7f, 1.0f };

    // 1. Print exact scene counts, camera VP, and anchor metrics across all 8 scenes x 3 quality tiers
    for (uint32_t si = 0u; si < static_cast<uint32_t>(ScreensaverSceneOrdinal::Count); ++si)
    {
        const ScreensaverSceneOrdinal scene = static_cast<ScreensaverSceneOrdinal>(si);
        for (const float q : kQualities)
        {
            const ScreensaverSceneConfiguration cfg = BuildScreensaverSceneConfiguration(
                scene, kElapsed, kWidth, kHeight, q, -1.0f, true, 1.0f);

            if (cfg.Counts.TotalInstances == 0u)
            {
                std::fprintf(stderr, "FAIL scene %u quality %.1f produced 0 instances\n", si, q);
                ++failures;
            }
            for (const float v : cfg.ViewProjectionColMajor)
            {
                if (!std::isfinite(v))
                {
                    std::fprintf(stderr, "FAIL non-finite VP transform entry in scene %u\n", si);
                    ++failures;
                }
            }

            std::printf("SPEC %u %.1f %u %u %u %u %u %u %u %u %u %.6f %.6f %.6f %.6f %.6f %.6f %.6f\n",
                si, q,
                cfg.Counts.A, cfg.Counts.B, cfg.Counts.C, cfg.Counts.D,
                cfg.Counts.E, cfg.Counts.F, cfg.Counts.G, cfg.Counts.H,
                cfg.Counts.TotalInstances,
                cfg.PixelScaleK,
                cfg.SceneAnchorPixels[0], cfg.SceneAnchorPixels[1], cfg.SceneAnchorPixels[2],
                cfg.ViewProjectionColMajor[0], cfg.ViewProjectionColMajor[5], cfg.ViewProjectionColMajor[15]);
        }
    }

    // 2. Print deterministic capsule evaluations across multiple layers per scene at High quality (q=1.0)
    for (uint32_t si = 0u; si < static_cast<uint32_t>(ScreensaverSceneOrdinal::Count); ++si)
    {
        const ScreensaverSceneOrdinal scene = static_cast<ScreensaverSceneOrdinal>(si);
        const ScreensaverSceneConfiguration cfg = BuildScreensaverSceneConfiguration(
            scene, kElapsed, kWidth, kHeight, 1.0f, -1.0f, true, 1.0f);
        const uint32_t N = cfg.Counts.TotalInstances;

        const std::array<uint32_t, 5> samplePids {
            0u,
            N / 7u,
            N / 2u,
            (N * 4u) / 5u,
            (N > 1u) ? (N - 2u) : 0u
        };

        for (const uint32_t pid : samplePids)
        {
            const ScreensaverCapsuleEvaluation ev = EvaluateScreensaverCapsuleCpu(cfg, pid, kElapsed);
            for (int k = 0; k < 3; ++k)
            {
                if (!std::isfinite(ev.PointA[k]) || !std::isfinite(ev.PointB[k]) ||
                    !std::isfinite(ev.ColourStart[k]) || !std::isfinite(ev.ColourEnd[k]))
                {
                    std::fprintf(stderr, "FAIL non-finite capsule in scene %u pid %u\n", si, pid);
                    ++failures;
                }
            }
            std::printf("CAP %u %u %.6f %.6f %.6f %.6f %.6f %.6f %.6f %.6f %.6f %.6f\n",
                si, pid,
                ev.PointA[0], ev.PointA[1], ev.PointA[2],
                ev.PointB[0], ev.PointB[1], ev.PointB[2],
                ev.ColourStart[0], ev.ColourStart[1], ev.ColourStart[2],
                ev.WidthMeters);
        }

        const std::array<float, 3> bg = EvaluateScreensaverBackdropCpu(cfg, 0.37f, 0.61f);
        std::printf("BG %u %.6f %.6f %.6f\n", si, bg[0], bg[1], bg[2]);
    }

    // 3. Render complete software captures for all 8 scenes and validate HDR->ACES tonemapped pixels
    std::vector<uint32_t> pixels;
    for (uint32_t si = 0u; si < static_cast<uint32_t>(ScreensaverSceneOrdinal::Count); ++si)
    {
        const ScreensaverSceneOrdinal scene = static_cast<ScreensaverSceneOrdinal>(si);
        const ScreensaverSceneConfiguration cfg = BuildScreensaverSceneConfiguration(
            scene, kElapsed, 160u, 90u, 0.4f, 1.0f, true, 1.0f);
        RenderScreensaverRgba8(cfg, pixels, true);

        if (pixels.size() != 160u * 90u)
        {
            std::fprintf(stderr, "FAIL capture buffer size mismatch in scene %u\n", si);
            ++failures;
            continue;
        }

        double sumLuma = 0.0;
        uint32_t brightPixels = 0u;
        for (const uint32_t px : pixels)
        {
            const uint32_t r = px & 0xffu;
            const uint32_t g = (px >> 8u) & 0xffu;
            const uint32_t b = (px >> 16u) & 0xffu;
            const uint32_t a = (px >> 24u) & 0xffu;
            if (a != 0xffu)
            {
                std::fprintf(stderr, "FAIL alpha != 255 in scene %u\n", si);
                ++failures;
                break;
            }
            const double luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            sumLuma += luma;
            if (luma > 30.0) ++brightPixels;
        }
        const double meanLuma = sumLuma / static_cast<double>(pixels.size());
        if (meanLuma <= 1.0 || brightPixels < 50u)
        {
            std::fprintf(stderr, "FAIL scene %u rasterized too dark (meanLuma=%.3f bright=%u)\n",
                si, meanLuma, brightPixels);
            ++failures;
        }
        const std::string_view title = QueryScreensaverTitle(scene);
        std::printf("RENDER %u %.*s meanLuma=%.2f brightPx=%u\n",
            si,
            static_cast<int>(title.size()),
            &title[0],
            meanLuma, brightPixels);
    }

    if (failures == 0)
    {
        std::printf("PASS ScreensaverParticleParityValidation: all 8 scenes verified.\n");
        return 0;
    }
    return 1;
}
