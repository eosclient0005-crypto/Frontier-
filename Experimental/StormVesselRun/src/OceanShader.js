// OceanShader.js — Deterministic multi-directional Gerstner storm ocean with rogue swells,
// waterline hull foam, overboard splash rings, subsurface scattering, and lightning highlights.

import * as THREE from 'three';

export const STORM_WAVES = [
  // Primary broad beam-quartering storm swell (drives violent rolling + yawing)
  { dx: 0.92, dz: 0.39, amp: 3.15, len: 92.0, steep: 0.62, speed: 1.18 },
  // Cross-sea heavy diagonal swell (unstable wave interference)
  { dx: -0.78, dz: 0.62, amp: 2.35, len: 68.0, steep: 0.58, speed: 1.32 },
  // Bow-quartering long ocean roller (drives dramatic pitching)
  { dx: 0.28, dz: 0.96, amp: 2.65, len: 118.0, steep: 0.52, speed: 1.04 },
  // Mid-frequency steep storm chop
  { dx: 0.66, dz: -0.75, amp: 1.25, len: 39.0, steep: 0.66, speed: 1.56 },
  { dx: -0.96, dz: -0.28, amp: 0.95, len: 29.0, steep: 0.64, speed: 1.78 },
  // High-frequency wind chop
  { dx: 0.44, dz: 0.90, amp: 0.48, len: 16.5, steep: 0.58, speed: 2.15 },
  { dx: -0.52, dz: -0.85, amp: 0.34, len: 11.0, steep: 0.55, speed: 2.55 },
];

export function evaluateRogueWaveBump(wx, wz, rogue) {
  if (!rogue || !rogue.active || rogue.amplitude <= 0.01) return 0;
  const distX = wx - rogue.worldX;
  const distZ = wz - rogue.worldZ;
  const envX = Math.exp(-(distX * distX) / (2 * rogue.widthX * rogue.widthX));
  const envZ = Math.exp(-(distZ * distZ) / (2 * rogue.widthZ * rogue.widthZ));
  // Asymmetric steep leading face
  const steep = Math.max(0, 1 + (distX * -rogue.dirX) * 0.015);
  return rogue.amplitude * envX * envZ * Math.min(1.35, steep);
}

export function evaluateOceanHeight(wx, wz, time, rogue = null) {
  let y = 0;
  for (let i = 0; i < STORM_WAVES.length; i++) {
    const w = STORM_WAVES[i];
    const k = (Math.PI * 2) / w.len;
    const c = Math.sqrt(9.81 / k) * w.speed;
    const phase = k * (w.dx * wx + w.dz * wz) - c * k * time;
    y += w.amp * Math.sin(phase);
  }
  if (rogue) {
    y += evaluateRogueWaveBump(wx, wz, rogue);
  }
  return y;
}

export function evaluateVesselBuoyancy(time, rogue = null) {
  // Sample multi-point ocean heights across the 260m hull footprint to compute realistic
  // unstable roll, pitch, yaw torque, and vertical heave.
  const bowY = evaluateOceanHeight(0, -102, time, rogue);
  const sternY = evaluateOceanHeight(0, 102, time, rogue);
  const portFwdY = evaluateOceanHeight(-22, -55, time, rogue);
  const stbdFwdY = evaluateOceanHeight(22, -55, time, rogue);
  const portAftY = evaluateOceanHeight(-22, 55, time, rogue);
  const stbdAftY = evaluateOceanHeight(22, 55, time, rogue);
  const midY = evaluateOceanHeight(0, 0, time, rogue);

  // Heave averages hull buoyancy
  const rawHeave = (bowY + sternY + portFwdY + stbdFwdY + portAftY + stbdAftY + midY * 2) / 8;

  // Pitch from bow vs stern sea elevation + dynamic sea slap
  const rawPitch = Math.atan2(bowY - sternY, 204) * 1.45;

  // Roll from port vs starboard elevation difference + rogue lateral kick
  const portAvg = (portFwdY + portAftY) * 0.5;
  const stbdAvg = (stbdFwdY + stbdAftY) * 0.5;
  const rawRoll = Math.atan2(portAvg - stbdAvg, 44) * 2.15;

  // Yaw instability from opposing quartering swells (fwd vs aft lateral tilt difference)
  const fwdSkew = stbdFwdY - portFwdY;
  const aftSkew = stbdAftY - portAftY;
  const rawYaw = (fwdSkew - aftSkew) * 0.022 + Math.sin(time * 0.27) * 0.045 + Math.cos(time * 0.16) * 0.035;

  return {
    heave: rawHeave * 0.72,
    pitch: THREE.MathUtils.clamp(rawPitch, -0.19, 0.19),
    roll: THREE.MathUtils.clamp(rawRoll, -0.34, 0.34),
    yaw: THREE.MathUtils.clamp(rawYaw, -0.22, 0.22),
  };
}

