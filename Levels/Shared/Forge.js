//==========================================================================================================================================
//                                                           FORGE.JS
//==========================================================================================================================================
// 🧩 The thing the level generators actually draw with. A `Forge` collects geometry under material names and,
//    at the end, merges each pile into ONE mesh.
//
//    That merge is the whole point. A suspension bridge is tens of thousands of little steel members: truss
//    diagonals, hangers, railing posts, stringers. As separate meshes that is tens of thousands of draw calls
//    and a slideshow; merged by material it is a handful and the GPU never notices. The cost is that a merged
//    member cannot be moved on its own — so the level builds one forge per movable SECTION, and anything that
//    must break off later simply gets its own forge.
//
//    Everything takes world coordinates in metres, Y up. Every primitive writes UVs measured in metres over a
//    tile size, not the 0..1 three.js hands out, because a 60 m chord with a 0..1 UV wears its texture smeared
//    sixty metres long and that is the first thing that gives a generated model away.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const Up = new THREE.Vector3(0, 1, 0);
const Forward = new THREE.Vector3(0, 0, 1);
const Tile = 4.0;                                                      // metres covered by one texture tile

/** Rescale a 0..1 UV set so it measures metres. */
function TileUv(Geometry, ScaleU, ScaleV, OffsetU = 0, OffsetV = 0) {
  const Uv = Geometry.getAttribute('uv');
  if (!Uv) return Geometry;
  for (let Index = 0; Index < Uv.count; Index++) {
    Uv.setXY(Index, Uv.getX(Index) * ScaleU + OffsetU, Uv.getY(Index) * ScaleV + OffsetV);
  }
  Uv.needsUpdate = true;
  return Geometry;
}

export class Forge {
  constructor(Name = 'Forged') {
    this.Name = Name;
    this.Piles = new Map();
    this.Pieces = 0;
  }

  Pile(Key) {
    let List = this.Piles.get(Key);
    if (!List) {
      List = [];
      this.Piles.set(Key, List);
    }
    return List;
  }

  /** Raw geometry, already positioned in world space. */
  Add(Key, Geometry) {
    this.Pile(Key).push(Geometry.index ? Geometry.toNonIndexed() : Geometry);
    this.Pieces += 1;
    return this;
  }

  /** A box centred on `Centre`, optionally turned by Euler angles. */
  Box(Key, Width, Height, Depth, Centre, Turn = null) {
    const Geometry = new THREE.BoxGeometry(Width, Height, Depth);
    TileUv(Geometry, Math.max(Width, Depth) / Tile, Math.max(Height, Depth) / Tile);
    const Matrix = new THREE.Matrix4();
    if (Turn) Matrix.makeRotationFromEuler(new THREE.Euler(Turn[0], Turn[1], Turn[2]));
    Matrix.setPosition(Centre[0], Centre[1], Centre[2]);
    Geometry.applyMatrix4(Matrix);
    return this.Add(Key, Geometry);
  }

  /**
   * 📝 A tapered box — the section at the bottom, the section at the top, flat shaded, with UVs in metres on
   *    every face. Tower legs, pier shafts and anchorage blocks are all this and nothing else: a constant
   *    section reads as scaffolding, and the taper is where the bending moment visibly goes.
   */
  Frustum(Key, BaseWidth, BaseDepth, TopWidth, TopDepth, Height, Base, Turn = null) {
    const HalfBaseX = BaseWidth / 2;
    const HalfBaseZ = BaseDepth / 2;
    const HalfTopX = TopWidth / 2;
    const HalfTopZ = TopDepth / 2;
    const Low = [
      [-HalfBaseX, 0, -HalfBaseZ], [HalfBaseX, 0, -HalfBaseZ],
      [HalfBaseX, 0, HalfBaseZ], [-HalfBaseX, 0, HalfBaseZ],
    ];
    const High = [
      [-HalfTopX, Height, -HalfTopZ], [HalfTopX, Height, -HalfTopZ],
      [HalfTopX, Height, HalfTopZ], [-HalfTopX, Height, HalfTopZ],
    ];
    const Faces = [
      { Corners: [Low[0], Low[1], High[1], High[0]], Wide: BaseWidth, Tall: Height },
      { Corners: [Low[1], Low[2], High[2], High[1]], Wide: BaseDepth, Tall: Height },
      { Corners: [Low[2], Low[3], High[3], High[2]], Wide: BaseWidth, Tall: Height },
      { Corners: [Low[3], Low[0], High[0], High[3]], Wide: BaseDepth, Tall: Height },
      { Corners: [High[0], High[1], High[2], High[3]], Wide: TopWidth, Tall: TopDepth },
      { Corners: [Low[3], Low[2], Low[1], Low[0]], Wide: BaseWidth, Tall: BaseDepth },
    ];
    const Positions = [];
    const Uvs = [];
    for (const Face of Faces) {
      const [A, B, C, D] = Face.Corners;
      const U = Face.Wide / Tile;
      const V = Face.Tall / Tile;
      Positions.push(...A, ...B, ...C, ...A, ...C, ...D);
      Uvs.push(0, 0, U, 0, U, V, 0, 0, U, V, 0, V);
    }
    const Geometry = new THREE.BufferGeometry();
    Geometry.setAttribute('position', new THREE.Float32BufferAttribute(Positions, 3));
    Geometry.setAttribute('uv', new THREE.Float32BufferAttribute(Uvs, 2));
    Geometry.computeVertexNormals();
    const Matrix = new THREE.Matrix4();
    if (Turn) Matrix.makeRotationFromEuler(new THREE.Euler(Turn[0], Turn[1], Turn[2]));
    Matrix.setPosition(Base[0], Base[1], Base[2]);
    Geometry.applyMatrix4(Matrix);
    return this.Add(Key, Geometry);
  }

