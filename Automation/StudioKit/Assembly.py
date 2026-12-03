#==========================================================================================================================================
#                                                           ASSEMBLY.PY
#==========================================================================================================================================
# 🧩 One part description driving two outputs: a parametric SolidArc feature tree and a tessellated game mesh.
#    Every solid below maps onto exactly one SolidArc sketch plus one sweep step, so the .solidarc document and the
#    .glb/.obj mesh are always the same shape — the CAD file is the source, the mesh is its tessellation.

import fnmatch
import math

import Geometry
import MeshKit
import SolidArcDocument as Arc
from Geometry import ArcTo, Frame, LineTo, PolygonLoop, RoundCorners
from Materials import StudioFinishes


#------------------------------------------------------------------------------------------------------------------------
#                                                      SOLID RECORDS
#------------------------------------------------------------------------------------------------------------------------

class Solid:
    """Base record. `Caption` becomes the body name in the SolidArc outliner and the OBJ group suffix."""

    def __init__(self, Caption, Material):
        self.Caption = Caption
        self.Material = Material

    def Hoist(self, Height):
        """Lift this body in world z. Nearly every solid is placed by one frame, so one shift does it."""
        self.Frame = self.Frame.Shifted((0.0, 0.0, Height))


class ProfileSolid(Solid):
    """Closed planar loop extruded along the frame's +z (SolidArc: Sketch → Extrude)."""

    def __init__(self, Caption, Material, Frame_, Loop, Height, Start=0.0, Inner=None, ArcSegments=10):
        Solid.__init__(self, Caption, Material)
        self.Frame = Frame_
        self.Loop = Geometry.EnsureCounterClockwise(Loop)
        self.Inner = Geometry.EnsureCounterClockwise(Inner) if Inner else None
        self.Height = Height
        self.Start = Start
        self.ArcSegments = ArcSegments

    def Tessellate(self, Target):
        HeightValue = Arc.Resolve(self.Height).Value
        StartValue = Arc.Resolve(self.Start).Value
        if self.Inner is not None:
            MeshKit.BuildHollowExtrusion(Target, self.Frame.ShiftedLocal((0.0, 0.0, StartValue)), self.Loop,
                                         self.Inner, HeightValue - StartValue, self.Material, self.ArcSegments)
        else:
            MeshKit.BuildExtrusion(Target, self.Frame, self.Loop, HeightValue, self.Material,
                                   self.ArcSegments, StartValue)

    def Author(self, Document):
        Sketch = Document.AddSketch(self.Frame, self.Caption)
        AuthorLoop(Sketch.Sketch, self.Loop)
        if self.Inner is not None:
            AuthorLoop(Sketch.Sketch, self.Inner)
        Sweep = Document.AddExtrude(Sketch.Label, self.Height, self.Caption, Start=self.Start)
        return Sweep.Label


