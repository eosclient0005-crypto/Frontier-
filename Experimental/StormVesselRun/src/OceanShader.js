// OceanShader.js — Exact GPU/CPU synchronized Gerstner storm ocean with constructive wave groups,
// 55-panel 3D Archimedes hull buoyancy & hydrodynamic wave-orbital integration (VesselDynamics),
// and physical gunwale/bow overtopping detection feeding the 2.5D deck shallow-water solver.

import * as THREE from 'three';

export const STORM_WAVES = [
  // Primary broad beam-quartering storm swell (drives deep roll, beam surge & lateral sway)
  { dx: 0.89, dz: 0.45, amp: 4.35, len: 152.0, steep: 0.62, speed: 1.12 },
  // Cross-sea heavy diagonal swell (unstable wave interference & yaw torque)
  { dx: -0.74, dz: 0.67, amp: 3.45, len: 112.0, steep: 0.58, speed: 1.24 },
  // Deep Atlantic primary head roller (drives long bow/stern pitching & wave-group surges)
  { dx: 0.14, dz: 0.99, amp: 4.95, len: 310.0, steep: 0.52, speed: 1.06 },
  // Secondary offset Atlantic swell (constructive beating produces natural giant pitch trains!)
  { dx: -0.32, dz: 0.95, amp: 3.15, len: 225.0, steep: 0.50, speed: 1.18 },
  // Steep mid-frequency storm chop
  { dx: 0.64, dz: -0.77, amp: 1.65, len: 56.0, steep: 0.64, speed: 1.48 },
  { dx: -0.94, dz: -0.34, amp: 1.15, len: 36.0, steep: 0.62, speed: 1.70 },
  // Short surface wind chop
  { dx: 0.42, dz: 0.91, amp: 0.62, len: 19.0, steep: 0.55, speed: 2.08 },
];

const WAVE_Q = STORM_WAVES.map((w) => {
  const k = (Math.PI * 2) / w.len;
  const c = Math.sqrt(9.81 / k) * w.speed;
  const qa = w.steep / (k * Math.max(w.amp, 0.001) * 7.0);
  return { dx: w.dx, dz: w.dz, amp: w.amp, k, omega: c * k, qa };
});

export function evaluateRogueWaveBump(wx, wz, rogue) {
  if (!rogue || !rogue.active || rogue.amplitude <= 0.01) return 0;
  const distX = wx - rogue.worldX;
  const distZ = wz - rogue.worldZ;
  const envX = Math.exp(-(distX * distX) / (2 * rogue.widthX * rogue.widthX));
  const envZ = Math.exp(-(distZ * distZ) / (2 * rogue.widthZ * rogue.widthZ));
  const steep = Math.max(0, 1 + distX * -rogue.dirX * 0.012);
  return rogue.amplitude * envX * envZ * Math.min(1.38, steep);
}

// Exact Gerstner evaluation inverted to world (wx, wz) matching GPU vertex displacement
export function evaluateOceanSurface(wx, wz, time, rogue = null) {
  let rx = wx;
  let rz = wz;

  for (let iter = 0; iter < 2; iter++) {
    let dispX = 0;
    let dispZ = 0;
    for (let i = 0; i < WAVE_Q.length; i++) {
      const w = WAVE_Q[i];
      const phase = w.k * (w.dx * rx + w.dz * rz) - w.omega * time;
      const cosP = Math.cos(phase);
      dispX += w.dx * (w.qa * w.amp) * cosP;
      dispZ += w.dz * (w.qa * w.amp) * cosP;
    }
    rx = wx - dispX;
    rz = wz - dispZ;
  }

  let y = 0;
  let vx = 0;
  let vz = 0;
  for (let i = 0; i < WAVE_Q.length; i++) {
    const w = WAVE_Q[i];
    const phase = w.k * (w.dx * rx + w.dz * rz) - w.omega * time;
    const sinP = Math.sin(phase);
    const cosP = Math.cos(phase);
    y += w.amp * sinP;
    // Orbital wave velocity at crest (+dir when sinP > 0)
    const orbitalSpd = w.amp * w.omega * sinP;
    vx += w.dx * orbitalSpd;
    vz += w.dz * orbitalSpd;
    // Secondary Stokes drift contribution
    vx += w.dx * w.amp * w.k * cosP * 0.6;
    vz += w.dz * w.amp * w.k * cosP * 0.6;
  }

  if (rogue) {
    y += evaluateRogueWaveBump(wx, wz, rogue);
  }
  return { y, vx, vz };
}

export function evaluateOceanHeight(wx, wz, time, rogue = null) {
  return evaluateOceanSurface(wx, wz, time, rogue).y;
}

