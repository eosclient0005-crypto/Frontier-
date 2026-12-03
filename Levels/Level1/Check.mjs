//==========================================================================================================================================
//                                                           CHECK.MJS
//==========================================================================================================================================
// 🧩 Headless audit of the bridge generator. Run it before believing anything the page shows you:
//
//      node --import ../Shared/RegisterResolver.mjs Check.mjs
//
//    A procedural model fails quietly. A tower leg can lean through the roadway, a hanger can be computed
//    with a negative length and come out inside-out, a hull can be handed two coincident rectangles and
//    collapse into a sheet of zero-area triangles — and every one of those still renders something. So this
//    checks the arithmetic that the geometry is built from, then checks the geometry that came out, then
//    does both again across a sweep of extreme parameter sets, because the sliders let a user reach them.

import * as THREE from 'three';
import { Layout, BuildBridge, Defaults } from './Bridge.js';
import { MakeGround, BuildTerrain } from './Terrain.js';

let Faults = 0;
let Checks = 0;

function Expect(Condition, Message, Detail = '') {
  Checks += 1;
  if (!Condition) {
    Faults += 1;
    console.log(`  FAULT  ${Message}${Detail ? `  ${Detail}` : ''}`);
  }
}

function Near(Value, Target, Tolerance, Message) {
  Expect(Math.abs(Value - Target) <= Tolerance, Message,
    `got ${Value.toFixed(5)}, want ${Target.toFixed(5)} ±${Tolerance}`);
}