class BlockSolid(Solid):
    """Rectangle centred on the frame origin, extruded along +z. Dimensions may bind document parameters."""

    def __init__(self, Caption, Material, Frame_, Width, Depth, Height, Round=0.0, Start=0.0):
        Solid.__init__(self, Caption, Material)
        self.Frame = Frame_
        self.Width = Width
        self.Depth = Depth
        self.Height = Height
        self.Round = Round
        self.Start = Start

    def Outline(self):
        HalfWidth = 0.5 * Arc.Resolve(self.Width).Value
        HalfDepth = 0.5 * Arc.Resolve(self.Depth).Value
        Corners = [(-HalfWidth, -HalfDepth), (HalfWidth, -HalfDepth), (HalfWidth, HalfDepth), (-HalfWidth, HalfDepth)]
        if self.Round > 0.0:
            return RoundCorners(Corners, min(self.Round, 0.49 * min(2 * HalfWidth, 2 * HalfDepth)))
        return PolygonLoop(Corners)

    def Tessellate(self, Target):
        MeshKit.BuildExtrusion(Target, self.Frame, self.Outline(), Arc.Resolve(self.Height).Value,
                               self.Material, 8, Arc.Resolve(self.Start).Value)

    def Author(self, Document):
        Step = Document.AddSketch(self.Frame, self.Caption)
        Sketch = Step.Sketch
        if self.Round > 0.0:
            AuthorLoop(Sketch, self.Outline())
        else:
            # The construct-tile rectangle: four corners counter-clockwise, H / V / H / V on the sides and the two
            # extents dimensioned (bound to a parameter when the caller passed one).
            Width = Arc.Resolve(self.Width)
            Depth = Arc.Resolve(self.Depth)
            HalfWidth, HalfDepth = 0.5 * Width.Value, 0.5 * Depth.Value
            First = Sketch.AddPoint((-HalfWidth, -HalfDepth))
            Sketch.AddPoint((HalfWidth, -HalfDepth))
            Sketch.AddPoint((HalfWidth, HalfDepth))
            Sketch.AddPoint((-HalfWidth, HalfDepth))
            Bottom = Sketch.AddLine(First, First + 1)
            Sketch.AddLine(First + 1, First + 2)
            Sketch.AddLine(First + 2, First + 3)
            Sketch.AddLine(First + 3, First)
            Sketch.Constrain(Arc.ConstraintHorizontal, Bottom, Label='H1')
            Sketch.Constrain(Arc.ConstraintVertical, Bottom + 1, Label='V1')
            Sketch.Constrain(Arc.ConstraintHorizontal, Bottom + 2, Label='H2')
            Sketch.Constrain(Arc.ConstraintVertical, Bottom + 3, Label='V2')
            Sketch.ConstrainDimension(Arc.ConstraintHorizontalDistance, 0, First,
                                      Width.Scaled(-0.5), 'X')
            Sketch.ConstrainDimension(Arc.ConstraintVerticalDistance, 0, First,
                                      Depth.Scaled(-0.5), 'Y')
            Sketch.ConstrainDimension(Arc.ConstraintHorizontalDistance, First, First + 1, Width, 'Width')
            Sketch.ConstrainDimension(Arc.ConstraintVerticalDistance, First, First + 3, Depth, 'Depth')
        Sweep = Document.AddExtrude(Step.Label, self.Height, self.Caption, Start=self.Start)
        return Sweep.Label


class CylinderSolid(Solid):
    """Circle on the frame plane extruded along +z; an inner radius makes it a tube (annular profile)."""

    def __init__(self, Caption, Material, Frame_, Radius, Height, Inner=None, Start=0.0, Segments=32):
        Solid.__init__(self, Caption, Material)
        self.Frame = Frame_
        self.Radius = Radius
        self.Height = Height
        self.Inner = Inner
        self.Start = Start
        self.Segments = Segments

    def Tessellate(self, Target):
        RadiusValue = Arc.Resolve(self.Radius).Value
        HeightValue = Arc.Resolve(self.Height).Value
        StartValue = Arc.Resolve(self.Start).Value
        Outer = CircleLoop(RadiusValue, self.Segments)
        if self.Inner is not None:
            MeshKit.BuildHollowExtrusion(Target, self.Frame.ShiftedLocal((0.0, 0.0, StartValue)), Outer,
                                         CircleLoop(Arc.Resolve(self.Inner).Value, self.Segments),
                                         HeightValue - StartValue, self.Material, 1)
        else:
            MeshKit.BuildExtrusion(Target, self.Frame, Outer, HeightValue, self.Material, 1, StartValue)

    def Author(self, Document):
        Step = Document.AddSketch(self.Frame, self.Caption)
        Sketch = Step.Sketch
        Centre = Sketch.AddPoint((0.0, 0.0))
        Sketch.Constrain(Arc.ConstraintHorizontalDistance, 0, Centre, Value=0.0, Label='X')
        Sketch.Constrain(Arc.ConstraintVerticalDistance, 0, Centre, Value=0.0, Label='Y')
        Outer = Sketch.AddCircle(Centre, Arc.Resolve(self.Radius).Value)
        Sketch.ConstrainDimension(Arc.ConstraintRadius, Outer, -1, Arc.Resolve(self.Radius), 'Radius')
        if self.Inner is not None:
            Bore = Sketch.AddCircle(Centre, Arc.Resolve(self.Inner).Value)
            Sketch.ConstrainDimension(Arc.ConstraintRadius, Bore, -1, Arc.Resolve(self.Inner), 'Bore')
        Sweep = Document.AddExtrude(Step.Label, self.Height, self.Caption, Start=self.Start)
        return Sweep.Label


