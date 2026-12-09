// KineticHazards.js — kinematic evaluation & layered collision/crush solver for all 8
// kinetic concrete wall mechanisms:
//   1. crusher    — horizontal opposing -><- concrete rams (horizontal crush)
//   2. drop_gate  — vertical guillotine slabs dropping down from overhead (vertical crush)
//   3. clam_gate  — upper drop slab + lower rising slab meeting mid-air (vertical crush)
//   4. riser_wall — floor pop-up concrete walls moving straight up/down out of pits
//   5. door       — horizontal sliding single/double bulkhead doors
//   6. shifter    — lateral shifting concrete monoliths across junctions
//   7. wave_wall  — 3-fin staggered hydraulic concrete slalom wave
//   8. swing_gate — 90-degree rotating concrete blast gates (exact 2D OBB collision)

import { HALF_CORRIDOR } from './MazeGenerator.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (t) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

export function evaluateCrusherCycle(u) {
  if (u < 0.48) return { gapRatio: 1.0, warning: 0.0, slamming: false, phaseName: 'OPEN' };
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
    return { gapRatio: 0.90 + (0.024 - 0.90) * (t * t), warning: 1.0, slamming: true, phaseName: 'SLAMMING' };
  }
  if (u < 0.84) return { gapRatio: 0.024, warning: 1.0, slamming: false, phaseName: 'CLAMPED' };
  const t = (u - 0.84) / 0.16;
  return { gapRatio: 0.024 + (1.0 - 0.024) * sstep(t), warning: Math.max(0, 1 - t * 1.4), slamming: false, phaseName: 'RETRACT' };
}

export function evaluateDropGateCycle(u) {
  if (u < 0.44) return { clearRatio: 1.0, warning: 0.0, slamming: false, phaseName: 'OPEN' };
  if (u < 0.62) {
    const t = (u - 0.44) / 0.18;
    const shudder = Math.sin(t * Math.PI * 8) * 0.02 * t;
    return {
      clearRatio: clamp(0.95 - t * 0.08 + shudder, 0.82, 1.0),
      warning: 0.35 + 0.65 * Math.abs(Math.sin(t * Math.PI * 6)),
      slamming: false,
      phaseName: 'TELEGRAPH',
    };
  }
  if (u < 0.72) {
    const t = (u - 0.62) / 0.10;
    return { clearRatio: Math.max(0, 0.87 * (1 - t * t)), warning: 1.0, slamming: true, phaseName: 'SLAMMING' };
  }
  if (u < 0.84) return { clearRatio: 0.0, warning: 1.0, slamming: false, phaseName: 'CLAMPED' };
  const t = (u - 0.84) / 0.16;
  return { clearRatio: sstep(t), warning: Math.max(0, 1 - t * 1.3), slamming: false, phaseName: 'RETRACT' };
}

export function evaluateRiserCycle(u) {
  if (u < 0.36) return { riseRatio: 0.0, warning: 0.0 };
  if (u < 0.45) {
    const t = (u - 0.36) / 0.09;
    return { riseRatio: 0.03 * sstep(t), warning: 0.4 + 0.6 * Math.abs(Math.sin(t * Math.PI * 5)) };
  }
  if (u < 0.56) {
    const t = (u - 0.45) / 0.11;
    return { riseRatio: 0.03 + 0.97 * sstep(t), warning: 1.0 };
  }
  if (u < 0.82) return { riseRatio: 1.0, warning: 0.25 };
  const t = (u - 0.82) / 0.18;
  return { riseRatio: 1.0 - sstep(t), warning: 0.15 };
}

export function evaluateDoorCycle(u) {
  if (u < 0.40) return { openRatio: 1.0, warning: 0.0 };
  if (u < 0.56) return { openRatio: 1.0 - sstep((u - 0.40) / 0.16), warning: 1.0 };
  if (u < 0.82) return { openRatio: 0.0, warning: 0.3 };
  return { openRatio: sstep((u - 0.82) / 0.18), warning: 0.15 };
}

