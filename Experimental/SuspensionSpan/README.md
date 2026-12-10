# Procedural Suspension Span (WebGPU)

First milestone for the **Level 1 Giant Suspension Bridge** scenario in **HTML + Three.js WebGPU (`WebGPURenderer` with automatic `WebGL2` fallback)**: a 100% procedurally generated `~2.3 km` double-deck suspension span featuring real parabolic main cables, cast-steel cable bands, twin vertical wire-rope suspenders, Art-Deco tapered steel towers on concrete caisson piers, a full Warren stiffening truss enclosing the covered Lower Deck, live multi-lane AI highway traffic across both decks, randomly generated highway construction sites, and both **toggleable** and **physical ramp** transitions between Upper and Lower decks.

## Controls

- **`W A S D` / Arrow Keys**: Drive and weave through highway traffic
- **`Shift`**: Overdrive boost
- **`Space`**: Handbrake drift
- **`T` (or `Switch Deck` button)**: Toggle immediately between **Upper Deck (`46 m`)** and **Lower Deck (`36.2 m`)**, or steer onto the outer side-span viaduct collector ramps (`x = ±17.2 m`) to physically drive between decks!
- **`N` (or `New Seed` button)**: Regenerate a fresh 100% procedural bridge seed (span proportions, coastal steel coat, traffic layout, and random construction closures)
- **`C`**: Cycle camera views (Chase, Windshield Bumper, Elevated Span Orbit)
- **`V` / `Tab`**: Toggle **Free-Fly Camera** (`WASD` + `Q/E` + mouse drag) to inspect towers, cables, trusses, Lower Deck lighting, and construction work zones
- **`R` / `H`**: Reset vehicle / Hide HUD

## Running

```bash
cd Experimental/SuspensionSpan
python3 serve.py
```

Open `http://127.0.0.1:8134/` in Chrome/Edge (native **WebGPU**) or any WebGL2 browser.
