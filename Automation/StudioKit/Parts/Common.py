#==========================================================================================================================================
#                                                            COMMON.PY
#==========================================================================================================================================
# 🧩 Sub-assemblies shared across the kit: light stands, grip heads, knobs, castors, hinges and rigging hardware.

import math

from Assembly import CircleLoop, RoundedRectangle, TaperProfile
from Geometry import ArcTo, Cross, FloorFrame, Frame, FrameAt, LineTo, PolygonLoop, RoundCorners


def Lathe(Points):
    """A revolve profile from (radius, height) pairs, closed back to the first pair."""
    return PolygonLoop([(float(Radius), float(Height)) for Radius, Height in Points])


def RoundedLathe(Points, Radius, Skip=()):
    return RoundCorners([(float(R), float(H)) for R, H in Points], Radius, Skip)


#------------------------------------------------------------------------------------------------------------------------
#                                                      JOINT VOCABULARY
#------------------------------------------------------------------------------------------------------------------------
# 📝 Parts of a real machine are not butted together — a shaft entering a face carries a cast fillet, a tube end is
#    chamfered, a collar is bored to wrap its shaft rather than pass through it, and anything that pivots does so on
#    a clevis and a pin. These five helpers are the whole joint grammar the kit uses.

def FilletRing(Target, Caption, Origin, Axis, ShaftRadius, Radius, Material='AnodizedBlack', Segments=24):
    """📝 Concave blend where a shaft meets a flat face. Sweeps a quarter arc from the shaft wall down to the face,
       so the junction reads as cast or welded instead of glued on."""
    Carrier = FrameAt(Origin, Axis)
    Loop = [
        LineTo((ShaftRadius + Radius, 0.0)),
        ArcTo((ShaftRadius + Radius, Radius), (ShaftRadius, Radius), True),
        LineTo((ShaftRadius, 0.0)),
    ]
    Target.Revolve(Caption, Material, Carrier, Loop, Segments, ArcSegments=7)


def ChamferRing(Target, Caption, Origin, Axis, Radius, Size, Material='AnodizedBlack', Segments=24, Inner=None):
    """A 45° lead-in at the mouth of a tube — the ring you see on every truss chord and stand riser."""
    Bore = Radius - Size * 1.6 if Inner is None else Inner
    Carrier = FrameAt(Origin, Axis)
    Target.Revolve(Caption, Material, Carrier, Lathe([
        (Bore, 0.0), (Radius - Size, 0.0), (Radius, Size), (Radius, Size + 0.0012),
        (Bore, Size + 0.0012)]), Segments)


def Sleeve(Target, Caption, Origin, Axis, Bore, Radius, Length, Material='SatinAluminium',
           Chamfer=0.0015, Segments=22):
    """📝 A collar bored to its shaft. Use this wherever a ring sits on a tube — a solid cylinder in the same place
       interpenetrates the tube and shows as a seam through the wall."""
    Target.Revolve(Caption, Material, FrameAt(Origin, Axis), Lathe([
        (Bore, 0.0),
        (Radius - Chamfer, 0.0), (Radius, Chamfer),
        (Radius, Length - Chamfer), (Radius - Chamfer, Length),
        (Bore, Length)]), Segments)


