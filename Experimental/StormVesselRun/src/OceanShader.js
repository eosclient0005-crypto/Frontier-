// OceanShader.js — Multi-directional Gerstner storm ocean, 420m x 68m hull buoyancy
// & coupled 6-DOF hydrodynamic sway integrator (VesselDynamics), rogue swells, and foam wake.

import * as THREE from 'three';

export const STORM_WAVES = [
  // Primary broad beam-quartering storm swell (drives deep realistic roll & lateral sway)
  { dx: 0.91, dz: 0.41, amp: 4.15, len: 148.0, steep: 0.60, speed: 1.15 },
  // Cross-sea diagonal heavy swell (unstable wave interference & yaw twist)
  { dx: -0.76, dz: 0.65, amp: 3.25, len: 108.0, steep: 0.56, speed: 1.28 },
  // Colossal long-period Atlantic bow roller (drives strong hull pitching & bow slams)
  { dx: 0.16, dz: 0.99, amp: 4.25, len: 320.0, steep: 0.48, speed: 1.08 },
  // Mid-frequency steep storm chop
  { dx: 0.64, dz: -0.77, amp: 1.55, len: 54.0, steep: 0.64, speed: 1.52 },
  { dx: -0.95, dz: -0.31, amp: 1.15, len: 38.0, steep: 0.62, speed: 1.72 },
  // Short surface wind chop
  { dx: 0.45, dz: 0.89, amp: 0.58, len: 21.0, steep: 0.56, speed: 2.10 },
  { dx: -0.53, dz: -0.85, amp: 0.38, len: 13.5, steep: 0.52, speed: 2.45 },
];

