#==========================================================================================================================================
#                                                            COMMON.PY
#==========================================================================================================================================
# 🧩 Sub-assemblies shared across the kit: light stands, grip heads, knobs, castors, hinges and rigging hardware.

import math

from Assembly import CircleLoop, RoundedRectangle, TaperProfile
from Geometry import (ArcTo, CircleLoop, Cross, FloorFrame, Frame, FrameAt, LineTo, Normalize,
                      PolygonLoop, RoundCorners)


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
    Target.Weld('%s.Band' % Caption, '%s.Ridge' % Caption)


def RodClamp(Target, Caption, Spot, Length, Height, Spread, Bore, Rise=0.009, Drop=0.0085,
             Width=0.030, Material='AnodizedBlack', Sides=(-1.0, 1.0), Bridge=True, Round=0.005):
    """🧩 A rod clamp with a real bore, not a block parked on top of a rod.

       Every clamp in this kit used to be a solid loft with the rod running straight through it. From outside
       that looks right, which is exactly why it survived so long: nothing shows until you cut a section. Here
       the jaw is an extruded profile with a circular inner loop, so the rod passes through a hole."""
    for Sign in Sides:
        Side = 'Left' if Sign < 0.0 else 'Right'
        Outline = RoundCorners([(-0.5 * Width, -Drop), (0.5 * Width, -Drop),
                                (0.5 * Width, Rise), (-0.5 * Width, Rise)], Round)
        Target.Profile('%s.Jaw%s' % (Caption, Side), Material,
                       FrameAt((Spot - 0.5 * Length, Sign * Spread, Height), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)),
                       Outline, Length, Inner=CircleLoop(Bore, 20))
    if Bridge and len(Sides) > 1:
        #-- a strap between the two bores, stopping short of both and sitting below the rod centreline, so it
        #   joins the jaws without eating either rod or the glass above them --------------------------------
        Target.Block('%s.Bridge' % Caption, Material, FloorFrame((Spot, 0.0, Height - Drop + 0.002)),
                     Length, 2.0 * (Spread - Bore - 0.0015), max(0.004, Drop - 0.003), Round)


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
    Target.Weld('%s.Knuckle' % Caption, '%s.Boss' % Caption, '%s.Stem' % Caption)


def Castor(Target, Caption, Origin, Radius=0.051, Width=0.030):
    """Braked cart castor: a swivel yoke, the fork and a rubber tyre on an alloy hub."""
    Target.Cylinder('%s.Swivel' % Caption, 'BrushedSteel',
                    FloorFrame((Origin[0], Origin[1], Origin[2] + 2.0 * Radius)), 0.026, 0.020, Segments=18)
    #-- a real fork: a crown and two cheeks, with the wheel turning in the gap between them --------------------
    #-- the crown clears the top of the tyre; at 1.46 R it was cutting through the wheel ------------------
    Target.Block('%s.ForkCrown' % Caption, 'AnodizedBlack',
                 FloorFrame((Origin[0], Origin[1], Origin[2] + 2.0 * Radius)), 0.052, Width + 0.030,
                 0.016, 0.008)
    for Side, Sign in (('Near', -1.0), ('Far', 1.0)):
        Target.Block('%s.Fork%s' % (Caption, Side), 'AnodizedBlack',
                     FloorFrame((Origin[0], Origin[1] + Sign * (Width * 0.5 + 0.008),
                                 Origin[2] + Radius * 0.42)), 0.044, 0.010, Radius * 1.58 + 0.004, 0.006)
    Axle = FrameAt((Origin[0], Origin[1] - Width * 0.5, Origin[2] + Radius), (0.0, 1.0, 0.0))
    #-- a tyre is a tread band round a hub, not a solid disc with the hub buried in it -------------------
    Target.Revolve('%s.Tyre' % Caption, 'GripRubber', Axle, RoundedLathe(
        [(Radius * 0.52, 0.0), (Radius, 0.0), (Radius, Width), (Radius * 0.52, Width)], 0.006,
        Skip=(0, 3)), 26)
    Target.Cylinder('%s.Hub' % Caption, 'SatinAluminium', Axle, Radius * 0.52, Width,
                    Inner=0.0058, Segments=20)
    Target.Cylinder('%s.Axle' % Caption, 'BrushedSteel',
                    FrameAt((Origin[0], Origin[1] - Width * 0.5 - 0.012, Origin[2] + Radius), (0.0, 1.0, 0.0)),
                    0.0052, Width + 0.024, Segments=12)
    Target.Weld('%s.Swivel' % Caption, '%s.ForkCrown' % Caption,
                '%s.ForkNear' % Caption, '%s.ForkFar' % Caption, '%s.Axle' % Caption)
    Target.Weld('%s.Tyre' % Caption, '%s.Hub' % Caption)                    # tread bonded to the hub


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

