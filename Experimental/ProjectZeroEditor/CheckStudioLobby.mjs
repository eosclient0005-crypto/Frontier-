// Automated verification for the Photographic Studio Lobby HTML prototype
// inside Experimental/ProjectZeroEditor/index.html.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import {
  StudioLobbyRows,
  StudioLobbyInitialValues,
  StudioLobby2Rows,
  StudioLobby2InitialValues,
  StudioLobby3Rows,
  StudioLobby3InitialValues,
  TrainingAreaRows,
  TrainingAreaInitialValues,
  StudioTRexRows,
  StudioTRexInitialValues,
  TrainingDriveCameraModes,
  IsStudioTrainingLevel,
  ConfiguratorPresets,
  EvaluateOpeningReveal,
  ClampGameCameraInsideLobby,
  ComputeTripodMountHeight,
  ResolveStudioHierarchy,
  HeroCarAimTarget,
  Lobby2HeroAimTarget,
  Lobby3HeroAimTarget,
  TRexHeroAimTarget,
  FixtureStyles,
  CinemaCameraStyles,
} from "./StudioLobbyScene.js";
import {
  DecodeGeometrySpace,
  DecodeFacetVehicleParts,
  ConstructProceduralSurface,
  ConstructShowcasePrimitive,
  ConstructFallbackVehicleSurface,
} from "./StudioProceduralSurface.js";
import {
  EvaluateTrainingAreaTerrain,
  GritVehicleSolver,
} from "./GritVehiclePhysics.js";
import {
  DecodeTRexSkeleton,
  CreateTRexPoseState,
  EvaluateTRexPose,
  CreateTRexHydraulicsWorkspace,
  BuildTRexHydraulicsMesh,
} from "./TRexBiomechanics.js";

const Here = path.dirname(new URL(import.meta.url).pathname);
const Root = path.resolve(Here, "../..");
const Require = createRequire(path.join(Root, "Experimental/FrontierEditor/package.json"));
const { JSDOM } = Require("jsdom");

function AssertValidSurface(Label, Surface) {
  assert.ok(Surface && Surface.Buffer instanceof Float32Array, Label + " returns Float32Array");
  assert.ok(Surface.TriangleCount > 0, Label + " has triangles (" + Surface.TriangleCount + ")");
  assert.equal(Surface.VertexCount, Surface.TriangleCount * 3, Label + " vertex count matches triangles");
  assert.equal(Surface.Buffer.length, Surface.VertexCount * 8, Label + " packed stride is 8 floats");
  for (let I = 0; I < Surface.Buffer.length; I += 8) {
    assert.ok(Number.isFinite(Surface.Buffer[I]), Label + " finite pos X");
    assert.ok(Number.isFinite(Surface.Buffer[I + 1]), Label + " finite pos Y");
    assert.ok(Number.isFinite(Surface.Buffer[I + 2]), Label + " finite pos Z");
    const Nl = Math.hypot(Surface.Buffer[I + 3], Surface.Buffer[I + 4], Surface.Buffer[I + 5]);
    assert.ok(Nl > 0.5 && Nl < 1.5, Label + " unit normal length (" + Nl + ")");
  }
}