def Clevis(Target, Caption, Origin, Axis, Pivot, Reach, HalfGap, Thickness, Radius,
           Material='AnodizedBlack', PinMaterial='BrushedSteel'):
    """📝 A real pivot: two parallel ears straddling a gap, each with a rounded nose, and the pin through both.
       `Axis` is the ear plane's normal — the direction the pin runs."""
    # Carrier +z runs along the pin, +x along the reach: the ears straddle the gap across the pin, never across
    # the reach. (Getting these two the wrong way round stacks the ears on top of each other.)
    Carrier = FrameAt(Origin, Axis, Pivot)
    for Side, Sign in (('Near', -1.0), ('Far', 1.0)):
        Base = Carrier.Place((0.0, 0.0, Sign * HalfGap - (Thickness if Sign < 0 else 0.0)))
        Target.Profile('%s.%sEar' % (Caption, Side), Material,
                       FrameAt(Base, Carrier.Direct((0.0, 0.0, 1.0)), Carrier.Direct((1.0, 0.0, 0.0))),
                       RoundCorners([(-Radius, -Radius), (Reach, -Radius), (Reach, Radius), (-Radius, Radius)],
                                    Radius * 0.92, Skip=(1, 2)),
                       Thickness)
    Target.Cylinder('%s.Pin' % Caption, PinMaterial,
                    FrameAt(Carrier.Place((0.0, 0.0, -HalfGap - Thickness - 0.0015)), Carrier.Direct((0.0, 0.0, 1.0))),
                    Radius * 0.40, 2.0 * (HalfGap + Thickness) + 0.003, Segments=14)
    for Sign in (-1.0, 1.0):
        Target.Revolve('%s.PinHead%s' % (Caption, 'A' if Sign < 0 else 'B'), PinMaterial,
                       FrameAt(Carrier.Place((0.0, 0.0, Sign * (HalfGap + Thickness + 0.0015))),
                               Carrier.Direct((0.0, 0.0, Sign))),
                       Lathe([(0.0, 0.0), (Radius * 0.58, 0.0), (Radius * 0.58, 0.0035), (0.0, 0.0035)]), 14)


def Gusset(Target, Caption, Origin, Along, Up, Run, Rise, Thickness, Material='AnodizedBlack'):
    """A triangular stiffening web in the corner between two members."""
    Target.Profile(Caption, Material, FrameAt(Origin, Cross(Along, Up), Along),
                   RoundCorners([(0.0, 0.0), (Run, 0.0), (0.0, Rise)], min(Run, Rise) * 0.22, Skip=(0,)),
                   Thickness, Start=-0.5 * Thickness)


#------------------------------------------------------------------------------------------------------------------------
#                                                        HARDWARE
#------------------------------------------------------------------------------------------------------------------------

def Knob(Target, Caption, Origin, Radius=0.016, Height=0.014, Axis=(0.0, 0.0, 1.0),
         Material='AnodizedBlack', Flutes=8, Stem=0.0):
    """📝 A knurled adjustment knob: a chamfered disc plus radial grip flutes, the single most repeated detail on
       camera support hardware."""
    Carrier = FrameAt(Origin, Axis)
    Target.Revolve(Caption, Material, Carrier, RoundedLathe(
        [(0.0, 0.0), (Radius, 0.0), (Radius, Height), (0.0, Height)], 0.0035, Skip=(0, 3)), 24)
    for Step in range(Flutes):
        Angle = 2.0 * math.pi * Step / Flutes
        Spot = Carrier.Place((Radius * 0.96 * math.cos(Angle), Radius * 0.96 * math.sin(Angle), 0.0015))
        Target.Cylinder('%s.Flute%d' % (Caption, Step + 1), Material,
                        FrameAt(Spot, Axis), Radius * 0.14, Height - 0.003, Segments=8)
    if Stem > 0.0:
        Target.Cylinder('%s.Stem' % Caption, 'BrushedSteel',
                        FrameAt(Carrier.Place((0.0, 0.0, -Stem)), Axis), Radius * 0.30, Stem, Segments=12)


def Knurl(Target, Caption, Origin, Axis, Radius, Length, Count=28, Depth=0.0012,
          Material='AnodizedBlack', Start=0.0):
    """📝 A knurled grip band: the barrel plus a radial array of fine ridges. One array modifier in the document,
       so the ridge count stays a live slider rather than 28 copied bodies."""
    Carrier = FrameAt(Origin, Axis)
    Target.Revolve('%s.Band' % Caption, Material, Carrier, Lathe([
        (0.0, Start), (Radius, Start), (Radius, Start + Length), (0.0, Start + Length)]), max(24, Count))
    Ridge = Target.Cylinder('%s.Ridge' % Caption, Material,
                            FrameAt(Carrier.Place((Radius, 0.0, Start + 0.0015)), Axis),
                            Depth * 1.5, Length - 0.003, Segments=6)
    Target.Radial(Ridge, Count, Origin, Axis)


def ThumbScrew(Target, Caption, Origin, Axis=(0.0, 0.0, 1.0), Radius=0.010, Material='BrushedSteel'):
    Carrier = FrameAt(Origin, Axis)
    Target.Revolve(Caption, Material, Carrier, Lathe(
        [(0.0, 0.0), (Radius, 0.002), (Radius, 0.008), (Radius * 0.45, 0.010), (Radius * 0.45, 0.022), (0.0, 0.022)]), 18)


