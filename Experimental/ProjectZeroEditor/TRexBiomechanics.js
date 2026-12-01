// Biomechanical Skeletal Animator + Live Kinematic Hydraulic/Cable Rig for
// the paleontologically accurate Tyrannosaurus Rex skeleton (CC-BY-4.0 Rigsters,
// extracted into Assets/TRexSkeleton.rzs with 23 geodesic anatomical bones).
//
// Features:
//  - Real-time 23-bone parent-child skeletal hierarchy + 23 GPU skinning matrices
//  - Exact asymmetric per-leg 3D 2-bone analytical Inverse Kinematics (Hip -> Knee -> Ankle)
//  - Expressive weighty biomechanical animations across all 4 modes:
//      * patrol    : heavy digitigrade heel-strike impact, hip torsion, tail whip & prey scan
//      * roar      : 4-act crouch coil -> skyward bellow roar w/ shake -> snap bite tear -> settle
//      * calibrate : 6-bank high-articulation hydraulic servo diagnostic choreography
//      * clip      : continuous Museum Apex Showcase stalking look-around & breathing cycle
//  - Multi-colored hydraulic actuator cylinders (`ActuatorHex` + Hazard Gold collars + Crimson + Brass + Chrome)
//  - Layered thick, medium & thin color-coded wires:
//      * Thick HV Signal-Orange power buses & Industrial Gold braided catenary hoses
//      * Medium Cyber-Cyan dorsal telemetry & neural spine buses
//      * Thin Signal-Crimson & Mirror-Chrome costal, cranial & 3-toe micro-tendon wires

export const TRexGaitModes = [
  { Id: "patrol", Label: "Apex Patrol Walk" },
  { Id: "roar", Label: "Roar & Bite Strike" },
  { Id: "calibrate", Label: "Hydraulic Calibration" },
  { Id: "clip", Label: "Museum Apex Showcase" },
];

export const TRexBoneFinishes = [
  { Name: "Fossil Ivory", Hex: "#ded5c4" },
  { Name: "Sun-Bleached Bone", Hex: "#efe9dc" },
  { Name: "Basalt Carbon", Hex: "#434852" },
  { Name: "Amber Mineral", Hex: "#c49663" },
];

export const TRexPistonAccents = [
  { Name: "Anodized Cobalt", Hex: "#1d6fe8" },
  { Name: "Safety Gold", Hex: "#eb9c14" },
  { Name: "Signal Crimson", Hex: "#d82b1e" },
  { Name: "Signal Orange", Hex: "#eb5e14" },
  { Name: "Emerald Servo", Hex: "#18a858" },
];

// Material codes matching FragmentShaderSource in StudioRenderEngine.js
const MAT_DARK_METAL = 8;
const MAT_CHROME = 9;
const MAT_TREX_WIRE_BARREL = 36;
const MAT_TREX_BRASS = 37;
const MAT_TREX_CRIMSON = 38;
const MAT_TREX_ORANGE_BUS = 39;
const MAT_TREX_GOLD_HOSE = 40;
const MAT_TREX_CYAN_BUS = 41;

const DEG2RAD = Math.PI / 180;

function Clamp(V, Lo, Hi) {
  return V < Lo ? Lo : V > Hi ? Hi : V;
}

function Lerp(A, B, T) {
  return A + (B - A) * T;
}

function SmoothStep(Edge0, Edge1, X) {
  const T = Clamp((X - Edge0) / Math.max(1e-6, Edge1 - Edge0), 0, 1);
  return T * T * (3 - 2 * T);
}

// Smooth bell pulse over [A, B] for crisp multi-act animation phrasing
function PulseWindow(U, A, B, Power = 1.0) {
  if (U <= A || U >= B) return 0;
  const S = (U - A) / (B - A);
  return Math.pow(Math.sin(Math.PI * S), Power);
}

// Cyclic Gaussian impact impulse (for heavy foot-strike weight compression & bite snap)
function CyclicGauss(U, Center, Sigma) {
  let D = U - Center;
  if (D > 0.5) D -= 1.0;
  if (D < -0.5) D += 1.0;
  return Math.exp(-(D * D) / (2 * Sigma * Sigma));
}

function MulMat4Out(Out, A, B) {
  for (let C = 0; C < 4; C++) {
    const B0 = B[C * 4], B1 = B[C * 4 + 1], B2 = B[C * 4 + 2], B3 = B[C * 4 + 3];
    Out[C * 4] = A[0] * B0 + A[4] * B1 + A[8] * B2 + A[12] * B3;
    Out[C * 4 + 1] = A[1] * B0 + A[5] * B1 + A[9] * B2 + A[13] * B3;
    Out[C * 4 + 2] = A[2] * B0 + A[6] * B1 + A[10] * B2 + A[14] * B3;
    Out[C * 4 + 3] = A[3] * B0 + A[7] * B1 + A[11] * B2 + A[15] * B3;
  }
}

function TrsToMat4Out(Out, T, R, S) {
  const Tx = T[0], Ty = T[1], Tz = T[2];
  const Qx = R[0], Qy = R[1], Qz = R[2], Qw = R[3];
  const Sx = S[0], Sy = S[1], Sz = S[2];
  const X2 = Qx + Qx, Y2 = Qy + Qy, Z2 = Qz + Qz;
  const Xx = Qx * X2, Xy = Qx * Y2, Xz = Qx * Z2;
  const Yy = Qy * Y2, Yz = Qy * Z2, Zz = Qz * Z2;
  const Wx = Qw * X2, Wy = Qw * Y2, Wz = Qw * Z2;
  Out[0] = (1 - (Yy + Zz)) * Sx;
  Out[1] = (Xy + Wz) * Sx;
  Out[2] = (Xz - Wy) * Sx;
  Out[3] = 0;
  Out[4] = (Xy - Wz) * Sy;
  Out[5] = (1 - (Xx + Zz)) * Sy;
  Out[6] = (Yz + Wx) * Sy;
  Out[7] = 0;
  Out[8] = (Xz + Wy) * Sz;
  Out[9] = (Yz - Wx) * Sz;
  Out[10] = (1 - (Xx + Yy)) * Sz;
  Out[11] = 0;
  Out[12] = Tx;
  Out[13] = Ty;
  Out[14] = Tz;
  Out[15] = 1;
}

// Rotate a bone's world matrix in-place around its own joint pivot by World Euler angles (PitchX, YawY, RollZ)
function RotateWorldAroundPivot(Mat, Rx, Ry, Rz) {
  const Px = Mat[12], Py = Mat[13], Pz = Mat[14];
  const Cx = Math.cos(Rx), Sx = Math.sin(Rx);
  const Cy = Math.cos(Ry), Sy = Math.sin(Ry);
  const Cz = Math.cos(Rz), Sz = Math.sin(Rz);
  const R00 = Cy * Cz + Sy * Sx * Sz;
  const R10 = Cx * Sz;
  const R20 = -Sy * Cz + Cy * Sx * Sz;
  const R01 = -Cy * Sz + Sy * Sx * Cz;
  const R11 = Cx * Cz;
  const R21 = Sy * Sz + Cy * Sx * Cz;
  const R02 = Sy * Cx;
  const R12 = -Sx;
  const R22 = Cy * Cx;

  for (let Col = 0; Col < 3; Col++) {
    const X = Mat[Col * 4], Y = Mat[Col * 4 + 1], Z = Mat[Col * 4 + 2];
    Mat[Col * 4] = R00 * X + R01 * Y + R02 * Z;
    Mat[Col * 4 + 1] = R10 * X + R11 * Y + R12 * Z;
    Mat[Col * 4 + 2] = R20 * X + R21 * Y + R22 * Z;
  }
  Mat[12] = Px;
  Mat[13] = Py;
  Mat[14] = Pz;
}

// Rotate a bone's world matrix in-place around an arbitrary unit world axis passing through its pivot
function RotateWorldAroundAxis(Mat, Axis, AngleRad) {
  if (Math.abs(AngleRad) < 1e-6) return;
  const Ax = Axis[0], Ay = Axis[1], Az = Axis[2];
  const Al = Math.hypot(Ax, Ay, Az) || 1;
  const Ux = Ax / Al, Uy = Ay / Al, Uz = Az / Al;
  const C = Math.cos(AngleRad), S = Math.sin(AngleRad), T = 1 - C;
  const R00 = T * Ux * Ux + C, R01 = T * Ux * Uy - S * Uz, R02 = T * Ux * Uz + S * Uy;
  const R10 = T * Ux * Uy + S * Uz, R11 = T * Uy * Uy + C, R12 = T * Uy * Uz - S * Ux;
  const R20 = T * Ux * Uz - S * Uy, R21 = T * Uy * Uz + S * Ux, R22 = T * Uz * Uz + C;
  for (let Col = 0; Col < 3; Col++) {
    const X = Mat[Col * 4], Y = Mat[Col * 4 + 1], Z = Mat[Col * 4 + 2];
    Mat[Col * 4] = R00 * X + R01 * Y + R02 * Z;
    Mat[Col * 4 + 1] = R10 * X + R11 * Y + R12 * Z;
    Mat[Col * 4 + 2] = R20 * X + R21 * Y + R22 * Z;
  }
}

// Minimal 3D gimbal-lock-free rotation mapping direction FromVec onto ToVec
function RotateVectorOnto(Mat, FromVec, ToVec) {
  const Fl = Math.hypot(FromVec[0], FromVec[1], FromVec[2]) || 1;
  const Tl = Math.hypot(ToVec[0], ToVec[1], ToVec[2]) || 1;
  const Fx = FromVec[0] / Fl, Fy = FromVec[1] / Fl, Fz = FromVec[2] / Fl;
  const Tx = ToVec[0] / Tl, Ty = ToVec[1] / Tl, Tz = ToVec[2] / Tl;
  const Dot = Clamp(Fx * Tx + Fy * Ty + Fz * Tz, -1.0, 1.0);
  if (Dot > 0.999999) return;
  if (Dot < -0.999999) {
    RotateWorldAroundAxis(Mat, [1, 0, 0], Math.PI);
    return;
  }
  const Cx = Fy * Tz - Fz * Ty;
  const Cy = Fz * Tx - Fx * Tz;
  const Cz = Fx * Ty - Fy * Tx;
  RotateWorldAroundAxis(Mat, [Cx, Cy, Cz], Math.acos(Dot));
}

function TransformPoint(Mat, Local) {
  const X = Local[0], Y = Local[1], Z = Local[2];
  return [
    Mat[0] * X + Mat[4] * Y + Mat[8] * Z + Mat[12],
    Mat[1] * X + Mat[5] * Y + Mat[9] * Z + Mat[13],
    Mat[2] * X + Mat[6] * Y + Mat[10] * Z + Mat[14],
  ];
}

