/*============================================================================================================================================
                                                CARMARKETLAUNCHERAPP.JS
============================================================================================================================================*/
// 🧩 Frontier WebGL Car HMI Launcher & App Market — shell router, Android icon grid & Market install lifecycle

import { ControlVehicleWebGLRenderer } from "./ControlVehicleWebGLRenderer.js";
import {
    SystemApps, MarketCatalog, AllAppsById, DefaultLauncherOrder, AppsPerDrawerPage,
    ConstructSquircleIconHtml, ConstructBareSquircleHtml
} from "./CarMarketCatalog.js";
import { MountAppSheet, MediaTracks, AccentThemes, PaintFinishes, NavDestinations } from "./CarMarketApps.js";
import { drawWaveform, drawNavigationMap } from "./CarMarketCanvases.js";
import {
    XParticleWallpaperEngine, XParticleWallpaperCatalog, XParticleWallpaperDefaults,
    GetXParticleWallpaper, SanitizeWallpaperPrefs
} from "./XParticleWallpapers.js";

const StorageKey = "frontier.carhmi.market.v1";

function loadPersisted() {
    try {
        const raw = localStorage.getItem(StorageKey);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

const persisted = loadPersisted() || {};
const validStoreIds = new Set(MarketCatalog.map(a => a.id));
const persistedInstalled = Array.isArray(persisted.installed) ? persisted.installed.filter(id => validStoreIds.has(id)) : [];
const validAppIds = new Set([...SystemApps.map(a => a.id), ...persistedInstalled]);
const defaultOrder = [...DefaultLauncherOrder];
for (const id of persistedInstalled) if (!defaultOrder.includes(id)) defaultOrder.push(id);
const persistedOrder = Array.isArray(persisted.order) ? persisted.order.filter(id => validAppIds.has(id)) : [];
for (const id of defaultOrder) if (!persistedOrder.includes(id)) persistedOrder.push(id);

const hmi = {
    accentKey: AccentThemes[persisted.accentKey] ? persisted.accentKey : "amber",
    accent: "#ff7a1a",
    paintColor: persisted.paintColor || "#1f4d43",
    paintName: persisted.paintName || "Emerald Slate",
    ambientColor: persisted.ambientColor || "#22d3ee",
    ambientIntensity: typeof persisted.ambientIntensity === "number" ? persisted.ambientIntensity : 0.85,
    ambientBeatSync: false,
    units: persisted.units === "imperial" ? "imperial" : "metric",
    tempLeft: 26, tempRight: 26, syncClimate: true, fanLevel: 3,
    seatHeatLeft: 3, seatHeatRight: 0, acAuto: true, defrost: false, airflowPreview: false,
    driveMode: "auto", gear: "P", speedKmh: 0,
    steerDeg: 18, rearSteerDeg: 6, diffLocked: false,
    hotspots: { hood: false, tailgate: false, charge: false, diff: false },
    sensorZone: "all", ultrasonic: false, obstacleCm: 85, renderMode: "solid",
    media: { trackIndex: 0, playing: true, progressSec: 84, shuffle: false, repeat: false, volume: 62 },
    radioFreq: 94.7,
    navDestIndex: 0, navNight: true, navMuted: false,
    regen: 2, chargeLimit: 80, precondition: false,
    eqBands: [2, 3, 3, 1, -1, -2, 0, 2, 3, 2, 1, 1, 0, 2],
    valetArmed: false, carplayConnected: true,
    brightness: 1.0, autoOrbit: true,
    clips: [],
    wallpaper: SanitizeWallpaperPrefs(persisted.wallpaper),
    stopwatchMs: 0, stopwatchRunning: false,
    psi: [35, 35, 36, 35], tyreTemp: [22, 22, 23, 22],
    headingDeg: 117, pitchDeg: 0, rollDeg: 0, altitudeM: 1965, baroKpa: 97.5
};
hmi.accent = AccentThemes[hmi.accentKey].hex;

let launcherOrder = persistedOrder.length ? persistedOrder : defaultOrder;
let installedStore = new Set(persistedInstalled);
let updatedApps = new Set(Array.isArray(persisted.updated) ? persisted.updated.filter(id => validStoreIds.has(id)) : []);

function hasPendingUpdate(app) {
    return !!app?.updateAvailable && !updatedApps.has(app.id);
}

function getPendingUpdates() {
    return MarketCatalog.filter(a => installedStore.has(a.id) && hasPendingUpdate(a) && !installing.has(a.id));
}

function refreshUpdateBadges() {
    const n = getPendingUpdates().length;
    const chip = el("MarketUpdateAllBtn")?.querySelector(".count-chip");
    if (chip) chip.textContent = String(n);
}
const installing = new Map(); // id -> { progress, duration, elapsed }
let justInstalledId = null;
let currentView = "home"; // home | drawer | market | app
let currentApp = null;    // { id, controller }
let drawerPage = 0;
let drawerSearch = "";
let drawerEditing = false;
let marketCategory = "discover";
let marketSearch = "";
let detailAppId = null;

const notifications = [
    { icon: "fa-cloud-arrow-down", title: "3 App Updates Available", body: "Dashcam DVR, Charge Route Planner & Doppler Radar have parked Wi-Fi updates.", time: "2m" },
    { icon: "fa-bolt", title: "Battery Preconditioning Ready", body: "800V pack at 24°C · 350 kW DC peak available at next VoltWay stop.", time: "14m" }
];

const el = (id) => document.getElementById(id);
const screenEl = el("HmiScreen");
const vehicle = new ControlVehicleWebGLRenderer(el("VehicleWebGLCanvas"));
const wallpapers = new XParticleWallpaperEngine(el("HmiWallpaperCanvas"));
let wallpaperStudioOpen = false;
let wallpaperFamilyFilter = "All";
let homeImmersive = false;
let previewQueueToken = 0;

function savePreferences() {
    try {
        localStorage.setItem(StorageKey, JSON.stringify({
            installed: [...installedStore],
            updated: [...updatedApps],
            order: launcherOrder,
            accentKey: hmi.accentKey,
            paintColor: hmi.paintColor,
            paintName: hmi.paintName,
            ambientColor: hmi.ambientColor,
            ambientIntensity: hmi.ambientIntensity,
            units: hmi.units,
            wallpaper: hmi.wallpaper
        }));
    } catch { /* storage may be unavailable in private iframes */ }
}

function toast(message, icon = "fa-circle-check") {
    const stack = el("ToastStack");
    const node = document.createElement("div");
    node.className = "toast";
    node.innerHTML = `<i class="fa-solid ${icon}"></i><span>${message}</span>`;
    stack.appendChild(node);
    setTimeout(() => {
        node.classList.add("leaving");
        setTimeout(() => node.remove(), 280);
    }, 2900);
}

function pushNotification(icon, title, body) {
    notifications.unshift({ icon, title, body, time: "now" });
    renderNotifications();
}

function renderNotifications() {
    el("NotifDot").textContent = notifications.length;
    el("NotifDot").classList.toggle("hidden", notifications.length === 0);
    el("NotificationList").innerHTML = notifications.length ? notifications.map(n => `
        <div class="notif-item">
            <i class="fa-solid ${n.icon}"></i>
            <div><strong>${n.title}</strong><span>${n.body}</span></div>
            <span style="margin-left:auto; font-size:0.7cqw; color:var(--text-muted);">${n.time}</span>
        </div>`).join("") : `<div style="color:var(--text-muted); font-size:0.86cqw; text-align:center; padding:1.5cqh 0;">No new notifications</div>`;
}

// ── Theme, Vehicle & Home Synchronization ────────────────────────────────────
function applyAccentTheme() {
    const t = AccentThemes[hmi.accentKey];
    hmi.accent = t.hex;
    document.documentElement.style.setProperty("--accent", t.hex);
    document.documentElement.style.setProperty("--accent-rgb", t.rgb);
    document.documentElement.style.setProperty("--accent-soft", `rgba(${t.rgb}, 0.16)`);
    vehicle.setAccentColor(t.hex);
    wallpapers.setAccent(t.hex);
    if (wallpapers.prefs.accentSync || GetXParticleWallpaper(hmi.wallpaper.id).reactive) {
        wallpapers.clearPreviewCache();
        wallpapers.applyPreferences(hmi.wallpaper);
        if (wallpaperStudioOpen) renderWallpaperStudioGrid();
    }
    savePreferences();
}

function syncVehicleFromHmi() {
    vehicle.setSteering(hmi.steerDeg, hmi.rearSteerDeg);
    vehicle.setPaintColor(hmi.paintColor);
    vehicle.setAmbientColor(hmi.ambientColor, hmi.ambientIntensity);
    vehicle.setHotspots(hmi.hotspots);
    el("HomeSteer").textContent = `${Math.abs(Math.round(hmi.steerDeg))}°`;
}

function syncHomeRenderSeg() {
    document.querySelectorAll("#HomeRenderSeg button").forEach(b => b.classList.toggle("active", b.dataset.render === hmi.renderMode));
}

function setDriveMode(mode, { silent = false } = {}) {
    hmi.driveMode = mode;
    vehicle.setDriveMode(mode);
    document.querySelectorAll("#HomeDriveSeg button").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
    document.querySelectorAll("#VehDriveSeg button").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
    if (mode === "offroad" && hmi.renderMode === "terrain") vehicle.setTerrainActive(true);
    if (!silent) {
        const labels = { auto: "AUTO · adaptive chassis", sport: "SPORT · lowered −70 mm, rear torque bias", offroad: "OFF-ROAD · raised +180 mm, terrain contours", tow: "TOW · trailer sway & rear-axle leveling" };
        toast(labels[mode] || mode.toUpperCase(), "fa-car-side");
    }
}

function setRenderMode(mode) {
    hmi.renderMode = mode === "terrain" ? "solid" : mode;
    syncHomeRenderSeg();
    document.querySelectorAll("#HomeRenderSeg button").forEach(b => b.classList.toggle("active", b.dataset.render === mode));
    vehicle.applyBodyMode(hmi.renderMode);
    if (mode === "top") vehicle.setViewPreset("top");
    else if (vehicle.activePreset === "top") vehicle.setViewPreset("hero");
    vehicle.setTerrainActive(mode === "terrain" || hmi.driveMode === "offroad");
    if (mode === "terrain" && hmi.driveMode !== "offroad") setDriveMode("offroad", { silent: true });
    if (mode !== "terrain" && hmi.driveMode === "offroad" && currentApp?.id !== "offroad") setDriveMode("auto", { silent: true });
}

function formatDistance(km) {
    return hmi.units === "imperial" ? `${Math.round(km * 0.621371)} mi` : `${Math.round(km)} km`;
}

function updateDock() {
    el("TempLeft").textContent = `${hmi.tempLeft.toFixed(1).replace(".0", "")}°`;
    el("TempRight").textContent = `${hmi.tempRight.toFixed(1).replace(".0", "")}°`;
    el("TempRightSub").textContent = hmi.syncClimate ? "SYNC" : "PASS";
    el("DockFanLevel").textContent = hmi.fanLevel;
    el("DockSeatLeft").classList.toggle("active", hmi.seatHeatLeft > 0);
    el("DockSeatLeft").querySelector("span").textContent = hmi.seatHeatLeft;
    el("DockAcBtn").classList.toggle("active", hmi.acAuto);
    el("DockDefrostBtn").classList.toggle("active", hmi.defrost);
    el("StatusRangeKm").textContent = formatDistance(412);
}

function adjustClimate(side, delta) {
    if (side === "left") {
        hmi.tempLeft = Math.max(16, Math.min(30, hmi.tempLeft + delta));
        if (hmi.syncClimate) hmi.tempRight = hmi.tempLeft;
    } else {
        hmi.tempRight = Math.max(16, Math.min(30, hmi.tempRight + delta));
        if (hmi.syncClimate) hmi.tempLeft = hmi.tempRight;
    }
    updateDock();
}

function syncHomeMedia() {
    const tr = MediaTracks[hmi.media.trackIndex];
    el("HomeTrackTitle").textContent = tr.title;
    el("HomeTrackArtist").textContent = tr.artist;
    el("HomePlayIcon").className = `fa-solid ${hmi.media.playing ? "fa-pause" : "fa-play"}`;
    el("HomeVinyl").classList.toggle("paused", !hmi.media.playing);
    el("HomeMediaProgress").style.width = `${Math.min(100, (hmi.media.progressSec / tr.dur) * 100)}%`;
}

function syncHomeNav() {
    const d = NavDestinations[hmi.navDestIndex];
    el("HomeNavEta").textContent = d.eta;
    el("HomeNavStreet").textContent = d.name;
    el("HomeNavTotal").textContent = `${d.total} total`;
}

function selectTrack(idx) {
    hmi.media.trackIndex = ((idx % MediaTracks.length) + MediaTracks.length) % MediaTracks.length;
    hmi.media.progressSec = 0;
    hmi.media.playing = true;
    syncHomeMedia();
}

function mediaControl(cmd) {
    const m = hmi.media;
    if (cmd === "toggle") m.playing = !m.playing;
    else if (cmd === "next") selectTrack(m.shuffle ? Math.floor(Math.random() * MediaTracks.length) : m.trackIndex + 1);
    else if (cmd === "prev") {
        if (m.progressSec > 4) m.progressSec = 0;
        else selectTrack(m.trackIndex - 1);
    } else if (cmd === "shuffle") m.shuffle = !m.shuffle;
    else if (cmd === "repeat") m.repeat = !m.repeat;
    syncHomeMedia();
}

function setGear(g) {
    hmi.gear = g;
    hmi.speedKmh = g === "D" ? 27 : 0;
    vehicle.channels.brake = g === "R";
    const msgs = {
        P: "Park engaged · parked apps & games unlocked",
        R: "Reverse · surround camera priority",
        N: "Neutral · parking brake auto-hold",
        D: "Drive · 27 km/h · parked games speed-locked"
    };
    toast(msgs[g], "fa-gear");
    if (g === "R") openApp("cameras");
}

// ── View Router ──────────────────────────────────────────────────────────────
function activateView(name) {
    closeWallpaperStudio();
    if (name !== "home" && homeImmersive) setHomeImmersive(false);
    currentView = name;
    for (const [id, key] of [["HomeView", "home"], ["DrawerView", "drawer"], ["MarketView", "market"], ["AppView", "app"]]) {
        el(id).classList.toggle("active", key === name);
    }
    screenEl.classList.toggle("drawer-open", name === "drawer");
    screenEl.classList.toggle("market-open", name === "market");
    el("NotificationShade").classList.remove("open");
    renderDock();
    if (name !== "app" && currentApp) {
        currentApp.controller?.cleanup?.();
        currentApp = null;
    }
    if (name === "home") {
        el("StatusTitle").textContent = `FRONTIER OS · HOME · GEAR ${hmi.gear}`;
        vehicle.setViewOffsetRatio(0.155);
        if (vehicle.povMode || vehicle.activePreset === "custom") vehicle.setViewPreset("hero");
        vehicle.setTerrainActive(hmi.renderMode === "terrain" || hmi.driveMode === "offroad");
        vehicle.setUltrasonic(false);
    } else if (name === "drawer") {
        el("StatusTitle").textContent = "ALL APPS · ANDROID LAUNCHER";
        renderDrawer();
    } else if (name === "market") {
        el("StatusTitle").textContent = "FRONTIER MARKET · AUTOMOTIVE APPS";
        renderMarket();
    }
}

function showHome() {
    closeDetailModal();
    activateView("home");
}

function showDrawer() {
    closeDetailModal();
    if (currentView === "drawer") { showHome(); return; }
    drawerSearch = "";
    el("DrawerSearchInput").value = "";
    activateView("drawer");
}

function showMarket(cat = null) {
    if (cat) marketCategory = cat;
    if (currentView === "market" && !cat) { showHome(); return; }
    activateView("market");
}

function openApp(id) {
    closeDetailModal();
    if (id === "market") { marketCategory = "discover"; activateView("market"); return; }
    const app = AllAppsById.get(id);
    if (!app) return;
    if (!app.system && !installedStore.has(id)) {
        // Cross-sell uninstalled Market app (e.g. Home altimeter -> Off-Road Pro)
        activateView("market");
        openMarketDetail(id);
        toast(`${app.name} is available in Frontier Market — install to add to launcher`, "fa-bag-shopping");
        return;
    }
    if (currentApp) currentApp.controller?.cleanup?.();
    activateView("app");
    el("StatusTitle").textContent = `${app.name.toUpperCase()} · GEAR ${hmi.gear}`;
    const controller = MountAppSheet(app, { hmi, vehicle, actions, currentAppId: id, installedStoreIds: [...installedStore] });
    currentApp = { id, controller };
    el("AppSheetBody").scrollTop = 0;
}

// ── Android App Grid (Drawer) ────────────────────────────────────────────────
function getLauncherApps() {
    return launcherOrder.map(id => AllAppsById.get(id)).filter(app => app && (app.system || installedStore.has(app.id)));
}

function renderDrawer() {
    const track = el("AppGridTrack");
    const viewport = el("AppGridViewport");
    const drawer = el("DrawerView");
    drawer.classList.toggle("editing", drawerEditing);
    el("DrawerEditBtn").classList.toggle("active", drawerEditing);
    el("DrawerEditBtn").innerHTML = drawerEditing ? `<i class="fa-solid fa-check"></i> Done Editing` : `<i class="fa-solid fa-pen-to-square"></i> Edit Layout`;
    el("DrawerMarketCount").textContent = MarketCatalog.filter(a => !installedStore.has(a.id)).length || MarketCatalog.length;

    const allApps = getLauncherApps();
    const q = drawerSearch.trim().toLowerCase();
    const filtered = q ? allApps.filter(a => a.name.toLowerCase().includes(q) || (a.shortName || "").toLowerCase().includes(q)) : allApps;
    const pages = [];
    if (q) {
        pages.push(filtered);
    } else {
        for (let i = 0; i < Math.max(1, Math.ceil(filtered.length / AppsPerDrawerPage)); i++) {
            pages.push(filtered.slice(i * AppsPerDrawerPage, (i + 1) * AppsPerDrawerPage));
        }
    }
    drawerPage = Math.max(0, Math.min(drawerPage, pages.length - 1));

    track.innerHTML = pages.map((pageApps, pIdx) => `
        <div class="app-grid-page" data-page="${pIdx}">
            ${pageApps.length ? pageApps.map(app => ConstructSquircleIconHtml(app, {
                removable: !app.system,
                justInstalled: app.id === justInstalledId,
                badgeHtml: app.id === "market" && getPendingUpdates().length > 0 ? `<span class="icon-badge">${getPendingUpdates().length}</span>` : ""
            })).join("") : `<div class="empty-drawer-note">No apps match “${drawerSearch}” · <button class="link-btn" id="EmptySearchMarketBtn">Search Frontier Market →</button></div>`}
        </div>`).join("");
    track.style.transition = "transform 0.38s cubic-bezier(0.22,1,0.36,1)";
    track.style.transform = `translateX(${-drawerPage * 100}%)`;
    viewport.dataset.pages = pages.length;

    el("DrawerPageDots").innerHTML = q ? "" : pages.map((_, i) => `<button class="${i === drawerPage ? "active" : ""}" data-dot="${i}" aria-label="Page ${i + 1}"></button>`).join("");
    el("DrawerStorageLabel").textContent = `${allApps.length} apps installed (${SystemApps.length} system + ${installedStore.size} Market) · 118.4 GB free`;

    track.querySelectorAll("[data-dot]").forEach(() => {});
    el("DrawerPageDots").querySelectorAll("[data-dot]").forEach(b => { b.onclick = () => goToDrawerPage(+b.dataset.dot); });
    const emptyBtn = el("EmptySearchMarketBtn");
    if (emptyBtn) emptyBtn.onclick = () => { marketSearch = drawerSearch; el("MarketSearchInput").value = marketSearch; showMarket("discover"); };

    // Icon interactions: click / long-press edit / drag-reorder / uninstall
    track.querySelectorAll(".app-icon-wrap").forEach(node => {
        const appId = node.dataset.appId;
        const app = AllAppsById.get(appId);
        let pressTimer = null;
        let longPressed = false;

        node.draggable = drawerEditing;
        node.addEventListener("pointerdown", () => {
            longPressed = false;
            if (!drawerEditing && !app.system) {
                pressTimer = setTimeout(() => {
                    longPressed = true;
                    setDrawerEditing(true);
                }, 620);
            } else if (!drawerEditing) {
                pressTimer = setTimeout(() => {
                    longPressed = true;
                    setDrawerEditing(true);
                }, 750);
            }
        });
        const cancelPress = () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } };
        node.addEventListener("pointerup", cancelPress);
        node.addEventListener("pointerleave", cancelPress);
        node.addEventListener("pointercancel", cancelPress);

        node.addEventListener("click", (e) => {
            if (longPressed || viewport.dataset.swiped === "1") { e.preventDefault(); return; }
            if (drawerEditing) return;
            openApp(appId);
        });

        node.addEventListener("dragstart", (e) => {
            if (!drawerEditing) { e.preventDefault(); return; }
            e.dataTransfer.setData("text/plain", appId);
            e.dataTransfer.effectAllowed = "move";
        });
        node.addEventListener("dragover", (e) => {
            if (!drawerEditing) return;
            e.preventDefault();
            node.classList.add("drag-over");
        });
        node.addEventListener("dragleave", () => node.classList.remove("drag-over"));
        node.addEventListener("drop", (e) => {
            if (!drawerEditing) return;
            e.preventDefault();
            node.classList.remove("drag-over");
            const srcId = e.dataTransfer.getData("text/plain");
            if (!srcId || srcId === appId) return;
            const from = launcherOrder.indexOf(srcId);
            const to = launcherOrder.indexOf(appId);
            if (from < 0 || to < 0) return;
            launcherOrder.splice(from, 1);
            launcherOrder.splice(to, 0, srcId);
            savePreferences();
            renderDrawer();
        });
    });

    track.querySelectorAll("[data-uninstall]").forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            uninstallApp(btn.dataset.uninstall);
        });
    });

    if (justInstalledId) {
        const idx = launcherOrder.indexOf(justInstalledId);
        if (!q && idx >= 0) {
            const targetPage = Math.floor(idx / AppsPerDrawerPage);
            if (targetPage !== drawerPage) {
                drawerPage = targetPage;
                track.style.transform = `translateX(${-drawerPage * 100}%)`;
                renderDrawer();
                return;
            }
        }
        setTimeout(() => {
            justInstalledId = null;
            track.querySelectorAll(".just-installed").forEach(n => n.classList.remove("just-installed"));
        }, 2200);
    }
}

