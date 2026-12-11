/*============================================================================================================================================
                                                    FRONTIEROSVISUALSHEET.H
============================================================================================================================================*/
// 🧩 Zero-dependency QOI decoder & shared RGBA8 visual sheet (icons, cluster thumbnails, gallery stills, 3D viewport slot) for Frontier OS

#pragma once

#include <array>
#include <cstdint>
#include <filesystem>
#include <span>
#include <vector>

namespace Frontier::Components::Instrumentation
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class VisualSubrectId : uint8_t
{
    DynamicViewportSlot = 0u,
    IconConfigurator,
    IconPaint,
    IconLighting,
    IconTelemetry,
    IconRadio,
    IconGallery,
    IconMarketplace,
    IconSettings,
    IconCockpit,
    IconMessages,
    IconExchange,
    IconEnergy,
    IconConnect,
    IconWallet,
    IconMagazines,
    TelemetrySideVehicle,
    TelemetryRearVehicle,
    TelemetryTopChassis,
    EnergyIconGas,
    EnergyIconDiesel,
    EnergyIconDualFuel,
    EnergyIconElectric,
    CarbonWeavePattern,
    WallpaperVehicleStill,
    ClusterPreview0,
    ClusterPreview1,
    ClusterPreview2,
    ClusterPreview3,
    ClusterPreview4,
    GalleryPhoto0,
    GalleryPhoto1,
    GalleryPhoto2,
    GalleryPhoto3,
    GalleryPhoto4,
    GalleryPhoto5,
    GalleryPhoto6,
    GalleryPhoto7,
    MarketGameNeonDrift,
    MarketGameLaneRush,
    MarketGameBreaker,
    MarketGameTiles2048,
    CoinTokenCr,
    CoinTokenEpc,
    CoinTokenPgm,
    CoinTokenPxc,
    CoinTokenGrd,
    CoinTokenVlt,
    Count,
};

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct NormalizedUvRect
{
    float U0        = 0.0f; // [-] - Left UV [0..1]
    float V0TopDown = 0.0f; // [-] - Top UV in source top-down coordinates [0..1]
    float U1        = 1.0f; // [-] - Right UV [0..1]
    float V1TopDown = 1.0f; // [-] - Bottom UV in source top-down coordinates [0..1]
};

//------------------------------------------------------------------------------------------------------------------------
//                                               FRONTIER OS VISUAL SHEET
//------------------------------------------------------------------------------------------------------------------------

class FrontierOsVisualSheet
{
public:
    static constexpr uint32_t ExpectedSheetWidthPx    = 1280u;
    static constexpr uint32_t ExpectedSheetHeightPx   = 768u;
    static constexpr uint32_t DynamicViewportWidthPx  = 640u;
    static constexpr uint32_t DynamicViewportHeightPx = 432u;

    FrontierOsVisualSheet() = default;

    bool LoadFromQoiFile(const std::filesystem::path& FilePath);
    bool LoadFromQoiMemory(std::span<const uint8_t> QoiBytes);
    void InitializeFallbackBlank() noexcept;

    // Copy a bottom-up RGBA8 image of (DynamicViewportWidthPx x DynamicViewportHeightPx) into the reserved dynamic quadrant
    void WriteDynamicViewportBottomUp(
        std::span<const uint8_t> SourceRgba8,
        uint32_t                 SourceWidthPx,
        uint32_t                 SourceHeightPx) noexcept;

    [[nodiscard]] static NormalizedUvRect      QuerySubrect(VisualSubrectId SubrectId) noexcept;
    [[nodiscard]] std::span<const uint8_t>     InspectCompositeRgba8() const noexcept;
    [[nodiscard]] uint32_t                     QuerySheetWidthPx() const noexcept;
    [[nodiscard]] uint32_t                     QuerySheetHeightPx() const noexcept;
    [[nodiscard]] bool                         QueryPopulated() const noexcept;

private:
    uint32_t             WidthPx_        = ExpectedSheetWidthPx;
    uint32_t             HeightPx_       = ExpectedSheetHeightPx;
    std::vector<uint8_t> CompositeRgba8_ {};
    bool                 Populated_      = false;
};

} // namespace Frontier::Components::Instrumentation
