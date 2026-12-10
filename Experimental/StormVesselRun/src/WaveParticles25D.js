// WaveParticles25D.js — Realistic multi-layered ocean spray, velocity-aligned splash streaks,
// breaking wave-crest spindrift, bow cutwater foam sheets, and funnel exhaust plumes.

import * as THREE from 'three';
import { evaluateOceanSurface, evaluateOceanHeight } from './OceanShader.js';

const SPRAY_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aWorldPos;
  attribute vec3 aVel;
  attribute float aSize;
  attribute float aAngle;
  attribute float aLifeRatio;
  attribute float aMode;
  attribute float aSeed;

  uniform vec3 uCameraRight;
  uniform vec3 uCameraUp;

  varying vec2 vUv;
  varying float vLifeRatio;
  varying float vMode;
  varying float vSeed;
  varying vec3 vFragWorldPos;

  void main() {
    vUv = uv;
    vLifeRatio = aLifeRatio;
    vMode = aMode;
    vSeed = aSeed;

    vec2 localQuad = position.xy;
    vec2 vel2D = vec2(dot(aVel, uCameraRight), dot(aVel, uCameraUp));
    float speed2D = length(vel2D);

    float c = cos(aAngle);
    float s = sin(aAngle);
    vec2 spun = vec2(
      localQuad.x * c - localQuad.y * s,
      localQuad.x * s + localQuad.y * c
    );

    vec2 aligned = spun;
    float stretchX = 1.0;
    float stretchY = 1.0;
    if (aMode < 1.5 && speed2D > 1.2) {
      vec2 dir2D = vel2D / speed2D;
      vec2 perp2D = vec2(-dir2D.y, dir2D.x);
      float alignMix = smoothstep(1.2, 6.5, speed2D);
      float speedStretch = clamp(1.0 + speed2D * 0.045, 1.0, 2.25);
      vec2 velOriented = perp2D * (localQuad.x * mix(1.0, 0.78, alignMix))
        + dir2D * (localQuad.y * mix(1.0, speedStretch, alignMix));
      aligned = mix(spun, velOriented, alignMix);
    } else if (aMode > 2.5) {
      stretchX = 1.38;
      stretchY = 0.92;
    } else if (aMode > 1.5) {
      stretchX = 1.32;
      stretchY = 1.05;
    }

    vec3 worldVertex = aWorldPos
      + uCameraRight * (aligned.x * aSize * stretchX)
      + uCameraUp * (aligned.y * aSize * stretchY);

    vFragWorldPos = worldVertex;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldVertex, 1.0);
  }
