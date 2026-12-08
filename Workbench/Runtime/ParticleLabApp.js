/*============================================================================================================================================
                                                PARTICLELABAPP.JS
============================================================================================================================================*/
// Standalone rapid-prototyping UI for XParticle3DEngine (true perspective 3D particle wallpapers).

import {
    RAMP_MODES,
    FORM_SCHEMAS,
    GLOBAL_DEFAULTS,
    XParticle3DPresets,
    ClonePreset,
    NormalizePreset,
    XParticle3DEngine
} from "./XParticle3DEngine.js";

const STORAGE_DRAFT = "frontier.particlelab.draft.v1";
const STORAGE_CUSTOMS = "frontier.particlelab.customs.v1";
const $ = id => document.getElementById(id);

const els = {
    canvas: $("LabCanvas"), viewport: $("LabViewport"),
    rendererChip: $("LabRendererChip"), fpsChip: $("LabFpsChip"), pointsChip: $("LabPointsChip"), linesChip: $("LabLinesChip"),
    aspectSelect: $("AspectSelect"), aspectFrame: $("AspectFrame"), safeOverlay: $("HmiSafeOverlay"), safeBtn: $("SafeAreaBtn"),
    refPinBtn: $("RefPinBtn"), refPin: $("RefPin"), refPinDrag: $("RefPinDrag"), refPinImg: $("RefPinImg"),
    refOverlayImg: $("RefOverlayImg"), refBlend: $("RefBlendRange"), refBlendVal: $("RefBlendVal"),
    refFile: $("RefFileInput"), jsonFile: $("JsonFileInput"),
    gridBtn: $("GridBtn"), captureBtn: $("CaptureBtn"), hideUiBtn: $("HideUiBtn"), pureExitBtn: $("PureExitBtn"),
    presetList: $("PresetList"), presetCount: $("PresetCountLbl"), presetSearch: $("PresetSearch"), familyChips: $("PresetFamilyChips"),
    saveCustomBtn: $("SaveCustomBtn"), importJsonBtn: $("ImportJsonBtn"), clearCustomsBtn: $("ClearCustomsBtn"),
    stageRef: $("StageRef"), stageName: $("StagePresetName"), stageForm: $("StageFormName"), stageNote: $("StageNote"), dirtyDot: $("DirtyDot"),
    camDock: $("CamDock"), camOrbitBtn: $("CamOrbitBtn"),
    nameInput: $("PresetNameInput"), formSelect: $("FormSelect"), formGroupTag: $("FormGroupTag"),
    duplicateBtn: $("DuplicateBtn"), resetBtn: $("ResetPresetBtn"), mutateBtn: $("MutateBtn"), diceBtn: $("DiceBtn"),
    formControls: $("FormControls"), forceControls: $("ForceControls"), particleControls: $("ParticleControls"),
    colorControls: $("ColorControls"), opticsControls: $("OpticsControls"), cameraControls: $("CameraControls"),
    jsonBox: $("JsonBox"), applyJsonBtn: $("ApplyJsonBtn"), copyJsonBtn: $("CopyJsonBtn"), copyJsBtn: $("CopyJsBtn"), downloadJsonBtn: $("DownloadJsonBtn"),
    playBtn: $("PlayBtn"), stepBackBtn: $("StepBackBtn"), stepFwdBtn: $("StepFwdBtn"),
    timeLabel: $("TimeLabel"), timeScrub: $("TimeScrub"), speedRange: $("SpeedRange"), speedLabel: $("SpeedLabel"),
    qualitySelect: $("QualitySelect"), toastStack: $("LabToastStack")
};

const PALETTES = {
    Koi: ["#ff9c42", "#5d9bff", "#b088ff", "#ffd47c"],
    Halo: ["#dcf6f8", "#9fd4de", "#f4fcfd", "#6f9ca8"],
    Abyss: ["#1b8dff", "#c4ecff", "#0a49c4", "#effaff"],
    Emerald: ["#2bff88", "#22c8ff", "#a4ffbe", "#0e86b8"],
    Magma: ["#ff7a2f", "#ff3d81", "#9b6bff", "#ffd27a"],
    Aurora: ["#45ffd0", "#3aa0ff", "#a47bff", "#d6fff2"]
};

const state = {
    activeId: "koi3d",
    sourceJson: "",
    family: "All",
    search: "",
    customs: [],
    thumbUrls: new Map(),
    thumbQueue: [],
    thumbBusy: false,
    controlRefs: [],
    colorRefs: [],
    draftTimer: 0,
    jsonTimer: 0,
    jsonEditing: false,
    scrubbing: false,
    aspect: "16:9",
    safeVisible: true,
    pure: false,
    refLoaded: false
};

function toast(msg, icon = "fa-check") {
    const el = document.createElement("div");
    el.className = "lab-toast";
    el.innerHTML = `<i class="fa-solid ${icon}"></i><span></span>`;
    el.querySelector("span").textContent = msg;
    els.toastStack.appendChild(el);
    setTimeout(() => { el.style.opacity = "0"; el.style.transition = "opacity .25s"; }, 2200);
    setTimeout(() => el.remove(), 2550);
}

function safeRead(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
}
function safeWrite(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* quota / private mode */ }
}
function fmtNum(v, step = 0.01) {
    const n = +v;
    if (!Number.isFinite(n)) return "0";
    if (step >= 1) return String(Math.round(n));
    if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString("en-US");
    const dec = step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
    return n.toFixed(dec).replace(/\.?0+$/, m => (m.includes(".") ? "" : m)) || "0";
}
function setRangeFill(input) {
    const min = +input.min || 0, max = +input.max || 100, val = +input.value || 0;
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    input.style.setProperty("--fill", `${Math.max(0, Math.min(100, pct))}%`);
}

// ── Engine boot ───────────────────────────────────────────────────────────────
const engine = new XParticle3DEngine(els.canvas);
const shortRenderer = /swiftshader/i.test(engine.rendererName) ? "SwiftShader" : engine.software ? "Software GL" : "GPU WebGL2";
els.rendererChip.textContent = `${shortRenderer} · ${engine.rtType === 1016 ? "HDR16F" : "LDR"}`;
els.rendererChip.title = `${engine.rendererName} · cap ${engine.maxParticles.toLocaleString()} particles / ${engine.maxLines} filaments`;

state.customs = (Array.isArray(safeRead(STORAGE_CUSTOMS, [])) ? safeRead(STORAGE_CUSTOMS, []) : [])
    .filter(c => c && c.id && c.formId)
    .map(c => NormalizePreset(c));

function allPresets() { return [...XParticle3DPresets, ...state.customs]; }
function findPreset(id) { return allPresets().find(p => p.id === id) || XParticle3DPresets[0]; }

// Initial preset: ?preset=<id> wins, otherwise saved draft, otherwise Silk Koi 3D.
const params = new URLSearchParams(location.search);
const requestedId = params.get("preset");
const draft = safeRead(STORAGE_DRAFT, null);
const initial = params.get("fresh") === "1"
    ? findPreset(requestedId || "koi3d")
    : requestedId
        ? findPreset(requestedId)
        : (draft?.preset?.formId ? NormalizePreset(draft.preset) : findPreset("koi3d"));

state.activeId = initial.id;
engine.applyPreset(initial, { snapCamera: true, keepTime: false });
if (Number.isFinite(+draft?.simTime) && !requestedId) engine.seek(+draft.simTime);
state.sourceJson = JSON.stringify(findPreset(initial.id));

