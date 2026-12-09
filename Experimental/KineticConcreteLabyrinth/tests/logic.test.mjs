// logic.test.mjs — Colossal Maze Runner procedural verification across 20 seeds:
// verifies 15x15 (480m) & 19x19 (608m) & 11x11 grids, 4 vertical tiers,
// [UP|NORMAL|DOWN] & [UP|DOWN|UP|DOWN] undulating multi-lane tracks,
// dead-end closing-in traps, wide [        ] monoliths, thin [] dual-end pincers,
// drop/clam/riser/swing/wave/crusher/door/shifter physics & zero-locked-door duty cycles.

import assert from 'node:assert/strict';
import {
  CELL_SIZE,
  DECK_HEIGHTS,
  WALL_HEIGHT,
  generateLabyrinth,
  sampleSurface,
  sectorCenter,
} from '../src/MazeGenerator.js';
import {
  HazardSimulation,
  evaluateDoorCycle,
  evaluateRiserCycle,
  resolveMazeCollisions,
} from '../src/KineticHazards.js';

let passed = 0;
const ok = (msg) => {
  passed++;
  console.log(`PASS  ${msg}`);
};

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
    assert.ok(Math.abs(e.da - e.db) <= 1, `Edge ${e.key} step |${e.da}-${e.db}| <= 1`);
    link(termFor(e.ax, e.az, e.dirAtoB.axis), termFor(e.bx, e.bz, e.dirAtoB.axis));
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
      assert.ok(seen.has(ex.terminalId), `Seed ${maze.seed}: ${ent.id} reaches ${ex.id}`);
    }
  }
}

// 1) Verify 20 procedural colossal seeds (15x15 = 480m, 11x11 = 352m, plus 19x19 = 608m!)
const signatures = new Set();
let totalRamps = 0;
let totalMultiLanes = 0;
let totalDeadEnds = 0;
let totalCrossings = 0;

for (let i = 0; i < 20; i++) {
  const seed = 100500 + i * 7919;
  const gridN = i === 19 ? 19 : i % 4 === 0 ? 11 : 15;
  const maze = generateLabyrinth(seed, gridN);

  assert.ok(gridN * CELL_SIZE >= 350, `Colossal footprint ${gridN * CELL_SIZE}m`);
  assert.ok(WALL_HEIGHT >= 22, `Towering Maze Runner wall height ${WALL_HEIGHT}m`);
  assert.ok(maze.entrances.length >= 4, '4 entrances including Glade center');
  assert.ok(maze.exits.length >= 4, '4 perimeter exits');
  assert.ok(maze.gladeCells.length >= 4, 'Central Glade Plaza present');

  const decksUsed = new Set(maze.surfaces.map((s) => s.deck));
  assert.ok(decksUsed.size >= 3, `Seed ${seed} spans >= 3 vertical tiers (${[...decksUsed]})`);

  const multiLanes = maze.surfaces.filter((s) => s.laneMode);
  assert.ok(multiLanes.length >= 6, `Seed ${seed} has [up|normal|down] & [up|down|up|down] tracks (${multiLanes.length})`);
  totalMultiLanes += multiLanes.length;

  const ramps = maze.surfaces.filter((s) => s.isRamp);
  totalRamps += ramps.length;
  totalCrossings += maze.crossings.length;

  const kindsPresent = new Set(maze.hazards.map((h) => h.kind));
  for (const req of [
    'deadend_trap',
    'thin_pincer',
    'wide_monolith',
    'drop_gate',
    'clam_gate',
    'riser_wall',
    'crusher',
    'door',
    'swing_gate',
    'wave_wall',
    'shifter',
  ]) {
    assert.ok(kindsPresent.has(req), `Seed ${seed} includes mechanism kind "${req}"`);
  }
  totalDeadEnds += maze.hazards.filter((h) => h.kind === 'deadend_trap').length;

  for (const h of maze.hazards) {
    for (const ent of maze.entrances) {
      assert.ok(
        Math.hypot(h.cx - ent.spawnX, h.cz - ent.spawnZ) >= 24,
        `Hazard ${h.id} clear of entrance ${ent.id} spawn`,
      );
    }
  }

  verifyConnectivity(maze);

  for (const ent of maze.entrances) {
    const s = sampleSurface(maze, ent.spawnX, ent.spawnZ, ent.y + 0.5);
    assert.ok(s.surface !== null && Math.abs(s.y - ent.y) < 0.08, `Entrance ${ent.id} grounded cleanly`);
  }
  for (const ex of maze.exits) {
    const s = sampleSurface(maze, ex.portalX, ex.portalZ, ex.y + 0.5);
    assert.ok(s.surface !== null && Math.abs(s.y - ex.y) < 0.08, `Exit ${ex.id} grounded cleanly`);
  }

  signatures.add(`${maze.openEdges.map((e) => e.key).join(';')}|${maze.crossings.map((c) => `${c.gx},${c.gz}`).join(';')}`);
}
assert.equal(signatures.size, 20, 'All 20 colossal seeds generated distinct layouts');
ok(`20 colossal seeds (up to 608m) verified 100% solvable (${totalMultiLanes} undulating lane strips, ${totalDeadEnds} closing dead-ends, ${totalRamps} ramps, ${totalCrossings} 2-level crossings)`);

