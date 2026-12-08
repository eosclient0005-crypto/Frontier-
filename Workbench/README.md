# 🖥️ WebGL2 GPU Vehicle Instrumentation Workbench

> **TL;DR**: 1:1 browser-native WebGL2 mirror of the Vulkan `.slang` + C++20 vehicle instrumentation architecture, driving 4 persistent GPU FBOs onto the authentic `25,068`-triangle `ControlVehicle` cockpit + 3D AR world entities (Fuel Oasis, `75m` Lead Car, Oncoming Traffic, Crossing Stag) at 60+ FPS (`10` JS/CSS files).

---

## 🗂️ Structure

| Subfolder | Contents |
| :--- | :--- |
| `Shaders/` | `InstrumentPrimitiveShaders.js` (`96 B` instanced 12-category SDF/MSDF GLSL ES 3.00) & `CockpitWorldShaders.js` (3D clearcoat world + diegetic/collimated surface projection) |
| `Runtime/` | `ProceduralTypefaceBuilder.js`, `ModularGaugeComponents.js`, `VehicleGeometryLoader.js`, `VehicleDynamicsSimulator.js`, `CockpitGpuWorkbenchApp.js` |
| `Units/` | `WindshieldOpticalHudEncoder.js`, `InstrumentClusterEncoder.js`, `CenterConsoleHmiEncoder.js` |
| `Styles/` & `Fonts/` | Frontier dark-glass tokens (`#050507` / `#181a1f` / `#3dd68c`) & self-hosted Font Awesome Free solid (`fa-solid-900.woff2`) |

---

## 🛒 Car HMI Launcher & Frontier App Market (`CarMarket.html`)

Root entry `CarMarket.html` (`python3 ServeWorkbench.py 8080 CarMarket.html`) is a standalone **WebGL2 16:9 center-stack launcher + Android-style app market** built on locally vendored Three.js `0.160.1` (`Vendor/three.module.min.js`, zero CDN calls) and the authentic `25,068`-triangle `ControlVehicle` FCT1 geometry.

| Surface | Highlights |
| :--- | :--- |
| **Home Launcher** | Orbitable clearcoat `ControlVehicle` hero, drive modes (Auto / Sport / Off-Road / Tow / X-Ray), interactive 3D hotspots (hood, tailgate, charge port, e-lockers), nav/media/altimeter cards, notification shade |
| **Android App Drawer** (`A`) | Paged `6×3` squircle icon grid (18/page), search, jiggle edit mode, drag-to-reorder, one-tap uninstall of Market apps |
| **Frontier Market** (`M`) | Categories, search, featured hero, app detail sheets, animated download rings, update flow, automatic install onto launcher (`localStorage` `frontier.carhmi.market.v1`) |
| **Hosted Apps (30)** | Surround & X-Ray perception + ultrasonic arcs, Off-Road Telemetry Pro (heightfield articulation + inclinometer + PSI/altimeter), Dashcam DVR (real WebGL frame capture), Climate (cabin-cutaway 3D airflow), Media/Radio/Spotify, Navigation, Energy/Charging, OBD-II, Track G-circle, parked Pulse Breaker arcade, and more |
| **Renderer** | `ControlVehicleWebGLRenderer.js`: PMREM softbox reflections, PCF soft shadows, clearcoat paint, rear-wheel steering, 4-corner damper travel bars, smoky NormalBlending X-Ray shader, translucent cabin cutaway, forward dashcam highway |

Keyboard: `H` Home · `A` App Drawer · `M` Market · `Esc` Back/Close · `←/→` Drawer pages · `Space` Play/Pause (or launch ball in Pulse Breaker).

### ✨ XParticle GPU Wallpapers (`Workbench/Runtime/XParticleWallpapers.js`)

`#HmiWallpaperCanvas` renders live XParticles-style advection behind the transparent `ControlVehicle` surface and HMI glass views (Home, Android Drawer, Market, full-sheet apps).

- **Reference recreations:** `Silk Koi` (`2fce` — swimming particle koi: plump marbled amber/periwinkle torso, blunt snout, eye glints, short barbels, dorsal & pectoral veils, feathered butterfly-koi tail), `Fiber Halo` (`f99a` — concentric ice-cyan optical fibers + shallow-focus bokeh), `Abyssal Crest` (`7d01` — combed cobalt currents + curling ice-white lip & spray), `Emerald Bloom` (`ade5` — hex-beaded cyan dome, 44-pearl ring, green-cyan petal fountains).
- **Additional scenes:** `Solar Vortex`, `Aurora Veil`, `Neon Double Helix`, `Photon Monsoon`, `Spectral Plankton`, `Accent Resonance` (HMI-accent + media-beat reactive), and `Midnight Glass` (particles paused).
- **Wallpaper Studio:** open from Home chip, dock wand button, App Drawer, Car Theme / Settings quick-select, Ambient, or **`W`**. Includes family filters, GPU-baked `448×252` previews, crossfade morphing, oriented comet-streak sprites, lens-bokeh discs, pointer parallax, and sliders/toggles for advection speed, luminance, depth bokeh, particle density, accent matching, media beat pulse, and Calm Motion in Drive.
- **Shortcuts & performance:** `W` Studio · `N` / `Shift+N` next/previous · `F` immersive view (Home or Studio) · `←/→` cycle inside Studio · `Esc` exit immersive / close. Up to `72,000` GPU particles on hardware WebGL2 (`15,000` at `0.55×` scale on SwiftShader), adaptive density guard, `20–40 FPS` throttling when occluded by 3D/Market surfaces, persisted under `wallpaper` in `frontier.carhmi.market.v1`.