function goToDrawerPage(p) {
    const total = +(el("AppGridViewport").dataset.pages || 1);
    drawerPage = Math.max(0, Math.min(total - 1, p));
    el("AppGridTrack").style.transform = `translateX(${-drawerPage * 100}%)`;
    el("DrawerPageDots").querySelectorAll("[data-dot]").forEach((b, i) => b.classList.toggle("active", i === drawerPage));
}

function setDrawerEditing(on) {
    drawerEditing = on;
    renderDrawer();
}

function bindDrawerSwipe() {
    const viewport = el("AppGridViewport");
    const track = el("AppGridTrack");
    let startX = null, startY = null, basePage = 0, draggingSwipe = false;
    viewport.addEventListener("pointerdown", (e) => {
        if (drawerEditing || e.target.closest("input,button.hmi-btn")) return;
        startX = e.clientX; startY = e.clientY; basePage = drawerPage; draggingSwipe = false;
        viewport.dataset.swiped = "0";
    });
    viewport.addEventListener("pointermove", (e) => {
        if (startX == null) return;
        const dx = e.clientX - startX, dy = e.clientY - startY;
        if (!draggingSwipe && Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            draggingSwipe = true;
            track.style.transition = "none";
        }
        if (draggingSwipe) {
            const pct = (dx / Math.max(1, viewport.clientWidth)) * 100;
            track.style.transform = `translateX(${-basePage * 100 + pct}%)`;
        }
    });
    const finish = (e) => {
        if (startX == null) return;
        const dx = e.clientX - startX;
        if (draggingSwipe) {
            viewport.dataset.swiped = "1";
            setTimeout(() => { viewport.dataset.swiped = "0"; }, 80);
            track.style.transition = "transform 0.32s cubic-bezier(0.22,1,0.36,1)";
            if (dx < -55) goToDrawerPage(basePage + 1);
            else if (dx > 55) goToDrawerPage(basePage - 1);
            else goToDrawerPage(basePage);
        }
        startX = null; draggingSwipe = false;
    };
    viewport.addEventListener("pointerup", finish);
    viewport.addEventListener("pointercancel", () => { if (draggingSwipe) goToDrawerPage(basePage); startX = null; draggingSwipe = false; });
}

