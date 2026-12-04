#==========================================================================================================================================
#                                                           AIRLOCKS.PY
#==========================================================================================================================================
# 🧩 Ten hydraulic doors: dog-ring airlocks, irises, blast doors, shutters, vault gear and hatches.
#
#    A door is the one machine in this kit that is mostly hole. Everything that makes it read — the ring
#    flange, the dogs, the cleats they slide under, the rams, the guide rollers, the seal — is detail round
#    an opening, so these parts are drawn mechanism first and panel second. The leaf is the last thing
#    added and the first thing the eye forgives.
#
#    Three rules hold across all ten.
#
#    A door has to STAND. The kit's floor contract is min z = 0, and a door frame is a hole in a wall that
#    is not here, so every one of these carries its own feet: a bolted base pad, a knee back to the frame
#    and nothing else touching the floor. That is also why the frames are built as free-standing portals
#    and rings rather than as slabs of bulkhead — the part is the door, not the ship.
#
#    A door that moves has to stay ATTACHED. A leaf hung on rollers keeps its rollers on the rail at every
#    pose; a leaf on a hinge keeps its knuckles interleaved; a dog slides inside a guide that is part of
#    the leaf it is bolted to. The auditor walks every clip, and a leaf that touches only the thing it
#    seals against comes away as an island the moment it opens.
#
#    And the mechanism is STEEL while the leaf is PAINT. Rams, dogs, linkages, flanges and rollers are
#    machined alloy, graphite and chrome; the leaf panels, the striping and the lamp strips carry the
#    colour. That split is what makes a 2 m door read as engineering rather than as a slab.

import math

from Assembly import Part, RoundedRectangle, TorusProfile
from Geometry import (Add, CircleLoop, Cross, Distance, FloorFrame, FrameAt, Normalize, PolygonLoop,
                      Scale, Subtract)
from Parts.Common import Gusset, Knee, Lathe, Outline
from Parts.Cranes import Chevrons, Plate
from Parts.Robots import Barrel, BoltRing, Conduit, Shaft, Slab, Spindle

#-----------------------------------------------------------------------------------------------------------------------
#                                                   FINISHES AND FITS
#-----------------------------------------------------------------------------------------------------------------------

Slip = 0.0004        # the clearance a bored or sliding fit actually has
Steel = 'MachinedAlloy'
Dark = 'RobotGraphite'
Rod = 'PolishedChrome'
Gasket = 'MattPlastic'
Lamp = 'LampEmissive'
Glass = 'SensorGlass'


#-----------------------------------------------------------------------------------------------------------------------
#                                                  HYDRAULICS AND HARDWARE
#-----------------------------------------------------------------------------------------------------------------------


def Thruster(Kit, Caption, Mount, Way, Reach, Back, Forward, RodLink, Case=0.058, Bore=0.032,
             Material=Steel):
    """📝 A straight-line hydraulic ram: the case on whichever link is open now, the rod on `RodLink`.

       Every door here is pushed by one of these, and the thing that makes a ram a ram rather than two
       chrome sticks is that the rod is never out of the case. `Back` and `Forward` are how far the rod
       travels either way from the pose it is drawn in, and the case is sized so that at the far end of
       both the rod still has 100 mm inside the gland and 20 mm of clearance to the blind end. Both are
       asserted here, because the pose this is authored in is the one pose where a bad ram looks right.

       `Reach` is the distance from `Mount` to where the rod's far end lands at rest."""
    Unit = Normalize(Way)
    Inset = Back + 0.030
    Barrel_ = min(Reach - 0.060, max(Back + Forward + 0.150, 0.52 * Reach))
    assert Barrel_ >= Back + Forward + 0.130, (
        '%s: %.0f mm of travel will not fit a case that is only %.0f mm long'
        % (Caption, (Back + Forward) * 1000.0, Barrel_ * 1000.0))
    assert Reach > Barrel_ + 0.050, '%s: the rod has nothing showing at rest' % Caption
    Kit.Cylinder('%s.Case' % Caption, Material, Spindle(Mount, Unit), Case, Barrel_,
                 Inner=Bore + Slip, Segments=18)
    #-- The gland butts the case rather than swallowing it: two skins sharing a plane is a joint the
    #   pair test can read, where a collar that merely encloses a tube is not.
    Barrel(Kit, '%s.Gland' % Caption, 'BrushedSteel', Add(Mount, Scale(Unit, Barrel_ + 0.018)), Unit,
           Case * 1.10, 0.036, Bore=Bore + Slip, Segments=18)
    #-- 📝 The blind end is BEHIND the mount, not 26 mm up the case. A cap drawn inside the
    #   case's own length is in the only place the rod is guaranteed to reach: it is clear at
    #   the pose the ram is authored in and 20 mm through the rod the moment it retracts.
    Barrel(Kit, '%s.Cap' % Caption, 'BrushedSteel', Add(Mount, Scale(Unit, -0.026)), Unit,
           Case * 1.10, 0.052, Segments=18)
    with Kit.On(RodLink):
        Kit.Cylinder('%s.Rod' % Caption, Rod, Spindle(Add(Mount, Scale(Unit, Inset)), Unit), Bore,
                     Reach - Inset, Segments=14)


def Hose(Kit, Caption, Spot, Way, Length_, Radius=0.016):
    """A hydraulic tail off a ram port: a boss and the flexible that leaves it."""
    Unit = Normalize(Way)
    Barrel(Kit, '%s.Boss' % Caption, 'TurnedBrass', Add(Spot, Scale(Unit, 0.012)), Unit,
           Radius * 1.5, 0.044, Segments=12)
    Kit.Cylinder('%s.Tail' % Caption, 'DressPack', Spindle(Add(Spot, Scale(Unit, 0.030)), Unit),
                 Radius, Length_, Segments=12)


def HandWheel(Kit, Caption, Spot, Axis, Radius=0.260, Spokes=5, Stem=0.140,
              Material='SignalRed'):
    """📝 The wheel in the middle of a dogged door: a hub, a tube rim and the spokes between them.

       Drawn as a disc it is a dinner plate. The rim has to be a TORUS and the spokes have to be solid
       bar from the hub out into it, because the one thing an eye knows about a lock wheel is that you
       can see through it."""
    Unit = Normalize(Axis)
    Frame_ = Spindle(Spot, Unit)
    Shaft(Kit, '%s.Hub' % Caption, Steel, Add(Spot, Scale(Unit, -Stem)), Unit, 0.085,
          Stem + 0.060, Segments=22)
    Kit.Revolve('%s.Rim' % Caption, Material, Frame_, TorusProfile(Radius, 0.028), 28)
    Lay = (0.0, 0.0, 1.0) if abs(Unit[2]) < 0.9 else (1.0, 0.0, 0.0)
    Spoke = Kit.Cylinder('%s.Spoke' % Caption, Material, FrameAt(Spot, Lay, Unit), 0.019,
                         Radius + 0.014, Segments=10)
    Kit.Radial(Spoke, Spokes, Spot, Unit)
    return Radius