function Finite(Value, Message) {
  Expect(Number.isFinite(Value), Message, `got ${Value}`);
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Stub materials that record which pile keys the generator actually asked for
//------------------------------------------------------------------------------------------------------------------------------------------
const Expected = new Set([
  'Steel', 'SteelDark', 'Cable', 'Hanger', 'Concrete', 'Asphalt',
  'Kerb', 'Rail', 'Line', 'LineWarm', 'Lamp', 'Glass', 'Beacon', 'Land', 'Water',
]);

function StubMaterials() {
  const Asked = new Set();
  const Store = new Map();
  const Proxy_ = new Proxy({}, {
    get(_, Key) {
      if (typeof Key !== 'string') return undefined;
      Asked.add(Key);
      if (!Store.has(Key)) {
        const Material = new THREE.MeshBasicMaterial();
        Material.name = Key;
        Store.set(Key, Material);
      }
      return Store.get(Key);
    },
    has: () => true,
  });
  return { Materials: Proxy_, Asked };
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  1. The arithmetic
//------------------------------------------------------------------------------------------------------------------------------------------
function CheckLayout(Options, Tag) {
  const L = Layout(Options);
  const O = L.O;

  for (const [Key, Value] of Object.entries(L.Facts)) {
    if (typeof Value === 'number') Finite(Value, `${Tag}: fact ${Key} is not finite`);
  }

  //  ---- Alignment ----------------------------------------------------------------------------------
  Near(L.RoadY(0), O.DeckHeight, 1e-9, `${Tag}: midspan road height`);
  Near(L.RoadY(L.SuspendedHalf), O.DeckHeight - O.Camber, 1e-9, `${Tag}: road height at the anchorage`);
  if (L.HasApproach) {
    Expect(L.RoadY(L.EndX) < L.RoadY(L.SuspendedHalf) - 1,
      `${Tag}: the approach should fall away from the anchorage`);
    Expect(L.RoadY(L.EndX) > L.O.WaterLevel,
      `${Tag}: the approach has dived below the water`);

    //  No kink where the suspended alignment hands over to the approach.
    const Step = 0.05;
    const Inside = (L.RoadY(L.SuspendedHalf - Step) - L.RoadY(L.SuspendedHalf - 2 * Step)) / Step;
    const Outside = (L.RoadY(L.SuspendedHalf + 2 * Step) - L.RoadY(L.SuspendedHalf + Step)) / Step;
    Near(Inside, Outside, 2e-3, `${Tag}: grade is discontinuous at the anchorage`);
  } else {
    Near(L.EndX, L.SuspendedHalf, 1e-9, `${Tag}: no approach, so the deck must end at the anchorage`);
  }

  //  ---- Cable --------------------------------------------------------------------------------------
  Near(L.CableY(0), L.SaddleY - L.Sag, 0.35, `${Tag}: midspan cable height`);
  Near(L.CableY(L.SuspendedHalf), L.AnchorTopY, 1e-6, `${Tag}: cable must land on the anchorage`);
  Expect(L.CableY(L.HalfMain) <= L.SaddleY + 1e-9,
    `${Tag}: the filleted crest must sit at or below the theoretical saddle point`);
  Expect(L.SaddleY - L.CableY(L.HalfMain) < L.SaddleRadius,
    `${Tag}: the crest has dropped further than one saddle radius`);

  //  The cable must clear the deck everywhere it is supposed to carry it.
  let LowestClearance = Infinity;
  for (let X = -L.SuspendedHalf; X <= L.SuspendedHalf; X += 2) {
    const Gap = L.CableY(X) - L.RoadY(X);
    if (Gap < LowestClearance) LowestClearance = Gap;
    Finite(L.CableY(X), `${Tag}: cable height at x=${X.toFixed(0)}`);
  }
  Expect(LowestClearance > 0, `${Tag}: the cable dips through the deck`, `min gap ${LowestClearance.toFixed(2)} m`);

  //  ---- Saddle fillet ------------------------------------------------------------------------------
  //  The whole point of the fillet is that the cable is C1 across it. Both joins are checked for a step
  //  in VALUE first — that is what a fillet fitted to the tangent lines instead of the curves gets wrong,
  //  and it is only millimetres, so nothing but a test will ever catch it — and then for a step in SLOPE.
  if (L.Rounded) {
    const Tiny = 1e-6;
    for (const Touch of L.SaddleTouch) {
      const Below = L.CableY(Touch - Tiny);
      const Above = L.CableY(Touch + Tiny);
      Expect(Math.abs(Above - Below) < 5e-6,
        `${Tag}: the cable has a step at the saddle tangent point x=${Touch.toFixed(3)}`,
        `${((Above - Below) * 1000).toFixed(4)} mm`);
    }

    //  Slope probes have to stay inside the arc, which is only a few metres long.
    const Arm = Math.min(0.4, (L.SaddleTouch[1] - L.SaddleTouch[0]) * 0.25);
    const Slope = (At, Step) => (L.CableY(At + Step) - L.CableY(At)) / Step;
    for (const Touch of L.SaddleTouch) {
      const Outward = Slope(Touch, Arm);
      const Inward = Slope(Touch, -Arm);
      Expect(Math.abs(Outward - Inward) < 0.12,
        `${Tag}: cable slope jumps at the saddle tangent point x=${Touch.toFixed(2)}`,
        `${Inward.toFixed(4)} vs ${Outward.toFixed(4)} over ${Arm.toFixed(2)} m`);
    }

    //  And the arc really is an arc of the stated radius about the stated hub — at both ends, not just in
    //  the middle, because the middle is the one place a badly placed circle still looks right.
    const Mid = (L.SaddleTouch[0] + L.SaddleTouch[1]) / 2;
    for (const At of [L.SaddleTouch[0] + 1e-7, Mid, L.SaddleTouch[1] - 1e-7]) {
      const Radius = Math.hypot(At - L.SaddleHub[0], L.CableY(At) - L.SaddleHub[1]);
      Near(Radius, L.SaddleRadius, 1e-5, `${Tag}: saddle arc radius at x=${At.toFixed(2)}`);
    }
    Expect(L.Facts.SaddleArc > 0.5 && L.Facts.SaddleArc < L.O.MainSpan * 0.02,
      `${Tag}: implausible saddle arc length`, `${L.Facts.SaddleArc.toFixed(2)} m`);
  }

  //  ---- Sag against the tower that has to carry it -------------------------------------------------
  Expect(L.CableY(0) >= O.DeckHeight + 4,
    `${Tag}: the cable crown is too low for a hanger to exist at midspan`,
    `crown ${(L.CableY(0) - O.DeckHeight).toFixed(2)} m above the road`);
  Expect(L.Sag <= O.SagRatio * O.MainSpan + 1e-9,
    `${Tag}: the built sag exceeds the requested sag`);
  Expect(L.Sag > 0, `${Tag}: non-positive sag`);

  //  ---- Hangers ------------------------------------------------------------------------------------
  let Longest = 0;
  for (const X of L.Stations) {
    const Length = L.HangerAt(X);
    Finite(Length, `${Tag}: hanger length at x=${X.toFixed(0)}`);
    Expect(Length === 0 || Length > 0, `${Tag}: negative hanger at x=${X.toFixed(0)}`);
    if (Length > 0) {
      Longest = Math.max(Longest, Length);
      Expect(Math.abs(Math.abs(X) - L.HalfMain) > 4,
        `${Tag}: a hanger has been placed inside the tower at x=${X.toFixed(1)}`);
      Near(L.CableY(X) - L.O.CableRadius - L.HangerSeat(X), Length, 1e-9,
        `${Tag}: hanger length disagrees with the cable it hangs from`);
    }
  }
  Expect(L.Facts.Hangers > 0, `${Tag}: the bridge has no hangers at all`);
  Expect(Longest < L.O.TowerRise + 5, `${Tag}: a hanger is longer than the tower is tall`);

  //  ---- Tower clearances ---------------------------------------------------------------------------
  const T = L.Tower;
  //  Sampled over the whole height the deck occupies, not just at the road surface, because the legs
  //  lean: the tightest point is the bottom chord, which is a truss depth lower down.
  for (const Level of [O.DeckHeight, O.DeckHeight - O.TrussDepth - 1.5]) {
    const AtDeck = T.Fraction(Level);
    const InnerFace = T.CentreZ(AtDeck) - T.DepthAt(AtDeck) / 2;
    Expect(InnerFace > L.DeckHalf + 0.5,
      `${Tag}: the tower legs close on the roadway at y=${Level.toFixed(0)}`,
      `inner face ${InnerFace.toFixed(2)} m vs deck half-width ${L.DeckHalf.toFixed(2)} m`);
  }
  Near(T.CentreZ(1), L.CableHalf, 1e-9, `${Tag}: the leg tops must arrive under the cable plane`);
  Expect(T.Top > O.DeckHeight + 10, `${Tag}: the tower does not clear the deck`);
  Expect(T.Top < L.SaddleY, `${Tag}: the leg tops must stop below the cable`);

  //  ---- Sections tile the bridge exactly -----------------------------------------------------------
  Expect(L.Sections.length > 0, `${Tag}: no sections`);
  Near(L.Sections[0].From, -L.EndX, 1e-6, `${Tag}: sections must start at the west abutment`);
  Near(L.Sections[L.Sections.length - 1].To, L.EndX, 1e-6, `${Tag}: sections must end at the east abutment`);
  for (let Index = 1; Index < L.Sections.length; Index++) {
    Near(L.Sections[Index].From, L.Sections[Index - 1].To, 1e-6,
      `${Tag}: gap or overlap between sections ${Index - 1} and ${Index}`);
  }
  const Counted = L.Sections.reduce((Sum, Section) => Sum + Section.Panels.length, 0);
  Expect(Counted === L.Panels.length, `${Tag}: sections hold ${Counted} panels but the bridge has ${L.Panels.length}`);

  //  Each section break lands on a panel point, never mid-panel.
  for (const Section of L.Sections) {
    Expect(L.Stations.some((X) => Math.abs(X - Section.From) < 1e-6),
      `${Tag}: section ${Section.Index} starts off a panel point`);
  }

  //  ---- Terrain ------------------------------------------------------------------------------------
  const Ground = MakeGround(L, 7);
  for (let X = -L.EndX; X <= L.EndX; X += 25) {
    const Height = Ground(X, 0);
    Finite(Height, `${Tag}: ground height at x=${X.toFixed(0)}`);
    Expect(Height < L.RoadY(X) - 2,
      `${Tag}: the ground breaks through the roadway at x=${X.toFixed(0)}`,
      `ground ${Height.toFixed(1)} m vs road ${L.RoadY(X).toFixed(1)} m`);
  }
  Expect(Ground(0, 0) < O.WaterLevel - 20, `${Tag}: the channel under the main span is not deep water`);

  return L;
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  2. The geometry that came out
//------------------------------------------------------------------------------------------------------------------------------------------
function CheckGeometry(Options, Tag) {
  const { Materials, Asked } = StubMaterials();
  const L = Layout(Options);
  const Ground = MakeGround(L, 7);
  const Built = BuildBridge(Materials, { ...Options, GroundAt: Ground });
  const World = BuildTerrain(Materials, Built.Layout, Ground);

  const Unknown = [...Asked].filter((Key) => !Expected.has(Key));
  Expect(Unknown.length === 0, `${Tag}: generator asked for unknown material keys`, Unknown.join(', '));

  let Triangles = 0;
  let Degenerate = 0;
  let Bad = 0;
  const Bounds = new THREE.Box3();
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  const First = new THREE.Vector3();
  const Second = new THREE.Vector3();
  const Cross = new THREE.Vector3();

  for (const Root of [Built.Root, World]) {
    Root.updateMatrixWorld(true);
    Root.traverse((Child) => {
      if (!Child.isMesh) return;
      const Position = Child.geometry.getAttribute('position');
      Expect(!Child.geometry.getIndex(), `${Tag}: ${Child.name} should have been flattened to non-indexed`);
      Expect(Position.count % 3 === 0, `${Tag}: ${Child.name} has a partial triangle`);

      for (let Vertex = 0; Vertex < Position.count; Vertex += 3) {
        A.fromBufferAttribute(Position, Vertex).applyMatrix4(Child.matrixWorld);
        B.fromBufferAttribute(Position, Vertex + 1).applyMatrix4(Child.matrixWorld);
        C.fromBufferAttribute(Position, Vertex + 2).applyMatrix4(Child.matrixWorld);
        if (!Number.isFinite(A.x + A.y + A.z + B.x + B.y + B.z + C.x + C.y + C.z)) {
          Bad += 1;
          continue;
        }
        First.subVectors(B, A);
        Second.subVectors(C, A);
        if (Cross.crossVectors(First, Second).lengthSq() < 1e-14) Degenerate += 1;
        Bounds.expandByPoint(A);
        Triangles += 1;
      }

      const Uv = Child.geometry.getAttribute('uv');
      Expect(!!Uv, `${Tag}: ${Child.name} has no UVs`);
      if (Uv) Expect(Uv.count === Position.count, `${Tag}: ${Child.name} UV count does not match positions`);
    });
  }

  Expect(Bad === 0, `${Tag}: ${Bad} triangles contain non-finite coordinates`);
  const Share = Degenerate / Math.max(1, Triangles);
  Expect(Share < 0.001, `${Tag}: ${Degenerate} degenerate triangles`,
    `${(Share * 100).toFixed(3)}% — usually a hull handed two identical rectangles`);

  //  The model must actually occupy the volume the layout promised.
  Expect(Bounds.min.x < -L.EndX + 60 && Bounds.max.x > L.EndX - 60,
    `${Tag}: built geometry does not reach both abutments`,
    `x ${Bounds.min.x.toFixed(0)} .. ${Bounds.max.x.toFixed(0)}`);
  Expect(Bounds.max.y > L.SaddleY - 2,
    `${Tag}: nothing reaches saddle height`, `max y ${Bounds.max.y.toFixed(1)} vs ${L.SaddleY.toFixed(1)}`);

  //  Nothing fixed may hang into the space a vehicle occupies. This is a solid-against-solid test over
  //  the whole carriageway: each triangle is clipped to the lane slab first, so a haunch that dips low
  //  out over the verge is not mistaken for one that dips low over a lane.
  const Gauge = 5.5;
  const Lane = L.CarriageHalf;

  //  Sutherland-Hodgman against one half-space of a single axis.
  const Slice = (Polygon, Axis, Limit, Keep) => {
    const Out = [];
    for (let At = 0; At < Polygon.length; At++) {
      const Here = Polygon[At];
      const Next = Polygon[(At + 1) % Polygon.length];
      const HereIn = Keep > 0 ? Here[Axis] <= Limit : Here[Axis] >= Limit;
      const NextIn = Keep > 0 ? Next[Axis] <= Limit : Next[Axis] >= Limit;
      if (HereIn) Out.push(Here);
      if (HereIn !== NextIn) {
        const Travel = Next[Axis] - Here[Axis];
        const Part = Math.abs(Travel) < 1e-12 ? 0 : (Limit - Here[Axis]) / Travel;
        Out.push([
          Here[0] + (Next[0] - Here[0]) * Part,
          Here[1] + (Next[1] - Here[1]) * Part,
          Here[2] + (Next[2] - Here[2]) * Part,
        ]);
      }
    }
    return Out;
  };

  const Intrusions = new Map();
  Built.Fixed.updateMatrixWorld(true);
  Built.Fixed.traverse((Child) => {
    if (!Child.isMesh) return;
    const Key = Child.name.split('.').pop();
    if (Key !== 'Concrete' && Key !== 'Steel' && Key !== 'SteelDark') return;
    const Position = Child.geometry.getAttribute('position');
    for (let Vertex = 0; Vertex < Position.count; Vertex += 3) {
      A.fromBufferAttribute(Position, Vertex).applyMatrix4(Child.matrixWorld);
      B.fromBufferAttribute(Position, Vertex + 1).applyMatrix4(Child.matrixWorld);
      C.fromBufferAttribute(Position, Vertex + 2).applyMatrix4(Child.matrixWorld);
      if (Math.min(A.z, B.z, C.z) >= Lane || Math.max(A.z, B.z, C.z) <= -Lane) continue;
      if (Math.min(A.x, B.x, C.x) >= L.EndX || Math.max(A.x, B.x, C.x) <= -L.EndX) continue;

      let Shape = [[A.x, A.y, A.z], [B.x, B.y, B.z], [C.x, C.y, C.z]];
      Shape = Slice(Shape, 2, Lane, 1);
      if (Shape.length) Shape = Slice(Shape, 2, -Lane, -1);
      if (Shape.length) Shape = Slice(Shape, 0, L.EndX, 1);
      if (Shape.length) Shape = Slice(Shape, 0, -L.EndX, -1);
      if (Shape.length < 3) continue;

      let LowX = Infinity; let HighX = -Infinity; let LowY = Infinity; let HighY = -Infinity;
      for (const Point of Shape) {
        LowX = Math.min(LowX, Point[0]); HighX = Math.max(HighX, Point[0]);
        LowY = Math.min(LowY, Point[1]); HighY = Math.max(HighY, Point[1]);
      }
      //  The road rises and falls, so take the lowest deck the clipped piece spans.
      let Road = Infinity;
      for (let Step = 0; Step <= 4; Step++) Road = Math.min(Road, L.RoadY(LowX + ((HighX - LowX) * Step) / 4));
      if (HighY <= Road + 0.05 || LowY >= Road + Gauge) continue;

      const Deep = Math.min(HighY, Road + Gauge) - Math.max(LowY, Road + 0.05);
      const Worst = Intrusions.get(Child.name);
      if (!Worst || Deep > Worst.Deep) {
        Intrusions.set(Child.name, { Deep, X: (LowX + HighX) / 2, Y: LowY, Z: Shape[0][2], Road });
      }
    }
  });
  for (const [Name, Hit] of Intrusions) {
    Expect(false, `${Tag}: ${Name} intrudes into the ${Gauge} m clearance over the carriageway`,
      `${Hit.Deep.toFixed(2)} m of it, at x ${Hit.X.toFixed(0)}, z ${Hit.Z.toFixed(1)}, `
      + `${(Hit.Y - Hit.Road).toFixed(2)} m above the road`);
  }
  Expect(Intrusions.size === 0, `${Tag}: carriageway clearance envelope is obstructed`,
    `${Intrusions.size} fixed part(s)`);

  //  Every section must be a non-empty group sitting at its own pivot.
  for (const Group of Built.Sections) {
    const Facts = Group.userData.Section;
    Expect(Group.children.length > 0, `${Tag}: section ${Facts.Index} built nothing`);
    Near(Group.position.x, Facts.Pivot[0], 1e-6, `${Tag}: section ${Facts.Index} pivot x`);
    Expect(Group.userData.Triangles > 0, `${Tag}: section ${Facts.Index} has no triangles`);
  }

  return { Built, Triangles, Degenerate };
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Run
//------------------------------------------------------------------------------------------------------------------------------------------
const Sweep = [
  ['defaults', {}],
  ['short + squat', { MainSpan: 420, SideSpan: 130, ApproachSpan: 0, TowerRise: 56, SagRatio: 0.05, DeckHeight: 19, TrussDepth: 2.6, DeckWidth: 12.4, Lanes: 2, PanelLength: 8 }],
  ['vast', { MainSpan: 2200, SideSpan: 850, ApproachSpan: 700, TowerRise: 340, SagRatio: 0.17, DeckHeight: 150, TrussDepth: 16, DeckWidth: 44, Lanes: 10, PanelLength: 32 }],
  ['deep sag, low tower', { SagRatio: 0.165, TowerRise: 90 }],
  ['taut cable', { SagRatio: 0.05, TowerRise: 300 }],
  ['no camber, no batter', { Camber: 0, TowerBatter: 0, DeckWidth: 20 }],
  ['no approach', { ApproachSpan: 0 }],
  ['naked frame', { Railings: false, Markings: false, Lights: false, Walkway: false, Median: false, Stringers: false, Bracing: false }],
  ['X web, fat sections', { TrussStyle: 'X', SectionLength: 600 }],
  ['Pratt web, fine sections', { TrussStyle: 'Pratt', SectionLength: 50 }],
];

console.log('\nBridge generator audit');
console.log('='.repeat(96));

for (const [Tag, Options] of Sweep) {
  const Settings = { ...Defaults, ...Options };
  const Before = Faults;
  const L = CheckLayout(Settings, Tag);
  const { Built, Triangles, Degenerate } = CheckGeometry(Settings, Tag);
  const Flag = Faults === Before ? ' ok ' : 'FAIL';
  console.log(
    `[${Flag}] ${Tag.padEnd(22)} `
    + `span ${String(Math.round(L.O.MainSpan)).padStart(4)} m · `
    + `${String(Built.Stats.Panels).padStart(4)} panels · `
    + `${String(Built.Stats.Sections).padStart(3)} sections · `
    + `${String(Built.Stats.Pieces).padStart(6)} members · `
    + `${String(Math.round(Triangles / 1000)).padStart(4)}k tris · `
    + `${String(Built.Stats.Draws).padStart(4)} draws · `
    + `${String(Math.round(Built.Stats.BuildMs)).padStart(5)} ms`
    + (Degenerate ? ` · ${Degenerate} degenerate` : ''),
  );
}

console.log('='.repeat(96));
console.log(`${Checks} checks, ${Faults} fault(s)\n`);
process.exit(Faults === 0 ? 0 : 1);
