#=======================================================================================================================
#                                                           CRANES.PY
#=======================================================================================================================
# 🧩 Four cranes for the heavy bay of a mega factory: a 24 m span container-spreader gantry and a hydraulic
#    grab crane hung from the 12 m roof steel, and two machines that stand on the slab — a pillar jib with a
#    telescoping boom and modular counterweights, and a trailer-mounted telescopic boom crane.
#
#    A crane is a structure first and a machine second, and the thing that makes one read as forty tonnes of
#    steel rather than a toy is that every load path is visible: the runway hangs off the roof, the end truck
#    rides the bottom flange of the runway, the bridge hangs off the truck, the trolley rides the bridge, the
#    rope leaves the drum and goes down to the block, and the block carries the spreader. Draw any one of
#    those as a box parked next to its neighbour and the whole thing turns into set dressing.
#
#    Everything here is modelled in the rest pose, which for a crane is always the LOWEST pose it has: the
#    container is on the deck, the grab is closed on the floor, the hook is down. That is not an aesthetic
#    choice — the kit's floor contract says a part's lowest point IS its declared plane, so a clip that
#    lowered the hook from a raised rest pose would drive the load through the slab on frame one.

import math

from Assembly import Part, RoundedRectangle, SpinAbout
from Geometry import (Add, CircleLoop, Cross, Distance, Dot, FrameAt, Length, Normalize,
                      PolygonLoop, Scale, Subtract)
from Parts.Common import Beam, Gusset, Lathe, Outline, Section, Sleeve
from Parts.Containers import CornerCasting, CorrugatedWall, RibbedRoof

#-----------------------------------------------------------------------------------------------------------------------
#                                                       BAY DIMENSIONS
#-----------------------------------------------------------------------------------------------------------------------

Slip = 0.0004        # the clearance a pinned or bored fit actually has
Roof = 12.000        # underside of the roof steel: what a ceiling-mounted crane bolts to
Span = 24.000        # runway centre to runway centre across the heavy bay
Rope = 0.0220        # hoist rope radius — 44 mm, which is a 60 t fall


#-----------------------------------------------------------------------------------------------------------------------
#                                                   SECTIONS AND MEMBERS
#-----------------------------------------------------------------------------------------------------------------------


def Spindle(Spot, Axis, Hint=None):
    """A frame at `Spot` with +z along `Axis`: the frame everything turned or bored is drawn in."""
    return FrameAt(Spot, Axis, Hint)


def WideFlange(Deep, Width, Web, Flange, Lower=None):
    """📝 The point list of a rolled I-section, drawn in a `Section` frame (local x is world up, local y runs
       across the member).

       An underslung crane runs its wheels on the INSIDE of the bottom flange, so the runway cannot be a box
       — the section has to have a bottom flange with daylight above it on both sides of the web. That is the
       whole reason this profile exists rather than another call to `Beam`."""
    Lower = Width if Lower is None else Lower
    High, Top, Base, Half = 0.5 * Deep, 0.5 * Width, 0.5 * Lower, 0.5 * Web
    return [(-High, -Base), (-High, Base), (-High + Flange, Base), (-High + Flange, Half),
            (High - Flange, Half), (High - Flange, Top), (High, Top), (High, -Top),
            (High - Flange, -Top), (High - Flange, -Half), (-High + Flange, -Half), (-High + Flange, -Base)]


def Rolled(Target, Caption, Material, Centre, Heading, Length_, Deep, Width, Web, Flange, Lower=None):
    """An I-section lying along `Heading`, measured from the MIDDLE of the member — a 25 m bridge girder is
       placed by where its span is centred, never by where one end happens to start."""
    Spot = Add(Centre, Scale(Normalize(Heading), -0.5 * Length_))
    return Target.Profile(Caption, Material, Section(Spot, Heading),
                          PolygonLoop(WideFlange(Deep, Width, Web, Flange, Lower)), Length_)


def Girder(Target, Caption, Material, Centre, Heading, Length_, Deep, Wide, Wall=0.0180, Round=0.0120):
    """A welded box girder, placed by the middle of the member: a closed rectangular tube, which is what
       every bridge, boom and spreader beam in this file is made of."""
    Spot = Add(Centre, Scale(Normalize(Heading), -0.5 * Length_))
    return Beam(Target, Caption, Material, Spot, Heading, Length_, Wide, Deep, Round, Bore=Wall)


def Ribs(Target, Caption, Material, Spot, Heading, Count, Pitch, Deep, Wide, Thick=0.0220):
    """A live array of diaphragm stiffeners standing out from a girder web. Steel this long is always
       stiffened, and the array is what tells the eye how long `this long` is."""
    Rib = Target.Profile(Caption, Material, Section(Spot, Heading),
                         RoundedRectangle(Deep, Wide, 0.0140), Thick, ArcSegments=4)
    return Target.Linear(Rib, Count, Heading, Pitch)


def Plate(Target, Caption, Material, Centre, Width, Depth, Height, Round=0.0, Hint=(1.0, 0.0, 0.0)):
    """A flat plate centred on `Centre`, measured along world x, y and z."""
    return Target.Profile(Caption, Material,
                          FrameAt((Centre[0], Centre[1], Centre[2] - 0.5 * Height), (0.0, 0.0, 1.0), Hint),
                          RoundedRectangle(Width, Depth, Round), Height,
                          ArcSegments=4 if Round > 0.0 else 10)


def Barrel(Target, Caption, Material, Centre, Axis, Radius, Width, Bore=None, Segments=28):
    """A turned cylinder centred on `Centre` with its axis along `Axis`."""
    Base = Add(Centre, Scale(Normalize(Axis), -0.5 * Width))
    return Target.Cylinder(Caption, Material, Spindle(Base, Axis), Radius, Width, Inner=Bore,
                           Segments=Segments)


def Shaft(Target, Caption, Material, Start, Axis, Radius, Length_, Bore=None, Segments=20):
    """A shaft or pin running from `Start` along `Axis`."""
    return Target.Cylinder(Caption, Material, Spindle(Start, Axis), Radius, Length_, Inner=Bore,
                           Segments=Segments)


#-----------------------------------------------------------------------------------------------------------------------
#                                                   RUNNING AND REEVING GEAR
#-----------------------------------------------------------------------------------------------------------------------


def CraneWheel(Target, Caption, Centre, Axis, Tread, Width, Flange, Bore, Lip=0.038,
               Lips=(True, True), Material='ForgedSteel'):
    """📝 A crane wheel, bored to its axle. `Centre` is the middle of the TREAD and `Axis` points outboard.

       The guide lips are added outside the tread rather than carved out of it, and either of them can be
       left off, because an underslung truck runs its wheels on the inside of a beam's bottom flange: a lip
       that sits over that plate instead of past its edge is a wheel milling a groove in the runway, and
       nothing in the still will show it."""
    Facing = Normalize(Axis)
    Low = Lip if Lips[0] else 0.0
    High = Low + Width
    Total = High + (Lip if Lips[1] else 0.0)
    Base = Add(Centre, Scale(Facing, -(Low + 0.5 * Width)))
    Points = [(Bore, 0.0)]
    if Lips[0]:
        Points += [(Flange, 0.0), (Flange, Lip)]
    Points += [(Tread, Low), (Tread, High)]
    if Lips[1]:
        Points += [(Flange, High), (Flange, Total)]
    Points.append((Bore, Total))
    return Target.Revolve(Caption, Material, Spindle(Base, Facing), Lathe(Points), 26)


def Sheave(Target, Caption, Centre, Axis, Radius, Width, Bore, Material='ForgedSteel'):
    """A grooved rope pulley. The groove is turned into the rim, because a rope lying on a flat drum edge is
       the detail that gives away a crane modelled from a photograph."""
    Facing = Normalize(Axis)
    Base = Add(Centre, Scale(Facing, -0.5 * Width))
    Groove = 0.6 * Rope
    return Target.Revolve(Caption, Material, Spindle(Base, Facing), Lathe([
        (Bore, 0.0), (Radius, 0.0), (Radius, 0.34 * Width), (Radius - Groove, 0.5 * Width),
        (Radius, 0.66 * Width), (Radius, Width), (Bore, Width)]), 28)


def Drum(Target, Caption, Centre, Axis, Radius, Length_, Bore, Material='ForgedSteel', Flange=0.080):
    """A rope drum with a flange at each end."""
    Facing = Normalize(Axis)
    Base = Add(Centre, Scale(Facing, -0.5 * Length_))
    Rim = Radius + Flange
    return Target.Revolve(Caption, Material, Spindle(Base, Facing), Lathe([
        (Bore, 0.0), (Rim, 0.0), (Rim, 0.060), (Radius, 0.060),
        (Radius, Length_ - 0.060), (Rim, Length_ - 0.060), (Rim, Length_), (Bore, Length_)]), 30)


def Fall(Target, Caption, Top, Bottom, Radius=Rope, Material='WireRope'):
    """One vertical fall of hoist rope between two world points."""
    Run = Subtract(Bottom, Top)
    return Target.Cylinder(Caption, Material, Spindle(Bottom, Scale(Normalize(Run), -1.0)),
                           Radius, Length(Run), Segments=10)


def RopeSocket(Target, Caption, Spot, Radius=0.075, Height=0.230, Material='ForgedSteel'):
    """The bored boss a rope end is terminated in. Bored, so the rope goes INTO it."""
    Sleeve(Target, Caption, Spot, (0.0, 0.0, 1.0), Rope + Slip, Radius, Height, Material, 0.0060, 18)


def ForgedHook(Target, Caption, Spot, Reach=0.620, Radius=0.090, Material='ForgedSteel'):
    """📝 A forged ramshorn hook: the shank, the swivel nut, and the hook itself swept as a pipe round an arc.

       `Spot` is the top of the shank. A hook drawn as a bent box is the one piece of a crane everybody has
       seen close up, so it gets the only free-form sweep in the file."""
    Shaft(Target, '%s.Shank' % Caption, Material, Spot, (0.0, 0.0, -1.0), 0.072, 0.260, Segments=18)
    Barrel(Target, '%s.Nut' % Caption, Material, (Spot[0], Spot[1], Spot[2] - 0.300), (0.0, 0.0, 1.0),
           0.130, 0.090, Segments=12)
    Centre = (Spot[0], Spot[1], Spot[2] - 0.300 - Reach * 0.52)
    Points = []
    #-- 276 degrees, not 250: the sweep has to END on the shank's own axis, inside the nut. Stop it short
    #   and the horn is a banana floating under a bolt — which is exactly what the auditor called it.
    for Step in range(13):
        Angle = math.radians(-96.0 + 276.0 * Step / 12.0)
        Points.append((Centre[0] + Reach * 0.52 * math.sin(Angle), Centre[1],
                       Centre[2] - Reach * 0.52 * math.cos(Angle)))
    Target.Pipe('%s.Horn' % Caption, Material, Points, Radius, 12)
    Target.Weld('%s.Shank' % Caption, '%s.Nut' % Caption, '%s.Horn' % Caption)


def HookBlock(Target, Caption, Spot, Cheek=0.520, Wide=0.480, Sheaves=2, Material='CraneOrange'):
    """A bottom block: two cheek plates, the sheaves between them on a pin, and the hook under it."""
    Pin = (Spot[0], Spot[1], Spot[2] - Cheek * 0.52)
    for Index, Side in enumerate((-1.0, 1.0)):
        Plate(Target, '%s.Cheek%d' % (Caption, Index + 1), Material,
              (Spot[0], Spot[1] + Side * (0.5 * Wide + 0.030), Spot[2] - Cheek * 0.40),
              0.900, 0.060, Cheek * 1.30, 0.120, Hint=(1.0, 0.0, 0.0))
    Shaft(Target, '%s.Pin' % Caption, 'BrushedSteel',
          (Pin[0], Pin[1] - 0.5 * Wide - 0.080, Pin[2]), (0.0, 1.0, 0.0), 0.075, Wide + 0.160)
    for Index in range(Sheaves):
        Offset = (Index - 0.5 * (Sheaves - 1)) * 0.200
        #-- The sheave is sized off the cheek, because the yoke is Cheek * 0.49 under the pin: any bigger
        #   and the rope wheel is cutting through the yoke plate and the hook shank under it.
        Sheave(Target, '%s.Sheave%d' % (Caption, Index + 1), (Pin[0], Pin[1] + Offset, Pin[2]),
               (0.0, 1.0, 0.0), Cheek * 0.40, 0.150, 0.075 + Slip)
    Plate(Target, '%s.Yoke' % Caption, Material, (Spot[0], Spot[1], Spot[2] - Cheek * 1.08),
          0.420, Wide + 0.180, 0.140, 0.040)
    ForgedHook(Target, '%s.Hook' % Caption, (Spot[0], Spot[1], Spot[2] - Cheek * 1.14))
    Target.Weld('%s.Cheek1' % Caption, '%s.Cheek2' % Caption, '%s.Yoke' % Caption)


#-----------------------------------------------------------------------------------------------------------------------
#                                                      LIVERY AND SIGNALS
#-----------------------------------------------------------------------------------------------------------------------


