# Replacing the Tablet HMI / Old OS with FrontierOS — Replacement Plan

> **Status:** Plan for approval. No code changed yet.
> **Target branch:** `arena/eaf231b9-frontier` (empty at commit `7bafeae`, `README.md` only).
> **Design references (read-only, for this plan):**
> - `egoistm1inbox/Frontier` @ `arena/e55bb220-frontier` = **HEAD `9cb07b1a`** — the full C++20 engine + current tablet HMI. Call it **Baseline**.
> - `egoistm1inbox/Frontier` @ `arena/5d73d190-frontier` = **HEAD `fbdd4cd2`** — HTML/CSS/ESM **FrontierOS**. Call it **FrontierOS**.

---

## 1. What is actually in each branch (verified, not assumed)

| | **Baseline** (`e55bb220`, `9cb07b1a`) | **FrontierOS** (`5d73d190`, `fbdd4cd2`) |
| :--- | :--- | :--- |
| Files | 3,240 | 433 |
| Working-tree size | ~390 MB | ~65 MB |
| Nature | Full ISO C++20 engine (`Engine/`, 33 MB), 9 workspaces, `Exhibits/` (118 MB), `Projects/AutoSpace` (31 MB, vehicle sim) | Plain HTML/CSS/ESM head-unit OS, **no build step, no deps** |
| UI source | C++ GPU-primitive encoders (`Engine/Components/Instrumentation/`, **23,440 lines**) + `.slang` (`Engine/Shaders/Instrumentation/`) | `src/` — 121 files / **27,421 lines** |
| App count | **14** HMI pages (`HmiPageCategory`) | **19** registered apps + 4 paid games |
| Surface | AutoSpace `--hmi` focus view (`H` key), `TabletHmi.html` WebGL2 reference | Standalone `index.html`, WebGPU + Canvas2D fallback |

**The tablet HMI that FrontierOS must replace is not `TabletHmi.html`.** That file is a 577-line WebGL2 *reference viewer* for the C++ encoder. The product is this:

```
CenterConsoleHmiEncoder.cpp     4,278 lines   ← 14 Encode*Page() functions
GraphicalInterfaceWidgets.cpp   3,600 lines   ← shared widget primitives
InstrumentPrimitiveBuffer.cpp   1,585 lines   ← primitive vertex/text buffer
InstrumentPrimitiveRasterization.slang 1,960  ← GPU rasterisation (reusable)
Projects/AutoSpace/Source/Cockpit/VehicleCockpitInstrumentation.cpp 1,365
                              + DashboardWidgetOverlayEncoder 2,409
```

### Page → app mapping (what dies, what replaces it)

| Old C++ page | FrontierOS replacement |
| :--- | :--- |
| `RouteNavigation` | `apps/navigation.js` (catalogued, retired) + `services/nav.js` |
| `VehicleDynamics` | `apps/configurator.js` (**Tune**) + `apps/telemetry.js` |
| `CabinClimate` | *no equivalent* — folds into Tune/Energy; **must be authored** |
| `CameraTelemetry` | `apps/telemetry.js` |
| `MediaAcoustics` | `apps/audio.js` (retired) + `apps/radio.js` |
| `AppLauncherHome` | `os/launcher.js` + `os/bars.js` + home screen |
| `VehicleCustomizerApp` | `apps/lighting.js` + `apps/paint.js` + `apps/configurator.js` |
| `EditorialFeedApp` | `apps/feed.js` + `apps/newsstand.js` |
| `ApplicationMarketApp` | `apps/store.js` |
| `ArcadeRacerApp` | `apps/gameapp.js` / `apps/games/*` |
| `AppearanceThemeApp` | `os/settings.js` + `os/iconSets.js` |
| `TelemetryStorageApp` | `apps/gallery.js` + `apps/notes.js` |
| `RecentAppsOverview` | `os/wm.js` recents card |
| `MessagingChatApp` | `apps/messaging.js` + `apps/online.js` |
| *(— none —)* | **new**: `apps/cockpit.js`, `apps/exchange.js`, `apps/finance.js`, `apps/energy.js`, `apps/laptop/laptimer`… |

So this is **not** a 1:1 swap: it is 14 C++ pages out, **19 apps + a window manager + a package manager + a settings service** in.

---

## 2. The one architectural catch nobody has flagged

**These are two different displays, and the plan must not conflate them.**