if (params.get("aspect")) state.aspect = params.get("aspect");
if (params.get("safe") === "0") state.safeVisible = false;

// ── Preset rail ───────────────────────────────────────────────────────────────
function renderFamilyChips() {
    const fams = ["All", ...new Set(allPresets().map(p => p.family)), ...(state.customs.length ? ["Custom"] : [])];
    els.familyChips.innerHTML = "";
    for (const f of [...new Set(fams)]) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = f;
        b.classList.toggle("active", state.family === f);
        b.addEventListener("click", () => { state.family = f; renderFamilyChips(); renderPresetList(); });
        els.familyChips.appendChild(b);
    }
}

function visiblePresets() {
    const q = state.search.trim().toLowerCase();
    return allPresets().filter(p => {
        const isCustom = p.id.startsWith("custom-");
        const famOk = state.family === "All" || (state.family === "Custom" ? isCustom : p.family === state.family);
        const qOk = !q || `${p.name} ${p.family} ${p.ref} ${p.note}`.toLowerCase().includes(q);
        return famOk && qOk;
    });
}

function renderPresetList() {
    const list = visiblePresets();
    els.presetCount.textContent = `${list.length} / ${allPresets().length} presets`;
    els.presetList.innerHTML = "";
    list.forEach((p, idx) => {
        const builtinIdx = XParticle3DPresets.findIndex(x => x.id === p.id);
        const card = document.createElement("button");
        card.type = "button";
        card.className = "preset-card";
        card.classList.toggle("active", p.id === state.activeId);
        card.dataset.presetId = p.id;
        const key = builtinIdx === 9 ? "0" : builtinIdx >= 0 && builtinIdx < 9 ? String(builtinIdx + 1) : "";
        const iconCls = String(p.icon || "fa-wand-magic-sparkles").replace(/^fa-solid\s+/, "");
        const safeIcon = iconCls.startsWith("fa-") ? iconCls : "fa-wand-magic-sparkles";
        card.innerHTML = `
            <div class="pc-thumb"><i class="fa-solid ${safeIcon}"></i></div>
            <div class="pc-meta"><strong></strong><small></small></div>
            ${key ? `<span class="pc-key">${key}</span>` : ""}
            ${p.id.startsWith("custom-") ? `<span class="pc-del" role="button" title="Delete custom preset"><i class="fa-solid fa-xmark"></i></span>` : ""}`;
        card.querySelector("strong").textContent = p.name;
        card.querySelector("small").textContent = `${p.ref} · F${p.formId}`;
        card.title = `${p.name} (${idx + 1}/${list.length}) — ${p.note}`;
        card.addEventListener("click", e => {
            if (e.target.closest(".pc-del")) {
                e.stopPropagation();
                deleteCustom(p.id);
                return;
            }
            loadPreset(p.id);
        });
        const thumbBox = card.querySelector(".pc-thumb");
        const cached = state.thumbUrls.get(p.id);
        if (cached) attachThumb(thumbBox, cached);
        else if (!state.thumbQueue.includes(p.id)) state.thumbQueue.push(p.id);
        els.presetList.appendChild(card);
    });
    scheduleThumbs();
}

function attachThumb(box, url) {
    let img = box.querySelector("img");
    if (!img) { img = document.createElement("img"); img.alt = ""; box.appendChild(img); }
    if (img.dataset.url === url) return;
    img.dataset.url = url;
    img.onload = () => img.classList.add("ready");
    img.src = url;
    if (img.complete) img.classList.add("ready");
}

function scheduleThumbs() {
    if (state.thumbBusy || !state.thumbQueue.length) return;
    state.thumbBusy = true;
    setTimeout(() => {
        const id = state.thumbQueue.shift();
        const preset = allPresets().find(p => p.id === id);
        if (preset && !state.thumbUrls.has(id)) {
            try {
                const url = engine.getPreviewDataUrl(preset, { width: 192, height: 108, timeSec: 19.2 });
                state.thumbUrls.set(id, url);
                const card = els.presetList.querySelector(`[data-preset-id="${CSS.escape(id)}"] .pc-thumb`);
                if (card) attachThumb(card, url);
            } catch (err) { console.warn("3D preview bake failed for", id, err); }
        }
        state.thumbBusy = false;
        if (state.thumbQueue.length) scheduleThumbs();
    }, 140);
}

function rebakeThumb(id, preset) {
    state.thumbUrls.delete(id);
    if (!state.thumbQueue.includes(id)) state.thumbQueue.unshift(id);
    const p = preset || findPreset(id);
    // Queue uses allPresets lookup; temporarily bake directly if custom was just saved.
    try {
        const url = engine.getPreviewDataUrl(p, { width: 192, height: 108, timeSec: engine.simTime });
        state.thumbUrls.set(id, url);
        state.thumbQueue = state.thumbQueue.filter(x => x !== id);
        const card = els.presetList.querySelector(`[data-preset-id="${CSS.escape(id)}"] .pc-thumb`);
        if (card) attachThumb(card, url);
    } catch { scheduleThumbs(); }
}

// ── Loading / mutating presets ────────────────────────────────────────────────
function loadPreset(id, { snap = true, source = null } = {}) {
    const preset = ClonePreset(source || findPreset(id));
    state.activeId = preset.id;
    state.sourceJson = JSON.stringify(NormalizePreset(source || findPreset(preset.id)));
    engine.applyPreset(preset, { snapCamera: snap, keepTime: true });
    rebuildFormControls();
    syncAllControls();
    renderPresetList();
    updateStageHeader();
    updateDirty();
    refreshJsonSoon();
    saveDraftSoon();
}

function applyLive({ cameraChanged = false, structural = false } = {}) {
    engine.syncCameraToPreset();
    engine.applyPreset(engine.preset, { snapCamera: false, keepTime: true, preserveCamera: !cameraChanged });
    if (structural) rebuildFormControls();
    updateStageHeader();
    updateDirty();
    refreshJsonSoon();
    saveDraftSoon();
    syncMetrics();
}

function canonicalForDirty(p) {
    const n = NormalizePreset(p);
    const c = n.camera;
    n.camera = {
        fov: +(+c.fov).toFixed(2), az: +(+c.az).toFixed(3), el: +(+c.el).toFixed(3), dist: +(+c.dist).toFixed(2),
        target: c.target.map(v => +(+v).toFixed(2)),
        focusDist: +(+c.focusDist).toFixed(2), aperture: +(+c.aperture).toFixed(2), roll: +(+c.roll).toFixed(3)
    };
    return JSON.stringify(n);
}

function isDirty() {
    const src = JSON.parse(state.sourceJson || "{}");
    const cur = exportPresetObject();
    cur.name = src.name;
    return canonicalForDirty(cur) !== canonicalForDirty(src);
}

function updateDirty() {
    els.dirtyDot.classList.toggle("show", isDirty());
}

function updateStageHeader() {
    const p = engine.preset;
    const schema = FORM_SCHEMAS[p.formId];
    els.stageName.textContent = p.name;
    els.stageForm.textContent = `Form ${p.formId} · ${schema.membrane ? "Membrane + " : ""}3D Fibers`;
    els.stageNote.textContent = p.note;
    els.stageRef.textContent = p.ref || "";
    els.stageRef.style.display = p.ref ? "" : "none";
    els.formGroupTag.textContent = schema.label;
    if (document.activeElement !== els.nameInput) els.nameInput.value = p.name;
    els.formSelect.value = String(p.formId);
    const c1 = p.colors[0] || "#ff7a1a";
    document.documentElement.style.setProperty("--accent", c1);
    document.documentElement.style.setProperty("--accent-rgb", hexToRgbTriplet(c1));
}

