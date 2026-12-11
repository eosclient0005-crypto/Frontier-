/*============================================================================================================================================
                                                      FRONTIEROSHMIENCODER.H
============================================================================================================================================*/
// 🧩 Native C++20 GPU Primitive Encoder for UI #2 (Frontier OS 3.7.2 Graphite v3.1): Lock, Home, Drawer, Shade & 15 Interactive Apps

#pragma once

#include "Engine/Components/Instrumentation/FrontierOsVisualSheet.h"
#include "Engine/Components/Instrumentation/InstrumentPrimitiveBuffer.h"
#include "Engine/Components/Instrumentation/ModularGaugeComponents.h"
#include "Engine/Components/Instrumentation/VehicleInstrumentReading.h"

#include <array>
#include <cstdint>
#include <string_view>
#include <vector>

namespace Frontier::Components::Instrumentation
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class FrontierOsScreenId : uint8_t
{
    LockScreen = 0u,
    HomeScreen,
    AppDrawer,
    QuickShade,
    ConfiguratorApp,
    PaintApp,
    LightingApp,
    TelemetryApp,
    EnergyApp,
    CockpitApp,
    ExchangeApp,
    MarketplaceApp,
    MessagesApp,
    TeamRadioApp,
    ConnectApp,
    WalletApp,
    GalleryApp,
    SettingsApp,
    MagazinesApp,
    Count,
};

enum class FrontierOsTouchCommand : uint16_t
{
    None = 0u,
    UnlockScreen,
    LockDevice,
    NavigateHome,
    NavigateBack,
    ToggleDrawer,
    ToggleShade,
    ClearNotifications,
    OpenApplication,       // PayloadIndex = FrontierOsScreenId - ConfiguratorApp (0..14)
    ToggleShadeTile,       // PayloadIndex = 0..11
    SetShadeBrightness,    // Uses NormalizedU inside slider box
    SetShadeVolume,        // Uses NormalizedU inside slider box
    SelectTuneSection,     // PayloadIndex = 0..7
    SelectTuneProfile,     // PayloadIndex = 0..3
    ToggleTuneXray,
    SelectTuneCamera,      // PayloadIndex = 0..4
    AdjustRideHeight,
    SelectPaintFilter,     // PayloadIndex = 0..3
    SelectPaintSkin,       // PayloadIndex = 0..13
    SelectPaintZone,       // PayloadIndex = 0..7
    SelectPaintSwatch,     // PayloadIndex = 0..19
    SelectPaintFinish,     // PayloadIndex = 0..6
    SelectPaintLivery,     // PayloadIndex = 0..5
    SelectPaintCamera,     // PayloadIndex = 0..4
    TogglePaintNightRoom,
    TogglePaintTurntable,
    ApplyPaintSelection,
    ToggleLightingRoom,    // Exterior vs Interior
    SelectLightingScene,   // PayloadIndex = 0..4
    SelectLightingZone,    // PayloadIndex = 0..8
    ToggleLightingPower,
    SetLightingKelvin,     // Uses NormalizedU inside bar
    SelectLightingEffect,  // PayloadIndex = 0..3
    SelectLightingCamera,  // PayloadIndex = 0..3
    SelectPowertrain,      // PayloadIndex = 0..3
    SelectEnergyTab,       // PayloadIndex = 0..2
    SelectChargerUnit,     // PayloadIndex = 0..3
    ToggleChargingActive,
    ToggleChargePortLock,
    SelectEnergyPodSlot,   // PayloadIndex = 0..6
    AssignLeftPodMode,
    AssignRightPodMode,
    SelectClusterDesign,   // PayloadIndex = 0..4
    SelectCockpitTab,      // PayloadIndex = 0..1
    SelectCockpitPreview,  // PayloadIndex = 0..2
    ToggleBootSequence,
    ToggleFollowDriveMode,
    ToggleEnergyPods,
    SetClusterBrightness,  // Uses NormalizedU inside slider
    SelectExchangeTab,     // PayloadIndex = 0..3
    SelectFromCoin,
    SelectToCoin,
    SwapCoinDirection,
    SelectExchangePercent, // PayloadIndex = 0..3
    PressExchangeKeypad,   // PayloadIndex = 0..11
    ExecuteExchangeSwap,
    SelectMarketTab,       // PayloadIndex = 0..7
    PurchaseNeonDrift,
    SelectMessagesSegment, // PayloadIndex = 0..1
    SelectMessagesThread,  // PayloadIndex = 0..8
    SelectChatColor,       // PayloadIndex = 0..7
    SendQuickChatReply,
    SelectRadioChannel,    // PayloadIndex = 0..4
    ToggleRadioMicMute,
    ToggleRadioTransmit,
    SendRadioCallout,      // PayloadIndex = 0..5
    SelectConnectTab,      // PayloadIndex = 0..2
    SelectConnectRelay,    // PayloadIndex = 0..3
    SelectConnectRoom,     // PayloadIndex = 0..2
    SelectWalletTab,       // PayloadIndex = 0..2
    AddWalletFunds,        // PayloadIndex = 0..3 ($5, $10, $25, $50)
    SelectWalletTier,      // PayloadIndex = 0..3
    SelectGalleryAlbum,    // PayloadIndex = 0..4
    SelectGalleryPhoto,    // PayloadIndex = 0..7
    TogglePhotoFavourite,
    AssignHomeWallpaper,
    AssignLockWallpaper,
    SelectSettingsCategory,// PayloadIndex = 0..11
    SelectOsTheme,         // PayloadIndex = 0..2
    SelectOsAccent,        // PayloadIndex = 0..6
    ToggleSettingSwitch,   // PayloadIndex = 0..5
    ToggleScreensaver,
    CycleScreensaverScene,
    SelectMagazineIssue,   // PayloadIndex = 0..3
};

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct FrontierOsTouchTarget
{
    FrontierOsTouchCommand Command      = FrontierOsTouchCommand::None;
    uint16_t               PayloadIndex = 0u;
    float                  MinX         = 0.0f;
    float                  MinY         = 0.0f;
    float                  MaxX         = 0.0f;
    float                  MaxY         = 0.0f;
};

