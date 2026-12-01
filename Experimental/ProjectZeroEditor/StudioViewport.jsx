import React, { useEffect, useRef, useState } from "react";
import { StudioRenderEngine } from "./StudioRenderEngine.js";
import {
  ClampGameCameraInsideLobby,
  ConfiguratorPresets,
  EvaluateOpeningReveal,
  IsStudioTrainingLevel,
  OpeningRevealDurationSec,
  ResolveStudioHierarchy,
  TrainingDriveCameraModes,
} from "./StudioLobbyScene.js";
import {
  EvaluateTrainingAreaTerrain,
  GritVehicleSolver,
  TrainingStageTeleports,
} from "./GritVehiclePhysics.js";

function Lerp(A, B, T) {
  return A + (B - A) * T;
}

function RotateVecAroundAxis(Vec, Axis, AngleRad) {
  const C = Math.cos(AngleRad);
  const S = Math.sin(AngleRad);
  const Al = Math.hypot(Axis[0], Axis[1], Axis[2]) || 1;
  const Kx = Axis[0] / Al, Ky = Axis[1] / Al, Kz = Axis[2] / Al;
  const Dot = Kx * Vec[0] + Ky * Vec[1] + Kz * Vec[2];
  const Cx = Ky * Vec[2] - Kz * Vec[1];
  const Cy = Kz * Vec[0] - Kx * Vec[2];
  const Cz = Kx * Vec[1] - Ky * Vec[0];
  return [
    Vec[0] * C + Cx * S + Kx * Dot * (1 - C),
    Vec[1] * C + Cy * S + Ky * Dot * (1 - C),
    Vec[2] * C + Cz * S + Kz * Dot * (1 - C),
  ];
}

function NormalizeVec3(V, Fallback = [0, 1, 0]) {
  const L = Math.hypot(V[0], V[1], V[2]);
  return L > 1e-6 ? [V[0] / L, V[1] / L, V[2] / L] : Fallback;
}

function CrossVec3(A, B) {
  return [
    A[1] * B[2] - A[2] * B[1],
    A[2] * B[0] - A[0] * B[2],
    A[0] * B[1] - A[1] * B[0],
  ];
}

function SphericalFromEyeTarget(Eye, Target) {
  const Dx = Eye[0] - Target[0];
  const Dy = Eye[1] - Target[1];
  const Dz = Eye[2] - Target[2];
  const Radius = Math.max(0.35, Math.hypot(Dx, Dy, Dz));
  const Azimuth = Math.atan2(Dx, Dz);
  const Elevation = Math.asin(Math.max(-0.998, Math.min(0.998, Dy / Radius)));
  return { Radius, Azimuth, Elevation };
}

function EyeFromSpherical(Target, Radius, Azimuth, Elevation) {
  const CosEl = Math.cos(Elevation);
  return [
    Target[0] + Math.sin(Azimuth) * CosEl * Radius,
    Target[1] + Math.sin(Elevation) * Radius,
    Target[2] + Math.cos(Azimuth) * CosEl * Radius,
  ];
}

function IntersectHorizontalPlane(Ray, PlaneY) {
  if (!Ray || Math.abs(Ray.Dir[1]) < 1e-5) return null;
  const T = (PlaneY - Ray.Origin[1]) / Ray.Dir[1];
  if (T <= 0.05 || T > 240) return null;
  return [
    Ray.Origin[0] + Ray.Dir[0] * T,
    PlaneY,
    Ray.Origin[2] + Ray.Dir[2] * T,
  ];
}

// Closest parameter t along axis line (Origin + Axis * t) to camera ray
function ClosestAxisParam(Ray, AxisOrigin, AxisDir) {
  if (!Ray) return 0;
  const Wx = Ray.Origin[0] - AxisOrigin[0];
  const Wy = Ray.Origin[1] - AxisOrigin[1];
  const Wz = Ray.Origin[2] - AxisOrigin[2];
  const A = Ray.Dir[0] * Ray.Dir[0] + Ray.Dir[1] * Ray.Dir[1] + Ray.Dir[2] * Ray.Dir[2];
  const B = Ray.Dir[0] * AxisDir[0] + Ray.Dir[1] * AxisDir[1] + Ray.Dir[2] * AxisDir[2];
  const C = AxisDir[0] * AxisDir[0] + AxisDir[1] * AxisDir[1] + AxisDir[2] * AxisDir[2];
  const D = Ray.Dir[0] * Wx + Ray.Dir[1] * Wy + Ray.Dir[2] * Wz;
  const E = AxisDir[0] * Wx + AxisDir[1] * Wy + AxisDir[2] * Wz;
  const Denom = A * C - B * B;
  if (Math.abs(Denom) < 1e-6) return 0;
  return (A * E - B * D) / Denom;
}

