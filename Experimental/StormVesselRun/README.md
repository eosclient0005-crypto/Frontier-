# Storm Vessel Run

Standalone ultra-realistic stormy ocean mega-container ship (`420 m × 68 m`) 3D web demo with zero viewport UI, featuring 2.5D normal-mapped ocean wave-crest and on-deck breaking water particles, coupled 6-DOF hydrodynamic ship roll/sway and occasional deep-swell pitching, multi-level Below/Main/Above deck driving ramps, and sliding/overboard deck cargo.

## Controls

- **Drive Vehicle (`WASD` / Arrow Keys)**: Drive the 4x4 Storm Deck Rescue truck across the **Main Deck (`14.2 m`)**, down the illuminated **Below Deck Cargo Hold (`6.2 m`)** ramps, up onto the **Above Deck Twin Skyways & Crosswalks (`21.8 m`)**, and up onto the **Bow Forecastle Helipad (`18.8 m`)**.
- **`Shift`**: Overdrive boost.
- **`Space`**: Handbrake / slide.
- **`R`**: Reset truck to the aft stern staging deck.
- **`C`**: Cycle vehicle camera views (chase, hood storm cam, wide cinematic).
- **Mouse Drag / Scroll**: Orbit and zoom the vehicle chase camera.
- **`Tab` / `F` / `V`**: Toggle between **Vehicle Drive** and **Free WASD Investigation Camera** (`WASD` fly, `Q`/`E` descend/ascend, `Shift` fast fly, click or drag mouse to look 360° inside Below Deck, across Above Deck, and around the stormy sea).

## Running

```bash
cd Experimental/StormVesselRun
python3 serve.py
```

Open `http://127.0.0.1:8132/` in a WebGL-capable browser.