function TransformVec(Mat, LocalVec) {
  const X = LocalVec[0], Y = LocalVec[1], Z = LocalVec[2];
  return [
    Mat[0] * X + Mat[4] * Y + Mat[8] * Z,
    Mat[1] * X + Mat[5] * Y + Mat[9] * Z,
    Mat[2] * X + Mat[6] * Y + Mat[10] * Z,
  ];
}

// Decode binary 'TREX' skeleton asset into typed arrays + 23-bone Rigsters joint map & landmarks
export function DecodeTRexSkeleton(ArrayBuf) {
  const Bytes = ArrayBuf instanceof ArrayBuffer
    ? ArrayBuf
    : ArrayBuf.buffer.slice(ArrayBuf.byteOffset, ArrayBuf.byteOffset + ArrayBuf.byteLength);
  const Dv = new DataView(Bytes);
  const Magic = String.fromCharCode(Dv.getUint8(0), Dv.getUint8(1), Dv.getUint8(2), Dv.getUint8(3));
  if (Magic !== "TREX") throw new Error("Invalid TRexSkeleton asset magic: " + Magic);

  const VertexCount = Dv.getUint32(8, true);
  const IndexCount = Dv.getUint32(12, true);
  const JointCount = Dv.getUint32(16, true);
  const MetaLen = Dv.getUint32(20, true);
  const IbmLen = Dv.getUint32(24, true);
  const AnimLen = Dv.getUint32(28, true);

  let Cursor = 32;
  const MetaJson = new TextDecoder().decode(new Uint8Array(Bytes, Cursor, MetaLen));
  const Meta = JSON.parse(MetaJson);
  Cursor += MetaLen;

  const Ibms = new Float32Array(JointCount * 16);
  for (let I = 0; I < JointCount * 16; I++) Ibms[I] = Dv.getFloat32(Cursor + I * 4, true);
  Cursor += IbmLen + AnimLen;

  const VertexStrideFloats = 18;
  const VertexBuffer = new Float32Array(VertexCount * VertexStrideFloats);
  const Bounds = { Min: [Infinity, Infinity, Infinity], Max: [-Infinity, -Infinity, -Infinity] };

  for (let I = 0; I < VertexCount; I++) {
    const Off = Cursor + I * 28;
    const X = Dv.getFloat32(Off, true);
    const Y = Dv.getFloat32(Off + 4, true);
    const Z = Dv.getFloat32(Off + 8, true);
    const Nx = Dv.getInt8(Off + 12) / 127;
    const Ny = Dv.getInt8(Off + 13) / 127;
    const Nz = Dv.getInt8(Off + 14) / 127;
    const Nl = Math.hypot(Nx, Ny, Nz) || 1;
    const J0 = Dv.getUint8(Off + 16);
    const J1 = Dv.getUint8(Off + 17);
    const J2 = Dv.getUint8(Off + 18);
    const J3 = Dv.getUint8(Off + 19);
    const W0 = Dv.getUint8(Off + 20) / 255;
    const W1 = Dv.getUint8(Off + 21) / 255;
    const W2 = Dv.getUint8(Off + 22) / 255;
    const W3 = Dv.getUint8(Off + 23) / 255;
    const U = Dv.getUint16(Off + 24, true) / 65535;
    const V = Dv.getUint16(Off + 26, true) / 65535;

    const D = I * VertexStrideFloats;
    VertexBuffer[D] = X;
    VertexBuffer[D + 1] = Y;
    VertexBuffer[D + 2] = Z;
    VertexBuffer[D + 3] = Nx / Nl;
    VertexBuffer[D + 4] = Ny / Nl;
    VertexBuffer[D + 5] = Nz / Nl;
    VertexBuffer[D + 6] = 35.0; // Fossilized T-Rex Bone material
    VertexBuffer[D + 7] = 0.5;
    VertexBuffer[D + 8] = J0;
    VertexBuffer[D + 9] = J1;
    VertexBuffer[D + 10] = J2;
    VertexBuffer[D + 11] = J3;
    VertexBuffer[D + 12] = W0;
    VertexBuffer[D + 13] = W1;
    VertexBuffer[D + 14] = W2;
    VertexBuffer[D + 15] = W3;
    VertexBuffer[D + 16] = U;
    VertexBuffer[D + 17] = V;

    if (X < Bounds.Min[0]) Bounds.Min[0] = X;
    if (Y < Bounds.Min[1]) Bounds.Min[1] = Y;
    if (Z < Bounds.Min[2]) Bounds.Min[2] = Z;
    if (X > Bounds.Max[0]) Bounds.Max[0] = X;
    if (Y > Bounds.Max[1]) Bounds.Max[1] = Y;
    if (Z > Bounds.Max[2]) Bounds.Max[2] = Z;
  }
  Cursor += VertexCount * 28;

  const IndexBuffer = new Uint16Array(IndexCount);
  for (let I = 0; I < IndexCount; I++) IndexBuffer[I] = Dv.getUint16(Cursor + I * 2, true);

  const NameToIdx = {};
  Meta.nodes.forEach((N, Idx) => {
    NameToIdx[N.name] = Idx;
  });
  const Req = (N) => NameToIdx[N] ?? -1;
  const Bones = {
    Pelvis: Req("Pelvis"),
    Spine1: Req("Spine1"),
    Spine2: Req("Spine2"),
    Chest: Req("Chest"),
    Neck1: Req("Neck1"),
    Neck2: Req("Neck2"),
    Skull: Req("Skull"),
    Jaw: Req("Jaw"),
    Tail1: Req("Tail1"),
    Tail2: Req("Tail2"),
    Tail3: Req("Tail3"),
    Tail4: Req("Tail4"),
    Tail5: Req("Tail5"),
    Tail6: Req("Tail6"),
    Tail7: Req("Tail7"),
    ArmL: Req("ArmL"),
    ArmR: Req("ArmR"),
    HipL: Req("HipL"),
    KneeL: Req("KneeL"),
    FootL: Req("FootL"),
    HipR: Req("HipR"),
    KneeR: Req("KneeR"),
    FootR: Req("FootR"),
  };

  const AlignMat = new Float32Array(Meta.alignMat);
  const RestWorlds = Meta.nodes.map(() => new Float32Array(16));
  const TmpLocal = new Float32Array(16);
  for (let I = 0; I < Meta.nodes.length; I++) {
    const N = Meta.nodes[I];
    TrsToMat4Out(TmpLocal, N.t, N.r, N.s);
    if (N.parent >= 0) MulMat4Out(RestWorlds[I], RestWorlds[N.parent], TmpLocal);
    else MulMat4Out(RestWorlds[I], AlignMat, TmpLocal);
  }
  const PosOf = (Idx) => [RestWorlds[Idx][12], RestWorlds[Idx][13], RestWorlds[Idx][14]];
  const ToLocalVec = (Mat, Wv) => [
    Mat[0] * Wv[0] + Mat[1] * Wv[1] + Mat[2] * Wv[2],
    Mat[4] * Wv[0] + Mat[5] * Wv[1] + Mat[6] * Wv[2],
    Mat[8] * Wv[0] + Mat[9] * Wv[1] + Mat[10] * Wv[2],
  ];

  const HipL = PosOf(Bones.HipL);
  const KneeL = PosOf(Bones.KneeL);
  const AnkleL = PosOf(Bones.FootL);
  const ThighLenL = Math.hypot(KneeL[0] - HipL[0], KneeL[1] - HipL[1], KneeL[2] - HipL[2]);
  const ShinLenL = Math.hypot(AnkleL[0] - KneeL[0], AnkleL[1] - KneeL[1], AnkleL[2] - KneeL[2]);
  const ThighToKneeLocalL = ToLocalVec(RestWorlds[Bones.HipL], [
    KneeL[0] - HipL[0], KneeL[1] - HipL[1], KneeL[2] - HipL[2],
  ]);
  const ShinToAnkleLocalL = ToLocalVec(RestWorlds[Bones.KneeL], [
    AnkleL[0] - KneeL[0], AnkleL[1] - KneeL[1], AnkleL[2] - KneeL[2],
  ]);

  const HipR = PosOf(Bones.HipR);
  const KneeR = PosOf(Bones.KneeR);
  const AnkleR = PosOf(Bones.FootR);
  const ThighLenR = Math.hypot(KneeR[0] - HipR[0], KneeR[1] - HipR[1], KneeR[2] - HipR[2]);
  const ShinLenR = Math.hypot(AnkleR[0] - KneeR[0], AnkleR[1] - KneeR[1], AnkleR[2] - KneeR[2]);
  const ThighToKneeLocalR = ToLocalVec(RestWorlds[Bones.HipR], [
    KneeR[0] - HipR[0], KneeR[1] - HipR[1], KneeR[2] - HipR[2],
  ]);
  const ShinToAnkleLocalR = ToLocalVec(RestWorlds[Bones.KneeR], [
    AnkleR[0] - KneeR[0], AnkleR[1] - KneeR[1], AnkleR[2] - KneeR[2],
  ]);

  const Lms = Meta.landmarks || {};
  const RawFwd = Lms.skullFwd || [0.534, 0, 0.845];
  const FwdLen = Math.hypot(RawFwd[0], RawFwd[2]) || 1;
  const SkullFwd = [RawFwd[0] / FwdLen, 0, RawFwd[2] / FwdLen];
  const SkullSide = [SkullFwd[2], 0, -SkullFwd[0]];

  return {
    VertexCount,
    IndexCount,
    TriangleCount: Math.floor(IndexCount / 3),
    JointCount,
    VertexStrideFloats,
    VertexBuffer,
    IndexBuffer,
    Nodes: Meta.nodes,
    SkinNodes: Meta.skinNodes,
    AlignMat,
    Ibms,
    AnimDuration: Meta.animDuration || 3.25,
    ChannelMap: new Map(),
    Bones,
    RestWorlds,
    Landmarks: {
      SkullFwd,
      SkullSide,
      SkullCheekL: Lms.skullCheekL || [0.45, -0.34, -0.05],
      SkullCheekR: Lms.skullCheekR || [-0.36, -0.38, 0.35],
      JawCoronoidL: Lms.jawCoronoidL || [0.31, -0.37, 0.03],
      JawCoronoidR: Lms.jawCoronoidR || [-0.14, -0.19, 0.31],
      DorsalOffsets: Lms.dorsalOffsets || {},
      FootSoleOffsetYL: Number(Lms.footSoleOffsetY_L ?? 0.09),
      FootSoleOffsetYR: Number(Lms.footSoleOffsetY_R ?? 0.0),
    },
    LegKinematics: {
      ThighLen: (ThighLenL + ThighLenR) * 0.5,
      ShinLen: (ShinLenL + ShinLenR) * 0.5,
      ThighLenL,
      ShinLenL,
      AnkleRestL: AnkleL,
      ThighToKneeLocalL,
      ShinToAnkleLocalL,
      ThighLenR,
      ShinLenR,
      AnkleRestR: AnkleR,
      ThighToKneeLocalR,
      ShinToAnkleLocalR,
    },
    Bounds,
  };
}

