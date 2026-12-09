# Kinetic Concrete Labyrinth (Colossal Maze Runner Edition)

A colossal, *Maze Runner*–scale procedural moving concrete labyrinth (`480 m × 480 m` default `15×15`, toggleable up to `19×19 = 608 m × 608 m`) featuring 24m–30m towering brutalist concrete canyons, a Central Glade Plaza, 4 vertical elevation tiers, `[UP | NORMAL | DOWN]` and `[UP | DOWN | UP | DOWN]` multi-lane undulating roadways, and **11 kinetic concrete wall & door mechanisms** (`~120` live assemblies per `15×15` map).

## Run

```bash
cd Experimental/KineticConcreteLabyrinth
python3 serve.py          # http://0.0.0.0:8130/
node tests/logic.test.mjs # verifies topology, multi-lane profiles, dead-end traps & all 11 kinetic mechanisms
```

## Architecture & Mechanics

- **Colossal Multi-Level Generation (`src/MazeGenerator.js`)**: Every seed generates a fresh `15×15` (`480 m`) / `19×19` (`608 m`) / `11×11` (`352 m`) 4-tier maze (`-4.8 m` Trench, `0.0 m` Base Glade, `+5.4 m` Mid Overpass, `+10.8 m` High Skyway) with batched WebGL static meshes for locked 60 FPS performance.
- **Multi-Lane Undulating Roads (`[UP | NORMAL | DOWN]` & `[UP | DOWN | UP | DOWN]`)**: Corridor spans split across 3 or 4 parallel concrete ribbons rising smoothly up into arches and dipping down into sunken concrete trenches, alongside multi-tier `16 m` ramps, 2-level Overpass-over-Underpass crossings, and enclosed flat/sloped concrete tunnels.
- **4 Entrances & 4 Exits**: Central Glade Plaza spawn (`E1`) plus 3 outer canyon gates (`E2–E4`, keys `1–4`) and 4 extraction portals (`X1–X4`), verified 100% reachable on every seed.
- **11 Kinetic Wall & Door Mechanisms (`src/KineticHazards.js`)**:
  - **Closing-In Dead-End Traps (`deadend_trap`)**: Every interior dead-end chamber arms on proximity (and periodic cycle) — both flanking walls slide inward while a giant rear concrete piston block charges forward to crush lingering vehicles.
  - **Very Thin `[]` Dual-End Pincer Blades (`thin_pincer`)**: Trio of `0.60 m`-thin concrete-and-steel guillotine walls where both ends slice rapidly inward (`-> [] <-`).
  - **Very Wide `[        ]` Monolith Walls (`wide_monolith`)**: `11.6 m`-wide concrete mega-blocks sweeping laterally across intersections and avenues.
  - **Overhead Drop Doors (`drop_gate`) & Vertical Clam Gates (`clam_gate`)**: Top-down guillotine slabs and dual vertical opposing jaws triggering vertical crush.
  - **Fast-Cycling Up/Down Risers (`riser_wall`) & Sliding Bulkhead Doors (`door`)**: Stay wide open for `62%–67%` of their cycles so routes remain fluid and never feel permanently locked.
  - **Horizontal `-><-` Crushers (`crusher`), 90° Swing Blast Gates (`swing_gate`), 3-Fin Wave Walls (`wave_wall`), and Shifter Blocks (`shifter`)**.
