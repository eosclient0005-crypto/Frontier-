/*============================================================================================================================================
                                                    FRONTIEROSHMIENCODER.JS
============================================================================================================================================*/
// 🧩 Native WebGL2 GPU primitive encoder for UI #2 (Frontier OS 3.7.2 Graphite v3.1): Lock, Home, Drawer, Shade & all 15 Interactive Apps

import { GaugeComponents } from "../Runtime/ModularGaugeComponents.js";
import { VisualSubrectId, queryVisualSubrect } from "../Runtime/FrontierOsSheetLoader.js";

const UI_W = 1280.0;
const UI_H = 720.0;

export const FrontierOsScreenId = Object.freeze({
    LockScreen:      0,
    HomeScreen:      1,
    AppDrawer:       2,
    QuickShade:      3,
    ConfiguratorApp: 4,
    PaintApp:        5,
    LightingApp:     6,
    TelemetryApp:    7,
    EnergyApp:       8,
    CockpitApp:      9,
    ExchangeApp:     10,
    MarketplaceApp:  11,
    MessagesApp:     12,
    TeamRadioApp:    13,
    ConnectApp:      14,
    WalletApp:       15,
    GalleryApp:      16,
    SettingsApp:     17,
    MagazinesApp:    18,
    Count:           19,
});

export const FrontierOsCommand = Object.freeze({
    None:                 0,
    UnlockScreen:         1,
    LockDevice:           2,
    NavigateHome:         3,
    NavigateBack:         4,
    ToggleDrawer:         5,
    ToggleShade:          6,
    ClearNotifications:   7,
    OpenApplication:      8,
    ToggleShadeTile:      9,
    SetShadeBrightness:   10,
    SetShadeVolume:       11,
    SelectTuneSection:    12,
    SelectTuneProfile:    13,
    ToggleTuneXray:       14,
    SelectTuneCamera:     15,
    AdjustRideHeight:     16,
    SelectPaintFilter:    17,
    SelectPaintSkin:      18,
    SelectPaintZone:      19,
    SelectPaintSwatch:    20,
    SelectPaintFinish:    21,
    SelectPaintLivery:    22,
    SelectPaintCamera:    23,
    TogglePaintNightRoom: 24,
    TogglePaintTurntable: 25,
    ApplyPaintSelection:  26,
    ToggleLightingRoom:   27,
    SelectLightingScene:  28,
    SelectLightingZone:   29,
    ToggleLightingPower:  30,
    SetLightingKelvin:    31,
    SelectLightingEffect: 32,
    SelectLightingCamera: 33,
    SelectPowertrain:     34,
    SelectEnergyTab:      35,
    SelectChargerUnit:    36,
    ToggleChargingActive: 37,
    ToggleChargePortLock: 38,
    SelectEnergyPodSlot:  39,
    AssignLeftPodMode:    40,
    AssignRightPodMode:   41,
    SelectClusterDesign:  42,
    SelectCockpitTab:     43,
    SelectCockpitPreview: 44,
    ToggleBootSequence:   45,
    ToggleFollowDriveMode:46,
    ToggleEnergyPods:     47,
    SetClusterBrightness: 48,
    SelectExchangeTab:    49,
    SelectFromCoin:       50,
    SelectToCoin:         51,
    SwapCoinDirection:    52,
    SelectExchangePercent:53,
    PressExchangeKeypad:  54,
    ExecuteExchangeSwap:  55,
    SelectMarketTab:      56,
    PurchaseNeonDrift:    57,
    SelectMessagesSegment:58,
    SelectMessagesThread: 59,
    SelectChatColor:      60,
    SendQuickChatReply:   61,
    SelectRadioChannel:   62,
    ToggleRadioMicMute:   63,
    ToggleRadioTransmit:  64,
    SendRadioCallout:     65,
    SelectConnectTab:     66,
    SelectConnectRelay:   67,
    SelectConnectRoom:    68,
    SelectWalletTab:      69,
    AddWalletFunds:       70,
    SelectWalletTier:     71,
    SelectGalleryAlbum:   72,
    SelectGalleryPhoto:   73,
    TogglePhotoFavourite: 74,
    AssignHomeWallpaper:  75,
    AssignLockWallpaper:  76,
    SelectSettingsCat:    77,
    SelectOsTheme:        78,
    SelectOsAccent:       79,
    ToggleSettingSwitch:  80,
    ToggleScreensaver:    81,
    CycleScreensaverScene:82,
    SelectMagazineIssue:  83,
});

const Accents = [
    [0.243, 0.569, 1.000, 1.0], // Blue
    [0.239, 0.863, 0.518, 1.0], // Emerald
    [0.561, 0.486, 1.000, 1.0], // Violet
    [1.000, 0.231, 0.306, 1.0], // Crimson
    [1.000, 0.824, 0.247, 1.0], // Amber
    [0.098, 0.839, 0.910, 1.0], // Cyan
    [0.831, 0.847, 0.886, 1.0], // Ice
];

const PaintSwatches = [
    [0.94, 0.95, 0.96, 1.0], [0.72, 0.75, 0.80, 1.0], [0.36, 0.39, 0.44, 1.0], [0.14, 0.15, 0.18, 1.0],
    [0.88, 0.14, 0.20, 1.0], [0.96, 0.44, 0.12, 1.0], [0.98, 0.78, 0.18, 1.0], [0.56, 0.78, 0.22, 1.0],
    [0.12, 0.52, 0.28, 1.0], [0.10, 0.68, 0.62, 1.0], [0.16, 0.52, 0.96, 1.0], [0.12, 0.28, 0.68, 1.0],
    [0.42, 0.34, 0.92, 1.0], [0.68, 0.22, 0.76, 1.0], [0.92, 0.28, 0.58, 1.0], [0.82, 0.54, 0.26, 1.0],
    [0.54, 0.36, 0.20, 1.0], [0.62, 0.78, 0.88, 1.0], [0.24, 0.36, 0.34, 1.0], [0.48, 0.10, 0.16, 1.0],
];

const PaintLiveries = [
    { name: "Glacier Silver",  tag: "Factory", body: [0.82,0.85,0.89,1.0], accent: [0.24,0.57,1.00,1.0] },
    { name: "Signal Red",      tag: "Factory", body: [0.86,0.14,0.19,1.0], accent: [0.94,0.94,0.95,1.0] },
    { name: "Cobalt Blue",     tag: "Factory", body: [0.16,0.44,0.92,1.0], accent: [0.10,0.84,0.91,1.0] },
    { name: "British Green",   tag: "Factory", body: [0.10,0.34,0.21,1.0], accent: [0.84,0.68,0.34,1.0] },
    { name: "Racing Yellow",   tag: "Factory", body: [0.96,0.76,0.14,1.0], accent: [0.11,0.11,0.13,1.0] },
    { name: "Tarmac Satin",    tag: "Owned",   body: [0.22,0.24,0.28,1.0], accent: [0.24,0.86,0.52,1.0] },
    { name: "Sunset Drift",    tag: "Owned",   body: [0.92,0.38,0.16,1.0], accent: [0.98,0.78,0.22,1.0] },
    { name: "Stealth Matte",   tag: "Garage",  body: [0.10,0.11,0.13,1.0], accent: [0.96,0.24,0.32,1.0] },
    { name: "Frost Mint",      tag: "Garage",  body: [0.58,0.88,0.80,1.0], accent: [0.12,0.14,0.16,1.0] },
    { name: "Copper Gold",     tag: "Factory", body: [0.74,0.46,0.24,1.0], accent: [0.92,0.84,0.68,1.0] },
    { name: "Violet Dusk",     tag: "Owned",   body: [0.44,0.34,0.88,1.0], accent: [0.10,0.84,0.91,1.0] },
    { name: "Arctic Chalk",    tag: "Factory", body: [0.86,0.85,0.82,1.0], accent: [0.94,0.24,0.28,1.0] },
    { name: "Sapphire Pearl",  tag: "Garage",  body: [0.14,0.24,0.58,1.0], accent: [0.88,0.92,1.00,1.0] },
    { name: "Canyon Terracotta",tag:"Garage",  body: [0.72,0.30,0.22,1.0], accent: [0.92,0.80,0.62,1.0] },
];

const LauncherApps = [
    { label: "Tune",        icon: VisualSubrectId.IconConfigurator, screen: FrontierOsScreenId.ConfiguratorApp },
    { label: "Paint",       icon: VisualSubrectId.IconPaint,        screen: FrontierOsScreenId.PaintApp },
    { label: "Lighting",    icon: VisualSubrectId.IconLighting,     screen: FrontierOsScreenId.LightingApp },
    { label: "Telemetry",   icon: VisualSubrectId.IconTelemetry,    screen: FrontierOsScreenId.TelemetryApp },
    { label: "Team Radio",  icon: VisualSubrectId.IconRadio,        screen: FrontierOsScreenId.TeamRadioApp },
    { label: "Gallery",     icon: VisualSubrectId.IconGallery,      screen: FrontierOsScreenId.GalleryApp },
    { label: "Marketplace", icon: VisualSubrectId.IconMarketplace,  screen: FrontierOsScreenId.MarketplaceApp },
    { label: "Settings",    icon: VisualSubrectId.IconSettings,     screen: FrontierOsScreenId.SettingsApp },
    { label: "Cockpit",     icon: VisualSubrectId.IconCockpit,      screen: FrontierOsScreenId.CockpitApp },
    { label: "Messages",    icon: VisualSubrectId.IconMessages,     screen: FrontierOsScreenId.MessagesApp },
    { label: "Exchange",    icon: VisualSubrectId.IconExchange,     screen: FrontierOsScreenId.ExchangeApp },
    { label: "Energy",      icon: VisualSubrectId.IconEnergy,       screen: FrontierOsScreenId.EnergyApp },
    { label: "Connect",     icon: VisualSubrectId.IconConnect,      screen: FrontierOsScreenId.ConnectApp },
    { label: "Wallet",      icon: VisualSubrectId.IconWallet,       screen: FrontierOsScreenId.WalletApp },
    { label: "Magazines",   icon: VisualSubrectId.IconMagazines,    screen: FrontierOsScreenId.MagazinesApp },
];

const DrawerOrder = [6, 0, 1, 4, 7, 5, 8, 9, 10, 11, 12, 13, 2, 3, 14];

export function createDefaultFrontierOsConfig()
{
    return {
        activeScreen:          FrontierOsScreenId.HomeScreen,
        previousScreen:        FrontierOsScreenId.HomeScreen,
        osThemeIndex:          0,
        accentColorIndex:      0,
        homeWallpaperIndex:    8,
        lockWallpaperIndex:    8,
        twentyFourHourClock:   true,
        clockSecondsVisible:   false,
        brightness01:          0.88,
        volume01:              0.70,
        wifiEnabled:           true,
        bluetoothEnabled:      true,
        cellularEnabled:       true,
        locationEnabled:       true,
        headlampsEnabled:      true,
        underglowEnabled:      false,
        silentEnabled:         false,
        ecoDimEnabled:         false,
        nightLightEnabled:     false,
        autoSaveEnabled:       true,
        metricUnitsEnabled:    true,
        notificationsCleared:  false,
        screensaverEnabled:    false,
        screensaverSceneIndex: 0,

        tuneSectionIndex:      0,
        tuneProfileIndex:      1,
        tuneXrayActive:        false,
        tuneCameraIndex:       0,
        rideHeightMillimeters: 0.0,
        brakeBiasPct:          62.0,
        awdTorqueSplitPct:     65.0,
        boostLimitBar:         1.65,

        paintFilterIndex:      0,
        paintSkinIndex:        0,
        paintZoneIndex:        0,
        paintSwatchIndex:      0,
        paintFinishIndex:      1,
        paintLiveryIndex:      0,
        paintCameraIndex:      0,
        paintNightRoom:        false,
        paintTurntableActive:  true,
        paintBodyRgb:          [0.76, 0.79, 0.84, 1.0],

        lightingInteriorRoom:  false,
        lightingSceneIndex:    0,
        lightingZoneIndex:     0,
        lightingZoneMask:      0x001F,
        lightingMasterLevel01: 0.84,
        lightingKelvin:        5600.0,
        lightingEffectIndex:   0,
        lightingCameraIndex:   0,

        powertrainOrdinal:     2,
        batteryFraction01:     0.82,
        fuelFraction01:        0.78,
        energyTabIndex:        0,
        selectedChargerIndex:  2,
        chargingActive:        false,
        chargePortLocked:      true,
        selectedPodSlot:       0,
        leftPodMode:           0,
        rightPodMode:          1,
        vltBalance:            2400.0,

        clusterDesignIndex:    0,
        cockpitRightTab:       0,
        cockpitPreviewMode:    0,
        bootSequenceEnabled:   true,
        followDriveMode:       true,
        energyPodsVisible:     true,
        clusterBrightness01:   0.92,

        exchangeTabIndex:      0,
        fromCoinIndex:         1,
        toCoinIndex:           2,
        exchangePercentIndex:  1,
        exchangeAmountText:    "250",
        epcBalance:            40000.0,
        pgmBalance:            1840.0,

        marketTabIndex:        0,
        neonDriftOwned:        false,

        messagesSegmentIndex:  0,
        selectedThreadIndex:   0,
        chatAccentIndex:       0,
        sentReplyCount:        0,
        messagesScrollPx:      0.0,

        radioChannelIndex:     0,
        radioMicMuted:         false,
        radioTransmitting:     false,
        lastCalloutIndex:      0,

        connectTabIndex:       0,
        connectRelayIndex:     0,
        connectRoomIndex:      0,

        walletTabIndex:        0,
        walletTierIndex:       0,
        usdBalance:            25.00,

        galleryAlbumIndex:     0,
        selectedPhotoIndex:    0,
        favouritePhotoMask:    (1 << 5),

        settingsCategoryIndex: 1,
        selectedMagazineIndex: 0,

        hoveredCommand:        FrontierOsCommand.None,
        hoveredPayload:        0,
        showroomYawRad:        0.78,
        showroomPitchRad:      0.24,
        elapsedSec:            0.0,
        toastRemainingSec:     0.0,
        toastLabel:            "",
        bootReplaySerial:      0,
    };
}

function clamp01(v) { return Math.max(0.0, Math.min(1.0, v)); }
function withAlpha(c, a) { return [c[0], c[1], c[2], clamp01(a)]; }
function blendRgba(a, b, t) {
    const u = clamp01(t);
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u];
}

function resolveTheme(cfg)
{
    const accent = Accents[cfg.accentColorIndex % Accents.length];
    const common = { accent, okGreen: [0.239, 0.863, 0.518, 1.0], warnAmber: [1.000, 0.824, 0.247, 1.0], alertCrimson: [1.000, 0.231, 0.306, 1.0], dayLightMode: false };
    if (cfg.osThemeIndex === 2)
    {
        return {
            ...common, dayLightMode: true,
            backdropOuter: [0.933, 0.941, 0.957, 1.0], backdropApp: [0.965, 0.969, 0.976, 1.0],
            surface1: [0.902, 0.910, 0.925, 1.0], surface2: [0.855, 0.865, 0.886, 1.0], surface3: [0.790, 0.805, 0.830, 1.0],
            hairlineEdge: [0.080, 0.085, 0.100, 0.12],
            inkPrimary: [0.082, 0.086, 0.102, 1.0], inkSecondary: [0.082, 0.086, 0.102, 0.68], inkMuted: [0.082, 0.086, 0.102, 0.44],
            ctaSurface: [0.082, 0.086, 0.102, 1.0], ctaInk: [0.965, 0.969, 0.976, 1.0],
        };
    }
    if (cfg.osThemeIndex === 1)
    {
        return {
            ...common,
            backdropOuter: [0.090, 0.094, 0.110, 1.0], backdropApp: [0.102, 0.106, 0.125, 1.0],
            surface1: [0.145, 0.150, 0.172, 1.0], surface2: [0.180, 0.185, 0.210, 1.0], surface3: [0.220, 0.225, 0.252, 1.0],
            hairlineEdge: [1.0, 1.0, 1.0, 0.085],
            inkPrimary: [0.941, 0.941, 0.953, 1.0], inkSecondary: [1.0, 1.0, 1.0, 0.68], inkMuted: [1.0, 1.0, 1.0, 0.44],
            ctaSurface: [0.953, 0.953, 0.961, 1.0], ctaInk: [0.067, 0.071, 0.078, 1.0],
        };
    }
    return {
        ...common,
        backdropOuter: [0.051, 0.051, 0.059, 1.0], backdropApp: [0.067, 0.071, 0.078, 1.0],
        surface1: [0.106, 0.110, 0.118, 1.0], surface2: [0.138, 0.142, 0.151, 1.0], surface3: [0.172, 0.176, 0.186, 1.0],
        hairlineEdge: [1.0, 1.0, 1.0, 0.080],
        inkPrimary: [0.941, 0.941, 0.953, 1.0], inkSecondary: [1.0, 1.0, 1.0, 0.68], inkMuted: [1.0, 1.0, 1.0, 0.44],
        ctaSurface: [0.953, 0.953, 0.961, 1.0], ctaInk: [0.067, 0.071, 0.078, 1.0],
    };
}

