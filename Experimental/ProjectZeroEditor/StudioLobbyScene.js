// Automotive Studio Lobby level definition, nested Outliner hierarchy,
// analytical rig aiming toward Hero Coupe, native Project-Zero Light/Camera
// property initialization, Car Configurator presets, and hierarchical transforms.

export const HeroCarAimTarget = [0.0, 0.88, -0.15];
export const Lobby2HeroAimTarget = [0.0, 1.38, -0.35];
export const Lobby3HeroAimTarget = [0.35, 0.88, 0.35];
export const TRexHeroAimTarget = [0.0, 2.95, 0.15];

export function IsStudioTrainingLevel(LevelId) {
  return LevelId === "studio-training";
}

export function IsStudioLobbyLevel(LevelId) {
  return (
    LevelId === "studio-lobby" ||
    LevelId === "studio-lobby-2" ||
    LevelId === "studio-lobby-3" ||
    LevelId === "studio-training" ||
    LevelId === "studio-trex"
  );
}

export function GetHeroAimTargetForLevel(LevelId) {
  if (LevelId === "studio-lobby-2") return Lobby2HeroAimTarget;
  if (LevelId === "studio-lobby-3") return Lobby3HeroAimTarget;
  if (LevelId === "studio-training") return [-6.0, 0.82, 0.0];
  if (LevelId === "studio-trex") return TRexHeroAimTarget;
  return HeroCarAimTarget;
}

export const StudioLevels = [
  {
    Id: "studio-lobby-3",
    Label: "Lobby 3 · Racing Garage",
    Subtitle: "Racing stadium pit garage · real 3D track & grandstands · hydraulic lift, toolboxes & smoke",
  },
  {
    Id: "studio-training",
    Label: "Training Area · Proving Ground",
    Subtitle: "Playable GRIT driving arena · jump ramp, speed bumps, wet skidpad, Dino Robotics Bay & ABS lane",
  },
  {
    Id: "studio-trex",
    Label: "T-Rex Robotics Bay",
    Subtitle: "Museum-grade 23-bone Rigsters T-Rex · 2-bone leg IK, live hydraulic actuators, steel tendon wires & gantry",
  },
  {
    Id: "studio-lobby-2",
    Label: "Lobby 2 · Forest Stage",
    Subtitle: "Forest soundstage · rock incline · ferns, wood, wind fan & dust · 4 cars",
  },
  {
    Id: "studio-lobby",
    Label: "Lobby 1 · Cyclorama",
    Subtitle: "Photographic cyclorama · 3 vehicles · procedural rigs",
  },
  {
    Id: "showcase",
    Label: "Showcase",
    Subtitle: "Classic Project-Zero primitives & sky",
  },
];

export const TrainingDriveCameraModes = [
  { Id: "chase", Label: "Chase", Key: "1" },
  { Id: "dynamic", Label: "Dynamic Chase", Key: "2" },
  { Id: "hood", Label: "Hood Cam", Key: "3" },
  { Id: "wheel", Label: "Low Wheel", Key: "4" },
  { Id: "overview", Label: "Track Overview", Key: "5" },
  { Id: "orbit", Label: "Free Orbit", Key: "6" },
];

export const VehiclePaintPresets = [
  { Name: "Signal Orange", Hex: "#e86512", Metallic: 0.62, Roughness: 0.14, Clearcoat: 1.0 },
  { Name: "Forest Sage", Hex: "#7ea689", Metallic: 0.42, Roughness: 0.16, Clearcoat: 0.98 },
  { Name: "Obsidian Gloss", Hex: "#111319", Metallic: 0.82, Roughness: 0.14, Clearcoat: 1.0 },
  { Name: "Alpine GT3 White", Hex: "#eceff3", Metallic: 0.16, Roughness: 0.16, Clearcoat: 0.98 },
  { Name: "Liquid Titanium", Hex: "#9ca5b4", Metallic: 0.92, Roughness: 0.18, Clearcoat: 0.95 },
  { Name: "Guards Carmine", Hex: "#a51520", Metallic: 0.58, Roughness: 0.16, Clearcoat: 1.0 },
  { Name: "Slate Graphite", Hex: "#2f3640", Metallic: 0.78, Roughness: 0.2, Clearcoat: 0.96 },
  { Name: "Midnight Cobalt", Hex: "#13294b", Metallic: 0.85, Roughness: 0.16, Clearcoat: 1.0 },
];

export const RimFinishPresets = [
  { Name: "Satin Black", Hex: "#1a1c20", Metallic: 0.85, Roughness: 0.28 },
  { Name: "Machined Silver", Hex: "#cfd5de", Metallic: 0.96, Roughness: 0.18 },
  { Name: "Satin Bronze", Hex: "#7d6850", Metallic: 0.88, Roughness: 0.26 },
  { Name: "Titanium Grey", Hex: "#676f7c", Metallic: 0.92, Roughness: 0.22 },
];

export const FixtureStyles = [
  "Overhead Softbox",
  "Barn-Door Fresnel",
  "Parabolic Umbrella",
  "Studio LED Panel",
  "Octa Softbox",
];

export const CinemaCameraStyles = [
  "Cinema Matte Box",
  "Medium Format Tether",
  "Compact Mirrorless",
];

export const IesProfiles = [
  "Barn-Door Fresnel",
  "Focused Spot",
  "Wall Wash",
  "Batwing Soft",
];

export const ConfiguratorPresets = [
  {
    Id: "hero-34",
    Key: "1",
    Label: "Hero 3/4",
    Eye: [5.75, 1.62, 6.45],
    Target: [0.05, 0.78, -0.15],
    FovDeg: 35,
  },
  {
    Id: "low-front",
    Key: "2",
    Label: "Low Front",
    Eye: [3.85, 0.85, 5.15],
    Target: [-0.1, 0.72, 0.0],
    FovDeg: 32,
  },
  {
    Id: "rear-quarter",
    Key: "3",
    Label: "Rear Quarter",
    Eye: [-5.45, 1.54, 5.45],
    Target: [0.15, 0.76, -0.25],
    FovDeg: 36,
  },
  {
    Id: "profile-65",
    Key: "4",
    Label: "Profile 65mm",
    Eye: [0.15, 1.22, 8.25],
    Target: [0.0, 0.78, -0.15],
    FovDeg: 25,
  },
  {
    Id: "overhead-crane",
    Key: "5",
    Label: "Overhead Crane",
    Eye: [5.4, 4.45, 8.1],
    Target: [0.0, 0.7, -0.4],
    FovDeg: 40,
  },
  {
    Id: "crew-bts",
    Key: "6",
    Label: "Crew BTS",
    Eye: [-7.4, 1.92, 8.85],
    Target: [0.25, 1.12, -0.4],
    FovDeg: 42,
  },
];

export const OpeningRevealDurationSec = 3.8;

// Keep ONLY the Game / Configurator Camera safely inside the studio walls & ceiling.
// Never apply this to the Editor Camera, which remains completely unrestricted.
export function ClampGameCameraInsideLobby(Eye, Values, LevelId) {
  if (!IsStudioLobbyLevel(LevelId)) return Eye;
  if (LevelId === "studio-training") {
    return [
      Math.max(-62.0, Math.min(62.0, Eye[0])),
      Math.max(0.38, Math.min(48.0, Eye[1])),
      Math.max(-62.0, Math.min(62.0, Eye[2])),
    ];
  }
  if (LevelId === "studio-trex") {
    return [
      Math.max(-22.0, Math.min(22.0, Eye[0])),
      Math.max(0.55, Math.min(11.2, Eye[1])),
      Math.max(-13.0, Math.min(22.0, Eye[2])),
    ];
  }
  const Ceil = Values["studio-ceiling"] || {};
  const MaxY = Math.max(4.2, Number(Ceil.CeilingHeight ?? 7.25) - 0.78);
  if (LevelId === "studio-lobby-3") {
    const Sh = Values["l3-garage-shell"] || {};
    const HalfW = Math.max(8.0, Number(Sh.GarageWidth ?? 22.0) * 0.5 - 1.25);
    const MaxGarageY = Math.max(4.5, Number(Sh.GarageHeight ?? 7.15) - 1.15);
    return [
      Math.max(-HalfW, Math.min(HalfW, Eye[0])),
      Math.max(0.45, Math.min(MaxGarageY, Eye[1])),
      Math.max(-4.8, Math.min(16.5, Eye[2])),
    ];
  }
  if (LevelId === "studio-lobby-2") {
    const Bd = Values["l2-forest-backdrop"] || {};
    const BackZ = Number(Bd.Position?.[2] ?? -5.65) + 1.25;
    const HalfW = Math.max(7.2, Number(Bd.ProsceniumWidth ?? 20.5) * 0.5 - 0.95);
    const ClampedZ = Math.max(BackZ, Math.min(18.0, Eye[2]));
    const MaxHalfX = ClampedZ < 3.5 ? HalfW : 21.0;
    return [
      Math.max(-MaxHalfX, Math.min(MaxHalfX, Eye[0])),
      Math.max(0.45, Math.min(MaxY, Eye[1])),
      ClampedZ,
    ];
  }
  const Cyc = Values["studio-cyclorama"] || {};
  const CoveHalfW = Math.max(6.5, Number(Cyc.CoveWidth ?? 18.0) * 0.5 - 0.85);
  const CycZ = Number(Cyc.Position?.[2] ?? -0.8);
  const FloorD = Number(Cyc.FloorDepth ?? 13.5);
  const FrontZ = CycZ + FloorD * 0.42;
  const BackZ = CycZ - FloorD * 0.58 + 1.15;
  const ClampedZ = Math.max(BackZ, Math.min(18.0, Eye[2]));
  const MaxHalfX = ClampedZ < FrontZ + 0.45 ? CoveHalfW : 21.0;
  return [
    Math.max(-MaxHalfX, Math.min(MaxHalfX, Eye[0])),
    Math.max(0.32, Math.min(MaxY, Eye[1])),
    ClampedZ,
  ];
}

// Compute exact YawDeg & downward PitchDeg so local +Z (lens / light mouth) aims dead-on at TargetPos.
// Matches ModelTransformMat where local +Z maps to world [+sin(Yaw), 0, +cos(Yaw)],
// and positive PitchDeg tilts downward along Fwd = [0, -sin(Pitch), cos(Pitch)].
export function ComputeAimAngles(FromPos, TargetPos = HeroCarAimTarget) {
  const Dx = TargetPos[0] - FromPos[0];
  const Dy = TargetPos[1] - FromPos[1];
  const Dz = TargetPos[2] - FromPos[2];
  const Horiz = Math.hypot(Dx, Dz) || 1e-5;
  const YawDeg = Math.round(((Math.atan2(Dx, Dz) * 180) / Math.PI) * 10) / 10;
  const PitchDeg = Math.round(((Math.atan2(-Dy, Horiz) * 180) / Math.PI) * 10) / 10;
  return { YawDeg, PitchDeg };
}

// World-space unit forward direction for a rig oriented by (YawRad, PitchRad)
export function ComputeForwardVector(YawRad, PitchRad = 0) {
  const Cp = Math.cos(PitchRad);
  const Sp = Math.sin(PitchRad);
  return [Cp * Math.sin(YawRad), -Sp, Cp * Math.cos(YawRad)];
}

export function EvaluateOpeningReveal(Progress, LevelId = "studio-lobby") {
  const Clamped = Math.max(0, Math.min(1, Progress));
  const Smooth =
    Clamped < 0.5
      ? 4 * Clamped * Clamped * Clamped
      : 1 - Math.pow(-2 * Clamped + 2, 3) / 2;

  const IsL2 = LevelId === "studio-lobby-2";
  const IsL3 = LevelId === "studio-lobby-3";
  const IsTrain = LevelId === "studio-training";
  const IsTRex = LevelId === "studio-trex";
  const P0 = IsTRex ? [-10.4, 2.2, 11.2] : IsTrain ? [-14.2, 4.1, 6.2] : IsL3 ? [6.1, 1.35, 6.2] : IsL2 ? [-5.4, 1.35, 7.65] : [-5.8, 0.92, 6.95];
  const P1 = IsTRex ? [-3.2, 3.4, 13.6] : IsTrain ? [-13.7, 3.1, 3.4] : IsL3 ? [4.4, 1.48, 6.85] : IsL2 ? [-1.1, 1.52, 8.25] : [-1.4, 1.12, 7.65];
  const P2 = IsTRex ? [6.4, 4.5, 12.2] : IsTrain ? [-12.9, 2.35, 1.2] : IsL3 ? [3.6, 1.56, 5.95] : IsL2 ? [3.8, 2.25, 7.95] : [3.9, 1.92, 7.35];
  const P3 = IsTRex ? [10.6, 4.1, 9.8] : IsTrain ? [-12.3, 1.92, 0.0] : IsL3 ? [4.95, 1.52, 5.85] : IsL2 ? [5.45, 2.05, 7.15] : ConfiguratorPresets[0].Eye;

  const Inv = 1 - Smooth;
  const Eye = [0, 1, 2].map(
    (Axis) =>
      Inv * Inv * Inv * P0[Axis] +
      3 * Inv * Inv * Smooth * P1[Axis] +
      3 * Inv * Smooth * Smooth * P2[Axis] +
      Smooth * Smooth * Smooth * P3[Axis],
  );

  const T0 = IsTRex ? [-0.6, 2.4, 0.2] : IsTrain ? [-2.5, 0.95, -1.8] : IsL3 ? [-0.6, 1.12, -1.2] : IsL2 ? [-0.45, 1.05, 0.1] : [-0.65, 0.62, 0.25];
  const T1 = IsTRex ? TRexHeroAimTarget : IsTrain ? [-3.8, 0.82, 0.0] : IsL3 ? [0.15, 0.95, 0.15] : IsL2 ? [0.05, 1.28, -0.35] : ConfiguratorPresets[0].Target;
  const Target = [0, 1, 2].map(
    (Axis) => T0[Axis] + (T1[Axis] - T0[Axis]) * Smooth,
  );

  const BaseFov = IsTRex ? 44 : IsTrain ? 48 : 46;
  const EndFov = IsTRex ? 40 : IsTrain ? 42 : ConfiguratorPresets[0].FovDeg;
  const FovDeg = BaseFov + (EndFov - BaseFov) * Smooth;
  return { Eye, Target, FovDeg };
}

export function ComputeTripodMountHeight(Params = {}) {
  const StandHeight = Number(Params.StandHeight ?? 1.55);
  const ColumnLift = Number(Params.ColumnLift ?? 0.28);
  const HasCasters = Boolean(Params.Casters);
  const HasFloorMat = Boolean(Params.FloorMat);
  return StandHeight + ColumnLift + (HasCasters ? 0.08 : 0) + (HasFloorMat ? 0.032 : 0);
}