### 🧪 XParticle 3D Lab (`../ParticleLab.html`)

Standalone **true-3D rapid-prototyping previewer** (separate from the HMI shell) for tuning volumetric XParticles-style wallpaper presets in perspective world space (`Y`-up) before porting them into HMI presets.

- **Entry points:** open `./ParticleLab.html` directly, click **XParticle 3D Lab** on the `index.html` options bar, click **3D Lab** in HMI Wallpaper Studio, or jump back via **Car HMI** / **HMI Studio** (`CarMarket.html#wallpapers`).
- **True-3D engine (`Runtime/XParticle3DEngine.js`):** Three.js `PerspectiveCamera` + orbit/dolly/pan (`Shift`/right-drag pan, wheel dolly, `Alt`+wheel focal distance); GPU-deformed translucent 3D membranes with cross-region seam rejection & border feathering; golden-ratio stratified `LineSegments` filaments (`96` segs GPU / `56` SwiftShader); up to `260,000` GPU (`42,000` software) oriented comet/bokeh `Points` with thin-lens view-depth CoC; 3D simplex curl advection + vortex + fray; RK2 Aizawa ODE `DataTexture`; half/quarter-res soft-knee HDR veiling glare + ACES tonemap, vignette, grain & radial chroma. Radiant-energy normalization (`uDensityNorm`, `uLineGain`) keeps exposure consistent between `42k` SwiftShader and `190k–260k` hardware counts.
- **10 parametric 3D forms (8 anatomy sliders each):** `1` Silk Koi (volumetric swimming torso, two-lobed butterfly tail, dorsal & paired pectoral veils) · `2` Fiber Halo (depth-staggered arc bundles + sparse CoC bokeh) · `3` Abyssal Crest (hollow log-shrinking C barrel, combed run-up, crisp rim + outer echoes, ballistic spray) · `4` Emerald Bloom (prolate tilted Fibonacci-bead core, 48 pearls on double wire, upward blue/green sail petals & fountains) · `5` Molten Curl Silk · `6` Aizawa Trajectory · `7` Twin Fiber Helix · `8` Solar Accretion Disk + bipolar jets · `9` `(p,q)` Torus Knot Lightpipe · `10` Dipole Corona.
- **Live inspector:** Form Anatomy, XParticles Forces (curl scale/strength/rate, vortex, fray, hue shift, iridescence), Particles & Filaments, 4-stop Color Ramp (`Marble` / `Life` / `Depth` / `Lateral` / `Speed`) + one-click palettes + background/haze, DOF & Glare (**Focus on Target**, aperture, bokeh bias, exposure, soft-knee glare), and Camera 3D (FOV, az/el, dolly, target XYZ, Dutch roll, turntable). Double-click any slider label to reset its default; **Mutate** / **Dice** explore variations; orange dot marks unsaved edits.
- **Framing & reference matching:** aspect masks (`Free`, `16:9 HMI`, `21:9`, `1:1`, `9:16`), **HMI Safe** zones (status `6.4%`, right rail `31.5%`, dock/climate `9.4%`), 3D grid/axes (`G`), and a draggable **Reference** pin (file picker, drag-drop image, or clipboard paste) with `0–85%` viewport blend compare.
- **Prototyping workflow:** live 3D rail thumbnails, play/pause (`Space`), `±0.25 s` step, `0–90 s` time scrub, speed & quality scale, **Pure View** (`H`, auto-hiding exit pill) & fullscreen (`F`), aspect-cropped **PNG** capture, autosaved draft + custom presets in `localStorage` (`frontier.particlelab.draft.v1`, `frontier.particlelab.customs.v1`), JSON import/apply/download/copy (file, drag-drop, or editor), and **Copy JS** emitting a paste-ready `XParticle3DPresets` entry.
- **URL params & keys:** `?preset=koi3d&fresh=1&aspect=16:9&safe=0&pure=1`. Keys: `1–9` / `0` built-in presets · `[` `]` cycle · `Space` play/pause · `R` Ref Match camera · `G` grid · `H` pure view · `F` fullscreen · `Shift+S` save custom.
