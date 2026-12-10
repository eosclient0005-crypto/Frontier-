# Storm Vessel Run

Standalone stormy ocean mega-container ship (`420 m × 68 m`) 3D web demo with zero viewport UI, featuring powerful Gerstner storm swells coupled to 55-panel 3D Archimedes hull buoyancy (driving heavy left/right ship roll, pitch, heave, and sway that slide deck cargo back and forth), a watertight hull seal keeping ocean water strictly off the deck, a live GPU rain/spray Wetness Mask across deck and hull steel, volumetric 3D branched lightning bolts with two-stage WebAudio thunder, multi-level Below/Main/Above deck driving ramps, and sliding/overboard deck cargo.

## Controls

- **Drive Vehicle (`WASD` / Arrow Keys)**: Drive the 4x4 Storm Deck Rescue truck across the **Main Deck (`14.2 m`)**, down the illuminated **Below Deck Cargo Hold (`6.2 m`)** ramps, up onto the **Above Deck Twin Skyways & Crosswalks (`21.8 m`)**, and up onto the **Bow Forecastle Helipad (`18.8 m`)**.
- **`Shift`**: Overdrive boost.
- **`Space`**: Handbrake / slide.
- **`R`**: Reset truck to the aft stern staging deck.
- **`C`**: Cycle vehicle camera views (chase, hood storm cam, wide cinematic).
- **Mouse Drag / Scroll**: Orbit and zoom the vehicle chase camera.
- **`Tab` / `F` / `V`**: Toggle between **Vehicle Drive** and **Free WASD Investigation Camera** (`WASD` fly, `Q`/`E` descend/ascend, `Shift` fast fly, click or drag mouse to look 360° inside Below Deck, across Above Deck, and around the stormy sea).

## Architecture Highlights

- **Powerful Wave-Following Ship Physics & Watertight Hull Seal (`OceanShader.js`)**: Exact 2-iteration horizontal Gerstner inversion (`evaluateOceanSurface`) with strong broadside and bow storm swells (`STORM_WAVES` + traveling lateral rogue swells) integrated across 55 hull panels (`VesselDynamics`) to rock the ship left and right strongly enough to slide heavy containers and equipment back and forth across the deck, while per-pixel shader `hullBeamSeal` clipping keeps ocean water strictly outside the hull and off all decks.
- **Dynamic Wetness Mask (`ShallowWater25D.js` & `CargoVesselWorld.js`)**: `48 × 160` rain and outer-gunwale spray wetness grid updating a live `RGBA` `DataTexture` (`uWetnessMaskTex`) that darkens and glazes wet steel plating with raindrop ripples without flooding the deck.
- **Volumetric Storm Lightning & Thunder (`StormAtmosphere.js` & `WaveParticles25D.js`)**: Crossed 3D ribbon lightning bolts with forked branches, cloud flash blooms, triple-stroke flicker, crisp external hull waterline spray, and two-stage crack-and-rumble WebAudio thunder.

## Running

```bash
cd Experimental/StormVesselRun
python3 serve.py
```

Open `http://127.0.0.1:8132/` in a WebGL-capable browser.
