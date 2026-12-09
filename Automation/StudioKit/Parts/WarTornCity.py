#======================================================================================================================
#                                                    WARTORNCITY.PY
#======================================================================================================================
# 🧩 War-torn city environment for the checkpoint mecha level: fractured buildings, debris fields and
#    rusted overturned cars. Authored in metres, Z up.
#
#    Buildings are drawn as castings with slices cut out — floor plates missing, facade panels gone,
#    rebar sticking through broken edges — so they read as destroyed rather than as blocks with holes.
#    Debris is a field of loose slabs, beams and twisted pipe, each its own solid so the runner can
#    weave between them. Overturned cars are chassis-on-roof: wheels in the air, underbody exposed,
#    rusted plate and missing glass.
#
#    Materials: WeatheredSteel for rusted structural steel, MillScaleSteel for scorched plate,
#    GripRubber for tyres, SensorGlass for shattered windshields, GunmetalAnodized for concrete rebar,
#    VulcanRubber for burnt rubber, Ceramic for broken concrete.

import math

from Assembly import Part, RoundedRectangle
from Geometry import (Add, FloorFrame, Normalize, PolygonLoop, Scale)
from Parts.Common import Beam
from Parts.Robots import (Barrel, Casting, Conduit, Slab)

#----------------------------------------------------------------------------------------------------------------------
#                                                       PALETTE
#----------------------------------------------------------------------------------------------------------------------

Concrete = 'PowderCoatGrey'   # broken concrete, dusty and grey
Rebar = 'RobotGraphite'       # twisted steel poking through breaks
Rust = 'WeatheredSteel'       # rust-streaked structural steel
Scorch = 'MillScaleSteel'     # burnt plate and panels
Rubber = 'GripRubber'         # tyres, burnt and flat
Glass = 'SensorGlass'         # shattered windshields and windows
Cable = 'CableJacket'         # hanging wires and conduits
Plate = 'RobotGraphite'       # dark castings, machine bases

#----------------------------------------------------------------------------------------------------------------------
#                                                      HELPERS
#----------------------------------------------------------------------------------------------------------------------

def FracturedSlab(Kit, Caption, Material, Centre, Width, Depth, Thickness, BreakFraction=0.45):
    """📝 A slab with a chunk missing — one corner broken away, edges jagged."""
    HalfW, HalfD = 0.5 * Width, 0.5 * Depth
    # Main slab minus a broken quadrant
    Loop = PolygonLoop([(-HalfW, -HalfD), (HalfW, -HalfD),
                        (HalfW, HalfD * BreakFraction),
                        (HalfW * BreakFraction, HalfD * BreakFraction),
                        (HalfW * BreakFraction, HalfD),
                        (-HalfW, HalfD)])
    Slab(Kit, Caption, Material, Centre, Width, Depth, Thickness, 0.016)

def RebarSpike(Kit, Caption, Spot, Length=0.350, Radius=0.012, Facing=(0.0, 0.0, 1.0)):
    """A piece of rebar sticking out of broken concrete."""
    Unit = Normalize(Facing)
    Barrel(Kit, Caption, Rebar, Spot, Unit, Radius, Length, Segments=10)

def TwistedPipe(Kit, Caption, Points, Radius=0.016, Material=Rebar):
    """A length of bent pipe, a few segments — debris from collapsed services."""
    Kit.Pipe(Caption, Material, Points, Radius, Segments=8)

def DebrisCluster(Kit, Caption, Centre, Count=8, Scale_=1.0):
    """A cluster of broken slabs, pipes and rebar around Centre."""
    for Index in range(Count):
        Angle = 2.0 * math.pi * Index / Count
        Offset = (Scale_ * 0.6 * math.cos(Angle), Scale_ * 0.6 * math.sin(Angle), 0.0)
        Spot = Add(Centre, Offset)
        FracturedSlab(Kit, '%s.Slab%d' % (Caption, Index + 1), Concrete, Spot,
                      Scale_ * 0.45, Scale_ * 0.35, Scale_ * 0.10,
                      BreakFraction=0.3 + 0.3 * (Index % 3) / 3.0)
        RebarSpike(Kit, '%s.Rebar%d' % (Caption, Index + 1),
                   Add(Spot, (0.0, 0.0, 0.050)),
                   Length=Scale_ * 0.25, Radius=0.010)
        TwistedPipe(Kit, '%s.Pipe%d' % (Caption, Index + 1),
                    [Spot, Add(Spot, (Scale_ * 0.20, Scale_ * 0.15, Scale_ * 0.080)),
                     Add(Spot, (Scale_ * 0.40, Scale_ * 0.05, Scale_ * 0.180))],
                    Radius=Scale_ * 0.014)

