/*============================================================================================================================================
                                                CARMARKETAPPS.JS
============================================================================================================================================*/
// 🧩 Hosted Car HMI app surfaces: 3D side-sheet apps (Vehicle, X-Ray Cameras, Off-Road, Dashcam, Ambient, Track)
//    & full-sheet Android Automotive apps (Media, Radio, Navigation, Climate, Energy, Market-installed apps)

import { ConstructBareSquircleHtml } from "./CarMarketCatalog.js";
import { GetXParticleWallpaper } from "./XParticleWallpapers.js";
import {
    drawWaveform, drawNavigationMap, drawInclinometer, drawFrictionCircle,
    drawEnergyChart, drawRadar, drawSpectrum, drawGsensor, drawAnalogClock, PulseBreakerGame
} from "./CarMarketCanvases.js";

export const MediaTracks = [
    { title: "Freedom", artist: "Pharrell Williams", album: "Despicable Me 4 · Lossless", dur: 162 },
    { title: "Midnight City", artist: "M83", album: "Hurry Up, We're Dreaming", dur: 243 },
    { title: "Sunset Drive", artist: "KAYTRANADA", album: "Bubba · 24-bit / 96 kHz", dur: 198 },
    { title: "Jerusalema", artist: "Master KG ft. Nomcebo", album: "Gauteng Drive Mix", dur: 225 },
    { title: "Nightcall", artist: "Kavinsky", album: "OutRun", dur: 258 }
];

export const RadioPresets = [
    { freq: 94.7, name: "947 Gauteng", genre: "Hot AC · Johannesburg", rds: "947 — Joburg's Best Music Mix" },
    { freq: 95.9, name: "Kaya 95.9", genre: "Soul & Jazz · Afropolitan", rds: "Kaya 95.9 — Home of the Afropolitan" },
    { freq: 99.2, name: "YFM 99.2", genre: "Youth / Hip-Hop · Gauteng", rds: "YFM — Gauteng Youth Culture" },
    { freq: 96.4, name: "Jacaranda FM", genre: "More Music You Love", rds: "Jacaranda FM — Live traffic N1 clear" },
    { freq: 101.5, name: "Metro Classics", genre: "FM Stereo · RDS", rds: "Now playing: Freedom — Pharrell Williams" },
    { freq: 106.0, name: "Night Drive FM", genre: "Synthwave · Chill", rds: "Night Drive — Continuous Mix" }
];

export const NavDestinations = [
    { name: "Beethovenstr. 4", sub: "Street Address · Antwerpen", eta: "1 min", total: "0h : 50min · 42.6 km", arrive: "18:20", coords: "N 51.18103 · S 4.39744" },
    { name: "Kruishofstraat, Antwerpen", sub: "Saved · Favorites", eta: "4 min", total: "0h : 12min · 8.4 km", arrive: "17:42", coords: "N 51.18103 · S 4.39744" },
    { name: "OR Tambo International", sub: "Airport · Kempton Park, ZA", eta: "8 min", total: "0h : 24min · 21.8 km", arrive: "17:54", coords: "S 26.1367 · E 28.2411" },
    { name: "Hartbeespoort Dam Trailhead", sub: "Off-Road · North West, ZA", eta: "12 min", total: "1h : 18min · 78.2 km", arrive: "18:48", coords: "S 25.7395 · E 27.8609" }
];

export const AccentThemes = {
    amber: { hex: "#ff7a1a", rgb: "255, 122, 26", label: "Center-Stack Amber" },
    crimson: { hex: "#ff2d55", rgb: "255, 45, 85", label: "Cockpit Crimson" },
    cyan: { hex: "#22d3ee", rgb: "34, 211, 238", label: "Perception Cyan" },
    emerald: { hex: "#3dd68c", rgb: "61, 214, 140", label: "Frontier Emerald" },
    violet: { hex: "#a855f7", rgb: "168, 85, 247", label: "Cabin Violet" }
};

export const PaintFinishes = [
    { hex: "#1f4d43", name: "Emerald Slate" },
    { hex: "#e5e9ef", name: "Glacier Pearl" },
    { hex: "#0d0f13", name: "Obsidian Black" },
    { hex: "#4b5563", name: "Lunar Gunmetal" },
    { hex: "#8c7a5b", name: "Desert Dune" },
    { hex: "#8f1d22", name: "Canyon Red" },
    { hex: "#1d3a5f", name: "Midnight Cobalt" }
];

export const AmbientPresets = [
    { hex: "#22d3ee", name: "Glacier" }, { hex: "#ff7a1a", name: "Sunset" },
    { hex: "#a855f7", name: "Cyber Violet" }, { hex: "#ff2d55", name: "Crimson" },
    { hex: "#3dd68c", name: "Trail Green" }, { hex: "#e0f2fe", name: "Ice White" }
];

function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

function sliderFill(input) {
    const min = parseFloat(input.min || "0"), max = parseFloat(input.max || "100");
    const v = parseFloat(input.value);
    input.style.setProperty("--fill", `${((v - min) / (max - min)) * 100}%`);
}

function toggleHtml(id, active) {
    return `<button class="toggle-switch ${active ? "active" : ""}" data-toggle="${id}" aria-label="${id}"></button>`;
}

function wallpaperInlineCardHtml(actions) {
    const wp = actions.getWallpaperPrefs ? actions.getWallpaperPrefs() : { id: "koi" };
    const entry = GetXParticleWallpaper(wp.id);
    const quick = ["koi", "halo", "crest", "bloom"].map(GetXParticleWallpaper);
    return `
        <div class="app-section-lbl" style="margin-top:0;">XPARTICLE WALLPAPERS <span>GPU Flow-Field Scenes</span></div>
        <div class="wp-inline-card">
            <div class="wp-inline-thumb" id="InlineWpThumb" style="--wp-fallback:${entry.css}"></div>
            <div style="flex:1; min-width:0;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5cqw;">
                    <strong id="InlineWpName" style="font-size:0.95cqw;"><i class="fa-solid ${entry.icon} accent-text"></i> ${entry.name}</strong>
                    <button class="hmi-btn small accent-btn" id="InlineWpStudioBtn" title="Open Wallpaper Studio (W)"><i class="fa-solid fa-wand-magic-sparkles"></i> Studio</button>
                </div>
                <div class="wp-inline-quick" id="InlineWpQuick">
                    ${quick.map(q => `<button data-wp-quick="${q.id}" class="${q.id === entry.id ? "active" : ""}">${q.name}</button>`).join("")}
                </div>
            </div>
        </div>`;
}

function bindWallpaperInlineCard(bodyEl, actions) {
    const studioBtn = bodyEl.querySelector("#InlineWpStudioBtn");
    if (!studioBtn || !actions.openWallpapers) return;
    studioBtn.onclick = () => actions.openWallpapers();
    const refresh = (id) => {
        const e = GetXParticleWallpaper(id);
        bodyEl.querySelector("#InlineWpName").innerHTML = `<i class="fa-solid ${e.icon} accent-text"></i> ${e.name}`;
        bodyEl.querySelector("#InlineWpThumb").style.setProperty("--wp-fallback", e.css);
        bodyEl.querySelectorAll("[data-wp-quick]").forEach(b => b.classList.toggle("active", b.dataset.wpQuick === id));
        if (actions.getWallpaperPreview) {
            const url = actions.getWallpaperPreview(id);
            bodyEl.querySelector("#InlineWpThumb").style.backgroundImage = url ? `url("${url}")` : "none";
        }
    };
    bodyEl.querySelectorAll("[data-wp-quick]").forEach(b => {
        b.onclick = () => { actions.setWallpaper(b.dataset.wpQuick); refresh(b.dataset.wpQuick); };
    });
    const initial = actions.getWallpaperPrefs?.().id || "koi";
    setTimeout(() => { if (bodyEl.querySelector("#InlineWpThumb")) refresh(initial); }, 40);
}

function cameraPresetBar(active) {
    const items = [
        ["hero", "Front 3/4", "fa-cube"], ["top", "Top View", "fa-arrows-up-to-line"],
        ["front", "Front", "fa-video"], ["rear", "Rear", "fa-video"],
        ["side", "Side", "fa-car-side"], ["rear34", "Rear 3/4", "fa-cube"]
    ];
    return `
        <div class="glass-card" style="padding:0.8cqh 0.8cqw; display:flex; flex-direction:column; gap:0.8cqh; max-width:54cqw;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:1cqw;">
                <span style="font-size:0.74cqw; letter-spacing:0.12em; color:var(--text-muted);"><i class="fa-solid fa-camera-rotate"></i> 3D CAMERA &amp; PERCEPTION</span>
                <span id="ZoneLiveBadge" style="font-family:'Chakra Petch',monospace; font-size:0.74cqw; color:var(--accent);">LIVE · 60 HZ</span>
            </div>
            <div class="cam-preset-row">
                ${items.map(([k, lbl, ic]) => `<button class="hmi-btn small ${active === k ? "active" : ""}" data-cam="${k}"><i class="fa-solid ${ic}"></i> ${lbl}</button>`).join("")}
            </div>
        </div>
        <div id="ZoneCallouts" style="display:flex; gap:0.6cqw; flex-wrap:wrap;"></div>`;
}

function refreshZoneCallouts(hmi, extra = "") {
    const el = document.getElementById("ZoneCallouts");
    if (!el) return;
    const tags = [];
    if (hmi.hotspots.hood) tags.push(["HOOD OPEN", "#ff2d55"]);
    if (hmi.hotspots.tailgate) tags.push(["TAILGATE OPEN", "#ff2d55"]);
    if (hmi.hotspots.charge) tags.push(["CHARGE PORT OPEN", "#22d3ee"]);
    if (hmi.diffLocked) tags.push(["FRONT + REAR DIFF LOCKED", "#ff2d55"]);
    if (Math.abs(hmi.rearSteerDeg) > 0.5) tags.push([`REAR WHEEL STEERING · ${hmi.rearSteerDeg.toFixed(0)}°`, "#ff7a1a"]);
    if (extra) tags.push([extra, "#3dd68c"]);
    el.innerHTML = tags.map(([txt, col]) => `
        <span style="font-family:'Chakra Petch',monospace; font-size:0.78cqw; letter-spacing:0.08em; padding:0.55cqh 0.75cqw; border-radius:7px;
            background:rgba(8,10,14,0.82); border:1px solid ${col}66; color:${col}; backdrop-filter:blur(8px);">
            <i class="fa-solid fa-circle" style="font-size:0.45cqw; vertical-align:middle; margin-right:0.3cqw;"></i>${txt}
        </span>`).join("");
}