function hexToRgbTriplet(hex) {
    const m = String(hex).replace("#", "");
    const full = m.length === 3 ? m.split("").map(c => c + c).join("") : m.padEnd(6, "0").slice(0, 6);
    const n = parseInt(full, 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

// ── Control builders ──────────────────────────────────────────────────────────
function makeSlider({ container, label, min, max, step, get, set, keyHint = "", format = null }) {
    const row = document.createElement("div");
    row.className = "ctl-row";
    const head = document.createElement("div");
    head.className = "ctl-head";
    const lab = document.createElement("span");
    lab.textContent = label;
    lab.title = keyHint ? `${label} · double-click to reset (${keyHint})` : `${label} · double-click to reset`;
    const num = document.createElement("input");
    num.type = "number";
    num.className = "ctl-num";
    num.min = String(min); num.max = String(max); num.step = String(step);
    head.append(lab, num);

    const range = document.createElement("input");
    range.type = "range";
    range.min = String(min); range.max = String(max); range.step = String(step);
    row.append(head, range);
    container.appendChild(row);

    const refresh = () => {
        const v = +get();
        range.value = String(v);
        setRangeFill(range);
        if (document.activeElement !== num) num.value = format ? format(v) : fmtNum(v, step);
    };
    const commit = raw => {
        const v = Number(raw);
        if (!Number.isFinite(v)) { refresh(); return; }
        set(Math.max(min, Math.min(max, v)));
        refresh();
    };
    range.addEventListener("input", () => commit(range.value));
    num.addEventListener("change", () => commit(num.value));
    num.addEventListener("keydown", e => { if (e.key === "Enter") num.blur(); e.stopPropagation(); });
    lab.addEventListener("dblclick", () => {
        const def = +row.dataset.def;
        if (Number.isFinite(def)) commit(def);
    });
    refresh();
    const ref = { row, range, num, refresh, setDefault: d => { row.dataset.def = String(d); } };
    state.controlRefs.push(ref);
    return ref;
}

function makeSelect({ container, label, options, get, set }) {
    const row = document.createElement("div");
    row.className = "ctl-row";
    const head = document.createElement("div");
    head.className = "ctl-head";
    const lab = document.createElement("span");
    lab.textContent = label;
    const sel = document.createElement("select");
    sel.className = "lab-select";
    for (const [val, text] of options) {
        const o = document.createElement("option");
        o.value = String(val); o.textContent = text;
        sel.appendChild(o);
    }
    head.append(lab, sel);
    row.appendChild(head);
    container.appendChild(row);
    sel.addEventListener("change", () => set(sel.value));
    const refresh = () => { sel.value = String(get()); };
    refresh();
    state.controlRefs.push({ refresh });
    return { sel, refresh };
}

function makeColorInput({ container, label, get, set }) {
    const row = document.createElement("div");
    row.className = "ctl-row";
    const head = document.createElement("div");
    head.className = "ctl-head";
    const lab = document.createElement("span");
    lab.textContent = label;
    const inp = document.createElement("input");
    inp.type = "color";
    inp.style.width = "46px"; inp.style.height = "22px"; inp.style.border = "none"; inp.style.background = "none"; inp.style.cursor = "pointer";
    head.append(lab, inp);
    row.appendChild(head);
    container.appendChild(row);
    inp.addEventListener("input", () => { set(inp.value); applyLive(); });
    const refresh = () => { inp.value = get(); };
    refresh();
    state.controlRefs.push({ refresh });
}

function makeButtonRow(container, buttons) {
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexWrap = "wrap";
    wrap.style.gap = "4px";
    for (const b of buttons) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `mini-btn${b.accent ? " accent" : ""}`;
        btn.innerHTML = b.icon ? `<i class="fa-solid ${b.icon}"></i> ${b.label}` : b.label;
        btn.title = b.title || b.label;
        btn.addEventListener("click", b.onClick);
        wrap.appendChild(btn);
    }
    container.appendChild(wrap);
    return wrap;
}

function setGlobal(key, opts = {}) {
    return v => { engine.preset.globals[key] = v; applyLive(opts); };
}
function setCamera(key, idx = -1) {
    return v => {
        if (idx >= 0) {
            const t = engine.camGoal.target.slice();
            t[idx] = v;
            engine.camGoal.target = t;
        } else {
            engine.camGoal[key] = v;
        }
        engine.syncCameraToPreset();
        applyLive({ cameraChanged: true });
    };
}

function rebuildFormControls() {
    els.formControls.innerHTML = "";
    const p = engine.preset;
    const schema = FORM_SCHEMAS[p.formId];
    for (const c of schema.controls) {
        const ref = makeSlider({
            container: els.formControls, label: c.label, min: c.min, max: c.max, step: c.step, keyHint: c.key,
            get: () => engine.preset.formParams[c.key],
            set: v => { engine.preset.formParams[c.key] = v; applyLive(); }
        });
        ref.setDefault(c.def);
    }
}

function buildStaticControls() {
    // XParticles Forces
    const gDef = GLOBAL_DEFAULTS;
    makeSlider({ container: els.forceControls, label: "Curl Noise Scale", min: 0.1, max: 4.0, step: 0.01, get: () => engine.preset.globals.curlScale, set: setGlobal("curlScale") }).setDefault(gDef.curlScale);
    makeSlider({ container: els.forceControls, label: "Curl Advection Strength", min: 0.0, max: 0.8, step: 0.005, get: () => engine.preset.globals.curlStrength, set: setGlobal("curlStrength") }).setDefault(gDef.curlStrength);
    makeSlider({ container: els.forceControls, label: "Curl Evolution Rate", min: 0.0, max: 1.2, step: 0.01, get: () => engine.preset.globals.curlSpeed, set: setGlobal("curlSpeed") }).setDefault(gDef.curlSpeed);
    makeSlider({ container: els.forceControls, label: "Vortex Swirl (Y)", min: -1.0, max: 1.0, step: 0.01, get: () => engine.preset.globals.vortex, set: setGlobal("vortex") }).setDefault(gDef.vortex);
    makeSlider({ container: els.forceControls, label: "Tip / Edge Fray", min: 0.0, max: 1.5, step: 0.01, get: () => engine.preset.globals.fray, set: setGlobal("fray") }).setDefault(gDef.fray);
    makeSlider({ container: els.forceControls, label: "Hue Shift", min: -1.0, max: 1.0, step: 0.01, get: () => engine.preset.globals.hueShift, set: setGlobal("hueShift") }).setDefault(gDef.hueShift);
    makeSlider({ container: els.forceControls, label: "Thin-Film Iridescence", min: 0.0, max: 1.0, step: 0.01, get: () => engine.preset.globals.iridescence, set: setGlobal("iridescence") }).setDefault(gDef.iridescence);

    // Particles & Filaments
    makeSlider({ container: els.particleControls, label: `Particle Count (cap ${(engine.maxParticles / 1000).toFixed(0)}k)`, min: 2000, max: engine.maxParticles, step: 1000, get: () => Math.min(engine.maxParticles, engine.preset.globals.count), set: v => { engine.preset.globals.count = Math.round(v); applyLive(); }, format: v => String(Math.round(v)) }).setDefault(Math.min(engine.maxParticles, gDef.count));
    makeSlider({ container: els.particleControls, label: `Filament Strands (cap ${engine.maxLines})`, min: 0, max: engine.maxLines, step: 4, get: () => Math.min(engine.maxLines, engine.preset.globals.lineCount), set: v => { engine.preset.globals.lineCount = Math.round(v); applyLive(); }, format: v => String(Math.round(v)) }).setDefault(Math.min(engine.maxLines, gDef.lineCount));
    makeSlider({ container: els.particleControls, label: "Point Size", min: 0.3, max: 2.8, step: 0.01, get: () => engine.preset.globals.pointSize, set: setGlobal("pointSize") }).setDefault(gDef.pointSize);
    makeSlider({ container: els.particleControls, label: "Comet Stretch (3D tangent)", min: 0.8, max: 7.0, step: 0.05, get: () => engine.preset.globals.stretch, set: setGlobal("stretch") }).setDefault(gDef.stretch);
    makeSlider({ container: els.particleControls, label: "Particle Opacity", min: 0.05, max: 1.0, step: 0.01, get: () => engine.preset.globals.opacity, set: setGlobal("opacity") }).setDefault(gDef.opacity);
    makeSlider({ container: els.particleControls, label: "Sparkle Scintillation", min: 0.0, max: 1.5, step: 0.01, get: () => engine.preset.globals.sparkle, set: setGlobal("sparkle") }).setDefault(gDef.sparkle);
    makeSlider({ container: els.particleControls, label: "3D Membrane Translucency", min: 0.0, max: 1.0, step: 0.01, get: () => engine.preset.globals.membraneOpacity, set: setGlobal("membraneOpacity") }).setDefault(gDef.membraneOpacity);
    makeSlider({ container: els.particleControls, label: "Filament Intensity", min: 0.0, max: 1.5, step: 0.01, get: () => engine.preset.globals.lineOpacity, set: setGlobal("lineOpacity") }).setDefault(gDef.lineOpacity);
    makeSlider({ container: els.particleControls, label: "Form Seed", min: 0.1, max: 64.0, step: 0.1, get: () => engine.preset.globals.seed, set: setGlobal("seed") }).setDefault(gDef.seed);

    // Color Ramp & Atmosphere
    const swGrid = document.createElement("div");
    swGrid.className = "swatch-grid";
    const stopNames = ["C0 · Root", "C1 · Mid", "C2 · Tip", "C3 · Hot"];
    for (let i = 0; i < 4; i++) {
        const cell = document.createElement("label");
        cell.className = "swatch-cell";
        const inp = document.createElement("input");
        inp.type = "color";
        inp.value = engine.preset.colors[i];
        inp.dataset.stop = String(i);
        const sp = document.createElement("span");
        sp.textContent = stopNames[i];
        cell.append(inp, sp);
        swGrid.appendChild(cell);
        inp.addEventListener("input", () => { engine.preset.colors[i] = inp.value; applyLive(); });
        state.colorRefs.push({ inp, idx: i });
    }
    els.colorControls.appendChild(swGrid);

    const palWrap = document.createElement("div");
    palWrap.className = "palette-presets";
    for (const [name, cols] of Object.entries(PALETTES)) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = name;
        b.style.background = `linear-gradient(90deg, ${cols[0]}33, ${cols[1]}22, ${cols[2]}33)`;
        b.addEventListener("click", () => { engine.preset.colors = cols.slice(); applyLive(); syncAllControls(); });
        palWrap.appendChild(b);
    }
    els.colorControls.appendChild(palWrap);

    makeSelect({
        container: els.colorControls, label: "Ramp Coordinate",
        options: RAMP_MODES.map((m, i) => [i, `${i} · ${m}`]),
        get: () => engine.preset.globals.rampMode,
        set: v => { engine.preset.globals.rampMode = +v; applyLive(); }
    });
    const atm = document.createElement("div");
    atm.className = "ctl-two";
    els.colorControls.appendChild(atm);
    makeColorInput({ container: atm, label: "Background", get: () => engine.preset.globals.bgColor, set: v => { engine.preset.globals.bgColor = v; } });
    makeColorInput({ container: atm, label: "Volumetric Haze", get: () => engine.preset.globals.hazeColor, set: v => { engine.preset.globals.hazeColor = v; } });
    makeSlider({ container: els.colorControls, label: "Haze Density", min: 0.0, max: 1.2, step: 0.01, get: () => engine.preset.globals.hazeDensity, set: setGlobal("hazeDensity") }).setDefault(gDef.hazeDensity);

    // Depth of Field & Glare
    makeSlider({ container: els.opticsControls, label: "Focus Distance (world units)", min: 0.5, max: 16.0, step: 0.01, get: () => engine.camGoal.focusDist, set: setCamera("focusDist") }).setDefault(5.6);
    makeButtonRow(els.opticsControls, [
        { label: "Focus on Target", icon: "fa-crosshairs", accent: true, title: "Set focal plane to exact camera→target distance", onClick: () => { const d = engine.focusOnTarget(); applyLive({ cameraChanged: true }); syncAllControls(); toast(`Focal plane locked at ${d.toFixed(2)} units`, "fa-crosshairs"); } },
        { label: "Focus = Dolly", icon: "fa-bullseye", title: "Match focal plane to orbit radius", onClick: () => { engine.camGoal.focusDist = engine.camGoal.dist; applyLive({ cameraChanged: true }); syncAllControls(); } }
    ]);
    makeSlider({ container: els.opticsControls, label: "Aperture (CoC bokeh)", min: 0.0, max: 2.5, step: 0.01, get: () => engine.camGoal.aperture, set: setCamera("aperture") }).setDefault(0.6);
    makeSlider({ container: els.opticsControls, label: "Bokeh Disc Bias", min: 0.2, max: 2.5, step: 0.01, get: () => engine.preset.globals.bokehBias, set: setGlobal("bokehBias") }).setDefault(gDef.bokehBias);
    makeSlider({ container: els.opticsControls, label: "Filmic Exposure", min: 0.4, max: 2.4, step: 0.01, get: () => engine.preset.globals.exposure, set: setGlobal("exposure") }).setDefault(gDef.exposure);
    makeSlider({ container: els.opticsControls, label: "Veiling Glare Strength", min: 0.0, max: 2.0, step: 0.01, get: () => engine.preset.globals.glareStrength, set: setGlobal("glareStrength") }).setDefault(gDef.glareStrength);
    makeSlider({ container: els.opticsControls, label: "Glare Soft-Knee Threshold", min: 0.1, max: 1.5, step: 0.01, get: () => engine.preset.globals.glareThreshold, set: setGlobal("glareThreshold") }).setDefault(gDef.glareThreshold);
    makeSlider({ container: els.opticsControls, label: "Glare Radius", min: 0.3, max: 3.0, step: 0.05, get: () => engine.preset.globals.glareRadius, set: setGlobal("glareRadius") }).setDefault(gDef.glareRadius);
    makeSlider({ container: els.opticsControls, label: "Vignette", min: 0.0, max: 1.0, step: 0.01, get: () => engine.preset.globals.vignette, set: setGlobal("vignette") }).setDefault(gDef.vignette);
    makeSlider({ container: els.opticsControls, label: "Film Grain", min: 0.0, max: 0.15, step: 0.005, get: () => engine.preset.globals.grain, set: setGlobal("grain") }).setDefault(gDef.grain);
    makeSlider({ container: els.opticsControls, label: "Radial Chromatic Fringe", min: 0.0, max: 0.8, step: 0.01, get: () => engine.preset.globals.chroma, set: setGlobal("chroma") }).setDefault(gDef.chroma);

    // Camera 3D
    makeSlider({ container: els.cameraControls, label: "Field of View (deg)", min: 16, max: 75, step: 0.5, get: () => engine.camGoal.fov, set: setCamera("fov") }).setDefault(38);
    makeSlider({ container: els.cameraControls, label: "Orbit Azimuth (rad)", min: -Math.PI, max: Math.PI, step: 0.01, get: () => wrapAngle(engine.camGoal.az), set: setCamera("az") }).setDefault(0.35);
    makeSlider({ container: els.cameraControls, label: "Orbit Elevation (rad)", min: -1.35, max: 1.42, step: 0.01, get: () => engine.camGoal.el, set: setCamera("el") }).setDefault(0.25);
    makeSlider({ container: els.cameraControls, label: "Dolly Distance", min: 1.2, max: 16.0, step: 0.05, get: () => engine.camGoal.dist, set: setCamera("dist") }).setDefault(5.8);
    makeSlider({ container: els.cameraControls, label: "Dutch Roll (rad)", min: -0.8, max: 0.8, step: 0.01, get: () => engine.camGoal.roll, set: setCamera("roll") }).setDefault(0);
    const tgt = document.createElement("div");
    tgt.className = "ctl-three";
    els.cameraControls.appendChild(tgt);
    ["Target X", "Target Y", "Target Z"].forEach((lab, i) => {
        makeSlider({ container: tgt, label: lab, min: -3, max: 3, step: 0.05, get: () => engine.camGoal.target[i], set: setCamera("target", i) }).setDefault(0);
    });
    makeSlider({ container: els.cameraControls, label: "Turntable Auto-Orbit", min: -1.5, max: 1.5, step: 0.05, get: () => engine.camGoal.autoOrbit || 0, set: setCamera("autoOrbit") }).setDefault(0);
}