// ── Frontier Market (App Store) ──────────────────────────────────────────────
function installButtonHtml(app) {
    const dl = installing.get(app.id);
    if (dl) {
        const r = 8, circ = 2 * Math.PI * r;
        const off = circ * (1 - dl.progress);
        return `<button class="install-btn downloading" data-install-btn="${app.id}" title="Downloading…">
            <svg class="progress-ring-svg" viewBox="0 0 20 20"><circle class="ring-bg" cx="10" cy="10" r="${r}"/><circle class="ring-fg" cx="10" cy="10" r="${r}" stroke-dasharray="${circ}" stroke-dashoffset="${off}"/></svg>
            <span class="dl-pct">${Math.round(dl.progress * 100)}%</span>
        </button>`;
    }
    if (installedStore.has(app.id)) {
        return `<button class="install-btn installed" data-open-installed="${app.id}">OPEN</button>`;
    }
    return `<button class="install-btn" data-install-btn="${app.id}">GET${hasPendingUpdate(app) ? '<span class="update-dot"></span>' : ""}</button>`;
}

function updateInstallButtons(id) {
    const app = AllAppsById.get(id);
    if (!app) return;
    const dl = installing.get(id);
    const inlinePct = document.querySelector(`[data-update-pct="${id}"]`);
    if (inlinePct && dl) inlinePct.textContent = `${Math.round(dl.progress * 100)}%`;
    document.querySelectorAll(`[data-install-btn="${id}"]`).forEach(btn => {
        if (dl) {
            const ring = btn.querySelector(".ring-fg");
            const pct = btn.querySelector(".dl-pct");
            if (ring && pct) {
                const circ = 2 * Math.PI * 8;
                ring.setAttribute("stroke-dashoffset", String(circ * (1 - dl.progress)));
                pct.textContent = `${Math.round(dl.progress * 100)}%`;
            } else {
                btn.outerHTML = installButtonHtml(app);
                bindInstallButtons();
            }
        } else {
            btn.outerHTML = installButtonHtml(app);
            bindInstallButtons();
        }
    });
}

