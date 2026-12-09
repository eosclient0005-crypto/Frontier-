# Mecha-Hyena Authoring, Rigging, and Real-Reference Locomotion Guide

This specification serves two roles:
1. **Authoring Checklist for Your Custom 3D Mecha-Hyena**: How to orient, proportion, separate rigid armor pieces, and export your custom `.glb` or `.fbx` so rigging produces zero armor stretching and crisp mechanical articulation.
2. **Zoological Reference Blueprint (*Crocuta crocuta*)**: Exact measured footfall timings, duty factors, spinal mechanics, wrist/hock tendon recoil, and jaw-shearing kinematics from published spotted-hyena locomotion studies and high-speed photography—used directly when rigging and animating your asset.

---

## 1. Custom 3D Authoring Checklist (For Clean Rigging)

### 1.1 Coordinate Axes, Origin, and Scale
- **Forward Axis**: `+Z` (snout pointing toward `+Z`, tail toward `-Z`).
- **Up Axis**: `+Y` (all four paw pads resting flat on the ground plane `Y = 0.000`).
- **Symmetry Plane**: Exact bilateral symmetry across `X = 0.000` (`+X` = Left side, `-X` = Right side).
- **Units**: Meters (`1.0 unit = 1.0 m`, e.g., shoulder height `0.90 m`–`1.60 m`). Apply/freeze all object scale transforms (`Scale = [1, 1, 1]`) before exporting.

### 1.2 Neutral Rest Stance (Avoid Prowl-Sculpt Welding)
- **Upright Standing Rest Pose**: Author the legs in a clean neutral standing posture rather than a wide crouched lunge:
  - **Forelimbs**: Nearly vertical columns beneath the shoulder drums (`humerus` angled slightly back `~15°`, `ulna/radius` angled slightly forward `~8°`, `metacarpal` angled forward `~18°`, paw digits flat on `Y = 0`).
  - **Hindlimbs**: Natural digitigrade standing bend (`femur` forward `~25°`, `tibia` back `~32°`, `metatarsal/hock` nearly vertical `~8°`–`12°`, hind digits flat on `Y = 0`).
- **Clearance Gaps**: Leave clear air space in the **armpit (axilla)** between inner forelimb and ribcage, between **left and right paws**, and in the **jaw mouth opening** (model the jaw **slightly ajar by `5°–8°`** so upper and lower fangs/plates never share vertices).
- **Tail**: Model straight back along `-Z` (with slight natural curve) so 4–5 tail bones can curl it down (`-50°` prowl) or flip it straight up (`+55°` chase/attack) without creasing.

### 1.3 Separate Rigid Armor Pieces vs. Skinned Bellows
Because this is a **Mecha-Hyena**, solid metal plates should **rotate rigidly** around mechanical pivots rather than bending like rubber. Exporting separate named sub-parts inside one `.glb` or `.fbx` allows 100% rigid bone attachment on armor plus smooth skinning only on flexible cables/hoses:

| Anatomical Region | Recommended Part Names (`_L` / `_R` for sides) | Rigging Attachment |
| :--- | :--- | :--- |
| **Thorax & Dorsal Fins** | `ThoraxMain`, `DorsalFin_01..05`, `RibPiston_01..04` | Rigid to `Chest` / `Thorax` |
| **Lumbar & Pelvis** | `LumbarBridge`, `PelvisCasing` | `Lumbar` (weighted) / `Pelvis` (rigid) |
| **Neck & Skull** | `NeckCervical_01`, `NeckCervical_02`, `CraniumUpper`, `OpticEye_L/R` | Rigid per cervical/head bone |
| **Crushing Jaw** | `MandibleLower`, `JawPistonBarrel_L/R`, `JawPistonRod_L/R` | Hinged at TMJ condyle + dual-aimed pistons |
| **Forelimb (5 segments)** | `ScapulaSlide_L/R`, `ShoulderDrum_L/R`, `Humerus_L/R`, `Forearm_L/R`, `Metacarpal_L/R`, `ForePawDigits_L/R` | 4-joint chain + sliding scapula |
| **Hindlimb (4 segments)** | `HipDrum_L/R`, `Femur_L/R`, `CrusTibia_L/R`, `Metatarsal_L/R`, `HindPawDigits_L/R` | 4-joint digitigrade chain |
| **Live Hydraulic Cylinders** | `CylinderBarrel_<Name>_L/R`, `CylinderRod_<Name>_L/R` | Local origins at pin pivots; aimed at each other every tick |
| **Tail Whip** | `TailSeg_01..05`, `TailTipBlades` | 5-bone articulated chain |
| **Flexible Hoses / Cables** | `FlexCables` (single manifold tube set with clean edge loops) | Smooth multi-bone GPU skinning |

---

## 2. Real Spotted-Hyena (*Crocuta crocuta*) Locomotion Reference

Generic dog, horse, or cheetah cycles look wrong on a hyena because *Crocuta crocuta* has unique biomechanics documented in zoological literature (*Spoor & Belterman 1986, "Locomotion in Hyaenidae"*; *Spoor & Badoux 1989*; *Dagg 1973*; *Biancardi & Minetti 2012*; *Usherwood 2017*) and high-speed wildlife/Muybridge sequences:

