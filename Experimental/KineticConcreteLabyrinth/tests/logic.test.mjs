// logic.test.mjs — comprehensive procedural, topological, surface, kinetic, and crush verification
// across 20 random seeds for Kinetic Concrete Labyrinth.

import assert from 'node:assert/strict';
import {
  DECK_HEIGHTS,
  generateLabyrinth,
  sampleSurface,
  sectorCenter,
} from '../src/MazeGenerator.js';
import { HazardSimulation, resolveMazeCollisions } from '../src/KineticHazards.js';

let passed = 0;
const ok = (msg) => {
  passed++;
  console.log(`PASS  ${msg}`);
};

// Helper: verify graph reachability from every entrance to every exit over actual carved edges
function verifyConnectivity(maze) {
  const crossingMap = new Map(maze.crossings.map((c) => [`${c.gx},${c.gz}`, c]));
  const termFor = (gx, gz, axis) => {
    const c = crossingMap.get(`${gx},${gz}`);
    if (!c) return `${gx},${gz}:flat`;
    return `${gx},${gz}:${axis === c.overAxis ? 'over' : 'under'}`;
  };

  const adj = new Map();
  const link = (a, b) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push(b);
    adj.get(b).push(a);
  };

  for (const e of maze.openEdges) {
    assert.ok(Math.abs(e.da - e.db) <= 1, `Edge ${e.key} step |${e.da}-${e.db}| must be <= 1 for drivable ramp`);
    const ta = termFor(e.ax, e.az, e.dirAtoB.axis);
    const tb = termFor(e.bx, e.bz, e.dirAtoB.axis);
    link(ta, tb);
  }

  for (const ent of maze.entrances) {
    const seen = new Set([ent.terminalId]);
    const q = [ent.terminalId];
    while (q.length) {
      const u = q.shift();
      for (const v of adj.get(u) || []) {
        if (!seen.has(v)) {
          seen.add(v);
          q.push(v);
        }
      }
    }
    for (const ex of maze.exits) {
      assert.ok(
        seen.has(ex.terminalId),
        `Seed ${maze.seed}: Entrance ${ent.id} (${ent.terminalId}) must reach Exit ${ex.id} (${ex.terminalId})`,
      );
    }
  }
}

// 1) Verify 20 distinct seeds across 9x9 and 7x7 grids
const signatures = new Set();
let totalRamps = 0;
let totalSlopedTunnels = 0;
let totalCrossings = 0;

for (let i = 0; i < 20; i++) {
  const seed = 100500 + i * 7919;
  const gridN = i % 3 === 0 ? 7 : 9;
  const maze = generateLabyrinth(seed, gridN);

  assert.ok(maze.entrances.length >= 3, 'Multiple entrances present');
  assert.ok(maze.exits.length >= 3, 'Multiple exits present');

  const decksUsed = new Set(maze.surfaces.map((s) => s.deck));
  assert.ok(decksUsed.size >= 2, `Seed ${seed} has varying vertical levels (${[...decksUsed]})`);

  const ramps = maze.surfaces.filter((s) => s.isRamp);
  assert.ok(ramps.length >= 2, `Seed ${seed} has inclining/declining ramps (${ramps.length})`);
  totalRamps += ramps.length;

  assert.ok(maze.tunnels.length >= 3, `Seed ${seed} has concrete tunnels (${maze.tunnels.length})`);
  totalSlopedTunnels += maze.tunnels.filter((t) => t.isRamp).length;
  assert.ok(maze.crossings.length >= 2, `Seed ${seed} has multi-level overpass/underpass crossings`);
  totalCrossings += maze.crossings.length;

  const doors = maze.hazards.filter((h) => h.kind === 'door');
  const shifters = maze.hazards.filter((h) => h.kind === 'shifter');
  const crushers = maze.hazards.filter((h) => h.kind === 'crusher');
  const dropGates = maze.hazards.filter((h) => h.kind === 'drop_gate');
  const clamGates = maze.hazards.filter((h) => h.kind === 'clam_gate');
  const risers = maze.hazards.filter((h) => h.kind === 'riser_wall');
  const swings = maze.hazards.filter((h) => h.kind === 'swing_gate');
  const waves = maze.hazards.filter((h) => h.kind === 'wave_wall');

  assert.ok(doors.length >= 3, `Seed ${seed} has sliding doors (${doors.length})`);
  assert.ok(shifters.length >= 3, `Seed ${seed} has shifting monoliths (${shifters.length})`);
  assert.ok(crushers.length >= 3, `Seed ${seed} has -><- crusher jaws (${crushers.length})`);
  assert.ok(dropGates.length >= 3, `Seed ${seed} has overhead closing-down drop gates (${dropGates.length})`);
  assert.ok(clamGates.length >= 2, `Seed ${seed} has vertical clam gates (${clamGates.length})`);
  assert.ok(risers.length >= 3, `Seed ${seed} has up/down floor riser walls (${risers.length})`);
  assert.ok(swings.length >= 2, `Seed ${seed} has rotating swing blast gates (${swings.length})`);
  assert.ok(waves.length >= 2, `Seed ${seed} has 3-fin wave walls (${waves.length})`);
  if (gridN === 9) {
    assert.ok(maze.hazards.length >= 44, `9x9 seed ${seed} packs abundant moving walls (${maze.hazards.length})`);
  }

  // Ensure every moving hazard respects >= 20m spawn buffer from entrances
  for (const h of maze.hazards) {
    for (const ent of maze.entrances) {
      assert.ok(
        Math.hypot(h.cx - ent.spawnX, h.cz - ent.spawnZ) > 20,
        `Hazard ${h.id} maintains safe spawn buffer from ${ent.id}`,
      );
    }
  }

  verifyConnectivity(maze);

  // Verify every entrance spawn sits on its drivable surface apron
  for (const ent of maze.entrances) {
    const s = sampleSurface(maze, ent.spawnX, ent.spawnZ, ent.y + 0.4);
    assert.ok(s.surface !== null && Math.abs(s.y - ent.y) < 0.05, `Entrance ${ent.id} spawn sits cleanly on apron`);
  }
  // Verify every exit portal sits on its drivable exit apron
  for (const ex of maze.exits) {
    const s = sampleSurface(maze, ex.portalX, ex.portalZ, ex.y + 0.4);
    assert.ok(s.surface !== null && Math.abs(s.y - ex.y) < 0.05, `Exit ${ex.id} portal sits cleanly on apron`);
  }

  signatures.add(`${maze.openEdges.map((e) => e.key).join(';')}|${maze.crossings.map((c) => `${c.gx},${c.gz}`).join(';')}`);
}
assert.equal(signatures.size, 20, 'All 20 procedural iterations generated unique layouts');
ok(`20 procedural seeds verified unique & 100% solvable (${totalRamps} ramps, ${totalSlopedTunnels} sloped tunnels, ${totalCrossings} 2-level crossings)`);

