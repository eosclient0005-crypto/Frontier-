//==========================================================================================================================================
//                                                          PREVIEW.MJS
//==========================================================================================================================================
// 🧩 Renders the generated bridge to a PNG without a browser. There is no WebGL in Node, so this is a plain
//    z-buffered software rasteriser: project every triangle, shade it flat against the same sun the page
//    uses, and write the result out by hand through zlib.
//
//    It exists because a procedural model that has only ever been checked by assertions has not been
//    checked. Numbers confirm that the cable meets the saddle tangentially; only a picture shows that the
//    tower looks like a tower. This runs in a few seconds and catches the whole class of faults that pass
//    every test and still look wrong.
//
//      node --import ../Shared/RegisterResolver.mjs Preview.mjs [view] [--width 1400] [--out Shot.png]
//
//    Views are the ones in Views.js, shared with the page: postcard, elevation, deck, soffit, tower,
//    saddle, anchorage, midspan.

import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import * as THREE from 'three';
import { Layout, BuildBridge } from './Bridge.js';
import { MakeGround, BuildTerrain } from './Terrain.js';
import { Weathers, SunDirection } from '../Shared/Sky.js';
import { Views, ViewOrder } from './Views.js';

//------------------------------------------------------------------------------------------------------------------------------------------
//  PNG
//------------------------------------------------------------------------------------------------------------------------------------------
const CrcTable = (() => {
  const Table = new Int32Array(256);
  for (let Index = 0; Index < 256; Index++) {
    let Value = Index;
    for (let Bit = 0; Bit < 8; Bit++) Value = Value & 1 ? 0xedb88320 ^ (Value >>> 1) : Value >>> 1;
    Table[Index] = Value;
  }
  return Table;
})();

function Crc(Bytes) {
  let Value = -1;
  for (let Index = 0; Index < Bytes.length; Index++) {
    Value = CrcTable[(Value ^ Bytes[Index]) & 0xff] ^ (Value >>> 8);
  }
  return (Value ^ -1) >>> 0;
}

function Chunk(Type, Data) {
  const Head = Buffer.alloc(4);
  Head.writeUInt32BE(Data.length, 0);
  const Body = Buffer.concat([Buffer.from(Type, 'ascii'), Data]);
  const Tail = Buffer.alloc(4);
  Tail.writeUInt32BE(Crc(Body), 0);
  return Buffer.concat([Head, Body, Tail]);
}

function WritePng(Path, Width, Height, Pixels) {
  const Header = Buffer.alloc(13);
  Header.writeUInt32BE(Width, 0);
  Header.writeUInt32BE(Height, 4);
  Header[8] = 8;                                                        // bit depth
  Header[9] = 2;                                                        // truecolour
  const Raw = Buffer.alloc((Width * 3 + 1) * Height);
  for (let Row = 0; Row < Height; Row++) {
    Raw[Row * (Width * 3 + 1)] = 0;                                     // no filter
    Pixels.copy(Raw, Row * (Width * 3 + 1) + 1, Row * Width * 3, (Row + 1) * Width * 3);
  }
  writeFileSync(Path, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Chunk('IHDR', Header),
    Chunk('IDAT', deflateSync(Raw, { level: 6 })),
    Chunk('IEND', Buffer.alloc(0)),
  ]));
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Palette — approximations of what the canvas textures average out to
//------------------------------------------------------------------------------------------------------------------------------------------
const Paint = {
  Steel: [0.74, 0.26, 0.16],
  SteelDark: [0.54, 0.18, 0.11],
  Cable: [0.68, 0.70, 0.71],
  Hanger: [0.53, 0.55, 0.56],
  Concrete: [0.60, 0.59, 0.56],
  Asphalt: [0.17, 0.18, 0.19],
  Kerb: [0.74, 0.73, 0.70],
  Rail: [0.58, 0.61, 0.63],
  Line: [0.90, 0.89, 0.84],
  LineWarm: [0.83, 0.64, 0.17],
  Lamp: [0.24, 0.26, 0.28],
  Glass: [0.95, 0.88, 0.70],
  Beacon: [0.85, 0.18, 0.12],
  Land: [0.33, 0.31, 0.21],
  Water: [0.09, 0.19, 0.26],
};