class PrismSolid(Solid):
    """Regular polygon extruded along +z — hex knobs, octagonal bases, truss nodes."""

    def __init__(self, Caption, Material, Frame_, Radius, Sides, Height, Phase=0.0, Start=0.0):
        Solid.__init__(self, Caption, Material)
        self.Frame = Frame_
        self.Radius = Radius
        self.Sides = Sides
        self.Height = Height
        self.Phase = Phase
        self.Start = Start

    def Outline(self):
        RadiusValue = Arc.Resolve(self.Radius).Value
        return PolygonLoop([(RadiusValue * math.cos(self.Phase + 2.0 * math.pi * Step / self.Sides),
                             RadiusValue * math.sin(self.Phase + 2.0 * math.pi * Step / self.Sides))
                            for Step in range(self.Sides)])

    def Tessellate(self, Target):
        MeshKit.BuildExtrusion(Target, self.Frame, self.Outline(), Arc.Resolve(self.Height).Value,
                               self.Material, 1, Arc.Resolve(self.Start).Value)

    def Author(self, Document):
        Step = Document.AddSketch(self.Frame, self.Caption)
        AuthorLoop(Step.Sketch, self.Outline())
        Sweep = Document.AddExtrude(Step.Label, self.Height, self.Caption, Start=self.Start)
        return Sweep.Label


class LoftSolid(Solid):
    """📝 A solid skinned through a stack of closed sections — the kit's chamfers and tapers. Sections are
       (Loop, Height) in frame-local space; each becomes its own sketch and the Loft step names them in order."""

    def __init__(self, Caption, Material, Frame_, Sections, ArcSegments=10):
        Solid.__init__(self, Caption, Material)
        self.Frame = Frame_
        self.Sections = list(Sections)
        self.ArcSegments = ArcSegments

    def Tessellate(self, Target):
        MeshKit.BuildLoft(Target, self.Frame, self.Sections, self.Material, self.ArcSegments)

    def Author(self, Document):
        Labels = []
        for Index, (Loop, Height) in enumerate(self.Sections):
            Step = Document.AddSketch(self.Frame, '%s.Section%d' % (self.Caption, Index + 1), Height)
            AuthorLoop(Step.Sketch, Loop)
            Labels.append(Step.Label)
        return Document.AddLoft(Labels, self.Caption).Label


class RevolveSolid(Solid):
    """📝 Profile loop in (radius, height) revolved about the frame's local z. The sketch is authored on the plane
       x̂ = frame x̂ (radial), ŷ = frame ẑ (axis), with a construction axis line as curve 1 — the SolidArc convention
       for every solid of revolution."""

    def __init__(self, Caption, Material, Frame_, Profile, Segments=32, ArcSegments=10):
        Solid.__init__(self, Caption, Material)
        self.Frame = Frame_
        self.Profile = Profile
        self.Segments = Segments
        self.ArcSegments = ArcSegments

    def SketchPlane(self):
        return Frame(self.Frame.Origin, self.Frame.XAxis, self.Frame.ZAxis,
                     Geometry.Cross(self.Frame.XAxis, self.Frame.ZAxis))

    def Tessellate(self, Target):
        MeshKit.BuildRevolution(Target, self.Frame, self.Profile, self.Material, self.Segments, self.ArcSegments)

    def Author(self, Document):
        Step = Document.AddSketch(self.SketchPlane(), self.Caption)
        Sketch = Step.Sketch
        AxisStart = Sketch.PinPoint((0.0, 0.0))
        AxisEnd = Sketch.PinPoint((0.0, 1.0))
        Axis = Sketch.AddLine(AxisStart, AxisEnd, Construction=True)
        AuthorLoop(Sketch, self.Profile)
        Sweep = Document.AddRevolve(Step.Label, Sketch.IdentifierOf(Axis), self.Caption)
        return Sweep.Label


