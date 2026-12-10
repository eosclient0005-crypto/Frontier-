/*====================================================================================================================================
                                                    CARRIERTRACKARENABUILDER.JS
====================================================================================================================================*/
// CAD-Grade 1:1 SI-Metric Naval Supercarrier & Flight-Deck GP Circuit ("CVN-74 USS John C. Stennis" Open-Ocean Arena).
// Modeled directly against US Navy Nimitz-class (CVN-74) blueprints & aerial photography + Carrier GP Racetrack architecture:
//   - Authentic sharp piecewise-linear Nimitz-class flight-deck planform (z in [-103 .. +101m], 60m max beam):
//       * 23.6m squared Hurricane Bow with twin Catapult #1/#2 bridle notches & giant 9.2m USN "74" bow deck numerals,
//       * Crisp 39-deg forward port waist corner (-47m, -30.4m) breaking into a straight 9.2-deg Angled Recovery Deck,
//       * 4 Nimitz Deck-Edge Aircraft Elevators: #1 (Stbd Fwd lowered into notched deck cutout at y = -7.35m), #2 (Stbd Mid
//         flush at y = 0.0m), #3 (Stbd Aft mid-hoist in notched deck cutout at y = -3.85m), #4 (Port Aft flush at y = 0.0m),
//       * 3 deep recessed illuminated Open Hangar Bays (#1, #2 Starboard; #3 Port) with overhead beams & sliding blast doors,
//       * Smooth CAD-lofted 52-station Haze-Grey hull, concave clipper stem with 3 bullnose mooring rings, twin Gold USN
//         Stockless Anchors (CVN-74 Retention Excellence "Gold Anchors"), 34 structural sponson gussets, & squared Stern Fantail.
//   - 7-Mass CVN-74 Starboard Island Superstructure + Separate Freestanding Aft AN/SPS-49 Radar Pylon Tower:
//       * Chamfered armored base house with forward-reading shadowed "74" on BOTH port & starboard faces (zero mirror bug!),
//       * Dual stacked 15-deg outward-slanted Flag & Navigation Bridge wraparound glasshouses with 22 steel mullions & bridge wings,
//       * Cantilevered port-side PRI-FLY Air-Boss glasshouse + Vulture's Row gallery + forward weapons crane jib,
//       * Solid 3D beveled AN/SPS-48E planar phased-array radar (zero z-fighting), tapered octagonal main mast + lattice topmast,
//         AN/SPQ-9B top radome, signal yardarms, waving US Ensign, & freestanding Aft Tower with curved parabolic AN/SPS-49 dish,
//       * 4 cantilevered Phalanx Mk-15 CIWS / Sea-Sparrow / RAM weapon sponsons, 68 Mk-6 life-raft capsules, catwalks & HF whips.
//   - Zero aircraft: Technical 9-Turn ~388m FIA Grade-1 Carrier GP Circuit snaking across the full width of the flight deck with
//     painted red/white chevron hairpin islands, 3D beveled FIA rumble kerbs, rubbered-in racing groove, 150m/100m/50m boards,
//     TecPro barriers, 4-chord box-truss Start/Finish gantry, Starboard Island Pit Lane, and full Nimitz runway/catapult markings.

import { StudioMeshBuilder, computeFlatNormal } from "./StudioProceduralSurface.js";
import { StudioMaterialCode } from "../Levels/StudioMaterialPalette.js";

const TAU = Math.PI * 2.0;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function clamp01(t) {
  return t < 0.0 ? 0.0 : (t > 1.0 ? 1.0 : t);
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
  return t * t * (3.0 - 2.0 * t);
}

function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale3(v, s) {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm3(v, fallback = [0, 1, 0]) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-8 ? [v[0] / l, v[1] / l, v[2] / l] : fallback;
}

function piecewiseLinear(z, knots) {
  if (z <= knots[0][0]) return knots[0][1];
  for (let i = 0; i + 1 < knots.length; i++) {
    const [z0, v0] = knots[i];
    const [z1, v1] = knots[i + 1];
    if (z <= z1) {
      return lerp(v0, v1, (z - z0) / Math.max(1e-6, z1 - z0));
    }
  }
  return knots[knots.length - 1][1];
}

/*------------------------------------------------------------------------------------------------------------------------------------
  CAD MESH BUILDER WITH SMOOTH LOFTING, CHAMFERED DECKHOUSES, ORIENTED BOXES & ANALYTICAL RADOMES
------------------------------------------------------------------------------------------------------------------------------------*/
class CarrierBuilder extends StudioMeshBuilder {
  constructor() {
    super("CVN74");
  }

  addTri(a, b, c, matSlot) {
    const n = computeFlatNormal(a, b, c);
    this.pushTri(a, b, c, n, n, n, matSlot);
  }

  addQuad(a, b, c, d, matSlot) {
    this.addQuadFlat(a, b, c, d, matSlot);
  }

  addBox(x0, x1, y0, y1, z0, z1, matSlot) {
    const cx = 0.5 * (x0 + x1), cy = 0.5 * (y0 + y1), cz = 0.5 * (z0 + z1);
    const hx = 0.5 * Math.abs(x1 - x0), hy = 0.5 * Math.abs(y1 - y0), hz = 0.5 * Math.abs(z1 - z0);
    if (hx < 1e-5 || hy < 1e-5 || hz < 1e-5) return;
    super.addBox([cx, cy, cz], [hx, hy, hz], matSlot);
  }

  /**
   * 8-sided vertical-edge-chamfered naval deckhouse / sponson block with optional cap trim.
   */
  addChamferedBox(x0, x1, y0, y1, z0, z1, bevel, matWall, matRoof = null) {
    const lx = Math.min(x0, x1), hx = Math.max(x0, x1);
    const ly = Math.min(y0, y1), hy = Math.max(y0, y1);
    const lz = Math.min(z0, z1), hz = Math.max(z0, z1);
    const b = Math.min(bevel, 0.35 * (hx - lx), 0.35 * (hz - lz));
    const ring = [
      [lx + b, lz],     [hx - b, lz],
      [hx,     lz + b], [hx,     hz - b],
      [hx - b, hz],     [lx + b, hz],
      [lx,     hz - b], [lx,     lz + b],
    ];
    for (let i = 0; i < 8; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) & 7];
      // CCW outward wall when ring traverses clockwise in (X, Z) around +Y: check normal!
      // Ring goes (lx+b,lz)->(hx-b,lz) (+X at min Z, outward is -Z):
      // [bx,ly,bz]-[ax,ly,az] = (+X,0,0), [ax,hy,az]-[ax,ly,az] = (0,+Y,0) -> (+X)x(+Y) = +Z (inward!).
      // Reversing order gives outward -Z normal!
      this.addQuad([bx, ly, bz], [ax, ly, az], [ax, hy, az], [bx, hy, bz], matWall);
    }
    const rMat = matRoof !== null ? matRoof : matWall;
    const cx = 0.5 * (lx + hx), cz = 0.5 * (lz + hz);
    for (let i = 0; i < 8; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) & 7];
      this.addTri([cx, hy, cz], [bx, hy, bz], [ax, hy, az], rMat);
      this.addTri([cx, ly, cz], [ax, ly, az], [bx, ly, bz], matWall);
    }
  }

  /**
   * Closed 6-face oriented 3D box (eliminates any coplanar radar / launcher z-fighting).
   */
  addOrientedBox(center, uAxis, vAxis, wAxis, halfExtents, matFront, matBody = null) {
    const u = scale3(norm3(uAxis), halfExtents[0]);
    const v = scale3(norm3(vAxis), halfExtents[1]);
    const w = scale3(norm3(wAxis), halfExtents[2]);
    // Ensure right-handed basis (u x v . w > 0)
    const c = cross3(u, v);
    const wRh = (c[0] * w[0] + c[1] * w[1] + c[2] * w[2]) >= 0.0 ? w : scale3(w, -1.0);
    const mBody = matBody !== null ? matBody : matFront;

    const pt = (su, sv, sw) => [
      center[0] + u[0] * su + v[0] * sv + wRh[0] * sw,
      center[1] + u[1] * su + v[1] * sv + wRh[1] * sw,
      center[2] + u[2] * su + v[2] * sv + wRh[2] * sw,
    ];
    const p000 = pt(-1, -1, -1), p100 = pt(1, -1, -1), p110 = pt(1, 1, -1), p010 = pt(-1, 1, -1);
    const p001 = pt(-1, -1,  1), p101 = pt(1, -1,  1), p111 = pt(1, 1,  1), p011 = pt(-1, 1,  1);

    this.addQuad(p001, p101, p111, p011, matFront); // +W front face
    this.addQuad(p100, p000, p010, p110, mBody);    // -W rear face
    this.addQuad(p101, p100, p110, p111, mBody);    // +U right face
    this.addQuad(p000, p001, p011, p010, mBody);    // -U left face
    this.addQuad(p011, p111, p110, p010, mBody);    // +V top face
    this.addQuad(p000, p100, p101, p001, mBody);    // -V bottom face
  }

  /**
   * Smooth-shaded vertical cylinder / frustum with flat end-caps.
   */
  addSmoothCylinderY(cx, cz, rBot, rTop, y0, y1, segs, matSlot, capBot = true, capTop = true) {
    const slopeY = (rBot - rTop) / Math.max(1e-5, y1 - y0);
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU;
      const a1 = ((i + 1) / segs) * TAU;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const p00 = [cx + c0 * rBot, y0, cz + s0 * rBot];
      const p10 = [cx + c1 * rBot, y0, cz + s1 * rBot];
      const p11 = [cx + c1 * rTop, y1, cz + s1 * rTop];
      const p01 = [cx + c0 * rTop, y1, cz + s0 * rTop];
      const n0 = norm3([c0, slopeY, s0]);
      const n1 = norm3([c1, slopeY, s1]);
      // Outward CCW around +Y: p00 -> p01 -> p11 -> p10 (since (0,+Y,0) x (dTheta) points radially outward!)
      this.pushTri(p00, p01, p11, n0, n0, n1, matSlot);
      this.pushTri(p00, p11, p10, n0, n1, n1, matSlot);
      if (capTop && rTop > 1e-4) {
        this.addTri([cx, y1, cz], p11, p01, matSlot);
      }
      if (capBot && rBot > 1e-4) {
        this.addTri([cx, y0, cz], p00, p10, matSlot);
      }
    }
  }

  /**
   * Smooth-shaded analytical ellipsoid / radome sphere.
   */
  addSmoothEllipsoid(cx, cy, cz, rx, ry, rz, uSegs, vSegs, matSlot, yClipMin = -1e9) {
    const evalPt = (u, v) => {
      const sv = Math.sin(v), cv = Math.cos(v);
      const cu = Math.cos(u), su = Math.sin(u);
      const py = Math.max(yClipMin, cy + cv * ry);
      const pos = [cx + cu * sv * rx, py, cz + su * sv * rz];
      const nrm = norm3([(cu * sv) / Math.max(1e-4, rx), cv / Math.max(1e-4, ry), (su * sv) / Math.max(1e-4, rz)]);
      return [pos, nrm];
    };
    for (let iv = 0; iv < vSegs; iv++) {
      const v0 = (iv / vSegs) * Math.PI;
      const v1 = ((iv + 1) / vSegs) * Math.PI;
      if (cy + Math.cos(v0) * ry < yClipMin && cy + Math.cos(v1) * ry < yClipMin) continue;
      for (let iu = 0; iu < uSegs; iu++) {
        const u0 = (iu / uSegs) * TAU;
        const u1 = ((iu + 1) / uSegs) * TAU;
        const [p00, n00] = evalPt(u0, v0);
        const [p10, n10] = evalPt(u1, v0);
        const [p11, n11] = evalPt(u1, v1);
        const [p01, n01] = evalPt(u0, v1);
        // Outward CCW: at equator v0 < v1 (y0 > y1), u0 -> u1 goes -Z/+X->+Z: p00, p01, p11, p10 -> check:
        // u=0 (+X,0,0), du=(0,0,+Z), dv=(0,-Y,0): (p01-p00)=(0,-Y,0), (p11-p00)=(0,-Y,+Z) -> (-Y)x(+Z) = -X? Wait:
        // (0,-1,0) x (0,0,1) = (-1*1 - 0, 0, 0) = (-1, 0, 0) = INWARD!
        // Whereas p00 -> p10 -> p11: (0,0,+1) x (0,-1,+1) = (0 - (-1), 0, 0) = (+1, 0, 0) = OUTWARD!!
        if (iv === 0) {
          this.pushTri(p00, p11, p01, n00, n11, n01, matSlot);
        } else if (iv === vSegs - 1) {
          this.pushTri(p00, p10, p11, n00, n10, n11, matSlot);
        } else {
          this.pushTri(p00, p10, p11, n00, n10, n11, matSlot);
          this.pushTri(p00, p11, p01, n00, n11, n01, matSlot);
        }
      }
    }
  }

  /**
   * Smooth CAD-lofted 2D vertex grid `grid[r][c] = [x,y,z]` with area-weighted smooth vertex normals.
   * Default winding emits `(grid[r][c], grid[r+1][c], grid[r+1][c+1], grid[r][c+1])`; pass `flip = true` to invert.
   */
  addSmoothLoftGrid(grid, matSlot, flip = false) {
    const R = grid.length;
    if (R < 2) return;
    const C = grid[0].length;
    if (C < 2) return;

    const acc = Array.from({ length: R }, () => Array.from({ length: C }, () => [0, 0, 0]));
    const accumTri = (ia, ja, ib, jb, ic, jc) => {
      const a = grid[ia][ja], b = grid[ib][jb], c = grid[ic][jc];
      const fn = cross3(sub3(b, a), sub3(c, a));
      for (const [ir, ic2] of [[ia, ja], [ib, jb], [ic, jc]]) {
        acc[ir][ic2][0] += fn[0];
        acc[ir][ic2][1] += fn[1];
        acc[ir][ic2][2] += fn[2];
      }
    };

    for (let r = 0; r + 1 < R; r++) {
      for (let c = 0; c + 1 < C; c++) {
        if (!flip) {
          accumTri(r, c, r + 1, c, r + 1, c + 1);
          accumTri(r, c, r + 1, c + 1, r, c + 1);
        } else {
          accumTri(r, c, r + 1, c + 1, r + 1, c);
          accumTri(r, c, r, c + 1, r + 1, c + 1);
        }
      }
    }

    const nrms = acc.map((row) => row.map((v) => norm3(v)));
    for (let r = 0; r + 1 < R; r++) {
      for (let c = 0; c + 1 < C; c++) {
        const p00 = grid[r][c],     n00 = nrms[r][c];
        const p10 = grid[r + 1][c], n10 = nrms[r + 1][c];
        const p11 = grid[r + 1][c + 1], n11 = nrms[r + 1][c + 1];
        const p01 = grid[r][c + 1], n01 = nrms[r][c + 1];
        if (!flip) {
          this.pushTri(p00, p10, p11, n00, n10, n11, matSlot);
          this.pushTri(p00, p11, p01, n00, n11, n01, matSlot);
        } else {
          this.pushTri(p00, p11, p10, n00, n11, n10, matSlot);
          this.pushTri(p00, p01, p11, n00, n01, n11, matSlot);
        }
      }
    }
  }
}

export const CARRIER_OCEAN_Y = -13.5;

/*------------------------------------------------------------------------------------------------------------------------------------
  AUTHENTIC PIECEWISE-LINEAR NIMITZ-CLASS (CVN-74) FLIGHT-DECK & WATERLINE PROFILES
  (z in [-103.0 .. +101.0m] flight deck over z in [-104.5 .. +102.0m] hull; -Z = Hurricane Bow, +Z = Stern Fantail)
------------------------------------------------------------------------------------------------------------------------------------*/
// Port Edge (-X):
//   Squared 23.6m Hurricane Bow -> Fwd Port Catwalk -> Crisp 39-deg break to Angled Landing Deck (-47m, -30.4m) ->
//   Peak Angled Overhang (-38m, -31.8m) -> Straight 9.2-deg Angled Recovery Deck Edge ->
//   Raised Flush Port Aft Aircraft Elevator #4 (+54.2..+68.8m at -25.4m) -> Aft Quarter -> Squared Fantail!
const PORT_DECK_KNOTS = [
  [-103.0, -11.8],
  [-101.4, -12.6],
  [ -68.0, -14.2],
  [ -47.0, -30.4],
  [ -38.0, -31.8],
  [  53.5, -17.4],
  [  54.2, -25.4],
  [  68.8, -25.4],
  [  69.5, -16.8],
  [  97.5, -14.6],
  [ 101.0, -12.6],
];

// Starboard Edge (+X):
//   Squared Hurricane Bow -> Starboard Fwd Sponson Flare (+27.2m) ->
//   Notched Deck Cutout #1 over Lowered Elevator #1 (-43.0..-28.0m at +19.2m) ->
//   Raised Flush Elevator #2 (-24.6..-11.4m at +30.0m) ->
//   Cantilevered CVN-74 Island & Aft Radar Tower Sponson (-10.8..+23.4m at +28.0m) ->
//   Notched Deck Cutout #2 over Mid-Hoist Elevator #3 (+24.0..+39.0m at +19.2m) ->
//   Aft Starboard Apron (+26.8m) -> Squared Stern Fantail (+12.6m)!
const STARBOARD_DECK_KNOTS = [
  [-103.0,  11.8],
  [-101.4,  12.6],
  [ -76.0,  16.8],
  [ -54.0,  27.2],
  [ -43.6,  27.2],
  [ -43.0,  19.2],
  [ -28.0,  19.2],
  [ -27.4,  27.2],
  [ -25.2,  27.2],
  [ -24.6,  30.0],
  [ -11.4,  30.0],
  [ -10.8,  28.0],
  [  23.4,  28.0],
  [  24.0,  19.2],
  [  39.0,  19.2],
  [  39.6,  26.8],
  [  76.0,  24.6],
  [  97.5,  15.2],
  [ 101.0,  12.6],
];