#----------------------------------------------------------------------------------------------------------------------
#                                             PART 1 — FRACTURED BUILDING
#----------------------------------------------------------------------------------------------------------------------

def BuildFracturedBuilding():
    """📝 A mid-rise building, half destroyed: floors missing on one side, facade panels gone,
       rebar through broken edges, a shattered corner, and a leaning upper block.

       Scale: ~12 m wide, ~16 m deep, ~28 m tall. The broken half reads as a checkpoint barrier
       — the runner must pass through the gap between the two halves or around the rubble.
    """
    Kit = Part(
        'FracturedBuilding',
        'Fractured War Building',
        'Mid-rise building, half destroyed · missing floors on one side · facade panels gone · '
        'rebar through broken edges · shattered corner · leaning upper block · ~28 m tall',
        'War-torn city environment: a building destroyed by combat, its broken side forming '
        'part of the checkpoint barrier the runner must pass.')

    Width = Kit.Parameter('Building.Width', 12.000, 8.000, 18.000,
                          'building width, metres')
    Depth = Kit.Parameter('Building.Depth', 16.000, 10.000, 24.000,
                          'building depth, metres')
    Height = Kit.Parameter('Building.Height', 28.000, 20.000, 40.000,
                           'building height, metres')
    Storeys = 7

    StoreyH = Height.Current / Storeys
    HalfW, HalfD = 0.5 * Width.Current, 0.5 * Depth.Current

    #-- main mass: intact half on the left, fractured half on the right --------------------
    with Kit.On(None):
        # Intact left half: solid casting, full height
        Casting(Kit, 'Mass.Intact', Concrete,
                (-HalfW * 0.25, 0.0, 0.0),
                (-HalfW * 0.25, 0.0, Height.Current),
                (HalfW * 0.5, Depth.Current * 0.45),
                (HalfW * 0.35, Depth.Current * 0.40),
                0.060, (1.0, 0.0, 0.0))
        # Fractured right half: lower storeys intact, upper storeys missing floor plates
        Casting(Kit, 'Mass.Fractured.Base', Concrete,
                (HalfW * 0.25, 0.0, 0.0),
                (HalfW * 0.25, 0.0, StoreyH * 3.0),
                (HalfW * 0.5, Depth.Current * 0.45),
                (HalfW * 0.35, Depth.Current * 0.40),
                0.060, (1.0, 0.0, 0.0))
        # Upper fractured block: leaning, separated from the base
        Lean = 0.18
        Casting(Kit, 'Mass.Fractured.Top', Concrete,
                (HalfW * 0.45 + Lean, 0.0, StoreyH * 3.0),
                (HalfW * 0.45 + Lean * 1.5, 0.0, Height.Current),
                (HalfW * 0.45, Depth.Current * 0.45),
                (HalfW * 0.30, Depth.Current * 0.40),
                0.060, (1.0, 0.0, 0.0))
        #-- floor slabs on the fractured side: only storeys 1-3 remain ---------------------
        for Storey in range(3):
            Z = Storey * StoreyH
            Slab(Kit, 'Floor%d' % (Storey + 1), Concrete,
                 (HalfW * 0.35, 0.0, Z + StoreyH - 0.080),
                 Width.Current * 0.45, Depth.Current * 0.40, 0.180, 0.010)
        #-- facade panels missing: open bays on the fractured side ------------------------
        for Storey in range(3, Storeys):
            Z = Storey * StoreyH
            # Empty bay — a void where the facade used to be
            Slab(Kit, 'Bay.Sill%d' % (Storey + 1), Rebar,
                 (HalfW * 0.40, Depth.Current * 0.15, Z + 0.100),
                 Width.Current * 0.30, 0.120, 0.060, 0.008)
            Slab(Kit, 'Bay.Lintel%d' % (Storey + 1), Rebar,
                 (HalfW * 0.40, Depth.Current * 0.15, Z + StoreyH - 0.100),
                 Width.Current * 0.30, 0.120, 0.060, 0.008)
            # Rebar through the opening
            for Index in range(3):
                RebarSpike(Kit, 'Bay.Rebar%d.%d' % (Storey + 1, Index + 1),
                           (HalfW * 0.40 + Index * 0.080, Depth.Current * 0.20,
                            Z + StoreyH * 0.5),
                           Length=StoreyH * 0.55, Radius=0.018,
                           Facing=(0.0, 0.0, 1.0))
        #-- shattered corner: the front-right corner blown out ----------------------------
        CornerZ = StoreyH * 2.5
        Slab(Kit, 'Corner.Rubble', Concrete,
             (HalfW * 0.30, Depth.Current * 0.35, CornerZ),
             Width.Current * 0.25, Depth.Current * 0.20, StoreyH * 1.5, 0.020)
        for Index in range(6):
            RebarSpike(Kit, 'Corner.Rebar%d' % (Index + 1),
                       (HalfW * 0.35 + Index * 0.030, Depth.Current * 0.40,
                        CornerZ + Index * 0.25),
                       Length=0.400, Radius=0.016, Facing=(0.0, 1.0, 0.0))
        #-- hanging conduits and cables from the fractured floors -------------------------
        for Storey in range(3, Storeys):
            Z = Storey * StoreyH
            Conduit(Kit, 'Hanging.Wire%d' % (Storey + 1),
                    [(HalfW * 0.35, Depth.Current * 0.25, Z + StoreyH * 0.3),
                     (HalfW * 0.20, Depth.Current * 0.10, Z + StoreyH * 0.7),
                     (HalfW * 0.05, Depth.Current * 0.05, Z + StoreyH * 0.5)],
                    0.012, Rings=3, Material=Cable)

    #-- weld groups -----------------------------------------------------------------------
    Kit.Weld('Mass', 'Mass.Intact', 'Mass.Fractured.Base', 'Mass.Fractured.Top')
    for Storey in range(3):
        Kit.Weld('Floor%d' % (Storey + 1), 'Floor%d.*' % (Storey + 1))
    Kit.Weld('Corner', 'Corner.Rubble', 'Corner.Rebar*')

    return Kit