function wrapAngle(a) {
    const TAU = Math.PI * 2;
    return ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

function syncAllControls() {
    for (const r of state.controlRefs) r.refresh?.();
    for (const c of state.colorRefs) c.inp.value = engine.preset.colors[c.idx];
    const sp = +engine.preset.globals.speed || 1;
    els.speedRange.value = String(sp);
    setRangeFill(els.speedRange);
    els.speedLabel.textContent = `${sp.toFixed(2)}×`;
    els.camOrbitBtn.classList.toggle("active", !!engine.camGoal.autoOrbit);
    updateStageHeader();
    syncMetrics();
}

function syncMetrics() {
    const st = engine.stats;
    const capped = +engine.preset.globals.count > engine.maxParticles;
    els.pointsChip.textContent = st.points >= 1000 ? `${(st.points / 1000).toFixed(1)}k pts${capped ? "*" : ""}` : `${st.points} pts`;
    els.pointsChip.title = capped ? `Requested ${(+engine.preset.globals.count).toLocaleString()} · software cap ${engine.maxParticles.toLocaleString()}` : `${st.points.toLocaleString()} active 3D particles`;
    els.linesChip.textContent = st.lineSegments >= 1000 ? `${(st.lineSegments / 1000).toFixed(1)}k segs` : `${st.lineSegments} segs`;
}

// ── Form / header / custom preset actions ─────────────────────────────────────
for (const [id, schema] of Object.entries(FORM_SCHEMAS)) {
    const o = document.createElement("option");
    o.value = id;
    o.textContent = `Form ${id} · ${schema.label}${schema.membrane ? "" : " (fibers)"}`;
    els.formSelect.appendChild(o);
}

els.formSelect.addEventListener("change", () => {
    const formId = +els.formSelect.value;
    const base = XParticle3DPresets.find(p => p.formId === formId) || XParticle3DPresets[0];
    engine.syncCameraToPreset();
    const merged = NormalizePreset({
        ...ClonePreset(engine.preset),
        formId,
        formParams: { ...FORM_SCHEMAS[formId].defaults },
        camera: { ...base.camera },
        globals: { ...engine.preset.globals, membraneOpacity: FORM_SCHEMAS[formId].membrane ? Math.max(0.3, engine.preset.globals.membraneOpacity) : engine.preset.globals.membraneOpacity }
    });
    engine.applyPreset(merged, { snapCamera: true, keepTime: true });
    rebuildFormControls();
    syncAllControls();
    applyLive();
    toast(`Switched to ${FORM_SCHEMAS[formId].label}`, "fa-cube");
});

els.nameInput.addEventListener("input", () => {
    engine.preset.name = els.nameInput.value.trim() || "Untitled 3D Preset";
    applyLive();
});
els.nameInput.addEventListener("keydown", e => e.stopPropagation());

function saveAsCustom({ silent = false } = {}) {
    engine.syncCameraToPreset();
    const p = NormalizePreset(ClonePreset(engine.preset));
    const existing = state.customs.find(c => c.id === state.activeId && c.id.startsWith("custom-"));
    const id = existing ? existing.id : `custom-${Date.now().toString(36)}`;
    p.id = id;
    p.family = existing ? existing.family : (engine.preset.family || "Organic");
    p.ref = existing ? existing.ref : "Lab Custom";
    const idx = state.customs.findIndex(c => c.id === id);
    if (idx >= 0) state.customs[idx] = p; else state.customs.push(p);
    safeWrite(STORAGE_CUSTOMS, state.customs);
    state.activeId = id;
    state.sourceJson = JSON.stringify(p);
    renderFamilyChips();
    renderPresetList();
    updateDirty();
    saveDraftSoon();
    rebakeThumb(id, p);
    if (!silent) toast(`Saved custom preset “${p.name}”`, "fa-floppy-disk");
    return p;
}

function deleteCustom(id) {
    state.customs = state.customs.filter(c => c.id !== id);
    state.thumbUrls.delete(id);
    safeWrite(STORAGE_CUSTOMS, state.customs);
    if (state.activeId === id) loadPreset("koi3d");
    renderFamilyChips();
    renderPresetList();
    toast("Custom preset deleted", "fa-trash-can");
}

els.saveCustomBtn.addEventListener("click", () => saveAsCustom());
els.duplicateBtn.addEventListener("click", () => {
    engine.preset.name = `${engine.preset.name} Copy`;
    syncAllControls();
    saveAsCustom();
});
els.clearCustomsBtn.addEventListener("click", () => {
    if (!state.customs.length) { toast("No custom presets saved yet", "fa-floppy-disk"); return; }
    if (!window.confirm(`Delete all ${state.customs.length} custom lab presets? Built-in presets are untouched.`)) return;
    const wasCustom = state.activeId.startsWith("custom-");
    state.customs = [];
    state.thumbUrls.clear();
    safeWrite(STORAGE_CUSTOMS, []);
    if (wasCustom) loadPreset("koi3d");
    renderFamilyChips();
    renderPresetList();
    toast("Cleared custom presets", "fa-trash-can");
});

els.resetBtn.addEventListener("click", () => {
    const src = findPreset(state.activeId);
    loadPreset(src.id);
    toast(`Reset “${src.name}” to defaults`, "fa-rotate-left");
});

function randRange(a, b) { return a + Math.random() * (b - a); }

els.diceBtn.addEventListener("click", () => {
    engine.preset.globals.seed = +randRange(0.5, 48).toFixed(2);
    applyLive();
    syncAllControls();
    toast(`New seed ${engine.preset.globals.seed}`, "fa-dice");
});

els.mutateBtn.addEventListener("click", () => {
    const schema = FORM_SCHEMAS[engine.preset.formId];
    for (const c of schema.controls) {
        const cur = +engine.preset.formParams[c.key];
        const span = c.max - c.min;
        const next = Math.max(c.min, Math.min(c.max, cur + randRange(-0.12, 0.12) * span));
        engine.preset.formParams[c.key] = c.step >= 1 ? Math.round(next) : +next.toFixed(4);
    }
    const g = engine.preset.globals;
    g.curlStrength = +Math.max(0, Math.min(0.6, g.curlStrength + randRange(-0.03, 0.03))).toFixed(3);
    g.hueShift = +Math.max(-0.4, Math.min(0.4, (g.hueShift || 0) + randRange(-0.06, 0.06))).toFixed(3);
    applyLive();
    syncAllControls();
    toast("Mutated anatomy & forces", "fa-shuffle");
});

els.presetSearch.addEventListener("input", () => { state.search = els.presetSearch.value; renderPresetList(); });
els.presetSearch.addEventListener("keydown", e => e.stopPropagation());

// ── Camera bookmarks & pointer sync ───────────────────────────────────────────
function applyCamView(view) {
    const p = engine.preset;
    const c = engine.camGoal;
    if (view === "ref") {
        const base = findPreset(state.activeId);
        const rc = base.camera || p.camera;
        Object.assign(c, JSON.parse(JSON.stringify({ ...rc, autoOrbit: c.autoOrbit || 0 })));
    } else if (view === "threeq") {
        Object.assign(c, { az: 0.58, el: 0.32, dist: 5.6, roll: 0, target: [0, 0.05, 0] });
        c.focusDist = c.dist;
    } else if (view === "front") {
        Object.assign(c, { az: 0, el: 0.04, dist: 5.8, roll: 0 });
        c.focusDist = c.dist;
    } else if (view === "side") {
        Object.assign(c, { az: Math.PI / 2, el: 0.10, dist: 5.8, roll: 0 });
        c.focusDist = c.dist;
    } else if (view === "top") {
        Object.assign(c, { az: 0.01, el: 1.35, dist: 6.0, roll: 0 });
        c.focusDist = c.dist;
    } else if (view === "macro") {
        Object.assign(c, { az: c.az + 0.18, el: Math.max(-0.2, Math.min(0.5, c.el)), dist: 3.1 });
        c.focusDist = 3.0;
        c.aperture = Math.max(1.35, c.aperture);
    } else if (view === "orbit") {
        c.autoOrbit = c.autoOrbit ? 0 : 0.55;
    }
    els.camDock.querySelectorAll("[data-camview]").forEach(b => b.classList.toggle("active", b.dataset.camview === view || (b.dataset.camview === "orbit" && !!c.autoOrbit)));
    applyLive({ cameraChanged: true });
    syncAllControls();
}

els.camDock.addEventListener("click", e => {
    const btn = e.target.closest("[data-camview]");
    if (btn) applyCamView(btn.dataset.camview);
});

engine.onCameraInteract = () => {
    els.camDock.querySelectorAll("[data-camview]").forEach(b => b.classList.toggle("active", b.dataset.camview === "orbit" && !!engine.camGoal.autoOrbit));
    engine.syncCameraToPreset();
    for (const r of state.controlRefs) r.refresh?.();
    updateDirty();
    refreshJsonSoon();
    saveDraftSoon();
};

// ── Aspect mask, HMI safe zones, pure view ────────────────────────────────────
function layoutAspectFrame() {
    const w = els.viewport.clientWidth, h = els.viewport.clientHeight;
    const map = { "16:9": 16 / 9, "21:9": 21 / 9, "1:1": 1, "9:16": 9 / 16 };
    const ratio = map[state.aspect];
    const framed = !!ratio && !state.pure;
    els.aspectFrame.classList.toggle("framed", framed);
    els.safeOverlay.classList.toggle("show", state.safeVisible && state.aspect === "16:9" && !state.pure);
    let rect = { x: 0, y: 0, w, h };
    if (ratio && w > 0 && h > 0) {
        if (w / h > ratio) { rect.w = Math.round(h * ratio); rect.x = Math.round((w - rect.w) / 2); }
        else { rect.h = Math.round(w / ratio); rect.y = Math.round((h - rect.h) / 2); }
    }
    state.frameRect = rect;
    Object.assign(els.aspectFrame.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    Object.assign(els.refOverlayImg.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
}

els.aspectSelect.value = ["free", "16:9", "21:9", "1:1", "9:16"].includes(state.aspect) ? state.aspect : "16:9";
state.aspect = els.aspectSelect.value;
els.aspectSelect.addEventListener("change", () => { state.aspect = els.aspectSelect.value; layoutAspectFrame(); saveDraftSoon(); });

function syncSafeBtn() {
    els.safeBtn.classList.toggle("active", state.safeVisible);
    layoutAspectFrame();
}
els.safeBtn.addEventListener("click", () => { state.safeVisible = !state.safeVisible; syncSafeBtn(); saveDraftSoon(); });

els.gridBtn.addEventListener("click", () => {
    const on = !engine.showGizmos;
    engine.setGizmos(on);
    els.gridBtn.classList.toggle("active", on);
});

let pureWakeTimer = 0;
function wakePureUi() {
    if (!state.pure) return;
    document.body.classList.add("ui-awake");
    clearTimeout(pureWakeTimer);
    pureWakeTimer = setTimeout(() => document.body.classList.remove("ui-awake"), 1800);
}
window.addEventListener("pointermove", wakePureUi, { passive: true });
window.addEventListener("pointerdown", wakePureUi, { passive: true });

function setPureView(on) {
    state.pure = !!on;
    document.body.classList.toggle("pure-view", state.pure);
    if (state.pure) wakePureUi(); else { clearTimeout(pureWakeTimer); document.body.classList.remove("ui-awake"); }
    els.hideUiBtn.innerHTML = state.pure ? `<i class="fa-solid fa-compress"></i><span>Exit Pure</span>` : `<i class="fa-solid fa-expand"></i><span>Pure View</span>`;
    requestAnimationFrame(() => { engine.resize(); layoutAspectFrame(); });
}
els.hideUiBtn.addEventListener("click", () => setPureView(!state.pure));
els.pureExitBtn.addEventListener("click", () => setPureView(false));

// ── Reference image pin & blend compare ───────────────────────────────────────
function setReferenceSource(src, label = "Reference Match") {
    if (!src) return;
    state.refLoaded = true;
    els.refPinImg.src = src;
    els.refOverlayImg.src = src;
    els.refPin.classList.add("show");
    els.refPinBtn.classList.add("active");
    els.refPin.querySelector("strong").textContent = label.slice(0, 24);
    applyRefBlend();
}

function applyRefBlend() {
    const v = +els.refBlend.value || 0;
    setRangeFill(els.refBlend);
    els.refBlendVal.textContent = `${v}%`;
    els.refOverlayImg.classList.toggle("show", state.refLoaded && v > 0);
    els.refOverlayImg.style.opacity = String(v / 100);
}
els.refBlend.addEventListener("input", applyRefBlend);
els.refPinBtn.addEventListener("click", () => {
    if (!state.refLoaded) els.refFile.click();
    else {
        const show = !els.refPin.classList.contains("show");
        els.refPin.classList.toggle("show", show);
        els.refPinBtn.classList.toggle("active", show);
        if (!show) { els.refOverlayImg.classList.remove("show"); } else applyRefBlend();
    }
});
$("RefReplaceBtn").addEventListener("click", e => { e.stopPropagation(); els.refFile.click(); });
$("RefCloseBtn").addEventListener("click", e => {
    e.stopPropagation();
    els.refPin.classList.remove("show");
    els.refOverlayImg.classList.remove("show");
    els.refPinBtn.classList.remove("active");
});

function loadImageFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => { setReferenceSource(String(reader.result), file.name.replace(/\.[^.]+$/, "")); toast("Reference pinned — drag header to move, blend to compare", "fa-image"); };
    reader.readAsDataURL(file);
}
els.refFile.addEventListener("change", () => { loadImageFile(els.refFile.files?.[0]); els.refFile.value = ""; });

// Draggable reference pin
(() => {
    let drag = null;
    els.refPinDrag.addEventListener("pointerdown", e => {
        if (e.target.closest("button")) return;
        const vp = els.viewport.getBoundingClientRect();
        const box = els.refPin.getBoundingClientRect();
        drag = { dx: e.clientX - box.left, dy: e.clientY - box.top, vp };
        els.refPinDrag.setPointerCapture(e.pointerId);
    });
    els.refPinDrag.addEventListener("pointermove", e => {
        if (!drag) return;
        const x = Math.max(4, Math.min(drag.vp.width - els.refPin.offsetWidth - 4, e.clientX - drag.vp.left - drag.dx));
        const y = Math.max(4, Math.min(drag.vp.height - els.refPin.offsetHeight - 4, e.clientY - drag.vp.top - drag.dy));
        els.refPin.style.left = `${x}px`;
        els.refPin.style.top = `${y}px`;
        els.refPin.style.right = "auto";
    });
    const up = e => { if (drag) { drag = null; try { els.refPinDrag.releasePointerCapture(e.pointerId); } catch { /* noop */ } } };
    els.refPinDrag.addEventListener("pointerup", up);
    els.refPinDrag.addEventListener("pointercancel", up);
})();

// ── Export / import / PNG capture ─────────────────────────────────────────────
function exportPresetObject() {
    engine.syncCameraToPreset();
    return NormalizePreset(ClonePreset(engine.preset));
}

function toJsSnippet(p) {
    const r = (v, d = 4) => Number.isFinite(+v) ? +(+v).toFixed(d) : v;
    const g = {};
    for (const [k, v] of Object.entries(p.globals)) if (typeof v === "number") g[k] = r(v); else g[k] = v;
    const fp = {};
    for (const [k, v] of Object.entries(p.formParams)) fp[k] = r(v);
    const c = { ...p.camera, target: p.camera.target.map(v => r(v, 3)) };
    for (const k of ["fov", "az", "el", "dist", "focusDist", "aperture", "roll"]) if (k in c) c[k] = r(c[k]);
    return `    {\n        id: ${JSON.stringify(p.id)}, name: ${JSON.stringify(p.name)}, family: ${JSON.stringify(p.family)}, formId: ${p.formId}, ref: ${JSON.stringify(p.ref)}, icon: ${JSON.stringify(p.icon)},\n        note: ${JSON.stringify(p.note)},\n        colors: ${JSON.stringify(p.colors)},\n        globals: ${JSON.stringify(g)},\n        formParams: ${JSON.stringify(fp)},\n        camera: ${JSON.stringify(c)}\n    }`;
}

function refreshJsonSoon() {
    clearTimeout(state.jsonTimer);
    state.jsonTimer = setTimeout(() => {
        if (!state.jsonEditing && document.activeElement !== els.jsonBox) {
            els.jsonBox.value = JSON.stringify(exportPresetObject(), null, 2);
        }
    }, 180);
}
els.jsonBox.addEventListener("focus", () => { state.jsonEditing = true; });
els.jsonBox.addEventListener("blur", () => { state.jsonEditing = false; refreshJsonSoon(); });
els.jsonBox.addEventListener("keydown", e => e.stopPropagation());

function importPresetObject(raw, { select = true } = {}) {
    const candidate = raw?.preset && raw.preset.formId ? raw.preset : raw;
    if (!candidate || !FORM_SCHEMAS[candidate.formId]) throw new Error("Expected a preset object with formId 1–10.");
    const norm = NormalizePreset(candidate);
    if (select) {
        state.activeId = norm.id;
        state.sourceJson = JSON.stringify(findPreset(norm.id));
        engine.applyPreset(norm, { snapCamera: true, keepTime: true });
        rebuildFormControls();
        syncAllControls();
        renderPresetList();
        updateDirty();
        saveDraftSoon();
    }
    return norm;
}

els.applyJsonBtn.addEventListener("click", () => {
    try {
        const p = importPresetObject(JSON.parse(els.jsonBox.value));
        els.jsonBox.value = JSON.stringify(p, null, 2);
        toast(`Applied JSON “${p.name}”`, "fa-check");
    } catch (err) { toast(`JSON error: ${err.message}`, "fa-xmark"); }
});

async function copyText(text, label) {
    try {
        await navigator.clipboard.writeText(text);
        toast(label, "fa-copy");
    } catch {
        els.jsonBox.value = text;
        els.jsonBox.focus();
        els.jsonBox.select();
        document.execCommand?.("copy");
        toast(`${label} (selected in JSON box)`, "fa-copy");
    }
}

els.copyJsonBtn.addEventListener("click", () => {
    const text = JSON.stringify(exportPresetObject(), null, 2);
    els.jsonBox.value = text;
    copyText(text, "Preset JSON copied");
});
els.copyJsBtn.addEventListener("click", () => copyText(toJsSnippet(exportPresetObject()), "JS preset entry copied — ready to paste into XParticle3DPresets"));

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

els.downloadJsonBtn.addEventListener("click", () => {
    const p = exportPresetObject();
    downloadBlob(new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }), `${p.id}-xparticle3d.json`);
    toast("Downloaded preset .json", "fa-download");
});

