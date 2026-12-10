# 🧩 Tablet HMI Replacement Plan — Retire `CenterConsoleHmiEncoder`, Adopt Frontier OS

> **TL;DR**: The old tablet OS is one C++ encoder (`CenterConsoleHmiEncoder`, `4,278` lines) plus its HTML twin (`TabletHmi.html` + `Workbench/Units/CenterConsoleHmiEncoder.js`, `3,566` lines). Frontier OS (branch `arena/5d73d190-frontier`) is a complete `20,784`-line DOM/CSS/WebGPU operating system with **no** C++ twin. This plan replaces the old tablet OS with Frontier OS in **9 phases**, in this order: **(1)** import the engine workspace into this empty branch, **(2)** land Frontier OS unmodified as the reference studio, **(3)** freeze the page/app migration ledger, **(4)** settle the device-host decision, **(5)** port the OS shell to a `96 B` primitive encoder, **(6)** port 19 apps one at a time, **(7)** rebind touch/vehicle/storage, **(8)** flip the flag and delete the legacy encoder in a dedicated commit, **(9)** prove and document. Nothing is overwritten by a `git merge`; the two workspaces are imported as **content commits** and the old OS is only deleted after two green build milestones.

---

## 1. What actually exists (measured, not assumed)

| Property | Engine workspace `arena/e55bb220-frontier` | Frontier OS `arena/5d73d190-frontier` |
| :--- | :--- | :--- |
| Branch relationship | **`81` commits ahead of `main`** | **`63` commits ahead of `main`** |
| Shared base | `c94bcf3` *Initial commit* (tree = `README.md` only) | same commit |
| Tracked files | `3,240` | `433` |
| On-disk size | `390 MB` (`274 MB` is binary content) | `65 MB` (`11 MB` excluding the duplicated `StudioKit` folders) |
| Tablet OS | `Engine/Components/Instrumentation/CenterConsoleHmiEncoder.{h,cpp}` + `GraphicalInterfaceWidgets.{h,cpp}` (`9,463` lines) | `src/os/` + `src/services/` + `src/apps/` (`20,784` lines incl. `3,735` CSS) |
| HTML twin | `TabletHmi.html` (`197`), `Workbench/Units/CenterConsoleHmiEncoder.js` (`3,566`), `Workbench/Runtime/GraphicalInterfaceWidgets.js` | *is* the HTML — `index.html` → `src/main.js` |
| Rendering | Vulkan 1.3 + `.slang` instanced SDF (`96 B` × `571` primitives), WebGL2 mirror in `Workbench/` | DOM/CSS layout, WebGPU wallpaper with Canvas2D fallback, WebGL2 cluster |
| State | `HmiInteractiveConfiguration` (~`130` fields) + `HmiTouchCommand` (`167` values) | `OS.storage` (`localStorage`) + `18` service modules |
| Apps | `15` encoded pages (`HmiPageCategory`, `Count = 14`) | `19` registered apps, `25` app files, `8` retired-but-present |
| Typeface | TrueType → `1024²` SDF atlas (`LoadTrueTypeFile`, `.ttf` only) | Outfit **variable `woff2`** + `845`-line SVG icon sets |
| Design resolution | `1280 × 720` (Surface 3, `0.37 m × 0.21 m`) | `1920 × 1080` stage scaled by `fitStage()` |

### 1.1 The one thing that would break everything

🔴 **The two branches are not parent/child — they are siblings off `c94bcf3`, and Frontier OS's own history *deleted the engine tree*.** A `git merge arena/5d73d190-frontier` resolves `3,240` engine files to *absent* and replaces `README.md` and `index.html`. Verified overlap: `185` files touched by both, `180` of them **byte-identical blobs** — the only real differences are `README.md`, `index.html`, `Automation/StudioKit/{BuildStudioKit,Materials}.py` and `Content/Geometry/StudioKit/StudioKitManifest.json`.

💡 **Therefore: no merge. Import, don't merge.** Two content commits, each revertible on its own.

### 1.2 Forward-port, don't back-port

Frontier OS's `Automation/StudioKit` is **newer** than the engine workspace's (`2026-12-09` vs `2026-12-07`) and adds `Parts/TitanWalker.py`, `ExportMechDemo.py`, `TitanWalker.glb`, `Content/Geometry/StudioKit/Previews/`. Its copy also drags in **`33` tracked `__pycache__/*.pyc` files**. So the StudioKit sync is exactly **`3` modified files + `4` additions**, and the `.pyc` files are dropped.

