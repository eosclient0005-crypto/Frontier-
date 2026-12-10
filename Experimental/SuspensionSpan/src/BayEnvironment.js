// BayEnvironment.js — Coastal strait water (TSL WebGPU shader with animated multi-wave normals
// and sunlit glitter), sky dome environment reflection texture, rocky shore headlands at both
// bridge ends, harbor city skyline silhouette, and passing ocean cargo freighters below the span.

import * as THREE from '../vendor/three.webgpu.js';
import {
  positionLocal,
  positionWorld,
  time as tslTime,
  sin,
  cos,
  mix,
  vec3,
  float,
  normalize,
  dot,
  pow,
  max,
  clamp,
  smoothstep,
  cameraPosition,
} from '../vendor/three.tsl.js';
import { createSeededRng } from './SpanTextures.js';

function constructCoastalSkyCanvas() {
  if (typeof document === 'undefined') return new THREE.Texture();
  const w = 1024;
  const h = 512;
  const canvasEl = document.createElement('canvas');
  canvasEl.width = w;
  canvasEl.height = h;
  const ctx = canvasEl.getContext('2d');

  // Atmospheric coastal late-afternoon sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0.0, '#1f456e');
  skyGrad.addColorStop(0.28, '#467ba8');
  skyGrad.addColorStop(0.46, '#9fc2d8');
  skyGrad.addColorStop(0.51, '#f3d3ad'); // Warm golden horizon band
  skyGrad.addColorStop(0.56, '#658091'); // Water reflection band
  skyGrad.addColorStop(1.0, '#162d3d');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft sunlit coastal cloud wisps above horizon
  const rng = createSeededRng(4207);
  for (let c = 0; c < 65; c++) {
    const cx = rng() * w;
    const cy = h * (0.24 + rng() * 0.22);
    const rx = 50 + rng() * 140;
    const ry = 6 + rng() * 18;
    const cGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
    const warmCloud = cy > h * 0.39;
    cGrad.addColorStop(0, warmCloud ? 'rgba(255, 232, 200, 0.34)' : 'rgba(244, 249, 255, 0.26)');
    cGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cGrad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Solar aureole glow centered around azimuth sun direction
  const sunX = w * 0.72;
  const sunY = h * 0.42;
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 175);
  sunHalo.addColorStop(0.0, 'rgba(255, 251, 232, 1.0)');
  sunHalo.addColorStop(0.08, 'rgba(255, 232, 185, 0.85)');
  sunHalo.addColorStop(0.38, 'rgba(255, 198, 134, 0.28)');
  sunHalo.addColorStop(1.0, 'rgba(255, 198, 134, 0)');
  ctx.fillStyle = sunHalo;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvasEl);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

export class BayEnvironment {
  constructor(scene, blueprint) {
    this.scene = scene;
    this.blueprint = blueprint;
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'BayEnvironmentRoot';
    scene.add(this.rootGroup);

    this.vessels = [];
    this.skyTex = constructCoastalSkyCanvas();

    this.constructWaterSurface();
    this.constructCoastalHeadlands();
    this.constructChannelFreighters();
  }

