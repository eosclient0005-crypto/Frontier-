// KineticHazards.js — kinematic evaluation for moving concrete doors, shifting monolith walls,
// and opposing -><- crusher jaws, plus 3D vertical-layered circle-vs-AABB collision & crush detection.

import { HALF_CORRIDOR } from './MazeGenerator.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (t) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

export function evaluateCrusherCycle(u) {
  // Returns { gapRatio [0.025..1], warning [0..1], slamming [bool], closingVelSign [-1|0|1] }
  if (u < 0.48) {
    return { gapRatio: 1.0, warning: 0.0, slamming: false, phaseName: 'OPEN' };
  }
  if (u < 0.65) {
    const t = (u - 0.48) / 0.17;
    const shudder = Math.sin(t * Math.PI * 10) * 0.015 * t;
    return {
      gapRatio: clamp(0.96 - t * 0.06 + shudder, 0.85, 1.0),
      warning: 0.35 + 0.65 * Math.abs(Math.sin(t * Math.PI * 6)),
      slamming: false,
      phaseName: 'TELEGRAPH',
    };
  }
  if (u < 0.74) {
    const t = (u - 0.65) / 0.09;
    const ease = t * t; // accelerating hydraulic snap
    return {
      gapRatio: 0.90 + (0.024 - 0.90) * ease,
      warning: 1.0,
      slamming: true,
      phaseName: 'SLAMMING',
    };
  }
  if (u < 0.84) {
    return { gapRatio: 0.024, warning: 1.0, slamming: false, phaseName: 'CLAMPED' };
  }
  const t = (u - 0.84) / 0.16;
  return {
    gapRatio: 0.024 + (1.0 - 0.024) * sstep(t),
    warning: Math.max(0, 1 - t * 1.4),
    slamming: false,
    phaseName: 'RETRACT',
  };
}

export function evaluateDoorCycle(u) {
  if (u < 0.40) return { openRatio: 1.0, warning: 0.0 };
  if (u < 0.56) {
    const t = (u - 0.40) / 0.16;
    return { openRatio: 1.0 - sstep(t), warning: 1.0 };
  }
  if (u < 0.82) return { openRatio: 0.0, warning: 0.3 };
  const t = (u - 0.82) / 0.18;
  return { openRatio: sstep(t), warning: 0.15 };
}

export class HazardSimulation {
  constructor(maze) {
    this.maze = maze;
    this.instances = maze.hazards.map((h) => ({
      spec: h,
      boxes: [],
      warning: 0,
      gapMeters: 12,
      slamming: false,
      phaseName: 'OPEN',
      centerOffset: 0,
      velX: 0,
      velZ: 0,
      nearMissTriggered: false,
    }));
  }