### 1.3 The cluster is already shared — never fork it

`InstrumentPrimitiveShaders.js`, `ModularGaugeComponents.js`, `ProceduralTypefaceBuilder.js`, `ReusableClusterWidgets.js` are **byte-identical** between `Workbench/` and Frontier OS's `src/gfx/cluster/vendor/`; `InstrumentClusterEncoder.js` differs **only** by import paths (`4` lines). The new OS already ships the engine's cluster renderer. That single fact is what makes this replacement safe: **Surface 1 (HUD), Surface 2 (cluster) and Surface 4 (dashboard widgets) do not move at all.** Only Surface 3 changes owner.

---

## 2. What "replace" means, precisely

```
                    BEFORE                                  AFTER
  ┌──────────────────────────────┐        ┌──────────────────────────────┐
  │ Surface 3 = CenterConsole    │        │ Surface 3 = Frontier OS shell│
  │ HmiEncoder (C++, 14 pages)   │        │ encoder (C++, 19 apps)       │
  │ HTML twin: TabletHmi.html    │        │ HTML truth: Experimental/    │
  │ + Workbench/Units/…          │        │ FrontierOS/ (unmodified)     │
  └──────────────────────────────┘        └──────────────────────────────┘
  Surface 1 HUD   ─┐                      Surface 1 HUD   ─┐  unchanged
  Surface 2 Cluster ┘ unchanged            Surface 2 Cluster ┘  5 designs
  Surface 4 Widgets ─ unchanged            Surface 4 Widgets ─ unchanged
```

| Legacy artefact | Fate | When |
| :--- | :--- | :--- |
| `CenterConsoleHmiEncoder.{h,cpp}` (`4,278` + `160`) | 🏁 **Delete** | Phase 8, dedicated commit |
| `GraphicalInterfaceWidgets.{h,cpp}` (`3,600` + `543`) | 🏁 **Delete** (only consumer is the encoder — verified) | Phase 8 |
| `Workbench/Units/CenterConsoleHmiEncoder.js` (`3,566`) | 🏁 **Delete** | Phase 8 |
| `Workbench/Runtime/GraphicalInterfaceWidgets.js`, `TabletHmi.html`, `TabletHmiStandaloneApp.js` | 🏁 **Delete** | Phase 8 |
| `HmiPageCategory` / `HmiInteractiveConfiguration` / `HmiTouchCommand` | 🚧 **Replaced** by `TabletOs*` types generated from the OS ledger | Phase 3 → 7 |
| `InstrumentPrimitiveBuffer`, `InstrumentPrimitiveRasterization.slang`, software rasterizer | 🟢 **Keep and reuse** | — |
| `InstrumentClusterEncoder`, `WindshieldOpticalHudEncoder`, `DashboardWidgetOverlayEncoder` | 🟢 **Keep** | — |
| Cluster vendor JS in Frontier OS | 🟢 **Keep, single-sourced** | Phase 2 |
| `Exhibits/VehicleInstrumentationValidation.cpp` HMI sections | 🚧 **Rewritten** against the new encoder | Phase 5 → 8 |

---

## 3. Phases

### Phase 0 — Import the engine workspace into this branch (empty repo → engine)

| Step | Action | Commit |
| :---: | :--- | :--- |
| 0.1 | Fetch `arena/e55bb220-frontier` as a local ref; `git checkout <sha> -- .` at repo root (no merge, no parent rewrite) | `Import engine workspace (e55bb220)` |
| 0.2 | Drop `__pycache__/`, `*.pyc`, `.DS_Store`, `Thumbs.db` from the import | same commit |
| 0.3 | Binary content (`Content/`, `EngineContent/`, `Exhibits/Images/`, `Experimental/*/GeometryExports`) as its own commit so a size problem can be reverted alone | `Import engine content (binaries)` |
| 0.4 | Verify: `git ls-files | wc -l` ≈ `3,240`; no file from `main` lost | — |

🔴 Turn-end patchset cap is ~`128 MB` / `10,000` files. `Exhibits/Images` (`118 MB`) and `Experimental/MechaHyenaVehicleHunt/GeometryExports` (`49 MB`) are the only true risks. If the cap bites, 0.3 lands in two commits and I report the exact list rather than silently dropping proof sheets.

### Phase 1 — Land Frontier OS as the reference studio (unmodified)

