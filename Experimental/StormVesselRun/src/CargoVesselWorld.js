// CargoVesselWorld.js — Colossal 420m x 68m container vessel: lofted naval hull with bulbous bow,
// twin bronze propellers, recessed steel anchors, 7-tier wheelhouse with exterior stairs & radomes,
// 5 beam-spanning gantry cranes, overhead pipe lashing bridges, breached gunwales, and bow helipad.

import * as THREE from 'three';

export const DECK_Y = 14.2;
export const FORECASTLE_Y = 18.8;
export const DECK_HALF_WIDTH = 34.0;
export const DECK_MIN_Z = -158.0;
export const DECK_MAX_Z = 148.0;
export const FORECASTLE_MIN_Z = -208.0;
export const FORECASTLE_RAMP_Z_START = -158.0;
export const FORECASTLE_RAMP_Z_END = -174.0;

// Bulwark rail intervals along X = +-34.0 (20m wide breached openings let containers fall overboard!)
export const BULWARK_WALLS = [
  { z0: 112, z1: 148 },
  { z0: 56, z1: 92 },
  { z0: 0, z1: 36 },
  { z0: -56, z1: -20 },
  { z0: -112, z1: -76 },
  { z0: -158, z1: -130 },
];

// Crane stanchions, pipe-bridge towers, wheelhouse bulkhead, and forecastle flanking walls
export const DECK_OBSTACLES = [
  // Aft Wheelhouse front bulkhead
  { x0: -31.5, x1: 31.5, z0: 149.0, z1: 192.0, topY: 48.0, category: 'bulkhead' },
  // 5 Gantry Crane outer leg pedestals
  { x0: -34.0, x1: -29.6, z0: 108.0, z1: 116.0, topY: 42.0, category: 'crane' },
  { x0: 29.6, x1: 34.0, z0: 108.0, z1: 116.0, topY: 42.0, category: 'crane' },
  { x0: -34.0, x1: -29.6, z0: 48.0, z1: 56.0, topY: 42.0, category: 'crane' },
  { x0: 29.6, x1: 34.0, z0: 48.0, z1: 56.0, topY: 42.0, category: 'crane' },
  { x0: -34.0, x1: -29.6, z0: -12.0, z1: -4.0, topY: 42.0, category: 'crane' },
  { x0: 29.6, x1: 34.0, z0: -12.0, z1: -4.0, topY: 42.0, category: 'crane' },
  { x0: -34.0, x1: -29.6, z0: -72.0, z1: -64.0, topY: 42.0, category: 'crane' },
  { x0: 29.6, x1: 34.0, z0: -72.0, z1: -64.0, topY: 42.0, category: 'crane' },
  { x0: -34.0, x1: -29.6, z0: -132.0, z1: -124.0, topY: 42.0, category: 'crane' },
  { x0: 29.6, x1: 34.0, z0: -132.0, z1: -124.0, topY: 42.0, category: 'crane' },
  // 3 Overhead Pipe-Catwalk Arch Towers on outer wings
  { x0: -33.2, x1: -30.0, z0: 78.2, z1: 81.8, topY: 28.0, category: 'archLeg' },
  { x0: 30.0, x1: 33.2, z0: 78.2, z1: 81.8, topY: 28.0, category: 'archLeg' },
  { x0: -33.2, x1: -30.0, z0: -39.8, z1: -36.2, topY: 28.0, category: 'archLeg' },
  { x0: 30.0, x1: 33.2, z0: -39.8, z1: -36.2, topY: 28.0, category: 'archLeg' },
  { x0: -33.2, x1: -30.0, z0: -99.8, z1: -96.2, topY: 28.0, category: 'archLeg' },
  { x0: 30.0, x1: 33.2, z0: -99.8, z1: -96.2, topY: 28.0, category: 'archLeg' },
  // Bow Forecastle left/right flanking bulkheads (leaving center ramp x in [-10.5, 10.5] open!)
  { x0: -31.5, x1: -10.5, z0: -174.5, z1: -158.0, topY: FORECASTLE_Y + 0.8, category: 'rampWall' },
  { x0: 10.5, x1: 31.5, z0: -174.5, z1: -158.0, topY: FORECASTLE_Y + 0.8, category: 'rampWall' },
  // Forecastle side heavy anchor windlasses
  { x0: -21.0, x1: -14.5, z0: -198.0, z1: -188.0, topY: FORECASTLE_Y + 3.2, category: 'winch' },
  { x0: 14.5, x1: 21.0, z0: -198.0, z1: -188.0, topY: FORECASTLE_Y + 3.2, category: 'winch' },
];

export function evaluateDeckLocalBounds(z) {
  if (z >= -126) return DECK_HALF_WIDTH;
  if (z >= -174) {
    const t = (-126 - z) / 48;
    return DECK_HALF_WIDTH * (1 - t * 0.25);
  }
  const t = Math.min(1, (-174 - z) / 42);
  return DECK_HALF_WIDTH * 0.75 * (1 - t * 0.76);
}

