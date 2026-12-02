#==========================================================================================================================================
#                                                            CAMERA.PY
#==========================================================================================================================================
# 🧩 Camera department: the cine camera body with its lens and accessories, the fluid-head tripod, and the slider rig
#    on its track. Metres, Z up, origin on the floor under the rig; the camera looks along +x.

import math

from Assembly import Part, RoundedRectangle, TaperProfile
from Geometry import ArcTo, FloorFrame, Frame, FrameAt, LineTo, PolygonLoop, RoundCorners
from Parts.Common import (
    BowlAdapter, Castor, GripHead, Knob, Lathe, LevellingFoot, RoundedLathe, RubberFoot, ThumbScrew,
)


#------------------------------------------------------------------------------------------------------------------------
#                                                      CINEMA CAMERA
#------------------------------------------------------------------------------------------------------------------------

def BuildCinemaCamera():
    Kit = Part(
        'CinemaCameraBody',
        'Cinema Camera Body',
        'Super-35 cine camera · PL mount zoom · 15 mm LWS rods · matte box · follow focus · EVF · V-mount battery',
        'Hero camera: body, lens train, matte box, follow focus, top handle, viewfinder and power.')

    LensAxis = 0.0935
    BodyLength = Kit.Parameter('Camera.BodyLength', 0.262, 0.200, 0.340, 'body length along the optical axis')
    LensReach = Kit.Parameter('Camera.LensReach', 0.288, 0.180, 0.420, 'mount flange to front element')
    RodLength = Kit.Parameter('Camera.RodLength', 0.540, 0.300, 0.800, '15 mm LWS rod length')

    BodyCentre = -0.012
    BodyFront = BodyCentre + 0.5 * BodyLength.Current

    #-- Base plate and dovetail -----------------------------------------------------------------------------------------
    Kit.Block('Base.Plate', 'SatinAluminium', FloorFrame((BodyCentre, 0.0, 0.0)), 0.212, 0.108, 0.013, 0.006)
    Kit.Profile('Base.Dovetail', 'AnodizedBlack',
                Frame((BodyCentre - 0.105, 0.0, 0.013), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                PolygonLoop([(-0.0395, 0.0), (0.0395, 0.0), (0.0315, 0.011), (-0.0315, 0.011)]), 0.210)

    #-- Body shell ------------------------------------------------------------------------------------------------------
    Kit.Block('Body.Shell', 'CameraShell', FloorFrame((BodyCentre, 0.0, 0.024)), BodyLength, 0.146, 0.132, 0.013)
    Kit.Block('Body.TopCheesePlate', 'AnodizedBlack', FloorFrame((BodyCentre, 0.0, 0.156)), 0.188, 0.126, 0.008, 0.008)
    Hole = Kit.Cylinder('Body.CheeseHole', 'MattPlastic',
                        FloorFrame((BodyCentre - 0.072, -0.042, 0.1555)), 0.0048, 0.009, Segments=10)
    Hole = Kit.Linear(Hole, 5, (1.0, 0.0, 0.0), 0.036)
    Kit.Linear(Hole, 3, (0.0, 1.0, 0.0), 0.042)

    #-- Heat sink fins on the operator side -----------------------------------------------------------------------------
    Fin = Kit.Block('Body.Fin', 'SatinAluminium', FloorFrame((BodyCentre + 0.012, 0.0735, 0.042)), 0.148, 0.007, 0.096)
    Kit.Linear(Fin, 6, (0.0, 1.0, 0.0), 0.0044)

    #-- PL lens mount ---------------------------------------------------------------------------------------------------
    Mount = FrameAt((BodyFront, 0.0, LensAxis), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0))
    Kit.Revolve('Mount.Flange', 'BrushedSteel', Mount, Lathe([
        (0.0, 0.0), (0.0455, 0.0), (0.0455, 0.009), (0.0392, 0.009), (0.0392, 0.020), (0.0330, 0.020), (0.0, 0.020)]), 44)
    Screw = Kit.Cylinder('Mount.Screw', 'BrushedSteel',
                         FrameAt(Mount.Place((0.0415, 0.0, -0.001)), (1.0, 0.0, 0.0)), 0.0026, 0.004, Segments=8)
    Kit.Radial(Screw, 8, (BodyFront, 0.0, LensAxis), (1.0, 0.0, 0.0))

    #-- Lens train ------------------------------------------------------------------------------------------------------
    LensRoot = BodyFront + 0.020
    Reach = LensReach.Current
    Kit.Revolve('Lens.RearBarrel', 'AnodizedBlack', FrameAt((LensRoot, 0.0, LensAxis), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
                RoundedLathe([(0.0, 0.0), (0.0455, 0.0), (0.0455, 0.064), (0.0, 0.064)], 0.004, Skip=(0, 3)), 44)

    FocusRoot = LensRoot + 0.064
    Kit.Revolve('Lens.FocusRing', 'AnodizedBlack',
                FrameAt((FocusRoot, 0.0, LensAxis), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
                RoundedLathe([(0.0, 0.0), (0.0522, 0.0), (0.0522, 0.058), (0.0, 0.058)], 0.0035, Skip=(0, 3)), 48)
    Rib = Kit.Profile('Lens.FocusRib', 'AnodizedBlack',
                      Frame((FocusRoot + 0.006, 0.0, LensAxis + 0.0522), (0.0, -1.0, 0.0), (1.0, 0.0, 0.0),
                            (0.0, 0.0, 1.0)),
                      PolygonLoop([(-0.0032, 0.0), (0.0032, 0.0), (0.0018, 0.046), (-0.0018, 0.046)]), 0.0026,
                      Start=-0.0004)
    Kit.Radial(Rib, 30, (FocusRoot, 0.0, LensAxis), (1.0, 0.0, 0.0))

    MidRoot = FocusRoot + 0.058
    Kit.Revolve('Lens.MidBarrel', 'AnodizedBlack', FrameAt((MidRoot, 0.0, LensAxis), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
                Lathe([(0.0, 0.0), (0.0478, 0.0), (0.0478, 0.040), (0.0, 0.040)]), 44)

    IrisRoot = MidRoot + 0.040
    Kit.Revolve('Lens.IrisRing', 'AnodizedBlack', FrameAt((IrisRoot, 0.0, LensAxis), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
                Lathe([(0.0, 0.0), (0.0512, 0.0), (0.0512, 0.004), (0.0496, 0.006), (0.0512, 0.008), (0.0496, 0.010),
                       (0.0512, 0.012), (0.0496, 0.014), (0.0512, 0.016), (0.0512, 0.030), (0.0, 0.030)]), 48)

    FrontRoot = IrisRoot + 0.030
    FrontLength = max(0.030, Reach - (FrontRoot - BodyFront))
    Kit.Revolve('Lens.FrontBarrel', 'AnodizedBlack',
                FrameAt((FrontRoot, 0.0, LensAxis), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
                RoundedLathe([(0.0, 0.0), (0.0466, 0.0), (0.0466, FrontLength - 0.012),
                              (0.0497, FrontLength - 0.012), (0.0497, FrontLength), (0.0, FrontLength)],
                             0.003, Skip=(0, 5)), 48)
    Glass = BodyFront + Reach - 0.004
    Kit.Revolve('Lens.FrontElement', 'LensGlass',
                FrameAt((Glass, 0.0, LensAxis), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
                Lathe([(0.0, 0.0), (0.0432, -0.004), (0.0432, 0.0035), (0.0, 0.0075)]), 48)

    #-- 15 mm LWS rods and matte box ------------------------------------------------------------------------------------
    RodHeight = LensAxis - 0.0585
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Cylinder('Rods.%s' % Side, 'BrushedSteel',
                     FrameAt((BodyCentre + 0.052, Sign * 0.0425, RodHeight), (1.0, 0.0, 0.0)),
                     0.0075, RodLength, Segments=18)
    Kit.Block('Rods.Bridge', 'AnodizedBlack', FloorFrame((BodyCentre + 0.060, 0.0, RodHeight - 0.030)),
              0.052, 0.128, 0.060, 0.008)
    ThumbScrew(Kit, 'Rods.BridgeLock', (BodyCentre + 0.060, 0.0, RodHeight + 0.030))

    MatteRoot = BodyCentre + 0.052 + RodLength.Current - 0.150
    MatteDrop = min(0.096, LensAxis)                                                         # clear the base plate
    Kit.Profile('MatteBox.Shell', 'MattPlastic',
                Frame((MatteRoot, 0.0, LensAxis), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                RoundCorners([(-0.112, -MatteDrop), (0.112, -MatteDrop), (0.112, 0.100), (-0.112, 0.100)],
                             0.012), 0.118,
                Inner=RoundCorners([(-0.098, -MatteDrop + 0.014), (0.098, -MatteDrop + 0.014),
                                    (0.098, 0.086), (-0.098, 0.086)], 0.010))
    Kit.Revolve('MatteBox.Donut', 'GripRubber',
                FrameAt((MatteRoot, 0.0, LensAxis), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
                Lathe([(0.0505, 0.0), (0.085, 0.0), (0.085, 0.016), (0.0505, 0.016)]), 44)
    Kit.Profile('MatteBox.TopFlag', 'MattPlastic',
                FrameAt((MatteRoot + 0.118, 0.0, LensAxis + 0.100),
                        (-math.sin(math.radians(26.0)), 0.0, math.cos(math.radians(26.0))), (0.0, 1.0, 0.0)),
                RoundCorners([(-0.118, -0.002), (0.118, -0.002), (0.118, 0.120), (-0.118, 0.120)], 0.010), 0.0025)
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Profile('MatteBox.%sFlag' % Side, 'MattPlastic',
                    FrameAt((MatteRoot + 0.118, Sign * 0.112, LensAxis),
                            (-math.sin(math.radians(24.0)), Sign * math.cos(math.radians(24.0)), 0.0),
                            (0.0, 0.0, 1.0)),
                    RoundCorners([(-0.086, -0.002), (0.086, -0.002), (0.086, 0.090), (-0.086, 0.090)], 0.010), 0.0025)
    Kit.Block('MatteBox.Clamp', 'AnodizedBlack', FloorFrame((MatteRoot + 0.034, 0.0, RodHeight - 0.026)),
              0.046, 0.120, 0.054, 0.007)

    #-- Follow focus ----------------------------------------------------------------------------------------------------
    FollowSpot = (FocusRoot + 0.028, -0.0425, RodHeight + 0.013)                             # knob must clear the base plate
    Kit.Block('FollowFocus.Body', 'AnodizedBlack',
              FloorFrame((FollowSpot[0], FollowSpot[1] - 0.020, FollowSpot[2] - 0.028)), 0.070, 0.056, 0.084, 0.008)
    Kit.Revolve('FollowFocus.Gear', 'AnodizedBlack',
                FrameAt((FollowSpot[0], FollowSpot[1] - 0.004, LensAxis), (0.0, -1.0, 0.0)),
                Lathe([(0.0, 0.0), (0.0556, 0.0), (0.0556, 0.012), (0.0, 0.012)]), 40)
    Knob(Kit, 'FollowFocus.Wheel', (FollowSpot[0], FollowSpot[1] - 0.048, FollowSpot[2]), 0.038, 0.022,
         (0.0, -1.0, 0.0), 'AnodizedBlack', 12)
    Kit.Revolve('FollowFocus.MarkingDisc', 'SatinAluminium',
                FrameAt((FollowSpot[0], FollowSpot[1] - 0.070, FollowSpot[2]), (0.0, -1.0, 0.0)),
                Lathe([(0.0, 0.0), (0.044, 0.0), (0.044, 0.004), (0.0, 0.004)]), 36)

    #-- Top handle ------------------------------------------------------------------------------------------------------
    HandleTop = 0.164 + 0.062
    Kit.Pipe('Handle.Bar', 'AnodizedBlack', [
        (BodyCentre - 0.074, 0.0, 0.164), (BodyCentre - 0.074, 0.0, HandleTop - 0.018),
        (BodyCentre - 0.056, 0.0, HandleTop), (BodyCentre + 0.056, 0.0, HandleTop),
        (BodyCentre + 0.074, 0.0, HandleTop - 0.018), (BodyCentre + 0.074, 0.0, 0.164)], 0.0105, 14)
    Kit.Revolve('Handle.Grip', 'GripRubber',
                FrameAt((BodyCentre - 0.040, 0.0, HandleTop), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
                Lathe([(0.0, 0.0), (0.0145, 0.0), (0.0145, 0.080), (0.0, 0.080)]), 24)
    for Side, Spot in (('Rear', BodyCentre - 0.074), ('Front', BodyCentre + 0.074)):
        Kit.Block('Handle.%sFoot' % Side, 'AnodizedBlack', FloorFrame((Spot, 0.0, 0.160)), 0.030, 0.034, 0.012, 0.004)

    #-- Electronic viewfinder -------------------------------------------------------------------------------------------
    Kit.Pipe('Viewfinder.Arm', 'AnodizedBlack', [
        (BodyCentre + 0.030, -0.010, 0.166), (BodyCentre + 0.030, -0.082, 0.182),
        (BodyCentre - 0.030, -0.104, 0.188)], 0.0095, 12)
    EyeFrame = FrameAt((BodyCentre - 0.030, -0.104, 0.188), (-1.0, 0.18, 0.0), (0.0, 0.0, 1.0))
    Kit.Profile('Viewfinder.Shell', 'MattPlastic', EyeFrame,
                RoundCorners([(-0.030, -0.027), (0.030, -0.027), (0.030, 0.027), (-0.030, 0.027)], 0.010), 0.096)
    Kit.Revolve('Viewfinder.Eyecup', 'GripRubber', FrameAt(EyeFrame.Place((0.0, 0.0, 0.096)), EyeFrame.ZAxis),
                Lathe([(0.0, 0.0), (0.024, 0.0), (0.033, 0.030), (0.0, 0.030)]), 28)
    Kit.Revolve('Viewfinder.Diopter', 'AnodizedBlack',
                FrameAt(EyeFrame.Place((0.0, 0.0, 0.010)), EyeFrame.ZAxis),
                Lathe([(0.030, 0.0), (0.035, 0.0), (0.035, 0.014), (0.030, 0.014)]), 24)

    #-- Power and interfaces --------------------------------------------------------------------------------------------
    Rear = BodyCentre - 0.5 * BodyLength.Current
    Kit.Block('Power.VMountPlate', 'AnodizedBlack', FloorFrame((Rear - 0.010, 0.0, 0.044)), 0.020, 0.102, 0.096, 0.005)
    Kit.Block('Power.Battery', 'MattPlastic', FloorFrame((Rear - 0.042, 0.0, 0.034), ), 0.046, 0.098, 0.116, 0.008)
    Kit.Block('Power.BatteryLabel', 'SatinAluminium', FloorFrame((Rear - 0.065, 0.0, 0.070)), 0.002, 0.062, 0.028, 0.004)
    Port = Kit.Revolve('Body.Port', 'BrushedSteel',
                       FrameAt((Rear + 0.002, 0.050, 0.126), (-1.0, 0.0, 0.0)),
                       Lathe([(0.0, 0.0), (0.0085, 0.0), (0.0085, 0.009), (0.0, 0.009)]), 16)
    Kit.Linear(Port, 4, (0.0, -1.0, 0.0), 0.024)
    Kit.Block('Body.StatusPanel', 'ScreenPanel', FloorFrame((BodyCentre - 0.045, 0.0735, 0.108)), 0.072, 0.003, 0.036,
              0.004)
    Kit.Revolve('Body.RecordButton', 'SignalRed',
                FrameAt((BodyCentre + 0.070, -0.0735, 0.126), (0.0, -1.0, 0.0)),
                Lathe([(0.0, 0.0), (0.0115, 0.0), (0.0115, 0.005), (0.0, 0.007)]), 20)

    Kit.Note('Lens axis sits %.0f mm above the base plate; the 15 mm rods are on the ARRI LWS centre line.'
             % (LensAxis * 1000.0))
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                     FLUID-HEAD TRIPOD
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
    Lug = Kit.Block('Crown.Lug', 'AnodizedBlack', FloorFrame((0.072, 0.0, Crown - 0.026)), 0.044, 0.050, 0.034, 0.006)
    Kit.Radial(Lug, Legs, (0.0, 0.0, 0.0), (0.0, 0.0, 1.0))

    #-- Legs ------------------------------------------------------------------------------------------------------------
    for Step in range(Legs):
        Angle = 2.0 * math.pi * Step / Legs + math.pi / 2.0
        Outward = (math.cos(Angle), math.sin(Angle), 0.0)
        Hip = (0.072 * Outward[0], 0.072 * Outward[1], Crown - 0.012)
        Toe = (Reach * Outward[0], Reach * Outward[1], 0.034)
        Direction = (Toe[0] - Hip[0], Toe[1] - Hip[1], Toe[2] - Hip[2])
        Span = math.sqrt(sum(Value * Value for Value in Direction))
        Unit = tuple(Value / Span for Value in Direction)

        def Along(Fraction):
            return (Hip[0] + Unit[0] * Span * Fraction, Hip[1] + Unit[1] * Span * Fraction,
                    Hip[2] + Unit[2] * Span * Fraction)

        Upper = FrameAt(Hip, Unit)
        Kit.Cylinder('Leg%d.UpperStage' % (Step + 1), 'CarbonFibre', Upper, LegRadius, Span * 0.60, Segments=22)
        Kit.Cylinder('Leg%d.LowerStage' % (Step + 1), 'CarbonFibre', FrameAt(Along(0.56), Unit),
                     LegRadius.Bound(0.80), Span * 0.44, Segments=20)
        Kit.Revolve('Leg%d.Clamp' % (Step + 1), 'AnodizedBlack', FrameAt(Along(0.555), Unit), RoundedLathe(
            [(0.0, 0.0), (0.030, 0.0), (0.030, 0.044), (0.0, 0.044)], 0.005, Skip=(0, 3)), 22)
        Kit.Block('Leg%d.ClampLever' % (Step + 1), 'MattPlastic',
                  FrameAt(Along(0.575), Unit, Outward).ShiftedLocal((0.040, 0.0, 0.0)), 0.056, 0.016, 0.014, 0.005)
        Kit.Revolve('Leg%d.Collar' % (Step + 1), 'SatinAluminium', FrameAt(Along(0.995), Unit), Lathe(
            [(0.0, 0.0), (LegRadius.Current * 0.90, 0.0), (LegRadius.Current * 0.90, 0.020), (0.0, 0.020)]), 18)
        RubberFoot(Kit, 'Leg%d.Foot' % (Step + 1), (Toe[0], Toe[1], 0.0), 0.022, 0.036)

        #-- Mid-level spreader arm --------------------------------------------------------------------------------------
        HubHeight = 0.300
        Mid = Along(0.52)
        Kit.Pipe('Spreader%d.Arm' % (Step + 1), 'AnodizedBlack',
                 [(0.0, 0.0, HubHeight), (0.42 * Outward[0], 0.42 * Outward[1], HubHeight * 0.86),
                  (Mid[0] * 0.94, Mid[1] * 0.94, Mid[2])], 0.0105, 12)
        Kit.Cylinder('Spreader%d.Shoe' % (Step + 1), 'MattPlastic',
                     FrameAt((Mid[0] * 0.94, Mid[1] * 0.94, Mid[2]), Unit), 0.030, 0.026, Inner=0.0235, Segments=18)

    Kit.Revolve('Spreader.Hub', 'AnodizedBlack', FloorFrame((0.0, 0.0, 0.286)), RoundedLathe(
        [(0.0, 0.0), (0.052, 0.0), (0.052, 0.028), (0.0, 0.028)], 0.006, Skip=(0, 3)), 28)

    #-- Levelling bowl --------------------------------------------------------------------------------------------------
    BowlTop = Height.Current
    BowlAdapter(Kit, 'Bowl.Shell', (0.0, 0.0, BowlTop - 0.012), 0.050)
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
                    RoundCorners([(-0.052, 0.0), (0.052, 0.0), (0.052, 0.066), (-0.052, 0.066)], 0.016), 0.014)
    Knob(Kit, 'Head.TiltDrag', (0.0, -0.070, TiltAxis), 0.030, 0.020, (0.0, -1.0, 0.0), 'AnodizedBlack', 12)
    Knob(Kit, 'Head.TiltLock', (0.0, 0.070, TiltAxis), 0.024, 0.018, (0.0, 1.0, 0.0), 'AnodizedBlack', 10)
    Knob(Kit, 'Head.PanDrag', (0.064, 0.0, HeadBase + 0.016), 0.022, 0.018, (1.0, 0.0, 0.0), 'AnodizedBlack', 10)

    PlateHeight = TiltAxis + 0.028
    Kit.Profile('Head.Cradle', 'AnodizedBlack',
                Frame((0.0, 0.0, PlateHeight - 0.014), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                RoundCorners([(-0.078, -0.044), (0.078, -0.044), (0.078, 0.044), (-0.078, 0.044)], 0.010), 0.014)
    Kit.Profile('Head.SlidingPlate', 'SatinAluminium',
                Frame((0.010, 0.0, PlateHeight), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                PolygonLoop([(-0.098, -0.0315), (0.098, -0.0315), (0.098, 0.0315), (-0.098, 0.0315)]), 0.011)
    ThumbScrew(Kit, 'Head.PlateLock', (-0.082, 0.050, PlateHeight - 0.006), (0.0, 1.0, 0.0), 0.011)
    Kit.Revolve('Head.Bubble', 'FresnelGlass', FloorFrame((0.0, 0.058, HeadBase + 0.052)),
                Lathe([(0.0, 0.0), (0.011, 0.0), (0.011, 0.006), (0.0, 0.009)]), 20)

    #-- Pan bar ---------------------------------------------------------------------------------------------------------
    Kit.Revolve('PanBar.Rosette', 'AnodizedBlack',
                FrameAt((0.0, 0.058, TiltAxis - 0.014), (0.0, 1.0, 0.0)),
                Lathe([(0.0, 0.0), (0.022, 0.0), (0.022, 0.010), (0.0, 0.010)]), 24)
    Kit.Pipe('PanBar.Shaft', 'AnodizedBlack', [
        (0.0, 0.062, TiltAxis - 0.014), (-0.130, 0.098, TiltAxis - 0.072), (-0.300, 0.138, TiltAxis - 0.158)],
        0.0092, 12)
    Kit.Revolve('PanBar.Grip', 'GripRubber',
                FrameAt((-0.170, 0.108, TiltAxis - 0.092), (-0.86, 0.20, -0.47)),
                Lathe([(0.0, 0.0), (0.0165, 0.004), (0.0165, 0.128), (0.0, 0.132)]), 22)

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
        (-0.070, -0.012), (0.070, -0.012), (0.070, 0.012), (0.020, 0.012), (0.020, 0.030),
        (-0.020, 0.030), (-0.020, 0.012), (-0.070, 0.012)]), TrackLength)
    for Side, Sign in (('Near', -1.0), ('Far', 1.0)):
        Kit.Cylinder('Track.%sRail' % Side, 'PolishedChrome',
                     FrameAt((-0.5 * Length, Sign * RailGauge * 0.5, RailHeight), (1.0, 0.0, 0.0)),
                     RailRadius, TrackLength, Segments=24)
    for Side, Spot in (('Start', -0.5 * Length), ('End', 0.5 * Length)):
        Kit.Block('Track.%sCap' % Side, 'AnodizedBlack',
                  FloorFrame((Spot, 0.0, RailHeight - 0.040), ), 0.026, 0.168, 0.070, 0.008)
        Kit.Revolve('Track.%sBumper' % Side, 'GripRubber',
                    FrameAt((Spot + (-0.016 if Side == 'Start' else 0.016), 0.0, RailHeight),
                            (-1.0 if Side == 'Start' else 1.0, 0.0, 0.0)),
                    Lathe([(0.0, 0.0), (0.021, 0.0), (0.021, 0.014), (0.0, 0.014)]), 20)
    Scale = Kit.Block('Track.ScaleTick', 'SatinAluminium',
                      FloorFrame((-0.5 * Length + 0.050, 0.0, RailHeight - 0.0005)), 0.0022, 0.030, 0.002)
    Kit.Linear(Scale, max(2, int(Length / 0.100)), (1.0, 0.0, 0.0), 0.100)

    #-- Carriage --------------------------------------------------------------------------------------------------------
    Spot = max(-0.5 * Length + 0.150, min(0.5 * Length - 0.150, Carriage.Current))
    PlateHeight = RailHeight + RailRadius + 0.026
    Kit.Profile('Carriage.Plate', 'AnodizedBlack',
                Frame((Spot, 0.0, PlateHeight), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                RoundCorners([(-0.105, -0.082), (0.105, -0.082), (0.105, 0.082), (-0.105, 0.082)], 0.014), 0.016)
    Kit.Profile('Carriage.Skirt', 'AnodizedBlack',
                Frame((Spot, 0.0, PlateHeight - 0.030), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                RoundCorners([(-0.088, -0.074), (0.088, -0.074), (0.088, 0.074), (-0.088, 0.074)], 0.010), 0.030)
    for Side, Sign in (('Near', -1.0), ('Far', 1.0)):
        for Index, Along in enumerate((-0.062, 0.062)):
            for Lift, Tag in ((RailRadius * 0.62, 'Upper'), (-RailRadius * 0.62, 'Lower')):
                Kit.Revolve('Carriage.%s%sWheel%d' % (Side, Tag, Index + 1), 'MattPlastic',
                            FrameAt((Spot + Along, Sign * (RailGauge * 0.5 + 0.019), RailHeight + Lift),
                                    (0.0, Sign, 0.0)),
                            Lathe([(0.0, 0.0), (0.018, 0.0), (0.018, 0.004), (0.0135, 0.010),
                                   (0.018, 0.016), (0.018, 0.020), (0.0, 0.020)]), 20)
    BowlAdapter(Kit, 'Carriage.Bowl', (Spot, 0.0, PlateHeight + 0.016), 0.050)
    Knob(Kit, 'Carriage.Lock', (Spot + 0.090, 0.058, PlateHeight + 0.008), 0.018, 0.014, (0.0, 0.0, 1.0),
         'AnodizedBlack', 10)
    Kit.Revolve('Carriage.DragFlywheel', 'AnodizedBlack',
                FrameAt((Spot - 0.104, 0.0, RailHeight + 0.004), (-1.0, 0.0, 0.0)),
                RoundedLathe([(0.0, 0.0), (0.054, 0.0), (0.054, 0.018), (0.0, 0.018)], 0.004, Skip=(0, 3)), 30)
    Knob(Kit, 'Carriage.DragKnob', (Spot - 0.126, 0.0, RailHeight + 0.004), 0.019, 0.016, (-1.0, 0.0, 0.0),
         'BrushedSteel', 8)

    #-- End stands ------------------------------------------------------------------------------------------------------
    for Side, Sign in (('Start', -1.0), ('End', 1.0)):
        Base = Sign * (0.5 * Length - 0.170)
        Kit.Cylinder('Stand%s.Column' % Side, 'SatinAluminium',
                     FloorFrame((Base, 0.0, 0.052)), 0.021, RailHeight - 0.082, Segments=20)
        Kit.Revolve('Stand%s.Collar' % Side, 'AnodizedBlack',
                    FloorFrame((Base, 0.0, RailHeight - 0.076)),
                    Lathe([(0.0, 0.0), (0.030, 0.0), (0.030, 0.030), (0.0, 0.030)]), 22)
        Knob(Kit, 'Stand%s.Lock' % Side, (Base + 0.030, 0.0, RailHeight - 0.061), 0.014, 0.012, (1.0, 0.0, 0.0),
             'AnodizedBlack', 8)
        Kit.Block('Stand%s.Saddle' % Side, 'AnodizedBlack',
                  FloorFrame((Base, 0.0, RailHeight - 0.046)), 0.060, 0.150, 0.016, 0.006)
        for Leg in range(3):
            Angle = 2.0 * math.pi * Leg / 3 + math.pi / 6.0
            Toe = (Base + 0.165 * math.cos(Angle), 0.165 * math.sin(Angle), 0.022)
            Kit.Pipe('Stand%s.Leg%d' % (Side, Leg + 1), 'AnodizedBlack',
                     [(Base, 0.0, 0.070), Toe], 0.0082, 10)
            LevellingFoot(Kit, 'Stand%s.Foot%d' % (Side, Leg + 1), (Toe[0], Toe[1], 0.0), 0.022)

    Kit.Note('Carriage travel is driven by Slider.CarriageOffset — animate it for the lobby push-in.')
    return Kit
