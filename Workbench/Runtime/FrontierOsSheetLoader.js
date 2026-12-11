/*============================================================================================================================================
                                                FRONTIEROSSHEETLOADER.JS
============================================================================================================================================*/
// 🧩 Zero-dependency QOI decoder & shared 1280x768 WebGL2 GPU visual sheet (icons, cluster thumbnails, gallery stills, FBO car blit)

export const VisualSubrectId = Object.freeze({
    DynamicViewportSlot:   0,
    IconConfigurator:      1,
    IconPaint:             2,
    IconLighting:          3,
    IconTelemetry:         4,
    IconRadio:             5,
    IconGallery:           6,
    IconMarketplace:       7,
    IconSettings:          8,
    IconCockpit:           9,
    IconMessages:          10,
    IconExchange:          11,
    IconEnergy:            12,
    IconConnect:           13,
    IconWallet:            14,
    IconMagazines:         15,
    TelemetrySideVehicle:  16,
    TelemetryRearVehicle:  17,
    TelemetryTopChassis:   18,
    EnergyIconGas:         19,
    EnergyIconDiesel:      20,
    EnergyIconDualFuel:    21,
    EnergyIconElectric:    22,
    CarbonWeavePattern:    23,
    WallpaperVehicleStill: 24,
    ClusterPreview0:       25,
    ClusterPreview1:       26,
    ClusterPreview2:       27,
    ClusterPreview3:       28,
    ClusterPreview4:       29,
    GalleryPhoto0:         30,
    GalleryPhoto1:         31,
    GalleryPhoto2:         32,
    GalleryPhoto3:         33,
    GalleryPhoto4:         34,
    GalleryPhoto5:         35,
    GalleryPhoto6:         36,
    GalleryPhoto7:         37,
    MarketGameNeonDrift:   38,
    MarketGameLaneRush:    39,
    MarketGameBreaker:     40,
    MarketGameTiles2048:   41,
    CoinTokenCr:           42,
    CoinTokenEpc:          43,
    CoinTokenPgm:          44,
    CoinTokenPxc:          45,
    CoinTokenGrd:          46,
    CoinTokenVlt:          47,
});

const SheetWidthPx  = 1280;
const SheetHeightPx = 768;

function pxSubrect(x0, y0, w, h)
{
    return [
        x0 / SheetWidthPx,
        y0 / SheetHeightPx,
        (x0 + w) / SheetWidthPx,
        (y0 + h) / SheetHeightPx,
    ];
}

const SUBRECT_UVS = [
    pxSubrect(0,    0,   640, 432), // DynamicViewportSlot
    pxSubrect(642,  2,   96,  96),  // IconConfigurator
    pxSubrect(742,  2,   96,  96),  // IconPaint
    pxSubrect(842,  2,   96,  96),  // IconLighting
    pxSubrect(942,  2,   96,  96),  // IconTelemetry
    pxSubrect(1042, 2,   96,  96),  // IconRadio
    pxSubrect(1142, 2,   96,  96),  // IconGallery
    pxSubrect(642,  102, 96,  96),  // IconMarketplace
    pxSubrect(742,  102, 96,  96),  // IconSettings
    pxSubrect(842,  102, 96,  96),  // IconCockpit
    pxSubrect(942,  102, 96,  96),  // IconMessages
    pxSubrect(1042, 102, 96,  96),  // IconExchange
    pxSubrect(1142, 102, 96,  96),  // IconEnergy
    pxSubrect(642,  202, 96,  96),  // IconConnect
    pxSubrect(742,  202, 96,  96),  // IconWallet
    pxSubrect(842,  202, 96,  96),  // IconMagazines
    pxSubrect(942,  212, 192, 76),  // TelemetrySideVehicle
    pxSubrect(1138, 212, 138, 76),  // TelemetryRearVehicle
    pxSubrect(932,  666, 46,  98),  // TelemetryTopChassis
    pxSubrect(644,  308, 96,  120), // EnergyIconGas
    pxSubrect(744,  308, 96,  120), // EnergyIconDiesel
    pxSubrect(844,  308, 96,  120), // EnergyIconDualFuel
    pxSubrect(944,  308, 96,  120), // EnergyIconElectric
    pxSubrect(1048, 312, 96,  96),  // CarbonWeavePattern
    pxSubrect(1148, 312, 128, 72),  // WallpaperVehicleStill
    pxSubrect(4,    436, 192, 72),  // ClusterPreview0
    pxSubrect(200,  436, 192, 72),  // ClusterPreview1
    pxSubrect(396,  436, 192, 72),  // ClusterPreview2
    pxSubrect(592,  436, 192, 72),  // ClusterPreview3
    pxSubrect(788,  436, 192, 72),  // ClusterPreview4
    pxSubrect(2,    514, 156, 88),  // GalleryPhoto0
    pxSubrect(162,  514, 156, 88),  // GalleryPhoto1
    pxSubrect(322,  514, 156, 88),  // GalleryPhoto2
    pxSubrect(482,  514, 156, 88),  // GalleryPhoto3
    pxSubrect(642,  514, 156, 88),  // GalleryPhoto4
    pxSubrect(802,  514, 156, 88),  // GalleryPhoto5
    pxSubrect(962,  514, 156, 88),  // GalleryPhoto6
    pxSubrect(1122, 514, 156, 88),  // GalleryPhoto7
    pxSubrect(4,    608, 320, 156), // MarketGameNeonDrift
    pxSubrect(330,  608, 192, 108), // MarketGameLaneRush
    pxSubrect(528,  608, 192, 108), // MarketGameBreaker
    pxSubrect(726,  608, 192, 108), // MarketGameTiles2048
    pxSubrect(930,  612, 48,  48),  // CoinTokenCr
    pxSubrect(982,  612, 48,  48),  // CoinTokenEpc
    pxSubrect(1034, 612, 48,  48),  // CoinTokenPgm
    pxSubrect(1086, 612, 48,  48),  // CoinTokenPxc
    pxSubrect(1138, 612, 48,  48),  // CoinTokenGrd
    pxSubrect(1190, 612, 48,  48),  // CoinTokenVlt
];