function loadJsonFile(file) {
    if (!file) return;
    file.text().then(text => {
        const p = importPresetObject(JSON.parse(text));
        els.jsonBox.value = JSON.stringify(p, null, 2);
        toast(`Imported “${p.name}”`, "fa-file-import");
    }).catch(err => toast(`Import failed: ${err.message}`, "fa-xmark"));
}
els.importJsonBtn.addEventListener("click", () => els.jsonFile.click());
els.jsonFile.addEventListener("change", () => { loadJsonFile(els.jsonFile.files?.[0]); els.jsonFile.value = ""; });

els.captureBtn.addEventListener("click", async () => {
    try {
        const rawUrl = engine.capturePngDataUrl();
        let outUrl = rawUrl;
        const map = { "16:9": 16 / 9, "21:9": 21 / 9, "1:1": 1, "9:16": 9 / 16 };
        const ratio = map[state.aspect];
        if (ratio) {
            const img = new Image();
            await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = rawUrl; });
            let cw = img.width, ch = img.height, cx = 0, cy = 0;
            if (cw / ch > ratio) { cw = Math.round(ch * ratio); cx = Math.round((img.width - cw) / 2); }
            else { ch = Math.round(cw / ratio); cy = Math.round((img.height - ch) / 2); }
            const c = document.createElement("canvas");
            c.width = Math.max(2, cw); c.height = Math.max(2, ch);
            c.getContext("2d").drawImage(img, cx, cy, cw, ch, 0, 0, c.width, c.height);
            outUrl = c.toDataURL("image/png");
        }
        const a = document.createElement("a");
        a.href = outUrl;
        a.download = `${engine.preset.id}-${state.aspect.replace(":", "x")}-t${engine.simTime.toFixed(1)}.png`;
        document.body.appendChild(a); a.click(); a.remove();
        toast(`Captured PNG (${state.aspect})`, "fa-camera");
    } catch (err) { toast(`Capture failed: ${err.message}`, "fa-xmark"); }
});