// Compute exact initial aim angles from each tripod's mount head to Hero Coupe
const AimKey = ComputeAimAngles([-3.65, 2.28, 1.55], HeroCarAimTarget);
const AimUmbrella = ComputeAimAngles([3.45, 2.12, 1.85], HeroCarAimTarget);
const AimRim = ComputeAimAngles([-4.35, 2.52, -2.65], HeroCarAimTarget);
const AimAccent = ComputeAimAngles([4.55, 2.32, -2.4], HeroCarAimTarget);
const AimCamA = ComputeAimAngles([-3.25, 1.78, 5.75], HeroCarAimTarget);
const AimCamB = ComputeAimAngles([2.55, 1.6, 5.65], HeroCarAimTarget);

export const StudioLobbyRows = [
  // Vehicles collection (3 vehicles in level)
  ["studio-vehicles", "Vehicles", "group", "folder-scene", null, "Studio vehicle lineup · 3 vehicles"],
  [
    "vehicle-hero",
    "Hero Coupe · Cyclorama",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "ControlledIntegrator · Center hero vehicle under overhead softbox",
  ],
  [
    "vehicle-gt3",
    "Alpine GT · Outer Left Bay",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "ControlledIntegrator · Parked outside cyclorama on outer tiled floor",
  ],
  [
    "vehicle-tourer",
    "Liquid Tourer · Outer Right Bay",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "ControlledIntegrator · Parked outside cyclorama on outer tiled floor",
  ],

  // Studio architecture collection
  ["studio-architecture", "Studio Architecture", "group", "folder-world", null, "Cyclorama cove, glossy tiled floor, ceiling truss"],
  [
    "studio-cyclorama",
    "Cyclorama Infinity Cove",
    "studio-procedural",
    "studio-cyclorama",
    "studio-architecture",
    "Procedural studio.cyclorama · seamless matte cove",
  ],
  [
    "studio-floor",
    "Glossy Tiled Studio Floor",
    "studio-procedural",
    "studio-floor-grid",
    "studio-architecture",
    "Procedural studio.tiled_floor · dark reflective slate tiles",
  ],
  [
    "studio-ceiling",
    "Ribbed Ceiling & Truss",
    "studio-procedural",
    "studio-ceiling-truss",
    "studio-architecture",
    "Procedural studio.ceiling_truss · overhead grid & steel ribs",
  ],

  // Lighting rigs collection (Fixture/Stand parents -> Native Area/IES Light children)
  ["studio-lighting", "Lighting Rigs", "group", "folder-generic", null, "Hierarchical procedural stands, modifiers & native lights"],
  [
    "rig-softbox-fixture",
    "Overhead Softbox Bank",
    "studio-procedural",
    "studio-softbox",
    "studio-lighting",
    "Procedural studio.light_fixture · suspended silk overhead softbox",
  ],
  [
    "light-overhead-area",
    "Overhead Softbox Area Light",
    "light",
    "editor-area-light",
    "rig-softbox-fixture",
    "Rect Area Light · 6.4 × 3.7 m suspended silk diffuser",
    "arealight",
    "Softbox",
  ],
  [
    "rig-key-tripod",
    "Key Fresnel Tripod",
    "studio-procedural",
    "studio-tripod",
    "studio-lighting",
    "Shared procedural studio.tripod · wheeled studio light stand",
  ],
  [
    "rig-key-fixture",
    "Barn-Door Fresnel Fixture",
    "studio-procedural",
    "studio-fresnel",
    "rig-key-tripod",
    "Procedural studio.light_fixture · articulated 4-leaf barn doors",
  ],
  [
    "light-key-ies",
    "Key Fresnel IES Light",
    "light",
    "editor-dome-light",
    "rig-key-fixture",
    "IES Photometric · Barn-Door Fresnel lobe aimed at Hero Coupe",
    "ieslight",
    "IES Downlight",
  ],
  [
    "rig-umbrella-tripod",
    "Umbrella Fill Tripod",
    "studio-procedural",
    "studio-tripod",
    "studio-lighting",
    "Shared procedural studio.tripod · silver umbrella stand",
  ],
  [
    "rig-umbrella-fixture",
    "Parabolic Umbrella Modifier",
    "studio-procedural",
    "studio-umbrella",
    "rig-umbrella-tripod",
    "Procedural studio.light_fixture · 16-rib silver bounce umbrella",
  ],
  [
    "light-umbrella-area",
    "Umbrella Bounce Area Light",
    "light",
    "editor-area-light",
    "rig-umbrella-fixture",
    "Rect Area Light · soft silver parabolic bounce fill",
    "arealight",
    "Softbox",
  ],
  [
    "rig-rim-tripod",
    "Back-Left Rim Tripod",
    "studio-procedural",
    "studio-tripod",
    "studio-lighting",
    "Shared procedural studio.tripod · wheeled rim stand",
  ],
  [
    "rig-rim-fixture",
    "Rim LED Panel Fixture",
    "studio-procedural",
    "studio-led-panel",
    "rig-rim-tripod",
    "Procedural studio.light_fixture · cool edge-separation LED",
  ],
  [
    "light-rim-area",
    "Rim LED Area Light",
    "light",
    "editor-area-light",
    "rig-rim-fixture",
    "Rect Area Light · cool 6300 K contour rim separation",
    "arealight",
    "Softbox",
  ],
  [
    "rig-accent-tripod",
    "Back-Right Accent Tripod",
    "studio-procedural",
    "studio-tripod",
    "studio-lighting",
    "Shared procedural studio.tripod · wheeled accent strobe stand",
  ],
  [
    "rig-accent-fixture",
    "Octa Softbox Strobe",
    "studio-procedural",
    "studio-octa",
    "rig-accent-tripod",
    "Procedural studio.light_fixture · 8-sided studio octa modifier",
  ],
  [
    "light-accent-ies",
    "Accent Strobe IES Light",
    "light",
    "editor-dome-light",
    "rig-accent-fixture",
    "IES Photometric · focused cyclorama rim strobe",
    "ieslight",
    "IES Downlight",
  ],

  // Camera rigs collection (Tripod -> Camera Body -> Native Project-Zero Camera)
  ["cameras", "Camera Rigs", "group", "camera", null, "Editor camera & mounted studio cinema camera rigs"],
  [
    "camera",
    "Editor Camera",
    "camera",
    "camera",
    "cameras",
    "Permanent editor navigation camera · Orbit/Pan/Zoom",
  ],
  [
    "rig-cam-a-tripod",
    "Cinema Tripod A",
    "studio-procedural",
    "studio-tripod",
    "cameras",
    "Shared procedural studio.tripod · heavy matte tripod + floor mat",
  ],
  [
    "rig-cam-a-body",
    "Cinema Camera A",
    "studio-procedural",
    "studio-cinema-camera",
    "rig-cam-a-tripod",
    "Procedural studio.cinema_camera · twin-magazine cine camera",
  ],
  [
    "cam-configurator",
    "Car Configurator Camera",
    "camera",
    "camera",
    "rig-cam-a-body",
    "Active Play mode configurator camera · opening reveal + 6 presets",
  ],
  [
    "rig-cam-b-tripod",
    "Cinema Tripod B",
    "studio-procedural",
    "studio-tripod",
    "cameras",
    "Shared procedural studio.tripod · foreground tether camera tripod",
  ],
  [
    "rig-cam-b-body",
    "Medium Format Camera B",
    "studio-procedural",
    "studio-cinema-camera",
    "rig-cam-b-tripod",
    "Procedural studio.cinema_camera · medium format studio camera",
  ],
  [
    "cam-profile",
    "Profile 65mm Camera",
    "camera",
    "camera",
    "rig-cam-b-body",
    "Side elevation 65 mm optical study camera",
  ],
  [
    "post",
    "Post Process",
    "post",
    "environment-exposure",
    "cameras",
    "ACES Filmic exposure & studio vignette",
  ],

  // Studio Props & Crew collection
  ["studio-props", "Studio Props & Crew", "group", "folder-generic", null, "Tether workstation, Pelican flight cases, cable runs & mats"],
  [
    "prop-workstation",
    "Tether Workstation & Desk",
    "studio-procedural",
    "studio-workstation",
    "studio-props",
    "Procedural studio.workstation · hairpin desk, laptop & flight cases",
  ],
  [
    "prop-grip-cases",
    "Grip Cases & Floor Mats",
    "studio-procedural",
    "studio-workstation",
    "studio-props",
    "Procedural studio.workstation · stage-left Pelican cases & cables",
  ],

  // World collection (studio exposure / subtle ambient control)
  ["world", "World", "group", "folder-world", null, "Interior studio ambient & tone balance"],
  [
    "studio-ambient",
    "Studio Ambient",
    "studio-procedural",
    "environment-exposure",
    "world",
    "Interior darkroom exposure, bounce fill & floor reflection strength",
  ],
].map(([Id, Name, Panel, Icon, Parent, Description, ReferenceType, ReferencePreset]) => ({
  Id,
  Name,
  Panel,
  Icon,
  Parent,
  Description,
  ...(ReferenceType ? { ReferenceType } : {}),
  ...(ReferencePreset ? { ReferencePreset } : {}),
}));