function evalThermalColor(tempC)
{
    if (tempC < 45.0) return [0.16, 0.72, 0.96, 0.95];
    if (tempC < 80.0) return [0.24, 0.86, 0.42, 0.95];
    if (tempC < 105.0) return [0.98, 0.72, 0.16, 0.95];
    return [0.98, 0.24, 0.30, 0.95];
}

function panel(buf, cx, cy, w, h, radius, fill, border = null, borderW = 0.0, halo = 0.0)
{
    GaugeComponents.appendRoundedPanel(buf, {
        centerX: cx, centerY: cy, widthPx: w, heightPx: h,
        cornerRadiusPx: radius,
        borderThicknessPx: borderW,
        haloRadiusPx: halo,
        primaryColor: fill,
        secondaryColor: (borderW > 0.01 && border) ? border : fill,
    });
}

function gradRect(buf, cx, cy, w, h, radius, dirMode, c0, c1)
{
    GaugeComponents.appendRoundedPanel(buf, {
        centerX: cx, centerY: cy, widthPx: w, heightPx: h,
        cornerRadiusPx: radius,
        gradientMode: dirMode,
        primaryColor: c0,
        secondaryColor: c1,
    });
}

function circle(buf, cx, cy, d, fill, border = null, borderW = 0.0, halo = 0.0)
{
    panel(buf, cx, cy, d, d, 0.5 * d, fill, border, borderW, halo);
}

function sprite(buf, subrectId, cx, cy, w, h, radius = 0.0, transparent = true, tint = [1,1,1,1], vignette = 0.0, rotRad = 0.0)
{
    const [u0, v0, u1, v1] = queryVisualSubrect(subrectId);
    GaugeComponents.appendAuxiliarySubrectRegion(
        buf, cx, cy, w, h, radius, u0, v0, u1, v1, transparent, true, vignette, tint, rotRad);
}

function txtL(buf, tf, s, x, cy, h, col, bold = false, thin = false)
{
    GaugeComponents.appendText(buf, tf, s, x, cy, h, col, "left", bold ? 0.8 : 0.6, bold ? 0.028 : 0.0, 0.0, col, 1.0, thin);
}
function txtC(buf, tf, s, cx, cy, h, col, bold = false, thin = false)
{
    GaugeComponents.appendText(buf, tf, s, cx, cy, h, col, "center", bold ? 0.8 : 0.6, bold ? 0.028 : 0.0, 0.0, col, 1.0, thin);
}
function txtR(buf, tf, s, rx, cy, h, col, bold = false, thin = false)
{
    GaugeComponents.appendText(buf, tf, s, rx, cy, h, col, "right", bold ? 0.8 : 0.6, bold ? 0.028 : 0.0, 0.0, col, 1.0, thin);
}

function pushHit(targets, cmd, payload, cx, cy, w, h)
{
    targets.push({ command: cmd, payloadIndex: payload, minX: cx - 0.5 * w, minY: cy - 0.5 * h, maxX: cx + 0.5 * w, maxY: cy + 0.5 * h });
}

function capsule(buf, targets, tf, theme, cfg, cmd, payload, cx, cy, w, h, label, active, fontPx = 11.5)
{
    const hov = (cfg.hoveredCommand === cmd && cfg.hoveredPayload === payload);
    const fill = active ? theme.ctaSurface : (hov ? theme.surface3 : theme.surface2);
    const brd  = active ? theme.ctaSurface : (hov ? withAlpha(theme.accent, 0.7) : theme.hairlineEdge);
    const ink  = active ? theme.ctaInk : theme.inkPrimary;
    panel(buf, cx, cy, w, h, 0.5 * h, fill, brd, 1.0);
    txtC(buf, tf, label, cx, cy, fontPx, ink, active);
    pushHit(targets, cmd, payload, cx, cy, w, h);
}

function encodeWallpaperBackdrop(buf, theme, cfg, wpIdx, dimAlpha)
{
    panel(buf, 640, 360, 1280, 720, 0, theme.backdropOuter);
    if (wpIdx < 8)
    {
        sprite(buf, VisualSubrectId.GalleryPhoto0 + wpIdx, 640, 360, 1280, 720, 0, false);
        panel(buf, 640, 360, 1280, 720, 0, [0.03, 0.035, 0.045, dimAlpha]);
    }
    else
    {
        sprite(buf, VisualSubrectId.DynamicViewportSlot, 640, 496, 680, 366, 0, false, [1,1,1,1], 0.35);
        gradRect(buf, 640, 344, 700, 76, 0, 1, theme.backdropOuter, withAlpha(theme.backdropOuter, 0.0));
        gradRect(buf, 640, 648, 700, 76, 0, 1, withAlpha(theme.backdropOuter, 0.0), theme.backdropOuter);
        gradRect(buf, 336, 496, 80, 380, 0, 2, theme.backdropOuter, withAlpha(theme.backdropOuter, 0.0));
        gradRect(buf, 944, 496, 80, 380, 0, 2, withAlpha(theme.backdropOuter, 0.0), theme.backdropOuter);
        if (dimAlpha > 0.05) panel(buf, 640, 360, 1280, 720, 0, withAlpha(theme.backdropOuter, dimAlpha));
    }
}

function encodeStatusStrip(buf, targets, tf, theme, cfg)
{
    const overlay = (cfg.activeScreen === FrontierOsScreenId.LockScreen || cfg.activeScreen === FrontierOsScreenId.HomeScreen);
    if (!overlay) panel(buf, 640, 18, 1280, 36, 0, withAlpha(theme.backdropOuter, 0.92));

    txtL(buf, tf, cfg.clockSecondsVisible ? "23:27:40" : "23:27", 24, 18, 13, theme.inkPrimary, true);
    if (!cfg.radioMicMuted)
    {
        circle(buf, cfg.clockSecondsVisible ? 98 : 76, 18, 7, cfg.radioTransmitting ? theme.alertCrimson : theme.okGreen);
    }
    panel(buf, 640, 9, 44, 3.5, 1.75, withAlpha(theme.inkPrimary, 0.24));
    pushHit(targets, FrontierOsCommand.ToggleShade, 0, 640, 18, 260, 36);

    for (let b = 0; b < 4; b++)
    {
        const bh = 4.0 + b * 2.5;
        const lit = cfg.wifiEnabled && b < 3;
        panel(buf, 1168 + b * 5, 22 - 0.5 * bh, 3, bh, 1, lit ? theme.inkPrimary : theme.inkMuted);
    }
    const batPct = Math.round(clamp01(cfg.batteryFraction01) * 100);
    txtR(buf, tf, `${batPct}%`, 1230, 18, 12, theme.inkPrimary);
    panel(buf, 1246, 18, 22, 11, 3, withAlpha(theme.inkPrimary, 0.14), withAlpha(theme.inkPrimary, 0.55), 1);
    const fw = Math.max(2, 18 * clamp01(cfg.batteryFraction01));
    panel(buf, 1237 + 0.5 * fw, 18, fw, 7, 1.5, batPct <= 18 ? theme.alertCrimson : (cfg.chargingActive ? theme.okGreen : theme.inkPrimary));
}

function encodeBottomCapsuleBar(buf, targets, tf, theme, cfg)
{
    if (cfg.activeScreen === FrontierOsScreenId.LockScreen) return;
    const navCy = 682;
    panel(buf, 640, navCy, 232, 46, 23, theme.dayLightMode ? [0.92,0.93,0.95,0.96] : [0.094,0.098,0.110,0.94], theme.hairlineEdge, 1.0);
    const homeAct = (cfg.activeScreen === FrontierOsScreenId.HomeScreen);
    panel(buf, 588, navCy, 108, 34, 17, theme.ctaSurface);
    txtC(buf, tf, homeAct ? "Apps" : "Home", 588, navCy, 12, theme.ctaInk, true);
    pushHit(targets, homeAct ? FrontierOsCommand.ToggleDrawer : FrontierOsCommand.NavigateHome, 0, 588, navCy, 108, 36);

    const radioHot = (cfg.activeScreen === FrontierOsScreenId.TeamRadioApp) || cfg.radioTransmitting;
    circle(buf, 672, navCy, 34, radioHot ? theme.accent : theme.surface2, theme.hairlineEdge, 1.0);
    txtC(buf, tf, "MIC", 672, navCy, 9.5, radioHot ? theme.ctaInk : theme.inkPrimary, true);
    pushHit(targets, FrontierOsCommand.OpenApplication, FrontierOsScreenId.TeamRadioApp - FrontierOsScreenId.ConfiguratorApp, 672, navCy, 36, 36);

    const shadeHot = (cfg.activeScreen === FrontierOsScreenId.QuickShade);
    circle(buf, 720, navCy, 34, shadeHot ? theme.accent : theme.surface2, theme.hairlineEdge, 1.0);
    txtC(buf, tf, "QS", 720, navCy, 9.5, shadeHot ? theme.ctaInk : theme.inkPrimary, true);
    pushHit(targets, FrontierOsCommand.ToggleShade, 0, 720, navCy, 36, 36);
}

function encodeAppBar(buf, targets, tf, theme, title, rightChip = "")
{
    const barCy = 61;
    panel(buf, 640, barCy, 1280, 44, 0, theme.backdropApp);
    panel(buf, 640, 83, 1280, 1, 0, theme.hairlineEdge);
    circle(buf, 42, barCy, 32, theme.surface2, theme.hairlineEdge, 1.0);
    GaugeComponents.appendChevronSignal(buf, 41, barCy, 6.0, 1.4, 4.0, Math.PI, 0.0, theme.inkPrimary);
    pushHit(targets, FrontierOsCommand.NavigateBack, 0, 42, barCy, 38, 38);
    txtL(buf, tf, title, 70, barCy, 18, theme.inkPrimary, true);
    if (rightChip)
    {
        const w = Math.max(96, GaugeComponents.measureTextWidth(tf, rightChip, 11.5) + 28);
        panel(buf, 1256 - 0.5 * w, barCy, w, 28, 14, theme.surface2, theme.hairlineEdge, 1.0);
        txtC(buf, tf, rightChip, 1256 - 0.5 * w, barCy, 11.5, theme.inkSecondary, true);
    }
}

function encodeLockScreen(buf, targets, tf, theme, reading, cfg)
{
    encodeWallpaperBackdrop(buf, theme, cfg, cfg.lockWallpaperIndex, 0.25);
    txtC(buf, tf, "23:27", 640, 206, 148, theme.inkPrimary, false, true);
    txtC(buf, tf, "Thursday 10 December", 640, 298, 17.5, theme.inkSecondary);
    const bat = `${Math.round(cfg.batteryFraction01 * 100)}%`;
    const rng = `${Math.round(Math.max(376, reading.estimatedRangeKm || 376))} km`;
    [bat, rng, "24°C", "AWD"].forEach((lbl, i) => {
        const cx = 482 + i * 105;
        panel(buf, cx, 344, 92, 30, 15, withAlpha(theme.surface2, 0.85), theme.hairlineEdge, 1.0);
        txtC(buf, tf, lbl, cx, 344, 12, theme.inkPrimary);
    });
    panel(buf, 640, 650, 286, 38, 19, withAlpha(theme.surface2, 0.88), theme.hairlineEdge, 1.0);
    txtC(buf, tf, "Tap or swipe up to unlock", 640, 650, 12, theme.inkPrimary);
    pushHit(targets, FrontierOsCommand.UnlockScreen, 0, 640, 360, 1280, 720);
}

function encodeHomeScreen(buf, targets, tf, theme, reading, cfg)
{
    encodeWallpaperBackdrop(buf, theme, cfg, cfg.homeWallpaperIndex, 0.10);
    txtC(buf, tf, "23:27", 640, 140, 136, theme.inkPrimary, false, true);
    txtC(buf, tf, "Thursday 10 December", 640, 224, 16.5, theme.inkSecondary);
    const modes = ["STREET", "SPORT", "DRIFT", "RALLY"];
    const statusLine = `${Math.round(cfg.batteryFraction01 * 100)}%  ·  ${Math.round(Math.max(376, reading.estimatedRangeKm || 376))} km  ·  24°C  ·  ${modes[cfg.tuneProfileIndex % 4]}`;
    txtC(buf, tf, statusLine, 640, 260, 13, theme.inkMuted);

    [0, 1, 3, 8, 11].forEach((appIdx, i) => {
        const entry   = LauncherApps[appIdx];
        const payload = entry.screen - FrontierOsScreenId.ConfiguratorApp;
        const cx = 1060 + (i % 2) * 86;
        const cy = 236 + Math.floor(i / 2) * 94;
        panel(buf, cx, cy, 72, 82, 18, withAlpha(theme.surface1, 0.72), theme.hairlineEdge, 1.0);
        sprite(buf, entry.icon, cx, cy - 10, 44, 44, 22, true);
        txtC(buf, tf, entry.label, cx, cy + 24, 10.5, theme.inkPrimary);
        pushHit(targets, FrontierOsCommand.OpenApplication, payload, cx, cy, 76, 84);
    });

    panel(buf, 168, 540, 264, 128, 22, withAlpha(theme.surface1, 0.78), theme.hairlineEdge, 1.0);
    txtL(buf, tf, "Controlled Integrator", 54, 498, 13.5, theme.inkPrimary, true);
    txtL(buf, tf, "500 kW  ·  AWD  ·  Carbon", 54, 520, 11, theme.inkSecondary);
    txtL(buf, tf, "Press Apps or swipe for 15 tools", 54, 544, 10.5, theme.inkMuted);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.OpenApplication,
        FrontierOsScreenId.ConfiguratorApp - FrontierOsScreenId.ConfiguratorApp, 108, 578, 96, 28, "Tune", false, 11);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.OpenApplication,
        FrontierOsScreenId.EnergyApp - FrontierOsScreenId.ConfiguratorApp, 224, 578, 96, 28, "Energy", false, 11);
}

function encodeAppDrawer(buf, targets, tf, theme, cfg)
{
    encodeWallpaperBackdrop(buf, theme, cfg, cfg.homeWallpaperIndex, 0.86);
    panel(buf, 640, 76, 316, 40, 20, theme.surface2, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "Search 15 Frontier apps...", 514, 76, 12.5, theme.inkMuted);
    DrawerOrder.forEach((appIdx, slot) => {
        const app     = LauncherApps[appIdx];
        const payload = app.screen - FrontierOsScreenId.ConfiguratorApp;
        const col = slot % 7, row = Math.floor(slot / 7);
        const cx = 190 + col * 150, cy = 178 + row * 148;
        const hov = (cfg.hoveredCommand === FrontierOsCommand.OpenApplication && cfg.hoveredPayload === payload);
        if (hov) panel(buf, cx, cy + 12, 108, 116, 22, theme.surface2, withAlpha(theme.accent, 0.55), 1.0);
        sprite(buf, app.icon, cx, cy, 68, 68, 34, true);
        txtC(buf, tf, app.label, cx, cy + 50, 12.5, theme.inkPrimary, hov);
        pushHit(targets, FrontierOsCommand.OpenApplication, payload, cx, cy + 10, 118, 120);
    });
}

