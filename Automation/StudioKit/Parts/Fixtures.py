#==========================================================================================================================================
#                                                           FIXTURES.PY
#==========================================================================================================================================
# 🧩 Architectural and industrial light fittings — the things bolted to a ceiling rather than stood on a tripod.
#    Metres, Z up. Every fitting hangs: it is authored with its LOWEST EMITTING SURFACE on z = 0 and the ceiling
#    plate at the top of the bounding box, so the kit's "stands on z = 0" contract still holds and the manifest's
#    Extent reports the drop. Lift one to ceiling height and it reads the right way up.
#
#    Three rules run through every builder here, because they are the three ways a light fitting goes wrong:
#
#      * NOTHING HANGS IN THE AIR. A suspension wire is not a line drawn between two points. Every rose, lug and
#        gland in this file is BORED, and the wire or the flex runs a centimetre up inside that bore, so the
#        auditor measures a socketed joint and the render has no daylight at either end.
#      * A SECTION CHANGE IS A CHAMFER, TURNED INTO THE BODY. The chamfer at a spot's mouth is a fold in the
#        barrel's own lathe profile, not a ring dropped over the end of it; a folded reflector is one mitred
#        closed section, not a stack of slabs.
#      * NOTHING SHARES A VOLUME IT HAS NOT DECLARED. Every slip fit in this file is cut `Slip` over its shaft and
#        nothing is driven through anything. Where solids do share space it is because they are one pressing
#        (declared with Weld) or because one is captioned as the other's own feature (`Tube.Body.Lens2`).

import math

from Assembly import Part, RoundedRectangle
from Geometry import Cross, FloorFrame, FrameAt, Normalize, PolygonLoop, RoundCorners, SignedArea
from Parts.Common import Knurl, Lathe, RoundedLathe, Sleeve

Slip = 0.00030                      # every bore in this file is cut this much over the shaft that enters it
WireRadius = 0.00110                # suspension wire
WireBore = WireRadius + Slip
CordRadius = 0.00320                # braided mains flex
CordBore = CordRadius + Slip


#------------------------------------------------------------------------------------------------------------------------
#                                                     SHARED VOCABULARY
#------------------------------------------------------------------------------------------------------------------------

def Bearing(First, Second):
    """Unit direction from First to Second, and the distance between them."""
    Run = tuple(Second[Axis] - First[Axis] for Axis in range(3))
    Span = math.sqrt(sum(Value * Value for Value in Run)) or 1.0
    return tuple(Value / Span for Value in Run), Span


def Along(Point, Direction, Distance):
    """Step a world point along a direction."""
    return tuple(Point[Axis] + Direction[Axis] * Distance for Axis in range(3))


def SectionFrame(Origin, Heading):
    """A sketch plane square to a horizontal run: local x across it, local y world-up, local z along it."""
    Across = Cross((0.0, 0.0, 1.0), Heading)
    if math.hypot(*Across[:2]) < 1.0e-9:
        Across = (1.0, 0.0, 0.0)
    return FrameAt(Origin, Normalize(Heading), Normalize(Across))


def FoldedSheet(Points, Thickness, Round=0.004):
    """📝 A folded metal sheet as ONE closed section: walk the fold line, offset it both ways by half the
       thickness, and come back down the other side. Mitred at every vertex, so a fold keeps its wall
       thickness instead of pinching the way a naive per-segment offset does.

       Modelling a folded plate as several overlapping slabs is the usual approach and it is wrong twice: the
       overlaps are interpenetrations, and the folds read as a stack of cards rather than one bent sheet. One
       section extruded once is a single watertight solid with no seam to find.
    """
    Count = len(Points)
    Normals = []
    for Index in range(Count):
        Before = Points[Index - 1] if Index > 0 else Points[0]
        After = Points[Index + 1] if Index < Count - 1 else Points[Count - 1]
        if Index == 0:
            Before, After = Points[0], Points[1]
        elif Index == Count - 1:
            Before, After = Points[Count - 2], Points[Count - 1]
        Run = (After[0] - Before[0], After[1] - Before[1])
        Span = math.hypot(*Run) or 1.0
        Left = (-Run[1] / Span, Run[0] / Span)
        #-- mitre: stretch the averaged normal so the OFFSET faces, not the normals, meet at the fold --------
        Scale = 1.0
        if 0 < Index < Count - 1:
            First = (Points[Index][0] - Points[Index - 1][0], Points[Index][1] - Points[Index - 1][1])
            FirstSpan = math.hypot(*First) or 1.0
            Unit = (-First[1] / FirstSpan, First[0] / FirstSpan)
            Cosine = Left[0] * Unit[0] + Left[1] * Unit[1]
            Scale = 1.0 / max(0.34, abs(Cosine))
        Normals.append((Left[0] * Scale, Left[1] * Scale))

    Half = 0.5 * Thickness
    Shape = [(Points[I][0] + Normals[I][0] * Half, Points[I][1] + Normals[I][1] * Half)
             for I in range(Count)]
    Shape += [(Points[I][0] - Normals[I][0] * Half, Points[I][1] - Normals[I][1] * Half)
              for I in range(Count - 1, -1, -1)]
    return Outline(Shape, Round)


def BarSection(Start, End, Width, Round=0.0):
    """A flat bar between two points of a sketch — the arm of a yoke, the blade of a strap."""
    Run = (End[0] - Start[0], End[1] - Start[1])
    Span = math.hypot(*Run) or 1.0
    Side = (-Run[1] / Span * 0.5 * Width, Run[0] / Span * 0.5 * Width)
    Corners = [(Start[0] + Side[0], Start[1] + Side[1]), (End[0] + Side[0], End[1] + Side[1]),
               (End[0] - Side[0], End[1] - Side[1]), (Start[0] - Side[0], Start[1] - Side[1])]
    return Outline(Corners, Round)


def Outline(Points, Round=0.0, Skip=()):
    """📝 Close a point list into a loop, wound counter-clockwise first.

       RoundCorners tags every fillet with the sense its arc must be swept in, and it reads that sense off
       the winding of the list it is handed. Give it a clockwise list and each fillet comes back swept the
       long way round its circle: the tessellated outline crosses itself, the ear clipper gives up part way
       through the cap, and the extrusion ships with a hole in it that nothing but a closed-surface check
       will ever find. Wind the list the right way round before rounding anything."""
    Points = list(Points)
    if SignedArea(Points) < 0.0:
        Points.reverse()
        Skip = tuple(len(Points) - 1 - Index for Index in Skip)
    return RoundCorners(Points, Round, Skip) if Round > 0.0 else PolygonLoop(Points)


