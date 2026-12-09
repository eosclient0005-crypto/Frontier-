// StormAtmosphere.js — Boiling FBM storm sky dome, branching lightning bolts & flash illumination,
// GPU wind-angled rain curtain, ballistic sea-spray/foam/smoke particles, and procedural WebAudio storm.

import * as THREE from 'three';

function buildSoftSprayTexture() {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    tex.needsUpdate = true;
    return tex;
  }
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(245, 252, 255, 0.92)');
  grad.addColorStop(0.35, 'rgba(210, 228, 236, 0.55)');
  grad.addColorStop(0.7, 'rgba(160, 185, 198, 0.16)');
  grad.addColorStop(1.0, 'rgba(130, 155, 168, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uLightning;
  uniform vec3 uLightningPos;
  uniform vec3 uFogColor;
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 41.3);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbmClouds(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      s += a * noise2(p);
      p = p * 2.03 + vec2(13.2, -7.4);
      a *= 0.5;
    }
    return s;
  }

  void main() {
    vec3 dir = normalize(vDir);
    float elev = clamp(dir.y, 0.0, 1.0);

    // Project clouds overhead onto curved sky ceiling
    vec2 cloudUv = dir.xz / (elev + 0.16);
    float n1 = fbmClouds(cloudUv * 0.48 + vec2(uTime * 0.045, uTime * 0.018));
    float n2 = fbmClouds(cloudUv * 1.15 - vec2(uTime * 0.085, -uTime * 0.032));
    float density = clamp(n1 * 0.72 + n2 * 0.42, 0.0, 1.0);

    vec3 darkCloud = vec3(0.032, 0.052, 0.072);
    vec3 silverBreak = vec3(0.14, 0.21, 0.27);
    vec3 skyCol = mix(darkCloud, silverBreak, smoothstep(0.32, 0.88, density));

    // Distant cloud-to-cloud lightning bloom inside storm bank
    vec3 lDir = normalize(uLightningPos);
    float lProximity = pow(max(0.0, dot(dir, lDir)), 5.0);
    skyCol += vec3(0.55, 0.72, 0.98) * uLightning * (0.28 + 1.45 * lProximity) * (1.2 - density * 0.5);

    // Seamless blend into storm rim mist
    float rimBlend = pow(1.0 - elev, 4.2);
    vec3 rimMist = uFogColor + vec3(0.28, 0.36, 0.46) * uLightning;
    vec3 finalCol = mix(skyCol, rimMist, clamp(rimBlend, 0.0, 1.0));

    gl_FragColor = vec4(finalCol, 1.0);
  }
`;

const RAIN_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aOffset;
  attribute float aPhase;
  attribute float aSegmentEnd;

  uniform float uTime;
  uniform vec3 uCameraPos;
  uniform vec3 uWindVel;

  varying float vAlpha;

  void main() {
    vec3 boxSize = vec3(88.0, 52.0, 88.0);
    vec3 fallVel = uWindVel + vec3(0.0, -46.0, 0.0);

    // Wrap rain streaks seamlessly inside moving camera volume
    vec3 drifted = aOffset + fallVel * (uTime + aPhase * 2.0);
    vec3 rel = mod(drifted - uCameraPos + boxSize * 0.5, boxSize) - boxSize * 0.5;
    vec3 worldPos = uCameraPos + rel;

    // Stretch streak backward along wind-rain velocity vector
    vec3 streakVec = normalize(fallVel) * (1.65 + aPhase * 0.85);
    worldPos -= streakVec * aSegmentEnd;

    float dist = length(rel);
    vAlpha = (1.0 - smoothstep(14.0, 44.0, dist)) * (0.24 + 0.32 * aSegmentEnd);

    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const RAIN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uLightning;
  varying float vAlpha;

  void main() {
    vec3 col = vec3(0.58, 0.70, 0.78) + vec3(0.32, 0.38, 0.46) * uLightning;
    gl_FragColor = vec4(col, vAlpha);
  }
`;

export class StormAudio {
  constructor() {
    this.ctx = null;
    this.windGain = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.started = false;
    this.pendingThunderDist = 0;
    this.pendingThunderStamp = 0;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume?.().then(() => {
          if (this.pendingThunderStamp && Date.now() - this.pendingThunderStamp < 2200) {
            const d = this.pendingThunderDist;
            this.pendingThunderStamp = 0;
            this.playThunder(0.05, d);
          }
        }).catch(() => {});
      }
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    try {
      this.ctx = new AudioCtor();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume?.().catch(() => {});
      }
      this.started = true;

