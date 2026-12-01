// Real-time 200 Hz GRIT / Frontier VehicleDynamicsSolver-aligned 4-wheel Vehicle Dynamics Solver
// + Unified Proving Ground Terrain & Rigid SAT Obstacle Colliders (`TrainingAreaColliders`).
//
// Faithful port of Engine/SimulationSpace/PhysicsSpace/VehicleDynamicsSolver.cpp & VehicleSpecifications.h:
//  - MultiRayArc (5-point circumferential lower tire contact arc: -28, -14, 0, +14, +28 deg)
//  - Stage 8 Karnopp 3-regime stiction (StaticFull / StaticLateral / Kinetic) -> zero slope rollback or creep
//  - Pacejka MF6.1 combined slip (Gx_alpha, Gy_kappa), load sensitivity, camber thrust & self-aligning Mz
//  - Idle governor + hyperbolic clutch saturation + dissipative-only engine braking (never spins wheels backwards)
//  - Hydraulic brake pressure slew + rotor thermal fade + ABS/TCS/ESC + reverse engage dwell
//  - 2D SAT OBB-vs-OBB & OBB-vs-Circle rigid-body collision with impulse + yaw deflection (zero wall penetration)
//  - Exact 3D minimum-vertex-clearance cone physics on full EvaluateTrainingAreaTerrain (zero floor penetration)

export const ControlVehicleSocketsMeters = {
  // Mapped to Three/Studio Y-up coordinates: [+X_fwd, +Y_up, +Z_right] at Scale = 1.0
  TyreRadius: 0.50855,
  GroundOffset: 0.41715,
  BodyHalfExtents: [3.11, 0.72, 1.25], // Exact ControlVehicleBody.facet bounds at Scale = 1.0
  AxleMount: [
    [+1.7274, 0.50855, +1.0475], // 0: Front Right (+Z)
    [+1.7274, 0.50855, -1.0475], // 1: Front Left  (-Z)
    [-1.6686, 0.50855, +1.0475], // 2: Rear Right  (+Z)
    [-1.6686, 0.50855, -1.0475], // 3: Rear Left   (-Z)
  ],
};

// VR38DETT 18-point Engine Torque Curve [RPM, N·m] (GRIT EngineSpecifications / EngineSheet)
export const VR38TorqueCurve = [
  [800, 234],
  [1200, 298],
  [1600, 355],
  [2000, 398],
  [2400, 424],
  [2800, 456],
  [3200, 488],
  [3600, 496],
  [4000, 504],
  [4400, 512],
  [4800, 520],
  [5200, 520],
  [5600, 520],
  [6000, 508],
  [6400, 496],
  [6800, 480],
  [7400, 464],
  [8500, 442],
];

// Wastegated twin-turbo torque multiplier curve [BoostBar, Multiplier]
export const TurboMultiplierCurve = [
  [0.0, 1.0],
  [0.25, 1.18],
  [0.5, 1.38],
  [0.85, 1.64],
  [1.1, 1.76],
  [1.25, 1.82],
];

// 6F + N + 2R DCT Gear Ratios: index 0 = R2 (-3.8), 1 = R1 (-2.7), 2 = N (0), 3..8 = Gears 1..6
export const TransmissionGearRatios = [-3.8, -2.7, 0.0, 4.2, 3.1, 2.5, 1.9, 1.5, 1.2];
export const GearDisplayNames = ["R2", "R1", "N", "1", "2", "3", "4", "5", "6"];

export const AssistPresetConfig = {
  Track: { Abs: true, Tcs: true, Esc: true, TcsMaxSlip: 0.14, EscGain: 1850, EscCritDeg: 11.5 },
  Sport: { Abs: true, Tcs: true, Esc: true, TcsMaxSlip: 0.11, EscGain: 2400, EscCritDeg: 9.0 },
  Comfort: { Abs: true, Tcs: true, Esc: true, TcsMaxSlip: 0.075, EscGain: 3200, EscCritDeg: 6.5 },
  Off: { Abs: false, Tcs: false, Esc: false, TcsMaxSlip: 0.5, EscGain: 0, EscCritDeg: 45 },
};

export const TrainingSurfaceCode = {
  Asphalt: 0,
  WetSkidpad: 1,
  Gravel: 2,
  PitConcrete: 3,
  Grass: 4,
};

export const TrainingAreaHalfExtent = 64.0;
export const TrainingCarSpawn = {
  Position: [-6.0, 0.0, 0.0],
  YawDeg: 0.0,
};

export const TrainingStageTeleports = [
  { Id: "grid", Label: "Launch Grid", Pos: [-6.0, 0.0, 0.0], YawDeg: 0.0 },
  { Id: "dino", Label: "Dino Bay", Pos: [-14.0, 0.0, 22.0], YawDeg: 0.0 },
  { Id: "jump", Label: "Stunt Jump", Pos: [2.0, 0.0, 18.0], YawDeg: 0.0 },
  { Id: "skidpad", Label: "Wet Skidpad", Pos: [-13.5, 0.0, -24.0], YawDeg: 180.0 },
  { Id: "bowl", Label: "Banked Bowl", Pos: [44.0, 0.0, -32.0], YawDeg: -75.0 },
  { Id: "tunnel", Label: "Light Tunnel", Pos: [-20.0, 0.0, 41.0], YawDeg: 0.0 },
];

// Single-source-of-truth solid rigid-body colliders for BOTH rendering and physics!
// Any structure drawn here cannot be driven through (checks Y overlap too so cars drive cleanly UNDER arches/roofs).
export const TrainingAreaColliders = {
  ArenaWallInnerLimit: 60.5,
  Boxes: [
    // 1) Pit Control Tower & 3-Bay Motorsport Paddock Complex (North Paddock Z = -46..-52)
    { Id: "pit-tower", Cx: -6.0, Cz: -47.2, HalfX: 4.8, HalfZ: 2.8, MinY: 0.0, MaxY: 6.8, YawRad: 0.0 },
    { Id: "pit-bay-back", Cx: -18.5, Cz: -49.5, HalfX: 7.5, HalfZ: 0.4, MinY: 0.0, MaxY: 4.2, YawRad: 0.0 },
    { Id: "pit-bay-div-1", Cx: -25.6, Cz: -46.8, HalfX: 0.35, HalfZ: 2.9, MinY: 0.0, MaxY: 4.2, YawRad: 0.0 },
    { Id: "pit-bay-div-2", Cx: -18.5, Cz: -46.8, HalfX: 0.25, HalfZ: 2.9, MinY: 0.0, MaxY: 4.2, YawRad: 0.0 },
    { Id: "pit-bay-div-3", Cx: -11.4, Cz: -46.8, HalfX: 0.35, HalfZ: 2.9, MinY: 0.0, MaxY: 4.2, YawRad: 0.0 },
    { Id: "pit-bay-east-wall", Cx: 6.5, Cz: -47.5, HalfX: 6.5, HalfZ: 2.2, MinY: 0.0, MaxY: 4.2, YawRad: 0.0 },

    // 2) Illuminated Drive-Through Soundstage Lighting Tunnel walls (South Straight Z = +37..+45, X = -6..+26)
    { Id: "tunnel-wall-n", Cx: 10.0, Cz: 36.6, HalfX: 16.0, HalfZ: 0.45, MinY: 0.0, MaxY: 4.6, YawRad: 0.0 },
    { Id: "tunnel-wall-s", Cx: 10.0, Cz: 45.4, HalfX: 16.0, HalfZ: 0.45, MinY: 0.0, MaxY: 4.6, YawRad: 0.0 },

    // 3) Shipping Container Gymkhana Complex (West-South quadrant X = -46..-31, Z = 33..48)
    { Id: "cont-red-n", Cx: -41.5, Cz: 34.5, HalfX: 3.1, HalfZ: 1.25, MinY: 0.0, MaxY: 2.65, YawRad: 0.0 },
    { Id: "cont-blue-s", Cx: -41.5, Cz: 43.2, HalfX: 3.1, HalfZ: 1.25, MinY: 0.0, MaxY: 2.65, YawRad: 0.0 },
    { Id: "cont-yellow-e", Cx: -32.0, Cz: 46.5, HalfX: 3.1, HalfZ: 1.25, MinY: 0.0, MaxY: 2.65, YawRad: 0.35 },

    // 4) Start/Finish Telemetry Gantry Arch Pillars (span Z = ±6.4 is drivable!)
    { Id: "gantry-n", Cx: 8.0, Cz: -6.4, HalfX: 0.42, HalfZ: 0.42, MinY: 0.0, MaxY: 5.8, YawRad: 0.0 },
    { Id: "gantry-s", Cx: 8.0, Cz: 6.4, HalfX: 0.42, HalfZ: 0.42, MinY: 0.0, MaxY: 5.8, YawRad: 0.0 },

    // 5) Stunt Jump Crest Arch Pillars (flanking Jump Ramp at X = 28, Z = 12.6 & 23.4)
    { Id: "jump-arch-n", Cx: 28.0, Cz: 12.5, HalfX: 0.42, HalfZ: 0.42, MinY: 0.0, MaxY: 6.2, YawRad: 0.0 },
    { Id: "jump-arch-s", Cx: 28.0, Cz: 23.5, HalfX: 0.42, HalfZ: 0.42, MinY: 0.0, MaxY: 6.2, YawRad: 0.0 },

    // 6) Midfield FIA Concrete Chicane & Guard Walls (crisp technical challenge!)
    { Id: "chicane-wall-1", Cx: -5.5, Cz: -13.0, HalfX: 3.2, HalfZ: 0.42, MinY: 0.0, MaxY: 0.95, YawRad: 0.25 },
    { Id: "chicane-wall-2", Cx: 5.0, Cz: -18.5, HalfX: 3.2, HalfZ: 0.42, MinY: 0.0, MaxY: 0.95, YawRad: -0.25 },

    // 7) Steep side retaining concrete walls along Jump Ramp crest flanks so cars don't snag under ramp edge
    { Id: "ramp-flank-n", Cx: 28.0, Cz: 13.05, HalfX: 8.5, HalfZ: 0.24, MinY: 0.0, MaxY: 1.95, YawRad: 0.0 },
    { Id: "ramp-flank-s", Cx: 28.0, Cz: 22.95, HalfX: 8.5, HalfZ: 0.24, MinY: 0.0, MaxY: 1.95, YawRad: 0.0 },

    // 8) External steel stair stringer & 4-post Hydraulic Lift columns on East Scrutineering Apron (4.5, -40.8)
    { Id: "pit-tower-stairs", Cx: -0.60, Cz: -46.8, HalfX: 0.56, HalfZ: 2.5, MinY: 0.0, MaxY: 3.6, YawRad: 0.0 },
    { Id: "pit-diag-cabinet", Cx: -3.2, Cz: -43.3, HalfX: 0.48, HalfZ: 0.36, MinY: 0.0, MaxY: 1.45, YawRad: 0.28 },
    { Id: "pit-tool-cart", Cx: 10.4, Cz: -43.5, HalfX: 0.56, HalfZ: 0.42, MinY: 0.0, MaxY: 1.15, YawRad: -0.61 },
    { Id: "lift-post-nw", Cx: 4.5 - 2.09, Cz: -40.8 - 1.34, HalfX: 0.16, HalfZ: 0.16, MinY: 0.0, MaxY: 3.85, YawRad: 0.0 },
    { Id: "lift-post-ne", Cx: 4.5 + 2.09, Cz: -40.8 - 1.34, HalfX: 0.16, HalfZ: 0.16, MinY: 0.0, MaxY: 3.85, YawRad: 0.0 },
    { Id: "lift-post-sw", Cx: 4.5 - 2.09, Cz: -40.8 + 1.34, HalfX: 0.16, HalfZ: 0.16, MinY: 0.0, MaxY: 3.85, YawRad: 0.0 },
    { Id: "lift-post-se", Cx: 4.5 + 2.09, Cz: -40.8 + 1.34, HalfX: 0.16, HalfZ: 0.16, MinY: 0.0, MaxY: 3.85, YawRad: 0.0 },
  ],
  Circles: [
    // 6 Proving Ground Floodlight Towers (bases)
    { Id: "tower-nw", Cx: -48.0, Cz: -48.0, Radius: 0.65, MaxY: 20.0 },
    { Id: "tower-ne", Cx: 48.0, Cz: -48.0, Radius: 0.65, MaxY: 20.0 },
    { Id: "tower-sw", Cx: -48.0, Cz: 48.0, Radius: 0.65, MaxY: 20.0 },
    { Id: "tower-se", Cx: 48.0, Cz: 48.0, Radius: 0.65, MaxY: 20.0 },
    { Id: "tower-mn", Cx: 0.0, Cz: -54.0, Radius: 0.65, MaxY: 20.0 },
    { Id: "tower-ms", Cx: 0.0, Cz: 54.0, Radius: 0.65, MaxY: 20.0 },
    // Landscaped Mossy Granite Woodland Corners (matched 1:1 to Lobby 2 Rock Outcrops!)
    { Id: "rock-corner-nw", Cx: -54.2, Cz: -54.2, Radius: 4.6, MaxY: 2.5 },
    { Id: "rock-corner-se", Cx: 54.2, Cz: 54.2, Radius: 4.6, MaxY: 2.5 },
    // Tyre Wall Stacks protecting corners & chicane tips
    { Id: "tyre-stack-1", Cx: 13.4, Cz: 12.6, Radius: 0.85, MaxY: 1.3 },
    { Id: "tyre-stack-2", Cx: 13.4, Cz: 23.4, Radius: 0.85, MaxY: 1.3 },
    { Id: "tyre-stack-3", Cx: -9.8, Cz: -35.0, Radius: 0.9, MaxY: 1.3 },
    { Id: "tyre-stack-4", Cx: 13.8, Cz: -35.0, Radius: 0.9, MaxY: 1.3 },
    { Id: "tyre-stack-5", Cx: 39.5, Cz: 36.2, Radius: 0.95, MaxY: 1.3 },
    { Id: "tyre-stack-6", Cx: 39.5, Cz: -36.2, Radius: 0.95, MaxY: 1.3 },
    // Dino Robotics Bay T-Rex animatronic center & 4 perimeter stanchions (center at [-3.0, 0.0, 22.0])
    { Id: "dino-bay-plinth", Cx: -3.0, Cz: 22.0, Radius: 2.35, MaxY: 6.9 },
    { Id: "dino-stanchion-nw", Cx: -7.85, Cz: 17.15, Radius: 0.42, MaxY: 1.6 },
    { Id: "dino-stanchion-ne", Cx: 1.85, Cz: 17.15, Radius: 0.42, MaxY: 1.6 },
    { Id: "dino-stanchion-sw", Cx: -7.85, Cz: 26.85, Radius: 0.42, MaxY: 1.6 },
    { Id: "dino-stanchion-se", Cx: 1.85, Cz: 26.85, Radius: 0.42, MaxY: 1.6 },
  ],
  // Parked paddock vehicles (matches TrainingAreaInitialValues vehicle-gt3 & vehicle-tourer on Pit Apron)
  ParkedVehicles: [
    { Id: "vehicle-gt3", Cx: -15.0, Cz: -41.2, HalfX: 2.36, HalfZ: 0.96, MaxY: 1.5, YawDeg: -90.0 },
    { Id: "vehicle-tourer", Cx: -22.0, Cz: -41.2, HalfX: 2.36, HalfZ: 0.96, MaxY: 1.5, YawDeg: -90.0 },
  ],
};