// Continuous outer hull/sponson envelope along Starboard & Port (ignores deck-top elevator notches for hull lofting)
const PORT_SPONSON_ENVELOPE_KNOTS = [
  [-103.0, -11.4],
  [ -68.0, -14.0],
  [ -47.0, -30.0],
  [ -38.0, -31.4],
  [  54.0, -17.2],
  [  70.0, -16.6],
  [  97.5, -14.4],
  [ 102.0, -12.2],
];

const STARBOARD_SPONSON_ENVELOPE_KNOTS = [
  [-103.0,  11.4],
  [ -76.0,  16.4],
  [ -54.0,  26.8],
  [  44.0,  26.8],
  [  76.0,  24.2],
  [  97.5,  14.8],
  [ 102.0,  12.2],
];

export function evalCarrierPortDeckX(z) {
  return piecewiseLinear(z, PORT_DECK_KNOTS);
}

export function evalCarrierStarboardDeckX(z) {
  return piecewiseLinear(z, STARBOARD_DECK_KNOTS);
}

/**
 * Exact waterline half-beam matching `CarrierWaterlineHalfBeamWgsl(z)` in `CommonMathBvh4.wgsl` 1:1!
 */
export function evalCarrierWaterlineHalfBeam(z) {
  const u = clamp01((z + 98.5) / 200.5);
  const bowGrow = Math.pow(Math.sin(Math.min(1.0, u / 0.38) * (Math.PI * 0.5)), 0.82);
  const sternTaper = 1.0 - 0.19 * smoothstep(0.76, 1.0, u);
  return 0.55 + 16.25 * bowGrow * sternTaper;
}

/**
 * Clamps WASD drivable Hero Vehicle safely inside the flight deck boundary, outside lowered elevator cutouts & Island.
 */
export function clampCarrierDeckDrivePosition(x, z) {
  const cz = clamp(z, -99.0, 97.0);
  const minX = evalCarrierPortDeckX(cz) + 2.2;
  const maxX = evalCarrierStarboardDeckX(cz) - 2.2;
  let cx = clamp(x, minX, maxX);

  // Starboard Island + Aft Radar Pylon exclusion zone (x > 19.2m, z in [-11.5 .. +20.8m])
  if (cz > -11.5 && cz < 20.8 && cx > 18.8) {
    cx = 18.8;
  }
  return [cx, cz];
}

/*------------------------------------------------------------------------------------------------------------------------------------
  9-TURN ~388m TECHNICAL FIA CARRIER GP TRAINING CIRCUIT (8.2m Track Width, Zero Overhang, Full Deck Coverage!)
------------------------------------------------------------------------------------------------------------------------------------*/
const CARRIER_TRACK_WAYPOINTS = [
  [  7.20,  64.0], // Main Straight South Entry
  [  7.20,  24.0], // FIA Starting Grid Zone (P1-P6)
  [  7.20, -16.0], // Mid Main Straight (beside Pit Wall, Start Gantry & Island "74")
  [  7.20, -54.0], // Heavy Braking Zone (150m / 100m / 50m boards)
  [  6.90, -76.5], // Turn 1 Hurricane Bow Entry
  [  0.60, -88.4], // Turn 1-2 Hurricane Bow Cliff Hairpin Apex (behind giant "74" bow numerals!)
  [ -5.80, -77.5], // Turn 2 Hairpin Exit
  [ -6.80, -58.5], // Bow-to-Waist Chute (flanking painted red/white chevron hairpin island!)
  [-22.80, -38.5], // Turn 3 Outer Port Angled-Deck Sponson Cliff Apex (cantilevered above Pacific swell!)
  [-20.60, -24.0], // Turn 3 Exit
  [ -4.50, -11.5], // Turn 4 Deep Infield Switchback Right-Hand Hairpin!
  [ -5.60,   2.5], // Switchback Transition
  [-15.20,  17.0], // Turn 5 Port Angled-Deck LSO / Meatball Sweeper!
  [-13.40,  30.5], // LSO Sponson Exit
  [ -5.80,  44.0], // Turn 6 Aft Recovery Runway Chicane!
  [-12.20,  61.5], // Turn 7 Port Aft Elevator #4 Sweeper!
  [ -8.00,  80.5], // Turn 8 Stern Fantail Entry
  [  0.20,  88.2], // Turn 8-9 Stern Fantail Double-Apex Hairpin!
  [  6.60,  79.5], // Turn 9 Slingshot onto Main Straight
];

function catmullRom2(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2.0 * p1[0]) + (-p0[0] + p2[0]) * t + (2.0 * p0[0] - 5.0 * p1[0] + 4.0 * p2[0] - p3[0]) * t2 + (-p0[0] + 3.0 * p1[0] - 3.0 * p2[0] + p3[0]) * t3),
    0.5 * ((2.0 * p1[1]) + (-p0[1] + p2[1]) * t + (2.0 * p0[1] - 5.0 * p1[1] + 4.0 * p2[1] - p3[1]) * t2 + (-p0[1] + 3.0 * p1[1] - 3.0 * p2[1] + p3[1]) * t3),
  ];
}

export function sampleClosedCarrierTrack(sampleCount = 380) {
  const N = CARRIER_TRACK_WAYPOINTS.length;
  const raw = [];
  const denseCount = sampleCount * 4;
  for (let i = 0; i < denseCount; i++) {
    const u = (i / denseCount) * N;
    const seg = Math.floor(u) % N;
    const t = u - Math.floor(u);
    const p0 = CARRIER_TRACK_WAYPOINTS[(seg + N - 1) % N];
    const p1 = CARRIER_TRACK_WAYPOINTS[seg];
    const p2 = CARRIER_TRACK_WAYPOINTS[(seg + 1) % N];
    const p3 = CARRIER_TRACK_WAYPOINTS[(seg + 2) % N];
    raw.push(catmullRom2(p0, p1, p2, p3, t));
  }

  const cumLen = new Float64Array(denseCount + 1);
  for (let i = 0; i < denseCount; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % denseCount];
    cumLen[i + 1] = cumLen[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const totalLength = cumLen[denseCount];

  const pts = [];
  let cursor = 0;
  for (let s = 0; s < sampleCount; s++) {
    const targetS = (s / sampleCount) * totalLength;
    while (cursor + 1 < denseCount && cumLen[cursor + 1] < targetS) cursor++;
    const segLen = Math.max(1e-6, cumLen[cursor + 1] - cumLen[cursor]);
    const f = clamp01((targetS - cumLen[cursor]) / segLen);
    const a = raw[cursor];
    const b = raw[(cursor + 1) % denseCount];
    pts.push({ x: lerp(a[0], b[0], f), z: lerp(a[1], b[1], f), s: targetS });
  }

  for (let i = 0; i < sampleCount; i++) {
    const prev = pts[(i + sampleCount - 1) % sampleCount];
    const next = pts[(i + 1) % sampleCount];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1.0;
    const tx = dx / len;
    const tz = dz / len;
    pts[i].tx = tx;
    pts[i].tz = tz;
    pts[i].rx = -tz;
    pts[i].rz = tx;
  }

  const ds = totalLength / sampleCount;
  for (let i = 0; i < sampleCount; i++) {
    const prev = pts[(i + sampleCount - 2) % sampleCount];
    const next = pts[(i + 2) % sampleCount];
    const dtx = next.tx - prev.tx;
    const dtz = next.tz - prev.tz;
    pts[i].curvature = (dtx * pts[i].rx + dtz * pts[i].rz) / Math.max(0.2, 4.0 * ds);
  }
  return { points: pts, totalLength, step: ds };
}

/*------------------------------------------------------------------------------------------------------------------------------------
  STRUCTURAL & NAVAL DETAIL HELPERS (STRUTS, GUARANTEED NON-MIRRORED USN "74" STENCIL, CHEVRON ISLANDS, ANCHORS)
------------------------------------------------------------------------------------------------------------------------------------*/
function addStrut3D(B, p0, p1, radius, mat, capEnds = false) {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const dir = [dx / len, dy / len, dz / len];
  const ref = Math.abs(dir[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
  const u = scale3(norm3(cross3(ref, dir)), radius);
  const v = scale3(norm3(cross3(dir, u)), radius);

  const c0 = [
    [p0[0] - u[0] - v[0], p0[1] - u[1] - v[1], p0[2] - u[2] - v[2]],
    [p0[0] + u[0] - v[0], p0[1] + u[1] - v[1], p0[2] + u[2] - v[2]],
    [p0[0] + u[0] + v[0], p0[1] + u[1] + v[1], p0[2] + u[2] + v[2]],
    [p0[0] - u[0] + v[0], p0[1] - u[1] + v[1], p0[2] - u[2] + v[2]],
  ];
  const c1 = [
    [p1[0] - u[0] - v[0], p1[1] - u[1] - v[1], p1[2] - u[2] - v[2]],
    [p1[0] + u[0] - v[0], p1[1] + u[1] - v[1], p1[2] + u[2] - v[2]],
    [p1[0] + u[0] + v[0], p1[1] + u[1] + v[1], p1[2] + u[2] + v[2]],
    [p1[0] - u[0] + v[0], p1[1] - u[1] + v[1], p1[2] - u[2] + v[2]],
  ];
  // (u x v) = +dir, so around +dir c0[0]->c0[1]->c0[2]->c0[3] is CCW; outward side normal requires c0[s], c1[s], c1[n], c0[n]!
  for (let s = 0; s < 4; s++) {
    const n = (s + 1) & 3;
    B.addQuad(c0[s], c1[s], c1[n], c0[n], mat);
  }
  if (capEnds) {
    B.addQuad(c0[0], c0[1], c0[2], c0[3], mat);
    B.addQuad(c1[3], c1[2], c1[1], c1[0], mat);
  }
}

function addOctagonalPlatformWithRailing(M, F, cx, cz, rx, rz, yFloor, thickness, matDeck, matEdge, matRail, openSide = null) {
  const corners = [];
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * (TAU / 8.0);
    corners.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]);
  }
  const yBot = yFloor - thickness;
  for (let i = 0; i < 8; i++) {
    const [ax, az] = corners[i];
    const [bx, bz] = corners[(i + 1) & 7];
    M.addTri([cx, yFloor, cz], [bx, yFloor, bz], [ax, yFloor, az], matDeck);
    M.addTri([cx, yBot, cz], [ax, yBot, az], [bx, yBot, bz], matEdge);
    M.addQuad([bx, yBot, bz], [ax, yBot, az], [ax, yFloor, az], [bx, yFloor, bz], matEdge);

    const mx = 0.5 * (ax + bx) - cx, mz = 0.5 * (az + bz) - cz;
    if (openSide === "port" && mx < -rx * 0.65) continue;
    if (openSide === "fwd"  && mz < -rz * 0.65) continue;
    if (openSide === "aft"  && mz >  rz * 0.65) continue;

    const ix0 = lerp(cx, ax, 0.94), iz0 = lerp(cz, az, 0.94);
    const ix1 = lerp(cx, bx, 0.94), iz1 = lerp(cz, bz, 0.94);
    addStrut3D(F, [ix0, yFloor, iz0], [ix0, yFloor + 1.04, iz0], 0.032, matRail);
    addStrut3D(F, [ix0, yFloor + 1.02, iz0], [ix1, yFloor + 1.02, iz1], 0.032, matRail);
    addStrut3D(F, [ix0, yFloor + 0.54, iz0], [ix1, yFloor + 0.54, iz1], 0.024, matRail);
  }
}

/**
 * Guaranteed non-mirrored US Navy Stencil Block "74" with 3D drop-shadow relief.
 * Right-hand rule: when looking AT a surface (`gaze = -outNormal`) with `vUp` pointing up,
 * viewer's right is ALWAYS `uRight = normalize(cross(vUp, outNormal))`!
 */
function addUsnHullNumber74(B, origin, outNormal, vUpDir, height, matMain, matShadow = null, italicSkew = 0.08) {
  const outN = norm3(outNormal);
  const vUp = norm3(sub3(vUpDir, scale3(outN, vUpDir[0] * outN[0] + vUpDir[1] * outN[1] + vUpDir[2] * outN[2])));
  // Viewer gaze = -outN; in right-handed XYZ, viewerRight = gaze x vUp = (-outN) x vUp = vUp x outN!
  const uRight = norm3(cross3(vUp, outN));

  const wDigit = height * 0.52;
  const stroke = height * 0.145;
  const gap    = height * 0.16;

  const evalPt = (u, v, lift) => {
    const uSkew = u + (v - height * 0.5) * italicSkew;
    return [
      origin[0] + uRight[0] * uSkew + vUp[0] * v + outN[0] * lift,
      origin[1] + uRight[1] * uSkew + vUp[1] * v + outN[1] * lift,
      origin[2] + uRight[2] * uSkew + vUp[2] * v + outN[2] * lift,
    ];
  };

  // (uRight x vUp) = (vUp x outN) x vUp = +outN!
  // So CCW quad in (u, v) order (u0,v0)->(u1,v0)->(u1,v1)->(u0,v1) ALWAYS has outward normal +outN!
  const emitQuadUV = (uvPts, lift, mat) => {
    const p = uvPts.map(([u, v]) => evalPt(u, v, lift));
    B.addQuad(p[0], p[1], p[2], p[3], mat);
  };

  const emitRect = (u0, v0, u1, v1, lift, mat) => {
    emitQuadUV([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], lift, mat);
  };

  const drawDigits = (du, dv, lift, mat) => {
    // Left Digit '7': u in [-wDigit - gap*0.5 .. -gap*0.5]
    const x7L = -wDigit - gap * 0.5 + du;
    const x7R = -gap * 0.5 + du;
    // Top horizontal bar of '7'
    emitRect(x7L, height - stroke + dv, x7R, height + dv, lift, mat);
    // Authentic USN downward left bevel serif on '7'
    emitRect(x7L, height * 0.73 + dv, x7L + stroke * 0.92, height - stroke + dv, lift, mat);
    // Bold diagonal leg of '7'
    emitQuadUV([
      [x7L + wDigit * 0.22, dv],
      [x7L + wDigit * 0.22 + stroke * 1.16, dv],
      [x7R, height - stroke + dv],
      [x7R - stroke * 1.16, height - stroke + dv],
    ], lift, mat);

    // Right Digit '4': u in [+gap*0.5 .. +gap*0.5 + wDigit]
    const x4L = gap * 0.5 + du;
    const x4R = gap * 0.5 + wDigit + du;
    const postU0 = x4R - stroke * 1.48;
    const postU1 = postU0 + stroke;
    const barV0  = height * 0.30 + dv;
    const barV1  = barV0 + stroke * 0.94;
    // Vertical main post of '4'
    emitRect(postU0, dv, postU1, height + dv, lift, mat);
    // Horizontal crossbar of '4'
    emitRect(x4L, barV0, x4R, barV1, lift, mat);
    // Diagonal closed USN ascender of '4'
    emitQuadUV([
      [x4L, barV1],
      [x4L + stroke * 1.12, barV1],
      [postU1, height + dv],
      [postU0, height + dv],
    ], lift, mat);
  };

  if (matShadow !== null) {
    drawDigits(stroke * 0.36, -stroke * 0.34, 0.024, matShadow);
  }
  drawDigits(0.0, 0.0, 0.054, matMain);
}

/*------------------------------------------------------------------------------------------------------------------------------------
  1. NEAR-SHIP SHADOWED & REFLECTIVE PACIFIC OCEAN SURFACE (`MAT_FLAG_OCEAN_WATER`)
------------------------------------------------------------------------------------------------------------------------------------*/
export function buildCarrierOceanSurface(mats) {
  const B = new CarrierBuilder();
  const xs = [-440, -240, -130, -75, -45, -28, -14, 0, 14, 28, 45, 75, 130, 240, 440];
  const zs = [-440, -260, -155, -112, -80, -40, 0, 40, 80, 112, 155, 260, 440];
  const y = CARRIER_OCEAN_Y;
  for (let iz = 0; iz + 1 < zs.length; iz++) {
    const z0 = zs[iz], z1 = zs[iz + 1];
    for (let ix = 0; ix + 1 < xs.length; ix++) {
      const x0 = xs[ix], x1 = xs[ix + 1];
      B.addQuad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], mats.oceanWater);
    }
  }
  return B.finish();
}

