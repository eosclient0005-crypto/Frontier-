/*====================================================================================================================================
                                                    TRANSFORMGIZMOCONTROLLER.JS
====================================================================================================================================*/
// Interactive 3D Viewport Transform Gizmo (Universal / Move / Rotate / Scale) + Oriented Bounding-Box Selection Brackets
// for SurfelGiStudio. Projects exact 3D world-space handles onto a crisp HiDPI 2D overlay canvas and solves 3D ray-plane /
// ray-axis intersections for zero-drift studio prop, luminaire rig, and hero vehicle manipulation.

const DEG2RAD = Math.PI / 180.0;
const RAD2DEG = 180.0 / Math.PI;
const TAU = Math.PI * 2.0;

const HANDLE_COLORS = {
  x:      { base: "#ff5464", hover: "#ff9aa4", fill: "rgba(255, 84, 100, 0.24)" },
  y:      { base: "#47dc80", hover: "#98f7ba", fill: "rgba(71, 220, 128, 0.24)" },
  z:      { base: "#4da3ff", hover: "#9bceff", fill: "rgba(77, 163, 255, 0.24)" },
  xz:     { base: "#4dd8ff", hover: "#b5f0ff", fill: "rgba(77, 216, 255, 0.22)" },
  xy:     { base: "#ffd15c", hover: "#ffe8a3", fill: "rgba(255, 209, 92, 0.20)" },
  yz:     { base: "#6ef0c8", hover: "#b8faea", fill: "rgba(110, 240, 200, 0.20)" },
  yaw:    { base: "#ffc847", hover: "#ffe79e", fill: "rgba(255, 200, 71, 0.20)" },
  scale:  { base: "#c58aff", hover: "#e4c7ff", fill: "rgba(197, 138, 255, 0.24)" },
  center: { base: "#f2f6ff", hover: "#ffffff", fill: "rgba(242, 246, 255, 0.28)" },
};

function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function add3(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function mul3(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-8 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0];
}

function pointToSegmentDist2D(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 1e-5 ? Math.max(0.0, Math.min(1.0, (wx * vx + wy * vy) / len2)) : 0.0;
  const dx = px - (ax + vx * t);
  const dy = py - (ay + vy * t);
  return Math.hypot(dx, dy);
}