class PipeSolid(Solid):
    """Circular section swept along a 3D polyline (SolidArc: SpaceCurve → Pipe)."""

    def __init__(self, Caption, Material, Points, Radius, Segments=14, Closed=False):
        Solid.__init__(self, Caption, Material)
        self.Points = Points
        self.Radius = Radius
        self.Segments = Segments
        self.Closed = Closed

    def Hoist(self, Height):
        self.Points = [(Point[0], Point[1], Point[2] + Height) for Point in self.Points]

    def Tessellate(self, Target):
        MeshKit.BuildPipe(Target, self.Points, Arc.Resolve(self.Radius).Value, self.Material,
                          self.Segments, self.Closed)

    def Author(self, Document):
        Curve = Document.AddSpaceCurve(self.Points, self.Caption + '.Path', self.Closed)
        Sweep = Document.AddPipe(Curve.Label, self.Radius, self.Caption)
        return Sweep.Label


class RadialPattern(Solid):
    """📝 One authored body repeated around an axis. SolidArc carries it as a live CircularArray modifier, so the
       instance count stays editable; the tessellator writes the same copies out as triangles."""

    def __init__(self, Record, Count, AxisOrigin, AxisDirection, Angle=2.0 * math.pi):
        Solid.__init__(self, Record.Caption, Record.Material)
        self.Record = Record
        self.Count = Count
        self.AxisOrigin = AxisOrigin
        self.AxisDirection = Geometry.Normalize(AxisDirection)
        self.Angle = Angle

    def Hoist(self, Height):
        self.Record.Hoist(Height)
        self.AxisOrigin = (self.AxisOrigin[0], self.AxisOrigin[1], self.AxisOrigin[2] + Height)

    def Tessellate(self, Target):
        Count = int(Arc.Resolve(self.Count).Value)
        Full = abs(self.Angle - 2.0 * math.pi) < 1.0e-9
        for Step in range(Count):
            Turn = self.Angle * (Step / Count if Full else Step / max(1, Count - 1))
            Scratch = MeshKit.Mesh()
            self.Record.Tessellate(Scratch)
            Offset = len(Target.Positions)
            for Position in Scratch.Positions:
                Target.Positions.append(SpinAbout(Position, self.AxisOrigin, self.AxisDirection, Turn))
            for (A, B, C), Material in zip(Scratch.Triangles, Scratch.TriangleMaterials):
                Target.AddTriangle(A + Offset, B + Offset, C + Offset, Material)

    def Author(self, Document):
        BodyKey = self.Record.Author(Document)
        Document.AddCircularArray(BodyKey, self.Count, self.AxisOrigin, self.AxisDirection,
                                  self.Caption + '.Pattern', self.Angle)
        return BodyKey


class LinearPattern(Solid):
    """One authored body stepped along a direction — a live LinearArray modifier in SolidArc."""

    def __init__(self, Record, Count, Direction, Distance):
        Solid.__init__(self, Record.Caption, Record.Material)
        self.Record = Record
        self.Count = Count
        self.Direction = Geometry.Normalize(Direction)
        self.Distance = Distance

    def Hoist(self, Height):
        self.Record.Hoist(Height)

    def Tessellate(self, Target):
        Count = int(Arc.Resolve(self.Count).Value)
        Step = Arc.Resolve(self.Distance).Value
        for Index in range(Count):
            Shift = Geometry.Scale(self.Direction, Step * Index)
            Scratch = MeshKit.Mesh()
            self.Record.Tessellate(Scratch)
            Offset = len(Target.Positions)
            for Position in Scratch.Positions:
                Target.Positions.append(Geometry.Add(Position, Shift))
            for (A, B, C), Material in zip(Scratch.Triangles, Scratch.TriangleMaterials):
                Target.AddTriangle(A + Offset, B + Offset, C + Offset, Material)

    def Author(self, Document):
        BodyKey = self.Record.Author(Document)
        Document.AddLinearArray(BodyKey, self.Count, self.Direction, self.Distance, self.Caption + '.Pattern')
        return BodyKey


def SpinAbout(Point, Origin, Axis, Angle):
    """Rodrigues rotation of a point about an arbitrary axis."""
    Local = Geometry.Subtract(Point, Origin)
    Cosine, Sine = math.cos(Angle), math.sin(Angle)
    Parallel = Geometry.Scale(Axis, Geometry.Dot(Local, Axis))
    Perpendicular = Geometry.Subtract(Local, Parallel)
    Turned = Geometry.Add(Geometry.Scale(Perpendicular, Cosine), Geometry.Scale(Geometry.Cross(Axis, Perpendicular), Sine))
    return Geometry.Add(Origin, Geometry.Add(Parallel, Turned))


