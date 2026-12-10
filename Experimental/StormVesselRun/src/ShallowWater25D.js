// ShallowWater25D.js — Strictly deck-contained 2.5D Eulerian shallow-water heightfield simulation,
// live RGBA Wetness Mask texture, and GPU-displaced translucent foaming deck water surface.
// Water enters solely from front bow pitch-down dips or localized side hull splash zones,
// drains cleanly through breached spillways and scuppers, and never extends outside the deck.

import * as THREE from 'three';
import {
  DECK_Y,
  DECK_HALF_WIDTH,
  BELOW_AFT_RAMP_Z_START,
  BELOW_AFT_RAMP_Z_END,
  BELOW_FWD_RAMP_Z_START,
  BELOW_FWD_RAMP_Z_END,
  BELOW_RAMP_HALF_W,
  evaluateDeckLocalBounds,
  queryBulwarkAt,
} from './CargoVesselWorld.js';

export const WATER_GRID_NX = 48;
export const WATER_GRID_NZ = 240;
export const WATER_MIN_X = -DECK_HALF_WIDTH;
export const WATER_MAX_X = DECK_HALF_WIDTH;
export const WATER_MIN_Z = -328.0;
export const WATER_MAX_Z = 320.0;
export const WATER_SPAN_X = WATER_MAX_X - WATER_MIN_X; // 68m
export const WATER_SPAN_Z = WATER_MAX_Z - WATER_MIN_Z; // 648m