| Display | Renderer | Lives in |
| :--- | :--- | :--- |
| **Instrument cluster** (driver, behind wheel) | 5 designs, `InstrumentClusterEncoder` | `Engine/Components/Instrumentation/InstrumentClusterEncoder.*` (842 lines) |
| **Windshield HUD** | `WindshieldOpticalHudEncoder.*` (810 lines) | same |
| **Centre-console tablet HMI** | `CenterConsoleHmiEncoder.*` (4,278 lines) | same — **this is the thing being replaced** |

FrontierOS must **replace only the third row.** The cluster and HUD stay exactly as they are (and FrontierOS already consumes the cluster engine — see §3). Any plan that "deletes the Instrumentation folder" destroys the driver display. That is the failure mode to avoid.

### Already-in-sync: the seam that makes this safe

FrontierOS (`5d73d190`) already **vendors the Baseline cluster engine** into `src/gfx/cluster/vendor/`:

| File | Verdict |
| :--- | :--- |
| `ReusableClusterWidgets.js` (108 KB) | **byte-identical** |
| `ProceduralTypefaceBuilder.js` | **byte-identical** |
| `ModularGaugeComponents.js` | **byte-identical** |
| `InstrumentPrimitiveShaders.js` (77 KB) | **byte-identical** (`c513b81c`) |
| `InstrumentClusterEncoder.js` | differs **only** by relative import paths |
| `ClusterLayerAnalyzer.js` | differs **only** by relative import paths |

Content overlap: of 145 shared paths, **144 are byte-identical**; the only divergence is `Content/Geometry/StudioKit/StudioKitManifest.json`. FrontierOS additionally carries `TitanWalker.glb` + `Content/SolidArc/StudioKit/TitanWalker.solidarc`.

**Consequence:** there is no "reconciliation" work between the branches. The only real question is *how* to move FrontierOS into the C++ product. That is the decision in §3.

---

## 3. The fork in the road — decide before any file moves

There is no embedded browser in the Baseline (`Automation/Dependencies.json` has no CEF / Ultralight / WebView; the CMake has no such target), and adding one is a heavy, platform-specific (Win32/X11/Wayland/Android) dependency. So FrontierOS's HTML cannot simply be "hosted" by the engine. Three routes:

### Option 1 — HTML-first (FrontierOS remains the shipped HMI; C++ port deferred)
Import Baseline for the engine; ship FrontierOS as the tablet UI, served locally, with a thin C++↔JS contract.
- ✅ Fastest to something usable; FrontierOS is already complete and coherent; no pixel-parity risk.
- ✅ Zero risk to the cluster/HUD.
- ❌ On a real tablet this means a web runtime on the device — either an embedded browser dependency (contradicts the lean C++ mandate) **or** running FrontierOS as a browser target while native rendering covers the cluster.
- ❌ Defers, not does, the "replace our HMI (in C++)" ask.

