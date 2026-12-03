#==========================================================================================================================================
#                                                           LIGHTING.PY
#==========================================================================================================================================
# 🧩 Lighting department: tungsten fresnel key, parabolic softbox and bi-colour LED panel, each complete on its stand.

import math

from Assembly import Part
from Geometry import ArcTo, FloorFrame, Frame, FrameAt, LineTo, Normalize, PolygonLoop, RoundCorners
from Parts.Common import (
    BarnDoors, FilletRing, ForkEars, Knob, Lathe, LightStand, PowerCable, RoundedLathe, Sleeve,
    TaperCollar, ThumbScrew, Yoke,
)


def BeamFrame(Origin, Elevation, Bearing=0.0):
    """A frame whose +z is the beam direction, tipped `Elevation` below horizontal."""
    Pitch = math.radians(Elevation)
    Yaw = math.radians(Bearing)
    Direction = (math.cos(Pitch) * math.cos(Yaw), math.cos(Pitch) * math.sin(Yaw), math.sin(Pitch))
    return FrameAt(Origin, Direction, (0.0, 0.0, 1.0))


#------------------------------------------------------------------------------------------------------------------------
#                                                    FRESNEL SPOT LIGHT
#------------------------------------------------------------------------------------------------------------------------

def BuildFresnelSpotLight():
    Kit = Part(
        'FresnelSpotLight',
        'Fresnel Spot Light',
        'Two-kilowatt tungsten fresnel · stepped lens · four-leaf barn doors · yoke · spot-flood focus · stand',
        'Key light: fresnel head, barn doors, yoke, focus knob, stand and mains tail.')

    StandHeight = Kit.Parameter('Fresnel.StandHeight', 1.880, 1.000, 3.200, 'floor to the tilt axis')
    LensRadius = Kit.Parameter('Fresnel.LensRadius', 0.1270, 0.080, 0.220, 'fresnel lens radius')
    Elevation = Kit.Parameter('Fresnel.Elevation', -16.0, -60.0, 30.0, 'beam tilt below horizontal (degrees)')

    Mast = (0.0, 0.0, 0.0)
    Axis = StandHeight.Current
    Drop = 0.134
    Spigot = LightStand(Kit, 'Stand', Mast, Axis - Drop, 3, 0.480, 2, 0.022)

    Radius = LensRadius.Current
    Tilt = Elevation.Current
    #  The tilt axis belongs at the housing's balance point, not at the lens. Hung from the lens the head
    #  pivots about its own front rim, which swings the whole barn-door assembly down through the yoke,
    #  the saddle and the stand spigot — which is exactly what the render showed.
    Balance = 0.117
    Beam = BeamFrame((0.0, 0.0, Axis), Tilt)
    Head = FrameAt(Beam.Place((0.0, 0.0, Balance)), Beam.ZAxis, Beam.XAxis)

    #-- Housing ---------------------------------------------------------------------------------------------------------
    # Open at the lens: a lathe that closes across the axis entombs the lamp inside solid metal.
    Kit.Revolve('Head.Housing', 'AnodizedBlack', Head, RoundedLathe([
        (Radius * 0.30, -0.250), (Radius * 0.52, -0.250), (Radius * 0.74, -0.190), (Radius * 0.96, -0.090),
        (Radius + 0.014, -0.020), (Radius + 0.014, 0.014), (Radius - 0.002, 0.014),
        (Radius * 0.92, -0.086), (Radius * 0.70, -0.184), (Radius * 0.48, -0.242),
        (Radius * 0.30, -0.242)], 0.010, Skip=(0, 6, 10)), 48)
    Kit.Revolve('Head.FrontRing', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, 0.010)), Head.ZAxis),
                Lathe([(Radius - 0.004, 0.0), (Radius + 0.019, 0.0), (Radius + 0.019, 0.018),
                       (Radius - 0.004, 0.018)]), 48)
    #-- bored for the focus shaft: a solid cap leaves the knob turning against the outside of the lamphouse
    Kit.Revolve('Head.RearCap', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, -0.262)), Head.ZAxis),
                RoundedLathe([(0.0094, 0.0), (Radius * 0.52, 0.0), (Radius * 0.52, 0.016), (0.0094, 0.016)],
                             0.006, Skip=(0, 3)), 32)

    #-- Fresnel lens: concentric steps in the revolve profile -----------------------------------------------------------
    StepCount = 7
    Profile = [(0.0, 0.0)]
    for Step in range(StepCount):
        Low = Radius * (Step / StepCount)
        High = Radius * ((Step + 1) / StepCount)
        Profile.append((Low, 0.0115))
        Profile.append((High, 0.0035))
    Profile.append((Radius, 0.0))
    Kit.Revolve('Head.FresnelLens', 'FresnelGlass', FrameAt(Head.Place((0.0, 0.0, 0.004)), Head.ZAxis),
                PolygonLoop(Profile), 56)
    Kit.Revolve('Head.Lamp', 'LampEmissive', FrameAt(Head.Place((0.0, 0.0, -0.120)), Head.ZAxis),
                Lathe([(0.0, -0.072), (0.019, -0.072), (0.019, -0.026), (0.021, -0.026), (0.026, 0.0),
                       (0.021, 0.030), (0.0, 0.034)]), 28)
    #-- A fresnel lamp is not suspended in mid-air. It stands in a ceramic socket on a lamp tray that
    #   spans the lamphouse and bolts to its wall; the lamp's base slides into the socket bore.
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Cylinder('Head.LampStrut%s' % Side, 'AnodizedBlack',
                     FrameAt(Head.Place((0.0, Sign * 0.029, -0.176)),
                             tuple(Sign * Value for Value in Head.YAxis)), 0.006, 0.062, Segments=12)
    Kit.Revolve('Head.LampSocket', 'LampCeramic', FrameAt(Head.Place((0.0, 0.0, -0.196)), Head.ZAxis),
                Lathe([(0.0195, 0.0), (0.030, 0.0), (0.030, 0.046), (0.0195, 0.046)]), 24)

    #-- Chimney and vents -----------------------------------------------------------------------------------------------
    Chimney = FrameAt(Head.Place((0.0, 0.0, -0.112)), (0.0, 0.0, 1.0))
    Kit.Profile('Head.Chimney', 'AnodizedBlack', Chimney,
                RoundCorners([(-0.062, -0.052), (0.062, -0.052), (0.062, 0.052), (-0.062, 0.052)], 0.014),
                Radius * 0.72 + 0.062, Start=Radius * 0.40)
    Vent = Kit.Block('Head.Vent', 'MattPlastic',
                     FrameAt((Chimney.Origin[0], Chimney.Origin[1] + 0.052,
                              Chimney.Origin[2] + Radius * 0.72 - 0.014),
                             (0.0, 1.0, 0.0), (1.0, 0.0, 0.0)), 0.084, 0.009, 0.004)
    Kit.Linear(Vent, 5, (0.0, 0.0, 1.0), 0.014)

    #-- Barn doors, yoke, controls --------------------------------------------------------------------------------------
    #-- clamped down over the head's front ring, not hovering off the end of the lens -------------------
    BarnDoors(Kit, 'BarnDoors', Head.Place((0.0, 0.0, 0.014)), Radius + 0.019, Head.ZAxis, 'MattPlastic',
              Radius * 1.45, 0.40, Bore=Radius + 0.0195)
    ArmFace = Radius + 0.052
    Yoke(Kit, 'Yoke', (0.0, 0.0, Axis), 2.0 * ArmFace, Drop, 'AnodizedBlack', 0.010, 0.036, Trunnion=0.0196)
    #-- trunnions carry the head in the yoke arms; without them the head hangs on nothing -----------------
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        TaperCollar(Kit, 'Head.TrunnionBoss%s' % Side, (0.0, Sign * 0.082, Axis), (0.0, Sign, 0.0),
                    0.048, 0.0215, 0.034, 'AnodizedBlack', 0.0022, 24)
        Kit.Cylinder('Head.Trunnion%s' % Side, 'AnodizedBlack',
                     FrameAt((0.0, Sign * 0.100, Axis), (0.0, Sign, 0.0)), 0.019, ArmFace - 0.1005, Segments=20)

    Focus = Head.Place((0.0, 0.0, -0.268))
    Knob(Kit, 'Head.FocusKnob', Focus, 0.030, 0.024, Normalize((-Head.ZAxis[0], -Head.ZAxis[1], -Head.ZAxis[2])),
         'AnodizedBlack', 12, Stem=0.034)
    Kit.Profile('Head.FocusScale', 'SatinAluminium',
                FrameAt(Head.Place((Radius * 0.40, 0.0, -0.236)), Head.XAxis, (0.0, 0.0, 1.0)),
                PolygonLoop([(-0.012, -0.070), (0.012, -0.070), (0.012, 0.070), (-0.012, 0.070)]), 0.0016)
    Kit.Revolve('Head.CableGland', 'MattPlastic',
                FrameAt(Head.Place((0.0, -Radius * 0.56, -0.236)), (0.0, -1.0, 0.0)),
                Lathe([(0.0074, 0.0), (0.016, 0.0), (0.016, 0.022), (0.011, 0.034), (0.0074, 0.034)]), 18)
    PowerCable(Kit, 'Head.MainsTail', Head.Place((0.0, -Radius * 0.56 - 0.012, -0.236)),
               (0.0, -0.360, 0.012), 0.30, 0.0070)
    PowerCable(Kit, 'Stand.CableWrap', (0.0, -0.360, 0.012), (0.420, -0.520, 0.008), 0.02, 0.0070)

    Kit.Note('Fresnel.Elevation re-aims the head, barn doors and lens as one parametric group.')
    Kit.Weld('Head.Housing', 'Head.FrontRing', 'Head.RearCap', 'Head.LampStrut*', 'Head.LampSocket',
             'Head.FocusScale',
             'Head.CableGland', 'Head.Trunnion*', 'Head.TrunnionBoss*')         # spun lantern housing
    Kit.Weld('Head.MainsTail', 'Stand.CableWrap')                                # one continuous mains lead
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                    PARABOLIC SOFTBOX
#------------------------------------------------------------------------------------------------------------------------

