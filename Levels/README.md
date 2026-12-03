# Levels

Playable levels, built the same way as the Studio Kit: **nothing is modelled by hand**. Every vertex comes
out of a generator driven by a seed and a parameter set, so a level is a few numbers rather than a mesh file.

Units here are **metres, Y up** — the opposite of the Studio Kit, which is Z up because it feeds CAD-style
part exports. Levels face a camera, so they use the renderer's convention.

---

## Level 1 — the crossing

A suspension bridge, generated end to end: towers, main cables, hangers, stiffening truss, roadway,
expansion joints, anchorages, approach viaducts, abutments, piers, and the headlands and water it crosses.

Open it at **`/Levels/Level1/index.html`** on the viewer server:

```bash
python3 Tools/StudioKitViewer/Serve.py        # serves the repo root on 0.0.0.0:8080
# then browse to http://localhost:8080/Levels/Level1/index.html
```

Drag to orbit, scroll to zoom. Keys `1`–`8` jump to the camera presets, `h` hides the chrome, `f` toggles
wireframe. The panel on the left re-generates the whole bridge as you move the sliders.

### What is parametric

Everything. `Defaults` in `Level1/Bridge.js` is the whole description of the bridge — span, sag, tower
height, deck width, lane count, truss style, panel length — and `Layout(Options)` turns it into the derived
geometry every builder reads. The sweep in `Check.mjs` runs the generator from a 420 m footbridge to a
2200 m crossing, and each one has to pass the same assertions.

Three parameters are **not** independent, and the generator says so rather than quietly producing a broken
bridge. Cable sag is clamped so the crown keeps 5 m over the deck; tower batter is forced wide enough that
the legs clear the deck edge; the approach grade has a floor so it actually reaches the ground. When a
slider gets overridden the readout marks the value with a `*`.

### Layout

| File | What it is |
| --- | --- |
| `Shared/Random.js` | Seeded RNG and value noise. `Math.random()` is banned in generators. |
| `Shared/Forge.js` | The drawing vocabulary — `Box`, `Beam`, `Shaft`, `Hull`, `Field`, … Collects geometry into one pile per material and merges each pile into a single mesh. |
| `Shared/Surfaces.js` | Procedural canvas textures and `MakeMaterials(Livery, Seed, Wear)`. Browser only. |
| `Shared/Sky.js` | Weather presets, the equirectangular sky canvas, and the matching sun direction. |
| `Level1/Bridge.js` | The bridge generator: `Defaults`, `Layout`, `BuildBridge`. |
| `Level1/Terrain.js` | The channel, shelves and headlands the bridge crosses, plus the water. |
| `Level1/Views.js` | The camera presets, shared by the page and the offline previewer. |
| `Level1/Main.js` | The viewer app — sliders, readout, weather, shadows. |

The deck is cut into sections along the span, each one its own merged group recentred on its own pivot,
with `userData.Section` recording where it belongs. That is there for later: a section is the unit that
will sway, crack and fall.

### Checking it

Three tools, none of which need a browser:

```bash
cd Levels/Level1

# 1. Does the geometry obey the engineering?  ~5 s, 10 parameter sets.
node --import ../Shared/RegisterResolver.mjs Check.mjs

# 2. Does the page's own code actually run?  Textures, skies, imports, import map.
node --import ../Shared/RegisterResolver.mjs Smoke.mjs

# 3. What does it look like?  Software rasteriser straight to PNG.
node --import ../Shared/RegisterResolver.mjs Preview.mjs postcard --width 1500
node --import ../Shared/RegisterResolver.mjs Preview.mjs tower --out /tmp/tower.png
node --import ../Shared/RegisterResolver.mjs Preview.mjs elevation MainSpan=2200 SagRatio=0.14
```

`Check.mjs` asserts the things a drawing would be checked for: the cable lands on the anchorage and clears
the deck, the saddle fillet is tangent to both curves and has one radius, hangers reach from cable to deck,
the tower's inner face clears the deck at road level *and* at the bottom chord, deck sections tile the span
with no gap or overlap, and nothing fixed intrudes into the 5.5 m clearance envelope over the carriageway.

`Preview.mjs` exists because assertions are not inspection. It projects, clips, z-buffers and flat-shades
the real generated triangles and writes a PNG by hand — no browser, no WebGL. Views: `postcard, elevation,
deck, soffit, tower, saddle, anchorage, midspan`. Any `Key=Value` argument overrides a bridge parameter.

### Not built yet

The bridge is the whole deliverable so far. The seismic sway and buckle, the traffic, the two branches
(collapse into the underground route, or the kamikaze planes), and the overgrown abandoned version with its
cracked and dropped spans are all still to come. The section split and the seeded generators are the
groundwork for them.