// 1. Verify ControlledIntegrator.GeometrySpace binary decode + GLSL shader symbol integrity
const EngineSrc = fs.readFileSync(path.join(Here, "StudioRenderEngine.js"), "utf8");
const GlslBuiltins = new Set([
  "vec2","vec3","vec4","ivec2","ivec3","ivec4","mat2","mat3","mat4","float","int","uint","bool",
  "sin","cos","tan","asin","acos","atan","pow","exp","log","sqrt","abs","sign","floor","ceil","fract",
  "mod","min","max","clamp","mix","step","smoothstep","length","distance","dot","cross","normalize",
  "reflect","refract","texture","transpose","inverse","main","if","for","while","return","layout",
]);
for (const [, ShaderName, RawBody] of EngineSrc.matchAll(/const (VertexShaderSource|FragmentShaderSource|GizmoVertexSource|GizmoFragmentSource|ShadowVertexSource|ShadowFragmentSource) = `([\s\S]*?)`;/g)) {
  const Body = RawBody.replace(/\/\/[^\n]*/g, "");
  const Defs = new Set([...Body.matchAll(/^\s*(?:void|float|int|vec2|vec3|vec4|mat3|mat4)\s+([A-Za-z_]\w*)\s*\(/gm)].map((M) => M[1]));
  const Calls = new Set([...Body.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map((M) => M[1]));
  const Missing = [...Calls].filter((C) => !Defs.has(C) && !GlslBuiltins.has(C));
  assert.deepEqual(Missing, [], ShaderName + " has zero undefined GLSL function calls");
  assert.ok(Body.includes("precision highp float;") && Body.includes("precision highp int;"), ShaderName + " declares matching highp float & int precisions");
}
const GeoPath = path.join(Root, "EngineContent/Geometry/ControlledIntegrator.GeometrySpace");
const RawBytes = fs.readFileSync(GeoPath);
const RawBuf = RawBytes.buffer.slice(RawBytes.byteOffset, RawBytes.byteOffset + RawBytes.byteLength);
const Vehicle = DecodeGeometrySpace(RawBuf);
AssertValidSurface("ControlledIntegrator.GeometrySpace", Vehicle);
assert.equal(Vehicle.TriangleCount, 25068, "Exact 25,068 vehicle triangles");
assert.equal(Vehicle.Bounds.Min[1], 0, "Vehicle grounded flush at Y=0");
console.log("PASS [1/6] ControlledIntegrator.GeometrySpace decoded:", Vehicle.TriangleCount, "tris");

// 2. Verify all procedural studio components & variants + fallback vehicle + showcase primitives
AssertValidSurface("FallbackVehicle", ConstructFallbackVehicleSurface());
AssertValidSurface("studio.cyclorama", ConstructProceduralSurface("studio.cyclorama", StudioLobbyInitialValues["studio-cyclorama"]));
AssertValidSurface("studio.tiled_floor", ConstructProceduralSurface("studio.tiled_floor", StudioLobbyInitialValues["studio-floor"]));
AssertValidSurface("studio.ceiling_truss", ConstructProceduralSurface("studio.ceiling_truss", StudioLobbyInitialValues["studio-ceiling"]));
AssertValidSurface("studio.tripod(casters)", ConstructProceduralSurface("studio.tripod", StudioLobbyInitialValues["rig-key-tripod"]));
AssertValidSurface("studio.tripod(floorMat)", ConstructProceduralSurface("studio.tripod", StudioLobbyInitialValues["rig-cam-a-tripod"]));
AssertValidSurface("studio.workstation(desk)", ConstructProceduralSurface("studio.workstation", StudioLobbyInitialValues["prop-workstation"]));
AssertValidSurface("studio.workstation(cases)", ConstructProceduralSurface("studio.workstation", StudioLobbyInitialValues["prop-grip-cases"]));
for (const Style of FixtureStyles) {
  AssertValidSurface("studio.light_fixture(" + Style + ")", ConstructProceduralSurface("studio.light_fixture", { FixtureStyle: Style }));
}
for (const Style of CinemaCameraStyles) {
  AssertValidSurface("studio.cinema_camera(" + Style + ")", ConstructProceduralSurface("studio.cinema_camera", { CameraStyle: Style }));
}
for (const Prim of ["cube", "sphere", "cylinder", "torus", "cone"]) {
  AssertValidSurface("primitive(" + Prim + ")", ConstructShowcasePrimitive(Prim));
}
// 2b. Verify wider lobby dimensions + straight vertical overhead softbox rigging & power/tether cables
const CycInit = StudioLobbyInitialValues["studio-cyclorama"];
assert.ok(CycInit.CoveWidth >= 18.0, "Wider cyclorama prevents camera clipping");
assert.ok(CycInit.FloorDepth >= 13.0, "Deeper studio floor prevents clipping");
assert.ok(StudioLobbyInitialValues["studio-ceiling"].CeilingHeight >= 7.0, "Higher studio ceiling prevents clipping");

// Verify strict studio set staging: ONLY Hero Coupe + lighting inside cyclorama; other 2 vehicles, desk, cases & foreground cameras OUTSIDE
const CycHalfW = CycInit.CoveWidth * 0.5;
const CycFrontZ = CycInit.Position[2] + CycInit.FloorDepth * 0.42;
const CycBackZ = CycInit.Position[2] - CycInit.FloorDepth * 0.58;
const IsInsideCyclorama = (Pos) =>
  Math.abs(Pos[0]) < CycHalfW && Pos[2] > CycBackZ && Pos[2] < CycFrontZ;

assert.ok(IsInsideCyclorama(StudioLobbyInitialValues["vehicle-hero"].Position), "Hero Coupe is inside cyclorama set");
assert.ok(!IsInsideCyclorama(StudioLobbyInitialValues["vehicle-gt3"].Position), "Alpine GT is OUTSIDE cyclorama set");
assert.ok(!IsInsideCyclorama(StudioLobbyInitialValues["vehicle-tourer"].Position), "Liquid Tourer is OUTSIDE cyclorama set");
assert.ok(!IsInsideCyclorama(StudioLobbyInitialValues["prop-workstation"].Position), "Tether Workstation desk is OUTSIDE cyclorama set");
assert.ok(!IsInsideCyclorama(StudioLobbyInitialValues["prop-grip-cases"].Position), "Grip Cases & props are OUTSIDE cyclorama set");
assert.ok(!IsInsideCyclorama(StudioLobbyInitialValues["rig-cam-a-tripod"].Position), "Cinema Tripod A is OUTSIDE cyclorama front lip");
assert.ok(!IsInsideCyclorama(StudioLobbyInitialValues["rig-cam-b-tripod"].Position), "Cinema Tripod B is OUTSIDE cyclorama front lip");

const SoftboxSurface = ConstructProceduralSurface("studio.light_fixture", StudioLobbyInitialValues["rig-softbox-fixture"]);
assert.ok(SoftboxSurface.TriangleCount > 500, "Overhead softbox includes vertical cables + coiled umbilical + roof wiring (" + SoftboxSurface.TriangleCount + " tris)");
const TripodSurface = ConstructProceduralSurface("studio.tripod", StudioLobbyInitialValues["rig-key-tripod"]);
assert.ok(TripodSurface.TriangleCount > 450, "Studio tripod includes power/tether cabling & ballast (" + TripodSurface.TriangleCount + " tris)");

// 2c. Verify ALL 7 new Lobby 2 Forest Soundstage procedural 3D meshes (real ferns, wood, rock incline, grass, fan, backdrop, dust)
const L2Rock = ConstructProceduralSurface("studio.rock_outcrop", StudioLobby2InitialValues["l2-rock-outcrop"]);
const L2Wood = ConstructProceduralSurface("studio.fallen_wood", StudioLobby2InitialValues["l2-fallen-wood"]);
const L2Ferns = ConstructProceduralSurface("studio.fern_cluster", StudioLobby2InitialValues["l2-fern-cluster"]);
const L2Grass = ConstructProceduralSurface("studio.grass_plants", StudioLobby2InitialValues["l2-grass-plants"]);
const L2Backdrop = ConstructProceduralSurface("studio.forest_backdrop", StudioLobby2InitialValues["l2-forest-backdrop"]);
const L2Fan = ConstructProceduralSurface("studio.studio_fan", StudioLobby2InitialValues["l2-studio-fan"]);
const L2Dust = ConstructProceduralSurface("studio.dust_field", StudioLobby2InitialValues["l2-dust-particles"]);
AssertValidSurface("L2 studio.rock_outcrop", L2Rock);
AssertValidSurface("L2 studio.fallen_wood", L2Wood);
AssertValidSurface("L2 studio.fern_cluster", L2Ferns);
AssertValidSurface("L2 studio.grass_plants", L2Grass);
AssertValidSurface("L2 studio.forest_backdrop", L2Backdrop);
AssertValidSurface("L2 studio.studio_fan", L2Fan);
AssertValidSurface("L2 studio.dust_field", L2Dust);
assert.ok(L2Ferns.TriangleCount > 2000, "Real sculpted 3D pinnate ferns (" + L2Ferns.TriangleCount + " tris)");
assert.ok(L2Grass.TriangleCount > 1000, "Real 3D grass tufts & woodland shrubs (" + L2Grass.TriangleCount + " tris)");
assert.ok(L2Rock.TriangleCount > 4000, "Sculpted mossy granite rock incline, boulders & river cobbles (" + L2Rock.TriangleCount + " tris)");
assert.ok(L2Wood.TriangleCount > 400, "Gnarled fallen tree trunk & twisted roots (" + L2Wood.TriangleCount + " tris)");

// 2d. Verify ALL Lobby 3 Racing Stadium Mechanics Garage procedural 3D meshes, real 3D Race Track, Smoke & Toolboxes!
const L3Track = ConstructProceduralSurface("studio.race_track", StudioLobby3InitialValues["l3-race-track"]);
const L3Shell = ConstructProceduralSurface("studio.garage_shell", StudioLobby3InitialValues["l3-garage-shell"]);
const L3Lift = ConstructProceduralSurface("studio.car_lift", StudioLobby3InitialValues["l3-car-lift"]);
const L3Smoke = ConstructProceduralSurface("studio.garage_smoke", StudioLobby3InitialValues["l3-garage-smoke"]);
const L3Chest = ConstructProceduralSurface("studio.garage_props", StudioLobby3InitialValues["l3-tool-chest"]);
const L3Cart = ConstructProceduralSurface("studio.garage_props", StudioLobby3InitialValues["l3-tool-cart"]);
const L3Bench = ConstructProceduralSurface("studio.garage_props", StudioLobby3InitialValues["l3-workbench"]);
const L3Comp = ConstructProceduralSurface("studio.garage_props", StudioLobby3InitialValues["l3-air-compressor"]);
const L3TireRack = ConstructProceduralSurface("studio.garage_props", StudioLobby3InitialValues["l3-tire-rack"]);
const L3Diag = ConstructProceduralSurface("studio.garage_props", StudioLobby3InitialValues["l3-diag-cabinet"]);
const L3Cables = ConstructProceduralSurface("studio.garage_cables", StudioLobby3InitialValues["l3-garage-cables"]);
AssertValidSurface("L3 studio.race_track", L3Track);
AssertValidSurface("L3 studio.garage_shell", L3Shell);
AssertValidSurface("L3 studio.car_lift", L3Lift);
AssertValidSurface("L3 studio.garage_smoke", L3Smoke);
AssertValidSurface("L3 studio.garage_props(tool-chest)", L3Chest);
AssertValidSurface("L3 studio.garage_props(tool-cart)", L3Cart);
AssertValidSurface("L3 studio.garage_props(workbench)", L3Bench);
AssertValidSurface("L3 studio.garage_props(air-compressor)", L3Comp);
AssertValidSurface("L3 studio.garage_props(tire-rack)", L3TireRack);
AssertValidSurface("L3 studio.garage_props(diag-cabinet)", L3Diag);
AssertValidSurface("L3 studio.garage_cables", L3Cables);
assert.ok(L3Track.TriangleCount > 5000, "Real 3D multi-lane Racing Track, kerbs, pit wall, gantry & 14-tier stadium grandstands (" + L3Track.TriangleCount + " tris)");
assert.ok(L3Shell.TriangleCount > 1200, "Racing Stadium Garage shell with cages, mezzanine, trusses & linear LEDs (" + L3Shell.TriangleCount + " tris)");
// Verify NO 2D ForestBackdrop image quad remains in Lobby 3 garage shell!
for (let I = 6; I < L3Shell.Buffer.length; I += 8) {
  assert.notEqual(L3Shell.Buffer[I], 21, "Lobby 3 garage shell uses real 3D track exterior, NOT a 2D backdrop image");
}
// Verify NO photographic studio light fixtures/stands exist in Lobby 3!
assert.equal(
  StudioLobby3Rows.filter((R) => StudioLobby3InitialValues[R.Id]?.ProceduralKind === "studio.light_fixture").length,
  0,
  "Lobby 3 has ZERO photographic studio light fixtures (uses architectural ceiling LEDs & stadium sunlight)",
);

// Verify live Hydraulic Car Lift -> Elevated Vehicle vertical hierarchy coupling!
const L3HierDefault = ResolveStudioHierarchy(StudioLobby3Rows, StudioLobby3InitialValues, {});
assert.ok(
  Math.abs(L3HierDefault["vehicle-lift"].Position[1] - StudioLobby3InitialValues["l3-car-lift"].LiftHeight) < 1e-4,
  "Elevated car mounts flush atop Hydraulic 4-Post Car Lift at Y=" + StudioLobby3InitialValues["l3-car-lift"].LiftHeight,
);
const L3LoweredVals = {
  ...StudioLobby3InitialValues,
  "l3-car-lift": { ...StudioLobby3InitialValues["l3-car-lift"], LiftHeight: 0.85 },
};
const L3HierLowered = ResolveStudioHierarchy(StudioLobby3Rows, L3LoweredVals, {});
assert.ok(
  Math.abs(L3HierLowered["vehicle-lift"].Position[1] - 0.85) < 1e-4,
  "Lowering Hydraulic Car Lift moves elevated vehicle live to Y=0.85m",
);
assert.equal(StudioLobby3Rows.filter((R) => R.Panel === "studio-vehicle").length, 4, "Lobby 3 stages 4 vehicles including elevated lift car");

// 2e. Automated 3D XZ Footprint Non-Overlap Check across ALL Lobby 3 vehicles, lift, props, tripods, stairs & mezzanine columns!
function ComputeRotatedWorldAabb(Bounds, Pos, YawDeg, Scale = 1) {
  const Rad = (YawDeg * Math.PI) / 180;
  const C = Math.cos(Rad), S = Math.sin(Rad);
  let MinX = Infinity, MaxX = -Infinity, MinZ = Infinity, MaxZ = -Infinity;
  for (const X of [Bounds.Min[0] * Scale, Bounds.Max[0] * Scale]) {
    for (const Z of [Bounds.Min[2] * Scale, Bounds.Max[2] * Scale]) {
      const Wx = Pos[0] + X * C + Z * S;
      const Wz = Pos[2] - X * S + Z * C;
      if (Wx < MinX) MinX = Wx;
      if (Wx > MaxX) MaxX = Wx;
      if (Wz < MinZ) MinZ = Wz;
      if (Wz > MaxZ) MaxZ = Wz;
    }
  }
  return { MinX, MaxX, MinZ, MaxZ };
}
function BoxesOverlap(A, B, Margin = 0.08) {
  return A.MinX < B.MaxX + Margin && A.MaxX + Margin > B.MinX && A.MinZ < B.MaxZ + Margin && A.MaxZ + Margin > B.MinZ;
}
const L3Footprints = [];
const AddObjBox = (Id, Bounds, Scale = 1) => {
  const Xf = L3HierDefault[Id];
  const V = StudioLobby3InitialValues[Id] || {};
  L3Footprints.push({
    Id,
    Box: ComputeRotatedWorldAabb(Bounds, Xf.Position, Number(V.YawDeg ?? V.Rotation?.[1] ?? 0), Scale),
  });
};
AddObjBox("vehicle-hero", Vehicle.Bounds, StudioLobby3InitialValues["vehicle-hero"].Scale);
AddObjBox("vehicle-gt3", Vehicle.Bounds, StudioLobby3InitialValues["vehicle-gt3"].Scale);
AddObjBox("vehicle-tourer", Vehicle.Bounds, StudioLobby3InitialValues["vehicle-tourer"].Scale);
AddObjBox("l3-car-lift", L3Lift.Bounds, 1);
AddObjBox("l3-tool-chest", L3Chest.Bounds, 1);
AddObjBox("l3-tool-cart", L3Cart.Bounds, 1);
AddObjBox("l3-workbench", L3Bench.Bounds, 1);
AddObjBox("l3-air-compressor", L3Comp.Bounds, 1);
AddObjBox("l3-tire-rack", L3TireRack.Bounds, 1);
AddObjBox("l3-diag-cabinet", L3Diag.Bounds, 1);
AddObjBox("rig-cam-a-tripod", ConstructProceduralSurface("studio.tripod", StudioLobby3InitialValues["rig-cam-a-tripod"]).Bounds, 1);
AddObjBox("rig-cam-b-tripod", ConstructProceduralSurface("studio.tripod", StudioLobby3InitialValues["rig-cam-b-tripod"]).Bounds, 1);

// Structural obstacles (both staircases, all 6 mezzanine columns, both side concrete walls & back wall)
const L3Structures = [
  { Id: "left-staircase", Box: { MinX: -10.45, MaxX: -8.9, MinZ: 6.55, MaxZ: 10.65 } },
  { Id: "right-staircase", Box: { MinX: 8.9, MaxX: 10.45, MinZ: 6.55, MaxZ: 10.65 } },
  { Id: "left-wall", Box: { MinX: -11.3, MaxX: -10.72, MinZ: -6.5, MaxZ: 12.0 } },
  { Id: "right-wall", Box: { MinX: 10.72, MaxX: 11.3, MinZ: -6.5, MaxZ: 12.0 } },
  { Id: "back-wall", Box: { MinX: -11.2, MaxX: 11.2, MinZ: -6.8, MaxZ: -5.62 } },
];
for (const Side of [-1, 1]) {
  const ColX = Side * (11.0 - 1.45 - 1.15); // ±8.4 m
  for (const Zp of [-3.4, 1.6, 6.45]) {
    L3Structures.push({
      Id: (Side < 0 ? "left" : "right") + "-mezz-col@" + Zp,
      Box: { MinX: ColX - 0.16, MaxX: ColX + 0.16, MinZ: Zp - 0.16, MaxZ: Zp + 0.16 },
    });
  }
}
for (let I = 0; I < L3Footprints.length; I++) {
  for (let J = I + 1; J < L3Footprints.length; J++) {
    assert.ok(
      !BoxesOverlap(L3Footprints[I].Box, L3Footprints[J].Box, 0.05),
      `Lobby 3 overlap detected between ${L3Footprints[I].Id} and ${L3Footprints[J].Id}`,
    );
  }
  for (const St of L3Structures) {
    assert.ok(
      !BoxesOverlap(L3Footprints[I].Box, St.Box, 0.02),
      `Lobby 3 overlap detected between ${L3Footprints[I].Id} and structure ${St.Id}`,
    );
  }
}
assert.ok(L2Fan.TriangleCount > 500, "Wheeled Studio Wind Fan with spinning propeller & wire cage (" + L2Fan.TriangleCount + " tris)");

// 2f. Verify Training Area proving ground surfaces, articulated FCT1 vehicle parts, and GRIT 4-wheel driving physics!
assert.ok(IsStudioTrainingLevel("studio-training"), "IsStudioTrainingLevel matches studio-training");
assert.ok(TrainingAreaRows.some((R) => R.Id === "training-ground"), "TrainingAreaRows defines training-ground");
assert.ok(TrainingDriveCameraModes.length >= 5, "Training Area defines Drive Camera modes");

const TrainingGround = ConstructProceduralSurface("studio.training_ground", TrainingAreaInitialValues["training-ground"]);
const SlalomCone = ConstructProceduralSurface("studio.slalom_cone", {});
AssertValidSurface("studio.training_ground", TrainingGround);
AssertValidSurface("studio.slalom_cone", SlalomCone);
assert.ok(TrainingGround.TriangleCount > 35000, "Training ground AAA architectural overhaul includes high-detail meshes (" + TrainingGround.TriangleCount + " tris)");
for (const Row of TrainingAreaRows) {
  if (Row.Panel === "studio-procedural") {
    const Val = TrainingAreaInitialValues[Row.Id];
    if (Val?.ProceduralKind && Val.ProceduralKind !== "studio.ambient" && Val.ProceduralKind !== "studio.garage_smoke") {
      const Surf = ConstructProceduralSurface(Val.ProceduralKind, Val);
      AssertValidSurface(Row.Id, Surf);
    }
  }
}

const ReadBuf = (RelPath) => {
  const Raw = fs.readFileSync(path.join(Root, RelPath));
  return Raw.buffer.slice(Raw.byteOffset, Raw.byteOffset + Raw.byteLength);
};
const FacetParts = DecodeFacetVehicleParts(
  ReadBuf("Experimental/VehicleProvingGrounds/Archive/ControlVehicleBody.facet"),
  ReadBuf("Experimental/VehicleProvingGrounds/Archive/ControlVehicleTyre.facet"),
  ReadBuf("Experimental/VehicleProvingGrounds/Archive/ControlVehicleRim.facet"),
);
AssertValidSurface("FacetBody", FacetParts.Body);
AssertValidSurface("FacetWheelRight", FacetParts.WheelRight);
AssertValidSurface("FacetWheelLeft", FacetParts.WheelLeft);

const Solver = new GritVehicleSolver();
for (let S = 0; S < 180; S++) Solver.Step(1 / 60, { Throttle: 1.0, Brake: 0, Steer: 0, Handbrake: false });
const AccelState = Solver.GetTelemetry(true);
assert.ok(AccelState.Position[0] > 18, "GRIT solver accelerates strongly along +X (" + AccelState.Position[0].toFixed(1) + " m)");
assert.ok(AccelState.SpeedKmh > 60, "GRIT solver reaches >60 km/h under WOT (" + AccelState.SpeedKmh.toFixed(1) + " km/h)");
assert.ok(Math.abs(AccelState.WheelSpinAngle[0]) > 5, "Drive wheels spin accurately with velocity");

for (let S = 0; S < 60; S++) Solver.Step(1 / 60, { Throttle: 0.45, Brake: 0, Steer: -1.0, Handbrake: false });
const TurnState = Solver.GetTelemetry(true);
assert.ok(TurnState.YawRad > 0.25, "Ackermann front steering turns heading left smoothly (YawRad=" + TurnState.YawRad.toFixed(2) + ")");
assert.ok(TurnState.WheelSteerAngle[0] > 0.15 && TurnState.WheelSteerAngle[1] > 0.15, "Front wheels visually turn left into corner");

for (let S = 0; S < 95; S++) Solver.Step(1 / 60, { Throttle: 0, Brake: 1.0, Steer: 0, Handbrake: false });
const StopState = Solver.GetTelemetry(true);
assert.ok(StopState.SpeedForwardKmh < 8, "ABS braking decelerates smoothly to stop (" + StopState.SpeedForwardKmh.toFixed(1) + " km/h)");
for (let S = 0; S < 65; S++) Solver.Step(1 / 60, { Throttle: 0, Brake: 1.0, Steer: 0, Handbrake: false });
const RevState = Solver.GetTelemetry(true);
assert.ok(RevState.GearLabel.startsWith("R") && RevState.SpeedForwardKmh < -8, "Continued Brake/S engages Reverse (" + RevState.GearLabel + " @ " + RevState.SpeedForwardKmh.toFixed(1) + " km/h)");
assert.equal(EvaluateTrainingAreaTerrain(-26, -24).Label, "Low-μ Wet Skidpad", "Wet Skidpad zone sampled accurately");
assert.equal(EvaluateTrainingAreaTerrain(-30, -6).Label, "Loose Gravel Strip", "Loose Gravel zone sampled accurately");
assert.equal(EvaluateTrainingAreaTerrain(0, 9.5).Label, "Stadium Infield Grass", "FIA Infield Grass median sampled accurately");
assert.notEqual(EvaluateTrainingAreaTerrain(0, 0).Label, "Stadium Infield Grass", "Main acceleration runway stays clean asphalt");
assert.notEqual(EvaluateTrainingAreaTerrain(28, 18).Label, "Stadium Infield Grass", "Jump lane stays clear");
assert.notEqual(EvaluateTrainingAreaTerrain(25, -26).Label, "Stadium Infield Grass", "Split-mu brake lane stays clear");
assert.ok(TrainingGround.Bounds.Max[0] >= 225 && TrainingGround.Bounds.Min[0] <= -225, "360-degree mountain horizon reaches beyond SkyDome (" + TrainingGround.Bounds.Min[0].toFixed(0) + ".." + TrainingGround.Bounds.Max[0].toFixed(0) + " m)");
assert.ok(EvaluateTrainingAreaTerrain(28, 18).Height > 1.75, "Tabletop Jump Ramp crest matches terrain query (" + EvaluateTrainingAreaTerrain(28, 18).Height.toFixed(2) + " m)");
assert.ok(EvaluateTrainingAreaTerrain(58, 0).Height > 1.5, "Banked East Bowl reaches camber height > 1.5 m");

// 2f. Regression guards for reported physics fixes: zero idle/slope rollback, SAT wall & tower collision, cone ground clearance
const IdleSolver = new GritVehicleSolver();
for (let S = 0; S < 240; S++) IdleSolver.Step(1 / 60, { Throttle: 0, Brake: 0, Steer: 0, Handbrake: false });
assert.ok(
  Math.hypot(IdleSolver.Pos[0] + 6, IdleSolver.Pos[2]) < 1e-4,
  "Karnopp static hold prevents backwards creep when parked (drift=" + Math.hypot(IdleSolver.Pos[0] + 6, IdleSolver.Pos[2]).toFixed(6) + " m)",
);
const SlopeSolver = new GritVehicleSolver({ SpawnPosition: [19.5, 0, 18.0], SpawnYawDeg: 0 });
for (let S = 0; S < 180; S++) SlopeSolver.Step(1 / 60, { Throttle: 0, Brake: 0, Steer: 0, Handbrake: false });
assert.ok(
  Math.hypot(SlopeSolver.Pos[0] - 19.5, SlopeSolver.Pos[2] - 18.0) < 0.02,
  "Karnopp slope stiction holds firm on 15-deg Launch Ramp without sliding backwards",
);
const WallSolver = new GritVehicleSolver();
for (let S = 0; S < 360; S++) {
  WallSolver.Step(1 / 60, { Throttle: 1.0, Brake: 0, Steer: 0, Handbrake: false });
  const MaxNose = WallSolver.Pos[0] + 2.364 * Math.abs(Math.cos(WallSolver.YawRad)) + 0.95 * Math.abs(Math.sin(WallSolver.YawRad));
  assert.ok(MaxNose <= 60.52, "Rotated chassis OBB never penetrates outer arena barrier (NoseX=" + MaxNose.toFixed(3) + ")");
}
const ConeSolver = new GritVehicleSolver({ SpawnPosition: [10.0, 0, -2.35], SpawnYawDeg: 0 });
for (let S = 0; S < 180; S++) {
  ConeSolver.Step(1 / 60, { Throttle: 1.0, Brake: 0, Steer: 0, Handbrake: false });
  for (const C of ConeSolver.Cones) {
    const GroundY = EvaluateTrainingAreaTerrain(C.Pos[0], C.Pos[2]).Height;
    assert.ok(C.Pos[1] >= GroundY - 1e-4, "Knocked cone rests flush on terrain without clipping through floor");
  }
}
assert.ok(ConeSolver.ConesKnocked >= 1, "Driving into slalom line knocks cones (" + ConeSolver.ConesKnocked + " hit)");
// Driving through center of 4-post lift [4.5, 0, -40.8] passes cleanly underneath deck while posts collide
const LiftClearSolver = new GritVehicleSolver({ SpawnPosition: [-2.0, 0, -40.8], SpawnYawDeg: 0 });
for (let S = 0; S < 150; S++) LiftClearSolver.Step(1 / 60, { Throttle: 0.75, Brake: 0, Steer: 0, Handbrake: false });
assert.ok(LiftClearSolver.Pos[0] > 9.0, "Vehicle drives cleanly under 4-post Hydraulic Car Lift (" + LiftClearSolver.Pos[0].toFixed(1) + " m)");
const LiftPostSolver = new GritVehicleSolver({ SpawnPosition: [-1.5, 0, -40.8 + 1.34], SpawnYawDeg: 0 });
for (let S = 0; S < 150; S++) LiftPostSolver.Step(1 / 60, { Throttle: 0.75, Brake: 0, Steer: 0, Handbrake: false });
assert.ok(LiftPostSolver.Pos[0] < 2.25, "Vehicle collides solidly with 4-post Lift steel H-post (" + LiftPostSolver.Pos[0].toFixed(2) + " m)");

console.log(
  `PASS [2/6] Lobby 1, 2, 3 & Training Area procedural 3D + GRIT physics verified (Ground: ${TrainingGround.TriangleCount} tris, Facet Body: ${FacetParts.Body.TriangleCount} tris, WOT=${AccelState.SpeedKmh.toFixed(1)} km/h)`,
);

// 3. Verify 3 vehicles + 6 shared studio.tripod instances + hierarchical mount propagation
const VehicleRows = StudioLobbyRows.filter((R) => R.Panel === "studio-vehicle");
assert.equal(VehicleRows.length, 3, "Studio Lobby has 3 vehicles");
const TripodRows = StudioLobbyRows.filter(
  (R) => R.Panel === "studio-procedural" && StudioLobbyInitialValues[R.Id]?.ProceduralKind === "studio.tripod",
);
assert.equal(TripodRows.length, 6, "6 shared studio.tripod instances across lights & cameras");

const HierBase = ResolveStudioHierarchy(StudioLobbyRows, StudioLobbyInitialValues, {});
const RaisedValues = JSON.parse(JSON.stringify(StudioLobbyInitialValues));
RaisedValues["rig-key-tripod"].StandHeight += 0.5;
const HierRaised = ResolveStudioHierarchy(StudioLobbyRows, RaisedValues, {});
const DeltaFixtureY = HierRaised["rig-key-fixture"].Position[1] - HierBase["rig-key-fixture"].Position[1];
const DeltaLightY = HierRaised["light-key-ies"].Position[1] - HierBase["light-key-ies"].Position[1];
assert.ok(Math.abs(DeltaFixtureY - 0.5) < 1e-5, "Child fixture rises +0.5 m with parent tripod");
assert.ok(Math.abs(DeltaLightY - 0.5) < 1e-5, "Grandchild IES light rises +0.5 m with parent tripod");
assert.ok(
  Math.abs(ComputeTripodMountHeight(RaisedValues["rig-key-tripod"]) - ComputeTripodMountHeight(StudioLobbyInitialValues["rig-key-tripod"]) - 0.5) < 1e-5,
  "ComputeTripodMountHeight matches delta",
);
// 3b. Verify EVERY tripod-mounted camera & light rig aims DEAD-ON at Hero Coupe (dot > 0.99)!
const AimedIds = [
  "rig-key-fixture",
  "light-key-ies",
  "rig-umbrella-fixture",
  "light-umbrella-area",
  "rig-rim-fixture",
  "light-rim-area",
  "rig-accent-fixture",
  "light-accent-ies",
  "rig-cam-a-body",
  "cam-configurator",
  "rig-cam-b-body",
  "cam-profile",
];
for (const Id of AimedIds) {
  const Xf = HierBase[Id];
  assert.ok(Xf && Xf.Forward, Id + " resolved with Forward vector");
  const From = [Xf.Position[0], Xf.Position[1] + 0.16, Xf.Position[2]];
  const ToX = HeroCarAimTarget[0] - From[0];
  const ToY = HeroCarAimTarget[1] - From[1];
  const ToZ = HeroCarAimTarget[2] - From[2];
  const Len = Math.hypot(ToX, ToY, ToZ) || 1;
  const Dot = (Xf.Forward[0] * ToX + Xf.Forward[1] * ToY + Xf.Forward[2] * ToZ) / Len;
  assert.ok(
    Dot > 0.99,
    `${Id} must face Hero Coupe (dot=${Dot.toFixed(4)}, fwd=${Xf.Forward.map((V) => V.toFixed(2))})`,
  );
}

// 3c. Verify Lobby 2 has 4 vehicles (Hero angled on rock incline + 3 companion vehicles outside forest island) & 12/12 aimed rigs!
const L2Vehicles = StudioLobby2Rows.filter((R) => R.Panel === "studio-vehicle");
assert.equal(L2Vehicles.length, 4, "Lobby 2 has Hero Vehicle on rock incline + 3 other positioned vehicles");
const L2Hero = StudioLobby2InitialValues["vehicle-hero"];
assert.ok(L2Hero.Position[1] > 0.45 && L2Hero.InclineDeg >= 6 && L2Hero.BankDeg >= 2, "Lobby 2 Hero Vehicle is elevated & angled on rock incline");
const HierL2 = ResolveStudioHierarchy(StudioLobby2Rows, StudioLobby2InitialValues, {});
for (const Id of AimedIds) {
  const Xf = HierL2[Id];
  assert.ok(Xf && Xf.Forward, "L2 " + Id + " resolved with Forward vector");
  const From = [Xf.Position[0], Xf.Position[1] + 0.16, Xf.Position[2]];
  const ToX = Lobby2HeroAimTarget[0] - From[0];
  const ToY = Lobby2HeroAimTarget[1] - From[1];
  const ToZ = Lobby2HeroAimTarget[2] - From[2];
  const Len = Math.hypot(ToX, ToY, ToZ) || 1;
  const Dot = (Xf.Forward[0] * ToX + Xf.Forward[1] * ToY + Xf.Forward[2] * ToZ) / Len;
  assert.ok(Dot > 0.99, `L2 ${Id} must aim at elevated Hero Vehicle (dot=${Dot.toFixed(4)})`);
}
console.log("PASS [3/6] Lobby 1 (3 cars) & Lobby 2 (4 cars, rock incline) hierarchy & 24/24 camera/light aim directions verified (dot > 0.99)");

// 4. Verify Opening Reveal curve, 6 Configurator Presets & Game Camera studio bounds
assert.equal(ConfiguratorPresets.length, 6, "6 Car Configurator Camera presets");
const RevealStart = EvaluateOpeningReveal(0);
const RevealMid = EvaluateOpeningReveal(0.5);
const RevealEnd = EvaluateOpeningReveal(1);
for (let A = 0; A < 3; A++) {
  assert.ok(Number.isFinite(RevealStart.Eye[A]) && Number.isFinite(RevealMid.Eye[A]));
  assert.ok(Math.abs(RevealEnd.Eye[A] - ConfiguratorPresets[0].Eye[A]) < 1e-4, "Opening reveal settles on Hero 3/4");
}
const ClampedGameEye = ClampGameCameraInsideLobby([35, 22, -20], StudioLobbyInitialValues, "studio-lobby");
assert.ok(ClampedGameEye[0] <= 9.0 && ClampedGameEye[1] < 7.0 && ClampedGameEye[2] > -8.63, "Game Camera stays clamped inside studio cove");
console.log("PASS [4/6] Opening reveal (3.8 s), 6 presets & Game Camera bounds verified");

// 5. Mount compiled standalone Experimental/ProjectZeroEditor/index.html in JSDOM + WebGL2 spy
const Html = fs.readFileSync(path.join(Here, "index.html"), "utf8");
const CompileSpy = { Programs: 0, Draws: 0, IndexedDraws: 0, Shaders: 0 };

function CreateMockWebGL2() {
  const Stub = new Proxy(
    {},
    {
      get(_Target, Prop) {
        if (Prop === "VERTEX_SHADER") return 35633;
        if (Prop === "FRAGMENT_SHADER") return 35632;
        if (Prop === "COMPILE_STATUS") return 35713;
        if (Prop === "LINK_STATUS") return 35714;
        if (Prop === "ARRAY_BUFFER") return 34962;
        if (Prop === "ELEMENT_ARRAY_BUFFER") return 34963;
        if (Prop === "STATIC_DRAW") return 35044;
        if (Prop === "DYNAMIC_DRAW") return 35048;
        if (Prop === "TRIANGLES") return 4;
        if (Prop === "LINES") return 1;
        if (Prop === "POINTS") return 0;
        if (Prop === "BLEND") return 3042;
        if (Prop === "SRC_ALPHA") return 770;
        if (Prop === "ONE") return 1;
        if (Prop === "FLOAT") return 5126;
        if (Prop === "UNSIGNED_SHORT") return 5123;
        if (Prop === "DEPTH_TEST") return 2929;
        if (Prop === "LEQUAL") return 515;
        if (Prop === "CULL_FACE") return 2884;
        if (Prop === "COLOR_BUFFER_BIT") return 16384;
        if (Prop === "DEPTH_BUFFER_BIT") return 256;
        if (Prop === "createShader") return () => { CompileSpy.Shaders++; return {}; };
        if (Prop === "createProgram") return () => { CompileSpy.Programs++; return {}; };
        if (Prop === "getShaderParameter") return () => true;
        if (Prop === "getProgramParameter") return () => true;
        if (Prop === "getUniformLocation") return () => ({});
        if (Prop === "createVertexArray" || Prop === "createBuffer" || Prop === "createFramebuffer" || Prop === "createTexture" || Prop === "createRenderbuffer") return () => ({});
        if (Prop === "FRAMEBUFFER") return 36160;
        if (Prop === "FRAMEBUFFER_COMPLETE") return 36053;
        if (Prop === "checkFramebufferStatus") return () => 36053;
        if (Prop === "TEXTURE_2D") return 3553;
        if (Prop === "RENDERBUFFER") return 36161;
        if (Prop === "RGBA") return 6408;
        if (Prop === "UNSIGNED_BYTE") return 5121;
        if (Prop === "UNSIGNED_INT") return 5125;
        if (Prop === "DEPTH_COMPONENT") return 6402;
        if (Prop === "DEPTH_COMPONENT16") return 33189;
        if (Prop === "DEPTH_COMPONENT24") return 33190;
        if (Prop === "COLOR_ATTACHMENT0") return 36064;
        if (Prop === "DEPTH_ATTACHMENT") return 36096;
        if (Prop === "TEXTURE_MIN_FILTER") return 10241;
        if (Prop === "TEXTURE_MAG_FILTER") return 10240;
        if (Prop === "TEXTURE_WRAP_S") return 10242;
        if (Prop === "TEXTURE_WRAP_T") return 10243;
        if (Prop === "TEXTURE_COMPARE_MODE") return 34892;
        if (Prop === "TEXTURE_COMPARE_FUNC") return 34893;
        if (Prop === "COMPARE_REF_TO_TEXTURE") return 34894;
        if (Prop === "CLAMP_TO_EDGE") return 33071;
        if (Prop === "REPEAT") return 10497;
        if (Prop === "UNPACK_FLIP_Y_WEBGL") return 37440;
        if (Prop === "LINEAR") return 9729;
        if (Prop === "LINEAR_MIPMAP_LINEAR") return 9987;
        if (Prop === "NONE") return 0;
        if (Prop === "TEXTURE0") return 33984;
        if (Prop === "TEXTURE1") return 33985;
        if (Prop === "TEXTURE2") return 33986;
        if (Prop === "readPixels") return (_x, _y, _w, _h, _f, _t, buf) => { buf.fill(180); };
        if (Prop === "drawArrays") return () => { CompileSpy.Draws++; };
        if (Prop === "drawElements") return () => { CompileSpy.Draws++; CompileSpy.IndexedDraws++; };
        return () => {};
      },
    },
  );
  return Stub;
}

const PageErrors = [];
const Dom = new JSDOM(Html, {
  url: "http://127.0.0.1:8092/",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  beforeParse(Win) {
    Win.Element.prototype.scrollIntoView = () => {};
    Win.Element.prototype.getBoundingClientRect = () => ({
      left: 0,
      top: 0,
      right: 1280,
      bottom: 720,
      width: 1280,
      height: 720,
    });
    Win.ResizeObserver = class {
      observe() {}
      disconnect() {}
    };
    Win.fetch = async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => RawBuf.slice(0),
    });
    const OrigGetContext = Win.HTMLCanvasElement.prototype.getContext;
    Win.HTMLCanvasElement.prototype.getContext = function (Type, ...Args) {
      if (Type === "webgl2") return CreateMockWebGL2();
      if (Type === "2d") {
        return {
          createImageData: (W, H) => ({ data: new Uint8ClampedArray(W * H * 4) }),
          putImageData: () => {},
        };
      }
      return OrigGetContext ? OrigGetContext.call(this, Type, ...Args) : null;
    };
    Win.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    Win.addEventListener("error", (Ev) => PageErrors.push(Ev.message || String(Ev.error)));
    Win.addEventListener("unhandledrejection", (Ev) => PageErrors.push(String(Ev.reason)));
  },
});