function encodeQuickShade(buf, targets, tf, theme, reading, cfg)
{
    encodeWallpaperBackdrop(buf, theme, cfg, cfg.homeWallpaperIndex, 0.88);
    txtL(buf, tf, "23:27", 36, 88, 66, theme.inkPrimary, false, true);
    txtL(buf, tf, "Thursday 10 December", 38, 134, 13.5, theme.inkSecondary);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.LockDevice, 0, 650, 92, 92, 32, "Lock", false, 11.5);

    const tiles = [
        ["Wi-Fi", "Frontier-5G", cfg.wifiEnabled],
        ["Bluetooth", "Helmet Pro", cfg.bluetoothEnabled],
        ["Cellular", "5G Ultra", cfg.cellularEnabled],
        ["Location", "GNSS RTK", cfg.locationEnabled],
        ["Headlamps", "Matrix LED", cfg.headlampsEnabled],
        ["Underglow", "Studio Cyan", cfg.underglowEnabled],
        ["Silent", "Cabin Mute", cfg.silentEnabled],
        ["Eco Dim", "Power Save", cfg.ecoDimEnabled],
        ["Night Light", "Warm 3800K", cfg.nightLightEnabled],
        ["Auto-save", "Sync Active", cfg.autoSaveEnabled],
        ["Lock Screen", "Sleep Now", false],
        ["Screensaver", cfg.screensaverEnabled ? "Active" : "Standby", cfg.screensaverEnabled],
    ];
    tiles.forEach(([title, sub, active], i) => {
        const cx = 36 + (i % 4) * 170 + 80, cy = 170 + Math.floor(i / 4) * 82 + 36;
        panel(buf, cx, cy, 160, 72, 16, active ? theme.accent : theme.surface2, theme.hairlineEdge, 1.0);
        txtL(buf, tf, title, cx - 66, cy - 10, 12.5, active ? theme.ctaInk : theme.inkPrimary, true);
        txtL(buf, tf, sub, cx - 66, cy + 12, 10.5, active ? withAlpha(theme.ctaInk, 0.8) : theme.inkSecondary);
        pushHit(targets, FrontierOsCommand.ToggleShadeTile, i, cx, cy, 160, 72);
    });

    const slider = (cy, name, val01, cmd) => {
        const x0 = 36, w = 670, h = 32;
        panel(buf, x0 + 0.5 * w, cy, w, h, 16, theme.surface2, theme.hairlineEdge, 1.0);
        const fw = Math.max(34, w * clamp01(val01));
        panel(buf, x0 + 0.5 * fw, cy, fw, h, 16, theme.surface3);
        circle(buf, x0 + fw - 16, cy, 24, theme.ctaSurface);
        txtL(buf, tf, `${name}  ${Math.round(val01 * 100)}%`, x0 + 16, cy, 12, theme.inkPrimary, true);
        pushHit(targets, cmd, 0, x0 + 0.5 * w, cy, w, h);
    };
    slider(438, "Brightness", cfg.brightness01, FrontierOsCommand.SetShadeBrightness);
    slider(480, "Volume", cfg.volume01, FrontierOsCommand.SetShadeVolume);

    [[`${Math.round(cfg.batteryFraction01 * 100)}%`, "Charge", true],
     [`${Math.round(Math.max(376, reading.estimatedRangeKm || 376))} km`, "Range", true],
     ["24°C", "Ambient", false],
     [cfg.tuneProfileIndex === 1 ? "SPORT" : "STREET", "Drive Mode", false]].forEach(([v, k, thin], i) => {
        const cx = 36 + i * 170 + 80, cy = 582;
        panel(buf, cx, cy, 160, 96, 16, theme.surface1, theme.hairlineEdge, 1.0);
        txtL(buf, tf, v, cx - 66, cy - 12, 22, theme.inkPrimary, false, thin);
        txtL(buf, tf, k, cx - 66, cy + 20, 11, theme.inkMuted);
    });

    panel(buf, 990, 356, 514, 578, 22, theme.surface1, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "Notifications", 756, 94, 17, theme.inkPrimary, true);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.ClearNotifications, 0, 1184, 94, 88, 28, "Clear all", false, 11);
    if (cfg.notificationsCleared)
    {
        txtC(buf, tf, "All caught up", 990, 356, 14, theme.inkMuted);
    }
    else
    {
        [["Messages", "Garage 7", "Up for dinner tonight after quali?", "2m", theme.accent],
         ["Energy", "Traction Battery 82%", "Preconditioning target 90% queued", "11m", theme.okGreen],
         ["Cockpit", "Frontier OS 3.7.2", "Graphite v3.1 telemetry active", "1h", theme.warnAmber]].forEach(([app, title, body, time, dot], i) => {
            const cy = 172 + i * 94;
            panel(buf, 990, cy, 472, 80, 14, theme.surface2, theme.hairlineEdge, 1.0);
            circle(buf, 774, cy - 16, 8, dot);
            txtL(buf, tf, app, 788, cy - 16, 11, theme.inkSecondary, true);
            txtR(buf, tf, time, 1208, cy - 16, 10.5, theme.inkMuted);
            txtL(buf, tf, title, 770, cy + 4, 13, theme.inkPrimary, true);
            txtL(buf, tf, body, 770, cy + 24, 11.5, theme.inkSecondary);
        });
    }
}

function encodeConfiguratorApp(buf, targets, tf, theme, cfg)
{
    const profNames = ["Street", "Track", "Drift", "Rally"];
    encodeAppBar(buf, targets, tf, theme, "Tune", profNames[cfg.tuneProfileIndex % 4]);

    const secs = ["Overview", "Suspension", "Drivetrain", "Gearbox", "Tyres", "Brakes", "Aero", "Engine"];
    secs.forEach((s, i) => capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectTuneSection, i, 80 + i * 124, 106, 114, 30, s, cfg.tuneSectionIndex === i, 11.5));

    panel(buf, 396, 316, 748, 366, 18, theme.surface1, theme.hairlineEdge, 1.0);
    sprite(buf, VisualSubrectId.DynamicViewportSlot, 396, 316, 744, 362, 16, false, [1,1,1,1], 0.12);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.ToggleTuneXray, 0, 104, 158, 132, 28, cfg.tuneXrayActive ? "See-through" : "Solid Body", cfg.tuneXrayActive, 11);

    ["3/4", "Side", "Front", "Rear", "Top"].forEach((c, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectTuneCamera, i, 62 + i * 52, 474, 46, 24, c, cfg.tuneCameraIndex === i, 10));
    profNames.forEach((p, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectTuneProfile, i, 540 + i * 58, 474, 54, 24, p, cfg.tuneProfileIndex === i, 10));

    [["0-100 km/h","3.2 s"],["Top speed","286 km/h"],["100-0 brake","31.4 m"],["Curb mass","1,420 kg"],
     ["Handling","88 / 100"],["Stability","84 / 100"],["Comfort","72 / 100"],["Power/wt","352 W/kg"]].forEach(([k,v], i) => {
        const cx = 22 + (i % 4) * 190 + 89, cy = 544 + Math.floor(i / 4) * 72;
        panel(buf, cx, cy, 178, 62, 12, theme.surface1, theme.hairlineEdge, 1.0);
        txtL(buf, tf, k, cx - 77, cy - 12, 10.5, theme.inkMuted);
        txtL(buf, tf, v, cx - 77, cy + 10, 14.5, theme.inkPrimary, true);
    });

    panel(buf, 1022, 392, 472, 518, 18, theme.surface1, theme.hairlineEdge, 1.0);
    txtL(buf, tf, secs[cfg.tuneSectionIndex], 808, 162, 16.5, theme.inkPrimary, true);
    txtL(buf, tf, "4.0L Twin-Turbo V8  ·  500 kW  ·  680 Nm", 808, 186, 12, theme.inkSecondary);

    if (cfg.tuneSectionIndex === 0 || cfg.tuneSectionIndex === 7)
    {
        const gx0 = 812, gx1 = 1234, gy0 = 226, gy1 = 446;
        panel(buf, 0.5 * (gx0 + gx1), 0.5 * (gy0 + gy1), gx1 - gx0, gy1 - gy0, 12, theme.backdropOuter, theme.hairlineEdge, 1.0);
        for (let r = 1; r < 4; r++)
        {
            const y = gy0 + (gy1 - gy0) * (r / 4);
            panel(buf, 0.5 * (gx0 + gx1), y, gx1 - gx0 - 16, 1, 0, withAlpha(theme.inkPrimary, 0.08));
        }
        const trq = u => Math.max(0.15, Math.min(0.96, 0.45 + 0.50 * Math.sin(u * 2.55 + 0.25) - 0.14 * u * u));
        const pwr = u => Math.max(0.10, Math.min(0.96, 0.18 + 0.80 * Math.sin(u * 1.95) * (0.4 + 0.6 * u)));
        let px = gx0 + 18, py = gy1 - 18 - pwr(0) * (gy1 - gy0 - 44);
        let tx = gx0 + 18, ty = gy1 - 18 - trq(0) * (gy1 - gy0 - 44);
        for (let s = 1; s <= 24; s++)
        {
            const u = s / 24, x = gx0 + 18 + (gx1 - gx0 - 36) * u;
            const nty = gy1 - 18 - trq(u) * (gy1 - gy0 - 44);
            const npy = gy1 - 18 - pwr(u) * (gy1 - gy0 - 44);
            GaugeComponents.appendOrientedBar(buf, tx, ty, x, nty, 2.8, theme.warnAmber, 1.4, 4.0);
            GaugeComponents.appendOrientedBar(buf, px, py, x, npy, 3.0, theme.accent, 1.5, 5.0);
            tx = x; ty = nty; px = x; py = npy;
        }
        txtL(buf, tf, "Power: 500 kW @ 6,800", 814, 468, 12, theme.accent, true);
        txtL(buf, tf, "Torque: 680 Nm @ 4,200", 814, 490, 12, theme.warnAmber, true);
    }
    else
    {
        [["Ride height", `${Math.round(cfg.rideHeightMillimeters)} mm`, clamp01((cfg.rideHeightMillimeters + 45) / 90)],
         ["Brake bias", "62% Front", cfg.brakeBiasPct / 100],
         ["AWD split", "35 / 65", cfg.awdTorqueSplitPct / 100],
         ["Boost target", "1.65 bar", cfg.boostLimitBar / 2.2]].forEach(([n, v, f], i) => {
            const cy = 248 + i * 68;
            txtL(buf, tf, n, 812, cy - 14, 12, theme.inkSecondary, true);
            txtR(buf, tf, v, 1232, cy - 14, 12, theme.inkPrimary, true);
            panel(buf, 1022, cy + 12, 420, 10, 5, theme.surface2);
            const fw = Math.max(10, 420 * f);
            panel(buf, 812 + 0.5 * fw, cy + 12, fw, 10, 5, theme.accent);
        });
        pushHit(targets, FrontierOsCommand.AdjustRideHeight, 0, 1022, 260, 420, 36);
    }
    panel(buf, 1022, 574, 428, 64, 14, theme.surface2, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "Active damper profile", 826, 560, 12.5, theme.inkPrimary, true);
    txtL(buf, tf, `Ride ${Math.round(cfg.rideHeightMillimeters)} mm  ·  Click to cycle`, 826, 586, 11, theme.inkSecondary);
    pushHit(targets, FrontierOsCommand.AdjustRideHeight, 0, 1022, 574, 428, 64);
}

function encodePaintApp(buf, targets, tf, theme, cfg)
{
    const activeSkin = PaintLiveries[cfg.paintSkinIndex % PaintLiveries.length];
    encodeAppBar(buf, targets, tf, theme, "Paint", activeSkin.name);

    panel(buf, 135, 372, 234, 558, 16, theme.surface1, theme.hairlineEdge, 1.0);
    ["All", "Factory", "Owned", "Garage"].forEach((f, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectPaintFilter, i, 52 + i * 55, 112, 51, 24, f, cfg.paintFilterIndex === i, 9.5));

    for (let i = 0; i < 10; i++)
    {
        const skin = PaintLiveries[i], cy = 156 + i * 48, sel = (cfg.paintSkinIndex === i);
        panel(buf, 135, cy, 212, 42, 10, sel ? theme.surface3 : theme.surface2, sel ? theme.accent : theme.hairlineEdge, sel ? 1.5 : 1.0);
        circle(buf, 44, cy, 14, skin.body);
        circle(buf, 60, cy, 14, skin.accent);
        txtL(buf, tf, skin.name, 76, cy - 6, 11.5, theme.inkPrimary, sel);
        txtL(buf, tf, skin.tag, 76, cy + 10, 9.5, theme.inkMuted);
        pushHit(targets, FrontierOsCommand.SelectPaintSkin, i, 135, cy, 212, 42);
    }

    panel(buf, 522, 372, 520, 558, 18, theme.surface1, theme.hairlineEdge, 1.0);
    sprite(buf, VisualSubrectId.DynamicViewportSlot, 522, 372, 516, 554, 16, false,
        cfg.paintNightRoom ? [0.75, 0.78, 0.88, 1.0] : [1, 1, 1, 1], 0.15);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.TogglePaintNightRoom, 0, 324, 116, 98, 26,
        cfg.paintNightRoom ? "Night Bay" : "Showroom", cfg.paintNightRoom, 10.5);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.TogglePaintTurntable, 0, 718, 622, 102, 26,
        "Turntable", cfg.paintTurntableActive, 10.5);
    ["3/4", "Side", "Front", "Rear", "Top"].forEach((c, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectPaintCamera, i, 302 + i * 52, 622, 46, 24, c, cfg.paintCameraIndex === i, 10));

    panel(buf, 1028, 372, 468, 558, 18, theme.surface1, theme.hairlineEdge, 1.0);
    ["Body", "Roof", "Accent", "Rims", "Calipers", "Glass", "Livery", "Plate"].forEach((z, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectPaintZone, i,
            860 + (i % 4) * 112, 118 + Math.floor(i / 4) * 32, 104, 26, z, cfg.paintZoneIndex === i, 10.5));

    const activeCol = PaintSwatches[cfg.paintSwatchIndex % PaintSwatches.length];
    txtL(buf, tf, "Custom Finish Tint", 812, 174, 11.5, theme.inkSecondary, true);
    panel(buf, 844, 224, 64, 56, 12, activeCol, theme.hairlineEdge, 1.5);
    const hues = [
        [0.94,0.22,0.26,1],[0.96,0.56,0.14,1],[0.96,0.84,0.16,1],
        [0.22,0.82,0.44,1],[0.14,0.72,0.94,1],[0.36,0.32,0.92,1],[0.86,0.24,0.68,1]
    ];
    for (let h = 0; h < 6; h++)
    {
        const sw = 58, sx = 892 + h * sw + 0.5 * sw;
        gradRect(buf, sx, 224, sw + 1, 52, (h === 0 || h === 5) ? 10 : 0, 2, hues[h], hues[h + 1]);
    }
    PaintSwatches.forEach((col, i) => {
        const cx = 830 + (i % 10) * 44, cy = 296 + Math.floor(i / 10) * 38, sel = (cfg.paintSwatchIndex === i);
        circle(buf, cx, cy, 28, col, sel ? theme.ctaSurface : theme.hairlineEdge, sel ? 2.5 : 1.0);
        pushHit(targets, FrontierOsCommand.SelectPaintSwatch, i, cx, cy, 34, 34);
    });

    txtL(buf, tf, "Surface Finish", 812, 368, 11.5, theme.inkSecondary, true);
    ["Gloss", "Metallic", "Pearl", "Satin", "Matte", "Chrome", "Carbon"].forEach((f, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectPaintFinish, i,
            864 + (i % 4) * 108, 398 + Math.floor(i / 4) * 32, 100, 26, f, cfg.paintFinishIndex === i, 10.5));

    txtL(buf, tf, "Racing Livery", 812, 468, 11.5, theme.inkSecondary, true);
    ["None", "Twin", "Center", "Side", "Fade", "Stripe"].forEach((l, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectPaintLivery, i,
            882 + (i % 3) * 144, 498 + Math.floor(i / 3) * 32, 134, 26, l, cfg.paintLiveryIndex === i, 10.5));

    panel(buf, 1028, 608, 428, 44, 22, theme.ctaSurface);
    txtC(buf, tf, "Apply Paint · 150 PGM", 1028, 608, 13.5, theme.ctaInk, true);
    pushHit(targets, FrontierOsCommand.ApplyPaintSelection, 0, 1028, 608, 428, 44);
}