def SaddleSection(Bore, Radius, Gap=140.0, Segments=30):
    """📝 A C-section cradle: the clamp an extruded tube is carried in, open through `Gap` degrees at the
       bottom so the lit face of the tube stays clear of it.

       A full ring round a tube is the lazy answer and it costs the part its floor: the ring reaches below the
       glass, so the lowest thing in the fixture is a lump of steel and the kit's z = 0 contract puts the lens
       in the air. A cradle wraps what it has to and stops."""
    First, Last = math.radians(-90.0 + 0.5 * Gap), math.radians(270.0 - 0.5 * Gap)
    Outer = [(Radius * math.cos(First + (Last - First) * Step / Segments),
              Radius * math.sin(First + (Last - First) * Step / Segments))
             for Step in range(Segments + 1)]
    Inner = [(Bore * math.cos(Last + (First - Last) * Step / Segments),
              Bore * math.sin(Last + (First - Last) * Step / Segments))
             for Step in range(Segments + 1)]
    return Outline(Outer + Inner)


def BarrelDrop(Radius, Length, Lean):
    """How far the lowest point of a tilted spot barrel falls below the centre of its back face — the number
       that puts the rim of a leaning cylinder exactly on the floor."""
    Bore = Radius - 0.0115
    Corners = [(Radius, 0.0), (Radius, Length - 0.0050), (Radius - 0.0050, Length),
               (Bore + 0.0022, Length)]
    return max(Height * math.cos(Lean) + Rim * math.sin(Lean) for Rim, Height in Corners)


def CableBoss(Target, Caption, Origin, Axis=(0.0, 0.0, 1.0), Radius=0.0090, Height=0.018,
              Bore=WireBore, Material='PowderCoatBlack', Sink=0.006, Round=0.0022, Segments=20):
    """📝 The bored lug a suspension wire or a flex actually enters, returned by its mouth.

       `Sink` buries the base of the lug in whatever carries it, so the lug is welded into that pressing
       rather than perched on its skin; the bore is what the wire is socketed into at the other end. A solid
       boss with a wire parked underneath is the defect this helper exists to make impossible.

       `Height` has to beat the bite the wire or the flex takes by a few millimetres. The bore is a hole in
       THIS lug and in nothing else, so a cable that reaches further than the lug is standing in whatever the
       lug is sunk into — the body of the tube, the floor of a barrel — and that is an interpenetration the
       auditor is right to call.
    """
    Direction = Normalize(Axis)
    Target.Revolve(Caption, Material, FrameAt(Origin, Direction), RoundedLathe(
        [(Bore, -Sink), (Radius, -Sink), (Radius, Height), (Bore, Height)], Round, Skip=(0, 1, 3)),
        Segments)
    return Along(Origin, Direction, Height)


def CeilingRose(Target, Caption, Spot, Radius=0.028, Material='PowderCoatBlack', Bore=WireBore,
                Spigot=0.0075, Segments=28):
    """📝 The canopy a suspension disappears into: a bored plate with a filleted spigot under it. `Spot` is on
       the ceiling; the returned point is the spigot's mouth, which is where a wire or a flex is measured from."""
    Plate, Neck = 0.011, max(0.0064, Bore + 0.0038)       # the spigot has to be fatter than its own bore
    Mouth = (Spot[0], Spot[1], Spot[2] - Plate - Spigot)
    Target.Revolve(Caption, Material, FloorFrame(Mouth), RoundedLathe(
        [(Bore, 0.0), (Neck, 0.0), (Neck, Spigot), (Radius - 0.004, Spigot),
         (Radius, Spigot + 0.004), (Radius, Spigot + Plate), (Bore, Spigot + Plate)],
        0.0016, Skip=(0, 5, 6)), Segments)
    return Mouth


def DropWire(Target, Caption, Top, Bottom, Radius=WireRadius, Material='BrushedSteel', Bite=0.013):
    """📝 A suspension wire that is socketed at both ends: it starts `Bite` up inside the rose's bore and
       finishes `Bite` down inside the lug's.

       A wire drawn from the face of a canopy to the face of a fitting touches each along one circle a
       millimetre across. That is a near miss, not a joint — the auditor calls it grazing, and the render
       shows daylight at both ends the moment anything moves."""
    Direction, _ = Bearing(Top, Bottom)
    Target.Pipe(Caption, Material, [Along(Top, Direction, -Bite), Along(Bottom, Direction, Bite)],
                Radius, 10)


def LoopCord(Target, Caption, Top, Bottom, HeadAxis=(0.0, 0.0, -1.0), TailAxis=(0.0, 0.0, 1.0),
             Sag=0.24, Radius=CordRadius, Material='CableJacket', Steps=22, Bite=0.012):
    """📝 A flex drawn as one cubic between two bores, leaving each along the axis of the fitting it enters.

       Pulling a sagging cable through a sine wave and then burying its ends is how a flex ends up entering a
       gland sideways and slicing out through the wall of it. Here the end tangents ARE the two fittings'
       axes, so the straight tail that reaches up inside each bore is collinear with the curve it continues."""
    Head, Tail = Normalize(HeadAxis), Normalize(TailAxis)
    ControlA, ControlB = Along(Top, Head, Sag), Along(Bottom, Tail, Sag)
    Points = [Along(Top, Head, -Bite)]
    for Step in range(Steps + 1):
        Fraction = Step / Steps
        Rest = 1.0 - Fraction
        Points.append(tuple(
            Rest ** 3 * Top[Axis] + 3.0 * Rest * Rest * Fraction * ControlA[Axis]
            + 3.0 * Rest * Fraction * Fraction * ControlB[Axis] + Fraction ** 3 * Bottom[Axis]
            for Axis in range(3)))
    Points.append(Along(Bottom, Tail, -Bite))
    Target.Pipe(Caption, Material, Points, Radius, 12)