function createOceanSurfaceGeometry() {
  const segs = 236;
  const geom = new THREE.PlaneGeometry(2, 2, segs, segs);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const nz = pos.getZ(i);
    // Cubic-linear hybrid radial stretch: dense ~1.5m spacing near the vessel, stretching to 2200m horizon
    const sx = Math.sign(nx) * (Math.abs(nx) * 195 + Math.pow(Math.abs(nx), 3.1) * 1750);
    const sz = Math.sign(nz) * (Math.abs(nz) * 245 + Math.pow(Math.abs(nz), 3.1) * 1750);
    pos.setXYZ(i, sx, 0, sz);
  }
  geom.computeVertexNormals();
  return geom;
}

const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec4 uWaves[7];
  uniform vec2 uWaveDirs[7];
  uniform vec4 uRogueParams;
  uniform vec2 uRogueWidth;
  uniform mat4 uVesselInvTransform;

  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying float vFoam;
  varying float vCrest;
  varying float vHullDist;
  varying float vSplashHeight;

  void main() {
    vec3 restPos = position;
    vec3 displaced = restPos;
    vec3 tangent = vec3(1.0, 0.0, 0.0);
    vec3 binormal = vec3(0.0, 0.0, 1.0);
    float crestSum = 0.0;

    for (int i = 0; i < 7; i++) {
      float amp = uWaves[i].x;
      float len = uWaves[i].y;
      float steep = uWaves[i].z;
      float speed = uWaves[i].w;
      vec2 dir = uWaveDirs[i];

      float k = 6.2831853 / len;
      float c = sqrt(9.81 / k) * speed;
      float phase = k * dot(dir, restPos.xz) - c * k * uTime;
      float sinP = sin(phase);
      float cosP = cos(phase);

      float qa = steep / (k * max(amp, 0.001) * 7.0);
      displaced.x += dir.x * (qa * amp) * cosP;
      displaced.z += dir.y * (qa * amp) * cosP;
      displaced.y += amp * sinP;
      crestSum += sinP * amp;

      float wa = k * amp;
      tangent += vec3(
        -qa * dir.x * dir.x * wa * sinP,
        dir.x * wa * cosP,
        -qa * dir.x * dir.y * wa * sinP
      );
      binormal += vec3(
        -qa * dir.x * dir.y * wa * sinP,
        dir.y * wa * cosP,
        -qa * dir.y * dir.y * wa * sinP
      );
    }

    // Rogue wave giant crest displacement
    float rogueAmp = uRogueParams.z;
    if (rogueAmp > 0.01) {
      float dx = restPos.x - uRogueParams.x;
      float dz = restPos.z - uRogueParams.y;
      float envX = exp(-(dx * dx) / max(1.0, 2.0 * uRogueWidth.x * uRogueWidth.x));
      float envZ = exp(-(dz * dz) / max(1.0, 2.0 * uRogueWidth.y * uRogueWidth.y));
      float dirSign = uRogueParams.w;
      float steepFac = clamp(1.0 + (dx * -dirSign) * 0.015, 0.25, 1.35);
      float rHeight = rogueAmp * envX * envZ * steepFac;
      displaced.y += rHeight;
      displaced.x += dirSign * rHeight * 0.28;
      crestSum += rHeight * 0.9;

      float dHx = rHeight * (-dx / max(1.0, uRogueWidth.x * uRogueWidth.x));
      float dHz = rHeight * (-dz / max(1.0, uRogueWidth.y * uRogueWidth.y));
      tangent.y += dHx;
      binormal.y += dHz;
    }

    // Vessel-local cavity suppression ONLY deep inside hull interior (never over deck gunwales)
    vec3 vesselLocal = (uVesselInvTransform * vec4(displaced, 1.0)).xyz;
    float hullShapeX = 21.6 * pow(max(0.04, 1.0 - smoothstep(68.0, 134.0, abs(vesselLocal.z)) * 0.94), 0.72);
    float insideHull = (1.0 - smoothstep(hullShapeX - 3.0, hullShapeX + 0.5, abs(vesselLocal.x)))
      * (1.0 - smoothstep(114.0, 129.0, abs(vesselLocal.z)))
      * (1.0 - smoothstep(6.0, 9.8, vesselLocal.y));
    displaced.y -= insideHull * 12.5;

    float hullEdge = max(abs(vesselLocal.x) - hullShapeX, abs(vesselLocal.z) - 130.0);
    vHullDist = hullEdge;

    vec3 nrm = normalize(cross(binormal, tangent));
    vWaveNormal = nrm;
    vWorldPos = (modelMatrix * vec4(displaced, 1.0)).xyz;
    vCrest = clamp((crestSum + 3.0) / 11.5, 0.0, 1.6);
    vFoam = smoothstep(0.55, 0.95, 1.0 - nrm.y) + smoothstep(5.0, 11.0, displaced.y) * 0.75;
    vSplashHeight = displaced.y;

    gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
  }