def BuildParabolicSoftbox():
    Kit = Part(
        'ParabolicSoftbox',
        'Parabolic Softbox',
        'One-point-three metre parabolic softbox · sixteen rods · speedring · inner baffle · LED monoblock · stand',
        'Soft key: parabolic skin, rods, diffusion, baffle, monoblock head and stand.')

    StandHeight = Kit.Parameter('Softbox.StandHeight', 1.820, 1.000, 3.000, 'floor to the tilt axis')
    Mouth = Kit.Parameter('Softbox.MouthRadius', 0.650, 0.300, 1.100, 'front diffusion radius')
    Depth = Kit.Parameter('Softbox.Depth', 0.520, 0.250, 0.900, 'speedring to diffusion depth')
    Rods = Kit.Parameter('Softbox.RodCount', 16.0, 8.0, 32.0, 'support rod count')

    Axis = StandHeight.Current
    LightStand(Kit, 'Stand', (0.0, 0.0, 0.0), Axis - 0.120, 3, 0.520, 2, 0.023)

    Radius = Mouth.Current
    Reach = Depth.Current
    #  Pivot at the monoblock's balance point: hung from the speedring the 210 mm body swings its tail,
    #  the rod cage and the throat of the box straight down through the yoke and the stand spigot.
    Balance = 0.105
    Beam = BeamFrame((0.0, 0.0, Axis), -22.0)
    Head = FrameAt(Beam.Place((0.0, 0.0, Balance)), Beam.ZAxis, Beam.XAxis)

    #-- Monoblock head and speedring ------------------------------------------------------------------------------------
    #   A neck for the speedring to clamp over and a reflector well for the lamp to sit in. The flat-topped
    #   casting it replaces had the ring hovering above its nose and the lamp hanging in the hole.
    Kit.Revolve('Head.Monoblock', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, -0.210)), Head.ZAxis),
                RoundedLathe([(0.0, 0.0), (0.072, 0.0), (0.072, 0.190), (0.058, 0.206), (0.058, 0.232),
                              (0.050, 0.232), (0.050, 0.210), (0.0, 0.210)], 0.003, Skip=(0, 7)), 36)
    Kit.Revolve('Head.CoolingFin', 'SatinAluminium', FrameAt(Head.Place((0.0, 0.0, -0.188)), Head.ZAxis),
                Lathe([(0.072, 0.0), (0.086, 0.0), (0.086, 0.006), (0.072, 0.006)]), 36)
    Fin = Kit.Revolve('Head.CoolingFinStep', 'SatinAluminium', FrameAt(Head.Place((0.0, 0.0, -0.170)), Head.ZAxis),
                      Lathe([(0.072, 0.0), (0.086, 0.0), (0.086, 0.006), (0.072, 0.006)]), 36)
    Kit.Linear(Fin, 5, Head.ZAxis, 0.018)
    Kit.Revolve('Head.Speedring', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, 0.0)), Head.ZAxis),
                Lathe([(0.0584, 0.0), (0.108, 0.0), (0.108, 0.026), (0.0584, 0.026)]), 40)
    for Step in range(3):                                   # clamp screws: the ring is bolted, not balanced
        Turn = 2.0 * math.pi * Step / 3 + math.pi / 6.0
        Outward = tuple(math.cos(Turn) * Head.XAxis[Index] + math.sin(Turn) * Head.YAxis[Index]
                        for Index in range(3))
        Inward = tuple(-Value for Value in Outward)
        #   A screw driven straight at a solid ring just buries itself in it: it needs a bored boss to turn in.
        Sleeve(Kit, 'Head.SpeedringBoss%d' % (Step + 1),
               Head.Place((0.106 * math.cos(Turn), 0.106 * math.sin(Turn), 0.013)), Outward,
               0.0040, 0.0085, 0.016, 'AnodizedBlack')
        ThumbScrew(Kit, 'Head.SpeedringScrew%d' % (Step + 1),
                   Head.Place((0.132 * math.cos(Turn), 0.132 * math.sin(Turn), 0.013)), Inward, 0.0085)
    Kit.Revolve('Head.Lamp', 'LampEmissive', FrameAt(Head.Place((0.0, 0.0, 0.004)), Head.ZAxis),
                Lathe([(0.0, 0.0), (0.049, 0.0), (0.049, 0.012), (0.042, 0.026), (0.0, 0.034)]), 32)

    #-- Parabolic skin, baffle and diffusion ----------------------------------------------------------------------------
    Throat = 0.026                                       # the skin's mouth sits flat on the speedring's face

    def WallRadius(Local):
        """Inner face of the skin at `Local` metres in front of the throat."""
        return Radius * math.sqrt(max(Local - 0.006, 0.0) / Reach) - 0.010

    Sections = 9
    Outer = []                                           # no seed on the axis: the box is open at the back
    for Step in range(Sections + 1):
        Fraction = Step / Sections
        Outer.append((Radius * math.sqrt(Fraction) if Fraction > 0.0 else 0.090, Reach * Fraction))
    Outer.append((Radius, Reach))
    Skin = [(Point[0], Point[1]) for Point in Outer]
    Inner = [(max(Point[0] - 0.010, 0.0), Point[1] + 0.006) for Point in reversed(Skin)]     # never cross the axis
    Kit.Revolve('Box.Skin', 'BlackFabric', FrameAt(Head.Place((0.0, 0.0, Throat)), Head.ZAxis),
                PolygonLoop(Skin + Inner), 48)
    Kit.Revolve('Box.Diffusion', 'DiffusionCloth',
                FrameAt(Head.Place((0.0, 0.0, Throat + 0.010 + Reach)), Head.ZAxis),
                Lathe([(0.0, 0.020), (Radius * 0.55, 0.014), (Radius - 0.005, 0.0), (Radius - 0.005, -0.006),
                       (Radius * 0.55, 0.008), (0.0, 0.014)]), 48)
    BaffleLocal = Reach * 0.40
    BaffleRadius = WallRadius(BaffleLocal) + 0.005
    Kit.Revolve('Box.Baffle', 'DiffusionCloth',
                FrameAt(Head.Place((0.0, 0.0, Throat + BaffleLocal)), Head.ZAxis),
                Lathe([(0.0, 0.010), (BaffleRadius, 0.004), (BaffleRadius, 0.0), (0.0, 0.006)]), 36)
    Kit.Revolve('Box.Rim', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, Throat + Reach)), Head.ZAxis),
                Lathe([(Radius - 0.046, -0.008), (Radius + 0.012, -0.008), (Radius + 0.012, 0.010),
                       (Radius - 0.004, 0.010), (Radius - 0.004, 0.000), (Radius - 0.046, 0.000)]), 48)

    #-- Support rods ----------------------------------------------------------------------------------------------------
    RodCount = int(Rods.Current)

    Rail = [Head.Place((0.098, 0.0, 0.012)),                    # socketed into the speedring
            Head.Place((0.098, 0.0, 0.058))]                    # hold radius until the flare opens past it
    for Fraction in (0.22, 0.52, 0.80):
        Local = Reach * Fraction
        Rail.append(Head.Place((WallRadius(Local) - 0.012, 0.0, Throat + Local)))
    #   The tip runs INTO the rim's channel. Stopping it 12 mm short of the fabric left the whole rod cage,
    #   the rim and the diffusion hanging off nothing but the speedring weld.
    Rail.append(Head.Place((Radius - 0.030, 0.0, Throat + Reach - 0.002)))
    Rod = Kit.Pipe('Box.Rod', 'BrushedSteel', Rail, 0.0042, 8)
    Kit.Radial(Rod, RodCount, Head.Origin, Head.ZAxis)

    #-- Yoke and controls -----------------------------------------------------------------------------------------------
    Yoke(Kit, 'Yoke', (0.0, 0.0, Axis), 0.230, 0.112, 'AnodizedBlack', 0.010, 0.034, Trunnion=0.0196)
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Cylinder('Head.Trunnion%s' % Side, 'BrushedSteel',
                     FrameAt((0.0, Sign * 0.064, Axis), (0.0, Sign, 0.0)), 0.019, 0.0505, Segments=20)
    Facing = (0.6157, -0.7880, 0.0)                      # 38 degrees round the barrel from straight down-side
    Outward = tuple(Facing[0] * Head.XAxis[Index] + Facing[1] * Head.YAxis[Index] for Index in range(3))
    Knob(Kit, 'Head.DimmerKnob',
         Head.Place((Facing[0] * 0.080, Facing[1] * 0.080, -0.052)), 0.020, 0.016,
         Outward, 'AnodizedBlack', 10, Stem=0.008)
    Kit.Block('Head.Display', 'ScreenPanel',
              FrameAt(Head.Place((0.0, -0.072, -0.052)), tuple(-Value for Value in Head.YAxis), Head.ZAxis),
              0.052, 0.026, 0.003)
    PowerCable(Kit, 'Head.MainsTail', Head.Place((0.0, 0.0, -0.228)), (-0.260, -0.300, 0.010), 0.24, 0.0068)

    Kit.Note('Softbox.RodCount drives a live CircularArray — change it and the rod cage rebuilds.')
    Kit.Weld('Box.Skin', 'Box.Rim', 'Box.Baffle')                                # sewn soft box
    Kit.Weld('Head.Speedring', 'Head.SpeedringBoss*', 'Box.Rod')                 # rods socket into the ring
    Kit.Weld('Head.Monoblock', 'Head.CoolingFinStep', 'Head.Trunnion*')          # monoblock casting
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                   BI-COLOUR LED PANEL
#------------------------------------------------------------------------------------------------------------------------

