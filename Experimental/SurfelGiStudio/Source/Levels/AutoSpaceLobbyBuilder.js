/*====================================================================================================================================
                                                        AUTOSPACELOBBYBUILDER.JS
====================================================================================================================================*/
// Exact 1:1 WebGPU scene assembly for the 3 AutoSpace Studio Demonstration Lobbies from Frontier- (arena/1552dd30-frontier):
//   0: "Lobby 1: Cyclorama Studio"
//   1: "Lobby 2: Forest Soundstage"
//   2: "Lobby 3: Racing Pit Garage"

import {
  StudioMaterialCode,
  MaterialFlag,
  StudioMaterialRegister,
  BlackbodyKelvinToLinearRgb,
  SrgbHexToLinearRgb,
} from "./StudioMaterialPalette.js";
import {
  buildCarrierOceanSurface,
  buildCarrierWarshipHullSurface,
  buildCarrierDeckAndTrackSurface,
  buildCarrierIslandAndRiggingSurface,
  clampCarrierDeckDrivePosition,
} from "../Geometry/CarrierTrackArenaBuilder.js";
import {
  computeHtmlAimAngles,
  computeTripodMountHeight,
  buildCycloramaSurface,
  buildTiledFloorSurface,
  buildCeilingTrussSurface,
  buildTripodSurface,
  buildCinemaCameraSurface,
  buildLightFixtureSurface,
  buildWorkstationSurface,
  buildForestBackdropSurface,
  buildStudioFanSurface,
  buildGarageShellSurface,
  buildCarLiftSurface,
  buildGaragePropsSurface,
  buildGarageCablesSurface,
  buildRaceTrackSurface,
  mergeLocalMeshes,
  buildBurnishedConcreteFloorSurface,
  buildStagePadCycloramaSurface,
  buildArchitecturalSilkLightboxSurface,
  buildBounceBoardFloodRigSurface,
  buildArriHmiStandSurface,
  buildCornerCycloramaSurface,
  buildIndustrialHvacCeilingSurface,
  buildChamferedOverheadSoftboxSurface,
  buildEditorialHairpinDeskSurface,
} from "../Geometry/StudioProceduralSurface.js";
import {
  LuminaireCategory,
  makeAimedAreaQuadLight,
  makeAimedPhotometricLight,
  makeLinearTubeLight,
  makeDirectionalSunLight,
} from "../Lighting/EmissiveLightHierarchy.js";
import { IesProfileId } from "../Lighting/PhotometricCatalog.js";

const DegToRad = Math.PI / 180.0;

function scaleRgb(c, s) {
  return [c[0] * s, c[1] * s, c[2] * s];
}

function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function normalize3(v, fb = [0, -1, 0]) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-7 ? [v[0] / l, v[1] / l, v[2] / l] : fb;
}

function rotateYaw3(localPt, scale, yawRad) {
  const c = Math.cos(yawRad), s = Math.sin(yawRad);
  const x = localPt[0] * scale;
  const y = localPt[1] * scale;
  const z = localPt[2] * scale;
  return [x * c + z * s, y, -x * s + z * c];
}

/**
 * Computes yawRad so a StudioKit .glb prop (+X forward optical/lens axis) aims horizontally from `fromPos` toward `toTarget`.
 */
function aimStudioKitYawRad(fromPos, toTarget) {
  const dx = toTarget[0] - fromPos[0];
  const dz = toTarget[2] - fromPos[2];
  return Math.atan2(-dz, dx);
}

const STUDIO_KIT_RIGS = Object.freeze({
  FresnelSpot: { rigKey: "FresnelSpotLight", file: "FresnelSpotLight.glb" },
  CobMonolightFresnel: { rigKey: "CobMonolightFresnel", file: "CobMonolightFresnel.glb" },
  EllipsoidalSpot: { rigKey: "EllipsoidalProfileSpot", file: "EllipsoidalProfileSpot.glb" },
  LedPanel: { rigKey: "LedPanelLight", file: "LedPanelLight.glb" },
  ParabolicSoftbox: { rigKey: "ParabolicSoftbox", file: "ParabolicSoftbox.glb" },
  RectangularSoftbox: { rigKey: "RectangularSoftbox", file: "RectangularSoftbox.glb" },
  SlimSoftbox: { rigKey: "SlimSoftbox", file: "SlimSoftbox.glb" },
  StripSoftbox: { rigKey: "StripSoftbox", file: "StripSoftbox.glb" },
  RoundReflector: { rigKey: "RoundReflector", file: "RoundReflector.glb" },
  TwinHeadWorkLight: { rigKey: "TwinHeadWorkLight", file: "TwinHeadWorkLight.glb" },
  VideoVillageCart: { rigKey: "VideoVillageCart", file: "VideoVillageCart.glb" },
  LargeDrumSetFan: { rigKey: "LargeDrumSetFan", file: "LargeDrumSetFan.glb" },
  PedestalSetFan: { rigKey: "PedestalSetFan", file: "PedestalSetFan.glb" },
  FloorTurboFan: { rigKey: "FloorTurboFan", file: "FloorTurboFan.glb" },
  TwoPostVehicleLift: { rigKey: "TwoPostVehicleLift", file: "TwoPostVehicleLift.glb" },
  Workbench: { rigKey: "Workbench", file: "Workbench.glb" },
  RollingToolCabinet: { rigKey: "RollingToolCabinet", file: "RollingToolCabinet.glb" },
  TyreCarouselRack: { rigKey: "TyreCarouselRack", file: "TyreCarouselRack.glb" },
  HydraulicFloorJack: { rigKey: "HydraulicFloorJack", file: "HydraulicFloorJack.glb" },
  GasCylinderTrolley: { rigKey: "GasCylinderTrolley", file: "GasCylinderTrolley.glb" },
  NavalTillyCrane: { rigKey: "CircularRotatorCrane", file: "CircularRotatorCrane.glb" },
  NavalManifoldSkid: { rigKey: "IndustrialManifoldSkid", file: "IndustrialManifoldSkid.glb" },
  RacingPylon: { rigKey: "RacingPylon", file: "RacingPylon.glb" },
  WarningCone: { rigKey: "WarningCone", file: "WarningCone.glb" },
  TripodProductionCamera: {
    rigKey: "Tripod_ProductionCinemaCamera",
    parts: [
      { file: "CameraTripod.glb", offset: [0.0, 0.0, 0.0], yawDeg: 0.0 },
      { file: "ProductionCinemaCamera.glb", offset: [0.0, 1.415, 0.0], yawDeg: 0.0 },
    ],
  },
  TripodMediumFormatCamera: {
    rigKey: "Tripod_MediumFormatStudioCamera",
    parts: [
      { file: "BallHeadTravelTripod.glb", offset: [0.0, 0.0, 0.0], yawDeg: 0.0 },
      { file: "MediumFormatStudioCamera.glb", offset: [0.0, 1.475, 0.0], yawDeg: 0.0 },
    ],
  },
  TripodMirrorlessCamera: {
    rigKey: "Tripod_MirrorlessHybridCamera",
    parts: [
      { file: "CameraTripod.glb", offset: [0.0, 0.0, 0.0], yawDeg: 0.0 },
      { file: "MirrorlessHybridCamera.glb", offset: [0.0, 1.415, 0.0], yawDeg: 0.0 },
    ],
  },
  SliderCompactCinemaCamera: {
    rigKey: "Slider_CompactCinemaCamera",
    parts: [
      { file: "CameraSliderTrack.glb", offset: [0.0, 0.0, 0.0], yawDeg: 90.0 },
      { file: "CompactCinemaCamera.glb", offset: [0.0, 0.566, 0.419], yawDeg: 0.0 },
    ],
  },
  SlalomGatePylons: {
    rigKey: "Carrier_SlalomGatePylons",
    parts: [
      { file: "RacingPylon.glb", offset: [0.0, 0.0, -1.65], yawDeg: 0.0 },
      { file: "DrivingCone.glb", offset: [0.0, 0.0, -1.15], yawDeg: 18.0 },
      { file: "RacingPylon.glb", offset: [0.0, 0.0,  1.65], yawDeg: 0.0 },
      { file: "DrivingCone.glb", offset: [0.0, 0.0,  1.15], yawDeg: -18.0 },
    ],
  },
  CStandCutterFlag: {
    rigKey: "CStand_SolidFlag",
    parts: [
      { file: "CStandGripArm.glb", offset: [0.0, 0.0, 0.0], yawDeg: 0.0 },
      { file: "SolidFlag.glb", offset: [0.96, 1.24, 0.0], yawDeg: 90.0 },
      { file: "SandBag.glb", offset: [-0.22, 0.02, 0.14], yawDeg: 28.0 },
    ],
  },
  GripAppleBoxPack: {
    rigKey: "Grip_AppleBox_SandBag_CableCoil",
    parts: [
      { file: "AppleBox.glb", offset: [0.0, 0.0, 0.0], yawDeg: 0.0 },
      { file: "AppleBox.glb", offset: [0.02, 0.202, 0.01], yawDeg: 14.0 },
      { file: "SandBag.glb", offset: [0.42, 0.0, -0.18], yawDeg: -22.0 },
      { file: "CableCoil.glb", offset: [-0.46, 0.0, 0.24], yawDeg: 18.0 },
    ],
  },
  TwinTrussRiggingBar: {
    rigKey: "Twin_LightingTruss_Span",
    parts: [
      { file: "LightingTruss.glb", offset: [-1.57, 0.0, -1.35], yawDeg: 0.0 },
      { file: "LightingTruss.glb", offset: [1.57, 0.0, -1.35], yawDeg: 0.0 },
      { file: "LightingTruss.glb", offset: [-1.57, 0.0, 1.35], yawDeg: 0.0 },
      { file: "LightingTruss.glb", offset: [1.57, 0.0, 1.35], yawDeg: 0.0 },
    ],
  },
  ForecourtCableSandbag: {
    rigKey: "Forecourt_CableCoil_SandBag",
    parts: [
      { file: "CableCoil.glb", offset: [-0.28, 0.0, 0.0], yawDeg: 10.0 },
      { file: "SandBag.glb", offset: [0.28, 0.0, 0.06], yawDeg: -16.0 },
    ],
  },
});

/**
 * Appends automotive emissive lamps (ECE Low-Beam headlamps + Linear DRL strips + Ruby Tail linear bars)
 * transformed from vehicle local lampSockets (`headLeft, headRight, tailLeft, tailRight`) into world space.
 */
export function buildVehicleOpticLuminaires(vehicleSpec, vehicleIdx, lampSockets) {
  const out = [];
  if (!vehicleSpec.lampsActive) return out;

  const { translation: T, yawRad, scale } = vehicleSpec;
  const fwd = rotateYaw3([1, 0, 0], 1.0, yawRad);
  const right = rotateYaw3([0, 0, 1], 1.0, yawRad);
  const worldPt = (lp) => add3(T, rotateYaw3(lp, scale, yawRad));

  const hlLeft  = worldPt(lampSockets.headLeft);
  const hlRight = worldPt(lampSockets.headRight);
  const tlLeft  = worldPt(lampSockets.tailLeft);
  const tlRight = worldPt(lampSockets.tailRight);

  const aimDist = 8.5;
  const dropY = -0.34;
  const hlColor = scaleRgb(BlackbodyKelvinToLinearRgb(6000.0), 32.0);

  out.push(
    makeAimedPhotometricLight({
      id: `veh_${vehicleIdx}_hl_l`,
      name: `${vehicleSpec.name} · Left ECE Headlamp`,
      group: "vehicle",
      position: add3(hlLeft, scaleRgb(fwd, 0.08)),
      aimTarget: [hlLeft[0] + fwd[0] * aimDist, hlLeft[1] + dropY, hlLeft[2] + fwd[2] * aimDist],
      intensityRgb: hlColor,
      range: 20.0,
      lensRadius: 0.075,
      profileId: IesProfileId.LowBeamHeadlamp,
    }),
    makeAimedPhotometricLight({
      id: `veh_${vehicleIdx}_hl_r`,
      name: `${vehicleSpec.name} · Right ECE Headlamp`,
      group: "vehicle",
      position: add3(hlRight, scaleRgb(fwd, 0.08)),
      aimTarget: [hlRight[0] + fwd[0] * aimDist, hlRight[1] + dropY, hlRight[2] + fwd[2] * aimDist],
      intensityRgb: hlColor,
      range: 20.0,
      lensRadius: 0.075,
      profileId: IesProfileId.LowBeamHeadlamp,
    })
  );

  // Crisp LED DRL linear signature bars
  const drlHalf = scaleRgb(right, 0.13);
  const drlRad = scaleRgb(BlackbodyKelvinToLinearRgb(6400.0), 16.0);
  out.push(
    makeLinearTubeLight({
      id: `veh_${vehicleIdx}_drl_l`,
      name: `${vehicleSpec.name} · Left DRL Bar`,
      group: "vehicle",
      pointA: add3(add3(hlLeft, scaleRgb(fwd, 0.07)), scaleRgb(drlHalf, -1.0)),
      pointB: add3(add3(hlLeft, scaleRgb(fwd, 0.07)), drlHalf),
      emitNormal: fwd,
      tubeRadius: 0.022,
      range: 8.5,
      radiance: drlRad,
    }),
    makeLinearTubeLight({
      id: `veh_${vehicleIdx}_drl_r`,
      name: `${vehicleSpec.name} · Right DRL Bar`,
      group: "vehicle",
      pointA: add3(add3(hlRight, scaleRgb(fwd, 0.07)), scaleRgb(drlHalf, -1.0)),
      pointB: add3(add3(hlRight, scaleRgb(fwd, 0.07)), drlHalf),
      emitNormal: fwd,
      tubeRadius: 0.022,
      range: 8.5,
      radiance: drlRad,
    })
  );

  // Ruby LED rear light bars casting deep crimson emissive floor & wall GI + shadows
  const bwd = [-fwd[0], -fwd[1], -fwd[2]];
  const tailHalf = scaleRgb(right, 0.21);
  const rubyRadiance = [30.0, 1.10, 0.52];
  out.push(
    makeLinearTubeLight({
      id: `veh_${vehicleIdx}_tail_l`,
      name: `${vehicleSpec.name} · Left Ruby Tail Bar`,
      group: "vehicle",
      pointA: add3(add3(tlLeft, scaleRgb(bwd, 0.07)), scaleRgb(tailHalf, -1.0)),
      pointB: add3(add3(tlLeft, scaleRgb(bwd, 0.07)), tailHalf),
      emitNormal: bwd,
      tubeRadius: 0.028,
      range: 9.5,
      radiance: rubyRadiance,
    }),
    makeLinearTubeLight({
      id: `veh_${vehicleIdx}_tail_r`,
      name: `${vehicleSpec.name} · Right Ruby Tail Bar`,
      group: "vehicle",
      pointA: add3(add3(tlRight, scaleRgb(bwd, 0.07)), scaleRgb(tailHalf, -1.0)),
      pointB: add3(add3(tlRight, scaleRgb(bwd, 0.07)), tailHalf),
      emitNormal: bwd,
      tubeRadius: 0.028,
      range: 9.5,
      radiance: rubyRadiance,
    })
  );

  return out;
}

/**
 * Merges individual StudioMeshBuilder outputs while recording per-triangle shadow flags and semantic object ranges
 * so WorldSurfelCompiler enforces minimum surfel quotas on every thin object!
 */
function createTaggedSceneBuilder() {
  const chunks = [];
  const objectRanges = [];
  let runningTriCount = 0;

  const addMesh = (name, category, castShadows, mesh, includeInSurfels = true) => {
    if (!mesh || mesh.triangleCount <= 0) return;
    const startTri = runningTriCount;
    const triCount = mesh.triangleCount;
    runningTriCount += triCount;
    chunks.push({ mesh, castShadows: castShadows ? 1 : 0 });
    if (includeInSurfels) {
      objectRanges.push({
        name,
        category,
        castShadows: !!castShadows,
        startTri,
        triCount,
      });
    }
  };

  const finalize = () => {
    const positions = new Float32Array(runningTriCount * 9);
    const normals = new Float32Array(runningTriCount * 9);
    const materialSlots = new Uint16Array(runningTriCount);
    const castShadowsFlags = new Uint8Array(runningTriCount);

    let cursor = 0;
    for (const { mesh, castShadows } of chunks) {
      const tc = mesh.triangleCount;
      positions.set(mesh.positions, cursor * 9);
      normals.set(mesh.normals, cursor * 9);
      materialSlots.set(mesh.materialSlots, cursor);
      castShadowsFlags.fill(castShadows, cursor, cursor + tc);
      cursor += tc;
    }

    return {
      staticMesh: {
        triangleCount: runningTriCount,
        positions,
        normals,
        materialSlots,
      },
      staticCastShadows: castShadowsFlags,
      objectRanges,
    };
  };

  return { addMesh, finalize };
}