def PinnedJoint(Target, Caption, Centre, Pin, Reach, Blade=0.030, Ear=0.013, Thickness=0.0045,
                HalfGap=0.0055, PinRadius=0.0038, Material='AnodizedBlack',
                PinMaterial='BrushedSteel', Ears=2, Root=0.014):
    """📝 A joint that is actually a joint: bored ears on the fixed side, a bored blade on the moving side
       sitting in the gap between them, and a pin through all three.

       This replaces the temptation to weld a leg straight into a collar. A weld says "one piece of metal",
       so the auditor stops looking — and the render shows a tube vanishing into a drum with nothing holding
       it. Nothing in this kit that folds, tilts or swings may be welded to what it moves against.

       `Pin` is the pivot direction, `Reach` the direction the moving part runs from the pivot. Returns the
       world point at the blade tip: where the leg or brace it carries should start."""
    Carrier = FrameAt(Centre, Pin, Reach)
    Bore = CircleLoop(PinRadius + 0.0004, 14)
    Sides = (('Near', -1.0), ('Far', 1.0))[:1] if Ears < 2 else (('Near', -1.0), ('Far', 1.0))
    for Side, Sign in Sides:
        Start = HalfGap if Sign > 0.0 else -(HalfGap + Thickness)
        Target.Profile('%s.Ear%s' % (Caption, Side), Material, Carrier, RoundCorners(
            [(-Root, -Ear), (Ear, -Ear), (Ear, Ear), (-Root, Ear)], Ear * 0.95, Skip=(0, 3)),
            Start + Thickness, Start=Start, Inner=Bore)
    Target.Profile('%s.Blade' % Caption, Material, Carrier, RoundCorners(
        [(-Ear, -Ear), (Blade, -Ear * 0.72), (Blade, Ear * 0.72), (-Ear, Ear)], Ear * 0.95, Skip=(1, 2)),
        HalfGap - 0.0004, Start=-(HalfGap - 0.0004), Inner=Bore)
    Span = HalfGap + Thickness + 0.0022
    Target.Cylinder('%s.Pin' % Caption, PinMaterial,
                    FrameAt(Carrier.Place((0.0, 0.0, -Span)), Carrier.Direct((0.0, 0.0, 1.0))),
                    PinRadius, 2.0 * Span, Segments=14)
    for Tag, Sign in (('A', -1.0), ('B', 1.0))[:len(Sides) if Ears < 2 else 2]:
        Target.Revolve('%s.PinHead%s' % (Caption, Tag), PinMaterial,
                       FrameAt(Carrier.Place((0.0, 0.0, Sign * Span)), Carrier.Direct((0.0, 0.0, Sign))),
                       Lathe([(0.0, 0.0), (PinRadius * 1.9, 0.0), (PinRadius * 1.9, 0.0022),
                              (0.0, 0.0022)]), 14)
    Target.Weld('%s.Pin' % Caption, '%s.PinHead*' % Caption)
    return Carrier.Place((Blade, 0.0, 0.0))


def SocketFoot(Target, Caption, Toe, Radius=0.017, Height=0.018, Stub=0.0045,
               Material='GripRubber'):
    """📝 A foot the leg is actually IN. The tube ends in a short vertical spigot and the rubber cup is bored
       to take it, so the two share a cylinder of surface.

       A cup parked under the end of an angled tube only ever touches it at a tangent point — which is what
       the render showed: a leg hovering over its own foot."""
    Target.Cylinder('%s.Stub' % Caption, 'AnodizedBlack',
                    FloorFrame((Toe[0], Toe[1], Toe[2] - 0.026)), Stub, 0.032, Segments=14)
    Target.Revolve('%s.Cup' % Caption, Material, FloorFrame((Toe[0], Toe[1], 0.0)), RoundedLathe(
        [(Stub + 0.0004, 0.0), (Radius, 0.004), (Radius * 0.82, Height), (Stub + 0.0004, Height)],
        0.003, Skip=(0, 3)), 18)
    return '%s.Stub' % Caption