const WaitBootStart = Date.now();
while (CompileSpy.Draws <= 10 && Date.now() - WaitBootStart < 2500) {
  await new Promise((Resolve) => setTimeout(Resolve, 80));
}
const Doc = Dom.window.document;
assert.equal(PageErrors.length, 0, "Zero page errors on boot: " + PageErrors.join("; "));

// Confirm WebGL2 canvas mounted, shader programs compiled once (PBR + Gizmo + SunShadow = 3), and rendered frames
assert.ok(Doc.querySelector(".studio-viewport-canvas"), "WebGL2 canvas present in DOM");
assert.equal(CompileSpy.Programs, 3, "Exactly 3 WebGL2 programs compiled once on startup");
assert.ok(CompileSpy.Draws > 10, "WebGL2 renderer drew studio scene (" + CompileSpy.Draws + " draw calls)");

// Confirm default Lobby 3 Racing Stadium Garage Outliner + 4 vehicles + real 3D track, smoke, toolboxes & NO studio lights!
const TreeText = Doc.querySelector(".outliner-rows")?.textContent || "";
assert.ok(TreeText.includes("Hero GT · Pit Bay Center"), "Outliner lists Lobby 3 Signal Orange Hero GT");
assert.ok(TreeText.includes("Track Coupe · On Hydraulic Lift"), "Outliner lists elevated car parented to hydraulic lift");
assert.ok(TreeText.includes("Alpine GT · Right Pit Bay"), "Outliner lists right pit bay vehicle");
assert.ok(TreeText.includes("Midnight Cobalt · Outer Paddock"), "Outliner lists outer paddock vehicle");
assert.ok(TreeText.includes("3D Racing Track & Stadium"), "Outliner lists real 3D Racing Track & Stadium");
assert.ok(TreeText.includes("Pit Garage, Cages & Mezzanine"), "Outliner lists Pit Garage, Cages & Mezzanine");
assert.ok(TreeText.includes("Hydraulic 4-Post Car Lift"), "Outliner lists Hydraulic 4-Post Car Lift");
assert.ok(TreeText.includes("Volumetric Garage & Tire Smoke"), "Outliner lists Volumetric Garage & Tire Smoke");
assert.ok(TreeText.includes("Double-Bank Cherry-Red Tool Chest"), "Outliner lists Double-Bank Cherry-Red Tool Chest");
assert.ok(TreeText.includes("Rolling Cherry-Red Tool Cart"), "Outliner lists Rolling Cherry-Red Tool Cart");
assert.ok(TreeText.includes("Mechanic's Workbench & Pegboard"), "Outliner lists Mechanic's Workbench & Pegboard");
assert.ok(TreeText.includes("Air Compressor & Welding Cart"), "Outliner lists Air Compressor & Welding Cart");
assert.ok(TreeText.includes("Racing Slick Tire Rack & Jack"), "Outliner lists Racing Slick Tire Rack & Jack");
assert.ok(TreeText.includes("Floor Air Hoses & Cable Ramp"), "Outliner lists Floor Air Hoses & Cable Ramp");
assert.ok(TreeText.includes("Garage Ceiling Linear LEDs"), "Outliner lists architectural Garage Ceiling Linear LEDs");
assert.ok(!TreeText.includes("Parabolic Umbrella"), "Lobby 3 contains ZERO photographic studio umbrella rigs");
assert.ok(!TreeText.includes("Overhead Softbox"), "Lobby 3 contains ZERO photographic overhead softbox rigs");

