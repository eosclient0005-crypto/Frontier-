# Kinetic Concrete Labyrinth (Procedural HTML Demo)

A multi-level, procedurally generated moving brutalist concrete maze designed for vehicle navigation, kinetic wall avoidance, and multi-tier route finding.

## Run

```bash
cd Experimental/KineticConcreteLabyrinth
python3 serve.py          # http://0.0.0.0:8130/
node tests/logic.test.mjs # verifies topology, ramps, tunnels, kinetics & crush physics
```

## Architecture & Mechanics

- **Procedural Multi-Level Generation (`src/MazeGenerator.js`)**: Every seed generates a fresh `9×9` (or `7×7`) 3-tier concrete maze (`0.0 m`, `4.2 m`, `8.4 m`) with coherent plateaus, constrained `19.3°` inclined/declined concrete ramps (`|Δdeck| <= 1`), braided loops, two-level overpass-over-underpass crossings, and roofed flat & sloped concrete tunnels.
- **Multiple Entrances & Exits**: 3 perimeter entrance gates (`E1–E3`, switchable with keys `1–3`) and 3 emerald exit extraction portals (`X1–X3`), mathematically verified via BFS on every seed.
- **Kinetic Concrete Mechanisms (`src/KineticHazards.js`)**:
  - **Sliding Concrete Doors**: Single and double concrete bulkhead slabs gliding on steel guide rails.
  - **Shifting Monolith Walls**: Heavy concrete blocks translating laterally across junctions, constantly altering open corridors.
  - **Opposing `-><-` Crushing Jaws**: Symmetrical pneumatic concrete rams with strobe telegraphs that slam together and visibly crush vehicles caught inside.
- **Procedural Concrete PBR Textures (`src/ConcreteTextures.js`)**: Seamless cast-in-place architectural concrete formwork with tie-rod holes, bump maps, brushed roadway slabs, uphill ramp directional chevrons, and weathered hazard striping.
