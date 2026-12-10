/*============================================================================================================================================
                                                  TABLETWEBSURFACEEXCHANGE.H
============================================================================================================================================*/
// Bidirectional pixel & cockpit telemetry exchange for Slot 0 web-hosted tablet OS (FrontierOS) synchronization

#pragma once

#include <array>
#include <cstdint>
#include <mutex>
#include <span>
#include <string>
#include <string_view>
#include <vector>

namespace Frontier::Components::Instrumentation
{

//------------------------------------------------------------------------------------------------------------------------
//                                                      ENUMERATIONS
//------------------------------------------------------------------------------------------------------------------------

enum class CockpitPowertrainOrdinal : uint8_t
{
    Gasoline         = 0u,
    DieselFuel       = 1u,
    DualFuelElectric = 2u,
    BatteryElectric  = 3u,
    Count            = 4u,
};

enum class EnergyPodDisplayOrdinal : uint8_t
{
    Level          = 0u,
    Range          = 1u,
    Efficiency     = 2u,
    ChargeFlap     = 3u,
    ReserveWarning = 4u,
    StationRadar   = 5u,
    StationRoute   = 6u,
    Count          = 7u,
};

//------------------------------------------------------------------------------------------------------------------------
//                                                       STRUCTURES
//------------------------------------------------------------------------------------------------------------------------

struct CockpitWebSynchronizationPacket
{
    uint8_t                                  ClusterThemeIndex       = 0u;
    uint8_t                                  DriveProfileIndex       = 1u;
    bool                                     BootAnimationEnabled    = true;
    bool                                     FollowShiftProfile      = true;
    float                                    ClusterBrightness01     = 1.0f;
    CockpitPowertrainOrdinal                 PowertrainOrdinal       = CockpitPowertrainOrdinal::BatteryElectric;
    float                                    FuelFraction01          = 0.64f;
    float                                    BatteryFraction01       = 0.82f;
    float                                    EstimatedRangeKm        = 412.0f;
    bool                                     EnergyPodsVisible       = false;
    std::array<EnergyPodDisplayOrdinal, 2u>  ActiveEnergyPods        { EnergyPodDisplayOrdinal::Level, EnergyPodDisplayOrdinal::Range };
    bool                                     ChargePortLocked        = true;
    bool                                     AmbientLightingEnabled  = false;
    std::array<float, 3u>                    AmbientAccentRgb        { 0.12f, 0.72f, 0.96f };
    uint8_t                                  AmbientEffectIndex      = 0u;
    uint8_t                                  ScreensaverSceneIndex   = 0u;
    bool                                     ScreensaverActive       = false;
    uint32_t                                 BootReplaySerial        = 0u;
    uint64_t                                 SynchronizationRevision = 1ull;
};

struct VehicleWebTelemetryPacket
{
    float   SpeedKph           = 0.0f;
    float   EngineRpm          = 0.0f;
    int32_t ActiveGear         = 0;
    float   Throttle01         = 0.0f;
    float   Brake01            = 0.0f;
    float   SteeringNormalized = 0.0f;
    float   LateralAccelG      = 0.0f;
    float   LongitudinalAccelG = 0.0f;
    float   FuelFraction01     = 0.64f;
    float   BatteryFraction01  = 0.82f;
    float   EstimatedRangeKm   = 412.0f;
    float   HeadingDegrees     = 0.0f;
};

//------------------------------------------------------------------------------------------------------------------------
//                                               TABLET WEB SURFACE EXCHANGE
//------------------------------------------------------------------------------------------------------------------------

class TabletWebSurfaceExchange final
{
public:
    static constexpr uint32_t DefaultSurfaceWidthPx  = 1280u;
    static constexpr uint32_t DefaultSurfaceHeightPx = 720u;
    static constexpr uint16_t DefaultExchangePort    = 8128u;

    TabletWebSurfaceExchange() = default;
    ~TabletWebSurfaceExchange();

    TabletWebSurfaceExchange(const TabletWebSurfaceExchange&)            = delete;
    TabletWebSurfaceExchange& operator=(const TabletWebSurfaceExchange&) = delete;

    void SubmitRgba8Words(
        std::span<const uint32_t> Rgba8Words,
        uint32_t                  WidthPx,
        uint32_t                  HeightPx,
        bool                      BottomUpRows = true) noexcept;

    void SubmitRgba8Bytes(
        std::span<const uint8_t> Rgba8Bytes,
        uint32_t                 WidthPx,
        uint32_t                 HeightPx,
        bool                     BottomUpRows = false) noexcept;

    void ClearExternalSurface() noexcept;

    [[nodiscard]] bool     QueryExternalSurfaceActive() const noexcept;
    [[nodiscard]] uint64_t QuerySurfaceRevision() const noexcept;

    [[nodiscard]] bool CopySurfaceRgba8IfUpdated(
        uint32_t               TargetWidthPx,
        uint32_t               TargetHeightPx,
        std::vector<uint32_t>& OutRgba8Words,
        uint64_t&              InOutRevision) const noexcept;

    void PublishVehicleTelemetry(const VehicleWebTelemetryPacket& Telemetry) noexcept;
    [[nodiscard]] VehicleWebTelemetryPacket ReadVehicleTelemetry() const noexcept;

    void ApplyWebSynchronization(const CockpitWebSynchronizationPacket& Packet) noexcept;
    [[nodiscard]] CockpitWebSynchronizationPacket ReadWebSynchronization() const noexcept;
    [[nodiscard]] uint64_t QuerySynchronizationRevision() const noexcept;

    [[nodiscard]] bool        ApplySynchronizationJson(std::string_view JsonText) noexcept;
    [[nodiscard]] std::string FormatTelemetryJson() const;
    [[nodiscard]] std::string FormatSynchronizationJson() const;

    [[nodiscard]] bool     StartLoopbackServer(uint16_t Port = DefaultExchangePort) noexcept;
    void                   StopLoopbackServer() noexcept;
    void                   PollLoopbackRequests() noexcept;
    [[nodiscard]] bool     QueryLoopbackServerRunning() const noexcept;
    [[nodiscard]] uint16_t QueryLoopbackPort() const noexcept;

private:
    mutable std::mutex              Guard_                 {};
    std::vector<uint32_t>           SurfacePixelsBottomUp_ {};
    uint32_t                        SurfaceWidthPx_        = 0u;
    uint32_t                        SurfaceHeightPx_       = 0u;
    bool                            ExternalSurfaceActive_ = false;
    uint64_t                        SurfaceRevision_       = 0ull;
    CockpitWebSynchronizationPacket SynchronizationPacket_ {};
    VehicleWebTelemetryPacket       TelemetryPacket_       {};
    int                             ListenSocketFd_        = -1;
    uint16_t                        BoundPort_             = 0u;
};

} // namespace Frontier::Components::Instrumentation
