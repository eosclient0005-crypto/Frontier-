# AutoSpace · Adaptive Nanite 3D Surfel Global Illumination & Toroidal Clipmap (WebGPU)

Real-time **World-Complete Adaptive 3D Surfel Global Illumination** and **BVH4 Area/Emissive Shadow** rendering engine built from scratch in vanilla ES Modules and WebGPU WGSL 1.0, running across all three 1:1 AutoSpace studio and racing environments.

> **Pure Adaptive 3D Surfel GI + 4-Ring Toroidal 3D Clipmap** — All multi-bounce global illumination is solved directly in 3D world space using a **4-Level Nanite-style hierarchical 3D Surfel DAG (`LOD 0..3`)** (`SH1` directional irradiance + pre-integrated outgoing radiosity) indexed by a **4-Ring Camera-Centered Power-of-Two Toroidal 3D Clipmap (`32 × 16 × 32` per ring, `0.25 m → 0.50 m → 1.00 m → 2.20 m`) + Global Exterior Anchor (`48 × 16 × 64`)** Compressed Sparse Row (`CSR`) spatial grid and a 64-byte quantized 4-wide two-level bounding volume hierarchy (`TLAS4 + BLAS4`). Zero Radiance Cascades, zero SDFGI, and zero screen-space-only GI fallbacks.

---

## Real-Time WebGPU Pipeline

1. **Pass 1 — Hardware Raster Visibility G-Buffer (`VisibilityGBuffer.wgsl`)**
   - Exact `32 B/pixel` MRT budget (`PosAndMat: rgba32float` + `NormAndDepth: rgba16float` + `GeomNormRough: rgba16float` + `depth32float`) compatible with baseline WebGPU limits.
2. **Pass 1.5 — GPU Warm Surfel `SH1` Inheritance (`SurfelWarmSpawn.wgsl`)**
   - Whenever camera zoom/motion splits a parent surfel into fine children (`L0 → L1 → L2 → L3`, down to `~6.2 cm` micro-surfels on vehicles and `~7.5–13.5 cm` on props/architecture) or coalesces fine surfels back into coarse parents, a persistent `65,536`-slot GPU pool with **two-phase deferred slot quarantine** guarantees `{dstSlots} ∩ {srcSlots} = ∅` and copies/averages converged parent/child `SH1` + outgoing radiosity into both ping-pong buffers before integration — **zero dark flash and zero irradiance pop**.
3. **Pass 2 — 3D World Surfel Multi-Bounce Radiosity (`SurfelRadiosityIntegrate.wgsl`)**
   - `@workgroup_size(64)` world-space persistent `SH1` solver over active pool slots up to `65,536` surfels (`1/4` staggered steady-state `1/N` progressive convergence + automatic every-frame fast convergence on freshly subdivided surfels + multi-bounce warmup/HQ baking + optional **`0.0 ms` Freeze Baked Surfels** static GI lock).
   - Cleanly separates **Multi-Bounce Hemisphere Indirect `SH1`** (`row0..3.xyz`) from **Pre-Integrated Outgoing Total Radiosity** (`row1..3.w`) so primary pixels never double-count direct light while secondary bounce and glossy reflection rays evaluate lit multi-bounce radiance in `O(1)`.
4. **Pass 3 — Emissive & Photometric Area Shadow Raytracer (`EmissiveDirectShadow.wgsl`)**
   - Per-pixel importance selection across `AreaQuad`, `LinearTube`, and LM-63 Type-C `PhotometricIes` emitters (studio softboxes, octabanks, Fresnel barn-door spots, green forest LED stages, linear pit-garage LEDs, ECE low-beam headlamps, DRLs, and ruby taillight bars).
   - Traces deterministic key-emitter + control-variate ratio-estimated secondary `BVH4` shadow rays across physical emitter apertures with Karis representative-point area GGX normalization and PCSS world-space penumbra estimation.
5. **Pass 4 — Coplanar Blocker-Aware Penumbra Filter (`BlockerPenumbraFilter.wgsl`)**
   - Rigid-body 3D motion-reprojected temporal accumulation + world-space tangent-plane bilateral filter that preserves razor-sharp contact shadows while widening smoothly into physical area penumbrae.
