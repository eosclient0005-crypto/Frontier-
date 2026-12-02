# Car HMI dashboard

A prototype instrument cluster, matched to the reference frame in `Reference/hmi-reference-wide.jpg` — the wide crop with the
fuel and coolant gauges, the rev rail of bays riding an amber arc, the red rev plate, the shift gate and the two large numerals.

Open `CarHMI.html` directly, or serve the folder:

```bash
python3 -m http.server 8775 --bind 0.0.0.0 --directory "Experimental/CarHMI"
# then open http://localhost:8775/CarHMI.html
```

Single file, no build step, no dependencies. It pulls two faces from `Fonts/` (both SIL OFL, licences included) and draws
everything else.

## Matching the reference

The cluster is authored at 1200 × 496 and laid out on measurements taken off the reference crop, not by eye:

| Reading | Reference ink box (px) | How it is placed |
| --- | --- | --- |
| gear numeral | 156 × 171 at 520, 177 | fitted glyph, sized to that box |
| road speed | 61 × 91, 61 × 91 and 87 × 91 on an 88 px pitch, 884 / 972 / 1055 | each digit fitted to its own column by height |
| rev count | four digits 30 px tall at 33 px pitch, ending at 1135 | fitted into the plate's inner box |
| rev plate | 159 × 95 at 987, 37 | red frame, red dot weave, `RPM` under its right edge |
| rev rail | crest 37, floor 133, walks at 382 / 568 / 758 / 948 | bays drawn between the measured columns |
| bay numbers | 4–6 under the rail at 393 / 559 / 755, 7 in red at 985, 1–3 down the arc | one row of absolute labels |
| PRND | baseline row at 351, 40 px pitch, P at 54 | the live one in white |
| odometer | 248.7mi from 984 to 1145 on 352 | `Michroma`, the unit beside it |
| gauges | values right-aligned on x 200, bars from 57 to 212 | four segments plus a warning cell at the end |

Two faces carry the lettering: **Michroma** for every numeral, PRND and the unit words (squared, chamfered, the closest match of
twenty-odd candidates tested against the reference glyphs) and **Oxanium** for the bay numbers and the gauge values. Because the
numerals are fitted to measured boxes rather than left to font metrics, the composition holds whichever face loads first.

Glow is deliberately quiet, and everywhere it appears it is the accent colour rather than a white bloom: a faint drop shadow on
the gear numeral, a lit needle with an amber halo, an inner glow on the rev plate, the mode pill's frame, the live run of the
arc (drawn twice — a blurred pass under a crisp one), the arc's own bloom, the warning cells and the link lamp. The ground is
near-black with the same fine dot weave the bays use; the arc is the corner of a circle whose two edges become the crest and
floor of the rail, filled with the same weave as the bays between them.

## What it does

**1 · Startup.** A splash marks the cluster, sets the wordmark letter by letter, then runs four subsystem checks (display link,
sensor bus, engine map, calibration), each reported `SYNC` → `OK` behind a filling rule.

**2 · Initialising.** The splash drops, the bands (rail, readings, PRND, status) wipe in staggered with a clip-path reveal, and
every needle performs a diagnostic sweep to the stop and back — the rail, the arc, the numeral, the speed and the gear all ride
it — before settling on the reference reading: fifth, 110 mph, ~4.3k rpm.

**3 · Realtime.** A small but self-consistent vehicle model drives the cluster; nothing is a random number:

- road speed → gear (whichever gear puts the revs nearest the meat of the curve) → rpm through that gear and the final drive,
  so gear × rpm ÷ ratio = road speed holds at all times;
- the throttle and brake are damped, so the car accelerates and slows with weight;
- the rev rail (bays 4–7, the numbers 1–7), the lit run of the long arc, the needle, the rev plate and the shift gate all read
  the same rpm: bays the revs have passed keep their amber crest and floor, the bay holding the revs runs lit, and the needle
  marks the exact position inside it;
- coolant follows load, fuel only falls, the odometer only climbs;
- the gear numeral flips on every change with a flare across the cluster, and the limiter state turns the numeral to the alert
  colour and rings the plate.

**4 · Modes and skins.** Seven skins (Ignition, Photon, Amber, Ice, Rally, Night drive, Mono) and four drive modes (Comfort,
Sport, Eco, Track). The mode retunes the gearbox stamp on the gate (A / S / E / T), the throttle map, the redline (which bays
are inked) and the resting tyre band; PRND shows M in the manual modes. The skin retunes every colour from one token set on the
stage.

**5 · Transitions.** A bar of the new accent colour sweeps across the cluster on every skin or mode change; the style wheel
slides in; the digits flip; the limiter breathes; the link lamp pulses with the revs. The skin/mode furniture along the bottom
edge fades back after a few seconds at rest and returns on any input, so at rest the cluster reads exactly like the reference.
All motion is CSS transitions and animations, with a `prefers-reduced-motion` path that keeps the state changes and drops the
theatre.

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
| `A` / `D` | lean the car |
| `Space` (hold) | boost |
| `P` | park / resume |
| `R` | replay the boot sequence |
| `Esc` | fold the style wheel away |

## Checks

```bash
LD_LIBRARY_PATH="$PWD/.cache/chromium-runtime/lib" npm --prefix Experimental/ProjectZeroEditor run test:car-hmi
```

`CheckCarHMI.mjs` drives the page on port 8786 and asserts: the boot splash and its four steps; the initialising wipe on every
band; the live settle (fifth, ~110 mph) with revs that agree with gear and speed and the needle in the bay the revs are in;
exactly the bays the revs have reached lit; throttle and brake moving the speed and stepping the box; all seven skins with
distinct accents, reached by arrow, digit, wheel click and mouse sweep; all four modes with their own gearbox stamp and
redline; boot replay; a layout pass that fails if any two instruments overlap; and the hint strip.

## Files

- `CarHMI.html` — the dashboard (markup, tokens, layout, arc, model, input).
- `Fonts/` — Michroma, Oxanium and DM Sans (woff2) with their OFL licences.
- `Reference/` — the reference frames the layout is drawn from.
