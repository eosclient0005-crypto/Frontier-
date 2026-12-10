// WaveParticles25D.js — Multi-layered 2.5D ocean splash plumes (heavy water curtain jets,
// procedural Voronoi water-droplet showers, backlit spray mist veils, and funnel exhaust).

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

    // Layer 0: tall water curtain sheet | Layer 1: droplet shower | Layer 2: funnel smoke | Layer 3: fine mist veil
    float aspectX = aMode < 0.5 ? 0.78 : (aMode < 1.5 ? 0.90 : (aMode < 2.5 ? 1.40 : 1.25));
    float aspectY = aMode < 0.5 ? 1.72 : (aMode < 1.5 ? 1.38 : (aMode < 2.5 ? 1.05 : 1.08));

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

  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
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

  // Analytical 2D cellular bead field for crisp scattered water droplets
  float voronoiDroplets(vec2 uv) {
    vec2 g = floor(uv);
    vec2 f = fract(uv);
    float minD = 1.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 neighbor = vec2(float(i), float(j));
        vec2 rnd = hash22(g + neighbor);
        vec2 pt = neighbor + 0.18 + 0.64 * rnd - f;
        float d = length(pt);
        minD = min(minD, d);
      }
    }
    return minD;
  }

  void main() {
    vec2 centered = vUv * 2.0 - 1.0;
    float radial = length(centered);
    if (radial > 1.0) discard;

    vec3 moonDir = normalize(vec3(-0.35, 0.65, -0.65));
    vec3 V = normalize(uCameraPos - vFragWorldPos);

    vec3 shade = vec3(0.75);
    float alpha = 0.0;
    float specBoost = 0.0;

    if (vMode < 0.5) {
      // Layer 0: Heavy Sea-Water Curtain Jet with internal foam filaments
      vec2 jetUv = vec2(vUv.x * 5.2 + vSeed * 11.3, vUv.y * 2.0 - uTime * 0.8 + vSeed * 5.7);
      float streaks = fbmSpray(jetUv);
      float verticalBias = smoothstep(1.0, -0.5, centered.y);
      float shapeMask = smoothstep(0.98, 0.14, radial + (streaks - 0.5) * 0.62 - verticalBias * 0.15);
      if (shapeMask < 0.03) discard;

      float nz = sqrt(max(0.02, 1.0 - dot(centered, centered)));
      vec3 localN = normalize(vec3(centered.x * 0.8 + (streaks - 0.5) * 0.8, centered.y * 0.4 + 0.35, nz));
      float wrapMoon = clamp(dot(localN, moonDir) * 0.55 + 0.45, 0.0, 1.0);

      vec3 seaInterior = vec3(0.055, 0.22, 0.25);
      vec3 foamCrest = vec3(0.84, 0.91, 0.96);
      float foamMix = smoothstep(0.32, 0.78, streaks * 0.8 + (1.0 - shapeMask) * 0.35 + vLifeRatio * 0.3);
      shade = mix(seaInterior, foamCrest, foamMix) * (0.68 + 0.44 * wrapMoon);
      specBoost = pow(max(dot(localN, normalize(moonDir + V)), 0.0), 22.0) * 0.45;
      alpha = shapeMask * smoothstep(0.0, 0.07, vLifeRatio) * pow(1.0 - vLifeRatio, 0.65) * 0.76;
    } else if (vMode < 1.5) {
      // Layer 1: Voronoi Multi-Droplet Spray Beads catching bright specular glints
      vec2 beadUv = vUv * 4.5 + vec2(vSeed * 17.1, vSeed * 9.3 - vLifeRatio * 0.6);
      float d1 = voronoiDroplets(beadUv);
      float d2 = voronoiDroplets(beadUv * 1.65 + vec2(3.7, 7.2));
      float beads = max(smoothstep(0.24, 0.08, d1), smoothstep(0.21, 0.06, d2) * 0.85);
      float envelope = smoothstep(0.98, 0.22, radial);
      float beadMask = beads * envelope;
      if (beadMask < 0.04) discard;

      vec3 dropN = normalize(vec3(centered.x * 0.7, centered.y * 0.5 + 0.4, 0.75));
      float wrapMoon = clamp(dot(dropN, moonDir) * 0.5 + 0.5, 0.0, 1.0);
      shade = mix(vec3(0.55, 0.72, 0.78), vec3(0.94, 0.97, 1.0), wrapMoon * 0.7 + beads * 0.3);
      specBoost = pow(max(dot(dropN, normalize(moonDir + V)), 0.0), 28.0) * 0.85;
      alpha = beadMask * smoothstep(0.0, 0.05, vLifeRatio) * pow(1.0 - vLifeRatio, 0.75) * 0.82;
    } else if (vMode < 2.5) {
      // Layer 2: Diesel Funnel Exhaust Smoke
      float turb = fbmSpray(vUv * 2.5 + vec2(vSeed * 13.7, uTime * 0.4 + vSeed * 6.3));
      float mask = smoothstep(1.0, 0.08, radial + (turb - 0.5) * 0.48);
      if (mask < 0.02) discard;
      shade = mix(vec3(0.06, 0.08, 0.10), vec3(0.16, 0.20, 0.24), turb * 0.5);
      alpha = mask * sin(vLifeRatio * 3.14159265) * 0.40;
    } else {
      // Layer 3: Backlit Wind-Torn Sea-Mist & Spray Veil
      float mistNoise = fbmSpray(vUv * 2.8 + vec2(vSeed * 9.7, uTime * 0.5 + vSeed * 4.1));
      float mistMask = smoothstep(1.0, 0.05, radial + (mistNoise - 0.5) * 0.55);
      if (mistMask < 0.02) discard;
      float mistCenter = smoothstep(0.75, 0.05, radial);
      shade = mix(vec3(0.48, 0.62, 0.69), vec3(0.86, 0.93, 0.97), mistCenter * 0.65);
      alpha = mistMask * smoothstep(0.0, 0.12, vLifeRatio) * pow(1.0 - vLifeRatio, 1.1) * 0.30 * (0.5 + 0.5 * mistNoise);
    }

    vec3 shipGlow = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec3 toLight = uDeckLights[i] - vFragWorldPos;
      float d = length(toLight);
      if (d < 130.0) {
        float atten = 1.0 / (1.0 + 0.0024 * d * d);
        shipGlow += vec3(1.0, 0.74, 0.38) * atten * (0.75 + specBoost * 1.4);
      }
    }
    vec3 boltGlow = vec3(0.65, 0.80, 1.0) * uLightning * (0.95 + specBoost);

    vec3 color = shade + vec3(0.65, 0.80, 0.92) * specBoost + shipGlow + boltGlow;

    float viewDist = length(uCameraPos - vFragWorldPos);
    float fogFactor = 1.0 - exp(-pow(viewDist * uFogDensity, 2.0));
    vec3 fogTint = uFogColor + vec3(0.28, 0.36, 0.45) * uLightning;
    color = mix(color, fogTint, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.86));
  }