/*------------------------------------------------------------------------------------------------------------------------------------
  2. SMOOTH CAD-LOFTED CVN-74 WARSHIP HULL, CONCAVE HURRICANE BOW, GOLD ANCHORS, 3 HANGAR BAYS & 4 NIMITZ ELEVATORS
------------------------------------------------------------------------------------------------------------------------------------*/
export function buildCarrierWarshipHullSurface(mats) {
  const B = new CarrierBuilder();
  const C = StudioMaterialCode;

  const yKeel      = -16.8;
  const yBootBot   = -14.15;
  const yBootTop   = -12.35;
  const yLowerKnk  = -9.60;
  const yHangarSil = -7.35;
  const ySponKnk   = -2.15;
  const yGallery   = -1.30;
  const yDeckRim   = -0.02;

  // 48 longitudinal hull stations from concave stem throat (-98.5m) to stern transom (+102.0m)
  const N_STATIONS = 48;
  const stationZs = [];
  for (let i = 0; i < N_STATIONS; i++) {
    stationZs.push(lerp(-98.5, 102.0, i / (N_STATIONS - 1)));
  }

  function evalHullStation(z) {
    const wl = evalCarrierWaterlineHalfBeam(z);
    const portEnv = piecewiseLinear(z, PORT_SPONSON_ENVELOPE_KNOTS);
    const stbdEnv = piecewiseLinear(z, STARBOARD_SPONSON_ENVELOPE_KNOTS);
    // Concave clipper / Hurricane Bow flare factor (strong forward of z = -66m)
    const bowFlare = 1.0 - smoothstep(-98.5, -66.0, z);
    const sternCut = smoothstep(82.0, 102.0, z);

    const keelW = Math.max(0.28, wl * (0.82 - 0.35 * bowFlare - 0.18 * sternCut));
    const bootW = wl * (1.03 + 0.04 * bowFlare);
    const lowW  = wl * (1.07 + 0.16 * bowFlare);

    // At hangar sill (y = -7.35m), hull flares smoothly into bow cheeks forward, stays ~17.6m amidships!
    const portHang = lerp(-wl * 1.08, portEnv * 0.82, 0.18 + 0.72 * bowFlare);
    const stbdHang = lerp( wl * 1.08, stbdEnv * 0.82, 0.18 + 0.72 * bowFlare);

    // Stepped armored sponson knuckle (y = -2.15m) bridges hull out toward cantilevered flight deck!
    const portSpon = lerp(portHang, portEnv + 0.42, 0.86);
    const stbdSpon = lerp(stbdHang, stbdEnv - 0.42, 0.86);

    return {
      z,
      keelW,
      wl,
      bootW,
      lowW,
      portHang,
      stbdHang,
      portSpon,
      stbdSpon,
      portEnv,
      stbdEnv,
    };
  }

  const profs = stationZs.map(evalHullStation);

  // A. Smooth CAD-Lofted Submerged Red Anti-Fouling Hull + Black Boot-Topping + Lower Haze-Grey Freeboard (up to y = -7.35m)
  //    Continuous smooth vertex normals per material band -> zero vertical zebra striping!
  const portRedGrid = [[], []], stbdRedGrid = [[], []];
  const portBootGrid = [[], []], stbdBootGrid = [[], []];
  const portFreeGrid = [[], [], []], stbdFreeGrid = [[], [], []];

  for (const p of profs) {
    portRedGrid[0].push([-p.keelW, yKeel,    p.z]);
    portRedGrid[1].push([-p.wl,    yBootBot, p.z]);
    stbdRedGrid[0].push([ p.keelW, yKeel,    p.z]);
    stbdRedGrid[1].push([ p.wl,    yBootBot, p.z]);

    portBootGrid[0].push([-p.wl,    yBootBot, p.z]);
    portBootGrid[1].push([-p.bootW, yBootTop, p.z]);
    stbdBootGrid[0].push([ p.wl,    yBootBot, p.z]);
    stbdBootGrid[1].push([ p.bootW, yBootTop, p.z]);

    portFreeGrid[0].push([-p.bootW,  yBootTop,   p.z]);
    portFreeGrid[1].push([-p.lowW,   yLowerKnk,  p.z]);
    portFreeGrid[2].push([p.portHang, yHangarSil, p.z]);

    stbdFreeGrid[0].push([p.bootW,   yBootTop,   p.z]);
    stbdFreeGrid[1].push([p.lowW,    yLowerKnk,  p.z]);
    stbdFreeGrid[2].push([p.stbdHang, yHangarSil, p.z]);
  }
  // Check winding: row r increases +Y, col c increases +Z:
  // (p[r+1][c] - p[r][c]) = +Y, (p[r][c+1] - p[r][c]) = +Z;
  // Default (!flip): p00, p10(+Y), p11(+Y,+Z) -> (+Y) x (+Z) = +X (outward for Starboard, inward for Port)!
  B.addSmoothLoftGrid(stbdRedGrid,  C.CherryRedTool,  false);
  B.addSmoothLoftGrid(portRedGrid,  C.CherryRedTool,  true);
  B.addSmoothLoftGrid(stbdBootGrid, C.RubberMat,      false);
  B.addSmoothLoftGrid(portBootGrid, C.RubberMat,      true);
  B.addSmoothLoftGrid(stbdFreeGrid, mats.hazeGreyHull, false);
  B.addSmoothLoftGrid(portFreeGrid, mats.hazeGreyHull, true);

  // B. Upper Hangar-Band Freeboard & Cantilevered Sponson Blisters (y = -7.35m -> -2.15m -> -0.02m),
  //    cleanly cutting out the 3 Open Hangar Bay Portals!
  const inStbdHangar1 = (zm) => zm > -42.5 && zm < -28.5;
  const inStbdHangar2 = (zm) => zm >  24.5 && zm <  38.5;
  const inPortHangar3 = (zm) => zm >  33.5 && zm <  47.5;

  function addHullSegmentBand(zStart, zEnd, sideSign, matLower, matSoffit) {
    const segN = Math.max(2, Math.round((zEnd - zStart) / 3.2));
    const bandGrid = [[], []];
    const soffitGrid = [[], []];
    for (let k = 0; k <= segN; k++) {
      const z = lerp(zStart, zEnd, k / segN);
      const p = evalHullStation(z);
      const xHang = sideSign > 0 ? p.stbdHang : p.portHang;
      const xSpon = sideSign > 0 ? p.stbdSpon : p.portSpon;
      const xDeck = sideSign > 0 ? evalCarrierStarboardDeckX(z) : evalCarrierPortDeckX(z);
      bandGrid[0].push([xHang, yHangarSil, z]);
      bandGrid[1].push([xSpon, ySponKnk,   z]);
      soffitGrid[0].push([xSpon, ySponKnk, z]);
      soffitGrid[1].push([xDeck, yDeckRim, z]);
    }
    const flip = sideSign < 0;
    B.addSmoothLoftGrid(bandGrid,   matLower,  flip);
    B.addSmoothLoftGrid(soffitGrid, matSoffit, flip);
  }

  // Port Upper Hull Segments (from z = -98.5m stem throat aft, split around Open Port Hangar Bay #3 at z = 34..48m)
  addHullSegmentBand(-98.5, 34.0, -1, mats.hazeGreyHull, mats.hazeGreyHullAlt);
  addHullSegmentBand( 48.0, 101.0, -1, mats.hazeGreyHull, mats.hazeGreyHullAlt);

  // Starboard Upper Hull Segments (split around Open Starboard Hangar Bays #1 [-42.5..-28.5] & #2 [+24.5..+38.5])
  addHullSegmentBand(-98.5, -42.5, +1, mats.hazeGreyHull, mats.hazeGreyHullAlt);
  addHullSegmentBand(-28.5,  24.5, +1, mats.hazeGreyHull, mats.hazeGreyHullAlt);
  addHullSegmentBand( 38.5, 101.0, +1, mats.hazeGreyHull, mats.hazeGreyHullAlt);

  // C. Dramatic Raked Nimitz Concave Clipper / Hurricane Bow (-98.5m waterline throat -> -103.0m squared Hurricane Bow!)
  //    + Hydrodynamic Submerged Oxide-Red Bulbous Bow (-104.8m) + 3 Bullnose Mooring Chocks + Twin Gold USN Anchors!
  {
    const bowRows = 9, bowCols = 17;
    const bowGrid = [];
    const evalBowSurfacePt = (uf, vf) => {
      // vf: 0 = waterline boot-top (-12.35m, zStem = -98.5m) -> 1 = squared Hurricane Bow lip (-0.02m, zStem = -103.05m)
      const y = lerp(yBootTop, yDeckRim, vf);
      const zStem = lerp(-98.55, -103.04, Math.pow(vf, 0.78));
      const halfSpan = lerp(0.62, 11.82, Math.pow(vf, 0.74));
      const x = uf * halfSpan;
      // Sweeps gracefully back along the sides at z = -98.5m while forming the squared flat -103.0m bow nose at top!
      const sideSweepZ = lerp(0.0, 4.54, (1.0 - Math.pow(vf, 1.35))) * (uf * uf);
      return [x, y, zStem + sideSweepZ];
    };
    for (let r = 0; r < bowRows; r++) {
      const vf = r / (bowRows - 1);
      const row = [];
      for (let c = 0; c < bowCols; c++) {
        const uf = (c / (bowCols - 1)) * 2.0 - 1.0;
        row.push(evalBowSurfacePt(uf, vf));
      }
      bowGrid.push(row);
    }
    B.addSmoothLoftGrid(bowGrid, mats.hazeGreyHull, false);

    // Close side cheek triangles between raked Hurricane Bow overhang (-103..-98.5m) and station z = -98.5m!
    for (let r = 0; r + 1 < bowRows; r++) {
      const vf0 = r / (bowRows - 1), vf1 = (r + 1) / (bowRows - 1);
      const pL0 = evalBowSurfacePt(-1.0, vf0), pL1 = evalBowSurfacePt(-1.0, vf1);
      const pR0 = evalBowSurfacePt( 1.0, vf0), pR1 = evalBowSurfacePt( 1.0, vf1);
      const y0 = pL0[1], y1 = pL1[1];
      const st98 = evalHullStation(-98.5);
      const xPort98_0 = lerp(-st98.bootW, -12.3, vf0), xPort98_1 = lerp(-st98.bootW, -12.3, vf1);
      const xStbd98_0 = lerp( st98.bootW,  12.3, vf0), xStbd98_1 = lerp( st98.bootW,  12.3, vf1);
      B.addQuad([xPort98_0, y0, -98.5], pL0, pL1, [xPort98_1, y1, -98.5], mats.hazeGreyHull);
      B.addQuad(pR0, [xStbd98_0, y0, -98.5], [xStbd98_1, y1, -98.5], pR1, mats.hazeGreyHull);
    }

    // Lower knife-edge stem cap & hydrodynamic submerged oxide-red Bulbous Bow jutting forward to z = -104.8m!
    const p0 = profs[0];
    B.addQuad([-p0.keelW, yKeel, p0.z], [p0.keelW, yKeel, p0.z], [p0.wl, yBootBot, p0.z], [-p0.wl, yBootBot, p0.z], C.CherryRedTool);
    B.addQuad([-p0.wl, yBootBot, p0.z], [p0.wl, yBootBot, p0.z], [p0.bootW, yBootTop, p0.z], [-p0.bootW, yBootTop, p0.z], C.RubberMat);
    B.addSmoothEllipsoid(0.0, -14.85, -101.2, 2.35, 1.90, 5.4, 16, 10, C.CherryRedTool);

    // Hurricane Bow Vertical Squared Fascia Lip & Twin Catapult #1/#2 Bridle Horn Projections (`uss-john-c-stennis` photo!)
    B.addBox(-11.8, 11.8, -0.78, 0.02, -103.10, -102.85, mats.hazeGreyHull);
    for (const hornX of [-6.2, 6.2]) {
      B.addChamferedBox(hornX - 0.65, hornX + 0.65, -0.62, 0.06, -103.95, -102.85, 0.16, mats.hazeGreyDark, mats.nonSkidDeck);
    }

    // 3 Iconic Circular Bullnose Mooring Chocks / Fairlead Eyes centered on CVN-74's upper Hurricane Bow!
    for (const cx of [-2.35, 0.0, 2.35]) {
      const uf = cx / 10.6;
      const surf = evalBowSurfacePt(uf, 0.80);
      B.addOrientedBox([surf[0], surf[1], surf[2] - 0.06], [1, 0, 0], [0, 0.93, -0.36], [0, -0.36, -0.93], [0.46, 0.46, 0.12], mats.hazeGreyHullAlt);
      B.addOrientedBox([surf[0], surf[1], surf[2] - 0.12], [1, 0, 0], [0, 0.93, -0.36], [0, -0.36, -0.93], [0.25, 0.25, 0.10], C.RubberMat);
    }

    // D. Twin Recessed Bow Hawsepipe Bolsters & CVN-74 "Gold Anchor" USN Stockless Anchors Flush-Mounted on Concave Bow Cheeks!
    for (const side of [-1, +1]) {
      const uf = side * 0.64, vf = 0.62;
      const pMid = evalBowSurfacePt(uf, vf);
      const pDu  = evalBowSurfacePt(uf + 0.05, vf);
      const pDv  = evalBowSurfacePt(uf, vf + 0.05);
      const tU   = norm3(sub3(pDu, pMid));
      const tV   = norm3(sub3(pDv, pMid));
      // Outward bow normal: (+Y) x (+X) = -Z forward/outward!
      const wOut = norm3(cross3(tV, tU));
      const uHoriz = norm3(cross3([0, 1, 0], wOut));
      const vSlope = norm3(cross3(wOut, uHoriz));

      // Recessed dark cast-steel hawsepipe bolster
      B.addOrientedBox(add3(pMid, scale3(wOut, 0.06)), uHoriz, vSlope, wOut, [1.25, 1.48, 0.22], mats.hazeGreyDark);
      B.addOrientedBox(add3(pMid, scale3(wOut, 0.12)), uHoriz, vSlope, wOut, [0.72, 0.92, 0.24], C.RubberMat);

      // Gleaming Gold USN Stockless Anchor (KitTurnedBrass — USS John C. Stennis's famous Gold Anchors!)
      const cOff = add3(pMid, scale3(wOut, 0.36));
      B.addOrientedBox(cOff, uHoriz, vSlope, wOut, [0.24, 1.75, 0.22], C.KitTurnedBrass);
      const crown = add3(cOff, scale3(vSlope, -1.55));
      B.addOrientedBox(crown, uHoriz, vSlope, wOut, [1.48, 0.38, 0.30], C.KitTurnedBrass);
      for (const fSign of [-1, +1]) {
        const flukeC = add3(add3(crown, scale3(uHoriz, fSign * 1.05)), scale3(vSlope, 0.84));
        B.addOrientedBox(flukeC, uHoriz, vSlope, wOut, [0.28, 0.98, 0.24], C.KitTurnedBrass);
      }
    }
  }

  // E. 34 Deep Structural Under-Deck Sponson Cantilever Gusset Brackets (cast dramatic raking shadows along both sides!)
  for (let rz = -78.0; rz <= 88.0; rz += 5.2) {
    const pr = evalHullStation(rz);
    // Port cantilevered angled-deck & sponson web gusset
    if (!inPortHangar3(rz)) {
      const pDeck = evalCarrierPortDeckX(rz);
      if (pDeck < pr.portHang - 1.3) {
        B.addTri([pr.portHang, yHangarSil + 0.4, rz - 0.18], [pDeck + 0.45, yDeckRim - 0.35, rz - 0.18], [pr.portSpon, ySponKnk, rz - 0.18], mats.hazeGreyDark);
        B.addTri([pr.portHang, yHangarSil + 0.4, rz + 0.18], [pr.portSpon, ySponKnk, rz + 0.18], [pDeck + 0.45, yDeckRim - 0.35, rz + 0.18], mats.hazeGreyDark);
        B.addQuad([pr.portHang, yHangarSil + 0.4, rz - 0.18], [pr.portHang, yHangarSil + 0.4, rz + 0.18], [pDeck + 0.45, yDeckRim - 0.35, rz + 0.18], [pDeck + 0.45, yDeckRim - 0.35, rz - 0.18], mats.hazeGreyDark);
      }
    }
    // Starboard cantilevered sponson web gusset
    if (!inStbdHangar1(rz) && !inStbdHangar2(rz)) {
      const sDeck = evalCarrierStarboardDeckX(rz);
      if (sDeck > pr.stbdHang + 1.3) {
        B.addTri([pr.stbdHang, yHangarSil + 0.4, rz - 0.18], [pr.stbdSpon, ySponKnk, rz - 0.18], [sDeck - 0.45, yDeckRim - 0.35, rz - 0.18], mats.hazeGreyDark);
        B.addTri([pr.stbdHang, yHangarSil + 0.4, rz + 0.18], [sDeck - 0.45, yDeckRim - 0.35, rz + 0.18], [pr.stbdSpon, ySponKnk, rz + 0.18], mats.hazeGreyDark);
        B.addQuad([sDeck - 0.45, yDeckRim - 0.35, rz - 0.18], [sDeck - 0.45, yDeckRim - 0.35, rz + 0.18], [pr.stbdHang, yHangarSil + 0.4, rz + 0.18], [pr.stbdHang, yHangarSil + 0.4, rz - 0.18], mats.hazeGreyDark);
      }
    }
  }

  // F. 3 Deep Open Hangar Bays + 4 Authentic Nimitz Deck-Edge Aircraft Elevators (#1..#3 Starboard, #4 Port Aft)!
  function buildOpenHangarBay(z0, z1, sideSign) {
    const zm = 0.5 * (z0 + z1);
    const pr = evalHullStation(zm);
    const outerX = sideSign > 0 ? 19.2 : pr.portHang - 0.4;
    const innerX = outerX - sideSign * 8.6;
    const xMin = Math.min(innerX, outerX);
    const xMax = Math.max(innerX, outerX);

    // Non-skid Hangar Deck Floor, Rear Armored Division Bulkhead, Fore/Aft Portal Jambs & Overhead Ribbed Deck-Girder Ceiling
    B.addBox(xMin, xMax, yHangarSil - 0.40, yHangarSil, z0 - 1.6, z1 + 1.6, mats.nonSkidDeck);
    B.addBox(innerX - sideSign * 0.45, innerX, yHangarSil, -0.25, z0 - 1.6, z1 + 1.6, mats.hazeGreyHullAlt);
    B.addBox(xMin, xMax, yHangarSil, -0.05, z0 - 1.8, z0 - 0.4, mats.hazeGreyDark);
    B.addBox(xMin, xMax, yHangarSil, -0.05, z1 + 0.4, z1 + 1.8, mats.hazeGreyDark);
    B.addBox(xMin, xMax, -0.65, -0.05, z0 - 1.6, z1 + 1.6, mats.hazeGreyDark);

    // Overhead transverse steel hangar deck girders every 2.8m
    for (let gz = z0 + 1.2; gz <= z1 - 1.2; gz += 2.8) {
      B.addBox(xMin, xMax, -1.15, -0.65, gz - 0.18, gz + 0.18, mats.hazeGreyDark);
    }

    // Partially retracted Heavy Corrugated Sliding Hangar Bay Doors (fore & aft leaves)
    for (const [dz0, dz1] of [[z0 - 0.4, z0 + 2.2], [z1 - 2.2, z1 + 0.4]]) {
      B.addBox(outerX - sideSign * 0.48, outerX - sideSign * 0.08, yHangarSil, -0.68, dz0, dz1, mats.hazeGreyHull);
      B.addBox(outerX - sideSign * 0.52, outerX - sideSign * 0.04, yHangarSil + 0.02, yHangarSil + 0.35, dz0, dz1, C.SafetyYellow);
    }

    // Hangar threshold yellow safety stripe + interior red fire-suppression / shore-power stations along rear wall
    B.addBox(outerX - sideSign * 0.65, outerX - sideSign * 0.12, yHangarSil + 0.01, yHangarSil + 0.03, z0 + 2.2, z1 - 2.2, C.SafetyYellow);
    for (const eqZ of [z0 + 3.6, zm, z1 - 3.6]) {
      B.addBox(innerX + sideSign * 0.05, innerX + sideSign * 0.75, yHangarSil, yHangarSil + 1.85, eqZ - 0.65, eqZ + 0.65, C.CherryRedTool);
    }
  }

  function buildNimitzDeckEdgeElevator(z0, z1, sideSign, elevY, innerX, outerX) {
    const xMin = Math.min(innerX, outerX);
    const xMax = Math.max(innerX, outerX);
    const zm   = 0.5 * (z0 + z1);

    // Trapezoidal Nimitz steel box-girder elevator platform (`0.68m` structural depth)
    B.addChamferedBox(xMin, xMax, elevY - 0.68, elevY, z0, z1, 0.85, mats.hazeGreyDark, mats.nonSkidDeck);

    // Alternating Safety-Yellow & Matte-Black hazard comb striping along all 3 exposed ocean edges!
    const combSegs = 12;
    for (let s = 0; s < combSegs; s++) {
      const sz0 = lerp(z0 + 0.85, z1 - 0.85, s / combSegs);
      const sz1 = lerp(z0 + 0.85, z1 - 0.85, (s + 1) / combSegs);
      const cMat = (s & 1) === 0 ? C.SafetyYellow : C.RubberMat;
      B.addBox(outerX - sideSign * 0.42, outerX + sideSign * 0.02, elevY - 0.69, elevY + 0.02, sz0, sz1, cMat);
    }
    for (const ez of [z0, z1]) {
      const dirZ = ez === z0 ? 1 : -1;
      for (let s = 0; s < 6; s++) {
        const sx0 = lerp(innerX + sideSign * 0.4, outerX - sideSign * 0.85, s / 6);
        const sx1 = lerp(innerX + sideSign * 0.4, outerX - sideSign * 0.85, (s + 1) / 6);
        const cMat = (s & 1) === 0 ? C.SafetyYellow : C.RubberMat;
        B.addBox(Math.min(sx0, sx1), Math.max(sx0, sx1), elevY - 0.69, elevY + 0.02,
          Math.min(ez, ez + dirZ * 0.38), Math.max(ez, ez + dirZ * 0.38), cMat);
      }
    }

    // Hull-Anchored Diagonal Steel Space-Frame Support Trusses (anchored into actual hull station wall, NEVER into open water!)
    for (const tz of [z0 + 1.8, zm - 2.2, zm + 2.2, z1 - 1.8]) {
      const st = evalHullStation(tz);
      const hullWallX = sideSign > 0 ? st.stbdHang - 0.25 : st.portHang + 0.25;
      const sponWallX = sideSign > 0 ? st.stbdSpon - 0.25 : st.portSpon + 0.25;
      const lowAnchorY = elevY < -3.0 ? (yLowerKnk - 1.2) : (yHangarSil - 0.6);
      const midAnchorX = elevY < -3.0 ? hullWallX : sponWallX;
      const midAnchorY = elevY < -3.0 ? (elevY - 2.1) : (ySponKnk - 0.6);
      addStrut3D(B, [hullWallX, lowAnchorY, tz], [outerX - sideSign * 0.95, elevY - 0.62, tz], 0.22, mats.hazeGreyDark);
      addStrut3D(B, [midAnchorX, midAnchorY, tz], [0.5 * (hullWallX + outerX), elevY - 0.62, tz], 0.17, mats.hazeGreyDark);
    }
    if (elevY < -0.5) {
      // Twin vertical I-beam elevator guide tracks & hoist cables up to flight deck cutout
      for (const gz of [z0 + 0.55, z1 - 0.55]) {
        B.addBox(innerX - sideSign * 0.32, innerX + sideSign * 0.18, yHangarSil - 0.8, -0.04, gz - 0.24, gz + 0.24, mats.hazeGreyDark);
        addStrut3D(B, [innerX + sideSign * 0.32, elevY, gz], [innerX + sideSign * 0.32, -0.05, gz], 0.055, C.ChromeMetal);
      }
    }
  }

  // Open Hangar Bays #1, #2 (Starboard) & #3 (Port)
  buildOpenHangarBay(-42.5, -28.5, +1);
  buildOpenHangarBay( 24.5,  38.5, +1);
  buildOpenHangarBay( 33.5,  47.5, -1);

  // 4 Authentic Nimitz Aircraft Elevators:
  buildNimitzDeckEdgeElevator(-42.6, -28.4, +1, -7.35,  19.0,  28.8); // #1 Starboard Fwd (lowered to Hangar Deck in Cutout #1!)
  buildNimitzDeckEdgeElevator(-24.6, -11.4, +1, -0.01,  26.6,  30.0); // #2 Starboard Mid (locked flush with Flight Deck!)
  buildNimitzDeckEdgeElevator( 24.4,  38.6, +1, -3.85,  19.0,  28.8); // #3 Starboard Aft (mid-hoist in Cutout #2!)
  buildNimitzDeckEdgeElevator( 54.2,  68.8, -1, -0.01, -17.0, -25.4); // #4 Port Aft (locked flush with Flight Deck!)

  // G. Squared Stern Fantail Transom, Recessed Boat/Mooring Gallery & Forward-Verified "74" (z = +101.0 .. +102.0m)
  {
    const pSt = profs[profs.length - 1];
    B.addQuad([pSt.keelW, yKeel, pSt.z], [-pSt.keelW, yKeel, pSt.z], [-pSt.wl, yBootBot, pSt.z], [pSt.wl, yBootBot, pSt.z], C.CherryRedTool);
    B.addQuad([pSt.wl, yBootBot, pSt.z], [-pSt.wl, yBootBot, pSt.z], [-pSt.bootW, yBootTop, pSt.z], [pSt.bootW, yBootTop, pSt.z], C.RubberMat);
    B.addQuad([pSt.bootW, yBootTop, pSt.z], [-pSt.bootW, yBootTop, pSt.z], [pSt.portHang, yHangarSil, pSt.z], [pSt.stbdHang, yHangarSil, pSt.z], mats.hazeGreyHull);

    // Recessed stern fantail mooring / aircraft-engine test gallery (y = -7.35 .. -1.85m)
    B.addBox(-11.8, 11.8, -7.35, -6.95, 97.4, 102.0, mats.nonSkidDeck);
    B.addBox(-12.0, 12.0, -7.35, -1.75, 97.0, 97.45, mats.hazeGreyDark);
    B.addBox(-12.6, -10.8, -7.35, -0.02, 99.6, 102.0, mats.hazeGreyHull);
    B.addBox( 10.8,  12.6, -7.35, -0.02, 99.6, 102.0, mats.hazeGreyHull);
    B.addBox(-12.6,  12.6, -1.85, -0.02, 99.6, 101.2, mats.hazeGreyHull);
    for (const mx of [-7.2, -2.4, 2.4, 7.2]) {
      B.addBox(mx - 0.32, mx + 0.32, -7.0, -1.85, 100.2, 101.0, mats.hazeGreyDark);
    }
    // Stern Transom USN "74" (outNormal = [0, 0, +1], vUp = [0, 1, 0] -> uRight = [+1, 0, 0], reads "74" from astern!)
    addUsnHullNumber74(B, [0.0, -4.55, 102.02], [0, 0, 1], [0, 1, 0], 2.15, C.TrackPaintWhite, C.RubberMat, 0.04);
  }

  return B.finish();
}