`;

const SPRAY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uLightning;
  uniform vec3 uLightningDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec3 uCameraPos;
  uniform vec3 uDeckLights[4];

  varying vec2 vUv;
  varying float vLifeRatio;
  varying float vMode;
  varying float vSeed;
  varying vec3 vFragWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 37.9);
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

  float fbmSpray(vec2 p) {
    float sum = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      sum += amp * noise2(p);
      p = p * 2.13 + vec2(4.7, -3.1);
      amp *= 0.48;
    }
    return sum;
  }

  // Organic wind-sheared spray wisps & pinpoint glistening aerosol mist
  float sprayFilaments(vec2 uv, float seedVal, float lifeVal) {
    vec2 warp = vec2(
      fbmSpray(uv * 2.2 + vec2(seedVal * 9.3, lifeVal * 1.4)),
      fbmSpray(uv * 2.6 - vec2(seedVal * 6.7, lifeVal * 1.8))
    );
    float sheet = fbmSpray(uv * vec2(3.8, 2.2) + warp * 1.35 + vec2(seedVal * 14.1, -lifeVal * 1.2));
    float fineGrain = noise2(uv * 11.5 + warp * 3.0 + seedVal * 27.0);
    float glints = pow(fineGrain, 4.2) * 0.85;
    return clamp(smoothstep(0.32, 0.82, sheet) * 0.82 + glints, 0.0, 1.0);
  }

  void main() {
    vec2 centered = vUv * 2.0 - 1.0;
    float radial = length(centered);
    if (radial > 1.0) discard;

    vec3 moonDir = normalize(vec3(-0.35, 0.65, -0.65));
    vec3 V = normalize(uCameraPos - vFragWorldPos);

    vec3 shade = vec3(0.76, 0.83, 0.88);
    float alpha = 0.0;
    float specBoost = 0.0;

    if (vMode < 0.5) {
      // Layer 0: Foaming sea-water splash sheet with torn liquid edges
      float filaments = sprayFilaments(vUv, vSeed, vLifeRatio);
      float edgeWarp = (fbmSpray(vUv * 3.4 + vSeed * 11.7) - 0.5) * 0.48;
      float radialSoft = pow(clamp(1.0 - radial + edgeWarp, 0.0, 1.0), 1.45);
      float mask = radialSoft * smoothstep(0.18, 0.76, filaments + 0.16);
      if (mask < 0.025) discard;

      float nz = sqrt(max(0.05, 1.0 - dot(centered, centered)));
      vec3 localN = normalize(vec3(centered.x * 0.65, centered.y * 0.45 + 0.35, nz));
      float wrapMoon = clamp(dot(localN, moonDir) * 0.50 + 0.50, 0.0, 1.0);
      float backScatter = pow(max(dot(V, -moonDir), 0.0), 3.0) * 0.25;

      vec3 slateWater = vec3(0.17, 0.27, 0.32);
      vec3 aeratedFoam = vec3(0.79, 0.86, 0.90);
      float foamBlend = smoothstep(0.28, 0.78, filaments * 0.85 + vLifeRatio * 0.32);
      shade = mix(slateWater, aeratedFoam, foamBlend) * (0.64 + 0.38 * wrapMoon + backScatter);
      specBoost = pow(max(dot(localN, normalize(moonDir + V)), 0.0), 26.0) * 0.38;
      alpha = mask * smoothstep(0.0, 0.08, vLifeRatio) * pow(1.0 - vLifeRatio, 0.72) * 0.44;
    } else if (vMode < 1.5) {
      // Layer 1: Natural fine ocean spray mist & irregular water droplets (zero polka-dot look)
      float aerosol = sprayFilaments(vUv * 1.35, vSeed + 0.37, vLifeRatio);
      float edgeWarp = (fbmSpray(vUv * 4.1 - vSeed * 8.3) - 0.5) * 0.55;
      float softEnv = pow(clamp(1.0 - radial + edgeWarp, 0.0, 1.0), 1.65);
      float mask = softEnv * smoothstep(0.20, 0.82, aerosol + 0.14);
      if (mask < 0.02) discard;

      vec3 dropN = normalize(vec3(centered.x * 0.55, centered.y * 0.45 + 0.42, 0.75));
      float wrapMoon = clamp(dot(dropN, moonDir) * 0.45 + 0.55, 0.0, 1.0);
      shade = mix(vec3(0.60, 0.70, 0.76), vec3(0.89, 0.94, 0.97), wrapMoon * 0.65 + aerosol * 0.35);
      specBoost = pow(max(dot(dropN, normalize(moonDir + V)), 0.0), 32.0) * 0.52;
      alpha = mask * smoothstep(0.0, 0.06, vLifeRatio) * pow(1.0 - vLifeRatio, 0.85) * 0.46;
    } else if (vMode < 2.5) {
      // Layer 2: Diesel Funnel Exhaust Smoke
      float turb = fbmSpray(vUv * 2.5 + vec2(vSeed * 13.7, uTime * 0.4 + vSeed * 6.3));
      float mask = smoothstep(1.0, 0.08, radial + (turb - 0.5) * 0.48);
      if (mask < 0.02) discard;
      shade = mix(vec3(0.06, 0.08, 0.10), vec3(0.16, 0.19, 0.23), turb * 0.5);
      alpha = mask * sin(vLifeRatio * 3.14159265) * 0.36;
    } else {
      // Layer 3: Wind-Torn Sea-Mist & Spindrift Aerosol Veil
      float mistNoise = fbmSpray(vUv * 2.6 + vec2(vSeed * 9.7, uTime * 0.42 + vSeed * 4.1));
      float softDisc = pow(clamp(1.0 - radial + (mistNoise - 0.5) * 0.45, 0.0, 1.0), 1.8);
      if (softDisc < 0.015) discard;
      shade = mix(vec3(0.58, 0.68, 0.74), vec3(0.84, 0.90, 0.94), mistNoise * 0.65);
      alpha = softDisc * smoothstep(0.0, 0.14, vLifeRatio) * pow(1.0 - vLifeRatio, 1.15) * 0.21;
    }

    // Gentle sodium deck-light rim kiss without orange/brown blowout on white foam
    vec3 shipRim = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec3 toLight = uDeckLights[i] - vFragWorldPos;
      float d = length(toLight);
      if (d < 140.0) {
        float atten = 1.0 / (1.0 + 0.0028 * d * d);
        shipRim += vec3(0.95, 0.78, 0.54) * atten * (0.28 + specBoost * 0.45);
      }
    }
    shipRim = min(vec3(0.18, 0.14, 0.10), shipRim);
    vec3 boltGlow = vec3(0.52, 0.68, 0.92) * uLightning * (0.65 + specBoost * 0.6);

    vec3 color = shade + vec3(0.58, 0.72, 0.84) * specBoost + shipRim + boltGlow;

    float viewDist = length(uCameraPos - vFragWorldPos);
    float fogFactor = 1.0 - exp(-pow(viewDist * uFogDensity, 2.0));
    vec3 fogTint = uFogColor + vec3(0.28, 0.36, 0.45) * uLightning;
    color = mix(color, fogTint, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.65));
  }
`;

