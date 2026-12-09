# 🧩 AutoSpace Drift-Smoke Crash Fix & Plume Realism Report (`2026-12-06`)

> **TL;DR**: **`AutoSpace` now runs crash-free on `GTX 1650 SUPER` (`4144 MiB`, `LowVRAM=YES`) AND simulates continuous, open-sky-venting volumetric tyre smoke from burnout launch through high-speed drifting to complete dissipation.** Phase 1 resolved the `VK_ERROR_DEVICE_LOST` swapchain/overlay race and VRAM budget; Phase 2 diagnosed and fixed the live driving & end-of-simulation solver defects (`vol.CellOriginSparse = { -24, -48, -24, 0 }` sealing all 6 `InfiniteFloor` faces into an airtight box, missing GPU velocity self-advection + sweep-0 pressure retention, `InfiniteFloor` sponge bypass, `1.32x` Worley haze peak-boosting into periodic blob grids, `30 Hz` sphere-stepping sprite trails, and `680 m` split-portal wheel contact jumps), verified across **`160 / 160` `VehicleTyreSmokeValidation --gpu` checks**, **`32 / 32` `FluidSolverValidation` checks**, and live `AutoSpace` moving-drift & post-drift dissipation renders.

---

## 🔍 1. Root-Cause Diagnosis: Crash (`Phase 1`) & Live Fluid Simulation Defects (`Phase 2`)

| Defect Observed in Live `AutoSpace` | Root Cause in Code | Exact Fix |
| :--- | :--- | :--- |
| **1. `GTX 1650 SUPER` crash on smoke onset** | `ViewportSwapchainPresenter::BlitRenderUnit` lacked external subpass/source barriers and `PresentImageView` bypassed `VulkanInterchange::TimelineSyncHandle`, racing `SimulationViewportOverlayPass` on `ImgFluidCompositeOut_[slot]`, compounded by post-hitch catch-up solves. | 3-slot `ViewportSwapchainPresenter` + 4-slot `SimulationViewportOverlayPass` barriers, triple-buffered `BufForceRecords_`, `1.15x` step clamp, and `ForHardwareVramBytes` (`80×28×80 @ 0.22 m` = `14.3 MB` fixed VRAM on `<= 5 GiB`). |
| **2. End-of-drift full-screen fog blow-up (`000659`, `000702`)** | `FluidGpuSolver::DispatchGpuAsync` left `vol.CellOriginSparse` at `{ -24, -48, -24, 0 }`, while `OpenFace` (`mode == 3` `InfiniteFloor`) tested `(neighbour.y + CellOriginSparse.y) >= 0`. For `height = 28`, `28 - 48 = -20 < 0`, sealing **all 6 window faces** so rising smoke could never exit the `17.6×6.16×17.6 m` box. | Populated exact world-cell corner `vol.CellOriginSparse` (`w = 0`) in `DispatchGpuAsync` and updated `OpenFace` / `IsOpenFluidFace` on dense `InfiniteFloor` (`w == 0`) to test `WorldFromCell(neighbour).y >= 0.0` (only `y < 0` asphalt is solid; sky & 4 side faces are open). |
| **3. Post-drift velocity explosion & wall inflow** | GPU `DispatchGpuAsync` never self-advected or dissipated `ImgVelocity_` (`VelocityDissipation` existed only on CPU), kept `PressureControl.x = 1.0` on Jacobi sweep 0, bypassed `EvaluateOutflowSponge` on `InfiniteFloor`, and clamped out-of-bounds backtraces to boundary-wall density. | Added GPU velocity self-advection (`BufVelAdvectUbo_`, `VelocityDissipation = 0.984`), sweep-0 pressure retention `0.94` (`BufPressIter0Ubo_`), zero-inflow `SampleVolumeDenseOpenAware` in RK2/MacCormack, dense `InfiniteFloor` sponge damping, saturated vorticity (`force / (1 + 0.14|f|)`), `24 m/s` speed clamp, and active-smoke-gated `chassis_rear_wake`. |
| **4. Giant grid of round puffs at dissipation end (`000706`)** | `FluidVolumeMarchCompute` multiplied thin residual grid haze (`d ~ 0.02`) by `smoothstep(0.16, 0.86, billow) * 1.32` (`> 1.0`), boosting periodic `0.59 m` Worley noise maxima into visible isolated spheres across the entire grid. | Added `lowFade = smoothstep(0.008, 0.045, rawStateD)` and strictly **subtractive-only** edge carving (`carve <= 1.0`) so noise erodes plume edges without ever amplifying thin haze. |
| **5. Discrete sprite-like puffs while driving (`000725`, `000714`) & portal jumps** | Stamping discrete `Sphere` masks (`r ~ 0.40 m`) at `30 Hz` while wheels traveled `0.7–1.1 m/tick` left gaps between puffs; straddling Lobby 4's portal (`WorldB` at `Z = 680 m`) jumped `w.ContactPointWorldM` `680 m` from the axle. | Added `ReleaseSourceShapeOrdinal::SweptCapsule` (`shape == 4` in Slang & CPU) bridging `prevEmitPos -> currEmitPos` at `40 Hz` with non-gap-punching jitter (`0.76 + 0.48n`), plus a `1.45 m` axle-distance clamp against split-portal contact jumps. |

---

## 🧩 2. Modified Engine, Shader & Validation Units