def GripHead(Target, Caption, Origin, Axis=(0.0, 0.0, 1.0), Radius=0.034, Material='AnodizedBlack',
             Stem=0.0, StemAxis=(0.0, 0.0, -1.0), StemRadius=0.0):
    """The cast grip head of a C-stand: a knuckle disc, the hub boss and its tightening handle. `Stem` drops a
       spigot out of the knuckle along `StemAxis` — without it the head has nothing to hold on to."""
    Carrier = FrameAt(Origin, Axis)
    if Stem > 0.0:
        Target.Cylinder('%s.Stem' % Caption, 'PolishedChrome',
                        FrameAt(Origin, StemAxis), StemRadius or Radius * 0.42, Stem, Segments=18)
    Target.Revolve('%s.Knuckle' % Caption, Material, Carrier, RoundedLathe(
        [(0.0, -0.014), (Radius, -0.014), (Radius, 0.014), (0.0, 0.014)], 0.005, Skip=(0, 3)), 28)
    Target.Cylinder('%s.Boss' % Caption, Material,
                    FrameAt(Carrier.Place((0.0, 0.0, 0.014)), Axis), Radius * 0.42, 0.012, Segments=20)
    Knob(Target, '%s.Handle' % Caption, Carrier.Place((0.0, 0.0, 0.026)), 0.017, 0.013, Axis, 'AnodizedBlack', 10)


def Castor(Target, Caption, Origin, Radius=0.051, Width=0.030):
    """Braked cart castor: a swivel yoke, the fork and a rubber tyre on an alloy hub."""
    Target.Cylinder('%s.Swivel' % Caption, 'BrushedSteel',
                    FloorFrame((Origin[0], Origin[1], Origin[2] + 2.0 * Radius)), 0.026, 0.020, Segments=18)
    Target.Block('%s.Fork' % Caption, 'AnodizedBlack',
                 FloorFrame((Origin[0], Origin[1], Origin[2] + Radius * 0.9)), 0.052, Width + 0.024,
                 Radius * 1.1 + 0.004, 0.008)
    Axle = FrameAt((Origin[0], Origin[1] - Width * 0.5, Origin[2] + Radius), (0.0, 1.0, 0.0))
    Target.Revolve('%s.Tyre' % Caption, 'GripRubber', Axle, RoundedLathe(
        [(0.0, 0.0), (Radius, 0.0), (Radius, Width), (0.0, Width)], 0.006, Skip=(0, 3)), 26)
    Target.Cylinder('%s.Hub' % Caption, 'SatinAluminium', Axle, Radius * 0.52, Width + 0.004, Start=-0.002, Segments=20)


def LevellingFoot(Target, Caption, Origin, Radius=0.028):
    Target.Revolve(Caption, 'GripRubber', FloorFrame(Origin), RoundedLathe(
        [(0.0, 0.0), (Radius, 0.004), (Radius * 0.72, 0.022), (0.0, 0.022)], 0.004, Skip=(0, 3)), 20)


def RubberFoot(Target, Caption, Origin, Radius=0.021, Height=0.034, Bore=0.0):
    """Tripod leg foot: a rubber cup with a retractable spike boss. `Bore` opens the socket the leg sits in."""
    Target.Revolve(Caption, 'GripRubber', FloorFrame(Origin), RoundedLathe(
        [(Bore, 0.0), (Radius, 0.006), (Radius * 0.80, Height), (Bore, Height)], 0.005, Skip=(0, 3)), 20)


def BowlAdapter(Target, Caption, Origin, Radius=0.050, Material='AnodizedBlack', Bore=0.016):
    """📝 A 100 mm levelling bowl — the standard interface between every tripod, slider and dolly in the kit.
       Bored through, so the clamp stem passes down the hole instead of through solid metal."""
    Carrier = FloorFrame(Origin)
    Target.Revolve(Caption, Material, Carrier, Lathe([
        (Bore, 0.0), (Radius + 0.014, 0.0), (Radius + 0.014, 0.012), (Radius, 0.012),
        (Radius * 0.62, -0.020), (Bore, -0.020)]), 36)