export const StudioLobbyInitialValues = {
  // Vehicles: ONLY Hero Coupe is inside the cyclorama set; the 2 companion vehicles are parked OUTSIDE on the outer glossy tiled studio floor
  "vehicle-hero": {
    Position: [0.0, 0.0, -0.15],
    Rotation: [0, -16, 0],
    YawDeg: -16,
    Scale: 0.76,
    PaintHex: "#111319",
    Metallic: 0.84,
    Roughness: 0.13,
    Clearcoat: 1.0,
    RimHex: "#1b1d22",
    CaliperHex: "#b81d24",
  },
  "vehicle-gt3": {
    Position: [-12.2, 0.0, 4.8],
    Rotation: [0, -24, 0],
    YawDeg: -24,
    Scale: 0.74,
    PaintHex: "#eceff3",
    Metallic: 0.18,
    Roughness: 0.16,
    Clearcoat: 0.98,
    RimHex: "#1d2026",
    CaliperHex: "#c91e26",
  },
  "vehicle-tourer": {
    Position: [12.2, 0.0, 4.8],
    Rotation: [0, -156, 0],
    YawDeg: -156,
    Scale: 0.74,
    PaintHex: "#9ca5b4",
    Metallic: 0.92,
    Roughness: 0.18,
    Clearcoat: 0.96,
    RimHex: "#6f604e",
    CaliperHex: "#d49b24",
  },

  // Studio Architecture (Spacious wide photographic soundstage — prevents camera clipping)
  "studio-cyclorama": {
    ProceduralKind: "studio.cyclorama",
    Position: [0, 0, -0.8],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    CoveWidth: 18.0,
    FloorDepth: 13.5,
    WallHeight: 7.0,
    CoveRadius: 2.2,
    SideWings: true,
    SurfaceTint: "#bfc5ce",
    PlasterGrain: 0.38,
  },
  "studio-floor": {
    ProceduralKind: "studio.tiled_floor",
    Position: [0, 0, 0],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    FloorWidth: 48,
    FloorDepth: 40,
    TileSize: 1.2,
    FloorGloss: 0.68,
    SurfaceTint: "#1c2027",
  },
  "studio-ceiling": {
    ProceduralKind: "studio.ceiling_truss",
    Position: [0, 0, -0.5],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    SpanWidth: 34,
    SpanDepth: 28,
    CeilingHeight: 7.25,
    RibCount: 16,
    TrussGrid: true,
  },

  // Overhead Softbox Bank -> Native Rect Area Light (strictly perpendicular vertical rigging cables)
  "rig-softbox-fixture": {
    ProceduralKind: "studio.light_fixture",
    Position: [0.0, 4.22, -0.25],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    FixtureStyle: "Overhead Softbox",
    ApertureWidth: 7.2,
    ApertureHeight: 4.0,
    HousingDepth: 0.3,
    SuspensionDrop: 2.88,
    BarnDoorFlare: 28,
    YokeTiltDeg: 0,
    UmbrellaRibs: 16,
  },
  "light-overhead-area": {
    LightKind: "Area",
    LightType: 2,
    Intensity: 7.4,
    Kelvin: 5600,
    TintHex: "#f4f7ff",
    Width: 7.2,
    Height: 4.0,
    LocalOffset: [0, -0.16, 0],
    Enabled: true,
    ReferenceInspector: {
      Properties: {
        pos: [0.0, 4.06, -0.25],
        target: [0.0, 0.4, -0.25],
        width: 7.2,
        height: 4.0,
        lumens: 7400,
        spread: 125,
        color: "#f4f7ff",
        temperature: 5600,
        twoSided: false,
        shadows: true,
        showShape: true,
      },
    },
  },

  // Key Fresnel Tripod -> Barn-Door Fresnel -> Native IES Light (Inside set, aimed DEAD-ON at Hero Coupe)
  "rig-key-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [-3.65, 0.0, 1.55],
    Rotation: [0, AimKey.YawDeg, 0],
    YawDeg: AimKey.YawDeg,
    StandHeight: 1.58,
    ColumnLift: 0.34,
    LegSpreadDeg: 27,
    TubeRadius: 0.017,
    LegSegments: 3,
    HeadTiltDeg: AimKey.PitchDeg,
    Spreader: true,
    Casters: true,
    FloorMat: false,
  },
  "rig-key-fixture": {
    ProceduralKind: "studio.light_fixture",
    Position: [0, 0, 0],
    Rotation: [AimKey.PitchDeg, 0, 0],
    YawDeg: 0,
    FixtureStyle: "Barn-Door Fresnel",
    ApertureWidth: 0.48,
    ApertureHeight: 0.48,
    HousingDepth: 0.42,
    BarnDoorFlare: 34,
    YokeTiltDeg: AimKey.PitchDeg,
    UmbrellaRibs: 12,
    SuspensionDrop: 0,
  },
  "light-key-ies": {
    LightKind: "IES",
    LightType: 1,
    IesProfile: "Barn-Door Fresnel",
    Intensity: 18.0,
    Kelvin: 5400,
    TintHex: "#fff5e8",
    BeamDeg: 46,
    Softness: 0.35,
    LocalOffset: [0, 0.28, 0.2],
    Enabled: true,
    ReferenceInspector: {
      Properties: {
        pos: [-3.45, 2.28, 1.55],
        target: [...HeroCarAimTarget],
        profile: "ECE Low Beam",
        lumens: 4500,
        multiplier: 1.4,
        range: 24,
        cone: 46,
        cutoff: -1.0,
        color: "#fff5e8",
        temperature: 5400,
        shadows: true,
        showDistribution: true,
      },
    },
  },

  // Parabolic Umbrella Tripod -> Modifier -> Native Rect Area Light (Inside set, aimed DEAD-ON at Hero Coupe)
  "rig-umbrella-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [3.45, 0.0, 1.85],
    Rotation: [0, AimUmbrella.YawDeg, 0],
    YawDeg: AimUmbrella.YawDeg,
    StandHeight: 1.56,
    ColumnLift: 0.32,
    LegSpreadDeg: 28,
    TubeRadius: 0.016,
    LegSegments: 3,
    HeadTiltDeg: AimUmbrella.PitchDeg,
    Spreader: true,
    Casters: false,
    FloorMat: false,
  },
  "rig-umbrella-fixture": {
    ProceduralKind: "studio.light_fixture",
    Position: [0, 0, 0],
    Rotation: [AimUmbrella.PitchDeg, 0, 0],
    YawDeg: 0,
    FixtureStyle: "Parabolic Umbrella",
    ApertureWidth: 1.48,
    ApertureHeight: 1.48,
    HousingDepth: 0.48,
    BarnDoorFlare: 25,
    YokeTiltDeg: AimUmbrella.PitchDeg,
    UmbrellaRibs: 16,
    SuspensionDrop: 0,
  },
  "light-umbrella-area": {
    LightKind: "Area",
    LightType: 2,
    Intensity: 3.6,
    Kelvin: 5800,
    TintHex: "#edf3ff",
    Width: 1.55,
    Height: 1.55,
    LocalOffset: [0, 0.24, 0.14],
    Enabled: true,
    ReferenceInspector: {
      Properties: {
        pos: [3.25, 2.12, 1.85],
        target: [...HeroCarAimTarget],
        width: 1.55,
        height: 1.55,
        lumens: 3600,
        spread: 135,
        color: "#edf3ff",
        temperature: 5800,
        twoSided: false,
        shadows: false,
        showShape: true,
      },
    },
  },

  // Back-Left Rim Tripod -> LED Panel -> Native Rect Area Light (Inside set, aimed DEAD-ON at Hero Coupe)
  "rig-rim-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [-4.35, 0.0, -2.65],
    Rotation: [0, AimRim.YawDeg, 0],
    YawDeg: AimRim.YawDeg,
    StandHeight: 1.72,
    ColumnLift: 0.38,
    LegSpreadDeg: 26,
    TubeRadius: 0.017,
    LegSegments: 3,
    HeadTiltDeg: AimRim.PitchDeg,
    Spreader: true,
    Casters: true,
    FloorMat: false,
  },
  "rig-rim-fixture": {
    ProceduralKind: "studio.light_fixture",
    Position: [0, 0, 0],
    Rotation: [AimRim.PitchDeg, 0, 0],
    YawDeg: 0,
    FixtureStyle: "Studio LED Panel",
    ApertureWidth: 1.15,
    ApertureHeight: 0.68,
    HousingDepth: 0.14,
    BarnDoorFlare: 24,
    YokeTiltDeg: AimRim.PitchDeg,
    UmbrellaRibs: 12,
    SuspensionDrop: 0,
  },
  "light-rim-area": {
    LightKind: "Area",
    LightType: 2,
    Intensity: 3.9,
    Kelvin: 6300,
    TintHex: "#e1ecff",
    Width: 1.15,
    Height: 0.68,
    LocalOffset: [0, 0.34, 0.14],
    Enabled: true,
    ReferenceInspector: {
      Properties: {
        pos: [-4.15, 2.52, -2.55],
        target: [...HeroCarAimTarget],
        width: 1.15,
        height: 0.68,
        lumens: 3900,
        spread: 110,
        color: "#e1ecff",
        temperature: 6300,
        twoSided: false,
        shadows: false,
        showShape: true,
      },
    },
  },

  // Back-Right Accent Tripod -> Octa Strobe -> Native IES Light (Inside set, aimed DEAD-ON at Hero Coupe)
  "rig-accent-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [4.55, 0.0, -2.4],
    Rotation: [0, AimAccent.YawDeg, 0],
    YawDeg: AimAccent.YawDeg,
    StandHeight: 1.66,
    ColumnLift: 0.36,
    LegSpreadDeg: 26,
    TubeRadius: 0.016,
    LegSegments: 3,
    HeadTiltDeg: AimAccent.PitchDeg,
    Spreader: true,
    Casters: true,
    FloorMat: false,
  },
  "rig-accent-fixture": {
    ProceduralKind: "studio.light_fixture",
    Position: [0, 0, 0],
    Rotation: [AimAccent.PitchDeg, 0, 0],
    YawDeg: 0,
    FixtureStyle: "Octa Softbox",
    ApertureWidth: 0.96,
    ApertureHeight: 0.96,
    HousingDepth: 0.42,
    BarnDoorFlare: 25,
    YokeTiltDeg: AimAccent.PitchDeg,
    UmbrellaRibs: 8,
    SuspensionDrop: 0,
  },
  "light-accent-ies": {
    LightKind: "IES",
    LightType: 1,
    IesProfile: "Focused Spot",
    Intensity: 14.5,
    Kelvin: 5600,
    TintHex: "#f7f9ff",
    BeamDeg: 42,
    Softness: 0.42,
    LocalOffset: [0, 0.22, 0.22],
    Enabled: true,
    ReferenceInspector: {
      Properties: {
        pos: [4.35, 2.32, -2.3],
        target: [...HeroCarAimTarget],
        profile: "High Beam",
        lumens: 3600,
        multiplier: 1.3,
        range: 22,
        cone: 42,
        cutoff: 0,
        color: "#f7f9ff",
        temperature: 5600,
        shadows: false,
        showDistribution: true,
      },
    },
  },

  // Cinema Tripod A -> Cinema Camera A (OUTSIDE cyclorama front lip on dark glossy tiled floor!)
  "rig-cam-a-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [-3.25, 0.0, 5.75],
    Rotation: [0, AimCamA.YawDeg, 0],
    YawDeg: AimCamA.YawDeg,
    StandHeight: 1.38,
    ColumnLift: 0.2,
    LegSpreadDeg: 24,
    TubeRadius: 0.02,
    LegSegments: 3,
    HeadTiltDeg: AimCamA.PitchDeg,
    Spreader: true,
    Casters: false,
    FloorMat: true,
  },
  "rig-cam-a-body": {
    ProceduralKind: "studio.cinema_camera",
    Position: [0, 0, 0],
    Rotation: [AimCamA.PitchDeg, 0, 0],
    YawDeg: 0,
    PitchDeg: AimCamA.PitchDeg,
    CameraStyle: "Cinema Matte Box",
    LensLength: 0.34,
    ReelRadius: 0.13,
    MatteBox: true,
    TopHandle: true,
  },
  "cam-configurator": {
    "Focal Length": 36,
    Aperture: 2.8,
    "Sensor Width": 36,
    "Subject Distance": 6.4,
    OrbitSpeedDegPerSec: 7.5,
    ShowroomOrbit: true,
    PresetIndex: 0,
  },

  // Cinema Tripod B -> Medium Format Camera B (OUTSIDE cyclorama front lip on dark glossy tiled floor!)
  "rig-cam-b-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [2.55, 0.0, 5.65],
    Rotation: [0, AimCamB.YawDeg, 0],
    YawDeg: AimCamB.YawDeg,
    StandHeight: 1.24,
    ColumnLift: 0.18,
    LegSpreadDeg: 25,
    TubeRadius: 0.018,
    LegSegments: 3,
    HeadTiltDeg: AimCamB.PitchDeg,
    Spreader: true,
    Casters: false,
    FloorMat: true,
  },
  "rig-cam-b-body": {
    ProceduralKind: "studio.cinema_camera",
    Position: [0, 0, 0],
    Rotation: [AimCamB.PitchDeg, 0, 0],
    YawDeg: 0,
    PitchDeg: AimCamB.PitchDeg,
    CameraStyle: "Medium Format Tether",
    LensLength: 0.24,
    ReelRadius: 0.08,
    MatteBox: true,
    TopHandle: true,
  },
  "cam-profile": {
    "Focal Length": 65,
    Aperture: 4.0,
    "Sensor Width": 36,
    "Subject Distance": 7.8,
  },

  // Studio Props & Crew (OUTSIDE the cyclorama set on the dark glossy tiled outer floor!)
  "prop-workstation": {
    ProceduralKind: "studio.workstation",
    Position: [5.9, 0.0, 6.45],
    Rotation: [0, -28, 0],
    YawDeg: -28,
    DeskWidth: 1.48,
    DeskDepth: 0.72,
    DeskHeight: 0.78,
    FlightCases: true,
    CoiledCables: true,
    HasDesk: true,
  },
  "prop-grip-cases": {
    ProceduralKind: "studio.workstation",
    Position: [-6.4, 0.0, 6.25],
    Rotation: [0, 22, 0],
    YawDeg: 22,
    DeskWidth: 1.0,
    DeskDepth: 0.55,
    DeskHeight: 0.65,
    FlightCases: true,
    CoiledCables: true,
    HasDesk: false,
  },

  // Studio interior exposure / ambient
  "studio-ambient": {
    ProceduralKind: "studio.ambient",
    Exposure: 1.16,
    AmbientFill: 0.14,
    ShadowDepth: 0.72,
    Vignette: 0.28,
    ShowLightGizmos: false,
  },
};

// ============================================================================
// STUDIO LOBBY 2 · FOREST SOUNDSTAGE (Real 3D Ferns, Fallen Wood, Rock Incline,
// Grass & Shrubs, Blowing Wind Fan, Sunbeam Dust Particles, Same Studio Lights
// + Hero Car Angled on Rock Incline + 3 Companion Cars Positioned Outside Set)
// ============================================================================
const L2AimKey = ComputeAimAngles([-4.75, 2.78, 1.45], Lobby2HeroAimTarget);
const L2AimUmbrella = ComputeAimAngles([4.85, 2.45, 2.15], Lobby2HeroAimTarget);
const L2AimRim = ComputeAimAngles([-4.95, 2.85, -2.55], Lobby2HeroAimTarget);
const L2AimAccent = ComputeAimAngles([5.05, 2.72, -2.25], Lobby2HeroAimTarget);
const L2AimCamA = ComputeAimAngles([-3.65, 1.85, 6.25], Lobby2HeroAimTarget);
const L2AimCamB = ComputeAimAngles([3.15, 1.68, 6.15], Lobby2HeroAimTarget);
const L2AimFan = ComputeAimAngles([-5.25, 1.28, 1.65], [0.4, 0.85, 0.35]);

export const StudioLobby2Rows = [
  // Vehicles collection: 1 Hero perched & angled on rock incline + 3 companion vehicles outside set
  ["studio-vehicles", "Vehicles", "group", "folder-scene", null, "Forest Stage lineup · 1 Hero on rock incline + 3 staging cars"],
  [
    "vehicle-hero",
    "Hero Vehicle · Rock Incline",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "ControlledIntegrator · Forest Sage perched & angled on granite rock incline",
  ],
  [
    "vehicle-gt3",
    "Obsidian Coupe · Left Bay",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "ControlledIntegrator · Companion vehicle #1 parked on left studio floor",
  ],
  [
    "vehicle-tourer",
    "Alpine GT · Right Bay",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "ControlledIntegrator · Companion vehicle #2 parked on right studio floor",
  ],
  [
    "vehicle-reserve",
    "Liquid Tourer · Outer Bay",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "ControlledIntegrator · Companion vehicle #3 parked in outer right staging bay",
  ],

  // Forest Soundstage Natural Set & Studio Architecture
  ["studio-architecture", "Forest Soundstage Set", "group", "folder-world", null, "LED forest backdrop, rock incline, fallen wood, ferns & grass"],
  [
    "l2-forest-backdrop",
    "Forest LED Backdrop & Flags",
    "studio-procedural",
    "studio-backdrop",
    "studio-architecture",
    "Backlit sunlit forest LED volume wall + proscenium + V-flat flags",
  ],
  [
    "l2-rock-outcrop",
    "Mossy Rock Incline & Stream",
    "studio-procedural",
    "studio-rock",
    "studio-architecture",
    "Granite rock incline outcrop, mossy boulders, river pebbles & forest stream",
  ],
  [
    "l2-fallen-wood",
    "Gnarled Fallen Log & Roots",
    "studio-procedural",
    "studio-wood",
    "studio-architecture",
    "Weathered sculpted fallen tree trunk & twisted roots on foreground moss",
  ],
  [
    "l2-fern-cluster",
    "Real 3D Forest Ferns",
    "studio-procedural",
    "studio-fern",
    "studio-architecture",
    "Multi-frond 3D pinnate ferns blowing dynamically in the studio fan wind",
  ],
  [
    "l2-grass-plants",
    "Grass Tufts & Woodland Shrubs",
    "studio-procedural",
    "studio-grass",
    "studio-architecture",
    "3D grass blades, leafy shrubs & bamboo shoots blowing in the fan wind",
  ],
  [
    "studio-floor",
    "Studio Concrete Floor",
    "studio-procedural",
    "studio-floor-grid",
    "studio-architecture",
    "Dark matte-satin concrete soundstage floor surrounding the forest island",
  ],
  [
    "studio-ceiling",
    "Ribbed Ceiling & Truss",
    "studio-procedural",
    "studio-ceiling-truss",
    "studio-architecture",
    "Dark overhead steel truss grid supporting softbox & lighting",
  ],

  // Wind Machine & Atmospheric Dust Effects
  ["studio-atmosphere", "Wind Fan & Dust FX", "group", "wind", null, "Live studio wind blower & sunlit floating dust particles"],
  [
    "l2-studio-fan",
    "Studio Wind Fan (Blower)",
    "studio-procedural",
    "studio-fan",
    "studio-atmosphere",
    "Wheeled spinning studio wind fan blowing ferns, grass & dust particles",
  ],
  [
    "l2-dust-particles",
    "Sunbeam Dust Particles",
    "studio-procedural",
    "studio-dust",
    "studio-atmosphere",
    "Floating sunlit dust motes & spores advected by the Studio Wind Fan",
  ],

  // Lighting Rigs (EXACT same studio lighting suite as Studio Lobby 1!)
  ["studio-lighting", "Lighting Rigs", "group", "folder-generic", null, "Same Studio Lobby hierarchical stands, softbox & native Area/IES lights"],
  [
    "rig-softbox-fixture",
    "Overhead Softbox Bank",
    "studio-procedural",
    "studio-softbox",
    "studio-lighting",
    "Suspended overhead silk diffuser with straight vertical hoist cables",
  ],
  [
    "light-overhead-area",
    "Overhead Softbox Area Light",
    "light",
    "editor-area-light",
    "rig-softbox-fixture",
    "Rect Area Light · wide overhead skylight softbox",
    "arealight",
    "Softbox",
  ],
  [
    "rig-key-tripod",
    "Key Fresnel Tripod",
    "studio-procedural",
    "studio-tripod",
    "studio-lighting",
    "Left stage Fresnel light stand casting warm golden woodland beam",
  ],
  [
    "rig-key-fixture",
    "Barn-Door Fresnel Fixture",
    "studio-procedural",
    "studio-fresnel",
    "rig-key-tripod",
    "Articulated 4-leaf barn-door studio Fresnel head",
  ],
  [
    "light-key-ies",
    "Key Fresnel IES Light",
    "light",
    "editor-dome-light",
    "rig-key-fixture",
    "IES Photometric · warm golden Fresnel sunbeam key",
    "ieslight",
    "IES Downlight",
  ],
  [
    "rig-umbrella-tripod",
    "Umbrella Fill Tripod",
    "studio-procedural",
    "studio-tripod",
    "studio-lighting",
    "Front-right silver bounce umbrella stand",
  ],
  [
    "rig-umbrella-fixture",
    "Parabolic Umbrella Modifier",
    "studio-procedural",
    "studio-umbrella",
    "rig-umbrella-tripod",
    "16-rib parabolic silver bounce modifier",
  ],
  [
    "light-umbrella-area",
    "Umbrella Bounce Area Light",
    "light",
    "editor-area-light",
    "rig-umbrella-fixture",
    "Rect Area Light · gentle woodland ambient fill",
    "arealight",
    "Softbox",
  ],
  [
    "rig-rim-tripod",
    "Back-Left Rim Tripod",
    "studio-procedural",
    "studio-tripod",
    "studio-lighting",
    "Back-left LED rim light stand",
  ],
  [
    "rig-rim-fixture",
    "Rim LED Panel Fixture",
    "studio-procedural",
    "studio-led-panel",
    "rig-rim-tripod",
    "Edge-separation daylight forest rim LED panel",
  ],
  [
    "light-rim-area",
    "Rim LED Area Light",
    "light",
    "editor-area-light",
    "rig-rim-fixture",
    "Rect Area Light · crisp canopy edge rim",
    "arealight",
    "Softbox",
  ],
  [
    "rig-accent-tripod",
    "Back-Right Accent Tripod",
    "studio-procedural",
    "studio-tripod",
    "studio-lighting",
    "Right stage high-stand backlight Fresnel/Octa",
  ],
  [
    "rig-accent-fixture",
    "Octa Softbox Strobe",
    "studio-procedural",
    "studio-octa",
    "rig-accent-tripod",
    "Right flank warm sun-rim studio head",
  ],
  [
    "light-accent-ies",
    "Accent Strobe IES Light",
    "light",
    "editor-dome-light",
    "rig-accent-fixture",
    "IES Photometric · warm sunbeam right backlight",
    "ieslight",
    "IES Downlight",
  ],

  // Camera Rigs (outside the forest diorama set, aimed at elevated Hero Vehicle)
  ["cameras", "Camera Rigs", "group", "camera", null, "Unrestricted Editor Camera & Game Camera rigs"],
  [
    "camera",
    "Editor Camera",
    "camera",
    "camera",
    "cameras",
    "Unrestricted free 3D editor navigation camera",
  ],
  [
    "rig-cam-a-tripod",
    "Cinema Tripod A",
    "studio-procedural",
    "studio-tripod",
    "cameras",
    "Foreground left cinema camera tripod on rubber mat",
  ],
  [
    "rig-cam-a-body",
    "Cinema Camera A",
    "studio-procedural",
    "studio-cinema-camera",
    "rig-cam-a-tripod",
    "Cinema matte-box camera mounted on Tripod A",
  ],
  [
    "cam-configurator",
    "Car Configurator Camera",
    "camera",
    "camera",
    "rig-cam-a-body",
    "Moving Game Camera · Opening Reveal + Showroom Orbit",
  ],
  [
    "rig-cam-b-tripod",
    "Cinema Tripod B",
    "studio-procedural",
    "studio-tripod",
    "cameras",
    "Foreground right secondary camera tripod",
  ],
  [
    "rig-cam-b-body",
    "Cinema Camera B",
    "studio-procedural",
    "studio-cinema-camera",
    "rig-cam-b-tripod",
    "Medium format tether camera mounted on Tripod B",
  ],
  [
    "cam-profile",
    "Profile 65mm Camera",
    "camera",
    "camera",
    "rig-cam-b-body",
    "65mm portrait camera aimed at Hero Vehicle on rock incline",
  ],

  // Outer Studio Crew Props & Ambient
  ["studio-props", "Studio Props & Crew", "group", "folder-generic", null, "Tether desk & grip cases outside forest island"],
  [
    "prop-workstation",
    "Tether Workstation & Desk",
    "studio-procedural",
    "studio-workstation",
    "studio-props",
    "Hairpin studio desk & tether display outside forest set",
  ],
  [
    "prop-grip-cases",
    "Grip Cases & Cables",
    "studio-procedural",
    "studio-workstation",
    "studio-props",
    "Rugged studio cases & coiled power cabling outside set",
  ],
  [
    "studio-ambient",
    "Studio Atmosphere & Exposure",
    "studio-procedural",
    "environment-exposure",
    "studio-props",
    "Exposure, forest haze ambient fill & vignette",
  ],
].map(([Id, Name, Panel, Icon, Parent, Description, ReferenceType, ReferencePreset]) => ({
  Id,
  Name,
  Panel,
  Icon,
  Parent,
  Description,
  ...(ReferenceType ? { ReferenceType } : {}),
  ...(ReferencePreset ? { ReferencePreset } : {}),
}));