/*------------------------------------------------------------------------------------------------------------------------------------
  3. PIECEWISE-LINEAR NIMITZ FLIGHT DECK, FULL NAVAL MARKINGS, 9-TURN GP CIRCUIT, CHEVRON ISLANDS, KERBS & PIT LANE
------------------------------------------------------------------------------------------------------------------------------------*/
export function buildCarrierDeckAndTrackSurface(mats) {
  const B = new CarrierBuilder();
  const C = StudioMaterialCode;

  // A. Crisp Piecewise-Linear Nimitz Flight Deck Planform (exact union of all port & starboard station Z-knots!)
  const deckZsSet = new Set([-103.0, 101.0]);
  for (const [z] of PORT_DECK_KNOTS) deckZsSet.add(z);
  for (const [z] of STARBOARD_DECK_KNOTS) deckZsSet.add(z);
  for (let z = -100.0; z <= 98.0; z += 4.0) deckZsSet.add(z);
  const deckZs = Array.from(deckZsSet).sort((a, b) => a - b);

  const xStrips = 8;
  for (let i = 0; i + 1 < deckZs.length; i++) {
    const z0 = deckZs[i], z1 = deckZs[i + 1];
    if (z1 - z0 < 1e-4) continue;
    const pL0 = evalCarrierPortDeckX(z0), pR0 = evalCarrierStarboardDeckX(z0);
    const pL1 = evalCarrierPortDeckX(z1), pR1 = evalCarrierStarboardDeckX(z1);

    for (let sx = 0; sx < xStrips; sx++) {
      const f0 = sx / xStrips, f1 = (sx + 1) / xStrips;
      const x00 = lerp(pL0, pR0, f0), x10 = lerp(pL0, pR0, f1);
      const x01 = lerp(pL1, pR0 * 0 + pR1, f0), x11 = lerp(pL1, pR1, f1);
      const deckMat = (sx & 1) === 0 ? mats.nonSkidDeck : mats.nonSkidDeckAlt;
      B.addQuad([x00, 0.0, z0], [x01, 0.0, z1], [x11, 0.0, z1], [x10, 0.0, z0], deckMat);
    }

    // Perimeter flight-deck steel coaming fascia + alternating yellow/red naval deck-edge foul stripe
    const edgeMat = (i & 1) === 0 ? C.SafetyYellow : C.CherryRedTool;
    B.addQuad([pL0, 0.004, z0], [pL1, 0.004, z1], [pL1 + 0.38, 0.004, z1], [pL0 + 0.38, 0.004, z0], edgeMat);
    B.addQuad([pR0 - 0.38, 0.004, z0], [pR1 - 0.38, 0.004, z1], [pR1, 0.004, z1], [pR0, 0.004, z0], edgeMat);

    const dL = Math.hypot(pL1 - pL0, z1 - z0);
    if (dL > 0.05) {
      B.addQuad([pL0, -0.34, z0], [pL1, -0.34, z1], [pL1, 0.04, z1], [pL0, 0.04, z0], mats.hazeGreyDark);
    }
    const dR = Math.hypot(pR1 - pR0, z1 - z0);
    if (dR > 0.05) {
      B.addQuad([pR1, -0.34, z1], [pR0, -0.34, z0], [pR0, 0.04, z0], [pR1, 0.04, z1], mats.hazeGreyDark);
    }
  }
  // Forward & Aft Flight-Deck End Coaming Strips
  B.addBox(-11.8, 11.8, -0.38, 0.05, -103.08, -102.92, mats.hazeGreyDark);
  B.addBox(-12.6, 12.6, -0.38, 0.05,  100.92,  101.08, mats.hazeGreyDark);
  for (let s = 0; s < 16; s++) {
    const x0 = lerp(-11.8, 11.8, s / 16), x1 = lerp(-11.8, 11.8, (s + 1) / 16);
    const m = (s & 1) === 0 ? C.SafetyYellow : C.CherryRedTool;
    B.addQuad([x0, 0.005, -103.0], [x0, 0.005, -102.55], [x1, 0.005, -102.55], [x1, 0.005, -103.0], m);
  }
  for (let s = 0; s < 16; s++) {
    const x0 = lerp(-12.6, 12.6, s / 16), x1 = lerp(-12.6, 12.6, (s + 1) / 16);
    const m = (s & 1) === 0 ? C.SafetyYellow : C.TrackPaintWhite;
    B.addQuad([x0, 0.005, 100.55], [x0, 0.005, 101.0], [x1, 0.005, 101.0], [x1, 0.005, 100.55], m);
  }

  // B. Giant US Navy Bow Flight-Deck Numeral "74" (z in [-102.2 .. -95.0m], 100% clear ahead of Bow TecPro Barrier!)
  //    outNormal = [0, +1, 0], vUp = [0, 0, -1] (top of digits toward bow -Z) -> uRight = [+1, 0, 0] (+X)!
  addUsnHullNumber74(B, [0.0, -0.032, -95.0], [0, 1, 0], [0, 0, -1], 7.0, C.TrackPaintWhite, C.RubberMat, 0.0);

  // C. Authentic Nimitz 9.2-Deg Angled Landing Runway Markings (100% inside Port Angled Deck!), Foul Lines, 4 Catapults & 4 JBDs!
  {
    // Angled Runway Axis: Stern Touchdown [-4.2, +96.5] -> Port Angled Overhang Exit [-21.8, -40.5] (stays >=2.6m inside deck edge!)
    const rX0 = -4.2, rZ0 = 96.5;
    const rX1 = -21.8, rZ1 = -40.5;
    const rDx = rX1 - rX0, rDz = rZ1 - rZ0;
    const rLen = Math.hypot(rDx, rDz);
    const rNx = -rDz / rLen, rNz = rDx / rLen;
    const rHalfW = 5.1;

    const emitRunwayLine = (latOff, width, segs, matFn) => {
      for (let s = 0; s < segs; s++) {
        const m = matFn(s);
        if (m === null) continue;
        const f0 = s / segs, f1 = (s + 1) / segs;
        const ax = lerp(rX0, rX1, f0) + rNx * latOff;
        const az = lerp(rZ0, rZ1, f0) + rNz * latOff;
        const bx = lerp(rX0, rX1, f1) + rNx * latOff;
        const bz = lerp(rZ0, rZ1, f1) + rNz * latOff;
        const hw = 0.5 * width;
        B.addQuad(
          [ax - rNx * hw, 0.006, az - rNz * hw],
          [ax + rNx * hw, 0.006, az + rNz * hw],
          [bx + rNx * hw, 0.006, bz + rNz * hw],
          [bx - rNx * hw, 0.006, bz - rNz * hw],
          m
        );
      }
    };

    // Bold Twin Solid White Angled Landing Runway Edge Stripes + Alternating Yellow/White Centerline!
    emitRunwayLine(-rHalfW, 0.46, 26, () => C.TrackPaintWhite);
    emitRunwayLine( rHalfW, 0.46, 26, () => C.TrackPaintWhite);
    emitRunwayLine(0.0, 0.52, 34, (s) => ((s % 2) === 0 ? C.SafetyYellow : C.TrackPaintWhite));

    // Stern Runway Threshold Piano-Key Bars (z = 94.2 .. 96.8m)
    for (let k = -3; k <= 3; k++) {
      if (k === 0) continue;
      const lat = k * 1.15;
      const bx0 = rX0 + rNx * lat, bz0 = rZ0 + rNz * lat;
      const bx1 = bx0 + (rDx / rLen) * 2.6, bz1 = bz0 + (rDz / rLen) * 2.6;
      B.addQuad([bx0 - rNx * 0.22, 0.006, bz0 - rNz * 0.22], [bx0 + rNx * 0.22, 0.006, bz0 + rNz * 0.22],
                [bx1 + rNx * 0.22, 0.006, bz1 + rNz * 0.22], [bx1 - rNx * 0.22, 0.006, bz1 - rNz * 0.22], C.TrackPaintWhite);
    }

    // Red-and-Yellow Striped Flight-Deck Foul Line along Starboard Apron (+0.6m outside right runway edge / Island apron)
    for (let s = 0; s < 56; s++) {
      const z0 = lerp(-62.0, 82.0, s / 56), z1 = lerp(-62.0, 82.0, (s + 1) / 56);
      const fx = 12.15;
      const fMat = (s & 1) === 0 ? C.SafetyYellow : C.CherryRedTool;
      B.addQuad([fx, 0.006, z0], [fx, 0.006, z1], [fx + 0.34, 0.006, z1], [fx + 0.34, 0.006, z0], fMat);
    }
  }

  // 4 Authentic Steam Catapult Tracks (Cat 1 Port Bow, Cat 2 Stbd Bow, Cat 3 & Cat 4 Angled Waist) + 4 Flush Multi-Panel JBDs!
  const catapultSpecs = [
    { x0: -5.6,  z0: -20.0, x1: -6.2,  z1: -102.6, jbdZ: -16.2 }, // Catapult #1 (Port Bow)
    { x0: 10.4,  z0: -26.0, x1:  6.2,  z1: -102.6, jbdZ: -22.2 }, // Catapult #2 (Starboard Bow)
    { x0: -14.2, z0:  32.0, x1: -27.2, z1:  -43.5, jbdZ:  35.8 }, // Catapult #3 (Inner Waist)
    { x0: -18.8, z0:  42.0, x1: -30.2, z1:  -38.5, jbdZ:  45.8 }, // Catapult #4 (Outer Port Sponson)
  ];
  for (const cat of catapultSpecs) {
    const dx = cat.x1 - cat.x0, dz = cat.z1 - cat.z0;
    const len = Math.hypot(dx, dz);
    const nx = -dz / len, nz = dx / len;
    const hw = 0.18;
    // Note: cat goes +Z -> -Z, so nx = +X; (+X) x (-Z) = +Y!
    B.addQuad(
      [cat.x0 - nx * hw, 0.005, cat.z0 - nz * hw],
      [cat.x0 + nx * hw, 0.005, cat.z0 + nz * hw],
      [cat.x1 + nx * hw, 0.005, cat.z1 + nz * hw],
      [cat.x1 - nx * hw, 0.005, cat.z1 - nz * hw],
      C.KitBrushedSteel
    );
    // Multi-panel flush lowered Jet Blast Deflector (JBD) deck assembly with yellow/black hazard frame
    const jx = cat.x0, jz = cat.jbdZ;
    B.addBox(jx - 2.65, jx + 2.65, 0.001, 0.006, jz - 1.85, jz + 1.85, C.SafetyYellow);
    B.addBox(jx - 2.42, jx + 2.42, 0.002, 0.008, jz - 1.62, jz + 1.62, mats.hazeGreyDark);
    for (let p = 0; p < 4; p++) {
      const px0 = lerp(jx - 2.28, jx + 2.28, p / 4) + 0.06;
      const px1 = lerp(jx - 2.28, jx + 2.28, (p + 1) / 4) - 0.06;
      B.addBox(px0, px1, 0.003, 0.010, jz - 1.48, jz + 1.48, mats.hazeGreyHullAlt);
    }
  }

  // Dashed Yellow/Black Deck-Top Hazard Borders around Flush Elevators #2 & #4 and Cutout Notches #1 & #3
  const elevOutlines = [
    { x0: 26.8, x1: 29.9, z0: -24.5, z1: -11.5 }, // Flush Elevator #2
    { x0: -25.3, x1: -17.2, z0: 54.3, z1: 68.7 }, // Flush Elevator #4
  ];
  for (const el of elevOutlines) {
    for (let s = 0; s < 14; s++) {
      const zA = lerp(el.z0, el.z1, s / 14), zB = lerp(el.z0, el.z1, (s + 1) / 14);
      const m = (s & 1) === 0 ? C.SafetyYellow : C.RubberMat;
      const seamX = el.x0 > 0 ? el.x0 : el.x1;
      B.addQuad([seamX - 0.22, 0.006, zA], [seamX - 0.22, 0.006, zB], [seamX + 0.22, 0.006, zB], [seamX + 0.22, 0.006, zA], m);
    }
  }

  // 8 Arresting-Gear Deck Sheave Housings on the Aft Recovery Deck (cross-deck wires retracted flush for motorsport!)
  for (const az of [50.0, 58.0, 66.0, 74.0]) {
    B.addChamferedBox(-16.6, -15.5, 0.0, 0.22, az - 0.45, az + 0.45, 0.08, C.SafetyYellow, mats.hazeGreyDark);
    B.addChamferedBox(  1.2,   2.3, 0.0, 0.22, az - 0.45, az + 0.45, 0.08, C.SafetyYellow, mats.hazeGreyDark);
  }

  // D. 3 Painted Red-and-White FIA Chevron Infield Hairpin Divider Islands (BMW M4 Ultimate Racetrack signature detail!)
  function addChevronHairpinIsland(cx, zStart, zEnd, halfW0, halfW1) {
    const steps = Math.max(6, Math.round(Math.abs(zEnd - zStart) / 1.85));
    // Dark tarmac base pad + raised yellow/red apex nose bollards at both tips
    for (let s = 0; s < steps; s++) {
      const f0 = s / steps, f1 = (s + 1) / steps;
      const z0 = lerp(zStart, zEnd, f0), z1 = lerp(zStart, zEnd, f1);
      const w0 = lerp(halfW0, halfW1, Math.sin(f0 * Math.PI) * 0.45 + 0.55);
      const w1 = lerp(halfW0, halfW1, Math.sin(f1 * Math.PI) * 0.45 + 0.55);
      const chevZ0 = z0 + 0.75, chevZ1 = z1 + 0.75;
      const mChev = (s & 1) === 0 ? C.CherryRedTool : C.TrackPaintWhite;
      // Left & right angled V-chevron wings
      B.addQuad([cx - w0, 0.009, z0], [cx - w1, 0.009, z1], [cx, 0.009, chevZ1], [cx, 0.009, chevZ0], mChev);
      B.addQuad([cx, 0.009, chevZ0], [cx, 0.009, chevZ1], [cx + w1, 0.009, z1], [cx + w0, 0.009, z0], mChev);
      // White perimeter curb stripe
      B.addQuad([cx - w0 - 0.18, 0.010, z0], [cx - w1 - 0.18, 0.010, z1], [cx - w1, 0.010, z1], [cx - w0, 0.010, z0], C.TrackPaintWhite);
      B.addQuad([cx + w0, 0.010, z0], [cx + w1, 0.010, z1], [cx + w1 + 0.18, 0.010, z1], [cx + w0 + 0.18, 0.010, z0], C.TrackPaintWhite);
    }
    B.addSmoothCylinderY(cx, zStart, 0.36, 0.30, 0.0, 0.58, 12, C.KitAnodizedBlue);
    B.addSmoothCylinderY(cx, zEnd,   0.36, 0.30, 0.0, 0.58, 12, C.KitAnodizedBlue);
  }
  // 1) Hurricane Bow Hairpin Center Chevron Island (between Main Straight braking zone & Turn 2 exit!)
  addChevronHairpinIsland(0.25, -80.5, -56.0, 0.85, 1.45);
  // 2) Angled-Waist Switchback Chevron Island (inside Turn 3 -> Turn 4 hairpin!)
  addChevronHairpinIsland(-13.8, -32.5, -18.5, 0.75, 1.35);
  // 3) Stern Fantail Hairpin Center Chevron Island (inside Turn 8-9 Fantail hairpin!)
  addChevronHairpinIsland(-0.65, 68.0, 81.0, 0.75, 1.25);

  // E. Closed 9-Turn ~388m FIA Carrier GP Circuit (`sampleClosedCarrierTrack`, 8.2m Track Width)
  const track = sampleClosedCarrierTrack(380);
  const pts = track.points;
  const N = pts.length;
  const halfW   = 4.10; // 8.20m FIA technical circuit ribbon
  const lineW   = 0.24;
  const yAsph   = 0.014;
  const yGroove = 0.017;
  const yLine   = 0.020;

  for (let i = 0; i < N; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % N];

    const aL = [a.x - a.rx * halfW, yAsph, a.z - a.rz * halfW];
    const aR = [a.x + a.rx * halfW, yAsph, a.z + a.rz * halfW];
    const bL = [b.x - b.rx * halfW, yAsph, b.z - b.rz * halfW];
    const bR = [b.x + b.rx * halfW, yAsph, b.z + b.rz * halfW];

    // Beveled asphalt edge skirt down to non-skid flight deck
    B.addQuad(
      [a.x - a.rx * (halfW + 0.32), 0.004, a.z - a.rz * (halfW + 0.32)],
      [b.x - b.rx * (halfW + 0.32), 0.004, b.z - b.rz * (halfW + 0.32)],
      bL, aL, mats.hazeGreyDark
    );
    B.addQuad(
      aR, bR,
      [b.x + b.rx * (halfW + 0.32), 0.004, b.z + b.rz * (halfW + 0.32)],
      [a.x + a.rx * (halfW + 0.32), 0.004, a.z + a.rz * (halfW + 0.32)],
      mats.hazeGreyDark
    );

    // Primary 8.2m FIA grip tarmac
    B.addQuad(aL, bL, bR, aR, mats.trackAsphalt);

    // Dynamic dark rubbered-in racing line groove (hugs inside apexes smoothly)
    const shiftA = clamp(a.curvature * 52.0, -2.30, 2.30);
    const shiftB = clamp(b.curvature * 52.0, -2.30, 2.30);
    const gHW = 1.55;
    B.addQuad(
      [a.x + a.rx * (shiftA - gHW), yGroove, a.z + a.rz * (shiftA - gHW)],
      [b.x + b.rx * (shiftB - gHW), yGroove, b.z + b.rz * (shiftB - gHW)],
      [b.x + b.rx * (shiftB + gHW), yGroove, b.z + b.rz * (shiftB + gHW)],
      [a.x + a.rx * (shiftA + gHW), yGroove, a.z + a.rz * (shiftA + gHW)],
      mats.rubberGroove
    );

    // Continuous crisp white FIA track-limit lines
    const edgeIn = halfW - 0.38;
    B.addQuad(
      [a.x - a.rx * (edgeIn + lineW), yLine, a.z - a.rz * (edgeIn + lineW)],
      [b.x - a.rx * 0 - b.rx * (edgeIn + lineW), yLine, b.z - b.rz * (edgeIn + lineW)],
      [b.x - b.rx * edgeIn, yLine, b.z - b.rz * edgeIn],
      [a.x - a.rx * edgeIn, yLine, a.z - a.rz * edgeIn],
      C.TrackPaintWhite
    );
    B.addQuad(
      [a.x + a.rx * edgeIn, yLine, a.z + a.rz * edgeIn],
      [b.x + b.rx * edgeIn, yLine, b.z + b.rz * edgeIn],
      [b.x + b.rx * (edgeIn + lineW), yLine, b.z + b.rz * (edgeIn + lineW)],
      [a.x + a.rx * (edgeIn + lineW), yLine, a.z + a.rz * (edgeIn + lineW)],
      C.TrackPaintWhite
    );

    // Dashed centerline sector guide
    if ((i % 8) < 3) {
      const cw = 0.08;
      B.addQuad(
        [a.x - a.rx * cw, yLine, a.z - a.rz * cw],
        [b.x - b.rx * cw, yLine, b.z - b.rz * cw],
        [b.x + b.rx * cw, yLine, b.z + b.rz * cw],
        [a.x + a.rx * cw, yLine, a.z + a.rz * cw],
        C.TrackPaintWhite
      );
    }

    // 3D Raised Beveled Red-and-White FIA Serrated Rumble Kerbs + Green Synthetic FIA Astroturf on all 9 corners!
    const kerbMat = (i & 1) === 0 ? C.CherryRedTool : C.TrackPaintWhite;
    const addKerbSegment = (sideSign) => {
      const kIn  = halfW - 0.14;
      const kMid = halfW + 0.38;
      const kOut = halfW + 0.86;
      const kH   = 0.072;
      const pA0 = [a.x + a.rx * sideSign * kIn,  yAsph,    a.z + a.rz * sideSign * kIn];
      const pB0 = [b.x + b.rx * sideSign * kIn,  yAsph,    b.z + b.rz * sideSign * kIn];
      const pA1 = [a.x + a.rx * sideSign * kMid, kH,       a.z + a.rz * sideSign * kMid];
      const pB1 = [b.x + b.rx * sideSign * kMid, kH,       b.z + b.rz * sideSign * kMid];
      const pA2 = [a.x + a.rx * sideSign * kOut, kH * 0.68, a.z + a.rz * sideSign * kOut];
      const pB2 = [b.x + b.rx * sideSign * kOut, kH * 0.68, b.z + b.rz * sideSign * kOut];
      const pA3 = [a.x + a.rx * sideSign * (kOut + 0.12), 0.006, a.z + a.rz * sideSign * (kOut + 0.12)];
      const pB3 = [b.x + b.rx * sideSign * (kOut + 0.12), 0.006, b.z + b.rz * sideSign * (kOut + 0.12)];
      const pA4 = [a.x + a.rx * sideSign * (kOut + 0.68), 0.008, a.z + a.rz * sideSign * (kOut + 0.68)];
      const pB4 = [b.x + b.rx * sideSign * (kOut + 0.68), 0.008, b.z + b.rz * sideSign * (kOut + 0.68)];
      if (sideSign > 0) {
        B.addQuad(pA0, pB0, pB1, pA1, kerbMat);
        B.addQuad(pA1, pB1, pB2, pA2, kerbMat);
        B.addQuad(pA2, pB2, pB3, pA3, mats.hazeGreyDark);
        B.addQuad(pA3, pB3, pB4, pA4, C.TrackGrass);
      } else {
        B.addQuad(pB0, pA0, pA1, pB1, kerbMat);
        B.addQuad(pB1, pA1, pA2, pB2, kerbMat);
        B.addQuad(pB2, pA2, pA3, pB3, mats.hazeGreyDark);
        B.addQuad(pB3, pA3, pA4, pB4, C.TrackGrass);
      }
    };

    if (a.curvature < -0.019) addKerbSegment(-1);
    if (a.curvature >  0.019) addKerbSegment(+1);
    if (a.z < -68.0 && a.x < -3.0 && a.curvature < -0.005) addKerbSegment(+1);
    if (a.z > 62.0 && a.x > 3.5) addKerbSegment(+1);
  }

  // F. Checkered Start / Finish Line (z = +8.0m across Main Straight x in [3.4 .. 11.0m]) + 6 Staggered FIA Grid Boxes!
  const sfZ = 8.0;
  for (let r = 0; r < 2; r++) {
    const cz0 = sfZ + r * 0.50, cz1 = cz0 + 0.50;
    for (let c = 0; c < 16; c++) {
      const cx0 = lerp(3.45, 10.95, c / 16), cx1 = lerp(3.45, 10.95, (c + 1) / 16);
      const tileMat = ((r + c) & 1) === 0 ? C.TrackPaintWhite : C.RubberMat;
      B.addQuad([cx0, 0.023, cz0], [cx0, 0.023, cz1], [cx1, 0.023, cz1], [cx1, 0.023, cz0], tileMat);
    }
  }
  for (let g = 0; g < 6; g++) {
    const gx = (g & 1) === 0 ? 8.85 : 5.55;
    const gz = 13.8 + g * 4.4;
    const hw = 1.18, bw = 0.14;
    B.addQuad([gx - hw, 0.023, gz - 2.35], [gx - hw, 0.023, gz - 2.35 + bw], [gx + hw, 0.023, gz - 2.35 + bw], [gx + hw, 0.023, gz - 2.35], C.TrackPaintWhite);
    B.addQuad([gx - hw, 0.023, gz - 2.35], [gx - hw, 0.023, gz - 0.75], [gx - hw + bw, 0.023, gz - 0.75], [gx - hw + bw, 0.023, gz - 2.35], C.TrackPaintWhite);
    B.addQuad([gx + hw - bw, 0.023, gz - 2.35], [gx + hw - bw, 0.023, gz - 0.75], [gx + hw, 0.023, gz - 0.75], [gx + hw, 0.023, gz - 2.35], C.TrackPaintWhite);
  }

  // G. 150m / 100m / 50m FIA Braking Zone Boards & Painted Tarmac Braking Chevrons
  for (const bm of [{ z: -34.0, bars: 3 }, { z: -50.0, bars: 2 }, { z: -66.0, bars: 1 }]) {
    const bx = 12.35;
    B.addBox(bx - 0.08, bx + 0.08, 0.0, 1.38, bm.z - 0.55, bm.z + 0.55, C.TrackGrass);
    B.addBox(bx - 0.10, bx - 0.07, 0.22, 1.28, bm.z - 0.48, bm.z + 0.48, C.TrackPaintWhite);
    for (let k = 0; k < bm.bars; k++) {
      const vy = 0.34 + k * 0.28;
      B.addBox(bx - 0.11, bx - 0.08, vy, vy + 0.12, bm.z - 0.38, bm.z + 0.38, C.RubberMat);
    }
    B.addQuad([5.5, 0.022, bm.z - 0.6], [7.2, 0.022, bm.z - 1.5], [7.2, 0.022, bm.z - 1.1], [5.5, 0.022, bm.z - 0.2], C.TrackPaintWhite);
    B.addQuad([7.2, 0.022, bm.z - 1.5], [8.9, 0.022, bm.z - 0.6], [8.9, 0.022, bm.z - 0.2], [7.2, 0.022, bm.z - 1.1], C.TrackPaintWhite);
  }

  // H. Segmented TecPro Energy-Absorbing Safety Barriers (Bow Cliff, Port Angled-Deck Cliff, LSO Sponson & Stern Fantail)
  function addTecProRun(pathPts, altBlue = false) {
    for (let s = 0; s + 1 < pathPts.length; s++) {
      const [x0, z0] = pathPts[s], [x1, z1] = pathPts[s + 1];
      const dx = x1 - x0, dz = z1 - z0;
      const segLen = Math.hypot(dx, dz);
      const blocks = Math.max(2, Math.round(segLen / 1.45));
      const nx = -dz / segLen, nz = dx / segLen;
      const hw = 0.44, bh = 0.92;
      for (let b = 0; b < blocks; b++) {
        const ax = lerp(x0, x1, b / blocks), az = lerp(z0, z1, b / blocks);
        const bx = lerp(x0, x1, (b + 1) / blocks), bz = lerp(z0, z1, (b + 1) / blocks);
        const mBlock = (b & 1) === 0 ? (altBlue ? C.KitAnodizedBlue : C.CherryRedTool) : C.TrackPaintWhite;
        // Ensure outward normal check: b-a = T, n = (-dz, dx); (b-a) x (+Y) = (dx,0,dz) x (0,1,0) = (-dz, 0, dx) = +n!
        // So +n side outward normal is [ax+n,0]->[bx+n,0]->[bx+n,bh]->[ax+n,bh] -> T x (+Y) = +n!
        const p00 = [ax - nx * hw, 0.0, az - nz * hw], p01 = [ax + nx * hw, 0.0, az + nz * hw];
        const p10 = [bx - nx * hw, 0.0, bz - nz * hw], p11 = [bx + nx * hw, 0.0, bz + nz * hw];
        const t00 = [ax - nx * (hw * 0.85), bh, az - nz * (hw * 0.85)];
        const t01 = [ax + nx * (hw * 0.85), bh, az + nz * (hw * 0.85)];
        const t10 = [bx - nx * (hw * 0.85), bh, bz - nz * (hw * 0.85)];
        const t11 = [bx + nx * (hw * 0.85), bh, bz + nz * (hw * 0.85)];
        B.addQuad(p10, p00, t00, t10, mBlock); // -n face
        B.addQuad(p01, p11, t11, t01, mBlock); // +n face
        B.addQuad(t00, t01, t11, t10, mBlock); // +Y top face
        B.addQuad(
          [bx - nx * (hw + 0.02), bh * 0.45, bz - nz * (hw + 0.02)],
          [ax - nx * (hw + 0.02), bh * 0.45, az - nz * (hw + 0.02)],
          [ax - nx * (hw + 0.02), bh * 0.58, az - nz * (hw + 0.02)],
          [bx - nx * (hw + 0.02), bh * 0.58, bz - nz * (hw + 0.02)],
          C.RubberMat
        );
      }
    }
  }
  addTecProRun([[11.6, -81.5], [7.2, -92.4], [0.5, -93.9], [-6.8, -91.8], [-11.4, -81.5]], false);
  addTecProRun([[-24.5, -46.5], [-29.2, -38.5], [-28.2, -21.0]], true);
  addTecProRun([[-21.8, 12.0], [-20.8, 25.0], [-18.5, 36.0]], true);
  addTecProRun([[-12.2, 84.5], [-6.2, 94.2], [2.4, 94.8], [10.4, 86.5]], false);

  // I. Starboard Island FIA Pit & Telemetry Lane (x in [13.2 .. 19.8m], z in [-26 .. +26m]) + Concrete Pit Wall!
  B.addQuad([12.8, 0.011, -28.0], [12.8, 0.011, 28.0], [19.9, 0.011, 28.0], [19.9, 0.011, -28.0], mats.trackAsphalt);
  B.addQuad([13.15, 0.019, -28.0], [13.15, 0.019, 28.0], [13.42, 0.019, 28.0], [13.42, 0.019, -28.0], C.SafetyYellow);
  B.addQuad([19.55, 0.019, -24.0], [19.55, 0.019, 24.0], [19.80, 0.019, 24.0], [19.80, 0.019, -24.0], C.SafetyYellow);
  // Pit Entry & Exit Blend Lanes
  B.addQuad([11.3, 0.012, 42.0], [13.1, 0.012, 28.0], [17.8, 0.012, 28.0], [11.3, 0.012, 50.0], mats.trackAsphalt);
  B.addQuad([13.1, 0.012, -28.0], [11.3, 0.012, -46.0], [11.3, 0.012, -38.0], [17.8, 0.012, -28.0], mats.trackAsphalt);
  for (const pz of [-12.0, 2.0, 16.0]) {
    B.addQuad([14.6, 0.020, pz - 3.3], [14.6, 0.020, pz - 3.1], [19.2, 0.020, pz - 3.1], [19.2, 0.020, pz - 3.3], C.TrackPaintWhite);
    B.addQuad([14.6, 0.020, pz + 3.1], [14.6, 0.020, pz + 3.3], [19.2, 0.020, pz + 3.3], [19.2, 0.020, pz + 3.1], C.TrackPaintWhite);
    B.addQuad([14.6, 0.020, pz - 3.3], [14.6, 0.020, pz + 3.3], [14.8, 0.020, pz + 3.3], [14.8, 0.020, pz - 3.3], C.TrackPaintWhite);
    B.addQuad([15.8, 0.021, pz - 2.2], [15.8, 0.021, pz - 1.8], [18.2, 0.021, pz - 1.8], [18.2, 0.021, pz - 2.2], C.CherryRedTool);
  }
  // 3D Concrete FIA Pit Wall (x = 12.35 .. 12.95m, z = -25 .. +25m)
  for (let s = 0; s < 20; s++) {
    const wz0 = lerp(-25.0, 25.0, s / 20), wz1 = lerp(-25.0, 25.0, (s + 1) / 20);
    const wallMat = (s & 1) === 0 ? C.ConcreteGarage : C.KitAnodizedBlue;
    B.addBox(12.35, 12.95, 0.0, 0.96, wz0, wz1, C.ConcreteGarage);
    B.addBox(12.30, 13.00, 0.96, 1.08, wz0, wz1, wallMat);
  }

  return B.finish();
}