| Step | Action |
| :---: | :--- |
| 1.1 | Copy **only** `src/ assets/ levels/ models/ lobby/ screensavers/ auth/ tools/serve.py index.html README.md` into `Experimental/FrontierOS/` (repo convention: HTML reference UI lives in `Experimental/`) |
| 1.2 | **Never** let it own the root `README.md` or root `index.html` (that is the trap in §1.1) |
| 1.3 | Exclude `__pycache__`, `.pyc`, and its `Content/` + `Automation/` copies |
| 1.4 | Forward-port StudioKit `3` files + `TitanWalker` additions from Phase 1's source, in its own commit |
| 1.5 | Serve it (`python3 tools/serve.py`) → live preview → screenshot **every** screen into `Exhibits/Images/FrontierOsShell/` |

🟢 Gate: the OS runs from inside this repo, unchanged, at `1920 × 1080`.

### Phase 2 — Freeze the migration ledger

`Documentation/Plans/FrontierOsTabletMigrationLedger.md` — one row per screen, with: OS source file, LOC, C++ encoder target, primitive-count budget, touch regions, dependencies, status. Generated by script where possible (`grep`/AST-lite over `src/apps/*.js` view functions), reviewed by hand. **Every later phase ticks this file.**

| Ledger field | Why it exists |
| :--- | :--- |
| `Screens` | `19` apps + shell (`boot`, `lock`, `home`, `appgrid`, `recents`, `controlcentre`, `notifications`, `settings` × `12` pages) |
| `Dependencies` | Tune → Energy + Paint; Store → Wallet + Market; Cockpit → cluster vendor |
| `Primitive budget` | old tablet used `571` primitives; each new screen must fit a declared budget |
| `Retired-or-port` | `8` unregistered app files (audio, calculator, feed, gamecenter, laptimer, navigation, notes, tiles2048) — port only if re-registered |

### Phase 3 — Settle the device-host decision (blocking gate, do not skip)

The OS is HTML. The engine has **no browser host**: no CEF, WebView2, WebKitGTK or Ultralight anywhere in the tree, and **no Android platform layer either** (`Engine/Windowing/` contains `PlatformWindowDesktop.cpp` + `PlatformWindowStub.cpp` only — `PlatformWindowAndroid.cpp` is documented in `FolderStructure.md` but absent).

| Option | Device runs | Built-in 1:1 with Frontier OS | Engine invariants (`.slang`-only, GPU UI) | Effort | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **A — Native encoder port** | C++ / `.slang` re-encoding of every screen | 🟢 by construction after port | 🟢 preserved | 🔴 `20.8k` LOC to re-author | **Recommended** |
| **B — Embedded WebView** | Frontier OS unmodified | 🟢 literally identical | 🔴 breaks GPU-UI mandate, adds a JS runtime per surface | 🟢 days | Reference oracle only |
| **C — Hybrid (WebView apps, native cluster/HUD)** | Split | 🚩 two runtimes, two renderers | 🚩 partial | 🟡 | Rejected |
| **D — WebView now, native later** | Frontier OS first, port underneath | 🟢 immediately | 🚩 ships a temporary browser | 🟡 | Fallback if A schedule slips |

💡 **Recommendation: A**, with **B used only as the visual oracle during the port** (that is exactly what Phase 1 is for). This keeps the existing pattern the repo already proved for cluster/HUD: *HTML is the spec, `.slang` is the product.*

Two sub-decisions ride on this gate:

| Sub-decision | Options | Recommendation |
| :--- | :--- | :--- |
| Design resolution | `1920×1080` re-flow vs `1280×720` Surface 3 | Encode at `1920×1080`, present at `1280×720` (`0.667` scale) — Surface 3 geometry stays untouched |
| Typeface | Outfit variable `woff2` | Convert to static `TTF`, add to `EngineContent/Fonts/`, `Automation/PrepareFonts.py`; `LoadTrueTypeFile` cannot read variable `woff2` |

### Phase 4 — Shell first (`TabletOsShellEncoder`)

Recommended new module: `Engine/Components/TabletOs/` (banned-word clean: `…Register`, `…Repository`, `…Extension`, `…Catalogue` — **not** `…Manager`/`…Service`/`…Hub`).