function Clamp(V, Lo, Hi) {
  return V < Lo ? Lo : V > Hi ? Hi : V;
}

function Smoothstep(Edge0, Edge1, X) {
  const T = Clamp((X - Edge0) / (Edge1 - Edge0), 0, 1);
  return T * T * (3 - 2 * T);
}

function SamplePiecewise(Curve, X) {
  if (!Curve || Curve.length === 0) return 0;
  if (X <= Curve[0][0]) return Curve[0][1];
  const Last = Curve[Curve.length - 1];
  if (X >= Last[0]) return Last[1];
  for (let I = 0; I < Curve.length - 1; I++) {
    const [X0, Y0] = Curve[I];
    const [X1, Y1] = Curve[I + 1];
    if (X <= X1) {
      const T = (X - X0) / Math.max(1e-6, X1 - X0);
      return Y0 + (Y1 - Y0) * T;
    }
  }
  return Last[1];
}

// Single-source-of-truth Training Area heightfield, surface friction & zone labels.
// Used identically by BOTH StudioProceduralSurface.js (rendered 3D triangles) and GritVehiclePhysics.js!
export function EvaluateTrainingAreaTerrain(X, Z) {
  let Height = 0.0;
  let Grip = 1.04;
  let RollingDrag = 0.015;
  let SurfaceCode = TrainingSurfaceCode.Asphalt;
  let Label = "Proving Ground Asphalt";

  // 0) North Paddock Pit Concrete Apron (Z in [-52, -33], X in [-29, +14])
  if (X >= -29.0 && X <= 14.0 && Z >= -52.0 && Z <= -33.0) {
    SurfaceCode = TrainingSurfaceCode.PitConcrete;
    Grip = 1.0;
    RollingDrag = 0.014;
    Label = "Pit Lane & Paddock";
  }

  // 0b) Illuminated Soundstage Tunnel Floor (X in [-6, +26], Z in [37, 45])
  if (X >= -6.0 && X <= 26.0 && Z >= 37.0 && Z <= 45.0) {
    SurfaceCode = TrainingSurfaceCode.PitConcrete;
    Grip = 1.06;
    RollingDrag = 0.014;
    Label = "Light Volume Tunnel";
  }

  // 0c) High-Speed East Banked Bowl Curve (X in [+45, +60.5], Z in [-38, +38], clear of straightaway at |Z| < 5.5? No, smooth transition across X > 47!)
  // Smoothly banks upward from X = 47 (0m) to X = 59.5 (+2.25m, ~14 deg camber) along Z in [-36, +36] with smooth entry/exit ramps!
  if (X >= 46.0 && X <= 62.0 && Z >= -40.0 && Z <= 40.0) {
    const XBlend = Smoothstep(46.5, 59.5, X);
    const ZMask = Smoothstep(-40.0, -28.0, Z) * (1.0 - Smoothstep(28.0, 40.0, Z));
    const BowlH = 2.35 * (XBlend * XBlend * 0.72 + XBlend * 0.28) * ZMask;
    if (BowlH > Height) {
      Height = BowlH;
      Grip = 1.12;
      Label = "14° Banked Bowl";
    }
  }

  // 0d) Landscaped FIA Infield Mowed Grass Medians & Outer Runoff Verges (carves circuit ribbons cleanly!)
  const InGrassMedian =
    (X >= -38.0 && X <= 41.5 && Z >= 7.6 && Z <= 11.4) ||
    (X >= 13.0 && X <= 41.5 && Z >= -11.8 && Z <= -7.6) ||
    (X >= -9.0 && X <= 9.0 && Z >= -30.5 && Z <= -24.5) ||
    (X >= 4.0 && X <= 41.5 && Z >= 25.2 && Z <= 34.2) ||
    (X >= -60.5 && X <= -51.5 && Z >= -58.0 && Z <= 58.0) ||
    (X >= 17.0 && X <= 59.0 && Z >= -59.5 && Z <= -42.5) ||
    (X >= -25.0 && X <= 45.0 && Z >= 48.5 && Z <= 59.5);
  if (InGrassMedian) {
    SurfaceCode = TrainingSurfaceCode.Grass;
    Grip = 0.78;
    RollingDrag = 0.032;
    Label = "Stadium Infield Grass";
  }

  // 1) Stunt Tabletop Launch Ramp (+X direction, Z in [13.5, 22.5], X in [14.0, 42.0])
  if (X >= 13.6 && X <= 42.4 && Z >= 13.2 && Z <= 22.8) {
    const LatMask = Smoothstep(13.2, 13.85, Z) * (1.0 - Smoothstep(22.15, 22.8, Z));
    let RampProf = 0.0;
    if (X >= 14.0 && X < 25.0) {
      RampProf = Smoothstep(14.0, 25.0, X);
    } else if (X >= 25.0 && X <= 31.0) {
      RampProf = 1.0;
    } else if (X > 31.0 && X <= 42.0) {
      RampProf = 1.0 - Smoothstep(31.0, 42.0, X);
    }
    const RampH = 1.85 * RampProf * LatMask;
    if (RampH > Height) {
      Height = RampH;
      Label = X >= 24.8 && X <= 31.2 ? "Tabletop Crest" : "Launch Ramp";
      Grip = 1.02;
    }
  }

  // 2) Cross-Slope Articulation Wedge & Camber Berm (Z in [-21.5, -13.5], X in [14.0, 34.0])
  if (X >= 13.6 && X <= 34.4 && Z >= -21.5 && Z <= -13.5) {
    const LongMask = Smoothstep(14.0, 19.0, X) * (1.0 - Smoothstep(29.0, 34.0, X));
    const SideMask = Smoothstep(-21.5, -19.8, Z) * (1.0 - Smoothstep(-15.2, -13.5, Z));
    const Tilt = 0.55 + 0.45 * Clamp((Z + 17.5) / 3.5, -1, 1);
    const BermH = 0.72 * LongMask * SideMask * Tilt;
    if (BermH > Height) {
      Height = BermH;
      Label = "Articulation Berm";
    }
  }

  // 3) Five-Rib Suspension Speed Bump Array (Z in [13.2, 19.6], X in [-38.0, -12.0])
  if (X >= -38.0 && X <= -12.0 && Z >= 13.2 && Z <= 19.6) {
    const LatMask = Smoothstep(13.2, 13.7, Z) * (1.0 - Smoothstep(19.1, 19.6, Z));
    let BumpH = 0.0;
    for (let B = 0; B < 5; B++) {
      const Cx = -34.0 + B * 4.8;
      const Dx = Math.abs(X - Cx);
      if (Dx < 0.72) {
        const H = 0.145 * 0.5 * (1.0 + Math.cos((Dx / 0.72) * Math.PI));
        if (H > BumpH) BumpH = H;
      }
    }
    if (BumpH * LatMask > Height) {
      Height = BumpH * LatMask;
      Label = "Speed Bump Array";
    } else if (Height < 0.01) {
      Label = "Speed Bump Lane";
    }
  }

  // 4) Staggered Left/Right Alternating Articulation Moguls (Z in [21.0, 29.0], X in [-38.0, -12.0])
  if (X >= -38.0 && X <= -12.0 && Z >= 21.0 && Z <= 29.0) {
    let MogulH = 0.0;
    for (let M = 0; M < 6; M++) {
      const Cx = -34.5 + M * 4.1;
      const Cz = M % 2 === 0 ? 23.2 : 26.8;
      const R = Math.hypot((X - Cx) / 1.45, (Z - Cz) / 1.55);
      if (R < 1.0) {
        const H = 0.24 * 0.5 * (1.0 + Math.cos(R * Math.PI));
        if (H > MogulH) MogulH = H;
      }
    }
    if (MogulH > Height) {
      Height = MogulH;
      Label = "Suspension Moguls";
    } else if (Label === "Proving Ground Asphalt") {
      Label = "Articulation Test Lane";
    }
  }

  // 5) Circular Low-μ Wet Skidpad (center (-26, -24), outer R = 16.5 m)
  const SkidDist = Math.hypot(X + 26.0, Z + 24.0);
  if (SkidDist <= 16.5) {
    Grip = 0.52;
    RollingDrag = 0.017;
    SurfaceCode = TrainingSurfaceCode.WetSkidpad;
    Label = "Low-μ Wet Skidpad";
  }

  // 6) Loose Gravel Traction & Chatter Strip (X in [-48.0, -12.0], Z in [-9.8, -2.8])
  if (X >= -48.0 && X <= -12.0 && Z >= -9.8 && Z <= -2.8) {
    const EdgeMask = Smoothstep(-48.0, -46.8, X) * (1.0 - Smoothstep(-13.2, -12.0, X)) *
      Smoothstep(-9.8, -9.1, Z) * (1.0 - Smoothstep(-3.5, -2.8, Z));
    Height += (0.018 + 0.012 * Math.sin(X * 6.5) * Math.cos(Z * 5.8)) * EdgeMask;
    Grip = 0.67;
    RollingDrag = 0.048;
    SurfaceCode = TrainingSurfaceCode.Gravel;
    Label = "Loose Gravel Strip";
  }

  // 7) Split-μ ABS Brake Test Lane (X in [14.0, 44.0], Z in [-32.0, -23.5])
  if (X >= 14.0 && X <= 44.0 && Z >= -32.0 && Z <= -23.5) {
    if (Z < -27.75) {
      Grip = 0.42;
      RollingDrag = 0.016;
      SurfaceCode = TrainingSurfaceCode.WetSkidpad;
      Label = "Split-μ Low-Grip";
    } else {
      Grip = 1.08;
      RollingDrag = 0.015;
      SurfaceCode = TrainingSurfaceCode.Asphalt;
      Label = "Split-μ High-Grip";
    }
  }

  // 8) Dino Robotics & Animatronic Hydraulics Test Pad (X in [-9.0, 3.0], Z in [16.0, 28.0])
  if (X >= -9.0 && X <= 3.0 && Z >= 16.0 && Z <= 28.0) {
    Grip = 0.96;
    RollingDrag = 0.015;
    SurfaceCode = TrainingSurfaceCode.PitConcrete;
    Label = "Dino Robotics Pad";
  }

  return { Height, Grip, RollingDrag, SurfaceCode, Label };
}

export function EvaluateTrainingTerrainWithNormal(X, Z) {
  const Center = EvaluateTrainingAreaTerrain(X, Z);
  const Eps = 0.08;
  const Hx0 = EvaluateTrainingAreaTerrain(X - Eps, Z).Height;
  const Hx1 = EvaluateTrainingAreaTerrain(X + Eps, Z).Height;
  const Hz0 = EvaluateTrainingAreaTerrain(X, Z - Eps).Height;
  const Hz1 = EvaluateTrainingAreaTerrain(X, Z + Eps).Height;
  const Dx = (Hx1 - Hx0) / (2 * Eps);
  const Dz = (Hz1 - Hz0) / (2 * Eps);
  const Nx = -Dx;
  const Ny = 1.0;
  const Nz = -Dz;
  const Len = Math.hypot(Nx, Ny, Nz) || 1.0;
  return {
    ...Center,
    Normal: [Nx / Len, Ny / Len, Nz / Len],
  };
}