  /**
   * 📝 A member running from A to B with a rectangular section — the single most used call in the whole
   *    bridge. Chords, diagonals, floor beams, stringers, bracing and kerbs are all "a stick between two
   *    points", and giving the generator that vocabulary is what keeps it readable.
   *
   *    Orientation: the run becomes the box's local Z. For a member along the bridge axis that puts `Width`
   *    across the bridge and `Height` upright, which is how a chord is specified on a drawing.
   */
  Beam(Key, From, To, Width, Height, Stretch = 0) {
    const Start = new THREE.Vector3().fromArray(From);
    const End = new THREE.Vector3().fromArray(To);
    const Run = new THREE.Vector3().subVectors(End, Start);
    const Length = Run.length();
    if (!(Length > 1e-6)) return this;
    const Direction = Run.clone().divideScalar(Length);
    const Geometry = new THREE.BoxGeometry(Width, Height, Length + Stretch);
    TileUv(Geometry, (Length + Stretch) / Tile, Math.max(Width, Height) / Tile);
    const Turn = new THREE.Quaternion().setFromUnitVectors(Forward, Direction);
    const Matrix = new THREE.Matrix4().makeRotationFromQuaternion(Turn);
    Matrix.setPosition(Start.clone().addScaledVector(Run, 0.5));
    Geometry.applyMatrix4(Matrix);
    return this.Add(Key, Geometry);
  }

  /** A round member between two points: hangers, handrails, pipes, pins. */
  Rod(Key, From, To, Radius, Segments = 8) {
    const Start = new THREE.Vector3().fromArray(From);
    const End = new THREE.Vector3().fromArray(To);
    const Run = new THREE.Vector3().subVectors(End, Start);
    const Length = Run.length();
    if (!(Length > 1e-6)) return this;
    const Geometry = new THREE.CylinderGeometry(Radius, Radius, Length, Segments, 1, false);
    //  Cylinder UVs run u around the barrel and v along it.
    TileUv(Geometry, (Radius * 2 * Math.PI) / Tile, Length / Tile);
    const Turn = new THREE.Quaternion().setFromUnitVectors(Up, Run.clone().divideScalar(Length));
    const Matrix = new THREE.Matrix4().makeRotationFromQuaternion(Turn);
    Matrix.setPosition(Start.clone().addScaledVector(Run, 0.5));
    Geometry.applyMatrix4(Matrix);
    return this.Add(Key, Geometry);
  }

  /** An upright cylinder or cone standing on `Base`. */
  Drum(Key, LowRadius, HighRadius, Height, Base, Segments = 12) {
    const Geometry = new THREE.CylinderGeometry(HighRadius, LowRadius, Height, Segments, 1, false);
    TileUv(Geometry, (LowRadius * 2 * Math.PI) / Tile, Height / Tile);
    Geometry.translate(Base[0], Base[1] + Height / 2, Base[2]);
    return this.Add(Key, Geometry);
  }

  /** A cylinder lying along an axis — cable saddles, rollers, pins. */
  Barrel(Key, Radius, Length, Centre, Axis = 'z', Segments = 14) {
    const Geometry = new THREE.CylinderGeometry(Radius, Radius, Length, Segments, 1, false);
    TileUv(Geometry, (Radius * 2 * Math.PI) / Tile, Length / Tile);
    if (Axis === 'z') Geometry.rotateX(Math.PI / 2);
    if (Axis === 'x') Geometry.rotateZ(Math.PI / 2);
    Geometry.translate(Centre[0], Centre[1], Centre[2]);
    return this.Add(Key, Geometry);
  }

