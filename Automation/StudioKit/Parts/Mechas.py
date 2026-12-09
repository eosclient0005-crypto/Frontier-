#======================================================================================================================
#                                                            MECHAS.PY
#======================================================================================================================
# 🧩 War-torn city checkpoint mechas: a spider walker and a humanoid battle frame, each rigged with joints and
#    animation clips, carrying heavy missile launchers and weapons. Authored in metres, Z up.
#
#    The spider is a quadruped-doubled walker: eight legs on a central hull, missile pods in a radial array
#    behind the cockpit, and a heavy cannon forward. The humanoid is a battle frame: two arms, two legs, a
#    turreted head, missile pods on the shoulders and a weapon on the right forearm. Both are checkpoint
#    obstacles — big, slow, armed — meant to block a runner-racing path until the player slips past.
#
#    Every joint is declared once in the rest pose; clips keyframe the links. Bodies inside `with Kit.On(...)`
#    ride that link and move with the clip. Nothing is a bare block: hulls are tapered castings, limbs are
#    lofts through sections, weapon tubes are revolves, and missile pods are cylinders with conical noses.
#
#    Materials read as battle-worn military: RobotGraphite for castings, MillScaleSteel for armour plate,
#    WeatheredSteel for scorched panels, GripRubber for foot pads, SensorGlass for canopies, CobaltBlue for
#    warning lights.

import math

from Assembly import Part, RoundedRectangle
from Geometry import (Add, FloorFrame, FrameAt, LineTo, Normalize, PolygonLoop, Scale, Subtract)
from Parts.Common import Beam, Castor, Lathe, Outline, Section, Sleeve
from Parts.Robots import (Barrel, Casting, Conduit, Slab, Spindle)

#----------------------------------------------------------------------------------------------------------------------
#                                                       PALETTE
#----------------------------------------------------------------------------------------------------------------------

Hull = 'RobotGraphite'      # dark castings, the walker's bones
Armour = 'MillScaleSteel'   # scorched plate, scorched and pitted
Plate = 'WeatheredSteel'    # rust-streaked outer skin
Rubber = 'GripRubber'       # foot pads and cable jackets
Glass = 'SensorGlass'       # cockpit canopy and sensor domes
Blue = 'CobaltBlue'         # warning beacons
Red = 'SignalRed'           # weapon charge indicators
Brass = 'TurnedBrass'       # missile banding and connectors
Cable = 'CableJacket'       # dress packs and looms
Brushed = 'BrushedSteel'    # cannon frames and sensor rings

#----------------------------------------------------------------------------------------------------------------------
#                                                      HELPERS
#----------------------------------------------------------------------------------------------------------------------

def JointFrame(Kit, Origin, Axis, Hint=(1.0, 0.0, 0.0)):
    """Frame whose +z runs along Axis, used as the sweep frame for a limb segment."""
    return FrameAt(Origin, Axis, Hint)


def RevProfile(Points):
    """📝 Convert a list of (radius, height) points into LineTo segments for a Revolve profile."""
    return [LineTo(Point) for Point in Points]

def MissilePod(Kit, Caption, Spot, Facing, Count=4, Radius=0.090, Length=0.550):
    """One missile pod: a tube with Count missiles in a circular array, conical nose caps."""
    Unit = Normalize(Facing)
    Base = Add(Spot, Scale(Unit, -0.020))
    Kit.Cylinder(Caption, Hull, Spindle(Base, Unit), Radius, Length, Segments=20)
    for Index in range(Count):
        Angle = 2.0 * math.pi * Index / Count
        Radial = (math.cos(Angle), math.sin(Angle), 0.0)
        Offset = Add(Base, Scale(Radial, Radius * 1.10))
        Kit.Cylinder('%s.Missile%d' % (Caption, Index + 1), Brass,
                     Spindle(Offset, Unit), Radius * 0.62, Length * 0.72, Segments=16)
        Kit.Revolve('%s.Missile%d.Nose' % (Caption, Index + 1), 'PolishedChrome',
                    Spindle(Add(Offset, Scale(Unit, Length * 0.72)), Unit),
                    RevProfile([(Radius * 0.62, 0.0), (Radius * 0.95, Length * 0.14),
                                (Radius * 0.95, Length * 0.72)]), 16)
    return Add(Spot, Scale(Unit, Length))

def SensorDome(Kit, Caption, Spot, Radius=0.180, Height=0.140):
    """A sensor dome on a short stalk: revolved profile, glass lens."""
    Kit.Cylinder(Caption, Brass, FloorFrame((Spot[0], Spot[1], Spot[2] - 0.040)),
                 Radius * 0.45, 0.080, Segments=24)
    Kit.Revolve('%s.Lens' % Caption, Glass,
                FloorFrame((Spot[0], Spot[1], Spot[2] + 0.040)),
                RevProfile([(0.0, -Radius), (Radius * 0.85, -Radius * 0.25),
                            (Radius * 0.85, Radius * 0.25), (0.0, Radius)]), 32)

