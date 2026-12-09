// KineticHazards.js — kinematic evaluation & layered collision/crush solver for all 11
// colossal kinetic concrete wall mechanisms:
//   1. deadend_trap  — closing-in dead-end chamber (side walls + rear block surge inward!)
//   2. thin_pincer   — very thin [] concrete walls with BOTH ends slicing inward -> [] <-
//   3. wide_monolith — very wide [        ] colossal concrete blocks sweeping plazas
//   4. crusher       — opposing -><- heavy hydraulic rams
//   5. drop_gate     — overhead closing-down guillotine doors (vertical crush)
//   6. clam_gate     — dual upper drop-down + lower rise-up vertical jaws (vertical crush)
//   7. riser_wall    — fast-cycling floor up/down concrete walls
//   8. door          — fast-cycling horizontal sliding bulkhead doors (never permanently locked)
//   9. shifter       — tall lateral shifting concrete monoliths
//  10. wave_wall     — 3-fin staggered hydraulic slalom concrete waves
//  11. swing_gate    — 90-degree rotating concrete blast gates (exact 2D OBB collision)

import { HALF_CORRIDOR } from './MazeGenerator.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (t) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

export function evaluateCrusherCycle(u) {
  if (u < 0.50) return { gapRatio: 1.0, warning: 0.0, slamming: false, phaseName: 'OPEN' };
  if (u < 0.66) {
    const t = (u - 0.50) / 0.16;
    const shudder = Math.sin(t * Math.PI * 10) * 0.015 * t;
    return {
      gapRatio: clamp(0.96 - t * 0.06 + shudder, 0.85, 1.0),
      warning: 0.35 + 0.65 * Math.abs(Math.sin(t * Math.PI * 6)),
      slamming: false,
      phaseName: 'TELEGRAPH',
    };
  }
  if (u < 0.75) {
    const t = (u - 0.66) / 0.09;
    return { gapRatio: 0.90 + (0.018 - 0.90) * (t * t), warning: 1.0, slamming: true, phaseName: 'SLAMMING' };
  }
  if (u < 0.84) return { gapRatio: 0.018, warning: 1.0, slamming: false, phaseName: 'CLAMPED' };
  const t = (u - 0.84) / 0.16;
  return { gapRatio: 0.018 + (1.0 - 0.018) * sstep(t), warning: Math.max(0, 1 - t * 1.4), slamming: false, phaseName: 'RETRACT' };
}

export function evaluateDropGateCycle(u) {
  if (u < 0.50) return { clearRatio: 1.0, warning: 0.0, slamming: false, phaseName: 'OPEN' };
  if (u < 0.66) {
    const t = (u - 0.50) / 0.16;
    const shudder = Math.sin(t * Math.PI * 8) * 0.02 * t;
    return {
      clearRatio: clamp(0.95 - t * 0.08 + shudder, 0.82, 1.0),
      warning: 0.35 + 0.65 * Math.abs(Math.sin(t * Math.PI * 6)),
      slamming: false,
      phaseName: 'TELEGRAPH',
    };
  }
  if (u < 0.75) {
    const t = (u - 0.66) / 0.09;
    return { clearRatio: Math.max(0, 0.87 * (1 - t * t)), warning: 1.0, slamming: true, phaseName: 'SLAMMING' };
  }
  if (u < 0.84) return { clearRatio: 0.0, warning: 1.0, slamming: false, phaseName: 'CLAMPED' };
  const t = (u - 0.84) / 0.16;
  return { clearRatio: sstep(t), warning: Math.max(0, 1 - t * 1.3), slamming: false, phaseName: 'RETRACT' };
}

