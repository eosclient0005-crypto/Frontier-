# ABYSSAL HOLLOW

**An explorable level built on one impossible idea: the water is above you.**

A dry, luminous basin at the bottom of the sea. The ocean has drained out of the
chamber but not off the world — it hangs overhead as a ceiling of moving light,
caustics crawling across it, god rays dropping through into the hollow. Marine
life carries on as if nothing were wrong.

![The Drowned Gate](docs/shots/01-the-gate.png)

---

## Run it

```bash
npm install
npm run dev        # → http://localhost:5173
```

Production build:

```bash
npm run build && npm run preview
```

Requires WebGL2 (any recent Chrome, Edge, Firefox or Safari). No assets to
download — the terrain, vegetation, coral, creatures and sky are all generated
at load, which takes well under a second.

## Controls

| Key | Action |
| --- | --- |
| `F` | toggle **cinematic tour** ⇄ **first-person walk** |
| `W` `A` `S` `D` / arrows | move (while walking) |
| `Shift` | sprint |
| mouse | look (click to capture the pointer) |
| `G` | god rays on/off |
| `H` | hide the HUD |
| `Esc` | back to the tour |

The level opens in **cinematic** mode — a slow dolly around the basin framed
like the concept art. Press `F` to drop onto the sand and walk it yourself.

---

## What's in the level

### The inverted ocean
The sea is a real surface, not a skybox. A disc of water sits at `y = 74` with
travelling swells, a three-octave caustic net at the scale you'd actually see it,
a blown-out sun patch, and a bright meniscus where the sheet meets the haze. The
world dome behind it handles everything past the water's edge, so the horizon
line you see *is* the water plane. God rays are volumes dropping out of it,
widening and dimming with depth, with dust motes suspended in the beams.

### The hollow
- **Seabed** — one analytic height field drives both the mesh and collision, so
  the ground you see is the ground you stand on. Wind ripples, shell speckle,
  stepped rock terraces, silt pooling in the low basins, a chasm in the east and
  a shallow ravine in the west.
- **Cavern** — a continuous noise-sculpted rock ring, open at the top, with
  vertical flutes and strata shelves. Sea stacks break the surface out in the
  haze.
- **The Drowned Gate** — a half-sunk carved archway at the head of the nave,
  runes pulsing across its lintel, a sigil turning on the floor, and a column of
  light standing in it that you can see from the far side of the basin.

### Sea vegetation
| | |
| --- | --- |
| **Giant kelp** | tall golden stands with ribbon fronds that sway on a travelling wave |
| **Seagrass** | dense meadow of fine blades combing with the current |
| **Sea fans** | violet lattice fans that read as trees in the haze |
| **Staghorn coral** | branching thickets in pink, violet, coral and teal |
| **Table coral** | the stacked plate discs of the reference art |
| **Brain coral** | ribbed domes, urchins, tube sponges, anemones |
| **Detritus** | pebbles, shell hash, bivalves, starfish, urchins |

All of it is instanced — roughly 17,000 instances across a few dozen draw calls,
each family deforming in the vertex shader with a phase offset so nothing moves
in lockstep.

### Marine life
- **Boids** — ten schools, ~3,000 fish, running separation/alignment/cohesion
  with an evasion response to the nearest shark.
- **Reef fish** — angelfish and tangs drifting in slow lissajous loops around the
  coral gardens.
- **Sharks** — three on wide banking orbits.
- **Whales** — two leviathans crossing the far water; they exist to give the
  basin a scale.
- **Mantas** — flapping diamonds overhead.
- **Electric eels** — six, rearing out of burrows, with a travelling charge that
  arcs off the head and lights only its own body.
- **Jellyfish** — bioluminescent bells drifting in clusters.

Everything is GPU-deformed from a single body geometry — tail-beat waves, fin
flutter, bell pulses — so a school costs one draw call.

### Look
Caustics are applied to *every* surface through a shared lighting chunk, so the
light net plays across sand, rock, kelp and shark alike. On top of that: depth
fog tinted by a vertical gradient, coralline crust on rock, bounce light from the
sand onto undersides, and a post chain with dual-filter bloom, underwater light
scatter, depth grading, a hair of chromatic aberration, ACES tonemap, vignette
and film grain.

![The sea above](docs/shots/02-the-sea-above.png)

Looking up from the hollow: the ceiling of light, and schools drifting under it.

![The kelp forest](docs/shots/05-kelp-forest.png)

A forest of giant kelp under the water ceiling, sardine schools threading
through it, coral gardens on the sand and sea stacks in the haze.

---

## Layout

```
src/
  main.js              boot, camera rigs, HUD, main loop
  core/
    glsl.js            shared GLSL: noise, caustics, atmosphere, lighting
    palette.js         art direction constants
    rng.js             deterministic noise + PRNG (drives terrain and collision)
    input.js           input, cinematic dolly, first-person rig
  world/
    levelData.js       hand-authored layout: gardens, forests, vents, shafts
    terrain.js         analytic height field + seabed material
    oceanShell.js      the water ceiling, backdrop dome, god rays, bubbles
    rocks.js           boulders, cavern wall, arches, the Drowned Gate
    flora.js           kelp, seagrass, sea fans, corals, sponges
    detail.js          pebbles, shells, starfish, urchins, anemones
    marine.js          boids, sharks, whales, mantas, eels, jellies, krill
  fx/post.js           bloom, scatter, grade, tonemap
tools/preview.mjs      headless scene preview (see below)
```

## Headless preview tool

Because the level is verified without a browser in this repo, `tools/preview.mjs`
is a small software rasterizer that walks the **real scene graph**, projects it
through the real camera, shades it with the level's palette and fog, and writes a
PNG. It is a development aid, not part of the build.

```bash
node tools/preview.mjs --pos 0,2,34 --look 0,13,-62 --out shot.png
node tools/preview.mjs --pos 0,2.4,4 --look 0,58,-70 --only ''   # look up at the sea
node tools/preview.mjs --debug                                   # colour by object family
```

Useful flags: `--mode cinematic`, `--pos x,y,z`, `--look x,y,z`, `--yaw`,
`--pitch`, `--only <name>`, `--time <seconds>`, `--w/--h`, `--debug`.

## Notes

- Everything is procedural; there are no texture or model assets.
- The height field is deterministic, so collision and rendering agree exactly.
- The post chain adds 4× MSAA on the offscreen target; if the frame budget slips
  the offscreen resolution scales down automatically.