`;

const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCameraPos;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uLightning;
  uniform vec3 uLightningDir;
  uniform vec4 uSplashRings[4];
  uniform vec3 uDeckLights[4];

  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying float vFoam;
  varying float vCrest;
  varying float vHullDist;
  varying float vSplashHeight;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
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

  float fbmWater(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      s += a * noise2(p);
      p = p * 2.07 + vec2(1.7, -2.3);
      a *= 0.5;
    }
    return s;
  }

  void main() {
    vec3 viewVec = uCameraPos - vWorldPos;
    float viewDist = length(viewVec);
    vec3 V = viewVec / max(viewDist, 0.001);

    // High-frequency wind capillary normal ripples fading smoothly with distance
    float detailFade = 1.0 - smoothstep(45.0, 420.0, viewDist);
    vec2 uv1 = vWorldPos.xz * 0.14 + vec2(uTime * 0.65, uTime * 0.35);
    vec2 uv2 = vWorldPos.xz * 0.33 - vec2(uTime * 0.42, -uTime * 0.88);
    float n1 = fbmWater(uv1);
    float n2 = fbmWater(uv2);
    vec3 ripple = vec3((n1 - 0.5) * 0.42 + (n2 - 0.5) * 0.28, 0.0, (n2 - 0.5) * 0.42 - (n1 - 0.5) * 0.24);
    vec3 N = normalize(vWaveNormal + ripple * detailFade);

    // Storm sky reflection color
    vec3 R = reflect(-V, N);
    float skyGrad = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 stormOverheadShade = vec3(0.04, 0.08, 0.12) + vec3(0.32, 0.42, 0.55) * uLightning;
    vec3 stormRimShade = vec3(0.18, 0.27, 0.33) + vec3(0.45, 0.54, 0.65) * uLightning;
    vec3 reflectedSky = mix(stormRimShade, stormOverheadShade, pow(skyGrad, 0.65));

    // Deep North-Atlantic trough + emerald subsurface wave-crest translucency
    vec3 deepWater = vec3(0.015, 0.055, 0.075);
    vec3 crestScatter = vec3(0.06, 0.24, 0.24) + vec3(0.09, 0.22, 0.26) * uLightning;
    float sss = pow(clamp(vCrest, 0.0, 1.2), 1.75) * (0.35 + 0.65 * max(0.0, dot(V, -N * 0.4 + vec3(0.0, 0.6, 0.0))));
    vec3 waterBody = mix(deepWater, crestScatter, clamp(sss, 0.0, 0.92));

    // Schlick Fresnel
    float NdotV = max(dot(N, V), 0.0);
    float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 4.4);
    vec3 color = mix(waterBody, reflectedSky, clamp(fresnel * 0.88, 0.0, 0.95));

    // Storm moonlight / cloudbreak specular + dynamic lightning flash specular
    vec3 moonDir = normalize(vec3(-0.35, 0.55, -0.75));
    vec3 H = normalize(moonDir + V);
    float specMoon = pow(max(dot(N, H), 0.0), 84.0) * 0.85;
    color += vec3(0.46, 0.60, 0.72) * specMoon;

    if (uLightning > 0.01) {
      vec3 HL = normalize(uLightningDir + V);
      float specBolt = pow(max(dot(N, HL), 0.0), 42.0) * uLightning * 2.6;
      color += vec3(0.75, 0.88, 1.0) * specBolt;
    }

    // Warm ship sodium floodlight reflections on churning waves around the vessel
    for (int i = 0; i < 4; i++) {
      vec3 lp = uDeckLights[i];
      vec3 toLight = lp - vWorldPos;
      float d = length(toLight);
      if (d < 145.0) {
        vec3 L = toLight / max(d, 0.01);
        vec3 HL2 = normalize(L + V);
        float atten = 1.0 / (1.0 + 0.0022 * d * d);
        float specShip = pow(max(dot(N, HL2), 0.0), 36.0) * atten * 4.2;
        float diffShip = max(dot(N, L), 0.0) * atten * 0.55;
        color += vec3(1.0, 0.72, 0.36) * (specShip + diffShip);
      }
    }

    // Wind-torn whitecaps, hull waterline wake foam, and container overboard splash rings
    float foamPattern = fbmWater(vWorldPos.xz * 0.22 + vec2(uTime * 0.55, -uTime * 0.28));
    float crestFoam = smoothstep(0.42, 0.96, vFoam * 0.85 + (foamPattern - 0.38) * 0.8);

    float wakeBand = exp(-abs(vHullDist - 1.5) * 0.22) * step(-2.0, vHullDist) * step(vHullDist, 18.0);
    float wakeFoam = wakeBand * smoothstep(0.28, 0.78, foamPattern + 0.22);

    float ringFoam = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 ring = uSplashRings[i];
      if (ring.w > 0.001) {
        float distR = length(vWorldPos.xz - ring.xy);
        float band = exp(-pow((distR - ring.z) * 0.32, 2.0)) * ring.w;
        ringFoam += band * (0.65 + 0.5 * foamPattern);
      }
    }

    float totalFoam = clamp(crestFoam * 0.85 + wakeFoam * 0.95 + ringFoam, 0.0, 1.0);
    vec3 foamColor = vec3(0.68, 0.77, 0.81) * (0.62 + 0.38 * max(0.2, N.y)) + vec3(0.32, 0.40, 0.48) * uLightning;
    color = mix(color, foamColor, totalFoam * 0.88);

    // Exponential squared storm horizon fog
    float fogFactor = 1.0 - exp(-pow(viewDist * uFogDensity, 2.0));
    vec3 fogTint = uFogColor + vec3(0.28, 0.36, 0.45) * uLightning;
    color = mix(color, fogTint, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, 1.0);
  }
`;

