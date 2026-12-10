// WaveParticles25D.js — Crisp volumetric sea-spray droplets, bow-slam aerosol mist,
// overboard splash plumes, and diesel funnel smoke billboards with storm lighting.

import * as THREE from 'three';
import { evaluateOceanHeight } from './OceanShader.js';

const SPRAY_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aWorldPos;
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
    float c = cos(aAngle);
    float s = sin(aAngle);
    vec2 rotated = vec2(
      localQuad.x * c - localQuad.y * s,
      localQuad.x * s + localQuad.y * c
    );

    // Mode 1: fine spray droplet & aerosol mist | Mode 2: funnel diesel exhaust
    float aspectX = aMode < 1.5 ? 0.92 : 1.45;
    float aspectY = aMode < 1.5 ? 1.32 : 1.05;

    vec3 worldVertex = aWorldPos
      + uCameraRight * (rotated.x * aSize * aspectX)
      + uCameraUp * (rotated.y * aSize * aspectY);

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
    for (int i = 0; i < 3; i++) {
      sum += amp * noise2(p);
      p = p * 2.15 + vec2(4.7, -3.1);
      amp *= 0.48;
    }
    return sum;
  }

  void main() {
    vec2 centered = vUv * 2.0 - 1.0;
    float radial = length(centered);
    if (radial > 1.0) discard;

    vec2 driftUv = vUv * 2.8 + vec2(vSeed * 13.7, uTime * 0.55 + vSeed * 6.3);
    float turb = fbmSpray(driftUv);

    float softMask = smoothstep(1.0, 0.08, radial + (turb - 0.48) * 0.48);
    if (softMask < 0.02) discard;

    float nz = sqrt(max(0.02, 1.0 - dot(centered, centered)));
    vec3 localN = normalize(vec3(centered.x + (turb - 0.5) * 0.6, centered.y + 0.3, nz));

    vec3 moonDir = normalize(vec3(-0.35, 0.65, -0.65));
    float wrapMoon = clamp(dot(localN, moonDir) * 0.55 + 0.45, 0.0, 1.0);

    vec3 shade;
    float lifeFade;
    if (vMode < 1.5) {
      // Fine aerated sea spray mist & droplets
      float mistCenter = smoothstep(0.65, 0.05, radial);
      shade = mix(vec3(0.45, 0.58, 0.64), vec3(0.84, 0.91, 0.96), clamp(wrapMoon * 0.6 + mistCenter * 0.4, 0.0, 1.0));
      lifeFade = pow(1.0 - vLifeRatio, 0.85) * smoothstep(0.0, 0.08, vLifeRatio) * 0.46;
    } else {
      // Funnel diesel soot clouds
      shade = mix(vec3(0.06, 0.08, 0.10), vec3(0.16, 0.20, 0.24), wrapMoon * 0.5);
      lifeFade = sin(vLifeRatio * 3.14159265) * 0.42;
    }

    vec3 shipGlow = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec3 toLight = uDeckLights[i] - vFragWorldPos;
      float d = length(toLight);
      if (d < 120.0) {
        float atten = 1.0 / (1.0 + 0.0028 * d * d);
        shipGlow += vec3(1.0, 0.72, 0.36) * atten * 0.85;
      }
    }
    vec3 boltGlow = vec3(0.62, 0.78, 0.98) * uLightning * 0.95;

    vec3 color = shade * (0.62 + 0.48 * wrapMoon) + shipGlow + boltGlow;

    float viewDist = length(uCameraPos - vFragWorldPos);
    float fogFactor = 1.0 - exp(-pow(viewDist * uFogDensity, 2.0));
    vec3 fogTint = uFogColor + vec3(0.28, 0.36, 0.45) * uLightning;
    color = mix(color, fogTint, clamp(fogFactor, 0.0, 1.0));

    float alpha = softMask * lifeFade * (0.45 + 0.55 * turb);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.62));
  }