export function evaluateDeckElevation(x, z) {
  if (z >= FORECASTLE_RAMP_Z_START) {
    return DECK_Y;
  }
  if (z >= FORECASTLE_RAMP_Z_END) {
    if (Math.abs(x) <= 10.5) {
      const t = (FORECASTLE_RAMP_Z_START - z) / (FORECASTLE_RAMP_Z_START - FORECASTLE_RAMP_Z_END);
      return DECK_Y + t * (FORECASTLE_Y - DECK_Y);
    }
    return DECK_Y;
  }
  return FORECASTLE_Y;
}

export function queryBulwarkAt(z) {
  for (let i = 0; i < BULWARK_WALLS.length; i++) {
    const seg = BULWARK_WALLS[i];
    if (z >= seg.z0 && z <= seg.z1) return true;
  }
  return false;
}

function buildLoftedHullGeometry() {
  // 58 longitudinal stations from stern transom (z=+202) to flared bow tip (z=-218) -> 420m overall!
  const zStations = [];
  for (let i = 0; i <= 56; i++) {
    const t = i / 56;
    zStations.push(202 - t * 420);
  }

  const ringCount = 13;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let s = 0; s < zStations.length; s++) {
    const z = zStations[s];
    const u = s / (zStations.length - 1);

    let halfBeam = 34.8;
    let deckHeight = DECK_Y;
    let keelDrop = -10.5;
    let flare = 1.0;

    if (z > 162) {
      const st = (z - 162) / 40;
      halfBeam = 34.8 * (1 - st * 0.26);
      keelDrop = -10.5 + st * 11.8;
      deckHeight = DECK_Y + st * 2.1;
    } else if (z < -118) {
      const bt = Math.min(1, (-118 - z) / 100);
      halfBeam = 34.8 * Math.pow(Math.max(0.02, 1 - bt * 0.96), 0.72);
      deckHeight = DECK_Y + Math.pow(bt, 1.35) * 6.0;
      keelDrop = -10.5 + Math.pow(bt, 2.2) * 12.2;
      flare = 1.0 + bt * 0.42;
    }

    const bulbBoost = z < -196 ? Math.sin(Math.min(1, (-196 - z) / 22) * Math.PI) * 3.4 : 0;

    const ringPts = [
      [-halfBeam * flare, deckHeight],
      [-halfBeam * (0.97 + 0.03 * flare), deckHeight - 4.8],
      [-halfBeam * 0.92, 3.6],
      [-halfBeam * 0.85 - bulbBoost * 0.45, -1.8],
      [-halfBeam * 0.68, keelDrop * 0.78],
      [-halfBeam * 0.34, keelDrop],
      [0, keelDrop - 0.55],
      [halfBeam * 0.34, keelDrop],
      [halfBeam * 0.68, keelDrop * 0.78],
      [halfBeam * 0.85 + bulbBoost * 0.45, -1.8],
      [halfBeam * 0.92, 3.6],
      [halfBeam * (0.97 + 0.03 * flare), deckHeight - 4.8],
      [halfBeam * flare, deckHeight],
    ];

    for (let r = 0; r < ringCount; r++) {
      positions.push(ringPts[r][0], ringPts[r][1], z);
      const v = r <= 6 ? 1 - r / 6 : 1 - (12 - r) / 6;
      uvs.push(u * 6.0, 1.0 - v * 0.92);
    }
  }

  for (let s = 0; s < zStations.length - 1; s++) {
    for (let r = 0; r < ringCount - 1; r++) {
      const a = s * ringCount + r;
      const b = (s + 1) * ringCount + r;
      const c = (s + 1) * ringCount + (r + 1);
      const d = s * ringCount + (r + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function attachWetDeckRainShader(material, stormUniforms) {
  material.customProgramCacheKey = () => 'wet-deck-rain-v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uStormTime = stormUniforms.uTime;
    shader.uniforms.uWashProgress = stormUniforms.uWashProgress;
    shader.uniforms.uWashZ = stormUniforms.uWashZ;
    shader.uniforms.uWashDir = stormUniforms.uWashDir;
    shader.uniforms.uVesselInvTransform = stormUniforms.uVesselInvTransform;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform mat4 uVesselInvTransform;
        varying vec3 vDeckLocalPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vDeckLocalPos = (uVesselInvTransform * modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uStormTime;
        uniform float uWashProgress;
        uniform float uWashZ;
        uniform float uWashDir;
        varying vec3 vDeckLocalPos;

        float hashRain(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        float rainRippleRing(vec2 xz, float time) {
          vec2 cell = floor(xz);
          vec2 local = fract(xz) - 0.5;
          float h = hashRain(cell);
          float cycle = fract(time * 1.45 + h * 7.13);
          vec2 offset = vec2(hashRain(cell + 1.7) - 0.5, hashRain(cell + 9.2) - 0.5) * 0.45;
          float d = length(local - offset);
          return exp(-pow((d - cycle * 0.46) * 18.0, 2.0)) * (1.0 - cycle);
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float ripA = rainRippleRing(vDeckLocalPos.xz * 0.85, uStormTime);
        float ripB = rainRippleRing(vDeckLocalPos.xz * 1.35 + vec2(3.7, 1.9), uStormTime * 1.15);
        float wetWash = 0.0;
        if (uWashProgress > 0.001 && uWashProgress < 1.0) {
          float waveFront = mix(-34.0 * uWashDir, 38.0 * uWashDir, uWashProgress);
          float behindFront = (vDeckLocalPos.x - waveFront) * -uWashDir;
          float bandZ = exp(-pow((vDeckLocalPos.z - uWashZ) / 42.0, 2.0));
          wetWash = smoothstep(-3.0, 6.0, behindFront) * (1.0 - smoothstep(18.0, 44.0, behindFront)) * bandZ * (1.0 - uWashProgress * 0.55);
        }
        float rainGlaze = clamp((ripA + ripB) * 0.35 + wetWash * 0.85, 0.0, 0.92);
        roughnessFactor = mix(roughnessFactor, 0.06, clamp(0.28 + rainGlaze * 0.65, 0.0, 0.95));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.66, 0.72), wetWash * 0.42);`
      );
  };
}

function buildWaveSurgeShaderMaterial(stormUniforms) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: stormUniforms.uTime,
      uAlpha: { value: 0 },
      uFoamShift: { value: 0 },
      uLightning: stormUniforms.uLightning,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(p.x * 0.36 + uTime * 9.0) * 0.35 + cos(p.z * 0.25 - uTime * 6.5) * 0.26;
        vPos = p;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform float uFoamShift;
      uniform float uLightning;
      varying vec2 vUv;
      varying vec3 vPos;

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
          mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 uvFoam = vUv * vec2(9.0, 6.0) + vec2(uFoamShift * 2.4, uTime * 0.45);
        float n = noise2(uvFoam) * 0.6 + noise2(uvFoam * 2.3 - uTime) * 0.4;
        float edgeFade = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x))
                       * smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y));
        vec3 waterCol = mix(vec3(0.09, 0.28, 0.32), vec3(0.76, 0.85, 0.90), smoothstep(0.32, 0.78, n));
        waterCol += vec3(0.28, 0.35, 0.44) * uLightning;
        float alpha = uAlpha * edgeFade * (0.42 + 0.56 * n);
        gl_FragColor = vec4(waterCol, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
}

export class CargoVesselWorld {
  constructor(scene, textures) {
    this.textures = textures;
    this.vesselGroup = new THREE.Group();
    scene.add(this.vesselGroup);

    this.radarRotors = [];
    this.propellers = [];
    this.craneSpreaders = [];
    this.strobeLights = [];
    this.deckFloodLights = [];
    this.funnelPositions = [];

    this.stormUniforms = {
      uTime: { value: 0 },
      uWashProgress: { value: 0 },
      uWashZ: { value: 0 },
      uWashDir: { value: 1 },
      uLightning: { value: 0 },
      uVesselInvTransform: { value: new THREE.Matrix4() },
    };

    this.buildHullShell();
    this.buildGunwaleBulwarks();
    this.buildAftWheelhouse();
    this.buildGantryCranes();
    this.buildLashingPipeBridges();
    this.buildForecastleHelipad();
    this.buildDeckSurgeEffects();
  }

  buildHullShell() {
    const hullMat = new THREE.MeshStandardMaterial({
      map: this.textures.hull.albedo,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.09,
      roughnessMap: this.textures.hull.roughness,
      roughness: 0.9,
      metalness: 0.56,
      side: THREE.DoubleSide,
    });
    const hullSolid = new THREE.Mesh(buildLoftedHullGeometry(), hullMat);
    hullSolid.castShadow = true;
    hullSolid.receiveShadow = true;
    this.vesselGroup.add(hullSolid);

    // Twin bronze 5-blade propellers & center steering rudder at aft skeg
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xa47a36, roughness: 0.32, metalness: 0.88 });
    const rudderMat = new THREE.MeshStandardMaterial({ color: 0x5c201a, roughness: 0.55, metalness: 0.45 });
    const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.2, 4.4), rudderMat);
    rudder.position.set(0, -3.5, 194.0);
    this.vesselGroup.add(rudder);

    for (const side of [-1, 1]) {
      const propGroup = new THREE.Group();
      propGroup.position.set(side * 6.8, -4.6, 189.0);
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.7, 2.2, 10), bronzeMat);
      boss.rotation.x = Math.PI / 2;
      propGroup.add(boss);
      for (let b = 0; b < 5; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.7, 0.95), bronzeMat);
        const ang = (b / 5) * Math.PI * 2;
        blade.position.set(Math.cos(ang) * 1.45, Math.sin(ang) * 1.45, 0);
        blade.rotation.z = ang + 0.35;
        blade.rotation.y = 0.42;
        propGroup.add(blade);
      }
      this.vesselGroup.add(propGroup);
      this.propellers.push(propGroup);
    }

    // Recessed Heavy Bow Anchors on Port & Starboard Bow Flare
    const anchorMat = new THREE.MeshStandardMaterial({ color: 0x20252b, roughness: 0.48, metalness: 0.82 });
    for (const side of [-1, 1]) {
      const anchor = new THREE.Group();
      anchor.position.set(side * 15.6, 12.2, -193.0);
      anchor.rotation.z = side * -0.25;
      const shank = new THREE.Mesh(new THREE.BoxGeometry(0.65, 3.8, 0.65), anchorMat);
      const fluke = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 2.8), anchorMat);
      fluke.position.y = -1.6;
      anchor.add(shank, fluke);
      this.vesselGroup.add(anchor);
    }

    // Main flooded cargo steel deck (306m x 68m)
    const deckMat = new THREE.MeshStandardMaterial({
      map: this.textures.deck.albedo,
      bumpMap: this.textures.deck.bump,
      bumpScale: 0.06,
      roughnessMap: this.textures.deck.roughness,
      roughness: 0.95,
      metalness: 0.48,
    });
    attachWetDeckRainShader(deckMat, this.stormUniforms);
    this.deckMaterial = deckMat;

    const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(68.0, 0.9, 314.0), deckMat);
    mainDeck.position.set(0, DECK_Y - 0.45, -4.0);
    mainDeck.receiveShadow = true;
    this.vesselGroup.add(mainDeck);

    // Aft stern mooring deck behind wheelhouse
    const sternDeck = new THREE.Mesh(new THREE.BoxGeometry(58.0, 0.9, 52.0), deckMat);
    sternDeck.position.set(0, DECK_Y - 0.45, 174.0);
    sternDeck.receiveShadow = true;
    this.vesselGroup.add(sternDeck);

    // Bow tapering sub-deck under forecastle ramp
    const bowShape = new THREE.Shape();
    bowShape.moveTo(-29.5, 0);
    bowShape.lineTo(29.5, 0);
    bowShape.lineTo(6.5, 58.0);
    bowShape.lineTo(-6.5, 58.0);
    bowShape.closePath();
    const bowExt = new THREE.ExtrudeGeometry(bowShape, { depth: 1.1, bevelEnabled: false });
    bowExt.rotateX(Math.PI / 2);
    const bowSubDeck = new THREE.Mesh(bowExt, deckMat);
    bowSubDeck.position.set(0, DECK_Y + 0.1, -158.0);
    bowSubDeck.receiveShadow = true;
    this.vesselGroup.add(bowSubDeck);
  }

  buildGunwaleBulwarks() {
    const steelDark = new THREE.MeshStandardMaterial({
      color: 0x26313a,
      roughness: 0.42,
      metalness: 0.72,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.04,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.hazardAlbedo,
      roughness: 0.48,
      metalness: 0.35,
    });
    const firePipeMat = new THREE.MeshStandardMaterial({ color: 0xb6281c, roughness: 0.38, metalness: 0.55 });
    const hydPipeMat = new THREE.MeshStandardMaterial({ color: 0xc99622, roughness: 0.40, metalness: 0.55 });

    // Outer gunwale bulwark walls + structural knee ribs + scuppers
    for (const seg of BULWARK_WALLS) {
      const len = seg.z1 - seg.z0;
      const cz = (seg.z0 + seg.z1) * 0.5;
      for (const side of [-1, 1]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.9, len), steelDark);
        wall.position.set(side * 34.0, DECK_Y + 0.95, cz);
        wall.castShadow = true;
        wall.receiveShadow = true;
        this.vesselGroup.add(wall);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.25, len), hazardMat);
        cap.position.set(side * 34.0, DECK_Y + 1.95, cz);
        this.vesselGroup.add(cap);
      }
    }

    // Long deck fire-main & hydraulic manifold pipes running port & starboard
    for (const side of [-1, 1]) {
      const firePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 300, 10), firePipeMat);
      firePipe.rotation.x = Math.PI / 2;
      firePipe.position.set(side * 32.8, DECK_Y + 0.48, -5);
      this.vesselGroup.add(firePipe);

      const hydPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 300, 10), hydPipeMat);
      hydPipe.rotation.x = Math.PI / 2;
      hydPipe.position.set(side * 32.3, DECK_Y + 0.32, -5);
      this.vesselGroup.add(hydPipe);
    }

    // Broken/bent guard posts & caution curbs marking the 5 breached overboard spillways
    const gapCenters = [102, 46, -10, -66, -121];
    for (const gz of gapCenters) {
      for (const side of [-1, 1]) {
        const bentPost = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 1.75, 8), steelDark);
        bentPost.position.set(side * 34.0, DECK_Y + 0.72, gz - 8.5);
        bentPost.rotation.z = side * -0.52;
        bentPost.rotation.x = 0.28;
        this.vesselGroup.add(bentPost);

        const edgeStripe = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 18.0), hazardMat);
        edgeStripe.position.set(side * 33.75, DECK_Y + 0.08, gz);
        this.vesselGroup.add(edgeStripe);
      }
    }

    // Cargo cell hatch coamings & container twistlock pedestals across the 68m beam
    const bayZones = [126, 94, 62, 30, -2, -34, -66, -98, -138];
    for (const bz of bayZones) {
      for (const lx of [-20.5, -9.8, 9.8, 20.5]) {
        const guide = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 16.0), steelDark);
        guide.position.set(lx, DECK_Y + 0.16, bz);
        guide.receiveShadow = true;
        this.vesselGroup.add(guide);
      }
    }

    // Heavy twin mooring bollards & red fire hose stations
    for (let z = -140; z <= 140; z += 28) {
      for (const side of [-1, 1]) {
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.40, 1.15, 10), steelDark);
        bollard.position.set(side * 32.2, DECK_Y + 0.58, z);
        bollard.castShadow = true;
        this.vesselGroup.add(bollard);

        if (z % 56 === 0) {
          const hoseBox = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.2, 0.9), firePipeMat);
          hoseBox.position.set(side * 33.1, DECK_Y + 0.95, z + 3.5);
          this.vesselGroup.add(hoseBox);
        }
      }
    }
  }

  buildAftWheelhouse() {
    const tower = new THREE.Group();
    tower.position.set(0, DECK_Y, 168.0);
    this.vesselGroup.add(tower);

    const whiteSteel = new THREE.MeshStandardMaterial({
      color: 0xbac4cc,
      roughness: 0.44,
      metalness: 0.34,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.03,
    });
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x202930, roughness: 0.45, metalness: 0.65 });
    const funnelOrange = new THREE.MeshStandardMaterial({ color: 0xb8461c, roughness: 0.46, metalness: 0.35 });
    const windowGlow = new THREE.MeshStandardMaterial({
      color: 0x223644,
      emissive: 0xffb35c,
      emissiveIntensity: 1.5,
      roughness: 0.14,
      metalness: 0.8,
    });

    // 5 Lower Accommodation Decks scaled for the 68m beam super-vessel
    const tiers = [
      { w: 58, h: 5.4, d: 32, y: 2.7, z: 0 },
      { w: 52, h: 5.0, d: 28, y: 7.9, z: 1.0 },
      { w: 46, h: 4.8, d: 24, y: 12.8, z: 1.8 },
      { w: 40, h: 4.6, d: 20, y: 17.5, z: 2.6 },
      { w: 34, h: 4.4, d: 17, y: 22.0, z: 3.4 },
    ];
    for (const t of tiers) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), whiteSteel);
      blk.position.set(0, t.y, t.z);
      blk.castShadow = true;
      blk.receiveShadow = true;
      tower.add(blk);

      const win = new THREE.Mesh(new THREE.BoxGeometry(t.w - 4.0, 1.2, 0.35), windowGlow);
      win.position.set(0, t.y + 0.6, t.z - t.d * 0.5 - 0.08);
      tower.add(win);
    }

    // Exterior steel zigzag companionway stairs along front superstructure face
    for (const side of [-1, 1]) {
      for (let tierIdx = 0; tierIdx < 4; tierIdx++) {
        const stair = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 6.2), darkTrim);
        stair.position.set(side * (24 - tierIdx * 2.5), 5.2 + tierIdx * 4.8, -11.5 + tierIdx * 1.4);
        stair.rotation.x = 0.68;
        tower.add(stair);
      }
    }

    // Wide Overhanging Navigation Helm Wings (tier 6)
    const helmWing = new THREE.Mesh(new THREE.BoxGeometry(62, 4.2, 12), whiteSteel);
    helmWing.position.set(0, 26.3, 1.0);
    helmWing.castShadow = true;
    tower.add(helmWing);

    const helmGlass = new THREE.Mesh(new THREE.BoxGeometry(56, 1.9, 0.4), windowGlow);
    helmGlass.position.set(0, 26.6, -5.05);
    tower.add(helmGlass);

    // Port (Red) & Starboard (Green) Maritime Navigation Running Lights on Helm Wingtips!
    const portNavMat = new THREE.MeshBasicMaterial({ color: 0xff241c });
    const stbdNavMat = new THREE.MeshBasicMaterial({ color: 0x1aff66 });
    const portLamp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 1.2), portNavMat);
    portLamp.position.set(-31.2, 27.2, -3.5);
    tower.add(portLamp);
    const portGlow = new THREE.PointLight(0xff241c, 16, 40, 2);
    portGlow.position.copy(portLamp.position);
    tower.add(portGlow);

    const stbdLamp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 1.2), stbdNavMat);
    stbdLamp.position.set(31.2, 27.2, -3.5);
    tower.add(stbdLamp);
    const stbdGlow = new THREE.PointLight(0x1aff66, 16, 40, 2);
    stbdGlow.position.copy(stbdLamp.position);
    tower.add(stbdGlow);

    // Twin White SATCOM Radome Spheres atop Navigation Deck
    for (const sx of [-11.5, 11.5]) {
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.0, 2.2, 10), darkTrim);
      ped.position.set(sx, 29.5, 1.2);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.0, 14, 12), whiteSteel);
      dome.position.set(sx, 32.0, 1.2);
      tower.add(ped, dome);
    }

    // Tall Lattice Radar & Comms Mast
    const mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.9, 17.0, 8), darkTrim);
    mastPole.position.set(0, 36.5, 1.2);
    tower.add(mastPole);

    for (let i = 0; i < 2; i++) {
      const radarArm = new THREE.Mesh(new THREE.BoxGeometry(6.4 - i * 1.6, 0.4, 0.55), whiteSteel);
      radarArm.position.set(0, 37.5 + i * 4.5, 1.2);
      tower.add(radarArm);
      this.radarRotors.push(radarArm);
    }

    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b1e });
    const mastBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), beaconMat);
    mastBeacon.position.set(0, 45.2, 1.2);
    tower.add(mastBeacon);
    const mastLight = new THREE.PointLight(0xff2b1e, 22, 62, 2);
    mastLight.position.copy(mastBeacon.position);
    tower.add(mastLight);
    this.strobeLights.push({ light: mastLight, bulb: mastBeacon, phase: 0.0, peakIntensity: 24 });

    // Twin Giant Exhaust Smokestacks
    for (const side of [-1, 1]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.9, 12.5, 14), funnelOrange);
      stack.position.set(side * 9.5, 29.0, 11.5);
      stack.castShadow = true;
      tower.add(stack);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.45, 1.9, 14), darkTrim);
      cap.position.set(side * 9.5, 35.8, 11.5);
      tower.add(cap);

      this.funnelPositions.push(new THREE.Vector3(side * 9.5, DECK_Y + 36.8, 168.0 + 11.5));
    }

    // 4 Enclosed Orange Davit Lifeboats (2 Port, 2 Starboard)
    for (const side of [-1, 1]) {
      for (const lz of [2.0, 10.5]) {
        const boat = new THREE.Mesh(new THREE.CapsuleGeometry(1.5, 5.4, 6, 10), funnelOrange);
        boat.rotation.x = Math.PI / 2;
        boat.position.set(side * 30.8, 12.0, lz);
        boat.castShadow = true;
        tower.add(boat);
      }
    }

    // Forward Wheelhouse Sodium Floodlights illuminating the stern cargo bays
    const aftFlood = new THREE.SpotLight(0xffc278, 320, 175, Math.PI * 0.36, 0.55, 1.32);
    aftFlood.position.set(0, 28.0, -5.0);
    aftFlood.target.position.set(0, 0, -64);
    tower.add(aftFlood, aftFlood.target);
    this.deckFloodLights.push(aftFlood);
  }

  buildGantryCranes() {
    const craneZList = [112, 52, -8, -68, -128];
    const yellowPaint = new THREE.MeshStandardMaterial({
      color: 0xc88418,
      roughness: 0.42,
      metalness: 0.55,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.04,
    });
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x252c33, roughness: 0.45, metalness: 0.72 });
    const lampLensMat = new THREE.MeshBasicMaterial({ color: 0xffe4aa });

    craneZList.forEach((cz, idx) => {
      const crane = new THREE.Group();
      crane.position.set(0, DECK_Y, cz);
      this.vesselGroup.add(crane);

      for (const side of [-1, 1]) {
        const legFootX = side * 31.8;
        const legFwd = new THREE.Mesh(new THREE.BoxGeometry(1.8, 25.5, 1.8), yellowPaint);
        legFwd.position.set(legFootX, 12.75, -2.8);
        legFwd.rotation.x = -0.11;
        legFwd.castShadow = true;
        crane.add(legFwd);

        const legAft = new THREE.Mesh(new THREE.BoxGeometry(1.8, 25.5, 1.8), yellowPaint);
        legAft.position.set(legFootX, 12.75, 2.8);
        legAft.rotation.x = 0.11;
        legAft.castShadow = true;
        crane.add(legAft);

        // Diagonal cross-bracing struts
        const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.9, 6.2), steelDark);
        tieBeam.position.set(legFootX, 14.0, 0);
        crane.add(tieBeam);

        const bogie = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.1, 8.2), steelDark);
        bogie.position.set(legFootX, 1.05, 0);
        bogie.castShadow = true;
        crane.add(bogie);
      }

      // Massive 86m Cantilevered Cross-Ship Gantry Girder
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(86.0, 2.8, 4.0), yellowPaint);
      crossBeam.position.set(0, 25.2, 0);
      crossBeam.castShadow = true;
      crane.add(crossBeam);

      // Upper Crown Girder & Tension Stay Support
      const crownTower = new THREE.Mesh(new THREE.BoxGeometry(18.0, 4.2, 3.2), yellowPaint);
      crownTower.position.set(0, 28.4, 0);
      crane.add(crownTower);

      const cab = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.2, 4.4), steelDark);
      cab.position.set(idx % 2 === 0 ? -14.0 : 14.0, 27.8, 0);
      crane.add(cab);

      // Suspended Swaying Container Spreader Cage
      const spreaderRig = new THREE.Group();
      spreaderRig.position.set(((idx % 3) - 1) * 8.0, 24.0, 0);
      crane.add(spreaderRig);

      for (const cx of [-3.2, 3.2]) {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 7.0, 6), steelDark);
        cable.position.set(cx, -3.5, 0);
        spreaderRig.add(cable);
      }
      const spreaderBeam = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.85, 3.0), yellowPaint);
      spreaderBeam.position.set(0, -7.0, 0);
      spreaderBeam.castShadow = true;
      spreaderRig.add(spreaderBeam);
      this.craneSpreaders.push({ rig: spreaderRig, phase: idx * 1.4 });

      // Red Obstruction Strobes at Gantry Boom Tips
      for (const side of [-1, 1]) {
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3222 }));
        bulb.position.set(side * 42.2, 26.8, 0);
        crane.add(bulb);
        const pLight = new THREE.PointLight(0xff3222, 10, 36, 2);
        pLight.position.copy(bulb.position);
        crane.add(pLight);
        this.strobeLights.push({ light: pLight, bulb, phase: idx * 0.8 + side * 0.4, peakIntensity: 14 });
      }

      // Twin High-Output Floodlights per Gantry Crane illuminating the 68m deck width
      for (const lx of [-13.5, 13.5]) {
        const spot = new THREE.SpotLight(idx % 2 === 0 ? 0xffbe6b : 0xbce3ff, 290, 130, Math.PI * 0.46, 0.58, 1.32);
        spot.position.set(lx, 23.6, 0);
        spot.target.position.set(lx * 0.85, 0, -8);
        crane.add(spot, spot.target);
        this.deckFloodLights.push(spot);

        const pod = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 1.0), lampLensMat);
        pod.position.set(lx, 23.75, 0);
        crane.add(pod);
      }
    });
  }

  buildLashingPipeBridges() {
    // 3 Overhead Steel Lashing Bridges & High-Pressure Pipe Arches spanning across cargo zones
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b4752, roughness: 0.48, metalness: 0.68 });
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0xb5531f, roughness: 0.42, metalness: 0.55 });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.hazardAlbedo,
      roughness: 0.48,
      metalness: 0.35,
    });

    for (const bz of [80, -38, -98]) {
      const arch = new THREE.Group();
      arch.position.set(0, DECK_Y, bz);
      this.vesselGroup.add(arch);

      for (const side of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(2.2, 12.2, 2.2), steelMat);
        col.position.set(side * 31.6, 6.1, 0);
        col.castShadow = true;
        arch.add(col);
      }

      const spanDeck = new THREE.Mesh(new THREE.BoxGeometry(65.0, 0.9, 2.8), steelMat);
      spanDeck.position.set(0, 12.2, 0);
      spanDeck.castShadow = true;
      arch.add(spanDeck);

      const handrail = new THREE.Mesh(new THREE.BoxGeometry(64.0, 1.1, 0.25), hazardMat);
      handrail.position.set(0, 13.2, 1.3);
      arch.add(handrail);

      const overheadPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 65.0, 10), pipeMat);
      overheadPipe.rotation.z = Math.PI / 2;
      overheadPipe.position.set(0, 11.4, -0.8);
      arch.add(overheadPipe);
    }
  }

  buildForecastleHelipad() {
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x26313a, roughness: 0.44, metalness: 0.68 });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.hazardAlbedo,
      roughness: 0.45,
      metalness: 0.35,
    });

    // Sweeping steel drive-up ramp from Main Deck (z=-158, y=14.2) to Forecastle (z=-174, y=18.8)
    const rampLen = 16.8;
    const rampRise = FORECASTLE_Y - DECK_Y;
    const rampSlope = Math.atan2(rampRise, 16.0);
    const rampDeck = new THREE.Mesh(new THREE.BoxGeometry(21.0, 0.85, rampLen), this.deckMaterial);
    rampDeck.position.set(0, (DECK_Y + FORECASTLE_Y) * 0.5 - 0.4, -166.0);
    rampDeck.rotation.x = rampSlope;
    rampDeck.receiveShadow = true;
    this.vesselGroup.add(rampDeck);

    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.95, rampLen), hazardMat);
      curb.position.set(side * 10.5, (DECK_Y + FORECASTLE_Y) * 0.5 + 0.16, -166.0);
      curb.rotation.x = rampSlope;
      this.vesselGroup.add(curb);
    }

    // Elevated Forecastle Helipad Platform (z=-174 .. -212)
    const forePlat = new THREE.Mesh(new THREE.BoxGeometry(40.0, 4.6, 38.0), steelDark);
    forePlat.position.set(0, FORECASTLE_Y - 2.3, -193.0);
    forePlat.receiveShadow = true;
    this.vesselGroup.add(forePlat);

    // Rescue Helipad Circle (Finish Target at z = -192!)
    const heliPadMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.helipadAlbedo,
      roughness: 0.35,
      metalness: 0.25,
      emissive: 0x164424,
      emissiveIntensity: 0.65,
    });
    const heliCircle = new THREE.Mesh(new THREE.CircleGeometry(9.6, 36), heliPadMat);
    heliCircle.rotation.x = -Math.PI / 2;
    heliCircle.position.set(0, FORECASTLE_Y + 0.05, -192.0);
    heliCircle.receiveShadow = true;
    this.vesselGroup.add(heliCircle);

    const greenLamp = new THREE.MeshBasicMaterial({ color: 0x3dff88 });
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const marker = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), greenLamp);
      marker.position.set(Math.cos(ang) * 10.0, FORECASTLE_Y + 0.18, -192.0 + Math.sin(ang) * 10.0);
      this.vesselGroup.add(marker);
    }

    const heliSpot = new THREE.SpotLight(0x88ffaa, 280, 95, Math.PI * 0.44, 0.62, 1.35);
    heliSpot.position.set(0, FORECASTLE_Y + 16.5, -207.5);
    heliSpot.target.position.set(0, FORECASTLE_Y, -191.0);
    this.vesselGroup.add(heliSpot, heliSpot.target);

    // Heavy Bow Breakwater, Signal Gantry, & Twin Anchor Capstan Winches
    const breakwater = new THREE.Mesh(new THREE.BoxGeometry(22.0, 3.8, 1.5), steelDark);
    breakwater.position.set(0, FORECASTLE_Y + 1.9, -208.5);
    this.vesselGroup.add(breakwater);

    for (const side of [-1, 1]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 16.5, 8), steelDark);
      mast.position.set(side * 12.0, FORECASTLE_Y + 8.2, -206.5);
      this.vesselGroup.add(mast);

      const winch = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 4.2, 14), steelDark);
      winch.rotation.z = Math.PI / 2;
      winch.position.set(side * 17.5, FORECASTLE_Y + 1.4, -193.0);
      this.vesselGroup.add(winch);
    }
    const bowCrossbar = new THREE.Mesh(new THREE.BoxGeometry(25.0, 0.85, 0.85), hazardMat);
    bowCrossbar.position.set(0, FORECASTLE_Y + 16.2, -206.5);
    this.vesselGroup.add(bowCrossbar);
  }

  buildDeckSurgeEffects() {
    this.waveWallMat = buildWaveSurgeShaderMaterial(this.stormUniforms);
    const wallGeom = new THREE.PlaneGeometry(82, 16.5, 28, 12);
    const pos = wallGeom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const normY = (y + 8.25) / 16.5;
      pos.setZ(i, Math.pow(normY, 2.2) * 7.2);
    }
    wallGeom.computeVertexNormals();
    this.waveWallSurface = new THREE.Mesh(wallGeom, this.waveWallMat);
    this.waveWallSurface.visible = false;
    this.vesselGroup.add(this.waveWallSurface);

    this.deckWashMat = buildWaveSurgeShaderMaterial(this.stormUniforms);
    const washGeom = new THREE.PlaneGeometry(68, 84, 24, 24);
    washGeom.rotateX(-Math.PI / 2);
    this.deckWashSurface = new THREE.Mesh(washGeom, this.deckWashMat);
    this.deckWashSurface.visible = false;
    this.vesselGroup.add(this.deckWashSurface);
  }

  update(time, buoyancy, washEvent, lightningPower) {
    this.vesselGroup.position.set(buoyancy.swayX || 0, buoyancy.heave, buoyancy.swayZ || 0);
    this.vesselGroup.rotation.order = 'YXZ';
    this.vesselGroup.rotation.y = buoyancy.yaw;
    this.vesselGroup.rotation.x = buoyancy.pitch;
    this.vesselGroup.rotation.z = buoyancy.roll;
    this.vesselGroup.updateMatrixWorld();
    this.stormUniforms.uVesselInvTransform.value.copy(this.vesselGroup.matrixWorld).invert();

    this.stormUniforms.uTime.value = time;
    this.stormUniforms.uLightning.value = lightningPower;

    for (let i = 0; i < this.radarRotors.length; i++) {
      this.radarRotors[i].rotation.y = time * (2.4 + i * 0.9);
    }
    for (let i = 0; i < this.propellers.length; i++) {
      this.propellers[i].rotation.z = time * 4.5 * (i === 0 ? 1 : -1);
    }

    for (const entry of this.craneSpreaders) {
      entry.rig.rotation.z = -buoyancy.roll * 0.78 + Math.sin(time * 1.45 + entry.phase) * 0.06;
      entry.rig.rotation.x = -buoyancy.pitch * 0.62 + Math.cos(time * 1.1 + entry.phase) * 0.04;
    }

    for (const strobe of this.strobeLights) {
      const pulse = Math.pow(Math.max(0, Math.sin(time * 3.1 + strobe.phase)), 8);
      strobe.light.intensity = 1.2 + pulse * strobe.peakIntensity;
      strobe.bulb.scale.setScalar(0.85 + pulse * 0.55);
    }

    if (washEvent && washEvent.active) {
      this.stormUniforms.uWashProgress.value = washEvent.progress;
      this.stormUniforms.uWashZ.value = washEvent.localZ;
      this.stormUniforms.uWashDir.value = washEvent.dirX;

      const p = washEvent.progress;
      if (p < 0.54) {
        this.waveWallSurface.visible = true;
        const wallT = p / 0.54;
        const edgeX = -washEvent.dirX * (35.5 - wallT * 12.0);
        this.waveWallSurface.position.set(edgeX, DECK_Y + 6.2 * Math.sin(wallT * Math.PI), washEvent.localZ);
        this.waveWallSurface.rotation.y = washEvent.dirX > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.waveWallMat.uniforms.uAlpha.value = Math.sin(wallT * Math.PI) * 0.90;
        this.waveWallMat.uniforms.uFoamShift.value = wallT * 3.2;
      } else {
        this.waveWallSurface.visible = false;
      }

      this.deckWashSurface.visible = true;
      const washX = THREE.MathUtils.lerp(-34 * washEvent.dirX, 34 * washEvent.dirX, p);
      this.deckWashSurface.position.set(washX * 0.35, DECK_Y + 0.22 + Math.sin(p * Math.PI) * 0.3, washEvent.localZ);
      this.deckWashMat.uniforms.uAlpha.value = Math.sin(p * Math.PI) * 0.80;
      this.deckWashMat.uniforms.uFoamShift.value = p * washEvent.dirX * 5.2;
    } else {
      this.stormUniforms.uWashProgress.value = 0;
      this.waveWallSurface.visible = false;
      this.deckWashSurface.visible = false;
    }
  }
}
