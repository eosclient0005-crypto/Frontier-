// MaritimeTextures.js — Procedural PBR textures (albedo, bump, roughness, emissive,
// and storm IBL reflection sphere) for wet maritime steel, ISO containers, crates, and hull plating.

import * as THREE from 'three';

function hash2d(ix, iy, seed = 29) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x, y, seed = 29) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy, seed);
  const b = hash2d(ix + 1, iy, seed);
  const c = hash2d(ix, iy + 1, seed);
  const d = hash2d(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, octaves = 4, seed = 29) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * smoothNoise(x * freq, y * freq, seed + i * 17);
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

function createCanvas(sizeX, sizeY = sizeX) {
  const canvas = document.createElement('canvas');
  canvas.width = sizeX;
  canvas.height = sizeY;
  return canvas;
}

function bindTexture(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildWetDeckTextures() {
  const size = 1024;
  const albedo = createCanvas(size);
  const bump = createCanvas(size);
  const rough = createCanvas(size);
  const ctxA = albedo.getContext('2d');
  const ctxB = bump.getContext('2d');
  const ctxR = rough.getContext('2d');

  ctxA.fillStyle = '#252d35';
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#787878';
  ctxR.fillRect(0, 0, size, size);

  const imgA = ctxA.getImageData(0, 0, size, size);
  const imgB = ctxB.getImageData(0, 0, size, size);
  const imgR = ctxR.getImageData(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const gx = x / size;
      const gy = y / size;

      const rustNoise = fbm(gx * 10.5, gy * 10.5, 4, 41);
      const puddleNoise = fbm(gx * 5.2 + 1.3, gy * 5.2 - 0.7, 4, 97);
      const grain = (hash2d(x, y, 13) - 0.5) * 14;

      // Welded steel deck plates (8x8 grid)
      const px = (x % 128) === 0 || (x % 128) === 1;
      const py = (y % 128) === 0 || (y % 128) === 1;
      const seam = px || py;

      // Subtle diamond anti-skid tread
      const tx = ((x % 16) - 8) / 8;
      const ty = ((y % 16) - 8) / 8;
      const tread = Math.max(0, 1 - (Math.abs(tx + ty) * 2.4)) * 18;

      const rustBlend = Math.max(0, (rustNoise - 0.57) * 2.4);
      const wetPuddle = Math.max(0, Math.min(1, (puddleNoise - 0.45) * 4.5));

      let r = 36 + grain + tread * 0.4;
      let g = 44 + grain + tread * 0.45;
      let b = 52 + grain + tread * 0.5;

      // Rust patches near weld lines
      r = r * (1 - rustBlend) + 108 * rustBlend;
      g = g * (1 - rustBlend) + 55 * rustBlend;
      b = b * (1 - rustBlend) + 34 * rustBlend;

      // Rain puddles darken steel slightly and sharpen specular
      r *= 1 - wetPuddle * 0.28;
      g *= 1 - wetPuddle * 0.25;
      b *= 1 - wetPuddle * 0.20;

      if (seam) {
        r *= 0.55;
        g *= 0.55;
        b *= 0.55;
      }

      imgA.data[idx] = Math.max(12, Math.min(220, r));
      imgA.data[idx + 1] = Math.max(12, Math.min(220, g));
      imgA.data[idx + 2] = Math.max(12, Math.min(220, b));

      const bumpVal = seam ? 52 : Math.max(20, Math.min(240, 125 + tread * 1.9 + grain - wetPuddle * 18));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bumpVal;

      // Wet puddles -> smooth mirror-like roughness (~0.06), damp steel -> (~0.42..0.62)
      const roughVal = Math.round(148 * (1 - wetPuddle) + 16 * wetPuddle + rustBlend * 44);
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = Math.max(12, Math.min(245, roughVal));
    }
  }

  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  // Yellow safety edge lines and cargo bay guide markings
  ctxA.fillStyle = 'rgba(218, 160, 38, 0.72)';
  ctxA.fillRect(16, 0, 18, size);
  ctxA.fillRect(size - 34, 0, 18, size);
  for (let y = 0; y < size; y += 64) {
    ctxA.fillStyle = 'rgba(220, 195, 110, 0.26)';
    ctxA.fillRect(size * 0.5 - 6, y + 12, 12, 36);
  }

  return {
    albedo: bindTexture(albedo, 6, 28, true),
    bump: bindTexture(bump, 6, 28, false),
    roughness: bindTexture(rough, 6, 28, false),
  };
}