const DECK_WATER_VERTEX_SHADER = /* glsl */ `
  uniform sampler2D uWaterMaskTex;
  uniform vec2 uInvGridSize;
  uniform float uTime;

  varying vec2 vGridUv;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying float vDepth;
  varying float vFoam;
  varying float vSpeed;
  varying vec3 vSurfaceNormal;

  float deckHalfBoundV(float lz) {
    if (lz >= -294.0) return 34.0;
    if (lz >= -344.0) {
      float t = (-294.0 - lz) / 50.0;
      return 34.0 * (1.0 - t * 0.25);
    }
    float t = min(1.0, (-344.0 - lz) / 44.0);
    return 34.0 * 0.75 * (1.0 - t * 0.76);
  }

  float inRampShaftV(vec2 xz) {
    if (abs(xz.x) < 7.8 && ((xz.y < 216.5 && xz.y > 179.5) || (xz.y < -79.5 && xz.y > -116.5))) {
      return 1.0;
    }
    return 0.0;
  }

  void main() {
    vGridUv = uv;
    vec4 texSample = texture2D(uWaterMaskTex, uv);
    float depth = texSample.r * 2.2;
    vFoam = texSample.g;
    vSpeed = texSample.a;

    // Finite-difference slope normal from neighbor shallow-water depths
    float dL = texture2D(uWaterMaskTex, uv - vec2(uInvGridSize.x, 0.0)).r * 2.2;
    float dR = texture2D(uWaterMaskTex, uv + vec2(uInvGridSize.x, 0.0)).r * 2.2;
    float dD = texture2D(uWaterMaskTex, uv - vec2(0.0, uInvGridSize.y)).r * 2.2;
    float dU = texture2D(uWaterMaskTex, uv + vec2(0.0, uInvGridSize.y)).r * 2.2;

    float cellDx = 68.0 * uInvGridSize.x;
    float cellDz = 648.0 * uInvGridSize.y;
    vec3 localN = normalize(vec3((dL - dR) / max(0.2, 2.0 * cellDx), 1.0, (dU - dD) / max(0.2, 2.0 * cellDz)));

    // Convert mesh-local pos (centered at z=-4) to ship-local coordinates
    vec3 shipLocal = position + vec3(0.0, 0.0, -4.0);
    float boundX = deckHalfBoundV(shipLocal.z);
    float insideValidDeck = step(abs(shipLocal.x), boundX - 0.3) * (1.0 - inRampShaftV(shipLocal.xz));

    float effDepth = depth * insideValidDeck;
    vDepth = effDepth;

    vec3 pos = position;
    float crestRipple = effDepth > 0.015
      ? sin(pos.x * 1.45 + uTime * 8.2) * cos(pos.z * 1.15 - uTime * 6.4) * 0.032 * min(1.0, effDepth * 2.2)
      : 0.0;
    pos.y = effDepth > 0.010 ? effDepth + 0.035 + crestRipple : -0.35;

    vLocalPos = vec3(shipLocal.x, pos.y, shipLocal.z);
    vSurfaceNormal = normalize((modelMatrix * vec4(localN, 0.0)).xyz);
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const DECK_WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCameraPos;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uLightning;
  uniform vec3 uLightningDir;
  uniform vec3 uDeckLights[4];

  varying vec2 vGridUv;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying float vDepth;
  varying float vFoam;
  varying float vSpeed;
  varying vec3 vSurfaceNormal;

  float deckHalfBoundF(float lz) {
    if (lz >= -294.0) return 34.0;
    if (lz >= -344.0) {
      float t = (-294.0 - lz) / 50.0;
      return 34.0 * (1.0 - t * 0.25);
    }
    float t = min(1.0, (-344.0 - lz) / 44.0);
    return 34.0 * 0.75 * (1.0 - t * 0.76);
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 41.9);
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

  float fbmDeck(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      s += a * noise2(p);
      p = p * 2.09 + vec2(3.1, -2.7);
      a *= 0.5;
    }
    return s;
  }

  void main() {
    // Hard deck-only seal: never draw outside deck rim or across open Below-Deck ramp holes
    float boundX = deckHalfBoundF(vLocalPos.z);
    if (vDepth < 0.018 || abs(vLocalPos.x) > boundX - 0.35 || vLocalPos.z < -327.0 || vLocalPos.z > 318.0) {
      discard;
    }
    if (abs(vLocalPos.x) < 7.8 && ((vLocalPos.z < 216.5 && vLocalPos.z > 179.5) || (vLocalPos.z < -79.5 && vLocalPos.z > -116.5))) {
      discard;
    }

    vec3 viewVec = uCameraPos - vWorldPos;
    float viewDist = length(viewVec);
    vec3 V = viewVec / max(viewDist, 0.001);

    float nA = fbmDeck(vLocalPos.xz * 0.52 + vec2(uTime * 1.15, -uTime * 0.65));
    float nB = fbmDeck(vLocalPos.xz * 1.45 - vec2(uTime * 0.85, uTime * 1.45));
    vec3 ripple = vec3((nA - 0.5) * 0.30 + (nB - 0.5) * 0.24, 0.0, (nB - 0.5) * 0.30 - (nA - 0.5) * 0.22);
    vec3 N = normalize(vSurfaceNormal + ripple);

    float NdotV = max(dot(N, V), 0.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);

    vec3 deepSea = vec3(0.025, 0.14, 0.17);
    vec3 shallowTeal = vec3(0.08, 0.28, 0.31);
    vec3 bodyColor = mix(shallowTeal, deepSea, clamp(vDepth * 0.85, 0.0, 1.0));

    vec3 R = reflect(-V, N);
    float skyGrad = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 skyReflect = mix(vec3(0.14, 0.22, 0.28), vec3(0.04, 0.08, 0.12), skyGrad)
      + vec3(0.48, 0.60, 0.74) * uLightning;

    vec3 color = mix(bodyColor, skyReflect, clamp(fresnel * 0.84, 0.0, 0.92));

    vec3 moonDir = normalize(vec3(-0.35, 0.60, -0.72));
    float moonSpec = pow(max(dot(N, normalize(moonDir + V)), 0.0), 72.0) * 0.95;
    color += vec3(0.50, 0.65, 0.78) * moonSpec;

    if (uLightning > 0.01) {
      float boltSpec = pow(max(dot(N, normalize(uLightningDir + V)), 0.0), 34.0) * uLightning * 2.8;
      color += vec3(0.80, 0.92, 1.0) * boltSpec;
    }

    for (int i = 0; i < 4; i++) {
      vec3 lp = uDeckLights[i];
      vec3 toLight = lp - vWorldPos;
      float d = length(toLight);
      if (d < 130.0) {
        vec3 L = toLight / max(d, 0.01);
        float atten = 1.0 / (1.0 + 0.0022 * d * d);
        float specShip = pow(max(dot(N, normalize(L + V)), 0.0), 34.0) * atten * 3.8;
        float diffShip = max(dot(N, L), 0.0) * atten * 0.45;
        color += vec3(1.0, 0.74, 0.38) * (specShip + diffShip);
      }
    }

    // Crisp bubbly whitewater foam along shallow advancing edge + steep crests
    float slopeFoam = smoothstep(0.09, 0.42, 1.0 - vSurfaceNormal.y);
    float shorelineFoam = smoothstep(0.018, 0.055, vDepth) * (1.0 - smoothstep(0.08, 0.25, vDepth));
    float churnPattern = fbmDeck(vLocalPos.xz * 0.76 + vec2(uTime * 0.95, uTime * 0.35));
    float foamAmt = clamp((vFoam * 1.1 + slopeFoam * 0.85 + shorelineFoam * 0.9 + vSpeed * 0.32) * (0.45 + 0.85 * churnPattern), 0.0, 1.0);
    vec3 foamShade = vec3(0.78, 0.87, 0.91) * (0.65 + 0.35 * N.y) + vec3(0.32, 0.42, 0.52) * uLightning;
    color = mix(color, foamShade, foamAmt * 0.88);

    float edgeFade = smoothstep(0.018, 0.095, vDepth);
    float beerAlpha = 1.0 - exp(-vDepth * 2.8);
    float alpha = clamp(edgeFade * max(beerAlpha, foamAmt * 0.88), 0.0, 0.94);

    float fogFactor = 1.0 - exp(-pow(viewDist * uFogDensity, 2.0));
    vec3 fogTint = uFogColor + vec3(0.28, 0.36, 0.45) * uLightning;
    color = mix(color, fogTint, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, alpha);
  }
`;

