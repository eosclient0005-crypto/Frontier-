# Storm Vessel Run

Standalone stormy ocean mega-container ship (`420 m × 68 m`) 3D web demo with zero viewport UI, featuring real 55-panel 3D Archimedes hull buoyancy following Gerstner ocean waves, a 2.5D Eulerian shallow-water heightfield deck wave solver, a live GPU Wetness Mask across deck and hull plating, volumetric 3D branched lightning bolts with two-stage WebAudio thunder, multi-level Below/Main/Above deck driving ramps, and sliding/overboard deck cargo.

## Controls

- **Drive Vehicle (`WASD` / Arrow Keys)**: Drive the 4x4 Storm Deck Rescue truck across the **Main Deck (`14.2 m`)**, down the illuminated **Below Deck Cargo Hold (`6.2 m`)** ramps, up onto the **Above Deck Twin Skyways & Crosswalks (`21.8 m`)**, and up onto the **Bow Forecastle Helipad (`18.8 m`)**.
- **`Shift`**: Overdrive boost.
- **`Space`**: Handbrake / slide.
- **`R`**: Reset truck to the aft stern staging deck.
- **`C`**: Cycle vehicle camera views (chase, hood storm cam, wide cinematic).
- **Mouse Drag / Scroll**: Orbit and zoom the vehicle chase camera.
- **`Tab` / `F` / `V`**: Toggle between **Vehicle Drive** and **Free WASD Investigation Camera** (`WASD` fly, `Q`/`E` descend/ascend, `Shift` fast fly, click or drag mouse to look 360° inside Below Deck, across Above Deck, and around the stormy sea).

## Architecture Highlights

- **Wave-Following Ship Physics (`OceanShader.js`)**: Exact 2-iteration horizontal Gerstner inversion (`evaluateOceanSurface`) coupled to a 55-panel 3D Archimedes hull buoyancy integrator (`VesselDynamics`) that computes real heave, roll, pitch, yaw, orbital wave sway, and gunwale/bow `overtopEvents`.
- **2.5D Shallow-Water & Dynamic Wetness Mask (`ShallowWater25D.js`)**: `48 × 160` Eulerian momentum-conserving shallow-water grid across the `68 m × 310 m` deck driving a GPU-displaced translucent foaming water mesh, ramp-shaft and breached-spillway drainage, hydroplaning/cargo coupling, and a live `RGBA` `DataTexture` Wetness Mask darkening and glazing wet steel plating (`CargoVesselWorld.js`).
- **Volumetric Storm Lightning & Thunder (`StormAtmosphere.js` & `WaveParticles25D.js`)**: Crossed 3D ribbon lightning bolts with forked branches, cloud flash blooms, triple-stroke flicker, crisp wind-sheared sea-spray droplets, and two-stage crack-and-rumble WebAudio thunder.

## Running

```bash
cd Experimental/StormVesselRun
python3 serve.py
```

Open `http://127.0.0.1:8132/` in a WebGL-capable browser.