### Option 2 — Native-first (port FrontierOS's design into `.slang`/GPU primitives) ← *repo-canonical*
FrontierOS becomes the **visual + behavioural specification** (`Experimental/FrontierOs/`); a new `TabletOsEncoder` family renders it with GPU primitives in C++.
- ✅ Complies with every existing invariant (GPU-only overlays, `.slang`-only, `Engine/Components/` only, `Exhibits/` proofs, 1–5% pixel-delta gate).
- ✅ No new runtime dependency; works on all four platforms.
- ✅ Reuses `InstrumentPrimitiveBuffer` + `GraphicalInterfaceRasterization.slang` as-is.
- ❌ **~20k–30k lines** of new C++/`.slang` across 19 apps; realistically 25–40 working sessions.
- ❌ **This sandbox cannot run the mandatory HTML screenshot gate**: no cmake/ninja/slangc, and no headless browser (Playwright's Chromium download is blocked — verified). Visual proof would have to come from your machine/CI.

### Option 3 — Hybrid, staged (recommended)
Ship FrontierOS as the **reference and the interim HMI**, and port to native page-by-page, retiring each old `Encode*Page()` **in the same commit that ports its replacement** — never two live implementations of one screen.
- ✅ Immediate visible progress (FrontierOS running inside the product next turn).
- ✅ No big-bang port; each app lands with its own parity proof.
- ✅ If the port stalls at app *n*, the product is still shippable (HTML for remaining apps, native for done ones).
- ❌ Two runtimes coexist during migration → needs the shared contract in Phase 2 to stay honest.
- ❌ Slightly more scaffolding than pure Option 1 or 2.

**Recommendation: Option 3**, with the explicit rule *"a page is retired only when its replacement is proven"*. My reason: the Baseline is 3,240 files and 390 MB, and this repo's `ImportantNotes.md` gate (§6 — zero simplifications, mandatory `.png` proofs, 1–5% pixel delta) makes a silent big-bang port the single most likely way to produce something that looks done and isn't. Staging keeps every step provable.

---

## 4. Phases (Option 3)

### Phase 0 — Freeze the Baseline (no UI work)
- Import Baseline `9cb07b1a` into this branch. **Sliced, not one 390 MB commit** (turn artefacts cap ≈128 MB / 10k files):
  - 0a: `CMakeLists.txt`, `CMake/`, `Automation/`, `Configuration/`, `Documentation/`, `Engine/`, `Workbench/`, `TabletHmi.html`, `ClusterEditor.html`, `index.html`, `ServeWorkbench.py` (~48 MB)
  - 0b: `Projects/AutoSpace/` (31 MB)
  - 0c: `Content/` (105 MB)
  - 0d: `EngineContent/` (34 MB) + `Docs/`, `Tools/`, `Exhibits/*.cpp`
  - 0e: `Exhibits/Images/` (bulk of 118 MB) — **decision needed**: import or regenerate? Regenerating is cheaper and yields proofs for *this* commit.
- Record the exact pin in `Documentation/Plans/ImportManifest.md` (tree hash per directory).
- Gate: file count + spot hashes match; `python3 Automation/PrepareDependencies.py --verify` runs (network-dependent — expected to report, not silently pass).

### Phase 1 — FrontierOS lands as the HTML reference
- New tree `Experimental/FrontierOs/` ← `index.html`, `src/`, `assets/`, `levels/`, `lobby/`, `screensavers/`, `models/`, `tools/` (≈10 MB).
- Merge FrontierOS-only content into existing trees: `Content/Geometry/StudioKit/TitanWalker.glb`, `Content/SolidArc/StudioKit/TitanWalker.solidarc`, `StudioKitManifest.json` (the one true divergence — 3-way merge, do not blind-overwrite).
- `.gitignore`: exclude `Automation/StudioKit/**/__pycache__` (FrontierOS accidentally committed 18 `.pyc`).
- Gate: `Experimental/FrontierOs/index.html` boots; capture lock / home / app grid / control centre / all 19 apps **on your machine or CI** (sandbox cannot).

### Phase 2 — One contract, two consumers (the real "sync")
- Author `Documentation/Plans/TabletOsContract.md` as the single source, generating:
  - C++ `Engine/Components/Instrumentation/TabletOsContract.h` — `Identity` (app ids), `Telemetry` (subset of the 143 `VehicleInstrumentReading` fields the UI reads), `UiState` (page, back stack, shade, focus), `Command` (touch/keyboard/PTT verbs).
  - JS `Experimental/FrontierOs/src/os/engineBridge.js` — the 20 `src/services/*` modules re-pointed at the same verbs; standalone demo mode preserved behind a flag.
- Retire `HmiInteractiveConfiguration`'s UI-state duties (keep the reading struct for cluster/HUD).
- Gate: `Exhibits/TabletOsContractValidation` dumps both sides to JSON and diffs — must be zero-diff.

### Phase 3 — FrontierOS stops being a sovereign OS
The current `src/services/*` simulate a world in `localStorage` (wallet, market, energy, account). Repoint to engine truth:
| Service | Engine source |
| :--- | :--- |
| `vehicle.js`, `energy.js`, `clusters.js`, `lighting.js` | `VehicleInstrumentReading` / AutoSpace sim |
| `nav.js` | navigation page data (retained) |
| `wallet.js`, `market.js`, `xsolla.js` | `Projects/AutoSpace` economy / EOS |
| `comms.js`, `messaging.js`, `online.js` | `Engine/NetworkingSpace/` transport |
| `gallery.js`, `magazines.js` | `Content/` |
- Gate: every app opens from engine-driven state; `localStorage` holds settings only.

### Phase 4 — Native renderer, app by app
- New `Engine/Components/Instrumentation/TabletOs/` mirroring the JS layer names (not one 4,000-line file):
  `TabletOsShellEncoder` (status bar, nav bar, shade, boot, wallpaper) · `TabletOsLauncherEncoder` (home, grid, lock, screensaver) · `TabletOsWindowManagerEncoder` (layer, drawer, recents) · `TabletOsWidgetEncoder` (reuses `GraphicalInterfaceWidgets`).
- **No new raster shader**: everything is GPU primitives through `InstrumentPrimitiveBuffer` → `InstrumentPrimitiveRasterization.slang`, satisfying §1 (GPU-only overlays).
- Port order (shell first, then most-used): Shell → Launcher/Grid/Lock → Settings → Marketplace → Tune → Paint → Telemetry → Cockpit → Energy → Lighting → Exchange → Wallet → Messages → Connect → Radio → Gallery → Magazines → Games.
- **Retirement rule:** in the commit that ports app *N*, delete old `EncodeNPage()` + its touch hit-testing. Never both live.
- Gate per app: DOM box-model parity table (HTML rects vs primitive rects) + `Exhibits/Images/TabletOs/<app>.png` proof + ≤5% pixel delta where a comparison render is possible.

### Phase 5 — Cluster/HUD untouched, HMI surface shrinks
- `CenterConsoleHmiEncoder.*` retired entirely; `VehicleCockpitInstrumentation` keeps `InstrumentClusterEncoder`, `WindshieldOpticalHudEncoder`, `GraphicalInterfaceWidgets`.
- AutoSpace `H` focus view drives the new shell; keep `--hmi-click` / `--hmi-cam` / `--hmi-engine` CLI compatibility by mapping to `Command` ids.

### Phase 6 — Retire and document
- Delete `TabletHmi.html`, `Workbench/Runtime/TabletHmiStandaloneApp.js`, `Workbench/Units/CenterConsoleHmiEncoder.js`, `Workbench/Runtime/GraphicalInterfaceWidgets.js`, dead CSS.
- Update `ImportantNotes.md`, `Tracker.md`, `FolderStructure.md`, `BannedWordsVocabulary.md`, and the workspace READMEs (naming audit per §7).

---

## 5. Non-negotiables I will not break (from this repo's own `ImportantNotes.md`)

| Invariant | Consequence for this work |
| :--- | :--- |
| **§1** GPU-only overlays, `.slang` only | No HTML/ImGui/CPU path for the HMI; no new `.glsl`/`.hlsl` |
| **§3** ImGui 8-patch stack | No manual `ExternalPackages/` edits; new chrome uses `Engine/Components/` |
| **§6** HTML→C++ screenshot gate, zero simplifications, `Exhibits/Images/` proofs | **Blocked in this sandbox** (no headless browser). Proofs must come from your machine or CI — I will build the harness, not fake the proof |
| **§7** Workspace READMEs + naming audit | Docs land in the same commit as code |
| **`BannedWordsVocabulary.md`** | FrontierOS wording (e.g. "hub", "feed", "dispatcher") must be audited before any text enters `Engine/` |

**One thing I need you to confirm:** I cannot run a browser here. Every "does it look right" check in Phases 1–4 needs either (a) you running `python3 Experimental/FrontierOs/tools/serve.py` and sending screenshots, or (b) a CI job with headless Chromium. Without one of those, I can only prove *structural* parity (rects, primitives, contract diffs) — not pixels.

---

## 6. Effort map

| Phase | Content | Sessions |
| :--- | :--- | :--- |
| 0 | Baseline import (sliced) | 1–2 |
| 1 | FrontierOS as `Experimental/` reference | 1 |
| 2 | Shared contract + bridge | 1–2 |
| 3 | 20 services re-pointed at engine truth | 3–5 |
| 4 | Native port: shell + 19 apps | 15–25 |
| 5 | Cluster/HUD isolation + CLI compat | 1 |
| 6 | Retirement + docs | 1 |

---

## 7. Open decisions

1. **Route:** Option 1 / 2 / 3 (recommended: 3).
2. **`Exhibits/Images/` (bulk of 118 MB):** import the Baseline proofs, or regenerate for this commit?
3. **Pixel proof channel:** your machine, or add a CI headless-Chromium job?
4. **`CabinClimate`:** the one old page with no FrontierOS counterpart — rebuild it as a FrontierOS app, or drop it into Tune?
