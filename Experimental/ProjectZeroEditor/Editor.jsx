import {
  Prefix as FracturePrefix,
  Publish as PublishFracture,
  Describe as DescribeFracture,
  Normalize as NormalizeFracture,
  OpenFracture,
  ReadRecord as ReadFracture,
} from "../FractureEditor/FractureSpecification.js";
import { CloudProperties, CloudEdit } from "./CloudSpecification.js";
import {
  HeightFogChanges,
  NormalizeHeightFogValues,
  WithoutHeightFogDuplicates,
} from "./HeightFogSpecification.js";
import { LightContextDefaults } from "./LightSpecification.js";
import ReferencePanel, {
  EnsureReferenceLights,
  PrepareLightRows,
  ReferenceLights,
  HasReferencePanel,
} from "./ReferencePanel.jsx";
import FolderInspector from "./FolderInspector.jsx";
import { FolderInventory } from "./FolderInventory.mjs";
import DiagnosticsCard from "./DiagnosticsCard.jsx";
import { BrowserFPS } from "./BrowserTiming.js";
import {
  EnsureEditorCamera,
  IsEditorCamera,
  ConsolidateAtmosphere,
  ConsolidateAtmosphereValues,
  ConsolidateAtmosphereFlags,
} from "./ScenePolicy.js";
import WindEditor from "./WindPanel.jsx";
import AssetPanel from "./AssetPanel.jsx";
import { RestoreAssets } from "./AssetDepot.js";
import MaterialPanel from "./MaterialPanel.jsx";
import { ResolveMaterial, ChangeChannel } from "./MaterialSpecification.js";
import {
  ApplyToActiveColourSlot,
  GetActiveColourSlot,
} from "./ColourCodex.js";
import ShaderPanel from "./ShaderPanel.jsx";
import React, { useState, useEffect, useRef, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { Inspector, Icon, Glyph, Panels } from "./Inspectors.jsx";
import Notch from "./Notch.jsx";
import ActionIcon from "./ActionIcon.jsx";
import ConstructPanel from "./ConstructPanel.jsx";
import CheckerViewport, { PreviewVisible } from "./CheckerViewport.jsx";
import StudioViewport from "./StudioViewport.jsx";
import {
  StudioVehicleInspector,
  StudioProceduralInspector,
  StudioTRexInspector,
  StudioCameraExtensionCard,
  StudioLightExtensionCard,
} from "./StudioInspectorPanel.jsx";
import {
  StudioLevels,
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
  IsStudioLobbyLevel,
  IsStudioTrainingLevel,
  ConfiguratorPresets,
  ComputeTripodMountHeight,
  ComputeAimAngles,
  HeroCarAimTarget,
  ResolveStudioHierarchy,
} from "./StudioLobbyScene.js";
import "./Editor.css";
const InitialRows = [
  ["showcase", "Showcase", "group", "folder-scene", null, "Scene collection"],
  ["cube", "Cube", "geometry", "editor-cube", "showcase", "Geometry"],
  ["sphere", "Sphere", "geometry", "editor-sphere", "showcase", "Geometry"],
  [
    "cylinder",
    "Cylinder",
    "geometry",
    "editor-cylinder",
    "showcase",
    "Geometry",
  ],
  ["torus", "Torus", "geometry", "editor-torus", "showcase", "Geometry"],
  ["cone", "Cone", "geometry", "editor-cone", "showcase", "Geometry"],
  ["cameras", "Cameras", "group", "camera", null, "Camera collection"],
  [
    "camera",
    "Editor Camera",
    "camera",
    "camera",
    "cameras",
    "Permanent editor navigation camera · not a scene render camera",
  ],
  [
    "cine",
    "Cine Camera",
    "camera",
    "camera",
    "cameras",
    "Inactive optical study",
  ],
  [
    "post",
    "Post Process",
    "post",
    "environment-exposure",
    "cameras",
    "Post processing",
  ],
  ["world", "World", "group", "folder-world", null, "Environment"],
  [
    "atmosphere",
    "Atmosphere",
    "atmosphere",
    "sky-scattering",
    "world",
    "Procedural sky",
  ],
  ["sun", "Sun", "sun", "sun", "world", "Directional light"],
  ["flare", "Lens Flare", "flare", "lens-flare", "sun", "Sun optical effect"],
  ["moon", "Moons", "moon", "moon", "world", "Lunar bodies · four slots"],
  [
    "stars",
    "Stars",
    "stars",
    "outliner-stars",
    "world",
    "Catalogue field · scintillation · celestial pole",
  ],
  [
    "wind",
    "Wind",
    "wind",
    "wind",
    "world",
    "Wind / Air · shared advection field",
  ],
  [
    "height-fog",
    "Height Fog",
    "height-fog",
    "fog",
    "world",
    "Height fog · exponential vertical density",
  ],
  [
    "aerial-fog",
    "Atmospheric Fog",
    "aerial-fog",
    "fog",
    "world",
    "Aerial perspective · surface-distance fog",
  ],
  [
    "local-fog",
    "Local Fog",
    "local-fog",
    "local-fog",
    "world",
    "Local volumetric fog · bounded medium",
  ],
  ["clouds", "Clouds", "clouds", "clouds", "world", "Global cloud layer"],
  [
    "precipitation",
    "Precipitation",
    "precipitation",
    "outliner-precipitation",
    "clouds",
    "Clouds / Precipitation · world-space simulation",
  ],
  [
    "local-cloud",
    "Local Cloud",
    "local-cloud",
    "local-cloud",
    "world",
    "Bounded volumetric clouds",
  ],
  [
    "rainbow",
    "Rainbow",
    "rainbow",
    "rainbow",
    "atmosphere",
    "Rainbow · liquid-water optics",
  ],
  ["lighting", "Lighting", "group", "folder-generic", null, "Light collection"],
  ["light", "Area Light", "light", "editor-area-light", "lighting", "Light"],
].map(([Id, Name, Panel, Icon, Parent, Description]) => ({
  Id,
  Name,
  Panel,
  Icon,
  Parent,
  Description,
}));
const DefaultSettings = {
  GI: 2,
  Reflection: 2,
  AA: true,
  FPS: false,
  Notifications: true,
  Quality: 2,
  Patches: false,
  Raytracing: true,
  Scale: 100,
};
const DebugViews = [
  "Off",
  "Depth",
  "Visibility ID",
  "Motion Vectors",
  "Cluster ID",
  "HiZ (level 3)",
  "Albedo",
  "Normal",
  "Roughness",
  "Metalness",
  "Shading Normal",
  "Reservoir M",
  "Reservoir W",
  "Reservoir Age",
  "Patch Tiles",
  "Tiles + Wireframe",
];
const StorageKey = "Frontier.ProjectZeroStudioLobby.v8";
function Restore() {
  try {
    return JSON.parse(localStorage.getItem(StorageKey)) || {};
  } catch {
    return {};
  }
}
function OutlinerValue(Row, Record, Label) {
  const Stored = Record?.[Label];
  if (Stored !== undefined) return Stored;
  return Panels[Row.Panel]?.find((Field) => Field.Label === Label)?.Default;
}
function CompactNumber(Value, Digits = 1) {
  const NumberValue = Number(Value);
  if (!Number.isFinite(NumberValue)) return "—";
  return NumberValue.toLocaleString("en-US", {
    maximumFractionDigits: Digits,
  });
}
function CompactPosition(Value) {
  const Position = Array.isArray(Value) ? Value : [0, 0, 0];
  return Position.map((Axis) => CompactNumber(Axis, 1)).join(",");
}
function OutlinerMetadata(Row, Record = {}, Rows = []) {
  const V = (Label) => OutlinerValue(Row, Record, Label);
  const LightProperties = {
    ...(LightContextDefaults[Row.ReferencePreset] || {}),
    ...(Record.ReferenceInspector?.Properties || {}),
  };
  const Position = LightProperties.pos || Record.Position || [0, 0, 0];
  if (IsEditorCamera(Row)) return "Editor · permanent";
  if (Row.Panel === "group") {
    const Count = Rows.filter((Item) => Item.Parent === Row.Id).length;
    return Count + (Count === 1 ? " item" : " items");
  }
  if (Row.Panel === "studio-vehicle") {
    return (
      (Record.PaintHex || "#111319") +
      " · " +
      CompactNumber(Record.Scale ?? 0.76, 2) +
      "× · " +
      CompactPosition(Record.Position || [0, 0, 0])
    );
  }
  if (Row.Panel === "studio-trex") {
    return (
      (Record.GaitMode || "patrol") +
      " · 59 bones · " +
      CompactPosition(Record.Position || [0, 0, 0])
    );
  }
  if (Row.Panel === "studio-procedural") {
    const Kind = Record.ProceduralKind || "studio.prop";
    if (Kind === "studio.tripod") {
      return (
        "studio.tripod · mount " +
        ComputeTripodMountHeight(Record).toFixed(2) +
        " m"
      );
    }
    if (Kind === "studio.light_fixture") {
      return (
        (Record.FixtureStyle || "Light Fixture") +
        " · " +
        CompactNumber(Record.ApertureWidth ?? 1.5, 1) +
        "×" +
        CompactNumber(Record.ApertureHeight ?? 1.2, 1) +
        " m"
      );
    }
    if (Kind === "studio.cinema_camera") {
      return Record.CameraStyle || "Cinema Camera";
    }
    if (Kind === "studio.ambient") {
      return "EV " + CompactNumber(Record.Exposure ?? 1.16, 2) + " · ACES";
    }
    return Kind + " · " + CompactPosition(Record.Position || [0, 0, 0]);
  }
  if (Row.Panel === "geometry")
    return "Position " + CompactPosition(Position) + " m";
  if (Row.Panel === "camera")
    return (
      CompactNumber(V("Focal Length"), 0) +
      " mm · f/" +
      CompactNumber(V("Aperture"))
    );
  if (Row.Panel === "post")
    return (
      "EV " +
      (V("EV Compensation") >= 0 ? "+" : "") +
      CompactNumber(V("EV Compensation"))
    );
  if (Row.Panel === "atmosphere")
    return (
      "Mie " +
      CompactNumber(V("Mie")) +
      "× · ozone " +
      CompactNumber(V("Ozone"))
    );
  if (Row.Panel === "sun")
    return (
      CompactNumber(V("Intensity")) +
      "× · " +
      CompactNumber(V("Angular Diameter"), 2) +
      "°"
    );
  if (Row.Panel === "flare")
    return (
      CompactNumber(V("Intensity")) +
      "× · " +
      CompactNumber(V("Ghosts"), 0) +
      " ghosts"
    );
  if (Row.Panel === "moon") {
    const Phase = Record["moon0:Phase"] ?? V("Phase");
    return (
      "Lunar phase " +
      CompactNumber(Phase * 360, 0) +
      "° · " +
      CompactNumber(Phase * 100, 0) +
      "%"
    );
  }
  if (Row.Panel === "stars")
    return (
      CompactNumber(V("Limiting magnitude")) +
      " mag · " +
      CompactNumber(V("Brightness")) +
      "×"
    );
  if (Row.Panel === "wind")
    return (
      CompactNumber(V("Speed")) +
      " m/s · " +
      CompactNumber(V("Bearing"), 0) +
      "°"
    );
  if (Row.Panel === "height-fog")
    return (
      CompactNumber(V("Density"), 2) +
      "× · " +
      CompactNumber(V("Falloff Height"), 0) +
      " m"
    );
  if (Row.Panel === "aerial-fog")
    return (
      CompactNumber(V("Density")) +
      "× · starts " +
      CompactNumber(V("Start"), 0) +
      " m"
    );
  if (Row.Panel === "local-fog")
    return (
      CompactNumber(V("Density")) +
      "× · " +
      CompactNumber(V("Coverage") * 100, 0) +
      "%"
    );
  if (["clouds", "local-cloud"].includes(Row.Panel))
    return (
      CompactNumber(V("Coverage") * 100, 0) +
      "% · " +
      CompactNumber(V("Density")) +
      "×"
    );
  if (Row.Panel === "precipitation") {
    const Type =
      ["Rain", "Drizzle", "Hail", "Snow", "Sleet"][V("Precipitation")] ||
      "Rain";
    return Type + " · " + CompactNumber(V("Intensity")) + " mm/h";
  }
  if (Row.Panel === "rainbow")
    return (
      CompactNumber(V("Intensity")) +
      "× · " +
      CompactNumber(V("Minimum Path"), 0) +
      " m"
    );
  if (Row.Panel === "light") {
    const Properties = LightProperties;
    const Type = Row.ReferenceType || "arealight";
    const Names = {
      pointlight: "Point",
      spotlight: "Spot",
      ieslight: "IES",
      arealight: "Area",
      tubelight: "Tube",
      ledlight: "LED",
      ledstrip: "Strip",
    };
    let Output = V("Intensity"),
      Unit = "lx";
    if (Row.ReferenceType) {
      Unit = ["pointlight", "spotlight"].includes(Type) ? "cd" : "lm";
      Output =
        Type === "ledlight"
          ? (Properties.watts ?? 10) *
            (Properties.efficacy ?? 110) *
            (Properties.dimmer ?? 1)
          : Type === "ledstrip"
            ? (Properties.lumensPerMetre ?? 1000) *
              (Properties.length ?? 2.4) *
              (Properties.dimmer ?? 1)
            : (Properties[
                ["pointlight", "spotlight"].includes(Type)
                  ? "intensity"
                  : "lumens"
              ] ?? 32);
    }
    return (
      CompactNumber(Output, 0) +
      " " +
      Unit +
      " · " +
      Names[Type] +
      " · " +
      CompactPosition(Position)
    );
  }
  return Row.Panel.replaceAll("-", " ");
}

const Saved = Restore();
const SceneRows = Saved.Rows ? ConsolidateAtmosphere(Saved.Rows) : undefined;
const SkyAlias = !SceneRows?.some((Row) => Row.Id === "sky");
Saved.Values = NormalizeHeightFogValues(
  ConsolidateAtmosphereValues(Saved.Values, Saved.Rows),
);
Saved.Hidden = ConsolidateAtmosphereFlags(Saved.Hidden, Saved.Rows);
Saved.Collapsed = ConsolidateAtmosphereFlags(Saved.Collapsed, Saved.Rows);
if (SceneRows)
  Saved.Rows = PrepareLightRows(SceneRows, Saved.LightDesignRevision);
if (SkyAlias && Saved.Selected === "sky") Saved.Selected = "atmosphere";
if (SkyAlias && new URLSearchParams(location.search).get("inspect") === "sky") {
  const Address = new URL(location.href);
  Address.searchParams.set("inspect", "atmosphere");
  history.replaceState(null, "", Address);
}
const EditWorkspaces = [
  {
    Id: "object",
    Label: "Object",
    Description: "Scene placement, transform & selection",
    Shortcut: "Alt+1",
    Tools: [
      { Id: "select", Label: "Select", Glyph: "cursor", Kbd: "V" },
      { Id: "move", Label: "Move", Glyph: "move", Kbd: "W" },
      { Id: "rotate", Label: "Rotate", Glyph: "rotate", Kbd: "E" },
      { Id: "scale", Label: "Scale", Glyph: "scale", Kbd: "R" },
      { Id: "snap", Label: "Snap Grid", Glyph: "magnet", BreakBefore: true },
      { Id: "pivot", Label: "Pivot", Glyph: "pivot" },
      { Id: "align", Label: "Align", Glyph: "align" },
      { Id: "duplicate", Label: "Duplicate", Glyph: "duplicate", Kbd: "Ctrl+D", BreakBefore: true },
      { Id: "isolate", Label: "Isolate", Glyph: "eye" },
      { Id: "pan", Label: "Pan", Glyph: "hand", Kbd: "H" },
    ],
    DefaultOption: "world",
    OptionLabel: "Space",
    Options: [
      ["world", "Space: World"],
      ["local", "Space: Local"],
      ["screen", "Space: Screen"],
      ["cursor", "Space: Cursor"],
    ],
    DefaultDebug: "lit",
    DebugLabel: "Object Debug",
    DebugViews: [
      ["lit", "Debug: Lit PBR"],
      ["grid", "Debug: Grid Overlay"],
      ["wire", "Debug: Wireframe"],
      ["normals", "Debug: Normals"],
      ["bounds", "Debug: Bounds"],
      ["mip", "Debug: Mip Density"],
    ],
  },
  {
    Id: "mesh",
    Label: "Mesh",
    Description: "Vertex, edge & face topology",
    Shortcut: "Alt+2",
    Tools: [
      { Id: "select", Label: "Select", Glyph: "cursor" },
      { Id: "vertex", Label: "Vertex", Glyph: "vertex" },
      { Id: "edge", Label: "Edge", Glyph: "edge" },
      { Id: "face", Label: "Face", Glyph: "face" },
      { Id: "extrude", Label: "Extrude", Glyph: "extrude", BreakBefore: true },
      { Id: "inset", Label: "Inset", Glyph: "inset" },
      { Id: "bevel", Label: "Bevel", Glyph: "bevel" },
      { Id: "loopcut", Label: "Loop Cut", Glyph: "loopcut" },
      { Id: "knife", Label: "Knife", Glyph: "knife" },
      { Id: "bridge", Label: "Bridge", Glyph: "bridge", BreakBefore: true },
      { Id: "merge", Label: "Merge", Glyph: "merge" },
      { Id: "smooth", Label: "Smooth", Glyph: "smooth" },
    ],
    DefaultOption: "median",
    OptionLabel: "Pivot",
    Options: [
      ["median", "Pivot: Median"],
      ["active", "Pivot: Active"],
      ["individual", "Pivot: Individual"],
      ["mirror-x", "Symmetry: X"],
      ["mirror-y", "Symmetry: Y"],
    ],
    DefaultDebug: "shaded",
    DebugLabel: "Mesh Debug",
    DebugViews: [
      ["shaded", "Debug: Shaded"],
      ["wireframe", "Debug: Wireframe"],
      ["xray", "Debug: X-Ray"],
      ["orientation", "Debug: Face Orientation"],
      ["normals", "Debug: Vertex Normals"],
      ["nonmanifold", "Debug: Non-Manifold"],
      ["ngons", "Debug: N-Gons / Poles"],
      ["creases", "Debug: Sharp Creases"],
    ],
  },
  {
    Id: "uv",
    Label: "UV",
    Description: "Unwrap, seams & texel checker",
    Shortcut: "Alt+3",
    Tools: [
      { Id: "select", Label: "Select", Glyph: "cursor" },
      { Id: "uv-vertex", Label: "UV Vertex", Glyph: "uv-vertex" },
      { Id: "uv-edge", Label: "UV Edge", Glyph: "uv-edge" },
      { Id: "uv-face", Label: "UV Face", Glyph: "uv-face" },
      { Id: "island", Label: "Island", Glyph: "island" },
      { Id: "seam", Label: "Mark Seam", Glyph: "seam", BreakBefore: true },
      { Id: "unwrap", Label: "Unwrap", Glyph: "unwrap" },
      { Id: "pack", Label: "Pack Islands", Glyph: "pack" },
      { Id: "stitch", Label: "Stitch / Weld", Glyph: "stitch" },
      { Id: "relax", Label: "Relax", Glyph: "relax", BreakBefore: true },
      { Id: "pin", Label: "Pin UV", Glyph: "pin" },
      { Id: "cut", Label: "Cut / Rip", Glyph: "cut" },
    ],
    DefaultOption: "smart",
    OptionLabel: "UV Projection",
    Options: [
      ["smart", "Proj: Smart"],
      ["box", "Proj: Box"],
      ["planar", "Proj: Planar"],
      ["cylindrical", "Proj: Cylindrical"],
      ["spherical", "Proj: Spherical"],
    ],
    DefaultDebug: "checker",
    DebugLabel: "UV Debug",
    DebugViews: [
      ["lit", "Debug: Lit Surface"],
      ["checker", "Debug: Checker View"],
      ["colorgrid", "Debug: UV Color Grid"],
      ["stretch-area", "Debug: Area Stretch"],
      ["stretch-angle", "Debug: Angle Stretch"],
      ["texel", "Debug: Texel Density"],
      ["overlap", "Debug: Overlap / Flipped"],
      ["uvsplit", "Debug: UV Split View"],
    ],
  },
  {
    Id: "paint",
    Label: "Paint",
    Description: "Texture brush, stamp & PBR channels",
    Shortcut: "Alt+4",
    Tools: [
      { Id: "brush", Label: "Brush", Glyph: "brush" },
      { Id: "stamp", Label: "Stamp", Glyph: "stamp" },
      { Id: "radial", Label: "Airbrush", Glyph: "radial" },
      { Id: "fill", Label: "Fill Bucket", Glyph: "fill" },
      { Id: "gradient", Label: "Gradient", Glyph: "gradient" },
      { Id: "smudge", Label: "Smudge", Glyph: "smudge", BreakBefore: true },
      { Id: "clone", Label: "Clone", Glyph: "clone" },
      { Id: "text", Label: "Text", Glyph: "text" },
      { Id: "eraser", Label: "Eraser", Glyph: "eraser" },
      { Id: "eyedropper", Label: "Eyedropper", Glyph: "eyedropper", BreakBefore: true },
      { Id: "mask", Label: "Mask Brush", Glyph: "mask" },
    ],
    DefaultOption: "colour",
    OptionLabel: "Paint Channel",
    Options: [
      ["colour", "Ch: Base Colour"],
      ["roughness", "Ch: Roughness"],
      ["metallic", "Ch: Metallic"],
      ["normal", "Ch: Normal"],
      ["height", "Ch: Height"],
      ["opacity", "Ch: Opacity"],
      ["mask", "Ch: Layer Mask"],
    ],
    DefaultDebug: "composite",
    DebugLabel: "Paint Debug",
    DebugViews: [
      ["composite", "Debug: PBR Composite"],
      ["albedo", "Debug: Albedo Flat"],
      ["roughness", "Debug: Roughness Map"],
      ["metallic", "Debug: Metallic Map"],
      ["mask", "Debug: Mask View"],
      ["mirror", "Debug: Mirror X Symmetry"],
      ["seams", "Debug: Seam Bleed"],
      ["overdraw", "Debug: Texel Overdraw"],
    ],
  },
  {
    Id: "terrain",
    Label: "Terrain",
    Description: "Heightfield sculpt, smooth & foliage",
    Shortcut: "Alt+5",
    Tools: [
      { Id: "raise", Label: "Raise", Glyph: "raise" },
      { Id: "lower", Label: "Lower", Glyph: "lower" },
      { Id: "smooth", Label: "Smooth", Glyph: "smooth" },
      { Id: "flatten", Label: "Flatten", Glyph: "flatten" },
      { Id: "ramp", Label: "Ramp / Slope", Glyph: "ramp", BreakBefore: true },
      { Id: "terrace", Label: "Terrace", Glyph: "terrace" },
      { Id: "noise", Label: "Noise", Glyph: "noise" },
      { Id: "erode", Label: "Erode", Glyph: "erode" },
      { Id: "pinch", Label: "Cliff Pinch", Glyph: "pinch" },
      { Id: "splat", Label: "Paint Splat", Glyph: "splat", BreakBefore: true },
      { Id: "foliage", Label: "Foliage", Glyph: "foliage" },
      { Id: "water", Label: "Water Table", Glyph: "water" },
    ],
    DefaultOption: "soft",
    OptionLabel: "Terrain Falloff",
    Options: [
      ["soft", "Falloff: Smooth"],
      ["gaussian", "Falloff: Gaussian"],
      ["linear", "Falloff: Linear"],
      ["plateau", "Falloff: Plateau"],
      ["sharp", "Falloff: Sharp"],
    ],
    DefaultDebug: "lit",
    DebugLabel: "Terrain Debug",
    DebugViews: [
      ["lit", "Debug: Lit Terrain"],
      ["contours", "Debug: Contours"],
      ["lod", "Debug: LOD Grid"],
      ["elevation", "Debug: Elevation Heatmap"],
      ["slope", "Debug: Slope Angle"],
      ["flow", "Debug: Curvature / Flow"],
      ["deposition", "Debug: Erosion Mask"],
      ["splat", "Debug: Splat Weights"],
      ["foliage", "Debug: Foliage Density"],
    ],
  },
];

function ToolGlyph({ Name, Size = 16 }) {
  const S = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5",
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };
  return (
    <svg width={Size} height={Size} viewBox="0 0 20 20" aria-hidden="true">
      {Name === "cursor" && (
        <path {...S} d="M4.8 3.6 15.4 9.5 10.4 11 8.5 16Z" />
      )}
      {Name === "move" && (
        <path
          {...S}
          d="M10 3v14M3 10h14M7.7 5.2 10 3l2.3 2.2M7.7 14.8 10 17l2.3-2.2M5.2 7.7 3 10l2.2 2.3M14.8 7.7 17 10l-2.2 2.3"
        />
      )}
      {Name === "rotate" && (
        <>
          <path {...S} d="M15.8 8.3A6 6 0 1 0 15 13.6" />
          <path {...S} d="M16.2 4.4v4h-4" />
          <circle cx="10" cy="10" r="1.2" fill="currentColor" />
        </>
      )}
      {Name === "scale" && (
        <>
          <rect {...S} x="3.5" y="10.5" width="6" height="6" rx="1" />
          <path {...S} d="M4.5 7.5V4.2h11.3v11.3h-3.3M10.8 9.2 14.5 5.5M11.6 5.5h2.9v2.9" />
        </>
      )}
      {Name === "magnet" && (
        <path
          {...S}
          d="M5.5 4.2v6.3a4.5 4.5 0 0 0 9 0V4.2M5.5 4.2h2.8v6.3a1.7 1.7 0 0 0 3.4 0V4.2h2.8M5.5 7h2.8M11.7 7h2.8"
        />
      )}
      {Name === "pivot" && (
        <>
          <circle {...S} cx="10" cy="10" r="4.5" />
          <circle cx="10" cy="10" r="1.4" fill="currentColor" />
          <path {...S} d="M10 3v2.5M10 14.5V17M3 10h2.5M14.5 10H17" />
        </>
      )}
      {Name === "align" && (
        <>
          <path {...S} d="M4.2 3.5v13" />
          <rect {...S} x="7" y="5.2" width="9" height="3.4" rx="1" />
          <rect {...S} x="7" y="11.4" width="5.5" height="3.4" rx="1" />
        </>
      )}
      {Name === "duplicate" && (
        <>
          <rect {...S} x="7.5" y="7.5" width="9" height="9" rx="1.6" />
          <path {...S} d="M12.5 7.5V5.1a1.6 1.6 0 0 0-1.6-1.6H5.1a1.6 1.6 0 0 0-1.6 1.6v5.8a1.6 1.6 0 0 0 1.6 1.6h2.4" />
        </>
      )}
      {Name === "eye" && (
        <>
          <path {...S} d="M2.8 10s2.8-4.5 7.2-4.5 7.2 4.5 7.2 4.5-2.8 4.5-7.2 4.5S2.8 10 2.8 10Z" />
          <circle {...S} cx="10" cy="10" r="2" />
        </>
      )}
      {Name === "hand" && (
        <path
          {...S}
          d="M7.2 10.6V5a1 1 0 0 1 2 0v4.2m0-4.8a1 1 0 0 1 2 0v4.8m0-4a1 1 0 0 1 2 0v4.8l1.4-1.3a1.05 1.05 0 0 1 1.5 1.45l-2.9 3.9a3.5 3.5 0 0 1-2.8 1.45H8.7a3.5 3.5 0 0 1-3.4-2.6l-.9-3.5a.95.95 0 0 1 1.85-.46l.95 2.06Z"
        />
      )}
      {Name === "vertex" && (
        <>
          <path {...S} d="M5 14.5 8.5 5.5 15.5 7.5 14 15.5Z" />
          <circle cx="8.5" cy="5.5" r="2" fill="currentColor" />
          <circle {...S} cx="5" cy="14.5" r="1.2" />
          <circle {...S} cx="14" cy="15.5" r="1.2" />
        </>
      )}
      {Name === "edge" && (
        <>
          <path {...S} d="M4.5 14.5 4.5 6.5 15.5 5.5" opacity="0.45" />
          <path {...S} strokeWidth="2.1" d="M5 14.8 15 5.2" />
          <circle cx="5" cy="14.8" r="1.5" fill="currentColor" />
          <circle cx="15" cy="5.2" r="1.5" fill="currentColor" />
        </>
      )}
      {Name === "face" && (
        <>
          <path {...S} d="M4.2 6 10 3.5 15.8 6v8L10 16.5 4.2 14Z" opacity="0.45" />
          <path {...S} fill="currentColor" fillOpacity="0.18" d="M4.2 6 10 8.5 15.8 6 10 3.5Z" />
        </>
      )}
      {Name === "extrude" && (
        <>
          <path {...S} d="M4.5 12h11v4.2h-11Z" />
          <path {...S} d="M6.5 12V7.2h7V12M10 6.2V2.8M7.8 4.8 10 2.6l2.2 2.2" />
        </>
      )}
      {Name === "inset" && (
        <>
          <rect {...S} x="3.5" y="3.5" width="13" height="13" rx="1.4" />
          <rect {...S} x="7" y="7" width="6" height="6" rx="0.8" />
        </>
      )}
      {Name === "bevel" && (
        <>
          <path {...S} d="M4 16V8.5L8.5 4H16M4 16h12V4" />
          <path {...S} d="M4 8.5 8.5 4" strokeWidth="2.1" />
        </>
      )}
      {Name === "loopcut" && (
        <>
          <rect {...S} x="3.8" y="4.5" width="12.4" height="11" rx="1.4" />
          <path {...S} strokeDasharray="2 2" d="M10 3v14" />
        </>
      )}
      {Name === "knife" && (
        <>
          <path {...S} d="m4.2 15.8 2.8-1 8-8-1.8-1.8-8 8-1 2.8Z" />
          <path {...S} strokeDasharray="1.8 2" d="M9.5 15.5h6.5" />
        </>
      )}
      {Name === "bridge" && (
        <>
          <path {...S} d="M3.5 15V6.5h3.2V15M13.3 15V6.5h3.2V15" />
          <path {...S} d="M6.7 8.5c1.8-1.8 4.8-1.8 6.6 0M6.7 12h6.6" />
        </>
      )}
      {Name === "merge" && (
        <>
          <circle cx="10" cy="10" r="1.8" fill="currentColor" />
          <path {...S} d="M4.2 4.2 8.2 8.2M15.8 4.2l-4 4M10 16.2v-3.5M4.8 14.8l3.4-3.2M15.2 14.8l-3.4-3.2" />
        </>
      )}
      {Name === "smooth" && (
        <path {...S} d="M3 13c2.2-5 4.2-5 7 0 2.8 5 4.8 5 7 0" />
      )}
      {Name === "uv-vertex" && (
        <>
          <rect {...S} x="4" y="4" width="12" height="12" rx="1" opacity="0.45" />
          <path {...S} d="M10 4v12M4 10h12" opacity="0.35" />
          <circle cx="10" cy="10" r="2.1" fill="currentColor" />
        </>
      )}
      {Name === "uv-edge" && (
        <>
          <rect {...S} x="4" y="4" width="12" height="12" rx="1" opacity="0.45" />
          <path {...S} strokeWidth="2.2" d="M4 10h12" />
        </>
      )}
      {Name === "uv-face" && (
        <>
          <rect {...S} x="3.8" y="3.8" width="12.4" height="12.4" rx="1" opacity="0.45" />
          <path {...S} fill="currentColor" fillOpacity="0.2" d="M6.5 7 13.5 5.8 14.2 13.5 5.8 14Z" />
        </>
      )}
      {Name === "island" && (
        <>
          <rect {...S} x="3.5" y="3.5" width="13" height="13" rx="1.4" opacity="0.45" />
          <path {...S} d="M5.5 6h4.2v4H5.5ZM11.5 6.5h3v7.5h-3ZM5.5 11.8h4.2v2.4H5.5Z" />
        </>
      )}
      {Name === "seam" && (
        <>
          <path {...S} strokeDasharray="2.2 2" d="M3.5 10h13" />
          <circle {...S} cx="6" cy="5.5" r="1.5" />
          <circle {...S} cx="6" cy="14.5" r="1.5" />
          <path {...S} d="m7.3 6.5 6.2 4.8M7.3 13.5l6.2-4.8" />
        </>
      )}
      {Name === "unwrap" && (
        <path
          {...S}
          d="M8 3.5h4v4H8ZM8 7.5h4v4.5H8ZM4 7.5h4v4.5H4ZM12 7.5h4v4.5h-4ZM8 12h4v4.5H8Z"
        />
      )}
      {Name === "pack" && (
        <>
          <path {...S} d="M3.5 7V3.5H7M13 3.5h3.5V7M16.5 13v3.5H13M7 16.5H3.5V13" />
          <rect {...S} x="6" y="6" width="3.8" height="8" rx="0.6" />
          <rect {...S} x="11" y="6" width="3" height="3.8" rx="0.6" />
          <rect {...S} x="11" y="11" width="3" height="3" rx="0.6" />
        </>
      )}
      {Name === "stitch" && (
        <>
          <path {...S} d="M5 4v12M15 4v12M5 6.5h10M5 10h10M5 13.5h10" />
        </>
      )}
      {Name === "relax" && (
        <>
          <circle {...S} cx="10" cy="10" r="2" />
          <path {...S} d="M6.2 6.2a5.4 5.4 0 0 1 7.6 0M13.8 13.8a5.4 5.4 0 0 1-7.6 0" />
          <path {...S} d="M4.2 10a5.8 5.8 0 0 1 1.2-3.5M15.8 10a5.8 5.8 0 0 1-1.2 3.5" opacity="0.55" />
        </>
      )}
      {Name === "pin" && (
        <path {...S} d="M7.2 4h5.6l-1 4.8 2 2.2v1.2H6.2V11l2-2.2ZM10 12.2v4.5" />
      )}
      {Name === "cut" && (
        <>
          <path {...S} d="M4.5 11.5V4.5h7M15.5 8.5v7h-7" />
          <path {...S} strokeDasharray="2 2" d="m4 16 12-12" />
        </>
      )}
      {Name === "brush" && (
        <path
          {...S}
          d="M14.2 3.6 16.4 5.8 8.8 13.4 6.2 13.8 6.6 11.2ZM3.6 16.2c.9-1.8 2.4-2 3.2-1.1.8.9.2 2.4-1.1 2.6-1 .1-1.8-.6-2.1-1.5Z"
        />
      )}
      {Name === "stamp" && (
        <path
          {...S}
          d="M8.5 8.5V6a1.8 1.8 0 1 1 3 0v2.5M5 11.5h10v2.2H5ZM4 16h12"
        />
      )}
      {Name === "radial" && (
        <>
          <circle cx="10" cy="10" r="1.4" fill="currentColor" />
          <circle {...S} cx="10" cy="10" r="4.2" strokeDasharray="1.8 2.2" />
          <circle {...S} cx="10" cy="10" r="7" strokeDasharray="1.5 2.8" opacity="0.65" />
        </>
      )}
      {Name === "fill" && (
        <>
          <path {...S} d="m4 10.5 5.2-5.2 5.2 5.2-5.2 5.2ZM7.5 3.8 11 7.3" />
          <path {...S} d="M15.8 12.2c1 1.3 1.4 2.1 1.4 2.7a1.4 1.4 0 0 1-2.8 0c0-.6.4-1.4 1.4-2.7Z" />
        </>
      )}
      {Name === "gradient" && (
        <>
          <rect {...S} x="3.8" y="3.8" width="12.4" height="12.4" rx="1.6" />
          <path {...S} d="m4.5 11.5 7-7M5 15.2 15.2 5M10 15.5l5.5-5.5" />
        </>
      )}
      {Name === "smudge" && (
        <>
          <path {...S} d="M4 13.8c2.2 0 3.2-1.6 4.8-3.8 1.5-2 2.8-4.5 5.8-4.5" />
          <path {...S} d="M7.5 14.5c2 0 3.2-1.2 4.8-3 1.5-1.6 2.5-2.6 4.5-2.6" opacity="0.6" />
        </>
      )}
      {Name === "clone" && (
        <>
          <circle {...S} cx="8" cy="8.5" r="4.2" strokeDasharray="2 1.8" />
          <circle {...S} cx="12.4" cy="12" r="4.2" />
        </>
      )}
      {Name === "text" && (
        <path {...S} d="M5 5h10M10 5v10.5M7.5 15.5h5M5 5v1.6M15 5v1.6" />
      )}
      {Name === "eraser" && (
        <path
          {...S}
          d="m4.8 12 6.2-6.2a1.4 1.4 0 0 1 2 0l2.2 2.2a1.4 1.4 0 0 1 0 2l-5.2 5.2H6.4L4.8 13.6a1.1 1.1 0 0 1 0-1.6ZM9 15.2h6.8"
        />
      )}
      {Name === "eyedropper" && (
        <path
          {...S}
          d="m12.8 3.8 3.4 3.4-1.5 1.5-3.4-3.4ZM11.6 6.6 5.2 13v2.6h2.6l6.4-6.4"
        />
      )}
      {Name === "mask" && (
        <>
          <rect {...S} x="3.8" y="3.8" width="12.4" height="12.4" rx="1.8" />
          <circle {...S} cx="10" cy="10" r="3.1" />
        </>
      )}
      {Name === "raise" && (
        <>
          <path {...S} d="M3 15.5c2.5-4.5 4.8-7.5 7-7.5s4.5 3 7 7.5" />
          <path {...S} d="M10 2.8v4.2M7.8 4.8 10 2.6l2.2 2.2" />
        </>
      )}
      {Name === "lower" && (
        <>
          <path {...S} d="M3 8.5c2.5 4.5 4.8 7 7 7s4.5-2.5 7-7" />
          <path {...S} d="M10 3v4.2M7.8 5.4 10 7.6l2.2-2.2" />
        </>
      )}
      {Name === "flatten" && (
        <>
          <path {...S} d="M3 14.5h14M10 4v7.5M7.5 9.2 10 11.8l2.5-2.6" />
        </>
      )}
      {Name === "ramp" && (
        <>
          <path {...S} d="M3.5 15h13v-9.5Z" />
          <path {...S} d="M7.8 15a4 4 0 0 0-1.2-2.6" />
        </>
      )}
      {Name === "terrace" && (
        <path {...S} d="M3 15.5h3.5v-3.2h3.8v-3.2h3.5v-3.2H17" />
      )}
      {Name === "noise" && (
        <path {...S} d="M2.8 12.5 5.4 7.5l2.2 5 2.6-8 2.4 7.5 2-4.2 2.6 4.7" />
      )}
      {Name === "erode" && (
        <>
          <path {...S} d="M3.2 15.5 7.5 6.8 10 10.6l2.5-3.4 4.3 8.3" />
          <path {...S} d="M7 3v2M13 3v2" />
        </>
      )}
      {Name === "pinch" && (
        <>
          <path {...S} d="M3 15.5 8.5 7 10 5l1.5 2 5.5 8.5" />
          <path {...S} d="M3.5 7.5h3.8M5.8 5.8 7.5 7.5 5.8 9.2M16.5 7.5h-3.8M14.2 5.8l-1.7 1.7 1.7 1.7" />
        </>
      )}
      {Name === "splat" && (
        <path
          {...S}
          d="M10 3.6c1.6 0 2 1.8 3.2 1.8s2.4-.8 3 .4-.8 2.2-.8 3.6 1.4 2 .8 3.4-2.2.8-3.4 1.6-1 2.2-2.8 2.2-1.8-1.6-3.2-2.2-2.8-.2-3.2-1.6.8-2.2.8-3.4-1.4-2.4-.8-3.6 1.8-.2 3-.4S8.4 3.6 10 3.6Z"
        />
      )}
      {Name === "foliage" && (
        <path
          {...S}
          d="M10 16.2V8.5M10 10.8c3.8 0 5.4-2.4 5.4-6-3.4 0-5.4 1.8-5.4 6ZM10 12.5c-3.4 0-5-2-5-5 3 0 5 1.5 5 5Z"
        />
      )}
      {Name === "water" && (
        <path
          {...S}
          d="M3 8.2c1.8-1.4 3.4-1.4 5 0s3.2 1.4 5 0 3.2-1.4 4 0M3 13c1.8-1.4 3.4-1.4 5 0s3.2 1.4 5 0 3.2-1.4 4 0"
        />
      )}
      {Name === "plus" && <path {...S} d="M10 4.5v11M4.5 10h11" />}
      {Name === "focus" && (
        <>
          <path {...S} d="M4.2 7.2V4.2h3M12.8 4.2h3v3M15.8 12.8v3h-3M7.2 15.8h-3v-3" />
          <circle cx="10" cy="10" r="1.4" fill="currentColor" />
        </>
      )}
      {Name === "split" && (
        <>
          <rect {...S} x="3.5" y="4.5" width="13" height="11" rx="1.6" />
          <path {...S} d="M10 4.5v11" />
        </>
      )}
      {Name === "diagnostics" && (
        <path {...S} d="M3 10.5h3l2-5 3.2 9 2.2-4h3.6" />
      )}
      {Name === "settings" && (
        <>
          <path {...S} d="M3.5 6h13M3.5 10h13M3.5 14h13" />
          <circle cx="7.2" cy="6" r="1.5" fill="#121316" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="13" cy="10" r="1.5" fill="#121316" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="8.8" cy="14" r="1.5" fill="#121316" stroke="currentColor" strokeWidth="1.4" />
        </>
      )}
      {Name === "chevron" && <path {...S} d="m6 8 4 4 4-4" />}
      {Name === "dock-bottom" && (
        <>
          <rect {...S} x="3.5" y="4" width="13" height="12" rx="1.8" />
          <path {...S} strokeWidth="2.4" d="M5.8 13h8.4" />
        </>
      )}
      {Name === "dock-top" && (
        <>
          <rect {...S} x="3.5" y="4" width="13" height="12" rx="1.8" />
          <path {...S} strokeWidth="2.4" d="M5.8 7h8.4" />
        </>
      )}
    </svg>
  );
}

