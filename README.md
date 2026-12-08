# The Inverted Sea — an air pocket beneath the ocean

An explorable, ultra-realistic 3D level (Three.js / WebGL) built around one
inverted idea: **the water is the ceiling, and the air is below.**

You stand on a dry seabed valley inside a vast air pocket trapped under the
ocean surface. Overhead, a living water-surface shader forms the sky — and
everything that belongs in the ocean lives up there: a humpback whale, a
whale shark, three great white sharks, two manta rays, sea turtles and two
boid schools of reef fish, all seen from below, backlit through the surface.
Below you, in open air, grow coral gardens, a giant kelp forest, a pink
grotto and a seagrass meadow — lit by animated caustics and volumetric god
rays, with electric eels throwing lightning arcs in the tide pools.

The five reference images supplied for art direction live in
`public/reference/` and are mapped to zones (coral reef → Coral Gardens,
shark painting → Shark Lagoon, deep blue canyon → The Deep Canyon, pink
coral → Pink Grotto, kelp + shark → Giant Kelp Forest).

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

## Controls

| Input | Action |
|---|---|
| Click **Enter the air pocket** | start (pointer lock on desktop) |
| Mouse | look (look **up** to see the ocean overhead) |
| `W A S D` / arrows | fly |
| `Space` / `E` rise · `C` / `Q` sink | vertical |
| `Shift` | boost |
| `T` | cinematic tour · `R` research panel · `L` labels |
| Touch | left joystick + drag to look + ▲▼ buttons |

## The level

- **Water ceiling shader** — animated wave surface seen from below with sun
  glint, sparkle, fresnel, a mirror zone (total internal reflection) and
  **Snell's window**: the bright 97° disc (critical angle 48.6°) through
  which the sky — and the animals — are visible.
- **Caustics** — an animated caustic web injected into the terrain/rock/coral
  materials: sunlight focused by the wave crests overhead.
- **God rays** — volumetric light shafts slanting down from the surface,
  brighter when you face them, filled with falling marine snow.
- **Terrain** — procedural heightfield with a winding canyon, reef terraces,
  a southern overlook bank and enclosing rim mountains; biomes painted per
  vertex (sand, wet rock, algae, coral rubble, kelp floor).
- **Vegetation** — recursive branching staghorn/finger corals, plate
  (table) corals, brain corals, tube sponges, anemones, sea fans, starfish;
  a giant-kelp forest with stipes, holdfasts and pneumatocyst floats whose
  blades sway in a shader-driven current; ~2,400 instanced seagrass blades.
- **Marine life** — procedural humpback whale (fluke flap, throat pleats,
  rostrum tubercles), whale shark (unique spot-checker texture, huge mouth),
  great whites (gill slits, tail-beat swim cycle, banking turns), mantas
  (wing flap, underside gill slits), green turtles, and **440 boid fish**
  (separation / alignment / cohesion) streaming overhead in two schools.
- **Electric eels** — four eels (*Electrophorus*, after the 860-volt
  *E. voltai*) hunt the tide pools with trail-following bodies and fire
  jagged lightning arcs with light flashes.
- **Inverted physics details** — drips rain down from the ceiling, bubbles
  rise from floor vents up to the surface, plankton shimmers in the water
  above, jellyfish drift in open air.
- **Story layer** — zone cards that change as you explore, floating labels,
  a depth/compass HUD ("metres below the surface"), teleport travel points
  and an in-game **Research** panel documenting the real science (Snell's
  window optics, kelp ecology, coral biology, eel bioelectricity) with
  sources.

## Structure

- `index.html` — UI (splash with inversion diagram, HUD, research drawer)
- `src/main.js` — renderer, terrain, water ceiling, god rays, vegetation
  placement, particles, player/tour controls, main loop
- `src/creatures.js` — procedural animals: shark, whale, whale shark, manta,
  turtle, boid schools, electric eels, jelly drifters
- `src/utils.js` — noise, canvas textures, coral/kelp geometry builders,
  caustic & sway shader injections
- `public/reference/` — the five supplied reference images (moodboard)

Everything is generated in code — no downloaded models or textures.