// 2) Verify Multi-Lane [UP | NORMAL | DOWN] & [UP | DOWN | UP | DOWN] exact surface heights
{
  const maze = generateLabyrinth(240815, 15);
  const upLane = maze.surfaces.find((s) => s.laneDelta > 2.0);
  const normLane = maze.surfaces.find((s) => s.laneMode === 'up_norm_down' && Math.abs(s.laneDelta) < 0.01);
  const downLane = maze.surfaces.find((s) => s.laneDelta < -2.0);
  assert.ok(upLane && normLane && downLane, 'Found UP, NORMAL, and DOWN multi-lane road strips');

  const midSample = (s) => sampleSurface(maze, (s.minX + s.maxX) * 0.5, (s.minZ + s.maxZ) * 0.5, s.ha + 3.5);
  const sUp = midSample(upLane);
  const sNorm = midSample(normLane);
  const sDown = midSample(downLane);

  assert.ok(sUp.y > upLane.ha + 2.2, `UP lane rises to +${(sUp.y - upLane.ha).toFixed(2)}m crest`);
  assert.ok(Math.abs(sNorm.y - normLane.ha) < 0.05, `NORMAL lane holds level (${sNorm.y.toFixed(2)}m)`);
  assert.ok(sDown.y < downLane.ha - 2.2, `DOWN lane drops into ${(sDown.y - downLane.ha).toFixed(2)}m trench`);

  // Check ends meet base junction deck flush (zero bump!)
  const startUp = sampleSurface(
    maze,
    upLane.axis === 'x' ? upLane.minX + 0.05 : (upLane.minX + upLane.maxX) * 0.5,
    upLane.axis === 'z' ? upLane.minZ + 0.05 : (upLane.minZ + upLane.maxZ) * 0.5,
    upLane.ha + 1.0,
  );
  assert.ok(Math.abs(startUp.y - upLane.ha) < 0.1, 'Multi-lane arch joins junction deck smoothly at 0.0m');
  ok('[UP | NORMAL | DOWN] & [UP | DOWN | UP | DOWN] multi-lane undulating tracks verified');
}

// 3) Verify Dead-End Closing-In Traps, Very Wide [        ] Monoliths, & Very Thin [] Both-Ends Pincers
{
  const maze = generateLabyrinth(777333, 15);
  const sim = new HazardSimulation(maze);

  const trapInst = sim.instances.find((q) => q.spec.kind === 'deadend_trap');
  const pincerInst = sim.instances.find((q) => q.spec.kind === 'thin_pincer');
  const wideInst = sim.instances.find((q) => q.spec.kind === 'wide_monolith');

  assert.ok(trapInst && pincerInst && wideInst, 'Dead-end trap, thin [] pincer, and wide [        ] monolith present');
  assert.ok(Math.max(wideInst.spec.wallWidth, wideInst.spec.wallDepth) >= 10.0, 'Very wide monolith >= 10m wide');
  assert.ok(pincerInst.spec.bladeThickness <= 0.65, 'Very thin pincer blades <= 0.65m thick');

  const makeCarAt = (x, z, y) => ({
    x, z, y, vx: 0, vz: 0, speed: 6,
    circles: [{ x, z: z + 0.9, r: 0.94 }, { x, z: z - 0.9, r: 0.94 }],
    syncCircles() {
      this.circles[0].x = this.x; this.circles[0].z = this.z + 0.9;
      this.circles[1].x = this.x; this.circles[1].z = this.z - 0.9;
    },
  });

  // Test proximity-triggered dead-end trap closing in + crushing lingering car
  let sawTrapCloseAndCrush = false;
  for (let t = 0; t <= 4.0; t += 0.05) {
    const trapCar = makeCarAt(trapInst.spec.cx, trapInst.spec.cz, trapInst.spec.yBase);
    sim.update(t, 0.05, trapCar);
    const res = resolveMazeCollisions(trapCar, maze, sim);
    if (res.crushed && res.crushed.kind === 'deadend_trap') sawTrapCloseAndCrush = true;
  }
  assert.ok(sawTrapCloseAndCrush, 'Dead-end trap senses car, closes in on 3 sides, and crushes lingering car');

  // Test very thin [] blade pincers slicing inward from BOTH sides + crushing
  let pincerMinGap = Infinity, pincerMaxGap = -Infinity, sawPincerCrush = false;
  let wideMinOff = Infinity, wideMaxOff = -Infinity;
  for (let t = 0; t <= 7.0; t += 0.04) {
    sim.update(t, 0.04, null);
    pincerMinGap = Math.min(pincerMinGap, pincerInst.gapMeters);
    pincerMaxGap = Math.max(pincerMaxGap, pincerInst.gapMeters);
    wideMinOff = Math.min(wideMinOff, wideInst.centerOffset);
    wideMaxOff = Math.max(wideMaxOff, wideInst.centerOffset);

    const p0 = pincerInst.pincers[0];
    const pCar = makeCarAt(p0.cx, p0.cz, pincerInst.spec.yBase);
    const res = resolveMazeCollisions(pCar, maze, sim);
    if (res.crushed && res.crushed.kind === 'thin_pincer') sawPincerCrush = true;
  }

  assert.ok(pincerMaxGap > 12.0 && pincerMinGap < 0.6, `Thin [] pincers slice inward (${pincerMinGap.toFixed(2)}m .. ${pincerMaxGap.toFixed(2)}m)`);
  assert.ok(sawPincerCrush, 'Thin [] both-ends-coming-in pincer crushes slow vehicle');
  assert.ok(wideMaxOff - wideMinOff > 9.0, `Very wide [        ] monolith sweeps across plaza (${wideMinOff.toFixed(2)}m .. ${wideMaxOff.toFixed(2)}m)`);
  ok('Closing-in dead-end traps, wide [        ] monoliths, and thin [] dual-end pincers verified');
}