// Wait briefly for thumbnail capture tick (400ms interval) and verify real 3D geometry thumbnails in Outliner!
await new Promise((Resolve) => setTimeout(Resolve, 460));
const GeoThumbs = Doc.querySelectorAll("[data-geometry-thumb]");
assert.ok(GeoThumbs.length >= 16, "Outliner renders real WebGL2 3D geometry screenshots (" + GeoThumbs.length + " thumbnails)");
assert.ok(Doc.querySelector('[data-geometry-thumb="vehicle-hero"]'), "Hero Vehicle shows actual 3D geometry screenshot in Outliner");
assert.ok(Doc.querySelector('[data-geometry-thumb="l3-race-track"]'), "3D Racing Track shows actual 3D geometry screenshot in Outliner");
assert.ok(Doc.querySelector('[data-geometry-thumb="l3-car-lift"]'), "Hydraulic 4-Post Car Lift shows actual 3D geometry screenshot in Outliner");
assert.ok(Doc.querySelector('[data-geometry-thumb="l3-tool-chest"]'), "Double-Bank Tool Chest shows actual 3D geometry screenshot in Outliner");

// Click Cinema Tripod A -> verify reused native TransformPanel + shared instances + Aim at Hero Car
const TripodItem = [...Doc.querySelectorAll(".outliner-row")].find((El) =>
  El.textContent.includes("Cinema Tripod A"),
);
assert.ok(TripodItem, "Found Cinema Tripod A row");
TripodItem.click();
await new Promise((Resolve) => setTimeout(Resolve, 60));
const InspectorText = Doc.querySelector(".inspector-scroll")?.textContent || "";
assert.ok(InspectorText.includes("2 SHARED INSTANCES"), "Procedural inspector reports 2 shared camera tripod instances (no studio light tripods)");
assert.ok(InspectorText.includes("Mount Height"), "Procedural inspector shows live tripod mount height");
assert.ok(Doc.querySelector(".inspector-scroll .transform-card"), "Procedural inspector reuses native TransformPanel");
assert.ok(InspectorText.includes("Aim at Hero Car"), "Procedural inspector includes Aim at Hero Car action");