// 2) Verify Overpass vs Underpass independent surface sampling & vertical wall layering
{
  const maze = generateLabyrinth(240815, 9);
  const cross = maze.crossings[0];
  const center = sectorCenter(cross.gx, cross.gz, maze.gridN);
  const underY = DECK_HEIGHTS[cross.underDeck];
  const overY = DECK_HEIGHTS[cross.overDeck];

  const sampleLow = sampleSurface(maze, center.x, center.z, underY + 0.2);
  const sampleHigh = sampleSurface(maze, center.x, center.z, overY + 0.2);
  assert.ok(Math.abs(sampleLow.y - underY) < 0.05, `Lower underpass samples at ${sampleLow.y}m (expected ${underY}m)`);
  assert.ok(sampleLow.ceilH !== null && sampleLow.ceilH < overY, 'Underpass exposes solid overpass ceiling height');
  assert.ok(Math.abs(sampleHigh.y - overY) < 0.05, `Upper overpass samples at ${sampleHigh.y}m (expected ${overY}m)`);
  assert.equal(sampleHigh.ceilH, null, 'Upper overpass deck has open sky above');
  ok(`Overpass (${overY}m) over Underpass tunnel (${underY}m) surface isolation verified`);
}

// 3) Verify Sliding Door, Shifting Wall & -><- Crusher Jaw kinematics + actual vehicle crush physics
{
  const maze = generateLabyrinth(777333, 9);
  const sim = new HazardSimulation(maze);

  const doorInst = sim.instances.find((q) => q.spec.kind === 'door');
  const shifterInst = sim.instances.find((q) => q.spec.kind === 'shifter');
  const crusherInst = sim.instances.find((q) => q.spec.kind === 'crusher');

  let minDoorGap = Infinity, maxDoorGap = -Infinity;
  let minShiftX = Infinity, maxShiftX = -Infinity;
  let minCrushGap = Infinity, maxCrushGap = -Infinity;
  let sawCrushed = false;
  let sawOpenPass = false;

  for (let t = 0; t <= 8.0; t += 0.05) {
    sim.update(t, 0.05);
    minDoorGap = Math.min(minDoorGap, doorInst.gapMeters);
    maxDoorGap = Math.max(maxDoorGap, doorInst.gapMeters);
    minShiftX = Math.min(minShiftX, shifterInst.centerOffset);
    maxShiftX = Math.max(maxShiftX, shifterInst.centerOffset);
    minCrushGap = Math.min(minCrushGap, crusherInst.gapMeters);
    maxCrushGap = Math.max(maxCrushGap, crusherInst.gapMeters);

    const makeTestCar = () => ({
      x: crusherInst.spec.cx,
      z: crusherInst.spec.cz,
      y: crusherInst.spec.yBase,
      vx: 0,
      vz: 0,
      speed: 12,
      circles: [
        { x: crusherInst.spec.cx, z: crusherInst.spec.cz + 1.0, r: 0.94 },
        { x: crusherInst.spec.cx, z: crusherInst.spec.cz - 1.0, r: 0.94 },
      ],
      syncCircles() {
        this.circles[0].x = this.x; this.circles[0].z = this.z + 1.0;
        this.circles[1].x = this.x; this.circles[1].z = this.z - 1.0;
      },
    });

    const car = makeTestCar();
    const res = resolveMazeCollisions(car, maze, sim);
    if (crusherInst.phaseName === 'OPEN' && crusherInst.gapMeters > 8.0 && !res.crushed) {
      sawOpenPass = true;
    }
    if (res.crushed) {
      sawCrushed = true;
    }
  }

  assert.ok(maxDoorGap > 8.0 && minDoorGap < 0.6, `Sliding door sweeps cleanly (${minDoorGap.toFixed(2)}m .. ${maxDoorGap.toFixed(2)}m)`);
  assert.ok(maxShiftX - minShiftX > 7.5, `Shifting monolith wall sweeps across junction (${minShiftX.toFixed(2)}m .. ${maxShiftX.toFixed(2)}m)`);
  assert.ok(maxCrushGap > 10.0 && minCrushGap < 0.6, `-><- Crusher jaws close violently (${minCrushGap.toFixed(2)}m .. ${maxCrushGap.toFixed(2)}m)`);
  assert.ok(sawOpenPass, 'Vehicle drives cleanly through -><- jaws when open');
  assert.ok(sawCrushed, 'Slow/stopped vehicle caught between closing -><- jaws is crushed');
  ok('Moving doors, shifting walls, and lethal -><- crusher jaws verified');
}

