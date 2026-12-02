# 🧩 GTX Shadow Stability, CWBVH8 Tiny-Mesh Exit, MatCap Key Shadow & ProjectBrowser Switch Crash — Remediation Report

> **TL;DR**: Read-only root-cause audit of the four regressions reported on `arena/f4720d88-frontier` (`82be297` good → `d5a2f15` regression, `ec824ef` rejected), followed by four independent fixes on the session branch (based on `d5a2f15`, `ec824ef` never consulted for code). Every edited C++ translation unit passes `g++ 12 -std=c++23 -fsyntax-only` against the pinned `ExternalPackages/` headers (Editor profile); the three `.slang` edits are reviewed by hand because the sandbox has no `slangc`/Vulkan device. **A Windows build + GTX 1650 SUPER run is still required** for the visual verdict.

---

## 1. Regression Matrix

| Report | Path affected | Root cause (evidence) | Fix commit |
| :--- | :--- | :--- | :---: |
| **Shadows flicker / "many shadows" / shadow swings** | SurfelGI direct lighting (software CWBVH8, engine 2 — the GTX default `DefaultRenderEngineOrdinal = 2u`) | Non-RTX shader code is byte-identical `82be297 → d5a2f15` (`git diff` shows only `#ifdef FRONTIER_USE_HW_RAY_QUERY` blocks). The sun cone sample used phase `(FrameIdx & 15) * 5 + ordinal` with **no per-pixel seed**, and any `SunMoved / GeomMoved / ShadowSettle` mask bit swapped the ray for the bare sun-centre ray. `SurfelShadowTemporal` locks sun visibility to the raw sample on those bits, so the penumbra translated coherently frame-to-frame and flipped hard ↔ soft ("flashes", "changes direction"). `TilePlanarSmooth` leader-lane voting then propagated each flip across whole 2×2 quads ("many shadows"). | `1d74c10` |
| **MatCap: several shadows, cavities wrong** | `WorldViewportRadiometricCompute.slang` MatCap block + CPU fallback | Previous MatCap key shadow sampled the emitter with frame-varying jitter and camera-relative key direction, so every pixel cast a differently directed shadow (reads as multiple light sources); cavity probes reached `0.55 m` and projected dark blotches onto floors. | `591b472` |
| **Crash on High-End switch / ≤3-triangle meshes** | `CompressedBvh8Accelerator.cpp` (tinybvh `58439efd`) | `BVH8_CWBVH::Build` → `SplitLeafs(3)` leaves a 1–3 primitive mesh as a single leaf and `ConvertFrom` calls `tinybvh_fatal_error` → `exit(1)`. `threadedBuild = false` does **not** disable the process-wide `JobSystem` (`UseThreads(prims) = enableThreading && prims >= MT_BUILD_THRESHOLD && spawn && barrier`), so two bake lanes could enter the pool concurrently on the 2C/4T GTX host. A BLAS with zero packed boxes but `TriangleCount > 0` entered the TLAS with a box base aliasing the next asset (or past the buffer end). | `978dc49` |
| **Crash when switching levels via Project browser** | `DesktopWorkspaceLaunch.cpp`, `EditorLifecycle.cpp/.h` | Browser launch and "Projects" return callbacks fired **inside** `ImGui::NewFrame() … Render()`, tearing down the active scene, BVH/BLAS caches and GPU targets while the raising UI frame was live. `d5a2f15` additionally re-rendered the level (`CaptureAndSaveActiveLevelScreenshot`) on every switch/finalize with a foreign frame index, re-entering the renderer and resetting temporal history. | `3f0e765` |

---

## 2. Change Detail

### 2.1 SurfelGI direct-shadow determinism (`1d74c10`)

| File | Change |
| :--- | :--- |
| `Engine/Shaders/SurfelGi/SurfelGiCommon.slang` | New `SurfelSampleShadowRayXi(BlueNoise, Px, Ordinal)`: per-2×2-quad lookup into the existing 4096-word `kSurfelBlueNoiseRanks` tile (two 16-bit fields per word hold 12-bit ranks, so `+0.5) / 4096` is the correct normalisation) offsets `SurfelSampleR2`. Per-quad seeding keeps leader/follower lanes of the tile consensus on one ray. `SurfelSampleBlueNoise2D` untouched. |
| `Engine/Shaders/SurfelGi/SurfelDirectLighting.slang` | `ComputeDeterministicShadowXi(Px, FrameIdx, RayOrdinal, FastMotionCycle)`: static scene → phase `13 * (ordinal + 1)` (constant); motion → `(FrameIdx & 3) * 5 + (ordinal & 7)`. Sun ray **always** takes the frozen per-quad cone sample (the `LockSunCenter` centre-ray branch is removed), so mask-bit frames and steady-state frames trace the identical direction. `MotionActive` now also includes `SunMoved`. |

Binding 11 (`sBlueNoise`, `SurfelBlueNoiseBuffer`, 4096 × `uint32`) is already allocated, uploaded (`SurfelGiRenderPass.cpp` L651/L2547) and bound at the direct-lighting dispatch (L3034) — no C++ change needed.