def SpotBarrel(Target, Caption, Origin, Axis, Radius=0.0255, Length=0.085, Material='PowderCoatBlack',
               Glass='OpalDiffuser', Segments=30):
    """📝 A cylinder spot turned as ONE body: the barrel, the chamfer at its rim and the flare of its mouth are
       folds in a single lathe profile, with the reflector cone recessed inside it and the lamp capsule at the
       cone's throat. `Origin` is the centre of the back face, which is also what comes back.

       A ring dropped over the end of a barrel to make the chamfer is the most repeated defect in this kit:
       from outside it looks turned, and in section it is two parts sharing a wall. Fold the section instead
       and there is no seam to find. The cone and the capsule are captioned as the barrel's own features
       because that is what they are — you look INTO a spot and find a reflector set back from the aperture."""
    Direction = Normalize(Axis)
    Carrier = FrameAt(Origin, Direction)
    Bore = Radius - 0.0115
    Floor, Throat = 0.009, 0.021
    Target.Revolve('%s.Barrel' % Caption, Material, Carrier, RoundedLathe(
        [(0.0, 0.0), (Radius, 0.0), (Radius, Length - 0.0050), (Radius - 0.0050, Length),
         (Bore + 0.0022, Length), (Bore, Length - 0.0060), (Bore, Floor), (0.0, Floor)],
        0.0016, Skip=(0, 7)), Segments)
    Target.Revolve('%s.Barrel.Cone' % Caption, 'SatinAluminium',
                   FrameAt(Along(Origin, Direction, Throat), Direction), Lathe(
                       [(0.0075, 0.0), (0.0097, 0.0), (Bore + 0.0004, Length - 0.0055 - Throat),
                        (Bore - 0.0018, Length - 0.0055 - Throat)]), Segments)
    Target.Revolve('%s.Barrel.Cone.Lamp' % Caption, Glass,
                   FrameAt(Along(Origin, Direction, Floor - 0.002), Direction),
                   RoundedLathe([(0.0, 0.0), (0.0098, 0.0), (0.0098, 0.0185), (0.0, 0.0185)],
                                0.0030, Skip=(0, 3)), 24)
    return Origin


def LitTube(Target, Caption, Centre, Heading, Radius, Length, Breaks=(), Material='PowderCoatBlack',
            Glass='OpalDiffuser', Margin=0.034, Proud=0.0012, Wide=0.0160, Deep=0.0088):
    """📝 An extruded LED tube: the drawn body, and the lens running along its underside in the lengths
       between whatever is clamped round it.

       The lens is captioned as the body's own glazing because that is what it is, and it is cut at every
       collar rather than run through it — a continuous lens through a bored collar is a strip of glass
       crossing a ring of aluminium, which is exactly the overlap the auditor is for. It stands `Proud` of the
       barrel, so a builder that puts the tube axis at Radius + Proud has its lit face exactly on z = 0."""
    Unit = Normalize(Heading)
    Base = Along(Centre, Unit, -0.5 * Length)
    Carrier = SectionFrame(Base, Unit)
    Target.Cylinder('%s.Body' % Caption, Material, FrameAt(Base, Unit), Radius, Length, Segments=32)
    Edges = [0.0] + [Value + 0.5 * Length for Value in sorted(Breaks)] + [Length]
    Index = 0
    for Slot in range(len(Edges) - 1):
        Low, High = Edges[Slot] + Margin, Edges[Slot + 1] - Margin
        if High - Low < 0.050:
            continue
        Index += 1
        Target.Profile('%s.Body.Lens%d' % (Caption, Index), Glass,
                       Carrier.ShiftedLocal((0.0, 0.5 * Deep - Radius - Proud, 0.0)),
                       RoundedRectangle(Wide, Deep, 0.0022), High, Start=Low, ArcSegments=6)


def TurnedCap(Target, Caption, Origin, Axis, Radius, Lap=0.012, Stand=0.011, Material='PowderCoatBlack',
              Segments=28):
    """A turned end cap pressed into a tube: `Lap` of it is inside the extrusion, `Stand` proud of the cut."""
    Direction = Normalize(Axis)
    Target.Revolve(Caption, Material, FrameAt(Along(Origin, Direction, -Lap), Direction), RoundedLathe(
        [(0.0, 0.0), (Radius + 0.0015, 0.0), (Radius + 0.0015, Lap + Stand), (0.0, Lap + Stand)],
        0.0030, Skip=(0, 3)), Segments)
    return Along(Origin, Direction, Stand)


#------------------------------------------------------------------------------------------------------------------------
#                                                   LINEAR TUBE PENDANT
#------------------------------------------------------------------------------------------------------------------------

def BuildLinearTubePendant():
    """📝 The slim round-section LED tube on wires: a drawn aluminium tube, turned end caps, three bored
       cradles where the suspension picks it up, and the fabric flex looping into the gland on the end cap."""
    Kit = Part(
        'LinearTubePendant',
        'Linear Tube Pendant',
        'Suspended LED tube luminaire · 1.8 m drawn tube · bored suspension cradles · fabric flex feed',
        'Architectural pendant: a slim lit tube hung on three wires with a looping fabric flex.')

    Span = Kit.Parameter('Fixture.TubeLength', 1.800, 0.900, 3.000, 'tube length between end caps')
    Drop = Kit.Parameter('Fixture.Drop', 0.820, 0.250, 2.000, 'ceiling plate to tube centre')
    Gauge = Kit.Parameter('Fixture.TubeRadius', 0.0210, 0.0140, 0.0320, 'tube outside radius')

    Radius = Gauge.Current
    Proud = 0.0020                                            # clears the 1.5 mm stand of the end caps
    Axis = Radius + Proud                                     # lit face on z = 0
    Ceiling = Axis + Drop.Current
    Reach = 0.5 * Span.Current
    Stations = (-0.620, 0.0, 0.620)

    LitTube(Kit, 'Tube', (0.0, 0.0, Axis), (1.0, 0.0, 0.0), Radius, Span.Current,
            Breaks=Stations, Proud=Proud, Margin=0.036)
    TurnedCap(Kit, 'Tube.CapLeft', (-Reach, 0.0, Axis), (-1.0, 0.0, 0.0), Radius)
    TurnedCap(Kit, 'Tube.CapRight', (Reach, 0.0, Axis), (1.0, 0.0, 0.0), Radius)

    #-- the flex gland rides on the shoulder of the right cap ----------------------------------------------
    Gland = CableBoss(Kit, 'Tube.Gland', (Reach - 0.0010, 0.0, Axis + Radius - 0.0010), (0.0, 0.0, 1.0),
                      0.0092, 0.016, CordBore, Sink=0.014)
    Kit.Weld('Tube.Body', 'Tube.CapLeft', 'Tube.CapRight', 'Tube.Gland')

    #-- suspension: a C-section cradle at each station, a wire up to its own rose ---------------------------
    for Index, Spot in enumerate(Stations):
        Name = 'Hanger%d' % (Index + 1)
        Kit.Profile('%s.Cradle' % Name, 'PowderCoatBlack',
                    SectionFrame((Spot - 0.016, 0.0, Axis), (1.0, 0.0, 0.0)),
                    SaddleSection(Radius + Slip, Radius + 0.0120), 0.032)
        Mouth = CableBoss(Kit, '%s.Cradle.Lug' % Name,
                          (Spot, 0.0, Axis + Radius + 0.0080), (0.0, 0.0, 1.0), 0.0090, 0.017)
        DropWire(Kit, '%s.Wire' % Name,
                 CeilingRose(Kit, '%s.Rose' % Name, (Spot, 0.0, Ceiling), 0.026), Mouth)

    #-- the feed: out of its own rose, looping into the gland ----------------------------------------------
    LoopCord(Kit, 'Feed.Cord',
             CeilingRose(Kit, 'Feed.Rose', (0.260, 0.085, Ceiling), 0.026, Bore=CordBore),
             Gland, Sag=0.30)

    Kit.Note('Fixture.Drop lifts the ceiling roses only — the tube keeps its lit face on z = 0.')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                 TWIN TUBE YOKE PENDANT
