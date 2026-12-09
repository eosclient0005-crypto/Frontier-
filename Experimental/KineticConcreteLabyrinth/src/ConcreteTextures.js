// ConcreteTextures.js — procedural PBR canvas textures for brutalist poured concrete,
// scored drive slabs, inclined ramp chevrons, and industrial hazard pistons.

import * as THREE from 'three';

function hash2d(x, y, seed = 17) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function makeCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function toTexture(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildConcreteTextureSuite() {
  // 1) Cast-in-place architectural concrete formwork (albedo + bump + roughness)
  const wallSize = 512;
  const wallAlbedo = makeCanvas(wallSize);
  const wallBump = makeCanvas(wallSize);
  const ctxA = wallAlbedo.getContext('2d');
  const ctxB = wallBump.getContext('2d');

  ctxA.fillStyle = '#7b7f82';
  ctxA.fillRect(0, 0, wallSize, wallSize);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, wallSize, wallSize);

  // Subtle horizontal formwork board lifts
  const boards = 8;
  const boardH = wallSize / boards;
  for (let b = 0; b < boards; b++) {
    const shade = Math.round((hash2d(b, 3, 91) - 0.5) * 14);
    const base = 122 + shade;
    ctxA.fillStyle = `rgb(${base}, ${base + 2}, ${base + 4})`;
    ctxA.fillRect(0, b * boardH, wallSize, boardH);

    // Formwork seam line
    ctxA.fillStyle = 'rgba(34, 37, 40, 0.55)';
    ctxA.fillRect(0, b * boardH, wallSize, 2);
    ctxB.fillStyle = '#484848';
    ctxB.fillRect(0, b * boardH, wallSize, 2);

    // Vertical panel joints
    const cols = 4;
    const colW = wallSize / cols;
    const offset = (b % 2) * (colW * 0.5);
    for (let c = 0; c <= cols; c++) {
      const vx = (c * colW + offset) % wallSize;
      ctxA.fillStyle = 'rgba(38, 40, 44, 0.42)';
      ctxA.fillRect(vx, b * boardH, 2, boardH);
      ctxB.fillStyle = '#525252';
      ctxB.fillRect(vx, b * boardH, 2, boardH);
    }
  }

  // Fine mineral aggregate noise & water streaks
  const imgA = ctxA.getImageData(0, 0, wallSize, wallSize);
  const imgB = ctxB.getImageData(0, 0, wallSize, wallSize);
  for (let y = 0; y < wallSize; y++) {
    const baseMoisture = Math.pow(y / wallSize, 2.6) * 26;
    for (let x = 0; x < wallSize; x++) {
      const idx = (y * wallSize + x) * 4;
      const n1 = hash2d(x, y, 11) - 0.5;
      const n2 = hash2d(x >> 2, y >> 2, 37) - 0.5;
      const streak = (hash2d(x >> 1, 7, 53) - 0.5) * 12 * Math.sin((y / wallSize) * Math.PI);
      const delta = n1 * 18 + n2 * 14 - baseMoisture + streak;
      imgA.data[idx] = Math.max(25, Math.min(220, imgA.data[idx] + delta));
      imgA.data[idx + 1] = Math.max(25, Math.min(220, imgA.data[idx + 1] + delta));
      imgA.data[idx + 2] = Math.max(25, Math.min(220, imgA.data[idx + 2] + delta + 1));

      const bumpVal = Math.max(0, Math.min(255, imgB.data[idx] + n1 * 48 + n2 * 22));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bumpVal;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  // Brutalist tie-rod cone holes (grid aligned)
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const tx = (c + 0.5) * (wallSize / 4);
      const ty = (r + 0.5) * (wallSize / 4);
      ctxA.fillStyle = 'rgba(26, 28, 31, 0.72)';
      ctxA.beginPath();
      ctxA.arc(tx, ty, 5.5, 0, Math.PI * 2);
      ctxA.fill();
      ctxA.strokeStyle = 'rgba(175, 180, 185, 0.35)';
      ctxA.lineWidth = 1.5;
      ctxA.stroke();

      ctxB.fillStyle = '#202020';
      ctxB.beginPath();
      ctxB.arc(tx, ty, 5.5, 0, Math.PI * 2);
      ctxB.fill();
    }
  }

  // 2) Scored concrete driving deck texture
  const deckSize = 512;
  const deckCanvas = makeCanvas(deckSize);
  const deckBump = makeCanvas(deckSize);
  const ctxD = deckCanvas.getContext('2d');
  const ctxDB = deckBump.getContext('2d');
  ctxD.fillStyle = '#5c6166';
  ctxD.fillRect(0, 0, deckSize, deckSize);
  ctxDB.fillStyle = '#808080';
  ctxDB.fillRect(0, 0, deckSize, deckSize);

  const imgD = ctxD.getImageData(0, 0, deckSize, deckSize);
  const imgDB = ctxDB.getImageData(0, 0, deckSize, deckSize);
  for (let y = 0; y < deckSize; y++) {
    for (let x = 0; x < deckSize; x++) {
      const idx = (y * deckSize + x) * 4;
      const speck = (hash2d(x, y, 71) - 0.5) * 18 + (hash2d(x >> 3, y >> 3, 19) - 0.5) * 12;
      // Subtle tire wear polish strips near lane quarters
      const laneDist = Math.min(Math.abs(x - deckSize * 0.34), Math.abs(x - deckSize * 0.66));
      const wear = Math.max(0, 1 - laneDist / 38) * 10;
      const v = Math.max(30, Math.min(200, 94 + speck - wear));
      imgD.data[idx] = v;
      imgD.data[idx + 1] = v + 1;
      imgD.data[idx + 2] = v + 3;
      const b = Math.max(0, Math.min(255, 128 + speck * 1.9));
      imgDB.data[idx] = imgDB.data[idx + 1] = imgDB.data[idx + 2] = b;
    }
  }
  ctxD.putImageData(imgD, 0, 0);
  ctxDB.putImageData(imgDB, 0, 0);

  // Expansion joint cuts across deck slabs
  ctxD.strokeStyle = 'rgba(22, 24, 27, 0.68)';
  ctxD.lineWidth = 3;
  ctxDB.strokeStyle = '#383838';
  ctxDB.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    const p = (i * deckSize) / 4;
    ctxD.beginPath(); ctxD.moveTo(0, p); ctxD.lineTo(deckSize, p); ctxD.stroke();
    ctxD.beginPath(); ctxD.moveTo(p, 0); ctxD.lineTo(p, deckSize); ctxD.stroke();
    ctxDB.beginPath(); ctxDB.moveTo(0, p); ctxDB.lineTo(deckSize, p); ctxDB.stroke();
    ctxDB.beginPath(); ctxDB.moveTo(p, 0); ctxDB.lineTo(p, deckSize); ctxDB.stroke();
  }

  // Subtle shoulder lane guide lines
  ctxD.fillStyle = 'rgba(220, 195, 120, 0.32)';
  ctxD.fillRect(14, 0, 7, deckSize);
  ctxD.fillRect(deckSize - 21, 0, 7, deckSize);

  // 3) Industrial hazard chevron canvas for sliding doors & -><- crusher jaws
  const hazSize = 256;
  const hazCanvas = makeCanvas(hazSize);
  const ctxH = hazCanvas.getContext('2d');
  ctxH.fillStyle = '#242629';
  ctxH.fillRect(0, 0, hazSize, hazSize);
  ctxH.fillStyle = '#d98a1e';
  for (let i = -hazSize; i < hazSize * 2; i += 48) {
    ctxH.beginPath();
    ctxH.moveTo(i, 0);
    ctxH.lineTo(i + 24, 0);
    ctxH.lineTo(i + 24 + hazSize, hazSize);
    ctxH.lineTo(i + hazSize, hazSize);
    ctxH.closePath();
    ctxH.fill();
  }
  // Grime overlay
  const imgH = ctxH.getImageData(0, 0, hazSize, hazSize);
  for (let i = 0; i < imgH.data.length; i += 4) {
    const g = (hash2d((i / 4) % hazSize, Math.floor(i / 4 / hazSize), 101) - 0.5) * 26;
    imgH.data[i] = Math.max(0, Math.min(255, imgH.data[i] + g));
    imgH.data[i + 1] = Math.max(0, Math.min(255, imgH.data[i + 1] + g));
    imgH.data[i + 2] = Math.max(0, Math.min(255, imgH.data[i + 2] + g));
  }
  ctxH.putImageData(imgH, 0, 0);

  // 4) Ramp ribbed concrete deck with direction grip grooves
  const rampCanvas = makeCanvas(512);
  const ctxR = rampCanvas.getContext('2d');
  ctxR.drawImage(deckCanvas, 0, 0);
  ctxR.fillStyle = 'rgba(26, 28, 30, 0.36)';
  for (let y = 0; y < 512; y += 16) {
    ctxR.fillRect(28, y, 456, 5);
  }
  ctxR.fillStyle = 'rgba(242, 174, 62, 0.45)';
  for (let y = 64; y < 512; y += 128) {
    ctxR.beginPath();
    ctxR.moveTo(256, y - 24);
    ctxR.lineTo(298, y + 12);
    ctxR.lineTo(278, y + 12);
    ctxR.lineTo(256, y - 6);
    ctxR.lineTo(234, y + 12);
    ctxR.lineTo(214, y + 12);
    ctxR.closePath();
    ctxR.fill();
  }

  return {
    wallMap: toTexture(wallAlbedo, 1, 1, true),
    wallBump: toTexture(wallBump, 1, 1, false),
    deckMap: toTexture(deckCanvas, 1, 1, true),
    deckBump: toTexture(deckBump, 1, 1, false),
    rampMap: toTexture(rampCanvas, 1, 1, true),
    hazardMap: toTexture(hazCanvas, 2, 1, true),
  };
}