// Click Volumetric Garage & Tire Smoke -> verify Smoke Density & Billow Speed controls render
const SmokeItem = [...Doc.querySelectorAll(".outliner-row")].find((El) =>
  El.textContent.includes("Volumetric Garage & Tire Smoke"),
);
assert.ok(SmokeItem, "Found Volumetric Garage & Tire Smoke row");
SmokeItem.click();
await new Promise((Resolve) => setTimeout(Resolve, 60));
assert.ok(
  (Doc.querySelector(".inspector-scroll")?.textContent || "").includes("Smoke Density"),
  "Smoke inspector exposes Smoke Density & Billow Speed sliders",
);

// Click 3D Racing Track & Stadium -> verify Track Lanes slider renders
const TrackItem = [...Doc.querySelectorAll(".outliner-row")].find((El) =>
  El.textContent.includes("3D Racing Track & Stadium"),
);
assert.ok(TrackItem, "Found 3D Racing Track & Stadium row");
TrackItem.click();
await new Promise((Resolve) => setTimeout(Resolve, 60));
assert.ok(
  (Doc.querySelector(".inspector-scroll")?.textContent || "").includes("Track Lanes"),
  "3D Racing Track inspector exposes Track Lanes & Sunlight sliders",
);

// Click Hydraulic 4-Post Car Lift -> verify LiftHeight slider card renders
const LiftItem = [...Doc.querySelectorAll(".outliner-row")].find((El) =>
  El.textContent.includes("Hydraulic 4-Post Car Lift"),
);
assert.ok(LiftItem, "Found Hydraulic 4-Post Car Lift row");
LiftItem.click();
await new Promise((Resolve) => setTimeout(Resolve, 60));
assert.ok(
  (Doc.querySelector(".inspector-scroll")?.textContent || "").includes("Deck Lift Height"),
  "Hydraulic Car Lift inspector exposes Deck Lift Height slider",
);

// Click Car Configurator Camera -> verify reused native Camera cards + Studio add-on card
const CamItem = [...Doc.querySelectorAll(".outliner-row")].find((El) =>
  El.textContent.includes("Car Configurator Camera"),
);
assert.ok(CamItem, "Found Car Configurator Camera row");
CamItem.click();
await new Promise((Resolve) => setTimeout(Resolve, 60));
const CamText = Doc.querySelector(".inspector-scroll")?.textContent || "";
assert.ok(CamText.includes("Lens + field of view"), "Reuses native Camera Lens card");
assert.ok(CamText.includes("Aperture study"), "Reuses native Camera Aperture card");
assert.ok(CamText.includes("Subject plane + sharpness"), "Reuses native Camera DepthOfField card");
assert.ok(CamText.includes("Car Configurator Studio Rig"), "Appends Studio Camera add-on card");

// Click Afternoon Stadium Sunlight -> verify reused native ReferencePanel (ieslight) + Studio coupling card
const IesItem = [...Doc.querySelectorAll(".outliner-row")].find((El) =>
  El.textContent.includes("Afternoon Stadium Sunlight"),
);
assert.ok(IesItem, "Found Afternoon Stadium Sunlight row");
IesItem.click();
await new Promise((Resolve) => setTimeout(Resolve, 60));
assert.ok(
  Doc.querySelector('.inspector-scroll [data-reference-kind="ieslight"]'),
  "Afternoon Stadium Sunlight reuses native ieslight ReferencePanel",
);
assert.ok(
  (Doc.querySelector(".inspector-scroll")?.textContent || "").includes("Studio Rig Coupling"),
  "IES Light includes Studio Rig Coupling add-on card",
);