function pointInPolygon2D(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-7) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export class TransformGizmoController {
  constructor(overlayCanvas, engine, callbacks = {}) {
    this.canvas = overlayCanvas;
    this.ctx = overlayCanvas.getContext("2d");
    this.engine = engine;
    this.onTransformChange = callbacks.onTransformChange || null;
    this.onSelectionChange = callbacks.onSelectionChange || null;

    this.selectedEntity = null;
    this.mode = "universal"; // "universal" | "translate" | "rotate" | "scale"
    this.space = "world";    // "world" | "local"
    this.snapEnabled = false;
    this.gizmoVisible = true;

    this.hoveredHandle = null;
    this.activeDrag = null;
    this._hitShapes = [];
    this._cssWidth = 1;
    this._cssHeight = 1;
  }

  resize(cssWidth, cssHeight, dpr = 1) {
    this._cssWidth = Math.max(1, cssWidth);
    this._cssHeight = Math.max(1, cssHeight);
    const targetW = Math.max(1, Math.round(this._cssWidth * dpr));
    const targetH = Math.max(1, Math.round(this._cssHeight * dpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  selectEntity(entity, notify = true) {
    if (this.selectedEntity === entity) return;
    this.selectedEntity = entity || null;
    this.hoveredHandle = null;
    this.activeDrag = null;
    if (notify && this.onSelectionChange) {
      this.onSelectionChange(this.selectedEntity);
    }
  }

  getPivotWorld(ent = this.selectedEntity) {
    if (!ent) return [0, 0, 0];
    const piv = ent.gizmoPivotLocal || [0, 0.65, 0];
    const sc = ent.scale;
    const c = Math.cos(ent.yawRad), s = Math.sin(ent.yawRad);
    const lx = piv[0] * sc, ly = piv[1] * sc, lz = piv[2] * sc;
    return [
      ent.translation[0] + lx * c + lz * s,
      ent.translation[1] + ly,
      ent.translation[2] - lx * s + lz * c,
    ];
  }

  getBasisAxes(ent = this.selectedEntity) {
    if (this.space === "local" && ent) {
      const c = Math.cos(ent.yawRad), s = Math.sin(ent.yawRad);
      return {
        x: [c, 0, -s],
        y: [0, 1, 0],
        z: [s, 0, c],
      };
    }
    return {
      x: [1, 0, 0],
      y: [0, 1, 0],
      z: [0, 0, 1],
    };
  }

  projectWorld(pt, vp) {
    const x = vp[0] * pt[0] + vp[4] * pt[1] + vp[8] * pt[2] + vp[12];
    const y = vp[1] * pt[0] + vp[5] * pt[1] + vp[9] * pt[2] + vp[13];
    const z = vp[2] * pt[0] + vp[6] * pt[1] + vp[10] * pt[2] + vp[14];
    const w = vp[3] * pt[0] + vp[7] * pt[1] + vp[11] * pt[2] + vp[15];
    if (w <= 0.05) return null;
    const invW = 1.0 / w;
    const ndcX = x * invW;
    const ndcY = y * invW;
    return {
      x: (ndcX * 0.5 + 0.5) * this._cssWidth,
      y: (0.5 - ndcY * 0.5) * this._cssHeight,
      z: z * invW,
      w,
    };
  }

  _clientToLocalCss(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    return {
      x,
      y,
      ndcX: (x / w) * 2.0 - 1.0,
      ndcY: 1.0 - (y / h) * 2.0,
      aspect: w / h,
    };
  }

  _intersectRayPlane(orig, dir, planePt, planeNormal) {
    const denom = dot3(dir, planeNormal);
    if (Math.abs(denom) < 1e-5) return null;
    const t = dot3(sub3(planePt, orig), planeNormal) / denom;
    if (t < 0.02 || t > 500.0) return null;
    return add3(orig, mul3(dir, t));
  }

  _buildAxisConstraintPlane(pivot, axis, camPos) {
    const viewVec = sub3(camPos, pivot);
    let perp = cross3(axis, viewVec);
    let planeN = cross3(perp, axis);
    const len = Math.hypot(planeN[0], planeN[1], planeN[2]);
    if (len < 1e-5) {
      return norm3(viewVec);
    }
    return [planeN[0] / len, planeN[1] / len, planeN[2] / len];
  }

  hitTestHandle(cssX, cssY) {
    if (!this.gizmoVisible || !this.selectedEntity || this.selectedEntity.hidden) return null;
    // Priority: center / scale cube > planar quads > axis arrows > yaw ring
    let best = null;
    let bestScore = Infinity;
    for (const shape of this._hitShapes) {
      if (shape.type === "point") {
        const d = Math.hypot(cssX - shape.x, cssY - shape.y);
        if (d <= shape.radius && d - shape.priorityBias < bestScore) {
          bestScore = d - shape.priorityBias;
          best = shape.id;
        }
      } else if (shape.type === "poly") {
        if (pointInPolygon2D(cssX, cssY, shape.pts)) {
          return shape.id;
        }
      } else if (shape.type === "segment") {
        const d = pointToSegmentDist2D(cssX, cssY, shape.ax, shape.ay, shape.bx, shape.by);
        if (d <= shape.threshold && d - shape.priorityBias < bestScore) {
          bestScore = d - shape.priorityBias;
          best = shape.id;
        }
      } else if (shape.type === "polyline") {
        const pts = shape.pts;
        for (let i = 0; i + 1 < pts.length; i++) {
          const d = pointToSegmentDist2D(cssX, cssY, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
          if (d <= shape.threshold && d - shape.priorityBias < bestScore) {
            bestScore = d - shape.priorityBias;
            best = shape.id;
          }
        }
      }
    }
    return best;
  }

  onPointerMoveHover(clientX, clientY) {
    if (this.activeDrag) return true;
    const p = this._clientToLocalCss(clientX, clientY);
    this.hoveredHandle = this.hitTestHandle(p.x, p.y);
    return !!this.hoveredHandle;
  }

  tryBeginDrag(clientX, clientY) {
    if (!this.gizmoVisible || !this.selectedEntity || this.selectedEntity.hidden) return false;
    const p = this._clientToLocalCss(clientX, clientY);
    const handle = this.hitTestHandle(p.x, p.y);
    if (!handle) return false;

    const ent = this.selectedEntity;
    const pivot = this.getPivotWorld(ent);
    const axes = this.getBasisAxes(ent);
    const ray = this.engine.computeWorldRayFromNdc(p.ndcX, p.ndcY, p.aspect);

    const drag = {
      handle,
      entity: ent,
      startTranslation: [...ent.translation],
      startYawRad: ent.yawRad,
      startScale: ent.scale,
      startPivot: pivot,
      axes,
      startCssX: p.x,
      startCssY: p.y,
      deltaReadout: "",
    };

    if (handle === "x" || handle === "y" || handle === "z") {
      const axis = axes[handle];
      const planeN = this._buildAxisConstraintPlane(pivot, axis, this.engine.camera.position);
      drag.axis = axis;
      drag.planeNormal = planeN;
      drag.startHit = this._intersectRayPlane(ray.orig, ray.dir, pivot, planeN) || pivot;
    } else if (handle === "xz" || handle === "xy" || handle === "yz") {
      const planeN = handle === "xz" ? axes.y : (handle === "xy" ? axes.z : axes.x);
      drag.planeNormal = planeN;
      drag.startHit = this._intersectRayPlane(ray.orig, ray.dir, pivot, planeN) || pivot;
    } else if (handle === "center") {
      const camFwd = norm3(sub3(this.engine.camera.target, this.engine.camera.position));
      drag.planeNormal = camFwd;
      drag.startHit = this._intersectRayPlane(ray.orig, ray.dir, pivot, camFwd) || pivot;
    } else if (handle === "yaw") {
      const hit = this._intersectRayPlane(ray.orig, ray.dir, pivot, [0, 1, 0]);
      if (hit) {
        drag.usePlaneYaw = true;
        drag.startAngle = Math.atan2(hit[0] - pivot[0], hit[2] - pivot[2]);
      } else {
        drag.usePlaneYaw = false;
      }
    }

    this.activeDrag = drag;
    this.hoveredHandle = handle;
    return true;
  }

  updateDrag(clientX, clientY, shiftKey = false) {
    const drag = this.activeDrag;
    if (!drag) return false;

    const p = this._clientToLocalCss(clientX, clientY);
    const ray = this.engine.computeWorldRayFromNdc(p.ndcX, p.ndcY, p.aspect);
    const ent = drag.entity;
    const snap = this.snapEnabled || shiftKey;
    const posStep = shiftKey ? 0.25 : 0.10;
    const degStep = shiftKey ? 15.0 : 5.0;

    if (drag.handle === "x" || drag.handle === "y" || drag.handle === "z") {
      const hit = this._intersectRayPlane(ray.orig, ray.dir, drag.startPivot, drag.planeNormal);
      if (hit) {
        let dist = dot3(sub3(hit, drag.startHit), drag.axis);
        if (snap) dist = Math.round(dist / posStep) * posStep;
        const nextT = add3(drag.startTranslation, mul3(drag.axis, dist));
        ent.translation[0] = Math.max(-24.0, Math.min(24.0, nextT[0]));
        ent.translation[1] = Math.max(-1.0,  Math.min(7.2,  nextT[1]));
        ent.translation[2] = Math.max(-22.0, Math.min(22.0, nextT[2]));
        drag.deltaReadout = `${drag.handle.toUpperCase()} ${dist >= 0 ? "+" : ""}${dist.toFixed(2)} m`;
      }
    } else if (drag.handle === "xz" || drag.handle === "xy" || drag.handle === "yz" || drag.handle === "center") {
      const hit = this._intersectRayPlane(ray.orig, ray.dir, drag.startPivot, drag.planeNormal);
      if (hit) {
        let delta = sub3(hit, drag.startHit);
        if (snap) {
          delta = [
            Math.round(delta[0] / posStep) * posStep,
            Math.round(delta[1] / posStep) * posStep,
            Math.round(delta[2] / posStep) * posStep,
          ];
        }
        const nextT = add3(drag.startTranslation, delta);
        ent.translation[0] = Math.max(-24.0, Math.min(24.0, nextT[0]));
        ent.translation[1] = Math.max(-1.0,  Math.min(7.2,  nextT[1]));
        ent.translation[2] = Math.max(-22.0, Math.min(22.0, nextT[2]));
        drag.deltaReadout = `Δ (${delta[0].toFixed(2)}, ${delta[1].toFixed(2)}, ${delta[2].toFixed(2)}) m`;
      }
    } else if (drag.handle === "yaw") {
      let deltaRad = 0.0;
      if (drag.usePlaneYaw) {
        const hit = this._intersectRayPlane(ray.orig, ray.dir, drag.startPivot, [0, 1, 0]);
        if (hit) {
          const curAngle = Math.atan2(hit[0] - drag.startPivot[0], hit[2] - drag.startPivot[2]);
          deltaRad = curAngle - drag.startAngle;
          while (deltaRad > Math.PI) deltaRad -= TAU;
          while (deltaRad < -Math.PI) deltaRad += TAU;
        }
      } else {
        deltaRad = (p.x - drag.startCssX) * 0.012;
      }
      if (snap) {
        const stepRad = degStep * DEG2RAD;
        deltaRad = Math.round(deltaRad / stepRad) * stepRad;
      }
      // Rotate around the entity's visual gizmo pivot so even offset props spin around their own center!
      const nextYaw = drag.startYawRad + deltaRad;
      const piv = ent.gizmoPivotLocal || [0, 0.65, 0];
      const sc = ent.scale;
      const lx = piv[0] * sc, lz = piv[2] * sc;
      const c0 = Math.cos(drag.startYawRad), s0 = Math.sin(drag.startYawRad);
      const c1 = Math.cos(nextYaw), s1 = Math.sin(nextYaw);
      const oldOffX = lx * c0 + lz * s0, oldOffZ = -lx * s0 + lz * c0;
      const newOffX = lx * c1 + lz * s1, newOffZ = -lx * s1 + lz * c1;

      ent.yawRad = nextYaw;
      ent.translation[0] = drag.startTranslation[0] + (oldOffX - newOffX);
      ent.translation[2] = drag.startTranslation[2] + (oldOffZ - newOffZ);
      const deg = deltaRad * RAD2DEG;
      drag.deltaReadout = `Yaw ${deg >= 0 ? "+" : ""}${deg.toFixed(1)}°`;
    } else if (drag.handle === "scale") {
      const dx = (p.x - drag.startCssX) - (p.y - drag.startCssY) * 0.5;
      let factor = Math.exp(dx * 0.0065);
      let nextScale = Math.max(0.25, Math.min(3.0, drag.startScale * factor));
      if (snap) nextScale = Math.round(nextScale / 0.05) * 0.05;
      ent.scale = nextScale;
      drag.deltaReadout = `Scale ${nextScale.toFixed(2)}×`;
    }

    this.engine.syncDynamicEntities();
    if (this.onTransformChange) this.onTransformChange(ent);
    return true;
  }

  endDrag() {
    if (!this.activeDrag) return false;
    this.activeDrag = null;
    return true;
  }

  tryPickAtClient(clientX, clientY) {
    const p = this._clientToLocalCss(clientX, clientY);
    const hit = this.engine.pickSelectableEntity(p.ndcX, p.ndcY, p.aspect);
    this.selectEntity(hit ? hit.entity : null, true);
    return hit ? hit.entity : null;
  }

  resetSelectedEntity() {
    const ent = this.selectedEntity;
    if (!ent || !ent.initialTranslation) return false;
    ent.translation[0] = ent.initialTranslation[0];
    ent.translation[1] = ent.initialTranslation[1];
    ent.translation[2] = ent.initialTranslation[2];
    ent.yawRad = ent.initialYawRad ?? 0.0;
    ent.scale = ent.initialScale ?? 1.0;
    ent.hidden = false;
    this.engine.syncDynamicEntities();
    if (this.onTransformChange) this.onTransformChange(ent);
    return true;
  }

  resetAllLobbyEntities() {
    if (!this.engine.selectableEntities) return;
    for (const ent of this.engine.selectableEntities) {
      if (!ent.initialTranslation) continue;
      ent.translation[0] = ent.initialTranslation[0];
      ent.translation[1] = ent.initialTranslation[1];
      ent.translation[2] = ent.initialTranslation[2];
      ent.yawRad = ent.initialYawRad ?? 0.0;
      ent.scale = ent.initialScale ?? 1.0;
      ent.hidden = false;
    }
    this.engine.syncDynamicEntities();
    if (this.onTransformChange) this.onTransformChange(this.selectedEntity);
  }

  /*----------------------------------------------------------------------------------------------------------------------------------
    RENDER 2D OVERLAY (3D OBB SELECTION BRACKETS + GIZMO HANDLES + LIVE DELTA PILL)
  ----------------------------------------------------------------------------------------------------------------------------------*/
  renderOverlay() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this._cssWidth, this._cssHeight);
    this._hitShapes.length = 0;

    if (!this.gizmoVisible || !this.selectedEntity || this.selectedEntity.hidden || !this.engine.lobby) {
      return;
    }

    const ent = this.selectedEntity;
    const aspect = this._cssWidth / Math.max(1, this._cssHeight);
    const vp = this.engine.getViewProjMatrix(aspect);

    // 1. Draw subtle 3D Oriented Bounding Box (OBB) corner brackets around selected object
    this._drawOrientedBoundsBrackets(ctx, ent, vp);

    // 2. Project Gizmo Pivot & Scale Gizmo Constant Screen Size (~108 CSS px radius)
    const pivot = this.getPivotWorld(ent);
    const pOrigin = this.projectWorld(pivot, vp);
    if (!pOrigin) return;

    const camDist = Math.hypot(
      pivot[0] - this.engine.camera.position[0],
      pivot[1] - this.engine.camera.position[1],
      pivot[2] - this.engine.camera.position[2]
    );
    const fovRad = (this.engine.camera.fovDeg || 38.0) * DEG2RAD;
    const worldPerPixel = (2.0 * camDist * Math.tan(fovRad * 0.5)) / Math.max(240, this._cssHeight);
    const gizmoRadiusWorld = Math.max(0.18, worldPerPixel * 96.0);

    const axes = this.getBasisAxes(ent);
    const activeId = this.activeDrag ? this.activeDrag.handle : this.hoveredHandle;
    const showMove   = this.mode === "universal" || this.mode === "translate";
    const showRotate = this.mode === "universal" || this.mode === "rotate";
    const showScale  = this.mode === "scale";

    // 3. Yaw Rotation Ring (drawn first so arrows layer cleanly over back-arc)
    if (showRotate) {
      this._drawYawRing(ctx, pivot, gizmoRadiusWorld * 1.06, vp, activeId === "yaw");
    }

    // 4. Planar Translation Quads (XZ floor handle + XY / YZ in Move mode)
    if (showMove) {
      this._drawPlanarQuad(ctx, "xz", pivot, axes.x, axes.z, gizmoRadiusWorld, vp, activeId === "xz");
      if (this.mode === "translate") {
        this._drawPlanarQuad(ctx, "xy", pivot, axes.x, axes.y, gizmoRadiusWorld, vp, activeId === "xy");
        this._drawPlanarQuad(ctx, "yz", pivot, axes.y, axes.z, gizmoRadiusWorld, vp, activeId === "yz");
      }
    }

    // 5. Axis Arrows (sorted back-to-front by camera depth so front arrows draw on top)
    if (showMove) {
      const arrowSpecs = [
        { id: "x", label: "X", dir: axes.x },
        { id: "y", label: "Y", dir: axes.y },
        { id: "z", label: "Z", dir: axes.z },
      ].map((a) => {
        const tipW = add3(pivot, mul3(a.dir, gizmoRadiusWorld));
        const tipP = this.projectWorld(tipW, vp);
        return { ...a, tipW, tipP, depth: tipP ? tipP.w : 9999 };
      }).sort((a, b) => b.depth - a.depth);

      for (const a of arrowSpecs) {
        if (!a.tipP) continue;
        this._drawAxisArrow(ctx, a.id, a.label, pOrigin, a.tipP, activeId === a.id);
      }
    }

    // 6. Scale Mode Uniform Handle + Axis Scale Cubes
    if (showScale) {
      this._drawScaleHandles(ctx, pivot, axes, gizmoRadiusWorld, vp, activeId === "scale");
    }

    // 7. Center Free-Move Pivot Ring
    if (showMove) {
      const isHi = activeId === "center";
      ctx.save();
      ctx.beginPath();
      ctx.arc(pOrigin.x, pOrigin.y, isHi ? 8.5 : 7.0, 0, TAU);
      ctx.fillStyle = isHi ? HANDLE_COLORS.center.hover : "rgba(18, 23, 34, 0.85)";
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = HANDLE_COLORS.center.base;
      ctx.stroke();
      ctx.restore();
      this._hitShapes.push({
        type: "point",
        id: "center",
        x: pOrigin.x,
        y: pOrigin.y,
        radius: 11.0,
        priorityBias: 8.0,
      });
    }

    // 8. Selected Entity Pill Badge & Active Drag Readout
    this._drawFloatingReadout(ctx, ent, pOrigin);
  }

  _drawOrientedBoundsBrackets(ctx, ent, vp) {
    if (!ent.blasRef || !ent.blasRef.bounds) return;
    const b = ent.blasRef.bounds;
    const c = Math.cos(ent.yawRad), s = Math.sin(ent.yawRad), sc = ent.scale;
    const toWorld = (lx, ly, lz) => [
      ent.translation[0] + (lx * c + lz * s) * sc,
      ent.translation[1] + ly * sc,
      ent.translation[2] + (-lx * s + lz * c) * sc,
    ];
    const corners = [
      [b[0], b[1], b[2]], [b[3], b[1], b[2]], [b[3], b[1], b[5]], [b[0], b[1], b[5]],
      [b[0], b[4], b[2]], [b[3], b[4], b[2]], [b[3], b[4], b[5]], [b[0], b[4], b[5]],
    ];
    const neighborPairs = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];

    ctx.save();
    ctx.strokeStyle = "rgba(125, 214, 255, 0.62)";
    ctx.lineWidth = 1.4;
    for (const [ia, ib] of neighborPairs) {
      const wa = toWorld(corners[ia][0], corners[ia][1], corners[ia][2]);
      const wb = toWorld(corners[ib][0], corners[ib][1], corners[ib][2]);
      const t1 = [wa[0] + (wb[0] - wa[0]) * 0.18, wa[1] + (wb[1] - wa[1]) * 0.18, wa[2] + (wb[2] - wa[2]) * 0.18];
      const t2 = [wb[0] + (wa[0] - wb[0]) * 0.18, wb[1] + (wa[1] - wb[1]) * 0.18, wb[2] + (wa[2] - wb[2]) * 0.18];
      const pa = this.projectWorld(wa, vp), pa1 = this.projectWorld(t1, vp);
      const pb = this.projectWorld(wb, vp), pb1 = this.projectWorld(t2, vp);
      if (pa && pa1) {
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pa1.x, pa1.y); ctx.stroke();
      }
      if (pb && pb1) {
        ctx.beginPath(); ctx.moveTo(pb.x, pb.y); ctx.lineTo(pb1.x, pb1.y); ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawPlanarQuad(ctx, id, pivot, axisA, axisB, rWorld, vp, isHovered) {
    const o0 = rWorld * 0.22;
    const o1 = rWorld * 0.44;
    const ptsW = [
      add3(pivot, add3(mul3(axisA, o0), mul3(axisB, o0))),
      add3(pivot, add3(mul3(axisA, o1), mul3(axisB, o0))),
      add3(pivot, add3(mul3(axisA, o1), mul3(axisB, o1))),
      add3(pivot, add3(mul3(axisA, o0), mul3(axisB, o1))),
    ];
    const pts = [];
    for (const w of ptsW) {
      const p = this.projectWorld(w, vp);
      if (!p) return;
      pts.push(p);
    }
    const col = HANDLE_COLORS[id];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = isHovered ? "rgba(255, 255, 255, 0.36)" : col.fill;
    ctx.fill();
    ctx.lineWidth = isHovered ? 2.2 : 1.5;
    ctx.strokeStyle = isHovered ? col.hover : col.base;
    ctx.stroke();
    ctx.restore();

    this._hitShapes.push({ type: "poly", id, pts });
  }

  _drawAxisArrow(ctx, id, label, p0, p1, isHovered) {
    const col = HANDLE_COLORS[id];
    const dx = p1.x - p0.x, dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy);
    if (len < 6.0) return;
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;

    const headLen = Math.min(16.0, Math.max(10.0, len * 0.20));
    const headHalfW = isHovered ? 6.5 : 5.4;
    const shaftEndX = p1.x - ux * headLen;
    const shaftEndY = p1.y - uy * headLen;
    const shaftStartX = p0.x + ux * 9.0;
    const shaftStartY = p0.y + uy * 9.0;

    ctx.save();
    // Subtle dark halo for crisp contrast on white cyclorama walls!
    ctx.beginPath();
    ctx.moveTo(shaftStartX, shaftStartY);
    ctx.lineTo(shaftEndX, shaftEndY);
    ctx.lineWidth = isHovered ? 6.2 : 5.0;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(8, 12, 18, 0.62)";
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(shaftStartX, shaftStartY);
    ctx.lineTo(shaftEndX, shaftEndY);
    ctx.lineWidth = isHovered ? 3.6 : 2.6;
    ctx.strokeStyle = isHovered ? col.hover : col.base;
    ctx.stroke();

    // Conical arrowhead
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(shaftEndX + nx * headHalfW, shaftEndY + ny * headHalfW);
    ctx.lineTo(shaftEndX - nx * headHalfW, shaftEndY - ny * headHalfW);
    ctx.closePath();
    ctx.fillStyle = isHovered ? col.hover : col.base;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(8, 12, 18, 0.68)";
    ctx.stroke();

    // Axis badge letter
    ctx.font = "700 10px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lx = p1.x + ux * 11.0, ly = p1.y + uy * 11.0;
    ctx.fillStyle = "rgba(8, 12, 18, 0.78)";
    ctx.fillText(label, lx + 0.8, ly + 0.8);
    ctx.fillStyle = isHovered ? "#ffffff" : col.base;
    ctx.fillText(label, lx, ly);
    ctx.restore();

    this._hitShapes.push({
      type: "segment",
      id,
      ax: shaftStartX,
      ay: shaftStartY,
      bx: p1.x,
      by: p1.y,
      threshold: 10.5,
      priorityBias: 4.0,
    });
  }

  _drawYawRing(ctx, pivot, radiusW, vp, isHovered) {
    const segs = 64;
    const pts = [];
    const camPos = this.engine.camera.position;
    const toCam = norm3([camPos[0] - pivot[0], 0.0, camPos[2] - pivot[2]]);

    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU;
      const dir = [Math.sin(a), 0.0, Math.cos(a)];
      const w = add3(pivot, mul3(dir, radiusW));
      const p = this.projectWorld(w, vp);
      if (!p) continue;
      const front = (dir[0] * toCam[0] + dir[2] * toCam[2]) >= -0.12;
      pts.push({ x: p.x, y: p.y, front });
    }
    if (pts.length < 8) return;

    const col = HANDLE_COLORS.yaw;
    ctx.save();
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      if (a.front) {
        ctx.lineWidth = isHovered ? 5.2 : 4.2;
        ctx.strokeStyle = "rgba(8, 12, 18, 0.55)";
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineWidth = isHovered ? 3.2 : 2.2;
        ctx.strokeStyle = isHovered ? col.hover : col.base;
        ctx.stroke();
      } else {
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = isHovered ? "rgba(255, 231, 158, 0.55)" : "rgba(255, 200, 71, 0.30)";
        ctx.stroke();
      }
    }
    ctx.restore();

    this._hitShapes.push({
      type: "polyline",
      id: "yaw",
      pts,
      threshold: 9.5,
      priorityBias: 0.0,
    });
  }

  _drawScaleHandles(ctx, pivot, axes, rWorld, vp, isHovered) {
    const p0 = this.projectWorld(pivot, vp);
    if (!p0) return;
    const col = HANDLE_COLORS.scale;
    for (const dir of [axes.x, axes.y, axes.z]) {
      const tip = this.projectWorld(add3(pivot, mul3(dir, rWorld * 0.88)), vp);
      if (!tip) continue;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(tip.x, tip.y);
      ctx.lineWidth = isHovered ? 3.2 : 2.2;
      ctx.strokeStyle = isHovered ? col.hover : col.base;
      ctx.stroke();
      ctx.fillStyle = isHovered ? col.hover : col.base;
      ctx.strokeStyle = "rgba(8, 12, 18, 0.75)";
      ctx.lineWidth = 1.3;
      ctx.fillRect(tip.x - 5, tip.y - 5, 10, 10);
      ctx.strokeRect(tip.x - 5, tip.y - 5, 10, 10);
      ctx.restore();

      this._hitShapes.push({
        type: "segment",
        id: "scale",
        ax: p0.x,
        ay: p0.y,
        bx: tip.x,
        by: tip.y,
        threshold: 11.0,
        priorityBias: 6.0,
      });
    }

    ctx.save();
    ctx.fillStyle = isHovered ? col.hover : col.base;
    ctx.strokeStyle = "rgba(8, 12, 18, 0.85)";
    ctx.lineWidth = 1.6;
    ctx.fillRect(p0.x - 7, p0.y - 7, 14, 14);
    ctx.strokeRect(p0.x - 7, p0.y - 7, 14, 14);
    ctx.restore();
    this._hitShapes.push({
      type: "point",
      id: "scale",
      x: p0.x,
      y: p0.y,
      radius: 13.0,
      priorityBias: 9.0,
    });
  }

  _drawFloatingReadout(ctx, ent, pOrigin) {
    const label = this.activeDrag && this.activeDrag.deltaReadout
      ? `${ent.name}  ·  ${this.activeDrag.deltaReadout}`
      : ent.name;

    ctx.save();
    ctx.font = "600 11px Inter, system-ui, sans-serif";
    const padX = 9;
    const textW = ctx.measureText(label).width;
    const boxW = textW + padX * 2;
    const boxH = 22;
    const bx = Math.max(8, Math.min(this._cssWidth - boxW - 8, pOrigin.x - boxW * 0.5));
    const by = Math.max(8, Math.min(this._cssHeight - boxH - 8, pOrigin.y + 22));

    ctx.fillStyle = "rgba(11, 15, 23, 0.82)";
    ctx.strokeStyle = this.activeDrag ? "rgba(255, 208, 92, 0.78)" : "rgba(120, 184, 255, 0.42)";
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, boxW, boxH, 6);
    else ctx.rect(bx, by, boxW, boxH);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = this.activeDrag ? "#ffe28a" : "#e7eefc";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, bx + padX, by + boxH * 0.5 + 0.5);
    ctx.restore();
  }
}