### 2.2 MatCap key shadow + cavity (`591b472`)

| Item | GPU (`WorldViewportRadiometricCompute.slang`) | CPU fallback (`TieredWorldRenderSequence.cpp`) |
| :--- | :--- | :--- |
| Key direction | Sun direction when `SolarIrradiancePad > 1e-4`, else camera-relative studio key | `EvaluateMatCapShading(..., WorldKeyDir, ViewDirWorld)` — world key drives key diffuse/spec so the lit side agrees with the cast shadow |
| Shadow | `SampleMatCapKeyShadow`: mode 0 off, 1 single centre ray, 2 fixed 4-tap cone `ConeR = 0.022` — **no frame-varying jitter** | Existing single shadow ray toward `ShadowDir` |
| Cavity | 4 crevice probes at 45°, range `0.09 m`, plus one `0.05 m` contact probe (×0.35), ridge accent `0.16 · (1 − dot(GeomN, N))` | Crevice range `0.55 → 0.09 m` (same 45° probes) |

### 2.3 CWBVH8 BLAS hardening (`978dc49`)

| Item | Change |
| :--- | :--- |
| 1–3 primitive meshes | Padded to 4 primitives with zero-area triangles at `Vertices[0]` (identical corners → `Det == 0`, no hit, no bounds growth). `SplitLeafs(3)` then always yields an interior root (`4 → 3 + 1`). Packing tags every primitive index `>= TriCount` non-opaque. |
| Threading | `Tree.context.spawn / barrier / parallel_for = nullptr`, `Tree.settings.enableThreading = false`: the BLAS bake stays on the calling bake lane; the tinybvh pool is never entered from several host threads. |
| TLAS | `BuildCompressedBvh8Tlas` skips any BLAS with `NodeCount == 0` (previously only when `TriangleCount == 0` too). |

### 2.4 ProjectBrowser transitions + level screenshots (`3f0e765`)

| Item | Change |
| :--- | :--- |
| Browser launch directive | Callback stores `PendingBrowserLaunchDirective`; the directive executes at the top of the host loop after `vkDeviceWaitIdle`, outside any ImGui frame. |
| "Projects" return | Callback sets `PendingReturnToProjectBrowser`; executed the same way (GPU idle → browser ready → thumbnails refreshed → title applied). |
| Level screenshots | `CachedWorldFrameSerial` records the `WorldViewportFrameCounter` of the cached frame. `CaptureAndSaveActiveLevelScreenshot` reuses `CachedWorldRgba8` when it belongs to the current frame; it re-renders only when no frame of the current level exists. |

---

## 3. Validation Performed

| Check | Result |
| :--- | :--- |
| `g++ -std=c++23 -fsyntax-only` (Editor profile, pinned `ExternalPackages/`) — `CompressedBvh8Accelerator.cpp`, `TieredWorldRenderSequence.cpp`, `DesktopWorkspaceLaunch.cpp`, `EditorLifecycle.cpp` | 🟢 no errors |
| `tinybvh` API check against `ExternalPackages/tinybvh/tiny_bvh_base.h` | 🟢 `BVHContext` hooks nullable, `UseThreads` honours them; `SplitLeafs(3)` index-based split |
| `.slang` edits (3 files) | 🟡 reviewed by hand — `slangc` absent in sandbox |
| Banned-vocabulary sweep of added identifiers | 🟢 (`Has*` prefixes renamed to `WorldKeyPresent` / `SunKeyPresent`) |
| Windows build + GTX run | 🔴 pending (sandbox: Linux, no cmake/ninja/Vulkan device) |

---

## 4. High-End `VK_ERROR_DEVICE_LOST` — Audit Outcome

The `SurfelGi → HighEnd` switch path (`ExecuteWorldRenderDispatch` L8953–8962) drains both live slots and reaps SurfelGI targets on a completed timeline tick; strip submits are retired by `RetireLiveFrameSlot`; the editor samples only the persistent `DisplayOutputImage2D`. No use-after-free was found on that path. The remaining d5a2f15 candidates on the software path are the first HighEnd frame's workload (TLAS build + BLAS bake + `1152×648` trace on a 2C/4T, HDD host → Windows TDR manifests as `-4` at the next `vkQueueSubmit`, which is `PresentImGuiBatches`) and the node-less BLAS TLAS aliasing fixed in `978dc49`. If the loss persists on the GTX, capture `[VulkanWorldRenderSequence]` timings for the first three HighEnd frames and the GPU hang reason in the Windows event log.

---

## 5. Follow-ups

1. Build on Windows (`PrepareDependencies.py` + CMake Editor profile), run the GTX 1650 SUPER preset: static scene on engine 2 for ≥ 10 s — shadow must not move; MatCap channel 0 must show one sun-aligned shadow and contact-scale cavities.
2. Switch to HighEnd from engine 2 and back three times; switch levels through the Project browser three times.
3. Optional: install `tinybvh_set_fatal_error_handler` that logs before termination as a diagnostic aid for any remaining BLAS bake failure.