export default function StudioViewport({
  Rows,
  Values,
  Hidden,
  Selected,
  Select,
  RunMode,
  Paused,
  TogglePaused,
  SetRunMode,
  LevelId,
  ActivePreset,
  SelectPreset,
  IntroNonce,
  ReplayIntro,
  FocusNonce,
  GizmoMode = "translate",
  SetGizmoMode,
  OnTransformEntity,
  OnThumbnails,
  OnTelemetry,
  DriveCamMode = "chase",
  SetDriveCamMode,
  ResetDriveNonce = 0,
  OnResetDrive,
  OnDriveTelemetry,
  View = 1,
}) {
  const HostRef = useRef(null);
  const CanvasRef = useRef(null);
  const EngineRef = useRef(null);
  const HoveredAxisRef = useRef(null);
  const [HoveredAxis, SetHoveredAxis] = useState(null);
  const [ErrorMsg, SetErrorMsg] = useState("");
  const [HudState, SetHudState] = useState({
    Fps: 60,
    Phase: "Opening Reveal",
    IntroProgress: 0,
  });
  const [DriveHud, SetDriveHud] = useState(null);
  const [HeadlightsOnUi, SetHeadlightsOnUi] = useState(true);
  const [CamMenuOpen, SetCamMenuOpen] = useState(false);
  const [TrainingMenu, SetTrainingMenu] = useState(null);

  const DriveSolverRef = useRef(null);
  const DriveKeysRef = useRef({
    Throttle: false,
    Brake: false,
    SteerLeft: false,
    SteerRight: false,
    Handbrake: false,
  });
  const TouchInputRef = useRef({
    Throttle: 0,
    Brake: 0,
    Steer: 0,
    Handbrake: false,
  });
  const HeadlightsOnRef = useRef(true);
  const ChaseOrbitRef = useRef({
    YawOffset: 0,
    PitchOffset: 0.22,
    Dist: 6.6,
    UserInteractingAt: 0,
  });
  const LastDriveHudStampRef = useRef(0);

  // Live mutable refs so the requestAnimationFrame loop never recreates WebGL2
  const PropsRef = useRef({
    Rows,
    Values,
    Hidden,
    Selected,
    RunMode,
    Paused,
    LevelId,
    GizmoMode,
    DriveCamMode,
    SetDriveCamMode,
    OnResetDrive,
    OnDriveTelemetry,
    SetRunMode,
    TogglePaused,
    OnTransformEntity,
    OnThumbnails,
  });
  PropsRef.current = {
    Rows,
    Values,
    Hidden,
    Selected,
    RunMode,
    Paused,
    LevelId,
    GizmoMode,
    DriveCamMode,
    SetDriveCamMode,
    OnResetDrive,
    OnDriveTelemetry,
    SetRunMode,
    TogglePaused,
    OnTransformEntity,
    OnThumbnails,
  };

  useEffect(() => {
    const Val = Values["vehicle-hero"]?.HeadlightsOn;
    if (Val !== undefined) {
      HeadlightsOnRef.current = Boolean(Val);
      SetHeadlightsOnUi(Boolean(Val));
    }
  }, [Values["vehicle-hero"]?.HeadlightsOn]);

  // 1) UNRESTRICTED Editor Camera (EDIT & SIM modes, and Split View 2) — ZERO angle/position/zoom limits!
  const InitialEditEye =
    View === 2
      ? LevelId === "studio-trex"
        ? [-13.5, 6.4, 13.5]
        : [...ConfiguratorPresets[4].Eye]
      : LevelId === "studio-trex"
        ? [10.6, 4.1, 9.8]
        : LevelId === "studio-lobby-3"
          ? [5.85, 2.05, 8.25]
          : [6.2, 2.45, 7.85];
  const InitialEditTarget =
    View === 2
      ? LevelId === "studio-trex"
        ? [0.0, 2.95, 0.15]
        : [...ConfiguratorPresets[4].Target]
      : LevelId === "studio-trex"
        ? [0.0, 2.95, 0.15]
        : LevelId === "studio-lobby-3"
          ? [-0.55, 1.35, -0.65]
          : [0.0, 1.12, -0.25];
  const EditorCamRef = useRef({
    Eye: [...InitialEditEye],
    Target: [...InitialEditTarget],
    Up: [0, 1, 0],
    FovDeg: View === 2 ? ConfiguratorPresets[4].FovDeg : 40,
    GoalEye: [...InitialEditEye],
    GoalTarget: [...InitialEditTarget],
    GoalFovDeg: View === 2 ? ConfiguratorPresets[4].FovDeg : 40,
    FocusGlide: false,
  });

  // 2) MOVING Game / Car Configurator Camera (PLAY mode + live frustum in EDIT/SIM) — bounded inside studio set
  const GameCamRef = useRef({
    Eye: [...ConfiguratorPresets[0].Eye],
    Target: [...ConfiguratorPresets[0].Target],
    FovDeg: ConfiguratorPresets[0].FovDeg,
    GoalEye: [...ConfiguratorPresets[0].Eye],
    GoalTarget: [...ConfiguratorPresets[0].Target],
    GoalFovDeg: ConfiguratorPresets[0].FovDeg,
    IntroElapsed: 0,
    OrbitAngleOffset: 0,
    PresetGlide: false,
    ResumeOrbitAt: 0,
  });

  useEffect(() => {
    if (!CamMenuOpen && !TrainingMenu) return;
    const OnEsc = (Event) => {
      if (Event.key === "Escape") {
        SetCamMenuOpen(false);
        SetTrainingMenu(null);
      }
    };
    window.addEventListener("keydown", OnEsc);
    return () => window.removeEventListener("keydown", OnEsc);
  }, [CamMenuOpen, TrainingMenu]);

  // Reset cameras and GRIT vehicle state cleanly when switching levels
  useEffect(() => {
    SetCamMenuOpen(false);
    SetTrainingMenu(null);
    const ECam = EditorCamRef.current;
    const GCam = GameCamRef.current;
    if (IsStudioTrainingLevel(LevelId)) {
      if (!DriveSolverRef.current) DriveSolverRef.current = new GritVehicleSolver();
      else DriveSolverRef.current.Reset([-6, 0, 0], 0);
      ChaseOrbitRef.current = { YawOffset: 0, PitchOffset: 0.165, Dist: 6.4, UserInteractingAt: 0 };
      ECam.Eye = View === 2 ? [-22, 14, 24] : [-18.5, 6.2, 16.0];
      ECam.Target = [-2.5, 0.9, 0.0];
      ECam.FovDeg = 46;
      ECam.Up = [0, 1, 0];
      ECam.FocusGlide = false;
      GCam.Eye = [-12.3, 1.92, 0.0];
      GCam.Target = [-3.8, 0.82, 0.0];
      GCam.FovDeg = 48;
      GCam.IntroElapsed = 0;
      GCam.PresetGlide = false;
      SetDriveHud(DriveSolverRef.current.GetTelemetry(HeadlightsOnRef.current));
    } else if (LevelId === "studio-trex") {
      ECam.Eye = View === 2 ? [-13.5, 6.4, 13.5] : [10.6, 4.1, 9.8];
      ECam.Target = [0.0, 2.95, 0.15];
      ECam.FovDeg = 40;
      ECam.Up = [0, 1, 0];
      ECam.FocusGlide = false;
      if (View === 1) {
        GCam.Eye = [10.6, 4.1, 9.8];
        GCam.Target = [0.0, 2.95, 0.15];
        GCam.FovDeg = 40;
        GCam.IntroElapsed = 0;
        GCam.PresetGlide = false;
      }
      SetDriveHud(null);
    } else if (View === 1) {
      ECam.Eye = LevelId === "studio-lobby-3" ? [5.85, 2.05, 8.25] : [6.2, 2.45, 7.85];
      ECam.Target = LevelId === "studio-lobby-3" ? [-0.55, 1.35, -0.65] : [0.0, 1.12, -0.25];
      ECam.FovDeg = 40;
      ECam.Up = [0, 1, 0];
      ECam.FocusGlide = false;
      SetDriveHud(null);
    }
  }, [LevelId, View]);

  // Reset car position/cones on demand (R key or toolbar button)
  useEffect(() => {
    if (!ResetDriveNonce || View !== 1 || !IsStudioTrainingLevel(LevelId)) return;
    if (!DriveSolverRef.current) DriveSolverRef.current = new GritVehicleSolver();
    DriveSolverRef.current.Reset([-6, 0, 0], 0);
    ChaseOrbitRef.current.YawOffset = 0;
    ChaseOrbitRef.current.PitchOffset = 0.22;
    const GCam = GameCamRef.current;
    GCam.Eye = [-12.6, 2.35, 0.0];
    GCam.Target = [-4.0, 0.85, 0.0];
    SetDriveHud(DriveSolverRef.current.GetTelemetry(HeadlightsOnRef.current));
  }, [ResetDriveNonce, LevelId, View]);

  const TeleportToStage = (Stage) => {
    if (!Stage || View !== 1 || !IsStudioTrainingLevel(LevelId)) return;
    if (!DriveSolverRef.current) DriveSolverRef.current = new GritVehicleSolver();
    DriveSolverRef.current.Reset({
      SpawnPosition: Stage.Pos,
      SpawnYawDeg: Stage.YawDeg,
      PreserveCones: true,
    });
    const Yaw = (Stage.YawDeg * Math.PI) / 180;
    const FwdX = Math.cos(Yaw), FwdZ = -Math.sin(Yaw);
    const GCam = GameCamRef.current;
    const GroundY = DriveSolverRef.current.Pos[1];
    GCam.Eye = [Stage.Pos[0] - FwdX * 6.8, GroundY + 2.35, Stage.Pos[2] - FwdZ * 6.8];
    GCam.Target = [Stage.Pos[0] + FwdX * 2.2, GroundY + 0.85, Stage.Pos[2] + FwdZ * 2.2];
    ChaseOrbitRef.current.YawOffset = 0;
    ChaseOrbitRef.current.PitchOffset = 0.22;
    if (RunMode === "EDIT") SetRunMode("PLAY");
    if (Paused) TogglePaused();
    SetDriveHud(DriveSolverRef.current.GetTelemetry(HeadlightsOnRef.current));
  };

  // Real-time WASD / Arrow / Space / C / H / R keyboard controls for Training Area
  useEffect(() => {
    if (View !== 1 || !IsStudioTrainingLevel(LevelId)) return;
    const ClearKeys = () => {
      DriveKeysRef.current = {
        Throttle: false,
        Brake: false,
        SteerLeft: false,
        SteerRight: false,
        Handbrake: false,
      };
    };
    const OnKeyDown = (Event) => {
      if (
        Event.target.closest?.(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
        )
      )
        return;
      if (Event.ctrlKey || Event.metaKey || Event.altKey) return;
      const Code = Event.code;
      const Keys = DriveKeysRef.current;
      let IsDrivingKey = false;
      if (Code === "KeyW" || Code === "ArrowUp") {
        Keys.Throttle = true;
        IsDrivingKey = true;
      } else if (Code === "KeyS" || Code === "ArrowDown") {
        Keys.Brake = true;
        IsDrivingKey = true;
      } else if (Code === "KeyA" || Code === "ArrowLeft") {
        Keys.SteerLeft = true;
        IsDrivingKey = true;
      } else if (Code === "KeyD" || Code === "ArrowRight") {
        Keys.SteerRight = true;
        IsDrivingKey = true;
      } else if (Code === "Space") {
        Keys.Handbrake = true;
        IsDrivingKey = true;
      } else if (Code === "KeyC" && !Event.repeat) {
        const SetCam = PropsRef.current.SetDriveCamMode;
        if (SetCam) {
          SetCam((Prev) => {
            const Idx = TrainingDriveCameraModes.findIndex((M) => M.Id === Prev);
            return TrainingDriveCameraModes[(Idx + 1) % TrainingDriveCameraModes.length].Id;
          });
        }
      } else if (Code === "KeyH" && !Event.repeat) {
        HeadlightsOnRef.current = !HeadlightsOnRef.current;
        SetHeadlightsOnUi(HeadlightsOnRef.current);
      } else if (Code === "KeyR" && !Event.repeat) {
        PropsRef.current.OnResetDrive?.();
      }
      if (IsDrivingKey) {
        Event.preventDefault();
        if (PropsRef.current.RunMode === "EDIT") {
          PropsRef.current.SetRunMode?.("PLAY");
          if (PropsRef.current.Paused) PropsRef.current.TogglePaused?.();
        }
      }
    };
    const OnKeyUp = (Event) => {
      const Code = Event.code;
      const Keys = DriveKeysRef.current;
      if (Code === "KeyW" || Code === "ArrowUp") Keys.Throttle = false;
      else if (Code === "KeyS" || Code === "ArrowDown") Keys.Brake = false;
      else if (Code === "KeyA" || Code === "ArrowLeft") Keys.SteerLeft = false;
      else if (Code === "KeyD" || Code === "ArrowRight") Keys.SteerRight = false;
      else if (Code === "Space") Keys.Handbrake = false;
    };
    window.addEventListener("keydown", OnKeyDown);
    window.addEventListener("keyup", OnKeyUp);
    window.addEventListener("blur", ClearKeys);
    return () => {
      window.removeEventListener("keydown", OnKeyDown);
      window.removeEventListener("keyup", OnKeyUp);
      window.removeEventListener("blur", ClearKeys);
      ClearKeys();
    };
  }, [LevelId, View]);

  // Replay opening cinematic reveal on the GAME CAMERA (never hijacks Editor Camera)
  useEffect(() => {
    if (View === 2) return;
    const GCam = GameCamRef.current;
    GCam.IntroElapsed = 0;
    GCam.OrbitAngleOffset = 0;
    GCam.PresetGlide = false;
    GCam.ResumeOrbitAt = 0;
  }, [IntroNonce, View]);

  // Smooth glide on the GAME CAMERA when user selects a Car Configurator preset (1..6)
  useEffect(() => {
    if (View === 2 || ActivePreset == null) return;
    const Preset = ConfiguratorPresets[ActivePreset] || ConfiguratorPresets[0];
    const GCam = GameCamRef.current;
    if (PropsRef.current.LevelId === "studio-trex") {
      if (Preset.Id === "profile-65") {
        // Broadside museum profile along +X (Rigsters T-Rex faces +Z)
        GCam.GoalEye = [15.4, 2.85, -0.6];
        GCam.GoalTarget = [0.0, 2.65, -0.6];
        GCam.GoalFovDeg = 32;
      } else {
        GCam.GoalEye = [Preset.Eye[0] * 1.75, Preset.Eye[1] * 1.65 + 0.8, Preset.Eye[2] * 1.75];
        GCam.GoalTarget = [Preset.Target[0], Preset.Target[1] + 2.05, Preset.Target[2] + 0.15];
        GCam.GoalFovDeg = Math.max(32, Preset.FovDeg + 4);
      }
    } else {
      GCam.GoalEye = [...Preset.Eye];
      GCam.GoalTarget = [...Preset.Target];
      GCam.GoalFovDeg = Preset.FovDeg;
    }
    GCam.IntroElapsed = OpeningRevealDurationSec;
    GCam.OrbitAngleOffset = 0;
    GCam.PresetGlide = true;
    GCam.ResumeOrbitAt = 0;
  }, [ActivePreset, View]);

  // Frame currently selected entity with the UNRESTRICTED Editor Camera when FocusNonce increments
  useEffect(() => {
    if (!FocusNonce || !Selected) return;
    const { Rows: R, Values: V, Hidden: H } = PropsRef.current;
    const Hier = ResolveStudioHierarchy(R, V, H);
    const Xf = Hier[Selected];
    if (!Xf) return;
    const Row = R.find((Item) => Item.Id === Selected);
    const IsTRex = Row?.Panel === "studio-trex";
    const Target = IsTRex
      ? [Xf.Position[0], Xf.Position[1] + 2.95, Xf.Position[2]]
      : [Xf.Position[0], Math.max(0.7, Xf.Position[1] + 0.65), Xf.Position[2]];
    const ECam = EditorCamRef.current;
    ECam.GoalTarget = Target;
    ECam.GoalEye = IsTRex
      ? [Target[0] + 10.2, Target[1] + 1.25, Target[2] + 9.6]
      : [Target[0] + 4.2, Target[1] + 1.85, Target[2] + 4.8];
    ECam.GoalFovDeg = 40;
    ECam.Up = [0, 1, 0];
    ECam.FocusGlide = true;
  }, [FocusNonce, Selected]);

  // Mount WebGL2 renderer ONCE and run continuous render loop
  useEffect(() => {
    const Canvas = CanvasRef.current;
    const Host = HostRef.current;
    if (!Canvas || !Host) return;

    let Engine;
    try {
      Engine = new StudioRenderEngine(Canvas);
      EngineRef.current = Engine;
    } catch (Err) {
      SetErrorMsg(String(Err?.message || Err));
      return;
    }

    const Resize = () => {
      const Rect = Host.getBoundingClientRect();
      Engine.Resize(Rect.width, Rect.height);
    };
    Resize();
    const Observer = new ResizeObserver(Resize);
    Observer.observe(Host);

    let RafId = 0;
    const BootTime = performance.now();
    let LastTime = BootTime;
    let TickSamples = 0;
    let FpsStamp = LastTime;
    let CurrentFps = 60;

    const Tick = (Now) => {
      const Dt = Math.min(0.05, Math.max(0.001, (Now - LastTime) / 1000));
      LastTime = Now;
      TickSamples += 1;
      if (Now - FpsStamp >= 400) {
        CurrentFps = Math.round((TickSamples * 1000) / (Now - FpsStamp));
        TickSamples = 0;
        FpsStamp = Now;
      }

      const {
        Rows: CurRows,
        Values: CurValues,
        Hidden: CurHidden,
        Selected: CurSelected,
        RunMode: CurMode,
        Paused: IsPaused,
        LevelId: CurLevel,
        GizmoMode: CurGizmo,
        DriveCamMode: CurDriveCamMode,
        OnThumbnails: PushThumbs,
        OnDriveTelemetry: PushDriveTelemetry,
      } = PropsRef.current;

      const ECam = EditorCamRef.current;
      const GCam = GameCamRef.current;
      const IsPlayView = View === 1 && CurMode === "PLAY";
      const IsTraining = IsStudioTrainingLevel(CurLevel);

      // --- 0) Step GRIT 4-Wheel Physics Solver when in Training Area ---
      let DriveTelemetry = null;
      if (IsTraining && View === 1) {
        if (!DriveSolverRef.current) DriveSolverRef.current = new GritVehicleSolver();
        const Solver = DriveSolverRef.current;
        const HeroVal = CurValues["vehicle-hero"] || {};
        Solver.SetTuning(HeroVal);
        const DK = DriveKeysRef.current;
        const TK = TouchInputRef.current;
        const InputThrottle = Math.max(DK.Throttle ? 1 : 0, TK.Throttle);
        const InputBrake = Math.max(DK.Brake ? 1 : 0, TK.Brake);
        const InputSteer = Math.max(-1, Math.min(1, (DK.SteerRight ? 1 : 0) - (DK.SteerLeft ? 1 : 0) + TK.Steer));
        const InputHandbrake = Boolean(DK.Handbrake || TK.Handbrake);
        if ((CurMode === "PLAY" || CurMode === "SIM") && !IsPaused) {
          Solver.Step(Dt, {
            Throttle: InputThrottle,
            Brake: InputBrake,
            Steer: InputSteer,
            Handbrake: InputHandbrake,
          });
        }
        DriveTelemetry = Solver.GetTelemetry(HeadlightsOnRef.current, Number(HeroVal.Scale ?? 0.76));
      }

      // --- 1) Step the MOVING GAME CAMERA (active in PLAY and live-simulated in SIM) ---
      const ConfigCam = CurValues["cam-configurator"] || {};
      const OrbitDegSec = Number(ConfigCam.OrbitSpeedDegPerSec ?? 7.5);
      const ShowroomOrbit = ConfigCam.ShowroomOrbit !== false;
      const NativeFocal = Number(ConfigCam["Focal Length"] ?? 36);
      const NativeSensor = Number(ConfigCam["Sensor Width"] ?? 36);
      const NativeVertFov =
        (2 * Math.atan(NativeSensor / (16 / 9) / (2 * Math.max(10, NativeFocal))) * 180) / Math.PI;

      const GameShouldStep = View === 1 && (CurMode === "PLAY" || CurMode === "SIM");
      let GamePhase = IsPaused ? "Paused" : "Showroom Orbit";

      if (GameShouldStep && IsTraining && DriveTelemetry) {
        const CarPos = DriveTelemetry.Position;
        const Fwd = DriveTelemetry.ForwardVector || [Math.cos(DriveTelemetry.YawRad), 0, -Math.sin(DriveTelemetry.YawRad)];
        const Right = [Math.sin(DriveTelemetry.YawRad), 0, Math.cos(DriveTelemetry.YawRad)];
        const HasActiveDriveInput =
          DriveKeysRef.current.Throttle ||
          DriveKeysRef.current.Brake ||
          DriveKeysRef.current.SteerLeft ||
          DriveKeysRef.current.SteerRight ||
          DriveKeysRef.current.Handbrake ||
          TouchInputRef.current.Throttle > 0.05 ||
          TouchInputRef.current.Brake > 0.05 ||
          Math.abs(TouchInputRef.current.Steer) > 0.05;

        if (HasActiveDriveInput && GCam.IntroElapsed < OpeningRevealDurationSec) {
          GCam.IntroElapsed = OpeningRevealDurationSec;
        }

        if (!GCam.PresetGlide && GCam.IntroElapsed < OpeningRevealDurationSec && CurDriveCamMode === "chase") {
          if (!IsPaused) GCam.IntroElapsed = Math.min(OpeningRevealDurationSec, GCam.IntroElapsed + Dt);
          const Sample = EvaluateOpeningReveal(GCam.IntroElapsed / OpeningRevealDurationSec, CurLevel);
          GCam.Eye = Sample.Eye;
          GCam.Target = Sample.Target;
          GCam.FovDeg = Sample.FovDeg;
          GamePhase = IsPaused ? "Reveal Paused" : "Chase Approach";
        } else {
          const ModeLabel = TrainingDriveCameraModes.find((M) => M.Id === CurDriveCamMode)?.Label || "Chase Cam";
          const CO = ChaseOrbitRef.current;
          const IsDraggingGameCam = DragRef.current?.Kind === "game-camera";
          if (CurDriveCamMode === "hood") {
            GCam.Eye = [CarPos[0] + Fwd[0] * 0.85, CarPos[1] + 1.24, CarPos[2] + Fwd[2] * 0.85];
            GCam.Target = [CarPos[0] + Fwd[0] * 20.0, CarPos[1] + 0.65, CarPos[2] + Fwd[2] * 20.0];
            GCam.FovDeg = Lerp(GCam.FovDeg, 58, 1 - Math.exp(-Dt * 12));
          } else if (CurDriveCamMode === "wheel") {
            GCam.Eye = [
              CarPos[0] - Right[0] * 2.05 + Fwd[0] * 0.15,
              CarPos[1] + 0.56,
              CarPos[2] - Right[2] * 2.05 + Fwd[2] * 0.15,
            ];
            GCam.Target = [CarPos[0] + Fwd[0] * 0.9, CarPos[1] + 0.42, CarPos[2] + Fwd[2] * 0.9];
            GCam.FovDeg = Lerp(GCam.FovDeg, 46, 1 - Math.exp(-Dt * 12));
          } else if (CurDriveCamMode === "overview") {
            const GoalEye = [-14, 16.5, 22];
            const GoalTgt = [CarPos[0], CarPos[1] + 0.5, CarPos[2]];
            const Damp = 1 - Math.exp(-Dt * 5.0);
            for (let A = 0; A < 3; A++) {
              GCam.Eye[A] = Lerp(GCam.Eye[A], GoalEye[A], Damp);
              GCam.Target[A] = Lerp(GCam.Target[A], GoalTgt[A], Damp);
            }
            GCam.FovDeg = Lerp(GCam.FovDeg, 44, 1 - Math.exp(-Dt * 8));
          } else if (CurDriveCamMode === "orbit") {
            if (!IsPaused && !IsDraggingGameCam) {
              CO.YawOffset += ((OrbitDegSec * Math.PI) / 180) * Dt;
            }
            const OrbitYaw = DriveTelemetry.YawRad + CO.YawOffset;
            const CosP = Math.cos(CO.PitchOffset);
            const DesiredEye = [
              CarPos[0] - Math.cos(OrbitYaw) * CosP * CO.Dist,
              CarPos[1] + 0.8 + Math.sin(CO.PitchOffset) * CO.Dist,
              CarPos[2] + Math.sin(OrbitYaw) * CosP * CO.Dist,
            ];
            const Damp = 1 - Math.exp(-Dt * 9.0);
            for (let A = 0; A < 3; A++) {
              GCam.Eye[A] = Lerp(GCam.Eye[A], DesiredEye[A], Damp);
              GCam.Target[A] = Lerp(GCam.Target[A], [CarPos[0], CarPos[1] + 0.72, CarPos[2]][A], Damp);
            }
            GCam.FovDeg = Lerp(GCam.FovDeg, 44, 1 - Math.exp(-Dt * 8));
          } else {
            // Chase & Dynamic Chase
            if (!IsDraggingGameCam && DriveTelemetry.SpeedKmh > 6 && Now - CO.UserInteractingAt > 1800) {
              CO.YawOffset *= Math.exp(-Dt * 1.8);
            }
            const IsDynamic = CurDriveCamMode === "dynamic";
            const SpeedRatio = Math.min(1, DriveTelemetry.SpeedKmh / 140);
            const Dist = CO.Dist + (IsDynamic ? -0.6 + SpeedRatio * 1.4 : 0);
            const ChaseYaw = DriveTelemetry.YawRad + CO.YawOffset;
            const CosP = Math.cos(CO.PitchOffset);
            const DesiredEye = [
              CarPos[0] - Math.cos(ChaseYaw) * CosP * Dist,
              CarPos[1] + 0.82 + Math.sin(CO.PitchOffset) * Dist,
              CarPos[2] + Math.sin(ChaseYaw) * CosP * Dist,
            ];
            const DesiredTarget = [
              CarPos[0] + Fwd[0] * 2.2,
              CarPos[1] + 0.76,
              CarPos[2] + Fwd[2] * 2.2,
            ];
            const PosDamp = 1 - Math.exp(-Dt * 8.5);
            for (let A = 0; A < 3; A++) {
              GCam.Eye[A] = Lerp(GCam.Eye[A], DesiredEye[A], PosDamp);
              GCam.Target[A] = Lerp(GCam.Target[A], DesiredTarget[A], 1 - Math.exp(-Dt * 12));
            }
            const DesiredFov = IsDynamic ? 48 + SpeedRatio * 15 : 48 + SpeedRatio * 5;
            GCam.FovDeg = Lerp(GCam.FovDeg, DesiredFov, 1 - Math.exp(-Dt * 6));
          }
          GamePhase = IsPaused ? "Paused" : `GRIT · ${ModeLabel}`;
        }
        GCam.Eye = ClampGameCameraInsideLobby(GCam.Eye, CurValues, CurLevel);
        const GroundH = EvaluateTrainingAreaTerrain(GCam.Eye[0], GCam.Eye[2]).Height;
        if (GCam.Eye[1] < GroundH + 0.42) GCam.Eye[1] = GroundH + 0.42;
      } else if (GameShouldStep) {
        if (!GCam.PresetGlide && GCam.IntroElapsed < OpeningRevealDurationSec) {
          if (!IsPaused) {
            GCam.IntroElapsed = Math.min(OpeningRevealDurationSec, GCam.IntroElapsed + Dt);
          }
          const Progress = GCam.IntroElapsed / OpeningRevealDurationSec;
          const Sample = EvaluateOpeningReveal(Progress, CurLevel);
          GCam.Eye = Sample.Eye;
          GCam.Target = Sample.Target;
          GCam.FovDeg = Sample.FovDeg;
          GCam.GoalEye = [...Sample.Eye];
          GCam.GoalTarget = [...Sample.Target];
          GCam.GoalFovDeg = Sample.FovDeg;
          GamePhase = IsPaused ? "Reveal Paused" : "Opening Reveal";
        } else if (GCam.PresetGlide) {
          const Glide = 1 - Math.exp(-Dt * 5.2);
          for (let A = 0; A < 3; A++) {
            GCam.Eye[A] = Lerp(GCam.Eye[A], GCam.GoalEye[A], Glide);
            GCam.Target[A] = Lerp(GCam.Target[A], GCam.GoalTarget[A], Glide);
          }
          GCam.FovDeg = Lerp(GCam.FovDeg, GCam.GoalFovDeg, Glide);
          const Dist = Math.hypot(
            GCam.Eye[0] - GCam.GoalEye[0],
            GCam.Eye[1] - GCam.GoalEye[1],
            GCam.Eye[2] - GCam.GoalEye[2],
          );
          GamePhase = "Preset Glide";
          if (Dist < 0.03) GCam.PresetGlide = false;
        } else {
          GCam.FovDeg = Lerp(GCam.FovDeg, NativeVertFov, 1 - Math.exp(-Dt * 10));
          const IsDraggingGameCam = DragRef.current?.Kind === "game-camera";
          if (ShowroomOrbit && !IsPaused && !IsDraggingGameCam && Now >= GCam.ResumeOrbitAt) {
            const Sph = SphericalFromEyeTarget(GCam.Eye, GCam.Target);
            const Delta = ((OrbitDegSec * Math.PI) / 180) * Dt;
            GCam.OrbitAngleOffset += Delta;
            GCam.Eye = EyeFromSpherical(GCam.Target, Sph.Radius, Sph.Azimuth + Delta, Sph.Elevation);
          }
          GamePhase = IsPaused
            ? "Paused"
            : IsDraggingGameCam
              ? "Game Orbit"
              : ShowroomOrbit
                ? "Showroom Orbit"
                : "Game Static";
        }
        // Only the GAME CAMERA is bounded inside the studio set so it never clips walls/ceiling
        GCam.Eye = ClampGameCameraInsideLobby(GCam.Eye, CurValues, CurLevel);
      }

      // --- 2) Step the UNRESTRICTED EDITOR CAMERA (focus glide only — NEVER clamped!) ---
      if (!IsPlayView && ECam.FocusGlide) {
        const Glide = 1 - Math.exp(-Dt * 7.0);
        for (let A = 0; A < 3; A++) {
          ECam.Eye[A] = Lerp(ECam.Eye[A], ECam.GoalEye[A], Glide);
          ECam.Target[A] = Lerp(ECam.Target[A], ECam.GoalTarget[A], Glide);
        }
        ECam.FovDeg = Lerp(ECam.FovDeg, ECam.GoalFovDeg, Glide);
        const Dist = Math.hypot(
          ECam.Eye[0] - ECam.GoalEye[0],
          ECam.Eye[1] - ECam.GoalEye[1],
          ECam.Eye[2] - ECam.GoalEye[2],
        );
        if (Dist < 0.025) ECam.FocusGlide = false;
      }

      const ActiveCamera = IsPlayView ? GCam : ECam;
      const Phase = IsPlayView
        ? GamePhase
        : CurMode === "SIM"
          ? `Unrestricted · Game Cam (${GamePhase})`
          : "Unrestricted Free Orbit";

      Engine.RenderScene({
        Rows: CurRows,
        Values: CurValues,
        Hidden: CurHidden,
        Selected: CurSelected,
        Camera: ActiveCamera,
        GameCamera: !IsPlayView && View === 1 ? GCam : null,
        LevelId: CurLevel,
        EditMode: !IsPlayView,
        GizmoMode: CurGizmo,
        HoveredAxis: HoveredAxisRef.current,
        TimeSec: (Now - BootTime) / 1000,
        DriveTelemetry,
      });

      if (IsTraining && View === 1 && DriveTelemetry && Now - LastDriveHudStampRef.current >= 60) {
        LastDriveHudStampRef.current = Now;
        SetDriveHud(DriveTelemetry);
        PushDriveTelemetry?.(DriveTelemetry);
      }

      if (TickSamples === 0) {
        if (View === 1 && PushThumbs) {
          const Captured = Engine.CaptureAllEntityThumbnails(CurRows, CurValues);
          if (Object.keys(Captured).length > 0) PushThumbs(Captured);
        }
        const Progress = Math.min(1, GCam.IntroElapsed / OpeningRevealDurationSec);
        SetHudState({ Fps: CurrentFps, Phase, IntroProgress: Progress });
        if (View === 1 && OnTelemetry) {
          OnTelemetry({
            Fps: CurrentFps,
            DrawCalls: Engine.LastStats.DrawCalls,
            Triangles: Engine.LastStats.Triangles,
            CachedSurfaces: Engine.LastStats.CachedSurfaces,
            ShaderCompiles: Engine.LastStats.ShaderCompiles,
            ShaderRecompiles: Engine.ShaderRecompiles,
            ShaderCompileMs: Engine.ShaderCompileMs,
            VehicleSource: Engine.LastStats.VehicleSource,
            CameraPos: ActiveCamera.Eye.map((V) => Math.round(V * 10) / 10),
            GameCameraPos: GCam.Eye.map((V) => Math.round(V * 10) / 10),
            EditorCameraPos: ECam.Eye.map((V) => Math.round(V * 10) / 10),
            TRexTelemetry: Engine.GetTRexTelemetry(),
          });
        }
      }

      RafId = requestAnimationFrame(Tick);
    };

    RafId = requestAnimationFrame(Tick);
    return () => {
      cancelAnimationFrame(RafId);
      Observer.disconnect();
      Engine.Dispose();
      EngineRef.current = null;
    };
  }, [View]);

  // Pointer Orbit / Pan / Dolly / 3D Gizmo Drag / Click-to-Select ray picking
  const DragRef = useRef(null);

  const PointerNdc = (Event) => {
    const Rect = CanvasRef.current.getBoundingClientRect();
    return [
      ((Event.clientX - Rect.left) / Math.max(1, Rect.width)) * 2 - 1,
      1 - ((Event.clientY - Rect.top) / Math.max(1, Rect.height)) * 2,
    ];
  };

  const OnPointerDown = (Event) => {
    if (Event.button !== 0 && Event.button !== 1 && Event.button !== 2) return;
    Event.currentTarget.setPointerCapture(Event.pointerId);

    const IsPlayView = View === 1 && PropsRef.current.RunMode === "PLAY";

    // Check 3D Transform Gizmo hit first in Edit/Sim mode on left click
    if (!IsPlayView && Event.button === 0 && EngineRef.current && CanvasRef.current) {
      const [NdcX, NdcY] = PointerNdc(Event);
      const Axis = EngineRef.current.HitTestGizmo(NdcX, NdcY);
      const GState = EngineRef.current.ActiveGizmoState;
      if (Axis && GState) {
        const Ray = EngineRef.current.ComputeWorldRay(NdcX, NdcY);
        const CurVal = PropsRef.current.Values[GState.Id] || {};
        const StartPos = Array.isArray(CurVal.Position) ? [...CurVal.Position] : [0, 0, 0];
        const StartYaw = Number(CurVal.Rotation?.[1] ?? CurVal.YawDeg ?? 0);
        let StartParam = 0;
        let StartPlaneHit = null;
        if (Axis === "xz" || Axis === "ry") {
          StartPlaneHit = IntersectHorizontalPlane(Ray, GState.Origin[1]);
        } else {
          const AxisVec = Axis === "x" ? [1, 0, 0] : Axis === "y" ? [0, 1, 0] : [0, 0, 1];
          StartParam = ClosestAxisParam(Ray, GState.Origin, AxisVec);
        }
        DragRef.current = {
          Kind: "gizmo",
          Axis,
          EntityId: GState.Id,
          GizmoOrigin: [...GState.Origin],
          StartPos,
          StartYaw,
          StartParam,
          StartPlaneHit,
          StartX: Event.clientX,
          StartY: Event.clientY,
          Moved: true,
        };
        return;
      }
    }

    DragRef.current = {
      Kind: IsPlayView ? "game-camera" : "editor-camera",
      Button: Event.button,
      Shift: Event.shiftKey,
      StartX: Event.clientX,
      StartY: Event.clientY,
      LastX: Event.clientX,
      LastY: Event.clientY,
      Moved: false,
    };
  };

  const OnPointerMove = (Event) => {
    const Drag = DragRef.current;
    if (!Drag) {
      if (EngineRef.current && CanvasRef.current && PropsRef.current.RunMode !== "PLAY") {
        const [NdcX, NdcY] = PointerNdc(Event);
        const Hit = EngineRef.current.HitTestGizmo(NdcX, NdcY);
        if (Hit !== HoveredAxisRef.current) {
          HoveredAxisRef.current = Hit;
          SetHoveredAxis(Hit);
        }
      }
      return;
    }

    if (Drag.Kind === "gizmo" && EngineRef.current && CanvasRef.current) {
      const [NdcX, NdcY] = PointerNdc(Event);
      const Ray = EngineRef.current.ComputeWorldRay(NdcX, NdcY);
      const OnXf = PropsRef.current.OnTransformEntity;
      if (!Ray || !OnXf) return;

      if (Drag.Axis === "xz" && Drag.StartPlaneHit) {
        const Hit = IntersectHorizontalPlane(Ray, Drag.GizmoOrigin[1]);
        if (Hit) {
          const NextPos = [
            +(Drag.StartPos[0] + (Hit[0] - Drag.StartPlaneHit[0])).toFixed(3),
            Drag.StartPos[1],
            +(Drag.StartPos[2] + (Hit[2] - Drag.StartPlaneHit[2])).toFixed(3),
          ];
          OnXf(Drag.EntityId, { Position: NextPos });
        }
      } else if (Drag.Axis === "ry" && Drag.StartPlaneHit) {
        const Hit = IntersectHorizontalPlane(Ray, Drag.GizmoOrigin[1]);
        if (Hit) {
          const A0 = Math.atan2(Drag.StartPlaneHit[0] - Drag.GizmoOrigin[0], Drag.StartPlaneHit[2] - Drag.GizmoOrigin[2]);
          const A1 = Math.atan2(Hit[0] - Drag.GizmoOrigin[0], Hit[2] - Drag.GizmoOrigin[2]);
          const DeltaDeg = ((A1 - A0) * 180) / Math.PI;
          const NextYaw = +(Drag.StartYaw + DeltaDeg).toFixed(1);
          OnXf(Drag.EntityId, { YawDeg: NextYaw });
        }
      } else {
        const AxisVec = Drag.Axis === "x" ? [1, 0, 0] : Drag.Axis === "y" ? [0, 1, 0] : [0, 0, 1];
        const NextParam = ClosestAxisParam(Ray, Drag.GizmoOrigin, AxisVec);
        const Delta = NextParam - Drag.StartParam;
        const NextPos = [...Drag.StartPos];
        if (Drag.Axis === "x") NextPos[0] = +(Drag.StartPos[0] + Delta).toFixed(3);
        if (Drag.Axis === "y") NextPos[1] = +Math.max(0, Drag.StartPos[1] + Delta).toFixed(3);
        if (Drag.Axis === "z") NextPos[2] = +(Drag.StartPos[2] + Delta).toFixed(3);
        OnXf(Drag.EntityId, { Position: NextPos });
      }
      return;
    }

    const Dx = Event.clientX - Drag.LastX;
    const Dy = Event.clientY - Drag.LastY;
    Drag.LastX = Event.clientX;
    Drag.LastY = Event.clientY;
    if (Math.hypot(Event.clientX - Drag.StartX, Event.clientY - Drag.StartY) > 4) {
      Drag.Moved = true;
    }
    if (!Drag.Moved) return;

    if (Drag.Kind === "editor-camera") {
      // COMPLETELY UNRESTRICTED 360° Editor Camera — ZERO pitch/angle clamp, ZERO wall/floor/ceiling limits!
      const ECam = EditorCamRef.current;
      ECam.FocusGlide = false;
      const Offset = [
        ECam.Eye[0] - ECam.Target[0],
        ECam.Eye[1] - ECam.Target[1],
        ECam.Eye[2] - ECam.Target[2],
      ];
      const Dist = Math.max(0.05, Math.hypot(Offset[0], Offset[1], Offset[2]));
      const Fwd = NormalizeVec3([-Offset[0], -Offset[1], -Offset[2]], [0, 0, -1]);
      let Up = NormalizeVec3(ECam.Up || [0, 1, 0], [0, 1, 0]);
      const Right = NormalizeVec3(CrossVec3(Fwd, Up), [1, 0, 0]);
      // Re-orthogonalize camera up
      Up = NormalizeVec3(CrossVec3(Right, Fwd), [0, 1, 0]);

      if (Drag.Button === 2 || Drag.Button === 1 || Drag.Shift) {
        const Scale = Math.max(0.002, Dist * 0.0015);
        const MoveX = (-Right[0] * Dx + Up[0] * Dy) * Scale;
        const MoveY = (-Right[1] * Dx + Up[1] * Dy) * Scale;
        const MoveZ = (-Right[2] * Dx + Up[2] * Dy) * Scale;
        ECam.Target = [ECam.Target[0] + MoveX, ECam.Target[1] + MoveY, ECam.Target[2] + MoveZ];
        ECam.Eye = [ECam.Eye[0] + MoveX, ECam.Eye[1] + MoveY, ECam.Eye[2] + MoveZ];
        ECam.Up = Up;
      } else {
        // Free 360° yaw + unlimited 360° pitch around live camera Right axis (NO angle clamp!)
        const YawAxis = [0, Up[1] >= 0 ? 1 : -1, 0];
        const YawAngle = -Dx * 0.0062;
        const PitchAngle = -Dy * 0.0055;
        let NextOffset = RotateVecAroundAxis(Offset, YawAxis, YawAngle);
        let NextUp = RotateVecAroundAxis(Up, YawAxis, YawAngle);
        const MidFwd = NormalizeVec3([-NextOffset[0], -NextOffset[1], -NextOffset[2]], Fwd);
        const MidRight = NormalizeVec3(CrossVec3(MidFwd, NextUp), Right);
        NextOffset = RotateVecAroundAxis(NextOffset, MidRight, PitchAngle);
        NextUp = NormalizeVec3(RotateVecAroundAxis(NextUp, MidRight, PitchAngle), [0, 1, 0]);
        ECam.Eye = [
          ECam.Target[0] + NextOffset[0],
          ECam.Target[1] + NextOffset[1],
          ECam.Target[2] + NextOffset[2],
        ];
        ECam.Up = NextUp;
      }
      return;
    }

    // GAME CAMERA interaction (PLAY mode) — bounded inside studio set or chase orbit in Training Area
    if (IsStudioTrainingLevel(PropsRef.current.LevelId)) {
      const CO = ChaseOrbitRef.current;
      CO.YawOffset -= Dx * 0.0062;
      CO.PitchOffset = Math.max(0.06, Math.min(1.15, CO.PitchOffset + Dy * 0.0052));
      CO.UserInteractingAt = performance.now();
      return;
    }
    const GCam = GameCamRef.current;
    GCam.PresetGlide = false;
    GCam.IntroElapsed = OpeningRevealDurationSec;
    GCam.ResumeOrbitAt = performance.now() + 1800;

    if (Drag.Button === 2 || Drag.Button === 1 || Drag.Shift) {
      const IsTRexLevel = PropsRef.current.LevelId === "studio-trex";
      const Sph = SphericalFromEyeTarget(GCam.Eye, GCam.Target);
      const Scale = Sph.Radius * 0.0012;
      const RightX = Math.cos(Sph.Azimuth);
      const RightZ = -Math.sin(Sph.Azimuth);
      const MaxXZ = IsTRexLevel ? 7.5 : 4.5;
      const MaxY = IsTRexLevel ? 4.8 : 2.8;
      GCam.Target[0] = Math.max(-MaxXZ, Math.min(MaxXZ, GCam.Target[0] - RightX * Dx * Scale));
      GCam.Target[2] = Math.max(-MaxXZ, Math.min(MaxXZ, GCam.Target[2] - RightZ * Dx * Scale));
      GCam.Target[1] = Math.max(0.25, Math.min(MaxY, GCam.Target[1] + Dy * Scale));
      GCam.Eye[0] -= RightX * Dx * Scale;
      GCam.Eye[2] -= RightZ * Dx * Scale;
      GCam.Eye[1] += Dy * Scale;
    } else {
      const Sph = SphericalFromEyeTarget(GCam.Eye, GCam.Target);
      const NextAz = Sph.Azimuth - Dx * 0.0062;
      const NextEl = Math.max(0.05, Math.min(1.15, Sph.Elevation + Dy * 0.0052));
      GCam.Eye = EyeFromSpherical(GCam.Target, Sph.Radius, NextAz, NextEl);
    }
    GCam.Eye = ClampGameCameraInsideLobby(GCam.Eye, PropsRef.current.Values, PropsRef.current.LevelId);
  };

  const OnPointerUp = (Event) => {
    const Drag = DragRef.current;
    DragRef.current = null;
    if (!Drag || Drag.Kind === "gizmo") return;
    if (Drag.Kind === "game-camera" && Drag.Moved) {
      GameCamRef.current.ResumeOrbitAt = performance.now() + 1800;
      return;
    }
    if (!Drag.Moved && Drag.Button === 0 && EngineRef.current && CanvasRef.current) {
      const [NdcX, NdcY] = PointerNdc(Event);
      const HitId = EngineRef.current.PickAtNormalizedCoords(NdcX, NdcY);
      if (HitId && Select) {
        Select(HitId);
      }
    }
  };

  const OnWheel = (Event) => {
    Event.preventDefault();
    const IsPlayView = View === 1 && PropsRef.current.RunMode === "PLAY";
    const Factor = Math.exp(Event.deltaY * 0.0011);

    if (!IsPlayView) {
      // UNRESTRICTED Editor Camera zoom — NO upper distance limit & NO room clamp!
      const ECam = EditorCamRef.current;
      ECam.FocusGlide = false;
      const Offset = [
        ECam.Eye[0] - ECam.Target[0],
        ECam.Eye[1] - ECam.Target[1],
        ECam.Eye[2] - ECam.Target[2],
      ];
      const Dist = Math.max(0.05, Math.hypot(Offset[0], Offset[1], Offset[2]));
      const NextR = Math.max(0.08, Dist * Factor);
      const Scale = NextR / Dist;
      ECam.Eye = [
        ECam.Target[0] + Offset[0] * Scale,
        ECam.Target[1] + Offset[1] * Scale,
        ECam.Target[2] + Offset[2] * Scale,
      ];
      return;
    }

    // GAME CAMERA zoom (PLAY mode) — bounded cleanly inside the studio set or chase distance
    if (IsStudioTrainingLevel(PropsRef.current.LevelId)) {
      const CO = ChaseOrbitRef.current;
      CO.Dist = Math.max(3.2, Math.min(18.0, CO.Dist * Factor));
      CO.UserInteractingAt = performance.now();
      return;
    }
    const GCam = GameCamRef.current;
    GCam.PresetGlide = false;
    GCam.IntroElapsed = OpeningRevealDurationSec;
    GCam.ResumeOrbitAt = performance.now() + 1800;
    const Sph = SphericalFromEyeTarget(GCam.Eye, GCam.Target);
    const MaxR = PropsRef.current.LevelId === "studio-trex" ? 21.5 : 12.5;
    const NextR = Math.max(2.2, Math.min(MaxR, Sph.Radius * Factor));
    GCam.Eye = ClampGameCameraInsideLobby(
      EyeFromSpherical(GCam.Target, NextR, Sph.Azimuth, Sph.Elevation),
      PropsRef.current.Values,
      PropsRef.current.LevelId,
    );
  };

  if (ErrorMsg) {
    return (
      <div className="studio-viewport-fallback">
        <strong>WebGL2 Studio Viewport unavailable</strong>
        <span>{ErrorMsg}</span>
      </div>
    );
  }

  return (
    <div
      ref={HostRef}
      className="studio-viewport-host"
      data-viewport-index={View}
      data-active-camera={View === 1 && RunMode === "PLAY" ? "game" : "editor"}
      onContextMenu={(Event) => Event.preventDefault()}
    >
      <canvas
        ref={CanvasRef}
        className="studio-viewport-canvas"
        style={HoveredAxis ? { cursor: "move" } : undefined}
        onPointerDown={OnPointerDown}
        onPointerMove={OnPointerMove}
        onPointerUp={OnPointerUp}
        onWheel={OnWheel}
      />

      {View === 1 && (
        <>
          {(RunMode !== "PLAY" || (IsStudioTrainingLevel(LevelId) && DriveHud)) && (
            <div className="studio-viewport-top-hud">
              {IsStudioTrainingLevel(LevelId) && DriveHud ? (
                <span className="studio-hud-chip">
                  <span className="training-zone-tag">
                    {DriveHud.SurfaceName} · μ {DriveHud.SurfaceGrip.toFixed(2)}
                  </span>
                  <span className="training-stats-chip">
                    {DriveHud.FrictionRegimeLabel} · Cones {DriveHud.ConesKnocked}/{DriveHud.TotalCones}
                    {DriveHud.DriftScore > 0 ? ` · Drift ${DriveHud.DriftScore}` : ""}
                    {DriveHud.BestJumpSec > 0.15 ? ` · Jump ${DriveHud.BestJumpSec.toFixed(2)}s` : ""}
                    {DriveHud.ZeroToHundredSec != null ? ` · 0-100 ${DriveHud.ZeroToHundredSec.toFixed(2)}s` : ""}
                  </span>
                </span>
              ) : (
                <span />
              )}
              {RunMode !== "PLAY" && SetGizmoMode && (
                <div className="studio-gizmo-pill" role="group" aria-label="Transform Gizmo">
                  {[
                    ["translate", "Move", "W"],
                    ["rotate", "Rotate", "E"],
                    ["off", "Off", "Q"],
                  ].map(([ModeKey, Label, Key]) => (
                    <button
                      key={ModeKey}
                      type="button"
                      className={GizmoMode === ModeKey ? "active" : ""}
                      title={`${Label} gizmo (${Key})`}
                      onClick={() => SetGizmoMode(ModeKey)}
                    >
                      <span>{Label}</span>
                      <kbd>{Key}</kbd>
                    </button>
                  ))}
                </div>
              )}
              <span />
            </div>
          )}

          {IsStudioTrainingLevel(LevelId) ? (
            <div className="training-drive-dock-wrap">
              {TrainingMenu === "cam" && (
                <>
                  <div
                    className="studio-popover-scrim"
                    onPointerDown={() => SetTrainingMenu(null)}
                  />
                  <div
                    className="studio-camera-popover training-cam-popover"
                    role="menu"
                    aria-label="Driving Camera Mode"
                  >
                    <header>
                      <span>Drive Camera</span>
                      <small>Press C to cycle</small>
                    </header>
                    <div className="studio-camera-grid">
                      {TrainingDriveCameraModes.map((Mode) => (
                        <button
                          key={Mode.Id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={DriveCamMode === Mode.Id}
                          className={DriveCamMode === Mode.Id ? "active" : ""}
                          onClick={() => {
                            if (RunMode === "EDIT") SetRunMode("PLAY");
                            SetDriveCamMode?.(Mode.Id);
                            SetTrainingMenu(null);
                          }}
                        >
                          <kbd>{Mode.Key}</kbd>
                          <span>{Mode.Label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              {TrainingMenu === "stage" && (
                <>
                  <div
                    className="studio-popover-scrim"
                    onPointerDown={() => SetTrainingMenu(null)}
                  />
                  <div
                    className="studio-camera-popover training-stage-popover"
                    role="menu"
                    aria-label="Proving Ground Stage Warps"
                  >
                    <header>
                      <span>Jump to Stage</span>
                      <small>Proving Ground</small>
                    </header>
                    <div className="studio-camera-grid">
                      {TrainingStageTeleports.map((Stage) => (
                        <button
                          key={Stage.Id}
                          type="button"
                          onClick={() => {
                            TeleportToStage(Stage);
                            SetTrainingMenu(null);
                          }}
                        >
                          <span>{Stage.Label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              {TrainingMenu === "pad" && (
                <div className="training-touch-pad-popover" aria-label="Touch & Mouse Drive Pad">
                  {[
                    ["A◀", "Steer Left (A)", { Steer: -1 }],
                    ["W▲", "Throttle (W)", { Throttle: 1 }],
                    ["S▼", "Brake / Reverse (S)", { Brake: 1 }],
                    ["D▶", "Steer Right (D)", { Steer: 1 }],
                    ["HBK", "Handbrake (Space)", { Handbrake: true }],
                  ].map(([Text, Title, Patch]) => {
                    const SetPatch = (On) => {
                      if (On && RunMode === "EDIT") {
                        SetRunMode("PLAY");
                        if (Paused) TogglePaused();
                      }
                      if ("Throttle" in Patch) TouchInputRef.current.Throttle = On ? Patch.Throttle : 0;
                      if ("Brake" in Patch) TouchInputRef.current.Brake = On ? Patch.Brake : 0;
                      if ("Steer" in Patch) TouchInputRef.current.Steer = On ? Patch.Steer : 0;
                      if ("Handbrake" in Patch) TouchInputRef.current.Handbrake = On;
                    };
                    return (
                      <button
                        key={Text}
                        type="button"
                        title={Title}
                        onPointerDown={(E) => {
                          E.preventDefault();
                          E.currentTarget.setPointerCapture?.(E.pointerId);
                          SetPatch(true);
                        }}
                        onPointerUp={() => SetPatch(false)}
                        onPointerCancel={() => SetPatch(false)}
                        onLostPointerCapture={() => SetPatch(false)}
                      >
                        {Text}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="training-drive-dock" role="toolbar" aria-label="Training Area Drive Console">
                <div className="training-telemetry-cluster">
                  <div className="training-speed-readout">
                    <strong>{Math.round(DriveHud?.SpeedKmh ?? 0)}</strong>
                    <span>km/h</span>
                  </div>
                  <div className="training-gear-badge" title="Active Transmission Gear">
                    <span>G</span>
                    <b>{DriveHud?.GearLabel ?? "1"}</b>
                  </div>
                  <div className="training-rpm-stack">
                    <div className="training-rpm-meta">
                      <span>{DriveHud?.EngineRpm ?? 850} RPM</span>
                      <span>
                        {(DriveHud?.BoostBar ?? 0) >= 0 ? "+" : ""}
                        {(DriveHud?.BoostBar ?? 0).toFixed(2)} bar
                      </span>
                    </div>
                    <div className="training-rpm-track">
                      <i
                        className={(DriveHud?.EngineRpm ?? 850) > 6400 ? "redline" : ""}
                        style={{
                          width: `${Math.min(100, Math.round(((DriveHud?.EngineRpm ?? 850) / 7200) * 100))}%`,
                        }}
                      />
                    </div>
                    <div className="training-assists-row">
                      <span className={DriveHud?.AbsActive ? "lit" : ""}>ABS</span>
                      <span className={DriveHud?.TcsActive ? "lit" : ""}>TCS</span>
                      <span className={DriveHud?.EscActive ? "lit" : ""}>ESC</span>
                      <span className="surface">{DriveHud?.DrivetrainMode ?? "AWD"}</span>
                    </div>
                  </div>
                </div>

                <div className="training-transport-row">
                  <button
                    type="button"
                    className={RunMode === "PLAY" && !Paused ? "active" : ""}
                    title="Drive / Pause"
                    onClick={() => {
                      if (RunMode !== "PLAY") {
                        SetRunMode("PLAY");
                        if (Paused) TogglePaused();
                      } else {
                        TogglePaused();
                      }
                    }}
                  >
                    {RunMode === "PLAY" && !Paused ? "❚❚ Pause" : "▶ Drive"}
                  </button>
                  <button
                    type="button"
                    title="Reset car to proving ground launch line (R)"
                    onClick={() => OnResetDrive?.()}
                  >
                    ↺ <kbd>R</kbd>
                  </button>
                  <button
                    type="button"
                    className={HeadlightsOnUi ? "active" : ""}
                    title="Toggle Xenon Headlights (H)"
                    onClick={() => {
                      HeadlightsOnRef.current = !HeadlightsOnRef.current;
                      SetHeadlightsOnUi(HeadlightsOnRef.current);
                    }}
                  >
                    ☀ <kbd>H</kbd>
                  </button>
                  <button
                    type="button"
                    className={TrainingMenu === "cam" ? "active" : ""}
                    aria-haspopup="menu"
                    aria-expanded={TrainingMenu === "cam"}
                    title="Select driving camera (C)"
                    onClick={() => SetTrainingMenu((Prev) => (Prev === "cam" ? null : "cam"))}
                  >
                    {TrainingDriveCameraModes.find((M) => M.Id === DriveCamMode)?.Label || "Chase"} ▴
                  </button>
                  <button
                    type="button"
                    className={TrainingMenu === "stage" ? "active" : ""}
                    aria-haspopup="menu"
                    aria-expanded={TrainingMenu === "stage"}
                    title="Jump to proving ground stage"
                    onClick={() => SetTrainingMenu((Prev) => (Prev === "stage" ? null : "stage"))}
                  >
                    Stages ▴
                  </button>
                  <button
                    type="button"
                    className={TrainingMenu === "pad" ? "active" : ""}
                    aria-expanded={TrainingMenu === "pad"}
                    title="Toggle on-screen touch driving controls"
                    onClick={() => SetTrainingMenu((Prev) => (Prev === "pad" ? null : "pad"))}
                  >
                    Pad
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="studio-camera-dock">
              {CamMenuOpen && (
                <>
                  <div
                    className="studio-popover-scrim"
                    onPointerDown={() => SetCamMenuOpen(false)}
                  />
                  <div
                    className="studio-camera-popover"
                    role="menu"
                    aria-label="Camera views"
                    onKeyDown={(Event) => {
                      if (Event.key === "Escape") {
                        Event.stopPropagation();
                        SetCamMenuOpen(false);
                      }
                    }}
                  >
                    <header>
                      <span>Camera Views</span>
                      <small>Keys 1–6</small>
                    </header>
                    <div className="studio-camera-grid">
                      {ConfiguratorPresets.map((Preset, Index) => (
                        <button
                          key={Preset.Id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={ActivePreset === Index}
                          className={ActivePreset === Index ? "active" : ""}
                          onClick={() => {
                            if (RunMode === "EDIT") SetRunMode("PLAY");
                            SelectPreset(Index);
                            SetCamMenuOpen(false);
                          }}
                        >
                          <kbd>{Preset.Key}</kbd>
                          <span>{Preset.Label}</span>
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="studio-camera-intro-btn"
                      onClick={() => {
                        if (RunMode !== "PLAY") SetRunMode("PLAY");
                        if (Paused) TogglePaused();
                        ReplayIntro();
                        SetCamMenuOpen(false);
                      }}
                    >
                      <span>↺ Replay Opening Reveal</span>
                      <kbd>0</kbd>
                    </button>
                  </div>
                </>
              )}
              <div className="studio-camera-capsule" role="toolbar" aria-label="Car Configurator Camera">
                <button
                  type="button"
                  className={"studio-camera-trigger" + (CamMenuOpen ? " open" : "")}
                  aria-label="Camera views"
                  aria-haspopup="menu"
                  aria-expanded={CamMenuOpen}
                  title="Choose camera view (Keys 1–6)"
                  onClick={() => SetCamMenuOpen((Prev) => !Prev)}
                >
                  <span className="studio-camera-dot" />
                  <span>
                    {ActivePreset != null && ConfiguratorPresets[ActivePreset]
                      ? ConfiguratorPresets[ActivePreset].Label
                      : RunMode === "PLAY"
                        ? "Opening Reveal"
                        : "Camera Views"}
                  </span>
                  <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
                    <path
                      d="M3 7.5 6 4.5 9 7.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  className="studio-camera-icon-btn"
                  aria-label="Replay Intro"
                  title="Replay 3.8 s Game Camera opening reveal (0)"
                  onClick={() => {
                    if (RunMode !== "PLAY") SetRunMode("PLAY");
                    if (Paused) TogglePaused();
                    ReplayIntro();
                  }}
                >
                  ↺
                </button>
                {RunMode === "PLAY" && (
                  <button
                    type="button"
                    className={"studio-camera-icon-btn" + (!Paused ? " active" : "")}
                    aria-label={Paused ? "Resume camera" : "Pause camera"}
                    title={Paused ? "Resume game camera" : "Pause game camera (Space)"}
                    onClick={() => TogglePaused()}
                  >
                    {Paused ? "▶" : "❚❚"}
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