export function CreateDefaultSlalomCones() {
  const Cones = [];
  let Idx = 0;
  // 1) Launch Straight Slalom (6 cones, cone-0..cone-5)
  for (let I = 0; I < 6; I++) {
    const X = 14.0 + I * 7.0;
    const Z = I % 2 === 0 ? -2.35 : 2.35;
    const Y = EvaluateTrainingAreaTerrain(X, Z).Height;
    Cones.push({
      Id: "cone-" + Idx++,
      HomePos: [X, Y, Z],
      Pos: [X, Y, Z],
      Vel: [0, 0, 0],
      YawRad: 0,
      TiltX: 0,
      TiltZ: 0,
      TipDirX: 1,
      TipDirZ: 0,
      TipAngle: 0,
      TipVel: 0,
      Knocked: false,
    });
  }
  // 2) Wet Skidpad Drift Clipping Zone Cones (6 cones around R = 11.5 m)
  for (let I = 0; I < 6; I++) {
    const Ang = (I / 6) * Math.PI * 2;
    const X = -26.0 + Math.cos(Ang) * 11.5;
    const Z = -24.0 + Math.sin(Ang) * 11.5;
    const Y = EvaluateTrainingAreaTerrain(X, Z).Height;
    Cones.push({
      Id: "cone-" + Idx++,
      HomePos: [X, Y, Z],
      Pos: [X, Y, Z],
      Vel: [0, 0, 0],
      YawRad: 0,
      TiltX: 0,
      TiltZ: 0,
      TipDirX: 1,
      TipDirZ: 0,
      TipAngle: 0,
      TipVel: 0,
      Knocked: false,
    });
  }
  // 3) Container Gymkhana Chicane Cones (6 cones leading into the container gate)
  const GymCoords = [
    [-27.0, 38.8],
    [-33.0, 36.2],
    [-33.0, 41.5],
    [-49.0, 36.5],
    [-49.0, 41.2],
    [-53.5, 38.8],
  ];
  for (const [X, Z] of GymCoords) {
    const Y = EvaluateTrainingAreaTerrain(X, Z).Height;
    Cones.push({
      Id: "cone-" + Idx++,
      HomePos: [X, Y, Z],
      Pos: [X, Y, Z],
      Vel: [0, 0, 0],
      YawRad: 0,
      TiltX: 0,
      TiltZ: 0,
      TipDirX: 1,
      TipDirZ: 0,
      TipAngle: 0,
      TipVel: 0,
      Knocked: false,
    });
  }
  return Cones;
}

// Compute exact minimum local Y offset of a tilted Slalom Cone under VehicleTransformMat(Pos, Yaw, Incline=TiltZ, Bank=TiltX, 1).
// VehicleTransformMat applies Rz(Incline) -> Rx(-Bank) -> Ry(Yaw), so local axes have exact world Y weights:
// Y0 = sin(Incline)*cos(Bank), Y1 = cos(Incline)*cos(Bank), Y2 = sin(Bank).
function ComputeConeMinLocalY(InclineRad, BankRad) {
  const Ci = Math.cos(InclineRad), Si = Math.sin(InclineRad);
  const Cb = Math.cos(BankRad), Sb = Math.sin(BankRad);
  const Y0 = Si * Cb;
  const Y1 = Ci * Cb;
  const Y2 = Sb;
  const RadialHoriz = Math.hypot(Y0, Y2);

  let MinY = 0.0;
  // Square rubber base corners at y = 0 and y = 0.05, x = ±0.20, z = ±0.20
  for (const Y of [0.0, 0.05]) {
    const Corner = Y * Y1 - 0.2 * Math.abs(Y0) - 0.2 * Math.abs(Y2);
    if (Corner < MinY) MinY = Corner;
  }
  // Tapered cone body rings (skirt y=0.05/r=0.145, collar y=0.34/r=0.088, upper y=0.50/r=0.058, tip y=0.72/r=0.022)
  for (const [Y, R] of [
    [0.05, 0.145],
    [0.34, 0.088],
    [0.5, 0.058],
    [0.72, 0.022],
  ]) {
    const RingMin = Y * Y1 - R * RadialHoriz;
    if (RingMin < MinY) MinY = RingMin;
  }
  return MinY;
}

// Pacejka MF6.1 pure slip force normalized to mu (returns signed force multiplier in [-D, +D])
function EvaluatePacejkaPure(Slip, B, C, D, E) {
  const Bx = B * Slip;
  return D * Math.sin(C * Math.atan(Bx - E * (Bx - Math.atan(Bx))));
}

// 2D Separating Axis Theorem (SAT) collision between vehicle OBB and obstacle OBB
function TestObbVsObb(CarCx, CarCz, CarFwdX, CarFwdZ, CarRightX, CarRightZ, CarHalfX, CarHalfZ, Box) {
  const Cy = Math.cos(Box.YawRad || 0);
  const Sy = Math.sin(Box.YawRad || 0);
  const BFwdX = Cy, BFwdZ = -Sy;
  const BRightX = Sy, BRightZ = Cy;

  const Dx = CarCx - Box.Cx;
  const Dz = CarCz - Box.Cz;

  const Axes = [
    [CarFwdX, CarFwdZ],
    [CarRightX, CarRightZ],
    [BFwdX, BFwdZ],
    [BRightX, BRightZ],
  ];

  let MinOverlap = Infinity;
  let BestNx = 0;
  let BestNz = 0;

  for (const [Ax, Az] of Axes) {
    const CarProj =
      CarHalfX * Math.abs(Ax * CarFwdX + Az * CarFwdZ) +
      CarHalfZ * Math.abs(Ax * CarRightX + Az * CarRightZ);
    const BoxProj =
      Box.HalfX * Math.abs(Ax * BFwdX + Az * BFwdZ) +
      Box.HalfZ * Math.abs(Ax * BRightX + Az * BRightZ);
    const Dist = Ax * Dx + Az * Dz;
    const Overlap = CarProj + BoxProj - Math.abs(Dist);
    if (Overlap <= 0) return null;
    if (Overlap < MinOverlap) {
      MinOverlap = Overlap;
      const Sign = Dist >= 0 ? 1 : -1;
      BestNx = Ax * Sign;
      BestNz = Az * Sign;
    }
  }

  // Approximate contact point on vehicle perimeter closest to box
  const ContactX = CarCx - BestNx * Math.min(CarHalfX, CarHalfZ);
  const ContactZ = CarCz - BestNz * Math.min(CarHalfX, CarHalfZ);
  return { Overlap: MinOverlap, Nx: BestNx, Nz: BestNz, ContactX, ContactZ };
}

// Exact OBB vs Circle collision (floodlight towers & tyre stacks)
function TestObbVsCircle(CarCx, CarCz, CarFwdX, CarFwdZ, CarRightX, CarRightZ, CarHalfX, CarHalfZ, Circle) {
  const Dx = Circle.Cx - CarCx;
  const Dz = Circle.Cz - CarCz;
  const LocalX = Dx * CarFwdX + Dz * CarFwdZ;
  const LocalZ = Dx * CarRightX + Dz * CarRightZ;
  const ClampedX = Clamp(LocalX, -CarHalfX, CarHalfX);
  const ClampedZ = Clamp(LocalZ, -CarHalfZ, CarHalfZ);
  const RemX = LocalX - ClampedX;
  const RemZ = LocalZ - ClampedZ;
  const DistSq = RemX * RemX + RemZ * RemZ;
  if (DistSq >= Circle.Radius * Circle.Radius) return null;

  let NxLocal, NzLocal, Overlap;
  const Dist = Math.sqrt(DistSq);
  if (Dist > 1e-5) {
    NxLocal = -RemX / Dist;
    NzLocal = -RemZ / Dist;
    Overlap = Circle.Radius - Dist;
  } else {
    const PenX = CarHalfX - Math.abs(LocalX);
    const PenZ = CarHalfZ - Math.abs(LocalZ);
    if (PenX < PenZ) {
      NxLocal = LocalX >= 0 ? -1 : 1;
      NzLocal = 0;
      Overlap = PenX + Circle.Radius;
    } else {
      NxLocal = 0;
      NzLocal = LocalZ >= 0 ? -1 : 1;
      Overlap = PenZ + Circle.Radius;
    }
  }
  const Nx = CarFwdX * NxLocal + CarRightX * NzLocal;
  const Nz = CarFwdZ * NxLocal + CarRightZ * NzLocal;
  const ContactX = CarCx + CarFwdX * ClampedX + CarRightX * ClampedZ;
  const ContactZ = CarCz + CarFwdZ * ClampedX + CarRightZ * ClampedZ;
  return { Overlap, Nx, Nz, ContactX, ContactZ };
}

export class GritVehicleSolver {
  constructor(InitialConfig = {}) {
    this.Tuning = { ...InitialConfig };
    this.Reset(InitialConfig);
  }

  SetTuning(HeroValues = {}) {
    const CompoundScale =
      HeroValues.TireCompound === "Semi-Slick"
        ? 1.24
        : HeroValues.TireCompound === "All-Weather"
          ? 0.92
          : 1.05;
    this.Tuning = {
      ...this.Tuning,
      ...HeroValues,
      Drivetrain: HeroValues.DrivetrainMode || HeroValues.Drivetrain || this.Tuning.Drivetrain || "AWD",
      TireGripScale: HeroValues.TireGripScale ?? CompoundScale,
      SpringHz: HeroValues.SpringHz ?? 2.0 * Clamp(Number(HeroValues.SuspensionStiff ?? 1.0), 0.5, 1.8),
      HeadlightsOn: HeroValues.HeadlightsOn !== undefined ? Boolean(HeroValues.HeadlightsOn) : this.HeadlightsOn,
    };
    if (HeroValues.HeadlightsOn !== undefined) {
      this.HeadlightsOn = Boolean(HeroValues.HeadlightsOn);
    }
  }

  Reset(ConfigOrPos = {}, OptionalYawDeg) {
    const Config = Array.isArray(ConfigOrPos)
      ? {
          SpawnPosition: ConfigOrPos,
          SpawnYawDeg: OptionalYawDeg ?? 0,
        }
      : ConfigOrPos || {};
    const SpawnPos = Config.SpawnPosition || TrainingCarSpawn.Position;
    const SpawnYawDeg = Number(Config.SpawnYawDeg ?? TrainingCarSpawn.YawDeg);
    this.Scale = Clamp(Number(Config.Scale ?? this.Tuning?.Scale ?? 0.76), 0.35, 1.6);

    const Surf = EvaluateTrainingTerrainWithNormal(SpawnPos[0], SpawnPos[2]);
    this.Pos = [SpawnPos[0], Surf.Height, SpawnPos[2]];
    this.Vel = [0, 0, 0];
    this.YawRad = (SpawnYawDeg * Math.PI) / 180;
    const Cy0 = Math.cos(this.YawRad), Sy0 = Math.sin(this.YawRad);
    const SlopeFwd = Surf.Normal[0] * Cy0 - Surf.Normal[2] * Sy0;
    const SlopeRight = Surf.Normal[0] * Sy0 + Surf.Normal[2] * Cy0;
    this.PitchRad = Clamp(Math.atan2(-SlopeFwd, Surf.Normal[1]), -0.45, 0.45);
    this.RollRad = Clamp(Math.atan2(-SlopeRight, Surf.Normal[1]), -0.35, 0.35);
    this.PitchRate = 0;
    this.YawRate = 0;
    this.RollRate = 0;

    this.SteerAngleRad = 0;
    this.ThrottleSmooth = 0;
    this.BrakeSmooth = 0;
    this.HandbrakeSmooth = 0;
    this.ReverseHoldSec = 0.0;

    this.Rpm = Number(Config.EngineIdleRpm ?? 820);
    this.BoostBar = 0.0;
    this.ActiveGearIdx = 3; // Index 3 => Gear 1 (0=R2, 1=R1, 2=N, 3..8=1..6)
    this.ShiftPhase = "Engaged";
    this.ShiftTimer = 0.0;
    this.PendingGearIdx = 3;
    this.ClutchEngagement = 0.0;
    this.FuelCapacityLiters = 68.0;
    this.FuelLiters = 68.0;

    this.WheelOmega = [0, 0, 0, 0];
    this.WheelSpinAngle = [0, 0, 0, 0];
    this.WheelSteerAngle = [0, 0, 0, 0];
    this.WheelCompression = [0.062, 0.062, 0.062, 0.062];
    this.WheelPrevComp = [0.062, 0.062, 0.062, 0.062];
    this.WheelGroundY = [Surf.Height, Surf.Height, Surf.Height, Surf.Height];
    this.WheelInContact = [true, true, true, true];
    this.WheelLoadN = [3750, 3750, 3500, 3500];
    this.WheelSlipRatio = [0, 0, 0, 0];
    this.WheelSlipAngle = [0, 0, 0, 0];
    this.WheelBrakePressure = [0, 0, 0, 0];
    this.WheelTreadTempC = [48, 48, 48, 48];
    this.WheelBrakeTempC = [92, 92, 92, 92];
    this.WheelSurfaceCode = [0, 0, 0, 0];
    this.WheelVisualYOffset = [0, 0, 0, 0];
    this.WheelRegime = ["StaticFull", "StaticFull", "StaticFull", "StaticFull"];

    this.AbsActive = false;
    this.TcsActive = false;
    this.EscActive = false;
    this.HeadlightsOn = Config.HeadlightsOn !== false;
    this.BrakeLightBoost = 1.0;

    this.LongG = 0;
    this.LatG = 0;
    this.PrevForwardSpeed = 0;
    this.PrevLateralSpeed = 0;

    // Proving Ground Live Telemetry Stats
    this.ConesKnocked = 0;
    this.DriftScore = 0;
    this.LiveDriftPts = 0;
    this.AirTimeSec = 0;
    this.BestJumpSec = 0;
    this.LaunchTimerSec = 0;
    this.LaunchTiming = false;
    this.ZeroToHundredSec = null;

    this.SkidSegments = [];
    this.PrevWheelWorldPos = [null, null, null, null];
    this.SmokePuffs = [];
    if (!Config.PreserveCones) {
      this.Cones = CreateDefaultSlalomCones();
    }

    this.Accumulator = 0;
    this.SimTimeSec = 0;
    this.Telemetry = this.BuildTelemetrySnapshot(Config);
  }