function encodeLightingApp(buf, targets, tf, theme, cfg)
{
    encodeAppBar(buf, targets, tf, theme, "Lighting", cfg.lightingInteriorRoom ? "Cabin" : "Exterior");
    panel(buf, 352, 372, 660, 558, 18, [0.025, 0.028, 0.036, 1.0], theme.hairlineEdge, 1.0);
    sprite(buf, VisualSubrectId.DynamicViewportSlot, 352, 372, 656, 554, 16, false, [0.85, 0.90, 1.00, 1.0], 0.28);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.ToggleLightingRoom, 0, 96, 118, 116, 28,
        cfg.lightingInteriorRoom ? "Interior" : "Exterior", true, 11);

    ["Night Drive", "Track", "Lounge", "Show", "Stealth"].forEach((sc, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectLightingScene, i, 96 + i * 124, 620, 114, 28,
            sc, cfg.lightingSceneIndex === i, 11));

    panel(buf, 784, 372, 180, 558, 18, theme.surface1, theme.hairlineEdge, 1.0);
    ["Headlamps", "Daytime DRL", "Taillamps", "Indicators", "Fog Lamps", "Underglow", "Ambient", "Footwell", "Dash Strip"].forEach((z, i) => {
        const cy = 134 + i * 56, sel = (cfg.lightingZoneIndex === i), lit = ((cfg.lightingZoneMask >> i) & 1) !== 0;
        panel(buf, 784, cy, 160, 46, 12, sel ? theme.surface3 : theme.surface2, sel ? theme.accent : theme.hairlineEdge, sel ? 1.5 : 1.0);
        circle(buf, 720, cy, 10, lit ? theme.accent : theme.inkMuted);
        txtL(buf, tf, z, 734, cy, 11.5, theme.inkPrimary, sel);
        pushHit(targets, FrontierOsCommand.SelectLightingZone, i, 784, cy, 160, 46);
    });

    panel(buf, 1074, 372, 376, 558, 18, theme.surface1, theme.hairlineEdge, 1.0);
    const zoneOn = ((cfg.lightingZoneMask >> cfg.lightingZoneIndex) & 1) !== 0;
    const dcx = 1074, dcy = 224;
    GaugeComponents.appendCircularArc(buf, { centerX: dcx, centerY: dcy, innerRadiusPx: 68, outerRadiusPx: 82, startAngleRad: 2.35619, sweepAngleRad: 4.71239, roundCaps: true, startColor: theme.surface2, endColor: theme.surface2 });
    if (zoneOn)
    {
        const sw = 4.71239 * Math.max(0.05, clamp01(cfg.lightingMasterLevel01));
        GaugeComponents.appendCircularArc(buf, { centerX: dcx, centerY: dcy, innerRadiusPx: 68, outerRadiusPx: 82, startAngleRad: 2.35619, sweepAngleRad: sw, haloRadiusPx: 8, roundCaps: true, startColor: theme.accent, endColor: theme.accent });
        const ta = 2.35619 + sw;
        circle(buf, dcx + Math.cos(ta) * 75, dcy + Math.sin(ta) * 75, 18, theme.ctaSurface, theme.accent, 2.0);
    }
    circle(buf, dcx, dcy, 94, zoneOn ? theme.surface3 : theme.surface2, zoneOn ? theme.accent : theme.hairlineEdge, 1.5);
    txtC(buf, tf, zoneOn ? "ON" : "OFF", dcx, dcy - 6, 18, zoneOn ? theme.inkPrimary : theme.inkMuted, true);
    txtC(buf, tf, "Tap Power", dcx, dcy + 16, 10, theme.inkSecondary);
    pushHit(targets, FrontierOsCommand.ToggleLightingPower, 0, dcx, dcy, 110, 110);

    txtL(buf, tf, "Color Temperature", 912, 356, 12, theme.inkSecondary, true);
    txtR(buf, tf, `${Math.round(cfg.lightingKelvin)} K`, 1236, 356, 12, theme.inkPrimary, true);
    gradRect(buf, 1074, 386, 326, 24, 12, 2, [1.0, 0.72, 0.34, 1.0], [0.56, 0.78, 1.00, 1.0]);
    const kelT = clamp01((cfg.lightingKelvin - 2800) / 4200);
    circle(buf, 911 + kelT * 326, 386, 22, theme.ctaSurface);
    pushHit(targets, FrontierOsCommand.SetLightingKelvin, 0, 1074, 386, 326, 30);

    txtL(buf, tf, "Light Effect", 912, 444, 12, theme.inkSecondary, true);
    ["Steady", "Pulse", "Breathe", "Welcome"].forEach((e, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectLightingEffect, i,
            990 + (i % 2) * 168, 482 + Math.floor(i / 2) * 38, 154, 30, e, cfg.lightingEffectIndex === i, 11.5));

    panel(buf, 1074, 594, 326, 64, 14, theme.surface2, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "Auto Dusk & Approach Beam", 928, 580, 12, theme.inkPrimary, true);
    txtL(buf, tf, "Active on 3D Controlled Integrator", 928, 604, 10.5, theme.accent);
}

function encodeTelemetryApp(buf, targets, tf, theme, reading)
{
    encodeAppBar(buf, targets, tf, theme, "Telemetry", "AWD Live");
    panel(buf, 167, 372, 294, 548, 18, theme.surface1, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "Tyres & Brakes", 38, 122, 14.5, theme.inkPrimary, true);
    sprite(buf, VisualSubrectId.TelemetryTopChassis, 167, 374, 126, 268, 0, true, withAlpha(theme.inkPrimary, 0.85));

    const corners = reading.corners || [
        { treadTempC: 68, pressureBar: 2.41 }, { treadTempC: 68, pressureBar: 2.41 },
        { treadTempC: 82, pressureBar: 2.34 }, { treadTempC: 82, pressureBar: 2.41 },
    ];
    for (let w = 0; w < 4; w++)
    {
        const sx = (w % 2 === 0) ? 94 : 240, ay = (w < 2) ? 278 : 472;
        const c = corners[w] || { treadTempC: 68, pressureBar: 2.4 };
        panel(buf, sx, ay, 34, 58, 10, evalThermalColor(c.treadTempC ?? 68), theme.hairlineEdge, 1.0);
        txtC(buf, tf, `${Math.round((c.pressureBar ?? 2.4) * 14.5038)} PSI`, sx, ay + (w < 2 ? -44 : 44), 11, theme.inkPrimary, true);
    }
    txtC(buf, tf, "Sport Compound · Optimal Temp", 167, 616, 11, theme.okGreen);

    panel(buf, 653, 261, 650, 326, 18, theme.surface1, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "Drive", 352, 122, 14.5, theme.inkPrimary, true);
    const spd = Math.max(0, Math.min(450, Math.round(reading.speedKph || 0)));
    txtC(buf, tf, `${spd}`, 596, 212, 100, theme.inkPrimary, false, true);
    txtL(buf, tf, "km/h", 726, 232, 14, theme.inkSecondary);
    const gStr = (reading.activeGear ?? 1) < 0 ? "R" : ((reading.activeGear ?? 1) === 0 ? "N" : "D");
    panel(buf, 750, 178, 44, 44, 12, theme.surface2, theme.accent, 1.5);
    txtC(buf, tf, gStr, 750, 178, 22, theme.accent, true);

    txtC(buf, tf, "THR", 422, 162, 10.5, theme.inkMuted);
    GaugeComponents.appendSegmentedMeter(buf, 422, 240, 18, 118, 12, reading.throttle01 || 0, 3, 3, true, theme.okGreen, theme.okGreen);
    txtC(buf, tf, "BRK", 884, 162, 10.5, theme.inkMuted);
    GaugeComponents.appendSegmentedMeter(buf, 884, 240, 18, 118, 12, reading.brake01 || 0, 3, 3, true, theme.alertCrimson, theme.alertCrimson);

    const hdg = Math.round(reading.headingDegrees || 0) % 360;
    txtL(buf, tf, `Heading  ${String(hdg < 0 ? hdg + 360 : hdg).padStart(3, "0")}°`, 360, 330, 11.5, theme.inkSecondary);
    GaugeComponents.appendSegmentedMeter(buf, 502, 360, 284, 14, 16, ((reading.headingDegrees || 0) % 360) / 360.0, 3, 2, false, theme.accent, theme.accent);

    const rpm = Math.round(reading.engineRpm || 0);
    txtL(buf, tf, `RPM  ${rpm}`, 672, 330, 11.5, theme.inkSecondary);
    GaugeComponents.appendSegmentedMeter(buf, 814, 360, 284, 14, 16, rpm / Math.max(1000, reading.maximumRpm || 8200), 3, 2, false, theme.accent, theme.alertCrimson);

    panel(buf, 1126, 261, 268, 326, 18, theme.surface1, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "G-Force", 1014, 122, 14.5, theme.inkPrimary, true);
    const lat = reading.lateralG || 0, lon = reading.longitudinalG || 0;
    const dx = Math.max(-1, Math.min(1, lat / 1.5)) * 76, dy = Math.max(-1, Math.min(1, -lon / 1.5)) * 76;
    GaugeComponents.appendCollimatedReticle(buf, 1126, 250, 84, 1.2, dx, dy, 7, withAlpha(theme.inkPrimary, 0.28), theme.accent);
    const sgn = v => `${v >= 0 ? "+" : ""}${v.toFixed(2)}G`;
    txtC(buf, tf, `Lat ${sgn(lat)}  ·  Lon ${sgn(lon)}`, 1126, 384, 11.5, theme.inkSecondary);

    panel(buf, 794, 542, 932, 208, 18, theme.surface1, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "Pitch & Roll", 352, 464, 14.5, theme.inkPrimary, true);
    const pDeg = reading.chassisPitchDegrees || 0, rDeg = reading.chassisRollDegrees || 0;
    panel(buf, 558, 546, 290, 1.5, 0, withAlpha(theme.inkPrimary, 0.16));
    sprite(buf, VisualSubrectId.TelemetrySideVehicle, 558, 546, 204, 80, 0, true, theme.inkPrimary, 0, pDeg * 0.0174533);
    txtC(buf, tf, `Pitch ${pDeg >= 0 ? "+" : ""}${pDeg.toFixed(1)}°`, 558, 616, 12, theme.inkSecondary, true);
    panel(buf, 1028, 546, 290, 1.5, 0, withAlpha(theme.inkPrimary, 0.16));
    sprite(buf, VisualSubrectId.TelemetryRearVehicle, 1028, 546, 146, 80, 0, true, theme.inkPrimary, 0, rDeg * 0.0174533);
    txtC(buf, tf, `Roll ${rDeg >= 0 ? "+" : ""}${rDeg.toFixed(1)}°`, 1028, 616, 12, theme.inkSecondary, true);
}

function encodeEnergyApp(buf, targets, tf, theme, reading, cfg)
{
    encodeAppBar(buf, targets, tf, theme, "Energy", `${Math.round(cfg.vltBalance)} VLT`);
    const pws = [
        ["Gasoline", "58 L  ·  540 km", VisualSubrectId.EnergyIconGas, [0.098, 0.839, 0.910, 1.0]],
        ["Diesel",   "62 L  ·  720 km", VisualSubrectId.EnergyIconDiesel, [1.000, 0.690, 0.000, 1.0]],
        ["Hybrid",   "78 kWh + 45 L",   VisualSubrectId.EnergyIconDualFuel, [0.184, 0.890, 0.549, 1.0]],
        ["Electric", "96 kWh · 510 km", VisualSubrectId.EnergyIconElectric, [1.000, 0.122, 0.608, 1.0]],
    ];
    pws.forEach(([title, spec, icon, glow], i) => {
        const cx = 20 + i * 218 + 102, cy = 266, sel = (cfg.powertrainOrdinal === i);
        panel(buf, cx, cy, 204, 336, 18, sel ? blendRgba(theme.surface2, glow, 0.14) : theme.surface1,
            sel ? glow : theme.hairlineEdge, sel ? 2.0 : 1.0);
        sprite(buf, icon, cx, cy - 30, 112, 140, 0, true);
        txtC(buf, tf, title, cx, cy + 78, 15, theme.inkPrimary, true);
        txtC(buf, tf, spec, cx, cy + 104, 11.5, sel ? glow : theme.inkSecondary);
        if (sel) { panel(buf, cx, cy + 138, 88, 24, 12, glow); txtC(buf, tf, "Active", cx, cy + 138, 10.5, theme.ctaInk, true); }
        pushHit(targets, FrontierOsCommand.SelectPowertrain, i, cx, cy, 204, 336);
    });

    panel(buf, 1077, 266, 366, 336, 18, theme.surface1, theme.hairlineEdge, 1.0);
    ["Charge", "Settings", "History"].forEach((t, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectEnergyTab, i, 958 + i * 118, 126, 108, 28, t, cfg.energyTabIndex === i, 11));
    if (cfg.energyTabIndex === 0)
    {
        [["Home AC Wallbox","11 kW · 0.14 VLT/kWh"],["Public AC Type-2","22 kW · 0.28 VLT/kWh"],
         ["DC Fast 150 kW","34 min to 80%"],["Ultra 800 V","18 min to 80%"]].forEach(([n, s], i) => {
            const cy = 178 + i * 48, sel = (cfg.selectedChargerIndex === i);
            panel(buf, 1077, cy, 334, 40, 10, sel ? theme.surface3 : theme.surface2, sel ? theme.accent : theme.hairlineEdge, 1.0);
            txtL(buf, tf, n, 926, cy - 6, 11.5, theme.inkPrimary, sel);
            txtL(buf, tf, s, 926, cy + 10, 10, theme.inkSecondary);
            pushHit(targets, FrontierOsCommand.SelectChargerUnit, i, 1077, cy, 334, 40);
        });
        panel(buf, 1077, 396, 334, 42, 21, cfg.chargingActive ? theme.okGreen : theme.ctaSurface);
        txtC(buf, tf, cfg.chargingActive ? "Charging Active · Stop" : "Start Charging", 1077, 396, 13, theme.ctaInk, true);
        pushHit(targets, FrontierOsCommand.ToggleChargingActive, 0, 1077, 396, 334, 42);
    }
    else
    {
        txtL(buf, tf, cfg.chargePortLocked ? "Charge Port: Locked" : "Charge Port: Unlocked", 920, 200, 13.5, theme.inkPrimary, true);
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.ToggleChargePortLock, 0, 1077, 252, 220, 36, "Toggle Port Lock", !cfg.chargePortLocked, 12);
        txtC(buf, tf, "Cluster Left / Right Pod Assign", 1077, 318, 11.5, theme.inkSecondary);
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.AssignLeftPodMode, 0, 990, 362, 148, 34, "Set Left Pod", false, 11.5);
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.AssignRightPodMode, 0, 1164, 362, 148, 34, "Set Right Pod", false, 11.5);
    }

    const podOrange = [1.0, 0.353, 0.122, 1.0];
    const pods = [
        ["LEVEL", cfg.batteryFraction01, `${Math.round(cfg.batteryFraction01 * 100)}%`],
        ["RANGE", clamp01((reading.estimatedRangeKm || 376) / 550), `${Math.round(Math.max(376, reading.estimatedRangeKm || 376))}`],
        ["FLOW", 0.44, "44%"],
        ["PORT", cfg.chargePortLocked ? 1.0 : 0.25, cfg.chargePortLocked ? "100%" : "25%"],
        ["WARN", 0.18, "18%"],
        ["RADAR", 0.65, "65%"],
        ["ROUTE", 0.82, "82%"],
    ];
    pods.forEach(([lbl, frac, val], i) => {
        const cx = 104 + i * 178, cy = 548, sel = (cfg.selectedPodSlot === i);
        circle(buf, cx, cy, 152, [0.085, 0.088, 0.100, 1.0], sel ? podOrange : theme.hairlineEdge, sel ? 2.0 : 1.0);
        GaugeComponents.appendCircularArc(buf, { centerX: cx, centerY: cy, innerRadiusPx: 58, outerRadiusPx: 66, startAngleRad: 2.35619, sweepAngleRad: 4.71239 * frac, haloRadiusPx: 6.0, roundCaps: true, startColor: podOrange, endColor: podOrange });
        txtC(buf, tf, val, cx, cy - 6, 22, theme.inkPrimary, true);
        txtC(buf, tf, lbl, cx, cy + 22, 9.5, podOrange, true);
        const asgL = (cfg.leftPodMode === i), asgR = (cfg.rightPodMode === i);
        if (asgL || asgR)
        {
            panel(buf, cx, cy + 64, 54, 18, 9, podOrange);
            txtC(buf, tf, asgL ? "LEFT" : "RIGHT", cx, cy + 64, 9, theme.ctaInk, true);
        }
        pushHit(targets, FrontierOsCommand.SelectEnergyPodSlot, i, cx, cy, 156, 156);
    });
}

