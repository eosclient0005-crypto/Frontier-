#==========================================================================================================================================
#                                                        BUILDSTUDIOKIT.PY
#==========================================================================================================================================
# 🧩 Generate the camera, lighting, fixture, grip and traffic asset kit: parametric .solidarc documents plus tessellated .glb/.obj
#    meshes, then validate every document against the Sketcher decoder rules.
#
#    python3 Automation/StudioKit/BuildStudioKit.py [--only Name] [--skip-mesh] [--crease 42]

import argparse
import collections
import json
import sys
import time
from pathlib import Path

ToolRoot = Path(__file__).resolve().parent
RepositoryRoot = ToolRoot.parents[1]
sys.path.insert(0, str(ToolRoot))

import MeshKit                                                                               # noqa: E402
from Materials import StudioFinishes                                                         # noqa: E402
from Parts.Camera import BuildCameraSliderTrack, BuildCameraTripod                          # noqa: E402
from Parts.CineCameras import (                                                             # noqa: E402
    BuildCompactBoxCamera, BuildFlagshipCineCamera, BuildLargeFormatCineCamera,
    BuildStudioShoulderCamera,
)
from Parts.Cones import (                                                                    # noqa: E402
    BuildConstructionCone, BuildDrivingCone, BuildRacingPylon, BuildWarningCone,
)
from Parts.Containers import (                                                               # noqa: E402
    BuildHighCubeContainer40, BuildReeferContainer, BuildShippingContainer20,
    BuildSiteStoreContainer,
)
from Parts.Fixtures import (                                                                 # noqa: E402
    BuildChevronLineArray, BuildDomeShadePendant, BuildFoldedPlatePendant, BuildLinearTubePendant,
    BuildStrapSpotPendant, BuildTrackSpotRun, BuildTroughBattenPendant, BuildTwinTubeYokePendant,
)
from Parts.Grip import (                                                                     # noqa: E402
    BuildAppleBox, BuildCableCoil, BuildCenturyStand, BuildLightingTruss, BuildRoundReflector,
    BuildSandBag, BuildSolidFlag, BuildVideoVillageCart,
)
from Parts.Lighting import BuildFresnelSpotLight, BuildLedPanelLight, BuildParabolicSoftbox   # noqa: E402
from ValidateSolidArc import ValidateDocument                                                # noqa: E402

DocumentRoot = RepositoryRoot / 'Content' / 'SolidArc' / 'StudioKit'
MeshRoot = RepositoryRoot / 'Content' / 'Geometry' / 'StudioKit'

GroundTolerance = 0.0005                                                                     # half a millimetre

KitCatalogue = [
    ('Camera', BuildFlagshipCineCamera),
    ('Camera', BuildLargeFormatCineCamera),
    ('Camera', BuildCompactBoxCamera),
    ('Camera', BuildStudioShoulderCamera),
    ('Camera', BuildCameraTripod),
    ('Camera', BuildCameraSliderTrack),
    ('Lighting', BuildFresnelSpotLight),
    ('Lighting', BuildParabolicSoftbox),
    ('Lighting', BuildLedPanelLight),
    ('Fixtures', BuildLinearTubePendant),
    ('Fixtures', BuildTwinTubeYokePendant),
    ('Fixtures', BuildTroughBattenPendant),
    ('Fixtures', BuildFoldedPlatePendant),
    ('Fixtures', BuildStrapSpotPendant),
    ('Fixtures', BuildTrackSpotRun),
    ('Fixtures', BuildDomeShadePendant),
    ('Fixtures', BuildChevronLineArray),
    ('Traffic', BuildConstructionCone),
    ('Traffic', BuildWarningCone),
    ('Traffic', BuildRacingPylon),
    ('Traffic', BuildDrivingCone),
    ('Cargo', BuildShippingContainer20),
    ('Cargo', BuildHighCubeContainer40),
    ('Cargo', BuildReeferContainer),
    ('Cargo', BuildSiteStoreContainer),
    ('Grip', BuildCenturyStand),
    ('Grip', BuildRoundReflector),
    ('Grip', BuildSolidFlag),
    ('Grip', BuildLightingTruss),
    ('Grip', BuildAppleBox),
    ('Grip', BuildSandBag),
    ('Grip', BuildCableCoil),
    ('Grip', BuildVideoVillageCart),
]