//------------------------------------------------------------------------------------------------------------------------------------------
//  Render
//------------------------------------------------------------------------------------------------------------------------------------------
function Render(Options) {
  const { Width, Height, View, Weather, Settings } = Options;

  const Base = Layout(Settings);
  const Ground = MakeGround(Base, (Settings.Seed || 1) + 991);
  const Built = BuildBridge(FlatMaterials(), { ...Settings, GroundAt: Ground });
  const World = BuildTerrain(FlatMaterials(), Built.Layout, Ground);
  const L = Built.Layout;

  const Place = Views[View].Place(L, Ground, Width / Height);
  const Camera = new THREE.PerspectiveCamera(Place.Fov, Width / Height, 1, 30000);
  Camera.position.set(...Place.Eye);
  Camera.lookAt(new THREE.Vector3(...Place.Aim));
  Camera.updateMatrixWorld(true);
  const ViewProjection = new THREE.Matrix4().multiplyMatrices(
    Camera.projectionMatrix, Camera.matrixWorldInverse,
  );

  const Sun = SunDirection(Weather).normalize();
  const Sky = [Weather.Horizon[0], Weather.Horizon[1], Weather.Horizon[2]];
  const Zenith = [Weather.Zenith[0], Weather.Zenith[1], Weather.Zenith[2]];

  //  Background: the same vertical gradient the real sky dome paints.
  const Colour = new Float32Array(Width * Height * 3);
  const Depth = new Float32Array(Width * Height).fill(-Infinity);
  const Up = new THREE.Vector3();
  const Inverse = new THREE.Matrix4().copy(ViewProjection).invert();
  for (let Row = 0; Row < Height; Row++) {
    //  Unproject the row's centre to find how high above the horizon it looks.
    Up.set(0, 1 - (2 * (Row + 0.5)) / Height, 0.5).applyMatrix4(Inverse).sub(Camera.position).normalize();
    const Lift = Math.max(0, Up.y);
    const Mix = Math.pow(Lift, 0.55);
    for (let Column = 0; Column < Width; Column++) {
      const At = (Row * Width + Column) * 3;
      Colour[At] = Sky[0] + (Zenith[0] - Sky[0]) * Mix;
      Colour[At + 1] = Sky[1] + (Zenith[1] - Sky[1]) * Mix;
      Colour[At + 2] = Sky[2] + (Zenith[2] - Sky[2]) * Mix;
    }
  }

  //  Gather every triangle in world space, tagged with its material.
  const Vertex = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const Edge = new THREE.Vector3();
  const Other = new THREE.Vector3();
  const Normal = new THREE.Vector3();
  const ToEye = new THREE.Vector3();
  const Eye = Camera.position;
  let Drawn = 0;
  let Clipped = 0;

  /**
   * 📝 Near-plane clipping, and the reason this renderer can be trusted at all. The first version simply
   *    dropped any triangle with a vertex behind the camera, which silently deleted the entire sea — the
   *    water is two enormous triangles and every one of them has a corner behind you — and would have
   *    deleted the road out from under the deck camera too. A preview that quietly removes geometry is
   *    worse than no preview. So the triangle is properly clipped against w ≥ 1 and re-fanned.
   */
  const NearPlane = 1.0;
  const Blend = (A, B, Fraction) => {
    const Out = new Array(7);
    for (let Slot = 0; Slot < 7; Slot++) Out[Slot] = A[Slot] + (B[Slot] - A[Slot]) * Fraction;
    return Out;
  };
  const ClipNear = (Polygon) => {
    const Out = [];
    for (let Index = 0; Index < Polygon.length; Index++) {
      const A = Polygon[Index];
      const B = Polygon[(Index + 1) % Polygon.length];
      const AIn = A[3] >= NearPlane;
      const BIn = B[3] >= NearPlane;
      if (AIn) Out.push(A);
      if (AIn !== BIn) Out.push(Blend(A, B, (NearPlane - A[3]) / (B[3] - A[3])));
    }
    return Out;
  };

  //  [clipX, clipY, clipZ, clipW, worldX, worldY, worldZ]
  const Corner = [new Array(7), new Array(7), new Array(7)];
  const Screen = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const Matrix = ViewProjection.elements;

  for (const Root of [World, Built.Root]) {
    Root.updateMatrixWorld(true);
    Root.traverse((Child) => {
      if (!Child.isMesh) return;
      const Key = Child.name.split('.').pop();
      const Tint = Paint[Key] || [1, 0, 1];
      const Position = Child.geometry.getAttribute('position');
      const Place = Child.matrixWorld;

      for (let Index = 0; Index < Position.count; Index += 3) {
        for (let Slot = 0; Slot < 3; Slot++) {
          const World = Vertex[Slot].fromBufferAttribute(Position, Index + Slot).applyMatrix4(Place);
          const Out = Corner[Slot];
          Out[0] = Matrix[0] * World.x + Matrix[4] * World.y + Matrix[8] * World.z + Matrix[12];
          Out[1] = Matrix[1] * World.x + Matrix[5] * World.y + Matrix[9] * World.z + Matrix[13];
          Out[2] = Matrix[2] * World.x + Matrix[6] * World.y + Matrix[10] * World.z + Matrix[14];
          Out[3] = Matrix[3] * World.x + Matrix[7] * World.y + Matrix[11] * World.z + Matrix[15];
          Out[4] = World.x;
          Out[5] = World.y;
          Out[6] = World.z;
        }

        //  Flat shading, from the unclipped triangle so the shade never depends on where the frame edge
        //  happens to fall. The normal is turned toward the camera so interiors and any stray winding
        //  still light sensibly rather than going black.
        Edge.set(Corner[1][4] - Corner[0][4], Corner[1][5] - Corner[0][5], Corner[1][6] - Corner[0][6]);
        Other.set(Corner[2][4] - Corner[0][4], Corner[2][5] - Corner[0][5], Corner[2][6] - Corner[0][6]);
        Normal.crossVectors(Edge, Other);
        if (Normal.lengthSq() < 1e-16) continue;
        Normal.normalize();
        ToEye.set(Eye.x - Corner[0][4], Eye.y - Corner[0][5], Eye.z - Corner[0][6]);
        if (Normal.dot(ToEye) < 0) Normal.negate();

        const Facing = Math.max(0, Normal.dot(Sun));
        const SkyTerm = 0.34 + 0.26 * (Normal.y * 0.5 + 0.5);
        const Lit = SkyTerm + 0.92 * Facing;

        let Fan = [Corner[0], Corner[1], Corner[2]];
        if (Corner[0][3] < NearPlane || Corner[1][3] < NearPlane || Corner[2][3] < NearPlane) {
          Fan = ClipNear(Fan);
          Clipped += 1;
          if (Fan.length < 3) continue;
        }

        for (let Piece = 1; Piece + 1 < Fan.length; Piece++) {
          const Three = [Fan[0], Fan[Piece], Fan[Piece + 1]];
          let MinX = Infinity;
          let MaxX = -Infinity;
          let MinY = Infinity;
          let MaxY = -Infinity;
          let Away = 0;
          for (let Slot = 0; Slot < 3; Slot++) {
            const Inverse_ = 1 / Three[Slot][3];
            const ScreenX = (Three[Slot][0] * Inverse_ * 0.5 + 0.5) * Width;
            const ScreenY = (1 - (Three[Slot][1] * Inverse_ * 0.5 + 0.5)) * Height;
            Screen[Slot][0] = ScreenX;
            Screen[Slot][1] = ScreenY;
            Screen[Slot][2] = Inverse_;
            Away += Math.hypot(Three[Slot][4] - Eye.x, Three[Slot][5] - Eye.y, Three[Slot][6] - Eye.z);
            if (ScreenX < MinX) MinX = ScreenX;
            if (ScreenX > MaxX) MaxX = ScreenX;
            if (ScreenY < MinY) MinY = ScreenY;
            if (ScreenY > MaxY) MaxY = ScreenY;
          }

          const Left = Math.max(0, Math.floor(MinX));
          const Right = Math.min(Width - 1, Math.ceil(MaxX));
          const Top = Math.max(0, Math.floor(MinY));
          const Bottom = Math.min(Height - 1, Math.ceil(MaxY));
          if (Left > Right || Top > Bottom) continue;

          const Area = (Screen[1][0] - Screen[0][0]) * (Screen[2][1] - Screen[0][1])
            - (Screen[2][0] - Screen[0][0]) * (Screen[1][1] - Screen[0][1]);
          if (Math.abs(Area) < 1e-9) continue;

          const Haze = 1 - Math.exp(-Weather.Haze * 1.35 * (Away / 3));
          const Shade = [
            Math.min(1, Tint[0] * Lit) * (1 - Haze) + Sky[0] * Haze,
            Math.min(1, Tint[1] * Lit) * (1 - Haze) + Sky[1] * Haze,
            Math.min(1, Tint[2] * Lit) * (1 - Haze) + Sky[2] * Haze,
          ];

          const Scale = 1 / Area;
          for (let Row = Top; Row <= Bottom; Row++) {
            const PixelY = Row + 0.5;
            for (let Column = Left; Column <= Right; Column++) {
              const PixelX = Column + 0.5;
              const W0 = ((Screen[1][0] - PixelX) * (Screen[2][1] - PixelY)
                - (Screen[2][0] - PixelX) * (Screen[1][1] - PixelY)) * Scale;
              if (W0 < 0) continue;
              const W1 = ((Screen[2][0] - PixelX) * (Screen[0][1] - PixelY)
                - (Screen[0][0] - PixelX) * (Screen[2][1] - PixelY)) * Scale;
              if (W1 < 0) continue;
              const W2 = 1 - W0 - W1;
              if (W2 < 0) continue;

              const Close = W0 * Screen[0][2] + W1 * Screen[1][2] + W2 * Screen[2][2];
              const Cell = Row * Width + Column;
              if (Close <= Depth[Cell]) continue;
              Depth[Cell] = Close;
              const At = Cell * 3;
              Colour[At] = Shade[0];
              Colour[At + 1] = Shade[1];
              Colour[At + 2] = Shade[2];
            }
          }
          Drawn += 1;
        }
      }
    });
  }

  //  Tone map and pack.
  const Pixels = Buffer.alloc(Width * Height * 3);
  for (let Index = 0; Index < Width * Height * 3; Index++) {
    const Value = Colour[Index];
    const Mapped = (Value * (2.51 * Value + 0.03)) / (Value * (2.43 * Value + 0.59) + 0.14);
    Pixels[Index] = Math.round(Math.max(0, Math.min(1, Math.pow(Mapped, 1 / 2.2))) * 255);
  }

  return { Pixels, Drawn, Clipped, Stats: Built.Stats };
}

