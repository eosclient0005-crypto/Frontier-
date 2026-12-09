// WaveParticles25D.js — GPU-instanced 2.5D volumetric-shaded wave-crest, breaking-surf,
// rogue-spray, and storm-mist billboard cards with 3D normal perturbation and dynamic lighting.

import * as THREE from 'three';
import { STORM_WAVES, evaluateOceanHeight } from './OceanShader.js';

const WAVE_25D_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aWorldPos;
  attribute float aSize;
  attribute float aAngle;
  attribute float aLifeRatio;
  attribute float aMode;
  attribute float aSeed;

  uniform vec3 uCameraRight;
  uniform vec3 uCameraUp;
  uniform float uTime;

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

    // Centered quad coordinates [-0.5, 0.5]
    vec2 localQuad = position.xy;
    float c = cos(aAngle);
    float s = sin(aAngle);
    vec2 rotated = vec2(
      localQuad.x * c - localQuad.y * s,
      localQuad.x * s + localQuad.y * c
    );

    // Wave crest cards stretch wider horizontally than vertically for curling wave-lip volume
    float aspectX = aMode < 0.5 ? 1.85 : (aMode < 1.5 ? 1.15 : 1.45);
    float aspectY = aMode < 0.5 ? 0.72 : (aMode < 1.5 ? 1.12 : 1.05);

    vec3 worldVertex = aWorldPos
      + uCameraRight * (rotated.x * aSize * aspectX)
      + uCameraUp * (rotated.y * aSize * aspectY);

    vFragWorldPos = worldVertex;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldVertex, 1.0);
  }
`;

const WAVE_25D_FRAGMENT_SHADER = /* glsl */ `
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

  float fbmBillboard(vec2 p) {
    float sum = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      sum += amp * noise2(p);
      p = p * 2.12 + vec2(4.7, -3.1);
      amp *= 0.48;
    }
    return sum;
  }

  void main() {
    vec2 centered = vUv * 2.0 - 1.0;
    float radial = length(centered);
    if (radial > 1.0) discard;

    // Animated turbulent foam & shredded spray silhouette inside the 2.5D sprite
    vec2 driftUv = vUv * (vMode < 0.5 ? 3.2 : 2.6) + vec2(vSeed * 11.3, uTime * 0.42 + vSeed * 5.7);
    float turb = fbmBillboard(driftUv);
    float fineSpray = fbmBillboard(driftUv * 2.4 - vec2(uTime * 0.7, 0.0));

    float domeMask = smoothstep(1.0, 0.12, radial + (turb - 0.5) * 0.58);
    if (domeMask < 0.03) discard;

    // Reconstruct 2.5D curved hemispherical surface normal perturbed by wave foam turbulence
    float nz = sqrt(max(0.02, 1.0 - dot(centered, centered)));
    vec3 localN = normalize(vec3(
      centered.x + (turb - 0.5) * 0.85,
      centered.y + 0.35 + (fineSpray - 0.5) * 0.75,
      nz
    ));

    // Directional lighting (storm moonlight + overhead sky scatter + lightning)
    vec3 moonDir = normalize(vec3(-0.35, 0.65, -0.65));
    float wrapMoon = clamp(dot(localN, moonDir) * 0.6 + 0.45, 0.0, 1.0);
    float topRim = smoothstep(0.15, 0.95, localN.y);

    vec3 bodyShade;
    vec3 litShade;
    float lifeFade;

    if (vMode < 0.5) {
      // Mode 0: Ocean crest breaking curl (deep jade-teal body + bright aerated whitecap lip)
      bodyShade = vec3(0.05, 0.19, 0.21);
      litShade = vec3(0.74, 0.84, 0.88);
      float whitecap = smoothstep(0.38, 0.82, turb * 0.7 + topRim * 0.52);
      bodyShade = mix(bodyShade, litShade, whitecap);
      lifeFade = sin(vLifeRatio * 3.14159265) * 0.78;
    } else if (vMode < 1.5) {
      // Mode 1: Crashing wave splash & deck surge spray (thick aerated sea foam)
      bodyShade = vec3(0.14, 0.30, 0.34);
      litShade = vec3(0.84, 0.91, 0.95);
      bodyShade = mix(bodyShade, litShade, clamp(wrapMoon * 0.65 + fineSpray * 0.45, 0.0, 1.0));
      lifeFade = pow(1.0 - vLifeRatio, 0.72) * smoothstep(0.0, 0.12, vLifeRatio) * 0.86;
    } else {
      // Mode 2: Diesel funnel soot & storm mist clouds
      bodyShade = vec3(0.06, 0.08, 0.10);
      litShade = vec3(0.18, 0.22, 0.26);
      bodyShade = mix(bodyShade, litShade, wrapMoon * 0.55);
      lifeFade = sin(vLifeRatio * 3.14159265) * 0.64;
    }

    // Ship sodium floodlight illumination on nearby breaking spray & wave sprites
    vec3 shipLightAccum = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec3 toLight = uDeckLights[i] - vFragWorldPos;
      float d = length(toLight);
      if (d < 130.0) {
        float atten = 1.0 / (1.0 + 0.0028 * d * d);
        float diff = clamp(dot(localN, normalize(toLight)) * 0.5 + 0.5, 0.0, 1.0);
        shipLightAccum += vec3(1.0, 0.70, 0.34) * diff * atten * 1.1;
      }
    }

    // Lightning illumination pulse
    float boltWrap = clamp(dot(localN, normalize(uLightningDir)) * 0.5 + 0.5, 0.0, 1.0);
    vec3 boltGlow = vec3(0.58, 0.74, 0.96) * uLightning * boltWrap * 0.95;

    vec3 color = bodyShade * (0.58 + 0.55 * wrapMoon) + shipLightAccum + boltGlow;

    // Distance fog matching ocean and sky
    float viewDist = length(uCameraPos - vFragWorldPos);
    float fogFactor = 1.0 - exp(-pow(viewDist * uFogDensity, 2.0));
    vec3 fogTint = uFogColor + vec3(0.28, 0.36, 0.45) * uLightning;
    color = mix(color, fogTint, clamp(fogFactor, 0.0, 1.0));

    float alpha = domeMask * lifeFade * (0.55 + 0.45 * turb);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.92));
  }