### 2.1 Five Defining Anatomical Rules of Real Hyenas
1. **Sloping Back (`15°–18°` Wither-to-Croup Slope) & Forelimb Dominance**:
   - Forelimbs are functionally longer than the crouched hindlimbs and carry **~58–60% of body weight**.
   - Consequently, **forelimb ground-contact duration (duty factor `β_F`) is always longer than hindlimb contact (`β_H`)** across both walk and gallop (`β_F / β_H ≈ 1.04–1.10`).
2. **Rigid Lumbar Spine (No Cheetah Spine Folding)**:
   - Unlike cats or greyhounds, a hyena's back is **short, stout, and sagittally stiff** (`±3°–5°` lumbar bend). Forward reach comes from **deep scapular translation/rotation** on the ribcage and **whole-trunk seesaw pitch (`±6°–9°`)**, not rubbery spine arching.
3. **Lateral-Couplet Walk (Near-Pace) & Absence of Sustained Trot**:
   - In a calm prowl walk, ipsilateral hind and fore limbs step in **tight lateral couplets** (`10%–16%` phase lag: `HL` followed almost immediately by `FL`, then `HR` followed by `FR`), creating a rolling lateral shoulder/hip sway.
   - Real spotted hyenas **skip a sustained symmetrical diagonal trot**, transitioning straight from a brisk lateral walk into an **asymmetrical loping canter**.
4. **Exclusive *Transverse* Gallop with Single Gathered Suspension**:
   - Spotted hyenas use a **transverse gallop** at all running speeds (**same lead side** on hind and fore: `HL → HR → FL → FR` for a right-lead sprint), never a cheetah/greyhound rotary gallop (`HL → HR → FR → FL`).
   - There is **only ONE aerial flight phase** (gathered suspension right after the leading forefoot pushes off), with all four legs tucked/crossed beneath the belly—never an outstretched "superman" aerial phase.
5. **Passive Carpal (Wrist) Fold & Tarsal (Hock) Snap Hyper-Extension**:
   - **Eliminating "Peg-Leg" Swing**: Immediately after forefoot toe-off, tendon recoil whips the **carpus (wrist) backward by `80°–105°`** so the paw pad faces rearward/upward while the elbow pulls forward; the wrist only whips straight in the **final 22% of swing** ("terminal reach") right before heel-pad impact.
   - **Hind Push-Off Snap**: At the end of hindlimb stance, the **tarsus (hock) hyper-extends to `168°–176°`** (*Spoor & Badoux 1989*) before rapidly folding forward under the flank.

---

## 3. Exact Gait Timing & Joint-Curve Tables

Phase `t ∈ [0.00, 1.00)` represents one complete stride cycle of the reference limb (`HL` touchdown at `t = 0.00`).

### 3.1 Hildebrand Footfall Schedule

| Gait Mode | Speed (Scale `1.2 m` Withers) | Stride Freq | Duty Factor (`β_F` / `β_H`) | Touchdown Phase (`HL`, `HR`, `FL`, `FR`) | Lift-Off Phase (`HL`, `HR`, `FL`, `FR`) | Tail Posture |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Prowl Walk (Lateral Couplets)** | `1.6 – 2.4 m/s` | `0.95 Hz` | `0.68` / `0.64` | `0.00`, `0.50`, `0.13`, `0.63` | `0.64`, `0.14`, `0.81`, `0.31` | Low (`-45°` to `-55°`), gentle sway |
| **2. Endurance Lope (Slow Canter)** | `5.0 – 6.8 m/s` | `1.75 Hz` | `0.44` / `0.41` | `0.00`, `0.18`, `0.48`, `0.68` | `0.41`, `0.59`, `0.92`, `0.12` | Rising (`+10°` to `+30°`) |
| **3. Sprint Pursuit (Transverse Gallop)** | `11.0 – 15.5 m/s` | `2.45 Hz` | `0.30` / `0.285` | `0.00`, `0.16`, `0.50`, `0.72` | `0.285`, `0.445`, `0.80`, `0.02` | High alert flag (`+45°` to `+65°`) |

*(Note: Between `t = 0.80` and `t = 1.00` in Transverse Gallop, only `FR` finishes toe-off into **gathered aerial suspension** `t ∈ [0.02, 0.00]` / `[0.92, 1.00]` depending on speed, where hind paws cross forward past the folded forelegs.)*

### 3.2 Forelimb Local Joint Trajectory Across One Limb Cycle (`u ∈ [0, 1)`, `0 = Touchdown`)
Let `β` be forelimb duty factor (`0.68` walk, `0.30` gallop). Stance is `u ∈ [0, β]`; Swing is `u ∈ (β, 1)`.