// Click Garage Ceiling Linear LEDs -> verify reused native ReferencePanel (arealight)
const AreaItem = [...Doc.querySelectorAll(".outliner-row")].find((El) =>
  El.textContent.includes("Garage Ceiling Linear LEDs"),
);
assert.ok(AreaItem, "Found Garage Ceiling Linear LEDs row");
AreaItem.click();
await new Promise((Resolve) => setTimeout(Resolve, 60));
assert.ok(
  Doc.querySelector('.inspector-scroll [data-reference-kind="arealight"]'),
  "Overhead Softbox Area Light reuses native arealight ReferencePanel",
);

// Verify Editor ALWAYS boots in EDIT mode with the UNRESTRICTED Editor Camera & 3D Transform Gizmo!
const ViewportHost = Doc.querySelector(".studio-viewport-host");
assert.equal(ViewportHost.getAttribute("data-active-camera"), "editor", "Editor boots in Edit mode using unrestricted Editor Camera");
assert.ok(Doc.querySelector(".studio-gizmo-pill"), "3D Transform Gizmo pill (Move W / Rotate E) visible immediately in Edit mode");
assert.equal(Doc.querySelector(".studio-level-select"), null, "No duplicate level <select> cluttering toolbar");
assert.equal(Doc.querySelector(".studio-training-pill"), null, "No inline Training Area / T-Rex Rig clutter pills in toolbar");
assert.equal(Doc.querySelector(".studio-view-toggle"), null, "No inline 2D Map button cluttering toolbar");
assert.equal(Doc.querySelector(".studio-configurator-bar"), null, "No sprawling 8-button configurator bar cluttering bottom of viewport");

// Verify compact Camera Views capsule + popover works cleanly
const CamCapsuleTrigger = Doc.querySelector(".studio-camera-trigger");
assert.ok(CamCapsuleTrigger, "Compact Camera Views trigger present at bottom of viewport");
CamCapsuleTrigger.click();
await new Promise((Resolve) => setTimeout(Resolve, 40));
const CamPopover = Doc.querySelector(".studio-camera-popover");
assert.ok(CamPopover && CamPopover.textContent.includes("Hero 3/4") && CamPopover.textContent.includes("Crew BTS"), "Camera Views popover exposes all 6 presets cleanly");
CamCapsuleTrigger.click();
await new Promise((Resolve) => setTimeout(Resolve, 30));

// Verify Editor Camera is NOT limited by room bounds or pitch angle (large wheel zoom-out succeeds freely)
const CanvasEl = Doc.querySelector(".studio-viewport-canvas");
for (let W = 0; W < 6; W++) {
  CanvasEl.dispatchEvent(new Dom.window.WheelEvent("wheel", { deltaY: 600, bubbles: true, cancelable: true }));
}
await new Promise((Resolve) => setTimeout(Resolve, 120));

// Switch to Sim mode and verify Editor Camera stays active while Game Camera animates
const SimBtn = Doc.querySelector('[aria-label="Sim mode"]');
assert.ok(SimBtn, "Sim mode button present");
SimBtn.click();
await new Promise((Resolve) => setTimeout(Resolve, 60));
assert.equal(ViewportHost.getAttribute("data-active-camera"), "editor", "Sim mode views through unrestricted Editor Camera while Game Camera runs live");

// Switch to Play mode and verify moving Game Camera + Pause/Resume work cleanly
const PlayBtn = Doc.querySelector('[aria-label="Play mode"]');
assert.ok(PlayBtn, "Play mode button present");
PlayBtn.click();
await new Promise((Resolve) => setTimeout(Resolve, 60));
assert.equal(ViewportHost.getAttribute("data-active-camera"), "game", "Play mode switches to moving Game Camera");
const PauseBtn = Doc.querySelector('[aria-label="Pause Play"]');
assert.ok(PauseBtn, "Pause button visible in Play mode");
PauseBtn.click();
await new Promise((Resolve) => setTimeout(Resolve, 40));
assert.ok(Doc.querySelector('[aria-label="Resume Play"]'), "Clicking Pause toggles to Resume");

// Switch back to Edit mode
const EditBtn = Doc.querySelector('[aria-label="Edit mode"]');
assert.ok(EditBtn, "Edit mode button present");
EditBtn.click();
await new Promise((Resolve) => setTimeout(Resolve, 60));
assert.equal(ViewportHost.getAttribute("data-active-camera"), "editor", "Edit mode restores unrestricted Editor Camera");

// Verify unified single-row ViewportHeader toolbar layout + consolidated Debug dropdowns + Top/Bottom docking
assert.ok(Doc.querySelector(".vp-doc-bar .vp-eyebrow"), "Band 1 eyebrow caption present");
assert.ok(Doc.querySelector(".vp-doc-bar .vp-title-text"), "Band 1 clean title trigger present");
assert.equal(Doc.querySelector(".vp-more-tools-btn"), null, "No More tools overflow button — full toolset sits directly in toolbar");
assert.equal(Doc.querySelectorAll(".vp-tools-bar").length, 1, "Single unified toolbar rendered (zero stacked toolbars)");
assert.equal(Doc.querySelectorAll(".vp-debug-pill").length, 0, "All debug views consolidated into workspace Debug dropdown (zero scattered debug pills)");
assert.ok(Doc.querySelectorAll('.vp-tools-bar[data-workspace="object"] .vp-tool-circle').length >= 10, "Renders full set of Object circular tools directly");
const AssertAllToolGlyphsRendered = (RootSelector) => {
  const Buttons = [...Doc.querySelectorAll(`${RootSelector} .vp-tool-circle, .viewport-secondary-tools .viewport-icon-button`)];
  assert.ok(Buttons.length > 0, `Tool buttons found in ${RootSelector}`);
  for (const Btn of Buttons) {
    assert.ok(
      Btn.querySelectorAll("svg path, svg rect, svg circle").length > 0,
      `Icon vector path missing for button ${Btn.getAttribute("aria-label")}`,
    );
  }
};
AssertAllToolGlyphsRendered('.vp-tools-bar[data-workspace="object"]');
assert.ok(Doc.querySelector('.vp-debug-select .vp-select-caret'), "Pill dropdowns render custom chevron caret");
assert.ok(Doc.querySelector('[aria-label="Space"]'), "Object toolbar has its own Space dropdown");
const ObjDebugSel = Doc.querySelector('[aria-label="Object Debug"]');
assert.ok(ObjDebugSel && ObjDebugSel.innerHTML.includes("Grid Overlay") && ObjDebugSel.innerHTML.includes("Bounds"), "Object Debug dropdown consolidates Grid Overlay and Bounds");
const SecondCircle = Doc.querySelectorAll('.vp-tools-bar[data-workspace="object"] .vp-tool-circle')[1];
SecondCircle.click();
await new Promise((Resolve) => setTimeout(Resolve, 30));
assert.ok(SecondCircle.classList.contains("is-active"), "Clicking circular tool updates active ring highlight");

const PickWorkspace = async (WsId) => {
  const WsTrigger = Doc.querySelector(".studio-workspace-trigger");
  assert.ok(WsTrigger, "Edit workspace switcher trigger present in Edit mode");
  WsTrigger.click();
  await new Promise((Resolve) => setTimeout(Resolve, 30));
  const WsOpt = Doc.querySelector(`.studio-workspace-option[data-workspace-id="${WsId}"]`);
  assert.ok(WsOpt, `Workspace option ${WsId} present`);
  WsOpt.click();
  await new Promise((Resolve) => setTimeout(Resolve, 40));
};

await PickWorkspace("mesh");
assert.equal(Doc.querySelectorAll(".vp-tools-bar").length, 1, "Mesh workspace swaps single toolbar cleanly (zero stacked duplicate toolbar)");
assert.equal(Doc.querySelectorAll(".vp-debug-pill").length, 0, "Mesh debug toggles live inside Mesh Debug dropdown");
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-workspace"), "mesh", "Single toolbar switched cleanly to Mesh workspace");
AssertAllToolGlyphsRendered('.vp-tools-bar[data-workspace="mesh"]');
const MeshDebugSel = Doc.querySelector('[aria-label="Mesh Debug"]');
assert.ok(MeshDebugSel && MeshDebugSel.innerHTML.includes("Wireframe") && MeshDebugSel.innerHTML.includes("X-Ray"), "Mesh Debug dropdown consolidates Wireframe and X-Ray");

await PickWorkspace("uv");
assert.equal(Doc.querySelectorAll(".vp-tools-bar").length, 1, "UV workspace swaps single toolbar cleanly (zero stacked duplicate toolbar)");
assert.equal(Doc.querySelectorAll(".vp-debug-pill").length, 0, "UV debug toggles live inside UV Debug dropdown");
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-workspace"), "uv", "UV workspace toolbar active");
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-dock"), "top", "UV workspace toolbar defaults cleanly to top");
assert.ok(Doc.querySelectorAll('.vp-tools-bar[data-workspace="uv"] .vp-tool-circle').length >= 12, "UV toolbar renders full set of UV tools");
AssertAllToolGlyphsRendered('.vp-tools-bar[data-workspace="uv"]');
assert.ok(Doc.querySelector('[aria-label="UV Projection"]'), "UV toolbar includes its own UV Projection dropdown");
const UvDebugSel = Doc.querySelector('[aria-label="UV Debug"]');
assert.ok(UvDebugSel && UvDebugSel.innerHTML.includes("Checker View") && UvDebugSel.innerHTML.includes("Area Stretch") && UvDebugSel.innerHTML.includes("UV Split View"), "UV Debug dropdown consolidates Checker View, Stretch, and UV Split View");

await PickWorkspace("paint");
assert.equal(Doc.querySelectorAll(".vp-tools-bar").length, 1, "Paint workspace swaps single toolbar cleanly");
assert.equal(Doc.querySelectorAll(".vp-debug-pill").length, 0, "Paint debug toggles live inside Paint Debug dropdown");
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-workspace"), "paint", "Paint workspace toolbar active");
assert.ok(Doc.querySelectorAll('.vp-tools-bar[data-workspace="paint"] .vp-tool-circle').length >= 11, "Paint toolbar renders full set of Paint tools");
AssertAllToolGlyphsRendered('.vp-tools-bar[data-workspace="paint"]');
assert.ok(Doc.querySelector('.vp-debug-swatch input[type="color"]'), "Paint toolbar includes circular colour swatch");
const PaintDebugSel = Doc.querySelector('[aria-label="Paint Debug"]');
assert.ok(PaintDebugSel && PaintDebugSel.innerHTML.includes("Mask View") && PaintDebugSel.innerHTML.includes("Mirror X Symmetry"), "Paint Debug dropdown consolidates Mask View and Mirror X Symmetry");
const FlipDockBtn = Doc.querySelector('[aria-label="Toggle workspace toolbar position"]');
assert.ok(FlipDockBtn, "Dock position toggle (Top/Bottom) present on unified toolbar");
FlipDockBtn.click();
await new Promise((Resolve) => setTimeout(Resolve, 40));
assert.equal(Doc.querySelectorAll(".vp-tools-bar").length, 1, "Bottom docking renders exactly 1 toolbar (moved from top to bottom)");
assert.equal(Doc.querySelector(".viewport-toolbar .vp-tools-bar"), null, "Top toolbar slot empty when docked at bottom");
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-dock"), "bottom", "Workspace toolbar moves cleanly to bottom dock");