def BeaconLight(Kit, Caption, Spot, Material=Blue, Height=0.090, Radius=0.040):
    """A warning beacon: lens on a short stalk."""
    Kit.Cylinder(Caption, Material, FloorFrame((Spot[0], Spot[1], Spot[2])),
                 Radius, Height, Segments=16)
    Kit.Revolve('%s.Dome' % Caption, 'PolishedChrome',
                FloorFrame((Spot[0], Spot[1], Spot[2] + Height)),
                RevProfile([(0.0, 0.0), (Radius, 0.0), (Radius * 0.60, Radius * 0.55),
                            (0.0, Radius * 0.85)]), 16)

#----------------------------------------------------------------------------------------------------------------------
#                                              PART 1 — SPIDER MECHA CHECKPOINT
#----------------------------------------------------------------------------------------------------------------------

def BuildSpiderMecha():
    """📝 An eight-legged checkpoint walker, 4.2 m body height, ~7 m leg span.

       Hull: tapered casting from the sensor mast to the engine deck.
       Legs: eight (four per side), coxa/femur/tibia/tarsus, coxa revolute on the hull,
             femur and tibia revolute, tarsus prismatic for the foot pad.
       Back: radial array of four missile pods, four missiles each.
       Front: heavy cannon tube, sensor mast, two beacon lights.
    """
    Kit = Part(
        'SpiderMecha',
        'Spider Mecha Checkpoint',
        'Eight-legged combat walker · 4.2 m body height · seven-metre leg span · '
        'four missile pods, sixteen missiles · heavy forward cannon · sensor mast · beacons',
        'Heavy checkpoint mecha that blocks a runner-racing path. Stomps, turns, '
        'elevates its cannon and fires missile pods.')

    BodyHeight = Kit.Parameter('Body.Height', 4.200, 3.400, 5.200,
                               'body floor above the ground at rest')
    LegReach = Kit.Parameter('Leg.Reach', 3.600, 2.800, 4.600,
                               'how far each leg swings from the body')
    CannonElev = Kit.Parameter('Cannon.Elevation', -15.0, -30.0, 45.0,
                               'forward cannon pitch, degrees')
    PodTurn = Kit.Parameter('Pod.Turn', 0.0, -60.0, 60.0,
                               'missile pod azimuth, degrees')

    #-- joints, root outward ------------------------------------------------------------
    Kit.Joint('Body', (0.0, 0.0, BodyHeight.Current), (0.0, 0.0, 1.0), Kind='Revolute',
              Limits=(-180.0, 180.0), Note='yaw the whole walker')
    Kit.Joint('Cannon', (2.100, 0.0, BodyHeight.Current + 0.550), (0.0, 1.0, 0.0), 'Body',
              'Revolute', (-30.0, 45.0), Note='forward cannon pitch')
    Kit.Joint('Sensor', (0.0, -1.900, BodyHeight.Current + 1.250), (0.0, 1.0, 0.0), 'Body',
              'Revolute', (-40.0, 40.0), Note='sensor mast pan')
    Kit.Joint('PodRing', (0.0, 0.0, BodyHeight.Current + 0.350), (0.0, 0.0, 1.0), 'Body',
              'Revolute', (-60.0, 60.0), Note='missile pod array azimuth')

    for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
        for Index in range(4):
            Name = 'Leg%s%d' % (Side, Index + 1)
            Station = (1.150 + 0.420 * Index, Sign * 0.850, BodyHeight.Current)
            Reach = 1.450 + 0.280 * Index
            CoxaZ = BodyHeight.Current - 0.500
            FemurEndZ = CoxaZ - 1.700
            TibiaEndZ = FemurEndZ - 1.940                         # tibia tip at 0.06 m, pad bottom on floor
            FemurEnd = (Station[0] + Reach * 0.45,
                        Station[1] + Sign * Reach * 0.20,
                        FemurEndZ)
            TibiaEnd = (FemurEnd[0] + Reach * 0.55,
                        FemurEnd[1] + Sign * Reach * 0.08,
                        TibiaEndZ)
            FootZ = TibiaEndZ - 0.040
            Kit.Joint(Name + '.Coxa', Station, (0.0, 0.0, 1.0), 'Body', 'Revolute',
                      (-45.0, 45.0), 'hip yaw')
            Kit.Joint(Name + '.Femur', Station, (0.0, -Sign, 0.0), Name + '.Coxa', 'Revolute',
                      (-90.0, 20.0), 'hip pitch')
            Kit.Joint(Name + '.Tibia', FemurEnd, (0.0, -Sign, 0.0), Name + '.Femur', 'Revolute',
                      (-5.0, 110.0), 'knee')
            Kit.Joint(Name + '.Tarsus', TibiaEnd, (1.0, 0.0, 0.0), Name + '.Tibia', 'Prismatic',
                      (-0.120, 0.020), 'foot pad down')

    #-- hull: tapered casting, sensor mast forward, engine deck aft -----------------------
    with Kit.On('Body'):
        HullStart = (0.0, -1.800, BodyHeight.Current - 0.550)
        HullEnd = (2.300, 0.0, BodyHeight.Current + 0.350)
        Casting(Kit, 'Hull', Hull, HullStart, HullEnd,
                (1.400, 0.950), (0.850, 0.700), 0.050, (0.0, 0.0, 1.0),
                Waist=(0.45, 1.100, 0.750))
        Slab(Kit, 'Hull.Deck', Plate, (1.150, 0.0, BodyHeight.Current + 0.350),
             1.900, 1.300, 0.090, 0.016)
        Slab(Kit, 'Hull.Engine', Armour, (2.050, 0.0, BodyHeight.Current - 0.250),
             0.700, 1.100, 0.650, 0.028)
        #-- missile pods: radial ring on the engine deck ----------------------------------
        for Index in range(4):
            Angle = math.radians(90.0 * Index)
            Spot = (0.650, 0.750 * math.cos(Angle), BodyHeight.Current + 0.620)
            Facing = (math.cos(Angle), math.sin(Angle), 0.30)
            MissilePod(Kit, 'Pod%d' % (Index + 1), Spot, Facing, Count=4)
        #-- engine grilles and exhausts --------------------------------------------------
        for Index, Where in enumerate((1.950, 2.150)):
            Slab(Kit, 'Engine.Grille%d' % (Index + 1), 'GripRubber',
                 (Where, -0.520, BodyHeight.Current - 0.100), 0.120, 0.080, 0.300, 0.006)
        BeaconLight(Kit, 'BeaconPort', (-0.450, -1.300, BodyHeight.Current + 0.850))
        BeaconLight(Kit, 'BeaconStarboard', (-0.450, 1.300, BodyHeight.Current + 0.850))

    #-- sensor mast forward of the cockpit -----------------------------------------------
    with Kit.On('Sensor'):
        MastBase = (0.0, -1.900, BodyHeight.Current + 0.950)
        Kit.Cylinder('Sensor.Mast', Brass, Spindle(MastBase, (0.0, -1.0, 0.0)),
                     0.055, 0.300, Segments=16)
        SensorDome(Kit, 'Sensor.Dome', (0.0, -2.050, BodyHeight.Current + 1.250),
                   Radius=0.200, Height=0.160)
        for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
            Slab(Kit, 'Sensor.Vent%s' % Side, Plate,
                 (-0.120, -1.950 + Sign * 0.070, BodyHeight.Current + 1.050),
                 0.040, 0.030, 0.150, 0.006, Hint=(0.0, Sign, 0.0))

    #-- forward heavy cannon --------------------------------------------------------------
    with Kit.On('Cannon'):
        Breech = (2.100, 0.0, BodyHeight.Current + 0.550)
        Kit.Cylinder('Cannon.Breech', Armour, Spindle(Breech, (1.0, 0.0, 0.0)),
                     0.220, 0.450, Segments=24)
        Kit.Revolve('Cannon.Muzzle', Armour,
                    Spindle(Add(Breech, (0.400, 0.0, 0.0)), (1.0, 0.0, 0.0)),
                    RevProfile([(0.220, 0.0), (0.185, 0.0), (0.185, 1.650), (0.220, 1.650)]), 24)
        Barrel(Kit, 'Cannon.Shroud', Plate,
               Add(Breech, (0.180, 0.0, 0.0)), (1.0, 0.0, 0.0),
               0.260, 1.500, Segments=24)
        Slab(Kit, 'Cannon.Mantle', Armour, (2.100, -0.260, BodyHeight.Current + 0.450),
             0.100, 0.540, 0.280, 0.016)
        Slab(Kit, 'Cannon.Charge', Red, (2.050, 0.0, BodyHeight.Current + 0.800),
             0.080, 0.080, 0.120, 0.008)

    #-- legs: eight, each coxa/femur/tibia/tarsus ----------------------------------------
    for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
        for Index in range(4):
            Name = 'Leg%s%d' % (Side, Index + 1)
            Station = (1.150 + 0.420 * Index, Sign * 0.850, BodyHeight.Current)
            Reach = 1.450 + 0.280 * Index
            FootZ = TibiaEndZ - 0.040                             # pad bottom on the ground

            with Kit.On(Name + '.Coxa'):
                Barrel(Kit, 'Coxa', Hull, Station, (0.0, 0.0, 1.0), 0.180, 0.500, Segments=20)
                Slab(Kit, 'Coxa.Fairing', Plate, Station, 0.260, 0.300, 0.220, 0.012)

            with Kit.On(Name + '.Femur'):
                Casting(Kit, 'Femur.Casting', Hull, Station, FemurEnd,
                        (0.240, 0.220), (0.140, 0.140), 0.032, (0.0, -Sign, 0.0))
                Conduit(Kit, 'Femur.Loom', [Station, FemurEnd], 0.018, Rings=5, Material=Cable)

            with Kit.On(Name + '.Tibia'):
                Casting(Kit, 'Tibia.Casting', Hull, FemurEnd, TibiaEnd,
                        (0.170, 0.150), (0.100, 0.100), 0.028, (0.0, -Sign, 0.0))

            with Kit.On(Name + '.Tarsus'):
                Barrel(Kit, 'Tarsus', Rubber, Add(TibiaEnd, (0.0, 0.0, 0.040)), (0.0, 0.0, 1.0),
                       0.140, 0.080, Segments=16)
                Slab(Kit, 'Tarsus.Pad', 'ConeRubber', Add(TibiaEnd, (0.0, 0.0, FootZ - TibiaEnd[2])),
                     0.300, 0.220, 0.040, 0.006)

    #-- weld groups -----------------------------------------------------------------------
    Kit.Weld('Body', 'Hull', 'Hull.Deck', 'Hull.Engine', 'Engine.Grille*', 'Beacon*',
             'Sensor.Mast', 'Sensor.Dome', 'Sensor.Vent*')
    Kit.Weld('Cannon', 'Cannon.Breech', 'Cannon.Muzzle', 'Cannon.Shroud', 'Cannon.Mantle',
             'Cannon.Charge')
    for Side in ('Left', 'Right'):
        for Index in range(4):
            Name = 'Leg%s%d' % (Side, Index + 1)
            Kit.Weld(Name, '%s.Coxa.*' % Name, '%s.Femur.*' % Name,
                     '%s.Tibia.*' % Name, '%s.Tarsus.*' % Name)
    for Index in range(1, 5):
        Kit.Weld('Pod%d' % Index, 'Pod%d.*' % Index)

    #-- animation clips -------------------------------------------------------------------
    Patrol = Kit.Motion('Patrol', 12.0, True,
                        'stance shift and sensor scan while holding the checkpoint')
    Patrol.Track('Body', [(0.0, 0.0), (3.0, 8.0), (9.0, -8.0), (12.0, 0.0)])
    Patrol.Track('Sensor', [(0.0, 0.0), (2.0, 22.0), (6.0, -22.0), (10.0, 22.0), (12.0, 0.0)])
    Patrol.Track('Cannon', [(0.0, 0.0), (4.0, 12.0), (8.0, -12.0), (12.0, 0.0)])
    Patrol.Track('PodRing', [(0.0, 0.0), (6.0, 18.0), (12.0, 0.0)])
    for Side in ('Left', 'Right'):
        for Index in range(4):
            Name = 'Leg%s%d' % (Side, Index + 1)
            Phase = 1.0 * Index
            Patrol.Track(Name + '.Coxa', [(0.0, 0.0), (2.0 + Phase, 10.0),
                                          (8.0 + Phase, -10.0), (12.0, 0.0)])
            Patrol.Track(Name + '.Tarsus', [(0.0, 0.0), (2.5 + Phase, 0.010),
                                            (6.5 + Phase, 0.0), (12.0, 0.0)])
            Patrol.Track(Name + '.Tarsus', [(0.0, 0.0), (2.5 + Phase, 0.015),
                                            (6.5 + Phase, 0.0), (12.0, 0.0)])

    Fire = Kit.Motion('FireSalvo', 9.0, False,
                      'elevate cannon, turn pods, fire — then return to patrol stance')
    Fire.Track('Cannon', [(0.0, 0.0), (1.5, 30.0), (4.5, 30.0), (7.5, 0.0), (9.0, 0.0)])
    Fire.Track('PodRing', [(0.0, 0.0), (2.0, 45.0), (5.0, 45.0), (7.5, 0.0), (9.0, 0.0)])
    Fire.Track('Body', [(0.0, 0.0), (2.0, 6.0), (7.0, -6.0), (9.0, 0.0)])

    Stomp = Kit.Motion('Stomp', 6.0, True,
                       'heavy footfall — the walker shifts weight from side to side')
    Stomp.Track('Body', [(0.0, 0.0), (1.5, 4.0), (4.5, -4.0), (6.0, 0.0)])
    for Side in ('Left', 'Right'):
        Sign = 1.0 if Side == 'Left' else -1.0
        for Index in range(4):
            Name = 'Leg%s%d' % (Side, Index + 1)
            Stomp.Track(Name + '.Coxa', [(0.0, 0.0), (1.5, 6.0 * Sign), (4.5, -6.0 * Sign), (6.0, 0.0)])
            Stomp.Track(Name + '.Tarsus', [(0.0, 0.0), (1.5, 0.012), (4.5, 0.0), (6.0, 0.0)])

    Kit.Note("Body.Height sets the walker's stance; Leg.Reach scales the castings.")
    Kit.Note('Cannon.Elevation and Pod.Turn are the FireSalvo travels.')
    return Kit