function buildHullBuoyancyPanels() {
  const panels = [];
  const zStations = [-196, -162, -124, -84, -44, 0, 44, 84, 124, 162, 190];
  const xFracs = [-0.88, -0.46, 0.0, 0.46, 0.88];

  for (let zi = 0; zi < zStations.length; zi++) {
    const lz = zStations[zi];
    let halfBeam = 34.4;
    let keelY = -10.5;
    let deckY = 14.2;

    if (lz > 162) {
      const st = (lz - 162) / 40;
      halfBeam = 34.4 * (1 - st * 0.26);
      keelY = -10.5 + st * 11.8;
      deckY = 14.2 + st * 2.1;
    } else if (lz < -118) {
      const bt = Math.min(1, (-118 - lz) / 100);
      halfBeam = 34.4 * Math.pow(Math.max(0.05, 1 - bt * 0.94), 0.72);
      keelY = -10.5 + Math.pow(bt, 2.2) * 12.2;
      deckY = 14.2 + Math.pow(bt, 1.35) * 6.0;
    }

    const nominalDraft = Math.max(0.8, -keelY);
    const fullDepth = deckY - keelY;
    const beamWeight = halfBeam / 34.4;

    for (let xi = 0; xi < xFracs.length; xi++) {
      const xf = xFracs[xi];
      const lx = xf * halfBeam;
      const lateralkeelCurve = keelY + Math.pow(Math.abs(xf), 2.4) * 3.8;
      const localDraft = Math.max(0, -lateralkeelCurve);
      panels.push({
        lx,
        lyKeel: lateralkeelCurve,
        lz,
        nominalDraft,
        fullDepth,
        localDraft,
        areaWeight: beamWeight * (Math.abs(xf) > 0.7 ? 1.15 : 0.95),
      });
    }
  }
  return panels;
}

const HULL_PANELS = buildHullBuoyancyPanels();

function evaluateHullGunwaleY(lz) {
  if (lz < -158) {
    const t = Math.min(1, (-158 - lz) / 48);
    return 14.2 + t * 5.2;
  }
  // Breached gunwale spillways let waves spill in lower at the 5 gaps!
  const gaps = [102, 46, -10, -66, -121];
  for (let i = 0; i < gaps.length; i++) {
    if (Math.abs(lz - gaps[i]) < 9.5) return 14.35;
  }
  return 15.85;
}