  RequestGearShift(Delta, Config = {}) {
    const Next = Clamp(this.ActiveGearIdx + Delta, 0, TransmissionGearRatios.length - 1);
    if (Next === this.ActiveGearIdx || this.ShiftPhase !== "Engaged") return;
    this.PendingGearIdx = Next;
    this.ShiftPhase = "ClutchRelease";
    this.ShiftTimer = Number(Config.ShiftDuration ?? 0.11);
  }

  Step(FrameDt, Controls = {}, Config = {}) {
    const MergedConfig = { ...this.Tuning, ...Config };
    const Dt = Math.min(0.05, Math.max(0.0, FrameDt));
    const FixedDt = 1 / 200;
    this.Accumulator = Math.min(this.Accumulator + Dt, FixedDt * 12);

    while (this.Accumulator >= FixedDt) {
      this.StepFixed(FixedDt, Controls, MergedConfig);
      this.Accumulator -= FixedDt;
      this.SimTimeSec += FixedDt;
    }

    this.StepConesAndEffects(Dt);
    this.Telemetry = this.BuildTelemetrySnapshot(MergedConfig);
    return this.Telemetry;
  }

  GetTelemetry(HeadlightsOn = this.HeadlightsOn, ScaleOverride) {
    if (HeadlightsOn !== undefined) this.HeadlightsOn = Boolean(HeadlightsOn);
    if (ScaleOverride !== undefined) this.Scale = Clamp(Number(ScaleOverride), 0.35, 1.6);
    this.Telemetry = this.BuildTelemetrySnapshot(this.Tuning);
    return this.Telemetry;
  }

  // Stage 1: 5-ray circumferential lower tire contact arc (-28, -14, 0, +14, +28 deg)
  SampleMultiRayTireContact(HubWorldX, HubWorldY, HubWorldZ, WFwdX, WFwdZ, TyreR, NominalRestComp) {
    const ArcAngles = [-0.488692, -0.244346, 0.0, 0.244346, 0.488692];
    const ArcSin = [-0.469472, -0.241922, 0.0, 0.241922, 0.469472];
    const ArcCos = [0.882948, 0.970296, 1.0, 0.970296, 0.882948];

    let BestComp = -1e6;
    let BestSurf = null;
    let BestGroundY = 0;
    const Samples = [];

    for (let K = 0; K < ArcAngles.length; K++) {
      const Ox = WFwdX * TyreR * ArcSin[K];
      const Oz = WFwdZ * TyreR * ArcSin[K];
      const S = EvaluateTrainingTerrainWithNormal(HubWorldX + Ox, HubWorldZ + Oz);
      const RimBottomY = HubWorldY - TyreR * ArcCos[K];
      const Comp = NominalRestComp - (RimBottomY - S.Height);
      Samples.push({ Comp, Surf: S });
      if (Comp > BestComp) {
        BestComp = Comp;
        BestSurf = S;
        BestGroundY = S.Height + TyreR * (1.0 - ArcCos[K]);
      }
    }

    // Blend normals within 1.5 cm of peak compression for buttery curb/ramp transitions
    let Bnx = 0, Bny = 0, Bnz = 0;
    for (let K = 0; K < Samples.length; K++) {
      const Diff = BestComp - Samples[K].Comp;
      if (Diff <= 0.015) {
        const W = 1.0 / (1.0 + 40.0 * Math.max(0.0, Diff));
        Bnx += Samples[K].Surf.Normal[0] * W;
        Bny += Samples[K].Surf.Normal[1] * W;
        Bnz += Samples[K].Surf.Normal[2] * W;
      }
    }
    const Nl = Math.hypot(Bnx, Bny, Bnz) || 1.0;
    return {
      Compression: BestComp,
      GroundY: BestGroundY,
      SurfaceCode: BestSurf.SurfaceCode,
      Grip: BestSurf.Grip,
      RollingDrag: BestSurf.RollingDrag,
      Label: BestSurf.Label,
      Normal: [Bnx / Nl, Bny / Nl, Bnz / Nl],
    };
  }