| Order | Screen | Reuses |
| :---: | :--- | :--- |
| 1 | Boot bar + lock screen + clock | `RoundedBox`, `MsdfCharacter` |
| 2 | Home (solid wallpaper, clock, date, temperature/range) + vehicle wallpaper | `QuadraticBezierCurve`, existing vehicle mesh |
| 3 | App grid (search, drag-reorder, long-press menu) | `SquircleApplicationIcon` motifs → `VectorIconRepository` |
| 4 | Status bar + nav bar (grid / recents / home / back / PTT / volume) | `TopStatusBarDescriptor` equivalents |
| 5 | Control centre (quick tiles, brightness, volume, vehicle summary) | `ContinuousSliderDescriptor`, `ToggleSwitchDescriptor` |
| 6 | Recents overview + notifications/banners | `InstrumentSpringMotion` for the card stack |
| 7 | Settings hub (`12` pages) | `ScalarSlider`, `ExclusiveSelector`, `DropdownSelector` |

🟢 Gate per screen: PNG in `Exhibits/Images/FrontierOsShell/` + `≤ 5 %` pixel delta vs the Phase-1 screenshot (`Constants::MaximumOptimizationPixelDelta`).

### Phase 5 — Apps, dependency order, one commit each

| # | App | Depends on | Notes |
| :---: | :--- | :--- | :--- |
| 1 | Settings pages (per-app) | shell | already in Phase 4 |
| 2 | Tune (`configurator.js`, `537`) | Energy | live X-ray mesh already exists in engine |
| 3 | Paint (`487`) | Tune, Gallery | skins + livery previews |
| 4 | Energy (`energy.js`) | — | feeds Tune + cluster gauges |
| 5 | Cockpit (`199`) | **cluster vendor JS** | bridge to `InstrumentClusterEncoder` — no new encoder |
| 6 | Telemetry (`164`) | Energy | top-view render + pressures |
| 7 | Lighting (`339`) | cabin mesh | replaces old `VehicleCustomizerApp` page |
| 8 | Gallery (`146`) | Paint | wallpaper set → Settings |
| 9 | Marketplace (`464`) | Wallet, PackageCatalogue | replaces old `ApplicationMarketApp` |
| 10 | Exchange (`384`) + Wallet (`375`) | — | replaces nothing; new surface |
| 11 | Messages (`402`) | Contacts | replaces old `MessagingChatApp` |
| 12 | Team Radio (`radio.js`) | Comms | mic via `Engine/AudioSpace` |
| 13 | Connect / online (`646`) | EOS transport (already in `Engine/NetworkingSpace/Transports`) | largest single app |
| 14 | Magazines, games (`4`), retired apps | Marketplace | only if re-registered |

ℹ️ Old-to-new page mapping is **not** 1:1: old `RouteNavigation`, `CabinClimate`, `CameraTelemetry`, `MediaAcoustics`, `EditorialFeedApp`, `ArcadeRacerApp`, `AppearanceThemeApp`, `TelemetryStorageApp` have **no registered counterpart** in Frontier OS's catalogue (`navigation.js`, `feed.js`, `audio.js` exist but are unregistered). 🔴 **This is the biggest scope question and must be answered before Phase 5 starts** (§5, Q2).

### Phase 6 — Bind vehicle, touch and persistence

| Concern | Old | New |
| :--- | :--- | :--- |
| Vehicle input | `VehicleInstrumentReading` (530-line struct) | keep, extend; OS `services/vehicle.js` semantics become the struct's source |
| Touch | `ResolveTouchCommand(u,v)` → `HmiTouchCommand` (`167` values) | region table generated from the ledger; multi-touch via `Engine/Input/InputExchange` (`MaximumTouchContactSlots = 16`) |
| Persistence | fields in `HmiInteractiveConfiguration` | `localStorage` keys (`frontier.os.*`, `launcher.v4`) → `.Space` container via `Engine/Codecs` |
| Scroll | `ApplyScrollDelta` | `SmoothScrollView` + `RetainedCanvasCache` for dirty-invalidated lists |

### Phase 7 — Feature flag and cut-over

`--hmi-os=frontieros|legacy` in `Projects/AutoSpace/Source/AutoSpaceLaunch.cpp` (the `SetHmiPage` block already there is the insertion point). Surface 3 keeps `CenterConsoleHmiEncoder::DefaultWidthPx/HeightPx` constants until Phase 8.

### Phase 8 — Delete the legacy OS (dedicated commit, nothing else in it)

Removal set (exact): `CenterConsoleHmiEncoder.{h,cpp}`, `GraphicalInterfaceWidgets.{h,cpp}`, `Workbench/Units/CenterConsoleHmiEncoder.js`, `Workbench/Runtime/GraphicalInterfaceWidgets.js`, `Workbench/Runtime/TabletHmiStandaloneApp.js`, `TabletHmi.html`, the `5` CMake source lines, the `2` README rows, the `~20` HMI blocks in `Exhibits/VehicleInstrumentationValidation.cpp`, the `14` `SetHmiPage` string branches.