// Fast-cycling floor riser: stays flush OPEN 58% of cycle, briefly rises, lowers right back down
export function evaluateRiserCycle(u) {
  if (u < 0.56) return { riseRatio: 0.0, warning: 0.0 };
  if (u < 0.64) {
    const t = (u - 0.56) / 0.08;
    return { riseRatio: 0.03 * sstep(t), warning: 0.4 + 0.6 * Math.abs(Math.sin(t * Math.PI * 5)) };
  }
  if (u < 0.72) {
    const t = (u - 0.64) / 0.08;
    return { riseRatio: 0.03 + 0.97 * sstep(t), warning: 1.0 };
  }
  if (u < 0.84) return { riseRatio: 1.0, warning: 0.25 };
  const t = (u - 0.84) / 0.16;
  return { riseRatio: 1.0 - sstep(t), warning: 0.15 };
}

// Fast-cycling sliding door: wide OPEN 62% of cycle so paths never feel locked!
export function evaluateDoorCycle(u) {
  if (u < 0.62) return { openRatio: 1.0, warning: 0.0 };
  if (u < 0.74) return { openRatio: 1.0 - sstep((u - 0.62) / 0.12), warning: 1.0 };
  if (u < 0.84) return { openRatio: 0.0, warning: 0.3 };
  return { openRatio: sstep((u - 0.84) / 0.16), warning: 0.15 };
}

export class HazardSimulation {
  constructor(maze) {
    this.maze = maze;
    this.instances = maze.hazards.map((h) => ({
      spec: h,
      boxes: [],
      obbs: [],
      pincers: [],
      warning: 0,
      gapMeters: 16,
      bottomClear: 6,
      riserTopY: h.yBase,
      slamming: false,
      phaseName: 'OPEN',
      centerOffset: 0,
      swingAngle: 0,
      velX: 0,
      velZ: 0,
      nearMissTriggered: false,
      trapTriggered: false,
      trapTimer: 0,
    }));
  }