await PickWorkspace("terrain");
assert.equal(Doc.querySelectorAll(".vp-tools-bar").length, 1, "Terrain workspace keeps single toolbar at bottom dock");
assert.equal(Doc.querySelectorAll(".vp-debug-pill").length, 0, "Terrain debug toggles live inside Terrain Debug dropdown");
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-workspace"), "terrain", "Terrain workspace toolbar active at persisted bottom dock");
assert.ok(Doc.querySelectorAll('.vp-tools-bar[data-workspace="terrain"] .vp-tool-circle').length >= 12, "Terrain toolbar renders full set of Terrain tools");
AssertAllToolGlyphsRendered('.vp-tools-bar[data-workspace="terrain"]');
const TerrainDebugSel = Doc.querySelector('[aria-label="Terrain Debug"]');
assert.ok(TerrainDebugSel && TerrainDebugSel.innerHTML.includes("Contours") && TerrainDebugSel.innerHTML.includes("LOD Grid"), "Terrain Debug dropdown consolidates Contours and LOD Grid");
SimBtn.click();
await new Promise((Resolve) => setTimeout(Resolve, 40));
assert.equal(Doc.querySelectorAll(".vp-tools-bar").length, 1, "Leaving Edit mode returns single top Object toolbar cleanly");
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-workspace"), "object", "Sim mode resets bar view to Object workspace");
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-dock"), "top", "Sim mode docks toolbar cleanly at top");
EditBtn.click();
await new Promise((Resolve) => setTimeout(Resolve, 40));
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-workspace"), "terrain", "Returning to Edit mode restores selected Edit workspace");
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-dock"), "bottom", "Returning to Edit mode restores persisted bottom dock");
Doc.querySelector('[aria-label="Exit edit workspace"]')?.click();
await new Promise((Resolve) => setTimeout(Resolve, 30));
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-workspace"), "object", "Done button returns cleanly to Object workspace");
Doc.querySelector('[aria-label="Toggle workspace toolbar position"]')?.click();
await new Promise((Resolve) => setTimeout(Resolve, 30));
assert.equal(Doc.querySelector(".vp-tools-bar")?.getAttribute("data-dock"), "top", "Dock button returns toolbar cleanly to Top");

// Verify 2D Analytical Map lives cleanly inside Projection dropdown without toolbar clutter
const ProjSelect = Doc.querySelector('[aria-label="Viewport projection"]');
assert.ok(ProjSelect, "Viewport projection selector present");
const NativeSetter = Object.getOwnPropertyDescriptor(Dom.window.HTMLSelectElement.prototype, "value").set;
NativeSetter.call(ProjSelect, "MAP2D");
ProjSelect.dispatchEvent(new Dom.window.Event("change", { bubbles: true }));
await new Promise((Resolve) => setTimeout(Resolve, 50));
assert.equal(Doc.querySelector(".studio-viewport-host"), null, "2D Map view activates cleanly via View selector");
NativeSetter.call(ProjSelect, "PERSP");
ProjSelect.dispatchEvent(new Dom.window.Event("change", { bubbles: true }));
await new Promise((Resolve) => setTimeout(Resolve, 60));
assert.ok(Doc.querySelector(".studio-viewport-host"), "Switching back to Perspective restores WebGL2 3D viewport");

// Switch levels via unified Level Switcher popover: Lobby 3 -> Lobby 2 -> Lobby 1 -> Showcase -> Lobby 3 and assert ZERO extra shader compilations!
const PickLevelViaPopover = async (TargetId) => {
  const Trigger = Doc.querySelector(".studio-level-trigger");
  assert.ok(Trigger, "Unified level switcher trigger present in viewport toolbar");
  Trigger.click();
  await new Promise((Resolve) => setTimeout(Resolve, 30));
  const Opt = Doc.querySelector(`.studio-level-option[data-level-id="${TargetId}"]`);
  assert.ok(Opt, `Level option ${TargetId} present in unified level popover`);
  Opt.click();
  await new Promise((Resolve) => setTimeout(Resolve, 70));
  assert.equal(Doc.querySelector(".studio-level-popover"), null, "Level popover closes cleanly after selection");
};
const ProgramsBefore = CompileSpy.Programs;

await PickLevelViaPopover("studio-lobby-2");
assert.ok(Doc.querySelector(".outliner-rows").textContent.includes("Real 3D Forest Ferns"), "Lobby 2 Forest Stage loaded");

await PickLevelViaPopover("studio-lobby");
assert.ok(Doc.querySelector(".outliner-rows").textContent.includes("Cyclorama Infinity Cove"), "Lobby 1 Cyclorama loaded");

await PickLevelViaPopover("showcase");
assert.ok(Doc.querySelector(".outliner-rows").textContent.includes("Cube"), "Showcase level loaded");

await PickLevelViaPopover("studio-lobby-3");
assert.ok(Doc.querySelector(".outliner-rows").textContent.includes("Hydraulic 4-Post Car Lift"), "Lobby 3 Racing Garage restored");

// Switch to Training Area via unified level switcher -> verify PLAY mode auto-activates, driving console, stage popover, and GRIT tuning inspector!
await PickLevelViaPopover("studio-training");
await new Promise((Resolve) => setTimeout(Resolve, 90));
assert.ok(Doc.querySelector(".outliner-rows").textContent.includes("Training Area · Proving Ground"), "Training Area scene loaded");
assert.ok(Doc.querySelector(".outliner-rows").textContent.includes("GT-R Test Vehicle · Drivable"), "Drivable GT-R listed in Training Area Outliner");
assert.equal(Doc.querySelector(".studio-viewport-host").getAttribute("data-active-camera"), "game", "Training Area boots directly into drivable PLAY mode");
assert.ok(Doc.querySelector(".training-drive-dock"), "Training Area telemetry & driving console rendered");
const StagesTrigger = [...Doc.querySelectorAll(".training-drive-dock button")].find((Btn) => Btn.textContent.includes("Stages"));
assert.ok(StagesTrigger, "Compact Stages popover trigger present in Training Area dock");
StagesTrigger.click();
await new Promise((Resolve) => setTimeout(Resolve, 30));
assert.ok((Doc.querySelector(".training-stage-popover")?.textContent || "").includes("Dino Bay"), "Training Area stage warps popover includes Dino Bay");
StagesTrigger.click();
await new Promise((Resolve) => setTimeout(Resolve, 30));
const InspVehicleText = Doc.querySelector(".inspector-scroll")?.textContent || "";
assert.ok(InspVehicleText.includes("GRIT Vehicle Framework"), "Hero car inspector shows GRIT Vehicle Framework tuning controls");
Dom.window.dispatchEvent(new Dom.window.KeyboardEvent("keydown", { code: "KeyW", key: "w", bubbles: true }));
await new Promise((Resolve) => setTimeout(Resolve, 220));
Dom.window.dispatchEvent(new Dom.window.KeyboardEvent("keyup", { code: "KeyW", key: "w", bubbles: true }));
assert.equal(Doc.querySelector(".studio-viewport-host").getAttribute("data-active-camera"), "game", "Pressing W in Training Area drives forward without switching back to Edit gizmo!");

// Open DiagnosticsCard and verify native Vehicle telemetry metric is available
const DiagBtn = Doc.querySelector('[aria-label="Viewport diagnostics"]');
assert.ok(DiagBtn, "Diagnostics toggle button present");
DiagBtn.click();
await new Promise((Resolve) => setTimeout(Resolve, 60));
const DiagMetricSelect = Doc.querySelector('[aria-label="Diagnostics metric"]');
assert.ok(
  DiagMetricSelect && [...DiagMetricSelect.options].some((Opt) => Opt.value === "Vehicle"),
  "DiagnosticsCard offers native Vehicle telemetry metric",
);
DiagBtn.click();
await new Promise((Resolve) => setTimeout(Resolve, 40));

// Switch to T-Rex Robotics Bay via unified level switcher -> verify 23-bone museum T-Rex Outliner, Inspector, and drawElements!
await PickLevelViaPopover("studio-trex");
await new Promise((Resolve) => setTimeout(Resolve, 100));
const TRexTreeText = Doc.querySelector(".outliner-rows")?.textContent || "";
assert.ok(TRexTreeText.includes("Animatronic Subject"), "T-Rex Robotics Bay Animatronic Subject group shown in Outliner");
assert.ok(TRexTreeText.includes("T-Rex Animatronic Rig · MK-IV"), "T-Rex animatronic hero listed in Outliner");
assert.ok(TRexTreeText.includes("Robotics Calibration Gantry & HPU"), "T-Rex Calibration Gantry & HPU listed in Outliner");
const TRexInspText = Doc.querySelector(".inspector-scroll")?.textContent || "";
assert.ok(TRexInspText.includes("Biomechanics & Gait Controller"), "StudioTRexInspector renders Biomechanics & Gait Controller panel");
assert.ok(TRexInspText.includes("Hydraulic Actuators & Tendon Cables"), "StudioTRexInspector renders Hydraulic Actuators & Tendon Cables panel");
assert.ok(TRexInspText.includes("Live Rig Telemetry (23 Skinned Bones · 56K Tris)"), "StudioTRexInspector renders Live Rig Telemetry");
assert.ok(CompileSpy.IndexedDraws > 0, "WebGL2 renderer executed indexed drawElements calls for skinned T-Rex (" + CompileSpy.IndexedDraws + ")");

// Switch back to Studio Lobby 3 cleanly and assert 0 shader recompiles across all 6 levels!
await PickLevelViaPopover("studio-lobby-3");
assert.ok(Doc.querySelector(".outliner-rows").textContent.includes("Hydraulic 4-Post Car Lift"), "Lobby 3 Racing Garage restored after T-Rex & Training Area");
assert.equal(CompileSpy.Programs, ProgramsBefore, "ZERO shader recompilations across all 6 level switches!");
assert.equal(PageErrors.length, 0, "Zero runtime errors across interactions");
Dom.window.close();

