// main.js — Kinetic Concrete Labyrinth runtime:
// procedural seed regeneration, multi-entrance spawning, multi-exit detection,
// 3-tier elevation camera rig, crusher warning HUD, and live blueprint minimap.

import * as THREE from 'three';
import {
  CELL_SIZE,
  CORRIDOR_WIDTH,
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
renderer.toneMappingExposure = 1.08;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2026);
scene.fog = new THREE.FogExp2(0x1b2026, 0.0046);

const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.15, 700);
camera.position.set(0, 12, 24);

// Moody industrial overcast daylight + crisp shadow sun + concrete bounce light
const sun = new THREE.DirectionalLight(0xf6eedf, 2.55);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -95;
sun.shadow.camera.right = 95;
sun.shadow.camera.top = 95;
sun.shadow.camera.bottom = -95;
sun.shadow.camera.far = 340;
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

const hemi = new THREE.HemisphereLight(0xb5c9de, 0x3b4046, 0.85);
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
const minimap = el('minimap').getContext('2d');
const banner = el('banner');
const bannerTitle = el('bannerTitle');
const bannerText = el('bannerText');
const flashEl = el('flash');
const designPanel = el('design');

// ── State ────────────────────────────────────────────────────────────────────
let gridN = 9;
let currentSeed = pickRandomSeed();
let entranceIdx = 0;
let maze = null;
let hazardSim = null;
let runTime = 0;
let closeCalls = 0;
let escapes = 0;
let finished = false;
let cameraMode = 'chase'; // 'chase' | 'hood' | 'overhead'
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
  hudSizeBtn.textContent = `${gridN}×${gridN}`;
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
  if (e.code === 'KeyF') cameraMode = cameraMode === 'overhead' ? 'chase' : 'overhead';
  if (e.code === 'KeyC') cameraMode = cameraMode === 'hood' ? 'chase' : 'hood';
  if (e.code === 'KeyM') designPanel.style.display = designPanel.style.display === 'none' ? '' : 'none';
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