def Chevrons(Target, Caption, Spot, Heading, Normal, Length_, Height, Pitch=0.420, Thick=0.0120,
             Slant=0.42, Material='HazardStripe'):
    """📝 A hazard band: a live array of slanted plates standing a few millimetres off a painted face.

       Stripes are paint in the real world, and paint has no thickness — but this kit has no texture stage,
       so a hazard band has to be geometry. Twelve millimetres is the thickness of the applied tape it is
       pretending to be, which is also thin enough that it never reads as a separate part."""
    Carrier = FrameAt(Spot, Normal, Heading)
    Count = max(2, int(Length_ // Pitch))
    Lean = Slant * 0.5 * Height
    Wide = 0.46 * Pitch
    Stripe = Target.Profile(Caption, Material, Carrier.ShiftedLocal((-0.5 * (Count - 1) * Pitch, 0.0, 0.0)),
                            PolygonLoop([(-Wide - Lean, -0.5 * Height), (Wide - Lean, -0.5 * Height),
                                         (Wide + Lean, 0.5 * Height), (-Wide + Lean, 0.5 * Height)]),
                            Thick)
    return Target.Linear(Stripe, Count, Heading, Pitch)


def Beacon(Target, Caption, Spot, Radius=0.110, Height=0.240):
    """The rotating amber beacon every moving crane in a factory is required to carry."""
    Target.Cylinder('%s.Base' % Caption, 'RobotGraphite', Spindle(Spot, (0.0, 0.0, 1.0)),
                    Radius, 0.060, Segments=18)
    Target.Cylinder('%s.Lens' % Caption, 'WarningAmber',
                    Spindle((Spot[0], Spot[1], Spot[2] + 0.060), (0.0, 0.0, 1.0)),
                    Radius * 0.92, Height - 0.120, Segments=18)
    Crown, Steps = Radius * 0.92, 5
    Target.Revolve('%s.Cap' % Caption, 'RobotGraphite',
                   Spindle((Spot[0], Spot[1], Spot[2] + Height - 0.060), (0.0, 0.0, 1.0)),
                   Lathe([(0.0, 0.0), (Crown, 0.0)] +
                         [(Crown * math.cos(0.5 * math.pi * Step / Steps),
                           0.060 * math.sin(0.5 * math.pi * Step / Steps))
                          for Step in range(1, Steps + 1)]), 18)


def Walkway(Target, Caption, Spot, Heading, Length_, Width=0.900, Rail=1.100, Posts=8,
            Material='GalvanisedSteel'):
    """📝 A bolted maintenance walkway: grating, a toe board and a two-rail handrail on live arrays.

       Nothing says `this is twenty-four metres long` like a handrail with stanchions at a human pitch beside
       it. `Spot` is the centre of the deck, `Heading` runs along it, and the rail goes up on the side the
       frame's local +y points at."""
    Way = Normalize(Heading)
    Lane = Normalize(Cross((0.0, 0.0, 1.0), Way))
    Start = Add(Spot, Scale(Way, -0.5 * Length_))
    Deck = Target.Profile('%s.Grating' % Caption, Material, Section(Start, Way),
                          RoundedRectangle(0.0400, Width, 0.0080), Length_, ArcSegments=3)
    Edge = Add(Start, Scale(Lane, 0.5 * Width - 0.030))
    Target.Profile('%s.Toe' % Caption, Material,
                   Section((Edge[0], Edge[1], Edge[2] + 0.0750), Way),
                   RoundedRectangle(0.1100, 0.0100, 0.0030), Length_, ArcSegments=3)
    Pitch = Length_ / (Posts - 1)
    Root = Add(Edge, Scale(Way, 0.5 * Pitch))
    Post = Target.Cylinder('%s.Stanchion' % Caption, Material,
                           Spindle((Root[0], Root[1], Root[2] + 0.020), (0.0, 0.0, 1.0)),
                           0.0260, Rail, Segments=10)
    Target.Linear(Post, Posts - 1, Way, Pitch)
    for Index, Up in enumerate((Rail, 0.56 * Rail)):
        Target.Cylinder('%s.Rail%d' % (Caption, Index + 1), Material,
                        Spindle((Edge[0], Edge[1], Edge[2] + Up), Way), 0.0240, Length_, Segments=10)
    return Deck


#-----------------------------------------------------------------------------------------------------------------------
#                                                      HYDRAULIC RAMS
#-----------------------------------------------------------------------------------------------------------------------


def SignedAngle(From, To, Axis):
    """The angle in degrees from `From` to `To` measured about `Axis`, both projected into its plane."""
    Way = Normalize(Axis)
    A = Normalize(Subtract(From, Scale(Way, Dot(From, Way))))
    B = Normalize(Subtract(To, Scale(Way, Dot(To, Way))))
    return math.degrees(math.atan2(Dot(Cross(A, B), Way), Dot(A, B)))


class RamFit:
    """📝 The solved pose of a hydraulic ram, so a cylinder can span a joint without lying about it.

       A ram drawn as a barrel on the fixed part and a rod on the moving part comes apart the moment the
       joint turns: the rod leaves the barrel sideways. The honest rig is the real one — the barrel is on a
       trunnion of its own and the rod slides inside it — which means two extra links per ram and an exact
       answer for both of them at every keyframe. That is what `At` returns."""

    def __init__(self, Pivot, Push, Trunnion, Axis, Eye):
        self.Pivot, self.Push = Pivot, Push
        self.Trunnion, self.Axis, self.Eye = Trunnion, Axis, Eye
        self.Rest = Subtract(Eye, Trunnion)
        self.Reach = Length(self.Rest)

    def At(self, Point):
        """Degrees for the barrel trunnion and metres for the rod, to put the rod eye on `Point`."""
        Now = Subtract(Point, self.Trunnion)
        return SignedAngle(self.Rest, Now, self.Axis), Length(Now) - self.Reach

    def Track(self, Motion, Origin, Axis, Keys, Steps=4):
        """Drive this ram from the keys of the revolute joint whose arm carries its eye."""
        Angles, Pushes = [], []
        for Index in range(len(Keys) - 1):
            (T0, V0), (T1, V1) = Keys[Index], Keys[Index + 1]
            for Step in range(Steps if Index else 0, Steps):
                Blend = Step / Steps
                Smooth = Blend * Blend * (3.0 - 2.0 * Blend)
                Time = T0 + (T1 - T0) * Blend
                Value = V0 + (V1 - V0) * Smooth
                Spot = SpinAbout(self.Eye, Origin, Axis, math.radians(Value))
                Turn, Out = self.At(Spot)
                Angles.append((Time, Turn))
                Pushes.append((Time, Out))
        Spot = SpinAbout(self.Eye, Origin, Axis, math.radians(Keys[-1][1]))
        Turn, Out = self.At(Spot)
        Angles.append((Keys[-1][0], Turn))
        Pushes.append((Keys[-1][0], Out))
        Motion.Track(self.Pivot, Angles)
        Motion.Track(self.Push, Pushes)
        return self


def Ram(Kit, Name, Trunnion, Axis, Eye, Parent=None, Barrel_=0.110, Rod=0.062, Stroke=0.600,
        Swing=70.0, Material='CraneOrange'):
    """📝 A hydraulic ram built as two links: the barrel on its trunnion and the rod sliding inside it.

       Returns a `RamFit` that solves both links for a wanted eye position."""
    Reach = Distance(Trunnion, Eye)
    Way = Normalize(Subtract(Eye, Trunnion))
    Kit.Joint('%s.Pivot' % Name, Trunnion, Axis, Parent, 'Revolute', (-Swing, Swing),
              'ram barrel trunnion')
    Kit.Joint('%s.Push' % Name, Trunnion, Way, '%s.Pivot' % Name, 'Prismatic', (-Stroke, Stroke),
              'rod out of the barrel')

    Seal = Rod / math.cos(math.pi / 20.0) + Slip         # the gland GRIPS the rod: that is the contact
    Hang = Barrel_ + 0.090                               # the trunnion has to come out past the barrel
    with Kit.On('%s.Pivot' % Name):
        Barrel(Kit, '%s.Barrel' % Name, Material, Add(Trunnion, Scale(Way, 0.5 * Reach * 0.60)), Way,
               Barrel_, Reach * 0.60, Bore=Rod + 0.0060, Segments=20)
        Barrel(Kit, '%s.Gland' % Name, 'MachinedAlloy', Add(Trunnion, Scale(Way, Reach * 0.60)), Way,
               Barrel_ * 1.06, 0.070, Bore=Seal, Segments=20)
        Barrel(Kit, '%s.Foot' % Name, 'RobotGraphite', Trunnion, Axis, Barrel_ * 1.20, 0.190,
               Bore=0.052 + Slip, Segments=18)
        Shaft(Kit, '%s.Trunnion' % Name, 'BrushedSteel',
              Add(Trunnion, Scale(Normalize(Axis), -Hang)), Axis, 0.052, 2.0 * Hang)
        Kit.Weld('%s.Barrel' % Name, '%s.Gland' % Name, '%s.Foot' % Name, '%s.Trunnion' % Name)

    with Kit.On('%s.Push' % Name):
        Rodded = Add(Trunnion, Scale(Way, Reach * 0.58))
        Barrel(Kit, '%s.Rod' % Name, 'PolishedChrome',
               Add(Rodded, Scale(Way, 0.5 * (Reach - Reach * 0.58))), Way, Rod, Reach - Reach * 0.58,
               Segments=16)
        Barrel(Kit, '%s.Eye' % Name, 'RobotGraphite', Eye, Axis, Rod * 1.70, 0.170,
               Bore=0.046 + Slip, Segments=18)
        Shaft(Kit, '%s.Pin' % Name, 'BrushedSteel', Add(Eye, Scale(Normalize(Axis), -0.140)), Axis,
              0.046, 0.280)
        Kit.Weld('%s.Rod' % Name, '%s.Eye' % Name, '%s.Pin' % Name)

    return RamFit('%s.Pivot' % Name, '%s.Push' % Name, Trunnion, Axis, Eye)


#-----------------------------------------------------------------------------------------------------------------------
#                                                     THE SLUNG CONTAINER
#-----------------------------------------------------------------------------------------------------------------------


def Twistlock(Target, Caption, Spot, Drop=0.072, Material='ForgedSteel'):
    """📝 The spreader's twistlock: a 56 mm shank down through the corner casting's 124 × 64 aperture, with
       the lock head turned across inside it. `Spot` is the top of the shank, on the spreader's landing pad.

       The head lives in the casting and nowhere else. Hung a few centimetres lower it is inside the corner
       POST, which is solid steel — and because a twistlock is the one part of this crane nobody can see
       once the box is on, that is a mistake that survives every render ever made of it."""
    Shaft(Target, '%s.Shank' % Caption, Material, Spot, (0.0, 0.0, -1.0), 0.0280, Drop, Segments=14)
    Plate(Target, '%s.Head' % Caption, Material, (Spot[0], Spot[1], Spot[2] - Drop - 0.022),
          0.1100, 0.0520, 0.0440, 0.0080)
    Target.Weld('%s.Shank' % Caption, '%s.Head' % Caption)


def SlungContainer(Target, Caption, Centre, Length_, Width, Height, Skin, Steel='WeatheredSteel'):
    """📝 A forty-foot high cube hanging under the spreader, built the way a container is built: eight corner
       castings, the posts and rails welded between them, and corrugated sheet skinned on.

       The crane needs it. A spreader is twelve metres of grey steel with four pins on it, and without a box
       locked into those pins nobody can tell what they are looking at."""
    Half, Side, Base = 0.5 * Length_, 0.5 * Width, Centre[2]
    Shift = (Centre[0], Centre[1])

    def At(X, Y, Z):
        return (Shift[0] + X, Shift[1] + Y, Base + Z)

    for Index, (SignX, SignY, Level) in enumerate(
            [(X, Y, Z) for Z in (0.0590, Height - 0.0590) for Y in (-1.0, 1.0) for X in (-1.0, 1.0)]):
        CornerCasting(Target, '%s.Casting%d' % (Caption, Index + 1), Steel,
                      At(SignX * (Half - 0.0890), SignY * (Side - 0.0810), Level))

    for Index, (SignX, SignY) in enumerate([(X, Y) for Y in (-1.0, 1.0) for X in (-1.0, 1.0)]):
        Beam(Target, '%s.Post%d' % (Caption, Index + 1), Skin,
             At(SignX * (Half - 0.0600), SignY * (Side - 0.0450), 0.1180),
             (0.0, 0.0, 1.0), Height - 0.2360, 0.0900, 0.0800, 0.0120)

    for Index, SignY in enumerate((-1.0, 1.0)):
        Beam(Target, '%s.RailTop%d' % (Caption, Index + 1), Skin,
             At(-Half + 0.1180, SignY * (Side - 0.0380), Height - 0.0640), (1.0, 0.0, 0.0),
             Length_ - 0.2360, 0.0760, 0.1080, 0.0100)
        Beam(Target, '%s.RailLow%d' % (Caption, Index + 1), Skin,
             At(-Half + 0.1180, SignY * (Side - 0.0340), 0.0900), (1.0, 0.0, 0.0),
             Length_ - 0.2360, 0.0680, 0.1240, 0.0090)

    Gauge = 0.6000
    Spans = max(2, int((Length_ - 0.6) // Gauge) + 1)
    Cross_ = Beam(Target, '%s.Cross' % Caption, Steel,
                  At(-0.5 * (Spans - 1) * Gauge, -Side + 0.0400, 0.0960), (0.0, 1.0, 0.0),
                  Width - 0.0800, 0.0600, 0.1100, 0.0060)
    Target.Linear(Cross_, Spans, (1.0, 0.0, 0.0), Gauge)
    Target.Profile('%s.Deck' % Caption, 'Plywood',
                   FrameAt(At(0.0, 0.0, 0.1320), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                   RoundedRectangle(Length_ - 0.2400, Width - 0.1360, 0.0080), 0.0280, ArcSegments=4)

    CorrugatedWall(Target, '%s.Side1' % Caption, Skin, At(0.0, -Side + 0.0390, 0.1500),
                   (-1.0, 0.0, 0.0), Length_ - 0.1800, Height - 0.2500)
    CorrugatedWall(Target, '%s.Side2' % Caption, Skin, At(0.0, Side - 0.0390, 0.1500),
                   (1.0, 0.0, 0.0), Length_ - 0.1800, Height - 0.2500)
    CorrugatedWall(Target, '%s.Nose' % Caption, Skin, At(-Half + 0.0390, 0.0, 0.1500),
                   (0.0, 1.0, 0.0), Width - 0.1600, Height - 0.2500, Margin=0.1200)
    CorrugatedWall(Target, '%s.Doors' % Caption, Skin, At(Half - 0.0390, 0.0, 0.1500),
                   (0.0, -1.0, 0.0), Width - 0.1600, Height - 0.2500, Margin=0.1200)
    RibbedRoof(Target, '%s.Roof' % Caption, Skin, At(0.0, 0.0, 0.0), Length_ - 0.2360,
               Width - 0.0900, Base + Height - 0.0260)

    for Index, SignY in enumerate((-1.0, 1.0)):
        for Pair, Offset in enumerate((0.3300, 0.8600)):
            Target.Cylinder('%s.Bar%d%d' % (Caption, Index + 1, Pair + 1), Steel,
                            Spindle(At(Half - 0.0215, SignY * Offset, 0.1700), (0.0, 0.0, 1.0)),
                            0.0180, Height - 0.3000, Segments=10)

    Target.Weld('%s.Casting1' % Caption, '%s.Casting*' % Caption, '%s.Post*' % Caption,
                '%s.Rail*' % Caption, '%s.Cross' % Caption, '%s.Deck' % Caption,
                '%s.Side*' % Caption, '%s.Nose*' % Caption, '%s.Doors*' % Caption,
                '%s.Roof*' % Caption, '%s.Bar*' % Caption)


#=======================================================================================================================
#                                           CRANE 1 — CEILING CONTAINER GANTRY
#=======================================================================================================================


def BuildContainerGantryCrane():
    """📝 A 24 m span, 60 tonne container crane hung from the roof steel of a heavy bay.

       The whole machine hangs: the runway beams bolt to the underside of the roof, the end trucks run on the
       INSIDE of their bottom flanges, the bridge hangs off the trucks, and the trolley hangs off the bridge.
       That is what `ceiling mounted` has to mean in a twelve metre bay — put the bridge on top of its rails
       the way a floor-standing crane does and the trolley ends up three metres above the roof."""
    Kit = Part(
        'ContainerGantryCrane',
        'Ceiling Container Gantry Crane',
        'Underslung twin-girder bridge crane · 24 m span · 60 t spreader · roof-mounted runways at 12 m · '
        'four-fall reeving onto a 40 ft telescopic spreader with twistlocks and flippers',
        'A ceiling-mounted container gantry: the bridge runs the bay, the trolley runs the bridge, and the '
        'spreader picks a forty-foot box off the deck.')

    Travel = Kit.Parameter('Bridge.Travel', 4.000, 1.000, 6.000, 'bridge travel along the runway')
    Traverse = Kit.Parameter('Trolley.Traverse', 8.000, 2.000, 10.000, 'trolley traverse along the bridge')
    Lift = Kit.Parameter('Hoist.Lift', 1.400, 0.400, 1.440, 'rope lift before the falls reach the drum')

    #-- the runway: an I-beam whose top flange IS the ceiling --------------------------------------------
    RunDeep, RunFlange, RunWeb = 1.800, 0.200, 0.180
    RunTop = Roof - RunFlange                                   # underside of the top flange
    RunFoot = Roof - RunDeep + RunFlange                        # the surface the trucks run on: 10.400
    RunLong, RunHalf = 18.000, 0.5 * Span

    for Index, Side in enumerate((-1.0, 1.0)):
        Rolled(Kit, 'Runway%d' % (Index + 1), 'GalvanisedSteel',
               (0.0, Side * RunHalf, Roof - 0.5 * RunDeep), (1.0, 0.0, 0.0), RunLong,
               RunDeep, 1.000, RunWeb, RunFlange, 0.960)
        Ribs(Kit, 'Runway%d.Rib' % (Index + 1), 'GalvanisedSteel',
             (-0.5 * (9 - 1) * 2.000, Side * RunHalf, 0.5 * (RunTop + RunFoot)), (1.0, 0.0, 0.0),
             9, 2.000, RunTop - RunFoot, 0.900)
        Plate(Kit, 'Runway%d.Pad' % (Index + 1), 'PowderCoatGrey',
              (0.0, Side * RunHalf, Roof - RunFlange - 0.016), 17.600, 1.040, 0.032, 0.040)
        Kit.Weld('Runway%d' % (Index + 1), 'Runway%d.Rib' % (Index + 1), 'Runway%d.Pad' % (Index + 1))

    Kit.Joint('Travel', (0.0, 0.0, RunFoot), (1.0, 0.0, 0.0), None, 'Prismatic',
              (-Travel.Current, Travel.Current), 'the bridge running the length of the bay')

    #-- the end trucks and the bridge they carry ---------------------------------------------------------
    WheelZ, TruckTop, TruckFoot = RunFoot + 0.220, 11.000, 9.620
    GirderX, GirderDeep = 2.400, 1.340
    GirderTop = TruckFoot                                       # the bridge hangs off the truck soleplate
    GirderFoot = GirderTop - GirderDeep
    GirderFlange, GirderWeb = 0.140, 0.170
    TrolleyRun = GirderFoot + GirderFlange                      # 8.420: what the trolley wheels run on

    with Kit.On('Travel'):
        for Index, Side in enumerate((-1.0, 1.0)):
            Lane = Side * RunHalf
            Caption = 'Truck%d' % (Index + 1)
            for Face, Out in enumerate((-1.0, 1.0)):
                Plate(Kit, '%s.Web%d' % (Caption, Face + 1), 'PowderCoatGrey',
                      (0.0, Lane + Out * 0.590, 0.5 * (TruckTop + TruckFoot)),
                      6.200, 0.060, TruckTop - TruckFoot, 0.024)
            Plate(Kit, '%s.Sole' % Caption, 'PowderCoatGrey', (0.0, Lane, TruckFoot + 0.070),
                  6.200, 1.240, 0.140, 0.040)
            for Station, Along in enumerate((-2.400, 2.400)):
                for Face, Out in enumerate((-1.0, 1.0)):
                    Shaft(Kit, '%s.Axle%d%d' % (Caption, Station + 1, Face + 1), 'BrushedSteel',
                          (Along, Lane + Out * 0.560, WheelZ), (0.0, -Out, 0.0), 0.075, 0.300)
                    CraneWheel(Kit, '%s.Wheel%d%d' % (Caption, Station + 1, Face + 1),
                               (Along, Lane + Out * 0.410, WheelZ), (0.0, Out, 0.0),
                               0.220, 0.140, 0.264, 0.075 + Slip, 0.040, (False, True))
            for End, Stop in enumerate((-3.150, 3.150)):
                Plate(Kit, '%s.Buffer%d' % (Caption, End + 1), 'SignalRed',
                      (Stop, Lane, TruckFoot + 0.520), 0.140, 1.240, 0.420, 0.060)
            Kit.Weld('%s.Web1' % Caption, '%s.Web2' % Caption, '%s.Sole' % Caption,
                     '%s.Buffer*' % Caption)

        for Index, Along in enumerate((-GirderX, GirderX)):
            Rolled(Kit, 'Bridge%d' % (Index + 1), 'CraneYellow',
                   (Along, 0.0, 0.5 * (GirderTop + GirderFoot)), (0.0, 1.0, 0.0), 25.400,
                   GirderDeep, 0.900, GirderWeb, GirderFlange, 0.860)
            Ribs(Kit, 'Bridge%d.Rib' % (Index + 1), 'CraneYellow',
                 (Along, -0.5 * (17 - 1) * 1.500, 0.5 * (GirderTop + GirderFoot)), (0.0, 1.0, 0.0),
                 17, 1.500, GirderDeep - 2.0 * GirderFlange, 0.860)
            Kit.Weld('Bridge%d' % (Index + 1), 'Bridge%d.Rib' % (Index + 1))
            Face = Along + (0.5 * GirderWeb if Index else -0.5 * GirderWeb)
            Out = (1.0 if Index else -1.0, 0.0, 0.0)
            for End, Lane in enumerate((-11.300, 11.300)):
                Chevrons(Kit, 'Bridge%d.Hazard%d' % (Index + 1, End + 1), (Face, Lane, 8.950),
                         (0.0, 1.0, 0.0), Out, 2.400, 0.680, 0.400)

        Kit.Joint('Traverse', (0.0, 0.0, TrolleyRun), (0.0, 1.0, 0.0), 'Travel', 'Prismatic',
                  (-Traverse.Current, Traverse.Current), 'the trolley running the bridge')

    #-- the trolley, its machinery house and the reeving -------------------------------------------------
    TrolleyWheel = TrolleyRun + 0.200
    FrameTop, FrameFoot = 7.900, 7.700
    HouseTop, HouseWall = 9.600, 1.750
    DrumZ, DrumY, DrumR = 8.500, 0.700, 0.420
    FallX, FallY = 1.100, 0.820
    DrumTop = DrumZ - math.sqrt(DrumR ** 2 - (FallY - DrumY) ** 2)

    with Kit.On('Traverse'):
        for Index, Along in enumerate((-GirderX, GirderX)):
            for Face, Out in enumerate((-1.0, 1.0)):
                Plate(Kit, 'Trolley.Web%d%d' % (Index + 1, Face + 1), 'RobotGraphite',
                      (Along + Out * 0.535, 0.0, 0.5 * (8.900 + FrameTop)),
                      0.070, 2.800, 8.900 - FrameTop, 0.028)
                for Station, Lane in enumerate((-1.100, 1.100)):
                    Shaft(Kit, 'Trolley.Axle%d%d%d' % (Index + 1, Face + 1, Station + 1), 'BrushedSteel',
                          (Along + Out * 0.500, Lane, TrolleyWheel), (-Out, 0.0, 0.0), 0.065, 0.260)
                    CraneWheel(Kit, 'Trolley.Wheel%d%d%d' % (Index + 1, Face + 1, Station + 1),
                               (Along + Out * 0.3625, Lane, TrolleyWheel), (Out, 0.0, 0.0),
                               0.200, 0.135, 0.240, 0.065 + Slip, 0.036, (False, True))
            Plate(Kit, 'Trolley.Saddle%d' % (Index + 1), 'RobotGraphite',
                  (Along, 0.0, FrameTop + 0.040), 1.140, 2.800, 0.080, 0.030)

        for Index, Lane in enumerate((-1.300, 1.300)):
            Beam(Kit, 'Trolley.Cross%d' % (Index + 1), 'RobotGraphite',
                 (-3.000, Lane, 0.5 * (FrameTop + FrameFoot)), (1.0, 0.0, 0.0), 6.000, 0.340,
                 FrameTop - FrameFoot, 0.020)
        for Index, Along in enumerate((-1.700, 1.700)):
            Beam(Kit, 'Trolley.Bearer%d' % (Index + 1), 'RobotGraphite',
                 (Along, -1.400, 0.5 * (FrameTop + FrameFoot)), (0.0, 1.0, 0.0), 2.800, 0.260,
                 FrameTop - FrameFoot, 0.020)
            Plate(Kit, 'Trolley.Pedestal%d' % (Index + 1), 'PowderCoatGrey',
                  (Along, 0.0, 0.5 * (FrameTop + 8.800)), 0.130, 1.800, 8.800 - FrameTop, 0.060)

        for Index, Lane in enumerate((-DrumY, DrumY)):
            Drum(Kit, 'Trolley.Drum%d' % (Index + 1), (0.0, Lane, DrumZ), (1.0, 0.0, 0.0), DrumR,
                 2.800, 0.100 + Slip)
            Shaft(Kit, 'Trolley.Shaft%d' % (Index + 1), 'BrushedSteel', (-1.635, Lane, DrumZ),
                  (1.0, 0.0, 0.0), 0.100, 3.270)
            Barrel(Kit, 'Trolley.Pinion%d' % (Index + 1), 'MachinedAlloy', (1.520, Lane, DrumZ),
                   (1.0, 0.0, 0.0), 0.260, 0.130, Bore=0.100 + Slip, Segments=24)
        Barrel(Kit, 'Trolley.Idler', 'MachinedAlloy', (1.520, 0.0, DrumZ), (1.0, 0.0, 0.0),
               0.440, 0.130, Bore=0.070 + Slip, Segments=28)
        Shaft(Kit, 'Trolley.IdlerPin', 'BrushedSteel', (1.330, 0.0, DrumZ), (1.0, 0.0, 0.0),
              0.070, 0.330)

        for Face, Out in enumerate((-1.0, 1.0)):
            Plate(Kit, 'Trolley.House%d' % (Face + 1), 'CraneYellow',
                  (Out * HouseWall, 0.0, 0.5 * (FrameTop + HouseTop)),
                  0.080, 2.600, HouseTop - FrameTop, 0.040)
            Plate(Kit, 'Trolley.Gable%d' % (Face + 1), 'CraneYellow',
                  (0.0, Out * 1.300, 0.5 * (FrameTop + HouseTop)),
                  3.580, 0.080, HouseTop - FrameTop, 0.040)
        Chevrons(Kit, 'Trolley.Hazard1', (0.0, -1.340, FrameTop + 0.420), (1.0, 0.0, 0.0),
                 (0.0, -1.0, 0.0), 3.400, 0.520, 0.400)
        Chevrons(Kit, 'Trolley.Hazard2', (-0.820, 1.340, FrameTop + 0.420), (1.0, 0.0, 0.0),
                 (0.0, 1.0, 0.0), 1.600, 0.520, 0.400)
        Plate(Kit, 'Trolley.Lid', 'CraneYellow', (0.0, 0.0, HouseTop + 0.045), 3.700, 2.700, 0.090,
              0.050)
        Beacon(Kit, 'Trolley.Beacon', (1.340, 1.000, HouseTop + 0.090))
        Plate(Kit, 'Trolley.Panel', 'PowderCoatGrey', (0.900, 1.420, 8.700), 1.100, 0.160, 1.300,
              0.040)
        Kit.Weld('Trolley.Cross1', 'Trolley.Cross2', 'Trolley.Bearer*', 'Trolley.Web*',
                 'Trolley.Saddle*', 'Trolley.Pedestal*', 'Trolley.House*', 'Trolley.Gable*',
                 'Trolley.Lid')

        Kit.Joint('Hoist', (0.0, 0.0, 5.016), (0.0, 0.0, 1.0), 'Traverse', 'Prismatic',
                  (0.0, Lift.Current), 'the rope lift: the load starts on the deck')

    #-- the block, the spreader and the box ---------------------------------------------------------------
    BlockTop, BlockFoot = 5.190, 4.490
    BeamTop, BeamFoot = 4.300, 3.550                            # the spreader's main box girder
    EndTop, EndFoot = 3.550, 3.000                              # the end beams that carry the twistlocks
    BoxLong, BoxWide, BoxHigh = 12.192, 2.438, 2.896
    LockX, LockY = 0.5 * BoxLong - 0.0890, 0.5 * BoxWide - 0.0810
    FlipX, FlipZ = LockX + 0.4600, EndFoot + 0.1200

    with Kit.On('Hoist'):
        for Along in (-FallX, FallX):
            for Lane in (-FallY, FallY):
                Tag = '%s%s' % ('A' if Along < 0 else 'B', 'L' if Lane < 0 else 'R')
                Fall(Kit, 'Fall%s' % Tag, (Along, Lane, DrumTop), (Along, Lane, BlockTop + 0.060))
                RopeSocket(Kit, 'Socket%s' % Tag, (Along, Lane, BlockTop))

        Plate(Kit, 'Block.Body', 'CraneYellow', (0.0, 0.0, 0.5 * (BlockTop + BlockFoot)),
              3.400, 1.800, BlockTop - BlockFoot, 0.090)
        Plate(Kit, 'Block.Deck', 'RobotGraphite', (0.0, 0.0, BlockTop + 0.015), 1.700, 1.360, 0.030)
        Chevrons(Kit, 'Block.Hazard', (0.0, 0.900, 0.5 * (BlockTop + BlockFoot)), (1.0, 0.0, 0.0),
                 (0.0, 1.0, 0.0), 3.200, 0.520, 0.400)
        Barrel(Kit, 'Block.Race', 'MachinedAlloy', (0.0, 0.0, BlockFoot - 0.050), (0.0, 0.0, 1.0),
               0.760, 0.100, Bore=0.580, Segments=30)
        Kit.Weld('Block.Body', 'Block.Deck', 'Block.Race')

        Kit.Joint('Slew', (0.0, 0.0, BeamTop), (0.0, 0.0, 1.0), 'Hoist', 'Revolute', (-6.0, 6.0),
                  'the spreader skewing under the block')

    with Kit.On('Slew'):
        Barrel(Kit, 'Spreader.Race', 'MachinedAlloy', (0.0, 0.0, BeamTop + 0.045), (0.0, 0.0, 1.0),
               0.740, 0.090, Bore=0.600, Segments=30)
        Girder(Kit, 'Spreader.Beam', 'RobotGraphite', (0.0, 0.0, 0.5 * (BeamTop + BeamFoot)),
               (1.0, 0.0, 0.0), 12.600, BeamTop - BeamFoot, 0.900, 0.0220, 0.0300)
        Ribs(Kit, 'Spreader.Rib', 'RobotGraphite', (-0.5 * (11 - 1) * 1.120, 0.0,
                                                    0.5 * (BeamTop + BeamFoot)), (1.0, 0.0, 0.0),
             11, 1.120, BeamTop - BeamFoot - 0.080, 0.940)
        for Index, SignX in enumerate((-1.0, 1.0)):
            Girder(Kit, 'Spreader.End%d' % (Index + 1), 'RobotGraphite',
                   (SignX * LockX, 0.0, 0.5 * (EndTop + EndFoot)), (0.0, 1.0, 0.0), 2.900,
                   EndTop - EndFoot, 0.600, 0.0200, 0.0260)
            Chevrons(Kit, 'Spreader.Hazard%d' % (Index + 1),
                     (SignX * (LockX + 0.300), 0.0, 0.5 * (EndTop + EndFoot)), (0.0, 1.0, 0.0),
                     (SignX, 0.0, 0.0), 2.400, 0.440, 0.400)
            for Lane, SignY in enumerate((-1.0, 1.0)):
                Pad = (SignX * LockX, SignY * LockY)
                Kit.Profile('Spreader.Pad%d%d' % (Index + 1, Lane + 1), 'ForgedSteel',
                            FrameAt((Pad[0], Pad[1], BoxHigh), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                            RoundedRectangle(0.240, 0.220, 0.030), 0.020, ArcSegments=4)
                Barrel(Kit, 'Spreader.Housing%d%d' % (Index + 1, Lane + 1), 'ForgedSteel',
                       (Pad[0], Pad[1], 0.5 * (BoxHigh + 0.020 + EndFoot)), (0.0, 0.0, 1.0),
                       0.110, EndFoot - BoxHigh - 0.020, Segments=20)
                Kit.Profile('Spreader.Ear%d%d' % (Index + 1, Lane + 1), 'RobotGraphite',
                            Section((SignX * FlipX, SignY * 1.300 - 0.040, FlipZ), (0.0, 1.0, 0.0)),
                            Outline([(-0.150, -SignX * 0.330), (0.150, -SignX * 0.330),
                                     (0.150, SignX * 0.150), (-0.150, SignX * 0.150)], 0.040),
                            0.080, Inner=CircleLoop(0.0640, 16), ArcSegments=4)
            Kit.Joint('Flipper%d' % (Index + 1), (SignX * FlipX, 0.0, FlipZ),
                      (0.0, 1.0, 0.0), 'Slew', 'Revolute',
                      (-95.0, 0.0) if SignX > 0 else (0.0, 95.0), 'corner guide flipper')

        Kit.Weld('Spreader.Race', 'Spreader.Beam', 'Spreader.Rib', 'Spreader.End*',
                 'Spreader.Ear*', 'Spreader.Pad*', 'Spreader.Housing*')

        SlungContainer(Kit, 'Load', (0.0, 0.0, 0.0), BoxLong, BoxWide, BoxHigh, 'ContainerBlue')

    for Index, SignX in enumerate((-1.0, 1.0)):
        with Kit.On('Flipper%d' % (Index + 1)):
            Kit.Profile('Flipper%d.Blade' % (Index + 1), 'CraneYellow',
                        Section((SignX * FlipX, -1.260, FlipZ), (0.0, 1.0, 0.0)),
                        Outline([(-1.240, -0.072), (-1.240, 0.072), (-0.300, 0.088),
                                 (0.170, 0.118), (0.170, -0.118), (-0.300, -0.088)], 0.050),
                        2.520, Inner=CircleLoop(0.0640, 16), ArcSegments=4)
            Shaft(Kit, 'Flipper%d.Pin' % (Index + 1), 'BrushedSteel',
                  (SignX * FlipX, -1.440, FlipZ), (0.0, 1.0, 0.0), 0.062, 2.880)

    #-- the clips ------------------------------------------------------------------------------------------
    Lock = Kit.Motion('Lock On', 9.0, Note='flippers up off the box, then break the load off the deck')
    Lock.Track('Flipper1', [(0.0, 0.0), (2.4, 82.0), (9.0, 82.0)])
    Lock.Track('Flipper2', [(0.0, 0.0), (2.4, -82.0), (9.0, -82.0)])
    Lock.Track('Hoist', [(0.0, 0.0), (2.8, 0.0), (6.4, Lift.Current), (9.0, Lift.Current)])
    Lock.Track('Slew', [(0.0, 0.0), (6.4, 0.0), (9.0, 2.4)])

    Bay = Kit.Motion('Bay Move', 20.0, Note='lift, run the bay, traverse across and set the box down')
    Bay.Track('Flipper1', [(0.0, 82.0), (20.0, 82.0)])
    Bay.Track('Flipper2', [(0.0, -82.0), (20.0, -82.0)])
    Bay.Track('Hoist', [(0.0, 0.0), (3.0, Lift.Current), (15.5, Lift.Current), (19.0, 0.0),
                        (20.0, 0.0)])
    Bay.Track('Traverse', [(0.0, 0.0), (3.4, 0.0), (9.0, -7.2), (12.0, -7.2), (16.5, 6.4),
                           (20.0, 6.4)])
    Bay.Track('Travel', [(0.0, 0.0), (4.0, 0.0), (10.0, 3.6), (15.0, -2.8), (20.0, -2.8)])
    Bay.Track('Slew', [(0.0, 0.0), (6.0, -4.2), (11.0, -4.2), (15.0, 0.0), (20.0, 0.0)])

    Kit.Note('Everything is drawn with the box on the deck, because that is the lowest pose the crane has '
             'and the kit measures a part from its lowest point.')
    Kit.Note('The hoist stops at 1.44 m: past that the rope falls would climb out through the roof of the '
             'machinery house, and a rope that leaves its drum is worse than a short lift.')
    return Kit


#=======================================================================================================================
#                                           CRANE 2 — CEILING CARGO-DECK GRAB
#=======================================================================================================================


def TelescopeStage(Kit, Caption, Material, Base, Top, Side, Wall, Pads=None, Shoe=None):
    """📝 One square stage of a telescoping mast, with the wear pads that make it a telescope.

       Two tubes one inside the other do not touch: a 620 mm stage running in a 712 mm bore has 46 mm of
       air all round it, which the auditor reads — correctly — as a mast hanging in mid-air. Real stages
       run on bronze pads at the mouth of the outer section and a shoe at the head of the inner one, and
       those pads are what carries the load. `Pads` is the half-gap to the stage inside this one; `Shoe` is
       the half-gap to the stage outside it."""
    Girder(Kit, Caption, Material, (0.0, 0.0, 0.5 * (Base + Top)), (0.0, 0.0, 1.0), Top - Base,
           Side, Side, Wall, 0.0180)
    Group = [Caption]
    for Index, (Along, Lane) in enumerate(((1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0))):
        if Pads:
            Reach, Thick = Pads
            Plate(Kit, '%s.Pad%d' % (Caption, Index + 1), 'MachinedAlloy',
                  (Along * Reach, Lane * Reach, Base + 0.110),
                  Thick if Along else 0.300, Thick if Lane else 0.300, 0.180, 0.010)
            Group.append('%s.Pad%d' % (Caption, Index + 1))
        if Shoe:
            Reach, Thick = Shoe
            Plate(Kit, '%s.Shoe%d' % (Caption, Index + 1), 'MachinedAlloy',
                  (Along * Reach, Lane * Reach, Top - 0.110),
                  Thick if Along else 0.300, Thick if Lane else 0.300, 0.180, 0.010)
            Group.append('%s.Shoe%d' % (Caption, Index + 1))
    return Group


def Cylinder_(Kit, Caption, Lane, Base, Top, Barrel_, Rod, Material='CraneYellow'):
    """The fixed half of a straight-line hydraulic ram: a bored barrel with a gland and a crown."""
    Barrel(Kit, '%s.Barrel' % Caption, Material, (Lane[0], Lane[1], 0.5 * (Base + Top)),
           (0.0, 0.0, 1.0), Barrel_, Top - Base, Bore=Rod + 0.0060, Segments=22)
    Barrel(Kit, '%s.Crown' % Caption, 'RobotGraphite', (Lane[0], Lane[1], Top + 0.040),
           (0.0, 0.0, 1.0), Barrel_ * 1.04, 0.080, Segments=22)
    Barrel(Kit, '%s.Gland' % Caption, 'MachinedAlloy', (Lane[0], Lane[1], Base + 0.045),
           (0.0, 0.0, 1.0), Barrel_ * 1.10, 0.090,
           Bore=Rod / math.cos(math.pi / 22.0) + Slip, Segments=22)
    Kit.Weld('%s.Barrel' % Caption, '%s.Crown' % Caption, '%s.Gland' % Caption)


def BuildCargoDeckGrabCrane():
    """📝 A ceiling-mounted hydraulic grab crane over a cargo deck: a monorail bolted into the roof steel, a
       slewing carriage under it, a three-stage telescoping mast and a three-tine grab on the end of it.

       Everything that moves here moves in a straight line inside something else, which is the only honest
       way to animate hydraulics with rigid bodies: a rod slides out of a bored barrel and a mast stage
       slides out of the one above it, so no two parts ever have to pretend to stay joined while the
       distance between them changes."""
    Kit = Part(
        'CargoDeckGrabCrane',
        'Cargo Deck Grab Crane',
        'Roof-mounted slewing grab crane · 14 m monorail at 12 m · 360° slew · three-stage telescoping '
        'mast on paired hydraulic rams · three-tine grab on rotary actuators · 40 t duty',
        'A yellow hydraulic grab crane hung from a cargo deck ceiling: it runs the rail, slews, telescopes '
        'down and closes three tines on the load.')

    Travel = Kit.Parameter('Carriage.Travel', 4.400, 1.500, 6.000, 'carriage travel along the monorail')
    Draws = Kit.Parameter('Mast.Draw', 1.400, 0.500, 1.400, 'how far the second stage draws up')
    Reaches = Kit.Parameter('Mast.Reach', 1.700, 0.600, 1.700, 'how far the third stage draws up')
    Grip = Kit.Parameter('Grab.Close', 40.000, 10.000, 44.000, 'how far in the tines come')

    RailDeep, RailFlange, RailWeb = 1.000, 0.160, 0.140
    RailFoot = Roof - RailDeep + RailFlange                     # 11.160: what the carriage runs on
    WheelZ = RailFoot + 0.180

    Rolled(Kit, 'Monorail', 'GalvanisedSteel', (0.0, 0.0, Roof - 0.5 * RailDeep), (1.0, 0.0, 0.0),
           14.000, RailDeep, 0.900, RailWeb, RailFlange, 0.860)
    Ribs(Kit, 'Monorail.Rib', 'GalvanisedSteel', (-6.000, 0.0, 0.5 * (RailFoot + Roof - RailFlange)),
         (1.0, 0.0, 0.0), 9, 1.500, Roof - RailFlange - RailFoot, 0.860)
    for Index, Out in enumerate((-1.0, 1.0)):
        Chevrons(Kit, 'Monorail.Hazard%d' % (Index + 1), (0.0, Out * 0.5 * RailWeb, 11.500),
                 (1.0, 0.0, 0.0), (0.0, Out, 0.0), 13.000, 0.560, 0.480)
    Kit.Weld('Monorail', 'Monorail.Rib')

    Kit.Joint('Travel', (0.0, 0.0, RailFoot), (1.0, 0.0, 0.0), None, 'Prismatic',
              (-Travel.Current, Travel.Current), 'the carriage running the cargo deck')

    #-- the carriage: an underslung four-wheel truck in a painted housing -------------------------------
    with Kit.On('Travel'):
        for Face, Out in enumerate((-1.0, 1.0)):
            Plate(Kit, 'Carriage.Web%d' % (Face + 1), 'RobotGraphite', (0.0, Out * 0.520, 10.900),
                  2.800, 0.070, 1.200, 0.028)
            for Station, Along in enumerate((-0.900, 0.900)):
                Shaft(Kit, 'Carriage.Axle%d%d' % (Face + 1, Station + 1), 'BrushedSteel',
                      (Along, Out * 0.485, WheelZ), (0.0, -Out, 0.0), 0.060, 0.260)
                CraneWheel(Kit, 'Carriage.Wheel%d%d' % (Face + 1, Station + 1),
                           (Along, Out * 0.345, WheelZ), (0.0, Out, 0.0), 0.180, 0.150, 0.218,
                           0.060 + Slip, 0.036, (False, True))
            Plate(Kit, 'Carriage.Skin%d' % (Face + 1), 'CraneYellow', (0.0, Out * 0.660, 10.800),
                  3.000, 0.080, 1.200, 0.040)
            Chevrons(Kit, 'Carriage.Hazard%d' % (Face + 1), (-0.500, Out * 0.700, 10.420),
                     (1.0, 0.0, 0.0), (0.0, Out, 0.0), 1.800, 0.440, 0.400)
        Plate(Kit, 'Carriage.Sole', 'RobotGraphite', (0.0, 0.0, 10.230), 2.800, 1.240, 0.140, 0.040)
        for Face, Out in enumerate((-1.0, 1.0)):
            Plate(Kit, 'Carriage.End%d' % (Face + 1), 'CraneYellow', (Out * 1.540, 0.0, 10.580),
                  0.080, 1.400, 0.760, 0.040)
        Beacon(Kit, 'Carriage.Beacon', (1.300, 0.000, 10.300))
        Barrel(Kit, 'Carriage.Race', 'MachinedAlloy', (0.0, 0.0, 10.030), (0.0, 0.0, 1.0),
               0.620, 0.260, Bore=0.460, Segments=30)
        Kit.Weld('Carriage.Web1', 'Carriage.Web2', 'Carriage.Sole', 'Carriage.Skin*',
                 'Carriage.End*', 'Carriage.Race')

        Kit.Joint('Slew', (0.0, 0.0, 9.900), (0.0, 0.0, 1.0), 'Travel', 'Revolute', (-180.0, 180.0),
                  'the turret slewing under the carriage')

    #-- the turret and the outer mast stage ---------------------------------------------------------------
    with Kit.On('Slew'):
        Barrel(Kit, 'Turret.Race', 'MachinedAlloy', (0.0, 0.0, 9.830), (0.0, 0.0, 1.0),
               0.600, 0.140, Bore=0.440, Segments=30)
        Plate(Kit, 'Turret.Body', 'CraneYellow', (0.0, 0.0, 9.380), 1.500, 1.500, 0.760, 0.090)
        for Index, (Along, Lane) in enumerate(((0.900, 0.420), (0.900, -0.420), (-0.900, 0.000))):
            Barrel(Kit, 'Turret.Tank%d' % (Index + 1), 'RobotGraphite', (Along, Lane, 9.380),
                   (0.0, 0.0, 1.0), 0.180, 0.640, Segments=18)
        Chevrons(Kit, 'Turret.Hazard', (0.0, -0.750, 9.380), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0),
                 1.400, 0.520, 0.420)
        Plate(Kit, 'Turret.Lamp', 'LampEmissive', (0.0, -0.760, 9.700), 0.340, 0.040, 0.140, 0.030)

        First = TelescopeStage(Kit, 'Mast1', 'CraneYellow', 5.300, 9.300, 0.760, 0.0240,
                               Pads=(0.3330, 0.0460))
        for Index, Along in enumerate((-0.650, 0.650)):
            Plate(Kit, 'Mast1.Yoke%d' % (Index + 1), 'CraneYellow', (Along, 0.0, 8.880),
                  0.560, 0.300, 0.200, 0.040)
            Cylinder_(Kit, 'Lift%d' % (Index + 1), (Along, 0.0), 5.800, 8.700, 0.130, 0.075)
        Kit.Weld('Turret.Body', 'Turret.Race', 'Turret.Hazard', 'Turret.Tank*', 'Turret.Lamp',
                 'Mast1.Yoke*', *First)

        Kit.Joint('Draw', (0.0, 0.0, 5.300), (0.0, 0.0, 1.0), 'Slew', 'Prismatic',
                  (0.0, Draws.Current), 'second mast stage drawing up into the first')

    #-- the middle stage, carrying the rams for the stage below it ------------------------------------------
    with Kit.On('Draw'):
        Second = TelescopeStage(Kit, 'Mast2', 'CraneYellow', 3.600, 7.300, 0.620, 0.0220,
                                Pads=(0.2690, 0.0380), Shoe=(0.3330, 0.0460))
        for Index, Out in enumerate((-1.0, 1.0)):
            #-- The foot runs back under the stage it is bolted to, or the rod hangs off nothing: a bracket
            #   that stops short of its own mast is a separate island however firmly it is welded.
            Plate(Kit, 'Mast2.Foot%d' % (Index + 1), 'CraneYellow', (Out * 0.620, 0.0, 3.700),
                  0.700, 0.300, 0.200, 0.040)
            Barrel(Kit, 'Lift%d.Rod' % (Index + 1), 'PolishedChrome', (Out * 0.650, 0.0, 4.800),
                   (0.0, 0.0, 1.0), 0.0750, 2.000, Segments=18)
        Kit.Weld('Mast2.Foot*', *Second)

        Kit.Joint('Reach', (0.0, 0.0, 3.600), (0.0, 0.0, 1.0), 'Draw', 'Prismatic',
                  (0.0, Reaches.Current), 'third mast stage drawing up into the second')

    #-- the inner stage and the wrist ------------------------------------------------------------------------
    with Kit.On('Reach'):
        Third = TelescopeStage(Kit, 'Mast3', 'CraneYellow', 2.400, 5.300, 0.500, 0.0200,
                               Shoe=(0.2690, 0.0380))
        for Index, Lane in enumerate((-0.200, 0.200)):
            Kit.Profile('Mast3.Ear%d' % (Index + 1), 'RobotGraphite',
                        Section((0.0, Lane - 0.035, 2.040), (0.0, 1.0, 0.0)),
                        Outline([(-0.200, -0.190), (0.200, -0.190), (0.440, -0.150),
                                 (0.440, 0.150), (0.200, 0.190), (-0.200, 0.190)], 0.070),
                        0.070, Inner=CircleLoop(0.0640, 16), ArcSegments=4)
        Kit.Weld('Mast3.Ear*', *Third)

        Kit.Joint('Tilt', (0.0, 0.0, 2.040), (0.0, 1.0, 0.0), 'Reach', 'Revolute', (-22.0, 22.0),
                  'the wrist pitching the grab')

    with Kit.On('Tilt'):
        Shaft(Kit, 'Wrist.Pin', 'BrushedSteel', (0.0, -0.250, 2.040), (0.0, 1.0, 0.0), 0.062, 0.500)
        Barrel(Kit, 'Wrist.Body', 'CraneYellow', (0.0, 0.0, 2.040), (0.0, 1.0, 0.0), 0.270, 0.300,
               Bore=0.062 + Slip, Segments=22)
        Plate(Kit, 'Wrist.Neck', 'CraneYellow', (0.0, 0.0, 1.675), 0.420, 0.420, 0.230, 0.060)
        Barrel(Kit, 'Wrist.Race', 'MachinedAlloy', (0.0, 0.0, 1.510), (0.0, 0.0, 1.0), 0.230, 0.100,
               Bore=0.130, Segments=24)
        Kit.Weld('Wrist.Body', 'Wrist.Neck', 'Wrist.Race')

        Kit.Joint('Roll', (0.0, 0.0, 1.460), (0.0, 0.0, 1.0), 'Tilt', 'Revolute', (-180.0, 180.0),
                  'the grab rotating under the wrist')

    #-- the grab: three tines on bored lugs, each turned by its own rotary actuator -----------------------
    Hub, PinZ, Reach_ = 0.290, 1.040, 0.520
    Tines = []
    with Kit.On('Roll'):
        Barrel(Kit, 'Grab.Race', 'MachinedAlloy', (0.0, 0.0, 1.410), (0.0, 0.0, 1.0), 0.220, 0.100,
               Bore=0.120, Segments=24)
        Barrel(Kit, 'Grab.Hub', 'CraneOrange', (0.0, 0.0, 1.120), (0.0, 0.0, 1.0), Hub, 0.480,
               Segments=24)
        Group = ['Grab.Hub', 'Grab.Race']
        for Index in range(3):
            Angle = math.radians(120.0 * Index)
            Out = (math.cos(Angle), math.sin(Angle), 0.0)
            Way = (-math.sin(Angle), math.cos(Angle), 0.0)
            Pivot = (Out[0] * Reach_, Out[1] * Reach_, PinZ)
            for Side, Lane in enumerate((-0.205, 0.135)):
                Kit.Profile('Grab.Lug%d%d' % (Index + 1, Side + 1), 'CraneOrange',
                            Section(Add(Pivot, Scale(Way, Lane)), Way),
                            Outline([(-0.150, -0.340), (0.150, -0.340), (0.150, 0.130),
                                     (-0.150, 0.130)], 0.060),
                            0.070, Inner=CircleLoop(0.0640, 16), ArcSegments=4)
                Group.append('Grab.Lug%d%d' % (Index + 1, Side + 1))
            Kit.Joint('Claw%d' % (Index + 1), Pivot, Way, 'Roll', 'Revolute', (-18.0, 44.0),
                      'grab tine %d' % (Index + 1))
            Tines.append((Out, Way, Pivot))
        Kit.Weld(*Group)

    for Index, (Out, Way, Pivot) in enumerate(Tines):
        with Kit.On('Claw%d' % (Index + 1)):
            Kit.Profile('Claw%d.Tine' % (Index + 1), 'CraneYellow',
                        Section(Add(Pivot, Scale(Way, -0.120)), Way),
                        Outline([(0.330, 0.300), (0.140, 0.195), (-0.230, 0.150), (-0.620, 0.090),
                                 (-PinZ, 0.000), (-0.600, -0.080), (-0.230, -0.130),
                                 (0.120, -0.100), (0.330, 0.120)], 0.034, Skip=(4,)),
                        0.240, Inner=CircleLoop(0.0640, 16), ArcSegments=5)
            Shaft(Kit, 'Claw%d.Pin' % (Index + 1), 'BrushedSteel', Add(Pivot, Scale(Way, -0.300)),
                  Way, 0.062, 0.600)
            #-- The actuator is a solid barrel bored only as far as its own seal: the pin dies inside it,
            #   which is what makes the three of them one body and not three bodies in a row.
            Barrel(Kit, 'Claw%d.Motor' % (Index + 1), 'RobotGraphite',
                   Add(Pivot, Scale(Way, 0.300)), Way, 0.165, 0.190, Bore=0.0480, Segments=20)
            Shaft(Kit, 'Claw%d.Port' % (Index + 1), 'MachinedAlloy',
                  Add(Add(Pivot, Scale(Way, 0.300)), Scale(Out, 0.120)), Out, 0.038, 0.130,
                  Segments=12)
            Kit.Weld('Claw%d.Tine' % (Index + 1), 'Claw%d.Pin' % (Index + 1),
                     'Claw%d.Motor' % (Index + 1), 'Claw%d.Port' % (Index + 1))

    #-- the clips -----------------------------------------------------------------------------------------
    Close = [(0.0, 0.0), (2.6, Grip.Current), (10.0, Grip.Current)]
    Lift = Kit.Motion('Grab Lift', 10.0, Note='close the tines, draw the mast up, spin the grab round')
    for Index in range(3):
        Lift.Track('Claw%d' % (Index + 1), Close)
    Lift.Track('Draw', [(0.0, 0.0), (2.8, 0.0), (6.4, Draws.Current), (10.0, Draws.Current)])
    Lift.Track('Reach', [(0.0, 0.0), (3.2, 0.0), (6.8, Reaches.Current), (10.0, Reaches.Current)])
    Lift.Track('Roll', [(0.0, 0.0), (7.0, 0.0), (10.0, 120.0)])

    Keys = [(0.0, 0.0), (2.4, Grip.Current), (14.0, Grip.Current), (17.0, 0.0), (18.0, 0.0)]
    Deck = Kit.Motion('Deck Run', 18.0, Note='pick, draw up, run the rail, slew and set down again')
    for Index in range(3):
        Deck.Track('Claw%d' % (Index + 1), Keys)
    Deck.Track('Draw', [(0.0, 0.0), (2.6, 0.0), (5.6, Draws.Current), (13.0, Draws.Current),
                        (16.4, 0.0), (18.0, 0.0)])
    Deck.Track('Reach', [(0.0, 0.0), (2.6, 0.0), (6.0, Reaches.Current), (13.0, Reaches.Current),
                         (16.0, 0.0), (18.0, 0.0)])
    Deck.Track('Travel', [(0.0, 0.0), (6.0, 0.0), (11.0, Travel.Current), (18.0, Travel.Current)])
    Deck.Track('Slew', [(0.0, 0.0), (6.4, 0.0), (11.5, -115.0), (18.0, -115.0)])
    Deck.Track('Tilt', [(0.0, 0.0), (6.6, 0.0), (8.4, 16.0), (11.0, -14.0), (12.8, 0.0),
                        (18.0, 0.0)])

    Kit.Note('The tines are drawn with their points on the deck, so every angle the claw can reach lifts '
             'them: a tine whose tip is not at the bottom of its own arc digs into the floor mid-clip.')
    Kit.Note('Tilt only moves while the mast is drawn up. Pitching the wrist at full extension would put '
             'the downhill tine through the slab, and a still would never show it.')
    Kit.Note('The two inner stages carry nothing on the outside, because at full draw they are entirely '
             'inside the stage above: a ram bracket on either of them would be a bracket inside a tube. '
             'Only the first stage gets visible rams; the others run on internal chains.')
    return Kit


#-----------------------------------------------------------------------------------------------------------------------
#                                                   THE PILLAR JIB CRANE
#-----------------------------------------------------------------------------------------------------------------------


def BuildPillarJibCrane():
    """📝 A pillar jib crane bolted to the slab: a column, a slewing head, a seven-metre rolled jib and an
       underhung rope hoist running out along its bottom flange with a tipping skip on the hook.

       The jib is a rolled I-section rather than a box for one reason: the trolley runs on the INSIDE of its
       bottom flange, so the beam needs daylight above that plate on both sides of the web. Every dimension
       of the trolley comes off that flange — the tread sits between the web and the flange edge, and the
       guide lip starts exactly where the plate ends, because a lip that rides over the plate instead of
       past its edge is a wheel cutting a groove in the beam.

       The hoist case is 1.2 m deep because the rope rides UP with the block: a rigid fall cannot pay out,
       so a 900 mm lift has to disappear into a housing taller than the lift itself."""
    Kit = Part(
        'PillarJibCrane',
        'Pillar Jib Crane',
        'Floor-mounted slewing pillar jib crane · 7 m radius · 360° slew · underhung rope hoist on a '
        'running trolley · 5 t duty, slung with a tipping skip',
        'A yellow pillar jib crane bolted to a factory slab, swinging a rope hoist and a steel tipping '
        'skip round its column.')

    Travel = Kit.Parameter('Trolley.Travel', 1.900, 0.600, 2.400, 'how far the trolley runs back in')
    Lift = Kit.Parameter('Hoist.Lift', 0.900, 0.300, 0.940, 'how far the hook block comes up')
    Swing = Kit.Parameter('Jib.Swing', 140.0, 30.0, 180.0, 'how far round the jib slews in the clip')

    BaseTop, ColumnTop, ColumnR = 0.090, 5.600, 0.340
    SlewZ = 5.820                                               # top face of the fixed slew race
    JibZ, JibDeep, JibFlange = 6.340, 0.520, 0.070
    JibRun = JibZ - 0.5 * JibDeep + JibFlange                   # 6.150: the surface the trolley runs on
    LowerHalf = 0.140                                           # half the bottom flange: where the lip starts
    WheelZ, Tread, Face = JibRun + 0.120, 0.120, 0.100
    TrolleyX = 5.400
    DrumZ, DrumR = 5.100, 0.240
    FallX, FallY = 0.120, 0.160
    DrumLow = DrumZ - math.sqrt(DrumR ** 2 - FallX ** 2)        # where the rope leaves the barrel
    #-- Measured, not guessed. The bight of a forged hook is a swept pipe, so where its inner face actually
    #   lies is a question for the tessellator, not for arithmetic: at this height the closest approach
    #   between the horn and the skip's bail is 0.8 mm, which is inside contact tolerance and outside the
    #   steel. A millimetre higher and the hook is through the bail; a millimetre lower and the skip is an
    #   island hovering over the slab.
    BlockTop = 2.7395

    #-- the foundation and the column ---------------------------------------------------------------------
    Plate(Kit, 'Base.Plate', 'RobotGraphite', (0.0, 0.0, 0.5 * BaseTop), 1.700, 1.700, BaseTop, 0.060)
    Bolt = Kit.Revolve('Base.Plate.Bolt', 'BrushedSteel', Spindle((0.700, 0.0, 0.040), (0.0, 0.0, 1.0)),
                       Lathe([(0.0, 0.0), (0.030, 0.0), (0.030, 0.092), (0.052, 0.092),
                              (0.052, 0.132), (0.0, 0.132)]), 12)
    Kit.Radial(Bolt, 12, (0.0, 0.0, 0.0), (0.0, 0.0, 1.0))
    #-- A skirt, not four gussets: a flat gusset meets a round column on a line, and a line is a graze.
    Kit.Revolve('Column.Skirt', 'CraneYellow', Spindle((0.0, 0.0, BaseTop), (0.0, 0.0, 1.0)),
                Lathe([(ColumnR, 0.0), (0.580, 0.0), (ColumnR, 0.460)]), 28)
    Barrel(Kit, 'Column', 'CraneYellow', (0.0, 0.0, 0.5 * (BaseTop + ColumnTop)), (0.0, 0.0, 1.0),
           ColumnR, ColumnTop - BaseTop, Segments=28)
    Plate(Kit, 'Column.Cap', 'CraneYellow', (0.0, 0.0, ColumnTop + 0.045), 0.900, 0.900, 0.090, 0.040)
    Barrel(Kit, 'Column.Race', 'MachinedAlloy', (0.0, 0.0, 0.5 * (ColumnTop + 0.090 + SlewZ)),
           (0.0, 0.0, 1.0), 0.420, SlewZ - ColumnTop - 0.090, Bore=0.300, Segments=30)
    Kit.Weld('Base.Plate', 'Column', 'Column.Skirt', 'Column.Cap', 'Column.Race')

    Kit.Joint('Slew', (0.0, 0.0, SlewZ), (0.0, 0.0, 1.0), None, 'Revolute', (-180.0, 180.0),
              'the jib slewing on its column')

    #-- the slewing head and the jib ----------------------------------------------------------------------
    with Kit.On('Slew'):
        Barrel(Kit, 'Head.Race', 'MachinedAlloy', (0.0, 0.0, SlewZ + 0.065), (0.0, 0.0, 1.0),
               0.420, 0.130, Bore=0.300, Segments=30)
        Plate(Kit, 'Head.Body', 'CraneYellow', (0.350, 0.0, 6.455), 1.400, 0.900, 1.010, 0.080)
        Rolled(Kit, 'Jib', 'CraneYellow', (3.500, 0.0, JibZ), (1.0, 0.0, 0.0), 7.300, JibDeep, 0.320,
               0.044, JibFlange, 2.0 * LowerHalf)
        for Index, Lane in enumerate((-0.160, 0.090)):
            Kit.Profile('Head.Gusset%d' % (Index + 1), 'CraneYellow',
                        Section((1.050, Lane, JibZ + 0.5 * JibDeep), (0.0, 1.0, 0.0)),
                        Outline([(0.0, 0.0), (0.350, 0.0), (0.0, 1.650)], 0.060), 0.070, ArcSegments=4)
        Plate(Kit, 'Jib.Head', 'CraneYellow', (7.115, 0.0, JibZ), 0.150, 0.600, 0.640, 0.040)
        Chevrons(Kit, 'Head.Hazard', (0.350, -0.450, 6.455), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0),
                 1.200, 0.560, 0.400)
        Plate(Kit, 'Head.Lamp', 'LampEmissive', (0.350, -0.460, 6.880), 0.340, 0.040, 0.140, 0.030)
        Beacon(Kit, 'Head.Beacon', (0.350, 0.0, 6.960))
        Kit.Weld('Head.Body', 'Head.Race', 'Jib', 'Head.Gusset*', 'Jib.Head', 'Head.Hazard',
                 'Head.Lamp')

        Kit.Joint('Travel', (TrolleyX, 0.0, JibRun), (1.0, 0.0, 0.0), 'Slew', 'Prismatic',
                  (-Travel.Current, 0.500), 'the trolley running the jib')

    #-- the trolley and its hoist case ---------------------------------------------------------------------
    with Kit.On('Travel'):
        for Face_, Out in enumerate((-1.0, 1.0)):
            Plate(Kit, 'Trolley.Web%d' % (Face_ + 1), 'RobotGraphite', (TrolleyX, Out * 0.300, 6.290),
                  1.100, 0.070, 0.700, 0.028)
            for Station, Along in enumerate((-0.380, 0.380)):
                Shaft(Kit, 'Trolley.Axle%d%d' % (Face_ + 1, Station + 1), 'BrushedSteel',
                      (TrolleyX + Along, Out * 0.265, WheelZ), (0.0, -Out, 0.0), 0.050, 0.240)
                CraneWheel(Kit, 'Trolley.Wheel%d%d' % (Face_ + 1, Station + 1),
                           (TrolleyX + Along, Out * (LowerHalf - 0.5 * Face), WheelZ), (0.0, Out, 0.0),
                           Tread, Face, 0.150, 0.050 + Slip, 0.028, (False, True))
        Plate(Kit, 'Trolley.Sole', 'RobotGraphite', (TrolleyX, 0.0, 5.930), 1.120, 0.760, 0.100, 0.040)
        for Face_, Out in enumerate((-1.0, 1.0)):
            Plate(Kit, 'Hoist.Side%d' % (Face_ + 1), 'CraneYellow', (TrolleyX, Out * 0.360, 5.3075),
                  1.120, 0.080, 1.245, 0.040)
            Plate(Kit, 'Hoist.End%d' % (Face_ + 1), 'CraneYellow', (TrolleyX + Out * 0.520, 0.0, 5.3075),
                  0.080, 0.800, 1.245, 0.040)
        Kit.Profile('Hoist.Floor', 'RobotGraphite',
                    FrameAt((TrolleyX, 0.0, 4.685), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                    RoundedRectangle(1.120, 0.800, 0.040), 0.080,
                    Inner=RoundedRectangle(0.520, 0.440, 0.030), ArcSegments=4)
        Drum(Kit, 'Hoist.Drum', (TrolleyX, 0.0, DrumZ), (0.0, 1.0, 0.0), DrumR, 0.620, 0.070 + Slip)
        Shaft(Kit, 'Hoist.Shaft', 'BrushedSteel', (TrolleyX, -0.400, DrumZ), (0.0, 1.0, 0.0), 0.070, 0.800)
        Barrel(Kit, 'Hoist.Motor', 'RobotGraphite', (TrolleyX - 0.300, 0.560, DrumZ), (0.0, 1.0, 0.0),
               0.170, 0.320, Segments=20)
        Plate(Kit, 'Hoist.Gear', 'PowderCoatGrey', (TrolleyX + 0.240, 0.480, DrumZ), 0.420, 0.160, 0.520,
              0.040)
        Chevrons(Kit, 'Hoist.Hazard', (TrolleyX, -0.400, 5.000), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0),
                 1.000, 0.420, 0.300)
        Kit.Weld('Trolley.Web*', 'Trolley.Sole', 'Hoist.Side*', 'Hoist.End*', 'Hoist.Floor',
                 'Hoist.Shaft', 'Hoist.Motor', 'Hoist.Gear', 'Hoist.Hazard')

        Kit.Joint('Hoist', (TrolleyX, 0.0, 4.000), (0.0, 0.0, 1.0), 'Travel', 'Prismatic',
                  (0.0, Lift.Current), 'the rope lift: the skip starts on the slab')

    #-- the block, the hook and the skip on it --------------------------------------------------------------
    #   Declared before the block is built so the hook, the yoke and the pin resolve to ONE weldment: the
    #   first group that matches a caption wins, and `HookBlock` adds its own further down the list.
    Kit.Weld('Block.Cheek*', 'Block.Yoke', 'Block.Pin', 'Block.Hook.*', 'Block.Top')
    with Kit.On('Hoist'):
        for Index, Along in enumerate((-FallX, FallX)):
            Lane = FallY if Along > 0.0 else -FallY
            Fall(Kit, 'Fall%d' % (Index + 1), (TrolleyX + Along, Lane, DrumLow),
                 (TrolleyX + Along, Lane, BlockTop + 0.290))
            RopeSocket(Kit, 'Socket%d' % (Index + 1), (TrolleyX + Along, Lane, BlockTop + 0.230))
        HookBlock(Kit, 'Block', (TrolleyX, 0.0, BlockTop), Cheek=0.520, Wide=0.560, Sheaves=2)
        Plate(Kit, 'Block.Top', 'CraneOrange', (TrolleyX, 0.0, BlockTop + 0.180), 0.700, 0.700, 0.100,
              0.040)

        Kit.Profile('Skip.Wall', 'WeatheredSteel',
                    FrameAt((TrolleyX, 0.0, 0.120), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0)),
                    RoundedRectangle(1.500, 1.100, 0.120), 0.780,
                    Inner=RoundedRectangle(1.460, 1.060, 0.100), ArcSegments=6)
        Plate(Kit, 'Skip.Floor', 'WeatheredSteel', (TrolleyX, 0.0, 0.150), 1.500, 1.100, 0.060, 0.100)
        for Index, Lane in enumerate((-0.400, 0.400)):
            Plate(Kit, 'Skip.Skid%d' % (Index + 1), 'RobotGraphite', (TrolleyX, Lane, 0.060),
                  1.300, 0.140, 0.120, 0.030)
        for Index, Out in enumerate((-1.0, 1.0)):
            Barrel(Kit, 'Skip.Trunnion%d' % (Index + 1), 'ForgedSteel', (TrolleyX, Out * 0.580, 0.620),
                   (0.0, 1.0, 0.0), 0.075, 0.180, Segments=16)
        Bail = [(TrolleyX, -0.620, 0.620)]
        for Step in range(7):
            Turn = math.radians(90.0 * Step / 6.0)
            Bail.append((TrolleyX, -0.620 + 0.220 * (1.0 - math.cos(Turn)), 1.120 + 0.220 * math.sin(Turn)))
        for Step in range(7):
            Turn = math.radians(90.0 * Step / 6.0)
            Bail.append((TrolleyX, 0.400 + 0.220 * math.sin(Turn), 1.340 - 0.220 * (1.0 - math.cos(Turn))))
        Bail.append((TrolleyX, 0.620, 0.620))
        Kit.Pipe('Skip.Bail', 'ForgedSteel', Bail, 0.045, 10)
        Kit.Weld('Skip.*')

    #-- the clips ---------------------------------------------------------------------------------------------
    Hook = Kit.Motion('Hook Lift', 8.0, Note='break the skip off the slab and bring it up under the jib')
    Hook.Track('Hoist', [(0.0, 0.0), (1.2, 0.0), (5.2, Lift.Current), (8.0, Lift.Current)])
    Hook.Track('Slew', [(0.0, 0.0), (5.2, 0.0), (8.0, 18.0)])

    Bay = Kit.Motion('Bay Swing', 16.0,
                     Note='lift, run the trolley in, slew the skip round to the bench and set it down')
    Bay.Track('Hoist', [(0.0, 0.0), (1.0, 0.0), (4.6, Lift.Current), (11.6, Lift.Current),
                        (15.0, 0.0), (16.0, 0.0)])
    Bay.Track('Travel', [(0.0, 0.0), (4.8, 0.0), (8.4, -Travel.Current), (16.0, -Travel.Current)])
    Bay.Track('Slew', [(0.0, 0.0), (5.0, 0.0), (11.0, -Swing.Current), (16.0, -Swing.Current)])

    Kit.Note('The trolley cannot run the whole beam. The hoist case is wider than the flange, so the head '
             'gussets stop it 240 mm short at the root and the tip plate stops it short at the end — which '
             'is what the travel limits say, rather than leaving the clip to find out.')
    Kit.Note('The rope rides up with the block, because a rigid fall cannot pay out. That is the only '
             'reason the hoist case is 1.2 m deep: the 900 mm lift has to go somewhere, and a rope growing '
             'out of the top of its own housing is how this is usually got wrong.')
    Kit.Note('The skip hangs on the hook and rides the lifting link with it, so the clip has to pick it up '
             'before the trolley or the slew moves. Its skids and the column base plate are both on the '
             'slab, which is the plane the floor contract measures.')
    return Kit


#-----------------------------------------------------------------------------------------------------------------------
#                                                 THE TELESCOPIC BOOM CRANE
#-----------------------------------------------------------------------------------------------------------------------


def BuildTelescopicBoomCrane():
    """📝 A trailer-mounted telescopic boom crane standing on its outriggers: a two-axle chassis jacked off
       its tyres, a slewing turret with the counterweight behind it, a three-section boom on a luffing ram,
       and a single fall off the head sheave.

       The rope is the part of a telescopic crane that is almost always faked, because a rigid rope cannot
       pay out and a boom that extends makes the run along it longer. This one is honest: the winch sits on
       the BOOM, not on the turret, so luffing cannot pull the rope off its drum, and the lead runs forward
       inside a 2.6 m guide tube bolted to the base section, so the 2.4 m of extension slides the lead's
       tail along inside the tube instead of tearing it off the winch.

       The hook hangs plumb on a link of its own, driven as the exact negative of the luff. A load that
       leans with the boom is the other thing that gives these away."""
    Kit = Part(
        'TelescopicBoomCrane',
        'Telescopic Boom Crane',
        'Trailer-mounted telescopic boom crane · 7 m three-section boom · 360° slew · 62° luff on a '
        'single ram · four screw outriggers · 5 t duty',
        'A yellow trailer crane set up on its outriggers in a factory yard, its telescopic boom raised '
        'and the hook block hanging plumb below the head.')

    Raise = Kit.Parameter('Boom.Luff', 56.0, 15.0, 62.0, 'how far the boom comes up')
    Reach = Kit.Parameter('Boom.Extend', 1.200, 0.300, 1.200, 'how far each boom section draws out')
    Lift = Kit.Parameter('Hoist.Lift', 0.500, 0.200, 0.600, 'how far the hook block comes up')
    Swing = Kit.Parameter('Turret.Slew', 110.0, 30.0, 180.0, 'how far round the turret slews in the clip')

    Lean = math.radians(8.0)
    Way = (math.cos(Lean), 0.0, math.sin(Lean))                 # along the boom, stowed
    Rise = (-math.sin(Lean), 0.0, math.cos(Lean))               # the boom's own up
    Side = (0.0, 1.0, 0.0)
    Pivot = (0.420, 0.0, 2.240)

    def At(Out, Over=0.0, Lane=0.0):
        """A point on the boom: `Out` along it, `Over` above its axis, `Lane` across."""
        return (Pivot[0] + Way[0] * Out + Rise[0] * Over, Pivot[1] + Lane,
                Pivot[2] + Way[2] * Out + Rise[2] * Over)

    def Pads(Caption, Out, Over, Lane, Thick, Run=0.180):
        """The four wear pads at the mouth of a telescoping section: two tubes do not touch without them."""
        for Index, (Up_, Across) in enumerate(((Over, 0.0), (-Over, 0.0), (0.0, Lane), (0.0, -Lane))):
            Beam(Kit, '%s%d' % (Caption, Index + 1), 'MachinedAlloy', At(Out - Run, Up_, Across), Way,
                 Run, 0.300 if Up_ else Thick, Thick if Up_ else 0.300, 0.004)

    #-- the trailer -------------------------------------------------------------------------------------
    for Index, Lane in enumerate((-0.560, 0.560)):
        Girder(Kit, 'Chassis.Rail%d' % (Index + 1), 'CraneYellow', (0.0, Lane, 0.820), (1.0, 0.0, 0.0),
               6.400, 0.360, 0.220, 0.016, 0.014)
    for Index, Station in enumerate((-3.100, -2.600, 0.000, 2.600)):
        Girder(Kit, 'Chassis.Cross%d' % (Index + 1), 'CraneYellow', (Station, 0.0, 0.820),
               (0.0, 1.0, 0.0), 1.340, 0.360, 0.200, 0.014, 0.012)
    Plate(Kit, 'Chassis.Deck', 'GalvanisedSteel', (0.0, 0.0, 1.020), 6.400, 1.400, 0.040, 0.020)
    Girder(Kit, 'Chassis.Drawbar', 'CraneYellow', (-3.900, 0.0, 0.700), (1.0, 0.0, 0.0), 1.600, 0.220,
           0.180, 0.014, 0.012)
    Barrel(Kit, 'Chassis.Eye', 'ForgedSteel', (-4.740, 0.0, 0.700), (1.0, 0.0, 0.0), 0.120, 0.120,
           Bore=0.054, Segments=18)
    #-- The leg runs UP through the drawbar, because the drawbar is a tube: a leg that stops inside the
    #   hollow is bolted to nothing but air.
    Barrel(Kit, 'Chassis.Leg', 'RobotGraphite', (-3.400, 0.0, 0.445), (0.0, 0.0, 1.0), 0.070, 0.770,
           Segments=16)
    Plate(Kit, 'Chassis.Foot', 'RobotGraphite', (-3.400, 0.0, 0.030), 0.300, 0.300, 0.060, 0.020)
    for Index, Station in enumerate((1.000, 2.900)):
        Shaft(Kit, 'Chassis.Axle%d' % (Index + 1), 'BrushedSteel', (Station, -1.000, 0.455),
              (0.0, 1.0, 0.0), 0.070, 2.000)
        #-- The axle seat has to LAP INTO the rail, not stop under it. The rail is a 16 mm box tube, so a
        #   bracket whose top face stops in the hollow pierces no steel at all: every one of its vertices
        #   misses the walls by 24 mm and the model reads as a floating axle under an untouched trailer.
        #   Top at 0.648 puts 8 mm of the seat inside the bottom flange, which is where a weld goes.
        for Face, Lane in enumerate((-0.560, 0.560)):
            Plate(Kit, 'Chassis.Hanger%d%d' % (Index + 1, Face + 1), 'RobotGraphite',
                  (Station, Lane, 0.518), 0.300, 0.140, 0.260, 0.030)
    Barrel(Kit, 'Chassis.Race', 'MachinedAlloy', (0.0, 0.0, 1.105), (0.0, 0.0, 1.0), 0.620, 0.130,
           Bore=0.460, Segments=30)
    Kit.Weld('Chassis.*')

    #-- Rim and tyre are one wheel, named so the auditor reads them as one: a tyre bored exactly to its own
    #   rim shares that whole cylinder of surface, which is a fit and not a collision.
    for Index, Station in enumerate((1.000, 2.900)):
        for Face, Lane in enumerate((-0.860, 0.860)):
            Barrel(Kit, 'Wheel%d%d' % (Index + 1, Face + 1), 'MachinedAlloy', (Station, Lane, 0.455),
                   (0.0, 1.0, 0.0), 0.240, 0.300, Bore=0.070 + Slip, Segments=24)
            Barrel(Kit, 'Wheel%d%d.Tyre' % (Index + 1, Face + 1), 'TyreRubber', (Station, Lane, 0.455),
                   (0.0, 1.0, 0.0), 0.420, 0.280, Bore=0.240 + Slip, Segments=26)

    #-- the outriggers, deployed: the tyres are 35 mm clear of the slab and the pads carry the crane -----
    for Index, (Station, Out) in enumerate(((-2.100, -1.0), (-2.100, 1.0), (2.100, -1.0), (2.100, 1.0))):
        Tag = 'Rigger%d' % (Index + 1)
        Kit.Weld('%s.*' % Tag)                                  # declared first: Cylinder_ welds its own
        Girder(Kit, '%s.Box' % Tag, 'CraneYellow', (Station, Out * 0.450, 0.760), (0.0, Out, 0.0),
               0.900, 0.320, 0.300, 0.014, 0.012)
        Girder(Kit, '%s.Beam' % Tag, 'CraneYellow', (Station, Out * 1.100, 0.760), (0.0, Out, 0.0),
               1.400, 0.292, 0.272, 0.012, 0.010)
        Cylinder_(Kit, '%s.Jack' % Tag, (Station, Out * 1.700), 0.300, 0.910, 0.090, 0.055,
                  'CraneOrange')
        Barrel(Kit, '%s.Rod' % Tag, 'PolishedChrome', (Station, Out * 1.700, 0.210), (0.0, 0.0, 1.0),
               0.055, 0.260, Segments=16)
        Barrel(Kit, '%s.Pad' % Tag, 'RobotGraphite', (Station, Out * 1.700, 0.040), (0.0, 0.0, 1.0),
               0.200, 0.080, Segments=20)

    Kit.Joint('Slew', (0.0, 0.0, 1.170), (0.0, 0.0, 1.0), None, 'Revolute', (-180.0, 180.0),
              'the turret slewing on the trailer')

    #-- the turret ----------------------------------------------------------------------------------------
    with Kit.On('Slew'):
        Barrel(Kit, 'Turret.Race', 'MachinedAlloy', (0.0, 0.0, 1.235), (0.0, 0.0, 1.0), 0.620, 0.130,
               Bore=0.460, Segments=30)
        Plate(Kit, 'Turret.Body', 'CraneYellow', (-0.200, 0.0, 1.600), 1.800, 1.300, 0.600, 0.080)
        Plate(Kit, 'Turret.Weight', 'RobotGraphite', (-1.280, 0.0, 1.560), 0.560, 1.200, 0.760, 0.040)
        Chevrons(Kit, 'Turret.Hazard', (-1.560, 0.0, 1.560), (0.0, 1.0, 0.0), (-1.0, 0.0, 0.0),
                 1.100, 0.620, 0.300)
        Plate(Kit, 'Turret.Lamp', 'LampEmissive', (0.700, 0.0, 1.780), 0.040, 0.300, 0.130, 0.020)
        Beacon(Kit, 'Turret.Beacon', (-0.700, 0.420, 1.900))
        #-- A bored polygon is not a circle: with 16 sides the flats sit 2% inside the radius, so a bore
        #   drawn at pin + slip has the pin coming through them. Divide by cos(pi/N) first.
        for Index, (Lane, Bracket) in enumerate(((-0.330, -0.190), (0.270, 0.150))):
            Kit.Profile('Turret.Ear%d' % (Index + 1), 'CraneYellow',
                        Section((Pivot[0], Lane, Pivot[2]), (0.0, 1.0, 0.0)),
                        Outline([(-0.400, 0.260), (-0.400, -0.260), (0.190, -0.190), (0.190, 0.190)],
                                0.080), 0.060, Inner=CircleLoop(0.0718, 16), ArcSegments=4)
            Kit.Profile('Turret.Lug%d' % (Index + 1), 'RobotGraphite',
                        Section((0.900, Bracket, 1.520), (0.0, 1.0, 0.0)),
                        Outline([(-0.150, -0.300), (0.150, -0.300), (0.150, 0.150), (-0.150, 0.150)],
                                0.080), 0.040, Inner=CircleLoop(0.0534, 16), ArcSegments=4)
        Shaft(Kit, 'Boom.Pin', 'BrushedSteel', (Pivot[0], -0.400, Pivot[2]), (0.0, 1.0, 0.0), 0.070, 0.800)
        Kit.Weld('Turret.Race', 'Turret.Body', 'Turret.Weight', 'Turret.Hazard', 'Turret.Lamp',
                 'Turret.Ear*', 'Turret.Lug*')

        Kit.Joint('Luff', Pivot, (0.0, -1.0, 0.0), 'Slew', 'Revolute', (-6.0, 62.0),
                  'the boom luffing on its foot pin')

    Eye = At(2.200, -0.420)
    Lifter = Ram(Kit, 'Lift', (0.900, 0.0, 1.520), (0.0, -1.0, 0.0), Eye, Parent='Slew',
                 Barrel_=0.130, Rod=0.075, Stroke=0.900, Swing=70.0)

    #-- the base section, the winch on it and the rope guide ------------------------------------------------
    with Kit.On('Luff'):
        Girder(Kit, 'Boom1', 'CraneYellow', At(2.100), Way, 4.200, 0.520, 0.480, 0.020, 0.018)
        Pads('Boom1.Pad', 4.200, 0.230, 0.210, 0.020)
        for Index, Lane in enumerate((-0.2425, 0.2425)):
            Barrel(Kit, 'Boom1.Boss%d' % (Index + 1), 'RobotGraphite', (Pivot[0], Lane, Pivot[2]),
                   (0.0, 1.0, 0.0), 0.150, 0.055, Bore=0.0716, Segments=20)
            Kit.Profile('Boom1.Lug%d' % (Index + 1), 'RobotGraphite',
                        FrameAt((Eye[0], Lane * 0.5 - 0.020, Eye[2]), Side, Rise),
                        Outline([(-0.120, -0.130), (0.200, -0.130), (0.200, 0.130), (-0.120, 0.130)],
                                0.070), 0.040, Inner=CircleLoop(0.0473, 16), ArcSegments=4)
        for Index, Lane in enumerate((-0.340, 0.340)):
            Kit.Profile('Boom1.Bearing%d' % (Index + 1), 'RobotGraphite',
                        FrameAt(At(0.300, 0.500, Lane), Side, Rise),
                        Outline([(-0.320, -0.170), (0.170, -0.170), (0.170, 0.170), (-0.320, 0.170)],
                                0.090), 0.060, Inner=CircleLoop(0.0718, 16), ArcSegments=4)
        Shaft(Kit, 'Boom1.Shaft', 'BrushedSteel', At(0.300, 0.500, -0.400), Side, 0.070, 0.800)
        Shaft(Kit, 'Boom1.Guide', 'RobotGraphite', At(1.000, 0.300), Way, 0.060, 2.600,
              Bore=Rope + Slip, Segments=16)
        Kit.Weld('Boom1*')
        Drum(Kit, 'Hoist.Drum', At(0.300, 0.500), Side, 0.200, 0.560, 0.070 + Slip)
        Fall(Kit, 'Hoist.Drum.Rope', At(0.300, 0.306), At(1.040, 0.300))

        Kit.Joint('Reach1', Pivot, Way, 'Luff', 'Prismatic', (0.0, Reach.Current),
                  'the second boom section drawing out')

    with Kit.On('Reach1'):
        Girder(Kit, 'Boom2', 'CraneYellow', At(2.500), Way, 3.800, 0.440, 0.400, 0.018, 0.016)
        Pads('Boom2.Pad', 4.400, 0.192, 0.172, 0.020)
        Kit.Weld('Boom2*')

        Kit.Joint('Reach2', Pivot, Way, 'Reach1', 'Prismatic', (0.0, Reach.Current),
                  'the third boom section drawing out')

    #-- the fly section and the head ----------------------------------------------------------------------
    Sheaf = At(5.000, 0.133)
    with Kit.On('Reach2'):
        Girder(Kit, 'Boom3', 'CraneYellow', At(2.800), Way, 3.600, 0.364, 0.324, 0.016, 0.014)
        Beam(Kit, 'Boom3.Head', 'RobotGraphite', At(4.560), Way, 0.200, 0.380, 0.420, 0.020)
        for Index, Lane in enumerate((-0.155, 0.105)):
            Kit.Profile('Boom3.Cheek%d' % (Index + 1), 'RobotGraphite',
                        FrameAt(At(5.000, 0.133, Lane), Side, Rise),
                        Outline([(-0.230, -0.380), (0.230, -0.380), (0.230, 0.160), (-0.230, 0.160)],
                                0.100), 0.050, Inner=CircleLoop(0.0514, 16), ArcSegments=4)
        Sheave(Kit, 'Boom3.Sheave', Sheaf, Side, 0.180, 0.120, 0.0504)
        Shaft(Kit, 'Boom3.Pin', 'BrushedSteel', At(5.000, 0.133, -0.180), Side, 0.050, 0.360)
        Kit.Weld('Boom3', 'Boom3.Head', 'Boom3.Cheek*', 'Boom3.Pad*')
        Fall(Kit, 'Boom3.Sheave.Lead', At(1.050, 0.300), At(5.090, 0.300))
        Fall(Kit, 'Boom3.Sheave.Drop', (Sheaf[0], 0.0, Sheaf[2] - 0.1468), (Sheaf[0], 0.0, 1.8850))

        Kit.Joint('Plumb', Sheaf, (0.0, -1.0, 0.0), 'Reach2', 'Revolute', (-70.0, 70.0),
                  'the fall hanging plumb while the boom luffs')

    with Kit.On('Plumb'):
        Kit.Joint('Hoist', (Sheaf[0], 0.0, 2.000), (0.0, 0.0, 1.0), 'Plumb', 'Prismatic',
                  (0.0, Lift.Current), 'the hook lift: the hook starts down on the slab')

    #-- the block ------------------------------------------------------------------------------------------
    BlockTop = 1.6300
    Kit.Weld('Block.Cheek*', 'Block.Yoke', 'Block.Pin', 'Block.Hook.*', 'Block.Top')
    with Kit.On('Hoist'):
        HookBlock(Kit, 'Block', (Sheaf[0], 0.0, BlockTop), Cheek=0.520, Wide=0.460, Sheaves=1)
        Plate(Kit, 'Block.Top', 'CraneOrange', (Sheaf[0], 0.0, BlockTop + 0.150), 0.560, 0.560, 0.090,
              0.040)
        RopeSocket(Kit, 'Socket', (Sheaf[0], 0.0, BlockTop + 0.195))

    #-- the clips --------------------------------------------------------------------------------------------
    Keys = [(0.0, 0.0), (1.0, 0.0), (6.0, Raise.Current), (12.0, Raise.Current)]
    Up = Kit.Motion('Boom Up', 12.0, Note='luff the boom up off its rest and telescope it out')
    Up.Track('Luff', Keys)
    Up.Track('Plumb', [(Time, -Value) for Time, Value in Keys])
    Up.Track('Reach1', [(0.0, 0.0), (6.4, 0.0), (9.6, Reach.Current), (12.0, Reach.Current)])
    Up.Track('Reach2', [(0.0, 0.0), (6.8, 0.0), (10.0, Reach.Current), (12.0, Reach.Current)])
    Lifter.Track(Up, Pivot, (0.0, -1.0, 0.0), Keys)

    Work = [(0.0, 0.0), (1.4, 0.0), (6.4, 44.0), (15.0, 44.0), (18.6, 6.0), (20.0, 6.0)]
    Yard = Kit.Motion('Yard Pick', 20.0,
                      Note='raise, telescope out, slew the load across the yard and bring the boom back')
    Yard.Track('Luff', Work)
    Yard.Track('Plumb', [(Time, -Value) for Time, Value in Work])
    Yard.Track('Reach1', [(0.0, 0.0), (6.6, 0.0), (9.4, Reach.Current), (14.6, Reach.Current),
                          (17.4, 0.0), (20.0, 0.0)])
    Yard.Track('Reach2', [(0.0, 0.0), (7.0, 0.0), (9.8, Reach.Current), (14.2, Reach.Current),
                          (17.0, 0.0), (20.0, 0.0)])
    Yard.Track('Slew', [(0.0, 0.0), (7.2, 0.0), (12.6, -Swing.Current), (16.0, -Swing.Current),
                        (19.0, 0.0), (20.0, 0.0)])
    Yard.Track('Hoist', [(0.0, 0.0), (2.0, 0.0), (5.0, Lift.Current), (16.2, Lift.Current),
                         (18.8, 0.0), (20.0, 0.0)])
    Lifter.Track(Yard, Pivot, (0.0, -1.0, 0.0), Work)

    Kit.Note('The hook hangs on a plumb link driven as the exact negative of the luff. Parent a load to a '
             'boom without one and it leans over with the steel, which is the single clearest way to tell '
             'a rigged crane from a drawn one.')
    Kit.Note('The winch is on the boom and not on the turret, and the lead runs forward inside a 2.6 m '
             'guide bolted to the base section. Luffing therefore cannot pull the rope off its drum, and '
             'the 2.4 m of telescope only slides the lead along inside the guide.')
    Kit.Note('The drop from the head sheave belongs to the boom, not to the block, so hoisting takes the '
             'block UP the rope instead of dragging the rope into the sheave. The rope end finishes up '
             'between the block cheeks, where it is meant to be.')
    Kit.Note('The tyres clear the slab by 35 mm: the outrigger pads carry the machine. A trailer crane '
             'resting on both at once is one that has not actually been set up.')
    return Kit