/*------------------------------------------------------------------------------------------------------------------------------------
  4. PHOTO-ACCURATE CVN-74 ISLAND, SEPARATE AFT AN/SPS-49 RADAR TOWER, 4 CIWS/RAM SPONSONS, CATWALKS & START GANTRY
------------------------------------------------------------------------------------------------------------------------------------*/
export function buildCarrierIslandAndRiggingSurface(mats) {
  const M = new CarrierBuilder(); // Macro CAD island, radar tower, radomes, CIWS & catwalks (included in Surfel GI)
  const F = new CarrierBuilder(); // Fine mullions, lattice topmast, parabolic dish ribs, handrails, gantry & drift marks
  const E = new CarrierBuilder(); // Emissive floodbars, hangar strips, bridge consoles, IFLOLS & beacons
  const C = StudioMaterialCode;

  /*----------------------------------------------------------------------------------------------------------------------------------
    A. 7-MASS SCULPTED CVN-74 ISLAND SUPERSTRUCTURE (x in [20.4 .. 26.8m], z in [-10.0 .. +11.8m])
       + SEPARATE FREESTANDING AFT RADAR PYLON TOWER (z in [+14.0 .. +19.2m])
  ----------------------------------------------------------------------------------------------------------------------------------*/
  // 1) Slender Chamfered Armored Base Island Deckhouse (Levels 01-04: y = 0.0 .. 8.8m, 6.2m wide x 21.6m long!)
  M.addChamferedBox(20.4, 26.6, 0.0, 8.8, -9.6, 11.8, 0.65, mats.hazeGreyHull, mats.hazeGreyDark);
  // Sculpted forward armored prow wedge (-11.2 -> -9.2m)
  M.addChamferedBox(21.1, 25.9, 0.0, 8.3, -11.2, -9.0, 0.85, mats.hazeGreyHullAlt, mats.hazeGreyDark);
  // Safety-yellow flight-deck base kickplate + 14 vertical structural bulkhead stiffener ribs along lower level!
  M.addBox(20.30, 20.42, 0.0, 0.30, -9.2, 11.4, C.SafetyYellow);
  for (let rz = -8.4; rz <= 10.8; rz += 1.6) {
    M.addBox(20.28, 20.42, 0.30, 2.45, rz - 0.07, rz + 0.07, mats.hazeGreyDark);
    M.addBox(26.58, 26.72, 0.30, 2.45, rz - 0.07, rz + 0.07, mats.hazeGreyDark);
  }
  // Flight-deck personnel airlock blisters & watertight hatches + fore/aft ventilation louver banks (clear of "74"!)
  for (const dz of [-6.2, 2.2, 9.2]) {
    M.addChamferedBox(19.95, 20.45, 0.15, 2.25, dz - 0.68, dz + 0.68, 0.14, mats.hazeGreyDark);
    M.addBox(19.90, 19.97, 0.42, 1.92, dz - 0.36, dz + 0.36, mats.hazeGreyHullAlt);
  }
  for (const lz of [-6.8, 8.8]) {
    M.addBox(20.32, 20.42, 4.2, 5.8, lz - 1.25, lz + 1.25, C.RubberMat);
    M.addBox(26.58, 26.68, 4.2, 5.8, lz - 1.25, lz + 1.25, C.RubberMat);
  }

  // Forward-Reading Giant US Navy Stencil "74" on Clean Unobstructed Port (-X) & Starboard (+X) Upper Island Panels!
  //   Port (-X): outNormal = [-1, 0, 0], vUp = [0, 1, 0] -> uRight = [0, 0, +1] ('7' fwd, '4' aft — reads "74" from track!)
  //   Stbd (+X): outNormal = [+1, 0, 0], vUp = [0, 1, 0] -> uRight = [0, 0, -1] ('7' aft, '4' fwd — reads "74" from ocean!)
  addUsnHullNumber74(M, [20.40, 3.65, 0.8], [-1, 0, 0], [0, 1, 0], 4.55, mats.islandNumeralWhite, C.RubberMat, 0.09);
  addUsnHullNumber74(M, [26.60, 3.65, 0.8], [ 1, 0, 0], [0, 1, 0], 4.55, mats.islandNumeralWhite, C.RubberMat, 0.09);

  // Twin Hooded Floodlight Bars directly above the Port & Starboard "74" Numerals
  M.addBox(19.65, 20.42, 8.52, 8.82, -2.8, 4.6, mats.hazeGreyDark);
  E.addQuad([19.72, 8.50, -2.6], [19.72, 8.50, 4.4], [20.15, 8.50, 4.4], [20.15, 8.50, -2.6], mats.floodEmissive);
  M.addBox(26.58, 27.35, 8.52, 8.82, -2.8, 4.6, mats.hazeGreyDark);
  E.addQuad([26.85, 8.50, -2.6], [27.28, 8.50, -2.6], [27.28, 8.50, 4.4], [26.85, 8.50, 4.4], mats.floodEmissive);

  // Forward Island Bomb & Ordinance Handling Crane Jib (authentic Nimitz island detail at [-10.8m, x=20.2m]!)
  M.addSmoothCylinderY(20.0, -10.4, 0.34, 0.28, 0.0, 5.4, 10, mats.hazeGreyDark);
  addStrut3D(F, [20.0, 5.1, -10.4], [17.6, 7.2, -14.8], 0.11, mats.hazeGreyHull);
  addStrut3D(F, [20.0, 5.35, -10.4], [17.7, 7.15, -14.6], 0.04, C.ChromeMetal);

  // 2) Helper for Faceted Multi-Mullion 15-Deg Outward-Slanted Naval Bridge / Pri-Fly Ribbons (matches CVN-74 bow photo!)
  function buildFacetedBridgeHouse(x0, x1, z0, z1, yBot, yTop, flare, prowDepth, zMullions, xMullions) {
    const ySill = lerp(yBot, yTop, 0.40);
    // Faceted 6-point forward-prowed footprint: [portAft, portMid, portProw, stbdProw, stbdMid, stbdAft]
    const zMid = z0 + prowDepth;
    const xIn  = 0.16 * (x1 - x0);
    const baseRing = [
      [x0,        z1],
      [x0,        zMid],
      [x0 + xIn,  z0],
      [x1 - xIn,  z0],
      [x1,        zMid],
      [x1,        z1],
    ];
    const cx = 0.5 * (x0 + x1), cz = 0.5 * (z0 + z1);
    const expandRing = (amt) => baseRing.map(([px, pz]) => {
      const dx = px - cx, dz = pz - cz;
      const sx = dx >= 0 ? amt : -amt;
      const sz = dz >= 0 ? amt * 0.4 : -amt;
      return [px + sx, pz + sz];
    });
    const topRing  = expandRing(flare);
    const roofRing = expandRing(flare + 0.34);

    // Lower solid armored bulwark + slanted marine glass ribbon + deep sun-visor eyebrow roof!
    for (let i = 0; i < 6; i++) {
      const n = (i + 1) % 6;
      const [ax, az] = baseRing[i], [bx, bz] = baseRing[n];
      const [tax, taz] = topRing[i], [tbx, tbz] = topRing[n];
      const [rax, raz] = roofRing[i], [rbx, rbz] = roofRing[n];
      // BaseRing goes portAft(z1)->portMid->portProw(z0)->stbdProw(z0)->stbdMid->stbdAft(z1) (clockwise around +Y!):
      // So [bx,ly,bz] -> [ax,ly,az] -> [ax,hy,az] -> [bx,hy,bz] points OUTWARD!
      M.addQuad([bx, yBot, bz], [ax, yBot, az], [ax, ySill, az], [bx, ySill, bz], mats.hazeGreyHull);
      const isAftWall = (i === 5);
      const glassMat = isAftWall ? mats.hazeGreyHullAlt : C.VehicleGlass;
      M.addQuad([bx, ySill, bz], [ax, ySill, az], [tax, yTop, taz], [tbx, yTop, tbz], glassMat);
    }
    // Crisp slanted steel window mullions & sill/header trim bars:
    for (let i = 0; i < 5; i++) {
      const n = i + 1;
      const [ax, az] = baseRing[i], [bx, bz] = baseRing[n];
      const [tax, taz] = topRing[i], [tbx, tbz] = topRing[n];
      const panes = (i === 2) ? xMullions : ((i === 1 || i === 3) ? 4 : zMullions);
      for (let k = 0; k <= panes; k++) {
        const f = k / panes;
        addStrut3D(F,
          [lerp(ax, bx, f), ySill, lerp(az, bz, f)],
          [lerp(tax, tbx, f), yTop, lerp(taz, tbz, f)],
          0.048, mats.hazeGreyDark
        );
      }
      // Window sill & header trim bars
      addStrut3D(F, [ax, ySill, az], [bx, ySill, bz], 0.055, mats.hazeGreyDark);
      addStrut3D(F, [tax, yTop, taz], [tbx, yTop, tbz], 0.065, mats.hazeGreyDark);
    }
    for (let i = 0; i < 6; i++) {
      const n = (i + 1) % 6;
      const [rax, raz] = roofRing[i], [rbx, rbz] = roofRing[n];
      M.addQuad([rbx, yTop, rbz], [rax, yTop, raz], [rax, yTop + 0.34, raz], [rbx, yTop + 0.34, rbz], mats.hazeGreyDark);
      M.addTri([cx, yTop + 0.34, cz], [rbx, yTop + 0.34, rbz], [rax, yTop + 0.34, raz], mats.nonSkidDeck);
      M.addTri([cx, yBot, cz], [rax, yBot, raz], [rbx, yBot, rbz], mats.hazeGreyDark);
    }
    // Interior glowing bridge radar / tactical plot consoles visible through slanted glass!
    E.addBox(x0 + 1.0, x1 - 1.0, ySill + 0.08, ySill + 0.42, z0 + 1.1, z1 - 1.4, mats.priFlyConsoleGlow);
  }

  // Mid-Island Operations House (05-06 Level: y = 8.8 .. 10.8m)
  M.addChamferedBox(20.5, 26.5, 8.8, 10.8, -10.4, 11.2, 0.55, mats.hazeGreyHullAlt, mats.hazeGreyDark);

  // Level 07 Flag Bridge (y = 10.8 .. 13.4m) & Wider Level 08 Navigation Bridge (y = 13.74 .. 16.5m) — twin CVN-74 bridge ribbons!
  buildFacetedBridgeHouse(20.1, 26.9, -11.6, 5.2, 10.8,  13.4, 0.42, 2.2, 7, 6);
  buildFacetedBridgeHouse(19.6, 27.4, -12.2, 4.6, 13.74, 16.5, 0.48, 2.4, 7, 7);

  // Port & Starboard Open Bridge-Wing Lookout Pelorus Tubs (jutting out at y = 13.74m, z = -9.6m!)
  for (const [wx, side] of [[18.55, -1], [28.45, +1]]) {
    M.addChamferedBox(wx - 0.85, wx + 0.85, 13.5, 14.75, -10.4, -7.8, 0.28, mats.hazeGreyHull, mats.nonSkidDeck);
    M.addSmoothCylinderY(wx + side * 0.25, -9.1, 0.14, 0.18, 13.75, 15.15, 8, C.KitTurnedBrass); // Brass pelorus stand!
  }

  // 3) Cantilevered Port-Side PRI-FLY (Primary Flight Control / Air-Boss Glasshouse, x = 18.0 .. 20.6m, z = +1.2 .. +9.8m)
  buildFacetedBridgeHouse(18.1, 21.2, 1.0, 9.8, 11.4, 14.2, 0.44, 1.4, 8, 3);
  // Vulture's Row Open Observation Gallery directly above Pri-Fly (y = 14.55m)
  addOctagonalPlatformWithRailing(M, F, 19.6, 5.4, 1.45, 4.1, 14.65, 0.22, mats.nonSkidDeck, mats.hazeGreyDark, mats.hazeGreyHull, "aft");

  // 4) Upper Radar & Signal Roof House (09-10 Level: y = 16.84 .. 19.6m) + Aft Auxiliary Stack Uptake
  M.addChamferedBox(20.8, 26.2, 16.84, 19.6, -7.8, 9.6, 0.55, mats.hazeGreyHull, mats.nonSkidDeck);
  M.addChamferedBox(21.4, 25.6, 10.8,  17.4,  6.2, 11.4, 0.45, mats.hazeGreyHullAlt, C.RubberMat);

  // Exterior Island Walkways, Guardrails & Aft Companionway Ladders (cleanly framing "74" below at y=2.55m & above at y=8.85m!)
  for (const [wy, wz0, wz1] of [[2.55, -9.4, 11.4], [8.85, -10.6, 11.0]]) {
    M.addBox(19.35, 20.42, wy - 0.16, wy, wz0, wz1, mats.nonSkidDeck);
    addStrut3D(F, [19.42, wy + 0.98, wz0 + 0.1], [19.42, wy + 0.98, wz1 - 0.1], 0.032, mats.hazeGreyHull);
    addStrut3D(F, [19.42, wy + 0.48, wz0 + 0.1], [19.42, wy + 0.48, wz1 - 0.1], 0.024, mats.hazeGreyHull);
    for (let sz = wz0 + 0.4; sz <= wz1 - 0.4; sz += 2.6) {
      addStrut3D(F, [19.42, wy, sz], [19.42, wy + 1.00, sz], 0.028, mats.hazeGreyDark);
    }
  }
  // Aft-corner companionway stairs (kept aft of z = +5.2m so "74" is 100% unobstructed!)
  addStrut3D(F, [19.85, 0.0, 11.4],  [19.85, 2.55, 8.4], 0.11, mats.hazeGreyDark);
  addStrut3D(F, [19.85, 2.55, 11.2], [19.85, 8.85, 5.8], 0.11, mats.hazeGreyDark);

  // 5) Solid 3D Angled AN/SPS-48E Planar Phased-Array Radar on Forward Roof Pedestal (0.68m thick — ZERO Z-FIGHTING!)
  M.addSmoothCylinderY(23.5, -5.2, 1.05, 0.88, 19.6, 21.6, 12, mats.hazeGreyDark);
  addOctagonalPlatformWithRailing(M, F, 23.5, -5.2, 2.05, 2.05, 21.6, 0.20, mats.nonSkidDeck, mats.hazeGreyDark, mats.hazeGreyHull);
  {
    // Tilted 18-deg backward planar radar housing (solid 0.68m deep steel cabinet + proud 0.08m dark phased-array aperture!)
    const rCenter = [23.5, 23.95, -5.2];
    const uR = [0.92, 0.0, 0.39];
    const wOut = norm3([-0.39 * 0.95, 0.31, 0.92 * 0.95]);
    const vUpR = norm3(cross3(wOut, uR));
    M.addOrientedBox(rCenter, uR, vUpR, wOut, [2.15, 2.05, 0.34], mats.hazeGreyHull, mats.hazeGreyDark);
    M.addOrientedBox(add3(rCenter, scale3(wOut, 0.38)), uR, vUpR, wOut, [1.92, 1.82, 0.05], C.PelicanCase, mats.hazeGreyDark);
  }

  // 6) Tapered Octagonal Plated Main Mast (y = 19.6 .. 32.8m) + Lattice Topmast + Wide Crosstree Yardarms + Top AN/SPQ-9B Radome!
  const mCx = 23.5, mCz = 0.8;
  // Sturdy Nimitz tapered octagonal steel lower mast trunk (exact silhouette from CVN-74 bow photo & 1/350 CAD model!)
  M.addSmoothCylinderY(mCx, mCz, 1.48, 0.82, 19.6, 32.8, 8, mats.hazeGreyHull);
  // 3 Cantilevered Octagonal Mast Sensor Platforms (y = 24.4m, 28.8m, 33.0m) with handrails!
  addOctagonalPlatformWithRailing(M, F, mCx, mCz - 0.6, 2.45, 2.65, 24.4, 0.22, mats.nonSkidDeck, mats.hazeGreyDark, mats.hazeGreyHull);
  addOctagonalPlatformWithRailing(M, F, mCx, mCz - 0.3, 2.85, 2.25, 28.8, 0.22, mats.nonSkidDeck, mats.hazeGreyDark, mats.hazeGreyHull);
  addOctagonalPlatformWithRailing(M, F, mCx, mCz,       2.15, 2.15, 33.0, 0.22, mats.nonSkidDeck, mats.hazeGreyDark, mats.hazeGreyHull);

  // Upper X-braced 4-chord topmast (y = 33.0 .. 39.2m) + Spherical White AN/SPQ-9B Radome + TACAN Crown (`uss-john-c-stennis`!)
  for (let lv = 0; lv < 4; lv++) {
    const t0 = lv / 4, t1 = (lv + 1) / 4;
    const y0 = lerp(33.0, 38.6, t0), y1 = lerp(33.0, 38.6, t1);
    const w0 = lerp(0.76, 0.36, t0), w1 = lerp(0.76, 0.36, t1);
    const c0 = [[mCx - w0, y0, mCz - w0], [mCx + w0, y0, mCz - w0], [mCx + w0, y0, mCz + w0], [mCx - w0, y0, mCz + w0]];
    const c1 = [[mCx - w1, y1, mCz - w1], [mCx + w1, y1, mCz - w1], [mCx + w1, y1, mCz + w1], [mCx - w1, y1, mCz + w1]];
    for (let s = 0; s < 4; s++) {
      const n = (s + 1) & 3;
      addStrut3D(F, c0[s], c1[s], 0.075, mats.hazeGreyHull);
      addStrut3D(F, c1[s], c1[n], 0.055, mats.hazeGreyDark);
      addStrut3D(F, c0[s], c1[n], 0.042, mats.hazeGreyDark);
      addStrut3D(F, c0[n], c1[s], 0.042, mats.hazeGreyDark);
    }
  }
  M.addSmoothCylinderY(mCx, mCz, 0.65, 0.55, 38.6, 39.3, 12, mats.hazeGreyDark);
  M.addSmoothEllipsoid(mCx, 40.55, mCz, 1.38, 1.42, 1.38, 16, 12, C.KitPowderWhite); // Iconic top white spherical radome!
  addStrut3D(F, [mCx, 41.9, mCz], [mCx, 44.2, mCz], 0.055, C.ChromeMetal); // Lightning / TACAN spire

  // Wide Trussed Signal Yardarms (Lower Crosstree y = 28.9m, Upper Crosstree y = 36.8m) + Dipole Arrays + US Battle Ensign!
  for (const [yy, span] of [[28.9, 7.2], [36.8, 5.4]]) {
    addStrut3D(F, [mCx - span, yy, mCz], [mCx + span, yy, mCz], 0.095, mats.hazeGreyHull);
    addStrut3D(F, [mCx - span * 0.65, yy - 1.2, mCz], [mCx - span * 0.92, yy, mCz], 0.055, mats.hazeGreyDark);
    addStrut3D(F, [mCx + span * 0.65, yy - 1.2, mCz], [mCx + span * 0.92, yy, mCz], 0.055, mats.hazeGreyDark);
    for (const dx of [-span * 0.88, -span * 0.55, span * 0.55, span * 0.88]) {
      addStrut3D(F, [mCx + dx, yy, mCz], [mCx + dx, yy + 1.45, mCz], 0.028, C.ChromeMetal);
    }
  }
  // AN/SPS-67 Surface-Search Slotted Bar Radar on forward mast platform (y = 25.2m)
  M.addBox(mCx - 2.1, mCx + 2.1, 25.1, 25.55, mCz - 2.45, mCz - 2.05, C.KitPowderWhite);
  // Crisp Waving US Flag / Naval Ensign flying from the upper port yardarm halyard (seen in USS John C. Stennis photo!)
  {
    const fx = mCx - 3.6, fy = 35.2, fz0 = mCz + 0.15;
    addStrut3D(F, [fx, 36.8, mCz], [fx, 28.9, mCz + 0.4], 0.018, C.ChromeMetal);
    for (let s = 0; s < 5; s++) {
      const zA = fz0 + s * 0.46, zB = zA + 0.46;
      const wA = Math.sin(s * 0.9) * 0.14, wB = Math.sin((s + 1) * 0.9) * 0.14;
      const stripeMat = (s < 2) ? C.KitAnodizedBlue : ((s & 1) === 0 ? C.CherryRedTool : C.TrackPaintWhite);
      F.addQuad([fx + wA, fy - 1.25, zA], [fx + wB, fy - 1.25, zB], [fx + wB, fy, zB], [fx + wA, fy, zA], stripeMat);
      F.addQuad([fx + wB, fy - 1.25, zB], [fx + wA, fy - 1.25, zA], [fx + wA, fy, zA], [fx + wB, fy, zB], stripeMat);
    }
  }
  // Red Masthead Obstruction Beacons
  E.addBox(mCx - 0.16, mCx + 0.16, 44.2, 44.55, mCz - 0.16, mCz + 0.16, mats.redBeaconGlow);
  E.addBox(mCx - 7.3,  mCx - 7.05, 29.05, 29.32, mCz - 0.14, mCz + 0.14, mats.redBeaconGlow);
  E.addBox(mCx + 7.05, mCx + 7.3,  29.05, 29.32, mCz - 0.14, mCz + 0.14, mats.redBeaconGlow);

  // 7) SEPARATE FREESTANDING AFT NIMITZ RADAR LATTICE/PYLON TOWER (`z = +14.0 .. +18.8m`, `y = 0 .. 22.8m`) + AN/SPS-49 DISH!
  //    Lower armored equipment deckhouse (`y = 0..6.4m`) + tapered 4-leg open X-braced steel lattice pylon + central waveguide core!
  M.addChamferedBox(21.5, 25.5, 0.0, 6.4, 14.0, 18.8, 0.50, mats.hazeGreyHull, mats.nonSkidDeck);
  M.addBox(22.4, 24.6, 4.8, 6.4, 11.6, 14.2, mats.hazeGreyHullAlt); // Enclosed bridge to main island
  M.addSmoothCylinderY(23.5, 16.4, 0.92, 0.68, 6.4, 17.0, 8, mats.hazeGreyHullAlt); // Central octagonal waveguide trunk
  for (let lv = 0; lv < 4; lv++) {
    const t0 = lv / 4, t1 = (lv + 1) / 4;
    const y0 = lerp(6.4, 16.8, t0), y1 = lerp(6.4, 16.8, t1);
    const wx0 = lerp(1.75, 1.20, t0), wx1 = lerp(1.75, 1.20, t1);
    const wz0 = lerp(2.05, 1.35, t0), wz1 = lerp(2.05, 1.35, t1);
    const c0 = [[23.5 - wx0, y0, 16.4 - wz0], [23.5 + wx0, y0, 16.4 - wz0], [23.5 + wx0, y0, 16.4 + wz0], [23.5 - wx0, y0, 16.4 + wz0]];
    const c1 = [[23.5 - wx1, y1, 16.4 - wz1], [23.5 + wx1, y1, 16.4 - wz1], [23.5 + wx1, y1, 16.4 + wz1], [23.5 - wx1, y1, 16.4 + wz1]];
    for (let s = 0; s < 4; s++) {
      const n = (s + 1) & 3;
      addStrut3D(M, c0[s], c1[s], 0.14, mats.hazeGreyHull); // Heavy corner steel leg
      addStrut3D(F, c1[s], c1[n], 0.085, mats.hazeGreyDark);
      addStrut3D(F, c0[s], c1[n], 0.065, mats.hazeGreyDark);
      addStrut3D(F, c0[n], c1[s], 0.065, mats.hazeGreyDark);
    }
  }
  // Cantilevered Staggered Side Radome Platforms + Diagonal Support Brackets (Port y = 10.8m, Starboard y = 13.4m)
  addOctagonalPlatformWithRailing(M, F, 19.8, 16.4, 1.55, 1.55, 10.8, 0.22, mats.nonSkidDeck, mats.hazeGreyDark, mats.hazeGreyHull);
  addStrut3D(M, [22.1, 8.4, 16.4], [19.6, 10.6, 16.4], 0.16, mats.hazeGreyDark);
  M.addSmoothEllipsoid(19.8, 12.15, 16.4, 1.22, 1.22, 1.22, 14, 10, C.KitPowderWhite);
  addOctagonalPlatformWithRailing(M, F, 27.1, 16.4, 1.55, 1.55, 13.4, 0.22, mats.nonSkidDeck, mats.hazeGreyDark, mats.hazeGreyHull);
  addStrut3D(M, [24.9, 10.8, 16.4], [27.3, 13.2, 16.4], 0.16, mats.hazeGreyDark);
  M.addSmoothEllipsoid(27.1, 14.8, 16.4, 1.28, 1.28, 1.28, 14, 10, C.KitPowderWhite);
  // Top Octagonal Railed Gallery (y = 17.0m) + Curved Parabolic AN/SPS-49 Long-Range Air-Search Dish (`5.4m` wide) + Feed-Horn!
  addOctagonalPlatformWithRailing(M, F, 23.5, 16.4, 2.85, 2.85, 17.0, 0.26, mats.nonSkidDeck, mats.hazeGreyDark, mats.hazeGreyHull);
  M.addSmoothCylinderY(23.5, 16.4, 0.85, 0.72, 17.0, 18.9, 12, mats.hazeGreyDark);
  {
    // Curved 7-panel parabolic AN/SPS-49 dish (solid 0.28m thick segments so front & back never z-fight!) + 3-strut feed boom
    const dCx = 23.5, dCy = 20.8, dCz = 16.4;
    for (let s = -3; s <= 2; s++) {
      const a0 = (s / 3.2) * 0.62, a1 = ((s + 1) / 3.2) * 0.62;
      const x0 = dCx + Math.sin(a0) * 2.85, z0 = dCz - (1.0 - Math.cos(a0)) * 2.1;
      const x1 = dCx + Math.sin(a1) * 2.85, z1 = dCz - (1.0 - Math.cos(a1)) * 2.1;
      const midX = 0.5 * (x0 + x1), midZ = 0.5 * (z0 + z1);
      const uSeg = norm3([x1 - x0, 0.0, z1 - z0]);
      const wSeg = norm3([-(z1 - z0), 0.16, x1 - x0]);
      const vSeg = norm3(cross3(wSeg, uSeg));
      M.addOrientedBox([midX, dCy, midZ], uSeg, vSeg, wSeg, [0.46, 1.38, 0.14], C.KitSatinAluminium, mats.hazeGreyDark);
    }
    const hornPt = [dCx, dCy + 0.15, dCz - 2.35];
    addStrut3D(F, [dCx - 2.1, dCy - 0.9, dCz - 0.3], hornPt, 0.055, mats.hazeGreyHull);
    addStrut3D(F, [dCx + 2.1, dCy - 0.9, dCz - 0.3], hornPt, 0.055, mats.hazeGreyHull);
    addStrut3D(F, [dCx,       dCy + 1.25, dCz - 0.1], hornPt, 0.055, mats.hazeGreyHull);
    M.addBox(hornPt[0] - 0.28, hornPt[0] + 0.28, hornPt[1] - 0.22, hornPt[1] + 0.22, hornPt[2] - 0.35, hornPt[2] + 0.15, mats.hazeGreyDark);
  }

  // Additional Spherical White AN/WSC-6 SATCOM Radomes around Main Island Sponsons
  for (const [sx, sy, sz, sr] of [
    [18.8, 18.4, -7.8, 1.25], // Fwd Port Roof Radome
    [28.1, 12.2, -4.8, 1.45], // Fwd Starboard Ocean-Side Radome
    [28.0, 17.8,  7.4, 1.32], // Aft Starboard Roof Radome
  ]) {
    M.addBox(Math.min(sx, 23.5), Math.max(sx, 23.5), sy - sr - 0.45, sy - sr - 0.12, sz - 0.45, sz + 0.45, mats.hazeGreyDark);
    M.addSmoothCylinderY(sx, sz, sr * 0.46, sr * 0.38, sy - sr - 0.35, sy - sr * 0.55, 10, mats.hazeGreyDark);
    M.addSmoothEllipsoid(sx, sy, sz, sr, sr, sr, 14, 10, C.KitPowderWhite);
  }

  /*----------------------------------------------------------------------------------------------------------------------------------
    B. PERIMETER CATWALKS, GUARDRAILS, SAFETY-NET OUTRIGGERS, 68 MK-6 LIFE-RAFT CAPSULES, 4 CIWS/RAM SPONSONS & HF WHIPS
  ----------------------------------------------------------------------------------------------------------------------------------*/
  const catSegs = 46;
  for (let i = 0; i < catSegs; i++) {
    const z0 = lerp(-98.0, 96.0, i / catSegs);
    const z1 = lerp(-98.0, 96.0, (i + 1) / catSegs);
    const zm = 0.5 * (z0 + z1);
    const pL0 = evalCarrierPortDeckX(z0), pL1 = evalCarrierPortDeckX(z1);
    const pR0 = evalCarrierStarboardDeckX(z0), pR1 = evalCarrierStarboardDeckX(z1);

    const skipPort = zm > 53.5 && zm < 69.5; // Flush Elevator #4 zone
    const skipStbd = (zm > -43.8 && zm < -10.8) || (zm > 23.4 && zm < 39.6); // Elevators #1, #2, #3

    if (!skipPort) {
      M.addQuad([pL0 - 1.32, -1.25, z0], [pL1 - 1.32, -1.25, z1], [pL1, -1.25, z1], [pL0, -1.25, z0], mats.hazeGreyDark);
      addStrut3D(F, [pL0 - 1.26, -0.20, z0], [pL1 - 1.26, -0.20, z1], 0.036, mats.hazeGreyHull);
      addStrut3D(F, [pL0 - 1.26, -0.70, z0], [pL1 - 1.26, -0.70, z1], 0.026, mats.hazeGreyHull);
      addStrut3D(F, [pL0 - 1.26, -1.25, z0], [pL0 - 1.26, -0.16, z0], 0.034, mats.hazeGreyDark);
      addStrut3D(F, [pL0 - 0.15, -1.25, z0], [pL0 - 1.98, -0.32, z0], 0.032, mats.hazeGreyDark);
      addStrut3D(F, [pL0 - 1.98, -0.32, z0], [pL1 - 1.98, -0.32, z1], 0.022, C.ChromeMetal);
      if ((i & 1) === 0) {
        for (const dz of [-0.78, 0.78]) {
          M.addSmoothCylinderY(pL0 - 0.68, zm + dz, 0.32, 0.32, -1.08, -0.34, 10, C.KitPowderWhite);
          M.addBox(pL0 - 1.06, pL0 - 0.30, -1.24, -1.04, zm + dz - 0.20, zm + dz + 0.20, mats.hazeGreyDark);
        }
      }
    }

    if (!skipStbd) {
      M.addQuad([pR0, -1.25, z0], [pR1, -1.25, z1], [pR1 + 1.32, -1.25, z1], [pR0 + 1.32, -1.25, z0], mats.hazeGreyDark);
      addStrut3D(F, [pR0 + 1.26, -0.20, z0], [pR1 + 1.26, -0.20, z1], 0.036, mats.hazeGreyHull);
      addStrut3D(F, [pR0 + 1.26, -0.70, z0], [pR1 + 1.26, -0.70, z1], 0.026, mats.hazeGreyHull);
      addStrut3D(F, [pR0 + 1.26, -1.25, z0], [pR0 + 1.26, -0.16, z0], 0.034, mats.hazeGreyDark);
      if ((i & 1) === 1) {
        for (const dz of [-0.78, 0.78]) {
          M.addSmoothCylinderY(pR0 + 0.68, zm + dz, 0.32, 0.32, -1.08, -0.34, 10, C.KitPowderWhite);
          M.addBox(pR0 + 0.30, pR0 + 1.06, -1.24, -1.04, zm + dz - 0.20, zm + dz + 0.20, mats.hazeGreyDark);
        }
      }
    }

    if ((i % 4) === 0) {
      if (!skipPort) E.addBox(pL0 - 0.14, pL0 + 0.04, 0.06, 0.18, zm - 0.08, zm + 0.08, mats.priFlyConsoleGlow);
      if (!skipStbd) E.addBox(pR0 - 0.04, pR0 + 0.14, 0.06, 0.18, zm - 0.08, zm + 0.08, mats.hangarWarmGlow);
    }
  }

  // Safety Guardrails around Lowered Elevator Cutout Notches #1 & #3 on Starboard Flight Deck!
  for (const [cz0, cz1] of [[-43.0, -28.0], [24.0, 39.0]]) {
    addStrut3D(F, [19.05, 0.98, cz0], [19.05, 0.98, cz1], 0.032, C.SafetyYellow);
    addStrut3D(F, [19.05, 0.50, cz0], [19.05, 0.50, cz1], 0.024, C.SafetyYellow);
    for (let sz = cz0; sz <= cz1; sz += 2.5) {
      addStrut3D(F, [19.05, 0.0, sz], [19.05, 1.02, sz], 0.032, mats.hazeGreyDark);
    }
  }

  // 10 Tilted Deck-Edge HF Whip Antennas angled 35-deg outward over the Pacific!
  for (const [wz, side] of [[-84, -1], [-62, -1], [-18, -1], [28, -1], [78, -1], [-80, +1], [-58, +1], [48, +1], [72, +1], [88, +1]]) {
    const wx = side < 0 ? evalCarrierPortDeckX(wz) - 1.15 : evalCarrierStarboardDeckX(wz) + 1.15;
    addStrut3D(F, [wx, -0.95, wz], [wx + side * 7.2, 3.6, wz], 0.032, mats.hazeGreyHull);
  }

  // 4 Cantilevered Defensive Weapon & Sensor Sponsons (Phalanx Mk-15 CIWS + Mk-29 Sea Sparrow / RIM-116 RAM + Deck-Edge Radomes!)
  const weaponSponsons = [
    { x: evalCarrierPortDeckX(-73.0) - 2.6,      y: -2.8, z: -73.0, side: -1, hasDome: true  }, // Port Bow CIWS + SPN-46 Dome (`CVN-74` photo!)
    { x: evalCarrierStarboardDeckX(-56.0) + 2.6, y: -2.8, z: -56.0, side: +1, hasDome: false }, // Starboard Fwd SeaRAM + CIWS Sponson
    { x: evalCarrierStarboardDeckX( 66.0) + 2.6, y: -2.8, z:  66.0, side: +1, hasDome: false }, // Starboard Aft CIWS + Sea Sparrow Sponson
    { x: evalCarrierPortDeckX( 84.0) - 2.5,      y: -2.4, z:  84.0, side: -1, hasDome: true  }, // Port Fantail CIWS + White Radome (`BMW M4` photo!)
  ];
  for (const sp of weaponSponsons) {
    M.addChamferedBox(sp.x - 2.1, sp.x + 2.1, sp.y - 0.65, sp.y, sp.z - 3.6, sp.z + 3.6, 0.55, mats.hazeGreyHull, mats.nonSkidDeck);
    M.addBox(sp.x - 2.15, sp.x + 2.15, sp.y, sp.y + 0.92, sp.z - 3.65, sp.z - 3.40, mats.hazeGreyDark);
    M.addBox(sp.x - 2.15, sp.x + 2.15, sp.y, sp.y + 0.92, sp.z + 3.40, sp.z + 3.65, mats.hazeGreyDark);
    addStrut3D(M, [sp.x - sp.side * 1.95, sp.y - 3.6, sp.z - 1.6], [sp.x + sp.side * 1.35, sp.y - 0.55, sp.z - 1.6], 0.30, mats.hazeGreyDark);
    addStrut3D(M, [sp.x - sp.side * 1.95, sp.y - 3.6, sp.z + 1.6], [sp.x + sp.side * 1.35, sp.y - 0.55, sp.z + 1.6], 0.30, mats.hazeGreyDark);

    // Phalanx Mk-15 CIWS ("R2-D2" white cylindrical radome + gun mount + 20mm Vulcan barrel)
    M.addSmoothCylinderY(sp.x, sp.z - 1.35, 0.78, 0.68, sp.y, sp.y + 1.05, 10, mats.hazeGreyHullAlt);
    M.addSmoothCylinderY(sp.x, sp.z - 1.35, 0.60, 0.60, sp.y + 1.05, sp.y + 2.55, 14, C.KitPowderWhite);
    M.addSmoothEllipsoid(sp.x, sp.y + 2.55, sp.z - 1.35, 0.60, 0.56, 0.60, 14, 8, C.KitPowderWhite, sp.y + 2.45);
    addStrut3D(M, [sp.x, sp.y + 1.18, sp.z - 1.35], [sp.x + sp.side * 1.48, sp.y + 1.36, sp.z - 1.75], 0.10, C.RubberMat);

    if (sp.hasDome) {
      // Deck-edge white spherical radar dome rising just proud of flight-deck rim (seen in CVN-74 bow & BMW M4 fantail photos!)
      M.addSmoothCylinderY(sp.x, sp.z + 1.65, 0.62, 0.52, sp.y, sp.y + 1.35, 10, mats.hazeGreyDark);
      M.addSmoothEllipsoid(sp.x, sp.y + 2.35, sp.z + 1.65, 1.12, 1.15, 1.12, 14, 10, C.KitPowderWhite);
    } else {
      // Angled Mk-29 Sea Sparrow / RIM-116 RAM 8-cell missile launcher box!
      M.addSmoothCylinderY(sp.x, sp.z + 1.55, 0.68, 0.58, sp.y, sp.y + 0.95, 10, mats.hazeGreyDark);
      M.addOrientedBox([sp.x, sp.y + 1.55, sp.z + 1.55], [0, 0, 1], [-sp.side * 0.34, 0.94, 0], [sp.side * 0.94, 0.34, 0],
        [1.05, 0.62, 0.85], mats.hazeGreyDark, mats.hazeGreyHull);
    }
  }

  // Port-Side LSO Platform & IFLOLS ("Meatball" Optical Landing System) at z = +23.5m
  {
    const lx = evalCarrierPortDeckX(23.5) + 0.95;
    M.addChamferedBox(lx - 0.58, lx + 0.58, 0.0, 2.38, 22.8, 24.2, 0.14, mats.hazeGreyDark);
    E.addQuad([lx + 0.59, 0.95, 22.95], [lx + 0.59, 0.95, 24.05], [lx + 0.59, 1.35, 24.05], [lx + 0.59, 1.35, 22.95], mats.greenStartGlow);
    E.addQuad([lx + 0.60, 1.35, 23.38], [lx + 0.60, 1.35, 23.62], [lx + 0.60, 1.98, 23.62], [lx + 0.60, 1.98, 23.38], mats.hangarWarmGlow);
  }

  /*----------------------------------------------------------------------------------------------------------------------------------
    C. 4-CHORD BOX-TRUSS FIA START/FINISH GANTRY (z = +8.0m across x = +1.8 .. +12.4m), PIT CATCH FENCE, FLOODS & DRIFT MARKS
  ----------------------------------------------------------------------------------------------------------------------------------*/
  const gZ = 8.0, gY0 = 5.45, gY1 = 6.25;
  for (const gx of [1.85, 12.15]) {
    for (const dx of [-0.30, 0.30]) {
      for (const dz of [-0.30, 0.30]) {
        addStrut3D(F, [gx + dx, 0.0, gZ + dz], [gx + dx, gY1, gZ + dz], 0.052, C.ChromeMetal);
      }
    }
    for (let y = 0.0; y < gY0; y += 1.1) {
      addStrut3D(F, [gx - 0.30, y, gZ - 0.30], [gx + 0.30, y + 1.1, gZ + 0.30], 0.032, mats.hazeGreyDark);
      addStrut3D(F, [gx + 0.30, y, gZ - 0.30], [gx - 0.30, y + 1.1, gZ + 0.30], 0.032, mats.hazeGreyDark);
    }
  }
  for (let s = 0; s < 10; s++) {
    const xA = lerp(1.55, 12.45, s / 10), xB = lerp(1.55, 12.45, (s + 1) / 10);
    for (const ty of [gY0, gY1]) {
      for (const tz of [gZ - 0.32, gZ + 0.32]) {
        addStrut3D(F, [xA, ty, tz], [xB, ty, tz], 0.048, C.ChromeMetal);
      }
    }
    addStrut3D(F, [xA, gY0, gZ - 0.32], [xB, gY1, gZ - 0.32], 0.032, mats.hazeGreyDark);
    addStrut3D(F, [xA, gY1, gZ + 0.32], [xB, gY0, gZ + 0.32], 0.032, mats.hazeGreyDark);
  }
  M.addBox(3.7, 10.7, 4.55, 5.42, gZ - 0.18, gZ + 0.18, C.RubberMat);
  for (let p = 0; p < 5; p++) {
    const px = 4.75 + p * 0.95;
    M.addBox(px - 0.24, px + 0.24, 4.66, 5.32, gZ + 0.16, gZ + 0.30, mats.hazeGreyDark);
    E.addQuad([px - 0.16, 4.74, gZ + 0.31], [px + 0.16, 4.74, gZ + 0.31], [px + 0.16, 5.24, gZ + 0.31], [px - 0.16, 5.24, gZ + 0.31], mats.redBeaconGlow);
  }
  for (const gx of [4.02, 10.38]) {
    E.addQuad([gx - 0.16, 4.74, gZ + 0.22], [gx + 0.16, 4.74, gZ + 0.22], [gx + 0.16, 5.24, gZ + 0.22], [gx - 0.16, 5.24, gZ + 0.22], mats.greenStartGlow);
  }

  // Pit-Wall Steel Debris Catch-Fence Stanchions & Cables (x = 12.65m, z = -25 .. +25m)
  for (let fz = -25.0; fz <= 25.0; fz += 3.125) {
    addStrut3D(F, [12.65, 1.08, fz], [12.65, 3.15, fz], 0.040, mats.hazeGreyDark);
    addStrut3D(F, [12.65, 3.15, fz], [12.10, 3.65, fz], 0.036, mats.hazeGreyDark);
  }
  addStrut3D(F, [12.65, 2.15, -25.0], [12.65, 2.15, 25.0], 0.024, C.ChromeMetal);
  addStrut3D(F, [12.65, 3.15, -25.0], [12.65, 3.15, 25.0], 0.028, C.ChromeMetal);
  addStrut3D(F, [12.10, 3.65, -25.0], [12.10, 3.65, 25.0], 0.028, C.ChromeMetal);

  // 4 Tall Naval/Motorsport Stadium Floodlight Towers
  for (const ft of [
    { x:  13.8, z: -72.0, h: 14.5, aimX:  0.4, aimZ: -86.0 },
    { x: -27.5, z:  -8.0, h: 14.0, aimX: -14.0, aimZ: -26.0 },
    { x:  19.8, z:  22.5, h: 15.5, aimX:  7.2, aimZ:  14.0 },
    { x:  13.2, z:  76.0, h: 14.0, aimX:  0.0, aimZ:  86.0 },
  ]) {
    M.addChamferedBox(ft.x - 0.55, ft.x + 0.55, 0.0, 0.65, ft.z - 0.55, ft.z + 0.55, 0.14, C.SafetyYellow, mats.hazeGreyDark);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      addStrut3D(F, [ft.x + sx * 0.26, 0.65, ft.z + sz * 0.26], [ft.x + sx * 0.12, ft.h, ft.z + sz * 0.12], 0.062, mats.hazeGreyHull);
    }
    const dx = ft.aimX - ft.x, dz = ft.aimZ - ft.z;
    const dl = Math.hypot(dx, dz) || 1.0;
    const rx = -dz / dl, rz = dx / dl;
    M.addBox(ft.x - 1.10, ft.x + 1.10, ft.h - 0.15, ft.h + 0.85, ft.z - 1.10, ft.z + 1.10, mats.hazeGreyDark);
    E.addQuad(
      [ft.x - rx * 1.02 + (dx / dl) * 0.56, ft.h - 0.05, ft.z - rz * 1.02 + (dz / dl) * 0.56],
      [ft.x + rx * 1.02 + (dx / dl) * 0.56, ft.h - 0.05, ft.z + rz * 1.02 + (dz / dl) * 0.56],
      [ft.x + rx * 1.02 + (dx / dl) * 0.36, ft.h + 0.78, ft.z + rz * 1.02 + (dz / dl) * 0.36],
      [ft.x - rx * 1.02 + (dx / dl) * 0.36, ft.h + 0.78, ft.z - rz * 1.02 + (dz / dl) * 0.36],
      mats.floodEmissive
    );
  }

  // Open Hangar Bay Overhead Warm Sodium/LED Strip Banks (inside all 3 open Hangar Bay interiors!)
  for (const [hx, hz0, hz1] of [[15.0, -40.5, -30.5], [15.0, 26.5, 36.5], [-13.5, 35.5, 45.5]]) {
    E.addQuad([hx - 1.4, -1.18, hz0], [hx - 1.4, -1.18, hz1], [hx + 1.4, -1.18, hz1], [hx + 1.4, -1.18, hz0], mats.hangarWarmGlow);
  }

  // Twin Black Tire Oversteer / Drift Arcs in Bow Hairpin, Angled-Deck Cliff Apex & Fantail Hairpin!
  const track = sampleClosedCarrierTrack(380);
  const tPts = track.points;
  for (let i = 0; i < tPts.length; i++) {
    const a = tPts[i];
    const b = tPts[(i + 1) % tPts.length];
    const inBowDrift     = a.z < -76.0;
    const inSponsonDrift = a.x < -16.5 && a.z > -44.0 && a.z < -18.0;
    const inFantailDrift = a.z >  78.0;
    if (!inBowDrift && !inSponsonDrift && !inFantailDrift) continue;
    const driftOff = inBowDrift ? -0.85 : (inSponsonDrift ? 1.05 : -0.75);
    for (const trackWheel of [-0.74, 0.74]) {
      const oA = driftOff + trackWheel;
      const oB = driftOff + trackWheel + 0.20 * Math.sin(i * 0.24);
      F.addQuad(
        [a.x + a.rx * (oA - 0.13), 0.021, a.z + a.rz * (oA - 0.13)],
        [b.x + b.rx * (oB - 0.13), 0.021, b.z + b.rz * (oB - 0.13)],
        [b.x + b.rx * (oB + 0.13), 0.021, b.z + b.rz * (oB + 0.13)],
        [a.x + a.rx * (oA + 0.13), 0.021, a.z + a.rz * (oA + 0.13)],
        C.VehicleTireRubber
      );
    }
  }

  return {
    islandAndRiggingMesh: M.finish(),
    fineDetailMesh: F.finish(),
    emissivePanelsMesh: E.finish(),
  };
}
