/*============================================================================================================================================
                                                SCREENSAVERPARTICLESIMULATION.H
============================================================================================================================================*/
// Pure C++20 deterministic screensaver particle simulation, uniform builder, and exact CPU/HDR software rasterizer
// Parity reference: Engine/Shaders/ParticleSpace/ScreensaverParticleRasterization.slang & Experimental/OS/FrontierOS/screensavers/index.html

#pragma once

#include <array>
#include <cstdint>
#include <span>
#include <string_view>
#include <vector>

namespace Frontier::ParticleSpace
{

//------------------------------------------------------------------------------------------------------------------------
//                                                 ENUMERATIONS & IDENTIFIERS
//------------------------------------------------------------------------------------------------------------------------

enum class ScreensaverSceneOrdinal : uint32_t
{
    Filament      = 0u,
    Abyss         = 1u,
    BotanicalPulse= 2u,
    Silk          = 3u,
    Rose          = 4u,
    Tulips        = 5u,
    Lilies        = 6u,
    CherryBlossom = 7u,
    Count         = 8u
};

enum class ScreensaverQualityTier : uint8_t
{
    Low    = 0u, // 0.4x counts
    Medium = 1u, // 0.7x counts
    High   = 2u  // 1.0x counts
};

//------------------------------------------------------------------------------------------------------------------------
//                                              GPU UNIFORM & CONFIGURATION BLOCKS
//------------------------------------------------------------------------------------------------------------------------

/// Matches ScreensaverParticleUniformBlock in ScreensaverParticleRasterization.slang byte-for-byte (192 bytes).
struct alignas(16) ScreensaverParticleUniformBlock
{
    std::array<float, 16> ViewProjection      {}; // Row-major 4x4 transform (Row0..Row3)
    std::array<float, 4>  ResolutionTimeScale {}; // widthPx, heightPx, elapsedSeconds, clipYScale (+1 or -1)
    std::array<float, 4>  CameraOriginFocus   {}; // cameraOriginWorld.xyz, focusDistanceMeters
    std::array<float, 4>  OpticsParameters    {}; // pixelScaleK, aperture, maxRadiusPx, intensityGain
    std::array<float, 4>  CountsVectorA       {}; // countA, countB, countC, countD
    std::array<float, 4>  CountsVectorB       {}; // countE, countF, countG, countH
    std::array<float, 4>  SceneAnchorVector   {}; // sceneAnchor.xyz (uK), sceneOrdinal
    std::array<float, 4>  CompositeParameters {}; // exposure, glareStrength, fadeOpacity, glareThreshold
    std::array<float, 4>  BlurStepDirection   {}; // xy = blur step or texel size, zw = 0
};

static_assert(sizeof(ScreensaverParticleUniformBlock) == 192u,
              "ScreensaverParticleUniformBlock must remain 192 bytes (12 x float4).");

struct ScreensaverCameraSpecification
{
    std::array<float, 3> EyeWorldMeters    {};
    std::array<float, 3> TargetWorldMeters {};
    float                VerticalFovDeg    { 40.0f };
    float                FocusMeters       { 6.0f };
    float                Aperture          { 0.014f };
};

struct ScreensaverCountsSpecification
{
    uint32_t A              { 0u };
    uint32_t B              { 0u };
    uint32_t C              { 0u };
    uint32_t D              { 0u };
    uint32_t E              { 0u };
    uint32_t F              { 0u };
    uint32_t G              { 0u };
    uint32_t H              { 0u };
    uint32_t TotalInstances { 0u };
};

struct ScreensaverSceneConfiguration
{
    ScreensaverSceneOrdinal          Scene                  { ScreensaverSceneOrdinal::Filament };
    ScreensaverCameraSpecification   Camera                 {};
    ScreensaverCountsSpecification   Counts                 {};
    std::array<float, 16>            ProjectionColumnMajor  {};
    std::array<float, 16>            ViewColumnMajor        {};
    std::array<float, 16>            ViewProjectionColMajor {};
    std::array<float, 3>             SceneAnchorWorld       {};
    std::array<float, 3>             SceneAnchorPixels      {};
    float                            Exposure               { 1.0f };
    float                            GlareStrength          { 0.55f };
    float                            IntensityGain          { 0.42f };
    float                            GlareThreshold         { 0.12f };
    float                            PixelScaleK            { 1.0f };
    float                            MaxRadiusPx            { 20.0f };
    ScreensaverParticleUniformBlock  ParticleUniforms       {};
    ScreensaverParticleUniformBlock  BackdropUniforms       {};
};

struct ScreensaverCapsuleEvaluation
{
    std::array<float, 3> PointA        {};
    std::array<float, 3> PointB        {};
    std::array<float, 3> ColourStart   {};
    std::array<float, 3> ColourEnd     {};
    float                WidthMeters   { 0.0f };
};

//------------------------------------------------------------------------------------------------------------------------
//                                                PUBLIC EVALUATION API
//------------------------------------------------------------------------------------------------------------------------

[[nodiscard]] std::string_view QueryScreensaverTitle(ScreensaverSceneOrdinal scene) noexcept;

[[nodiscard]] float ResolveScreensaverQualityScalar(ScreensaverQualityTier tier) noexcept;

[[nodiscard]] ScreensaverSceneConfiguration BuildScreensaverSceneConfiguration(
    ScreensaverSceneOrdinal scene,
    float                   elapsedSeconds,
    uint32_t                widthPx,
    uint32_t                heightPx,
    float                   qualityScalar = 1.0f,
    float                   clipYScale    = -1.0f,
    bool                    hdrSurface    = true,
    float                   fadeOpacity   = 1.0f) noexcept;

/// Exact C++20 mirror of ScreensaverParticleRasterization.slang::EvaluateSceneSegment.
[[nodiscard]] ScreensaverCapsuleEvaluation EvaluateScreensaverCapsuleCpu(
    const ScreensaverSceneConfiguration& configuration,
    uint32_t                             particleIndex,
    float                                elapsedSeconds) noexcept;

/// Exact C++20 mirror of ScreensaverParticleRasterization.slang::ScreensaverBackdropFragmentEntry.
[[nodiscard]] std::array<float, 3> EvaluateScreensaverBackdropCpu(
    const ScreensaverSceneConfiguration& configuration,
    float                                uvX,
    float                                uvY) noexcept;

/// Deterministic 3D simplex noise and PRNG matching ScreensaverParticleRasterization.slang.
[[nodiscard]] uint32_t HashScreensaverUint32(uint32_t x) noexcept;
[[nodiscard]] float    SampleScreensaverRandomUnit(uint32_t index, uint32_t salt) noexcept;
[[nodiscard]] float    EvaluateScreensaverSimplexNoise3D(float x, float y, float z) noexcept;

/// Renders an exact RGBA8 capture (top-down row order by default) implementing backdrop, additive DOF capsules,
/// 2-level separable 5-tap veiling glare, radial chromatic aberration, ACES tonemapping, vignette, gamma 2.2, and grain.
void RenderScreensaverRgba8(
    const ScreensaverSceneConfiguration& configuration,
    std::vector<uint32_t>&               outPixelsRgba8,
    bool                                 topDownRows = true) noexcept;

} // namespace Frontier::ParticleSpace