#------------------------------------------------------------------------------------------------------------------------

def BuildTwinTubeYokePendant():
    """📝 Two lit tubes carried in triangular yokes. Each yoke is a weldment — two bored collars, two flat
       arms rising from the flank of each collar, and the apex boss the wire enters — and the arms are set out
       so the steel clears the glass it is holding."""
    Kit = Part(
        'TwinTubeYokePendant',
        'Twin Tube Yoke Pendant',
        'Twin LED tube pendant · triangular yokes on bored collars · 1.6 m run · wire suspension',
        'Architectural pendant: two lit tubes slung in triangular yokes on wire suspension.')

    Span = Kit.Parameter('Fixture.TubeLength', 1.600, 0.800, 2.800, 'tube length')
    Spread = Kit.Parameter('Fixture.TubeSpread', 0.098, 0.070, 0.180, 'centre distance between the tubes')
    Drop = Kit.Parameter('Fixture.Drop', 0.760, 0.250, 2.000, 'ceiling plate to tube centre')

    Radius, Proud = 0.0185, 0.0020
    Axis = Radius + Proud
    Ceiling = Axis + Drop.Current
    Half = 0.5 * Spread.Current
    Reach = 0.5 * Span.Current
    Stations = (-0.520, 0.0, 0.520)

    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        LitTube(Kit, 'Tube%s' % Side, (0.0, Sign * Half, Axis), (1.0, 0.0, 0.0), Radius, Span.Current,
                Breaks=Stations, Material='PowderCoatWhite', Proud=Proud, Margin=0.034, Wide=0.0140)
        TurnedCap(Kit, 'Tube%s.CapAft' % Side, (-Reach, Sign * Half, Axis), (-1.0, 0.0, 0.0), Radius,
                  Material='PowderCoatWhite')
        TurnedCap(Kit, 'Tube%s.CapFore' % Side, (Reach, Sign * Half, Axis), (1.0, 0.0, 0.0), Radius,
                  Material='PowderCoatWhite')
        Members = ['Tube%s.Body' % Side, 'Tube%s.CapAft' % Side, 'Tube%s.CapFore' % Side]
        if Sign > 0.0:
            #-- the feed enters the fore cap of the right-hand tube ---------------------------------------
            Gland = CableBoss(Kit, 'Tube%s.Gland' % Side,
                              (Reach + 0.0040, Sign * Half, Axis + Radius - 0.0010), (0.0, 0.0, 1.0),
                              0.0092, 0.016, CordBore, Material='PowderCoatWhite', Sink=0.014)
            Members.append('Tube%s.Gland' % Side)
        Kit.Weld(*Members)

    #-- the yokes: two cradles, two arms and the apex boss — one weldment each -----------------------------
    Cradle, Seat = Radius + 0.0120, 0.0265
    Apex = Axis + 0.098
    for Index, Spot in enumerate(Stations):
        Name = 'Yoke%d' % (Index + 1)
        Plane = SectionFrame((Spot - 0.0045, 0.0, 0.0), (1.0, 0.0, 0.0))
        Members = ['%s.Boss' % Name]
        for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
            Kit.Profile('%s.Cradle%s' % (Name, Side), 'SatinAluminium',
                        SectionFrame((Spot - 0.016, Sign * Half, Axis), (1.0, 0.0, 0.0)),
                        SaddleSection(Radius + Slip, Cradle), 0.032)
            Foot = (Sign * (Half + Seat * 0.707), Axis + Seat * 0.707)
            Kit.Profile('%s.Arm%s' % (Name, Side), 'SatinAluminium', Plane,
                        BarSection(Foot, (0.0, Apex), 0.0095, 0.0028), 0.009)
            Members += ['%s.Cradle%s' % (Name, Side), '%s.Arm%s' % (Name, Side)]
        #-- the boss clears the arms: the wire's bite has to end above the steel, not inside it -----------
        Mouth = CableBoss(Kit, '%s.Boss' % Name, (Spot, 0.0, Apex + 0.0020), (0.0, 0.0, 1.0),
                          0.0105, 0.018, Material='SatinAluminium', Sink=0.014)
        Kit.Weld(*Members)
        DropWire(Kit, '%s.Wire' % Name,
                 CeilingRose(Kit, '%s.Rose' % Name, (Spot, 0.0, Ceiling), 0.026,
                             Material='PowderCoatWhite'), Mouth)

    LoopCord(Kit, 'Feed.Cord',
             CeilingRose(Kit, 'Feed.Rose', (0.300, Half + 0.120, Ceiling), 0.026,
                         Material='PowderCoatWhite', Bore=CordBore), Gland, Sag=0.30)

    Kit.Note('Fixture.TubeSpread drives the yokes with the tubes; the collars stay bored to the tube.')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                  TROUGH BATTEN PENDANT
#------------------------------------------------------------------------------------------------------------------------