`;

export class WaveParticles25D {
  constructor(scene, maxCount = 1800) {
    this.maxCount = maxCount;
    this.dynamicStart = 0;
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
    this.attrSize = new THREE.InstancedBufferAttribute(this.sizeArr, 1);
    this.attrAngle = new THREE.InstancedBufferAttribute(this.angleArr, 1);
    this.attrLifeRatio = new THREE.InstancedBufferAttribute(this.lifeRatioArr, 1);
    this.attrMode = new THREE.InstancedBufferAttribute(this.modeArr, 1);
    this.attrSeed = new THREE.InstancedBufferAttribute(this.seedArr, 1);

    instGeom.setAttribute('aWorldPos', this.attrPos);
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
          new THREE.Vector3(0, 32, 110),
          new THREE.Vector3(0, 32, 30),
          new THREE.Vector3(0, 32, -55),
          new THREE.Vector3(0, 32, -140),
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
    this.angVelArr[slot] = (Math.random() - 0.5) * 1.4;
    this.lifeArr[slot] = life;
    this.maxLifeArr[slot] = life;
    this.lifeRatioArr[slot] = 0.01;
    this.modeArr[slot] = mode;
    this.seedArr[slot] = Math.random();
  }

  spawnSplashPlume(wx, wy, wz, scale = 1.0, count = 24) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (2.5 + Math.random() * 8.5) * scale;
      const vy = (7.0 + Math.random() * 14.0) * scale;
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 2.4 * scale,
        wy + 0.4,
        wz + (Math.random() - 0.5) * 2.4 * scale,
        Math.cos(ang) * spd + 5.0,
        vy,
        Math.sin(ang) * spd + 2.0,
        (1.2 + Math.random() * 1.9) * scale,
        0.7 + Math.random() * 0.65,
        1.0
      );
    }
  }

  spawnHullWaterlineChurn(vesselTransform, time, rogue) {
    const pt = new THREE.Vector3();
    for (let i = 0; i < 4; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const lz = -195 + Math.random() * 340;
      const taper = lz < -126 ? Math.max(0.18, 1 - ((-126 - lz) / 90) * 0.85) : 1;
      pt.set(side * 35.8 * taper, 3.0, lz).applyMatrix4(vesselTransform);
      const seaY = evaluateOceanHeight(pt.x, pt.z, time, rogue);
      if (seaY > pt.y + 1.5 && seaY < 13.8) {
        this.spawnDynamicSprite(
          pt.x + side * 1.4,
          seaY + 0.4,
          pt.z,
          side * (4.2 + Math.random() * 5.2),
          4.2 + Math.random() * 5.8,
          1.5 + Math.random() * 3.0,
          1.6 + Math.random() * 2.0,
          0.70 + Math.random() * 0.50,
          1.0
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
    const lightZ = [110, 30, -55, -140];
    for (let i = 0; i < 4; i++) {
      this.uniforms.uDeckLights.value[i].set(0, 32, lightZ[i]).applyMatrix4(vesselGroup.matrixWorld);
    }

    const gustX = 18.0 + Math.sin(time * 0.52) * 6.0;
    const gustZ = 7.5 + Math.cos(time * 0.38) * 4.5;

    this.spawnHullWaterlineChurn(vesselGroup.matrixWorld, time, rogue);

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

      const sootSprite = this.modeArr[i] > 1.5;
      this.velArr[i3] += (gustX * (sootSprite ? 0.85 : 0.45) - this.velArr[i3]) * dt * 1.1;
      this.velArr[i3 + 2] += (gustZ * (sootSprite ? 0.85 : 0.45) - this.velArr[i3 + 2]) * dt * 1.1;
      this.velArr[i3 + 1] += (sootSprite ? 2.6 : -17.5) * dt;

      this.posArr[i3] += this.velArr[i3] * dt;
      this.posArr[i3 + 1] += this.velArr[i3 + 1] * dt;
      this.posArr[i3 + 2] += this.velArr[i3 + 2] * dt;

      this.sizeArr[i] += dt * (sootSprite ? 3.8 : 0.85);
      this.angleArr[i] += this.angVelArr[i] * dt;
      this.lifeRatioArr[i] = 1 - nextLife / this.maxLifeArr[i];
    }

    this.attrPos.needsUpdate = true;
    this.attrSize.needsUpdate = true;
    this.attrAngle.needsUpdate = true;
    this.attrLifeRatio.needsUpdate = true;
    this.attrMode.needsUpdate = true;
    this.attrSeed.needsUpdate = true;
  }
}