struct FrontierOsTouchResult
{
    FrontierOsTouchCommand Command      = FrontierOsTouchCommand::None;
    uint16_t               PayloadIndex = 0u;
    float                  LocalU       = 0.5f;
    float                  LocalV       = 0.5f;
};

struct FrontierOsSurfaceConfiguration
{
    FrontierOsScreenId     ActiveScreen           = FrontierOsScreenId::HomeScreen;
    FrontierOsScreenId     PreviousScreen         = FrontierOsScreenId::HomeScreen;
    uint8_t                OsThemeIndex           = 0u; // 0 = Midnight, 1 = Graphite, 2 = Day
    uint8_t                AccentColorIndex       = 0u; // 0..6 (Blue, Emerald, Violet, Crimson, Amber, Cyan, Ice)
    uint8_t                HomeWallpaperIndex     = 8u; // 0..7 = t01..t08, 8 = Controlled Integrator dark bay
    uint8_t                LockWallpaperIndex     = 8u;
    bool                   TwentyFourHourClock    = true;
    bool                   ClockSecondsVisible    = false;
    float                  Brightness01           = 0.88f;
    float                  Volume01               = 0.70f;
    bool                   WifiEnabled            = true;
    bool                   BluetoothEnabled       = true;
    bool                   CellularEnabled        = true;
    bool                   LocationEnabled        = true;
    bool                   HeadlampsEnabled       = true;
    bool                   UnderglowEnabled       = false;
    bool                   SilentEnabled          = false;
    bool                   EcoDimEnabled          = false;
    bool                   NightLightEnabled      = false;
    bool                   AutoSaveEnabled        = true;
    bool                   MetricUnitsEnabled     = true;
    bool                   NotificationsCleared   = false;
    bool                   ScreensaverEnabled     = false;
    uint8_t                ScreensaverSceneIndex  = 0u;

    // Tune (ConfiguratorApp)
    uint8_t                TuneSectionIndex       = 0u; // 0..7
    uint8_t                TuneProfileIndex       = 1u; // 0..3 (Street, Track, Drift, Rally)
    bool                   TuneXrayActive         = false;
    uint8_t                TuneCameraIndex        = 0u; // 0..4
    float                  RideHeightMillimeters  = 0.0f;
    float                  BrakeBiasPct           = 62.0f;
    float                  AwdTorqueSplitPct      = 65.0f;
    float                  BoostLimitBar          = 1.65f;