  update(time, dt, car = null) {
    const safeDt = Math.max(0.0005, dt || 0.016);
    for (const inst of this.instances) {
      const h = inst.spec;
      inst.boxes.length = 0;
      inst.obbs.length = 0;
      inst.pincers.length = 0;

      if (h.kind === 'deadend_trap') {
        // Trigger closing-in chamber immediately when vehicle enters inside OR run periodic cycle
        const carNear =
          car &&
          Math.abs(car.y - h.yBase) < 3.5 &&
          Math.hypot(car.x - h.cx, car.z - h.cz) < 15.5;
        if (carNear && !inst.trapTriggered) {
          inst.trapTriggered = true;
          inst.trapTimer = 0.01;
        }
        let u;
        if (inst.trapTriggered) {
          inst.trapTimer += safeDt;
          // 0..0.6s telegraph, 0.6..1.65s closing slam, 1.65..2.5s clamped, 2.5..3.5s reopen
          if (inst.trapTimer >= 3.5) {
            inst.trapTriggered = false;
            inst.trapTimer = 0;
            u = 0;
          } else {
            u = 0.50 + (inst.trapTimer / 3.5) * 0.50;
          }
        } else {
          u = (((time / h.period) + h.phase / (Math.PI * 2)) % 1 + 1) % 1;
        }

        const ev = evaluateCrusherCycle(u);
        const halfGap = 0.16 + (HALF_CORRIDOR - 0.34) * ev.gapRatio;
        const prevGap = inst.gapMeters;
        inst.gapMeters = halfGap * 2;
        const sideVel = ((prevGap - inst.gapMeters) * 0.5) / safeDt;
        inst.warning = ev.warning;
        inst.slamming = ev.slamming;
        inst.phaseName = ev.phaseName;
        if (ev.phaseName === 'OPEN') inst.nearMissTriggered = false;

        // Lateral walls slide inward toward centerline; rear block surges forward from closed back!
        const yMin = h.yBase;
        const yMax = h.yBase + h.height;
        const perpAxis = h.openDir.axis === 'z' ? 'x' : 'z';
        const forwardX = h.openDir.dx;
        const forwardZ = h.openDir.dz;
        // Back wall sits in direction -openDir; forward surge travels +openDir up to 7.1m inward!
        const pistonTravel = (1 - ev.gapRatio) * 6.8 + 0.28;
        const pistonCenterX = h.cx - forwardX * (HALF_CORRIDOR + h.pistonDepth * 0.5 - pistonTravel);
        const pistonCenterZ = h.cz - forwardZ * (HALF_CORRIDOR + h.pistonDepth * 0.5 - pistonTravel);

        if (perpAxis === 'x') {
          const minZ = h.cz - HALF_CORRIDOR;
          const maxZ = h.cz + HALF_CORRIDOR;
          inst.boxes.push(
            { minX: h.cx - halfGap - h.wallThickness, maxX: h.cx - halfGap, minZ, maxZ, yMin, yMax, vx: sideVel, vz: 0, kind: 'deadend_trap' },
            { minX: h.cx + halfGap, maxX: h.cx + halfGap + h.wallThickness, minZ, maxZ, yMin, yMax, vx: -sideVel, vz: 0, kind: 'deadend_trap' },
            {
              minX: h.cx - HALF_CORRIDOR + 0.2,
              maxX: h.cx + HALF_CORRIDOR - 0.2,
              minZ: pistonCenterZ - h.pistonDepth * 0.5,
              maxZ: pistonCenterZ + h.pistonDepth * 0.5,
              yMin, yMax, vx: 0, vz: forwardZ * 6.8, kind: 'deadend_piston',
            },
          );
        } else {
          const minX = h.cx - HALF_CORRIDOR;
          const maxX = h.cx + HALF_CORRIDOR;
          inst.boxes.push(
            { minX, maxX, minZ: h.cz - halfGap - h.wallThickness, maxZ: h.cz - halfGap, yMin, yMax, vx: 0, vz: sideVel, kind: 'deadend_trap' },
            { minX, maxX, minZ: h.cz + halfGap, maxZ: h.cz + halfGap + h.wallThickness, yMin, yMax, vx: 0, vz: -sideVel, kind: 'deadend_trap' },
            {
              minX: pistonCenterX - h.pistonDepth * 0.5,
              maxX: pistonCenterX + h.pistonDepth * 0.5,
              minZ: h.cz - HALF_CORRIDOR + 0.2,
              maxZ: h.cz + HALF_CORRIDOR - 0.2,
              yMin, yMax, vx: forwardX * 6.8, vz: 0, kind: 'deadend_piston',
            },
          );
        }
      } else if (h.kind === 'thin_pincer') {
        // 3 razor-thin [] concrete blades whose BOTH ends rapidly slice inward -> [] <-!
        const yMin = h.yBase - 3.0; // reaches below multi-lane trenches too!
        const yMax = h.yBase + h.height;
        for (let f = 0; f < h.bladeCount; f++) {
          const shift = (f - (h.bladeCount - 1) * 0.5) * h.bladeSpacing;
          const u = (((time / h.period) + (h.phase + f * 0.72) / (Math.PI * 2)) % 1 + 1) % 1;
          const ev = evaluateCrusherCycle(u);
          const halfGap = 0.04 + (HALF_CORRIDOR - 0.12) * ev.gapRatio;
          const bCx = h.corridorAxis === 'x' ? h.cx + shift : h.cx;
          const bCz = h.corridorAxis === 'z' ? h.cz + shift : h.cz;
          inst.pincers.push({ cx: bCx, cz: bCz, halfGap, warning: ev.warning, slamming: ev.slamming, phaseName: ev.phaseName });

          if (h.moveAxis === 'x') {
            const minZ = bCz - h.bladeThickness * 0.5;
            const maxZ = bCz + h.bladeThickness * 0.5;
            inst.boxes.push(
              { minX: bCx - halfGap - h.bladeSpan, maxX: bCx - halfGap, minZ, maxZ, yMin, yMax, vx: 0, vz: 0, kind: 'thin_pincer' },
              { minX: bCx + halfGap, maxX: bCx + halfGap + h.bladeSpan, minZ, maxZ, yMin, yMax, vx: 0, vz: 0, kind: 'thin_pincer' },
            );
          } else {
            const minX = bCx - h.bladeThickness * 0.5;
            const maxX = bCx + h.bladeThickness * 0.5;
            inst.boxes.push(
              { minX, maxX, minZ: bCz - halfGap - h.bladeSpan, maxZ: bCz - halfGap, yMin, yMax, vx: 0, vz: 0, kind: 'thin_pincer' },
              { minX, maxX, minZ: bCz + halfGap, maxZ: bCz + halfGap + h.bladeSpan, yMin, yMax, vx: 0, vz: 0, kind: 'thin_pincer' },
            );
          }
        }
        inst.gapMeters = Math.min(...inst.pincers.map((p) => p.halfGap * 2));
        inst.warning = Math.max(...inst.pincers.map((p) => p.warning));
      } else if (h.kind === 'crusher') {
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
          minX: h.cx - w * 0.5, maxX: h.cx + w * 0.5,
          minZ: h.cz - d * 0.5, maxZ: h.cz + d * 0.5,
          yMin, yMax, vx: 0, vz: 0, kind: 'drop_gate',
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
          minX: h.cx - w * 0.5, maxX: h.cx + w * 0.5,
          minZ: h.cz - d * 0.5, maxZ: h.cz + d * 0.5,
          yMin: h.yBase - h.maxHeight, yMax: inst.riserTopY,
          vx: 0, vz: 0, kind: 'riser_wall', isRiser: true,
        });
      } else if (h.kind === 'door') {
        const u = (((time / h.period) + h.phase / (Math.PI * 2)) % 1 + 1) % 1;
        const ev = evaluateDoorCycle(u);
        inst.warning = ev.warning;
        const yMin = h.yBase;
        const yMax = h.yBase + h.height;
        const thick = h.doorThickness;

        if (h.isDouble) {
          const halfGap = 0.04 + (HALF_CORRIDOR - 0.15) * ev.openRatio;
          const leafSpan = HALF_CORRIDOR + 0.5;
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
          const slide = ev.openRatio * (HALF_CORRIDOR * 2);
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
      } else if (h.kind === 'shifter' || h.kind === 'wide_monolith') {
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
          kind: h.kind,
        });
      } else if (h.kind === 'wave_wall') {
        const omega = (Math.PI * 2) / h.period;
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
            minX: fx - halfW, maxX: fx + halfW,
            minZ: fz - halfD, maxZ: fz + halfD,
            yMin: h.yBase, yMax: h.yBase + h.height,
            vx: h.moveAxis === 'x' ? vel : 0, vz: h.moveAxis === 'z' ? vel : 0,
            kind: 'wave_wall',
          });
        }
      } else if (h.kind === 'swing_gate') {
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
        inst.obbs.push({
          cx: h.pivotX + dirX * (h.armLength * 0.5),
          cz: h.pivotZ + dirZ * (h.armLength * 0.5),
          pivotX: h.pivotX, pivotZ: h.pivotZ,
          cosA: dirX, sinA: dirZ,
          halfLen: h.armLength * 0.5, halfThick: h.thickness * 0.5,
          yMin: h.yBase, yMax: h.yBase + h.height,
          angVel, kind: 'swing_gate',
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

  // 1) Check crushers, deadend traps, thin pincer blades, & vertical overhead slabs FIRST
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
      } else if (!inst.nearMissTriggered && Math.hypot(car.x - h.cx, car.z - h.cz) < 12 && inst.gapMeters < 5.0 && Math.abs(car.speed) > 10) {
        inst.nearMissTriggered = true;
        nearMiss = true;
      }
    } else if (h.kind === 'deadend_trap') {
      if (carYMax <= h.yBase + 0.25 || carYMin >= h.yBase + h.height - 0.15) continue;
      const perpAxis = h.openDir.axis === 'z' ? 'x' : 'z';
      const alongDist = h.openDir.axis === 'z' ? Math.abs(car.z - h.cz) : Math.abs(car.x - h.cx);
      const acrossDist = perpAxis === 'x' ? Math.abs(car.x - h.cx) : Math.abs(car.z - h.cz);
      if (alongDist <= HALF_CORRIDOR && acrossDist <= inst.gapMeters * 0.5 + 0.75) {
        if (inst.gapMeters < 1.95 && (inst.slamming || inst.phaseName === 'CLAMPED')) {
          crushed = { id: h.id, kind: 'deadend_trap', axis: perpAxis, cx: h.cx, cz: h.cz };
          if (perpAxis === 'x') car.x = h.cx;
          else car.z = h.cz;
          car.vx = 0; car.vz = 0; car.speed = 0; car.syncCircles();
          return { impacts, crushed, nearMiss };
        }
      }
    } else if (h.kind === 'thin_pincer') {
      if (carYMax <= h.yBase - 3.0 || carYMin >= h.yBase + h.height - 0.15) continue;
      for (const p of inst.pincers) {
        const along = h.corridorAxis === 'x' ? car.x - p.cx : car.z - p.cz;
        const across = h.moveAxis === 'x' ? car.x - p.cx : car.z - p.cz;
        if (Math.abs(along) <= h.bladeThickness * 0.5 + 0.95 && Math.abs(across) <= p.halfGap + 0.65) {
          if (p.halfGap * 2 < 1.85 && (p.slamming || p.phaseName === 'CLAMPED')) {
            crushed = { id: h.id, kind: 'thin_pincer', axis: h.moveAxis, cx: p.cx, cz: p.cz };
            if (h.moveAxis === 'x') car.x = p.cx;
            else car.z = p.cz;
            car.vx = 0; car.vz = 0; car.speed = 0; car.syncCircles();
            return { impacts, crushed, nearMiss };
          }
        }
      }
    } else if (h.kind === 'drop_gate' || h.kind === 'clam_gate') {
      if (carYMin >= h.yBase + 6.0 || carYMax <= h.yBase - 0.5) continue;
      const along = h.corridorAxis === 'x' ? car.x - h.cx : car.z - h.cz;
      const across = h.corridorAxis === 'x' ? car.z - h.cz : car.x - h.cx;
      if (Math.abs(along) <= h.thickness * 0.5 + 0.85 && Math.abs(across) <= h.width * 0.5) {
        if (inst.gapMeters < 1.35 && (inst.slamming || inst.phaseName === 'CLAMPED')) {
          crushed = { id: h.id, kind: h.kind, axis: 'y', cx: h.cx, cz: h.cz };
          car.vx = 0; car.vz = 0; car.speed = 0; car.syncCircles();
          return { impacts, crushed, nearMiss };
        }
      } else if (!inst.nearMissTriggered && Math.hypot(car.x - h.cx, car.z - h.cz) < 12 && inst.gapMeters < 2.3 && Math.abs(car.speed) > 10) {
        inst.nearMissTriggered = true;
        nearMiss = true;
      }
    }
  }

  // 2) Ride cleanly onto lifting riser slabs
  for (const inst of hazardSim.instances) {
    for (const b of inst.boxes) {
      if (!b.isRiser) continue;
      if (car.x >= b.minX && car.x <= b.maxX && car.z >= b.minZ && car.z <= b.maxZ) {
        if (b.yMax > car.y && b.yMax <= car.y + 0.55) {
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

        const nx = lnx * o.cosA - lnz * o.sinA;
        const nz = lnx * o.sinA + lnz * o.cosA;
        const pen = c.r - dist;
        car.x += nx * pen;
        car.z += nz * pen;
        car.syncCircles();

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