def BuildTroughBattenPendant():
    """📝 The workshop reflector: a folded steel trough over an exposed tube, the tube pinned into bored hubs
       on the end cheeks. The trough is ONE folded section — it is a bent sheet, not a stack of slabs."""
    Kit = Part(
        'TroughBattenPendant',
        'Trough Batten Pendant',
        'Industrial reflector batten · folded galvanised trough · exposed tube on pinned hubs · 1.25 m',
        'Industrial pendant: a folded sheet reflector over an exposed lamp tube on wire suspension.')

    Span = Kit.Parameter('Fixture.TroughLength', 1.250, 0.700, 2.400, 'trough length')
    Width = Kit.Parameter('Fixture.TroughWidth', 0.380, 0.240, 0.560, 'trough across the mouth')
    Drop = Kit.Parameter('Fixture.Drop', 0.700, 0.250, 2.000, 'ceiling plate to the ridge')

    Reach, Half = 0.5 * Width.Current, 0.5 * Span.Current
    Sheet, Ridge = 0.0045, 0.0900
    Fold = [(-Reach, 0.0200), (-Reach + 0.0200, 0.0520), (0.0, Ridge), (Reach - 0.0200, 0.0520),
            (Reach, 0.0200)]
    Ceiling = Ridge + Drop.Current

    Kit.Profile('Shade.Body', 'GalvanisedSteel', SectionFrame((0.0, 0.0, 0.0), (1.0, 0.0, 0.0))
                .ShiftedLocal((0.0, 0.0, -Half)), FoldedSheet(Fold, Sheet, 0.0060), Span.Current,
                ArcSegments=6)

    #-- end cheeks: the same pressing turned down, each carrying a bored hub --------------------------------
    Glass, Face = 0.0150, Half - 0.0065                       # lamp radius; inside face of the cheek
    Lamp = Glass + 0.0015                                     # the turned caps are what stands on the floor
    Hub, Nose = 0.0120, 0.0132
    Tube = 2.0 * (Face - Hub - 0.0020 - 0.016)                # cap stands 16 mm clear of the hub's mouth
    Cheek = Outline([(-Reach + 0.016, 0.0190), (-Reach + 0.030, 0.0500), (0.0, 0.0845),
                     (Reach - 0.030, 0.0500), (Reach - 0.016, 0.0190), (Reach - 0.040, 0.0030),
                     (-Reach + 0.040, 0.0030)], 0.0120)
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Profile('Shade.Cheek%s' % Side, 'GalvanisedSteel',
                    SectionFrame((Sign * Face, 0.0, 0.0), (Sign, 0.0, 0.0)), Cheek, Sheet)
        Kit.Revolve('Shade.Cheek%s.Hub' % Side, 'GalvanisedSteel',
                    FrameAt((Sign * Face, 0.0, Lamp), (-Sign, 0.0, 0.0)), RoundedLathe(
                        [(0.0058, 0.0), (0.0125, 0.0), (0.0125, Hub), (0.0058, Hub)],
                        0.0022, Skip=(0, 1, 3)), 22)
        Knurl(Kit, 'Shade.Cheek%s.Knob' % Side, (Sign * Face, 0.0, Lamp), (Sign, 0.0, 0.0),
              0.0130, 0.0085, 22, 0.0011, 'BrushedSteel', Start=0.0020)
    Kit.Weld('Shade.Body', 'Shade.CheekLeft', 'Shade.CheekRight', 'Shade.Lug1', 'Shade.Lug2',
             'Shade.Gland')

    #-- the lamp: a lit tube on turned caps, pinned into the hubs ------------------------------------------
    Kit.Cylinder('Lamp.Body', 'OpalDiffuser', FrameAt((-0.5 * Tube, 0.0, Lamp), (1.0, 0.0, 0.0)),
                 Glass, Tube, Segments=30)
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Shoulder = TurnedCap(Kit, 'Lamp.Cap%s' % Side, (Sign * 0.5 * Tube, 0.0, Lamp), (Sign, 0.0, 0.0),
                             Glass, 0.014, 0.016, 'PowderCoatGrey')
        Kit.Cylinder('Lamp.Cap%s.Pin' % Side, 'BrushedSteel', FrameAt(Shoulder, (Sign, 0.0, 0.0)),
                     0.0055, Nose, Segments=16)
    Kit.Weld('Lamp.Body', 'Lamp.CapLeft', 'Lamp.CapRight')

    #-- suspension and feed, all three lugs welded into the pressing ---------------------------------------
    for Index, Spot in enumerate((-0.360, 0.360)):
        Mouth = CableBoss(Kit, 'Shade.Lug%d' % (Index + 1), (Spot, 0.0, Ridge - 0.004),
                          (0.0, 0.0, 1.0), 0.0105, 0.018, Material='GalvanisedSteel', Sink=0.012)
        DropWire(Kit, 'Hanger%d.Wire' % (Index + 1),
                 CeilingRose(Kit, 'Hanger%d.Rose' % (Index + 1), (Spot, 0.0, Ceiling), 0.028), Mouth)
    Gland = CableBoss(Kit, 'Shade.Gland', (0.140, 0.0, Ridge - 0.004), (0.0, 0.0, 1.0),
                      0.0098, 0.013, CordBore, Material='GalvanisedSteel', Sink=0.012)
    LoopCord(Kit, 'Feed.Cord',
             CeilingRose(Kit, 'Feed.Rose', (-0.120, 0.110, Ceiling), 0.026, Bore=CordBore),
             Gland, Sag=0.26)

    Kit.Note('The trough is one folded section; the cheeks, lugs and gland weld into it as one pressing.')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                  FOLDED PLATE PENDANT
#------------------------------------------------------------------------------------------------------------------------

def BuildFoldedPlatePendant():
    """📝 The origami pendant: one plate folded to a ridge with out-turned lips, and the diffuser bedded into
       the lips so the whole underside glows. One section again — the form only works if it reads as a single
       bent sheet rather than two panels leaning together."""
    Kit = Part(
        'FoldedPlatePendant',
        'Folded Plate Pendant',
        'Architectural folded-plate pendant · single bent sheet · bedded opal diffuser · twin wire suspension',
        'Architectural pendant: one folded plate with a glowing diffuser bedded into its lips.')

    Width = Kit.Parameter('Fixture.PlateWidth', 0.640, 0.300, 1.400, 'plate length along the run')
    Reach = Kit.Parameter('Fixture.PlateSpan', 0.264, 0.180, 0.420, 'plate across the lips')
    Drop = Kit.Parameter('Fixture.Drop', 0.680, 0.250, 2.000, 'ceiling plate to the ridge')

    Half, Lip = 0.5 * Reach.Current, 0.0200
    Sheet, Ridge = 0.0050, 0.1480
    #-- the section runs across the plate; SectionFrame along +y puts local x on world -x, so mirror it -----
    Fold = [(-Half, 0.0045), (-Half + Lip, 0.0230), (0.0, Ridge), (Half - Lip, 0.0230), (Half, 0.0045)]
    Ceiling = Ridge + Drop.Current

    Kit.Profile('Shell.Body', 'CobaltBlue', SectionFrame((0.0, 0.0, 0.0), (0.0, 1.0, 0.0))
                .ShiftedLocal((0.0, 0.0, -0.5 * Width.Current)),
                FoldedSheet([(-Point[0], Point[1]) for Point in Fold], Sheet, 0.0045),
                Width.Current, ArcSegments=6)

    #-- the lit underside, bedded into both lips and captioned as the shell's own glazing ------------------
    Kit.Profile('Shell.Body.Diffuser', 'OpalDiffuser',
                SectionFrame((0.0, 0.0, 0.0110), (0.0, 1.0, 0.0))
                .ShiftedLocal((0.0, 0.0, -0.5 * Width.Current + 0.0060)),
                RoundedRectangle(2.0 * Half - 0.0200, 0.0220, 0.0045), Width.Current - 0.0120,
                ArcSegments=6)

    #-- suspension and feed, sunk into the ridge -----------------------------------------------------------
    for Index, Spot in enumerate((-0.212, 0.212)):
        Mouth = CableBoss(Kit, 'Shell.Lug%d' % (Index + 1), (0.0, Spot, Ridge - 0.008),
                          (0.0, 0.0, 1.0), 0.0098, 0.017, Material='CobaltBlue', Sink=0.014)
        DropWire(Kit, 'Hanger%d.Wire' % (Index + 1),
                 CeilingRose(Kit, 'Hanger%d.Rose' % (Index + 1), (0.0, Spot, Ceiling), 0.026,
                             Material='PowderCoatWhite'), Mouth)
    Gland = CableBoss(Kit, 'Shell.Gland', (0.0, 0.0, Ridge - 0.008), (0.0, 0.0, 1.0),
                      0.0098, 0.013, CordBore, Material='CobaltBlue', Sink=0.014)
    Kit.Weld('Shell.Body', 'Shell.Lug1', 'Shell.Lug2', 'Shell.Gland')
    DropWire(Kit, 'Feed.Cord',
             CeilingRose(Kit, 'Feed.Rose', (0.0, 0.0, Ceiling), 0.026, Material='PowderCoatWhite',
                         Bore=CordBore), Gland, Radius=CordRadius, Material='CableJacket')

    Kit.Note('Fixture.PlateSpan opens the fold; the diffuser is cut to the lips it beds into.')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                   STRAP SPOT PENDANT