export class OceanSurface {
  constructor(scene) {
    this.splashRings = [
      { x: 0, z: 0, radius: 0, strength: 0, age: 0 },
      { x: 0, z: 0, radius: 0, strength: 0, age: 0 },
      { x: 0, z: 0, radius: 0, strength: 0, age: 0 },
      { x: 0, z: 0, radius: 0, strength: 0, age: 0 },
    ];
    this.nextRingSlot = 0;

    const waveParams = STORM_WAVES.map((w) => new THREE.Vector4(w.amp, w.len, w.steep, w.speed));
    const waveDirs = STORM_WAVES.map((w) => new THREE.Vector2(w.dx, w.dz));

    this.uniforms = {
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() },
      uFogColor: { value: new THREE.Color(0x16222a) },
      uFogDensity: { value: 0.00145 },
      uLightning: { value: 0 },
      uLightningDir: { value: new THREE.Vector3(0.4, 0.6, -0.7).normalize() },
      uWaves: { value: waveParams },
      uWaveDirs: { value: waveDirs },
      uRogueParams: { value: new THREE.Vector4(0, 0, 0, 1) },
      uRogueWidth: { value: new THREE.Vector2(36, 48) },
      uVesselInvTransform: { value: new THREE.Matrix4() },
      uSplashRings: {
        value: [
          new THREE.Vector4(),
          new THREE.Vector4(),
          new THREE.Vector4(),
          new THREE.Vector4(),
        ],
      },
      uDeckLights: {
        value: [
          new THREE.Vector3(0, 26, 85),
          new THREE.Vector3(0, 26, 15),
          new THREE.Vector3(0, 26, -55),
          new THREE.Vector3(0, 22, -116),
        ],
      },
    };