function buildHullTextures() {
  const size = 1024;
  const albedo = createCanvas(size);
  const bump = createCanvas(size);
  const rough = createCanvas(size);
  const ctxA = albedo.getContext('2d');
  const ctxB = bump.getContext('2d');
  const ctxR = rough.getContext('2d');

  ctxA.fillStyle = '#18242e';
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#686868';
  ctxR.fillRect(0, 0, size, size);

  const imgA = ctxA.getImageData(0, 0, size, size);
  const imgB = ctxB.getImageData(0, 0, size, size);
  const imgR = ctxR.getImageData(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const gy = y / size;
    const redBoot = gy > 0.66 ? 1 : 0;
    const plimsollLine = Math.abs(gy - 0.66) < 0.012;
    const saltBand = Math.exp(-Math.pow((gy - 0.56) * 7.5, 2));

    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const gx = x / size;
      const streak = fbm(gx * 26.0, gy * 4.5, 4, 211);
      const grime = fbm(gx * 9.0, gy * 9.0, 3, 157);
      const plateSeam = (y % 96) < 2 || (x % 160) < 2;

      let r = redBoot ? 116 : 24;
      let g = redBoot ? 32 : 36;
      let b = redBoot ? 28 : 48;

      if (plimsollLine) {
        r = 212;
        g = 214;
        b = 205;
      }

      // Weeping rust streaks down hull plates
      const rust = Math.max(0, (streak - 0.58) * 2.8) * (1 - redBoot * 0.5);
      r = r * (1 - rust) + 124 * rust;
      g = g * (1 - rust) + 56 * rust;
      b = b * (1 - rust) + 28 * rust;

      // Salt crust near spray zone
      const salt = saltBand * Math.max(0, grime - 0.42) * 0.85;
      r = r * (1 - salt) + 170 * salt;
      g = g * (1 - salt) + 178 * salt;
      b = b * (1 - salt) + 184 * salt;

      if (plateSeam) {
        r *= 0.62;
        g *= 0.62;
        b *= 0.62;
      }

      const noise = (hash2d(x, y, 83) - 0.5) * 14;
      imgA.data[idx] = Math.max(10, Math.min(235, r + noise));
      imgA.data[idx + 1] = Math.max(10, Math.min(235, g + noise));
      imgA.data[idx + 2] = Math.max(10, Math.min(235, b + noise));

      const bv = plateSeam ? 60 : Math.max(20, Math.min(235, 130 + noise * 1.4 - rust * 25));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bv;

      // Wet hull near waterline is shiny (~0.18), upper hull damp (~0.48)
      const wetness = Math.min(1, gy * 1.15);
      const rv = Math.round(135 * (1 - wetness * 0.68) + rust * 55);
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = Math.max(18, Math.min(240, rv));
    }
  }

  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  // Stenciled hull markings, draft ladder marks, and Plimsoll ring
  ctxA.fillStyle = 'rgba(225, 230, 234, 0.72)';
  ctxA.font = 'bold 34px monospace';
  ctxA.fillText('MV IRON LEVIATHAN', 72, 220);
  ctxA.font = 'bold 20px monospace';
  ctxA.fillStyle = 'rgba(215, 220, 224, 0.55)';
  ctxA.fillText('IMO 9842710   GROSS 218,000 GT', 74, 250);

  ctxA.strokeStyle = 'rgba(230, 234, 236, 0.72)';
  ctxA.lineWidth = 4;
  ctxA.beginPath();
  ctxA.arc(900, 676, 18, 0, Math.PI * 2);
  ctxA.stroke();
  ctxA.fillRect(872, 674, 56, 4);

  ctxA.font = 'bold 14px monospace';
  for (let m = 0; m < 6; m++) {
    const dy = 560 + m * 46;
    ctxA.fillRect(62, dy, 18, 3);
    ctxA.fillText(`${18 - m * 2}M`, 86, dy + 5);
  }

  return {
    albedo: bindTexture(albedo, 1, 1, true),
    bump: bindTexture(bump, 1, 1, false),
    roughness: bindTexture(rough, 1, 1, false),
  };
}