`;

export class WaveParticles25D {
  constructor(scene, maxCount = 2400) {
    this.maxCount = maxCount;
    this.oceanSpriteCount = 860; // Reserved slots [0 .. 859] continuously track ocean wave crests!
    this.dynamicStart = this.oceanSpriteCount;
    this.dynamicCursor = this.dynamicStart;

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

    // Initialize ocean crest 2.5D wave sprites spread across the stormy sea around the 420m vessel
    for (let i = 0; i < this.oceanSpriteCount; i++) {
      this.respawnOceanWaveSprite(i, Math.random());
    }
    for (let i = this.dynamicStart; i < maxCount; i++) {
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
      vertexShader: WAVE_25D_VERTEX_SHADER,
      fragmentShader: WAVE_25D_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
    });

    this.billboardCloud = new THREE.Mesh(instGeom, mat);
    this.billboardCloud.frustumCulled = false;
    scene.add(this.billboardCloud);
  }

  respawnOceanWaveSprite(slot, phaseOffset = 0) {
    // Concentrate wave-crest 2.5D particles around the vessel & out to ~340m radius
    const ringBias = Math.pow(Math.random(), 0.75);
    const angle = Math.random() * Math.PI * 2;
    const rx = Math.cos(angle) * (36 + ringBias * 290);
    const rz = Math.sin(angle) * (42 + ringBias * 360);

    const i3 = slot * 3;
    this.posArr[i3] = rx;
    this.posArr[i3 + 1] = 0;
    this.posArr[i3 + 2] = rz;
    this.velArr[i3] = 5.0 + Math.random() * 6.0;
    this.velArr[i3 + 1] = 0;
    this.velArr[i3 + 2] = 2.0 + Math.random() * 4.0;
    this.sizeArr[slot] = 7.5 + Math.random() * 11.5;
    this.angleArr[slot] = (Math.random() - 0.5) * 0.45;
    this.angVelArr[slot] = (Math.random() - 0.5) * 0.25;
    const maxL = 1.6 + Math.random() * 2.2;
    this.maxLifeArr[slot] = maxL;
    this.lifeArr[slot] = maxL * (1 - phaseOffset);
    this.modeArr[slot] = 0.0;
    this.seedArr[slot] = Math.random();
  }

  spawnDynamicSprite(wx, wy, wz, vx, vy, vz, size, life, mode = 1.0) {
    const slot = this.dynamicCursor;
    this.dynamicCursor++;
    if (this.dynamicCursor >= this.maxCount) {
      this.dynamicCursor = this.dynamicStart;
    }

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

  spawnSplashPlume(wx, wy, wz, scale = 1.0, count = 26) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (2.5 + Math.random() * 9.5) * scale;
      const vy = (6.5 + Math.random() * 14.5) * scale;
      this.spawnDynamicSprite(
        wx + (Math.random() - 0.5) * 3.5 * scale,
        wy + 0.6,
        wz + (Math.random() - 0.5) * 3.5 * scale,
        Math.cos(ang) * spd + 5.5,
        vy,
        Math.sin(ang) * spd + 2.5,
        (3.4 + Math.random() * 4.5) * scale,
        0.9 + Math.random() * 0.85,
        1.0
      );
    }
  }

  spawnRogueDeckWall(vesselTransform, dirX, localZ, progress) {
    const edgeX = -dirX * (33.5 - progress * 26.0);
    const localPt = new THREE.Vector3();
    for (let i = 0; i < 16; i++) {
      const lz = localZ + (Math.random() - 0.5) * 62;
      localPt.set(edgeX + (Math.random() - 0.5) * 8.0, 15.0 + Math.random() * 4.8, lz);
      localPt.applyMatrix4(vesselTransform);
      this.spawnDynamicSprite(
        localPt.x,
        localPt.y,
        localPt.z,
        dirX * (13.0 + Math.random() * 14.0),
        4.2 + Math.random() * 9.5,
        (Math.random() - 0.5) * 6.5,
        4.8 + Math.random() * 5.2,
        0.85 + Math.random() * 0.75,
        1.0
      );
    }
  }

  spawnHullWaterlineChurn(vesselTransform, time, rogue) {
    const pt = new THREE.Vector3();
    for (let i = 0; i < 6; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const lz = (Math.random() - 0.5) * 360;
      const taper = Math.abs(lz) > 130 ? 1 - Math.min(0.85, (Math.abs(lz) - 130) / 88) : 1;
      pt.set(side * 33.5 * taper, 1.5, lz).applyMatrix4(vesselTransform);
      const seaY = evaluateOceanHeight(pt.x, pt.z, time, rogue);
      if (seaY > -1.0) {
        this.spawnDynamicSprite(
          pt.x + side * 1.8,
          seaY + 0.8,
          pt.z,
          side * (4.0 + Math.random() * 5.0) + 4.0,
          3.0 + Math.random() * 5.5,
          2.0 + Math.random() * 3.0,
          4.5 + Math.random() * 5.0,
          0.95 + Math.random() * 0.65,
          1.0
        );
      }
    }
  }

  update(dt, time, camera, vesselGroup, rogue, lightningPower, lightningDir) {
    // Billboard basis vectors directly from camera orientation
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

    const wave0 = STORM_WAVES[0];
    const gustX = 18.0 + Math.sin(time * 0.52) * 6.0;
    const gustZ = 7.5 + Math.cos(time * 0.38) * 4.5;

    // 1) Update ocean wave-crest 2.5D sprites riding live Gerstner swells + rogue wave bulge
    const localTest = new THREE.Vector3();
    const invVessel = new THREE.Matrix4().copy(vesselGroup.matrixWorld).invert();
    for (let i = 0; i < this.oceanSpriteCount; i++) {
      this.lifeArr[i] -= dt;
      if (this.lifeArr[i] <= 0) {
        this.respawnOceanWaveSprite(i, 0);
      }
      const i3 = i * 3;
      this.posArr[i3] += this.velArr[i3] * dt * 0.65;
      this.posArr[i3 + 2] += this.velArr[i3 + 2] * dt * 0.65;

      const wx = this.posArr[i3];
      const wz = this.posArr[i3 + 2];
      const seaY = evaluateOceanHeight(wx, wz, time, rogue);

      // Keep ocean crest sprites outside the 420m hull interior!
      localTest.set(wx, seaY, wz).applyMatrix4(invVessel);
      const hullHalf = 34.5 * (1 - Math.max(0, Math.abs(localTest.z) - 135) / 95 * 0.8);
      if (Math.abs(localTest.x) < hullHalf && Math.abs(localTest.z) < 212) {
        this.posArr[i3 + 1] = -999;
      } else {
        // Ride high on crests (disappear below surface in calm troughs so whitecaps burst on peaks!)
        const crestBoost = Math.max(0, seaY - 1.4);
        this.posArr[i3 + 1] = crestBoost > 0.1 ? seaY + 0.65 + crestBoost * 0.12 : -999;
        this.sizeArr[i] = 6.5 + crestBoost * 2.1 + wave0.amp * 0.75;
      }

      this.angleArr[i] += this.angVelArr[i] * dt;
      this.lifeRatioArr[i] = 1 - Math.max(0, this.lifeArr[i] / this.maxLifeArr[i]);
    }

    // 2) Continuous hull waterline churn & spray
    this.spawnHullWaterlineChurn(vesselGroup.matrixWorld, time, rogue);

    // 3) Update ballistic spray, overtopping rogue wall, and funnel soot 2.5D sprites
    for (let i = this.dynamicStart; i < this.maxCount; i++) {
      const life = this.lifeArr[i];
      if (life <= 0) continue;

      const nextLife = life - dt;
      this.lifeArr[i] = nextLife;
      const i3 = i * 3;
      if (nextLife <= 0) {
        this.posArr[i3 + 1] = -999;
        continue;
      }

      const mode = this.modeArr[i];
      const sootSprite = mode > 1.5;
      this.velArr[i3] += (gustX * (sootSprite ? 0.85 : 0.45) - this.velArr[i3]) * dt * 1.1;
      this.velArr[i3 + 2] += (gustZ * (sootSprite ? 0.85 : 0.45) - this.velArr[i3 + 2]) * dt * 1.1;
      this.velArr[i3 + 1] += (sootSprite ? 2.6 : -15.8) * dt;

      this.posArr[i3] += this.velArr[i3] * dt;
      this.posArr[i3 + 1] += this.velArr[i3 + 1] * dt;
      this.posArr[i3 + 2] += this.velArr[i3 + 2] * dt;

      this.sizeArr[i] += dt * (sootSprite ? 4.2 : 2.1);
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