  StepFixed(Dt, Controls, Config) {
    const MassKg = Clamp(Number(Config.MassKg ?? 1480), 800, 2600);
    const FrontBias = Clamp(Number(Config.FrontWeightPct ?? 52) / 100, 0.35, 0.65);
    const Scale = Clamp(Number(Config.Scale ?? this.Scale), 0.35, 1.6);
    this.Scale = Scale;

    const TyreR = ControlVehicleSocketsMeters.TyreRadius * Scale;
    const Gravity = 9.80665;
    const IdleRpm = Clamp(Number(Config.EngineIdleRpm ?? 820), 600, 1500);
    const RedlineRpm = Clamp(Number(Config.EngineRedlineRpm ?? 8500), 6000, 9500);
    const EngineInertia = Clamp(Number(Config.EngineInertia ?? 0.34), 0.15, 1.2);
    const FinalDrive = Clamp(Number(Config.FinalDriveRatio ?? 3.55), 2.2, 5.2);
    const SpoolTau = Clamp(Number(Config.TurboSpoolTime ?? 0.45), 0.12, 1.4);
    const MaxBoostBar = Clamp(Number(Config.TurboMaxBoost ?? 1.25), 0.2, 2.2);
    const SpringHz = Clamp(Number(Config.SpringHz ?? 2.0), 1.0, 4.0);
    const DampingRatio = Clamp(Number(Config.DampingRatio ?? 0.62), 0.2, 1.2);
    const ArbStiffness = Clamp(Number(Config.ArbStiffness ?? 78000), 10000, 180000);
    const DragArea = Clamp(Number(Config.DragArea ?? 0.72), 0.25, 1.3);
    const DownforceArea = Clamp(Number(Config.LiftArea ?? 1.12), 0.0, 2.4);
    const GripScale = Clamp(Number(Config.TireGripScale ?? 1.05), 0.4, 2.2);
    const ColdPressureKpa = Clamp(Number(Config.ColdPressureKpa ?? 220), 140, 300);

    const Drivetrain = Config.Drivetrain || "AWD";
    const ShiftMode = Config.ShiftMode || "Auto";
    const AssistMode = Config.AssistMode || "Sport";
    const AssistCfg = AssistPresetConfig[AssistMode] || AssistPresetConfig.Sport;
    const UseAbs = Config.AbsEnabled !== undefined ? Boolean(Config.AbsEnabled) : AssistCfg.Abs;
    const UseTcs = Config.TcsEnabled !== undefined ? Boolean(Config.TcsEnabled) : AssistCfg.Tcs;
    const UseEsc = Config.EscEnabled !== undefined ? Boolean(Config.EscEnabled) : AssistCfg.Esc;
    const UseTorqueVec = Config.TorqueVectoring !== false;

    const RawThrottle = Clamp(Number(Controls.Throttle ?? 0), 0, 1);
    const RawBrake = Clamp(Number(Controls.Brake ?? 0), 0, 1);
    const RawSteer = Clamp(Number(Controls.Steer ?? 0), -1, 1);
    const RawHandbrake = Controls.Handbrake ? 1 : 0;

    this.ThrottleSmooth += (RawThrottle - this.ThrottleSmooth) * Math.min(1, Dt * 18);
    this.BrakeSmooth += (RawBrake - this.BrakeSmooth) * Math.min(1, Dt * 22);
    this.HandbrakeSmooth += (RawHandbrake - this.HandbrakeSmooth) * Math.min(1, Dt * 24);

    // Body basis vectors from Yaw, Pitch (+ nose up), Roll (+ right wheel up)
    const Cy = Math.cos(this.YawRad), Sy = Math.sin(this.YawRad);
    const Cp = Math.cos(this.PitchRad), Sp = Math.sin(this.PitchRad);
    const Cr = Math.cos(this.RollRad), Sr = Math.sin(this.RollRad);

    const Fwd = [Cp * Cy - Sp * Sr * Sy, Sp * Cr, -Cp * Sy - Sp * Sr * Cy];
    const Up = [-Sp * Cy - Cp * Sr * Sy, Cp * Cr, Sp * Sy - Cp * Sr * Cy];
    const Right = [Cr * Sy, Sr, Cr * Cy];

    const SpeedLong = this.Vel[0] * Fwd[0] + this.Vel[1] * Fwd[1] + this.Vel[2] * Fwd[2];
    const SpeedLat = this.Vel[0] * Right[0] + this.Vel[1] * Right[1] + this.Vel[2] * Right[2];
    const SpeedTotal = Math.hypot(this.Vel[0], this.Vel[1], this.Vel[2]);
    const SpeedKmh = SpeedTotal * 3.6;

    // Longitudinal & lateral G estimation (VehicleDynamicsSolver Stage 0)
    const RawLongG = (SpeedLong - this.PrevForwardSpeed) / (Dt * Gravity);
    const RawLatG = ((SpeedLat - this.PrevLateralSpeed) / Dt + SpeedLong * (-this.YawRate)) / Gravity;
    this.LongG += (Clamp(RawLongG, -4.5, 4.5) - this.LongG) * Math.min(1, Dt * 14);
    this.LatG += (Clamp(RawLatG, -4.5, 4.5) - this.LatG) * Math.min(1, Dt * 14);
    this.PrevForwardSpeed = SpeedLong;
    this.PrevLateralSpeed = SpeedLat;

    // Transmission & Safe Auto Reverse Dwell (NEVER snaps into reverse mid-braking!)
    let EffThrottle = this.ThrottleSmooth;
    let EffBrake = this.BrakeSmooth;

    if (ShiftMode === "Auto") {
      if (this.ActiveGearIdx <= 1) {
        this.ReverseHoldSec = 0.0;
        if (RawBrake > 0.05) {
          EffThrottle = RawBrake * 0.92;
          EffBrake = 0.0;
        } else if (RawThrottle > 0.05 && SpeedLong > -1.2) {
          this.ActiveGearIdx = 3; // Return to D1
          EffThrottle = RawThrottle;
          EffBrake = 0.0;
        } else {
          EffThrottle = 0.0;
          EffBrake = RawThrottle;
        }
      } else {
        if (this.ActiveGearIdx === 2) this.ActiveGearIdx = 3;
        if (RawBrake > 0.15 && Math.abs(SpeedLong) < 0.35 && RawThrottle < 0.05 && !Controls.Handbrake) {
          this.ReverseHoldSec += Dt;
          if (this.ReverseHoldSec >= 0.12) {
            this.ActiveGearIdx = 1; // R1 engaged cleanly after coming to standstill
            this.ReverseHoldSec = 0.0;
            EffThrottle = RawBrake * 0.92;
            EffBrake = 0.0;
          }
        } else {
          this.ReverseHoldSec = 0.0;
          if (this.ShiftPhase === "Engaged") {
            const HighLatCorner = Math.abs(this.LatG) > 0.72;
            const UpRpm = 7200 + RawThrottle * 1050;
            const DownRpm = 2450 + RawThrottle * 1400;
            if (this.Rpm > UpRpm && this.ActiveGearIdx < 8 && SpeedLong > 3.5 && !HighLatCorner) {
              this.RequestGearShift(+1, { ShiftDuration: 0.11 });
            } else if (this.Rpm < DownRpm && this.ActiveGearIdx > 3) {
              this.RequestGearShift(-1, { ShiftDuration: 0.1 });
            }
          }
        }
      }
    }

    // 3-phase DCT shift state machine
    let ShiftClutchFactor = 1.0;
    if (this.ShiftPhase !== "Engaged") {
      this.ShiftTimer -= Dt;
      if (this.ShiftPhase === "ClutchRelease") {
        ShiftClutchFactor = 0.25;
        if (this.ShiftTimer <= 0.06) {
          this.ActiveGearIdx = this.PendingGearIdx;
          this.ShiftPhase = "RevMatch";
        }
      } else if (this.ShiftPhase === "RevMatch") {
        ShiftClutchFactor = 0.45;
        if (this.ShiftTimer <= 0.0) {
          this.ShiftPhase = "Engaged";
          ShiftClutchFactor = 1.0;
        }
      }
    }

    // Variable-ratio speed-sensitive steering (keeps full 35 deg gymkhana lock at low speed,
    // limits highway front slip near optimal tire peak grip ~14-20 deg so front never washes out)
    const MaxSteer = Clamp(Number(Config.MaxSteerRad ?? 0.62), 0.3, 0.78);
    const HighSpeedAtten = 1.0 - 0.62 * Smoothstep(28.0, 165.0, SpeedKmh);
    const TargetSteer = -RawSteer * MaxSteer * HighSpeedAtten;
    const SteerRate = 6.5;
    this.SteerAngleRad += Clamp(TargetSteer - this.SteerAngleRad, -SteerRate * Dt, SteerRate * Dt);

    const WheelBase = (ControlVehicleSocketsMeters.AxleMount[0][0] - ControlVehicleSocketsMeters.AxleMount[2][0]) * Scale;
    const TrackHalf = ControlVehicleSocketsMeters.AxleMount[0][2] * Scale;
    if (Math.abs(this.SteerAngleRad) > 1e-4) {
      const TurnR = WheelBase / Math.tan(Math.abs(this.SteerAngleRad));
      const InnerAng = Math.atan2(WheelBase, Math.max(0.4, TurnR - TrackHalf));
      const OuterAng = Math.atan2(WheelBase, TurnR + TrackHalf);
      const BlendedInner = this.SteerAngleRad * 0.15 + Math.sign(this.SteerAngleRad) * InnerAng * 0.85;
      const BlendedOuter = this.SteerAngleRad * 0.15 + Math.sign(this.SteerAngleRad) * OuterAng * 0.85;
      if (this.SteerAngleRad > 0) {
        this.WheelSteerAngle[1] = BlendedInner;
        this.WheelSteerAngle[0] = BlendedOuter;
      } else {
        this.WheelSteerAngle[0] = BlendedInner;
        this.WheelSteerAngle[1] = BlendedOuter;
      }
    } else {
      this.WheelSteerAngle[0] = 0;
      this.WheelSteerAngle[1] = 0;
    }
    this.WheelSteerAngle[2] = 0;
    this.WheelSteerAngle[3] = 0;

    // Suspension equilibrium ride & natural frequency stiffness
    const RideTrim = Clamp(Number(Config.RideHeight ?? 0), -0.05, 0.1);
    const NominalRestComp = Gravity / Math.pow(2 * Math.PI * 2.0, 2) + RideTrim;
    const MaxTravel = 0.24 * Scale;
    const OmegaN = 2 * Math.PI * SpringHz;
    const CornerMassF = MassKg * FrontBias * 0.5;
    const CornerMassR = MassKg * (1 - FrontBias) * 0.5;
    const KSpringF = CornerMassF * OmegaN * OmegaN;
    const KSpringR = CornerMassR * OmegaN * OmegaN;
    const CDamperF = 2 * DampingRatio * Math.sqrt(KSpringF * CornerMassF);
    const CDamperR = 2 * DampingRatio * Math.sqrt(KSpringR * CornerMassR);

    // Stage 7: Engine + Turbo + Idle Governor + Hyperbolic Clutch Coupling
    const GearRatio = TransmissionGearRatios[this.ActiveGearIdx] || 0.0;
    const TotalRatio = GearRatio * FinalDrive;
    const DrivenWheelMask =
      Drivetrain === "AWD"
        ? [0.2, 0.2, 0.3, 0.3]
        : Drivetrain === "FWD"
          ? [0.5, 0.5, 0.0, 0.0]
          : [0.0, 0.0, 0.5, 0.5];

    let DrivenWheelOmega = 0;
    let DrivenWeightSum = 0;
    for (let I = 0; I < 4; I++) {
      if (DrivenWheelMask[I] > 0) {
        DrivenWheelOmega += this.WheelOmega[I] * DrivenWheelMask[I];
        DrivenWeightSum += DrivenWheelMask[I];
      }
    }
    DrivenWheelOmega /= Math.max(0.01, DrivenWeightSum);

    const TargetBoost =
      EffThrottle > 0.12 ? MaxBoostBar * Smoothstep(1800, 4400, this.Rpm) * EffThrottle : 0.0;
    const BoostRate = TargetBoost > this.BoostBar ? 1.0 / SpoolTau : 4.2;
    this.BoostBar += (TargetBoost - this.BoostBar) * Math.min(1, Dt * BoostRate);

    const BaseCurveTorque = SamplePiecewise(VR38TorqueCurve, this.Rpm);
    const TorqueScale = Clamp(Number(Config.PeakTorque ?? 620) / 620, 0.4, 2.0);
    const BoostMult = SamplePiecewise(TurboMultiplierCurve, this.BoostBar);
    const GrossEngineTorque = BaseCurveTorque * TorqueScale * BoostMult;
    const RevCut = this.Rpm >= RedlineRpm - 80 ? 0.0 : 1.0;

    // TCS traction slip cut
    this.TcsActive = false;
    let TcsThrottleCut = 1.0;
    if (UseTcs && EffThrottle > 0.1 && SpeedTotal > 1.5 && GearRatio > 0) {
      let PeakDriveSlip = 0;
      for (let I = 0; I < 4; I++) {
        if (DrivenWheelMask[I] > 0 && this.WheelInContact[I]) {
          PeakDriveSlip = Math.max(PeakDriveSlip, Math.abs(this.WheelSlipRatio[I]));
        }
      }
      if (PeakDriveSlip > AssistCfg.TcsMaxSlip) {
        this.TcsActive = true;
        TcsThrottleCut = Clamp(1.0 - (PeakDriveSlip - AssistCfg.TcsMaxSlip) * 4.8, 0.2, 1.0);
      }
    }

    const EngineOmega = this.Rpm * (Math.PI / 30);
    const EngineBrakingNm = 0.06 * EngineOmega + 0.00012 * EngineOmega * EngineOmega;
    const GrossCombustNm = GrossEngineTorque * EffThrottle * TcsThrottleCut * RevCut;

    // Idle governor prevents stall & keeps idle torque non-negative when at idle
    let IdleGovernorNm = 0.0;
    if (this.Rpm < IdleRpm + 160.0) {
      IdleGovernorNm = EngineBrakingNm + Math.max(0, IdleRpm - this.Rpm) * 0.45;
    }
    const EngineNetNm = Math.max(GrossCombustNm, IdleGovernorNm) - EngineBrakingNm * (1.0 - 0.55 * EffThrottle);

    // Clutch engagement: lets VR38 twin-turbo launch briskly to ~3800+ RPM without bogging,
    // locks seamlessly once moving, and DISENGAGES completely at idle/standstill/braking!
    let TargetClutch = 0.0;
    const LaunchWindow = Math.abs(TotalRatio) > 0.01 && EffThrottle > 0.02 && Math.abs(SpeedLong) < 12.0;
    if (Math.abs(TotalRatio) < 0.01) {
      TargetClutch = 0.0;
    } else if (this.ShiftPhase !== "Engaged") {
      TargetClutch = ShiftClutchFactor;
    } else if (LaunchWindow) {
      const TargetLaunchRpm = IdleRpm + 2600 * EffThrottle;
      const RpmAlpha = Smoothstep(IdleRpm + 280, TargetLaunchRpm + 900, this.Rpm);
      const SpeedAlpha = Smoothstep(0.0, 11.5, Math.abs(SpeedLong));
      TargetClutch = Clamp(Math.max(RpmAlpha, SpeedAlpha * 0.92) * Smoothstep(0.02, 0.25, EffThrottle), 0.0, 1.0);
    } else if ((EffBrake > 0.08 && Math.abs(SpeedLong) < 5.5 && EffThrottle < 0.04) || (this.Rpm < IdleRpm + 160 && EffThrottle < 0.04)) {
      TargetClutch = 0.0;
    } else {
      TargetClutch = 1.0;
    }
    const ClutchRate = TargetClutch < this.ClutchEngagement ? 35.0 : LaunchWindow ? 14.0 : 26.0;
    this.ClutchEngagement += Clamp(TargetClutch - this.ClutchEngagement, -ClutchRate * Dt, ClutchRate * Dt);

    const TransInputOmega = DrivenWheelOmega * TotalRatio;
    const SlipOmega = EngineOmega - TransInputOmega;
    const CapacityNm = 1280.0 * this.ClutchEngagement;
    const BreakawayRadS = 42.0;
    let ClutchTorqueNm = 0.0;
    if (CapacityNm > 1e-3 && Math.abs(TotalRatio) > 0.01) {
      ClutchTorqueNm = CapacityNm * (SlipOmega / Math.hypot(SlipOmega, BreakawayRadS));
      if (this.ClutchEngagement > 0.96 && Math.abs(SlipOmega) < 6.0) {
        ClutchTorqueNm = Clamp(EngineNetNm + SlipOmega * 14.0, -CapacityNm, CapacityNm);
      }
    }

    // Update engine RPM cleanly
    const CoupledInertia = this.ClutchEngagement > 0.96 ? EngineInertia + 0.35 : EngineInertia;
    let NextEngineOmega = EngineOmega + ((EngineNetNm - ClutchTorqueNm) / CoupledInertia) * Dt;
    if (this.ClutchEngagement > 0.96 && Math.abs(TotalRatio) > 0.01 && Math.abs(SpeedLong) > 3.5) {
      NextEngineOmega += (Math.max(TransInputOmega, IdleRpm * (Math.PI / 30)) - NextEngineOmega) * Math.min(1, 20.0 * Dt);
    }
    this.Rpm = Clamp(NextEngineOmega * (30 / Math.PI), IdleRpm * 0.92, RedlineRpm);

    if (this.FuelLiters > 0.1) {
      const BurnRateLps = 0.0004 + EffThrottle * (0.0038 + this.BoostBar * 0.0028);
      this.FuelLiters = Math.max(0.0, this.FuelLiters - BurnRateLps * Dt);
    }

    // Important fix: when coasting with no throttle near zero wheel speed, ClutchEngagement is 0 (and engine braking only opposes motion!),
    // so TotalAxleTorque NEVER pushes a stationary car backwards!
    const TotalAxleTorque = ClutchTorqueNm * TotalRatio * 0.92;

    let ForceWorldX = 0;
    let ForceWorldY = -MassKg * Gravity;
    let ForceWorldZ = 0;
    let TorquePitch = 0;
    let TorqueYaw = 0;
    let TorqueRoll = 0;

    // Aerodynamic Drag & Downforce
    const Rho = 1.225;
    const V2 = SpeedTotal * SpeedTotal;
    if (SpeedTotal > 0.05) {
      const DragN = 0.5 * Rho * V2 * DragArea;
      ForceWorldX -= (this.Vel[0] / SpeedTotal) * DragN;
      ForceWorldY -= (this.Vel[1] / SpeedTotal) * DragN;
      ForceWorldZ -= (this.Vel[2] / SpeedTotal) * DragN;
    }
    const DownforceN = 0.5 * Rho * V2 * DownforceArea;
    ForceWorldY -= DownforceN;

    this.AbsActive = false;
    this.EscActive = false;

    const CornerContacts = [];
    const SuspForces = [0, 0, 0, 0];

    // Pre-pass: MultiRayArc 5-point tire contact + progressive spring/damper + anti-roll bars
    for (let I = 0; I < 4; I++) {
      const Sock = ControlVehicleSocketsMeters.AxleMount[I];
      const Lx = Sock[0] * Scale;
      const Lz = Sock[2] * Scale;
      const HubWorldX = this.Pos[0] + Fwd[0] * Lx + Right[0] * Lz + Up[0] * TyreR;
      const HubWorldY = this.Pos[1] + Fwd[1] * Lx + Right[1] * Lz + Up[1] * TyreR;
      const HubWorldZ = this.Pos[2] + Fwd[2] * Lx + Right[2] * Lz + Up[2] * TyreR;

      const Cst = Math.cos(this.WheelSteerAngle[I]), Sst = Math.sin(this.WheelSteerAngle[I]);
      const SteerFwdX = Fwd[0] * Cst - Right[0] * Sst;
      const SteerFwdZ = Fwd[2] * Cst - Right[2] * Sst;
      const SfLen = Math.hypot(SteerFwdX, SteerFwdZ) || 1.0;

      const Contact = this.SampleMultiRayTireContact(
        HubWorldX,
        HubWorldY,
        HubWorldZ,
        SteerFwdX / SfLen,
        SteerFwdZ / SfLen,
        TyreR,
        NominalRestComp,
      );
      CornerContacts[I] = Contact;
      this.WheelGroundY[I] = Contact.GroundY;
      this.WheelSurfaceCode[I] = Contact.SurfaceCode;

      if (Contact.Compression > 0.0) {
        this.WheelInContact[I] = true;
        this.WheelPrevComp[I] = this.WheelCompression[I];
        this.WheelCompression[I] = Clamp(Contact.Compression, 0.0, MaxTravel);
        const CompVel = (this.WheelCompression[I] - this.WheelPrevComp[I]) / Dt;
        const IsFront = I < 2;
        const K = IsFront ? KSpringF : KSpringR;
        const C = IsFront ? CDamperF : CDamperR;
        const TravelFrac = this.WheelCompression[I] / MaxTravel;
        const Digressive =
          1.0 + 0.55 * TravelFrac * TravelFrac + (TravelFrac > 0.85 ? 5.2 * Math.pow(TravelFrac - 0.85, 2) : 0.0);
        const FSpring = Math.max(0.0, K * this.WheelCompression[I] * Digressive + C * CompVel);
        SuspForces[I] = FSpring;
        this.WheelVisualYOffset[I] = Clamp(Contact.GroundY + TyreR - HubWorldY, -0.12 * Scale, 0.2 * Scale);
      } else {
        this.WheelInContact[I] = false;
        this.WheelPrevComp[I] = this.WheelCompression[I];
        this.WheelCompression[I] = Math.max(0.0, this.WheelCompression[I] - Dt * 1.4);
        SuspForces[I] = 0.0;
        this.WheelVisualYOffset[I] = -0.12 * Scale;
      }
    }

    // Anti-roll bars coupling Left-Right
    const FrontRollDelta = this.WheelCompression[0] - this.WheelCompression[1];
    const RearRollDelta = this.WheelCompression[2] - this.WheelCompression[3];
    const FrontArbForce = (ArbStiffness / Math.max(0.6, TrackHalf * 2)) * FrontRollDelta * 0.26;
    const RearArbForce = (ArbStiffness / Math.max(0.6, TrackHalf * 2)) * RearRollDelta * 0.26;
    if (this.WheelInContact[0] && this.WheelInContact[1]) {
      SuspForces[0] = Math.max(0, SuspForces[0] + FrontArbForce);
      SuspForces[1] = Math.max(0, SuspForces[1] - FrontArbForce);
    }
    if (this.WheelInContact[2] && this.WheelInContact[3]) {
      SuspForces[2] = Math.max(0, SuspForces[2] + RearArbForce);
      SuspForces[3] = Math.max(0, SuspForces[3] - RearArbForce);
    }

    // ESC body-slip stability intervention (only fires when chassis actually oversteers/slides past threshold)
    const ExpectedYawRate = SpeedLong > 3.5 ? (SpeedLong * Math.tan(this.SteerAngleRad)) / Math.max(1.2, WheelBase) : 0;
    const SlipBodyDeg = Math.abs((Math.atan2(SpeedLat, Math.max(2.5, Math.abs(SpeedLong))) * 180) / Math.PI);
    const YawError = this.YawRate - ExpectedYawRate;
    const TriggerEsc = UseEsc && SpeedKmh > 25 && SlipBodyDeg > AssistCfg.EscCritDeg;
    if (TriggerEsc) this.EscActive = true;

    // Differential & Stage 8 Tire Traction (Karnopp Stiction + Combined MF6.1)
    for (let I = 0; I < 4; I++) {
      const Sock = ControlVehicleSocketsMeters.AxleMount[I];
      const Lx = Sock[0] * Scale;
      const Lz = Sock[2] * Scale;
      const CornerW = [Fwd[0] * Lx + Right[0] * Lz, Fwd[1] * Lx + Right[1] * Lz, Fwd[2] * Lx + Right[2] * Lz];

      const VCornerX = this.Vel[0] + this.YawRate * CornerW[2];
      const VCornerY = this.Vel[1] + this.PitchRate * Lx + this.RollRate * Lz;
      const VCornerZ = this.Vel[2] - this.YawRate * CornerW[0];

      const Surf = CornerContacts[I];
      const Nrm = Surf.Normal;
      const Fn = SuspForces[I];
      this.WheelLoadN[I] = Fn;

      // Exact 3D tangent plane wheel basis (VehicleDynamicsSolver Stage 8!)
      const Cst = Math.cos(this.WheelSteerAngle[I]), Sst = Math.sin(this.WheelSteerAngle[I]);
      const RawWFwd = [
        Fwd[0] * Cst - Right[0] * Sst,
        Fwd[1] * Cst - Right[1] * Sst,
        Fwd[2] * Cst - Right[2] * Sst,
      ];
      const FwdDotN = RawWFwd[0] * Nrm[0] + RawWFwd[1] * Nrm[1] + RawWFwd[2] * Nrm[2];
      let WFwdX = RawWFwd[0] - Nrm[0] * FwdDotN;
      let WFwdY = RawWFwd[1] - Nrm[1] * FwdDotN;
      let WFwdZ = RawWFwd[2] - Nrm[2] * FwdDotN;
      const WFL = Math.hypot(WFwdX, WFwdY, WFwdZ) || 1.0;
      WFwdX /= WFL; WFwdY /= WFL; WFwdZ /= WFL;
      // WRight = cross(WFwd, Nrm) (in Y-up, +X x +Y = +Z!)
      let WRightX = WFwdY * Nrm[2] - WFwdZ * Nrm[1];
      let WRightY = WFwdZ * Nrm[0] - WFwdX * Nrm[2];
      let WRightZ = WFwdX * Nrm[1] - WFwdY * Nrm[0];
      const WRL = Math.hypot(WRightX, WRightY, WRightZ) || 1.0;
      WRightX /= WRL; WRightY /= WRL; WRightZ /= WRL;

      const VLong = VCornerX * WFwdX + VCornerY * WFwdY + VCornerZ * WFwdZ;
      const VLat = VCornerX * WRightX + VCornerY * WRightY + VCornerZ * WRightZ;
      const VContact = Math.hypot(VLong, VLat);

      const AmbientTempC = 22.0;
      const TDiff = this.WheelTreadTempC[I] - 82.0;
      const ThermalFactor =
        this.WheelTreadTempC[I] < 82.0
          ? 0.9 + (this.WheelTreadTempC[I] - 20.0) * 0.0016
          : Math.max(0.68, 1.0 - TDiff * 0.0032);
      const PressureFactor = 1.0 - Math.abs(ColdPressureKpa - 220) / 850.0;
      const NominalLoad = MassKg * Gravity * 0.25;
      const Dfz = (Fn - NominalLoad) / Math.max(1000, NominalLoad);
      const LoadSens = Clamp(1.0 - 0.08 * Math.abs(Dfz), 0.6, 1.08);
      const MuTotal = Surf.Grip * GripScale * ThermalFactor * PressureFactor * LoadSens;

      // Drive torque with LSD + Torque Vectoring
      let WheelDriveTorque = TotalAxleTorque * DrivenWheelMask[I];
      if (DrivenWheelMask[I] > 0) {
        const Partner = I % 2 === 0 ? I + 1 : I - 1;
        const OmegaDiff = this.WheelOmega[Partner] - this.WheelOmega[I];
        WheelDriveTorque += Clamp(OmegaDiff * 28, -220, 220);
        if (UseTorqueVec && I >= 2) {
          const TvBias = Clamp(-this.SteerAngleRad * 720, -420, 420) * (I === 2 ? -1 : 1) * EffThrottle;
          WheelDriveTorque += TvBias;
        }
      }

      // Hydraulic brake line pressure slew (65 MPa/s rise, 90 MPa/s fall) + ABS + ESC
      const MaxFootBar = I < 2 ? 1.0 : 0.78;
      let TargetBrakeCmd = Clamp(Math.max(EffBrake * MaxFootBar, I >= 2 ? this.HandbrakeSmooth : 0), 0, 1);
      if (UseAbs && EffBrake > 0.1 && this.HandbrakeSmooth < 0.05 && SpeedTotal > 2.2 && this.WheelSlipRatio[I] < -0.26 && this.WheelInContact[I]) {
        this.AbsActive = true;
        TargetBrakeCmd *= 0.72 + 0.18 * (0.5 + 0.5 * Math.sin(this.SimTimeSec * 52));
      }
      const SlewRate = TargetBrakeCmd >= this.WheelBrakePressure[I] ? 24.0 : 28.0;
      this.WheelBrakePressure[I] += Clamp(TargetBrakeCmd - this.WheelBrakePressure[I], -SlewRate * Dt, SlewRate * Dt);

      const BrakeFade = this.WheelBrakeTempC[I] > 520 ? Math.max(0.75, 1.0 - (this.WheelBrakeTempC[I] - 520) * 0.0007) : 1.0;
      const MaxBrakeNm = I < 2 ? 6400 : 5400;
      let BrakeTorque = this.WheelBrakePressure[I] * MaxBrakeNm * BrakeFade;
      if (TriggerEsc && ((YawError > 0 && I === 0) || (YawError < 0 && I === 1))) {
        BrakeTorque += Math.min(2600, Math.abs(YawError) * AssistCfg.EscGain);
      }

      if (!this.WheelInContact[I] || Fn <= 1.0) {
        this.WheelSlipRatio[I] = 0;
        this.WheelSlipAngle[I] = 0;
        this.WheelRegime[I] = "Airborne";
        const WheelInertia = 1.45;
        let NextOmega = this.WheelOmega[I] + (WheelDriveTorque / WheelInertia) * Dt;
        if (BrakeTorque > 1.0) {
          const MaxBrakeDelta = (BrakeTorque / WheelInertia) * Dt;
          NextOmega = Math.abs(NextOmega) <= MaxBrakeDelta ? 0.0 : NextOmega - Math.sign(NextOmega) * MaxBrakeDelta;
        }
        this.WheelOmega[I] = Clamp(NextOmega * Math.exp(-0.4 * Dt), -220, 220);
        this.WheelSpinAngle[I] -= this.WheelOmega[I] * Dt;
        this.WheelBrakeTempC[I] += (AmbientTempC + 25 - this.WheelBrakeTempC[I]) * Dt * 0.04;
        continue;
      }

      // STAGE 8 KARNOPP 3-REGIME STATIC STICTION HOLD (Eliminates all backwards creep & slope rollback!)
      const CornerEffMass = I < 2 ? CornerMassF : CornerMassR;
      const DriveForceN = WheelDriveTorque / Math.max(0.1, TyreR);
      const BrakeForceCapN = BrakeTorque / Math.max(0.1, TyreR);
      const FrictionBudgetN = Fn * Math.max(MuTotal, 0.85) * 0.98;
      const AutoHillHold = EffThrottle < 0.025 && Math.abs(DriveForceN) < 120.0;
      const WheelBraked = BrakeTorque > 30.0 || (this.HandbrakeSmooth > 0.4 && I >= 2);

      let Fx = 0;
      let Fy = 0;

      if (VContact < 0.42 && (WheelBraked || AutoHillHold)) {
        // Exact gravity tangent along contact plane that tires must cancel to hold stationary on slopes/ramps
        const SlopeLongN = CornerEffMass * Gravity * WFwdY; // -dot((0,-g,0), WFwd) = +g * WFwd.y
        const SlopeLatN = CornerEffMass * Gravity * WRightY;
        const HoldGain = 0.65 / Math.max(Dt, 1e-3);

        let ReqLatN = Clamp(-CornerEffMass * VLat * HoldGain + SlopeLatN, -FrictionBudgetN, FrictionBudgetN);
        const BrakeHolding = WheelBraked || (AutoHillHold && this.ActiveGearIdx !== 2);
        let ReqLongN;
        if (BrakeHolding) {
          const MaxHoldLong = Math.min(FrictionBudgetN, Math.max(BrakeForceCapN, 1850.0));
          ReqLongN = Clamp(-CornerEffMass * VLong * HoldGain + SlopeLongN + DriveForceN, -MaxHoldLong, MaxHoldLong);
        } else {
          ReqLongN = Clamp(DriveForceN, -FrictionBudgetN, FrictionBudgetN);
        }

        const ReqMag = Math.hypot(ReqLongN, ReqLatN);
        if (ReqMag > FrictionBudgetN && ReqMag > 1e-3) {
          const S = FrictionBudgetN / ReqMag;
          ReqLongN *= S;
          ReqLatN *= S;
          this.WheelRegime[I] = "StaticLat";
        } else {
          this.WheelRegime[I] = BrakeHolding ? "StaticFull" : "StaticLat";
        }

        Fx = ReqLongN;
        Fy = ReqLatN;
        this.WheelSlipRatio[I] = 0;
        this.WheelSlipAngle[I] = 0;
        this.WheelOmega[I] = BrakeHolding ? 0.0 : VLong / Math.max(0.1, TyreR);
        this.WheelSpinAngle[I] -= this.WheelOmega[I] * Dt;
      } else {
        // KINETIC REGIME: Pacejka MF6.1 combined slip + brake zero-crossing wheel clamp
        this.WheelRegime[I] = "Kinetic";
        const VWheel = this.WheelOmega[I] * TyreR;
        const Denom = Math.max(Math.abs(VLong), Math.abs(VWheel), 1.0);
        const TargetSlipRatio = Clamp((VWheel - VLong) / Denom, -1.2, 1.5);
        const TargetSlipAngle = Math.atan2(-VLat, Math.max(Math.abs(VLong), 1.0));

        const TauRelax = 0.24 / Math.max(VContact, 2.2);
        const AlphaBlend = Dt / (TauRelax + Dt);
        this.WheelSlipRatio[I] += (TargetSlipRatio - this.WheelSlipRatio[I]) * AlphaBlend;
        this.WheelSlipAngle[I] += (TargetSlipAngle - this.WheelSlipAngle[I]) * AlphaBlend;

        const FxPure = Fn * MuTotal * EvaluatePacejkaPure(this.WheelSlipRatio[I], 14.5, 1.62, 1.12, -0.18);
        const FyPure = Fn * MuTotal * EvaluatePacejkaPure(this.WheelSlipAngle[I], 9.2, 1.42, 1.12, -0.22);

        // MF6.1 Cosine combined-slip weighting Gx_alpha & Gy_kappa
        const Bxa = 12.5 * Math.cos(Math.atan(10.5 * this.WheelSlipRatio[I]));
        const Gxa = Clamp(Math.cos(1.06 * Math.atan(Bxa * this.WheelSlipAngle[I])), 0.18, 1.0);
        const Byk = 10.2 * Math.cos(Math.atan(8.5 * this.WheelSlipAngle[I]));
        const Gyk = Clamp(Math.cos(1.05 * Math.atan(Byk * this.WheelSlipRatio[I])), 0.18, 1.0);

        Fx = FxPure * Gxa;
        Fy = FyPure * Gyk;

        const RollingN = Surf.RollingDrag * Fn * (Math.abs(VLong) > 0.05 ? Math.sign(VLong) : VLong * 20);
        Fx -= RollingN;

        // Implicit Newton-stabilized wheel spin + explicit brake zero-crossing clamp (never oscillates or accelerates backwards!)
        if (DrivenWheelMask[I] > 0 && Math.abs(TotalRatio) > 0.1) {
          const MaxWheelFromEngine = (this.Rpm * Math.PI) / 30 / Math.abs(TotalRatio) + 12.0;
          const Excess = Math.abs(this.WheelOmega[I]) - MaxWheelFromEngine;
          if (Excess > 0 && WheelDriveTorque * Math.sign(TotalRatio) > 0) {
            WheelDriveTorque *= Math.max(0, 1.0 - Excess * 0.15);
          }
        }
        const WheelInertia = 1.65 + (DrivenWheelMask[I] > 0 ? EngineInertia * TotalRatio * TotalRatio * 0.035 * this.ClutchEngagement : 0);
        const RoadReactionTq = Fx * TyreR;
        const ImplicitTireDamp = (Fn * MuTotal * 14.5 * Gxa * TyreR * TyreR) / Math.max(Math.abs(VLong), Math.abs(VWheel), 1.8);
        const DriveOnlyOmega = this.WheelOmega[I] + ((WheelDriveTorque - RoadReactionTq) * Dt) / (WheelInertia + ImplicitTireDamp * Dt);
        let NextOmega = DriveOnlyOmega;
        if (BrakeTorque > 1.0) {
          const MaxBrakeDelta = (BrakeTorque / WheelInertia) * Dt;
          NextOmega =
            Math.abs(DriveOnlyOmega) <= MaxBrakeDelta ? 0.0 : DriveOnlyOmega - Math.sign(DriveOnlyOmega) * MaxBrakeDelta;
        }
        this.WheelOmega[I] = Clamp(NextOmega, -220, 220);
        this.WheelSpinAngle[I] -= this.WheelOmega[I] * Dt;

        const SlipWork = Math.abs(Fx * (VWheel - VLong)) + Math.abs(Fy * VLat);
        this.WheelTreadTempC[I] = Clamp(
          this.WheelTreadTempC[I] + (SlipWork * 0.00018 - (this.WheelTreadTempC[I] - AmbientTempC - 18) * 0.028) * Dt,
          20,
          148,
        );
      }

      const BrakeHeat = Math.abs(BrakeTorque * this.WheelOmega[I]) * 0.00055;
      this.WheelBrakeTempC[I] = Clamp(
        this.WheelBrakeTempC[I] + (BrakeHeat - (this.WheelBrakeTempC[I] - AmbientTempC - 35) * 0.055) * Dt,
        24,
        780,
      );

      // Sum full 3D contact-plane forces (Normal + 3D WheelForward*Fx + 3D WheelRight*Fy)
      const PatchForceX = Nrm[0] * Fn + WFwdX * Fx + WRightX * Fy;
      const PatchForceY = Nrm[1] * Fn + WFwdY * Fx + WRightY * Fy;
      const PatchForceZ = Nrm[2] * Fn + WFwdZ * Fx + WRightZ * Fy;

      ForceWorldX += PatchForceX;
      ForceWorldY += PatchForceY;
      ForceWorldZ += PatchForceZ;

      TorqueYaw += CornerW[2] * PatchForceX - CornerW[0] * PatchForceZ;
      const FLongBody = PatchForceX * Fwd[0] + PatchForceZ * Fwd[2];
      const FLatBody = PatchForceX * Right[0] + PatchForceZ * Right[2];
      TorquePitch += Lx * PatchForceY + 0.42 * Scale * FLongBody;
      TorqueRoll += Lz * PatchForceY + 0.42 * Scale * FLatBody;
    }

    // Integrate linear dynamics
    this.Vel[0] += (ForceWorldX / MassKg) * Dt;
    this.Vel[1] += (ForceWorldY / MassKg) * Dt;
    this.Vel[2] += (ForceWorldZ / MassKg) * Dt;

    this.Pos[0] += this.Vel[0] * Dt;
    this.Pos[1] += this.Vel[1] * Dt;
    this.Pos[2] += this.Vel[2] * Dt;

    // Ground penetration floor guard
    const CenterSurf = EvaluateTrainingAreaTerrain(this.Pos[0], this.Pos[2]);
    if (this.Pos[1] < CenterSurf.Height - 0.03) {
      this.Pos[1] = CenterSurf.Height - 0.03;
      if (this.Vel[1] < 0) this.Vel[1] = 0;
    }

    // Angular yaw inertia
    const IYaw = MassKg * 1.92 * Scale * Scale;
    this.YawRate += (TorqueYaw / IYaw) * Dt;
    this.YawRate *= Math.exp(-0.22 * Dt);

    // 2D SAT RIGID-BODY COLLISION RESOLUTION (Perimeter walls, towers, tunnel, pit complex, containers, parked cars!)
    this.ResolveObstacleCollisions(MassKg, IYaw, Scale);

    this.YawRad += this.YawRate * Dt;

    // Pitch & Roll restoring torque toward surface slope equilibrium
    const IPitch = MassKg * 1.78 * Scale * Scale;
    const IRoll = MassKg * 0.62 * Scale * Scale;
    const TargetPitch =
      ((CornerContacts[0].GroundY + CornerContacts[1].GroundY) - (CornerContacts[2].GroundY + CornerContacts[3].GroundY)) *
      0.5 /
      Math.max(1.2, WheelBase);
    const TargetRoll =
      ((CornerContacts[0].GroundY + CornerContacts[2].GroundY) - (CornerContacts[1].GroundY + CornerContacts[3].GroundY)) *
      0.5 /
      Math.max(0.8, TrackHalf * 2);

    this.PitchRate +=
      ((TorquePitch - (this.PitchRad - Clamp(TargetPitch, -0.45, 0.45)) * MassKg * 6.5 - this.PitchRate * MassKg * 2.2) / IPitch) * Dt;
    this.RollRate +=
      ((TorqueRoll - (this.RollRad - Clamp(TargetRoll, -0.35, 0.35)) * MassKg * 9.5 - this.RollRate * MassKg * 2.8) / IRoll) * Dt;

    this.PitchRad = Clamp(this.PitchRad + this.PitchRate * Dt, -0.52, 0.52);
    this.RollRad = Clamp(this.RollRad + this.RollRate * Dt, -0.38, 0.38);

    const BrakingIntensity = Math.max(RawBrake, RawHandbrake, this.EscActive ? 0.55 : 0);
    this.BrakeLightBoost = 1.0 + BrakingIntensity * 2.85;
  }

