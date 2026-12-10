# Storm Vessel Run

Standalone stormy ocean mega-container ship (`420 m × 68 m`) 3D web demo with zero viewport UI, featuring powerful broadside and bow-pitching Gerstner storm swells coupled to 55-panel 3D Archimedes hull buoyancy (rolling and pitching the ship so cargo slides dynamically left and right), multi-layered ocean splash plumes (vertical water curtains, procedural Voronoi droplet showers, and wind-torn sea mist), strictly deck-contained 2.5D shallow water entering only at front bow pitch-down dips and localized side splash zones, a live GPU Wetness Mask, volumetric 3D lightning & two-stage thunder, multi-level Below/Main/Above deck driving ramps, and a drivable 4x4 truck.

## Controls

- **Drive Vehicle (`WASD` / Arrow Keys)**: Drive the 4x4 Storm Deck Rescue truck across the **Main Deck (`14.2 m`)**, down the illuminated **Below Deck Cargo Hold (`6.2 m`)** ramps, up onto the **Above Deck Twin Skyways & Crosswalks (`21.8 m`)**, and up onto the **Bow Forecastle Helipad (`18.8 m`)**.
- **`Shift`**: Overdrive boost.
- **`Space`**: Handbrake / slide.
- **`R`**: Reset truck to the aft stern staging deck.
- **`C`**: Cycle vehicle camera views (chase, hood storm cam, wide cinematic).
- **Mouse Drag / Scroll**: Orbit and zoom the vehicle chase camera.
- **`Tab` / `F` / `V`**: Toggle between **Vehicle Drive** and **Free WASD Investigation Camera** (`WASD` fly, `Q`/`E` descend/ascend, `Shift` fast fly, click or drag mouse to look 360° inside Below Deck, across Above Deck, and around the stormy sea).

## Architecture Highlights

- **Wave-Following Ship Physics & Watertight Hull Seal (`OceanShader.js`)**: Exact 4-iteration horizontal Gerstner inversion (`evaluateOceanSurface`) with strong broadside (`215 m`/`165 m`) and bow-pitching (`520 m`/`350 m`) storm swells fitted via least-squares waterplane buoyancy across 55 hull panels (`VesselDynamics`) with critically damped inertia (`ζ ≈ 0.94`) — eliminating spring bobbing so the ship rides and tilts directly with the visible ocean wave slopes while `hullBeamSeal` clipping keeps external ocean water outside the hull.
- **Strictly Deck-Contained 2.5D Shallow Water & Wetness Mask (`ShallowWater25D.js`)**: `48 × 160` Eulerian heightfield solver entering solely during bow pitch-down dips or localized side hull splash impacts, clipped per-pixel (`deckHalfBoundF` and open ramp shaft `discard`) strictly inside the deck boundaries, draining cleanly via scuppers and breached spillways, and driving the live `RGBA` `uWetnessMaskTex` across steel plating (`CargoVesselWorld.js`).
- **Multi-Layered Ocean Splashes & Volumetric Lightning (`WaveParticles25D.js`, `StormAtmosphere.js`)**: 3-layer sea splashes combining heavy vertical water-curtain jets (`Layer 0`), procedural Voronoi specular droplet showers (`Layer 1`), and translucent spray mist veils (`Layer 3`), paired with crossed 3D lightning ribbon bolts, cloud flash blooms, and two-stage WebAudio thunder.

## Running

```bash
cd Experimental/StormVesselRun
python3 serve.py
```

Open `http://127.0.0.1:8132/` in a WebGL-capable browser.
