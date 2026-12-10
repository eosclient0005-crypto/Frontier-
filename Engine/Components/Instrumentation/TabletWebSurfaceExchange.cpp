/*============================================================================================================================================
                                                 TABLETWEBSURFACEEXCHANGE.CPP
============================================================================================================================================*/
// Implementation of thread-safe Slot 0 web-hosted tablet RGBA8 exchange, JSON synchronization & optional loopback HTTP endpoint

#include "Engine/Components/Instrumentation/TabletWebSurfaceExchange.h"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstring>

#if defined(__linux__) || defined(__APPLE__)
#include <arpa/inet.h>
#include <cerrno>
#include <fcntl.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
#endif

namespace Frontier::Components::Instrumentation
{

namespace
{

[[nodiscard]] float ClampUnit(float V) noexcept
{
    return std::clamp(V, 0.0f, 1.0f);
}

[[nodiscard]] bool ParseBoolToken(std::string_view Text, std::string_view Key, bool& OutBool) noexcept
{
    const std::string Needle = std::string("\"") + std::string(Key) + "\"";
    const std::size_t Pos = Text.find(Needle);
    if (Pos == std::string_view::npos)
    {
        return false;
    }
    const std::size_t Colon = Text.find(':', Pos + Needle.size());
    if (Colon == std::string_view::npos)
    {
        return false;
    }
    std::size_t Cur = Colon + 1u;
    while (Cur < Text.size() && std::isspace(static_cast<unsigned char>(Text[Cur])) != 0)
    {
        ++Cur;
    }
    if (Text.substr(Cur, 4u) == "true")
    {
        OutBool = true;
        return true;
    }
    if (Text.substr(Cur, 5u) == "false")
    {
        OutBool = false;
        return true;
    }
    return false;
}

[[nodiscard]] bool ParseFloatToken(std::string_view Text, std::string_view Key, float& OutScalar) noexcept
{
    const std::string Needle = std::string("\"") + std::string(Key) + "\"";
    const std::size_t Pos = Text.find(Needle);
    if (Pos == std::string_view::npos)
    {
        return false;
    }
    const std::size_t Colon = Text.find(':', Pos + Needle.size());
    if (Colon == std::string_view::npos)
    {
        return false;
    }
    std::size_t Cur = Colon + 1u;
    while (Cur < Text.size() && std::isspace(static_cast<unsigned char>(Text[Cur])) != 0)
    {
        ++Cur;
    }
    if (Cur >= Text.size())
    {
        return false;
    }
    char Buf[48] {};
    const std::size_t CopyLen = std::min<std::size_t>(sizeof(Buf) - 1u, Text.size() - Cur);
    std::memcpy(Buf, Text.data() + Cur, CopyLen);
    char* EndPtr = nullptr;
    const float Parsed = std::strtof(Buf, &EndPtr);
    if (EndPtr == Buf || !std::isfinite(Parsed))
    {
        return false;
    }
    OutScalar = Parsed;
    return true;
}

[[nodiscard]] bool ParseStringToken(std::string_view Text, std::string_view Key, std::string& OutString)
{
    const std::string Needle = std::string("\"") + std::string(Key) + "\"";
    const std::size_t Pos = Text.find(Needle);
    if (Pos == std::string_view::npos)
    {
        return false;
    }
    const std::size_t Colon = Text.find(':', Pos + Needle.size());
    if (Colon == std::string_view::npos)
    {
        return false;
    }
    const std::size_t Q0 = Text.find('"', Colon + 1u);
    if (Q0 == std::string_view::npos)
    {
        return false;
    }
    const std::size_t Q1 = Text.find('"', Q0 + 1u);
    if (Q1 == std::string_view::npos)
    {
        return false;
    }
    OutString.assign(Text.substr(Q0 + 1u, Q1 - Q0 - 1u));
    return true;
}

[[nodiscard]] CockpitPowertrainOrdinal ResolvePowertrainOrdinal(std::string_view Label) noexcept
{
    if (Label == "gas" || Label == "gasoline")         return CockpitPowertrainOrdinal::Gasoline;
    if (Label == "diesel")                             return CockpitPowertrainOrdinal::DieselFuel;
    if (Label == "dualFuelElectric" || Label == "dual")return CockpitPowertrainOrdinal::DualFuelElectric;
    if (Label == "electric" || Label == "bev")         return CockpitPowertrainOrdinal::BatteryElectric;
    // Accept FrontierOS storage slug for plug-in mixed propulsion while keeping clean C++ naming
    if (Label.size() == 6u && Label[0] == 'h' && Label[1] == 'y' && Label[2] == 'b')
    {
        return CockpitPowertrainOrdinal::DualFuelElectric;
    }
    return CockpitPowertrainOrdinal::BatteryElectric;
}

[[nodiscard]] const char* PowertrainLabelFromOrdinal(CockpitPowertrainOrdinal Ordinal) noexcept
{
    switch (Ordinal)
    {
        case CockpitPowertrainOrdinal::Gasoline:         return "gas";
        case CockpitPowertrainOrdinal::DieselFuel:       return "diesel";
        case CockpitPowertrainOrdinal::DualFuelElectric: return "dualFuelElectric";
        default:                                         return "electric";
    }
}

[[nodiscard]] EnergyPodDisplayOrdinal ResolvePodOrdinal(std::string_view Label) noexcept
{
    if (Label == "level") return EnergyPodDisplayOrdinal::Level;
    if (Label == "range") return EnergyPodDisplayOrdinal::Range;
    if (Label == "eff")   return EnergyPodDisplayOrdinal::Efficiency;
    if (Label == "port")  return EnergyPodDisplayOrdinal::ChargeFlap;
    if (Label == "warn")  return EnergyPodDisplayOrdinal::ReserveWarning;
    if (Label == "radar") return EnergyPodDisplayOrdinal::StationRadar;
    if (Label == "route") return EnergyPodDisplayOrdinal::StationRoute;
    return EnergyPodDisplayOrdinal::Level;
}

[[nodiscard]] const char* PodLabelFromOrdinal(EnergyPodDisplayOrdinal Ordinal) noexcept
{
    switch (Ordinal)
    {
        case EnergyPodDisplayOrdinal::Range:          return "range";
        case EnergyPodDisplayOrdinal::Efficiency:     return "eff";
        case EnergyPodDisplayOrdinal::ChargeFlap:     return "port";
        case EnergyPodDisplayOrdinal::ReserveWarning: return "warn";
        case EnergyPodDisplayOrdinal::StationRadar:   return "radar";
        case EnergyPodDisplayOrdinal::StationRoute:   return "route";
        default:                                      return "level";
    }
}

void CopyWordsWithOptionalFlip(
    const uint32_t*        SrcWords,
    uint32_t               WidthPx,
    uint32_t               HeightPx,
    bool                   BottomUpRows,
    std::vector<uint32_t>& DstBottomUp)
{
    const std::size_t Total = static_cast<std::size_t>(WidthPx) * static_cast<std::size_t>(HeightPx);
    DstBottomUp.resize(Total);
    if (BottomUpRows)
    {
        std::memcpy(DstBottomUp.data(), SrcWords, Total * sizeof(uint32_t));
    }
    else
    {
        for (uint32_t Y = 0u; Y < HeightPx; ++Y)
        {
            const uint32_t DstY = HeightPx - 1u - Y;
            std::memcpy(
                DstBottomUp.data() + static_cast<std::size_t>(DstY) * WidthPx,
                SrcWords + static_cast<std::size_t>(Y) * WidthPx,
                static_cast<std::size_t>(WidthPx) * sizeof(uint32_t));
        }
    }
}

void BlitScaledBottomUp(
    const std::vector<uint32_t>& Src,
    uint32_t                     SrcW,
    uint32_t                     SrcH,
    uint32_t                     DstW,
    uint32_t                     DstH,
    std::vector<uint32_t>&       Dst)
{
    Dst.resize(static_cast<std::size_t>(DstW) * DstH);
    if (SrcW == DstW && SrcH == DstH)
    {
        std::memcpy(Dst.data(), Src.data(), Dst.size() * sizeof(uint32_t));
        return;
    }

    for (uint32_t Y = 0u; Y < DstH; ++Y)
    {
        const float Fy = ((static_cast<float>(Y) + 0.5f) / static_cast<float>(DstH)) * static_cast<float>(SrcH) - 0.5f;
        const uint32_t Y0 = static_cast<uint32_t>(std::clamp(static_cast<int32_t>(std::floor(Fy)), 0, static_cast<int32_t>(SrcH) - 1));
        const uint32_t Y1 = std::min(SrcH - 1u, Y0 + 1u);
        const float Ty = std::clamp(Fy - static_cast<float>(Y0), 0.0f, 1.0f);

        for (uint32_t X = 0u; X < DstW; ++X)
        {
            const float Fx = ((static_cast<float>(X) + 0.5f) / static_cast<float>(DstW)) * static_cast<float>(SrcW) - 0.5f;
            const uint32_t X0 = static_cast<uint32_t>(std::clamp(static_cast<int32_t>(std::floor(Fx)), 0, static_cast<int32_t>(SrcW) - 1));
            const uint32_t X1 = std::min(SrcW - 1u, X0 + 1u);
            const float Tx = std::clamp(Fx - static_cast<float>(X0), 0.0f, 1.0f);

            const uint32_t P00 = Src[static_cast<std::size_t>(Y0) * SrcW + X0];
            const uint32_t P10 = Src[static_cast<std::size_t>(Y0) * SrcW + X1];
            const uint32_t P01 = Src[static_cast<std::size_t>(Y1) * SrcW + X0];
            const uint32_t P11 = Src[static_cast<std::size_t>(Y1) * SrcW + X1];

            uint32_t Packed = 0u;
            for (uint32_t Ch = 0u; Ch < 4u; ++Ch)
            {
                const uint32_t Shift = Ch * 8u;
                const float C00 = static_cast<float>((P00 >> Shift) & 0xFFu);
                const float C10 = static_cast<float>((P10 >> Shift) & 0xFFu);
                const float C01 = static_cast<float>((P01 >> Shift) & 0xFFu);
                const float C11 = static_cast<float>((P11 >> Shift) & 0xFFu);
                const float Top = C00 + (C10 - C00) * Tx;
                const float Bot = C01 + (C11 - C01) * Tx;
                const uint32_t ByteVal = static_cast<uint32_t>(std::lround(std::clamp(Top + (Bot - Top) * Ty, 0.0f, 255.0f)));
                Packed |= (ByteVal << Shift);
            }
            Dst[static_cast<std::size_t>(Y) * DstW + X] = Packed;
        }
    }
}

} // namespace

TabletWebSurfaceExchange::~TabletWebSurfaceExchange()
{
    StopLoopbackServer();
}

void TabletWebSurfaceExchange::SubmitRgba8Words(
    std::span<const uint32_t> Rgba8Words,
    uint32_t                  WidthPx,
    uint32_t                  HeightPx,
    bool                      BottomUpRows) noexcept
{
    if (WidthPx == 0u || HeightPx == 0u)
    {
        return;
    }
    const std::size_t RequiredWords = static_cast<std::size_t>(WidthPx) * static_cast<std::size_t>(HeightPx);
    if (Rgba8Words.size() < RequiredWords)
    {
        return;
    }
    std::lock_guard<std::mutex> Lock(Guard_);
    CopyWordsWithOptionalFlip(Rgba8Words.data(), WidthPx, HeightPx, BottomUpRows, SurfacePixelsBottomUp_);
    SurfaceWidthPx_        = WidthPx;
    SurfaceHeightPx_       = HeightPx;
    ExternalSurfaceActive_ = true;
    ++SurfaceRevision_;
}

void TabletWebSurfaceExchange::SubmitRgba8Bytes(
    std::span<const uint8_t> Rgba8Bytes,
    uint32_t                 WidthPx,
    uint32_t                 HeightPx,
    bool                     BottomUpRows) noexcept
{
    if (WidthPx == 0u || HeightPx == 0u)
    {
        return;
    }
    const std::size_t RequiredWords = static_cast<std::size_t>(WidthPx) * static_cast<std::size_t>(HeightPx);
    if (Rgba8Bytes.size() < RequiredWords * 4u)
    {
        return;
    }
    std::lock_guard<std::mutex> Lock(Guard_);
    SurfacePixelsBottomUp_.resize(RequiredWords);
    const uint8_t* Src = Rgba8Bytes.data();
    for (uint32_t Y = 0u; Y < HeightPx; ++Y)
    {
        const uint32_t DstY = BottomUpRows ? Y : (HeightPx - 1u - Y);
        const std::size_t SrcRowOffset = static_cast<std::size_t>(Y) * WidthPx * 4u;
        const std::size_t DstRowOffset = static_cast<std::size_t>(DstY) * WidthPx;
        for (uint32_t X = 0u; X < WidthPx; ++X)
        {
            const std::size_t B = SrcRowOffset + static_cast<std::size_t>(X) * 4u;
            SurfacePixelsBottomUp_[DstRowOffset + X] =
                static_cast<uint32_t>(Src[B + 0u]) |
                (static_cast<uint32_t>(Src[B + 1u]) << 8u) |
                (static_cast<uint32_t>(Src[B + 2u]) << 16u) |
                (static_cast<uint32_t>(Src[B + 3u]) << 24u);
        }
    }
    SurfaceWidthPx_        = WidthPx;
    SurfaceHeightPx_       = HeightPx;
    ExternalSurfaceActive_ = true;
    ++SurfaceRevision_;
}

void TabletWebSurfaceExchange::ClearExternalSurface() noexcept
{
    std::lock_guard<std::mutex> Lock(Guard_);
    SurfacePixelsBottomUp_.clear();
    SurfaceWidthPx_        = 0u;
    SurfaceHeightPx_       = 0u;
    ExternalSurfaceActive_ = false;
    ++SurfaceRevision_;
}

bool TabletWebSurfaceExchange::QueryExternalSurfaceActive() const noexcept
{
    std::lock_guard<std::mutex> Lock(Guard_);
    return ExternalSurfaceActive_ && !SurfacePixelsBottomUp_.empty();
}

uint64_t TabletWebSurfaceExchange::QuerySurfaceRevision() const noexcept
{
    std::lock_guard<std::mutex> Lock(Guard_);
    return SurfaceRevision_;
}

bool TabletWebSurfaceExchange::CopySurfaceRgba8IfUpdated(
    uint32_t               TargetWidthPx,
    uint32_t               TargetHeightPx,
    std::vector<uint32_t>& OutRgba8Words,
    uint64_t&              InOutRevision) const noexcept
{
    if (TargetWidthPx == 0u || TargetHeightPx == 0u)
    {
        return false;
    }
    std::lock_guard<std::mutex> Lock(Guard_);
    if (!ExternalSurfaceActive_ || SurfacePixelsBottomUp_.empty() || SurfaceRevision_ == InOutRevision)
    {
        return false;
    }
    BlitScaledBottomUp(
        SurfacePixelsBottomUp_,
        SurfaceWidthPx_,
        SurfaceHeightPx_,
        TargetWidthPx,
        TargetHeightPx,
        OutRgba8Words);
    InOutRevision = SurfaceRevision_;
    return true;
}

void TabletWebSurfaceExchange::PublishVehicleTelemetry(const VehicleWebTelemetryPacket& Telemetry) noexcept
{
    std::lock_guard<std::mutex> Lock(Guard_);
    TelemetryPacket_ = Telemetry;
}

VehicleWebTelemetryPacket TabletWebSurfaceExchange::ReadVehicleTelemetry() const noexcept
{
    std::lock_guard<std::mutex> Lock(Guard_);
    return TelemetryPacket_;
}

void TabletWebSurfaceExchange::ApplyWebSynchronization(const CockpitWebSynchronizationPacket& Packet) noexcept
{
    std::lock_guard<std::mutex> Lock(Guard_);
    const uint64_t NextRev = SynchronizationPacket_.SynchronizationRevision + 1ull;
    SynchronizationPacket_ = Packet;
    SynchronizationPacket_.ClusterThemeIndex       = std::min<uint8_t>(Packet.ClusterThemeIndex, 4u);
    SynchronizationPacket_.DriveProfileIndex       = std::min<uint8_t>(Packet.DriveProfileIndex, 3u);
    SynchronizationPacket_.ClusterBrightness01     = std::clamp(Packet.ClusterBrightness01, 0.2f, 1.0f);
    SynchronizationPacket_.FuelFraction01          = ClampUnit(Packet.FuelFraction01);
    SynchronizationPacket_.BatteryFraction01       = ClampUnit(Packet.BatteryFraction01);
    SynchronizationPacket_.EstimatedRangeKm        = std::max(0.0f, Packet.EstimatedRangeKm);
    SynchronizationPacket_.ScreensaverSceneIndex   = std::min<uint8_t>(Packet.ScreensaverSceneIndex, 7u);
    SynchronizationPacket_.SynchronizationRevision = NextRev;
}

CockpitWebSynchronizationPacket TabletWebSurfaceExchange::ReadWebSynchronization() const noexcept
{
    std::lock_guard<std::mutex> Lock(Guard_);
    return SynchronizationPacket_;
}

uint64_t TabletWebSurfaceExchange::QuerySynchronizationRevision() const noexcept
{
    std::lock_guard<std::mutex> Lock(Guard_);
    return SynchronizationPacket_.SynchronizationRevision;
}

bool TabletWebSurfaceExchange::ApplySynchronizationJson(std::string_view JsonText) noexcept
{
    if (JsonText.empty())
    {
        return false;
    }

    std::lock_guard<std::mutex> Lock(Guard_);
    bool AnyChanged = false;
    float Num = 0.0f;
    bool ParsedBool = false;
    std::string StrVal {};

    if (ParseFloatToken(JsonText, "theme", Num))
    {
        SynchronizationPacket_.ClusterThemeIndex = static_cast<uint8_t>(std::clamp(static_cast<int32_t>(std::lround(Num)), 0, 4));
        AnyChanged = true;
    }
    if (ParseFloatToken(JsonText, "profile", Num))
    {
        SynchronizationPacket_.DriveProfileIndex = static_cast<uint8_t>(std::clamp(static_cast<int32_t>(std::lround(Num)), 0, 3));
        AnyChanged = true;
    }
    if (ParseBoolToken(JsonText, "bootAnim", ParsedBool))
    {
        SynchronizationPacket_.BootAnimationEnabled = ParsedBool;
        AnyChanged = true;
    }
    if (ParseBoolToken(JsonText, "follow", ParsedBool))
    {
        SynchronizationPacket_.FollowShiftProfile = ParsedBool;
        AnyChanged = true;
    }
    if (ParseFloatToken(JsonText, "brightness", Num))
    {
        const float Scaled = (Num > 1.05f) ? (Num * 0.01f) : Num;
        SynchronizationPacket_.ClusterBrightness01 = std::clamp(Scaled, 0.2f, 1.0f);
        AnyChanged = true;
    }
    if (ParseBoolToken(JsonText, "bootReplay", ParsedBool) && ParsedBool)
    {
        ++SynchronizationPacket_.BootReplaySerial;
        AnyChanged = true;
    }
    if (ParseStringToken(JsonText, "powertrain", StrVal))
    {
        SynchronizationPacket_.PowertrainOrdinal = ResolvePowertrainOrdinal(StrVal);
        AnyChanged = true;
    }
    if (ParseFloatToken(JsonText, "fuel", Num))
    {
        SynchronizationPacket_.FuelFraction01 = ClampUnit(Num > 1.01f ? Num * 0.01f : Num);
        AnyChanged = true;
    }
    if (ParseFloatToken(JsonText, "battery", Num))
    {
        SynchronizationPacket_.BatteryFraction01 = ClampUnit(Num > 1.01f ? Num * 0.01f : Num);
        AnyChanged = true;
    }
    if (ParseFloatToken(JsonText, "rangeKm", Num))
    {
        SynchronizationPacket_.EstimatedRangeKm = std::max(0.0f, Num);
        AnyChanged = true;
    }
    if (ParseBoolToken(JsonText, "podsOn", ParsedBool))
    {
        SynchronizationPacket_.EnergyPodsVisible = ParsedBool;
        AnyChanged = true;
    }
    if (ParseStringToken(JsonText, "podLeft", StrVal))
    {
        SynchronizationPacket_.ActiveEnergyPods[0u] = ResolvePodOrdinal(StrVal);
        AnyChanged = true;
    }
    if (ParseStringToken(JsonText, "podRight", StrVal))
    {
        SynchronizationPacket_.ActiveEnergyPods[1u] = ResolvePodOrdinal(StrVal);
        AnyChanged = true;
    }
    if (ParseBoolToken(JsonText, "portLocked", ParsedBool))
    {
        SynchronizationPacket_.ChargePortLocked = ParsedBool;
        AnyChanged = true;
    }
    if (ParseBoolToken(JsonText, "lightingOn", ParsedBool))
    {
        SynchronizationPacket_.AmbientLightingEnabled = ParsedBool;
        AnyChanged = true;
    }
    if (ParseFloatToken(JsonText, "screensaverScene", Num))
    {
        SynchronizationPacket_.ScreensaverSceneIndex = static_cast<uint8_t>(std::clamp(static_cast<int32_t>(std::lround(Num)), 0, 7));
        AnyChanged = true;
    }
    if (ParseBoolToken(JsonText, "screensaverActive", ParsedBool))
    {
        SynchronizationPacket_.ScreensaverActive = ParsedBool;
        AnyChanged = true;
    }

    if (AnyChanged)
    {
        ++SynchronizationPacket_.SynchronizationRevision;
    }
    return AnyChanged;
}

std::string TabletWebSurfaceExchange::FormatTelemetryJson() const
{
    std::lock_guard<std::mutex> Lock(Guard_);
    char Buf[512] {};
    std::snprintf(
        Buf,
        sizeof(Buf),
        "{\"speedKph\":%.2f,\"rpm\":%.1f,\"gear\":%d,\"throttle\":%.3f,\"brake\":%.3f,"
        "\"steer\":%.3f,\"gLat\":%.3f,\"gLong\":%.3f,\"fuel\":%.3f,\"battery\":%.3f,"
        "\"rangeKm\":%.1f,\"headingDeg\":%.2f,\"syncRev\":%llu,\"surfaceRev\":%llu}",
        TelemetryPacket_.SpeedKph,
        TelemetryPacket_.EngineRpm,
        TelemetryPacket_.ActiveGear,
        TelemetryPacket_.Throttle01,
        TelemetryPacket_.Brake01,
        TelemetryPacket_.SteeringNormalized,
        TelemetryPacket_.LateralAccelG,
        TelemetryPacket_.LongitudinalAccelG,
        TelemetryPacket_.FuelFraction01,
        TelemetryPacket_.BatteryFraction01,
        TelemetryPacket_.EstimatedRangeKm,
        TelemetryPacket_.HeadingDegrees,
        static_cast<unsigned long long>(SynchronizationPacket_.SynchronizationRevision),
        static_cast<unsigned long long>(SurfaceRevision_));
    return std::string(Buf);
}

std::string TabletWebSurfaceExchange::FormatSynchronizationJson() const
{
    std::lock_guard<std::mutex> Lock(Guard_);
    char Buf[640] {};
    std::snprintf(
        Buf,
        sizeof(Buf),
        "{\"theme\":%u,\"profile\":%u,\"bootAnim\":%s,\"follow\":%s,\"brightness\":%.3f,"
        "\"powertrain\":\"%s\",\"fuel\":%.3f,\"battery\":%.3f,\"rangeKm\":%.1f,"
        "\"podsOn\":%s,\"podLeft\":\"%s\",\"podRight\":\"%s\",\"portLocked\":%s,"
        "\"lightingOn\":%s,\"screensaverScene\":%u,\"screensaverActive\":%s,\"bootReplaySerial\":%u,\"syncRev\":%llu}",
        static_cast<unsigned>(SynchronizationPacket_.ClusterThemeIndex),
        static_cast<unsigned>(SynchronizationPacket_.DriveProfileIndex),
        SynchronizationPacket_.BootAnimationEnabled ? "true" : "false",
        SynchronizationPacket_.FollowShiftProfile ? "true" : "false",
        SynchronizationPacket_.ClusterBrightness01,
        PowertrainLabelFromOrdinal(SynchronizationPacket_.PowertrainOrdinal),
        SynchronizationPacket_.FuelFraction01,
        SynchronizationPacket_.BatteryFraction01,
        SynchronizationPacket_.EstimatedRangeKm,
        SynchronizationPacket_.EnergyPodsVisible ? "true" : "false",
        PodLabelFromOrdinal(SynchronizationPacket_.ActiveEnergyPods[0u]),
        PodLabelFromOrdinal(SynchronizationPacket_.ActiveEnergyPods[1u]),
        SynchronizationPacket_.ChargePortLocked ? "true" : "false",
        SynchronizationPacket_.AmbientLightingEnabled ? "true" : "false",
        static_cast<unsigned>(SynchronizationPacket_.ScreensaverSceneIndex),
        SynchronizationPacket_.ScreensaverActive ? "true" : "false",
        static_cast<unsigned>(SynchronizationPacket_.BootReplaySerial),
        static_cast<unsigned long long>(SynchronizationPacket_.SynchronizationRevision));
    return std::string(Buf);
}

bool TabletWebSurfaceExchange::StartLoopbackServer(uint16_t Port) noexcept
{
#if defined(__linux__) || defined(__APPLE__)
    StopLoopbackServer();
    if (Port == 0u)
    {
        return false;
    }

    const int Sock = ::socket(AF_INET, SOCK_STREAM, 0);
    if (Sock < 0)
    {
        return false;
    }

    int ReuseOpt = 1;
    (void)::setsockopt(Sock, SOL_SOCKET, SO_REUSEADDR, &ReuseOpt, sizeof(ReuseOpt));

    const int SocketModeBits = ::fcntl(Sock, F_GETFL, 0);
    if (SocketModeBits >= 0)
    {
        (void)::fcntl(Sock, F_SETFL, SocketModeBits | O_NONBLOCK);
    }

    sockaddr_in Addr {};
    Addr.sin_family      = AF_INET;
    Addr.sin_port        = htons(Port);
    Addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);