#------------------------------------------------------------------------------------------------------------------------
#                                                    SKETCH AUTHORING
#------------------------------------------------------------------------------------------------------------------------

def AuthorLoop(Sketch, Loop):
    """📝 Write a closed profile loop as pinned points plus line and arc curves. Pinning every point gives the solver
       a fully determined system, so a traced outline always regenerates exactly as drawn."""
    Points = Geometry.LoopPoints(Loop)
    Indices = [Sketch.PinPoint(Point) for Point in Points]
    Count = len(Loop)
    for Index in range(Count):
        Kind, Centre, _Landing, Clockwise = Loop[Index]
        Start = Indices[Index - 1]
        End = Indices[Index]
        if Kind == 'Arc':
            CentreIndex = Sketch.PinPoint(Centre)
            if Clockwise:
                Sketch.AddArc(CentreIndex, End, Start)
            else:
                Sketch.AddArc(CentreIndex, Start, End)
        else:
            Sketch.AddLine(Start, End)


def CircleLoop(Radius, Segments=32):
    return PolygonLoop([(Radius * math.cos(2.0 * math.pi * Step / Segments),
                         Radius * math.sin(2.0 * math.pi * Step / Segments)) for Step in range(Segments)])


def RoundedRectangle(Width, Depth, Round):
    HalfWidth, HalfDepth = 0.5 * Width, 0.5 * Depth
    Corners = [(-HalfWidth, -HalfDepth), (HalfWidth, -HalfDepth), (HalfWidth, HalfDepth), (-HalfWidth, HalfDepth)]
    if Round <= 0.0:
        return PolygonLoop(Corners)
    return RoundCorners(Corners, min(Round, 0.49 * min(Width, Depth)))


def TaperProfile(LowRadius, HighRadius, Height, Base=0.0):
    """A cone / frustum section closed across the axis — revolve-ready."""
    return [LineTo((0.0, Base)), LineTo((LowRadius, Base)), LineTo((HighRadius, Base + Height)), LineTo((0.0, Base + Height))]


def DomeProfile(Radius, Base=0.0):
    """Half disc closed on the axis; revolving it gives a sphere."""
    return [LineTo((0.0, Base - Radius)), ArcTo((0.0, Base), (0.0, Base + Radius), False)]


def TorusProfile(Major, Minor, Height=0.0, Segments=16):
    return PolygonLoop([(Major + Minor * math.cos(2.0 * math.pi * Step / Segments),
                         Height + Minor * math.sin(2.0 * math.pi * Step / Segments)) for Step in range(Segments)])


#------------------------------------------------------------------------------------------------------------------------
#                                                          PART
#------------------------------------------------------------------------------------------------------------------------

