// ShallowWater25D.js — Dynamic storm rain & sea-spray Wetness Mask engine for the 68m x 310m deck.
// Generates a live GPU RGBA DataTexture encoding surface dampness & puddle sheen across steel plating
// while keeping ocean water strictly outside the hull (zero water allowed on deck).

import * as THREE from 'three';
import {
  DECK_HALF_WIDTH,
  BELOW_AFT_RAMP_Z_START,
  BELOW_AFT_RAMP_Z_END,
  BELOW_FWD_RAMP_Z_START,
  BELOW_FWD_RAMP_Z_END,
  BELOW_RAMP_HALF_W,
  evaluateDeckLocalBounds,
} from './CargoVesselWorld.js';

export const WATER_GRID_NX = 48;
export const WATER_GRID_NZ = 160;
export const WATER_MIN_X = -DECK_HALF_WIDTH;
export const WATER_MAX_X = DECK_HALF_WIDTH;
export const WATER_MIN_Z = -160.0;
export const WATER_MAX_Z = 150.0;
export const WATER_SPAN_X = WATER_MAX_X - WATER_MIN_X; // 68m
export const WATER_SPAN_Z = WATER_MAX_Z - WATER_MIN_Z; // 310m

export class DeckWaterSimulation {
  constructor(vesselGroup, effectCallbacks = {}) {
    this.nx = WATER_GRID_NX;
    this.nz = WATER_GRID_NZ;
    this.dx = WATER_SPAN_X / (this.nx - 1);
    this.dz = WATER_SPAN_Z / (this.nz - 1);
    const total = this.nx * this.nz;

    this.depth = new Float32Array(total);
    this.velX = new Float32Array(total);
    this.velZ = new Float32Array(total);
    this.wetness = new Float32Array(total);
    this.cellZone = new Uint8Array(total); // 0=ramp opening, 1=deck steel
    this.vesselGroup = vesselGroup;
    this.spawnSplash = effectCallbacks.spawnSplash || (() => {});

    for (let j = 0; j < this.nz; j++) {
      const z = WATER_MIN_Z + j * this.dz;
      const halfW = evaluateDeckLocalBounds(z);
      for (let i = 0; i < this.nx; i++) {
        const x = WATER_MIN_X + i * this.dx;
        const ax = Math.abs(x);
        const k = j * this.nx + i;
        if (
          ax < BELOW_RAMP_HALF_W &&
          ((z < BELOW_AFT_RAMP_Z_START && z > BELOW_AFT_RAMP_Z_END) ||
            (z < BELOW_FWD_RAMP_Z_START && z > BELOW_FWD_RAMP_Z_END))
        ) {
          this.cellZone[k] = 0;
        } else if (ax <= halfW) {
          this.cellZone[k] = 1;
        }
        const puddle = 0.5 + 0.5 * Math.sin(x * 0.24 + z * 0.13) * Math.cos(x * 0.17 - z * 0.21);
        this.wetness[k] = 0.36 + puddle * 0.44;
      }
    }

    // Live RGBA DataTexture uploaded to CargoVesselWorld shaders (channel B = Wetness Mask)
    this.texBytes = new Uint8Array(total * 4);
    this.maskTex = new THREE.DataTexture(this.texBytes, this.nx, this.nz, THREE.RGBAFormat);
    this.maskTex.minFilter = THREE.LinearFilter;
    this.maskTex.magFilter = THREE.LinearFilter;
    this.maskTex.wrapS = THREE.ClampToEdgeWrapping;
    this.maskTex.wrapT = THREE.ClampToEdgeWrapping;
    this.maskTex.needsUpdate = true;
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
      depth: 0,
      vx: 0,
      vz: 0,
      wetness: this.wetness[k00] * w00 + this.wetness[k10] * w10 + this.wetness[k01] * w01 + this.wetness[k11] * w11,
    };
  }

  step(dt, time, buoyancy) {
    const rollLean = buoyancy ? Math.sin(buoyancy.roll) : 0;
    const pitchLean = buoyancy ? Math.sin(buoyancy.pitch) : 0;
    const blend = Math.min(1, dt * 1.4);

    for (let j = 0; j < this.nz; j++) {
      const z = WATER_MIN_Z + j * this.dz;
      for (let i = 0; i < this.nx; i++) {
        const x = WATER_MIN_X + i * this.dx;
        const k = j * this.nx + i;

        // Rain-slicked puddle pattern & subtle tilt-driven wet sheen drift (zero standing water)
        const driftX = x + rollLean * 6.5 - time * 1.1;
        const driftZ = z - pitchLean * 8.0 - time * 0.45;
        const sheetWave = 0.5 + 0.5 * Math.sin(driftX * 0.19 + driftZ * 0.09) * Math.cos(driftX * 0.14 - driftZ * 0.17);
        const rimMist = Math.max(0, (Math.abs(x) - 24.5) / 9.5) * 0.25;
        const targetWet = this.cellZone[k] === 0 ? 0.32 : Math.min(0.95, 0.36 + sheetWave * 0.44 + rimMist);
        this.wetness[k] += (targetWet - this.wetness[k]) * blend;

        const texIdx = ((this.nz - 1 - j) * this.nx + i) * 4;
        this.texBytes[texIdx] = 0;
        this.texBytes[texIdx + 1] = 0;
        this.texBytes[texIdx + 2] = Math.min(255, Math.round(this.wetness[k] * 255));
        this.texBytes[texIdx + 3] = 0;
      }
    }
    this.maskTex.needsUpdate = true;
  }
}
