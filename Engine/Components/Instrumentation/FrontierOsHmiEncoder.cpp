/*============================================================================================================================================
                                                     FRONTIEROSHMIENCODER.CPP
============================================================================================================================================*/
// 🧩 Native C++20 GPU primitive encoder for UI #2 (Frontier OS 3.7.2 Graphite v3.1): Lock, Home, Drawer, Shade & all 15 Interactive Apps

#include "Engine/Components/Instrumentation/FrontierOsHmiEncoder.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace Frontier::Components::Instrumentation
{
namespace
{

constexpr float kUiW = 1280.0f;
constexpr float kUiH = 720.0f;

//------------------------------------------------------------------------------------------------------------------------
//                                                    THEME & COLOR TOKENS
//------------------------------------------------------------------------------------------------------------------------

struct OsVisualTheme
{
    RgbaColor BackdropOuter {};
    RgbaColor BackdropApp   {};
    RgbaColor Surface1      {};
    RgbaColor Surface2      {};
    RgbaColor Surface3      {};
    RgbaColor HairlineEdge  {};
    RgbaColor InkPrimary    {};
    RgbaColor InkSecondary  {};
    RgbaColor InkMuted      {};
    RgbaColor CtaSurface    {};
    RgbaColor CtaInk        {};
    RgbaColor Accent        {};
    RgbaColor OkGreen       {};
    RgbaColor WarnAmber     {};
    RgbaColor AlertCrimson  {};
    bool      DayLightMode  = false;
};

[[nodiscard]] RgbaColor ResolveOsAccent(uint8_t Index) noexcept
{
    static constexpr std::array<RgbaColor, 7u> kAccents {{
        { 0.243f, 0.569f, 1.000f, 1.0f }, // 0: Blue    #3e91ff
        { 0.239f, 0.863f, 0.518f, 1.0f }, // 1: Emerald #3ddc84
        { 0.561f, 0.486f, 1.000f, 1.0f }, // 2: Violet  #8f7cff
        { 1.000f, 0.231f, 0.306f, 1.0f }, // 3: Crimson #ff3b4e
        { 1.000f, 0.824f, 0.247f, 1.0f }, // 4: Amber   #ffd23f
        { 0.098f, 0.839f, 0.910f, 1.0f }, // 5: Cyan    #19d6e8
        { 0.831f, 0.847f, 0.886f, 1.0f }, // 6: Ice     #d4d8e2
    }};
    return kAccents[Index % kAccents.size()];
}

[[nodiscard]] OsVisualTheme ResolveTheme(const FrontierOsSurfaceConfiguration& Cfg) noexcept
{
    OsVisualTheme T {};
    T.Accent       = ResolveOsAccent(Cfg.AccentColorIndex);
    T.OkGreen      = { 0.239f, 0.863f, 0.518f, 1.0f };
    T.WarnAmber    = { 1.000f, 0.824f, 0.247f, 1.0f };
    T.AlertCrimson = { 1.000f, 0.231f, 0.306f, 1.0f };

    if (Cfg.OsThemeIndex == 2u)
    {
        T.DayLightMode  = true;
        T.BackdropOuter = { 0.933f, 0.941f, 0.957f, 1.0f };
        T.BackdropApp   = { 0.965f, 0.969f, 0.976f, 1.0f };
        T.Surface1      = { 0.902f, 0.910f, 0.925f, 1.0f };
        T.Surface2      = { 0.855f, 0.865f, 0.886f, 1.0f };
        T.Surface3      = { 0.790f, 0.805f, 0.830f, 1.0f };
        T.HairlineEdge  = { 0.080f, 0.085f, 0.100f, 0.12f };
        T.InkPrimary    = { 0.082f, 0.086f, 0.102f, 1.0f };
        T.InkSecondary  = { 0.082f, 0.086f, 0.102f, 0.68f };
        T.InkMuted      = { 0.082f, 0.086f, 0.102f, 0.44f };
        T.CtaSurface    = { 0.082f, 0.086f, 0.102f, 1.0f };
        T.CtaInk        = { 0.965f, 0.969f, 0.976f, 1.0f };
    }
    else if (Cfg.OsThemeIndex == 1u)
    {
        T.BackdropOuter = { 0.090f, 0.094f, 0.110f, 1.0f };
        T.BackdropApp   = { 0.102f, 0.106f, 0.125f, 1.0f };
        T.Surface1      = { 0.145f, 0.150f, 0.172f, 1.0f };
        T.Surface2      = { 0.180f, 0.185f, 0.210f, 1.0f };
        T.Surface3      = { 0.220f, 0.225f, 0.252f, 1.0f };
        T.HairlineEdge  = { 1.000f, 1.000f, 1.000f, 0.085f };
        T.InkPrimary    = { 0.941f, 0.941f, 0.953f, 1.0f };
        T.InkSecondary  = { 1.000f, 1.000f, 1.000f, 0.68f };
        T.InkMuted      = { 1.000f, 1.000f, 1.000f, 0.44f };
        T.CtaSurface    = { 0.953f, 0.953f, 0.961f, 1.0f };
        T.CtaInk        = { 0.067f, 0.071f, 0.078f, 1.0f };
    }
    else
    {
        // Midnight Graphite v3.1 default
        T.BackdropOuter = { 0.051f, 0.051f, 0.059f, 1.0f };
        T.BackdropApp   = { 0.067f, 0.071f, 0.078f, 1.0f };
        T.Surface1      = { 0.106f, 0.110f, 0.118f, 1.0f };
        T.Surface2      = { 0.138f, 0.142f, 0.151f, 1.0f };
        T.Surface3      = { 0.172f, 0.176f, 0.186f, 1.0f };
        T.HairlineEdge  = { 1.000f, 1.000f, 1.000f, 0.080f };
        T.InkPrimary    = { 0.941f, 0.941f, 0.953f, 1.0f };
        T.InkSecondary  = { 1.000f, 1.000f, 1.000f, 0.68f };
        T.InkMuted      = { 1.000f, 1.000f, 1.000f, 0.44f };
        T.CtaSurface    = { 0.953f, 0.953f, 0.961f, 1.0f };
        T.CtaInk        = { 0.067f, 0.071f, 0.078f, 1.0f };
    }
    return T;
}

[[nodiscard]] RgbaColor WithAlpha(RgbaColor C, float Alpha) noexcept
{
    C.Alpha = std::clamp(Alpha, 0.0f, 1.0f);
    return C;
}

[[nodiscard]] RgbaColor BlendRgba(RgbaColor A, RgbaColor B, float T) noexcept
{
    const float U = std::clamp(T, 0.0f, 1.0f);
    return {
        A.Red   + (B.Red   - A.Red)   * U,
        A.Green + (B.Green - A.Green) * U,
        A.Blue  + (B.Blue  - A.Blue)  * U,
        A.Alpha + (B.Alpha - A.Alpha) * U,
    };
}

//------------------------------------------------------------------------------------------------------------------------
//                                                   GEOMETRY CONSTRUCTORS
//------------------------------------------------------------------------------------------------------------------------

void PushTouchBox(
    std::vector<FrontierOsTouchTarget>& Targets,
    FrontierOsTouchCommand              Command,
    uint16_t                            PayloadIndex,
    float                               Cx,
    float                               Cy,
    float                               W,
    float                               H)
{
    Targets.push_back({ Command, PayloadIndex, Cx - 0.5f * W, Cy - 0.5f * H, Cx + 0.5f * W, Cy + 0.5f * H });
}

void AppendPanelRect(
    InstrumentPrimitiveBuffer& Buf,
    float                      Cx,
    float                      Cy,
    float                      W,
    float                      H,
    float                      Radius,
    RgbaColor                  FillColor,
    RgbaColor                  BorderColor   = {},
    float                      BorderWidthPx = 0.0f,
    float                      GlareRadiusPx = 0.0f)
{
    PanelBoxParameters P {};
    P.CenterX           = Cx;
    P.CenterY           = Cy;
    P.WidthPx           = W;
    P.HeightPx          = H;
    P.CornerRadiusPx    = Radius;
    P.BorderThicknessPx = BorderWidthPx;
    P.HaloRadiusPx      = GlareRadiusPx;
    P.PrimaryColor      = FillColor;
    P.SecondaryColor    = (BorderWidthPx > 0.01f) ? BorderColor : FillColor;
    ModularGaugeComponents::AppendRoundedPanel(Buf, P);
}

void AppendGradientRect(
    InstrumentPrimitiveBuffer& Buf,
    float                      Cx,
    float                      Cy,
    float                      W,
    float                      H,
    float                      Radius,
    BoxGradientDirection       Direction,
    RgbaColor                  StartColor,
    RgbaColor                  EndColor)
{
    PanelBoxParameters P {};
    P.CenterX        = Cx;
    P.CenterY        = Cy;
    P.WidthPx        = W;
    P.HeightPx       = H;
    P.CornerRadiusPx = Radius;
    P.Gradient       = Direction;
    P.PrimaryColor   = StartColor;
    P.SecondaryColor = EndColor;
    ModularGaugeComponents::AppendRoundedPanel(Buf, P);
}

void AppendCircleShape(
    InstrumentPrimitiveBuffer& Buf,
    float                      Cx,
    float                      Cy,
    float                      DiameterPx,
    RgbaColor                  FillColor,
    RgbaColor                  BorderColor   = {},
    float                      BorderWidthPx = 0.0f,
    float                      GlareRadiusPx = 0.0f)
{
    AppendPanelRect(Buf, Cx, Cy, DiameterPx, DiameterPx, 0.5f * DiameterPx, FillColor, BorderColor, BorderWidthPx, GlareRadiusPx);
}

void AppendSheetSprite(
    InstrumentPrimitiveBuffer& Buf,
    VisualSubrectId            SubrectId,
    float                      Cx,
    float                      Cy,
    float                      W,
    float                      H,
    float                      RadiusPx        = 0.0f,
    bool                       TransparentCut  = true,
    RgbaColor                  TintColor       = { 1.0f, 1.0f, 1.0f, 1.0f },
    float                      VignetteStrength = 0.0f,
    float                      RotationRad     = 0.0f)
{
    const NormalizedUvRect Uv = FrontierOsVisualSheet::QuerySubrect(SubrectId);
    ModularGaugeComponents::AppendAuxiliarySubrectRegion(
        Buf, Cx, Cy, W, H, RadiusPx,
        Uv.U0, Uv.V0TopDown, Uv.U1, Uv.V1TopDown,
        TransparentCut, true, VignetteStrength, TintColor, RotationRad);
}

void AppendTextLeft(
    InstrumentPrimitiveBuffer&     Buf,
    const ProceduralTypefaceSheet& Typeface,
    std::string_view               Text,
    float                          X,
    float                          Cy,
    float                          HeightPx,
    RgbaColor                      Color,
    bool                           SemiBold    = false,
    bool                           ThinDisplay = false)
{
    ModularGaugeComponents::AppendCharacterRun(
        Buf, Typeface, Text, X, Cy, HeightPx, Color,
        TextHorizontalAlign::Left, SemiBold ? 0.8f : 0.6f, SemiBold ? 0.028f : 0.0f,
        0.0f, Color, 1.0f, ThinDisplay);
}

void AppendTextCenter(
    InstrumentPrimitiveBuffer&     Buf,
    const ProceduralTypefaceSheet& Typeface,
    std::string_view               Text,
    float                          Cx,
    float                          Cy,
    float                          HeightPx,
    RgbaColor                      Color,
    bool                           SemiBold    = false,
    bool                           ThinDisplay = false)
{
    ModularGaugeComponents::AppendCharacterRun(
        Buf, Typeface, Text, Cx, Cy, HeightPx, Color,
        TextHorizontalAlign::Center, SemiBold ? 0.8f : 0.6f, SemiBold ? 0.028f : 0.0f,
        0.0f, Color, 1.0f, ThinDisplay);
}

void AppendTextRight(
    InstrumentPrimitiveBuffer&     Buf,
    const ProceduralTypefaceSheet& Typeface,
    std::string_view               Text,
    float                          RightX,
    float                          Cy,
    float                          HeightPx,
    RgbaColor                      Color,
    bool                           SemiBold    = false,
    bool                           ThinDisplay = false)
{
    ModularGaugeComponents::AppendCharacterRun(
        Buf, Typeface, Text, RightX, Cy, HeightPx, Color,
        TextHorizontalAlign::Right, SemiBold ? 0.8f : 0.6f, SemiBold ? 0.028f : 0.0f,
        0.0f, Color, 1.0f, ThinDisplay);
}

void AppendHoverableCapsule(
    InstrumentPrimitiveBuffer&          Buf,
    std::vector<FrontierOsTouchTarget>& Targets,
    const ProceduralTypefaceSheet&      Typeface,
    const OsVisualTheme&                Theme,
    FrontierOsTouchCommand              Command,
    uint16_t                            Payload,
    float                               Cx,
    float                               Cy,
    float                               W,
    float                               H,
    std::string_view                    Label,
    bool                                Active,
    bool                                Hovered,
    float                               FontPx = 11.5f)
{
    RgbaColor Fill   = Active ? Theme.CtaSurface : (Hovered ? Theme.Surface3 : Theme.Surface2);
    RgbaColor Border = Active ? Theme.CtaSurface : (Hovered ? WithAlpha(Theme.Accent, 0.7f) : Theme.HairlineEdge);
    RgbaColor Ink    = Active ? Theme.CtaInk : Theme.InkPrimary;
    AppendPanelRect(Buf, Cx, Cy, W, H, 0.5f * H, Fill, Border, 1.0f);
    AppendTextCenter(Buf, Typeface, Label, Cx, Cy, FontPx, Ink, Active);
    PushTouchBox(Targets, Command, Payload, Cx, Cy, W, H);
}

//------------------------------------------------------------------------------------------------------------------------
//                                                CATALOGS & METADATA
//------------------------------------------------------------------------------------------------------------------------

struct LauncherAppEntry
{
    const char*        Label;
    VisualSubrectId    Icon;
    FrontierOsScreenId Screen;
};

constexpr std::array<LauncherAppEntry, 15u> kLauncherApps {{
    { "Tune",        VisualSubrectId::IconConfigurator, FrontierOsScreenId::ConfiguratorApp },
    { "Paint",       VisualSubrectId::IconPaint,        FrontierOsScreenId::PaintApp },
    { "Lighting",    VisualSubrectId::IconLighting,     FrontierOsScreenId::LightingApp },
    { "Telemetry",   VisualSubrectId::IconTelemetry,    FrontierOsScreenId::TelemetryApp },
    { "Team Radio",  VisualSubrectId::IconRadio,        FrontierOsScreenId::TeamRadioApp },
    { "Gallery",     VisualSubrectId::IconGallery,      FrontierOsScreenId::GalleryApp },
    { "Marketplace", VisualSubrectId::IconMarketplace,  FrontierOsScreenId::MarketplaceApp },
    { "Settings",    VisualSubrectId::IconSettings,     FrontierOsScreenId::SettingsApp },
    { "Cockpit",     VisualSubrectId::IconCockpit,      FrontierOsScreenId::CockpitApp },
    { "Messages",    VisualSubrectId::IconMessages,     FrontierOsScreenId::MessagesApp },
    { "Exchange",    VisualSubrectId::IconExchange,     FrontierOsScreenId::ExchangeApp },
    { "Energy",      VisualSubrectId::IconEnergy,       FrontierOsScreenId::EnergyApp },
    { "Connect",     VisualSubrectId::IconConnect,      FrontierOsScreenId::ConnectApp },
    { "Wallet",      VisualSubrectId::IconWallet,       FrontierOsScreenId::WalletApp },
    { "Magazines",   VisualSubrectId::IconMagazines,    FrontierOsScreenId::MagazinesApp },
}};

// Drawer order matching FrontierOS screenshots (`03_drawer.png`): Marketplace, Tune, Paint, Team Radio, Settings, Gallery, Cockpit...
constexpr std::array<uint8_t, 15u> kDrawerOrder {{
    6u, 0u, 1u, 4u, 7u, 5u, 8u,
    9u, 10u, 11u, 12u, 13u, 2u, 3u,
    14u
}};

constexpr std::array<RgbaColor, 20u> kPaintSwatches {{
    RgbaColor{ 0.94f, 0.95f, 0.96f, 1.0f }, RgbaColor{ 0.72f, 0.75f, 0.80f, 1.0f },
    RgbaColor{ 0.36f, 0.39f, 0.44f, 1.0f }, RgbaColor{ 0.14f, 0.15f, 0.18f, 1.0f },
    RgbaColor{ 0.88f, 0.14f, 0.20f, 1.0f }, RgbaColor{ 0.96f, 0.44f, 0.12f, 1.0f },
    RgbaColor{ 0.98f, 0.78f, 0.18f, 1.0f }, RgbaColor{ 0.56f, 0.78f, 0.22f, 1.0f },
    RgbaColor{ 0.12f, 0.52f, 0.28f, 1.0f }, RgbaColor{ 0.10f, 0.68f, 0.62f, 1.0f },
    RgbaColor{ 0.16f, 0.52f, 0.96f, 1.0f }, RgbaColor{ 0.12f, 0.28f, 0.68f, 1.0f },
    RgbaColor{ 0.42f, 0.34f, 0.92f, 1.0f }, RgbaColor{ 0.68f, 0.22f, 0.76f, 1.0f },
    RgbaColor{ 0.92f, 0.28f, 0.58f, 1.0f }, RgbaColor{ 0.82f, 0.54f, 0.26f, 1.0f },
    RgbaColor{ 0.54f, 0.36f, 0.20f, 1.0f }, RgbaColor{ 0.62f, 0.78f, 0.88f, 1.0f },
    RgbaColor{ 0.24f, 0.36f, 0.34f, 1.0f }, RgbaColor{ 0.48f, 0.10f, 0.16f, 1.0f },
}};

struct PaintLiveryProfile
{
    const char* Name;
    const char* Tag;
    RgbaColor   Body;
    RgbaColor   Roof;
    RgbaColor   Accent;
    RgbaColor   Rims;
    RgbaColor   Caliper;
};

constexpr std::array<PaintLiveryProfile, 14u> kPaintLiveries {{
    { "Glacier Silver",  "Factory", RgbaColor{0.82f,0.85f,0.89f,1.0f}, RgbaColor{0.11f,0.12f,0.14f,1.0f}, RgbaColor{0.24f,0.57f,1.00f,1.0f}, RgbaColor{0.78f,0.80f,0.84f,1.0f}, RgbaColor{0.92f,0.20f,0.24f,1.0f} },
    { "Signal Red",      "Factory", RgbaColor{0.86f,0.14f,0.19f,1.0f}, RgbaColor{0.10f,0.10f,0.12f,1.0f}, RgbaColor{0.94f,0.94f,0.95f,1.0f}, RgbaColor{0.22f,0.24f,0.28f,1.0f}, RgbaColor{0.98f,0.78f,0.18f,1.0f} },
    { "Cobalt Blue",     "Factory", RgbaColor{0.16f,0.44f,0.92f,1.0f}, RgbaColor{0.14f,0.15f,0.18f,1.0f}, RgbaColor{0.10f,0.84f,0.91f,1.0f}, RgbaColor{0.84f,0.86f,0.90f,1.0f}, RgbaColor{0.96f,0.44f,0.12f,1.0f} },
    { "British Green",   "Factory", RgbaColor{0.10f,0.34f,0.21f,1.0f}, RgbaColor{0.10f,0.28f,0.18f,1.0f}, RgbaColor{0.84f,0.68f,0.34f,1.0f}, RgbaColor{0.76f,0.70f,0.52f,1.0f}, RgbaColor{0.88f,0.18f,0.22f,1.0f} },
    { "Racing Yellow",   "Factory", RgbaColor{0.96f,0.76f,0.14f,1.0f}, RgbaColor{0.11f,0.11f,0.13f,1.0f}, RgbaColor{0.11f,0.11f,0.13f,1.0f}, RgbaColor{0.18f,0.19f,0.22f,1.0f}, RgbaColor{0.94f,0.20f,0.24f,1.0f} },
    { "Tarmac Satin",    "Owned",   RgbaColor{0.22f,0.24f,0.28f,1.0f}, RgbaColor{0.12f,0.13f,0.16f,1.0f}, RgbaColor{0.24f,0.86f,0.52f,1.0f}, RgbaColor{0.16f,0.17f,0.20f,1.0f}, RgbaColor{0.24f,0.86f,0.52f,1.0f} },
    { "Sunset Drift",    "Owned",   RgbaColor{0.92f,0.38f,0.16f,1.0f}, RgbaColor{0.16f,0.12f,0.16f,1.0f}, RgbaColor{0.98f,0.78f,0.22f,1.0f}, RgbaColor{0.20f,0.20f,0.24f,1.0f}, RgbaColor{0.96f,0.32f,0.16f,1.0f} },
    { "Stealth Matte",   "Garage",  RgbaColor{0.10f,0.11f,0.13f,1.0f}, RgbaColor{0.08f,0.09f,0.10f,1.0f}, RgbaColor{0.96f,0.24f,0.32f,1.0f}, RgbaColor{0.12f,0.13f,0.15f,1.0f}, RgbaColor{0.96f,0.24f,0.32f,1.0f} },
    { "Frost Mint",      "Garage",  RgbaColor{0.58f,0.88f,0.80f,1.0f}, RgbaColor{0.12f,0.14f,0.16f,1.0f}, RgbaColor{0.12f,0.14f,0.16f,1.0f}, RgbaColor{0.88f,0.90f,0.94f,1.0f}, RgbaColor{0.10f,0.68f,0.62f,1.0f} },
    { "Copper Gold",     "Factory", RgbaColor{0.74f,0.46f,0.24f,1.0f}, RgbaColor{0.13f,0.12f,0.12f,1.0f}, RgbaColor{0.92f,0.84f,0.68f,1.0f}, RgbaColor{0.22f,0.20f,0.19f,1.0f}, RgbaColor{0.88f,0.24f,0.20f,1.0f} },
    { "Violet Dusk",     "Owned",   RgbaColor{0.44f,0.34f,0.88f,1.0f}, RgbaColor{0.11f,0.10f,0.16f,1.0f}, RgbaColor{0.10f,0.84f,0.91f,1.0f}, RgbaColor{0.76f,0.78f,0.86f,1.0f}, RgbaColor{0.56f,0.49f,1.00f,1.0f} },
    { "Arctic Chalk",    "Factory", RgbaColor{0.86f,0.85f,0.82f,1.0f}, RgbaColor{0.14f,0.14f,0.15f,1.0f}, RgbaColor{0.94f,0.24f,0.28f,1.0f}, RgbaColor{0.18f,0.18f,0.20f,1.0f}, RgbaColor{0.94f,0.24f,0.28f,1.0f} },
    { "Sapphire Pearl",  "Garage",  RgbaColor{0.14f,0.24f,0.58f,1.0f}, RgbaColor{0.10f,0.16f,0.40f,1.0f}, RgbaColor{0.88f,0.92f,1.00f,1.0f}, RgbaColor{0.82f,0.84f,0.88f,1.0f}, RgbaColor{0.98f,0.78f,0.18f,1.0f} },
    { "Canyon Terracotta","Garage", RgbaColor{0.72f,0.30f,0.22f,1.0f}, RgbaColor{0.14f,0.12f,0.12f,1.0f}, RgbaColor{0.92f,0.80f,0.62f,1.0f}, RgbaColor{0.24f,0.22f,0.20f,1.0f}, RgbaColor{0.96f,0.44f,0.12f,1.0f} },
}};

//------------------------------------------------------------------------------------------------------------------------
//                                         PERSISTENT CHROME (STATUS + NAV)
//------------------------------------------------------------------------------------------------------------------------

void EncodeStatusStrip(
    InstrumentPrimitiveBuffer&          Buf,
    std::vector<FrontierOsTouchTarget>& Targets,
    const ProceduralTypefaceSheet&      Typeface,
    const OsVisualTheme&                Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    // Subtle dark scrim on wallpaper screens; solid blended strip inside apps
    const bool OverlayMode = (Cfg.ActiveScreen == FrontierOsScreenId::LockScreen ||
                              Cfg.ActiveScreen == FrontierOsScreenId::HomeScreen);
    if (!OverlayMode)
    {
        AppendPanelRect(Buf, 640.0f, 18.0f, 1280.0f, 36.0f, 0.0f, WithAlpha(Theme.BackdropOuter, 0.92f));
    }

    // Left: compact time + mic active indicator dot
    AppendTextLeft(Buf, Typeface, Cfg.ClockSecondsVisible ? "23:27:40" : "23:27", 24.0f, 18.0f, 13.0f, Theme.InkPrimary, true);
    if (!Cfg.RadioMicMuted)
    {
        AppendCircleShape(Buf, Cfg.ClockSecondsVisible ? 98.0f : 76.0f, 18.0f, 7.0f,
                          Cfg.RadioTransmitting ? Theme.AlertCrimson : Theme.OkGreen);
    }

    // Center subtle shade pull bar
    AppendPanelRect(Buf, 640.0f, 9.0f, 44.0f, 3.5f, 1.75f, WithAlpha(Theme.InkPrimary, 0.24f));
    PushTouchBox(Targets, FrontierOsTouchCommand::ToggleShade, 0u, 640.0f, 18.0f, 260.0f, 36.0f);

    // Right: signal bars + battery percentage + capsule gauge
    const float SigX = 1168.0f;
    for (int B = 0; B < 4; ++B)
    {
        const float Bh = 4.0f + static_cast<float>(B) * 2.5f;
        const bool Lit = Cfg.WifiEnabled && (B < 3);
        AppendPanelRect(Buf, SigX + static_cast<float>(B) * 5.0f, 22.0f - 0.5f * Bh, 3.0f, Bh, 1.0f,
                        Lit ? Theme.InkPrimary : Theme.InkMuted);
    }

    char BatBuf[16] {};
    const int BatPct = static_cast<int>(std::lround(std::clamp(Cfg.BatteryFraction01, 0.0f, 1.0f) * 100.0f));
    std::snprintf(BatBuf, sizeof(BatBuf), "%d%%", BatPct);
    AppendTextRight(Buf, Typeface, BatBuf, 1230.0f, 18.0f, 12.0f, Theme.InkPrimary);
    AppendPanelRect(Buf, 1246.0f, 18.0f, 22.0f, 11.0f, 3.0f, WithAlpha(Theme.InkPrimary, 0.14f), WithAlpha(Theme.InkPrimary, 0.55f), 1.0f);
    const float FillW = std::max(2.0f, 18.0f * std::clamp(Cfg.BatteryFraction01, 0.0f, 1.0f));
    AppendPanelRect(Buf, 1237.0f + 0.5f * FillW, 18.0f, FillW, 7.0f, 1.5f,
                    BatPct <= 18 ? Theme.AlertCrimson : (Cfg.ChargingActive ? Theme.OkGreen : Theme.InkPrimary));
}

void EncodeBottomCapsuleBar(
    InstrumentPrimitiveBuffer&          Buf,
    std::vector<FrontierOsTouchTarget>& Targets,
    const ProceduralTypefaceSheet&      Typeface,
    const OsVisualTheme&                Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    if (Cfg.ActiveScreen == FrontierOsScreenId::LockScreen)
    {
        return;
    }

    const float NavCy = 682.0f;
    // Center capsule (#18191c + hairline border)
    AppendPanelRect(Buf, 640.0f, NavCy, 232.0f, 46.0f, 23.0f,
                    Theme.DayLightMode ? RgbaColor{0.92f,0.93f,0.95f,0.96f} : RgbaColor{0.094f,0.098f,0.110f,0.94f},
                    Theme.HairlineEdge, 1.0f);

    // Primary white capsule: opens Drawer on HomeScreen, returns Home everywhere else
    const bool HomeScreenActive = (Cfg.ActiveScreen == FrontierOsScreenId::HomeScreen);
    AppendPanelRect(Buf, 588.0f, NavCy, 108.0f, 34.0f, 17.0f, Theme.CtaSurface);
    AppendTextCenter(Buf, Typeface, HomeScreenActive ? "Apps" : "Home", 588.0f, NavCy, 12.0f, Theme.CtaInk, true);
    PushTouchBox(Targets, HomeScreenActive ? FrontierOsTouchCommand::ToggleDrawer : FrontierOsTouchCommand::NavigateHome, 0u,
                 588.0f, NavCy, 108.0f, 36.0f);

    // Radio quick button
    const bool RadioHot = (Cfg.ActiveScreen == FrontierOsScreenId::TeamRadioApp) || Cfg.RadioTransmitting;
    AppendCircleShape(Buf, 672.0f, NavCy, 34.0f, RadioHot ? Theme.Accent : Theme.Surface2, Theme.HairlineEdge, 1.0f);
    AppendTextCenter(Buf, Typeface, "MIC", 672.0f, NavCy, 9.5f, RadioHot ? Theme.CtaInk : Theme.InkPrimary, true);
    PushTouchBox(Targets, FrontierOsTouchCommand::OpenApplication,
                 static_cast<uint16_t>(FrontierOsScreenId::TeamRadioApp) - static_cast<uint16_t>(FrontierOsScreenId::ConfiguratorApp),
                 672.0f, NavCy, 36.0f, 36.0f);

    // Shade quick button
    const bool ShadeHot = (Cfg.ActiveScreen == FrontierOsScreenId::QuickShade);
    AppendCircleShape(Buf, 720.0f, NavCy, 34.0f, ShadeHot ? Theme.Accent : Theme.Surface2, Theme.HairlineEdge, 1.0f);
    AppendTextCenter(Buf, Typeface, "QS", 720.0f, NavCy, 9.5f, ShadeHot ? Theme.CtaInk : Theme.InkPrimary, true);
    PushTouchBox(Targets, FrontierOsTouchCommand::ToggleShade, 0u, 720.0f, NavCy, 36.0f, 36.0f);
}

void EncodeApplicationBar(
    InstrumentPrimitiveBuffer&          Buf,
    std::vector<FrontierOsTouchTarget>& Targets,
    const ProceduralTypefaceSheet&      Typeface,
    const OsVisualTheme&                Theme,
    std::string_view                    AppTitle,
    std::string_view                    RightChipText = "")
{
    const float BarCy = 61.0f;
    AppendPanelRect(Buf, 640.0f, BarCy, 1280.0f, 44.0f, 0.0f, Theme.BackdropApp, Theme.HairlineEdge, 0.0f);
    AppendPanelRect(Buf, 640.0f, 83.0f, 1280.0f, 1.0f, 0.0f, Theme.HairlineEdge);

    // Back chevron circle button
    AppendCircleShape(Buf, 42.0f, BarCy, 32.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
    ModularGaugeComponents::AppendChevronSignal(Buf, 41.0f, BarCy, 6.0f, 1.4f, 4.0f, 3.14159265f, 0.0f, Theme.InkPrimary);
    PushTouchBox(Targets, FrontierOsTouchCommand::NavigateBack, 0u, 42.0f, BarCy, 38.0f, 38.0f);

    AppendTextLeft(Buf, Typeface, AppTitle, 70.0f, BarCy, 18.0f, Theme.InkPrimary, true);

    if (!RightChipText.empty())
    {
        const float W = std::max(96.0f, ModularGaugeComponents::MeasureCharacterRunWidth(Typeface, RightChipText, 11.5f) + 28.0f);
        AppendPanelRect(Buf, 1256.0f - 0.5f * W, BarCy, W, 28.0f, 14.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
        AppendTextCenter(Buf, Typeface, RightChipText, 1256.0f - 0.5f * W, BarCy, 11.5f, Theme.InkSecondary, true);
    }
}

void EncodeWallpaperBackdrop(
    InstrumentPrimitiveBuffer&            Buf,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg,
    uint8_t                               WallpaperIndex,
    float                                 DimOverlayAlpha)
{
    AppendPanelRect(Buf, 640.0f, 360.0f, 1280.0f, 720.0f, 0.0f, Theme.BackdropOuter);

    if (WallpaperIndex < 8u)
    {
        const VisualSubrectId PhotoId = static_cast<VisualSubrectId>(
            static_cast<uint8_t>(VisualSubrectId::GalleryPhoto0) + WallpaperIndex);
        AppendSheetSprite(Buf, PhotoId, 640.0f, 360.0f, 1280.0f, 720.0f, 0.0f, false, { 1.0f, 1.0f, 1.0f, 1.0f });
        AppendPanelRect(Buf, 640.0f, 360.0f, 1280.0f, 720.0f, 0.0f, { 0.03f, 0.035f, 0.045f, DimOverlayAlpha });
    }
    else
    {
        // Live 3D Controlled Integrator bay centered cleanly with seamless soft vignette on all 4 sides
        AppendSheetSprite(Buf, VisualSubrectId::DynamicViewportSlot, 640.0f, 496.0f, 680.0f, 366.0f,
                          0.0f, false, { 1.0f, 1.0f, 1.0f, 1.0f }, 0.35f);
        AppendGradientRect(Buf, 640.0f, 344.0f, 700.0f, 76.0f, 0.0f, BoxGradientDirection::VerticalLinear,
                           Theme.BackdropOuter, WithAlpha(Theme.BackdropOuter, 0.0f));
        AppendGradientRect(Buf, 640.0f, 648.0f, 700.0f, 76.0f, 0.0f, BoxGradientDirection::VerticalLinear,
                           WithAlpha(Theme.BackdropOuter, 0.0f), Theme.BackdropOuter);
        AppendGradientRect(Buf, 336.0f, 496.0f, 80.0f, 380.0f, 0.0f, BoxGradientDirection::HorizontalLinear,
                           Theme.BackdropOuter, WithAlpha(Theme.BackdropOuter, 0.0f));
        AppendGradientRect(Buf, 944.0f, 496.0f, 80.0f, 380.0f, 0.0f, BoxGradientDirection::HorizontalLinear,
                           WithAlpha(Theme.BackdropOuter, 0.0f), Theme.BackdropOuter);
        if (DimOverlayAlpha > 0.05f)
        {
            AppendPanelRect(Buf, 640.0f, 360.0f, 1280.0f, 720.0f, 0.0f, WithAlpha(Theme.BackdropOuter, DimOverlayAlpha));
        }
    }
    (void)Cfg;
}

//------------------------------------------------------------------------------------------------------------------------
//                                           LOCK / HOME / DRAWER / SHADE
//------------------------------------------------------------------------------------------------------------------------

void EncodeLockScreen(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const VehicleInstrumentReading&       Reading,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeWallpaperBackdrop(Buf, Theme, Cfg, Cfg.LockWallpaperIndex, 0.25f);

    // Giant Outfit-Thin lock clock
    AppendTextCenter(Buf, Typeface, "23:27", 640.0f, 206.0f, 148.0f, Theme.InkPrimary, false, true);
    AppendTextCenter(Buf, Typeface, "Thursday 10 December", 640.0f, 298.0f, 17.5f, Theme.InkSecondary);

    // 4 telemetry chips
    char BatTxt[16] {}, RngTxt[24] {};
    std::snprintf(BatTxt, sizeof(BatTxt), "%d%%", static_cast<int>(std::lround(Cfg.BatteryFraction01 * 100.0f)));
    std::snprintf(RngTxt, sizeof(RngTxt), "%d km", static_cast<int>(std::lround(std::max(376.0f, Reading.EstimatedRangeKm))));
    const std::array<const char*, 4u> Chips {{ BatTxt, RngTxt, "24°C", "AWD" }};
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        const float Cx = 482.0f + static_cast<float>(I) * 105.0f;
        AppendPanelRect(Buf, Cx, 344.0f, 92.0f, 30.0f, 15.0f, WithAlpha(Theme.Surface2, 0.85f), Theme.HairlineEdge, 1.0f);
        AppendTextCenter(Buf, Typeface, Chips[I], Cx, 344.0f, 12.0f, Theme.InkPrimary);
    }

    // Bottom unlock prompt capsule (tapping anywhere on lock screen unlocks cleanly)
    AppendPanelRect(Buf, 640.0f, 650.0f, 286.0f, 38.0f, 19.0f, WithAlpha(Theme.Surface2, 0.88f), Theme.HairlineEdge, 1.0f);
    AppendTextCenter(Buf, Typeface, "Tap or swipe up to unlock", 640.0f, 650.0f, 12.0f, Theme.InkPrimary);
    PushTouchBox(Targets, FrontierOsTouchCommand::UnlockScreen, 0u, 640.0f, 360.0f, 1280.0f, 720.0f);
}

void EncodeHomeScreen(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const VehicleInstrumentReading&       Reading,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeWallpaperBackdrop(Buf, Theme, Cfg, Cfg.HomeWallpaperIndex, 0.10f);

    // Big Outfit-Thin home clock + date + vehicle status strip
    AppendTextCenter(Buf, Typeface, "23:27", 640.0f, 140.0f, 136.0f, Theme.InkPrimary, false, true);
    AppendTextCenter(Buf, Typeface, "Thursday 10 December", 640.0f, 224.0f, 16.5f, Theme.InkSecondary);

    char StatusLine[96] {};
    std::snprintf(StatusLine, sizeof(StatusLine), "%d%%  ·  %d km  ·  24°C  ·  %s",
                  static_cast<int>(std::lround(Cfg.BatteryFraction01 * 100.0f)),
                  static_cast<int>(std::lround(std::max(376.0f, Reading.EstimatedRangeKm))),
                  Cfg.TuneProfileIndex == 0u ? "STREET" : (Cfg.TuneProfileIndex == 1u ? "SPORT" : (Cfg.TuneProfileIndex == 2u ? "DRIFT" : "RALLY")));
    AppendTextCenter(Buf, Typeface, StatusLine, 640.0f, 260.0f, 13.0f, Theme.InkMuted);

    // Quick side dock shortcuts (5 favorite apps centered gently above navbar, plus showroom tap target)
    static constexpr std::array<uint8_t, 5u> kQuickRow {{ 0u, 1u, 3u, 8u, 11u }};
    for (uint32_t I = 0u; I < kQuickRow.size(); ++I)
    {
        const uint8_t AppIdx = kQuickRow[I];
        const auto& Entry      = kLauncherApps[AppIdx];
        const uint16_t Payload = static_cast<uint16_t>(Entry.Screen) -
                                 static_cast<uint16_t>(FrontierOsScreenId::ConfiguratorApp);
        const float Cx       = 1060.0f + (static_cast<float>(I % 2u) * 86.0f);
        const float Cy       = 236.0f + static_cast<float>(I / 2u) * 94.0f;
        AppendPanelRect(Buf, Cx, Cy, 72.0f, 82.0f, 18.0f, WithAlpha(Theme.Surface1, 0.72f), Theme.HairlineEdge, 1.0f);
        AppendSheetSprite(Buf, Entry.Icon, Cx, Cy - 10.0f, 44.0f, 44.0f, 22.0f, true);
        AppendTextCenter(Buf, Typeface, Entry.Label, Cx, Cy + 24.0f, 10.5f, Theme.InkPrimary);
        PushTouchBox(Targets, FrontierOsTouchCommand::OpenApplication, Payload, Cx, Cy, 76.0f, 84.0f);
    }

    // Left quick telemetry summary tile
    AppendPanelRect(Buf, 168.0f, 540.0f, 264.0f, 128.0f, 22.0f, WithAlpha(Theme.Surface1, 0.78f), Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Controlled Integrator", 54.0f, 498.0f, 13.5f, Theme.InkPrimary, true);
    AppendTextLeft(Buf, Typeface, "500 kW  ·  AWD  ·  Carbon", 54.0f, 520.0f, 11.0f, Theme.InkSecondary);
    AppendTextLeft(Buf, Typeface, "Press Apps or swipe for 15 tools", 54.0f, 544.0f, 10.5f, Theme.InkMuted);
    constexpr uint16_t kTunePayload =
        static_cast<uint16_t>(FrontierOsScreenId::ConfiguratorApp) - static_cast<uint16_t>(FrontierOsScreenId::ConfiguratorApp);
    constexpr uint16_t kEnergyPayload =
        static_cast<uint16_t>(FrontierOsScreenId::EnergyApp) - static_cast<uint16_t>(FrontierOsScreenId::ConfiguratorApp);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::OpenApplication, kTunePayload,
                           108.0f, 578.0f, 96.0f, 28.0f, "Tune", false, false, 11.0f);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::OpenApplication, kEnergyPayload,
                           224.0f, 578.0f, 96.0f, 28.0f, "Energy", false, false, 11.0f);
}

void EncodeAppDrawer(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeWallpaperBackdrop(Buf, Theme, Cfg, Cfg.HomeWallpaperIndex, 0.86f);

    // Search capsule
    AppendPanelRect(Buf, 640.0f, 76.0f, 316.0f, 40.0f, 20.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Search 15 Frontier apps...", 514.0f, 76.0f, 12.5f, Theme.InkMuted);

    // 7-column x 3-row crisp icon grid (matches 03_drawer.png)
    const float StartX = 190.0f;
    const float PitchX = 150.0f;
    const float StartY = 178.0f;
    const float PitchY = 148.0f;

    for (uint32_t Slot = 0u; Slot < kDrawerOrder.size(); ++Slot)
    {
        const uint8_t  AppIdx     = kDrawerOrder[Slot];
        const auto&    App        = kLauncherApps[AppIdx];
        const uint16_t AppPayload = static_cast<uint16_t>(App.Screen) -
                                    static_cast<uint16_t>(FrontierOsScreenId::ConfiguratorApp);
        const uint32_t Col   = Slot % 7u;
        const uint32_t Row   = Slot / 7u;
        const float Cx       = StartX + static_cast<float>(Col) * PitchX;
        const float Cy       = StartY + static_cast<float>(Row) * PitchY;

        const bool Hovered = (Cfg.HoveredCommand == FrontierOsTouchCommand::OpenApplication &&
                              Cfg.HoveredPayload == AppPayload);
        if (Hovered)
        {
            AppendPanelRect(Buf, Cx, Cy + 12.0f, 108.0f, 116.0f, 22.0f, Theme.Surface2, WithAlpha(Theme.Accent, 0.55f), 1.0f);
        }

        AppendSheetSprite(Buf, App.Icon, Cx, Cy, 68.0f, 68.0f, 34.0f, true);
        AppendTextCenter(Buf, Typeface, App.Label, Cx, Cy + 50.0f, 12.5f, Theme.InkPrimary, Hovered);
        PushTouchBox(Targets, FrontierOsTouchCommand::OpenApplication, AppPayload, Cx, Cy + 10.0f, 118.0f, 120.0f);
    }
}

void EncodeQuickShade(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const VehicleInstrumentReading&       Reading,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeWallpaperBackdrop(Buf, Theme, Cfg, Cfg.HomeWallpaperIndex, 0.88f);

    // Left column (clock + 4x3 quick toggles + 2 sliders + 4 stat tiles)
    AppendTextLeft(Buf, Typeface, "23:27", 36.0f, 88.0f, 66.0f, Theme.InkPrimary, false, true);
    AppendTextLeft(Buf, Typeface, "Thursday 10 December", 38.0f, 134.0f, 13.5f, Theme.InkSecondary);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::LockDevice, 0u,
                           650.0f, 92.0f, 92.0f, 32.0f, "Lock", false, false, 11.5f);

    struct ShadeTileMeta { const char* Title; const char* Sub; bool On; };
    const std::array<ShadeTileMeta, 12u> Tiles {{
        { "Wi-Fi",       "Frontier-5G",  Cfg.WifiEnabled },
        { "Bluetooth",   "Helmet Pro",   Cfg.BluetoothEnabled },
        { "Cellular",    "5G Ultra",     Cfg.CellularEnabled },
        { "Location",    "GNSS RTK",     Cfg.LocationEnabled },
        { "Headlamps",   "Matrix LED",   Cfg.HeadlampsEnabled },
        { "Underglow",   "Studio Cyan",  Cfg.UnderglowEnabled },
        { "Silent",      "Cabin Mute",   Cfg.SilentEnabled },
        { "Eco Dim",     "Power Save",   Cfg.EcoDimEnabled },
        { "Night Light", "Warm 3800K",   Cfg.NightLightEnabled },
        { "Auto-save",   "Sync Active",  Cfg.AutoSaveEnabled },
        { "Lock Screen", "Sleep Now",    false },
        { "Screensaver", Cfg.ScreensaverEnabled ? "Active" : "Standby", Cfg.ScreensaverEnabled },
    }};

    for (uint32_t I = 0u; I < 12u; ++I)
    {
        const uint32_t C = I % 4u;
        const uint32_t R = I / 4u;
        const float W = 160.0f, H = 72.0f;
        const float Cx = 36.0f + static_cast<float>(C) * 170.0f + 0.5f * W;
        const float Cy = 170.0f + static_cast<float>(R) * 82.0f + 0.5f * H;
        const bool Active = Tiles[I].On;
        AppendPanelRect(Buf, Cx, Cy, W, H, 16.0f,
                        Active ? Theme.Accent : Theme.Surface2, Theme.HairlineEdge, 1.0f);
        AppendTextLeft(Buf, Typeface, Tiles[I].Title, Cx - 0.5f * W + 14.0f, Cy - 10.0f, 12.5f,
                       Active ? Theme.CtaInk : Theme.InkPrimary, true);
        AppendTextLeft(Buf, Typeface, Tiles[I].Sub, Cx - 0.5f * W + 14.0f, Cy + 12.0f, 10.5f,
                       Active ? WithAlpha(Theme.CtaInk, 0.8f) : Theme.InkSecondary);
        PushTouchBox(Targets, FrontierOsTouchCommand::ToggleShadeTile, static_cast<uint16_t>(I), Cx, Cy, W, H);
    }

    // Sliders: Brightness & Volume
    auto RenderSlider = [&](float Cy, const char* Name, float Val01, FrontierOsTouchCommand Cmd)
    {
        const float X0 = 36.0f, W = 670.0f, H = 32.0f;
        AppendPanelRect(Buf, X0 + 0.5f * W, Cy, W, H, 16.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
        const float FillW = std::max(34.0f, W * std::clamp(Val01, 0.0f, 1.0f));
        AppendPanelRect(Buf, X0 + 0.5f * FillW, Cy, FillW, H, 16.0f, Theme.Surface3);
        AppendCircleShape(Buf, X0 + FillW - 16.0f, Cy, 24.0f, Theme.CtaSurface);
        char TextBuf[40] {};
        std::snprintf(TextBuf, sizeof(TextBuf), "%s  %d%%", Name, static_cast<int>(std::lround(Val01 * 100.0f)));
        AppendTextLeft(Buf, Typeface, TextBuf, X0 + 16.0f, Cy, 12.0f, Theme.InkPrimary, true);
        PushTouchBox(Targets, Cmd, 0u, X0 + 0.5f * W, Cy, W, H);
    };
    RenderSlider(438.0f, "Brightness", Cfg.Brightness01, FrontierOsTouchCommand::SetShadeBrightness);
    RenderSlider(480.0f, "Volume", Cfg.Volume01, FrontierOsTouchCommand::SetShadeVolume);

    // 4 Bottom telemetry tiles
    const std::array<std::pair<const char*, const char*>, 4u> Stats {{
        { "82%",    "Charge" },
        { "376 km", "Range" },
        { "24°C",   "Ambient" },
        { Cfg.TuneProfileIndex == 1u ? "SPORT" : "STREET", "Drive Mode" },
    }};
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        const float W = 160.0f, H = 96.0f;
        const float Cx = 36.0f + static_cast<float>(I) * 170.0f + 0.5f * W;
        const float Cy = 582.0f;
        AppendPanelRect(Buf, Cx, Cy, W, H, 16.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
        AppendTextLeft(Buf, Typeface, Stats[I].first, Cx - 0.5f * W + 14.0f, Cy - 12.0f, 22.0f, Theme.InkPrimary, false, I < 2u);
        AppendTextLeft(Buf, Typeface, Stats[I].second, Cx - 0.5f * W + 14.0f, Cy + 20.0f, 11.0f, Theme.InkMuted);
    }

    // Right column: Notifications panel
    AppendPanelRect(Buf, 990.0f, 356.0f, 514.0f, 578.0f, 22.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Notifications", 756.0f, 94.0f, 17.0f, Theme.InkPrimary, true);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::ClearNotifications, 0u,
                           1184.0f, 94.0f, 88.0f, 28.0f, "Clear all", false, false, 11.0f);

    if (Cfg.NotificationsCleared)
    {
        AppendTextCenter(Buf, Typeface, "All caught up", 990.0f, 356.0f, 14.0f, Theme.InkMuted);
    }
    else
    {
        struct NotifLine { const char* App; const char* Title; const char* Body; const char* Time; RgbaColor Dot; };
        const std::array<NotifLine, 3u> Notifs {{
            { "Messages", "Garage 7", "Up for dinner tonight after quali?", "2m", Theme.Accent },
            { "Energy", "Traction Battery 82%", "Preconditioning target 90% queued", "11m", Theme.OkGreen },
            { "Cockpit", "Frontier OS 3.7.2", "Graphite v3.1 telemetry active", "1h", Theme.WarnAmber },
        }};
        for (uint32_t I = 0u; I < 3u; ++I)
        {
            const float Cy = 172.0f + static_cast<float>(I) * 94.0f;
            AppendPanelRect(Buf, 990.0f, Cy, 472.0f, 80.0f, 14.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
            AppendCircleShape(Buf, 774.0f, Cy - 16.0f, 8.0f, Notifs[I].Dot);
            AppendTextLeft(Buf, Typeface, Notifs[I].App, 788.0f, Cy - 16.0f, 11.0f, Theme.InkSecondary, true);
            AppendTextRight(Buf, Typeface, Notifs[I].Time, 1208.0f, Cy - 16.0f, 10.5f, Theme.InkMuted);
            AppendTextLeft(Buf, Typeface, Notifs[I].Title, 770.0f, Cy + 4.0f, 13.0f, Theme.InkPrimary, true);
            AppendTextLeft(Buf, Typeface, Notifs[I].Body, 770.0f, Cy + 24.0f, 11.5f, Theme.InkSecondary);
        }
    }
    (void)Reading;
}

//------------------------------------------------------------------------------------------------------------------------
//                                      APPS 0..4: TUNE / PAINT / LIGHTING / TELEMETRY / ENERGY
//------------------------------------------------------------------------------------------------------------------------

void EncodeConfiguratorApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Tune",
                         Cfg.TuneProfileIndex == 0u ? "Street" : (Cfg.TuneProfileIndex == 1u ? "Track" : (Cfg.TuneProfileIndex == 2u ? "Drift" : "Rally")));

    // Top 8 section tabs
    static constexpr std::array<const char*, 8u> kSections {{
        "Overview", "Suspension", "Drivetrain", "Gearbox", "Tyres", "Brakes", "Aero", "Engine"
    }};
    for (uint32_t I = 0u; I < 8u; ++I)
    {
        const float W = 114.0f;
        const float Cx = 80.0f + static_cast<float>(I) * 124.0f;
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectTuneSection, static_cast<uint16_t>(I),
                               Cx, 106.0f, W, 30.0f, kSections[I], Cfg.TuneSectionIndex == I, false, 11.5f);
    }

    // Left hero 3D Controlled Integrator showroom
    AppendPanelRect(Buf, 396.0f, 316.0f, 748.0f, 366.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendSheetSprite(Buf, VisualSubrectId::DynamicViewportSlot, 396.0f, 316.0f, 744.0f, 362.0f,
                      16.0f, false, { 1.0f, 1.0f, 1.0f, 1.0f }, 0.12f);

    // Top-left Solid / See-through capsule
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::ToggleTuneXray, 0u,
                           104.0f, 158.0f, 132.0f, 28.0f,
                           Cfg.TuneXrayActive ? "See-through" : "Solid Body", Cfg.TuneXrayActive, false, 11.0f);

    // Bottom-left camera angles
    static constexpr std::array<const char*, 5u> kCams {{ "3/4", "Side", "Front", "Rear", "Top" }};
    for (uint32_t I = 0u; I < 5u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectTuneCamera, static_cast<uint16_t>(I),
                               62.0f + static_cast<float>(I) * 52.0f, 474.0f, 46.0f, 24.0f,
                               kCams[I], Cfg.TuneCameraIndex == I, false, 10.0f);
    }

    // Bottom-right profile selector row
    static constexpr std::array<const char*, 4u> kProfiles {{ "Street", "Track", "Drift", "Rally" }};
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectTuneProfile, static_cast<uint16_t>(I),
                               540.0f + static_cast<float>(I) * 58.0f, 474.0f, 54.0f, 24.0f,
                               kProfiles[I], Cfg.TuneProfileIndex == I, false, 10.0f);
    }

    // Bottom 2x4 specs grid
    static constexpr std::array<std::pair<const char*, const char*>, 8u> kSpecs {{
        { "0-100 km/h", "3.2 s" },   { "Top speed", "286 km/h" },
        { "100-0 brake","31.4 m" },  { "Curb mass", "1,420 kg" },
        { "Handling",   "88 / 100" },{ "Stability", "84 / 100" },
        { "Comfort",    "72 / 100" },{ "Power/wt",  "352 W/kg" },
    }};
    for (uint32_t I = 0u; I < 8u; ++I)
    {
        const float W = 178.0f, H = 62.0f;
        const float Cx = 22.0f + static_cast<float>(I % 4u) * 190.0f + 0.5f * W;
        const float Cy = 544.0f + static_cast<float>(I / 4u) * 72.0f;
        AppendPanelRect(Buf, Cx, Cy, W, H, 12.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
        AppendTextLeft(Buf, Typeface, kSpecs[I].first, Cx - 0.5f * W + 12.0f, Cy - 12.0f, 10.5f, Theme.InkMuted);
        AppendTextLeft(Buf, Typeface, kSpecs[I].second, Cx - 0.5f * W + 12.0f, Cy + 10.0f, 14.5f, Theme.InkPrimary, true);
    }

    // Right column: Powertrain panel + live analytical dyno curves or active section sliders
    AppendPanelRect(Buf, 1022.0f, 392.0f, 472.0f, 518.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, kSections[Cfg.TuneSectionIndex], 808.0f, 162.0f, 16.5f, Theme.InkPrimary, true);
    AppendTextLeft(Buf, Typeface, "4.0L Twin-Turbo V8  ·  500 kW  ·  680 Nm", 808.0f, 186.0f, 12.0f, Theme.InkSecondary);

    if (Cfg.TuneSectionIndex == 0u || Cfg.TuneSectionIndex == 7u)
    {
        // Analytical Torque & Power dyno plot box
        const float Gx0 = 812.0f, Gx1 = 1234.0f, Gy0 = 226.0f, Gy1 = 446.0f;
        AppendPanelRect(Buf, 0.5f * (Gx0 + Gx1), 0.5f * (Gy0 + Gy1), Gx1 - Gx0, Gy1 - Gy0, 12.0f,
                        Theme.BackdropOuter, Theme.HairlineEdge, 1.0f);
        for (int R = 1; R < 4; ++R)
        {
            const float Y = Gy0 + (Gy1 - Gy0) * (static_cast<float>(R) / 4.0f);
            AppendPanelRect(Buf, 0.5f * (Gx0 + Gx1), Y, Gx1 - Gx0 - 16.0f, 1.0f, 0.0f, WithAlpha(Theme.InkPrimary, 0.08f));
        }

        // Torque curve (amber) + Power curve (accent blue), seeded at U=0
        auto EvalTrq01 = [](float U) noexcept
        {
            return std::clamp(0.45f + 0.50f * std::sin(U * 2.55f + 0.25f) - 0.14f * U * U, 0.15f, 0.96f);
        };
        auto EvalPwr01 = [](float U) noexcept
        {
            return std::clamp(0.18f + 0.80f * std::sin(U * 1.95f) * (0.4f + 0.6f * U), 0.10f, 0.96f);
        };
        float PrevPx = Gx0 + 18.0f;
        float PrevPy = Gy1 - 18.0f - EvalPwr01(0.0f) * (Gy1 - Gy0 - 44.0f);
        float PrevTx = Gx0 + 18.0f;
        float PrevTy = Gy1 - 18.0f - EvalTrq01(0.0f) * (Gy1 - Gy0 - 44.0f);
        for (int S = 1; S <= 24; ++S)
        {
            const float U = static_cast<float>(S) / 24.0f;
            const float X = Gx0 + 18.0f + (Gx1 - Gx0 - 36.0f) * U;
            const float Ty = Gy1 - 18.0f - EvalTrq01(U) * (Gy1 - Gy0 - 44.0f);
            const float Py = Gy1 - 18.0f - EvalPwr01(U) * (Gy1 - Gy0 - 44.0f);
            ModularGaugeComponents::AppendOrientedBar(Buf, PrevTx, PrevTy, X, Ty, 2.8f, Theme.WarnAmber, 1.4f, 4.0f);
            ModularGaugeComponents::AppendOrientedBar(Buf, PrevPx, PrevPy, X, Py, 3.0f, Theme.Accent, 1.5f, 5.0f);
            PrevTx = X; PrevTy = Ty;
            PrevPx = X; PrevPy = Py;
        }
        AppendTextLeft(Buf, Typeface, "Power: 500 kW @ 6,800", 814.0f, 468.0f, 12.0f, Theme.Accent, true);
        AppendTextLeft(Buf, Typeface, "Torque: 680 Nm @ 4,200", 814.0f, 490.0f, 12.0f, Theme.WarnAmber, true);
    }
    else
    {
        // Interactive tuning parameter bars for Suspension/Drivetrain/Brakes/etc.
        struct TuneParam { const char* Name; const char* Val; float Frac; };
        const std::array<TuneParam, 4u> Params {{
            { "Ride height",   "-12 mm",   std::clamp((Cfg.RideHeightMillimeters + 45.0f) / 90.0f, 0.0f, 1.0f) },
            { "Brake bias",    "62% Front", Cfg.BrakeBiasPct / 100.0f },
            { "AWD split",     "35 / 65",  Cfg.AwdTorqueSplitPct / 100.0f },
            { "Boost target",  "1.65 bar", Cfg.BoostLimitBar / 2.2f },
        }};
        for (uint32_t I = 0u; I < 4u; ++I)
        {
            const float Cy = 248.0f + static_cast<float>(I) * 68.0f;
            AppendTextLeft(Buf, Typeface, Params[I].Name, 812.0f, Cy - 14.0f, 12.0f, Theme.InkSecondary, true);
            AppendTextRight(Buf, Typeface, Params[I].Val, 1232.0f, Cy - 14.0f, 12.0f, Theme.InkPrimary, true);
            AppendPanelRect(Buf, 1022.0f, Cy + 12.0f, 420.0f, 10.0f, 5.0f, Theme.Surface2);
            const float Fw = std::max(10.0f, 420.0f * Params[I].Frac);
            AppendPanelRect(Buf, 812.0f + 0.5f * Fw, Cy + 12.0f, Fw, 10.0f, 5.0f, Theme.Accent);
        }
        PushTouchBox(Targets, FrontierOsTouchCommand::AdjustRideHeight, 0u, 1022.0f, 260.0f, 420.0f, 36.0f);
    }

    // Bottom ride-height control strip on right panel
    AppendPanelRect(Buf, 1022.0f, 574.0f, 428.0f, 64.0f, 14.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Active damper profile", 826.0f, 560.0f, 12.5f, Theme.InkPrimary, true);
    char HeightBuf[40] {};
    std::snprintf(HeightBuf, sizeof(HeightBuf), "Ride %.0f mm  ·  Click to cycle", Cfg.RideHeightMillimeters);
    AppendTextLeft(Buf, Typeface, HeightBuf, 826.0f, 586.0f, 11.0f, Theme.InkSecondary);
    PushTouchBox(Targets, FrontierOsTouchCommand::AdjustRideHeight, 0u, 1022.0f, 574.0f, 428.0f, 64.0f);
}

void EncodePaintApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Paint", kPaintLiveries[Cfg.PaintSkinIndex].Name);

    // Column 1: Left factory livery browser (x = 18..252)
    AppendPanelRect(Buf, 135.0f, 372.0f, 234.0f, 558.0f, 16.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    static constexpr std::array<const char*, 4u> kFilters {{ "All", "Factory", "Owned", "Garage" }};
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectPaintFilter, static_cast<uint16_t>(I),
                               52.0f + static_cast<float>(I) * 55.0f, 112.0f, 51.0f, 24.0f,
                               kFilters[I], Cfg.PaintFilterIndex == I, false, 9.5f);
    }

    for (uint32_t I = 0u; I < 10u; ++I)
    {
        const auto& Skin = kPaintLiveries[I];
        const float Cy   = 156.0f + static_cast<float>(I) * 48.0f;
        const bool Sel   = (Cfg.PaintSkinIndex == I);
        AppendPanelRect(Buf, 135.0f, Cy, 212.0f, 42.0f, 10.0f,
                        Sel ? Theme.Surface3 : Theme.Surface2, Sel ? Theme.Accent : Theme.HairlineEdge, Sel ? 1.5f : 1.0f);
        AppendCircleShape(Buf, 44.0f, Cy, 14.0f, Skin.Body);
        AppendCircleShape(Buf, 60.0f, Cy, 14.0f, Skin.Accent);
        AppendTextLeft(Buf, Typeface, Skin.Name, 76.0f, Cy - 6.0f, 11.5f, Theme.InkPrimary, Sel);
        AppendTextLeft(Buf, Typeface, Skin.Tag, 76.0f, Cy + 10.0f, 9.5f, Theme.InkMuted);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectPaintSkin, static_cast<uint16_t>(I), 135.0f, Cy, 212.0f, 42.0f);
    }

    // Column 2: Center 3D Showroom (x = 262..782)
    AppendPanelRect(Buf, 522.0f, 372.0f, 520.0f, 558.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendSheetSprite(Buf, VisualSubrectId::DynamicViewportSlot, 522.0f, 372.0f, 516.0f, 554.0f,
                      16.0f, false, Cfg.PaintNightRoom ? RgbaColor{0.75f,0.78f,0.88f,1.0f} : RgbaColor{1.0f,1.0f,1.0f,1.0f}, 0.15f);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::TogglePaintNightRoom, 0u,
                           324.0f, 116.0f, 98.0f, 26.0f, Cfg.PaintNightRoom ? "Night Bay" : "Showroom", Cfg.PaintNightRoom, false, 10.5f);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::TogglePaintTurntable, 0u,
                           718.0f, 622.0f, 102.0f, 26.0f, "Turntable", Cfg.PaintTurntableActive, false, 10.5f);

    static constexpr std::array<const char*, 5u> kCamViews {{ "3/4", "Side", "Front", "Rear", "Top" }};
    for (uint32_t I = 0u; I < 5u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectPaintCamera, static_cast<uint16_t>(I),
                               302.0f + static_cast<float>(I) * 52.0f, 622.0f, 46.0f, 24.0f,
                               kCamViews[I], Cfg.PaintCameraIndex == I, false, 10.0f);
    }

    // Column 3: Right Zones + Swatches + Finish + Livery + Apply (x = 794..1262)
    AppendPanelRect(Buf, 1028.0f, 372.0f, 468.0f, 558.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    static constexpr std::array<const char*, 8u> kZones {{ "Body", "Roof", "Accent", "Rims", "Calipers", "Glass", "Livery", "Plate" }};
    for (uint32_t I = 0u; I < 8u; ++I)
    {
        const float Cx = 860.0f + static_cast<float>(I % 4u) * 112.0f;
        const float Cy = 118.0f + static_cast<float>(I / 4u) * 32.0f;
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectPaintZone, static_cast<uint16_t>(I),
                               Cx, Cy, 104.0f, 26.0f, kZones[I], Cfg.PaintZoneIndex == I, false, 10.5f);
    }

    // Color showcase + rainbow hue spectrum bar
    const auto& ActiveCol = kPaintSwatches[Cfg.PaintSwatchIndex % kPaintSwatches.size()];
    AppendTextLeft(Buf, Typeface, "Custom Finish Tint", 812.0f, 174.0f, 11.5f, Theme.InkSecondary, true);
    AppendPanelRect(Buf, 844.0f, 224.0f, 64.0f, 56.0f, 12.0f, ActiveCol, Theme.HairlineEdge, 1.5f);
    static constexpr std::array<RgbaColor, 7u> kHueStops {{
        { 0.94f, 0.22f, 0.26f, 1.0f }, { 0.96f, 0.56f, 0.14f, 1.0f },
        { 0.96f, 0.84f, 0.16f, 1.0f }, { 0.22f, 0.82f, 0.44f, 1.0f },
        { 0.14f, 0.72f, 0.94f, 1.0f }, { 0.36f, 0.32f, 0.92f, 1.0f },
        { 0.86f, 0.24f, 0.68f, 1.0f },
    }};
    for (uint32_t H = 0u; H < 6u; ++H)
    {
        const float SegW = 58.0f;
        const float Sx   = 892.0f + static_cast<float>(H) * SegW + 0.5f * SegW;
        AppendGradientRect(Buf, Sx, 224.0f, SegW + 1.0f, 52.0f, H == 0u || H == 5u ? 10.0f : 0.0f,
                           BoxGradientDirection::HorizontalLinear, kHueStops[H], kHueStops[H + 1u]);
    }

    // 20 Swatches (10 x 2)
    for (uint32_t I = 0u; I < 20u; ++I)
    {
        const float Cx = 830.0f + static_cast<float>(I % 10u) * 44.0f;
        const float Cy = 296.0f + static_cast<float>(I / 10u) * 38.0f;
        const bool Sel = (Cfg.PaintSwatchIndex == I);
        AppendCircleShape(Buf, Cx, Cy, 28.0f, kPaintSwatches[I], Sel ? Theme.CtaSurface : Theme.HairlineEdge, Sel ? 2.5f : 1.0f);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectPaintSwatch, static_cast<uint16_t>(I), Cx, Cy, 34.0f, 34.0f);
    }

    // Finish capsules
    AppendTextLeft(Buf, Typeface, "Surface Finish", 812.0f, 368.0f, 11.5f, Theme.InkSecondary, true);
    static constexpr std::array<const char*, 7u> kFinishes {{ "Gloss", "Metallic", "Pearl", "Satin", "Matte", "Chrome", "Carbon" }};
    for (uint32_t I = 0u; I < 7u; ++I)
    {
        const float Cx = 864.0f + static_cast<float>(I % 4u) * 108.0f;
        const float Cy = 398.0f + static_cast<float>(I / 4u) * 32.0f;
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectPaintFinish, static_cast<uint16_t>(I),
                               Cx, Cy, 100.0f, 26.0f, kFinishes[I], Cfg.PaintFinishIndex == I, false, 10.5f);
    }

    // Livery strip capsules aligned cleanly inside Column 3 (812..1244)
    AppendTextLeft(Buf, Typeface, "Racing Livery", 812.0f, 468.0f, 11.5f, Theme.InkSecondary, true);
    static constexpr std::array<const char*, 6u> kLivs {{ "None", "Twin", "Center", "Side", "Fade", "Stripe" }};
    for (uint32_t I = 0u; I < 6u; ++I)
    {
        const float Cx = 882.0f + static_cast<float>(I % 3u) * 144.0f;
        const float Cy = 498.0f + static_cast<float>(I / 3u) * 32.0f;
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectPaintLivery, static_cast<uint16_t>(I),
                               Cx, Cy, 134.0f, 26.0f, kLivs[I], Cfg.PaintLiveryIndex == I, false, 10.5f);
    }

    // Bottom Apply CTA
    AppendPanelRect(Buf, 1028.0f, 608.0f, 428.0f, 44.0f, 22.0f, Theme.CtaSurface);
    AppendTextCenter(Buf, Typeface, "Apply Paint · 150 PGM", 1028.0f, 608.0f, 13.5f, Theme.CtaInk, true);
    PushTouchBox(Targets, FrontierOsTouchCommand::ApplyPaintSelection, 0u, 1028.0f, 608.0f, 428.0f, 44.0f);
}

void EncodeLightingApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Lighting", Cfg.LightingInteriorRoom ? "Cabin" : "Exterior");

    // Left 3D night showroom
    AppendPanelRect(Buf, 352.0f, 372.0f, 660.0f, 558.0f, 18.0f, { 0.025f, 0.028f, 0.036f, 1.0f }, Theme.HairlineEdge, 1.0f);
    AppendSheetSprite(Buf, VisualSubrectId::DynamicViewportSlot, 352.0f, 372.0f, 656.0f, 554.0f,
                      16.0f, false, { 0.85f, 0.90f, 1.00f, 1.0f }, 0.28f);

    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::ToggleLightingRoom, 0u,
                           96.0f, 118.0f, 116.0f, 28.0f, Cfg.LightingInteriorRoom ? "Interior" : "Exterior", true, false, 11.0f);

    static constexpr std::array<const char*, 5u> kScenes {{ "Night Drive", "Track", "Lounge", "Show", "Stealth" }};
    for (uint32_t I = 0u; I < 5u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectLightingScene, static_cast<uint16_t>(I),
                               96.0f + static_cast<float>(I) * 124.0f, 620.0f, 114.0f, 28.0f,
                               kScenes[I], Cfg.LightingSceneIndex == I, false, 11.0f);
    }

    // Middle Zone selector list (x = 694..874)
    AppendPanelRect(Buf, 784.0f, 372.0f, 180.0f, 558.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    static constexpr std::array<const char*, 9u> kZones {{
        "Headlamps", "Daytime DRL", "Taillamps", "Indicators", "Fog Lamps", "Underglow", "Ambient", "Footwell", "Dash Strip"
    }};
    for (uint32_t I = 0u; I < 9u; ++I)
    {
        const float Cy   = 134.0f + static_cast<float>(I) * 56.0f;
        const bool Sel   = (Cfg.LightingZoneIndex == I);
        const bool Lit   = ((Cfg.LightingZoneMask >> I) & 1u) != 0u;
        AppendPanelRect(Buf, 784.0f, Cy, 160.0f, 46.0f, 12.0f,
                        Sel ? Theme.Surface3 : Theme.Surface2, Sel ? Theme.Accent : Theme.HairlineEdge, Sel ? 1.5f : 1.0f);
        AppendCircleShape(Buf, 720.0f, Cy, 10.0f, Lit ? Theme.Accent : Theme.InkMuted);
        AppendTextLeft(Buf, Typeface, kZones[I], 734.0f, Cy, 11.5f, Theme.InkPrimary, Sel);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectLightingZone, static_cast<uint16_t>(I), 784.0f, Cy, 160.0f, 46.0f);
    }

    // Right rotary brightness dial + Kelvin bar + Effect capsules (x = 886..1262)
    AppendPanelRect(Buf, 1074.0f, 372.0f, 376.0f, 558.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    const bool ZoneActive = ((Cfg.LightingZoneMask >> Cfg.LightingZoneIndex) & 1u) != 0u;

    // 270-deg Rotary Ring
    const float DialCx = 1074.0f, DialCy = 224.0f;
    RadialArcParameters BgArc {};
    BgArc.CenterX          = DialCx;
    BgArc.CenterY          = DialCy;
    BgArc.InnerRadiusPx    = 68.0f;
    BgArc.OuterRadiusPx    = 82.0f;
    BgArc.StartAngleRad    = 2.35619f;
    BgArc.SweepAngleRad    = 4.71239f;
    BgArc.RoundCapsEnabled = true;
    BgArc.StartColor       = Theme.Surface2;
    BgArc.EndColor         = Theme.Surface2;
    ModularGaugeComponents::AppendRadialArc(Buf, BgArc);

    if (ZoneActive)
    {
        RadialArcParameters FgArc = BgArc;
        FgArc.SweepAngleRad = 4.71239f * std::clamp(Cfg.LightingMasterLevel01, 0.05f, 1.0f);
        FgArc.HaloRadiusPx  = 8.0f;
        FgArc.StartColor    = Theme.Accent;
        FgArc.EndColor      = Theme.Accent;
        ModularGaugeComponents::AppendRadialArc(Buf, FgArc);

        const float ThumbAng = BgArc.StartAngleRad + FgArc.SweepAngleRad;
        AppendCircleShape(Buf, DialCx + std::cos(ThumbAng) * 75.0f, DialCy + std::sin(ThumbAng) * 75.0f,
                          18.0f, Theme.CtaSurface, Theme.Accent, 2.0f);
    }

    AppendCircleShape(Buf, DialCx, DialCy, 94.0f, ZoneActive ? Theme.Surface3 : Theme.Surface2,
                      ZoneActive ? Theme.Accent : Theme.HairlineEdge, 1.5f);
    char PctTxt[16] {};
    std::snprintf(PctTxt, sizeof(PctTxt), "%s", ZoneActive ? "ON" : "OFF");
    AppendTextCenter(Buf, Typeface, PctTxt, DialCx, DialCy - 6.0f, 18.0f, ZoneActive ? Theme.InkPrimary : Theme.InkMuted, true);
    AppendTextCenter(Buf, Typeface, "Tap Power", DialCx, DialCy + 16.0f, 10.0f, Theme.InkSecondary);
    PushTouchBox(Targets, FrontierOsTouchCommand::ToggleLightingPower, 0u, DialCx, DialCy, 110.0f, 110.0f);

    // Kelvin temperature bar
    AppendTextLeft(Buf, Typeface, "Color Temperature", 912.0f, 356.0f, 12.0f, Theme.InkSecondary, true);
    char KelTxt[16] {};
    std::snprintf(KelTxt, sizeof(KelTxt), "%d K", static_cast<int>(std::lround(Cfg.LightingKelvin)));
    AppendTextRight(Buf, Typeface, KelTxt, 1236.0f, 356.0f, 12.0f, Theme.InkPrimary, true);
    AppendGradientRect(Buf, 1074.0f, 386.0f, 326.0f, 24.0f, 12.0f, BoxGradientDirection::HorizontalLinear,
                       { 1.0f, 0.72f, 0.34f, 1.0f }, { 0.56f, 0.78f, 1.00f, 1.0f });
    const float KelT = std::clamp((Cfg.LightingKelvin - 2800.0f) / 4200.0f, 0.0f, 1.0f);
    AppendCircleShape(Buf, 911.0f + KelT * 326.0f, 386.0f, 22.0f, Theme.CtaSurface);
    PushTouchBox(Targets, FrontierOsTouchCommand::SetLightingKelvin, 0u, 1074.0f, 386.0f, 326.0f, 30.0f);

    // Effect capsules
    AppendTextLeft(Buf, Typeface, "Light Effect", 912.0f, 444.0f, 12.0f, Theme.InkSecondary, true);
    static constexpr std::array<const char*, 4u> kEffects {{ "Steady", "Pulse", "Breathe", "Welcome" }};
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        const float Cx = 990.0f + static_cast<float>(I % 2u) * 168.0f;
        const float Cy = 482.0f + static_cast<float>(I / 2u) * 38.0f;
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectLightingEffect, static_cast<uint16_t>(I),
                               Cx, Cy, 154.0f, 30.0f, kEffects[I], Cfg.LightingEffectIndex == I, false, 11.5f);
    }

    AppendPanelRect(Buf, 1074.0f, 594.0f, 326.0f, 64.0f, 14.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Auto Dusk & Approach Beam", 928.0f, 580.0f, 12.0f, Theme.InkPrimary, true);
    AppendTextLeft(Buf, Typeface, "Active on 3D Controlled Integrator", 928.0f, 604.0f, 10.5f, Theme.Accent);
}

void EncodeTelemetryApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const VehicleInstrumentReading&       Reading,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Telemetry", "AWD Live");

    // Left Column: Tyres (x = 20..314, y = 98..646)
    AppendPanelRect(Buf, 167.0f, 372.0f, 294.0f, 548.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Tyres & Brakes", 38.0f, 122.0f, 14.5f, Theme.InkPrimary, true);
    AppendSheetSprite(Buf, VisualSubrectId::TelemetryTopChassis, 167.0f, 374.0f, 126.0f, 268.0f,
                      0.0f, true, WithAlpha(Theme.InkPrimary, 0.85f));

    for (uint32_t W = 0u; W < 4u; ++W)
    {
        const float SideX = (W % 2u == 0u) ? 94.0f : 240.0f;
        const float AxleY = (W < 2u) ? 278.0f : 472.0f;
        const float TempC = Reading.Corners[W].TreadTemperatureCelsius;
        const RgbaColor TCol = ModularGaugeComponents::EvaluateThermalGradientColor(TempC);
        AppendPanelRect(Buf, SideX, AxleY, 34.0f, 58.0f, 10.0f, TCol, Theme.HairlineEdge, 1.0f);
        char PsiBuf[16] {};
        std::snprintf(PsiBuf, sizeof(PsiBuf), "%.0f PSI", Reading.Corners[W].PressureBar * 14.5038f);
        AppendTextCenter(Buf, Typeface, PsiBuf, SideX, AxleY + (W < 2u ? -44.0f : 44.0f), 11.0f, Theme.InkPrimary, true);
    }
    AppendTextCenter(Buf, Typeface, "Sport Compound · Optimal Temp", 167.0f, 616.0f, 11.0f, Theme.OkGreen);

    // Center Top: Drive Speed + Gear + Throttle/Brake Arcs + Heading & RPM tapes (x = 328..978, y = 98..424)
    AppendPanelRect(Buf, 653.0f, 261.0f, 650.0f, 326.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Drive", 352.0f, 122.0f, 14.5f, Theme.InkPrimary, true);

    char SpdTxt[16] {};
    std::snprintf(SpdTxt, sizeof(SpdTxt), "%d", static_cast<int>(std::clamp(std::lround(Reading.SpeedKph), 0l, 450l)));
    AppendTextCenter(Buf, Typeface, SpdTxt, 596.0f, 212.0f, 100.0f, Theme.InkPrimary, false, true);
    AppendTextLeft(Buf, Typeface, "km/h", 726.0f, 232.0f, 14.0f, Theme.InkSecondary);

    const char* GearStr = Reading.ActiveGear < 0 ? "R" : (Reading.ActiveGear == 0 ? "N" : "D");
    AppendPanelRect(Buf, 750.0f, 178.0f, 44.0f, 44.0f, 12.0f, Theme.Surface2, Theme.Accent, 1.5f);
    AppendTextCenter(Buf, Typeface, GearStr, 750.0f, 178.0f, 22.0f, Theme.Accent, true);

    // Throttle / Brake vertical meters
    AppendTextCenter(Buf, Typeface, "THR", 422.0f, 162.0f, 10.5f, Theme.InkMuted);
    ModularGaugeComponents::AppendSegmentedMeter(Buf, 422.0f, 240.0f, 18.0f, 118.0f, 12u, Reading.Throttle01,
                                                 3.0f, 3.0f, true, Theme.OkGreen, Theme.OkGreen);
    AppendTextCenter(Buf, Typeface, "BRK", 884.0f, 162.0f, 10.5f, Theme.InkMuted);
    ModularGaugeComponents::AppendSegmentedMeter(Buf, 884.0f, 240.0f, 18.0f, 118.0f, 12u, Reading.Brake01,
                                                 3.0f, 3.0f, true, Theme.AlertCrimson, Theme.AlertCrimson);

    // Horizontal Heading & RPM bar gauges
    char HdgStr[32] {};
    std::snprintf(HdgStr, sizeof(HdgStr), "Heading  %03d°", static_cast<int>(std::lround(Reading.HeadingDegrees)) % 360);
    AppendTextLeft(Buf, Typeface, HdgStr, 360.0f, 330.0f, 11.5f, Theme.InkSecondary);
    ModularGaugeComponents::AppendSegmentedMeter(Buf, 502.0f, 360.0f, 284.0f, 14.0f, 16u,
                                                 std::fmod(Reading.HeadingDegrees, 360.0f) / 360.0f,
                                                 3.0f, 2.0f, false, Theme.Accent, Theme.Accent);

    char RpmStr[32] {};
    std::snprintf(RpmStr, sizeof(RpmStr), "RPM  %d", static_cast<int>(std::lround(Reading.EngineRpm)));
    AppendTextLeft(Buf, Typeface, RpmStr, 672.0f, 330.0f, 11.5f, Theme.InkSecondary);
    ModularGaugeComponents::AppendSegmentedMeter(Buf, 814.0f, 360.0f, 284.0f, 14.0f, 16u,
                                                 Reading.EngineRpm / std::max(1000.0f, Reading.MaximumRpm),
                                                 3.0f, 2.0f, false, Theme.Accent, Theme.AlertCrimson);

    // Right Top: G-Force Reticle (x = 992..1260, y = 98..424)
    AppendPanelRect(Buf, 1126.0f, 261.0f, 268.0f, 326.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "G-Force", 1014.0f, 122.0f, 14.5f, Theme.InkPrimary, true);
    const float DotX = std::clamp(Reading.LateralG / 1.5f, -1.0f, 1.0f) * 76.0f;
    const float DotY = std::clamp(-Reading.LongitudinalG / 1.5f, -1.0f, 1.0f) * 76.0f;
    ModularGaugeComponents::AppendCollimatedReticle(Buf, 1126.0f, 250.0f, 84.0f, 1.2f, DotX, DotY, 7.0f,
                                                    WithAlpha(Theme.InkPrimary, 0.28f), Theme.Accent);
    char GStr[48] {};
    std::snprintf(GStr, sizeof(GStr), "Lat %+.2fG  ·  Lon %+.2fG", Reading.LateralG, Reading.LongitudinalG);
    AppendTextCenter(Buf, Typeface, GStr, 1126.0f, 384.0f, 11.5f, Theme.InkSecondary);

    // Bottom Wide: Pitch & Roll Inclinometers with rotating Side & Rear orthographic silhouettes (x = 328..1260, y = 438..646)
    AppendPanelRect(Buf, 794.0f, 542.0f, 932.0f, 208.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Pitch & Roll", 352.0f, 464.0f, 14.5f, Theme.InkPrimary, true);

    const float PitchRad = Reading.ChassisPitchDegrees * 0.0174533f;
    const float RollRad  = Reading.ChassisRollDegrees * 0.0174533f;
    AppendPanelRect(Buf, 558.0f, 546.0f, 290.0f, 1.5f, 0.0f, WithAlpha(Theme.InkPrimary, 0.16f));
    AppendSheetSprite(Buf, VisualSubrectId::TelemetrySideVehicle, 558.0f, 546.0f, 204.0f, 80.0f,
                      0.0f, true, Theme.InkPrimary, 0.0f, PitchRad);
    char PitchTxt[32] {};
    std::snprintf(PitchTxt, sizeof(PitchTxt), "Pitch %+.1f°", Reading.ChassisPitchDegrees);
    AppendTextCenter(Buf, Typeface, PitchTxt, 558.0f, 616.0f, 12.0f, Theme.InkSecondary, true);

    AppendPanelRect(Buf, 1028.0f, 546.0f, 290.0f, 1.5f, 0.0f, WithAlpha(Theme.InkPrimary, 0.16f));
    AppendSheetSprite(Buf, VisualSubrectId::TelemetryRearVehicle, 1028.0f, 546.0f, 146.0f, 80.0f,
                      0.0f, true, Theme.InkPrimary, 0.0f, RollRad);
    char RollTxt[32] {};
    std::snprintf(RollTxt, sizeof(RollTxt), "Roll %+.1f°", Reading.ChassisRollDegrees);
    AppendTextCenter(Buf, Typeface, RollTxt, 1028.0f, 616.0f, 12.0f, Theme.InkSecondary, true);
    (void)Cfg;
}

void EncodeEnergyApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const VehicleInstrumentReading&       Reading,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    char VltTop[32] {};
    std::snprintf(VltTop, sizeof(VltTop), "%.0f VLT", Cfg.VltBalance);
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Energy", VltTop);

    // Left 4 Powertrain tiles (x = 20..880, y = 98..438)
    struct PowertrainSpec { const char* Title; const char* Spec; VisualSubrectId Icon; RgbaColor Glow; };
    const std::array<PowertrainSpec, 4u> PwSpecs {{
        { "Gasoline", "58 L  ·  540 km", VisualSubrectId::EnergyIconGas,      { 0.098f, 0.839f, 0.910f, 1.0f } },
        { "Diesel",   "62 L  ·  720 km", VisualSubrectId::EnergyIconDiesel,   { 1.000f, 0.690f, 0.000f, 1.0f } },
        { "Hybrid",   "78 kWh + 45 L",   VisualSubrectId::EnergyIconDualFuel, { 0.184f, 0.890f, 0.549f, 1.0f } },
        { "Electric", "96 kWh · 510 km", VisualSubrectId::EnergyIconElectric, { 1.000f, 0.122f, 0.608f, 1.0f } },
    }};

    for (uint32_t I = 0u; I < 4u; ++I)
    {
        const float W = 204.0f, H = 336.0f;
        const float Cx = 20.0f + static_cast<float>(I) * 218.0f + 0.5f * W;
        const float Cy = 266.0f;
        const bool Sel = (Cfg.PowertrainOrdinal == I);
        AppendPanelRect(Buf, Cx, Cy, W, H, 18.0f,
                        Sel ? BlendRgba(Theme.Surface2, PwSpecs[I].Glow, 0.14f) : Theme.Surface1,
                        Sel ? PwSpecs[I].Glow : Theme.HairlineEdge, Sel ? 2.0f : 1.0f);
        AppendSheetSprite(Buf, PwSpecs[I].Icon, Cx, Cy - 30.0f, 112.0f, 140.0f, 0.0f, true);
        AppendTextCenter(Buf, Typeface, PwSpecs[I].Title, Cx, Cy + 78.0f, 15.0f, Theme.InkPrimary, true);
        AppendTextCenter(Buf, Typeface, PwSpecs[I].Spec, Cx, Cy + 104.0f, 11.5f, Sel ? PwSpecs[I].Glow : Theme.InkSecondary);
        if (Sel)
        {
            AppendPanelRect(Buf, Cx, Cy + 138.0f, 88.0f, 24.0f, 12.0f, PwSpecs[I].Glow);
            AppendTextCenter(Buf, Typeface, "Active", Cx, Cy + 138.0f, 10.5f, Theme.CtaInk, true);
        }
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectPowertrain, static_cast<uint16_t>(I), Cx, Cy, W, H);
    }

    // Right Charging / Fill panel (x = 894..1260, y = 98..438)
    AppendPanelRect(Buf, 1077.0f, 266.0f, 366.0f, 336.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    static constexpr std::array<const char*, 3u> kEnergyTabs {{ "Charge", "Settings", "History" }};
    for (uint32_t I = 0u; I < 3u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectEnergyTab, static_cast<uint16_t>(I),
                               958.0f + static_cast<float>(I) * 118.0f, 126.0f, 108.0f, 28.0f,
                               kEnergyTabs[I], Cfg.EnergyTabIndex == I, false, 11.0f);
    }

    if (Cfg.EnergyTabIndex == 0u)
    {
        static constexpr std::array<std::pair<const char*, const char*>, 4u> kChargers {{
            { "Home AC Wallbox", "11 kW · 0.14 VLT/kWh" },
            { "Public AC Type-2","22 kW · 0.28 VLT/kWh" },
            { "DC Fast 150 kW",  "34 min to 80%" },
            { "Ultra 800 V",     "18 min to 80%" },
        }};
        for (uint32_t I = 0u; I < 4u; ++I)
        {
            const float Cy = 178.0f + static_cast<float>(I) * 48.0f;
            const bool Sel = (Cfg.SelectedChargerIndex == I);
            AppendPanelRect(Buf, 1077.0f, Cy, 334.0f, 40.0f, 10.0f,
                            Sel ? Theme.Surface3 : Theme.Surface2, Sel ? Theme.Accent : Theme.HairlineEdge, 1.0f);
            AppendTextLeft(Buf, Typeface, kChargers[I].first, 926.0f, Cy - 6.0f, 11.5f, Theme.InkPrimary, Sel);
            AppendTextLeft(Buf, Typeface, kChargers[I].second, 926.0f, Cy + 10.0f, 10.0f, Theme.InkSecondary);
            PushTouchBox(Targets, FrontierOsTouchCommand::SelectChargerUnit, static_cast<uint16_t>(I), 1077.0f, Cy, 334.0f, 40.0f);
        }
        AppendPanelRect(Buf, 1077.0f, 396.0f, 334.0f, 42.0f, 21.0f, Cfg.ChargingActive ? Theme.OkGreen : Theme.CtaSurface);
        AppendTextCenter(Buf, Typeface, Cfg.ChargingActive ? "Charging Active · Stop" : "Start Charging",
                         1077.0f, 396.0f, 13.0f, Theme.CtaInk, true);
        PushTouchBox(Targets, FrontierOsTouchCommand::ToggleChargingActive, 0u, 1077.0f, 396.0f, 334.0f, 42.0f);
    }
    else
    {
        AppendTextLeft(Buf, Typeface, Cfg.ChargePortLocked ? "Charge Port: Locked" : "Charge Port: Unlocked",
                       920.0f, 200.0f, 13.5f, Theme.InkPrimary, true);
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::ToggleChargePortLock, 0u,
                               1077.0f, 252.0f, 220.0f, 36.0f, "Toggle Port Lock", !Cfg.ChargePortLocked, false, 12.0f);
        AppendTextCenter(Buf, Typeface, "Cluster Left / Right Pod Assign", 1077.0f, 318.0f, 11.5f, Theme.InkSecondary);
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::AssignLeftPodMode, 0u,
                               990.0f, 362.0f, 148.0f, 34.0f, "Set Left Pod", false, false, 11.5f);
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::AssignRightPodMode, 0u,
                               1164.0f, 362.0f, 148.0f, 34.0f, "Set Right Pod", false, false, 11.5f);
    }

    // Bottom strip: 7 Digital Orange-Glow Energy Pods across full width (y = 456..646)
    const std::array<std::pair<const char*, float>, 7u> Pods {{
        { "LEVEL",  Cfg.BatteryFraction01 },
        { "RANGE",  std::clamp(Reading.EstimatedRangeKm / 550.0f, 0.1f, 1.0f) },
        { "FLOW",   0.44f },
        { "PORT",   Cfg.ChargePortLocked ? 1.0f : 0.25f },
        { "WARN",   0.18f },
        { "RADAR",  0.65f },
        { "ROUTE",  0.82f },
    }};
    const RgbaColor PodOrange { 1.00f, 0.353f, 0.122f, 1.0f };
    for (uint32_t I = 0u; I < 7u; ++I)
    {
        const float Cx = 104.0f + static_cast<float>(I) * 178.0f;
        const float Cy = 548.0f;
        const bool Sel = (Cfg.SelectedPodSlot == I);
        AppendCircleShape(Buf, Cx, Cy, 152.0f, { 0.085f, 0.088f, 0.100f, 1.0f },
                          Sel ? PodOrange : Theme.HairlineEdge, Sel ? 2.0f : 1.0f);

        RadialArcParameters PodArc {};
        PodArc.CenterX          = Cx;
        PodArc.CenterY          = Cy;
        PodArc.InnerRadiusPx    = 58.0f;
        PodArc.OuterRadiusPx    = 66.0f;
        PodArc.StartAngleRad    = 2.35619f;
        PodArc.SweepAngleRad    = 4.71239f * Pods[I].second;
        PodArc.HaloRadiusPx     = 6.0f;
        PodArc.RoundCapsEnabled = true;
        PodArc.StartColor       = PodOrange;
        PodArc.EndColor         = PodOrange;
        ModularGaugeComponents::AppendRadialArc(Buf, PodArc);

        char PodVal[16] {};
        if (I == 0u) std::snprintf(PodVal, sizeof(PodVal), "%d%%", static_cast<int>(std::lround(Cfg.BatteryFraction01 * 100.0f)));
        else if (I == 1u) std::snprintf(PodVal, sizeof(PodVal), "376");
        else std::snprintf(PodVal, sizeof(PodVal), "%d%%", static_cast<int>(std::lround(Pods[I].second * 100.0f)));
        AppendTextCenter(Buf, Typeface, PodVal, Cx, Cy - 6.0f, 22.0f, Theme.InkPrimary, true);
        AppendTextCenter(Buf, Typeface, Pods[I].first, Cx, Cy + 22.0f, 9.5f, PodOrange, true);

        const bool AssignedLeft  = (Cfg.LeftPodMode == I);
        const bool AssignedRight = (Cfg.RightPodMode == I);
        if (AssignedLeft || AssignedRight)
        {
            AppendPanelRect(Buf, Cx, Cy + 64.0f, 54.0f, 18.0f, 9.0f, PodOrange);
            AppendTextCenter(Buf, Typeface, AssignedLeft ? "LEFT" : "RIGHT", Cx, Cy + 64.0f, 9.0f, Theme.CtaInk, true);
        }
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectEnergyPodSlot, static_cast<uint16_t>(I), Cx, Cy, 156.0f, 156.0f);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                      APPS 5..9: COCKPIT / EXCHANGE / MARKETPLACE / MESSAGES / RADIO
//------------------------------------------------------------------------------------------------------------------------

void EncodeCockpitApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const VehicleInstrumentReading&       Reading,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    static constexpr std::array<const char*, 5u> kClusterNames {{
        "Sport Chrono", "Apex Hockey", "Luxury Filigree", "Cobalt Dual", "GT Quad-Wing"
    }};
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Cockpit", kClusterNames[Cfg.ClusterDesignIndex % 5u]);

    // Left 1280:480 live vector SDF instrument cluster preview (x = 20..920, y = 98..452)
    AppendGradientRect(Buf, 470.0f, 275.0f, 900.0f, 354.0f, 18.0f, BoxGradientDirection::RadialCenter,
                       { 0.045f, 0.055f, 0.075f, 1.0f }, { 0.015f, 0.017f, 0.022f, 1.0f });
    AppendPanelRect(Buf, 470.0f, 275.0f, 900.0f, 354.0f, 18.0f, { 0.0f, 0.0f, 0.0f, 0.0f }, Theme.HairlineEdge, 1.0f);

    // Subtle brushed carbon weave tint inside preview backdrop
    AppendSheetSprite(Buf, VisualSubrectId::CarbonWeavePattern, 470.0f, 275.0f, 896.0f, 350.0f, 16.0f, false,
                      { 0.25f, 0.25f, 0.28f, 0.22f });

    // Razor-sharp vector SDF instrument cluster render inside preview (zero bitmap upscaling blur)
    const float RpmFrac = std::clamp(Reading.EngineRpm / std::max(1000.0f, Reading.MaximumRpm), 0.0f, 1.0f);
    const float Brt     = Cfg.ClusterBrightness01;
    static constexpr std::array<RgbaColor, 5u> kClusterTint {{
        { 0.94f, 0.34f, 0.24f, 1.0f }, // Sport Chrono
        { 0.96f, 0.62f, 0.16f, 1.0f }, // Hockey Tachometer
        { 0.88f, 0.76f, 0.44f, 1.0f }, // Luxury Filigree
        { 0.22f, 0.56f, 0.98f, 1.0f }, // Cobalt Dual
        { 0.24f, 0.84f, 0.66f, 1.0f }, // GT Quad-Wing
    }};
    const RgbaColor DialTint = kClusterTint[Cfg.ClusterDesignIndex % 5u];

    // Left auxiliary ring / bar + Center primary speedo/tach arc + Right G-meter ring
    RadialArcParameters MiniBg {};
    MiniBg.CenterX       = 470.0f;
    MiniBg.CenterY       = 274.0f;
    MiniBg.InnerRadiusPx = 104.0f;
    MiniBg.OuterRadiusPx = 114.0f;
    MiniBg.StartAngleRad = 2.35619f;
    MiniBg.SweepAngleRad = 4.71239f;
    MiniBg.RoundCapsEnabled = true;
    MiniBg.StartColor    = WithAlpha(Theme.InkPrimary, 0.14f);
    MiniBg.EndColor      = WithAlpha(Theme.InkPrimary, 0.14f);
    ModularGaugeComponents::AppendRadialArc(Buf, MiniBg);

    RadialArcParameters MiniFg = MiniBg;
    MiniFg.SweepAngleRad = 4.71239f * std::max(0.08f, RpmFrac);
    MiniFg.HaloRadiusPx  = 8.0f * Brt;
    MiniFg.StartColor    = DialTint;
    MiniFg.EndColor      = (RpmFrac > 0.80f) ? Theme.AlertCrimson : DialTint;
    ModularGaugeComponents::AppendRadialArc(Buf, MiniFg);

    // Flank dual rings (Fuel/Temp left, G-force right)
    AppendCircleShape(Buf, 200.0f, 274.0f, 112.0f, { 0.03f, 0.034f, 0.044f, 0.9f }, WithAlpha(DialTint, 0.45f * Brt), 2.0f);
    AppendTextCenter(Buf, Typeface, "RPM", 200.0f, 246.0f, 10.5f, Theme.InkMuted);
    char RpmShort[16] {};
    std::snprintf(RpmShort, sizeof(RpmShort), "%.1fk", Reading.EngineRpm * 0.001f);
    AppendTextCenter(Buf, Typeface, RpmShort, 200.0f, 278.0f, 24.0f, WithAlpha(Theme.InkPrimary, Brt), true);

    AppendCircleShape(Buf, 740.0f, 274.0f, 112.0f, { 0.03f, 0.034f, 0.044f, 0.9f }, WithAlpha(DialTint, 0.45f * Brt), 2.0f);
    AppendCircleShape(Buf, 740.0f, 274.0f, 58.0f, { 0.0f, 0.0f, 0.0f, 0.0f }, Theme.HairlineEdge, 1.0f);
    AppendCircleShape(Buf, 740.0f + Reading.LateralG * 34.0f, 274.0f - Reading.LongitudinalG * 34.0f,
                      10.0f, WithAlpha(DialTint, Brt), { 0.0f, 0.0f, 0.0f, 0.0f }, 0.0f, 4.0f * Brt);
    AppendTextCenter(Buf, Typeface, "G-METER", 740.0f, 344.0f, 9.5f, Theme.InkMuted);

    char LiveSpd[16] {};
    std::snprintf(LiveSpd, sizeof(LiveSpd), "%d", static_cast<int>(std::lround(Reading.SpeedKph)));
    AppendTextCenter(Buf, Typeface, LiveSpd, 470.0f, 260.0f, 76.0f, WithAlpha(Theme.InkPrimary, Brt), false, true);
    AppendTextCenter(Buf, Typeface, "km/h", 470.0f, 308.0f, 13.0f, Theme.InkSecondary);
    AppendTextCenter(Buf, Typeface, kClusterNames[Cfg.ClusterDesignIndex % 5u], 470.0f, 424.0f, 13.0f, DialTint, true);

    // Top-left preview mode chips (Live / Sweep / Idle)
    static constexpr std::array<const char*, 3u> kModes {{ "Live", "Sweep", "Idle" }};
    for (uint32_t I = 0u; I < 3u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectCockpitPreview, static_cast<uint16_t>(I),
                               68.0f + static_cast<float>(I) * 68.0f, 124.0f, 60.0f, 24.0f,
                               kModes[I], Cfg.CockpitPreviewMode == I, false, 10.5f);
    }

    // Right inspector panel (x = 934..1260, y = 98..452)
    AppendPanelRect(Buf, 1097.0f, 275.0f, 326.0f, 354.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectCockpitTab, 0u,
                           1016.0f, 126.0f, 140.0f, 28.0f, "Design", Cfg.CockpitRightTab == 0u, false, 11.5f);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectCockpitTab, 1u,
                           1176.0f, 126.0f, 140.0f, 28.0f, "Display", Cfg.CockpitRightTab == 1u, false, 11.5f);

    // Brightness slider
    char BrtBuf[32] {};
    std::snprintf(BrtBuf, sizeof(BrtBuf), "Cluster Brightness  %d%%", static_cast<int>(std::lround(Cfg.ClusterBrightness01 * 100.0f)));
    AppendTextLeft(Buf, Typeface, BrtBuf, 956.0f, 174.0f, 11.5f, Theme.InkSecondary, true);
    AppendPanelRect(Buf, 1097.0f, 204.0f, 280.0f, 20.0f, 10.0f, Theme.Surface2);
    const float Bfw = std::max(20.0f, 280.0f * Cfg.ClusterBrightness01);
    AppendPanelRect(Buf, 957.0f + 0.5f * Bfw, 204.0f, Bfw, 20.0f, 10.0f, Theme.Accent);
    PushTouchBox(Targets, FrontierOsTouchCommand::SetClusterBrightness, 0u, 1097.0f, 204.0f, 280.0f, 28.0f);

    // Toggles
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::ToggleBootSequence, 0u,
                           1097.0f, 258.0f, 280.0f, 34.0f,
                           Cfg.BootSequenceEnabled ? "Boot Animation: On" : "Boot Animation: Off", Cfg.BootSequenceEnabled, false, 11.5f);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::ToggleFollowDriveMode, 0u,
                           1097.0f, 304.0f, 280.0f, 34.0f,
                           Cfg.FollowDriveMode ? "Follow Drive Mode: On" : "Follow Drive Mode: Off", Cfg.FollowDriveMode, false, 11.5f);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::ToggleEnergyPods, 0u,
                           1097.0f, 350.0f, 280.0f, 34.0f,
                           Cfg.EnergyPodsVisible ? "Energy Pods: Visible" : "Energy Pods: Hidden", Cfg.EnergyPodsVisible, false, 11.5f);

    AppendTextCenter(Buf, Typeface, "Syncs directly with Slot 1 Cluster", 1097.0f, 408.0f, 10.5f, Theme.InkMuted);

    // Bottom 5 Cluster Design tiles (y = 468..646)
    for (uint32_t I = 0u; I < 5u; ++I)
    {
        const float W = 238.0f, H = 178.0f;
        const float Cx = 20.0f + static_cast<float>(I) * 250.0f + 0.5f * W;
        const float Cy = 557.0f;
        const bool Sel = (Cfg.ClusterDesignIndex == I);
        AppendPanelRect(Buf, Cx, Cy, W, H, 14.0f, Theme.Surface1, Sel ? Theme.Accent : Theme.HairlineEdge, Sel ? 2.0f : 1.0f);
        const VisualSubrectId Cid = static_cast<VisualSubrectId>(static_cast<uint8_t>(VisualSubrectId::ClusterPreview0) + I);
        AppendSheetSprite(Buf, Cid, Cx, Cy - 24.0f, 218.0f, 84.0f, 8.0f, false);
        AppendTextLeft(Buf, Typeface, kClusterNames[I], Cx - 0.5f * W + 14.0f, Cy + 44.0f, 13.0f, Theme.InkPrimary, true);
        AppendTextLeft(Buf, Typeface, Sel ? "Active Layout" : "Tap to Equip", Cx - 0.5f * W + 14.0f, Cy + 66.0f, 11.0f,
                       Sel ? Theme.Accent : Theme.InkMuted);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectClusterDesign, static_cast<uint16_t>(I), Cx, Cy, W, H);
    }
}

void EncodeExchangeApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Exchange", "0.08% Fee");

    static constexpr std::array<const char*, 6u> kCoinSymbols {{ "CR", "EPC", "PGM", "PXC", "GRD", "VLT" }};
    static constexpr std::array<float, 6u> kCoinUsd {{ 0.05f, 1.00f, 2.40f, 0.85f, 1.25f, 0.50f }};

    // Centered container (x = 148..1132, y = 114..646)
    AppendPanelRect(Buf, 640.0f, 380.0f, 984.0f, 532.0f, 22.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);

    // Tabs (Swap / Send / Buy / Convert)
    static constexpr std::array<const char*, 4u> kTabs {{ "Swap", "Send", "Buy", "Convert" }};
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectExchangeTab, static_cast<uint16_t>(I),
                               244.0f + static_cast<float>(I) * 114.0f, 152.0f, 102.0f, 30.0f,
                               kTabs[I], Cfg.ExchangeTabIndex == I, false, 12.0f);
    }

    // Left From / To panels
    const uint8_t FromIdx = Cfg.FromCoinIndex % 6u;
    const uint8_t ToIdx   = Cfg.ToCoinIndex % 6u;
    double AmountIn = 0.0;
    for (char C : Cfg.ExchangeAmountText)
    {
        if (C >= '0' && C <= '9') AmountIn = AmountIn * 10.0 + static_cast<double>(C - '0');
    }
    const double AmountOut = (AmountIn * kCoinUsd[FromIdx]) / std::max(0.01f, kCoinUsd[ToIdx]);

    // From panel
    AppendPanelRect(Buf, 480.0f, 256.0f, 614.0f, 120.0f, 16.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "From", 196.0f, 214.0f, 11.5f, Theme.InkMuted);
    const VisualSubrectId FromCoinSub = static_cast<VisualSubrectId>(static_cast<uint8_t>(VisualSubrectId::CoinTokenCr) + FromIdx);
    AppendSheetSprite(Buf, FromCoinSub, 218.0f, 260.0f, 40.0f, 40.0f, 20.0f, true);
    AppendTextLeft(Buf, Typeface, kCoinSymbols[FromIdx], 248.0f, 260.0f, 18.0f, Theme.InkPrimary, true);
    PushTouchBox(Targets, FrontierOsTouchCommand::SelectFromCoin, 0u, 240.0f, 260.0f, 140.0f, 52.0f);

    AppendTextRight(Buf, Typeface, Cfg.ExchangeAmountText.data(), 764.0f, 256.0f, 36.0f, Theme.InkPrimary, false, true);

    // Swap direction button
    AppendCircleShape(Buf, 480.0f, 326.0f, 36.0f, Theme.Surface3, Theme.HairlineEdge, 1.0f);
    AppendTextCenter(Buf, Typeface, "<>", 480.0f, 326.0f, 12.0f, Theme.Accent, true);
    PushTouchBox(Targets, FrontierOsTouchCommand::SwapCoinDirection, 0u, 480.0f, 326.0f, 40.0f, 40.0f);

    // To panel
    AppendPanelRect(Buf, 480.0f, 402.0f, 614.0f, 120.0f, 16.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "To (Estimated)", 196.0f, 360.0f, 11.5f, Theme.InkMuted);
    const VisualSubrectId ToCoinSub = static_cast<VisualSubrectId>(static_cast<uint8_t>(VisualSubrectId::CoinTokenCr) + ToIdx);
    AppendSheetSprite(Buf, ToCoinSub, 218.0f, 406.0f, 40.0f, 40.0f, 20.0f, true);
    AppendTextLeft(Buf, Typeface, kCoinSymbols[ToIdx], 248.0f, 406.0f, 18.0f, Theme.InkPrimary, true);
    PushTouchBox(Targets, FrontierOsTouchCommand::SelectToCoin, 0u, 240.0f, 406.0f, 140.0f, 52.0f);

    char OutStr[32] {};
    std::snprintf(OutStr, sizeof(OutStr), "%.2f", AmountOut);
    AppendTextRight(Buf, Typeface, OutStr, 764.0f, 404.0f, 34.0f, Theme.Accent, false, true);

    char BalLine[64] {};
    std::snprintf(BalLine, sizeof(BalLine), "Balance: %.0f EPC  ·  %.0f PGM", Cfg.EpcBalance, Cfg.PgmBalance);
    AppendTextLeft(Buf, Typeface, BalLine, 176.0f, 492.0f, 12.0f, Theme.InkSecondary);

    // Review Swap CTA
    AppendPanelRect(Buf, 480.0f, 566.0f, 614.0f, 52.0f, 26.0f, Theme.CtaSurface);
    AppendTextCenter(Buf, Typeface, "Execute Instant Swap", 480.0f, 566.0f, 14.5f, Theme.CtaInk, true);
    PushTouchBox(Targets, FrontierOsTouchCommand::ExecuteExchangeSwap, 0u, 480.0f, 566.0f, 614.0f, 52.0f);

    // Right: Percent chips + 3x4 circular keypad
    static constexpr std::array<const char*, 4u> kPcts {{ "25%", "50%", "75%", "Max" }};
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectExchangePercent, static_cast<uint16_t>(I),
                               846.0f + static_cast<float>(I) * 72.0f, 212.0f, 64.0f, 28.0f,
                               kPcts[I], Cfg.ExchangePercentIndex == I, false, 11.0f);
    }

    static constexpr std::array<const char*, 12u> kKeys {{
        "1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "DEL"
    }};
    for (uint32_t K = 0u; K < 12u; ++K)
    {
        const float Cx = 860.0f + static_cast<float>(K % 3u) * 94.0f;
        const float Cy = 282.0f + static_cast<float>(K / 3u) * 86.0f;
        AppendCircleShape(Buf, Cx, Cy, 70.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
        AppendTextCenter(Buf, Typeface, kKeys[K], Cx, Cy, K == 11u ? 13.0f : 22.0f, Theme.InkPrimary, K == 11u);
        PushTouchBox(Targets, FrontierOsTouchCommand::PressExchangeKeypad, static_cast<uint16_t>(K), Cx, Cy, 74.0f, 74.0f);
    }
}

void EncodeMarketplaceApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    char BalChip[32] {};
    std::snprintf(BalChip, sizeof(BalChip), "%.0f EPC", Cfg.EpcBalance);
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Marketplace", BalChip);

    static constexpr std::array<const char*, 8u> kTabs {{
        "Discover", "Games", "Magazines", "Themes", "Scenes", "Liveries", "Clusters", "Library"
    }};
    for (uint32_t I = 0u; I < 8u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectMarketTab, static_cast<uint16_t>(I),
                               84.0f + static_cast<float>(I) * 144.0f, 106.0f, 134.0f, 28.0f,
                               kTabs[I], Cfg.MarketTabIndex == I, false, 11.5f);
    }

    // Featured Neon Drift Banner (y = 136..364)
    AppendPanelRect(Buf, 640.0f, 250.0f, 1232.0f, 224.0f, 20.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendSheetSprite(Buf, VisualSubrectId::MarketGameNeonDrift, 640.0f, 250.0f, 1228.0f, 220.0f, 18.0f, false);
    AppendGradientRect(Buf, 640.0f, 250.0f, 1228.0f, 220.0f, 18.0f, BoxGradientDirection::HorizontalLinear,
                       { 0.04f, 0.045f, 0.06f, 0.88f }, { 0.04f, 0.045f, 0.06f, 0.15f });
    AppendTextLeft(Buf, Typeface, "FEATURED  ·  TIME-TRIAL DRIFT RACER", 60.0f, 186.0f, 11.0f, Theme.Accent, true);
    AppendTextLeft(Buf, Typeface, "Neon Drift", 60.0f, 224.0f, 34.0f, { 0.96f, 0.97f, 0.99f, 1.0f }, true);
    AppendTextLeft(Buf, Typeface, "Tuned Touge physics, cockpit telemetry & ghost replays.", 60.0f, 266.0f, 13.5f, { 1.0f, 1.0f, 1.0f, 0.78f });
    AppendPanelRect(Buf, 146.0f, 314.0f, 172.0f, 38.0f, 19.0f, Cfg.NeonDriftOwned ? Theme.OkGreen : Theme.CtaSurface);
    AppendTextCenter(Buf, Typeface, Cfg.NeonDriftOwned ? "Owned · Launch" : "Get · 1,200 EPC",
                     146.0f, 314.0f, 12.5f, Theme.CtaInk, true);
    PushTouchBox(Targets, FrontierOsTouchCommand::PurchaseNeonDrift, 0u, 146.0f, 314.0f, 172.0f, 38.0f);

    // Bottom 3 game tiles + 4 Magazine cover tiles
    struct MarketGame { const char* Title; const char* Price; VisualSubrectId Cover; };
    const std::array<MarketGame, 3u> Games {{
        { "Lane Rush",     "Free",    VisualSubrectId::MarketGameLaneRush },
        { "Brick Breaker", "400 EPC", VisualSubrectId::MarketGameBreaker },
        { "2048 Tiles",    "Free",    VisualSubrectId::MarketGameTiles2048 },
    }};
    for (uint32_t I = 0u; I < 3u; ++I)
    {
        const float W = 248.0f, H = 252.0f;
        const float Cx = 24.0f + static_cast<float>(I) * 260.0f + 0.5f * W;
        const float Cy = 514.0f;
        AppendPanelRect(Buf, Cx, Cy, W, H, 16.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
        AppendSheetSprite(Buf, Games[I].Cover, Cx, Cy - 42.0f, 224.0f, 126.0f, 10.0f, false);
        AppendTextLeft(Buf, Typeface, Games[I].Title, Cx - 110.0f, Cy + 50.0f, 14.5f, Theme.InkPrimary, true);
        AppendTextLeft(Buf, Typeface, Games[I].Price, Cx - 110.0f, Cy + 76.0f, 11.5f, Theme.Accent, true);
    }

    // 4 Magazine tiles on right
    struct MagTile { const char* Name; const char* Sub; RgbaColor Hue; VisualSubrectId Photo; };
    const std::array<MagTile, 4u> Mags {{
        { "APEX",         "Trackcraft", RgbaColor{1.00f,0.23f,0.31f,1.0f}, VisualSubrectId::GalleryPhoto0 },
        { "Torque",       "Engineering",RgbaColor{1.00f,0.82f,0.25f,1.0f}, VisualSubrectId::GalleryPhoto2 },
        { "GRID",         "Telemetry",  RgbaColor{0.56f,0.49f,1.00f,1.0f}, VisualSubrectId::GalleryPhoto4 },
        { "Atlas Drives", "Grand Tour", RgbaColor{0.24f,0.86f,0.52f,1.0f}, VisualSubrectId::GalleryPhoto6 },
    }};
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        const float W = 222.0f, H = 120.0f;
        const float Cx = 804.0f + static_cast<float>(I % 2u) * 234.0f + 0.5f * W;
        const float Cy = 448.0f + static_cast<float>(I / 2u) * 132.0f;
        AppendPanelRect(Buf, Cx, Cy, W, H, 14.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
        AppendSheetSprite(Buf, Mags[I].Photo, Cx, Cy, W - 4.0f, H - 4.0f, 12.0f, false);
        AppendPanelRect(Buf, Cx, Cy, W - 4.0f, H - 4.0f, 12.0f, { 0.04f, 0.045f, 0.06f, 0.62f });
        AppendTextLeft(Buf, Typeface, Mags[I].Name, Cx - 0.5f * W + 16.0f, Cy - 12.0f, 18.0f, Mags[I].Hue, true);
        AppendTextLeft(Buf, Typeface, Mags[I].Sub, Cx - 0.5f * W + 16.0f, Cy + 16.0f, 11.5f, { 1.0f, 1.0f, 1.0f, 0.85f });
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectMagazineIssue, static_cast<uint16_t>(I), Cx, Cy, W, H);
    }
}

void EncodeMessagesApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    static constexpr std::array<RgbaColor, 8u> kChatAccents {{
        { 0.243f, 0.569f, 1.000f, 1.0f }, { 0.239f, 0.863f, 0.518f, 1.0f },
        { 0.561f, 0.486f, 1.000f, 1.0f }, { 1.000f, 0.231f, 0.306f, 1.0f },
        { 0.980f, 0.540f, 0.140f, 1.0f }, { 0.098f, 0.839f, 0.910f, 1.0f },
        { 0.920f, 0.300f, 0.640f, 1.0f }, { 0.580f, 0.640f, 0.720f, 1.0f },
    }};
    const RgbaColor ChatCol = kChatAccents[Cfg.ChatAccentIndex % kChatAccents.size()];
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Messages", "3 Online");

    // Column 1: Conversations list (x = 20..312)
    AppendPanelRect(Buf, 166.0f, 372.0f, 292.0f, 548.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectMessagesSegment, 0u,
                           98.0f, 122.0f, 126.0f, 28.0f, "Chats", Cfg.MessagesSegmentIndex == 0u, false, 11.5f);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectMessagesSegment, 1u,
                           234.0f, 122.0f, 126.0f, 28.0f, "Contacts", Cfg.MessagesSegmentIndex == 1u, false, 11.5f);

    struct ThreadMeta { const char* Name; const char* Preview; const char* Initials; RgbaColor Disc; bool Unread; };
    const std::array<ThreadMeta, 7u> Threads {{
        { "Garage 7",      "Dinner tonight after quali?", "G7", { 0.24f, 0.57f, 1.00f, 1.0f }, true },
        { "Pit Crew",      "Front camber -2.1 set",       "PC", { 0.24f, 0.86f, 0.52f, 1.0f }, false },
        { "Sunday Brunch", "08:30 convoy at Pier 4",      "SB", { 0.96f, 0.54f, 0.14f, 1.0f }, false },
        { "Team Alpha",    "Sector 2 split looks quick",  "TA", { 0.56f, 0.49f, 1.00f, 1.0f }, true },
        { "Madison Jones", "Shared 2 track stills",       "MJ", { 0.92f, 0.30f, 0.64f, 1.0f }, false },
        { "Miguel Cohen",  "Checking oil temp now",       "MC", { 0.10f, 0.84f, 0.91f, 1.0f }, false },
        { "Lea Nor",       "Copy that, box next lap",     "LN", { 1.00f, 0.82f, 0.25f, 1.0f }, false },
    }};

    for (uint32_t I = 0u; I < Threads.size(); ++I)
    {
        const float Cy = 184.0f + static_cast<float>(I) * 68.0f;
        const bool Sel = (Cfg.SelectedThreadIndex == I);
        AppendPanelRect(Buf, 166.0f, Cy, 268.0f, 60.0f, 12.0f,
                        Sel ? Theme.Surface3 : Theme.Surface2, Sel ? ChatCol : Theme.HairlineEdge, Sel ? 1.5f : 1.0f);
        AppendCircleShape(Buf, 60.0f, Cy, 38.0f, Threads[I].Disc);
        AppendTextCenter(Buf, Typeface, Threads[I].Initials, 60.0f, Cy, 13.0f, Theme.CtaInk, true);
        AppendTextLeft(Buf, Typeface, Threads[I].Name, 88.0f, Cy - 10.0f, 13.0f, Theme.InkPrimary, true);
        AppendTextLeft(Buf, Typeface, Threads[I].Preview, 88.0f, Cy + 12.0f, 11.0f, Theme.InkSecondary);
        if (Threads[I].Unread)
        {
            AppendCircleShape(Buf, 282.0f, Cy - 10.0f, 9.0f, ChatCol);
        }
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectMessagesThread, static_cast<uint16_t>(I), 166.0f, Cy, 268.0f, 60.0f);
    }

    // Column 2: Active chat thread (x = 326..978)
    const auto& ActiveThread = Threads[Cfg.SelectedThreadIndex % Threads.size()];
    AppendPanelRect(Buf, 652.0f, 372.0f, 652.0f, 548.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendPanelRect(Buf, 652.0f, 126.0f, 650.0f, 52.0f, 16.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
    AppendCircleShape(Buf, 362.0f, 126.0f, 32.0f, ActiveThread.Disc);
    AppendTextCenter(Buf, Typeface, ActiveThread.Initials, 362.0f, 126.0f, 11.5f, Theme.CtaInk, true);
    AppendTextLeft(Buf, Typeface, ActiveThread.Name, 390.0f, 126.0f, 15.0f, Theme.InkPrimary, true);

    const float Scr = Cfg.MessagesScrollPx;
    // Chat bubbles
    AppendPanelRect(Buf, 502.0f, 206.0f - Scr, 312.0f, 46.0f, 16.0f, Theme.Surface2);
    AppendTextLeft(Buf, Typeface, "Paddock session ends at 19:30.", 364.0f, 206.0f - Scr, 12.5f, Theme.InkPrimary);

    AppendPanelRect(Buf, 780.0f, 268.0f - Scr, 324.0f, 46.0f, 16.0f, ChatCol);
    AppendTextLeft(Buf, Typeface, "Parked in Bay 4, data looks clean.", 634.0f, 268.0f - Scr, 12.5f, Theme.CtaInk, true);

    AppendSheetSprite(Buf, VisualSubrectId::GalleryPhoto0, 494.0f, 376.0f - Scr, 296.0f, 146.0f, 14.0f, false);

    AppendPanelRect(Buf, 514.0f, 480.0f - Scr, 336.0f, 46.0f, 16.0f, Theme.Surface2);
    AppendTextLeft(Buf, Typeface, ActiveThread.Preview, 364.0f, 480.0f - Scr, 12.5f, Theme.InkPrimary);

    if (Cfg.SentReplyCount > 0u)
    {
        AppendPanelRect(Buf, 796.0f, 542.0f - Scr, 292.0f, 44.0f, 16.0f, ChatCol);
        AppendTextLeft(Buf, Typeface, "On my way - ETA 8 min", 668.0f, 542.0f - Scr, 12.5f, Theme.CtaInk, true);
    }

    // Composer bar
    AppendPanelRect(Buf, 652.0f, 610.0f, 616.0f, 42.0f, 21.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Message Garage 7...", 366.0f, 610.0f, 12.5f, Theme.InkMuted);
    AppendPanelRect(Buf, 908.0f, 610.0f, 88.0f, 32.0f, 16.0f, ChatCol);
    AppendTextCenter(Buf, Typeface, "Send", 908.0f, 610.0f, 12.0f, Theme.CtaInk, true);
    PushTouchBox(Targets, FrontierOsTouchCommand::SendQuickChatReply, 0u, 908.0f, 610.0f, 96.0f, 38.0f);

    // Column 3: Details & Shared Photos (x = 992..1260)
    AppendPanelRect(Buf, 1126.0f, 372.0f, 268.0f, 548.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendCircleShape(Buf, 1126.0f, 162.0f, 64.0f, ActiveThread.Disc);
    AppendTextCenter(Buf, Typeface, ActiveThread.Initials, 1126.0f, 162.0f, 22.0f, Theme.CtaInk, true);
    AppendTextCenter(Buf, Typeface, ActiveThread.Name, 1126.0f, 210.0f, 14.5f, Theme.InkPrimary, true);

    AppendTextLeft(Buf, Typeface, "Theme Accent", 1014.0f, 258.0f, 11.5f, Theme.InkSecondary, true);
    for (uint32_t I = 0u; I < 8u; ++I)
    {
        const float Cx = 1028.0f + static_cast<float>(I % 4u) * 56.0f;
        const float Cy = 294.0f + static_cast<float>(I / 4u) * 38.0f;
        const bool Sel = (Cfg.ChatAccentIndex == I);
        AppendCircleShape(Buf, Cx, Cy, 26.0f, kChatAccents[I], Sel ? Theme.CtaSurface : Theme.HairlineEdge, Sel ? 2.5f : 1.0f);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectChatColor, static_cast<uint16_t>(I), Cx, Cy, 32.0f, 32.0f);
    }

    AppendTextLeft(Buf, Typeface, "Shared Photos", 1014.0f, 386.0f, 11.5f, Theme.InkSecondary, true);
    for (uint32_t I = 0u; I < 6u; ++I)
    {
        const float Cx = 1054.0f + static_cast<float>(I % 3u) * 72.0f;
        const float Cy = 436.0f + static_cast<float>(I / 3u) * 66.0f;
        const VisualSubrectId Pid = static_cast<VisualSubrectId>(static_cast<uint8_t>(VisualSubrectId::GalleryPhoto0) + I);
        AppendSheetSprite(Buf, Pid, Cx, Cy, 64.0f, 56.0f, 8.0f, false);
    }
}

void EncodeTeamRadioApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Team Radio", Cfg.RadioTransmitting ? "TX LIVE" : "Standby");

    // Left channels list (x = 20..314)
    AppendPanelRect(Buf, 167.0f, 372.0f, 294.0f, 548.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    struct RadioCh { const char* Name; const char* Freq; };
    const std::array<RadioCh, 5u> Channels {{
        { "Squad Alpha",   "148.250 MHz" },
        { "Team Frontier", "151.625 MHz" },
        { "Proximity",     "156.800 MHz" },
        { "Lobby",         "160.050 MHz" },
        { "Race Control",  "121.500 MHz" },
    }};
    for (uint32_t I = 0u; I < 5u; ++I)
    {
        const float Cy = 158.0f + static_cast<float>(I) * 76.0f;
        const bool Sel = (Cfg.RadioChannelIndex == I);
        AppendPanelRect(Buf, 167.0f, Cy, 268.0f, 64.0f, 14.0f,
                        Sel ? Theme.Surface3 : Theme.Surface2, Sel ? Theme.Accent : Theme.HairlineEdge, Sel ? 1.5f : 1.0f);
        AppendTextLeft(Buf, Typeface, Channels[I].Name, 48.0f, Cy - 10.0f, 13.5f, Theme.InkPrimary, true);
        AppendTextLeft(Buf, Typeface, Channels[I].Freq, 48.0f, Cy + 12.0f, 11.0f, Sel ? Theme.Accent : Theme.InkSecondary);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectRadioChannel, static_cast<uint16_t>(I), 167.0f, Cy, 268.0f, 64.0f);
    }
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::ToggleRadioMicMute, 0u,
                           167.0f, 588.0f, 268.0f, 40.0f,
                           Cfg.RadioMicMuted ? "Microphone Muted" : "Microphone Live", !Cfg.RadioMicMuted, false, 12.5f);

    // Right PTT + Oscilloscope + Callouts (x = 328..1260)
    AppendPanelRect(Buf, 794.0f, 372.0f, 932.0f, 548.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendTextCenter(Buf, Typeface, Channels[Cfg.RadioChannelIndex % 5u].Freq, 794.0f, 142.0f, 22.0f, Theme.Accent, true);

    // Waveform oscilloscope
    ModularGaugeComponents::AppendOscilloscopeStrip(Buf, 794.0f, 212.0f, 760.0f, 68.0f, 0.125f, 1.8f, 0.28f, 12.0f,
                                                    Cfg.RadioTransmitting ? Theme.AlertCrimson : Theme.Accent,
                                                    Cfg.RadioTransmitting ? Theme.AlertCrimson : Theme.Accent);

    // Giant PTT disc
    const RgbaColor PttRing = Cfg.RadioTransmitting ? Theme.AlertCrimson : Theme.Accent;
    AppendCircleShape(Buf, 794.0f, 354.0f, 152.0f, WithAlpha(PttRing, 0.16f), PttRing, 2.5f, Cfg.RadioTransmitting ? 14.0f : 4.0f);
    AppendCircleShape(Buf, 794.0f, 354.0f, 118.0f, Cfg.RadioTransmitting ? Theme.AlertCrimson : Theme.Surface2);
    AppendTextCenter(Buf, Typeface, Cfg.RadioTransmitting ? "TX ON" : "HOLD PTT", 794.0f, 354.0f, 16.0f, Theme.InkPrimary, true);
    PushTouchBox(Targets, FrontierOsTouchCommand::ToggleRadioTransmit, 0u, 794.0f, 354.0f, 156.0f, 156.0f);

    // 6 Quick Callouts
    static constexpr std::array<const char*, 6u> kCallouts {{
        "Box this lap", "Clear track", "Watch Turn 1", "Fuel save", "Push now", "Copy that"
    }};
    for (uint32_t I = 0u; I < 6u; ++I)
    {
        const float Cx = 532.0f + static_cast<float>(I % 3u) * 262.0f;
        const float Cy = 524.0f + static_cast<float>(I / 3u) * 48.0f;
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SendRadioCallout, static_cast<uint16_t>(I),
                               Cx, Cy, 240.0f, 36.0f, kCallouts[I], Cfg.LastCalloutIndex == I, false, 12.0f);
    }
}

//------------------------------------------------------------------------------------------------------------------------
//                                  APPS 10..14: CONNECT / WALLET / GALLERY / SETTINGS / MAGAZINES
//------------------------------------------------------------------------------------------------------------------------

void EncodeConnectApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Connect", "Connected");

    // Browser Tabs + URL bar
    static constexpr std::array<const char*, 3u> kTabs {{ "Lobby Browser", "Friends (4)", "Leaderboard" }};
    for (uint32_t I = 0u; I < 3u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectConnectTab, static_cast<uint16_t>(I),
                               130.0f + static_cast<float>(I) * 184.0f, 108.0f, 172.0f, 28.0f,
                               kTabs[I], Cfg.ConnectTabIndex == I, false, 11.5f);
    }
    AppendPanelRect(Buf, 948.0f, 108.0f, 616.0f, 30.0f, 15.0f, Theme.Surface2, Theme.HairlineEdge, 1.0f);
    AppendCircleShape(Buf, 660.0f, 108.0f, 8.0f, Theme.OkGreen);
    AppendTextLeft(Buf, Typeface, "frontier://connect/session-eu-west", 676.0f, 108.0f, 11.5f, Theme.InkSecondary);

    // 4 Relay Networks
    static constexpr std::array<std::pair<const char*, const char*>, 4u> kNets {{
        { "Epic Online",     "18 ms · Matchmaking" },
        { "Photon Cloud",    "22 ms · Telemetry" },
        { "Amazon GameLift", "29 ms · Dedicated" },
        { "Custom Server",   "LAN Direct" },
    }};
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        const float W = 294.0f, H = 96.0f;
        const float Cx = 24.0f + static_cast<float>(I) * 310.0f + 0.5f * W;
        const float Cy = 194.0f;
        const bool Sel = (Cfg.ConnectRelayIndex == I);
        AppendPanelRect(Buf, Cx, Cy, W, H, 16.0f, Theme.Surface1, Sel ? Theme.Accent : Theme.HairlineEdge, Sel ? 2.0f : 1.0f);
        AppendTextLeft(Buf, Typeface, kNets[I].first, Cx - 0.5f * W + 16.0f, Cy - 14.0f, 15.0f, Theme.InkPrimary, true);
        AppendTextLeft(Buf, Typeface, kNets[I].second, Cx - 0.5f * W + 16.0f, Cy + 14.0f, 11.5f, Sel ? Theme.OkGreen : Theme.InkSecondary);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectConnectRelay, static_cast<uint16_t>(I), Cx, Cy, W, H);
    }

    // Active Lobbies Directory Container
    AppendPanelRect(Buf, 640.0f, 456.0f, 1232.0f, 384.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Active Sessions", 48.0f, 292.0f, 15.0f, Theme.InkPrimary, true);

    struct RoomEntry { const char* Title; const char* Mode; const char* Players; const char* Ping; };
    const std::array<RoomEntry, 3u> Rooms {{
        { "Canyon Circuit GT3",     "Time Attack", "6 / 12 Drivers", "19 ms" },
        { "Lane Rush Duels",        "Arcade Head-to-Head", "4 / 8 Drivers",  "24 ms" },
        { "Summit Ring Qualifying", "Open Paddock", "9 / 16 Drivers", "21 ms" },
    }};
    for (uint32_t I = 0u; I < 3u; ++I)
    {
        const float Cy = 376.0f + static_cast<float>(I) * 90.0f;
        const bool Sel = (Cfg.ConnectRoomIndex == I);
        AppendPanelRect(Buf, 640.0f, Cy, 1180.0f, 74.0f, 14.0f,
                        Sel ? Theme.Surface3 : Theme.Surface2, Sel ? Theme.Accent : Theme.HairlineEdge, 1.0f);
        AppendTextLeft(Buf, Typeface, Rooms[I].Title, 74.0f, Cy - 12.0f, 15.0f, Theme.InkPrimary, true);
        AppendTextLeft(Buf, Typeface, Rooms[I].Mode, 74.0f, Cy + 14.0f, 11.5f, Theme.InkSecondary);
        AppendTextRight(Buf, Typeface, Rooms[I].Players, 1020.0f, Cy, 13.0f, Theme.InkPrimary);
        AppendPanelRect(Buf, 1152.0f, Cy, 108.0f, 34.0f, 17.0f, Sel ? Theme.Accent : Theme.CtaSurface);
        AppendTextCenter(Buf, Typeface, Sel ? "Joined" : "Join Room", 1152.0f, Cy, 11.5f, Theme.CtaInk, true);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectConnectRoom, static_cast<uint16_t>(I), 640.0f, Cy, 1180.0f, 74.0f);
    }
}

void EncodeWalletApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Wallet", "Xsolla Pay");

    // Top tabs
    static constexpr std::array<const char*, 3u> kTabs {{ "Wallet", "Cards", "History" }};
    for (uint32_t I = 0u; I < 3u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::SelectWalletTab, static_cast<uint16_t>(I),
                               102.0f + static_cast<float>(I) * 124.0f, 108.0f, 112.0f, 28.0f,
                               kTabs[I], Cfg.WalletTabIndex == I, false, 11.5f);
    }

    // Left funds panel
    AppendPanelRect(Buf, 368.0f, 300.0f, 692.0f, 316.0f, 20.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Available Funds", 50.0f, 178.0f, 12.5f, Theme.InkSecondary, true);
    char UsdTxt[32] {};
    std::snprintf(UsdTxt, sizeof(UsdTxt), "$%.2f USD", Cfg.UsdBalance);
    AppendTextLeft(Buf, Typeface, UsdTxt, 50.0f, 232.0f, 44.0f, Theme.InkPrimary, true);
    AppendTextLeft(Buf, Typeface, "Verified Xsolla instant settlement enabled", 50.0f, 286.0f, 12.0f, Theme.OkGreen);

    static constexpr std::array<const char*, 4u> kTopUps {{ "+$5", "+$10", "+$25", "+$50" }};
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::AddWalletFunds, static_cast<uint16_t>(I),
                               114.0f + static_cast<float>(I) * 144.0f, 376.0f, 128.0f, 42.0f,
                               kTopUps[I], false, false, 14.0f);
    }

    // Right Carbon Membership Plaque (1.586 ISO ID-1 aspect ratio = 420 x 264)
    static constexpr std::array<const char*, 4u> kTiers {{ "CARBON", "TITANIUM", "AURUM", "IRIDIUM" }};
    static constexpr std::array<RgbaColor, 4u> kTierCols {{
        { 0.14f, 0.15f, 0.18f, 1.0f }, { 0.42f, 0.46f, 0.54f, 1.0f },
        { 0.72f, 0.56f, 0.22f, 1.0f }, { 0.26f, 0.34f, 0.62f, 1.0f },
    }};
    const uint8_t TierIdx = Cfg.WalletTierIndex % 4u;
    AppendPanelRect(Buf, 994.0f, 300.0f, 520.0f, 316.0f, 20.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendPanelRect(Buf, 994.0f, 282.0f, 404.0f, 254.0f, 18.0f, kTierCols[TierIdx], WithAlpha(Theme.InkPrimary, 0.24f), 1.5f);
    AppendSheetSprite(Buf, VisualSubrectId::CarbonWeavePattern, 994.0f, 282.0f, 400.0f, 250.0f,
                      16.0f, false, WithAlpha(kTierCols[TierIdx], 0.48f));
    AppendPanelRect(Buf, 842.0f, 246.0f, 48.0f, 34.0f, 6.0f, { 0.85f, 0.68f, 0.32f, 1.0f });
    AppendTextLeft(Buf, Typeface, "FRONTIER OS", 818.0f, 188.0f, 12.0f, Theme.InkPrimary, true);
    AppendTextRight(Buf, Typeface, kTiers[TierIdx], 1168.0f, 188.0f, 12.5f, Theme.Accent, true);
    AppendTextLeft(Buf, Typeface, "4892  ····  ····  3720", 818.0f, 322.0f, 16.0f, Theme.InkPrimary, true);
    AppendTextLeft(Buf, Typeface, "DRIVER PASS", 818.0f, 366.0f, 12.0f, Theme.InkSecondary, true);
    PushTouchBox(Targets, FrontierOsTouchCommand::SelectWalletTier, static_cast<uint16_t>((TierIdx + 1u) % 4u),
                 994.0f, 282.0f, 404.0f, 254.0f);

    // Bottom recent activity
    AppendPanelRect(Buf, 640.0f, 560.0f, 1232.0f, 174.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, "Recent Wallet Activity", 48.0f, 498.0f, 14.0f, Theme.InkPrimary, true);
    AppendTextLeft(Buf, Typeface, "Top up via Xsolla Instant   ·   +$25.00 USD", 48.0f, 542.0f, 12.5f, Theme.OkGreen);
    AppendTextLeft(Buf, Typeface, "Paint Workshop · Glacier Silver   ·   -150 PGM", 48.0f, 578.0f, 12.5f, Theme.InkSecondary);
    AppendTextLeft(Buf, Typeface, "Energy DC Fast Charge 150 kW   ·   -18.40 VLT", 48.0f, 612.0f, 12.5f, Theme.InkSecondary);
}

void EncodeGalleryApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Gallery", "December 2026");

    // Left album tabs (x = 20..246)
    AppendPanelRect(Buf, 133.0f, 372.0f, 226.0f, 548.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    static constexpr std::array<std::pair<const char*, const char*>, 5u> kAlbums {{
        { "All photos",  "8" }, { "Favourites", "1" }, { "Garage", "0" }, { "Wallpapers", "8" }, { "Imported", "0" }
    }};
    for (uint32_t I = 0u; I < 5u; ++I)
    {
        const float Cy = 148.0f + static_cast<float>(I) * 52.0f;
        const bool Sel = (Cfg.GalleryAlbumIndex == I);
        AppendPanelRect(Buf, 133.0f, Cy, 204.0f, 42.0f, 12.0f,
                        Sel ? Theme.Surface3 : Theme.Surface2, Sel ? Theme.Accent : Theme.HairlineEdge, Sel ? 1.5f : 1.0f);
        AppendTextLeft(Buf, Typeface, kAlbums[I].first, 46.0f, Cy, 12.0f, Theme.InkPrimary, Sel);
        AppendTextRight(Buf, Typeface, kAlbums[I].second, 218.0f, Cy, 11.5f, Theme.InkMuted);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectGalleryAlbum, static_cast<uint16_t>(I), 133.0f, Cy, 204.0f, 42.0f);
    }

    // Selected photo wallpaper controls
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::TogglePhotoFavourite, 0u,
                           133.0f, 486.0f, 196.0f, 34.0f,
                           ((Cfg.FavouritePhotoMask >> Cfg.SelectedPhotoIndex) & 1u) ? "Favourited" : "Add Favourite",
                           ((Cfg.FavouritePhotoMask >> Cfg.SelectedPhotoIndex) & 1u) != 0u, false, 11.5f);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::AssignHomeWallpaper, 0u,
                           133.0f, 534.0f, 196.0f, 34.0f, "Set Home Wallpaper",
                           Cfg.HomeWallpaperIndex == Cfg.SelectedPhotoIndex, false, 11.5f);
    AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::AssignLockWallpaper, 0u,
                           133.0f, 582.0f, 196.0f, 34.0f, "Set Lock Wallpaper",
                           Cfg.LockWallpaperIndex == Cfg.SelectedPhotoIndex, false, 11.5f);

    // Right 4x2 16:9 photo grid (x = 260..1260)
    for (uint32_t I = 0u; I < 8u; ++I)
    {
        const uint32_t C = I % 4u;
        const uint32_t R = I / 4u;
        const float W = 236.0f, H = 136.0f;
        const float Cx = 262.0f + static_cast<float>(C) * 252.0f + 0.5f * W;
        const float Cy = 178.0f + static_cast<float>(R) * 164.0f;
        const bool Sel = (Cfg.SelectedPhotoIndex == I);
        AppendPanelRect(Buf, Cx, Cy, W + 6.0f, H + 6.0f, 14.0f,
                        Sel ? Theme.Accent : Theme.Surface1, Theme.HairlineEdge, 1.0f);
        const VisualSubrectId Pid = static_cast<VisualSubrectId>(static_cast<uint8_t>(VisualSubrectId::GalleryPhoto0) + I);
        AppendSheetSprite(Buf, Pid, Cx, Cy, W, H, 12.0f, false);

        if ((Cfg.FavouritePhotoMask >> I) & 1u)
        {
            AppendPanelRect(Buf, Cx + 86.0f, Cy - 46.0f, 44.0f, 20.0f, 10.0f, { 0.05f, 0.05f, 0.07f, 0.78f });
            AppendTextCenter(Buf, Typeface, "FAV", Cx + 86.0f, Cy - 46.0f, 9.5f, Theme.WarnAmber, true);
        }
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectGalleryPhoto, static_cast<uint16_t>(I), Cx, Cy, W, H);
    }

    // Large preview footer summary
    char SelTxt[64] {};
    std::snprintf(SelTxt, sizeof(SelTxt), "Selected Frame 0%u  ·  3840 × 2160 HDR Still", static_cast<unsigned>(Cfg.SelectedPhotoIndex + 1u));
    AppendPanelRect(Buf, 760.0f, 540.0f, 996.0f, 120.0f, 16.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    const VisualSubrectId SelPid = static_cast<VisualSubrectId>(
        static_cast<uint8_t>(VisualSubrectId::GalleryPhoto0) + (Cfg.SelectedPhotoIndex % 8u));
    AppendSheetSprite(Buf, SelPid, 356.0f, 540.0f, 160.0f, 90.0f, 10.0f, false);
    AppendTextLeft(Buf, Typeface, SelTxt, 456.0f, 524.0f, 14.5f, Theme.InkPrimary, true);
    AppendTextLeft(Buf, Typeface, "Tap Set Home Wallpaper on left to update live OS backdrop", 456.0f, 554.0f, 12.0f, Theme.InkSecondary);
}

void EncodeSettingsApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Settings", "v3.7.2");

    // Left 12 categories (x = 20..286)
    AppendPanelRect(Buf, 153.0f, 372.0f, 266.0f, 548.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    static constexpr std::array<const char*, 12u> kCats {{
        "Display", "Theme", "Wallpaper", "Screensaver", "Dock", "Navigation",
        "Sound", "Network", "Units", "Language", "Apps", "About"
    }};
    for (uint32_t I = 0u; I < 12u; ++I)
    {
        const float Cy = 122.0f + static_cast<float>(I) * 44.0f;
        const bool Sel = (Cfg.SettingsCategoryIndex == I);
        AppendPanelRect(Buf, 153.0f, Cy, 240.0f, 36.0f, 10.0f,
                        Sel ? Theme.Accent : Theme.Surface2, Theme.HairlineEdge, 1.0f);
        AppendTextLeft(Buf, Typeface, kCats[I], 48.0f, Cy, 12.5f, Sel ? Theme.CtaInk : Theme.InkPrimary, Sel);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectSettingsCategory, static_cast<uint16_t>(I), 153.0f, Cy, 240.0f, 36.0f);
    }

    // Right settings detail pane (x = 304..1260)
    AppendPanelRect(Buf, 782.0f, 372.0f, 956.0f, 548.0f, 18.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendTextLeft(Buf, Typeface, kCats[Cfg.SettingsCategoryIndex % 12u], 338.0f, 134.0f, 20.0f, Theme.InkPrimary, true);

    // Appearance Themes (Midnight / Graphite / Day)
    AppendTextLeft(Buf, Typeface, "Interface Theme", 338.0f, 180.0f, 13.0f, Theme.InkSecondary, true);
    struct ThemeOpt { const char* Name; RgbaColor Bg; RgbaColor Ink; };
    const std::array<ThemeOpt, 3u> ThOpts {{
        { "Midnight", { 0.051f, 0.051f, 0.059f, 1.0f }, { 0.95f, 0.95f, 0.96f, 1.0f } },
        { "Graphite", { 0.102f, 0.106f, 0.125f, 1.0f }, { 0.95f, 0.95f, 0.96f, 1.0f } },
        { "Daylight", { 0.933f, 0.941f, 0.957f, 1.0f }, { 0.08f, 0.09f, 0.10f, 1.0f } },
    }};
    for (uint32_t I = 0u; I < 3u; ++I)
    {
        const float W = 280.0f, H = 96.0f;
        const float Cx = 338.0f + static_cast<float>(I) * 296.0f + 0.5f * W;
        const float Cy = 248.0f;
        const bool Sel = (Cfg.OsThemeIndex == I);
        AppendPanelRect(Buf, Cx, Cy, W, H, 14.0f, ThOpts[I].Bg, Sel ? Theme.Accent : Theme.HairlineEdge, Sel ? 2.5f : 1.0f);
        AppendTextCenter(Buf, Typeface, ThOpts[I].Name, Cx, Cy, 15.0f, ThOpts[I].Ink, true);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectOsTheme, static_cast<uint16_t>(I), Cx, Cy, W, H);
    }

    // 7 Accent Color Swatches
    AppendTextLeft(Buf, Typeface, "System Accent Color", 338.0f, 336.0f, 13.0f, Theme.InkSecondary, true);
    static constexpr std::array<const char*, 7u> kAccentNames {{
        "Blue", "Emerald", "Violet", "Crimson", "Amber", "Cyan", "Ice"
    }};
    for (uint32_t I = 0u; I < 7u; ++I)
    {
        const float Cx = 384.0f + static_cast<float>(I) * 124.0f;
        const float Cy = 386.0f;
        const bool Sel = (Cfg.AccentColorIndex == I);
        AppendCircleShape(Buf, Cx, Cy, 44.0f, ResolveOsAccent(static_cast<uint8_t>(I)),
                          Sel ? Theme.InkPrimary : Theme.HairlineEdge, Sel ? 2.5f : 1.0f);
        AppendTextCenter(Buf, Typeface, kAccentNames[I], Cx, Cy + 36.0f, 11.0f, Sel ? Theme.InkPrimary : Theme.InkSecondary, Sel);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectOsAccent, static_cast<uint16_t>(I), Cx, Cy, 54.0f, 68.0f);
    }

    // Quick behavioral & Screensaver toggles
    const std::array<std::pair<const char*, bool>, 4u> Switches {{
        { "24-Hour Clock", Cfg.TwentyFourHourClock },
        { "Night Light",   Cfg.NightLightEnabled },
        { "Metric Units",  Cfg.MetricUnitsEnabled },
        { "Screensaver",   Cfg.ScreensaverEnabled },
    }};
    for (uint32_t I = 0u; I < 4u; ++I)
    {
        const float Cx = 548.0f + static_cast<float>(I % 2u) * 450.0f;
        const float Cy = 492.0f + static_cast<float>(I / 2u) * 58.0f;
        AppendHoverableCapsule(Buf, Targets, Typeface, Theme, FrontierOsTouchCommand::ToggleSettingSwitch, static_cast<uint16_t>(I),
                               Cx, Cy, 420.0f, 44.0f, Switches[I].first, Switches[I].second, false, 12.5f);
    }

    AppendTextLeft(Buf, Typeface, "Frontier OS 3.7.2 Graphite v3.1  ·  Pure SDF Shader Surface",
                   338.0f, 608.0f, 12.0f, Theme.InkMuted);
}

void EncodeMagazinesApp(
    InstrumentPrimitiveBuffer&            Buf,
    std::vector<FrontierOsTouchTarget>&   Targets,
    const ProceduralTypefaceSheet&        Typeface,
    const OsVisualTheme&                  Theme,
    const FrontierOsSurfaceConfiguration& Cfg)
{
    EncodeApplicationBar(Buf, Targets, Typeface, Theme, "Magazines", "Issue 48");

    struct MagIssue { const char* Name; const char* Headline; const char* Copy; RgbaColor Accent; VisualSubrectId Img; };
    const std::array<MagIssue, 4u> Issues {{
        { "APEX",         "Night Touge Setup Guide",   "Spring rates, differential preload & cold-tyre pressure targets.", { 1.00f,0.23f,0.31f,1.0f }, VisualSubrectId::GalleryPhoto0 },
        { "Torque",       "Inside Twin-Turbo Cooling", "Transient boost response above 5,000 rpm under sustained load.",   { 1.00f,0.82f,0.25f,1.0f }, VisualSubrectId::GalleryPhoto2 },
        { "GRID",         "Telemetry That Wins Races", "Reading slip angle vs trail braking at corner entry.",             { 0.56f,0.49f,1.00f,1.0f }, VisualSubrectId::GalleryPhoto4 },
        { "Atlas Drives", "Alpine Pass Dawn Run",      "High-altitude grand touring in Controlled Integrator.",          { 0.24f,0.86f,0.52f,1.0f }, VisualSubrectId::GalleryPhoto6 },
    }};

    for (uint32_t I = 0u; I < 4u; ++I)
    {
        const float W = 286.0f, H = 200.0f;
        const float Cx = 24.0f + static_cast<float>(I) * 310.0f + 0.5f * W;
        const float Cy = 204.0f;
        const bool Sel = (Cfg.SelectedMagazineIndex == I);
        AppendPanelRect(Buf, Cx, Cy, W, H, 16.0f, Theme.Surface1, Sel ? Issues[I].Accent : Theme.HairlineEdge, Sel ? 2.5f : 1.0f);
        AppendSheetSprite(Buf, Issues[I].Img, Cx, Cy, W - 6.0f, H - 6.0f, 14.0f, false);
        AppendPanelRect(Buf, Cx, Cy, W - 6.0f, H - 6.0f, 14.0f, { 0.04f, 0.045f, 0.06f, 0.58f });
        AppendTextLeft(Buf, Typeface, Issues[I].Name, Cx - 0.5f * W + 18.0f, Cy - 46.0f, 22.0f, Issues[I].Accent, true);
        AppendTextLeft(Buf, Typeface, Issues[I].Headline, Cx - 0.5f * W + 18.0f, Cy + 44.0f, 13.0f, { 0.96f, 0.97f, 0.98f, 1.0f }, true);
        PushTouchBox(Targets, FrontierOsTouchCommand::SelectMagazineIssue, static_cast<uint16_t>(I), Cx, Cy, W, H);
    }

    const auto& Active = Issues[Cfg.SelectedMagazineIndex % 4u];
    AppendPanelRect(Buf, 640.0f, 488.0f, 1232.0f, 326.0f, 20.0f, Theme.Surface1, Theme.HairlineEdge, 1.0f);
    AppendSheetSprite(Buf, Active.Img, 250.0f, 488.0f, 384.0f, 276.0f, 14.0f, false);
    AppendTextLeft(Buf, Typeface, Active.Name, 476.0f, 386.0f, 16.0f, Active.Accent, true);
    AppendTextLeft(Buf, Typeface, Active.Headline, 476.0f, 424.0f, 26.0f, Theme.InkPrimary, true);
    AppendTextLeft(Buf, Typeface, Active.Copy, 476.0f, 470.0f, 14.0f, Theme.InkSecondary);
    AppendTextLeft(Buf, Typeface, "Offline article cached in Frontier OS Library · Swipe page to continue",
                   476.0f, 520.0f, 12.0f, Theme.InkMuted);
}

} // namespace

//------------------------------------------------------------------------------------------------------------------------
//                                           FRONTIER OS HMI ENCODER METHODS
//------------------------------------------------------------------------------------------------------------------------

void FrontierOsHmiEncoder::Initialize()
{
    TouchTargets_.reserve(128u);
    WaveformRgba8_.assign(static_cast<std::size_t>(WaveformSampleCount) * WaveformChannelCount * 4u, 128u);
}