// Exact 3D gimbal-lock-free 2-bone analytical Inverse Kinematics target solver
function SolveTheropodKnee3D(ThighLen, ShinLen, HipPos, AnkleTarget) {
  const Dx = AnkleTarget[0] - HipPos[0];
  const Dy = AnkleTarget[1] - HipPos[1];
  const Dz = AnkleTarget[2] - HipPos[2];
  const RawDist = Math.hypot(Dx, Dy, Dz) || 1e-4;
  const MinReach = Math.abs(ThighLen - ShinLen) + 0.08;
  const MaxReach = ThighLen + ShinLen - 0.025;
  const Dist = Clamp(RawDist, MinReach, MaxReach);
  const Ux = Dx / RawDist, Uy = Dy / RawDist, Uz = Dz / RawDist;

  let Bx = -Ux * Uz;
  let By = -Uy * Uz;
  let Bz = 1.0 - Uz * Uz;
  const Bl = Math.hypot(Bx, By, Bz);
  if (Bl < 1e-4) { Bx = 0; By = 1; Bz = 0; }
  else { Bx /= Bl; By /= Bl; Bz /= Bl; }

  const CosAlpha = Clamp(
    (ThighLen * ThighLen + Dist * Dist - ShinLen * ShinLen) / (2 * ThighLen * Dist),
    -0.996,
    0.996,
  );
  const SinAlpha = Math.sqrt(Math.max(0, 1 - CosAlpha * CosAlpha));
  const KneeTarget = [
    HipPos[0] + ThighLen * (Ux * CosAlpha + Bx * SinAlpha),
    HipPos[1] + ThighLen * (Uy * CosAlpha + By * SinAlpha),
    HipPos[2] + ThighLen * (Uz * CosAlpha + Bz * SinAlpha),
  ];
  const CosKnee = Clamp(
    (ThighLen * ThighLen + ShinLen * ShinLen - Dist * Dist) / (2 * ThighLen * ShinLen),
    -0.996,
    0.996,
  );
  return {
    KneeTarget,
    KneeFlexRad: Math.PI - Math.acos(CosKnee),
  };
}

export function CreateTRexPoseState(Asset) {
  return {
    BoneWorlds: Asset.Nodes.map(() => new Float32Array(16)),
    SkinBoneRows: new Float32Array(Asset.JointCount * 12),
    TmpMat: new Float32Array(16),
    TmpT: [0, 0, 0],
    TmpR: [0, 0, 0, 1],
    TmpS: [1, 1, 1],
    Telemetry: {
      Mode: "patrol",
      CyclePhase: 0,
      JawAngleDeg: 0,
      LeftLegLiftM: 0,
      RightLegLiftM: 0,
      SystemPressureBar: 245,
      ActuatorCount: 16,
      WireCount: 32,
      HoseCount: 12,
    },
  };
}

