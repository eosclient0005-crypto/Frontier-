// SpanTextures.js — Procedural PBR canvas textures for double-deck suspension span,
// weathered asphalt lanes, riveted structural steel, board-formed piers, braided cables,
// reflective construction barriers, and overhead highway route gantry signs.

import * as THREE from '../vendor/three.webgpu.js';

export function createSeededRng(seedInput) {
  let seedCounter = (seedInput >>> 0) || 1;
  return () => {
    seedCounter = (seedCounter + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(seedCounter ^ (seedCounter >>> 15), 1 | seedCounter);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function createSurfaceCanvas(width, height) {
  if (typeof document === 'undefined') return null;
  const canvasEl = document.createElement('canvas');
  canvasEl.width = width;
  canvasEl.height = height;
  return canvasEl;
}

function wrapCanvasTexture(canvasEl, repeatX, repeatY, colorEncoded) {
  if (!canvasEl) {
    return new THREE.Texture();
  }
  const tex = new THREE.CanvasTexture(canvasEl);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (colorEncoded) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function constructRoadwayAsphaltSet(seed, lowerDeckFlag) {
  const rng = createSeededRng(seed ^ (lowerDeckFlag ? 0x51a7 : 0x2291));
  const w = 1024;
  const h = 1024;
  const albedoCanvas = createSurfaceCanvas(w, h);
  const bumpCanvas = createSurfaceCanvas(w, h);
  const roughCanvas = createSurfaceCanvas(w, h);

  if (!albedoCanvas) {
    return {
      albedo: new THREE.Texture(),
      bump: new THREE.Texture(),
      roughness: new THREE.Texture(),
    };
  }

  const ctx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  // Asphalt base tone (lower covered deck slightly darker & damper)
  ctx.fillStyle = lowerDeckFlag ? '#272b30' : '#32373e';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = lowerDeckFlag ? '#c8c8c8' : '#dcdcdc';
  rCtx.fillRect(0, 0, w, h);

  // Aggregate stone speckle across surface
  for (let i = 0; i < 28000; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const sz = 1 + rng() * 2.4;
    const shade = lowerDeckFlag
      ? Math.floor(32 + rng() * 34)
      : Math.floor(42 + rng() * 44);
    ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
    ctx.fillRect(px, py, sz, sz);

    const bVal = Math.floor(108 + rng() * 58);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(px, py, sz, sz);
  }

  // Polished tire wear wheel tracks down the 4 main lanes
  // Deck width = 26.8 m -> lane centers at -9.4, -3.6, +3.6, +9.4 -> UV x: 0.149, 0.366, 0.634, 0.851
  const laneCenters = [0.149, 0.366, 0.634, 0.851];
  for (const lc of laneCenters) {
    for (const trackOff of [-0.036, 0.036]) {
      const cx = (lc + trackOff) * w;
      const grad = ctx.createLinearGradient(cx - 24, 0, cx + 24, 0);
      grad.addColorStop(0, 'rgba(14,16,20,0)');
      grad.addColorStop(0.5, lowerDeckFlag ? 'rgba(12,14,17,0.34)' : 'rgba(18,20,24,0.28)');
      grad.addColorStop(1, 'rgba(14,16,20,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - 24, 0, 48, h);

      // Smoother polished rubber in tire grooves
      const rGrad = rCtx.createLinearGradient(cx - 20, 0, cx + 20, 0);
      rGrad.addColorStop(0, 'rgba(160,160,160,0)');
      rGrad.addColorStop(0.5, lowerDeckFlag ? 'rgba(125,125,125,0.5)' : 'rgba(155,155,155,0.45)');
      rGrad.addColorStop(1, 'rgba(160,160,160,0)');
      rCtx.fillStyle = rGrad;
      rCtx.fillRect(cx - 20, 0, 40, h);
    }
  }

  // Tar-sealed cracks for authentic highway wear
  ctx.strokeStyle = 'rgba(15,17,20,0.68)';
  bCtx.strokeStyle = '#505050';
  for (let c = 0; c < 18; c++) {
    let cx = rng() * w;
    let cy = rng() * h;
    ctx.lineWidth = 1.2 + rng() * 1.4;
    bCtx.lineWidth = 1.8;
    ctx.beginPath();
    bCtx.beginPath();
    ctx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rng() - 0.5) * 34;
      cy += 16 + rng() * 32;
      ctx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    ctx.stroke();
    bCtx.stroke();
  }

  // Outer solid white fog lines near curbs (u = 0.045 & u = 0.955)
  ctx.fillStyle = 'rgba(236, 239, 244, 0.88)';
  ctx.fillRect(Math.floor(w * 0.042), 0, 7, h);
  ctx.fillRect(Math.floor(w * 0.952), 0, 7, h);

  // Inner double yellow lines flanking center median (u = 0.464 & u = 0.536)
  ctx.fillStyle = 'rgba(235, 178, 42, 0.90)';
  ctx.fillRect(Math.floor(w * 0.466), 0, 6, h);
  ctx.fillRect(Math.floor(w * 0.530), 0, 6, h);

  // Dashed crisp lane dividers separating inner & outer lanes (u = 0.257 & u = 0.743)
  ctx.fillStyle = 'rgba(240, 242, 246, 0.90)';
  for (let dashY = 24; dashY < h; dashY += 128) {
    ctx.fillRect(Math.floor(w * 0.254), dashY, 7, 68);
    ctx.fillRect(Math.floor(w * 0.740), dashY, 7, 68);
  }

  // Transverse deck expansion joint seam across bottom edge of tile
  ctx.fillStyle = '#181c21';
  ctx.fillRect(0, 0, w, 6);
  ctx.fillStyle = '#535b64';
  ctx.fillRect(0, 6, w, 4);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, w, 10);

  return {
    albedo: wrapCanvasTexture(albedoCanvas, 1, 1, true),
    bump: wrapCanvasTexture(bumpCanvas, 1, 1, false),
    roughness: wrapCanvasTexture(roughCanvas, 1, 1, false),
  };
}

function constructStructuralSteelSet(seed, steelHex) {
  const rng = createSeededRng(seed ^ 0x89f3);
  const w = 512;
  const h = 512;
  const albedoCanvas = createSurfaceCanvas(w, h);
  const bumpCanvas = createSurfaceCanvas(w, h);
  const roughCanvas = createSurfaceCanvas(w, h);

  if (!albedoCanvas) {
    return {
      albedo: new THREE.Texture(),
      bump: new THREE.Texture(),
      roughness: new THREE.Texture(),
    };
  }

  const ctx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  ctx.fillStyle = steelHex;
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#929292';
  rCtx.fillRect(0, 0, w, h);

  // Subtle vertical weathered steel streaks + paint oxidation
  for (let i = 0; i < 420; i++) {
    const sx = rng() * w;
    const sy = rng() * h;
    const sw = 2 + rng() * 14;
    const sh = 18 + rng() * 90;
    const dark = rng() > 0.45;
    ctx.fillStyle = dark ? 'rgba(18, 20, 24, 0.08)' : 'rgba(255, 248, 240, 0.05)';
    ctx.fillRect(sx, sy, sw, sh);
    rCtx.fillStyle = dark ? 'rgba(195,195,195,0.14)' : 'rgba(110,110,110,0.12)';
    rCtx.fillRect(sx, sy, sw, sh);
  }

  // Structural steel plate grid + splice seam shadows + rivets
  for (let row = 0; row < 4; row++) {
    const py = row * 128;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, py, w, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, py + 3, w, 2);
    bCtx.fillStyle = '#525252';
    bCtx.fillRect(0, py, w, 4);

    for (let rx = 16; rx < w; rx += 24) {
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      ctx.beginPath();
      ctx.arc(rx, py + 12, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.arc(rx - 0.6, py + 11.4, 1.4, 0, Math.PI * 2);
      ctx.fill();

      bCtx.fillStyle = '#c8c8c8';
      bCtx.beginPath();
      bCtx.arc(rx, py + 12, 2.3, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  for (let col = 0; col < 2; col++) {
    const px = col * 256;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(px, 0, 3, h);
    bCtx.fillStyle = '#585858';
    bCtx.fillRect(px, 0, 3, h);
  }

  return {
    albedo: wrapCanvasTexture(albedoCanvas, 2, 2, true),
    bump: wrapCanvasTexture(bumpCanvas, 2, 2, false),
    roughness: wrapCanvasTexture(roughCanvas, 2, 2, false),
  };
}

function constructConcretePierSet(seed) {
  const rng = createSeededRng(seed ^ 0x33c1);
  const w = 512;
  const h = 512;
  const albedoCanvas = createSurfaceCanvas(w, h);
  const bumpCanvas = createSurfaceCanvas(w, h);
  if (!albedoCanvas) {
    return { albedo: new THREE.Texture(), bump: new THREE.Texture() };
  }

  const ctx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  ctx.fillStyle = '#8b8f91';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Horizontal board-formed concrete pours + waterline dampness gradient
  for (let i = 0; i < 8000; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const shade = Math.floor(110 + rng() * 58);
    ctx.fillStyle = `rgb(${shade},${shade + 2},${shade})`;
    ctx.fillRect(px, py, 2 + rng() * 3, 2);
    const bv = Math.floor(96 + rng() * 64);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(px, py, 2, 2);
  }
  for (let lift = 0; lift < 8; lift++) {
    const ly = lift * 64;
    ctx.fillStyle = 'rgba(35,38,40,0.28)';
    ctx.fillRect(0, ly, w, 3);
    bCtx.fillStyle = '#525252';
    bCtx.fillRect(0, ly, w, 3);
  }

  return {
    albedo: wrapCanvasTexture(albedoCanvas, 2, 2, true),
    bump: wrapCanvasTexture(bumpCanvas, 2, 2, false),
  };
}

function constructCableStrandSet(seed) {
  const rng = createSeededRng(seed ^ 0x77b2);
  const w = 256;
  const h = 256;
  const albedoCanvas = createSurfaceCanvas(w, h);
  const bumpCanvas = createSurfaceCanvas(w, h);
  if (!albedoCanvas) {
    return { albedo: new THREE.Texture(), bump: new THREE.Texture() };
  }

  const ctx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  ctx.fillStyle = '#8c949d';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Helical spiral strands wrapping tube circumference
  for (let s = -256; s < 512; s += 16) {
    ctx.strokeStyle = 'rgba(32, 38, 46, 0.42)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.lineTo(s + 128, h);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(235, 242, 250, 0.34)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(s + 5, 0);
    ctx.lineTo(s + 133, h);
    ctx.stroke();

    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 4;
    bCtx.beginPath();
    bCtx.moveTo(s, 0);
    bCtx.lineTo(s + 128, h);
    bCtx.stroke();

    bCtx.strokeStyle = '#d4d4d4';
    bCtx.lineWidth = 3;
    bCtx.beginPath();
    bCtx.moveTo(s + 5, 0);
    bCtx.lineTo(s + 133, h);
    bCtx.stroke();
  }

  // Cable wrapping band seams
  for (let y = 0; y < h; y += 64) {
    if (rng() > 0.15) {
      ctx.fillStyle = 'rgba(20,24,30,0.28)';
      ctx.fillRect(0, y, w, 3);
    }
  }

  return {
    albedo: wrapCanvasTexture(albedoCanvas, 48, 3, true),
    bump: wrapCanvasTexture(bumpCanvas, 48, 3, false),
  };
}

function constructHazardStripeTexture() {
  const w = 256;
  const h = 128;
  const canvasEl = createSurfaceCanvas(w, h);
  if (!canvasEl) return new THREE.Texture();
  const ctx = canvasEl.getContext('2d');
  ctx.fillStyle = '#f26b1d';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f5f7fa';
  for (let x = -128; x < 384; x += 44) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + 22, h);
    ctx.lineTo(x + 86, 0);
    ctx.lineTo(x + 64, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(24,26,30,0.28)';
  ctx.fillRect(0, h - 18, w, 18);
  return wrapCanvasTexture(canvasEl, 2, 1, true);
}

export function constructHighwaySignTexture(topLine, bottomLine, accentBg = '#0f5c39') {
  const w = 512;
  const h = 192;
  const canvasEl = createSurfaceCanvas(w, h);
  if (!canvasEl) return new THREE.Texture();
  const ctx = canvasEl.getContext('2d');

  ctx.fillStyle = accentBg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#eef4f1';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.fillStyle = '#f7faf8';
  ctx.textAlign = 'center';
  ctx.font = 'bold 42px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(topLine, w / 2, 78);

  ctx.fillStyle = '#ffda59';
  ctx.font = 'bold 30px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(bottomLine, w / 2, 140);

  const tex = wrapCanvasTexture(canvasEl, 1, 1, true);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function constructArrowBoardTexture(arrowLeft) {
  const w = 256;
  const h = 128;
  const canvasEl = createSurfaceCanvas(w, h);
  if (!canvasEl) return new THREE.Texture();
  const ctx = canvasEl.getContext('2d');
  ctx.fillStyle = '#14161a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#2d333b';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Amber pixel chevron LED bulbs
  const dir = arrowLeft ? -1 : 1;
  ctx.fillStyle = '#ff9c1a';
  const bulb = (bx, by) => {
    ctx.beginPath();
    ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
    ctx.fill();
  };

  for (let row = 0; row < 5; row++) {
    const y = 26 + row * 19;
    const dist = Math.abs(row - 2);
    const tipX = arrowLeft ? 54 : 202;
    bulb(tipX - dir * dist * 16, y);
    bulb(tipX - dir * (dist * 16 - 56 * dir), y);
  }
  for (let shaftX = 86; shaftX <= 186; shaftX += 20) {
    bulb(shaftX, 64);
  }

  const tex = wrapCanvasTexture(canvasEl, 1, 1, true);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function constructSpanTextures(seed = 1047, steelThemeHex = '#8c3123') {
  return {
    upperRoad: constructRoadwayAsphaltSet(seed, false),
    lowerRoad: constructRoadwayAsphaltSet(seed, true),
    steel: constructStructuralSteelSet(seed, steelThemeHex),
    concrete: constructConcretePierSet(seed),
    cable: constructCableStrandSet(seed),
    hazardStripe: constructHazardStripeTexture(),
    signUpper: constructHighwaySignTexture('UPPER DECK  ▲', 'EXPRESS LANES · ALL VEHICLES'),
    signLower: constructHighwaySignTexture('LOWER DECK  ▼', 'TRUSS DECK · MERGE RIGHT'),
    signWork: constructHighwaySignTexture('ROAD WORK AHEAD', 'USE CAUTION · LANE CLOSED', '#c95c10'),
    arrowLeft: constructArrowBoardTexture(true),
    arrowRight: constructArrowBoardTexture(false),
  };
}