def FormatBounds(Low, High):
    return '%.0f x %.0f x %.0f mm' % tuple((High[Axis] - Low[Axis]) * 1000.0 for Axis in range(3))


def OpenSolids(Kit):
    """📝 Name every solid of this part whose surface is not closed.

       `InspectKit` decides what is inside what by casting a ray and counting crossings, and `MeshKit`'s GLB
       writer solves normals across shared edges — both are only meaningful on a closed surface. So this is a
       standing contract rather than a sentence in a README, and the build enforces it.

       Coincident vertices are merged first. A revolve or a loft deliberately duplicates its seam ring so the
       two sides can carry different normals, which leaves unmatched directed edges in a surface that is
       perfectly closed geometrically; comparing raw indices would fail a quarter of the kit for shading
       bookkeeping. Merge by position, then every directed edge must have exactly one opposite."""
    Faults = []
    for Record in Kit.Solids:
        Mesh = MeshKit.Mesh()
        Record.Tessellate(Mesh)
        Merge, Lookup = {}, {}
        for Index, Point in enumerate(Mesh.Positions):
            Merge[Index] = Lookup.setdefault(tuple(round(Value, 7) for Value in Point), Index)
        Edges = collections.Counter()
        for Face in Mesh.Triangles:
            Welded = [Merge[Index] for Index in Face]
            for Step in range(3):
                Edges[(Welded[Step], Welded[(Step + 1) % 3])] += 1
        if any(Edges[(Second, First)] != Count for (First, Second), Count in Edges.items()):
            Faults.append(getattr(Record, 'Caption', '?'))
    return Faults