export class WaveParticles25D {
  constructor(scene, maxCount = 5600) {
    this.maxCount = maxCount;
    this.dynamicCursor = 0;

    this.posArr = new Float32Array(maxCount * 3);
    this.velArr = new Float32Array(maxCount * 3);
    this.sizeArr = new Float32Array(maxCount);
    this.angleArr = new Float32Array(maxCount);
    this.angVelArr = new Float32Array(maxCount);
    this.lifeArr = new Float32Array(maxCount);
    this.maxLifeArr = new Float32Array(maxCount);
    this.lifeRatioArr = new Float32Array(maxCount);
    this.modeArr = new Float32Array(maxCount);
    this.seedArr = new Float32Array(maxCount);

    for (let i = 0; i < maxCount; i++) {
      this.posArr[i * 3 + 1] = -999;
      this.lifeArr[i] = 0;
      this.maxLifeArr[i] = 1;
    }

    const unitQuad = new THREE.PlaneGeometry(1, 1);
    const instGeom = new THREE.InstancedBufferGeometry();
    instGeom.index = unitQuad.index;
    instGeom.attributes.position = unitQuad.attributes.position;
    instGeom.attributes.uv = unitQuad.attributes.uv;
    instGeom.instanceCount = maxCount;

    this.attrPos = new THREE.InstancedBufferAttribute(this.posArr, 3);
    this.attrVel = new THREE.InstancedBufferAttribute(this.velArr, 3);
    this.attrSize = new THREE.InstancedBufferAttribute(this.sizeArr, 1);
    this.attrAngle = new THREE.InstancedBufferAttribute(this.angleArr, 1);
    this.attrLifeRatio = new THREE.InstancedBufferAttribute(this.lifeRatioArr, 1);
    this.attrMode = new THREE.InstancedBufferAttribute(this.modeArr, 1);
    this.attrSeed = new THREE.InstancedBufferAttribute(this.seedArr, 1);

    instGeom.setAttribute('aWorldPos', this.attrPos);
    instGeom.setAttribute('aVel', this.attrVel);
    instGeom.setAttribute('aSize', this.attrSize);
    instGeom.setAttribute('aAngle', this.attrAngle);
    instGeom.setAttribute('aLifeRatio', this.attrLifeRatio);
    instGeom.setAttribute('aMode', this.attrMode);
    instGeom.setAttribute('aSeed', this.attrSeed);

    this.uniforms = {
      uTime: { value: 0 },
      uLightning: { value: 0 },
      uLightningDir: { value: new THREE.Vector3(0.4, 0.7, -0.6).normalize() },
      uFogColor: { value: new THREE.Color(0x16222a) },
      uFogDensity: { value: 0.00095 },
      uCameraPos: { value: new THREE.Vector3() },
      uCameraRight: { value: new THREE.Vector3(1, 0, 0) },
      uCameraUp: { value: new THREE.Vector3(0, 1, 0) },
      uDeckLights: {
        value: [
          new THREE.Vector3(0, 32, 240),
          new THREE.Vector3(0, 32, 80),
          new THREE.Vector3(0, 32, -80),
          new THREE.Vector3(0, 32, -240),
        ],
      },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: SPRAY_VERTEX_SHADER,
      fragmentShader: SPRAY_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
    });