#------------------------------------------------------------------------------------------------------------------------
#                                                      LIGHT STAND
#------------------------------------------------------------------------------------------------------------------------

def LightStand(Target, Caption, Origin, Height=1.95, Legs=3, LegReach=0.46, Risers=2,
               BaseRadius=0.021, Material='AnodizedBlack', Turtle=False):
    """📝 Three-riser aluminium stand: a folding leg set, telescoping chrome risers with collar clamps and the
       16 mm spigot every head in the kit drops onto. Returns the spigot top in world coordinates."""
    Hub = (Origin[0], Origin[1], Origin[2] + 0.085)
    Target.Cylinder('%s.Collar' % Caption, Material, FloorFrame(Hub), BaseRadius + 0.010, 0.052, Segments=22)
    for Step in range(Legs):
        Angle = 2.0 * math.pi * Step / Legs + (math.pi / Legs if Turtle else 0.0)
        Toe = (Origin[0] + LegReach * math.cos(Angle), Origin[1] + LegReach * math.sin(Angle), Origin[2] + 0.014)
        Target.Pipe('%s.Leg%d' % (Caption, Step + 1), Material,
                    [(Hub[0], Hub[1], Hub[2] + 0.030), Toe], 0.0085, 10)
        Target.Pipe('%s.Brace%d' % (Caption, Step + 1), 'BrushedSteel',
                    [(Hub[0] + 0.030 * math.cos(Angle), Hub[1] + 0.030 * math.sin(Angle), Hub[2] + 0.086),
                     (Origin[0] + LegReach * 0.56 * math.cos(Angle), Origin[1] + LegReach * 0.56 * math.sin(Angle),
                      Origin[2] + 0.062)], 0.0048, 8)
        Target.Revolve('%s.Foot%d' % (Caption, Step + 1), 'GripRubber', FloorFrame((Toe[0], Toe[1], Origin[2])),
                       RoundedLathe([(0.0, 0.0), (0.017, 0.003), (0.014, 0.018), (0.0, 0.018)], 0.003, Skip=(0, 3)), 14)

    Travel = Height - 0.137
    Stage = Travel / max(1, Risers)
    Base = Origin[2] + 0.137
    Top = Origin[2] + Height
    for Step in range(Risers):
        Radius = BaseRadius - 0.0035 * Step
        Lift = Base + Stage * Step
        #-- the last section ends 58 mm down, leaving the spigot standing proud of it -----------------------------
        Reach = (Top - 0.058 - Lift) if Step == Risers - 1 else (Stage + 0.060)
        Target.Cylinder('%s.Riser%d' % (Caption, Step + 1), 'BrushedSteel' if Step else Material,
                        FloorFrame((Origin[0], Origin[1], Lift)), Radius, Reach, Segments=20)
        Clamp = (Lift + Reach - 0.030) if Step == Risers - 1 else (Lift + Stage + 0.010)
        #-- bored, so the collar grips the riser rather than running through it ---------------------------------
        Sleeve(Target, '%s.Clamp%d' % (Caption, Step + 1), (Origin[0], Origin[1], Clamp), (0.0, 0.0, 1.0),
               Radius - 0.0035 if Step + 1 < Risers else Radius, Radius + 0.009, 0.030, Material)
        Knob(Target, '%s.ClampKnob%d' % (Caption, Step + 1),
             (Origin[0] + Radius + 0.009, Origin[1], Clamp + 0.015), 0.013, 0.011, (1.0, 0.0, 0.0), Material, 8)

    Target.Cylinder('%s.Spigot' % Caption, 'BrushedSteel',
                    FloorFrame((Origin[0], Origin[1], Top - 0.070)), 0.008, 0.070, Segments=16)
    return (Origin[0], Origin[1], Top)


#------------------------------------------------------------------------------------------------------------------------
#                                                     LIGHT FITTINGS
#------------------------------------------------------------------------------------------------------------------------

