// OceanShader.js — Exact GPU/CPU synchronized smooth Gerstner storm ocean with strong beam-rolling swells,
// 75-panel 3D waterplane hull buoyancy with guaranteed reserve freeboard (ship never dips below sea),
// watertight hull cutout, and zero vertex-cliff spikiness near the 760m vessel.

import * as THREE from 'three';

export const STORM_WAVES = [
  // Primary coherent broadside storm roller (tiny dz keeps all 760m broadside in phase -> strong L/R roll!)
  { dx: 0.999, dz: 0.04, amp: 6.55, len: 144.0, steep: 0.42, speed: 1.18 },
  // Secondary offset beam chop (sustained strong wave-to-wave L/R motion without long calm nulls)
  { dx: 0.996, dz: -0.07, amp: 2.55, len: 88.0, steep: 0.36, speed: 1.26 },
  // Deep ocean long pitching swell scaled to 760m hull length (lifts bow smoothly over crests)
  { dx: 0.03, dz: 0.999, amp: 10.20, len: 920.0, steep: 0.36, speed: 1.12 },
  // Secondary Atlantic pitch train (640m wave train drives natural bow-down & bow-up trim)
  { dx: -0.06, dz: 0.998, amp: 6.20, len: 640.0, steep: 0.34, speed: 1.24 },
  // Cross-sea heavy diagonal swell
  { dx: -0.86, dz: 0.51, amp: 1.65, len: 148.0, steep: 0.38, speed: 1.32 },
  // Smooth mid-frequency & long-chop ocean waves (min len 72m prevents spiky triangle aliasing)
  { dx: 0.64, dz: -0.77, amp: 0.90, len: 94.0, steep: 0.36, speed: 1.48 },
  { dx: -0.92, dz: -0.39, amp: 0.55, len: 72.0, steep: 0.32, speed: 1.65 },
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

  for (let iter = 0; iter < 4; iter++) {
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
    const orbitalSpd = w.amp * w.omega * sinP;
    vx += w.dx * orbitalSpd;
    vz += w.dz * orbitalSpd;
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

function hullHalfBeamCpu(lz) {
  if (lz > 328) {
    const st = Math.min(1, (lz - 328) / 44);
    return 34.4 * (1 - st * 0.26);
  }
  if (lz < -294) {
    const bt = Math.min(1, (-294 - lz) / 94);
    return 34.4 * Math.pow(Math.max(0.05, 1 - bt * 0.94), 0.72);
  }
  return 34.4;
}

function hullDeckHeightCpu(lz) {
  if (lz > 328) {
    const st = Math.min(1, (lz - 328) / 44);
    return 14.2 + st * 2.1;
  }
  if (lz < -294) {
    const bt = Math.min(1, (-294 - lz) / 94);
    return 14.2 + Math.pow(bt, 1.35) * 6.0;
  }
  return 14.2;
}

function buildHullBuoyancyPanels() {
  const panels = [];
  const zStations = [
    -374, -342, -304, -258, -208, -156, -104, -52,
    0, 52, 104, 156, 208, 258, 304, 340, 364,
  ];
  const xFracs = [-0.88, -0.46, 0.0, 0.46, 0.88];

  for (let zi = 0; zi < zStations.length; zi++) {
    const lz = zStations[zi];
    const halfBeam = hullHalfBeamCpu(lz);
    const beamWeight = halfBeam / 34.4;

    for (let xi = 0; xi < xFracs.length; xi++) {
      const xf = xFracs[xi];
      const lx = xf * halfBeam;
      panels.push({
        lx,
        lz,
        areaWeight: beamWeight * (Math.abs(xf) > 0.7 ? 1.15 : 0.95),
      });
    }
  }
  return panels;
}

const HULL_PANELS = buildHullBuoyancyPanels();

function buildPerimeterStations() {
  const pts = [];
  for (let lz = -376; lz <= 368; lz += 14) {
    const halfBeam = hullHalfBeamCpu(lz);
    pts.push({ lx: -halfBeam, ly: 14.2, lz });
    pts.push({ lx: halfBeam, ly: 14.2, lz });
    if (lz <= -294 || lz >= 328) {
      pts.push({ lx: 0, ly: 14.2, lz });
    }
  }
  return pts;
}

const PERIMETER_STATIONS = buildPerimeterStations();

export function evaluateVesselBuoyancy(time, rogue = null, offsetX = 0, offsetZ = 0) {
  let sumH = 0;
  let totalW = 0;
  const samples = [];

  for (let i = 0; i < HULL_PANELS.length; i++) {
    const p = HULL_PANELS[i];
    const sea = evaluateOceanSurface(offsetX + p.lx, offsetZ + p.lz, time, rogue);
    const w = p.areaWeight;
    sumH += sea.y * w;
    totalW += w;
    samples.push({ p, sea, w });
  }

  const invW = 1 / Math.max(1, totalW);
  const meanHeave = sumH * invW;

  let covRoll = 0;
  let varRoll = 0;
  let covPitch = 0;
  let varPitch = 0;
  let sumYaw = 0;
  let sumOrbX = 0;
  let sumOrbZ = 0;

  // Weighted least-squares waterplane fit across the 85 hull panels:
  // Sea plane: y(lx, lz) = heave + lx * tan(roll) - lz * tan(pitch)
  for (let i = 0; i < samples.length; i++) {
    const { p, sea, w } = samples[i];
    const dy = sea.y - meanHeave;
    covRoll += w * p.lx * dy;
    varRoll += w * p.lx * p.lx;
    covPitch += w * (-p.lz) * dy;
    varPitch += w * p.lz * p.lz;
    sumYaw += ((p.lx * sea.vz - p.lz * sea.vx) / 1100.0) * w;
    sumOrbX += sea.vx * w;
    sumOrbZ += sea.vz * w;
  }

  const slopeRoll = covRoll / Math.max(1, varRoll);
  const slopePitch = covPitch / Math.max(1, varPitch);
  const roll = THREE.MathUtils.clamp(Math.atan(slopeRoll), -0.38, 0.38);
  const pitch = THREE.MathUtils.clamp(Math.atan(slopePitch), -0.22, 0.22);

  // Reserve buoyant clearance: ensure NO gunwale or bow edge ever drops below local sea height
  const sinR = Math.sin(roll);
  const sinP = Math.sin(pitch);
  const cosR = Math.cos(roll);
  const cosP = Math.cos(pitch);
  let clearanceHeave = meanHeave;

  for (let i = 0; i < PERIMETER_STATIONS.length; i++) {
    const st = PERIMETER_STATIONS[i];
    const seaY = evaluateOceanHeight(offsetX + st.lx, offsetZ + st.lz, time, rogue);
    const relDeckY = st.ly * cosR * cosP + st.lx * sinR - st.lz * sinP;
    const minReqHeave = seaY + 3.8 - relDeckY;
    if (minReqHeave > clearanceHeave) {
      clearanceHeave = minReqHeave;
    }
  }

  return {
    heave: THREE.MathUtils.clamp(clearanceHeave, -12.0, 22.0),
    roll,
    pitch,
    yaw: THREE.MathUtils.clamp((sumYaw * invW) * 0.22, -0.24, 0.24),
    swayX: THREE.MathUtils.clamp((sumOrbX * invW) * 0.72, -10.0, 10.0),
    swayZ: THREE.MathUtils.clamp((sumOrbZ * invW) * 0.58, -7.0, 7.0),
    meanOrbX: sumOrbX * invW,
    meanOrbZ: sumOrbZ * invW,
    rollAccel: 0,
    pitchAccel: 0,
    swayAccelX: 0,
    swayAccelZ: 0,
    splashImpacts: [],
    deckSplashEntries: [],
    overtopEvents: [],
  };
}

export class VesselDynamics {
  constructor() {
    const initFit = evaluateVesselBuoyancy(0, null, 0, 0);
    this.heave = initFit.heave;
    this.heaveVel = 0;
    this.roll = initFit.roll;
    this.rollVel = 0;
    this.rollAccel = 0;
    this.pitch = initFit.pitch;
    this.pitchVel = 0;
    this.pitchAccel = 0;
    this.yaw = initFit.yaw;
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
    const wavePlane = evaluateVesselBuoyancy(time, rogue, this.swayX, this.swayZ);

    // Critically damped wave-plane tracking: follows every ocean swell cleanly with zero bobbing
    const kHeave = 16.0;
    const cHeave = 2 * 0.96 * Math.sqrt(kHeave);
    const heaveAcc = (wavePlane.heave - this.heave) * kHeave - this.heaveVel * cHeave;
    this.heaveVel += heaveAcc * dt;
    this.heave = THREE.MathUtils.clamp(this.heave + this.heaveVel * dt, -12.0, 22.0);

    const kRoll = 11.0;
    const cRoll = 2 * 0.94 * Math.sqrt(kRoll);
    this.rollAccel = (wavePlane.roll - this.roll) * kRoll - this.rollVel * cRoll;
    this.rollVel += this.rollAccel * dt;
    this.roll = THREE.MathUtils.clamp(this.roll + this.rollVel * dt, -0.38, 0.38);

    const kPitch = 11.5;
    const cPitch = 2 * 0.94 * Math.sqrt(kPitch);
    this.pitchAccel = (wavePlane.pitch - this.pitch) * kPitch - this.pitchVel * cPitch;
    this.pitchVel += this.pitchAccel * dt;
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.pitchVel * dt, -0.22, 0.22);

    const kYaw = 5.5;
    const cYaw = 2 * 0.95 * Math.sqrt(kYaw);
    const yawAcc = (wavePlane.yaw - this.yaw) * kYaw - this.yawVel * cYaw;
    this.yawVel += yawAcc * dt;
    this.yaw = THREE.MathUtils.clamp(this.yaw + this.yawVel * dt, -0.24, 0.24);

    // Orbital lateral/longitudinal wave surge with centering mooring spring
    this.swayAccelX = (wavePlane.meanOrbX * 0.52 - this.swayVelX) * 0.65 - this.swayX * 0.24;
    this.swayVelX += this.swayAccelX * dt;
    this.swayX += this.swayVelX * dt;

    this.swayAccelZ = (wavePlane.meanOrbZ * 0.45 - this.swayVelZ) * 0.58 - this.swayZ * 0.24;
    this.swayVelZ += this.swayAccelZ * dt;
    this.swayZ += this.swayVelZ * dt;

    // Strict freeboard guard at current hull orientation so the ship NEVER dips under the sea
    this._euler.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this._mat.makeRotationFromEuler(this._euler);
    this._mat.setPosition(this.swayX, this.heave, this.swayZ);

    let maxUnderSea = 0;
    for (let i = 0; i < PERIMETER_STATIONS.length; i++) {
      const st = PERIMETER_STATIONS[i];
      this._pt.set(st.lx, st.ly, st.lz).applyMatrix4(this._mat);
      const seaY = evaluateOceanHeight(this._pt.x, this._pt.z, time, rogue);
      const deficit = seaY + 3.4 - this._pt.y;
      if (deficit > maxUnderSea) maxUnderSea = deficit;
    }
    if (maxUnderSea > 0) {
      this.heave += maxUnderSea;
      if (this.heaveVel < 0) this.heaveVel *= 0.25;
      this._mat.setPosition(this.swayX, this.heave, this.swayZ);
    }

    // Detect ocean-to-hull waterline slams along the 760m hull flanks & flared bow (zero deck flooding)
    const splashImpacts = [];
    for (let z = -310; z <= 300; z += 28) {
      const beamHalf = hullHalfBeamCpu(z);
      const deckY = hullDeckHeightCpu(z);
      for (const side of [-1, 1]) {
        this._pt.set(side * (beamHalf + 1.2), deckY, z).applyMatrix4(this._mat);
        const sea = evaluateOceanSurface(this._pt.x, this._pt.z, time, rogue);
        const relWaterline = sea.y - (this._pt.y - 11.4);
        const inwardSpeed = -side * sea.vx;

        if (relWaterline > 0.2 && inwardSpeed > 0.8) {
          splashImpacts.push({
            wx: this._pt.x,
            wy: Math.max(sea.y, this._pt.y - 8.5),
            wz: this._pt.z,
            dirX: side * 0.72 + sea.vx * 0.04,
            dirZ: sea.vz * 0.04,
            intensity: Math.min(1.5, 0.45 + relWaterline * 0.14),
            bowZone: false,
          });
        }
      }
    }

    // Flared bulbous bow cutwater wave slams
    for (let lx = -12; lx <= 12; lx += 6) {
      this._pt.set(lx, 18.8, -366).applyMatrix4(this._mat);
      const sea = evaluateOceanSurface(this._pt.x, this._pt.z, time, rogue);
      const bowSlam = sea.y - (this._pt.y - 12.6);
      if (bowSlam > 0.2) {
        splashImpacts.push({
          wx: this._pt.x,
          wy: Math.max(sea.y, this._pt.y - 8.0),
          wz: this._pt.z,
          dirX: Math.sign(lx || 1) * 0.35 + sea.vx * 0.05,
          dirZ: 0.45 + sea.vz * 0.04,
          intensity: Math.min(1.75, 0.55 + bowSlam * 0.16),
          bowZone: true,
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
      splashImpacts,
      deckSplashEntries: [],
      overtopEvents: [],
    };
  }
}

function createOceanSurfaceGeometry() {
  const segs = 320;
  const geom = new THREE.PlaneGeometry(2, 2, segs, segs);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const nz = pos.getZ(i);
    const sx = Math.sign(nx) * (Math.abs(nx) * 240 + Math.pow(Math.abs(nx), 3.6) * 3400);
    const sz = Math.sign(nz) * (Math.abs(nz) * 460 + Math.pow(Math.abs(nz), 3.6) * 3400);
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
  varying vec3 vVesselLocal;
  varying vec3 vWaveNormal;
  varying float vFoam;
  varying float vCrest;
  varying float vHullDist;
  varying float vSplashHeight;

  float hullHalfBeamAtZ(float lz) {
    if (lz > 328.0) {
      float st = clamp((lz - 328.0) / 44.0, 0.0, 1.0);
      return 34.8 * (1.0 - st * 0.26);
    }
    if (lz < -294.0) {
      float bt = clamp((-294.0 - lz) / 94.0, 0.0, 1.0);
      return 34.8 * pow(max(0.02, 1.0 - bt * 0.96), 0.72);
    }
    return 34.8;
  }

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

    // Keep Gerstner vertex surface 100% smooth and continuous everywhere near the hull
    // (no jagged vertex plunge cliff); fragment shader performs exact watertight hull clipping.
    vec3 vesselLocal = (uVesselInvTransform * vec4(displaced, 1.0)).xyz;
    float hullShapeX = hullHalfBeamAtZ(vesselLocal.z);
    vVesselLocal = vesselLocal;

    float hullEdge = max(abs(vesselLocal.x) - hullShapeX, max(vesselLocal.z - 372.0, -388.0 - vesselLocal.z));
    vHullDist = hullEdge;

    vec3 nrm = normalize(cross(binormal, tangent));
    vWaveNormal = nrm;
    vWorldPos = (modelMatrix * vec4(displaced, 1.0)).xyz;
    vCrest = clamp((crestSum + 4.0) / 14.0, 0.0, 1.5);
    vFoam = smoothstep(0.18, 0.65, 1.0 - nrm.y) + smoothstep(4.2, 10.5, displaced.y) * 0.85;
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
  varying vec3 vVesselLocal;
  varying vec3 vWaveNormal;
  varying float vFoam;
  varying float vCrest;
  varying float vHullDist;
  varying float vSplashHeight;

  float hullBeamSeal(float lz) {
    if (lz > 328.0) {
      float st = clamp((lz - 328.0) / 44.0, 0.0, 1.0);
      return 34.8 * (1.0 - st * 0.26);
    }
    if (lz < -294.0) {
      float bt = clamp((-294.0 - lz) / 94.0, 0.0, 1.0);
      return 34.8 * pow(max(0.02, 1.0 - bt * 0.96), 0.72);
    }
    return 34.8;
  }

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
    for (int i = 0; i < 5; i++) {
      s += a * noise2(p);
      p = p * 2.09 + vec2(1.7, -2.3);
      a *= 0.5;
    }
    return s;
  }

  void main() {
    float hFactor = clamp((vVesselLocal.y + 8.0) / 22.0, 0.0, 1.0);
    float sealHalf = hullBeamSeal(vVesselLocal.z) * mix(0.76, 0.97, hFactor);
    if (vVesselLocal.z > -386.0 && vVesselLocal.z < 369.0 && abs(vVesselLocal.x) < sealHalf && vVesselLocal.y < 23.0) {
      discard;
    }

    vec3 viewVec = uCameraPos - vWorldPos;
    float viewDist = length(viewVec);
    vec3 V = viewVec / max(viewDist, 0.001);

    // Multi-scale wind-driven capillary ripples & choppy surface detail without jagged triangles
    float detailFade = 1.0 - smoothstep(85.0, 780.0, viewDist);
    vec2 uv1 = vWorldPos.xz * 0.14 + vec2(uTime * 0.72, uTime * 0.34);
    vec2 uv2 = vWorldPos.xz * 0.36 - vec2(uTime * 0.48, -uTime * 0.92);
    vec2 uv3 = vWorldPos.xz * 0.95 + vec2(-uTime * 0.65, uTime * 0.55);
    float n1 = fbmWater(uv1);
    float n2 = fbmWater(uv2);
    float n3 = noise2(uv3);
    vec3 ripple = vec3(
      (n1 - 0.5) * 0.38 + (n2 - 0.5) * 0.28 + (n3 - 0.5) * 0.16,
      0.0,
      (n2 - 0.5) * 0.38 - (n1 - 0.5) * 0.24 + (n3 - 0.5) * 0.14
    );
    vec3 N = normalize(vWaveNormal + ripple * detailFade);

    vec3 R = reflect(-V, N);
    float skyGrad = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 stormOverheadShade = vec3(0.035, 0.072, 0.11) + vec3(0.32, 0.42, 0.55) * uLightning;
    vec3 stormRimShade = vec3(0.16, 0.25, 0.31) + vec3(0.45, 0.54, 0.65) * uLightning;
    vec3 reflectedSky = mix(stormRimShade, stormOverheadShade, pow(skyGrad, 0.65));

    vec3 deepWater = vec3(0.015, 0.052, 0.074);
    vec3 crestScatter = vec3(0.055, 0.24, 0.24) + vec3(0.12, 0.24, 0.28) * uLightning;
    float sss = pow(clamp(vCrest, 0.0, 1.3), 1.65) * (0.35 + 0.65 * max(0.0, dot(V, -N * 0.4 + vec3(0.0, 0.6, 0.0))));
    vec3 waterBody = mix(deepWater, crestScatter, clamp(sss, 0.0, 0.94));

    float NdotV = max(dot(N, V), 0.0);
    float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 4.4);
    vec3 color = mix(waterBody, reflectedSky, clamp(fresnel * 0.88, 0.0, 0.95));

    vec3 moonDir = normalize(vec3(-0.35, 0.55, -0.75));
    vec3 H = normalize(moonDir + V);
    float specMoon = pow(max(dot(N, H), 0.0), 86.0) * 0.85;
    color += vec3(0.48, 0.62, 0.74) * specMoon;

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
        float specShip = pow(max(dot(N, HL2), 0.0), 38.0) * atten * 3.8;
        float diffShip = max(dot(N, L), 0.0) * atten * 0.45;
        color += vec3(1.0, 0.75, 0.42) * (specShip + diffShip);
      }
    }

    // Domain-warped lacy ocean foam + wind-streaked whitecaps + hull Kelvin wake churning
    vec2 foamWarp = vec2(n1, n2) * 2.2;
    float foamPattern = fbmWater(vWorldPos.xz * 0.20 + foamWarp + vec2(uTime * 0.55, -uTime * 0.28));
    float foamVeins = fbmWater(vWorldPos.xz * 0.72 - vec2(uTime * 0.45, uTime * 0.62));
    float crestFoam = smoothstep(0.32, 0.90, vFoam * 0.88 + (foamPattern - 0.34) * 0.78 + (foamVeins - 0.44) * 0.36);

    float wakeBand = exp(-abs(vHullDist - 2.4) * 0.14) * step(-2.0, vHullDist) * step(vHullDist, 28.0);
    float wakeFoam = wakeBand * smoothstep(0.20, 0.74, foamPattern + 0.28);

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
    vec3 foamColor = vec3(0.70, 0.78, 0.83) * (0.64 + 0.36 * max(0.2, N.y)) + vec3(0.30, 0.38, 0.46) * uLightning;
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
        value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()],
      },
      uDeckLights: {
        value: [
          new THREE.Vector3(0, 34, 240),
          new THREE.Vector3(0, 34, 80),
          new THREE.Vector3(0, 34, -80),
          new THREE.Vector3(0, 34, -240),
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

    const lightZ = [240, 80, -80, -240];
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
