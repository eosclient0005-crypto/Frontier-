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