/*------------------------------------------------------------------------------------------------------------------------------------
  LOBBY 1: CYCLORAMA STUDIO (Exact 1:1 port of Lobby1CycloramaLevel.cpp)
------------------------------------------------------------------------------------------------------------------------------------*/
export function buildLobby1Cyclorama(lampSockets) {
  const materials = new StudioMaterialRegister();
  const builder = createTaggedSceneBuilder();
  const heroAim = [0.0, 0.88, -0.15];

  // 1. Studio Architecture
  builder.addMesh(
    "Cyclorama Infinity Cove",
    "architecture",
    true,
    buildCycloramaSurface({ coveWidth: 18.0, floorDepth: 13.5, wallHeight: 7.0, coveRadius: 2.2 }, {}, [0.0, 0.0, -0.8])
  );
  builder.addMesh(
    "Glossy Tiled Studio Floor",
    "architecture",
    false,
    buildTiledFloorSurface({ floorWidth: 48.0, floorDepth: 40.0, tilePitch: 1.5, checkerTiles: true }, {}, [0.0, 0.0, 0.0])
  );
  builder.addMesh(
    "Ribbed Ceiling & Truss",
    "rigging",
    true,
    buildCeilingTrussSurface({ spanWidth: 34.0, spanDepth: 28.0, ceilingHeight: 7.25, ribCount: 16, trussGrid: true }, {}, [0.0, 0.0, -0.5])
  );

  // 2. StudioKit Lighting Rigs, Camera Rigs & Video Village (All Gizmo-Movable!)
  const luminaires = [];
  const overheadSilkMesh = buildLightFixtureSurface(
    { fixtureStyle: "Overhead Softbox", apertureWidth: 7.2, apertureHeight: 4.0, housingDepth: 0.30 },
    {},
    [0.0, 0.0, 0.0]
  );

  // Outer-bay studio downlights so Left/Right companion cars on outer glossy slate also cast crisp shadows + GI
  luminaires.push(
    makeAimedAreaQuadLight({
      id: "l1_left_bay_panel",
      name: "Outer Left Bay Overhead Diffuser",
      group: "emissive",
      center: [-12.0, 6.65, 4.6],
      aimTarget: [-12.2, 0.4, 4.8],
      width: 3.8,
      height: 2.2,
      radiance: [3.2, 3.4, 3.7],
    }),
    makeAimedAreaQuadLight({
      id: "l1_right_bay_panel",
      name: "Outer Right Bay Overhead Diffuser",
      group: "emissive",
      center: [12.0, 6.65, 4.6],
      aimTarget: [12.2, 0.4, 4.8],
      width: 3.8,
      height: 2.2,
      radiance: [3.2, 3.4, 3.7],
    })
  );

  const movableProps = [
    {
      id: "c1_overhead_softbox",
      name: "Overhead Softbox & StudioKit Truss (7.2×4.0m)",
      category: "softbox",
      castShadows: false,
      translation: [0.0, 4.22, -0.25],
      yawRad: 0.0,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.15, 0.0],
      extraMesh: overheadSilkMesh,
      studioKitRig: STUDIO_KIT_RIGS.TwinTrussRiggingBar,
      kitOffset: [0.0, 0.34, 0.0],
      attachedLights: [
        {
          id: "l1_overhead_softbox",
          name: "Overhead Softbox Area Light (7.2×4.0m)",
          group: "studio",
          kind: "areaDown",
          localPos: [0.0, -0.22, 0.0],
          width: 7.2,
          depth: 4.0,
          range: 20.0,
          radiance: [3.25, 3.42, 3.70],
          twoSided: false,
        },
      ],
    },
    {
      id: "c1_key_fresnel",
      name: "StudioKit 2kW Fresnel Spot Light",
      category: "fixture",
      castShadows: true,
      translation: [-3.65, 0.0, 1.55],
      yawRad: aimStudioKitYawRad([-3.65, 0.0, 1.55], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.FresnelSpot,
      attachedLights: [
        {
          id: "l1_key_fresnel",
          name: "Key Fresnel IES Light (5400K)",
          group: "studio",
          kind: "iesAimed",
          localPos: [0.58, 1.54, 0.0],
          localTarget: [4.50, 0.88, 0.0],
          iesProfileId: IesProfileId.StudioFresnel,
          sourceRadius: 0.16,
          range: 22.0,
          intensity: [64.0, 59.0, 52.0],
        },
      ],
    },
    {
      id: "c1_parabolic_fill",
      name: "StudioKit Deep Parabolic Softbox",
      category: "fixture",
      castShadows: true,
      translation: [3.45, 0.0, 1.85],
      yawRad: aimStudioKitYawRad([3.45, 0.0, 1.85], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.ParabolicSoftbox,
      attachedLights: [
        {
          id: "l1_umbrella_fill",
          name: "Parabolic Softbox Area Light (5800K)",
          group: "studio",
          kind: "areaAimed",
          localPos: [0.90, 1.54, 0.0],
          localTarget: [4.40, 0.88, 0.0],
          width: 1.35,
          height: 1.35,
          range: 18.0,
          radiance: [4.8, 5.15, 5.75],
        },
      ],
    },
    {
      id: "c1_rim_led",
      name: "StudioKit Barn-Door Bi-Color LED Panel",
      category: "fixture",
      castShadows: true,
      translation: [-4.35, 0.0, -2.65],
      yawRad: aimStudioKitYawRad([-4.35, 0.0, -2.65], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.LedPanel,
      attachedLights: [
        {
          id: "l1_rim_led",
          name: "Rim LED Area Light (6300K)",
          group: "emissive",
          kind: "areaAimed",
          localPos: [0.54, 1.54, 0.0],
          localTarget: [5.10, 0.88, 0.0],
          width: 1.05,
          height: 0.68,
          range: 18.0,
          radiance: [8.2, 9.4, 11.4],
        },
      ],
    },
    {
      id: "c1_accent_strip",
      name: "StudioKit Strip Softbox Rim Strobe",
      category: "fixture",
      castShadows: true,
      translation: [4.55, 0.0, -2.40],
      yawRad: aimStudioKitYawRad([4.55, 0.0, -2.40], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.StripSoftbox,
      attachedLights: [
        {
          id: "l1_accent_strobe",
          name: "Accent Strip Strobe IES Light (5600K)",
          group: "studio",
          kind: "iesAimed",
          localPos: [0.74, 1.52, 0.0],
          localTarget: [5.10, 0.88, 0.0],
          iesProfileId: IesProfileId.FocusedSunStrobe,
          sourceRadius: 0.18,
          range: 22.0,
          intensity: [48.0, 50.0, 56.0],
        },
      ],
    },
    {
      id: "c1_cinema_cam_a",
      name: "StudioKit Production Cinema Camera & Tripod",
      category: "tripod",
      castShadows: true,
      translation: [-3.25, 0.0, 5.75],
      yawRad: aimStudioKitYawRad([-3.25, 0.0, 5.75], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodProductionCamera,
      attachedLights: [],
    },
    {
      id: "c1_medium_format_b",
      name: "StudioKit Medium-Format Camera & Tripod",
      category: "tripod",
      castShadows: true,
      translation: [2.55, 0.0, 5.65],
      yawRad: aimStudioKitYawRad([2.55, 0.0, 5.65], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodMediumFormatCamera,
      attachedLights: [],
    },
    {
      id: "c1_video_village",
      name: "StudioKit Video Village Monitor Cart",
      category: "workstation",
      castShadows: true,
      translation: [5.90, 0.0, 6.45],
      yawRad: aimStudioKitYawRad([5.90, 0.0, 6.45], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.95, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.VideoVillageCart,
      attachedLights: [
        {
          id: "l1_tether_lcd",
          name: "Video Village 24-Inch Monitor Glow",
          group: "emissive",
          kind: "areaAimed",
          localPos: [-0.42, 1.42, 0.0],
          localTarget: [-1.60, 1.32, 0.0],
          width: 0.52,
          height: 0.32,
          range: 4.5,
          radiance: [2.2, 3.8, 6.4],
        },
      ],
    },
    {
      id: "c1_grip_pack",
      name: "StudioKit Apple-Boxes, Sandbag & Cable Coil",
      category: "prop",
      castShadows: true,
      translation: [-5.65, 0.0, 5.85],
      yawRad: 24.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.GripAppleBoxPack,
      attachedLights: [],
    },
    {
      id: "c1_slider_cam_c",
      name: "StudioKit Motorized Slider & Compact Cinema Camera",
      category: "tripod",
      castShadows: true,
      translation: [-0.25, 0.0, 6.45],
      yawRad: aimStudioKitYawRad([-0.25, 0.0, 6.45], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.58, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.SliderCompactCinemaCamera,
      attachedLights: [],
    },
    {
      id: "c1_cstand_cutter",
      name: "StudioKit C-Stand Solid Negative-Fill Flag",
      category: "prop",
      castShadows: true,
      translation: [-5.95, 0.0, 2.25],
      yawRad: aimStudioKitYawRad([-5.95, 0.0, 2.25], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.CStandCutterFlag,
      attachedLights: [],
    },
    {
      id: "c1_round_reflector",
      name: "StudioKit Silver Bounce Disc Stand",
      category: "prop",
      castShadows: true,
      translation: [5.85, 0.0, 2.35],
      yawRad: aimStudioKitYawRad([5.85, 0.0, 2.35], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.RoundReflector,
      attachedLights: [],
    },
  ];

  // 5. Vehicles (Exact 3 vehicles from Lobby1CycloramaLevel.cpp)
  const heroBrake = materials.registerCaliperPaint("HeroCrimsonCaliper", SrgbHexToLinearRgb(0xb81d24));
  const goldBrake = materials.registerCaliperPaint("GoldCaliper", SrgbHexToLinearRgb(0xd49b24));
  const vehicles = [
    {
      name: "Hero Coupe · Cyclorama (Obsidian Gloss)",
      isVehicle: true,
      translation: [0.0, 0.026, -0.15],
      yawRad: -16.0 * DegToRad,
      scale: 0.76,
      bodyPaintSlot: materials.registerVehiclePaint("ObsidianGloss", SrgbHexToLinearRgb(0x111319), 0.84, 0.13),
      caliperSlot: heroBrake,
      lampsActive: true,
      driveable: true,
    },
    {
      name: "Alpine GT · Outer Left Bay",
      isVehicle: true,
      translation: [-12.2, 0.0, 4.8],
      yawRad: -24.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: materials.registerVehiclePaint("AlpineGT3White", SrgbHexToLinearRgb(0xeceff3), 0.18, 0.16),
      caliperSlot: heroBrake,
      lampsActive: true,
      driveable: false,
    },
    {
      name: "Liquid Tourer · Outer Right Bay",
      isVehicle: true,
      translation: [12.2, 0.0, 4.8],
      yawRad: -156.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: materials.registerVehiclePaint("LiquidTitanium", SrgbHexToLinearRgb(0x9ca5b4), 0.92, 0.18),
      caliperSlot: goldBrake,
      lampsActive: true,
      driveable: false,
    },
  ];

  vehicles.forEach((v, idx) => {
    luminaires.push(...buildVehicleOpticLuminaires(v, idx, lampSockets));
  });

  const built = builder.finalize();
  return {
    id: 0,
    title: "Classic 1: Cyclorama Studio",
    subtitle: "Seamless White Infinity Cove, 7.2×4.0m Truss Softbox, 3 Camera Rigs, 12 Studio Props & 3 Clearcoat GT Cars",
    worldBounds: { min: [-24.0, -0.4, -18.0], max: [24.0, 7.6, 18.0] },
    skyAmbientTop: [0.045, 0.050, 0.060],
    skyAmbientGround: [0.018, 0.020, 0.024],
    dustMotes: false,
    exposureEv: 0.18,
    materials,
    ...built,
    movableProps,
    vehicles,
    luminaires,
    cameraPresets: [
      { name: "Hero 3/4 · Cyclorama", position: [5.75, 1.62, 6.45], target: [0.0, 0.88, -0.15], fovDeg: 36 },
      { name: "Stand Legs & Emissive Softbox Shadows", position: [-4.85, 1.48, 5.35], target: [0.15, 0.78, -0.25], fovDeg: 40 },
      { name: "Multi-Camera Crew Line & Video Village", position: [1.25, 1.68, 9.85], target: [0.0, 0.92, 0.25], fovDeg: 42 },
      { name: "Low Motorized Slider Camera POV", position: [-0.25, 0.82, 5.65], target: [0.0, 0.76, -0.15], fovDeg: 36 },
      { name: "Wide Studio Cove, Truss & 3 GT Cars", position: [8.85, 3.10, 10.60], target: [-0.25, 1.25, -0.35], fovDeg: 44 },
      { name: "Ruby Taillights & Rim Panel GI", position: [-4.15, 1.18, -4.35], target: [0.05, 0.72, -0.15], fovDeg: 40 },
    ],
  };
}

/*------------------------------------------------------------------------------------------------------------------------------------
  LOBBY 2: FOREST SOUNDSTAGE (Exact 1:1 port of Lobby2ForestStageLevel.cpp)
------------------------------------------------------------------------------------------------------------------------------------*/
export function buildLobby2ForestStage(lampSockets) {
  const materials = new StudioMaterialRegister();
  const builder = createTaggedSceneBuilder();
  const heroAim = [0.0, 1.10, -0.35];

  // 1. Forest Soundstage Set (Backlit LED Volume + V-Flags, Concrete Floor, Ceiling Truss)
  builder.addMesh(
    "Forest LED Backdrop & V-Flags",
    "emissive_architecture",
    true,
    buildForestBackdropSurface({ screenWidth: 12.4, screenHeight: 6.2, prosceniumWidth: 20.5, wallHeight: 7.25 }, {}, [0.0, 0.0, -5.65])
  );
  builder.addMesh(
    "Studio Concrete Floor",
    "architecture",
    false,
    buildTiledFloorSurface({ floorWidth: 46.0, floorDepth: 40.0, tilePitch: 1.8, checkerTiles: true }, {}, [0.0, 0.0, 1.5])
  );
  builder.addMesh(
    "Ribbed Ceiling & Truss",
    "rigging",
    true,
    buildCeilingTrussSurface({ spanWidth: 26.0, spanDepth: 22.0, ceilingHeight: 7.25, ribCount: 14, trussGrid: true }, {}, [0.0, 0.0, -0.8])
  );

  // 2. Emissive Forest LED Volume Panels + Gizmo-Movable StudioKit Set Fans, Rigs & Video Village
  const luminaires = [
    // Backlit 12.4m x 6.2m Forest LED Volume Screen at Z = -5.63m (3 contiguous emerald/canopy panels casting huge green emissive shadows!)
    makeAimedAreaQuadLight({
      id: "l2_forest_led_center",
      name: "Forest LED Volume · Center Glade",
      group: "emissive",
      center: [0.0, 3.18, -5.58],
      aimTarget: [0.0, 2.20, 2.0],
      width: 4.4,
      height: 6.0,
      radiance: [1.45, 4.95, 1.65],
    }),
    makeAimedAreaQuadLight({
      id: "l2_forest_led_left",
      name: "Forest LED Volume · Left Pine Canopy",
      group: "emissive",
      center: [-4.15, 3.18, -5.58],
      aimTarget: [-3.2, 2.10, 2.0],
      width: 3.9,
      height: 6.0,
      radiance: [0.72, 3.65, 1.20],
    }),
    makeAimedAreaQuadLight({
      id: "l2_forest_led_right",
      name: "Forest LED Volume · Right Moss Wall",
      group: "emissive",
      center: [4.15, 3.18, -5.58],
      aimTarget: [3.2, 2.10, 2.0],
      width: 3.9,
      height: 6.0,
      radiance: [0.92, 3.95, 1.30],
    }),
  ];

  const forestSoftboxMesh = buildLightFixtureSurface(
    { fixtureStyle: "Overhead Softbox", apertureWidth: 6.4, apertureHeight: 3.8, housingDepth: 0.30 },
    {},
    [0.0, 0.0, 0.0]
  );

  const movableProps = [
    {
      id: "c2_overhead_softbox",
      name: "Overhead Softbox & StudioKit Truss (6.4×3.8m)",
      category: "softbox",
      castShadows: false,
      translation: [0.0, 4.42, -0.45],
      yawRad: 0.0,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.15, 0.0],
      extraMesh: forestSoftboxMesh,
      studioKitRig: STUDIO_KIT_RIGS.TwinTrussRiggingBar,
      kitOffset: [0.0, 0.34, 0.0],
      attachedLights: [
        {
          id: "l2_overhead_softbox",
          name: "Overhead Softbox Area Light (6.4×3.8m)",
          group: "studio",
          kind: "areaDown",
          localPos: [0.0, -0.22, 0.0],
          width: 6.4,
          depth: 3.8,
          range: 20.0,
          radiance: [3.10, 3.35, 3.55],
        },
      ],
    },
    {
      id: "c2_drum_wind_fan",
      name: "StudioKit Large Drum Set Wind Machine",
      category: "prop",
      castShadows: true,
      translation: [-5.25, 0.0, 1.65],
      yawRad: aimStudioKitYawRad([-5.25, 0.0, 1.65], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.72, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.LargeDrumSetFan,
      attachedLights: [],
    },
    {
      id: "c2_pedestal_fan",
      name: "StudioKit Pedestal Set Wind Fan",
      category: "prop",
      castShadows: true,
      translation: [-3.95, 0.0, 3.15],
      yawRad: aimStudioKitYawRad([-3.95, 0.0, 3.15], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.05, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.PedestalSetFan,
      attachedLights: [],
    },
    {
      id: "c2_sun_fresnel",
      name: "StudioKit Warm Sun COB Fresnel",
      category: "fixture",
      castShadows: true,
      translation: [-4.75, 0.0, 1.45],
      yawRad: aimStudioKitYawRad([-4.75, 0.0, 1.45], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.CobMonolightFresnel,
      attachedLights: [
        {
          id: "l2_sun_fresnel",
          name: "Key Sun Fresnel IES Light (3450K)",
          group: "studio",
          kind: "iesAimed",
          localPos: [0.58, 1.56, 0.0],
          localTarget: [5.10, 1.10, 0.0],
          iesProfileId: IesProfileId.StudioFresnel,
          sourceRadius: 0.18,
          range: 24.0,
          intensity: [76.0, 56.0, 34.0],
        },
      ],
    },
    {
      id: "c2_parabolic_fill",
      name: "StudioKit Parabolic Fill Softbox",
      category: "fixture",
      castShadows: true,
      translation: [4.85, 0.0, 2.15],
      yawRad: aimStudioKitYawRad([4.85, 0.0, 2.15], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.ParabolicSoftbox,
      attachedLights: [
        {
          id: "l2_umbrella_fill",
          name: "Parabolic Bounce Area Light",
          group: "studio",
          kind: "areaAimed",
          localPos: [0.90, 1.54, 0.0],
          localTarget: [5.40, 1.10, 0.0],
          width: 1.45,
          height: 1.45,
          range: 20.0,
          radiance: [4.2, 4.65, 4.95],
        },
      ],
    },
    {
      id: "c2_canopy_rim_led",
      name: "StudioKit Canopy Edge Rim LED",
      category: "fixture",
      castShadows: true,
      translation: [-4.95, 0.0, -2.55],
      yawRad: aimStudioKitYawRad([-4.95, 0.0, -2.55], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.LedPanel,
      attachedLights: [
        {
          id: "l2_rim_led",
          name: "Canopy Edge Rim LED Light",
          group: "emissive",
          kind: "areaAimed",
          localPos: [0.54, 1.54, 0.0],
          localTarget: [5.40, 1.10, 0.0],
          width: 1.05,
          height: 0.62,
          range: 18.0,
          radiance: [6.8, 7.8, 9.2],
        },
      ],
    },
    {
      id: "c2_warm_backlight",
      name: "StudioKit Warm Sun-Rim Ellipsoidal Spot",
      category: "fixture",
      castShadows: true,
      translation: [5.05, 0.0, -2.25],
      yawRad: aimStudioKitYawRad([5.05, 0.0, -2.25], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.45, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.EllipsoidalSpot,
      attachedLights: [
        {
          id: "l2_accent_strobe",
          name: "Warm Sun-Rim Backlight IES (3250K)",
          group: "studio",
          kind: "iesAimed",
          localPos: [0.50, 1.62, 0.0],
          localTarget: [5.40, 1.10, 0.0],
          iesProfileId: IesProfileId.FocusedSunStrobe,
          sourceRadius: 0.18,
          range: 22.0,
          intensity: [62.0, 44.0, 26.5],
        },
      ],
    },
    {
      id: "c2_video_village",
      name: "StudioKit Video Village Monitor Cart",
      category: "workstation",
      castShadows: true,
      translation: [6.40, 0.0, 6.85],
      yawRad: aimStudioKitYawRad([6.40, 0.0, 6.85], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.95, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.VideoVillageCart,
      attachedLights: [],
    },
    {
      id: "c2_cinema_camera",
      name: "StudioKit Production Cinema Camera & Tripod",
      category: "tripod",
      castShadows: true,
      translation: [-2.85, 0.0, 6.35],
      yawRad: aimStudioKitYawRad([-2.85, 0.0, 6.35], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodProductionCamera,
      attachedLights: [],
    },
    {
      id: "c2_medium_format_cam",
      name: "StudioKit Medium-Format Camera & Tripod",
      category: "tripod",
      castShadows: true,
      translation: [2.75, 0.0, 6.45],
      yawRad: aimStudioKitYawRad([2.75, 0.0, 6.45], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodMediumFormatCamera,
      attachedLights: [],
    },
    {
      id: "c2_slider_camera",
      name: "StudioKit Motorized Slider & Compact Cinema Camera",
      category: "tripod",
      castShadows: true,
      translation: [-0.15, 0.0, 7.15],
      yawRad: aimStudioKitYawRad([-0.15, 0.0, 7.15], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.58, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.SliderCompactCinemaCamera,
      attachedLights: [],
    },
    {
      id: "c2_cstand_cutter",
      name: "StudioKit C-Stand Solid Negative-Fill Flag",
      category: "prop",
      castShadows: true,
      translation: [-6.75, 0.0, 3.65],
      yawRad: aimStudioKitYawRad([-6.75, 0.0, 3.65], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.CStandCutterFlag,
      attachedLights: [],
    },
    {
      id: "c2_grip_pack",
      name: "StudioKit Apple-Boxes, Sandbag & Cable Coil",
      category: "prop",
      castShadows: true,
      translation: [4.85, 0.0, 7.25],
      yawRad: -18.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.GripAppleBoxPack,
      attachedLights: [],
    },
  ];

  // 5. 4 Vehicles (Exact from Lobby2ForestStageLevel.cpp)
  const sageBrake = materials.registerCaliperPaint("SageCaliper", SrgbHexToLinearRgb(0x8c9c7a));
  const redBrake  = materials.registerCaliperPaint("CrimsonCaliper", SrgbHexToLinearRgb(0xb81d24));
  const vehicles = [
    {
      name: "Hero Vehicle · Forest Sage",
      isVehicle: true,
      translation: [0.0, 0.0, -0.35],
      yawRad: -22.0 * DegToRad,
      scale: 0.78,
      bodyPaintSlot: materials.registerVehiclePaint("ForestSage", SrgbHexToLinearRgb(0x7ea689), 0.42, 0.16),
      caliperSlot: sageBrake,
      lampsActive: true,
      driveable: true,
    },
    {
      name: "Obsidian Coupe · Left Stage",
      isVehicle: true,
      translation: [-11.8, 0.0, 4.2],
      yawRad: -24.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: materials.registerVehiclePaint("ObsidianGloss", SrgbHexToLinearRgb(0x111319), 0.84, 0.14),
      caliperSlot: redBrake,
      lampsActive: true,
      driveable: false,
    },
    {
      name: "Alpine GT · Right Stage",
      isVehicle: true,
      translation: [11.8, 0.0, 4.2],
      yawRad: -156.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: materials.registerVehiclePaint("AlpineWhite", SrgbHexToLinearRgb(0xeceff3), 0.18, 0.16),
      caliperSlot: redBrake,
      lampsActive: true,
      driveable: false,
    },
    {
      name: "Liquid Tourer · Reserve Bay",
      isVehicle: true,
      translation: [10.8, 0.0, 9.4],
      yawRad: -138.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: materials.registerVehiclePaint("LiquidTitanium", SrgbHexToLinearRgb(0x9ca5b4), 0.92, 0.18),
      caliperSlot: redBrake,
      lampsActive: true,
      driveable: false,
    },
  ];

  vehicles.forEach((v, idx) => {
    luminaires.push(...buildVehicleOpticLuminaires(v, idx, lampSockets));
  });

  const built = builder.finalize();
  return {
    id: 1,
    title: "Classic 2: Forest Soundstage",
    subtitle: "Backlit 12.4×6.2m Emissive Forest LED Volume, 3 Camera Rigs, Set Fans, Dust Motes & 4 Stage Vehicles",
    worldBounds: { min: [-23.0, -0.4, -18.5], max: [23.0, 7.8, 21.5] },
    skyAmbientTop: [0.018, 0.028, 0.022],
    skyAmbientGround: [0.008, 0.014, 0.010],
    dustMotes: true,
    exposureEv: 0.25,
    materials,
    ...built,
    movableProps,
    vehicles,
    luminaires,
    cameraPresets: [
      { name: "Hero 3/4 · Forest Stage", position: [5.45, 2.05, 7.15], target: [0.0, 1.10, -0.35], fovDeg: 36 },
      { name: "Wind Fan & Forest LED Emissive Shadows", position: [-6.85, 1.72, 5.25], target: [-0.45, 1.15, -1.65], fovDeg: 40 },
      { name: "Multi-Camera Soundstage Crew Line", position: [0.65, 1.72, 10.45], target: [0.0, 1.05, 0.15], fovDeg: 42 },
      { name: "Low Stage Floor Emerald LED Bounce", position: [-3.15, 0.78, 4.45], target: [0.10, 1.15, -2.25], fovDeg: 38 },
      { name: "Medium-Format Camera · Warm Sun-Rim", position: [3.35, 1.48, 5.85], target: [-0.15, 0.95, -0.45], fovDeg: 36 },
      { name: "Wide Proscenium, V-Flags & 4 Cars", position: [9.45, 3.25, 11.80], target: [0.25, 1.35, -0.85], fovDeg: 45 },
    ],
  };
}

/*------------------------------------------------------------------------------------------------------------------------------------
  LOBBY 3: RACING PIT GARAGE (Exact 1:1 port of Lobby3RacingGarageLevel.cpp)
------------------------------------------------------------------------------------------------------------------------------------*/
export function buildLobby3RacingGarage(lampSockets) {
  const materials = new StudioMaterialRegister();
  const builder = createTaggedSceneBuilder();
  const heroAim = [0.35, 0.88, 0.35];

  // 1. 3D FIA Racing Track + Stadium + Pit Garage + Hydraulic 4-Post Lift + Concrete Pit Floor
  builder.addMesh(
    "3D Racing Track & Stadium",
    "exterior",
    true,
    buildRaceTrackSurface({ trackLength: 150.0, trackLanes: 3, showGrandstands: true, showSkyDome: true }, {}, [0.0, 0.0, 0.0])
  );
  builder.addMesh(
    "Pit Garage, Cages, Mezzanine & 9 Linear LEDs",
    "architecture",
    true,
    buildGarageShellSurface({ garageWidth: 22.0, garageDepth: 18.0, garageHeight: 7.15, showMezzanine: true, showLinearLeds: true }, {}, [0.0, 0.0, 0.0])
  );
  builder.addMesh(
    "Polished Concrete Pit Floor",
    "architecture",
    false,
    buildTiledFloorSurface({ floorWidth: 44.0, floorDepth: 24.8, tilePitch: 2.2, checkerTiles: true }, {}, [0.0, 0.0, 6.2])
  );

  // 2. Gizmo-Movable StudioKit Pit Garage Equipment (Rotary Two-Post Lift, Workbench, Rolling Tool Cabinets, Tyre Carousel, Floor Jack, Gas Trolley, Fans & Cones)
  const garageMovableProps = [
    {
      id: "c3_two_post_lift",
      name: "StudioKit Rotary Two-Post Vehicle Lift",
      category: "prop",
      castShadows: true,
      translation: [-5.55, 0.0, -1.55],
      yawRad: 0.0,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.65, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TwoPostVehicleLift,
      attachedLights: [],
    },
    {
      id: "c3_workbench",
      name: "StudioKit Mechanic Workbench & Vice",
      category: "workstation",
      castShadows: true,
      translation: [9.55, 0.0, -0.35],
      yawRad: -90.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.55, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.Workbench,
      attachedLights: [],
    },
    {
      id: "c3_tool_cabinet_a",
      name: "StudioKit Rolling Tool Cabinet · Main Bay",
      category: "prop",
      castShadows: true,
      translation: [7.10, 0.0, -2.40],
      yawRad: -85.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.55, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.RollingToolCabinet,
      attachedLights: [],
    },
    {
      id: "c3_tool_cabinet_b",
      name: "StudioKit Rolling Tool Cabinet · Pit Apron",
      category: "prop",
      castShadows: true,
      translation: [5.35, 0.0, 2.20],
      yawRad: -32.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.55, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.RollingToolCabinet,
      attachedLights: [],
    },
    {
      id: "c3_tyre_carousel",
      name: "StudioKit Racing Slick Tyre Carousel Rack",
      category: "prop",
      castShadows: true,
      translation: [4.05, 0.0, -4.55],
      yawRad: 0.0,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TyreCarouselRack,
      attachedLights: [],
    },
    {
      id: "c3_floor_jack",
      name: "StudioKit Low-Profile Hydraulic Floor Jack",
      category: "prop",
      castShadows: true,
      translation: [2.35, 0.0, 1.55],
      yawRad: 148.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.HydraulicFloorJack,
      attachedLights: [],
    },
    {
      id: "c3_gas_trolley",
      name: "StudioKit Twin-Bottle Welding Gas Trolley",
      category: "prop",
      castShadows: true,
      translation: [-9.45, 0.0, 3.65],
      yawRad: 72.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.72, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.GasCylinderTrolley,
      attachedLights: [],
    },
    {
      id: "c3_telemetry_cart",
      name: "StudioKit Pit Telemetry Monitor Cart",
      category: "workstation",
      castShadows: true,
      translation: [-1.55, 0.0, -4.55],
      yawRad: aimStudioKitYawRad([-1.55, 0.0, -4.55], [-2.55, 0.0, -9.5]),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.95, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.VideoVillageCart,
      attachedLights: [],
    },
    {
      id: "c3_floor_blower",
      name: "StudioKit Pit Brake-Cooling Turbo Fan",
      category: "prop",
      castShadows: true,
      translation: [-2.15, 0.0, 2.05],
      yawRad: aimStudioKitYawRad([-2.15, 0.0, 2.05], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.40, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.FloorTurboFan,
      attachedLights: [],
    },
    {
      id: "c3_pylon_left",
      name: "StudioKit Pit Lane Racing Pylon · Left",
      category: "prop",
      castShadows: true,
      translation: [-7.25, 0.0, -5.85],
      yawRad: 0.0,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.RacingPylon,
      attachedLights: [],
    },
    {
      id: "c3_pylon_right",
      name: "StudioKit Pit Lane Warning Cone · Right",
      category: "prop",
      castShadows: true,
      translation: [-1.15, 0.0, -5.85],
      yawRad: 18.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.WarningCone,
      attachedLights: [],
    },
    {
      id: "c3_pit_cinema_cam",
      name: "StudioKit Pit Broadcast Cinema Camera & Tripod",
      category: "tripod",
      castShadows: true,
      translation: [3.45, 0.0, 4.95],
      yawRad: aimStudioKitYawRad([3.45, 0.0, 4.95], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodProductionCamera,
      attachedLights: [],
    },
    {
      id: "c3_lift_mirrorless_cam",
      name: "StudioKit Technical Inspection Mirrorless Camera",
      category: "tripod",
      castShadows: true,
      translation: [-1.65, 0.0, 4.45],
      yawRad: aimStudioKitYawRad([-1.65, 0.0, 4.45], [-5.55, 1.10, -1.55]),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodMirrorlessCamera,
      attachedLights: [],
    },
    {
      id: "c3_apron_slider_cam",
      name: "StudioKit Paddock Slider & Compact Cinema Camera",
      category: "tripod",
      castShadows: true,
      translation: [0.65, 0.0, 5.85],
      yawRad: aimStudioKitYawRad([0.65, 0.0, 5.85], heroAim),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.58, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.SliderCompactCinemaCamera,
      attachedLights: [],
    },
    {
      id: "c3_twin_work_light",
      name: "StudioKit Twin-Head Halogen Pit Work Stand",
      category: "fixture",
      castShadows: true,
      translation: [-3.25, 0.0, -3.85],
      yawRad: aimStudioKitYawRad([-3.25, 0.0, -3.85], [-5.55, 1.10, -1.55]),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TwinHeadWorkLight,
      attachedLights: [
        {
          id: "l3_twin_work_lamp",
          name: "Twin-Head Pit Work Stand Fill (3600K)",
          group: "studio",
          kind: "areaAimed",
          localPos: [0.22, 1.56, 0.0],
          localTarget: [3.20, 1.10, 0.0],
          width: 0.58,
          height: 0.28,
          range: 12.0,
          radiance: [5.6, 4.4, 3.0],
        },
      ],
    },
  ];

  // 3. Unified Emissive & Direct Luminaires
  const luminaires = [];

  // Exact 9 Ceiling Linear LED Tubes matching buildGarageShellSurface (`lx in [-5.8, 0, +5.8]`, `lz in [-3.6, 0.4, 4.4]`, diffuser bottom Y = 6.096 -> place emitter at Y = 6.070)
  const ledRadiance = scaleRgb(BlackbodyKelvinToLinearRgb(5850.0), 22.0);
  for (const lz of [-3.6, 0.4, 4.4]) {
    for (const lx of [-5.8, 0.0, 5.8]) {
      const halfLen = (lx === 0.0 ? 2.15 : 1.55) * 0.94;
      luminaires.push(
        makeLinearTubeLight({
          id: `l3_led_${lx}_${lz}`,
          name: `Garage Linear LED Bar (${lx.toFixed(1)}, ${lz.toFixed(1)})`,
          group: "emissive",
          pointA: [lx - halfLen, 6.065, lz],
          pointB: [lx + halfLen, 6.065, lz],
          emitNormal: [0.0, -1.0, 0.0],
          tubeRadius: 0.085,
          range: 18.0,
          radiance: ledRadiance,
        })
      );
    }
  }

  // Afternoon Stadium Sunlight + Open Pit Archway Sky Fill + Mechanic Bay Overhead Lamp + Exterior Track Daylight + Telemetry Screen
  luminaires.push(
    makeAimedPhotometricLight({
      id: "l3_stadium_sun",
      name: "Afternoon Stadium Sunlight (IES)",
      group: "studio",
      position: [-9.4, 8.2, -13.5],
      aimTarget: heroAim,
      intensityRgb: [135.0, 108.0, 72.0],
      range: 36.0,
      lensRadius: 0.30,
      profileId: IesProfileId.FocusedSunStrobe,
    }),
    makeAimedAreaQuadLight({
      id: "l3_pit_portal",
      name: "Open Pit Archway Sky Fill (7.5x3.6m)",
      group: "studio",
      center: [-4.2, 2.55, -6.28],
      aimTarget: heroAim,
      width: 7.5,
      height: 3.6,
      radiance: [3.25, 3.55, 4.10],
    }),
    makeAimedPhotometricLight({
      id: "l3_mechanic_bay",
      name: "Mechanic Bay Warm Worklamp (3400K)",
      group: "studio",
      position: [5.2, 5.4, 1.4],
      aimTarget: heroAim,
      intensityRgb: [68.0, 49.0, 31.0],
      range: 22.0,
      lensRadius: 0.16,
      profileId: IesProfileId.StudioFresnel,
    }),
    makeLinearTubeLight({
      id: "l3_workbench_strip",
      name: "Workbench Task Emissive Strip",
      group: "emissive",
      pointA: [9.35, 1.62, -1.35],
      pointB: [9.35, 1.62, 0.65],
      emitNormal: [-0.72, -0.69, 0.0],
      tubeRadius: 0.032,
      range: 7.5,
      radiance: scaleRgb(BlackbodyKelvinToLinearRgb(5000.0), 18.0),
    }),
    makeAimedAreaQuadLight({
      id: "l3_diag_screen",
      name: "Diagnostic Telemetry Cabinet Screen",
      group: "emissive",
      center: [-1.48, 1.28, -4.42],
      aimTarget: [-0.85, 1.20, -2.50],
      width: 0.48,
      height: 0.30,
      radiance: [1.8, 4.6, 7.8],
    }),
    makeAimedAreaQuadLight({
      id: "l3_outdoor_circuit_sky",
      name: "Outdoor FIA Circuit Daylight Sky",
      group: "studio",
      center: [0.0, 15.0, -22.0],
      aimTarget: [0.0, 0.0, -22.0],
      width: 28.0,
      height: 24.0,
      radiance: [2.8, 3.1, 3.6],
    })
  );

  // 4. 4 Vehicles (Exact from Lobby3RacingGarageLevel.cpp — including Elevated Track Coupe on Hydraulic Lift at Y = 2.12m!)
  const orangePaint  = materials.registerVehiclePaint("SignalOrange", SrgbHexToLinearRgb(0xe86512), 0.62, 0.14);
  const obsidianPaint = materials.registerVehiclePaint("ObsidianGloss", SrgbHexToLinearRgb(0x111319), 0.86, 0.14);
  const whitePaint   = materials.registerVehiclePaint("AlpineWhite", SrgbHexToLinearRgb(0xeceff3), 0.18, 0.15);
  const cobaltPaint  = materials.registerVehiclePaint("MidnightCobalt", SrgbHexToLinearRgb(0x13294b), 0.85, 0.16);
  const orangeBrake  = materials.registerCaliperPaint("OrangeCaliper", SrgbHexToLinearRgb(0xe86512));
  const redBrake     = materials.registerCaliperPaint("CrimsonCaliper", SrgbHexToLinearRgb(0xb81d24));

  const vehicles = [
    {
      name: "Hero GT · Signal Orange (Pit Bay Center)",
      isVehicle: true,
      translation: [0.35, 0.0, 0.25],
      yawRad: -146.0 * DegToRad,
      scale: 0.78,
      bodyPaintSlot: orangePaint,
      caliperSlot: orangeBrake,
      lampsActive: true,
      driveable: true,
    },
    {
      name: "Alpine GT · Right Pit Bay",
      isVehicle: true,
      translation: [5.45, 0.0, 8.65],
      yawRad: -142.0 * DegToRad,
      scale: 0.75,
      bodyPaintSlot: whitePaint,
      caliperSlot: redBrake,
      lampsActive: true,
      driveable: false,
    },
    {
      name: "Midnight Cobalt · Outer Paddock",
      isVehicle: true,
      translation: [-5.35, 0.0, 8.75],
      yawRad: -36.0 * DegToRad,
      scale: 0.75,
      bodyPaintSlot: cobaltPaint,
      caliperSlot: orangeBrake,
      lampsActive: true,
      driveable: false,
    },
    {
      name: "Track Coupe · Elevated on Rotary Two-Post Lift (Y=1.06m)",
      isVehicle: true,
      translation: [-5.55, 1.06, -1.55],
      yawRad: 90.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: obsidianPaint,
      caliperSlot: redBrake,
      lampsActive: true,
      driveable: false,
    },
  ];

  vehicles.forEach((v, idx) => {
    luminaires.push(...buildVehicleOpticLuminaires(v, idx, lampSockets));
  });

  const built = builder.finalize();
  return {
    id: 5,
    title: "Classic 3: Racing Pit Garage",
    subtitle: "9 Emissive Linear LED Bars, Open Pit Archway to 150m FIA Circuit, 3 Camera Rigs, Two-Post Lift & 4 Cars",
    worldBounds: { min: [-22.0, -0.4, -18.0], max: [22.0, 7.6, 19.5] },
    skyAmbientTop: [0.18, 0.24, 0.36],
    skyAmbientGround: [0.045, 0.050, 0.055],
    dustMotes: true,
    exposureEv: 0.15,
    materials,
    ...built,
    movableProps: garageMovableProps,
    vehicles,
    luminaires,
    cameraPresets: [
      { name: "Hero 3/4 · Racing Garage", position: [4.95, 1.52, 5.85], target: [0.35, 0.88, 0.35], fovDeg: 36 },
      { name: "Hydraulic Lift Underside GI & Dual Shadows", position: [-1.25, 1.32, 3.85], target: [-5.45, 1.42, -1.55], fovDeg: 42 },
      { name: "Workbench Emissive Strip, Tool Chests & Cages", position: [3.25, 1.58, 3.45], target: [7.65, 1.15, -1.65], fovDeg: 43 },
      { name: "Pit Apron Broadcast Camera & Slider Line", position: [0.85, 1.65, 8.95], target: [0.25, 0.92, 0.35], fovDeg: 42 },
      { name: "Low Paddock Slider Camera POV", position: [0.65, 0.78, 5.05], target: [0.35, 0.78, 0.25], fovDeg: 36 },
      { name: "Open Pit Archway & 150m FIA Grandstands", position: [-2.85, 1.65, 1.85], target: [-4.45, 1.45, -18.50], fovDeg: 40 },
    ],
  };
}

/*====================================================================================================================================
  MOVABLE STUDIO RIGS & COUPLED LUMINAIRE TRANSFORM ENGINE
====================================================================================================================================*/
function transformPropLocalPoint(localPt, prop) {
  return add3(prop.translation, rotateYaw3(localPt, prop.scale, prop.yawRad));
}

function transformPropLocalDir(localDir, prop) {
  return normalize3(rotateYaw3(localDir, 1.0, prop.yawRad));
}

export function buildMovablePropLuminaires(prop) {
  const specs = prop.attachedLights;
  if (!specs || specs.length === 0) return [];
  const sc = prop.scale;
  const out = [];
  for (const spec of specs) {
    let lum = null;
    const grp = (spec.group === "practical" || spec.group === "emissive") ? "emissive" : "studio";
    if (spec.kind === "areaDown") {
      const center = transformPropLocalPoint(spec.localPos || [0, 0, 0], prop);
      const uDir   = transformPropLocalDir([1, 0, 0], prop);
      const vDir   = transformPropLocalDir([0, 0, 1], prop);
      const w = spec.width * sc;
      const d = spec.depth * sc;
      const halfW = w * 0.5;
      const halfD = d * 0.5;
      const rad = spec.radiance;
      lum = {
        id: spec.id,
        name: spec.name,
        group: grp,
        enabled: true,
        category: LuminaireCategory.AreaQuad,
        center: [...center],
        axisU: [uDir[0] * halfW, uDir[1] * halfW, uDir[2] * halfW],
        paramU: halfW,
        axisV: [vDir[0] * halfD, vDir[1] * halfD, vDir[2] * halfD],
        paramV: halfD,
        emitNormal: [0.0, spec.upward ? 1.0 : -1.0, 0.0],
        radiance: [...rad],
        extra: spec.twoSided ? 1.0 : 0.0,
        fluxPower: (rad[0] * 0.2126 + rad[1] * 0.7152 + rad[2] * 0.0722) * w * d * Math.PI,
        boundRadius: Math.hypot(halfW, halfD),
      };
    } else if (spec.kind === "areaAimed") {
      const center    = transformPropLocalPoint(spec.localPos || [0, 0, 0], prop);
      const aimTarget = transformPropLocalPoint(spec.localTarget || [0, 0, 1], prop);
      lum = makeAimedAreaQuadLight({
        id: spec.id,
        name: spec.name,
        group: grp,
        center,
        aimTarget,
        width: spec.width * sc,
        height: spec.height * sc,
        radiance: spec.radiance,
        twoSided: !!spec.twoSided,
      });
    } else if (spec.kind === "iesAimed") {
      const position  = transformPropLocalPoint(spec.localPos || [0, 0, 0], prop);
      const aimTarget = transformPropLocalPoint(spec.localTarget || [0, 0, 1], prop);
      lum = makeAimedPhotometricLight({
        id: spec.id,
        name: spec.name,
        group: grp,
        position,
        aimTarget,
        profileId: spec.iesProfileId ?? IesProfileId.StudioFresnelSpot,
        lensRadius: (spec.sourceRadius ?? 0.14) * sc,
        range: (spec.range ?? 18.0) * Math.max(0.75, sc),
        intensityRgb: spec.intensity,
      });
    } else if (spec.kind === "tube") {
      lum = makeLinearTubeLight({
        id: spec.id,
        name: spec.name,
        group: grp,
        pointA: transformPropLocalPoint(spec.localA, prop),
        pointB: transformPropLocalPoint(spec.localB, prop),
        emitNormal: transformPropLocalDir(spec.localNormal || [0, -1, 0], prop),
        tubeRadius: (spec.tubeRadius ?? 0.025) * sc,
        range: (spec.range ?? 9.0) * Math.max(0.75, sc),
        radiance: spec.radiance,
      });
    }
    if (lum) {
      if (prop.hidden) lum.enabled = false;
      out.push(lum);
    }
  }
  return out;
}

/**
 * Re-evaluates all movable-prop + vehicle coupled luminaires in world space while preserving manual UI toggles.
 */
export function syncLobbyDynamicLuminaires(lobby, lampSockets) {
  const prevById = new Map();
  if (lobby.luminaires) {
    for (const l of lobby.luminaires) {
      prevById.set(l.id, l.userEnabled !== undefined ? l.userEnabled : l.enabled !== false);
    }
  }
  if (!lobby.staticLuminaires) {
    // Capture static base luminaires once on first sync
    const dynamicIds = new Set();
    for (const p of (lobby.movableProps || [])) {
      for (const s of (p.attachedLights || [])) dynamicIds.add(s.id);
    }
    lobby.staticLuminaires = (lobby.luminaires || []).filter(
      (l) => l.group !== "vehicle" && !dynamicIds.has(l.id)
    );
  }

  const next = [];
  for (const sl of lobby.staticLuminaires) {
    const u = prevById.has(sl.id) ? prevById.get(sl.id) : (sl.enabled !== false);
    sl.userEnabled = u;
    sl.enabled = u;
    next.push(sl);
  }
  for (const prop of (lobby.movableProps || [])) {
    for (const pl of buildMovablePropLuminaires(prop)) {
      const u = prevById.has(pl.id) ? prevById.get(pl.id) : true;
      pl.userEnabled = u;
      pl.enabled = u && !prop.hidden;
      next.push(pl);
    }
  }
  (lobby.vehicles || []).forEach((veh, idx) => {
    for (const vl of buildVehicleOpticLuminaires(veh, idx, lampSockets)) {
      const u = prevById.has(vl.id) ? prevById.get(vl.id) : true;
      vl.userEnabled = u;
      vl.enabled = u && !veh.hidden;
      next.push(vl);
    }
  });
  lobby.luminaires = next;
  return next;
}

function finalizeEntityDefaults(lobby, lampSockets) {
  lobby.movableProps = (lobby.movableProps || []).map((p, idx) => ({
    ...p,
    id: p.id || `prop_${idx}`,
    name: p.name,
    category: p.category || "prop",
    castShadows: p.castShadows !== false,
    translation: [...p.translation],
    prevTranslation: [...p.translation],
    initialTranslation: [...p.translation],
    yawRad: p.yawRad ?? 0.0,
    prevYawRad: p.yawRad ?? 0.0,
    initialYawRad: p.yawRad ?? 0.0,
    scale: p.scale ?? 1.0,
    initialScale: p.scale ?? 1.0,
    hidden: !!p.hidden,
    gizmoPivotLocal: p.gizmoPivotLocal || [0.0, 0.65, 0.0],
    attachedLights: p.attachedLights || [],
    mesh: p.mesh || null,
  }));
  lobby.vehicles = (lobby.vehicles || []).map((v, idx) => ({
    ...v,
    id: v.id || `veh_${idx}`,
    hidden: !!v.hidden,
    initialTranslation: [...v.translation],
    initialYawRad: v.yawRad ?? 0.0,
    initialScale: v.scale ?? 1.0,
    gizmoPivotLocal: v.gizmoPivotLocal || [0.0, 0.68, 0.0],
  }));
  lobby.staticLuminaires = (lobby.luminaires || []).filter((l) => l.group !== "vehicle");
  syncLobbyDynamicLuminaires(lobby, lampSockets);
  return lobby;
}

/*====================================================================================================================================
  STUDIO 1: EDITORIAL BTS CYCLORAMA (Reference Photos 3 & 4)
  - Pitch-black acoustic steel ceiling + cool plaster cyclorama + semi-gloss luminous white stage pad inset in dark charcoal concrete
  - Razor-thin 10.2m x 4.8m matte-black suspended overhead silk lightbox (pure 255 white diffuser, zero concert truss clutter)
  - Clean peripheral BTS framing: left foreground camera tripod, right foreground matte-black hairpin-leg tethering table & laptop,
    far-left barn-door LED stand, deep-right Fresnel spot, and far-right parabolic strobe
  - Chalk Alpine White GT coupe with Satin Forged Black wheels & Guards Red brake calipers
====================================================================================================================================*/
export function buildStudio1EditorialBts(lampSockets) {
  const materials = new StudioMaterialRegister();

  // Studio-grade vehicle wheel & non-glare crystal optic calibration (Satin Forged Black rims + Guards Red calipers!)
  materials.materials[StudioMaterialCode.VehicleRimAlloy] = {
    ...materials.materials[StudioMaterialCode.VehicleRimAlloy],
    name: "ForgedSatinBlackRim",
    albedo: SrgbHexToLinearRgb(0x16191d),
    roughness: 0.24,
    metalness: 0.88,
    coatWeight: 0.55,
    coatRoughness: 0.10,
  };
  materials.materials[StudioMaterialCode.VehicleHeadlightOptic] = {
    ...materials.materials[StudioMaterialCode.VehicleHeadlightOptic],
    emission: [0.18, 0.20, 0.24],
  };
  materials.materials[StudioMaterialCode.VehicleTaillightOptic] = {
    ...materials.materials[StudioMaterialCode.VehicleTaillightOptic],
    emission: [0.35, 0.02, 0.02],
  };

  const microCementSlot = materials.registerCustomMaterial({
    name: "EditorialPlasterCove",
    albedo: SrgbHexToLinearRgb(0xdcdfe4),
    roughness: 0.74,
    metalness: 0.0,
    coatWeight: 0.04,
    coatRoughness: 0.38,
  });
  const stagePadWhiteSlot = materials.registerCustomMaterial({
    name: "EditorialSemiGlossStagePad",
    albedo: SrgbHexToLinearRgb(0xf2f4f7),
    roughness: 0.34,
    metalness: 0.0,
    coatWeight: 0.28,
    coatRoughness: 0.11,
  });
  const darkBurnishedConcreteSlot = materials.registerCustomMaterial({
    name: "EditorialCharcoalConcrete",
    albedo: SrgbHexToLinearRgb(0x23262a),
    roughness: 0.30,
    metalness: 0.02,
    coatWeight: 0.22,
    coatRoughness: 0.26,
  });
  const silkDiffuserSlot = materials.registerCustomMaterial({
    name: "EditorialSilkDiffuser",
    albedo: [0.98, 0.99, 1.0],
    roughness: 0.88,
    metalness: 0.0,
    emission: scaleRgb(BlackbodyKelvinToLinearRgb(5650), 18.5),
  });
  const chalkWhitePaint = materials.registerVehiclePaint("Chalk Alpine White", SrgbHexToLinearRgb(0xf4f6f8), 0.06, 0.11, 1.0);
  const crimsonCaliper  = materials.registerCaliperPaint("Guards Red Caliper", SrgbHexToLinearRgb(0xd41c24));

  const builder = createTaggedSceneBuilder();

  builder.addMesh("Dark Charcoal Concrete Studio Floor", "room", false, buildBurnishedConcreteFloorSurface({
    floorWidth: 44.0,
    floorDepth: 38.0,
    floorMat: darkBurnishedConcreteSlot,
    expansionJoints: true,
    jointPitch: 4.8,
    jointStartZ: 3.85,
  }));

  builder.addMesh("Plaster Cyclorama & Semi-Gloss White Stage Pad", "room", true, buildStagePadCycloramaSurface({
    wallWidth: 20.5,
    wallHeight: 6.45,
    backZ: -5.6,
    coveRadius: 1.75,
    wallMat: microCementSlot,
    padMat: stagePadWhiteSlot,
    padWidth: 11.6,
    padDepth: 7.0,
    padCenterZ: -0.25,
    edgeTrim: false,
  }));

  builder.addMesh("Pitch-Black Acoustic Studio Ceiling", "truss", false, buildCeilingTrussSurface({
    spanWidth: 23.0,
    spanDepth: 20.0,
    ceilingHeight: 6.45,
    ribCount: 14,
    trussGrid: false,
    ceilingMat: StudioMaterialCode.BlackFlag,
  }));

  // Clean razor-thin matte-black architectural overhead silk (1:1 proportioned to 4.60m GT coupe, no concert truss!)
  const overheadSilkMesh = buildArchitecturalSilkLightboxSurface({
    width: 8.8,
    depth: 4.2,
    frameHeight: 0.095,
    rimThickness: 0.062,
    suspensionDrop: 2.95,
    diffuserMat: silkDiffuserSlot,
  });

  const hairpinDeskMesh = buildEditorialHairpinDeskSurface({
    tableWidth: 1.16,
    tableDepth: 0.60,
    tableHeight: 0.76,
  });

  const silkNeutral  = BlackbodyKelvinToLinearRgb(5650);
  const coolRim      = BlackbodyKelvinToLinearRgb(6100);
  const keyWarm      = BlackbodyKelvinToLinearRgb(5450);
  const heroTargetS1 = [0.05, 0.66, -0.32];

  const movableProps = [
    {
      id: "s1_overhead_silk",
      name: "Overhead Architectural Silk Lightbox (8.8×4.2m)",
      category: "softbox",
      castShadows: false,
      translation: [0.0, 3.38, -0.25],
      yawRad: 0.0,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.05, 0.0],
      mesh: overheadSilkMesh,
      attachedLights: [
        {
          id: "s1_silk_down",
          name: "Overhead Silk Key (5650K · 8.8×4.2m)",
          group: "rig",
          kind: "areaDown",
          localPos: [0.0, -0.02, 0.0],
          width: 8.6,
          depth: 4.1,
          range: 20.0,
          radiance: scaleRgb(silkNeutral, 6.55),
          twoSided: false,
        },
        {
          id: "s1_silk_cove_wash",
          name: "Cyclorama Wall Gradient Wash (5650K)",
          group: "rig",
          kind: "areaAimed",
          localPos: [0.0, 0.20, 1.5],
          localTarget: [0.0, 2.0, -5.5],
          width: 7.4,
          height: 1.5,
          range: 17.0,
          radiance: scaleRgb(silkNeutral, 2.75),
          twoSided: false,
        },
      ],
    },
    {
      id: "s1_fg_camera",
      name: "StudioKit Foreground Cinema Tripod & Camera",
      category: "tripod",
      castShadows: true,
      translation: [-1.48, 0.0, 4.48],
      yawRad: aimStudioKitYawRad([-1.48, 0.0, 4.48], heroTargetS1),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodProductionCamera,
      attachedLights: [],
    },
    {
      id: "s1_tether_desk",
      name: "Minimalist Hairpin-Leg Tethering Table & Laptop",
      category: "workstation",
      castShadows: true,
      translation: [1.96, 0.0, 4.32],
      yawRad: aimStudioKitYawRad([1.96, 0.0, 4.32], heroTargetS1),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.78, 0.0],
      mesh: hairpinDeskMesh,
      attachedLights: [
        {
          id: "s1_laptop_glow",
          name: "Capture Laptop Screen Glow",
          group: "practical",
          kind: "areaAimed",
          localPos: [0.05, 0.90, -0.06],
          localTarget: [-1.15, 0.84, -0.06],
          width: 0.34,
          height: 0.22,
          range: 3.2,
          radiance: [1.6, 2.8, 4.8],
          twoSided: false,
        },
      ],
    },
    {
      id: "s1_left_led_stand",
      name: "StudioKit Far-Left Barn-Door LED Panel",
      category: "fixture",
      castShadows: true,
      translation: [-4.75, 0.016, -0.30],
      yawRad: aimStudioKitYawRad([-4.75, 0.016, -0.30], heroTargetS1),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.LedPanel,
      attachedLights: [
        {
          id: "s1_left_led_light",
          name: "Left LED Rear-Quarter Rim (6100K)",
          group: "key",
          kind: "areaAimed",
          localPos: [0.54, 1.54, 0.0],
          localTarget: [4.80, 0.72, 0.0],
          width: 0.68,
          height: 0.62,
          range: 15.0,
          radiance: scaleRgb(coolRim, 9.5),
          twoSided: false,
        },
      ],
    },
    {
      id: "s1_right_fresnel",
      name: "StudioKit Background Fresnel Spot",
      category: "fixture",
      castShadows: true,
      translation: [2.55, 0.016, -2.95],
      yawRad: aimStudioKitYawRad([2.55, 0.016, -2.95], heroTargetS1),
      scale: 0.90,
      gizmoPivotLocal: [0.0, 1.20, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.FresnelSpot,
      attachedLights: [
        {
          id: "s1_right_fresnel_ies",
          name: "Right Fresnel Nose Accent (5450K)",
          group: "key",
          kind: "iesAimed",
          localPos: [0.58, 1.54, 0.0],
          localTarget: [3.85, 0.72, 0.0],
          iesProfileId: IesProfileId.StudioFresnelSpot,
          outerConeDeg: 34.0,
          innerConeDeg: 18.0,
          sourceRadius: 0.14,
          range: 15.0,
          intensity: scaleRgb(keyWarm, 58.0),
        },
      ],
    },
    {
      id: "s1_right_strobe",
      name: "StudioKit Far-Right Parabolic Strobe",
      category: "fixture",
      castShadows: true,
      translation: [4.55, 0.016, 0.72],
      yawRad: aimStudioKitYawRad([4.55, 0.016, 0.72], heroTargetS1),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.ParabolicSoftbox,
      attachedLights: [
        {
          id: "s1_right_strobe_fill",
          name: "Right Parabolic Strobe Fill",
          group: "rig",
          kind: "areaAimed",
          localPos: [0.90, 1.54, 0.0],
          localTarget: [4.60, 0.72, 0.0],
          width: 0.96,
          height: 0.96,
          range: 14.0,
          radiance: scaleRgb(silkNeutral, 4.2),
          twoSided: false,
        },
      ],
    },
    {
      id: "s1_medium_format_cam",
      name: "StudioKit Medium-Format Stills Camera & Tripod",
      category: "tripod",
      castShadows: true,
      translation: [3.85, 0.0, 4.85],
      yawRad: aimStudioKitYawRad([3.85, 0.0, 4.85], heroTargetS1),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodMediumFormatCamera,
      attachedLights: [],
    },
    {
      id: "s1_slider_cinema_cam",
      name: "StudioKit Motorized Slider & Compact Cinema Camera",
      category: "tripod",
      castShadows: true,
      translation: [-4.15, 0.0, 3.95],
      yawRad: aimStudioKitYawRad([-4.15, 0.0, 3.95], heroTargetS1),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.58, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.SliderCompactCinemaCamera,
      attachedLights: [],
    },
    {
      id: "s1_cstand_cutter",
      name: "StudioKit C-Stand Negative-Fill Flag",
      category: "prop",
      castShadows: true,
      translation: [-5.35, 0.0, 2.35],
      yawRad: aimStudioKitYawRad([-5.35, 0.0, 2.35], heroTargetS1),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.CStandCutterFlag,
      attachedLights: [],
    },
    {
      id: "s1_grip_apple_pack",
      name: "StudioKit Apple-Boxes, Sandbag & Cable Coil",
      category: "prop",
      castShadows: true,
      translation: [5.15, 0.0, 4.15],
      yawRad: -22.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.GripAppleBoxPack,
      attachedLights: [],
    },
  ];

  // True 1:1 SI metric GT coupe scale: 0.74 -> 4.60m long x 1.31m tall x 1.85m wide
  const vehicles = [
    {
      id: "s1_hero_car",
      name: "Hero Coupe · Chalk Alpine White",
      controllable: true,
      translation: [0.05, 0.016, -0.32],
      prevTranslation: [0.05, 0.016, -0.32],
      yawRad: 21.0 * DegToRad,
      prevYawRad: 21.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: chalkWhitePaint,
      caliperSlot: crimsonCaliper,
      castShadows: true,
    },
  ];

  const built = builder.finalize();
  return finalizeEntityDefaults({
    id: 0,
    title: "Studio 1: Editorial BTS Cyclorama",
    subtitle: "Black Studio Deck, Semi-Gloss White Stage Pad, 8.8×4.2m Silk, 3 Camera Rigs, Hairpin Table & 10 Studio Props",
    worldBounds: { min: [-15.0, -0.3, -9.5], max: [15.0, 6.8, 11.5] },
    skyAmbientTop: [0.025, 0.028, 0.032],
    skyAmbientGround: [0.012, 0.013, 0.015],
    dustMotes: false,
    exposureEv: 0.04,
    materials,
    ...built,
    movableProps,
    vehicles,
    luminaires: [],
    cameraPresets: [
      { name: "Editorial BTS · Tripod & Hairpin Tethering Table", position: [0.16, 1.12, 6.15], target: [0.05, 1.02, -0.30], fovDeg: 39 },
      { name: "Clean Stage Pad · Chalk White GT Profile", position: [-0.20, 0.96, 3.95], target: [0.05, 0.68, -0.32], fovDeg: 36 },
      { name: "Semi-Gloss Pad Reflection & Clearcoat 3/4", position: [2.75, 0.88, 2.95], target: [0.05, 0.64, -0.32], fovDeg: 35 },
      { name: "Low Slider Camera · Rear Quarter POV", position: [-3.35, 0.78, 3.25], target: [0.05, 0.64, -0.32], fovDeg: 36 },
      { name: "Medium-Format Stills Camera · Nose 3/4", position: [3.25, 1.38, 4.15], target: [0.05, 0.68, -0.32], fovDeg: 36 },
      { name: "Wide Multi-Camera Editorial Soundstage", position: [0.25, 1.62, 8.65], target: [0.05, 0.96, 0.15], fovDeg: 43 },
    ],
  }, lampSockets);
}

/*====================================================================================================================================
  STUDIO 2: SYMMETRICAL TWIN-BOUNCE HMI CYCLORAMA (Reference Photo 2 — Exact 1:1 Scale & Light Direction)
  - Smooth luminous white 3-wall wrap-around infinity cove + white studio ceiling meeting dark concrete forecourt + front cable snake
  - Full-span 10.2m x 4.9m black-skirted overhead space silk with thin center mast
  - Symmetrical 33-deg white poly bounce boards (inner edge flat on floor toward car, outer high edge on slotted black studio risers!)
    with twin low-floor barn-door HMI floods behind each riser aimed UP & OUTWARD into the side cyclorama coves
  - Symmetrical tall blue-anodized Arri HMI Fresnel stands aimed INWARD & BACKWARD onto the white cyclorama horizon behind the car
  - 1:1 SI metric (4.60m x 1.31m) Deep Obsidian Metallic Black coupe (-32 deg 3/4 front-right pose)
====================================================================================================================================*/
export function buildStudio2SymmetricalBounceHmi(lampSockets) {
  const materials = new StudioMaterialRegister();

  materials.materials[StudioMaterialCode.VehicleRimAlloy] = {
    ...materials.materials[StudioMaterialCode.VehicleRimAlloy],
    name: "MachinedTitaniumRim",
    albedo: SrgbHexToLinearRgb(0xcad0d8),
    roughness: 0.16,
    metalness: 0.96,
  };
  materials.materials[StudioMaterialCode.VehicleHeadlightOptic] = {
    ...materials.materials[StudioMaterialCode.VehicleHeadlightOptic],
    emission: [0.20, 0.22, 0.26],
  };
  materials.materials[StudioMaterialCode.VehicleTaillightOptic] = {
    ...materials.materials[StudioMaterialCode.VehicleTaillightOptic],
    emission: [0.35, 0.02, 0.02],
  };

  const pureWhiteCoveSlot = materials.registerCustomMaterial({
    name: "PureWhiteStudioCove",
    albedo: SrgbHexToLinearRgb(0xf5f7fa),
    roughness: 0.66,
    metalness: 0.0,
    coatWeight: 0.06,
    coatRoughness: 0.36,
  });
  const bounceBoardWhiteSlot = materials.registerCustomMaterial({
    name: "PolyBounceBoardWhite",
    albedo: [0.97, 0.98, 0.99],
    roughness: 0.50,
    metalness: 0.0,
    emission: [1.45, 1.48, 1.52], // luminous white bounce surface reflected cleanly in black car doors (Photo 2!)
  });
  const arriAnodizedBlueSlot = materials.registerCustomMaterial({
    name: "ArriAnodizedBlue",
    albedo: SrgbHexToLinearRgb(0x2268a8),
    roughness: 0.30,
    metalness: 0.72,
    coatWeight: 0.28,
    coatRoughness: 0.18,
  });
  const floorFloodLensSlot = materials.registerCustomMaterial({
    name: "FloorFloodGlowingLens",
    albedo: [0.98, 0.99, 1.0],
    roughness: 0.20,
    metalness: 0.0,
    emission: scaleRgb(BlackbodyKelvinToLinearRgb(5600), 16.0),
  });
  const rawForecourtSlot = materials.registerCustomMaterial({
    name: "ExpansionJointDarkConcrete",
    albedo: SrgbHexToLinearRgb(0x26292e),
    roughness: 0.34,
    metalness: 0.02,
    coatWeight: 0.18,
    coatRoughness: 0.30,
  });
  const spaceSilkSlot = materials.registerCustomMaterial({
    name: "FullSpanSpaceSilk",
    albedo: [0.98, 0.99, 1.0],
    roughness: 0.88,
    metalness: 0.0,
    emission: scaleRgb(BlackbodyKelvinToLinearRgb(5600), 18.5),
  });
  const obsidianBlackPaint = materials.registerVehiclePaint("Obsidian Metallic Black", SrgbHexToLinearRgb(0x0b0d11), 0.72, 0.08, 1.0);
  const silverCaliper      = materials.registerCaliperPaint("Titanium Silver Caliper", SrgbHexToLinearRgb(0xc8cdd4));

  const builder = createTaggedSceneBuilder();

  // Dark expansion-joint concrete forecourt + front horizontal power cable snake (Z = +4.28m, exact 1:1 match to Photo 2!)
  builder.addMesh("Expansion-Joint Concrete Forecourt & Cable Snake", "room", false, buildBurnishedConcreteFloorSurface({
    floorWidth: 44.0,
    floorDepth: 38.0,
    floorMat: rawForecourtSlot,
    expansionJoints: true,
    jointPitch: 4.2,
    jointStartZ: 4.02,
    frontCableSnake: true,
    cableSnakeZ: 4.28,
    cableSnakeSpan: 10.6,
  }));

  // Pure white 3-wall wrap-around infinity cyclorama (floor apron ends cleanly at Z = +4.02m meeting the dark concrete!)
  const coveRaw = buildCycloramaSurface(
    { coveWidth: 16.8, floorDepth: 9.8, wallHeight: 6.25, coveRadius: 2.15, curveSegments: 22, wrapWalls: "3-Wall U-Cove", entranceLip: true },
    {},
    [0, 0.014, -0.88]
  );
  coveRaw.materialSlots.fill(pureWhiteCoveSlot);
  builder.addMesh("Pure White 3-Wall Infinity Cyclorama", "room", true, coveRaw);

  // Smooth Pure White Studio Ceiling (trussGrid: false, ceilingMat: pureWhiteCoveSlot) so upper volume glows softly like Photo 2!
  builder.addMesh("Smooth White Studio Ceiling", "truss", false, buildCeilingTrussSurface({
    spanWidth: 19.0,
    spanDepth: 16.0,
    ceilingHeight: 6.25,
    ribCount: 0,
    trussGrid: false,
    ceilingMat: pureWhiteCoveSlot,
  }));

  const spaceSilkMesh = buildArchitecturalSilkLightboxSurface({
    width: 10.2,
    depth: 4.9,
    frameHeight: 0.14,
    rimThickness: 0.068,
    suspensionDrop: 2.55,
    centerMast: true,
    diffuserMat: spaceSilkSlot,
  });

  // Fixed non-inverted 33-deg white bounce board (inner edge on floor toward car, outer high edge on slotted black risers!)
  // + twin low-floor barn-door HMI floods aimed UP & OUTWARD (-Z local) into the side cyclorama coves (Photo 2!)
  const bounceBoardRigMesh = buildBounceBoardFloodRigSurface({
    boardWidth: 2.15,
    boardLength: 1.68,
    tiltDeg: 33.0,
    boardMat: bounceBoardWhiteSlot,
    blueMat: arriAnodizedBlueSlot,
    lampGlowMat: floorFloodLensSlot,
  });

  // Tall 2.26m Blue-Anodized Arri HMI Fresnel Stand (+Z local beam, 4 open black barn doors, blue anodized rear drum!)
  const arriHmiStandMesh = buildArriHmiStandSurface({
    standHeight: 1.68,
    columnLift: 0.34,
    headPitchDeg: 3.0,
    headRadius: 0.21,
    housingDepth: 0.42,
    blueMat: arriAnodizedBlueSlot,
  });

  const daylight5600    = BlackbodyKelvinToLinearRgb(5600);
  const bounce5500      = BlackbodyKelvinToLinearRgb(5500);
  const backCoveAimPt   = [0.0, 1.48, -4.85]; // Tall Blue Arri HMIs aim INWARD & BACKWARD onto the white cyclorama horizon!
  const aimLocalPlusZ   = (from, to) => Math.atan2(to[0] - from[0], to[2] - from[2]);

  const movableProps = [
    {
      id: "s2_space_silk",
      name: "Full-Span Space Silk Frame (10.2×4.9m)",
      category: "softbox",
      castShadows: false,
      translation: [0.0, 3.56, -0.35],
      yawRad: 0.0,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.08, 0.0],
      mesh: spaceSilkMesh,
      attachedLights: [
        {
          id: "s2_silk_down",
          name: "Full-Span Space Silk Key (10.2×4.9m)",
          group: "rig",
          kind: "areaDown",
          localPos: [0.0, -0.02, 0.0],
          width: 10.0,
          depth: 4.8,
          range: 21.0,
          radiance: scaleRgb(daylight5600, 6.25),
          twoSided: false,
        },
        {
          id: "s2_ceiling_up_wash",
          name: "Upper White Ceiling Soft Bounce",
          group: "rig",
          kind: "areaAimed",
          localPos: [0.0, 0.22, 0.0],
          localTarget: [0.0, 6.25, 0.0],
          width: 9.2,
          height: 4.4,
          range: 12.0,
          radiance: scaleRgb(daylight5600, 2.35),
          twoSided: false,
        },
      ],
    },
    {
      id: "s2_left_bounce_rig",
      name: "Left 33° White Bounce Board & Outward Floor Floods",
      category: "fixture",
      castShadows: true,
      translation: [-3.45, 0.015, 0.28],
      yawRad: 84.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.52, 0.0],
      mesh: bounceBoardRigMesh,
      rigKey: "s2_shared_bounce_board_rig",
      attachedLights: [
        {
          id: "s2_left_bounce_quad",
          name: "Left 33° White Bounce Beltline Fill",
          group: "key",
          kind: "areaAimed",
          localPos: [0.0, 0.56, 0.22],
          localTarget: [0.0, 0.68, 4.20],
          width: 2.10,
          height: 1.25,
          range: 14.0,
          radiance: scaleRgb(bounce5500, 3.85),
          twoSided: false,
        },
        {
          id: "s2_left_floor_flood_wash",
          name: "Left Floor Floods Outward Cove Wash",
          group: "rig",
          kind: "areaAimed",
          localPos: [0.0, 0.45, -1.28],
          localTarget: [0.0, 2.65, -4.40],
          width: 1.35,
          height: 0.65,
          range: 14.0,
          radiance: scaleRgb(daylight5600, 5.20),
          twoSided: false,
        },
      ],
    },
    {
      id: "s2_right_bounce_rig",
      name: "Right 33° White Bounce Board & Outward Floor Floods",
      category: "fixture",
      castShadows: true,
      translation: [3.45, 0.015, 0.28],
      yawRad: -84.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.52, 0.0],
      mesh: bounceBoardRigMesh,
      rigKey: "s2_shared_bounce_board_rig",
      attachedLights: [
        {
          id: "s2_right_bounce_quad",
          name: "Right 33° White Bounce Beltline Fill",
          group: "key",
          kind: "areaAimed",
          localPos: [0.0, 0.56, 0.22],
          localTarget: [0.0, 0.68, 4.20],
          width: 2.10,
          height: 1.25,
          range: 14.0,
          radiance: scaleRgb(bounce5500, 3.85),
          twoSided: false,
        },
        {
          id: "s2_right_floor_flood_wash",
          name: "Right Floor Floods Outward Cove Wash",
          group: "rig",
          kind: "areaAimed",
          localPos: [0.0, 0.45, -1.28],
          localTarget: [0.0, 2.65, -4.40],
          width: 1.35,
          height: 0.65,
          range: 14.0,
          radiance: scaleRgb(daylight5600, 5.20),
          twoSided: false,
        },
      ],
    },
    {
      id: "s2_left_arri_hmi",
      name: "Left Tall Blue Arri HMI Stand (Back-Cove Aimed)",
      category: "fixture",
      castShadows: true,
      translation: [-3.75, 0.015, -1.55],
      yawRad: aimLocalPlusZ([-3.75, 0.015, -1.55], backCoveAimPt),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      mesh: arriHmiStandMesh,
      rigKey: "s2_shared_blue_arri_hmi",
      attachedLights: [
        {
          id: "s2_left_hmi_ies",
          name: "Left Blue Arri HMI Back-Cyclorama Halo",
          group: "key",
          kind: "iesAimed",
          localPos: [0.0, 2.28, 0.42],
          localTarget: [0.0, 1.85, 5.20],
          iesProfileId: IesProfileId.StudioFresnelSpot,
          outerConeDeg: 44.0,
          innerConeDeg: 24.0,
          sourceRadius: 0.18,
          range: 18.0,
          intensity: scaleRgb(daylight5600, 115.0),
        },
      ],
    },
    {
      id: "s2_right_arri_hmi",
      name: "Right Tall Blue Arri HMI Stand (Back-Cove Aimed)",
      category: "fixture",
      castShadows: true,
      translation: [3.75, 0.015, -1.55],
      yawRad: aimLocalPlusZ([3.75, 0.015, -1.55], backCoveAimPt),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      mesh: arriHmiStandMesh,
      rigKey: "s2_shared_blue_arri_hmi",
      attachedLights: [
        {
          id: "s2_right_hmi_ies",
          name: "Right Blue Arri HMI Back-Cyclorama Halo",
          group: "key",
          kind: "iesAimed",
          localPos: [0.0, 2.28, 0.42],
          localTarget: [0.0, 1.85, 5.20],
          iesProfileId: IesProfileId.StudioFresnelSpot,
          outerConeDeg: 44.0,
          innerConeDeg: 24.0,
          sourceRadius: 0.18,
          range: 18.0,
          intensity: scaleRgb(daylight5600, 115.0),
        },
      ],
    },
    {
      id: "s2_left_stills_cam",
      name: "StudioKit Medium-Format Stills Camera & Tripod",
      category: "tripod",
      castShadows: true,
      translation: [-2.85, 0.0, 6.45],
      yawRad: aimStudioKitYawRad([-2.85, 0.0, 6.45], [0.0, 0.66, -0.35]),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodMediumFormatCamera,
      attachedLights: [],
    },
    {
      id: "s2_right_cinema_cam",
      name: "StudioKit Production Cinema Camera & Tripod",
      category: "tripod",
      castShadows: true,
      translation: [2.85, 0.0, 6.45],
      yawRad: aimStudioKitYawRad([2.85, 0.0, 6.45], [0.0, 0.66, -0.35]),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodProductionCamera,
      attachedLights: [],
    },
    {
      id: "s2_forecourt_slider_cam",
      name: "StudioKit Motorized Slider & Compact Cinema Camera",
      category: "tripod",
      castShadows: true,
      translation: [-4.95, 0.0, 5.55],
      yawRad: aimStudioKitYawRad([-4.95, 0.0, 5.55], [0.0, 0.66, -0.35]),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.58, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.SliderCompactCinemaCamera,
      attachedLights: [],
    },
    {
      id: "s2_video_village",
      name: "StudioKit Forecourt Video Village Monitor Cart",
      category: "workstation",
      castShadows: true,
      translation: [5.35, 0.0, 5.65],
      yawRad: aimStudioKitYawRad([5.35, 0.0, 5.65], [0.0, 0.66, -0.35]),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.95, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.VideoVillageCart,
      attachedLights: [
        {
          id: "s2_village_lcd_glow",
          name: "Forecourt Video Village 24-Inch LCD Glow",
          group: "practical",
          kind: "areaAimed",
          localPos: [-0.42, 1.42, 0.0],
          localTarget: [-1.55, 1.32, 0.0],
          width: 0.50,
          height: 0.30,
          range: 3.8,
          radiance: [1.8, 3.1, 5.2],
          twoSided: false,
        },
      ],
    },
    {
      id: "s2_forecourt_grip",
      name: "StudioKit Forecourt Apple-Boxes, Sandbag & Cable",
      category: "prop",
      castShadows: true,
      translation: [-5.65, 0.0, 6.45],
      yawRad: 26.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.GripAppleBoxPack,
      attachedLights: [],
    },
  ];

  // True 1:1 SI metric GT coupe scale: 0.74 -> 4.60m long x 1.31m tall x 1.85m wide
  const vehicles = [
    {
      id: "s2_hero_car",
      name: "Hero Coupe · Deep Obsidian Metallic",
      controllable: true,
      translation: [0.0, 0.016, -0.35],
      prevTranslation: [0.0, 0.016, -0.35],
      yawRad: -32.0 * DegToRad,
      prevYawRad: -32.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: obsidianBlackPaint,
      caliperSlot: silverCaliper,
      castShadows: true,
    },
  ];

  const built = builder.finalize();
  return finalizeEntityDefaults({
    id: 1,
    title: "Studio 2: Symmetrical Bounce HMI",
    subtitle: "Pure White 3-Wall Cove & Ceiling, Concrete Seam & Cable Snake, 33° Bounce Flats, Blue Arri HMIs & 3 Camera Rigs",
    worldBounds: { min: [-15.0, -0.3, -10.0], max: [15.0, 6.7, 12.0] },
    skyAmbientTop: [0.12, 0.13, 0.14],
    skyAmbientGround: [0.035, 0.038, 0.042],
    dustMotes: false,
    exposureEv: 0.04,
    materials,
    ...built,
    movableProps,
    vehicles,
    luminaires: [],
    cameraPresets: [
      { name: "Symmetrical Wide · Concrete Seam & Twin Bounce Rigs", position: [0.0, 1.02, 7.25], target: [0.0, 1.06, -0.35], fovDeg: 42 },
      { name: "Hero 3/4 · Obsidian Clearcoat Horizon Beltline", position: [2.45, 0.94, 3.65], target: [-0.05, 0.66, -0.35], fovDeg: 35 },
      { name: "Left 33° Bounce Board, Outward Floods & Blue HMI", position: [-1.15, 0.98, 4.15], target: [-3.65, 0.82, -0.25], fovDeg: 40 },
      { name: "Right Blue Arri HMI & Back-Cyclorama Halo", position: [1.15, 1.02, 4.15], target: [3.65, 1.12, -1.65], fovDeg: 40 },
      { name: "Forecourt BTS · 3 Camera Rigs & Video Village", position: [0.0, 1.58, 9.65], target: [0.0, 0.98, 0.35], fovDeg: 43 },
      { name: "Elevated Soundstage Symmetry Overview", position: [0.0, 2.35, 8.45], target: [0.0, 0.92, -0.45], fovDeg: 44 },
    ],
  }, lampSockets);
}

/*====================================================================================================================================
  STUDIO 3: WAREHOUSE HVAC CORNER COVE (Reference Photos 1 & 5 — 1:1 Scale Architectural Minimalism)
  - Freestanding sculptural L-corner curved white infinity cove (0.18m wall thickness, seamless white floor apron)
  - Smooth dark satin burnished warehouse concrete floor (0x23262a)
  - Moody low-key timber/steel roof trusses + galvanized rectangular & twin spiral round HVAC ductwork
  - Monumental matte-black 7.6m x 4.0m architectural overhead softbox hung on thin black rods (zero silver truss, zero floor clutter)
  - 1:1 SI metric (4.60m x 1.31m) British Racing Heritage Green hero coupe (-145 deg 3/4 front-left pose)
====================================================================================================================================*/
export function buildStudio3WarehouseCornerCove(lampSockets) {
  const materials = new StudioMaterialRegister();

  materials.materials[StudioMaterialCode.VehicleRimAlloy] = {
    ...materials.materials[StudioMaterialCode.VehicleRimAlloy],
    name: "PolishedHeritageSilverRim",
    albedo: SrgbHexToLinearRgb(0xd6dce2),
    roughness: 0.14,
    metalness: 0.96,
  };
  materials.materials[StudioMaterialCode.VehicleHeadlightOptic] = {
    ...materials.materials[StudioMaterialCode.VehicleHeadlightOptic],
    emission: [0.22, 0.24, 0.28],
  };
  materials.materials[StudioMaterialCode.VehicleTaillightOptic] = {
    ...materials.materials[StudioMaterialCode.VehicleTaillightOptic],
    emission: [0.35, 0.02, 0.02],
  };

  const darkWarehouseConcreteSlot = materials.registerCustomMaterial({
    name: "DarkBurnishedWarehouseConcrete",
    albedo: SrgbHexToLinearRgb(0x23262a),
    roughness: 0.29,
    metalness: 0.02,
    coatWeight: 0.24,
    coatRoughness: 0.26,
  });
  const cornerCoveWhiteSlot = materials.registerCustomMaterial({
    name: "SculpturalCornerCoveWhite",
    albedo: SrgbHexToLinearRgb(0xf4f5f3),
    roughness: 0.66,
    metalness: 0.0,
    coatWeight: 0.06,
    coatRoughness: 0.36,
  });
  const darkWarehouseTimberSlot = materials.registerCustomMaterial({
    name: "AgedWarehouseTimber",
    albedo: SrgbHexToLinearRgb(0x261a11),
    roughness: 0.68,
    metalness: 0.0,
  });
  const galvanizedHvacSlot = materials.registerCustomMaterial({
    name: "GalvanizedSheetMetalHvac",
    albedo: SrgbHexToLinearRgb(0x98a0a8),
    roughness: 0.28,
    metalness: 0.88,
    coatWeight: 0.14,
    coatRoughness: 0.24,
  });
  const silkDiffuserSlot = materials.registerCustomMaterial({
    name: "ArchitecturalOverheadSilk",
    albedo: [0.98, 0.99, 1.0],
    roughness: 0.88,
    metalness: 0.0,
    emission: scaleRgb(BlackbodyKelvinToLinearRgb(5550), 18.5),
  });
  const racingGreenPaint = materials.registerVehiclePaint("British Racing Heritage Green", SrgbHexToLinearRgb(0x142c1e), 0.44, 0.09, 1.0);
  const goldBronzeCaliper = materials.registerCaliperPaint("Champagne Gold Caliper", SrgbHexToLinearRgb(0xc6a355));

  const builder = createTaggedSceneBuilder();

  // Smooth dark satin burnished warehouse concrete floor (clean unjointed foreground, subtle joints only far back at Z >= 6.2m)
  builder.addMesh("Dark Burnished Warehouse Concrete Floor", "room", false, buildBurnishedConcreteFloorSurface({
    floorWidth: 48.0,
    floorDepth: 40.0,
    floorMat: darkWarehouseConcreteSlot,
    expansionJoints: true,
    jointPitch: 5.4,
    jointStartZ: 6.20,
  }));

  // Freestanding Sculptural L-Corner White Infinity Cove (1:1 proportioned to 4.60m coupe, seamless white floor apron & end-caps!)
  builder.addMesh("Freestanding L-Corner White Infinity Cove", "room", true, buildCornerCycloramaSurface({
    leftX: -6.4,
    rightX: 8.8,
    backZ: -4.9,
    frontZ: 3.95,
    wallHeight: 4.35,
    cornerRadius: 3.05,
    coveRadius: 1.65,
    wallThickness: 0.18,
    coveMat: cornerCoveWhiteSlot,
    padMat: cornerCoveWhiteSlot,
    outerMat: cornerCoveWhiteSlot,
    edgeTrim: false,
  }));

  builder.addMesh("Warehouse Timber/Steel Trusses & Galvanized HVAC Ducts", "truss", true, buildIndustrialHvacCeilingSurface({
    spanWidth: 32.0,
    spanDepth: 26.0,
    ceilingHeight: 6.75,
    ductMat: galvanizedHvacSlot,
    timberMat: darkWarehouseTimberSlot,
  }));

  // Clean Matte-Black Architectural Overhead Softbox (7.6m x 4.0m, crisp 0.20m black frame on thin rods — no truss, no floor clutter!)
  const overheadSoftboxMesh = buildArchitecturalSilkLightboxSurface({
    width: 7.6,
    depth: 4.0,
    frameHeight: 0.20,
    rimThickness: 0.078,
    suspensionDrop: 3.25,
    diffuserMat: silkDiffuserSlot,
  });

  const studioDay5550     = BlackbodyKelvinToLinearRgb(5550);
  const coolRim6000       = BlackbodyKelvinToLinearRgb(6000);
  const warehouseSkylight = BlackbodyKelvinToLinearRgb(6200);
  const heroTargetS3      = [0.25, 0.64, -0.40];

  const movableProps = [
    {
      id: "s3_overhead_silk",
      name: "Architectural Overhead Softbox (7.6×4.0m)",
      category: "softbox",
      castShadows: false,
      translation: [0.25, 3.25, -0.40],
      yawRad: -12.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.10, 0.0],
      mesh: overheadSoftboxMesh,
      attachedLights: [
        {
          id: "s3_silk_down",
          name: "Overhead Softbox Key (5550K · 7.6×4.0m)",
          group: "rig",
          kind: "areaDown",
          localPos: [0.0, -0.02, 0.0],
          width: 7.5,
          depth: 3.9,
          range: 20.0,
          radiance: scaleRgb(studioDay5550, 6.65),
          twoSided: false,
        },
        {
          id: "s3_cove_corner_wash",
          name: "L-Corner Infinity Cove Halo Wash (5550K)",
          group: "rig",
          kind: "areaAimed",
          localPos: [0.8, 0.22, 1.3],
          localTarget: [-2.1, 1.85, -3.5],
          width: 6.8,
          height: 1.5,
          range: 17.0,
          radiance: scaleRgb(studioDay5550, 2.85),
          twoSided: false,
        },
      ],
    },
    {
      id: "s3_medium_format_cam",
      name: "StudioKit Medium-Format Stills Camera & Tripod",
      category: "tripod",
      castShadows: true,
      translation: [1.65, 0.0, 7.65],
      yawRad: aimStudioKitYawRad([1.65, 0.0, 7.65], heroTargetS3),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodMediumFormatCamera,
      attachedLights: [],
    },
    {
      id: "s3_cinema_tripod_cam",
      name: "StudioKit Production Cinema Camera & Tripod",
      category: "tripod",
      castShadows: true,
      translation: [5.15, 0.0, 6.25],
      yawRad: aimStudioKitYawRad([5.15, 0.0, 6.25], heroTargetS3),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodProductionCamera,
      attachedLights: [],
    },
    {
      id: "s3_slider_cinema_cam",
      name: "StudioKit Motorized Slider & Compact Cinema Camera",
      category: "tripod",
      castShadows: true,
      translation: [-6.45, 0.0, 5.65],
      yawRad: aimStudioKitYawRad([-6.45, 0.0, 5.65], heroTargetS3),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.58, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.SliderCompactCinemaCamera,
      attachedLights: [],
    },
    {
      id: "s3_left_rim_fresnel",
      name: "StudioKit Outer-Left Barn-Door Fresnel Spot",
      category: "fixture",
      castShadows: true,
      translation: [-8.15, 0.0, 1.35],
      yawRad: aimStudioKitYawRad([-8.15, 0.0, 1.35], heroTargetS3),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.FresnelSpot,
      attachedLights: [
        {
          id: "s3_left_fresnel_ies",
          name: "Outer-Left Fresnel Haunch Rim (6000K)",
          group: "key",
          kind: "iesAimed",
          localPos: [0.58, 1.54, 0.0],
          localTarget: [8.50, 0.72, 0.0],
          iesProfileId: IesProfileId.StudioFresnelSpot,
          outerConeDeg: 32.0,
          innerConeDeg: 16.0,
          sourceRadius: 0.14,
          range: 18.0,
          intensity: scaleRgb(coolRim6000, 48.0),
        },
      ],
    },
    {
      id: "s3_right_key_parabolic",
      name: "StudioKit Outer-Right Parabolic Strobe",
      category: "fixture",
      castShadows: true,
      translation: [9.95, 0.0, 2.15],
      yawRad: aimStudioKitYawRad([9.95, 0.0, 2.15], heroTargetS3),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.ParabolicSoftbox,
      attachedLights: [
        {
          id: "s3_right_parabolic_fill",
          name: "Outer-Right Parabolic Wrap Fill (5550K)",
          group: "rig",
          kind: "areaAimed",
          localPos: [0.90, 1.54, 0.0],
          localTarget: [9.80, 0.72, 0.0],
          width: 1.05,
          height: 1.05,
          range: 18.0,
          radiance: scaleRgb(studioDay5550, 3.4),
          twoSided: false,
        },
      ],
    },
    {
      id: "s3_accent_strip_strobe",
      name: "StudioKit Foreground Strip Softbox Accent",
      category: "fixture",
      castShadows: true,
      translation: [7.15, 0.0, 5.35],
      yawRad: aimStudioKitYawRad([7.15, 0.0, 5.35], heroTargetS3),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.StripSoftbox,
      attachedLights: [
        {
          id: "s3_strip_accent_light",
          name: "Foreground Strip Softbox Beltline Kick",
          group: "key",
          kind: "areaAimed",
          localPos: [0.74, 1.52, 0.0],
          localTarget: [8.80, 0.72, 0.0],
          width: 0.36,
          height: 1.35,
          range: 16.0,
          radiance: scaleRgb(studioDay5550, 4.2),
          twoSided: false,
        },
      ],
    },
    {
      id: "s3_cstand_cutter",
      name: "StudioKit C-Stand Solid Negative-Fill Flag",
      category: "prop",
      castShadows: true,
      translation: [-7.65, 0.0, 4.15],
      yawRad: aimStudioKitYawRad([-7.65, 0.0, 4.15], heroTargetS3),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.CStandCutterFlag,
      attachedLights: [],
    },
    {
      id: "s3_grip_apple_pack",
      name: "StudioKit Apple-Boxes, Sandbag & Cable Coil",
      category: "prop",
      castShadows: true,
      translation: [6.15, 0.0, 6.85],
      yawRad: -24.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.25, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.GripAppleBoxPack,
      attachedLights: [],
    },
  ];

  // Whisper-subtle overhead warehouse glint so rafters stay dark charcoal while galvanized HVAC ducts catch metallic speculars!
  const staticRafterLights = [
    makeAimedAreaQuadLight({
      id: "s3_warehouse_rafter_fill",
      name: "Warehouse Galvanized HVAC Specular Glint",
      group: "emissive",
      center: [2.0, 6.38, 4.4],
      aimTarget: [1.4, 4.9, -1.4],
      width: 8.5,
      height: 3.2,
      radiance: scaleRgb(warehouseSkylight, 0.26),
    }),
  ];

  // True 1:1 SI metric GT coupe scale: 0.74 -> 4.60m long x 1.31m tall x 1.85m wide
  const vehicles = [
    {
      id: "s3_hero_car",
      name: "Hero Coupe · British Racing Green",
      controllable: true,
      translation: [0.25, 0.018, -0.40],
      prevTranslation: [0.25, 0.018, -0.40],
      yawRad: -145.0 * DegToRad,
      prevYawRad: -145.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: racingGreenPaint,
      caliperSlot: goldBronzeCaliper,
      castShadows: true,
    },
  ];

  const built = builder.finalize();
  return finalizeEntityDefaults({
    id: 2,
    title: "Studio 3: Warehouse HVAC Corner Cove",
    subtitle: "Sculptural L-Corner White Cove, Dark Burnished Concrete, Galvanized HVAC, 7.6×4.0m Softbox, 3 Camera Rigs & 9 Studio Props",
    worldBounds: { min: [-14.5, -0.3, -10.5], max: [15.5, 7.2, 12.0] },
    skyAmbientTop: [0.022, 0.025, 0.028],
    skyAmbientGround: [0.010, 0.011, 0.013],
    dustMotes: false,
    exposureEv: 0.04,
    materials,
    ...built,
    movableProps,
    vehicles,
    luminaires: staticRafterLights,
    cameraPresets: [
      { name: "Warehouse L-Corner Cove & Exposed HVAC", position: [-3.55, 1.12, 6.65], target: [0.55, 1.35, -0.55], fovDeg: 42 },
      { name: "Architectural Corner Pad · 3/4 Perspective", position: [3.45, 1.15, 5.35], target: [-0.05, 0.98, -0.45], fovDeg: 39 },
      { name: "Hero 3/4 · British Racing Green Clearcoat", position: [-2.45, 0.92, 3.15], target: [0.25, 0.64, -0.40], fovDeg: 35 },
      { name: "Low Slider Camera · Rear Haunch & Cove Curve", position: [-5.55, 0.80, 4.85], target: [0.25, 0.72, -0.40], fovDeg: 36 },
      { name: "Warehouse Multi-Camera & Lighting BTS Wide", position: [-3.85, 1.68, 9.85], target: [0.45, 1.05, 0.25], fovDeg: 44 },
      { name: "Galvanized Spiral HVAC & Softbox Silhouette", position: [-3.25, 1.28, 5.85], target: [1.15, 3.45, -0.95], fovDeg: 44 },
    ],
  }, lampSockets);
}

export const StudioLobbyCatalog = [
  { index: 6, shortLabel: "Carrier · Track Arena", title: "CVN-74: Naval Carrier Track Arena" },
  { index: 0, shortLabel: "Studio 1 · Editorial BTS", title: "Studio 1: Editorial BTS Cyclorama" },
  { index: 1, shortLabel: "Studio 2 · Twin Bounce HMI", title: "Studio 2: Symmetrical Bounce HMI" },
  { index: 2, shortLabel: "Studio 3 · Warehouse HVAC", title: "Studio 3: Warehouse HVAC Corner Cove" },
  { index: 3, shortLabel: "Classic 1 · 3-Car Cyclorama", title: "Classic 1: Cyclorama Studio" },
  { index: 4, shortLabel: "Classic 2 · Forest Stage", title: "Classic 2: Forest Soundstage" },
  { index: 5, shortLabel: "Classic 3 · Pit Garage", title: "Classic 3: Racing Pit Garage" },
];

/*====================================================================================================================================
  LOBBY 6: CVN-74 NAVAL SUPERCARRIER MOTORSPORT TRAINING ARENA ("THE ULTIMATE RACETRACK" FLIGHT-DECK CIRCUIT)
  - Full 184m x 52m Nimitz/Ford-inspired naval supercarrier at sea (zero aircraft — dedicated closed-loop FIA training circuit!)
  - Continuous 8.4m high-grip tarmac circuit with crisp white boundary stripes, dashed centerline, 3D beveled red/white FIA
    sawtooth apex & exit curbs, braking-zone distance boards (150/100/50m), rubber groove & drift skid arcs, checkered Start/Finish
    line, overhead FIA starting-light gantry, P1-P6 starting grid boxes, and armored Starboard Pit Lane with 3 training bays
  - Realistic Haze-Grey flared warship hull, waterline boot-topping, under-deck sponson girders, flush deck-edge elevators,
    recessed catwalks, life-raft canisters, Mk-15 Phalanx CIWS white radomes, RIM-116 RAM launchers, JBDs & "74" Island Tower
====================================================================================================================================*/
export function buildCarrierTrackTrainingArena(lampSockets) {
  const C = StudioMaterialCode;
  const materials = new StudioMaterialRegister();

  // Calibrate built-in stadium flood diffuser, warm hangar bay lamps & forged motorsport rims
  materials.materials[C.EmissiveDiffuser] = {
    ...materials.materials[C.EmissiveDiffuser],
    name: "NavalStadiumFloodAperture",
    albedo: [0.98, 0.99, 1.0],
    roughness: 0.22,
    emission: scaleRgb(BlackbodyKelvinToLinearRgb(5750), 16.0),
    flags: MaterialFlag.EmissiveSurface,
  };
  materials.materials[C.KitLampEmissive] = {
    ...materials.materials[C.KitLampEmissive],
    name: "HangarBaySodiumStripGlow",
    albedo: [1.0, 0.86, 0.62],
    roughness: 0.28,
    emission: scaleRgb(BlackbodyKelvinToLinearRgb(3500), 9.5),
    flags: MaterialFlag.EmissiveSurface,
  };
  materials.materials[C.VehicleRimAlloy] = {
    ...materials.materials[C.VehicleRimAlloy],
    name: "ForgedMotorsportBiToneRim",
    albedo: SrgbHexToLinearRgb(0xc2cad4),
    roughness: 0.15,
    metalness: 0.95,
  };
  materials.materials[C.VehicleGlass] = {
    ...materials.materials[C.VehicleGlass],
    name: "TintedMarineAndCabinGlass",
    albedo: SrgbHexToLinearRgb(0x4c7378),
    roughness: 0.04,
    ior: 1.52,
    flags: MaterialFlag.ThinDielectric,
  };

  // Custom Naval Warship, Living Ocean & FIA Track Materials (strictly slots 46..60 -> 61/64, well below sentinels 62 & 63!)
  const oceanWater = materials.registerCustomMaterial({
    name: "LivingPacificOceanWater",
    albedo: SrgbHexToLinearRgb(0x072038),
    roughness: 0.06,
    metalness: 0.0,
    ior: 1.333,
    specularWeight: 1.0,
    flags: MaterialFlag.OceanWater,
  });
  const hazeGreyHull = materials.registerCustomMaterial({
    name: "UsNavyHazeGrey26270",
    albedo: SrgbHexToLinearRgb(0x737d88),
    roughness: 0.50,
    metalness: 0.22,
  });
  const hazeGreyHullAlt = materials.registerCustomMaterial({
    name: "UsNavyPlatedStrakeGrey",
    albedo: SrgbHexToLinearRgb(0x636d78),
    roughness: 0.56,
    metalness: 0.25,
  });
  const hazeGreyDark = materials.registerCustomMaterial({
    name: "NavalStructuralRibSteel",
    albedo: SrgbHexToLinearRgb(0x3a414b),
    roughness: 0.52,
    metalness: 0.36,
  });
  const nonSkidDeck = materials.registerCustomMaterial({
    name: "CarrierMs440gNonSkidDeck",
    albedo: SrgbHexToLinearRgb(0x282d35),
    roughness: 0.82,
    metalness: 0.06,
  });
  const nonSkidDeckAlt = materials.registerCustomMaterial({
    name: "CarrierWeatheredNonSkidStrip",
    albedo: SrgbHexToLinearRgb(0x22272e),
    roughness: 0.86,
    metalness: 0.05,
  });
  const trackAsphalt = materials.registerCustomMaterial({
    name: "CarrierFiaGripTarmac",
    albedo: SrgbHexToLinearRgb(0x16191f),
    roughness: 0.38,
    metalness: 0.02,
    coatWeight: 0.20,
    coatRoughness: 0.26,
  });
  const rubberGroove = materials.registerCustomMaterial({
    name: "RubberizedApexRacingLine",
    albedo: SrgbHexToLinearRgb(0x0b0d11),
    roughness: 0.26,
    coatWeight: 0.28,
    coatRoughness: 0.20,
  });
  const islandNumeralWhite = materials.registerCustomMaterial({
    name: "FloodlitIsland74Numeral",
    albedo: [0.98, 0.99, 1.0],
    roughness: 0.36,
    emission: [1.35, 1.32, 1.26],
  });
  const redBeaconGlow = materials.registerCustomMaterial({
    name: "FiaStartAndMastheadRedSignal",
    albedo: [0.95, 0.12, 0.08],
    roughness: 0.22,
    emission: [12.5, 0.55, 0.35],
    flags: MaterialFlag.EmissiveSurface,
  });
  const greenStartGlow = materials.registerCustomMaterial({
    name: "FiaGreenAndIflolsDatumSignal",
    albedo: [0.12, 0.95, 0.25],
    roughness: 0.22,
    emission: [0.45, 11.5, 1.65],
    flags: MaterialFlag.EmissiveSurface,
  });

  // 4 Fleet Automotive Clearcoat Liveries (slots 57..60)
  const austinGoldPaint   = materials.registerVehiclePaint("Austin Gold Metallic", SrgbHexToLinearRgb(0xd6a319), 0.74, 0.11, 1.0);
  const apexCrimsonPaint  = materials.registerVehiclePaint("Guards Apex Crimson",  SrgbHexToLinearRgb(0xc81d25), 0.45, 0.11, 1.0);
  const navalStealthPaint = materials.registerVehiclePaint("Naval Tactical Grey",  SrgbHexToLinearRgb(0x4c5560), 0.52, 0.17, 0.90);
  const interceptorWhite  = materials.registerVehiclePaint("Interceptor Pace White", SrgbHexToLinearRgb(0xf1f4f8), 0.14, 0.12, 1.0);

  const carrierMatRefs = {
    oceanWater,
    hazeGreyHull,
    hazeGreyHullAlt,
    hazeGreyDark,
    nonSkidDeck,
    nonSkidDeckAlt,
    trackAsphalt,
    rubberGroove,
    islandNumeralWhite,
    floodEmissive: C.EmissiveDiffuser,
    priFlyConsoleGlow: C.TetherScreen,
    redBeaconGlow,
    greenStartGlow,
    hangarWarmGlow: C.KitLampEmissive,
  };

  const builder = createTaggedSceneBuilder();
  builder.addMesh("Living Pacific Ocean Surface", "exterior", false, buildCarrierOceanSurface(carrierMatRefs), false);
  builder.addMesh("CVN-74 Smooth CAD Hull, Gold Anchors, Hangars & 4 Elevators", "exterior", true, buildCarrierWarshipHullSurface(carrierMatRefs), true);
  builder.addMesh("Nimitz Flight Deck, Naval Markings, 388m 9-Turn GP Circuit & Pit Lane", "carrier_deck", true, buildCarrierDeckAndTrackSurface(carrierMatRefs), true);
  const { islandAndRiggingMesh, fineDetailMesh, emissivePanelsMesh } = buildCarrierIslandAndRiggingSurface(carrierMatRefs);
  builder.addMesh("CVN-74 Island, Aft SPS-49 Radar Tower, CIWS Sponsons & Catwalks", "carrier_superstructure", true, islandAndRiggingMesh, true);
  builder.addMesh("Bridge Mullions, Lattice Topmast, Start Gantry, Guardrails & Drift Marks", "rigging", true, fineDetailMesh, false);
  builder.addMesh("Island Floodbars, Hangar Strips, IFLOLS & Start Gantry Signals", "emissive_architecture", false, emissivePanelsMesh, true);

  const heroGridTarget = [8.85, 0.66, 13.80];
  const sponsonDriftTarget = [-22.20, 0.66, -34.50];

  // 15 Gizmo-Movable StudioKit Camera Rigs, Naval Flight-Deck Crane & Motorsport Pit/Track Props
  const movableProps = [
    {
      id: "c74_pitwall_cinema_cam",
      name: "StudioKit Pit-Wall Broadcast Cinema Camera",
      category: "tripod",
      castShadows: true,
      translation: [13.45, 0.012, 10.60],
      yawRad: aimStudioKitYawRad([13.45, 0.012, 10.60], heroGridTarget),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodProductionCamera,
      attachedLights: [],
    },
    {
      id: "c74_island_stills_cam",
      name: "StudioKit Pri-Fly Apron Medium-Format Camera",
      category: "tripod",
      castShadows: true,
      translation: [13.65, 0.012, -7.20],
      yawRad: aimStudioKitYawRad([13.65, 0.012, -7.20], [7.2, 0.66, -2.0]),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodMediumFormatCamera,
      attachedLights: [],
    },
    {
      id: "c74_sponson_slider_cam",
      name: "StudioKit Port Sponson Cliff Slider Camera",
      category: "tripod",
      castShadows: true,
      translation: [-27.80, 0.012, -29.50],
      yawRad: aimStudioKitYawRad([-27.80, 0.012, -29.50], sponsonDriftTarget),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.58, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.SliderCompactCinemaCamera,
      attachedLights: [],
    },
    {
      id: "c74_bow_mirrorless_cam",
      name: "StudioKit Bow Hairpin Telemetry Camera",
      category: "tripod",
      castShadows: true,
      translation: [11.80, 0.012, -74.00],
      yawRad: aimStudioKitYawRad([11.80, 0.012, -74.00], [0.6, 0.66, -87.5]),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TripodMirrorlessCamera,
      attachedLights: [],
    },
    {
      id: "c74_naval_tilly_crane",
      name: "StudioKit Naval Flight-Deck 'Tilly' Salvage Crane",
      category: "prop",
      castShadows: true,
      translation: [21.80, 0.008, -50.50],
      yawRad: 132.0 * DegToRad,
      scale: 0.82,
      gizmoPivotLocal: [0.0, 1.85, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.NavalTillyCrane,
      attachedLights: [],
    },
    {
      id: "c74_fuel_manifold_skid",
      name: "StudioKit Elevator #2 Fuel & Telemetry Manifold Skid",
      category: "prop",
      castShadows: true,
      translation: [24.80, 0.010, -18.00],
      yawRad: 90.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.75, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.NavalManifoldSkid,
      attachedLights: [],
    },
    {
      id: "c74_slalom_gate_1",
      name: "StudioKit Switchback Precision Slalom Gate · Entry",
      category: "prop",
      castShadows: true,
      translation: [-9.80, 0.014, 9.50],
      yawRad: -32.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.SlalomGatePylons,
      attachedLights: [],
    },
    {
      id: "c74_slalom_gate_2",
      name: "StudioKit Aft Runway Chicane Slalom Gate · Exit",
      category: "prop",
      castShadows: true,
      translation: [-9.60, 0.014, 37.50],
      yawRad: 26.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.SlalomGatePylons,
      attachedLights: [],
    },
    {
      id: "c74_pit_entry_cone",
      name: "StudioKit Pit-Entry Commitment Warning Cone",
      category: "prop",
      castShadows: true,
      translation: [12.75, 0.012, 28.80],
      yawRad: 0.0,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.35, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.WarningCone,
      attachedLights: [],
    },
    {
      id: "c74_pit_exit_pylon",
      name: "StudioKit Pit-Exit Blend Line Pylon",
      category: "prop",
      castShadows: true,
      translation: [12.75, 0.012, -27.80],
      yawRad: 0.0,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.30, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.RacingPylon,
      attachedLights: [],
    },
    {
      id: "c74_telemetry_village",
      name: "StudioKit Track Marshal Telemetry Monitor Cart",
      category: "workstation",
      castShadows: true,
      translation: [14.15, 0.012, 5.80],
      yawRad: aimStudioKitYawRad([14.15, 0.012, 5.80], [7.2, 0.8, 5.8]),
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.95, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.VideoVillageCart,
      attachedLights: [
        {
          id: "c74_telemetry_lcd",
          name: "Track Timing Telemetry LCD Glow",
          group: "practical",
          kind: "areaAimed",
          localPos: [-0.42, 1.42, 0.0],
          localTarget: [-1.60, 1.32, 0.0],
          width: 0.52,
          height: 0.32,
          range: 4.5,
          radiance: [1.8, 3.6, 5.8],
          twoSided: false,
        },
      ],
    },
    {
      id: "c74_pit_nitrogen_cart",
      name: "StudioKit Pit Lane Nitrogen Wheel-Gun Trolley",
      category: "prop",
      castShadows: true,
      translation: [18.95, 0.012, 5.60],
      yawRad: -90.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.72, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.GasCylinderTrolley,
      attachedLights: [],
    },
    {
      id: "c74_pit_tyre_rack",
      name: "StudioKit Pit Lane Slick-Tyre Carousel",
      category: "prop",
      castShadows: true,
      translation: [18.85, 0.012, -8.20],
      yawRad: 90.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 1.15, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.TyreCarouselRack,
      attachedLights: [],
    },
    {
      id: "c74_pit_tool_chest",
      name: "StudioKit Pit Crew Rolling Tool Cabinet",
      category: "prop",
      castShadows: true,
      translation: [18.95, 0.012, -3.60],
      yawRad: 180.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.55, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.RollingToolCabinet,
      attachedLights: [],
    },
    {
      id: "c74_pit_floor_jack",
      name: "StudioKit Pit Stall Hydraulic Quick-Jack",
      category: "prop",
      castShadows: true,
      translation: [15.05, 0.012, -1.50],
      yawRad: 32.0 * DegToRad,
      scale: 1.0,
      gizmoPivotLocal: [0.0, 0.22, 0.0],
      studioKitRig: STUDIO_KIT_RIGS.HydraulicFloorJack,
      attachedLights: [],
    },
  ];

  // True Collimated Maritime Golden-Hour Sunlight (casts crisp BVH4 shadows across the entire 208m carrier & sea!)
  // + Open Hangar Bay Warm Sodium/LED Portals + Island '74' Framing Spots + Stadium Floodlight Banks
  const flood5800  = BlackbodyKelvinToLinearRgb(5800);
  const hangar3500 = BlackbodyKelvinToLinearRgb(3500);
  const staticCarrierLights = [
    makeDirectionalSunLight({
      id: "c74_golden_hour_sun",
      name: "Golden-Hour Pacific Sun (Collimated BVH4 Solar Shadows)",
      group: "key",
      sunDirection: [-0.624695, 0.341882, -0.702081],
      angularRadius: 0.0095,
      irradiance: [4.35, 3.45, 2.45],
      solarDistance: 1200.0,
    }),
    makeAimedAreaQuadLight({
      id: "c74_island_74_port_wash",
      name: "CVN-74 Island Port Numeral '74' Spotbar",
      group: "emissive",
      center: [19.15, 8.38, 0.80],
      aimTarget: [20.40, 5.90, 0.80],
      width: 6.8,
      height: 0.45,
      radiance: scaleRgb(flood5800, 9.5),
    }),
    makeAimedAreaQuadLight({
      id: "c74_island_74_stbd_wash",
      name: "CVN-74 Island Ocean-Side Numeral '74' Spotbar",
      group: "emissive",
      center: [27.85, 8.38, 0.80],
      aimTarget: [26.60, 5.90, 0.80],
      width: 6.8,
      height: 0.45,
      radiance: scaleRgb(flood5800, 9.5),
    }),
    makeAimedAreaQuadLight({
      id: "c74_hangar_bay1_glow",
      name: "Open Hangar Bay #1 Interior Sodium/LED Spill",
      group: "practical",
      center: [15.0, -1.6, -35.5],
      aimTarget: [24.8, -7.2, -35.5],
      width: 12.0,
      height: 2.2,
      radiance: scaleRgb(hangar3500, 5.6),
    }),
    makeAimedAreaQuadLight({
      id: "c74_hangar_bay2_glow",
      name: "Open Hangar Bay #2 Interior Sodium/LED Spill",
      group: "practical",
      center: [15.0, -1.6, 31.5],
      aimTarget: [24.8, -4.0, 31.5],
      width: 12.0,
      height: 2.2,
      radiance: scaleRgb(hangar3500, 5.6),
    }),
    makeAimedAreaQuadLight({
      id: "c74_hangar_bay3_port_glow",
      name: "Open Port Hangar Bay #3 Interior Spill",
      group: "practical",
      center: [-13.8, -1.6, 40.5],
      aimTarget: [-23.5, -7.2, 40.5],
      width: 10.5,
      height: 2.0,
      radiance: scaleRgb(hangar3500, 5.0),
    }),
    makeAimedAreaQuadLight({
      id: "c74_grid_mast_flood",
      name: "Starting Grid High-Mast Stadium Floodlight",
      group: "rig",
      center: [19.2, 15.2, 22.2],
      aimTarget: [7.2, 0.3, 14.0],
      width: 2.4,
      height: 0.85,
      radiance: scaleRgb(flood5800, 12.5),
    }),
    makeAimedAreaQuadLight({
      id: "c74_sponson_mast_flood",
      name: "Port Sponson Switchbacks High-Mast Floodlight",
      group: "rig",
      center: [-27.0, 13.8, -7.8],
      aimTarget: [-16.5, 0.3, -24.0],
      width: 2.4,
      height: 0.85,
      radiance: scaleRgb(flood5800, 11.5),
    }),
  ];

  // 4 Fleet Vehicles (1:1 SI Metric Scale = 0.74 -> 4.60m x 1.31m x 1.85m; Hero Car WASD-Driveable around the ENTIRE Carrier!)
  const vehicles = [
    {
      id: "c74_hero_car",
      name: "Hero GT #74 · Austin Gold Metallic (Pole P1 · Driveable)",
      controllable: true,
      lampsActive: true,
      translation: [8.85, 0.016, 13.80],
      prevTranslation: [8.85, 0.016, 13.80],
      yawRad: 90.0 * DegToRad,
      prevYawRad: 90.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: austinGoldPaint,
      caliperSlot: C.SafetyYellow,
      castShadows: true,
    },
    {
      id: "c74_pace_grid_car",
      name: "Interceptor GT #01 · Alpine Pace White (Grid P2)",
      controllable: false,
      lampsActive: true,
      translation: [5.55, 0.016, 18.20],
      prevTranslation: [5.55, 0.016, 18.20],
      yawRad: 90.0 * DegToRad,
      prevYawRad: 90.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: interceptorWhite,
      caliperSlot: C.VehicleBrakeCaliper,
      castShadows: true,
    },
    {
      id: "c74_apex_chaser",
      name: "Apex Chaser #12 · Guards Crimson (Port Sponson Cliff Apex)",
      controllable: false,
      lampsActive: true,
      translation: [-22.20, 0.016, -34.50],
      prevTranslation: [-22.20, 0.016, -34.50],
      yawRad: -58.0 * DegToRad,
      prevYawRad: -58.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: apexCrimsonPaint,
      caliperSlot: C.SafetyYellow,
      castShadows: true,
    },
    {
      id: "c74_stealth_pit_car",
      name: "Telemetry Mule #04 · Naval Tactical Grey (Island Pit Box)",
      controllable: false,
      lampsActive: true,
      translation: [16.95, 0.014, 2.00],
      prevTranslation: [16.95, 0.014, 2.00],
      yawRad: 90.0 * DegToRad,
      prevYawRad: 90.0 * DegToRad,
      scale: 0.74,
      bodyPaintSlot: navalStealthPaint,
      caliperSlot: C.VehicleBrakeCaliper,
      castShadows: true,
    },
  ];

  const built = builder.finalize();
  return finalizeEntityDefaults({
    id: 6,
    title: "CVN-74: Naval Carrier Track Arena",
    subtitle: "Nimitz-Class CVN-74 Supercarrier on Living Pacific Ocean · 9-Turn 388m GP Circuit, 4 Elevators, '74' Island & Aft Radar Tower",
    maritimeEnvironment: true,
    worldBounds: { min: [-52.0, -17.0, -112.0], max: [52.0, 46.0, 112.0] },
    zFar: 1800.0,
    maxOrbitDistance: 280.0,
    driveSpeedMultiplier: 3.4,
    clampDrivePosition: clampCarrierDeckDrivePosition,
    skyAmbientTop: [0.20, 0.36, 0.66],
    skyAmbientGround: [0.075, 0.115, 0.175],
    dustMotes: false,
    exposureEv: 0.04,
    materials,
    ...built,
    movableProps,
    vehicles,
    luminaires: staticCarrierLights,
    cameraPresets: [
      { name: "CVN-74 Nimitz Warship, Bow '74' & 9-Turn GP Vista", position: [-42.0, 26.0, -138.0], target: [2.0, -1.0, -18.0], fovDeg: 42 },
      { name: "Pole Grid, Box-Truss Gantry, Island '74' & Pit Lane", position: [9.40, 2.55, 24.50], target: [7.60, 2.40, -12.0], fovDeg: 46 },
      { name: "Hurricane Bow '74', Gold Anchors & Andaman Sea Angle", position: [-3.5, 9.20, -140.0], target: [2.8, 3.6, -40.0], fovDeg: 36 },
      { name: "Port Angled-Deck Sponson Switchbacks & Pacific Sea", position: [-38.5, 7.40, -10.5], target: [-15.5, 0.35, -26.5], fovDeg: 44 },
      { name: "Starboard Elevators, Hangars, Island '74' & Aft Tower", position: [74.0, 14.5, -2.0], target: [20.0, 3.5, 2.0], fovDeg: 46 },
      { name: "Pri-Fly Air-Boss Overlook & Chevron Hairpin Islands", position: [17.8, 14.8, 4.2], target: [-6.5, 0.2, -32.0], fovDeg: 46 },
    ],
  }, lampSockets);
}

export function buildLobbyByIndex(lobbyIndex, lampSockets) {
  switch (lobbyIndex) {
    case 0: return buildStudio1EditorialBts(lampSockets);
    case 1: return buildStudio2SymmetricalBounceHmi(lampSockets);
    case 2: return buildStudio3WarehouseCornerCove(lampSockets);
    case 3: return finalizeEntityDefaults({ ...buildLobby1Cyclorama(lampSockets), id: 3, title: "Classic 1: Cyclorama Studio" }, lampSockets);
    case 4: return finalizeEntityDefaults({ ...buildLobby2ForestStage(lampSockets), id: 4, title: "Classic 2: Forest Soundstage" }, lampSockets);
    case 5: return finalizeEntityDefaults(buildLobby3RacingGarage(lampSockets), lampSockets);
    case 6:
    default: return buildCarrierTrackTrainingArena(lampSockets);
  }
}
