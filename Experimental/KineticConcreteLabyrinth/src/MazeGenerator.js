// MazeGenerator.js — Colossal Maze Runner–scale procedural kinetic concrete labyrinth.
// Produces guaranteed-solvable N x N sectors (default 15x15 = 480m x 480m, up to 19x19 = 608m!) with:
//   - Towering 24m–32m brutalist concrete canyon walls & perimeter bastions
//   - 4 vertical tiers (-4.8m Trench, 0.0m Base, +5.4m Mid, +10.8m Skyway)
//   - Multi-lane undulating roadways inside corridors: [UP | NORMAL | DOWN] & [UP | DOWN | UP | DOWN]
//   - True 2-level Overpass-over-Underpass crossings & dark flat/sloped concrete tunnels
//   - Multiple Entrances (E1..E4) & Exits (X1..X4) + Central Colossal Glade Plaza
//   - 11 kinetic wall/door mechanisms including closing-in Dead-End Traps,
//     very wide [        ] monolith walls, very thin [] dual-end pincer blades,
//     overhead closing-down drop doors, vertical clam gates, floor risers, crushers,
//     fast-cycling sliding doors, 90° swing blast walls, 3-fin wave walls, and shifters.

export const CELL_SIZE = 32;
export const CORRIDOR_WIDTH = 16;
export const HALF_CORRIDOR = CORRIDOR_WIDTH * 0.5; // 8 m
export const HALF_CELL = CELL_SIZE * 0.5;          // 16 m
export const DECK_HEIGHTS = [-4.8, 0.0, 5.4, 10.8];
export const WALL_HEIGHT = 24.0;
export const TUNNEL_CLEAR_HEIGHT = 4.6;
export const SLAB_THICKNESS = 0.8;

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

