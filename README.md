# FRONTIER — The Inverted Sea

An explorable Three.js level built from the reference art: **the ocean hangs overhead and the air lies below**.
Seawater forms a solid, rippling ceiling; beneath it a full marine ecosystem lives in the warm, hazy air —
kelp forests, coral gardens, boid fish, sharks, whales, mantas, turtles, jellyfish and electric eels.

![surface](#) <!-- open the live preview for the real thing -->

## Run it

No build step. Any static file server works:

```bash
python3 serve.py          # http://localhost:8080
```

`serve.py` is a small **threaded** static server: a browser opens ~20 ES modules at once, and a
single-threaded server keeps its first keep-alive connection open, starving the rest (upstream proxies then
answer 502). Any threaded static server works just as well — just never use single-threaded
`python3 -m http.server` behind a proxy.

Three.js r160 is vendored in `vendor/three/` and wired through an import map, so the level runs fully offline.

## What's in the level

| Zone | Key | What's there |
| --- | --- | --- |
| Overview | `1` | The whole basin: water ceiling above, seabed below |
| Kelp Forest | `2` | ~950 swaying giant-kelp fronds reaching for the surface |
| Coral Reef | `3` | Staghorn, table, brain and fan corals, tube sponges |
| The Trench | `4` | A deep diagonal canyon cut through the sand |
| Neon Grotto | `5` | Emissive anemone beds that glow through the bloom pass |
| Shark Lagoon | `6` | Open-water shark patrols |
| Whale Highway | `7` | Whale lanes just under the surface |
| Eel Field | `8` | Electric eels with flickering discharge arcs |

### Inverted ocean rendering

- **Water ceiling** (`js/shaders.js`): a 360 × 360 m animated plane at `y = 32`. From below it shows
  total internal reflection outside **Snell's window**, the refracted sky inside it, a caustic web, foam lace
  and silver ripple sheen. A second membrane adds surface-tension rings and sparkles.
- **Caustics** are injected into every static MeshStandardMaterial (`underwater()` in `js/world.js`) via
  `onBeforeCompile`, using the shared `underwaterUniforms.uTime`, so sand, rocks, corals and rubble all
  shimmer together. It is instancing-safe.
- **God rays**: eleven additive, view-softened light shafts that fade with depth, drift with noise and
  flicker slowly.
- **Depth haze**: `FogExp2` plus a custom gradient backdrop dome (bright water above, dark air below).
- **Bloom**: `UnrealBloomPass` driven post-processing makes bioluminescence, eel arcs and the sun window glow.

### Marine life (`js/creatures.js`)

- **Fish boids** — 340 instances in 4 schools with separation / alignment / cohesion, roaming Lissajous
  school centres, hard bounds inside the water column and per-instance tail-beat in the vertex shader.
- **Sharks** (3) — lathe-profiled bodies with animated tails, banking on circular patrols. Models are built
  nose-along `+X`, so a `rotateY(-π/2)` is applied after `lookAt`.
- **Whales** (2) — fluke-driven giants cruising beneath the ceiling.
- **Electric eels** (3) — 22-segment instanced spines that undulate, with random discharge pulses:
  additive spark line, head glow sprite and a point light.
- **Mantas** (4), **turtles** (3), **jellyfish** (14) — flapping wings, animated flippers, pulsing bells with
  procedural tentacles that rise toward the ceiling and recycle.

## Controls

| Input | Action |
| --- | --- |
| Drag / scroll | Orbit and zoom |
| `F` | Toggle fly mode |
| `W A S D` | Fly horizontally, `Q`/`E` down/up, `Shift` boost |
| `1`–`8` | Jump to a zone |
| `Space` | Pause the simulation |

The side panel toggles god rays, caustics, vegetation, particles, each species group, bloom, auto-orbit and
cinematic drift, and exposes sun angle and water-haze sliders.

## Project layout

```
index.html        HUD, import map, error overlay
style.css         Glass HUD, zone grid, loader
js/main.js        Renderer, camera, lights, composer, zones, input, loop
js/world.js       Seabed, water ceiling, rays, rocks, spires, kelp, seagrass, corals, life, particles, dome
js/creatures.js   FishSchool, Sharks, Whales, ElectricEels, Mantas, Turtles, Jellyfish
js/shaders.js     GLSL library + terrainHeight() (single source of truth for the ground)
vendor/three/     Three.js r160 build + the addons used (OrbitControls, post-processing)
```

`terrainHeight(x, z)` in `js/shaders.js` shapes the seabed mesh **and** every object placement, so nothing
floats or sinks.

## Notes

- Designed for a desktop GPU; pixel ratio is capped at 1.75. Use the panel to hide heavy groups on low-end
  hardware.
- Requires WebGL2 (or WebGL1 with instancing). If startup fails, the loader shows the exact error instead of
  a blank screen.