export function evaluateVesselBuoyancy(time, rogue = null) {
  let sumHeave = 0;
  let sumRollTorque = 0;
  let sumPitchTorque = 0;
  let sumYawTorque = 0;
  let sumOrbitalX = 0;
  let sumOrbitalZ = 0;
  let totalW = 0;

  for (let i = 0; i < HULL_PANELS.length; i++) {
    const p = HULL_PANELS[i];
    const sea = evaluateOceanSurface(p.lx, p.lz, time, rogue);
    const w = p.areaWeight;
    sumHeave += sea.y * w;
    // Right-handed Three.js: +roll raises +X (starboard), so excess sea at +lx gives +roll torque
    sumRollTorque += (p.lx / 34.0) * sea.y * w;
    // +pitch raises -Z (bow), so excess sea at -lz gives +pitch torque
    sumPitchTorque += (-p.lz / 196.0) * sea.y * w;
    sumYawTorque += ((p.lx * sea.vz - p.lz * sea.vx) / 600.0) * w;
    sumOrbitalX += sea.vx * w;
    sumOrbitalZ += sea.vz * w;
    totalW += w;
  }

  return {
    heave: THREE.MathUtils.clamp((sumHeave / totalW) * 0.78, -9.0, 9.0),
    roll: THREE.MathUtils.clamp((sumRollTorque / totalW) * 0.056, -0.36, 0.36),
    pitch: THREE.MathUtils.clamp((sumPitchTorque / totalW) * 0.044, -0.22, 0.22),
    yaw: THREE.MathUtils.clamp((sumYawTorque / totalW) * 0.14, -0.24, 0.24),
    swayX: THREE.MathUtils.clamp((sumOrbitalX / totalW) * 0.65, -7.0, 7.0),
    swayZ: THREE.MathUtils.clamp((sumOrbitalZ / totalW) * 0.55, -5.0, 5.0),
    rollAccel: 0,
    pitchAccel: 0,
    swayAccelX: 0,
    swayAccelZ: 0,
    overtopEvents: [],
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

    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._mat = new THREE.Matrix4();
    this._pt = new THREE.Vector3();
  }

  step(dt, time, rogue = null) {
    this._euler.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this._mat.makeRotationFromEuler(this._euler);
    this._mat.setPosition(this.swayX, this.heave, this.swayZ);

    let netHeaveForce = 0;
    let netRollTorque = 0;
    let netPitchTorque = 0;
    let netYawTorque = 0;
    let netOrbitalX = 0;
    let netOrbitalZ = 0;
    let totalWeight = 0;

    // Integrate true 3D Archimedes submersion forces over all 55 hull panels in world space
    for (let i = 0; i < HULL_PANELS.length; i++) {
      const p = HULL_PANELS[i];
      this._pt.set(p.lx, p.lyKeel, p.lz).applyMatrix4(this._mat);
      const sea = evaluateOceanSurface(this._pt.x, this._pt.z, time, rogue);

      // Actual water column height above panel keel minus calm equilibrium draft
      const submergedHeight = THREE.MathUtils.clamp(sea.y - this._pt.y, 0, p.fullDepth);
      const excessBuoyancy = (submergedHeight - p.localDraft) * p.areaWeight;

      netHeaveForce += excessBuoyancy;
      netRollTorque += (p.lx / 28.0) * excessBuoyancy;
      netPitchTorque += (-p.lz / 160.0) * excessBuoyancy;
      netYawTorque += ((p.lx * sea.vz - p.lz * sea.vx) / 480.0) * p.areaWeight;
      netOrbitalX += sea.vx * p.areaWeight;
      netOrbitalZ += sea.vz * p.areaWeight;
      totalWeight += p.areaWeight;
    }

    const invW = 1 / Math.max(1, totalWeight);

    // Real rigid-body hydrostatic restoring acceleration + viscous bilge-keel damping
    const heaveAcc = netHeaveForce * invW * 1.85 - this.heaveVel * 0.92;
    this.heaveVel += heaveAcc * dt;
    this.heave = THREE.MathUtils.clamp(this.heave + this.heaveVel * dt, -10.5, 10.5);

    this.rollAccel = netRollTorque * invW * 0.95 - this.roll * 0.42 - this.rollVel * 0.56;
    this.rollVel += this.rollAccel * dt;
    this.roll = THREE.MathUtils.clamp(this.roll + this.rollVel * dt, -0.38, 0.38);

    this.pitchAccel = netPitchTorque * invW * 0.85 - this.pitch * 0.48 - this.pitchVel * 0.72;
    this.pitchVel += this.pitchAccel * dt;
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.pitchVel * dt, -0.24, 0.24);

    const yawAcc = netYawTorque * invW * 0.24 - this.yaw * 0.25 - this.yawVel * 0.85;
    this.yawVel += yawAcc * dt;
    this.yaw = THREE.MathUtils.clamp(this.yaw + this.yawVel * dt, -0.26, 0.26);

    // Wave orbital current drift + soft mooring station-keeping spring
    const meanOrbX = netOrbitalX * invW;
    const meanOrbZ = netOrbitalZ * invW;
    this.swayAccelX = (meanOrbX - this.swayVelX) * 0.42 - this.swayX * 0.26;
    this.swayVelX += this.swayAccelX * dt;
    this.swayX += this.swayVelX * dt;

    this.swayAccelZ = (meanOrbZ - this.swayVelZ) * 0.36 - this.swayZ * 0.28;
    this.swayVelZ += this.swayAccelZ * dt;
    this.swayZ += this.swayVelZ * dt;

    // Detect real ocean wave height exceeding dipped Port/Starboard gunwales & Bow rim!
    this._euler.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this._mat.makeRotationFromEuler(this._euler);
    this._mat.setPosition(this.swayX, this.heave, this.swayZ);

    const overtopEvents = [];
    for (let z = -150; z <= 140; z += 14) {
      const gunwaleY = evaluateHullGunwaleY(z);
      const beamHalf = z < -126 ? 34.0 * (1 - ((-126 - z) / 48) * 0.25) : 34.0;
      for (const side of [-1, 1]) {
        this._pt.set(side * beamHalf, gunwaleY, z).applyMatrix4(this._mat);
        const sea = evaluateOceanSurface(this._pt.x, this._pt.z, time, rogue);
        const overflow = sea.y - this._pt.y;
        if (overflow > -0.35) {
          overtopEvents.push({
            lx: side * beamHalf,
            lz: z,
            overflow: Math.max(0.15, overflow + 0.35),
            inwardVx: -side * (7.5 + Math.max(0, overflow) * 3.8),
            inwardVz: sea.vz * 0.35,
          });
        }
      }
    }

    // Also test bow breakwater & forecastle flare overtopping during steep bow pitch-down!
    for (let lx = -12; lx <= 12; lx += 6) {
      this._pt.set(lx, 18.9, -196).applyMatrix4(this._mat);
      const sea = evaluateOceanSurface(this._pt.x, this._pt.z, time, rogue);
      const overflow = sea.y - this._pt.y;
      if (overflow > -1.2) {
        overtopEvents.push({
          lx,
          lz: -156,
          overflow: Math.max(0.25, overflow + 1.2),
          inwardVx: sea.vx * 0.3,
          inwardVz: 14.0 + Math.max(0, overflow) * 4.5,
        });
      }
    }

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
      overtopEvents,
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
    vFoam = smoothstep(0.45, 0.90, 1.0 - nrm.y) + smoothstep(5.8, 12.5, displaced.y) * 0.85;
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
    vec3 ripple = vec3((n1 - 0.5) * 0.46 + (n2 - 0.5) * 0.30, 0.0, (n2 - 0.5) * 0.46 - (n1 - 0.5) * 0.26);
    vec3 N = normalize(vWaveNormal + ripple * detailFade);

    vec3 R = reflect(-V, N);
    float skyGrad = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 stormOverheadShade = vec3(0.04, 0.08, 0.12) + vec3(0.32, 0.42, 0.55) * uLightning;
    vec3 stormRimShade = vec3(0.18, 0.27, 0.33) + vec3(0.45, 0.54, 0.65) * uLightning;
    vec3 reflectedSky = mix(stormRimShade, stormOverheadShade, pow(skyGrad, 0.65));

    vec3 deepWater = vec3(0.015, 0.055, 0.075);
    vec3 crestScatter = vec3(0.06, 0.26, 0.25) + vec3(0.12, 0.26, 0.30) * uLightning;
    float sss = pow(clamp(vCrest, 0.0, 1.3), 1.65) * (0.35 + 0.65 * max(0.0, dot(V, -N * 0.4 + vec3(0.0, 0.6, 0.0))));
    vec3 waterBody = mix(deepWater, crestScatter, clamp(sss, 0.0, 0.94));

    float NdotV = max(dot(N, V), 0.0);
    float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 4.4);
    vec3 color = mix(waterBody, reflectedSky, clamp(fresnel * 0.88, 0.0, 0.95));

    vec3 moonDir = normalize(vec3(-0.35, 0.55, -0.75));
    vec3 H = normalize(moonDir + V);
    float specMoon = pow(max(dot(N, H), 0.0), 84.0) * 0.88;
    color += vec3(0.46, 0.60, 0.72) * specMoon;

    if (uLightning > 0.01) {
      vec3 HL = normalize(uLightningDir + V);
      float specBolt = pow(max(dot(N, HL), 0.0), 36.0) * uLightning * 3.2;
      color += vec3(0.78, 0.90, 1.0) * specBolt;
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

    float foamPattern = fbmWater(vWorldPos.xz * 0.22 + vec2(uTime * 0.55, -uTime * 0.28));
    float foamVeins = fbmWater(vWorldPos.xz * 0.68 - vec2(uTime * 0.45, uTime * 0.62));
    float crestFoam = smoothstep(0.38, 0.92, vFoam * 0.85 + (foamPattern - 0.36) * 0.75 + (foamVeins - 0.42) * 0.35);

    float wakeBand = exp(-abs(vHullDist - 2.2) * 0.16) * step(-2.5, vHullDist) * step(vHullDist, 24.0);
    float wakeFoam = wakeBand * smoothstep(0.24, 0.74, foamPattern + 0.24);

    float ringFoam = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 ring = uSplashRings[i];
      if (ring.w > 0.001) {
        float distR = length(vWorldPos.xz - ring.xy);
        float band = exp(-pow((distR - ring.z) * 0.28, 2.0)) * ring.w;
        ringFoam += band * (0.65 + 0.5 * foamPattern);
      }
    }

    float totalFoam = clamp(crestFoam * 0.88 + wakeFoam * 0.95 + ringFoam, 0.0, 1.0);
    vec3 foamColor = vec3(0.68, 0.77, 0.81) * (0.62 + 0.38 * max(0.2, N.y)) + vec3(0.32, 0.40, 0.48) * uLightning;
    color = mix(color, foamColor, totalFoam * 0.90);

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
        value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()],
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

    for (let i = 0; i < this.splashRings.length; i++) {
      const r = this.splashRings[i];
      if (r.strength > 0.001) {
        r.age += dt;
        r.radius += dt * 16.0;
        r.strength = Math.max(0, r.strength - dt * 0.42);
        this.uniforms.uSplashRings.value[i].set(r.x, r.z, r.radius, r.strength);
      } else {
        this.uniforms.uSplashRings.value[i].set(0, 0, 0, 0);
      }
    }
  }
}
