/*============================================================================================================================================
                                                CARMARKETCATALOG.JS
============================================================================================================================================*/
// 🧩 Car-theme SVG squircle icon factory + Frontier OS system apps & Frontier Market catalog

const SvgOpen = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`;
let iconUidCounter = 0;
function uniquifySvg(art) { const id = `ig${++iconUidCounter}`; return art.replaceAll("lensGrad", `lensGrad_${id}`); }

function topViewTruckSvg(accent = "#ff7a1a", body = "#e8edf4") {
    return `
        <rect x="20" y="8" width="24" height="48" rx="6" fill="${body}"/>
        <rect x="22.5" y="21" width="19" height="9" rx="2.5" fill="#1a2230"/>
        <rect x="22.5" y="38" width="19" height="14" rx="2" fill="#2a3342"/>
        <path d="M23 12h18l-1.5 6h-15z" fill="#263145"/>
        <rect x="16" y="13" width="4" height="11" rx="2" fill="#11151c"/>
        <rect x="44" y="13" width="4" height="11" rx="2" fill="#11151c"/>
        <rect x="16" y="41" width="4" height="11" rx="2" fill="#11151c"/>
        <rect x="44" y="41" width="4" height="11" rx="2" fill="#11151c"/>
        <rect x="22" y="8.5" width="6" height="2" rx="1" fill="${accent}"/>
        <rect x="36" y="8.5" width="6" height="2" rx="1" fill="${accent}"/>
        <rect x="22" y="53.5" width="6" height="2" rx="1" fill="#ff2d55"/>
        <rect x="36" y="53.5" width="6" height="2" rx="1" fill="#ff2d55"/>`;
}

const IconArt = {
    navigation: `
        <circle cx="32" cy="32" r="23" fill="rgba(255,255,255,0.1)" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
        <path d="M46 17 27.5 35.5 18 46l8.5-18.5z" fill="#ffffff"/>
        <path d="M46 17 27.5 35.5 18 46l14-14z" fill="#ff3b30"/>
        <circle cx="32" cy="32" r="2.6" fill="#0b1220"/>`,
    media: `
        <circle cx="32" cy="32" r="24" fill="#111114" stroke="rgba(255,255,255,0.18)" stroke-width="1.2"/>
        <circle cx="32" cy="32" r="20" fill="none" stroke="#26262c" stroke-width="1"/>
        <circle cx="32" cy="32" r="16.5" fill="none" stroke="#2b2b31" stroke-width="0.8"/>
        <circle cx="32" cy="32" r="9" fill="#e63946"/>
        <circle cx="32" cy="32" r="2.4" fill="#f8fafc"/>
        <path d="M18 22a17 17 0 0 1 9-6" stroke="rgba(255,255,255,0.35)" stroke-width="2" fill="none" stroke-linecap="round"/>`,
    radio: `
        <rect x="10" y="15" width="44" height="34" rx="6" fill="#c92a35"/>
        <g fill="#7f1620">
            ${[0,1,2,3,4].map(r => [0,1,2,3,4,5,6,7].map(c => `<circle cx="${16+c*4.5}" cy="${21+r*3.4}" r="1.1"/>`).join("")).join("")}
        </g>
        <rect x="13" y="39" width="38" height="6" rx="3" fill="#f8fafc"/>
        <rect x="30.5" y="38.5" width="3" height="7" rx="1" fill="#ef4444"/>`,
    bluetooth: `
        <circle cx="32" cy="32" r="22" fill="rgba(255,255,255,0.12)"/>
        <path d="M32 13v38l11-10-22-18 22 18-11 10" fill="none" stroke="#fff" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>`,
    vehicle: topViewTruckSvg("#ff7a1a", "#eef2f7"),
    cameras: `
        <circle cx="32" cy="32" r="22" fill="#1b1f27" stroke="#cbd5e1" stroke-width="2.4"/>
        <circle cx="32" cy="32" r="16" fill="#090b10" stroke="#3f4756" stroke-width="2"/>
        <circle cx="32" cy="32" r="10" fill="url(#lensGrad)"/>
        <circle cx="27.5" cy="27" r="3" fill="rgba(255,255,255,0.45)"/>
        <circle cx="37" cy="37" r="1.8" fill="rgba(167,139,250,0.7)"/>
        <defs><radialGradient id="lensGrad" cx="35%" cy="30%"><stop offset="0%" stop-color="#3b82f6"/><stop offset="55%" stop-color="#312e81"/><stop offset="100%" stop-color="#090b10"/></radialGradient></defs>`,
    climate: `
        <g transform="translate(32 32)">
            ${[0,90,180,270].map(a => `<path transform="rotate(${a})" d="M0-3C8-22 22-16 16-5 12 2 4 2 0-3z" fill="#e0f2fe"/>`).join("")}
            <circle r="5.5" fill="#0ea5e9" stroke="#fff" stroke-width="1.6"/>
        </g>`,
    phone: `
        <circle cx="32" cy="32" r="23" fill="rgba(255,255,255,0.14)"/>
        <path d="M21 17c1.5-1.5 4-1 5 1l3 5c.8 1.4.5 3-.7 4l-2.5 2c2 4 5.5 7.5 9.5 9.5l2-2.5c1-1.2 2.6-1.5 4-.7l5 3c2 1 2.5 3.5 1 5-2.5 2.8-6.5 3.6-10 2C27 41 21 35 16.7 26c-1.6-3.5-.8-7.5 2-10z" fill="#fff" transform="translate(1 -1) scale(0.96)"/>`,
    energy: `
        <rect x="12" y="18" width="36" height="28" rx="6" fill="none" stroke="#ecfccb" stroke-width="2.6"/>
        <rect x="49" y="26" width="4" height="12" rx="2" fill="#ecfccb"/>
        <rect x="16" y="22" width="24" height="20" rx="3" fill="#4ade80"/>
        <path d="M34 20 24 34h7l-2 10 11-15h-7z" fill="#fef08a" stroke="#14532d" stroke-width="1"/>`,
    market: `
        <path d="M15 22h34l-3 28a5 5 0 0 1-5 4.5H23a5 5 0 0 1-5-4.5z" fill="#ef2d4b"/>
        <path d="M24 25v-4a8 8 0 0 1 16 0v4" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/>
        <path d="M25 35a7 7 0 0 0 14 0" fill="none" stroke="rgba(255,255,255,0.85)" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="24" cy="25" r="2" fill="#fff"/><circle cx="40" cy="25" r="2" fill="#fff"/>`,
    theme: `
        <g transform="translate(0 2)">
            <path d="M17 16h6v27l-3 7-3-7z" fill="#f97316"/><path d="M17 16l3-5 3 5z" fill="#fde68a"/>
            <path d="M29 13h6v30l-3 7-3-7z" fill="#3b82f6"/><path d="M29 13l3-5 3 5z" fill="#fde68a"/>
            <path d="M41 17h6v26l-3 7-3-7z" fill="#a855f7"/><path d="M41 17l3-5 3 5z" fill="#fde68a"/>
            <path d="M13 45c10-4 26 6 38-2v7H13z" fill="rgba(255,255,255,0.85)"/>
        </g>`,
    files: `
        <path d="M10 18a4 4 0 0 1 4-4h12l5 5h19a4 4 0 0 1 4 4v4H10z" fill="#fbbf24"/>
        <rect x="11" y="23" width="42" height="25" rx="4" fill="#f59e0b"/>
        <rect x="17" y="21" width="30" height="22" rx="2" fill="#f8fafc"/>
        <path d="M21 27h22M21 31h18M21 35h20" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round"/>
        <path d="M10 26h44l-4 22a3 3 0 0 1-3 2.5H17a3 3 0 0 1-3-2.5z" fill="#fbbf24" opacity="0.92"/>
        <circle cx="32" cy="42" r="3.2" fill="#fff"/>`,
    browser: `
        <circle cx="32" cy="32" r="23" fill="#dbeafe"/>
        <circle cx="32" cy="32" r="17" fill="#1d4ed8"/>
        <path d="M40 24 29 29l-5 11 11-5z" fill="#fff"/>
        <path d="M40 24 29 29l6 6z" fill="#93c5fd"/>
        <circle cx="44" cy="44" r="6" fill="#22d3ee"/>`,
    settings: `
        <path d="M28 11h8l1.4 5.2 4.4 2.5 5-1.6 4 7-3.8 3.8v5l3.8 3.8-4 7-5-1.6-4.4 2.5L36 50h-8l-1.4-5.4-4.4-2.5-5 1.6-4-7 3.8-3.8v-5l-3.8-3.8 4-7 5 1.6 4.4-2.5z" fill="#cbd5e1"/>
        <circle cx="32" cy="30.5" r="8" fill="#1e293b"/>
        <circle cx="32" cy="30.5" r="3.6" fill="#94a3b8"/>`,
    clock: `
        <circle cx="32" cy="32" r="23" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
        <path d="M32 13v3M32 48v3M13 32h3M48 32h3" stroke="#64748b" stroke-width="2" stroke-linecap="round"/>
        <path d="M32 32V18M32 32l-9 7" stroke="#111827" stroke-width="3.4" stroke-linecap="round"/>
        <path d="M32 32l10 9" stroke="#f97316" stroke-width="1.8" stroke-linecap="round"/>
        <circle cx="32" cy="32" r="2.6" fill="#f97316"/>`,
    calendar: `
        <rect x="11" y="12" width="42" height="41" rx="6" fill="#f8fafc"/>
        <path d="M11 18a6 6 0 0 1 6-6h30a6 6 0 0 1 6 6v5H11z" fill="#f97316"/>
        <text x="32" y="20.5" text-anchor="middle" font-family="DM Sans UI, sans-serif" font-size="7.5" font-weight="600" fill="#fff">Sunday</text>
        <text x="32" y="45" text-anchor="middle" font-family="Chakra Petch, monospace" font-size="22" font-weight="600" fill="#1e293b">6</text>`,
    calculator: `
        <rect x="10" y="10" width="21" height="21" rx="3" fill="#3f444d"/><rect x="33" y="10" width="21" height="21" rx="3" fill="#3f444d"/>
        <rect x="10" y="33" width="21" height="21" rx="3" fill="#3f444d"/><rect x="33" y="33" width="21" height="21" rx="3" fill="#f97316"/>
        <path d="M16 20.5h9M20.5 16v9" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M39 20.5h9" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M16.5 39.5l8 8M24.5 39.5l-8 8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M39 41.5h9M39 45.5h9" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`,
    offroad: `
        <path d="M6 46 20 24l8 12 6-8 16 22H6z" fill="none" stroke="#fed7aa" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M8 51c10-6 18 4 28-3s14 2 20-2M12 41c8-5 14 2 22-3" fill="none" stroke="#ff7a1a" stroke-width="1.6" stroke-linecap="round"/>
        <circle cx="45" cy="17" r="5" fill="#fbbf24"/>
        <rect x="22" y="36" width="18" height="7" rx="2" fill="#fff"/>
        <circle cx="26" cy="44" r="3" fill="#111"/><circle cx="36" cy="44" r="3" fill="#111"/>`,
    dashcam: `
        <rect x="9" y="18" width="46" height="28" rx="7" fill="#1e293b" stroke="#94a3b8" stroke-width="1.6"/>
        <circle cx="30" cy="32" r="10" fill="#0f172a" stroke="#60a5fa" stroke-width="2"/>
        <circle cx="30" cy="32" r="4.5" fill="#38bdf8"/>
        <circle cx="47" cy="25" r="3.2" fill="#ff2d55"/>`,
    charge: `
        <path d="M14 48c0-14 12-10 12-22s10-12 22-10" fill="none" stroke="#67e8f9" stroke-width="3" stroke-dasharray="4 4" stroke-linecap="round"/>
        <path d="M34 12 24 31h8l-3 20 13-22h-8z" fill="#fde047"/>
        <circle cx="14" cy="48" r="4.5" fill="#22d3ee"/>`,
    ambient: `
        <path d="M12 42a20 20 0 0 1 40 0" fill="none" stroke="#f0abfc" stroke-width="3" stroke-linecap="round"/>
        <path d="M18 42a14 14 0 0 1 28 0" fill="none" stroke="#c084fc" stroke-width="3" stroke-linecap="round"/>
        <path d="M24 42a8 8 0 0 1 16 0" fill="none" stroke="#818cf8" stroke-width="3" stroke-linecap="round"/>
        <rect x="10" y="43" width="44" height="6" rx="3" fill="#fff"/>`,
    obd: `
        <path d="M12 44a20 20 0 0 1 40 0" fill="none" stroke="#334155" stroke-width="5" stroke-linecap="round"/>
        <path d="M12 44a20 20 0 0 1 26-19" fill="none" stroke="#22d3ee" stroke-width="5" stroke-linecap="round"/>
        <path d="M32 42 44 26" stroke="#ff7a1a" stroke-width="3" stroke-linecap="round"/>
        <circle cx="32" cy="42" r="4.5" fill="#f8fafc"/>
        <rect x="24" y="50" width="16" height="4" rx="2" fill="#94a3b8"/>`,
    weather: `
        <circle cx="32" cy="34" r="20" fill="none" stroke="rgba(186,230,253,0.25)" stroke-width="1.4"/>
        <circle cx="32" cy="34" r="12" fill="none" stroke="rgba(186,230,253,0.35)" stroke-width="1.4"/>
        <path d="M32 34 32 14A20 20 0 0 1 49 24z" fill="rgba(56,189,248,0.45)"/>
        <path d="M22 38a8 8 0 1 1 3-15 10 10 0 0 1 18 4 7 7 0 0 1-1 14H24a6 6 0 0 1-2-3z" fill="#e0f2fe"/>`,
    track: `
        <circle cx="32" cy="35" r="19" fill="none" stroke="#fda4af" stroke-width="3"/>
        <rect x="27" y="9" width="10" height="6" rx="2" fill="#fda4af"/>
        <path d="M32 35V23M32 35l8 4" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
        <path d="M14 52h36" stroke="#ff2d55" stroke-width="3" stroke-dasharray="4 3"/>`,
    arcade: `
        <path d="M18 22h28c5 0 8 4 9 9l2 12c1 5-5 8-8 4l-5-6H20l-5 6c-3 4-9 1-8-4l2-12c1-5 4-9 9-9z" fill="#312e81" stroke="#c4b5fd" stroke-width="1.6"/>
        <path d="M19 28v9M14.5 32.5h9" stroke="#4ade80" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="42" cy="29" r="2.4" fill="#fbbf24"/><circle cx="47" cy="34" r="2.4" fill="#f472b6"/>`,
    spotify: `
        <circle cx="32" cy="32" r="23" fill="#15803d"/>
        <path d="M19 25c10-3 20-2 27 2M21 33c8-2 17-1 23 2M23 40c6-1.5 13-1 18 1.5" fill="none" stroke="#dcfce7" stroke-width="3.4" stroke-linecap="round"/>`,
    valet: `
        <path d="M32 10 50 17v14c0 11-8 18-18 23-10-5-18-12-18-23V17z" fill="#b45309" stroke="#fde68a" stroke-width="2"/>
        <circle cx="32" cy="28" r="6" fill="none" stroke="#fef3c7" stroke-width="3"/>
        <path d="M32 34v10M32 40h5" stroke="#fef3c7" stroke-width="3" stroke-linecap="round"/>`,
    tpms: `
        <circle cx="32" cy="34" r="19" fill="#1c1917" stroke="#fdba74" stroke-width="3"/>
        <circle cx="32" cy="34" r="9" fill="none" stroke="#fb923c" stroke-width="2.5"/>
        <path d="M32 15v10M32 43v10M13 34h10M41 34h10" stroke="#fb923c" stroke-width="2"/>
        <rect x="18" y="8" width="28" height="8" rx="3" fill="#ff7a1a"/>
        <text x="32" y="14.5" text-anchor="middle" font-family="Chakra Petch, monospace" font-size="7" font-weight="700" fill="#111">35 PSI</text>`,
    carplay: `
        <rect x="12" y="14" width="40" height="36" rx="8" fill="#0f172a" stroke="#e2e8f0" stroke-width="2"/>
        <path d="M20 32c6-10 18-10 24 0M24 38c4-6 12-6 16 0" fill="none" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="32" cy="42" r="2.5" fill="#fff"/>`
};

export function ConstructSquircleIconHtml(app, { badgeHtml = "", removable = false, justInstalled = false, extraClass = "" } = {}) {
    const art = IconArt[app.iconKey || app.id] || IconArt.vehicle;
    return `
        <div class="app-icon-wrap ${extraClass} ${justInstalled ? "just-installed" : ""}" data-app-id="${app.id}" draggable="false" title="${app.name}">
            <div class="squircle" style="--icon-bg: ${app.iconBg}">${SvgOpen}${uniquifySvg(art)}</svg></div>
            ${badgeHtml}
            <button class="uninstall-x ${removable ? "removable" : ""}" data-uninstall="${app.id}" title="Uninstall ${app.name}">−</button>
            <span class="app-icon-label">${app.shortName || app.name}</span>
        </div>`;
}

export function ConstructBareSquircleHtml(app) {
    const art = IconArt[app.iconKey || app.id] || IconArt.vehicle;
    return `<div class="squircle" style="--icon-bg: ${app.iconBg}">${SvgOpen}${uniquifySvg(art)}</svg></div>`;
}

export const SystemApps = [
    { id: "navigation", name: "Navigation", shortName: "Navigate", system: true, iconBg: "linear-gradient(145deg,#2563eb,#1e3a8a)", subtitle: "Turn-by-turn · Offline maps · Traffic" },
    { id: "media", name: "Media", shortName: "Music", system: true, iconBg: "linear-gradient(145deg,#f8fafc,#cbd5e1)", subtitle: "Vinyl library · Queue · Lossless audio" },
    { id: "radio", name: "Radio", shortName: "Radio", system: true, iconBg: "linear-gradient(145deg,#f8fafc,#e2e8f0)", subtitle: "FM / DAB+ tuner · 101.5 MHz" },
    { id: "vehicle", name: "Vehicle Dynamics", shortName: "Vehicle", system: true, with3d: true, iconBg: "linear-gradient(145deg,#334155,#0f172a)", subtitle: "Chassis · Steering · Diff locks · Drive modes" },
    { id: "cameras", name: "Surround & X-Ray", shortName: "Cameras", system: true, with3d: true, iconBg: "linear-gradient(145deg,#f1f5f9,#cbd5e1)", subtitle: "360° perception · X-Ray sensors · Ultrasonics" },
    { id: "market", name: "Frontier Market", shortName: "Market", system: true, iconBg: "linear-gradient(145deg,#ffffff,#fecdd3)", subtitle: "Automotive apps, navigation & telemetry" },
    { id: "climate", name: "Climate & Seats", shortName: "Climate", system: true, iconBg: "linear-gradient(145deg,#0ea5e9,#0c4a6e)", subtitle: "Dual-zone HVAC · Heated & ventilated seats" },
    { id: "phone", name: "Phone", shortName: "Phone", system: true, iconBg: "linear-gradient(145deg,#22c55e,#15803d)", subtitle: "Bluetooth hands-free · Favorites" },
    { id: "energy", name: "Energy & Range", shortName: "Energy", system: true, iconBg: "linear-gradient(145deg,#4d7c0f,#1a2e05)", subtitle: "71% SoC · 412 km · Regen & charge limit" },
    { id: "bluetooth", name: "Bluetooth Audio", shortName: "Bluetooth", system: true, iconBg: "linear-gradient(145deg,#3b82f6,#1d4ed8)", subtitle: "Jordan's Phone · Connected · AAC HD" },
    { id: "theme", name: "Theme & Paint", shortName: "Theme", system: true, iconBg: "linear-gradient(145deg,#f8fafc,#e2e8f0)", subtitle: "HMI accent · Exterior clearcoat · Cabin glow" },
    { id: "files", name: "Files", shortName: "File", system: true, iconBg: "linear-gradient(145deg,#f59e0b,#d97706)", subtitle: "Dashcam clips · Offline maps · USB media" },
    { id: "browser", name: "Browser", shortName: "Browser", system: true, iconBg: "linear-gradient(145deg,#0ea5e9,#1e40af)", subtitle: "Parked web · Owner manual · Frontier Docs" },
    { id: "settings", name: "Settings", shortName: "Settings", system: true, iconBg: "linear-gradient(145deg,#475569,#1e293b)", subtitle: "Units · Display · Gear · Storage · Reset" },
    { id: "clock", name: "Clock", shortName: "Clock", system: true, iconBg: "linear-gradient(145deg,#f1f5f9,#cbd5e1)", subtitle: "Analog · World time · Stopwatch" },
    { id: "calendar", name: "Calendar", shortName: "Calendar", system: true, iconBg: "linear-gradient(145deg,#fef3c7,#fde68a)", subtitle: "Sunday 6 Dec · Route-linked events" },
    { id: "calculator", name: "Calculator", shortName: "Calculator", system: true, iconBg: "linear-gradient(145deg,#4b5563,#1f2937)", subtitle: "Trip cost · Charging · Standard" },
    { id: "tpms", name: "Tire & Suspension", shortName: "Tire PSI", system: true, iconKey: "tpms", iconBg: "linear-gradient(145deg,#ea580c,#7c2d12)", subtitle: "4-wheel TPMS · Damper travel · Alignment" }
];

export const MarketCatalog = [
    {
        id: "offroad", name: "Off-Road Telemetry Pro", shortName: "Off-Road Pro", dev: "Frontier Motorsport", category: "driving",
        sizeMb: 84.6, rating: 4.9, ratingCount: "12.4K", downloads: "1M+", version: "3.2.1", updateAvailable: false, featured: true, with3d: true,
        iconBg: "linear-gradient(145deg,#9a3412,#431407)",
        tagline: "Live pitch/roll inclinometer, barometric altitude & 4-corner suspension travel on the real 3D truck.",
        description: "Turn the shared WebGL2 ControlVehicle into a full trail instrument. Streams body pitch and roll, articulates all four dampers over a live topographic heightfield, logs barometric pressure and GPS altitude, and highlights underbody protection zones. Includes Trail, Rock Crawl, Baja and Sand articulation presets.",
        permissions: ["Vehicle IMU & suspension travel", "GPS & barometer", "3D chassis surface"],
        shots: [
            { label: "3D Terrain Articulation", icon: "fa-mountain", bg: "linear-gradient(135deg,#7c2d12,#1c1917)" },
            { label: "Dual-Axis Inclinometer", icon: "fa-compass", bg: "linear-gradient(135deg,#b45309,#292524)" },
            { label: "Damper Travel Bars", icon: "fa-arrows-up-down", bg: "linear-gradient(135deg,#44403c,#0c0a09)" }
        ]
    },
    {
        id: "dashcam", name: "Dashcam DVR & Sentry", shortName: "Dashcam", dev: "ClearSight Automotive", category: "driving",
        sizeMb: 46.2, rating: 4.8, ratingCount: "8.1K", downloads: "2M+", version: "2.7.0", updateAvailable: true, with3d: true,
        iconBg: "linear-gradient(145deg,#334155,#0f172a)",
        tagline: "Capture real WebGL front-camera frames, G-sensor event locks & parked sentry clips.",
        description: "Records straight from the live WebGL2 vehicle renderer with one-tap snapshot capture, automatic G-sensor event locking, front/rear camera switching and a local clip gallery. Parked Sentry monitors perimeter ultrasonic zones while charging.",
        permissions: ["Front & rear camera surfaces", "Local clip storage (USB)", "IMU G-sensor"],
        shots: [
            { label: "Live Front Recorder", icon: "fa-video", bg: "linear-gradient(135deg,#1e3a8a,#0f172a)" },
            { label: "G-Sensor Event Lock", icon: "fa-wave-square", bg: "linear-gradient(135deg,#881337,#1e293b)" },
            { label: "Clip Gallery", icon: "fa-images", bg: "linear-gradient(135deg,#334155,#020617)" }
        ]
    },
    {
        id: "ambient", name: "Ambient Cabin & Underglow", shortName: "Ambient", dev: "Lumen Interior Works", category: "vehicle",
        sizeMb: 18.9, rating: 4.7, ratingCount: "5.6K", downloads: "800K+", version: "1.9.4", updateAvailable: false, with3d: true,
        iconBg: "linear-gradient(145deg,#9333ea,#3b0764)",
        tagline: "48-zone RGB cabin light ribbons & exterior puddle underglow synced to drive mode.",
        description: "Recolors the physical 3D underbody light ribbons and interior footwell glow in real time. Pick curated themes (Glacier, Sunset, Cyber Violet, Emerald Trail), set intensity, or link cabin lighting to media playback.",
        permissions: ["Interior & puddle LED zones", "Media playback state (optional)"],
        shots: [
            { label: "Underbody Light Ribbon", icon: "fa-lightbulb", bg: "linear-gradient(135deg,#6b21a8,#111827)" },
            { label: "Curated Color Themes", icon: "fa-droplet", bg: "linear-gradient(135deg,#4338ca,#1e1b4b)" },
            { label: "Drive-Mode Sync", icon: "fa-gauge-high", bg: "linear-gradient(135deg,#9d174d,#1f2937)" }
        ]
    },
    {
        id: "charge", name: "Charge Route Planner", shortName: "Charge Plan", dev: "VoltWay Networks", category: "vehicle",
        sizeMb: 32.4, rating: 4.8, ratingCount: "19.2K", downloads: "5M+", version: "5.1.2", updateAvailable: true,
        iconBg: "linear-gradient(145deg,#0891b2,#164e63)",
        tagline: "Elevation-aware DC fast-charge stops, preconditioning & live stall availability.",
        description: "Plans multi-stop EV routes using real elevation gain, cabin HVAC load, wind and battery preconditioning. Shows 350 kW stall availability, arrival SoC and charge curves for every stop.",
        permissions: ["Battery SoC & thermal state", "Navigation route", "5G network"],
        shots: [
            { label: "Elevation-Aware Stops", icon: "fa-plug-circle-bolt", bg: "linear-gradient(135deg,#0e7490,#082f49)" },
            { label: "10–80% Charge Curve", icon: "fa-chart-line", bg: "linear-gradient(135deg,#155e75,#0f172a)" },
            { label: "Battery Preconditioning", icon: "fa-temperature-half", bg: "linear-gradient(135deg,#0369a1,#111827)" }
        ]
    },
    {
        id: "spotify", name: "Waveform Drive Audio", shortName: "Wave Audio", dev: "Resonance Labs Audio", category: "media",
        sizeMb: 28.7, rating: 4.6, ratingCount: "31K", downloads: "10M+", version: "4.4.0", updateAvailable: false,
        iconKey: "spotify", iconBg: "linear-gradient(145deg,#22c55e,#14532d)",
        tagline: "14-band parametric cabin EQ, seat-shaker crossover & speed-compensated volume.",
        description: "Per-seat acoustic tuning for the 18-speaker Frontier cabin. Includes live spectrum analyzer, road-noise speed compensation, subwoofer crossover and lossless Bluetooth routing.",
        permissions: ["Cabin DSP amplifier", "Media library"],
        shots: [
            { label: "14-Band Cabin EQ", icon: "fa-sliders", bg: "linear-gradient(135deg,#15803d,#052e16)" },
            { label: "Live Spectrum", icon: "fa-chart-column", bg: "linear-gradient(135deg,#166534,#0f172a)" },
            { label: "Per-Seat Fader", icon: "fa-chair", bg: "linear-gradient(135deg,#14532d,#111827)" }
        ]
    },
    {
        id: "obd", name: "OBD-II & CAN Diagnostics", shortName: "OBD-II", dev: "Frontier Service Tools", category: "vehicle",
        sizeMb: 54.1, rating: 4.9, ratingCount: "4.2K", downloads: "500K+", version: "2.3.8", updateAvailable: false,
        iconBg: "linear-gradient(145deg,#0f766e,#042f2e)",
        tagline: "Live inverter temp, coolant loops, 12V bus, cell delta & DTC read/clear.",
        description: "Reads live powertrain parameters at 20 Hz: front/rear inverter temperatures, stator coolant, HV isolation resistance, cell voltage delta and diagnostic trouble codes with plain-language explanations.",
        permissions: ["Vehicle CAN-FD gateway (read)", "Diagnostic session"],
        shots: [
            { label: "Live Powertrain Gauges", icon: "fa-gauge-high", bg: "linear-gradient(135deg,#0f766e,#042f2e)" },
            { label: "Cell Voltage Delta", icon: "fa-car-battery", bg: "linear-gradient(135deg,#115e59,#020617)" },
            { label: "DTC Health Report", icon: "fa-stethoscope", bg: "linear-gradient(135deg,#134e4a,#111827)" }
        ]
    },
    {
        id: "weather", name: "Doppler Weather Radar", shortName: "Radar", dev: "SkyCast Meteorology", category: "driving",
        sizeMb: 39.8, rating: 4.5, ratingCount: "9.8K", downloads: "3M+", version: "3.0.5", updateAvailable: true,
        iconBg: "linear-gradient(145deg,#1d4ed8,#0f172a)",
        tagline: "Hyperlocal precipitation radar overlaid on your active route & wiper automation.",
        description: "High-resolution Doppler radar with storm-cell tracking along your navigation route. Suggests wiper speed, defogger activation and safer alternate corridors around severe cells.",
        permissions: ["GPS location", "5G network", "Wiper suggestion"],
        shots: [
            { label: "Route Storm Overlay", icon: "fa-cloud-showers-heavy", bg: "linear-gradient(135deg,#1e40af,#0f172a)" },
            { label: "Doppler Sweep", icon: "fa-satellite-dish", bg: "linear-gradient(135deg,#0369a1,#082f49)" },
            { label: "Road Ice Alerts", icon: "fa-snowflake", bg: "linear-gradient(135deg,#1e3a8a,#111827)" }
        ]
    },
    {
        id: "track", name: "Track Timer & Drift Angle", shortName: "Track Timer", dev: "Frontier Motorsport", category: "driving",
        sizeMb: 61.3, rating: 4.8, ratingCount: "3.7K", downloads: "350K+", version: "1.8.2", updateAvailable: false, with3d: true,
        iconBg: "linear-gradient(145deg,#e11d48,#4c0519)",
        tagline: "GPS lap timing, live rear slip/drift angle (17° max) & g-force friction circle.",
        description: "Closed-course telemetry inspired by the Frontier Center Stack drift widget: live rear slip angle, max drift hold, friction-circle g-plot, sector deltas and rear-wheel-steering angle trace. Track use only — requires closed-course confirmation.",
        permissions: ["IMU yaw & gyro", "Rear-wheel steering angle", "GPS lap beacon"],
        shots: [
            { label: "Live Drift Angle Dial", icon: "fa-arrows-rotate", bg: "linear-gradient(135deg,#be123c,#1f2937)" },
            { label: "G-Force Friction Circle", icon: "fa-bullseye", bg: "linear-gradient(135deg,#881337,#0f172a)" },
            { label: "Sector Delta Trace", icon: "fa-stopwatch", bg: "linear-gradient(135deg,#4c0519,#111827)" }
        ]
    },
    {
        id: "arcade", name: "Parked Game Center", shortName: "Game Center", dev: "Frontier Play", category: "games",
        sizeMb: 112.5, rating: 4.7, ratingCount: "22K", downloads: "4M+", version: "6.2.0", updateAvailable: false,
        iconBg: "linear-gradient(145deg,#f8fafc,#ddd6fe)",
        tagline: "Steering-wheel racers & Neon Block Breaker — playable only while parked in P.",
        description: "A parked-only arcade using the center-stack touchscreen and steering-wheel controls. Includes Neon Vector Racer and Pulse Breaker with haptic seat feedback while charging. Automatically locks above 8 km/h.",
        permissions: ["Touch & steering buttons (Parked)", "Haptic seat motors"],
        shots: [
            { label: "Neon Vector Racer", icon: "fa-flag-checkered", bg: "linear-gradient(135deg,#6d28d9,#1e1b4b)" },
            { label: "Pulse Block Breaker", icon: "fa-gamepad", bg: "linear-gradient(135deg,#4338ca,#0f172a)" },
            { label: "Parked P Interlock", icon: "fa-square-parking", bg: "linear-gradient(135deg,#312e81,#111827)" }
        ]
    },
    {
        id: "valet", name: "Valet Guard & Geo-Fence", shortName: "Valet Guard", dev: "Frontier Security", category: "vehicle",
        sizeMb: 12.4, rating: 4.6, ratingCount: "2.9K", downloads: "600K+", version: "1.4.1", updateAvailable: false,
        iconBg: "linear-gradient(145deg,#d97706,#451a03)",
        tagline: "PIN-locked 40 km/h speed cap, frunk/bed lock & live geo-fence alerts.",
        description: "Hands over your keys safely: caps speed at 40 km/h, limits torque to 35%, locks the front trunk, gear tunnel and glovebox, disables personal addresses and sends a phone alert if the truck leaves a 5 km geo-fence.",
        permissions: ["Torque & speed limiter", "Frunk / bed latches", "Telematics alert"],
        shots: [
            { label: "40 km/h Speed Cap", icon: "fa-shield-halved", bg: "linear-gradient(135deg,#b45309,#1c1917)" },
            { label: "5 km Geo-Fence", icon: "fa-location-crosshairs", bg: "linear-gradient(135deg,#92400e,#0f172a)" },
            { label: "4-Digit Valet PIN", icon: "fa-lock", bg: "linear-gradient(135deg,#78350f,#111827)" }
        ]
    },
    {
        id: "carplay", name: "Wireless Phone Projection", shortName: "Phone Link", dev: "OpenAuto Connectivity", category: "media",
        sizeMb: 24.0, rating: 4.4, ratingCount: "14K", downloads: "8M+", version: "2.1.0", updateAvailable: false,
        iconBg: "linear-gradient(145deg,#38bdf8,#0c4a6e)",
        tagline: "Low-latency wireless phone projection with native climate & dock passthrough.",
        description: "Projects your paired handset into a resizable center-stack window while keeping Frontier OS dual-zone climate, gear interlock and rear-camera priority intact. Supports voice assistant long-press on the steering wheel.",
        permissions: ["Wi-Fi Direct 5 GHz", "Bluetooth LE", "Microphone (voice)"],
        shots: [
            { label: "Resizable Projection", icon: "fa-mobile-screen", bg: "linear-gradient(135deg,#0284c7,#0f172a)" },
            { label: "Camera Priority", icon: "fa-camera", bg: "linear-gradient(135deg,#0369a1,#082f49)" },
            { label: "Voice Assistant Key", icon: "fa-microphone", bg: "linear-gradient(135deg,#155e75,#111827)" }
        ]
    },
    {
        id: "rearview", name: "Trailer & Bed Camera Pro", shortName: "Trailer Cam", dev: "ClearSight Automotive", category: "driving",
        sizeMb: 37.5, rating: 4.7, ratingCount: "3.1K", downloads: "420K+", version: "1.6.3", updateAvailable: false, with3d: true,
        iconKey: "vehicle", iconBg: "linear-gradient(145deg,#0ea5e9,#083344)",
        tagline: "Transparent-trailer rear perception, hitch alignment guide & blind-zone overlay.",
        description: "Stitches tailgate, bed and wired trailer camera feeds into a transparent-rear view on the 3D ControlVehicle. Draws dynamic hitch guidance that bends with steering angle and flags rear blind zones in amber.",
        permissions: ["Rear & trailer camera feeds", "Steering angle"],
        shots: [
            { label: "Transparent Rear View", icon: "fa-truck-monster", bg: "linear-gradient(135deg,#0e7490,#082f49)" },
            { label: "Hitch Guidance Lines", icon: "fa-arrows-left-right", bg: "linear-gradient(135deg,#155e75,#0f172a)" },
            { label: "Blind-Zone Highlight", icon: "fa-eye", bg: "linear-gradient(135deg,#164e63,#111827)" }
        ]
    }
];

export const AllAppsById = new Map([...SystemApps, ...MarketCatalog].map(a => [a.id, a]));
export const DefaultLauncherOrder = SystemApps.map(a => a.id);
export const AppsPerDrawerPage = 18; // 6 columns x 3 rows