#------------------------------------------------------------------------------------------------------------------------

def BuildStrapSpotPendant():
    """📝 A cylinder spot swinging in a folded brass strap: the strap is one bent bar, the spot turns in a
       collar bored to it, and the flex runs down through the eye on the strap's arm and loops into the gland
       in the spot's back."""
    Kit = Part(
        'StrapSpotPendant',
        'Strap Spot Pendant',
        'Cord-hung cylinder spot · folded brass strap · bored tilt collar · looping fabric flex',
        'Designer pendant spot: a cylinder turning in a folded brass strap on a fabric flex.')

    Drop = Kit.Parameter('Fixture.Drop', 0.560, 0.220, 1.600, 'strap arm to the ceiling plate')
    Tilt = Kit.Parameter('Fixture.Tilt', 34.0, 0.0, 70.0, 'spot tilt off vertical in degrees')
    Gauge = Kit.Parameter('Fixture.BarrelRadius', 0.0255, 0.0180, 0.0380, 'spot barrel radius')

    Radius, Length = Gauge.Current, 0.085
    Angle = math.radians(Tilt.Current)
    Aim = Normalize((math.sin(Angle), 0.0, -math.cos(Angle)))
    Square = (math.cos(Angle), 0.0, math.sin(Angle))          # in-plane normal to the barrel axis

    #-- the mouth rim is the lowest thing in the part ------------------------------------------------------
    Back = (0.0, 0.0, BarrelDrop(Radius, Length, Angle))
    SpotBarrel(Kit, 'Head', Back, Aim, Radius, Length)

    #-- the tilt collar, bored over the barrel -------------------------------------------------------------
    Seat = Along(Back, Aim, 0.030)
    Sleeve(Kit, 'Head.Collar', Seat, Aim, Radius + Slip, Radius + 0.0090, 0.022, 'TurnedBrass', 0.0022, 30)

    #-- the strap: one folded bar, its toe buried in the collar's flank ------------------------------------
    Toe = Along(Along(Seat, Aim, 0.011), Square, -0.030)
    Arm, Knee = 0.2480, 0.0780
    Strap = [(-0.0680, Arm), (-0.1280, Arm), (-0.1280, Knee), (Toe[0], Toe[2])]
    Kit.Profile('Strap.Blade', 'TurnedBrass', SectionFrame((0.0, -0.0090, 0.0), (0.0, 1.0, 0.0)),
                FoldedSheet([(-Point[0], Point[1]) for Point in Strap], 0.0055, 0.0060), 0.018,
                ArcSegments=6)
    Eye = CableBoss(Kit, 'Strap.Blade.Eye', (-0.0625, 0.0, Arm + 0.0020), (0.0, 0.0, 1.0),
                    0.0098, 0.012, CordBore, 'TurnedBrass', Sink=0.016)
    Kit.Weld('Strap.Blade', 'Head.Collar')

    #-- the flex: down through the eye, then a loop into the gland in the spot's back ----------------------
    Gland = CableBoss(Kit, 'Head.Barrel.Gland', Back, tuple(-Value for Value in Aim),
                      0.0092, 0.018, CordBore, Sink=0.006)
    Ceiling = Arm + Drop.Current
    Rose = CeilingRose(Kit, 'Feed.Rose', (-0.0625, 0.0, Ceiling), 0.028, Bore=CordBore)
    Kit.Pipe('Feed.Lead', 'CableJacket', [Along(Rose, (0.0, 0.0, 1.0), 0.012),
                                          (-0.0625, 0.0, Arm - 0.0320)], CordRadius, 12)
    LoopCord(Kit, 'Feed.Lead.Loop', (-0.0625, 0.0, Arm - 0.0250), Gland,
             TailAxis=tuple(-Value for Value in Aim), Sag=0.072, Bite=0.010)

    Kit.Note('Fixture.Tilt swings the barrel in its collar and the strap toe follows the collar round.')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                      TRACK SPOT RUN
#------------------------------------------------------------------------------------------------------------------------