  /**
   * A swept tube down a sampled polyline: the main cables. `MetresPerTile` keeps the helical wrap pattern at
   * a constant world pitch however long the piece happens to be.
   */
  Tube(Key, Points, Radius, Segments = 10, MetresPerTile = 0.9) {
    const Vectors = Points.map((P) => new THREE.Vector3().fromArray(P));
    const Curve = new THREE.CatmullRomCurve3(Vectors);
    let Length = 0;
    for (let Index = 1; Index < Vectors.length; Index++) Length += Vectors[Index].distanceTo(Vectors[Index - 1]);
    const Geometry = new THREE.TubeGeometry(Curve, Math.max(8, (Points.length - 1) * 2), Radius, Segments, false);
    //  Tube UVs run u along the sweep and v around it.
    TileUv(Geometry, Length / MetresPerTile, 1);
    return this.Add(Key, Geometry);
  }

  /**
   * 📝 A six-faced solid from two arbitrary quadrilaterals, lower and upper, wound the same way. This is the
   *    one primitive a tower leg cannot do without: the legs batter inward as they rise AND taper as they
   *    rise, so a stack of upright frustums would climb in visible 0.4 m stair-steps. A hull leans.
   */
  Hull(Key, Low, High) {
    const Span = (A, B) => Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]);
    const Faces = [
      [Low[0], Low[1], High[1], High[0]],
      [Low[1], Low[2], High[2], High[1]],
      [Low[2], Low[3], High[3], High[2]],
      [Low[3], Low[0], High[0], High[3]],
      [High[0], High[1], High[2], High[3]],
      [Low[3], Low[2], Low[1], Low[0]],
    ];
    const Positions = [];
    const Uvs = [];
    for (const [A, B, C, D] of Faces) {
      const U = Span(A, B) / Tile;
      const V = Span(B, C) / Tile;
      Positions.push(...A, ...B, ...C, ...A, ...C, ...D);
      Uvs.push(0, 0, U, 0, U, V, 0, 0, U, V, 0, V);
    }
    const Geometry = new THREE.BufferGeometry();
    Geometry.setAttribute('position', new THREE.Float32BufferAttribute(Positions, 3));
    Geometry.setAttribute('uv', new THREE.Float32BufferAttribute(Uvs, 2));
    Geometry.computeVertexNormals();
    return this.Add(Key, Geometry);
  }

  /**
   * A leaning, tapering rectangular shaft: the rectangle `BaseWidth × BaseDepth` centred on `Base`, morphing
   * into `TopWidth × TopDepth` centred on `Top`. Width is the X extent, depth the Z extent.
   */
  Shaft(Key, Base, Top, BaseWidth, BaseDepth, TopWidth, TopDepth) {
    const Rectangle = (Centre, Width, Depth) => {
      const HalfX = Width / 2;
      const HalfZ = Depth / 2;
      return [
        [Centre[0] - HalfX, Centre[1], Centre[2] - HalfZ],
        [Centre[0] + HalfX, Centre[1], Centre[2] - HalfZ],
        [Centre[0] + HalfX, Centre[1], Centre[2] + HalfZ],
        [Centre[0] - HalfX, Centre[1], Centre[2] + HalfZ],
      ];
    };
    return this.Hull(Key, Rectangle(Base, BaseWidth, BaseDepth), Rectangle(Top, TopWidth, TopDepth));
  }

  /** A flat quad with explicit corners and a UV rectangle — road surface, water, painted lines. */
  Quad(Key, A, B, C, D, UvScaleU = 1, UvScaleV = 1, UvOffsetU = 0, UvOffsetV = 0) {
    const Positions = [...A, ...B, ...C, ...A, ...C, ...D];
    const Uvs = [
      UvOffsetU, UvOffsetV,
      UvOffsetU + UvScaleU, UvOffsetV,
      UvOffsetU + UvScaleU, UvOffsetV + UvScaleV,
      UvOffsetU, UvOffsetV,
      UvOffsetU + UvScaleU, UvOffsetV + UvScaleV,
      UvOffsetU, UvOffsetV + UvScaleV,
    ];
    const Geometry = new THREE.BufferGeometry();
    Geometry.setAttribute('position', new THREE.Float32BufferAttribute(Positions, 3));
    Geometry.setAttribute('uv', new THREE.Float32BufferAttribute(Uvs, 2));
    Geometry.computeVertexNormals();
    return this.Add(Key, Geometry);
  }

  /** An extruded profile — kerbs, Jersey barriers, rolled sections. `Shape` is a list of [x, y]. */
  Profile(Key, Shape, Length, Centre, Turn = null) {
    const Outline = new THREE.Shape();
    Outline.moveTo(Shape[0][0], Shape[0][1]);
    for (let Index = 1; Index < Shape.length; Index++) Outline.lineTo(Shape[Index][0], Shape[Index][1]);
    Outline.closePath();
    const Geometry = new THREE.ExtrudeGeometry(Outline, { depth: Length, bevelEnabled: false, curveSegments: 1 });
    Geometry.translate(0, 0, -Length / 2);
    const Matrix = new THREE.Matrix4();
    if (Turn) Matrix.makeRotationFromEuler(new THREE.Euler(Turn[0], Turn[1], Turn[2]));
    Matrix.setPosition(Centre[0], Centre[1], Centre[2]);
    Geometry.applyMatrix4(Matrix);
    //  ExtrudeGeometry already writes world-ish UVs from the shape coordinates, so no retiling here.
    return this.Add(Key, Geometry);
  }

  /** Points of a regular grid mesh, handed a height function — terrain and water. */
  Field(Key, Width, Depth, Columns, Rows, Height, MetresPerTile = 40) {
    const Positions = [];
    const Uvs = [];
    const Point = (Column, Row) => {
      const X = -Width / 2 + (Column / Columns) * Width;
      const Z = -Depth / 2 + (Row / Rows) * Depth;
      return [X, Height(X, Z), Z];
    };
    for (let Row = 0; Row < Rows; Row++) {
      for (let Column = 0; Column < Columns; Column++) {
        const A = Point(Column, Row);
        const B = Point(Column + 1, Row);
        const C = Point(Column + 1, Row + 1);
        const D = Point(Column, Row + 1);
        Positions.push(...A, ...B, ...C, ...A, ...C, ...D);
        const U0 = A[0] / MetresPerTile;
        const V0 = A[2] / MetresPerTile;
        const U1 = B[0] / MetresPerTile;
        const V1 = D[2] / MetresPerTile;
        Uvs.push(U0, V0, U1, V0, U1, V1, U0, V0, U1, V1, U0, V1);
      }
    }
    const Geometry = new THREE.BufferGeometry();
    Geometry.setAttribute('position', new THREE.Float32BufferAttribute(Positions, 3));
    Geometry.setAttribute('uv', new THREE.Float32BufferAttribute(Uvs, 2));
    Geometry.computeVertexNormals();
    return this.Add(Key, Geometry);
  }

  /**
   * Merge every pile into one mesh apiece and hand back a group, plus the facts a readout wants.
   * `Materials` maps a pile key to a THREE.Material; an unknown key becomes loud magenta so it cannot hide.
   */
  Build(Materials) {
    const Group = new THREE.Group();
    Group.name = this.Name;
    let Triangles = 0;
    for (const [Key, Pile] of this.Piles) {
      if (!Pile.length) continue;
      const Merged = Pile.length === 1 ? Pile[0] : mergeGeometries(Pile, false);
      if (!Merged) {
        console.warn('Forge: could not merge pile', Key, 'in', this.Name);
        continue;
      }
      Merged.computeBoundingSphere();
      const Finish = Materials[Key] || new THREE.MeshStandardMaterial({ color: 0xff00ff });
      const Mesh = new THREE.Mesh(Merged, Finish);
      Mesh.name = `${this.Name}.${Key}`;
      Mesh.castShadow = true;
      Mesh.receiveShadow = true;
      Triangles += Merged.getAttribute('position').count / 3;
      Group.add(Mesh);
    }
    Group.userData.Triangles = Triangles;
    Group.userData.Pieces = this.Pieces;
    return Group;
  }
}

