# Car HMI dashboard

A prototype instrument cluster, built from the two reference frames in `Reference/` (a close crop of the rev ladder and gear
numeral, and the wide dashboard with fuel, temperature, driver aids and the mode gate).

Open `CarHMI.html` directly, or serve the folder:

```bash
python3 -m http.server 8775 --bind 0.0.0.0 --directory "Experimental/CarHMI"
# then open http://localhost:8775/CarHMI.html
```

Single file, no build step, no dependencies. It pulls DM Sans from `Fonts/` (SIL OFL, licence included) and draws everything else.

## What it does

**1 · Startup.** A splash marks the cluster, sets the wordmark letter by letter, then runs four subsystem checks (display link,
sensor bus, engine map, calibration), each reported `SYNC` → `OK` behind a filling rule.

**2 · Initialising.** The splash drops, the three bands (rev rail, readings, status strip) wipe in staggered with a clip-path
reveal, and every needle performs a diagnostic sweep to the stop and back — the rev ladder, the arc, the numeral, the speed and
the gear all ride it — before settling on the reference reading: fifth, 110 mph, ~4.4k rpm.

**3 · Realtime.** A small but self-consistent vehicle model drives the cluster; nothing is a random number:

- road speed → gear (whichever gear puts the revs nearest the meat of the curve) → rpm through that gear and the final drive,
  so gear × rpm ÷ ratio = road speed holds at all times;
- the throttle and brake are damped, so the car accelerates and slows with weight;
- the rev ladder (six bays, 1k–7k), the numbered arc, the lit run of the long sweep, the rev plate, the pips and the shift
  gate all read the same rpm;
- coolant follows load, fuel only falls, the g-meter leans with throttle and steering, tyre load warms with use;
- the gear numeral flips on every change with a flare across the cluster, and the limiter state rings the rev plate.

**4 · Modes and skins.** Seven skins (Ignition, Photon, Amber, Ice, Rally, Night drive, Mono) and four drive modes (Comfort,
Sport, Eco, Track). The mode retunes the gearbox stamp on the gate, the throttle map, the redline (which bays are inked) and the
resting tyre band. The skin retunes every colour from one token set on the stage.

**5 · Transitions.** A bar of the new accent colour sweeps across the cluster on every skin or mode change; the style wheel
slides and scales in; the digits flip; the limiter ring breathes; the link lamp pulses with the revs. All motion is CSS
transitions and animations, with a `prefers-reduced-motion` path that keeps the state changes and drops the theatre.

## Controls

| Input | Action |
| --- | --- |
| `↑` / `↓` (also `←` / `→`) | previous / next skin, peeking the style wheel |
| `1`–`7` | jump straight to a skin |
| click a slot in the style wheel | go to that skin |
| drag horizontally across the cluster | sweep through the skins |
| mouse wheel | step the skin |
| `M` | next drive mode |
| `W` / `S` | throttle / brake (takes over the self-driving lap) |
| `A` / `D` | lean the car (moves the g-meter) |
| `Space` (hold) | boost |
| `P` | park / resume |
| `R` | replay the boot sequence |
| `Esc` | fold the style wheel away |

## Checks

```bash
LD_LIBRARY_PATH="$PWD/.cache/chromium-runtime/lib" npm --prefix Experimental/ProjectZeroEditor run test:car-hmi
```

`CheckCarHMI.mjs` drives the page on port 8786 and asserts: the boot splash and its four steps; the initialising wipe on all
three bands; the live settle (fifth, ~110 mph) with revs that agree with gear and speed; the ladder filling exactly the bays
the revs have reached; throttle and brake moving the speed and stepping the box; all seven skins with distinct accents, reached
by arrow, digit, wheel click and mouse sweep; all four modes with their own gearbox stamp and redline; boot replay; and a layout
pass that fails if any two instruments overlap.

## Files

- `CarHMI.html` — the dashboard (markup, tokens, layout, canvas ladder, model, input).
- `Fonts/` — DM Sans 300/400/500 (woff2) and its OFL licence.
- `Reference/` — the two source frames the layout is drawn from.