#----------------------------------------------------------------------------------------------------------------------
#                                             PART 2 — OVERTURNED CAR
#----------------------------------------------------------------------------------------------------------------------

def BuildOverturnedCar():
    """📝 A car on its roof: wheels in the air, underbody exposed, rusted plate,
       shattered windshield, missing doors. ~4.5 m long, ~1.8 m wide.

       Debris obstacle: the runner must weave around or under it. The underbody
       (exhaust, fuel tank, differential) reads as destroyed hardware.
    """
    Kit = Part(
        'OverturnedCar',
        'Rusted Overturned Car',
        'Car on its roof · wheels in the air · underbody exposed · rusted plate · '
        'shattered windshield · missing doors · ~4.5 m long',
        'Rusted road debris: an overturned car the runner must pass on the checkpoint route.')

    Length = Kit.Parameter('Car.Length', 4.500, 3.600, 5.600,
                           'car length, metres')
    Width = Kit.Parameter('Car.Width', 1.800, 1.400, 2.200,
                          'car width, metres')
    Height = Kit.Parameter('Car.Height', 1.400, 1.100, 1.800,
                           'car height, metres')

    HalfL, HalfW, HalfH = 0.5 * Length.Current, 0.5 * Width.Current, 0.5 * Height.Current
    WheelR = 0.340
    FloorZ = 0.280          # keep the lowest solid exactly on Z = 0

    #-- chassis: on its roof, underbody facing up ----------------------------------------
    Casting(Kit, 'Chassis', Rust,
            (-HalfL, -HalfW, FloorZ),
            (HalfL, -HalfW, 0.120 + FloorZ),
            (HalfW * 0.8, HalfH * 0.8),
            (HalfW * 0.6, HalfH * 0.6),
            0.040, (0.0, 1.0, 0.0),
            Waist=(0.45, HalfW * 0.5, HalfH * 0.5))
    #-- underbody hardware: exhaust, fuel tank, differential -----------------------------
    Barrel(Kit, 'Exhaust', Scorch,
           (-HalfL + 0.400, 0.0, 0.180 + FloorZ), (1.0, 0.0, 0.0), 0.055, Length.Current * 0.75,
           Segments=14)
    Slab(Kit, 'FuelTank', Scorch,
         (-HalfL + 0.900, -0.420, 0.220 + FloorZ),
         0.550, 0.300, 0.160, 0.012)
    Casting(Kit, 'Differential', Scorch,
            (0.0, -0.200, 0.200 + FloorZ),
            (0.0, -0.200, 0.340 + FloorZ),
            (0.220, 0.180), (0.140, 0.140),
            0.024, (0.0, 1.0, 0.0))
    #-- roof (now on the ground): passenger cell inverted --------------------------------
    Casting(Kit, 'Roof', Scorch,
            (-HalfL * 0.55, -HalfW * 0.55, 0.120 + FloorZ),
            (HalfL * 0.55, -HalfW * 0.55, 0.120 + Height.Current * 0.55 + FloorZ),
            (HalfW * 0.50, HalfH * 0.45),
            (HalfW * 0.40, HalfH * 0.40),
            0.036, (1.0, 0.0, 0.0))
    #-- shattered windshield: glass shards in the frame ----------------------------------
    for Index in range(4):
        Slab(Kit, 'Windshield.Shard%d' % (Index + 1), Glass,
             (-HalfL * 0.30 + Index * 0.180, -HalfW * 0.520,
              0.120 + Height.Current * 0.40 + Index * 0.020 + FloorZ),
             0.140, 0.020, 0.006, 0.002)
    #-- wheels: four, in the air, rusted and flat ----------------------------------------
    for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
        for End, X in (('Front', -HalfL + 0.850), ('Rear', HalfL - 0.850)):
            Wheel = 'Wheel%s%s' % (Side[:1], End[:1])
            # tyre
            Barrel(Kit, Wheel, Rubber,
                   (X, Sign * (HalfW + 0.050), 0.750 + FloorZ),
                   (0.0, 1.0, 0.0), WheelR, 0.220, Segments=20)
            # rim
            Barrel(Kit, Wheel + '.Rim', Scorch,
                   (X, Sign * (HalfW + 0.050), 0.750 + FloorZ),
                   (0.0, 1.0, 0.0), WheelR * 0.62, 0.200,
                   Bore=WheelR * 0.30, Segments=16)
            # hub
            Barrel(Kit, Wheel + '.Hub', Plate,
                   (X, Sign * (HalfW + 0.050), 0.750 + FloorZ),
                   (0.0, 1.0, 0.0), WheelR * 0.28, 0.180, Segments=12)
    #-- doors: missing, one hanging by hinges --------------------------------------------
    Slab(Kit, 'Door.Hanging', Rust,
         (HalfL * 0.25, HalfW + 0.020, 0.200 + FloorZ),
         0.040, Width.Current * 0.45, Height.Current * 0.45, 0.008)
    Barrel(Kit, 'Door.Hinge', Scorch,
           (HalfL * 0.25, HalfW + 0.040, 0.420 + FloorZ), (0.0, 0.0, 1.0), 0.018, 0.100, Segments=10)
    #-- debris on the car: broken glass, rust flakes -------------------------------------
    for Index in range(6):
        Angle = math.radians(60.0 * Index)
        Spot = (HalfL * 0.20 * math.cos(Angle), HalfW * 0.40 * math.sin(Angle),
                0.120 + Height.Current * 0.55 + 0.030 + FloorZ)
        Slab(Kit, 'Roof.Debris%d' % (Index + 1), Concrete, Spot,
             0.120, 0.080, 0.020, 0.004)

    #-- weld groups -----------------------------------------------------------------------
    Kit.Weld('Chassis', 'Chassis.*', 'Exhaust', 'FuelTank', 'Differential')
    Kit.Weld('Roof', 'Roof.*', 'Windshield.Shard*', 'Roof.Debris*')
    for Side in ('L', 'R'):
        for End in ('F', 'R'):
            Kit.Weld('Wheel%s%s' % (Side, End),
                     'Wheel%s%s.*' % (Side, End))

    return Kit