function buildContainerTextures() {
  const size = 512;
  const bump = createCanvas(size);
  const rough = createCanvas(size);
  const ctxB = bump.getContext('2d');
  const ctxR = rough.getContext('2d');

  const imgB = ctxB.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const gy = y / size;
    const borderTopBottom = gy < 0.08 || gy > 0.92;
    for (let x = 0; x < size; x++) {
      const gx = x / size;
      const borderSide = gx < 0.05 || gx > 0.95;
      const idx = (y * size + x) * 4;

      // Trapezoidal ISO corrugation ribs across panel
      const wave = Math.sin(gx * Math.PI * 36);
      const rib = borderTopBottom || borderSide ? 0.6 : Math.max(-1, Math.min(1, wave * 1.8));
      const grime = fbm(gx * 8, gy * 8, 3, 307);
      const bv = Math.round(128 + rib * 82 + (grime - 0.5) * 20);
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = Math.max(10, Math.min(250, bv));
      imgB.data[idx + 3] = 255;

      // Wet rain gloss over ribs + drier rust pockets
      const wet = 52 + (1 - gy) * 34 + grime * 48;
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = Math.max(24, Math.min(220, Math.round(wet)));
      imgR.data[idx + 3] = 255;
    }
  }
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  const schemes = [
    { name: 'crimson', primaryRgb: [122, 32, 28], code: 'FTR 409218', hazardColor: '#d93829' },
    { name: 'maritimeBlue', primaryRgb: [26, 74, 110], code: 'MSK 884120', hazardColor: '#e0a41c' },
    { name: 'rescueOrange', primaryRgb: [182, 74, 24], code: 'NTH 617045', hazardColor: '#d93829' },
    { name: 'freightOlive', primaryRgb: [52, 76, 44], code: 'HPG 339812', hazardColor: '#d4d8df' },
    { name: 'slateSteel', primaryRgb: [52, 62, 72], code: 'CMA 902741', hazardColor: '#e0a41c' },
    { name: 'ochreGold', primaryRgb: [168, 120, 28], code: 'ONE 551093', hazardColor: '#d93829' },
    { name: 'arcticReefer', primaryRgb: [192, 200, 206], code: 'RFR 772104', hazardColor: '#2576b8' },
    { name: 'deepTeal', primaryRgb: [22, 92, 96], code: 'EVG 641880', hazardColor: '#e0a41c' },
  ];

  const liveries = schemes.map((scheme, sIdx) => {
    const canvas = createCanvas(size);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      const gy = y / size;
      const borderTopBottom = gy < 0.08 || gy > 0.92;
      for (let x = 0; x < size; x++) {
        const gx = x / size;
        const borderSide = gx < 0.05 || gx > 0.95;
        const idx = (y * size + x) * 4;

        const ribShade = borderTopBottom || borderSide ? 0.9 : 0.88 + 0.14 * Math.sin(gx * Math.PI * 36);
        const rust = Math.max(0, (fbm(gx * 12, gy * 12, 3, 500 + sIdx * 31) - 0.58) * 2.5);
        const edgeWear = gy > 0.86 || gy < 0.10 ? 0.25 : 0;
        const rustAmount = Math.min(1, rust + edgeWear * 0.45);

        let r = scheme.primaryRgb[0] * ribShade;
        let g = scheme.primaryRgb[1] * ribShade;
        let b = scheme.primaryRgb[2] * ribShade;

        r = r * (1 - rustAmount) + 96 * rustAmount;
        g = g * (1 - rustAmount) + 46 * rustAmount;
        b = b * (1 - rustAmount) + 26 * rustAmount;

        // Rain darkening near lower edge
        const rainDark = 0.78 + 0.22 * (1 - gy * 0.65);
        img.data[idx] = Math.max(10, Math.min(240, r * rainDark));
        img.data[idx + 1] = Math.max(10, Math.min(240, g * rainDark));
        img.data[idx + 2] = Math.max(10, Math.min(240, b * rainDark));
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Corner casting steel blocks
    ctx.fillStyle = '#23282e';
    ctx.fillRect(0, 0, 30, 30);
    ctx.fillRect(size - 30, 0, 30, 30);
    ctx.fillRect(0, size - 30, 30, 30);
    ctx.fillRect(size - 30, size - 30, 30, 30);

    // Stenciled maritime markings
    const textCol = scheme.name === 'arcticReefer' ? 'rgba(26, 38, 52, 0.86)' : 'rgba(235, 238, 240, 0.82)';
    ctx.fillStyle = textCol;
    ctx.font = 'bold 28px monospace';
    ctx.fillText(scheme.code, 48, 126);
    ctx.font = 'bold 18px monospace';
    ctx.fillText(scheme.name === 'arcticReefer' ? 'REEFER  -18C  ISO 45R1' : '45G1  MAX GROSS 30,480 KG', 48, 154);

    // Diamond IMO Hazard Placard
    ctx.save();
    ctx.translate(418, 360);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = scheme.hazardColor;
    ctx.fillRect(-24, -24, 48, 48);
    ctx.strokeStyle = '#14171a';
    ctx.lineWidth = 4;
    ctx.strokeRect(-24, -24, 48, 48);
    ctx.restore();

    // Door locking bars on ends/sides accent
    ctx.fillStyle = 'rgba(32, 36, 40, 0.55)';
    ctx.fillRect(size - 56, 32, 7, size - 64);
    ctx.fillRect(size - 82, 32, 7, size - 64);

    return bindTexture(canvas, 1, 1, true);
  });

  return {
    liveries,
    bump: bindTexture(bump, 1, 1, false),
    roughness: bindTexture(rough, 1, 1, false),
  };
}

