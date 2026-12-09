// MazeGenerator.js — seeded procedural multi-level kinetic concrete labyrinth.
// Produces guaranteed-solvable N x N sectors with:
//   - 3 deck elevations (0m, 4.2m, 8.4m) + smooth 12m inclined/declined ramps
//   - true 2-level overpass-over-underpass crossings
//   - enclosed concrete tunnels (both level and sloped!)
//   - 3+ perimeter entrances and 3+ perimeter exits
//   - sliding concrete doors, shifting monolith walls, and opposing -><- crusher jaws

export const CELL_SIZE = 24;
export const CORRIDOR_WIDTH = 12;
export const HALF_CORRIDOR = CORRIDOR_WIDTH * 0.5; // 6 m
export const HALF_CELL = CELL_SIZE * 0.5;          // 12 m
export const DECK_HEIGHTS = [0.0, 4.2, 8.4];
export const WALL_HEIGHT = 6.2;
export const TUNNEL_CLEAR_HEIGHT = 3.85;
export const SLAB_THICKNESS = 0.65;

export function createRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickRandomSeed() {
  return (Math.floor(Math.random() * 899999) + 100000) >>> 0;
}

const DIRS = [
  { key: 'N', dx: 0, dz: -1, opp: 'S', axis: 'z' },
  { key: 'S', dx: 0, dz: 1, opp: 'N', axis: 'z' },
  { key: 'W', dx: -1, dz: 0, opp: 'E', axis: 'x' },
  { key: 'E', dx: 1, dz: 0, opp: 'W', axis: 'x' },
];

export function sectorCenter(gx, gz, gridN) {
  const halfSpan = (gridN - 1) * 0.5;
  return {
    x: (gx - halfSpan) * CELL_SIZE,
    z: (gz - halfSpan) * CELL_SIZE,
  };
}

function edgeKey(ax, az, bx, bz) {
  if (ax > bx || (ax === bx && az > bz)) return `${bx},${bz}|${ax},${az}`;
  return `${ax},${az}|${bx},${bz}`;
}