export const StudioLobby2InitialValues = {
  ...JSON.parse(JSON.stringify(StudioLobbyInitialValues)),

  // 1) Hero Vehicle perched & angled heroically up the granite rock incline (Forest Sage like Ref 1 & 2!)
  "vehicle-hero": {
    Position: [0.0, 0.56, -0.35],
    Rotation: [8.5, -22, 3.8],
    YawDeg: -22,
    InclineDeg: 8.5,
    BankDeg: 3.8,
    Scale: 0.78,
    PaintHex: "#7ea689",
    Metallic: 0.42,
    Roughness: 0.16,
    Clearcoat: 0.98,
    RimHex: "#1e2126",
    CaliperHex: "#8c9c7a",
  },
  // 3 Companion Vehicles positioned cleanly outside the forest set on the surrounding studio floor
  "vehicle-gt3": {
    Position: [-11.8, 0.0, 4.2],
    Rotation: [0, -24, 0],
    YawDeg: -24,
    InclineDeg: 0,
    BankDeg: 0,
    Scale: 0.74,
    PaintHex: "#111319",
    Metallic: 0.84,
    Roughness: 0.14,
    Clearcoat: 1.0,
    RimHex: "#cfd5de",
    CaliperHex: "#b81d24",
  },
  "vehicle-tourer": {
    Position: [11.8, 0.0, 4.2],
    Rotation: [0, -156, 0],
    YawDeg: -156,
    InclineDeg: 0,
    BankDeg: 0,
    Scale: 0.74,
    PaintHex: "#eceff3",
    Metallic: 0.18,
    Roughness: 0.16,
    Clearcoat: 0.98,
    RimHex: "#1d1f24",
    CaliperHex: "#b81d24",
  },
  "vehicle-reserve": {
    Position: [10.8, 0.0, 9.4],
    Rotation: [0, -138, 0],
    YawDeg: -138,
    InclineDeg: 0,
    BankDeg: 0,
    Scale: 0.74,
    PaintHex: "#9ca5b4",
    Metallic: 0.92,
    Roughness: 0.18,
    Clearcoat: 0.95,
    RimHex: "#7d6850",
    CaliperHex: "#1e4d9b",
  },

  // Forest Soundstage Architecture & Natural Elements
  "l2-forest-backdrop": {
    ProceduralKind: "studio.forest_backdrop",
    Position: [0.0, 0.0, -5.65],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    ScreenWidth: 12.4,
    ScreenHeight: 6.2,
    ProsceniumWidth: 20.5,
    WallHeight: 7.25,
    StudioFlags: true,
    BackdropBrightness: 1.25,
  },
  "l2-rock-outcrop": {
    ProceduralKind: "studio.rock_outcrop",
    Position: [0.0, 0.0, -0.35],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    IslandWidth: 11.4,
    IslandDepth: 9.2,
    InclineHeight: 0.56,
    InclineDeg: 8.5,
    BankDeg: 3.8,
    VehicleYawDeg: -22,
    RockScale: 1.0,
    HasStream: true,
  },
  "l2-fallen-wood": {
    ProceduralKind: "studio.fallen_wood",
    Position: [2.35, 0.02, 2.25],
    Rotation: [0, -14, 0],
    YawDeg: -14,
    LogScale: 1.05,
  },
  "l2-fern-cluster": {
    ProceduralKind: "studio.fern_cluster",
    Position: [0.0, 0.0, -0.35],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    FernCount: 15,
    FernScale: 1.05,
  },
  "l2-grass-plants": {
    ProceduralKind: "studio.grass_plants",
    Position: [0.0, 0.0, -0.35],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    TuftCount: 56,
    GrassScale: 1.05,
  },
  "studio-floor": {
    ProceduralKind: "studio.tiled_floor",
    Position: [0.0, -0.004, 1.5],
    FloorWidth: 46.0,
    FloorDepth: 40.0,
    TileSize: 1.8,
    FloorGloss: 0.42,
    SurfaceTint: "#1c1f24",
  },
  "studio-ceiling": {
    ProceduralKind: "studio.ceiling_truss",
    Position: [0.0, 0.0, -0.8],
    CeilingWidth: 26.0,
    CeilingDepth: 22.0,
    CeilingHeight: 7.25,
    RibCount: 14,
  },

  // Studio Wind Fan & Floating Sunbeam Dust Particles
  "l2-studio-fan": {
    ProceduralKind: "studio.studio_fan",
    Position: [-5.25, 0.0, 1.65],
    Rotation: [0, L2AimFan.YawDeg, 0],
    YawDeg: L2AimFan.YawDeg,
    StandHeight: 1.28,
    FanRadius: 0.52,
    TiltDeg: -4,
    WindSpeed: 0.82,
    GustTurbulence: 0.55,
  },
  "l2-dust-particles": {
    ProceduralKind: "studio.dust_field",
    Position: [0.0, 2.1, -0.2],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    EmitterRadius: 0.14,
    ParticleCount: 280,
    DriftSpeed: 0.72,
    GlowIntensity: 1.05,
    MoteSize: 4.8,
  },

  // Same Studio Lighting Rigs aimed cleanly at the elevated Hero Vehicle on the rock incline!
  "rig-softbox-fixture": {
    ProceduralKind: "studio.light_fixture",
    FixtureStyle: "Overhead Softbox",
    Position: [0.0, 4.42, -0.45],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    ApertureWidth: 6.4,
    ApertureHeight: 3.8,
    HousingDepth: 0.3,
    SuspensionDrop: 2.68,
    BarnDoorSpread: 40,
    YokeTiltDeg: 0,
  },
  "rig-key-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [-4.75, 0.0, 1.45],
    Rotation: [0, L2AimKey.YawDeg, 0],
    YawDeg: L2AimKey.YawDeg,
    StandHeight: 2.35,
    ColumnLift: 0.35,
    LegSpread: 0.78,
    TubeRadius: 0.022,
    Casters: true,
    FloorMat: false,
    HeadTiltDeg: L2AimKey.PitchDeg,
  },
  "rig-key-fixture": {
    ProceduralKind: "studio.light_fixture",
    FixtureStyle: "Barn-Door Fresnel",
    Position: [0, 0, 0],
    ApertureWidth: 0.44,
    ApertureHeight: 0.44,
    HousingDepth: 0.42,
    BarnDoorSpread: 44,
    YokeTiltDeg: L2AimKey.PitchDeg,
  },
  "light-key-ies": {
    ...JSON.parse(JSON.stringify(StudioLobbyInitialValues["light-key-ies"])),
    ReferenceInspector: {
      Preset: "IES Downlight",
      Properties: {
        ...StudioLobbyInitialValues["light-key-ies"].ReferenceInspector.Properties,
        lumens: 15500,
        temperature: 3450,
        cone: 54,
        target: [...Lobby2HeroAimTarget],
      },
    },
  },
  "rig-umbrella-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [4.85, 0.0, 2.15],
    Rotation: [0, L2AimUmbrella.YawDeg, 0],
    YawDeg: L2AimUmbrella.YawDeg,
    StandHeight: 2.08,
    ColumnLift: 0.29,
    LegSpread: 0.72,
    TubeRadius: 0.02,
    Casters: true,
    FloorMat: false,
    HeadTiltDeg: L2AimUmbrella.PitchDeg,
  },
  "rig-umbrella-fixture": {
    ProceduralKind: "studio.light_fixture",
    FixtureStyle: "Parabolic Umbrella",
    Position: [0, 0, 0],
    ApertureWidth: 1.55,
    ApertureHeight: 1.55,
    HousingDepth: 0.52,
    BarnDoorSpread: 35,
    YokeTiltDeg: L2AimUmbrella.PitchDeg,
  },
  "rig-rim-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [-4.95, 0.0, -2.55],
    Rotation: [0, L2AimRim.YawDeg, 0],
    YawDeg: L2AimRim.YawDeg,
    StandHeight: 2.42,
    ColumnLift: 0.35,
    LegSpread: 0.76,
    TubeRadius: 0.021,
    Casters: true,
    FloorMat: false,
    HeadTiltDeg: L2AimRim.PitchDeg,
  },
  "rig-rim-fixture": {
    ProceduralKind: "studio.light_fixture",
    FixtureStyle: "Studio LED Panel",
    Position: [0, 0, 0],
    ApertureWidth: 1.05,
    ApertureHeight: 0.62,
    HousingDepth: 0.14,
    BarnDoorSpread: 30,
    YokeTiltDeg: L2AimRim.PitchDeg,
  },
  "rig-accent-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [5.05, 0.0, -2.25],
    Rotation: [0, L2AimAccent.YawDeg, 0],
    YawDeg: L2AimAccent.YawDeg,
    StandHeight: 2.32,
    ColumnLift: 0.32,
    LegSpread: 0.74,
    TubeRadius: 0.021,
    Casters: true,
    FloorMat: false,
    HeadTiltDeg: L2AimAccent.PitchDeg,
  },
  "rig-accent-fixture": {
    ProceduralKind: "studio.light_fixture",
    FixtureStyle: "Barn-Door Fresnel",
    Position: [0, 0, 0],
    ApertureWidth: 0.42,
    ApertureHeight: 0.42,
    HousingDepth: 0.4,
    BarnDoorSpread: 42,
    YokeTiltDeg: L2AimAccent.PitchDeg,
  },
  "light-accent-ies": {
    ...JSON.parse(JSON.stringify(StudioLobbyInitialValues["light-accent-ies"])),
    ReferenceInspector: {
      Preset: "IES Downlight",
      Properties: {
        ...StudioLobbyInitialValues["light-accent-ies"].ReferenceInspector.Properties,
        lumens: 14200,
        temperature: 3250,
        cone: 52,
        target: [...Lobby2HeroAimTarget],
      },
    },
  },

  // Foreground Camera Rigs (outside the forest moss island)
  "rig-cam-a-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [-3.65, 0.0, 6.25],
    Rotation: [0, L2AimCamA.YawDeg, 0],
    YawDeg: L2AimCamA.YawDeg,
    StandHeight: 1.56,
    ColumnLift: 0.26,
    LegSpread: 0.72,
    TubeRadius: 0.024,
    Casters: false,
    FloorMat: true,
    HeadTiltDeg: L2AimCamA.PitchDeg,
  },
  "rig-cam-a-body": {
    ProceduralKind: "studio.cinema_camera",
    CameraStyle: "Cinema Matte Box",
    Position: [0, 0, 0],
    BodyLength: 0.44,
    LensLength: 0.32,
    MatteBoxWidth: 0.28,
    PitchDeg: L2AimCamA.PitchDeg,
  },
  "rig-cam-b-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [3.15, 0.0, 6.15],
    Rotation: [0, L2AimCamB.YawDeg, 0],
    YawDeg: L2AimCamB.YawDeg,
    StandHeight: 1.42,
    ColumnLift: 0.23,
    LegSpread: 0.66,
    TubeRadius: 0.021,
    Casters: false,
    FloorMat: true,
    HeadTiltDeg: L2AimCamB.PitchDeg,
  },
  "rig-cam-b-body": {
    ProceduralKind: "studio.cinema_camera",
    CameraStyle: "Medium Format Tether",
    Position: [0, 0, 0],
    BodyLength: 0.32,
    LensLength: 0.22,
    MatteBoxWidth: 0.2,
    PitchDeg: L2AimCamB.PitchDeg,
  },

  "prop-workstation": {
    ProceduralKind: "studio.workstation",
    Position: [6.4, 0.0, 6.85],
    Rotation: [0, -28, 0],
    YawDeg: -28,
    DeskWidth: 1.48,
    DeskDepth: 0.72,
    DeskHeight: 0.78,
    FlightCases: true,
    CoiledCables: true,
    HasDesk: true,
  },
  "prop-grip-cases": {
    ProceduralKind: "studio.workstation",
    Position: [-6.8, 0.0, 6.55],
    Rotation: [0, 22, 0],
    YawDeg: 22,
    DeskWidth: 1.0,
    DeskDepth: 0.55,
    DeskHeight: 0.65,
    FlightCases: true,
    CoiledCables: true,
    HasDesk: false,
  },

  "studio-ambient": {
    ProceduralKind: "studio.ambient",
    Exposure: 1.18,
    AmbientFill: 0.16,
    ShadowDepth: 0.75,
    Vignette: 0.3,
    ShowLightGizmos: false,
  },
};