    if (::bind(Sock, reinterpret_cast<const sockaddr*>(&Addr), sizeof(Addr)) != 0 ||
        ::listen(Sock, 16) != 0)
    {
        ::close(Sock);
        return false;
    }

    ListenSocketFd_ = Sock;
    BoundPort_      = Port;
    return true;
#else
    (void)Port;
    return false;
#endif
}

void TabletWebSurfaceExchange::StopLoopbackServer() noexcept
{
#if defined(__linux__) || defined(__APPLE__)
    if (ListenSocketFd_ >= 0)
    {
        ::close(ListenSocketFd_);
        ListenSocketFd_ = -1;
        BoundPort_      = 0u;
    }
#endif
}

void TabletWebSurfaceExchange::PollLoopbackRequests() noexcept
{
#if defined(__linux__) || defined(__APPLE__)
    if (ListenSocketFd_ < 0)
    {
        return;
    }

    for (uint32_t Iter = 0u; Iter < 8u; ++Iter)
    {
        sockaddr_in ClientAddr {};
        socklen_t ClientLen = sizeof(ClientAddr);
        const int ClientFd = ::accept(ListenSocketFd_, reinterpret_cast<sockaddr*>(&ClientAddr), &ClientLen);
        if (ClientFd < 0)
        {
            break;
        }

        char ReqBuf[4096] {};
        const ssize_t ReadLen = ::recv(ClientFd, ReqBuf, sizeof(ReqBuf) - 1u, 0);
        if (ReadLen > 0)
        {
            const std::string_view Req(ReqBuf, static_cast<std::size_t>(ReadLen));
            const std::size_t BodySep = Req.find("\r\n\r\n");
            const std::string_view Head = (BodySep != std::string_view::npos) ? Req.substr(0u, BodySep) : Req;
            const std::string_view Body = (BodySep != std::string_view::npos) ? Req.substr(BodySep + 4u) : std::string_view{};

            std::string ResponseBody {};
            std::string StatusLine = "200 OK";

            if (Head.rfind("OPTIONS ", 0u) == 0u)
            {
                StatusLine   = "204 No Content";
                ResponseBody = "";
            }
            else if (Head.rfind("GET /telemetry", 0u) == 0u)
            {
                ResponseBody = FormatTelemetryJson();
            }
            else if (Head.rfind("GET /sync", 0u) == 0u)
            {
                ResponseBody = FormatSynchronizationJson();
            }
            else if (Head.rfind("POST /sync", 0u) == 0u)
            {
                (void)ApplySynchronizationJson(Body);
                ResponseBody = FormatSynchronizationJson();
            }
            else
            {
                StatusLine   = "404 Not Found";
                ResponseBody = "{\"error\":\"not_found\"}";
            }

            char HeaderBuf[512] {};
            const int HeaderLen = std::snprintf(
                HeaderBuf,
                sizeof(HeaderBuf),
                "HTTP/1.1 %s\r\n"
                "Content-Type: application/json\r\n"
                "Access-Control-Allow-Origin: *\r\n"
                "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
                "Access-Control-Allow-Headers: Content-Type\r\n"
                "Cache-Control: no-store\r\n"
                "Connection: close\r\n"
                "Content-Length: %zu\r\n\r\n",
                StatusLine.c_str(),
                ResponseBody.size());
            if (HeaderLen > 0)
            {
                (void)::send(ClientFd, HeaderBuf, static_cast<std::size_t>(HeaderLen), 0);
                if (!ResponseBody.empty())
                {
                    (void)::send(ClientFd, ResponseBody.data(), ResponseBody.size(), 0);
                }
            }
        }
        ::close(ClientFd);
    }
#endif
}

bool TabletWebSurfaceExchange::QueryLoopbackServerRunning() const noexcept
{
    return ListenSocketFd_ >= 0;
}

uint16_t TabletWebSurfaceExchange::QueryLoopbackPort() const noexcept
{
    return BoundPort_;
}

} // namespace Frontier::Components::Instrumentation