  ResolveObstacleCollisions(MassKg, IYaw, Scale) {
    const CarHalfX = ControlVehicleSocketsMeters.BodyHalfExtents[0] * Scale; // 2.364 m
    const CarHalfZ = ControlVehicleSocketsMeters.BodyHalfExtents[2] * Scale; // 0.950 m
    const CarMinY = this.Pos[1] + 0.18 * Scale;
    const CarMaxY = this.Pos[1] + 1.55 * Scale;
    const Restitution = 0.24;

    const ApplyHit = (Hit) => {
      this.Pos[0] += Hit.Nx * Hit.Overlap;
      this.Pos[2] += Hit.Nz * Hit.Overlap;
      const Rx = Hit.ContactX - this.Pos[0];
      const Rz = Hit.ContactZ - this.Pos[2];
      // V_contact = Vel + (0, YawRate, 0) x (Rx, 0, Rz) = (VelX + YawRate*Rz, VelZ - YawRate*Rx)
      const Vcx = this.Vel[0] + this.YawRate * Rz;
      const Vcz = this.Vel[2] - this.YawRate * Rx;
      const Vn = Vcx * Hit.Nx + Vcz * Hit.Nz;
      if (Vn < 0) {
        const CrossR = Rz * Hit.Nx - Rx * Hit.Nz;
        const InvMassEff = 1 / MassKg + (CrossR * CrossR) / Math.max(100, IYaw);
        const J = (-(1 + Restitution) * Vn) / InvMassEff;
        this.Vel[0] += (J * Hit.Nx) / MassKg;
        this.Vel[2] += (J * Hit.Nz) / MassKg;
        this.YawRate += (CrossR * J) / Math.max(100, IYaw);

        // Wall scrape tangential friction
        const Tx = -Hit.Nz, Tz = Hit.Nx;
        const Vt = Vcx * Tx + Vcz * Tz;
        const FrictionJ = Clamp(-Vt * MassKg * 0.28, -Math.abs(J) * 0.45, Math.abs(J) * 0.45);
        this.Vel[0] += (FrictionJ * Tx) / MassKg;
        this.Vel[2] += (FrictionJ * Tz) / MassKg;
      }
    };

    const Cy = Math.cos(this.YawRad), Sy = Math.sin(this.YawRad);
    const FwdX = Cy, FwdZ = -Sy;
    const RightX = Sy, RightZ = Cy;

    // 1) All 4 corners + center perimeter wall clamping against TrainingAreaColliders.ArenaWallInnerLimit (60.5 m)
    const WallR = TrainingAreaColliders.ArenaWallInnerLimit;
    const CornerExtentX = Math.abs(FwdX) * CarHalfX + Math.abs(RightX) * CarHalfZ;
    const CornerExtentZ = Math.abs(FwdZ) * CarHalfX + Math.abs(RightZ) * CarHalfZ;

    if (this.Pos[0] + CornerExtentX > WallR) {
      const Over = this.Pos[0] + CornerExtentX - WallR;
      const NoseSign = FwdX >= 0 ? 1 : -1;
      const SideSign = RightX >= 0 ? 1 : -1;
      ApplyHit({
        Overlap: Over,
        Nx: -1,
        Nz: 0,
        ContactX: this.Pos[0] + CornerExtentX,
        ContactZ: this.Pos[2] + NoseSign * FwdZ * CarHalfX + SideSign * RightZ * CarHalfZ,
      });
    } else if (this.Pos[0] - CornerExtentX < -WallR) {
      const Over = -WallR - (this.Pos[0] - CornerExtentX);
      const NoseSign = FwdX <= 0 ? 1 : -1;
      const SideSign = RightX <= 0 ? 1 : -1;
      ApplyHit({
        Overlap: Over,
        Nx: 1,
        Nz: 0,
        ContactX: this.Pos[0] - CornerExtentX,
        ContactZ: this.Pos[2] + NoseSign * FwdZ * CarHalfX + SideSign * RightZ * CarHalfZ,
      });
    }
    if (this.Pos[2] + CornerExtentZ > WallR) {
      const Over = this.Pos[2] + CornerExtentZ - WallR;
      const NoseSign = FwdZ >= 0 ? 1 : -1;
      const SideSign = RightZ >= 0 ? 1 : -1;
      ApplyHit({
        Overlap: Over,
        Nx: 0,
        Nz: -1,
        ContactX: this.Pos[0] + NoseSign * FwdX * CarHalfX + SideSign * RightX * CarHalfZ,
        ContactZ: this.Pos[2] + CornerExtentZ,
      });
    } else if (this.Pos[2] - CornerExtentZ < -WallR) {
      const Over = -WallR - (this.Pos[2] - CornerExtentZ);
      const NoseSign = FwdZ <= 0 ? 1 : -1;
      const SideSign = RightZ <= 0 ? 1 : -1;
      ApplyHit({
        Overlap: Over,
        Nx: 0,
        Nz: 1,
        ContactX: this.Pos[0] + NoseSign * FwdX * CarHalfX + SideSign * RightX * CarHalfZ,
        ContactZ: this.Pos[2] - CornerExtentZ,
      });
    }

    // 2) All interior solid Box colliders (pit complex, tunnel walls, containers, gantry pillars, chicane walls)
    for (const Box of TrainingAreaColliders.Boxes) {
      if (CarMaxY < Box.MinY || CarMinY > Box.MaxY) continue;
      const Hit = TestObbVsObb(this.Pos[0], this.Pos[2], FwdX, FwdZ, RightX, RightZ, CarHalfX, CarHalfZ, Box);
      if (Hit) ApplyHit(Hit);
    }

    // 3) Parked Paddock Vehicles (OBB-vs-OBB)
    for (const Car of TrainingAreaColliders.ParkedVehicles) {
      if (CarMinY > Car.MaxY) continue;
      const Hit = TestObbVsObb(this.Pos[0], this.Pos[2], FwdX, FwdZ, RightX, RightZ, CarHalfX, CarHalfZ, {
        ...Car,
        YawRad: (Car.YawDeg * Math.PI) / 180,
      });
      if (Hit) ApplyHit(Hit);
    }

    // 4) Cylindrical Floodlight Towers & Tyre Wall Stacks
    for (const Circ of TrainingAreaColliders.Circles) {
      if (CarMinY > Circ.MaxY) continue;
      const Hit = TestObbVsCircle(this.Pos[0], this.Pos[2], FwdX, FwdZ, RightX, RightZ, CarHalfX, CarHalfZ, Circ);
      if (Hit) ApplyHit(Hit);
    }
  }