class Part:
    """A single prop: a list of solids, a parameter set and the metadata both writers share."""

    def __init__(self, Name, Title, Description, Summary=''):
        self.Name = Name
        self.Title = Title
        self.Description = Description
        self.Summary = Summary
        self.Solids = []
        self.PendingParameters = []
        self.Notes = []
        self.WeldGroups = []
        self.Hover = 0.0

    #--------------------------------------------------------------------------------------------------------------------

    def Parameter(self, Name, Value, Low, High, Description):
        Entry = Arc.Parameter(Name, Value, Low, High, Description)
        self.PendingParameters.append(Entry)
        return Entry

    def Add(self, Record):
        self.Solids.append(Record)
        return Record

    def Block(self, Caption, Material, Frame_, Width, Depth, Height, Round=0.0, Start=0.0):
        return self.Add(BlockSolid(Caption, Material, Frame_, Width, Depth, Height, Round, Start))

    def Cylinder(self, Caption, Material, Frame_, Radius, Height, Inner=None, Start=0.0, Segments=32):
        return self.Add(CylinderSolid(Caption, Material, Frame_, Radius, Height, Inner, Start, Segments))

    def Prism(self, Caption, Material, Frame_, Radius, Sides, Height, Phase=0.0, Start=0.0):
        return self.Add(PrismSolid(Caption, Material, Frame_, Radius, Sides, Height, Phase, Start))

    def Profile(self, Caption, Material, Frame_, Loop, Height, Start=0.0, Inner=None, ArcSegments=10):
        return self.Add(ProfileSolid(Caption, Material, Frame_, Loop, Height, Start, Inner, ArcSegments))

    def Loft(self, Caption, Material, Frame_, Sections, ArcSegments=10):
        return self.Add(LoftSolid(Caption, Material, Frame_, Sections, ArcSegments))

    def Revolve(self, Caption, Material, Frame_, Profile, Segments=32, ArcSegments=10):
        return self.Add(RevolveSolid(Caption, Material, Frame_, Profile, Segments, ArcSegments))

    def Pipe(self, Caption, Material, Points, Radius, Segments=14, Closed=False):
        return self.Add(PipeSolid(Caption, Material, Points, Radius, Segments, Closed))

    def Radial(self, Record, Count, AxisOrigin, AxisDirection, Angle=2.0 * math.pi):
        """Wrap the most recently added solid in a circular pattern."""
        self.Solids.remove(Record)
        return self.Add(RadialPattern(Record, Count, AxisOrigin, AxisDirection, Angle))

    def Linear(self, Record, Count, Direction, Distance):
        self.Solids.remove(Record)
        return self.Add(LinearPattern(Record, Count, Direction, Distance))

    def Weld(self, *Captions):
        """📝 Declare that these solids are one piece — a casting, a weldment, a moulding. They are authored as a
           single body (the first is the base, the rest union into it) and the assembly auditor stops treating
           their shared volume as a fault, because fusing them is the whole point.

           Everything NOT welded is expected not to share space with its neighbours. That is the line between a
           joint and a mistake, and it has to be declared rather than guessed: two black panels slicing through
           each other look exactly like a yoke arm meeting its saddle until someone says which is intended."""
        Group = tuple(Captions)
        self.WeldGroups.append(Group)
        return Group

    def WeldOf(self, Caption):
        """Patterns may use `*`, so a whole sub-assembly welds in one line: Weld('Base.*')."""
        for Group in self.WeldGroups:
            for Pattern in Group:
                if Pattern == Caption or ('*' in Pattern and fnmatch.fnmatchcase(Caption, Pattern)):
                    return Group
        return None

    def Note(self, Text):
        self.Notes.append(Text)

    def Hoist(self, Height):
        """📝 Lift the finished part off the floor and declare the clearance left under it.

           Most props stand on something, so the kit's contract is min z = 0 and nothing needs this. A
           pendant does not: it hangs from a ceiling, and a luminaire authored with its lens on the floor
           is a luminaire you can never look up into — which is exactly how you look at one. So a hanging
           part is drawn from its own ceiling plate down, hoisted to the storey height at the end, and
           `Hover` carries the clearance so the floor checks, the auditor and the viewer all know the
           part is meant to be up there rather than fallen short of the ground.

           Call this LAST, once every body is in: it shifts the ones already added."""
        if Height <= 0.0:
            return self.Hover
        for Record in self.Solids:
            Record.Hoist(Height)
        self.Hover += Height
        return self.Hover

    #--------------------------------------------------------------------------------------------------------------------

    def Tessellate(self):
        Target = MeshKit.Mesh()
        for Record in self.Solids:
            Record.Tessellate(Target)
        return Target

    def Author(self):
        Document = Arc.Document(self.Title, self.Description)
        Document.Parameters.extend(self.PendingParameters)
        Leaders = {}
        for Record in self.Solids:
            BodyKey = Record.Author(Document)
            Group = self.WeldOf(getattr(Record, 'Caption', ''))
            Key = id(Group) if Group is not None else None
            if Key is not None and Key in Leaders:
                #-- fuse into the body the first member of the weld opened --------------------------------------
                Entry = Document.StepByLabel(BodyKey)
                if Entry is not None:
                    Entry.Set('Combination', '%d' % Arc.CombinationUnion)
                    Entry.Set('Target', Arc.Text(Leaders[Key]))
                continue
            if Key is not None:
                Leaders[Key] = BodyKey
            Document.PaintBody(BodyKey, StudioFinishes[Record.Material]['Matcap'])
        return Document