function installApp(id) {
    const app = AllAppsById.get(id);
    if (!app || installedStore.has(id) || installing.has(id)) return;
    const duration = Math.max(1.4, Math.min(3.4, app.sizeMb / 34));
    installing.set(id, { progress: 0, duration, elapsed: 0 });
    updateInstallButtons(id);
}

function finishInstall(id) {
    const app = AllAppsById.get(id);
    installing.delete(id);
    installedStore.add(id);
    if (!launcherOrder.includes(id)) launcherOrder.push(id);
    justInstalledId = id;
    savePreferences();
    updateInstallButtons(id);
    renderDock();
    el("MarketInstalledCount").textContent = installedStore.size;
    if (currentView === "market" && marketCategory === "installed") renderMarket();
    pushNotification("fa-circle-check", `${app.name} Installed`, `Added to your Android launcher · ${app.sizeMb.toFixed(1)} MB · v${app.version}`);
    toast(`${app.shortName || app.name} installed — added to App Grid (A)`, "fa-circle-check");
}

function uninstallApp(id) {
    const app = AllAppsById.get(id);
    if (!app || app.system) return;
    installedStore.delete(id);
    launcherOrder = launcherOrder.filter(x => x !== id);
    savePreferences();
    if (currentApp?.id === id) showHome();
    if (currentView === "drawer") renderDrawer();
    if (currentView === "market") renderMarket();
    renderDock();
    el("MarketInstalledCount").textContent = installedStore.size;
    toast(`${app.shortName || app.name} uninstalled`, "fa-trash-can");
}

function bindInstallButtons() {
    document.querySelectorAll("[data-install-btn]").forEach(btn => {
        if (btn.dataset.bound === "1") return;
        btn.dataset.bound = "1";
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            installApp(btn.dataset.installBtn);
        });
    });
    document.querySelectorAll("[data-open-installed]").forEach(btn => {
        if (btn.dataset.bound === "1") return;
        btn.dataset.bound = "1";
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            openApp(btn.dataset.openInstalled);
        });
    });
}

function renderMarket() {
    document.querySelectorAll("#MarketCategories button").forEach(b => b.classList.toggle("active", b.dataset.cat === marketCategory));
    el("MarketInstalledCount").textContent = installedStore.size;
    const scroll = el("MarketScroll");
    const q = marketSearch.trim().toLowerCase();
    let list = MarketCatalog.filter(app => {
        const matchesQ = !q || app.name.toLowerCase().includes(q) || app.dev.toLowerCase().includes(q) || app.tagline.toLowerCase().includes(q) || app.category.includes(q);
        if (!matchesQ) return false;
        if (marketCategory === "discover") return true;
        if (marketCategory === "installed") return installedStore.has(app.id);
        return app.category === marketCategory;
    });

    if (marketCategory === "installed") {
        const sysRows = SystemApps.filter(a => a.id !== "market" && (!q || a.name.toLowerCase().includes(q)));
        scroll.innerHTML = `
            <div class="market-section-title">Market Apps on This Vehicle <span>${list.length} installed · auto-update over Wi-Fi</span></div>
            <div style="display:flex; flex-direction:column; gap:0.8cqh;">
                ${list.length ? list.map(app => `
                    <div class="installed-row-card">
                        ${ConstructBareSquircleHtml(app)}
                        <div class="installed-row-meta"><strong>${app.name}</strong><span>v${app.version} · ${app.sizeMb.toFixed(1)} MB · ${app.dev}</span></div>
                        <div class="installed-row-actions">
                            ${installing.get(app.id)?.isUpdate
                                ? `<button class="hmi-btn small accent-btn" disabled data-update-pct-btn="${app.id}"><i class="fa-solid fa-rotate fa-spin"></i> <span data-update-pct="${app.id}">${Math.round(installing.get(app.id).progress * 100)}%</span></button>`
                                : hasPendingUpdate(app)
                                    ? `<button class="hmi-btn small accent-btn" data-update-app="${app.id}"><i class="fa-solid fa-cloud-arrow-down"></i> Update</button>`
                                    : `<span style="font-size:0.8cqw; color:var(--ok); padding:0 0.4cqw;"><i class="fa-solid fa-check"></i> Latest</span>`}
                            <button class="hmi-btn small" data-open-installed="${app.id}">Open</button>
                            <button class="hmi-btn small danger" data-remove-app="${app.id}">Uninstall</button>
                        </div>
                    </div>`).join("") : `<div class="control-card" style="text-align:center; color:var(--text-dim);">No Market apps installed yet. Discover driving, telemetry and parked-game apps below.</div>`}
            </div>
            <div class="market-section-title" style="margin-top:2.2cqh;">Built-In Frontier OS Apps <span>${sysRows.length} system apps · cannot be removed</span></div>
            <div class="store-grid">
                ${sysRows.slice(0, 6).map(app => `
                    <div class="store-card" data-launch="${app.id}">
                        <div class="store-card-top">${ConstructBareSquircleHtml(app)}<div class="store-card-meta"><h3>${app.name}</h3><div class="store-card-dev">Frontier OS · System</div></div></div>
                        <div class="store-card-foot"><span class="store-size">Built-in</span><button class="install-btn installed" data-open-installed="${app.id}">OPEN</button></div>
                    </div>`).join("")}
            </div>`;
        scroll.querySelectorAll("[data-remove-app]").forEach(b => { b.onclick = () => uninstallApp(b.dataset.removeApp); });
        scroll.querySelectorAll("[data-update-app]").forEach(b => { b.onclick = () => { uninstallSilentVersion(b.dataset.updateApp); installApp(b.dataset.updateApp); }; });
        bindInstallButtons();
        return;
    }

    const featured = MarketCatalog.find(a => a.featured) || MarketCatalog[0];
    const showHero = marketCategory === "discover" && !q;
    const editorsPicks = MarketCatalog.filter(a => a.id !== featured.id).sort((a, b) => b.rating - a.rating).slice(0, 3);
    scroll.innerHTML = `
        ${showHero ? `
        <div class="market-hero" data-detail="${featured.id}">
            <div class="market-hero-icon">${ConstructBareSquircleHtml(featured)}</div>
            <div class="market-hero-copy">
                <div class="hero-kicker">EDITOR'S CHOICE · FRONTIER MOTORSPORT</div>
                <h2>${featured.name}</h2>
                <p>${featured.tagline}</p>
                <div class="hero-meta">
                    ${installButtonHtml(featured)}
                    <span><i class="fa-solid fa-star"></i> ${featured.rating} (${featured.ratingCount})</span>
                    <span>${featured.sizeMb.toFixed(1)} MB · Free</span>
                </div>
            </div>
        </div>
        <div class="market-section-title">Top Rated for Your ControlVehicle <span>Verified for 16:9 center stack &amp; Parked safety</span></div>
        <div class="store-grid">
            ${editorsPicks.map(app => storeCardHtml(app)).join("")}
        </div>
        <div class="market-section-title">All Automotive Apps <span>${MarketCatalog.length} apps · Driving, EV, Media &amp; Parked Games</span></div>` : `
        <div class="market-section-title" style="margin-top:0.4cqh;">${q ? `Results for “${marketSearch}”` : categoryLabel(marketCategory)} <span>${list.length} app${list.length === 1 ? "" : "s"}</span></div>`}
        <div class="store-grid">
            ${list.length ? list.map(app => storeCardHtml(app)).join("") : `<div class="control-card" style="grid-column:1/-1; text-align:center; color:var(--text-dim);">No apps found. Try “off-road”, “charge”, “radar”, “audio” or “games”.</div>`}
        </div>`;

    scroll.querySelectorAll("[data-detail]").forEach(card => {
        card.addEventListener("click", (e) => {
            if (e.target.closest("button")) return;
            openMarketDetail(card.dataset.detail);
        });
    });
    bindInstallButtons();
}