// 4) Verify continuous ramp climb/decline heights & multi-level wall height isolation
{
  const maze = generateLabyrinth(240815, 9);
  const ramp = maze.surfaces.find((s) => s.isRamp && s.hb > s.ha);
  assert.ok(ramp, 'Ascending ramp found');
  let prevY = ramp.ha;
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const x = ramp.axis === 'x' ? ramp.minX + 0.3 + (ramp.maxX - ramp.minX - 0.6) * t : (ramp.minX + ramp.maxX) * 0.5;
    const z = ramp.axis === 'z' ? ramp.minZ + 0.3 + (ramp.maxZ - ramp.minZ - 0.6) * t : (ramp.minZ + ramp.maxZ) * 0.5;
    const s = sampleSurface(maze, x, z, prevY);
    assert.ok(s.y >= prevY - 0.05 && s.y <= ramp.hb + 0.05, `Ramp height rises monotonically (${s.y.toFixed(2)}m)`);
    prevY = s.y;
  }
  assert.ok(Math.abs(prevY - ramp.hb) < 0.25, `Ramp reaches upper deck smoothly (${prevY.toFixed(2)}m vs ${ramp.hb}m)`);

  // Ensure car on Overpass deck is NOT blocked by lower Underpass lateral walls underneath
  const cross = maze.crossings[0];
  const center = sectorCenter(cross.gx, cross.gz, maze.gridN);
  const sim = new HazardSimulation(maze);
  const overCar = {
    x: center.x,
    z: center.z,
    y: DECK_HEIGHTS[cross.overDeck],
    vx: 10,
    vz: 10,
    speed: 14,
    circles: [
      { x: center.x, z: center.z + 1.0, r: 0.94 },
      { x: center.x, z: center.z - 1.0, r: 0.94 },
    ],
    syncCircles() {
      this.circles[0].x = this.x; this.circles[0].z = this.z + 1.0;
      this.circles[1].x = this.x; this.circles[1].z = this.z - 1.0;
    },
  };
  const colRes = resolveMazeCollisions(overCar, maze, sim);
  assert.equal(colRes.impacts.length, 0, 'Vehicle on Overpass deck drives unimpeded above Underpass tunnel walls');
  ok(`Continuous ramp grade (${ramp.ha}m -> ${ramp.hb}m) & 3D wall isolation verified`);
}