def Yoke(Target, Caption, Centre, Span, Drop, Material='AnodizedBlack', Thickness=0.009, Width=0.032):
    """📝 The U-bracket a lighting head tilts in: two side arms, a saddle bar, the two tilt handles and the stand
       socket underneath. `Centre` is the tilt axis; the saddle sits `Drop` below it."""
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Arm = FrameAt((Centre[0], Centre[1] + Sign * Span * 0.5, Centre[2] - Drop), (0.0, Sign, 0.0), (0.0, 0.0, 1.0))
        Target.Profile('%s.%sArm' % (Caption, Side), Material, Arm, RoundCorners(
            [(-0.012, -Width * 0.5), (Drop, -Width * 0.5), (Drop, Width * 0.5), (-0.012, Width * 0.5)], 0.010),
            Thickness)
        Knob(Target, '%s.%sTilt' % (Caption, Side),
             (Centre[0], Centre[1] + Sign * (Span * 0.5 + Thickness), Centre[2]), 0.022, 0.016,
             (0.0, Sign, 0.0), Material, 10)
    Target.Block('%s.Saddle' % Caption, Material,
                 FloorFrame((Centre[0], Centre[1], Centre[2] - Drop - Thickness)),
                 Width, Span + 2.0 * Thickness, Thickness, 0.006)
    Target.Revolve('%s.Socket' % Caption, Material,
                   FloorFrame((Centre[0], Centre[1], Centre[2] - Drop - Thickness - 0.052)),
                   Lathe([(0.0, 0.0), (0.019, 0.0), (0.019, 0.052), (0.0, 0.052)]), 22)
    Knob(Target, '%s.SocketLock' % Caption, (Centre[0] + 0.019, Centre[1], Centre[2] - Drop - 0.038),
         0.012, 0.011, (1.0, 0.0, 0.0), Material, 8)


def BarnDoors(Target, Caption, Centre, Radius, Axis=(1.0, 0.0, 0.0), Material='MattPlastic',
              Leaf=0.20, Flare=0.42):
    """📝 Four hinged cutters on the front ring of a lighting head: two tall, two narrow, each flared out of the beam."""
    Forward = FrameAt(Centre, Axis)
    Target.Cylinder('%s.Ring' % Caption, 'AnodizedBlack', Forward, Radius + 0.018, 0.024,
                    Inner=Radius + 0.002, Segments=44)
    for Index in range(4):
        Angle = math.pi * 0.5 * Index
        Width = 1.00 if Index % 2 == 0 else 0.72
        Outward = (math.cos(Angle), math.sin(Angle))
        Hinge = Forward.Place((Radius * 1.02 * Outward[0], Radius * 1.02 * Outward[1], 0.022))
        LeafDirection = Forward.Direct((math.sin(Flare) * Outward[0], math.sin(Flare) * Outward[1], math.cos(Flare)))
        LeafSide = Forward.Direct((-Outward[1], Outward[0], 0.0))
        Panel = Frame(Hinge, LeafDirection, LeafSide, Cross(LeafDirection, LeafSide))
        HalfWidth = Radius * 0.96 * Width
        Target.Profile('%s.Leaf%d' % (Caption, Index + 1), Material, Panel, RoundCorners(
            [(0.0, -HalfWidth), (Leaf, -HalfWidth * 0.88), (Leaf, HalfWidth * 0.88), (0.0, HalfWidth)], 0.014),
            0.0013, Start=-0.0013)
        Rod = Forward.Place((Radius * 1.02 * Outward[0], Radius * 1.02 * Outward[1], 0.011))
        Target.Cylinder('%s.Hinge%d' % (Caption, Index + 1), 'BrushedSteel',
                        FrameAt((Rod[0] - LeafSide[0] * HalfWidth, Rod[1] - LeafSide[1] * HalfWidth,
                                 Rod[2] - LeafSide[2] * HalfWidth), LeafSide),
                        0.0046, 2.0 * HalfWidth, Segments=10)


def PowerCable(Target, Caption, Start, End, Sag=0.26, Radius=0.0062, Material='CableJacket', Steps=18):
    """A hanging mains tail — a catenary-ish droop between two points."""
    Points = []
    for Step in range(Steps + 1):
        Fraction = Step / Steps
        Droop = Sag * math.sin(math.pi * Fraction) * (0.6 + 0.4 * Fraction)
        Height = Start[2] + (End[2] - Start[2]) * Fraction - Droop
        Points.append((Start[0] + (End[0] - Start[0]) * Fraction,
                       Start[1] + (End[1] - Start[1]) * Fraction,
                       max(Height, Radius)))                                                 # rests on the floor
    Target.Pipe(Caption, Material, Points, Radius, 10)