export function generateLabyrinth(seed = 240815, gridN = 9) {
  const rng = createRng(seed);
  const clampDeck = (d) => Math.max(0, Math.min(2, d));

  // 1) Seeded smooth elevation field across N x N sectors
  const pA = rng() * 6.28;
  const pB = rng() * 6.28;
  const pC = rng() * 6.28;
  const sectorDeck = Array.from({ length: gridN }, (_, gx) =>
    Array.from({ length: gridN }, (__, gz) => {
      const wave =
        Math.sin(gx * 0.58 + pA) * 0.52 +
        Math.cos(gz * 0.55 + pB) * 0.48 +
        Math.sin((gx + gz) * 0.42 + pC) * 0.38;
      if (wave < -0.22) return 0;
      if (wave > 0.30) return 2;
      return 1;
    }),
  );

  // 2) Select 2..4 interior sectors for Overpass-over-Underpass crossings
  const crossings = new Map(); // "gx,gz" -> { gx, gz, overAxis: 'x'|'z', underDeck, overDeck }
  const crossingLocked = new Set();
  const targetCrossings = gridN >= 9 ? 3 : 2;
  const interiorPool = [];
  for (let gx = 1; gx < gridN - 1; gx++) {
    for (let gz = 1; gz < gridN - 1; gz++) {
      interiorPool.push([gx, gz]);
    }
  }
  for (let i = interiorPool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [interiorPool[i], interiorPool[j]] = [interiorPool[j], interiorPool[i]];
  }
  for (const [gx, gz] of interiorPool) {
    if (crossings.size >= targetCrossings) break;
    let farEnough = true;
    for (const c of crossings.values()) {
      if (Math.abs(c.gx - gx) + Math.abs(c.gz - gz) < 3) {
        farEnough = false;
        break;
      }
    }
    if (!farEnough) continue;
    const underDeck = rng() < 0.55 ? 0 : 1;
    const overDeck = underDeck + 1;
    const overAxis = rng() < 0.5 ? 'z' : 'x';
    crossings.set(`${gx},${gz}`, { gx, gz, overAxis, underDeck, overDeck });
    crossingLocked.add(`${gx},${gz}`);
    // Align immediate crossing neighbor heights smoothly within +-1 step and lock them
    for (const d of DIRS) {
      const nx = gx + d.dx;
      const nz = gz + d.dz;
      const nKey = `${nx},${nz}`;
      if (crossingLocked.has(nKey)) continue;
      const target = d.axis === overAxis ? overDeck : underDeck;
      sectorDeck[nx][nz] = target;
      crossingLocked.add(nKey);
    }
  }

  // Helper: what deck does sector (gx, gz) present toward neighbor direction `dir`?
  const deckFacing = (gx, gz, dir) => {
    const c = crossings.get(`${gx},${gz}`);
    if (!c) return sectorDeck[gx][gz];
    return dir.axis === c.overAxis ? c.overDeck : c.underDeck;
  };

  // Terminal IDs so crossings expose two independent vertices ('over' vs 'under')
  const terminalAt = (gx, gz, dir = null) => {
    const c = crossings.get(`${gx},${gz}`);
    if (!c) return `${gx},${gz}:flat`;
    if (!dir) return `${gx},${gz}:under`;
    return `${gx},${gz}:${dir.axis === c.overAxis ? 'over' : 'under'}`;
  };

  // Build list of all terminals
  const terminals = [];
  for (let gx = 0; gx < gridN; gx++) {
    for (let gz = 0; gz < gridN; gz++) {
      const c = crossings.get(`${gx},${gz}`);
      if (c) {
        terminals.push({ id: `${gx},${gz}:under`, gx, gz, stream: 'under', deck: c.underDeck });
        terminals.push({ id: `${gx},${gz}:over`, gx, gz, stream: 'over', deck: c.overDeck });
      } else {
        terminals.push({ id: `${gx},${gz}:flat`, gx, gz, stream: 'flat', deck: sectorDeck[gx][gz] });
      }
    }
  }

  // 3) Carve spanning labyrinth with strict |deltaDeck| <= 1 ramp constraint + braiding loops
  const openEdges = new Map(); // edgeKey -> { ax, az, bx, bz, dirAtoB, ha, hb, da, db }
  const visited = new Set();

  const tryOpenEdge = (ax, az, dir, allowAdjustDeck) => {
    const bx = ax + dir.dx;
    const bz = az + dir.dz;
    if (bx < 0 || bx >= gridN || bz < 0 || bz >= gridN) return false;
    const da = deckFacing(ax, az, dir);
    let db = deckFacing(bx, bz, dir);
    if (Math.abs(da - db) > 1) {
      const bVisited =
        visited.has(`${bx},${bz}:flat`) ||
        visited.has(`${bx},${bz}:under`) ||
        visited.has(`${bx},${bz}:over`);
      if (!allowAdjustDeck || crossingLocked.has(`${bx},${bz}`) || bVisited) return false;
      // Smoothly bring unvisited neighbor into +-1 ramp step
      db = da === 0 ? 1 : da === 2 ? 1 : db;
      sectorDeck[bx][bz] = clampDeck(db);
    }
    const k = edgeKey(ax, az, bx, bz);
    openEdges.set(k, {
      key: k,
      ax, az, bx, bz,
      dirAtoB: dir,
      da, db,
      ha: DECK_HEIGHTS[da],
      hb: DECK_HEIGHTS[db],
    });
    return true;
  };

  // Iterative DFS starting near South-West corner
  const startId = terminalAt(0, gridN - 1, null);
  visited.add(startId);
  const stack = [{ gx: 0, gz: gridN - 1, stream: crossings.has(`0,${gridN - 1}`) ? 'under' : 'flat', lastDir: null }];

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const c = crossings.get(`${cur.gx},${cur.gz}`);
    const allowedDirs = c
      ? DIRS.filter((d) => (cur.stream === 'over' ? d.axis === c.overAxis : d.axis !== c.overAxis))
      : DIRS.slice();

    // Shuffle with subtle momentum bias toward continuing straight (faster driving lines)
    for (let i = allowedDirs.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [allowedDirs[i], allowedDirs[j]] = [allowedDirs[j], allowedDirs[i]];
    }
    if (cur.lastDir && rng() < 0.42) {
      const idx = allowedDirs.findIndex((d) => d.key === cur.lastDir.key);
      if (idx > 0) {
        const [item] = allowedDirs.splice(idx, 1);
        allowedDirs.unshift(item);
      }
    }

    let advanced = false;
    for (const d of allowedDirs) {
      const nx = cur.gx + d.dx;
      const nz = cur.gz + d.dz;
      if (nx < 0 || nx >= gridN || nz < 0 || nz >= gridN) continue;
      const nextTerm = terminalAt(nx, nz, d);
      if (visited.has(nextTerm)) continue;
      if (!tryOpenEdge(cur.gx, cur.gz, d, true)) continue;
      visited.add(nextTerm);
      const nc = crossings.get(`${nx},${nz}`);
      const nextStream = nc ? (d.axis === nc.overAxis ? 'over' : 'under') : 'flat';
      stack.push({ gx: nx, gz: nz, stream: nextStream, lastDir: d });
      advanced = true;
      break;
    }
    if (!advanced) stack.pop();
  }

  // Ensure all remaining unvisited terminals (such as the other stream of crossings) connect cleanly
  for (let pass = 0; pass < 4; pass++) {
    let added = false;
    for (const term of terminals) {
      if (visited.has(term.id)) continue;
      const c = crossings.get(`${term.gx},${term.gz}`);
      const dirs = c
        ? DIRS.filter((d) => (term.stream === 'over' ? d.axis === c.overAxis : d.axis !== c.overAxis))
        : DIRS;
      for (const d of dirs) {
        const nx = term.gx + d.dx;
        const nz = term.gz + d.dz;
        if (nx < 0 || nx >= gridN || nz < 0 || nz >= gridN) continue;
        const nTerm = terminalAt(nx, nz, d);
        if (!visited.has(nTerm)) continue;
        if (tryOpenEdge(term.gx, term.gz, d, true)) {
          visited.add(term.id);
          added = true;
          break;
        }
      }
    }
    if (!added) break;
  }

  // Braided loops (~30% extra valid edges so players can outmaneuver kinetic blockers!)
  for (let gx = 0; gx < gridN; gx++) {
    for (let gz = 0; gz < gridN; gz++) {
      for (const d of [DIRS[1], DIRS[3]]) { // S and E
        const nx = gx + d.dx;
        const nz = gz + d.dz;
        if (nx >= gridN || nz >= gridN) continue;
        const k = edgeKey(gx, gz, nx, nz);
        if (openEdges.has(k)) continue;
        if (rng() < 0.30) {
          tryOpenEdge(gx, gz, d, false);
        }
      }
    }
  }

  // Always force-open the pass-through edges of every crossing so both streams are navigable
  for (const c of crossings.values()) {
    for (const d of DIRS) {
      tryOpenEdge(c.gx, c.gz, d, true);
    }
  }

  // Re-sync final edge heights after any deck adjustments
  for (const e of openEdges.values()) {
    e.da = deckFacing(e.ax, e.az, e.dirAtoB);
    e.db = deckFacing(e.bx, e.bz, e.dirAtoB);
    e.ha = DECK_HEIGHTS[e.da];
    e.hb = DECK_HEIGHTS[e.db];
  }

  // Helper: build terminal adjacency list + verify reachability
  const buildAdjacency = () => {
    const adj = new Map();
    for (const t of terminals) adj.set(t.id, []);
    for (const e of openEdges.values()) {
      if (Math.abs(e.da - e.db) > 1) continue;
      const ta = terminalAt(e.ax, e.az, e.dirAtoB);
      const tb = terminalAt(e.bx, e.bz, e.dirAtoB);
      if (adj.has(ta) && adj.has(tb)) {
        adj.get(ta).push(tb);
        adj.get(tb).push(ta);
      }
    }
    return adj;
  };

  // 4) Multiple Entrances (3 on South/West edges) & Multiple Exits (3 on North/East edges)
  const entrances = [
    { id: 'E1', label: 'West Lower Gate', gx: 0, gz: gridN - 2, outDir: DIRS[2] },
    { id: 'E2', label: 'South-West Gate', gx: 1, gz: gridN - 1, outDir: DIRS[1] },
    { id: 'E3', label: 'South-East Gate', gx: gridN - 2, gz: gridN - 1, outDir: DIRS[1] },
  ];
  const exits = [
    { id: 'X1', label: 'North-West Breach', gx: 1, gz: 0, outDir: DIRS[0] },
    { id: 'X2', label: 'North-East Spire', gx: gridN - 2, gz: 0, outDir: DIRS[0] },
    { id: 'X3', label: 'East Fortress Gate', gx: gridN - 1, gz: Math.floor(gridN / 2), outDir: DIRS[3] },
  ];

  for (const ent of entrances) {
    ent.deck = sectorDeck[ent.gx][ent.gz];
    ent.y = DECK_HEIGHTS[ent.deck];
    const c = sectorCenter(ent.gx, ent.gz, gridN);
    ent.spawnX = c.x + ent.outDir.dx * 17.5;
    ent.spawnZ = c.z + ent.outDir.dz * 17.5;
    // Face inward into the maze
    ent.heading = Math.atan2(-ent.outDir.dx, -ent.outDir.dz);
    ent.terminalId = terminalAt(ent.gx, ent.gz, null);
  }
  for (const ex of exits) {
    ex.deck = sectorDeck[ex.gx][ex.gz];
    ex.y = DECK_HEIGHTS[ex.deck];
    const c = sectorCenter(ex.gx, ex.gz, gridN);
    ex.portalX = c.x + ex.outDir.dx * 16.5;
    ex.portalZ = c.z + ex.outDir.dz * 16.5;
    ex.radius = 6.8;
    ex.terminalId = terminalAt(ex.gx, ex.gz, null);
  }

  // Guarantee connectivity from EVERY entrance to EVERY exit (repair if any component disconnected)
  let adj = buildAdjacency();
  const componentFrom = (startTerm) => {
    const seen = new Set([startTerm]);
    const q = [startTerm];
    while (q.length) {
      const u = q.shift();
      for (const v of adj.get(u) || []) {
        if (!seen.has(v)) {
          seen.add(v);
          q.push(v);
        }
      }
    }
    return seen;
  };

  for (let guard = 0; guard < 12; guard++) {
    const reach0 = componentFrom(entrances[0].terminalId);
    const allTargets = [...entrances.map((e) => e.terminalId), ...exits.map((e) => e.terminalId)];
    const missing = allTargets.find((tid) => !reach0.has(tid));
    if (!missing) break;

    let bridged = false;
    for (let gx = 0; gx < gridN && !bridged; gx++) {
      for (let gz = 0; gz < gridN && !bridged; gz++) {
        for (const d of DIRS) {
          const nx = gx + d.dx;
          const nz = gz + d.dz;
          if (nx < 0 || nx >= gridN || nz < 0 || nz >= gridN) continue;
          const ta = terminalAt(gx, gz, d);
          const tb = terminalAt(nx, nz, d);
          if (reach0.has(ta) !== reach0.has(tb)) {
            if (!crossingLocked.has(`${nx},${nz}`)) {
              const da = deckFacing(gx, gz, d);
              const db = deckFacing(nx, nz, d);
              if (Math.abs(da - db) > 1) sectorDeck[nx][nz] = 1;
            }
            if (tryOpenEdge(gx, gz, d, true)) {
              adj = buildAdjacency();
              bridged = true;
              break;
            }
          }
        }
      }
    }
    if (!bridged) break;
  }

  // Final sync of edge heights
  for (const e of openEdges.values()) {
    e.da = deckFacing(e.ax, e.az, e.dirAtoB);
    e.db = deckFacing(e.bx, e.bz, e.dirAtoB);
    e.ha = DECK_HEIGHTS[e.da];
    e.hb = DECK_HEIGHTS[e.db];
  }

  // 5) Build exact drivable surfaces, static concrete wall boxes, tunnels, and kinetic hazards!
  const surfaces = [];
  const wallBoxes = [];
  const tunnels = [];
  const hazards = [];

  const isPortalOnSide = (gx, gz, dir) => {
    for (const ent of entrances) if (ent.gx === gx && ent.gz === gz && ent.outDir.key === dir.key) return { kind: 'entrance', data: ent };
    for (const ex of exits) if (ex.gx === gx && ex.gz === gz && ex.outDir.key === dir.key) return { kind: 'exit', data: ex };
    return null;
  };

  // Perimeter approach & exit apron platforms
  for (const p of [...entrances, ...exits]) {
    const c = sectorCenter(p.gx, p.gz, gridN);
    const d = p.outDir;
    const minX = d.dx === 0 ? c.x - HALF_CORRIDOR : Math.min(c.x + d.dx * HALF_CORRIDOR, c.x + d.dx * 24);
    const maxX = d.dx === 0 ? c.x + HALF_CORRIDOR : Math.max(c.x + d.dx * HALF_CORRIDOR, c.x + d.dx * 24);
    const minZ = d.dz === 0 ? c.z - HALF_CORRIDOR : Math.min(c.z + d.dz * HALF_CORRIDOR, c.z + d.dz * 24);
    const maxZ = d.dz === 0 ? c.z + HALF_CORRIDOR : Math.max(c.z + d.dz * HALF_CORRIDOR, c.z + d.dz * 24);
    surfaces.push({
      id: `apron_${p.id}`,
      minX: minX - 0.1,
      maxX: maxX + 0.1,
      minZ: minZ - 0.1,
      maxZ: maxZ + 0.1,
      ha: p.y,
      hb: p.y,
      axis: d.axis,
      deck: p.deck,
      isRamp: false,
      isTunnel: false,
      ceilH: null,
    });
    // Side walls framing the approach apron
    if (d.axis === 'z') {
      wallBoxes.push({ minX: minX - 2.2, maxX: minX, minZ, maxZ, yMin: -1, yMax: p.y + WALL_HEIGHT });
      wallBoxes.push({ minX: maxX, maxX: maxX + 2.2, minZ, maxZ, yMin: -1, yMax: p.y + WALL_HEIGHT });
      const endZ = d.dz > 0 ? maxZ : minZ;
      wallBoxes.push({ minX: minX - 2.2, maxX: maxX + 2.2, minZ: endZ - 1.5, maxZ: endZ + 1.5, yMin: -1, yMax: p.y + 3.2 });
    } else {
      wallBoxes.push({ minX, maxX, minZ: minZ - 2.2, maxZ: minZ, yMin: -1, yMax: p.y + WALL_HEIGHT });
      wallBoxes.push({ minX, maxX, minZ: maxZ, maxZ: maxZ + 2.2, yMin: -1, yMax: p.y + WALL_HEIGHT });
      const endX = d.dx > 0 ? maxX : minX;
      wallBoxes.push({ minX: endX - 1.5, maxX: endX + 1.5, minZ: minZ - 2.2, maxZ: maxZ + 2.2, yMin: -1, yMax: p.y + 3.2 });
    }
  }

  // Build every sector's corner piers, central junction pad(s), and boundary caps
  for (let gx = 0; gx < gridN; gx++) {
    for (let gz = 0; gz < gridN; gz++) {
      const c = sectorCenter(gx, gz, gridN);
      const cross = crossings.get(`${gx},${gz}`);
      const topDeck = cross ? cross.overDeck : sectorDeck[gx][gz];
      const pierTop = DECK_HEIGHTS[topDeck] + WALL_HEIGHT;

      // 4 brutalist 6m x 6m corner piers around the 12m x 12m corridor intersection
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const px0 = sx < 0 ? c.x - HALF_CELL : c.x + HALF_CORRIDOR;
          const px1 = sx < 0 ? c.x - HALF_CORRIDOR : c.x + HALF_CELL;
          const pz0 = sz < 0 ? c.z - HALF_CELL : c.z + HALF_CORRIDOR;
          const pz1 = sz < 0 ? c.z - HALF_CORRIDOR : c.z + HALF_CELL;
          wallBoxes.push({ minX: px0, maxX: px1, minZ: pz0, maxZ: pz1, yMin: -1.5, yMax: pierTop, isPier: true });
        }
      }

      if (cross) {
        const yUnder = DECK_HEIGHTS[cross.underDeck];
        const yOver = DECK_HEIGHTS[cross.overDeck];
        if (cross.overAxis === 'z') {
          // Underpass runs East-West [c.x - 12..c.x + 12] x [c.z - 6..c.z + 6] at yUnder
          surfaces.push({
            id: `under_${gx}_${gz}`,
            minX: c.x - HALF_CELL - 0.1,
            maxX: c.x + HALF_CELL + 0.1,
            minZ: c.z - HALF_CORRIDOR,
            maxZ: c.z + HALF_CORRIDOR,
            ha: yUnder,
            hb: yUnder,
            axis: 'x',
            deck: cross.underDeck,
            isRamp: false,
            isTunnel: true,
            ceilH: yOver - SLAB_THICKNESS,
          });
          // Overpass runs North-South [c.x - 6..c.x + 6] x [c.z - 12..c.z + 12] at yOver
          surfaces.push({
            id: `over_${gx}_${gz}`,
            minX: c.x - HALF_CORRIDOR,
            maxX: c.x + HALF_CORRIDOR,
            minZ: c.z - HALF_CELL - 0.1,
            maxZ: c.z + HALF_CELL + 0.1,
            ha: yOver,
            hb: yOver,
            axis: 'z',
            deck: cross.overDeck,
            isRamp: false,
            isTunnel: false,
            ceilH: null,
          });
          tunnels.push({
            minX: c.x - HALF_CELL, maxX: c.x + HALF_CELL,
            minZ: c.z - HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR,
            ha: yUnder, hb: yUnder,
            ceilY: yOver - SLAB_THICKNESS,
            roofTopY: yOver,
            axis: 'x',
            isUnderpass: true,
          });
          // Underpass lateral retaining walls (below deck) + overpass parapets (above deck)
          wallBoxes.push({ minX: c.x - HALF_CELL, maxX: c.x - HALF_CORRIDOR, minZ: c.z - HALF_CORRIDOR - 1.2, maxZ: c.z - HALF_CORRIDOR, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x + HALF_CORRIDOR, maxX: c.x + HALF_CELL, minZ: c.z - HALF_CORRIDOR - 1.2, maxZ: c.z - HALF_CORRIDOR, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x - HALF_CELL, maxX: c.x - HALF_CORRIDOR, minZ: c.z + HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR + 1.2, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x + HALF_CORRIDOR, maxX: c.x + HALF_CELL, minZ: c.z + HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR + 1.2, yMin: yUnder, yMax: yOver });

          wallBoxes.push({ minX: c.x - HALF_CORRIDOR - 0.85, maxX: c.x - HALF_CORRIDOR, minZ: c.z - HALF_CELL, maxZ: c.z + HALF_CELL, yMin: yOver, yMax: yOver + 1.45, isParapet: true });
          wallBoxes.push({ minX: c.x + HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR + 0.85, minZ: c.z - HALF_CELL, maxZ: c.z + HALF_CELL, yMin: yOver, yMax: yOver + 1.45, isParapet: true });
        } else {
          // Underpass runs North-South, Overpass runs East-West
          surfaces.push({
            id: `under_${gx}_${gz}`,
            minX: c.x - HALF_CORRIDOR,
            maxX: c.x + HALF_CORRIDOR,
            minZ: c.z - HALF_CELL - 0.1,
            maxZ: c.z + HALF_CELL + 0.1,
            ha: yUnder,
            hb: yUnder,
            axis: 'z',
            deck: cross.underDeck,
            isRamp: false,
            isTunnel: true,
            ceilH: yOver - SLAB_THICKNESS,
          });
          surfaces.push({
            id: `over_${gx}_${gz}`,
            minX: c.x - HALF_CELL - 0.1,
            maxX: c.x + HALF_CELL + 0.1,
            minZ: c.z - HALF_CORRIDOR,
            maxZ: c.z + HALF_CORRIDOR,
            ha: yOver,
            hb: yOver,
            axis: 'x',
            deck: cross.overDeck,
            isRamp: false,
            isTunnel: false,
            ceilH: null,
          });
          tunnels.push({
            minX: c.x - HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR,
            minZ: c.z - HALF_CELL, maxZ: c.z + HALF_CELL,
            ha: yUnder, hb: yUnder,
            ceilY: yOver - SLAB_THICKNESS,
            roofTopY: yOver,
            axis: 'z',
            isUnderpass: true,
          });
          wallBoxes.push({ minX: c.x - HALF_CORRIDOR - 1.2, maxX: c.x - HALF_CORRIDOR, minZ: c.z - HALF_CELL, maxZ: c.z - HALF_CORRIDOR, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x - HALF_CORRIDOR - 1.2, maxX: c.x - HALF_CORRIDOR, minZ: c.z + HALF_CORRIDOR, maxZ: c.z + HALF_CELL, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x + HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR + 1.2, minZ: c.z - HALF_CELL, maxZ: c.z - HALF_CORRIDOR, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x + HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR + 1.2, minZ: c.z + HALF_CORRIDOR, maxZ: c.z + HALF_CELL, yMin: yUnder, yMax: yOver });

          wallBoxes.push({ minX: c.x - HALF_CELL, maxX: c.x + HALF_CELL, minZ: c.z - HALF_CORRIDOR - 0.85, maxZ: c.z - HALF_CORRIDOR, yMin: yOver, yMax: yOver + 1.45, isParapet: true });
          wallBoxes.push({ minX: c.x - HALF_CELL, maxX: c.x + HALF_CELL, minZ: c.z + HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR + 0.85, yMin: yOver, yMax: yOver + 1.45, isParapet: true });
        }
      } else {
        const deck = sectorDeck[gx][gz];
        const y = DECK_HEIGHTS[deck];
        // Flat central junction pad (slight 0.1m overlap into connector arms for zero seams)
        surfaces.push({
          id: `pad_${gx}_${gz}`,
          minX: c.x - HALF_CORRIDOR - 0.15,
          maxX: c.x + HALF_CORRIDOR + 0.15,
          minZ: c.z - HALF_CORRIDOR - 0.15,
          maxZ: c.z + HALF_CORRIDOR + 0.15,
          ha: y,
          hb: y,
          axis: 'x',
          deck,
          isRamp: false,
          isTunnel: false,
          ceilH: null,
        });

        // Cap any closed or exterior arm of this sector with solid concrete walls
        for (const d of DIRS) {
          const nx = gx + d.dx;
          const nz = gz + d.dz;
          const portal = isPortalOnSide(gx, gz, d);
          const inBounds = nx >= 0 && nx < gridN && nz >= 0 && nz < gridN;
          const isOpen = inBounds ? openEdges.has(edgeKey(gx, gz, nx, nz)) : Boolean(portal);

          if (!isOpen) {
            if (d.axis === 'z') {
              const z0 = d.dz < 0 ? c.z - HALF_CELL : c.z + HALF_CORRIDOR;
              const z1 = d.dz < 0 ? c.z - HALF_CORRIDOR : c.z + HALF_CELL;
              wallBoxes.push({ minX: c.x - HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR, minZ: z0, maxZ: z1, yMin: -1.5, yMax: pierTop });
            } else {
              const x0 = d.dx < 0 ? c.x - HALF_CELL : c.x + HALF_CORRIDOR;
              const x1 = d.dx < 0 ? c.x - HALF_CORRIDOR : c.x + HALF_CELL;
              wallBoxes.push({ minX: x0, maxX: x1, minZ: c.z - HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR, yMin: -1.5, yMax: pierTop });
            }
          } else if (portal) {
            // Open perimeter arm floor pad connecting junction to outside apron
            if (d.axis === 'z') {
              const z0 = d.dz < 0 ? c.z - HALF_CELL : c.z + HALF_CORRIDOR;
              const z1 = d.dz < 0 ? c.z - HALF_CORRIDOR : c.z + HALF_CELL;
              surfaces.push({
                id: `gate_${gx}_${gz}_${d.key}`,
                minX: c.x - HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR, minZ: z0 - 0.1, maxZ: z1 + 0.1,
                ha: y, hb: y, axis: 'z', deck, isRamp: false, isTunnel: false, ceilH: null,
              });
            } else {
              const x0 = d.dx < 0 ? c.x - HALF_CELL : c.x + HALF_CORRIDOR;
              const x1 = d.dx < 0 ? c.x - HALF_CORRIDOR : c.x + HALF_CELL;
              surfaces.push({
                id: `gate_${gx}_${gz}_${d.key}`,
                minX: x0 - 0.1, maxX: x1 + 0.1, minZ: c.z - HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR,
                ha: y, hb: y, axis: 'x', deck, isRamp: false, isTunnel: false, ceilH: null,
              });
            }
          }
        }
      }
    }
  }

  // Build every 12m open edge connector (flat decks, ramps, covered tunnels, sloped tunnels, & kinetic hazards!)
  const candidateFlatEdges = [];
  const candidateCrossArms = [];

  for (const e of openEdges.values()) {
    const ca = sectorCenter(e.ax, e.az, gridN);
    const cb = sectorCenter(e.bx, e.bz, gridN);
    const d = e.dirAtoB;
    const isRamp = e.ha !== e.hb;

    // Exact 12m connector rectangle from edge of A's 12x12 pad to edge of B's 12x12 pad
    let minX, maxX, minZ, maxZ, ha, hb;
    if (d.axis === 'x') {
      const aRight = d.dx > 0;
      minX = (aRight ? ca.x + HALF_CORRIDOR : cb.x + HALF_CORRIDOR) - 0.15;
      maxX = (aRight ? cb.x - HALF_CORRIDOR : ca.x - HALF_CORRIDOR) + 0.15;
      minZ = ca.z - HALF_CORRIDOR;
      maxZ = ca.z + HALF_CORRIDOR;
      ha = aRight ? e.ha : e.hb;
      hb = aRight ? e.hb : e.ha;
    } else {
      const aBottom = d.dz > 0;
      minX = ca.x - HALF_CORRIDOR;
      maxX = ca.x + HALF_CORRIDOR;
      minZ = (aBottom ? ca.z + HALF_CORRIDOR : cb.z + HALF_CORRIDOR) - 0.15;
      maxZ = (aBottom ? cb.z - HALF_CORRIDOR : ca.z - HALF_CORRIDOR) + 0.15;
      ha = aBottom ? e.ha : e.hb;
      hb = aBottom ? e.hb : e.ha;
    }

    // ~36% of flat edges & ~42% of ramp edges become roofed concrete tunnels (flat & sloped tunnels!)
    const touchesCrossing = crossings.has(`${e.ax},${e.az}`) || crossings.has(`${e.bx},${e.bz}`);
    const makeTunnel = !touchesCrossing && (isRamp ? rng() < 0.44 : rng() < 0.34);

    surfaces.push({
      id: `span_${e.key}`,
      minX, maxX, minZ, maxZ,
      ha, hb,
      axis: d.axis,
      deck: Math.min(e.da, e.db),
      isRamp,
      isTunnel: makeTunnel,
      ceilH: makeTunnel ? Math.max(ha, hb) + TUNNEL_CLEAR_HEIGHT : null,
      slopeBaseHa: ha,
      slopeBaseHb: hb,
    });

    if (makeTunnel) {
      tunnels.push({
        minX: minX + 0.15,
        maxX: maxX - 0.15,
        minZ: minZ + 0.15,
        maxZ: maxZ - 0.15,
        ha,
        hb,
        ceilY: ha + TUNNEL_CLEAR_HEIGHT,
        ceilYb: hb + TUNNEL_CLEAR_HEIGHT,
        roofTopY: ha + TUNNEL_CLEAR_HEIGHT + SLAB_THICKNESS,
        axis: d.axis,
        isRamp,
        isUnderpass: false,
      });
    }

    // Track clean edge spans eligible for sliding doors, shifting walls, and -><- crushers
    const spanCx = (minX + maxX) * 0.5;
    const spanCz = (minZ + maxZ) * 0.5;
    if (!isRamp && !touchesCrossing) {
      candidateFlatEdges.push({
        key: e.key,
        cx: spanCx,
        cz: spanCz,
        axis: d.axis, // travel axis of corridor
        y: ha,
        isTunnel: makeTunnel,
      });
    }
  }

  // Also collect clean junction centers (non-crossing, flat) that can house lateral shifting concrete monoliths
  for (let gx = 1; gx < gridN - 1; gx++) {
    for (let gz = 1; gz < gridN - 1; gz++) {
      if (crossings.has(`${gx},${gz}`)) continue;
      // Avoid spawning right on entrance or exit cells
      if (entrances.some((ent) => ent.gx === gx && ent.gz === gz)) continue;
      if (exits.some((ex) => ex.gx === gx && ex.gz === gz)) continue;
      const c = sectorCenter(gx, gz, gridN);
      candidateCrossArms.push({
        gx, gz,
        cx: c.x, cz: c.z,
        y: DECK_HEIGHTS[sectorDeck[gx][gz]],
        axis: rng() < 0.5 ? 'x' : 'z',
      });
    }
  }

  // Shuffle hazard placement candidates deterministically
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  };
  shuffle(candidateFlatEdges);
  shuffle(candidateCrossArms);

  // Place all 8 distinct kinetic concrete wall & door mechanisms across the labyrinth!
  const usedEdgeCenters = [];
  const usedJunctionCenters = [];
  const farFromEdges = (x, z, minSep = 11.5) =>
    usedEdgeCenters.every((p) => Math.hypot(p.x - x, p.z - z) >= minSep);
  const farFromJunctions = (x, z, minSep = 20) =>
    usedJunctionCenters.every((p) => Math.hypot(p.x - x, p.z - z) >= minSep);
  const farFromEntrances = (x, z) =>
    mazeEntrancesOk(entrances, x, z);

  function mazeEntrancesOk(ents, x, z) {
    return ents.every((ent) => Math.hypot(ent.spawnX - x, ent.spawnZ - z) >= 22);
  }

  const scaleN = gridN >= 9;
  const targets = {
    drop_gate: scaleN ? 7 : 5,
    clam_gate: scaleN ? 5 : 3,
    riser_wall: scaleN ? 7 : 5,
    crusher: scaleN ? 7 : 5,
    door: scaleN ? 8 : 5,
    swing_gate: scaleN ? 6 : 4,
    wave_wall: scaleN ? 6 : 4,
    shifter: scaleN ? 6 : 4,
  };
  const counts = Object.fromEntries(Object.keys(targets).map((k) => [k, 0]));

  const placeEdgeMechanism = (kind, requireOpenSky, minSep, factory) => {
    for (const cand of candidateFlatEdges) {
      if (counts[kind] >= targets[kind]) break;
      if (requireOpenSky && cand.isTunnel) continue;
      if (!farFromEntrances(cand.cx, cand.cz)) continue;
      if (!farFromEdges(cand.cx, cand.cz, minSep)) continue;
      usedEdgeCenters.push({ x: cand.cx, z: cand.cz });
      hazards.push(factory(cand, counts[kind] + 1));
      counts[kind]++;
    }
  };

  // 1) Overhead Guillotine Drop-Down Doors (vertical down-closing concrete slabs)
  placeEdgeMechanism('drop_gate', true, 14, (cand, idx) => ({
    id: `drop_${idx}`,
    kind: 'drop_gate',
    cx: cand.cx,
    cz: cand.cz,
    yBase: cand.y,
    slabHeight: 4.5,
    openClearance: 4.35,
    corridorAxis: cand.axis,
    thickness: 1.7,
    width: CORRIDOR_WIDTH - 0.3,
    period: 5.0 + rng() * 2.0,
    phase: rng() * Math.PI * 2,
  }));

  // 2) Vertical Split Clam-Gates (upper drops down + lower rises up -> <- vertically)
  placeEdgeMechanism('clam_gate', true, 14, (cand, idx) => ({
    id: `clam_${idx}`,
    kind: 'clam_gate',
    cx: cand.cx,
    cz: cand.cz,
    yBase: cand.y,
    halfHeight: 2.3,
    openHalfGap: 2.2,
    corridorAxis: cand.axis,
    thickness: 1.8,
    width: CORRIDOR_WIDTH - 0.3,
    period: 5.4 + rng() * 1.8,
    phase: rng() * Math.PI * 2,
  }));

  // 3) Rising Up/Down Concrete Floor Walls (emerge vertically from recessed pits)
  placeEdgeMechanism('riser_wall', false, 12, (cand, idx) => ({
    id: `riser_${idx}`,
    kind: 'riser_wall',
    cx: cand.cx,
    cz: cand.cz,
    yBase: cand.y,
    maxHeight: cand.isTunnel ? TUNNEL_CLEAR_HEIGHT - 0.15 : 4.6,
    corridorAxis: cand.axis,
    thickness: 2.2,
    width: CORRIDOR_WIDTH - 0.4,
    period: 4.8 + rng() * 2.2,
    phase: rng() * Math.PI * 2,
    isTunnel: cand.isTunnel,
  }));

  // 4) Horizontal Opposing -><- Crushing Jaws
  placeEdgeMechanism('crusher', false, 13, (cand, idx) => ({
    id: `crusher_${idx}`,
    kind: 'crusher',
    cx: cand.cx,
    cz: cand.cz,
    yBase: cand.y,
    height: cand.isTunnel ? TUNNEL_CLEAR_HEIGHT - 0.15 : 5.2,
    corridorAxis: cand.axis,
    moveAxis: cand.axis === 'x' ? 'z' : 'x',
    period: 5.2 + rng() * 1.8,
    phase: rng() * Math.PI * 2,
    jawThickness: 6.2,
    jawLength: 6.2,
    isTunnel: cand.isTunnel,
  }));

  // 5) Horizontal Sliding Concrete Bulkhead Doors
  placeEdgeMechanism('door', false, 11, (cand, idx) => ({
    id: `door_${idx}`,
    kind: 'door',
    cx: cand.cx,
    cz: cand.cz,
    yBase: cand.y,
    height: cand.isTunnel ? TUNNEL_CLEAR_HEIGHT - 0.1 : 5.0,
    corridorAxis: cand.axis,
    moveAxis: cand.axis === 'x' ? 'z' : 'x',
    period: 4.8 + rng() * 2.4,
    phase: rng() * Math.PI * 2,
    doorThickness: 1.5,
    isDouble: rng() < 0.65,
    isTunnel: cand.isTunnel,
  }));

  // 6) Rotating Sweeping Concrete Blast Gates inside wide junctions
  for (const cand of candidateCrossArms) {
    if (counts.swing_gate >= targets.swing_gate) break;
    if (!farFromEntrances(cand.cx, cand.cz)) continue;
    if (!farFromJunctions(cand.cx, cand.cz, 20)) continue;
    usedJunctionCenters.push({ x: cand.cx, z: cand.cz });
    const sx = rng() < 0.5 ? -1 : 1;
    const sz = rng() < 0.5 ? -1 : 1;
    hazards.push({
      id: `swing_${counts.swing_gate + 1}`,
      kind: 'swing_gate',
      cx: cand.cx,
      cz: cand.cz,
      pivotX: cand.cx + sx * 5.2,
      pivotZ: cand.cz + sz * 5.2,
      cornerSignX: sx,
      cornerSignZ: sz,
      yBase: cand.y,
      height: 5.0,
      armLength: 8.6,
      thickness: 1.5,
      period: 6.2 + rng() * 2.2,
      phase: rng() * Math.PI * 2,
    });
    counts.swing_gate++;
  }

  // 7) 3-Fin Staggered Moving Concrete Wave Batteries
  for (const cand of candidateCrossArms) {
    if (counts.wave_wall >= targets.wave_wall) break;
    if (!farFromEntrances(cand.cx, cand.cz)) continue;
    if (!farFromJunctions(cand.cx, cand.cz, 20)) continue;
    usedJunctionCenters.push({ x: cand.cx, z: cand.cz });
    hazards.push({
      id: `wave_${counts.wave_wall + 1}`,
      kind: 'wave_wall',
      cx: cand.cx,
      cz: cand.cz,
      yBase: cand.y,
      height: 4.8,
      moveAxis: cand.axis,
      finSpacing: 3.6,
      finCount: 3,
      amplitude: 3.7,
      finWidth: 2.8,
      finThickness: 1.35,
      period: 4.4 + rng() * 1.6,
      phase: rng() * Math.PI * 2,
    });
    counts.wave_wall++;
  }

  // 8) Lateral Shifting Monolith Walls
  for (const cand of candidateCrossArms) {
    if (counts.shifter >= targets.shifter) break;
    if (!farFromEntrances(cand.cx, cand.cz)) continue;
    if (!farFromJunctions(cand.cx, cand.cz, 20)) continue;
    usedJunctionCenters.push({ x: cand.cx, z: cand.cz });
    hazards.push({
      id: `shifter_${counts.shifter + 1}`,
      kind: 'shifter',
      cx: cand.cx,
      cz: cand.cz,
      yBase: cand.y,
      height: 5.4,
      moveAxis: cand.axis,
      amplitude: 4.3,
      period: 5.2 + rng() * 2.4,
      phase: rng() * Math.PI * 2,
      wallWidth: cand.axis === 'x' ? 4.4 : 2.6,
      wallDepth: cand.axis === 'z' ? 4.4 : 2.6,
    });
    counts.shifter++;
  }

  // Fallback fill on tighter seeds so all vertical/horizontal design quotas remain rich
  const fallbackEdgeList = [
    ['drop_gate', true, (cand, idx) => ({
      id: `drop_${idx}`, kind: 'drop_gate', cx: cand.cx, cz: cand.cz, yBase: cand.y,
      slabHeight: 4.5, openClearance: 4.35, corridorAxis: cand.axis, thickness: 1.7,
      width: CORRIDOR_WIDTH - 0.3, period: 5.2 + rng() * 1.8, phase: rng() * Math.PI * 2,
    })],
    ['riser_wall', false, (cand, idx) => ({
      id: `riser_${idx}`, kind: 'riser_wall', cx: cand.cx, cz: cand.cz, yBase: cand.y,
      maxHeight: cand.isTunnel ? TUNNEL_CLEAR_HEIGHT - 0.15 : 4.6, corridorAxis: cand.axis,
      thickness: 2.2, width: CORRIDOR_WIDTH - 0.4, period: 5.0 + rng() * 1.8, phase: rng() * Math.PI * 2,
      isTunnel: cand.isTunnel,
    })],
    ['clam_gate', true, (cand, idx) => ({
      id: `clam_${idx}`, kind: 'clam_gate', cx: cand.cx, cz: cand.cz, yBase: cand.y,
      halfHeight: 2.3, openHalfGap: 2.2, corridorAxis: cand.axis, thickness: 1.8,
      width: CORRIDOR_WIDTH - 0.3, period: 5.4 + rng() * 1.8, phase: rng() * Math.PI * 2,
    })],
    ['crusher', false, (cand, idx) => ({
      id: `crusher_${idx}`, kind: 'crusher', cx: cand.cx, cz: cand.cz, yBase: cand.y,
      height: cand.isTunnel ? TUNNEL_CLEAR_HEIGHT - 0.15 : 5.2, corridorAxis: cand.axis,
      moveAxis: cand.axis === 'x' ? 'z' : 'x', period: 5.2 + rng() * 1.6, phase: rng() * Math.PI * 2,
      jawThickness: 6.2, jawLength: 6.2, isTunnel: cand.isTunnel,
    })],
  ];
  for (const [kind, requireOpenSky, factory] of fallbackEdgeList) {
    placeEdgeMechanism(kind, requireOpenSky, 9.0, factory);
  }

  return {
    seed,
    gridN,
    sectorDeck,
    crossings: [...crossings.values()],
    openEdges: [...openEdges.values()],
    surfaces,
    wallBoxes,
    tunnels,
    hazards,
    entrances,
    exits,
  };
}