| Unit | Summary of Changes |
| :--- | :--- |
| **`Engine/Shaders/Fluid/{FluidVolumeAccess,FluidAdvectCompute,FluidMacCormackCompute}.slang`** | Fixed dense `InfiniteFloor` `OpenFace` (`WorldFromCell.y >= 0.0`), added `SampleVolumeDenseOpenAware` (`0.0` outside open faces instead of wall-clamping), relaxed MacCormack `lo/hi` bounds on open inflow, and added `isnan`/`isinf` sanitization. |
| **`Engine/Shaders/Fluid/{FluidThermodynamicsCompute,FluidForcesCompute,FluidCurlVorticityCompute,FluidGradientShiftCompute}.slang`** | Enabled `EvaluateOutflowSponge` on dense `InfiniteFloor` (`w == 0`), added velocity perimeter sponge damping, saturated buoyancy & vorticity confinement (`smoothstep(0.15, 0.85, |w|)`), `SolidAtCell` curl zeroing, and `24 m/s` velocity ceiling. |
| **`Engine/Shaders/Fluid/{FluidInjectCompute,FluidVolumeMarchCompute}.slang`** | Added `SweptCapsule` (`shape == 4`) analytical capsule segment SDF injection, `0.76 + 0.48n` continuous ribbon modulation, `lowFade` (`0.008..0.045`), and strictly subtractive (`<= 1.0`) Worley edge feathering. |
| **`Engine/SimulationSpace/Fluid/{FluidRegionTypes,SparseTileBank,FluidGpuSolver,VehicleTyreFluidCoupling}.{h,cpp}` & `FluidGridCodec.cpp`** | Added `SweptCapsule` enum + codec tokens, populated `vol.CellOriginSparse` in `DispatchGpuAsync`, added GPU velocity self-advection (`BufVelAdvectUbo_`) + sweep-0 `0.94` pressure damping (`BufPressIter0Ubo_`) + zero-alias `ImgScratchA_`/`ImgScratchB_` force-projection chain, latched per-wheel/arch swept chords across committed fluid steps at `40 Hz`, and clamped split-portal contact jumps. |
| **`Exhibits/VehicleTyreSmokeValidation.cpp` & `Projects/AutoSpace/Source/AutoSpaceLaunch.cpp`** | Added Test 7 (`VerifyNativeMovingDriftTrajectory`: `80 km/h` moving `SweptCapsule` ribbon continuity, `Z = 680 m` portal contact jump clamp, and `0..5.6 s` parked-in-cloud dissipation & sleep) plus `--drive-test=drift-dissipate`. |

---

## ✔️ 3. Quantitative Validation & Visual Proofs

| Target / Suite | Result | Verified Quantitative Metrics |
| :--- | :---: | :--- |
| `./build/VehicleTyreSmokeValidation --gpu build/CompiledShaders` | 🟢 **`160 / 160` passed** | `80 km/h` drift: **`12 / 12` continuous wake planes** (`visibleFrac = 0.0103`, `peakD = 2.91`, `peakSpeed = 4.06 m/s`); parked-in-cloud decay: `+1.0s` (`peakD = 0.104`, `v = 1.99 m/s`) -> `+2.5s` (`visibleFrac = 0`, `peakD = 0.036`, `v = 1.34 m/s`) -> `+4.5s` (`peakD = 0.016`, `v = 0.63 m/s`) -> `+5.6s` (`FluidActive = false`, `0.00 ms` idle); `Z = 680 m` portal jump clamped `< 2.5 m`. |
| `./build/FluidSolverValidation` | 🟢 **`32 / 32` passed** | All `54 / 54` `.FluidGrid` presets, sparse infinite drift/plume expansion (`4 -> 10` tiles), projection divergence (`0.898 -> 0.0084`), `8,192` tracers & `8,192` debris. |
| `./build/TexturePaintWorkspaceUIValidation` | 🟢 **All checks passed** | Preserves 100% of Track 1 dual-UV `UV1` projection, depth occlusion, Voronoi seam dilation, 2D UV pan/zoom picking, and stationary right-click menus. |
| `AutoSpace --lobby=4 --drive-test={drift,drift-dissipate}` | 🟢 **`0` errors** | `drift` (`61.0 km/h`, `Solves = 64`, `SmokeWheels = 4`): cohesive parallel volumetric ribbons; `drift-dissipate` (`+2.5 s` post-release, `Solves = 139`, `Sources = 0`): crystal-clear open-sky dissipation with zero full-screen fog or blob grid. |

### 3.1 Live `AutoSpace` High-Speed Moving Drift Ribbon (`AutoSpaceDriftSmokeRibbon.png`)
![AutoSpace High-Speed Moving Drift Ribbon](../../Exhibits/Images/VehicleTyreFluid/AutoSpaceDriftSmokeRibbon.png)

### 3.2 Live `AutoSpace` Post-Drift Open-Sky Dissipation (`AutoSpaceDriftTailDissipation.png`)
![AutoSpace Post-Drift Tail Dissipation](../../Exhibits/Images/VehicleTyreFluid/AutoSpaceDriftTailDissipation.png)

### 3.3 `AutoSpace` Stationary Burnout Depth-Occluded Plume (`AutoSpaceDepthOcclusion.png`)
![AutoSpace Burnout Depth-Occluded Plume](../../Exhibits/Images/VehicleTyreFluid/AutoSpaceDepthOcclusion.png)
