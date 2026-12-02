#==========================================================================================================================================
#                                                          INSPECTKIT.PY
#==========================================================================================================================================
# 🧩 Assembly audit. Tessellates each solid on its own and reports the three faults you cannot see in a
#    silhouette render:
#      · FLOATING      — a solid that touches neither the floor nor any other solid
#      · BURIED        — a solid almost entirely swallowed by another (wasted geometry, z-fighting shells)
#      · INTERPENETRATING — two solids of different materials that pass through each other's skin
#
#    python3 Automation/StudioKit/InspectKit.py [--only Name] [--contact 0.0015]

import argparse
import math
import sys
from pathlib import Path

ToolRoot = Path(__file__).resolve().parent
sys.path.insert(0, str(ToolRoot))

from MeshKit import Mesh                                                                     # noqa: E402

ContactTolerance = 0.0015                                                                    # 1.5 mm counts as touching


class SolidProbe:
    """One tessellated solid plus the accelerators the pair tests need."""

    def __init__(self, Record, Index):
        self.Index = Index
        self.Caption = getattr(Record, 'Caption', '?')
        self.Material = getattr(Record, 'Material', '?')
        self.Kind = type(Record).__name__
        Scratch = Mesh()
        Record.Tessellate(Scratch)
        self.Positions = Scratch.Positions
        self.Triangles = Scratch.Triangles
        if self.Positions:
            self.Low = tuple(min(Point[Axis] for Point in self.Positions) for Axis in range(3))
            self.High = tuple(max(Point[Axis] for Point in self.Positions) for Axis in range(3))
        else:
            self.Low = self.High = (0.0, 0.0, 0.0)
        self.Span = max(self.High[Axis] - self.Low[Axis] for Axis in range(3))

    def Volume(self):
        """Signed volume via the divergence theorem — our solids are closed, so this is exact."""
        Total = 0.0
        for (A, B, C) in self.Triangles:
            PointA, PointB, PointC = self.Positions[A], self.Positions[B], self.Positions[C]
            Total += (PointA[0] * (PointB[1] * PointC[2] - PointC[1] * PointB[2])
                      - PointA[1] * (PointB[0] * PointC[2] - PointC[0] * PointB[2])
                      + PointA[2] * (PointB[0] * PointC[1] - PointC[0] * PointB[1]))
        return abs(Total) / 6.0


def BoxesOverlap(First, Second, Margin=0.0):
    for Axis in range(3):
        if First.High[Axis] + Margin < Second.Low[Axis] or Second.High[Axis] + Margin < First.Low[Axis]:
            return False
    return True


def PointInside(Probe, Point):
    """Ray cast along +x; our solids are watertight so an odd crossing count means inside."""
    if not (Probe.Low[0] - 1e-9 <= Point[0] <= Probe.High[0] + 1e-9
            and Probe.Low[1] <= Point[1] <= Probe.High[1]
            and Probe.Low[2] <= Point[2] <= Probe.High[2]):
        return False
    Crossings = 0
    Y, Z = Point[1], Point[2]
    for (A, B, C) in Probe.Triangles:
        PointA, PointB, PointC = Probe.Positions[A], Probe.Positions[B], Probe.Positions[C]
        #-- 2D inclusion test in the (y, z) plane --------------------------------------------------------------------
        Ay, Az = PointA[1] - Y, PointA[2] - Z
        By, Bz = PointB[1] - Y, PointB[2] - Z
        Cy, Cz = PointC[1] - Y, PointC[2] - Z
        First = Ay * Bz - Az * By
        Second = By * Cz - Bz * Cy
        Third = Cy * Az - Cz * Ay
        if not ((First >= 0 and Second >= 0 and Third >= 0) or (First <= 0 and Second <= 0 and Third <= 0)):
            continue
        Area = First + Second + Third
        if abs(Area) < 1e-18:
            continue
        Hit = (Second * PointA[0] + Third * PointB[0] + First * PointC[0]) / Area
        if Hit > Point[0]:
            Crossings += 1
    return Crossings % 2 == 1