  update(time, dt) {
    const safeDt = Math.max(0.0005, dt || 0.016);
    for (const inst of this.instances) {
      const h = inst.spec;
      inst.boxes.length = 0;

      if (h.kind === 'crusher') {
        const u = (((time / h.period) + h.phase / (Math.PI * 2)) % 1 + 1) % 1;
        const evalRes = evaluateCrusherCycle(u);
        const halfGap = 0.14 + (HALF_CORRIDOR - 0.35) * evalRes.gapRatio;
        const prevGap = inst.gapMeters;
        inst.gapMeters = halfGap * 2;
        const jawVelMag = (prevGap - inst.gapMeters) * 0.5 / safeDt;
        inst.warning = evalRes.warning;
        inst.slamming = evalRes.slamming;
        inst.phaseName = evalRes.phaseName;
        if (evalRes.phaseName === 'OPEN') inst.nearMissTriggered = false;

        const yMin = h.yBase;
        const yMax = h.yBase + h.height;
        const jawW = h.jawThickness;
        const jawLen = h.jawLength;

        if (h.moveAxis === 'x') {
          const leftMinX = h.cx - halfGap - jawW;
          const leftMaxX = h.cx - halfGap;
          const rightMinX = h.cx + halfGap;
          const rightMaxX = h.cx + halfGap + jawW;
          const minZ = h.cz - jawLen * 0.5;
          const maxZ = h.cz + jawLen * 0.5;
          inst.boxes.push(
            { minX: leftMinX, maxX: leftMaxX, minZ, maxZ, yMin, yMax, vx: jawVelMag, vz: 0, kind: 'crusher', side: -1, inst },
            { minX: rightMinX, maxX: rightMaxX, minZ, maxZ, yMin, yMax, vx: -jawVelMag, vz: 0, kind: 'crusher', side: 1, inst },
          );
        } else {
          const topMinZ = h.cz - halfGap - jawW;
          const topMaxZ = h.cz - halfGap;
          const botMinZ = h.cz + halfGap;
          const botMaxZ = h.cz + halfGap + jawW;
          const minX = h.cx - jawLen * 0.5;
          const maxX = h.cx + jawLen * 0.5;
          inst.boxes.push(
            { minX, maxX, minZ: topMinZ, maxZ: topMaxZ, yMin, yMax, vx: 0, vz: jawVelMag, kind: 'crusher', side: -1, inst },
            { minX, maxX, minZ: botMinZ, maxZ: botMaxZ, yMin, yMax, vx: 0, vz: -jawVelMag, kind: 'crusher', side: 1, inst },
          );
        }
      } else if (h.kind === 'door') {
        const u = (((time / h.period) + h.phase / (Math.PI * 2)) % 1 + 1) % 1;
        const evalRes = evaluateDoorCycle(u);
        inst.warning = evalRes.warning;
        const yMin = h.yBase;
        const yMax = h.yBase + h.height;
        const thick = h.doorThickness;

        if (h.isDouble) {
          const halfGap = 0.04 + (HALF_CORRIDOR - 0.35) * evalRes.openRatio;
          const leafSpan = HALF_CORRIDOR + 0.4;
          inst.gapMeters = halfGap * 2;
          if (h.moveAxis === 'x') {
            const minZ = h.cz - thick * 0.5;
            const maxZ = h.cz + thick * 0.5;
            inst.boxes.push(
              { minX: h.cx - halfGap - leafSpan, maxX: h.cx - halfGap, minZ, maxZ, yMin, yMax, vx: 0, vz: 0, kind: 'door', side: -1, inst },
              { minX: h.cx + halfGap, maxX: h.cx + halfGap + leafSpan, minZ, maxZ, yMin, yMax, vx: 0, vz: 0, kind: 'door', side: 1, inst },
            );
          } else {
            const minX = h.cx - thick * 0.5;
            const maxX = h.cx + thick * 0.5;
            inst.boxes.push(
              { minX, maxX, minZ: h.cz - halfGap - leafSpan, maxZ: h.cz - halfGap, yMin, yMax, vx: 0, vz: 0, kind: 'door', side: -1, inst },
              { minX, maxX, minZ: h.cz + halfGap, maxZ: h.cz + halfGap + leafSpan, yMin, yMax, vx: 0, vz: 0, kind: 'door', side: 1, inst },
            );
          }
        } else {
          // Single massive slab sliding from side pocket across full corridor
          const slide = evalRes.openRatio * (HALF_CORRIDOR * 2 - 0.3);
          const span = HALF_CORRIDOR * 2 + 0.4;
          inst.gapMeters = slide;
          if (h.moveAxis === 'x') {
            const minX = h.cx - span * 0.5 + slide;
            const maxX = h.cx + span * 0.5 + slide;
            inst.boxes.push({
              minX, maxX, minZ: h.cz - thick * 0.5, maxZ: h.cz + thick * 0.5,
              yMin, yMax, vx: 0, vz: 0, kind: 'door', side: 0, inst,
            });
          } else {
            const minZ = h.cz - span * 0.5 + slide;
            const maxZ = h.cz + span * 0.5 + slide;
            inst.boxes.push({
              minX: h.cx - thick * 0.5, maxX: h.cx + thick * 0.5, minZ, maxZ,
              yMin, yMax, vx: 0, vz: 0, kind: 'door', side: 0, inst,
            });
          }
        }
      } else if (h.kind === 'shifter') {
        const omega = (Math.PI * 2) / h.period;
        const raw = Math.sin(time * omega + h.phase);
        const tanhK = 1.9;
        const shaped = Math.tanh(raw * tanhK) / Math.tanh(tanhK);
        const offset = shaped * h.amplitude;
        const delta = offset - inst.centerOffset;
        inst.centerOffset = offset;
        const vel = delta / safeDt;

        const cx = h.moveAxis === 'x' ? h.cx + offset : h.cx;
        const cz = h.moveAxis === 'z' ? h.cz + offset : h.cz;
        inst.velX = h.moveAxis === 'x' ? vel : 0;
        inst.velZ = h.moveAxis === 'z' ? vel : 0;

        inst.boxes.push({
          minX: cx - h.wallWidth * 0.5,
          maxX: cx + h.wallWidth * 0.5,
          minZ: cz - h.wallDepth * 0.5,
          maxZ: cz + h.wallDepth * 0.5,
          yMin: h.yBase,
          yMax: h.yBase + h.height,
          vx: inst.velX,
          vz: inst.velZ,
          kind: 'shifter',
          inst,
        });
      }
    }
  }
}