| Limb Sub-Phase | Cycle Fraction | Scapula Glide & Pitch | Elbow Flexion | Carpus (Wrist) Angle | Paw / Digits |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Impact (Heel-Pad Strike)** | `u = 0.00` | Forward `+14°`, low `-1.5 cm` | Nearly straight (`142°`) | Straight (`-5°` slight reach) | Dorsiflexed `+12°` ready to plant |
| **Mid-Stance Peak Load** | `u = 0.45 β` | Vertical `0°`, **slides `+3.8 cm` dorsal** | Yields to `118°` (shock absorption) | **Hyper-extends `+26°`–`+32°`** (tendon spring) | Locked flat (`0.00 mm` world slip) |
| **Breakover & Toe-Off** | `u = 1.00 β` | Swept back `-18°`, unloaded | Extends to `136°` | Snaps through `0°` into recoil | Claws push off ground |
| **Early Swing Fold** | `u = β + 0.28(1-β)` | Pulling forward `-4°` | Folds sharply to **`72°`–`85°`** | **Passive backward curl `-85°` to `-105°`** (pad faces rear!) | Curled `-35°` |
| **Mid-Swing Protraction** | `u = β + 0.62(1-β)` | Driving forward `+12°` | Lifting high (`78°`) | Still curled `-65°` (low inertia) | Curled `-20°` |
| **Terminal Whip-Out** | `u = β + 0.88(1-β)` | Peak reach `+17°` | Snaps open to `145°` | **Whips straight to `-8°`** | Opens `+15°` for ground contact |

### 3.3 Hindlimb Local Joint Trajectory Across One Limb Cycle (`u ∈ [0, 1)`, `0 = Touchdown`)

| Limb Sub-Phase | Cycle Fraction | Femur (Hip) | Stifle (Knee) | Tarsus (Hock) | Hind Paw / Digits |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Touchdown (Under Belly)** | `u = 0.00` | Reached forward `+28°` | Flexed `95°` | Flexed `115°` | Flat plant (`0°`) |
| **Mid-Stance Compression** | `u = 0.45 β` | Passing `0°` | Compresses to `82°` | Compresses to **`96°`** (stores elastic energy) | Locked (`0.00 mm` world slip) |
| **Late-Stance Hock Snap** | `u = 0.96 β` | Driven back `-28°` | Extends to `140°` | **Hyper-extends `170°`–`176°`** (explosive launch) | Claws dig & release |
| **Gathered Swing Tuck** | `u = β + 0.45(1-β)` | Swinging forward `+8°` | Tucks to `68°` | Folds to `82°` (clears ground cleanly) | Curled `-28°` |
| **Pre-Strike Reach** | `u = β + 0.90(1-β)` | Deep reach `+30°` under chest | Opens to `102°` | Opens to `122°` | Levels for impact |

### 3.4 Trunk, Neck, and Crushing Bite Mechanics
- **Gallop Trunk Seesaw & Neck Counterbalance**:
  - Trunk pitches **nose-up (`+7°`)** as forelimbs thrust into gathered flight and **nose-down (`-6°`)** during hindlimb landing.
  - The heavy cervical neck pitches **out-of-phase (`-8°` to `+9°` with `~0.18` cycle lag)** so the head and optics stay remarkably level while tracking fleeing vehicles.
- **Carnassial / Premolar Vehicle-Shearing Bite (Not a Canine Stab)**:
  - Real spotted hyenas crush bone deep in the **posterior premolar/carnassial (`P3`/`P4`) zone**, not at the front incisors:
    1. **Wide Forelimb Brace**: Forelegs splay `±20°` laterally with elbows dropped low (`Y_chest` drops `18%`) and claws anchored at `0.00 mm` slip.
    2. **Axial Skull Roll (`±28°–38°` Z-Roll)**: Head rolls sideways to wedge steel pillars/fenders deep into the rear crushing molars.
    3. **Rhythmic Cervical Wrench (`2.8–3.4 Hz` Asymmetric Pull)**: Hindlimbs drive backward in planted bursts while neck/thorax torque rips metal panels free, followed by a sharp upward **inertial swallow toss** (`+26°` head pitch + synchronized `0.12 s` jaw snap).

---

## 4. Mandatory Quality Gates When We Rig & Animate Your Asset

Whenever you hand over a custom `.glb` or `.fbx` for rigging and animation, every animation clip is verified against five quantitative checks before delivery:
1. **Zero World-Space Foot Skate**: `0.000 mm/frame` paw translation while a foot is in ground contact (`u ∈ [0, β]`).
2. **Exact Hildebrand Phase Match**: Footfall touchdown/lift-off timestamps match §3.1 within `±1%` of cycle.
3. **Passive Wrist/Hock Recoil Verification**: Forepaw sole curls rearward (`≥ 75°` carpal flexion) in early swing and whips straight in final `22%` swing—never floating parallel to the ground.
4. **Zero Rigid-Armor Deformation**: Solid armor plates, rotary drums, dorsal blades, fangs, and hydraulic cylinders have 100% rigid bone transforms (zero vertex skewing), with piston rods and barrels collinear to `< 0.01 mm`.
5. **Multi-Angle Reference Comparison**: Side profile, front symmetry/roll, top-down lateral couplet tracking, and slow-motion (`0.25×`) playback inspection.