def Cleat(Kit, Caption, Centre, Axis, Inner, Outer, Face, Mouth, Deep, Count, Material=Dark):
    """📝 The claw a dog slides under: two legs off the frame face and a cap bridging them.

       A dog that merely touches a flat frame is a bolt into fresh air. What a dogged door actually
       closes onto is a cleat with a mouth in it — `Mouth` is the gap the dog slides into, measured
       from `Face`, and the cap overhangs inward to `Inner` so the dog is captured rather than parked.
       One `Radial` array, so the count stays a slider."""
    Unit = Normalize(Axis)
    for Index, Side in enumerate((-1.0, 1.0)):
        Leg = Kit.Profile('%s.Leg%d' % (Caption, Index + 1), Material,
                          FrameAt(Add(Centre, Scale(Unit, Face)), Unit, (0.0, 0.0, 1.0)),
                          PolygonLoop([(Outer, Side * 0.52 * Deep), (Outer, Side * 0.90 * Deep),
                                       (Outer - 0.130, Side * 0.78 * Deep),
                                       (Outer - 0.130, Side * 0.46 * Deep)]), Mouth + 0.055)
        Kit.Radial(Leg, Count, Centre, Unit)
    Cap = Kit.Profile('%s.Cap' % Caption, Material,
                      FrameAt(Add(Centre, Scale(Unit, Face + Mouth)), Unit, (0.0, 0.0, 1.0)),
                      PolygonLoop([(Outer, -0.90 * Deep), (Outer, 0.90 * Deep),
                                   (Inner, 0.52 * Deep), (Inner, -0.52 * Deep)]), 0.055)
    Kit.Radial(Cap, Count, Centre, Unit)


def Rollers(Kit, Caption, Spots, Axis, Radius=0.062, Width=0.058, Material='PowderCoatGrey'):
    """A row of guide rollers in bored cheeks — what a sliding leaf actually runs on."""
    Unit = Normalize(Axis)
    for Index, Spot in enumerate(Spots):
        Barrel(Kit, '%s%d' % (Caption, Index + 1), Material, Spot, Unit, Radius, Width,
               Bore=0.020 + Slip, Segments=20)
        Shaft(Kit, '%s%d.Pin' % (Caption, Index + 1), 'BrushedSteel',
              Add(Spot, Scale(Unit, -0.5 * Width - 0.030)), Unit, 0.020, Width + 0.060, Segments=14)


def LampStrip(Kit, Caption, Centre, Width, Depth, Height, Material=Lamp):
    """A recessed light strip: a dark channel with a lit lens standing just proud of it."""
    Slab(Kit, '%s.Channel' % Caption, 'AnodizedBlack', Centre, Width, Depth, Height, 0.004)
    Slab(Kit, '%s.Lens' % Caption, Material,
         (Centre[0], Centre[1], Centre[2]), Width * 0.94, Depth * 1.30, Height * 0.60, 0.003)


def Placard(Kit, Caption, Centre, Width, Height, Facing=(0.0, 1.0, 0.0), Material='SignFace'):
    """A sign plate standing 8 mm off a flat face, with a dark border behind it."""
    Unit = Normalize(Facing)
    Kit.Profile('%s.Board' % Caption, 'AnodizedBlack', FrameAt(Centre, Unit, (0.0, 0.0, 1.0)),
                RoundedRectangle(Height, Width, 0.018), 0.010, ArcSegments=4)
    Kit.Profile('%s.Face' % Caption, Material,
                FrameAt(Add(Centre, Scale(Unit, 0.010)), Unit, (0.0, 0.0, 1.0)),
                RoundedRectangle(Height * 0.84, Width * 0.88, 0.014), 0.006, ArcSegments=4)


def Footing(Kit, Caption, Spot, Width, Depth, Height, Rise, Face, Material=Dark):
    """📝 What a free-standing door frame stands on: a bolted base pad and a knee back up the frame.

       `Face` is the half thickness of the frame the knee leans against, so the gussets land on steel
       rather than on the paint beside it. A frame on bare pads reads as furniture; the knee is the
       part that says this thing resists a moment."""
    Slab(Kit, '%s.Pad' % Caption, Material, (Spot[0], Spot[1], 0.5 * Height), Width, Depth, Height,
         0.016)
    Bolt = Kit.Prism('%s.Bolt' % Caption, 'BrushedSteel',
                     FloorFrame((Spot[0] + 0.5 * Width - 0.055, Spot[1] + 0.5 * Depth - 0.055,
                                 Height)), 0.020, 6, 0.016)
    Kit.Radial(Bolt, 2, (Spot[0], Spot[1], 0.0), (0.0, 0.0, 1.0), math.pi)
    for Index, Side in enumerate((-1.0, 1.0)):
        Knee(Kit, '%s.Knee%d' % (Caption, Index + 1), (Spot[0], Spot[1] + Side * Face, Height),
             (0.0, Side, 0.0), (0.0, 0.0, 1.0), 0.5 * Depth - Face - 0.020, Rise, 0.022,
             (0.0,), Material)


#=======================================================================================================================
#                                           DOOR 1 — DOG RING AIRLOCK
#=======================================================================================================================