function uninstallSilentVersion(id) {
    const dl = installing.get(id);
    if (!dl) installing.set(id, { progress: 0, duration: 1.2, elapsed: 0, isUpdate: true });
    updateInstallButtons(id);
    refreshUpdateBadges();
    if (currentView === "market" && marketCategory === "installed") renderMarket();
}

function categoryLabel(cat) {
    return { driving: "Driving & Navigation", media: "Media & Audio", vehicle: "Vehicle & EV", games: "Parked Games", discover: "Discover" }[cat] || "Apps";
}

function storeCardHtml(app) {
    return `
        <div class="store-card" data-detail="${app.id}">
            <div class="store-card-top">
                ${ConstructBareSquircleHtml(app)}
                <div class="store-card-meta">
                    <h3>${app.name}</h3>
                    <div class="store-card-dev">${app.dev}</div>
                </div>
            </div>
            <div class="store-card-desc">${app.tagline}</div>
            <div class="store-card-foot">
                <span class="store-rating"><i class="fa-solid fa-star"></i> ${app.rating} <span class="store-size">· ${app.sizeMb.toFixed(0)} MB</span></span>
                ${installButtonHtml(app)}
            </div>
        </div>`;
}

function openMarketDetail(id) {
    const app = AllAppsById.get(id);
    if (!app) return;
    detailAppId = id;
    el("AppDetailCard").innerHTML = `
        <button class="icon-close detail-close" id="DetailCloseBtn"><i class="fa-solid fa-xmark"></i></button>
        <div class="detail-head">
            ${ConstructBareSquircleHtml(app)}
            <div class="detail-title-block">
                <h2>${app.name}</h2>
                <div class="detail-dev">${app.dev}</div>
                <div class="detail-sub">v${app.version} · ${categoryLabel(app.category)} · Designed for Frontier 16:9 Center Stack</div>
            </div>
            <div class="detail-action-col">
                ${installButtonHtml(app)}
                <span>${app.sizeMb.toFixed(1)} MB · Free</span>
            </div>
        </div>
        <div class="detail-stats">
            <div class="detail-stat"><strong>${app.rating}<i class="fa-solid fa-star"></i></strong><span>${app.ratingCount} RATINGS</span></div>
            <div class="detail-stat"><strong>${app.downloads}</strong><span>DOWNLOADS</span></div>
            <div class="detail-stat"><strong>4+</strong><span>AGE · PARKED SAFE</span></div>
            <div class="detail-stat"><strong>${app.sizeMb.toFixed(0)} MB</strong><span>SIZE</span></div>
        </div>
        <div class="detail-shots">
            ${app.shots.map(s => `<div class="detail-shot" style="--shot-bg:${s.bg}"><i class="fa-solid ${s.icon}"></i><span>${s.label}</span></div>`).join("")}
        </div>
        <div class="app-section-lbl">ABOUT THIS APP <span>What's new in ${app.version}</span></div>
        <p class="detail-desc">${app.description}</p>
        <div class="app-section-lbl" style="margin-top:1.6cqh;">VEHICLE PERMISSIONS <span>Reviewed by Frontier Automotive Safety</span></div>
        <div class="detail-perms">
            ${app.permissions.map(p => `<span class="perm-chip"><i class="fa-solid fa-shield-halved" style="color:var(--ok)"></i> ${p}</span>`).join("")}
        </div>
        ${installedStore.has(id) ? `<div style="display:flex; justify-content:flex-end; margin-top:1.8cqh;"><button class="hmi-btn danger small" id="DetailUninstallBtn"><i class="fa-solid fa-trash-can"></i> Uninstall &amp; Remove Icon</button></div>` : ""}`;
    el("AppDetailModal").classList.add("open");
    el("DetailCloseBtn").onclick = closeDetailModal;
    const un = el("DetailUninstallBtn");
    if (un) un.onclick = () => { closeDetailModal(); uninstallApp(id); };
    bindInstallButtons();
}

function closeDetailModal() {
    detailAppId = null;
    el("AppDetailModal").classList.remove("open");
}

// ── Quick Icons & Bottom Dock ────────────────────────────────────────────────
function renderHomeQuickIcons() {
    const quickIds = ["navigation", "vehicle", "cameras", "theme"];
    el("HomeQuickIcons").innerHTML = quickIds.map(id => ConstructSquircleIconHtml(AllAppsById.get(id), { extraClass: "small" })).join("");
    el("HomeQuickIcons").querySelectorAll(".app-icon-wrap").forEach(n => { n.onclick = () => openApp(n.dataset.appId); });
}

function renderDock() {
    const dockIds = ["navigation", "media", "vehicle", "cameras", "market"];
    const updates = getPendingUpdates().length;
    refreshUpdateBadges();
    const isHome = currentView === "home";
    el("DockIcons").innerHTML = `
        <button class="dock-home-btn ${isHome ? "active" : ""}" id="DockHomeBtn" title="Home (H)"><i class="fa-solid fa-house"></i></button>
        <button class="dock-home-btn ${currentView === "drawer" ? "active" : ""}" id="DockGridBtn" title="All Apps (A)"><i class="fa-solid fa-grip"></i></button>
        <button class="dock-home-btn ${wallpaperStudioOpen ? "active" : ""}" id="DockWallpaperBtn" title="Particle Wallpapers (W)"><i class="fa-solid fa-wand-magic-sparkles"></i></button>
        ${dockIds.map(id => {
            const app = AllAppsById.get(id);
            const active = (id === "market" && currentView === "market") || (currentView === "app" && currentApp?.id === id);
            const badge = id === "market" && updates > 0 ? `<span class="icon-badge">${updates}</span>` : "";
            return ConstructSquircleIconHtml(app, { extraClass: `dock-size ${active ? "active-app" : ""}`, badgeHtml: badge });
        }).join("")}`;
    el("DockHomeBtn").onclick = showHome;
    el("DockGridBtn").onclick = showDrawer;
    el("DockWallpaperBtn").onclick = toggleWallpaperStudio;
    el("DockIcons").querySelectorAll(".app-icon-wrap").forEach(n => { n.onclick = () => openApp(n.dataset.appId); });
}