/**
 * 📝 Move a built group's geometry so the given world point becomes its local origin, then put the group
 *    back at that point. Visually nothing changes — but the group now has a pivot at its own centre, which
 *    is the difference between a deck section that can be made to sway and one that can only be slid.
 */
export function Recentre(Group, Pivot) {
  const Offset = new THREE.Vector3().fromArray(Pivot);
  for (const Child of Group.children) {
    if (!Child.isMesh) continue;
    Child.geometry.translate(-Offset.x, -Offset.y, -Offset.z);
    Child.geometry.computeBoundingSphere();
  }
  Group.position.copy(Offset);
  return Group;
}

/** Dispose every geometry under a node and unhook it — levels regenerate on every slider drag. */
export function Scrap(Node) {
  if (!Node) return;
  Node.traverse((Child) => {
    if (Child.isMesh || Child.isInstancedMesh || Child.isLine || Child.isPoints) Child.geometry.dispose();
  });
  if (Node.parent) Node.parent.remove(Node);
}

/** Walk a built tree and total what the GPU will actually be asked to do. */
export function Tally(Root) {
  let Triangles = 0;
  let Draws = 0;
  Root.traverse((Child) => {
    if (!Child.isMesh) return;
    Draws += 1;
    const Position = Child.geometry.getAttribute('position');
    const Index = Child.geometry.getIndex();
    Triangles += (Index ? Index.count : Position.count) / 3;
  });
  return { Triangles, Draws };
}