// 5) Verify the 5 new moving designs: drop_gate, clam_gate, riser_wall, swing_gate, wave_wall
{
  const maze = generateLabyrinth(777333, 9);
  const sim = new HazardSimulation(maze);

  const dropInst = sim.instances.find((q) => q.spec.kind === 'drop_gate');
  const clamInst = sim.instances.find((q) => q.spec.kind === 'clam_gate');
  const riserInst = sim.instances.find((q) => q.spec.kind === 'riser_wall');
  const swingInst = sim.instances.find((q) => q.spec.kind === 'swing_gate');
  const waveInst = sim.instances.find((q) => q.spec.kind === 'wave_wall');

  assert.ok(dropInst && clamInst && riserInst && swingInst && waveInst, 'All 5 new kinetic hazard instances present');

  let dropMinClear = Infinity, dropMaxClear = -Infinity, sawDropCrush = false;
  let clamMinGap = Infinity, clamMaxGap = -Infinity, sawClamCrush = false;
  let riserMinTop = Infinity, riserMaxTop = -Infinity;
  let swingMinAng = Infinity, swingMaxAng = -Infinity, sawSwingBounce = false;
  let sawWaveMultiFin = false;

  const makeCarAt = (x, z, y) => ({
    x, z, y, vx: 6, vz: 6, speed: 8,
    circles: [{ x, z: z + 0.9, r: 0.94 }, { x, z: z - 0.9, r: 0.94 }],
    syncCircles() {
      this.circles[0].x = this.x; this.circles[0].z = this.z + 0.9;
      this.circles[1].x = this.x; this.circles[1].z = this.z - 0.9;
    },
  });

  for (let t = 0; t <= 9.0; t += 0.05) {
    sim.update(t, 0.05);

    dropMinClear = Math.min(dropMinClear, dropInst.bottomClear);
    dropMaxClear = Math.max(dropMaxClear, dropInst.bottomClear);
    const dropRes = resolveMazeCollisions(makeCarAt(dropInst.spec.cx, dropInst.spec.cz, dropInst.spec.yBase), maze, sim);
    if (dropRes.crushed && dropRes.crushed.axis === 'y') sawDropCrush = true;

    clamMinGap = Math.min(clamMinGap, clamInst.gapMeters);
    clamMaxGap = Math.max(clamMaxGap, clamInst.gapMeters);
    const clamRes = resolveMazeCollisions(makeCarAt(clamInst.spec.cx, clamInst.spec.cz, clamInst.spec.yBase), maze, sim);
    if (clamRes.crushed && clamRes.crushed.axis === 'y') sawClamCrush = true;

    riserMinTop = Math.min(riserMinTop, riserInst.riserTopY - riserInst.spec.yBase);
    riserMaxTop = Math.max(riserMaxTop, riserInst.riserTopY - riserInst.spec.yBase);

    swingMinAng = Math.min(swingMinAng, swingInst.swingAngle);
    swingMaxAng = Math.max(swingMaxAng, swingInst.swingAngle);
    const o = swingInst.obbs[0];
    if (o) {
      const sCar = makeCarAt(o.cx, o.cz, swingInst.spec.yBase);
      const sRes = resolveMazeCollisions(sCar, maze, sim);
      if (sRes.impacts.length > 0 || Math.hypot(sCar.x - o.cx, sCar.z - o.cz) > 0.1) sawSwingBounce = true;
    }

    if (waveInst.boxes.length === 3) {
      const centers = waveInst.boxes.map((b) =>
        waveInst.spec.moveAxis === 'x' ? (b.minX + b.maxX) * 0.5 : (b.minZ + b.maxZ) * 0.5,
      );
      if (Math.max(...centers) - Math.min(...centers) > 1.2) sawWaveMultiFin = true;
    }
  }

  assert.ok(dropMaxClear > 4.0 && dropMinClear < 0.1, `drop_gate slams top-down (${dropMinClear.toFixed(2)}m .. ${dropMaxClear.toFixed(2)}m)`);
  assert.ok(sawDropCrush, 'drop_gate triggers vertical ("y") crush under closing overhead slab');
  assert.ok(clamMaxGap > 4.0 && clamMinGap < 0.25, `clam_gate clamps vertically (${clamMinGap.toFixed(2)}m .. ${clamMaxGap.toFixed(2)}m)`);
  assert.ok(sawClamCrush, 'clam_gate triggers vertical ("y") crush between top/bottom slabs');
  assert.ok(
    riserMinTop < 0.05 && riserMaxTop >= riserInst.spec.maxHeight - 0.05 && riserMaxTop >= 3.65,
    `riser_wall moves up & down out of pit (${riserMinTop.toFixed(2)}m .. ${riserMaxTop.toFixed(2)}m / target ${riserInst.spec.maxHeight.toFixed(2)}m)`,
  );
  assert.ok(swingMaxAng - swingMinAng > 0.9 && sawSwingBounce, 'swing_gate rotates & deflects via 2D OBB');
  assert.ok(sawWaveMultiFin, 'wave_wall operates 3 staggered oscillating concrete fins');
  ok('All 5 new kinetic designs (drop_gate, clam_gate, riser_wall, swing_gate, wave_wall) verified');
}

console.log(`\nALL ${passed} CONCRETE LABYRINTH CHECKS PASSED`);