`;

export class WaveParticles25D {
  constructor(scene, maxCount = 2600) {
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

  spawnLayeredOceanSplash(wx, wy, wz, dirX, dirZ, intensity = 1.0, bowZone = false) {
    const jetCount = bowZone ? 6 : 4;
    const beadCount = bowZone ? 9 : 6;
    const mistCount = bowZone ? 4 : 3;

    // Layer 0: Heavy vertical water-curtain jets erupting off hull / bow flare
    for (let i = 0; i < jetCount; i++) {
      const spread = (Math.random() - 0.5) * 3.8;
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 3.2,
        wy + 0.5,
        wz + (Math.random() - 0.5) * 4.5,
        dirX * (4.0 + Math.random() * 5.0) + spread,
        (9.5 + Math.random() * 11.5) * intensity,
        dirZ * (4.0 + Math.random() * 5.0) + (Math.random() - 0.5) * 3.5,
        (2.4 + Math.random() * 2.2) * Math.min(1.45, 0.8 + intensity * 0.4),
        0.65 + Math.random() * 0.45,
        0.0
      );
    }

    // Layer 1: High-velocity Voronoi droplet showers breaking into glistening water beads
    for (let i = 0; i < beadCount; i++) {
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 4.0,
        wy + 1.2 + Math.random() * 2.0,
        wz + (Math.random() - 0.5) * 5.0,
        dirX * (6.5 + Math.random() * 7.5) + (Math.random() - 0.5) * 6.0,
        (11.0 + Math.random() * 14.0) * intensity,
        dirZ * (6.0 + Math.random() * 7.0) + (Math.random() - 0.5) * 6.0,
        (2.2 + Math.random() * 2.4) * Math.min(1.4, 0.8 + intensity * 0.35),
        0.80 + Math.random() * 0.65,
        1.0
      );
    }

    // Layer 3: Wind-driven translucent sea-spray mist veil
    for (let i = 0; i < mistCount; i++) {
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 5.0,
        wy + 3.0 + Math.random() * 4.5,
        wz + (Math.random() - 0.5) * 6.0,
        dirX * 3.5 + 7.5 + (Math.random() - 0.5) * 4.0,
        (4.5 + Math.random() * 6.5) * intensity,
        dirZ * 3.5 + 3.0 + (Math.random() - 0.5) * 4.0,
        (3.8 + Math.random() * 3.2) * Math.min(1.4, 0.8 + intensity * 0.35),
        1.10 + Math.random() * 0.85,
        3.0
      );
    }
  }

  spawnSplashPlume(wx, wy, wz, scale = 1.0, count = 24) {
    const jets = Math.max(4, Math.round(count * 0.32));
    const beads = Math.max(6, Math.round(count * 0.48));
    const mists = Math.max(3, Math.round(count * 0.20));

    for (let i = 0; i < jets; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (1.8 + Math.random() * 5.5) * scale;
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 2.4 * scale,
        wy + 0.4,
        wz + (Math.random() - 0.5) * 2.4 * scale,
        Math.cos(ang) * spd + 2.5,
        (9.5 + Math.random() * 12.0) * scale,
        Math.sin(ang) * spd + 1.5,
        (2.2 + Math.random() * 2.0) * scale,
        0.65 + Math.random() * 0.45,
        0.0
      );
    }

    for (let i = 0; i < beads; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (3.5 + Math.random() * 9.5) * scale;
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 2.6 * scale,
        wy + 0.8,
        wz + (Math.random() - 0.5) * 2.6 * scale,
        Math.cos(ang) * spd + 4.5,
        (10.5 + Math.random() * 14.5) * scale,
        Math.sin(ang) * spd + 2.0,
        (2.0 + Math.random() * 2.1) * scale,
        0.75 + Math.random() * 0.65,
        1.0
      );
    }

    for (let i = 0; i < mists; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (2.0 + Math.random() * 5.5) * scale;
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 3.0 * scale,
        wy + 1.8,
        wz + (Math.random() - 0.5) * 3.0 * scale,
        Math.cos(ang) * spd + 6.5,
        (4.5 + Math.random() * 6.0) * scale,
        Math.sin(ang) * spd + 2.5,
        (3.4 + Math.random() * 2.6) * scale,
        1.05 + Math.random() * 0.75,
        3.0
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
      if (seaY > pt.y + 1.2 && seaY < 15.0) {
        this.spawnDynamicSprite(
          pt.x + side * 1.2,
          seaY + 0.4,
          pt.z,
          side * (4.0 + Math.random() * 5.2),
          5.5 + Math.random() * 7.0,
          1.5 + Math.random() * 3.0,
          1.8 + Math.random() * 2.0,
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

      const modeVal = this.modeArr[i];
      const sootSprite = modeVal > 1.5 && modeVal < 2.5;
      const mistSprite = modeVal >= 2.5;
      const waterCurtain = modeVal < 0.5;

      const windDrag = sootSprite ? 0.85 : mistSprite ? 0.72 : 0.32;
      const gravY = sootSprite ? 2.6 : mistSprite ? -4.8 : waterCurtain ? -22.5 : -18.5;

      this.velArr[i3] += (gustX * windDrag - this.velArr[i3]) * dt * 1.1;
      this.velArr[i3 + 2] += (gustZ * windDrag - this.velArr[i3 + 2]) * dt * 1.1;
      this.velArr[i3 + 1] += gravY * dt;

      this.posArr[i3] += this.velArr[i3] * dt;
      this.posArr[i3 + 1] += this.velArr[i3 + 1] * dt;
      this.posArr[i3 + 2] += this.velArr[i3 + 2] * dt;

      this.sizeArr[i] += dt * (sootSprite ? 3.8 : mistSprite ? 2.4 : 0.65);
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