function encodeCockpitApp(buf, targets, tf, theme, reading, cfg)
{
    const cluNames = ["Sport Chrono", "Apex Hockey", "Luxury Filigree", "Cobalt Dual", "GT Quad-Wing"];
    encodeAppBar(buf, targets, tf, theme, "Cockpit", cluNames[cfg.clusterDesignIndex % 5]);

    gradRect(buf, 470, 275, 900, 354, 18, 3, [0.045,0.055,0.075,1], [0.015,0.017,0.022,1]);
    panel(buf, 470, 275, 900, 354, 18, [0,0,0,0], theme.hairlineEdge, 1.0);
    sprite(buf, VisualSubrectId.CarbonWeavePattern, 470, 275, 896, 350, 16, false, [0.25, 0.25, 0.28, 0.22]);

    const rpmFrac = clamp01((reading.engineRpm || 0) / Math.max(1000, reading.maximumRpm || 8200));
    const brt = cfg.clusterBrightness01;
    const dialTints = [
        [0.94, 0.34, 0.24, 1.0], [0.96, 0.62, 0.16, 1.0],
        [0.88, 0.76, 0.44, 1.0], [0.22, 0.56, 0.98, 1.0], [0.24, 0.84, 0.66, 1.0],
    ];
    const tint = dialTints[cfg.clusterDesignIndex % 5];
    GaugeComponents.appendCircularArc(buf, { centerX: 470, centerY: 274, innerRadiusPx: 104, outerRadiusPx: 114, startAngleRad: 2.35619, sweepAngleRad: 4.71239, roundCaps: true, startColor: withAlpha(theme.inkPrimary, 0.14), endColor: withAlpha(theme.inkPrimary, 0.14) });
    GaugeComponents.appendCircularArc(buf, { centerX: 470, centerY: 274, innerRadiusPx: 104, outerRadiusPx: 114, startAngleRad: 2.35619, sweepAngleRad: 4.71239 * Math.max(0.08, rpmFrac), haloRadiusPx: 8 * brt, roundCaps: true, startColor: tint, endColor: rpmFrac > 0.8 ? theme.alertCrimson : tint });

    circle(buf, 200, 274, 112, [0.03,0.034,0.044,0.9], withAlpha(tint, 0.45 * brt), 2.0);
    txtC(buf, tf, "RPM", 200, 246, 10.5, theme.inkMuted);
    txtC(buf, tf, `${((reading.engineRpm || 0) * 0.001).toFixed(1)}k`, 200, 278, 24, withAlpha(theme.inkPrimary, brt), true);

    circle(buf, 740, 274, 112, [0.03,0.034,0.044,0.9], withAlpha(tint, 0.45 * brt), 2.0);
    circle(buf, 740, 274, 58, [0,0,0,0], theme.hairlineEdge, 1.0);
    circle(buf, 740 + (reading.lateralG || 0) * 34, 274 - (reading.longitudinalG || 0) * 34, 10, withAlpha(tint, brt), null, 0, 4 * brt);
    txtC(buf, tf, "G-METER", 740, 344, 9.5, theme.inkMuted);

    txtC(buf, tf, `${Math.round(reading.speedKph || 0)}`, 470, 260, 76, withAlpha(theme.inkPrimary, brt), false, true);
    txtC(buf, tf, "km/h", 470, 308, 13, theme.inkSecondary);
    txtC(buf, tf, cluNames[cfg.clusterDesignIndex % 5], 470, 424, 13, tint, true);

    ["Live", "Sweep", "Idle"].forEach((m, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectCockpitPreview, i, 68 + i * 68, 124, 60, 24, m, cfg.cockpitPreviewMode === i, 10.5));

    panel(buf, 1097, 275, 326, 354, 18, theme.surface1, theme.hairlineEdge, 1.0);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectCockpitTab, 0, 1016, 126, 140, 28, "Design", cfg.cockpitRightTab === 0, 11.5);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectCockpitTab, 1, 1176, 126, 140, 28, "Display", cfg.cockpitRightTab === 1, 11.5);

    txtL(buf, tf, `Cluster Brightness  ${Math.round(cfg.clusterBrightness01 * 100)}%`, 956, 174, 11.5, theme.inkSecondary, true);
    panel(buf, 1097, 204, 280, 20, 10, theme.surface2);
    const bfw = Math.max(20, 280 * cfg.clusterBrightness01);
    panel(buf, 957 + 0.5 * bfw, 204, bfw, 20, 10, theme.accent);
    pushHit(targets, FrontierOsCommand.SetClusterBrightness, 0, 1097, 204, 280, 28);

    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.ToggleBootSequence, 0, 1097, 258, 280, 34, cfg.bootSequenceEnabled ? "Boot Animation: On" : "Boot Animation: Off", cfg.bootSequenceEnabled, 11.5);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.ToggleFollowDriveMode, 0, 1097, 304, 280, 34, cfg.followDriveMode ? "Follow Drive Mode: On" : "Follow Drive Mode: Off", cfg.followDriveMode, 11.5);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.ToggleEnergyPods, 0, 1097, 350, 280, 34, cfg.energyPodsVisible ? "Energy Pods: Visible" : "Energy Pods: Hidden", cfg.energyPodsVisible, 11.5);
    txtC(buf, tf, "Syncs directly with Slot 1 Cluster", 1097, 408, 10.5, theme.inkMuted);

    cluNames.forEach((n, i) => {
        const cx = 20 + i * 250 + 119, cy = 557, sel = (cfg.clusterDesignIndex === i);
        panel(buf, cx, cy, 238, 178, 14, theme.surface1, sel ? theme.accent : theme.hairlineEdge, sel ? 2.0 : 1.0);
        sprite(buf, VisualSubrectId.ClusterPreview0 + i, cx, cy - 24, 218, 84, 8, false);
        txtL(buf, tf, n, cx - 105, cy + 44, 13, theme.inkPrimary, true);
        txtL(buf, tf, sel ? "Active Layout" : "Tap to Equip", cx - 105, cy + 66, 11, sel ? theme.accent : theme.inkMuted);
        pushHit(targets, FrontierOsCommand.SelectClusterDesign, i, cx, cy, 238, 178);
    });
}

function encodeExchangeApp(buf, targets, tf, theme, cfg)
{
    encodeAppBar(buf, targets, tf, theme, "Exchange", "0.08% Fee");
    const syms = ["CR", "EPC", "PGM", "PXC", "GRD", "VLT"];
    const prices = [0.05, 1.00, 2.40, 0.85, 1.25, 0.50];

    panel(buf, 640, 380, 984, 532, 22, theme.surface1, theme.hairlineEdge, 1.0);
    ["Swap", "Send", "Buy", "Convert"].forEach((t, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectExchangeTab, i, 244 + i * 114, 152, 102, 30, t, cfg.exchangeTabIndex === i, 12));

    const fi = cfg.fromCoinIndex % 6, ti = cfg.toCoinIndex % 6;
    const amt = parseFloat(cfg.exchangeAmountText || "0") || 0;
    const out = (amt * prices[fi]) / Math.max(0.01, prices[ti]);

    panel(buf, 480, 256, 614, 120, 16, theme.surface2, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "From", 196, 214, 11.5, theme.inkMuted);
    sprite(buf, VisualSubrectId.CoinTokenCr + fi, 218, 260, 40, 40, 20, true);
    txtL(buf, tf, syms[fi], 248, 260, 18, theme.inkPrimary, true);
    pushHit(targets, FrontierOsCommand.SelectFromCoin, 0, 240, 260, 140, 52);
    txtR(buf, tf, cfg.exchangeAmountText || "0", 764, 256, 36, theme.inkPrimary, false, true);

    circle(buf, 480, 326, 36, theme.surface3, theme.hairlineEdge, 1.0);
    txtC(buf, tf, "<>", 480, 326, 12, theme.accent, true);
    pushHit(targets, FrontierOsCommand.SwapCoinDirection, 0, 480, 326, 40, 40);

    panel(buf, 480, 402, 614, 120, 16, theme.surface2, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "To (Estimated)", 196, 360, 11.5, theme.inkMuted);
    sprite(buf, VisualSubrectId.CoinTokenCr + ti, 218, 406, 40, 40, 20, true);
    txtL(buf, tf, syms[ti], 248, 406, 18, theme.inkPrimary, true);
    pushHit(targets, FrontierOsCommand.SelectToCoin, 0, 240, 406, 140, 52);
    txtR(buf, tf, out.toFixed(2), 764, 404, 34, theme.accent, false, true);

    txtL(buf, tf, `Balance: ${Math.round(cfg.epcBalance)} EPC  ·  ${Math.round(cfg.pgmBalance)} PGM`, 176, 492, 12, theme.inkSecondary);
    panel(buf, 480, 566, 614, 52, 26, theme.ctaSurface);
    txtC(buf, tf, "Execute Instant Swap", 480, 566, 14.5, theme.ctaInk, true);
    pushHit(targets, FrontierOsCommand.ExecuteExchangeSwap, 0, 480, 566, 614, 52);

    ["25%", "50%", "75%", "Max"].forEach((p, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectExchangePercent, i, 846 + i * 72, 212, 64, 28, p, cfg.exchangePercentIndex === i, 11));

    ["1","2","3","4","5","6","7","8","9",".","0","DEL"].forEach((k, i) => {
        const cx = 860 + (i % 3) * 94, cy = 282 + Math.floor(i / 3) * 86;
        circle(buf, cx, cy, 70, theme.surface2, theme.hairlineEdge, 1.0);
        txtC(buf, tf, k, cx, cy, i === 11 ? 13 : 22, theme.inkPrimary, i === 11);
        pushHit(targets, FrontierOsCommand.PressExchangeKeypad, i, cx, cy, 74, 74);
    });
}

function encodeMarketplaceApp(buf, targets, tf, theme, cfg)
{
    encodeAppBar(buf, targets, tf, theme, "Marketplace", `${Math.round(cfg.epcBalance)} EPC`);
    ["Discover", "Games", "Magazines", "Themes", "Scenes", "Liveries", "Clusters", "Library"].forEach((t, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectMarketTab, i, 84 + i * 144, 106, 134, 28, t, cfg.marketTabIndex === i, 11.5));

    panel(buf, 640, 250, 1232, 224, 20, theme.surface1, theme.hairlineEdge, 1.0);
    sprite(buf, VisualSubrectId.MarketGameNeonDrift, 640, 250, 1228, 220, 18, false);
    gradRect(buf, 640, 250, 1228, 220, 18, 2, [0.04,0.045,0.06,0.88], [0.04,0.045,0.06,0.15]);
    txtL(buf, tf, "FEATURED  ·  TIME-TRIAL DRIFT RACER", 60, 186, 11, theme.accent, true);
    txtL(buf, tf, "Neon Drift", 60, 224, 34, [0.96,0.97,0.99,1], true);
    txtL(buf, tf, "Tuned Touge physics, cockpit telemetry & ghost replays.", 60, 266, 13.5, [1,1,1,0.78]);
    panel(buf, 146, 314, 172, 38, 19, cfg.neonDriftOwned ? theme.okGreen : theme.ctaSurface);
    txtC(buf, tf, cfg.neonDriftOwned ? "Owned · Launch" : "Get · 1,200 EPC", 146, 314, 12.5, theme.ctaInk, true);
    pushHit(targets, FrontierOsCommand.PurchaseNeonDrift, 0, 146, 314, 172, 38);

    [["Lane Rush","Free",VisualSubrectId.MarketGameLaneRush],
     ["Brick Breaker","400 EPC",VisualSubrectId.MarketGameBreaker],
     ["2048 Tiles","Free",VisualSubrectId.MarketGameTiles2048]].forEach(([t, p, img], i) => {
        const cx = 24 + i * 260 + 124, cy = 514;
        panel(buf, cx, cy, 248, 252, 16, theme.surface1, theme.hairlineEdge, 1.0);
        sprite(buf, img, cx, cy - 42, 224, 126, 10, false);
        txtL(buf, tf, t, cx - 110, cy + 50, 14.5, theme.inkPrimary, true);
        txtL(buf, tf, p, cx - 110, cy + 76, 11.5, theme.accent, true);
    });

    [["APEX","Trackcraft",[1.00,0.23,0.31,1],VisualSubrectId.GalleryPhoto0],
     ["Torque","Engineering",[1.00,0.82,0.25,1],VisualSubrectId.GalleryPhoto2],
     ["GRID","Telemetry",[0.56,0.49,1.00,1],VisualSubrectId.GalleryPhoto4],
     ["Atlas Drives","Grand Tour",[0.24,0.86,0.52,1],VisualSubrectId.GalleryPhoto6]].forEach(([n, s, hue, p], i) => {
        const cx = 804 + (i % 2) * 234 + 111, cy = 448 + Math.floor(i / 2) * 132;
        panel(buf, cx, cy, 222, 120, 14, theme.surface1, theme.hairlineEdge, 1.0);
        sprite(buf, p, cx, cy, 218, 116, 12, false);
        panel(buf, cx, cy, 218, 116, 12, [0.04,0.045,0.06,0.62]);
        txtL(buf, tf, n, cx - 95, cy - 12, 18, hue, true);
        txtL(buf, tf, s, cx - 95, cy + 16, 11.5, [1,1,1,0.85]);
        pushHit(targets, FrontierOsCommand.SelectMagazineIssue, i, cx, cy, 222, 120);
    });
}