function buildCargoPropsTextures() {
  // Timber cargo crate
  const size = 512;
  const crate = createCanvas(size);
  const crateBump = createCanvas(size);
  const ctxC = crate.getContext('2d');
  const ctxCB = crateBump.getContext('2d');

  ctxC.fillStyle = '#6c4d2e';
  ctxC.fillRect(0, 0, size, size);
  ctxCB.fillStyle = '#808080';
  ctxCB.fillRect(0, 0, size, size);

  for (let i = 0; i < 8; i++) {
    const y = i * 64;
    const tone = (hash2d(i, 7, 19) - 0.5) * 18;
    ctxC.fillStyle = `rgb(${108 + tone}, ${77 + tone * 0.7}, ${46 + tone * 0.5})`;
    ctxC.fillRect(0, y + 2, size, 60);
    ctxC.fillStyle = '#2e2012';
    ctxC.fillRect(0, y, size, 3);
    ctxCB.fillStyle = '#303030';
    ctxCB.fillRect(0, y, size, 3);
  }

  // Outer bracing rails + diagonal cross brace
  ctxC.strokeStyle = '#4e351e';
  ctxC.lineWidth = 36;
  ctxC.strokeRect(18, 18, size - 36, size - 36);
  ctxC.beginPath();
  ctxC.moveTo(26, 26);
  ctxC.lineTo(size - 26, size - 26);
  ctxC.stroke();

  ctxCB.strokeStyle = '#c8c8c8';
  ctxCB.lineWidth = 36;
  ctxCB.strokeRect(18, 18, size - 36, size - 36);
  ctxCB.beginPath();
  ctxCB.moveTo(26, 26);
  ctxCB.lineTo(size - 26, size - 26);
  ctxCB.stroke();

  // Hazard stencil
  ctxC.fillStyle = '#d49a24';
  ctxC.fillRect(size * 0.34, size * 0.44, size * 0.32, 42);
  ctxC.fillStyle = '#1d1c18';
  ctxC.font = 'bold 22px monospace';
  ctxC.fillText('HEAVY', size * 0.40, size * 0.50);

  // Hazard chevron stripe canvas for cranes & coamings
  const haz = createCanvas(256);
  const ctxH = haz.getContext('2d');
  ctxH.fillStyle = '#1b1e22';
  ctxH.fillRect(0, 0, 256, 256);
  ctxH.fillStyle = '#cf8d1c';
  for (let i = -256; i < 512; i += 44) {
    ctxH.beginPath();
    ctxH.moveTo(i, 0);
    ctxH.lineTo(i + 22, 0);
    ctxH.lineTo(i + 22 + 256, 256);
    ctxH.lineTo(i + 256, 256);
    ctxH.closePath();
    ctxH.fill();
  }

  // Helipad forecastle markings (bow finish goal)
  const heli = createCanvas(512);
  const ctxHeli = heli.getContext('2d');
  ctxHeli.fillStyle = '#1d262c';
  ctxHeli.fillRect(0, 0, 512, 512);
  ctxHeli.strokeStyle = '#d6a428';
  ctxHeli.lineWidth = 14;
  ctxHeli.beginPath();
  ctxHeli.arc(256, 256, 212, 0, Math.PI * 2);
  ctxHeli.stroke();
  ctxHeli.strokeStyle = '#4ad078';
  ctxHeli.lineWidth = 10;
  ctxHeli.beginPath();
  ctxHeli.arc(256, 256, 174, 0, Math.PI * 2);
  ctxHeli.stroke();
  ctxHeli.fillStyle = '#e8edf0';
  ctxHeli.fillRect(174, 148, 34, 216);
  ctxHeli.fillRect(304, 148, 34, 216);
  ctxHeli.fillRect(174, 238, 164, 36);

  return {
    crateAlbedo: bindTexture(crate, 1, 1, true),
    crateBump: bindTexture(crateBump, 1, 1, false),
    hazardAlbedo: bindTexture(haz, 6, 1, true),
    helipadAlbedo: bindTexture(heli, 1, 1, true),
  };
}