def BuildDogRingAirlock():
    """📝 The pressure door the reference drawing is of: a round leaf in a bolted bulkhead plate, six
       hydraulic dogs reaching out under six cleats, and a davit hinge down one side.

       The dogs are the machine. Each is a bar in a guide on the face of the leaf with its own ram
       behind it, and each slides out under a cleat bolted to the frame — so the door is held by twelve
       pieces of steel that an eye can count, rather than by the fact that two discs happen to touch.

       The order matters and the clip respects it: dogs home, then the leaf swings. Six bars standing
       100 mm proud of the rim will not pass a cleat, so a clip that starts the swing before the dogs
       are back is a door tearing its own locks off — which is exactly what the pose audit reports."""
    Kit = Part(
        'DogRingAirlock',
        'Dog Ring Airlock Door',
        'Hydraulic pressure door · 1.4 m clear bore in a 2 m bolted bulkhead plate · six dogs on six '
        'rams under cast cleats · 92° davit hinge · centre hand wheel and three inspection ports',
        'A heavy round steel airlock door in a square bolted frame, orange leaf with six chrome '
        'hydraulic dog rams around a red hand wheel, standing on two bolted feet.')

    Open_ = Kit.Parameter('Leaf.Swing', 92.0, 0.0, 100.0, 'how far the leaf swings off its seat')
    Draw = Kit.Parameter('Dog.Draw', 0.165, 0.080, 0.200, 'how far each dog pulls back to clear')

    Bore, Rim = 0.700, 0.740                    # clear opening, and the rim of the leaf that covers it
    Face, Leaf = 0.125, 0.240                   # front of the frame plate, front of the leaf
    Seat, Lane = 0.149, 0.274                   # face of the seal, and the dogs' own centre line
    Hinge = (0.880, 0.270, 1.180)
    Middle = (0.0, 0.0, 1.180)

    #-- the frame: a bolted plate with a round hole in it, on two feet ------------------------------------
    Kit.Profile('Frame.Plate', Dark, FrameAt((0.0, -Face, 1.180), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                RoundedRectangle(2.000, 2.000, 0.090), 2.0 * Face, Inner=CircleLoop(Bore, 40),
                ArcSegments=6)
    Barrel(Kit, 'Frame.Seat', Steel, (0.0, -Face - 0.045, 1.180), (0.0, 1.0, 0.0), 0.790, 0.090,
           Bore=Bore, Segments=40)
    #-- 📝 The seal stands 24 mm PROUD of the frame face and the leaf lands on it, which is the
    #   only arrangement that is both a gasket and a body: a ring let into the plate flush is
    #   100% inside it, and the auditor is right to call that one part drawn twice.
    Barrel(Kit, 'Frame.Gasket', Gasket, (0.0, 0.5 * (Face + Seat), 1.180), (0.0, 1.0, 0.0), 0.764,
           Seat - Face, Bore=Bore + 0.012, Segments=40)
    BoltRing(Kit, 'Frame.Bolt', 'BrushedSteel', (0.0, Face, 1.180), (0.0, 1.0, 0.0), 0.880, 24,
             Head=0.030, Thick=0.024)
    #-- 📝 The mouth is measured from the frame face but the dog rides on the LEAF face, 85 mm
    #   further out: a cleat sized off the frame alone is a cap resting on the bars it is meant
    #   to capture.
    Cleat(Kit, 'Frame.Cleat', Middle, (0.0, 1.0, 0.0), 0.780, 1.000, Face, 0.187, 0.260, 6)
    for Index, Side in enumerate((-1.0, 1.0)):
        Footing(Kit, 'Foot%d' % (Index + 1), (Side * 0.740, 0.0, 0.0), 0.460, 0.620, 0.180, 0.300,
                Face)
    #-- the davit: two knuckles on the frame, and the leaf's knuckle between them --------------------
    #-- 📝 Two straps rather than one plate, because the leaf's own arm has to come in BETWEEN
    #   them. A davit drawn as a single bracket is a hinge whose two halves occupy the same
    #   200 mm of air, and the door opens by passing through its own mounting.
    for Index, Step in enumerate((-0.250, 0.250)):
        Slab(Kit, 'Davit.Strap%d' % (Index + 1), Dark,
             (Hinge[0], 0.5 * (Face + Hinge[1]), 1.180 + Step), 0.200, Hinge[1] - Face, 0.180,
             0.016)
        Barrel(Kit, 'Davit.Knuckle%d' % (Index + 1), Steel, (Hinge[0], Hinge[1], 1.180 + Step),
               (0.0, 0.0, 1.0), 0.082, 0.180, Bore=0.034 + Slip, Segments=20)
    Shaft(Kit, 'Davit.Pin', 'BrushedSteel', (Hinge[0], Hinge[1], 1.180 - 0.440), (0.0, 0.0, 1.0),
          0.034, 0.880, Segments=20)
    Placard(Kit, 'Frame.Sign', (-0.640, Face + 0.010, 0.420), 0.420, 0.200)
    for Index, Side in enumerate((-1.0, 1.0)):
        Chevrons(Kit, 'Frame.Hazard%d' % (Index + 1), (Side * 0.570, Face + 0.008, 0.300),
                 (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 0.700, 0.112, 0.240)
    Kit.Weld('Frame.*', 'Foot1.*', 'Foot2.*', 'Davit.*')

    Kit.Joint('Swing', Hinge, (0.0, 0.0, 1.0), None, 'Revolute', (-Open_.Current, 0.0),
              'the leaf swinging off its seat on the davit')

    #-- the leaf, and the six dogs on the face of it ------------------------------------------------------
    with Kit.On('Swing'):
        #-- 📝 Declared FIRST, so this group wins over the one each ram welds for itself: the
        #   cases are sunk 26 mm into the leaf they are bolted to, and a ram that keeps its own
        #   weld group is a cylinder interpenetrating the door it drives.
        Kit.Weld('Leaf.*', 'Wheel.*', 'Dog*.Ram.Case', 'Dog*.Ram.Gland', 'Dog*.Ram.Cap',
                 'Dog*.Guide*')
        Kit.Cylinder('Leaf.Body', 'TrafficOrange', Spindle((0.0, Seat, 1.180), (0.0, 1.0, 0.0)), Rim,
                     Leaf - Seat, Segments=40)
        #-- 📝 170 mm, not 300. The rods lie on this face and sweep 165 mm inwards when the dogs
        #   come home, so every millimetre of boss past the ram mounts is boss the hydraulics
        #   retract straight through — a fault that cannot be seen in the pose it is drawn in.
        Barrel(Kit, 'Leaf.Dish', 'TrafficOrange', (0.0, Leaf + 0.026, 1.180), (0.0, 1.0, 0.0), 0.170,
               0.052, Segments=28)
        Rib = Kit.Profile('Leaf.Rib', 'CraneOrange',
                          FrameAt((0.0, Leaf, 1.180), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0)),
                          PolygonLoop([(0.120, -0.052), (0.400, -0.030), (0.400, 0.030),
                                       (0.120, 0.052)]), 0.040)
        Kit.Radial(Rib, 6, Middle, (0.0, 1.0, 0.0), 2.0 * math.pi)
        #-- The arm stops INSIDE the knuckle and nowhere near the pin: a plate run out to the
        #   hinge centre is a hinge whose leaf is threaded on its own pivot.
        Kit.Profile('Leaf.Arm', Dark,
                    FrameAt((0.0, Leaf - 0.070, 1.180), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0)),
                    PolygonLoop([(0.600, -0.090), (0.830, -0.072), (0.830, 0.072),
                                 (0.600, 0.090)]), 0.110)
        Barrel(Kit, 'Leaf.Knuckle', Steel, (Hinge[0], Hinge[1], 1.180), (0.0, 0.0, 1.0), 0.082,
               0.320, Bore=0.034 + Slip, Segments=20)
        HandWheel(Kit, 'Wheel', (0.0, 0.372, 1.180), (0.0, 1.0, 0.0), 0.250, 5)
        #-- 📝 The ports are blisters on the face, not holes through it. A profile takes ONE
        #   inner loop, so a leaf with three bores in it is not a thing this kernel can cut —
        #   and a lens dropped into a disc with no hole under it reads as 100% buried, which is
        #   exactly what it is. The glass stands proud of its own ring instead.
        Port = Kit.Cylinder('Leaf.Port', Steel,
                            Spindle((0.520, Leaf - 0.010, 1.180), (0.0, 1.0, 0.0)), 0.110, 0.070,
                            Inner=0.072, Segments=20)
        Glazing = Kit.Cylinder('Leaf.Glass', Glass,
                               Spindle((0.520, Leaf + 0.018, 1.180), (0.0, 1.0, 0.0)), 0.074,
                               0.058, Segments=20)
        for Record in (Port, Glazing):
            Kit.Radial(Record, 3, Middle, (0.0, 1.0, 0.0))

    #-- six dogs, each in its guide, each on its own ram --------------------------------------------------
    for Index in range(6):
        Turn = math.pi / 6.0 + Index * math.pi / 3.0
        Out = (math.cos(Turn), 0.0, math.sin(Turn))
        Across = Cross(Out, (0.0, 1.0, 0.0))
        Base = Add(Middle, Scale(Out, 0.600))
        with Kit.On('Swing'):
            for Side, Step in enumerate((-0.126, 0.126)):
                Kit.Profile('Dog%d.Guide%d' % (Index + 1, Side + 1), Steel,
                            FrameAt(Add(Add(Base, Scale(Across, Step)), (0.0, Leaf, 0.0)),
                                    (0.0, 1.0, 0.0), Out),
                            RoundedRectangle(0.230, 0.044, 0.012), 0.078, ArcSegments=4)
        Kit.Joint('Dog%d' % (Index + 1), Base, Out, 'Swing', 'Prismatic', (-Draw.Current, 0.0),
                  'dog %d sliding out under its cleat' % (Index + 1))
        with Kit.On('Dog%d' % (Index + 1)):
            Kit.Profile('Dog%d' % (Index + 1), 'BrushedSteel',
                        FrameAt(Add(Base, (0.0, Leaf, 0.0)), (0.0, 1.0, 0.0), Out),
                        PolygonLoop([(-0.040, -0.100), (0.300, -0.082), (0.300, 0.082),
                                     (-0.040, 0.100)]), 0.068)
        with Kit.On('Swing'):
            Thruster(Kit, 'Dog%d.Ram' % (Index + 1),
                     Add(Add(Middle, Scale(Out, 0.185)), (0.0, Lane, 0.0)), Out, 0.420,
                     Draw.Current, 0.0, 'Dog%d' % (Index + 1), Case=0.052, Bore=0.028)

    #-- the clips ---------------------------------------------------------------------------------------
    Lock = Kit.Motion('Undog', 8.0, True, 'the six dogs come home and go back out again')
    Cycle = Kit.Motion('Open Door', 16.0, True, 'undog, swing the leaf clear, and seal it again')
    for Index in range(6):
        Name = 'Dog%d' % (Index + 1)
        Start = 0.4 * Index
        Lock.Track(Name, [(0.0, 0.0), (0.6 + Start, 0.0), (2.4 + Start, -Draw.Current),
                          (5.0, -Draw.Current), (7.0, 0.0), (8.0, 0.0)])
        Cycle.Track(Name, [(0.0, 0.0), (0.4 + Start, 0.0), (2.2 + Start, -Draw.Current),
                           (12.4, -Draw.Current), (14.6, 0.0), (16.0, 0.0)])
    Cycle.Track('Swing', [(0.0, 0.0), (4.6, 0.0), (8.0, -Open_.Current), (10.0, -Open_.Current),
                          (12.4, 0.0), (16.0, 0.0)])

    Kit.Note('The dogs are home before the leaf moves: a bar standing 100 mm past the rim does not '
             'pass a cleat, and the clip is keyframed so it never tries.')
    return Kit