// ── Actions Bridge passed into hosted app sheets ─────────────────────────────
const actions = {
    toast,
    closeApp: showHome,
    openApp,
    openMarket: showMarket,
    openMarketDetail,
    setDriveMode,
    syncVehicleFromHmi,
    syncHomeRenderSeg,
    syncHomeNav,
    syncHomeMedia,
    mediaControl,
    selectTrack,
    adjustClimate,
    updateDock,
    setGear,
    savePreferences,
    setAccent(key) {
        if (!AccentThemes[key]) return;
        hmi.accentKey = key;
        applyAccentTheme();
        toast(`${AccentThemes[key].label} applied across HMI & 3D calipers`, "fa-droplet");
    },
    setUnits(u) {
        hmi.units = u;
        updateDock();
        savePreferences();
    },
    openWallpapers: openWallpaperStudio,
    setWallpaper: (id, opts) => setWallpaper(id, opts),
    getWallpaperPrefs: () => ({ ...hmi.wallpaper }),
    getWallpaperPreview: (id) => wallpapers.getPreviewDataUrl(id, { width: 320, height: 180 }),
    resetAll() {
        try { localStorage.removeItem(StorageKey); } catch { /* noop */ }
        installedStore = new Set();
        updatedApps = new Set();
        launcherOrder = [...DefaultLauncherOrder];
        hmi.accentKey = "amber";
        hmi.wallpaper = { ...XParticleWallpaperDefaults };
        wallpapers.clearPreviewCache();
        applyAccentTheme();
        applyWallpaperPreferences({ persist: false });
        renderMarket();
        renderDock();
        showHome();
        toast("Launcher layout & installed Market apps reset to factory defaults", "fa-rotate-left");
    }
};

// ── XParticle Wallpaper Studio & Persistence ────────────────────────────────
function fillRangeControl(input) {
    if (!input) return;
    const min = parseFloat(input.min || "0"), max = parseFloat(input.max || "100");
    const v = parseFloat(input.value);
    input.style.setProperty("--fill", `${((v - min) / (max - min)) * 100}%`);
}

function applyWallpaperPreferences({ persist = true } = {}) {
    hmi.wallpaper = SanitizeWallpaperPrefs(hmi.wallpaper);
    wallpapers.applyPreferences(hmi.wallpaper);
    wallpapers.setAccent(hmi.accent);
    const entry = GetXParticleWallpaper(hmi.wallpaper.id);
    const active = entry.mode > 0;
    if (!active && homeImmersive) setHomeImmersive(false);
    screenEl.classList.toggle("has-wallpaper", active);
    el("HomeWallpaperName").textContent = entry.name;
    const dot = el("HomeWallpaperDot");
    dot.style.setProperty("--c1", entry.colors[0]);
    dot.style.setProperty("--c2", entry.colors[1]);
    dot.style.setProperty("--c3", entry.colors[2]);
    el("WbWallpaperChip").textContent = active ? entry.name : "Wallpaper Off";
    el("WbWallpaperChip").title = active ? `${entry.name} — ${entry.tagline} (Key: W)` : "Particle wallpapers paused (Key: W)";
    if (wallpaperStudioOpen) {
        syncWallpaperStudioControls();
        updateWallpaperStage();
        markWallpaperCardsActive();
    }
    if (persist) savePreferences();
}

function setWallpaper(id, { announce = true } = {}) {
    const entry = GetXParticleWallpaper(id);
    const changed = hmi.wallpaper.id !== entry.id;
    hmi.wallpaper.id = entry.id;
    applyWallpaperPreferences();
    if (changed && announce) {
        toast(entry.mode > 0 ? `Wallpaper: ${entry.name} · ${wallpapers.activeParticleCount.toLocaleString()} GPU particles` : "Particle wallpaper paused — Midnight Glass", entry.icon);
    }
}

function cycleWallpaper(dir = 1, { announce = true } = {}) {
    const list = XParticleWallpaperCatalog;
    const idx = Math.max(0, list.findIndex(w => w.id === hmi.wallpaper.id));
    const next = list[(idx + dir + list.length) % list.length];
    setWallpaper(next.id, { announce });
}

function shuffleWallpaper() {
    const animated = XParticleWallpaperCatalog.filter(w => w.mode > 0 && w.id !== hmi.wallpaper.id);
    const pick = animated[Math.floor(Math.random() * animated.length)] || XParticleWallpaperCatalog[1];
    setWallpaper(pick.id);
}

function setHomeImmersive(on) {
    if (on && GetXParticleWallpaper(hmi.wallpaper.id).mode === 0) {
        openWallpaperStudio();
        toast("Choose an XParticle scene for immersive wallpaper view", "fa-wand-magic-sparkles");
        return;
    }
    homeImmersive = !!on;
    screenEl.classList.toggle("home-immersive", homeImmersive);
    el("HomeImmersiveBtn").classList.toggle("active", homeImmersive);
}

function updateWallpaperStage() {
    const entry = GetXParticleWallpaper(hmi.wallpaper.id);
    el("WpStageName").textContent = entry.name;
    el("WpStageTagline").textContent = entry.tagline;
    el("WpStageRef").textContent = entry.ref ? `REF ${entry.ref.toUpperCase()}` : entry.mode > 0 ? entry.family.toUpperCase() : "";
    const kind = wallpapers.software ? "WebGL2 · SW" : "WebGL2 · GPU";
    el("WpEngineInfo").textContent = `${kind} · ${wallpapers.activeParticleCount.toLocaleString()} / ${wallpapers.maxParticles.toLocaleString()} particles`;
}

function syncWallpaperStudioControls() {
    const wp = hmi.wallpaper;
    const bindings = [
        ["WpSpeedSlider", "WpSpeedVal", Math.round(wp.speed * 100)],
        ["WpIntensitySlider", "WpIntensityVal", Math.round(wp.intensity * 100)],
        ["WpBokehSlider", "WpBokehVal", Math.round(wp.bokeh * 100)],
        ["WpDensitySlider", "WpDensityVal", Math.round(wp.density * 100)]
    ];
    for (const [sliderId, lblId, val] of bindings) {
        const sl = el(sliderId);
        sl.value = String(val);
        fillRangeControl(sl);
        el(lblId).textContent = `${val}%`;
    }
    document.querySelectorAll("[data-wp-toggle]").forEach(btn => {
        btn.classList.toggle("active", !!wp[btn.dataset.wpToggle]);
    });
}

function markWallpaperCardsActive() {
    document.querySelectorAll("#WpGrid [data-wp-id]").forEach(card => {
        card.classList.toggle("active", card.dataset.wpId === hmi.wallpaper.id);
    });
}

function renderWallpaperStudioGrid() {
    const families = ["All", "Organic", "Fluid", "Fiber", "Vortex", "Reactive", "Minimal"];
    el("WpFamilyChips").innerHTML = families.map(f =>
        `<button class="${wallpaperFamilyFilter === f ? "active" : ""}" data-wp-family="${f}">${f}</button>`).join("");
    el("WpFamilyChips").querySelectorAll("[data-wp-family]").forEach(b => {
        b.onclick = () => { wallpaperFamilyFilter = b.dataset.wpFamily; renderWallpaperStudioGrid(); };
    });

    const list = XParticleWallpaperCatalog.filter(w => wallpaperFamilyFilter === "All" || w.family === wallpaperFamilyFilter);
    el("WpGrid").innerHTML = list.map(w => `
        <button class="wp-card ${hmi.wallpaper.id === w.id ? "active" : ""}" data-wp-id="${w.id}" title="${w.tagline}">
            <div class="wp-thumb" style="--wp-fallback:${w.css}">
                ${w.mode > 0 ? `<img data-wp-thumb="${w.id}" alt="${w.name} particle preview">` : `<span class="wp-off-glyph"><i class="fa-solid ${w.icon}"></i><small>Paused</small></span>`}
                <span class="wp-family-tag">${w.family}${w.ref ? ` · ${w.ref}` : ""}</span>
                <span class="wp-live-tag"><span class="rec-dot" style="background:#090909; width:5px; height:5px;"></span> LIVE</span>
            </div>
            <div class="wp-card-meta">
                <strong><i class="fa-solid ${w.icon}"></i><span>${w.name}</span></strong>
                <span class="wp-mini-dots">${w.colors.slice(0, 3).map(c => `<i style="background:${c}"></i>`).join("")}</span>
            </div>
        </button>`).join("");
    el("WpGrid").querySelectorAll("[data-wp-id]").forEach(card => {
        card.onclick = () => setWallpaper(card.dataset.wpId);
    });

    // Chunked GPU thumbnail bake keeps studio opening instant even on software WebGL
    const token = ++previewQueueToken;
    const animated = list.filter(w => w.mode > 0);
    let cursor = 0;
    const bakeChunk = () => {
        if (token !== previewQueueToken || !wallpaperStudioOpen) return;
        const end = Math.min(animated.length, cursor + 2);
        for (; cursor < end; cursor++) {
            const w = animated[cursor];
            const img = el("WpGrid").querySelector(`[data-wp-thumb="${w.id}"]`);
            if (!img || img.classList.contains("ready")) continue;
            const url = wallpapers.getPreviewDataUrl(w.id, { width: 448, height: 252 });
            if (url) {
                img.onload = () => img.classList.add("ready");
                img.src = url;
            }
        }
        if (cursor < animated.length) setTimeout(bakeChunk, 16);
    };
    setTimeout(bakeChunk, 0);
    updateWallpaperStage();
}