/** Material stand-ins: the rasteriser only needs the names, which it reads back off the mesh. */
function FlatMaterials() {
  return new Proxy({}, {
    get: (_, Key) => ({ isMaterial: true, name: String(Key) }),
    has: () => true,
  });
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Run
//------------------------------------------------------------------------------------------------------------------------------------------
const Args = process.argv.slice(2);
const View = Args.find((Value) => !Value.startsWith('--')) || 'postcard';
const Flag = (Name, Fallback) => {
  const At = Args.indexOf(`--${Name}`);
  return At >= 0 ? Args[At + 1] : Fallback;
};

const Chosen = ViewOrder.find((Name) => Name.toLowerCase() === View.toLowerCase());
if (!Chosen) {
  console.error(`Unknown view "${View}". Try: ${ViewOrder.join(', ').toLowerCase()}`);
  process.exit(2);
}

const Width = parseInt(Flag('width', '1400'), 10);
//  Each view suggests the frame it wants to be seen in; --aspect (height / width) overrides it.
const Shape = Flag('aspect', (1 / (Views[Chosen].Frame || 1.78)).toFixed(4));
const Height = Math.max(80, Math.round(Width * parseFloat(Shape)));
const Out = Flag('out', `/tmp/Bridge_${Chosen}.png`);
const Weather = Weathers[Flag('weather', 'Morning')] || Weathers.Morning;

const Settings = {};
for (const Pair of Args.filter((Value) => Value.includes('='))) {
  const [Key, Value] = Pair.split('=');
  Settings[Key] = Value === 'true' ? true : Value === 'false' ? false : parseFloat(Value);
}

const Started = Date.now();
const { Pixels, Drawn, Clipped, Stats } = Render({ Width, Height, View: Chosen, Weather, Settings });
WritePng(Out, Width, Height, Pixels);

console.log(
  `${Chosen}  ${Width}×${Height}  ${Out}\n`
  + `  ${Math.round(Stats.Triangles).toLocaleString('en')} tris generated, `
  + `${Drawn.toLocaleString('en')} rasterised, ${Clipped.toLocaleString('en')} near-clipped\n`
  + `  built in ${Stats.BuildMs.toFixed(0)} ms, rendered in ${Date.now() - Started} ms`,
);