      this.masterComp = this.ctx.createDynamicsCompressor();
      this.masterComp.threshold.value = -10;
      this.masterComp.knee.value = 18;
      this.masterComp.ratio.value = 6;
      this.masterComp.connect(this.ctx.destination);

      // Continuous ocean surf + howling gale wind noise bed
      const bufSize = this.ctx.sampleRate * 3;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const chan = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.03 * white) / 1.03;
        chan[i] = lastOut * 3.4;
      }

      const surfSrc = this.ctx.createBufferSource();
      surfSrc.buffer = noiseBuf;
      surfSrc.loop = true;

      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 340;
      windFilter.Q.value = 0.85;
      this.windFilter = windFilter;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.09;
      surfSrc.connect(windFilter);
      windFilter.connect(this.windGain);
      this.windGain.connect(this.masterComp);
      surfSrc.start();

      // Subtle rugged 4x4 diesel engine rumble
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 46;
      const engFilter = this.ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 180;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.018;
      this.engineOsc.connect(engFilter);
      engFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterComp);
      this.engineOsc.start();

      if (this.pendingThunderStamp && Date.now() - this.pendingThunderStamp < 2200) {
        const d = this.pendingThunderDist;
        this.pendingThunderStamp = 0;
        setTimeout(() => this.playThunder(0.05, d), 60);
      }
    } catch {
      this.started = false;
    }
  }

  update(time, speed, boostActive, freeCameraActive) {
    if (!this.started || !this.ctx || this.ctx.state !== 'running') return;
    if (this.windFilter && this.windGain) {
      const gust = Math.sin(time * 0.45) * 110 + Math.cos(time * 0.19) * 70;
      this.windFilter.frequency.setTargetAtTime(340 + gust, this.ctx.currentTime, 0.15);
      this.windGain.gain.setTargetAtTime(0.08 + Math.abs(Math.sin(time * 0.35)) * 0.05, this.ctx.currentTime, 0.2);
    }
    if (this.engineOsc && this.engineGain) {
      const targetFreq = freeCameraActive ? 38 : 44 + Math.abs(speed) * 2.4 + (boostActive ? 22 : 0);
      const targetVol = freeCameraActive ? 0.002 : 0.02 + Math.min(0.035, Math.abs(speed) * 0.0012);
      this.engineOsc.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.08);
      this.engineGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.08);
    }
  }

  playThunder(delaySec = 0.25, distance = 380) {
    if (!this.started || !this.ctx || this.ctx.state !== 'running') {
      this.pendingThunderDist = distance;
      this.pendingThunderStamp = Date.now();
      return;
    }
    const t0 = this.ctx.currentTime + delaySec;
    const prox = Math.max(0.45, 1.0 - (distance - 240) / 700);
    const out = this.masterComp || this.ctx.destination;

    // 1) Sharp initial thunder clap/crack audible on all speakers (420..1150 Hz)
    const crackDur = 0.48;
    const crackBuf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * crackDur), this.ctx.sampleRate);
    const crackChan = crackBuf.getChannelData(0);
    for (let i = 0; i < crackChan.length; i++) {
      const u = i / crackChan.length;
      const snap = Math.pow(1 - u, 2.8) * (0.75 + 0.25 * Math.sin(u * 48.0));
      crackChan[i] = (Math.random() * 2 - 1) * snap;
    }
    const crackSrc = this.ctx.createBufferSource();
    crackSrc.buffer = crackBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(720, t0);
    bp.Q.value = 0.7;
    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(0.48 * prox, t0);
    crackGain.gain.exponentialRampToValueAtTime(0.002, t0 + crackDur);
    crackSrc.connect(bp);
    bp.connect(crackGain);
    crackGain.connect(out);
    crackSrc.start(t0);

    // 2) Rolling multi-echo low storm thunder boom (360 Hz -> 85 Hz over 3.2s)
    const dur = 3.2;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const samples = buf.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < samples.length; i++) {
      const u = i / samples.length;
      const echo = 0.55 + 0.45 * Math.max(0, Math.sin(u * 14.0)) + 0.3 * Math.max(0, Math.cos(u * 23.0));
      const env = Math.pow(1 - u, 1.35) * echo;
      const white = Math.random() * 2 - 1;
      brown = (brown + 0.08 * white) / 1.08;
      samples[i] = (white * 0.42 + brown * 1.45) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(380, t0);
    lp.frequency.exponentialRampToValueAtTime(88, t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.54 * prox, t0);
    gain.gain.exponentialRampToValueAtTime(0.002, t0 + dur);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    src.start(t0);
  }

  playImpact(mass = 2.0, velocity = 5.0) {
    if (!this.started || !this.ctx || this.ctx.state !== 'running') return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const startPitch = Math.max(45, 130 - mass * 8);
    osc.frequency.setValueAtTime(startPitch, t0);
    osc.frequency.exponentialRampToValueAtTime(28, t0 + 0.22);
    const gain = this.ctx.createGain();
    const vol = Math.min(0.16, 0.025 + velocity * 0.012);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
    osc.connect(gain);
    gain.connect(this.masterComp || this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.25);
  }
}