// ============================================================================
// STUDIO LOBBY 3 · MECHANICS GARAGE AT A RACING STADIUM
// Real 3D multi-lane exterior asphalt racing track, FIA red/white apex kerbs,
// pit wall, start/finish gantry & 14-tier red/yellow stadium grandstands under
// a sunlit 3D sky dome (NO 2D backdrop image!), NO photographic studio light
// stands, volumetric garage & tire smoke, 4-post hydraulic car lift with live
// elevated car, double-bank cherry-red tool chest, workbench, air compressor,
// rolling tool cart, tire rack, galvanized steel cages & linear ceiling LEDs!
// ============================================================================
const L3AimSun = ComputeAimAngles([-9.4, 8.2, -13.5], Lobby3HeroAimTarget);
const L3AimPortal = ComputeAimAngles([-4.2, 3.1, -6.3], Lobby3HeroAimTarget);
const L3AimBayLamp = ComputeAimAngles([5.2, 5.4, 1.4], Lobby3HeroAimTarget);
const L3AimCamA = ComputeAimAngles([-1.25, 1.75, 4.95], Lobby3HeroAimTarget);
const L3AimCamB = ComputeAimAngles([1.85, 1.58, 4.85], Lobby3HeroAimTarget);

export const StudioLobby3Rows = [
  // Vehicles collection: Hero Signal-Orange GT + Elevated Car on Hydraulic Lift + 2 Paddock Cars
  ["studio-vehicles", "Vehicles", "group", "folder-scene", null, "Racing Stadium Garage lineup · 4 cars (including 1 on hydraulic lift)"],
  [
    "vehicle-hero",
    "Hero GT · Pit Bay Center",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "ControlledIntegrator · Signal Orange GT bathed in afternoon pit-lane sunbeam & exhaust smoke",
  ],
  [
    "vehicle-gt3",
    "Alpine GT · Right Pit Bay",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "ControlledIntegrator · Paddock GT car staged in right bay",
  ],
  [
    "vehicle-tourer",
    "Midnight Cobalt · Outer Paddock",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "ControlledIntegrator · Reserve track car on outer pit apron",
  ],

  // Racing Stadium Garage Architecture, Real 3D Track & Grandstands, Hydraulic Car Lift (with Elevated Car!)
  ["studio-architecture", "Racing Stadium & Pit Garage", "group", "folder-world", null, "Real 3D multi-lane asphalt racing track, tiered stadium grandstands, concrete pit garage & hydraulic lift"],
  [
    "l3-race-track",
    "3D Racing Track & Stadium",
    "studio-procedural",
    "studio-track",
    "studio-architecture",
    "Real 3D multi-lane asphalt circuit, white lane dividers, starting grid, red/white kerbs, pit wall, gantry & 14-tier grandstands",
  ],
  [
    "l3-garage-shell",
    "Pit Garage, Cages & Mezzanine",
    "studio-procedural",
    "studio-stadium",
    "studio-architecture",
    "Open concrete pit archway, galvanized steel security cages, two-story mezzanine, chain hoist & linear ceiling LEDs",
  ],
  [
    "l3-car-lift",
    "Hydraulic 4-Post Car Lift",
    "studio-procedural",
    "studio-lift",
    "studio-architecture",
    "Heavy hydraulic mechanic lift · LiftHeight raises & lowers the elevated car live",
  ],
  [
    "vehicle-lift",
    "Track Coupe · On Hydraulic Lift",
    "studio-vehicle",
    "studio-vehicle",
    "l3-car-lift",
    "ControlledIntegrator · Elevated race car mounted directly on the hydraulic lift deck",
  ],
  [
    "studio-floor",
    "Polished Concrete Pit Floor",
    "studio-procedural",
    "studio-floor-grid",
    "studio-architecture",
    "Tire-scuffed glossy dark concrete motorsport garage floor meeting the outdoor pit apron",
  ],

  // Mechanics Garage Equipment, Toolboxes, Workbench, Air Compressor, Cables & Volumetric Smoke!
  ["studio-props", "Mechanics Equipment & Smoke", "group", "studio-toolbox", null, "Toolboxes, workbench, air compressor, tire rack, cables & volumetric garage smoke"],
  [
    "l3-garage-smoke",
    "Volumetric Garage & Tire Smoke",
    "studio-procedural",
    "studio-smoke",
    "studio-props",
    "Billowing volumetric exhaust, tire & golden sunbeam haze curling across the pit garage",
  ],
  [
    "l3-tool-chest",
    "Double-Bank Cherry-Red Tool Chest",
    "studio-procedural",
    "studio-toolbox",
    "studio-props",
    "Heavy 10-drawer Snap-on style rolling tool chest, flip-lid top box, sockets & impact wrench",
  ],
  [
    "l3-tool-cart",
    "Rolling Cherry-Red Tool Cart",
    "studio-procedural",
    "studio-toolbox",
    "studio-props",
    "Stainless service cart with stacked cherry-red toolboxes, spare slicks & motor oil can",
  ],
  [
    "l3-workbench",
    "Mechanic's Workbench & Pegboard",
    "studio-procedural",
    "studio-garage",
    "studio-props",
    "Steel/butcher-block workbench with red bench vise, wrench pegboard & racing oil drum",
  ],
  [
    "l3-air-compressor",
    "Air Compressor & Welding Cart",
    "studio-procedural",
    "studio-garage",
    "studio-props",
    "Vertical cherry-red 80-gallon air compressor, coiled yellow hose & pressurized welding bottles",
  ],
  [
    "l3-tire-rack",
    "Racing Slick Tire Rack & Jack",
    "studio-procedural",
    "studio-garage",
    "studio-props",
    "Two-tier motorsport tire rack, hydraulic floor trolley jack & yellow jack stands",
  ],
  [
    "l3-diag-cabinet",
    "Diagnostic Telemetry Cabinet",
    "studio-procedural",
    "studio-workstation",
    "studio-props",
    "Rolling red diagnostic chest & live pit telemetry screen",
  ],
  [
    "l3-garage-cables",
    "Floor Air Hoses & Cable Ramp",
    "studio-procedural",
    "studio-cables",
    "studio-props",
    "Snaking pneumatic air hoses, power cables & yellow rubber floor cable ramp",
  ],
  [
    "l3-dust-particles",
    "Sunbeam Garage Dust Motes",
    "studio-procedural",
    "studio-dust",
    "studio-props",
    "Warm atmospheric motes drifting through the afternoon pit-archway sunlight shaft",
  ],
  [
    "studio-ambient",
    "Garage Exposure & Atmosphere",
    "studio-procedural",
    "environment-exposure",
    "studio-props",
    "ACES exposure, dark concrete contrast & sunlit stadium bounce",
  ],

  // Architectural Garage & Stadium Lighting (ZERO photographic studio light stands / umbrellas / softboxes!)
  ["studio-lighting", "Garage & Stadium Lighting", "group", "folder-generic", null, "Architectural overhead garage linear LEDs & natural afternoon stadium sunlight (no studio rigs)"],
  [
    "light-overhead-area",
    "Garage Ceiling Linear LEDs",
    "light",
    "editor-area-light",
    "studio-lighting",
    "Rect Area Light · crisp 5800 K overhead industrial ceiling linear LED bank",
    "arealight",
    "Softbox",
  ],
  [
    "light-key-ies",
    "Afternoon Stadium Sunlight",
    "light",
    "editor-dome-light",
    "studio-lighting",
    "IES Photometric · golden late-afternoon stadium sunlight streaming through open pit archway",
    "ieslight",
    "IES Downlight",
  ],
  [
    "light-rim-area",
    "Open Pit Archway Sky Fill",
    "light",
    "editor-area-light",
    "studio-lighting",
    "Rect Area Light · natural outdoor track daylight spill through pit portal",
    "arealight",
    "Softbox",
  ],
  [
    "light-accent-ies",
    "Mechanic Bay Overhead Lamp",
    "light",
    "editor-dome-light",
    "studio-lighting",
    "IES Photometric · warm 3400 K industrial ceiling worklamp over tool bay",
    "ieslight",
    "IES Downlight",
  ],

  // Camera Rigs
  ["cameras", "Camera Rigs", "group", "camera", null, "Unrestricted Editor Camera & Pit Garage Game Camera rigs"],
  [
    "camera",
    "Editor Camera",
    "camera",
    "camera",
    "cameras",
    "Unrestricted free 360° editor navigation camera",
  ],
  [
    "rig-cam-a-tripod",
    "Cinema Tripod A",
    "studio-procedural",
    "studio-tripod",
    "cameras",
    "Pit garage cinema camera tripod on rubber mat",
  ],
  [
    "rig-cam-a-body",
    "Cinema Camera A",
    "studio-procedural",
    "studio-cinema-camera",
    "rig-cam-a-tripod",
    "Cinema matte-box camera mounted on Tripod A",
  ],
  [
    "cam-configurator",
    "Car Configurator Camera",
    "camera",
    "camera",
    "rig-cam-a-body",
    "Moving Game Camera · Pit Bay Opening Reveal + Showroom Orbit",
  ],
  [
    "rig-cam-b-tripod",
    "Cinema Tripod B",
    "studio-procedural",
    "studio-tripod",
    "cameras",
    "Foreground right secondary pit camera tripod",
  ],
  [
    "rig-cam-b-body",
    "Cinema Camera B",
    "studio-procedural",
    "studio-cinema-camera",
    "rig-cam-b-tripod",
    "Medium format tether camera mounted on Tripod B",
  ],
  [
    "cam-profile",
    "Profile 65mm Camera",
    "camera",
    "camera",
    "rig-cam-b-body",
    "65mm pit-lane profile camera aimed at Signal Orange Hero GT",
  ],
].map(([Id, Name, Panel, Icon, Parent, Description, ReferenceType, ReferencePreset]) => ({
  Id,
  Name,
  Panel,
  Icon,
  Parent,
  Description,
  ...(ReferenceType ? { ReferenceType } : {}),
  ...(ReferencePreset ? { ReferencePreset } : {}),
}));