function encodeMessagesApp(buf, targets, tf, theme, cfg)
{
    const chatAccents = [
        [0.243,0.569,1.0,1],[0.239,0.863,0.518,1],[0.561,0.486,1.0,1],[1.0,0.231,0.306,1],
        [0.98,0.54,0.14,1],[0.098,0.839,0.91,1],[0.92,0.30,0.64,1],[0.58,0.64,0.72,1]
    ];
    const chatCol = chatAccents[cfg.chatAccentIndex % 8];
    encodeAppBar(buf, targets, tf, theme, "Messages", "3 Online");

    panel(buf, 166, 372, 292, 548, 18, theme.surface1, theme.hairlineEdge, 1.0);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectMessagesSegment, 0, 98, 122, 126, 28, "Chats", cfg.messagesSegmentIndex === 0, 11.5);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectMessagesSegment, 1, 234, 122, 126, 28, "Contacts", cfg.messagesSegmentIndex === 1, 11.5);

    const threads = [
        ["Garage 7","Dinner tonight after quali?","G7",[0.24,0.57,1.0,1],true],
        ["Pit Crew","Front camber -2.1 set","PC",[0.24,0.86,0.52,1],false],
        ["Sunday Brunch","08:30 convoy at Pier 4","SB",[0.96,0.54,0.14,1],false],
        ["Team Alpha","Sector 2 split looks quick","TA",[0.56,0.49,1.0,1],true],
        ["Madison Jones","Shared 2 track stills","MJ",[0.92,0.30,0.64,1],false],
        ["Miguel Cohen","Checking oil temp now","MC",[0.10,0.84,0.91,1],false],
        ["Lea Nor","Copy that, box next lap","LN",[1.0,0.82,0.25,1],false],
    ];
    threads.forEach(([name, prev, ini, disc, unread], i) => {
        const cy = 184 + i * 68, sel = (cfg.selectedThreadIndex === i);
        panel(buf, 166, cy, 268, 60, 12, sel ? theme.surface3 : theme.surface2, sel ? chatCol : theme.hairlineEdge, sel ? 1.5 : 1.0);
        circle(buf, 60, cy, 38, disc);
        txtC(buf, tf, ini, 60, cy, 13, theme.ctaInk, true);
        txtL(buf, tf, name, 88, cy - 10, 13, theme.inkPrimary, true);
        txtL(buf, tf, prev, 88, cy + 12, 11, theme.inkSecondary);
        if (unread) circle(buf, 282, cy - 10, 9, chatCol);
        pushHit(targets, FrontierOsCommand.SelectMessagesThread, i, 166, cy, 268, 60);
    });

    const act = threads[cfg.selectedThreadIndex % threads.length];
    panel(buf, 652, 372, 652, 548, 18, theme.surface1, theme.hairlineEdge, 1.0);
    panel(buf, 652, 126, 650, 52, 16, theme.surface2, theme.hairlineEdge, 1.0);
    circle(buf, 362, 126, 32, act[3]);
    txtC(buf, tf, act[2], 362, 126, 11.5, theme.ctaInk, true);
    txtL(buf, tf, act[0], 390, 126, 15, theme.inkPrimary, true);

    const scr = cfg.messagesScrollPx;
    panel(buf, 502, 206 - scr, 312, 46, 16, theme.surface2);
    txtL(buf, tf, "Paddock session ends at 19:30.", 364, 206 - scr, 12.5, theme.inkPrimary);
    panel(buf, 780, 268 - scr, 324, 46, 16, chatCol);
    txtL(buf, tf, "Parked in Bay 4, data looks clean.", 634, 268 - scr, 12.5, theme.ctaInk, true);
    sprite(buf, VisualSubrectId.GalleryPhoto0, 494, 376 - scr, 296, 146, 14, false);
    panel(buf, 514, 480 - scr, 336, 46, 16, theme.surface2);
    txtL(buf, tf, act[1], 364, 480 - scr, 12.5, theme.inkPrimary);
    if (cfg.sentReplyCount > 0)
    {
        panel(buf, 796, 542 - scr, 292, 44, 16, chatCol);
        txtL(buf, tf, "On my way - ETA 8 min", 668, 542 - scr, 12.5, theme.ctaInk, true);
    }

    panel(buf, 652, 610, 616, 42, 21, theme.surface2, theme.hairlineEdge, 1.0);
    txtL(buf, tf, `Message ${act[0]}...`, 366, 610, 12.5, theme.inkMuted);
    panel(buf, 908, 610, 88, 32, 16, chatCol);
    txtC(buf, tf, "Send", 908, 610, 12, theme.ctaInk, true);
    pushHit(targets, FrontierOsCommand.SendQuickChatReply, 0, 908, 610, 96, 38);

    panel(buf, 1126, 372, 268, 548, 18, theme.surface1, theme.hairlineEdge, 1.0);
    circle(buf, 1126, 162, 64, act[3]);
    txtC(buf, tf, act[2], 1126, 162, 22, theme.ctaInk, true);
    txtC(buf, tf, act[0], 1126, 210, 14.5, theme.inkPrimary, true);
    txtL(buf, tf, "Theme Accent", 1014, 258, 11.5, theme.inkSecondary, true);
    chatAccents.forEach((col, i) => {
        const cx = 1028 + (i % 4) * 56, cy = 294 + Math.floor(i / 4) * 38, sel = (cfg.chatAccentIndex === i);
        circle(buf, cx, cy, 26, col, sel ? theme.ctaSurface : theme.hairlineEdge, sel ? 2.5 : 1.0);
        pushHit(targets, FrontierOsCommand.SelectChatColor, i, cx, cy, 32, 32);
    });
    txtL(buf, tf, "Shared Photos", 1014, 386, 11.5, theme.inkSecondary, true);
    for (let i = 0; i < 6; i++)
    {
        sprite(buf, VisualSubrectId.GalleryPhoto0 + i, 1054 + (i % 3) * 72, 436 + Math.floor(i / 3) * 66, 64, 56, 8, false);
    }
}

function encodeTeamRadioApp(buf, targets, tf, theme, cfg)
{
    encodeAppBar(buf, targets, tf, theme, "Team Radio", cfg.radioTransmitting ? "TX LIVE" : "Standby");
    panel(buf, 167, 372, 294, 548, 18, theme.surface1, theme.hairlineEdge, 1.0);
    const chs = [["Squad Alpha","148.250 MHz"],["Team Frontier","151.625 MHz"],["Proximity","156.800 MHz"],["Lobby","160.050 MHz"],["Race Control","121.500 MHz"]];
    chs.forEach(([n, f], i) => {
        const cy = 158 + i * 76, sel = (cfg.radioChannelIndex === i);
        panel(buf, 167, cy, 268, 64, 14, sel ? theme.surface3 : theme.surface2, sel ? theme.accent : theme.hairlineEdge, sel ? 1.5 : 1.0);
        txtL(buf, tf, n, 48, cy - 10, 13.5, theme.inkPrimary, true);
        txtL(buf, tf, f, 48, cy + 12, 11, sel ? theme.accent : theme.inkSecondary);
        pushHit(targets, FrontierOsCommand.SelectRadioChannel, i, 167, cy, 268, 64);
    });
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.ToggleRadioMicMute, 0, 167, 588, 268, 40,
        cfg.radioMicMuted ? "Microphone Muted" : "Microphone Live", !cfg.radioMicMuted, 12.5);

    panel(buf, 794, 372, 932, 548, 18, theme.surface1, theme.hairlineEdge, 1.0);
    txtC(buf, tf, chs[cfg.radioChannelIndex % 5][1], 794, 142, 22, theme.accent, true);
    const wcol = cfg.radioTransmitting ? theme.alertCrimson : theme.accent;
    GaugeComponents.appendOscilloscopeStrip(buf, 794, 212, 760, 68, 0.125, 1.8, 0.28, wcol, wcol);

    circle(buf, 794, 354, 152, withAlpha(wcol, 0.16), wcol, 2.5, cfg.radioTransmitting ? 14 : 4);
    circle(buf, 794, 354, 118, cfg.radioTransmitting ? theme.alertCrimson : theme.surface2);
    txtC(buf, tf, cfg.radioTransmitting ? "TX ON" : "HOLD PTT", 794, 354, 16, theme.inkPrimary, true);
    pushHit(targets, FrontierOsCommand.ToggleRadioTransmit, 0, 794, 354, 156, 156);

    ["Box this lap","Clear track","Watch Turn 1","Fuel save","Push now","Copy that"].forEach((c, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SendRadioCallout, i,
            532 + (i % 3) * 262, 524 + Math.floor(i / 3) * 48, 240, 36, c, cfg.lastCalloutIndex === i, 12));
}

function encodeConnectApp(buf, targets, tf, theme, cfg)
{
    encodeAppBar(buf, targets, tf, theme, "Connect", "Connected");
    ["Lobby Browser", "Friends (4)", "Leaderboard"].forEach((t, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectConnectTab, i, 130 + i * 184, 108, 172, 28, t, cfg.connectTabIndex === i, 11.5));
    panel(buf, 948, 108, 616, 30, 15, theme.surface2, theme.hairlineEdge, 1.0);
    circle(buf, 660, 108, 8, theme.okGreen);
    txtL(buf, tf, "frontier://connect/session-eu-west", 676, 108, 11.5, theme.inkSecondary);

    [["Epic Online","18 ms · Matchmaking"],["Photon Cloud","22 ms · Telemetry"],
     ["Amazon GameLift","29 ms · Dedicated"],["Custom Server","LAN Direct"]].forEach(([n, s], i) => {
        const cx = 24 + i * 310 + 147, cy = 194, sel = (cfg.connectRelayIndex === i);
        panel(buf, cx, cy, 294, 96, 16, theme.surface1, sel ? theme.accent : theme.hairlineEdge, sel ? 2.0 : 1.0);
        txtL(buf, tf, n, cx - 131, cy - 14, 15, theme.inkPrimary, true);
        txtL(buf, tf, s, cx - 131, cy + 14, 11.5, sel ? theme.okGreen : theme.inkSecondary);
        pushHit(targets, FrontierOsCommand.SelectConnectRelay, i, cx, cy, 294, 96);
    });

    panel(buf, 640, 456, 1232, 384, 18, theme.surface1, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "Active Sessions", 48, 292, 15, theme.inkPrimary, true);
    [["Canyon Circuit GT3","Time Attack","6 / 12 Drivers"],
     ["Lane Rush Duels","Arcade Head-to-Head","4 / 8 Drivers"],
     ["Summit Ring Qualifying","Open Paddock","9 / 16 Drivers"]].forEach(([t, m, p], i) => {
        const cy = 376 + i * 90, sel = (cfg.connectRoomIndex === i);
        panel(buf, 640, cy, 1180, 74, 14, sel ? theme.surface3 : theme.surface2, sel ? theme.accent : theme.hairlineEdge, 1.0);
        txtL(buf, tf, t, 74, cy - 12, 15, theme.inkPrimary, true);
        txtL(buf, tf, m, 74, cy + 14, 11.5, theme.inkSecondary);
        txtR(buf, tf, p, 1020, cy, 13, theme.inkPrimary);
        panel(buf, 1152, cy, 108, 34, 17, sel ? theme.accent : theme.ctaSurface);
        txtC(buf, tf, sel ? "Joined" : "Join Room", 1152, cy, 11.5, theme.ctaInk, true);
        pushHit(targets, FrontierOsCommand.SelectConnectRoom, i, 640, cy, 1180, 74);
    });
}

function encodeWalletApp(buf, targets, tf, theme, cfg)
{
    encodeAppBar(buf, targets, tf, theme, "Wallet", "Xsolla Pay");
    ["Wallet", "Cards", "History"].forEach((t, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.SelectWalletTab, i, 102 + i * 124, 108, 112, 28, t, cfg.walletTabIndex === i, 11.5));

    panel(buf, 368, 300, 692, 316, 20, theme.surface1, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "Available Funds", 50, 178, 12.5, theme.inkSecondary, true);
    txtL(buf, tf, `$${cfg.usdBalance.toFixed(2)} USD`, 50, 232, 44, theme.inkPrimary, true);
    txtL(buf, tf, "Verified Xsolla instant settlement enabled", 50, 286, 12, theme.okGreen);
    ["+$5","+$10","+$25","+$50"].forEach((l, i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.AddWalletFunds, i, 114 + i * 144, 376, 128, 42, l, false, 14));

    const tiers = ["CARBON", "TITANIUM", "AURUM", "IRIDIUM"];
    const cols  = [[0.14,0.15,0.18,1],[0.42,0.46,0.54,1],[0.72,0.56,0.22,1],[0.26,0.34,0.62,1]];
    const ti    = cfg.walletTierIndex % 4;
    panel(buf, 994, 300, 520, 316, 20, theme.surface1, theme.hairlineEdge, 1.0);
    panel(buf, 994, 282, 404, 254, 18, cols[ti], withAlpha(theme.inkPrimary, 0.24), 1.5);
    sprite(buf, VisualSubrectId.CarbonWeavePattern, 994, 282, 400, 250, 16, false, withAlpha(cols[ti], 0.48));
    panel(buf, 842, 246, 48, 34, 6, [0.85, 0.68, 0.32, 1.0]);
    txtL(buf, tf, "FRONTIER OS", 818, 188, 12, theme.inkPrimary, true);
    txtR(buf, tf, tiers[ti], 1168, 188, 12.5, theme.accent, true);
    txtL(buf, tf, "4892  \u00b7\u00b7\u00b7\u00b7  \u00b7\u00b7\u00b7\u00b7  3720", 818, 322, 16, theme.inkPrimary, true);
    txtL(buf, tf, "DRIVER PASS", 818, 366, 12, theme.inkSecondary, true);
    pushHit(targets, FrontierOsCommand.SelectWalletTier, (ti + 1) % 4, 994, 282, 404, 254);

    panel(buf, 640, 560, 1232, 174, 18, theme.surface1, theme.hairlineEdge, 1.0);
    txtL(buf, tf, "Recent Wallet Activity", 48, 498, 14, theme.inkPrimary, true);
    txtL(buf, tf, "Top up via Xsolla Instant   ·   +$25.00 USD", 48, 542, 12.5, theme.okGreen);
    txtL(buf, tf, "Paint Workshop · Glacier Silver   ·   -150 PGM", 48, 578, 12.5, theme.inkSecondary);
    txtL(buf, tf, "Energy DC Fast Charge 150 kW   ·   -18.40 VLT", 48, 612, 12.5, theme.inkSecondary);
}

function encodeGalleryApp(buf, targets, tf, theme, cfg)
{
    encodeAppBar(buf, targets, tf, theme, "Gallery", "December 2026");
    panel(buf, 133, 372, 226, 548, 18, theme.surface1, theme.hairlineEdge, 1.0);
    [["All photos","8"],["Favourites","1"],["Garage","0"],["Wallpapers","8"],["Imported","0"]].forEach(([n, c], i) => {
        const cy = 148 + i * 52, sel = (cfg.galleryAlbumIndex === i);
        panel(buf, 133, cy, 204, 42, 12, sel ? theme.surface3 : theme.surface2, sel ? theme.accent : theme.hairlineEdge, sel ? 1.5 : 1.0);
        txtL(buf, tf, n, 46, cy, 12, theme.inkPrimary, sel);
        txtR(buf, tf, c, 218, cy, 11.5, theme.inkMuted);
        pushHit(targets, FrontierOsCommand.SelectGalleryAlbum, i, 133, cy, 204, 42);
    });

    const isFav = ((cfg.favouritePhotoMask >> cfg.selectedPhotoIndex) & 1) !== 0;
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.TogglePhotoFavourite, 0, 133, 486, 196, 34, isFav ? "Favourited" : "Add Favourite", isFav, 11.5);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.AssignHomeWallpaper, 0, 133, 534, 196, 34, "Set Home Wallpaper", cfg.homeWallpaperIndex === cfg.selectedPhotoIndex, 11.5);
    capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.AssignLockWallpaper, 0, 133, 582, 196, 34, "Set Lock Wallpaper", cfg.lockWallpaperIndex === cfg.selectedPhotoIndex, 11.5);

    for (let i = 0; i < 8; i++)
    {
        const cx = 262 + (i % 4) * 252 + 118, cy = 178 + Math.floor(i / 4) * 164, sel = (cfg.selectedPhotoIndex === i);
        panel(buf, cx, cy, 242, 142, 14, sel ? theme.accent : theme.surface1, theme.hairlineEdge, 1.0);
        sprite(buf, VisualSubrectId.GalleryPhoto0 + i, cx, cy, 236, 136, 12, false);
        if ((cfg.favouritePhotoMask >> i) & 1)
        {
            panel(buf, cx + 86, cy - 46, 44, 20, 10, [0.05, 0.05, 0.07, 0.78]);
            txtC(buf, tf, "FAV", cx + 86, cy - 46, 9.5, theme.warnAmber, true);
        }
        pushHit(targets, FrontierOsCommand.SelectGalleryPhoto, i, cx, cy, 236, 136);
    }

    panel(buf, 760, 540, 996, 120, 16, theme.surface1, theme.hairlineEdge, 1.0);
    sprite(buf, VisualSubrectId.GalleryPhoto0 + (cfg.selectedPhotoIndex % 8), 356, 540, 160, 90, 10, false);
    txtL(buf, tf, `Selected Frame 0${cfg.selectedPhotoIndex + 1}  ·  3840 \u00d7 2160 HDR Still`, 456, 524, 14.5, theme.inkPrimary, true);
    txtL(buf, tf, "Tap Set Home Wallpaper on left to update live OS backdrop", 456, 554, 12, theme.inkSecondary);
}