function openWallpaperStudio() {
    if (wallpaperStudioOpen) return;
    closeDetailModal();
    el("NotificationShade").classList.remove("open");
    setHomeImmersive(false);
    wallpaperStudioOpen = true;
    const studio = el("WallpaperStudio");
    studio.classList.add("open");
    studio.classList.remove("immersive");
    studio.setAttribute("aria-hidden", "false");
    screenEl.classList.add("wallpaper-studio-open");
    el("DockWallpaperBtn")?.classList.add("active");
    syncWallpaperStudioControls();
    updateWallpaperStage();
    renderWallpaperStudioGrid();
}

function closeWallpaperStudio() {
    if (!wallpaperStudioOpen) return;
    wallpaperStudioOpen = false;
    ++previewQueueToken;
    const studio = el("WallpaperStudio");
    studio.classList.remove("open", "immersive");
    studio.setAttribute("aria-hidden", "true");
    screenEl.classList.remove("wallpaper-studio-open");
    el("DockWallpaperBtn")?.classList.remove("active");
}

function toggleWallpaperStudio() {
    if (wallpaperStudioOpen) closeWallpaperStudio();
    else openWallpaperStudio();
}

function toggleStudioImmersive() {
    if (!wallpaperStudioOpen) return;
    el("WallpaperStudio").classList.toggle("immersive");
}

function bindWallpaperStudioEvents() {
    el("HomeWallpaperBtn").onclick = openWallpaperStudio;
    el("DrawerWallpaperBtn").onclick = openWallpaperStudio;
    el("WbWallpaperChip").onclick = openWallpaperStudio;
    el("HomeImmersiveBtn").onclick = () => setHomeImmersive(!homeImmersive);
    el("HomeImmersiveExitBtn").onclick = () => setHomeImmersive(false);
    el("WpCloseBtn").onclick = closeWallpaperStudio;
    el("WpPrevBtn").onclick = () => cycleWallpaper(-1);
    el("WpNextBtn").onclick = () => cycleWallpaper(1);
    el("WpShuffleBtn").onclick = shuffleWallpaper;
    el("WpImmersiveBtn").onclick = toggleStudioImmersive;
    el("WpImmersiveExitBtn").onclick = toggleStudioImmersive;
    el("WpViewHomeBtn").onclick = () => { showHome(); if (GetXParticleWallpaper(hmi.wallpaper.id).mode > 0) setHomeImmersive(true); };
    el("WpResetBtn").onclick = () => {
        hmi.wallpaper = { ...XParticleWallpaperDefaults };
        wallpapers.clearPreviewCache();
        applyWallpaperPreferences();
        renderWallpaperStudioGrid();
        toast("XParticle wallpaper tuning restored to defaults", "fa-rotate-left");
    };

    const sliders = [
        ["WpSpeedSlider", "WpSpeedVal", "speed"],
        ["WpIntensitySlider", "WpIntensityVal", "intensity"],
        ["WpBokehSlider", "WpBokehVal", "bokeh"],
        ["WpDensitySlider", "WpDensityVal", "density"]
    ];
    for (const [sliderId, lblId, key] of sliders) {
        const sl = el(sliderId);
        sl.addEventListener("input", () => {
            const val = +sl.value;
            hmi.wallpaper[key] = val / 100;
            el(lblId).textContent = `${val}%`;
            fillRangeControl(sl);
            applyWallpaperPreferences();
        });
    }
    document.querySelectorAll("[data-wp-toggle]").forEach(btn => {
        btn.onclick = () => {
            const key = btn.dataset.wpToggle;
            hmi.wallpaper[key] = !hmi.wallpaper[key];
            if (key === "accentSync") {
                wallpapers.clearPreviewCache();
                applyWallpaperPreferences();
                renderWallpaperStudioGrid();
            } else {
                applyWallpaperPreferences();
            }
        };
    });

    screenEl.addEventListener("pointermove", (e) => {
        const r = screenEl.getBoundingClientRect();
        if (!r.width || !r.height) return;
        wallpapers.setPointer(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    });
    screenEl.addEventListener("pointerleave", () => wallpapers.setPointer(0, 0));
}

// ── Static UI Wiring ─────────────────────────────────────────────────────────
function bindShellEvents() {
    document.querySelectorAll("[data-launch]").forEach(node => {
        if (node.closest("#MarketScroll")) return;
        node.addEventListener("click", (e) => {
            if (e.target.closest("[data-media]")) return;
            openApp(node.dataset.launch);
        });
    });
    document.querySelectorAll("[data-media]").forEach(btn => {
        if (btn.closest("#AppSheetBody")) return;
        btn.addEventListener("click", (e) => { e.stopPropagation(); mediaControl(btn.dataset.media); });
    });
    document.querySelectorAll("[data-climate]").forEach(btn => {
        btn.addEventListener("click", () => adjustClimate(btn.dataset.climate, +btn.dataset.delta));
    });
    document.querySelectorAll("#HomeDriveSeg button").forEach(b => { b.onclick = () => setDriveMode(b.dataset.mode); });
    document.querySelectorAll("#HomeRenderSeg button").forEach(b => { b.onclick = () => setRenderMode(b.dataset.render); });

    el("HomeOpenDrawerBtn").onclick = showDrawer;
    el("DrawerCloseBtn").onclick = showHome;
    el("DrawerMarketBtn").onclick = () => showMarket("discover");
    el("DrawerEditBtn").onclick = () => setDrawerEditing(!drawerEditing);
    el("DrawerResetBtn").onclick = () => {
        launcherOrder = [...DefaultLauncherOrder];
        for (const id of installedStore) if (!launcherOrder.includes(id)) launcherOrder.push(id);
        savePreferences();
        renderDrawer();
        toast("Default launcher icon order restored", "fa-grip");
    };
    el("DrawerSearchInput").addEventListener("input", (e) => { drawerSearch = e.target.value; drawerPage = 0; renderDrawer(); });

    document.querySelectorAll("#MarketCategories button").forEach(b => { b.onclick = () => { marketCategory = b.dataset.cat; renderMarket(); }; });
    el("MarketCloseBtn").onclick = showHome;
    el("MarketSearchInput").addEventListener("input", (e) => { marketSearch = e.target.value; renderMarket(); });
    el("AutoUpdateToggle").onclick = (e) => { e.currentTarget.classList.toggle("active"); toast(e.currentTarget.classList.contains("active") ? "Auto-update over Wi-Fi enabled" : "Auto-update paused", "fa-rotate"); };
    el("MarketUpdateAllBtn").onclick = () => {
        const updatable = getPendingUpdates();
        if (!updatable.length) {
            const anyInstalled = MarketCatalog.some(a => installedStore.has(a.id));
            toast(anyInstalled ? "All installed Market apps are up to date" : "Install Dashcam, Charge Plan or Radar to receive parked updates", "fa-cloud-arrow-down");
            showMarket(anyInstalled ? "installed" : "discover");
            return;
        }
        updatable.forEach(a => { installing.set(a.id, { progress: 0, duration: 1.5, elapsed: 0, isUpdate: true }); updateInstallButtons(a.id); });
        refreshUpdateBadges();
        renderDock();
        if (currentView === "market" && marketCategory === "installed") renderMarket();
        toast(`Updating ${updatable.length} installed app(s) over Wi-Fi…`, "fa-cloud-arrow-down");
    };
    el("AppDetailModal").addEventListener("click", (e) => { if (e.target === el("AppDetailModal")) closeDetailModal(); });

    el("NotificationBtn").onclick = (e) => { e.stopPropagation(); el("NotificationShade").classList.toggle("open"); };
    el("ClearNotifsBtn").onclick = () => { notifications.length = 0; renderNotifications(); };
    el("StatusClockBtn").onclick = () => openApp("clock");
    el("StatusRangeBtn").onclick = () => openApp("energy");
    el("StatusWeatherBtn").onclick = () => openApp("weather");
    el("ProfileBtn").onclick = () => openApp("settings");

    el("DockSeatLeft").onclick = () => { hmi.seatHeatLeft = (hmi.seatHeatLeft + 1) % 4; updateDock(); };
    el("DockFanBtn").onclick = () => { hmi.fanLevel = (hmi.fanLevel % 5) + 1; updateDock(); };
    el("DockDefrostBtn").onclick = () => { hmi.defrost = !hmi.defrost; updateDock(); toast(hmi.defrost ? "Front windshield defrost MAX" : "Front defrost off", "fa-wind"); };
    el("DockAcBtn").onclick = () => { hmi.acAuto = !hmi.acAuto; updateDock(); };

    window.addEventListener("keydown", (e) => {
        const typing = ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName);
        if (e.key === "Escape") {
            if (typing) { document.activeElement.blur(); return; }
            if (wallpaperStudioOpen) {
                if (el("WallpaperStudio").classList.contains("immersive")) toggleStudioImmersive();
                else closeWallpaperStudio();
                return;
            }
            if (homeImmersive) { setHomeImmersive(false); return; }
            if (detailAppId) { closeDetailModal(); return; }
            if (el("NotificationShade").classList.contains("open")) { el("NotificationShade").classList.remove("open"); return; }
            if (currentView !== "home") { showHome(); return; }
            return;
        }
        if (typing) return;
        const k = e.key.toLowerCase();
        if (k === "a") { e.preventDefault(); showDrawer(); }
        else if (k === "m") { e.preventDefault(); showMarket("discover"); }
        else if (k === "h") { e.preventDefault(); showHome(); }
        else if (k === "w") { e.preventDefault(); toggleWallpaperStudio(); }
        else if (k === "n") { e.preventDefault(); cycleWallpaper(e.shiftKey ? -1 : 1); }
        else if (k === "f") { e.preventDefault(); if (wallpaperStudioOpen) toggleStudioImmersive(); else if (currentView === "home") setHomeImmersive(!homeImmersive); }
        else if (wallpaperStudioOpen && e.key === "ArrowRight") { e.preventDefault(); cycleWallpaper(1); }
        else if (wallpaperStudioOpen && e.key === "ArrowLeft") { e.preventDefault(); cycleWallpaper(-1); }
        else if (k === " " && currentView === "home" && !wallpaperStudioOpen) { e.preventDefault(); mediaControl("toggle"); }
        else if (currentView === "drawer" && e.key === "ArrowRight") goToDrawerPage(drawerPage + 1);
        else if (currentView === "drawer" && e.key === "ArrowLeft") goToDrawerPage(drawerPage - 1);
    });

    bindWallpaperStudioEvents();
    window.addEventListener("hashchange", () => { if (location.hash === "#wallpapers") openWallpaperStudio(); });
    const resizeObserver = new ResizeObserver(() => { vehicle.resize(); wallpapers.resize(); });
    resizeObserver.observe(screenEl);
    bindDrawerSwipe();
}