el('btnNewMaze').addEventListener('click', () => loadMaze(pickRandomSeed(), false));
el('btnRetry').addEventListener('click', () => spawnAtEntrance(entranceIdx));
el('btnCamMode').addEventListener('click', () => {
  cameraMode = cameraMode === 'chase' ? 'hood' : cameraMode === 'hood' ? 'overhead' : 'chase';
});
hudSizeBtn.addEventListener('click', () => {
  gridN = gridN === 9 ? 7 : 9;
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

// ── Multi-Level Blueprint Minimap ────────────────────────────────────────────
function drawMinimap() {
  const S = 216;
  const worldSpan = maze.gridN * CELL_SIZE + 54;
  const scale = S / worldSpan;
  const toM = (wx, wz) => [S * 0.5 + wx * scale, S * 0.5 + wz * scale];

  minimap.clearRect(0, 0, S, S);
  minimap.fillStyle = '#121519';
  minimap.fillRect(0, 0, S, S);

  const deckColors = ['#3c434d', '#496c8c', '#9c7e47'];

  // Surfaces sorted bottom-to-top so overpasses paint visibly over underpasses
  const sorted = [...maze.surfaces].sort((a, b) => Math.max(a.ha, a.hb) - Math.max(b.ha, b.hb));
  for (const s of sorted) {
    const [x0, y0] = toM(s.minX, s.minZ);
    const [x1, y1] = toM(s.maxX, s.maxZ);
    const w = x1 - x0;
    const h = y1 - y0;
    minimap.fillStyle = s.isRamp ? '#8a6b3e' : deckColors[s.deck] || deckColors[1];
    minimap.fillRect(x0, y0, w, h);

    if (s.isTunnel) {
      minimap.strokeStyle = 'rgba(255, 194, 112, 0.52)';
      minimap.lineWidth = 1;
      minimap.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
    }
  }

  // Dynamic hazards on minimap (all 8 kinetic designs)
  for (const inst of hazardSim.instances) {
    const h = inst.spec;
    for (const b of inst.boxes) {
      const [bx0, by0] = toM(b.minX, b.minZ);
      const [bx1, by1] = toM(b.maxX, b.maxZ);
      let col = '#94a7be';
      if (h.kind === 'crusher' || h.kind === 'drop_gate' || h.kind === 'clam_gate') {
        col = inst.warning > 0.3 ? '#ff3838' : '#ff8a3d';
      } else if (h.kind === 'riser_wall') {
        col = b.yMax > h.yBase + 0.5 ? '#ff7c3a' : '#4be08a';
      } else if (h.kind === 'door') {
        col = '#f0be59';
      } else if (h.kind === 'wave_wall') {
        col = '#c58eff';
      }
      minimap.fillStyle = col;
      minimap.fillRect(bx0, by0, Math.max(1.5, bx1 - bx0), Math.max(1.5, by1 - by0));
    }
    for (const o of inst.obbs) {
      const [ox, oy] = toM(o.cx, o.cz);
      minimap.save();
      minimap.translate(ox, oy);
      minimap.rotate(Math.atan2(o.sinA, o.cosA));
      minimap.fillStyle = '#ff9c54';
      const w = o.halfLen * 2 * scale;
      const d = Math.max(1.8, o.halfThick * 2 * scale);
      minimap.fillRect(-w * 0.5, -d * 0.5, w, d);
      minimap.restore();
    }
  }

  // Entrances (blue) & Exits (emerald)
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

  // Car directional chevron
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

  hazardSim.update(elapsed, dt);

  if (!finished && !car.crushed) {
    // Sub-step high-speed motion twice so thin moving jaws never tunnel
    const input = readInput();
    const subSteps = 2;
    const subDt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      car.update(subDt, input, maze);
      const col = resolveMazeCollisions(car, maze, hazardSim);

      for (const imp of col.impacts) {
        world.emitSparks(imp.x, car.y + 0.65, imp.z, 8, imp.kind === 'crusher' ? 0xff4d2e : 0xffbe59);
        shake = Math.min(0.8, shake + imp.strength * 0.032);
        flashAmt = Math.min(0.45, flashAmt + imp.strength * 0.02);
      }

      if (col.nearMiss) {
        closeCalls++;
      }

      if (col.crushed) {
        car.triggerCrush(col.crushed.axis);
        world.emitSparks(car.x, car.y + 0.7, car.z, 36, 0xff3b1f);
        shake = 1.25;
        flashAmt = 0.88;
        banner.className = 'panel crush';
        const isVert = col.crushed.axis === 'y';
        bannerTitle.textContent = isVert
          ? col.crushed.kind === 'clam_gate'
            ? 'CRUSHED BY VERTICAL CLAM GATE'
            : 'CRUSHED BY OVERHEAD DROP GATE'
          : 'CRUSHED BY HYDRAULIC JAWS';
        bannerText.innerHTML =
          `Too slow through <b>${isVert ? 'VERTICAL SLAM' : '-><- JAW'}</b> trap! Survived <b>${fmtTime(runTime)}</b> · Close calls <b>${closeCalls}</b>`;
        banner.style.display = 'block';
        break;
      }
    }
    if (!car.crushed) runTime += dt;
  } else {
    car.update(dt, { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false }, maze);
  }

  world.syncHazards(hazardSim, elapsed, dt);

  // Check extraction across ALL exits
  if (!finished && !car.crushed) {
    for (const ex of maze.exits) {
      const dist = Math.hypot(car.x - ex.portalX, car.z - ex.portalZ);
      if (dist <= ex.radius && Math.abs(car.y - ex.y) < 3.0) {
        finished = true;
        escapes++;
        banner.className = 'panel escape';
        bannerTitle.textContent = `ESCAPED · ${ex.id}`;
        bannerText.innerHTML =
          `Cleared ${ex.label} on seed <b>#${currentSeed}</b> in <b>${fmtTime(runTime)}</b> · Close calls <b>${closeCalls}</b>`;
        banner.style.display = 'block';
        break;
      }
    }
  }

  // Crusher / Overhead Slam proximity alert HUD
  let jawWarnDist = Infinity;
  let jawWarnUrgent = false;
  let jawWarnKind = 'crusher';
  for (const inst of hazardSim.instances) {
    if (inst.spec.kind !== 'crusher' && inst.spec.kind !== 'drop_gate' && inst.spec.kind !== 'clam_gate') continue;
    if (Math.abs(car.y - inst.spec.yBase) > 2.8) continue;
    const d = Math.hypot(car.x - inst.spec.cx, car.z - inst.spec.cz);
    if (d < 18 && d < jawWarnDist) {
      jawWarnDist = d;
      jawWarnUrgent = inst.warning > 0.25 || inst.slamming || inst.phaseName === 'CLAMPED';
      jawWarnKind = inst.spec.kind;
    }
  }
  if (jawWarnUrgent && !car.crushed && !finished) {
    jawAlert.textContent =
      jawWarnKind === 'drop_gate'
        ? 'DROP GATE SLAMMING'
        : jawWarnKind === 'clam_gate'
          ? 'CLAM GATE CLOSING'
          : 'CRUSHER JAWS ACTIVE';
    jawAlert.style.display = 'block';
  } else {
    jawAlert.style.display = 'none';
  }

  // Directional Sun tracks vehicle cleanly for crisp shadows everywhere
  sun.position.set(car.x + 56, car.y + 92, car.z + 42);
  sun.target.position.set(car.x, car.y, car.z);

  // Camera Rig
  const fwd = car.forward();
  const sampleHere = sampleSurface(maze, car.x, car.z, car.y);
  const inTightCeiling = Boolean(sampleHere.ceilH !== null);
  let targetCam, targetLook;

  if (cameraMode === 'overhead') {
    targetCam = new THREE.Vector3(car.x - fwd.x * 8, car.y + 42, car.z + 28);
    targetLook = new THREE.Vector3(car.x, car.y, car.z);
  } else if (cameraMode === 'hood') {
    targetCam = new THREE.Vector3(car.x + fwd.x * 0.4, car.y + 1.55, car.z + fwd.z * 0.4);
    targetLook = new THREE.Vector3(car.x + fwd.x * 16, car.y + 1.25 - Math.sin(car.pitch) * 6, car.z + fwd.z * 16);
  } else {
    // Drop camera height automatically inside tunnels so concrete ceiling never occludes view!
    const distBack = inTightCeiling ? 6.8 : 9.2;
    const camHeight = inTightCeiling ? 2.55 : 4.25;
    targetCam = new THREE.Vector3(car.x - fwd.x * distBack, car.y + camHeight, car.z - fwd.z * distBack);
    // Clamp camera under tunnel soffit when inside covered concrete tunnels
    if (sampleHere.ceilH !== null && targetCam.y > sampleHere.ceilH - 0.55) {
      targetCam.y = sampleHere.ceilH - 0.55;
    }
    targetLook = new THREE.Vector3(car.x + fwd.x * 9.5, car.y + 1.35, car.z + fwd.z * 9.5);
  }

  const camStiff = cameraMode === 'hood' ? 28 : inTightCeiling ? 11.5 : 6.2;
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

  const targetFov = 64 + Math.min(12, Math.abs(car.speed) * 0.32) + (car.boosting ? 5 : 0);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();

  // HUD readouts
  const lvl = car.currentDeck ?? 0;
  hudDeck.textContent = `L${lvl} · ${DECK_HEIGHTS[lvl].toFixed(1)} m`;
  if (car.inTunnel && sampleHere.surface?.isRamp) {
    hudStatusTag.textContent = 'SLOPED TUNNEL';
    hudStatusTag.className = 'tag warn';
  } else if (car.inTunnel) {
    hudStatusTag.textContent = 'CONCRETE TUNNEL';
    hudStatusTag.className = 'tag warn';
  } else if (sampleHere.surface?.isRamp) {
    hudStatusTag.textContent = 'INCLINE / DECLINE';
    hudStatusTag.className = 'tag accent';
  } else {
    hudStatusTag.textContent = `DECK ${lvl}`;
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