export function generateLabyrinth(seed = 240815, gridN = 15) {
  const rng = createRng(seed);
  const maxDeck = DECK_HEIGHTS.length - 1; // 3
  const clampDeck = (d) => Math.max(0, Math.min(maxDeck, d));

  // 1) Seeded 4-tier undulating elevation field across colossal N x N sectors
  const pA = rng() * 6.28;
  const pB = rng() * 6.28;
  const pC = rng() * 6.28;
  const sectorDeck = Array.from({ length: gridN }, (_, gx) =>
    Array.from({ length: gridN }, (__, gz) => {
      const wave =
        Math.sin(gx * 0.52 + pA) * 0.55 +
        Math.cos(gz * 0.49 + pB) * 0.52 +
        Math.sin((gx - gz) * 0.46 + pC) * 0.35;
      if (wave < -0.52) return 0; // -4.8m Sub-grade Trench
      if (wave < 0.06) return 1;  //  0.0m Main Glade Deck
      if (wave < 0.58) return 2;  // +5.4m Mid Overpass Deck
      return 3;                   // +10.8m High Skyway Deck
    }),
  );

  // Carve a monumental Central Glade Plaza hub (2x2 or 3x3 cells at deck 1 = 0.0m) in colossal grids
  const mid = Math.floor(gridN / 2);
  const gladeCells = new Set();
  if (gridN >= 11) {
    for (let dx = -1; dx <= 0; dx++) {
      for (let dz = -1; dz <= 0; dz++) {
        const gx = mid + dx;
        const gz = mid + dz;
        sectorDeck[gx][gz] = 1;
        gladeCells.add(`${gx},${gz}`);
      }
    }
  }

  // 2) Select 4..9 interior sectors for Overpass-over-Underpass crossings
  const crossings = new Map();
  const crossingLocked = new Set([...gladeCells]);
  const targetCrossings = gridN >= 17 ? 9 : gridN >= 13 ? 7 : gridN >= 11 ? 5 : 3;
  const interiorPool = [];
  for (let gx = 1; gx < gridN - 1; gx++) {
    for (let gz = 1; gz < gridN - 1; gz++) {
      if (gladeCells.has(`${gx},${gz}`)) continue;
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
    // Also avoid immediate neighbors of the Central Glade Plaza so Plaza walls stay dramatic
    let nearGlade = false;
    for (const gk of gladeCells) {
      const [ggx, ggz] = gk.split(',').map(Number);
      if (Math.abs(ggx - gx) <= 1 && Math.abs(ggz - gz) <= 1) {
        nearGlade = true;
        break;
      }
    }
    if (nearGlade) continue;

    const underDeck = rng() < 0.35 ? 0 : rng() < 0.7 ? 1 : 2;
    const overDeck = clampDeck(underDeck + 1);
    const overAxis = rng() < 0.5 ? 'z' : 'x';
    crossings.set(`${gx},${gz}`, { gx, gz, overAxis, underDeck, overDeck });
    crossingLocked.add(`${gx},${gz}`);
    for (const d of DIRS) {
      const nx = gx + d.dx;
      const nz = gz + d.dz;
      const nKey = `${nx},${nz}`;
      if (crossingLocked.has(nKey)) continue;
      sectorDeck[nx][nz] = d.axis === overAxis ? overDeck : underDeck;
      crossingLocked.add(nKey);
    }
  }

  const deckFacing = (gx, gz, dir) => {
    const c = crossings.get(`${gx},${gz}`);
    if (!c) return sectorDeck[gx][gz];
    return dir.axis === c.overAxis ? c.overDeck : c.underDeck;
  };

  const terminalAt = (gx, gz, dir = null) => {
    const c = crossings.get(`${gx},${gz}`);
    if (!c) return `${gx},${gz}:flat`;
    if (!dir) return `${gx},${gz}:under`;
    return `${gx},${gz}:${dir.axis === c.overAxis ? 'over' : 'under'}`;
  };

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

  // 3) Carve spanning colossal labyrinth with |deltaDeck| <= 1 ramp constraint
  const openEdges = new Map();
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
      db = db > da ? da + 1 : da - 1;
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

  // Pre-open all internal edges inside the Central Glade Plaza
  for (const gk of gladeCells) {
    const [gx, gz] = gk.split(',').map(Number);
    for (const d of [DIRS[1], DIRS[3]]) {
      const nx = gx + d.dx;
      const nz = gz + d.dz;
      if (gladeCells.has(`${nx},${nz}`)) {
        tryOpenEdge(gx, gz, d, false);
      }
    }
  }

  const startId = terminalAt(0, gridN - 1, null);
  visited.add(startId);
  const stack = [{ gx: 0, gz: gridN - 1, stream: crossings.has(`0,${gridN - 1}`) ? 'under' : 'flat', lastDir: null }];

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const c = crossings.get(`${cur.gx},${cur.gz}`);
    const allowedDirs = c
      ? DIRS.filter((d) => (cur.stream === 'over' ? d.axis === c.overAxis : d.axis !== c.overAxis))
      : DIRS.slice();

    for (let i = allowedDirs.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [allowedDirs[i], allowedDirs[j]] = [allowedDirs[j], allowedDirs[i]];
    }
    // Straightaway momentum bias creates iconic long Maze Runner concrete avenues!
    if (cur.lastDir && rng() < 0.56) {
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

  // Selective braiding (~20%): preserves high-speed alternate routes while keeping genuine dead ends for closing-in traps!
  for (let gx = 0; gx < gridN; gx++) {
    for (let gz = 0; gz < gridN; gz++) {
      for (const d of [DIRS[1], DIRS[3]]) {
        const nx = gx + d.dx;
        const nz = gz + d.dz;
        if (nx >= gridN || nz >= gridN) continue;
        const k = edgeKey(gx, gz, nx, nz);
        if (openEdges.has(k)) continue;
        if (rng() < 0.20) tryOpenEdge(gx, gz, d, false);
      }
    }
  }

  for (const c of crossings.values()) {
    for (const d of DIRS) tryOpenEdge(c.gx, c.gz, d, true);
  }

  for (const e of openEdges.values()) {
    e.da = deckFacing(e.ax, e.az, e.dirAtoB);
    e.db = deckFacing(e.bx, e.bz, e.dirAtoB);
    e.ha = DECK_HEIGHTS[e.da];
    e.hb = DECK_HEIGHTS[e.db];
  }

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

  // 4) 4 Perimeter Entrances + 4 Perimeter Exits (plus Central Glade start option!)
  const entrances = [
    { id: 'E1', label: 'Glade Central Core', gx: mid - 1, gz: mid, outDir: DIRS[1], isGladeStart: gridN >= 11 },
    { id: 'E2', label: 'West Canyon Gate', gx: 0, gz: gridN - 2, outDir: DIRS[2] },
    { id: 'E3', label: 'South-West Bastion', gx: 2, gz: gridN - 1, outDir: DIRS[1] },
    { id: 'E4', label: 'South-East Gate', gx: gridN - 3, gz: gridN - 1, outDir: DIRS[1] },
  ];
  // If gridN < 11, place E1 cleanly on perimeter West-North gate
  if (gridN < 11) {
    entrances[0] = { id: 'E1', label: 'West Lower Gate', gx: 0, gz: 1, outDir: DIRS[2], isGladeStart: false };
  }

  const exits = [
    { id: 'X1', label: 'North-West Spire Exit', gx: 1, gz: 0, outDir: DIRS[0] },
    { id: 'X2', label: 'North-East Breach Exit', gx: gridN - 2, gz: 0, outDir: DIRS[0] },
    { id: 'X3', label: 'East Fortress Exit', gx: gridN - 1, gz: 2, outDir: DIRS[3] },
    { id: 'X4', label: 'South-East Outer Breach', gx: gridN - 1, gz: gridN - 3, outDir: DIRS[3] },
  ];

  for (const ent of entrances) {
    ent.deck = sectorDeck[ent.gx][ent.gz];
    ent.y = DECK_HEIGHTS[ent.deck];
    const c = sectorCenter(ent.gx, ent.gz, gridN);
    if (ent.isGladeStart) {
      // Spawn cleanly inside the open Central Glade Plaza facing North into the labyrinth!
      ent.spawnX = c.x + HALF_CELL * 0.5;
      ent.spawnZ = c.z;
      ent.heading = Math.PI; // facing North (-Z)
    } else {
      ent.spawnX = c.x + ent.outDir.dx * (HALF_CELL + 6.5);
      ent.spawnZ = c.z + ent.outDir.dz * (HALF_CELL + 6.5);
      ent.heading = Math.atan2(-ent.outDir.dx, -ent.outDir.dz);
    }
    ent.terminalId = terminalAt(ent.gx, ent.gz, null);
  }
  for (const ex of exits) {
    ex.deck = sectorDeck[ex.gx][ex.gz];
    ex.y = DECK_HEIGHTS[ex.deck];
    const c = sectorCenter(ex.gx, ex.gz, gridN);
    ex.portalX = c.x + ex.outDir.dx * (HALF_CELL + 5.5);
    ex.portalZ = c.z + ex.outDir.dz * (HALF_CELL + 5.5);
    ex.radius = 8.0;
    ex.terminalId = terminalAt(ex.gx, ex.gz, null);
  }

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

  for (let guard = 0; guard < 16; guard++) {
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
              if (Math.abs(da - db) > 1) sectorDeck[nx][nz] = clampDeck(da);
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

  for (const e of openEdges.values()) {
    e.da = deckFacing(e.ax, e.az, e.dirAtoB);
    e.db = deckFacing(e.bx, e.bz, e.dirAtoB);
    e.ha = DECK_HEIGHTS[e.da];
    e.hb = DECK_HEIGHTS[e.db];
  }

  // 5) Build Colossal 24m+ Concrete Geometry, Multi-Lane [up|normal|down] & [up|down|up|down] Roads,
  //    Tunnels, Dead-End Closing Traps, Wide [        ] Monoliths, Thin [] Dual-Pincer Blades, and more!
  const surfaces = [];
  const wallBoxes = [];
  const tunnels = [];
  const hazards = [];

  const isPortalOnSide = (gx, gz, dir) => {
    for (const ent of entrances) if (!ent.isGladeStart && ent.gx === gx && ent.gz === gz && ent.outDir.key === dir.key) return { kind: 'entrance', data: ent };
    for (const ex of exits) if (ex.gx === gx && ex.gz === gz && ex.outDir.key === dir.key) return { kind: 'exit', data: ex };
    return null;
  };

  // Perimeter approach & exit bastions
  for (const p of [...entrances.filter((e) => !e.isGladeStart), ...exits]) {
    const c = sectorCenter(p.gx, p.gz, gridN);
    const d = p.outDir;
    const minX = d.dx === 0 ? c.x - HALF_CORRIDOR : Math.min(c.x + d.dx * HALF_CORRIDOR, c.x + d.dx * (HALF_CELL + 14));
    const maxX = d.dx === 0 ? c.x + HALF_CORRIDOR : Math.max(c.x + d.dx * HALF_CORRIDOR, c.x + d.dx * (HALF_CELL + 14));
    const minZ = d.dz === 0 ? c.z - HALF_CORRIDOR : Math.min(c.z + d.dz * HALF_CORRIDOR, c.z + d.dz * (HALF_CELL + 14));
    const maxZ = d.dz === 0 ? c.z + HALF_CORRIDOR : Math.max(c.z + d.dz * HALF_CORRIDOR, c.z + d.dz * (HALF_CELL + 14));
    surfaces.push({
      id: `apron_${p.id}`,
      minX: minX - 0.1, maxX: maxX + 0.1, minZ: minZ - 0.1, maxZ: maxZ + 0.1,
      ha: p.y, hb: p.y, axis: d.axis, deck: p.deck, isRamp: false, isTunnel: false, ceilH: null,
    });
    if (d.axis === 'z') {
      wallBoxes.push({ minX: minX - 3.0, maxX: minX, minZ, maxZ, yMin: -6, yMax: p.y + WALL_HEIGHT });
      wallBoxes.push({ minX: maxX, maxX: maxX + 3.0, minZ, maxZ, yMin: -6, yMax: p.y + WALL_HEIGHT });
      const endZ = d.dz > 0 ? maxZ : minZ;
      wallBoxes.push({ minX: minX - 3.0, maxX: maxX + 3.0, minZ: endZ - 2.0, maxZ: endZ + 2.0, yMin: -6, yMax: p.y + 4.5 });
    } else {
      wallBoxes.push({ minX, maxX, minZ: minZ - 3.0, maxZ: minZ, yMin: -6, yMax: p.y + WALL_HEIGHT });
      wallBoxes.push({ minX, maxX, minZ: maxZ, maxZ: maxZ + 3.0, yMin: -6, yMax: p.y + WALL_HEIGHT });
      const endX = d.dx > 0 ? maxX : minX;
      wallBoxes.push({ minX: endX - 2.0, maxX: endX + 2.0, minZ: minZ - 3.0, maxZ: maxZ + 3.0, yMin: -6, yMax: p.y + 4.5 });
    }
  }

  // Track open-arm counts per sector to identify genuine DEAD ENDS!
  const sectorOpenDirs = Array.from({ length: gridN }, () =>
    Array.from({ length: gridN }, () => []),
  );
  for (let gx = 0; gx < gridN; gx++) {
    for (let gz = 0; gz < gridN; gz++) {
      for (const d of DIRS) {
        const nx = gx + d.dx;
        const nz = gz + d.dz;
        const portal = isPortalOnSide(gx, gz, d);
        const inBounds = nx >= 0 && nx < gridN && nz >= 0 && nz < gridN;
        if (inBounds ? openEdges.has(edgeKey(gx, gz, nx, nz)) : Boolean(portal)) {
          sectorOpenDirs[gx][gz].push(d);
        }
      }
    }
  }

  // Build towering 24m+ corner monoliths, open Glade plaza floor, crossings, and sector arms
  for (let gx = 0; gx < gridN; gx++) {
    for (let gz = 0; gz < gridN; gz++) {
      const c = sectorCenter(gx, gz, gridN);
      const cross = crossings.get(`${gx},${gz}`);
      const isGlade = gladeCells.has(`${gx},${gz}`);
      const topDeck = cross ? cross.overDeck : sectorDeck[gx][gz];
      // Vary tower roof height up to 30m for true colossal Maze Runner skyline silhouette!
      const skylineJitter = ((gx * 7 + gz * 13 + seed) % 4) * 2.2;
      const pierTop = DECK_HEIGHTS[topDeck] + WALL_HEIGHT + skylineJitter;

      if (!isGlade) {
        // 4 monumental 8m x 8m x ~28m tall concrete corner bastions around each intersection
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const px0 = sx < 0 ? c.x - HALF_CELL : c.x + HALF_CORRIDOR;
            const px1 = sx < 0 ? c.x - HALF_CORRIDOR : c.x + HALF_CELL;
            const pz0 = sz < 0 ? c.z - HALF_CELL : c.z + HALF_CORRIDOR;
            const pz1 = sz < 0 ? c.z - HALF_CORRIDOR : c.z + HALF_CELL;
            wallBoxes.push({ minX: px0, maxX: px1, minZ: pz0, maxZ: pz1, yMin: -6.5, yMax: pierTop, isPier: true });
          }
        }
      }

      if (cross) {
        const yUnder = DECK_HEIGHTS[cross.underDeck];
        const yOver = DECK_HEIGHTS[cross.overDeck];
        if (cross.overAxis === 'z') {
          surfaces.push({
            id: `under_${gx}_${gz}`,
            minX: c.x - HALF_CELL - 0.1, maxX: c.x + HALF_CELL + 0.1,
            minZ: c.z - HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR,
            ha: yUnder, hb: yUnder, axis: 'x', deck: cross.underDeck,
            isRamp: false, isTunnel: true, ceilH: yOver - SLAB_THICKNESS,
          });
          surfaces.push({
            id: `over_${gx}_${gz}`,
            minX: c.x - HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR,
            minZ: c.z - HALF_CELL - 0.1, maxZ: c.z + HALF_CELL + 0.1,
            ha: yOver, hb: yOver, axis: 'z', deck: cross.overDeck,
            isRamp: false, isTunnel: false, ceilH: null,
          });
          tunnels.push({
            minX: c.x - HALF_CELL, maxX: c.x + HALF_CELL,
            minZ: c.z - HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR,
            ha: yUnder, hb: yUnder, ceilY: yOver - SLAB_THICKNESS, roofTopY: yOver,
            axis: 'x', isUnderpass: true,
          });
          wallBoxes.push({ minX: c.x - HALF_CELL, maxX: c.x - HALF_CORRIDOR, minZ: c.z - HALF_CORRIDOR - 1.4, maxZ: c.z - HALF_CORRIDOR, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x + HALF_CORRIDOR, maxX: c.x + HALF_CELL, minZ: c.z - HALF_CORRIDOR - 1.4, maxZ: c.z - HALF_CORRIDOR, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x - HALF_CELL, maxX: c.x - HALF_CORRIDOR, minZ: c.z + HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR + 1.4, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x + HALF_CORRIDOR, maxX: c.x + HALF_CELL, minZ: c.z + HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR + 1.4, yMin: yUnder, yMax: yOver });

          wallBoxes.push({ minX: c.x - HALF_CORRIDOR - 0.9, maxX: c.x - HALF_CORRIDOR, minZ: c.z - HALF_CELL, maxZ: c.z + HALF_CELL, yMin: yOver, yMax: yOver + 1.6, isParapet: true });
          wallBoxes.push({ minX: c.x + HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR + 0.9, minZ: c.z - HALF_CELL, maxZ: c.z + HALF_CELL, yMin: yOver, yMax: yOver + 1.6, isParapet: true });
        } else {
          surfaces.push({
            id: `under_${gx}_${gz}`,
            minX: c.x - HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR,
            minZ: c.z - HALF_CELL - 0.1, maxZ: c.z + HALF_CELL + 0.1,
            ha: yUnder, hb: yUnder, axis: 'z', deck: cross.underDeck,
            isRamp: false, isTunnel: true, ceilH: yOver - SLAB_THICKNESS,
          });
          surfaces.push({
            id: `over_${gx}_${gz}`,
            minX: c.x - HALF_CELL - 0.1, maxX: c.x + HALF_CELL + 0.1,
            minZ: c.z - HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR,
            ha: yOver, hb: yOver, axis: 'x', deck: cross.overDeck,
            isRamp: false, isTunnel: false, ceilH: null,
          });
          tunnels.push({
            minX: c.x - HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR,
            minZ: c.z - HALF_CELL, maxZ: c.z + HALF_CELL,
            ha: yUnder, hb: yUnder, ceilY: yOver - SLAB_THICKNESS, roofTopY: yOver,
            axis: 'z', isUnderpass: true,
          });
          wallBoxes.push({ minX: c.x - HALF_CORRIDOR - 1.4, maxX: c.x - HALF_CORRIDOR, minZ: c.z - HALF_CELL, maxZ: c.z - HALF_CORRIDOR, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x - HALF_CORRIDOR - 1.4, maxX: c.x - HALF_CORRIDOR, minZ: c.z + HALF_CORRIDOR, maxZ: c.z + HALF_CELL, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x + HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR + 1.4, minZ: c.z - HALF_CELL, maxZ: c.z - HALF_CORRIDOR, yMin: yUnder, yMax: yOver });
          wallBoxes.push({ minX: c.x + HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR + 1.4, minZ: c.z + HALF_CORRIDOR, maxZ: c.z + HALF_CELL, yMin: yUnder, yMax: yOver });

          wallBoxes.push({ minX: c.x - HALF_CELL, maxX: c.x + HALF_CELL, minZ: c.z - HALF_CORRIDOR - 0.9, maxZ: c.z - HALF_CORRIDOR, yMin: yOver, yMax: yOver + 1.6, isParapet: true });
          wallBoxes.push({ minX: c.x - HALF_CELL, maxX: c.x + HALF_CELL, minZ: c.z + HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR + 0.9, yMin: yOver, yMax: yOver + 1.6, isParapet: true });
        }
      } else {
        const deck = sectorDeck[gx][gz];
        const y = DECK_HEIGHTS[deck];
        if (isGlade) {
          // Open full 32x32 plaza slab so the Central Glade Plaza has massive driving freedom!
          surfaces.push({
            id: `glade_${gx}_${gz}`,
            minX: c.x - HALF_CELL - 0.2, maxX: c.x + HALF_CELL + 0.2,
            minZ: c.z - HALF_CELL - 0.2, maxZ: c.z + HALF_CELL + 0.2,
            ha: y, hb: y, axis: 'x', deck, isRamp: false, isTunnel: false, ceilH: null,
          });
        } else {
          surfaces.push({
            id: `pad_${gx}_${gz}`,
            minX: c.x - HALF_CORRIDOR - 0.2, maxX: c.x + HALF_CORRIDOR + 0.2,
            minZ: c.z - HALF_CORRIDOR - 0.2, maxZ: c.z + HALF_CORRIDOR + 0.2,
            ha: y, hb: y, axis: 'x', deck, isRamp: false, isTunnel: false, ceilH: null,
          });
        }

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
              wallBoxes.push({ minX: c.x - HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR, minZ: z0, maxZ: z1, yMin: -6.5, yMax: pierTop });
            } else {
              const x0 = d.dx < 0 ? c.x - HALF_CELL : c.x + HALF_CORRIDOR;
              const x1 = d.dx < 0 ? c.x - HALF_CORRIDOR : c.x + HALF_CELL;
              wallBoxes.push({ minX: x0, maxX: x1, minZ: c.z - HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR, yMin: -6.5, yMax: pierTop });
            }
          } else if (portal) {
            if (d.axis === 'z') {
              const z0 = d.dz < 0 ? c.z - HALF_CELL : c.z + HALF_CORRIDOR;
              const z1 = d.dz < 0 ? c.z - HALF_CORRIDOR : c.z + HALF_CELL;
              surfaces.push({
                id: `gate_${gx}_${gz}_${d.key}`,
                minX: c.x - HALF_CORRIDOR, maxX: c.x + HALF_CORRIDOR, minZ: z0 - 0.15, maxZ: z1 + 0.15,
                ha: y, hb: y, axis: 'z', deck, isRamp: false, isTunnel: false, ceilH: null,
              });
            } else {
              const x0 = d.dx < 0 ? c.x - HALF_CELL : c.x + HALF_CORRIDOR;
              const x1 = d.dx < 0 ? c.x - HALF_CORRIDOR : c.x + HALF_CELL;
              surfaces.push({
                id: `gate_${gx}_${gz}_${d.key}`,
                minX: x0 - 0.15, maxX: x1 + 0.15, minZ: c.z - HALF_CORRIDOR, maxZ: c.z + HALF_CORRIDOR,
                ha: y, hb: y, axis: 'x', deck, isRamp: false, isTunnel: false, ceilH: null,
              });
            }
          }
        }
      }
    }
  }

  // Build every 16m open edge connector:
  //   - Multi-lane undulating roadways: [UP | NORMAL | DOWN] (3 lanes) & [UP | DOWN | UP | DOWN] (4 lanes)!
  //   - Smooth 16m ramps connecting 4 vertical tiers (-4.8m / 0m / +5.4m / +10.8m)
  //   - Enclosed flat & sloped concrete tunnels
  const candidateFlatEdges = [];
  const candidateCrossArms = [];
  const multiLaneEdgeKeys = new Set();

  for (const e of openEdges.values()) {
    const ca = sectorCenter(e.ax, e.az, gridN);
    const cb = sectorCenter(e.bx, e.bz, gridN);
    const d = e.dirAtoB;
    const isRamp = e.ha !== e.hb;
    const touchesGlade = gladeCells.has(`${e.ax},${e.az}`) && gladeCells.has(`${e.bx},${e.bz}`);
    const touchesCrossing = crossings.has(`${e.ax},${e.az}`) || crossings.has(`${e.bx},${e.bz}`);

    let minX, maxX, minZ, maxZ, ha, hb;
    if (d.axis === 'x') {
      const aRight = d.dx > 0;
      minX = (aRight ? ca.x + HALF_CORRIDOR : cb.x + HALF_CORRIDOR) - 0.2;
      maxX = (aRight ? cb.x - HALF_CORRIDOR : ca.x - HALF_CORRIDOR) + 0.2;
      minZ = ca.z - HALF_CORRIDOR;
      maxZ = ca.z + HALF_CORRIDOR;
      ha = aRight ? e.ha : e.hb;
      hb = aRight ? e.hb : e.ha;
    } else {
      const aBottom = d.dz > 0;
      minX = ca.x - HALF_CORRIDOR;
      maxX = ca.x + HALF_CORRIDOR;
      minZ = (aBottom ? ca.z + HALF_CORRIDOR : cb.z + HALF_CORRIDOR) - 0.2;
      maxZ = (aBottom ? cb.z - HALF_CORRIDOR : ca.z - HALF_CORRIDOR) + 0.2;
      ha = aBottom ? e.ha : e.hb;
      hb = aBottom ? e.hb : e.ha;
    }

    if (touchesGlade) continue; // Glade cells already cover their 32x32 open floor seamlessly

    // ~36% of flat non-crossing, non-tunnel spans become multi-lane [up|normal|down] or [up|down|up|down] concrete tracks!
    const tryMultiLane = !isRamp && !touchesCrossing && rng() < 0.36;
    const makeTunnel = !tryMultiLane && !touchesCrossing && (isRamp ? rng() < 0.38 : rng() < 0.24);

    if (tryMultiLane) {
      multiLaneEdgeKeys.add(e.key);
      const is4Lane = rng() < 0.48;
      // 3-lane [UP | NORMAL | DOWN] or 4-lane [UP | DOWN | UP | DOWN] across 16m width
      const pattern = is4Lane ? [2.6, -2.6, 2.6, -2.6] : [2.7, 0.0, -2.7];
      const laneCount = pattern.length;
      const laneWidth = CORRIDOR_WIDTH / laneCount;
      for (let li = 0; li < laneCount; li++) {
        const lMinX = d.axis === 'z' ? minX + li * laneWidth : minX;
        const lMaxX = d.axis === 'z' ? minX + (li + 1) * laneWidth : maxX;
        const lMinZ = d.axis === 'x' ? minZ + li * laneWidth : minZ;
        const lMaxZ = d.axis === 'x' ? minZ + (li + 1) * laneWidth : maxZ;
        const delta = pattern[li];
        surfaces.push({
          id: `lane_${e.key}_${li}`,
          minX: lMinX - 0.03, maxX: lMaxX + 0.03,
          minZ: lMinZ - 0.03, maxZ: lMaxZ + 0.03,
          ha, hb: ha,
          axis: d.axis,
          deck: e.da,
          isRamp: false,
          isTunnel: false,
          ceilH: null,
          laneDelta: delta,
          laneMode: is4Lane ? 'up_down_up_down' : 'up_norm_down',
        });
      }
    } else {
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
          minX: minX + 0.2, maxX: maxX - 0.2,
          minZ: minZ + 0.2, maxZ: maxZ - 0.2,
          ha, hb,
          ceilY: ha + TUNNEL_CLEAR_HEIGHT,
          ceilYb: hb + TUNNEL_CLEAR_HEIGHT,
          roofTopY: ha + TUNNEL_CLEAR_HEIGHT + SLAB_THICKNESS,
          axis: d.axis,
          isRamp,
          isUnderpass: false,
        });
      }
    }

    const spanCx = (minX + maxX) * 0.5;
    const spanCz = (minZ + maxZ) * 0.5;
    if (!isRamp && !touchesCrossing) {
      candidateFlatEdges.push({
        key: e.key,
        cx: spanCx,
        cz: spanCz,
        axis: d.axis,
        y: ha,
        isTunnel: makeTunnel,
        isMultiLane: tryMultiLane,
      });
    }
  }

  // Collect flat interior junction pads (including Glade plaza corners!)
  for (let gx = 1; gx < gridN - 1; gx++) {
    for (let gz = 1; gz < gridN - 1; gz++) {
      if (crossings.has(`${gx},${gz}`)) continue;
      if (entrances.some((ent) => ent.gx === gx && ent.gz === gz)) continue;
      if (exits.some((ex) => ex.gx === gx && ex.gz === gz)) continue;
      const c = sectorCenter(gx, gz, gridN);
      candidateCrossArms.push({
        gx, gz,
        cx: c.x, cz: c.z,
        y: DECK_HEIGHTS[sectorDeck[gx][gz]],
        axis: rng() < 0.5 ? 'x' : 'z',
        isGlade: gladeCells.has(`${gx},${gz}`),
      });
    }
  }

  // Identify dead-end chambers (interior degree === 1, non-crossing, non-entrance, non-exit)
  const deadEndSectors = [];
  for (let gx = 0; gx < gridN; gx++) {
    for (let gz = 0; gz < gridN; gz++) {
      if (crossings.has(`${gx},${gz}`) || gladeCells.has(`${gx},${gz}`)) continue;
      if (entrances.some((e) => e.gx === gx && e.gz === gz)) continue;
      if (exits.some((e) => e.gx === gx && e.gz === gz)) continue;
      const openList = sectorOpenDirs[gx][gz];
      if (openList.length === 1) {
        const c = sectorCenter(gx, gz, gridN);
        deadEndSectors.push({
          gx, gz,
          cx: c.x, cz: c.z,
          y: DECK_HEIGHTS[sectorDeck[gx][gz]],
          openDir: openList[0],
        });
      }
    }
  }

  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  };
  shuffle(candidateFlatEdges);
  shuffle(candidateCrossArms);
  shuffle(deadEndSectors);

  const usedEdgeCenters = [];
  const usedJunctionCenters = [];
  const farFromEdges = (x, z, minSep = 15.0) =>
    usedEdgeCenters.every((p) => Math.hypot(p.x - x, p.z - z) >= minSep);
  const farFromJunctions = (x, z, minSep = 26.0) =>
    usedJunctionCenters.every((p) => Math.hypot(p.x - x, p.z - z) >= minSep);
  const farFromEntrances = (x, z) =>
    entrances.every((ent) => Math.hypot(ent.spawnX - x, ent.spawnZ - z) >= 26);

  // ── 1) CLOSING-IN DEAD-END TRAPS ("make deadends close in or move a block to crush vehicles!")
  let deadEndCount = 0;
  for (const de of deadEndSectors) {
    if (!farFromEntrances(de.cx, de.cz)) continue;
    deadEndCount++;
    hazards.push({
      id: `deadend_${deadEndCount}`,
      kind: 'deadend_trap',
      cx: de.cx,
      cz: de.cz,
      yBase: de.y,
      openDir: de.openDir,
      height: 11.5,
      chamberWidth: CORRIDOR_WIDTH,
      wallThickness: 4.5,
      pistonDepth: 6.2,
      period: 6.4 + rng() * 1.6,
      phase: rng() * Math.PI * 2,
    });
  }

  const scaleFactor = gridN >= 17 ? 1.55 : gridN >= 14 ? 1.25 : gridN >= 11 ? 0.9 : 0.65;
  const q = (n) => Math.max(3, Math.round(n * scaleFactor));
  const targets = {
    thin_pincer: q(9),
    wide_monolith: q(8),
    drop_gate: q(9),
    clam_gate: q(6),
    riser_wall: q(9),
    crusher: q(8),
    door: q(9),
    swing_gate: q(8),
    wave_wall: q(8),
    shifter: q(7),
  };
  const counts = Object.fromEntries(Object.keys(targets).map((k) => [k, 0]));

  const placeEdgeMechanism = (kind, allowMultiLane, allowTunnel, minSep, factory) => {
    for (const cand of candidateFlatEdges) {
      if (counts[kind] >= targets[kind]) break;
      if (!allowTunnel && cand.isTunnel) continue;
      if (!allowMultiLane && cand.isMultiLane) continue;
      if (!farFromEntrances(cand.cx, cand.cz)) continue;
      if (!farFromEdges(cand.cx, cand.cz, minSep)) continue;
      usedEdgeCenters.push({ x: cand.cx, z: cand.cz });
      hazards.push(factory(cand, counts[kind] + 1));
      counts[kind]++;
    }
  };

  // 2) VERY THIN NARROW WALLS [] WITH BOTH ENDS COMING IN (3 parallel razor-thin concrete blades slicing -> [] <-!)
  placeEdgeMechanism('thin_pincer', true, false, 16, (cand, idx) => ({
    id: `pincer_${idx}`,
    kind: 'thin_pincer',
    cx: cand.cx,
    cz: cand.cz,
    yBase: cand.y,
    height: 11.0,
    corridorAxis: cand.axis,
    moveAxis: cand.axis === 'x' ? 'z' : 'x',
    bladeCount: 3,
    bladeSpacing: 4.4,
    bladeThickness: 0.60, // razor-thin [] wall profile!
    bladeSpan: HALF_CORRIDOR + 1.0,
    period: 3.8 + rng() * 1.4,
    phase: rng() * Math.PI * 2,
  }));

  // 3) VERY WIDE WALLS [        ] (massive broad concrete monoliths gliding across wide avenues & junctions!)
  for (const cand of candidateCrossArms) {
    if (counts.wide_monolith >= targets.wide_monolith) break;
    if (!farFromEntrances(cand.cx, cand.cz)) continue;
    if (!farFromJunctions(cand.cx, cand.cz, 26)) continue;
    usedJunctionCenters.push({ x: cand.cx, z: cand.cz });
    hazards.push({
      id: `wide_${counts.wide_monolith + 1}`,
      kind: 'wide_monolith',
      cx: cand.cx,
      cz: cand.cz,
      yBase: cand.y,
      height: 14.5,
      moveAxis: cand.axis,
      amplitude: 5.2,
      wallWidth: cand.axis === 'x' ? 11.6 : 5.4,
      wallDepth: cand.axis === 'z' ? 11.6 : 5.4,
      period: 5.8 + rng() * 2.0,
      phase: rng() * Math.PI * 2,
    });
    counts.wide_monolith++;
  }

  // 4) Overhead Guillotine Drop Doors (closing down vertically from high gantries)
  placeEdgeMechanism('drop_gate', false, false, 15, (cand, idx) => ({
    id: `drop_${idx}`,
    kind: 'drop_gate',
    cx: cand.cx,
    cz: cand.cz,
    yBase: cand.y,
    slabHeight: 8.5,
    openClearance: 5.2,
    corridorAxis: cand.axis,
    thickness: 2.2,
    width: CORRIDOR_WIDTH - 0.3,
    period: 5.2 + rng() * 1.8,
    phase: rng() * Math.PI * 2,
  }));

  // 5) Vertical Clam-Gates (upper drops down + lower rises up -> <- vertically)
  placeEdgeMechanism('clam_gate', false, false, 15, (cand, idx) => ({
    id: `clam_${idx}`,
    kind: 'clam_gate',
    cx: cand.cx,
    cz: cand.cz,
    yBase: cand.y,
    halfHeight: 3.4,
    openHalfGap: 2.6,
    corridorAxis: cand.axis,
    thickness: 2.2,
    width: CORRIDOR_WIDTH - 0.3,
    period: 5.5 + rng() * 1.8,
    phase: rng() * Math.PI * 2,
  }));

  // 6) Fast-Cycling Up/Down Floor Risers (stay flush open ~68% so corridors stay free!)
  placeEdgeMechanism('riser_wall', false, true, 15, (cand, idx) => ({
    id: `riser_${idx}`,
    kind: 'riser_wall',
    cx: cand.cx,
    cz: cand.cz,
    yBase: cand.y,
    maxHeight: cand.isTunnel ? TUNNEL_CLEAR_HEIGHT - 0.15 : 6.4,
    corridorAxis: cand.axis,
    thickness: 2.8,
    width: CORRIDOR_WIDTH - 0.4,
    period: 6.0 + rng() * 2.0,
    phase: rng() * Math.PI * 2,
    isTunnel: cand.isTunnel,
  }));

  // 7) Colossal -><- Opposing Concrete Crushers
  placeEdgeMechanism('crusher', false, true, 15, (cand, idx) => ({
    id: `crusher_${idx}`,
    kind: 'crusher',
    cx: cand.cx,
    cz: cand.cz,
    yBase: cand.y,
    height: cand.isTunnel ? TUNNEL_CLEAR_HEIGHT - 0.15 : 10.5,
    corridorAxis: cand.axis,
    moveAxis: cand.axis === 'x' ? 'z' : 'x',
    period: 5.4 + rng() * 1.6,
    phase: rng() * Math.PI * 2,
    jawThickness: 8.2,
    jawLength: 7.4,
    isTunnel: cand.isTunnel,
  }));

  // 8) Fast-Cycling Sliding Concrete Bulkhead Doors (wide open ~70% of cycle — never permanently jammed!)
  placeEdgeMechanism('door', false, true, 14, (cand, idx) => ({
    id: `door_${idx}`,
    kind: 'door',
    cx: cand.cx,
    cz: cand.cz,
    yBase: cand.y,
    height: cand.isTunnel ? TUNNEL_CLEAR_HEIGHT - 0.1 : 9.8,
    corridorAxis: cand.axis,
    moveAxis: cand.axis === 'x' ? 'z' : 'x',
    period: 6.0 + rng() * 2.0,
    phase: rng() * Math.PI * 2,
    doorThickness: 1.9,
    isDouble: rng() < 0.72,
    isTunnel: cand.isTunnel,
  }));

  // 9) Rotating 90° Swing Blast Gates inside colossal junctions
  for (const cand of candidateCrossArms) {
    if (counts.swing_gate >= targets.swing_gate) break;
    if (!farFromEntrances(cand.cx, cand.cz)) continue;
    if (!farFromJunctions(cand.cx, cand.cz, 24)) continue;
    usedJunctionCenters.push({ x: cand.cx, z: cand.cz });
    const sx = rng() < 0.5 ? -1 : 1;
    const sz = rng() < 0.5 ? -1 : 1;
    hazards.push({
      id: `swing_${counts.swing_gate + 1}`,
      kind: 'swing_gate',
      cx: cand.cx,
      cz: cand.cz,
      pivotX: cand.cx + sx * 7.2,
      pivotZ: cand.cz + sz * 7.2,
      cornerSignX: sx,
      cornerSignZ: sz,
      yBase: cand.y,
      height: 11.0,
      armLength: 12.2,
      thickness: 1.8,
      period: 6.2 + rng() * 2.2,
      phase: rng() * Math.PI * 2,
    });
    counts.swing_gate++;
  }

  // 10) 3-Fin Hydraulic Wave Walls
  for (const cand of candidateCrossArms) {
    if (counts.wave_wall >= targets.wave_wall) break;
    if (!farFromEntrances(cand.cx, cand.cz)) continue;
    if (!farFromJunctions(cand.cx, cand.cz, 24)) continue;
    usedJunctionCenters.push({ x: cand.cx, z: cand.cz });
    hazards.push({
      id: `wave_${counts.wave_wall + 1}`,
      kind: 'wave_wall',
      cx: cand.cx,
      cz: cand.cz,
      yBase: cand.y,
      height: 10.5,
      moveAxis: cand.axis,
      finSpacing: 4.8,
      finCount: 3,
      amplitude: 5.2,
      finWidth: 3.4,
      finThickness: 1.5,
      period: 4.4 + rng() * 1.5,
      phase: rng() * Math.PI * 2,
    });
    counts.wave_wall++;
  }

  // 11) Lateral Shifting Monolith Walls
  for (const cand of candidateCrossArms) {
    if (counts.shifter >= targets.shifter) break;
    if (!farFromEntrances(cand.cx, cand.cz)) continue;
    if (!farFromJunctions(cand.cx, cand.cz, 24)) continue;
    usedJunctionCenters.push({ x: cand.cx, z: cand.cz });
    hazards.push({
      id: `shifter_${counts.shifter + 1}`,
      kind: 'shifter',
      cx: cand.cx,
      cz: cand.cz,
      yBase: cand.y,
      height: 12.0,
      moveAxis: cand.axis,
      amplitude: 5.8,
      period: 5.2 + rng() * 2.0,
      phase: rng() * Math.PI * 2,
      wallWidth: cand.axis === 'x' ? 5.6 : 3.4,
      wallDepth: cand.axis === 'z' ? 5.6 : 3.4,
    });
    counts.shifter++;
  }

  // Backfill edge mechanisms if any category was short on smaller grids
  placeEdgeMechanism('thin_pincer', true, false, 11, (cand, idx) => ({
    id: `pincer_${idx}`, kind: 'thin_pincer', cx: cand.cx, cz: cand.cz, yBase: cand.y,
    height: 11.0, corridorAxis: cand.axis, moveAxis: cand.axis === 'x' ? 'z' : 'x',
    bladeCount: 3, bladeSpacing: 4.4, bladeThickness: 0.60, bladeSpan: HALF_CORRIDOR + 1.0,
    period: 3.9 + rng() * 1.2, phase: rng() * Math.PI * 2,
  }));
  placeEdgeMechanism('drop_gate', false, false, 11, (cand, idx) => ({
    id: `drop_${idx}`, kind: 'drop_gate', cx: cand.cx, cz: cand.cz, yBase: cand.y,
    slabHeight: 8.5, openClearance: 5.2, corridorAxis: cand.axis, thickness: 2.2,
    width: CORRIDOR_WIDTH - 0.3, period: 5.2 + rng() * 1.8, phase: rng() * Math.PI * 2,
  }));
  placeEdgeMechanism('riser_wall', false, true, 11, (cand, idx) => ({
    id: `riser_${idx}`, kind: 'riser_wall', cx: cand.cx, cz: cand.cz, yBase: cand.y,
    maxHeight: cand.isTunnel ? TUNNEL_CLEAR_HEIGHT - 0.15 : 6.4, corridorAxis: cand.axis,
    thickness: 2.8, width: CORRIDOR_WIDTH - 0.4, period: 6.0 + rng() * 1.8, phase: rng() * Math.PI * 2,
    isTunnel: cand.isTunnel,
  }));

  return {
    seed,
    gridN,
    sectorDeck,
    gladeCells: [...gladeCells],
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

// ── Multi-Level & Undulating [up | normal | down] Surface Sampler ───────────
export function evaluateSurfaceHeight(surface, x, z) {
  if (surface.laneDelta) {
    const span = surface.axis === 'x' ? surface.maxX - surface.minX || 1 : surface.maxZ - surface.minZ || 1;
    const coord = surface.axis === 'x' ? x - surface.minX : z - surface.minZ;
    const t = Math.max(0, Math.min(1, coord / span));
    // Smooth cosine arch (+UP) or trench (-DOWN) flush at t=0 & t=1!
    return surface.ha + surface.laneDelta * 0.5 * (1 - Math.cos(Math.PI * 2 * t));
  }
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
    if (h <= refY + 2.15 && h > best) {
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
