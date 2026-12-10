# Storm Vessel Run

Standalone stormy ocean mega-container supership (`760 m × 68 m`) 3D web demo with zero viewport UI, featuring smooth non-spiky Gerstner storm swells coupled to 85-panel 3D waterplane buoyancy with guaranteed reserve freeboard clearance (so the ship never dips below sea level or floods the deck while rolling and pitching strongly enough to slide deck cargo left and right), a `5,600`-particle velocity-aligned ocean spray and breaking wave-crest spindrift shader, live GPU Wetness Mask across the `644 m` Main Deck, `260 m` Below-Deck Cargo Hold, and `420 m` Above-Deck Skyways, volumetric 3D lightning & two-stage thunder, and a drivable 4x4 truck.

## Controls

- **Drive Vehicle (`WASD` / Arrow Keys)**: Drive the 4x4 Storm Deck Rescue truck across the **`644 m` Main Deck (`14.2 m`)**, down into the **`260 m` Below Deck Cargo Hold (`6.2 m`)**, up onto the **`420 m` Above Deck Twin Skyways & 4 Crosswalks (`21.8 m`)**, and onto the **Bow Forecastle Helipad (`18.8 m`)**.
- **`Shift`**: Overdrive boost.
- **`Space`**: Handbrake / slide.
- **`R`**: Reset truck to the aft stern staging deck.
- **`C`**: Cycle vehicle camera views (chase, hood storm cam, wide cinematic).
- **Mouse Drag / Scroll**: Orbit and zoom the vehicle chase camera.
- **`Tab` / `F` / `V`**: Toggle between **Vehicle Drive** and **Free WASD Investigation Camera** (`WASD` fly, `Q`/`E` descend/ascend, `Shift` fast fly, click or drag mouse to look 360° inside Below Deck, across Above Deck, and around the stormy sea).

## Architecture Highlights

- **Wave-Following Buoyancy, Freeboard Clearance, & Smooth Non-Spiky Ocean (`OceanShader.js`)**: Exact 4-iteration Gerstner inversion (`evaluateOceanSurface`) across high-density `320 × 320` ocean geometry (`min len 72 m`, `steep ≤ 0.42`, fragment-level multi-octave capillary ripples, and zero hull-edge vertex plunge cliffs so waves near the hull stay completely smooth) fitted across 85 hull panels (`VesselDynamics`) with critically damped inertia (`ζ ≈ 0.94`) and strict freeboard protection keeping the entire deck safely above sea level.
- **Deck-Contained 2.5D Wetness & Surface Simulation (`ShallowWater25D.js`)**: `48 × 240` Eulerian deck-contained surface solver clipped per-pixel (`deckHalfBoundF` and open ramp shaft `discard`) inside the `644 m` deck boundaries, driving the live `RGBA` `uWetnessMaskTex` rain/slick map across steel plating (`CargoVesselWorld.js`).
- **Velocity-Aligned Ocean Spray, Wave-Crest Spindrift, & Lightning (`WaveParticles25D.js`, `StormAtmosphere.js`)**: `5,600`-instance spray particle pool combining natural sea-slate/foam splash curtains (`Layer 0`), velocity-stretched organic aerosol spray & breaking wave-crest whitecap spindrift (`Layer 1`), funnel exhaust (`Layer 2`), and silvery sea-mist veils (`Layer 3`), paired with crossed 3D lightning ribbon bolts, cloud flash blooms, and two-stage WebAudio thunder.

## Running

```bash
cd Experimental/StormVesselRun
python3 serve.py
```

Open `http://127.0.0.1:8132/` in a WebGL-capable browser.
