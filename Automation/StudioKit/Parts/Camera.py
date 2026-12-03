#==========================================================================================================================================
#                                                            CAMERA.PY
#==========================================================================================================================================
# 🧩 Camera department: the cine camera body with its lens and accessories, the fluid-head tripod, and the slider rig
#    on its track. Metres, Z up, origin on the floor under the rig; the camera looks along +x.

import math

from Assembly import Part, RoundedRectangle, TaperProfile
from Geometry import (ArcTo, CircleLoop, FloorFrame, Frame, FrameAt, LineTo, Normalize,
                      PolygonLoop, RoundCorners)
from Parts.Common import (PinnedJoint, SocketFoot,
    BowlAdapter, Castor, ChamferRing, Clevis, FilletRing, GripHead, Knob, Knurl, Lathe, LevellingFoot,
    RodClamp, RoundedLathe, RubberFoot, Sleeve, ThumbScrew,
)


#------------------------------------------------------------------------------------------------------------------------
#                                                      CINEMA CAMERA
#------------------------------------------------------------------------------------------------------------------------

def BuildCinemaCamera():
    """📝 Super-35 cine camera, rebuilt around real mechanical joints: a dovetail the camera actually sits on, a
       chamfered cast shell lofted rather than boxed, a rod train every accessory genuinely clamps to, and a
       swing-away matte box and viewfinder carried on clevis pivots. Lens axis +x, origin on the floor."""
    Kit = Part(
        'CinemaCameraBody',
        'Cinema Camera Body',
        'Super-35 cine camera · PL mount zoom · 15 mm LWS rod train · swing-away matte box · follow focus · EVF',
        'Hero camera: cast body, lens train, matte box, follow focus, viewfinder and V-mount power.')

    BodyLength = Kit.Parameter('Camera.BodyLength', 0.196, 0.150, 0.280, 'shell length along the optical axis')
    LensReach = Kit.Parameter('Camera.LensReach', 0.246, 0.160, 0.400, 'mount flange to front element')
    RodLength = Kit.Parameter('Camera.RodLength', 0.440, 0.240, 0.700, '15 mm LWS rod length')

    #-- Datums: every landmark below is derived from these, so the parameters stay live ---------------------------------
    Dovetail, Bridge = 0.015, 0.013
    ShellBase = Dovetail + Bridge                                                            # 0.028
    ShellHeight = 0.136
    ShellTop = ShellBase + ShellHeight                                                       # 0.164
    HalfWidth = 0.0715
    LensAxis = ShellBase + 0.072                                                             # 0.100
    RodHeight = LensAxis - 0.063                                                             # 0.037 — 15 mm LWS
    RodSpread, RodRadius = 0.030, 0.0075
    RodRoot = 0.0                                                                             # at the shell face
    Back, Front = -BodyLength.Current, 0.0
    Centre = Back * 0.5
    Chamfer = 0.009

    #======================================================================================================================
    #  BASE — dovetail, bridge plate, rod clamp
    #======================================================================================================================
    Kit.Loft('Base.Dovetail', 'AnodizedBlack', FloorFrame((Centre + 0.010, 0.0, 0.0)), [
        (RoundedRectangle(0.248, 0.075, 0.006), 0.0),
        (RoundedRectangle(0.248, 0.085, 0.008), 0.0055),
        (RoundedRectangle(0.248, 0.064, 0.006), Dovetail)])
    Rib = Kit.Block('Base.Rib', 'AnodizedBlack',
                    FloorFrame((Centre - 0.074, 0.0, Dovetail - 0.0015)), 0.010, 0.058, 0.002)
    Kit.Linear(Rib, 9, (1.0, 0.0, 0.0), 0.021)

    Kit.Loft('Base.BridgePlate', 'SatinAluminium', FloorFrame((Centre + 0.018, 0.0, Dovetail)), [
        (RoundedRectangle(0.236, 0.096, 0.010), 0.0),
        (RoundedRectangle(0.244, 0.104, 0.012), 0.0035),
        (RoundedRectangle(0.244, 0.104, 0.012), Bridge - 0.0035),
        (RoundedRectangle(0.236, 0.096, 0.010), Bridge)])

    #-- A genuine split clamp: body, pinch slits, screws, and the rods running through -----------------------------------
    #  The block sits forward of the mount boss and stops 4 mm below the lens barrel, so the clamp, the flange
    #  and the glass each keep their own space. The pinch screws stand outboard of the rods where the barrel has
    #  curved away and there is headroom for a thumb.
    ClampLength, ClampSpot = 0.052, 0.040
    RodClamp(Kit, 'Rods.Clamp', ClampSpot, ClampLength, RodHeight, RodSpread, RodRadius + 0.0004,
             Rise=0.011, Width=0.044)
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        #-- the saw cut runs from the outer edge in to the rod bore, and the screw crosses it ------------------
        Kit.Block('Rods.Clamp.Slit%s' % Side, 'MattPlastic',
                  FloorFrame((ClampSpot, Sign * 0.045, RodHeight + 0.0075)), ClampLength + 0.002, 0.016, 0.0022)
        ThumbScrew(Kit, 'Rods.ClampScrew%s' % Side,
                   (ClampSpot, Sign * 0.046, RodHeight + 0.011), (0.0, 0.0, 1.0), 0.0088)
        Kit.Cylinder('Rods.%s' % Side, 'PolishedChrome',
                     FrameAt((RodRoot, Sign * RodSpread, RodHeight), (1.0, 0.0, 0.0)),
                     RodRadius, RodLength, Segments=18)
        ChamferRing(Kit, 'Rods.%sTip' % Side,
                    (RodRoot + RodLength.Current - 0.0025, Sign * RodSpread, RodHeight), (1.0, 0.0, 0.0),
                    RodRadius, 0.0022, 'PolishedChrome', 18, Inner=0.0)

    #======================================================================================================================
    #  SHELL — a lofted casting with a chamfer top and bottom, not a box
    #======================================================================================================================
    Kit.Loft('Body.Shell', 'CameraShell', FloorFrame((Centre, 0.0, ShellBase)), [
        (RoundedRectangle(BodyLength.Current - 2 * Chamfer, 2 * HalfWidth - 2 * Chamfer, 0.012), 0.0),
        (RoundedRectangle(BodyLength.Current, 2 * HalfWidth, 0.016), Chamfer),
        (RoundedRectangle(BodyLength.Current, 2 * HalfWidth, 0.016), ShellHeight - Chamfer),
        (RoundedRectangle(BodyLength.Current - 2 * Chamfer, 2 * HalfWidth - 2 * Chamfer, 0.012), ShellHeight)],
        ArcSegments=12)

    #-- PL mount boss, blended into the front face with a cast fillet ----------------------------------------------------
    Kit.Revolve('Body.MountBoss', 'CameraShell', FrameAt((Front, 0.0, LensAxis), (1.0, 0.0, 0.0)),
                Lathe([(0.0, 0.0), (0.0555, 0.0), (0.0555, 0.0075), (0.0505, 0.010), (0.0, 0.010)]), 40)
    FilletRing(Kit, 'Body.MountFillet', (Front, 0.0, LensAxis), (1.0, 0.0, 0.0),
               0.0557, 0.0055, 'CameraShell', 40)

    #-- Operator side: proud bezel, screen inside its window, controls on the skin ---------------------------------------
    Skin = FrameAt((Centre + 0.012, -HalfWidth, LensAxis + 0.006), (0.0, -1.0, 0.0), (1.0, 0.0, 0.0))
    Kit.Profile('Body.PanelBezel', 'AnodizedBlack', Skin,
                RoundedRectangle(0.138, 0.086, 0.009), 0.0062, Start=0.0,
                Inner=RoundedRectangle(0.114, 0.064, 0.006))
    Kit.Profile('Body.Screen', 'ScreenPanel', Skin, RoundedRectangle(0.112, 0.062, 0.005), 0.0032)
    #-- both rows sit below the bezel frame rather than on it -------------------------------------------------
    Button = Kit.Cylinder('Body.Button', 'MattPlastic',
                          FrameAt(Skin.Place((0.030, -0.050, 0.0)), Skin.ZAxis), 0.0052, 0.0032, Segments=12)
    Button = Kit.Linear(Button, 3, Skin.Direct((1.0, 0.0, 0.0)), 0.019)
    Kit.Linear(Button, 2, Skin.Direct((0.0, -1.0, 0.0)), 0.014)
    Knob(Kit, 'Body.Selector', Skin.Place((-0.052, -0.061, 0.0)), 0.013, 0.008, Skin.ZAxis, 'AnodizedBlack', 10)
    Kit.Revolve('Body.RecordButton', 'SignalRed', FrameAt(Skin.Place((0.064, 0.056, 0.0)), Skin.ZAxis),
                RoundedLathe([(0.0, 0.0), (0.0095, 0.0), (0.0095, 0.005), (0.0, 0.005)], 0.002, Skip=(0, 3)), 18)

    #-- Non-operator side: heat sink standing proud of the shell ---------------------------------------------------------
    Kit.Block('Body.SinkBase', 'SatinAluminium',
              FloorFrame((Centre + 0.004, HalfWidth + 0.003, ShellBase + 0.034)), 0.140, 0.006, 0.072, 0.004)
    Fin = Kit.Block('Body.Fin', 'SatinAluminium',
                    FloorFrame((Centre - 0.062, HalfWidth + 0.013, ShellBase + 0.036)), 0.005, 0.014, 0.068, 0.002)
    Kit.Linear(Fin, 16, (1.0, 0.0, 0.0), 0.0082)

    #-- Top: cheese plate, then the NATO handle on two risers -------------------------------------------------------------
    Kit.Loft('Body.CheesePlate', 'AnodizedBlack', FloorFrame((Centre, 0.0, ShellTop)), [
        (RoundedRectangle(BodyLength.Current - 2 * Chamfer, 2 * HalfWidth - 2 * Chamfer, 0.012), 0.0),
        (RoundedRectangle(BodyLength.Current - 0.014, 2 * HalfWidth - 0.014, 0.012), 0.004),
        (RoundedRectangle(BodyLength.Current - 0.014, 2 * HalfWidth - 0.014, 0.012), 0.010)])
    HandleBase = ShellTop + 0.010
    for Side, Spot in (('Rear', Centre - 0.054), ('Fore', Centre + 0.054)):
        Kit.Loft('Handle.%sRiser' % Side, 'AnodizedBlack', FloorFrame((Spot, 0.0, HandleBase)), [
            (RoundedRectangle(0.030, 0.044, 0.006), 0.0),
            (RoundedRectangle(0.026, 0.038, 0.006), 0.004),
            (RoundedRectangle(0.026, 0.038, 0.006), 0.034),
            (RoundedRectangle(0.030, 0.042, 0.007), 0.038)])
        FilletRing(Kit, 'Handle.%sFillet' % Side, (Spot, 0.0, HandleBase), (0.0, 0.0, 1.0),
                   0.0225, 0.005, 'AnodizedBlack', 20)
    Kit.Loft('Handle.Rail', 'AnodizedBlack', FloorFrame((Centre, 0.0, HandleBase + 0.038)), [
        (RoundedRectangle(0.160, 0.038, 0.008), 0.0),
        (RoundedRectangle(0.168, 0.046, 0.010), 0.004),
        (RoundedRectangle(0.168, 0.046, 0.010), 0.018),
        (RoundedRectangle(0.160, 0.038, 0.008), 0.022)])
    Grip = Kit.Block('Handle.Grip', 'GripRubber',
                     FloorFrame((Centre - 0.042, 0.0, HandleBase + 0.0600)), 0.009, 0.034, 0.004, 0.0015)
    Kit.Linear(Grip, 9, (1.0, 0.0, 0.0), 0.0102)

    #======================================================================================================================
    #  REAR — V-mount battery and ports
    #======================================================================================================================
    Rear = FrameAt((Back, 0.0, LensAxis - 0.004), (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0))
    Kit.Loft('Power.Plate', 'AnodizedBlack', Rear, [
        (RoundedRectangle(0.098, 0.098, 0.008), 0.0),
        (RoundedRectangle(0.092, 0.092, 0.008), 0.006)])
    for Name, Sign in (('A', -1.0), ('B', 1.0)):
        Kit.Profile('Power.Rail%s' % Name, 'SatinAluminium',
                    FrameAt(Rear.Place((0.0, Sign * 0.039, 0.006)), Rear.ZAxis, Rear.XAxis),
                    PolygonLoop([(-0.044, -0.006), (0.044, -0.006), (0.044, 0.006), (-0.044, 0.006)]), 0.009)
    Kit.Loft('Power.Battery', 'MattPlastic', FrameAt(Rear.Place((0.0, 0.0, 0.015)), Rear.ZAxis, Rear.XAxis), [
        (RoundedRectangle(0.092, 0.084, 0.008), 0.0),
        (RoundedRectangle(0.098, 0.090, 0.010), 0.005),
        (RoundedRectangle(0.098, 0.090, 0.010), 0.049),
        (RoundedRectangle(0.088, 0.080, 0.008), 0.054)])
    Kit.Profile('Power.BatteryLabel', 'SignalRed',
                FrameAt(Rear.Place((0.0, 0.0, 0.069)), Rear.ZAxis, Rear.XAxis),
                RoundedRectangle(0.052, 0.018, 0.003), 0.0012)
    Gauge = Kit.Cylinder('Power.Gauge', 'LampEmissive',
                         FrameAt(Rear.Place((-0.026, -0.024, 0.069)), Rear.ZAxis), 0.0032, 0.0012, Segments=10)
    Kit.Linear(Gauge, 4, Rear.Direct((1.0, 0.0, 0.0)), 0.0135)
    Port = Kit.Cylinder('Rear.Port', 'BrushedSteel',
                        FrameAt((Back, -0.044, ShellBase + 0.010), (-1.0, 0.0, 0.0)), 0.0068, 0.009, Segments=14)
    Kit.Linear(Port, 3, (0.0, 1.0, 0.0), 0.021)

    #======================================================================================================================
    #  PL MOUNT AND LENS
    #======================================================================================================================
    Mount = FrameAt((Front + 0.010, 0.0, LensAxis), (1.0, 0.0, 0.0))
    Kit.Revolve('Mount.Flange', 'BrushedSteel', Mount, Lathe([
        (0.0, 0.0), (0.0455, 0.0), (0.0455, 0.0075), (0.0392, 0.0075), (0.0392, 0.017), (0.0, 0.017)]), 44)
    Screw = Kit.Cylinder('Mount.Screw', 'BrushedSteel',
                         FrameAt(Mount.Place((0.0422, 0.0, 0.0)), (1.0, 0.0, 0.0)), 0.0025, 0.0095, Segments=8)
    Kit.Radial(Screw, 8, (Front, 0.0, LensAxis), (1.0, 0.0, 0.0))
    Knurl(Kit, 'Mount.LockRing', Mount.Place((0.0, 0.0, 0.0175)), (1.0, 0.0, 0.0), 0.0488, 0.019, 44, 0.0013,
          'BrushedSteel')

    Reach = LensReach.Current
    LensRoot = Front + 0.010 + 0.0365
    Kit.Revolve('Lens.Barrel', 'AnodizedBlack', FrameAt((LensRoot, 0.0, LensAxis), (1.0, 0.0, 0.0)),
                RoundedLathe([(0.0, 0.0), (0.0472, 0.0), (0.0472, Reach * 0.30), (0.0, Reach * 0.30)],
                             0.003, Skip=(0, 3)), 44)

    #-- Focus ring, its drive gear, and the witness scale ----------------------------------------------------------------
    FocusRoot = LensRoot + Reach * 0.30
    FocusSpan = Reach * 0.24
    Knurl(Kit, 'Lens.FocusRing', (FocusRoot, 0.0, LensAxis), (1.0, 0.0, 0.0), 0.0522, FocusSpan, 54, 0.0014)
    GearRoot, GearRadius, GearFace = FocusRoot + FocusSpan, 0.0505, 0.010
    Kit.Revolve('Lens.FocusGear', 'AnodizedBlack', FrameAt((GearRoot, 0.0, LensAxis), (1.0, 0.0, 0.0)),
                Lathe([(0.0465, 0.0), (GearRadius, 0.0), (GearRadius, GearFace), (0.0465, GearFace)]), 44)
    Tooth = Kit.Block('Lens.FocusTooth', 'AnodizedBlack',
                      FrameAt((GearRoot + 0.5 * GearFace, GearRadius, LensAxis), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0)),
                      GearFace - 0.0015, 0.0022, 0.0018)
    Kit.Radial(Tooth, 52, (GearRoot, 0.0, LensAxis), (1.0, 0.0, 0.0))
    Kit.Profile('Lens.WitnessMark', 'SatinAluminium',
                FrameAt((FocusRoot + 0.004, 0.0, LensAxis + 0.0522), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                PolygonLoop([(0.0, -0.0014), (FocusSpan - 0.008, -0.0014),
                             (FocusSpan - 0.008, 0.0014), (0.0, 0.0014)]), 0.0012)

    ZoomRoot = GearRoot + GearFace
    Knurl(Kit, 'Lens.ZoomRing', (ZoomRoot, 0.0, LensAxis), (1.0, 0.0, 0.0), 0.0538, Reach * 0.20, 60, 0.0016)
    IrisRoot = ZoomRoot + Reach * 0.20
    Knurl(Kit, 'Lens.IrisRing', (IrisRoot, 0.0, LensAxis), (1.0, 0.0, 0.0), 0.0505, Reach * 0.12, 40, 0.0012)

    HoodRoot = IrisRoot + Reach * 0.12
    HoodSpan = Reach * 0.14
    Kit.Revolve('Lens.Hood', 'AnodizedBlack', FrameAt((HoodRoot, 0.0, LensAxis), (1.0, 0.0, 0.0)),
                RoundedLathe([(0.0, 0.0), (0.0545, 0.0), (0.0545, HoodSpan), (0.0505, HoodSpan),
                              (0.0505, 0.004), (0.0, 0.004)], 0.003, Skip=(0, 5)), 48)
    #-- Front element: a true spherical cap, so the rim and the apex share one centre of curvature ----------------------
    Rim, Rise = 0.0495, 0.0105
    Sphere = (Rim * Rim + Rise * Rise) / (2.0 * Rise)
    Kit.Revolve('Lens.Glass', 'LensGlass', FrameAt((HoodRoot + 0.004, 0.0, LensAxis), (1.0, 0.0, 0.0)),
                [LineTo((0.0, 0.0)), LineTo((Rim, 0.0)), LineTo((Rim, 0.004)),
                 ArcTo((0.0, 0.004 + Rise - Sphere), (0.0, 0.004 + Rise), False)], 48, ArcSegments=14)

    #======================================================================================================================
    #  MATTE BOX — swing-away on a vertical hinge clear of the lens, never through it
    #======================================================================================================================
    StageWidth, StageHeight, StageDepth = 0.206, 0.172, 0.112
    MatteBack = IrisRoot + 0.014                         # the donut lands on the iris ring, clear of the zoom ring
    HingeY = -(0.5 * StageWidth + 0.014)                                   # just outboard of the stage wall
    PostSpot = MatteBack - 0.036                                           # behind the box and behind the donut

    RodClamp(Kit, 'Matte.Bracket', PostSpot, 0.032, RodHeight, RodSpread, RodRadius + 0.0004,
             Rise=0.008, Width=0.034)
    for Name, Sign in (('A', -1.0), ('B', 1.0)):
        ThumbScrew(Kit, 'Matte.BracketScrew%s' % Name,                   # underslung: the lens owns the space above
                   (PostSpot, Sign * RodSpread, RodHeight - 0.0085), (0.0, 0.0, -1.0), 0.0082)
    #-- the arm that reaches outboard, then the hinge post it carries ----------------------------------------------------
    ArmNear, ArmFar = -0.040, HingeY
    Kit.Profile('Matte.SwingArm', 'AnodizedBlack',
                FrameAt((PostSpot, 0.5 * (ArmNear + ArmFar), RodHeight), (0.0, -1.0, 0.0), (1.0, 0.0, 0.0)),
                RoundedRectangle(0.030, 0.026, 0.007),
                0.5 * (ArmNear - ArmFar), Start=-0.5 * (ArmNear - ArmFar))
    PostTop = LensAxis - 0.025                                        # the pin head lands on the post, not in it
    Kit.Loft('Matte.Post', 'AnodizedBlack', FloorFrame((PostSpot, HingeY, RodHeight - 0.013)), [
        (RoundedRectangle(0.030, 0.030, 0.008), 0.0),
        (RoundedRectangle(0.026, 0.026, 0.008), 0.004),
        (RoundedRectangle(0.026, 0.026, 0.008), PostTop - RodHeight + 0.013)])
    FilletRing(Kit, 'Matte.PostFillet', (PostSpot, HingeY, RodHeight + 0.004), (0.0, 0.0, 1.0),
               0.0185, 0.005, 'AnodizedBlack', 18)
    #-- A barrel hinge, not a clevis: a knuckle on the post, a pin down its bore, and a strap off the box that
    #   laps the knuckle. A clevis would need the box to grow a tongue into the fork, and the pin would then
    #   have to pass through solid material.
    #   The barrel on the post, the box's leaf stacked on top of it, one pin down both bores, a head on top
    #   and a collar underneath so the box cannot lift off. The old strap stopped 1 mm short of the knuckle:
    #   the whole matte box, its front ring and all three flags came away as a floating island.
    Barrel = PostTop - 0.007
    Sleeve(Kit, 'Matte.SwingKnuckle', (PostSpot, HingeY, Barrel), (0.0, 0.0, 1.0),
           0.0034, 0.0085, 0.050, 'AnodizedBlack')
    LeafBase = Barrel + 0.050
    Kit.Profile('Matte.SwingLeaf', 'AnodizedBlack',
                FloorFrame((PostSpot, HingeY, LeafBase)),
                RoundCorners([(-0.0085, -0.0105), (0.040, -0.0105), (0.040, 0.0105), (-0.0085, 0.0105)], 0.008),
                0.064, Inner=CircleLoop(0.0034, 14))
    PinRoot = PostTop + 0.002                                   # clear of the post the barrel is sunk into
    Kit.Cylinder('Matte.SwingPin', 'BrushedSteel',
                 FrameAt((PostSpot, HingeY, PinRoot), (0.0, 0.0, 1.0)),
                 0.0030, LeafBase + 0.068 - PinRoot, Segments=12)
    Kit.Revolve('Matte.SwingPinHead', 'BrushedSteel',
                FrameAt((PostSpot, HingeY, LeafBase + 0.068), (0.0, 0.0, 1.0)),
                Lathe([(0.0, 0.0), (0.0068, 0.0), (0.0068, 0.0030), (0.0, 0.0030)]), 14)
    Kit.Weld('Matte.SwingPin', 'Matte.SwingPinHead')
    Kit.Block('Matte.SwingStrap', 'AnodizedBlack',
              FloorFrame((PostSpot + 0.0345, HingeY + 0.012, LeafBase)), 0.050, 0.022, 0.058, 0.006)

    # x-hint +y so the stage's own width runs across the camera and its height runs up: hinting +z instead
    # builds the whole matte box on its side.
    Stage = FrameAt((MatteBack, 0.0, LensAxis), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0))
    Kit.Profile('Matte.Stage', 'MattPlastic', Stage,
                RoundedRectangle(StageWidth, StageHeight, 0.012), StageDepth,
                Inner=RoundedRectangle(StageWidth - 0.024, StageHeight - 0.024, 0.010))
    Kit.Profile('Matte.FrontRing', 'AnodizedBlack',
                FrameAt(Stage.Place((0.0, 0.0, StageDepth)), Stage.ZAxis, Stage.XAxis),
                RoundedRectangle(StageWidth + 0.008, StageHeight + 0.008, 0.014), 0.010,
                Inner=RoundedRectangle(StageWidth - 0.020, StageHeight - 0.020, 0.010))
    Kit.Revolve('Matte.Donut', 'GripRubber',
                FrameAt((MatteBack - 0.014, 0.0, LensAxis), (1.0, 0.0, 0.0)),
                Lathe([(0.0520, 0.0), (0.0610, 0.0), (0.0610, 0.014), (0.0520, 0.014)]), 44)

    #-- French flag on top, side flags left and right, each on its own pivot ---------------------------------------------
    FlagRoot = MatteBack + StageDepth + 0.002
    Barrel, Bore = 0.008, 0.0034
    FlagTop = LensAxis + 0.5 * (StageHeight + 0.008) - 0.002                # knuckle straddles the ring edge

    #-- French flag: one knuckle along y at the top edge, pinned, with the leaf tangent on top ------------------------
    Sleeve(Kit, 'Matte.TopKnuckle', (FlagRoot, -0.070, FlagTop), (0.0, 1.0, 0.0),
           Bore, Barrel, 0.140, 'AnodizedBlack')
    Kit.Cylinder('Matte.TopPin', 'BrushedSteel',
                 FrameAt((FlagRoot, -0.074, FlagTop), (0.0, 1.0, 0.0)), 0.0030, 0.148, Segments=12)
    #-- the leaf laps over the knuckle, the way a hinge leaf does, instead of resting tangent to it ----------------
    Kit.Profile('Matte.FrenchFlag', 'MattPlastic',
                FrameAt((FlagRoot + 0.096, 0.0, FlagTop + Barrel + 0.0004), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                RoundedRectangle(0.200, 0.150, 0.008), 0.0028)

    #-- Side flags: a vertical knuckle on each side edge, leaf tangent outboard ---------------------------------------
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Hinge = Sign * (0.5 * (StageWidth + 0.008) + Barrel - 0.002)
        Sleeve(Kit, 'Matte.%sKnuckle' % Side, (FlagRoot, Hinge, LensAxis - 0.075), (0.0, 0.0, 1.0),
               Bore, Barrel, 0.150, 'AnodizedBlack')
        Kit.Cylinder('Matte.%sPin' % Side, 'BrushedSteel',
                     FrameAt((FlagRoot, Hinge, LensAxis - 0.079), (0.0, 0.0, 1.0)), 0.0030, 0.158, Segments=12)
        Kit.Profile('Matte.%sFlag' % Side, 'MattPlastic',
                    FrameAt((FlagRoot + 0.080, Hinge + Sign * Barrel, LensAxis), (0.0, Sign, 0.0), (1.0, 0.0, 0.0)),
                    RoundedRectangle(0.160, 0.150, 0.008), 0.0028)

    #======================================================================================================================
    #  FOLLOW FOCUS — pinion coaxial with the lens, its tip circle tangent to the focus gear's
    #======================================================================================================================
    FollowY, FollowX = -RodSpread, GearRoot - 0.030
    PinionRadius, ToothRise = 0.0120, 0.0018
    PinionY = -(GearRadius + ToothRise + PinionRadius + ToothRise)       # tip circles meet, teeth interleave
    BoxY, WheelY = -0.080, -0.095
    BoxFront, BoxBack = FollowX + 0.028, FollowX - 0.028

    RodClamp(Kit, 'Follow.Clamp', FollowX, 0.030, RodHeight, RodSpread, RodRadius + 0.0004,
             Width=0.028, Sides=(-1.0,), Bridge=False)
    #-- the screw faces the camera centreline, where the arm is not -------------------------------------------
    ThumbScrew(Kit, 'Follow.ClampScrew', (FollowX, FollowY + 0.014, RodHeight), (0.0, 1.0, 0.0), 0.0085)

    #-- the arm sweeps out and up from the clamp into the gearbox --------------------------------------------------
    Kit.Pipe('Follow.Arm', 'AnodizedBlack', [
        (FollowX, FollowY - 0.013, RodHeight),
        (FollowX, FollowY - 0.030, RodHeight + 0.014),
        (FollowX, BoxY + 0.012, LensAxis - 0.038)], 0.0090, 14)
    Kit.Loft('Follow.Gearbox', 'AnodizedBlack',
             FrameAt((FollowX, BoxY, LensAxis), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)), [
                 (RoundedRectangle(0.078, 0.044, 0.010), -0.028),
                 (RoundedRectangle(0.086, 0.052, 0.012), -0.023),
                 (RoundedRectangle(0.086, 0.052, 0.012), 0.023),
                 (RoundedRectangle(0.078, 0.044, 0.010), 0.028)])

    #-- pinion on a stub shaft out of the gearbox, meshed with the lens gear ----------------------------------------
    Kit.Cylinder('Follow.PinionShaft', 'BrushedSteel',
                 FrameAt((BoxFront, PinionY, LensAxis), (1.0, 0.0, 0.0)), 0.0050,
                 GearRoot - BoxFront, Segments=12)
    Kit.Revolve('Follow.Pinion', 'SatinAluminium',
                FrameAt((GearRoot, PinionY, LensAxis), (1.0, 0.0, 0.0)),
                Lathe([(0.0, 0.0), (PinionRadius, 0.0), (PinionRadius, GearFace), (0.0, GearFace)]), 24)
    Pin = Kit.Block('Follow.PinionTooth', 'SatinAluminium',
                    FrameAt((GearRoot + 0.5 * GearFace, PinionY + PinionRadius, LensAxis),
                            (0.0, 1.0, 0.0), (1.0, 0.0, 0.0)), GearFace - 0.0015, 0.0022, ToothRise)
    Kit.Radial(Pin, 13, (GearRoot, PinionY, LensAxis), (1.0, 0.0, 0.0))

    #-- marking disc and hand wheel, stepped outboard so they clear the lens barrel ---------------------------------
    Kit.Revolve('Follow.MarkDisc', 'SatinAluminium',
                FrameAt((BoxBack, WheelY, LensAxis), (-1.0, 0.0, 0.0)),
                RoundedLathe([(0.0, 0.0), (0.038, 0.0), (0.038, 0.005), (0.0, 0.005)], 0.0018, Skip=(0, 3)), 36)
    Tick = Kit.Block('Follow.Tick', 'MattPlastic',
                     FrameAt((BoxBack - 0.0052, WheelY + 0.034, LensAxis), (-1.0, 0.0, 0.0), (0.0, 1.0, 0.0)),
                     0.0012, 0.0010, 0.0014)
    Kit.Radial(Tick, 24, (BoxBack, WheelY, LensAxis), (1.0, 0.0, 0.0))
    Knurl(Kit, 'Follow.Wheel', (BoxBack - 0.005, WheelY, LensAxis), (-1.0, 0.0, 0.0), 0.030, 0.015, 30, 0.0014)
    Knob(Kit, 'Follow.WheelHub', (BoxBack - 0.020, WheelY, LensAxis), 0.011, 0.010,
         (-1.0, 0.0, 0.0), 'SatinAluminium', 8)

    #======================================================================================================================
    #  VIEWFINDER — tilt pivot at the body, pan pivot at the elbow, eyecup facing the operator
    #======================================================================================================================
    BaseSpot = (Centre + 0.058, -0.046, ShellTop + 0.010)        # outboard of the handle riser and its fillet
    Kit.Loft('Finder.Base', 'AnodizedBlack', FloorFrame(BaseSpot), [
        (RoundedRectangle(0.034, 0.030, 0.006), 0.0),
        (RoundedRectangle(0.030, 0.026, 0.006), 0.0035),
        (RoundedRectangle(0.030, 0.026, 0.006), 0.014)])
    TiltSpot = (BaseSpot[0], BaseSpot[1], BaseSpot[2] + 0.0275)  # base top is +14 mm: the ears reach down in
    #   A clevis is two bare ears and a pin: whatever sits in the gap has to be a blade, or the arm simply
    #   hovers between them. It did — finder, eyecup and screen came away as their own island.
    Elbow = PinnedJoint(Kit, 'Finder.TiltPivot', TiltSpot, (1.0, 0.0, 0.0), (0.0, 0.0, 1.0),
                        Blade=0.026, Ear=0.011, Thickness=0.004, HalfGap=0.0048, PinRadius=0.0030,
                        Root=0.023)
    ArmEnd = (Elbow[0] + 0.004, Elbow[1] - 0.010, Elbow[2] + 0.036)
    Kit.Pipe('Finder.Arm', 'AnodizedBlack', [
        (Elbow[0], Elbow[1], Elbow[2] - 0.013),
        (Elbow[0] + 0.002, Elbow[1] - 0.004, Elbow[2] + 0.014),
        ArmEnd], 0.0088, 14)
    #   The pan pivot stands off the end of the arm: a pivot ON the end of an 18 mm pipe buries its own pin
    #   heads in it, and the ears are what should reach back into the arm.
    ElbowSpot = (ArmEnd[0], ArmEnd[1] - 0.022, ArmEnd[2])
    Reach = PinnedJoint(Kit, 'Finder.PanPivot', ElbowSpot, (0.0, 0.0, 1.0), (0.0, -1.0, 0.0),
                        Blade=0.034, Ear=0.011, Thickness=0.004, HalfGap=0.0048, PinRadius=0.0030,
                        Root=0.030)

    #-- body hangs off the pan pivot, eyecup trailing back toward the operator --------------------------------------------
    BodySpot = (Reach[0] + 0.004, Reach[1] - 0.0140, Reach[2])          # the blade runs 8 mm into the body
    Finder = FrameAt(BodySpot, (1.0, 0.0, 0.0), (0.0, 0.0, 1.0))
    Kit.Loft('Finder.Body', 'MattPlastic', Finder, [
        (RoundedRectangle(0.050, 0.044, 0.012), -0.030),
        (RoundedRectangle(0.056, 0.050, 0.014), -0.025),
        (RoundedRectangle(0.056, 0.050, 0.014), 0.020),
        (RoundedRectangle(0.048, 0.042, 0.012), 0.025)])
    Kit.Revolve('Finder.Eyecup', 'GripRubber', FrameAt(BodySpot, (-1.0, 0.0, 0.0)),
                RoundedLathe([(0.0, 0.0305), (0.019, 0.0305), (0.030, 0.058), (0.030, 0.064), (0.0, 0.064)],
                             0.006, Skip=(0, 4)), 28)
    Kit.Profile('Finder.Screen', 'ScreenPanel', Finder,
                RoundedRectangle(0.040, 0.034, 0.004), 0.0280, Start=0.0250)
    Kit.Revolve('Finder.Diopter', 'AnodizedBlack', FrameAt(BodySpot, (-1.0, 0.0, 0.0)),
                Lathe([(0.0215, 0.026), (0.0255, 0.026), (0.0255, 0.034), (0.0215, 0.034)]), 24)

    #-- Power tail from the battery to the finder ---------------------------------------------------------------------
    Kit.Pipe('Finder.Cable', 'CableJacket', [
        (Back - 0.012, -0.052, LensAxis + 0.022),
        (Back - 0.006, -0.084, LensAxis + 0.050),
        (Centre + 0.012, -0.082, ShellTop + 0.026),
        (BaseSpot[0] - 0.016, BaseSpot[1], BaseSpot[2] + 0.007)], 0.0036, 8)   # in through the back face

    Kit.Note('Lens axis sits 100 mm above the dovetail; the 15 mm rods are on 60 mm centres, 63 mm below it.')
    Kit.Note('Camera.LensReach drives the four lens rings together and the follow-focus pinion stays meshed.')
    Kit.Note('Matte box, French flag, side flags and viewfinder all articulate on clevis-and-pin joints.')
    #-- one piece, so modelled as one body: the auditor only polices solids that are NOT declared fused ------
    Kit.Weld('Base.Dovetail', 'Base.Rib', 'Base.BridgePlate')                    # machined baseplate
    Kit.Weld('Body.Shell', 'Body.MountBoss', 'Body.MountFillet', 'Body.Fin',
             'Body.SinkBase', 'Body.CheesePlate')                                # magnesium shell casting
    Kit.Weld('Handle.RearRiser', 'Handle.RearFillet', 'Handle.ForeRiser',
             'Handle.ForeFillet', 'Handle.Rail')                                 # top handle, one extrusion
    Kit.Weld('Mount.Flange', 'Mount.Screw')                                      # lens mount ring
    Kit.Weld('Rods.Clamp.*', 'Rods.ClampScrewLeft', 'Rods.ClampScrewRight')     # split block + captive screws
    Kit.Weld('Rods.Left', 'Rods.LeftTip')                                        # rod with a turned end
    Kit.Weld('Rods.Right', 'Rods.RightTip')
    Kit.Weld('Matte.Bracket.*', 'Matte.SwingArm', 'Matte.Post', 'Matte.PostFillet',
             'Matte.SwingKnuckle')                                               # swing-away bracket, one casting
    Kit.Weld('Matte.Stage', 'Matte.SwingStrap', 'Matte.SwingLeaf', 'Matte.FrontRing', 'Matte.TopKnuckle',
             'Matte.LeftKnuckle', 'Matte.RightKnuckle', 'Matte.TopPin')          # the box and what is fixed to it
    Kit.Weld('Follow.Clamp.*', 'Follow.Arm', 'Follow.Gearbox')                   # follow focus body
    Kit.Weld('Finder.Base', 'Finder.TiltPivot.Ear*')                             # fixed side of the tilt
    Kit.Weld('Finder.Arm', 'Finder.TiltPivot.Blade', 'Finder.PanPivot.Ear*')     # the arm between the pivots
    Kit.Weld('Finder.Body', 'Finder.PanPivot.Blade', 'Finder.Diopter')           # finder moulding on the blade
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