  constructWaterSurface() {
    // TSL-authored coastal strait ocean material compatible natively with WebGPURenderer + WebGL2 fallback
    const waterMat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.14,
      metalness: 0.72,
    });

    const lp = positionLocal;
    const wp = positionWorld;
    const w1 = sin(lp.x.mul(0.042).add(lp.z.mul(0.025)).add(tslTime.mul(1.15)));
    const w2 = cos(lp.x.mul(-0.031).add(lp.z.mul(0.068)).sub(tslTime.mul(0.95)));
    const w3 = sin(lp.x.mul(0.115).sub(lp.z.mul(0.095)).add(tslTime.mul(1.85)));
    const w4 = cos(lp.x.mul(0.24).add(lp.z.mul(0.21)).sub(tslTime.mul(2.4)));

    const heightDisp = w1.mul(0.45).add(w2.mul(0.32)).add(w3.mul(0.12));
    waterMat.positionNode = lp.add(vec3(0, heightDisp, 0));

    // Analytic wave slope normal for crisp sunlit ocean shimmer
    const dx = cos(lp.x.mul(0.042).add(lp.z.mul(0.025)).add(tslTime.mul(1.15)))
      .mul(0.032)
      .add(cos(lp.x.mul(0.115).sub(lp.z.mul(0.095)).add(tslTime.mul(1.85))).mul(0.028))
      .add(sin(lp.x.mul(0.24).add(lp.z.mul(0.21)).sub(tslTime.mul(2.4))).mul(0.018));
    const dz = sin(lp.x.mul(-0.031).add(lp.z.mul(0.068)).sub(tslTime.mul(0.95)))
      .mul(-0.034)
      .add(cos(lp.x.mul(0.115).sub(lp.z.mul(0.095)).add(tslTime.mul(1.85))).mul(-0.024));

    const waveNormal = normalize(vec3(dx.negate(), float(1.0), dz.negate()));
    const viewDir = normalize(cameraPosition.sub(wp));
    const sunDir = normalize(vec3(0.55, 0.34, -0.76));
    const halfVec = normalize(viewDir.add(sunDir));

    const fresnel = pow(float(1.0).sub(clamp(dot(viewDir, waveNormal), 0.0, 1.0)), 4.0);
    const specGlitter = pow(max(dot(waveNormal, halfVec), 0.0), 140.0).mul(1.9);
    const crestFoam = smoothstep(0.62, 0.92, w1.mul(0.4).add(w2.mul(0.4)).add(w4.mul(0.2)));

    const deepTeal = vec3(0.035, 0.14, 0.19);
    const skyReflect = vec3(0.42, 0.56, 0.68);
    const foamTint = vec3(0.74, 0.84, 0.89);

    const deepWater = mix(deepTeal, skyReflect, fresnel.mul(0.72));
    const waterWithFoam = mix(deepWater, foamTint, crestFoam.mul(0.28));
    waterMat.colorNode = waterWithFoam;
    waterMat.emissiveNode = vec3(1.0, 0.86, 0.64).mul(specGlitter.mul(0.45));

    const waterGeo = new THREE.PlaneGeometry(5400, 5400, 128, 128);
    waterGeo.rotateX(-Math.PI * 0.5);
    const waterSurface = new THREE.Mesh(waterGeo, waterMat);
    waterSurface.position.y = 0;
    waterSurface.receiveShadow = true;
    this.rootGroup.add(waterSurface);
  }

  constructCoastalHeadlands() {
    const { anchorZ, approachEndZ } = this.blueprint;
    const rng = createSeededRng(this.blueprint.seed ^ 0x4b12);

    const cliffMat = new THREE.MeshStandardMaterial({
      color: 0x5c5b52,
      roughness: 0.92,
      metalness: 0.04,
    });
    const turfMat = new THREE.MeshStandardMaterial({
      color: 0x3b5934,
      roughness: 0.9,
      metalness: 0.02,
    });
    const cityMat = new THREE.MeshStandardMaterial({
      color: 0x626b75,
      roughness: 0.65,
      metalness: 0.25,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x7392ad,
      roughness: 0.22,
      metalness: 0.72,
    });

    // Flanking headlands at South (+Z) and North (-Z) shore abutments
    for (const signZ of [-1, 1]) {
      const shoreOriginZ = signZ * (anchorZ + 115);

      // Stepped coastal headland cliffs flanking the highway viaduct
      for (let i = 0; i < 16; i++) {
        const sideX = (i % 2 === 0 ? -1 : 1) * (36 + (i >> 1) * 58 + rng() * 24);
        const bluffH = 26 + rng() * 48;
        const bluffW = 75 + rng() * 65;
        const bluffD = 90 + rng() * 110;
        const bluffZ = shoreOriginZ + signZ * (40 + rng() * 140);

        const rock = new THREE.Mesh(new THREE.BoxGeometry(bluffW, bluffH, bluffD), cliffMat);
        rock.position.set(sideX, bluffH * 0.48 - 4, bluffZ);
        rock.rotation.y = (rng() - 0.5) * 0.35;
        rock.receiveShadow = true;
        this.rootGroup.add(rock);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(bluffW * 0.96, 3.0, bluffD * 0.96), turfMat);
        cap.position.set(sideX, bluffH - 3.2, bluffZ);
        cap.rotation.y = rock.rotation.y;
        this.rootGroup.add(cap);
      }

      // Highway toll / approach embankment plateau under outer approach viaduct
      const embankment = new THREE.Mesh(new THREE.BoxGeometry(110, 38, 220), cliffMat);
      embankment.position.set(0, 14, signZ * (approachEndZ + 90));
      embankment.receiveShadow = true;
      this.rootGroup.add(embankment);
    }

    // Distant coastal city skyline clusters on far North & South bay shores
    for (let b = 0; b < 42; b++) {
      const sideSign = b < 24 ? -1 : 1;
      const bx = (rng() - 0.5) * 1450;
      if (Math.abs(bx) < 95) continue;
      const bz = sideSign * (approachEndZ + 220 + rng() * 480);
      const bw = 22 + rng() * 34;
      const bd = 22 + rng() * 34;
      const bh = 38 + rng() * 135;

      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(bw, bh, bd),
        rng() > 0.45 ? glassMat : cityMat
      );
      bldg.position.set(bx, bh * 0.5, bz);
      this.rootGroup.add(bldg);
    }
  }

  constructChannelFreighters() {
    // Two distant container freighters cruising calmly through the 1 km main channel below
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x202c36, roughness: 0.65, metalness: 0.45 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x7a3428, roughness: 0.72 });
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0xe6ebee, roughness: 0.45 });
    const boxColors = [0xc24928, 0x2f6b94, 0x38784c, 0xd49622];

    const vesselSpecs = [
      { z: -120, x: -340, speed: 6.5, dir: 1 },
      { z: 165, x: 420, speed: 5.2, dir: -1 },
    ];

    for (const vs of vesselSpecs) {
      const shipGroup = new THREE.Group();
      shipGroup.position.set(vs.x, 0.8, vs.z);
      shipGroup.rotation.y = vs.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;

      const hull = new THREE.Mesh(new THREE.BoxGeometry(24, 11, 145), hullMat);
      hull.position.set(0, 4.5, 0);
      const redHull = new THREE.Mesh(new THREE.BoxGeometry(24.4, 3.4, 146), deckMat);
      redHull.position.set(0, 0.6, 0);
      const tower = new THREE.Mesh(new THREE.BoxGeometry(21, 16, 14), cabinMat);
      tower.position.set(0, 17, 56);
      shipGroup.add(hull, redHull, tower);

      for (let row = 0; row < 4; row++) {
        for (let col = -1; col <= 1; col++) {
          const box = new THREE.Mesh(
            new THREE.BoxGeometry(6.2, 6.2, 22),
            new THREE.MeshStandardMaterial({ color: boxColors[(row + col + 4) % 4], roughness: 0.6 })
          );
          box.position.set(col * 6.8, 12.6, -42 + row * 24);
          shipGroup.add(box);
        }
      }

      this.rootGroup.add(shipGroup);
      this.vessels.push({ group: shipGroup, speed: vs.speed, dir: vs.dir });
    }
  }

  update(dt) {
    for (const v of this.vessels) {
      v.group.position.x += v.dir * v.speed * dt;
      if (v.group.position.x > 1600) v.group.position.x = -1600;
      if (v.group.position.x < -1600) v.group.position.x = 1600;
    }
  }

  dispose() {
    this.scene.remove(this.rootGroup);
  }
}