function encodeSettingsApp(buf, targets, tf, theme, cfg)
{
    encodeAppBar(buf, targets, tf, theme, "Settings", "v3.7.2");
    panel(buf, 153, 372, 266, 548, 18, theme.surface1, theme.hairlineEdge, 1.0);
    const cats = ["Display","Theme","Wallpaper","Screensaver","Dock","Navigation","Sound","Network","Units","Language","Apps","About"];
    cats.forEach((c, i) => {
        const cy = 122 + i * 44, sel = (cfg.settingsCategoryIndex === i);
        panel(buf, 153, cy, 240, 36, 10, sel ? theme.accent : theme.surface2, theme.hairlineEdge, 1.0);
        txtL(buf, tf, c, 48, cy, 12.5, sel ? theme.ctaInk : theme.inkPrimary, sel);
        pushHit(targets, FrontierOsCommand.SelectSettingsCat, i, 153, cy, 240, 36);
    });

    panel(buf, 782, 372, 956, 548, 18, theme.surface1, theme.hairlineEdge, 1.0);
    txtL(buf, tf, cats[cfg.settingsCategoryIndex % 12], 338, 134, 20, theme.inkPrimary, true);
    txtL(buf, tf, "Interface Theme", 338, 180, 13, theme.inkSecondary, true);
    [["Midnight",[0.051,0.051,0.059,1],[0.95,0.95,0.96,1]],
     ["Graphite",[0.102,0.106,0.125,1],[0.95,0.95,0.96,1]],
     ["Daylight",[0.933,0.941,0.957,1],[0.08,0.09,0.10,1]]].forEach(([n, bg, ink], i) => {
        const cx = 338 + i * 296 + 140, cy = 248, sel = (cfg.osThemeIndex === i);
        panel(buf, cx, cy, 280, 96, 14, bg, sel ? theme.accent : theme.hairlineEdge, sel ? 2.5 : 1.0);
        txtC(buf, tf, n, cx, cy, 15, ink, true);
        pushHit(targets, FrontierOsCommand.SelectOsTheme, i, cx, cy, 280, 96);
    });

    txtL(buf, tf, "System Accent Color", 338, 336, 13, theme.inkSecondary, true);
    ["Blue","Emerald","Violet","Crimson","Amber","Cyan","Ice"].forEach((n, i) => {
        const cx = 384 + i * 124, cy = 386, sel = (cfg.accentColorIndex === i);
        circle(buf, cx, cy, 44, Accents[i], sel ? theme.inkPrimary : theme.hairlineEdge, sel ? 2.5 : 1.0);
        txtC(buf, tf, n, cx, cy + 36, 11, sel ? theme.inkPrimary : theme.inkSecondary, sel);
        pushHit(targets, FrontierOsCommand.SelectOsAccent, i, cx, cy, 54, 68);
    });

    [["24-Hour Clock",cfg.twentyFourHourClock],["Night Light",cfg.nightLightEnabled],
     ["Metric Units",cfg.metricUnitsEnabled],["Screensaver",cfg.screensaverEnabled]].forEach(([lbl, val], i) =>
        capsule(buf, targets, tf, theme, cfg, FrontierOsCommand.ToggleSettingSwitch, i, 548 + (i % 2) * 450, 492 + Math.floor(i / 2) * 58, 420, 44, lbl, val, 12.5));

    txtL(buf, tf, "Frontier OS 3.7.2 Graphite v3.1  ·  Pure SDF Shader Surface", 338, 608, 12, theme.inkMuted);
}

function encodeMagazinesApp(buf, targets, tf, theme, cfg)
{
    encodeAppBar(buf, targets, tf, theme, "Magazines", "Issue 48");
    const issues = [
        ["APEX","Night Touge Setup Guide","Spring rates, differential preload & cold-tyre pressure targets.",[1.00,0.23,0.31,1],VisualSubrectId.GalleryPhoto0],
        ["Torque","Inside Twin-Turbo Cooling","Transient boost response above 5,000 rpm under sustained load.",[1.00,0.82,0.25,1],VisualSubrectId.GalleryPhoto2],
        ["GRID","Telemetry That Wins Races","Reading slip angle vs trail braking at corner entry.",[0.56,0.49,1.00,1],VisualSubrectId.GalleryPhoto4],
        ["Atlas Drives","Alpine Pass Dawn Run","High-altitude grand touring in Controlled Integrator.",[0.24,0.86,0.52,1],VisualSubrectId.GalleryPhoto6],
    ];
    issues.forEach(([n, h, c, acc, img], i) => {
        const cx = 24 + i * 310 + 143, cy = 204, sel = (cfg.selectedMagazineIndex === i);
        panel(buf, cx, cy, 286, 200, 16, theme.surface1, sel ? acc : theme.hairlineEdge, sel ? 2.5 : 1.0);
        sprite(buf, img, cx, cy, 280, 194, 14, false);
        panel(buf, cx, cy, 280, 194, 14, [0.04, 0.045, 0.06, 0.58]);
        txtL(buf, tf, n, cx - 125, cy - 46, 22, acc, true);
        txtL(buf, tf, h, cx - 125, cy + 44, 13, [0.96, 0.97, 0.98, 1], true);
        pushHit(targets, FrontierOsCommand.SelectMagazineIssue, i, cx, cy, 286, 200);
    });
    const act = issues[cfg.selectedMagazineIndex % 4];
    panel(buf, 640, 488, 1232, 326, 20, theme.surface1, theme.hairlineEdge, 1.0);
    sprite(buf, act[4], 250, 488, 384, 276, 14, false);
    txtL(buf, tf, act[0], 476, 386, 16, act[3], true);
    txtL(buf, tf, act[1], 476, 424, 26, theme.inkPrimary, true);
    txtL(buf, tf, act[2], 476, 470, 14, theme.inkSecondary);
    txtL(buf, tf, "Offline article cached in Frontier OS Library · Swipe page to continue", 476, 520, 12, theme.inkMuted);
}

export class FrontierOsHmiEncoder
{
    constructor()
    {
        this.touchTargets  = [];
        this.waveformRgba8 = new Uint8Array(64 * 4 * 4);
        this.waveformRgba8.fill(128);
    }