6. **Pass 5 — Toroidal Clipmap 3D Surfel GI, Sub-Surfel Contact & BVH4 Glossy/Glass Resolve (`SurfelGiSpecularResolve.wgsl`)**
   - Evaluates continuous `C2` Wendland + normal/coplanarity-weighted Geomerics non-linear `SH1` irradiance across the **4-Ring Toroidal 3D Clipmap** (`& 31, & 15, & 31` bitwise wrap + `C1` core-to-margin fade across rings + continuous Nanite parent/child `sBlend` crossfade), blended with adaptive close-up sub-surfel `BVH4` contact rays, `BVH4` 3D clearcoat/metallic/wet-epoxy reflections, and thin automotive glass transmission.
7. **Pass 6 — Studio AgX Tonemapper & Volumetric Stage Overlay (`DisplayPresentOverlay.wgsl`)**
   - AgX neutral studio tonemapping, depth-occluded 3D stage dust motes, and interactive Mode 8 split-screen A/B wipe.

---

## Adaptive Nanite Subdivision & 4-Ring Toroidal Clipmap Metrics

| Lobby | Far (`32 m`) Active | Hero (`8.6 m`) Active | Near (`3.9 m`) Active | Close-Up Macro (`1.8 m`) | Toroidal Clipmap Coverage |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **1 · Cyclorama Studio** | `6,731` (`L0: 5,936`) | `17,273` | `24,367` | `31,699` (`L3: 9,106`) | `100.00%` |
| **2 · Forest Soundstage** | `7,332` (`L0: 6,520`) | `15,819` | `20,833` | `28,581` (`L3: 7,030`) | `100.00%` |
| **3 · Racing Pit Garage & Circuit** | `10,642` (`L0: 7,750`) | `24,145` | `27,006` | `37,214` (`L3: 7,529`) | `100.00%` |

---

## Running & Controls

```bash
python3 Serve.py --host 0.0.0.0 --port 8080
```

- **Orbit / Pan / Zoom (`0.55 m – 55.0 m`)**: Left-drag orbit · Right-drag or `Shift + Drag` pan · Scroll wheel zoom right into `0.55 m` macro range to watch surfels continuously subdivide from `LOD 0` (Violet) → `LOD 1` (Cyan) → `LOD 2` (Emerald) → `LOD 3` (Warm Gold).
- **Drive Hero Vehicle (Real-Time Dynamic `TLAS4` + Dynamic Adaptive Vehicle Surfels + Headlamps/Taillights)**: `W / A / S / D`
- **Diagnostic & Comparison Modes (`Keys 1–9`)**:
  - `1` Full Adaptive 3D Surfel GI + Emissive Shadows + BVH4 Reflections
  - `2` Pure 3D Surfel Multi-Bounce GI (Neutral Clay)
  - `3` Emissive & Area Shadows Only (Clay)
  - `4` Direct + Emissive Only (3D Surfel GI Off — A/B Baseline)
  - `5` 3D Oriented Surfel Cloud Discs & Live Radiosity
  - `6` Hybrid BVH4 3D Glossy & Clearcoat Reflections
  - `7` Zero-Miss 3D Surfel Coverage Audit Heatmap
  - `8` Interactive Split-Screen Wipe (`3D Surfel GI` vs `GI Off`)
  - `9` **Nanite Adaptive Surfel Subdivision Tiers (`L3` Gold / `L2` Emerald / `L1` Cyan / `L0` Violet) & Toroidal Clipmap Ring Contours**
- **Adaptive Surfels, Clipmap & Multi-Bounce Baking**:
  - **Nanite Camera Subdivision + Toroidal Clipmap Toggle** & **Camera Subdivision Detail (`0.40x – 2.40x`)**: control the screen-space projected surfel spacing split band (`tauLow..tauHigh`) in real time, with live `L3 / L2 / L1 / L0` telemetry.
  - **Global Surfel Density (`0.40x – 2.20x`)** + **Per-Object Surfel Density Outliner (`0.25x – 2.50x`)** + **Bake HQ Surfels (`16` rays/surfel × `2–24` bounces)** + **Freeze Baked Surfels (`0.0 ms` Static GI)**.