// Drag & drop anywhere: .json imports preset, image pins reference.
window.addEventListener("dragover", e => { e.preventDefault(); });
window.addEventListener("drop", e => {
    e.preventDefault();
    const files = [...(e.dataTransfer?.files || [])];
    const img = files.find(f => f.type.startsWith("image/"));
    const js = files.find(f => f.name.endsWith(".json") || f.type.includes("json"));
    if (img) loadImageFile(img);
    else if (js) loadJsonFile(js);
});
window.addEventListener("paste", e => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    for (const it of e.clipboardData?.items || []) {
        if (it.type.startsWith("image/")) { loadImageFile(it.getAsFile()); break; }
    }
});

// ── Transport & draft autosave ────────────────────────────────────────────────
function syncPlayBtn() {
    els.playBtn.innerHTML = `<i class="fa-solid ${engine.playing ? "fa-pause" : "fa-play"}"></i>`;
    els.playBtn.title = engine.playing ? "Pause (Space)" : "Play (Space)";
}
function togglePlay() { engine.playing = !engine.playing; syncPlayBtn(); }
els.playBtn.addEventListener("click", togglePlay);
els.stepBackBtn.addEventListener("click", () => { engine.playing = false; syncPlayBtn(); engine.seek((engine.simTime - 0.25 + 90) % 90); syncTimeUi(); });
els.stepFwdBtn.addEventListener("click", () => { engine.playing = false; syncPlayBtn(); engine.seek((engine.simTime + 0.25) % 90); syncTimeUi(); });