    // Paint (PaintApp)
    uint8_t                PaintFilterIndex       = 0u; // 0..3
    uint8_t                PaintSkinIndex         = 0u; // 0..13
    uint8_t                PaintZoneIndex         = 0u; // 0..7
    uint8_t                PaintSwatchIndex       = 0u; // 0..19
    uint8_t                PaintFinishIndex       = 1u; // 0..6
    uint8_t                PaintLiveryIndex       = 0u; // 0..5
    uint8_t                PaintCameraIndex       = 0u; // 0..4
    bool                   PaintNightRoom         = false;
    bool                   PaintTurntableActive   = true;
    RgbaColor              PaintBodyRgb           { 0.76f, 0.79f, 0.84f, 1.0f };

    // Lighting (LightingApp)
    bool                   LightingInteriorRoom   = false;
    uint8_t                LightingSceneIndex     = 0u; // 0..4
    uint8_t                LightingZoneIndex      = 0u; // 0..8
    uint16_t               LightingZoneMask       = 0x001Fu;
    float                  LightingMasterLevel01  = 0.84f;
    float                  LightingKelvin         = 5600.0f;
    uint8_t                LightingEffectIndex    = 0u; // 0..3
    uint8_t                LightingCameraIndex    = 0u; // 0..3

    // Telemetry (TelemetryApp)
    float                  PeakLateralG           = 0.0f;
    float                  PeakLongitudinalG      = 0.0f;

    // Energy (EnergyApp)
    uint8_t                PowertrainOrdinal      = 2u; // 0 = Gas, 1 = Diesel, 2 = DualFuel, 3 = Electric
    float                  BatteryFraction01      = 0.82f;
    float                  FuelFraction01         = 0.78f;
    uint8_t                EnergyTabIndex         = 0u; // 0..2
    uint8_t                SelectedChargerIndex   = 2u; // 0..3
    bool                   ChargingActive         = false;
    bool                   ChargePortLocked       = true;
    uint8_t                SelectedPodSlot        = 0u; // 0..6
    uint8_t                LeftPodMode            = 0u; // 0..6
    uint8_t                RightPodMode           = 1u; // 0..6
    float                  VltBalance             = 2400.0f;

    // Cockpit (CockpitApp)
    uint8_t                ClusterDesignIndex     = 0u; // 0..4
    uint8_t                CockpitRightTab        = 0u; // 0..1
    uint8_t                CockpitPreviewMode     = 0u; // 0..2
    bool                   BootSequenceEnabled    = true;
    bool                   FollowDriveMode        = true;
    bool                   EnergyPodsVisible      = true;
    float                  ClusterBrightness01    = 0.92f;

    // Exchange (ExchangeApp)
    uint8_t                ExchangeTabIndex       = 0u; // 0..3
    uint8_t                FromCoinIndex          = 1u; // 0..5
    uint8_t                ToCoinIndex            = 2u; // 0..5
    uint8_t                ExchangePercentIndex   = 1u; // 0..3
    uint8_t                ExchangeSpeedIndex     = 1u; // 0..2
    std::array<char, 16u>  ExchangeAmountText     { "250" };
    float                  EpcBalance             = 40000.0f;
    float                  PgmBalance             = 1840.0f;

    // Marketplace (MarketplaceApp)
    uint8_t                MarketTabIndex         = 0u; // 0..7
    bool                   NeonDriftOwned         = false;

    // Messages (MessagesApp)
    uint8_t                MessagesSegmentIndex   = 0u; // 0..1
    uint8_t                SelectedThreadIndex    = 0u; // 0..8
    uint8_t                ChatAccentIndex        = 0u; // 0..7
    uint32_t               SentReplyCount         = 0u;
    float                  MessagesScrollPx       = 0.0f;

    // Team Radio (TeamRadioApp)
    uint8_t                RadioChannelIndex      = 0u; // 0..4
    bool                   RadioMicMuted          = false;
    bool                   RadioTransmitting      = false;
    uint8_t                LastCalloutIndex       = 0u; // 0..5

