// CargoVesselWorld.js — Giant 262m container ship architecture: lofted naval hull, wet steel
// cargo deck with live rain-ripple sheen, 6-tier aft wheelhouse, 3 straddling gantry cranes,
// breached gunwale openings, bow forecastle helipad ramp, and rogue-wave deck wash surge.

import * as THREE from 'three';

export const DECK_Y = 11.2;
export const FORECASTLE_Y = 14.4;
export const DECK_HALF_WIDTH = 22.8;
export const DECK_MIN_Z = -94.0;
export const DECK_MAX_Z = 92.0;
export const FORECASTLE_MIN_Z = -124.0;
export const FORECASTLE_RAMP_Z_START = -94.0;
export const FORECASTLE_RAMP_Z_END = -104.0;

// Bulwark rail intervals along X = +-22.8 (gaps allow sliding containers & truck to fall overboard!)
export const BULWARK_WALLS = [
  { z0: 66, z1: 92 },
  { z0: 34, z1: 52 },
  { z0: 2, z1: 20 },
  { z0: -30, z1: -12 },
  { z0: -62, z1: -44 },
  { z0: -94, z1: -76 },
];

// Crane stanchions & aft/bow deck structures (local ship XZ AABBs for collisions)
export const DECK_OBSTACLES = [
  // Aft Wheelhouse front bulkhead
  { x0: -20.5, x1: 20.5, z0: 93.0, z1: 122.0, topY: 36.0, category: 'bulkhead' },
  // 3 Gantry Crane inner stanchions near outer gunwales
  { x0: -22.8, x1: -19.2, z0: 44.5, z1: 51.5, topY: 30.0, category: 'crane' },
  { x0: 19.2, x1: 22.8, z0: 44.5, z1: 51.5, topY: 30.0, category: 'crane' },
  { x0: -22.8, x1: -19.2, z0: -7.5, z1: -0.5, topY: 30.0, category: 'crane' },
  { x0: 19.2, x1: 22.8, z0: -7.5, z1: -0.5, topY: 30.0, category: 'crane' },
  { x0: -22.8, x1: -19.2, z0: -59.5, z1: -52.5, topY: 30.0, category: 'crane' },
  { x0: 19.2, x1: 22.8, z0: -59.5, z1: -52.5, topY: 30.0, category: 'crane' },
  // Bow Forecastle left/right flanking bulkheads (leaving center ramp x in [-8.2, 8.2] open!)
  { x0: -21.5, x1: -8.2, z0: -104.5, z1: -94.0, topY: FORECASTLE_Y + 0.5, category: 'rampWall' },
  { x0: 8.2, x1: 21.5, z0: -104.5, z1: -94.0, topY: FORECASTLE_Y + 0.5, category: 'rampWall' },
  // Forecastle side windlass blocks
  { x0: -18.0, x1: -13.0, z0: -120.0, z1: -112.0, topY: FORECASTLE_Y + 2.4, category: 'winch' },
  { x0: 13.0, x1: 18.0, z0: -120.0, z1: -112.0, topY: FORECASTLE_Y + 2.4, category: 'winch' },
];

export function evaluateDeckLocalBounds(z) {
  // Taper half-beam smoothly forward onto the bow forecastle
  if (z >= -74) return DECK_HALF_WIDTH;
  if (z >= -104) {
    const t = (-74 - z) / 30;
    return DECK_HALF_WIDTH * (1 - t * 0.24);
  }
  const t = Math.min(1, (-104 - z) / 26);
  return (DECK_HALF_WIDTH * 0.76) * (1 - t * 0.78);
}