export class DeckWaterSimulation {
  constructor(vesselGroup, effectCallbacks = {}) {
    this.nx = WATER_GRID_NX;
    this.nz = WATER_GRID_NZ;
    this.dx = WATER_SPAN_X / (this.nx - 1);
    this.dz = WATER_SPAN_Z / (this.nz - 1);
    const total = this.nx * this.nz;

    this.depth = new Float32Array(total);
    this.nextDepth = new Float32Array(total);
    this.velX = new Float32Array(total);
    this.velZ = new Float32Array(total);
    this.nextVelX = new Float32Array(total);
    this.nextVelZ = new Float32Array(total);
    this.foam = new Float32Array(total);
    this.nextFoam = new Float32Array(total);
    this.wetness = new Float32Array(total);
    this.cellZone = new Uint8Array(total); // 0=ramp opening, 1=deck floor, 2=wall/outside hull, 3=breach spillway

    this.spawnSplash = effectCallbacks.spawnSplash || (() => {});
    this.spawnSpray = effectCallbacks.spawnSprayParticle || (() => {});

    this.buildDeckMaskLayout();

    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        const k = j * this.nx + i;
        const x = WATER_MIN_X + i * this.dx;
        const z = WATER_MIN_Z + j * this.dz;
        const puddle = 0.5 + 0.5 * Math.sin(x * 0.24 + z * 0.13) * Math.cos(x * 0.17 - z * 0.21);
        this.wetness[k] = 0.34 + puddle * 0.42;
      }
    }

    this.texBytes = new Uint8Array(total * 4);
    this.maskTex = new THREE.DataTexture(this.texBytes, this.nx, this.nz, THREE.RGBAFormat);
    this.maskTex.minFilter = THREE.LinearFilter;
    this.maskTex.magFilter = THREE.LinearFilter;
    this.maskTex.wrapS = THREE.ClampToEdgeWrapping;
    this.maskTex.wrapT = THREE.ClampToEdgeWrapping;
    this.maskTex.needsUpdate = true;

    this.uniforms = {
      uWaterMaskTex: { value: this.maskTex },
      uInvGridSize: { value: new THREE.Vector2(1 / this.nx, 1 / this.nz) },
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() },
      uFogColor: { value: new THREE.Color(0x16222a) },
      uFogDensity: { value: 0.00095 },
      uLightning: { value: 0 },
      uLightningDir: { value: new THREE.Vector3(0.4, 0.7, -0.6).normalize() },
      uDeckLights: {
        value: [
          new THREE.Vector3(0, 34, 110),
          new THREE.Vector3(0, 34, 30),
          new THREE.Vector3(0, 34, -55),
          new THREE.Vector3(0, 34, -140),
        ],
      },
    };

    const waterGeom = new THREE.PlaneGeometry(WATER_SPAN_X, WATER_SPAN_Z, this.nx - 1, this.nz - 1);
    waterGeom.rotateX(-Math.PI / 2);
    const waterMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: DECK_WATER_VERTEX_SHADER,
      fragmentShader: DECK_WATER_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
    });

    this.waterSurface = new THREE.Mesh(waterGeom, waterMat);
    this.waterSurface.position.set(0, DECK_Y, (WATER_MIN_Z + WATER_MAX_Z) * 0.5);
    this.waterSurface.frustumCulled = false;
    vesselGroup.add(this.waterSurface);

    this._localPt = new THREE.Vector3();
    this._sprayAccum = 0;
  }

  buildDeckMaskLayout() {
    for (let j = 0; j < this.nz; j++) {
      const z = WATER_MIN_Z + j * this.dz;
      const halfW = evaluateDeckLocalBounds(z);
      const bulwarkSolid = queryBulwarkAt(z);

      for (let i = 0; i < this.nx; i++) {
        const x = WATER_MIN_X + i * this.dx;
        const ax = Math.abs(x);
        const k = j * this.nx + i;

        if (z > 317.5 || z < -326.5) {
          this.cellZone[k] = 2;
          continue;
        }
        if (ax > halfW - 0.4) {
          this.cellZone[k] = 2; // Strictly outside tapered bow/deck hull edge -> keep dry/sealed!
          continue;
        }
        if (
          ax < BELOW_RAMP_HALF_W &&
          ((z < BELOW_AFT_RAMP_Z_START && z > BELOW_AFT_RAMP_Z_END) ||
            (z < BELOW_FWD_RAMP_Z_START && z > BELOW_FWD_RAMP_Z_END))
        ) {
          this.cellZone[k] = 0;
          continue;
        }
        if (ax >= halfW - 1.65) {
          this.cellZone[k] = bulwarkSolid ? 2 : 3;
          continue;
        }
        this.cellZone[k] = 1;
      }
    }
  }

  worldLocalToCell(lx, lz) {
    const fi = ((lx - WATER_MIN_X) / WATER_SPAN_X) * (this.nx - 1);
    const fj = ((lz - WATER_MIN_Z) / WATER_SPAN_Z) * (this.nz - 1);
    return {
      i: Math.max(0, Math.min(this.nx - 1, Math.round(fi))),
      j: Math.max(0, Math.min(this.nz - 1, Math.round(fj))),
    };
  }

  injectWaveOvertop(lx, lz, overflowMeters, inwardVx, inwardVz, dt) {
    const deckHalf = evaluateDeckLocalBounds(lz);
    const safeEdge = Math.max(2.0, deckHalf - 2.6);
    const landedX = Math.abs(lx) > safeEdge ? Math.sign(lx) * safeEdge : lx;
    const { i, j } = this.worldLocalToCell(landedX, lz);
    const addH = Math.min(0.85, overflowMeters * dt * 2.8);

    for (let dj = -2; dj <= 2; dj++) {
      const jj = j + dj;
      if (jj < 1 || jj >= this.nz - 1) continue;
      for (let di = -2; di <= 2; di++) {
        const ii = i + di;
        if (ii < 1 || ii >= this.nx - 1) continue;
        const k = jj * this.nx + ii;
        if (this.cellZone[k] !== 1) continue;
        const falloff = Math.exp(-(di * di * 0.48 + dj * dj * 0.34));
        const dH = addH * falloff;
        const prevH = this.depth[k];
        const nextH = Math.min(2.6, prevH + dH);
        const wPrev = prevH / Math.max(0.001, nextH);
        const wNew = dH / Math.max(0.001, nextH);
        this.velX[k] = THREE.MathUtils.clamp(this.velX[k] * wPrev + inwardVx * wNew, -20, 20);
        this.velZ[k] = THREE.MathUtils.clamp(this.velZ[k] * wPrev + inwardVz * wNew, -20, 20);
        this.depth[k] = nextH;
        this.foam[k] = Math.min(1.0, this.foam[k] + dH * 1.75);
        this.wetness[k] = 1.0;
      }
    }
  }

  sampleDeckWater(lx, lz) {
    const fi = THREE.MathUtils.clamp(((lx - WATER_MIN_X) / WATER_SPAN_X) * (this.nx - 1), 0, this.nx - 1.001);
    const fj = THREE.MathUtils.clamp(((lz - WATER_MIN_Z) / WATER_SPAN_Z) * (this.nz - 1), 0, this.nz - 1.001);
    const i0 = Math.floor(fi);
    const j0 = Math.floor(fj);
    const tx = fi - i0;
    const tz = fj - j0;

    const k00 = j0 * this.nx + i0;
    const k10 = k00 + 1;
    const k01 = k00 + this.nx;
    const k11 = k01 + 1;

    const w00 = (1 - tx) * (1 - tz);
    const w10 = tx * (1 - tz);
    const w01 = (1 - tx) * tz;
    const w11 = tx * tz;

    return {
      depth: this.depth[k00] * w00 + this.depth[k10] * w10 + this.depth[k01] * w01 + this.depth[k11] * w11,
      vx: this.velX[k00] * w00 + this.velX[k10] * w10 + this.velX[k01] * w01 + this.velX[k11] * w11,
      vz: this.velZ[k00] * w00 + this.velZ[k10] * w10 + this.velZ[k01] * w01 + this.velZ[k11] * w11,
      wetness: this.wetness[k00] * w00 + this.wetness[k10] * w10 + this.wetness[k01] * w01 + this.wetness[k11] * w11,
    };
  }

  step(dt, time, buoyancy, vesselGroup, camera, lightningPower, lightningDir) {
    const subSteps = 2;
    const hDt = Math.min(dt, 0.035) / subSteps;

    // 1) Localized deck splash & front bow pitch-down wave entries ONLY
    const entries = buoyancy.deckSplashEntries || buoyancy.overtopEvents || [];
    for (let o = 0; o < entries.length; o++) {
      const ev = entries[o];
      this.injectWaveOvertop(ev.lx, ev.lz, ev.overflow, ev.inwardVx, ev.inwardVz, dt);
    }

    // 2) Ship tilt & inertial acceleration acting on deck water
    const gravTiltX = -15.5 * Math.sin(buoyancy.roll) - (buoyancy.swayAccelX || 0) * 0.85;
    const gravTiltZ = 15.5 * Math.sin(buoyancy.pitch) - (buoyancy.swayAccelZ || 0) * 0.85;
    const waveGravity = 9.81;

    this._sprayAccum += dt;
    const sprayTickReady = this._sprayAccum > 0.08;
    if (sprayTickReady) this._sprayAccum = 0;

    for (let stepIdx = 0; stepIdx < subSteps; stepIdx++) {
      for (let j = 1; j < this.nz - 1; j++) {
        for (let i = 1; i < this.nx - 1; i++) {
          const k = j * this.nx + i;
          const zone = this.cellZone[k];
          if (zone === 2) {
            this.nextVelX[k] = 0;
            this.nextVelZ[k] = 0;
            continue;
          }

          const h = this.depth[k];
          if (h < 0.004) {
            this.nextVelX[k] = 0;
            this.nextVelZ[k] = 0;
            continue;
          }

          const hL = this.cellZone[k - 1] === 2 ? h : this.depth[k - 1];
          const hR = this.cellZone[k + 1] === 2 ? h : this.depth[k + 1];
          const hD = this.cellZone[k - this.nx] === 2 ? h : this.depth[k - this.nx];
          const hU = this.cellZone[k + this.nx] === 2 ? h : this.depth[k + this.nx];

          const dhdx = (hR - hL) / (2 * this.dx);
          const dhdz = (hU - hD) / (2 * this.dz);

          const drag = Math.exp(-0.72 * hDt);
          let vx = (this.velX[k] + (-waveGravity * dhdx + gravTiltX) * hDt) * drag;
          let vz = (this.velZ[k] + (-waveGravity * dhdz + gravTiltZ) * hDt) * drag;

          const spd = Math.hypot(vx, vz);
          if (spd > 20.0) {
            vx = (vx / spd) * 20.0;
            vz = (vz / spd) * 20.0;
          }
          this.nextVelX[k] = vx;
          this.nextVelZ[k] = vz;
        }
      }

      for (let j = 1; j < this.nz - 1; j++) {
        for (let i = 1; i < this.nx - 1; i++) {
          const k = j * this.nx + i;
          const zone = this.cellZone[k];
          if (zone === 2) {
            this.nextDepth[k] = 0;
            this.nextFoam[k] = 0;
            this.velX[k] = 0;
            this.velZ[k] = 0;
            continue;
          }

          const hC = this.depth[k];
          const vx = this.nextVelX[k];
          const vz = this.nextVelZ[k];

          const uL = this.nextVelX[k - 1];
          const uR = this.nextVelX[k + 1];
          const vD = this.nextVelZ[k - this.nx];
          const vU = this.nextVelZ[k + this.nx];

          const inL = uL > 0 ? this.depth[k - 1] * uL * (hDt / this.dx) : 0;
          const outL = vx < 0 ? hC * -vx * (hDt / this.dx) : 0;
          const inR = uR < 0 ? this.depth[k + 1] * -uR * (hDt / this.dx) : 0;
          const outR = vx > 0 ? hC * vx * (hDt / this.dx) : 0;

          const inD = vD > 0 ? this.depth[k - this.nx] * vD * (hDt / this.dz) : 0;
          const outD = vz < 0 ? hC * -vz * (hDt / this.dz) : 0;
          const inU = vU < 0 ? this.depth[k + this.nx] * -vU * (hDt / this.dz) : 0;
          const outU = vz > 0 ? hC * vz * (hDt / this.dz) : 0;

          const totalOut = outL + outR + outD + outU;
          const outScale = totalOut > hC * 0.92 && totalOut > 1e-6 ? (hC * 0.92) / totalOut : 1.0;

          const totalIn = inL + inR + inD + inU;
          const hAfterOut = hC - totalOut * outScale;
          let nextH = hAfterOut + totalIn;

          const hAvg = 0.25 * (this.depth[k - 1] + this.depth[k + 1] + this.depth[k - this.nx] + this.depth[k + this.nx]);
          if (nextH > 0.002 || hAvg > 0.02) {
            nextH = nextH * 0.97 + hAvg * 0.03;
          }

          let momX = hAfterOut * vx + inL * uL + inR * uR + inD * this.nextVelX[k - this.nx] + inU * this.nextVelX[k + this.nx];
          let momZ = hAfterOut * vz + inD * vD + inU * vU + inL * this.nextVelZ[k - 1] + inR * this.nextVelZ[k + 1];

          if (zone === 0) {
            nextH *= Math.exp(-4.0 * hDt);
          } else if (zone === 3) {
            if (sprayTickReady && nextH > 0.12 && Math.random() < 0.24) {
              const lx = WATER_MIN_X + i * this.dx;
              const lz = WATER_MIN_Z + j * this.dz;
              this._localPt.set(lx, DECK_Y + 0.4, lz).applyMatrix4(vesselGroup.matrixWorld);
              this.spawnSpray(this._localPt.x, this._localPt.y, this._localPt.z, Math.sign(lx) * 5.5, 1.5, 2.0, 0.7);
            }
            nextH *= Math.exp(-4.6 * hDt);
          }

          // Steady deck scupper drainage keeps 2.5D pools localized to bow/splash zones
          nextH = Math.max(0, Math.min(2.6, nextH * Math.exp(-0.14 * hDt) - hDt * 0.08));
          this.nextDepth[k] = nextH;

          if (nextH > 0.003) {
            const invH = 1 / Math.max(nextH, hAfterOut + totalIn, 0.003);
            this.velX[k] = THREE.MathUtils.clamp(momX * invH, -20, 20);
            this.velZ[k] = THREE.MathUtils.clamp(momZ * invH, -20, 20);
          } else {
            this.velX[k] = 0;
            this.velZ[k] = 0;
          }

          const effVx = this.velX[k];
          const effVz = this.velZ[k];
          const srcI = Math.max(0, Math.min(this.nx - 1, Math.round(i - (effVx * hDt) / this.dx)));
          const srcJ = Math.max(0, Math.min(this.nz - 1, Math.round(j - (effVz * hDt) / this.dz)));
          const advFoam = this.foam[srcJ * this.nx + srcI];
          const shearGen = Math.min(0.45, Math.hypot(effVx, effVz) * 0.025) * (nextH > 0.05 ? 1 : 0);
          this.nextFoam[k] = Math.min(1.0, (advFoam + shearGen * hDt * 4.5) * Math.exp(-0.55 * hDt));
        }
      }

      this.depth.set(this.nextDepth);
      this.foam.set(this.nextFoam);
    }

    const dryRate = Math.exp(-0.08 * dt);
    const rainFloor = 0.36;
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        const k = j * this.nx + i;
        const h = this.depth[k];
        if (h > 0.015) {
          this.wetness[k] = 1.0;
        } else {
          this.wetness[k] = Math.max(rainFloor, this.wetness[k] * dryRate);
        }

        const texIdx = ((this.nz - 1 - j) * this.nx + i) * 4;
        this.texBytes[texIdx] = Math.min(255, Math.round((h / 2.2) * 255));
        this.texBytes[texIdx + 1] = Math.min(255, Math.round(this.foam[k] * 255));
        this.texBytes[texIdx + 2] = Math.min(255, Math.round(this.wetness[k] * 255));
        const spdNorm = Math.min(1, Math.hypot(this.velX[k], this.velZ[k]) / 14.0);
        this.texBytes[texIdx + 3] = Math.min(255, Math.round(spdNorm * 255));
      }
    }
    this.maskTex.needsUpdate = true;

    this.uniforms.uTime.value = time;
    if (camera) {
      this.uniforms.uCameraPos.value.copy(camera.position);
    }
    this.uniforms.uLightning.value = lightningPower;
    if (lightningDir) {
      this.uniforms.uLightningDir.value.copy(lightningDir);
    }
    if (vesselGroup) {
      vesselGroup.updateMatrixWorld();
      const lightZ = [240, 80, -80, -240];
      for (let i = 0; i < 4; i++) {
        this.uniforms.uDeckLights.value[i].set(0, 34, lightZ[i]).applyMatrix4(vesselGroup.matrixWorld);
      }
    }
  }
}