els.timeScrub.addEventListener("pointerdown", () => { state.scrubbing = true; });
window.addEventListener("pointerup", () => { state.scrubbing = false; });
els.timeScrub.addEventListener("input", () => { engine.seek(+els.timeScrub.value); syncTimeUi(); saveDraftSoon(); });

els.speedRange.addEventListener("input", () => {
    const sp = +els.speedRange.value;
    engine.preset.globals.speed = sp;
    setRangeFill(els.speedRange);
    els.speedLabel.textContent = `${sp.toFixed(2)}×`;
    updateDirty(); refreshJsonSoon(); saveDraftSoon();
});

els.qualitySelect.addEventListener("change", () => {
    const v = els.qualitySelect.value;
    engine.setQualityScale(v === "auto" ? 1.0 : +v);
    saveDraftSoon();
    toast(v === "auto" ? `Auto quality (${engine.renderScale.toFixed(2)}×)` : `Render scale ${v}×`, "fa-gauge-high");
});

function syncTimeUi() {
    const t = ((engine.simTime % 90) + 90) % 90;
    els.timeLabel.textContent = `${t.toFixed(2)} s`;
    if (!state.scrubbing) { els.timeScrub.value = String(t); setRangeFill(els.timeScrub); }
}

function saveDraftSoon() {
    clearTimeout(state.draftTimer);
    state.draftTimer = setTimeout(() => {
        safeWrite(STORAGE_DRAFT, {
            preset: exportPresetObject(),
            simTime: +engine.simTime.toFixed(2),
            aspect: state.aspect,
            safeVisible: state.safeVisible,
            quality: els.qualitySelect.value
        });
    }, 350);
}