export function queryVisualSubrect(id)
{
    return SUBRECT_UVS[id] || [0, 0, 1, 1];
}

export function decodeQoiToBottomUpRgba8(arrayBuffer)
{
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.length < 22 ||
        bytes[0] !== 0x71 || bytes[1] !== 0x6F || bytes[2] !== 0x69 || bytes[3] !== 0x66)
    {
        throw new Error("Invalid QOI header magic");
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const w = view.getUint32(4, false);
    const h = view.getUint32(8, false);
    const totalPixels = w * h;
    const topDown = new Uint8Array(totalPixels * 4);
    const index = new Uint8Array(256);

    let r = 0, g = 0, b = 0, a = 255;
    let pos = 14;
    const end = bytes.length >= 8 ? (bytes.length - 8) : bytes.length;
    let run = 0;

    for (let px = 0; px < totalPixels; px++)
    {
        if (run > 0)
        {
            run--;
        }
        else if (pos < end)
        {
            const b1 = bytes[pos++];
            if (b1 === 0xFE)
            {
                r = bytes[pos++]; g = bytes[pos++]; b = bytes[pos++];
            }
            else if (b1 === 0xFF)
            {
                r = bytes[pos++]; g = bytes[pos++]; b = bytes[pos++]; a = bytes[pos++];
            }
            else if ((b1 & 0xC0) === 0x00)
            {
                const slot = b1 * 4;
                r = index[slot]; g = index[slot + 1]; b = index[slot + 2]; a = index[slot + 3];
            }
            else if ((b1 & 0xC0) === 0x40)
            {
                r = (r + (((b1 >> 4) & 3) - 2)) & 0xFF;
                g = (g + (((b1 >> 2) & 3) - 2)) & 0xFF;
                b = (b + ((b1 & 3) - 2)) & 0xFF;
            }
            else if ((b1 & 0xC0) === 0x80)
            {
                const b2 = bytes[pos++];
                const dg = (b1 & 0x3F) - 32;
                r = (r + dg + (((b2 >> 4) & 0xF) - 8)) & 0xFF;
                g = (g + dg) & 0xFF;
                b = (b + dg + ((b2 & 0xF) - 8)) & 0xFF;
            }
            else if ((b1 & 0xC0) === 0xC0)
            {
                run = b1 & 0x3F;
            }

            const hash = ((r * 3 + g * 5 + b * 7 + a * 11) & 63) * 4;
            index[hash]     = r;
            index[hash + 1] = g;
            index[hash + 2] = b;
            index[hash + 3] = a;
        }

        const out = px * 4;
        topDown[out]     = r;
        topDown[out + 1] = g;
        topDown[out + 2] = b;
        topDown[out + 3] = a;
    }

    // Flip top-down QOI rows to bottom-up GPU texture orientation
    const bottomUp = new Uint8Array(totalPixels * 4);
    const rowBytes = w * 4;
    for (let y = 0; y < h; y++)
    {
        const srcOff = (h - 1 - y) * rowBytes;
        const dstOff = y * rowBytes;
        bottomUp.set(topDown.subarray(srcOff, srcOff + rowBytes), dstOff);
    }
    return { width: w, height: h, bottomUpRgba8: bottomUp };
}

export class FrontierOsGpuSheet
{
    constructor(gl)
    {
        this.gl       = gl;
        this.width    = SheetWidthPx;
        this.height   = SheetHeightPx;
        this.loaded   = false;
        this.loading  = false;

        this.texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SheetWidthPx, SheetHeightPx, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

        this.fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    async ensureLoaded(url = "./Workbench/Images/FrontierOsVisualSheet.qoi")
    {
        if (this.loaded || this.loading) return this.loaded;
        this.loading = true;
        try
        {
            const resp = await fetch(url);
            if (!resp.ok) throw new Error(`HTTP ${resp.status} loading ${url}`);
            const ab = await resp.arrayBuffer();
            const decoded = decodeQoiToBottomUpRgba8(ab);
            const gl = this.gl;
            gl.bindTexture(gl.TEXTURE_2D, this.texture);
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, decoded.width, decoded.height, gl.RGBA, gl.UNSIGNED_BYTE, decoded.bottomUpRgba8);
            this.loaded = true;
        }
        finally
        {
            this.loading = false;
        }
        return this.loaded;
    }

    blitDynamicViewportFromFbo(srcFbo, srcW, srcH)
    {
        if (!srcFbo) return;
        const gl = this.gl;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, srcFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fbo);
        // Bottom-up destination rows 336..768 map cleanly to top-down [0..640, 0..432] DynamicViewportSlot
        gl.blitFramebuffer(0, 0, srcW, srcH, 0, 336, 640, 768, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    }
}