def BuildLedPanelLight():
    Kit = Part(
        'LedPanelLight',
        'Bi-Colour LED Panel',
        'One-by-one bi-colour LED panel · egg-crate grid · V-mount plate · control dial · yoke · stand',
        'Fill light: LED panel, egg-crate, control box, battery, yoke and stand.')

    StandHeight = Kit.Parameter('Panel.StandHeight', 1.720, 0.900, 2.900, 'floor to the tilt axis')
    PanelWidth = Kit.Parameter('Panel.Width', 0.330, 0.180, 0.620, 'panel width')
    GridDepth = Kit.Parameter('Panel.GridDepth', 0.046, 0.020, 0.090, 'egg-crate depth')

    Axis = StandHeight.Current
    Width = PanelWidth.Current
    Half = 0.5 * Width
    #-- the arms have to reach past the bottom of the frame, or the saddle ends up inside the panel ------
    Drop = Half + 0.040
    LightStand(Kit, 'Stand', (0.0, 0.0, 0.0), Axis - Drop, 3, 0.440, 2, 0.020)

    #-- The tilt axis runs through the MIDDLE of the frame's depth. Put it on the face, as it was, and the
    #   trunnion, its boss and the tilt handle all stand out in front of the light — hardware overlapping
    #   the very thing it is carrying.
    Beam = BeamFrame((0.0, 0.0, Axis), -14.0)
    Head = FrameAt(Beam.Place((0.0, 0.0, 0.020)), Beam.ZAxis, Beam.XAxis)

    #-- Panel body ------------------------------------------------------------------------------------------------------
    Kit.Profile('Panel.Chassis', 'AnodizedBlack', FrameAt(Head.Place((0.0, 0.0, -0.040)), Head.ZAxis),
                RoundCorners([(-Half - 0.016, -Half - 0.016), (Half + 0.016, -Half - 0.016),
                              (Half + 0.016, Half + 0.016), (-Half - 0.016, Half + 0.016)], 0.016), 0.040)
    Kit.Profile('Panel.Face', 'LampEmissive', FrameAt(Head.Place((0.0, 0.0, 0.0)), Head.ZAxis),
                RoundCorners([(-Half, -Half), (Half, -Half), (Half, Half), (-Half, Half)], 0.008), 0.004,
                Start=-0.002)
    #-- the bezel is flush with the chassis and LAPS OVER the diffuser's edge. Sized 2 mm inside the body
    #   with its opening exactly on the diffuser's rim, it drew a second silhouette round the panel and
    #   left two coincident faces for the viewer to flicker between.
    Kit.Profile('Panel.Bezel', 'MattPlastic', FrameAt(Head.Place((0.0, 0.0, 0.0)), Head.ZAxis),
                RoundCorners([(-Half - 0.016, -Half - 0.016), (Half + 0.016, -Half - 0.016),
                              (Half + 0.016, Half + 0.016), (-Half - 0.016, Half + 0.016)], 0.016), 0.012,
                Inner=RoundCorners([(-Half + 0.003, -Half + 0.003), (Half - 0.003, -Half + 0.003),
                                    (Half - 0.003, Half - 0.003), (-Half + 0.003, Half - 0.003)], 0.008))

    #-- Egg-crate honeycomb ---------------------------------------------------------------------------------------------
    Cells = 5
    Pitch = Width / Cells
    Depth = GridDepth.Current
    #-- the crate clips into the bezel's mouth: its frame is inset, and the blades run INTO that frame
    #   rather than stopping dead on its inner wall, so the whole crate is one moulding.
    Mouth = 0.0125
    Reach = Half + 0.002
    Blade = Kit.Profile('Panel.GridBladeU', 'MattPlastic',
                        FrameAt(Head.Place((-Half + Pitch, 0.0, Mouth)), Head.XAxis, Head.ZAxis),
                        PolygonLoop([(0.0, -Reach), (Depth, -Reach), (Depth, Reach), (0.0, Reach)]), 0.0016,
                        Start=-0.0008)
    Kit.Linear(Blade, Cells - 1, Head.XAxis, Pitch)
    Blade = Kit.Profile('Panel.GridBladeV', 'MattPlastic',
                        FrameAt(Head.Place((0.0, -Half + Pitch, Mouth)), Head.YAxis, Head.ZAxis),
                        PolygonLoop([(0.0, -Reach), (Depth, -Reach), (Depth, Reach), (0.0, Reach)]), 0.0016,
                        Start=-0.0008)
    Kit.Linear(Blade, Cells - 1, Head.YAxis, Pitch)
    Kit.Profile('Panel.GridFrame', 'MattPlastic', FrameAt(Head.Place((0.0, 0.0, Mouth)), Head.ZAxis),
                RoundCorners([(-Half - 0.010, -Half - 0.010), (Half + 0.010, -Half - 0.010),
                              (Half + 0.010, Half + 0.010), (-Half - 0.010, Half + 0.010)], 0.012), Depth,
                Inner=RoundCorners([(-Half + 0.001, -Half + 0.001), (Half - 0.001, -Half + 0.001),
                                    (Half - 0.001, Half - 0.001), (-Half + 0.001, Half - 0.001)], 0.008))

    #-- Control box and power -------------------------------------------------------------------------------------------
    Back = FrameAt(Head.Place((0.0, 0.0, -0.040)), (-Head.ZAxis[0], -Head.ZAxis[1], -Head.ZAxis[2]))
    Kit.Profile('Control.Box', 'AnodizedBlack', Back,
                RoundCorners([(-0.078, -0.052), (0.078, -0.052), (0.078, 0.052), (-0.078, 0.052)], 0.010), 0.042)
    Kit.Block('Control.Display', 'ScreenPanel',
              FrameAt(Back.Place((-0.057, 0.0, 0.042)), Back.ZAxis, Back.XAxis), 0.034, 0.024, 0.003)
    Knob(Kit, 'Control.Intensity', Back.Place((0.062, -0.028, 0.042)), 0.015, 0.015, Back.ZAxis,
         'AnodizedBlack', 10)
    Knob(Kit, 'Control.Temperature', Back.Place((0.062, 0.028, 0.042)), 0.015, 0.015, Back.ZAxis,
         'AnodizedBlack', 10)
    Kit.Profile('Control.BatteryPlate', 'MattPlastic',
                FrameAt(Back.Place((0.004, 0.0, 0.042)), Back.ZAxis),
                RoundCorners([(-0.040, -0.034), (0.040, -0.034), (0.040, 0.034), (-0.040, 0.034)], 0.008), 0.058)
    Kit.Block('Control.BatteryLabel', 'SatinAluminium',
              FrameAt(Back.Place((0.004, 0.0, 0.100)), Back.ZAxis), 0.052, 0.026, 0.002)

    Yoke(Kit, 'Yoke', (0.0, 0.0, Axis), Width + 0.086, Drop, 'AnodizedBlack', 0.009, 0.030, Trunnion=0.0138)
    #-- The panel hangs on trunnions off a pair of side cheeks. Sat between the arms with 27 mm of air on
    #   each side it was held up by nothing but its own bottom edge resting on the saddle — and a boss on
    #   the tilt axis cannot do the job here, because that axis runs across the FACE of the frame: the
    #   cheek reaches back from it into the chassis, which is where there is metal to be cast into.
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        TaperCollar(Kit, 'Panel.TrunnionBoss%s' % Side, (0.0, Sign * (Half + 0.001), Axis),
                    (0.0, Sign, 0.0), 0.0195, 0.0160, 0.025, 'AnodizedBlack', 0.002, 22)
        Kit.Cylinder('Panel.Trunnion%s' % Side, 'BrushedSteel',
                     FrameAt((0.0, Sign * (Half + 0.020), Axis), (0.0, Sign, 0.0)), 0.0132,
                     0.0225, Segments=20)
    PowerCable(Kit, 'Control.MainsTail', Back.Place((0.0, -0.050, 0.030)), (-0.240, -0.300, 0.010), 0.22, 0.0060)

    Kit.Note('Panel.Width drives the chassis, bezel and the egg-crate pitch together.')
    Kit.Weld('Panel.Chassis', 'Panel.Face', 'Panel.Bezel',                       # one moulded panel body ...
             'Panel.TrunnionBoss*', 'Panel.Trunnion*')
    Kit.Weld('Panel.GridFrame', 'Panel.GridBlade*')                              # ... and one egg crate
    return Kit