def SampleOf(Probe, Limit=80):
    """Surface points for proximity work — vertices spread evenly across the whole list."""
    Positions = Probe.Positions
    Count = len(Positions)
    if Count == 0:
        return []
    Taken = min(Limit, Count)
    if Taken == 1:
        return [Positions[0]]
    return [Positions[(Index * (Count - 1)) // (Taken - 1)] for Index in range(Taken)]


def InteriorOf(Probe, Limit=46, Depth=0.0004):
    """📝 Points that are unambiguously *in* the solid: each triangle's centroid, stepped `Depth` along its inward
       normal. Two reasons it is not just a vertex list. A part mounted flush has its whole mating face exactly on
       the neighbour's surface, where a ray cast is a coin toss — stepping inward settles it. And a fixed stride
       over vertices aliases badly: a lathed ring emits four vertices per segment, so a stride that is a multiple
       of four lands every single sample on the same face of the ring and reports it 100% buried."""
    Triangles = Probe.Triangles
    Count = len(Triangles)
    if Count == 0:
        return []
    Taken = min(Limit, Count)
    Points = []
    for Index in range(Taken):
        Slot = (Index * (Count - 1)) // (Taken - 1) if Taken > 1 else 0
        A, B, C = Triangles[Slot]
        PointA, PointB, PointC = Probe.Positions[A], Probe.Positions[B], Probe.Positions[C]
        Centre = [(PointA[Axis] + PointB[Axis] + PointC[Axis]) / 3.0 for Axis in range(3)]
        Edge1 = [PointB[Axis] - PointA[Axis] for Axis in range(3)]
        Edge2 = [PointC[Axis] - PointA[Axis] for Axis in range(3)]
        Normal = (Edge1[1] * Edge2[2] - Edge1[2] * Edge2[1],
                  Edge1[2] * Edge2[0] - Edge1[0] * Edge2[2],
                  Edge1[0] * Edge2[1] - Edge1[1] * Edge2[0])
        Span = math.sqrt(Normal[0] ** 2 + Normal[1] ** 2 + Normal[2] ** 2)
        if Span < 1e-15:
            continue
        Points.append(tuple(Centre[Axis] - Normal[Axis] / Span * Depth for Axis in range(3)))
    return Points


def NearContact(First, Second, Tolerance):
    """True when any sampled point of one solid lies within Tolerance of the other's sampled surface."""
    Cell = max(Tolerance * 2.0, 1e-4)
    Grid = {}
    for Point in SampleOf(Second, 400):
        Key = (int(Point[0] / Cell), int(Point[1] / Cell), int(Point[2] / Cell))
        Grid.setdefault(Key, []).append(Point)
    Square = Tolerance * Tolerance
    for Point in SampleOf(First, 400):
        Base = (int(Point[0] / Cell), int(Point[1] / Cell), int(Point[2] / Cell))
        for Du in (-1, 0, 1):
            for Dv in (-1, 0, 1):
                for Dw in (-1, 0, 1):
                    for Other in Grid.get((Base[0] + Du, Base[1] + Dv, Base[2] + Dw), ()):
                        if ((Point[0] - Other[0]) ** 2 + (Point[1] - Other[1]) ** 2
                                + (Point[2] - Other[2]) ** 2) <= Square:
                            return True
    return False


def InspectPart(Kit, Tolerance=ContactTolerance):
    Probes = [SolidProbe(Record, Index) for Index, Record in enumerate(Kit.Solids)]
    Probes = [Probe for Probe in Probes if Probe.Triangles]
    Count = len(Probes)

    Touching = [[] for _ in range(Count)]
    Buried = []
    Interpenetrating = []

    for First in range(Count):
        for Second in range(First + 1, Count):
            A, B = Probes[First], Probes[Second]
            if not BoxesOverlap(A, B, Tolerance):
                continue
            if not (BoxesOverlap(A, B, 0.0) or NearContact(A, B, Tolerance)):
                continue
            Touching[First].append(Second)
            Touching[Second].append(First)

            #-- How deeply do they share space? --------------------------------------------------------------------
            SampleA, SampleB = InteriorOf(A), InteriorOf(B)
            InsideA = sum(1 for Point in SampleB if PointInside(A, Point)) / max(1, len(SampleB))
            InsideB = sum(1 for Point in SampleA if PointInside(B, Point)) / max(1, len(SampleA))

            if InsideA > 0.93 and B.Volume() < A.Volume():
                Buried.append((B, A, InsideA))
            elif InsideB > 0.93 and A.Volume() < B.Volume():
                Buried.append((A, B, InsideB))
            elif (0.18 < InsideA < 0.93 and 0.18 < InsideB < 0.93
                  and A.Material != B.Material):
                Interpenetrating.append((A, B, max(InsideA, InsideB)))

    #-- Floating: no neighbour and not standing on the floor --------------------------------------------------------
    Floating = []
    for Index, Probe in enumerate(Probes):
        if Touching[Index]:
            continue
        if Probe.Low[2] <= Tolerance:
            continue
        Floating.append(Probe)

    #-- Islands: connected components, so a detached cluster shows up too -------------------------------------------
    Seen = set()
    Islands = []
    for Start in range(Count):
        if Start in Seen:
            continue
        Stack, Group = [Start], []
        Seen.add(Start)
        while Stack:
            Node = Stack.pop()
            Group.append(Node)
            for Next in Touching[Node]:
                if Next not in Seen:
                    Seen.add(Next)
                    Stack.append(Next)
        Islands.append(Group)
    Islands.sort(key=len, reverse=True)

    return {'Probes': Probes, 'Floating': Floating, 'Buried': Buried,
            'Interpenetrating': Interpenetrating, 'Islands': Islands}


def Main():
    from Parts.Camera import BuildCameraSliderTrack, BuildCameraTripod, BuildCinemaCamera
    from Parts.Grip import (BuildAppleBox, BuildCableCoil, BuildCenturyStand, BuildLightingTruss,
                            BuildRoundReflector, BuildSandBag, BuildSolidFlag, BuildVideoVillageCart)
    from Parts.Lighting import BuildFresnelSpotLight, BuildLedPanelLight, BuildParabolicSoftbox

    Catalogue = [BuildCinemaCamera, BuildCameraTripod, BuildCameraSliderTrack, BuildFresnelSpotLight,
                 BuildParabolicSoftbox, BuildLedPanelLight, BuildCenturyStand, BuildRoundReflector,
                 BuildSolidFlag, BuildLightingTruss, BuildAppleBox, BuildSandBag, BuildCableCoil,
                 BuildVideoVillageCart]

    Parser = argparse.ArgumentParser(description='Audit the studio kit assemblies.')
    Parser.add_argument('--only', default='')
    Parser.add_argument('--contact', type=float, default=ContactTolerance)
    Options = Parser.parse_args()

    Total = 0
    for Builder in Catalogue:
        Kit = Builder()
        if Options.only and Options.only.lower() not in Kit.Name.lower():
            continue
        Report = InspectPart(Kit, Options.contact)
        Faults = len(Report['Floating']) + len(Report['Buried']) + len(Report['Interpenetrating'])
        Islands = [Group for Group in Report['Islands'] if len(Group) > 0]
        Total += Faults
        print('%-20s %3d solids · %d island(s)%s'
              % (Kit.Name, len(Report['Probes']), len(Islands), '' if not Faults else '  ← %d fault(s)' % Faults))
        for Probe in Report['Floating']:
            print('    FLOATING        %-26s %-14s  base z = %+.1f mm'
                  % (Probe.Caption, Probe.Kind, Probe.Low[2] * 1000))
        for Small, Large, Fraction in Report['Buried']:
            print('    BURIED          %-26s is %.0f%% inside %s'
                  % (Small.Caption, Fraction * 100, Large.Caption))
        for A, B, Fraction in Report['Interpenetrating']:
            print('    INTERPENETRATES %-26s ↔ %-24s %.0f%%  (%s / %s)'
                  % (A.Caption, B.Caption, Fraction * 100, A.Material, B.Material))
        if len(Islands) > 1:
            for Group in Islands[1:]:
                Names = ', '.join(Report['Probes'][Index].Caption for Index in Group[:4])
                print('    DETACHED GROUP  %d solid(s): %s' % (len(Group), Names))
    print('\n%d assembly fault(s)' % Total)
    return 1 if Total else 0


if __name__ == '__main__':
    raise SystemExit(Main())
