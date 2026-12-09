// StormAtmosphere.js — Boiling FBM storm sky dome, branching lightning bolts & flash illumination,
// GPU wind-angled rain curtain, ballistic sea-spray/foam/smoke particles, and procedural WebAudio storm.

import * as THREE from 'three';

function buildSoftSprayTexture() {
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
  }

  unlock() {
    if (this.started) return;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    try {
      this.ctx = new AudioCtor();
      this.started = true;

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
      this.windGain.connect(this.ctx.destination);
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
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();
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

  playThunder(delaySec = 0.35) {
    if (!this.started || !this.ctx || this.ctx.state !== 'running') return;
    const t0 = this.ctx.currentTime + delaySec;
    const dur = 2.6;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const samples = buf.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const env = Math.pow(1 - i / samples.length, 1.8);
      samples[i] = (Math.random() * 2 - 1) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(160, t0);
    lp.frequency.exponentialRampToValueAtTime(48, t0 + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(this.ctx.destination);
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
    gain.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.25);
  }
}

export class StormAtmosphere {
  constructor(scene) {
    this.scene = scene;
    this.audio = new StormAudio();
    this.lightningTimer = 4.2;
    this.lightningPower = 0;
    this.lightningDir = new THREE.Vector3(0.45, 0.65, -0.6).normalize();
    this.lightningPos = new THREE.Vector3(260, 480, -680);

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

    // 2) Lightning Directional Key Light + Bolt Line Geometry
    this.lightningLight = new THREE.DirectionalLight(0xc8dcff, 0.0);
    scene.add(this.lightningLight);

    const boltSegments = 22;
    const boltPositions = new Float32Array(boltSegments * 2 * 3);
    const boltGeom = new THREE.BufferGeometry();
    boltGeom.setAttribute('position', new THREE.BufferAttribute(boltPositions, 3));
    this.boltMat = new THREE.LineBasicMaterial({
      color: 0xeaf4ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
    });
    this.boltLines = new THREE.LineSegments(boltGeom, this.boltMat);
    this.boltLines.frustumCulled = false;
    scene.add(this.boltLines);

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
    const attr = this.boltLines.geometry.attributes.position;
    let cx = originX;
    let cy = 360;
    let cz = originZ;
    for (let i = 0; i < 22; i++) {
      const idx = i * 2;
      attr.setXYZ(idx, cx, cy, cz);
      if (i < 16) {
        cx += (Math.random() - 0.5) * 42;
        cy -= 22;
        cz += (Math.random() - 0.5) * 42;
        attr.setXYZ(idx + 1, cx, cy, cz);
      } else {
        // Branch forks
        const bx = originX + (Math.random() - 0.5) * 80;
        const by = 220 - (i - 16) * 28;
        const bz = originZ + (Math.random() - 0.5) * 80;
        attr.setXYZ(idx, bx, by, bz);
        attr.setXYZ(idx + 1, bx + (Math.random() - 0.5) * 55, by - 45, bz + (Math.random() - 0.5) * 55);
      }
    }
    attr.needsUpdate = true;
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

  spawnDeckWaveSpray(vesselTransform, dirX, localZ, progress) {
    const edgeX = -dirX * (23.0 - progress * 20.0);
    const localPt = new THREE.Vector3();
    for (let i = 0; i < 18; i++) {
      const lz = localZ + (Math.random() - 0.5) * 42;
      localPt.set(edgeX + (Math.random() - 0.5) * 6.0, 12.2 + Math.random() * 3.5, lz);
      localPt.applyMatrix4(vesselTransform);
      this.spawnParticle(
        localPt.x,
        localPt.y,
        localPt.z,
        dirX * (11.0 + Math.random() * 12.0),
        4.5 + Math.random() * 9.5,
        (Math.random() - 0.5) * 6.0,
        0.7 + Math.random() * 0.65,
        0.82,
        0.92,
        0.96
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

    // 2) Lightning Strike Cycle
    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = 5.0 + Math.random() * 6.5;
      this.lightningPower = 1.0;
      const sideAng = (Math.random() - 0.5) * Math.PI * 1.3 - Math.PI * 0.5;
      const dist = 760 + Math.random() * 340;
      const lx = Math.cos(sideAng) * dist;
      const lz = Math.sin(sideAng) * dist;
      this.lightningPos.set(lx, 420, lz);
      this.lightningDir.set(lx, 320, lz).normalize();
      this.lightningLight.position.copy(this.lightningDir).multiplyScalar(180);
      this.spawnBoltGeometry(lx, lz);
      this.audio.playThunder(0.25 + Math.random() * 0.55);
    }

    if (this.lightningPower > 0.001) {
      // Double-flicker decay
      const flicker = Math.sin(time * 58.0) > 0.15 ? 1.0 : 0.45;
      const eff = this.lightningPower * flicker;
      this.skyUniforms.uLightning.value = eff;
      this.skyUniforms.uLightningPos.value.copy(this.lightningPos);
      this.rainUniforms.uLightning.value = eff;
      this.lightningLight.intensity = eff * 5.5;
      this.boltMat.opacity = Math.min(1.0, eff * 1.4);
      this.lightningPower *= Math.exp(-dt * 4.4);
    } else {
      this.lightningPower = 0;
      this.skyUniforms.uLightning.value = 0;
      this.rainUniforms.uLightning.value = 0;
      this.lightningLight.intensity = 0;
      this.boltMat.opacity = 0;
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