// ── Master Animation Loop ────────────────────────────────────────────────────
let lastFrameTime = performance.now();
let homeCanvasAccumulator = 0;
let clockAccumulator = 0;

function frameLoop(now) {
    const rawDt = Math.max(0.001, (now - lastFrameTime) / 1000);
    const dt = Math.min(0.05, rawDt);
    lastFrameTime = now;
    const t = now / 1000;

    // Media playback advance
    if (hmi.media.playing) {
        hmi.media.progressSec += dt;
        const dur = MediaTracks[hmi.media.trackIndex].dur;
        if (hmi.media.progressSec >= dur) {
            if (hmi.media.repeat) hmi.media.progressSec = 0;
            else selectTrack(hmi.media.trackIndex + 1);
        }
    }

    // Market downloads
    for (const [id, dl] of [...installing.entries()]) {
        dl.elapsed += rawDt;
        dl.progress = Math.min(1, dl.elapsed / dl.duration);
        if (dl.progress >= 1) {
            if (dl.isUpdate) {
                installing.delete(id);
                updatedApps.add(id);
                const app = AllAppsById.get(id);
                savePreferences();
                updateInstallButtons(id);
                renderDock();
                if (currentView === "market" && marketCategory === "installed") renderMarket();
                if (currentView === "drawer") renderDrawer();
                pushNotification("fa-cloud-arrow-down", `${app?.name || id} Updated`, `v${app?.version || ""} · ${app?.sizeMb?.toFixed(1) || ""} MB installed over Wi-Fi`);
                toast(`${app?.shortName || id} updated to latest build`, "fa-cloud-arrow-down");
            } else {
                finishInstall(id);
            }
        } else {
            updateInstallButtons(id);
        }
    }

    const wpThrottle = wallpaperStudioOpen || currentView === "home" || currentView === "drawer"
        ? 60
        : (currentView === "app" && currentApp?.controller?.with3d ? 20 : currentView === "market" ? 30 : 40);
    wallpapers.update(rawDt, {
        playing: hmi.media.playing,
        driving: hmi.gear !== "P",
        throttleFps: wpThrottle,
        boost: wallpaperStudioOpen || homeImmersive
    });

    vehicle.update();
    currentApp?.controller?.tick(dt);

    homeCanvasAccumulator += dt;
    if (currentView === "home" && homeCanvasAccumulator > 0.045) {
        homeCanvasAccumulator = 0;
        drawWaveform(el("HomeMiniWave"), {
            time: t, playing: hmi.media.playing, accent: hmi.accent, bars: 34,
            progress: hmi.media.progressSec / MediaTracks[hmi.media.trackIndex].dur
        });
        drawNavigationMap(el("HomeNavCanvas"), {
            time: t, accent: hmi.accent, night: true, streetName: NavDestinations[hmi.navDestIndex].name
        });
        el("HomeMediaProgress").style.width = `${(hmi.media.progressSec / MediaTracks[hmi.media.trackIndex].dur) * 100}%`;

        // Compass follows 3D orbit azimuth around 117° SE baseline
        const heading = ((117 - (vehicle.orbit.az - 0.72) * (180 / Math.PI)) % 360 + 360) % 360;
        const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
        const dir = dirs[Math.round(heading / 45) % 8];
        el("HomeCompassDial").style.transform = `rotate(${-heading}deg)`;
        el("HomeHeading").textContent = `${Math.round(heading)}° ${dir}`;
        el("HomePitch").textContent = `${hmi.pitchDeg >= 0 ? "+" : ""}${hmi.pitchDeg.toFixed(1)}°`;
        el("HomeRoll").textContent = `${hmi.rollDeg >= 0 ? "+" : ""}${hmi.rollDeg.toFixed(1)}°`;
        el("HomeAltitude").textContent = hmi.altitudeM.toLocaleString();
    }

    clockAccumulator += dt;
    if (clockAccumulator > 1.0) {
        clockAccumulator = 0;
        const d = new Date();
        el("StatusTime").textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
        el("StatusDate").textContent = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    }

    requestAnimationFrame(frameLoop);
}

// ── Boot ─────────────────────────────────────────────────────────────────────
async function boot() {
    applyAccentTheme();
    applyWallpaperPreferences({ persist: false });
    renderHomeQuickIcons();
    renderDock();
    renderNotifications();
    refreshUpdateBadges();
    updateDock();
    syncHomeMedia();
    syncHomeNav();
    bindShellEvents();
    if (location.hash === "#wallpapers") openWallpaperStudio();
    const bootDate = new Date();
    el("StatusTime").textContent = bootDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    el("StatusDate").textContent = bootDate.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

    vehicle.onFps = (fps) => { el("WbFpsChip").textContent = `${fps} FPS`; };
    try {
        const gl = vehicle.renderer.getContext();
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        const rendererName = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "WebGL2";
        el("WbRendererChip").textContent = /SwiftShader/i.test(rendererName) ? "WebGL2 · SW" : "WebGL2 · GPU";
        el("WbRendererChip").title = rendererName;
    } catch { /* optional renderer info */ }

    requestAnimationFrame(frameLoop);
    try {
        const info = await vehicle.load();
        el("WbTriChip").textContent = `${info.triangles.toLocaleString()} tris`;
        syncVehicleFromHmi();
        vehicle.setViewPreset("hero");
        setTimeout(() => el("BootOverlay").classList.add("done"), 380);
    } catch (err) {
        console.error("ControlVehicle load failed:", err);
        el("BootOverlay").querySelector(".boot-sub").textContent = `Geometry load failed: ${err.message}`;
    }
}

boot();