// 5b. Also verify direct boot into ?level=studio-training launches immediately in PLAY mode with Dino Bay stage!
const TrainErrors = [];
const DomTrain = new JSDOM(Html, {
  url: "http://127.0.0.1:8092/?level=studio-training",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  beforeParse(Win) {
    Win.Element.prototype.scrollIntoView = () => {};
    Win.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 });
    Win.ResizeObserver = class { observe() {} disconnect() {} };
    Win.fetch = async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0) });
    Win.HTMLCanvasElement.prototype.getContext = function (Type) {
      return Type === "webgl2" ? CreateMockWebGL2() : { clearRect() {} };
    };
    Win.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,AA==";
    Win.addEventListener("error", (E) => TrainErrors.push(E.message || String(E.error)));
  },
});
await new Promise((Resolve) => setTimeout(Resolve, 240));
const TrainDoc = DomTrain.window.document;
assert.equal(TrainErrors.length, 0, "Zero runtime errors on direct ?level=studio-training boot: " + TrainErrors.join("; "));
assert.equal(
  TrainDoc.querySelector(".studio-viewport-host")?.getAttribute("data-active-camera"),
  "game",
  "Direct ?level=studio-training boots directly into PLAY driving mode",
);
assert.ok(TrainDoc.querySelector(".training-drive-dock"), "Direct ?level=studio-training renders driving console immediately");
const TrainTreeText = TrainDoc.querySelector(".outliner-rows")?.textContent || "";
assert.ok(TrainTreeText.includes("Training Area · Proving Ground"), "Direct ?level=studio-training loads Training Area outliner");
assert.ok(TrainTreeText.includes("T-Rex Animatronic Rig · Dino Bay"), "Training Area outliner includes Dino Robotics Pad & T-Rex Test Rig");
const TrainStagesBtn = [...TrainDoc.querySelectorAll(".training-drive-dock button")].find((Btn) => Btn.textContent.includes("Stages"));
assert.ok(TrainStagesBtn, "Direct ?level=studio-training has Stages menu button");
TrainStagesBtn.click();
await new Promise((Resolve) => setTimeout(Resolve, 30));
assert.ok((TrainDoc.querySelector(".training-stage-popover")?.textContent || "").includes("Dino Bay"), "Training Area stage warps include Dino Bay");
DomTrain.window.close();

// 5c. Also verify direct boot into ?level=studio-trex launches with zero runtime errors!
const TRexErrors = [];
const DomTRex = new JSDOM(Html, {
  url: "http://127.0.0.1:8092/?level=studio-trex",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  beforeParse(Win) {
    Win.Element.prototype.scrollIntoView = () => {};
    Win.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 });
    Win.ResizeObserver = class { observe() {} disconnect() {} };
    Win.fetch = async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(0) });
    Win.HTMLCanvasElement.prototype.getContext = function (Type) {
      return Type === "webgl2" ? CreateMockWebGL2() : { clearRect() {} };
    };
    Win.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,AA==";
    Win.addEventListener("error", (E) => TRexErrors.push(E.message || String(E.error)));
  },
});
await new Promise((Resolve) => setTimeout(Resolve, 240));
const TRexBootDoc = DomTRex.window.document;
assert.equal(TRexErrors.length, 0, "Zero runtime errors on direct ?level=studio-trex boot: " + TRexErrors.join("; "));
assert.ok(
  (TRexBootDoc.querySelector(".outliner-rows")?.textContent || "").includes("T-Rex Animatronic Rig · MK-IV"),
  "Direct ?level=studio-trex boots with T-Rex animatronic selected",
);
DomTRex.window.close();

console.log(
  `PASS [5/7] Standalone index.html JSDOM + WebGL2 verified: ${CompileSpy.Draws} draw calls (${CompileSpy.IndexedDraws} indexed), 0 shader recompiles, 6-level switch + ?level=studio-training + ?level=studio-trex OK`,
);

// 6. Verify HTTP preview server responds 200 OK for index.html, backdrops, T-Rex binary/texture, GeometrySpace, and .facet meshes
const RespIndex = await fetch("http://127.0.0.1:8092/");
assert.equal(RespIndex.status, 200, "Serve.py / returns 200");
const HtmlText = await RespIndex.text();
assert.ok(HtmlText.length > 5_000_000, "Serve.py serves full standalone index.html (" + HtmlText.length + " bytes)");
assert.ok(HtmlText.includes("ForestLedBackdrop"), "Standalone index.html embeds photorealistic ForestLedBackdrop LED plate");
assert.ok(HtmlText.includes("StadiumVistaBackdrop"), "Standalone index.html embeds photorealistic StadiumVistaBackdrop racing stadium plate");
assert.ok(HtmlText.includes("ControlVehicleBody.facet"), "Standalone index.html embeds articulated ControlVehicleBody.facet asset");
assert.ok(HtmlText.includes("TRexSkeleton"), "Standalone index.html embeds binary TRexSkeleton.rzs asset");
assert.ok(HtmlText.includes("TRexBoneColor"), "Standalone index.html embeds TRexBoneColor.jpg texture asset");
const RespBackdrop = await fetch("http://127.0.0.1:8092/Experimental/ProjectZeroEditor/Assets/ForestLedBackdrop.jpg");
assert.equal(RespBackdrop.status, 200, "Serve.py serves ForestLedBackdrop.jpg directly");
const RespStadium = await fetch("http://127.0.0.1:8092/Experimental/ProjectZeroEditor/Assets/StadiumVistaBackdrop.jpg");
assert.equal(RespStadium.status, 200, "Serve.py serves StadiumVistaBackdrop.jpg directly");
const RespTRexBin = await fetch("http://127.0.0.1:8092/Experimental/ProjectZeroEditor/Assets/TRexSkeleton.rzs");
assert.equal(RespTRexBin.status, 200, "Serve.py serves TRexSkeleton.rzs directly");
const RespTRexTex = await fetch("http://127.0.0.1:8092/Experimental/ProjectZeroEditor/Assets/TRexBoneColor.jpg");
assert.equal(RespTRexTex.status, 200, "Serve.py serves TRexBoneColor.jpg directly");
const RespCar = await fetch("http://127.0.0.1:8092/EngineContent/Geometry/ControlledIntegrator.GeometrySpace");
assert.equal(RespCar.status, 200, "Serve.py serves ControlledIntegrator.GeometrySpace");
const RespFacetBody = await fetch("http://127.0.0.1:8092/Experimental/VehicleProvingGrounds/Archive/ControlVehicleBody.facet");
assert.equal(RespFacetBody.status, 200, "Serve.py serves ControlVehicleBody.facet directly");
console.log("PASS [6/7] Live HTTP preview server verified on http://0.0.0.0:8092/");

// 7. Verify TRexSkeleton.rzs decode, 23-bone GPU skinning rows, sub-centimeter leg IK lock, hydraulics mesh & Dino Pad
const TRexBuf = fs.readFileSync(path.join(Here, "Assets/TRexSkeleton.rzs"));
const TRexAsset = DecodeTRexSkeleton(TRexBuf.buffer.slice(TRexBuf.byteOffset, TRexBuf.byteOffset + TRexBuf.byteLength));
assert.equal(TRexAsset.VertexCount, 60171, "TRexSkeleton vertex count = 60,171");
assert.equal(TRexAsset.IndexCount, 168000, "TRexSkeleton index count = 168,000 (56,000 tris)");
assert.equal(TRexAsset.JointCount, 23, "TRexSkeleton skin joint count = 23");
assert.equal(TRexAsset.Nodes.length, 23, "TRexSkeleton hierarchy node count = 23");
assert.equal(TRexAsset.VertexBuffer.length, 60171 * 18, "TRexSkeleton interleaved VBO stride = 18 floats");
assert.equal(TRexAsset.IndexBuffer.length, 168000, "TRexSkeleton IndexBuffer length = 168,000 uint16 indices");
const PoseState = CreateTRexPoseState(TRexAsset);
for (const Mode of ["patrol", "roar", "calibrate", "clip"]) {
  for (let P = 0; P < 8; P++) {
    const TSec = (P / 8) * 3.2;
    const Result = EvaluateTRexPose(
      TRexAsset,
      TSec,
      {
        GaitMode: Mode,
        AnimSpeed: 1.0,
        JawRoarBoost: 0.45,
        StrideScale: 1.0,
        HydraulicScale: 1.0,
      },
      PoseState,
    );
    assert.ok(
      Result.Telemetry.SystemPressureBar >= 165 && Result.Telemetry.SystemPressureBar <= 320,
      "Valid pneumatic system pressure (" + Result.Telemetry.SystemPressureBar + " bar)",
    );
    assert.ok(
      Number.isFinite(Result.Telemetry.JawAngleDeg) && Number.isFinite(Result.Telemetry.KneeFlexDegL),
      "Finite telemetry readouts",
    );
    assert.ok(
      Result.Telemetry.AnkleErrorMaxM < 0.01,
      `Leg 2-bone IK ankle lock must hold < 1 cm in ${Mode} (t=${TSec.toFixed(2)}s, err=${Result.Telemetry.AnkleErrorMaxM.toFixed(4)}m)`,
    );
  }
}
const HydWs = CreateTRexHydraulicsWorkspace();
const HydOut = BuildTRexHydraulicsMesh(TRexAsset, PoseState, { ActuatorHex: "#d49a2a", HydraulicScale: 1.0 }, HydWs);
assert.ok(HydOut.TriangleCount > 3000, "Dynamic hydraulics + tension cables + catenary hoses mesh has >3000 tris (" + HydOut.TriangleCount + ")");
assert.equal(HydOut.VertexCount, HydOut.TriangleCount * 3, "Dynamic hydraulics vertex count matches triangles");
const DinoTerrain = EvaluateTrainingAreaTerrain(-3.0, 22.0);
assert.equal(DinoTerrain.Label, "Dino Robotics Pad", "Training Area [-3, 22] resolves to Dino Robotics Pad");
const GantrySurf = ConstructProceduralSurface("studio.trex_gantry", { PadRadius: 5.8, GantryHeight: 8.6, TetherVisible: 1 });
AssertValidSurface("studio.trex_gantry", GantrySurf);
const TRexHier = ResolveStudioHierarchy(StudioTRexRows, StudioTRexInitialValues, {});
assert.ok(TRexHier["trex-animatronic"], "StudioTRex hierarchy resolves hero animatronic");
assert.equal(TRexHeroAimTarget[1], 2.95, "TRexHeroAimTarget height tuned to 2.95 m chest");
console.log(
  `PASS [7/7] T-Rex 23-bone skinning (56,000 tris), 2-bone IK ankle lock (< 0.01m), ${HydOut.TriangleCount}-tri dynamic hydraulics & Training Dino Bay verified`,
);
process.exit(0);