  StepConesAndEffects(Dt) {
    const Cy = Math.cos(this.YawRad), Sy = Math.sin(this.YawRad);
    const FwdX = Cy, FwdZ = -Sy;
    const RightX = Sy, RightZ = Cy;

    const CarHalfX = ControlVehicleSocketsMeters.BodyHalfExtents[0] * this.Scale;
    const CarHalfZ = ControlVehicleSocketsMeters.BodyHalfExtents[2] * this.Scale;
    const ConeR = 0.22;
    const WallR = TrainingAreaColliders.ArenaWallInnerLimit - 0.35;

    // 1) Interactive Cone Physics with exact Terrain height + exact tilted minimum-vertex floor clearance!
    let KnockedTotal = 0;
    for (const Cone of this.Cones) {
      // Test car OBB vs cone circle
      const Hit = TestObbVsCircle(this.Pos[0], this.Pos[2], FwdX, FwdZ, RightX, RightZ, CarHalfX, CarHalfZ, {
        Cx: Cone.Pos[0],
        Cz: Cone.Pos[2],
        Radius: ConeR,
      });
      if (Hit && this.Pos[1] < Cone.Pos[1] + 0.85) {
        // Push cone cleanly outside car chassis perimeter (note: Hit.Nx points from circle -> car, so cone moves -Hit.Nx!)
        Cone.Pos[0] -= Hit.Nx * (Hit.Overlap + 0.04);
        Cone.Pos[2] -= Hit.Nz * (Hit.Overlap + 0.04);
        const CarSpeed = Math.hypot(this.Vel[0], this.Vel[2]);
        const Push = Math.max(3.6, CarSpeed * 1.25);
        Cone.Vel[0] = this.Vel[0] * 0.78 - Hit.Nx * Push * 0.65;
        Cone.Vel[1] = Math.max(Cone.Vel[1], 1.65 + Math.min(2.2, CarSpeed * 0.14));
        Cone.Vel[2] = this.Vel[2] * 0.78 - Hit.Nz * Push * 0.65;
        const DirLen = Math.hypot(Cone.Vel[0], Cone.Vel[2]) || 1;
        Cone.TipDirX = Cone.Vel[0] / DirLen;
        Cone.TipDirZ = Cone.Vel[2] / DirLen;
        Cone.TipVel = Math.max(Cone.TipVel, 5.5 + CarSpeed * 0.4);
        Cone.Knocked = true;
      }

      if (Cone.Knocked) {
        KnockedTotal += 1;
        Cone.Vel[1] -= 9.81 * Dt;
        Cone.Pos[0] += Cone.Vel[0] * Dt;
        Cone.Pos[1] += Cone.Vel[1] * Dt;
        Cone.Pos[2] += Cone.Vel[2] * Dt;

        // Keep knocked cones inside arena walls & off solid boxes
        if (Cone.Pos[0] > WallR) { Cone.Pos[0] = WallR; Cone.Vel[0] = -Math.abs(Cone.Vel[0]) * 0.4; }
        else if (Cone.Pos[0] < -WallR) { Cone.Pos[0] = -WallR; Cone.Vel[0] = Math.abs(Cone.Vel[0]) * 0.4; }
        if (Cone.Pos[2] > WallR) { Cone.Pos[2] = WallR; Cone.Vel[2] = -Math.abs(Cone.Vel[2]) * 0.4; }
        else if (Cone.Pos[2] < -WallR) { Cone.Pos[2] = -WallR; Cone.Vel[2] = Math.abs(Cone.Vel[2]) * 0.4; }

        // Topple cone cleanly along impact Yaw direction using Incline = -TipAngle (zero gimbal distortion!)
        const TargetTip = 1.36;
        if (Cone.TipAngle < TargetTip) {
          Cone.TipVel += 9.5 * Dt;
          Cone.TipAngle = Math.min(TargetTip, Cone.TipAngle + Cone.TipVel * Dt);
          if (Cone.TipAngle >= TargetTip) Cone.TipVel *= -0.15;
        } else {
          Cone.TipAngle = TargetTip;
        }
        Cone.YawRad = Math.atan2(-Cone.TipDirZ, Cone.TipDirX);
        Cone.TiltZ = -Cone.TipAngle;
        Cone.TiltX = 0.0;

        // Bounce knocked cones cleanly off interior solid boxes too
        for (const Box of TrainingAreaColliders.Boxes) {
          if (Cone.Pos[1] > Box.MaxY || Cone.Pos[1] + 0.4 < Box.MinY) continue;
          const BoxHit = TestObbVsCircle(Box.Cx, Box.Cz, Math.cos(Box.YawRad || 0), -Math.sin(Box.YawRad || 0), Math.sin(Box.YawRad || 0), Math.cos(Box.YawRad || 0), Box.HalfX, Box.HalfZ, {
            Cx: Cone.Pos[0],
            Cz: Cone.Pos[2],
            Radius: ConeR,
          });
          if (BoxHit) {
            Cone.Pos[0] -= BoxHit.Nx * (BoxHit.Overlap + 0.02);
            Cone.Pos[2] -= BoxHit.Nz * (BoxHit.Overlap + 0.02);
            const VDot = Cone.Vel[0] * (-BoxHit.Nx) + Cone.Vel[2] * (-BoxHit.Nz);
            if (VDot < 0) {
              Cone.Vel[0] -= 1.45 * VDot * (-BoxHit.Nx);
              Cone.Vel[2] -= 1.45 * VDot * (-BoxHit.Nz);
            }
          }
        }

        const Terr = EvaluateTrainingAreaTerrain(Cone.Pos[0], Cone.Pos[2]);
        const MinLocalY = ComputeConeMinLocalY(Cone.TiltZ, Cone.TiltX);
        const FloorY = Terr.Height - MinLocalY + 0.004;
        if (Cone.Pos[1] <= FloorY) {
          Cone.Pos[1] = FloorY;
          if (Cone.Vel[1] < 0) Cone.Vel[1] = -Cone.Vel[1] * 0.25;
          Cone.Vel[0] *= Math.exp(-4.5 * Dt);
          Cone.Vel[2] *= Math.exp(-4.5 * Dt);
        }
      } else {
        // Upright cones always sit cleanly on terrain height
        const Terr = EvaluateTrainingAreaTerrain(Cone.Pos[0], Cone.Pos[2]);
        Cone.Pos[1] = Terr.Height;
      }
    }
    this.ConesKnocked = KnockedTotal;

    // 2) Live Proving Ground Challenge Metrics (0-100 Launch, Jump Air-Time, Drift Score)
    const SpeedKmh = Math.hypot(this.Vel[0], this.Vel[1], this.Vel[2]) * 3.6;
    if (SpeedKmh < 1.5 && this.ThrottleSmooth < 0.05) {
      this.LaunchTiming = false;
      this.LaunchTimerSec = 0;
    } else {
      if (!this.LaunchTiming && SpeedKmh < 8.0 && this.ThrottleSmooth > 0.5) {
        this.LaunchTiming = true;
        this.LaunchTimerSec = 0;
        this.ZeroToHundredSec = null;
      }
      if (this.LaunchTiming) {
        this.LaunchTimerSec += Dt;
        if (SpeedKmh >= 100.0 && this.ZeroToHundredSec === null) {
          this.ZeroToHundredSec = this.LaunchTimerSec;
          this.LaunchTiming = false;
        }
      }
    }

    const Airborne = this.WheelInContact.every((C) => !C);
    if (Airborne) {
      this.AirTimeSec += Dt;
      if (this.AirTimeSec > this.BestJumpSec) this.BestJumpSec = this.AirTimeSec;
    } else {
      this.AirTimeSec = 0;
    }

    const CyYaw = Math.cos(this.YawRad), SyYaw = Math.sin(this.YawRad);
    const SpeedLat = Math.abs(this.Vel[0] * SyYaw + this.Vel[2] * CyYaw);
    if (!Airborne && SpeedKmh > 18.0 && SpeedLat > 3.2) {
      this.LiveDriftPts += SpeedLat * 32.0 * Dt;
    } else if (this.LiveDriftPts > 0) {
      this.DriftScore += Math.round(this.LiveDriftPts);
      this.LiveDriftPts = 0;
    }

    // 3) Terrain-conforming Tire Skid Marks & Tire Smoke Plumes
    for (let I = 0; I < 4; I++) {
      const Sock = ControlVehicleSocketsMeters.AxleMount[I];
      const Lx = Sock[0] * this.Scale;
      const Lz = Sock[2] * this.Scale;
      const Wx = this.Pos[0] + FwdX * Lx + RightX * Lz;
      const Wz = this.Pos[2] + FwdZ * Lx + RightZ * Lz;
      const Wy = this.WheelGroundY[I] + 0.022;

      const SlipMag = Math.hypot(this.WheelSlipRatio[I], Math.sin(this.WheelSlipAngle[I]) * 1.4);
      const IsSlipping = this.WheelInContact[I] && SlipMag > 0.22 && Math.hypot(this.Vel[0], this.Vel[2]) > 2.2;
      if (IsSlipping && this.PrevWheelWorldPos[I]) {
        const P0 = this.PrevWheelWorldPos[I];
        if (Math.hypot(Wx - P0[0], Wz - P0[2]) > 0.14) {
          this.SkidSegments.push({
            A: P0,
            B: [Wx, Wy, Wz],
            Rx: RightX * 0.14 * this.Scale,
            Rz: RightZ * 0.14 * this.Scale,
            Alpha: Clamp((SlipMag - 0.18) * 0.9, 0.25, 0.78),
            SurfaceCode: this.WheelSurfaceCode[I],
          });
          if (this.SkidSegments.length > 520) this.SkidSegments.shift();
          this.PrevWheelWorldPos[I] = [Wx, Wy, Wz];
        }
      } else {
        this.PrevWheelWorldPos[I] = IsSlipping ? [Wx, Wy, Wz] : null;
      }

      if (IsSlipping && this.SmokePuffs.length < 96 && Math.random() < 0.45) {
        this.SmokePuffs.push({
          Pos: [Wx, Wy + 0.1, Wz],
          Vel: [(Math.random() - 0.5) * 0.7, 0.55 + Math.random() * 0.65, (Math.random() - 0.5) * 0.7],
          Age: 0,
          MaxAge: 0.85 + Math.random() * 0.65,
          Size: 18 + Math.random() * 14,
          IsGravel: this.WheelSurfaceCode[I] === TrainingSurfaceCode.Gravel,
        });
      }
    }

    for (let P = this.SmokePuffs.length - 1; P >= 0; P--) {
      const Puff = this.SmokePuffs[P];
      Puff.Age += Dt;
      if (Puff.Age >= Puff.MaxAge) {
        this.SmokePuffs.splice(P, 1);
        continue;
      }
      Puff.Pos[0] += Puff.Vel[0] * Dt;
      Puff.Pos[1] += Puff.Vel[1] * Dt;
      Puff.Pos[2] += Puff.Vel[2] * Dt;
      Puff.Vel[0] *= Math.exp(-1.5 * Dt);
      Puff.Vel[2] *= Math.exp(-1.5 * Dt);
    }
  }