def BuildTrackSpotRun():
    """📝 A suspended three-circuit track with four heads on it. The rail is a real C-section — one closed
       profile with a slot down the underside — and every adaptor is a T that runs UP into that slot, which is
       what stops a track head reading as a lamp parked under a bar."""
    Kit = Part(
        'TrackSpotRun',
        'Track Spot Run',
        'Suspended three-circuit track · 2.0 m C-section rail · four adjustable cylinder heads',
        'Retail track lighting: a suspended C-section rail carrying four adjustable cylinder spots.')

    Span = Kit.Parameter('Fixture.TrackLength', 2.000, 1.000, 4.000, 'track length')
    Drop = Kit.Parameter('Fixture.Drop', 0.420, 0.150, 1.500, 'ceiling plate to the rail top')
    Heads = Kit.Parameter('Fixture.HeadCount', 4.0, 2.0, 6.0, 'heads on the run')

    Radius, Length, Pitch = 0.0235, 0.075, 0.440
    Count = int(round(Heads.Current))
    Swings = (-24.0, 16.0, -9.0, 32.0, -17.0, 23.0)
    Tilts = (30.0, 44.0, 22.0, 38.0, 26.0, 34.0)
    Stem, Offset, Collar = 0.0125, 0.0460, 0.030

    #-- Every head hangs beside its stem, not under it. A vertical post dropped onto the top of a tilted
    #   barrel runs straight through the back of it: the barrel climbs away from the collar at the tilt
    #   angle, so the only place a straight stem can live is clear of the barrel's swept cylinder. The
    #   lowest rim across the run then sets the rail height, and the deepest barrel lands on z = 0.
    Leans = [math.radians(Value) for Value in Tilts[:Count]]
    Floors = [BarrelDrop(Radius, Length, Lean) for Lean in Leans]
    Seats = [Floors[Index] - (Collar + 0.011) * math.cos(Leans[Index]) for Index in range(Count)]
    Base = max(Floors[Index] + Radius * math.sin(Leans[Index]) for Index in range(Count)) + 0.020
    Ceiling = Base + 0.036 + Drop.Current

    Section = Outline([
        (-0.0175, 0.0), (-0.0085, 0.0), (-0.0085, 0.0065), (-0.0130, 0.0065), (-0.0130, 0.0305),
        (0.0130, 0.0305), (0.0130, 0.0065), (0.0085, 0.0065), (0.0085, 0.0), (0.0175, 0.0),
        (0.0175, 0.0360), (-0.0175, 0.0360)], 0.0012)
    Kit.Profile('Track.Rail', 'PowderCoatBlack',
                SectionFrame((0.0, 0.0, Base), (1.0, 0.0, 0.0)).ShiftedLocal((0.0, 0.0, -0.5 * Span.Current)),
                Section, Span.Current, ArcSegments=5)
    for Side, Sign in (('Left', -1.0), ('Right', 1.0)):
        Kit.Profile('Track.Cap%s' % Side, 'PowderCoatBlack',
                    SectionFrame((Sign * (0.5 * Span.Current - 0.012), 0.0, Base), (Sign, 0.0, 0.0)),
                    Outline([(-0.0190, 0.0), (0.0190, 0.0), (0.0190, 0.0375), (-0.0190, 0.0375)],
                            0.0035), 0.0140)

    #-- suspension off the rail's top face -----------------------------------------------------------------
    Lugs = []
    for Index, Fraction in enumerate((-0.42, 0.42)):
        Spot = Fraction * Span.Current
        Mouth = CableBoss(Kit, 'Track.Lug%d' % (Index + 1), (Spot, 0.0, Base + 0.0350),
                          (0.0, 0.0, 1.0), 0.0095, 0.017, Sink=0.0035)
        Lugs.append('Track.Lug%d' % (Index + 1))
        DropWire(Kit, 'Hanger%d.Wire' % (Index + 1),
                 CeilingRose(Kit, 'Hanger%d.Rose' % (Index + 1), (Spot, 0.0, Ceiling), 0.025), Mouth)
    Kit.Weld('Track.Rail', 'Track.CapLeft', 'Track.CapRight', *Lugs)

    #-- the heads ------------------------------------------------------------------------------------------
    Adaptor = Outline([
        (-0.0125, -0.0125), (0.0125, -0.0125), (0.0125, -0.0005), (0.00825, -0.0005), (0.00825, 0.0085),
        (0.0125, 0.0085), (0.0125, 0.0280), (-0.0125, 0.0280), (-0.0125, 0.0085), (-0.00825, 0.0085),
        (-0.00825, -0.0005), (-0.0125, -0.0005)], 0.0010)
    for Index in range(Count):
        Name = 'Head%d' % (Index + 1)
        Spot = (Index - 0.5 * (Count - 1)) * Pitch
        Swing, Lean = math.radians(Swings[Index]), Leans[Index]
        Aim = Normalize((math.sin(Lean) * math.cos(Swing), math.sin(Lean) * math.sin(Swing),
                         -math.cos(Lean)))
        Sideways = (math.sin(Swing), -math.cos(Swing), 0.0)   # horizontal, square to the head's azimuth

        Kit.Profile('%s.Adaptor' % Name, 'PowderCoatBlack',
                    SectionFrame((Spot, 0.0, Base), (1.0, 0.0, 0.0)).ShiftedLocal((0.0, 0.0, -0.015)),
                    Adaptor, 0.030, ArcSegments=5)

        #-- the barrel hangs one stem's width to the side, its collar bored over it --------------------
        Seat = Along((Spot, 0.0, Seats[Index]), Sideways, -Offset)
        Back = Along(Seat, Aim, -Collar - 0.011)
        Kit.Cylinder('%s.Stem' % Name, 'PowderCoatBlack',
                     FrameAt((Spot, 0.0, Seats[Index] - 0.012), (0.0, 0.0, 1.0)), Stem,
                     Base - 0.0085 - Seats[Index] + 0.012, Segments=24)
        Knurl(Kit, '%s.Scale' % Name, (Spot, 0.0, Base - 0.0300), (0.0, 0.0, 1.0),
              Stem + 0.0034, 0.0100, 30, 0.0011, 'PowderCoatBlack', Bore=Stem + Slip)
        Kit.Cylinder('%s.Arm' % Name, 'PowderCoatBlack',
                     FrameAt((Spot, 0.0, Seats[Index]), tuple(-Value for Value in Sideways)),
                     0.0075, Offset - 0.0280, Segments=18)
        Sleeve(Kit, '%s.Collar' % Name, Along(Back, Aim, Collar), Aim, Radius + Slip, Radius + 0.0090,
               0.022, 'PowderCoatBlack', 0.0022, 30)
        Kit.Weld('%s.Adaptor' % Name, '%s.Stem' % Name, '%s.Arm' % Name, '%s.Collar' % Name)

        SpotBarrel(Kit, Name, Back, Aim, Radius, Length)

    Kit.Note('Fixture.HeadCount is read at build time; each head carries its own swing and tilt.')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                   DOME SHADE PENDANT
#------------------------------------------------------------------------------------------------------------------------

