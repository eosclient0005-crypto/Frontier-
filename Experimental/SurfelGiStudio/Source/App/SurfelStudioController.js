/*====================================================================================================================================
                                                     SURFELSTUDIOCONTROLLER.JS
====================================================================================================================================*/
// Interactive 3D Studio Camera, 3D Transform Gizmo, Scene Objects Outliner, WASD Hero Vehicle Driver & Studio Switcher.

import { WebGpuSurfelGiEngine } from "../Renderer/WebGpuSurfelGiEngine.js";
import { TransformGizmoController } from "../Editor/TransformGizmoController.js";

const RAD2DEG = 180.0 / Math.PI;
const DEG2RAD = Math.PI / 180.0;

// Same hue ramp as SurfelLodLevelColor() in CommonSurfelCloud.wgsl (retained for hidden telemetry compatibility)
function lodLevelCss(level) {
  const h = Math.min(1, Math.max(0, level / 7)) * 0.80 * 360;
  return `hsl(${h.toFixed(0)}, 85%, 58%)`;
}

const HeroPaintSwatches = [
  { name: "Austin Gold",     hex: 0xd6a319, metal: 0.74, rough: 0.11 },
  { name: "Alpine White",    hex: 0xf1f3f5, metal: 0.06, rough: 0.13 },
  { name: "Obsidian Black",  hex: 0x111317, metal: 0.24, rough: 0.08 },
  { name: "Heritage Green",  hex: 0x152e20, metal: 0.32, rough: 0.10 },
  { name: "Liquid Silver",   hex: 0xc5ccd6, metal: 0.90, rough: 0.14 },
  { name: "Guards Crimson",  hex: 0xc8191e, metal: 0.35, rough: 0.11 },
  { name: "Signal Orange",   hex: 0xe86512, metal: 0.62, rough: 0.13 },
  { name: "Gulf Racing Blue", hex: 0x2b7cc4, metal: 0.52, rough: 0.13 },
];

function categoryBadgeLabel(ent) {
  if (ent.entityKind === "vehicle") return "Vehicle";
  const cat = ent.category || "prop";
  if (cat === "softbox") return "Lightbox";
  if (cat === "fixture") return "Light Rig";
  if (cat === "tripod") return "Camera";
  if (cat === "workstation") return "Tether";
  return "Prop";
}