export function MountAppSheet(app, ctx) {
    const { hmi, vehicle, actions } = ctx;
    const headerEl = document.getElementById("AppSheetHeader");
    const bodyEl = document.getElementById("AppSheetBody");
    const zoneEl = document.getElementById("App3DZone");
    const viewEl = document.getElementById("AppView");

    headerEl.innerHTML = `
        ${ConstructBareSquircleHtml(app)}
        <div class="app-sheet-title">
            <h2>${app.name}</h2>
            <span>${app.subtitle || app.tagline || "Frontier Market App"}</span>
        </div>
        ${app.system ? "" : `<span class="perm-chip" style="border-color:rgba(61,214,140,0.3); color:#a7f3d0;"><i class="fa-solid fa-circle-check"></i> Market App</span>`}
        <button class="hmi-btn small subtle" id="AppMinimizeBtn" title="Return to Home"><i class="fa-solid fa-house"></i> Home</button>
        <button class="icon-close" id="AppCloseBtn" title="Close App (Esc)"><i class="fa-solid fa-xmark"></i></button>`;
    headerEl.querySelector("#AppCloseBtn").onclick = () => actions.closeApp();
    headerEl.querySelector("#AppMinimizeBtn").onclick = () => actions.closeApp();

    bodyEl.innerHTML = "";
    zoneEl.innerHTML = "";
    const with3d = !!app.with3d;
    if (with3d && app.id !== "cameras" && hmi.renderMode !== "solid") {
        hmi.renderMode = "solid";
        vehicle.applyBodyMode("solid");
        actions.syncHomeRenderSeg();
    }
    viewEl.classList.toggle("with-3d", with3d);
    vehicle.setViewOffsetRatio(with3d ? 0.20 : 0);

    let tickFn = null;
    let cleanupFn = null;
    let localTime = 0;

    const mount3d = (preset = "hero", extraBadge = "") => {
        zoneEl.innerHTML = cameraPresetBar(preset);
        vehicle.setViewPreset(preset);
        refreshZoneCallouts(hmi, extraBadge);
        zoneEl.querySelectorAll("[data-cam]").forEach(btn => {
            btn.onclick = () => {
                zoneEl.querySelectorAll("[data-cam]").forEach(b => b.classList.toggle("active", b === btn));
                vehicle.setViewPreset(btn.dataset.cam);
            };
        });
    };

    switch (app.id) {
        // ── 3D SIDE-SHEET APPS ────────────────────────────────────────────────
        case "vehicle": {
            mount3d("hero");
            bodyEl.innerHTML = `
                <div class="app-section-lbl">DRIVE MODE <span id="VehModeNote">Adaptive ride &amp; torque</span></div>
                <div class="seg-full" id="VehDriveSeg">
                    ${["auto", "sport", "offroad", "tow"].map(m => `<button data-mode="${m}" class="${hmi.driveMode === m ? "active" : ""}">${m.toUpperCase()}</button>`).join("")}
                </div>
                <div class="app-section-lbl">ACTIVE STEERING <span>Front + Rear Counter-Phase</span></div>
                <div class="control-card">
                    <div class="slider-row">
                        <div class="slider-head"><span>Front Wheel Steer</span><strong id="FrontSteerVal">${hmi.steerDeg}°</strong></div>
                        <input type="range" id="FrontSteerSlider" min="-32" max="32" step="1" value="${hmi.steerDeg}">
                    </div>
                    <div class="slider-row">
                        <div class="slider-head"><span>Rear Wheel Steer</span><strong id="RearSteerVal">${hmi.rearSteerDeg}°</strong></div>
                        <input type="range" id="RearSteerSlider" min="-10" max="10" step="1" value="${hmi.rearSteerDeg}">
                    </div>
                    <div class="control-row">
                        <div class="control-row-lbl"><i class="fa-solid fa-lock"></i><div>Torque Vectoring Diff<small id="DiffSub">Electronic limited-slip</small></div></div>
                        <button class="hmi-btn small ${hmi.diffLocked ? "danger" : "subtle"}" id="DiffLockBtn">${hmi.diffLocked ? "LOCKED" : "UNLOCKED"}</button>
                    </div>
                </div>
                <div class="app-section-lbl">ACCESS &amp; LATCHES <span>3D Hotspot Highlight</span></div>
                <div class="control-card">
                    ${[
                        ["hood", "fa-car", "Front Trunk / Hood", "Power frunk latch"],
                        ["tailgate", "fa-truck-pickup", "Multi-Pro Tailgate", "Drop &amp; mid-gate"],
                        ["charge", "fa-plug-circle-bolt", "Charge Port Door", "CCS2 · 350 kW"]
                    ].map(([k, ic, lbl, sub]) => `
                        <div class="control-row">
                            <div class="control-row-lbl"><i class="fa-solid ${ic}"></i><div>${lbl}<small>${sub}</small></div></div>
                            <button class="hmi-btn small ${hmi.hotspots[k] ? "accent-btn" : "subtle"}" data-hotspot="${k}">${hmi.hotspots[k] ? "OPEN" : "CLOSED"}</button>
                        </div>`).join("")}
                </div>
                <div class="app-section-lbl">AXLE TORQUE SPLIT <span id="TorqueSplitLbl">48% F / 52% R</span></div>
                <div class="control-card">
                    <div class="slider-head"><span>Front Axle</span><strong id="TorqueFVal">142 Nm</strong></div>
                    <div class="bar-meter"><span id="TorqueFBar" style="width:48%"></span></div>
                    <div class="slider-head" style="margin-top:0.9cqh;"><span>Rear Axle</span><strong id="TorqueRVal">156 Nm</strong></div>
                    <div class="bar-meter"><span id="TorqueRBar" style="width:52%"></span></div>
                </div>`;

            bodyEl.querySelectorAll("#VehDriveSeg button").forEach(b => {
                b.onclick = () => actions.setDriveMode(b.dataset.mode);
            });
            const fs = bodyEl.querySelector("#FrontSteerSlider");
            const rs = bodyEl.querySelector("#RearSteerSlider");
            [fs, rs].forEach(sliderFill);
            fs.oninput = () => {
                hmi.steerDeg = +fs.value; sliderFill(fs);
                bodyEl.querySelector("#FrontSteerVal").textContent = `${hmi.steerDeg}°`;
                actions.syncVehicleFromHmi();
            };
            rs.oninput = () => {
                hmi.rearSteerDeg = +rs.value; sliderFill(rs);
                bodyEl.querySelector("#RearSteerVal").textContent = `${hmi.rearSteerDeg}°`;
                actions.syncVehicleFromHmi();
                refreshZoneCallouts(hmi);
            };
            bodyEl.querySelector("#DiffLockBtn").onclick = (e) => {
                hmi.diffLocked = !hmi.diffLocked;
                hmi.hotspots.diff = hmi.diffLocked;
                e.currentTarget.textContent = hmi.diffLocked ? "LOCKED" : "UNLOCKED";
                e.currentTarget.className = `hmi-btn small ${hmi.diffLocked ? "danger" : "subtle"}`;
                bodyEl.querySelector("#DiffSub").textContent = hmi.diffLocked ? "Mechanical lock · 50/50 split" : "Electronic limited-slip";
                actions.toast(hmi.diffLocked ? "Front & rear differentials LOCKED" : "Differentials unlocked — torque vectoring active", "fa-lock");
                actions.syncVehicleFromHmi();
                refreshZoneCallouts(hmi);
            };
            bodyEl.querySelectorAll("[data-hotspot]").forEach(b => {
                b.onclick = () => {
                    if (hmi.valetArmed && b.dataset.hotspot === "hood") {
                        actions.toast("Frunk locked by Valet Guard — enter PIN to open", "fa-shield-halved");
                        return;
                    }
                    const k = b.dataset.hotspot;
                    hmi.hotspots[k] = !hmi.hotspots[k];
                    b.textContent = hmi.hotspots[k] ? "OPEN" : "CLOSED";
                    b.className = `hmi-btn small ${hmi.hotspots[k] ? "accent-btn" : "subtle"}`;
                    actions.syncVehicleFromHmi();
                    refreshZoneCallouts(hmi);
                };
            });
            tickFn = (dt, t) => {
                const baseF = hmi.diffLocked ? 50 : (hmi.driveMode === "sport" ? 32 : 48);
                const osc = Math.sin(t * 1.8) * 4;
                const f = hmi.diffLocked ? 50 : baseF + osc;
                bodyEl.querySelector("#TorqueFBar").style.width = `${f}%`;
                bodyEl.querySelector("#TorqueRBar").style.width = `${100 - f}%`;
                bodyEl.querySelector("#TorqueFVal").textContent = `${Math.round(f * 3.1)} Nm`;
                bodyEl.querySelector("#TorqueRVal").textContent = `${Math.round((100 - f) * 3.1)} Nm`;
                if (!hmi.diffLocked) bodyEl.querySelector("#TorqueSplitLbl").textContent = `${Math.round(f)}% F / ${Math.round(100 - f)}% R`;
            };
            break;
        }

        case "cameras":
        case "rearview": {
            const trailerMode = app.id === "rearview";
            mount3d(trailerMode ? "rear" : "top", trailerMode ? "TRAILER HITCH GUIDE ACTIVE" : "ULTRASONIC + 8 MP SURROUND");
            if (!trailerMode) hmi.ultrasonic = true;
            bodyEl.innerHTML = `
                <div class="app-section-lbl">PERCEPTION LAYER <span>GM / Rivian X-Ray</span></div>
                <div class="seg-full" id="CamBodySeg">
                    <button data-body="solid" class="${hmi.renderMode === "solid" ? "active" : ""}">SOLID</button>
                    <button data-body="xray" class="${hmi.renderMode === "xray" ? "active" : ""}">X-RAY SENSOR VIEW</button>
                </div>
                <div class="app-section-lbl">SENSOR ZONE HIGHLIGHT <span>LiDAR + Ultrasonic</span></div>
                <div class="seg-full" id="CamZoneSeg">
                    ${[["all", "ALL"], ["front", "FRONT"], ["rear", "REAR"], ["wheels", "WHEELS"]].map(([k, l]) =>
                        `<button data-zone="${k}" class="${hmi.sensorZone === k ? "active" : ""}">${l}</button>`).join("")}
                </div>
                <div class="app-section-lbl">ULTRASONIC PROXIMITY <span id="ObstacleRead">${hmi.obstacleCm} cm</span></div>
                <div class="control-card">
                    <div class="control-row">
                        <div class="control-row-lbl"><i class="fa-solid fa-satellite-dish"></i><div>Concentric Sensor Arcs<small>100 / 75 / 50 / 25 cm bands</small></div></div>
                        ${toggleHtml("ultrasonic", hmi.ultrasonic)}
                    </div>
                    <div class="slider-row">
                        <div class="slider-head"><span>Nearest Object Distance</span><strong id="ObstacleVal">${hmi.obstacleCm} cm</strong></div>
                        <input type="range" id="ObstacleSlider" min="20" max="200" step="5" value="${hmi.obstacleCm}">
                    </div>
                    ${trailerMode ? `
                    <div class="slider-row">
                        <div class="slider-head"><span>Trailer Width Guide</span><strong id="TrailerWVal">2.3 m</strong></div>
                        <input type="range" id="TrailerWSlider" min="16" max="26" step="1" value="23">
                    </div>` : ""}
                    <div class="control-row">
                        <div class="control-row-lbl"><i class="fa-solid fa-droplet"></i><div>Hydrophobic Lens Wash<small>Front, rear &amp; mirror cameras</small></div></div>
                        <button class="hmi-btn small subtle" id="LensWashBtn">Spray</button>
                    </div>
                </div>
                <div class="app-section-lbl">ACTIVE CAMERA HEALTH</div>
                <div class="telemetry-grid">
                    <div class="telemetry-box"><div class="tb-lbl">FRONT</div><div class="tb-val" style="font-size:1.1cqw; color:var(--ok);">8 MP · OK</div></div>
                    <div class="telemetry-box"><div class="tb-lbl">REAR</div><div class="tb-val" style="font-size:1.1cqw; color:var(--ok);">8 MP · OK</div></div>
                    <div class="telemetry-box"><div class="tb-lbl">LATENCY</div><div class="tb-val" style="font-size:1.1cqw;">11 <small>ms</small></div></div>
                </div>`;

            bodyEl.querySelectorAll("#CamBodySeg button").forEach(b => {
                b.onclick = () => {
                    hmi.renderMode = b.dataset.body;
                    vehicle.applyBodyMode(hmi.renderMode);
                    bodyEl.querySelectorAll("#CamBodySeg button").forEach(x => x.classList.toggle("active", x === b));
                    actions.syncHomeRenderSeg();
                };
            });
            bodyEl.querySelectorAll("#CamZoneSeg button").forEach(b => {
                b.onclick = () => {
                    hmi.sensorZone = b.dataset.zone;
                    vehicle.setSensorZone(hmi.sensorZone);
                    if (hmi.renderMode !== "xray") {
                        hmi.renderMode = "xray";
                        vehicle.applyBodyMode("xray");
                        bodyEl.querySelectorAll("#CamBodySeg button").forEach(x => x.classList.toggle("active", x.dataset.body === "xray"));
                    }
                    bodyEl.querySelectorAll("#CamZoneSeg button").forEach(x => x.classList.toggle("active", x === b));
                };
            });
            bodyEl.querySelector('[data-toggle="ultrasonic"]').onclick = (e) => {
                hmi.ultrasonic = !hmi.ultrasonic;
                e.currentTarget.classList.toggle("active", hmi.ultrasonic);
                vehicle.setUltrasonic(hmi.ultrasonic);
            };
            vehicle.setProximityCm(hmi.obstacleCm);
            const obs = bodyEl.querySelector("#ObstacleSlider");
            sliderFill(obs);
            obs.oninput = () => {
                hmi.obstacleCm = +obs.value;
                vehicle.setProximityCm(hmi.obstacleCm);
                sliderFill(obs);
                bodyEl.querySelector("#ObstacleVal").textContent = `${hmi.obstacleCm} cm`;
                bodyEl.querySelector("#ObstacleRead").textContent = `${hmi.obstacleCm} cm`;
                if (!hmi.ultrasonic) {
                    hmi.ultrasonic = true;
                    vehicle.setUltrasonic(true);
                    bodyEl.querySelector('[data-toggle="ultrasonic"]').classList.add("active");
                }
                const col = hmi.obstacleCm < 40 ? "#ff2d55" : hmi.obstacleCm < 85 ? "#ff7a1a" : "#3dd68c";
                bodyEl.querySelector("#ObstacleVal").style.color = col;
            };
            bodyEl.querySelector("#LensWashBtn").onclick = () => {
                actions.toast("Camera lens wash sprayed · 2.4 s hydrophobic clear cycle", "fa-droplet");
                hmi.airflowPreview = true;
                vehicle.setAirflow(true, 0.0);
                setTimeout(() => { if (!hmi.airflowPreview || ctx.currentAppId !== "climate") vehicle.setAirflow(false); }, 1800);
            };
            const tw = bodyEl.querySelector("#TrailerWSlider");
            if (tw) {
                sliderFill(tw);
                tw.oninput = () => { sliderFill(tw); bodyEl.querySelector("#TrailerWVal").textContent = `${(+tw.value / 10).toFixed(1)} m`; };
            }
            cleanupFn = () => {
                hmi.ultrasonic = false;
                vehicle.setUltrasonic(false);
            };
            break;
        }

        case "offroad": {
            mount3d("hero", "TRAIL ARTICULATION ACTIVE");
            hmi.driveMode = "offroad";
            actions.setDriveMode("offroad", { silent: true });
            let demoActive = true;
            bodyEl.innerHTML = `
                <div class="app-section-lbl">TRAIL PRESET <span>Live Heightfield</span></div>
                <div class="seg-full" id="TrailPresetSeg">
                    <button data-trail="trail" class="active">TRAIL</button>
                    <button data-trail="rock">ROCK</button>
                    <button data-trail="baja">BAJA</button>
                    <button data-trail="sand">SAND</button>
                </div>
                <div class="app-section-lbl">DUAL-AXIS INCLINOMETER <span>±30° Scale</span></div>
                <div class="control-card" style="display:flex; gap:1cqw; align-items:center;">
                    <canvas id="OffroadInclineCanvas" style="width:8.4cqw; height:8.4cqw; min-width:90px; min-height:90px;"></canvas>
                    <div style="flex:1; display:flex; flex-direction:column; gap:0.6cqh;">
                        <div class="slider-head"><span>PITCH</span><strong id="OffPitchVal">+0.0°</strong></div>
                        <div class="slider-head"><span>ROLL</span><strong id="OffRollVal">+0.0°</strong></div>
                        <div class="slider-head"><span>RIDE HEIGHT</span><strong id="OffRideVal">+180 mm</strong></div>
                    </div>
                </div>
                <div class="control-row" style="margin-top:0.6cqh;">
                    <div class="control-row-lbl"><i class="fa-solid fa-arrows-up-down"></i><div>Live Terrain Articulation<small>4-corner independent damper travel</small></div></div>
                    ${toggleHtml("trailDemo", true)}
                </div>
                <div class="app-section-lbl">BAROMETRIC &amp; GPS</div>
                <div class="telemetry-grid">
                    <div class="telemetry-box"><div class="tb-lbl"><i class="fa-solid fa-mountain"></i> ALT</div><div class="tb-val" id="OffAltVal">1,965 <small>m</small></div></div>
                    <div class="telemetry-box"><div class="tb-lbl">BARO</div><div class="tb-val" id="OffBaroVal">97.5 <small>kPa</small></div></div>
                    <div class="telemetry-box"><div class="tb-lbl">GRADE</div><div class="tb-val" id="OffGradeVal">7.4 <small>%</small></div></div>
                </div>
                <div class="perm-chip" style="margin-top:1cqh;"><i class="fa-solid fa-location-crosshairs"></i> N 51.18103 · S 4.39744 · HDOP 0.7 · 14 satellites</div>`;

            let amp = 1.0, speed = 0.8;
            bodyEl.querySelectorAll("#TrailPresetSeg button").forEach(b => {
                b.onclick = () => {
                    bodyEl.querySelectorAll("#TrailPresetSeg button").forEach(x => x.classList.toggle("active", x === b));
                    const m = b.dataset.trail;
                    amp = m === "rock" ? 1.55 : m === "baja" ? 0.7 : m === "sand" ? 0.85 : 1.0;
                    speed = m === "baja" ? 1.9 : m === "rock" ? 0.45 : 0.85;
                    actions.toast(`${b.textContent} suspension calibration loaded`, "fa-mountain");
                };
            });
            bodyEl.querySelector('[data-toggle="trailDemo"]').onclick = (e) => {
                demoActive = !demoActive;
                e.currentTarget.classList.toggle("active", demoActive);
                if (!demoActive) {
                    hmi.pitchDeg = hmi.rollDeg = 0;
                    vehicle.setArticulation({ pitchDeg: 0, rollDeg: 0, heave: 0.08, travel: [0, 0, 0, 0] });
                }
            };
            tickFn = (dt, t) => {
                let rideMm = 180;
                if (demoActive) {
                    const p = Math.sin(t * speed) * 9.5 * amp;
                    const r = Math.cos(t * speed * 0.73) * 7.5 * amp;
                    hmi.pitchDeg = p; hmi.rollDeg = r;
                    const travel = [Math.sin(t * speed * 1.3) * 0.11 * amp, -Math.sin(t * speed * 1.3) * 0.11 * amp,
                                    Math.cos(t * speed) * 0.1 * amp, -Math.cos(t * speed) * 0.1 * amp];
                    rideMm = Math.round(180 + Math.max(...travel.map(Math.abs)) * 1000);
                    vehicle.setArticulation({ pitchDeg: p, rollDeg: r, heave: 0.08, travel });
                }
                bodyEl.querySelector("#OffRideVal").textContent = `+${rideMm} mm`;
                bodyEl.querySelector("#OffPitchVal").textContent = `${hmi.pitchDeg >= 0 ? "+" : ""}${hmi.pitchDeg.toFixed(1)}°`;
                bodyEl.querySelector("#OffRollVal").textContent = `${hmi.rollDeg >= 0 ? "+" : ""}${hmi.rollDeg.toFixed(1)}°`;
                bodyEl.querySelector("#OffGradeVal").innerHTML = `${Math.abs(Math.tan(hmi.pitchDeg * Math.PI / 180) * 100).toFixed(1)} <small>%</small>`;
                hmi.altitudeM = 1965 + Math.round(Math.sin(t * 0.2) * 3);
                bodyEl.querySelector("#OffAltVal").innerHTML = `${hmi.altitudeM.toLocaleString()} <small>m</small>`;
                drawInclinometer(bodyEl.querySelector("#OffroadInclineCanvas"), { pitchDeg: hmi.pitchDeg, rollDeg: hmi.rollDeg, accent: hmi.accent });
            };
            cleanupFn = () => {
                hmi.pitchDeg = hmi.rollDeg = 0;
                hmi.driveMode = "auto";
                actions.setDriveMode("auto", { silent: true });
            };
            break;
        }

        case "dashcam": {
            mount3d("front", "FRONT DVR · 4K30 HDR");
            let recording = true;
            let recSeconds = 12;
            let pov = "hood";
            vehicle.setTerrainActive(false);
            vehicle.setViewPreset("dashcam");
            zoneEl.querySelectorAll("[data-cam]").forEach(b => b.classList.remove("active"));
            zoneEl.insertAdjacentHTML("afterbegin", `
                <div id="DvrHudOverlay" class="glass-card" style="position:absolute; top:1.6cqh; left:1.6cqw; padding:1cqh 1.1cqw; display:flex; gap:1.4cqw; align-items:center; font-family:'Chakra Petch',monospace;">
                    <span style="color:var(--danger);"><span class="rec-dot"></span> REC 4K30</span>
                    <span id="DvrHudSpeed">000 km/h</span>
                    <span>117° SE</span>
                    <span style="color:var(--ok);">GPS LOCK</span>
                </div>`);
            bodyEl.innerHTML = `
                <div class="app-section-lbl"><span><span class="rec-dot"></span> RECORDING · LOOP BUFFER</span><span id="DvrTimer">00:12</span></div>
                <div class="seg-full" id="DvrViewSeg">
                    <button data-dvr="hood" class="active">HOOD POV</button>
                    <button data-dvr="front">FRONT CAM</button>
                    <button data-dvr="rear">REAR CAM</button>
                    <button data-dvr="hero">ORBIT</button>
                </div>
                <div style="display:flex; gap:0.6cqw; margin-top:1.2cqh;">
                    <button class="hmi-btn accent-btn" id="DvrCaptureBtn" style="flex:1;"><i class="fa-solid fa-camera"></i> Capture WebGL Frame</button>
                    <button class="hmi-btn subtle" id="DvrPauseBtn" style="flex:1;"><i class="fa-solid fa-pause"></i> Pause REC</button>
                </div>
                <div class="app-section-lbl">3-AXIS G-SENSOR <span>Event lock @ 0.65 g</span></div>
                <div class="control-card"><canvas id="DvrGCanvas" style="width:100%; height:7.5cqh; display:block;"></canvas></div>
                <div class="app-section-lbl">CAPTURED CLIPS <span id="DvrClipCount">${hmi.clips.length} saved · USB 3.2</span></div>
                <div class="dashcam-clips" id="DvrClipGallery"></div>`;

            const renderClips = () => {
                const gal = bodyEl.querySelector("#DvrClipGallery");
                bodyEl.querySelector("#DvrClipCount").textContent = `${hmi.clips.length} saved · USB 3.2`;
                gal.innerHTML = hmi.clips.length ? hmi.clips.map((c, i) => `
                    <div class="clip-card">
                        <img src="${c.url}" alt="Dashcam capture ${i + 1}">
                        <div class="clip-meta"><span>${c.time}</span><span>${c.view}</span></div>
                    </div>`).join("") : `<div style="grid-column:1/-1; color:var(--text-muted); font-size:0.85cqw; padding:1.2cqh 0;">Tap <b>Capture WebGL Frame</b> to save a real render from the active 3D camera.</div>`;
            };
            renderClips();

            bodyEl.querySelectorAll("#DvrViewSeg button").forEach(b => {
                b.onclick = () => {
                    bodyEl.querySelectorAll("#DvrViewSeg button").forEach(x => x.classList.toggle("active", x === b));
                    pov = b.dataset.dvr;
                    if (pov !== "hood") vehicle.setViewPreset(pov);
                    else { vehicle.povMode = true; if (vehicle.povRoadGroup) vehicle.povRoadGroup.visible = true; }
                };
            });
            bodyEl.querySelector("#DvrCaptureBtn").onclick = () => {
                const url = vehicle.captureFrame();
                hmi.clips.unshift({
                    url,
                    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
                    view: pov.toUpperCase()
                });
                if (hmi.clips.length > 6) hmi.clips.pop();
                renderClips();
                actions.toast("Dashcam frame saved from live WebGL renderer", "fa-camera");
            };
            bodyEl.querySelector("#DvrPauseBtn").onclick = (e) => {
                recording = !recording;
                e.currentTarget.innerHTML = recording ? `<i class="fa-solid fa-pause"></i> Pause REC` : `<i class="fa-solid fa-circle" style="color:var(--danger)"></i> Resume REC`;
            };
            tickFn = (dt, t) => {
                if (recording) recSeconds += dt;
                bodyEl.querySelector("#DvrTimer").textContent = fmtTime(recSeconds).padStart(5, "0");
                const hud = document.getElementById("DvrHudOverlay");
                if (hud) hud.style.display = vehicle.povMode ? "flex" : "none";
                const hs = document.getElementById("DvrHudSpeed");
                if (hs) hs.textContent = `${String(hmi.speedKmh).padStart(3, "0")} km/h`;
                drawGsensor(bodyEl.querySelector("#DvrGCanvas"), { time: t, accent: hmi.accent });
            };
            cleanupFn = () => { vehicle.setViewPreset("hero"); };
            break;
        }

        case "ambient": {
            mount3d("rear34", "48-ZONE CABIN + UNDERGLOW");
            bodyEl.innerHTML = `
                <div class="app-section-lbl">CURATED LIGHT THEMES <span id="AmbPresetName">Glacier</span></div>
                <div class="control-card">
                    <div class="swatch-row" id="AmbSwatches">
                        ${AmbientPresets.map(p => `<button class="swatch ${hmi.ambientColor.toLowerCase() === p.hex ? "active" : ""}" style="--sw:${p.hex}" data-amb="${p.hex}" data-name="${p.name}" title="${p.name}"></button>`).join("")}
                    </div>
                    <div class="slider-row" style="margin-top:1cqh;">
                        <div class="slider-head"><span>Ribbon Intensity</span><strong id="AmbIntVal">${Math.round(hmi.ambientIntensity * 100)}%</strong></div>
                        <input type="range" id="AmbIntSlider" min="0" max="100" step="1" value="${Math.round(hmi.ambientIntensity * 100)}">
                    </div>
                </div>
                <div class="app-section-lbl">ZONES &amp; BEHAVIOR</div>
                <div class="control-card">
                    <div class="control-row">
                        <div class="control-row-lbl"><i class="fa-solid fa-lightbulb"></i><div>Exterior Puddle Underglow<small>Approach &amp; parked illumination</small></div></div>
                        ${toggleHtml("underglow", hmi.ambientIntensity > 0)}
                    </div>
                    <div class="control-row">
                        <div class="control-row-lbl"><i class="fa-solid fa-music"></i><div>Pulse with Media Beat<small>Synchronizes ribbon to waveform</small></div></div>
                        ${toggleHtml("beatSync", hmi.ambientBeatSync)}
                    </div>
                    <div class="control-row">
                        <div class="control-row-lbl"><i class="fa-solid fa-car-side"></i><div>Match HMI Accent<small>Link cabin glow to ${AccentThemes[hmi.accentKey].label}</small></div></div>
                        <button class="hmi-btn small subtle" id="AmbMatchAccentBtn">Apply</button>
                    </div>
                    <div class="control-row">
                        <div class="control-row-lbl"><i class="fa-solid fa-wand-magic-sparkles"></i><div>XParticle Wallpaper<small>Live particle art behind HMI glass</small></div></div>
                        <button class="hmi-btn small subtle" id="AmbOpenWallpapersBtn">Open (W)</button>
                    </div>
                </div>`;
            bodyEl.querySelectorAll("[data-amb]").forEach(b => {
                b.onclick = () => {
                    hmi.ambientColor = b.dataset.amb;
                    hmi.ambientIntensity = Math.max(0.25, hmi.ambientIntensity);
                    bodyEl.querySelector("#AmbPresetName").textContent = b.dataset.name;
                    bodyEl.querySelectorAll("[data-amb]").forEach(x => x.classList.toggle("active", x === b));
                    actions.syncVehicleFromHmi();
                    actions.savePreferences();
                };
            });
            const ai = bodyEl.querySelector("#AmbIntSlider");
            sliderFill(ai);
            ai.oninput = () => {
                hmi.ambientIntensity = +ai.value / 100;
                sliderFill(ai);
                bodyEl.querySelector("#AmbIntVal").textContent = `${ai.value}%`;
                actions.syncVehicleFromHmi();
                actions.savePreferences();
            };
            bodyEl.querySelector('[data-toggle="underglow"]').onclick = (e) => {
                const on = hmi.ambientIntensity <= 0.01;
                hmi.ambientIntensity = on ? 0.85 : 0;
                e.currentTarget.classList.toggle("active", on);
                ai.value = Math.round(hmi.ambientIntensity * 100); sliderFill(ai);
                bodyEl.querySelector("#AmbIntVal").textContent = `${ai.value}%`;
                actions.syncVehicleFromHmi();
            };
            bodyEl.querySelector('[data-toggle="beatSync"]').onclick = (e) => {
                hmi.ambientBeatSync = !hmi.ambientBeatSync;
                e.currentTarget.classList.toggle("active", hmi.ambientBeatSync);
            };
            const ambWpBtn = bodyEl.querySelector("#AmbOpenWallpapersBtn");
            if (ambWpBtn && actions.openWallpapers) ambWpBtn.onclick = () => actions.openWallpapers();
            bodyEl.querySelector("#AmbMatchAccentBtn").onclick = () => {
                hmi.ambientColor = hmi.accent;
                actions.syncVehicleFromHmi();
                bodyEl.querySelector("#AmbPresetName").textContent = "HMI Accent";
                actions.toast("Cabin & underglow matched to HMI accent", "fa-lightbulb");
            };
            tickFn = (dt, t) => {
                if (hmi.ambientBeatSync && hmi.media.playing) {
                    vehicle.channels.ambientIntensity = hmi.ambientIntensity * (0.72 + 0.28 * Math.sin(t * 7.5));
                } else {
                    vehicle.channels.ambientIntensity = hmi.ambientIntensity;
                }
            };
            break;
        }

        case "track": {
            mount3d("rear34", "CLOSED COURSE · DRIFT ANGLE");
            let demo = true;
            const trail = [];
            bodyEl.innerHTML = `
                <div class="app-section-lbl">REAR SLIP / DRIFT ANGLE <span style="color:var(--accent)">MAX 17°</span></div>
                <div class="control-card" style="display:flex; gap:1cqw; align-items:center;">
                    <canvas id="TrackGCanvas" style="width:8.4cqw; height:8.4cqw; min-width:90px; min-height:90px;"></canvas>
                    <div style="flex:1;">
                        <div style="font-family:'Chakra Petch',monospace; font-size:2.1cqw; color:var(--accent);" id="DriftAngleVal">0.4°</div>
                        <div style="font-size:0.78cqw; color:var(--text-muted);">LIVE SLIP ANGLE · PEAK <b id="DriftPeakVal">17.0°</b></div>
                        <div class="control-row" style="margin-top:0.5cqh;">
                            <span style="font-size:0.82cqw;">Simulate Drift</span>${toggleHtml("driftSim", true)}
                        </div>
                    </div>
                </div>
                <div class="app-section-lbl">LAP BEACON <span id="TrackLapCount">0 laps</span></div>
                <div class="control-card" style="text-align:center;">
                    <div style="font-family:'Chakra Petch',monospace; font-size:2.3cqw;" id="TrackTimerVal">00:00.00</div>
                    <div style="display:flex; gap:0.5cqw; justify-content:center; margin-top:0.9cqh;">
                        <button class="hmi-btn accent-btn small" id="TrackStartBtn">Start</button>
                        <button class="hmi-btn small" id="TrackLapBtn">Lap</button>
                        <button class="hmi-btn subtle small" id="TrackResetBtn">Reset</button>
                    </div>
                    <div id="TrackLapList" style="font-size:0.78cqw; color:var(--text-dim); margin-top:0.8cqh;"></div>
                </div>`;
            let running = false, elapsed = 0, lastLap = 0, laps = [];
            bodyEl.querySelector('[data-toggle="driftSim"]').onclick = (e) => {
                demo = !demo; e.currentTarget.classList.toggle("active", demo);
                if (!demo) { hmi.steerDeg = 0; hmi.rearSteerDeg = 0; vehicle.setSteering(0, 0); vehicle.setArticulation({ rollDeg: 0 }); }
            };
            bodyEl.querySelector("#TrackStartBtn").onclick = (e) => {
                running = !running; e.currentTarget.textContent = running ? "Pause" : "Start";
            };
            bodyEl.querySelector("#TrackLapBtn").onclick = () => {
                if (!running) return;
                laps.unshift(elapsed - lastLap); lastLap = elapsed;
                bodyEl.querySelector("#TrackLapCount").textContent = `${laps.length} lap${laps.length === 1 ? "" : "s"}`;
                bodyEl.querySelector("#TrackLapList").innerHTML = laps.slice(0, 3).map((l, i) => `Lap ${laps.length - i}: <b>${fmtTime(l)}.${String(Math.floor((l % 1) * 100)).padStart(2, "0")}</b>`).join(" · ");
            };
            bodyEl.querySelector("#TrackResetBtn").onclick = () => {
                running = false; elapsed = 0; lastLap = 0; laps = [];
                bodyEl.querySelector("#TrackStartBtn").textContent = "Start";
                bodyEl.querySelector("#TrackLapCount").textContent = "0 laps";
                bodyEl.querySelector("#TrackLapList").innerHTML = "";
            };
            tickFn = (dt, t) => {
                if (running) elapsed += dt;
                const cs = Math.floor((elapsed % 1) * 100);
                bodyEl.querySelector("#TrackTimerVal").textContent = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(Math.floor(elapsed % 60)).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
                let gx = 0, gy = 0;
                if (demo) {
                    gx = Math.sin(t * 1.4) * 0.82;
                    gy = Math.cos(t * 1.4) * 0.55;
                    const slip = Math.abs(Math.sin(t * 1.4)) * 17;
                    bodyEl.querySelector("#DriftAngleVal").textContent = `${slip.toFixed(1)}°`;
                    hmi.steerDeg = -Math.sin(t * 1.4) * 28;
                    hmi.rearSteerDeg = Math.sin(t * 1.4) * 7;
                    vehicle.setSteering(hmi.steerDeg, hmi.rearSteerDeg);
                    vehicle.setArticulation({ rollDeg: -gx * 3.2 });
                }
                trail.push([gx, gy]);
                if (trail.length > 36) trail.shift();
                drawFrictionCircle(bodyEl.querySelector("#TrackGCanvas"), { gx, gy, accent: hmi.accent, trail });
            };
            cleanupFn = () => { hmi.steerDeg = 18; hmi.rearSteerDeg = 6; actions.syncVehicleFromHmi(); };
            break;
        }

        // ── FULL-SHEET APPS ───────────────────────────────────────────────────
        case "media":
        case "bluetooth": {
            bodyEl.innerHTML = `
                <div class="full-app-grid">
                    <div class="big-vinyl-wrap">
                        <div class="big-vinyl ${hmi.media.playing ? "" : "paused"}" id="FullVinyl"><span class="vinyl-label"></span></div>
                        <div style="text-align:center;">
                            <div style="font-size:1.5cqw; font-weight:500;" id="FullTrackTitle"></div>
                            <div style="font-size:1cqw; color:var(--text-dim); margin-top:0.3cqh;" id="FullTrackArtist"></div>
                            <div style="font-size:0.8cqw; color:var(--text-muted); margin-top:0.2cqh;" id="FullTrackAlbum"></div>
                        </div>
                        <canvas class="full-wave" id="FullWaveCanvas"></canvas>
                        <div style="width:100%; display:flex; align-items:center; gap:0.8cqw; font-family:'Chakra Petch',monospace; font-size:0.85cqw; color:var(--text-dim);">
                            <span id="FullElapsed">1:24</span>
                            <input type="range" id="FullScrub" min="0" max="162" step="1" value="84" style="flex:1;">
                            <span id="FullDuration">2:42</span>
                        </div>
                        <div class="media-transport">
                            <button data-media="shuffle" class="${hmi.media.shuffle ? "active" : ""}" title="Shuffle"><i class="fa-solid fa-shuffle"></i></button>
                            <button data-media="prev" title="Previous"><i class="fa-solid fa-backward-step"></i></button>
                            <button class="transport-play" data-media="toggle" title="Play / Pause"><i class="fa-solid ${hmi.media.playing ? "fa-pause" : "fa-play"}" id="FullPlayIcon"></i></button>
                            <button data-media="next" title="Next"><i class="fa-solid fa-forward-step"></i></button>
                            <button data-media="repeat" class="${hmi.media.repeat ? "active" : ""}" title="Repeat"><i class="fa-solid fa-repeat"></i></button>
                        </div>
                        <div style="width:80%; display:flex; align-items:center; gap:0.7cqw; color:var(--text-dim);">
                            <i class="fa-solid fa-volume-low"></i>
                            <input type="range" id="MediaVolume" min="0" max="100" value="${hmi.media.volume}">
                            <span class="num" id="MediaVolVal" style="width:2.4cqw; text-align:right;">${hmi.media.volume}%</span>
                        </div>
                    </div>
                    <div>
                        <div class="app-section-lbl">UP NEXT · ${app.id === "bluetooth" ? "JORDAN'S PHONE (AAC HD)" : "FRONTIER LOSSLESS LIBRARY"} <span>${MediaTracks.length} songs</span></div>
                        <div class="queue-list" id="MediaQueueList"></div>
                    </div>
                </div>`;
            const refreshMeta = () => {
                const tr = MediaTracks[hmi.media.trackIndex];
                bodyEl.querySelector("#FullTrackTitle").textContent = tr.title;
                bodyEl.querySelector("#FullTrackArtist").textContent = tr.artist;
                bodyEl.querySelector("#FullTrackAlbum").textContent = tr.album;
                bodyEl.querySelector("#FullDuration").textContent = fmtTime(tr.dur);
                const sc = bodyEl.querySelector("#FullScrub");
                sc.max = tr.dur; sc.value = Math.floor(hmi.media.progressSec); sliderFill(sc);
                bodyEl.querySelector("#FullVinyl").classList.toggle("paused", !hmi.media.playing);
                bodyEl.querySelector("#MediaQueueList").innerHTML = MediaTracks.map((t, i) => `
                    <button class="queue-row ${i === hmi.media.trackIndex ? "active" : ""}" data-track="${i}">
                        <span class="queue-idx">${i === hmi.media.trackIndex && hmi.media.playing ? "▶" : String(i + 1).padStart(2, "0")}</span>
                        <div class="queue-meta"><strong>${t.title}</strong><span>${t.artist}</span></div>
                        <span class="queue-dur">${fmtTime(t.dur)}</span>
                    </button>`).join("");
                bodyEl.querySelectorAll("[data-track]").forEach(b => {
                    b.onclick = () => { actions.selectTrack(+b.dataset.track); refreshMeta(); };
                });
            };
            refreshMeta();
            bodyEl.querySelectorAll("[data-media]").forEach(b => {
                b.onclick = () => { actions.mediaControl(b.dataset.media); if (b.dataset.media === "shuffle" || b.dataset.media === "repeat") b.classList.toggle("active"); refreshMeta(); };
            });
            const sc = bodyEl.querySelector("#FullScrub");
            sc.oninput = () => { hmi.media.progressSec = +sc.value; sliderFill(sc); };
            const vol = bodyEl.querySelector("#MediaVolume");
            sliderFill(vol);
            vol.oninput = () => { hmi.media.volume = +vol.value; sliderFill(vol); bodyEl.querySelector("#MediaVolVal").textContent = `${vol.value}%`; };
            tickFn = () => {
                const tr = MediaTracks[hmi.media.trackIndex];
                bodyEl.querySelector("#FullElapsed").textContent = fmtTime(hmi.media.progressSec);
                if (document.activeElement !== sc) { sc.value = Math.floor(hmi.media.progressSec); sliderFill(sc); }
                bodyEl.querySelector("#FullPlayIcon").className = `fa-solid ${hmi.media.playing ? "fa-pause" : "fa-play"}`;
                bodyEl.querySelector("#FullVinyl").classList.toggle("paused", !hmi.media.playing);
                drawWaveform(bodyEl.querySelector("#FullWaveCanvas"), {
                    time: localTime, playing: hmi.media.playing, accent: hmi.accent, bars: 64, progress: hmi.media.progressSec / tr.dur
                });
            };
            break;
        }

        case "radio": {
            bodyEl.innerHTML = `
                <div class="full-app-grid">
                    <div style="display:flex; flex-direction:column; gap:1.4cqh;">
                        <div class="control-card" style="text-align:center; padding:2.2cqh 1.6cqw;">
                            <div style="font-size:0.82cqw; letter-spacing:0.18em; color:var(--text-muted);">FM STEREO · RDS · GAUTENG / GLOBAL</div>
                            <div style="font-family:'Chakra Petch',monospace; font-size:4.2cqw; color:var(--accent); line-height:1.15;" id="RadioFreqBig">94.7</div>
                            <div style="font-size:1.15cqw; font-weight:500;" id="RadioStationName">947 Gauteng</div>
                            <div style="font-size:0.86cqw; color:var(--text-dim); margin-top:0.4cqh;" id="RadioRdsText">947 — Joburg's Best Music Mix</div>
                            <input type="range" id="RadioTuner" min="87.5" max="108" step="0.1" value="${hmi.radioFreq}" style="margin-top:1.6cqh;">
                            <div style="display:flex; justify-content:space-between; font-size:0.76cqw; color:var(--text-muted);"><span>87.5</span><span>94</span><span>100</span><span>108 MHz</span></div>
                            <div style="display:flex; gap:0.7cqw; justify-content:center; margin-top:1.3cqh;">
                                <button class="hmi-btn subtle" id="RadioSeekDown"><i class="fa-solid fa-backward"></i> Seek</button>
                                <button class="hmi-btn accent-btn" data-media="toggle"><i class="fa-solid ${hmi.media.playing ? "fa-pause" : "fa-play"}"></i> Live</button>
                                <button class="hmi-btn subtle" id="RadioSeekUp">Seek <i class="fa-solid fa-forward"></i></button>
                            </div>
                        </div>
                        <canvas class="full-wave" id="RadioWaveCanvas" style="height:6.5cqh;"></canvas>
                    </div>
                    <div>
                        <div class="app-section-lbl">PRESET STATIONS <span>Long-range RDS</span></div>
                        <div class="queue-list" id="RadioPresetList"></div>
                    </div>
                </div>`;
            let customRds = null;
            const syncRadioUi = () => {
                const preset = RadioPresets.find(p => Math.abs(p.freq - hmi.radioFreq) < 0.06);
                bodyEl.querySelector("#RadioFreqBig").textContent = hmi.radioFreq.toFixed(1);
                bodyEl.querySelector("#RadioStationName").textContent = preset ? preset.name : `FM ${hmi.radioFreq.toFixed(1)}`;
                bodyEl.querySelector("#RadioRdsText").textContent = preset ? preset.rds : (customRds || "Weak signal — seek to nearest RDS station");
                const tuner = bodyEl.querySelector("#RadioTuner");
                tuner.value = hmi.radioFreq; sliderFill(tuner);
                bodyEl.querySelector("#RadioPresetList").innerHTML = RadioPresets.map((p, i) => `
                    <button class="queue-row ${Math.abs(p.freq - hmi.radioFreq) < 0.06 ? "active" : ""}" data-freq="${p.freq}">
                        <span class="queue-idx">${p.freq.toFixed(1)}</span>
                        <div class="queue-meta"><strong>${p.name}</strong><span>${p.genre}</span></div>
                        <i class="fa-solid fa-signal" style="color:${i < 4 ? "var(--ok)" : "var(--text-muted)"}"></i>
                    </button>`).join("");
                bodyEl.querySelectorAll("[data-freq]").forEach(b => {
                    b.onclick = () => { hmi.radioFreq = +b.dataset.freq; customRds = null; syncRadioUi(); };
                });
            };
            syncRadioUi();
            const seek = (dir) => {
                const sorted = RadioPresets.map(p => p.freq).sort((a, b) => a - b);
                const next = dir > 0 ? sorted.find(f => f > hmi.radioFreq + 0.05) : [...sorted].reverse().find(f => f < hmi.radioFreq - 0.05);
                hmi.radioFreq = next ?? (dir > 0 ? sorted[0] : sorted[sorted.length - 1]);
                syncRadioUi();
            };
            bodyEl.querySelector("#RadioSeekUp").onclick = () => seek(1);
            bodyEl.querySelector("#RadioSeekDown").onclick = () => seek(-1);
            bodyEl.querySelector('[data-media="toggle"]').onclick = (e) => {
                actions.mediaControl("toggle");
                e.currentTarget.innerHTML = `<i class="fa-solid ${hmi.media.playing ? "fa-pause" : "fa-play"}"></i> Live`;
            };
            const tuner = bodyEl.querySelector("#RadioTuner");
            sliderFill(tuner);
            tuner.oninput = () => { hmi.radioFreq = +tuner.value; customRds = "Manual tuning — 42 dBµV"; sliderFill(tuner); syncRadioUi(); };
            tickFn = () => {
                drawWaveform(bodyEl.querySelector("#RadioWaveCanvas"), { time: localTime, playing: hmi.media.playing, accent: hmi.accent, bars: 56, progress: 1 });
            };
            break;
        }

        case "navigation": {
            bodyEl.innerHTML = `
                <div class="nav-full-layout">
                    <div class="nav-canvas-wrap">
                        <canvas class="nav-full-canvas" id="NavFullCanvas"></canvas>
                        <div class="nav-search-overlay">
                            <select id="NavDestSelect">
                                ${NavDestinations.map((d, i) => `<option value="${i}" ${i === hmi.navDestIndex ? "selected" : ""}>${d.name}</option>`).join("")}
                            </select>
                            <button class="hmi-btn accent-btn" id="NavGoBtn"><i class="fa-solid fa-location-arrow"></i> Go</button>
                        </div>
                        <div class="nav-turn-card">
                            <div class="turn-arrow"><i class="fa-solid fa-turn-up"></i></div>
                            <div class="turn-text"><strong id="NavTurnStreet">${NavDestinations[hmi.navDestIndex].name}</strong><span>Turn right in <b style="color:var(--accent)" id="NavTurnDist">240 m</b> · then continue 1.2 km</span></div>
                        </div>
                    </div>
                    <div class="nav-side">
                        <div class="nav-stat-grid">
                            <div class="nav-stat-box"><strong id="NavSideEta">${NavDestinations[hmi.navDestIndex].eta}</strong><span>NEXT MANEUVER</span></div>
                            <div class="nav-stat-box"><strong id="NavSideArrive">${NavDestinations[hmi.navDestIndex].arrive}</strong><span>ARRIVAL TIME</span></div>
                        </div>
                        <div class="control-card">
                            <div class="control-row"><span>Total Trip</span><strong id="NavTotalTrip" class="num">${NavDestinations[hmi.navDestIndex].total}</strong></div>
                            <div class="control-row"><span>Arrival Battery</span><strong class="num" style="color:var(--ok)">59% · 342 km</strong></div>
                            <div class="control-row"><span>Traffic</span><strong style="color:var(--accent)">+4 min · N1 shoulder</strong></div>
                            <div class="control-row"><span>Coordinates</span><span class="num" style="font-size:0.78cqw" id="NavCoords">${NavDestinations[hmi.navDestIndex].coords}</span></div>
                        </div>
                        <div class="app-section-lbl">GUIDANCE OPTIONS</div>
                        <div class="control-card">
                            <div class="control-row"><div class="control-row-lbl"><i class="fa-solid fa-moon"></i><span>Night Map</span></div>${toggleHtml("navNight", hmi.navNight)}</div>
                            <div class="control-row"><div class="control-row-lbl"><i class="fa-solid fa-volume-xmark"></i><span>Mute Voice</span></div>${toggleHtml("navMute", hmi.navMuted)}</div>
                            <div class="control-row"><div class="control-row-lbl"><i class="fa-solid fa-gas-pump"></i><span>Chargers on Route</span></div>${toggleHtml("navEv", true)}</div>
                        </div>
                    </div>
                </div>`;
            const applyDest = () => {
                const d = NavDestinations[hmi.navDestIndex];
                bodyEl.querySelector("#NavTurnStreet").textContent = d.name;
                bodyEl.querySelector("#NavSideEta").textContent = d.eta;
                bodyEl.querySelector("#NavSideArrive").textContent = d.arrive;
                bodyEl.querySelector("#NavTotalTrip").textContent = d.total;
                bodyEl.querySelector("#NavCoords").textContent = d.coords;
                actions.syncHomeNav();
            };
            bodyEl.querySelector("#NavDestSelect").onchange = (e) => { hmi.navDestIndex = +e.target.value; applyDest(); };
            bodyEl.querySelector("#NavGoBtn").onclick = () => actions.toast(`Guidance active → ${NavDestinations[hmi.navDestIndex].name}`, "fa-location-arrow");
            bodyEl.querySelector('[data-toggle="navNight"]').onclick = (e) => { hmi.navNight = !hmi.navNight; e.currentTarget.classList.toggle("active", hmi.navNight); };
            bodyEl.querySelector('[data-toggle="navMute"]').onclick = (e) => { hmi.navMuted = !hmi.navMuted; e.currentTarget.classList.toggle("active", hmi.navMuted); };
            bodyEl.querySelector('[data-toggle="navEv"]').onclick = (e) => e.currentTarget.classList.toggle("active");
            tickFn = () => {
                drawNavigationMap(bodyEl.querySelector("#NavFullCanvas"), {
                    time: localTime, accent: hmi.accent, night: hmi.navNight, detailed: true,
                    streetName: NavDestinations[hmi.navDestIndex].name.split(",")[0]
                });
                const dist = 240 - Math.floor((localTime * 8) % 240);
                bodyEl.querySelector("#NavTurnDist").textContent = `${dist} m`;
            };
            break;
        }

        case "climate": {
            bodyEl.innerHTML = `
                <div class="climate-layout">
                    ${["left", "right"].map(side => `
                        <div class="climate-zone">
                            <div class="app-section-lbl" style="margin:0;">${side === "left" ? "DRIVER" : "PASSENGER"}</div>
                            <div class="seat-dial">
                                <svg viewBox="0 0 100 100">
                                    <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="4" stroke-dasharray="207 70"/>
                                    <circle id="SeatArc_${side}" cx="50" cy="50" r="44" fill="none" stroke="var(--accent)" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="${hmi["seatHeat" + (side === "left" ? "Left" : "Right")] * 65} 276"/>
                                </svg>
                                <i class="fa-solid fa-chair"></i>
                                <span class="seat-temp-tag" id="SeatTag_${side}">HEAT ${hmi["seatHeat" + (side === "left" ? "Left" : "Right")]}</span>
                            </div>
                            <div style="display:flex; align-items:center; gap:0.9cqw;">
                                <button class="hmi-btn small" data-ctemp="${side}" data-d="-0.5">−</button>
                                <div class="climate-big-temp" id="ClimateBig_${side}">${hmi[side === "left" ? "tempLeft" : "tempRight"].toFixed(1).replace(".0", "")}°</div>
                                <button class="hmi-btn small" data-ctemp="${side}" data-d="0.5">+</button>
                            </div>
                            <button class="hmi-btn small subtle" data-heat="${side}"><i class="fa-solid fa-fire-flame-curved"></i> Cycle Seat Heat</button>
                        </div>`).join("")}
                    <div style="display:flex; flex-direction:column; gap:1.2cqh;">
                        <div class="control-card" style="text-align:center;">
                            <div class="app-section-lbl" style="justify-content:center; margin-top:0;">FAN SPEED</div>
                            <div class="fan-bars" style="justify-content:center;" id="ClimateFanBars">
                                ${[1, 2, 3, 4, 5].map(n => `<button data-fan="${n}" class="${hmi.fanLevel === n ? "active" : ""}">${n}</button>`).join("")}
                            </div>
                            <div style="display:flex; justify-content:center; gap:0.6cqw; margin-top:1.1cqh;">
                                <button class="hmi-btn small ${hmi.acAuto ? "accent-btn" : "subtle"}" id="ClimateAutoBtn">AUTO A/C</button>
                                <button class="hmi-btn small ${hmi.syncClimate ? "accent-btn" : "subtle"}" id="ClimateSyncBtn">SYNC</button>
                            </div>
                        </div>
                        <div class="control-card">
                            <div class="app-section-lbl" style="margin-top:0;">AIRFLOW DIRECTION</div>
                            <div class="seg-full" id="AirDirSeg">
                                <button class="active" title="Face"><i class="fa-solid fa-face-smile"></i></button>
                                <button title="Chest &amp; Feet"><i class="fa-solid fa-person"></i></button>
                                <button title="Windshield"><i class="fa-solid fa-wind"></i></button>
                            </div>
                            <div class="control-row" style="margin-top:0.7cqh;">
                                <div class="control-row-lbl"><i class="fa-solid fa-cube"></i><div>3D Cabin Airflow<small>Streamlines on ControlVehicle</small></div></div>
                                ${toggleHtml("airflow3d", hmi.airflowPreview)}
                            </div>
                        </div>
                    </div>
                </div>`;
            const apply3dAir = () => {
                const avg = (hmi.tempLeft + hmi.tempRight) / 2;
                const warm = Math.max(0, Math.min(1, (avg - 18) / 12));
                vehicle.setAirflow(hmi.airflowPreview, warm);
            };
            const syncClimate3dLayout = () => {
                const on = !!hmi.airflowPreview;
                viewEl.classList.toggle("with-3d", on);
                vehicle.setViewOffsetRatio(on ? 0.20 : 0);
                if (on) {
                    vehicle.applyBodyMode("cutaway");
                    vehicle.setViewPreset("rear34");
                    apply3dAir();
                } else {
                    vehicle.applyBodyMode("solid");
                    vehicle.setAirflow(false);
                }
            };
            if (hmi.airflowPreview) syncClimate3dLayout();
            bodyEl.querySelectorAll("[data-ctemp]").forEach(b => {
                b.onclick = () => {
                    actions.adjustClimate(b.dataset.ctemp, +b.dataset.d);
                    bodyEl.querySelector("#ClimateBig_left").textContent = `${hmi.tempLeft.toFixed(1).replace(".0", "")}°`;
                    bodyEl.querySelector("#ClimateBig_right").textContent = `${hmi.tempRight.toFixed(1).replace(".0", "")}°`;
                    apply3dAir();
                };
            });
            bodyEl.querySelectorAll("[data-heat]").forEach(b => {
                b.onclick = () => {
                    const side = b.dataset.heat;
                    const key = side === "left" ? "seatHeatLeft" : "seatHeatRight";
                    hmi[key] = (hmi[key] + 1) % 4;
                    bodyEl.querySelector(`#SeatArc_${side}`).setAttribute("stroke-dasharray", `${hmi[key] * 65} 276`);
                    bodyEl.querySelector(`#SeatTag_${side}`).textContent = hmi[key] ? `HEAT ${hmi[key]}` : "OFF";
                    actions.updateDock();
                };
            });
            bodyEl.querySelectorAll("[data-fan]").forEach(b => {
                b.onclick = () => {
                    hmi.fanLevel = +b.dataset.fan;
                    bodyEl.querySelectorAll("[data-fan]").forEach(x => x.classList.toggle("active", +x.dataset.fan === hmi.fanLevel));
                    actions.updateDock();
                };
            });
            bodyEl.querySelector("#ClimateAutoBtn").onclick = (e) => { hmi.acAuto = !hmi.acAuto; e.currentTarget.className = `hmi-btn small ${hmi.acAuto ? "accent-btn" : "subtle"}`; actions.updateDock(); };
            bodyEl.querySelector("#ClimateSyncBtn").onclick = (e) => { hmi.syncClimate = !hmi.syncClimate; if (hmi.syncClimate) { hmi.tempRight = hmi.tempLeft; bodyEl.querySelector("#ClimateBig_right").textContent = `${hmi.tempRight.toFixed(1).replace(".0", "")}°`; } e.currentTarget.className = `hmi-btn small ${hmi.syncClimate ? "accent-btn" : "subtle"}`; actions.updateDock(); };
            bodyEl.querySelectorAll("#AirDirSeg button").forEach(b => { b.onclick = () => { bodyEl.querySelectorAll("#AirDirSeg button").forEach(x => x.classList.toggle("active", x === b)); hmi.airflowPreview = true; bodyEl.querySelector('[data-toggle="airflow3d"]').classList.add("active"); syncClimate3dLayout(); }; });
            bodyEl.querySelector('[data-toggle="airflow3d"]').onclick = (e) => { hmi.airflowPreview = !hmi.airflowPreview; e.currentTarget.classList.toggle("active", hmi.airflowPreview); syncClimate3dLayout(); };
            cleanupFn = () => { hmi.airflowPreview = false; vehicle.setAirflow(false); vehicle.applyBodyMode("solid"); };
            break;
        }

        case "energy":
        case "charge": {
            const planner = app.id === "charge";
            bodyEl.innerHTML = `
                <div class="full-app-grid" style="align-items:stretch;">
                    <div style="display:flex; flex-direction:column; gap:1.2cqh; justify-content:center;">
                        <div class="control-card" style="display:flex; align-items:center; gap:1.6cqw; padding:1.8cqh 1.6cqw;">
                            <div style="position:relative; width:9.5cqw; height:9.5cqw; min-width:105px; min-height:105px;">
                                <svg viewBox="0 0 100 100" style="width:100%; height:100%; transform:rotate(-90deg);">
                                    <circle cx="50" cy="50" r="43" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="7"/>
                                    <circle cx="50" cy="50" r="43" fill="none" stroke="var(--ok)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${0.71 * 270} 270"/>
                                </svg>
                                <div style="position:absolute; inset:0; display:grid; place-items:center; font-family:'Chakra Petch',monospace; font-size:2cqw;">71%</div>
                            </div>
                            <div>
                                <div style="font-family:'Chakra Petch',monospace; font-size:2.6cqw;">412 <span style="font-size:1.1cqw; color:var(--text-dim);">km</span></div>
                                <div style="font-size:0.9cqw; color:var(--text-muted);">ESTIMATED RANGE · 212 kWh PACK</div>
                                <div style="font-size:0.88cqw; color:var(--ok); margin-top:0.7cqh;"><i class="fa-solid fa-bolt"></i> ${hmi.precondition ? "Preconditioning for 350 kW DC" : "Battery at optimal 24°C"}</div>
                            </div>
                        </div>
                        <div class="control-card">
                            <div class="app-section-lbl" style="margin-top:0;">${planner ? "ROUTE ELEVATION &amp; SOC PROFILE" : "CONSUMPTION · LAST 30 KM"} <span>${planner ? "3 DC STOPS" : "18.4 kWh / 100 km"}</span></div>
                            <canvas id="EnergyChartCanvas" style="width:100%; height:12cqh; display:block;"></canvas>
                        </div>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:1.1cqh; justify-content:center;">
                        ${planner ? `
                            <div class="app-section-lbl" style="margin:0;">FAST-CHARGE STOPS <span>VoltWay 350 kW</span></div>
                            ${[
                                ["Stop 1 · Shell Recharge N1", "18 min", "Arrive 24% → Leave 72%", "8 / 12 stalls free"],
                                ["Stop 2 · GridCars Ultra", "14 min", "Arrive 19% → Leave 68%", "5 / 8 stalls free"],
                                ["Destination · Beethovenstr. 4", "Arrive", "21% remaining · 122 km", "AC 22 kW curbside"]
                            ].map(([a, b, c, d]) => `
                                <div class="control-card" style="padding:1cqh 1cqw;">
                                    <div style="display:flex; justify-content:space-between; font-weight:500; font-size:0.95cqw;"><span>${a}</span><span class="accent-text num">${b}</span></div>
                                    <div style="font-size:0.8cqw; color:var(--text-dim); margin-top:0.3cqh;">${c}</div>
                                    <div style="font-size:0.76cqw; color:var(--ok); margin-top:0.2cqh;">${d}</div>
                                </div>`).join("")}
                        ` : `
                            <div class="app-section-lbl" style="margin:0;">REGENERATIVE BRAKING</div>
                            <div class="seg-full" id="RegenSeg">
                                ${["OFF", "LOW", "STD", "1-PEDAL"].map((l, i) => `<button data-regen="${i}" class="${hmi.regen === i ? "active" : ""}">${l}</button>`).join("")}
                            </div>
                            <div class="control-card" style="margin-top:1cqh;">
                                <div class="slider-row">
                                    <div class="slider-head"><span>AC / DC Charge Limit</span><strong id="ChargeLimitVal">${hmi.chargeLimit}%</strong></div>
                                    <input type="range" id="ChargeLimitSlider" min="50" max="100" step="5" value="${hmi.chargeLimit}">
                                </div>
                                <div class="control-row">
                                    <div class="control-row-lbl"><i class="fa-solid fa-temperature-half"></i><div>Battery Preconditioning<small>Heats pack before DC fast charge</small></div></div>
                                    ${toggleHtml("precondition", hmi.precondition)}
                                </div>
                            </div>
                            <div class="telemetry-grid">
                                <div class="telemetry-box"><div class="tb-lbl">PEAK DC</div><div class="tb-val">350 <small>kW</small></div></div>
                                <div class="telemetry-box"><div class="tb-lbl">10–80%</div><div class="tb-val">18 <small>min</small></div></div>
                                <div class="telemetry-box"><div class="tb-lbl">CELL Δ</div><div class="tb-val">4 <small>mV</small></div></div>
                            </div>
                        `}
                    </div>
                </div>`;
            bodyEl.querySelectorAll("[data-regen]").forEach(b => {
                b.onclick = () => { hmi.regen = +b.dataset.regen; bodyEl.querySelectorAll("[data-regen]").forEach(x => x.classList.toggle("active", x === b)); };
            });
            const cl = bodyEl.querySelector("#ChargeLimitSlider");
            if (cl) {
                sliderFill(cl);
                cl.oninput = () => { hmi.chargeLimit = +cl.value; sliderFill(cl); bodyEl.querySelector("#ChargeLimitVal").textContent = `${cl.value}%`; };
                bodyEl.querySelector('[data-toggle="precondition"]').onclick = (e) => {
                    hmi.precondition = !hmi.precondition; e.currentTarget.classList.toggle("active", hmi.precondition);
                    actions.toast(hmi.precondition ? "Battery preconditioning started · target 32°C" : "Preconditioning cancelled", "fa-bolt");
                };
            }
            tickFn = () => drawEnergyChart(bodyEl.querySelector("#EnergyChartCanvas"), { accent: hmi.accent, mode: planner ? "elevation" : "consumption" });
            break;
        }

        case "spotify": {
            bodyEl.innerHTML = `
                <div class="full-app-grid">
                    <div class="control-card" style="height:100%; display:flex; flex-direction:column; justify-content:space-between;">
                        <div class="app-section-lbl" style="margin:0;">LIVE 28-BAND CABIN SPECTRUM <span>48 kHz DSP</span></div>
                        <canvas id="EqSpectrumCanvas" style="width:100%; height:18cqh;"></canvas>
                        <div class="app-section-lbl">ACOUSTIC PRESET</div>
                        <div class="seg-full" id="EqPresetSeg">
                            <button data-eq="flat">FLAT</button><button data-eq="drive" class="active">DRIVE+</button>
                            <button data-eq="bass">BASS</button><button data-eq="vocal">VOCAL</button>
                        </div>
                        <div class="control-row">
                            <div class="control-row-lbl"><i class="fa-solid fa-gauge"></i><div>Speed-Compensated Volume<small>+4 dB at 120 km/h road noise</small></div></div>
                            ${toggleHtml("scv", true)}
                        </div>
                    </div>
                    <div class="control-card">
                        <div class="app-section-lbl" style="margin-top:0;">14-BAND PARAMETRIC EQ <span>dB</span></div>
                        <div style="display:grid; grid-template-columns:repeat(14,1fr); gap:0.3cqw; height:26cqh; align-items:end;">
                            ${hmi.eqBands.map((v, i) => `
                                <div style="display:flex; flex-direction:column; align-items:center; gap:0.4cqh; height:100%; justify-content:flex-end;">
                                    <input type="range" min="-6" max="6" step="1" value="${v}" data-band="${i}"
                                        style="writing-mode:vertical-lr; direction:rtl; width:14px; height:100%;">
                                    <span style="font-size:0.58cqw; color:var(--text-muted);">${[32, 50, 80, 125, 200, 315, 500, 800, "1.2k", "2k", "3.1k", "5k", "8k", "12k"][i]}</span>
                                </div>`).join("")}
                        </div>
                    </div>
                </div>`;
            bodyEl.querySelectorAll("[data-band]").forEach(inp => {
                inp.oninput = () => { hmi.eqBands[+inp.dataset.band] = +inp.value; };
            });
            bodyEl.querySelectorAll("[data-eq]").forEach(b => {
                b.onclick = () => {
                    bodyEl.querySelectorAll("[data-eq]").forEach(x => x.classList.toggle("active", x === b));
                    const p = b.dataset.eq;
                    hmi.eqBands = p === "flat" ? Array(14).fill(0)
                        : p === "bass" ? [5, 5, 4, 3, 2, 1, 0, 0, 0, 1, 1, 2, 2, 2]
                        : p === "vocal" ? [-1, -1, 0, 1, 2, 3, 4, 4, 3, 2, 1, 0, -1, -1]
                        : [2, 3, 3, 1, -1, -2, 0, 2, 3, 2, 1, 1, 0, 2];
                    bodyEl.querySelectorAll("[data-band]").forEach(inp => { inp.value = hmi.eqBands[+inp.dataset.band]; });
                };
            });
            bodyEl.querySelector('[data-toggle="scv"]').onclick = (e) => e.currentTarget.classList.toggle("active");
            tickFn = () => drawSpectrum(bodyEl.querySelector("#EqSpectrumCanvas"), { time: localTime, playing: hmi.media.playing, bands: hmi.eqBands, accent: hmi.accent });
            break;
        }

        case "obd": {
            bodyEl.innerHTML = `
                <div class="app-section-lbl" style="margin-top:0;">LIVE CAN-FD POWERTRAIN <span>20 Hz sample · Gateway unlocked</span></div>
                <div class="telemetry-grid" id="ObdGrid"></div>
                <div class="control-card" style="margin-top:1.4cqh;">
                    <div style="display:flex; align-items:center; justify-content:space-between;">
                        <div><strong style="font-size:1.05cqw;">Diagnostic Trouble Codes</strong><div style="font-size:0.82cqw; color:var(--text-muted); margin-top:0.25cqh;" id="DtcStatus">Last full scan: 0 active DTCs · HV isolation 2.4 MΩ</div></div>
                        <button class="hmi-btn accent-btn" id="DtcScanBtn"><i class="fa-solid fa-stethoscope"></i> Run Full Scan</button>
                    </div>
                </div>`;
            const metrics = [
                ["Front Inverter", 41, "°C", 95, "fa-microchip"], ["Rear Inverter", 44, "°C", 95, "fa-microchip"],
                ["Stator Coolant", 38, "°C", 90, "fa-temperature-half"], ["HV Pack Bus", 782, "V", 850, "fa-bolt"],
                ["12V Aux Bus", 14.4, "V", 16, "fa-car-battery"], ["Cell Delta", 4, "mV", 25, "fa-wave-square"]
            ];
            tickFn = (dt, t) => {
                bodyEl.querySelector("#ObdGrid").innerHTML = metrics.map(([lbl, base, unit, max, ic], i) => {
                    const v = base + Math.sin(t * (0.7 + i * 0.15) + i) * (base < 20 ? 0.2 : 1.4);
                    return `<div class="telemetry-box">
                        <div class="tb-lbl"><i class="fa-solid ${ic}"></i> ${lbl.toUpperCase()}</div>
                        <div class="tb-val">${v.toFixed(base < 20 && base > 10 ? 1 : 0)} <small>${unit}</small></div>
                        <div class="bar-meter"><span style="width:${Math.min(100, (v / max) * 100)}%"></span></div>
                    </div>`;
                }).join("");
            };
            bodyEl.querySelector("#DtcScanBtn").onclick = (e) => {
                const btn = e.currentTarget;
                btn.disabled = true;
                let step = 0;
                const ecus = ["VCU", "BMS", "MCU-F", "MCU-R", "ADAS", "HVAC", "BCM", "GW"];
                const iv = setInterval(() => {
                    bodyEl.querySelector("#DtcStatus").textContent = `Scanning ${ecus[step]}… (${step + 1}/8 ECUs)`;
                    step++;
                    if (step >= ecus.length) {
                        clearInterval(iv);
                        btn.disabled = false;
                        bodyEl.querySelector("#DtcStatus").innerHTML = `<span style="color:var(--ok)">Scan complete: 0 active DTCs across 8 ECUs · HV isolation 2.4 MΩ nominal</span>`;
                        actions.toast("OBD-II full scan complete — all 8 ECUs healthy", "fa-circle-check");
                    }
                }, 220);
            };
            break;
        }

        case "weather": {
            bodyEl.innerHTML = `
                <div class="nav-full-layout">
                    <div class="nav-canvas-wrap"><canvas class="nav-full-canvas" id="WeatherRadarCanvas"></canvas>
                        <div class="nav-turn-card"><i class="fa-solid fa-cloud-showers-heavy" style="color:#38bdf8; font-size:1.4cqw;"></i>
                        <div class="turn-text"><strong>Light rain cell in 14 km</strong><span>Auto-wiper level 2 suggested · road spray on N1</span></div></div>
                    </div>
                    <div class="nav-side">
                        <div class="control-card" style="text-align:center;">
                            <div style="font-size:0.85cqw; color:var(--text-muted);">OUTSIDE · BENONI / ROUTE</div>
                            <div style="font-family:'Chakra Petch',monospace; font-size:3cqw;">22°C</div>
                            <div style="font-size:0.85cqw; color:var(--text-dim);">Partly cloudy · Wind 14 km/h NW · 97.5 kPa</div>
                        </div>
                        ${[["NOW", "22°", "fa-cloud-sun"], ["18:00", "20°", "fa-cloud-rain"], ["19:00", "18°", "fa-cloud-showers-heavy"], ["20:00", "17°", "fa-moon"], ["21:00", "16°", "fa-moon"]].map(([h, t, ic], i) => `
                            <div class="control-row" style="padding:0.8cqh 0.5cqw;">
                                <span class="num" style="width:3.2cqw; color:var(--text-muted);">${h}</span>
                                <i class="fa-solid ${ic}" style="color:${i === 1 || i === 2 ? "#38bdf8" : "#fbbf24"}"></i>
                                <strong class="num" style="margin-left:auto;">${t}</strong>
                            </div>`).join("")}
                    </div>
                </div>`;
            tickFn = () => drawRadar(bodyEl.querySelector("#WeatherRadarCanvas"), { time: localTime, accent: hmi.accent });
            break;
        }

        case "arcade": {
            bodyEl.innerHTML = `
                <div style="display:flex; flex-direction:column; height:100%; gap:1cqh;">
                    <div style="display:flex; align-items:center; justify-content:space-between;">
                        <div class="perm-chip"><i class="fa-solid fa-square-parking" style="color:var(--ok)"></i> PARKED INTERLOCK · GEAR <b id="ArcadeGearLbl">${hmi.gear}</b></div>
                        <div style="font-family:'Chakra Petch',monospace; color:var(--text-dim);">HIGH SCORE <b class="accent-text" id="ArcadeHigh">1,240</b> · CURRENT <b id="ArcadeScore">0</b></div>
                    </div>
                    <div style="position:relative; flex:1; min-height:0; border-radius:12px; overflow:hidden; border:1px solid rgba(168,85,247,0.3);">
                        <canvas id="PulseBreakerCanvas" style="width:100%; height:100%; display:block;"></canvas>
                        <div id="ArcadeLockOverlay" style="position:absolute; inset:0; display:${hmi.gear === "P" ? "none" : "flex"}; align-items:center; justify-content:center; flex-direction:column; gap:1cqh; background:rgba(5,6,10,0.88);">
                            <i class="fa-solid fa-lock" style="font-size:2.4cqw; color:var(--danger);"></i>
                            <strong>Shift to P to play Parked Game Center</strong>
                            <button class="hmi-btn accent-btn" id="ArcadeShiftP">Shift to Park</button>
                        </div>
                    </div>
                </div>`;
            const game = new PulseBreakerGame(bodyEl.querySelector("#PulseBreakerCanvas"), { accent: "#a855f7" });
            game.running = hmi.gear === "P";
            game.onScore = (s) => { bodyEl.querySelector("#ArcadeScore").textContent = s.toLocaleString(); };
            bodyEl.querySelector("#ArcadeShiftP").onclick = () => actions.setGear("P");
            cleanupFn = () => game.destroy();
            tickFn = (dt) => {
                const parked = hmi.gear === "P";
                game.running = parked;
                bodyEl.querySelector("#ArcadeLockOverlay").style.display = parked ? "none" : "flex";
                bodyEl.querySelector("#ArcadeGearLbl").textContent = hmi.gear;
                if (parked) game.update(dt);
            };
            break;
        }

        case "valet": {
            bodyEl.innerHTML = `
                <div style="max-width:42cqw; margin:0 auto; display:flex; flex-direction:column; gap:1.4cqh;">
                    <div class="control-card" style="text-align:center; border-color:${hmi.valetArmed ? "rgba(255,122,26,0.5)" : "var(--line)"};">
                        <i class="fa-solid fa-shield-halved" style="font-size:2.6cqw; color:${hmi.valetArmed ? "var(--accent)" : "var(--text-muted)"};"></i>
                        <h3 style="font-size:1.4cqw; margin-top:0.8cqh;">${hmi.valetArmed ? "Valet Guard ARMED" : "Valet Guard Disarmed"}</h3>
                        <p style="font-size:0.88cqw; color:var(--text-dim); margin-top:0.5cqh;">Caps speed at <b>40 km/h</b> · Limits torque to <b>35%</b> · Locks frunk &amp; gear tunnel · <b>5 km</b> geo-fence phone alert</p>
                    </div>
                    <div class="dialpad-display" id="ValetPinDisplay">••••</div>
                    <div class="dialpad-grid" id="ValetKeypad">
                        ${[1, 2, 3, 4, 5, 6, 7, 8, 9, "C", 0, "⌫"].map(k => `<button data-pin="${k}">${k}</button>`).join("")}
                    </div>
                </div>`;
            let pin = "";
            bodyEl.querySelectorAll("[data-pin]").forEach(b => {
                b.onclick = () => {
                    const k = b.dataset.pin;
                    if (k === "C") pin = "";
                    else if (k === "⌫") pin = pin.slice(0, -1);
                    else if (pin.length < 4) pin += k;
                    bodyEl.querySelector("#ValetPinDisplay").textContent = (pin.replace(/./g, "•") + "••••").slice(0, 4);
                    if (pin.length === 4) {
                        hmi.valetArmed = !hmi.valetArmed;
                        hmi.hotspots.diff = hmi.valetArmed;
                        actions.toast(hmi.valetArmed ? `Valet Guard ARMED · 40 km/h cap · frunk locked` : "Valet Guard disarmed — full torque restored", "fa-shield-halved");
                        MountAppSheet(app, ctx);
                    }
                };
            });
            break;
        }

        case "carplay": {
            bodyEl.innerHTML = `
                <div class="full-app-grid">
                    <div style="display:flex; justify-content:center;">
                        <div style="width:22cqw; border-radius:18px; overflow:hidden; border:2px solid #334155; background:#0f172a; box-shadow:0 20px 50px rgba(0,0,0,0.6);">
                            <div style="padding:0.8cqh 1cqw; background:#020617; display:flex; justify-content:space-between; font-size:0.78cqw; color:#94a3b8;"><span>Jordan's Phone</span><span>5 GHz · 12 ms</span></div>
                            <canvas id="CarplayMiniMap" style="width:100%; height:14cqh; display:block;"></canvas>
                            <div style="padding:1.2cqh 1cqw; display:flex; align-items:center; gap:0.8cqw;">
                                <div class="vinyl-thumb" style="width:3cqw; height:3cqw; min-width:32px; min-height:32px;"><span class="vinyl-label"></span></div>
                                <div><strong style="font-size:0.9cqw;">${MediaTracks[hmi.media.trackIndex].title}</strong><div style="font-size:0.76cqw; color:#94a3b8;">${MediaTracks[hmi.media.trackIndex].artist}</div></div>
                            </div>
                        </div>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:1.2cqh; justify-content:center;">
                        <h3 style="font-size:1.4cqw; font-weight:500;">Wireless Phone Projection</h3>
                        <p style="color:var(--text-dim); font-size:0.94cqw; line-height:1.5;">Low-latency Wi-Fi Direct session with native Frontier OS dock, dual-zone climate and automatic rear-camera override on Reverse.</p>
                        <div class="control-card">
                            <div class="control-row"><div class="control-row-lbl"><i class="fa-solid fa-wifi"></i><div>Projection Session<small>5 GHz Wi-Fi Direct · 1600×900</small></div></div>${toggleHtml("carplay", hmi.carplayConnected)}</div>
                            <div class="control-row"><div class="control-row-lbl"><i class="fa-solid fa-microphone"></i><div>Steering Voice Key<small>Long-press passes to phone assistant</small></div></div>${toggleHtml("voicePass", true)}</div>
                        </div>
                    </div>
                </div>`;
            bodyEl.querySelector('[data-toggle="carplay"]').onclick = (e) => { hmi.carplayConnected = !hmi.carplayConnected; e.currentTarget.classList.toggle("active", hmi.carplayConnected); actions.toast(hmi.carplayConnected ? "Phone projection connected" : "Phone projection disconnected", "fa-mobile-screen"); };
            bodyEl.querySelector('[data-toggle="voicePass"]').onclick = (e) => e.currentTarget.classList.toggle("active");
            tickFn = () => drawNavigationMap(bodyEl.querySelector("#CarplayMiniMap"), { time: localTime, accent: "#38bdf8", night: true });
            break;
        }

        case "phone": {
            bodyEl.innerHTML = `
                <div class="full-app-grid">
                    <div>
                        <div class="app-section-lbl" style="margin-top:0;">FAVORITES &amp; RECENTS</div>
                        <div class="queue-list">
                            ${[
                                ["Maya", "Mobile · 2 min ago", "fa-user", "#22c55e"],
                                ["Frontier Service Benoni", "Workshop · Yesterday", "fa-wrench", "#ff7a1a"],
                                ["Roadside Assistance 24/7", "Emergency priority", "fa-truck-medical", "#ff2d55"],
                                ["Liam — Trail Group", "Mobile · Friday", "fa-user", "#38bdf8"]
                            ].map(([n, s, ic, col]) => `
                                <div class="queue-row">
                                    <div class="profile-avatar" style="background:${col}33; color:${col};"><i class="fa-solid ${ic}"></i></div>
                                    <div class="queue-meta"><strong>${n}</strong><span>${s}</span></div>
                                    <button class="hmi-btn small" data-call="${n}" style="color:var(--ok);"><i class="fa-solid fa-phone"></i> Call</button>
                                </div>`).join("")}
                        </div>
                    </div>
                    <div>
                        <div class="dialpad-display" id="PhoneNumberDisplay">&nbsp;</div>
                        <div class="dialpad-grid" id="PhoneKeypad">
                            ${[["1", ""], ["2", "ABC"], ["3", "DEF"], ["4", "GHI"], ["5", "JKL"], ["6", "MNO"], ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"], ["*", ""], ["0", "+"], ["#", ""]].map(([k, s]) => `<button data-digit="${k}">${k}<small>${s}</small></button>`).join("")}
                        </div>
                        <div style="display:flex; justify-content:center; gap:1cqw; margin-top:1.4cqh;">
                            <button class="hmi-btn" id="PhoneBackspace"><i class="fa-solid fa-delete-left"></i></button>
                            <button class="hmi-btn accent-btn" id="PhoneCallBtn" style="background:var(--ok); color:#04120b;"><i class="fa-solid fa-phone"></i> Call</button>
                        </div>
                    </div>
                </div>`;
            let digits = "";
            const upd = () => { bodyEl.querySelector("#PhoneNumberDisplay").textContent = digits || "Enter number"; };
            bodyEl.querySelectorAll("[data-digit]").forEach(b => { b.onclick = () => { if (digits.length < 16) digits += b.dataset.digit; upd(); }; });
            bodyEl.querySelector("#PhoneBackspace").onclick = () => { digits = digits.slice(0, -1); upd(); };
            const startCall = (who) => actions.toast(`Calling ${who} via Jordan's Phone…`, "fa-phone");
            bodyEl.querySelector("#PhoneCallBtn").onclick = () => digits ? startCall(digits) : actions.toast("Enter a number or choose a favorite", "fa-phone");
            bodyEl.querySelectorAll("[data-call]").forEach(b => { b.onclick = () => startCall(b.dataset.call); });
            break;
        }

        case "theme":
        case "settings": {
            const isTheme = app.id === "theme";
            bodyEl.innerHTML = `
                <div class="full-app-grid" style="align-items:start;">
                    <div>
                        <div class="app-section-lbl" style="margin-top:0;">HMI ACCENT THEME <span>UI + Calipers + Turntable</span></div>
                        <div class="control-card">
                            ${Object.entries(AccentThemes).map(([k, t]) => `
                                <div class="control-row" style="cursor:pointer;" data-accent="${k}">
                                    <div class="control-row-lbl"><span class="swatch" style="--sw:${t.hex}; width:1.8cqw; height:1.8cqw; min-width:20px; min-height:20px;"></span><div>${t.label}<small>${t.hex.toUpperCase()}</small></div></div>
                                    <i class="fa-solid ${hmi.accentKey === k ? "fa-circle-check" : "fa-circle"}" style="color:${hmi.accentKey === k ? t.hex : "var(--line-strong)"};"></i>
                                </div>`).join("")}
                        </div>
                        <div class="app-section-lbl">EXTERIOR CLEARCOAT PAINT <span id="PaintNameLbl">${hmi.paintName}</span></div>
                        <div class="control-card">
                            <div class="swatch-row" id="PaintSwatches">
                                ${PaintFinishes.map(p => `<button class="swatch ${hmi.paintColor.toLowerCase() === p.hex ? "active" : ""}" style="--sw:${p.hex}" data-paint="${p.hex}" data-pname="${p.name}" title="${p.name}"></button>`).join("")}
                            </div>
                            <button class="hmi-btn small subtle" id="PreviewPaint3dBtn" style="margin-top:1.1cqh;"><i class="fa-solid fa-cube"></i> Preview on 3D Vehicle</button>
                        </div>
                    </div>
                    <div>
                        ${wallpaperInlineCardHtml(actions)}
                        <div class="app-section-lbl">VEHICLE &amp; DISPLAY UNITS</div>
                        <div class="control-card">
                            <div class="slider-row" style="padding-top:0;">
                                <div class="slider-head"><span>Speed &amp; Distance</span><strong>${hmi.units === "metric" ? "km/h · km" : "mph · miles"}</strong></div>
                                <div class="seg-full" id="UnitsSeg">
                                    <button data-units="metric" class="${hmi.units === "metric" ? "active" : ""}">KM/H (027)</button>
                                    <button data-units="imperial" class="${hmi.units === "imperial" ? "active" : ""}">MPH (88)</button>
                                </div>
                            </div>
                            <div class="control-row">
                                <div class="control-row-lbl"><i class="fa-solid fa-gear"></i><div>Transmission Gear<small>Games &amp; video require P</small></div></div>
                                <div class="seg-full" style="min-width:11cqw;" id="SettingsGearSeg">
                                    ${["P", "R", "N", "D"].map(g => `<button data-gear="${g}" class="${hmi.gear === g ? "active" : ""}">${g}</button>`).join("")}
                                </div>
                            </div>
                            <div class="slider-row">
                                <div class="slider-head"><span>Center-Stack Brightness</span><strong id="BrightnessVal">${Math.round(hmi.brightness * 100)}%</strong></div>
                                <input type="range" id="BrightnessSlider" min="40" max="110" value="${Math.round(hmi.brightness * 100)}">
                            </div>
                            <div class="control-row">
                                <div class="control-row-lbl"><i class="fa-solid fa-rotate"></i><div>Idle 3D Turntable Orbit<small>Slowly orbits vehicle after 8 s idle</small></div></div>
                                ${toggleHtml("autoOrbit", hmi.autoOrbit)}
                            </div>
                        </div>
                        ${!isTheme ? `
                        <div class="control-card" style="margin-top:1.2cqh;">
                            <div class="control-row"><span>Frontier OS Version</span><strong class="num">4.2.0 (WebGL2)</strong></div>
                            <div class="control-row"><span>Internal Storage</span><span class="num" style="color:var(--text-dim);">118.4 GB free / 128 GB</span></div>
                            <div style="display:flex; gap:0.6cqw; margin-top:0.9cqh;">
                                <button class="hmi-btn small danger" id="FactoryResetBtn"><i class="fa-solid fa-rotate-left"></i> Reset Launcher &amp; Apps</button>
                            </div>
                        </div>` : ""}
                    </div>
                </div>`;
            bodyEl.querySelectorAll("[data-accent]").forEach(r => {
                r.onclick = () => { actions.setAccent(r.dataset.accent); MountAppSheet(app, ctx); };
            });
            bodyEl.querySelectorAll("[data-paint]").forEach(b => {
                b.onclick = () => {
                    hmi.paintColor = b.dataset.paint; hmi.paintName = b.dataset.pname;
                    vehicle.setPaintColor(hmi.paintColor);
                    bodyEl.querySelector("#PaintNameLbl").textContent = hmi.paintName;
                    bodyEl.querySelectorAll("[data-paint]").forEach(x => x.classList.toggle("active", x === b));
                    actions.savePreferences();
                };
            });
            bodyEl.querySelector("#PreviewPaint3dBtn").onclick = () => actions.toast(`Exterior set to ${hmi.paintName} — tap Home to view turntable`, "fa-car");
            bodyEl.querySelectorAll("[data-units]").forEach(b => { b.onclick = () => { actions.setUnits(b.dataset.units); MountAppSheet(app, ctx); }; });
            bodyEl.querySelectorAll("[data-gear]").forEach(b => { b.onclick = () => { actions.setGear(b.dataset.gear); MountAppSheet(app, ctx); }; });
            const br = bodyEl.querySelector("#BrightnessSlider");
            sliderFill(br);
            br.oninput = () => { hmi.brightness = +br.value / 100; sliderFill(br); bodyEl.querySelector("#BrightnessVal").textContent = `${br.value}%`; document.getElementById("HmiScreen").style.filter = `brightness(${hmi.brightness})`; };
            bodyEl.querySelector('[data-toggle="autoOrbit"]').onclick = (e) => { hmi.autoOrbit = !hmi.autoOrbit; vehicle.autoOrbit = hmi.autoOrbit; e.currentTarget.classList.toggle("active", hmi.autoOrbit); };
            const fr = bodyEl.querySelector("#FactoryResetBtn");
            if (fr) fr.onclick = () => actions.resetAll();
            bindWallpaperInlineCard(bodyEl, actions);
            break;
        }

        case "files": {
            const rows = [
                ["fa-video", "#ff2d55", "Dashcam & Sentry Clips", `${hmi.clips.length} captured frames · Event locked`, `${(hmi.clips.length * 0.18 + 4.2).toFixed(1)} GB`],
                ["fa-map", "#38bdf8", "Offline Navigation Maps", "Gauteng · Antwerpen · Western Cape", "6.8 GB"],
                ["fa-music", "#3dd68c", "USB Lossless Audio", "FLAC 24-bit · 142 tracks", "2.4 GB"],
                ["fa-car-burst", "#ff7a1a", "Off-Road Trail Recordings", "Pitch/roll logs · GPX exports", "312 MB"],
                ["fa-box", "#a855f7", "Frontier Market Packages", `${ctx.installedStoreIds.length} installed apps`, `${(ctx.installedStoreIds.length * 48 / 1024).toFixed(2)} GB`]
            ];
            bodyEl.innerHTML = `
                <div class="control-card" style="margin-bottom:1.4cqh; display:flex; align-items:center; gap:1.2cqw;">
                    <i class="fa-solid fa-hard-drive" style="font-size:1.8cqw; color:var(--accent);"></i>
                    <div style="flex:1;">
                        <div style="display:flex; justify-content:space-between; font-size:0.92cqw;"><strong>Frontier NVMe + USB 3.2</strong><span class="num">9.6 GB used · 118.4 GB free</span></div>
                        <div class="bar-meter"><span style="width:7.5%"></span></div>
                    </div>
                </div>
                <div class="file-list">
                    ${rows.map(([ic, col, title, sub, size]) => `
                        <div class="file-row">
                            <i class="fa-solid ${ic}" style="color:${col};"></i>
                            <div class="file-row-meta"><strong>${title}</strong><span>${sub}</span></div>
                            <span class="num" style="color:var(--text-dim); font-size:0.86cqw;">${size}</span>
                            <button class="hmi-btn small subtle">Open</button>
                        </div>`).join("")}
                </div>`;
            bodyEl.querySelectorAll(".file-row .hmi-btn").forEach((b, i) => {
                b.onclick = () => {
                    const targets = ["dashcam", "navigation", "media", "offroad", "market"];
                    actions.openApp(targets[i]);
                };
            });
            break;
        }

        case "clock": {
            bodyEl.innerHTML = `
                <div class="full-app-grid">
                    <div style="display:flex; flex-direction:column; align-items:center; gap:1cqh;">
                        <canvas id="AnalogClockCanvas" style="width:18cqw; height:18cqw; max-width:32cqh; max-height:32cqh;"></canvas>
                        <div class="num" id="DigitalClockBig" style="font-size:2cqw;">17:30:00</div>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:1.2cqh;">
                        <div class="control-card">
                            <div class="control-row"><span>Johannesburg · SAST</span><strong class="num" id="WcJhb">17:30</strong></div>
                            <div class="control-row"><span>Antwerpen · CET</span><strong class="num" id="WcAnt">16:30</strong></div>
                            <div class="control-row"><span>Detroit · EST</span><strong class="num" id="WcDet">10:30</strong></div>
                        </div>
                        <div class="control-card" style="text-align:center;">
                            <div class="app-section-lbl" style="justify-content:center; margin-top:0;">STOPWATCH</div>
                            <div class="num" id="StopwatchVal" style="font-size:2.2cqw;">00:00.0</div>
                            <div style="display:flex; gap:0.6cqw; justify-content:center; margin-top:1cqh;">
                                <button class="hmi-btn accent-btn small" id="SwStartBtn">${hmi.stopwatchRunning ? "Pause" : "Start"}</button>
                                <button class="hmi-btn small" id="SwResetBtn">Reset</button>
                            </div>
                        </div>
                    </div>
                </div>`;
            bodyEl.querySelector("#SwStartBtn").onclick = (e) => { hmi.stopwatchRunning = !hmi.stopwatchRunning; e.currentTarget.textContent = hmi.stopwatchRunning ? "Pause" : "Start"; };
            bodyEl.querySelector("#SwResetBtn").onclick = () => { hmi.stopwatchMs = 0; hmi.stopwatchRunning = false; bodyEl.querySelector("#SwStartBtn").textContent = "Start"; };
            tickFn = (dt) => {
                if (hmi.stopwatchRunning) hmi.stopwatchMs += dt * 1000;
                const now = new Date();
                drawAnalogClock(bodyEl.querySelector("#AnalogClockCanvas"), { date: now, accent: hmi.accent });
                const fmtTz = (tz) => now.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
                bodyEl.querySelector("#DigitalClockBig").textContent = now.toLocaleTimeString("en-GB");
                bodyEl.querySelector("#WcJhb").textContent = fmtTz("Africa/Johannesburg");
                bodyEl.querySelector("#WcAnt").textContent = fmtTz("Europe/Brussels");
                bodyEl.querySelector("#WcDet").textContent = fmtTz("America/Detroit");
                const s = hmi.stopwatchMs / 1000;
                bodyEl.querySelector("#StopwatchVal").textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}.${Math.floor((s % 1) * 10)}`;
            };
            break;
        }

        case "calendar": {
            const firstDow = 2; // Dec 1 2026 = Tuesday (Sun=0 index -> 2)
            const daysInMonth = 31;
            const cells = [];
            for (let i = 0; i < firstDow; i++) cells.push(`<span></span>`);
            for (let d = 1; d <= daysInMonth; d++) {
                const ev = [6, 12, 18, 24].includes(d);
                cells.push(`<button class="cal-day ${d === 6 ? "today" : ""} ${ev ? "has-event" : ""}" data-day="${d}">${d}</button>`);
            }
            bodyEl.innerHTML = `
                <div class="full-app-grid" style="align-items:start;">
                    <div class="control-card">
                        <div class="cal-header"><h3>December 2026</h3><span class="accent-text">Sunday 6</span></div>
                        <div class="cal-grid">
                            ${["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map(d => `<div class="cal-dow">${d}</div>`).join("")}
                            ${cells.join("")}
                        </div>
                    </div>
                    <div>
                        <div class="app-section-lbl" style="margin-top:0;">UPCOMING · ROUTE-LINKED</div>
                        <div class="queue-list">
                            ${[
                                ["17:45", "Dinner Reservation", "Beethovenstr. 4 · Tap to navigate", 0],
                                ["09:00", "Trail Run — Hartbeespoort", "Mon 7 Dec · Off-Road Pro recommended", 3],
                                ["18:30", "Flight SA — OR Tambo", "Wed 9 Dec · 21.8 km · 24 min", 2]
                            ].map(([tm, t, s, dest]) => `
                                <button class="queue-row" data-calnav="${dest}">
                                    <span class="queue-idx accent-text">${tm}</span>
                                    <div class="queue-meta"><strong>${t}</strong><span>${s}</span></div>
                                    <i class="fa-solid fa-location-arrow" style="color:var(--accent);"></i>
                                </button>`).join("")}
                        </div>
                    </div>
                </div>`;
            bodyEl.querySelectorAll("[data-day]").forEach(b => { b.onclick = () => actions.toast(`December ${b.dataset.day}, 2026 selected`, "fa-calendar"); });
            bodyEl.querySelectorAll("[data-calnav]").forEach(b => { b.onclick = () => { hmi.navDestIndex = +b.dataset.calnav; actions.openApp("navigation"); }; });
            break;
        }

        case "calculator": {
            bodyEl.innerHTML = `
                <div class="calc-wrap">
                    <div class="calc-display"><div class="calc-sub" id="CalcSub">&nbsp;</div><div id="CalcMain">0</div></div>
                    <div class="calc-grid">
                        ${["C", "±", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "0", ".", "⌫", "="].map(k => {
                            const cls = k === "=" ? "eq" : (["÷", "×", "−", "+", "%"].includes(k) ? "op" : "");
                            const span = k === "0" ? 'style="grid-column:span 1;"' : "";
                            return `<button class="${cls}" data-calc="${k}" ${span}>${k}</button>`;
                        }).join("")}
                    </div>
                    <div style="display:flex; gap:0.6cqw;">
                        <button class="hmi-btn small subtle" id="CalcTripBtn" style="flex:1;">Trip: 18.4 kWh × R4.85 / 100 km</button>
                    </div>
                </div>`;
            let cur = "0", prev = null, op = null, fresh = true;
            const compute = (a, b, o) => o === "+" ? a + b : o === "−" ? a - b : o === "×" ? a * b : o === "÷" ? (b === 0 ? NaN : a / b) : b;
            const show = (expr = "") => {
                bodyEl.querySelector("#CalcMain").textContent = cur;
                bodyEl.querySelector("#CalcSub").innerHTML = expr || "&nbsp;";
            };
            bodyEl.querySelectorAll("[data-calc]").forEach(b => {
                b.onclick = () => {
                    const k = b.dataset.calc;
                    if (/^[0-9]$/.test(k)) {
                        cur = fresh || cur === "0" ? k : (cur.length < 12 ? cur + k : cur);
                        fresh = false;
                    } else if (k === ".") {
                        if (fresh) { cur = "0."; fresh = false; } else if (!cur.includes(".")) cur += ".";
                    } else if (k === "C") { cur = "0"; prev = null; op = null; fresh = true; }
                    else if (k === "⌫") { cur = cur.length > 1 ? cur.slice(0, -1) : "0"; }
                    else if (k === "±") { cur = String(-parseFloat(cur || "0")); }
                    else if (["+", "−", "×", "÷"].includes(k)) {
                        if (prev != null && op && !fresh) { cur = String(+compute(prev, parseFloat(cur), op).toFixed(8)); }
                        prev = parseFloat(cur); op = k; fresh = true;
                        show(`${prev} ${op}`); return;
                    } else if (k === "=") {
                        if (prev != null && op) {
                            const res = compute(prev, parseFloat(cur), op);
                            show(`${prev} ${op} ${cur} =`);
                            cur = Number.isFinite(res) ? String(+res.toFixed(8)) : "Error";
                            prev = null; op = null; fresh = true; return;
                        }
                    }
                    show(prev != null && op ? `${prev} ${op}` : "");
                };
            });
            bodyEl.querySelector("#CalcTripBtn").onclick = () => {
                cur = "89.24"; prev = null; op = null; fresh = true;
                show("18.4 × 4.85 = ZAR / 100 km");
            };
            break;
        }

        case "tpms": {
            bodyEl.innerHTML = `
                <div class="app-section-lbl" style="margin-top:0;">4-WHEEL TPMS &amp; DAMPER TRAVEL <span>Cold target 35 PSI</span></div>
                <div class="telemetry-grid" style="grid-template-columns:repeat(2,1fr); max-width:56cqw; margin:0 auto;">
                    ${["Front Left (FL)", "Front Right (FR)", "Rear Left (RL)", "Rear Right (RR)"].map((lbl, i) => `
                        <div class="telemetry-box" style="padding:1.8cqh 1.4cqw;">
                            <div class="tb-lbl"><i class="fa-solid fa-circle-dot"></i> ${lbl}</div>
                            <div style="display:flex; align-items:baseline; justify-content:space-between; margin-top:0.6cqh;">
                                <div class="tb-val" id="TpmsPsi_${i}">${hmi.psi[i]} <small>PSI</small></div>
                                <div class="num" style="color:var(--text-dim); font-size:1.1cqw;" id="TpmsTemp_${i}">${hmi.tyreTemp[i]}°C</div>
                            </div>
                            <div class="bar-meter"><span style="width:${(hmi.psi[i] / 50) * 100}%"></span></div>
                            <div style="font-size:0.78cqw; color:var(--ok); margin-top:0.6cqh;"><i class="fa-solid fa-circle-check"></i> Nominal · Damper ${[98, 96, 104, 101][i]} mm</div>
                        </div>`).join("")}
                </div>
                <div style="display:flex; justify-content:center; margin-top:1.6cqh;">
                    <button class="hmi-btn accent-btn" id="TpmsCalibrateBtn"><i class="fa-solid fa-check"></i> Set Current Pressures as Reference</button>
                </div>`;
            bodyEl.querySelector("#TpmsCalibrateBtn").onclick = () => actions.toast("TPMS reference pressures learned at 35–36 PSI", "fa-circle-check");
            tickFn = (dt, t) => {
                for (let i = 0; i < 4; i++) {
                    const psi = hmi.psi[i] + Math.sin(t * 0.4 + i) * 0.2;
                    bodyEl.querySelector(`#TpmsPsi_${i}`).innerHTML = `${psi.toFixed(1)} <small>PSI</small>`;
                    bodyEl.querySelector(`#TpmsTemp_${i}`).textContent = `${(hmi.tyreTemp[i] + Math.sin(t * 0.3 + i) * 0.4).toFixed(1)}°C`;
                }
            };
            break;
        }

        case "browser":
        default: {
            bodyEl.innerHTML = `
                <div class="full-app-grid" style="align-items:start;">
                    <div class="control-card">
                        <div class="app-section-lbl" style="margin-top:0;"><i class="fa-solid fa-book-open"></i> FRONTIER OWNER MANUAL · OFFLINE</div>
                        <h3 style="font-size:1.35cqw; font-weight:500; margin-bottom:0.8cqh;">Center-Stack Launcher &amp; Market</h3>
                        <p style="color:var(--text-dim); font-size:0.94cqw; line-height:1.6; user-select:text;">
                            Your Frontier center stack renders the real ControlVehicle geometry on a shared WebGL2 surface.
                            Swipe or press <b>A</b> to open the Android app grid, long-press <b>Edit Layout</b> to reorder icons,
                            and open <b>Frontier Market</b> (<b>M</b>) to install driving, telemetry, media and parked-game apps directly onto your launcher.
                        </p>
                        <div style="display:flex; gap:0.6cqw; margin-top:1.4cqh;">
                            <a class="hmi-btn accent-btn" href="./index.html" style="text-decoration:none;">3D Cockpit Workbench</a>
                            <a class="hmi-btn subtle" href="./TabletHmi.html" style="text-decoration:none;">Slang SDF Tablet</a>
                        </div>
                    </div>
                    <div class="queue-list">
                        ${[
                            ["fa-shield-halved", "Rear-Wheel Steering & CrabWalk", "Up to 10° counter-phase rear steering tightens turning radius below 40 km/h."],
                            ["fa-lock", "Differential Locks", "Front and rear e-lockers enforce a 50/50 split for low-traction rock crawl."],
                            ["fa-bolt", "350 kW DC Fast Charging", "Precondition the 800V pack 20 min before arrival for an 18-minute 10–80% session."]
                        ].map(([ic, t, s]) => `
                            <div class="control-card">
                                <strong style="display:flex; gap:0.5cqw; align-items:center; font-size:0.98cqw;"><i class="fa-solid ${ic} accent-text"></i> ${t}</strong>
                                <p style="font-size:0.84cqw; color:var(--text-dim); margin-top:0.5cqh; line-height:1.45;">${s}</p>
                            </div>`).join("")}
                    </div>
                </div>`;
            break;
        }
    }

    if (tickFn) tickFn(0, 0);
    return {
        with3d,
        tick(dt) {
            localTime += dt;
            if (tickFn && document.getElementById("AppView").classList.contains("active")) tickFn(dt, localTime);
        },
        cleanup() { if (cleanupFn) cleanupFn(); }
    };
}