export const StudioLobby3InitialValues = {
  ...JSON.parse(JSON.stringify(StudioLobbyInitialValues)),

  // 1) Signal Orange Hero GT car parked heroically in the sunlit pit-bay shaft (Ref Image 1!)
  "vehicle-hero": {
    Position: [0.35, 0.0, 0.25],
    Rotation: [0, -146, 0],
    YawDeg: -146,
    InclineDeg: 0,
    BankDeg: 0,
    Scale: 0.78,
    PaintHex: "#e86512",
    Metallic: 0.62,
    Roughness: 0.14,
    Clearcoat: 1.0,
    RimHex: "#1b1d22",
    CaliperHex: "#e86512",
  },
  // 2) Elevated Track Coupe mounted directly atop the 4-post Hydraulic Car Lift (Ref Image 2!)
  "vehicle-lift": {
    Position: [0.0, 0.0, 0.0],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    InclineDeg: 0,
    BankDeg: 0,
    Scale: 0.74,
    PaintHex: "#111319",
    Metallic: 0.86,
    Roughness: 0.14,
    Clearcoat: 1.0,
    RimHex: "#cfd5de",
    CaliperHex: "#b81d24",
  },
  // 3) Companion GT parked cleanly in open front-right garage bay (clear of right mezzanine, stairs & tripods!)
  "vehicle-gt3": {
    Position: [5.45, 0.0, 8.65],
    Rotation: [0, -142, 0],
    YawDeg: -142,
    InclineDeg: 0,
    BankDeg: 0,
    Scale: 0.75,
    PaintHex: "#eceff3",
    Metallic: 0.18,
    Roughness: 0.15,
    Clearcoat: 0.98,
    RimHex: "#1d1f24",
    CaliperHex: "#b81d24",
  },
  // 4) Reserve track car parked cleanly in open front-left garage bay (clear of left mezzanine, stairs & tripods!)
  "vehicle-tourer": {
    Position: [-5.35, 0.0, 8.75],
    Rotation: [0, -36, 0],
    YawDeg: -36,
    InclineDeg: 0,
    BankDeg: 0,
    Scale: 0.75,
    PaintHex: "#13294b",
    Metallic: 0.85,
    Roughness: 0.16,
    Clearcoat: 1.0,
    RimHex: "#7d6850",
    CaliperHex: "#e86512",
  },

  // Real 3D Exterior Multi-Lane Racing Track, Kerbs, Pit Wall, Gantry, 14-Tier Grandstands & Sunlit Sky Dome!
  "l3-race-track": {
    ProceduralKind: "studio.race_track",
    Position: [0.0, 0.0, 0.0],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    TrackLength: 150,
    TrackLanes: 3,
    ShowGrandstands: true,
    ShowGantry: true,
    SunlightIntensity: 1.25,
  },
  // Concrete Pit Garage Shell, Galvanized Steel Security Cages, Mezzanine Catwalks & Linear Shop LEDs (NO 2D image!)
  "l3-garage-shell": {
    ProceduralKind: "studio.garage_shell",
    Position: [0.0, 0.0, 0.0],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    GarageWidth: 22.0,
    GarageDepth: 18.0,
    GarageHeight: 7.15,
    ShowMezzanine: true,
    ShowLinearLeds: true,
  },
  // Heavy 4-Post Hydraulic Car Lift (oriented cleanly along left pit bay, clear of mezzanine & Hero GT!)
  "l3-car-lift": {
    ProceduralKind: "studio.car_lift",
    Position: [-5.55, 0.0, -1.55],
    Rotation: [0, 90, 0],
    YawDeg: 90,
    LiftHeight: 2.12,
    PostHeight: 3.85,
  },
  // Glossy dark concrete garage interior floor ending cleanly at Z = -6.22 so real 3D exterior pit lane & track begin!
  "studio-floor": {
    ProceduralKind: "studio.tiled_floor",
    Position: [0.0, -0.004, 6.2],
    FloorWidth: 44.0,
    FloorDepth: 24.8,
    TileSize: 2.8,
    FloorGloss: 0.76,
    SurfaceTint: "#202226",
  },

  // Volumetric Garage, Tire & Sunbeam Smoke Plumes!
  "l3-garage-smoke": {
    ProceduralKind: "studio.garage_smoke",
    Position: [0.85, 0.0, 0.95],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    EmitterRadius: 0.22,
    SmokeDensity: 1.15,
    BillowSpeed: 0.65,
    PlumeSpread: 1.18,
    SunbeamWarmth: 0.72,
    CloudCount: 145,
  },

  // Packed Mechanics Workshop Equipment: zero overlap with columns, stairs, lift, or vehicles!
  "l3-tool-chest": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "tool-chest",
    Position: [7.1, 0.0, -2.4],
    Rotation: [0, -85, 0],
    YawDeg: -85,
  },
  "l3-tool-cart": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "tool-cart",
    Position: [5.35, 0.0, 2.2],
    Rotation: [0, -32, 0],
    YawDeg: -32,
  },
  "l3-workbench": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "workbench",
    Position: [9.75, 0.0, -0.35],
    Rotation: [0, -90, 0],
    YawDeg: -90,
  },
  "l3-air-compressor": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "air-compressor",
    Position: [-9.65, 0.0, 3.85],
    Rotation: [0, 90, 0],
    YawDeg: 90,
  },
  "l3-tire-rack": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "tire-rack",
    Position: [4.05, 0.0, -4.55],
    Rotation: [0, 0, 0],
    YawDeg: 0,
  },
  "l3-diag-cabinet": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "diag-cabinet",
    Position: [-1.55, 0.0, -4.65],
    Rotation: [0, 18, 0],
    YawDeg: 18,
  },
  "l3-garage-cables": {
    ProceduralKind: "studio.garage_cables",
    Position: [0.0, 0.0, 0.0],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    CableSpan: 11.5,
  },
  "l3-dust-particles": {
    ProceduralKind: "studio.dust_field",
    Position: [-0.8, 2.0, -0.4],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    EmitterRadius: 0.14,
    ParticleCount: 165,
    DriftSpeed: 0.36,
    GlowIntensity: 0.92,
    MoteSize: 4.0,
  },

  // Architectural Garage & Stadium Lighting (ZERO studio tripod light stands!)
  "light-overhead-area": {
    ...JSON.parse(JSON.stringify(StudioLobbyInitialValues["light-overhead-area"])),
    Position: [0.0, 6.45, 0.35],
    DownwardArea: true,
    ReferenceInspector: {
      Preset: "Softbox",
      Properties: {
        ...StudioLobbyInitialValues["light-overhead-area"].ReferenceInspector.Properties,
        width: 12.0,
        height: 8.0,
        lumens: 9800,
        temperature: 5850,
      },
    },
  },
  "light-key-ies": {
    ...JSON.parse(JSON.stringify(StudioLobbyInitialValues["light-key-ies"])),
    Position: [-9.4, 8.2, -13.5],
    Rotation: [L3AimSun.PitchDeg, L3AimSun.YawDeg, 0],
    YawDeg: L3AimSun.YawDeg,
    PitchDeg: L3AimSun.PitchDeg,
    ReferenceInspector: {
      Preset: "IES Downlight",
      Properties: {
        ...StudioLobbyInitialValues["light-key-ies"].ReferenceInspector.Properties,
        lumens: 24500,
        temperature: 4550,
        cone: 72,
        target: [...Lobby3HeroAimTarget],
      },
    },
  },
  "light-rim-area": {
    ...JSON.parse(JSON.stringify(StudioLobbyInitialValues["light-rim-area"])),
    Position: [-4.2, 3.1, -6.3],
    Rotation: [L3AimPortal.PitchDeg, L3AimPortal.YawDeg, 0],
    YawDeg: L3AimPortal.YawDeg,
    PitchDeg: L3AimPortal.PitchDeg,
    ReferenceInspector: {
      Preset: "Softbox",
      Properties: {
        ...StudioLobbyInitialValues["light-rim-area"].ReferenceInspector.Properties,
        width: 7.5,
        height: 3.6,
        lumens: 6400,
        temperature: 5400,
      },
    },
  },
  "light-accent-ies": {
    ...JSON.parse(JSON.stringify(StudioLobbyInitialValues["light-accent-ies"])),
    Position: [5.2, 5.4, 1.4],
    Rotation: [L3AimBayLamp.PitchDeg, L3AimBayLamp.YawDeg, 0],
    YawDeg: L3AimBayLamp.YawDeg,
    PitchDeg: L3AimBayLamp.PitchDeg,
    ReferenceInspector: {
      Preset: "IES Downlight",
      Properties: {
        ...StudioLobbyInitialValues["light-accent-ies"].ReferenceInspector.Properties,
        lumens: 11800,
        temperature: 3400,
        cone: 64,
        target: [...Lobby3HeroAimTarget],
      },
    },
  },

  // Foreground Camera Rigs aimed at Hero GT in Pit Bay Center (clear of all vehicles & props!)
  "rig-cam-a-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [-1.25, 0.0, 4.95],
    Rotation: [0, L3AimCamA.YawDeg, 0],
    YawDeg: L3AimCamA.YawDeg,
    StandHeight: 1.48,
    ColumnLift: 0.24,
    LegSpread: 0.72,
    TubeRadius: 0.024,
    Casters: false,
    FloorMat: true,
    HeadTiltDeg: L3AimCamA.PitchDeg,
  },
  "rig-cam-a-body": {
    ProceduralKind: "studio.cinema_camera",
    CameraStyle: "Cinema Matte Box",
    Position: [0, 0, 0],
    BodyLength: 0.44,
    LensLength: 0.32,
    MatteBoxWidth: 0.28,
    PitchDeg: L3AimCamA.PitchDeg,
  },
  "rig-cam-b-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [1.85, 0.0, 4.85],
    Rotation: [0, L3AimCamB.YawDeg, 0],
    YawDeg: L3AimCamB.YawDeg,
    StandHeight: 1.34,
    ColumnLift: 0.21,
    LegSpread: 0.66,
    TubeRadius: 0.021,
    Casters: false,
    FloorMat: true,
    HeadTiltDeg: L3AimCamB.PitchDeg,
  },
  "rig-cam-b-body": {
    ProceduralKind: "studio.cinema_camera",
    CameraStyle: "Medium Format Tether",
    Position: [0, 0, 0],
    BodyLength: 0.32,
    LensLength: 0.22,
    MatteBoxWidth: 0.2,
    PitchDeg: L3AimCamB.PitchDeg,
  },

  "studio-ambient": {
    ProceduralKind: "studio.ambient",
    Exposure: 1.18,
    AmbientFill: 0.16,
    ShadowDepth: 0.76,
    Vignette: 0.26,
    ShowLightGizmos: false,
  },
};

export function KelvinToRgb(Kelvin) {
  const Temp = Math.max(1800, Math.min(12000, Number(Kelvin || 5600))) / 100;
  let R, G, B;
  if (Temp <= 66) {
    R = 255;
    G = 99.4708025861 * Math.log(Temp) - 161.1195681661;
    B = Temp <= 19 ? 0 : 138.5177312231 * Math.log(Temp - 10) - 305.0447927307;
  } else {
    R = 329.698727446 * Math.pow(Temp - 60, -0.1332047592);
    G = 288.1221695283 * Math.pow(Temp - 60, -0.0755148492);
    B = 255;
  }
  return [
    Math.max(0, Math.min(255, R)) / 255,
    Math.max(0, Math.min(255, G)) / 255,
    Math.max(0, Math.min(255, B)) / 255,
  ];
}

export function HexToLinearRgb(Hex) {
  const Clean = String(Hex || "#ffffff").replace("#", "");
  const Full =
    Clean.length === 3
      ? Clean.split("").map((C) => C + C).join("")
      : Clean.padEnd(6, "f").slice(0, 6);
  const Int = parseInt(Full, 16);
  const Srgb = [((Int >> 16) & 255) / 255, ((Int >> 8) & 255) / 255, (Int & 255) / 255];
  return Srgb.map((C) => Math.pow(C, 2.2));
}

// Compute effective world transform { Position, YawRad, PitchRad, Forward, Visible } for every row
// respecting parent tripod mount heights and hierarchical parenting.
export function ResolveStudioHierarchy(Rows, Values, Hidden) {
  const ById = {};
  for (const Row of Rows) ById[Row.Id] = Row;
  const Cache = {};
  const VisibleCache = {};

  function IsVisible(Id) {
    if (Id in VisibleCache) return VisibleCache[Id];
    const Row = ById[Id];
    if (!Row) return false;
    if (Hidden[Id]) {
      VisibleCache[Id] = false;
      return false;
    }
    VisibleCache[Id] = Row.Parent ? IsVisible(Row.Parent) : true;
    return VisibleCache[Id];
  }

  function ReadYawDeg(Val) {
    if (Array.isArray(Val.Rotation) && Number.isFinite(Val.Rotation[1])) {
      return Number(Val.Rotation[1]);
    }
    return Number(Val.YawDeg) || 0;
  }

  function ReadPitchDeg(Val) {
    if (Val.YokeTiltDeg !== undefined) return Number(Val.YokeTiltDeg) || 0;
    if (Val.PitchDeg !== undefined) return Number(Val.PitchDeg) || 0;
    if (Val.HeadTiltDeg !== undefined) return Number(Val.HeadTiltDeg) || 0;
    if (Array.isArray(Val.Rotation) && Number.isFinite(Val.Rotation[0])) {
      return Number(Val.Rotation[0]);
    }
    return 0;
  }

  function Resolve(Id) {
    if (Id in Cache) return Cache[Id];
    const Row = ById[Id];
    const Val = Values[Id] || {};
    const LocalPos = Val.Position || Val.LocalOffset || [0, 0, 0];
    const LocalYaw = (ReadYawDeg(Val) * Math.PI) / 180;
    const LocalPitch = (ReadPitchDeg(Val) * Math.PI) / 180;
    const LocalIncline = ((Val.InclineDeg !== undefined ? Number(Val.InclineDeg) : Number(Val.Rotation?.[0] || 0)) * Math.PI) / 180;
    const LocalBank = ((Val.BankDeg !== undefined ? Number(Val.BankDeg) : Number(Val.Rotation?.[2] || 0)) * Math.PI) / 180;

    if (!Row || !Row.Parent || !ById[Row.Parent] || ById[Row.Parent].Panel === "group") {
      Cache[Id] = {
        Position: [LocalPos[0], LocalPos[1], LocalPos[2]],
        YawRad: LocalYaw,
        PitchRad: LocalPitch,
        InclineRad: LocalIncline,
        BankRad: LocalBank,
        Forward: ComputeForwardVector(LocalYaw, LocalPitch),
        Visible: IsVisible(Id),
      };
      return Cache[Id];
    }

    const ParentRow = ById[Row.Parent];
    const ParentVal = Values[Row.Parent] || {};
    const ParentXf = Resolve(Row.Parent);
    let MountY = 0;
    if (ParentVal.ProceduralKind === "studio.tripod") {
      MountY = ComputeTripodMountHeight(ParentVal);
    } else if (ParentVal.ProceduralKind === "studio.car_lift") {
      MountY = Math.max(0.15, Math.min(2.6, Number(ParentVal.LiftHeight ?? 2.12)));
    }

    const CosY = Math.cos(ParentXf.YawRad);
    const SinY = Math.sin(ParentXf.YawRad);
    // Matches ModelTransformMat: worldX = x*cos + z*sin, worldZ = -x*sin + z*cos
    const Rx = LocalPos[0] * CosY + LocalPos[2] * SinY;
    const Rz = -LocalPos[0] * SinY + LocalPos[2] * CosY;

    const WorldYaw = ParentXf.YawRad + LocalYaw;
    // Fixture or camera inherits parent tripod head tilt unless overridden by its own YokeTiltDeg/PitchDeg
    let WorldPitch = LocalPitch;
    if (Row.Panel === "light" || Row.Panel === "camera") {
      WorldPitch = ParentXf.PitchRad;
    } else if (ParentRow.Panel === "studio-procedural" && Val.YokeTiltDeg === undefined && Val.PitchDeg === undefined) {
      WorldPitch = ParentXf.PitchRad;
    }

    Cache[Id] = {
      Position: [
        ParentXf.Position[0] + Rx,
        ParentXf.Position[1] + MountY + LocalPos[1],
        ParentXf.Position[2] + Rz,
      ],
      YawRad: WorldYaw,
      PitchRad: WorldPitch,
      Forward: ComputeForwardVector(WorldYaw, WorldPitch),
      Visible: IsVisible(Id),
    };
    return Cache[Id];
  }

  for (const Row of Rows) Resolve(Row.Id);
  return Cache;
}