    this.billboardCloud = new THREE.Mesh(instGeom, mat);
    this.billboardCloud.frustumCulled = false;
    scene.add(this.billboardCloud);

    this._invHullMat = new THREE.Matrix4();
    this._sampleLocal = new THREE.Vector3();
    this._sampleWorld = new THREE.Vector3();
  }

  spawnDynamicSprite(wx, wy, wz, vx, vy, vz, size, life, mode = 1.0) {
    const slot = this.dynamicCursor;
    this.dynamicCursor = (this.dynamicCursor + 1) % this.maxCount;

    const i3 = slot * 3;
    this.posArr[i3] = wx;
    this.posArr[i3 + 1] = wy;
    this.posArr[i3 + 2] = wz;
    this.velArr[i3] = vx;
    this.velArr[i3 + 1] = vy;
    this.velArr[i3 + 2] = vz;
    this.sizeArr[slot] = size;
    this.angleArr[slot] = Math.random() * Math.PI * 2;
    this.angVelArr[slot] = (Math.random() - 0.5) * 1.1;
    this.lifeArr[slot] = life;
    this.maxLifeArr[slot] = life;
    this.lifeRatioArr[slot] = 0.01;
    this.modeArr[slot] = mode;
    this.seedArr[slot] = Math.random();
  }

  spawnLayeredOceanSplash(wx, wy, wz, dirX, dirZ, intensity = 1.0, bowZone = false) {
    const jetCount = bowZone ? 7 : 4;
    const sprayCount = bowZone ? 12 : 8;
    const mistCount = bowZone ? 5 : 3;

    // Layer 0: Foaming sea-water splash curtains
    for (let i = 0; i < jetCount; i++) {
      const spread = (Math.random() - 0.5) * 4.2;
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 3.5,
        wy + 0.5,
        wz + (Math.random() - 0.5) * 4.8,
        dirX * (4.5 + Math.random() * 5.2) + spread,
        (8.5 + Math.random() * 10.5) * intensity,
        dirZ * (4.0 + Math.random() * 4.8) + (Math.random() - 0.5) * 3.8,
        (2.3 + Math.random() * 2.1) * Math.min(1.4, 0.8 + intensity * 0.35),
        0.65 + Math.random() * 0.45,
        0.0
      );
    }

    // Layer 1: Velocity-aligned wind-torn spray streaks
    for (let i = 0; i < sprayCount; i++) {
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 4.5,
        wy + 1.0 + Math.random() * 2.0,
        wz + (Math.random() - 0.5) * 5.5,
        dirX * (6.2 + Math.random() * 7.8) + (Math.random() - 0.5) * 6.5,
        (10.0 + Math.random() * 13.0) * intensity,
        dirZ * (5.8 + Math.random() * 7.0) + (Math.random() - 0.5) * 6.2,
        (1.8 + Math.random() * 2.1) * Math.min(1.35, 0.8 + intensity * 0.3),
        0.82 + Math.random() * 0.65,
        1.0
      );
    }

    // Layer 3: Wind-borne sea-mist veil
    for (let i = 0; i < mistCount; i++) {
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 5.5,
        wy + 2.8 + Math.random() * 4.0,
        wz + (Math.random() - 0.5) * 6.5,
        dirX * 3.5 + 8.5 + (Math.random() - 0.5) * 4.0,
        (4.0 + Math.random() * 5.5) * intensity,
        dirZ * 3.5 + 3.2 + (Math.random() - 0.5) * 4.0,
        (4.2 + Math.random() * 3.4) * Math.min(1.35, 0.8 + intensity * 0.32),
        1.15 + Math.random() * 0.85,
        3.0
      );
    }
  }

  spawnSplashPlume(wx, wy, wz, scale = 1.0, count = 28) {
    const jets = Math.max(4, Math.round(count * 0.30));
    const sprays = Math.max(6, Math.round(count * 0.50));
    const mists = Math.max(3, Math.round(count * 0.20));

    for (let i = 0; i < jets; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (1.8 + Math.random() * 5.5) * scale;
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 2.4 * scale,
        wy + 0.4,
        wz + (Math.random() - 0.5) * 2.4 * scale,
        Math.cos(ang) * spd + 2.5,
        (9.0 + Math.random() * 11.5) * scale,
        Math.sin(ang) * spd + 1.5,
        (2.1 + Math.random() * 1.9) * scale,
        0.65 + Math.random() * 0.45,
        0.0
      );
    }

    for (let i = 0; i < sprays; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (3.5 + Math.random() * 9.5) * scale;
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 2.8 * scale,
        wy + 0.8,
        wz + (Math.random() - 0.5) * 2.8 * scale,
        Math.cos(ang) * spd + 4.5,
        (10.0 + Math.random() * 13.5) * scale,
        Math.sin(ang) * spd + 2.0,
        (1.8 + Math.random() * 1.9) * scale,
        0.78 + Math.random() * 0.65,
        1.0
      );
    }

    for (let i = 0; i < mists; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (2.0 + Math.random() * 5.5) * scale;
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 3.2 * scale,
        wy + 1.8,
        wz + (Math.random() - 0.5) * 3.2 * scale,
        Math.cos(ang) * spd + 6.5,
        (4.2 + Math.random() * 5.8) * scale,
        Math.sin(ang) * spd + 2.5,
        (3.6 + Math.random() * 2.8) * scale,
        1.05 + Math.random() * 0.75,
        3.0
      );
    }
  }

  spawnHullWaterlineChurn(vesselTransform, time, rogue) {
    for (let i = 0; i < 12; i++) {
      const bowPick = i < 3;
      const side = Math.random() < 0.5 ? -1 : 1;
      const lz = bowPick ? -378 + Math.random() * 52 : -320 + Math.random() * 660;
      let halfBeam = 35.4;
      if (lz > 328) {
        halfBeam = 35.4 * (1 - ((lz - 328) / 44) * 0.26);
      } else if (lz < -294) {
        halfBeam = 35.4 * Math.pow(Math.max(0.08, 1 - ((-294 - lz) / 94) * 0.94), 0.72);
      }

      this._sampleWorld.set(side * halfBeam, 3.2, lz).applyMatrix4(vesselTransform);
      const sea = evaluateOceanSurface(this._sampleWorld.x, this._sampleWorld.z, time, rogue);
      if (sea.y > this._sampleWorld.y - 4.0) {
        const modeChoice = Math.random() < 0.35 ? 0.0 : 1.0;
        this.spawnDynamicSprite(
          this._sampleWorld.x + side * 1.1,
          sea.y + 0.3,
          this._sampleWorld.z,
          side * (4.2 + Math.random() * 5.8) + sea.vx * 0.15,
          (5.2 + Math.random() * 7.2) * (bowPick ? 1.25 : 1.0),
          (bowPick ? 4.5 : 1.2) + Math.random() * 3.2,
          1.7 + Math.random() * 2.2,
          0.72 + Math.random() * 0.55,
          modeChoice
        );
      }
    }
  }

  spawnOceanWaveCrestSpray(cameraPos, time, rogue) {
    // Sample ocean waves around viewer outside the watertight 760m hull to emit breaking whitecap spindrift
    for (let s = 0; s < 24; s++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 42 + Math.random() * 320;
      const wx = cameraPos.x + Math.cos(ang) * dist;
      const wz = cameraPos.z + Math.sin(ang) * dist;

      this._sampleLocal.set(wx, 0, wz).applyMatrix4(this._invHullMat);
      if (
        this._sampleLocal.z > -392 &&
        this._sampleLocal.z < 378 &&
        Math.abs(this._sampleLocal.x) < 40
      ) {
        continue;
      }

      const sea = evaluateOceanSurface(wx, wz, time, rogue);
      const orbSpd = Math.hypot(sea.vx, sea.vz);
      if (sea.y > 3.8 && orbSpd > 3.8) {
        const intensity = Math.min(1.5, (sea.y - 3.0) * 0.18 + orbSpd * 0.05);
        this.spawnDynamicSprite(
          wx + (Math.random() - 0.5) * 3.0,
          sea.y + 0.35,
          wz + (Math.random() - 0.5) * 3.0,
          sea.vx * 0.45 + 10.5 + (Math.random() - 0.5) * 4.5,
          3.8 + Math.random() * 6.2 * intensity,
          sea.vz * 0.45 + 4.2 + (Math.random() - 0.5) * 4.0,
          2.1 + Math.random() * 2.6,
          0.85 + Math.random() * 0.65,
          Math.random() < 0.35 ? 3.0 : 1.0
        );
      }
    }
  }

  update(dt, time, camera, vesselGroup, rogue, lightningPower, lightningDir) {
    this.uniforms.uCameraRight.value.set(1, 0, 0).applyQuaternion(camera.quaternion);
    this.uniforms.uCameraUp.value.set(0, 1, 0).applyQuaternion(camera.quaternion);
    this.uniforms.uCameraPos.value.copy(camera.position);
    this.uniforms.uTime.value = time;
    this.uniforms.uLightning.value = lightningPower;
    if (lightningDir) {
      this.uniforms.uLightningDir.value.copy(lightningDir);
    }

    vesselGroup.updateMatrixWorld();
    this._invHullMat.copy(vesselGroup.matrixWorld).invert();
    const lightZ = [240, 80, -80, -240];
    for (let i = 0; i < 4; i++) {
      this.uniforms.uDeckLights.value[i].set(0, 32, lightZ[i]).applyMatrix4(vesselGroup.matrixWorld);
    }

    const gustX = 18.0 + Math.sin(time * 0.52) * 6.0;
    const gustZ = 7.5 + Math.cos(time * 0.38) * 4.5;

    this.spawnHullWaterlineChurn(vesselGroup.matrixWorld, time, rogue);
    this.spawnOceanWaveCrestSpray(camera.position, time, rogue);

    for (let i = 0; i < this.maxCount; i++) {
      const life = this.lifeArr[i];
      if (life <= 0) continue;

      const nextLife = life - dt;
      this.lifeArr[i] = nextLife;
      const i3 = i * 3;
      if (nextLife <= 0) {
        this.posArr[i3 + 1] = -999;
        continue;
      }

      const modeVal = this.modeArr[i];
      const sootSprite = modeVal > 1.5 && modeVal < 2.5;
      const mistSprite = modeVal >= 2.5;
      const waterCurtain = modeVal < 0.5;

      const windDrag = sootSprite ? 0.85 : mistSprite ? 0.76 : 0.34;
      const gravY = sootSprite ? 2.6 : mistSprite ? -3.8 : waterCurtain ? -21.0 : -17.5;

      this.velArr[i3] += (gustX * windDrag - this.velArr[i3]) * dt * 1.1;
      this.velArr[i3 + 2] += (gustZ * windDrag - this.velArr[i3 + 2]) * dt * 1.1;
      this.velArr[i3 + 1] += gravY * dt;

      this.posArr[i3] += this.velArr[i3] * dt;
      this.posArr[i3 + 1] += this.velArr[i3 + 1] * dt;
      this.posArr[i3 + 2] += this.velArr[i3 + 2] * dt;

      this.sizeArr[i] += dt * (sootSprite ? 3.8 : mistSprite ? 2.8 : 0.72);
      this.angleArr[i] += this.angVelArr[i] * dt;
      this.lifeRatioArr[i] = 1 - nextLife / this.maxLifeArr[i];
    }

    this.attrPos.needsUpdate = true;
    this.attrVel.needsUpdate = true;
    this.attrSize.needsUpdate = true;
    this.attrAngle.needsUpdate = true;
    this.attrLifeRatio.needsUpdate = true;
    this.attrMode.needsUpdate = true;
    this.attrSeed.needsUpdate = true;
  }
}