function App() {
  const [Debug, SetDebug] = useState(0),
    [HiZ, ToggleHiZ] = useState(true),
    [Alias, ToggleAlias] = useState(true),
    [PatchError, SetPatchError] = useState(1);
  const [LevelId, SetLevelId] = useState(
    () =>
      new URLSearchParams(location.search).get("level") ||
      Saved.LevelId ||
      "studio-lobby-3",
  );
  const [Paused, SetPaused] = useState(false);
  const [ActivePreset, SetActivePreset] = useState(null);
  const [IntroNonce, SetIntroNonce] = useState(0);
  const [FocusNonce, SetFocusNonce] = useState(0);
  const [GizmoMode, SetGizmoMode] = useState("translate");
  const [DriveCamMode, SetDriveCamMode] = useState("chase");
  const [ResetDriveNonce, SetResetDriveNonce] = useState(0);
  const [DriveTelemetry, SetDriveTelemetry] = useState(null);
  const [ObjectThumbnails, SetObjectThumbnails] = useState({});
  const [Use2DAnalytical, SetUse2DAnalytical] = useState(false);
  const [LevelMenuOpen, SetLevelMenuOpen] = useState(false);
  const [WorkspaceMenuOpen, SetWorkspaceMenuOpen] = useState(false);
  const [EditWorkspace, SetEditWorkspace] = useState("object");
  const [WorkspaceDock, SetWorkspaceDock] = useState("top");
  const [ActiveStubTools, SetActiveStubTools] = useState({
    object: "select",
    mesh: "face",
    uv: "island",
    paint: "brush",
    terrain: "raise",
  });
  const [ToolbarDebugs, SetToolbarDebugs] = useState({
    object: { Option: "world", Debug: "lit" },
    mesh: { Option: "median", Debug: "shaded" },
    uv: { Option: "smart", Debug: "checker" },
    paint: { Option: "colour", Debug: "composite", Colour: "#e86512" },
    terrain: { Option: "soft", Debug: "lit" },
  });
  const [LevelSwitchMs, SetLevelSwitchMs] = useState(0);
  const [StudioTelemetry, SetStudioTelemetry] = useState({
    Fps: 60,
    DrawCalls: 0,
    Triangles: 0,
    CachedSurfaces: 0,
    ShaderCompiles: 1,
    ShaderRecompiles: 0,
    ShaderCompileMs: 0,
    VehicleSource: "ControlledIntegrator.GeometrySpace",
    CameraPos: [5.4, 1.6, 6.2],
  });
  const LevelSnapshots = useRef({});

  const BuildDefaultRowsForLevel = (TargetLevel) =>
    TargetLevel === "studio-training"
      ? EnsureEditorCamera(TrainingAreaRows.map((Row) => ({ ...Row })))
      : TargetLevel === "studio-trex"
        ? EnsureEditorCamera(StudioTRexRows.map((Row) => ({ ...Row })))
        : TargetLevel === "studio-lobby-3"
          ? EnsureEditorCamera(StudioLobby3Rows.map((Row) => ({ ...Row })))
          : TargetLevel === "studio-lobby-2"
            ? EnsureEditorCamera(StudioLobby2Rows.map((Row) => ({ ...Row })))
            : TargetLevel === "studio-lobby"
              ? EnsureEditorCamera(StudioLobbyRows.map((Row) => ({ ...Row })))
              : EnsureEditorCamera(
                  PrepareLightRows(EnsureReferenceLights(InitialRows), 1),
                );

  const BuildDefaultValuesForLevel = (TargetLevel) =>
    TargetLevel === "studio-training"
      ? JSON.parse(JSON.stringify(TrainingAreaInitialValues))
      : TargetLevel === "studio-trex"
        ? JSON.parse(JSON.stringify(StudioTRexInitialValues))
        : TargetLevel === "studio-lobby-3"
          ? JSON.parse(JSON.stringify(StudioLobby3InitialValues))
          : TargetLevel === "studio-lobby-2"
            ? JSON.parse(JSON.stringify(StudioLobby2InitialValues))
            : TargetLevel === "studio-lobby"
              ? JSON.parse(JSON.stringify(StudioLobbyInitialValues))
              : {};

  const [Rows, StoreRows] = useState(() => {
      if (Saved.Rows && (Saved.LevelId || "studio-lobby-3") === LevelId) {
        return EnsureEditorCamera(Saved.Rows);
      }
      return BuildDefaultRowsForLevel(LevelId);
    }),
    [Selected, Select] = useState(
      new URLSearchParams(location.search).get("inspect") ||
        Saved.Selected ||
        (LevelId === "studio-trex"
          ? "trex-animatronic"
          : IsStudioLobbyLevel(LevelId)
            ? "vehicle-hero"
            : "sun"),
    ),
    [Values, AssignValues] = useState(() => {
      if (Saved.Values && Object.keys(Saved.Values).length && (Saved.LevelId || "studio-lobby-3") === LevelId) {
        return { ...BuildDefaultValuesForLevel(LevelId), ...Saved.Values };
      }
      return BuildDefaultValuesForLevel(LevelId);
    }),
    [Hidden, AssignHidden] = useState({ ...Saved.Hidden, camera: false }),
    [Collapsed, Collapse] = useState(Saved.Collapsed || {}),
    [Query, Search] = useState(""),
    [Filters, Filter] = useState([]),
    [Menu, ShowMenu] = useState(null),
    [Shade, OpenShade] = useState(false),
    [Settings, ChangeSettings] = useState({
      ...DefaultSettings,
      ...Saved.Settings,
    }),
    [Wide, Expand] = useState(
      () =>
        new URLSearchParams(location.search).get("workspace") === "inspector",
    ),
    [Name, RenameProject] = useState(Saved.Name || "Project-Zero · Studio Lobby"),
    [Rename, RenameRow] = useState(null),
    [Construct, OpenConstruct] = useState(false),
    [Projection, SetProjection] = useState("PERSP"),
    [SplitView, SetSplitView] = useState(false),
    [RunMode, SetRunMode] = useState(() =>
      IsStudioTrainingLevel(
        new URLSearchParams(location.search).get("level") || Saved.LevelId,
      )
        ? "PLAY"
        : "EDIT",
    ),
    [Message, Notify] = useState(""),
    [Console, ShowConsole] = useState(false),
    [PaneTabs, AssignTabs] = useState({
      Left: ["Outliner"],
      Centre: ["Viewport"],
      Right: ["Inspector"],
    }),
    [Active, Activate] = useState({
      Left: "Outliner",
      Centre: "Viewport",
      Right: "Inspector",
    }),
    [LeftWidth, ResizeLeft] = useState(316),
    [RightWidth, ResizeRight] = useState(340);
  const PreviousFractureRows = useRef(Rows);
  useEffect(() => {
    const Receive = (Event) => {
      if (!Event.key?.startsWith(FracturePrefix) || !Event.newValue) return;
      try {
        const Record = JSON.parse(Event.newValue);
        const Id = Event.key.slice(FracturePrefix.length);
        if (
          Record.Owner?.Id !== Id ||
          !Rows.some((Row) => Row.Id === Id && Row.Panel === "geometry")
        )
          return;
        AssignValues((Previous) =>
          (Record.Settings?.EditedAt || 0) <
          (Previous[Id]?.Fracture?.EditedAt || 0)
            ? Previous
            : {
                ...Previous,
                [Id]: {
                  ...Previous[Id],
                  Fracture: NormalizeFracture(Record.Settings),
                },
              },
        );
      } catch {
        /* A malformed external record never changes the scene. */
      }
    };
    window.addEventListener("storage", Receive);
    return () => window.removeEventListener("storage", Receive);
  }, [Rows]);
  useEffect(() => {
    for (const Removed of PreviousFractureRows.current) {
      if (
        Removed.Panel !== "geometry" ||
        Rows.some((Row) => Row.Id === Removed.Id)
      )
        continue;
      try {
        const Record = ReadFracture(Removed.Id);
        if (Record)
          PublishFracture(
            { ...Record.Owner, Removed: true },
            { ...Record.Settings, Enabled: false, EditedAt: Date.now() },
          );
      } catch {
        Notify("Could not notify the removed object's fracture editor.");
      }
    }
    PreviousFractureRows.current = Rows;
    for (const Row of Rows) {
      if (Row.Panel !== "geometry" || !Values[Row.Id]?.Fracture) continue;
      try {
        PublishFracture(
          DescribeFracture(Row, Values[Row.Id]),
          Values[Row.Id].Fracture,
        );
      } catch {
        Notify(
          "Fracture settings could not be saved. Browser storage may be full or disabled.",
        );
      }
    }
  }, [Rows, Values]);
  const AssignRows = (Update) =>
    StoreRows((Previous) =>
      EnsureEditorCamera(
        ConsolidateAtmosphere(
          typeof Update === "function" ? Update(Previous) : Update,
        ),
      ),
    );
  const [AssetRecords, StoreAssets] = useState(RestoreAssets(Saved.Assets)),
    [AssetsOpen, OpenAssets] = useState(false),
    [AssetsStage, SetAssetsStage] = useState("closed"),
    [DraggingColour, SetDraggingColour] = useState(false),
    [FocusedColourLabel, SetFocusedColourLabel] = useState(""),
    [ViewportSettings, ShowViewportSettings] = useState(false);
  useEffect(() => {
    const OnSlotChange = (Event) => {
      if (Event.detail?.Label) SetFocusedColourLabel(Event.detail.Label);
    };
    const OnApplied = (Event) => {
      if (Event.detail?.Colour && Event.detail?.TargetLabel) {
        Notify(
          `Applied ${Event.detail.Colour.Name} (${Event.detail.Colour.Hex}) → ${Event.detail.TargetLabel}`,
        );
      }
    };
    const OnFrameMessage = (Event) => {
      if (!Event.data?.ReferenceInspector) return;
      if (Event.data.Type === "colour-slot-focus" && Event.data.Label) {
        SetFocusedColourLabel(Event.data.Label);
      } else if (
        Event.data.Type === "colour-applied" &&
        Event.data.Colour &&
        Event.data.TargetLabel
      ) {
        Notify(
          `Applied ${Event.data.Colour.Name} (${Event.data.Colour.Hex}) → ${Event.data.TargetLabel}`,
        );
      }
    };
    window.addEventListener("frontier:colour-slot-change", OnSlotChange);
    window.addEventListener("frontier:colour-applied", OnApplied);
    window.addEventListener("message", OnFrameMessage);
    return () => {
      window.removeEventListener("frontier:colour-slot-change", OnSlotChange);
      window.removeEventListener("frontier:colour-applied", OnApplied);
      window.removeEventListener("message", OnFrameMessage);
    };
  }, []);
  const ToggleShade = (Next) => {
    OpenShade(Next);
    if (Next) OpenAssets(false);
  };
  const ToggleAssets = (Next) => {
    OpenAssets(Next);
    if (Next) OpenShade(false);
  };
  const [WindTarget, EditWind] = useState(null);
  const WindOpener = useRef(null);
  const CloseWind = () => {
    EditWind(null);
    requestAnimationFrame(() => {
      const Target = WindOpener.current?.isConnected
        ? WindOpener.current
        : document.querySelector('[aria-label="Expand WindEditor"]');
      Target?.focus({ preventScroll: true });
    });
  };
  const WindSubject = Rows.find(
    (Row) => Row.Id === WindTarget && Row.Panel === "wind",
  );
  const WindFields = Rows.filter((Row) => Row.Panel === "wind");
  const [ShaderTarget, SelectShaderTarget] = useState(null),
    [ShaderFloating, FloatShader] = useState(false);
  const ShaderAsset = AssetRecords.find(
    (Asset) => Asset.Id === ShaderTarget && Asset.Kind === "Materials",
  );
  const ShaderSubject =
    ShaderAsset ||
    Rows.find((Row) => Row.Id === ShaderTarget && Row.Panel === "geometry");
  const RemoveShaderTabs = () => {
    AssignTabs((Previous) =>
      Object.fromEntries(
        Object.entries(Previous).map(([Side, Tabs]) => [
          Side,
          Tabs.filter((Tab) => Tab !== "ShaderEditor"),
        ]),
      ),
    );
    Activate((Previous) =>
      Object.fromEntries(
        Object.entries(Previous).map(([Side, Tab]) => [
          Side,
          Tab === "ShaderEditor"
            ? PaneTabs[Side]?.find((Item) => Item !== "ShaderEditor") || ""
            : Tab,
        ]),
      ),
    );
  };
  const OpenShader = (Id) => {
    OpenAssets(false);
    SelectShaderTarget(Id);
    RemoveShaderTabs();
    FloatShader(true);
  };
  const DockShader = (Side) => {
    FloatShader(false);
    RemoveShaderTabs();
    AssignTabs((Previous) => ({
      ...Previous,
      [Side]: [...Previous[Side], "ShaderEditor"],
    }));
    Activate((Previous) => ({ ...Previous, [Side]: "ShaderEditor" }));
  };
  const ShaderBody = (Docked = false) => (
    <div className="shader-document-body">
      <div className="shader-target">
        <label>
          Bound to
          <select
            aria-label="ShaderEditor target"
            value={ShaderSubject?.Id || ""}
            onChange={(Event) => SelectShaderTarget(Event.target.value)}
          >
            <option value="" disabled>
              Select a material owner
            </option>
            {AssetRecords.filter((Asset) => Asset.Kind === "Materials").map(
              (Asset) => (
                <option key={Asset.Id} value={Asset.Id}>
                  {Asset.Name} · library material
                </option>
              ),
            )}
            {Rows.filter((Row) => Row.Panel === "geometry").map((Row) => (
              <option key={Row.Id} value={Row.Id}>
                {Row.Name} · surface
              </option>
            ))}
          </select>
        </label>
        {Docked && (
          <button
            aria-label="Undock ShaderEditor"
            onClick={() => {
              RemoveShaderTabs();
              FloatShader(true);
            }}
          >
            ↗ Float window
          </button>
        )}
      </div>
      {ShaderSubject ? (
        <MaterialPanel
          key={ShaderSubject.Id}
          Subject={ShaderSubject}
          Values={
            ShaderAsset
              ? { Material: ShaderAsset.Material }
              : Values[ShaderSubject.Id] || {}
          }
          Change={(Key, Value) =>
            ShaderAsset
              ? StoreAssets((Previous) =>
                  Previous.map((Asset) =>
                    Asset.Id === ShaderAsset.Id
                      ? {
                          ...Asset,
                          Material: Value,
                          Name: Value.Name || Asset.Name,
                        }
                      : Asset,
                  ),
                )
              : AssignValues((Previous) => ({
                  ...Previous,
                  [ShaderSubject.Id]: {
                    ...Previous[ShaderSubject.Id],
                    [Key]: Value,
                  },
                }))
          }
        />
      ) : (
        <div className="empty-dock">
          The material owner is missing. Choose an object above.
        </div>
      )}
    </div>
  );
  const FileInput = useRef(null),
    SearchInput = useRef(null),
    Divider = useRef(null);
  const Subject = Rows.find((Row) => Row.Id === Selected) || Rows[0];
  const Assign = (Key, Value) => {
    const Aliases = {
      "Global Illumination": "GI",
      Reflections: "Reflection",
      "FPS Overlay": "FPS",
    };
    ChangeSettings((Previous) => ({
      ...Previous,
      [Key]: Value,
      ...(Aliases[Key] ? { [Aliases[Key]]: Value } : {}),
    }));
  };
  const ApplyReference = (Records) => {
    if (!Array.isArray(Records)) return;
    const Known = new Map(Rows.map((Row) => [Row.Id, Row]));
    const Accepted = Records.filter((Record) => Known.has(Record.Id));
    AssignValues((Previous) => {
      const Next = { ...Previous };
      for (const Record of Accepted) {
        if (!HasReferencePanel(Known.get(Record.Id))) continue;
        const Panel = Known.get(Record.Id).Panel,
          CloudChanges = {},
          HeightChanges =
            Panel === "height-fog"
              ? HeightFogChanges(Previous[Record.Id] || {}, Record.Properties)
              : {};
        if (["clouds", "local-cloud"].includes(Panel)) {
          for (const [Name, Key] of Object.entries(CloudProperties)) {
            if (
              Record.Properties[Key] !==
              Previous[Record.Id]?.ReferenceInspector?.Properties?.[Key]
            )
              Object.assign(
                CloudChanges,
                CloudEdit(
                  Previous[Record.Id] || {},
                  Name,
                  Record.Properties[Key] * (Name === "Density" ? 4 : 1),
                  Panel,
                ),
              );
          }
        }
        Next[Record.Id] = {
          ...Next[Record.Id],
          ...CloudChanges,
          ...HeightChanges,
          ReferenceInspector: {
            Properties:
              Panel === "height-fog"
                ? WithoutHeightFogDuplicates(Record.Properties)
                : Record.Properties,
            Locked: Record.Locked,
            Dynamic: Record.Dynamic,
            Notes: Record.Notes,
          },
        };
        // Sync native Rect Area Light width/height back to parent procedural fixture in Studio Lobby
        const EditedRow = Rows.find((Row) => Row.Id === Record.Id);
        if (
          EditedRow?.Panel === "light" &&
          EditedRow.Parent &&
          Next[EditedRow.Parent]?.ProceduralKind === "studio.light_fixture"
        ) {
          if (Number.isFinite(Record.Properties?.width)) {
            Next[EditedRow.Parent] = {
              ...Next[EditedRow.Parent],
              ApertureWidth: Record.Properties.width,
            };
          }
          if (Number.isFinite(Record.Properties?.height)) {
            Next[EditedRow.Parent] = {
              ...Next[EditedRow.Parent],
              ApertureHeight: Record.Properties.height,
            };
          }
        }
      }
      return Next;
    });
    AssignHidden((Previous) => ({
      ...Previous,
      ...Object.fromEntries(
        Accepted.map((Record) => [
          Record.Id,
          Record.Id === "camera" ? false : !Record.Visible,
        ]),
      ),
    }));
    Collapse((Previous) => ({
      ...Previous,
      ...Object.fromEntries(
        Accepted.map((Record) => [Record.Id, !Record.Open]),
      ),
    }));
    AssignRows((Previous) =>
      Previous.map((Row) => {
        const Record = Accepted.find((Value) => Value.Id === Row.Id);
        return Record && !IsEditorCamera(Row) && typeof Record.Name === "string"
          ? { ...Row, Name: Record.Name }
          : Row;
      }),
    );
  };
  const SwitchLevel = (NextLevel) => {
    SetLevelMenuOpen(false);
    SetWorkspaceMenuOpen(false);
    if (NextLevel === LevelId) return;
    const T0 = performance.now();
    LevelSnapshots.current[LevelId] = {
      Rows,
      Values,
      Hidden,
      Collapsed,
      Selected,
    };
    const Snap = LevelSnapshots.current[NextLevel];
    if (Snap) {
      StoreRows(Snap.Rows);
      AssignValues(Snap.Values);
      AssignHidden(Snap.Hidden);
      Collapse(Snap.Collapsed);
      Select(Snap.Selected);
    } else {
      StoreRows(BuildDefaultRowsForLevel(NextLevel));
      AssignValues(BuildDefaultValuesForLevel(NextLevel));
      AssignHidden({ camera: false });
      Collapse({});
      Select(
        NextLevel === "studio-trex"
          ? "trex-animatronic"
          : IsStudioLobbyLevel(NextLevel)
            ? "vehicle-hero"
            : "sun",
      );
    }
    SetObjectThumbnails({});
    SetLevelId(NextLevel);
    if (IsStudioTrainingLevel(NextLevel)) {
      SetRunMode("PLAY");
      SetPaused(false);
      SetDriveCamMode("chase");
      SetActivePreset(null);
      SetResetDriveNonce((N) => N + 1);
      SetIntroNonce((N) => N + 1);
    } else {
      SetDriveTelemetry(null);
      if (IsStudioLobbyLevel(NextLevel)) {
        SetActivePreset(null);
        SetIntroNonce((N) => N + 1);
      }
    }
    const Elapsed = Math.max(0.1, Math.round((performance.now() - T0) * 10) / 10);
    SetLevelSwitchMs(Elapsed);
    const Label =
      StudioLevels.find((L) => L.Id === NextLevel)?.Label || NextLevel;
    Toast(
      IsStudioTrainingLevel(NextLevel)
        ? `Training Area active · WASD/Arrows to drive · Space handbrake · C camera · R reset`
        : `Switched to ${Label} in ${Elapsed} ms · 0 shader recompiles (cached)`,
    );
  };
  const Change = (Key, Value) =>
    AssignValues((Previous) => {
      const Next = {
        ...Previous,
        [Selected]: {
          ...Previous[Selected],
          [Key]: Key === "Fracture" ? { ...Value, EditedAt: Date.now() } : Value,
        },
      };
      // Sync fixture aperture changes to its child studio Area Light (and native ReferencePanel props)
      if (Key === "ApertureWidth" || Key === "ApertureHeight") {
        const ChildLight = Rows.find(
          (Row) => Row.Parent === Selected && Row.Panel === "light",
        );
        if (ChildLight) {
          const LightKey = Key === "ApertureWidth" ? "Width" : "Height";
          const RefKey = Key === "ApertureWidth" ? "width" : "height";
          const PrevChild = Next[ChildLight.Id] || {};
          Next[ChildLight.Id] = {
            ...PrevChild,
            [LightKey]: Value,
            ReferenceInspector: PrevChild.ReferenceInspector
              ? {
                  ...PrevChild.ReferenceInspector,
                  Properties: {
                    ...PrevChild.ReferenceInspector.Properties,
                    [RefKey]: Value,
                  },
                }
              : PrevChild.ReferenceInspector,
          };
        }
      }
      return Next;
    });
  const AimRigAtHero = (TargetId) => {
    const IsTRexStage = LevelId === "studio-trex" && Values["trex-animatronic"];
    const HeroPos = IsTRexStage
      ? Values["trex-animatronic"].Position || [0, 0, 0]
      : Values["vehicle-hero"]?.Position || [0, 0, -0.15];
    const AimTarget = IsTRexStage
      ? [HeroPos[0], HeroPos[1] + 2.95, HeroPos[2] + 0.15]
      : [HeroPos[0], HeroPos[1] + HeroCarAimTarget[1], HeroPos[2]];
    const Hierarchy = ResolveStudioHierarchy(Rows, Values, Hidden);
    const TargetRow = Rows.find((R) => R.Id === TargetId);
    const TripodId =
      Values[TargetId]?.ProceduralKind === "studio.tripod"
        ? TargetId
        : TargetRow?.Parent && Values[TargetRow.Parent]?.ProceduralKind === "studio.tripod"
          ? TargetRow.Parent
          : TargetId;
    const ChildRow = Rows.find((R) => R.Parent === TripodId && R.Panel === "studio-procedural");
    const FromPos = Hierarchy[ChildRow?.Id || TripodId]?.Position || Values[TripodId]?.Position || [0, 1.8, 0];
    const MountOffsetY = ChildRow ? 0.22 : ComputeTripodMountHeight(Values[TripodId]) + 0.22;
    const EffectiveFrom = ChildRow
      ? [FromPos[0], FromPos[1] + 0.22, FromPos[2]]
      : [FromPos[0], FromPos[1] + MountOffsetY, FromPos[2]];
    const { YawDeg, PitchDeg } = ComputeAimAngles(EffectiveFrom, AimTarget);

    AssignValues((Previous) => {
      const Next = { ...Previous };
      Next[TripodId] = {
        ...Next[TripodId],
        YawDeg,
        HeadTiltDeg: PitchDeg,
        Rotation: [PitchDeg, YawDeg, 0],
      };
      if (ChildRow) {
        const ChildVal = Next[ChildRow.Id] || {};
        Next[ChildRow.Id] = {
          ...ChildVal,
          YawDeg: 0,
          Rotation: [PitchDeg, 0, 0],
          ...(ChildVal.ProceduralKind === "studio.light_fixture"
            ? { YokeTiltDeg: PitchDeg }
            : { PitchDeg }),
        };
      }
      return Next;
    });
    Toast("Aimed rig directly at Hero Coupe (" + YawDeg + "° yaw, " + PitchDeg + "° pitch)");
  };
  useEffect(() => {
    document
      .querySelector(".outliner-row.selected")
      ?.scrollIntoView({ block: "nearest" });
  }, [Selected]);
  const ToggleHidden = (Id) => {
    if (Id === "camera") return;
    AssignHidden((Previous) => ({ ...Previous, [Id]: !Previous[Id] }));
  };
  const Toast = (Text) => {
    Notify(Text);
    setTimeout(() => Notify(""), 3200);
  };
  useEffect(() => {
    try {
      localStorage.setItem(
        StorageKey,
        JSON.stringify({
          LevelId,
          Rows,
          ReferenceDesignRevision: 1,
          LightDesignRevision: 1,
          Assets: AssetRecords,
          Selected,
          Values,
          Hidden,
          Collapsed,
          Settings,
          Name,
        }),
      );
    } catch {
      Notify(
        "Browser storage is full or unavailable. Export the scene to keep your material drafts.",
      );
    }
  }, [LevelId, Rows, Selected, Values, Hidden, Collapsed, Settings, Name, AssetRecords]);
  useEffect(() => {
    const Key = (Event) => {
      if (
        Event.target.closest?.(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
        )
      )
        return;
      if (Construct || Shade || AssetsOpen || WindSubject) return;
      if (Event.key === "F3") {
        Event.preventDefault();
        SetDebug((Previous) => (Previous + (Event.shiftKey ? 15 : 1)) % 16);
      }
      if (Event.key === "F4") {
        Event.preventDefault();
        ToggleHiZ((Previous) => !Previous);
      }
      if (Event.key === "F5") {
        Event.preventDefault();
        ToggleAlias((Previous) => !Previous);
      }
      if (Event.key === "F6") {
        Event.preventDefault();
        SetPatchError((Previous) => (Previous >= 4 ? 0.5 : Previous * 2));
      }
      if (Event.key === "Escape") {
        SetDebug(0);
        ShowViewportSettings(false);
        SetLevelMenuOpen(false);
        SetWorkspaceMenuOpen(false);
        ShowMenu(null);
        OpenConstruct(false);
        RenameRow(null);
      }
      if (
        (Event.ctrlKey || Event.metaKey) &&
        !Event.shiftKey &&
        !Event.altKey &&
        !Event.repeat &&
        Event.code === "KeyA"
      ) {
        Event.preventDefault();
        OpenConstruct(true);
      }
      if ((Event.ctrlKey || Event.metaKey) && Event.key.toLowerCase() === "f") {
        Event.preventDefault();
        SearchInput.current?.focus();
      }
      if (Event.key === "F2" && Selected !== "camera") RenameRow(Selected);
      if (Event.key === "`") ShowConsole((Previous) => !Previous);
      if (
        Event.altKey &&
        !Event.ctrlKey &&
        !Event.metaKey &&
        Event.key >= "1" &&
        Event.key <= "5"
      ) {
        const Ws = EditWorkspaces[Number(Event.key) - 1];
        if (Ws) {
          Event.preventDefault();
          if (RunMode !== "EDIT") SetRunMode("EDIT");
          SetEditWorkspace(Ws.Id);
          SetWorkspaceMenuOpen(false);
          Toast(
            Ws.Id === "object"
              ? "Edit workspace · Object mode"
              : `${Ws.Label} workspace active · ${Ws.Description}`,
          );
          return;
        }
      }
      if (
        Event.key >= "1" &&
        Event.key <= "6" &&
        !Event.ctrlKey &&
        !Event.metaKey &&
        !Event.altKey
      ) {
        const Idx = Number(Event.key) - 1;
        if (IsStudioTrainingLevel(LevelId)) {
          const Mode = TrainingDriveCameraModes[Idx];
          if (Mode) {
            if (RunMode === "EDIT") SetRunMode("PLAY");
            SetDriveCamMode(Mode.Id);
            Toast("Drive Camera · " + Mode.Label);
          }
        } else {
          if (RunMode === "EDIT") SetRunMode("PLAY");
          SetActivePreset(Idx);
          Toast("Game Camera · " + ConfiguratorPresets[Idx].Label);
        }
      }
      if (Event.key === "0" && !Event.ctrlKey && !Event.metaKey && !IsStudioTrainingLevel(LevelId)) {
        if (RunMode !== "SIM") SetRunMode("PLAY");
        SetPaused(false);
        SetActivePreset(null);
        SetIntroNonce((N) => N + 1);
        Toast("Replaying Game Camera opening reveal");
      }
      if (Event.code === "Space" && (RunMode === "PLAY" || RunMode === "SIM") && !IsStudioTrainingLevel(LevelId)) {
        Event.preventDefault();
        SetPaused((Prev) => !Prev);
      }
      if (Event.key.toLowerCase() === "f" && !Event.ctrlKey && !Event.metaKey) {
        if (RunMode === "PLAY" && !IsStudioTrainingLevel(LevelId)) SetRunMode("EDIT");
        SetFocusNonce((N) => N + 1);
      }
      if (Event.key.toLowerCase() === "w" && !Event.ctrlKey && !Event.metaKey && !IsStudioTrainingLevel(LevelId)) {
        SetGizmoMode("translate");
        if (RunMode === "PLAY") SetRunMode("EDIT");
        Toast("Move gizmo (W) · drag red/green/blue axes or amber ground square");
      }
      if (Event.key.toLowerCase() === "e" && !Event.ctrlKey && !Event.metaKey && (!IsStudioTrainingLevel(LevelId) || RunMode === "EDIT")) {
        SetGizmoMode("rotate");
        if (RunMode === "PLAY") SetRunMode("EDIT");
        Toast("Rotate gizmo (E) · drag green yaw ring to rotate vehicle/rig");
      }
      if (Event.key.toLowerCase() === "q" && !Event.ctrlKey && !Event.metaKey && (!IsStudioTrainingLevel(LevelId) || RunMode === "EDIT")) {
        SetGizmoMode("off");
      }
    };
    window.addEventListener("keydown", Key);
    return () => window.removeEventListener("keydown", Key);
  }, [Selected, Construct, Shade, AssetsOpen, WindSubject, RunMode, LevelId]);
  useEffect(() => {
    const Move = (Event) => {
      if (!Divider.current) return;
      const { Side, Width, X } = Divider.current;
      if (Side === "Left")
        ResizeLeft(
          Math.max(240, Math.min(innerWidth * 0.4, Width + Event.clientX - X)),
        );
      else
        ResizeRight(
          Math.max(
            300,
            Math.min(innerWidth - LeftWidth - 150, Width + X - Event.clientX),
          ),
        );
    };
    const Up = () => {
      Divider.current = null;
      document.body.classList.remove("resizing");
    };
    window.addEventListener("pointermove", Move);
    window.addEventListener("pointerup", Up);
    return () => {
      window.removeEventListener("pointermove", Move);
      window.removeEventListener("pointerup", Up);
    };
  }, [LeftWidth]);
  const SelectRow = (Id) => {
    Select(Id);
    ShowMenu(null);
  };
  const SceneInventory = useMemo(
    () => FolderInventory(Rows, null, Hidden),
    [Rows, Hidden],
  );
  const HasChildren = (Id) => SceneInventory.Children.has(Id);
  const DisplayRows = () => {
    const Result = [];
    const Seen = new Set(),
      Stack = [...(SceneInventory.Children.get(null) || [])]
        .reverse()
        .map((Row) => ({ Row, Depth: 0 }));
    while (Stack.length) {
      const { Row, Depth } = Stack.pop();
      if (Seen.has(Row.Id)) continue;
      Seen.add(Row.Id);
      const Match =
        (!Query || Row.Name.toLowerCase().includes(Query.toLowerCase())) &&
        (!Filters.length ||
          Filters.some((Filter) =>
            Filter === "Camera"
              ? Row.Panel === "camera"
              : Filter === "Lights"
                ? ["sun", "light", "flare"].includes(Row.Panel)
                : Filter === "Geometry"
                  ? Row.Panel === "geometry"
                  : Filter === "Bodies"
                    ? Row.Panel === "moon"
                    : [
                        "atmosphere",
                        "clouds",
                        "local-cloud",
                        "stars",
                        "height-fog",
                        "aerial-fog",
                        "local-fog",
                        "wind",
                        "rainbow",
                        "precipitation",
                      ].includes(Row.Panel),
          ));
      if (Match) Result.push({ ...Row, Depth });
      if (!Collapsed[Row.Id] || Query || Filters.length) {
        const Children = SceneInventory.Children.get(Row.Id) || [];
        for (let I = Children.length - 1; I >= 0; I--)
          Stack.push({ Row: Children[I], Depth: Depth + 1 });
      }
    }
    return Result;
  };
  const SaveFile = () => {
    const BlobContent = new Blob(
      [
        JSON.stringify(
          {
            Format: "Frontier HTML UI study",
            Rows,
            ReferenceDesignRevision: 1,
            LightDesignRevision: 1,
            Collapsed,
            Assets: AssetRecords,
            Values,
            Hidden,
            Settings,
            Name,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const Url = URL.createObjectURL(BlobContent),
      Link = document.createElement("a");
    Link.href = Url;
    Link.download = "ProjectZero-UI.json";
    Link.click();
    setTimeout(() => URL.revokeObjectURL(Url), 1000);
    ShowMenu(null);
  };
  const RestoreFile = async (Event) => {
    try {
      const Loaded = JSON.parse(await Event.target.files[0].text());
      if (
        Loaded.Format !== "Frontier HTML UI study" ||
        !Array.isArray(Loaded.Rows) ||
        Loaded.Rows.length > 4096
      )
        throw Error();
      if (
        Loaded.Rows.some(
          (Row) =>
            typeof Row.Id !== "string" ||
            typeof Row.Name !== "string" ||
            !Panels[Row.Panel],
        )
      )
        throw Error();
      AssignRows(
        PrepareLightRows(
          Loaded.ReferenceDesignRevision === 1
            ? Loaded.Rows
            : EnsureReferenceLights(Loaded.Rows),
          Loaded.LightDesignRevision,
        ),
      );
      Collapse(ConsolidateAtmosphereFlags(Loaded.Collapsed, Loaded.Rows));
      const ImportedValues = NormalizeHeightFogValues(
        ConsolidateAtmosphereValues(Loaded.Values, Loaded.Rows),
      );
      for (const Row of Loaded.Rows)
        if (Row.Panel === "geometry")
          ImportedValues[Row.Id] = {
            ...ImportedValues[Row.Id],
            Fracture: NormalizeFracture({
              ...ImportedValues[Row.Id]?.Fracture,
              EditedAt: Date.now(),
            }),
          };
      AssignValues(ImportedValues);
      StoreAssets(RestoreAssets(Loaded.Assets));
      AssignHidden({
        ...ConsolidateAtmosphereFlags(Loaded.Hidden, Loaded.Rows),
        camera: false,
      });
      ChangeSettings({ ...DefaultSettings, ...Loaded.Settings });
      RenameProject(Loaded.Name || "Project-Zero");
      Select(
        Loaded.Rows[0]?.Id === "sky" && Loaded.Rows[0]?.Panel === "atmosphere"
          ? "atmosphere"
          : Loaded.Rows[0]?.Id || "camera",
      );
      Toast("HTML UI state imported");
    } catch {
      Toast("Not a valid HTML UI study file");
    }
    Event.target.value = "";
  };
  const AddRow = (
    Template,
    Properties = Values[Template.Id] || {},
    Visible = true,
  ) => {
    if (IsEditorCamera(Template))
      Template = {
        ...Template,
        Name: "Main Camera",
        Description:
          "Scene camera · separate from the editor navigation camera",
      };
    const Id = Template.Panel + "-" + crypto.randomUUID();
    const Names = new Set(Rows.map((Subject) => Subject.Name));
    const Stem =
      Template.Name.replace(/[\x00-\x1f\x7f]/g, "").trim() || "Untitled";
    let Name = Stem,
      Suffix = 2;
    while (Names.has(Name)) Name = Stem + " " + Suffix++;
    AssignRows((Previous) => [
      ...Previous,
      {
        ...Template,
        Id,
        Name,
        Preview: true,
        Parent: Rows.some((Subject) => Subject.Id === Template.Parent)
          ? Template.Parent
          : null,
      },
    ]);
    AssignValues((Previous) => ({
      ...Previous,
      [Id]: {
        ...Properties,
        ...(Properties.Fracture
          ? { Fracture: { ...Properties.Fracture, Baked: undefined } }
          : {}),
      },
    }));
    // Show a new placement even when the destination collection was hidden.
    AssignHidden((Previous) => {
      const Next = { ...Previous, [Id]: !Visible };
      let Owner = Rows.find((Subject) => Subject.Id === Template.Parent);
      const Seen = new Set();
      while (Owner && !Seen.has(Owner.Id)) {
        Seen.add(Owner.Id);
        Next[Owner.Id] = false;
        Owner = Rows.find((Subject) => Subject.Id === Owner.Parent);
      }
      return Next;
    });
    Select(Id);
    OpenConstruct(false);
    ShowMenu(null);
    Expand(false);
    Search("");
    Filter([]);
    Collapse({});
    Toast("Added " + Name + " · analytical HTML preview");
    return Id;
  };
  const TabStrip = (Side) => (
    <div
      className="tab-strip"
      onDragOver={(Event) => Event.preventDefault()}
      onDrop={(Event) => {
        Event.preventDefault();
        try {
          const Transfer = JSON.parse(
            Event.dataTransfer.getData("application/frontier-tab"),
          );
          AssignTabs((Previous) => {
            const Next = {};
            Object.keys(Previous).forEach(
              (Key) =>
                (Next[Key] = Previous[Key].filter(
                  (Tab) => Tab !== Transfer.Tab,
                )),
            );
            Next[Side].push(Transfer.Tab);
            return Next;
          });
          Activate((Previous) => ({
            ...Previous,
            [Transfer.Side]:
              PaneTabs[Transfer.Side].find((Tab) => Tab !== Transfer.Tab) || "",
            [Side]: Transfer.Tab,
          }));
        } catch {}
      }}
    >
      {PaneTabs[Side].map((Tab) => (
        <div
          className={"document-tab " + (Active[Side] === Tab ? "active" : "")}
          key={Tab}
          draggable
          onDragStart={(Event) =>
            Event.dataTransfer.setData(
              "application/frontier-tab",
              JSON.stringify({ Tab, Side }),
            )
          }
          onClick={() => Activate((Previous) => ({ ...Previous, [Side]: Tab }))}
          onDoubleClick={() => {
            if (Tab === "Inspector") Expand((Previous) => !Previous);
          }}
        >
          <span>{Tab}</span>
          <button
            aria-label={"Close " + Tab + " tab"}
            onClick={(Event) => {
              Event.stopPropagation();
              AssignTabs((Previous) => ({
                ...Previous,
                [Side]: Previous[Side].filter((Item) => Item !== Tab),
              }));
              Activate((Previous) => ({
                ...Previous,
                [Side]: PaneTabs[Side].find((Item) => Item !== Tab) || "",
              }));
            }}
          >
            <Glyph Name="close" Size={13} />
          </button>
        </div>
      ))}
      {Side === "Left" && (
        <button
          className="tab-add"
          aria-label="Add editor tab or construct"
          onClick={(Event) => {
            const Rect = Event.currentTarget.getBoundingClientRect();
            ShowMenu({ Type: "Tabs", X: Rect.left, Y: Rect.bottom + 4 });
          }}
        >
          <Glyph Name="plus" Size={14} />
        </button>
      )}
    </div>
  );
  const RestoreTab = (Tab) => {
    if (Tab === "ShaderEditor") {
      SelectShaderTarget(
        Subject.Panel === "geometry"
          ? Selected
          : Rows.find((Row) => Row.Panel === "geometry")?.Id,
      );
      DockShader("Centre");
      ShowMenu(null);
      return;
    }
    const Side =
      Tab === "Outliner" ? "Left" : Tab === "Inspector" ? "Right" : "Centre";
    AssignTabs((Previous) =>
      Object.fromEntries(
        Object.entries(Previous).map(([Key, Tabs]) => [
          Key,
          Key === Side
            ? [...new Set([...Tabs, Tab])]
            : Tabs.filter((Item) => Item !== Tab),
        ]),
      ),
    );
    Activate((Previous) =>
      Object.fromEntries(
        Object.entries(Previous).map(([Key, Label]) => [
          Key,
          Key === Side
            ? Tab
            : Label === Tab
              ? PaneTabs[Key].find((Item) => Item !== Tab) || ""
              : Label,
        ]),
      ),
    );
    Expand(false);
    ShowMenu(null);
  };
  const RowMenu = (Event, Row) => {
    Event.preventDefault();
    Select(Row.Id);
    ShowMenu({
      Type: "Row",
      X: Math.min(innerWidth - 230, Event.clientX),
      Y: Math.min(innerHeight - 240, Event.clientY),
    });
  };
  const Outliner = () => (
    <>
      <div className="outliner-heading">
        <h1>Outliner</h1>
        <small title={ActiveLevel?.Label}>
          {Rows.length + " nodes"}
        </small>
        <button
          aria-label="Outliner menu"
          onClick={(Event) => {
            const Rect = Event.currentTarget.getBoundingClientRect();
            ShowMenu({ Type: "File", X: Rect.left, Y: Rect.bottom });
          }}
        >
          <Glyph Name="filter" Size={15} />
        </button>
      </div>
      <div className="stats">
        <button onClick={() => AssignHidden({})}>
          <span className="status-disc">
            <Glyph Name="check" Size={15} />
          </span>
          <small>Visible</small>
          <strong>{Rows.filter((Row) => !Hidden[Row.Id]).length}</strong>
        </button>
        <button
          onClick={() => {
            AssignHidden(Object.fromEntries(Rows.map((Row) => [Row.Id, true])));
          }}
        >
          <span className="muted-disc">△</span>
          <small>Hidden</small>
          <strong>{Rows.filter((Row) => Hidden[Row.Id]).length}</strong>
        </button>
      </div>
      <div className="outliner-search">
        <label>
          <Glyph Name="search" Size={15} />
          <input
            ref={SearchInput}
            aria-label="Search outliner"
            placeholder="Search   Ctrl+F"
            value={Query}
            onChange={(Event) => Search(Event.target.value)}
          />
        </label>
        <button
          aria-label="Filter outliner"
          onClick={(Event) => {
            const Rect = Event.currentTarget.getBoundingClientRect();
            ShowMenu({ Type: "Filter", X: Rect.left, Y: Rect.bottom + 4 });
          }}
        >
          <Glyph Name="filter" Size={13} />
          Filter
          <Glyph Name="chevron" Size={12} />
        </button>
      </div>
      {!!Filters.length && (
        <div className="filter-chips">
          {Filters.map((Label) => (
            <button
              key={Label}
              onClick={() =>
                Filter((Previous) => Previous.filter((Item) => Item !== Label))
              }
            >
              {Label} ×
            </button>
          ))}
        </div>
      )}
      <div className="outliner-rows" role="tree" aria-label="Scene outliner">
        {DisplayRows().map((Row) => (
          <div
            key={Row.Id}
            role="treeitem"
            aria-selected={Selected === Row.Id}
            aria-expanded={HasChildren(Row.Id) ? !Collapsed[Row.Id] : undefined}
            tabIndex={0}
            className={
              "outliner-row " +
              (Selected === Row.Id ? "selected " : "") +
              (Hidden[Row.Id] ? "hidden-row" : "")
            }
            style={{ "--depth": Math.min(3, Row.Depth) }}
            onClick={() => SelectRow(Row.Id)}
            onContextMenu={(Event) => RowMenu(Event, Row)}
            onDoubleClick={() => {
              if (HasChildren(Row.Id))
                Collapse((Previous) => ({
                  ...Previous,
                  [Row.Id]: !Previous[Row.Id],
                }));
              else {
                SelectRow(Row.Id);
                Expand(true);
              }
            }}
            onKeyDown={(Event) => {
              if (Event.key === "Enter") SelectRow(Row.Id);
              if (Event.key === "F2" && !IsEditorCamera(Row)) RenameRow(Row.Id);
              if (Event.key === "ArrowRight")
                Collapse((Previous) => ({ ...Previous, [Row.Id]: false }));
              if (Event.key === "ArrowLeft")
                Collapse((Previous) => ({ ...Previous, [Row.Id]: true }));
            }}
          >
            <button
              className={
                "row-disclosure " + (!HasChildren(Row.Id) ? "empty" : "")
              }
              aria-label={"Expand " + Row.Name}
              onClick={(Event) => {
                Event.stopPropagation();
                Collapse((Previous) => ({
                  ...Previous,
                  [Row.Id]: !Previous[Row.Id],
                }));
              }}
              style={{
                transform: Collapsed[Row.Id] ? "rotate(-90deg)" : undefined,
              }}
            >
              <Glyph Name="chevron" Size={12} />
            </button>
            {ObjectThumbnails[Row.Id] ? (
              <img
                className="outliner-geometry-thumb"
                src={ObjectThumbnails[Row.Id]}
                width={26}
                height={26}
                alt={Row.Name + " preview"}
                data-geometry-thumb={Row.Id}
              />
            ) : (
              <Icon Name={Row.Icon} Size={24} />
            )}
            {Rename === Row.Id && !IsEditorCamera(Row) ? (
              <input
                autoFocus
                aria-label="Rename object"
                value={Row.Name}
                onClick={(Event) => Event.stopPropagation()}
                onChange={(Event) =>
                  AssignRows((Previous) =>
                    Previous.map((Item) =>
                      Item.Id === Row.Id
                        ? { ...Item, Name: Event.target.value }
                        : Item,
                    ),
                  )
                }
                onKeyDown={(Event) => {
                  Event.stopPropagation();
                  if (Event.key === "Enter" || Event.key === "Escape")
                    RenameRow(null);
                }}
                onBlur={() => RenameRow(null)}
              />
            ) : (
              <div className="row-identity">
                <span className="row-name">{Row.Name}</span>
                <small title={OutlinerMetadata(Row, Values[Row.Id], Rows)}>
                  {OutlinerMetadata(Row, Values[Row.Id], Rows)}
                </small>
              </div>
            )}
            {Row.Panel !== "group" && (
              <span className="row-status">
                <Glyph Name="check" Size={11} />
              </span>
            )}
            <button
              className="visibility"
              aria-label={"Toggle " + Row.Name + " visibility"}
              disabled={IsEditorCamera(Row)}
              title={
                IsEditorCamera(Row) ? "Permanent editor camera" : undefined
              }
              onClick={(Event) => {
                Event.stopPropagation();
                ToggleHidden(Row.Id);
              }}
            >
              <Glyph Name="eye" Size={13} />
            </button>
          </div>
        ))}
        {DisplayRows().length === 0 && (
          <p className="empty-results">No matching objects</p>
        )}
      </div>
      <footer className="outliner-footer">
        <span>
          <small>REALTIME</small>
          <b>
            — <em>fps</em>
          </b>
        </span>
        <span>
          <small>QUALITY</small>
          <b>
            {
              ["Minimal", "Economy", "Standard", "Ultra", "Reference"][
                Settings.Quality
              ]
            }
          </b>
        </span>
        <span>
          <small>SUN</small>
          <b>5.2°</b>
        </span>
        <span>
          <small>MOONS</small>
          <b>1/4</b>
        </span>
        <span>
          <small>CAM</small>
          <b>0, 2, 0</b>
        </span>
      </footer>
    </>
  );
  const ActiveLevel =
    StudioLevels.find((L) => L.Id === LevelId) || StudioLevels[0];
  const LevelSummary =
    Rows.filter((R) => R.Panel === "studio-vehicle").length > 0
      ? Rows.filter((R) => R.Panel === "studio-vehicle").length +
        " vehicles · " +
        Rows.filter((R) => R.Panel === "studio-procedural").length +
        " rigs"
      : Rows.filter((R) => R.Panel === "studio-trex").length > 0
        ? Rows.filter((R) => R.Panel === "studio-trex").length +
          " animatronic · " +
          Rows.filter((R) => R.Panel === "studio-procedural").length +
          " rigs"
        : Rows.filter((Entry) => Entry.Preview).length + " constructed";
  const ActiveEditWorkspace =
    EditWorkspaces.find((Item) => Item.Id === EditWorkspace) ||
    EditWorkspaces[0];
  const RenderToolStrip = (WorkspaceSpec) => {
    const ActiveTool =
      ActiveStubTools[WorkspaceSpec.Id] || WorkspaceSpec.Tools[0]?.Id;
    const DebugState = ToolbarDebugs[WorkspaceSpec.Id] || {
      Option: WorkspaceSpec.DefaultOption,
      Debug: WorkspaceSpec.DefaultDebug,
    };
    const SetDebugField = (Patch) =>
      SetToolbarDebugs((Prev) => ({
        ...Prev,
        [WorkspaceSpec.Id]: { ...Prev[WorkspaceSpec.Id], ...Patch },
      }));
    const IsOverlayActive = DebugState.Debug !== WorkspaceSpec.DefaultDebug;
    return (
      <div className="vp-tools-cluster">
        <div
          className="tp-tool-group"
          role="group"
          aria-label={WorkspaceSpec.Label + " tools"}
        >
          {WorkspaceSpec.Tools.map((Tool, Index) => {
            const SelectedTool = ActiveTool === Tool.Id;
            return (
              <React.Fragment key={Tool.Id}>
                {Tool.BreakBefore && Index > 0 && (
                  <span className="vp-tool-group-sep" aria-hidden="true" />
                )}
                <button
                  type="button"
                  className={
                    "vp-tool-circle" + (SelectedTool ? " is-active" : "")
                  }
                  aria-label={Tool.Label}
                  aria-pressed={SelectedTool}
                  title={Tool.Kbd ? `${Tool.Label} (${Tool.Kbd})` : Tool.Label}
                  onClick={() =>
                    SetActiveStubTools((Prev) => ({
                      ...Prev,
                      [WorkspaceSpec.Id]: Tool.Id,
                    }))
                  }
                >
                  <ToolGlyph Name={Tool.Glyph} Size={16} />
                </button>
              </React.Fragment>
            );
          })}
        </div>
        <span className="vp-tool-sep" aria-hidden="true" />
        <div
          className="vp-tools-debugs"
          role="group"
          aria-label={WorkspaceSpec.Label + " debugs and options"}
        >
          <label
            className="vp-debug-select"
            title={WorkspaceSpec.OptionLabel}
          >
            <select
              aria-label={WorkspaceSpec.OptionLabel}
              value={DebugState.Option}
              onChange={(Event) =>
                SetDebugField({ Option: Event.target.value })
              }
            >
              {WorkspaceSpec.Options.map(([Val, Text]) => (
                <option key={Val} value={Val}>
                  {Text}
                </option>
              ))}
            </select>
            <span className="vp-select-caret">
              <ToolGlyph Name="chevron" Size={12} />
            </span>
          </label>
          <label
            className={
              "vp-debug-select vp-debug-mode" +
              (IsOverlayActive ? " is-overlay" : "")
            }
            title={WorkspaceSpec.DebugLabel}
          >
            <select
              aria-label={WorkspaceSpec.DebugLabel}
              value={DebugState.Debug}
              onChange={(Event) =>
                SetDebugField({ Debug: Event.target.value })
              }
            >
              {WorkspaceSpec.DebugViews.map(([Val, Text]) => (
                <option key={Val} value={Val}>
                  {Text}
                </option>
              ))}
            </select>
            <span className="vp-select-caret">
              <ToolGlyph Name="chevron" Size={12} />
            </span>
          </label>
          {WorkspaceSpec.Id === "paint" && (
            <label
              className="vp-debug-swatch"
              title="Paint brush colour"
              style={{ backgroundColor: DebugState.Colour || "#e86512" }}
            >
              <input
                type="color"
                aria-label="Paint brush swatch"
                value={DebugState.Colour || "#e86512"}
                onChange={(Event) =>
                  SetDebugField({ Colour: Event.target.value })
                }
              />
            </label>
          )}
        </div>
      </div>
    );
  };
  const RenderUnifiedToolsBar = (Slot) => {
    const TargetDock = RunMode === "EDIT" ? WorkspaceDock : "top";
    if (TargetDock !== Slot) return null;
    const BarWorkspace =
      RunMode === "EDIT" ? ActiveEditWorkspace : EditWorkspaces[0];
    return (
      <div
        className={
          "vp-tools-bar" +
          (Slot === "bottom" ? " is-bottom" : "") +
          (WorkspaceMenuOpen ? " menu-open" : "")
        }
        data-workspace={BarWorkspace.Id}
        data-dock={Slot}
        role="toolbar"
        aria-label={BarWorkspace.Label + " workspace tools"}
      >
        <div className="vp-tools-left">{RenderToolStrip(BarWorkspace)}</div>
        <div className="vp-tools-tail">
          {RunMode === "EDIT" && EditWorkspace !== "object" && (
            <button
              type="button"
              className="studio-ws-done"
              aria-label="Exit edit workspace"
              title="Return to Object mode (Alt+1)"
              onClick={() => SetEditWorkspace("object")}
            >
              Done
            </button>
          )}
          {RunMode === "EDIT" && (
            <div className="studio-workspace-picker">
              <button
                type="button"
                className={
                  "studio-workspace-trigger" +
                  (EditWorkspace !== "object" ? " active" : "") +
                  (WorkspaceMenuOpen ? " open" : "")
                }
                aria-label="Switch edit workspace"
                aria-haspopup="menu"
                aria-expanded={WorkspaceMenuOpen}
                title="Switch Edit workspace (Object, Mesh, UV, Paint, Terrain)"
                onClick={() => {
                  SetLevelMenuOpen(false);
                  SetWorkspaceMenuOpen((Prev) => !Prev);
                }}
              >
                <span>{ActiveEditWorkspace.Label}</span>
                <svg
                  className="studio-level-chevron"
                  width="10"
                  height="10"
                  viewBox="0 0 12 12"
                  aria-hidden="true"
                >
                  <path
                    d="M3 4.5 6 7.5 9 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              {WorkspaceMenuOpen && (
                <>
                  <div
                    className="studio-popover-scrim"
                    onPointerDown={() => SetWorkspaceMenuOpen(false)}
                  />
                  <div
                    className={
                      "studio-workspace-popover" +
                      (Slot === "bottom" ? " opens-up" : "")
                    }
                    role="menu"
                    aria-label="Edit workspaces"
                    onKeyDown={(Event) => {
                      if (Event.key === "Escape") {
                        Event.stopPropagation();
                        SetWorkspaceMenuOpen(false);
                      }
                    }}
                  >
                    <header>
                      <span>Edit Workspace</span>
                      <div
                        className="studio-ws-dock-switch"
                        role="group"
                        aria-label="Workspace toolbar dock"
                      >
                        {["top", "bottom"].map((Side) => (
                          <button
                            key={Side}
                            type="button"
                            className={WorkspaceDock === Side ? "active" : ""}
                            title={`Dock toolbar at ${Side}`}
                            onClick={() => SetWorkspaceDock(Side)}
                          >
                            {Side === "top" ? "Top" : "Bottom"}
                          </button>
                        ))}
                      </div>
                    </header>
                    {EditWorkspaces.map((Ws) => {
                      const IsCurrent = Ws.Id === EditWorkspace;
                      return (
                        <button
                          key={Ws.Id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={IsCurrent}
                          data-workspace-id={Ws.Id}
                          className={
                            "studio-workspace-option" +
                            (IsCurrent ? " active" : "")
                          }
                          onClick={() => {
                            SetEditWorkspace(Ws.Id);
                            SetWorkspaceMenuOpen(false);
                          }}
                        >
                          <div className="studio-level-option-main">
                            <span>{Ws.Label}</span>
                            <small>{Ws.Description}</small>
                          </div>
                          <kbd>{Ws.Shortcut}</kbd>
                          {IsCurrent && <Glyph Name="check" Size={13} />}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
          <label
            className="viewport-projection"
            title="Viewport view & camera projection"
          >
            <select
              aria-label="Viewport projection"
              value={Use2DAnalytical ? "MAP2D" : Projection}
              onChange={(Event) => {
                const NextVal = Event.target.value;
                if (NextVal === "MAP2D") {
                  SetUse2DAnalytical(true);
                } else {
                  SetUse2DAnalytical(false);
                  SetProjection(NextVal);
                }
              }}
            >
              <optgroup label="3D Projection">
                {[
                  ["PERSP", "Perspective"],
                  ["ORTHO", "Orthographic"],
                  ["TOP", "Top"],
                  ["FRONT", "Front"],
                  ["RIGHT", "Right"],
                ].map(([Key, Label]) => (
                  <option key={Key} value={Key}>
                    {Label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Analytical Mode">
                <option value="MAP2D">2D Map</option>
              </optgroup>
            </select>
            <span className="vp-select-caret">
              <ToolGlyph Name="chevron" Size={12} />
            </span>
          </label>
          <div className="viewport-secondary-tools vp-utility-well">
            {RunMode === "EDIT" && (
              <button
                type="button"
                className="viewport-icon-button"
                aria-label="Toggle workspace toolbar position"
                title={
                  Slot === "top"
                    ? "Dock toolbar to bottom"
                    : "Dock toolbar to top"
                }
                onClick={() =>
                  SetWorkspaceDock((Prev) => (Prev === "top" ? "bottom" : "top"))
                }
              >
                <ToolGlyph
                  Name={Slot === "top" ? "dock-bottom" : "dock-top"}
                  Size={15}
                />
              </button>
            )}
            <button
              className="viewport-icon-button"
              aria-label="Construct"
              title="Construct an entity · Ctrl+A"
              onClick={() => OpenConstruct(true)}
            >
              <ToolGlyph Name="plus" Size={15} />
            </button>
            <button
              className="viewport-icon-button"
              aria-label="Frame selected"
              title="Focus 3D camera on selected entity (F)"
              onClick={() => SetFocusNonce((N) => N + 1)}
            >
              <ToolGlyph Name="focus" Size={15} />
            </button>
            <button
              className="viewport-icon-button"
              aria-label="Split viewport"
              aria-pressed={SplitView}
              title={SplitView ? "Return to single view" : "Split viewport"}
              onClick={() => SetSplitView((Previous) => !Previous)}
            >
              <ToolGlyph Name="split" Size={15} />
            </button>
            <button
              className="viewport-icon-button"
              aria-label="Viewport diagnostics"
              aria-pressed={Debug > 0}
              title="Diagnostics · F3"
              onClick={() => SetDebug((Previous) => (Previous ? 0 : 1))}
            >
              <ToolGlyph Name="diagnostics" Size={15} />
            </button>
            <button
              className="viewport-icon-button"
              aria-label="Viewport settings"
              aria-expanded={ViewportSettings}
              title="Viewport settings and debug views"
              onClick={() => ShowViewportSettings(!ViewportSettings)}
            >
              <ToolGlyph Name="settings" Size={15} />
            </button>
          </div>
        </div>
      </div>
    );
  };
  const WorkspaceToolbar = RenderUnifiedToolsBar;
  const Viewport = () => (
    <>
      <div
        className={
          "viewport-toolbar" +
          (LevelMenuOpen || WorkspaceMenuOpen ? " level-open" : "")
        }
        role="toolbar"
        aria-label="Viewport tools"
      >
        <div className="vp-doc-bar">
          <div className="vp-doc-left">
            <span className="vp-eyebrow">
              {`STUDIO LOBBY · ${LevelSummary.toUpperCase()}`}
            </span>
            <div className="studio-level-picker">
              <button
                type="button"
                className={
                  "studio-level-trigger" + (LevelMenuOpen ? " open" : "")
                }
                aria-label="Switch level"
                aria-haspopup="menu"
                aria-expanded={LevelMenuOpen}
                title="Switch level (0 shader recompiles)"
                onClick={() => {
                  SetWorkspaceMenuOpen(false);
                  SetLevelMenuOpen((Prev) => !Prev);
                }}
              >
                <span className="vp-title-text">
                  {ActiveLevel?.Label || "Studio Lobby"}
                </span>
                <svg
                  className="studio-level-chevron"
                  width="11"
                  height="11"
                  viewBox="0 0 12 12"
                  aria-hidden="true"
                >
                  <path
                    d="M3 4.5 6 7.5 9 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              {LevelMenuOpen && (
                <>
                  <div
                    className="studio-popover-scrim"
                    onPointerDown={() => SetLevelMenuOpen(false)}
                  />
                  <div
                    className="studio-level-popover"
                    role="menu"
                    aria-label="Levels"
                    onKeyDown={(Event) => {
                      if (Event.key === "Escape") {
                        Event.stopPropagation();
                        SetLevelMenuOpen(false);
                      }
                    }}
                  >
                    <header>
                      <span>Switch Level</span>
                      <small>Instant cached switch</small>
                    </header>
                    {[
                      {
                        Heading: "Studio Stages",
                        Ids: [
                          "studio-lobby-3",
                          "studio-lobby-2",
                          "studio-lobby",
                          "showcase",
                        ],
                      },
                      {
                        Heading: "Interactive & Sims",
                        Ids: ["studio-training", "studio-trex"],
                      },
                    ].map((Group) => (
                      <div className="studio-level-group" key={Group.Heading}>
                        <div className="studio-level-group-label">
                          {Group.Heading}
                        </div>
                        {Group.Ids.map((Id) => {
                          const Lvl = StudioLevels.find((Item) => Item.Id === Id);
                          if (!Lvl) return null;
                          const IsCurrent = Lvl.Id === LevelId;
                          const Tag =
                            Id === "studio-training"
                              ? "Drivable"
                              : Id === "studio-trex"
                                ? "Robotics"
                                : Id === "showcase"
                                  ? "Primitives"
                                  : "Stage";
                          return (
                            <button
                              key={Lvl.Id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={IsCurrent}
                              data-level-id={Lvl.Id}
                              className={
                                "studio-level-option" +
                                (IsCurrent ? " active" : "")
                              }
                              onClick={() => SwitchLevel(Lvl.Id)}
                            >
                              <div className="studio-level-option-main">
                                <span>{Lvl.Label}</span>
                                <small>{Lvl.Subtitle}</small>
                              </div>
                              <span className="studio-level-tag">{Tag}</span>
                              {IsCurrent && <Glyph Name="check" Size={13} />}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
          <div className="vp-doc-right">
            <span className="vp-status-caption">
              {RunMode === "EDIT" && EditWorkspace !== "object"
                ? `${ActiveEditWorkspace.Label} workspace · ${Subject?.Name || "Scene"}`
                : `Cached · ${StudioTelemetry.ShaderRecompiles} recompiles`}
            </span>
            <div className="viewport-modes" role="group" aria-label="Editor mode">
              {[
                ["EDIT", "edit", "Edit"],
                ["SIM", "simulate", "Sim"],
                ["PLAY", "play", "Play"],
              ].map(([Mode, Symbol, Label]) => (
                <button
                  key={Mode}
                  aria-label={Label + " mode"}
                  aria-pressed={RunMode === Mode}
                  className={
                    RunMode === Mode
                      ? Mode === "PLAY"
                        ? "active active-play"
                        : "active"
                      : ""
                  }
                  title={
                    Mode === "EDIT"
                      ? "Free Orbit / Pan / Zoom & click-to-select studio editing"
                      : Mode === "PLAY"
                        ? IsStudioTrainingLevel(LevelId)
                          ? "Drive GRIT Hero Car live on Training Proving Ground"
                          : "Run Car Configurator Camera & opening cinematic reveal"
                        : "Interactive lighting & physics simulation preview"
                  }
                  onClick={() => {
                    SetRunMode(Mode);
                    if (Mode === "PLAY") {
                      SetPaused(false);
                      SetActivePreset(null);
                      if (!IsStudioTrainingLevel(LevelId))
                        SetIntroNonce((N) => N + 1);
                      Toast(
                        IsStudioTrainingLevel(LevelId)
                          ? "Play mode · Drive with WASD / Arrows · Space Handbrake"
                          : "Play mode · Game Camera active & moving",
                      );
                    } else if (Mode === "SIM") {
                      SetPaused(false);
                      Toast(
                        "Sim mode · Unrestricted Editor Camera (Simulation live)",
                      );
                    } else {
                      Toast("Edit mode · Unrestricted Editor Camera");
                    }
                  }}
                >
                  <span>{Label}</span>
                </button>
              ))}
              {RunMode === "PLAY" && (
                <button
                  aria-label={Paused ? "Resume Play" : "Pause Play"}
                  aria-pressed={Paused}
                  className={"viewport-mode-icon" + (Paused ? " active" : "")}
                  title={Paused ? "Resume simulation" : "Pause simulation"}
                  onClick={() => {
                    SetPaused((Prev) => !Prev);
                    Toast(Paused ? "Simulation resumed" : "Simulation paused");
                  }}
                >
                  <span>{Paused ? "▶" : "❚❚"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
        {WorkspaceToolbar("top")}
      </div>
      {ViewportSettings && (
        <section
          className="viewport-settings"
          role="dialog"
          aria-label="Viewport settings"
          onKeyDown={(Event) => {
            if (Event.key === "Escape") {
              Event.stopPropagation();
              ShowViewportSettings(false);
            }
          }}
        >
          <header>
            Viewport settings
            <button
              aria-label="Close viewport settings"
              onClick={() => ShowViewportSettings(false)}
            >
              ×
            </button>
          </header>
          <label>
            Debug view
            <select
              autoFocus
              aria-label="Viewport debug view"
              value={Debug}
              onChange={(Event) => SetDebug(+Event.target.value)}
            >
              {DebugViews.map((View, Index) => (
                <option key={View} value={Index}>
                  {View}
                </option>
              ))}
            </select>
          </label>
          <label className="viewport-setting-toggle">
            2D Analytical Map
            <input
              type="checkbox"
              aria-label="2D Analytical Map"
              checked={Use2DAnalytical}
              onChange={(Event) => SetUse2DAnalytical(Event.target.checked)}
            />
          </label>
          <label className="viewport-setting-toggle">
            HiZ overlay
            <input
              type="checkbox"
              aria-label="HiZ overlay"
              checked={HiZ}
              onChange={(Event) => ToggleHiZ(Event.target.checked)}
            />
          </label>
          <label className="viewport-setting-toggle">
            Alias overlay
            <input
              type="checkbox"
              aria-label="Alias overlay"
              checked={Alias}
              onChange={(Event) => ToggleAlias(Event.target.checked)}
            />
          </label>
          <label>
            Patch error budget
            <select
              aria-label="Patch error budget"
              value={PatchError}
              onChange={(Event) => SetPatchError(+Event.target.value)}
            >
              {[0.5, 1, 2, 4].map((Value) => (
                <option key={Value} value={Value}>
                  {Value} px
                </option>
              ))}
            </select>
          </label>
          <label>
            Workspace toolbar
            <select
              aria-label="Workspace toolbar dock"
              value={WorkspaceDock}
              onChange={(Event) => SetWorkspaceDock(Event.target.value)}
            >
              <option value="top">Top (under toolbar)</option>
              <option value="bottom">Bottom (above telemetry)</option>
            </select>
          </label>
          <p>
            F3 / Shift+F3 cycle debug views. These are HTML diagnostic
            selections; no native render buffers are connected.
          </p>
        </section>
      )}
      <div
        className={"scene-image " + (SplitView ? "split-view" : "")}
        title="Real-time WebGL2 Photographic Studio Viewport · Drag to orbit, Shift+Drag to pan, Scroll to zoom, Click to select"
      >
        {Use2DAnalytical ? (
          <>
            <CheckerViewport
              Rows={Rows}
              Hidden={Hidden}
              Selected={Selected}
              Select={SelectRow}
            />
            {SplitView && (
              <CheckerViewport
                Rows={Rows}
                Hidden={Hidden}
                Selected={Selected}
                Select={SelectRow}
                View={2}
              />
            )}
          </>
        ) : (
          <>
            <StudioViewport
              Rows={Rows}
              Values={Values}
              Hidden={Hidden}
              Selected={Selected}
              Select={SelectRow}
              RunMode={RunMode}
              Paused={Paused}
              TogglePaused={() => SetPaused((Prev) => !Prev)}
              SetRunMode={SetRunMode}
              LevelId={LevelId}
              ActivePreset={ActivePreset}
              SelectPreset={(Idx) => {
                SetActivePreset(Idx);
                Toast("Camera preset · " + ConfiguratorPresets[Idx].Label);
              }}
              IntroNonce={IntroNonce}
              ReplayIntro={() => {
                SetActivePreset(null);
                SetIntroNonce((N) => N + 1);
              }}
              FocusNonce={FocusNonce}
              GizmoMode={GizmoMode}
              SetGizmoMode={(Mode) => {
                SetGizmoMode(Mode);
                if (Mode !== "off" && RunMode === "PLAY") SetRunMode("EDIT");
              }}
              OnTransformEntity={(EntityId, Patch) => {
                AssignValues((Previous) => {
                  const Cur = Previous[EntityId] || {};
                  const NextYaw =
                    Patch.YawDeg !== undefined
                      ? Patch.YawDeg
                      : Number(Cur.Rotation?.[1] ?? Cur.YawDeg ?? 0);
                  const NextRot = [
                    Number(Cur.Rotation?.[0] ?? 0),
                    NextYaw,
                    Number(Cur.Rotation?.[2] ?? 0),
                  ];
                  return {
                    ...Previous,
                    [EntityId]: {
                      ...Cur,
                      ...(Patch.Position ? { Position: Patch.Position } : {}),
                      ...(Patch.YawDeg !== undefined
                        ? { YawDeg: NextYaw, Rotation: NextRot }
                        : {}),
                    },
                  };
                });
              }}
              OnThumbnails={(Captured) => {
                SetObjectThumbnails((Previous) => {
                  let Changed = false;
                  for (const [Key, Url] of Object.entries(Captured)) {
                    if (Previous[Key] !== Url) {
                      Changed = true;
                      break;
                    }
                  }
                  return Changed ? { ...Previous, ...Captured } : Previous;
                });
              }}
              OnTelemetry={SetStudioTelemetry}
              DriveCamMode={DriveCamMode}
              SetDriveCamMode={SetDriveCamMode}
              ResetDriveNonce={ResetDriveNonce}
              OnResetDrive={() => {
                SetResetDriveNonce((N) => N + 1);
                Toast("Vehicle & cones reset");
              }}
              OnDriveTelemetry={SetDriveTelemetry}
              View={1}
            />
            {SplitView && (
              <StudioViewport
                Rows={Rows}
                Values={Values}
                Hidden={Hidden}
                Selected={Selected}
                Select={SelectRow}
                RunMode="EDIT"
                Paused={true}
                TogglePaused={() => {}}
                SetRunMode={SetRunMode}
                LevelId={LevelId}
                ActivePreset={null}
                SelectPreset={() => {}}
                IntroNonce={0}
                ReplayIntro={() => {}}
                FocusNonce={FocusNonce}
                DriveCamMode={DriveCamMode}
                SetDriveCamMode={SetDriveCamMode}
                View={2}
              />
            )}
          </>
        )}
        {Debug > 0 && (
          <DiagnosticsCard
            Rows={Rows}
            VisibleCount={SceneInventory.Visible}
            DebugName={DebugViews[Debug]}
            HiZ={HiZ}
            Alias={Alias}
            PatchError={PatchError}
            DriveTelemetry={DriveTelemetry}
            Close={() => {
              SetDebug(0);
              document
                .querySelector('[aria-label="Viewport diagnostics"]')
                ?.focus();
            }}
          />
        )}
        {Settings.FPS && (
          <div className="fps-overlay">
            <BrowserFPS />
          </div>
        )}
        {Console && (
          <div className="console">
            <input
              aria-label="Command line"
              placeholder="find"
              onKeyDown={(Event) => {
                if (Event.key === "Enter") {
                  Search(Event.currentTarget.value.replace(/^find\s*/, ""));
                  Event.currentTarget.value = "";
                  Toast("Outliner search updated");
                }
              }}
            />
            <button onClick={() => ShowConsole(false)}>×</button>
          </div>
        )}
      </div>
      {WorkspaceToolbar("bottom")}
      <footer
        className="viewport-footer"
        title="Real-time WebGL2 PBR Studio Prototype telemetry"
      >
        {IsStudioTrainingLevel(LevelId) && DriveTelemetry ? (
          <>
            GRIT 4-WHEEL · <b>{Math.round(DriveTelemetry.SpeedKmh)} km/h</b> · G
            <b>{DriveTelemetry.GearLabel}</b> · {DriveTelemetry.EngineRpm} RPM ·{" "}
            {DriveTelemetry.SurfaceName} (μ {DriveTelemetry.SurfaceGrip.toFixed(2)}) ·{" "}
          </>
        ) : null}
        WEBGL2 PBR · <b>{StudioTelemetry.Fps} FPS</b> ·{" "}
        <b>{(StudioTelemetry.Triangles / 1000).toFixed(1)}k tris</b> ·{" "}
        {StudioTelemetry.DrawCalls} draws ·{" "}
        <b>{StudioTelemetry.ShaderRecompiles} shader recompiles</b> (cached{" "}
        {StudioTelemetry.CachedSurfaces} surfaces)
        {LevelSwitchMs > 0 ? ` · switch ${LevelSwitchMs} ms` : ""} ·{" "}
        {StudioTelemetry.VehicleSource}
      </footer>
    </>
  );
  const ReferenceCards = (
    Slice = ["clouds", "local-cloud"].includes(Subject.Panel)
      ? "summary"
      : "all",
  ) => (
    <ReferencePanel
      Subject={Subject}
      Rows={Rows}
      Values={Values}
      Hidden={Hidden}
      Collapsed={Collapsed}
      Apply={ApplyReference}
      Slice={Slice}
    />
  );
  const PanelBody = (Tab) =>
    Tab === "Outliner" ? (
      Outliner()
    ) : Tab === "Viewport" ? (
      Viewport()
    ) : Tab === "ShaderEditor" ? (
      ShaderBody(true)
    ) : Tab === "Inspector" ? (
      <>
        <div className="inspector-scroll" key={Subject.Id}>
          {Subject.Panel === "group" ? (
            <FolderInspector
              Subject={Subject}
              Rows={Rows}
              Hidden={Hidden}
              Values={Values[Selected] || {}}
              Change={Change}
              Select={(Id) => {
                const Seen = new Set();
                let Row = SceneInventory.ById.get(Id);
                const Parents = [];
                while (Row?.Parent && !Seen.has(Row.Parent)) {
                  Seen.add(Row.Parent);
                  Parents.push(Row.Parent);
                  Row = SceneInventory.ById.get(Row.Parent);
                }
                Collapse((Previous) => ({
                  ...Previous,
                  ...Object.fromEntries(
                    Parents.map((Parent) => [Parent, false]),
                  ),
                }));
                Search("");
                Filter([]);
                SelectRow(Id);
              }}
              ToggleHidden={ToggleHidden}
            />
          ) : Subject.Panel === "studio-vehicle" ? (
            <StudioVehicleInspector
              Subject={Subject}
              Values={Values[Selected] || {}}
              Change={Change}
              Hidden={Hidden[Selected]}
              ToggleHidden={() => ToggleHidden(Selected)}
              OnFocus={() => SetFocusNonce((N) => N + 1)}
            />
          ) : Subject.Panel === "studio-trex" ? (
            <StudioTRexInspector
              Subject={Subject}
              Values={Values[Selected] || {}}
              Change={Change}
              Telemetry={StudioTelemetry.TRexTelemetry}
            />
          ) : Subject.Panel === "studio-procedural" ? (
            <StudioProceduralInspector
              Subject={Subject}
              Rows={Rows}
              AllValues={Values}
              Values={Values[Selected] || {}}
              Change={Change}
              Hidden={Hidden[Selected]}
              ToggleHidden={() => ToggleHidden(Selected)}
              Select={SelectRow}
              OnFocus={() => SetFocusNonce((N) => N + 1)}
              OnAimAtHero={AimRigAtHero}
            />
          ) : (
            <>
              <Inspector
                Subject={Subject}
                Values={Values[Selected] || {}}
                Change={Change}
                Hidden={Hidden[Selected]}
                ToggleHidden={() => ToggleHidden(Selected)}
                OpenShader={() => OpenShader(Selected)}
                OpenFracture={() => {
                  try {
                    OpenFracture(Subject, Values[Selected] || {});
                  } catch {
                    Toast(
                      "Browser storage is unavailable; cannot open the object fracture editor.",
                    );
                  }
                }}
                OpenWind={() => {
                  WindOpener.current = document.activeElement;
                  EditWind(Selected);
                }}
                OpenWindField={(Id) => {
                  WindOpener.current = document.activeElement;
                  EditWind(Id);
                }}
                WindFields={WindFields}
                AllValues={Values}
                AllHidden={Hidden}
                ReferenceDetailCards={
                  Subject.Panel === "light" && !Subject.ReferenceOnly
                    ? ReferenceCards("details")
                    : null
                }
                CloudCoverageCards={
                  ["clouds", "local-cloud"].includes(Subject.Panel)
                    ? ReferenceCards("coverage")
                    : null
                }
                ReferenceCards={
                  ["sun", "wind", "clouds", "local-cloud", "light"].includes(
                    Subject.Panel,
                  )
                    ? ReferenceCards(
                        Subject.Panel === "light" && !Subject.ReferenceOnly
                          ? "summary"
                          : undefined,
                      )
                    : null
                }
              />
              {Subject.Panel === "camera" && IsStudioLobbyLevel(LevelId) && (
                <StudioCameraExtensionCard
                  Subject={Subject}
                  Values={Values[Selected] || {}}
                  Change={Change}
                  ActivePreset={ActivePreset}
                  SelectPreset={(Idx) => {
                    SetActivePreset(Idx);
                    Toast("Camera preset · " + ConfiguratorPresets[Idx].Label);
                  }}
                  ReplayIntro={() => {
                    SetRunMode("PLAY");
                    SetPaused(false);
                    SetActivePreset(null);
                    SetIntroNonce((N) => N + 1);
                  }}
                />
              )}
              {Subject.Panel === "light" && IsStudioLobbyLevel(LevelId) && (
                <StudioLightExtensionCard
                  Subject={Subject}
                  Rows={Rows}
                  Values={Values[Selected] || {}}
                  Change={Change}
                  Select={SelectRow}
                />
              )}
            </>
          )}
          {![
            "sun",
            "height-fog",
            "wind",
            "clouds",
            "local-cloud",
            "light",
          ].includes(Subject.Panel) &&
            HasReferencePanel(Subject) &&
            ReferenceCards()}
        </div>
        <footer className="inspector-footer">
          <span>{Subject.Description}</span>
          <span>HTML preview</span>
        </footer>
      </>
    ) : (
      <div className="empty-dock">Choose a panel from the + tab menu</div>
    );
  const AssetsBlocking =
    AssetsOpen && AssetsStage === "full" && !DraggingColour;
  const ResolveFallbackColourSlot = () => {
    if (ShaderAsset) {
      return {
        Label: ShaderAsset.Name + " · Base colour",
        AssignHex: (Hex) =>
          StoreAssets((Previous) =>
            Previous.map((Asset) =>
              Asset.Id === ShaderAsset.Id
                ? {
                    ...Asset,
                    Material: ChangeChannel(
                      ResolveMaterial({ Material: Asset.Material }),
                      "colour",
                      { Source: "Fill", Fill: Hex },
                    ),
                  }
                : Asset,
            ),
          ),
      };
    }
    if (Subject?.Panel === "studio-vehicle") {
      return {
        Label: Subject.Name + " · Automotive Paint",
        AssignHex: (Hex) =>
          AssignValues((Previous) => ({
            ...Previous,
            [Subject.Id]: { ...Previous[Subject.Id], PaintHex: Hex },
          })),
      };
    }
    if (Subject?.Panel === "studio-trex") {
      return {
        Label: Subject.Name + " · Actuator Barrel Finish",
        AssignHex: (Hex) =>
          AssignValues((Previous) => ({
            ...Previous,
            [Subject.Id]: { ...Previous[Subject.Id], ActuatorHex: Hex },
          })),
      };
    }
    if (Subject?.Panel === "geometry") {
      return {
        Label: Subject.Name + " · Base colour",
        AssignHex: (Hex) =>
          AssignValues((Previous) => ({
            ...Previous,
            [Subject.Id]: {
              ...Previous[Subject.Id],
              Material: ChangeChannel(
                ResolveMaterial(Previous[Subject.Id] || {}),
                "colour",
                { Source: "Fill", Fill: Hex },
              ),
            },
          })),
      };
    }
    if (Subject?.Panel === "group") {
      return {
        Label: Subject.Name + " · Collection accent",
        AssignHex: (Hex) =>
          AssignValues((Previous) => ({
            ...Previous,
            [Subject.Id]: { ...Previous[Subject.Id], Tint: Hex },
          })),
      };
    }
    if (Subject?.Panel === "sun") {
      return {
        Label: Subject.Name + " · Sun Tint",
        AssignHex: (Hex) =>
          AssignValues((Previous) => ({
            ...Previous,
            [Subject.Id]: {
              ...Previous[Subject.Id],
              "Colour source": false,
              "Sun Tint": Hex,
            },
          })),
      };
    }
    const SheetFields = Panels[Subject?.Panel] || [];
    const PrimaryColourField = SheetFields.find(
      (Field) => Field.Control === "Colour" && !Field.ReadOnly,
    );
    if (Subject && PrimaryColourField) {
      return {
        Label: Subject.Name + " · " + PrimaryColourField.Label,
        AssignHex: (Hex) =>
          AssignValues((Previous) => ({
            ...Previous,
            [Subject.Id]: {
              ...Previous[Subject.Id],
              [PrimaryColourField.Label]: Hex,
            },
          })),
      };
    }
    if (Subject && HasReferencePanel(Subject)) {
      return {
        Label: Subject.Name + " · Inspector colour",
        AssignHex: (Hex) => {
          for (const Frame of document.querySelectorAll(
            "iframe.reference-inspector-frame",
          )) {
            Frame.contentWindow?.postMessage(
              { ReferenceApplyColour: true, Hex },
              "*",
            );
          }
        },
      };
    }
    const FirstGeometry = Rows.find((Row) => Row.Panel === "geometry");
    if (FirstGeometry) {
      return {
        Label: FirstGeometry.Name + " · Base colour",
        AssignHex: (Hex) =>
          AssignValues((Previous) => ({
            ...Previous,
            [FirstGeometry.Id]: {
              ...Previous[FirstGeometry.Id],
              Material: ChangeChannel(
                ResolveMaterial(Previous[FirstGeometry.Id] || {}),
                "colour",
                { Source: "Fill", Fill: Hex },
              ),
            },
          })),
      };
    }
    return null;
  };
  const ActiveSlot = GetActiveColourSlot();
  const FallbackSlot = ResolveFallbackColourSlot();
  const ActiveColourTargetLabel =
    ActiveSlot && (!ActiveSlot.Element || ActiveSlot.Element.isConnected)
      ? ActiveSlot.Label
      : FallbackSlot?.Label || FocusedColourLabel;
  const WorkspaceThemeTable = {
    OLED: { Strip: "#040405", Dock: "#0a0a0c", Tab: "#16161a", TabHover: "#222228", Text: "#f2f2f5", Muted: "#8d9099", Gap: "#1e1e22" },
    Dark: { Strip: "#0a0a0a", Dock: "#121212", Tab: "#26262c", TabHover: "#32323a", Text: "#f0f0f0", Muted: "#999999", Gap: "#262626" },
    Light: { Strip: "#dfe4ec", Dock: "#f6f7fa", Tab: "#e9edf3", TabHover: "#d6dde8", Text: "#15171c", Muted: "#5e6470", Gap: "#cdd4df" },
    Sepia: { Strip: "#e2d6c1", Dock: "#f5efe3", Tab: "#ebe0cd", TabHover: "#ded0b7", Text: "#2b2216", Muted: "#726149", Gap: "#d2c3aa" },
    Dracula: { Strip: "#191a23", Dock: "#22232f", Tab: "#2d2f3f", TabHover: "#3a3d52", Text: "#f8f8f2", Muted: "#9ea4c2", Gap: "#343746" },
    Nord: { Strip: "#1f242d", Dock: "#272c36", Tab: "#323946", TabHover: "#3d4656", Text: "#eceff4", Muted: "#9aa5b8", Gap: "#3b4252" },
    GitHub: { Strip: "#080b10", Dock: "#0d1117", Tab: "#181e26", TabHover: "#222a35", Text: "#e6edf3", Muted: "#8b949e", Gap: "#21262d" },
  };
  const ActiveWsTheme = WorkspaceThemeTable[Settings.Theme] || WorkspaceThemeTable.Dark;
  return (
    <>
      <main
        className={"workspace " + (Wide ? "inspector-workspace" : "")}
        inert={
          Construct || Shade || AssetsBlocking || WindSubject ? "" : undefined
        }
        style={{
          "--left": LeftWidth + "px",
          "--right": RightWidth + "px",
          "--ws-strip": ActiveWsTheme.Strip,
          "--ws-dock": ActiveWsTheme.Dock,
          "--ws-tab": ActiveWsTheme.Tab,
          "--ws-tab-hover": ActiveWsTheme.TabHover,
          "--ws-text": ActiveWsTheme.Text,
          "--ws-muted": ActiveWsTheme.Muted,
          "--ws-gap": ActiveWsTheme.Gap,
        }}
      >
        {["Left", "Centre", "Right"].map((Side) => (
          <section
            className={"dock " + Side.toLowerCase()}
            key={Side}
            aria-label={Side + " editor dock"}
          >
            {TabStrip(Side)}
            {PanelBody(
              PaneTabs[Side].includes(Active[Side])
                ? Active[Side]
                : PaneTabs[Side][0],
            )}
            {Side !== "Centre" && (
              <div
                className={"divider " + Side.toLowerCase()}
                role="separator"
                aria-orientation="vertical"
                aria-label={"Resize " + Side + " panel"}
                onPointerDown={(Event) => {
                  Divider.current = {
                    Side,
                    Width: Side === "Left" ? LeftWidth : RightWidth,
                    X: Event.clientX,
                  };
                  document.body.classList.add("resizing");
                }}
              />
            )}
          </section>
        ))}
      </main>
      {ShaderFloating && (
        <div inert={Shade || AssetsBlocking || WindSubject ? "" : undefined}>
          <ShaderPanel
            Close={() => FloatShader(false)}
            Dock={DockShader}
            Children={ShaderBody()}
          />
        </div>
      )}
      <div inert={WindSubject ? "" : undefined}>
        <Notch
          Open={Shade}
          Toggle={ToggleShade}
          Activate={() => OpenAssets(false)}
          Settings={Settings}
          Assign={Assign}
          Name={Name}
        />
        <AssetPanel
          Open={AssetsOpen}
          Toggle={ToggleAssets}
          Activate={() => OpenShade(false)}
          Assets={AssetRecords}
          Store={StoreAssets}
          Subject={Subject}
          Values={Values[Selected] || {}}
          Targets={Rows.filter((Row) => Row.Panel === "geometry")}
          Apply={(Material, Id) =>
            AssignValues((Previous) => ({
              ...Previous,
              [Id]: { ...Previous[Id], Material },
            }))
          }
          EditMaterial={OpenShader}
          ApplyColour={(ColourEntry) =>
            ApplyToActiveColourSlot(ColourEntry, ResolveFallbackColourSlot())
          }
          ActiveColourTargetLabel={ActiveColourTargetLabel}
          StageChange={SetAssetsStage}
          OnColourDragChange={SetDraggingColour}
          Appearance={Settings}
        />
        {Wide && (
          <button
            className="return-viewport"
            onClick={() => Expand(false)}
            title="Return to three-column layout"
          >
            ← Viewport
          </button>
        )}
      </div>
      {Menu && (
        <>
          <div className="menu-dismiss" onPointerDown={() => ShowMenu(null)} />
          <div
            className="popup-menu"
            style={{
              left: Math.max(4, Math.min(innerWidth - 235, Menu.X)),
              top: Menu.Y,
            }}
            role="menu"
          >
            {Menu.Type === "Tabs" ? (
              <>
                <label>WORKSPACE</label>
                <button
                  onClick={() => {
                    ShowMenu(null);
                    ToggleAssets(true);
                  }}
                >
                  ContentBrowser
                </button>
                <button
                  onClick={() => {
                    ShowMenu(null);
                    if (
                      Subject.Panel !== "geometry" ||
                      !Values[Selected]?.Fracture?.Enabled
                    ) {
                      Toast(
                        "Select geometry and enable Fracture in its inspector first.",
                      );
                      return;
                    }
                    try {
                      OpenFracture(Subject, Values[Selected] || {});
                    } catch {
                      Toast("Browser storage is unavailable.");
                    }
                  }}
                >
                  Selected object fracture…
                </button>
                {["Outliner", "Viewport", "Inspector", "ShaderEditor"].map(
                  (Tab) => (
                    <button key={Tab} onClick={() => RestoreTab(Tab)}>
                      {Tab}
                    </button>
                  ),
                )}
                <hr />
                <button
                  onClick={() => {
                    ShowMenu(null);
                    OpenConstruct(true);
                  }}
                >
                  Construct… <small>Ctrl+A</small>
                </button>
                <button
                  onClick={() => {
                    Expand(!Wide);
                    ShowMenu(null);
                  }}
                >
                  {Wide ? "Three-column editor" : "Inspector workspace"}
                </button>
              </>
            ) : Menu.Type === "Filter" ? (
              <>
                <label>FILTER BY</label>
                {["Lights", "Sky", "Bodies", "Geometry", "Camera"].map(
                  (Label) => (
                    <button
                      key={Label}
                      onClick={() =>
                        Filter((Previous) =>
                          Previous.includes(Label)
                            ? Previous.filter((Value) => Value !== Label)
                            : [...Previous, Label],
                        )
                      }
                    >
                      <i className={Filters.includes(Label) ? "green" : ""} />
                      {Label}
                      {Filters.includes(Label) && (
                        <Glyph Name="check" Size={14} />
                      )}
                    </button>
                  ),
                )}
                <hr />
                <button
                  onClick={() => {
                    Filter([]);
                    ShowMenu(null);
                  }}
                >
                  Clear filters
                </button>
              </>
            ) : Menu.Type === "File" ? (
              <>
                <button onClick={SaveFile}>Export HTML UI state…</button>
                <button
                  onClick={() => {
                    FileInput.current.click();
                    ShowMenu(null);
                  }}
                >
                  Import HTML UI state…
                </button>
                <hr />
                <button
                  onClick={() => {
                    AssignRows(
                      PrepareLightRows(EnsureReferenceLights(InitialRows), 1),
                    );
                    AssignValues(
                      Object.fromEntries(
                        InitialRows.filter(
                          (Row) => Row.Panel === "geometry",
                        ).map((Row) => [
                          Row.Id,
                          {
                            Fracture: NormalizeFracture({
                              EditedAt: Date.now(),
                            }),
                          },
                        ]),
                      ),
                    );
                    AssignHidden({});
                    Collapse({});
                    Filter([]);
                    Search("");
                    Select("sun");
                    ResizeLeft(316);
                    ResizeRight(340);
                    ChangeSettings(DefaultSettings);
                    ShowMenu(null);
                  }}
                >
                  Restore native baseline
                </button>
                <button
                  onClick={() => {
                    ShowMenu(null);
                    ShowConsole(!Console);
                  }}
                >
                  Command line <small>`</small>
                </button>
              </>
            ) : (
              <>
                <label>{Subject.Name}</label>
                <button
                  disabled={IsEditorCamera(Subject)}
                  onClick={() => {
                    if (IsEditorCamera(Subject)) return;
                    RenameRow(Selected);
                    ShowMenu(null);
                  }}
                >
                  Rename <small>F2</small>
                </button>
                <button
                  disabled={IsEditorCamera(Subject)}
                  onClick={() => {
                    ToggleHidden(Selected);
                    ShowMenu(null);
                  }}
                >
                  {Hidden[Selected] ? "Show" : "Hide"}
                </button>
                <button
                  onClick={() => {
                    Expand(true);
                    ShowMenu(null);
                  }}
                >
                  Inspect in workspace
                </button>
                {Subject.Panel === "geometry" && (
                  <button
                    onClick={() => {
                      Change("Fracture", {
                        ...NormalizeFracture(Values[Selected]?.Fracture),
                        Enabled: !Values[Selected]?.Fracture?.Enabled,
                      });
                      ShowMenu(null);
                    }}
                  >
                    {Values[Selected]?.Fracture?.Enabled
                      ? "Disable fracture"
                      : "Enable fracture"}
                  </button>
                )}
                <button onClick={() => AddRow(Subject)}>Duplicate</button>
                {Subject.Panel !== "group" && (
                  <button
                    disabled={IsEditorCamera(Subject)}
                    title={
                      IsEditorCamera(Subject)
                        ? "The editor camera cannot be deleted"
                        : undefined
                    }
                    onClick={() => {
                      if (IsEditorCamera(Subject)) return;
                      AssignRows((Previous) => {
                        const Removed = new Set([Selected]);
                        let Changed = true;
                        while (Changed) {
                          Changed = false;
                          for (const Row of Previous)
                            if (
                              Removed.has(Row.Parent) &&
                              !Removed.has(Row.Id)
                            ) {
                              Removed.add(Row.Id);
                              Changed = true;
                            }
                        }
                        return Previous.filter((Row) => !Removed.has(Row.Id));
                      });
                      Select("showcase");
                      ShowMenu(null);
                    }}
                  >
                    Remove from HTML scene
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
      {WindSubject && (
        <WindEditor
          key={WindSubject.Id}
          Subject={WindSubject}
          Values={Values[WindSubject.Id] || {}}
          Fields={WindFields}
          Hidden={Hidden[WindSubject.Id]}
          SelectField={EditWind}
          NewField={() =>
            EditWind(
              AddRow(
                InitialRows.find((Row) => Row.Panel === "wind"),
                {},
              ),
            )
          }
          Rename={(Name) =>
            AssignRows((Previous) =>
              Previous.map((Row) =>
                Row.Id === WindSubject.Id ? { ...Row, Name } : Row,
              ),
            )
          }
          Change={(Key, Value) =>
            AssignValues((Previous) => ({
              ...Previous,
              [WindSubject.Id]: { ...Previous[WindSubject.Id], [Key]: Value },
            }))
          }
          Close={CloseWind}
        />
      )}
      {Construct && (
        <ConstructPanel
          Catalogue={[...PrepareLightRows(InitialRows, 1), ...ReferenceLights]
            .filter((Subject) => Subject.Panel !== "group")
            .map((Row) =>
              IsEditorCamera(Row)
                ? { ...Row, Name: "Main Camera", Description: "Scene camera" }
                : Row,
            )}
          Add={AddRow}
          Close={() => OpenConstruct(false)}
        />
      )}
      <input
        type="file"
        accept="application/json"
        hidden
        ref={FileInput}
        onChange={RestoreFile}
      />
      {Message && (
        <div className="toast" role="status">
          {Message}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("Editor")).render(<App />);
window.ProjectZeroHtml = {
  Panels: Object.keys(Panels),
  NativeSource: "9864969",
  EngineConnected: false,
};