// Evaluate all 23 skeletal bone world matrices + 23 GPU skinning rows at TimeSec
export function EvaluateTRexPose(Asset, TimeSec, Options = {}, State = null) {
  const Out = State || CreateTRexPoseState(Asset);
  const Mode = String(Options.GaitMode || "patrol");
  const Speed = Clamp(Number(Options.AnimSpeed ?? 1.0), 0.1, 2.5);
  const JawBoost = Clamp(Number(Options.JawRoarBoost ?? 1.0), 0.2, 1.8);
  const StrideScale = Clamp(Number(Options.StrideScale ?? 1.0), 0.2, 1.6);
  const T = Math.max(0, TimeSec) * Speed;
  const Nodes = Asset.Nodes;
  const B = Asset.Bones;
  const W = Out.BoneWorlds;
  const Lk = Asset.LegKinematics;
  const Lms = Asset.Landmarks;

  // Heavy bipedal predator cadence (~2.05 s stride cycle)
  const StrideHz = 0.49;
  const Phase = (T * StrideHz * Math.PI * 2) % (Math.PI * 2);

  let TargetAnkleL = [Lk.AnkleRestL[0], Lk.AnkleRestL[1], Lk.AnkleRestL[2]];
  let TargetAnkleR = [Lk.AnkleRestR[0], Lk.AnkleRestR[1], Lk.AnkleRestR[2]];
  let LeftLiftY = 0, RightLiftY = 0;
  let LeftFootPitch = 0, RightFootPitch = 0;
  let PelvisBobY = 0, PelvisSwayX = 0, PelvisSurgeZ = 0;
  let PelvisYaw = 0, PelvisRoll = 0, PelvisPitch = 0;
  let SpineFlex = 0, ChestYaw = 0, ChestRoll = 0;
  let NeckPitch = 0, NeckYaw = 0, NeckRoll = 0;
  let HeadPitch = 0, HeadYaw = 0, HeadRoll = 0;
  let JawOpenDeltaRad = 0;
  let TailWaveYawAmp = 0.16, TailWavePitchAmp = 0.06, TailPitchBias = 0.0, TailPhaseRate = Phase;
  let ArmSwingL = 0, ArmSwingR = 0, ArmSplay = 0;

  // Articulated symmetric digitigrade foot trajectory: toe-off, 0.72 m swing tuck, heel-first ground strike
  const EvalFootArc = (P, RestAnkle, SoleOffsetY) => {
    const U = (((P % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
    const ZMin = -0.76 * StrideScale + 0.04;
    const ZMax = +0.76 * StrideScale + 0.04;
    const GroundY = RestAnkle[1] - Math.min(0.03, SoleOffsetY * 0.5);
    if (U < 0.54) {
      // Stance phase: solid ground push-off across floor (Y=0)
      const S = U / 0.54;
      const Z = Lerp(ZMax, ZMin, SmoothStep(0.0, 1.0, S) * 0.35 + S * 0.65);
      // Heel strike rolls flat onto metatarsals then pushes off at toe-off
      const HeelSettle = Lerp(-0.15, 0.12, SmoothStep(0.0, 0.92, S));
      return {
        Pos: [RestAnkle[0], GroundY, Z],
        LiftY: 0,
        FootPitch: HeelSettle,
        Impact: CyclicGauss(S, 0.06, 0.10),
      };
    }
    // Swing phase: toe-off whip -> tucked clearance 0.72 m -> forward heel strike prep
    const S = (U - 0.54) / 0.46;
    const Arc = Math.sin(Math.PI * S);
    const Z = Lerp(ZMin, ZMax, SmoothStep(0.04, 0.96, S));
    const Lift = Math.pow(Arc, 0.92) * 0.72;
    const SwingCurl = 0.50 * Math.sin(Math.PI * S) - 0.15 * SmoothStep(0.75, 1.0, S);
    return {
      Pos: [RestAnkle[0], GroundY + Lift, Z],
      LiftY: Lift,
      FootPitch: SwingCurl,
      Impact: 0,
    };
  };

  if (Mode === "patrol") {
    const UCycle = Phase / (Math.PI * 2);
    const FL = EvalFootArc(Phase, Lk.AnkleRestL, Lms.FootSoleOffsetYL);
    const FR = EvalFootArc(Phase + Math.PI, Lk.AnkleRestR, Lms.FootSoleOffsetYR);
    TargetAnkleL = FL.Pos; LeftLiftY = FL.LiftY; LeftFootPitch = FL.FootPitch;
    TargetAnkleR = FR.Pos; RightLiftY = FR.LiftY; RightFootPitch = FR.FootPitch;

    // Sharp foot-strike ground impact compression (two impacts per stride cycle!)
    const StrikeImpact = CyclicGauss(UCycle, 0.03, 0.075) + CyclicGauss(UCycle, 0.53, 0.075);
    PelvisBobY = -0.22 + Math.cos(Phase * 2.0) * 0.13 - StrikeImpact * 0.12;
    PelvisSwayX = Math.sin(Phase) * 0.21;
    PelvisSurgeZ = Math.cos(Phase * 2.0) * 0.09;
    PelvisRoll = Math.sin(Phase) * 0.075;
    PelvisYaw = -Math.sin(Phase) * 0.115;
    PelvisPitch = 0.04 + StrikeImpact * 0.06 - Math.cos(Phase * 2.0) * 0.03;

    // Oppositional torso counter-torsion & heavy thoracic shock recoil
    SpineFlex = Math.sin(Phase * 2.0 + 0.4) * 0.055 + StrikeImpact * 0.06;
    ChestYaw = Math.sin(Phase) * 0.135;
    ChestRoll = -Math.sin(Phase) * 0.045;

    // Predatory neck stabilization + symmetric scanning prey left & right around 0 deg!
    NeckPitch = -0.06 - StrikeImpact * 0.08 + Math.cos(Phase * 2.0) * 0.055;
    NeckYaw = Math.sin(T * 1.05) * 0.18;
    NeckRoll = Math.sin(T * 1.55) * 0.06;
    HeadPitch = 0.04 + StrikeImpact * 0.07 - Math.cos(Phase * 2.0) * 0.05;
    HeadYaw = Math.sin(T * 1.05 + 0.45) * 0.22;
    HeadRoll = Math.sin(T * 1.55 + 0.6) * 0.085;

    // Menacing breathing snarl + periodic open growl snap (Rest=10 deg -> opens cleanly 8..34 deg)
    const GrowlWave = Math.max(0, Math.sin(T * 1.35)) + 0.35 * Math.pow(Math.max(0, Math.sin(T * 0.68)), 4);
    JawOpenDeltaRad = Clamp((0.02 + GrowlWave * 0.32) * JawBoost, -0.14, 0.62);

    TailWaveYawAmp = 0.20;
    TailWavePitchAmp = 0.08;
    TailPhaseRate = Phase;
    ArmSwingL = Math.sin(Phase) * 0.34;
    ArmSwingR = -Math.sin(Phase) * 0.34;
    ArmSplay = 0.06;
  } else if (Mode === "roar") {
    // 4-Act Cinematic Predator Attack Sequence (4.8s drama: Stalk Crouch -> Skyward Apex Roar -> Bite Lunge Tear -> Settle)
    const Cyc = (T % 4.8) / 4.8;
    const Crouch = PulseWindow(Cyc, 0.0, 0.32, 0.85);
    const SkyRoar = PulseWindow(Cyc, 0.24, 0.62, 0.78);
    const LungeBite = PulseWindow(Cyc, 0.58, 0.84, 0.72);
    const SnapClamp = Math.exp(-Math.pow((Cyc - 0.68) / 0.055, 2));
    const TearShake = PulseWindow(Cyc, 0.66, 0.84, 1.0) * Math.sin(Cyc * Math.PI * 16.0);
    const RoarVibrato = SkyRoar * Math.sin(T * 24.0);

    // Act weight transfers along grounded legs!
    PelvisBobY = -0.24 - 0.34 * Crouch + 0.14 * SkyRoar - 0.20 * LungeBite;
    PelvisSurgeZ = -0.18 * Crouch + 0.28 * LungeBite;
    PelvisSwayX = Math.sin(Cyc * Math.PI * 4.0) * 0.11 + TearShake * 0.10;
    PelvisPitch = 0.14 * Crouch - 0.14 * SkyRoar + 0.18 * LungeBite;
    PelvisYaw = 0.08 * Crouch - 0.08 * SkyRoar + TearShake * 0.11;
    PelvisRoll = TearShake * 0.07;

    SpineFlex = 0.16 * Crouch - 0.22 * SkyRoar + 0.20 * LungeBite;
    ChestYaw = Math.sin(T * 2.4) * 0.09 + TearShake * 0.16;
    ChestRoll = TearShake * 0.08;

    NeckPitch = 0.16 * Crouch - 0.36 * SkyRoar + 0.22 * LungeBite;
    NeckYaw = 0.12 * Crouch + Math.sin(T * 3.0) * 0.14 * SkyRoar + TearShake * 0.22;
    NeckRoll = 0.08 * Math.sin(Cyc * Math.PI * 2) + TearShake * 0.12;

    HeadPitch = 0.10 * Crouch - 0.30 * SkyRoar + 0.16 * SnapClamp;
    HeadYaw = TearShake * 0.26 + Math.sin(T * 5.2) * 0.12 * SkyRoar;
    HeadRoll = RoarVibrato * 0.06 + TearShake * 0.18;

    // Massive 48-deg skyward apex bellow, snapping tight on ambush bite!
    JawOpenDeltaRad = Clamp(
      (0.08 + 0.52 * SkyRoar + 0.06 * RoarVibrato - 0.26 * SnapClamp - 0.06 * Crouch) * JawBoost,
      -0.14,
      0.66,
    );

    TailPitchBias = -0.12 * Crouch + 0.14 * SkyRoar - 0.10 * LungeBite;
    TailWaveYawAmp = 0.14 + 0.18 * SkyRoar + 0.14 * LungeBite;
    TailWavePitchAmp = 0.10;
    TailPhaseRate = T * 3.4;

    ArmSwingL = 0.48 * SkyRoar - 0.22 * Crouch + 0.25 * LungeBite;
    ArmSwingR = 0.48 * SkyRoar - 0.22 * Crouch + 0.25 * LungeBite;
    ArmSplay = 0.18 * SkyRoar;

    TargetAnkleL = [Lk.AnkleRestL[0], Lk.AnkleRestL[1] - Math.min(0.03, Lms.FootSoleOffsetYL * 0.5), Lk.AnkleRestL[2]];
    TargetAnkleR = [Lk.AnkleRestR[0], Lk.AnkleRestR[1] - Math.min(0.03, Lms.FootSoleOffsetYR * 0.5), Lk.AnkleRestR[2]];
    LeftFootPitch = 0.0;
    RightFootPitch = 0.0;
  } else if (Mode === "calibrate") {
    // 6-Bank High-Articulation Hydraulic Diagnostic Sequence (12s cycle)
    const Cal = (T % 12.0) / 12.0;
    const JawTest = PulseWindow(Cal, 0.0, 0.18, 0.85);
    const NeckTest = PulseWindow(Cal, 0.16, 0.36, 0.85);
    const TailTest = PulseWindow(Cal, 0.34, 0.54, 0.85);
    const LeftLegTest = PulseWindow(Cal, 0.50, 0.72, 0.85);
    const RightLegTest = PulseWindow(Cal, 0.70, 0.90, 0.85);
    const ArmTest = PulseWindow(Cal, 0.84, 1.0, 0.85);

    const DualBite = Math.sin(Cal * Math.PI * 18.0);
    JawOpenDeltaRad = Clamp((-0.10 + JawTest * (0.62 + 0.14 * DualBite)) * JawBoost, -0.14, 0.66);
    NeckPitch = NeckTest * 0.22 * Math.sin(Cal * Math.PI * 10);
    HeadPitch = -NeckTest * 0.26 * Math.cos(Cal * Math.PI * 10);
    NeckYaw = NeckTest * 0.34 * Math.sin(Cal * Math.PI * 12);
    HeadYaw = NeckTest * 0.28 * Math.sin(Cal * Math.PI * 12 + 0.5);
    HeadRoll = NeckTest * 0.18 * Math.cos(Cal * Math.PI * 12);

    SpineFlex = TailTest * 0.10 * Math.sin(Cal * Math.PI * 10);
    TailWaveYawAmp = 0.08 + TailTest * 0.34;
    TailWavePitchAmp = 0.04 + TailTest * 0.14;
    TailPhaseRate = T * 4.2;

    LeftLiftY = LeftLegTest * 0.86;
    RightLiftY = RightLegTest * 0.86;
    PelvisBobY = -0.20 - 0.16 * (LeftLegTest + RightLegTest);
    PelvisSwayX = (RightLegTest - LeftLegTest) * 0.20;
    PelvisRoll = (RightLegTest - LeftLegTest) * 0.08;
    TargetAnkleL = [Lk.AnkleRestL[0], Lk.AnkleRestL[1] - Math.min(0.03, Lms.FootSoleOffsetYL * 0.5) + LeftLiftY, Lk.AnkleRestL[2] + LeftLegTest * 0.42];
    TargetAnkleR = [Lk.AnkleRestR[0], Lk.AnkleRestR[1] - Math.min(0.03, Lms.FootSoleOffsetYR * 0.5) + RightLiftY, Lk.AnkleRestR[2] + RightLegTest * 0.42];
    LeftFootPitch = LeftLegTest * 0.48;
    RightFootPitch = RightLegTest * 0.48;
    ArmSwingL = ArmTest * (0.52 + 0.18 * Math.sin(T * 12));
    ArmSwingR = ArmTest * (0.52 - 0.18 * Math.sin(T * 12));
    ArmSplay = ArmTest * 0.22;
  } else {
    // "clip" — Museum Apex Showcase: fluid 5.2s symmetric figure-8 predatory alertness, heavy lung breath & tail S-wave
    const W8 = (T % 5.2) / 5.2;
    const Sway = Math.sin(W8 * Math.PI * 2.0);
    const Fig8 = Math.sin(W8 * Math.PI * 4.0);
    const Breath = Math.sin(T * 1.9);
    const Hiss = Math.pow(Math.max(0, Math.sin(W8 * Math.PI * 2.0 - 0.5)), 2);

    PelvisBobY = -0.20 + Fig8 * 0.08 + Breath * 0.035;
    PelvisSwayX = Sway * 0.17;
    PelvisSurgeZ = Fig8 * 0.07;
    PelvisRoll = Sway * 0.045;
    PelvisYaw = -Sway * 0.075;
    PelvisPitch = 0.03 + Fig8 * 0.035;

    SpineFlex = Breath * 0.045 + Fig8 * 0.035;
    ChestYaw = Sway * 0.125;
    ChestRoll = -Sway * 0.035;

    NeckPitch = -0.07 + Fig8 * 0.08;
    NeckYaw = Sway * 0.24;
    NeckRoll = Fig8 * 0.07;
    HeadPitch = 0.03 - Fig8 * 0.09;
    HeadYaw = Math.sin(W8 * Math.PI * 2.0 + 0.55) * 0.26;
    HeadRoll = Fig8 * 0.11;

    JawOpenDeltaRad = Clamp((0.08 + Hiss * 0.34 + Math.max(0, Breath) * 0.08) * JawBoost, -0.14, 0.60);
    TailWaveYawAmp = 0.16;
    TailWavePitchAmp = 0.06;
    TailPhaseRate = W8 * Math.PI * 2.0;

    ArmSwingL = Math.sin(T * 1.8) * 0.20 + Hiss * 0.15;
    ArmSwingR = -Math.sin(T * 1.8) * 0.20 + Hiss * 0.15;
    ArmSplay = Hiss * 0.10;

    TargetAnkleL = [Lk.AnkleRestL[0], Lk.AnkleRestL[1] - Math.min(0.03, Lms.FootSoleOffsetYL * 0.5), Lk.AnkleRestL[2]];
    TargetAnkleR = [Lk.AnkleRestR[0], Lk.AnkleRestR[1] - Math.min(0.03, Lms.FootSoleOffsetYR * 0.5), Lk.AnkleRestR[2]];
  }

  // First pass: evaluate parent-child base matrices & articulate torso, neck, skull, jaw, arms & 7-segment tail
  for (let I = 0; I < Nodes.length; I++) {
    const N = Nodes[I];
    TrsToMat4Out(Out.TmpMat, N.t, N.r, N.s);
    if (N.parent >= 0) MulMat4Out(W[I], W[N.parent], Out.TmpMat);
    else MulMat4Out(W[I], Asset.AlignMat, Out.TmpMat);

    if (I === B.Pelvis) {
      W[I][12] += PelvisSwayX;
      W[I][13] += PelvisBobY;
      W[I][14] += PelvisSurgeZ;
      RotateWorldAroundPivot(W[I], PelvisPitch, PelvisYaw, PelvisRoll);
    } else if (I === B.Spine1) {
      RotateWorldAroundPivot(W[I], SpineFlex * 0.42, ChestYaw * 0.34, ChestRoll * 0.45);
    } else if (I === B.Spine2) {
      RotateWorldAroundPivot(W[I], SpineFlex * 0.44, ChestYaw * 0.34, ChestRoll * 0.35);
    } else if (I === B.Chest) {
      RotateWorldAroundPivot(W[I], SpineFlex * 0.40, ChestYaw * 0.38, ChestRoll * 0.25);
    } else if (I === B.Neck1 || I === B.Neck2) {
      RotateWorldAroundPivot(W[I], NeckPitch * 0.5, NeckYaw * 0.5, NeckRoll * 0.5);
    } else if (I === B.Skull) {
      RotateWorldAroundPivot(W[I], 0, HeadYaw, 0);
      const CurFwd = TransformVec(W[I], Lms.SkullFwd);
      const CurSide = TransformVec(W[I], Lms.SkullSide);
      RotateWorldAroundAxis(W[I], CurSide, HeadPitch);
      RotateWorldAroundAxis(W[I], CurFwd, HeadRoll);
    } else if (I === B.Jaw) {
      const CurSkullSide = TransformVec(W[B.Skull], Lms.SkullSide);
      RotateWorldAroundAxis(W[I], CurSkullSide, JawOpenDeltaRad);
    } else if (
      I === B.Tail1 || I === B.Tail2 || I === B.Tail3 || I === B.Tail4 ||
      I === B.Tail5 || I === B.Tail6 || I === B.Tail7
    ) {
      const KIdx = I === B.Tail1 ? 1 : I === B.Tail2 ? 2 : I === B.Tail3 ? 3 : I === B.Tail4 ? 4 : I === B.Tail5 ? 5 : I === B.Tail6 ? 6 : 7;
      // Traveling S-wave + 2nd harmonic tail whip down caudal vertebrae!
      const WaveYaw =
        (Math.sin(TailPhaseRate - KIdx * 0.44) + 0.28 * Math.sin(TailPhaseRate * 2.0 - KIdx * 0.72)) *
        TailWaveYawAmp *
        (0.24 + KIdx * 0.115);
      const WavePitch =
        TailPitchBias * 0.18 +
        Math.cos(TailPhaseRate * 2.0 - KIdx * 0.46) * TailWavePitchAmp * (0.35 + KIdx * 0.10);
      RotateWorldAroundPivot(W[I], WavePitch, WaveYaw, 0);
    } else if (I === B.ArmL) {
      RotateWorldAroundPivot(W[I], ArmSwingL, 0, ArmSplay);
    } else if (I === B.ArmR) {
      RotateWorldAroundPivot(W[I], ArmSwingR, 0, -ArmSplay);
    }
  }

  // Second pass: Solve asymmetric per-leg 3D 2-Bone Analytical Inverse Kinematics (0.000 m ankle error!)
  const ApplyLegIK = (HipIdx, KneeIdx, FootIdx, ThighLen, ShinLen, ThighToKneeLoc, ShinToAnkleLoc, AnkleTarget, FootPitch) => {
    const HipPos = [W[HipIdx][12], W[HipIdx][13], W[HipIdx][14]];
    const CurThighVec = TransformVec(W[HipIdx], ThighToKneeLoc);
    const Ik = SolveTheropodKnee3D(ThighLen, ShinLen, HipPos, AnkleTarget);

    RotateVectorOnto(W[HipIdx], CurThighVec, [
      Ik.KneeTarget[0] - HipPos[0],
      Ik.KneeTarget[1] - HipPos[1],
      Ik.KneeTarget[2] - HipPos[2],
    ]);

    const Kn = Nodes[KneeIdx];
    TrsToMat4Out(Out.TmpMat, Kn.t, Kn.r, Kn.s);
    MulMat4Out(W[KneeIdx], W[HipIdx], Out.TmpMat);

    const ActualKnee = [W[KneeIdx][12], W[KneeIdx][13], W[KneeIdx][14]];
    const CurShinVec = TransformVec(W[KneeIdx], ShinToAnkleLoc);
    RotateVectorOnto(W[KneeIdx], CurShinVec, [
      AnkleTarget[0] - ActualKnee[0],
      AnkleTarget[1] - ActualKnee[1],
      AnkleTarget[2] - ActualKnee[2],
    ]);

    const Fn = Nodes[FootIdx];
    TrsToMat4Out(Out.TmpMat, Fn.t, Fn.r, Fn.s);
    MulMat4Out(W[FootIdx], W[KneeIdx], Out.TmpMat);
    const AnkleWorld = [W[FootIdx][12], W[FootIdx][13], W[FootIdx][14]];
    W[FootIdx][0] = 1; W[FootIdx][1] = 0; W[FootIdx][2] = 0; W[FootIdx][3] = 0;
    W[FootIdx][4] = 0; W[FootIdx][5] = Math.cos(FootPitch); W[FootIdx][6] = Math.sin(FootPitch); W[FootIdx][7] = 0;
    W[FootIdx][8] = 0; W[FootIdx][9] = -Math.sin(FootPitch); W[FootIdx][10] = Math.cos(FootPitch); W[FootIdx][11] = 0;
    W[FootIdx][12] = AnkleWorld[0];
    W[FootIdx][13] = AnkleWorld[1];
    W[FootIdx][14] = AnkleWorld[2];
    W[FootIdx][15] = 1;

    const ErrX = AnkleWorld[0] - AnkleTarget[0];
    const ErrY = AnkleWorld[1] - AnkleTarget[1];
    const ErrZ = AnkleWorld[2] - AnkleTarget[2];
    return { KneeFlexRad: Ik.KneeFlexRad, AnkleErrM: Math.hypot(ErrX, ErrY, ErrZ) };
  };

  const ResL = ApplyLegIK(
    B.HipL, B.KneeL, B.FootL,
    Lk.ThighLenL, Lk.ShinLenL, Lk.ThighToKneeLocalL, Lk.ShinToAnkleLocalL,
    TargetAnkleL, LeftFootPitch,
  );
  const ResR = ApplyLegIK(
    B.HipR, B.KneeR, B.FootR,
    Lk.ThighLenR, Lk.ShinLenR, Lk.ThighToKneeLocalR, Lk.ShinToAnkleLocalR,
    TargetAnkleR, RightFootPitch,
  );
  Out.Telemetry.AnkleErrorMaxM = Math.max(ResL.AnkleErrM, ResR.AnkleErrM);

  const SkinNodes = Asset.SkinNodes;
  const Ibms = Asset.Ibms;
  const Rows = Out.SkinBoneRows;
  for (let J = 0; J < Asset.JointCount; J++) {
    const Wm = W[SkinNodes[J]];
    const Off = J * 16;
    for (let C = 0; C < 4; C++) {
      const I0 = Ibms[Off + C * 4];
      const I1 = Ibms[Off + C * 4 + 1];
      const I2 = Ibms[Off + C * 4 + 2];
      const I3 = Ibms[Off + C * 4 + 3];
      Out.TmpMat[C * 4] = Wm[0] * I0 + Wm[4] * I1 + Wm[8] * I2 + Wm[12] * I3;
      Out.TmpMat[C * 4 + 1] = Wm[1] * I0 + Wm[5] * I1 + Wm[9] * I2 + Wm[13] * I3;
      Out.TmpMat[C * 4 + 2] = Wm[2] * I0 + Wm[6] * I1 + Wm[10] * I2 + Wm[14] * I3;
    }
    const ROff = J * 12;
    Rows[ROff] = Out.TmpMat[0]; Rows[ROff + 1] = Out.TmpMat[4]; Rows[ROff + 2] = Out.TmpMat[8]; Rows[ROff + 3] = Out.TmpMat[12];
    Rows[ROff + 4] = Out.TmpMat[1]; Rows[ROff + 5] = Out.TmpMat[5]; Rows[ROff + 6] = Out.TmpMat[9]; Rows[ROff + 7] = Out.TmpMat[13];
    Rows[ROff + 8] = Out.TmpMat[2]; Rows[ROff + 9] = Out.TmpMat[6]; Rows[ROff + 10] = Out.TmpMat[10]; Rows[ROff + 11] = Out.TmpMat[14];
  }

  const PeakLift = Math.max(LeftLiftY, RightLiftY);
  const RestOpenDeg = 10.0;
  const EffJawDeg = Clamp(RestOpenDeg + JawOpenDeltaRad / DEG2RAD, 0.0, 52.0);
  Out.Telemetry.Mode = Mode;
  Out.Telemetry.CyclePhase = Phase / (Math.PI * 2);
  Out.Telemetry.JawAngleDeg = Math.round(EffJawDeg * 10) / 10;
  Out.Telemetry.LeftLegLiftM = Math.round(LeftLiftY * 100) / 100;
  Out.Telemetry.RightLegLiftM = Math.round(RightLiftY * 100) / 100;
  Out.Telemetry.SystemPressureBar = Math.round(
    Clamp(222 + PeakLift * 42 + Math.sin(Phase * 2) * 16 + Math.max(0, JawOpenDeltaRad) * 34, 175, 318),
  );
  Out.Telemetry.KneeFlexDegL = Math.round((ResL.KneeFlexRad / DEG2RAD) * 10) / 10;
  Out.Telemetry.KneeFlexDegR = Math.round((ResR.KneeFlexRad / DEG2RAD) * 10) / 10;

  return Out;
}

// Pre-allocated fast dynamic triangle writer (98,304 verts max for rich multi-gauge actuators, buses & micro-wires)
export function CreateTRexHydraulicsWorkspace(MaxVerts = 98304) {
  return {
    Buffer: new Float32Array(MaxVerts * 8),
    MaxVerts,
    VertexCount: 0,
    TriangleCount: 0,
  };
}

function PushTri(Buf, VIdx, P0, P1, P2, N0, N1, N2, Mat, U0, U1, U2) {
  let O = VIdx * 8;
  Buf[O] = P0[0]; Buf[O + 1] = P0[1]; Buf[O + 2] = P0[2];
  Buf[O + 3] = N0[0]; Buf[O + 4] = N0[1]; Buf[O + 5] = N0[2];
  Buf[O + 6] = Mat; Buf[O + 7] = U0;
  O += 8;
  Buf[O] = P1[0]; Buf[O + 1] = P1[1]; Buf[O + 2] = P1[2];
  Buf[O + 3] = N1[0]; Buf[O + 4] = N1[1]; Buf[O + 5] = N1[2];
  Buf[O + 6] = Mat; Buf[O + 7] = U1;
  O += 8;
  Buf[O] = P2[0]; Buf[O + 1] = P2[1]; Buf[O + 2] = P2[2];
  Buf[O + 3] = N2[0]; Buf[O + 4] = N2[1]; Buf[O + 5] = N2[2];
  Buf[O + 6] = Mat; Buf[O + 7] = U2;
  return VIdx + 3;
}

function OrthonormalBasis(Dir) {
  const Up = Math.abs(Dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const Ux = Up[1] * Dir[2] - Up[2] * Dir[1];
  const Uy = Up[2] * Dir[0] - Up[0] * Dir[2];
  const Uz = Up[0] * Dir[1] - Up[1] * Dir[0];
  const Ul = Math.hypot(Ux, Uy, Uz) || 1;
  const Rx = Ux / Ul, Ry = Uy / Ul, Rz = Uz / Ul;
  const Fx = Dir[1] * Rz - Dir[2] * Ry;
  const Fy = Dir[2] * Rx - Dir[0] * Rz;
  const Fz = Dir[0] * Ry - Dir[1] * Rx;
  return [[Rx, Ry, Rz], [Fx, Fy, Fz]];
}

function AppendTube(Ws, A, B, RadA, RadB, Segs, Mat, UVal = 0.5, CapEnds = false) {
  const Dx = B[0] - A[0], Dy = B[1] - A[1], Dz = B[2] - A[2];
  const Len = Math.hypot(Dx, Dy, Dz);
  if (Len < 1e-4 || Ws.VertexCount + Segs * 6 + 24 >= Ws.MaxVerts) return;
  const Dir = [Dx / Len, Dy / Len, Dz / Len];
  const [R, F] = OrthonormalBasis(Dir);

  let V = Ws.VertexCount;
  const Buf = Ws.Buffer;
  for (let S = 0; S < Segs; S++) {
    const A0 = (S / Segs) * Math.PI * 2;
    const A1 = ((S + 1) / Segs) * Math.PI * 2;
    const C0 = Math.cos(A0), S0 = Math.sin(A0);
    const C1 = Math.cos(A1), S1 = Math.sin(A1);
    const N0 = [R[0] * C0 + F[0] * S0, R[1] * C0 + F[1] * S0, R[2] * C0 + F[2] * S0];
    const N1 = [R[0] * C1 + F[0] * S1, R[1] * C1 + F[1] * S1, R[2] * C1 + F[2] * S1];
    const P00 = [A[0] + N0[0] * RadA, A[1] + N0[1] * RadA, A[2] + N0[2] * RadA];
    const P01 = [A[0] + N1[0] * RadA, A[1] + N1[1] * RadA, A[2] + N1[2] * RadA];
    const P10 = [B[0] + N0[0] * RadB, B[1] + N0[1] * RadB, B[2] + N0[2] * RadB];
    const P11 = [B[0] + N1[0] * RadB, B[1] + N1[1] * RadB, B[2] + N1[2] * RadB];
    V = PushTri(Buf, V, P00, P10, P11, N0, N0, N1, Mat, UVal, UVal, UVal);
    V = PushTri(Buf, V, P00, P11, P01, N0, N1, N1, Mat, UVal, UVal, UVal);
    if (CapEnds) {
      const NdA = [-Dir[0], -Dir[1], -Dir[2]];
      V = PushTri(Buf, V, A, P01, P00, NdA, NdA, NdA, Mat, UVal, UVal, UVal);
      V = PushTri(Buf, V, B, P10, P11, Dir, Dir, Dir, Mat, UVal, UVal, UVal);
    }
  }
  Ws.VertexCount = V;
}

// Telescoping multi-colored Hydraulic Actuator Cylinder:
//  - Main barrel colored by `BarrelMat` (custom `ActuatorHex` OR Signal Crimson secondary sleeve)
//  - High-Vis Hazard Gold pressure gland collars (`Mat 36, U=0.92`)
//  - Mirror Chrome telescoping piston rod (`Mat 9`) + CNC Brass clevis mounts (`Mat 37`)
function AppendHydraulicActuator(Ws, A, B, BarrelRad, RodRad, Scale = 1.0, BarrelMat = MAT_TREX_WIRE_BARREL) {
  const Dx = B[0] - A[0], Dy = B[1] - A[1], Dz = B[2] - A[2];
  const Dist = Math.hypot(Dx, Dy, Dz);
  if (Dist < 0.08) return;
  const Ux = Dx / Dist, Uy = Dy / Dist, Uz = Dz / Dist;
  const Br = BarrelRad * Scale;
  const Rr = RodRad * Scale;
  const BarrelLen = Math.min(Dist * 0.56, Math.max(0.22, Dist * 0.52));

  const BarrelEnd = [A[0] + Ux * BarrelLen, A[1] + Uy * BarrelLen, A[2] + Uz * BarrelLen];
  const CollarA0 = [A[0] + Ux * 0.04, A[1] + Uy * 0.04, A[2] + Uz * 0.04];
  const CollarA1 = [A[0] + Ux * 0.11, A[1] + Uy * 0.11, A[2] + Uz * 0.11];
  const CollarB0 = [BarrelEnd[0] - Ux * 0.08, BarrelEnd[1] - Uy * 0.08, BarrelEnd[2] - Uz * 0.08];

  AppendTube(Ws, A, BarrelEnd, Br, Br, 8, BarrelMat, 0.55, true);
  // Contrasting Gold Hazard gland rings at both ends of every cylinder barrel!
  AppendTube(Ws, CollarA0, CollarA1, Br * 1.20, Br * 1.20, 8, MAT_TREX_WIRE_BARREL, 0.92, true);
  AppendTube(Ws, CollarB0, BarrelEnd, Br * 1.22, Br * 1.22, 8, MAT_TREX_WIRE_BARREL, 0.92, true);
  AppendTube(Ws, [A[0] + Ux * (BarrelLen * 0.72), A[1] + Uy * (BarrelLen * 0.72), A[2] + Uz * (BarrelLen * 0.72)], B, Rr, Rr, 8, MAT_CHROME, 0.5, true);
  AppendTube(Ws, [A[0] - Ux * 0.02, A[1] - Uy * 0.02, A[2] - Uz * 0.02], [A[0] + Ux * 0.05, A[1] + Uy * 0.05, A[2] + Uz * 0.05], Br * 1.28, Br * 1.28, 6, MAT_TREX_BRASS, 0.5, true);
  AppendTube(Ws, [B[0] - Ux * 0.05, B[1] - Uy * 0.05, B[2] - Uz * 0.05], [B[0] + Ux * 0.02, B[1] + Uy * 0.02, B[2] + Uz * 0.02], Rr * 1.65, Rr * 1.65, 6, MAT_TREX_BRASS, 0.5, true);
}

// Draped gravity-sagged catenary conduit / hose in thick or medium braided color jackets
function AppendCatenaryWire(Ws, A, B, Sag, Rad, Segs = 6, Mat = MAT_TREX_GOLD_HOSE, UVal = 0.5, SideSegs = 5) {
  let Prev = A;
  for (let S = 1; S <= Segs; S++) {
    const T = S / Segs;
    const Drop = Math.sin(Math.PI * T) * Sag;
    const Cur = [
      Lerp(A[0], B[0], T),
      Lerp(A[1], B[1], T) - Drop,
      Lerp(A[2], B[2], T),
    ];
    AppendTube(Ws, Prev, Cur, Rad, Rad, SideSegs, Mat, UVal, false);
    Prev = Cur;
  }
}

// Dual-Tone CNC Machined Joint Gimbal Collar & Bronze Rotary Bearing Ring at an animated bone pivot
function AppendJointGimbal(Ws, BoneWorldMat, Radius, Width, Axis = [1, 0, 0], AccentMat = MAT_TREX_WIRE_BARREL) {
  const Cx = BoneWorldMat[12], Cy = BoneWorldMat[13], Cz = BoneWorldMat[14];
  const Al = Math.hypot(Axis[0], Axis[1], Axis[2]) || 1;
  const Ax = Axis[0] / Al, Ay = Axis[1] / Al, Az = Axis[2] / Al;
  const P0 = [Cx - Ax * Width * 0.5, Cy - Ay * Width * 0.5, Cz - Az * Width * 0.5];
  const P1 = [Cx + Ax * Width * 0.5, Cy + Ay * Width * 0.5, Cz + Az * Width * 0.5];
  const B0 = [Cx - Ax * Width * 0.36, Cy - Ay * Width * 0.36, Cz - Az * Width * 0.36];
  const B1 = [Cx + Ax * Width * 0.36, Cy + Ay * Width * 0.36, Cz + Az * Width * 0.36];
  AppendTube(Ws, P0, P1, Radius * 0.62, Radius * 0.62, 10, MAT_DARK_METAL, 0.5, true);
  AppendTube(Ws, B0, B1, Radius, Radius, 10, MAT_TREX_BRASS, 0.5, true);
  AppendTube(
    Ws,
    [Cx - Ax * Width * 0.14, Cy - Ay * Width * 0.14, Cz - Az * Width * 0.14],
    [Cx + Ax * Width * 0.14, Cy + Ay * Width * 0.14, Cz + Az * Width * 0.14],
    Radius * 1.18, Radius * 1.18, 10, AccentMat, 0.55, true,
  );
}

// Build complete live animated multi-colored hydraulic pistons, CNC gimbals, and layered thick/medium/thin colored wires!
export function BuildTRexHydraulicsMesh(Asset, Pose, Options = {}, Workspace = null) {
  let Opts = Options || {};
  let Ws = Workspace;
  if (Opts && Opts.Buffer instanceof Float32Array) {
    Ws = Opts;
    Opts = Workspace && !Workspace.Buffer ? Workspace : {};
  }
  Ws = Ws || CreateTRexHydraulicsWorkspace(98304);
  Ws.VertexCount = 0;

  const ShowHyd = Opts.ShowHydraulics !== false;
  const ShowWires = Opts.ShowWires !== false;
  const HScale = Clamp(Number(Opts.HydraulicsScale ?? Opts.HydraulicScale ?? 1.0), 0.35, 1.8);
  const W = Pose.BoneWorlds;
  const B = Asset.Bones;
  const Lms = Asset.Landmarks;
  const Lk = Asset.LegKinematics;
  const Pt = (Idx, Local = [0, 0, 0]) => TransformPoint(W[Idx], Local);
  const Dorsal = (Name, SideX = 0, Fallback = [0, 0.25, 0]) => {
    const Off = Lms.DorsalOffsets[Name] || Fallback;
    return [Off[0] + SideX, Off[1], Off[2]];
  };
  const LiveSkullSide = TransformVec(W[B.Skull], Lms.SkullSide);

  if (ShowHyd) {
    // --- 1) Multi-Color Pelvic Hydraulic Power Unit (HPU) + Twin Cobalt Accumulators + Crimson Regulators ---
    const PelvisTop = Pt(B.Pelvis, [0, 0.08, -0.15]);
    const PelvisLow = Pt(B.Pelvis, [0, -0.18, 0.12]);
    AppendTube(Ws, PelvisTop, PelvisLow, 0.13 * HScale, 0.11 * HScale, 8, MAT_DARK_METAL, 0.5, true);
    for (const Sx of [-1, 1]) {
      const C0 = Pt(B.Pelvis, [Sx * 0.24, 0.08, -0.15]);
      const C1 = Pt(B.Tail1, [Sx * 0.22, 0.05, -0.28]);
      AppendTube(Ws, C0, C1, 0.062 * HScale, 0.062 * HScale, 8, MAT_TREX_WIRE_BARREL, 0.55, true);
      // Anodized Crimson Pressure Regulator Cartridge & Brass cap right beside Accumulator!
      const R0 = Pt(B.Pelvis, [Sx * 0.18, -0.02, -0.02]);
      const R1 = Pt(B.Pelvis, [Sx * 0.18, -0.02, -0.26]);
      AppendTube(Ws, R0, R1, 0.040 * HScale, 0.040 * HScale, 8, MAT_TREX_CRIMSON, 0.85, true);
      AppendTube(Ws, R0, [R0[0], R0[1], R0[2] + 0.04], 0.046 * HScale, 0.046 * HScale, 6, MAT_TREX_BRASS, 0.5, true);
    }

    // --- 2) 16 Colour-Coded Telescoping Hydraulic Actuator Cylinders ---
    for (const Side of [-1, 1]) {
      const Hip = Side > 0 ? B.HipL : B.HipR;
      const Knee = Side > 0 ? B.KneeL : B.KneeR;
      const Foot = Side > 0 ? B.FootL : B.FootR;
      const Arm = Side > 0 ? B.ArmL : B.ArmR;
      const Cheek = Side > 0 ? Lms.SkullCheekL : Lms.SkullCheekR;
      const Coronoid = Side > 0 ? Lms.JawCoronoidL : Lms.JawCoronoidR;
      const ThighLoc = Side > 0 ? Lk.ThighToKneeLocalL : Lk.ThighToKneeLocalR;
      const ShinLoc = Side > 0 ? Lk.ShinToAnkleLocalL : Lk.ShinToAnkleLocalR;

      // Primary Limb Actuators (customizable ActuatorHex + Hazard Gold gland collars!)
      AppendHydraulicActuator(
        Ws,
        Pt(B.Pelvis, [Side * 0.30, 0.10, 0.48]),
        Pt(Hip, [ThighLoc[0] * 0.55 + Side * 0.05, ThighLoc[1] * 0.55 + 0.05, ThighLoc[2] * 0.55 + 0.11]),
        0.046, 0.025, HScale, MAT_TREX_WIRE_BARREL,
      );
      AppendHydraulicActuator(
        Ws,
        Pt(B.Tail2, [Side * 0.22, -0.02, 0.0]),
        Pt(Hip, [ThighLoc[0] * 0.42 + Side * 0.06, ThighLoc[1] * 0.42 - 0.03, ThighLoc[2] * 0.42 - 0.11]),
        0.052, 0.029, HScale, MAT_TREX_WIRE_BARREL,
      );
      AppendHydraulicActuator(
        Ws,
        Pt(Hip, [ThighLoc[0] * 0.58 + Side * 0.05, ThighLoc[1] * 0.58 + 0.05, ThighLoc[2] * 0.58 + 0.11]),
        Pt(Knee, [ShinLoc[0] * 0.48 + Side * 0.05, ShinLoc[1] * 0.48 + 0.04, ShinLoc[2] * 0.48 + 0.11]),
        0.044, 0.024, HScale, MAT_TREX_WIRE_BARREL,
      );
      AppendHydraulicActuator(
        Ws,
        Pt(Knee, [ShinLoc[0] * 0.52 + Side * 0.05, ShinLoc[1] * 0.52 - 0.02, ShinLoc[2] * 0.52 - 0.11]),
        Pt(Foot, [Side * 0.05, 0.05, -0.14]),
        0.040, 0.021, HScale, MAT_TREX_WIRE_BARREL,
      );

      // Secondary Cranial / Cervical / Dorsal / Arm Precision Cylinders (Signal Crimson High-Pressure Sleeves + Gold Collars!)
      const CheekIn = [Cheek[0] * 0.88, Math.max(Cheek[1] + 0.14, -0.16), Cheek[2] * 0.88];
      const CoronoidIn = [Coronoid[0] * 0.90, Math.min(Coronoid[1], -0.30), Coronoid[2] * 0.90];
      AppendHydraulicActuator(
        Ws,
        Pt(B.Skull, CheekIn),
        Pt(B.Jaw, CoronoidIn),
        0.029, 0.015, HScale, MAT_TREX_CRIMSON,
      );
      AppendHydraulicActuator(
        Ws,
        Pt(B.Chest, [Side * 0.25, 0.12, 0.16]),
        Pt(B.Skull, [Lms.SkullSide[0] * Side * 0.22, -0.14, Lms.SkullSide[2] * Side * 0.22]),
        0.038, 0.020, HScale, MAT_TREX_CRIMSON,
      );
      AppendHydraulicActuator(
        Ws,
        Pt(B.Pelvis, [Side * 0.28, 0.22, 0.26]),
        Pt(B.Chest, [Side * 0.28, 0.16, -0.14]),
        0.040, 0.022, HScale, MAT_TREX_WIRE_BARREL,
      );
      const ArmEnd = Side > 0 ? [-0.01, -0.34, 0.08] : [0.04, -0.40, 0.16];
      AppendHydraulicActuator(
        Ws,
        Pt(Arm, [Side * 0.02, -0.02, 0.02]),
        Pt(Arm, ArmEnd),
        0.021, 0.011, HScale, MAT_TREX_CRIMSON,
      );
    }

    // --- 3) 12 Dual-Tone CNC Brass / Cobalt / Crimson Joint Gimbal Bearings ---
    AppendJointGimbal(Ws, W[B.HipL], 0.12 * HScale, 0.22 * HScale, [1, 0, 0], MAT_TREX_WIRE_BARREL);
    AppendJointGimbal(Ws, W[B.HipR], 0.12 * HScale, 0.22 * HScale, [1, 0, 0], MAT_TREX_WIRE_BARREL);
    AppendJointGimbal(Ws, W[B.KneeL], 0.10 * HScale, 0.20 * HScale, [1, 0, 0], MAT_TREX_WIRE_BARREL);
    AppendJointGimbal(Ws, W[B.KneeR], 0.10 * HScale, 0.20 * HScale, [1, 0, 0], MAT_TREX_WIRE_BARREL);
    AppendJointGimbal(Ws, W[B.FootL], 0.09 * HScale, 0.17 * HScale, [1, 0, 0], MAT_TREX_WIRE_BARREL);
    AppendJointGimbal(Ws, W[B.FootR], 0.09 * HScale, 0.17 * HScale, [1, 0, 0], MAT_TREX_WIRE_BARREL);
    for (const Side of [-1, 1]) {
      const JawPinPos = Pt(B.Jaw, [Lms.SkullSide[0] * Side * 0.34, 0.0, Lms.SkullSide[2] * Side * 0.34]);
      const PinMat = new Float32Array(16);
      PinMat[12] = JawPinPos[0]; PinMat[13] = JawPinPos[1]; PinMat[14] = JawPinPos[2];
      AppendJointGimbal(Ws, PinMat, 0.075 * HScale, 0.10 * HScale, LiveSkullSide, MAT_TREX_CRIMSON);
    }
    AppendJointGimbal(Ws, W[B.ArmL], 0.055 * HScale, 0.12 * HScale, [1, 0, 0], MAT_TREX_CRIMSON);
    AppendJointGimbal(Ws, W[B.ArmR], 0.055 * HScale, 0.12 * HScale, [1, 0, 0], MAT_TREX_CRIMSON);
    AppendJointGimbal(Ws, W[B.Tail2], 0.095 * HScale, 0.22 * HScale, [1, 0, 0], MAT_TREX_WIRE_BARREL);
    AppendJointGimbal(Ws, W[B.Tail4], 0.072 * HScale, 0.18 * HScale, [1, 0, 0], MAT_TREX_WIRE_BARREL);

    // --- 4) 12 Color-Coded Braided Gold & Signal-Orange Catenary Hydraulic Feed Hoses ---
    const ManifoldL = Pt(B.Pelvis, [0.22, -0.08, 0.0]);
    const ManifoldR = Pt(B.Pelvis, [-0.22, -0.08, 0.0]);
    AppendCatenaryWire(Ws, ManifoldL, Pt(B.HipL, [Lk.ThighToKneeLocalL[0] * 0.5, Lk.ThighToKneeLocalL[1] * 0.5, Lk.ThighToKneeLocalL[2] * 0.5 + 0.08]), 0.24, 0.017 * HScale, 6, MAT_TREX_GOLD_HOSE, 0.5, 6);
    AppendCatenaryWire(Ws, ManifoldR, Pt(B.HipR, [Lk.ThighToKneeLocalR[0] * 0.5, Lk.ThighToKneeLocalR[1] * 0.5, Lk.ThighToKneeLocalR[2] * 0.5 + 0.08]), 0.24, 0.017 * HScale, 6, MAT_TREX_GOLD_HOSE, 0.5, 6);
    AppendCatenaryWire(Ws, Pt(B.HipL, [Lk.ThighToKneeLocalL[0] * 0.6, Lk.ThighToKneeLocalL[1] * 0.6, Lk.ThighToKneeLocalL[2] * 0.6]), Pt(B.KneeL, [Lk.ShinToAnkleLocalL[0] * 0.5, Lk.ShinToAnkleLocalL[1] * 0.5, Lk.ShinToAnkleLocalL[2] * 0.5]), 0.25, 0.015 * HScale, 6, MAT_TREX_ORANGE_BUS, 0.5, 6);
    AppendCatenaryWire(Ws, Pt(B.HipR, [Lk.ThighToKneeLocalR[0] * 0.6, Lk.ThighToKneeLocalR[1] * 0.6, Lk.ThighToKneeLocalR[2] * 0.6]), Pt(B.KneeR, [Lk.ShinToAnkleLocalR[0] * 0.5, Lk.ShinToAnkleLocalR[1] * 0.5, Lk.ShinToAnkleLocalR[2] * 0.5]), 0.25, 0.015 * HScale, 6, MAT_TREX_ORANGE_BUS, 0.5, 6);
    AppendCatenaryWire(Ws, Pt(B.KneeL, [Lk.ShinToAnkleLocalL[0] * 0.55, Lk.ShinToAnkleLocalL[1] * 0.55, Lk.ShinToAnkleLocalL[2] * 0.55]), Pt(B.FootL, [0.05, 0.05, -0.12]), 0.18, 0.014 * HScale, 5, MAT_TREX_GOLD_HOSE, 0.5, 5);
    AppendCatenaryWire(Ws, Pt(B.KneeR, [Lk.ShinToAnkleLocalR[0] * 0.55, Lk.ShinToAnkleLocalR[1] * 0.55, Lk.ShinToAnkleLocalR[2] * 0.55]), Pt(B.FootR, [-0.05, 0.05, -0.12]), 0.18, 0.014 * HScale, 5, MAT_TREX_GOLD_HOSE, 0.5, 5);
    AppendCatenaryWire(Ws, ManifoldL, Pt(B.Tail2, [0.18, 0.02, 0.0]), 0.22, 0.016 * HScale, 5, MAT_TREX_GOLD_HOSE, 0.5, 5);
    AppendCatenaryWire(Ws, ManifoldR, Pt(B.Tail2, [-0.18, 0.02, 0.0]), 0.22, 0.016 * HScale, 5, MAT_TREX_GOLD_HOSE, 0.5, 5);
    AppendCatenaryWire(Ws, ManifoldL, Pt(B.Chest, [0.28, 0.0, 0.0]), 0.28, 0.017 * HScale, 6, MAT_TREX_ORANGE_BUS, 0.5, 6);
    AppendCatenaryWire(Ws, ManifoldR, Pt(B.Chest, [-0.28, 0.0, 0.0]), 0.28, 0.017 * HScale, 6, MAT_TREX_ORANGE_BUS, 0.5, 6);
    AppendCatenaryWire(Ws, Pt(B.Chest, [0.24, 0.12, 0.14]), Pt(B.Skull, Lms.SkullCheekL), 0.22, 0.014 * HScale, 5, MAT_TREX_GOLD_HOSE, 0.5, 5);
    AppendCatenaryWire(Ws, Pt(B.Chest, [-0.24, 0.12, 0.14]), Pt(B.Skull, Lms.SkullCheekR), 0.22, 0.014 * HScale, 5, MAT_TREX_GOLD_HOSE, 0.5, 5);
  }

  if (ShowWires) {
    // --- 5) LAYERED THICK, MEDIUM & THIN COLOUR-CODED POWER & MICRO-TENDON WIRES ---
    const DorsalPoints = (Side) => [
      Pt(B.Skull, Dorsal("Skull", Side * 0.09)),
      Pt(B.Neck2, Dorsal("Neck2", Side * 0.09)),
      Pt(B.Neck1, Dorsal("Neck1", Side * 0.09)),
      Pt(B.Chest, Dorsal("Chest", Side * 0.10)),
      Pt(B.Spine2, Dorsal("Spine2", Side * 0.10)),
      Pt(B.Spine1, Dorsal("Spine1", Side * 0.10)),
      Pt(B.Pelvis, Dorsal("Pelvis", Side * 0.10)),
      Pt(B.Tail1, Dorsal("Tail1", Side * 0.09)),
      Pt(B.Tail2, Dorsal("Tail2", Side * 0.08)),
      Pt(B.Tail3, Dorsal("Tail3", Side * 0.06)),
      Pt(B.Tail4, Dorsal("Tail4", Side * 0.05)),
      Pt(B.Tail5, Dorsal("Tail5", Side * 0.04)),
      Pt(B.Tail6, Dorsal("Tail6", Side * 0.03)),
      Pt(B.Tail7, Dorsal("Tail7", Side * 0.025)),
    ];

    // A) THICK HV SIGNAL-ORANGE ARMORED TRUNK BUSES (radius 0.024..0.028 m = ~5.2 cm diameter!)
    for (const Side of [-1, 1]) {
      const Hip = Side > 0 ? B.HipL : B.HipR;
      const Knee = Side > 0 ? B.KneeL : B.KneeR;
      const Foot = Side > 0 ? B.FootL : B.FootR;
      const ThighLoc = Side > 0 ? Lk.ThighToKneeLocalL : Lk.ThighToKneeLocalR;
      const ShinLoc = Side > 0 ? Lk.ShinToAnkleLocalL : Lk.ShinToAnkleLocalR;

      // Thick Heavy HV Trunk along Ventral Spine / Rib Keel -> Pelvis -> Tail Base
      AppendCatenaryWire(
        Ws,
        Pt(B.Pelvis, [Side * 0.18, -0.18, 0.15]),
        Pt(B.Spine2, [Side * 0.24, -0.22, 0.0]),
        0.14, 0.026 * HScale, 5, MAT_TREX_ORANGE_BUS, 0.5, 6,
      );
      AppendCatenaryWire(
        Ws,
        Pt(B.Spine2, [Side * 0.24, -0.22, 0.0]),
        Pt(B.Neck1, [Side * 0.16, -0.16, 0.05]),
        0.10, 0.023 * HScale, 5, MAT_TREX_ORANGE_BUS, 0.5, 6,
      );
      // Thick Armored Femoral Servo Bus (Pelvis HPU -> Outer Knee Power Junction)
      AppendCatenaryWire(
        Ws,
        Pt(B.Pelvis, [Side * 0.30, -0.04, -0.06]),
        Pt(Knee, [Side * 0.14, 0.05, 0.02]),
        0.16, 0.024 * HScale, 5, MAT_TREX_ORANGE_BUS, 0.5, 6,
      );
      // Thick Tail Caudal Main Conduit (Pelvis -> Tail3)
      AppendCatenaryWire(
        Ws,
        Pt(B.Pelvis, [Side * 0.20, -0.10, -0.14]),
        Pt(B.Tail3, [Side * 0.12, -0.06, 0.0]),
        0.12, 0.022 * HScale, 4, MAT_TREX_GOLD_HOSE, 0.5, 6,
      );

      // B) MEDIUM CYBER-CYAN TELEMETRY & NEURAL SPINE BUS (radius 0.013..0.015 m = ~2.8 cm)
      const SpinePts = DorsalPoints(Side);
      for (let K = 0; K < SpinePts.length - 1; K++) {
        const SegR = Lerp(0.015, 0.008, K / (SpinePts.length - 1)) * HScale;
        AppendTube(Ws, SpinePts[K], SpinePts[K + 1], SegR, SegR * 0.96, 6, MAT_TREX_CYAN_BUS, 0.5, false);
      }
      // Medium Cyan Femur-Pelvis & Cervical Side Buses
      AppendTube(Ws, Pt(B.Pelvis, [Side * 0.34, 0.05, 0.10]), Pt(Hip, [ThighLoc[0] * 0.65, ThighLoc[1] * 0.65, ThighLoc[2] * 0.65]), 0.013 * HScale, 0.013 * HScale, 5, MAT_TREX_CYAN_BUS, 0.5, false);
      AppendCatenaryWire(Ws, Pt(B.Chest, [Side * 0.28, 0.06, 0.22]), Pt(B.Skull, [Lms.SkullSide[0] * Side * 0.26, -0.08, Lms.SkullSide[2] * Side * 0.26]), 0.14, 0.013 * HScale, 4, MAT_TREX_CYAN_BUS, 0.5, 5);

      // C) THIN FINE SENSOR & MICRO-TENDON WIRES (radius 0.005..0.0075 m = ~1.1 cm delicate steel/crimson/cyan filaments!)
      const Cheek = Side > 0 ? Lms.SkullCheekL : Lms.SkullCheekR;
      const Coronoid = Side > 0 ? Lms.JawCoronoidL : Lms.JawCoronoidR;
      const InstepBase = Side > 0 ? [-0.02, -0.76, 0.70] : [0.01, -0.74, 0.46];

      // Thin Gleaming Chrome Achilles & Tibial Twin Micro-Tendons
      AppendTube(Ws, Pt(Hip, [Side * 0.10, -0.04, -0.12]), Pt(Knee, [Side * 0.09, 0.03, -0.12]), 0.007 * HScale, 0.007 * HScale, 5, MAT_CHROME, 0.5, false);
      AppendTube(Ws, Pt(Knee, [Side * 0.09, 0.03, -0.12]), Pt(Foot, [Side * 0.07, 0.04, -0.14]), 0.0065 * HScale, 0.0065 * HScale, 5, MAT_CHROME, 0.5, false);
      // Thin Crimson Companion High-Tension Sensor Lead along Tibia
      AppendTube(Ws, Pt(Knee, [ShinLoc[0] * 0.25 + Side * 0.08, ShinLoc[1] * 0.25, ShinLoc[2] * 0.25 + 0.08]), Pt(Foot, [Side * 0.06, 0.02, 0.06]), 0.006 * HScale, 0.006 * HScale, 5, MAT_TREX_CRIMSON, 0.2, false);

      // Thin 3-Digit Fanning Toe-Claw Micro-Wires (Cyan + Crimson + Chrome fanned forward onto medial/center/lateral digits!)
      for (const [SpreadX, WMat] of [
        [-0.08, MAT_TREX_CRIMSON],
        [0.0, MAT_TREX_CYAN_BUS],
        [0.08, MAT_CHROME],
      ]) {
        AppendTube(
          Ws,
          Pt(Foot, [Side * 0.03, -0.10, 0.04]),
          Pt(Foot, [InstepBase[0] + SpreadX, InstepBase[1], InstepBase[2]]),
          0.0055 * HScale, 0.005 * HScale, 4, WMat, 0.2, false,
        );
      }

      // Thin 3-Strand Costal Ribcage Cross-Lacing Crimson Sensor Wires (stitching thoracic ribs!)
      AppendTube(Ws, Pt(B.Spine1, [Side * 0.34, -0.16, 0.04]), Pt(B.Chest, [Side * 0.40, -0.22, -0.02]), 0.006 * HScale, 0.006 * HScale, 4, MAT_TREX_CRIMSON, 0.2, false);
      AppendTube(Ws, Pt(B.Spine2, [Side * 0.36, -0.28, 0.0]), Pt(B.Chest, [Side * 0.32, -0.36, 0.14]), 0.0055 * HScale, 0.0055 * HScale, 4, MAT_TREX_CYAN_BUS, 0.5, false);
      AppendTube(Ws, Pt(B.Spine1, [Side * 0.32, -0.34, 0.12]), Pt(B.Spine2, [Side * 0.36, -0.12, -0.06]), 0.0055 * HScale, 0.0055 * HScale, 4, MAT_TREX_CRIMSON, 0.2, false);

      // Thin Jaw Temporalis Strain-Gauge Wires & Neck Crimson Sensor Leads
      AppendTube(Ws, Pt(B.Skull, [Cheek[0] * 0.88, Cheek[1] + 0.08, Cheek[2] * 0.88]), Pt(B.Jaw, [Coronoid[0] * 0.90, Coronoid[1], Coronoid[2] * 0.90]), 0.0055 * HScale, 0.0055 * HScale, 5, MAT_CHROME, 0.5, false);
      AppendTube(Ws, Pt(B.Skull, [Cheek[0] * 0.82, Cheek[1] + 0.16, Cheek[2] * 0.82]), Pt(B.Jaw, [Coronoid[0] * 0.88, Coronoid[1] - 0.06, Coronoid[2] * 0.88]), 0.005 * HScale, 0.005 * HScale, 4, MAT_TREX_CRIMSON, 0.2, false);
      AppendTube(Ws, Pt(B.Neck1, [Side * 0.18, -0.14, 0.04]), Pt(B.Neck2, [Side * 0.16, -0.12, 0.06]), 0.0055 * HScale, 0.0055 * HScale, 4, MAT_TREX_CRIMSON, 0.2, false);

      // Thin Forelimb Finger Flexor Micro-Wires terminating cleanly at symmetric ArmL & ArmR wrists
      const Arm = Side > 0 ? B.ArmL : B.ArmR;
      const HandTip = Side > 0 ? [-0.01, -0.36, 0.08] : [0.04, -0.44, 0.18];
      AppendTube(Ws, Pt(Arm, [Side * 0.03, -0.04, 0.03]), Pt(Arm, [HandTip[0] + 0.02, HandTip[1], HandTip[2]]), 0.005 * HScale, 0.0045 * HScale, 4, MAT_TREX_CRIMSON, 0.2, false);
      AppendTube(Ws, Pt(Arm, [-Side * 0.02, -0.06, 0.02]), Pt(Arm, [HandTip[0] - 0.02, HandTip[1] + 0.04, HandTip[2] + 0.03]), 0.005 * HScale, 0.0045 * HScale, 4, MAT_TREX_CYAN_BUS, 0.5, false);
    }
  }

  Ws.TriangleCount = Math.floor(Ws.VertexCount / 3);
  return {
    Buffer: Ws.Buffer.subarray(0, Ws.VertexCount * 8),
    VertexCount: Ws.VertexCount,
    TriangleCount: Ws.TriangleCount,
  };
}
