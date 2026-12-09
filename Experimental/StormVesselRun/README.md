# Storm Vessel Run

Standalone ultra-realistic stormy ocean container-ship 3D web demo with zero viewport UI.

## Controls

- **Drive Vehicle (`WASD` / Arrow Keys)**: Accelerate, brake/reverse, and steer the 4x4 Storm Deck Rescue truck across the pitching, rolling, and yawing vessel.
- **`Shift`**: Overdrive boost.
- **`Space`**: Handbrake / slide.
- **`R`**: Reset truck to the aft stern staging deck.
- **`C`**: Cycle vehicle camera views (chase, hood storm cam, wide cinematic).
- **Mouse Drag / Scroll**: Orbit and zoom the vehicle chase camera.
- **`Tab` / `F` / `V`**: Toggle between **Vehicle Drive** and **Free WASD Investigation Camera** (`WASD` fly, `Q`/`E` descend/ascend, `Shift` fast fly, click or drag mouse to look 360° anywhere around the ship and ocean).

## Running

```bash
cd Experimental/StormVesselRun
python3 serve.py
```

Open `http://127.0.0.1:8132/` in a WebGL-capable browser.