// ============================================================================================================
// PLAYABLE TRAINING AREA PROVING GROUND LEVEL DEFINITION (`studio-training`)
// ============================================================================================================
export const TrainingAreaRows = [
  ["studio-vehicles", "Vehicles", "group", "folder-scene", null, "Proving ground fleet · 1 drivable GRIT GT-R + 2 paddock cars"],
  [
    "vehicle-hero",
    "GT-R Test Vehicle · Drivable",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "Articulated FCT1 chassis + 4 GRIT MF6.1 wheels · real-time keyboard/touch driving physics",
  ],
  [
    "vehicle-gt3",
    "Drift Spec · Paddock Bay",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "Parked rear-drive setup beside timing pavilion",
  ],
  [
    "vehicle-tourer",
    "Endurance Spec · Paddock Bay",
    "studio-vehicle",
    "studio-vehicle",
    "studio-vehicles",
    "Parked GT reference car beside timing pavilion",
  ],

  ["training-course", "Proving Ground", "group", "folder-world", null, "Jump ramp, speed bumps, moguls, wet skidpad, gravel & split-mu"],
  [
    "training-ground",
    "Training Area · Proving Ground",
    "studio-procedural",
    "studio-track",
    "training-course",
    "122 m × 122 m GRIT proving ground · steel-truss pit garage, 14-tier grandstand, light tunnel, ISO containers & granite cliffs",
  ],

  ["training-pit-props", "Pit Bays & Workshop Equipment", "group", "studio-toolbox", null, "4-post hydraulic car lift, cherry-red tool chests, workbench, tire rack, compressor & cables"],
  [
    "train-prop-lift",
    "4-Post Hydraulic Car Lift",
    "studio-procedural",
    "studio-lift",
    "training-pit-props",
    "Full-scale drive-through 4-post lift on East Scrutineering Apron (clear under deck between posts!)",
  ],
  [
    "train-prop-toolchest",
    "Double-Bank Tool Chest · Bay 1",
    "studio-procedural",
    "studio-toolbox",
    "training-pit-props",
    "10-drawer cherry-red rolling tool chest tucked inside Pit Bay 1",
  ],
  [
    "train-prop-workbench",
    "Mechanic's Workbench · Bay 1",
    "studio-procedural",
    "studio-garage",
    "training-pit-props",
    "Butcher-block steel workbench with vise, pegboard wrenches & oil drum",
  ],
  [
    "train-prop-compressor",
    "80-Gal Air Compressor · Bay 2",
    "studio-procedural",
    "studio-garage",
    "training-pit-props",
    "Cherry-red vertical compressor, pneumatic hose & welding cart in Pit Bay 2",
  ],
  [
    "train-prop-tirerack",
    "Racing Slick Tire Rack · Bay 2",
    "studio-procedural",
    "studio-garage",
    "training-pit-props",
    "Two-tier motorsport slick tire rack & hydraulic floor jack",
  ],
  [
    "train-prop-toolcart",
    "Rolling Pit Service Cart",
    "studio-procedural",
    "studio-toolbox",
    "training-pit-props",
    "Mobile stainless tool cart staged outside East Hospitality Pavilion",
  ],
  [
    "train-prop-diagcabinet",
    "Telemetry Diagnostic Cabinet",
    "studio-procedural",
    "studio-workstation",
    "training-pit-props",
    "Rolling telemetry chest & live pit monitor beside Race Control entrance",
  ],
  [
    "train-prop-cables",
    "Pit Air Hoses & Cable Ramp",
    "studio-procedural",
    "studio-cables",
    "training-pit-props",
    "Pneumatic compressor lines & rubber cable ramp crossing pit apron",
  ],
  [
    "train-pit-smoke",
    "Paddock Sunbeam Haze",
    "studio-procedural",
    "studio-smoke",
    "training-pit-props",
    "Volumetric sunlit paddock dust & warm pit haze",
  ],

  ["training-woodland", "Trackside Granite & Fern Corners", "group", "folder-world", null, "Sculpted mossy granite boulder islands, fern rosettes & fallen timber (zero low-poly cones!)"],
  [
    "train-rock-nw",
    "Granite Rock Outcrop · NW",
    "studio-procedural",
    "studio-rock",
    "training-woodland",
    "Sculpted mossy granite outcrop & woodland stream in NW corner",
  ],
  [
    "train-fern-nw",
    "Pinnate Fern Cluster · NW",
    "studio-procedural",
    "studio-foliage",
    "training-woodland",
    "Arching 3D serrated woodland fern rosettes on NW boulder island",
  ],
  [
    "train-grass-nw",
    "Woodland Grass Tufts · NW",
    "studio-procedural",
    "studio-foliage",
    "training-woodland",
    "Organic curving grass clumps carpeting NW granite corner",
  ],
  [
    "train-wood-nw",
    "Gnarled Fallen Timber · NW",
    "studio-procedural",
    "studio-foliage",
    "training-woodland",
    "Weathered fluted fallen tree trunk & twisted roots on NW island",
  ],
  [
    "train-rock-se",
    "Granite Rock Outcrop · SE",
    "studio-procedural",
    "studio-rock",
    "training-woodland",
    "Sculpted mossy granite outcrop in SE stadium corner",
  ],
  [
    "train-fern-se",
    "Pinnate Fern Cluster · SE",
    "studio-procedural",
    "studio-foliage",
    "training-woodland",
    "Arching 3D serrated woodland fern rosettes on SE boulder island",
  ],
  [
    "train-grass-se",
    "Woodland Grass Tufts · SE",
    "studio-procedural",
    "studio-foliage",
    "training-woodland",
    "Organic curving grass clumps carpeting SE granite corner",
  ],

  ["training-robotics", "Dino Robotics Bay", "group", "folder-scene", null, "Animatronic 23-joint museum T-Rex hydraulics & 2-bone IK test bay"],
  [
    "trex-animatronic",
    "T-Rex Animatronic Rig · Dino Bay",
    "studio-trex",
    "studio-trex",
    "training-robotics",
    "Museum-grade 56K-tri rigged T-Rex fossil with 16 hydraulic actuators, steel tendon wires & 2-bone leg IK",
  ],
  [
    "trex-gantry",
    "Dino Bay Test Gantry & HPU",
    "studio-procedural",
    "studio-garage",
    "training-robotics",
    "Flush calibration pad, safety perimeter ring, beacon stanchions & twin HPU pumps",
  ],

  ["studio-cameras", "Cameras & Lighting", "group", "folder-lighting", null, "Proving ground sunlight, stadium floods & drive camera"],
  [
    "cam-configurator",
    "Drive & Chase Camera",
    "camera",
    "camera",
    "studio-cameras",
    "Dynamic chase / hood / low-wheel / orbit driving camera",
  ],
  [
    "light-training-sun",
    "Proving Ground Overhead Flood",
    "light",
    "editor-area-light",
    "studio-cameras",
    "Broad overhead sunlit sky fill across proving ground",
  ],
  [
    "studio-ambient",
    "Proving Ground Tone Mapping",
    "studio-procedural",
    "post-exposure",
    "studio-cameras",
    "Outdoor ACES exposure, ground contact shadow & glare tuning",
  ],
].map(([Id, Name, Panel, Icon, Parent, Description]) => ({
  Id,
  Name,
  Panel,
  Icon,
  Parent,
  Description,
  Preview: true,
  Depth: Parent ? 1 : 0,
}));

export const TrainingAreaInitialValues = {
  "vehicle-hero": {
    Position: [-6.0, 0.0, 0.0],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    InclineDeg: 0,
    BankDeg: 0,
    Scale: 0.76,
    PaintHex: "#e86512",
    Metallic: 0.62,
    Roughness: 0.14,
    Clearcoat: 1.0,
    RimHex: "#cfd5de",
    ArticulatedWheels: true,
    Drivable: true,
    // GRIT VehicleFramework Physics Spec
    Drivetrain: "AWD",
    ShiftMode: "Auto",
    AssistMode: "Sport",
    AbsEnabled: true,
    TcsEnabled: true,
    EscEnabled: true,
    TorqueVectoring: true,
    HeadlightsOn: true,
    MassKg: 1480,
    FrontWeightPct: 52,
    DragArea: 0.72,
    LiftArea: 1.12,
    SpringHz: 2.0,
    DampingRatio: 0.6,
    ArbStiffness: 78000,
    TurboMaxBoost: 1.25,
    TurboSpoolTime: 0.45,
    FinalDriveRatio: 3.55,
    TireGripScale: 1.05,
    ColdPressureKpa: 220,
    MaxSteerRad: 0.56,
  },
  "vehicle-gt3": {
    Position: [-15.0, 0.0, -41.2],
    Rotation: [0, -90, 0],
    YawDeg: -90,
    InclineDeg: 0,
    BankDeg: 0,
    Scale: 0.76,
    PaintHex: "#13294b",
    Metallic: 0.85,
    Roughness: 0.16,
    Clearcoat: 1.0,
    RimHex: "#7d6850",
    ArticulatedWheels: true,
  },
  "vehicle-tourer": {
    Position: [-22.0, 0.0, -41.2],
    Rotation: [0, -90, 0],
    YawDeg: -90,
    InclineDeg: 0,
    BankDeg: 0,
    Scale: 0.76,
    PaintHex: "#eceff3",
    Metallic: 0.18,
    Roughness: 0.16,
    Clearcoat: 0.98,
    RimHex: "#1a1c20",
    ArticulatedWheels: true,
  },
  "training-ground": {
    ProceduralKind: "studio.training_ground",
    Position: [0, 0, 0],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    ShowControlBooth: true,
    SunlightIntensity: 1.48,
  },
  // Mechanical Pit Workshop Equipment (zero overlap with vehicles or stairs; 4-post lift posts match GritVehiclePhysics!)
  "train-prop-lift": {
    ProceduralKind: "studio.car_lift",
    Position: [4.5, 0.0, -40.8],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    LiftHeight: 2.15,
    PostHeight: 3.85,
  },
  "train-prop-toolchest": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "tool-chest",
    Position: [-23.6, 0.0, -47.9],
    Rotation: [0, 12, 0],
    YawDeg: 12,
  },
  "train-prop-workbench": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "workbench",
    Position: [-21.1, 0.0, -48.35],
    Rotation: [0, 0, 0],
    YawDeg: 0,
  },
  "train-prop-compressor": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "air-compressor",
    Position: [-16.3, 0.0, -48.1],
    Rotation: [0, 18, 0],
    YawDeg: 18,
  },
  "train-prop-tirerack": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "tire-rack",
    Position: [-13.6, 0.0, -48.0],
    Rotation: [0, 0, 0],
    YawDeg: 0,
  },
  "train-prop-toolcart": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "tool-cart",
    Position: [10.4, 0.0, -43.5],
    Rotation: [0, -35, 0],
    YawDeg: -35,
  },
  "train-prop-diagcabinet": {
    ProceduralKind: "studio.garage_props",
    PropVariant: "diag-cabinet",
    Position: [-3.2, 0.0, -43.3],
    Rotation: [0, 16, 0],
    YawDeg: 16,
  },
  "train-prop-cables": {
    ProceduralKind: "studio.garage_cables",
    Position: [-18.5, 0.0, -45.6],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    CableSpan: 4.5,
  },
  "train-pit-smoke": {
    ProceduralKind: "studio.garage_smoke",
    Position: [0.5, 0.0, -40.8],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    EmitterRadius: 0.25,
    SmokeDensity: 0.72,
    BillowSpeed: 0.55,
    PlumeSpread: 1.35,
    SunbeamWarmth: 0.78,
    CloudCount: 95,
  },
  // Trackside Mossy Granite Outcrops, Ferns, Grasses & Fallen Timber (matched 1:1 to rock-corner-nw & rock-corner-se!)
  "train-rock-nw": {
    ProceduralKind: "studio.rock_outcrop",
    Position: [-54.2, 0.0, -54.2],
    Rotation: [0, 35, 0],
    YawDeg: 35,
    IslandWidth: 7.4,
    IslandDepth: 6.4,
    InclineHeight: 0.42,
    InclineDeg: 6.0,
    BankDeg: 2.5,
    VehicleYawDeg: 35,
    RockScale: 0.72,
    HasStream: true,
  },
  "train-fern-nw": {
    ProceduralKind: "studio.fern_cluster",
    Position: [-54.2, 0.0, -54.2],
    Rotation: [0, 35, 0],
    YawDeg: 35,
    FernCount: 14,
    FernScale: 0.92,
  },
  "train-grass-nw": {
    ProceduralKind: "studio.grass_plants",
    Position: [-54.2, 0.0, -54.2],
    Rotation: [0, 35, 0],
    YawDeg: 35,
    TuftCount: 44,
    GrassScale: 0.92,
  },
  "train-wood-nw": {
    ProceduralKind: "studio.fallen_wood",
    Position: [-53.2, 0.02, -53.2],
    Rotation: [0, -24, 0],
    YawDeg: -24,
    LogScale: 0.85,
  },
  "train-rock-se": {
    ProceduralKind: "studio.rock_outcrop",
    Position: [54.2, 0.0, 54.2],
    Rotation: [0, -145, 0],
    YawDeg: -145,
    IslandWidth: 7.4,
    IslandDepth: 6.4,
    InclineHeight: 0.42,
    InclineDeg: 6.0,
    BankDeg: 2.5,
    VehicleYawDeg: -145,
    RockScale: 0.72,
    HasStream: false,
  },
  "train-fern-se": {
    ProceduralKind: "studio.fern_cluster",
    Position: [54.2, 0.0, 54.2],
    Rotation: [0, -145, 0],
    YawDeg: -145,
    FernCount: 14,
    FernScale: 0.92,
  },
  "train-grass-se": {
    ProceduralKind: "studio.grass_plants",
    Position: [54.2, 0.0, 54.2],
    Rotation: [0, -145, 0],
    YawDeg: -145,
    TuftCount: 44,
    GrassScale: 0.92,
  },
  "trex-animatronic": {
    Position: [-3.0, 0.0, 22.0],
    Rotation: [0, -52, 0],
    YawDeg: -52,
    Scale: 0.86,
    GaitMode: "patrol",
    AnimSpeed: 1.0,
    JawRoarBoost: 1.0,
    HydraulicScale: 1.0,
    StrideScale: 1.0,
    ShowHydraulics: true,
    ShowWires: true,
    ActuatorHex: "#1d6fe8",
    Paused: false,
    FrozenTime: 0.45,
  },
  "trex-gantry": {
    ProceduralKind: "studio.trex_gantry",
    Position: [-3.0, 0.0, 22.0],
    Rotation: [0, -52, 0],
    YawDeg: -52,
    PadRadius: 5.2,
  },
  "cam-configurator": {
    "Focal Length": 34,
    Aperture: 2.8,
    "Sensor Width": 36,
    "Subject Distance": 6.4,
    OrbitSpeedDegPerSec: 0,
    ShowroomOrbit: false,
    PresetIndex: 0,
    DriveCameraMode: "chase",
  },
  "light-training-sun": {
    LightKind: "Area",
    LightType: 2,
    Position: [0, 26, -8],
    Rotation: [-72, 0, 0],
    YawDeg: 0,
    PitchDeg: 72,
    DownwardArea: true,
    Intensity: 4.5,
    Kelvin: 5900,
    TintHex: "#fff7ea",
    Width: 32,
    Height: 32,
    Enabled: true,
    ReferenceInspector: {
      Properties: {
        pos: [0, 26, -8],
        target: [0, 0, 0],
        width: 32,
        height: 32,
        lumens: 12000,
        spread: 150,
        color: "#fff7ea",
        temperature: 5900,
        twoSided: false,
        shadows: false,
        showShape: false,
      },
    },
  },
  "studio-ambient": {
    ProceduralKind: "studio.ambient",
    Exposure: 1.24,
    AmbientFill: 0.26,
    ShadowDepth: 0.85,
    Vignette: 0.12,
    ShowLightGizmos: false,
  },
};

// ============================================================================================================
// STUDIO T-REX ROBOTICS BAY LEVEL DEFINITION (`studio-trex`)
// ============================================================================================================
const TRexAimKey = ComputeAimAngles([-7.2, 3.48, 5.2], TRexHeroAimTarget);
const TRexAimUmbrella = ComputeAimAngles([7.4, 3.35, 4.8], TRexHeroAimTarget);
const TRexAimRim = ComputeAimAngles([-6.8, 3.65, -5.8], TRexHeroAimTarget);
const TRexAimCamA = ComputeAimAngles([9.8, 2.25, 10.4], TRexHeroAimTarget);