    // Connect (ConnectApp)
    uint8_t                ConnectTabIndex        = 0u; // 0..2
    uint8_t                ConnectRelayIndex      = 0u; // 0..3
    uint8_t                ConnectRoomIndex       = 0u; // 0..2

    // Wallet (WalletApp)
    uint8_t                WalletTabIndex         = 0u; // 0..2
    uint8_t                WalletTierIndex        = 0u; // 0..3
    float                  UsdBalance             = 25.00f;

    // Gallery (GalleryApp)
    uint8_t                GalleryAlbumIndex      = 0u; // 0..4
    uint8_t                SelectedPhotoIndex     = 0u; // 0..7
    uint16_t               FavouritePhotoMask     = (1u << 5u);

    // Settings (SettingsApp)
    uint8_t                SettingsCategoryIndex  = 1u; // 0..11 (Theme default)

    // Magazines (MagazinesApp)
    uint8_t                SelectedMagazineIndex  = 0u; // 0..3

    // Interactive Transient Status
    FrontierOsTouchCommand HoveredCommand         = FrontierOsTouchCommand::None;
    uint16_t               HoveredPayload         = 0u;
    float                  ShowroomYawRad         = 0.78f;
    float                  ShowroomPitchRad       = 0.24f;
    float                  ElapsedSec             = 0.0f;
    float                  ToastRemainingSec      = 0.0f;
    std::array<char, 48u>  ToastLabel             { "" };
    uint32_t               BootReplaySerial       = 0u;
};

//------------------------------------------------------------------------------------------------------------------------
//                                              FRONTIER OS HMI ENCODER
//------------------------------------------------------------------------------------------------------------------------

class FrontierOsHmiEncoder
{
public:
    static constexpr uint32_t DefaultWidthPx       = 1280u;
    static constexpr uint32_t DefaultHeightPx      = 720u;
    static constexpr uint32_t WaveformSampleCount  = 128u;
    static constexpr uint32_t WaveformChannelCount = 4u;

    FrontierOsHmiEncoder() = default;

    void Initialize();

    void EncodeSurface(
        InstrumentPrimitiveBuffer&           Buffer,
        const ProceduralTypefaceSheet&       Typeface,
        const VehicleInstrumentReading&      Reading,
        const FrontierOsSurfaceConfiguration& OsConfiguration);

    void AdvanceWaveformSamples(
        const VehicleInstrumentReading&      Reading,
        const FrontierOsSurfaceConfiguration& OsConfiguration) noexcept;

    [[nodiscard]] FrontierOsTouchResult ResolveTouchCommand(
        float NormalizedU,
        float NormalizedV) const noexcept;

    static void ApplyTouchCommand(
        const FrontierOsTouchResult&   Touch,
        FrontierOsSurfaceConfiguration& OsConfiguration) noexcept;

    static bool ApplyScrollDelta(
        float                           NormalizedU,
        float                           NormalizedV,
        float                           DeltaYPx,
        FrontierOsSurfaceConfiguration& OsConfiguration) noexcept;

    static void AdvanceTimeline(
        float                           DeltaSeconds,
        FrontierOsSurfaceConfiguration& OsConfiguration) noexcept;

    static void SynchronizeFromVehicleConfiguration(
        const HmiInteractiveConfiguration&    SourceVehicle,
        FrontierOsSurfaceConfiguration&       OutOsConfiguration) noexcept;

    static void SynchronizeToVehicleConfiguration(
        const FrontierOsSurfaceConfiguration& SourceOsConfiguration,
        HmiInteractiveConfiguration&          OutVehicle) noexcept;

    [[nodiscard]] static bool QueryShowroomViewportNeeded(
        const FrontierOsSurfaceConfiguration& OsConfiguration) noexcept;

    [[nodiscard]] static const char* ScreenShortLabel(FrontierOsScreenId ScreenId) noexcept;

    [[nodiscard]] std::span<const uint8_t> InspectWaveformTexelsRgba8() const noexcept;
    [[nodiscard]] const std::vector<FrontierOsTouchTarget>& InspectTouchTargets() const noexcept;

private:
    std::vector<FrontierOsTouchTarget> TouchTargets_ {};
    std::vector<uint8_t>               WaveformRgba8_ {};
    uint32_t                           WaveCursor_   = 0u;
};

} // namespace Frontier::Components::Instrumentation