  BuildTelemetrySnapshot(Config = {}) {
    const SpeedMs = Math.hypot(this.Vel[0], this.Vel[1], this.Vel[2]);
    const SpeedKmh = SpeedMs * 3.6;
    const Cy = Math.cos(this.YawRad), Sy = Math.sin(this.YawRad);
    const SpeedForwardKmh = (this.Vel[0] * Cy - this.Vel[2] * Sy) * 3.6;
    const WheelContactCount = this.WheelInContact.filter(Boolean).length;
    const CenterSurf = EvaluateTrainingAreaTerrain(this.Pos[0], this.Pos[2]);
    const Rho = 1.225;
    const DownforceNewtons = 0.5 * Rho * SpeedMs * SpeedMs * Clamp(Number(Config.LiftArea ?? 1.12), 0, 2.4);
    const AvgTemp =
      (this.WheelTreadTempC[0] + this.WheelTreadTempC[1] + this.WheelTreadTempC[2] + this.WheelTreadTempC[3]) * 0.25;
    const GearNum = this.ActiveGearIdx <= 1 ? -(2 - this.ActiveGearIdx) : this.ActiveGearIdx === 2 ? 0 : this.ActiveGearIdx - 2;

    return {
      SpeedKmh,
      SpeedForwardKmh,
      SpeedMs,
      EngineRpm: Math.round(this.Rpm),
      BoostBar: this.BoostBar,
      ActiveGear: GearNum,
      GearLabel: GearDisplayNames[this.ActiveGearIdx] || "1",
      Drivetrain: Config.Drivetrain || "AWD",
      DrivetrainMode: Config.Drivetrain || "AWD",
      ShiftMode: Config.ShiftMode || "Auto",
      AssistMode: Config.AssistMode || "Sport",
      WheelsInContact: WheelContactCount,
      WheelContactModeLabel:
        WheelContactCount === 4 ? "4/4 Grounded" : WheelContactCount === 0 ? "Airborne" : `${WheelContactCount}/4 Partial`,
      FrictionRegimeLabel: this.WheelRegime[0],
      LongG: this.LongG,
      LatG: this.LatG,
      ActiveSurfaceLabel: CenterSurf.Label,
      SurfaceName: CenterSurf.Label,
      AvgSurfaceGrip: CenterSurf.Grip,
      SurfaceGrip: CenterSurf.Grip,
      DownforceNewtons,
      DownforceN: DownforceNewtons,
      FuelLiters: this.FuelLiters,
      FuelCapacityLiters: this.FuelCapacityLiters,
      FuelPct: (this.FuelLiters / Math.max(1, this.FuelCapacityLiters)) * 100,
      AvgTreadTempC: AvgTemp,
      TireTreadPct: Clamp(100 - this.SimTimeSec * 0.015, 25, 100),
      ForwardVector: [Cy, Math.sin(this.PitchRad), -Sy],
      AbsActive: this.AbsActive,
      TcsActive: this.TcsActive,
      EscActive: this.EscActive,
      Throttle: this.ThrottleSmooth,
      Brake: this.BrakeSmooth,
      Handbrake: this.HandbrakeSmooth > 0.5,
      SteerAngleRad: this.SteerAngleRad,
      HeadlightsOn: this.HeadlightsOn,
      BrakeLightBoost: this.BrakeLightBoost,
      Position: [...this.Pos],
      YawRad: this.YawRad,
      YawDeg: (this.YawRad * 180) / Math.PI,
      PitchRad: this.PitchRad,
      RollRad: this.RollRad,
      WheelSpinAngle: [...this.WheelSpinAngle],
      WheelSteerAngle: [...this.WheelSteerAngle],
      WheelVisualYOffset: [...this.WheelVisualYOffset],
      WheelCompression: [...this.WheelCompression],
      WheelInContact: [...this.WheelInContact],
      WheelSlipRatio: [...this.WheelSlipRatio],
      WheelTreadTempC: [...this.WheelTreadTempC],
      WheelBrakeTempC: [...this.WheelBrakeTempC],
      WheelLoadN: [...this.WheelLoadN],
      Cones: this.Cones,
      ConesKnocked: this.ConesKnocked,
      TotalCones: this.Cones.length,
      DriftScore: this.DriftScore + Math.round(this.LiveDriftPts),
      BestJumpSec: this.BestJumpSec,
      ZeroToHundredSec: this.ZeroToHundredSec,
      SkidSegments: this.SkidSegments,
      SmokePuffs: this.SmokePuffs,
      Scale: this.Scale,
    };
  }
}
