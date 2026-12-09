# Storm Vessel Run

Standalone ultra-realistic stormy ocean mega-container ship (`420 m × 68 m`) 3D web demo with zero viewport UI, featuring 2.5D normal-mapped ocean wave-crest and spray particles, coupled hydrodynamic ship sway/roll/pitch/yaw, and sliding/tossed/overboard deck cargo.

## Controls

- **Drive Vehicle (`WASD` / Arrow Keys)**: Accelerate, brake/reverse, and steer the 4x4 Storm Deck Rescue truck across the swaying, rolling, and pitching `306 m × 68 m` cargo deck up onto the bow forecastle helipad.
- **`Shift`**: Overdrive boost.
- **`Space`**: Handbrake / slide.
- **`R`**: Reset truck to the aft stern staging deck.
- **`C`**: Cycle vehicle camera views (chase, hood storm cam, wide cinematic).
- **Mouse Drag / Scroll**: Orbit and zoom the vehicle chase camera.
- **`Tab` / `F` / `V`**: Toggle between **Vehicle Drive** and **Free WASD Investigation Camera** (`WASD` fly, `Q`/`E` descend/ascend, `Shift` fast fly, click or drag mouse to look 360° anywhere around the vessel and ocean waves).

## Running

```bash
cd Experimental/StormVesselRun
python3 serve.py
```

Open `http://127.0.0.1:8132/` in a WebGL-capable browser.