export class HazardSimulation {
  constructor(maze) {
    this.maze = maze;
    this.instances = maze.hazards.map((h) => ({
      spec: h,
      boxes: [],
      obbs: [],
      warning: 0,
      gapMeters: 12,
      bottomClear: 5,
      riserTopY: h.yBase,
      slamming: false,
      phaseName: 'OPEN',
      centerOffset: 0,
      swingAngle: 0,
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
      inst.obbs.length = 0;

      if (h.kind === 'crusher') {
        const u = (((time / h.period) + h.phase / (Math.PI * 2)) % 1 + 1) % 1;
        const ev = evaluateCrusherCycle(u);
        const halfGap = 0.14 + (HALF_CORRIDOR - 0.35) * ev.gapRatio;
        const prevGap = inst.gapMeters;
        inst.gapMeters = halfGap * 2;
        const jawVel = ((prevGap - inst.gapMeters) * 0.5) / safeDt;
        inst.warning = ev.warning;
        inst.slamming = ev.slamming;
        inst.phaseName = ev.phaseName;
        if (ev.phaseName === 'OPEN') inst.nearMissTriggered = false;

        const yMin = h.yBase;
        const yMax = h.yBase + h.height;
        if (h.moveAxis === 'x') {
          const minZ = h.cz - h.jawLength * 0.5;
          const maxZ = h.cz + h.jawLength * 0.5;
          inst.boxes.push(
            { minX: h.cx - halfGap - h.jawThickness, maxX: h.cx - halfGap, minZ, maxZ, yMin, yMax, vx: jawVel, vz: 0, kind: 'crusher' },
            { minX: h.cx + halfGap, maxX: h.cx + halfGap + h.jawThickness, minZ, maxZ, yMin, yMax, vx: -jawVel, vz: 0, kind: 'crusher' },
          );
        } else {
          const minX = h.cx - h.jawLength * 0.5;
          const maxX = h.cx + h.jawLength * 0.5;
          inst.boxes.push(
            { minX, maxX, minZ: h.cz - halfGap - h.jawThickness, maxZ: h.cz - halfGap, yMin, yMax, vx: 0, vz: jawVel, kind: 'crusher' },
            { minX, maxX, minZ: h.cz + halfGap, maxZ: h.cz + halfGap + h.jawThickness, yMin, yMax, vx: 0, vz: -jawVel, kind: 'crusher' },
          );
        }
      } else if (h.kind === 'drop_gate') {
        const u = (((time / h.period) + h.phase / (Math.PI * 2)) % 1 + 1) % 1;
        const ev = evaluateDropGateCycle(u);
        const clearY = h.openClearance * ev.clearRatio;
        inst.bottomClear = clearY;
        inst.gapMeters = clearY;
        inst.warning = ev.warning;
        inst.slamming = ev.slamming;
        inst.phaseName = ev.phaseName;
        if (ev.phaseName === 'OPEN') inst.nearMissTriggered = false;

        const yMin = h.yBase + clearY;
        const yMax = yMin + h.slabHeight;
        const w = h.corridorAxis === 'x' ? h.thickness : h.width;
        const d = h.corridorAxis === 'z' ? h.thickness : h.width;
        inst.boxes.push({
          minX: h.cx - w * 0.5,
          maxX: h.cx + w * 0.5,
          minZ: h.cz - d * 0.5,
          maxZ: h.cz + d * 0.5,
          yMin,
          yMax,
          vx: 0,
          vz: 0,
          kind: 'drop_gate',
        });
      } else if (h.kind === 'clam_gate') {
        const u = (((time / h.period) + h.phase / (Math.PI * 2)) % 1 + 1) % 1;
        const ev = evaluateCrusherCycle(u);
        const halfGap = 0.06 + h.openHalfGap * ev.gapRatio;
        const midY = h.yBase + h.openHalfGap;
        inst.gapMeters = halfGap * 2;
        inst.bottomClear = halfGap * 2;
        inst.warning = ev.warning;
        inst.slamming = ev.slamming;
        inst.phaseName = ev.phaseName;
        if (ev.phaseName === 'OPEN') inst.nearMissTriggered = false;

        const w = h.corridorAxis === 'x' ? h.thickness : h.width;
        const d = h.corridorAxis === 'z' ? h.thickness : h.width;
        const minX = h.cx - w * 0.5;
        const maxX = h.cx + w * 0.5;
        const minZ = h.cz - d * 0.5;
        const maxZ = h.cz + d * 0.5;

        const lowTop = Math.max(h.yBase + 0.02, midY - halfGap);
        const lowBot = lowTop - h.halfHeight;
        const highBot = midY + halfGap;
        const highTop = highBot + h.halfHeight;
        inst.riserTopY = lowTop;

        inst.boxes.push(
          { minX, maxX, minZ, maxZ, yMin: lowBot, yMax: lowTop, vx: 0, vz: 0, kind: 'clam_low', isRiser: true },
          { minX, maxX, minZ, maxZ, yMin: highBot, yMax: highTop, vx: 0, vz: 0, kind: 'clam_high' },
        );
      } else if (h.kind === 'riser_wall') {
        const u = (((time / h.period) + h.phase / (Math.PI * 2)) % 1 + 1) % 1;
        const ev = evaluateRiserCycle(u);
        const topOffset = 0.02 + (h.maxHeight - 0.02) * ev.riseRatio;
        inst.warning = ev.warning;
        inst.riserTopY = h.yBase + topOffset;
        inst.gapMeters = h.maxHeight - topOffset;

        const w = h.corridorAxis === 'x' ? h.thickness : h.width;
        const d = h.corridorAxis === 'z' ? h.thickness : h.width;
        inst.boxes.push({
          minX: h.cx - w * 0.5,
          maxX: h.cx + w * 0.5,
          minZ: h.cz - d * 0.5,
          maxZ: h.cz + d * 0.5,
          yMin: h.yBase - h.maxHeight,
          yMax: inst.riserTopY,
          vx: 0,
          vz: 0,
          kind: 'riser_wall',
          isRiser: true,
        });
      } else if (h.kind === 'door') {
        const u = (((time / h.period) + h.phase / (Math.PI * 2)) % 1 + 1) % 1;
        const ev = evaluateDoorCycle(u);
        inst.warning = ev.warning;
        const yMin = h.yBase;
        const yMax = h.yBase + h.height;
        const thick = h.doorThickness;

        if (h.isDouble) {
          const halfGap = 0.04 + (HALF_CORRIDOR - 0.35) * ev.openRatio;
          const leafSpan = HALF_CORRIDOR + 0.4;
          inst.gapMeters = halfGap * 2;
          if (h.moveAxis === 'x') {
            const minZ = h.cz - thick * 0.5;
            const maxZ = h.cz + thick * 0.5;
            inst.boxes.push(
              { minX: h.cx - halfGap - leafSpan, maxX: h.cx - halfGap, minZ, maxZ, yMin, yMax, vx: 0, vz: 0, kind: 'door' },
              { minX: h.cx + halfGap, maxX: h.cx + halfGap + leafSpan, minZ, maxZ, yMin, yMax, vx: 0, vz: 0, kind: 'door' },
            );
          } else {
            const minX = h.cx - thick * 0.5;
            const maxX = h.cx + thick * 0.5;
            inst.boxes.push(
              { minX, maxX, minZ: h.cz - halfGap - leafSpan, maxZ: h.cz - halfGap, yMin, yMax, vx: 0, vz: 0, kind: 'door' },
              { minX, maxX, minZ: h.cz + halfGap, maxZ: h.cz + halfGap + leafSpan, yMin, yMax, vx: 0, vz: 0, kind: 'door' },
            );
          }
        } else {
          const slide = ev.openRatio * (HALF_CORRIDOR * 2 - 0.3);
          const span = HALF_CORRIDOR * 2 + 0.4;
          inst.gapMeters = slide;
          if (h.moveAxis === 'x') {
            inst.boxes.push({
              minX: h.cx - span * 0.5 + slide, maxX: h.cx + span * 0.5 + slide,
              minZ: h.cz - thick * 0.5, maxZ: h.cz + thick * 0.5,
              yMin, yMax, vx: 0, vz: 0, kind: 'door',
            });
          } else {
            inst.boxes.push({
              minX: h.cx - thick * 0.5, maxX: h.cx + thick * 0.5,
              minZ: h.cz - span * 0.5 + slide, maxZ: h.cz + span * 0.5 + slide,
              yMin, yMax, vx: 0, vz: 0, kind: 'door',
            });
          }
        }
      } else if (h.kind === 'shifter') {
        const omega = (Math.PI * 2) / h.period;
        const raw = Math.sin(time * omega + h.phase);
        const shaped = Math.tanh(raw * 1.9) / Math.tanh(1.9);
        const offset = shaped * h.amplitude;
        const vel = (offset - inst.centerOffset) / safeDt;
        inst.centerOffset = offset;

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
        });
      } else if (h.kind === 'wave_wall') {
        const omega = (Math.PI * 2) / h.period;
        const travelAxis = h.moveAxis === 'x' ? 'z' : 'x';
        for (let f = 0; f < h.finCount; f++) {
          const finShiftAlong = (f - (h.finCount - 1) * 0.5) * h.finSpacing;
          const phaseOffset = f * 1.25;
          const raw = Math.sin(time * omega + h.phase + phaseOffset);
          const off = raw * h.amplitude;
          const vel = Math.cos(time * omega + h.phase + phaseOffset) * omega * h.amplitude;
          const fx = h.moveAxis === 'x' ? h.cx + off : h.cx + finShiftAlong;
          const fz = h.moveAxis === 'z' ? h.cz + off : h.cz + finShiftAlong;
          const halfW = (h.moveAxis === 'x' ? h.finWidth : h.finThickness) * 0.5;
          const halfD = (h.moveAxis === 'z' ? h.finWidth : h.finThickness) * 0.5;
          inst.boxes.push({
            minX: fx - halfW,
            maxX: fx + halfW,
            minZ: fz - halfD,
            maxZ: fz + halfD,
            yMin: h.yBase,
            yMax: h.yBase + h.height,
            vx: h.moveAxis === 'x' ? vel : 0,
            vz: h.moveAxis === 'z' ? vel : 0,
            kind: 'wave_wall',
          });
        }
      } else if (h.kind === 'swing_gate') {
        // Compute pivot corner angle sweeping inward across the 12x12 junction
        const baseToCenter = Math.atan2(-h.cornerSignZ, -h.cornerSignX);
        const angleStart = baseToCenter - Math.PI * 0.25 + 0.14;
        const angleSweep = Math.PI * 0.5 - 0.28;
        const omega = (Math.PI * 2) / h.period;
        const wave = 0.5 - 0.5 * Math.cos(time * omega + h.phase);
        const angle = angleStart + angleSweep * wave;
        const angVel = 0.5 * Math.sin(time * omega + h.phase) * omega * angleSweep;
        inst.swingAngle = angle;

        const dirX = Math.cos(angle);
        const dirZ = Math.sin(angle);
        const midX = h.pivotX + dirX * (h.armLength * 0.5);
        const midZ = h.pivotZ + dirZ * (h.armLength * 0.5);

        inst.obbs.push({
          cx: midX,
          cz: midZ,
          pivotX: h.pivotX,
          pivotZ: h.pivotZ,
          cosA: dirX,
          sinA: dirZ,
          halfLen: h.armLength * 0.5,
          halfThick: h.thickness * 0.5,
          yMin: h.yBase,
          yMax: h.yBase + h.height,
          angVel,
          kind: 'swing_gate',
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

  // 1) Check horizontal (-><-) AND vertical (drop_gate / clam_gate) crush hazards FIRST
  for (const inst of hazardSim.instances) {
    const h = inst.spec;
    if (h.kind === 'crusher') {
      if (carYMax <= h.yBase + 0.25 || carYMin >= h.yBase + h.height - 0.15) continue;
      const along = h.corridorAxis === 'x' ? car.x - h.cx : car.z - h.cz;
      const across = h.moveAxis === 'x' ? car.x - h.cx : car.z - h.cz;
      if (Math.abs(along) <= h.jawLength * 0.5 + 0.75) {
        if (Math.abs(across) <= inst.gapMeters * 0.5 + 0.65 && inst.gapMeters < 1.84 && (inst.slamming || inst.phaseName === 'CLAMPED')) {
          crushed = { id: h.id, kind: 'crusher', axis: h.moveAxis, cx: h.cx, cz: h.cz };
          if (h.moveAxis === 'x') car.x = h.cx;
          else car.z = h.cz;
          car.vx = 0; car.vz = 0; car.speed = 0; car.syncCircles();
          return { impacts, crushed, nearMiss };
        }
      } else if (!inst.nearMissTriggered && Math.hypot(car.x - h.cx, car.z - h.cz) < 10.5 && inst.gapMeters < 5.0 && Math.abs(car.speed) > 10) {
        inst.nearMissTriggered = true;
        nearMiss = true;
      }
    } else if (h.kind === 'drop_gate' || h.kind === 'clam_gate') {
      if (carYMin >= h.yBase + 4.8 || carYMax <= h.yBase - 0.5) continue;
      const along = h.corridorAxis === 'x' ? car.x - h.cx : car.z - h.cz;
      const across = h.corridorAxis === 'x' ? car.z - h.cz : car.x - h.cx;
      if (Math.abs(along) <= h.thickness * 0.5 + 0.78 && Math.abs(across) <= h.width * 0.5) {
        if (inst.gapMeters < 1.32 && (inst.slamming || inst.phaseName === 'CLAMPED')) {
          crushed = { id: h.id, kind: h.kind, axis: 'y', cx: h.cx, cz: h.cz };
          car.vx = 0; car.vz = 0; car.speed = 0; car.syncCircles();
          return { impacts, crushed, nearMiss };
        }
      } else if (!inst.nearMissTriggered && Math.hypot(car.x - h.cx, car.z - h.cz) < 10.0 && inst.gapMeters < 2.2 && Math.abs(car.speed) > 10) {
        inst.nearMissTriggered = true;
        nearMiss = true;
      }
    }
  }

  // 2) Lift vehicle gracefully if driving over a rising floor wall just emerging under the tyres
  for (const inst of hazardSim.instances) {
    for (const b of inst.boxes) {
      if (!b.isRiser) continue;
      if (car.x >= b.minX && car.x <= b.maxX && car.z >= b.minZ && car.z <= b.maxZ) {
        if (b.yMax > car.y && b.yMax <= car.y + 0.52) {
          car.y = b.yMax;
          car.vy = Math.max(car.vy, 0);
        }
      }
    }
  }

  const collideBoxList = (boxes, isDynamic) => {
    const cMinY = car.y;
    const cMaxY = car.y + 1.45;
    for (const b of boxes) {
      if (cMaxY <= b.yMin + 0.25 || cMinY >= b.yMax - 0.15) continue;
      for (const c of car.circles) {
        const closestX = clamp(c.x, b.minX, b.maxX);
        const closestZ = clamp(c.z, b.minZ, b.maxZ);
        let nx = c.x - closestX;
        let nz = c.z - closestZ;
        let dist = Math.hypot(nx, nz);

        if (dist >= c.r) continue;
        if (dist < 1e-5) {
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
          const restitution = isDynamic ? 0.24 : 0.12;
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

  const collideOBBs = (obbs) => {
    const cMinY = car.y;
    const cMaxY = car.y + 1.45;
    for (const o of obbs) {
      if (cMaxY <= o.yMin + 0.25 || cMinY >= o.yMax - 0.15) continue;
      for (const c of car.circles) {
        const dx = c.x - o.cx;
        const dz = c.z - o.cz;
        // Transform circle center into rotated gate local space
        const lx = dx * o.cosA + dz * o.sinA;
        const lz = -dx * o.sinA + dz * o.cosA;
        const cxLoc = clamp(lx, -o.halfLen, o.halfLen);
        const czLoc = clamp(lz, -o.halfThick, o.halfThick);
        let lnx = lx - cxLoc;
        let lnz = lz - czLoc;
        let dist = Math.hypot(lnx, lnz);
        if (dist >= c.r) continue;

        if (dist < 1e-5) {
          const dA = Math.abs(o.halfThick - lz);
          const dB = Math.abs(-o.halfThick - lz);
          if (dA < dB) { lnx = 0; lnz = 1; dist = -dA; }
          else { lnx = 0; lnz = -1; dist = -dB; }
        } else {
          lnx /= dist;
          lnz /= dist;
        }

        // Rotate normal back to world XZ
        const nx = lnx * o.cosA - lnz * o.sinA;
        const nz = lnx * o.sinA + lnz * o.cosA;
        const pen = c.r - dist;
        car.x += nx * pen;
        car.z += nz * pen;
        car.syncCircles();

        // Linear velocity at contact radius from pivot
        const worldHitX = o.cx + (cxLoc * o.cosA - czLoc * o.sinA);
        const worldHitZ = o.cz + (cxLoc * o.sinA + czLoc * o.cosA);
        const rx = worldHitX - o.pivotX;
        const rz = worldHitZ - o.pivotZ;
        const gateVx = -o.angVel * rz;
        const gateVz = o.angVel * rx;

        const relVx = car.vx - gateVx;
        const relVz = car.vz - gateVz;
        const vn = relVx * nx + relVz * nz;
        if (vn < 0) {
          car.vx -= 1.24 * vn * nx;
          car.vz -= 1.24 * vn * nz;
          car.vx += gateVx * 0.25;
          car.vz += gateVz * 0.25;
          const hitStrength = -vn;
          if (hitStrength > 2.8) {
            impacts.push({ nx, nz, strength: hitStrength, kind: o.kind, x: worldHitX, z: worldHitZ });
          }
        }
      }
    }
  };

  for (let pass = 0; pass < 2; pass++) {
    collideBoxList(maze.wallBoxes, false);
    for (const inst of hazardSim.instances) {
      collideBoxList(inst.boxes, true);
      if (inst.obbs.length) collideOBBs(inst.obbs);
    }
  }

  return { impacts, crushed, nearMiss };
}