def Main():
    Parser = argparse.ArgumentParser(description='Build the Frontier studio asset kit.')
    Parser.add_argument('--only', default='', help='build a single part by name')
    Parser.add_argument('--skip-mesh', action='store_true', help='author the .solidarc documents only')
    Parser.add_argument('--crease', type=float, default=42.0, help='smoothing crease angle in degrees')
    Options = Parser.parse_args()

    DocumentRoot.mkdir(parents=True, exist_ok=True)
    MeshRoot.mkdir(parents=True, exist_ok=True)

    Manifest = []
    FaultCount = 0
    Started = time.time()
    Width = max(len(Builder.__name__) for _Department, Builder in KitCatalogue)

    print('Frontier Studio Kit — camera, lighting and grip assets (metres, Z up)')
    print('-' * 118)
    print('%-26s %-9s %7s %7s %9s %9s %-22s %s' %
          ('PART', 'DEPT', 'BODIES', 'PARAMS', 'TRIS', 'VERTS', 'BOUNDS', 'SOLIDARC'))
    print('-' * 118)

    for Department, Builder in KitCatalogue:
        Kit = Builder()
        if Options.only and Options.only.lower() not in Kit.Name.lower():
            continue

        Document = Kit.Author()
        DocumentPath = DocumentRoot / ('%s.solidarc' % Kit.Name)
        Document.Write(DocumentPath)

        Faults, Facts = ValidateDocument(DocumentPath)
        FaultCount += len(Faults)

        Triangles = Vertices = 0
        Low = High = (0.0, 0.0, 0.0)
        if not Options.skip_mesh:
            Mesh = Kit.Tessellate()
            Low, High = Mesh.Bounds()
            #-- Contract: a part sits exactly on the plane it declares, so it drops into a scene with no
            #   fix-up transform. Standing props declare nothing and land on z = 0; a pendant declares the
            #   clearance it hangs at, because a luminaire resting its lens on the floor is the wrong
            #   model of a luminaire and nothing downstream can tell that from a part that fell short.
            if abs(Low[2] - Kit.Hover) > GroundTolerance:
                Faults.append('sits %+.1f mm off its %s — declared hover is %.0f mm'
                              % ((Low[2] - Kit.Hover) * 1000.0,
                                 'hanging plane' if Kit.Hover else 'floor', Kit.Hover * 1000.0))
                FaultCount += 1
            #-- Contract: every solid is closed, or the auditor's ray casts and the normal solver are guesses -
            Leaks = OpenSolids(Kit)
            if Leaks:
                Faults.append('%d solid(s) are not closed: %s' % (len(Leaks), ', '.join(Leaks[:4])))
                FaultCount += 1
            MeshKit.WriteBinaryGltf(Mesh, StudioFinishes, MeshRoot / ('%s.glb' % Kit.Name), Kit.Name, Options.crease)
            Vertices, Triangles = MeshKit.WriteWavefront(
                Mesh, StudioFinishes, MeshRoot / ('%s.obj' % Kit.Name), MeshRoot / ('%s.mtl' % Kit.Name),
                Kit.Name, Options.crease)

        Verdict = 'ok' if not Faults else '%d FAULT(S)' % len(Faults)
        print('%-26s %-9s %7d %7d %9d %9d %-22s %s' %
              (Kit.Name, Department, Facts.get('Bodies', 0), Facts.get('Parameters', 0),
               Triangles, Vertices, FormatBounds(Low, High), Verdict))
        for Fault in Faults:
            print('    ✗ %s' % Fault)

        Manifest.append({
            'Name': Kit.Name,
            'Title': Kit.Title,
            'Department': Department,
            'Description': Kit.Description,
            'Summary': Kit.Summary,
            'Notes': Kit.Notes,
            'Document': str(DocumentPath.relative_to(RepositoryRoot)).replace('\\', '/'),
            'Mesh': 'Content/Geometry/StudioKit/%s.glb' % Kit.Name,
            'Wavefront': 'Content/Geometry/StudioKit/%s.obj' % Kit.Name,
            'Bodies': Facts.get('Bodies', 0),
            'Steps': Facts.get('Steps', 0),
            'Modifiers': Facts.get('Modifiers', 0),
            'Parameters': [
                {'Name': Entry.Name, 'Value': Entry.Value, 'Low': Entry.Low, 'High': Entry.High,
                 'Description': Entry.Description}
                for Entry in Document.Parameters],
            'Triangles': Triangles,
            'Vertices': Vertices,
            'Hover': round(Kit.Hover, 4),
            'Extent': [round((High[Axis] - Low[Axis]) * 1000.0, 1) for Axis in range(3)],
            'Minimum': [round(Low[Axis], 4) for Axis in range(3)],
            'Maximum': [round(High[Axis], 4) for Axis in range(3)],
        })

    print('-' * 118)
    Totals = (sum(Entry['Triangles'] for Entry in Manifest), sum(Entry['Bodies'] for Entry in Manifest),
              sum(Entry['Modifiers'] for Entry in Manifest))
    print('%d parts · %d bodies · %d live modifiers · %d triangles · %.1f s'
          % (len(Manifest), Totals[1], Totals[2], Totals[0], time.time() - Started))

    ManifestPath = MeshRoot / 'StudioKitManifest.json'
    ManifestPath.write_text(json.dumps({
        'Kit': 'Frontier Studio Kit',
        'Units': 'metres',
        'UpAxis': 'Z',
        'Generator': 'Automation/StudioKit/BuildStudioKit.py',
        'Finishes': StudioFinishes,
        'Parts': Manifest,
    }, indent=2), encoding='utf-8')
    print('Manifest → %s' % ManifestPath.relative_to(RepositoryRoot))

    if FaultCount:
        print('\n%d fault(s) — fix these before the kit ships.' % FaultCount)
        return 1
    print('Every document passes the Sketcher decoder rules; every solid is closed; '
          'every part sits on the plane it declares.')
    return 0


if __name__ == '__main__':
    raise SystemExit(Main())
