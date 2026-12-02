# Studio Kit

Camera, lighting and grip assets for the lobby and advertisement-shoot scenes, modelled parametrically in
SolidArc's own feature-tree format and tessellated to game-ready meshes.

```
python3 Automation/StudioKit/BuildStudioKit.py          # author documents + meshes, then validate
python3 Automation/StudioKit/RenderPreview.py --sheet    # software-rendered preview PNGs
python3 Tools/StudioKitViewer/Serve.py                   # browser viewer on http://localhost:8080
```

Everything is pure standard-library Python 3.11 — no numpy, no PIL, no GPU — because the sandbox and CI have
neither, and the kernel ships no glTF/OBJ exporter of its own.

## What comes out

| Output | Path | Notes |
| --- | --- | --- |
| Parametric source | `Content/SolidArc/StudioKit/*.solidarc` | Opens in the Parametric Sketcher. Sliders stay live. |
| Game mesh | `Content/Geometry/StudioKit/*.glb` | glTF 2.0 binary, Y up, PBR materials, smoothed normals. |
| DCC mesh | `Content/Geometry/StudioKit/*.obj` + `.mtl` | Metres, Z up, grouped by material. |
| Manifest | `Content/Geometry/StudioKit/StudioKitManifest.json` | Per-part bounds, triangle counts, parameter ranges. |
| Previews | `Content/Geometry/StudioKit/Previews/*.png` | Plus `StudioKitContactSheet.png`. |

## The 14 parts

**Camera** — `CinemaCameraBody` (shoulder-mount body, PL lens with ribbed focus ring, matte box, 15 mm rods,
side monitor), `CameraTripod` (two-stage carbon legs, fluid head with sliding plate and pan bar, mid-level
spreader), `CameraSliderTrack` (2 m twin-rail dolly track, carriage with a 100 mm bowl, levelling legs).

**Lighting** — `FresnelSpotLight` (2 kW tungsten: stepped fresnel lens, barn doors, yoke, chimney, mains tail),
`ParabolicSoftbox` (monoblock on a speedring, parabolic skin, baffle, diffusion, rod array),
`LedPanelLight` (bi-colour panel, egg-crate, control box with V-mount battery).

**Grip** — `CenturyStand`, `RoundReflector`, `SolidFlag`, `LightingTruss`, `AppleBox`, `SandBag`, `CableCoil`,
`VideoVillageCart`.

Units are metres, Z is up, and every part stands on `z = 0` so it drops into a scene without a fix-up transform.
The camera looks along `+x`.

## How it is put together

```
Geometry.py          vectors, frames, profile loops, tangent-arc fillets, ear-clipping triangulation
MeshKit.py           extrusion / hollow extrusion / revolution / pipe / surface builders, normal solving,
                     OBJ + GLB writers
SolidArcDocument.py  the .solidarc TOML encoder — parameters, sketches, steps, modifiers, appearance
Materials.py         20 named finishes mapped onto the kernel's built-in matcaps
Assembly.py          the bridge: one solid record both tessellates and authors a feature-tree step
Parts/               the actual models
ValidateSolidArc.py  re-reads every document and applies the decoder's refusal rules
```

`Assembly.py` is the load-bearing idea. A part is described once, as a list of solid records, and each record
knows how to do two things: add triangles to a `Mesh`, and emit a sketch + sweep step into a `Document`. The
mesh and the CAD document can therefore never drift apart — there is no separate export path to keep in sync.

## Staying inside what the kernel will accept

`ValidateSolidArc.py` mirrors `SketcherDocumentCodec.cpp::DecodeSketcherDocument` and the replay rules in
`FeatureTree.cpp`, and the build fails if any document trips one:

- `Format` must be `Sketcher`; `FormatVersion` must not exceed 1; every step needs a unique non-empty `Label`.
- `Kind`, `Combination` and modifier `Kind` must stay inside their enumerations.
- Constraints and `Revolve.AxisIdentifier` must resolve — constraints reference a curve by **index**, a revolve
  axis references the curve **identifier**.
- Sketch planes must be orthonormal and **right-handed**; `Geometry.Frame` now raises on a mirrored basis,
  because SolidArc refuses those planes and the tessellator would invert the winding behind your back.
- Arcs must satisfy `|CS| = |CE|`; parameter values must sit inside `[Low, High]`.
- Appearance may only name a baked or procedural matcap the kernel knows.

Mesh-side invariants are checked too: all 713 solids are closed — every directed edge has exactly one opposite —
so the meshes are safe for shadow volumes, physics hulls and boolean work.

## Browser viewer

`Tools/StudioKitViewer/` is a three.js page that reads the manifest and loads the generated `.glb` files, so you
can orbit the kit instead of squinting at stills.

```
python3 Tools/StudioKitViewer/Serve.py --port 8080
```

Part list down the side, turntable/wireframe/grid/shadow toggles, orthographic-ish Front/Side/Top presets, a
metric scale bar, and the part's live slider ranges in the corner. **Full kit** lays all 14 out on a grid. Arrow
keys step through parts, `W` toggles wireframe, space toggles the turntable.

three.js r169 is vendored into `Tools/StudioKitViewer/vendor/three/` (module build plus GLTFLoader,
OrbitControls and RoomEnvironment) so the page needs no CDN and works offline. `SmokeTest.mjs` runs the same
vendored `GLTFLoader` under Node and checks every mesh against the manifest — triangle counts, bounding boxes,
index ranges, material count and the floor contract:

```
node --import ./RegisterResolver.mjs SmokeTest.mjs      # from Tools/StudioKitViewer/
```

## Editing

Each part declares 2–4 named sliders (`Fresnel.StandHeight`, `Softbox.MouthRadius`, `Apple.Length`, …) that are
bound into the sketch constraints rather than baked into coordinates, so dragging them in SolidArc regenerates
the body properly. Change a default in `Parts/`, re-run the build, and the document, the meshes and the preview
all move together.