export class StormAtmosphere {
  constructor(scene) {
    this.scene = scene;
    this.audio = new StormAudio();
    this.lightningTimer = 1.4;
    this.lightningPower = 0;
    this.lightningElapsed = 0;
    this.lightningDir = new THREE.Vector3(0.45, 0.65, -0.6).normalize();
    this.lightningPos = new THREE.Vector3(240, 320, -420);

    // 1) Storm Sky Dome
    this.skyUniforms = {
      uTime: { value: 0 },
      uLightning: { value: 0 },
      uLightningPos: { value: this.lightningPos.clone() },
      uFogColor: { value: new THREE.Color(0x16222a) },
    };
    const skyGeom = new THREE.SphereGeometry(3750, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.skyDome = new THREE.Mesh(skyGeom, skyMat);
    scene.add(this.skyDome);

    // 2) Volumetric 3D Ribbon Lightning Bolts + Overhead Cloud Flash Glow
    this.lightningLight = new THREE.DirectionalLight(0xd4e6ff, 0.0);
    scene.add(this.lightningLight);

    this.boltSegmentCount = 42; // 24 trunk + 18 fork branches
    const vertCount = this.boltSegmentCount * 8; // Two crossed planes per segment (4 verts * 2)
    const idxCount = this.boltSegmentCount * 12;
    const boltPos = new Float32Array(vertCount * 3);
    const boltUv = new Float32Array(vertCount * 2);
    const boltIndices = [];
    for (let s = 0; s < this.boltSegmentCount; s++) {
      for (let p = 0; p < 2; p++) {
        const b = (s * 2 + p) * 4;
        boltUv[b * 2] = 0;
        boltUv[b * 2 + 1] = 0;
        boltUv[(b + 1) * 2] = 1;
        boltUv[(b + 1) * 2 + 1] = 0;
        boltUv[(b + 2) * 2] = 1;
        boltUv[(b + 2) * 2 + 1] = 1;
        boltUv[(b + 3) * 2] = 0;
        boltUv[(b + 3) * 2 + 1] = 1;
        boltIndices.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    }
    const boltGeom = new THREE.BufferGeometry();
    boltGeom.setAttribute('position', new THREE.BufferAttribute(boltPos, 3));
    boltGeom.setAttribute('uv', new THREE.BufferAttribute(boltUv, 2));
    boltGeom.setIndex(boltIndices);

    this.boltUniforms = {
      uOpacity: { value: 0 },
    };
    const boltMat = new THREE.ShaderMaterial({
      uniforms: this.boltUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float distEdge = abs(vUv.x - 0.5) * 2.0;
          float hotFilament = exp(-pow(distEdge * 4.5, 2.0));
          float halo = exp(-pow(distEdge * 1.7, 2.0));
          vec3 col = mix(vec3(0.45, 0.72, 1.0), vec3(1.0, 1.0, 1.0), hotFilament);
          float alpha = uOpacity * clamp(halo * 0.95 + hotFilament * 1.2, 0.0, 1.0);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * (1.2 + hotFilament * 1.4), alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.boltRibbons = new THREE.Mesh(boltGeom, boltMat);
    this.boltRibbons.frustumCulled = false;
    scene.add(this.boltRibbons);

    this.cloudFlashSphere = new THREE.Mesh(
      new THREE.SphereGeometry(72, 12, 10),
      new THREE.MeshBasicMaterial({
        color: 0xaaccff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    scene.add(this.cloudFlashSphere);

    // 3) GPU Wind-Whipped Rain Curtain (4,500 streaks)
    const streakCount = 4500;
    const rainPos = new Float32Array(streakCount * 2 * 3);
    const rainOffset = new Float32Array(streakCount * 2 * 3);
    const rainPhase = new Float32Array(streakCount * 2);
    const rainEnd = new Float32Array(streakCount * 2);

    for (let i = 0; i < streakCount; i++) {
      const ox = (Math.random() - 0.5) * 88;
      const oy = (Math.random() - 0.5) * 52;
      const oz = (Math.random() - 0.5) * 88;
      const ph = Math.random();
      for (let v = 0; v < 2; v++) {
        const idx = i * 2 + v;
        rainOffset[idx * 3] = ox;
        rainOffset[idx * 3 + 1] = oy;
        rainOffset[idx * 3 + 2] = oz;
        rainPhase[idx] = ph;
        rainEnd[idx] = v;
      }
    }
    const rainGeom = new THREE.BufferGeometry();
    rainGeom.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    rainGeom.setAttribute('aOffset', new THREE.BufferAttribute(rainOffset, 3));
    rainGeom.setAttribute('aPhase', new THREE.BufferAttribute(rainPhase, 1));
    rainGeom.setAttribute('aSegmentEnd', new THREE.BufferAttribute(rainEnd, 1));

    this.rainUniforms = {
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() },
      uWindVel: { value: new THREE.Vector3(21.0, 0.0, 9.0) },
      uLightning: { value: 0 },
    };
    const rainMat = new THREE.ShaderMaterial({
      uniforms: this.rainUniforms,
      vertexShader: RAIN_VERTEX_SHADER,
      fragmentShader: RAIN_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeom, rainMat);
    this.rainLines.frustumCulled = false;
    scene.add(this.rainLines);

    // 4) Ballistic Sea Spray, Deck Splash Plumes, & Funnel Smoke Pool (1,800 particles)
    this.maxParticles = 1800;
    this.particlePos = new Float32Array(this.maxParticles * 3);
    this.particleCol = new Float32Array(this.maxParticles * 3);
    this.particleVel = new Float32Array(this.maxParticles * 3);
    this.particleLife = new Float32Array(this.maxParticles);
    this.particleMaxLife = new Float32Array(this.maxParticles);
    this.particleCursor = 0;

    for (let i = 0; i < this.maxParticles; i++) {
      this.particlePos[i * 3 + 1] = -999;
      this.particleLife[i] = 0;
      this.particleMaxLife[i] = 1;
    }

    const particleGeom = new THREE.BufferGeometry();
    particleGeom.setAttribute('position', new THREE.BufferAttribute(this.particlePos, 3));
    particleGeom.setAttribute('color', new THREE.BufferAttribute(this.particleCol, 3));
    const particleMat = new THREE.PointsMaterial({
      size: 2.8,
      map: buildSoftSprayTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.sprayPoints = new THREE.Points(particleGeom, particleMat);
    this.sprayPoints.frustumCulled = false;
    scene.add(this.sprayPoints);
  }

  spawnBoltGeometry(originX, originZ) {
    const posAttr = this.boltRibbons.geometry.attributes.position;
    let segIdx = 0;

    const writeCrossedSegment = (x0, y0, z0, x1, y1, z1, halfW) => {
      if (segIdx >= this.boltSegmentCount) return;
      const b0 = segIdx * 8;
      // Plane 1: widen along X
      posAttr.setXYZ(b0, x0 - halfW, y0, z0);
      posAttr.setXYZ(b0 + 1, x0 + halfW, y0, z0);
      posAttr.setXYZ(b0 + 2, x1 + halfW, y1, z1);
      posAttr.setXYZ(b0 + 3, x1 - halfW, y1, z1);
      // Plane 2: widen along Z so bolt is visible from every 360 degree angle
      posAttr.setXYZ(b0 + 4, x0, y0, z0 - halfW);
      posAttr.setXYZ(b0 + 5, x0, y0, z0 + halfW);
      posAttr.setXYZ(b0 + 6, x1, y1, z1 + halfW);
      posAttr.setXYZ(b0 + 7, x1, y1, z1 - halfW);
      segIdx++;
    };

    let cx = originX;
    let cy = 320;
    let cz = originZ;
    const forkPoints = [];
    for (let i = 0; i < 24; i++) {
      const nx = cx + (Math.random() - 0.5) * 28;
      const ny = cy - 13.6;
      const nz = cz + (Math.random() - 0.5) * 28;
      writeCrossedSegment(cx, cy, cz, nx, ny, nz, 4.2);
      if (i > 4 && i < 18 && i % 3 === 0) {
        forkPoints.push({ x: nx, y: ny, z: nz });
      }
      cx = nx;
      cy = ny;
      cz = nz;
    }

    for (let f = 0; f < forkPoints.length; f++) {
      let fx = forkPoints[f].x;
      let fy = forkPoints[f].y;
      let fz = forkPoints[f].z;
      const dirX = (Math.random() - 0.5) * 44;
      const dirZ = (Math.random() - 0.5) * 44;
      for (let step = 0; step < 4; step++) {
        const nfx = fx + dirX * 0.5 + (Math.random() - 0.5) * 14;
        const nfy = fy - 18;
        const nfz = fz + dirZ * 0.5 + (Math.random() - 0.5) * 14;
        writeCrossedSegment(fx, fy, fz, nfx, nfy, nfz, 2.2);
        fx = nfx;
        fy = nfy;
        fz = nfz;
      }
    }

    while (segIdx < this.boltSegmentCount) {
      writeCrossedSegment(0, -999, 0, 0, -999, 0, 0.1);
    }
    posAttr.needsUpdate = true;
    this.cloudFlashSphere.position.set(originX, 290, originZ);
  }

  spawnParticle(wx, wy, wz, vx, vy, vz, life, r, g, b) {
    const idx = this.particleCursor;
    this.particleCursor = (this.particleCursor + 1) % this.maxParticles;
    const i3 = idx * 3;
    this.particlePos[i3] = wx;
    this.particlePos[i3 + 1] = wy;
    this.particlePos[i3 + 2] = wz;
    this.particleVel[i3] = vx;
    this.particleVel[i3 + 1] = vy;
    this.particleVel[i3 + 2] = vz;
    this.particleCol[i3] = r;
    this.particleCol[i3 + 1] = g;
    this.particleCol[i3 + 2] = b;
    this.particleLife[idx] = life;
    this.particleMaxLife[idx] = life;
  }

  spawnSplash(wx, wy, wz, scale = 1.0, count = 28) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (2.5 + Math.random() * 8.5) * scale;
      const vy = (6.0 + Math.random() * 14.0) * scale;
      const shade = 0.72 + Math.random() * 0.28;
      this.spawnParticle(
        wx + (Math.random() - 0.5) * 2.2 * scale,
        wy + 0.4,
        wz + (Math.random() - 0.5) * 2.2 * scale,
        Math.cos(ang) * spd + 5.5,
        vy,
        Math.sin(ang) * spd + 2.5,
        0.75 + Math.random() * 0.75,
        shade * 0.85,
        shade * 0.94,
        shade
      );
    }
  }

  spawnFunnelSmoke(vesselTransform, funnelPositions, waveParticles = null) {
    const wp = new THREE.Vector3();
    for (let i = 0; i < funnelPositions.length; i++) {
      if (Math.random() > 0.6) continue;
      wp.copy(funnelPositions[i]).applyMatrix4(vesselTransform);
      if (waveParticles) {
        waveParticles.spawnDynamicSprite(
          wp.x,
          wp.y,
          wp.z,
          15.0 + Math.random() * 7.0,
          4.6 + Math.random() * 3.0,
          6.0 + Math.random() * 4.5,
          4.2 + Math.random() * 2.8,
          2.1 + Math.random() * 1.2,
          2.0
        );
      } else {
        this.spawnParticle(
          wp.x,
          wp.y,
          wp.z,
          14.0 + Math.random() * 6.0,
          4.2 + Math.random() * 2.8,
          5.5 + Math.random() * 4.0,
          1.9 + Math.random() * 1.1,
          0.13,
          0.15,
          0.18
        );
      }
    }
  }

  update(dt, time, camera, vesselWorld, driveTelemetry = null, waveParticles = null) {
    // 1) Gusting Gale Wind & Rain Curtain
    const gustX = 21.0 + Math.sin(time * 0.55) * 7.0;
    const gustZ = 9.0 + Math.cos(time * 0.37) * 5.0;
    this.rainUniforms.uTime.value = time;
    this.rainUniforms.uCameraPos.value.copy(camera.position);
    this.rainUniforms.uWindVel.value.set(gustX, 0, gustZ);
    this.skyDome.position.set(camera.position.x, 0, camera.position.z);
    this.skyUniforms.uTime.value = time;

    // 2) Lightning Strike Cycle (visible across port/bow/starboard storm horizon + triple-flicker)
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = 3.2 + Math.random() * 4.2;
      this.lightningPower = 1.0;
      this.lightningElapsed = 0;
      const forwardLook = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const aimYaw = Math.atan2(forwardLook.x, forwardLook.z);
      const strikeYaw = aimYaw + (Math.random() - 0.5) * 1.45;
      const dist = 260 + Math.random() * 260;
      const lx = camera.position.x + Math.sin(strikeYaw) * dist;
      const lz = camera.position.z + Math.cos(strikeYaw) * dist;
      this.lightningPos.set(lx, 320, lz);
      this.lightningDir.set(lx - camera.position.x, 260, lz - camera.position.z).normalize();
      this.lightningLight.position.copy(this.lightningDir).multiplyScalar(240);
      this.spawnBoltGeometry(lx, lz);
      this.audio.playThunder(0.18 + Math.random() * 0.35, dist);
    }

    if (this.lightningPower > 0.005) {
      this.lightningElapsed += dt;
      // Triple-stroke electric flicker envelope over ~0.78s
      const e = this.lightningElapsed;
      const flicker =
        e < 0.09
          ? 1.0
          : e < 0.16
            ? 0.25
            : e < 0.28
              ? 0.95
              : e < 0.36
                ? 0.35
                : e < 0.48
                  ? 0.72
                  : Math.max(0, 1.0 - (e - 0.48) * 3.0);
      const eff = this.lightningPower * flicker;
      this.skyUniforms.uLightning.value = eff * 1.25;
      this.skyUniforms.uLightningPos.value.set(
        this.lightningPos.x - camera.position.x,
        this.lightningPos.y,
        this.lightningPos.z - camera.position.z
      );
      this.rainUniforms.uLightning.value = eff * 1.25;
      this.lightningLight.intensity = eff * 11.5;
      this.boltUniforms.uOpacity.value = Math.min(1.0, eff * 1.35);
      this.cloudFlashSphere.material.opacity = Math.min(0.65, eff * 0.58);
      this.lightningPower *= Math.exp(-dt * 1.65);
    } else {
      this.lightningPower = 0;
      this.skyUniforms.uLightning.value = 0;
      this.rainUniforms.uLightning.value = 0;
      this.lightningLight.intensity = 0;
      this.boltUniforms.uOpacity.value = 0;
      this.cloudFlashSphere.material.opacity = 0;
    }

    // 3) Funnel Diesel Smoke & Bow Wave Plumes
    vesselWorld.vesselGroup.updateMatrixWorld();
    this.spawnFunnelSmoke(vesselWorld.vesselGroup.matrixWorld, vesselWorld.funnelPositions, waveParticles);

    // 4) Update Ballistic Particles
    const posAttr = this.sprayPoints.geometry.attributes.position;
    const colAttr = this.sprayPoints.geometry.attributes.color;
    for (let i = 0; i < this.maxParticles; i++) {
      const life = this.particleLife[i];
      if (life <= 0) continue;

      const nextLife = life - dt;
      this.particleLife[i] = nextLife;
      const i3 = i * 3;
      if (nextLife <= 0) {
        this.particlePos[i3 + 1] = -999;
        continue;
      }

      // Wind drag + gravity (smoke rises gently, spray falls)
      const sootParticle = this.particleCol[i3] < 0.25;
      this.particleVel[i3] += (gustX * 0.65 - this.particleVel[i3]) * dt * 1.1;
      this.particleVel[i3 + 2] += (gustZ * 0.65 - this.particleVel[i3 + 2]) * dt * 1.1;
      this.particleVel[i3 + 1] += (sootParticle ? 1.8 : -16.5) * dt;

      this.particlePos[i3] += this.particleVel[i3] * dt;
      this.particlePos[i3 + 1] += this.particleVel[i3 + 1] * dt;
      this.particlePos[i3 + 2] += this.particleVel[i3 + 2] * dt;

      const fade = Math.min(1.0, nextLife / this.particleMaxLife[i]);
      if (sootParticle) {
        this.particleCol[i3] *= 0.996;
        this.particleCol[i3 + 1] *= 0.996;
        this.particleCol[i3 + 2] *= 0.996;
      } else {
        const s = 0.45 + 0.55 * fade;
        this.particleCol[i3] = Math.min(0.95, this.particleCol[i3] * (0.985 + 0.015 * s));
      }
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;

    // 5) Storm Audio Updates
    if (driveTelemetry) {
      this.audio.update(time, driveTelemetry.speed, driveTelemetry.boostActive, driveTelemetry.freeCameraActive);
    }
  }
}