export function evaluateRogueWaveBump(wx, wz, rogue) {
  if (!rogue || !rogue.active || rogue.amplitude <= 0.01) return 0;
  const distX = wx - rogue.worldX;
  const distZ = wz - rogue.worldZ;
  const envX = Math.exp(-(distX * distX) / (2 * rogue.widthX * rogue.widthX));
  const envZ = Math.exp(-(distZ * distZ) / (2 * rogue.widthZ * rogue.widthZ));
  const steep = Math.max(0, 1 + (distX * -rogue.dirX) * 0.012);
  return rogue.amplitude * envX * envZ * Math.min(1.38, steep);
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

function evaluateWaveOrbitalSlope(wx, wz, time) {
  let slopeX = 0;
  let slopeZ = 0;
  for (let i = 0; i < 4; i++) {
    const w = STORM_WAVES[i];
    const k = (Math.PI * 2) / w.len;
    const c = Math.sqrt(9.81 / k) * w.speed;
    const phase = k * (w.dx * wx + w.dz * wz) - c * k * time;
    const dAmp = w.amp * k * Math.cos(phase);
    slopeX += w.dx * dAmp;
    slopeZ += w.dz * dAmp;
  }
  return { slopeX, slopeZ };
}

export function evaluateVesselBuoyancy(time, rogue = null) {
  // Multi-station sampling across the 420m x 68m hull footprint
  const zStations = [-176, -108, -36, 36, 108, 176];
  let sumHeave = 0;
  let sumRollTorque = 0;
  let sumPitchTorque = 0;
  let sumYawTorque = 0;

  for (let i = 0; i < zStations.length; i++) {
    const z = zStations[i];
    const taper = Math.abs(z) > 125 ? 0.58 : 1.0;
    const halfSpan = 33.0 * taper;
    const portY = evaluateOceanHeight(-halfSpan, z, time, rogue);
    const midY = evaluateOceanHeight(0, z, time, rogue);
    const stbdY = evaluateOceanHeight(halfSpan, z, time, rogue);

    sumHeave += (portY + midY + stbdY) / 3;
    sumRollTorque += (portY - stbdY) / (2 * halfSpan);
    // Bow (-z) up -> positive pitch (+X rotation raises -Z nose)
    sumPitchTorque += (-z / 176) * ((portY + midY + stbdY) / 3);
    sumYawTorque += (z / 176) * (stbdY - portY) * 0.015;
  }

  const count = zStations.length;
  const heave = (sumHeave / count) * 0.72;
  const roll = THREE.MathUtils.clamp(Math.atan(sumRollTorque / count) * 2.45, -0.36, 0.36);
  const pitch = THREE.MathUtils.clamp((sumPitchTorque / count) * 0.088, -0.22, 0.22);
  const yaw = THREE.MathUtils.clamp(
    (sumYawTorque / count) * 2.2 + Math.sin(time * 0.24) * 0.055 + Math.cos(time * 0.15) * 0.04,
    -0.24,
    0.24
  );

  const orbital = evaluateWaveOrbitalSlope(0, 0, time);
  return {
    heave,
    pitch,
    roll,
    yaw,
    swayX: THREE.MathUtils.clamp(-orbital.slopeX * 14.0, -5.5, 5.5),
    swayZ: THREE.MathUtils.clamp(-orbital.slopeZ * 10.0, -4.0, 4.0),
    rollAccel: 0,
    pitchAccel: 0,
    swayAccelX: 0,
    swayAccelZ: 0,
    bowOvertopStrength: 0,
  };
}

export class VesselDynamics {
  constructor() {
    this.heave = 0;
    this.heaveVel = 0;
    this.roll = 0;
    this.rollVel = 0;
    this.rollAccel = 0;
    this.pitch = 0;
    this.pitchVel = 0;
    this.pitchAccel = 0;
    this.yaw = 0;
    this.yawVel = 0;
    this.swayX = 0;
    this.swayVelX = 0;
    this.swayAccelX = 0;
    this.swayZ = 0;
    this.swayVelZ = 0;
    this.swayAccelZ = 0;

    // Occasional deep-swell longitudinal pitch & bow-slam cycle
    this.pitchBurstActive = false;
    this.pitchBurstTimer = 3.2;
    this.pitchBurstElapsed = 0;
    this.pitchBurstDuration = 4.4;
    this.pitchBurstPeak = 0.155;
  }

  step(dt, time, rogue = null) {
    const target = evaluateVesselBuoyancy(time, rogue);

    // Occasional dramatic bow-up climb followed by heavy bow-down pitch slam
    let pitchKick = 0;
    let heaveKick = 0;
    let bowOvertopStrength = 0;

    if (!this.pitchBurstActive) {
      this.pitchBurstTimer -= dt;
      if (this.pitchBurstTimer <= 0) {
        this.pitchBurstActive = true;
        this.pitchBurstElapsed = 0;
        this.pitchBurstDuration = 4.1 + (Math.sin(time * 1.7) * 0.5 + 0.5) * 0.9;
        this.pitchBurstPeak = 0.145 + (Math.cos(time * 2.3) * 0.5 + 0.5) * 0.045;
      }
    } else {
      this.pitchBurstElapsed += dt;
      const u = Math.min(1, this.pitchBurstElapsed / this.pitchBurstDuration);
      if (u < 0.44) {
        // Bow rides steep crest skyward (+X rotation raises -Z bow)
        const rise = Math.sin((u / 0.44) * Math.PI);
        pitchKick = this.pitchBurstPeak * rise;
        heaveKick = 2.6 * rise;
      } else if (u < 0.84) {
        // Bow pitches sharply nose-down into steep trough & slams oncoming wave
        const drop = Math.sin(((u - 0.44) / 0.40) * Math.PI);
        pitchKick = -this.pitchBurstPeak * 0.95 * drop;
        heaveKick = -2.2 * drop;
        if (drop > 0.35) {
          bowOvertopStrength = drop;
        }
      }
      if (this.pitchBurstElapsed >= this.pitchBurstDuration) {
        this.pitchBurstActive = false;
        this.pitchBurstTimer = 6.5 + (Math.sin(time * 0.91) * 0.5 + 0.5) * 4.5;
      }
    }

    // Coupled hydrostatic restoring stiffness + viscous sea damping
    const rollStiff = 2.65;
    const rollDamp = 0.72;
    this.rollAccel = (target.roll - this.roll) * rollStiff - this.rollVel * rollDamp;
    this.rollVel += this.rollAccel * dt;
    this.roll = THREE.MathUtils.clamp(this.roll + this.rollVel * dt, -0.38, 0.38);

    const pitchStiff = 3.6;
    const pitchDamp = 0.88;
    const desiredPitch = THREE.MathUtils.clamp(target.pitch + pitchKick, -0.24, 0.24);
    this.pitchAccel = (desiredPitch - this.pitch) * pitchStiff - this.pitchVel * pitchDamp;
    this.pitchVel += this.pitchAccel * dt;
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.pitchVel * dt, -0.24, 0.24);

    const yawStiff = 1.45;
    const yawDamp = 0.85;
    const yawAcc = (target.yaw - this.yaw) * yawStiff - this.yawVel * yawDamp;
    this.yawVel += yawAcc * dt;
    this.yaw = THREE.MathUtils.clamp(this.yaw + this.yawVel * dt, -0.26, 0.26);

    const heaveStiff = 3.6;
    const heaveDamp = 1.15;
    const heaveAcc = (target.heave + heaveKick - this.heave) * heaveStiff - this.heaveVel * heaveDamp;
    this.heaveVel += heaveAcc * dt;
    this.heave += this.heaveVel * dt;

    // Horizontal wave-drift surge & lateral beam sway
    const swayStiff = 1.35;
    const swayDamp = 0.82;
    this.swayAccelX = (target.swayX - this.swayX) * swayStiff - this.swayVelX * swayDamp;
    this.swayVelX += this.swayAccelX * dt;
    this.swayX += this.swayVelX * dt;

    this.swayAccelZ = (target.swayZ - this.swayZ) * swayStiff - this.swayVelZ * swayDamp;
    this.swayVelZ += this.swayAccelZ * dt;
    this.swayZ += this.swayVelZ * dt;

    return {
      heave: this.heave,
      pitch: this.pitch,
      roll: this.roll,
      yaw: this.yaw,
      swayX: this.swayX,
      swayZ: this.swayZ,
      rollAccel: this.rollAccel,
      pitchAccel: this.pitchAccel,
      swayAccelX: this.swayAccelX,
      swayAccelZ: this.swayAccelZ,
      bowOvertopStrength,
    };
  }
}