export async function bootSurfelStudioApp() {
  const canvas      = document.getElementById("webgpu-canvas");
  const gizmoCanvas = document.getElementById("gizmo-canvas");
  const overlay     = document.getElementById("boot-overlay");
  const statusEl    = document.getElementById("boot-status");

  const engine = new WebGpuSurfelGiEngine(canvas);
  engine.settings.renderMode = 0; // Surfel GI diagnostic modes hidden; locked to full studio presentation

  const gizmo = new TransformGizmoController(gizmoCanvas, engine, {
    onTransformChange: () => {
      syncTransformInputsFromSelected();
    },
    onSelectionChange: () => {
      refreshSceneOutlinerHighlight();
      syncTransformInputsFromSelected();
    },
  });

  window.__SURFEL_STUDIO__ = { engine, gizmo };

  try {
    await engine.initialize((msg) => {
      statusEl.textContent = msg;
    });
    overlay.classList.add("hidden");
  } catch (err) {
    console.error(err);
    statusEl.textContent = `WebGPU Initialization Error:\n${err.message || err}`;
    statusEl.classList.add("error");
    window.__SURFEL_STUDIO__.bootError = String(err.stack || err.message || err);
    return;
  }

  // Orbit Camera Spherical State derived from active camera preset
  const orbit = {
    yaw: 0,
    pitch: 0.15,
    distance: 8.5,
    target: [0, 0.88, -0.15],
    dragging: false,
    panning: false,
    lastX: 0,
    lastY: 0,
    downX: 0,
    downY: 0,
    movedDist: 0,
  };

  function syncOrbitFromEngineCamera() {
    const [cx, cy, cz] = engine.camera.position;
    const [tx, ty, tz] = engine.camera.target;
    orbit.target = [tx, ty, tz];
    const dx = cx - tx, dy = cy - ty, dz = cz - tz;
    orbit.distance = Math.max(1.2, Math.hypot(dx, dy, dz));
    orbit.pitch = Math.asin(Math.max(-0.98, Math.min(0.98, dy / orbit.distance)));
    orbit.yaw = Math.atan2(dx, dz);
  }

  function applyOrbitToEngineCamera() {
    const cosP = Math.cos(orbit.pitch);
    const sinP = Math.sin(orbit.pitch);
    const ex = orbit.target[0] + orbit.distance * cosP * Math.sin(orbit.yaw);
    const ey = Math.max(0.16, orbit.target[1] + orbit.distance * sinP);
    const ez = orbit.target[2] + orbit.distance * cosP * Math.cos(orbit.yaw);
    engine.camera.position = [ex, ey, ez];
    engine.camera.target = [...orbit.target];
  }

  function focusCameraOnSelected() {
    const ent = gizmo.selectedEntity;
    if (!ent) return;
    const piv = gizmo.getPivotWorld(ent);
    orbit.target = [piv[0], piv[1], piv[2]];
    const b = ent.blasRef?.bounds;
    if (b) {
      const span = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) * ent.scale;
      orbit.distance = Math.max(2.2, Math.min(14.0, span * 1.15));
    } else {
      orbit.distance = 5.0;
    }
    applyOrbitToEngineCamera();
  }

  syncOrbitFromEngineCamera();

  // DOM References
  const lobbyTitleEl       = document.getElementById("lobby-title");
  const lobbySubtitleEl    = document.getElementById("lobby-subtitle");
  const classicSelectEl    = document.getElementById("classic-lobby-select");
  const presetStripEl      = document.getElementById("preset-strip");
  const swatchRowEl        = document.getElementById("paint-swatches");
  const lumListEl          = document.getElementById("luminaire-list");
  const outlinerListEl     = document.getElementById("scene-outliner-list");
  const outlinerCountEl    = document.getElementById("outliner-count-pill");
  const selEntityLabelEl   = document.getElementById("selected-entity-label");
  const selEntityKindEl    = document.getElementById("selected-entity-kind");

  const tfPosXInput        = document.getElementById("tf-pos-x");
  const tfPosYInput        = document.getElementById("tf-pos-y");
  const tfPosZInput        = document.getElementById("tf-pos-z");
  const tfYawInput         = document.getElementById("tf-yaw-deg");
  const tfScaleInput       = document.getElementById("tf-scale");
  const resetSelectedBtn   = document.getElementById("reset-selected-btn");
  const resetAllPropsBtn   = document.getElementById("reset-all-props-btn");

  const gizmoSpaceBtn      = document.getElementById("gizmo-space-btn");
  const gizmoSnapBtn       = document.getElementById("gizmo-snap-btn");
  const gizmoFocusBtn      = document.getElementById("gizmo-focus-btn");
  const gizmoHideBtn       = document.getElementById("gizmo-hide-btn");

  // Hidden telemetry elements (kept safe when hidden)
  const lodModePillEl      = document.getElementById("lod-mode-pill");
  const lodResidentEl      = document.getElementById("lod-resident");
  const lodStreamEl        = document.getElementById("lod-stream");
  const lodUpdateMsEl      = document.getElementById("lod-update-ms");
  const lodLevelHistEl     = document.getElementById("lod-level-hist");
  const lodRingHistEl      = document.getElementById("lod-ring-hist");

  function renderHistogram(container, values, labelFn, colorFn) {
    if (!container) return;
    const max = Math.max(1, ...values);
    if (container.childElementCount !== values.length) {
      container.innerHTML = "";
      values.forEach((_, i) => {
        const row = document.createElement("div");
        row.className = "lod-hist-row";
        row.innerHTML = `<span>${labelFn(i)}</span><div class="lod-hist-bar"><div class="lod-hist-fill"></div></div><span class="lod-hist-count"></span>`;
        container.appendChild(row);
      });
    }
    values.forEach((v, i) => {
      const row = container.children[i];
      const fill = row.querySelector(".lod-hist-fill");
      fill.style.width = `${(100 * v / max).toFixed(1)}%`;
      fill.style.background = colorFn(i);
      row.querySelector(".lod-hist-count").textContent = v.toLocaleString();
    });
  }

  function updateLodTelemetry() {
    const lod = engine.metrics.lod;
    if (!lod || !lodModePillEl) return;
    lodModePillEl.textContent = `${lod.mode === "worker" ? "worker" : "sync"} · ${(lod.resident / 1000).toFixed(1)}k`;
    lodResidentEl.textContent = `${lod.resident.toLocaleString()} / ${(lod.capacity / 1000).toFixed(1)}k (${lod.totalNodes.toLocaleString()} DAG nodes)`;
    lodStreamEl.textContent   = `+${lod.added} / -${lod.removed} (${lod.refined} split, ${lod.merged} merge)`;
    lodUpdateMsEl.textContent = `${lod.updateMs.toFixed(2)} ms · scale ${lod.autoLodScale.toFixed(2)}x`;
    renderHistogram(lodLevelHistEl, Array.from(lod.levelHistogram), (i) => `L${i}`, lodLevelCss);
    renderHistogram(lodRingHistEl, Array.from(lod.ringHistogram), (i) => (i < 6 ? `R${i}` : "out"), (i) => (i < 6 ? "#5cc8f2" : "#666"));
  }

  /*----------------------------------------------------------------------------------------------------------------------------------
    GIZMO TOOLBAR & TRANSFORM INSPECTOR SYNC
  ----------------------------------------------------------------------------------------------------------------------------------*/
  function syncGizmoToolbarUi() {
    document.querySelectorAll("[data-gizmo-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.gizmoMode === gizmo.mode);
    });
    gizmoSpaceBtn.textContent = gizmo.space === "local" ? "Local" : "World";
    gizmoSpaceBtn.classList.toggle("toggle-on", gizmo.space === "local");
    gizmoSnapBtn.classList.toggle("toggle-on", gizmo.snapEnabled);
    gizmoHideBtn.textContent = gizmo.gizmoVisible ? "Gizmo On" : "Gizmo Off";
    gizmoHideBtn.classList.toggle("toggle-on", gizmo.gizmoVisible);
  }

  function setGizmoMode(nextMode) {
    gizmo.mode = nextMode;
    syncGizmoToolbarUi();
  }

  document.querySelectorAll("[data-gizmo-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setGizmoMode(btn.dataset.gizmoMode));
  });
  gizmoSpaceBtn.addEventListener("click", () => {
    gizmo.space = gizmo.space === "world" ? "local" : "world";
    syncGizmoToolbarUi();
  });
  gizmoSnapBtn.addEventListener("click", () => {
    gizmo.snapEnabled = !gizmo.snapEnabled;
    syncGizmoToolbarUi();
  });
  gizmoFocusBtn.addEventListener("click", () => focusCameraOnSelected());
  gizmoHideBtn.addEventListener("click", () => {
    gizmo.gizmoVisible = !gizmo.gizmoVisible;
    syncGizmoToolbarUi();
  });

  function syncTransformInputsFromSelected() {
    const ent = gizmo.selectedEntity;
    const inputs = [tfPosXInput, tfPosYInput, tfPosZInput, tfYawInput, tfScaleInput];
    if (!ent) {
      selEntityLabelEl.textContent = "No Object Selected";
      selEntityKindEl.textContent = "Click in 3D";
      inputs.forEach((inp) => { inp.disabled = true; });
      return;
    }
    inputs.forEach((inp) => { inp.disabled = false; });
    selEntityLabelEl.textContent = ent.name;
    selEntityKindEl.textContent  = categoryBadgeLabel(ent);

    if (document.activeElement !== tfPosXInput) tfPosXInput.value = ent.translation[0].toFixed(2);
    if (document.activeElement !== tfPosYInput) tfPosYInput.value = ent.translation[1].toFixed(2);
    if (document.activeElement !== tfPosZInput) tfPosZInput.value = ent.translation[2].toFixed(2);
    if (document.activeElement !== tfYawInput)  tfYawInput.value  = (ent.yawRad * RAD2DEG).toFixed(1);
    if (document.activeElement !== tfScaleInput) tfScaleInput.value = ent.scale.toFixed(2);
  }

  function applyNumericInputsToSelected() {
    const ent = gizmo.selectedEntity;
    if (!ent) return;
    const x = parseFloat(tfPosXInput.value);
    const y = parseFloat(tfPosYInput.value);
    const z = parseFloat(tfPosZInput.value);
    const yawDeg = parseFloat(tfYawInput.value);
    const sc = parseFloat(tfScaleInput.value);
    if (Number.isFinite(x)) ent.translation[0] = Math.max(-24.0, Math.min(24.0, x));
    if (Number.isFinite(y)) ent.translation[1] = Math.max(-1.0,  Math.min(7.2,  y));
    if (Number.isFinite(z)) ent.translation[2] = Math.max(-22.0, Math.min(22.0, z));
    if (Number.isFinite(yawDeg)) ent.yawRad = yawDeg * DEG2RAD;
    if (Number.isFinite(sc)) ent.scale = Math.max(0.25, Math.min(3.0, sc));
    engine.syncDynamicEntities();
  }

  for (const inp of [tfPosXInput, tfPosYInput, tfPosZInput, tfYawInput, tfScaleInput]) {
    inp.addEventListener("input", applyNumericInputsToSelected);
    inp.addEventListener("change", () => {
      applyNumericInputsToSelected();
      syncTransformInputsFromSelected();
    });
  }

  resetSelectedBtn.addEventListener("click", () => {
    gizmo.resetSelectedEntity();
    rebuildSceneOutliner();
    rebuildLuminairesList();
  });

  resetAllPropsBtn.addEventListener("click", () => {
    gizmo.resetAllLobbyEntities();
    rebuildSceneOutliner();
    rebuildLuminairesList();
  });

  /*----------------------------------------------------------------------------------------------------------------------------------
    SCENE OBJECTS OUTLINER & LUMINAIRES LIST
  ----------------------------------------------------------------------------------------------------------------------------------*/
  function refreshSceneOutlinerHighlight() {
    const items = outlinerListEl.querySelectorAll(".outliner-item");
    const list = engine.selectableEntities || [];
    items.forEach((el, idx) => {
      const ent = list[idx];
      el.classList.toggle("selected", ent === gizmo.selectedEntity);
      el.classList.toggle("is-hidden-ent", !!(ent && ent.hidden));
      const visBtn = el.querySelector(".outliner-vis-btn");
      if (visBtn && ent) visBtn.textContent = ent.hidden ? "Hidden" : "Shown";
    });
  }

  function rebuildSceneOutliner() {
    outlinerListEl.innerHTML = "";
    const entities = engine.selectableEntities || [];
    outlinerCountEl.textContent = `${entities.length} objects`;

    entities.forEach((ent) => {
      const row = document.createElement("div");
      row.className = "outliner-item";
      if (ent === gizmo.selectedEntity) row.classList.add("selected");
      if (ent.hidden) row.classList.add("is-hidden-ent");

      const nameSpan = document.createElement("span");
      nameSpan.className = "outliner-name";
      nameSpan.textContent = ent.name;

      const tagSpan = document.createElement("span");
      tagSpan.className = "outliner-tag";
      tagSpan.textContent = categoryBadgeLabel(ent);

      const visBtn = document.createElement("button");
      visBtn.type = "button";
      visBtn.className = "outliner-vis-btn";
      visBtn.textContent = ent.hidden ? "Hidden" : "Shown";
      visBtn.title = "Show / Hide object & coupled lights";
      visBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        ent.hidden = !ent.hidden;
        engine.syncDynamicEntities();
        refreshSceneOutlinerHighlight();
        rebuildLuminairesList();
      });

      row.addEventListener("click", () => {
        gizmo.selectEntity(ent, true);
      });
      row.addEventListener("dblclick", () => {
        gizmo.selectEntity(ent, true);
        focusCameraOnSelected();
      });

      row.appendChild(nameSpan);
      row.appendChild(tagSpan);
      row.appendChild(visBtn);
      outlinerListEl.appendChild(row);
    });
  }

  function rebuildLuminairesList() {
    lumListEl.innerHTML = "";
    engine.lobby.luminaires.forEach((lum) => {
      const row = document.createElement("label");
      row.className = "luminaire-item";
      const badge = lum.category === 1 ? "IES" : (lum.category === 2 ? "TUBE" : "AREA");
      const checked = lum.enabled !== false ? "checked" : "";
      row.innerHTML = `<span title="${lum.name}">[${badge}] ${lum.name}</span><input type="checkbox" ${checked} />`;
      const cb = row.querySelector("input");
      cb.addEventListener("change", () => {
        lum.userEnabled = cb.checked;
        lum.enabled = cb.checked;
        engine.refreshMaterialsAndLights(4);
      });
      lumListEl.appendChild(row);
    });
  }

  // Paint Swatches
  HeroPaintSwatches.forEach((sw, idx) => {
    const dot = document.createElement("button");
    dot.className = "swatch-btn" + (idx === 0 ? " active" : "");
    dot.title = sw.name;
    dot.style.background = `#${sw.hex.toString(16).padStart(6, "0")}`;
    dot.addEventListener("click", () => {
      swatchRowEl.querySelectorAll(".swatch-btn").forEach((b) => b.classList.remove("active"));
      dot.classList.add("active");
      engine.setHeroVehiclePaint(sw.hex, sw.metal, sw.rough);
    });
    swatchRowEl.appendChild(dot);
  });

  function syncLobbySelectorTabs(idx) {
    document.querySelectorAll(".lobby-tab").forEach((t) => {
      t.classList.toggle("active", Number(t.dataset.lobby) === idx);
    });
    if (idx >= 3 && idx <= 5) {
      classicSelectEl.value = String(idx);
      classicSelectEl.classList.add("active");
    } else {
      classicSelectEl.value = "";
      classicSelectEl.classList.remove("active");
    }
  }

  function refreshLobbyUi() {
    const lobby = engine.lobby;
    syncLobbySelectorTabs(engine.activeLobbyIndex);
    lobbyTitleEl.textContent = lobby.title;
    lobbySubtitleEl.textContent = lobby.subtitle;

    // Camera Presets
    presetStripEl.innerHTML = "";
    lobby.cameraPresets.forEach((preset, idx) => {
      const btn = document.createElement("button");
      btn.className = "preset-btn" + (idx === 0 ? " active" : "");
      btn.textContent = preset.name;
      btn.addEventListener("click", () => {
        presetStripEl.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        engine.applyCameraPreset(idx);
        syncOrbitFromEngineCamera();
      });
      presetStripEl.appendChild(btn);
    });

    // Exposure slider sync
    const expSlider = document.getElementById("exposure-slider");
    const expVal    = document.getElementById("exposure-val");
    expSlider.value = String(engine.settings.exposureBiasEv);
    expVal.textContent = `${engine.settings.exposureBiasEv >= 0 ? "+" : ""}${engine.settings.exposureBiasEv.toFixed(2)} EV`;

    // Select Hero Car by default in each Studio so 3D Gizmo is immediately visible & ready
    const defaultEnt = (engine.selectableEntities && engine.selectableEntities.length > 0)
      ? engine.selectableEntities[0]
      : null;
    gizmo.selectEntity(defaultEnt, false);
    rebuildSceneOutliner();
    syncTransformInputsFromSelected();
    rebuildLuminairesList();
    syncGizmoToolbarUi();
    updateLodTelemetry();
  }

  /*----------------------------------------------------------------------------------------------------------------------------------
    STUDIO LOBBY SWITCHING (3 NEW STUDIOS + CLASSIC SETS SELECTOR)
  ----------------------------------------------------------------------------------------------------------------------------------*/
  async function switchStudioLobby(idx) {
    if (idx === engine.activeLobbyIndex) return;
    syncLobbySelectorTabs(idx);

    overlay.classList.remove("hidden");
    statusEl.textContent = `Loading Environment & StudioKit CAD Props...`;
    await new Promise((r) => setTimeout(r, 20));
    await engine.loadLobby(idx, (msg) => { statusEl.textContent = msg; });
    syncOrbitFromEngineCamera();
    refreshLobbyUi();
    overlay.classList.add("hidden");
  }

  document.querySelectorAll(".lobby-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchStudioLobby(Number(tab.dataset.lobby)));
  });
  classicSelectEl.addEventListener("change", () => {
    if (classicSelectEl.value !== "") {
      switchStudioLobby(Number(classicSelectEl.value));
    }
  });

  /*----------------------------------------------------------------------------------------------------------------------------------
    SLIDERS & LIGHTING BINDINGS
  ----------------------------------------------------------------------------------------------------------------------------------*/
  const bindSlider = (id, labelId, onVal, fmt = (v) => v.toFixed(2)) => {
    const el = document.getElementById(id);
    const lb = document.getElementById(labelId);
    if (!el || !lb) return;
    el.addEventListener("input", () => {
      const v = parseFloat(el.value);
      lb.textContent = fmt(v);
      onVal(v);
    });
  };

  bindSlider("gi-boost-slider", "gi-boost-val", (v) => { engine.settings.giBounceMultiplier = v; });
  bindSlider("shadow-soft-slider", "shadow-soft-val", (v) => { engine.settings.emissiveShadowSoftness = v; });
  bindSlider("exposure-slider", "exposure-val", (v) => { engine.settings.exposureBiasEv = v; }, (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)} EV`);

  bindSlider("emissive-group-slider", "emissive-group-val", (v) => {
    engine.settings.groupMultipliers.emissive = v;
    engine.refreshMaterialsAndLights(3);
  });
  bindSlider("studio-group-slider", "studio-group-val", (v) => {
    engine.settings.groupMultipliers.studio = v;
    engine.refreshMaterialsAndLights(3);
  });
  bindSlider("vehicle-group-slider", "vehicle-group-val", (v) => {
    engine.settings.groupMultipliers.vehicle = v;
    engine.refreshMaterialsAndLights(3);
  });

  document.getElementById("toggle-reflections").addEventListener("change", (e) => {
    engine.settings.enableReflections = e.target.checked;
  });
  document.getElementById("toggle-contact-ray").addEventListener("change", (e) => {
    engine.settings.enableSubSurfelContact = e.target.checked;
  });

  /*----------------------------------------------------------------------------------------------------------------------------------
    UNIFIED POINTER CONTROLLER: 3D GIZMO DRAG -> CLICK-TO-PICK -> ORBIT / PAN / ZOOM
  ----------------------------------------------------------------------------------------------------------------------------------*/
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button === 0 && !e.altKey && !e.shiftKey) {
      if (gizmo.tryBeginDrag(e.clientX, e.clientY)) {
        canvas.style.cursor = "grabbing";
        canvas.setPointerCapture(e.pointerId);
        return;
      }
    }
    orbit.dragging = true;
    orbit.panning = e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey);
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
    orbit.downX = e.clientX;
    orbit.downY = e.clientY;
    orbit.movedDist = 0;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (gizmo.activeDrag) {
      gizmo.updateDrag(e.clientX, e.clientY, e.shiftKey);
      canvas.style.cursor = "grabbing";
      return;
    }

    if (!orbit.dragging) {
      const overGizmo = gizmo.onPointerMoveHover(e.clientX, e.clientY);
      canvas.style.cursor = overGizmo ? "grab" : "default";
      return;
    }

    const dx = e.clientX - orbit.lastX;
    const dy = e.clientY - orbit.lastY;
    orbit.lastX = e.clientX;
    orbit.lastY = e.clientY;
    orbit.movedDist += Math.hypot(dx, dy);

    if (orbit.panning) {
      const panScale = orbit.distance * 0.0014;
      const rx = Math.cos(orbit.yaw), rz = -Math.sin(orbit.yaw);
      orbit.target[0] -= rx * dx * panScale;
      orbit.target[2] -= rz * dx * panScale;
      orbit.target[1] = Math.max(0.1, orbit.target[1] + dy * panScale);
    } else {
      orbit.yaw   -= dx * 0.0045;
      orbit.pitch = Math.max(-0.08, Math.min(1.38, orbit.pitch + dy * 0.0045));
    }
    applyOrbitToEngineCamera();
  });

  const finishPointer = (e) => {
    if (gizmo.activeDrag) {
      gizmo.endDrag();
      const overGizmo = gizmo.onPointerMoveHover(e.clientX, e.clientY);
      canvas.style.cursor = overGizmo ? "grab" : "default";
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
      return;
    }
    if (orbit.dragging) {
      const wasClick = e.button === 0 && !orbit.panning && orbit.movedDist < 5.0;
      orbit.dragging = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
      if (wasClick) {
        gizmo.tryPickAtClient(e.clientX, e.clientY);
      }
    }
  };

  canvas.addEventListener("pointerup", finishPointer);
  canvas.addEventListener("pointercancel", finishPointer);

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const maxDist = engine.lobby?.maxOrbitDistance || 48.0;
    orbit.distance = Math.max(1.5, Math.min(maxDist, orbit.distance * Math.exp(e.deltaY * 0.001)));
    applyOrbitToEngineCamera();
  }, { passive: false });

  /*----------------------------------------------------------------------------------------------------------------------------------
    KEYBOARD: GIZMO SHORTCUTS (1-4 / G / L / X / F / R / ESC) + WASD HERO VEHICLE DRIVING
  ----------------------------------------------------------------------------------------------------------------------------------*/
  const keysDown = new Set();
  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA")) return;
    keysDown.add(e.code);

    if (e.code === "Digit1") setGizmoMode("universal");
    else if (e.code === "Digit2") setGizmoMode("translate");
    else if (e.code === "Digit3") setGizmoMode("rotate");
    else if (e.code === "Digit4") setGizmoMode("scale");
    else if (e.code === "KeyG") {
      gizmo.gizmoVisible = !gizmo.gizmoVisible;
      syncGizmoToolbarUi();
    } else if (e.code === "KeyL") {
      gizmo.space = gizmo.space === "world" ? "local" : "world";
      syncGizmoToolbarUi();
    } else if (e.code === "KeyX") {
      gizmo.snapEnabled = !gizmo.snapEnabled;
      syncGizmoToolbarUi();
    } else if (e.code === "KeyF") {
      focusCameraOnSelected();
    } else if (e.code === "KeyR") {
      gizmo.resetSelectedEntity();
      rebuildSceneOutliner();
      rebuildLuminairesList();
    } else if (e.code === "Escape") {
      gizmo.selectEntity(null, true);
    }
  });
  window.addEventListener("keyup", (e) => keysDown.delete(e.code));

  // Responsive Resize (syncs both WebGPU canvas and 2x HiDPI Gizmo Overlay canvas)
  const handleResize = () => {
    const cssW = canvas.clientWidth || window.innerWidth;
    const cssH = canvas.clientHeight || window.innerHeight;
    const renderDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const gizmoDpr  = Math.min(window.devicePixelRatio || 1, 2.0);
    engine.resize(Math.floor(cssW * renderDpr), Math.floor(cssH * renderDpr));
    gizmo.resize(cssW, cssH, gizmoDpr);
  };

  // Telemetry DOM refs
  const elFps     = document.getElementById("stat-fps");
  const elSurfels = document.getElementById("stat-surfels");
  const elLights  = document.getElementById("stat-lights");
  const elTris    = document.getElementById("stat-tris");
  let lastFrameT  = performance.now();
  let fpsAcc = 0, fpsCount = 0;

  function syncTelemetryLabels(fpsText = null) {
    if (fpsText !== null) {
      elFps.textContent = fpsText;
    } else if (elFps.textContent === "--") {
      elFps.textContent = `60 FPS (${engine.metrics.frameCpuMs.toFixed(1)} ms)`;
    }
    if (elSurfels) elSurfels.textContent = `${engine.metrics.totalSurfels.toLocaleString()}`;
    elLights.textContent = `${engine.metrics.activeLuminaires}`;
    elTris.textContent   = `${(engine.metrics.totalTriangles / 1000).toFixed(1)}k`;
  }

  window.addEventListener("resize", handleResize);
  handleResize();
  refreshLobbyUi();
  syncTelemetryLabels();
  window.__SURFEL_STUDIO__.syncTelemetryLabels = syncTelemetryLabels;
  window.__SURFEL_STUDIO__.switchStudioLobby = switchStudioLobby;

  function frameLoop(now) {
    const dtSec = Math.min(0.05, Math.max(0.001, (now - lastFrameT) * 0.001));
    lastFrameT = now;

    if (!engine.paused) {
      const spdMul = engine.lobby?.driveSpeedMultiplier || 1.0;
      let fwd = 0, steer = 0;
      if (keysDown.has("KeyW") || keysDown.has("ArrowUp"))    fwd += 3.6 * spdMul * dtSec;
      if (keysDown.has("KeyS") || keysDown.has("ArrowDown"))  fwd -= 3.2 * spdMul * dtSec;
      if (keysDown.has("KeyA") || keysDown.has("ArrowLeft"))  steer += 1.45 * dtSec;
      if (keysDown.has("KeyD") || keysDown.has("ArrowRight")) steer -= 1.45 * dtSec;
      if ((fwd !== 0 || steer !== 0) && engine.stepHeroVehicleDrive(fwd, steer)) {
        if (gizmo.selectedEntity === engine.lobby.vehicles[0]) {
          syncTransformInputsFromSelected();
        }
      }

      engine.renderFrame();
      gizmo.renderOverlay();
    }

    fpsAcc += 1.0 / dtSec;
    fpsCount++;
    if (fpsCount >= 15) {
      syncTelemetryLabels(`${Math.round(fpsAcc / fpsCount)} FPS (${engine.metrics.frameCpuMs.toFixed(1)} ms)`);
      updateLodTelemetry();
      fpsAcc = 0;
      fpsCount = 0;
    }

    requestAnimationFrame(frameLoop);
  }

  requestAnimationFrame(frameLoop);
}