export const StudioTRexRows = [
  ["studio-robotics", "Animatronic Subject", "group", "folder-scene", null, "23-bone museum T-Rex animatronic with live hydraulics & tendon wires"],
  [
    "trex-animatronic",
    "T-Rex Animatronic Rig · MK-IV",
    "studio-trex",
    "studio-trex",
    "studio-robotics",
    "Paleontologically accurate 56K-tri fossil rig · 2-bone IK stride, 16 hydraulic cylinders, 20 tension wires & 12 catenary hoses",
  ],
  [
    "trex-gantry",
    "Robotics Calibration Gantry & HPU",
    "studio-procedural",
    "studio-garage",
    "studio-robotics",
    "Flush calibration pad, floor laser grid, perimeter stanchions & twin HPU hydraulic pump stations",
  ],

  ["studio-architecture", "Robotics Stage", "group", "folder-world", null, "Spacious darkroom cyclorama stage, slate floor & high-bay truss ceiling"],
  [
    "studio-cyclorama",
    "Robotics Stage Cyclorama",
    "studio-procedural",
    "studio-backdrop",
    "studio-architecture",
    "Wide 26m museum darkroom cove backdrop framed behind the skeletal rig",
  ],
  [
    "studio-floor",
    "Robotics Bay Slate Floor",
    "studio-procedural",
    "studio-floor-grid",
    "studio-architecture",
    "Glossy slate-concrete stage floor catching reflections & grounded contact shadows",
  ],
  [
    "studio-ceiling",
    "High-Bay Studio Truss Grid",
    "studio-procedural",
    "studio-truss",
    "studio-architecture",
    "11.8m overhead truss rig supporting softbox lighting bank",
  ],

  ["studio-lighting", "Lighting & Rigging", "group", "folder-lighting", null, "4-point museum & robotics photography light rig"],
  [
    "rig-softbox-fixture",
    "Overhead Museum Softbox",
    "studio-procedural",
    "studio-light-fixture",
    "studio-lighting",
    "Large overhead softbox suspended above T-Rex spine & skull",
  ],
  [
    "light-overhead-area",
    "Overhead Softbox Area Light",
    "light",
    "editor-area-light",
    "rig-softbox-fixture",
    "Top key area illumination across fossil dorsal vertebrae & brass fittings",
  ],
  [
    "rig-key-tripod",
    "Key Light Stand · Skull & Chest",
    "studio-procedural",
    "studio-tripod",
    "studio-lighting",
    "Wheeled high-boy stand aimed at skull, jaw actuator & ribcage",
  ],
  [
    "rig-key-fixture",
    "Key Barn-Door Fresnel",
    "studio-procedural",
    "studio-light-fixture",
    "rig-key-tripod",
    "Warm key Fresnel shaping teeth, skull fenestrae & chrome piston rods",
  ],
  [
    "light-key-ies",
    "Key IES Spotlight",
    "light",
    "editor-spot-light",
    "rig-key-fixture",
    "Photometric key spotlight illuminating anterior skeleton & chest hydraulics",
  ],
  [
    "rig-umbrella-tripod",
    "Fill Stand · Hydraulics Flank",
    "studio-procedural",
    "studio-tripod",
    "studio-lighting",
    "Right-side parabolic umbrella stand illuminating knee & hip cylinders",
  ],
  [
    "rig-umbrella-fixture",
    "Parabolic Fill Umbrella",
    "studio-procedural",
    "studio-light-fixture",
    "rig-umbrella-tripod",
    "Soft balanced fill revealing brass manifolds & catenary umbilical hoses",
  ],
  [
    "light-rim-area",
    "Fill Area Light",
    "light",
    "editor-area-light",
    "rig-umbrella-fixture",
    "Broad right-flank fill light across hind-leg mechanical actuators",
  ],
  [
    "rig-rim-tripod",
    "Rim Stand · Dorsal Spine & Tail",
    "studio-procedural",
    "studio-tripod",
    "studio-lighting",
    "Rear rim stand cutting crisp metallic silhouette along tail & spine cables",
  ],
  [
    "rig-rim-fixture",
    "Cool Rim Fresnel",
    "studio-procedural",
    "studio-light-fixture",
    "rig-rim-tripod",
    "Focused steel-blue rim highlighting dorsal hydraulic struts & tail tendons",
  ],
  [
    "light-accent-ies",
    "Rim Accent IES Light",
    "light",
    "editor-spot-light",
    "rig-rim-fixture",
    "Crisp 6500K back-rim accent light separating skeleton from cove",
  ],

  ["studio-cameras", "Cameras & Post", "group", "folder-lighting", null, "Tracking inspection camera & tone mapping"],
  [
    "rig-cam-a-tripod",
    "Tracking Dolly Stand · A",
    "studio-procedural",
    "studio-tripod",
    "studio-cameras",
    "Foreground inspection camera stand outside gantry perimeter",
  ],
  [
    "rig-cam-a-body",
    "Cinema Inspection Camera",
    "studio-procedural",
    "studio-camera-rig",
    "rig-cam-a-tripod",
    "4K cinema rig framing full 13.0m snout-to-tail skeleton",
  ],
  [
    "cam-configurator",
    "Robotics Orbit Camera",
    "camera",
    "camera",
    "rig-cam-a-body",
    "Hero turntable & biomechanics inspection camera",
  ],
  [
    "studio-ambient",
    "Stage Tone Mapping",
    "studio-procedural",
    "post-exposure",
    "studio-cameras",
    "ACES exposure, shadow depth & vignette controls",
  ],
].map(([Id, Name, Panel, Icon, Parent, Description]) => ({
  Id,
  Name,
  Panel,
  Icon,
  Parent,
  Description,
  Preview: true,
  Depth: Parent ? 1 : 0,
}));

export const StudioTRexInitialValues = {
  "trex-animatronic": {
    Position: [0.0, 0.0, 0.0],
    Rotation: [0, -24, 0],
    YawDeg: -24,
    Scale: 1.0,
    GaitMode: "patrol",
    AnimSpeed: 1.0,
    JawRoarBoost: 1.0,
    HydraulicScale: 1.0,
    StrideScale: 1.0,
    ShowHydraulics: true,
    ShowWires: true,
    ActuatorHex: "#1d6fe8",
    Paused: false,
    FrozenTime: 0.45,
  },
  "trex-gantry": {
    ProceduralKind: "studio.trex_gantry",
    Position: [0.0, 0.0, 0.0],
    Rotation: [0, -24, 0],
    YawDeg: -24,
    PadRadius: 5.8,
  },
  "studio-cyclorama": {
    ProceduralKind: "studio.cyclorama",
    Position: [0, 0, -2.2],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    CoveWidth: 26.0,
    FloorDepth: 22.0,
    WallHeight: 11.5,
    CoveRadius: 2.8,
    SideWings: true,
    SurfaceTint: "#20252f",
    PlasterGrain: 0.34,
  },
  "studio-floor": {
    ProceduralKind: "studio.tiled_floor",
    Position: [0, 0, 0],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    FloorWidth: 56,
    FloorDepth: 52,
    TileSize: 1.4,
    FloorGloss: 0.72,
    SurfaceTint: "#161920",
  },
  "studio-ceiling": {
    ProceduralKind: "studio.ceiling_truss",
    Position: [0, 0, -1.0],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    SpanWidth: 38,
    SpanDepth: 32,
    CeilingHeight: 11.8,
    RibCount: 16,
    TrussGrid: true,
  },
  "rig-softbox-fixture": {
    ProceduralKind: "studio.light_fixture",
    Position: [0.0, 9.4, 0.4],
    Rotation: [0, 0, 0],
    YawDeg: 0,
    FixtureStyle: "Overhead Softbox",
    ApertureWidth: 11.0,
    ApertureHeight: 6.5,
    HousingDepth: 0.35,
    SuspensionDrop: 2.4,
    BarnDoorFlare: 26,
    YokeTiltDeg: 0,
    UmbrellaRibs: 16,
  },
  "light-overhead-area": {
    LightKind: "Area",
    LightType: 2,
    Intensity: 11.0,
    Kelvin: 5600,
    TintHex: "#f5f7ff",
    Width: 11.0,
    Height: 6.5,
    LocalOffset: [0, -0.18, 0],
    Enabled: true,
    ReferenceInspector: {
      Properties: {
        pos: [0.0, 9.22, 0.4],
        target: [...TRexHeroAimTarget],
        width: 11.0,
        height: 6.5,
        lumens: 11000,
        spread: 130,
        color: "#f5f7ff",
        temperature: 5600,
        twoSided: false,
        shadows: true,
        showShape: true,
      },
    },
  },
  "rig-key-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [-7.2, 0.0, 5.2],
    Rotation: [0, TRexAimKey.YawDeg, 0],
    YawDeg: TRexAimKey.YawDeg,
    StandHeight: 2.8,
    ColumnLift: 0.6,
    LegSpreadDeg: 28,
    TubeRadius: 0.022,
    LegSegments: 3,
    HeadTiltDeg: TRexAimKey.PitchDeg,
    Spreader: true,
    Casters: true,
    FloorMat: false,
  },
  "rig-key-fixture": {
    ProceduralKind: "studio.light_fixture",
    Position: [0, 0, 0],
    Rotation: [TRexAimKey.PitchDeg, 0, 0],
    YawDeg: 0,
    FixtureStyle: "Barn-Door Fresnel",
    ApertureWidth: 0.56,
    ApertureHeight: 0.56,
    HousingDepth: 0.48,
    BarnDoorFlare: 34,
    YokeTiltDeg: TRexAimKey.PitchDeg,
    UmbrellaRibs: 12,
    SuspensionDrop: 0,
  },
  "light-key-ies": {
    LightKind: "IES",
    LightType: 1,
    IesProfile: "Barn-Door Fresnel",
    Intensity: 26.0,
    Kelvin: 5100,
    TintHex: "#fff3df",
    BeamDeg: 58,
    Softness: 0.38,
    LocalOffset: [0, 0.28, 0.22],
    Enabled: true,
    ReferenceInspector: {
      Properties: {
        pos: [-7.0, 3.68, 5.2],
        target: [...TRexHeroAimTarget],
        profile: "ECE Low Beam",
        lumens: 18500,
        multiplier: 1.5,
        range: 34,
        cone: 58,
        cutoff: -1.0,
        color: "#fff3df",
        temperature: 5100,
        shadows: true,
        showDistribution: true,
      },
    },
  },
  "rig-umbrella-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [7.4, 0.0, 4.8],
    Rotation: [0, TRexAimUmbrella.YawDeg, 0],
    YawDeg: TRexAimUmbrella.YawDeg,
    StandHeight: 2.7,
    ColumnLift: 0.55,
    LegSpreadDeg: 28,
    TubeRadius: 0.02,
    LegSegments: 3,
    HeadTiltDeg: TRexAimUmbrella.PitchDeg,
    Spreader: true,
    Casters: false,
    FloorMat: false,
  },
  "rig-umbrella-fixture": {
    ProceduralKind: "studio.light_fixture",
    Position: [0, 0, 0],
    Rotation: [TRexAimUmbrella.PitchDeg, 0, 0],
    YawDeg: 0,
    FixtureStyle: "Parabolic Umbrella",
    ApertureWidth: 1.75,
    ApertureHeight: 1.75,
    HousingDepth: 0.52,
    BarnDoorFlare: 25,
    YokeTiltDeg: TRexAimUmbrella.PitchDeg,
    UmbrellaRibs: 16,
    SuspensionDrop: 0,
  },
  "light-rim-area": {
    LightKind: "Area",
    LightType: 2,
    Intensity: 10.5,
    Kelvin: 5600,
    TintHex: "#eaf2ff",
    Width: 2.8,
    Height: 2.4,
    LocalOffset: [0, 0.15, 0.2],
    Enabled: true,
    ReferenceInspector: {
      Properties: {
        pos: [7.4, 3.4, 4.8],
        target: [...TRexHeroAimTarget],
        width: 2.8,
        height: 2.4,
        lumens: 10500,
        spread: 115,
        color: "#eaf2ff",
        temperature: 5600,
        twoSided: false,
        shadows: false,
        showShape: true,
      },
    },
  },
  "rig-rim-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [-6.8, 0.0, -5.8],
    Rotation: [0, TRexAimRim.YawDeg, 0],
    YawDeg: TRexAimRim.YawDeg,
    StandHeight: 2.95,
    ColumnLift: 0.62,
    LegSpreadDeg: 27,
    TubeRadius: 0.02,
    LegSegments: 3,
    HeadTiltDeg: TRexAimRim.PitchDeg,
    Spreader: true,
    Casters: true,
    FloorMat: false,
  },
  "rig-rim-fixture": {
    ProceduralKind: "studio.light_fixture",
    Position: [0, 0, 0],
    Rotation: [TRexAimRim.PitchDeg, 0, 0],
    YawDeg: 0,
    FixtureStyle: "Barn-Door Fresnel",
    ApertureWidth: 0.48,
    ApertureHeight: 0.48,
    HousingDepth: 0.42,
    BarnDoorFlare: 24,
    YokeTiltDeg: TRexAimRim.PitchDeg,
    UmbrellaRibs: 10,
    SuspensionDrop: 0,
  },
  "light-accent-ies": {
    LightKind: "IES",
    LightType: 1,
    IesProfile: "Focused Spot",
    Intensity: 24.0,
    Kelvin: 6500,
    TintHex: "#cfe2ff",
    BeamDeg: 54,
    Softness: 0.4,
    LocalOffset: [0, 0.24, 0.22],
    Enabled: true,
    ReferenceInspector: {
      Properties: {
        pos: [-6.8, 3.85, -5.8],
        target: [...TRexHeroAimTarget],
        profile: "High Beam",
        lumens: 16000,
        multiplier: 1.5,
        range: 34,
        cone: 54,
        cutoff: 0,
        color: "#cfe2ff",
        temperature: 6500,
        shadows: false,
        showDistribution: true,
      },
    },
  },
  "rig-cam-a-tripod": {
    ProceduralKind: "studio.tripod",
    Position: [9.8, 0.0, 10.4],
    Rotation: [0, TRexAimCamA.YawDeg, 0],
    YawDeg: TRexAimCamA.YawDeg,
    StandHeight: 1.95,
    ColumnLift: 0.25,
    LegSpreadDeg: 25,
    TubeRadius: 0.022,
    LegSegments: 3,
    HeadTiltDeg: TRexAimCamA.PitchDeg,
    Spreader: true,
    Casters: false,
    FloorMat: true,
  },
  "rig-cam-a-body": {
    ProceduralKind: "studio.cinema_camera",
    Position: [0, 0, 0],
    Rotation: [TRexAimCamA.PitchDeg, 0, 0],
    YawDeg: 0,
    PitchDeg: TRexAimCamA.PitchDeg,
    CameraStyle: "Cinema Matte Box",
    LensLength: 0.36,
    ReelRadius: 0.13,
    MatteBox: true,
    TopHandle: true,
  },
  "cam-configurator": {
    "Focal Length": 32,
    Aperture: 2.8,
    "Sensor Width": 36,
    "Subject Distance": 13.8,
    OrbitSpeedDegPerSec: 6.5,
    ShowroomOrbit: true,
    PresetIndex: 0,
  },
  "studio-ambient": {
    ProceduralKind: "studio.ambient",
    Exposure: 1.22,
    AmbientFill: 0.19,
    ShadowDepth: 0.78,
    Vignette: 0.24,
    ShowLightGizmos: false,
  },
};