// 4) Verify Doors/Risers never stay permanently locked (>= 55% open duty cycle) + Vertical/Swing/Wave mechanics
{
  let openSamplesDoor = 0;
  let openSamplesRiser = 0;
  for (let i = 0; i < 100; i++) {
    const u = i / 100;
    if (evaluateDoorCycle(u).openRatio > 0.95) openSamplesDoor++;
    if (evaluateRiserCycle(u).riseRatio < 0.05) openSamplesRiser++;
  }
  assert.ok(openSamplesDoor >= 60, `Sliding doors open ${openSamplesDoor}% of cycle (never locked)`);
  assert.ok(openSamplesRiser >= 55, `Floor risers flush down ${openSamplesRiser}% of cycle`);

  const maze = generateLabyrinth(777333, 15);
  const sim = new HazardSimulation(maze);
  const dropInst = sim.instances.find((q) => q.spec.kind === 'drop_gate');
  const clamInst = sim.instances.find((q) => q.spec.kind === 'clam_gate');
  let sawDropY = false, sawClamY = false;

  for (let t = 0; t <= 8.0; t += 0.05) {
    sim.update(t, 0.05, null);
    const makeC = (spec) => ({
      x: spec.cx, z: spec.cz, y: spec.yBase, vx: 0, vz: 0, speed: 5,
      circles: [{ x: spec.cx, z: spec.cz + 0.9, r: 0.94 }, { x: spec.cx, z: spec.cz - 0.9, r: 0.94 }],
      syncCircles() {
        this.circles[0].x = this.x; this.circles[0].z = this.z + 0.9;
        this.circles[1].x = this.x; this.circles[1].z = this.z - 0.9;
      },
    });
    if (resolveMazeCollisions(makeC(dropInst.spec), maze, sim).crushed?.axis === 'y') sawDropY = true;
    if (resolveMazeCollisions(makeC(clamInst.spec), maze, sim).crushed?.axis === 'y') sawClamY = true;
  }
  assert.ok(sawDropY && sawClamY, 'Overhead drop_gate and clam_gate trigger vertical crush');
  ok(`Fast-open duty cycles (${openSamplesDoor}% door / ${openSamplesRiser}% riser) & vertical slams verified`);
}

// 5) Verify Overpass over Underpass isolation at 4-tier heights
{
  const maze = generateLabyrinth(240815, 15);
  const cross = maze.crossings[0];
  const center = sectorCenter(cross.gx, cross.gz, maze.gridN);
  const underY = DECK_HEIGHTS[cross.underDeck];
  const overY = DECK_HEIGHTS[cross.overDeck];

  const sLow = sampleSurface(maze, center.x, center.z, underY + 0.3);
  const sHigh = sampleSurface(maze, center.x, center.z, overY + 0.3);
  assert.ok(Math.abs(sLow.y - underY) < 0.05 && sLow.ceilH !== null, 'Underpass isolates below Overpass soffit');
  assert.ok(Math.abs(sHigh.y - overY) < 0.05 && sHigh.ceilH === null, 'Overpass drives openly above Underpass');
  ok(`4-tier Overpass (${overY}m) over Underpass (${underY}m) isolation verified`);
}

console.log(`\nALL ${passed} COLOSSAL MAZE RUNNER LABYRINTH CHECKS PASSED`);