def LightStand(Target, Caption, Origin, Height=1.95, Legs=3, LegReach=0.46, Risers=2,
               BaseRadius=0.021, Material='AnodizedBlack', Turtle=False):
    """📝 Three-riser aluminium stand: a folding leg set, telescoping chrome risers with collar clamps and the
       16 mm spigot every head in the kit drops onto. Returns the spigot top in world coordinates."""
    Hub = (Origin[0], Origin[1], Origin[2] + 0.085)
    Collar = BaseRadius + 0.010
    Target.Cylinder('%s.Collar' % Caption, Material, FloorFrame(Hub), Collar, 0.052, Segments=22)
    #-- the sliding collar the folding braces pivot on ---------------------------------------------------
    Riser = (Origin[0], Origin[1], Hub[2] + 0.070)
    Sleeve(Target, '%s.BraceCollar' % Caption, Riser, (0.0, 0.0, 1.0),
           BaseRadius + 0.0004, Collar - 0.004, 0.030, Material)
    for Step in range(Legs):
        Angle = 2.0 * math.pi * Step / Legs + (math.pi / Legs if Turtle else 0.0)
        Outward = (math.cos(Angle), math.sin(Angle), 0.0)
        Sideways = (-math.sin(Angle), math.cos(Angle), 0.0)
        Toe = (Origin[0] + LegReach * Outward[0], Origin[1] + LegReach * Outward[1], Origin[2] + 0.030)

        #-- Leg: hinged off the base collar, not welded into it ------------------------------------------
        Pivot = (Hub[0] + (Collar + 0.018) * Outward[0], Hub[1] + (Collar + 0.018) * Outward[1],
                 Hub[2] + 0.030)
        Reach = Normalize((Toe[0] - Pivot[0], Toe[1] - Pivot[1], Toe[2] - Pivot[2]))
        Root = PinnedJoint(Target, '%s.LegHinge%d' % (Caption, Step + 1), Pivot, Sideways, Reach,
                           Blade=0.030, Ear=0.013, Material=Material, Root=0.026)
        Target.Pipe('%s.Leg%d' % (Caption, Step + 1), Material, [Root, Toe], 0.0085, 10)
        SocketFoot(Target, '%s.Foot%d' % (Caption, Step + 1), Toe)

        #-- Brace: bolted to the sliding collar at the top and to a lug on the leg at the bottom ---------
        Seat = (Origin[0] + LegReach * 0.52 * Outward[0], Origin[1] + LegReach * 0.52 * Outward[1],
                Origin[2] + 0.030 + (Hub[2] + 0.030 - Origin[2] - 0.030) * (1.0 - 0.52))
        Above = Normalize(Cross(Sideways, Reach))
        if Above[2] < 0.0:
            Above = (-Above[0], -Above[1], -Above[2])
        Knee = (Seat[0] + 0.024 * Above[0], Seat[1] + 0.024 * Above[1], Seat[2] + 0.024 * Above[2])
        Upper = (Riser[0] + (Collar + 0.010) * Outward[0], Riser[1] + (Collar + 0.010) * Outward[1],
                 Riser[2] + 0.015)
        Down = Normalize((Knee[0] - Upper[0], Knee[1] - Upper[1], Knee[2] - Upper[2]))
        Head = PinnedJoint(Target, '%s.BraceTop%d' % (Caption, Step + 1), Upper, Sideways, Down,
                           Blade=0.022, Ear=0.010, Thickness=0.0038, HalfGap=0.0042, PinRadius=0.0030,
                           Material=Material, Ears=1, Root=0.016)
        Ankle = PinnedJoint(Target, '%s.BraceFoot%d' % (Caption, Step + 1), Knee, Sideways,
                            (-Down[0], -Down[1], -Down[2]), Blade=0.020, Ear=0.010, Thickness=0.0038,
                            HalfGap=0.0042, PinRadius=0.0030, Material=Material, Ears=1, Root=0.011)
        Target.Pipe('%s.Brace%d' % (Caption, Step + 1), 'BrushedSteel', [Head, Ankle], 0.0048, 8)

    Travel = Height - 0.137
    Stage = Travel / max(1, Risers)
    Base = Origin[2] + 0.137
    Top = Origin[2] + Height
    for Step in range(Risers):
        Radius = BaseRadius - 0.0035 * Step
        Lift = Base + Stage * Step
        #-- the last section ends 58 mm down, leaving the spigot standing proud of it -----------------------------
        Reach = (Top - 0.064 - Lift) if Step == Risers - 1 else (Stage + 0.060)
        #-- bored, so the next section slides inside instead of through ----------------------------------------
        Target.Cylinder('%s.Riser%d' % (Caption, Step + 1), 'BrushedSteel' if Step else Material,
                        FloorFrame((Origin[0], Origin[1], Lift)), Radius, Reach,
                        Inner=(Radius - 0.0035) if Step + 1 < Risers else 0.0081, Segments=20)
        Clamp = (Lift + Reach - 0.044) if Step == Risers - 1 else (Lift + Stage + 0.010)
        #-- bored to the riser it is clamped ONTO. Boring it to the next section up instead makes the collar
        #   smaller than the tube it sits on, and it swallows the tube. -----------------------------------------
        Sleeve(Target, '%s.Clamp%d' % (Caption, Step + 1), (Origin[0], Origin[1], Clamp), (0.0, 0.0, 1.0),
               Radius + 0.0004, Radius + 0.009, 0.030, Material)
        Knob(Target, '%s.ClampKnob%d' % (Caption, Step + 1),
             (Origin[0] + Radius + 0.009, Origin[1], Clamp + 0.015), 0.013, 0.011, (1.0, 0.0, 0.0), Material, 8)

    #-- rooted inside the top riser, ending short of the yoke saddle it drops into -------------------------
    Target.Cylinder('%s.Spigot' % Caption, 'BrushedSteel',
                    FloorFrame((Origin[0], Origin[1], Top - 0.076)), 0.008, 0.062, Segments=16)
    #-- One body per thing that moves as one. The legs and braces are NOT part of the base casting: each
    #   hangs on its own pin, which is the whole point of a folding stand.
    Target.Weld('%s.Collar' % Caption, '%s.Riser1' % Caption, '%s.LegHinge*.Ear*' % Caption)
    Target.Weld('%s.BraceCollar' % Caption, '%s.BraceTop*.Ear*' % Caption)
    for Step in range(Legs):
        Target.Weld('%s.Leg%d' % (Caption, Step + 1), '%s.LegHinge%d.Blade' % (Caption, Step + 1),
                    '%s.BraceFoot%d.Ear*' % (Caption, Step + 1), '%s.Foot%d.Stub' % (Caption, Step + 1))
        Target.Weld('%s.Brace%d' % (Caption, Step + 1), '%s.BraceTop%d.Blade' % (Caption, Step + 1),
                    '%s.BraceFoot%d.Blade' % (Caption, Step + 1))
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
    #-- bored 16 mm for the stand spigot: a solid boss here simply eats the spigot ------------------------
    Target.Revolve('%s.Socket' % Caption, Material,
                   FloorFrame((Centre[0], Centre[1], Centre[2] - Drop - Thickness - 0.052)),
                   Lathe([(0.0086, 0.0), (0.019, 0.0), (0.019, 0.052), (0.0086, 0.052)]), 22)
    Target.Weld('%s.LeftArm' % Caption, '%s.RightArm' % Caption, '%s.Saddle' % Caption, '%s.Socket' % Caption)
    Knob(Target, '%s.SocketLock' % Caption, (Centre[0] + 0.019, Centre[1], Centre[2] - Drop - 0.038),
         0.012, 0.011, (1.0, 0.0, 0.0), Material, 8)