#=======================================================================================================================
#                                              DOOR 2 — IRIS HATCH
#=======================================================================================================================


def BuildIrisHatch():
    """📝 A blast iris: eight wedge gates that drive straight out of a 720 mm bore into a 2.9 m ring,
       four on each of two layers, every one on its own 370 mm hydraulic ram.

       The first draft of this part was the iris everybody pictures — eight petals rotating on eight
       pins round a pivot circle — and it is not buildable at this size, for a reason worth writing
       down. A petal has to reach across the bore, so it passes over its neighbours' pivots: measured
       in the drawing, a petal's body came within 95 mm of the next pin along. In a camera that is
       fine, because the blades are shim steel in one plane and the pins are 2 mm high. Here each
       blade is 34 mm thick on its own layer, so every pin would have to be tall enough to reach
       its own blade and would then be standing in the path of all the blades below it. Eight posts
       and eight petals cannot share 880 mm of radius.

       So the gates slide instead of swinging, which is what a blast iris does anyway. Each is a
       sector on a prismatic joint along its own radius, and the two layers are 40 mm apart so the
       1° of angular overlap between neighbours closes the aperture without two bodies ever meeting.
       That overlap is the whole trick: one layer alone leaves eight gaps, two interleaved layers
       leave none, and you can read which is which because they are painted differently.

       The ram length is not a style choice. A single-stage ram is a little over twice its stroke —
       the rod has to be as long as the travel and still be buried in a case at both ends — so a
       370 mm gate needs a metre of cylinder behind it, and eight of those are what set the ring's
       1.44 m radius. The hole is small and the machine around it is enormous, which is exactly how
       a pressure iris looks in real life."""
    Kit = Part(
        'IrisHatch',
        'Iris Blast Hatch',
        'Eight-gate hydraulic blast iris · 720 mm clear bore in a 2.9 m ring · two interleaved layers '
        'of four sector gates · one 370 mm ram each with guide rails, lamp bar and bolted legs',
        'A round steel blast iris, eight yellow and orange wedge gates closed on the centre of a heavy '
        'grey ring, eight chrome hydraulic rams radiating outwards, standing on two bolted legs.')

    Shift = Kit.Parameter('Gate.Shift', 0.370, 0.220, 0.420, 'how far each gate drives out of the bore')

    Hub, Bore, Ring = 1.620, 0.360, 1.440       # bore centre height, clear radius, outer radius
    #-- 📝 The two layers are NOT the same width. 42° of near gate inside 50° of far gate still
    #   overlaps by 1° at every seam, and it buys the far layer's guide rails 4° of room to
    #   reach the face of the ring without standing on the near layer's gates.
    Span = (math.radians(21.0), math.radians(25.0))
    Near, Far = 0.026, 0.400                    # blunt tip and outer end of a gate, closed
    Stand, Reach = 1.380, 0.980                 # the ram's mount radius and how far its rod reaches in
    High = 0.150                                # every ram's axis, above the face of the ring
    Deck = (0.002, 0.042)                       # the two gate layers; the ring's front face is y = 0
    Base = (0.000, 0.040)                       # and the guide rails that flank them
    Middle = (0.0, 0.0, Hub)

    #-- the ring, the legs under it and the band round it -------------------------------------------------
    Kit.Profile('Frame.Ring', Dark, FrameAt((0.0, -0.140, Hub), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                CircleLoop(Ring, 56), 0.140, Inner=CircleLoop(Bore, 32), ArcSegments=6)
    Barrel(Kit, 'Frame.Rim', Steel, (0.0, -0.070, Hub), (0.0, 1.0, 0.0), Ring + 0.046, 0.160,
           Bore=Ring, Segments=56)
    Barrel(Kit, 'Frame.Seat', Gasket, (0.0, -0.148, Hub), (0.0, 1.0, 0.0), Bore + 0.070, 0.028,
           Bore=Bore, Segments=32)
    BoltRing(Kit, 'Frame.Bolt', 'BrushedSteel', (0.0, 0.0, Hub), (0.0, 1.0, 0.0), 1.330, 24,
             Head=0.028, Thick=0.022)
    for Index, Side in enumerate((-1.0, 1.0)):
        Leg = Side * 0.760
        Rise = Hub - math.sqrt(Ring ** 2 - Leg ** 2) + 0.040
        Slab(Kit, 'Leg%d' % (Index + 1), Dark, (Leg, 0.0, 0.5 * (0.150 + Rise)), 0.230, 0.300,
             Rise - 0.150, 0.018)
        Footing(Kit, 'Foot%d' % (Index + 1), (Leg, 0.0, 0.0), 0.420, 0.560, 0.150, 0.240, 0.150)
    #-- 📝 The lamp bar is sunk 21 mm into the crown on purpose: a flat bar laid across a 1.5 m radius
    #   touches it at one point, and a light that touches its own frame at one point is a light that
    #   floats the moment anything is re-sized.
    LampStrip(Kit, 'Frame.Lamp', (0.0, -0.070, Hub + 1.465 + 0.022), 0.500, 0.060, 0.044)
    Placard(Kit, 'Frame.Sign', (-0.760, 0.158, 0.330), 0.200, 0.110)

    #-- eight gates: four on the near layer, four on the far one ------------------------------------------
    Static = ['Frame.*', 'Leg1', 'Leg2', 'Foot1.*', 'Foot2.*', 'Guide*']
    for Index in range(8):
        Turn = Index * math.pi / 4.0
        Out = (math.cos(Turn), 0.0, math.sin(Turn))
        Lift, Wide = Deck[Index % 2], Span[Index % 2]
        Name = 'Gate%d' % (Index + 1)
        Static.extend(['%s.Ram.Case' % Name, '%s.Ram.Gland' % Name, '%s.Ram.Cap' % Name,
                       '%s.Feed.*' % Name])

        #-- the rails this gate runs between, and the saddles its ram sits on
        for Side, Edge in enumerate((-1.0, 1.0)):
            Lean = Turn + Edge * Wide
            Along = (math.cos(Lean), 0.0, math.sin(Lean))
            Over = (-math.sin(Lean), 0.0, math.cos(Lean))
            Kit.Profile('Guide%d.Rail%d' % (Index + 1, Side + 1), Steel,
                        FrameAt(Add(Add(Middle, Scale(Along, 0.5975)), Scale(Over, Edge * 0.016)),
                                (0.0, 1.0, 0.0), Along),
                        RoundedRectangle(0.465, 0.030, 0.006), 0.038, Start=Base[Index % 2],
                        ArcSegments=3)
            if Index % 2:
                #-- 📝 A far rail cannot reach the ring anywhere near the bore. It lives in the
                #   1° of overlap, and that wedge is roofed by the near layer's gate out to
                #   770 mm of travel — so its one leg down to the face stands at 810 mm, past
                #   the far end of everything the near gate does.
                Kit.Profile('Guide%d.Post%d' % (Index + 1, Side + 1), Steel,
                            FrameAt(Add(Add(Middle, Scale(Along, 0.810)),
                                        Scale(Over, Edge * 0.016)), (0.0, 1.0, 0.0), Along),
                            RoundedRectangle(0.044, 0.030, 0.006), 0.042, ArcSegments=3)
        for Side, Spot in enumerate((0.950, 1.300)):
            Kit.Profile('Guide%d.Saddle%d' % (Index + 1, Side + 1), Dark,
                        FrameAt(Add(Middle, Scale(Out, Spot)), (0.0, 1.0, 0.0), Out),
                        RoundedRectangle(0.140, 0.120, 0.012), 0.100, ArcSegments=3)

        Kit.Joint(Name, Add(Middle, Scale(Out, Far)), Out, None, 'Prismatic', (0.0, Shift.Current),
                  'gate %d driving out of the bore' % (Index + 1))
        with Kit.On(Name):
            #-- the sector itself, drawn in its own radial frame: x runs out, y runs across
            Kit.Profile(Name, 'CraneYellow' if Index % 2 else 'CraneOrange',
                        FrameAt((0.0, Lift, Hub), (0.0, 1.0, 0.0), Out),
                        PolygonLoop([(Near * math.cos(Wide), -Near * math.sin(Wide)),
                                     (Far * math.cos(Wide), -Far * math.sin(Wide)),
                                     (Far * math.cos(Wide), Far * math.sin(Wide)),
                                     (Near * math.cos(Wide), Near * math.sin(Wide))]), 0.034)
            #-- 📝 The lug stops 100 mm short of the rod's own gland. It is the one body on a long
            #   stroke that can collide with the cylinder driving it, and it does so at the END of
            #   the travel — the pose nobody authors in.
            Kit.Profile('%s.Lug' % Name, Steel,
                        FrameAt(Add(Add(Middle, Scale(Out, 0.356)), (0.0, Lift + 0.034, 0.0)),
                                (0.0, 1.0, 0.0), Out),
                        RoundedRectangle(0.112, 0.120, 0.010), High + 0.036 - Lift - 0.034,
                        ArcSegments=3)
            Kit.Weld(Name, '%s.Lug' % Name, '%s.Ram.Rod' % Name)
        Thruster(Kit, '%s.Ram' % Name, Add(Add(Middle, Scale(Out, Stand)), (0.0, High, 0.0)),
                 Scale(Out, -1.0), Reach, Shift.Current, 0.0, Name, Case=0.058, Bore=0.034)
        Hose(Kit, '%s.Feed' % Name,
             Add(Add(Middle, Scale(Out, 1.160)), (0.0, High + 0.056, 0.0)), (0.0, 1.0, 0.0), 0.170)

    Kit.Weld(*Static)

    #-- the clips -----------------------------------------------------------------------------------------
    Iris = Kit.Motion('Iris Open', 9.0, True, 'all eight gates together, which is what an iris does')
    Stagger = Kit.Motion('Stagger', 14.0, True, 'the same move layer by layer, to read the two decks')
    for Index in range(8):
        Name = 'Gate%d' % (Index + 1)
        Iris.Track(Name, [(0.0, 0.0), (0.8, 0.0), (3.6, Shift.Current), (5.4, Shift.Current),
                          (8.2, 0.0), (9.0, 0.0)])
        Lead = 0.9 * (Index % 2) + 0.35 * (Index // 2)
        Stagger.Track(Name, [(0.0, 0.0), (0.6 + Lead, 0.0), (2.8 + Lead, Shift.Current),
                             (8.0, Shift.Current), (10.2 + Lead * 0.4, 0.0), (14.0, 0.0)])

    Kit.Note('Two layers 40 mm apart on a 45° pitch, 42° of near gate and 50° of far: the 1° of '
             'overlap at every seam is what closes the aperture, and no two gates ever touch.')
    return Kit


#=======================================================================================================================
#                                        DOOR 3 — BI-PARTING BLAST DOOR
#=======================================================================================================================


def BuildBiPartingBlastDoor():
    """📝 The painted one: two 700 mm leaves hung off an overhead rail, parting in the middle under a
       lit header, with a metre and a third of hydraulic cylinder behind each one.

       Those cylinders are the honest part of the drawing. A single-stage ram is a little over twice
       its stroke — the rod is as long as the travel and has to stay buried in the case at both ends of
       it — so a 560 mm leaf needs 1.36 m of cylinder lying along the beam, and the beam has to be long
       enough to park the leaf and the cylinder both. Doors like this are mostly the machinery that
       moves them, and the kit's pose audit agrees: shorten the ram to something that looks neat and
       the rod leaves the gland halfway through the clip.

       The leaves hang. Four rollers on a flat rail take the weight, the bottom edge runs 4 mm clear of
       its own threshold, and a kerb either side keeps it in plane without ever touching it — which is
       what lets the audit walk the whole opening cycle without a single body grazing another."""
    Kit = Part(
        'BiPartingBlastDoor',
        'Bi-Parting Blast Door',
        'Two-leaf hydraulic blast door · 1.1 m clear opening in a 3.4 m portal · overhead rollers on a '
        'flat rail · one 1.36 m ram per leaf · hazard striping, header lamp and threshold kerbs',
        'A heavy industrial blast door with two yellow steel leaves parted in the middle of a dark '
        'portal frame, black and yellow hazard striping, lit header and two long chrome rams on top.')

    Run = Kit.Parameter('Leaf.Run', 0.560, 0.200, 0.600, 'how far each leaf runs off the opening')

    Wide, Thick = 0.700, 0.150                  # one leaf
    Reach = 1.420                               # mount to rod tip, which is 2.5 x the stroke

    #-- the portal: a threshold slab on the floor, two posts, a lintel and the rail beam over them -------
    Slab(Kit, 'Frame.Sill', Dark, (0.0, -0.060, 0.055), 3.400, 0.460, 0.110, 0.012)
    for Index, Side in enumerate((-1.0, 1.0)):
        Slab(Kit, 'Frame.Post%d' % (Index + 1), Dark, (Side * 0.700, -0.190, 1.160), 0.300, 0.200,
             2.100, 0.014)
        Slab(Kit, 'Frame.Leg%d' % (Index + 1), Dark, (Side * 1.560, -0.190, 1.281), 0.240, 0.200,
             2.342, 0.014)
        Slab(Kit, 'Frame.Kerb%d' % (Index + 1), Steel, (0.0, Side * 0.108, 0.155), 3.400, 0.036,
             0.090, 0.008)
        for Step, Lean in enumerate((-1.0, 1.0)):
            Knee(Kit, 'Frame.Brace%d%d' % (Index + 1, Step + 1),
                 (Side * 1.560, -0.190 + Lean * 0.100, 0.110), (0.0, Lean, 0.0), (0.0, 0.0, 1.0),
                 0.090, 0.300, 0.022, (0.0,), Dark)
    Slab(Kit, 'Frame.Lintel', Dark, (0.0, -0.190, 2.331), 1.700, 0.200, 0.242, 0.014)
    Slab(Kit, 'Frame.Rail', Steel, (0.0, 0.000, 2.407), 3.400, 0.080, 0.090, 0.006)
    Slab(Kit, 'Frame.Beam', Dark, (0.0, -0.110, 2.536), 3.400, 0.300, 0.168, 0.014)
    #-- 📝 The header lamp hides 18 mm inside the lintel. Anything standing proud of that face is in
    #   the plane the leaf hangers sweep through, and a light fitting is not a thing to park there.
    LampStrip(Kit, 'Frame.Lamp', (0.0, -0.108, 2.300), 1.400, 0.040, 0.070)
    Placard(Kit, 'Frame.Sign', (-0.700, -0.086, 1.700), 0.240, 0.140, (0.0, -1.0, 0.0))

    Static = ['Frame.*']
    for Index, Side in enumerate((-1.0, 1.0)):
        Name = 'Leaf%d' % (Index + 1)
        Hub = Side * 0.352                      # the closed centre line of this leaf
        Stand = Side * 1.560                    # where its ram is anchored
        Static.extend(['%s.Ram.Case' % Name, '%s.Ram.Gland' % Name, '%s.Ram.Cap' % Name,
                       '%s.Feed.*' % Name, '%s.Saddle*' % Name])
        #-- 📝 Two brackets up on the rail, both OUTBOARD of where the roller hangers travel to,
        #   and a third that reaches the cylinder from over the top. Anything bolted between the
        #   rail and the leaf is in a lane 560 mm of door sweeps through twice a clip.
        for Step, Spot in enumerate((1.520, 1.340)):
            Slab(Kit, '%s.Saddle%d' % (Name, Step + 1), Dark, (Side * Spot, 0.095, 2.315), 0.120,
                 0.130, 0.150, 0.010)
        Slab(Kit, '%s.Saddle3' % Name, Dark, (Side * 0.950, 0.150, 2.480), 0.120, 0.300, 0.056,
             0.008)
        Slab(Kit, '%s.Saddle4' % Name, Dark, (Side * 0.950, 0.300, 2.390), 0.120, 0.100, 0.230,
             0.008)

        Kit.Joint(Name, (Hub, 0.0, 1.164), (Side, 0.0, 0.0), None, 'Prismatic', (0.0, Run.Current),
                  'leaf %d running off the opening' % (Index + 1))
        with Kit.On(Name):
            Kit.Weld(Name, '%s.Nose' % Name, '%s.Rib*' % Name, '%s.Hazard*' % Name,
                     '%s.Lamp.*' % Name, '%s.Sign.*' % Name, '%s.Hanger*' % Name,
                     '%s.Roller*' % Name, '%s.Lug' % Name, '%s.Ram.Rod' % Name)
            Slab(Kit, Name, 'CraneYellow', (Hub, 0.0, 1.164), Wide, Thick, 2.100, 0.010)
            Slab(Kit, '%s.Nose' % Name, Steel, (Side * 0.018, 0.0, 1.164), 0.032, Thick + 0.020,
                 2.100, 0.006)
            for Step, Lane in enumerate((-0.290, 0.290)):
                Slab(Kit, '%s.Rib%d' % (Name, Step + 1), 'CraneOrange', (Hub + Lane, 0.090, 1.164),
                     0.060, 0.030, 1.920, 0.008)
            #-- 📝 Striping and lamp both sit in the 580 mm between the stiffeners. A decal laid over
            #   a rib is a decal with a step in it, and this kit has no texture stage to hide that.
            Chevrons(Kit, '%s.Hazard' % Name, (Hub, 0.070, 0.330), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0),
                     0.480, 0.200, 0.160)
            LampStrip(Kit, '%s.Lamp' % Name, (Hub, 0.072, 1.960), 0.420, 0.030, 0.056)
            Placard(Kit, '%s.Sign' % Name, (Hub, 0.071, 1.420), 0.300, 0.150)
            for Step, Lane in enumerate((-0.250, 0.250)):
                Slab(Kit, '%s.Hanger%d' % (Name, Step + 1), Dark, (Hub + Lane, 0.0, 2.247), 0.160,
                     0.140, 0.074, 0.010)
            Rollers(Kit, '%s.Roller' % Name, [(Hub - 0.250, 0.0, 2.300), (Hub + 0.250, 0.0, 2.300)],
                    (0.0, 1.0, 0.0), 0.062, 0.058)
            Slab(Kit, '%s.Lug' % Name, Steel, (Stand - Side * Reach, 0.140, 2.275), 0.112, 0.240,
                 0.130, 0.010)
        Thruster(Kit, '%s.Ram' % Name, (Stand, 0.200, 2.300), (-Side, 0.0, 0.0), Reach, Run.Current,
                 0.0, Name, Case=0.058, Bore=0.034)
        Hose(Kit, '%s.Feed' % Name, (Stand - Side * 0.150, 0.258, 2.300), (0.0, 0.0, 1.0), 0.180)

    Kit.Weld(*Static)

    Part_ = Kit.Motion('Part Doors', 10.0, True, 'both leaves off the opening and back onto the seal')
    Crack = Kit.Motion('Crack Open', 6.0, True, 'a hand width of gap, which is all a pressure check gets')
    for Index in range(2):
        Name = 'Leaf%d' % (Index + 1)
        Part_.Track(Name, [(0.0, 0.0), (0.8, 0.0), (4.2, Run.Current), (6.0, Run.Current),
                           (9.2, 0.0), (10.0, 0.0)])
        Crack.Track(Name, [(0.0, 0.0), (0.6, 0.0), (2.2, 0.110), (3.8, 0.110), (5.4, 0.0),
                           (6.0, 0.0)])

    Kit.Note('The leaves hang 4 mm clear of their own threshold: the rollers carry the weight and the '
             'kerbs keep the plane, so nothing drags across the sill through either clip.')
    return Kit


#=======================================================================================================================
#                                          DOOR 4 — SLIDING PLUG DOOR
#=======================================================================================================================


def BuildSlidingPlugDoor():
    """📝 A plug door on a screw: the slab unseats 110 mm straight backwards, then runs 1.62 m sideways
       on a lead screw and two bogies.

       Two prismatic joints in series, which is the whole point of the part — `Plug` hangs off `Slide`,
       so the carriage carries the slab and the slab moves relative to the carriage. The rams that
       unseat it therefore stand on the carriage and push a rod that belongs to the slab; build them
       the other way round and the cylinders ride the leaf they are supposed to be moving.

       It is screw-driven because 1.62 m of travel cannot be a ram. A cylinder has to be twice its
       stroke; a screw only has to be as long as the journey, and the nut is a block with a hole in
       it. That difference is why every long linear machine in a real plant is a screw and every short
       one is hydraulic — both are on this part, 300 mm apart.

       The threshold is 620 mm off the floor, which is not a style choice either: a floor-running slab
       needs its rail, its wheels, its screw and its carriage deck somewhere, and the only place they
       all fit is under the opening. That is exactly why a ship's bulkhead door is stepped over rather
       than walked through."""
    Kit = Part(
        'SlidingPlugDoor',
        'Sliding Plug Door',
        'Screw-driven sliding plug door · 1.2 m x 1.48 m stepped opening · the slab unseats 110 mm on '
        'two rams then runs 1.62 m on a lead screw · bogies on a floor rail and four guide rollers',
        'A thick orange steel plug door slid open beside its opening in a grey bulkhead wall, riding '
        'on a long lead screw and two wheeled bogies, with hydraulic rams behind the slab.')

    Travel = Kit.Parameter('Slab.Travel', 1.620, 0.800, 1.700, 'how far the slab runs off the opening')
    Unseat = Kit.Parameter('Slab.Unseat', 0.110, 0.060, 0.140, 'how far it comes off the seal first')

    Wall, Mouth = -0.160, 0.600                 # front face of the wall, and half the clear opening
    Deck, Crown = 0.620, 2.100                  # the stepped sill and the soffit of the opening
    Back, Reach = 0.600, 0.460                  # the plug rams: mount depth and rod reach
    Mid, Line = 1.375, 0.300                    # the wall's own centre, and the screw's lane
    Hole = PolygonLoop([(Deck - Mid, -Mouth), (Crown - Mid, -Mouth), (Crown - Mid, Mouth),
                        (Deck - Mid, Mouth)])

    #-- the wall, its seat, and the floor rail everything else stands on ---------------------------------
    Kit.Profile('Frame.Wall', Dark, FrameAt((0.0, Wall - 0.260, Mid), (0.0, 1.0, 0.0),
                                            (0.0, 0.0, 1.0)),
                RoundedRectangle(2.450, 2.200, 0.030), 0.260, Inner=Hole, ArcSegments=4)
    Kit.Profile('Frame.Seat', Gasket, FrameAt((0.0, Wall, Mid), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
                PolygonLoop([(Deck - Mid - 0.080, -Mouth - 0.080),
                             (Crown - Mid + 0.080, -Mouth - 0.080),
                             (Crown - Mid + 0.080, Mouth + 0.080),
                             (Deck - Mid - 0.080, Mouth + 0.080)]), 0.020, Inner=Hole)
    for Index, Side in enumerate((-1.0, 1.0)):
        Footing(Kit, 'Foot%d' % (Index + 1), (Side * 0.880, Wall - 0.130, 0.0), 0.420, 0.440, 0.150,
                0.200, 0.130)
    #-- 📝 The rail runs 10 mm under the wall's own foot pads on purpose. The slab is the only
    #   other thing touching the wall, and it leaves — so without that overlap the whole wall
    #   becomes a second island the moment the plug rams fire.
    Slab(Kit, 'Frame.Rail', Steel, (0.900, 0.150, 0.060), 3.600, 0.460, 0.120, 0.010)
    Chevrons(Kit, 'Frame.Hazard', (0.0, Wall - 0.006, 2.280), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0),
             1.560, 0.160, 0.260)
    Placard(Kit, 'Frame.Sign', (-0.880, Wall - 0.004, 1.700), 0.260, 0.150)

    #-- the lead screw, between two pillow blocks, with its thread as one live array ----------------------
    Kit.Joint('Screw', (0.0, Line, 0.240), (1.0, 0.0, 0.0), None, 'Revolute', (-3600.0, 3600.0),
              'the lead screw turning the carriage along')
    with Kit.On('Screw'):
        Shaft(Kit, 'Screw', Rod, (-0.950, Line, 0.240), (1.0, 0.0, 0.0), 0.045, 3.600, Segments=20)
        Thread = Kit.Revolve('Screw.Thread', Rod, FrameAt((-0.760, Line, 0.240), (1.0, 0.0, 0.0)),
                             TorusProfile(0.046, 0.010), 20)
        Kit.Linear(Thread, 36, (1.0, 0.0, 0.0), 0.090)
        Kit.Weld('Screw', 'Screw.Thread')
    for Index, Spot in enumerate((-0.850, 2.580)):
        Barrel(Kit, 'Frame.Block%d' % (Index + 1), Dark, (Spot, Line, 0.240), (1.0, 0.0, 0.0), 0.120,
               0.090, Bore=0.045 + Slip, Segments=20)
    Kit.Weld('Frame.*', 'Foot1.*', 'Foot2.*')

    #-- the carriage: two bogies, the nut, and the posts that carry the guide rollers ---------------------
    Kit.Joint('Slide', (0.0, 0.0, 0.300), (1.0, 0.0, 0.0), None, 'Prismatic', (0.0, Travel.Current),
              'the carriage running the slab off the opening')
    with Kit.On('Slide'):
        Kit.Weld('Carriage.*', 'Bogie*', 'Plug*.Case', 'Plug*.Gland', 'Plug*.Cap', 'Feed*.*')
        Slab(Kit, 'Carriage.Beam', Dark, (0.0, 0.300, 0.425), 1.960, 0.800, 0.130, 0.012)
        #-- 📝 A nut is a block with a HOLE in it, and the loop is drawn off centre so the block can
        #   reach the deck above without reaching the rail below. A solid slab dropped over a screw
        #   is the one defect in this kit that stays invisible until something turns.
        Kit.Profile('Carriage.Nut', Steel, FrameAt((-0.100, Line, 0.240), (1.0, 0.0, 0.0),
                                                   (0.0, 0.0, 1.0)),
                    PolygonLoop([(-0.100, -0.100), (0.160, -0.100), (0.160, 0.100), (-0.100, 0.100)]),
                    0.200, Inner=CircleLoop(0.062, 20))
        for Index, Side in enumerate((-1.0, 1.0)):
            Slab(Kit, 'Carriage.Post%d' % (Index + 1), Dark, (Side * 0.830, 0.000, 1.195), 0.060,
                 0.200, 1.410, 0.010)
            Knee(Kit, 'Carriage.Stay%d' % (Index + 1), (Side * 0.860, 0.000, 0.490), (Side, 0.0, 0.0),
                 (0.0, 0.0, 1.0), 0.180, 0.300, 0.020, (-0.070, 0.070), Dark)
            Rollers(Kit, 'Bogie%d' % (Index + 1),
                    [(Side * 0.520, 0.020, 0.240), (Side * 0.520, 0.160, 0.240)], (0.0, 1.0, 0.0),
                    0.120, 0.070)
            for Step, Lane in enumerate((-0.030, 0.210)):
                Barrel(Kit, 'Carriage.Cheek%d%d' % (Index + 1, Step + 1), Dark,
                       (Side * 0.520, Lane, 0.240), (0.0, 1.0, 0.0), 0.075, 0.030,
                       Bore=0.020 + Slip, Segments=18)
            Rollers(Kit, 'Carriage.Guide%d' % (Index + 1),
                    [(Side * 0.790, 0.080, 0.900), (Side * 0.790, 0.080, 1.700)], (0.0, 0.0, 1.0),
                    0.030, 0.150)
        for Index, Lane in enumerate((-0.450, 0.450)):
            Slab(Kit, 'Carriage.Mount%d' % (Index + 1), Dark, (Lane, Back + 0.030, 0.600), 0.180,
                 0.120, 0.260, 0.014)

    #-- the slab itself, on the plug joint ----------------------------------------------------------------
    Kit.Joint('Plug', (0.0, 0.0, Mid), (0.0, 1.0, 0.0), 'Slide', 'Prismatic', (0.0, Unseat.Current),
              'the slab coming off its seal before it runs')
    with Kit.On('Plug'):
        Kit.Weld('Slab', 'Slab.*', 'Lamp.*', 'Sign.*', 'Plug*.Rod')
        Slab(Kit, 'Slab', 'TrafficOrange', (0.0, 0.0, 1.460), 1.520, 0.280, 1.920, 0.014)
        Kit.Profile('Slab.Boss', Steel, FrameAt((0.0, -0.140, Mid), (0.0, -1.0, 0.0), (0.0, 0.0, 1.0)),
                    PolygonLoop([(Deck - Mid + 0.012, -Mouth + 0.012),
                                 (Crown - Mid - 0.012, -Mouth + 0.012),
                                 (Crown - Mid - 0.012, Mouth - 0.012),
                                 (Deck - Mid + 0.012, Mouth - 0.012)]), 0.024)
        for Index, Lane in enumerate((-0.560, 0.560)):
            Slab(Kit, 'Slab.Rib%d' % (Index + 1), 'CraneOrange', (Lane, 0.158, 1.460), 0.080, 0.036,
                 1.760, 0.010)
        Chevrons(Kit, 'Slab.Hazard', (0.0, 0.134, 0.740), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), 0.900,
                 0.220, 0.300)
        LampStrip(Kit, 'Lamp', (0.0, 0.146, 2.280), 0.860, 0.040, 0.070)
        Placard(Kit, 'Sign', (0.0, 0.136, 1.700), 0.320, 0.170)

    #-- the plug rams stand on the carriage and push a rod that belongs to the slab ----------------------
    with Kit.On('Slide'):
        for Index, Lane in enumerate((-0.450, 0.450)):
            Thruster(Kit, 'Plug%d' % (Index + 1), (Lane, Back, 0.600), (0.0, -1.0, 0.0), Reach,
                     Unseat.Current, 0.0, 'Plug', Case=0.052, Bore=0.030)
            Hose(Kit, 'Feed%d' % (Index + 1), (Lane, Back + 0.020, 0.666), (0.0, 0.0, 1.0), 0.160)

    #-- the clips ------------------------------------------------------------------------------------------
    Cycle = Kit.Motion('Unplug and Run', 16.0, True, 'off the seal, along the wall, and back onto it')
    Seal = Kit.Motion('Seal Check', 7.0, True, 'the plug stroke on its own, which is the seal working')
    Cycle.Track('Plug', [(0.0, 0.0), (0.6, 0.0), (2.6, Unseat.Current), (12.6, Unseat.Current),
                         (15.2, 0.0), (16.0, 0.0)])
    Cycle.Track('Slide', [(0.0, 0.0), (3.0, 0.0), (7.2, Travel.Current), (8.6, Travel.Current),
                          (12.4, 0.0), (16.0, 0.0)])
    Cycle.Track('Screw', [(0.0, 0.0), (3.0, 0.0), (7.2, 1080.0), (8.6, 1080.0), (12.4, 0.0),
                          (16.0, 0.0)])
    Seal.Track('Plug', [(0.0, 0.0), (0.8, 0.0), (2.8, Unseat.Current), (4.4, Unseat.Current),
                        (6.4, 0.0), (7.0, 0.0)])

    Kit.Note('The screw turns three full revolutions for the run and the plug rams hold still while '
             'it does: the clip keyframes the unseat clear of the slide at both ends.')
    return Kit