    const geometry = createOceanSurfaceGeometry();
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: OCEAN_VERTEX_SHADER,
      fragmentShader: OCEAN_FRAGMENT_SHADER,
    });

    this.surface = new THREE.Mesh(geometry, material);
    this.surface.frustumCulled = false;
    scene.add(this.surface);
  }

  triggerSplashRing(wx, wz, initialStrength = 1.0) {
    const slot = this.splashRings[this.nextRingSlot];
    this.nextRingSlot = (this.nextRingSlot + 1) % this.splashRings.length;
    slot.x = wx;
    slot.z = wz;
    slot.radius = 2.5;
    slot.strength = initialStrength;
    slot.age = 0;
  }

  update(dt, time, camera, vesselGroup, rogue, lightningPower, lightningDir) {
    this.uniforms.uTime.value = time;
    this.uniforms.uCameraPos.value.copy(camera.position);
    this.uniforms.uLightning.value = lightningPower;
    if (lightningDir) {
      this.uniforms.uLightningDir.value.copy(lightningDir);
    }

    if (rogue && rogue.active) {
      this.uniforms.uRogueParams.value.set(rogue.worldX, rogue.worldZ, rogue.amplitude, rogue.dirX);
      this.uniforms.uRogueWidth.value.set(rogue.widthX, rogue.widthZ);
    } else {
      this.uniforms.uRogueParams.value.set(0, 0, 0, 1);
    }

    vesselGroup.updateMatrixWorld();
    this.uniforms.uVesselInvTransform.value.copy(vesselGroup.matrixWorld).invert();

    // Keep deck light reflection points synced with moving ship
    const lightZ = [85, 18, -48, -114];
    for (let i = 0; i < 4; i++) {
      this.uniforms.uDeckLights.value[i].set(0, 25, lightZ[i]).applyMatrix4(vesselGroup.matrixWorld);
    }

    for (let i = 0; i < 4; i++) {
      const r = this.splashRings[i];
      if (r.strength > 0.005) {
        r.age += dt;
        r.radius += dt * 15.5;
        r.strength *= Math.exp(-dt * 0.85);
        this.uniforms.uSplashRings.value[i].set(r.x, r.z, r.radius, r.strength);
      } else {
        this.uniforms.uSplashRings.value[i].set(0, 0, 0, 0);
      }
    }
  }
}