    encodeSurface(buf, tf, reading, cfg)
    {
        buf.configureSurface(UI_W, UI_H);
        buf.resetCycle();
        this.touchTargets.length = 0;

        const theme = resolveTheme(cfg);
        switch (cfg.activeScreen)
        {
            case FrontierOsScreenId.LockScreen:      encodeLockScreen(buf, this.touchTargets, tf, theme, reading, cfg); break;
            case FrontierOsScreenId.HomeScreen:      encodeHomeScreen(buf, this.touchTargets, tf, theme, reading, cfg); break;
            case FrontierOsScreenId.AppDrawer:       encodeAppDrawer(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.QuickShade:      encodeQuickShade(buf, this.touchTargets, tf, theme, reading, cfg); break;
            case FrontierOsScreenId.ConfiguratorApp: encodeConfiguratorApp(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.PaintApp:        encodePaintApp(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.LightingApp:     encodeLightingApp(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.TelemetryApp:    encodeTelemetryApp(buf, this.touchTargets, tf, theme, reading); break;
            case FrontierOsScreenId.EnergyApp:       encodeEnergyApp(buf, this.touchTargets, tf, theme, reading, cfg); break;
            case FrontierOsScreenId.CockpitApp:      encodeCockpitApp(buf, this.touchTargets, tf, theme, reading, cfg); break;
            case FrontierOsScreenId.ExchangeApp:     encodeExchangeApp(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.MarketplaceApp:  encodeMarketplaceApp(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.MessagesApp:     encodeMessagesApp(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.TeamRadioApp:    encodeTeamRadioApp(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.ConnectApp:      encodeConnectApp(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.WalletApp:       encodeWalletApp(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.GalleryApp:      encodeGalleryApp(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.SettingsApp:     encodeSettingsApp(buf, this.touchTargets, tf, theme, cfg); break;
            case FrontierOsScreenId.MagazinesApp:    encodeMagazinesApp(buf, this.touchTargets, tf, theme, cfg); break;
            default:                                 encodeHomeScreen(buf, this.touchTargets, tf, theme, reading, cfg); break;
        }

        encodeStatusStrip(buf, this.touchTargets, tf, theme, cfg);
        encodeBottomCapsuleBar(buf, this.touchTargets, tf, theme, cfg);
        if (cfg.toastRemainingSec > 0.01 && cfg.toastLabel)
        {
            panel(buf, 640, 616, 340, 34, 17, theme.surface3, theme.accent, 1.0);
            txtC(buf, tf, cfg.toastLabel, 640, 616, 11.5, theme.inkPrimary, true);
        }
        if (cfg.nightLightEnabled)
        {
            panel(buf, 640, 360, 1280, 720, 0, [1.0, 0.56, 0.14, 0.08]);
        }
    }

    advanceWaveformSamples(reading, cfg)
    {
        const phase = (cfg.elapsedSec || 0) * 12.0;
        const amp = cfg.radioTransmitting ? 0.85 : 0.12;
        for (let x = 0; x < 64; x++)
        {
            const u = x / 63;
            const env = Math.sin(u * Math.PI);
            const w0 = 0.5 + 0.45 * amp * env * Math.sin(u * 26.0 + phase) * Math.cos(u * 9.0 - phase * 0.4);
            const b = Math.max(0, Math.min(255, Math.round(w0 * 255)));
            const p = x * 4;
            this.waveformRgba8[p]     = b;
            this.waveformRgba8[p + 1] = b;
            this.waveformRgba8[p + 2] = b;
            this.waveformRgba8[p + 3] = 255;
        }
        return true;
    }

    resolveTouch(u, v)
    {
        const px = clamp01(u) * UI_W, py = clamp01(v) * UI_H;
        for (let i = this.touchTargets.length - 1; i >= 0; i--)
        {
            const t = this.touchTargets[i];
            if (px >= t.minX && px <= t.maxX && py >= t.minY && py <= t.maxY)
            {
                return {
                    command: t.command,
                    payloadIndex: t.payloadIndex,
                    localU: (px - t.minX) / Math.max(1, t.maxX - t.minX),
                    localV: (py - t.minY) / Math.max(1, t.maxY - t.minY),
                };
            }
        }
        return { command: FrontierOsCommand.None, payloadIndex: 0, localU: 0.5, localV: 0.5 };
    }

    static requiresShowroomViewport(cfg)
    {
        return (cfg.activeScreen === FrontierOsScreenId.LockScreen && cfg.lockWallpaperIndex >= 8) ||
               (cfg.activeScreen === FrontierOsScreenId.HomeScreen && cfg.homeWallpaperIndex >= 8) ||
               (cfg.activeScreen === FrontierOsScreenId.AppDrawer && cfg.homeWallpaperIndex >= 8) ||
               (cfg.activeScreen === FrontierOsScreenId.QuickShade && cfg.homeWallpaperIndex >= 8) ||
               cfg.activeScreen === FrontierOsScreenId.ConfiguratorApp ||
               cfg.activeScreen === FrontierOsScreenId.PaintApp ||
               cfg.activeScreen === FrontierOsScreenId.LightingApp;
    }

    static advanceTimeline(dt, cfg)
    {
        const step = Math.max(0, Math.min(0.1, dt));
        cfg.elapsedSec += step;
        if (cfg.toastRemainingSec > 0) cfg.toastRemainingSec = Math.max(0, cfg.toastRemainingSec - step);
        if (cfg.paintTurntableActive && cfg.activeScreen === FrontierOsScreenId.PaintApp) cfg.showroomYawRad += step * 0.42;
        if (cfg.chargingActive && cfg.batteryFraction01 < 1.0) cfg.batteryFraction01 = Math.min(1.0, cfg.batteryFraction01 + step * 0.015);
    }

    static applyScrollDelta(u, v, deltaYPx, cfg)
    {
        if (cfg.activeScreen === FrontierOsScreenId.MessagesApp && u > 0.25 && u < 0.77 && v > 0.14)
        {
            cfg.messagesScrollPx = Math.max(-40, Math.min(140, cfg.messagesScrollPx + deltaYPx * 0.45));
            return true;
        }
        return false;
    }

    static applyTouchResult(touch, cfg)
    {
        const toast = msg => { cfg.toastLabel = msg; cfg.toastRemainingSec = 2.4; };
        switch (touch.command)
        {
            case FrontierOsCommand.UnlockScreen: cfg.activeScreen = FrontierOsScreenId.HomeScreen; break;
            case FrontierOsCommand.LockDevice:   cfg.activeScreen = FrontierOsScreenId.LockScreen; break;
            case FrontierOsCommand.NavigateHome: cfg.previousScreen = cfg.activeScreen; cfg.activeScreen = FrontierOsScreenId.HomeScreen; break;
            case FrontierOsCommand.NavigateBack:
                cfg.activeScreen = (cfg.activeScreen === FrontierOsScreenId.MagazinesApp && cfg.previousScreen === FrontierOsScreenId.MarketplaceApp)
                    ? FrontierOsScreenId.MarketplaceApp : FrontierOsScreenId.AppDrawer;
                break;
            case FrontierOsCommand.ToggleDrawer:
                cfg.activeScreen = (cfg.activeScreen === FrontierOsScreenId.AppDrawer) ? FrontierOsScreenId.HomeScreen : FrontierOsScreenId.AppDrawer;
                break;
            case FrontierOsCommand.ToggleShade:
                cfg.activeScreen = (cfg.activeScreen === FrontierOsScreenId.QuickShade) ? FrontierOsScreenId.HomeScreen : FrontierOsScreenId.QuickShade;
                break;
            case FrontierOsCommand.ClearNotifications: cfg.notificationsCleared = true; break;
            case FrontierOsCommand.OpenApplication:
                if (touch.payloadIndex < 15) { cfg.previousScreen = cfg.activeScreen; cfg.activeScreen = FrontierOsScreenId.ConfiguratorApp + touch.payloadIndex; }
                break;
            case FrontierOsCommand.ToggleShadeTile:
                switch (touch.payloadIndex)
                {
                    case 0: cfg.wifiEnabled = !cfg.wifiEnabled; break;
                    case 1: cfg.bluetoothEnabled = !cfg.bluetoothEnabled; break;
                    case 2: cfg.cellularEnabled = !cfg.cellularEnabled; break;
                    case 3: cfg.locationEnabled = !cfg.locationEnabled; break;
                    case 4: cfg.headlampsEnabled = !cfg.headlampsEnabled; break;
                    case 5: cfg.underglowEnabled = !cfg.underglowEnabled; break;
                    case 6: cfg.silentEnabled = !cfg.silentEnabled; break;
                    case 7: cfg.ecoDimEnabled = !cfg.ecoDimEnabled; break;
                    case 8: cfg.nightLightEnabled = !cfg.nightLightEnabled; break;
                    case 9: cfg.autoSaveEnabled = !cfg.autoSaveEnabled; break;
                    case 10: cfg.activeScreen = FrontierOsScreenId.LockScreen; break;
                    case 11: cfg.screensaverEnabled = !cfg.screensaverEnabled; break;
                }
                break;
            case FrontierOsCommand.SetShadeBrightness: cfg.brightness01 = Math.max(0.15, clamp01(touch.localU)); break;
            case FrontierOsCommand.SetShadeVolume:     cfg.volume01 = clamp01(touch.localU); break;
            case FrontierOsCommand.SelectTuneSection:  cfg.tuneSectionIndex = touch.payloadIndex % 8; break;
            case FrontierOsCommand.SelectTuneProfile:  cfg.tuneProfileIndex = touch.payloadIndex % 4; break;
            case FrontierOsCommand.ToggleTuneXray:     cfg.tuneXrayActive = !cfg.tuneXrayActive; break;
            case FrontierOsCommand.SelectTuneCamera:   cfg.tuneCameraIndex = touch.payloadIndex % 5; break;
            case FrontierOsCommand.AdjustRideHeight:   cfg.rideHeightMillimeters = (cfg.rideHeightMillimeters > 10) ? -25 : (cfg.rideHeightMillimeters + 15); break;
            case FrontierOsCommand.SelectPaintFilter:  cfg.paintFilterIndex = touch.payloadIndex % 4; break;
            case FrontierOsCommand.SelectPaintSkin:
                cfg.paintSkinIndex = touch.payloadIndex % PaintLiveries.length;
                cfg.paintBodyRgb = [...PaintLiveries[cfg.paintSkinIndex].body];
                break;
            case FrontierOsCommand.SelectPaintZone:    cfg.paintZoneIndex = touch.payloadIndex % 8; break;
            case FrontierOsCommand.SelectPaintSwatch:
                cfg.paintSwatchIndex = touch.payloadIndex % PaintSwatches.length;
                cfg.paintBodyRgb = [...PaintSwatches[cfg.paintSwatchIndex]];
                break;
            case FrontierOsCommand.SelectPaintFinish:  cfg.paintFinishIndex = touch.payloadIndex % 7; break;
            case FrontierOsCommand.SelectPaintLivery:  cfg.paintLiveryIndex = touch.payloadIndex % 6; break;
            case FrontierOsCommand.SelectPaintCamera:  cfg.paintCameraIndex = touch.payloadIndex % 5; break;
            case FrontierOsCommand.TogglePaintNightRoom: cfg.paintNightRoom = !cfg.paintNightRoom; break;
            case FrontierOsCommand.TogglePaintTurntable: cfg.paintTurntableActive = !cfg.paintTurntableActive; break;
            case FrontierOsCommand.ApplyPaintSelection:
                if (cfg.pgmBalance >= 150) cfg.pgmBalance -= 150;
                toast("Paint applied to Controlled Integrator");
                break;
            case FrontierOsCommand.ToggleLightingRoom: cfg.lightingInteriorRoom = !cfg.lightingInteriorRoom; break;
            case FrontierOsCommand.SelectLightingScene: cfg.lightingSceneIndex = touch.payloadIndex % 5; break;
            case FrontierOsCommand.SelectLightingZone:  cfg.lightingZoneIndex = touch.payloadIndex % 9; break;
            case FrontierOsCommand.ToggleLightingPower: cfg.lightingZoneMask ^= (1 << (cfg.lightingZoneIndex % 9)); break;
            case FrontierOsCommand.SetLightingKelvin:   cfg.lightingKelvin = 2800 + clamp01(touch.localU) * 4200; break;
            case FrontierOsCommand.SelectLightingEffect: cfg.lightingEffectIndex = touch.payloadIndex % 4; break;
            case FrontierOsCommand.SelectPowertrain:    cfg.powertrainOrdinal = touch.payloadIndex % 4; break;
            case FrontierOsCommand.SelectEnergyTab:     cfg.energyTabIndex = touch.payloadIndex % 3; break;
            case FrontierOsCommand.SelectChargerUnit:   cfg.selectedChargerIndex = touch.payloadIndex % 4; break;
            case FrontierOsCommand.ToggleChargingActive:
                cfg.chargingActive = !cfg.chargingActive;
                toast(cfg.chargingActive ? "DC Charging Active" : "Charging Paused");
                break;
            case FrontierOsCommand.ToggleChargePortLock: cfg.chargePortLocked = !cfg.chargePortLocked; break;
            case FrontierOsCommand.SelectEnergyPodSlot: cfg.selectedPodSlot = touch.payloadIndex % 7; break;
            case FrontierOsCommand.AssignLeftPodMode:   cfg.leftPodMode = cfg.selectedPodSlot; toast("Assigned Left Cluster Energy Pod"); break;
            case FrontierOsCommand.AssignRightPodMode:  cfg.rightPodMode = cfg.selectedPodSlot; toast("Assigned Right Cluster Energy Pod"); break;
            case FrontierOsCommand.SelectClusterDesign:
                cfg.clusterDesignIndex = touch.payloadIndex % 5;
                if (cfg.bootSequenceEnabled) cfg.bootReplaySerial++;
                toast("Updated Instrument Cluster Layout");
                break;
            case FrontierOsCommand.SelectCockpitTab:     cfg.cockpitRightTab = touch.payloadIndex % 2; break;
            case FrontierOsCommand.SelectCockpitPreview: cfg.cockpitPreviewMode = touch.payloadIndex % 3; break;
            case FrontierOsCommand.ToggleBootSequence:   cfg.bootSequenceEnabled = !cfg.bootSequenceEnabled; break;
            case FrontierOsCommand.ToggleFollowDriveMode:cfg.followDriveMode = !cfg.followDriveMode; break;
            case FrontierOsCommand.ToggleEnergyPods:     cfg.energyPodsVisible = !cfg.energyPodsVisible; break;
            case FrontierOsCommand.SetClusterBrightness: cfg.clusterBrightness01 = Math.max(0.20, clamp01(touch.localU)); break;
            case FrontierOsCommand.SelectExchangeTab:    cfg.exchangeTabIndex = touch.payloadIndex % 4; break;
            case FrontierOsCommand.SelectFromCoin:       cfg.fromCoinIndex = (cfg.fromCoinIndex + 1) % 6; break;
            case FrontierOsCommand.SelectToCoin:         cfg.toCoinIndex = (cfg.toCoinIndex + 1) % 6; break;
            case FrontierOsCommand.SwapCoinDirection:    [cfg.fromCoinIndex, cfg.toCoinIndex] = [cfg.toCoinIndex, cfg.fromCoinIndex]; break;
            case FrontierOsCommand.SelectExchangePercent:
                cfg.exchangePercentIndex = touch.payloadIndex % 4;
                cfg.exchangeAmountText = ["250", "500", "750", "1000"][cfg.exchangePercentIndex];
                break;
            case FrontierOsCommand.PressExchangeKeypad:
                if (touch.payloadIndex === 11)
                    cfg.exchangeAmountText = cfg.exchangeAmountText.length > 1 ? cfg.exchangeAmountText.slice(0, -1) : "0";
                else if (touch.payloadIndex !== 9 && cfg.exchangeAmountText.length < 8)
                {
                    const d = (touch.payloadIndex === 10) ? "0" : String(1 + touch.payloadIndex);
                    cfg.exchangeAmountText = (cfg.exchangeAmountText === "0") ? d : (cfg.exchangeAmountText + d);
                }
                break;
            case FrontierOsCommand.ExecuteExchangeSwap:   toast("Swap settled on Frontier Exchange"); break;
            case FrontierOsCommand.SelectMarketTab:       cfg.marketTabIndex = touch.payloadIndex % 8; break;
            case FrontierOsCommand.PurchaseNeonDrift:
                if (!cfg.neonDriftOwned && cfg.epcBalance >= 1200) { cfg.epcBalance -= 1200; cfg.neonDriftOwned = true; toast("Unlocked Neon Drift"); }
                break;
            case FrontierOsCommand.SelectMessagesSegment: cfg.messagesSegmentIndex = touch.payloadIndex % 2; break;
            case FrontierOsCommand.SelectMessagesThread:  cfg.selectedThreadIndex = touch.payloadIndex % 7; cfg.sentReplyCount = 0; break;
            case FrontierOsCommand.SelectChatColor:       cfg.chatAccentIndex = touch.payloadIndex % 8; break;
            case FrontierOsCommand.SendQuickChatReply:    cfg.sentReplyCount++; break;
            case FrontierOsCommand.SelectRadioChannel:    cfg.radioChannelIndex = touch.payloadIndex % 5; break;
            case FrontierOsCommand.ToggleRadioMicMute:    cfg.radioMicMuted = !cfg.radioMicMuted; break;
            case FrontierOsCommand.ToggleRadioTransmit:   cfg.radioTransmitting = !cfg.radioTransmitting; break;
            case FrontierOsCommand.SendRadioCallout:      cfg.lastCalloutIndex = touch.payloadIndex % 6; toast("Radio callout transmitted"); break;
            case FrontierOsCommand.SelectConnectTab:      cfg.connectTabIndex = touch.payloadIndex % 3; break;
            case FrontierOsCommand.SelectConnectRelay:    cfg.connectRelayIndex = touch.payloadIndex % 4; break;
            case FrontierOsCommand.SelectConnectRoom:     cfg.connectRoomIndex = touch.payloadIndex % 3; toast("Connected to multiplayer room"); break;
            case FrontierOsCommand.SelectWalletTab:       cfg.walletTabIndex = touch.payloadIndex % 3; break;
            case FrontierOsCommand.AddWalletFunds:
                cfg.usdBalance += [5, 10, 25, 50][touch.payloadIndex % 4];
                toast("Added USD funds via Xsolla");
                break;
            case FrontierOsCommand.SelectWalletTier:      cfg.walletTierIndex = touch.payloadIndex % 4; break;
            case FrontierOsCommand.SelectGalleryAlbum:    cfg.galleryAlbumIndex = touch.payloadIndex % 5; break;
            case FrontierOsCommand.SelectGalleryPhoto:    cfg.selectedPhotoIndex = touch.payloadIndex % 8; break;
            case FrontierOsCommand.TogglePhotoFavourite:  cfg.favouritePhotoMask ^= (1 << cfg.selectedPhotoIndex); break;
            case FrontierOsCommand.AssignHomeWallpaper:   cfg.homeWallpaperIndex = cfg.selectedPhotoIndex; toast("Home wallpaper updated"); break;
            case FrontierOsCommand.AssignLockWallpaper:   cfg.lockWallpaperIndex = cfg.selectedPhotoIndex; toast("Lock wallpaper updated"); break;
            case FrontierOsCommand.SelectSettingsCat:     cfg.settingsCategoryIndex = touch.payloadIndex % 12; break;
            case FrontierOsCommand.SelectOsTheme:         cfg.osThemeIndex = touch.payloadIndex % 3; break;
            case FrontierOsCommand.SelectOsAccent:        cfg.accentColorIndex = touch.payloadIndex % 7; break;
            case FrontierOsCommand.ToggleSettingSwitch:
                if (touch.payloadIndex === 0) cfg.twentyFourHourClock = !cfg.twentyFourHourClock;
                else if (touch.payloadIndex === 1) cfg.nightLightEnabled = !cfg.nightLightEnabled;
                else if (touch.payloadIndex === 2) cfg.metricUnitsEnabled = !cfg.metricUnitsEnabled;
                else if (touch.payloadIndex === 3) cfg.screensaverEnabled = !cfg.screensaverEnabled;
                break;
            case FrontierOsCommand.ToggleScreensaver:     cfg.screensaverEnabled = !cfg.screensaverEnabled; break;
            case FrontierOsCommand.CycleScreensaverScene: cfg.screensaverSceneIndex = (cfg.screensaverSceneIndex + 1) % 8; break;
            case FrontierOsCommand.SelectMagazineIssue:
                cfg.selectedMagazineIndex = touch.payloadIndex % 4;
                if (cfg.activeScreen === FrontierOsScreenId.MarketplaceApp)
                {
                    cfg.previousScreen = FrontierOsScreenId.MarketplaceApp;
                    cfg.activeScreen = FrontierOsScreenId.MagazinesApp;
                }
                break;
        }
    }

    static synchronizeFromVehicleConfig(vehicleCfg, osCfg)
    {
        osCfg.clusterDesignIndex    = Math.min(4, vehicleCfg.clusterTheme ?? 0);
        osCfg.clusterBrightness01   = Math.max(0.2, Math.min(1.0, vehicleCfg.clusterBrightness01 ?? 0.92));
        osCfg.bootSequenceEnabled   = vehicleCfg.bootAnimationEnabled ?? true;
        osCfg.followDriveMode       = vehicleCfg.followShiftProfile ?? true;
        osCfg.powertrainOrdinal     = Math.min(3, vehicleCfg.powertrainOrdinal ?? 2);
        osCfg.batteryFraction01     = clamp01(vehicleCfg.batteryFraction01 ?? 0.82);
        osCfg.energyPodsVisible     = vehicleCfg.energyPodsVisible ?? true;
        osCfg.leftPodMode           = Math.min(6, (vehicleCfg.activeEnergyPodModes || [0, 1])[0]);
        osCfg.rightPodMode          = Math.min(6, (vehicleCfg.activeEnergyPodModes || [0, 1])[1]);
        osCfg.chargePortLocked      = vehicleCfg.chargePortLocked ?? true;
        osCfg.screensaverSceneIndex = Math.min(7, vehicleCfg.screensaverSceneIndex ?? 0);
        osCfg.screensaverEnabled    = vehicleCfg.screensaverActive ?? false;
        osCfg.showroomYawRad        = vehicleCfg.vehicleStudioYawRad ?? 0.78;
        osCfg.showroomPitchRad      = vehicleCfg.vehicleStudioPitchRad ?? 0.24;
        osCfg.rideHeightMillimeters = vehicleCfg.rideHeightMillimeters ?? 0.0;
    }

    static synchronizeToVehicleConfig(osCfg, vehicleCfg)
    {
        vehicleCfg.clusterTheme          = osCfg.clusterDesignIndex % 5;
        vehicleCfg.driveProfile          = [0, 2, 3, 2][osCfg.tuneProfileIndex % 4];
        vehicleCfg.rideHeightMillimeters = osCfg.rideHeightMillimeters;
        vehicleCfg.headlampMode          = osCfg.headlampsEnabled ? 2 : 0;
        vehicleCfg.powertrainOrdinal     = osCfg.powertrainOrdinal;
        vehicleCfg.batteryFraction01     = osCfg.batteryFraction01;
        vehicleCfg.energyPodsVisible     = osCfg.energyPodsVisible;
        vehicleCfg.activeEnergyPodModes  = [osCfg.leftPodMode, osCfg.rightPodMode];
        vehicleCfg.chargePortLocked      = osCfg.chargePortLocked;
        vehicleCfg.clusterBrightness01   = osCfg.clusterBrightness01;
        vehicleCfg.bootAnimationEnabled  = osCfg.bootSequenceEnabled;
        vehicleCfg.followShiftProfile    = osCfg.followDriveMode;
        vehicleCfg.ambientLightingEnabled= ((osCfg.lightingZoneMask & (1 << 6)) !== 0);
        vehicleCfg.cabinAmbientColorIndex= osCfg.accentColorIndex % 7;
        vehicleCfg.screensaverSceneIndex = osCfg.screensaverSceneIndex;
        vehicleCfg.screensaverActive     = osCfg.screensaverEnabled;
        vehicleCfg.vehicleStudioYawRad   = osCfg.showroomYawRad;
        vehicleCfg.vehicleStudioPitchRad = osCfg.showroomPitchRad;
        vehicleCfg.frontierOsPaintRgb    = osCfg.paintBodyRgb;
    }
}