if (!requestedId && draft) {
    if (draft.aspect && ["free", "16:9", "21:9", "1:1", "9:16"].includes(draft.aspect) && !params.get("aspect")) {
        state.aspect = draft.aspect; els.aspectSelect.value = state.aspect;
    }
    if (typeof draft.safeVisible === "boolean" && !params.get("safe")) state.safeVisible = draft.safeVisible;
    if (draft.quality && [...els.qualitySelect.options].some(o => o.value === draft.quality)) {
        els.qualitySelect.value = draft.quality;
        if (draft.quality !== "auto") engine.setQualityScale(+draft.quality);
    }
}
if (params.get("pure") === "1") setPureView(true);

// ── Keyboard shortcuts ────────────────────────────────────────────────────────
window.addEventListener("keydown", e => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    if (e.metaKey || e.ctrlKey) return;
    const k = e.key;
    if (k === " ") { e.preventDefault(); togglePlay(); return; }
    if (k === "[") { cyclePreset(-1); return; }
    if (k === "]") { cyclePreset(1); return; }
    if (/^[0-9]$/.test(k)) {
        const idx = k === "0" ? 9 : +k - 1;
        if (XParticle3DPresets[idx]) loadPreset(XParticle3DPresets[idx].id);
        return;
    }
    const lower = k.toLowerCase();
    if (lower === "r") applyCamView("ref");
    else if (lower === "g") els.gridBtn.click();
    else if (lower === "h") setPureView(!state.pure);
    else if (lower === "f") {
        if (!document.fullscreenElement) els.viewport.requestFullscreen?.().catch(() => {});
        else document.exitFullscreen?.().catch(() => {});
    } else if (lower === "s" && e.shiftKey) saveAsCustom();
});

function cyclePreset(dir) {
    const list = visiblePresets();
    if (!list.length) return;
    const idx = Math.max(0, list.findIndex(p => p.id === state.activeId));
    const next = list[(idx + dir + list.length) % list.length];
    loadPreset(next.id);
}

// ── Resize & animation loop ───────────────────────────────────────────────────
const ro = new ResizeObserver(() => { engine.resize(); layoutAspectFrame(); });
ro.observe(els.viewport);
document.addEventListener("fullscreenchange", () => requestAnimationFrame(() => { engine.resize(); layoutAspectFrame(); }));

let last = performance.now();
let fpsEma = 60, uiClock = 0, camSyncClock = 0;
function tick(now) {
    const rawDt = Math.max(0, (now - last) / 1000);
    last = now;
    if (rawDt > 0 && rawDt < 0.5) fpsEma += ((1 / rawDt) - fpsEma) * 0.08;
    engine.update(rawDt);

    uiClock += rawDt;
    camSyncClock += rawDt;
    if (uiClock >= 0.2) {
        uiClock = 0;
        els.fpsChip.textContent = `${Math.round(fpsEma)} FPS`;
        syncTimeUi();
    }
    if (camSyncClock >= 0.5) {
        camSyncClock = 0;
        if (engine.camGoal.autoOrbit) {
            engine.syncCameraToPreset();
            for (const r of state.controlRefs) r.refresh?.();
            saveDraftSoon();
        }
    }
    requestAnimationFrame(tick);
}

// Boot UI
buildStaticControls();
rebuildFormControls();
renderFamilyChips();
renderPresetList();
syncAllControls();
syncPlayBtn();
syncSafeBtn();
syncTimeUi();
updateDirty();
refreshJsonSoon();
layoutAspectFrame();
requestAnimationFrame(tick);

// Automation / console hook (all 10 forms, export/import, metrics).
window.__PARTICLE_LAB__ = {
    engine,
    presets: XParticle3DPresets,
    schemas: FORM_SCHEMAS,
    loadPreset: id => loadPreset(id),
    applyCamView,
    setPureView,
    exportPreset: exportPresetObject,
    importPreset: raw => importPresetObject(raw),
    toJsSnippet,
    saveAsCustom,
    get customCount() { return state.customs.length; },
    get thumbCount() { return state.thumbUrls.size; }
};