export function resolveMazeCollisions(car, maze, hazardSim) {
  const carYMin = car.y;
  const carYMax = car.y + 1.45;
  const impacts = [];
  let crushed = null;
  let nearMiss = false;

  // 1) Check opposing -><- crusher jaw entrapment FIRST so closing rams crush instead of ejecting sideways
  for (const inst of hazardSim.instances) {
    const h = inst.spec;
    if (h.kind !== 'crusher') continue;
    if (carYMax <= h.yBase + 0.25 || carYMin >= h.yBase + h.height - 0.15) continue;

    const along = h.corridorAxis === 'x' ? car.x - h.cx : car.z - h.cz;
    const across = h.moveAxis === 'x' ? car.x - h.cx : car.z - h.cz;
    const inJawLength = Math.abs(along) <= h.jawLength * 0.5 + 0.75;

    if (inJawLength) {
      const halfClear = inst.gapMeters * 0.5;
      if (Math.abs(across) <= halfClear + 0.65 && inst.gapMeters < 1.84 && (inst.slamming || inst.phaseName === 'CLAMPED')) {
        crushed = {
          id: h.id,
          axis: h.moveAxis,
          cx: h.cx,
          cz: h.cz,
          gapMeters: inst.gapMeters,
        };
        if (h.moveAxis === 'x') car.x = h.cx;
        else car.z = h.cz;
        car.vx = 0;
        car.vz = 0;
        car.speed = 0;
        car.syncCircles();
        return { impacts, crushed, nearMiss };
      }
    } else if (
      !inst.nearMissTriggered &&
      Math.hypot(car.x - h.cx, car.z - h.cz) < 10.5 &&
      inst.gapMeters < 5.0 &&
      Math.abs(car.speed) > 10
    ) {
      inst.nearMissTriggered = true;
      nearMiss = true;
    }
  }

  const collideBoxList = (boxes, isDynamic) => {
    for (const b of boxes) {
      if (carYMax <= b.yMin + 0.25 || carYMin >= b.yMax - 0.15) continue;
      for (const c of car.circles) {
        const closestX = clamp(c.x, b.minX, b.maxX);
        const closestZ = clamp(c.z, b.minZ, b.maxZ);
        let nx = c.x - closestX;
        let nz = c.z - closestZ;
        let dist = Math.hypot(nx, nz);

        if (dist >= c.r) continue;

        if (dist < 1e-5) {
          // Center penetrated inside AABB — eject toward nearest horizontal wall face
          const dLeft = Math.abs(c.x - b.minX);
          const dRight = Math.abs(b.maxX - c.x);
          const dTop = Math.abs(c.z - b.minZ);
          const dBot = Math.abs(b.maxZ - c.z);
          const minD = Math.min(dLeft, dRight, dTop, dBot);
          if (minD === dLeft) { nx = -1; nz = 0; dist = -dLeft; }
          else if (minD === dRight) { nx = 1; nz = 0; dist = -dRight; }
          else if (minD === dTop) { nx = 0; nz = -1; dist = -dTop; }
          else { nx = 0; nz = 1; dist = -dBot; }
        } else {
          nx /= dist;
          nz /= dist;
        }

        const pen = c.r - dist;
        car.x += nx * pen;
        car.z += nz * pen;
        car.syncCircles();

        const relVx = car.vx - (b.vx || 0);
        const relVz = car.vz - (b.vz || 0);
        const vn = relVx * nx + relVz * nz;
        if (vn < 0) {
          // Elastic bounce + tangential wall slide
          const restitution = isDynamic ? 0.22 : 0.12;
          car.vx -= (1 + restitution) * vn * nx;
          car.vz -= (1 + restitution) * vn * nz;
          if (isDynamic) {
            car.vx += (b.vx || 0) * 0.25;
            car.vz += (b.vz || 0) * 0.25;
          }
          const hitStrength = -vn;
          if (hitStrength > 2.8) {
            impacts.push({ nx, nz, strength: hitStrength, kind: b.kind || 'wall', x: closestX, z: closestZ });
          }
        }
      }
    }
  };

  for (let pass = 0; pass < 2; pass++) {
    collideBoxList(maze.wallBoxes, false);
    for (const inst of hazardSim.instances) {
      collideBoxList(inst.boxes, true);
    }
  }

  return { impacts, crushed, nearMiss };
}