function createOceanSurfaceGeometry() {
  const segs = 256;
  const geom = new THREE.PlaneGeometry(2, 2, segs, segs);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const nz = pos.getZ(i);
    // Dense ~2.0m resolution near the 420m ship stretching smoothly out to 3400m horizon
    const sx = Math.sign(nx) * (Math.abs(nx) * 280 + Math.pow(Math.abs(nx), 3.15) * 3100);
    const sz = Math.sign(nz) * (Math.abs(nz) * 360 + Math.pow(Math.abs(nz), 3.15) * 3100);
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
      float steepFac = clamp(1.0 + (dx * -dirSign) * 0.012, 0.25, 1.38);
      float rHeight = rogueAmp * envX * envZ * steepFac;
      displaced.y += rHeight;
      displaced.x += dirSign * rHeight * 0.30;
      crestSum += rHeight * 0.9;

      float dHx = rHeight * (-dx / max(1.0, uRogueWidth.x * uRogueWidth.x));
      float dHz = rHeight * (-dz / max(1.0, uRogueWidth.y * uRogueWidth.y));
      tangent.y += dHx;
      binormal.y += dHz;
    }

    // Vessel-local cavity suppression keeps the Below Deck cargo hold clear of raw ocean triangles
    vec3 vesselLocal = (uVesselInvTransform * vec4(displaced, 1.0)).xyz;
    float bowTaper = smoothstep(115.0, 218.0, abs(vesselLocal.z));
    float hullShapeX = 33.4 * pow(max(0.03, 1.0 - bowTaper * 0.94), 0.72);
    float insideHull = (1.0 - smoothstep(hullShapeX - 3.5, hullShapeX + 0.8, abs(vesselLocal.x)))
      * (1.0 - smoothstep(190.0, 212.0, abs(vesselLocal.z)))
      * (1.0 - smoothstep(13.5, 16.5, vesselLocal.y));
    displaced.y -= insideHull * 24.0;

    float hullEdge = max(abs(vesselLocal.x) - hullShapeX, abs(vesselLocal.z) - 210.0);
    vHullDist = hullEdge;

    vec3 nrm = normalize(cross(binormal, tangent));
    vWaveNormal = nrm;
    vWorldPos = (modelMatrix * vec4(displaced, 1.0)).xyz;
    vCrest = clamp((crestSum + 4.0) / 15.0, 0.0, 1.6);
    vFoam = smoothstep(0.52, 0.94, 1.0 - nrm.y) + smoothstep(6.2, 13.5, displaced.y) * 0.78;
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

    float detailFade = 1.0 - smoothstep(65.0, 620.0, viewDist);
    vec2 uv1 = vWorldPos.xz * 0.11 + vec2(uTime * 0.65, uTime * 0.35);
    vec2 uv2 = vWorldPos.xz * 0.27 - vec2(uTime * 0.42, -uTime * 0.88);
    float n1 = fbmWater(uv1);
    float n2 = fbmWater(uv2);
    vec3 ripple = vec3((n1 - 0.5) * 0.44 + (n2 - 0.5) * 0.28, 0.0, (n2 - 0.5) * 0.44 - (n1 - 0.5) * 0.24);
    vec3 N = normalize(vWaveNormal + ripple * detailFade);

    vec3 R = reflect(-V, N);
    float skyGrad = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 stormOverheadShade = vec3(0.04, 0.08, 0.12) + vec3(0.32, 0.42, 0.55) * uLightning;
    vec3 stormRimShade = vec3(0.18, 0.27, 0.33) + vec3(0.45, 0.54, 0.65) * uLightning;
    vec3 reflectedSky = mix(stormRimShade, stormOverheadShade, pow(skyGrad, 0.65));

    vec3 deepWater = vec3(0.015, 0.055, 0.075);
    vec3 crestScatter = vec3(0.06, 0.24, 0.24) + vec3(0.09, 0.22, 0.26) * uLightning;
    float sss = pow(clamp(vCrest, 0.0, 1.2), 1.75) * (0.35 + 0.65 * max(0.0, dot(V, -N * 0.4 + vec3(0.0, 0.6, 0.0))));
    vec3 waterBody = mix(deepWater, crestScatter, clamp(sss, 0.0, 0.92));

    float NdotV = max(dot(N, V), 0.0);
    float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 4.4);
    vec3 color = mix(waterBody, reflectedSky, clamp(fresnel * 0.88, 0.0, 0.95));

    vec3 moonDir = normalize(vec3(-0.35, 0.55, -0.75));
    vec3 H = normalize(moonDir + V);
    float specMoon = pow(max(dot(N, H), 0.0), 84.0) * 0.88;
    color += vec3(0.46, 0.60, 0.72) * specMoon;

    if (uLightning > 0.01) {
      vec3 HL = normalize(uLightningDir + V);
      float specBolt = pow(max(dot(N, HL), 0.0), 42.0) * uLightning * 2.6;
      color += vec3(0.75, 0.88, 1.0) * specBolt;
    }

    for (int i = 0; i < 4; i++) {
      vec3 lp = uDeckLights[i];
      vec3 toLight = lp - vWorldPos;
      float d = length(toLight);
      if (d < 165.0) {
        vec3 L = toLight / max(d, 0.01);
        vec3 HL2 = normalize(L + V);
        float atten = 1.0 / (1.0 + 0.0018 * d * d);
        float specShip = pow(max(dot(N, HL2), 0.0), 36.0) * atten * 4.4;
        float diffShip = max(dot(N, L), 0.0) * atten * 0.55;
        color += vec3(1.0, 0.72, 0.36) * (specShip + diffShip);
      }
    }

    float foamPattern = fbmWater(vWorldPos.xz * 0.20 + vec2(uTime * 0.55, -uTime * 0.28));
    float crestFoam = smoothstep(0.42, 0.96, vFoam * 0.85 + (foamPattern - 0.38) * 0.8);

    float wakeBand = exp(-abs(vHullDist - 2.2) * 0.16) * step(-2.5, vHullDist) * step(vHullDist, 24.0);
    float wakeFoam = wakeBand * smoothstep(0.26, 0.76, foamPattern + 0.24);

    float ringFoam = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 ring = uSplashRings[i];
      if (ring.w > 0.001) {
        float distR = length(vWorldPos.xz - ring.xy);
        float band = exp(-pow((distR - ring.z) * 0.28, 2.0)) * ring.w;
        ringFoam += band * (0.65 + 0.5 * foamPattern);
      }
    }

    float totalFoam = clamp(crestFoam * 0.85 + wakeFoam * 0.95 + ringFoam, 0.0, 1.0);
    vec3 foamColor = vec3(0.68, 0.77, 0.81) * (0.62 + 0.38 * max(0.2, N.y)) + vec3(0.32, 0.40, 0.48) * uLightning;
    color = mix(color, foamColor, totalFoam * 0.88);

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
      uFogDensity: { value: 0.00095 },
      uLightning: { value: 0 },
      uLightningDir: { value: new THREE.Vector3(0.4, 0.6, -0.7).normalize() },
      uWaves: { value: waveParams },
      uWaveDirs: { value: waveDirs },
      uRogueParams: { value: new THREE.Vector4(0, 0, 0, 1) },
      uRogueWidth: { value: new THREE.Vector2(48, 66) },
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
          new THREE.Vector3(0, 34, 110),
          new THREE.Vector3(0, 34, 30),
          new THREE.Vector3(0, 34, -55),
          new THREE.Vector3(0, 34, -140),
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
    slot.radius = 3.5;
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

    const lightZ = [110, 30, -55, -140];
    for (let i = 0; i < 4; i++) {
      this.uniforms.uDeckLights.value[i].set(0, 34, lightZ[i]).applyMatrix4(vesselGroup.matrixWorld);
    }

    for (let i = 0; i < 4; i++) {
      const r = this.splashRings[i];
      if (r.strength > 0.005) {
        r.age += dt;
        r.radius += dt * 18.0;
        r.strength *= Math.exp(-dt * 0.80);
        this.uniforms.uSplashRings.value[i].set(r.x, r.z, r.radius, r.strength);
      } else {
        this.uniforms.uSplashRings.value[i].set(0, 0, 0, 0);
      }
    }
  }
}