export function evaluateDeckElevation(x, z) {
  if (z >= FORECASTLE_RAMP_Z_START) {
    return DECK_Y;
  }
  if (z >= FORECASTLE_RAMP_Z_END) {
    if (Math.abs(x) <= 8.2) {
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
  // 46 longitudinal stations from stern (z=+128) to bow tip (z=-136)
  const zStations = [];
  for (let i = 0; i <= 44; i++) {
    const t = i / 44;
    zStations.push(128 - t * 264);
  }

  // Profile cross-section points from Port Gunwale -> Keel -> Starboard Gunwale (13 points)
  const ringCount = 13;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let s = 0; s < zStations.length; s++) {
    const z = zStations[s];
    const u = s / (zStations.length - 1);

    // Beam envelope & bow flare
    let halfBeam = 23.4;
    let deckHeight = DECK_Y;
    let keelDrop = -6.8;
    let flare = 1.0;

    if (z > 102) {
      // Stern transom taper
      const st = (z - 102) / 26;
      halfBeam = 23.4 * (1 - st * 0.24);
      keelDrop = -6.8 + st * 7.8;
      deckHeight = DECK_Y + st * 1.4;
    } else if (z < -68) {
      // Bow taper + sheer rise up to forecastle + flared bow
      const bt = Math.min(1, (-68 - z) / 68);
      halfBeam = 23.4 * Math.pow(Math.max(0.02, 1 - bt * 0.96), 0.72);
      deckHeight = DECK_Y + Math.pow(bt, 1.35) * 4.4;
      keelDrop = -6.8 + Math.pow(bt, 2.2) * 8.2;
      flare = 1.0 + bt * 0.38;
    }

    // Bulbous bow protrusion near waterline at extreme bow
    const bulbBoost = z < -122 ? Math.sin(Math.min(1, (-122 - z) / 14) * Math.PI) * 2.2 : 0;

    const ringPts = [
      [-halfBeam * flare, deckHeight],
      [-halfBeam * (0.97 + 0.03 * flare), deckHeight - 3.6],
      [-halfBeam * 0.92, 2.8],
      [-halfBeam * 0.85 - bulbBoost * 0.4, -1.2],
      [-halfBeam * 0.68, keelDrop * 0.78],
      [-halfBeam * 0.34, keelDrop],
      [0, keelDrop - 0.35],
      [halfBeam * 0.34, keelDrop],
      [halfBeam * 0.68, keelDrop * 0.78],
      [halfBeam * 0.85 + bulbBoost * 0.4, -1.2],
      [halfBeam * 0.92, 2.8],
      [halfBeam * (0.97 + 0.03 * flare), deckHeight - 3.6],
      [halfBeam * flare, deckHeight],
    ];

    for (let r = 0; r < ringCount; r++) {
      const px = ringPts[r][0];
      const py = ringPts[r][1];
      positions.push(px, py, z);
      // Map v coordinate symmetrically around waterline -> hull texture shows plimsoll + red boot
      const v = r <= 6 ? 1 - r / 6 : 1 - (12 - r) / 6;
      uvs.push(u * 4.5, 1.0 - v * 0.92);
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
  material.customProgramCacheKey = () => 'wet-deck-rain-v1';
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
          float ring = exp(-pow((d - cycle * 0.46) * 18.0, 2.0)) * (1.0 - cycle);
          return ring;
        }`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float ripA = rainRippleRing(vDeckLocalPos.xz * 0.85, uStormTime);
        float ripB = rainRippleRing(vDeckLocalPos.xz * 1.35 + vec2(3.7, 1.9), uStormTime * 1.15);
        float wetWash = 0.0;
        if (uWashProgress > 0.001 && uWashProgress < 1.0) {
          float waveFront = mix(-23.0 * uWashDir, 26.0 * uWashDir, uWashProgress);
          float behindFront = (vDeckLocalPos.x - waveFront) * -uWashDir;
          float bandZ = exp(-pow((vDeckLocalPos.z - uWashZ) / 28.0, 2.0));
          wetWash = smoothstep(-2.0, 4.0, behindFront) * (1.0 - smoothstep(14.0, 32.0, behindFront)) * bandZ * (1.0 - uWashProgress * 0.6);
        }
        float rainGlaze = clamp((ripA + ripB) * 0.35 + wetWash * 0.85, 0.0, 0.92);
        roughnessFactor = mix(roughnessFactor, 0.06, clamp(0.28 + rainGlaze * 0.65, 0.0, 0.95));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.66, 0.72), wetWash * 0.38);`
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
        p.y += sin(p.x * 0.45 + uTime * 9.0) * 0.24 + cos(p.z * 0.32 - uTime * 6.5) * 0.18;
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
        vec2 uvFoam = vUv * vec2(7.0, 5.0) + vec2(uFoamShift * 2.4, uTime * 0.45);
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
    this.buildForecastleHelipad();
    this.buildDeckSurgeEffects();
  }

  buildHullShell() {
    const hullMat = new THREE.MeshStandardMaterial({
      map: this.textures.hull.albedo,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.08,
      roughnessMap: this.textures.hull.roughness,
      roughness: 0.9,
      metalness: 0.55,
      side: THREE.DoubleSide,
    });
    const hullSolid = new THREE.Mesh(buildLoftedHullGeometry(), hullMat);
    hullSolid.castShadow = true;
    hullSolid.receiveShadow = true;
    this.vesselGroup.add(hullSolid);

    // Main flooded cargo steel deck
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

    const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(45.8, 0.8, 196), deckMat);
    mainDeck.position.set(0, DECK_Y - 0.4, 2);
    mainDeck.receiveShadow = true;
    this.vesselGroup.add(mainDeck);

    // Aft stern mooring deck under wheelhouse
    const sternDeck = new THREE.Mesh(new THREE.BoxGeometry(40.0, 0.8, 32), deckMat);
    sternDeck.position.set(0, DECK_Y - 0.4, 112);
    sternDeck.receiveShadow = true;
    this.vesselGroup.add(sternDeck);

    // Bow tapering foredeck floor underneath forecastle ramp
    const bowShape = new THREE.Shape();
    bowShape.moveTo(-20.0, 0);
    bowShape.lineTo(20.0, 0);
    bowShape.lineTo(4.0, 38.0);
    bowShape.lineTo(-4.0, 38.0);
    bowShape.closePath();
    const bowExt = new THREE.ExtrudeGeometry(bowShape, { depth: 1.0, bevelEnabled: false });
    bowExt.rotateX(Math.PI / 2);
    const bowSubDeck = new THREE.Mesh(bowExt, deckMat);
    bowSubDeck.position.set(0, DECK_Y + 0.1, -94);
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

    // Outer gunwale bulwark walls (with intentional open spillways where containers plunge overboard!)
    for (const seg of BULWARK_WALLS) {
      const len = seg.z1 - seg.z0;
      const cz = (seg.z0 + seg.z1) * 0.5;
      for (const side of [-1, 1]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.7, len), steelDark);
        wall.position.set(side * 22.8, DECK_Y + 0.85, cz);
        wall.castShadow = true;
        wall.receiveShadow = true;
        this.vesselGroup.add(wall);

        // Top capping rail
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, len), hazardMat);
        cap.position.set(side * 22.8, DECK_Y + 1.75, cz);
        this.vesselGroup.add(cap);
      }
    }

    // Broken/bent steel stanchion posts flanking the spill gaps
    const gapCenters = [59, 27, -5, -37, -69];
    for (const gz of gapCenters) {
      for (const side of [-1, 1]) {
        const bentPost = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.5, 8), steelDark);
        bentPost.position.set(side * 22.85, DECK_Y + 0.65, gz - 5.2);
        bentPost.rotation.z = side * -0.48;
        bentPost.rotation.x = 0.25;
        this.vesselGroup.add(bentPost);

        // Low warning curb marker on deck edge
        const edgeStripe = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 11.5), hazardMat);
        edgeStripe.position.set(side * 22.65, DECK_Y + 0.07, gz);
        this.vesselGroup.add(edgeStripe);
      }
    }

    // Low cargo bay hatch coaming strips (subtle steel guides that add tactile terrain without blocking sliding)
    const bayZones = [70, 38, 6, -26, -58, -82];
    for (const bz of bayZones) {
      for (const side of [-1, 1]) {
        const guide = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, 12.0), steelDark);
        guide.position.set(side * 12.2, DECK_Y + 0.14, bz);
        guide.receiveShadow = true;
        this.vesselGroup.add(guide);
      }
    }

    // Heavy mooring bollards along outer walkways
    for (let z = -80; z <= 84; z += 24) {
      for (const side of [-1, 1]) {
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.0, 10), steelDark);
        bollard.position.set(side * 21.8, DECK_Y + 0.5, z);
        bollard.castShadow = true;
        this.vesselGroup.add(bollard);
      }
    }
  }

  buildAftWheelhouse() {
    const tower = new THREE.Group();
    tower.position.set(0, DECK_Y, 108);
    this.vesselGroup.add(tower);

    const whiteSteel = new THREE.MeshStandardMaterial({
      color: 0xb9c3cb,
      roughness: 0.45,
      metalness: 0.32,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.03,
    });
    const darkTrim = new THREE.MeshStandardMaterial({
      color: 0x202930,
      roughness: 0.45,
      metalness: 0.65,
    });
    const funnelOrange = new THREE.MeshStandardMaterial({
      color: 0xb5441c,
      roughness: 0.48,
      metalness: 0.35,
    });
    const windowGlow = new THREE.MeshStandardMaterial({
      color: 0x223644,
      emissive: 0xffb35c,
      emissiveIntensity: 1.4,
      roughness: 0.15,
      metalness: 0.8,
    });

    // Lower 4 accommodation tiers
    const tiers = [
      { w: 38, h: 4.8, d: 24, y: 2.4, z: 0 },
      { w: 34, h: 4.5, d: 20, y: 7.0, z: 0.8 },
      { w: 30, h: 4.2, d: 17, y: 11.3, z: 1.4 },
      { w: 25, h: 4.0, d: 14, y: 15.4, z: 2.0 },
    ];
    for (const t of tiers) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), whiteSteel);
      blk.position.set(0, t.y, t.z);
      blk.castShadow = true;
      blk.receiveShadow = true;
      tower.add(blk);

      // Recessed warm cabin porthole/window strip
      const win = new THREE.Mesh(new THREE.BoxGeometry(t.w - 3.0, 1.0, 0.3), windowGlow);
      win.position.set(0, t.y + 0.5, t.z - t.d * 0.5 - 0.05);
      tower.add(win);
    }

    // Wide overhanging Navigation Helm Wings (tier 5)
    const helmWing = new THREE.Mesh(new THREE.BoxGeometry(40, 3.6, 10), whiteSteel);
    helmWing.position.set(0, 19.2, 0.5);
    helmWing.castShadow = true;
    tower.add(helmWing);

    const helmGlass = new THREE.Mesh(new THREE.BoxGeometry(36, 1.6, 0.35), windowGlow);
    helmGlass.position.set(0, 19.4, -4.55);
    tower.add(helmGlass);

    // Tall lattice Radar & Comms Mast
    const mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.7, 13.5, 8), darkTrim);
    mastPole.position.set(0, 27.5, 1.0);
    tower.add(mastPole);

    for (let i = 0; i < 2; i++) {
      const radarArm = new THREE.Mesh(new THREE.BoxGeometry(4.4 - i * 1.1, 0.32, 0.45), whiteSteel);
      radarArm.position.set(0, 28.0 + i * 3.8, 1.0);
      tower.add(radarArm);
      this.radarRotors.push(radarArm);
    }

    // Blinking red mast obstruction beacon
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b1e });
    const mastBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), beaconMat);
    mastBeacon.position.set(0, 34.4, 1.0);
    tower.add(mastBeacon);
    const mastLight = new THREE.PointLight(0xff2b1e, 14, 48, 2);
    mastLight.position.copy(mastBeacon.position);
    tower.add(mastLight);
    this.strobeLights.push({ light: mastLight, bulb: mastBeacon, phase: 0.0, peakIntensity: 18 });

    // Twin Aft Diesel Smokestacks
    for (const side of [-1, 1]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.2, 9.5, 12), funnelOrange);
      stack.position.set(side * 6.5, 21.5, 8.2);
      stack.castShadow = true;
      tower.add(stack);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 1.4, 12), darkTrim);
      cap.position.set(side * 6.5, 26.5, 8.2);
      tower.add(cap);

      this.funnelPositions.push(new THREE.Vector3(side * 6.5, DECK_Y + 27.2, 108 + 8.2));
    }

    // Orange Enclosed Free-Fall / Davit Lifeboats on Port & Starboard
    for (const side of [-1, 1]) {
      const boat = new THREE.Mesh(new THREE.CapsuleGeometry(1.3, 4.6, 6, 10), funnelOrange);
      boat.rotation.x = Math.PI / 2;
      boat.position.set(side * 20.6, 9.8, 4.0);
      boat.castShadow = true;
      tower.add(boat);
    }

    // Forward-facing Wheelhouse Sodium Floodlights illuminating the stern cargo bays
    const aftFlood = new THREE.SpotLight(0xffc278, 240, 140, Math.PI * 0.34, 0.55, 1.35);
    aftFlood.position.set(0, 21.2, -4.6);
    aftFlood.target.position.set(0, 0, -46);
    tower.add(aftFlood, aftFlood.target);
    this.deckFloodLights.push(aftFlood);
  }

  buildGantryCranes() {
    const craneZList = [48, -4, -56];
    const yellowPaint = new THREE.MeshStandardMaterial({
      color: 0xc88418,
      roughness: 0.42,
      metalness: 0.55,
      bumpMap: this.textures.hull.bump,
      bumpScale: 0.04,
    });
    const steelDark = new THREE.MeshStandardMaterial({
      color: 0x252c33,
      roughness: 0.45,
      metalness: 0.72,
    });
    const lampLensMat = new THREE.MeshBasicMaterial({ color: 0xffe4aa });

    craneZList.forEach((cz, idx) => {
      const crane = new THREE.Group();
      crane.position.set(0, DECK_Y, cz);
      this.vesselGroup.add(crane);

      // Twin tall A-frame gantry legs near Port & Starboard gunwales
      for (const side of [-1, 1]) {
        const legFootX = side * 21.0;
        const legFwd = new THREE.Mesh(new THREE.BoxGeometry(1.4, 19.5, 1.4), yellowPaint);
        legFwd.position.set(legFootX, 9.75, -2.1);
        legFwd.rotation.x = -0.11;
        legFwd.castShadow = true;
        crane.add(legFwd);

        const legAft = new THREE.Mesh(new THREE.BoxGeometry(1.4, 19.5, 1.4), yellowPaint);
        legAft.position.set(legFootX, 9.75, 2.1);
        legAft.rotation.x = 0.11;
        legAft.castShadow = true;
        crane.add(legAft);

        // Reinforced base bogie pedestal
        const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.6, 6.4), steelDark);
        bogie.position.set(legFootX, 0.8, 0);
        bogie.castShadow = true;
        crane.add(bogie);
      }

      // Main overhead cross-ship gantry beam + cantilevered outreach wings
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(56.0, 2.2, 3.2), yellowPaint);
      crossBeam.position.set(0, 19.2, 0);
      crossBeam.castShadow = true;
      crane.add(crossBeam);

      // Top operator machinery cab
      const cab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 3.8), steelDark);
      cab.position.set(idx % 2 === 0 ? -9.5 : 9.5, 21.4, 0);
      crane.add(cab);

      // Suspended swaying heavy spreader frame high above cargo bays (y = 14.2m above deck -> never hits car)
      const spreaderRig = new THREE.Group();
      spreaderRig.position.set((idx - 1) * 4.5, 18.2, 0);
      crane.add(spreaderRig);

      for (const cx of [-2.4, 2.4]) {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5.2, 6), steelDark);
        cable.position.set(cx, -2.6, 0);
        spreaderRig.add(cable);
      }
      const spreaderBeam = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.65, 2.4), yellowPaint);
      spreaderBeam.position.set(0, -5.2, 0);
      spreaderBeam.castShadow = true;
      spreaderRig.add(spreaderBeam);
      this.craneSpreaders.push({ rig: spreaderRig, phase: idx * 1.7 });

      // Red aviation beacons atop crane girder ends
      for (const side of [-1, 1]) {
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3222 }));
        bulb.position.set(side * 27.2, 20.6, 0);
        crane.add(bulb);
        const pLight = new THREE.PointLight(0xff3222, 8, 28, 2);
        pLight.position.copy(bulb.position);
        crane.add(pLight);
        this.strobeLights.push({ light: pLight, bulb, phase: idx * 0.9 + side * 0.4, peakIntensity: 10 });
      }

      // High-output downward sodium floodlights illuminating wet cargo deck & sliding containers
      const spot = new THREE.SpotLight(idx % 2 === 0 ? 0xffbe6b : 0xbbe2ff, 260, 110, Math.PI * 0.44, 0.6, 1.35);
      spot.position.set(0, 18.0, 0);
      spot.target.position.set(0, 0, -6);
      crane.add(spot, spot.target);
      this.deckFloodLights.push(spot);

      for (const lx of [-8.0, 8.0]) {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.8), lampLensMat);
        pod.position.set(lx, 18.05, 0);
        crane.add(pod);
      }
    });
  }

  buildForecastleHelipad() {
    const steelDark = new THREE.MeshStandardMaterial({
      color: 0x26313a,
      roughness: 0.44,
      metalness: 0.68,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.hazardAlbedo,
      roughness: 0.45,
      metalness: 0.35,
    });

    // Angled steel drive-up ramp from Main Deck (z=-94, y=11.2) to Forecastle (z=-104, y=14.4)
    const rampLen = 10.6;
    const rampRise = FORECASTLE_Y - DECK_Y;
    const rampSlope = Math.atan2(rampRise, 10.0);
    const rampDeck = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.65, rampLen), this.deckMaterial);
    rampDeck.position.set(0, (DECK_Y + FORECASTLE_Y) * 0.5 - 0.32, -99.0);
    rampDeck.rotation.x = rampSlope;
    rampDeck.receiveShadow = true;
    this.vesselGroup.add(rampDeck);

    // Side hazard guardrails flanking ramp
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.75, rampLen), hazardMat);
      curb.position.set(side * 8.1, (DECK_Y + FORECASTLE_Y) * 0.5 + 0.12, -99.0);
      curb.rotation.x = rampSlope;
      this.vesselGroup.add(curb);
    }

    // Elevated Forecastle Helipad Deck platform (z=-104 .. -126)
    const forePlat = new THREE.Mesh(new THREE.BoxGeometry(28.0, 3.2, 22.0), steelDark);
    forePlat.position.set(0, FORECASTLE_Y - 1.6, -115.0);
    forePlat.receiveShadow = true;
    this.vesselGroup.add(forePlat);

    // Painted Rescue Helipad Circle (Finish Target!)
    const heliPadMat = new THREE.MeshStandardMaterial({
      map: this.textures.props.helipadAlbedo,
      roughness: 0.35,
      metalness: 0.25,
      emissive: 0x164424,
      emissiveIntensity: 0.55,
    });
    const heliCircle = new THREE.Mesh(new THREE.CircleGeometry(7.2, 32), heliPadMat);
    heliCircle.rotation.x = -Math.PI / 2;
    heliCircle.position.set(0, FORECASTLE_Y + 0.04, -114.5);
    heliCircle.receiveShadow = true;
    this.vesselGroup.add(heliCircle);

    // Glowing emerald perimeter guide lights around the Bow Finish Helipad
    const greenLamp = new THREE.MeshBasicMaterial({ color: 0x3dff88 });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const marker = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), greenLamp);
      marker.position.set(Math.cos(ang) * 7.5, FORECASTLE_Y + 0.14, -114.5 + Math.sin(ang) * 7.5);
      this.vesselGroup.add(marker);
    }

    const heliSpot = new THREE.SpotLight(0x88ffaa, 220, 75, Math.PI * 0.42, 0.65, 1.4);
    heliSpot.position.set(0, FORECASTLE_Y + 13.5, -123.5);
    heliSpot.target.position.set(0, FORECASTLE_Y, -113.0);
    this.vesselGroup.add(heliSpot, heliSpot.target);

    // Tall Bow Breakwater Shield & Signal Arch at extreme bow
    const breakwater = new THREE.Mesh(new THREE.BoxGeometry(16.0, 3.0, 1.2), steelDark);
    breakwater.position.set(0, FORECASTLE_Y + 1.5, -125.0);
    this.vesselGroup.add(breakwater);

    for (const side of [-1, 1]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.35, 13.0, 8), steelDark);
      mast.position.set(side * 9.5, FORECASTLE_Y + 6.5, -123.5);
      this.vesselGroup.add(mast);

      const winch = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 3.2, 12), steelDark);
      winch.rotation.z = Math.PI / 2;
      winch.position.set(side * 15.2, FORECASTLE_Y + 1.1, -116.0);
      this.vesselGroup.add(winch);
    }
    const bowCrossbar = new THREE.Mesh(new THREE.BoxGeometry(20.0, 0.7, 0.7), hazardMat);
    bowCrossbar.position.set(0, FORECASTLE_Y + 13.0, -123.5);
    this.vesselGroup.add(bowCrossbar);
  }

  buildDeckSurgeEffects() {
    // 1) Breaking Rogue Wave Curtain that curls over gunwale rail onto deck
    this.waveWallMat = buildWaveSurgeShaderMaterial(this.stormUniforms);
    const wallGeom = new THREE.PlaneGeometry(54, 13.5, 24, 10);
    // Curve the upper crest lip inward so it looks like a breaking curl
    const pos = wallGeom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const normY = (y + 6.75) / 13.5;
      pos.setZ(i, Math.pow(normY, 2.2) * 5.2);
    }
    wallGeom.computeVertexNormals();
    this.waveWallSurface = new THREE.Mesh(wallGeom, this.waveWallMat);
    this.waveWallSurface.visible = false;
    this.vesselGroup.add(this.waveWallSurface);

    // 2) Sweeping Deck Surge Sheet racing laterally across the steel deck
    this.deckWashMat = buildWaveSurgeShaderMaterial(this.stormUniforms);
    const washGeom = new THREE.PlaneGeometry(46, 56, 20, 20);
    washGeom.rotateX(-Math.PI / 2);
    this.deckWashSurface = new THREE.Mesh(washGeom, this.deckWashMat);
    this.deckWashSurface.visible = false;
    this.vesselGroup.add(this.deckWashSurface);
  }

  update(time, buoyancy, washEvent, lightningPower) {
    this.vesselGroup.position.set(0, buoyancy.heave, 0);
    this.vesselGroup.rotation.order = 'YXZ';
    this.vesselGroup.rotation.y = buoyancy.yaw;
    this.vesselGroup.rotation.x = buoyancy.pitch;
    this.vesselGroup.rotation.z = buoyancy.roll;
    this.vesselGroup.updateMatrixWorld();
    this.stormUniforms.uVesselInvTransform.value.copy(this.vesselGroup.matrixWorld).invert();

    this.stormUniforms.uTime.value = time;
    this.stormUniforms.uLightning.value = lightningPower;

    // Spin navigation radars
    for (let i = 0; i < this.radarRotors.length; i++) {
      this.radarRotors[i].rotation.y = time * (2.4 + i * 0.9);
    }

    // Sway suspended gantry crane spreaders naturally with vessel roll
    for (const entry of this.craneSpreaders) {
      entry.rig.rotation.z = -buoyancy.roll * 0.72 + Math.sin(time * 1.45 + entry.phase) * 0.05;
      entry.rig.rotation.x = -buoyancy.pitch * 0.55 + Math.cos(time * 1.1 + entry.phase) * 0.03;
    }

    // Pulse red aviation obstruction strobes
    for (const strobe of this.strobeLights) {
      const pulse = Math.pow(Math.max(0, Math.sin(time * 3.1 + strobe.phase)), 8);
      strobe.light.intensity = 1.0 + pulse * strobe.peakIntensity;
      strobe.bulb.scale.setScalar(0.85 + pulse * 0.55);
    }

    // Animate Rogue Wave Curtain & Sweeping Deck Surge
    if (washEvent && washEvent.active) {
      this.stormUniforms.uWashProgress.value = washEvent.progress;
      this.stormUniforms.uWashZ.value = washEvent.localZ;
      this.stormUniforms.uWashDir.value = washEvent.dirX;

      const p = washEvent.progress;
      // Curtain crests over the gunwale at p in [0.05 .. 0.45]
      if (p < 0.52) {
        this.waveWallSurface.visible = true;
        const wallT = p / 0.52;
        const edgeX = -washEvent.dirX * (24.5 - wallT * 9.0);
        this.waveWallSurface.position.set(edgeX, DECK_Y + 4.8 * Math.sin(wallT * Math.PI), washEvent.localZ);
        this.waveWallSurface.rotation.y = washEvent.dirX > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.waveWallMat.uniforms.uAlpha.value = Math.sin(wallT * Math.PI) * 0.88;
        this.waveWallMat.uniforms.uFoamShift.value = wallT * 3.0;
      } else {
        this.waveWallSurface.visible = false;
      }

      // Deck water wash sweeps across full beam
      this.deckWashSurface.visible = true;
      const washX = THREE.MathUtils.lerp(-24 * washEvent.dirX, 24 * washEvent.dirX, p);
      this.deckWashSurface.position.set(washX * 0.35, DECK_Y + 0.16 + Math.sin(p * Math.PI) * 0.25, washEvent.localZ);
      this.deckWashMat.uniforms.uAlpha.value = Math.sin(p * Math.PI) * 0.78;
      this.deckWashMat.uniforms.uFoamShift.value = p * washEvent.dirX * 5.0;
    } else {
      this.stormUniforms.uWashProgress.value = 0;
      this.waveWallSurface.visible = false;
      this.deckWashSurface.visible = false;
    }
  }
}