def BuildDomeShadePendant():
    """📝 The warehouse dome. The shade, its stepped neck, the rim bead and the bore the lampholder plugs into
       are ONE turned profile, which is how a spun shade is actually made — stacked primitives in the same
       place would be three seams and a hollow nobody can see into."""
    Kit = Part(
        'DomeShadePendant',
        'Dome Shade Pendant',
        'Industrial dome pendant · spun shade and stepped neck as one turning · ceramic holder · cord drop',
        'Industrial pendant: a spun dome shade on a stepped neck, a ceramic holder and a fabric cord.')

    Mouth = Kit.Parameter('Fixture.ShadeRadius', 0.168, 0.110, 0.280, 'shade mouth radius')
    Drop = Kit.Parameter('Fixture.Drop', 0.860, 0.300, 2.200, 'shade mouth to the ceiling plate')

    Reach = Mouth.Current
    Neck = 0.1780
    Shade = RoundedLathe([
        (Reach, 0.0), (Reach, 0.0120), (Reach - 0.0180, 0.0480), (Reach - 0.0580, 0.0880),
        (Reach - 0.1040, 0.1120), (0.0520, 0.1220),
        (0.0520, 0.1320), (0.0420, 0.1320), (0.0420, 0.1440), (0.0340, 0.1440), (0.0340, 0.1580),
        (0.0260, 0.1580), (0.0260, Neck),
        (0.0205, Neck), (0.0205, 0.1300), (0.0460, 0.1180), (0.0460, 0.1120),
        (Reach - 0.1020, 0.1075), (Reach - 0.0570, 0.0835), (Reach - 0.0170, 0.0435),
        (Reach - 0.0105, 0.0120), (Reach - 0.0105, 0.0),
    ], 0.0035, Skip=(0, 21))
    Kit.Revolve('Shade.Body', 'PowderCoatWhite', FloorFrame((0.0, 0.0, 0.0)), Shade, 48)
    Kit.Revolve('Shade.Body.Collar', 'TurnedBrass', FloorFrame((0.0, 0.0, Neck - 0.0060)), RoundedLathe(
        [(CordBore, 0.0), (0.0300, 0.0), (0.0300, 0.0240), (CordBore, 0.0240)], 0.0028,
        Skip=(0, 1, 3)), 28)

    #-- holder and lamp, both plugged into the bore above them ---------------------------------------------
    Kit.Revolve('Lamp.Holder', 'LampCeramic', FloorFrame((0.0, 0.0, 0.0840)), RoundedLathe(
        [(0.0152, 0.0), (0.0235, 0.0), (0.0235, 0.0320), (0.0205, 0.0400), (0.0152, 0.0400)],
        0.0026, Skip=(0, 4)), 28)
    Kit.Cylinder('Lamp.Holder.Spigot', 'TurnedBrass', FloorFrame((0.0, 0.0, 0.1180)),
                 0.0200, 0.0320, Inner=0.0152, Segments=24)
    Kit.Revolve('Lamp.Globe', 'OpalDiffuser', FloorFrame((0.0, 0.0, 0.0040)), RoundedLathe(
        [(0.0, 0.0), (0.0280, 0.0150), (0.0355, 0.0420), (0.0290, 0.0680), (0.0148, 0.0800),
         (0.0148, 0.1020), (0.0, 0.1020)], 0.0090, Skip=(0, 5, 6)), 30)

    Ceiling = Neck + Drop.Current
    DropWire(Kit, 'Feed.Cord',
             CeilingRose(Kit, 'Feed.Rose', (0.0, 0.0, Ceiling), 0.030, Bore=CordBore),
             (0.0, 0.0, Neck + 0.0180), Radius=CordRadius, Material='CableJacket')

    Kit.Note('Fixture.ShadeRadius drives the spinning; the neck steps and the holder bore stay fixed.')
    return Kit


#------------------------------------------------------------------------------------------------------------------------
#                                                   CHEVRON LINE ARRAY
#------------------------------------------------------------------------------------------------------------------------

def BuildChevronLineArray():
    """📝 The ceiling run: slim battens mitred into cast couplers so the lit line turns a corner without a
       break. The whole run is one luminaire and one weld group, because that is what a continuous run is."""
    Kit = Part(
        'ChevronLineArray',
        'Chevron Line Array',
        'Continuous-run ceiling array · four mitred LED battens · cast corner couplers · bored drop stems',
        'Architectural ceiling array: a zig-zag run of slim LED battens joined by cast corner couplers.')

    Bay = Kit.Parameter('Array.BayLength', 1.040, 0.600, 1.800, 'batten length between corners')
    Sweep = Kit.Parameter('Array.BayRise', 0.560, 0.200, 1.100, 'how far each bay steps across')
    Plenum = Kit.Parameter('Array.Plenum', 0.165, 0.060, 0.600, 'batten top to the ceiling plate')

    Deep, Wide, Proud = 0.0720, 0.0520, 0.0010             # batten section; the lens stands Proud of it
    Run = math.sqrt(max(Bay.Current ** 2 - Sweep.Current ** 2, 0.040))
    Corners = [(Index * Run - 2.0 * Run, (Index % 2) * Sweep.Current - 0.5 * Sweep.Current)
               for Index in range(5)]
    Ceiling = Proud + Deep + 0.0130 + Plenum.Current      # the couplers stand proud of the battens

    Members = []
    for Index in range(len(Corners) - 1):
        First, Second = Corners[Index], Corners[Index + 1]
        Heading = Normalize((Second[0] - First[0], Second[1] - First[1], 0.0))
        Length = math.dist(First, Second)
        Name = 'Batten%d' % (Index + 1)
        Carrier = SectionFrame((First[0], First[1], Proud + 0.5 * Deep), Heading)
        Kit.Profile(Name, 'PowderCoatBlack', Carrier, RoundedRectangle(Wide, Deep, 0.0060), Length,
                    ArcSegments=6)
        Kit.Profile('%s.Lens' % Name, 'OpalDiffuser',
                    Carrier.ShiftedLocal((0.0, 0.0070 - 0.5 * Deep - Proud, 0.0)),
                    RoundedRectangle(Wide - 0.0160, 0.0140, 0.0040), Length - 0.046, Start=0.046,
                    ArcSegments=6)
        Members.append(Name)

    for Index, Spot in enumerate(Corners):
        Name = 'Coupler%d' % (Index + 1)
        Kit.Revolve(Name, 'PowderCoatBlack', FloorFrame((Spot[0], Spot[1], Proud)), RoundedLathe(
            [(0.0, 0.0), (0.0310, 0.0), (0.0310, Deep), (0.0200, Deep), (0.0200, Deep + 0.0150),
             (0.0082, Deep + 0.0150), (0.0082, Deep + 0.0010), (0.0, Deep + 0.0010)],
            0.0040, Skip=(0, 5, 6, 7)), 30)
        Members.append(Name)
    Kit.Weld(*Members)

    #-- drop stems off the three couplers that carry the run -----------------------------------------------
    for Index in (0, 2, 4):
        Spot = Corners[Index]
        Name = 'Mount%d' % (Index // 2 + 1)
        Kit.Cylinder('%s.Stem' % Name, 'BrushedSteel',
                     FloorFrame((Spot[0], Spot[1], Proud + Deep + 0.0020)), 0.0079,
                     Plenum.Current - 0.0020 - 0.0075 + 0.0130, Segments=20)
        CeilingRose(Kit, '%s.Rose' % Name, (Spot[0], Spot[1], Ceiling), 0.030, Bore=0.0079 + Slip)

    Kit.Note('Array.BayLength and Array.BayRise set the chevron; the couplers follow the corners.')
    return Kit