def BarnDoors(Target, Caption, Centre, Radius, Axis=(1.0, 0.0, 0.0), Material='MattPlastic',
              Leaf=0.20, Flare=0.42, Bore=None):
    """📝 Four hinged cutters on the front ring of a lighting head: two tall, two narrow, each flared out of the beam.

       `Bore` is the head's front ring, which this one slides over and pinches. Left to float in front of the
       lens the whole set has nothing holding it on."""
    Forward = FrameAt(Centre, Axis)
    RingOuter = Radius + 0.018
    Target.Cylinder('%s.Ring' % Caption, 'AnodizedBlack', Forward, RingOuter, 0.024,
                    Inner=(Radius + 0.002) if Bore is None else Bore, Segments=44)
    if Bore is not None:
        #-- the pinch screw that actually holds the set on the head, set between two leaves -------------
        Lean = (math.cos(-math.pi / 4.0), math.sin(-math.pi / 4.0))
        Target.Cylinder('%s.ClampBoss' % Caption, 'AnodizedBlack',
                        FrameAt(Forward.Place((Lean[0] * (RingOuter - 0.004), Lean[1] * (RingOuter - 0.004),
                                               0.012)), Forward.Direct((Lean[0], Lean[1], 0.0))),
                        0.009, 0.013, Inner=0.0040, Segments=14)
        ThumbScrew(Target, '%s.ClampScrew' % Caption,
                   Forward.Place((Lean[0] * (RingOuter + 0.023), Lean[1] * (RingOuter + 0.023), 0.012)),
                   Forward.Direct((-Lean[0], -Lean[1], 0.0)), 0.008)
    #  The hinge rod used to sit at 1.02 x Radius, which is INSIDE the ring it is supposed to hang off: four
    #  steel bars ran the full width of the ring face, and each leaf root was buried in the same metal. The
    #  rod now lies against the ring's outer wall with 0.6 mm of clearance, which is what a hinge does.
    RodRadius = 0.0046
    Pivot = RingOuter + RodRadius + 0.0006
    for Index in range(4):
        Angle = math.pi * 0.5 * Index
        Width = 1.00 if Index % 2 == 0 else 0.72
        Outward = (math.cos(Angle), math.sin(Angle))
        #-- leaves stay narrower than the neighbouring hinge line, so no two of them share space -------------
        HalfWidth = Pivot * 0.90 * Width
        Hinge = Forward.Place((Pivot * Outward[0], Pivot * Outward[1], 0.012))
        LeafDirection = Forward.Direct((math.sin(Flare) * Outward[0], math.sin(Flare) * Outward[1], math.cos(Flare)))
        LeafSide = Forward.Direct((-Outward[1], Outward[0], 0.0))
        Panel = Frame(Hinge, LeafDirection, LeafSide, Cross(LeafDirection, LeafSide))
        Target.Profile('%s.Leaf%d' % (Caption, Index + 1), Material, Panel, RoundCorners(
            [(0.0, -HalfWidth), (Leaf, -HalfWidth * 0.88), (Leaf, HalfWidth * 0.88), (0.0, HalfWidth)], 0.014),
            0.0013, Start=-0.0013)
        Target.Cylinder('%s.Hinge%d' % (Caption, Index + 1), 'BrushedSteel',
                        FrameAt((Hinge[0] - LeafSide[0] * HalfWidth, Hinge[1] - LeafSide[1] * HalfWidth,
                                 Hinge[2] - LeafSide[2] * HalfWidth), LeafSide),
                        RodRadius, 2.0 * HalfWidth, Segments=10)
        Target.Weld('%s.Leaf%d' % (Caption, Index + 1), '%s.Hinge%d' % (Caption, Index + 1))
        #-- two lugs off the ring carry each rod: the fixed half of the hinge ------------------------------
        Root = RingOuter - 0.004
        for Sign in (-1.0, 1.0):
            #-- kept close in, so the lug root stays within the ring wall it is welded to ------------------
            Along = Sign * min(0.028, HalfWidth * 0.45)
            Base = Forward.Place((Outward[0] * Root - Along * Outward[1],
                                  Outward[1] * Root + Along * Outward[0], 0.012))
            Target.Cylinder('%s.Lug%d%s' % (Caption, Index + 1, 'A' if Sign < 0.0 else 'B'), 'AnodizedBlack',
                            FrameAt(Base, Forward.Direct((Outward[0], Outward[1], 0.0))),
                            0.005, 0.0044, Segments=10)
    Target.Weld('%s.Ring' % Caption, '%s.Lug*' % Caption, '%s.ClampBoss' % Caption)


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
