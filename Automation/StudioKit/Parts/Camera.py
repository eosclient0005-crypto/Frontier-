#==========================================================================================================================================
#                                                            CAMERA.PY
#==========================================================================================================================================
# 🧩 Camera support: the fluid-head tripod and the slider rig on its track. The camera bodies themselves live in
#    CineCameras.py. Metres, Z up, origin on the floor under the rig; the camera looks along +x.

import math

from Assembly import Part, RoundedRectangle
from Geometry import CircleLoop, FloorFrame, Frame, FrameAt, Normalize, PolygonLoop, RoundCorners
from Parts.Common import (PinnedJoint, SocketFoot,
    BowlAdapter, Knob, Lathe, RoundedLathe, Sleeve, ThumbScrew,
)


#------------------------------------------------------------------------------------------------------------------------
#                                                      CAMERA TRIPOD
#------------------------------------------------------------------------------------------------------------------------

def BuildCameraTripod():
    Kit = Part(
        'CameraTripod',
        'Camera Tripod with Fluid Head',
        'Two-stage carbon tripod · 100 mm levelling bowl · fluid head with counterbalance, pan bar and sliding plate',
        'Tripod: legs, spreader, bowl, fluid head and pan bar.')

    Height = Kit.Parameter('Tripod.BowlHeight', 1.265, 0.700, 1.620, 'floor to the top of the levelling bowl')
    Spread = Kit.Parameter('Tripod.FootRadius', 0.560, 0.280, 0.820, 'foot circle radius (leg splay)')
    LegRadius = Kit.Parameter('Tripod.LegRadius', 0.0205, 0.012, 0.030, 'upper leg stage radius')

    Crown = Height.Current - 0.052
    Reach = Spread.Current
    Legs = 3

    #-- Crown casting ---------------------------------------------------------------------------------------------------
    Kit.Revolve('Crown.Casting', 'AnodizedBlack', FloorFrame((0.0, 0.0, Crown)), RoundedLathe(
        [(0.0, 0.0), (0.082, 0.0), (0.082, 0.030), (0.0, 0.030)], 0.008, Skip=(0, 3)), 40)
    #-- Legs ------------------------------------------------------------------------------------------------------------
    for Step in range(Legs):
        Angle = 2.0 * math.pi * Step / Legs + math.pi / 2.0
        Outward = (math.cos(Angle), math.sin(Angle), 0.0)
        Sideways = (-math.sin(Angle), math.cos(Angle), 0.0)
        Toe = (Reach * Outward[0], Reach * Outward[1], 0.0405)
        #-- the leg swings on a pin through the crown's fork, which is what lets a tripod fold ----------
        Pivot = (0.095 * Outward[0], 0.095 * Outward[1], Crown + 0.004)
        Swing = Normalize((Toe[0] - Pivot[0], Toe[1] - Pivot[1], Toe[2] - Pivot[2]))
        Hip = PinnedJoint(Kit, 'Crown.Hinge%d' % (Step + 1), Pivot, Sideways, Swing,
                          Blade=0.032, Ear=0.013, Thickness=0.005, HalfGap=0.0062, PinRadius=0.0042,
                          Root=0.034)
        Direction = (Toe[0] - Hip[0], Toe[1] - Hip[1], Toe[2] - Hip[2])
        Span = math.sqrt(sum(Value * Value for Value in Direction))
        Unit = tuple(Value / Span for Value in Direction)

        def Along(Fraction):
            return (Hip[0] + Unit[0] * Span * Fraction, Hip[1] + Unit[1] * Span * Fraction,
                    Hip[2] + Unit[2] * Span * Fraction)

        #-- the blade ends in a spigot that goes UP THE BORE of the leg tube, cross-bolted through both.
        #   Butting the tube's end face against the blade tip joins nothing: the tip is 19 mm across and the
        #   bore it faces is 34 mm, so the blade passed clean through the hole and the whole leg set came
        #   away from the crown as a separate island.
        def FromPivot(Distance):                     # along the leg, measured from the hinge pin
            return (Pivot[0] + Unit[0] * Distance, Pivot[1] + Unit[1] * Distance,
                    Pivot[2] + Unit[2] * Distance)

        Kit.Cylinder('Leg%d.Spigot' % (Step + 1), 'SatinAluminium', FrameAt(FromPivot(0.016), Unit),
                     LegRadius.Bound(0.80), 0.056, Segments=18)
        Upper = FrameAt(FromPivot(0.020), Unit)
        Kit.Cylinder('Leg%d.UpperStage' % (Step + 1), 'CarbonFibre', Upper, LegRadius, Span * 0.60,
                     Inner=LegRadius.Bound(0.84), Segments=22)
        Bolt = FromPivot(0.046)
        Kit.Cylinder('Leg%d.HipBolt' % (Step + 1), 'BrushedSteel',
                     FrameAt((Bolt[0] - Sideways[0] * 0.026, Bolt[1] - Sideways[1] * 0.026, Bolt[2]), Sideways),
                     0.0032, 0.052, Segments=12)
        for Tag, Sign in (('A', -1.0), ('B', 1.0)):
            Kit.Revolve('Leg%d.HipBoltHead%s' % (Step + 1, Tag), 'BrushedSteel',
                        FrameAt((Bolt[0] + Sideways[0] * Sign * 0.0235, Bolt[1] + Sideways[1] * Sign * 0.0235,
                                 Bolt[2]), (Sideways[0] * Sign, Sideways[1] * Sign, 0.0)),
                        Lathe([(0.0, 0.0), (0.0062, 0.0), (0.0062, 0.0026), (0.0, 0.0026)]), 12)
        Hem = SocketFoot(Kit, 'Leg%d.Foot' % (Step + 1), Toe, Radius=0.026, Height=0.026, Stub=0.0062,
                         Axis=Unit, Shank=LegRadius.Value * 0.80)
        Kit.Cylinder('Leg%d.LowerStage' % (Step + 1), 'CarbonFibre', FrameAt(Along(0.56), Unit),
                     LegRadius.Bound(0.80), math.dist(Along(0.56), Hem), Segments=20)
        Sleeve(Kit, 'Leg%d.Clamp' % (Step + 1), Along(0.555), Unit,
               LegRadius.Current + 0.0005, 0.030, 0.044, 'AnodizedBlack')
        Kit.Block('Leg%d.ClampLever' % (Step + 1), 'MattPlastic',
                  FrameAt(Along(0.575), Unit, Outward).ShiftedLocal((0.0585, 0.0, 0.0)), 0.056, 0.016, 0.014, 0.005)
        #-- a bored collar wraps the tube; a solid one in the same place cuts straight through it ------------
        Sleeve(Kit, 'Leg%d.Collar' % (Step + 1), Along(0.93), Unit,
               LegRadius.Current * 0.80, LegRadius.Current * 1.02, 0.020, 'SatinAluminium')

        #-- Mid-level spreader arm --------------------------------------------------------------------------------------
        HubHeight = 0.300
        Mid = Along(0.52)
        Kit.Pipe('Spreader%d.Arm' % (Step + 1), 'AnodizedBlack',
                 [(0.030 * Outward[0], 0.030 * Outward[1], HubHeight),
                  (0.42 * Outward[0], 0.42 * Outward[1], HubHeight * 0.86),
                  (Mid[0] - 0.0410 * Outward[0], Mid[1] - 0.0410 * Outward[1], Mid[2])], 0.0105, 12)
        #-- concentric with the leg: offsetting the shoe inboard drove the tube through its own collar ------
        Kit.Cylinder('Spreader%d.Shoe' % (Step + 1), 'MattPlastic',
                     FrameAt(Mid, Unit), 0.030, 0.026, Inner=LegRadius.Current + 0.0005, Segments=18)

    Kit.Revolve('Spreader.Hub', 'AnodizedBlack', FloorFrame((0.0, 0.0, 0.286)), RoundedLathe(
        [(0.0, 0.0), (0.052, 0.0), (0.052, 0.028), (0.0, 0.028)], 0.006, Skip=(0, 3)), 28)

    #-- Levelling bowl --------------------------------------------------------------------------------------------------
    BowlTop = Height.Current
    BowlAdapter(Kit, 'Bowl.Shell', (0.0, 0.0, BowlTop - 0.012), 0.050, Bore=0.0145)
    Kit.Cylinder('Bowl.Stem', 'BrushedSteel', FloorFrame((0.0, 0.0, BowlTop - 0.082)), 0.014, 0.052, Segments=16)
    Knob(Kit, 'Bowl.LevelHandle', (0.0, 0.0, BowlTop - 0.112), 0.026, 0.030, (0.0, 0.0, 1.0), 'AnodizedBlack', 10)

    #-- Fluid head ------------------------------------------------------------------------------------------------------
    HeadBase = BowlTop
    Kit.Revolve('Head.PanBody', 'AnodizedBlack', FloorFrame((0.0, 0.0, HeadBase)), RoundedLathe(
        [(0.0, 0.0), (0.062, 0.0), (0.062, 0.038), (0.050, 0.052), (0.0, 0.052)], 0.006, Skip=(0, 4)), 40)
    Kit.Revolve('Head.PanScale', 'SatinAluminium', FloorFrame((0.0, 0.0, HeadBase + 0.034)),
                Lathe([(0.062, 0.0), (0.0655, 0.0), (0.0655, 0.007), (0.062, 0.007)]), 40)
    Tick = Kit.Block('Head.PanTick', 'MattPlastic',
                     FloorFrame((0.0638, 0.0, HeadBase + 0.0355)), 0.005, 0.0016, 0.005)
    Kit.Radial(Tick, 24, (0.0, 0.0, 0.0), (0.0, 0.0, 1.0))

    TiltAxis = HeadBase + 0.108
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Profile('Head.%sCheek' % Side, 'AnodizedBlack',
                    Frame((0.0, Sign * 0.052, HeadBase + 0.050), (-Sign, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, Sign, 0.0)),
                    RoundCorners([(-0.052, 0.0), (0.052, 0.0), (0.052, 0.080), (-0.052, 0.080)], 0.016), 0.014,
                    Inner=CircleLoop(0.0135, 20, (0.0, 0.058)))      # the trunnion turns in a hole, not in metal
    Knob(Kit, 'Head.TiltDrag', (0.0, -0.0695, TiltAxis), 0.030, 0.020, (0.0, -1.0, 0.0), 'AnodizedBlack', 12)
    Knob(Kit, 'Head.TiltLock', (0.0, 0.0695, TiltAxis), 0.024, 0.018, (0.0, 1.0, 0.0), 'AnodizedBlack', 10)
    Knob(Kit, 'Head.PanDrag', (0.0685, 0.0, HeadBase + 0.016), 0.022, 0.018, (1.0, 0.0, 0.0), 'AnodizedBlack', 10,
         Stem=0.006)

    #-- the tilt casting: what the cradle actually rides on, between the cheeks ----------------------------------
    Kit.Loft('Head.TiltBody', 'AnodizedBlack', FloorFrame((0.0, 0.0, TiltAxis - 0.042)), [
        (RoundedRectangle(0.090, 0.088, 0.014), 0.0),
        (RoundedRectangle(0.102, 0.098, 0.016), 0.008),
        (RoundedRectangle(0.102, 0.098, 0.016), 0.048),
        (RoundedRectangle(0.094, 0.090, 0.014), 0.056)])
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Cylinder('Head.TiltTrunnion%s' % Side, 'BrushedSteel',
                     FrameAt((0.0, Sign * 0.049, TiltAxis), (0.0, Sign, 0.0)), 0.013, 0.020, Segments=18)

    PlateHeight = TiltAxis + 0.028
    #-- a channel the plate slides INTO. A flat pad with the plate balanced on top is held by nothing.
    Kit.Profile('Head.Cradle', 'AnodizedBlack',
                Frame((-0.078, 0.0, PlateHeight - 0.014), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                PolygonLoop([(-0.044, 0.0), (0.044, 0.0), (0.044, 0.025), (0.0320, 0.025),
                             (0.0320, 0.014), (-0.0320, 0.014), (-0.0320, 0.025), (-0.044, 0.025)]), 0.156)
    Kit.Profile('Head.SlidingPlate', 'SatinAluminium',
                Frame((0.010, 0.0, PlateHeight), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                PolygonLoop([(-0.098, -0.0315), (0.098, -0.0315), (0.098, 0.0315), (-0.098, 0.0315)]), 0.011)
    Sleeve(Kit, 'Head.PlateLockBoss', (-0.060, 0.044, PlateHeight + 0.0055), (0.0, 1.0, 0.0),
           0.0053, 0.010, 0.016, 'AnodizedBlack')
    ThumbScrew(Kit, 'Head.PlateLock', (-0.060, 0.070, PlateHeight + 0.0055), (0.0, -1.0, 0.0), 0.011)
    Kit.Revolve('Head.Bubble', 'FresnelGlass', FloorFrame((0.038, 0.0, HeadBase + 0.052)),
                Lathe([(0.0, 0.0), (0.011, 0.0), (0.011, 0.006), (0.0, 0.009)]), 20)

    #-- Pan bar ---------------------------------------------------------------------------------------------------------
    Kit.Revolve('PanBar.Rosette', 'AnodizedBlack',
                FrameAt((-0.036, 0.066, TiltAxis - 0.034), (0.0, 1.0, 0.0)),
                Lathe([(0.0, 0.0), (0.018, 0.0), (0.018, 0.010), (0.0, 0.010)]), 24)
    Kit.Pipe('PanBar.Shaft', 'AnodizedBlack', [
        (-0.036, 0.0755, TiltAxis - 0.034), (-0.150, 0.105, TiltAxis - 0.090),
        (-0.310, 0.140, TiltAxis - 0.168)], 0.0092, 12)
    #-- a sleeve over the shaft, not a solid lump around it ----------------------------------------------
    Kit.Revolve('PanBar.Grip', 'GripRubber',
                FrameAt((-0.159, 0.1045, TiltAxis - 0.0942), (-0.879, 0.207, -0.430)),
                Lathe([(0.0098, 0.0), (0.0165, 0.004), (0.0165, 0.128), (0.0098, 0.132)]), 22)

    Kit.Weld('Crown.Casting', 'Crown.Hinge*.Ear*', 'Bowl.Shell', 'Bowl.Stem')   # crown and bowl, one casting
    for Step in range(Legs):                                                    # each leg, with its own fittings
        Kit.Weld('Leg%d.UpperStage' % (Step + 1), 'Crown.Hinge%d.Blade' % (Step + 1),
                 'Leg%d.Spigot' % (Step + 1), 'Leg%d.HipBolt' % (Step + 1),
                 'Leg%d.HipBoltHead*' % (Step + 1))
        Kit.Weld('Leg%d.LowerStage' % (Step + 1), 'Leg%d.Foot.*' % (Step + 1))
    Kit.Weld('Spreader.Hub', 'Spreader*.Arm')                                   # spreader, pinned at the hub
    Kit.Weld('Head.PanBody', 'Head.PanScale', 'Head.PanTick',
             'Head.LeftCheek', 'Head.RightCheek')                               # pan casting and its engraving
    Kit.Weld('Head.TiltBody', 'Head.TiltTrunnion*', 'Head.Cradle', 'Head.PlateLockBoss')
    Kit.Weld('PanBar.Rosette', 'PanBar.Shaft')                                  # one bar
    Kit.Note('Bowl height is parametric: drag Tripod.BowlHeight to re-solve the leg splay for a seated or high shot.')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                   SLIDER RIG ON TRACK
#------------------------------------------------------------------------------------------------------------------------

def BuildCameraSliderTrack():
    Kit = Part(
        'CameraSliderTrack',
        'Camera Slider Track Rig',
        'Two-metre twin-rail slider · eight-wheel carriage · 100 mm bowl · adjustable end stands · flywheel drag',
        'Lobby dolly move: track, carriage, bowl, drag flywheel and two levelling stands.')

    TrackLength = Kit.Parameter('Slider.TrackLength', 2.000, 0.800, 3.200, 'rail length along +x')
    StandHeight = Kit.Parameter('Slider.StandHeight', 0.420, 0.180, 0.900, 'floor to the rail centre line')
    Carriage = Kit.Parameter('Slider.CarriageOffset', -0.300, -1.400, 1.400, 'carriage position along the track')

    Length = TrackLength.Current
    RailHeight = StandHeight.Current
    RailGauge = 0.112
    RailRadius = 0.0115

    #-- Spine and rails -------------------------------------------------------------------------------------------------
    SpineFrame = Frame((-0.5 * Length, 0.0, RailHeight - 0.030), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
    Kit.Profile('Track.Spine', 'TrussAluminium', SpineFrame, PolygonLoop([
        (-0.034, -0.012), (0.034, -0.012), (0.034, 0.012), (0.020, 0.012), (0.020, 0.030),
        (-0.020, 0.030), (-0.020, 0.012), (-0.034, 0.012)]), TrackLength)
    for Side, Sign in (('Near', -1.0), ('Far', 1.0)):
        Kit.Cylinder('Track.%sRail' % Side, 'PolishedChrome',
                     FrameAt((-0.5 * Length, Sign * RailGauge * 0.5, RailHeight), (1.0, 0.0, 0.0)),
                     RailRadius, TrackLength, Segments=24)
    for Side, Sign in (('Start', -1.0), ('End', 1.0)):
        Spot = Sign * 0.5 * Length
        Kit.Block('Track.%sCap' % Side, 'AnodizedBlack',
                  FloorFrame((Spot + Sign * 0.013, 0.0, RailHeight - 0.046)), 0.026, 0.168, 0.070, 0.008)
        Kit.Revolve('Track.%sBumper' % Side, 'GripRubber',
                    FrameAt((Spot + Sign * 0.026, 0.0, RailHeight), (Sign, 0.0, 0.0)),
                    Lathe([(0.0, 0.0), (0.021, 0.0), (0.021, 0.014), (0.0, 0.014)]), 20)
    Scale = Kit.Block('Track.ScaleTick', 'SatinAluminium',
                      FloorFrame((-0.5 * Length + 0.050, 0.0, RailHeight)), 0.0022, 0.030, 0.002)
    Kit.Linear(Scale, max(2, int(Length / 0.100)), (1.0, 0.0, 0.0), 0.100)

    #-- Carriage --------------------------------------------------------------------------------------------------------
    Spot = max(-0.5 * Length + 0.150, min(0.5 * Length - 0.150, Carriage.Current))
    PlateHeight = RailHeight + 0.050                      # clear of the wheel crowns at RailHeight + 0.045
    Kit.Profile('Carriage.Plate', 'AnodizedBlack',
                Frame((Spot, 0.0, PlateHeight), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                RoundCorners([(-0.105, -0.082), (0.105, -0.082), (0.105, 0.082), (-0.105, 0.082)], 0.014), 0.016)
    Kit.Profile('Carriage.Skirt', 'AnodizedBlack',
                Frame((Spot, 0.0, PlateHeight - 0.030), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                RoundCorners([(-0.088, -0.042), (0.088, -0.042), (0.088, 0.042), (-0.088, 0.042)], 0.010), 0.030)
    Seat = RailGauge * 0.5 - 0.010                        # wheel face inboard, groove centred on the rail
    Climb = 0.0155 + RailRadius                           # groove root resting on the rail crown
    #-- A cheek plate down each side carries all four axles on that side, so the upper and lower wheels pinch
    #   the rail between them. Without it the lower pair hung in space and the carriage was a loose island:
    #   eight wheels resting on two rails, held on by gravity.
    for Side, Sign in (('Near', -1.0), ('Far', 1.0)):
        Kit.Profile('Carriage.Cheek%s' % Side, 'AnodizedBlack',
                    Frame((Spot, Sign * 0.0370 + (0.0055 if Sign > 0.0 else 0.0),
                           RailHeight - Climb - 0.026),
                          (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, -1.0, 0.0)),
                    RoundCorners([(-0.088, 0.0), (0.088, 0.0), (0.088, Climb + 0.076),
                                  (-0.088, Climb + 0.076)], 0.012), 0.0055)
    for Side, Sign in (('Near', -1.0), ('Far', 1.0)):
        for Index, Along in enumerate((-0.062, 0.062)):
            for Lift, Tag in ((Climb, 'Upper'), (-Climb, 'Lower')):
                Kit.Revolve('Carriage.%s%sWheel%d' % (Side, Tag, Index + 1), 'MattPlastic',
                            FrameAt((Spot + Along, Sign * Seat, RailHeight + Lift), (0.0, Sign, 0.0)),
                            Lathe([(0.005, 0.0), (0.018, 0.0), (0.018, 0.002), (0.0155, 0.010),
                                   (0.018, 0.018), (0.018, 0.020), (0.005, 0.020)]), 20)
                Kit.Cylinder('Carriage.%s%sSpindle%d' % (Side, Tag, Index + 1), 'BrushedSteel',
                             FrameAt((Spot + Along, Sign * 0.0370, RailHeight + Lift), (0.0, Sign, 0.0)),
                             0.0045, 0.033, Segments=12)
    BowlAdapter(Kit, 'Carriage.Bowl', (Spot, 0.0, PlateHeight + 0.036), 0.050)
    Knob(Kit, 'Carriage.Lock', (Spot + 0.082, 0.056, PlateHeight + 0.016), 0.018, 0.014, (0.0, 0.0, 1.0),
         'AnodizedBlack', 10)
    #-- the drag wheel rides above the spine; at rail height its lower half runs through the beam ---------------
    DragAxis = PlateHeight + 0.058
    Kit.Revolve('Carriage.DragFlywheel', 'AnodizedBlack',
                FrameAt((Spot - 0.110, 0.0, DragAxis), (-1.0, 0.0, 0.0)),
                RoundedLathe([(0.0065, 0.0), (0.038, 0.0), (0.038, 0.018), (0.0065, 0.018)], 0.004,
                             Skip=(0, 3)), 30)
    Kit.Loft('Carriage.DragBracket', 'AnodizedBlack',
             FloorFrame((Spot - 0.086, 0.0, PlateHeight + 0.016)), [
                 (RoundedRectangle(0.030, 0.052, 0.008), 0.0),
                 (RoundedRectangle(0.026, 0.046, 0.008), 0.004),
                 (RoundedRectangle(0.026, 0.046, 0.008), 0.050)])
    Kit.Cylinder('Carriage.DragAxle', 'BrushedSteel',
                 FrameAt((Spot - 0.068, 0.0, DragAxis), (-1.0, 0.0, 0.0)), 0.006, 0.064, Segments=12)
    Knob(Kit, 'Carriage.DragKnob', (Spot - 0.132, 0.0, DragAxis), 0.019, 0.016, (-1.0, 0.0, 0.0),
         'BrushedSteel', 8)

    #-- End stands ------------------------------------------------------------------------------------------------------
    for Side, Sign in (('Start', -1.0), ('End', 1.0)):
        Base = Sign * (0.5 * Length - 0.170)
        Kit.Cylinder('Stand%s.Column' % Side, 'SatinAluminium',
                     FloorFrame((Base, 0.0, 0.052)), 0.021, RailHeight - 0.110, Segments=20)
        Sleeve(Kit, 'Stand%s.Collar' % Side, (Base, 0.0, RailHeight - 0.088), (0.0, 0.0, 1.0),
               0.0215, 0.030, 0.030, 'AnodizedBlack')
        Knob(Kit, 'Stand%s.Lock' % Side, (Base + 0.030, 0.0, RailHeight - 0.073), 0.014, 0.012, (1.0, 0.0, 0.0),
             'AnodizedBlack', 8)
        #-- a channel that grips the spine's bottom flange, not a shelf for it to balance on ---------
        Kit.Profile('Stand%s.Saddle' % Side, 'AnodizedBlack',
                    Frame((Base - 0.030, 0.0, RailHeight - 0.058), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0),
                          (1.0, 0.0, 0.0)),
                    PolygonLoop([(-0.050, 0.0), (0.050, 0.0), (0.050, 0.040), (0.0345, 0.040),
                                 (0.0345, 0.016), (-0.0345, 0.016), (-0.0345, 0.040), (-0.050, 0.040)]),
                    0.060)
        for Leg in range(3):
            Angle = 2.0 * math.pi * Leg / 3 + math.pi / 6.0
            Root = (Base + 0.018 * math.cos(Angle), 0.018 * math.sin(Angle), 0.070)
            Toe = (Base + 0.165 * math.cos(Angle), 0.165 * math.sin(Angle), 0.0305)
            Slope = Normalize((Toe[0] - Root[0], Toe[1] - Root[1], Toe[2] - Root[2]))
            Hem = SocketFoot(Kit, 'Stand%s.Foot%d' % (Side, Leg + 1), Toe, Radius=0.022, Height=0.016,
                             Axis=Slope, Shank=0.0082)
            Kit.Pipe('Stand%s.Leg%d' % (Side, Leg + 1), 'AnodizedBlack', [Root, Hem], 0.0082, 14)

    Kit.Weld('Carriage.Plate', 'Carriage.Skirt', 'Carriage.Cheek*',             # one carriage body ...
             'Carriage.*Spindle*')                                              # ... with its axles pressed in
    Kit.Weld('Carriage.DragBracket', 'Carriage.DragAxle')                       # flywheel spindle
    Kit.Weld('Stand*.Column', 'Stand*.Leg*', 'Stand*.Foot*.*')                  # welded leg spider
    Kit.Note('Carriage travel is driven by Slider.CarriageOffset — animate it for the lobby push-in.')
    return Kit
