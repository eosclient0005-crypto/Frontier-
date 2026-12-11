/*============================================================================================================================================
                                                    FRONTIEROSVISUALSHEET.CPP
============================================================================================================================================*/
// 🧩 Zero-dependency QOI decoder producing bottom-up RGBA8 texels matching Vulkan, WebGL2 FBOs & C++ rasterizer orientation

#include "Engine/Components/Instrumentation/FrontierOsVisualSheet.h"

#include <algorithm>
#include <cstring>
#include <fstream>

namespace Frontier::Components::Instrumentation
{
namespace
{

[[nodiscard]] uint32_t ReadBigEndianU32(std::span<const uint8_t> Bytes, std::size_t Offset) noexcept
{
    return (static_cast<uint32_t>(Bytes[Offset + 0u]) << 24u) |
           (static_cast<uint32_t>(Bytes[Offset + 1u]) << 16u) |
           (static_cast<uint32_t>(Bytes[Offset + 2u]) << 8u) |
           static_cast<uint32_t>(Bytes[Offset + 3u]);
}

[[nodiscard]] NormalizedUvRect BuildPixelSubrect(uint32_t X0, uint32_t Y0, uint32_t Width, uint32_t Height) noexcept
{
    constexpr float InvW = 1.0f / static_cast<float>(FrontierOsVisualSheet::ExpectedSheetWidthPx);
    constexpr float InvH = 1.0f / static_cast<float>(FrontierOsVisualSheet::ExpectedSheetHeightPx);
    return {
        static_cast<float>(X0) * InvW,
        static_cast<float>(Y0) * InvH,
        static_cast<float>(X0 + Width) * InvW,
        static_cast<float>(Y0 + Height) * InvH,
    };
}

} // namespace

bool FrontierOsVisualSheet::LoadFromQoiFile(const std::filesystem::path& FilePath)
{
    std::ifstream Stream(FilePath, std::ios::binary | std::ios::ate);
    if (!Stream)
    {
        return false;
    }
    const std::streamsize ByteLen = Stream.tellg();
    if (ByteLen < 22)
    {
        return false;
    }
    Stream.seekg(0, std::ios::beg);
    std::vector<uint8_t> FileBytes(static_cast<std::size_t>(ByteLen));
    if (!Stream.read(reinterpret_cast<char*>(FileBytes.data()), ByteLen))
    {
        return false;
    }
    return LoadFromQoiMemory(FileBytes);
}

bool FrontierOsVisualSheet::LoadFromQoiMemory(std::span<const uint8_t> QoiBytes)
{
    if (QoiBytes.size() < 22u ||
        QoiBytes[0u] != 'q' || QoiBytes[1u] != 'o' || QoiBytes[2u] != 'i' || QoiBytes[3u] != 'f')
    {
        return false;
    }

    const uint32_t SrcW     = ReadBigEndianU32(QoiBytes, 4u);
    const uint32_t SrcH     = ReadBigEndianU32(QoiBytes, 8u);
    const uint8_t  Channels = QoiBytes[12u];
    if (SrcW == 0u || SrcH == 0u || (Channels != 3u && Channels != 4u))
    {
        return false;
    }

    const std::size_t TotalPixels = static_cast<std::size_t>(SrcW) * SrcH;
    if (TotalPixels > 4096ull * 4096ull)
    {
        return false;
    }

    std::vector<uint8_t> TopDownRgba8(TotalPixels * 4u, 0u);
    std::array<uint8_t, 256u> Index {};
    uint8_t PrevR = 0u, PrevG = 0u, PrevB = 0u, PrevA = 255u;
    std::size_t ReadPos   = 14u;
    const std::size_t End = QoiBytes.size() >= 8u ? (QoiBytes.size() - 8u) : QoiBytes.size();
    std::size_t RunLen    = 0u;

    for (std::size_t Px = 0u; Px < TotalPixels; ++Px)
    {
        if (RunLen > 0u)
        {
            --RunLen;
        }
        else if (ReadPos < End)
        {
            const uint8_t B1 = QoiBytes[ReadPos++];
            if (B1 == 0xFEu)
            {
                if (ReadPos + 3u > End) break;
                PrevR = QoiBytes[ReadPos++];
                PrevG = QoiBytes[ReadPos++];
                PrevB = QoiBytes[ReadPos++];
            }
            else if (B1 == 0xFFu)
            {
                if (ReadPos + 4u > End) break;
                PrevR = QoiBytes[ReadPos++];
                PrevG = QoiBytes[ReadPos++];
                PrevB = QoiBytes[ReadPos++];
                PrevA = QoiBytes[ReadPos++];
            }
            else if ((B1 & 0xC0u) == 0x00u)
            {
                const std::size_t Idx = static_cast<std::size_t>(B1) * 4u;
                PrevR = Index[Idx + 0u];
                PrevG = Index[Idx + 1u];
                PrevB = Index[Idx + 2u];
                PrevA = Index[Idx + 3u];
            }
            else if ((B1 & 0xC0u) == 0x40u)
            {
                const int32_t Dr = static_cast<int32_t>((B1 >> 4u) & 0x03u) - 2;
                const int32_t Dg = static_cast<int32_t>((B1 >> 2u) & 0x03u) - 2;
                const int32_t Db = static_cast<int32_t>(B1 & 0x03u) - 2;
                PrevR = static_cast<uint8_t>(static_cast<int32_t>(PrevR) + Dr);
                PrevG = static_cast<uint8_t>(static_cast<int32_t>(PrevG) + Dg);
                PrevB = static_cast<uint8_t>(static_cast<int32_t>(PrevB) + Db);
            }
            else if ((B1 & 0xC0u) == 0x80u)
            {
                if (ReadPos >= End) break;
                const uint8_t B2   = QoiBytes[ReadPos++];
                const int32_t Dg   = static_cast<int32_t>(B1 & 0x3Fu) - 32;
                const int32_t VgR  = static_cast<int32_t>((B2 >> 4u) & 0x0Fu) - 8;
                const int32_t VgB  = static_cast<int32_t>(B2 & 0x0Fu) - 8;
                PrevR = static_cast<uint8_t>(static_cast<int32_t>(PrevR) + Dg + VgR);
                PrevG = static_cast<uint8_t>(static_cast<int32_t>(PrevG) + Dg);
                PrevB = static_cast<uint8_t>(static_cast<int32_t>(PrevB) + Dg + VgB);
            }
            else if ((B1 & 0xC0u) == 0xC0u)
            {
                RunLen = static_cast<std::size_t>(B1 & 0x3Fu);
            }

            const std::size_t HashSlot = ((static_cast<std::size_t>(PrevR) * 3u +
                                           static_cast<std::size_t>(PrevG) * 5u +
                                           static_cast<std::size_t>(PrevB) * 7u +
                                           static_cast<std::size_t>(PrevA) * 11u) & 63u) * 4u;
            Index[HashSlot + 0u] = PrevR;
            Index[HashSlot + 1u] = PrevG;
            Index[HashSlot + 2u] = PrevB;
            Index[HashSlot + 3u] = PrevA;
        }

        const std::size_t Dst = Px * 4u;
        TopDownRgba8[Dst + 0u] = PrevR;
        TopDownRgba8[Dst + 1u] = PrevG;
        TopDownRgba8[Dst + 2u] = PrevB;
        TopDownRgba8[Dst + 3u] = PrevA;
    }

    // Flip top-down QOI rows into bottom-up order matching Vulkan image layout, WebGL2 FBOs & showroom renderer
    WidthPx_  = SrcW;
    HeightPx_ = SrcH;
    CompositeRgba8_.resize(TotalPixels * 4u);
    const std::size_t RowStrideBytes = static_cast<std::size_t>(SrcW) * 4u;
    for (uint32_t Row = 0u; Row < SrcH; ++Row)
    {
        const uint8_t* SrcRow = TopDownRgba8.data() + static_cast<std::size_t>(SrcH - 1u - Row) * RowStrideBytes;
        uint8_t*       DstRow = CompositeRgba8_.data() + static_cast<std::size_t>(Row) * RowStrideBytes;
        std::memcpy(DstRow, SrcRow, RowStrideBytes);
    }

    Populated_ = true;
    return true;
}

void FrontierOsVisualSheet::InitializeFallbackBlank() noexcept
{
    WidthPx_  = ExpectedSheetWidthPx;
    HeightPx_ = ExpectedSheetHeightPx;
    CompositeRgba8_.assign(static_cast<std::size_t>(WidthPx_) * HeightPx_ * 4u, 0u);
    Populated_ = false;
}

void FrontierOsVisualSheet::WriteDynamicViewportBottomUp(
    std::span<const uint8_t> SourceRgba8,
    uint32_t                 SourceWidthPx,
    uint32_t                 SourceHeightPx) noexcept
{
    if (CompositeRgba8_.size() < static_cast<std::size_t>(WidthPx_) * HeightPx_ * 4u ||
        SourceWidthPx == 0u || SourceHeightPx == 0u ||
        SourceRgba8.size() < static_cast<std::size_t>(SourceWidthPx) * SourceHeightPx * 4u)
    {
        return;
    }

    const uint32_t CopyW = std::min(SourceWidthPx, std::min(DynamicViewportWidthPx, WidthPx_));
    const uint32_t CopyH = std::min(SourceHeightPx, std::min(DynamicViewportHeightPx, HeightPx_));
    const uint32_t DstStartRow = HeightPx_ - DynamicViewportHeightPx;

    for (uint32_t R = 0u; R < CopyH; ++R)
    {
        const uint32_t DstY = DstStartRow + R;
        const uint8_t* Src  = SourceRgba8.data() + static_cast<std::size_t>(R) * SourceWidthPx * 4u;
        uint8_t*       Dst  = CompositeRgba8_.data() + static_cast<std::size_t>(DstY) * WidthPx_ * 4u;
        std::memcpy(Dst, Src, static_cast<std::size_t>(CopyW) * 4u);
    }
}

NormalizedUvRect FrontierOsVisualSheet::QuerySubrect(VisualSubrectId SubrectId) noexcept
{
    switch (SubrectId)
    {
        case VisualSubrectId::DynamicViewportSlot:   return BuildPixelSubrect(0u, 0u, 640u, 432u);
        case VisualSubrectId::IconConfigurator:      return BuildPixelSubrect(642u,   2u, 96u, 96u);
        case VisualSubrectId::IconPaint:             return BuildPixelSubrect(742u,   2u, 96u, 96u);
        case VisualSubrectId::IconLighting:          return BuildPixelSubrect(842u,   2u, 96u, 96u);
        case VisualSubrectId::IconTelemetry:         return BuildPixelSubrect(942u,   2u, 96u, 96u);
        case VisualSubrectId::IconRadio:             return BuildPixelSubrect(1042u,  2u, 96u, 96u);
        case VisualSubrectId::IconGallery:           return BuildPixelSubrect(1142u,  2u, 96u, 96u);
        case VisualSubrectId::IconMarketplace:       return BuildPixelSubrect(642u,  102u, 96u, 96u);
        case VisualSubrectId::IconSettings:          return BuildPixelSubrect(742u,  102u, 96u, 96u);
        case VisualSubrectId::IconCockpit:           return BuildPixelSubrect(842u,  102u, 96u, 96u);
        case VisualSubrectId::IconMessages:          return BuildPixelSubrect(942u,  102u, 96u, 96u);
        case VisualSubrectId::IconExchange:          return BuildPixelSubrect(1042u, 102u, 96u, 96u);
        case VisualSubrectId::IconEnergy:            return BuildPixelSubrect(1142u, 102u, 96u, 96u);
        case VisualSubrectId::IconConnect:           return BuildPixelSubrect(642u,  202u, 96u, 96u);
        case VisualSubrectId::IconWallet:            return BuildPixelSubrect(742u,  202u, 96u, 96u);
        case VisualSubrectId::IconMagazines:         return BuildPixelSubrect(842u,  202u, 96u, 96u);
        case VisualSubrectId::TelemetrySideVehicle:  return BuildPixelSubrect(942u,  212u, 192u, 76u);
        case VisualSubrectId::TelemetryRearVehicle:  return BuildPixelSubrect(1138u, 212u, 138u, 76u);
        case VisualSubrectId::TelemetryTopChassis:   return BuildPixelSubrect(932u,  666u, 46u, 98u);
        case VisualSubrectId::EnergyIconGas:         return BuildPixelSubrect(644u,  308u, 96u, 120u);
        case VisualSubrectId::EnergyIconDiesel:      return BuildPixelSubrect(744u,  308u, 96u, 120u);
        case VisualSubrectId::EnergyIconDualFuel:    return BuildPixelSubrect(844u,  308u, 96u, 120u);
        case VisualSubrectId::EnergyIconElectric:    return BuildPixelSubrect(944u,  308u, 96u, 120u);
        case VisualSubrectId::CarbonWeavePattern:    return BuildPixelSubrect(1048u, 312u, 96u, 96u);
        case VisualSubrectId::WallpaperVehicleStill: return BuildPixelSubrect(1148u, 312u, 128u, 72u);
        case VisualSubrectId::ClusterPreview0:       return BuildPixelSubrect(4u,    436u, 192u, 72u);
        case VisualSubrectId::ClusterPreview1:       return BuildPixelSubrect(200u,  436u, 192u, 72u);
        case VisualSubrectId::ClusterPreview2:       return BuildPixelSubrect(396u,  436u, 192u, 72u);
        case VisualSubrectId::ClusterPreview3:       return BuildPixelSubrect(592u,  436u, 192u, 72u);
        case VisualSubrectId::ClusterPreview4:       return BuildPixelSubrect(788u,  436u, 192u, 72u);
        case VisualSubrectId::GalleryPhoto0:         return BuildPixelSubrect(2u,    514u, 156u, 88u);
        case VisualSubrectId::GalleryPhoto1:         return BuildPixelSubrect(162u,  514u, 156u, 88u);
        case VisualSubrectId::GalleryPhoto2:         return BuildPixelSubrect(322u,  514u, 156u, 88u);
        case VisualSubrectId::GalleryPhoto3:         return BuildPixelSubrect(482u,  514u, 156u, 88u);
        case VisualSubrectId::GalleryPhoto4:         return BuildPixelSubrect(642u,  514u, 156u, 88u);
        case VisualSubrectId::GalleryPhoto5:         return BuildPixelSubrect(802u,  514u, 156u, 88u);
        case VisualSubrectId::GalleryPhoto6:         return BuildPixelSubrect(962u,  514u, 156u, 88u);
        case VisualSubrectId::GalleryPhoto7:         return BuildPixelSubrect(1122u, 514u, 156u, 88u);
        case VisualSubrectId::MarketGameNeonDrift:   return BuildPixelSubrect(4u,    608u, 320u, 156u);
        case VisualSubrectId::MarketGameLaneRush:    return BuildPixelSubrect(330u,  608u, 192u, 108u);
        case VisualSubrectId::MarketGameBreaker:     return BuildPixelSubrect(528u,  608u, 192u, 108u);
        case VisualSubrectId::MarketGameTiles2048:   return BuildPixelSubrect(726u,  608u, 192u, 108u);
        case VisualSubrectId::CoinTokenCr:           return BuildPixelSubrect(930u,  612u, 48u, 48u);
        case VisualSubrectId::CoinTokenEpc:          return BuildPixelSubrect(982u,  612u, 48u, 48u);
        case VisualSubrectId::CoinTokenPgm:          return BuildPixelSubrect(1034u, 612u, 48u, 48u);
        case VisualSubrectId::CoinTokenPxc:          return BuildPixelSubrect(1086u, 612u, 48u, 48u);
        case VisualSubrectId::CoinTokenGrd:          return BuildPixelSubrect(1138u, 612u, 48u, 48u);
        case VisualSubrectId::CoinTokenVlt:          return BuildPixelSubrect(1190u, 612u, 48u, 48u);
        default:                                     return {};
    }
}

std::span<const uint8_t> FrontierOsVisualSheet::InspectCompositeRgba8() const noexcept
{
    return CompositeRgba8_;
}

uint32_t FrontierOsVisualSheet::QuerySheetWidthPx() const noexcept
{
    return WidthPx_;
}

uint32_t FrontierOsVisualSheet::QuerySheetHeightPx() const noexcept
{
    return HeightPx_;
}

bool FrontierOsVisualSheet::QueryPopulated() const noexcept
{
    return Populated_;
}

} // namespace Frontier::Components::Instrumentation