#----------------------------------------------------------------------------------------------------------------------
#                                             PART 2 — HUMANOID BATTLE FRAME CHECKPOINT
#----------------------------------------------------------------------------------------------------------------------

def BuildHumanoidMecha():
    """📝 A five-metre battle frame, two arms, two legs, turreted head.

       Torso: tapered casting with a cockpit canopy and chest plate.
       Arms: shoulder (yaw+pitch), elbow, wrist — weapon on the right forearm, missile pod
             on the left shoulder.
       Legs: hip, knee, ankle — heavy plate shins, rubber foot pads.
       Head: sensor dome on a pan/tilt neck, beacon on top.
    """
    Kit = Part(
        'HumanoidMecha',
        'Humanoid Battle Frame Checkpoint',
        'Five-metre bipedal battle frame · cockpit canopy · right-arm heavy cannon · '
        'left-shoulder missile pod · turreted head beacon',
        'Bipedal checkpoint mecha: turns, aims its cannon, fires its missile pod, '
        'and stomps its foot pads.')

    Height = Kit.Parameter('Frame.Height', 5.000, 4.200, 6.000,
                           'head top above the ground at rest')
    Reach = Kit.Parameter('Arm.Reach', 1.900, 1.500, 2.400,
                           'shoulder to wrist')
    CannonPitch = Kit.Parameter('Cannon.Pitch', -20.0, -45.0, 30.0,
                                'right cannon elevation')
    PodElev = Kit.Parameter('Pod.Elevation', 0.0, -30.0, 45.0,
                            'left missile pod elevation')

    Hip = 0.950          # waist above the ground
    Waist = (0.0, 0.0, Hip + 0.550)
    ShoulderL = (0.0, 0.420, Hip + 1.050)
    ShoulderR = (0.0, -0.420, Hip + 1.050)
    Neck = (0.0, 0.0, Hip + 1.850)
    HeadTop = Hip + 2.350

    #-- joints ---------------------------------------------------------------------------
    Kit.Joint('Waist', Waist, (0.0, 0.0, 1.0), Kind='Revolute',
              Limits=(-150.0, 150.0), Note='torso yaw')
    Kit.Joint('Neck', Neck, (0.0, 0.0, 1.0), 'Waist', 'Revolute',
              Limits=(-70.0, 70.0), Note='head pan')
    Kit.Joint('Head', Add(Neck, (0.0, 0.0, 0.300)), (0.0, 1.0, 0.0), 'Neck', 'Revolute',
              Limits=(-35.0, 45.0), Note='head tilt')
    Kit.Joint('LShoulder', ShoulderL, (0.0, 1.0, 0.0), 'Waist', 'Revolute',
              Limits=(-100.0, 40.0), Note='left shoulder pitch')
    Kit.Joint('LShoulderYaw', ShoulderL, (0.0, 0.0, 1.0), 'LShoulder', 'Revolute',
              Limits=(-60.0, 60.0), Note='left shoulder yaw')
    Kit.Joint('LElbow', Add(ShoulderL, (Reach.Current * 0.55, 0.0, -0.150)),
              (0.0, 1.0, 0.0), 'LShoulderYaw', 'Revolute',
              Limits=(-5.0, 130.0), Note='left elbow')
    Kit.Joint('LWrist', Add(ShoulderL, (Reach.Current * 1.05, 0.0, -0.300)),
              (1.0, 0.0, 0.0), 'LElbow', 'Revolute',
              Limits=(-90.0, 90.0), Note='left wrist roll')
    Kit.Joint('RShoulder', ShoulderR, (0.0, 1.0, 0.0), 'Waist', 'Revolute',
              Limits=(-40.0, 100.0), Note='right shoulder pitch')
    Kit.Joint('RShoulderYaw', ShoulderR, (0.0, 0.0, 1.0), 'RShoulder', 'Revolute',
              Limits=(-60.0, 60.0), Note='right shoulder yaw')
    Kit.Joint('RElbow', Add(ShoulderR, (Reach.Current * 0.55, 0.0, -0.150)),
              (0.0, 1.0, 0.0), 'RShoulderYaw', 'Revolute',
              Limits=(-5.0, 130.0), Note='right elbow')
    Kit.Joint('RWrist', Add(ShoulderR, (Reach.Current * 1.05, 0.0, -0.300)),
              (1.0, 0.0, 0.0), 'RElbow', 'Revolute',
              Limits=(-90.0, 90.0), Note='right wrist roll')
    for Side, Sign, Base in (('Left', 1.0, ShoulderL), ('Right', -1.0, ShoulderR)):
        HipJ = (Sign * 0.340, 0.0, Hip)
        Kit.Joint('%sHip' % Side, HipJ, (0.0, 1.0, 0.0), 'Waist', 'Revolute',
                  Limits=(-60.0, 30.0), Note='%s hip pitch' % Side)
        Kit.Joint('%sKnee' % Side, Add(HipJ, (0.0, 0.0, -0.550)),
                  (0.0, 1.0, 0.0), '%sHip' % Side, 'Revolute',
                  Limits=(-10.0, 120.0), Note='%s knee' % Side)
        Kit.Joint('%sAnkle' % Side, Add(HipJ, (0.0, 0.0, -0.925)),
                  (1.0, 0.0, 0.0), '%sKnee' % Side, 'Prismatic',
                  Limits=(-0.100, 0.040), Note='%s foot pad' % Side)

    #-- torso ----------------------------------------------------------------------------
    with Kit.On('Waist'):
        Casting(Kit, 'Torso', Hull, (0.0, 0.0, Hip + 0.550), (0.0, 0.0, Hip + 1.650),
                (0.950, 0.750), (0.620, 0.520), 0.048, (1.0, 0.0, 0.0),
                Waist=(0.40, 0.780, 0.620))
        Slab(Kit, 'Torso.Chest', Armour, (0.420, 0.0, Hip + 1.050),
             0.340, 0.600, 0.520, 0.022)
        Slab(Kit, 'Torso.Reactor', 'LampEmissive', (0.450, 0.0, Hip + 1.350),
             0.140, 0.140, 0.100, 0.010)
        #-- cockpit canopy: revolved glass bubble ---------------------------------------
        Kit.Revolve('Torso.Canopy', Glass,
                    FrameAt((0.0, 0.0, Hip + 1.750), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                    RevProfile([(0.0, -0.260), (0.260, -0.060), (0.260, 0.180),
                                (0.0, 0.340)]), 32)
        Slab(Kit, 'Torso.Canopy.Frame', Brushed, (0.0, 0.0, Hip + 1.750),
             0.560, 0.020, 0.400, 0.012)
        Conduit(Kit, 'Torso.Loom', [(0.0, -0.350, Hip + 0.600),
                                    (0.200, -0.350, Hip + 1.000),
                                    (0.400, -0.300, Hip + 1.300)], 0.024, Rings=5)

    #-- head -----------------------------------------------------------------------------
    with Kit.On('Head'):
        HeadSpot = Add(Neck, (0.0, 0.0, 0.300))
        Casting(Kit, 'Head.Casing', Hull, HeadSpot, Add(HeadSpot, (0.0, 0.0, 0.450)),
                (0.420, 0.380), (0.300, 0.300), 0.034, (1.0, 0.0, 0.0))
        Kit.Revolve('Head.Visor', Glass,
                    FrameAt((HeadSpot[0], HeadSpot[1], HeadSpot[2] + 0.150),
                            (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)),
                    RevProfile([(0.0, -0.220), (0.220, 0.0), (0.0, 0.220)]), 32)
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            Kit.Cylinder('Head.Eye%s' % Side, 'LensGlass',
                         Spindle((HeadSpot[0] + 0.100, HeadSpot[1] + Sign * 0.085,
                                  HeadSpot[2] + 0.180), (1.0, 0.0, 0.0)),
                         0.032, 0.018, Segments=16)
        BeaconLight(Kit, 'Head.Beacon', Add(HeadSpot, (0.0, 0.0, 0.480)),
                    Material=Blue, Height=0.070, Radius=0.035)

    #-- arms: shoulder castings, tapered limbs, weapon on right --------------------------
    with Kit.On('LShoulder'):
        Barrel(Kit, 'LShoulder.Yoke', Hull, ShoulderL, (0.0, 0.0, 1.0), 0.170, 0.200,
               Segments=20)
        Casting(Kit, 'LShoulder.Casting', Hull, ShoulderL,
                Add(ShoulderL, (0.0, 0.0, -0.400)), (0.220, 0.160), (0.140, 0.140),
                0.030, (0.0, 1.0, 0.0))
    with Kit.On('LShoulderYaw'):
        Barrel(Kit, 'LShoulder.Hub', Hull, ShoulderL, (0.0, 0.0, 1.0), 0.130, 0.160,
               Segments=18)
    with Kit.On('LElbow'):
        ElbowSpot = Add(ShoulderL, (Reach.Current * 0.55, 0.0, -0.150))
        Casting(Kit, 'LElbow.Joint', Hull, ElbowSpot, Add(ElbowSpot, (0.0, 0.0, -0.250)),
                (0.160, 0.130), (0.110, 0.110), 0.026, (0.0, 0.0, 1.0))
        Barrel(Kit, 'LElbow.Barrel', Hull, ElbowSpot, (1.0, 0.0, 0.0), 0.120, 0.220,
               Segments=16)
    with Kit.On('LWrist'):
        WristSpot = Add(ShoulderL, (Reach.Current * 1.05, 0.0, -0.300))
        Barrel(Kit, 'LWrist.Hub', Hull, WristSpot, (1.0, 0.0, 0.0), 0.100, 0.140,
               Segments=16)
        #-- missile pod on left forearm -------------------------------------------------
        MissilePod(Kit, 'LMissile', Add(WristSpot, (0.050, 0.0, 0.0)), (1.0, 0.0, 0.0),
                   Count=3, Radius=0.080, Length=0.420)

    with Kit.On('RShoulder'):
        Barrel(Kit, 'RShoulder.Yoke', Hull, ShoulderR, (0.0, 0.0, 1.0), 0.170, 0.200,
               Segments=20)
        Casting(Kit, 'RShoulder.Casting', Hull, ShoulderR,
                Add(ShoulderR, (0.0, 0.0, -0.400)), (0.220, 0.160), (0.140, 0.140),
                0.030, (0.0, 1.0, 0.0))
    with Kit.On('RShoulderYaw'):
        Barrel(Kit, 'RShoulder.Hub', Hull, ShoulderR, (0.0, 0.0, 1.0), 0.130, 0.160,
               Segments=18)
    with Kit.On('RElbow'):
        ElbowSpot = Add(ShoulderR, (Reach.Current * 0.55, 0.0, -0.150))
        Casting(Kit, 'RElbow.Joint', Hull, ElbowSpot, Add(ElbowSpot, (0.0, 0.0, -0.250)),
                (0.160, 0.130), (0.110, 0.110), 0.026, (0.0, 0.0, 1.0))
        Barrel(Kit, 'RElbow.Barrel', Hull, ElbowSpot, (1.0, 0.0, 0.0), 0.120, 0.220,
               Segments=16)
    with Kit.On('RWrist'):
        WristSpot = Add(ShoulderR, (Reach.Current * 1.05, 0.0, -0.300))
        Barrel(Kit, 'RWrist.Hub', Hull, WristSpot, (1.0, 0.0, 0.0), 0.100, 0.140,
               Segments=16)
        #-- heavy cannon on right forearm -----------------------------------------------
        Breech = Add(WristSpot, (0.060, 0.0, 0.0))
        Kit.Cylinder('RCannon.Breech', Armour, Spindle(Breech, (1.0, 0.0, 0.0)),
                     0.140, 0.280, Segments=20)
        Kit.Revolve('RCannon.Tube', Armour,
                    Spindle(Add(Breech, (0.260, 0.0, 0.0)), (1.0, 0.0, 0.0)),
                    RevProfile([(0.140, 0.0), (0.115, 0.0), (0.115, 1.100), (0.140, 1.100)]), 20)
        Barrel(Kit, 'RCannon.Shroud', Plate,
               Add(Breech, (0.140, 0.0, 0.0)), (1.0, 0.0, 0.0),
               0.175, 1.000, Segments=20)
        Slab(Kit, 'RCannon.Mantle', Armour, Add(WristSpot, (0.040, -0.160, -0.080)),
             0.070, 0.340, 0.190, 0.012)

    #-- legs: hip, knee, ankle -----------------------------------------------------------
    for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
        HipJ = (Sign * 0.340, 0.0, Hip)
        KneeOff = -0.550          # knee below hip
        AnkleOff = -0.800         # ankle below hip → barrel clears floor, pad on Z = 0
        AnkleZ = Hip + AnkleOff   # ankle joint centre height
        FootZ = 0.025             # foot pad centre → pad bottom exactly on Z = 0

        with Kit.On('%sHip' % Side):
            Barrel(Kit, '%sHip.Barrel' % Side, Hull, HipJ, (0.0, 1.0, 0.0), 0.160, 0.240,
                   Segments=20)
            Slab(Kit, '%sHip.Plate' % Side, Plate, HipJ, 0.240, 0.200, 0.220, 0.014)
        with Kit.On('%sKnee' % Side):
            KneeSpot = Add(HipJ, (0.0, 0.0, KneeOff))
            Casting(Kit, '%sKnee.Joint' % Side, Hull, KneeSpot, Add(KneeSpot, (0.0, 0.0, -0.300)),
                    (0.170, 0.140), (0.110, 0.110), 0.028, (0.0, 1.0, 0.0))
            Barrel(Kit, '%sKnee.Barrel' % Side, Hull, KneeSpot, (0.0, 0.0, 1.0),
                   0.130, 0.200, Segments=16)
        with Kit.On('%sAnkle' % Side):
            AnkleSpot = Add(HipJ, (0.0, 0.0, AnkleOff))
            # ankle joint housing: horizontal barrel, radius clears floor
            Barrel(Kit, '%sAnkle.Barrel' % Side, Hull, AnkleSpot, (1.0, 0.0, 0.0),
                   0.100, 0.140, Segments=16)
            # foot: shin comes down from ankle to pad on the ground
            Foot = Add(AnkleSpot, (Sign * 0.280, 0.0, FootZ - AnkleZ))
            Barrel(Kit, '%sFoot' % Side, Rubber, Foot, (0.0, 0.0, 1.0), 0.160, 0.050,
                   Segments=18)
            Slab(Kit, '%sFoot.Pad' % Side, 'ConeRubber', Foot, 0.360, 0.240, 0.050, 0.006)

    #-- weld groups -----------------------------------------------------------------------
    Kit.Weld('Waist', 'Torso', 'Torso.Chest', 'Torso.Reactor', 'Torso.Canopy',
             'Torso.Canopy.Frame', 'Torso.Loom')
    Kit.Weld('Head', 'Head.Casing', 'Head.Visor', 'Head.Eye*', 'Head.Beacon')
    Kit.Weld('LShoulder', 'LShoulder.Yoke', 'LShoulder.Casting')
    Kit.Weld('LShoulderYaw', 'LShoulder.Hub')
    Kit.Weld('LElbow', 'LElbow.Joint', 'LElbow.Barrel')
    Kit.Weld('LWrist', 'LWrist.Hub', 'LMissile', 'LMissile.*')
    Kit.Weld('RShoulder', 'RShoulder.Yoke', 'RShoulder.Casting')
    Kit.Weld('RShoulderYaw', 'RShoulder.Hub')
    Kit.Weld('RElbow', 'RElbow.Joint', 'RElbow.Barrel')
    Kit.Weld('RWrist', 'RWrist.Hub', 'RCannon', 'RCannon.*')
    for Side in ('Left', 'Right'):
        Kit.Weld('%sHip' % Side, '%sHip.*' % Side)
        Kit.Weld('%sKnee' % Side, '%sKnee.*' % Side)
        Kit.Weld('%sAnkle' % Side, '%sAnkle.*' % Side, '%sFoot.*' % Side)

    #-- animation clips -------------------------------------------------------------------
    Patrol = Kit.Motion('Patrol', 10.0, True,
                        'turn the frame, scan with the head, sway the cannon')
    Patrol.Track('Waist', [(0.0, 0.0), (2.5, 10.0), (7.5, -10.0), (10.0, 0.0)])
    Patrol.Track('Neck', [(0.0, 0.0), (2.0, 18.0), (5.0, -18.0), (8.0, 18.0), (10.0, 0.0)])
    Patrol.Track('Head', [(0.0, 0.0), (3.0, 12.0), (7.0, -12.0), (10.0, 0.0)])
    Patrol.Track('RWrist', [(0.0, 0.0), (4.0, 8.0), (8.0, -8.0), (10.0, 0.0)])
    Patrol.Track('LWrist', [(0.0, 0.0), (5.0, 10.0), (10.0, 0.0)])
    # Patrol turns in place on planted feet — no leg pitch, so the pads never sweep the floor
    Patrol.Track('Waist', [(0.0, 0.0), (2.5, 8.0), (7.5, -8.0), (10.0, 0.0)])

    Aim = Kit.Motion('AimAndFire', 8.0, False,
                     'turn to face, elevate cannon, fire, return')
    Aim.Track('Waist', [(0.0, 0.0), (1.5, 35.0), (5.0, 35.0), (7.5, 0.0), (8.0, 0.0)])
    Aim.Track('Neck', [(0.0, 0.0), (1.0, 25.0), (5.0, 25.0), (7.5, 0.0), (8.0, 0.0)])
    Aim.Track('RWrist', [(0.0, 0.0), (2.0, CannonPitch.Current),
                         (5.0, CannonPitch.Current), (7.0, 0.0), (8.0, 0.0)])
    Aim.Track('LShoulder', [(0.0, -20.0), (2.0, 10.0), (5.0, 10.0), (7.5, -20.0), (8.0, -20.0)])
    Aim.Track('LWrist', [(0.0, 0.0), (2.0, PodElev.Current),
                         (5.0, PodElev.Current), (7.0, 0.0), (8.0, 0.0)])

    Stomp = Kit.Motion('Stomp', 5.0, True,
                       'heavy footfall, alternating feet')
    Stomp.Track('Waist', [(0.0, 0.0), (1.25, 4.0), (3.75, -4.0), (5.0, 0.0)])
    Stomp.Track('LeftAnkle', [(0.0, 0.0), (1.25, 0.015), (3.75, 0.0), (5.0, 0.0)])
    Stomp.Track('RightAnkle', [(0.0, 0.0), (1.25, 0.0), (3.75, 0.015), (5.0, 0.0)])

    Kit.Note('Frame.Height scales the whole battle frame.')
    Kit.Note('Cannon.Pitch and Pod.Elevation are the AimAndFire travels.')
    return Kit


#----------------------------------------------------------------------------------------------------------------------
#                                                REGISTER BUILDERS
#----------------------------------------------------------------------------------------------------------------------

def BuildSpiderMechaPart():
    return BuildSpiderMecha()


def BuildHumanoidMechaPart():
    return BuildHumanoidMecha()