🟢 Precondition: two consecutive green `cmake --build` + `ctest` milestones with the flag on `frontieros`, and every ledger row ticked.

### Phase 9 — Prove and document

Rebuild `Documentation/Plans/MarkdownStudioViewer.html`, update `README.md`, `Documentation/README.md`, `Documentation/Plans/README.md`, `Engine/Components/Instrumentation/README.md`, `Documentation/FolderStructure.md`, `Exhibits/Images/FrontierOsShell/` proof sheets, and a Migration Report with the measured pixel deltas.

---

## 4. Anti-mess safeguards (the rules I will hold myself to)

| # | Rule |
| :---: | :--- |
| 1 | 🔴 **No `git merge` between the two branches** — content import only, one commit per source, each independently revertible |
| 2 | 🔴 **Frontier OS never owns a root file** — its `README.md`/`index.html` live under `Experimental/FrontierOS/` |
| 3 | 🔴 **Port behind a flag**; the legacy encoder keeps rendering until Phase 8 |
| 4 | 🔴 **One screen = one commit** with its own PNG proof; a screen without a proof sheet is not "done" |
| 5 | 🔴 **No new GPU machinery** — everything rides `InstrumentPrimitiveBuffer` + `InstrumentPrimitiveRasterization.slang` |
| 6 | 🟢 **Cluster JS stays single-sourced** — never edit the copy in `Experimental/FrontierOS/src/gfx/cluster/vendor/` |
| 7 | 🟢 **No copied `.pyc`, `node_modules`, or `__pycache__`** from the OS branch |
| 8 | 🚧 **Banned vocabulary renamed before C++ lands**: the OS carries `~500` hits (`Service` 31, `Hub` 11, `bloom` 10, `Module` 13, `Object` 147, `Data` 90, `Info` 77, `Frame` 42, `Handler` 2, `Controller` 11). HTML may keep them as reference; **C++ files may not** |
| 9 | 🚩 **WGSL is forbidden** — `src/gfx/shaders.js` + `wallpaper.js` WebGPU shaders are translated to `.slang`, never pasted |
| 10 | 📝 **Ledger or it didn't happen** — Phase 2's ledger is the single source of truth for remaining work |

---

## 5. Decisions I need from you (before Phase 3)

| # | Question | Options | My recommendation |
| :---: | :--- | :--- | :--- |
| Q1 | Device host (§3 Phase 3) | A native encoder · B WebView · D WebView-now · C hybrid | **A**, B as oracle |
| Q2 | Apps with no Frontier OS counterpart (`Navigation`, `Climate`, `Cameras`, `Media`, `Feed`, `Arcade`, `Themes`, `Files`) | drop · port old encoder pages as-is · build new in the OS | **Decide after the ledger** — my default is *drop to 19 OS apps, keep cluster/HUD*, which shrinks scope by `~4,000` C++ lines |
| Q3 | Where Frontier OS lands | `Experimental/FrontierOS/` · `Projects/FrontierOs/` · repo root | **`Experimental/FrontierOS/`** (matches `FolderStructure.md` line 19) |
| Q4 | Binary content in Phase 0 | everything · everything except `Exhibits/Images` + `MechaHyena` exports | **everything**, split into two commits so a cap failure is recoverable |

---

## 6. Milestone ledger

| Phase | Deliverable | Gate | Status |
| :---: | :--- | :--- | :---: |
| 0 | Engine workspace in this branch | `3,240` files, no loss vs `e55bb220` | 🔴 |
| 1 | Frontier OS running from `Experimental/FrontierOS/` | full screenshot set | 🔴 |
| 2 | `FrontierOsTabletMigrationLedger.md` | every screen + app listed, budgets set | 🔴 |
| 3 | Host + resolution + typeface decided | your Q1–Q4 answers | 🔴 |
| 4 | `TabletOsShellEncoder` — boot/lock/home/grid/bars/centre/recents/settings | `≤ 5 %` delta per screen | 🔴 |
| 5 | 19 apps ported | `≤ 5 %` delta per app | 🔴 |
| 6 | Touch / vehicle / storage rebound | multi-touch + persistence round-trip test | 🔴 |
| 7 | `--hmi-os` flag, both paths build | `ctest` green ×2 | 🔴 |
| 8 | Legacy OS deleted | dedicated commit, build green | 🔴 |
| 9 | Proof sheets + docs + report | Markdown Studio rebuilt | 🔴 |