// ── Multi-Level Surface Sampler ──────────────────────────────────────────────
export function evaluateSurfaceHeight(surface, x, z) {
  if (!surface.isRamp) return surface.ha;
  if (surface.axis === 'x') {
    const span = surface.maxX - surface.minX || 1;
    const t = Math.max(0, Math.min(1, (x - surface.minX) / span));
    return surface.ha + (surface.hb - surface.ha) * t;
  }
  const span = surface.maxZ - surface.minZ || 1;
  const t = Math.max(0, Math.min(1, (z - surface.minZ) / span));
  return surface.ha + (surface.hb - surface.ha) * t;
}

export function sampleSurface(maze, x, z, refY = 0) {
  let best = -Infinity;
  let bestSurface = null;
  let lowest = Infinity;
  let lowestSurface = null;

  for (const s of maze.surfaces) {
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
    const h = evaluateSurfaceHeight(s, x, z);
    if (h < lowest) {
      lowest = h;
      lowestSurface = s;
    }
    if (h <= refY + 1.65 && h > best) {
      best = h;
      bestSurface = s;
    }
  }

  if (bestSurface) {
    let ceilH = bestSurface.ceilH;
    if (bestSurface.isTunnel && bestSurface.isRamp) {
      ceilH = best + TUNNEL_CLEAR_HEIGHT;
    }
    return { y: best, surface: bestSurface, ceilH };
  }
  if (lowestSurface) {
    return { y: lowest, surface: lowestSurface, ceilH: lowestSurface.ceilH };
  }
  return { y: 0, surface: null, ceilH: null };
}