void FrontierOsHmiEncoder::EncodeSurface(
    InstrumentPrimitiveBuffer&            Buffer,
    const ProceduralTypefaceSheet&        Typeface,
    const VehicleInstrumentReading&       Reading,
    const FrontierOsSurfaceConfiguration& OsConfiguration)
{
    Buffer.ConfigureSurface(DefaultWidthPx, DefaultHeightPx);
    Buffer.ResetEntries();
    TouchTargets_.clear();

    const OsVisualTheme Theme = ResolveTheme(OsConfiguration);

    // Night-light subtle warm overlay applied across content if enabled
    switch (OsConfiguration.ActiveScreen)
    {
        case FrontierOsScreenId::LockScreen:
            EncodeLockScreen(Buffer, TouchTargets_, Typeface, Theme, Reading, OsConfiguration);
            break;
        case FrontierOsScreenId::HomeScreen:
            EncodeHomeScreen(Buffer, TouchTargets_, Typeface, Theme, Reading, OsConfiguration);
            break;
        case FrontierOsScreenId::AppDrawer:
            EncodeAppDrawer(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::QuickShade:
            EncodeQuickShade(Buffer, TouchTargets_, Typeface, Theme, Reading, OsConfiguration);
            break;
        case FrontierOsScreenId::ConfiguratorApp:
            EncodeConfiguratorApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::PaintApp:
            EncodePaintApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::LightingApp:
            EncodeLightingApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::TelemetryApp:
            EncodeTelemetryApp(Buffer, TouchTargets_, Typeface, Theme, Reading, OsConfiguration);
            break;
        case FrontierOsScreenId::EnergyApp:
            EncodeEnergyApp(Buffer, TouchTargets_, Typeface, Theme, Reading, OsConfiguration);
            break;
        case FrontierOsScreenId::CockpitApp:
            EncodeCockpitApp(Buffer, TouchTargets_, Typeface, Theme, Reading, OsConfiguration);
            break;
        case FrontierOsScreenId::ExchangeApp:
            EncodeExchangeApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::MarketplaceApp:
            EncodeMarketplaceApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::MessagesApp:
            EncodeMessagesApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::TeamRadioApp:
            EncodeTeamRadioApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::ConnectApp:
            EncodeConnectApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::WalletApp:
            EncodeWalletApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::GalleryApp:
            EncodeGalleryApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::SettingsApp:
            EncodeSettingsApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        case FrontierOsScreenId::MagazinesApp:
            EncodeMagazinesApp(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
            break;
        default:
            EncodeHomeScreen(Buffer, TouchTargets_, Typeface, Theme, Reading, OsConfiguration);
            break;
    }

    // Persistent foreground chrome (highest hit priority)
    EncodeStatusStrip(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);
    EncodeBottomCapsuleBar(Buffer, TouchTargets_, Typeface, Theme, OsConfiguration);

    if (OsConfiguration.ToastRemainingSec > 0.01f && OsConfiguration.ToastLabel[0] != '\0')
    {
        AppendPanelRect(Buffer, 640.0f, 616.0f, 340.0f, 34.0f, 17.0f, Theme.Surface3, Theme.Accent, 1.0f);
        AppendTextCenter(Buffer, Typeface, OsConfiguration.ToastLabel.data(), 640.0f, 616.0f, 11.5f, Theme.InkPrimary, true);
    }
    if (OsConfiguration.NightLightEnabled)
    {
        AppendPanelRect(Buffer, 640.0f, 360.0f, 1280.0f, 720.0f, 0.0f, { 1.0f, 0.56f, 0.14f, 0.08f });
    }
}

void FrontierOsHmiEncoder::AdvanceWaveformSamples(
    const VehicleInstrumentReading&       Reading,
    const FrontierOsSurfaceConfiguration& OsConfiguration) noexcept
{
    if (WaveformRgba8_.size() != static_cast<std::size_t>(WaveformSampleCount) * WaveformChannelCount * 4u)
    {
        Initialize();
    }
    const float Phase = OsConfiguration.ElapsedSec * 12.0f;
    const float VoiceAmp = OsConfiguration.RadioTransmitting ? 0.85f : 0.12f;
    for (uint32_t X = 0u; X < WaveformSampleCount; ++X)
    {
        const float U = static_cast<float>(X) / static_cast<float>(WaveformSampleCount - 1u);
        const float Env = std::sin(U * 3.14159265f);
        const float W0 = 0.5f + 0.45f * VoiceAmp * Env * std::sin(U * 26.0f + Phase) * std::cos(U * 9.0f - Phase * 0.4f);
        const uint8_t B0 = static_cast<uint8_t>(std::clamp(std::lround(W0 * 255.0f), 0l, 255l));
        const std::size_t P0 = static_cast<std::size_t>(X) * 4u;
        WaveformRgba8_[P0 + 0u] = B0;
        WaveformRgba8_[P0 + 1u] = B0;
        WaveformRgba8_[P0 + 2u] = B0;
        WaveformRgba8_[P0 + 3u] = 255u;
    }
    ++WaveCursor_;
    (void)Reading;
}

FrontierOsTouchResult FrontierOsHmiEncoder::ResolveTouchCommand(float NormalizedU, float NormalizedV) const noexcept
{
    const float Px = std::clamp(NormalizedU, 0.0f, 1.0f) * kUiW;
    const float Py = std::clamp(NormalizedV, 0.0f, 1.0f) * kUiH;
    for (auto It = TouchTargets_.rbegin(); It != TouchTargets_.rend(); ++It)
    {
        if (Px >= It->MinX && Px <= It->MaxX && Py >= It->MinY && Py <= It->MaxY)
        {
            const float W = std::max(1.0f, It->MaxX - It->MinX);
            const float H = std::max(1.0f, It->MaxY - It->MinY);
            return { It->Command, It->PayloadIndex, (Px - It->MinX) / W, (Py - It->MinY) / H };
        }
    }
    return {};
}

void FrontierOsHmiEncoder::ApplyTouchCommand(
    const FrontierOsTouchResult&    Touch,
    FrontierOsSurfaceConfiguration& Cfg) noexcept
{
    auto SetToast = [&](const char* Msg)
    {
        std::snprintf(Cfg.ToastLabel.data(), Cfg.ToastLabel.size(), "%s", Msg);
        Cfg.ToastRemainingSec = 2.4f;
    };

    switch (Touch.Command)
    {
        case FrontierOsTouchCommand::UnlockScreen:
            Cfg.ActiveScreen = FrontierOsScreenId::HomeScreen;
            break;
        case FrontierOsTouchCommand::LockDevice:
            Cfg.ActiveScreen = FrontierOsScreenId::LockScreen;
            break;
        case FrontierOsTouchCommand::NavigateHome:
            Cfg.PreviousScreen = Cfg.ActiveScreen;
            Cfg.ActiveScreen   = FrontierOsScreenId::HomeScreen;
            break;
        case FrontierOsTouchCommand::NavigateBack:
            Cfg.ActiveScreen = (Cfg.ActiveScreen == FrontierOsScreenId::MagazinesApp &&
                                Cfg.PreviousScreen == FrontierOsScreenId::MarketplaceApp)
                ? FrontierOsScreenId::MarketplaceApp
                : FrontierOsScreenId::AppDrawer;
            break;
        case FrontierOsTouchCommand::ToggleDrawer:
            Cfg.ActiveScreen = (Cfg.ActiveScreen == FrontierOsScreenId::AppDrawer)
                ? FrontierOsScreenId::HomeScreen
                : FrontierOsScreenId::AppDrawer;
            break;
        case FrontierOsTouchCommand::ToggleShade:
            Cfg.ActiveScreen = (Cfg.ActiveScreen == FrontierOsScreenId::QuickShade)
                ? FrontierOsScreenId::HomeScreen
                : FrontierOsScreenId::QuickShade;
            break;
        case FrontierOsTouchCommand::ClearNotifications:
            Cfg.NotificationsCleared = true;
            break;
        case FrontierOsTouchCommand::OpenApplication:
        {
            const uint16_t MaxOffset = static_cast<uint16_t>(FrontierOsScreenId::Count) -
                                       static_cast<uint16_t>(FrontierOsScreenId::ConfiguratorApp);
            if (Touch.PayloadIndex < MaxOffset)
            {
                Cfg.PreviousScreen = Cfg.ActiveScreen;
                Cfg.ActiveScreen   = static_cast<FrontierOsScreenId>(
                    static_cast<uint16_t>(FrontierOsScreenId::ConfiguratorApp) + Touch.PayloadIndex);
            }
            break;
        }
        case FrontierOsTouchCommand::ToggleShadeTile:
            switch (Touch.PayloadIndex)
            {
                case 0u: Cfg.WifiEnabled = !Cfg.WifiEnabled; break;
                case 1u: Cfg.BluetoothEnabled = !Cfg.BluetoothEnabled; break;
                case 2u: Cfg.CellularEnabled = !Cfg.CellularEnabled; break;
                case 3u: Cfg.LocationEnabled = !Cfg.LocationEnabled; break;
                case 4u: Cfg.HeadlampsEnabled = !Cfg.HeadlampsEnabled; break;
                case 5u: Cfg.UnderglowEnabled = !Cfg.UnderglowEnabled; break;
                case 6u: Cfg.SilentEnabled = !Cfg.SilentEnabled; break;
                case 7u: Cfg.EcoDimEnabled = !Cfg.EcoDimEnabled; break;
                case 8u: Cfg.NightLightEnabled = !Cfg.NightLightEnabled; break;
                case 9u: Cfg.AutoSaveEnabled = !Cfg.AutoSaveEnabled; break;
                case 10u: Cfg.ActiveScreen = FrontierOsScreenId::LockScreen; break;
                case 11u: Cfg.ScreensaverEnabled = !Cfg.ScreensaverEnabled; break;
                default: break;
            }
            break;
        case FrontierOsTouchCommand::SetShadeBrightness:
            Cfg.Brightness01 = std::clamp(Touch.LocalU, 0.15f, 1.0f);
            break;
        case FrontierOsTouchCommand::SetShadeVolume:
            Cfg.Volume01 = std::clamp(Touch.LocalU, 0.0f, 1.0f);
            break;
        case FrontierOsTouchCommand::SelectTuneSection:
            Cfg.TuneSectionIndex = static_cast<uint8_t>(Touch.PayloadIndex % 8u);
            break;
        case FrontierOsTouchCommand::SelectTuneProfile:
            Cfg.TuneProfileIndex = static_cast<uint8_t>(Touch.PayloadIndex % 4u);
            break;
        case FrontierOsTouchCommand::ToggleTuneXray:
            Cfg.TuneXrayActive = !Cfg.TuneXrayActive;
            break;
        case FrontierOsTouchCommand::SelectTuneCamera:
            Cfg.TuneCameraIndex = static_cast<uint8_t>(Touch.PayloadIndex % 5u);
            break;
        case FrontierOsTouchCommand::AdjustRideHeight:
            Cfg.RideHeightMillimeters = (Cfg.RideHeightMillimeters > 10.0f) ? -25.0f : (Cfg.RideHeightMillimeters + 15.0f);
            break;
        case FrontierOsTouchCommand::SelectPaintFilter:
            Cfg.PaintFilterIndex = static_cast<uint8_t>(Touch.PayloadIndex % 4u);
            break;
        case FrontierOsTouchCommand::SelectPaintSkin:
            Cfg.PaintSkinIndex = static_cast<uint8_t>(Touch.PayloadIndex % kPaintLiveries.size());
            Cfg.PaintBodyRgb   = kPaintLiveries[Cfg.PaintSkinIndex].Body;
            break;
        case FrontierOsTouchCommand::SelectPaintZone:
            Cfg.PaintZoneIndex = static_cast<uint8_t>(Touch.PayloadIndex % 8u);
            break;
        case FrontierOsTouchCommand::SelectPaintSwatch:
            Cfg.PaintSwatchIndex = static_cast<uint8_t>(Touch.PayloadIndex % kPaintSwatches.size());
            Cfg.PaintBodyRgb     = kPaintSwatches[Cfg.PaintSwatchIndex];
            break;
        case FrontierOsTouchCommand::SelectPaintFinish:
            Cfg.PaintFinishIndex = static_cast<uint8_t>(Touch.PayloadIndex % 7u);
            break;
        case FrontierOsTouchCommand::SelectPaintLivery:
            Cfg.PaintLiveryIndex = static_cast<uint8_t>(Touch.PayloadIndex % 6u);
            break;
        case FrontierOsTouchCommand::SelectPaintCamera:
            Cfg.PaintCameraIndex = static_cast<uint8_t>(Touch.PayloadIndex % 5u);
            break;
        case FrontierOsTouchCommand::TogglePaintNightRoom:
            Cfg.PaintNightRoom = !Cfg.PaintNightRoom;
            break;
        case FrontierOsTouchCommand::TogglePaintTurntable:
            Cfg.PaintTurntableActive = !Cfg.PaintTurntableActive;
            break;
        case FrontierOsTouchCommand::ApplyPaintSelection:
            if (Cfg.PgmBalance >= 150.0f) Cfg.PgmBalance -= 150.0f;
            SetToast("Paint applied to Controlled Integrator");
            break;
        case FrontierOsTouchCommand::ToggleLightingRoom:
            Cfg.LightingInteriorRoom = !Cfg.LightingInteriorRoom;
            break;
        case FrontierOsTouchCommand::SelectLightingScene:
            Cfg.LightingSceneIndex = static_cast<uint8_t>(Touch.PayloadIndex % 5u);
            break;
        case FrontierOsTouchCommand::SelectLightingZone:
            Cfg.LightingZoneIndex = static_cast<uint8_t>(Touch.PayloadIndex % 9u);
            break;
        case FrontierOsTouchCommand::ToggleLightingPower:
            Cfg.LightingZoneMask ^= static_cast<uint16_t>(1u << (Cfg.LightingZoneIndex % 9u));
            break;
        case FrontierOsTouchCommand::SetLightingKelvin:
            Cfg.LightingKelvin = 2800.0f + std::clamp(Touch.LocalU, 0.0f, 1.0f) * 4200.0f;
            break;
        case FrontierOsTouchCommand::SelectLightingEffect:
            Cfg.LightingEffectIndex = static_cast<uint8_t>(Touch.PayloadIndex % 4u);
            break;
        case FrontierOsTouchCommand::SelectPowertrain:
            Cfg.PowertrainOrdinal = static_cast<uint8_t>(Touch.PayloadIndex % 4u);
            break;
        case FrontierOsTouchCommand::SelectEnergyTab:
            Cfg.EnergyTabIndex = static_cast<uint8_t>(Touch.PayloadIndex % 3u);
            break;
        case FrontierOsTouchCommand::SelectChargerUnit:
            Cfg.SelectedChargerIndex = static_cast<uint8_t>(Touch.PayloadIndex % 4u);
            break;
        case FrontierOsTouchCommand::ToggleChargingActive:
            Cfg.ChargingActive = !Cfg.ChargingActive;
            SetToast(Cfg.ChargingActive ? "DC Charging Active" : "Charging Paused");
            break;
        case FrontierOsTouchCommand::ToggleChargePortLock:
            Cfg.ChargePortLocked = !Cfg.ChargePortLocked;
            break;
        case FrontierOsTouchCommand::SelectEnergyPodSlot:
            Cfg.SelectedPodSlot = static_cast<uint8_t>(Touch.PayloadIndex % 7u);
            break;
        case FrontierOsTouchCommand::AssignLeftPodMode:
            Cfg.LeftPodMode = Cfg.SelectedPodSlot;
            SetToast("Assigned Left Cluster Energy Pod");
            break;
        case FrontierOsTouchCommand::AssignRightPodMode:
            Cfg.RightPodMode = Cfg.SelectedPodSlot;
            SetToast("Assigned Right Cluster Energy Pod");
            break;
        case FrontierOsTouchCommand::SelectClusterDesign:
            Cfg.ClusterDesignIndex = static_cast<uint8_t>(Touch.PayloadIndex % 5u);
            if (Cfg.BootSequenceEnabled) ++Cfg.BootReplaySerial;
            SetToast("Updated Instrument Cluster Layout");
            break;
        case FrontierOsTouchCommand::SelectCockpitTab:
            Cfg.CockpitRightTab = static_cast<uint8_t>(Touch.PayloadIndex % 2u);
            break;
        case FrontierOsTouchCommand::SelectCockpitPreview:
            Cfg.CockpitPreviewMode = static_cast<uint8_t>(Touch.PayloadIndex % 3u);
            break;
        case FrontierOsTouchCommand::ToggleBootSequence:
            Cfg.BootSequenceEnabled = !Cfg.BootSequenceEnabled;
            break;
        case FrontierOsTouchCommand::ToggleFollowDriveMode:
            Cfg.FollowDriveMode = !Cfg.FollowDriveMode;
            break;
        case FrontierOsTouchCommand::ToggleEnergyPods:
            Cfg.EnergyPodsVisible = !Cfg.EnergyPodsVisible;
            break;
        case FrontierOsTouchCommand::SetClusterBrightness:
            Cfg.ClusterBrightness01 = std::clamp(Touch.LocalU, 0.20f, 1.0f);
            break;
        case FrontierOsTouchCommand::SelectExchangeTab:
            Cfg.ExchangeTabIndex = static_cast<uint8_t>(Touch.PayloadIndex % 4u);
            break;
        case FrontierOsTouchCommand::SelectFromCoin:
            Cfg.FromCoinIndex = static_cast<uint8_t>((Cfg.FromCoinIndex + 1u) % 6u);
            break;
        case FrontierOsTouchCommand::SelectToCoin:
            Cfg.ToCoinIndex = static_cast<uint8_t>((Cfg.ToCoinIndex + 1u) % 6u);
            break;
        case FrontierOsTouchCommand::SwapCoinDirection:
            std::swap(Cfg.FromCoinIndex, Cfg.ToCoinIndex);
            break;
        case FrontierOsTouchCommand::SelectExchangePercent:
        {
            static constexpr const char* kAmounts[4] = { "250", "500", "750", "1000" };
            Cfg.ExchangePercentIndex = static_cast<uint8_t>(Touch.PayloadIndex % 4u);
            std::snprintf(Cfg.ExchangeAmountText.data(), Cfg.ExchangeAmountText.size(), "%s", kAmounts[Cfg.ExchangePercentIndex]);
            break;
        }
        case FrontierOsTouchCommand::PressExchangeKeypad:
        {
            std::size_t Len = std::strlen(Cfg.ExchangeAmountText.data());
            if (Touch.PayloadIndex == 11u)
            {
                if (Len > 1u) Cfg.ExchangeAmountText[Len - 1u] = '\0';
                else std::snprintf(Cfg.ExchangeAmountText.data(), Cfg.ExchangeAmountText.size(), "0");
            }
            else if (Touch.PayloadIndex != 9u && Len < 8u)
            {
                const char Digit = (Touch.PayloadIndex == 10u) ? '0' : static_cast<char>('1' + Touch.PayloadIndex);
                if (Len == 1u && Cfg.ExchangeAmountText[0] == '0')
                {
                    Cfg.ExchangeAmountText[0] = Digit;
                }
                else
                {
                    Cfg.ExchangeAmountText[Len]     = Digit;
                    Cfg.ExchangeAmountText[Len + 1u] = '\0';
                }
            }
            break;
        }
        case FrontierOsTouchCommand::ExecuteExchangeSwap:
            SetToast("Swap settled on Frontier Exchange");
            break;
        case FrontierOsTouchCommand::SelectMarketTab:
            Cfg.MarketTabIndex = static_cast<uint8_t>(Touch.PayloadIndex % 8u);
            break;
        case FrontierOsTouchCommand::PurchaseNeonDrift:
            if (!Cfg.NeonDriftOwned && Cfg.EpcBalance >= 1200.0f)
            {
                Cfg.EpcBalance -= 1200.0f;
                Cfg.NeonDriftOwned = true;
                SetToast("Unlocked Neon Drift");
            }
            break;
        case FrontierOsTouchCommand::SelectMessagesSegment:
            Cfg.MessagesSegmentIndex = static_cast<uint8_t>(Touch.PayloadIndex % 2u);
            break;
        case FrontierOsTouchCommand::SelectMessagesThread:
            Cfg.SelectedThreadIndex = static_cast<uint8_t>(Touch.PayloadIndex % 7u);
            Cfg.SentReplyCount = 0u;
            break;
        case FrontierOsTouchCommand::SelectChatColor:
            Cfg.ChatAccentIndex = static_cast<uint8_t>(Touch.PayloadIndex % 8u);
            break;
        case FrontierOsTouchCommand::SendQuickChatReply:
            ++Cfg.SentReplyCount;
            break;
        case FrontierOsTouchCommand::SelectRadioChannel:
            Cfg.RadioChannelIndex = static_cast<uint8_t>(Touch.PayloadIndex % 5u);
            break;
        case FrontierOsTouchCommand::ToggleRadioMicMute:
            Cfg.RadioMicMuted = !Cfg.RadioMicMuted;
            break;
        case FrontierOsTouchCommand::ToggleRadioTransmit:
            Cfg.RadioTransmitting = !Cfg.RadioTransmitting;
            break;
        case FrontierOsTouchCommand::SendRadioCallout:
            Cfg.LastCalloutIndex = static_cast<uint8_t>(Touch.PayloadIndex % 6u);
            SetToast("Radio callout transmitted");
            break;
        case FrontierOsTouchCommand::SelectConnectTab:
            Cfg.ConnectTabIndex = static_cast<uint8_t>(Touch.PayloadIndex % 3u);
            break;
        case FrontierOsTouchCommand::SelectConnectRelay:
            Cfg.ConnectRelayIndex = static_cast<uint8_t>(Touch.PayloadIndex % 4u);
            break;
        case FrontierOsTouchCommand::SelectConnectRoom:
            Cfg.ConnectRoomIndex = static_cast<uint8_t>(Touch.PayloadIndex % 3u);
            SetToast("Connected to multiplayer room");
            break;
        case FrontierOsTouchCommand::SelectWalletTab:
            Cfg.WalletTabIndex = static_cast<uint8_t>(Touch.PayloadIndex % 3u);
            break;
        case FrontierOsTouchCommand::AddWalletFunds:
        {
            static constexpr float kAmounts[4] = { 5.0f, 10.0f, 25.0f, 50.0f };
            Cfg.UsdBalance += kAmounts[Touch.PayloadIndex % 4u];
            SetToast("Added USD funds via Xsolla");
            break;
        }
        case FrontierOsTouchCommand::SelectWalletTier:
            Cfg.WalletTierIndex = static_cast<uint8_t>(Touch.PayloadIndex % 4u);
            break;
        case FrontierOsTouchCommand::SelectGalleryAlbum:
            Cfg.GalleryAlbumIndex = static_cast<uint8_t>(Touch.PayloadIndex % 5u);
            break;
        case FrontierOsTouchCommand::SelectGalleryPhoto:
            Cfg.SelectedPhotoIndex = static_cast<uint8_t>(Touch.PayloadIndex % 8u);
            break;
        case FrontierOsTouchCommand::TogglePhotoFavourite:
            Cfg.FavouritePhotoMask ^= static_cast<uint16_t>(1u << Cfg.SelectedPhotoIndex);
            break;
        case FrontierOsTouchCommand::AssignHomeWallpaper:
            Cfg.HomeWallpaperIndex = Cfg.SelectedPhotoIndex;
            SetToast("Home wallpaper updated");
            break;
        case FrontierOsTouchCommand::AssignLockWallpaper:
            Cfg.LockWallpaperIndex = Cfg.SelectedPhotoIndex;
            SetToast("Lock wallpaper updated");
            break;
        case FrontierOsTouchCommand::SelectSettingsCategory:
            Cfg.SettingsCategoryIndex = static_cast<uint8_t>(Touch.PayloadIndex % 12u);
            break;
        case FrontierOsTouchCommand::SelectOsTheme:
            Cfg.OsThemeIndex = static_cast<uint8_t>(Touch.PayloadIndex % 3u);
            break;
        case FrontierOsTouchCommand::SelectOsAccent:
            Cfg.AccentColorIndex = static_cast<uint8_t>(Touch.PayloadIndex % 7u);
            break;
        case FrontierOsTouchCommand::ToggleSettingSwitch:
            if (Touch.PayloadIndex == 0u) Cfg.TwentyFourHourClock = !Cfg.TwentyFourHourClock;
            else if (Touch.PayloadIndex == 1u) Cfg.NightLightEnabled = !Cfg.NightLightEnabled;
            else if (Touch.PayloadIndex == 2u) Cfg.MetricUnitsEnabled = !Cfg.MetricUnitsEnabled;
            else if (Touch.PayloadIndex == 3u) Cfg.ScreensaverEnabled = !Cfg.ScreensaverEnabled;
            break;
        case FrontierOsTouchCommand::ToggleScreensaver:
            Cfg.ScreensaverEnabled = !Cfg.ScreensaverEnabled;
            break;
        case FrontierOsTouchCommand::CycleScreensaverScene:
            Cfg.ScreensaverSceneIndex = static_cast<uint8_t>((Cfg.ScreensaverSceneIndex + 1u) % 8u);
            break;
        case FrontierOsTouchCommand::SelectMagazineIssue:
            Cfg.SelectedMagazineIndex = static_cast<uint8_t>(Touch.PayloadIndex % 4u);
            if (Cfg.ActiveScreen == FrontierOsScreenId::MarketplaceApp)
            {
                Cfg.PreviousScreen = FrontierOsScreenId::MarketplaceApp;
                Cfg.ActiveScreen   = FrontierOsScreenId::MagazinesApp;
            }
            break;
        default:
            break;
    }
}

bool FrontierOsHmiEncoder::ApplyScrollDelta(
    float                           NormalizedU,
    float                           NormalizedV,
    float                           DeltaYPx,
    FrontierOsSurfaceConfiguration& Cfg) noexcept
{
    if (Cfg.ActiveScreen == FrontierOsScreenId::MessagesApp && NormalizedU > 0.25f && NormalizedU < 0.77f && NormalizedV > 0.14f)
    {
        Cfg.MessagesScrollPx = std::clamp(Cfg.MessagesScrollPx + DeltaYPx * 0.45f, -40.0f, 140.0f);
        return true;
    }
    return false;
}

void FrontierOsHmiEncoder::AdvanceTimeline(
    float                           DeltaSeconds,
    FrontierOsSurfaceConfiguration& Cfg) noexcept
{
    const float Dt = std::clamp(DeltaSeconds, 0.0f, 0.1f);
    Cfg.ElapsedSec += Dt;
    if (Cfg.ToastRemainingSec > 0.0f)
    {
        Cfg.ToastRemainingSec = std::max(0.0f, Cfg.ToastRemainingSec - Dt);
    }
    if (Cfg.PaintTurntableActive && Cfg.ActiveScreen == FrontierOsScreenId::PaintApp)
    {
        Cfg.ShowroomYawRad += Dt * 0.42f;
    }
    if (Cfg.ChargingActive && Cfg.BatteryFraction01 < 1.0f)
    {
        Cfg.BatteryFraction01 = std::min(1.0f, Cfg.BatteryFraction01 + Dt * 0.015f);
    }
}

void FrontierOsHmiEncoder::SynchronizeFromVehicleConfiguration(
    const HmiInteractiveConfiguration& SourceVehicle,
    FrontierOsSurfaceConfiguration&    OutOsConfiguration) noexcept
{
    OutOsConfiguration.ClusterDesignIndex    = static_cast<uint8_t>(std::min<uint8_t>(static_cast<uint8_t>(SourceVehicle.ClusterTheme), 4u));
    OutOsConfiguration.ClusterBrightness01   = std::clamp(SourceVehicle.ClusterBrightness01, 0.2f, 1.0f);
    OutOsConfiguration.BootSequenceEnabled   = SourceVehicle.BootAnimationEnabled;
    OutOsConfiguration.FollowDriveMode       = SourceVehicle.FollowShiftProfile;
    OutOsConfiguration.PowertrainOrdinal     = std::min<uint8_t>(SourceVehicle.PowertrainOrdinal, 3u);
    OutOsConfiguration.BatteryFraction01     = std::clamp(SourceVehicle.BatteryFraction01, 0.0f, 1.0f);
    OutOsConfiguration.EnergyPodsVisible     = SourceVehicle.EnergyPodsVisible;
    OutOsConfiguration.LeftPodMode           = std::min<uint8_t>(SourceVehicle.ActiveEnergyPodModes[0u], 6u);
    OutOsConfiguration.RightPodMode          = std::min<uint8_t>(SourceVehicle.ActiveEnergyPodModes[1u], 6u);
    OutOsConfiguration.ChargePortLocked      = SourceVehicle.ChargePortLocked;
    OutOsConfiguration.ScreensaverSceneIndex = std::min<uint8_t>(SourceVehicle.ScreensaverSceneIndex, 7u);
    OutOsConfiguration.ScreensaverEnabled    = SourceVehicle.ScreensaverActive;
    OutOsConfiguration.ShowroomYawRad        = SourceVehicle.VehicleStudioYawRad;
    OutOsConfiguration.ShowroomPitchRad      = SourceVehicle.VehicleStudioPitchRad;
    OutOsConfiguration.RideHeightMillimeters = SourceVehicle.RideHeightMillimeters;
}

void FrontierOsHmiEncoder::SynchronizeToVehicleConfiguration(
    const FrontierOsSurfaceConfiguration& SourceOsConfiguration,
    HmiInteractiveConfiguration&          OutVehicle) noexcept
{
    OutVehicle.ClusterTheme            = static_cast<ClusterDesignTheme>(SourceOsConfiguration.ClusterDesignIndex % 5u);
    static constexpr std::array<VehicleDriveProfile, 4u> kTuneToVehicleProfile {{
        VehicleDriveProfile::Comfort,
        VehicleDriveProfile::Track,
        VehicleDriveProfile::Drift,
        VehicleDriveProfile::Track,
    }};
    OutVehicle.DriveProfile            = kTuneToVehicleProfile[SourceOsConfiguration.TuneProfileIndex % 4u];
    OutVehicle.RideHeightMillimeters   = SourceOsConfiguration.RideHeightMillimeters;
    OutVehicle.HeadlampMode            = SourceOsConfiguration.HeadlampsEnabled
        ? ExteriorHeadlampMode::MatrixAuto
        : ExteriorHeadlampMode::Off;
    OutVehicle.PowertrainOrdinal       = SourceOsConfiguration.PowertrainOrdinal;
    OutVehicle.BatteryFraction01       = SourceOsConfiguration.BatteryFraction01;
    OutVehicle.EnergyPodsVisible       = SourceOsConfiguration.EnergyPodsVisible;
    OutVehicle.ActiveEnergyPodModes[0] = SourceOsConfiguration.LeftPodMode;
    OutVehicle.ActiveEnergyPodModes[1] = SourceOsConfiguration.RightPodMode;
    OutVehicle.ChargePortLocked        = SourceOsConfiguration.ChargePortLocked;
    OutVehicle.ClusterBrightness01     = SourceOsConfiguration.ClusterBrightness01;
    OutVehicle.BootAnimationEnabled    = SourceOsConfiguration.BootSequenceEnabled;
    OutVehicle.FollowShiftProfile      = SourceOsConfiguration.FollowDriveMode;
    OutVehicle.AmbientLightingEnabled  = ((SourceOsConfiguration.LightingZoneMask & (1u << 6u)) != 0u);
    const RgbaColor AccentCol          = ResolveOsAccent(SourceOsConfiguration.AccentColorIndex);
    OutVehicle.AmbientAccentRgb        = { AccentCol.Red, AccentCol.Green, AccentCol.Blue };
    OutVehicle.ScreensaverSceneIndex   = SourceOsConfiguration.ScreensaverSceneIndex;
    OutVehicle.ScreensaverActive       = SourceOsConfiguration.ScreensaverEnabled;
    OutVehicle.VehicleStudioYawRad     = SourceOsConfiguration.ShowroomYawRad;
    OutVehicle.VehicleStudioPitchRad   = SourceOsConfiguration.ShowroomPitchRad;
}

bool FrontierOsHmiEncoder::QueryShowroomViewportNeeded(const FrontierOsSurfaceConfiguration& Cfg) noexcept
{
    return (Cfg.ActiveScreen == FrontierOsScreenId::LockScreen && Cfg.LockWallpaperIndex >= 8u) ||
           (Cfg.ActiveScreen == FrontierOsScreenId::HomeScreen && Cfg.HomeWallpaperIndex >= 8u) ||
           (Cfg.ActiveScreen == FrontierOsScreenId::AppDrawer && Cfg.HomeWallpaperIndex >= 8u) ||
           (Cfg.ActiveScreen == FrontierOsScreenId::QuickShade && Cfg.HomeWallpaperIndex >= 8u) ||
           (Cfg.ActiveScreen == FrontierOsScreenId::ConfiguratorApp) ||
           (Cfg.ActiveScreen == FrontierOsScreenId::PaintApp) ||
           (Cfg.ActiveScreen == FrontierOsScreenId::LightingApp);
}

const char* FrontierOsHmiEncoder::ScreenShortLabel(FrontierOsScreenId ScreenId) noexcept
{
    switch (ScreenId)
    {
        case FrontierOsScreenId::LockScreen:      return "LOCK";
        case FrontierOsScreenId::HomeScreen:      return "HOME";
        case FrontierOsScreenId::AppDrawer:       return "DRAWER";
        case FrontierOsScreenId::QuickShade:      return "SHADE";
        case FrontierOsScreenId::ConfiguratorApp: return "TUNE";
        case FrontierOsScreenId::PaintApp:        return "PAINT";
        case FrontierOsScreenId::LightingApp:     return "LIGHTING";
        case FrontierOsScreenId::TelemetryApp:    return "TELEMETRY";
        case FrontierOsScreenId::EnergyApp:       return "ENERGY";
        case FrontierOsScreenId::CockpitApp:      return "COCKPIT";
        case FrontierOsScreenId::ExchangeApp:     return "EXCHANGE";
        case FrontierOsScreenId::MarketplaceApp:  return "MARKET";
        case FrontierOsScreenId::MessagesApp:     return "MESSAGES";
        case FrontierOsScreenId::TeamRadioApp:   return "RADIO";
        case FrontierOsScreenId::ConnectApp:      return "CONNECT";
        case FrontierOsScreenId::WalletApp:       return "WALLET";
        case FrontierOsScreenId::GalleryApp:      return "GALLERY";
        case FrontierOsScreenId::SettingsApp:     return "SETTINGS";
        case FrontierOsScreenId::MagazinesApp:    return "MAGAZINES";
        default:                                  return "HOME";
    }
}

std::span<const uint8_t> FrontierOsHmiEncoder::InspectWaveformTexelsRgba8() const noexcept
{
    return WaveformRgba8_;
}

const std::vector<FrontierOsTouchTarget>& FrontierOsHmiEncoder::InspectTouchTargets() const noexcept
{
    return TouchTargets_;
}

} // namespace Frontier::Components::Instrumentation