#----------------------------------------------------------------------------------------------------------------------
#                                             PART 3 — DEBRIS FIELD
#----------------------------------------------------------------------------------------------------------------------

def BuildDebrisField():
    """📝 A field of rubble between buildings: broken slabs, beams, twisted pipe,
       rebar spikes and burnt rubble. ~10 m across.

       The field is a runner obstacle: individual pieces are spaced so the player
       can weave through, but the density forces a chosen line past the mecha.
    """
    Kit = Part(
        'DebrisField',
        'War Debris Field',
        'Rubble field · broken slabs · beams · twisted pipe · rebar spikes · '
        '~10 m across · spaced for a runner to weave through',
        'Debris between city buildings: a rubble field the runner must thread.')

    Width = Kit.Parameter('Field.Width', 10.000, 6.000, 16.000,
                          'field width, metres')
    Depth = Kit.Parameter('Field.Depth', 8.000, 4.000, 12.000,
                          'field depth, metres')

    HalfW, HalfD = 0.5 * Width.Current, 0.5 * Depth.Current
    FloorZ = 0.205          # keep rubble sitting on Z = 0

    #-- broken slabs --------------------------------------------------------------
    for Index in range(14):
        X = -HalfW + Width.Current * (Index + 0.5) / 14.0
        Y = -HalfD + Depth.Current * ((Index * 3) % 7 + 0.5) / 7.0
        FracturedSlab(Kit, 'Slab%d' % (Index + 1), Concrete,
                      (X, Y, FloorZ),
                      0.35 + 0.45 * (Index % 4) / 3.0,
                      0.25 + 0.35 * (Index % 3) / 2.0,
                      0.080 + 0.120 * (Index % 5) / 4.0,
                      BreakFraction=0.25 + 0.5 * (Index % 3) / 2.0)
    #-- beams: twisted steel sections ---------------------------------------------
    for Index in range(10):
        X = -HalfW + Width.Current * (Index + 0.3) / 10.0
        Y = -HalfD + Depth.Current * ((Index * 2) % 6 + 0.3) / 6.0
        Angle = math.radians(45.0 * (Index % 8))
        Beam(Kit, 'Beam%d' % (Index + 1), Rust,
             (X, Y, 0.020 + FloorZ),
             (math.cos(Angle), math.sin(Angle), 0.0),
             1.2 + 0.8 * (Index % 3), 0.100, 0.070, 0.012, 0.008)
    #-- twisted pipe --------------------------------------------------------------
    for Index in range(8):
        X = -HalfW + Width.Current * (Index + 0.5) / 8.0
        Y = -HalfD + Depth.Current * ((Index * 5) % 5 + 0.5) / 5.0
        TwistedPipe(Kit, 'Pipe%d' % (Index + 1),
                    [(X, Y, 0.020 + FloorZ),
                     (X + 0.30 * math.cos(Index), Y + 0.30 * math.sin(Index), 0.200 + FloorZ),
                     (X + 0.55 * math.cos(Index * 1.3), Y + 0.55 * math.sin(Index * 1.3), 0.420 + FloorZ)],
                    Radius=0.018)
    #-- rebar spikes --------------------------------------------------------------
    for Index in range(16):
        X = -HalfW + Width.Current * (Index + 0.25) / 16.0
        Y = -HalfD + Depth.Current * ((Index * 7) % 4 + 0.25) / 4.0
        RebarSpike(Kit, 'Rebar%d' % (Index + 1),
                   (X, Y, 0.020 + FloorZ),
                   Length=0.25 + 0.35 * (Index % 5) / 4.0,
                   Radius=0.010 + 0.008 * (Index % 3) / 2.0,
                   Facing=(math.cos(math.radians(30.0 * Index)),
                           math.sin(math.radians(30.0 * Index)), 1.0))
    #-- burnt rubble lumps --------------------------------------------------------
    for Index in range(12):
        X = -HalfW + Width.Current * (Index + 0.4) / 12.0
        Y = -HalfD + Depth.Current * ((Index * 3) % 5 + 0.4) / 5.0
        Slab(Kit, 'Rubble%d' % (Index + 1), Scorch,
             (X, Y, 0.010 + FloorZ),
             0.20 + 0.30 * (Index % 4) / 3.0,
             0.15 + 0.25 * (Index % 3) / 2.0,
             0.060 + 0.100 * (Index % 4) / 3.0,
             0.010)

    #-- weld groups -----------------------------------------------------------------
    for Index in range(1, 15):
        Kit.Weld('Slab%d' % Index, 'Slab%d.*' % Index)
    for Index in range(1, 11):
        Kit.Weld('Beam%d' % Index, 'Beam%d.*' % Index)
    for Index in range(1, 9):
        Kit.Weld('Pipe%d' % Index, 'Pipe%d.*' % Index)

    return Kit


#----------------------------------------------------------------------------------------------------------------------
#                                                REGISTER BUILDERS
#----------------------------------------------------------------------------------------------------------------------

def BuildFracturedBuildingPart():
    return BuildFracturedBuilding()


def BuildOverturnedCarPart():
    return BuildOverturnedCar()


def BuildDebrisFieldPart():
    return BuildDebrisField()