export function buildStormEnvironmentTexture(renderer) {
  const w = 512;
  const h = 256;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Vertical gradient from storm clouds -> luminous overcast horizon -> deep sea
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#091118');
  grad.addColorStop(0.28, '#13212c');
  grad.addColorStop(0.46, '#2e4554');
  grad.addColorStop(0.50, '#4f6b78');
  grad.addColorStop(0.54, '#1b3640');
  grad.addColorStop(0.75, '#0b1c24');
  grad.addColorStop(1.0, '#040a0e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Cloud highlights & amber deck light glow spots for rich wet-steel PBR reflections
  for (let i = 0; i < 42; i++) {
    const cx = hash2d(i, 1, 73) * w;
    const cy = (0.14 + hash2d(i, 2, 73) * 0.34) * h;
    const rad = 26 + hash2d(i, 3, 73) * 72;
    const cloud = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
    cloud.addColorStop(0, 'rgba(130, 162, 178, 0.24)');
    cloud.addColorStop(1, 'rgba(20, 32, 42, 0)');
    ctx.fillStyle = cloud;
    ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }

  // Simulated warm floodlight specular dots near horizon
  for (let i = 0; i < 6; i++) {
    const lx = ((i + 0.5) / 6) * w;
    const ly = h * 0.48;
    const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 24);
    glow.addColorStop(0, 'rgba(255, 200, 120, 0.65)');
    glow.addColorStop(1, 'rgba(255, 180, 90, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lx - 24, ly - 24, 48, 48);
  }

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  equirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTarget = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envTarget.texture;
}

export function constructMaritimeTextures() {
  return {
    deck: buildWetDeckTextures(),
    hull: buildHullTextures(),
    container: buildContainerTextures(),
    props: buildCargoPropsTextures(),
  };
}
