// main.js — Colossal Maze Runner–scale Kinetic Concrete Labyrinth runtime:
//   - 15x15 (480m) default up to 19x19 (608m) procedural multi-level canyons
//   - 4 vertical tiers (-4.8m, 0.0m, +5.4m, +10.8m) + [up|normal|down] & [up|down|up|down] tracks
//   - 11 kinetic hazard mechanisms including proximity-triggered closing-in dead-end traps,
//     very wide [        ] monoliths, and very thin [] dual-end slicing blade pincers
//   - Switchable Full Blueprint vs Tactical Zoom radar minimap

import * as THREE from 'three';
import {
  CELL_SIZE,
  DECK_HEIGHTS,
  generateLabyrinth,
  pickRandomSeed,
  sampleSurface,
} from './MazeGenerator.js';
import { HazardSimulation, resolveMazeCollisions } from './KineticHazards.js';
import { VehicleRig } from './VehicleRig.js';
import { LabyrinthWorld } from './LabyrinthWorld.js';

const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2026);
scene.fog = new THREE.FogExp2(0x1b2026, 0.0023);

const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.2, 1100);
camera.position.set(0, 14, 28);

// Dramatic high-angle Maze Runner canyon sunlight casting deep architectural shadows
const sun = new THREE.DirectionalLight(0xf6eedf, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -140;
sun.shadow.camera.right = 140;
sun.shadow.camera.top = 140;
sun.shadow.camera.bottom = -140;
sun.shadow.camera.far = 420;
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

const hemi = new THREE.HemisphereLight(0xb7cbe0, 0x383e45, 0.9);
scene.add(hemi);

const world = new LabyrinthWorld(scene);
const car = new VehicleRig(scene);

// ── DOM References ───────────────────────────────────────────────────────────
const el = (id) => document.getElementById(id);
const hudSeed = el('hudSeed');
const hudSizeBtn = el('btnGridSize');
const hudEntBtns = el('entranceBar');
const hudDeck = el('hudDeck');
const hudStatusTag = el('hudStatusTag');
const hudSpeed = el('hudSpeed');
const hudBoostFill = el('boostFill');
const hudTime = el('hudTime');
const hudCloseCalls = el('hudCloseCalls');
const hudEscapes = el('hudEscapes');
const jawAlert = el('jawAlert');
const minimapCanvas = el('minimap');
const minimap = minimapCanvas.getContext('2d');
const minimapCap = el('minimapCap');
const banner = el('banner');
const bannerTitle = el('bannerTitle');
const bannerText = el('bannerText');
const flashEl = el('flash');
const designPanel = el('design');

// ── State ────────────────────────────────────────────────────────────────────
let gridN = 15; // Colossal 15x15 = 480m x 480m default!
let currentSeed = pickRandomSeed();
let entranceIdx = 0;
let maze = null;
let hazardSim = null;
let runTime = 0;
let closeCalls = 0;
let escapes = 0;
let finished = false;
let cameraMode = 'chase'; // 'chase' | 'hood' | 'overhead'
let radarZoomed = false;
let shake = 0;
let flashAmt = 0;
let elapsed = 0;

function loadMaze(newSeed, resetEntrance = true) {
  currentSeed = newSeed >>> 0;
  maze = generateLabyrinth(currentSeed, gridN);
  hazardSim = new HazardSimulation(maze);
  world.build(maze);
  if (resetEntrance) entranceIdx = 0;
  entranceIdx = entranceIdx % maze.entrances.length;
  spawnAtEntrance(entranceIdx);
  renderEntranceButtons();
  hudSeed.textContent = `#${currentSeed}`;
  hudSizeBtn.textContent = `${gridN}×${gridN} (${gridN * CELL_SIZE}m)`;
}

function spawnAtEntrance(idx) {
  entranceIdx = Math.max(0, Math.min(maze.entrances.length - 1, idx));
  const ent = maze.entrances[entranceIdx];
  car.reset(maze, ent);
  runTime = 0;
  finished = false;
  shake = 0;
  flashAmt = 0;
  banner.style.display = 'none';
  banner.className = 'panel';
  updateEntranceHighlight();
}

function renderEntranceButtons() {
  hudEntBtns.innerHTML = '';
  maze.entrances.forEach((ent, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = ent.id;
    btn.title = `${ent.label} (Key ${i + 1})`;
    btn.addEventListener('click', () => spawnAtEntrance(i));
    hudEntBtns.appendChild(btn);
  });
  updateEntranceHighlight();
}

function updateEntranceHighlight() {
  [...hudEntBtns.children].forEach((btn, i) => {
    btn.classList.toggle('active', i === entranceIdx);
  });
}

// ── Controls & Buttons ───────────────────────────────────────────────────────
const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyR') spawnAtEntrance(entranceIdx);
  if (e.code === 'KeyN') loadMaze(pickRandomSeed(), false);
  if (e.code === 'Digit1') spawnAtEntrance(0);
  if (e.code === 'Digit2' && maze.entrances.length > 1) spawnAtEntrance(1);
  if (e.code === 'Digit3' && maze.entrances.length > 2) spawnAtEntrance(2);
  if (e.code === 'Digit4' && maze.entrances.length > 3) spawnAtEntrance(3);
  if (e.code === 'KeyF') cameraMode = cameraMode === 'overhead' ? 'chase' : 'overhead';
  if (e.code === 'KeyC') cameraMode = cameraMode === 'hood' ? 'chase' : 'hood';
  if (e.code === 'KeyZ') toggleRadarZoom();
  if (e.code === 'KeyM') designPanel.style.display = designPanel.style.display === 'none' ? '' : 'none';
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function toggleRadarZoom() {
  radarZoomed = !radarZoomed;
  if (minimapCap) {
    minimapCap.textContent = radarZoomed
      ? 'TACTICAL ZOOM (180m) · CLICK OR Z FOR FULL MAP'
      : 'FULL COLOSSAL BLUEPRINT · CLICK OR Z TO ZOOM';
  }
}

minimapCanvas.addEventListener('click', toggleRadarZoom);
el('btnNewMaze').addEventListener('click', () => loadMaze(pickRandomSeed(), false));
el('btnRetry').addEventListener('click', () => spawnAtEntrance(entranceIdx));
el('btnCamMode').addEventListener('click', () => {
  cameraMode = cameraMode === 'chase' ? 'hood' : cameraMode === 'hood' ? 'overhead' : 'chase';
});
hudSizeBtn.addEventListener('click', () => {
  gridN = gridN === 15 ? 19 : gridN === 19 ? 11 : 15;
  loadMaze(pickRandomSeed(), true);
});
el('bannerRetry').addEventListener('click', () => spawnAtEntrance(entranceIdx));
el('bannerNewMaze').addEventListener('click', () => loadMaze(pickRandomSeed(), false));

const readInput = () => ({
  throttle: keys.KeyW || keys.ArrowUp ? 1 : 0,
  brake: keys.KeyS || keys.ArrowDown ? 1 : 0,
  steer: (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0),
  handbrake: Boolean(keys.Space),
  boost: Boolean(keys.ShiftLeft || keys.ShiftRight),
});

const fmtTime = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

// ── Multi-Level Colossal Blueprint / Tactical Radar Minimap ──────────────────
function drawMinimap() {
  const S = 232;
  const worldSpan = radarZoomed ? 185 : maze.gridN * CELL_SIZE + 80;
  const cxWorld = radarZoomed ? car.x : 0;
  const czWorld = radarZoomed ? car.z : 0;
  const scale = S / worldSpan;
  const toM = (wx, wz) => [S * 0.5 + (wx - cxWorld) * scale, S * 0.5 + (wz - czWorld) * scale];

  minimap.clearRect(0, 0, S, S);
  minimap.fillStyle = '#111418';
  minimap.fillRect(0, 0, S, S);

  // 4-tier color palette (-4.8m Trench, 0.0m Glade, +5.4m Mid, +10.8m Skyway)
  const deckColors = ['#2b3b4e', '#464e59', '#4a7294', '#a88448'];

  const sorted = [...maze.surfaces].sort((a, b) => Math.max(a.ha, a.hb) - Math.max(b.ha, b.hb));
  for (const s of sorted) {
    const [x0, y0] = toM(s.minX, s.minZ);
    const [x1, y1] = toM(s.maxX, s.maxZ);
    const w = x1 - x0;
    const h = y1 - y0;
    if (x1 < 0 || x0 > S || y1 < 0 || y0 > S) continue;

    if (s.laneDelta !== undefined) {
      minimap.fillStyle = s.laneDelta > 0.2 ? '#4bb6e8' : s.laneDelta < -0.2 ? '#29496e' : '#576270';
    } else {
      minimap.fillStyle = s.isRamp ? '#916e3c' : deckColors[s.deck] || deckColors[1];
    }
    minimap.fillRect(x0, y0, Math.max(1, w), Math.max(1, h));

    if (s.isTunnel) {
      minimap.strokeStyle = 'rgba(255, 194, 112, 0.52)';
      minimap.lineWidth = 1;
      minimap.strokeRect(x0 + 0.5, y0 + 0.5, Math.max(1, w - 1), Math.max(1, h - 1));
    }
  }

  // Draw all 11 kinetic hazard mechanisms
  for (const inst of hazardSim.instances) {
    const h = inst.spec;
    for (const b of inst.boxes) {
      const [bx0, by0] = toM(b.minX, b.minZ);
      const [bx1, by1] = toM(b.maxX, b.maxZ);
      if (bx1 < 0 || bx0 > S || by1 < 0 || by0 > S) continue;
      let col = '#94a7be';
      if (h.kind === 'deadend_trap') col = inst.warning > 0.25 ? '#ff2424' : '#ff6844';
      else if (h.kind === 'thin_pincer') col = '#ff4eb8';
      else if (h.kind === 'wide_monolith') col = '#d2dbe6';
      else if (h.kind === 'crusher' || h.kind === 'drop_gate' || h.kind === 'clam_gate') {
        col = inst.warning > 0.3 ? '#ff3838' : '#ff8a3d';
      } else if (h.kind === 'riser_wall') {
        col = b.yMax > h.yBase + 0.5 ? '#ff7c3a' : '#4be08a';
      } else if (h.kind === 'door') {
        col = '#f0be59';
      } else if (h.kind === 'wave_wall') {
        col = '#c58eff';
      }
      minimap.fillStyle = col;
      minimap.fillRect(bx0, by0, Math.max(1.4, bx1 - bx0), Math.max(1.4, by1 - by0));
    }
    for (const o of inst.obbs) {
      const [ox, oy] = toM(o.cx, o.cz);
      if (ox < -20 || ox > S + 20 || oy < -20 || oy > S + 20) continue;
      minimap.save();
      minimap.translate(ox, oy);
      minimap.rotate(Math.atan2(o.sinA, o.cosA));
      minimap.fillStyle = '#ff9c54';
      const w = o.halfLen * 2 * scale;
      const d = Math.max(1.6, o.halfThick * 2 * scale);
      minimap.fillRect(-w * 0.5, -d * 0.5, w, d);
      minimap.restore();
    }
  }

  for (let i = 0; i < maze.entrances.length; i++) {
    const ent = maze.entrances[i];
    const [ex, ey] = toM(ent.spawnX, ent.spawnZ);
    minimap.fillStyle = i === entranceIdx ? '#7be3ff' : '#3290b5';
    minimap.fillRect(ex - 3.5, ey - 3.5, 7, 7);
  }
  for (const ex of maze.exits) {
    const [px, py] = toM(ex.portalX, ex.portalZ);
    minimap.beginPath();
    minimap.arc(px, py, 4.5, 0, Math.PI * 2);
    minimap.fillStyle = '#3ef095';
    minimap.fill();
  }

  const [cx, cy] = toM(car.x, car.z);
  const f = car.forward();
  minimap.save();
  minimap.translate(cx, cy);
  minimap.rotate(Math.atan2(f.x, -f.z) + Math.PI);
  minimap.beginPath();
  minimap.moveTo(0, -6.5);
  minimap.lineTo(4.2, 4.8);
  minimap.lineTo(-4.2, 4.8);
  minimap.closePath();
  minimap.fillStyle = car.crushed ? '#ff4040' : '#ffffff';
  minimap.fill();
  minimap.restore();
}

// ── Main Loop ────────────────────────────────────────────────────────────────
const clock = new THREE.Clock();
const camPos = new THREE.Vector3();
const lookPos = new THREE.Vector3();

loadMaze(currentSeed, true);
camPos.set(car.x - 10, car.y + 8, car.z + 12);

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.04);
  elapsed += dt;

  hazardSim.update(elapsed, dt, car);

  if (!finished && !car.crushed) {
    const input = readInput();
    const subSteps = 2;
    const subDt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      car.update(subDt, input, maze);
      const col = resolveMazeCollisions(car, maze, hazardSim);

      for (const imp of col.impacts) {
        world.emitSparks(imp.x, car.y + 0.65, imp.z, 8, imp.kind === 'crusher' ? 0xff4d2e : 0xffbe59);
        shake = Math.min(0.85, shake + imp.strength * 0.032);
        flashAmt = Math.min(0.45, flashAmt + imp.strength * 0.02);
      }

      if (col.nearMiss) closeCalls++;

      if (col.crushed) {
        car.triggerCrush(col.crushed.axis);
        world.emitSparks(car.x, car.y + 0.7, car.z, 40, 0xff3b1f);
        shake = 1.3;
        flashAmt = 0.88;
        banner.className = 'panel crush';
        const kind = col.crushed.kind;
        const isVert = col.crushed.axis === 'y';
        bannerTitle.textContent =
          kind === 'deadend_trap'
            ? 'CRUSHED IN DEAD-END CHAMBER'
            : kind === 'thin_pincer'
              ? 'SLICED BY THIN [] PINCER BLADES'
              : isVert
                ? kind === 'clam_gate'
                  ? 'CRUSHED BY VERTICAL CLAM GATE'
                  : 'CRUSHED BY OVERHEAD DROP GATE'
                : 'CRUSHED BY HYDRAULIC JAWS';
        bannerText.innerHTML =
          `Trapped inside <b>${kind.toUpperCase()}</b>! Survived <b>${fmtTime(runTime)}</b> · Close calls <b>${closeCalls}</b>`;
        banner.style.display = 'block';
        break;
      }
    }
    if (!car.crushed) runTime += dt;
  } else {
    car.update(dt, { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false }, maze);
  }

  world.syncHazards(hazardSim, elapsed, dt);

  if (!finished && !car.crushed) {
    for (const ex of maze.exits) {
      const dist = Math.hypot(car.x - ex.portalX, car.z - ex.portalZ);
      if (dist <= ex.radius && Math.abs(car.y - ex.y) < 3.5) {
        finished = true;
        escapes++;
        banner.className = 'panel escape';
        bannerTitle.textContent = `ESCAPED LABYRINTH · ${ex.id}`;
        bannerText.innerHTML =
          `Cleared ${ex.label} (${gridN * CELL_SIZE}m colossus, seed <b>#${currentSeed}</b>) in <b>${fmtTime(runTime)}</b> · Close calls <b>${closeCalls}</b>`;
        banner.style.display = 'block';
        break;
      }
    }
  }

  // Contextual Proximity Alert HUD
  let warnDist = Infinity;
  let warnUrgent = false;
  let warnKind = 'crusher';
  for (const inst of hazardSim.instances) {
    const k = inst.spec.kind;
    if (!['crusher', 'drop_gate', 'clam_gate', 'deadend_trap', 'thin_pincer'].includes(k)) continue;
    if (Math.abs(car.y - inst.spec.yBase) > 3.5) continue;
    const d = Math.hypot(car.x - inst.spec.cx, car.z - inst.spec.cz);
    if (d < 22 && d < warnDist) {
      warnDist = d;
      warnUrgent = inst.warning > 0.22 || inst.slamming || inst.phaseName === 'CLAMPED' || inst.trapTriggered;
      warnKind = k;
    }
  }
  if (warnUrgent && !car.crushed && !finished) {
    jawAlert.textContent =
      warnKind === 'deadend_trap'
        ? 'DEAD-END CLOSING IN · REVERSE / 180° ESCAPE!'
        : warnKind === 'thin_pincer'
          ? 'THIN BLADE PINCERS SLICING IN'
          : warnKind === 'drop_gate'
            ? 'DROP GATE SLAMMING DOWN'
            : warnKind === 'clam_gate'
              ? 'CLAM GATE CLOSING'
              : 'CRUSHER JAWS ACTIVE';
    jawAlert.style.display = 'block';
  } else {
    jawAlert.style.display = 'none';
  }

  sun.position.set(car.x + 70, car.y + 115, car.z + 52);
  sun.target.position.set(car.x, car.y, car.z);

  const fwd = car.forward();
  const sampleHere = sampleSurface(maze, car.x, car.z, car.y);
  const inTightCeiling = Boolean(sampleHere.ceilH !== null);
  let targetCam, targetLook;

  if (cameraMode === 'overhead') {
    targetCam = new THREE.Vector3(car.x - fwd.x * 12, car.y + 62, car.z + 36);
    targetLook = new THREE.Vector3(car.x, car.y, car.z);
  } else if (cameraMode === 'hood') {
    targetCam = new THREE.Vector3(car.x + fwd.x * 0.4, car.y + 1.58, car.z + fwd.z * 0.4);
    targetLook = new THREE.Vector3(car.x + fwd.x * 18, car.y + 1.25 - Math.sin(car.pitch) * 6, car.z + fwd.z * 18);
  } else {
    const distBack = inTightCeiling ? 7.2 : 10.2;
    const camHeight = inTightCeiling ? 2.65 : 4.6;
    targetCam = new THREE.Vector3(car.x - fwd.x * distBack, car.y + camHeight, car.z - fwd.z * distBack);
    if (sampleHere.ceilH !== null && targetCam.y > sampleHere.ceilH - 0.55) {
      targetCam.y = sampleHere.ceilH - 0.55;
    }
    targetLook = new THREE.Vector3(car.x + fwd.x * 11, car.y + 1.45, car.z + fwd.z * 11);
  }

  const camStiff = cameraMode === 'hood' ? 28 : inTightCeiling ? 11.5 : 6.4;
  camPos.lerp(targetCam, 1 - Math.exp(-camStiff * dt));
  lookPos.lerp(targetLook, 1 - Math.exp(-10 * dt));

  shake *= Math.exp(-6.5 * dt);
  flashAmt *= Math.exp(-5.0 * dt);
  flashEl.style.opacity = flashAmt.toFixed(3);

  camera.position.set(
    camPos.x + (Math.random() - 0.5) * shake * 0.9,
    camPos.y + (Math.random() - 0.5) * shake * 0.7,
    camPos.z + (Math.random() - 0.5) * shake * 0.9,
  );
  camera.lookAt(lookPos);

  const targetFov = 66 + Math.min(14, Math.abs(car.speed) * 0.32) + (car.boosting ? 6 : 0);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();

  // HUD readouts
  const lvl = car.currentDeck ?? 1;
  const tierNames = ['TRENCH', 'GLADE', 'MID', 'SKYWAY'];
  hudDeck.textContent = `${tierNames[lvl] || `L${lvl}`} · ${DECK_HEIGHTS[lvl].toFixed(1)} m`;
  if (sampleHere.surface?.laneMode) {
    hudStatusTag.textContent =
      sampleHere.surface.laneMode === 'up_down_up_down' ? '[UP | DN | UP | DN]' : '[UP | NORM | DN]';
    hudStatusTag.className = 'tag accent';
  } else if (car.inTunnel && sampleHere.surface?.isRamp) {
    hudStatusTag.textContent = 'SLOPED TUNNEL';
    hudStatusTag.className = 'tag warn';
  } else if (car.inTunnel) {
    hudStatusTag.textContent = 'CONCRETE TUNNEL';
    hudStatusTag.className = 'tag warn';
  } else if (sampleHere.surface?.isRamp) {
    hudStatusTag.textContent = 'INCLINE / DECLINE';
    hudStatusTag.className = 'tag accent';
  } else if (sampleHere.surface?.id?.startsWith('glade_')) {
    hudStatusTag.textContent = 'GLADE PLAZA';
    hudStatusTag.className = 'tag';
  } else {
    hudStatusTag.textContent = `TIER ${lvl - 1}`;
    hudStatusTag.className = 'tag';
  }

  hudSpeed.textContent = `${Math.floor(Math.abs(car.speed) * 3.6)} km/h`;
  hudBoostFill.style.width = `${Math.round(car.boostCharge * 100)}%`;
  hudTime.textContent = fmtTime(runTime);
  hudCloseCalls.textContent = String(closeCalls);
  hudEscapes.textContent = String(escapes);
  drawMinimap();

  renderer.render(scene, camera);
}
frame();
